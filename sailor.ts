import {finish} from './materials';
import {ease} from './ending';
import {adjustsArea,type Game} from "./game";

export type Part=(x:number,y:number,z:number,w:number,h:number,d:number,color:number,
  rough?:number,yaw?:number,profile?:number,bend?:number,material?:number)=>void;
type Point=[number,number,number];
const {sin,cos,hypot,atan2,max,min,sqrt}=Math;
const coat=0xffb311,boots=0x102437,brass=0xe39c43,line=0xbfa381;

export function rod(part:Part,a:Point,b:Point,r:number,color:number,material=0){
  const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];
  const length=hypot(x,y,z);
  if(length<.001)return;
  part(a[0]+x/2,a[1]+y/2,a[2]+z/2,r,length/2,r,color,
    material===3 ? .24 : .64,atan2(x,z),.32,atan2(hypot(x,z),y),material);
}

// 両端を固定して肘・膝を曲げる。曲がる向きは関節軸に直交させる。
function joint(a:Point,b:Point,flex:Point,arm:number):Point{
  const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];
  const d2=max(.0001,x*x+y*y+z*z);
  const dot=(x*flex[0]+y*flex[1]+z*flex[2])/d2;
  const dx=flex[0]-dot*x,dy=flex[1]-dot*y,dz=flex[2]-dot*z;
  const k=sqrt(max(0,arm*arm-d2/4))/max(.001,hypot(dx,dy,dz));
  return [a[0]+x/2+k*dx,a[1]+y/2+k*dy,a[2]+z/2+k*dz];
}

export function sailor(part:Part,g:Game,roll:number,pitch:number){
  const t=g.time;
  const steering=!g.walking && g.pos===0 && !g.rail;
  const trimming=!g.walking && g.pos===1 && !g.rail;
  const hoisting=trimming && adjustsArea(g.key);
  const hauling=trimming && (g.key==="ArrowUp"||g.key==="ArrowDown");
  const moving=g.walking && (g.key==="ArrowLeft"||g.key==="ArrowRight")?-1:1;
  const stride=g.walking?sin(g.pos*15.71):0;
  const slip=g.result==="落水"?ease(g.elapsed/.7):0;
  const reach=g.rail*(1-min(1,g.recovery)*(1-slip));
  const z=-2.25+2.6*g.pos;
  const pull=sin(t*8)*(g.key==="KeyS"||g.key==="ArrowDown"?-1:1);
  const work=hauling||hoisting;
  const railX=1.23*sqrt(max(0,1-z*z/13));
  const x=-.53*(1-Math.abs(reach))+reach*(railX+.29+slip*(.7+min(2,g.elapsed*.45)));
  const sway=max(-.34,min(.34,roll*.53+(g.velocity[2]-g.velocity[3])*.054));
  const surge=max(-.23,min(.23,pitch*.55+(g.velocity[0]-g.velocity[1])*.032));
  const brace=min(1,hypot(sway,surge)*3.4);
  const hipY=1.43-(work ? .068*(1+pull):0)-.12*brace+.045*Math.abs(stride)-.89*Math.abs(reach)
    -slip*(1.01+roll*x+.13*sin(t*5));
  const chest:Point=[x+sway*.68+(work ? .085*pull:0),hipY+.35,z+surge];
  const head:Point=[x+sway+(work ? .1*pull:0),hipY+.69,z+surge*1.2];
  const yaw=g.rail?-g.rail*Math.PI/2:g.walking&&moving<0?Math.PI:trimming?1.33:steering?2.48:.23;
  const sx=cos(yaw),sz=-sin(yaw);

  // 舵柄の先端とウインチから伸びるロープを手の目標にする。
  const grip:Point=[-.26-g.rudder*.45,1.59,-2.64+.17*Math.abs(g.rudder)];
  rod(part,[0,.95,-3.12],[0,1.5,-3.12],.075,brass,3);
  rod(part,[0,1.5,-3.12],grip,.064,0x713015,1);
  part(...grip,.1,.096,.1,brass,.26,0,1,0,3);
  part(-.21,1.19,.08,.136,.28,.136,brass,.26,0,0,0,3);
  for(const h of [1.03,1.21,1.27,1.33,1.47])
    part(-.21,h,.08,.162,.025,.162,h===1.47?brass:line,.56);
  const sheet:Point=[-.21,1.45,.08];
  rod(part,sheet,[1.9*sin(g.boom),2.39,.45-1.9*cos(g.boom)],.019,line);
  rod(part,[-.12,1.03,.53],[-.12,6.23,.53],.019,line);
  for(const side of [-1,1]){
    const hip:Point=[x+side*.124*sx,hipY,z+side*.124*sz];
    const step=side*stride;
    const foot:Point=[x+side*(.2+.12*brace)*sx+.15*reach,
      1.01+.14*max(0,side*cos(g.pos*15.71)*moving)*Number(g.walking)-1.08*Math.abs(reach),
      z+side*.2*sz+step*.245];
    const knee=joint(hip,foot,[sin(yaw),0,cos(yaw)],.245);
    rod(part,hip,knee,.111,0x243851);
    rod(part,knee,foot,.093,boots);
    part(...foot,.11,.099,.18,boots,.49,yaw,.55);

    const shoulder:Point=[chest[0]+side*.235*sx,chest[1]+.05,chest[2]+side*.235*sz];
    let hand:Point=[shoulder[0]+side*(.13+.31*brace),hipY+.04+.22*brace,z-step*.32];
    if(g.rail) hand=[g.rail*railX*(1-slip)+(x-.36*g.rail)*slip,
      .99*(1-slip)+(hipY+.56+.12*sin(t*6+side))*slip,z+side*.19];
    else if(steering) hand=side===-1?grip:[-.76-sway,hipY+.21+brace*.33,z+.14];
    else if(trimming){
      const stroke=side*pull;
      if(hoisting) hand=[-.12,1.78+.31*stroke,.53];
      else hand=[-.29-(hauling ? .14*(1-stroke):0),1.47+side*.08,.09+side*.052];
      if(side===-1) rod(part,hoisting?[-.12,1.04,.53]:sheet,hand,.017,line);
    }
    const elbow=joint(shoulder,hand,[side*sx,-1,side*sz-.35],.325);
    rod(part,shoulder,elbow,.105,coat,finish.oilskin);
    rod(part,elbow,hand,.087,0xff9106,finish.oilskin);
    part(...hand,.094,.093,.094,boots,.45,0,1);
  }

  rod(part,[x,hipY-.09,z],chest,.278,coat,finish.oilskin);
  part(...chest,.3,.145,.254,0xff7415,.62,yaw,.7);
  part(chest[0],chest[1]-.19,chest[2],.293,.042,.273,0xffedac,.47,yaw,.7);
  for(const side of [-1,1]){
    const back:Point=[chest[0]-.237*sin(yaw)+side*.108*sx,chest[1],chest[2]-.237*cos(yaw)+side*.108*sz];
    rod(part,back,[back[0],hipY+.02,back[2]],.032,0x433128);
  }
  part(...head,.221,.232,.214,0xffb37a,.68,yaw,1);
  part(head[0],head[1]+.087,head[2],.266,.235,.258,0xffc012,.42,yaw,.78,0,finish.oilskin);
  part(...head,.344,.045,.341,0xff9900,.4,yaw,.48,0,finish.oilskin);
  for(const side of [-1,1]){
    part(head[0]+.192*sin(yaw)+side*.078*sx,head[1]-.065,
      head[2]+.192*cos(yaw)+side*.078*sz,.024,.033,.023,boots);
  }
}
