import test from 'node:test';import assert from 'node:assert/strict';import {parseId3,groupTracks,recentTrack,parseLrc,lyricIndex} from '../packages/player/metadata.mjs';
function frame(id,text){const data=Buffer.concat([Buffer.from([3]),Buffer.from(text)]),h=Buffer.alloc(10);h.write(id);h.writeUInt32BE(data.length,4);return Buffer.concat([h,data])}
test('reads ID3v2.3 title artist album',()=>{const body=Buffer.concat([frame('TIT2','Song'),frame('TPE1','Artist'),frame('TALB','Album')]);const head=Buffer.from([73,68,51,3,0,0,0,0,0,body.length]);assert.deepEqual(parseId3(Buffer.concat([head,body])),{title:'Song',artist:'Artist',album:'Album'})});
test('malformed tags fail safely',()=>assert.deepEqual(parseId3(new Uint8Array([73,68,51])),{}));
test('groups and recent history',()=>{assert.equal(groupTracks([{artist:'A'},{artist:'A'}],'artist')[0][1].length,2);assert.deepEqual(recentTrack(['b','a'],'a'),['a','b'])});
test('LRC timestamps and repeated timestamps',()=>{const l=parseLrc('[00:02.50][00:04.00]Hello\n[00:01]First');assert.equal(l.length,3);assert.equal(l[1].time,2.5);assert.equal(lyricIndex(l,3),1);assert.equal(lyricIndex(l,0),-1)});

test('LRC offsets and blank cues use exact millisecond boundaries',()=>{
  const lines=parseLrc('[00:01.250]First\n[00:03.000]\n[offset:+250]\n[00:04.750]Last');
  assert.deepEqual(lines,[{time:1,text:'First'},{time:2.75,text:''},{time:4.5,text:'Last'}]);
  assert.equal(lyricIndex(lines,.999),-1);
  assert.equal(lyricIndex(lines,1),0);
  assert.equal(lyricIndex(lines,2.749),0);
  assert.equal(lyricIndex(lines,2.75),1);
  assert.equal(lyricIndex(lines,4.5),2);
});
