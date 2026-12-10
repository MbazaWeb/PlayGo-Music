import test from 'node:test';import assert from 'node:assert/strict';import {BANDS,PRESETS,settings,headroom,sleepDeadline} from '../packages/player/audio-engine.mjs';
test('ten frequency bands and valid presets',()=>{assert.equal(BANDS.length,10);for(const p of Object.values(PRESETS))assert.equal(p.length,10)});
test('preferences clamp invalid values',()=>{const s=settings({gains:[99,-99,NaN],speed:99,mode:'bad'});assert.deepEqual(s.gains.slice(0,3),[12,-12,0]);assert.equal(s.speed,2);assert.equal(s.mode,'bars');assert.equal(s.enabled,false)});
test('positive boost reduces preamp',()=>{assert.equal(headroom([0,-5]),1);assert.ok(headroom([6])<.51)});
test('sleep deadline validation',()=>{assert.equal(sleepDeadline(15,1000),901000);assert.equal(sleepDeadline(0),null);assert.equal(sleepDeadline(181),null)});
