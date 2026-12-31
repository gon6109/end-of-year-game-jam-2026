@group(0) @binding(3) var cloudMap:texture_2d<f32>;
@group(0) @binding(4) var linearRepeat:sampler;
@group(0) @binding(5) var cloudOutput:texture_storage_2d<rgba8unorm,write>;
@group(0) @binding(6) var volume:texture_3d<f32>;

// 大きな雲域を先に決め、密度の高い部分だけ雲頂を持ち上げる。
fn density(p:vec3f)->f32{
  let storm=u.sea.z;
  let base=p.xz*.015+vec2f(.234,.413);
  let region=textureSampleLevel(volume,linearRepeat,vec3f(base.x,.42,base.y),0).r;
  let body=textureSampleLevel(volume,linearRepeat,p*vec3f(.042,.038,.042),0).r;
  let detail=textureSampleLevel(volume,linearRepeat,p*.17,0).r;
  let mass=.61*region+.29*body+.1*detail;
  let cover=smoothstep(.51-.315*storm,.68-.25*storm,mass);
  let top=.13+.82*cover;
  let bottom=.045+.09*(1.-body);
  let layer=smoothstep(bottom,bottom+.09,p.y)*(1.-smoothstep(top*.65,top,p.y));
  return cover*layer*(.48+.85*body);
}
// カメラの上端は仰角約 0.37 rad。水平線の下や映らない天頂に割く画素を減らす。
const cloudLimit=.40;
@compute @workgroup_size(8,8)
fn bakeClouds(@builtin(global_invocation_id) id:vec3u){
  let uv=(vec2f(id.xy)+.5)/vec2f(textureDimensions(cloudOutput));
  let azimuth=uv.x*6.283185;
  let elevation=max(.045,uv.y*cloudLimit);
  let ray=vec2f(sin(azimuth),cos(azimuth))/tan(elevation);
  // 雲層の厚さを単位とする。風の移動を早送りし、船の移動は視差に使う。
  let drift=u.boat.xy/300.-u.weather.yz/46.;
  let light=sourceDir();
  var transmission=1.;
  var scatter=0.;
  var bounce=0.;
  // 低い視線ほど横方向のサンプル間隔が開く。水平線付近は雲層を細かく刻む。
  let steps=clamp(13./tan(elevation),40.,112.);
  let dh=1./steps;
  let extinctionPerHeight=.34*24./max(.3,sin(elevation));
  // 隣り合う光線が同じ高さを拾わないよう、天球上に固定した位相でずらす。
  let jitter=fract(52.982*fract(dot(vec2f(id.xy),vec2f(.06711056,.00583715))));
  for(var i=0;i<112;i++){
    if(f32(i)>=steps || transmission<.012){break;}
    let span=min(1.,steps-f32(i))*dh;
    let h=f32(i)*dh+jitter*span;
    let q=ray*(1.45+h)+drift;
    let p=vec3f(q.x,h,q.y);
    let mass=density(p);
    if(mass>0.){
      let toward=vec3f(light.x,max(.24,light.y),light.z);
      let shadow=density(p+toward*.27)+density(p+toward*.67);
      let lit=exp(-1.95*shadow);
      let opacity=1.-exp(-mass*extinctionPerHeight*span);
      // 雲底に近いほど海からの照り返しを受け、厚い部分では遮られる。
      bounce+=transmission*opacity*(1.-.66*h)*exp(-.54*mass);
      scatter+=transmission*opacity*(.11+.89*lit);
      transmission*=1.-opacity;

    }
  }
  // 凪の雲間。天球の透過率を変えるため、海面・帆への直射と空の見え方が一致する。
  let gap=length(vec2f(azimuth-1.96+.044*sin(drift.y*.65),elevation-.23));
  let clearing=(1.-smoothstep(.055,.24,gap))*moonPower()*(1.-smoothstep(.0,.38,u.sea.z));
  let dawnBreak=smoothstep(.9,1.,u.sea.w)*(1.-smoothstep(.04,.21,elevation))*(1.-u.sea.z);
  textureStore(cloudOutput,vec2i(id.xy),vec4f(vec3f(1.-transmission,scatter,bounce)*(1.-max(clearing,dawnBreak)),1));
}

fn clouds(dir:vec2f,elevation:f32)->vec3f{
  let uv=vec2f(atan2(dir.x,dir.y)/6.283185,clamp(elevation/cloudLimit,.004,.996));
  return textureSampleLevel(cloudMap,linearRepeat,uv,0).rgb*smoothstep(.01,.12,elevation);
}

// 雨粒は深度テストで船や波の裏に隠す。
struct Drop {
  @builtin(position) clip:vec4f,
  @location(0) alpha:f32,
}
@vertex fn rainVertex(@builtin(vertex_index) id:u32)->Drop{
  let seed=f32(id/3u)+1.;
  let rand=fract(sin(seed*vec3f(17.3,43.7,91.1))*4387.1);
  let depth=2.+rand.z*26.;
  let velocity=vec2f(.64*sin(u.weather.x),-1.55)*12./depth;
  let xy=fract(rand.xy+velocity*u.boat.z*.45)*2.2-1.1;
  let corner=id%3u;
  let width=.00075+.004/depth;
  let offset=array<vec2f,3>(vec2f(-width,0),vec2f(width,0),velocity*.022)[corner];
  let throughMist=mix(1.,.48*exp(-.052*depth),blackout());
  let opacity=(.14+.27*rand.x)*u.sea.z*throughMist*select(1.,0.,corner==2u);
  return Drop(vec4f((xy+offset)*depth,depth-.15,depth),opacity);
}
@fragment fn rainFragment(drop:Drop)->@location(0) vec4f{
  return vec4f(.67,.84,1,drop.alpha);
}
