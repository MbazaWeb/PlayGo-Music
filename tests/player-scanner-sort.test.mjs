import test from 'node:test';
import assert from 'node:assert/strict';
import {sortTracks,parseYear} from '../packages/player/sort.mjs';
import {audioCandidates,tagCandidates,MAX_SCAN_FILE_BYTES} from '../packages/player/scanner.mjs';

const tracks=[
  {id:'1',title:'Zeta',artist:'Bravo',genre:'Pop',year:'2019'},
  {id:'2',title:'alpha',artist:'Charlie',genre:'Afrobeats',year:'2004-05-01'},
  {id:'3',title:'Mid 10',artist:'Alpha',genre:'Unknown genre',year:''},
  {id:'4',title:'Mid 2',artist:'Unknown artist',genre:'Pop',year:'2021'},
];
const ids=list=>list.map(t=>t.id).join(',');

test('sorts by song title case-insensitively with numeric order',()=>{
  assert.equal(ids(sortTracks(tracks,'title')),'2,4,3,1');
});
test('sorts by artist, ignoring unknown artists last',()=>{
  assert.equal(ids(sortTracks(tracks,'artist')),'3,1,2,4');
});
test('sorts by genre, unknown genres last',()=>{
  assert.equal(ids(sortTracks(tracks,'genre')),'2,4,1,3');
});
test('sorts by release year as numbers, missing years last',()=>{
  assert.equal(ids(sortTracks(tracks,'year')),'2,1,4,3');
});
test('sort does not mutate the input and rejects unknown keys',()=>{
  const before=ids(tracks);sortTracks(tracks,'genre');assert.equal(ids(tracks),before);
  assert.throws(()=>sortTracks(tracks,'bpm'));
});
test('parseYear reads the first four digits and returns null when absent',()=>{
  assert.equal(parseYear('2019-06-01'),2019);assert.equal(parseYear(''),null);assert.equal(parseYear(undefined),null);
});

test('audio candidates keep only audio names with content',()=>{
  const files=[{name:'a.mp3',size:10},{name:'notes.txt',size:10},{name:'b.FLAC',size:5},{name:'empty.wav',size:0},{name:'c.jpg',size:9,webkitRelativePath:'Music/c.jpg'}];
  assert.deepEqual(audioCandidates(files).map(c=>c.path),['a.mp3','b.FLAC']);
  assert.equal(audioCandidates([{name:'x.wav',size:1,webkitRelativePath:'Album/x.wav'}])[0].path,'Album/x.wav');
});

test('tagging keeps file tags and flags oversized files',async()=>{
  const small={name:'s.mp3',size:100},big={name:'b.mp3',size:MAX_SCAN_FILE_BYTES+1};
  const reader=async f=>({title:f.name,artist:'Unknown artist',album:'Unknown album',genre:'Unknown genre',year:f===small?'2020':undefined});
  const out=await tagCandidates([{file:small,path:'s.mp3'},{file:big,path:'b.mp3'}],reader);
  assert.equal(out[0].year,'2020');assert.equal(out[0].tooLarge,false);
  assert.equal(out[1].year,'');assert.equal(out[1].tooLarge,true);
});
