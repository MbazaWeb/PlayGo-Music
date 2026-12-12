import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fingerprintPcm, bestMatch, MIN_VOTES } from '../src/audio/fingerprint.js';
import { SR, tones, noisy } from './audio-fixtures.js';

const refs = { R1: tones(11, 30), R2: tones(22, 30), R3: tones(33, 30) };
const rows = Object.entries(refs).flatMap(([refId, s]) => {
  const fp = fingerprintPcm(s);
  return Array.from(fp.hashes, (hash, i) => ({ refId, hash, t: fp.times[i] }));
});

test('a noisy full-length copy matches its own reference', () => {
  const m = bestMatch(fingerprintPcm(noisy(refs.R1, 5)), rows);
  assert.equal(m?.refId, 'R1');
  assert.ok(m.votes >= MIN_VOTES);
});

test('a 10-second clip from inside a reference matches that reference', () => {
  const m = bestMatch(fingerprintPcm(refs.R2.subarray(SR * 5, SR * 15)), rows);
  assert.equal(m?.refId, 'R2');
});

test('unrelated audio does not match any reference', () => {
  assert.equal(bestMatch(fingerprintPcm(tones(99, 20)), rows), null);
  assert.equal(bestMatch(fingerprintPcm(tones(77, 30)), rows), null);
});

test('fingerprints are deterministic', () => {
  const a = fingerprintPcm(refs.R3);
  const b = fingerprintPcm(refs.R3);
  assert.deepEqual(Array.from(a.hashes), Array.from(b.hashes));
});

test('audio shorter than the analysis window is rejected as too short to match', () => {
  const fp = fingerprintPcm(new Float32Array(SR / 10));
  assert.equal(fp.hashes.length, 0);
  assert.equal(bestMatch(fp, rows), null);
});
