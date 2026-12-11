import test from 'node:test';import assert from 'node:assert/strict';
import {filterTracks,recentlyAdded,mostPlayed,shuffled,normalisePrefs,DEFAULT_PREFS} from '../packages/player/library-view.mjs';

const T=[
  {id:'a',title:'Sunrise',artist:'Ana',album:'Dawn',genre:'Pop',addedAt:100},
  {id:'b',title:'Night Drive',artist:'Ben',album:'Dark',genre:'Rock',addedAt:300},
  {id:'c',title:'Morning Song',artist:'Cara',album:'Dawn',genre:'Folk',addedAt:200},
];

test('filterTracks matches title, artist, album and genre without case sensitivity',()=>{
  assert.deepEqual(filterTracks(T,'').map(t=>t.id),['a','b','c']);
  assert.deepEqual(filterTracks(T,'  DAWN ').map(t=>t.id),['a','c']);
  assert.deepEqual(filterTracks(T,'rock').map(t=>t.id),['b']);
  assert.deepEqual(filterTracks(T,'cara').map(t=>t.id),['c']);
  assert.deepEqual(filterTracks(T,'nothing here'),[]);
});
test('filterTracks copes with missing fields',()=>{
  assert.deepEqual(filterTracks([{id:'x',title:'Only title'}],'only').map(t=>t.id),['x']);
});
test('recentlyAdded sorts newest first and puts untimed tracks last',()=>{
  assert.deepEqual(recentlyAdded(T).map(t=>t.id),['b','c','a']);
  assert.deepEqual(recentlyAdded([{id:'u'},...T]).map(t=>t.id),['b','c','a','u']);
  assert.equal(recentlyAdded(T,2).length,2);
});
test('mostPlayed keeps only played tracks, highest count first',()=>{
  const plays={a:2,b:0,c:5};
  assert.deepEqual(mostPlayed(T,t=>plays[t.id]).map(t=>t.id),['c','a']);
  assert.deepEqual(mostPlayed(T,()=>0),[]);
});
test('shuffled returns every item once and does not change the input',()=>{
  const input=[1,2,3,4,5];
  const out=shuffled(input,()=>0.5);
  assert.deepEqual([...out].sort(),[1,2,3,4,5]);
  assert.deepEqual(input,[1,2,3,4,5]);
});
test('normalisePrefs keeps valid values and falls back for the rest',()=>{
  assert.deepEqual(normalisePrefs({view:'albums',sort:'year',layout:'grid'}),{view:'all',sort:'year',layout:'grid'});
  assert.deepEqual(normalisePrefs({view:'album',sort:'bogus',layout:'tiles'}),{view:'album',sort:'title',layout:'list'});
  assert.deepEqual(normalisePrefs(null),DEFAULT_PREFS);
  assert.deepEqual(normalisePrefs({view:'recent'}),{view:'recent',sort:'title',layout:'list'});
});
