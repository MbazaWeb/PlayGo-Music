import test from 'node:test';import assert from 'node:assert/strict';import {Queue,formatTime} from '../packages/player/queue.mjs';
test('queue advances without looping by default',()=>{const q=new Queue();q.set(['a','b']);assert.equal(q.current,'a');assert.equal(q.next(),'b');assert.equal(q.next(),null);assert.equal(q.previous(),'a')});
test('repeat one applies only to automatic transition',()=>{const q=new Queue();q.set(['a','b']);q.repeat='one';assert.equal(q.next({automatic:true}),'a');assert.equal(q.next(),'b')});
test('repeat all wraps',()=>{const q=new Queue();q.set(['a','b'],1);q.repeat='all';assert.equal(q.next(),'a')});
test('shuffle avoids duplicates in a cycle',()=>{const q=new Queue(()=>0);q.set(['a','b','c']);q.toggleShuffle();assert.equal(q.next(),'b');assert.equal(q.next(),'c');assert.equal(q.next(),null)});
test('clear and time formatting',()=>{const q=new Queue();q.append('a');q.clear();assert.equal(q.current,null);assert.equal(formatTime(65),'1:05');assert.equal(formatTime(NaN),'0:00')});
test('remove keeps the current track when another item is removed',()=>{const q=new Queue();q.set(['a','b','c'],1);assert.equal(q.remove(0),'a');assert.equal(q.current,'b');assert.equal(q.index,0);});
test('remove of the current item selects the item that took its place',()=>{const q=new Queue();q.set(['a','b','c'],1);assert.equal(q.remove(1),'b');assert.equal(q.current,'c');assert.deepEqual(q.items,['a','c']);});
test('remove of the last current item selects the new last item, and empties cleanly',()=>{const q=new Queue();q.set(['a','b'],1);q.remove(1);assert.equal(q.current,'a');q.remove(0);assert.equal(q.current,null);assert.equal(q.index,-1);});
test('remove ignores invalid indexes without mutating',()=>{const q=new Queue();q.set(['a','b']);assert.equal(q.remove(-1),null);assert.equal(q.remove(5),null);assert.equal(q.remove(1.5),null);assert.deepEqual(q.items,['a','b']);});
test('move keeps the current track current in every direction',()=>{
  const cases=[[0,2,1,'b'],[2,0,1,'b'],[0,1,1,'b'],[1,0,1,'b'],[2,1,0,'a']];
  for(const [from,to,start,expected] of cases){const q=new Queue();q.set(['a','b','c'],start);assert.equal(q.move(from,to),true);assert.equal(q.current,expected,`from ${from} to ${to}`);assert.equal(q.index,q.items.indexOf(expected));}
});
test('move rejects no-op and invalid moves',()=>{const q=new Queue();q.set(['a','b']);assert.equal(q.move(0,0),false);assert.equal(q.move(0,4),false);assert.deepEqual(q.items,['a','b']);});
test('shuffle cycle does not replay the current track after a move',()=>{const q=new Queue(()=>0);q.set(['a','b','c'],0);q.toggleShuffle();q.move(2,0);assert.ok(!q.remaining.includes(q.index));});
