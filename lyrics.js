// lyrics.js — Letras: formato LRC, búsqueda en internet y transcripción con IA (Whisper).
import { flat, words, near, readName, people, covered, bare, versionOf } from './names.js';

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

// ───────────────────────── Texto ─────────────────────────

export { flat };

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

// ───────────────────────── ¿Es esta la canción? ─────────────────────────

const hasLyrics = (r) => !!(r && (r.syncedLyrics || r.plainLyrics || r.instrumental));
const FILLER = /^(the|a|an|el|la|los|las|de|del|y|and|e|i|x|con|with|vs|prod|by|of|o|or|feat|ft|vol|pt)$/;
const SPEED = /sped up|speed up|spedup|nightcore|slowed/;

// Compara un resultado con lo que se sabe de la canción (n: lo que devuelve readName).
// Todas las palabras del título y del artista encontrados tienen que salir en el nombre del archivo, y al revés.
export function judge(r, n, duration = 0) {
  const name = r.trackName || r.name || '';
  const title = words(bare(name));
  if (!title.length) return null;
  const t = covered(title, n.bag);
  if (t < (title.length > 3 ? 0.75 : 0.99)) return null;
  const names = people(r.artistName).map((p) => words(bare(p))).filter((p) => p.length);
  let artist = Math.max(0, ...names.map((p) => covered(p, n.bag)));
  // «Despacito», de «Despacito»: repetir el título no es acertar el artista.
  if (artist && names.length && names[0].every((w) => title.includes(w)) && !(n.whoWords.length && covered(names[0], new Set(n.whoWords)) === 1)) artist = 0;
  const found = new Set([...words(name), ...words(r.artistName), ...words(r.albumName)]);
  const key = n.main.filter((w) => !FILLER.test(w));
  const left = key.length ? 1 - covered(key, found) : 0;   // palabras nuestras que el resultado no explica
  const gap = duration > 0 && r.duration > 0 ? r.duration - duration : null;
  const d = gap == null ? null : Math.abs(gap);
  let s = 0.5 * t + 0.5 * artist - 1.1 * left;
  if (d != null) s += (d <= 1.5 ? 0.16 : d <= 3 ? 0.13 : d <= 6 ? 0.06 : d <= 12 ? 0 : d <= 25 ? -0.05 : d <= 60 ? -0.1 : -0.14) * (r.syncedLyrics ? 1 : 0.5);
  if (r.syncedLyrics) s += 0.08;
  if (r.instrumental && !r.syncedLyrics && !r.plainLyrics) s -= d != null && d <= 3 ? 0.06 : 0.3;
  const theirs = versionOf(name);
  const ours = n.versions.join(' ');
  if (!theirs !== !ours) s -= 0.05;
  if (/remix|rmx/.test(ours) !== /remix|rmx/.test(theirs)) s -= 0.05;
  if (n.artistSet && names.length && Math.max(...names.map((p) => covered(p, n.artistSet))) < 0.5) s -= 0.3; // ficha con el título y el artista cambiados
  if (/karaoke|instrumental|cover/.test(theirs) && !/karaoke|instrumental|cover/.test(ours)) s -= 0.12;
  return { r, s, t, artist, left, gap, d };
}

const PASS = 0.84;
// Sube cuando el buscador mejora: las canciones que no se encontraron con uno anterior se vuelven a buscar.
export const SEARCH_V = 3;
const sure = (m) => m && m.r.syncedLyrics && m.d != null && m.d <= 3 && m.s >= 1;
const lineCount = (r) => String(r.syncedLyrics || r.plainLyrics || '').split('\n').filter((x) => x.replace(/^\[[^\]]*\]/, '').trim()).length;

// El mejor de una lista. Entre los que valen casi lo mismo se descartan las letras a medias.
export function chooseBest(list, n, duration) {
  const ok = (list || []).filter(hasLyrics).map((r) => judge(r, n, duration)).filter((m) => m && m.artist >= 0.6 && m.left <= 0.34 && m.s >= PASS).sort((a, b) => b.s - a.s);
  if (ok.length < 3) return ok[0] || null;
  const lines = ok.map((m) => lineCount(m.r)).sort((a, b) => a - b);
  const usual = lines[lines.length >> 1];
  return ok.find((m) => m.s >= ok[0].s - 0.1 && (m.r.instrumental || lineCount(m.r) >= usual * 0.6)) || ok[0];
}

// Sin un artista fiable (canales de letras, «Música 2017»): solo vale si el título es el mismo, dura lo mismo
// y casi todos los que cumplen eso son del mismo artista.
function byTitle(list, n, duration) {
  if (!duration || n.parts.length > 1 || !n.channel) return null;
  const ok = (list || []).filter((r) => r.syncedLyrics || r.plainLyrics).map((r) => judge(r, n, duration)).filter((m) => m && m.left === 0 && m.d != null && m.d <= 2.5);
  const by = new Map();
  for (const m of ok) { const k = words(people(m.r.artistName)[1] || m.r.artistName).join(' '); by.set(k, [...(by.get(k) || []), m]); }
  const [top] = [...by.values()].sort((a, b) => b.length - a.length);
  if (!top || top.length < ok.length * 0.6) return null;
  const long = n.main.filter((w) => !FILLER.test(w)).length;
  if (top.length < (long > 2 ? 1 : long > 1 ? 2 : 4)) return null;
  return { ...top.sort((a, b) => b.s - a.s)[0], guess: true };
}

// ───────────────────────── Servicios de internet ─────────────────────────

const LRCLIB = 'https://lrclib.net/api';
const OVH = 'https://api.lyrics.ovh';
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const cancelled = () => Object.assign(new Error('Cancelado'), { name: 'AbortError', cancelled: true });

async function ask(url, signal, ms = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (res.status === 404) return null;
    if (!res.ok) {
      const err = new Error(`${new URL(url).hostname} respondió ${res.status}`);
      err.status = res.status;
      err.after = Number(res.headers.get('retry-after')) || 0;
      err.transient = res.status === 429 || res.status >= 500;
      throw err;
    }
    return await res.json();
  } catch (e) {
    if (e.name === 'AbortError' || e instanceof TypeError || e instanceof SyntaxError) e.transient = true; // sin conexión, o contesta otra cosa
    if (signal?.aborted) throw cancelled();
    throw e;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

// LRCLIB admite unas diez consultas seguidas y después una por segundo. Si se va más deprisa, rechaza (429).
// Cada consulta pide turno; lo que el usuario está mirando pasa delante de lo que se busca en segundo plano.
const PACE = { max: 8, every: 1050 };
let left = PACE.max;
let last = 0;
let paceTimer = 0;
const line = [];
function serve() {
  clearTimeout(paceTimer);
  paceTimer = 0;
  const now = Date.now();
  const add = Math.floor((now - last) / PACE.every);
  if (add > 0) { left = Math.min(PACE.max, left + add); last = left === PACE.max ? now : last + add * PACE.every; }
  while (line.length && left > 0) { left--; line.shift().go(); }
  if (line.length) paceTimer = setTimeout(serve, Math.max(30, last + PACE.every - now));
}
const turn = (rank) => new Promise((go) => {
  let i = line.length;
  while (i > 0 && line[i - 1].rank < rank) i--;
  line.splice(i, 0, { rank, go });
  serve();
});

async function lrclib(path, params, { signal, rank = 1 } = {}) {
  const url = `${LRCLIB}/${path}?${new URLSearchParams(params)}`;
  for (let n = 0; ; n++) {
    await turn(rank);
    if (signal?.aborted) throw cancelled();
    try { return await ask(url, signal); } catch (e) {
      if (e.status !== 429 || n > 5) throw e;
      left = 0;                                  // otra app o pestaña también está preguntando: se afloja
      last = Date.now() + (e.after || 1) * 1000 * n;
      await wait((e.after || 1) * 1000 + 150);
    }
  }
}

// Buscador de canciones que perdona erratas y palabras de más. Devuelve los nombres oficiales y la duración.
async function catalog(q, signal) {
  const j = await ask(`${OVH}/suggest/${encodeURIComponent(q)}`, signal, 9000).catch(() => null);
  return (j?.data || []).map((x) => ({ trackName: x.title, artistName: x.artist?.name || '', duration: x.duration || 0 })).filter((x) => x.trackName && x.artistName);
}

const scaleLRC = (lrc, k) => lrc.replace(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g, (_, m, s) => `[${fmtLRCTime((Number(m) * 60 + Number(s.replace(':', '.'))) * k)}]`);

export function packResult(r, m = null, duration = 0, n = null) {
  let lrc = r.syncedLyrics || null;
  let plain = r.plainLyrics || null;
  const rec = {
    instrumental: !!r.instrumental && !r.syncedLyrics && !r.plainLyrics,
    source: 'lrclib',
    ref: { id: r.id, trackName: r.trackName, artistName: r.artistName, albumName: r.albumName, duration: r.duration },
  };
  if (m && lrc && m.gap != null) {
    const k = duration / r.duration;
    if (SPEED.test(n?.versions.join(' ') || '') && !SPEED.test(versionOf(r.trackName)) && k > 0.55 && k < 1.8) { lrc = scaleLRC(lrc, k); rec.loose = 0; } // acelerada o ralentizada
    else if (m.d > 40) { plain = parseLRC(lrc)?.plain || plain; rec.from = lrc; lrc = null; } // es otra versión: así no valen, pero sirven para ajustarla a la voz
    else if (m.d > 3) rec.loose = Math.round(m.gap);                              // puede ir adelantada o atrasada
  }
  if (m?.guess) rec.guess = true;
  return { lrc, plain, ...rec };
}

// Busca la letra de una canción. Devuelve el registro listo para guardar o null.
// rank: 0 en segundo plano, 1 la canción que suena, 2 lo que se pide a mano. skip: resultados que el usuario ya ha descartado.
// onStep: para medir cuántas consultas hacen falta.
export async function findLyrics({ title, artist, fileName, duration }, { signal, rank = 1, skip = [], onStep } = {}) {
  const n = readName({ title, artist, fileName });
  if (!n.known || !n.main.length) return null;
  const dur = duration >= 1 && duration <= 7200 ? duration : 0;
  let best = null;
  const seen = [];
  const take = (list, who = n) => {
    const l = (Array.isArray(list) ? list : [list]).filter((r) => r && !skip.includes(r.id));
    seen.push(...l);
    const m = chooseBest(l, who, dur);
    if (m && (!best || m.s > best.s)) best = m;
    return sure(best);
  };
  const done = (m) => packResult(m.r, m, dur, n);
  const get = (p, withTime = true) => { onStep?.('get'); return lrclib('get', { track_name: p.title, artist_name: p.artist, ...(withTime && dur ? { duration: Math.round(dur) } : {}) }, { signal, rank }); };
  const search = (q) => { onStep?.('search'); return lrclib('search', { q }, { signal, rank }); };

  // 1. La ficha exacta: rápido y gasta pocos datos.
  for (const p of n.pairs.filter((x) => x.artist).slice(0, 3)) {
    if (take(await get(p))) return done(best);
    const solo = people(p.artist)[1];
    if (solo && flat(solo) !== flat(p.artist) && p === n.pairs[0] && take(await get({ title: p.title, artist: solo }))) return done(best);
  }
  // 2. Por palabras. LRCLIB exige que estén todas, así que se prueba con todas y luego con las imprescindibles.
  const tries = new Set();
  const key = (list) => list.filter((w, i, a) => a.indexOf(w) === i).join(' ');
  if (n.parts.length > 1) {
    tries.add(key(n.main));
    const [p] = n.pairs;
    if (p.artist) tries.add(key([...words(bare(p.title)), ...words(people(p.artist)[1] || p.artist)]));
  } else {
    if (n.whoWords.length) tries.add(key([...n.main, ...words(people(n.who)[1] || n.who)]));
    tries.add(key(n.main));
  }
  for (const q of tries) {
    if (!q) continue;
    if (take(await search(q)) || (best && best.d != null && best.d <= 12)) return done(best);
  }
  if (best) return done(best);
  // 3. Los nombres oficiales, preguntando a un buscador que perdona erratas.
  const asked = [key([...n.main, ...(n.parts.length > 1 ? [] : n.whoWords)]), n.parts.length > 1 ? '' : key(n.main)].filter(Boolean);
  for (const q of new Set(asked)) {
    onStep?.('catalog');
    const list = await catalog(q, signal);
    const good = list.map((r) => judge({ ...r, plainLyrics: 1 }, n, dur)).filter((m) => m && m.left <= 0.34 && (m.artist >= 0.6 || (n.channel && m.left === 0 && m.d != null && m.d <= 3 && n.parts.length < 2)));
    const names = new Map();
    for (const m of good) { const k = `${flat(bare(m.r.trackName))}|${flat(m.r.artistName)}`; if (!names.has(k)) names.set(k, m); }
    for (const m of [...names.values()].slice(0, 2)) {
      const real = { title: bare(m.r.trackName), artist: m.r.artistName };
      const nn = readName(real);
      const was = best;
      if (!take(await get(real), nn)) take(await get(real, false), nn);
      if (!best) take(await search(key([...words(real.title), ...words(real.artist)])), nn);
      if (best && best !== was && m.artist < 0.6) best.guess = true;
      if (best) return done(best);
    }
  }
  // 4. Solo por el título, si no hay duda.
  best = byTitle(seen, n, dur);
  if (best) return done(best);
  // 5. Otra colección, sin sincronizar.
  if (skip.includes('ovh')) return null;
  for (const p of n.pairs.filter((x) => x.artist).slice(0, 2)) {
    onStep?.('ovh');
    const j = await ask(`${OVH}/v1/${encodeURIComponent(people(p.artist)[1] || p.artist)}/${encodeURIComponent(bare(p.title))}`, signal, 9000).catch(() => null);
    const text = String(j?.lyrics || '').replace(/^Paroles de la chanson .*\r?\n/i, '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (text.length > 80) return { lrc: null, plain: text, instrumental: false, source: 'ovh', ref: { id: 'ovh', trackName: p.title, artistName: p.artist } };
  }
  return null;
}

// Otras letras que podrían ser de la canción, para probarlas con lo que se oye. have: textos ya probados.
// loose: cualquiera con ese título, sea de quien sea (para las que no aparecen por su nombre). Cuál es la buena lo decide la voz.
export async function otherLyrics({ title, artist, fileName, duration }, { signal, rank = 0, skip = [], have = [], max = 5, loose = false } = {}) {
  const n = readName({ title, artist, fileName });
  if (!n.known || !n.main.length) return [];
  const [p] = n.pairs;
  const tries = new Set([n.main.join(' '), p?.artist ? [...words(bare(p.title)), ...words(people(p.artist)[1] || p.artist)].join(' ') : '', p ? words(bare(p.title)).join(' ') : ''].filter(Boolean));
  if (loose) for (const x of n.parts) if (words(bare(x)).join('').length > 3) tries.add(words(bare(x)).join(' '));
  const list = [];
  for (const q of [...tries].slice(0, 5)) list.push(...(await lrclib('search', { q }, { signal, rank }) || []));
  if (loose) {
    const names = (await catalog(n.main.join(' '), signal)).filter((r) => judge({ ...r, plainLyrics: 1 }, n, duration || 0)).slice(0, 3);
    for (const r of names) { const x = await lrclib('get', { track_name: bare(r.trackName), artist_name: r.artistName }, { signal, rank }); if (x) list.push(x); }
  }
  const ids = new Set(skip);
  const seen = have.map((x) => new Set(words(x)));
  const same = (a, b) => { let k = 0; for (const w of a) if (b.has(w)) k++; return k > 0.85 * Math.max(a.size, b.size); };
  const out = [];
  const good = list.filter((r) => hasLyrics(r) && !r.instrumental && !ids.has(r.id) && ids.add(r.id)).map((r) => judge(r, n, duration || 0)).filter((m) => m && (loose || (m.left <= 0.5 && m.s >= 0.5))).sort((a, b) => b.s - a.s);
  for (const m of good) {
    const text = new Set(words(plainOf({ lrc: m.r.syncedLyrics, plain: m.r.plainLyrics })));
    if (text.size < 8 || seen.some((x) => same(x, text))) continue;
    seen.push(text);
    out.push(packResult(m.r, m, duration, n));
    if (out.length >= max) break;
  }
  return out;
}

// ¿Dicen lo mismo a la misma distancia? rows: [{ t, text }]. Aunque una empiece antes, para seguir la canción es la misma.
function twins(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  const at = new Map();
  for (const l of a) { const k = flat(l.text); at.set(k, [...(at.get(k) || []), l.t]); }
  const gaps = b.map((l) => (at.get(flat(l.text)) || []).map((t) => l.t - t));
  const one = gaps.filter((g) => g.length === 1).map((g) => g[0]).sort((x, y) => x - y);
  const d = one.length ? one[one.length >> 1] : b[0].t - a[0].t;
  return gaps.filter((g) => g.some((x) => Math.abs(x - d) < 1)).length >= 0.92 * b.length;
}

// «Con calma - Remix» → «Con calma»
const root = (name) => { const m = String(name).match(/^(.*\S)\s[-–—]\s(.+)$/); return m && versionOf(name).includes(flat(m[2])) ? m[1] : name; };

// Todas las letras con tiempos de la misma canción: la del disco, la del vídeo, un directo, un remix… Con ellas se puede seguir lo que
// se canta aunque el archivo sea otra versión y a la suya le falte una parte. have: registros que ya se tienen.
export async function versions({ title, artist, fileName, duration }, { signal, rank = 0, skip = [], have = [], max = 6 } = {}) {
  const n = readName({ title, artist, fileName });
  if (!n.known || !n.main.length) return [];
  const real = have[0]?.source === 'lrclib' ? have[0].ref : null; // ya se sabe cómo se llama de verdad
  const [p] = n.pairs;
  const name = real?.trackName ? [bare(real.trackName), people(real.artistName)[1] || real.artistName] : p?.artist ? [bare(p.title), people(p.artist)[1] || p.artist] : [n.main.join(' '), ''];
  const base = [...new Set([...words(name[0]), ...words(name[1])])].join(' ');
  const who = real?.trackName ? readName({ title: real.trackName, artist: real.artistName }) : n;
  const mine = n.versions.flatMap(words).filter((w) => !/^(official|oficial|version|feat|ft|the|a|el|la|\d+)$/.test(w));
  const list = [];
  for (const q of new Set([base, mine.length ? `${base} ${mine.join(' ')}` : '', n.main.join(' ')].filter(Boolean))) list.push(...(await lrclib('search', { q }, { signal, rank }) || []));
  const ids = new Set([...skip, ...have.filter((x) => x.from || x.lrc).map((x) => x.ref?.id)]);
  const rowsOf = (lrc) => parseLRC(lrc)?.synced?.filter((l) => l.text) || [];
  const seen = have.map((x) => rowsOf(x.from || x.lrc)).filter((x) => x.length);
  const out = [];
  const good = [];
  for (const r of list) {
    if (!r.syncedLyrics || ids.has(r.id)) continue;
    ids.add(r.id);
    const m = judge({ ...r, trackName: root(r.trackName || r.name || '') }, who, duration || 0);
    if (!m || m.artist < 0.6 || m.left > 0.5) continue;
    const theirs = words(versionOf(r.trackName || r.name || ''));
    good.push({ r, s: m.s + (mine.some((w) => theirs.includes(w)) ? 0.15 : 0) });
  }
  for (const m of good.sort((a, b) => b.s - a.s)) {
    const rows = rowsOf(m.r.syncedLyrics);
    if (rows.length < 5 || seen.some((x) => twins(x, rows))) continue;
    seen.push(rows);
    out.push({ ...packResult(m.r), lrc: m.r.syncedLyrics });
    if (out.length >= max) break;
  }
  return out;
}

// Búsqueda manual (el usuario elige el resultado).
export async function searchLyrics(q, signal) {
  const n = readName({ title: q });
  const ask1 = async (x) => (await lrclib('search', { q: x }, { signal, rank: 2 }) || []).filter(hasLyrics);
  let list = await ask1(q);
  const clean = n.main.join(' ');
  if (!list.length && clean && clean !== flat(q)) list = await ask1(clean);
  if (!list.length) {
    const names = (await catalog(clean || q, signal)).slice(0, 3);
    const got = await Promise.all(names.map((r) => ask1(`${bare(r.trackName)} ${r.artistName}`).catch(() => [])));
    list = got.flat();
  }
  const ids = new Set();
  return list.filter((r) => !ids.has(r.id) && ids.add(r.id)).slice(0, 25);
}

// ───────────────────────── Limpieza de transcripciones de IA ─────────────────────────

// Frases que Whisper aprendió de los subtítulos de YouTube y suelta cuando no oye a nadie.
const HALLUCINATIONS = [
  /amara\.org/i,
  /subt[ií]tulos? (realizados|por|hechos|creados|de)|sous-titr|untertitel|legendas? (por|pela)|sottotitoli/i,
  /^[¡!]*\s*(gracias por ver|muchas gracias por ver|gracias por su atenci[oó]n|hasta la pr[oó]xima|nos vemos en el pr[oó]ximo|thanks for watching|thank you for watching|see you (next time|in the next))/i,
  /suscr[ií]b(ete|anse|irte)|subscribe|dale (a )?like|like and share/i,
  /^[\s¡!.]*(m[uú]sica|music|instrumental|aplausos|applause|risas|laughter|silencio|silence|outro|intro|fin|the end)[\s!.]*$/i,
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
  let prev = 0;
  for (const seg of segments) {
    let text = String(seg.text || '').replace(/[♪♫♬]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text || /^[\p{P}\s]+$/u.test(text)) continue;
    if (HALLUCINATIONS.some((re) => re.test(text))) continue;
    text = text.replace(/^[-–—]\s*/, '');
    let start = Math.max(prev, Number(seg.start) || 0); // nunca hacia atrás
    const end = Number.isFinite(seg.end) && seg.end > start ? seg.end : start + 3;
    // Si la frase dura mucho más de lo que se tarda en cantarla, es que antes había música: empieza más tarde.
    start = Math.max(start, end - (1.5 + 0.9 * words(text).length));
    const parts = splitLong(text);
    const total = parts.reduce((n, p) => n + p.length, 0) || 1;
    let t = start;
    for (const p of parts) {
      out.push({ t: Math.round(t * 100) / 100, text: p });
      t += (end - start) * (p.length / total);
    }
    prev = start;
  }
  // Whisper a veces repite la misma frase en bucle: se dejan como mucho 3 seguidas.
  const clean = [];
  let run = 0;
  for (const l of out) {
    const before = clean[clean.length - 1];
    run = before && flat(before.text) === flat(l.text) ? run + 1 : 0;
    if (run < 3) clean.push(l);
  }
  return clean;
}

// Pone tiempos a una letra que no los tiene con lo que ha oído la IA. El texto no cambia: solo se averigua cuándo se canta
// cada línea, emparejando las palabras de una y otra en orden. Devuelve [{t, text}] o null si casi nada coincide.
export function timeLines(plain, segments, duration = 0) {
  const rows = String(plain || '').split('\n').map((x) => x.trim()).filter((x) => x && !/^[[(].*[\])]$/.test(x));
  const want = [];
  rows.forEach((text, i) => words(text).forEach((w, k) => want.push({ w, i, k })));
  const heard = [];
  const voice = []; // cuándo se oye cantar
  for (const g of segments) {
    const ws = words(g.text);
    if (!ws.length) continue;
    const from = Math.max(g.start, voice.length ? voice[voice.length - 1][0] : 0, g.end - (1.5 + 0.9 * ws.length));
    if (g.end > from) voice.push([from, g.end]);
    ws.forEach((w, k) => heard.push({ w, t: from + ((Math.max(g.end, from) - from) * k) / ws.length }));
  }
  const n = want.length;
  const m = heard.length;
  if (n < 8 || m < 8 || n * m > 4e6) return null;
  // Emparejado de mayor puntuación (como al comparar dos textos), guardando de dónde viene cada casilla.
  const W = m + 1;
  const from = new Uint8Array((n + 1) * W);
  let up = new Float32Array(W);
  for (let i = 1; i <= n; i++) {
    const row = new Float32Array(W);
    for (let j = 1; j < W; j++) {
      const a = want[i - 1].w;
      const b = heard[j - 1].w;
      const hit = a === b ? (a.length > 3 ? 3 : 2) : near(a, b) ? 1.5 : -1;
      const d = up[j - 1] + hit;
      const u = up[j] - 0.6;
      const l = row[j - 1] - 0.6;
      if (d >= u && d >= l) { row[j] = d; from[i * W + j] = hit > 0 ? 1 : 2; } else if (u >= l) { row[j] = u; from[i * W + j] = 3; } else { row[j] = l; from[i * W + j] = 4; }
    }
    up = row;
  }
  const at = new Array(rows.length).fill(null);
  const hits = new Array(rows.length).fill(0);
  let all = 0;
  for (let i = n, j = m; i > 0 && j > 0;) {
    const f = from[i * W + j];
    if (f === 1) {
      const x = want[i - 1];
      at[x.i] = heard[j - 1].t - x.k * 0.28; // la última que se guarda es la primera palabra acertada de la línea
      hits[x.i]++;
      all++;
    }
    if (f === 1 || f === 2) { i--; j--; } else if (f === 3) i--; else j--;
  }
  if (all < n * 0.3) return null;
  rows.forEach((r, i) => { if (hits[i] < Math.max(1, words(r).length * 0.25)) at[i] = null; });
  // Los tiempos tienen que ir hacia delante: fuera los que se adelantan a los de antes.
  const good = [];
  for (let i = 0; i < rows.length; i++) if (at[i] != null) { while (good.length && at[good[good.length - 1]] >= at[i]) at[good.pop()] = null; good.push(i); }
  if (good.length < rows.length * 0.3) return null;
  // Las líneas que la IA no ha entendido se reparten entre las que sí, según lo largas que son y contando solo los ratos en
  // que se oye cantar, para que no caigan en mitad de un solo de guitarra.
  const len = (i) => rows[i].length + 6;
  const spread = (a, b, k) => {
    const on = voice.map(([x, y]) => [Math.max(x, a), Math.min(y, b)]).filter(([x, y]) => y - x > 0.05);
    let left = on.reduce((z, [x, y]) => z + y - x, 0) * k;
    if (!on.length) return a + (b - a) * k;
    for (const [x, y] of on) { if (left <= y - x + 1e-6) return x + left; left -= y - x; }
    return b;
  };
  const lead = good[0];
  for (let i = lead - 1; i >= 0; i--) at[i] = Math.max(0, at[i + 1] - len(i) * 0.075);
  for (let g = 0; g < good.length; g++) {
    const a = good[g];
    const b = good[g + 1] ?? rows.length;
    const quiet = voice.length ? voice[voice.length - 1][1] : 0; // cuándo se calla del todo
    const stop = b < rows.length ? at[b] : quiet > at[a] + (b - a) ? quiet : Math.min(duration || Infinity, at[a] + 3 * (b - a));
    let sum = 0;
    for (let i = a; i < b; i++) sum += len(i);
    const t0 = at[a];
    let done = 0;
    for (let i = a; i < b; i++) { if (i > a) at[i] = Math.max(at[i - 1] + 0.1, spread(t0, stop, done / sum)); done += len(i); }
  }
  return rows.map((text, i) => ({ t: Math.max(0, Math.round(at[i] * 100) / 100), text }));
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
  base: { id: 'onnx-community/whisper-base', label: 'Rápida', size: '≈ 77 MB' },
  small: { id: 'onnx-community/whisper-small', label: 'Precisa', size: '≈ 250 MB' },
  cloud: { label: 'Máxima, por internet', size: '' },
};
export const aiModel = (k) => (AI_MODELS[k] ? k : 'small'); // «tiny» ya no está: cantando fallaba casi todas las palabras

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
    else if (msg.type === 'result') { this.jobs.delete(msg.id); job.resolve(msg); this._scheduleIdle(); }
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

  // Devuelve { lines: [{ t, text }], segments, lang, sure }. sure: lo segura que está la IA (0 del todo, -1 casi nada).
  async transcribe(blob, { model = 'small', language = 'auto', onProgress } = {}) {
    onProgress?.({ phase: 'decode' });
    const { turn } = this;
    clearTimeout(this.idleTimer); // entre una canción y la siguiente, el modelo se queda cargado
    let audio;
    try { audio = await decodeForAI(blob); } catch (e) { this._scheduleIdle(); throw e; }
    if (turn !== this.turn) throw Object.assign(new Error('Cancelado'), { cancelled: true });
    const id = ++this.seq;
    const worker = this._worker();
    const r = await new Promise((resolve, reject) => {
      this.jobs.set(id, { resolve, reject, onProgress });
      worker.postMessage({
        type: 'transcribe', id, audio,
        model: AI_MODELS[model].id || AI_MODELS.small.id,
        language: language === 'auto' ? null : language,
      }, [audio.buffer]);
    });
    return { lines: segmentsToLines(r.segments), segments: r.segments, lang: r.lang, sure: r.sure };
  }

  cancel() {
    this.turn++;
    if (this.worker) { this.worker.terminate(); this.worker = null; }
    for (const job of this.jobs.values()) job.reject(Object.assign(new Error('Cancelado'), { cancelled: true }));
    this.jobs.clear();
  }
}
