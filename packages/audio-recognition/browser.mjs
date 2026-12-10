import {fingerprint} from './fingerprint.mjs';
const RATE=8000;
export async function decodeFingerprint(blob,{maxSeconds=20,maxPoints=250}={}){
 if(!(blob instanceof Blob)||blob.size>250*1024*1024)throw Error('Unsupported or oversized audio');
 if(!Number.isFinite(maxSeconds)||maxSeconds<1||maxSeconds>600)throw Error('Invalid duration');
 const ctx=new AudioContext();try{const raw=await blob.arrayBuffer();const decoded=await ctx.decodeAudioData(raw);const count=Math.min(decoded.length,Math.floor(decoded.sampleRate*maxSeconds));const frames=Math.floor(count*RATE/decoded.sampleRate);if(frames<1024)throw Error('Audio too short');
 const channels=Array.from({length:decoded.numberOfChannels},(_,i)=>decoded.getChannelData(i));const pcm=new Float32Array(frames);
 // Box average resampling, sufficient for prototype; production needs calibrated resampling.
 for(let j=0;j<frames;j++){const a=Math.floor(j*decoded.sampleRate/RATE),b=Math.min(count,Math.max(a+1,Math.floor((j+1)*decoded.sampleRate/RATE)));let sum=0;for(let i=a;i<b;i++)for(const c of channels)sum+=c[i];pcm[j]=sum/((b-a)*channels.length);}
 return fingerprint(pcm,{maxPoints});}finally{await ctx.close()}
}
export async function fileHash(blob){if(blob.size>250*1024*1024)throw Error('File too large');const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()));return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')}
export async function identifyFile(blob,endpoint){const sha256=await fileHash(blob);let points=[];try{points=await decodeFingerprint(blob)}catch{}return lookup(endpoint,{version:1,sha256,points});}
export async function identifyClip(blob,endpoint){return lookup(endpoint,{version:1,points:await decodeFingerprint(blob)});}
async function lookup(endpoint,payload){if(!endpoint)throw Error('Recognition not configured');const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Recognition unavailable');return r.json()}
export async function recordClip(seconds=12){
 if(!Number.isFinite(seconds)||seconds<5||seconds>20)throw Error('Invalid recording duration');
 if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined')throw Error('Microphone recording unsupported');
 const stream=await navigator.mediaDevices.getUserMedia({audio:true});try{return await new Promise((resolve,reject)=>{const rec=new MediaRecorder(stream),chunks=[];let timer;rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};rec.onerror=()=>{clearTimeout(timer);reject(Error('Recording failed'))};rec.onstop=()=>{clearTimeout(timer);resolve(new Blob(chunks,{type:rec.mimeType}))};rec.start();timer=setTimeout(()=>{if(rec.state!=='inactive')rec.stop()},seconds*1000)})}finally{stream.getTracks().forEach(t=>t.stop())}
}
