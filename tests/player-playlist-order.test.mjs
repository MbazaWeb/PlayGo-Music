import test from 'node:test';
import assert from 'node:assert/strict';
import {movePlaylistTrack} from '../packages/player/library.mjs';
const base={favorites:[],playlists:[{id:'p',name:'Mix',trackIds:['a','b','c']},{id:'q',name:'Other',trackIds:['x','y']}]};
test('moves a track up and down within one playlist',()=>{
  const up=movePlaylistTrack(base,'p',2,0);
  assert.deepEqual(up.playlists[0].trackIds,['c','a','b']);
  const down=movePlaylistTrack(base,'p',0,2);
  assert.deepEqual(down.playlists[0].trackIds,['b','c','a']);
});
test('leaves other playlists untouched',()=>{
  const next=movePlaylistTrack(base,'p',0,1);
  assert.deepEqual(next.playlists[1],base.playlists[1]);
});
test('does not mutate input and ignores invalid or no-op moves',()=>{
  const before=JSON.stringify(base);
  assert.deepEqual(movePlaylistTrack(base,'p',1,1),base);
  assert.equal(movePlaylistTrack(base,'p',-1,0).playlists[0].trackIds.join(),'a,b,c');
  assert.equal(movePlaylistTrack(base,'p',0,3).playlists[0].trackIds.join(),'a,b,c');
  assert.equal(movePlaylistTrack(base,'p',0.5,1).playlists[0].trackIds.join(),'a,b,c');
  assert.equal(movePlaylistTrack(base,'missing',0,1).playlists[0].trackIds.join(),'a,b,c');
  assert.equal(JSON.stringify(base),before);
});
