// lyrics.js — Letras: formato LRC, búsqueda en LRCLIB y transcripción con IA (Whisper).

// ───────────────────────── LRC ─────────────────────────

const TIME_TAG = /^\[(\d{1,3}):(\d{1,2})(?:[.:,](\d{1,3}))?\]/;
const META_TAG = /^\[(ar|ti|al|au|by|length|re|ve|la|id|tool|#):/i;

// Devuelve { synced: [{t, text}] | null, plain: string } o null si no hay texto.
export function parseLRC(text) {
  if (!text) return null;
  const synced = [];
  const plain = [];
  let offset = 0;
  for (const raw of String(text).replace(/\r\n?/g, '\n').split('\n')) {
    let line = raw.trim();
    const off = line.match(/^\[offset:\s*([+-]?\d+)\s*\]$/i);
    if (off) { offset = Number(off[1]) / 1000; continue; }
    if (META_TAG.test(line)) continue;
    const times = [];
    let m;
    while ((m = line.match(TIME_TAG))) {
      const frac = m[3] ? Number(m[3]) / 10 ** m[3].length : 0;
      times.push(Number(m[1]) * 60 + Number(m[2]) + frac);
      line = line.slice(m[0].length);
    }
    line = line.replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '').replace(/\s+/g, ' ').trim();
    if (times.length) for (const t of times) synced.push({ t: Math.max(0, t - offset), text: line });
    else plain.push(line);
  }
  if (synced.length >= 2) {
    synced.sort((a, b) => a.t - b.t);
    return { synced, plain: synced.map((l) => l.text).filter(Boolean).join('\n') };
  }
  const p = (synced.length ? synced.map((l) => l.text) : plain).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return p ? { synced: null, plain: p } : null;
}

export function fmtLRCTime(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

export function toLRC(lines) {
  return lines.map((l) => `[${fmtLRCTime(l.t)}]${l.text}`).join('\n');
}

// ───────────────────────── Normalización y emparejado ─────────────────────────

// Sin acentos, mayúsculas ni signos, pero con todas las palabras: para buscar en las letras y distinguir álbumes y artistas.
export const flat = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Letra de una canción sin marcas de tiempo.
export const plainOf = (rec) => (rec && parseLRC(rec.lrc || rec.plain || '')?.plain) || '';

// Texto de todas las letras, listo para buscar en él. Se leen por tandas: onPart([[id, texto], …]).
export async function lyricTexts(DB, onPart, size = 60) {
  for (let after = null, part; ; after = part[part.length - 1][0]) {
    part = await DB.page('lyrics', after, size);
    onPart(part.map(([id, rec]) => [id, flat(plainOf(rec))]).filter((x) => x[1]));
    if (part.length < size) break;
  }
}

// El trozo de la letra donde está lo buscado (q ya pasado por flat).
export function snippet(plain, q) {
  const line = plain.split('\n').find((l) => flat(l).includes(q));
  if (line) return { line: line.trim() };
  const text = flat(plain);
  const i = text.indexOf(q);
  if (i < 0) return { line: plain.split('\n')[0].trim() };
  const a = Math.max(0, text.lastIndexOf(' ', Math.max(0, i - 12)));
  const b = Math.min(text.length, i + q.length + 40);
  return { before: (a > 0 ? '…' : '') + text.slice(a, i), match: text.slice(i, i + q.length), after: text.slice(i + q.length, b) + (b < text.length ? '…' : '') };
}

// Para comparar títulos con LRCLIB: además quita lo que sobra («(Remastered)», «feat. …», «con …»).
export function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\s*[([][^)\]]*[)\]]/g, ' ')
    .replace(/\s(feat|ft|featuring|con)\.?\s.*$/, ' ')
    .replace(/\s-\s.*\b(remaster(ed)?|version|mix|edit|live|en vivo|directo|acustic[ao]|acoustic)\b.*$/, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function overlap(a, b) {
  const A = new Set(a.split(' ').filter(Boolean));
  const B = new Set(b.split(' ').filter(Boolean));
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const x of A) if (B.has(x)) n++;
  return n / Math.min(A.size, B.size);
}

const hasLyrics = (r) => !!(r && (r.syncedLyrics || r.plainLyrics || r.instrumental));

export function scoreResult(r, want) {
  const nt = norm(r.trackName || r.name);
  const wt = norm(want.title);
  if (!nt || !wt) return -99;
  let s;
  if (nt === wt) s = 4;
  else if (nt.includes(wt) || wt.includes(nt)) s = 2.5;
  else if (overlap(nt, wt) >= 0.6) s = 1.5;
  else return -99;
  if (want.artist) {
    const na = norm(r.artistName);
    const wa = norm(want.artist);
    if (na && wa) {
      if (na === wa) s += 3;
      else if (na.includes(wa) || wa.includes(na) || overlap(na, wa) >= 0.5) s += 2;
      else s -= 4;
    }
  }
  if (want.duration && r.duration) {
    const d = Math.abs(r.duration - want.duration);
    s += d <= 2 ? 3 : d <= 5 ? 1.5 : d <= 10 ? 0 : -4;
  }
  if (r.syncedLyrics) s += 0.5;
  return s;
}

export function chooseBest(list, want, strict = false) {
  let best = null;
  let bestScore = -Infinity;
  for (const r of list || []) {
    if (!hasLyrics(r)) continue;
    const s = scoreResult(r, want);
    if (s > bestScore) { bestScore = s; best = r; }
  }
  return bestScore >= (strict ? 6 : 5) ? best : null;
}

// Quita "(Official Video)", "(feat. …)", "- Remastered 2011"… para buscar mejor.
export function searchTitle(t) {
  const s = String(t || '')
    .replace(/\s*[([][^)\]]*[)\]]/g, '')
    .replace(/\s(feat|ft|featuring)\.?\s.*$/i, '')
    .replace(/\s-\s.*\b(remaster(ed)?|version|mix|edit|live)\b.*$/i, '')
    .trim();
  return s || String(t || '').trim();
}

// ───────────────────────── LRCLIB ─────────────────────────

const API = 'https://lrclib.net/api';

async function api(path, params, signal) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const res = await fetch(`${API}/${path}?${new URLSearchParams(params)}`, { signal: ctrl.signal });
    if (res.status === 404) return null;
    if (!res.ok) {
      const err = new Error(`LRCLIB respondió ${res.status}`);
      err.transient = res.status === 429 || res.status >= 500;
      throw err;
    }
    return await res.json();
  } catch (e) {
    if (e.name === 'AbortError' || e instanceof TypeError) e.transient = true;
    throw e;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export function packResult(r) {
  return {
    lrc: r.syncedLyrics || null,
    plain: r.plainLyrics || null,
    instrumental: !!r.instrumental && !r.syncedLyrics && !r.plainLyrics,
    source: 'lrclib',
    ref: { id: r.id, trackName: r.trackName, artistName: r.artistName, albumName: r.albumName, duration: r.duration },
  };
}

// Busca la letra de una canción. Devuelve el registro listo para guardar o null.
export async function findLyrics({ title, artist, album, duration }, signal) {
  const t = searchTitle(title);
  if (!t) return null;
  const a = String(artist || '').trim();
  const want = { title: t, artist: a, duration };
  if (a) {
    if (duration >= 1 && duration <= 3600) {
      const p = { track_name: t, artist_name: a, duration: Math.round(duration) };
      if (album) p.album_name = album;
      const r = await api('get', p, signal);
      if (hasLyrics(r)) return packResult(r);
    }
    const best = chooseBest(await api('search', { track_name: t, artist_name: a }, signal), want);
    if (best) return packResult(best);
  }
  const best = chooseBest(await api('search', { q: [a, t].filter(Boolean).join(' ') }, signal), want, !a);
  return best ? packResult(best) : null;
}

// Búsqueda manual (el usuario elige el resultado).
export async function searchLyrics(q, signal) {
  const list = await api('search', { q }, signal);
  return (list || []).filter(hasLyrics).slice(0, 25);
}

// ───────────────────────── Limpieza de transcripciones de IA ─────────────────────────

const HALLUCINATIONS = [
  /amara\.org/i,
  /subt[ií]tulos? (realizados|por|hechos|creados)/i,
  /^(gracias por ver|thanks for watching|thank you for watching)/i,
  /suscr[ií]bete|subscribe/i,
  /^(m[uú]sica|music|instrumental|aplausos|applause|risas|laughter|silencio|silence|outro|intro)$/i,
  /^[[(*].*[\])*]$/,
  /\bwww\.|\.com\b/i,
];

function splitLong(text) {
  if (text.length <= 64) return [text];
  const parts = text.match(/[^.!?;]+[.!?;]*/g)?.map((s) => s.trim()).filter(Boolean) || [text];
  const out = [];
  for (const p of parts) {
    if (p.length <= 80) { out.push(p); continue; }
    const words = p.split(' ');
    const half = Math.ceil(words.length / 2);
    out.push(words.slice(0, half).join(' '), words.slice(half).join(' '));
  }
  return out;
}

// segments: [{start, end, text}] (segundos) → [{t, text}]
export function segmentsToLines(segments) {
  const out = [];
  for (const seg of segments) {
    let text = String(seg.text || '').replace(/[♪♫♬]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text || /^[\p{P}\s]+$/u.test(text)) continue;
    if (HALLUCINATIONS.some((re) => re.test(text))) continue;
    const start = Number(seg.start) || 0;
    const end = Number.isFinite(seg.end) && seg.end > start ? seg.end : start + 3;
    const parts = splitLong(text);
    const total = parts.reduce((n, p) => n + p.length, 0) || 1;
    let t = start;
    for (const p of parts) {
      out.push({ t: Math.round(t * 100) / 100, text: p });
      t += (end - start) * (p.length / total);
    }
  }
  // Whisper a veces repite la misma frase en bucle: se dejan como mucho 3 seguidas.
  const clean = [];
  let run = 0;
  for (const l of out) {
    const prev = clean[clean.length - 1];
    run = prev && norm(prev.text) === norm(l.text) ? run + 1 : 0;
    if (run < 3) clean.push(l);
  }
  return clean;
}

// ───────────────────────── Audio para la IA (16 kHz, mono) ─────────────────────────

export async function decodeForAI(blob) {
  // decodeAudioData se queda con los datos: si falla, se vuelven a leer en vez de guardar una copia por si acaso.
  let buf;
  try {
    buf = await new OfflineAudioContext(1, 16000, 16000).decodeAudioData(await blob.arrayBuffer());
  } catch {
    buf = await new OfflineAudioContext(1, 44100, 44100).decodeAudioData(await blob.arrayBuffer());
  }
  const n = buf.length;
  const ch = buf.numberOfChannels;
  let mono = new Float32Array(n);
  for (let c = 0; c < ch; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) mono[i] += d[i] / ch;
  }
  if (buf.sampleRate !== 16000) mono = resample(mono, buf.sampleRate, 16000);
  return mono;
}

function resample(x, from, to) {
  const ratio = from / to;
  const n = Math.floor(x.length / ratio);
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio);
    const b = Math.min(x.length, Math.floor((i + 1) * ratio));
    let s = 0;
    for (let j = a; j < b; j++) s += x[j];
    y[i] = b > a ? s / (b - a) : x[a] || 0;
  }
  return y;
}

// ───────────────────────── Transcriptor (usa un worker) ─────────────────────────

export const AI_MODELS = {
  tiny: { id: 'onnx-community/whisper-tiny', label: 'Rápido', size: '≈ 41 MB' },
  base: { id: 'onnx-community/whisper-base', label: 'Más preciso', size: '≈ 77 MB' },
};

export class Transcriber {
  constructor() {
    this.worker = null;
    this.jobs = new Map();
    this.seq = 0;
    this.idleTimer = null;
    this.turn = 0; // sube al cancelar
  }

  get busy() { return this.jobs.size > 0; }

  _worker() {
    clearTimeout(this.idleTimer);
    if (!this.worker) {
      this.worker = new Worker(new URL('./whisper-worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => this._onMessage(e.data);
      this.worker.onerror = (e) => {
        e.preventDefault?.();
        const err = new Error(e.message || 'No se pudo cargar la IA');
        err.code = 'load';
        for (const job of this.jobs.values()) job.reject(err);
        this.jobs.clear();
        this.worker?.terminate();
        this.worker = null;
      };
    }
    return this.worker;
  }

  _onMessage(msg) {
    const job = this.jobs.get(msg.id);
    if (!job) return;
    if (msg.type === 'progress') job.onProgress?.(msg);
    else if (msg.type === 'result') { this.jobs.delete(msg.id); job.resolve(msg.segments); this._scheduleIdle(); }
    else if (msg.type === 'error') { this.jobs.delete(msg.id); job.reject(new Error(msg.message)); this._scheduleIdle(); }
  }

  // Libera la memoria del modelo (cientos de megas) en cuanto no se usa.
  _scheduleIdle(ms = 15000) {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.free(), ms);
  }

  free() {
    clearTimeout(this.idleTimer);
    if (!this.jobs.size && this.worker) { this.worker.terminate(); this.worker = null; }
  }

  async transcribe(blob, { model = 'tiny', language = 'auto', onProgress } = {}) {
    onProgress?.({ phase: 'decode' });
    const { turn } = this;
    clearTimeout(this.idleTimer); // entre una canción y la siguiente, el modelo se queda cargado
    let audio;
    try { audio = await decodeForAI(blob); } catch (e) { this._scheduleIdle(); throw e; }
    if (turn !== this.turn) throw Object.assign(new Error('Cancelado'), { cancelled: true });
    const id = ++this.seq;
    const worker = this._worker();
    const segments = await new Promise((resolve, reject) => {
      this.jobs.set(id, { resolve, reject, onProgress });
      worker.postMessage({
        type: 'transcribe', id, audio,
        model: (AI_MODELS[model] || AI_MODELS.tiny).id,
        language: language === 'auto' ? null : language,
      }, [audio.buffer]);
    });
    return segmentsToLines(segments);
  }

  cancel() {
    this.turn++;
    if (this.worker) { this.worker.terminate(); this.worker = null; }
    for (const job of this.jobs.values()) job.reject(Object.assign(new Error('Cancelado'), { cancelled: true }));
    this.jobs.clear();
  }
}
