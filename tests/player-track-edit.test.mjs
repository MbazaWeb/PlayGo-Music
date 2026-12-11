import test from 'node:test';import assert from 'node:assert/strict';
import {cleanMetadata,artworkProblem,toggleSelection,ARTWORK_MAX_BYTES} from '../packages/player/track-edit.mjs';

test('cleanMetadata trims fields and collapses spaces',()=>{
  const r=cleanMetadata({title:'  Night   Drive ',artist:' Ben ',album:'',genre:'Rock',year:' 2019 '});
  assert.equal(r.ok,true);
  assert.deepEqual(r.patch,{title:'Night Drive',artist:'Ben',album:'',genre:'Rock',year:'2019'});
});
test('cleanMetadata requires a title',()=>{
  assert.equal(cleanMetadata({title:'   '}).ok,false);
  assert.equal(cleanMetadata({}).error,'Title cannot be empty.');
});
test('cleanMetadata accepts an empty year and rejects a malformed one',()=>{
  assert.equal(cleanMetadata({title:'A',year:''}).ok,true);
  assert.equal(cleanMetadata({title:'A',year:'19'}).ok,false);
  assert.equal(cleanMetadata({title:'A',year:'2019-05'}).ok,false);
});
test('cleanMetadata caps long names',()=>{
  assert.equal(cleanMetadata({title:'x'.repeat(201)}).ok,false);
});
test('artworkProblem accepts images and rejects others and oversize files',()=>{
  assert.equal(artworkProblem(new File(['x'],'a.png',{type:'image/png'})),null);
  assert.match(artworkProblem(new File(['x'],'a.mp3',{type:'audio/mpeg'})),/image/);
  assert.match(artworkProblem(null),/Choose/);
  const big={type:'image/jpeg',size:ARTWORK_MAX_BYTES+1};
  assert.match(artworkProblem(big),/5 MB/);
});
test('toggleSelection adds and removes without mutating the input',()=>{
  const a=new Set(['x']);
  const b=toggleSelection(a,'y');
  assert.deepEqual([...b].sort(),['x','y']);
  assert.deepEqual([...a],['x']);
  assert.deepEqual([...toggleSelection(b,'x')],['y']);
});
