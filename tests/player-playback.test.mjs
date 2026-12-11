import test from 'node:test';import assert from 'node:assert/strict';
import {mimeFor,playableBlob} from '../packages/player/playback.mjs';

test('mimeFor uses the file type when it is an audio type',()=>{
  assert.equal(mimeFor('song.mp3','audio/mpeg'),'audio/mpeg');
  assert.equal(mimeFor('song.wav','audio/wave'),'audio/wave');
});
test('mimeFor falls back to the extension when the type is empty (iOS m4a)',()=>{
  assert.equal(mimeFor('clip.m4a',''),'audio/mp4');
  assert.equal(mimeFor('clip.FLAC',''),'audio/flac');
  assert.equal(mimeFor('clip.aac','application/octet-stream'),'audio/aac');
});
test('mimeFor defaults to audio/mpeg for unknown names',()=>{
  assert.equal(mimeFor('mystery',''),'audio/mpeg');
});
test('playableBlob keeps a File whose type is already correct',()=>{
  const f=new File(['x'],'a.mp3',{type:'audio/mpeg'});
  assert.equal(playableBlob(f),f);
});
test('playableBlob gives an untyped File a usable audio type',async()=>{
  const f=new File(['x'],'a.m4a',{type:''});
  const b=playableBlob(f);
  assert.equal(b.type,'audio/mp4');
  assert.equal(await b.text(),'x');
});
