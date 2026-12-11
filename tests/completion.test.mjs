import test from 'node:test';
import assert from 'node:assert/strict';
import {completionDecision,durationMismatch} from '../packages/player/completion.mjs';
test('full track truncated to two seconds must recover',()=>assert.equal(completionDecision({ended:true,currentTime:2,duration:2,expectedDuration:240}),'recover'));
test('normal end advances',()=>assert.equal(completionDecision({ended:true,currentTime:239.9,duration:240,expectedDuration:240}),'advance'));
test('genuine short track can finish',()=>assert.equal(completionDecision({ended:true,currentTime:2,duration:2,expectedDuration:2}),'advance'));
test('stale ended event ignored',()=>assert.equal(completionDecision({ended:true,currentTime:2,duration:2,ready:false}),'ignore'));
test('premature end without duration mismatch recovers',()=>assert.equal(completionDecision({ended:true,currentTime:2,duration:240}),'recover'));
test('small duration differences tolerated',()=>assert.equal(durationMismatch(240,239),false));
