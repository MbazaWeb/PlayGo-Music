import test from 'node:test';import assert from 'node:assert/strict';import {fingerprint} from '../packages/audio-recognition/fingerprint.mjs';
test('silent audio has no landmarks',()=>assert.deepEqual(fingerprint(new Float32Array(8000)),[]));
test('deterministic bounded landmarks',()=>{const a=Float32Array.from({length:8000*4},(_,i)=>Math.sin(2*Math.PI*440*i/8000)*0.6+Math.sin(2*Math.PI*1100*i/8000)*0.3);const x=fingerprint(a,{maxPoints:100});assert.ok(x.length>0&&x.length<=100);assert.deepEqual(x,fingerprint(a,{maxPoints:100}));});
test('reject invalid PCM',()=>assert.throws(()=>fingerprint([0,1])));
