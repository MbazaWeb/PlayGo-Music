import test from 'node:test';
import assert from 'node:assert/strict';
import {BANDS,PRESETS,PRESET_LIMIT,settings,preGain,resetGains,presetGains,matchPreset,cleanPresetName,customPresetsFrom,savePreset,renamePreset,deletePreset} from '../packages/player/audio-engine.mjs';

test('preamp is headroom-limited so boosts cannot exceed unity gain',()=>{
  assert.equal(preGain(BANDS.map(()=>0),6),1);
  assert.ok(preGain([12,0],0)<=1);
  assert.ok(preGain([12,0],6)<=1);
  assert.ok(preGain([0,0],-6)<.51);
});
test('preamp, bass, treble and balance are clamped with safe defaults',()=>{
  const s=settings({preamp:99,bass:-99,treble:'loud',balance:9});
  assert.equal(s.preamp,12);assert.equal(s.bass,-12);assert.equal(s.treble,0);assert.equal(s.balance,1);
  const d=settings({});
  assert.deepEqual([d.preamp,d.bass,d.treble,d.balance],[0,0,0,0]);
});
test('reset returns ten zero gains',()=>{assert.deepEqual(resetGains(),Array(10).fill(0))});
test('preset names reject built-ins, reserved word and empty or long names',()=>{
  assert.equal(cleanPresetName('  My   Mix '),'My Mix');
  assert.equal(cleanPresetName('Bass'),null);
  assert.equal(cleanPresetName('Custom'),null);
  assert.equal(cleanPresetName(''),null);
  assert.equal(cleanPresetName('x'.repeat(25)),null);
});
test('custom preset storage drops invalid entries and enforces the limit',()=>{
  const raw={Good:[1,2,3,4,5,6,7,8,9,10],Bass:Array(10).fill(0),Short:[1,2],Custom:Array(10).fill(0)};
  assert.deepEqual(Object.keys(customPresetsFrom(raw)),['Good']);
  const many={};for(let i=0;i<PRESET_LIMIT+5;i++)many['P'+i]=Array(10).fill(i%5);
  assert.equal(Object.keys(customPresetsFrom(many)).length,PRESET_LIMIT);
  assert.deepEqual(customPresetsFrom('nope'),{});
});
test('save preset stores rounded clamped gains without mutating its input',()=>{
  const before={};const gains=[1.4,20,-30,0,0,0,0,0,0,2.6];
  const next=savePreset(before,'Night',gains);
  assert.deepEqual(next.Night,[1,12,-12,0,0,0,0,0,0,3]);
  assert.deepEqual(before,{});
  assert.throws(()=>savePreset(before,'Rock',gains),/not a built-in/);
  assert.throws(()=>savePreset(before,'Night',[1,2]),/Invalid/);
});
test('save preset refuses to exceed the limit but allows overwriting',()=>{
  let store={};for(let i=0;i<PRESET_LIMIT;i++)store=savePreset(store,'P'+i,Array(10).fill(0));
  assert.throws(()=>savePreset(store,'Extra',Array(10).fill(0)),/limit/);
  assert.doesNotThrow(()=>savePreset(store,'P0',Array(10).fill(1)));
});
test('rename moves gains, rejects collisions and built-in or missing presets',()=>{
  const store={A:[1,...Array(9).fill(0)],B:Array(10).fill(2)};
  const next=renamePreset(store,'A','Alpha');
  assert.deepEqual(next.Alpha,store.A);assert.equal(Object.hasOwn(next,'A'),false);
  assert.throws(()=>renamePreset(store,'A','B'),/already exists/);
  assert.throws(()=>renamePreset(store,'Rock','Mine'),/Only custom/);
  assert.throws(()=>renamePreset(store,'Missing','Mine'),/Only custom/);
  assert.deepEqual(renamePreset(store,'A','A'),store);
});
test('delete removes a preset without mutating the store',()=>{
  const store={A:Array(10).fill(0),B:Array(10).fill(1)};
  assert.deepEqual(Object.keys(deletePreset(store,'A')),['B']);
  assert.equal(Object.keys(store).length,2);
});
test('preset lookup resolves built-in and custom names and matches gains',()=>{
  const custom={Mine:[1,2,3,4,5,6,7,8,9,10]};
  assert.deepEqual(presetGains('Bass'),[...PRESETS.Bass]);
  assert.deepEqual(presetGains('Mine',custom),custom.Mine);
  assert.equal(presetGains('Nope',custom),null);
  assert.equal(matchPreset([...PRESETS.Rock],custom),'Rock');
  assert.equal(matchPreset([1,2,3,4,5,6,7,8,9,10],custom),'Mine');
  assert.equal(matchPreset([9,9,9,9,9,9,9,9,9,9],custom),'Custom');
});
