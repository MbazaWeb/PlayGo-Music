// Library sort keys: song title, artist, genre and release year. Unknown values always sort last.
export const SORT_KEYS=['title','artist','genre','year'];

const collator=new Intl.Collator('en',{numeric:true,sensitivity:'base'});

// Release year from a tag such as "2019" or "2019-05-03". Returns null when no four-digit year is present.
export function parseYear(value){const m=String(value??'').match(/\d{4}/);return m?Number(m[0]):null}

function blank(value){return value===null||value===undefined||value===''||/^Unknown /.test(String(value))}

export function sortTracks(tracks,key='title'){
  if(!SORT_KEYS.includes(key))throw Error('Unknown sort key');
  const valueOf=t=>key==='year'?parseYear(t.year):t[key];
  return tracks
    .map((t,index)=>({t,index,v:valueOf(t)}))
    .sort((a,b)=>{
      const ba=blank(a.v),bb=blank(b.v);
      if(ba!==bb)return ba?1:-1;
      let diff=0;
      if(!ba)diff=typeof a.v==='number'&&typeof b.v==='number'?a.v-b.v:collator.compare(String(a.v),String(b.v));
      if(diff)return diff;
      return collator.compare(String(a.t.title??''),String(b.t.title??''))||a.index-b.index;
    })
    .map(x=>x.t);
}
