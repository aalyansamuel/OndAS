// whisper-worker.js — Escucha canciones en el propio dispositivo con Whisper (transformers.js).
// El modelo se descarga la primera vez y queda guardado para usarlo sin conexión.
import { AutoProcessor, AutoTokenizer, WhisperForConditionalGeneration, LogitsProcessor, LogitsProcessorList, Tensor, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';

env.allowLocalModels = false;
// El motor ligero, solo para el procesador: ocupa la mitad y en el iPhone gasta menos memoria.
const ort = env.backends.onnx;
if (ort?.wasm && ort.versions?.web) {
  const base = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ort.versions.web}/dist/ort-wasm-simd-threaded`;
  ort.wasm.wasmPaths = { mjs: `${base}.mjs`, wasm: `${base}.wasm` };
}

const SR = 16000;
const SPAN = 30 * SR;
let ai = null;      // { model, processor, tokenizer, cfg… }
let aiName = '';

async function load(name, id) {
  if (ai && aiName === name) return ai;
  if (ai) { try { await ai.model.dispose(); } catch { /* nada */ } ai = null; aiName = ''; }
  const files = {};
  let shown = -1;
  const progress_callback = (p) => {
    if (p.status !== 'progress' || !p.file || !/\.onnx/.test(p.file)) return;
    files[p.file] = { loaded: p.loaded || 0, total: p.total || 0 };
    let loaded = 0;
    let total = 0;
    for (const f of Object.values(files)) { loaded += f.loaded; total += f.total; }
    const pct = total ? Math.floor((loaded / total) * 100) : 0;
    if (pct !== shown) { shown = pct; postMessage({ type: 'progress', id, phase: 'download', progress: pct, loaded, total }); }
  };
  const [processor, tokenizer] = await Promise.all([AutoProcessor.from_pretrained(name), AutoTokenizer.from_pretrained(name)]);
  const model = await WhisperForConditionalGeneration.from_pretrained(name, { device: 'wasm', dtype: 'q8', progress_callback });
  model.forward_params = [...model.forward_params, 'encoder_outputs']; // para escuchar cada tramo una sola vez aunque se repita la transcripción
  const g = model.generation_config;
  const langs = Object.entries(g.lang_to_id).map(([k, v]) => [k.slice(2, -2), v]);
  ai = {
    model, processor, tokenizer, langs,
    sot: g.decoder_start_token_id,
    eot: Array.isArray(g.eos_token_id) ? g.eos_token_id[0] : g.eos_token_id,
    task: g.task_to_id.transcribe,
    noTimes: g.no_timestamps_token_id,
    t0: g.no_timestamps_token_id + 1,
    silence: g.no_timestamps_token_id - 1, // <|nospeech|>
    langId: g.lang_to_id,
  };
  aiName = name;
  return ai;
}

// Corta la canción en tramos de hasta 30 s por el punto más silencioso entre los segundos 22 y 30, para no partir palabras.
function windows(audio) {
  const MIN = 22 * SR;
  const frame = Math.round(0.05 * SR);
  const out = [];
  let start = 0;
  while (start < audio.length) {
    let end = Math.min(audio.length, start + SPAN);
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

const softmaxTop = (x) => {
  let m = -Infinity;
  for (let i = 0; i < x.length; i++) if (x[i] > m) m = x[i];
  let s = 0;
  for (let i = 0; i < x.length; i++) s += Math.exp(x[i] - m);
  return { m, z: Math.log(s) };       // log p(i) = x[i] - m - z
};

// ¿Acaba en un bucle? El mismo grupo de 1 a 16 fichas, repetido varias veces seguidas.
function looping(t) {
  const n = t.length;
  for (let g = 1; g <= 16; g++) {
    const times = g === 1 ? 7 : g === 2 ? 5 : g === 3 ? 4 : 3;
    if (n < g * (times + 1)) break;
    let same = true;
    for (let i = 0; same && i < g * times; i++) if (t[n - 1 - i] !== t[n - 1 - i - g]) same = false;
    if (same) return true;
  }
  return false;
}

// Elige cada ficha: reglas de los tiempos, sin bucles y midiendo lo segura que está la IA.
class Picker extends LogitsProcessor {
  constructor(a, start, { temperature = 0, noRepeat = 0 } = {}) {
    super();
    Object.assign(this, { a, start, temperature, noRepeat, sum: 0, n: 0, loop: false, text: [] });
    this.seed = 7;
  }

  random() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }

  _call(ids, logits) {
    const { eot, t0, noTimes } = this.a;
    const x = logits[0].data;
    const seq = ids[0].slice(this.start).map(Number);
    const no = (from, to) => x.fill(-Infinity, from, to);
    x[noTimes] = -Infinity;
    no(eot + 1, t0);
    if (!seq.length) { no(0, t0); no(t0 + 51, x.length); } else {
      const last = seq[seq.length - 1] >= t0;
      const prev = seq.length < 2 || seq[seq.length - 2] >= t0;
      if (last && prev) no(t0, x.length); else if (last) no(0, eot);
      let latest = -1;
      for (let i = seq.length - 1; i >= 0 && latest < 0; i--) if (seq[i] >= t0) latest = seq[i];
      if (latest >= 0) no(t0, latest + (last && !prev ? 0 : 1));
      // Si en conjunto es más probable un tiempo que cualquier palabra, toca tiempo.
      const { m, z } = softmaxTop(x);
      let p = 0;
      for (let i = t0; i < x.length; i++) p += Math.exp(x[i] - m - z);
      let top = -Infinity;
      for (let i = 0; i < t0; i++) if (x[i] > top) top = x[i];
      if (Math.log(p + 1e-30) > top - m - z) no(0, t0);
    }
    if (this.noRepeat && seq.length >= this.noRepeat) {
      const k = this.noRepeat - 1;
      const tail = seq.slice(-k).join();
      for (let i = 0; i + k < seq.length; i++) if (seq[i + k] < eot && seq.slice(i, i + k).join() === tail) x[seq[i + k]] = -Infinity;
    }
    const { m, z } = softmaxTop(x);
    let pick = 0;
    if (this.temperature > 0) {
      const y = Float32Array.from(x, (v) => v / this.temperature);
      const s = softmaxTop(y);
      let r = this.random();
      for (pick = 0; pick < y.length - 1; pick++) { r -= Math.exp(y[pick] - s.m - s.z); if (r <= 0) break; }
    } else {
      for (let i = 1; i < x.length; i++) if (x[i] > x[pick]) pick = i;
    }
    this.sum += x[pick] - m - z;
    this.n++;
    if (pick < eot) { this.text.push(pick); if (looping(this.text)) { this.loop = true; pick = eot; } }
    x.fill(-Infinity);
    x[pick] = 0;
    return logits;
  }
}

async function hear(a, chunk) {
  const full = new Float32Array(SPAN);
  full.set(chunk.subarray(0, SPAN));
  const { input_features } = await a.processor(full);
  const r = await a.model._prepare_encoder_decoder_kwargs_for_generation({
    inputs_tensor: input_features, model_inputs: { input_features }, model_input_name: 'input_features', generation_config: { guidance_scale: null },
  });
  // Un paso del decodificador dice en qué idioma cantan y si hay voz.
  const out = await a.model.forward({ encoder_outputs: r.encoder_outputs, decoder_input_ids: new Tensor('int64', [BigInt(a.sot)], [1, 1]) });
  const x = out.logits.data;
  const { m, z } = softmaxTop(x);
  const silence = Math.exp(x[a.silence] - m - z);
  const top = Math.max(...a.langs.map(([, i]) => x[i]));
  let all = 0;
  const langs = a.langs.map(([k, i]) => { const p = Math.exp(x[i] - top); all += p; return [k, p]; });
  langs.forEach((l) => { l[1] /= all; });
  langs.sort((p, q) => q[1] - p[1]);
  return { input_features, encoder_outputs: r.encoder_outputs, silence, langs: langs.slice(0, 5) };
}

async function write(a, h, lang, opts) {
  const start = [a.sot, a.langId[`<|${lang}|>`], a.task];
  const pick = new Picker(a, start.length, opts);
  const list = new LogitsProcessorList();
  list.push(pick);
  const out = await a.model.generate({ inputs: h.input_features, encoder_outputs: h.encoder_outputs, decoder_input_ids: start, logits_processor: list, max_new_tokens: 220, return_timestamps: false, do_sample: false });
  const ids = out[0].tolist().map(Number).slice(start.length).filter((t) => t !== a.eot);
  return { ids, sure: pick.n ? pick.sum / pick.n : -9, loop: pick.loop, words: pick.text.length };
}

// Texto repetitivo: cuántas palabras distintas hay de verdad.
const dull = (s) => { const w = s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []; return w.length > 12 && new Set(w).size / w.length < 0.22; };

function segmentsOf(a, ids, offset, len) {
  const out = [];
  let from = null;
  let part = [];
  const close = (to) => {
    const text = a.tokenizer.decode(part, { skip_special_tokens: true }).trim();
    if (text) out.push({ start: offset + (from ?? 0), end: offset + Math.min(len, Math.max(to, (from ?? 0) + 0.2)), text });
    part = [];
  };
  for (const t of ids) {
    if (t >= a.t0) { const s = (t - a.t0) * 0.02; if (part.length) close(s); from = s; } else if (t < a.eot) part.push(t);
  }
  if (part.length) close(len);
  return out;
}

self.onmessage = async (e) => {
  const { type, id, audio, model, language } = e.data || {};
  if (type !== 'transcribe') return;
  try {
    postMessage({ type: 'progress', id, phase: 'load' });
    const a = await load(model, id);
    const parts = windows(audio).filter(([s, end]) => rms(audio.subarray(s, end)) >= 0.004);
    const segments = [];
    const votes = {};
    let main = language || '';
    // Si no se sabe el idioma, votan tres tramos repartidos por la canción.
    const early = new Map();
    if (!main && parts.length) {
      for (const k of new Set([0.35, 0.6, 0.15].map((x) => Math.min(parts.length - 1, Math.floor(parts.length * x))))) {
        postMessage({ type: 'progress', id, phase: 'transcribe', progress: 0, part: 0, parts: parts.length });
        const h = await hear(a, audio.subarray(...parts[k]));
        early.set(k, h);
        for (const [l, p] of h.langs) votes[l] = (votes[l] || 0) + p * (1.05 - h.silence);
        const [x, y = 0] = Object.values(votes).sort((p, q) => q - p);
        if (early.size > 1 && x > y * 4) break;
      }
      main = Object.entries(votes).sort((x, y) => y[1] - x[1])[0][0];
    }
    let trouble = 0;
    let sum = 0;
    let n = 0;
    for (let k = 0; k < parts.length; k++) {
      postMessage({ type: 'progress', id, phase: 'transcribe', progress: (k / parts.length) * 100, part: k + 1, parts: parts.length, segments });
      const [s, end] = parts[k];
      const len = (end - s) / SR;
      const h = early.get(k) || await hear(a, audio.subarray(s, end));
      early.delete(k);
      const [best, p] = h.langs[0];
      const lang = !language && best !== main && p > 0.8 && h.silence < 0.5 ? best : main; // estrofas en otro idioma
      let r = await write(a, h, lang);
      let text = a.tokenizer.decode(r.ids.filter((t) => t < a.eot), { skip_special_tokens: true });
      const ok = (q, t) => !q.loop && q.sure > -1 && !dull(t);
      if (!ok(r, text)) {
        // Segunda oportunidad sin repetir grupos de palabras; si tampoco, arriesgando un poco más.
        for (const opts of [{ noRepeat: 4 }, { temperature: 0.4, noRepeat: 5 }]) {
          const q = await write(a, h, lang, opts);
          const t = a.tokenizer.decode(q.ids.filter((y) => y < a.eot), { skip_special_tokens: true });
          if ((ok(q, t) ? 1 : 0) - (q.loop ? 1 : 0) + q.sure > (r.loop ? -1 : 0) + r.sure) { r = q; text = t; }
          if (ok(q, t)) break;
        }
      }
      if ((h.silence > 0.6 && r.sure < -0.8) || r.sure < -1.4 || r.loop) { trouble++; continue; } // tramo sin voz o ininteligible: mejor nada que inventado
      sum += r.sure * r.words;
      n += r.words;
      segments.push(...segmentsOf(a, r.ids, s / SR, len));
    }
    postMessage({ type: 'progress', id, phase: 'transcribe', progress: 100 });
    postMessage({ type: 'result', id, segments, lang: main, sure: n ? sum / n : -9, trouble, parts: parts.length });
  } catch (err) {
    postMessage({ type: 'error', id, message: String(err && err.message ? err.message : err) });
  }
};
