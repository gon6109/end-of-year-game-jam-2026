import type {Game} from "./game";
import type {surface} from "./sea";

type Particle = {
  x:number; z:number; y:number;
  vx:number; vz:number; vy:number;
  age:number; life:number; radius:number; previous:number;
};

const capacity=14000;
const {sin,cos,random,abs,min,max}=Math;
const jitter=()=>random()-.5;

export function createFoam(){
  const particles:Particle[]=[];
  const vertices=new Float32Array(capacity*8);
  let last=0, bow=0, stern=0, caps=0, breaking=0;

  let splashed=false;
  function emit(x:number,z:number,vx:number,vz:number,up:number,life:number,scale=1){
    if(particles.length>=capacity) return;
    particles.push({x,z,y:0,vx,vz,vy:up,age:0,life,previous:-1,radius:scale*(.008+.028*random()**2)});
  }

  function update(g:Game,sea:ReturnType<typeof surface>){
    if(g.time<last){
      particles.length=0;
      bow=stern=caps=breaking=0;
    }
    const dt=min(.1,max(0,g.time-last));
    last=g.time;
    const s=sin(g.heading),c=cos(g.heading);
    const speed=abs(g.speed);
    if(g.result==="転覆" && g.elapsed>=1.24 && !splashed){
      splashed=true;
      const side=g.heel>0?1:-1;
      for(let i=0;i<950;i++){
        const reach=side*(.9+random()*5.3);
        const outward=side*random()*3;
        emit(g.x+reach*c+jitter(),g.y-reach*s+jitter(),
          outward*c+jitter()*3,-outward*s+jitter()*3,random()*5.8,.7+random()*2.2,1.8);
      }
    }
    if(g.result==="落水" && g.elapsed>=.38 && !splashed){
      splashed=true;
      const z=-2.25+2.6*g.pos;
      for(let i=0;i<360;i++){
        const x=2*g.rail+jitter()*.78;
        emit(g.x+x*c+z*s,g.y-x*s+z*c,jitter()*3,jitter()*3,
          random()*3.4,.45+random()*1.2,1.55);
      }
    }
    const impact=max(0,1-abs(sea.crest-3*c)*.65)*sea.amplitude;
    // 船首の衝突と船尾の乱流。発生量は進んだ距離に比例する。
    bow+=dt*(speed*96+impact*650);
    stern+=dt*speed*26;
    function hullParticle(front:boolean){
      const side=random()<.5?-1:1;
      const z=front?1.55+random()*1.94:-2.94+jitter()*.65;
      const x=side*(1.26*Math.sqrt(1-z*z/14)+jitter()*.18);
      const outward=side*(front ? .25+random()*.36 : .06+random()*.12)*speed+jitter();
      const forward=speed*(front ? .35:-.12)+jitter();
      const up=front && random()<.38 ? (.18+random()*.35)*speed+impact*2 : 0;
      const lag=random()*dt*g.speed;
      const size=front?1:4+Math.floor(random()*7);
      for(let j=0;j<size;j++){
        emit(g.x+x*c+(z-lag)*s+jitter()*.13,g.y-x*s+(z-lag)*c+jitter()*.13,
          outward*c+forward*s+jitter()*.68,-outward*s+forward*c+jitter()*.68,
          up,front ? .55+random()*1.45 : 2+random()*3.2);
      }
    }
    while(bow>=1){hullParticle(true);bow--;}
    while(stern>=1){hullParticle(false);stern--;}
    if(abs(sea.crest)<23){
      breaking+=dt*2450*sea.amplitude;
      while(breaking>=1){
        const x=random()*40-20;
        emit(g.x+x,g.y+sea.crest+jitter()*.58,jitter()*1.4,
          -sea.direction*(2+random()*4),random()**3*4,.26+random()*.72,1.85);
        breaking--;
      }
    }

    // うねりの頂上付近で崩れる白波。局所的な高まりに沿って泡の群れを並べる。
    caps+=dt*sea.intensity*3100;
    while(caps>=1){
      caps--;
      const distance=random()*33-8;
      const across=jitter()*(distance+12)*2.2;
      const x=distance*s+across*c,z=distance*c-across*s;
      const h=sea.height(x,z);
      if(h<.34 || Math.abs(z-sea.crest)<1.6) continue;
      const before=sea.height(x,z-.7),after=sea.height(x,z+.7);
      if(h<before || h<after) continue;
      const strength=min(1,(h-.28)*1.6);
      const drift=sea.direction*(.6+random()*1.2);
      const size=6+Math.floor(14*strength);
      for(let k=0;k<size;k++){
        const dx=jitter()*1.25;
        const dz=jitter()*.36;
        emit(g.x+x+dx,g.y+z+dz,jitter()*.9,-drift+jitter(),
          random()**4*(1.3+strength*1.9),.46+random()*1.08,1.65+strength*1.38);
      }
    }

    let count=0;
    for(const p of particles){
      p.age+=dt;
      if(p.age>=p.life) continue;
      if(p.vy!==0){
        p.y+=p.vy*dt-4.905*dt*dt;
        p.vy-=9.81*dt;
        if(p.y<=0){p.y=0;p.vy=0;}
      }
      // 着水後は水の抵抗で減速し、水面の流れによる変位は GPU 側で加える。
      const drag=p.y>0 ? .38:2.6;
      const damping=Math.exp(-drag*dt);
      p.x+=p.vx*(1-damping)/drag;
      p.z+=p.vz*(1-damping)/drag;
      p.vx*=damping;
      p.vz*=damping;
      const i=count*8;
      vertices[i]=p.x-g.x;
      vertices[i+1]=p.y;
      vertices[i+2]=p.z-g.y;
      vertices[i+3]=p.radius*(1-(p.age/p.life)**2);
      // 寿命切れの粒を詰めても、前フレームの流れを同じ粒に引き継ぐ。
      vertices[i+4]=p.previous;
      p.previous=count;
      particles[count++]=p;
    }
    particles.length=count;
    return count;
  }
  return {vertices,update};
}
