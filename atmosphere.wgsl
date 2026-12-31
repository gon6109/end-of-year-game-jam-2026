// ?????????????????????????? km?
@group(0) @binding(7) var opticalOut:texture_storage_2d<rgba16float,write>;
@group(0) @binding(8) var optical:texture_2d<f32>;
@group(0) @binding(9) var skyOut:texture_storage_2d<rgba16float,write>;
@group(0) @binding(10) var skyView:texture_2d<f32>;
@group(0) @binding(11) var edgeSampler:sampler;
const earth=6371.;
const rayleigh=vec3f(.005802,.013558,.0331);
const aerosol=vec3f(.003996);
fn air(h:f32)->vec2f{return exp(-max(h,0.)/vec2f(8.,1.2));}
fn extinction(m:vec2f)->vec3f{return rayleigh*m.x+1.1*aerosol*m.y;}
fn outerDistance(r:f32,mu:f32)->f32{
  return sqrt(r*r*mu*mu+(earth+100.-r)*(earth+100.+r))-r*mu;
}
@compute @workgroup_size(8,8)
fn bakeOptical(@builtin(global_invocation_id) id:vec3u){
  let uv=(vec2f(id.xy)+.5)/vec2f(textureDimensions(opticalOut));
  let r=earth+100.*uv.y*uv.y;
  let mu=uv.x*1.2-.2;
  let stepKm=outerDistance(r,mu)/64.;
  var mass=vec2f(0);
  for(var i=0;i<64;i++){
    let d=(f32(i)+.5)*stepKm;
    let h=sqrt(r*r+d*(d+2.*r*mu))-earth;
    mass+=air(h)*stepKm;
  }
  textureStore(opticalOut,vec2i(id.xy),vec4f(exp(-extinction(mass)),1));
}

fn sourceDir()->vec3f{
  let angle=mix(1.96,1.72,smoothstep(.65,.82,u.sea.w));
  let elevation=select(.23-.37*smoothstep(.23,.46,u.sea.w),
    mix(-.19,.056,smoothstep(.7,1.,u.sea.w)),u.sea.w>.65);
  return vec3f(sin(angle)*cos(elevation),sin(elevation),cos(angle)*cos(elevation));
}
fn moonPower()->f32{return 1.-smoothstep(.34,.46,u.sea.w);}
fn sunrise()->f32{return smoothstep(.72,.99,u.sea.w);}
// 薄明と直射光を分離し、水平線を越えた光源だけが水面に光の道を作る。
fn sunVisible()->f32{
  return smoothstep(.65,.71,u.sea.w)*smoothstep(.0,.021,sourceDir().y);
}
fn sourceTint()->vec3f{
  return vec3f(.65,.86,1)*moonPower()+vec3f(1,.44,.16)*sunVisible();
}

// ????????????????????????????
@compute @workgroup_size(8,8)
fn bakeSky(@builtin(global_invocation_id) id:vec3u){
  let uv=(vec2f(id.xy)+.5)/vec2f(textureDimensions(skyOut));
  let mu=uv.y*uv.y;
  let light=sourceDir();
  let cosine=mu*light.y+sqrt((1.-mu*mu)*(1.-light.y*light.y))*cos(uv.x*3.141593);
  let phaseR=.059683*(1.+cosine*cosine);
  let phaseM=.079577*.3916/pow(max(.001,1.6084-1.56*cosine),1.5);
  let stepKm=outerDistance(earth,mu)/48.;
  var trans=vec3f(1);
  var radiance=vec3f(0);
  for(var i=0;i<48;i++){
    let d=(f32(i)+.5)*stepKm;
    let r=sqrt(earth*earth+d*(d+2.*earth*mu));
    let h=max(0.,r-earth);
    let localMu=(earth*light.y+d*cosine)/r;
    let mass=air(h);
    let attenuation=exp(-extinction(mass)*stepKm);
    if(localMu> -sqrt(max(0.,1.-earth*earth/(r*r)))){
      let coord=vec2f((localMu+.2)/1.2,sqrt(h*.01));
      let sunlight=textureSampleLevel(optical,edgeSampler,coord,0).rgb;
      let scattering=rayleigh*mass.x*phaseR+aerosol*mass.y*phaseM;
      radiance+=trans*sqrt(attenuation)*sunlight*scattering*stepKm;
    }
    trans*=attenuation;
  }
  let exposure=vec3f(.42,.71,1.2)*moonPower()+vec3f(13.)*smoothstep(.68,.86,u.sea.w);
  textureStore(skyOut,vec2i(id.xy),vec4f(radiance*exposure+vec3f(.001,.003,.011),1));
}
fn atmosphere(dir:vec2f,y:f32)->vec3f{
  let az=acos(clamp(dot(normalize(dir),normalize(sourceDir().xz)),-1.,1.));
  let uv=vec2f(az/3.141593,sqrt(clamp(y,0.,1.)));
  let rgb=textureSampleLevel(skyView,edgeSampler,uv,0).rgb;
  return sqrt(rgb/(1.+rgb));
}
fn stars(ray:vec3f)->vec3f{
  let grid=ray*143.;
  let cell=floor(grid);
  let hash=fract(sin(dot(cell,vec3f(17.13,51.7,27.91)))*43758.54);
  let point=1.-smoothstep(.07,.28,length(fract(grid)-.5));
  return vec3f(.83,.91,1)*point*smoothstep(.88,1.,hash)*smoothstep(.015,.13,ray.y)*(1.-sunrise());
}

// 海上の一点で上半球の拡散光を集める。天頂角の余弦の二乗で等面積に分割。
@group(0) @binding(20) var probeOut:texture_storage_2d<rgba16float,write>;
@group(0) @binding(21) var skyProbe:texture_2d<f32>;
@compute @workgroup_size(1)
fn bakeProbe(){
  var sum=vec3f(0);
  for(var j=0;j<8;j++){
    let mu=sqrt((f32(j)+.5)/8.);
    for(var i=0;i<12;i++){
      let uv=vec2f((f32(i)+.5)/12.,sqrt(mu));
      let radiance=textureSampleLevel(skyView,edgeSampler,uv,0).rgb;
      sum+=radiance/(1.+radiance);
    }
  }
  textureStore(probeOut,vec2i(0),vec4f(sum/96.,1));
}
fn skyFill()->vec3f{
  return textureLoad(skyProbe,vec2i(0),0).rgb;
}