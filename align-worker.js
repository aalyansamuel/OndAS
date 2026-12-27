// align-worker.js — Escucha una canción y dice en qué momento se canta cada palabra de su letra. Trabaja en segundo plano.
import { RATE, STEP, isolate, melOf, melFrames, fitLines, settle, retime } from './align.js';
import { readLines, loadEnglish } from './phones.js';

const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist/'; // el mismo motor que usa la IA de las letras
const FILES = { voice: ['voz.onnx', 9872692], a: ['letra-a.onnx', 550491], b: ['letra-b.onnx', 2689544] };
let ort = null;
let nets = null;
let english = false;
let last = { key: null, logp: null, voice: null }; // lo oído en la última canción, por si hay que probar otra letra

async function load(say) {
  if (nets) return nets;
  const total = Object.values(FILES).reduce((n, [, size]) => n + size, 0);
  let got = 0;
  const grab = async ([name]) => {
    const r = await fetch(new URL(`./${name}?v=1`, import.meta.url)); // el número cambia cuando cambia el modelo
    if (!r.ok) throw new Error(`No se pudo descargar ${name}`);
    const parts = [];
    let size = 0;
    for (const reader = r.body.getReader(); ;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      size += value.length;
      got += value.length;
      say({ phase: 'download', loaded: got, total, progress: Math.min(100, Math.floor((got / total) * 100)) });
    }
    const all = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return all;
  };
  try {
    ort ||= await import(/* @vite-ignore */ `${ORT}ort.wasm.min.mjs`);
    ort.env.wasm.wasmPaths = { mjs: `${ORT}ort-wasm-simd-threaded.mjs`, wasm: `${ORT}ort-wasm-simd-threaded.wasm` };
    ort.env.wasm.numThreads = 1;
    const make = async (f) => ort.InferenceSession.create(await grab(f), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    const n = {};
    for (const k of Object.keys(FILES)) n[k] = await make(FILES[k]); // de una en una: menos memoria
    nets = n;
  } catch (e) { e.code = 'load'; throw e; }
  return nets;
}

const run = async (net, input) => (await net.run({ [net.inputNames[0]]: input }))[net.outputNames[0]];

// Qué sonido se oye en cada instante. Se mira por trozos para no llenar la memoria; la parte final necesita la canción entera.
async function sounds(voice, say) {
  const T = Math.floor(melFrames(voice.length) / 3);
  const PART = 1536;
  const feat = new Float32Array(T * 256);
  for (let a = 0; a < T * 3; a += PART) {
    const n = Math.min(PART, T * 3 - a);
    const out = await run(nets.a, new ort.Tensor('float32', melOf(voice, a - 3, a + n + 3), [1, 1, 128, n + 6]));
    feat.set(out.data.subarray(256, 256 + (n / 3) * 256), (a / 3) * 256);
    out.dispose?.();
    await say?.(a / (T * 3));
  }
  const out = await run(nets.b, new ort.Tensor('float32', feat, [T, 1, 256]));
  return Float32Array.from(out.data);
}

// Cuánto mejor encaja la letra que esa misma letra dicha al revés: la buena, casi siempre más del doble; otra cualquiera, igual.
function trust(logp, seqs, found) {
  const mean = (r) => r.reduce((n, x) => n + x.fit, 0) / (r.length || 1);
  const back = fitLines(logp, seqs.map((s) => [...s].reverse())).lines;
  return mean(found) / (mean(back) + 0.005);
}

const round = (x) => Math.round(x * 100) / 100;
const label = (x) => /^\s*[[(](?:[^\])]*\b)?(?:estribillo|coro|verso|puente|intro|outro|interludio|instrumental|pre-?coro|chorus|verse|bridge|hook|refrain|refrão|couplet|strophe|strofa|ritornello|pre-?chorus)\b[^\])]*[\])]\s*$/i.test(x) || /^\s*\[.*\]\s*$/.test(x); // «[Estribillo]» no se canta

// texts: líneas de la letra. times: sus segundos según internet, o null. Devuelve las líneas que se cantan, en orden:
// [{ i, t, e, k: [segundo de cada palabra separada por espacios], f }].
async function match({ texts, times, speeds, one }) {
  const rows0 = texts.map((x) => (label(x) ? '' : x));
  let read = readLines(rows0);
  if (!read) return { why: 'script' };
  if (!english && read.lines.some((l) => l?.lang === 'en')) { // el diccionario de inglés solo hace falta con letras en inglés
    const r = await fetch(new URL('./en.txt?v=1', import.meta.url));
    if (!r.ok) throw Object.assign(new Error('en.txt'), { code: 'load' });
    loadEnglish(await r.text());
    english = true;
    read = readLines(rows0);
  }
  const ids = [];
  const ready = [];
  read.lines.forEach((l, i) => { if (l) { ids.push(i); ready.push(l); } });
  const seqs = ready.map((l) => l.seq);
  if (seqs.reduce((n, s) => n + s.length, 0) < 30) return { why: 'short' };
  let { logp } = last;
  let found = fitLines(logp, seqs).lines;
  if (!found.length) return { why: 'mute' };
  const sure = trust(logp, seqs, found);
  const at = times && ids.map((i) => times[i]);
  let out = settle(logp, ready, found, at, { speeds, one });
  let k = 1;
  if (Math.abs(out.speed - 1) > 0.15) { // muy lenta o muy rápida: se entiende mejor a su velocidad normal
    logp = await sounds(retime(last.voice, 1 / out.speed));
    found = fitLines(logp, seqs).lines;
    const again = settle(logp, ready, found, at);
    const mean = (r) => r.lines.reduce((n, x) => n + x.fit, 0) / (r.lines.length || 1);
    if (mean(again) > mean(out)) { k = out.speed; out = { ...again, speed: out.speed * again.speed }; }
  }
  const rows = out.lines.map((r) => {
    const text = texts[ids[r.i]];
    const { words } = ready[r.i];
    // De palabras a trozos separados por espacios: «hip-hop» son dos palabras en uno; «—» no es ninguna.
    const cut = [];
    let w = 0;
    let prev = r.t;
    for (const m of text.matchAll(/\S+/g)) {
      const end = m.index + m[0].length;
      while (w < words.length && words[w][1] <= m.index) w++;
      if (w < words.length && words[w][0] < end) { prev = r.w[w]; while (w < words.length && words[w][0] < end) w++; }
      cut.push(round(prev * k));
    }
    return { i: ids[r.i], t: round(r.t * k), e: round(r.end * k), k: cut, f: round(r.fit) };
  });
  const sung = new Set(out.lines.map((r) => r.i)).size;
  return { rows, sure: round(sure), share: round(out.share), speed: round(out.speed), parts: out.parts, lang: read.lang, cover: round(sung / ready.length) };
}

// La canción la guarda la página, que la va mandando por trozos.
let give = null;
const read = (id) => (from, to) => new Promise((r) => { give = r; postMessage({ type: 'pcm', id, from, to }); });
let halt = 0; // trabajo que hay que dejar
const breathe = (id) => new Promise((r) => { setTimeout(r, 0); }).then(() => { if (halt === id) throw Object.assign(new Error('Cancelado'), { code: 'stop' }); });

onmessage = async ({ data }) => {
  const { id, key } = data;
  if (data.type === 'pcm') { give?.(data.parts); give = null; return; }
  if (data.type === 'stop') { halt = id; return; }
  let shown = '';
  const say = (p) => { const s = `${p.phase}${p.progress}`; if (s !== shown) { shown = s; postMessage({ type: 'progress', id, ...p }); } };
  try {
    if (data.type === 'hear') {
      await load(say);
      last = { key: null, logp: null, voice: null };
      const voice = await isolate(data.length, read(id), async (mag) => (await run(nets.voice, new ort.Tensor('float32', mag, [2, 1, 512, 1024]))).data,
        (x) => { say({ phase: 'hear', progress: Math.round(x * 55) }); return breathe(id); });
      const logp = await sounds(voice, (x) => { say({ phase: 'hear', progress: 55 + Math.round(x * 40) }); return breathe(id); });
      last = { key, logp, voice };
    }
    if (last.key !== key) throw Object.assign(new Error('Hay que volver a escucharla'), { code: 'again' });
    postMessage({ type: 'result', id, ...(await match(data)), seconds: (last.voice.length / RATE), step: STEP });
  } catch (e) {
    postMessage({ type: 'error', id, message: String(e?.message || e), code: e?.code || '' });
  }
};
