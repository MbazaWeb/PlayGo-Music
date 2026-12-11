import test from 'node:test';
import assert from 'node:assert/strict';
import {scoreFingerprint} from '../packages/audio-recognition/local.mjs';
test('aligned distinct fingerprints vote for a common offset',()=>{const q=Array.from({length:20},(_,i)=>({hash:'h'+i,frame:i*8}));const t=q.map(p=>({...p,frame:p.frame+80}));assert.deepEqual(scoreFingerprint(q,t),{votes:20,score:1})});
test('unrelated audio has zero votes',()=>{assert.deepEqual(scoreFingerprint([{hash:'a',frame:0}],[{hash:'b',frame:0}]),{votes:0,score:0})});
test('repeated hash cannot inflate distinct evidence',()=>{const q=Array.from({length:30},(_,i)=>({hash:'a',frame:i*8}));assert.equal(scoreFingerprint(q,q).votes,1)});
test('empty fingerprints return zero evidence',()=>{assert.deepEqual(scoreFingerprint([],[]),{votes:0,score:0})});
