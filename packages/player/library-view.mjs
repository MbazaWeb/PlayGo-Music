// Pure helpers for the library view: filtering, recent and most-played lists, shuffle and saved preferences.
export const VIEW_KEYS=['all','artist','album','genre','recent','most'];
export const LAYOUTS=['list','grid'];
export const DEFAULT_PREFS={view:'all',sort:'title',layout:'list'};
const SORTS=['title','artist','genre','year'];

// Case-insensitive match over title, artist, album and genre. An empty query returns the input.
export function filterTracks(tracks,query=''){
  const needle=String(query).trim().toLowerCase();
  if(!needle)return tracks;
  return tracks.filter(t=>[t.title,t.artist,t.album,t.genre].some(v=>String(v??'').toLowerCase().includes(needle)));
}

// Newest first by the time each track was added. Tracks with no added time sort last.
export function recentlyAdded(tracks,limit=50){
  return [...tracks].sort((a,b)=>(b.addedAt||0)-(a.addedAt||0)).slice(0,limit);
}

// Most played first. Tracks never played are left out.
export function mostPlayed(tracks,playsOf,limit=50){
  return tracks.map(t=>({t,n:Number(playsOf(t))||0})).filter(x=>x.n>0).sort((a,b)=>b.n-a.n).slice(0,limit).map(x=>x.t);
}

// Fisher–Yates on a copy. `random` is injectable so the order can be tested.
export function shuffled(list,random=Math.random){
  const out=[...list];
  for(let i=out.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[out[i],out[j]]=[out[j],out[i]]}
  return out;
}

// Turns whatever was stored into a valid set of preferences; anything unknown falls back to the default.
export function normalisePrefs(raw){
  const p=raw&&typeof raw==='object'?raw:{};
  return {
    view:VIEW_KEYS.includes(p.view)?p.view:DEFAULT_PREFS.view,
    sort:SORTS.includes(p.sort)?p.sort:DEFAULT_PREFS.sort,
    layout:LAYOUTS.includes(p.layout)?p.layout:DEFAULT_PREFS.layout,
  };
}
