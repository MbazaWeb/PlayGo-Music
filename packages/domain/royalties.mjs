// Integer minor units; deterministic largest-remainder allocation.
export function allocate(total, parties) {
 if(typeof total !== 'bigint' || total<0n || !Array.isArray(parties) || !parties.length) throw new Error('invalid pool');
 const ids=new Set(); let sum=0;
 for(const p of parties){if(typeof p.id!=='string'||!p.id||ids.has(p.id)||!Number.isInteger(p.bps)||p.bps<0||p.bps>10000) throw new Error('invalid split');ids.add(p.id);sum+=p.bps;}
 if(sum!==10000) throw new Error('split must total 10000');
 const rows=parties.map(p=>{const x=total*BigInt(p.bps);return {id:p.id,amount:x/10000n,remainder:x%10000n}});
 let left=total-rows.reduce((s,p)=>s+p.amount,0n);
 rows.sort((a,b)=>a.remainder===b.remainder?(a.id<b.id?-1:a.id>b.id?1:0):a.remainder>b.remainder?-1:1);
 for(const row of rows){if(left===0n)break;row.amount++;left--;}
 return rows.map(({id,amount})=>({id,amount}));
}
