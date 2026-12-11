import test from 'node:test';import assert from 'node:assert/strict';
import {normaliseTerm,rankLocal,pushRecent,normaliseRecent} from '../packages/player/search.mjs';

const T=[
  {id:'1',title:'Night Drive',artist:'Ben',album:'Dark',genre:'Rock'},
  {id:'2',title:'Drive',artist:'Ana',album:'Dawn',genre:'Pop'},
  {id:'3',title:'Morning Song',artist:'Ben',album:'Dark',genre:'Folk'},
  {id:'4',title:'Sunrise',artist:'Cara',album:'Dawn',genre:'Pop'},
];

test('normaliseTerm trims, collapses spaces and lowercases',()=>{
  assert.equal(normaliseTerm('  Night    DRIVE '),'night drive');
});
test('rankLocal puts exact title first, then prefix, then partial, then other fields',()=>{
  const r=rankLocal(T,'drive');
  assert.deepEqual(r.songs.map(t=>t.id),['2','1']);
  assert.equal(r.top.id,'2');
});
test('rankLocal finds songs by artist, album or genre',()=>{
  assert.deepEqual(rankLocal(T,'ben').songs.map(t=>t.id),['3','1']);
  assert.deepEqual(rankLocal(T,'folk').songs.map(t=>t.id),['3']);
});
test('rankLocal groups matching artists and albums with counts',()=>{
  const r=rankLocal(T,'ben');
  assert.deepEqual(r.artists,[{name:'Ben',count:2}]);
  assert.deepEqual(rankLocal(T,'dawn').albums,[{name:'Dawn',count:2}]);
});
test('rankLocal returns nothing for an empty or unmatched term',()=>{
  assert.equal(rankLocal(T,'   ').top,null);
  const r=rankLocal(T,'zzz');
  assert.deepEqual([r.songs.length,r.artists.length,r.albums.length],[0,0,0]);
});
test('rankLocal honours the song limit',()=>{
  assert.equal(rankLocal(T,'o',{songLimit:2}).songs.length,2);
});
test('pushRecent puts the newest term first and removes case-insensitive repeats',()=>{
  assert.deepEqual(pushRecent(['Ben','Ana'],'  ben  '),['ben','Ana']);
  assert.deepEqual(pushRecent([],'a'),[]);
});
test('pushRecent keeps at most eight terms',()=>{
  const list=['a1','a2','a3','a4','a5','a6','a7','a8'];
  assert.equal(pushRecent(list,'new term').length,8);
  assert.equal(pushRecent(list,'new term')[0],'new term');
});
test('normaliseRecent drops non-strings and blanks',()=>{
  assert.deepEqual(normaliseRecent(['ok',3,'  ','fine']),['ok','fine']);
  assert.deepEqual(normaliseRecent('bad'),[]);
});
