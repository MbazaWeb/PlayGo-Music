import {body,json,rpc} from "../_shared/http.ts";
Deno.serve(async req=>{const origin=req.headers.get("origin");if(req.method==="OPTIONS")return json({},200,origin);if(req.method!=="POST")return json({error:"Method not allowed"},405,origin);
 let input;try{input=await body(req)}catch{return json({error:"Invalid request"},400,origin)}
 const q=input.query,limit=input.limit??25;if(typeof q!=="string"||q.trim().length<1||q.trim().length>120||typeof limit!=="number"||!Number.isInteger(limit)||limit<1||limit>100)return json({error:"Invalid query"},400,origin);
 try{const r=await rpc("search_catalog",{p_query:q,p_limit:limit},null);if(!r.ok)return json({error:"Search unavailable"},503,origin);return json({data:await r.json()},200,origin)}catch{return json({error:"Search unavailable"},503,origin)}
});
