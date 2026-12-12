// Decodes any audio container to mono 44.1 kHz float PCM with ffmpeg. The input is passed on stdin;
// no shell is involved, and output is capped at ANALYSIS_SEC of audio.
import { spawn } from 'node:child_process';
import { TARGET_SR, ANALYSIS_SEC } from './fingerprint.js';

export class DecodeError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function decoderHelp(bin) {
  return `ffmpeg was not found (looked for "${bin}"). Install ffmpeg and put it on PATH, or set FFMPEG_BIN to its full path.`;
}

const MAX_OUT = TARGET_SR * ANALYSIS_SEC * 4 + 4096;

export function decodePcm(input, { bin = process.env.FFMPEG_BIN || 'ffmpeg', timeoutMs = 60_000 } = {}) {
  return new Promise((resolve, reject) => {
    const args = ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-t', String(ANALYSIS_SEC),
      '-f', 'f32le', '-acodec', 'pcm_f32le', '-ac', '1', '-ar', String(TARGET_SR), 'pipe:1'];
    let child;
    try {
      child = spawn(bin, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    } catch {
      return reject(new DecodeError('decoder_unavailable', decoderHelp(bin)));
    }
    const chunks = [];
    let size = 0;
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('error', () => {
      clearTimeout(timer);
      reject(new DecodeError('decoder_unavailable', decoderHelp(bin)));
    });
    child.stdout.on('data', (c) => {
      size += c.length;
      if (size > MAX_OUT) {
        child.kill('SIGKILL');
        return;
      }
      chunks.push(c);
    });
    child.stderr.on('data', (c) => { if (stderr.length < 2000) stderr += c; });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0 || size === 0) return reject(new DecodeError('undecodable', 'the file is not readable audio'));
      const buf = Buffer.concat(chunks);
      const aligned = new Float32Array(buf.length >> 2);
      for (let i = 0; i < aligned.length; i++) aligned[i] = buf.readFloatLE(i * 4);
      resolve(aligned);
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}
