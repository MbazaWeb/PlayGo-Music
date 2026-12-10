// PlayGo Echo v1: experimental spectral landmark fingerprint. Same algorithm for query and index.
const N=1024,HOP=512,RATE=8000;
function fft(re,im){for(let i=1,j=0;i<N;i++){let bit=N>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}}
for(let len=2;len<=N;len*=2){for(let j=0;j<len/2;j++){const ang=-2*Math.PI*j/len,c=Math.cos(ang),s=Math.sin(ang);for(let i=j;i<N;i+=len){const k=i+len/2,r=re[k]*c-im[k]*s,m=re[k]*s+im[k]*c;re[k]=re[i]-r;im[k]=im[i]-m;re[i]+=r;im[i]+=m}}}}
export function fingerprint(samples,{maxPoints=250}={}){
 if(!(samples instanceof Float32Array)||samples.length>RATE*600||!Number.isInteger(maxPoints)||maxPoints<1||maxPoints>5000)throw Error('invalid PCM');
 const peaks=[];const window=Float64Array.from({length:N},(_,i)=>0.5-0.5*Math.cos(2*Math.PI*i/(N-1)));
 for(let off=0,frame=0;off+N<=samples.length;off+=HOP,frame++){const re=new Float64Array(N),im=new Float64Array(N);let energy=0;for(let i=0;i<N;i++){const x=samples[off+i];if(!Number.isFinite(x))throw Error('invalid sample');re[i]=x*window[i];energy+=x*x;}if(energy/N<1e-7){peaks.push([]);continue}fft(re,im);const mag=Array.from({length:N/2},(_,i)=>re[i]**2+im[i]**2);const p=[];for(const [lo,hi] of [[12,40],[40,90],[90,180],[180,380]]){let k=lo;for(let i=lo+1;i<hi;i++)if(mag[i]>mag[k])k=i;if(mag[k]>energy*0.5&&mag[k]>=mag[k-1]&&mag[k]>=mag[k+1])p.push(Math.round(k/2));}peaks.push(p)}
 const out=[];for(let i=0;i<peaks.length;i+=2){for(const a of peaks[i])for(const dt of [4,8,12])for(const b of (peaks[i+dt]||[])){out.push({hash:a+':'+b+':'+dt,frame:i});}}
 if(out.length<=maxPoints)return out;return Array.from({length:maxPoints},(_,i)=>out[Math.floor(i*out.length/maxPoints)]);
}
export const fingerprintVersion=1;
