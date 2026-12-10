export function json(body: unknown,status=200,origin:string|null=null):Response{
 const headers=new Headers({"content-type":"application/json","cache-control":"no-store","vary":"Origin"});
 const allowed=(Deno.env.get("PLAYGO_ALLOWED_ORIGINS")??"http://localhost:3000").split(",").map(s=>s.trim());
 if(origin&&allowed.includes(origin)){headers.set("access-control-allow-origin",origin);headers.set("access-control-allow-headers","authorization, apikey, content-type, x-client-info");headers.set("access-control-allow-methods","POST, OPTIONS");}
 return new Response(JSON.stringify(body),{status,headers});
}
export async function body(req:Request):Promise<Record<string,unknown>>{
 const reader=req.body?.getReader();if(!reader)throw Error("Missing body");const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();throw Error("Body too large")}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}
 const data=JSON.parse(new TextDecoder().decode(bytes));if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Invalid body");return data;
}
export function env(){const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_ANON_KEY");if(!url||!key)throw Error("Service not configured");return {url,key};}
export async function rpc(name:string,args:Record<string,unknown>,auth:string|null){
 const {url,key}=env();const headers:Record<string,string>={apikey:key,"content-type":"application/json"};if(auth)headers.Authorization=auth;
 return fetch(url+"/rest/v1/rpc/"+name,{method:"POST",headers,body:JSON.stringify(args),signal:AbortSignal.timeout(10000)});
}
export async function verifiedUser(auth:string|null){if(!auth||!/^Bearer [^\s]+$/.test(auth))return false;const {url,key}=env();const r=await fetch(url+"/auth/v1/user",{headers:{apikey:key,Authorization:auth},signal:AbortSignal.timeout(10000)});if(!r.ok)return false;const u=await r.json();return typeof u.id==="string"&&u.is_anonymous!==true;}
