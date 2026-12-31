/// <reference types='vite/client' />
import {island} from './island';
import {resolution,swell,chop,oceanTick} from './spectrum';
import {createSail,sailIndices} from './sail';
import {boatMaps,finish} from './materials';
import {createLantern} from './lantern';
import {rod,sailor} from './sailor';
import {createFoam} from './foam';
import shader from "./ocean.wgsl?raw";
import atmosphere from './atmosphere.wgsl?raw';
import weather from './weather.wgsl?raw';
import {config, type Game} from "./game";
import {ease,endingScene} from './ending';
import {floatHull,surface} from "./sea";
const {sin,cos,min,max}=Math;

// WebGPU の型を含まない TypeScript DOM でも初期化できる境界
export async function initSea(){
  const gpu=(navigator as any).gpu;
  const adapter=await gpu?.requestAdapter();
  if(!adapter) return;
  const device=await adapter.requestDevice();
  const hud=document.querySelector("canvas")!;
  const canvas=hud.cloneNode() as HTMLCanvasElement;
  const ctx:any=canvas.getContext("webgpu" as any);
  const format=gpu.getPreferredCanvasFormat();
  ctx.configure({device,format});
  const module=device.createShaderModule({code:shader+weather+atmosphere});
  const compute=await device.createComputePipelineAsync({layout:"auto",compute:{module,entryPoint:"simulate"}});
  const sceneDescriptor={
    layout:"auto",vertex:{module,entryPoint:"vertex",buffers:[{
      arrayStride:80,stepMode:"instance",
      attributes:[0,1,2,3,4].map(i=>({shaderLocation:i,offset:i*16,format:"float32x4"}))
    }]},fragment:{module,entryPoint:"fragment",targets:[{format}]},
    depthStencil:{format:"depth24plus-stencil8",depthWriteEnabled:true,depthCompare:"less"}
  };
  const pipeline=await device.createRenderPipelineAsync(sceneDescriptor);
  const deckFace={passOp:"replace"};
  const seaFace={compare:"equal"};
  const deckPipe=await device.createRenderPipelineAsync({
    ...sceneDescriptor,
    depthStencil:{...sceneDescriptor.depthStencil,stencilFront:deckFace,stencilBack:deckFace}
  });
  const waterPipe=await device.createRenderPipelineAsync({
    ...sceneDescriptor,
    depthStencil:{...sceneDescriptor.depthStencil,stencilFront:seaFace,stencilBack:seaFace}
  });
  const depth=device.createTexture({size:[1280,720],format:"depth24plus-stencil8",usage:16|4});
  const buffer=(size:number,usage:number)=>device.createBuffer({size,usage:usage|8});
  const uniform=buffer(112,64);
  const edgeSampler=device.createSampler({minFilter:"linear",magFilter:"linear"});
  const lookup=()=>device.createTexture({size:[192,64],format:"rgba16float",usage:4|8}).createView();
  const optical=lookup(),skyView=lookup();
  async function prepare(entryPoint:string,entries:object[],width=24,height=8){
    const pipe=await device.createComputePipelineAsync({layout:"auto",compute:{module,entryPoint}});
    const group=device.createBindGroup({layout:pipe.getBindGroupLayout(0),entries});
    return (encoder:any)=>{
      const pass=encoder.beginComputePass();
      pass.setPipeline(pipe);
      pass.setBindGroup(0,group);
      pass.dispatchWorkgroups(width,height);
      pass.end();
    };
  }
  const bakeOptical=await prepare("bakeOptical",[{binding:7,resource:optical}]);
  const bakeSky=await prepare("bakeSky",[
    {binding:0,resource:{buffer:uniform}},{binding:8,resource:optical},
    {binding:9,resource:skyView},{binding:11,resource:edgeSampler}
  ]);
  const skyProbe=device.createTexture({size:[1,1],format:"rgba16float",usage:4|8}).createView();
  const bakeProbe=await prepare("bakeProbe",[
    {binding:10,resource:skyView},{binding:11,resource:edgeSampler},{binding:20,resource:skyProbe}
  ],1,1);
  const setup=device.createCommandEncoder();
  bakeOptical(setup);
  device.queue.submit([setup.finish()]);
  let previousPhase=-1;
  const cloudPass=await device.createComputePipelineAsync({
    layout:"auto",compute:{module,entryPoint:"bakeClouds"}
  });
  const cloudSize=[1280,128];
  const cloudMap=device.createTexture({size:cloudSize,format:"rgba8unorm",usage:4|8}).createView();
  const sampler=device.createSampler({
    addressModeU:"repeat",addressModeV:"repeat",addressModeW:"repeat",
    minFilter:"linear",magFilter:"linear"
  });
  const noise=device.createTexture({size:[32,32,32],dimension:"3d",format:"r8unorm",usage:2|4});
  const values=new Uint8Array(32**3);
  let seed=9147;
  for(let i=0;i<values.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    values[i]=seed>>>24;
  }
  device.queue.writeTexture({texture:noise},values,{bytesPerRow:32,rowsPerImage:32},[32,32,32]);
  const cloudGroup=device.createBindGroup({
    layout:cloudPass.getBindGroupLayout(0),
    entries:[{binding:0,resource:{buffer:uniform}},{binding:4,resource:sampler},
      {binding:5,resource:cloudMap},{binding:6,resource:noise.createView()}]
  });
  const rain=await device.createRenderPipelineAsync({
    layout:"auto",vertex:{module,entryPoint:"rainVertex"},
    fragment:{module,entryPoint:"rainFragment",targets:[{format,blend:{
      color:{srcFactor:"src-alpha",dstFactor:"one-minus-src-alpha"},
      alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha"}
    }}]},
    depthStencil:{format:"depth24plus-stencil8",depthWriteEnabled:false,depthCompare:"less"}
  });
  const rainGroup=device.createBindGroup({
    layout:rain.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniform}}]
  });
  let bakedAt=-1;
  const grids=[buffer(256*256*8,128),buffer(256*256*8,128)];
  const objects=buffer(4096*80,32);
  let sail=createSail();
  const cloth=buffer(sail.mesh.byteLength,128);
  const triangles=buffer(sailIndices.byteLength,16);
  device.queue.writeBuffer(triangles,0,sailIndices);
  const shadowView=device.createTexture({
    size:[1024,1024],format:"depth32float",usage:16|4
  }).createView();
  const shadowSampler=device.createSampler({compare:"less-equal",minFilter:"linear",magFilter:"linear"});
  const shadowPipe=await device.createRenderPipelineAsync({
    layout:"auto",vertex:{...sceneDescriptor.vertex,entryPoint:"castShadow"},
    depthStencil:{format:"depth32float",depthWriteEnabled:true,depthCompare:"less",
      depthBias:2,depthBiasSlopeScale:1.2,depthBiasClamp:.0008}
  });
  const shadowGroup=device.createBindGroup({
    layout:shadowPipe.getBindGroupLayout(0),
    entries:[{binding:0,resource:{buffer:uniform}},{binding:19,resource:{buffer:cloth}}]
  });
  // 船灯の点光源から全方向を描く。6面の深度を同一のキューブとして参照する。
  const lampDepth=device.createTexture({
    size:[384,384,6],format:"depth32float",usage:16|4
  });
  const lampPipe=await device.createRenderPipelineAsync({
    layout:"auto",vertex:{...sceneDescriptor.vertex,entryPoint:"castLamp"},
    depthStencil:{format:"depth32float",depthWriteEnabled:true,depthCompare:"less",
      depthBias:2,depthBiasSlopeScale:1.1,depthBiasClamp:.00035}
  });
  const haloPipe=await device.createRenderPipelineAsync({
    layout:"auto",vertex:{module,entryPoint:"haloVertex"},
    fragment:{module,entryPoint:"haloFragment",targets:[{format,blend:{
      color:{srcFactor:"one",dstFactor:"one"},alpha:{srcFactor:"zero",dstFactor:"one"}
    }}]}
  });
  const haloGroup=device.createBindGroup({
    layout:haloPipe.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:uniform}},
      {binding:26,resource:depth.createView({aspect:"depth-only"})}]
  });
  const lampFaces=Array.from({length:6},(_,face)=>{
    const direction=buffer(16,64);
    device.queue.writeBuffer(direction,0,new Uint32Array([face]));
    const group=device.createBindGroup({
      layout:lampPipe.getBindGroupLayout(0),
      entries:[{binding:0,resource:{buffer:uniform}},{binding:19,resource:{buffer:cloth}},
        {binding:25,resource:{buffer:direction}}]
    });
    const view=lampDepth.createView({dimension:"2d",baseArrayLayer:face,arrayLayerCount:1});
    return {group,view};
  });
  const finishes=boatMaps(device);
  const mapSampler=device.createSampler({
    addressModeU:"repeat",addressModeV:"repeat",
    minFilter:"linear",magFilter:"linear",mipmapFilter:"linear",maxAnisotropy:4
  });
  const oceanBands=[swell,chop].map(band=>{
    const texture=device.createTexture({
      size:[resolution,resolution],format:"rgba8unorm",usage:2|4
    });
    return {band,texture,resource:texture.createView()};
  });
  let uploaded=-1;
  const lighting=[
    {binding:3,resource:cloudMap},{binding:4,resource:sampler},
    {binding:22,resource:shadowView},{binding:23,resource:shadowSampler}
  ];
  const lampCube=lampDepth.createView({dimension:'cube'});
  const groups=[compute,pipeline,deckPipe,waterPipe].map((pipe,i)=>grids.map((grid,j)=>device.createBindGroup({
    layout:pipe.getBindGroupLayout(0),
    entries:[{binding:0,resource:{buffer:uniform}},{binding:1,resource:{buffer:grid}},
      ...(i?[{binding:24,resource:lampCube},{binding:21,resource:skyProbe},{binding:19,resource:{buffer:cloth}},{binding:17,resource:finishes},{binding:18,resource:mapSampler},{binding:12,resource:oceanBands[0].resource},{binding:13,resource:oceanBands[1].resource},...lighting,{binding:10,resource:skyView},{binding:11,resource:edgeSampler}]:[{binding:2,resource:{buffer:grids[1-j]}}])]
  })));
  canvas.style.cssText="position:absolute;inset:0";
  hud.style.position="relative";
  hud.before(canvas);
  let alive=true;
  device.lost.then(()=>{alive=false;canvas.remove()});
  let index=0,last=0,gx=0,gz=0;
  let foam=createFoam();
  const drops=buffer(foam.vertices.byteLength,128);
  const currents=grids.map(()=>buffer(foam.vertices.byteLength/2,128));
  const drift=await device.createComputePipelineAsync({
    layout:"auto",compute:{module,entryPoint:"advectFoam"}
  });
  const driftGroups=grids.map((grid,i)=>device.createBindGroup({
    layout:drift.getBindGroupLayout(0),
    entries:[{binding:0,resource:{buffer:uniform}},{binding:1,resource:{buffer:grid}},
      {binding:4,resource:sampler},{binding:12,resource:oceanBands[0].resource},
      {binding:13,resource:oceanBands[1].resource},{binding:14,resource:{buffer:drops}},
      {binding:15,resource:{buffer:currents[1-i]}},{binding:16,resource:{buffer:currents[i]}}]
  }));
  const foamPipe=await device.createRenderPipelineAsync({
    layout:"auto",vertex:{module,entryPoint:"foamVertex"},
    fragment:{module,entryPoint:"foamFragment",targets:[{format,blend:{
      color:{srcFactor:"src-alpha",dstFactor:"one-minus-src-alpha"},
      alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha"}
    }}]},
    depthStencil:{format:"depth24plus-stencil8",depthWriteEnabled:false,depthCompare:"less-equal",stencilFront:seaFace,stencilBack:seaFace}
  });
  const foamGroups=grids.map((grid,i)=>device.createBindGroup({
    layout:foamPipe.getBindGroupLayout(0),
    entries:[{binding:0,resource:{buffer:uniform}},{binding:1,resource:{buffer:grid}},
      ...lighting,{binding:12,resource:oceanBands[0].resource},
      {binding:13,resource:oceanBands[1].resource},{binding:14,resource:{buffer:drops}},
      {binding:15,resource:{buffer:currents[i]}}]
  }));
  let lantern=createLantern();
  let voyage:Game|undefined;
  let titleAngle=1.82, departing=false, wasOpening=false;
  let endingStep=0;
  let buoyancy:Pick<Game,'level'|'velocity'>|undefined;
  return (game:Game,opening=false)=>{
    const g=endingScene(game);
    const arrival=g.result==="入江に到着";
    const capsized=g.result==="転覆";
    const seconds=g.elapsed;
    const reveal=arrival?ease(seconds/5):0;
    const fall=capsized?ease(seconds/2.15):0;
    const rescue=g.result==="落水"?ease(seconds/2.7):0;
    if(voyage!==game){
      departing=wasOpening && !opening && game.time<1;
      wasOpening=opening;
      endingStep=0;
      buoyancy=undefined;
      voyage=game;
      lantern=createLantern();
      sail=createSail();
      last=Infinity;

      bakedAt=-1;
      foam=createFoam();
    }
    // 結果表示中も浮力を固定刻みで進める。
    if(game.result){
      buoyancy??={level:[...game.level],velocity:[...game.velocity]};
      g.level=buoyancy.level;
      g.velocity=buoyancy.velocity;
    }
    while(endingStep+1/60<=seconds){
      endingStep+=1/60;
      floatHull({...g,time:game.time+endingStep},1/60);
    }

    if(!alive) return false;
    const t=g.time,a=g.heading;
    const sea=surface(g);
    const {crest,amplitude}=sea;
    const intensity=arrival?sea.intensity*(1-ease(seconds/2.8)):sea.intensity;
    if(uploaded!==oceanTick()){
      for(const {texture,band} of oceanBands){
        band.encode();
        device.queue.writeTexture({texture},band.pixels,{bytesPerRow:resolution*4},[resolution,resolution]);
      }
      uploaded=oceanTick();
    }
    const x=Math.round(g.x/.16),z=Math.round(g.y/.16);
    const lx=config.distance+config.radius-g.x,lz=-g.y;
    const enc=device.createCommandEncoder();
    if(t<last){


      grids.forEach(b=>enc.clearBuffer(b));
      last=t;
    }

    const dt=min(.04,t-last);
    const bearing=Math.atan2(lx,lz);
    if(opening) titleAngle=1.82+.065*sin((t-120)*.18);
    const intro=opening ? 1 : departing ? 1-ease(t/1.15) : 0;
    // 北寄りから着いても、可能な範囲で朝日と灯台を同時に画面に入れる。
    const sunOffset=Math.atan2(sin(1.72-bearing),cos(1.72-bearing));
    const framing=min(.43,max(-.24,sunOffset-.69));
    const yaw=a+(titleAngle-a)*intro
      +reveal*(Math.atan2(sin(bearing-a),cos(bearing-a))+framing)
      +fall*(g.heel>0?1:-1)*1.18-rescue*g.rail*.78;
    const range=12-1.2*intro+reveal*8-fall*1.6-rescue*2;
    const eyeHeight=5.2-.2*intro+reveal*6.8-fall*1.9-rescue*2.3;
    const [bow,aft,right,left]=g.level;
    const lift=(bow+aft+right+left)/4-fall*.19;
    const side=g.heel>0?-1:1;
    const tilt=Math.atan((right-left)/2)-g.heel*.54;
    const roll=tilt*(1-fall)+side*(1.88*fall+.23*sin(seconds*4.6)*ease((seconds-1.4)/.6)*Math.exp(-max(0,seconds-2)*1.2));
    const pitch=Math.atan((bow-aft)/6)*(1-.7*fall);
    const lamp=lantern(g,roll,pitch,lift);
    device.queue.writeBuffer(uniform,0,new Float32Array([
      g.x,g.y,t,a,crest,amplitude,intensity,g.dawn,
      x-gx,z-gz,g.speed,dt,lx,lz,x*.16-g.x,z*.16-g.y,g.wind,g.cloudX,g.cloudY,g.apparentSpeed,yaw,range,eyeHeight,reveal,...lamp.light,lamp.strength
    ]));
    if(previousPhase!==g.dawn){
      bakeSky(enc);
      bakeProbe(enc);
      previousPhase=g.dawn;
    }
    if(t<bakedAt || t-bakedAt>=1/20 || !g.distance && t!==bakedAt){
      const bake=enc.beginComputePass();
      bake.setPipeline(cloudPass);
      bake.setBindGroup(0,cloudGroup);
      bake.dispatchWorkgroups(cloudSize[0]/8,cloudSize[1]/8);
      bake.end();
      bakedAt=t;
    }
    gx=x;gz=z;last=t;
    const pass=enc.beginComputePass();
    pass.setPipeline(compute);
    pass.setBindGroup(0,groups[0][index]);
    pass.dispatchWorkgroups(32,32);
    pass.end();
    index=1-index;

    const data=Array(40).fill(0);
    data[31]=-2;
    function shape(x:number,y:number,z:number,w:number,h:number,d:number,color:number,
      rough=.55,yaw=0,profile=0,roll=0,pitch=0,lift=0,hull=0,bend=0,material=0){
      data.push(x,y,z,yaw,w,h,d,profile,(color>>16)/255,((color>>8)&255)/255,(color&255)/255,rough,roll,pitch,lift,hull,bend,material,0,0);
    }
    function part(x:number,y:number,z:number,w:number,h:number,d:number,color:number,
      rough=.5,yaw=0,profile=0,bend=0,material=0){
      shape(x,y,z,w,h,d,color,rough,yaw,profile,roll,pitch,lift,1,bend,material);
    }
    const brass=0xca7925,wood=0x903515,cream=0xffdfaa;
    part(0,.25,0,1.24,.63,3.7,0x8b1910,.31,0,.7,0,finish.enamel);
    part(0,-.53,0,.13,.61,1.39,0x592c23,.38,0,.64);
    const deckStart=data.length/20;
    part(0,.7,0,1.29,.16,3.75,cream,.35,0,.45,0,finish.enamel);
    for(let i=-7;i<=7;i++){
      const z=i*.46;
      part(0,.87,z,1.164*Math.sqrt(1-z*z/13),.045,.228,i%2?0x9d502b:0xb86134,.48,0,-1,0,finish.wood);
    }
    for(let i=0;i<40;i++){
      const b=i*Math.PI/20;
      part(1.23*sin(b),.98,3.62*cos(b),.105,.105,.35,wood,.33,Math.atan2(1.23*cos(b),-3.62*sin(b)),1,0,1);
    }
    const deckEnd=data.length/20;
    part(0,1.22,1.55,.7,.35,.65,cream,.38,0,0,0,finish.enamel);
    part(0,1.27,.9,.51,.16,.05,0xff860e,-1);
    part(0,3.6,.45,.084,2.75,.084,wood,.44,0,0,0,1);
    for(const side of [-1,1]){
      part(.47*side,1.36,1.02,.116,.116,.072,brass,.26,0,1,0,3);
      part(.47*side,1.36,.97,.081,.081,.052,0x124052,.23,0,1,0,2);
    }

    for(const sign of [-1,1]){
      rod(part,[0,5.94,.45],[sign*1.16,1.04,-.8],.016,0xb29473);

      for(const z of [-2.5,-1.1,1.1,2.5]){
        const x=sign*1.23*Math.sqrt(1-z*z/13);
        part(x,1.08,z,.066,.065,.099,brass,.25,0,.6,0,3);
      }
    }
    for(const y of [1.57,2.38,5.96,6.27])part(0,y,.45,.12,.048,.12,brass,.23,0,0,0,3);
    rod(part,[0,2.4,.45],[2.85*sin(g.boom),2.4,.45-2.85*cos(g.boom)],.058,wood,1);
    // マスト先端の回転金具。風見は帆を完全に収納しても残る。
    rod(part,[0,6.27,.45],[0,7.02,.45],.029,brass,finish.brass);
    part(0,7.03,.45,.074,.074,.074,brass,.22,0,1,0,finish.brass);
    const pennantIndex=data.length/20;
    part(0,6.67,.45,1.42,.51,1,0xff2806,.71,g.wind,-2,0,finish.canvas);
    const sailIndex=data.length/20;
    device.queue.writeBuffer(cloth,0,sail.update(g));
    if(g.area>.001){

      part(0,2.45,.45,1,1,1,cream,.89,-g.boom,0,0,finish.canvas);
    }
    sailor(part,g,roll,pitch);
    lamp.support(part);
    const lampStart=data.length/20;
    lamp.draw(part);
    const boatEnd=data.length/20;
    island(shape,lx,lz,g.distance,t);
    const count=foam.update(g,sea);
    if(count){
      device.queue.writeBuffer(drops,0,foam.vertices,0,count*8);
      const flow=enc.beginComputePass();
      flow.setPipeline(drift);
      flow.setBindGroup(0,driftGroups[index]);
      flow.dispatchWorkgroups(Math.ceil(count/64));
      flow.end();
    }
    device.queue.writeBuffer(objects,0,new Float32Array(data));
    function drawRig(pass:any,end=boatEnd){
      pass.draw(432,pennantIndex-deckEnd,0,deckEnd);
      pass.setIndexBuffer(triangles,"uint16");
      pass.drawIndexed(sailIndices.length,1,0,0,pennantIndex);
      if(g.area>.001)pass.drawIndexed(sailIndices.length,1,0,0,sailIndex);
      const afterSail=sailIndex+Number(g.area>.001);
      pass.draw(432,end-afterSail,0,afterSail);
    }
    // 海と遠景を除いた船の実際の頂点を光源側から描く。
    const shadow=enc.beginRenderPass({
      colorAttachments:[],
      depthStencilAttachment:{view:shadowView,depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"store"}
    });
    if(g.dawn<.46 || g.dawn>.86){
      shadow.setPipeline(shadowPipe);
      shadow.setBindGroup(0,shadowGroup);
      shadow.setVertexBuffer(0,objects);
      shadow.draw(432,deckEnd-2,0,2);
      drawRig(shadow);
    }
    shadow.end();
    for(const face of lampFaces){
      const local=enc.beginRenderPass({
        colorAttachments:[],
        depthStencilAttachment:{view:face.view,depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"store"}
      });
      local.setPipeline(lampPipe);
      local.setBindGroup(0,face.group);
      local.setVertexBuffer(0,objects);
      local.draw(432,deckEnd-2,0,2);
      // 灯具自身で光源を覆わない。
      drawRig(local,lampStart);
      local.end();
    }
    const frameView=ctx.getCurrentTexture().createView();
    const render=enc.beginRenderPass({
      colorAttachments:[{view:frameView,loadOp:"clear",storeOp:"store",clearValue:[0,.04,.1,1]}],
      depthStencilAttachment:{view:depth.createView(),depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"store",stencilClearValue:0,stencilLoadOp:"clear",stencilStoreOp:"discard"}
    });
    render.setPipeline(pipeline);
    render.setBindGroup(0,groups[1][index]);
    render.setVertexBuffer(0,objects);
    render.draw(3,1,0,1);
    // 甲板と舷縁の投影範囲だけ海面と泡を抜く。
    render.setPipeline(deckPipe);
    render.setBindGroup(0,groups[2][index]);
    render.setStencilReference(fall>.67?0:1);
    render.draw(432,deckEnd-deckStart,0,deckStart);
    render.setStencilReference(0);
    render.setPipeline(waterPipe);
    render.setBindGroup(0,groups[3][index]);
    render.draw(320*240*6);
    render.setPipeline(pipeline);
    render.setBindGroup(0,groups[1][index]);
    render.draw(432,deckStart-2,0,2);
    drawRig(render);
    render.draw(432,data.length/20-boatEnd,0,boatEnd);
    if(count){
      render.setPipeline(foamPipe);
      render.setBindGroup(0,foamGroups[index]);

      render.draw(6,count);
    }
    if(intensity>0){
      render.setPipeline(rain);
      render.setBindGroup(0,rainGroup);
      render.draw(3*Math.floor(2800*intensity));
    }
    render.end();
    // 深度を参照し、遮蔽物より手前にある霧の光とグレアを加算する。
    const glare=enc.beginRenderPass({
      colorAttachments:[{view:frameView,loadOp:"load",storeOp:"store"}]
    });
    glare.setPipeline(haloPipe);
    glare.setBindGroup(0,haloGroup);
    glare.draw(3);
    glare.end();
    device.queue.submit([enc.finish()]);
    return true;
  };
}
