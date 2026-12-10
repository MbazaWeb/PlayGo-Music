import test from 'node:test';import assert from 'node:assert/strict';import {Queue,formatTime} from '../packages/player/queue.mjs';
test('queue advances without looping by default',()=>{const q=new Queue();q.set(['a','b']);assert.equal(q.current,'a');assert.equal(q.next(),'b');assert.equal(q.next(),null);assert.equal(q.previous(),'a')});
test('repeat one applies only to automatic transition',()=>{const q=new Queue();q.set(['a','b']);q.repeat='one';assert.equal(q.next({automatic:true}),'a');assert.equal(q.next(),'b')});
test('repeat all wraps',()=>{const q=new Queue();q.set(['a','b'],1);q.repeat='all';assert.equal(q.next(),'a')});
test('shuffle avoids duplicates in a cycle',()=>{const q=new Queue(()=>0);q.set(['a','b','c']);q.toggleShuffle();assert.equal(q.next(),'b');assert.equal(q.next(),'c');assert.equal(q.next(),null)});
test('clear and time formatting',()=>{const q=new Queue();q.append('a');q.clear();assert.equal(q.current,null);assert.equal(formatTime(65),'1:05');assert.equal(formatTime(NaN),'0:00')});
