// 材質番号は WGSL の surfaceUV.z と対応する。0 はテクスチャを使わない部品。
export const finish={wood:1,enamel:2,brass:3,canvas:4,oilskin:5,water:6} as const;
const size=256;
const {sin,cos,floor,abs,PI,min,max,round}=Math;
const saturate=(x:number)=>min(1,max(0,x));
const smooth=(x:number)=>x*x*(3-2*x);
const byte=(x:number)=>round(255*saturate(x));

// 周期境界をまたぐ汚れや水滴のための固定シードの格子。
const random=new Float32Array(size*size);
let seed=0xc2af;
for(let i=0;i<random.length;i++){
  seed=(Math.imul(1664525,seed)+1013904223)>>>0;
  random[i]=seed/4294967296;
}
function noise(u:number,v:number,w:number,h:number){
  const x=u*w,y=v*h,i=floor(x),j=floor(y);
  const a=(i%w+w)%w,b=(a+1)%w;
  const row=(j%h+h)%h*size,next=(row+size)%(h*size);
  const f=smooth(x-i),g=smooth(y-j);
  return (random[row+a]*(1-f)+random[row+b]*f)*(1-g)
    +(random[next+a]*(1-f)+random[next+b]*f)*g;
}

// RG は法線、B は粗さ、A は鏡面反射強度。色は船の各パーツ側で指定する。
function bake(layer:number){
  const height=new Float32Array(size*size);
  const rgba=new Uint8Array(size*size*4);
  for(let i=0;i<height.length;i++){
    const x=i%size,y=floor(i/size);
    const u=x/size,v=y/size;
    const fleck=random[i]-.5;
    let rough=0,spec=0;
    switch(layer){
      case finish.wood:{
        const warp=u+.061*noise(u,v,5,2)+.014*noise(u,v,13,4);
        const ring=sin(2*PI*(warp*9+.45*noise(u,v,8,3)));
        const grain=noise(warp,v,71,9);
        const pore=smooth(saturate((grain-.61)*3.4));
        height[i]=.25*ring-.34*pore+.12*noise(warp,v,27,4);
        rough=.43+.31*pore+.11*ring+.05*fleck;
        spec=.72-.42*pore-.12*ring;
        break;
      }
      case finish.enamel:{
        const brush=noise(u,v,6,42);
        const orangePeel=noise(u,v,67,67);
        const scratch=smooth(saturate((noise(u,v,4,118)-.78)*6));
        height[i]=.09*brush+.115*orangePeel-.19*scratch;
        rough=.22+.15*brush+.27*scratch;
        spec=.87-.35*scratch+.09*fleck;
        break;
      }
      case finish.brass:{
        const lathe=noise(u,v,3,119);
        const tarnish=smooth(saturate((noise(u,v,7,6)-.46)*2.7));
        height[i]=.154*lathe+.04*fleck+.06*tarnish;
        rough=.18+.1*lathe+.32*tarnish;
        spec=.95-.49*tarnish;
        break;
      }
      case finish.canvas:{
        const thread=cos(2*PI*39*u)*cos(2*PI*35*v);
        const fold=sin(2*PI*(u*4+.32*noise(u,v,3,3)));
        const seam=Math.exp(-((min(v,1-v)*105)**2));
        height[i]=.087*thread+.68*fold+.34*seam;
        rough=.8+.076*thread+.07*fold;
        spec=.18+.06*thread+.2*seam;
        break;
      }
      case finish.water:{
        const wet=noise(u,v,6,5)*.67+noise(u,v,19,15)*.23+noise(u,v,54,54)*.1;
        const bead=smooth(saturate((noise(u,v,44,44)-.74)*5));
        height[i]=.27*bead;
        rough=wet;
        spec=bead;
        break;
      }
      case finish.oilskin:{
        const crease=abs(sin(2*PI*(u+2*v+.6*noise(u,v,5,5))));
        height[i]=.39*crease+.083*noise(u,v,41,41);
        rough=.32+.24*crease;
        spec=.72-.21*crease;
        break;
      }
    }
    rgba[4*i+2]=byte(rough);
    rgba[4*i+3]=byte(spec);
  }
  for(let i=0;i<height.length;i++){
    const row=i-i%size;
    const x=height[row+(i+size-1)%size]-height[row+(i+1)%size];
    const y=height[(i+height.length-size)%height.length]-height[(i+size)%height.length];
    const scale=.5/Math.hypot(x,y,1);
    rgba[4*i]=byte(.5+scale*x);
    rgba[4*i+1]=byte(.5+scale*y);
  }
  return rgba;
}

// 遠景では解像できない凹凸を反射の幅に移し、光点のちらつきを抑える。
function mip(src:Uint8Array,width:number){
  const dst=new Uint8Array(width*width);
  for(let i=0;i<dst.length/4;i++){
    const j=floor(i/(width/2))*width*8+i%(width/2)*8;
    let x=0,y=0,rough=0,spec=0,variance=0;
    for(let k=0;k<4;k++){
      const p=j+(k%2)*4+(k>>1)*width*4;
      const a=src[p]-128,b=src[p+1]-128;
      x+=a;y+=b;variance+=a*a+b*b;
      rough+=src[p+2];spec+=src[p+3];
    }
    const lost=max(0,variance/4-(x*x+y*y)/16);
    dst[4*i]=128+round(x/4);
    dst[4*i+1]=128+round(y/4);
    dst[4*i+2]=min(255,round(Math.hypot(rough/4,Math.sqrt(lost)*1.45)));
    dst[4*i+3]=round(spec/4);
  }
  return dst;
}

export function boatMaps(device:any){
  const layers=Object.values(finish);
  const texture=device.createTexture({
    size:[size,size,layers.length],format:"rgba8unorm",usage:2|4,mipLevelCount:1+Math.log2(size)
  });
  for(const layer of layers){
    let pixels=bake(layer);
    for(let width=size,level=0;width>=1;width/=2,level++){
      device.queue.writeTexture({texture,mipLevel:level,origin:[0,0,layer-1]},pixels,
        {bytesPerRow:width*4},[width,width,1]);
      if(width>1)pixels=mip(pixels,width);
    }
  }
  return texture.createView({dimension:"2d-array"});
}
