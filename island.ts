type Shape = (x:number, y:number, z:number, w:number, h:number, d:number,
  color:number, rough?:number, yaw?:number, profile?:number, roll?:number,
  pitch?:number, lift?:number, hull?:number, bend?:number) => void;

const {sin, cos, PI} = Math;
const cream = 0xffefd5, iron = 0x132235, red = 0xac1911, wood = 0x65331d;

export function island(shape:Shape, x:number, z:number, distance:number, t:number) {
  shape(x,.1,z,23,3,19,0x253043,.85,0,1);
  shape(x,13,z,3,11,3,cream);
  shape(x,15,z,3.05,2,3.05,red);
  shape(x,25,z,2.7,1.5,2.7,0xffdf96,-1);
  shape(x,27,z,3.5,1.3,3.5,red,.5,0,1);
  if (distance > 450) return;

  // 灯室を囲む回廊。柱の間から光源が見えるようにする。
  shape(x,3.1,z,4,.6,4,0x414756);
  shape(x,4,z,3.38,.55,3.38,cream);
  shape(x,22.9,z,3.52,.42,3.52,cream);
  shape(x,23.4,z,4.12,.19,4.12,iron);
  shape(x,26.53,z,3.52,.15,3.52,iron);
  shape(x,28.7,z,.105,1.35,.105,iron);
  shape(x,29.98,z,.26,.26,.26,0xeb9828,.36,0,1);
  for (let i=0; i<12; i++) {
    const a = i*PI/6;
    const mid = a+PI/12;
    shape(x+3.98*sin(a),24.1,z+3.98*cos(a),.064,.65,.064,iron);
    shape(x+3.85*sin(mid),24.72,z+3.85*cos(mid),1.05,.065,.065,iron,.5,mid);
    if (!(i%2)) shape(x+2.68*sin(a),25,z+2.68*cos(a),.105,1.53,.105,iron);
    if (!(i%3)) {
      for (const h of [6,10,15,20]) {
        const door = h===6;
        shape(x+3*sin(a),h,z+3*cos(a),door?.83:.48,door?1.5:.76,.12,iron,.6,a,-1);
        if (!door) shape(x+3.12*sin(a),h,z+3.12*cos(a),.28,.55,.04,0xffbf64,-1,a,-1);
      }
    }
  }

  // 島の斜面、岩礁と防風林
  for (let i=0;i<42;i++) {
    const a=i*2.4;
    const r=1.9+sin(11*i);
    const dx=x+(19+2*sin(17*i))*sin(a), dz=z+16*cos(a);
    shape(dx,.3,dz,r*1.45,r*.83,r,i%3?0x303841:0x575664,.85,a,.63);
    if (i%2 || sin(a)<-.63) continue;
    const px=x+14*sin(a), pz=z+12*cos(a);
    shape(px,2,pz,4,1.42,3.72,0x294830,.94,a,1);
    pine(shape,px,3,pz,1+.4*sin(i*3));
  }
  for(const side of [-1,1]){
    for(let i=0;i<8;i++){
      const dx=x+side*(14+i*3.8);
      const dz=z+8+i*2;
      shape(dx,.15,dz,6,2.2+sin(i*2),5,0x4e4750,.9,0,.7);
      shape(dx,2.1,dz,5,1.7+sin(i*2),4,0x355035,.9,0,.8);
      if (i%2) {
        pine(shape,dx,3,dz,1.4+.4*sin(i));
        pine(shape,dx+1.8,3,dz-2,.94);
      } else {
        shape(dx,4.2,dz,1.9,1.25,1.7,cream,.74,0,-1);
        shape(dx,5.6,dz,2.33,.69,2.08,red,.55,0,.52);
        shape(dx+.95,6,dz,.28,.76,.32,wood,.74,0,-1);
        for(const s of [-1,1]){
          shape(dx+s*.88,4.33,dz-1.69,.36,.48,.09,0xffbd65,-1,0,-1);
          shape(dx-1.9,4.33,dz+s*.78,.09,.48,.36,0xffbd65,-1,0,-1);
        }
      }
    }
  }
  for(let i=0;i<12;i++){
    const pz=z-16-i*1.45;
    shape(x+8,1,pz,2.3,.23,.71,wood,.7,0,-1);
    if(i%3==0){
      shape(x+6,1,pz,.18,1.48,.18,wood);
      shape(x+6,2.53,pz,.23,.32,.23,0xffae42,-1);
      shape(x+10,0,pz,.2,1.46,.2,wood);
    }
  }
  // 海鳥が灯台を回り、滑空の合間に羽ばたく。
  for(let i=0;i<5;i++){
    const a=t*.19+i*.14;
    const r=29+i*2.2;
    const px=x+r*cos(a), pz=z+r*sin(a), py=11+i*1.3+sin(a*4+i);
    const flap=.14+.53*sin(t*6+i*2)*Math.max(0,cos(t*.92+i));
    shape(px,py,pz,.12,.1,.37,iron,.55,-a,1);
    for(const s of [-1,1]){
      const w=s*.47*cos(flap);
      shape(px+cos(a)*w,py+.47*sin(flap),pz+sin(a)*w,.11,.54,.065,
        iron,.6,-a,.8,0,0,0,0,flap-s*PI/2);
    }
  }
}

function pine(shape:Shape,x:number,y:number,z:number,size:number) {
  shape(x,y+size,z,.15,size,.15,wood);
  for (let j=0;j<3;j++) {
    const w=(1.26-j*.29)*size;
    shape(x,y+(1.55+j*1.1)*size,z,w,size*1.34,w,
      [0x0a3026,0x134133,0x22523b][j],.9,j,.62);
  }
}