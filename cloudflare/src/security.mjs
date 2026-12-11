const enc=new TextEncoder();
export function bytes64(s){if(!/^[A-Za-z0-9_-]+$/.test(s))throw Error('bad encoding');return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0))}
export async function verifyToken(token,secret,key,now=Math.floor(Date.now()/1000)){
 if(!secret||secret.length<32||!token||token.length>4096)return null;
 try{const parts=token.split('.');if(parts.length!==2)return null;const [payload,signature]=parts;
 const cryptoKey=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('HMAC',cryptoKey,bytes64(signature),enc.encode(payload)))return null;
 const claims=JSON.parse(new TextDecoder().decode(bytes64(payload)));
 if(claims.key!==key||typeof claims.trackId!=='string'||typeof claims.sessionId!=='string'||!Number.isSafeInteger(claims.exp)||claims.exp<=now||claims.exp>now+300)return null;
 return claims;}catch{return null}
}
export function parseRange(value,size){
 if(!value)return null;if(!Number.isSafeInteger(size)||size<=0)return false;
 const m=/^bytes=(\d*)-(\d*)$/.exec(value);if(!m||(!m[1]&&!m[2]))return false;
 let start,end;if(!m[1]){const n=Number(m[2]);if(!Number.isSafeInteger(n)||n<=0)return false;start=Math.max(0,size-n);end=size-1;}else{start=Number(m[1]);end=m[2]?Number(m[2]):size-1;if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||start>end)return false;end=Math.min(end,size-1);}
 return {offset:start,length:end-start+1,end};
}
export function validKey(key){return /^tracks\/[0-9a-f-]{36}\/[0-9]+\/(?:audio-(?:64|128|192|320)\.mp3)$/.test(key)}
export async function equalSecret(a,b){if(!a||!b||b.length<32)return false;const x=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(a))),y=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(b)));let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0}
