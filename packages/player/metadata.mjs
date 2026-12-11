// Bounded ID3v2.3/v2.4 parser. Unsupported tag features safely fall back to filename.
const LIMIT=8*1024*1024;
const ascii=b=>String.fromCharCode(...b);
function sync(b,o){if(b.length<o+4||b.slice(o,o+4).some(x=>x>127))return -1;return b[o]*2097152+b[o+1]*16384+b[o+2]*128+b[o+3]}
function text(b,encoding=b[0],offset=1){try{let data=b.subarray(offset),label=['iso-8859-1','utf-16le','utf-16be','utf-8'][encoding];if(!label)return '';if(encoding===1&&data[0]===254&&data[1]===255)label='utf-16be';return new TextDecoder(label).decode(data).replace(/^\uFEFF/,'').replace(/\0+$/,'').replace(/\0/g,' / ').trim().slice(0,10000)}catch{return ''}}
function terminator(b,start,encoding){const wide=encoding===1||encoding===2;for(let i=start;i<b.length;i+=wide?2:1){if(b[i]===0&&(!wide||b[i+1]===0))return i+(wide?2:1)}return -1}
export function parseId3(bytes){const out={};if(!(bytes instanceof Uint8Array)||bytes.length<10||ascii(bytes.subarray(0,3))!=='ID3')return out;const version=bytes[3],flags=bytes[5],size=sync(bytes,6);if(![3,4].includes(version)||size<0||size>LIMIT||flags&0x80)return out;const end=Math.min(10+size,bytes.length);let pos=10;if(flags&0x40){if(end<14)return out;const x=version===4?sync(bytes,10):new DataView(bytes.buffer,bytes.byteOffset+10,4).getUint32(0);if(x<4)return out;pos+=x+(version===3?4:0)}
 const fields={TIT2:'title',TPE1:'artist',TALB:'album',TCON:'genre',TRCK:'trackNumber',TDRC:'year',TYER:'year'};
 while(pos+10<=end){const id=ascii(bytes.subarray(pos,pos+4));if(!/^[A-Z0-9]{4}$/.test(id))break;const n=version===4?sync(bytes,pos+4):new DataView(bytes.buffer,bytes.byteOffset+pos+4,4).getUint32(0);const format=bytes[pos+9];pos+=10;if(n<=0||pos+n>end)break;const b=bytes.subarray(pos,pos+n);pos+=n;if(format!==0)continue;
 if(fields[id]){const v=text(b);if(v)out[fields[id]]=v.slice(0,300)}
 if(id==='USLT'&&b.length>4){const start=terminator(b,4,b[0]);if(start>=0)out.lyrics=text(b,b[0],start)}
 if(id==='APIC'&&b.length>5&&!out.artwork){const e=b.indexOf(0,1);if(e<0||e+2>=b.length)continue;const mime=ascii(b.subarray(1,e)).toLowerCase();if(!['image/jpeg','image/png'].includes(mime))continue;const start=terminator(b,e+2,b[0]);if(start<0||b.length-start>2*1024*1024)continue;const image=b.subarray(start);const jpeg=image[0]===255&&image[1]===216&&image[2]===255,png=image.length>=8&&[137,80,78,71,13,10,26,10].every((x,i)=>image[i]===x);if((mime==='image/jpeg'&&jpeg)||(mime==='image/png'&&png))out.artwork=new Blob([image],{type:mime})}
 }return out}
export async function readMetadata(file){const fallback={title:file.name.replace(/\.[^.]+$/,''),artist:'Unknown artist',album:'Unknown album',genre:'Unknown genre'};try{const head=new Uint8Array(await file.slice(0,10).arrayBuffer());const n=sync(head,6);if(n<0||n>LIMIT||ascii(head.subarray(0,3))!=='ID3')return fallback;return {...fallback,...parseId3(new Uint8Array(await file.slice(0,10+n).arrayBuffer()))}}catch{return fallback}}
export function groupTracks(tracks,field){const groups=new Map();for(const t of tracks){const key=t[field]||'Unknown '+field;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(t)}return [...groups].sort((a,b)=>a[0].localeCompare(b[0]));}
export function recentTrack(ids,id){return [id,...ids.filter(x=>x!==id)].slice(0,50)}
export function parseLrc(input){
  const source=String(input??'').slice(0,100000);
  const offset=Number(source.match(/^\s*\[offset:\s*([+-]?\d{1,7})\s*\]/im)?.[1]||0);
  const lines=[];
  for(const line of source.split(/\r?\n/)){
    const stamps=/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    const text=line.replace(stamps,'').replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g,'').replace(/\*\*/g,'').trim();
    for(const stamp of line.matchAll(stamps)){
      const seconds=Number(stamp[2]);
      if(seconds>=60)continue;
      const milliseconds=(Number(stamp[1])*60+seconds)*1000+Number((stamp[3]||'').padEnd(3,'0'));
      lines.push({time:Math.max(0,milliseconds-offset)/1000,text});
    }
  }
  return lines.sort((a,b)=>a.time-b.time);
}

export function lyricIndex(lines,time){
  let start=0,end=lines.length;
  while(start<end){
    const middle=Math.floor((start+end)/2);
    if(lines[middle].time<=time)start=middle+1;
    else end=middle;
  }
  return start-1;
}

 // Plain lyrics have no vocal timestamps. Allocate approximate reading time by word count.
export function estimateLyrics(input,duration){if(!Number.isFinite(duration)||duration<=0)return [];const lines=String(input||'').slice(0,100000).split(/\r?\n/).map(s=>s.replace(/\*\*/g,'').trim()).filter(s=>s&&!/^\[[^\]]+\]$/.test(s)).slice(0,2000);const weights=lines.map(s=>Math.max(2,s.split(/\s+/).length));const total=weights.reduce((a,b)=>a+b,0);let cursor=0;return lines.map((text,i)=>{const time=duration*cursor/total;cursor+=weights[i];return {text,time}})}
