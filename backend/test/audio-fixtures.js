// Synthetic, non-repeating test audio. Repeating melodies produce false matches, which is a known limit (docs/60).
export const SR = 44100;

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Random decaying tones, 0.15-0.4 s each. Different seeds give unrelated audio. */
export function tones(seed, seconds) {
  const r = rng(seed);
  const out = new Float32Array(SR * seconds);
  let i = 0;
  while (i < out.length) {
    const len = Math.floor(SR * (0.15 + 0.25 * r()));
    const f = 200 + r() * 2000;
    const g = 1 + r() * 0.5;
    for (let k = 0; k < len && i < out.length; k++, i++) {
      const t = k / SR;
      out[i] = 0.4 * Math.sin(2 * Math.PI * f * t) * Math.exp(-3 * t) * g;
    }
  }
  return out;
}

export function noisy(x, seed, amount = 0.02) {
  const r = rng(seed);
  return x.map((v) => v + amount * (r() - 0.5));
}

/** 16-bit mono PCM WAV bytes. */
export function wavBytes(samples) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    data.writeInt16LE(Math.round(v * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SR, 24);
  header.writeUInt32LE(SR * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}
