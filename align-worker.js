// align-worker.js — Escucha una canción y dice en qué momento se canta cada palabra de su letra. Trabaja en segundo plano.
// Si el móvil tiene núcleos de sobra se abre dos veces: el segundo hilo solo ayuda, haciendo trozos sueltos de la canción.
import { RATE, STEP, Splitter, isolate, share, melOf, melSpan, melFrames, fitLines, settle, retime } from './align.js';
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
    await engine();
    const n = {};
    for (const k of Object.keys(FILES)) { // de una en una: menos memoria
      const file = await grab(FILES[k]);
      n[k] = await make(file);
      if (k !== 'b') mate?.give(k, file); // al que ayuda se le pasa ya descargada
    }
    nets = n;
  } catch (e) { e.code = 'load'; throw e; }
  return nets;
}
async function engine() {
  ort ||= await import(/* @vite-ignore */ `${ORT}ort.wasm.min.mjs`);
  ort.env.wasm.wasmPaths = { mjs: `${ORT}ort-wasm-simd-threaded.mjs`, wasm: `${ORT}ort-wasm-simd-threaded.wasm` };
  ort.env.wasm.numThreads = 1;
}
const make = (file) => ort.InferenceSession.create(file, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
const run = async (net, input) => (await net.run({ [net.inputNames[0]]: input }))[net.outputNames[0]];

const mask = async (mag) => (await run(nets.voice, new ort.Tensor('float32', mag, [2, 1, 512, 1024]))).data;

// Lo que oye la primera red en los fotogramas [a, a + n). voice: la voz desde la muestra base; len: lo que mide entera.
async function listen(voice, a, n, base = 0, len = voice.length) {
  const out = await run(nets.a, new ort.Tensor('float32', melOf(voice, a - 3, a + n + 3, base, len), [1, 1, 128, n + 6]));
  const feat = out.data.slice(256, 256 + (n / 3) * 256);
  out.dispose?.();
  return feat;
}

// Qué sonido se oye en cada instante. Se mira por trozos para no llenar la memoria; la parte final necesita la canción entera.
async function sounds(voice, say) {
  const T = Math.floor(melFrames(voice.length) / 3);
  const PART = 1536;
  const feat = new Float32Array(T * 256);
  const size = (c) => Math.min(PART, T * 3 - c * PART);
  const other = mate && { ...mate, do: (c) => {
    const [from, to] = melSpan(c * PART - 3, c * PART + size(c) + 3, voice.length);
    const part = voice.slice(from, to);
    return mate.ask(c, { job: 'listen', voice: part, a: c * PART, n: size(c), base: from, len: voice.length }, [part.buffer]);
  } };
  await share(Math.ceil((T * 3) / PART), (c) => listen(voice, c * PART, size(c)), other, (x, c) => feat.set(x, c * (PART / 3) * 256), say);
  const out = await run(nets.b, new ort.Tensor('float32', feat, [T, 1, 256]));
  return Float32Array.from(out.data);
}

// ─── El otro hilo ───
let mate = null;
// Desde el principal: { ready, give(red, archivo), ask(trozo, trabajo) → Promise, drop(trozo) }. Si se cae o no contesta, se sigue sin él.
function hire(port) {
  const jobs = new Map();
  let seq = 0;
  let on;
  let no;
  const me = {
    ready: new Promise((yes, fail) => { on = yes; no = fail; }),
    give(net, file) { port.postMessage({ net, file }, [file.buffer]); },
    ask(c, msg, move = []) {
      return new Promise((yes, fail) => {
        const id = ++seq;
        const timer = setTimeout(() => me.fail('No contesta'), 90000);
        jobs.set(id, { c, yes, fail, timer });
        port.postMessage({ ...msg, id }, move);
      });
    },
    drop(c) { for (const [id, j] of jobs) if (j.c === c) port.postMessage({ drop: id }); },
    fail(why) {
      const e = new Error(why);
      if (mate === me) { mate = null; postMessage({ type: 'alone' }); } // la página lo cierra, y con él la memoria que ocupa
      no(e);
      for (const j of jobs.values()) { clearTimeout(j.timer); j.fail(e); }
      jobs.clear();
    },
  };
  me.ready.catch(() => {});
  port.onmessage = ({ data }) => {
    if (data.error) { me.fail(data.error); return; }
    if (data.ready) { on(); return; }
    const j = jobs.get(data.id);
    if (!j) return;
    clearTimeout(j.timer);
    jobs.delete(data.id);
    j.yes(data.out);
  };
  return me;
}
// Desde el que ayuda: recibe las redes y va haciendo lo que le piden, por orden.
function help(port) {
  let line = Promise.resolve();
  let own = null;
  const drop = new Set();
  const work = async (m) => {
    await new Promise((r) => { setTimeout(r, 0); }); // por si mientras tanto han dicho que ya no hace falta
    if (drop.delete(m.id)) { port.postMessage({ id: m.id, out: null }); return; }
    if (m.net) {
      await engine();
      nets = { ...nets, [m.net]: await make(m.file) };
      if (nets.voice && nets.a) port.postMessage({ ready: true });
      return;
    }
    if (m.job === 'voice') {
      own ||= new Splitter();
      const parts = await read(m.song)(...own.span(m.len, m.c));
      const out = parts && await own.run(m.len, m.c, parts, mask);
      port.postMessage({ id: m.id, out }, out ? [out.out.buffer] : []);
      return;
    }
    const out = await listen(m.voice, m.a, m.n, m.base, m.len);
    port.postMessage({ id: m.id, out }, [out.buffer]);
  };
  port.onmessage = ({ data }) => {
    if (data.drop) { drop.add(data.drop); return; }
    line = line.then(() => work(data)).catch((e) => port.postMessage({ error: String(e?.message || e) }));
  };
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

// La canción la guarda la página, que la va mandando por trozos a quien los pide.
const asked = new Map();
let ask = 0;
const read = (id) => (from, to) => new Promise((r) => { asked.set(++ask, r); postMessage({ type: 'pcm', id, from, to, n: ask }); });
let halt = 0; // trabajo que hay que dejar
const breathe = (id) => new Promise((r) => { setTimeout(r, 0); }).then(() => { if (halt === id) throw Object.assign(new Error('Cancelado'), { code: 'stop' }); });

onmessage = async ({ data }) => {
  const { id, key } = data;
  if (data.type === 'pcm') { asked.get(data.n)?.(data.parts); asked.delete(data.n); return; }
  if (data.type === 'stop') { halt = id; return; }
  if (data.type === 'mate') { mate = hire(data.port); return; }
  if (data.type === 'alone') { mate?.fail('Se ha cerrado'); return; }
  if (data.type === 'help') { help(data.port); return; }
  let shown = '';
  const say = (p) => { const s = `${p.phase}${p.progress}`; if (s !== shown) { shown = s; postMessage({ type: 'progress', id, ...p }); } };
  try {
    if (data.type === 'hear') {
      await load(say);
      last = { key: null, logp: null, voice: null };
      asked.clear();
      const other = mate && { ...mate, do: (c) => mate.ask(c, { job: 'voice', song: id, len: data.length, c }) };
      const voice = await isolate(data.length, read(id), mask, (x) => { say({ phase: 'hear', progress: Math.round(x * 55) }); return breathe(id); }, other);
      const logp = await sounds(voice, (x) => { say({ phase: 'hear', progress: 55 + Math.round(x * 40) }); return breathe(id); });
      last = { key, logp, voice };
    }
    if (last.key !== key) throw Object.assign(new Error('Hay que volver a escucharla'), { code: 'again' });
    postMessage({ type: 'result', id, ...(await match(data)), seconds: (last.voice.length / RATE), step: STEP });
  } catch (e) {
    postMessage({ type: 'error', id, message: String(e?.message || e), code: e?.code || '' });
  }
};
