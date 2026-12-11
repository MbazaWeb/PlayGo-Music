import {body,json,rpc,verifiedUser} from "../_shared/http.ts";
Deno.serve(async req=>{const origin=req.headers.get("origin");if(req.method==="OPTIONS")return json({},200,origin);if(req.method!=="POST")return json({error:"Method not allowed"},405,origin);
 try{const auth=req.headers.get("authorization");if(!await verifiedUser(auth))return json({error:"Unauthorized"},401,origin);
 let input;try{input=await body(req)}catch{return json({error:"Invalid request"},400,origin)}
 const {slug,name,country}=input;if(typeof slug!=="string"||!/^[a-z0-9-]{3,80}$/.test(slug)||typeof name!=="string"||name.trim().length<1||name.trim().length>120||(country!=null&&(typeof country!=="string"||!/^[A-Z]{2}$/.test(country))))return json({error:"Invalid artist details"},400,origin);
 const r=await rpc("create_artist",{p_slug:slug,p_name:name,p_country:country??null},auth);if(!r.ok){const e=await r.json().catch(()=>({}));return json({error:e.code==="23505"?"Artist slug already exists":"Unable to create artist"},e.code==="23505"?409:r.status===403?403:400,origin)}
 return json({artistId:await r.json()},201,origin);
 }catch{return json({error:"Service unavailable"},503,origin)}
});
