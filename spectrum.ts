// 実部と虚部を別々に保持し、行と列を順に逆変換する。
// スペクトルの振幅は海面のメートル単位で与えるため、最後の正規化は不要。
export const resolution = 128;
const n = resolution;
const count = n*n;
const tau = 2*Math.PI;
const reversed = new Uint8Array(n);
const cosines = new Float32Array(n);
const sines = new Float32Array(n);
for(let i=0;i<n;i++){
  reversed[i]=(reversed[i>>1]>>1) | ((i&1)*(n>>1));
  cosines[i]=Math.cos(tau*i/n);
  sines[i]=Math.sin(tau*i/n);
}

function inverse(real:Float32Array, imag:Float32Array, stride:number){
  for(let line=0;line<n;line++){
    const base=stride===1 ? line*n : line;
    for(let i=0;i<n;i++){
      if(i>=reversed[i]) continue;
      const a=base+i*stride, b=base+reversed[i]*stride;
      const r=real[a], s=imag[a];
      real[a]=real[b]; imag[a]=imag[b];
      real[b]=r; imag[b]=s;
    }
    for(let half=1;half<n;half*=2){
      const step=n/(2*half);
      for(let block=0;block<n;block+=2*half){
        for(let j=0;j<half;j++){
          const a=base+(block+j)*stride,b=a+half*stride;
          const c=cosines[j*step],s=sines[j*step];
          const r=real[b]*c-imag[b]*s, v=real[b]*s+imag[b]*c;
          real[b]=real[a]-r; imag[b]=imag[a]-v;
          real[a]+=r; imag[a]+=v;
        }
      }
    }
  }
}

function createBand(length:number,seed:number,short:boolean){
  const real=new Float32Array(count);
  const modes:Array<{i:number,mirror:number,phase:number,omega:number,amp:number}>=[];
  function random(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return (seed+.5)/4294967296;
  }
  // Phillips 型の分布。卓越風は北から南。短い波は別の帯域で補う。
  const dk=tau/length;
  for(let y=0;y<n/2;y++){
    for(let x=1-n/2;x<n/2;x++){
      if(y===0 && x<=0) continue;
      const k=Math.hypot(x,y)*dk;
      if(short ? k<3.5 || k>22 : k>3.5) continue;
      const along=y*dk/k;
      const power=Math.exp(-((.52/k)**2))*(0.08+.92*along**2)/k**4;
      const amp=.025*dk*Math.sqrt(-2*Math.log(random())*power);
      const i=y*n+(x+n)%n,mirror=((n-y)%n)*n+(n-x)%n;
      const sign=random()<.85 ? 1 : -1;
      modes.push({i,mirror,phase:tau*random(),omega:sign*Math.sqrt(9.81*k),amp});
    }
  }
  const pixels=new Uint8Array(count*4);
  const range=short ? .095 : 1.;
  function encode(){
    const scale=n/(2*length);
    for(let i=0;i<count;i++){
      const x=i%n, row=i-x;
      const dx=real[row+(x+1)%n]-real[row+(x+n-1)%n];
      const dz=real[(i+n)%count]-real[(i+count-n)%count];
      pixels[4*i]=Math.min(255,Math.max(0,Math.round(128+127*real[i]/range)));
      pixels[4*i+1]=Math.min(255,Math.max(0,Math.round(128+254*dx*scale)));
      pixels[4*i+2]=Math.min(255,Math.max(0,Math.round(128+254*dz*scale)));
    }
  }
  function sample(x:number,z:number){
    const u=x*n/length,v=z*n/length;
    const i=Math.floor(u),j=Math.floor(v);
    const a=i&(n-1),b=(i+1)&(n-1);
    const row=(j&(n-1))*n,next=((j+1)&(n-1))*n;
    const f=u-i,g=v-j;
    return (real[row+a]*(1-f)+real[row+b]*f)*(1-g)
      +(real[next+a]*(1-f)+real[next+b]*f)*g;
  }
  return {modes,real,encode,sample,pixels};
}

export const swell=createBand(92,34567,false);
export const chop=createBand(17,87231,true);
// 逆変換は線形なので、共役対称な二つの海面を実部・虚部にまとめられる。
const real=swell.real,imag=chop.real;
let sampledAt=-1;
export function updateOcean(time:number){
  const tick=Math.floor(time*30);
  if(tick===sampledAt) return;
  const t=tick/30;
  real.fill(0);
  imag.fill(0);
  for(const {i,mirror,phase,omega,amp} of swell.modes){
    const angle=phase+omega*t;
    real[i]=real[mirror]=amp*Math.cos(angle);
    imag[i]=amp*Math.sin(angle);
    imag[mirror]=-imag[i];
  }
  for(const {i,mirror,phase,omega,amp} of chop.modes){
    const angle=phase+omega*t;
    const a=amp*Math.cos(angle),b=amp*Math.sin(angle);
    real[i]-=b; real[mirror]+=b;
    imag[i]+=a; imag[mirror]+=a;
  }
  inverse(real,imag,1);
  inverse(real,imag,n);
  sampledAt=tick;

}
export function oceanTick(){return sampledAt;}