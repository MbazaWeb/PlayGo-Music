// Pure helpers for on-device search: ranking, grouping artists and albums, and recent searches.
export function normaliseTerm(value=''){return String(value).trim().replace(/\s+/g,' ').toLowerCase()}

// Lower score = better. Title matches beat artist, album or genre matches, and exact titles beat partial ones.
function score(track,term){
  const title=String(track.title??'').toLowerCase();
  if(title===term)return 0;
  if(title.startsWith(term))return 1;
  if(title.includes(term))return 2;
  return 3;
}

function matches(track,term){
  return [track.title,track.artist,track.album,track.genre].some(v=>String(v??'').toLowerCase().includes(term));
}

// Groups a list of values by name, counting tracks, and keeps those that match the term.
function groupField(tracks,term,field,limit){
  const counts=new Map();
  for(const t of tracks){
    const name=String(t[field]??'').trim();
    if(!name||!name.toLowerCase().includes(term))continue;
    counts.set(name,(counts.get(name)||0)+1);
  }
  return [...counts.entries()].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name)).slice(0,limit);
}

// Returns songs ranked by relevance, plus the artists and albums whose names match.
export function rankLocal(tracks,query,{songLimit=50,groupLimit=6}={}){
  const term=normaliseTerm(query);
  if(!term)return {term,songs:[],artists:[],albums:[],top:null};
  const songs=tracks
    .filter(t=>matches(t,term))
    .map(t=>({t,s:score(t,term)}))
    .sort((a,b)=>a.s-b.s||String(a.t.title).localeCompare(String(b.t.title)))
    .map(x=>x.t)
    .slice(0,songLimit);
  return {term,songs,artists:groupField(tracks,term,'artist',groupLimit),albums:groupField(tracks,term,'album',groupLimit),top:songs[0]||null};
}

// Adds a term to the front of the recent list, dropping case-insensitive repeats and blanks.
export function pushRecent(list,term,max=8){
  const clean=normaliseTerm(term);
  if(clean.length<2)return list.slice(0,max);
  return [term.trim().replace(/\s+/g,' '),...list.filter(x=>normaliseTerm(x)!==clean)].slice(0,max);
}

// Keeps only strings from stored data.
export function normaliseRecent(raw,max=8){
  return Array.isArray(raw)?raw.filter(x=>typeof x==='string'&&x.trim()).slice(0,max):[];
}
