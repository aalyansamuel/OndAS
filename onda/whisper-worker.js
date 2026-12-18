// whisper-worker.js — Transcribe canciones en el propio dispositivo con Whisper (transformers.js).
// El modelo se descarga la primera vez y queda guardado para usarlo sin conexión.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';

env.allowLocalModels = false;

const SR = 16000;
let asr = null;
let asrModel = '';

async function load(model, id) {
  if (asr && asrModel === model) return asr;
  if (asr) { try { await asr.dispose(); } catch { /* nada */ } asr = null; }
  const files = {};
  let sawTotal = false;
  asr = await pipeline('automatic-speech-recognition', model, {
    device: 'wasm',
    dtype: 'q8',
    progress_callback: (p) => {
      if (p.status === 'progress_total') {
        sawTotal = true;
        postMessage({ type: 'progress', id, phase: 'download', progress: p.progress, loaded: p.loaded, total: p.total });
      } else if (p.status === 'progress' && p.file && !sawTotal) {
        files[p.file] = { loaded: p.loaded || 0, total: p.total || 0 };
        let loaded = 0;
        let total = 0;
        for (const f of Object.values(files)) { loaded += f.loaded; total += f.total; }
        postMessage({ type: 'progress', id, phase: 'download', progress: total ? (loaded / total) * 100 : 0, loaded, total });
      }
    },
  });
  asrModel = model;
  return asr;
}

// Corta el audio en trozos de hasta 30 s, buscando el punto más silencioso
// entre los segundos 22 y 30 para no partir palabras.
function windows(audio) {
  const W = 30 * SR;
  const MIN = 22 * SR;
  const frame = Math.round(0.05 * SR);
  const out = [];
  let start = 0;
  while (start < audio.length) {
    let end = Math.min(audio.length, start + W);
    if (end < audio.length) {
      let best = end;
      let bestE = Infinity;
      for (let i = start + MIN; i + frame <= end; i += frame) {
        let e = 0;
        for (let j = i; j < i + frame; j++) e += audio[j] * audio[j];
        if (e < bestE) { bestE = e; best = i + (frame >> 1); }
      }
      end = best;
    }
    if (end - start > SR) out.push([start, end]);
    start = end;
  }
  return out;
}

function rms(a) {
  let s = 0;
  for (let i = 0; i < a.length; i += 4) s += a[i] * a[i];
  return Math.sqrt(s / Math.max(1, a.length / 4));
}

self.onmessage = async (e) => {
  const { type, id, audio, model, language } = e.data || {};
  if (type !== 'transcribe') return;
  try {
    postMessage({ type: 'progress', id, phase: 'load' });
    const run = await load(model, id);
    const parts = windows(audio);
    const segments = [];
    for (let k = 0; k < parts.length; k++) {
      postMessage({ type: 'progress', id, phase: 'transcribe', progress: (k / parts.length) * 100, part: k + 1, parts: parts.length });
      const [s, end] = parts[k];
      const chunk = audio.slice(s, end);
      if (rms(chunk) < 0.004) continue; // tramo casi en silencio
      const opts = { return_timestamps: true, task: 'transcribe' };
      if (language) opts.language = language;
      const res = await run(chunk, opts);
      const offset = s / SR;
      const chunks = res.chunks && res.chunks.length ? res.chunks : [{ timestamp: [0, (end - s) / SR], text: res.text }];
      for (const c of chunks) {
        const [a, b] = c.timestamp || [0, null];
        segments.push({ start: offset + (a || 0), end: b == null ? null : offset + b, text: c.text });
      }
    }
    postMessage({ type: 'progress', id, phase: 'transcribe', progress: 100 });
    postMessage({ type: 'result', id, segments });
  } catch (err) {
    postMessage({ type: 'error', id, message: String(err && err.message ? err.message : err) });
  }
};
