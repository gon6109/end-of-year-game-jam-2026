struct Scene {
  boat:vec4f, // position, time, heading
  sea:vec4f, // crest, strength, storm, dawn
  motion:vec4f, // grid shift, speed, step
  light:vec4f,
  weather:vec4f,
  view:vec4f,
  deckLamp:vec4f // 船からの相対位置と光量
}
@group(0) @binding(0) var<uniform> u:Scene;
@group(0) @binding(1) var<storage,read> field:array<vec2f>;
@group(0) @binding(2) var<storage,read_write> dest:array<vec2f>;

fn sampleWake(p:vec2i)->vec2f {
  if(any(p<vec2i(0)) || any(p>=vec2i(256))){return vec2f(0);}
  return field[p.y*256+p.x];
}
@compute @workgroup_size(8,8)
fn simulate(@builtin(global_invocation_id) id:vec3u){
  let p=vec2i(id.xy)+vec2i(u.motion.xy);
  let old=sampleWake(p);
  let lap=sampleWake(p+vec2i(1,0)).x+sampleWake(p-vec2i(1,0)).x+
          sampleWake(p+vec2i(0,1)).x+sampleWake(p-vec2i(0,1)).x-4*old.x;
  let delta=(vec2f(id.xy)-128)*.16+u.light.zw-3*vec2f(sin(u.boat.w),cos(u.boat.w));
  let v=(old.y+(lap*160-1.8*old.y+u.motion.z*9*exp(-dot(delta,delta)*3))*u.motion.w);
  dest[id.y*256+id.x]=vec2f(old.x+v*u.motion.w,v);
}

fn wakeHeight(q:vec2f)->f32{
  let grid=(q-u.light.zw)/.16+128;
  let i=vec2i(floor(grid));
  let f=fract(grid);
  return mix(mix(sampleWake(i).x,sampleWake(i+vec2i(1,0)).x,f.x),
               mix(sampleWake(i+vec2i(0,1)).x,sampleWake(i+vec2i(1,1)).x,f.x),f.y);
}
@group(0) @binding(12) var longWaves:texture_2d<f32>;
@group(0) @binding(13) var shortWaves:texture_2d<f32>;

// 画素中心を計算格子に合わせ、高さと水平勾配を同じ位置から読む。
fn waveField(w:vec2f,footprint:f32)->vec3f{
  let center=.5/vec2f(textureDimensions(longWaves));
  let large=textureSampleLevel(longWaves,linearRepeat,w/92.+center,0).rgb;
  let fine=textureSampleLevel(shortWaves,linearRepeat,w/17.+center,0).rgb;
  let a=(large*255.-128.)/vec3f(127,254,254);
  let b=(fine*255.-128.)/vec3f(127./.095,254,254);
  return a*(1.+3.6*u.sea.z)*(1.-smoothstep(.55,2.,footprint))
    +b*(1.+.65*u.sea.z)*(1.-smoothstep(.065,.32,footprint));
}
fn height(q:vec2f)->f32{
  let d=q.y-u.sea.x;
  return waveField(q+u.boat.xy,0.).x+u.sea.y*exp(-d*d*.65)+wakeHeight(q);
}
fn forward()->vec2f {return vec2f(sin(u.view.x),cos(u.view.x));}
fn camera(p:vec3f)->vec3f {
  let f=forward();
  let z=dot(p.xz,f)+u.view.y;
  let y=p.y-u.view.z;
  return vec3f(dot(p.xz,vec2f(f.y,-f.x)),.98*y+.199*z,.98*z-.199*y);
}
fn project(p:vec3f)->vec4f{
  let v=camera(p);
  return vec4f(v.x*.872,v.y*1.55,v.z-.15,v.z);
}
// カメラは船尾の外にあるので、霧の濃さは甲板からの距離で決める。
// 近くの波頭を残し、灯台までの光路には往路と散乱後の減衰をかける。
const stormFog=vec3f(.032,.058,.091);
fn blackout()->f32{return smoothstep(.0,1.,u.sea.z);}
fn transmittance(distance:f32)->f32{
  return exp(-max(0.,distance-4.)*.105*blackout());
}
fn stormMist(color:vec3f,p:vec3f)->vec3f{
  return mix(stormFog,color,transmittance(length(p)));
}
fn sky(uv:vec2f)->vec3f{
  let f=forward();
  let horizontal=f*(.98+.199*uv.y/1.55)+vec2f(f.y,-f.x)*uv.x/.872;
  let ray=normalize(vec3f(horizontal.x,.98*uv.y/1.55-.199,horizontal.y));
  let cloud=clouds(ray.xz,asin(ray.y));
  let angle=length(ray-sourceDir());
  let radius=mix(.018,.011,sunrise());
  let disc=1.-smoothstep(radius-.0015,radius+.0015,angle);
  let tint=sqrt(sourceTint());
  var col=atmosphere(ray.xz,ray.y)+stars(ray);
  col+=tint*(disc+.38*exp(-angle*22)+.092*exp(-angle*5))*smoothstep(-.004,.006,ray.y);
  let rim=(vec3f(.09,.13,.19)+tint*(.19+.42*exp(-angle*6)))*(1.-.68*u.sea.z);
  let diffuse=sqrt(skyFill())*(.86-.34*u.sea.z);
  let dawnTint=vec3f(.19,.065,.047)*sunVisible()*(1.-u.sea.z);
  let bottom=(vec3f(.029,.046,.073)+dawnTint)*cloud.x+diffuse*cloud.z;
  col=col*(1.-cloud.x)+bottom+rim*cloud.y;
  let murk=mix(stormFog,vec3f(.011,.022,.046),smoothstep(0.,.36,ray.y));
  let overcast=mix(col,murk+cloud.y*vec3f(.021,.034,.046),blackout());
  let bank=1.-smoothstep(.0,.14,max(.0,ray.y));
  return mix(overcast,stormFog,bank*smoothstep(.0,.46,u.sea.z));
}
fn seaColor(p:vec3f,eye:vec3f,slope:vec2f,footprint:f32)->vec3f{
  let grad=slope;
  let normal=normalize(vec3f(-grad.x,1,-grad.y));
  let reflected=reflect(-eye,normal);
  let light=sourceDir();
  let ambientClear=cloudTransmission(p,light);
  let clear=ambientClear*boatVisibility(p,light);
  let fresnel=.02+.98*pow(1.-clamp(dot(normal,eye),0.,1.),5.);
  // 波の裏が水平線より下を向いた場合、水平線の赤を引き延ばさない。
  let env=atmosphere(reflected.xz,max(0.,reflected.y));
  let skyLight=mix(skyFill(),env*env,smoothstep(-.055,.085,reflected.y));
  let deep=vec3f(.003,.036,.083)+vec3f(.006,.052,.064)*smoothstep(-.15,.38,p.y);
  // 影の中にも空からの反射を残す。直射のきらめきは遮蔽に従う。
  let fill=.54+.46*ambientClear;
  var color=mix(deep,skyLight,fresnel)*fill*(1.-.34*(ambientClear-clear));
  let width=.012+.035*smoothstep(.025,.36,footprint)+.015*u.sea.z;
  let miss=max(0.,1.-dot(reflected,light));
  let glitter=.022*width/((miss+width)*(miss+width));
  color+=sourceTint()*clear*glitter*(.32+fresnel);
  let dark=blackout();
  color*=mix(1.,.058,dark);
  // 船灯の外側でも、崩れかけた横波の稜線は視認できるようにする。
  let crest=smoothstep(.21,1.05,p.y);
  let face=clamp(dot(normal,vec3f(.38,.72,-.56)),0.,1.);
  color+=dark*vec3f(.019,.054,.081)*crest*(.19+.81*face);
  let toLamp=vec3f(u.light.x,25.,u.light.y)-p;
  let alignment=max(0.,dot(reflected,normalize(toLamp)));
  color+=vec3f(1,.76,.4)*pow(alignment,95.)*min(1.,95./length(toLamp))*transmittance(length(toLamp));
  let toDeck=u.deckLamp.xyz-p;
  let localLight=lanternLight(p);
  let lambert=max(0.,dot(normal,normalize(toDeck)));
  color+=localLight*(.038+.38*dark*lambert+1.42*pow(max(0.,dot(reflected,normalize(toDeck))),34.));
  return color;
}
@group(0) @binding(17) var finishes:texture_2d_array<f32>;
@group(0) @binding(18) var mapSampler:sampler;
struct ClothNode {
  point:vec4f,
  normal:vec4f,
}
@group(0) @binding(19) var<storage,read> sailNodes:array<ClothNode>;
struct Out {
  @builtin(position) clip:vec4f,
  @location(0) pos:vec3f,
  @location(1) color:vec4f,
  @location(2) surfaceUV:vec3f,
  @location(3) sailNormal:vec3f,
}
@vertex fn vertex(@builtin(vertex_index) id:u32,@location(0) center:vec4f,
 @location(1) size:vec4f,@location(2) paint:vec4f,@location(3) tilt:vec4f,@location(4) finish:vec4f)->Out{
  var p:vec3f;
  if(paint.w == -2.){
    let uv=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3))[id];
    return Out(vec4f(uv,.99999,1),vec3f(uv,0),paint,vec3f(0),vec3f(0));
  }
  if(paint.w==0){
    let k=id/6u;
    let cell=vec2u(k%320u,k/320u)+array<vec2u,6>(vec2u(0),vec2u(1,0),vec2u(1),vec2u(0),vec2u(1),vec2u(0,1))[id%6u];
    let along=f32(cell.y)/240.;
    let depth=min(5.,u.view.z*.74)/(1.004-along)-u.view.y;
    let f=forward();
    let q=f*depth+vec2f(f.y,-f.x)*(f32(cell.x)-160.)*.0095*(depth+u.view.y);
    p=vec3f(q.x,height(q),q.y);
    return Out(project(p),p,paint,vec3f(0),vec3f(0));
  }
  return objectVertex(id,center,size,paint,tilt,finish);
}

// 帆の変形と船の揺れは通常描画と光源からの描画で共有する。
fn objectVertex(id:u32,center:vec4f,size:vec4f,paint:vec4f,tilt:vec4f,finish:vec4f)->Out{
  var surfaceUV=vec3f(0);
  var sailNormal=vec3f(0);
  var clothPaint=paint;
  var p:vec3f;
  let k=id/6u;
  let uv=vec2f(vec2u(k%12u,k/12u)+array<vec2u,6>(vec2u(0),vec2u(1,0),vec2u(1),vec2u(0),vec2u(1),vec2u(0,1))[id%6u]);
  let a=uv.x*.523599;
  let b=uv.y*.523599;
  var r=pow(max(.000001,sin(b)),max(0.,size.w));
  var h=cos(b);
  if(size.w==0){ r=select(1.,0.,uv.y==0 || uv.y==6); h=clamp(h*2.,-1.,1.); }
  if(size.w == -1.){
    // 甲板の板は角を落とした矩形断面にする。
    let axis=vec2f(cos(a),sin(a));
    let edge=sign(axis)*pow(abs(axis),vec2f(.16))*pow(max(.000001,sin(b)),.12);
    p=vec3f(edge.x,h,edge.y)*size.xyz;
  }else{
    p=vec3f(r*cos(a),h,r*sin(a))*size.xyz;
  }


  // 物体座標に模様を固定し、傾斜や旋回に追従させる。
  let wrap=uv.x/12.*max(1.,round(6.283185*size.x));
  var coords=select(vec2f(wrap,p.y),vec2f(p.x,p.z+.52*p.y),size.y<max(size.x,size.z));
  if(size.w == -1.){
    coords=vec2f(p.z,p.x+center.z*.83);
  }else if(finish.y==4.){
    let node=sailNodes[id];
    let uvCloth=vec2f(node.point.w,node.normal.w);
    p=node.point.xyz;
    coords=uvCloth*vec2f(2.85,3.7);
    var normal=node.normal.xyz;
    if(size.w == -2.){
      // 見かけの風下を長軸に取り、固定端から先端へ波を送る。
      let x=uvCloth.x;
      let stripe=smoothstep(.05,.11,x)*(1.-smoothstep(.16,.22,x));
      clothPaint=vec4f(mix(paint.rgb,vec3f(1.,.91,.66),stripe),paint.w);
      let speed=min(25.,u.weather.w);
      let taut=smoothstep(0.,6.,speed);
      let phase=x*10.-u.boat.z*(6.+speed*1.35);
      let sway=(.037+.062*taut)*x;
      let flap=sin(phase)+.28*sin(phase*1.62);
      let rise=size.y*(uvCloth.y-.5*(1.-x));
      p=vec3f(sway*flap,rise-.52*(1.-taut)*x*x+.036*x*cos(phase),
              size.x*x*(.43+.57*taut));
      let slope=(.037+.062*taut)*flap+10.*sway*(cos(phase)+.4536*cos(phase*1.62));
      normal=normalize(vec3f(size.x*(.43+.57*taut),0,-slope));
      coords=uvCloth*size.xy;
    }
    sailNormal=vec3f(normal.x*cos(center.w)+normal.z*sin(center.w),normal.y,
                     normal.z*cos(center.w)-normal.x*sin(center.w));
  }else if(finish.y==2.){
    coords=vec2f(wrap,p.y);
  }
  surfaceUV=vec3f(coords,finish.y);
  p=vec3f(p.x,p.y*cos(finish.x)-p.z*sin(finish.x),p.z*cos(finish.x)+p.y*sin(finish.x));
  p=vec3f(p.x*cos(center.w)+p.z*sin(center.w),p.y,p.z*cos(center.w)-p.x*sin(center.w));
  p+=center.xyz;
  if(tilt.w==1.){
    // 船首と船尾の高さの差で縦揺れし、マストも甲板と一緒に傾く。
    let roll=tilt.x;
    let pitch=tilt.y;
    let local=vec3f(p.x*cos(roll)-p.y*sin(roll),p.x*sin(roll)+p.y*cos(roll),p.z);
    let z=local.z*cos(pitch)-local.y*sin(pitch);
    let f=vec2f(sin(u.boat.w),cos(u.boat.w));
    if(finish.y==4.){
      let nr=vec3f(sailNormal.x*cos(roll)-sailNormal.y*sin(roll),
                   sailNormal.x*sin(roll)+sailNormal.y*cos(roll),sailNormal.z);
      let dir=vec2f(f.y,-f.x)*nr.x+f*(nr.z*cos(pitch)-nr.y*sin(pitch));
      sailNormal=vec3f(dir.x,nr.y*cos(pitch)+nr.z*sin(pitch),dir.y);
    }
    let pos=vec2f(f.y,-f.x)*local.x+f*z;
    p=vec3f(pos.x,tilt.z+local.y*cos(pitch)+local.z*sin(pitch),pos.y);
  }

  return Out(project(p),p,clothPaint,surfaceUV,sailNormal);
}
@group(0) @binding(22) var hullDepth:texture_depth_2d;
@group(0) @binding(23) var shadowFilter:sampler_comparison;

// 船を原点にした平行光投影。船体から離れたマストの影も低い月の角度で収める。
fn lightSpace(p:vec3f,l:vec3f)->vec3f{
  let axis=normalize(vec3f(l.z,0.,-l.x));
  let up=cross(l,axis);
  let q=p-vec3f(0,2.,0);
  return vec3f(dot(q,axis)/8.,dot(q,up)/7.,.5-dot(q,l)/80.);
}

@vertex fn castShadow(@builtin(vertex_index) id:u32,@location(0) center:vec4f,
 @location(1) size:vec4f,@location(2) paint:vec4f,@location(3) tilt:vec4f,@location(4) finish:vec4f)
 ->@builtin(position) vec4f{
  let point=objectVertex(id,center,size,paint,tilt,finish).pos;
  return vec4f(lightSpace(point,sourceDir()),1.);
}

@group(0) @binding(24) var lampDepth:texture_depth_cube;
@group(0) @binding(25) var<uniform> lampFace:u32;
const lampNear=.11;
const lampFar=13.;

fn lampZ(distance:f32)->f32{
  return (distance-lampNear)*lampFar/(lampFar-lampNear);
}
@vertex fn castLamp(@builtin(vertex_index) id:u32,@location(0) center:vec4f,
 @location(1) size:vec4f,@location(2) paint:vec4f,@location(3) tilt:vec4f,@location(4) finish:vec4f)
 ->@builtin(position) vec4f{
  let d=objectVertex(id,center,size,paint,tilt,finish).pos-u.deckLamp.xyz;
  // キューブの面順は +X, -X, +Y, -Y, +Z, -Z。描画面の上端がテクスチャの v=0。
  let q=array<vec3f,6>(vec3f(-d.z,d.y,d.x),vec3f(d.z,d.y,-d.x),
    vec3f(d.x,-d.z,d.y),vec3f(d.x,d.z,-d.y),vec3f(d.x,d.y,d.z),vec3f(-d.x,d.y,-d.z))[lampFace];
  return vec4f(q.xy,lampZ(q.z),q.z);
}
fn lanternLight(p:vec3f)->vec3f{
  let d=p-u.deckLamp.xyz;
  let dist=length(d);
  if(dist>lampFar || dist<.025){return vec3f(0);}
  let major=max(abs(d.x),max(abs(d.y),abs(d.z)));
  let reference=lampZ(major)/major-.00014;
  let visible=textureSampleCompareLevel(lampDepth,shadowFilter,d,reference);
  let strength=u.deckLamp.w*visible*(1.-smoothstep(8.,lampFar,dist));
  return vec3f(1.,.47,.135)*strength/(.52+dot(d,d));
}

fn boatVisibility(p:vec3f,l:vec3f)->f32{
  let q=lightSpace(p,l);
  if(any(abs(q.xy)>vec2f(.995)) || q.z<=0. || q.z>=1.){return 1.;}
  let uv=q.xy*vec2f(.5,-.5)+.5;
  let texel=1./vec2f(textureDimensions(hullDepth));
  let depth=q.z-.00016;
  var visible=0.;
  for(var i=0;i<4;i++){
    let offset=array<vec2f,4>(vec2f(-.62,-.32),vec2f(.32,-.62),vec2f(.62,.32),vec2f(-.32,.62))[i];
    visible+=textureSampleCompareLevel(hullDepth,shadowFilter,uv+offset*texel,depth);
  }
  return mix(visible*.25,1.,smoothstep(.9,.995,max(abs(q.x),abs(q.y))));
}

// 雲マップの R は光線に沿う不透明度。月と朝日の直射だけを遮る。
fn cloudTransmission(p:vec3f,light:vec3f)->f32{
  if(light.y<=0.){return 0.;}
  let ray=normalize(light*(500./max(.045,light.y))+p);
  let cover=clouds(ray.xz,asin(ray.y)).x;
  return (1.-.94*u.sea.z)*(1.-cover);
}
fn directLight(p:vec3f,light:vec3f)->f32{
  return cloudTransmission(p,light)*boatVisibility(p,light);
}
@fragment fn fragment(v:Out)->@location(0) vec4f{
  let p=v.pos;
  let eye=normalize(vec3f(0,u.view.z,0)-vec3f(forward().x,0,forward().y)*u.view.y-p);
  let dx=dpdx(p);
  let dy=dpdy(p);
  let footprint=max(length(dx.xz),length(dy.xz));
  let uv=v.surfaceUV.xy;
  let du=dpdx(uv);
  let dv=dpdy(uv);
  var n=normalize(cross(dx,dy));
  if(v.color.w == -2.){
    return vec4f(sky(p.xy),1);
  }
  if(v.surfaceUV.z==4.){n=normalize(v.sailNormal);}
  if(dot(n,eye)<0){n=-n;}
  if(v.color.w==0){
    let w=p.xz+u.boat.xy;
    let swell=waveField(w,footprint).yz;
    let d=p.z-u.sea.x;
    var slope=swell-vec2f(0,1.3*d*u.sea.y*exp(-d*d*.65));
    if(all(abs(p.xz)<vec2f(21.))){
      let x=vec2f(.16,0);
      let z=vec2f(0,.16);
      slope+=vec2f(wakeHeight(p.xz+x)-wakeHeight(p.xz-x),
                   wakeHeight(p.xz+z)-wakeHeight(p.xz-z))/.32;
    }
    let sea=seaColor(p,eye,slope,footprint);
    let mist=1.-exp(-max(0.,camera(p).z-45.)*(.002+.019*u.sea.z));
    let horizon=mix(atmosphere(p.xz,.001),vec3f(.125,.19,.26),u.sea.z);
    return vec4f(stormMist(mix(sqrt(max(sea,vec3f(0))),horizon,mist),p),1);
  }
  var reflectance=vec3f(.035);
  var rough=max(.17,v.color.w);
  var film=0.;
  var fabric=0.;
  var occlusion=1.;
  if(v.surfaceUV.z>.5){
    let layer=i32(round(v.surfaceUV.z))-1;
    let scale=array<vec2f,5>(vec2f(.69,.58),vec2f(.38,.96),vec2f(1.4,1.1),
                              vec2f(.68,.72),vec2f(1.45,1.56))[layer];
    let period=select(scale,vec2f(1.,scale.y),layer==1||layer==2);
    let texel=textureSampleGrad(finishes,mapSampler,uv*period,layer,du*period,dv*period);
    let water=textureSampleGrad(finishes,mapSampler,uv*.51,5,du*.51,dv*.51);
    let tangent=dx*dv.y-dy*du.y;
    let bitangent=dy*du.x-dx*dv.x;
    let handedness=sign(du.x*dv.y-du.y*dv.x);
    let t=tangent*handedness/max(.000001,length(tangent));
    let b=bitangent*handedness/max(.000001,length(bitangent));
    let weave=layer==3;
    let metal=layer==2;
    let varnish=layer==0 || layer==1;
    let wet=smoothstep(.48-.34*u.sea.z,.74-.27*u.sea.z,water.b);
    film=select(.12,.76,varnish||layer==4)*wet;
    let detail=texel.rg*2.-1.;
    let bead=(water.rg*2.-1.)*u.sea.z;
    let bump=detail*(1.-film*.52)+bead;
    n=normalize(n+t*bump.x+b*bump.y);
    rough=clamp(.32*rough+.68*texel.b-.13*film,.16,.96);
    reflectance=select(vec3f(.072),v.color.rgb,metal)*texel.a;
    occlusion=select(1.,.62+.52*texel.a,layer==0);
    fabric=select(0.,texel.a,weave);
  }
  let l=sourceDir();
  let halfDir=normalize(l+eye);

  let a2=pow(min(1.,rough),4.);
  let nh=max(0.,dot(n,halfDir));
  let spec=a2/(3.14159*pow(nh*nh*(a2-1)+1,2.));
  let moon=directLight(p+n*.018,l)*(moonPower()+sunVisible());
  let lamp=p-vec3f(u.light.x,25.,u.light.y);
  let beam=beaconAxis().xz;
  let fog=smoothstep(.975,1.,dot(normalize(lamp.xz),beam))*exp(-length(lamp)*.018)*exp(-abs(lamp.y)*.09);
  let warm=lanternLight(p+n*.016);
  let blue=mix(vec3f(.55,.81,1),vec3f(1,.58,.32),sunVisible());
  let fill=1.-.91*blackout();
  var rgb=v.color.rgb*(blue*(.34*occlusion*fill+moon*max(0.,dot(n,l)))+warm*occlusion+fog);
  let lantern=u.deckLamp.xyz-p;
  let lampDir=normalize(lantern);
  let gloss=pow(max(0.,dot(n,normalize(eye+lampDir))),2./(rough*rough));
  let fresnel=reflectance+(1.-reflectance)*pow(1.-clamp(dot(n,eye),0.,1.),5.);
  if(v.surfaceUV.z>.5){
    let refl=reflect(-eye,n);
    let env=atmosphere(refl.xz,max(.001,refl.y));
    let edge=1.-clamp(dot(n,eye),0.,1.);
    let coat=.04+.96*pow(edge,5.);
    let ambient=mix(vec3f(.012,.043,.079),env*env,smoothstep(-.18,.14,refl.y));
    rgb+=ambient*fill*(fresnel*(1.-.78*rough)+film*coat);
    // 船灯の反射と水平線の映り込み。ニスや塗膜の光沢は視線が浅くなるほど強い。
    let glossBand=exp(-abs(refl.y-.12)/(.045+.29*rough));
    let polish=(1.-rough)*(1.-rough);
    rgb+=blue*(.085*fill+moon*.52)*glossBand*(fresnel*1.75+film*.29)*polish;
    rgb+=warm*(reflectance+.16*film)*gloss*min(6.,1.3/(rough*rough));
    rgb+=warm*max(0.,dot(n,lampDir))*.16;
    rgb+=fabric*blue*(.21*fill*pow(edge,3.)+.72*moon*max(0.,dot(-n,l)));
  }else{
    rgb+=warm*reflectance*gloss*2.2;
  }
  rgb+=blue*moon*min(vec3f(1.7),spec*fresnel)+vec3f(.95,.89,.66)*(fog*.46+.8/(.4+dot(lamp,lamp)));

  if(v.color.w<0){rgb=v.color.rgb;}
  if(v.color.w == -3.){
    let edge=1.-abs(dot(n,eye));
    rgb=mix(vec3f(1.6,1.07,.49),v.color.rgb,smoothstep(.24,.92,edge))*sqrt(u.deckLamp.w)*.53;
  }
  if(v.color.w>0.){rgb+=fill*skyFill()*v.color.rgb*(.17+.15*n.y); }
  let haze=1.-exp(-max(0.,camera(p).z-28.)*(.003+.018*u.sea.z));
  let horizon=mix(atmosphere(p.xz,.001),vec3f(.125,.19,.26),u.sea.z);
  return vec4f(stormMist(mix(sqrt(max(rgb,vec3f(0))),horizon,haze),p),1);
}


struct FoamVertex {
  @builtin(position) clip:vec4f,
  @location(0) uv:vec2f,
  @location(1) light:f32,
  @location(2) amber:f32,
}

struct FoamInput {
  drop:vec4f,
  history:vec4f,
}
@group(0) @binding(14) var<storage,read> particles:array<FoamInput>;
@group(0) @binding(15) var<storage,read> flowIn:array<vec4f>;
@group(0) @binding(16) var<storage,read_write> flowOut:array<vec4f>;

// xy は発生時の運動に加える水平変位、zw は水面から受けた速度。
@compute @workgroup_size(64)
fn advectFoam(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=arrayLength(&particles)){return;}
  let input=particles[i];
  if(input.drop.y>0.){
    flowOut[i]=vec4f(0);
    return;
  }
  var state=vec4f(0);
  if(input.history.x>=0.){state=flowIn[u32(input.history.x)];}
  let q=input.drop.xz+state.xy;
  let d=q.y-u.sea.x;
  let dx=vec2f(.16,0);
  let dz=vec2f(0,.16);
  let wake=vec2f(wakeHeight(q+dx)-wakeHeight(q-dx),wakeHeight(q+dz)-wakeHeight(q-dz))/.32;
  let slope=waveField(q+u.boat.xy,0.).yz+ wake-vec2f(0,1.3*d*u.sea.y*exp(-d*d*.65));
  let dt=u.motion.w;
  let velocity=(state.zw-9.81*slope*dt)*exp(-1.45*dt);
  flowOut[i]=vec4f(state.xy+(state.zw+velocity)*(.5*dt),velocity);
}
@vertex fn foamVertex(@builtin(vertex_index) id:u32,@builtin(instance_index) i:u32)->FoamVertex{
  let drop=particles[i].drop;
  let locationXZ=drop.xz+flowIn[i].xy;
  let uv=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(1,1),
                       vec2f(-1,-1),vec2f(1,1),vec2f(-1,1))[id];
  let p=vec3f(locationXZ.x,height(locationXZ)+drop.y+.018,locationXZ.y);
  let clip=project(p);
  let airborne=smoothstep(0.,.055,drop.y);
  let extent=vec2f(.872,1.55*mix(.46,1.,airborne))*drop.w;
  let alpha=min(1.,drop.w*650./max(.1,clip.w));
  let sunbeam=directLight(p,sourceDir())*(moonPower()+sunVisible());
  let nearby=length(p-u.deckLamp.xyz);
  let glow=1.-smoothstep(2.,11.,nearby);
  let opacity=mix(1.,(.38+.62*glow)*transmittance(length(p)),blackout());
  return FoamVertex(clip+vec4f(uv*extent,0,0),uv,alpha*(.73+.27*sunbeam)*opacity,glow*blackout());
}
@fragment fn foamFragment(f:FoamVertex)->@location(0) vec4f{
  let r=dot(f.uv,f.uv);
  let opacity=(1.-smoothstep(.18,1.,r))*f.light;
  let highlight=max(0.,1.-length(f.uv-vec2f(-.22,.32)));
  let spray=mix(vec3f(.55,.78,.88),vec3f(1.,.64,.29),f.amber);
  return vec4f(spray+highlight*vec3f(.44,.23,.12),opacity);
}

// ガラスの直近だけを淡くにじませる。マストや帆が手前にあれば深度で隠れる。
@group(0) @binding(26) var sceneDepth:texture_depth_2d;
fn beaconAxis()->vec3f{
  let a=u.boat.z*.65+2.43;
  return normalize(vec3f(cos(a),-.035,sin(a)));
}

struct Halo {
  @builtin(position) clip:vec4f,
  @location(0) uv:vec2f,
  @location(1) @interpolate(flat) visibility:vec2f,
}
// 発光体の表面まで見通せるときだけレンズに光がにじむ。
fn visibleLamp(pos:vec4f,front:f32)->f32{
  if(pos.w<=front || any(abs(pos.xy)>vec2f(pos.w))){return 0.;}
  let size=vec2f(textureDimensions(sceneDepth));
  let center=(pos.xy/pos.w*vec2f(.5,-.5)+.5)*size;
  let depth=1.-.15/(pos.w-front);
  var sum=0.;
  for(var i=0;i<5;i++){
    let offset=array<vec2f,5>(vec2f(0),vec2f(1,0),vec2f(-1,0),vec2f(0,1),vec2f(0,-1))[i];
    let texel=clamp(vec2i(center+offset),vec2i(0),vec2i(size)-1);
    sum+=select(0.,.2,textureLoad(sceneDepth,texel,0)>=depth);
  }
  return sum;
}
fn beaconPos()->vec3f{return vec3f(u.light.x,25.,u.light.y);}
@vertex fn haloVertex(@builtin(vertex_index) id:u32)->Halo{
  let uv=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3))[id];
  let visibility=vec2f(visibleLamp(project(u.deckLamp.xyz),.26),visibleLamp(project(beaconPos()),3.));
  return Halo(vec4f(uv,0,1),uv,visibility);
}

// レンズの散乱と絞りの光条。半径は画面の縦横比を補正して測る。
fn glare(uv:vec2f,clip:vec4f,extent:f32)->f32{
  if(clip.w<=0.){return 0.;}
  let q=(uv-clip.xy/clip.w)*vec2f(1.77778,1)/extent;
  let r=length(q);
  if(r>=1.){return 0.;}
  let rays=abs(sin(atan2(q.y,q.x+.000001)*4.+.11));
  let spikes=exp(-r*(4.6+49.*rays));
  let veil=.63*exp(-4.6*r)+1.25*exp(-18.*r);
  return (veil+.64*spikes)*(1.-smoothstep(.68,1.,r));
}

// 視線に沿って灯台の円錐と重なる部分だけを積分し、海面・甲板・帆の手前で止める。
fn lightShaft(origin:vec3f,ray:vec3f,limit:f32,axis:vec3f)->f32{
  let reach=420.;
  let cosA=dot(ray,axis);
  let side=ray-axis*cosA;
  let delta=origin-axis*dot(origin,axis);
  let dist2=dot(side,side);
  // まず光軸上の有効区間に制限し、軸にほぼ正対したときも無駄な空間を積分しない。
  let originZ=dot(origin,axis);
  let inv=1./select(cosA,.00001,abs(cosA)<.00001);
  let ends=vec2f(-originZ,reach-originZ)*inv;
  let near=select(max(0.,min(ends.x,ends.y)),0.,abs(cosA)<.00001);
  let far=select(min(limit,max(ends.x,ends.y)),limit,abs(cosA)<.00001);
  if(far<=near){return 0.;}
  let radius=2.4+.074*max(originZ+near*cosA,originZ+far*cosA);
  let closest=-dot(delta,side)/max(.000001,dist2);
  let halfSpan=sqrt(max(0.,(radius*radius-dot(delta,delta))/max(.000001,dist2)+closest*closest));
  let start=max(near,closest-halfSpan);
  let end=min(far,closest+halfSpan);
  if(end<=start){return 0.;}
  let stepSize=(end-start)/16.;
  var sum=0.;
  for(var i=0;i<16;i++){
    let d=start+(f32(i)+.5)*stepSize;
    let p=origin+ray*d;
    let along=dot(p,axis);
    if(along<0. || along>reach){continue;}
    let radial=p-axis*along;
    let width=2.4+.074*along;
    let r2=dot(radial,radial)/(width*width);
    let density=exp(-3.6*r2)*(1.-smoothstep(.6,1.,r2));
    let haze=.88+.12*cos(.087*p.x+.064*p.z+u.boat.z*.71)*sin(.21*p.y+u.boat.z*.31);
    let scatter=haze*exp(-along*.006)*(1.-smoothstep(270.,reach,along));
    sum+=density*scatter*exp(-d*u.sea.z*.0025);
  }
  let forwardScatter=pow(max(0.,-cosA),12.);
  return sum*stepSize*(.041+.054*u.sea.z)*(.76+forwardScatter*.46);
}

@fragment fn haloFragment(v:Halo)->@location(0) vec4f{
  let f=forward();
  let horizontal=f*(.98+.199*v.uv.y/1.55)+vec2f(f.y,-f.x)*v.uv.x/.872;
  let raw=vec3f(horizontal.x,.98*v.uv.y/1.55-.199,horizontal.y);
  let ray=normalize(raw);
  let depth=textureLoad(sceneDepth,vec2i(v.clip.xy),0);
  let limit=.15*length(raw)/max(.00001,1.-depth);
  let cameraPos=vec3f(-f.x*u.view.y,u.view.z,-f.y*u.view.y);
  let origin=cameraPos-beaconPos();
  let axis=beaconAxis();
  let toward=pow(max(0.,dot(axis,normalize(origin))),98.);
  let rangeToTower=length(origin);
  let transmission=transmittance(rangeToTower);
  var air=0.;
  if(transmission>.001){
    air=lightShaft(origin,ray,limit,axis)*transmission;
  }
  let tower=project(beaconPos());
  let deck=project(u.deckLamp.xyz);
  let deckGlow=glare(v.uv,deck,clamp(2.9/max(.01,deck.w),.09,.38));
  let beaconGlow=glare(v.uv,tower,clamp(.139+6./max(.01,tower.w),.14,.43));
  let strength=transmission*exp(-rangeToTower*u.sea.z*.0025)*(1.-sunrise()*.52);
  let light=vec3f(1.,.88,.61)*(air*(1.-.55*sunrise())+v.visibility.y*beaconGlow*strength*(.8+toward*1.6));
  return vec4f(light+vec3f(1.,.57,.18)*deckGlow*v.visibility.x*u.deckLamp.w*.55,0);
}
