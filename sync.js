// sync.js — La letra al ritmo exacto de la canción: habla con quien la escucha (align-worker.js) y guarda lo que dice.
import { parseLRC } from './lyrics.js';
import { spread } from './subs.js';
import { stanzas } from './stanzas.js';

export const SYNC_V = 2;          // se sube cuando se sigue mejor la letra, para volver a pasar las canciones
export const EAR_V = 1;           // se sube si cambian las redes que escuchan: lo que se guardó de cada canción ya no valdría
export const SYNC_MAX = 9 * 60;   // más larga no cabe con comodidad en la memoria del móvil

const two = (n) => String(n).padStart(2, '0');
const stamp = (s) => { const c = Math.max(0, Math.round(s * 100)); return `${two(Math.floor(c / 6000))}:${two(Math.floor(c / 100) % 60)}.${two(c % 100)}`; };
const secs = (m, s) => Number(m) * 60 + Number(s);

// Se guarda como LRC con un tiempo por palabra: [00:12.00]<00:12.00>Hola <00:12.40>mundo<00:12.90>
// rows: lo que devuelve el alineador. lyrics: las letras que se le pasaron (cada línea dice de cuál es).
export function toWords(rows, lyrics) {
  return rows.map((r) => {
    const parts = lyrics[r.c].texts[r.i].trim().split(/\s+/);
    return `[${stamp(r.t)}]${parts.map((p, k) => `<${stamp(Math.max(r.t, r.k[k] ?? r.t))}>${p}`).join(' ')}<${stamp(Math.max(r.e, r.k[r.k.length - 1] ?? 0))}>`;
  }).join('\n');
}

// → [{ t, e, text, k: [segundo de cada trozo de texto entre espacios] }]
export function parseWords(str) {
  const out = [];
  for (const line of String(str || '').split('\n')) {
    const m = /^\[(\d+):([\d.]+)\](.*)$/.exec(line);
    if (!m) continue;
    const k = [];
    let end = 0;
    const text = m[3].replace(/<(\d+):([\d.]+)>((?:(?!<\d+:[\d.]+>)\S)*)/g, (all, a, b, word) => { const s = secs(a, b); if (word) { k.push(s); return word; } end = s; return ''; }).trim();
    const t = secs(m[1], m[2]);
    out.push({ t, e: Math.max(end, t + 0.2), text, k });
  }
  return out.sort((a, b) => a.t - b.t);
}

// Una letra tal y como la quiere el alineador. duration: lo que dura la canción.
export function queryOf(rec, duration = 0) {
  const p = parseLRC(rec.from || rec.lrc || rec.plain); // from: sus tiempos son de una versión mucho más larga o más corta
  if (!p) return null;
  const rows = p.synced ? p.synced.filter((l) => l.text) : p.plain.split('\n').map((x) => ({ text: x.trim() })).filter((l) => l.text);
  if (!rows.length) return null;
  const theirs = rec.source === 'lrclib' && rec.loose !== 0 ? rec.ref?.duration || 0 : 0; // lo que dura la versión de la letra (loose 0: ya se ha estirado a la nuestra)
  const k = p.synced && theirs && duration ? duration / theirs : 1;
  return {
    texts: rows.map((l) => l.text),
    times: p.synced ? rows.map((l) => l.t - (rec.offset || 0)) : null,
    loose: rec.source === 'ai',                                          // los tiempos de la IA son aproximados
    home: !!p.synced && (!theirs || Math.abs(theirs - duration) < 2.5),  // duran lo mismo: lo normal es que cada línea vaya a su hora
    k: Math.abs(k - 1) > 0.012 && k > 0.6 && k < 1.7 ? k : 1,            // por si está acelerada o ralentizada
  };
}

// ¿Es esta la letra de la canción? 2 sí, 1 no está claro, 0 no. (Ver follow en follow.js.)
export const SURE = 1;
export const verdict = (r) => (!r.rows?.length ? 0 : r.sure >= SURE ? 2 : r.sure >= -0.5 ? 1 : 0);
// Sin que el nombre lo confirme hace falta estar más seguro.
export const certain = (r) => !!r.rows?.length && r.sure >= 2.5;

// Las líneas listas para enseñar: [{ t, e, text, k: [segundo de cada palabra], sure }]. sure: esas horas se han comprobado
// escuchando la canción; si no, están repartidas a ojo. Donde nadie canta va una línea sin texto. p: empieza una estrofa.
export function linesOf(rec, duration = 0) {
  const lines = rows(rec, duration);
  return lines && stanzas(lines, rec.plain, rec.lrc);
}
function rows(rec, duration) {
  const heard = rec.words ? parseWords(rec.words) : [];
  if (heard.length) {
    const out = [];
    let end = 0;
    for (const l of heard) {
      if (l.t - end > (end ? 5 : 4)) out.push({ t: end ? end + 0.5 : 0.2, e: l.t, text: '' });
      out.push({ ...l, sure: true });
      end = Math.max(end, l.e);
    }
    if (duration - end > 7) out.push({ t: end + 1.2, e: duration, text: '' });
    return out;
  }
  const p = parseLRC(rec.lrc || rec.plain);
  if (!p?.synced) return null;
  if (p.synced[0].text && p.synced[0].t > 4) p.synced.unshift({ t: 0.2, text: '' });
  return p.synced.map((l, i, all) => {
    const e = all[i + 1]?.t ?? l.t + 5;
    return l.text ? { t: l.t, e, text: l.text, k: spread(l.text, l.t, e), sure: false } : { t: l.t, e, text: '' };
  });
}

let decoder = null;
let taster = null;
export class Aligner {
  constructor() {
    this.worker = null;
    this.mate = null;  // un segundo hilo que ayuda
    this.pair = false; // si se puede usar (se mira al empezar)
    this.hired = false;
    this.jobs = new Map();
    this.seq = 0;
    this.turn = 0;   // sube al parar
    this.idle = 0;
  }

  get busy() { return this.jobs.size > 0; }

  _worker() {
    clearTimeout(this.idle);
    if (!this.worker) {
      this.worker = new Worker(new URL('./align-worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data }) => this._receive(data);
      this.worker.onerror = (e) => { e.preventDefault?.(); this._drop(Object.assign(new Error(e.message || 'No se pudo cargar'), { code: 'load' })); };
      this.hired = false;
    }
    return this.worker;
  }

  // Los dos hilos hablan entre ellos por un canal propio. Si el segundo falla, el primero sigue solo.
  _hire() {
    this.hired = true;
    const { port1, port2 } = new MessageChannel();
    const { worker } = this;
    const mate = this.mate = new Worker(new URL('./align-worker.js', import.meta.url), { type: 'module' });
    mate.onmessage = ({ data }) => this._receive(data, mate);
    mate.onerror = (e) => { e.preventDefault?.(); mate.terminate(); if (this.worker === worker) worker.postMessage({ type: 'alone' }); };
    mate.postMessage({ type: 'help', port: port2 }, [port2]);
    worker.postMessage({ type: 'mate', port: port1 }, [port1]);
  }

  _receive(m, who = this.worker) {
    if (m.type === 'alone') { this.mate?.terminate(); this.mate = null; return; }
    const job = this.jobs.get(m.id);
    if (!job) { if (m.type === 'pcm') who?.postMessage({ type: 'pcm', id: m.id, n: m.n, parts: null }); return; } // ya no hace falta
    if (m.type === 'progress') { job.onProgress?.(m); return; }
    if (m.type === 'pcm') { // el siguiente trozo de la canción
      const { buf } = job;
      const get = (c) => { const x = new Float32Array(m.to - m.from); buf.copyFromChannel(x, Math.min(c, buf.numberOfChannels - 1), m.from); return x; };
      const parts = [get(0), get(1)];
      who.postMessage({ type: 'pcm', id: m.id, n: m.n, parts }, parts.map((x) => x.buffer));
      return;
    }
    this.jobs.delete(m.id);
    if (m.type === 'result') job.resolve(m); else job.reject(Object.assign(new Error(m.message), { code: m.code, cancelled: m.code === 'stop' }));
    this.rest();
  }

  _drop(error) {
    this.worker?.terminate();
    this.mate?.terminate();
    this.worker = this.mate = null;
    for (const job of this.jobs.values()) job.reject(error);
    this.jobs.clear();
  }

  _ask(msg, { onProgress = null, buf = null } = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const worker = this._worker();
      this.jobs.set(id, { resolve, reject, onProgress, buf });
      worker.postMessage({ ...msg, id });
    });
  }

  // Escucha la canción y encaja la letra. lyrics: la suya y, detrás, las de otras versiones (ver queryOf). max: los segundos que dura
  // de verdad. En la respuesta viene lo oído (heard), que se puede guardar para no tener que escucharla otra vez.
  async hear(key, blob, lyrics, { onProgress, max = 0 } = {}) {
    const { turn } = this;
    clearTimeout(this.idle);
    decoder ||= new OfflineAudioContext(2, 44100, 44100);
    const buf = await decoder.decodeAudioData(await blob.arrayBuffer());
    if (turn !== this.turn) throw Object.assign(new Error('Cancelado'), { cancelled: true });
    const length = Math.min(buf.length, max ? Math.ceil(max * buf.sampleRate) : Infinity);
    this._worker();
    if (this.pair && !this.hired) this._hire();
    return this._ask({ type: 'hear', key, length, lyrics }, { onProgress, buf });
  }

  // Lo mismo con otra letra, sin volver a escuchar. heard: lo que se guardó, por si ya no lo tiene a mano.
  again(key, lyrics, heard = null) { return this._ask({ type: 'match', key, lyrics, heard }); }

  // Qué estilos se oyen en la canción: { estilo: probabilidad }. Basta con unos trozos, en un solo canal.
  async taste(blob) {
    const { turn } = this;
    clearTimeout(this.idle);
    this._worker();
    const { HZ, PIECE, spots } = await import('./genre-net.js');
    taster ||= new OfflineAudioContext(1, HZ, HZ);
    const buf = await taster.decodeAudioData(await blob.arrayBuffer());
    if (turn !== this.turn) throw Object.assign(new Error('Cancelado'), { cancelled: true });
    const parts = spots(buf.length).map((from) => {
      const x = new Float32Array(Math.min(PIECE, buf.length - from));
      const y = new Float32Array(x.length);
      const n = Math.min(2, buf.numberOfChannels);
      for (let c = 0; c < n; c++) { buf.copyFromChannel(y, c, from); for (let i = 0; i < x.length; i++) x[i] += y[i] / n; }
      return x;
    }).filter((x) => x.length > HZ);
    if (!parts.length) throw new Error('Demasiado corta');
    return (await this._ask({ type: 'taste', parts })).styles;
  }

  // Deja lo que esté haciendo sin soltar lo que ya tiene cargado.
  stop() {
    this.turn++;
    for (const [id, job] of this.jobs) {
      this.worker?.postMessage({ type: 'stop', id });
      setTimeout(() => { if (this.jobs.get(id) === job) this.cancel(); }, 9000);
    }
  }

  // Al rato de no usarse, se libera la memoria.
  rest(ms = 20000) {
    clearTimeout(this.idle);
    if (!this.jobs.size) this.idle = setTimeout(() => { if (!this.jobs.size) this.cancel(); }, ms);
  }

  cancel() { this.turn++; clearTimeout(this.idle); this._drop(Object.assign(new Error('Cancelado'), { cancelled: true })); }
}
