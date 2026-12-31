import {swell, chop, updateOcean} from './spectrum';
import { storms, events, type Game } from "./game";

function stormStrength(time:number){
  let strength=0;
  for(const storm of storms){
    const phase=Math.max(0,Math.min(1,(time-storm.start+5)/5,(storm.start+storm.length+4-time)/4));
    strength=Math.max(strength,phase*phase*(3-2*phase));
  }
  return strength;
}

export function surface(g: Game) {
  updateOcean(g.time);
  const intensity=stormStrength(g.time);
  const wave = events.find(e => !e.gust && Math.abs(e.time-g.time)<4);
  const direction = Math.sign(wave?.power ?? 1);
  const crest = wave ? (wave.time-g.time)*6*direction : 100;
  const amplitude = Math.abs(wave?.power ?? 0)*(1+.6*intensity);
  const height = (x:number,z:number) => {
    // 横波の発生源は北または南。世界座標の南北軸に沿って進む。
    const d = z-crest;
    return (1+3.6*intensity)*swell.sample(x+g.x,z+g.y)+(1+.65*intensity)*chop.sample(x+g.x,z+g.y)
      + amplitude*Math.exp(-d*d*.65);
  };
  return {height, intensity, crest, amplitude, direction};
}

export function floatHull(g:Game, dt:number) {
  const {height} = surface(g);
  const s = Math.sin(g.heading), c = Math.cos(g.heading);
  for (const [i,arm] of [3,-3,1,-1].entries()) {
    const h = i<2 ? height(s*arm,c*arm) : height(c*arm,-s*arm);
    g.velocity[i] += ((h-g.level[i])*85-12*g.velocity[i])*dt;
    g.level[i] += g.velocity[i]*dt;
  }
}

