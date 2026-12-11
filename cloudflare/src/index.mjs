import {verifyToken,parseRange,validKey,equalSecret} from './security.mjs';
import {recognize,indexTrack} from './recognition.mjs';
function headers(req,env){const h=new Headers({'cache-control':'private, no-store','x-content-type-options':'nosniff','vary':'Origin'});const o=req.headers.get('origin');if(o&&(env.ALLOWED_ORIGINS||'').split(',').map(x=>x.trim()).includes(o)){h.set('access-control-allow-origin',o);h.set('access-control-allow-methods','GET, HEAD, POST, OPTIONS');h.set('access-control-allow-headers','authorization, content-type, range');h.set('access-control-expose-headers','content-range, accept-ranges, content-length');}return h;}
function json(req,env,value,status=200){const h=headers(req,env);h.set('content-type','application/json');return new Response(JSON.stringify(value),{status,headers:h})}
async function entitlement(env,claims){if(!env.ENTITLEMENT_API_URL||!env.ENTITLEMENT_API_SECRET)return false;try{const r=await fetch(env.ENTITLEMENT_API_URL,{method:'POST',headers:{authorization:'Bearer '+env.ENTITLEMENT_API_SECRET,'content-type':'application/json'},body:JSON.stringify(claims),signal:AbortSignal.timeout(4000)});return r.ok&&(await r.json()).allowed===true}catch{return false}}
export default {async fetch(req,env){const u=new URL(req.url);try{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:headers(req,env)});
 if(u.pathname==='/health')return json(req,env,{status:'alive'});
 if(u.pathname==='/recognize'&&req.method==='POST')return json(req,env,await recognize(req,env));
 if(u.pathname==='/internal/index'&&req.method==='POST'){if(!await equalSecret(req.headers.get('authorization'),env.INDEX_ADMIN_SECRET?'Bearer '+env.INDEX_ADMIN_SECRET:null))return json(req,env,{error:'forbidden'},403);return json(req,env,await indexTrack(req,env));}
 if(!u.pathname.startsWith('/media/')||!['GET','HEAD'].includes(req.method))return json(req,env,{error:'not found'},404);
 const key=u.pathname.slice(7);if(!validKey(key))return json(req,env,{error:'not found'},404);
 const claims=await verifyToken(u.searchParams.get('token'),env.MEDIA_SIGNING_SECRET,key);
 if(!claims||!await entitlement(env,claims))return json(req,env,{error:'unavailable'},403);
 const meta=await env.STREAMS.head(key);if(!meta)return json(req,env,{error:'not found'},404);
 const range=parseRange(req.headers.get('range'),meta.size);const h=headers(req,env);h.set('accept-ranges','bytes');h.set('content-type','audio/mpeg');h.set('etag',meta.httpEtag);
 if(range===false){h.set('content-range','bytes */'+meta.size);return new Response(null,{status:416,headers:h});}
 h.set('content-length',String(range?range.length:meta.size));if(range)h.set('content-range','bytes '+range.offset+'-'+range.end+'/'+meta.size);
 if(req.method==='HEAD')return new Response(null,{status:range?206:200,headers:h});
 const object=await env.STREAMS.get(key,range?{range:{offset:range.offset,length:range.length},onlyIf:{etagMatches:meta.etag}}:{onlyIf:{etagMatches:meta.etag}});if(!object||!object.body)return json(req,env,{error:'media changed; retry'},409);
 return new Response(object.body,{status:range?206:200,headers:h});
 }catch(e){return json(req,env,{error:e instanceof TypeError?'invalid request':'service unavailable'},e instanceof TypeError?400:503)}}};
