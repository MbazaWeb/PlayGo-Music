// Spectral-peak fingerprint and offset-voting match. Port of apps/aura/js/audio.js (same constants and
// algorithm) for Node, working on mono Float32 PCM at 44.1 kHz. Pure functions: no I/O.
export const TARGET_SR = 44100;
export const MIN_VOTES = 12;       // aligned hash hits needed for a match
export const ANALYSIS_SEC = 30;    // seconds analysed per track

const N = 2048;                    // FFT size
const HOP = 1024;
const HALF = N / 2;
const BIN_HZ = TARGET_SR / N;
const WIN = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
const PEAK_LO = Math.floor(200 / BIN_HZ);    // 200 Hz
const PEAK_HI = Math.floor(5000 / BIN_HZ);   // 5 kHz
const FAN = 5;
const MAX_DT = 48;

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let j = 0; j < half; j++) {
        const a = i + j;
        const b = a + half;
        const vr = re[b] * cr - im[b] * ci;
        const vi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - vr;
        im[b] = im[a] - vi;
        re[a] += vr;
        im[a] += vi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

function spectrogram(samples) {
  const frames = [];
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  for (let s = 0; s + N <= samples.length; s += HOP) {
    for (let i = 0; i < N; i++) {
      re[i] = samples[s + i] * WIN[i];
      im[i] = 0;
    }
    fft(re, im);
    const mag = new Float32Array(HALF);
    for (let k = 0; k < HALF; k++) mag[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]) / N;
    frames.push(mag);
  }
  return frames;
}

/** Hashes of spectral-peak pairs, with the anchor frame index for each hash. */
export function fingerprintFrames(frames) {
  const empty = { hashes: new Uint32Array(0), times: new Uint32Array(0) };
  if (frames.length < 8) return empty;

  let gMax = 0;
  for (const m of frames) for (let k = PEAK_LO; k < PEAK_HI; k++) if (m[k] > gMax) gMax = m[k];
  const floor = gMax * 0.02;

  const peaks = [];
  for (let t = 0; t < frames.length; t++) {
    const m = frames[t];
    const cand = [];
    for (let k = PEAK_LO; k < PEAK_HI; k++) {
      const v = m[k];
      if (v < floor) continue;
      let isMax = true;
      for (let dt = -2; dt <= 2 && isMax; dt++) {
        const f = frames[t + dt];
        if (!f) continue;
        for (let dk = -6; dk <= 6; dk++) {
          if (dt === 0 && dk === 0) continue;
          const kk = k + dk;
          if (kk < 0 || kk >= HALF) continue;
          if (f[kk] >= v) {
            isMax = false;
            break;
          }
        }
      }
      if (isMax) cand.push({ t, k, v });
    }
    cand.sort((a, b) => b.v - a.v);
    for (const p of cand.slice(0, 5)) peaks.push(p);
  }

  const hashes = [];
  const times = [];
  for (let i = 0; i < peaks.length; i++) {
    const a = peaks[i];
    let n = 0;
    for (let j = i + 1; j < peaks.length && n < FAN; j++) {
      const b = peaks[j];
      const dt = b.t - a.t;
      if (dt > MAX_DT) break;
      if (dt < 2) continue;
      hashes.push((((a.k & 1023) << 20) | ((b.k & 1023) << 10) | dt) >>> 0);
      times.push(a.t);
      n++;
    }
  }
  return { hashes: Uint32Array.from(hashes), times: Uint32Array.from(times) };
}

/** Fingerprint of up to ANALYSIS_SEC seconds of mono PCM. */
export function fingerprintPcm(samples) {
  const len = Math.min(samples.length, Math.floor(TARGET_SR * ANALYSIS_SEC));
  return fingerprintFrames(spectrogram(samples.subarray(0, len)));
}

/**
 * Votes query hashes against reference rows. rows: [{ refId, hash, t }] for the hashes that occur in the query.
 * Returns the best { refId, votes } at or above MIN_VOTES, or null.
 */
export function bestMatch(query, rows) {
  if (!query?.hashes?.length || !rows.length) return null;
  const qTimes = new Map();
  for (let i = 0; i < query.hashes.length; i++) {
    const h = query.hashes[i];
    const arr = qTimes.get(h);
    if (arr) arr.push(query.times[i]);
    else qTimes.set(h, [query.times[i]]);
  }
  const perRef = new Map();
  for (const r of rows) {
    const qs = qTimes.get(Number(r.hash));
    if (!qs) continue;
    let votes = perRef.get(r.refId);
    if (!votes) perRef.set(r.refId, (votes = new Map()));
    for (const q of qs) {
      const off = r.t - q;
      votes.set(off, (votes.get(off) || 0) + 1);
    }
  }
  let best = null;
  for (const [refId, votes] of perRef) {
    let top = 0;
    for (const c of votes.values()) if (c > top) top = c;
    if (top >= MIN_VOTES && (!best || top > best.votes)) best = { refId, votes: top };
  }
  return best;
}
