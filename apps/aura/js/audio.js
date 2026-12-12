// Audio analysis for Aura Sound Glass.
//  - ID3 tag reading (MP3) and filename parsing
//  - decoding + resampling to one rate, so fingerprints from different files line up
//  - a heuristic "AI-music" triage score (metadata keywords + spectral texture)
//  - a Shazam-style constellation fingerprint and matcher for the on-device library

export const TARGET_SR = 44100;
export const AI_THRESHOLD = 0.35;
export const AI_KEYWORDS = [
  'suno', 'udio', 'musicgen', 'stable audio', 'riffusion', 'soundraw',
  'ai generated', 'ai-generated', 'made with ai', 'elevenlabs',
];

const N = 2048;                 // FFT size
const HOP = 1024;               // hop size
const HALF = N / 2;
const BIN_HZ = TARGET_SR / N;
const WIN = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
const PEAK_LO = Math.floor(200 / BIN_HZ);   // fingerprint band: 200 Hz – 5 kHz
const PEAK_HI = Math.floor(5000 / BIN_HZ);
const FAN = 5;                  // target peaks per anchor
const MAX_DT = 48;              // target zone: ~1.1 s ahead
const MIN_VOTES = 12;           // aligned hash hits needed for a match
const ANALYSIS_SEC = 30;        // seconds analysed per track

// ---------- tags & filenames ----------

const syncsafe = (v, o) =>
  (v.getUint8(o) << 21) | (v.getUint8(o + 1) << 14) | (v.getUint8(o + 2) << 7) | v.getUint8(o + 3);

const ascii = (v, o, n) => {
  let s = '';
  for (let i = 0; i < n; i++) s += String.fromCharCode(v.getUint8(o + i));
  return s;
};

function tagText(v, start, size) {
  const enc = v.getUint8(start);
  const bytes = new Uint8Array(v.buffer, v.byteOffset + start + 1, size - 1);
  const label = enc === 0 ? 'iso-8859-1' : enc === 3 ? 'utf-8' : 'utf-16';
  return new TextDecoder(label).decode(bytes).replace(/\0/g, '').trim();
}

/** Reads TIT2 (title), TPE1 (artist), TALB (album) and COMM (comments) from an MP3's ID3v2 header. */
export async function readID3(file) {
  const out = {};
  try {
    const v = new DataView(await file.slice(0, 1 << 20).arrayBuffer());
    if (v.byteLength < 10 || ascii(v, 0, 3) !== 'ID3') return out;
    const ver = v.getUint8(3);
    const end = Math.min(v.byteLength, 10 + syncsafe(v, 6));
    let pos = 10;
    while (ver >= 3 && pos + 10 <= end) {
      const id = ascii(v, pos, 4);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const size = ver === 4 ? syncsafe(v, pos + 4) : v.getUint32(pos + 4);
      const start = pos + 10;
      if (size < 2 || start + size > end) break;
      if (/^(TIT2|TPE1|TALB|COMM)$/.test(id)) out[id] = tagText(v, start, size);
      pos = start + size;
    }
  } catch {
    /* unreadable tags are fine: fall back to the filename */
  }
  return out;
}

export function parseFilename(name) {
  const base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const parts = base.split(/\s+-\s+/);
  if (parts.length >= 2) return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
  return { artist: '', title: base };
}

export function getDuration(blob) {
  return new Promise((resolve, reject) => {
    const a = new Audio();
    const url = URL.createObjectURL(blob);
    a.preload = 'metadata';
    a.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(isFinite(a.duration) ? a.duration : 0);
    };
    a.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('metadata'));
    };
    a.src = url;
  });
}

// ---------- decoding ----------

/** Decodes any browser-supported audio blob into mono 44.1 kHz so every fingerprint uses the same grid. */
export async function decodeToBuffer(blob) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  let decoded;
  try {
    decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    ctx.close().catch(() => {});
  }
  if (decoded.sampleRate === TARGET_SR && decoded.numberOfChannels === 1) return decoded;
  const length = Math.ceil(decoded.duration * TARGET_SR);
  if (!length) throw new Error('empty audio');
  const off = new OfflineAudioContext(1, length, TARGET_SR);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  return off.startRendering();
}

// ---------- signal helpers ----------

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

function mixdown(buf, seconds) {
  const len = Math.min(buf.length, Math.floor(buf.sampleRate * seconds));
  const out = new Float32Array(len);
  const chs = buf.numberOfChannels;
  for (let c = 0; c < chs; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) out[i] += d[i] / chs;
  }
  return out;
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

const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const std = (a) => {
  const m = mean(a);
  return Math.sqrt(mean(a.map((x) => (x - m) ** 2)));
};
const energy = (m) => {
  let e = 0;
  for (let k = 1; k < HALF; k++) e += m[k] * m[k];
  return e;
};
function flatness(m) {
  let logSum = 0;
  let sum = 0;
  for (let k = 1; k < HALF; k++) {
    logSum += Math.log(m[k] + 1e-9);
    sum += m[k];
  }
  const n = HALF - 1;
  return Math.exp(logSum / n) / (sum / n + 1e-12);
}
function bandDb(frames, lo, hi) {
  const k0 = Math.floor(lo / BIN_HZ);
  const k1 = Math.min(HALF - 1, Math.floor(hi / BIN_HZ));
  let acc = 0;
  for (const m of frames) {
    let e = 0;
    for (let k = k0; k <= k1; k++) e += m[k] * m[k];
    acc += 10 * Math.log10(e + 1e-12);
  }
  return acc / frames.length;
}

// ---------- AI triage (heuristic, not proof) ----------

function heuristicAI(frames, meta) {
  const signals = [];
  let score = 0;

  const text = (meta.text || '').toLowerCase();
  const kw = AI_KEYWORDS.find((k) => text.includes(k));
  if (kw) {
    score += 0.6;
    signals.push(`Metadata or file name mentions "${kw}"`);
  }

  // Lossy encoders often cut everything above ~16 kHz; the drop is measured against the 18–20 kHz band.
  const drop = bandDb(frames, 12000, 15000) - bandDb(frames, 18000, 20000);
  if (drop > 50) {
    score += 0.15;
    signals.push(`Sharp high-frequency cutoff (${drop.toFixed(0)} dB), common with heavy lossy compression`);
  }

  // Thresholds below were picked by hand and are not validated against a labelled dataset.
  const flats = frames.map(flatness);
  if (std(flats) < 0.03) {
    score += 0.1;
    signals.push('Unusually steady spectral texture over time');
  }

  const levels = frames.map((m) => 10 * Math.log10(energy(m) + 1e-12));
  if (std(levels) < 1.5) {
    score += 0.1;
    signals.push('Unusually even loudness over time');
  }

  score = Math.min(1, score);
  const label =
    score >= 0.6 ? 'Likely AI-generated' : score >= AI_THRESHOLD ? 'Possibly AI-generated' : 'No AI signals';
  return { score: +score.toFixed(2), label, signals };
}

function summarize(frames, samples) {
  let cSum = 0;
  let cN = 0;
  for (const m of frames) {
    let num = 0;
    let den = 0;
    for (let k = 1; k < HALF; k++) {
      num += k * BIN_HZ * m[k];
      den += m[k];
    }
    if (den > 0) {
      cSum += num / den;
      cN++;
    }
  }
  let sq = 0;
  for (let i = 0; i < samples.length; i++) sq += samples[i] * samples[i];
  return { centroid: cN ? cSum / cN : 0, rms: Math.sqrt(sq / Math.max(1, samples.length)) };
}

// ---------- Shazam-style fingerprint ----------

function fingerprint(frames) {
  const empty = { hashes: new Uint32Array(0), times: new Uint32Array(0) };
  if (frames.length < 8) return empty;

  let gMax = 0;
  for (const m of frames) for (let k = PEAK_LO; k < PEAK_HI; k++) if (m[k] > gMax) gMax = m[k];
  const floor = gMax * 0.02;

  // 1) spectral peaks: local maxima in time and frequency, top few per frame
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

  // 2) anchor → target pairs hashed as (f1, f2, dt); the anchor time is stored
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

/** Fingerprint of a decoded buffer (first 30 s). */
export function computeFingerprint(buf) {
  return fingerprint(spectrogram(mixdown(buf, ANALYSIS_SEC)));
}

/** Full analysis for one track: AI triage, features for Flow, and the fingerprint. */
export function analyzeBuffer(buf, meta = {}) {
  const samples = mixdown(buf, ANALYSIS_SEC);
  const frames = spectrogram(samples);
  if (frames.length < 8) {
    return {
      ai: { score: 0, label: 'Too short to analyse', signals: [] },
      features: null,
      fp: { hashes: new Uint32Array(0), times: new Uint32Array(0) },
    };
  }
  return { ai: heuristicAI(frames, meta), features: summarize(frames, samples), fp: fingerprint(frames) };
}

/**
 * Votes on time offsets between query hashes and each library track.
 * library: [{ id, hashes, times }]. Returns the best { id, votes } or null.
 */
export function matchFingerprint(query, library) {
  if (!query?.hashes?.length) return null;
  const qMap = new Map();
  for (let i = 0; i < query.hashes.length; i++) {
    const h = query.hashes[i];
    const arr = qMap.get(h);
    if (arr) arr.push(query.times[i]);
    else qMap.set(h, [query.times[i]]);
  }
  let best = null;
  for (const item of library) {
    if (!item.hashes) continue;
    const votes = new Map();
    let top = 0;
    for (let i = 0; i < item.hashes.length; i++) {
      const qs = qMap.get(item.hashes[i]);
      if (!qs) continue;
      const t = item.times[i];
      for (const q of qs) {
        const off = t - q;
        const c = (votes.get(off) || 0) + 1;
        votes.set(off, c);
        if (c > top) top = c;
      }
    }
    if (top >= MIN_VOTES && (!best || top > best.votes)) best = { id: item.id, votes: top };
  }
  return best;
}
