import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,compressorSettings,monoMatrix,measureLevels,normalisationGainDb,TARGET_LOUDNESS_DB,MEASURE_MAX_BYTES} from '../packages/player/audio-engine.mjs';

test('compressor amount zero is a bypass',()=>{
  const c=compressorSettings(0);assert.equal(c.ratio,1);assert.equal(c.threshold,0);
});
test('compressor amount scales threshold down and ratio up, clamped to 0..1',()=>{
  const mid=compressorSettings(.5),max=compressorSettings(9),neg=compressorSettings(-3);
  assert.ok(mid.threshold<0 && mid.threshold>-30);
  assert.equal(mid.ratio,4.5);
  assert.equal(max.ratio,8);assert.equal(max.threshold,-36);
  assert.equal(neg.ratio,1);
});
test('mono matrix sends each channel half to both outputs, stereo is identity',()=>{
  assert.deepEqual(monoMatrix(false),[1,0,0,1]);
  assert.deepEqual(monoMatrix(true),[.5,.5,.5,.5]);
});
test('levels measure RMS and peak in dBFS and report empty input as null',()=>{
  const half=new Float32Array(1000).fill(.5);
  const l=measureLevels([half,half]);
  assert.ok(Math.abs(l.rmsDb-(-6.02))<.05);
  assert.ok(Math.abs(l.peakDb-(-6.02))<.05);
  assert.equal(measureLevels([new Float32Array(0)]),null);
  assert.equal(measureLevels([new Float32Array(10)]).rmsDb,-120);
});
test('normalisation moves quiet material up but never above the peak ceiling',()=>{
  assert.equal(normalisationGainDb({rmsDb:-20,peakDb:-10}),4);
  assert.equal(normalisationGainDb({rmsDb:-30,peakDb:-30}),6);
  assert.equal(normalisationGainDb({rmsDb:-22,peakDb:-0.5}),-0.5);
  assert.equal(normalisationGainDb({rmsDb:-10,peakDb:-0.5}),-6);
  assert.equal(normalisationGainDb(null),0);
  assert.equal(TARGET_LOUDNESS_DB,-16);
  assert.ok(MEASURE_MAX_BYTES>0);
});
test('new processing preferences default off and are clamped',()=>{
  const d=settings({});
  assert.equal(d.compressor,0);assert.equal(d.mono,false);assert.equal(d.normalise,false);
  const s=settings({compressor:5,mono:'yes',normalise:true});
  assert.equal(s.compressor,1);assert.equal(s.mono,false);assert.equal(s.normalise,true);
});
