import { ease } from "./ending";
import type { Game } from "./game";

const {sin,cos} = Math;

// Canvas 2D でも月夜と夜明けを同じ入江の構図でつなぐ。
export function panorama(c: CanvasRenderingContext2D, g: Game, night: boolean) {
  const t = g.time;
  const dawn = night ? 0 : ease(g.elapsed/5);
  const horizon = 272;
  const ink = night ? "#071a31" : "#39394a";
  const light = night ? "#d1f3ff" : "#ffe4a5";
  const x = night ? 792 : 1000, y = night ? 101 : 269-dawn*106;
  function shape(d:string,color:string) {
    c.fillStyle = color;
    c.fill(new Path2D(d));
  }
  function disc(x:number,y:number,r:number,color:string) {
    c.beginPath();
    c.arc(x,y,r,0,2*Math.PI);
    c.fillStyle=color;
    c.fill();
  }
  function glow(x:number,y:number,r:number,color:string) {
    const gradient=c.createRadialGradient(x,y,0,x,y,r);
    gradient.addColorStop(0,color);
    gradient.addColorStop(1,color+"00");
    c.fillStyle=gradient;
    c.fillRect(x-r,y-r,2*r,2*r);
  }

  c.save();
  const sky=c.createLinearGradient(0,0,0,720);
  const colors = night ? ["#041228","#15335a","#5885a1","#285877","#0e3451","#031426"]
    : ["#395376","#ca7e77","#ffda88","#d78a75","#465975","#122c43"];
  [0,.21,horizon/720,(horizon+1)/720,.58,1].forEach((pos,i)=>sky.addColorStop(pos,colors[i]));
  c.fillStyle=sky;
  c.fillRect(0,0,1280,720);
  if (night) for(let i=1;i<=320;i++){
    c.globalAlpha=.46+.33*sin(t+i);
    disc(1280*Math.abs(sin(i*55)),251*Math.abs(sin(i*27)),.4+i%6*.19,light);
  }
  c.globalAlpha=.65;
  glow(x,y,night?136:231,light);
  c.globalAlpha=1;
  disc(x,y,night?25:44,"#fffde3");
  for(let i=0;i<1100;i++) {
    const depth=(i/1100)**1.65;
    const py=horizon+depth*448;
    const px=1280*(sin(i*377)*.5+.5)+sin(t+i)*6;
    const width=7+depth*117;
    c.fillStyle=i%3?"#07183825":"#e1ecfa1b";
    c.fillRect(px,py,width,1+depth*3);
    if(i%3)continue;
    const center=x+sin(i*12.2+t*.38)*(30+depth*172)*cos(i);
    c.globalAlpha=(.36+.3*sin(t*2+i))*(1-depth*.74);
    c.fillStyle=light;
    c.fillRect(center-width*.22,py,width*.48,1+depth*3);
  }
  c.globalAlpha=1;
  c.save();
  c.translate(night?470:790,272);
  const size=night?.44:1.05;
  c.scale(size,size);
  shape("M-410 0L-349 -31 -294 -24 -240 -50 -192 -18 -143 -35 -113 -17 -90 -24 -31 -41 28 -39 57 -24 85 -27 137 -7 180 0Z",ink);
  for(let i=0;i<12;i++) {
    const px=-260+i*18;
    c.fillStyle=ink;
    c.fillRect(px,-42+sin(i)*8,14,32);
    c.fillStyle="#ffca76";
    c.fillRect(px+5,-38+sin(i)*8,4,5);
  }
  shape("M-21 -33L-13 -150H13L21 -33Z","#ffdfab");
  shape("M-18 -86L-16 -110H16L18 -86Z","#a93c32");
  shape("M0 -150H14L21 -33H0Z","#27193666");
  shape("M-22 -147H22V-153H-22ZM-22 -177L0 -193 22 -177Z",ink);
  c.fillStyle=light;
  c.fillRect(-14,-177,28,24);
  const sweep=cos(t*.7);
  const beam=c.createLinearGradient(0,0,370*sweep+.01,0);
  beam.addColorStop(0,"#ffe5a899");
  beam.addColorStop(1,"#ffe5a800");
  c.fillStyle=beam;
  c.beginPath();
  c.moveTo(0,-165); c.lineTo(370*sweep,-203); c.lineTo(370*sweep,-116); c.fill();
  glow(0,-165,72,"#ffe592");
  disc(0,-165,9,"#fffde2");
  c.restore();

  c.translate(night?658:713+dawn*90,505+sin(t*1.8)*4);
  const scale=night?1:1-.28*dawn;
  c.scale(scale,scale);
  c.rotate(sin(t*1.25)*.038);
  shape("M-190 -43Q-33 -14 163 -40L143 3Q-12 24 -140 2Z",ink);
  shape("M-190 -43Q-33 -14 163 -40L159 -33Q-21 -7 -181 -35Z",light);
  shape("M-167 -20Q-20 1 152 -18L145 -1Q0 22 -140 2Z","#8e352c");
  shape("M-35 -26V-338H-29V-26ZM-30 -90H115V-84H-30Z","#382630");
  shape("M-29 -337L21 -323 -29 -310Z","#e75f45");
  c.strokeStyle="#d0cad0a0";
  c.lineWidth=1.7;
  c.stroke(new Path2D("M-185 -42L-33 -323 143 -42"));
  const canvas=c.createLinearGradient(-42,-310,90,-70);
  canvas.addColorStop(0,"#fff3cf");
  canvas.addColorStop(.6,"#afc3d0");
  canvas.addColorStop(1,"#ffcf89");
  c.fillStyle=canvas;
  c.beginPath(); c.moveTo(-26,-89);
  c.lineTo(-26,-90-215*g.area);
  c.quadraticCurveTo(80,-90-134*g.area,112,-89);
  c.fill();
  shape("M-106 -31L-83 -65H-5L16 -30Z",ink);
  c.fillStyle="#ffcb6a";
  c.fillRect(-73,-55,40,15);
  shape("M68 -28L74 -66 93 -71 105 -29Z","#f9b044");
  disc(82,-76,13,"#ffcd56");
  c.strokeStyle=ink;
  c.lineWidth=4;
  c.stroke(new Path2D("M139 -37V-141H166V-115"));
  glow(166,-111,85,"#ffb037");
  disc(166,-111,9,"#ffffdb");
  c.restore();
  for (let i=0;i<26;i++){
    c.fillStyle=i%4?"#0b203855":"#ffcd8055";
    c.fillRect((night?670:807)+sin(i*17+t*.7)*120,520+i*4,48+cos(i)*27,2);
  }
}