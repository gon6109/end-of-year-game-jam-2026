import {config, navigate, start, type Game} from "./game";
import {floatHull} from "./sea";

export function ease(value:number){
  const x=Math.max(0,Math.min(1,value));
  return x*x*(3-2*x);
}

export function resultDelay(g:Game){
  if(g.result==="入江に到着") return 6;
  if(g.result==="転覆") return 4.5;
  return 3.5;
}

// 航海の記録を確定したまま、描画用の船と水面だけを動かす。
export function endingScene(g:Game){
  if(!g.result) return g;
  const t=g.elapsed;
  const arrival=g.result==="入江に到着";
  const duration=arrival?5:1.6;
  const progress=Math.min(1,t/duration);
  const travel=g.speed*duration*(progress-progress*progress*.5);
  const scene={...g,time:g.time+t,speed:g.speed*(1-progress),
    x:g.x+Math.sin(g.heading)*travel,y:g.y+Math.cos(g.heading)*travel,
    walking:false,rudder:0};
  if(arrival){
    scene.area*=1-ease((t-.6)/3.6);
    scene.heel*=1-ease(t/2);
    scene.storm=0;
  }
  return scene;
}

export function preview(kind:string){
  const g=start();
  g.speed=6;
  g.heading=Math.PI/2;
  if(kind==="capsize"){
    g.time=28.5;
    g.sheet=10;
    g.danger=2.99;
  }else if(kind==="overboard"){
    g.time=20.6;
    g.rail=1;
    g.pos=.45;
    g.hang=2.99;
  }else if(kind==="arrival"){
    g.x=config.distance-.04;
    g.time=126;
    navigate(g);
  }else if(kind==="storm"){
    g.time=17;
  }
  for(let i=0;i<60;i++) floatHull(g,1/60);
  return g;
}
