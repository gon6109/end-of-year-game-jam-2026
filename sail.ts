import type {Game} from "./game";

const rows=18;
const width=2.85;
const height=3.7;
const step=1/120;
const {sin,cos,sqrt,min,max,hypot}=Math;
type Wind=Pick<Game,"time"|"wind"|"apparentSpeed"|"boom"|"area">;

// マストから後縁までの格子点を下から順に格納する。
function index(x:number,y:number){
  return y*(rows+1)-y*(y-1)/2+x;
}
const count=index(0,rows+1);
const faces:number[]=[];
const links:{a:number,b:number,span:number,rise:number,stiffness:number}[]=[];
for(let y=0;y<=rows;y++){
  for(let x=0;x<=rows-y;x++){
    const i=index(x,y);
    if(x+y<rows){
      faces.push(i,i+1,index(x,y+1));
      if(x+y+1<rows)faces.push(i+1,index(x+1,y+1),index(x,y+1));
    }
    // 縦糸・横糸・斜めのせん断と、ひとつ飛びの曲げ抵抗。
    for(const [dx,dy,k] of [[1,0,1],[0,1,1],[-1,1,.86],[1,1,.54],[2,0,.19],[0,2,.19]]){
      if(x+dx<0 || x+dx+y+dy>rows)continue;
      links.push({a:i,b:index(x+dx,y+dy),span:width*dx/rows,rise:height*dy/rows,stiffness:k});
    }
  }
}
export const sailIndices=new Uint16Array(faces);

export function createSail(){
  const pos=new Float32Array(count*3);
  const old=new Float32Array(count*3);
  const pinned=new Uint8Array(count);
  const mesh=new Float32Array(count*8);
  let time=-1,previousArea=0,previousBoom=0;

  function reset(g:Wind){
    const sign=Math.sign(sin(g.wind+g.boom));
    for(let y=0;y<=rows;y++){
      for(let x=0;x<=rows-y;x++){
        const i=index(x,y);
        const u=x/rows,v=y/rows;
        pinned[i]=Number(x===0||y===0);
        mesh[i*8+3]=u;
        mesh[i*8+7]=v;
        pos[3*i]=sign*.16*sin(Math.PI*u)*sin(Math.PI*v)*g.area;
        pos[3*i+1]=v*height*g.area;
        pos[3*i+2]=-u*width;
      }
    }
    old.set(pos);
    previousBoom=g.boom;
    previousArea=g.area;
    time=g.time;
  }

  function simulate(g:Wind,t:number,turn:number){
    const speed=min(27,g.apparentSpeed);
    const angle=g.wind+g.boom;
    const cross=sin(angle);
    const flow=-cos(angle);
    const slack=1-min(1,Math.abs(cross)*2.8);
    const pressureScale=200*(1-Math.exp(-speed*speed/200))*sqrt(g.area);
    const gust=.86+.14*sin(t*3.7)+.08*sin(t*7.4);
    for(let i=0;i<count;i++){
      if(pinned[i])continue;
      const j=i*3;
      const u=mesh[i*8+3],v=mesh[i*8+7];
      const edge=max(0,min(1,(u+v-.58)/.42));
      // 風が帆に平行になると圧力が抜け、後縁に乱流が伝わる。
      const phase=t*(11+speed*.76)-u*13+v*8;
      const turbulence=sin(phase)+.61*sin(phase*1.46+v*7)+.37*sin(t*11-u*5+v*17);
      const pressure=cross*Math.abs(cross)*.75*gust
        +(.088+1.24*slack)*edge*turbulence;
      const force=pressureScale*pressure+turn*u*14;
      const damping=1-step*(2.8+4*Math.abs(cross));
      for(let axis=0;axis<3;axis++){
        const k=j+axis;
        const accel=axis===0?force:axis===1?-2.8:flow*speed*.29;
        const delta=(pos[k]-old[k])*damping+accel*step*step;
        old[k]=pos[k];
        pos[k]+=delta;
      }
    }
    // 距離拘束で引っ張りを伝え、頂点を固定した辺は動かさない。
    for(let pass=0;pass<5;pass++){
      for(const {a,b,span,rise,stiffness} of links){
        const weights=2-pinned[a]-pinned[b];
        if(!weights)continue;
        const i=a*3,j=b*3;
        const dx=pos[j]-pos[i],dy=pos[j+1]-pos[i+1],dz=pos[j+2]-pos[i+2];
        const length=sqrt(dx*dx+dy*dy+dz*dz);
        const rest=sqrt(span*span+(rise*g.area)**2);
        const correction=stiffness*(length-rest)/max(length,.00001)/weights;
        if(!pinned[a]){
          pos[i]+=dx*correction;pos[i+1]+=dy*correction;pos[i+2]+=dz*correction;
        }
        if(!pinned[b]){
          pos[j]-=dx*correction;pos[j+1]-=dy*correction;pos[j+2]-=dz*correction;
        }
      }
    }
  }

  function update(g:Wind){
    if(time<0 || g.time<time || g.time-time>.3 || g.area<.025 || previousArea<.025){
      reset(g);
    }
    // 帆の上げ下げによる高さの変化を粒子の速度に含めない。
    if(previousArea!==g.area){
      const ratio=g.area/previousArea;
      for(let i=1;i<pos.length;i+=3){pos[i]*=ratio;old[i]*=ratio;}
      previousArea=g.area;
    }
    const turn=max(-5,min(5,(g.boom-previousBoom)/max(step,g.time-time)));
    while(time+step<=g.time+1e-8){
      time+=step;
      simulate(g,time,turn);
    }
    previousBoom=g.boom;
    // 面積で重み付けした頂点法線。テクスチャ座標は布に固定する。
    for(let j=0;j<mesh.length;j+=8){
      mesh[j+4]=mesh[j+5]=mesh[j+6]=0;
    }
    for(let i=0;i<faces.length;i+=3){
      const a=faces[i]*3,b=faces[i+1]*3,c=faces[i+2]*3;
      const x=pos[b]-pos[a],y=pos[b+1]-pos[a+1],z=pos[b+2]-pos[a+2];
      const u=pos[c]-pos[a],v=pos[c+1]-pos[a+1],w=pos[c+2]-pos[a+2];
      for(let k=i;k<i+3;k++){
        const j=faces[k]*8+4;
        mesh[j]+=y*w-z*v;mesh[j+1]+=z*u-x*w;mesh[j+2]+=x*v-y*u;
      }
    }
    for(let i=0;i<count;i++){
      const j=i*8;


      mesh[j]=pos[3*i];mesh[j+1]=pos[3*i+1];mesh[j+2]=pos[3*i+2];
      const len=max(.000001,hypot(mesh[j+4],mesh[j+5],mesh[j+6]));
      mesh[j+4]/=len;mesh[j+5]/=len;mesh[j+6]/=len;
    }
    return mesh;
  }
  return {update,mesh};
}
