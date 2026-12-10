export class Queue {
 constructor(random=Math.random){this.items=[];this.index=-1;this.repeat='off';this.shuffle=false;this.random=random;this.history=[];this.remaining=[];}
 get current(){return this.items[this.index]??null}
 set(items,index=0){this.items=[...items];this.index=this.items.length?Math.min(Math.max(index,0),this.items.length-1):-1;this.history=[];this.resetShuffle();return this.current}
 resetShuffle(){this.remaining=this.items.map((_,i)=>i).filter(i=>i!==this.index)}
 append(item){this.items.push(item);if(this.index<0){this.index=0;this.resetShuffle()}else this.remaining.push(this.items.length-1);return this.current}
 select(index){if(!Number.isInteger(index)||index<0||index>=this.items.length)return null;if(this.index>=0&&this.index!==index)this.history.push(this.index);this.index=index;this.remaining=this.remaining.filter(x=>x!==index);return this.current}
 next({automatic=false}={}){if(!this.current)return null;if(automatic&&this.repeat==='one')return this.current;if(this.shuffle){if(!this.remaining.length){if(this.repeat!=='all')return null;this.resetShuffle();if(!this.remaining.length)return this.current;}return this.select(this.remaining[Math.floor(this.random()*this.remaining.length)]);}
 if(this.index+1<this.items.length)return this.select(this.index+1);return this.repeat==='all'?this.select(0):null}
 previous(){if(!this.current)return null;if(this.shuffle&&this.history.length){const old=this.index;this.index=this.history.pop();if(!this.remaining.includes(old))this.remaining.push(old);return this.current}if(this.index>0)return this.select(this.index-1);return this.repeat==='all'?this.select(this.items.length-1):this.current}
 toggleShuffle(){this.shuffle=!this.shuffle;this.history=[];this.resetShuffle();return this.shuffle}
 cycleRepeat(){this.repeat={off:'all',all:'one',one:'off'}[this.repeat];return this.repeat}
 valid(index){return Number.isInteger(index)&&index>=0&&index<this.items.length}
 // Removes the item at index. The current track keeps playing when it is not the one removed; removing the current item moves to the item that took its place.
 remove(index){if(!this.valid(index))return null;const [removed]=this.items.splice(index,1);if(this.index>index)this.index--;else if(this.index===index)this.index=this.items.length?Math.min(index,this.items.length-1):-1;this.history=[];this.resetShuffle();return removed}
 // Moves an item to a new position. The current track stays current wherever it lands.
 move(from,to){if(!this.valid(from)||!this.valid(to)||from===to)return false;const [item]=this.items.splice(from,1);this.items.splice(to,0,item);let i=this.index;if(i===from)i=to;else if(from<i&&to>=i)i--;else if(from>i&&to<=i)i++;this.index=i;this.history=[];this.resetShuffle();return true}
 clear(){this.set([])}
}
export function formatTime(seconds){if(!Number.isFinite(seconds)||seconds<0)return '0:00';const n=Math.floor(seconds);return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')}
