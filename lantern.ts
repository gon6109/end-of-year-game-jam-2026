import {finish} from './materials';
import {rod,type Part} from './sailor';
import type {Game} from './game';

type Point=[number,number,number];
const {sin,cos,atan2,hypot,min,max}=Math;
// 船尾の右舷に立て、舵柄と船乗りの通路を避けて腕を舷外に張り出す。
const foot:Point=[.76,.95,-2.8];
const top:Point=[foot[0],3.48,foot[2]];
const pivot:Point=[1.36,top[1],-3.23];
const chain=.69;

// 船体座標で二軸の振り子を積分する。船尾のポールの揺れと横風で振れ、摩擦で収まる。
export function createLantern(){
  let x=0,z=0,vx=0,vz=0,prevRoll=0,prevPitch=0,previous=-1;
  return (g:Game,roll:number,pitch:number,lift:number)=>{
    const t=g.time;
    if(previous<0 || t<previous || t-previous>.35){
      x=-roll;z=pitch;vx=vz=0;
      prevRoll=roll;prevPitch=pitch;previous=t;
    }
    const dt=t-previous;
    if(dt>0){
      const wind=min(1.8,g.apparentSpeed/12);
      const cross=wind*sin(g.wind),along=wind*cos(g.wind);
      const rateX=(roll-prevRoll)/dt,rateZ=(pitch-prevPitch)/dt;
      const steps=Math.ceil(dt*120);
      const h=dt/steps;
      for(let i=0;i<steps;i++){
        const gravity=9.81/chain;
        vx+=h*(gravity*(-sin(x+roll)+.16*cross)-1.55*vx+top[1]*rateX);
        vz+=h*(gravity*(-sin(z-pitch)+.12*along)-1.55*vz-top[1]*rateZ);
        x=max(-1.68,min(1.68,x+h*vx));
        z=max(-1.35,min(1.35,z+h*vz));
      }
      prevRoll=roll;prevPitch=pitch;previous=t;
    }
    const down:Point=[sin(x)*cos(z),-cos(x)*cos(z),sin(z)];
    const point=(d:number):Point=>[pivot[0]+d*down[0],pivot[1]+d*down[1],pivot[2]+d*down[2]];
    // ocean.wgsl の船体と同じ順で回転し、海面・船灯・影で同じ光源位置を使う。
    const [px,py,pz]=point(chain);
    const localX=px*cos(roll)-py*sin(roll);
    const localY=px*sin(roll)+py*cos(roll);
    const localZ=pz*cos(pitch)-localY*sin(pitch);
    const light=[localX*cos(g.heading)+localZ*sin(g.heading),lift+localY*cos(pitch)+pz*sin(pitch),
      -localX*sin(g.heading)+localZ*cos(g.heading)];
    const strength=2.15*(1-.67*g.dawn**6)*(1+.036*sin(8*t)+.024*sin(13.1*t)+.044*sin(x*4+z*3));
    const brass=0xc98432;
    function support(part:Part){
      part(...foot,.146,.082,.15,brass,.27,0,.4,0,finish.brass);
      rod(part,foot,top,.056,0x66341a,finish.wood);
      for(const y of [1.11,2.92,top[1]]){
        part(foot[0],y,foot[2],.083,.058,.083,brass,.25,0,0,0,finish.brass);
      }
      rod(part,top,pivot,.045,brass,finish.brass);
      rod(part,[foot[0],2.92,foot[2]],[1.15,top[1],-3.08],.029,brass,finish.brass);
      part(...pivot,.061,.061,.061,brass,.26,0,1,0,finish.brass);
    }
    function draw(part:Part){
      rod(part,pivot,point(chain-.28),.026,brass,finish.brass);
      const yaw=atan2(-down[0],-down[2]);
      const bend=atan2(hypot(down[0],down[2]),-down[1]);
      part(...point(chain),.166,.235,.166,0xffb333,-3,yaw,.47,bend);
      for(const d of [-.235,.235]){
        part(...point(chain+d),.204,.045,.204,brass,.25,yaw,.53,bend,finish.brass);
      }
      part(...point(chain-.297),.17,.072,.17,0x452919,.34,yaw,.85,bend,finish.brass);
      for(let i=0;i<4;i++){
        const a=i*Math.PI/2;
        const offset:Point=[.17*(cos(a)*cos(yaw)+sin(a)*cos(bend)*sin(yaw)),
          -.17*sin(a)*sin(bend),.17*(sin(a)*cos(bend)*cos(yaw)-cos(a)*sin(yaw))];
        part(px+offset[0],py+offset[1],pz+offset[2],.014,.232,.014,brass,.25,yaw,0,bend,finish.brass);
      }
    }
    return {support,draw,light,strength};
  };
}
