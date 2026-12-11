import test from 'node:test';import assert from 'node:assert/strict';import {parseRange,validKey,verifyToken} from '../src/security.mjs';
test('ranges',()=>{assert.deepEqual(parseRange('bytes=2-4',10),{offset:2,length:3,end:4});assert.deepEqual(parseRange('bytes=-3',10),{offset:7,length:3,end:9});assert.equal(parseRange('bytes=10-',10),false);assert.equal(parseRange('bytes=0-1,3-4',10),false)});
test('only renditions',()=>{assert.equal(validKey('tracks/11111111-1111-4111-8111-111111111111/1/audio-128.mp3'),true);assert.equal(validKey('masters/file.wav'),false)});
test('missing and invalid token fail closed',async()=>assert.equal(await verifyToken('bad','x'.repeat(32),'key'),null));
