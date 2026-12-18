// Onda — reproductor de música personal (PWA). Todo se guarda en este dispositivo.
import * as DB from './db.js';
import { readTags, fromFileName } from './tags.js';
import {
  parseLRC, toLRC, findLyrics, searchLyrics, packResult, searchableText, norm, Transcriber, AI_MODELS,
} from './lyrics.js';

// ═════════════════════════ Utilidades ═════════════════════════

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (id, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} aria-hidden="true"><use href="#i-${id}"/></svg>`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
const nf = new Intl.NumberFormat('es-ES');
const nf1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const plural = (n, one, many) => `${nf.format(n)} ${n === 1 ? one : many}`;
const hue = (s) => { let h = 0; for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const shuffled = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

function fmtTime(s) {
  if (!Number.isFinite(s) || s < 0) s = 0;
  s = Math.floor(s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
function fmtTotal(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}
function fmtBytes(n) {
  if (n >= 1e9) return `${nf1.format(n / 1e9)} GB`;
  if (n >= 1e6) return `${nf1.format(n / 1e6)} MB`;
  return `${nf.format(Math.round(n / 1e3))} kB`;
}
function greeting() {
  const h = new Date().getHours();
  return h < 6 ? 'Buenas noches' : h < 13 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches';
}
function splitArtists(s) {
  return String(s || '')
    .split(/\s*(?:,|;|\/|\s&\s|\sx\s|\s(?:feat|ft|featuring)\.?\s)\s*/i)
    .map((x) => x.trim())
    .filter(Boolean);
}
const primaryArtist = (s) => splitArtists(s)[0] || '';

const UA = navigator.userAgent;
const IS_IOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IS_ANDROID = /Android/i.test(UA);
const IS_STANDALONE = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const CAN_LINK_FOLDER = 'showDirectoryPicker' in window;
const SILENCE = 'data:audio/wav;base64,UklGRqQCAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YYACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

// ═════════════════════════ Estado ═════════════════════════

const S = {
  tracks: new Map(),
  keys: new Set(),
  playlists: new Map(),
  albums: new Map(),
  artists: new Map(),
  genres: new Map(),
  lyricsIndex: new Map(),
  recent: [],
  folder: null,
  folderNeedsPermission: false,
  settings: {
    autoLyrics: true,
    autoAI: false,
    aiModel: 'tiny',
    aiLang: 'auto',
    theme: 'auto',
    songSort: 'added',
    iosTipDismissed: false,
  },
};
const artColors = new Map();   // id de carátula → color dominante
const searchStr = new Map();   // id → texto para buscar
const lyricsMem = new Map();   // id → registro de letra (o null)
const jobs = new Map();        // id → tarea de letra en curso
const ctxLists = new Map();    // listas de la vista actual (para reproducir)

const pendingSaves = new Set();
let saveTimer = 0;
function saveSoon(t) {
  pendingSaves.add(t);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSaves, 1200);
}
function flushSaves() {
  const list = [...pendingSaves];
  pendingSaves.clear();
  if (list.length) DB.batch(['tracks'], (s) => list.forEach((t) => s('tracks').put(t))).catch(() => {});
}
const saveSettings = () => DB.put('kv', S.settings, 'settings').catch(() => {});

function rebuild() {
  S.albums.clear();
  S.artists.clear();
  S.genres.clear();
  for (const t of S.tracks.values()) {
    if (t.album) {
      const by = t.albumArtist || primaryArtist(t.artist);
      const key = `${norm(by)}|${norm(t.album) || fold(t.album)}`;
      let a = S.albums.get(key);
      if (!a) { a = { key, name: t.album, artist: by, ids: [], artId: null, year: null, added: 0 }; S.albums.set(key, a); }
      a.ids.push(t.id);
      if (!a.artId && t.artId) a.artId = t.artId;
      if (!a.year && t.year) a.year = t.year;
      a.added = Math.max(a.added, t.addedAt);
    }
    for (const name of splitArtists(t.artist)) {
      const key = norm(name) || fold(name);
      let ar = S.artists.get(key);
      if (!ar) { ar = { key, name, ids: [], artId: null, plays: 0 }; S.artists.set(key, ar); }
      ar.ids.push(t.id);
      ar.plays += t.playCount || 0;
      if (!ar.artId && t.artId) ar.artId = t.artId;
    }
    if (t.genre) {
      const g = t.genre.trim();
      const key = fold(g);
      let ge = S.genres.get(key);
      if (!ge) { ge = { key, name: g, ids: [] }; S.genres.set(key, ge); }
      ge.ids.push(t.id);
    }
  }
  for (const a of S.albums.values()) {
    a.ids.sort((x, y) => {
      const A = S.tracks.get(x);
      const B = S.tracks.get(y);
      return (A.discNo || 1) - (B.discNo || 1) || (A.trackNo || 999) - (B.trackNo || 999) || collator.compare(A.title, B.title);
    });
  }
}

const allTracks = () => [...S.tracks.values()];
const byAdded = (a, b) => b.addedAt - a.addedAt;
function sortedSongs(sort = S.settings.songSort) {
  const list = allTracks();
  const cmp = {
    added: byAdded,
    title: (a, b) => collator.compare(a.title, b.title),
    artist: (a, b) => collator.compare(a.artist || '~', b.artist || '~') || collator.compare(a.album || '', b.album || '') || (a.trackNo || 0) - (b.trackNo || 0),
    album: (a, b) => collator.compare(a.album || '~', b.album || '~') || (a.trackNo || 0) - (b.trackNo || 0),
    plays: (a, b) => (b.playCount || 0) - (a.playCount || 0) || byAdded(a, b),
  }[sort] || byAdded;
  return list.sort(cmp);
}
const SORTS = { added: 'Añadidas recientemente', title: 'Título', artist: 'Artista', album: 'Álbum', plays: 'Más escuchadas' };

// ═════════════════════════ Carátulas y color ═════════════════════════

const artCache = new Map();
function artURLs(id) {
  if (!artCache.has(id)) {
    artCache.set(id, DB.get('art', id).then((rec) => (rec ? {
      thumb: URL.createObjectURL(rec.thumb),
      full: URL.createObjectURL(rec.full || rec.thumb),
      fullBlob: rec.full || rec.thumb,
      color: rec.color,
    } : null)).catch(() => null));
  }
  return artCache.get(id);
}

function artHTML(item, cls = '', seed = '') {
  if (item && item.artId) return `<img class="art ${cls}" data-art="${item.artId}" alt="" decoding="async">`;
  return `<span class="art ph ${cls}" style="--h:${hue(seed || item?.album || item?.title || item?.name || '')}">${icon('note')}</span>`;
}

const imgObserver = 'IntersectionObserver' in window
  ? new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { imgObserver.unobserve(e.target); loadImg(e.target); }
  }, { rootMargin: '400px' })
  : null;

function loadImg(img) {
  artURLs(img.dataset.art).then((u) => {
    if (!u) {
      const ph = document.createElement('span');
      ph.className = img.className.replace('art', 'art ph');
      ph.innerHTML = icon('note');
      img.replaceWith(ph);
      return;
    }
    img.onload = () => img.classList.add('ready');
    img.src = img.classList.contains('big') ? u.full : u.thumb;
  });
}

function hydrate(root) {
  for (const img of root.querySelectorAll('img[data-art]:not([src])')) {
    if (imgObserver) imgObserver.observe(img); else loadImg(img);
  }
}

async function loadBitmap(blob) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(blob); } catch { /* se prueba con <img> */ }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function drawScaled(src, max) {
  const w0 = src.width || src.naturalWidth;
  const h0 = src.height || src.naturalHeight;
  const k = Math.min(1, max / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * k));
  c.height = Math.max(1, Math.round(h0 * k));
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
const canvasBlob = (c, q) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/jpeg', q));

function dominantColor(src) {
  const c = drawScaled(src, 24);
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let r = 0; let g = 0; let b = 0; let w = 0;
  for (let i = 0; i < d.length; i += 4) {
    const R = d[i]; const G = d[i + 1]; const B = d[i + 2];
    const max = Math.max(R, G, B); const min = Math.min(R, G, B);
    const sat = max ? (max - min) / max : 0;
    const lum = (max + min) / 510;
    const weight = 0.08 + sat * Math.max(0, 1 - Math.abs(lum - 0.5) * 1.5);
    r += R * weight; g += G * weight; b += B * weight; w += weight;
  }
  const hex = (v) => Math.round(v / w).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

async function sha1(data) {
  if (crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-1', data);
    return [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  let h = 2166136261;
  for (let i = 0; i < data.length; i += 7) h = Math.imul(h ^ data[i], 16777619);
  return `${(h >>> 0).toString(16)}${data.length.toString(16)}`;
}

async function processArt(pic) {
  const id = `a${(await sha1(pic.data)).slice(0, 24)}`;
  if (artColors.has(id)) return id;
  const bmp = await loadBitmap(new Blob([pic.data], { type: pic.mime }));
  const full = await canvasBlob(drawScaled(bmp, 900), 0.86);
  const thumb = await canvasBlob(drawScaled(bmp, 240), 0.8);
  const color = dominantColor(bmp);
  if (bmp.close) bmp.close();
  await DB.put('art', { full, thumb, color }, id);
  artColors.set(id, color);
  return id;
}

function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255; const g = ((n >> 8) & 255) / 255; const b = (n & 255) / 255;
  const max = Math.max(r, g, b); const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0; let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}

const isDark = () => S.settings.theme === 'dark' || (S.settings.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
let currentColor = null;

// La app se tiñe del color de la carátula que suena.
function applyColors(color) {
  currentColor = color || null;
  const root = document.documentElement.style;
  const player = $('#player').style;
  const [h, s, l] = color ? hexToHsl(color) : [336, 0, 30];
  const grey = !color || s < 14;
  player.setProperty('--p1', `hsl(${h} ${grey ? Math.min(s, 8) : Math.min(60, s * 0.85 + 8)}% ${Math.max(19, Math.min(31, l * 0.6))}%)`);
  player.setProperty('--p2', `hsl(${h} ${grey ? Math.min(s, 6) : Math.min(48, s * 0.65)}% 7%)`);
  if (grey) {
    root.removeProperty('--accent');
    root.removeProperty('--accent-ink');
  } else {
    const sat = Math.max(46, Math.min(82, s));
    const yellowish = h > 38 && h < 190;
    root.setProperty('--accent', `hsl(${h} ${sat}% ${yellowish ? 35 : 47}%)`);
    root.setProperty('--accent-ink', isDark() ? `hsl(${h} ${sat}% ${yellowish ? 56 : 68}%)` : `hsl(${h} ${sat}% ${yellowish ? 29 : 41}%)`);
  }
  updateThemeColor();
}

function updateThemeColor() {
  const c = playerOpen ? getComputedStyle($('#player')).getPropertyValue('--p1').trim() : (isDark() ? '#000000' : '#ffffff');
  for (const m of $$('meta[name="theme-color"]')) m.setAttribute('content', c || '#000000');
}

function applyTheme() {
  document.documentElement.dataset.theme = S.settings.theme;
  try { localStorage.setItem('onda-theme', JSON.stringify(S.settings.theme)); } catch { /* sin almacenamiento */ }
  applyColors(currentColor);
}

// ═════════════════════════ Importar canciones ═════════════════════════

const AUDIO_EXT = /\.(mp3|m4a|m4b|aac|flac|ogg|oga|opus|wav|aif|aiff|webm|mp4)$/i;
const MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', m4b: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', aif: 'audio/aiff', aiff: 'audio/aiff', webm: 'audio/webm' };
const isAudioFile = (f) => (f.type && f.type.startsWith('audio/')) || AUDIO_EXT.test(f.name || '');
let importing = false;

async function importOne(f, key) {
  const tags = await readTags(f);
  const ext = ((f.name || '').match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
  const type = f.type && f.type.startsWith('audio/') ? f.type : (MIME[ext] || 'audio/mpeg');
  const guess = fromFileName(f.name);
  let artId = null;
  if (tags.picture) {
    try { artId = await processArt(tags.picture); } catch (e) { console.warn('Carátula no válida', e); }
  }
  const t = {
    id: uid(),
    key,
    title: tags.title || guess.title || f.name || 'Sin título',
    artist: tags.artist || guess.artist || '',
    album: tags.album || '',
    albumArtist: tags.albumArtist || '',
    genre: tags.genre || '',
    year: tags.year || null,
    trackNo: tags.trackNo || null,
    discNo: tags.discNo || null,
    duration: tags.duration || null,
    size: f.size,
    type,
    fileName: f.name || '',
    artId,
    addedAt: Date.now(),
    playCount: 0,
    lastPlayedAt: 0,
    favorite: false,
    favAt: 0,
    lyrics: 'none',
  };
  const blob = f.type === type ? f : new Blob([f], { type });
  let lyr = null;
  if (tags.lyrics) {
    const parsed = parseLRC(tags.lyrics);
    if (parsed) {
      lyr = { lrc: parsed.synced ? tags.lyrics : null, plain: parsed.synced ? null : parsed.plain, source: 'embedded', offset: 0, updatedAt: Date.now() };
      t.lyrics = 'found';
    }
  }
  await DB.batch(['tracks', 'files', 'lyrics'], (s) => {
    s('tracks').put(t);
    s('files').put(blob, t.id);
    if (lyr) s('lyrics').put(lyr, t.id);
  });
  S.tracks.set(t.id, t);
  S.keys.add(key);
  if (lyr) { lyricsMem.set(t.id, lyr); S.lyricsIndex.set(t.id, searchableText(lyr)); }
  return t;
}

async function importFiles(list, { quietIfNone = false } = {}) {
  const files = [...list].filter(isAudioFile);
  if (!files.length) {
    if (!quietIfNone) toast('No hay archivos de audio en lo que has elegido');
    return [];
  }
  importing = true;
  const added = [];
  let dup = 0;
  let failed = 0;
  let full = false;
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    if (files.length > 1) toast(`Añadiendo canciones: ${i + 1} de ${files.length}`, { ms: 60000 });
    else toast('Añadiendo la canción…', { ms: 60000 });
    const key = `${f.name}|${f.size}`;
    if (S.keys.has(key)) { dup++; continue; }
    try {
      added.push(await importOne(f, key));
    } catch (e) {
      console.warn('No se pudo añadir', f.name, e);
      if (e && (e.name === 'QuotaExceededError' || /quota|space/i.test(e.message || ''))) { full = true; break; }
      failed++;
    }
  }
  importing = false;
  rebuild();
  render();
  let msg = added.length ? (added.length === 1 ? `«${added[0].title}» añadida` : `${plural(added.length, 'canción añadida', 'canciones añadidas')}`) : 'No se ha añadido ninguna canción';
  if (dup) msg += `. ${dup === 1 ? 'Una ya estaba' : `${dup} ya estaban`} en tu biblioteca`;
  if (failed) msg += `. ${plural(failed, 'archivo no se ha podido leer', 'archivos no se han podido leer')}`;
  if (full) msg = 'No queda espacio para más canciones en este dispositivo';
  toast(msg, { ms: 4200 });
  if (added.length && S.settings.autoLyrics) queueLyrics(added.filter((t) => t.lyrics === 'none').map((t) => t.id));
  if (added.length && navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  return added;
}

async function processInbox() {
  let items;
  try { items = await DB.entries('inbox'); } catch { return; }
  if (!items.length) return;
  const files = items.map(([, v]) => {
    const b = v.blob;
    if (typeof File !== 'undefined' && b instanceof File && b.name) return b;
    return new File([b], v.name || 'Canción', { type: v.type || b.type || '' });
  });
  await importFiles(files);
  for (const [k] of items) await DB.del('inbox', k).catch(() => {});
}

// Carpeta vinculada (navegadores con File System Access: Chrome/Edge de ordenador y algunos Android).
async function collectAudio(dir, out, depth = 0) {
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind === 'file' && AUDIO_EXT.test(name)) out.push(await handle.getFile());
    else if (handle.kind === 'directory' && depth < 4 && !name.startsWith('.')) await collectAudio(handle, out, depth + 1);
  }
  return out;
}

async function syncFolder(interactive) {
  const dir = S.folder;
  if (!dir) return;
  let perm = await dir.queryPermission({ mode: 'read' });
  if (perm !== 'granted' && interactive) perm = await dir.requestPermission({ mode: 'read' });
  S.folderNeedsPermission = perm !== 'granted';
  if (perm !== 'granted') { render(); return; }
  if (interactive) toast('Buscando canciones nuevas…', { ms: 60000 });
  const files = await collectAudio(dir, []);
  const fresh = files.filter((f) => !S.keys.has(`${f.name}|${f.size}`));
  if (fresh.length) await importFiles(fresh);
  else if (interactive) toast('No hay canciones nuevas en la carpeta');
  render();
}

async function linkFolder() {
  try {
    const dir = await window.showDirectoryPicker({ id: 'onda-musica', mode: 'read' });
    S.folder = dir;
    await DB.put('kv', dir, 'folder');
    await syncFolder(true);
  } catch (e) {
    if (e.name !== 'AbortError') toast('No se ha podido vincular la carpeta');
  }
}

// ═════════════════════════ Reproductor ═════════════════════════

const audio = $('#audio');
const P = { ctx: [], orig: [], idx: -1, upNext: [], cur: null, fromQueue: false, ctxName: '', ctxRef: null, shuffle: false, repeat: 'off' };
let curURL = null;
let prepared = null;
let pendingSeek = 0;
let counted = false;
let errorStreak = 0;
let unlocked = false;

// En iPhone, la primera reproducción tiene que empezar dentro del toque del usuario.
function unlockAudio() {
  if (unlocked) return;
  unlocked = true;
  if (!P.cur || !audio.src.startsWith('blob:')) {
    audio.src = SILENCE;
    audio.play().catch(() => {});
    return;
  }
  // Ya hay una canción cargada (sesión anterior): basta con llamar a play() dentro del toque.
  const wasMuted = audio.muted;
  audio.muted = true;
  audio.play().then(() => audio.pause()).catch(() => {}).finally(() => { audio.muted = wasMuted; });
}

const curTrack = () => (P.cur ? S.tracks.get(P.cur) : null);
const curTime = () => (pendingSeek || audio.currentTime || 0);
function curDuration() {
  if (Number.isFinite(audio.duration) && audio.duration > 0) return audio.duration;
  return curTrack()?.duration || 0;
}

function pushRecent(ref, name) {
  if (!ref || !ref.type) return;
  const id = `${ref.type}:${ref.key || ''}`;
  S.recent = [{ ...ref, name, id, at: Date.now() }, ...S.recent.filter((r) => r.id !== id)].slice(0, 12);
  DB.put('kv', S.recent, 'recent').catch(() => {});
}

function playContext(ids, start = 0, name = '', ref = null, { shuffle = null } = {}) {
  ids = ids.filter((id) => S.tracks.has(id));
  if (!ids.length) return;
  start = Math.max(0, Math.min(start, ids.length - 1));
  if (shuffle === true) { P.shuffle = true; start = Math.floor(Math.random() * ids.length); }
  else if (shuffle === false) P.shuffle = false;
  P.orig = ids.slice();
  P.ctxName = name;
  P.ctxRef = ref;
  P.fromQueue = false;
  if (P.shuffle) {
    P.ctx = [ids[start], ...shuffled(ids.filter((_, i) => i !== start))];
    P.idx = 0;
  } else {
    P.ctx = ids.slice();
    P.idx = start;
  }
  pushRecent(ref, name);
  loadAndPlay(P.ctx[P.idx]);
}

function peekNext() {
  if (P.repeat === 'one') return P.cur;
  if (P.upNext.length) return P.upNext[0];
  if (P.idx + 1 < P.ctx.length) return P.ctx[P.idx + 1];
  if (P.repeat === 'all' && !P.shuffle && P.ctx.length) return P.ctx[0];
  return null;
}

let prepareTimer = 0;
function prepareNext() {
  clearTimeout(prepareTimer);
  prepareTimer = setTimeout(async () => {
    const id = peekNext();
    if (!id || id === P.cur) return;
    if (prepared && prepared.id === id) return;
    const blob = await DB.get('files', id).catch(() => null);
    if (!blob || peekNext() !== id) return;
    if (prepared) URL.revokeObjectURL(prepared.url);
    prepared = { id, url: URL.createObjectURL(blob) };
  }, 1500);
}

async function loadAndPlay(id, { autoplay = true, at = 0 } = {}) {
  const t = S.tracks.get(id);
  if (!t) return;
  let url;
  if (prepared && prepared.id === id) {
    url = prepared.url;
    prepared = null;
  } else {
    const blob = await DB.get('files', id).catch(() => null);
    if (!blob) { toast(`Falta el archivo de «${t.title}»`); return; }
    url = URL.createObjectURL(blob);
  }
  const old = curURL;
  curURL = url;
  P.cur = id;
  counted = false;
  pendingSeek = at > 1 ? at : 0;
  audio.src = url;
  if (old && old !== url) URL.revokeObjectURL(old);
  if (autoplay) {
    t.lastPlayedAt = Date.now();
    saveSoon(t);
    audio.play().catch((e) => { if (e.name !== 'AbortError') console.warn(e); });
    lyricsOnPlay(t);
  } else {
    audio.pause();
    audio.load();
    onPlayState();
  }
  onTrackChange(t);
}

function next(auto = false) {
  if (auto && P.repeat === 'one' && P.cur) {
    audio.currentTime = 0;
    audio.play().catch(() => {});
    return;
  }
  if (P.upNext.length) { P.fromQueue = true; loadAndPlay(P.upNext.shift()); return; }
  if (P.idx + 1 < P.ctx.length) { P.idx++; P.fromQueue = false; loadAndPlay(P.ctx[P.idx]); return; }
  if (P.ctx.length && P.repeat === 'all') {
    if (P.shuffle) P.ctx = shuffled(P.orig);
    P.idx = 0;
    P.fromQueue = false;
    loadAndPlay(P.ctx[0]);
    return;
  }
  if (P.ctx.length) { P.idx = 0; P.fromQueue = false; loadAndPlay(P.ctx[0], { autoplay: false }); }
}

function prev() {
  if (!P.cur) return;
  if (curTime() > 3) { seekTo(0); return; }
  if (P.fromQueue && P.idx >= 0) { P.fromQueue = false; loadAndPlay(P.ctx[P.idx]); return; }
  if (P.idx > 0) { P.idx--; loadAndPlay(P.ctx[P.idx]); return; }
  if (P.repeat === 'all' && P.ctx.length) { P.idx = P.ctx.length - 1; loadAndPlay(P.ctx[P.idx]); return; }
  seekTo(0);
}

function seekTo(t) {
  if (pendingSeek && !(audio.duration > 0)) { pendingSeek = t; updateProgress(); return; }
  try { audio.currentTime = t; } catch { /* aún sin cargar */ }
  updateProgress();
}

function togglePlay() {
  if (!P.cur) {
    unlockAudio();
    const ids = sortedSongs('added').map((t) => t.id);
    if (ids.length) playContext(ids, 0, 'Toda tu música', { type: 'songs' }, { shuffle: true });
    return;
  }
  unlocked = true;
  if (audio.paused) audio.play().catch(() => {});
  else audio.pause();
}

function toggleShuffle() {
  P.shuffle = !P.shuffle;
  if (P.ctx.length) {
    const last = P.idx >= 0 ? P.ctx[P.idx] : null;
    if (P.shuffle) {
      const rest = P.orig.slice();
      if (last != null) {
        const i = rest.indexOf(last);
        if (i >= 0) rest.splice(i, 1);
        P.ctx = [last, ...shuffled(rest)];
        P.idx = 0;
      } else {
        P.ctx = shuffled(rest);
        P.idx = -1;
      }
    } else {
      P.ctx = P.orig.slice();
      P.idx = last != null ? Math.max(0, P.orig.indexOf(last)) : -1;
    }
  }
  toast(P.shuffle ? 'Aleatorio activado' : 'Aleatorio desactivado', { ms: 1400 });
  prepareNext();
  saveQueueSoon();
  updateControls();
}

function cycleRepeat() {
  P.repeat = P.repeat === 'off' ? 'all' : P.repeat === 'all' ? 'one' : 'off';
  toast({ off: 'Repetir desactivado', all: 'Repetir la lista', one: 'Repetir esta canción' }[P.repeat], { ms: 1400 });
  prepareNext();
  saveQueueSoon();
  updateControls();
}

function playNextIds(ids) {
  ids = ids.filter((id) => S.tracks.has(id));
  if (!ids.length) return;
  if (!P.cur) { playContext(ids, 0, 'Tu cola'); return; }
  P.upNext.unshift(...ids);
  prepareNext();
  saveQueueSoon();
  toast(ids.length === 1 ? 'Sonará a continuación' : `${plural(ids.length, 'canción sonará', 'canciones sonarán')} a continuación`);
}

function addToQueue(ids) {
  ids = ids.filter((id) => S.tracks.has(id));
  if (!ids.length) return;
  if (!P.cur) { playContext(ids, 0, 'Tu cola'); return; }
  P.upNext.push(...ids);
  prepareNext();
  saveQueueSoon();
  toast(ids.length === 1 ? 'Añadida a la cola' : `${plural(ids.length, 'canción añadida', 'canciones añadidas')} a la cola`);
}

function dropFromQueue(id) {
  P.upNext = P.upNext.filter((x) => x !== id);
  const before = P.ctx.slice(0, P.idx + 1).filter((x) => x === id).length;
  P.ctx = P.ctx.filter((x) => x !== id);
  P.idx = Math.min(P.idx - before, P.ctx.length - 1);
  P.orig = P.orig.filter((x) => x !== id);
  if (prepared && prepared.id === id) { URL.revokeObjectURL(prepared.url); prepared = null; }
}

function stopPlayer() {
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  if (curURL) URL.revokeObjectURL(curURL);
  curURL = null;
  P.cur = null;
  if (playerOpen) closePlayer();
  updateMini();
  applyColors(null);
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
}

let saveQTimer = 0;
function saveQueueSoon() { clearTimeout(saveQTimer); saveQTimer = setTimeout(saveQueue, 700); }
function saveQueue() {
  const q = {
    ctx: P.ctx, orig: P.orig, idx: P.idx, upNext: P.upNext, cur: P.cur, fromQueue: P.fromQueue,
    ctxName: P.ctxName, ctxRef: P.ctxRef, shuffle: P.shuffle, repeat: P.repeat, pos: curTime(),
  };
  return DB.put('kv', q, 'queue').catch(() => {});
}

async function restoreQueue() {
  const q = await DB.get('kv', 'queue').catch(() => null);
  if (!q) return;
  const ok = (id) => S.tracks.has(id);
  P.shuffle = !!q.shuffle;
  P.repeat = q.repeat || 'off';
  if (!q.cur || !ok(q.cur)) { updateControls(); return; }
  P.ctx = (q.ctx || []).filter(ok);
  P.orig = (q.orig || []).filter(ok);
  P.upNext = (q.upNext || []).filter(ok);
  P.idx = Math.min(P.ctx.indexOf(q.cur) >= 0 && !q.fromQueue ? P.ctx.indexOf(q.cur) : q.idx, P.ctx.length - 1);
  P.fromQueue = !!q.fromQueue;
  P.ctxName = q.ctxName || '';
  P.ctxRef = q.ctxRef || null;
  await loadAndPlay(q.cur, { autoplay: false, at: q.pos || 0 });
}

function onTrackChange(t) {
  const art = t.artId ? artColors.get(t.artId) : null;
  applyColors(art || null);
  for (const row of $$('.row.track')) row.classList.toggle('playing', row.dataset.id === t.id);
  updateMini();
  updatePlayerUI();
  setMediaSession(t);
  prepareNext();
  saveQueueSoon();
  if (playerOpen && lyricsMode) renderLyrics();
}

// Pantalla de bloqueo, auriculares y mandos.
const artDataURLs = new Map();
function blobToDataURL(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
}
function setMediaSession(t) {
  if (!('mediaSession' in navigator)) return;
  const set = (artwork) => {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist || '', album: t.album || '', artwork });
    } catch { /* navegador sin soporte completo */ }
  };
  set([{ src: new URL('icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }]);
  if (t.artId) {
    (async () => {
      let src = artDataURLs.get(t.artId);
      if (!src) {
        const u = await artURLs(t.artId);
        if (!u) return;
        src = await blobToDataURL(u.fullBlob);
        artDataURLs.set(t.artId, src);
        if (artDataURLs.size > 30) artDataURLs.delete(artDataURLs.keys().next().value);
      }
      if (P.cur === t.id) set([{ src, sizes: '900x900', type: 'image/jpeg' }]);
    })().catch(() => {});
  }
}
function updatePositionState() {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
  const d = audio.duration;
  if (!Number.isFinite(d) || d <= 0) return;
  try { navigator.mediaSession.setPositionState({ duration: d, playbackRate: audio.playbackRate || 1, position: Math.min(audio.currentTime, d) }); } catch { /* nada */ }
}
if ('mediaSession' in navigator) {
  const h = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch { /* acción no soportada */ } };
  h('play', () => { if (P.cur) audio.play().catch(() => {}); else togglePlay(); });
  h('pause', () => audio.pause());
  h('previoustrack', () => prev());
  h('nexttrack', () => next());
  h('seekto', (d) => { if (d.seekTime != null) seekTo(d.seekTime); });
}

audio.addEventListener('play', onPlayState);
audio.addEventListener('pause', () => { onPlayState(); saveQueue(); });
audio.addEventListener('playing', () => { errorStreak = 0; updatePositionState(); });
audio.addEventListener('loadedmetadata', () => {
  if (!audio.src.startsWith('blob:')) return;
  if (pendingSeek) {
    const t = pendingSeek;
    pendingSeek = 0;
    try { audio.currentTime = t; } catch { /* nada */ }
  }
  const t = curTrack();
  if (t && Number.isFinite(audio.duration) && audio.duration > 0 && Math.abs((t.duration || 0) - audio.duration) > 1.5) {
    t.duration = Math.round(audio.duration * 100) / 100;
    saveSoon(t);
  }
  updatePositionState();
  updateProgress();
});
audio.addEventListener('seeked', updatePositionState);
audio.addEventListener('ended', () => {
  if (!audio.src.startsWith('blob:')) return;
  const t = curTrack();
  if (t && !counted) { t.playCount = (t.playCount || 0) + 1; counted = true; saveSoon(t); }
  next(true);
});
audio.addEventListener('error', () => {
  if (!P.cur || !audio.src.startsWith('blob:')) return;
  const t = curTrack();
  errorStreak++;
  toast(`No se puede reproducir «${t ? t.title : 'esta canción'}» en este dispositivo`, { ms: 3500 });
  if (errorStreak < 3 && (P.upNext.length || P.idx + 1 < P.ctx.length)) setTimeout(() => next(), 900);
});
let lastQueueSave = 0;
audio.addEventListener('timeupdate', () => {
  if (!audio.src.startsWith('blob:')) return;
  updateProgress();
  const t = curTrack();
  if (t && !counted && audio.currentTime > Math.min(30, (audio.duration || 60) * 0.5)) {
    counted = true;
    t.playCount = (t.playCount || 0) + 1;
    saveSoon(t);
  }
  if (Date.now() - lastQueueSave > 5000) { lastQueueSave = Date.now(); saveQueue(); }
  if (!lyRAF) syncLyrics();
});

function onPlayState() {
  const paused = audio.paused;
  document.body.classList.toggle('paused', paused);
  $('#player').classList.toggle('paused', paused);
  const ic = paused ? '#i-play' : '#i-pause';
  for (const u of $$('.mini-toggle use, .p-play use')) u.setAttribute('href', ic);
  $('.mini-toggle').setAttribute('aria-label', paused ? 'Reproducir' : 'Pausar');
  $('.p-play').setAttribute('aria-label', paused ? 'Reproducir' : 'Pausar');
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = paused ? 'paused' : 'playing';
  updatePositionState();
  startLyricsLoop();
}

// ═════════════════════════ Letras ═════════════════════════

const transcriber = new Transcriber();
const lrcQueue = [];
const lrcRetries = new Map();
let lrcBusy = false;
const aiQueue = [];
let aiBusy = false;

async function getLyricsRec(id) {
  if (lyricsMem.has(id)) return lyricsMem.get(id);
  const r = (await DB.get('lyrics', id).catch(() => null)) || null;
  lyricsMem.set(id, r);
  return r;
}

async function setLyricsRec(id, rec) {
  const t = S.tracks.get(id);
  if (!t) return;
  if (rec) {
    rec.updatedAt = Date.now();
    rec.offset = rec.offset || 0;
    await DB.put('lyrics', rec, id);
    lyricsMem.set(id, rec);
    S.lyricsIndex.set(id, searchableText(rec));
    t.lyrics = rec.instrumental ? 'instrumental' : 'found';
  } else {
    await DB.del('lyrics', id);
    lyricsMem.set(id, null);
    S.lyricsIndex.delete(id);
    t.lyrics = 'none';
  }
  await DB.put('tracks', t);
  emitLyrics(id);
}

function emitLyrics(id) {
  if (P.cur === id && playerOpen && lyricsMode) renderLyrics();
  if (lyricSheetId === id && sheet) openLyricsSheet(id);
}

function lyricsOnPlay(t) {
  if (t.lyrics === 'none' && S.settings.autoLyrics) queueLyrics([t.id], true);
  else if (t.lyrics === 'notfound') maybeAutoAI(t);
}

function maybeAutoAI(t) {
  if (S.settings.autoAI && t.lyrics === 'notfound' && P.cur === t.id) queueAI(t.id);
}

function queueLyrics(ids, front = false) {
  for (const id of ids) {
    const i = lrcQueue.indexOf(id);
    if (i >= 0) { if (!front) continue; lrcQueue.splice(i, 1); }
    if (front) lrcQueue.unshift(id); else lrcQueue.push(id);
  }
  pumpLyrics();
}

async function pumpLyrics() {
  if (lrcBusy) return;
  lrcBusy = true;
  try {
    while (lrcQueue.length && navigator.onLine !== false) {
      const id = lrcQueue.shift();
      const t = S.tracks.get(id);
      if (!t || t.lyrics === 'found' || t.lyrics === 'instrumental') continue;
      jobs.set(id, { kind: 'lrclib' });
      emitLyrics(id);
      try {
        const rec = await findLyrics(t);
        jobs.delete(id);
        if (rec) await setLyricsRec(id, rec);
        else {
          t.lyrics = 'notfound';
          await DB.put('tracks', t);
          emitLyrics(id);
          maybeAutoAI(t);
        }
      } catch (e) {
        jobs.delete(id);
        emitLyrics(id);
        const n = (lrcRetries.get(id) || 0) + 1;
        lrcRetries.set(id, n);
        if (e.transient && n < 3) {
          lrcQueue.push(id);
          await sleep(/429/.test(e.message) ? 12000 : 4000);
        }
      }
      await sleep(300);
    }
  } finally {
    lrcBusy = false;
  }
}
window.addEventListener('online', () => pumpLyrics());

async function fetchLyricsNow(id) {
  const t = S.tracks.get(id);
  if (!t) return;
  if (navigator.onLine === false) { toast('Sin conexión: no se puede buscar la letra'); return; }
  jobs.set(id, { kind: 'lrclib' });
  emitLyrics(id);
  try {
    const rec = await findLyrics(t);
    jobs.delete(id);
    if (rec) { await setLyricsRec(id, rec); toast('Letra encontrada'); }
    else {
      t.lyrics = 'notfound';
      await DB.put('tracks', t);
      emitLyrics(id);
      toast('No se ha encontrado la letra en LRCLIB');
    }
  } catch (e) {
    jobs.delete(id);
    emitLyrics(id);
    toast('No se ha podido conectar con LRCLIB. Inténtalo más tarde');
  }
}

function queueAI(id) {
  if (aiQueue.includes(id) || jobs.get(id)?.kind === 'ai') return;
  aiQueue.push(id);
  pumpAI();
}

function aiErrorText(e) {
  const m = String(e && e.message);
  if (e && e.code === 'load') return navigator.onLine === false ? 'La primera vez la IA necesita internet para descargarse' : 'No se ha podido descargar la IA. Revisa la conexión e inténtalo otra vez';
  if (navigator.onLine === false || /fetch|network|import|load/i.test(m)) return 'La primera vez la IA necesita internet para descargar el modelo';
  if (/decode|EncodingError|audio/i.test(m)) return 'No se ha podido leer el audio de esta canción';
  if (/memory|allocation|OOM/i.test(m)) return 'El dispositivo se ha quedado sin memoria. Prueba con el modelo rápido';
  return 'No se ha podido generar la letra';
}

async function pumpAI() {
  if (aiBusy) return;
  aiBusy = true;
  try {
    while (aiQueue.length) {
      const id = aiQueue.shift();
      const t = S.tracks.get(id);
      if (!t) continue;
      const blob = await DB.get('files', id).catch(() => null);
      if (!blob) continue;
      jobs.set(id, { kind: 'ai', phase: 'decode' });
      emitLyrics(id);
      try {
        const lines = await transcriber.transcribe(blob, {
          model: S.settings.aiModel,
          language: S.settings.aiLang,
          onProgress: (p) => { jobs.set(id, { kind: 'ai', ...p }); emitLyrics(id); },
        });
        jobs.delete(id);
        if (lines.length) {
          await setLyricsRec(id, { lrc: toLRC(lines), plain: null, source: 'ai', model: S.settings.aiModel, offset: 0 });
          toast(`Letra generada para «${t.title}»`);
        } else {
          emitLyrics(id);
          toast('La IA no ha encontrado voz en esta canción');
        }
      } catch (e) {
        jobs.delete(id);
        emitLyrics(id);
        if (!e.cancelled) { console.warn(e); toast(aiErrorText(e), { ms: 4500 }); }
      }
    }
  } finally {
    aiBusy = false;
  }
}

function cancelAI() {
  aiQueue.length = 0;
  transcriber.cancel();
}

// ═════════════════════════ Navegación ═════════════════════════

const NAV = { tab: 'home', stacks: { home: [{ v: 'home' }], search: [{ v: 'search', q: '' }], library: [{ v: 'library' }] } };
const topEntry = () => NAV.stacks[NAV.tab][NAV.stacks[NAV.tab].length - 1];
let skipPops = 0;
let afterSkip = null;
let expectBack = 0;

function go(entry) {
  topEntry().scroll = window.scrollY;
  NAV.stacks[NAV.tab].push(entry);
  history.pushState({ onda: 1 }, '');
  render();
  window.scrollTo(0, 0);
}

function popView() {
  const st = NAV.stacks[NAV.tab];
  if (st.length <= 1) return false;
  st.pop();
  render();
  window.scrollTo(0, topEntry().scroll || 0);
  return true;
}

function pushEntries(n) { for (let i = 0; i < n; i++) history.pushState({ onda: 1 }, ''); }

function switchTab(tab) {
  const st = NAV.stacks[NAV.tab];
  if (tab === NAV.tab) {
    if (st.length > 1) {
      const n = st.length - 1;
      st.length = 1;
      skipPops++;
      history.go(-n);
      render();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  topEntry().scroll = window.scrollY;
  const depth = st.length - 1;
  NAV.tab = tab;
  const newDepth = NAV.stacks[tab].length - 1;
  if (depth > 0) {
    skipPops++;
    afterSkip = () => pushEntries(newDepth);
    history.go(-depth);
  } else pushEntries(newDepth);
  render();
  window.scrollTo(0, topEntry().scroll || 0);
}

window.addEventListener('popstate', () => {
  if (skipPops > 0) {
    skipPops--;
    if (!skipPops && afterSkip) { const f = afterSkip; afterSkip = null; f(); }
    return;
  }
  const expected = expectBack > 0;
  if (expected) expectBack--;
  if (closeSheetNow()) return;
  if (playerOpen) { closePlayerNow(); return; }
  if (expected) return; // ya se cerró por el temporizador de seguridad
  popView();
});

// ═════════════════════════ Vistas ═════════════════════════

function trackRow(t, i, list, { number = null, sub = null, extra = '' } = {}) {
  const playing = P.cur === t.id;
  const lead = number != null ? `<span class="num">${number}</span>` : artHTML(t);
  const second = sub ?? (t.artist || 'Artista desconocido');
  return `<div class="row track${playing ? ' playing' : ''}${number != null ? ' no-art' : ''}" data-act="play" data-list="${list}" data-i="${i}" data-id="${t.id}">
    ${lead}
    <div class="meta">
      <div class="t1"><span class="eq" aria-hidden="true"><i></i><i></i><i></i></span><span>${esc(t.title)}</span></div>
      <div class="t2">${t.favorite ? icon('heart-fill') : ''}<span>${esc(second)}</span></div>
    </div>
    ${extra || `<button class="icon-btn more" data-act="track-menu" data-id="${t.id}" data-list="${list}" aria-label="Opciones de ${esc(t.title)}">${icon('more')}</button>`}
  </div>`;
}

function registerList(key, ids, name, ref) { ctxLists.set(key, { ids, name, ref }); }

function trackList(tracks, key, name, ref, opts = {}) {
  registerList(key, tracks.map((t) => t.id), name, ref);
  return `<div class="list">${tracks.map((t, i) => trackRow(t, i, key, typeof opts === 'function' ? opts(t, i) : opts)).join('')}</div>`;
}

function trackTile(t, i, list) {
  return `<button class="tile" data-act="play" data-list="${list}" data-i="${i}" data-id="${t.id}">${artHTML(t)}<span class="t1">${esc(t.title)}</span><span class="t2">${esc(t.artist || 'Artista desconocido')}</span></button>`;
}
function albumTile(a) {
  return `<button class="tile" data-act="open-album" data-key="${esc(a.key)}">${artHTML(a, '', a.name)}<span class="t1">${esc(a.name)}</span><span class="t2">${esc(a.artist || 'Varios artistas')}</span></button>`;
}
function artistTile(a) {
  return `<button class="tile center" data-act="open-artist" data-key="${esc(a.key)}">${artHTML(a, 'round', a.name)}<span class="t1">${esc(a.name)}</span><span class="t2">${plural(a.ids.length, 'canción', 'canciones')}</span></button>`;
}
function shelf(title, items, more = '') {
  if (!items.length) return '';
  return `<div class="section-head"><h2>${esc(title)}</h2>${more}</div><div class="shelf">${items.join('')}</div>`;
}
const totalDuration = (ids) => ids.reduce((n, id) => n + (S.tracks.get(id)?.duration || 0), 0);

function playButtons(list) {
  return `<div class="btn-row">
    <button class="btn" data-act="play-all" data-list="${list}">${icon('play')}Reproducir</button>
    <button class="btn" data-act="shuffle-all" data-list="${list}">${icon('shuffle')}Aleatorio</button>
  </div>`;
}

function emptyLibrary() {
  const hint = IS_IOS
    ? 'En iPhone se eligen desde la app Archivos (por ejemplo, en Descargas o iCloud Drive).'
    : IS_ANDROID
      ? 'En Android también puedes compartir canciones con Onda desde el gestor de archivos u otras apps.'
      : 'Puedes elegir varios archivos a la vez.';
  return `<div class="empty">
    <div class="glyph">${icon('note')}</div>
    <h2>Añade tu música</h2>
    <p>Las canciones se guardan en esta app y suenan sin conexión, con su letra. ${hint}</p>
    <button class="btn primary" data-act="add-music">${icon('plus')}Añadir canciones</button>
    ${CAN_LINK_FOLDER ? `<div style="margin-top:12px"><button class="btn" data-act="link-folder">${icon('folder')}Vincular una carpeta</button></div>` : ''}
  </div>`;
}

function banners() {
  let html = '';
  if (S.folder && S.folderNeedsPermission) {
    html += `<div class="banner">${icon('folder')}<span class="grow">Tu carpeta de música está vinculada.</span><button data-act="sync-folder">Buscar nuevas</button></div>`;
  }
  if (IS_IOS && !IS_STANDALONE && !S.settings.iosTipDismissed && S.tracks.size) {
    html += `<div class="banner">${icon('plus')}<span class="grow">Para que iOS no borre tu música, añade Onda a la pantalla de inicio: Compartir › Añadir a pantalla de inicio.</span><button data-act="dismiss-ios-tip" aria-label="Cerrar aviso">${icon('close')}</button></div>`;
  }
  return html;
}

function resolveRecent(r) {
  if (r.type === 'album') { const a = S.albums.get(r.key); return a && { label: a.name, art: artHTML(a, '', a.name), act: `data-act="open-album" data-key="${esc(a.key)}"` }; }
  if (r.type === 'artist') { const a = S.artists.get(r.key); return a && { label: a.name, art: artHTML(a, '', a.name), act: `data-act="open-artist" data-key="${esc(a.key)}"` }; }
  if (r.type === 'playlist') { const p = S.playlists.get(r.key); return p && { label: p.name, art: playlistArt(p, ''), act: `data-act="open-playlist" data-id="${esc(p.id)}"` }; }
  if (r.type === 'genre') { const g = S.genres.get(r.key); return g && { label: g.name, art: `<span class="art ph" style="--h:${hue(g.name)}">${icon('note')}</span>`, act: `data-act="open-genre" data-key="${esc(g.key)}"` }; }
  return null;
}

const VIEWS = {};

VIEWS.home = () => {
  const head = `<h1 class="large-title">${greeting()}</h1>`;
  if (!S.tracks.size) return { title: 'Inicio', html: head + banners() + emptyLibrary(), actions: ['settings'] };
  const all = allTracks();
  const favCount = all.filter((t) => t.favorite).length;
  const quick = [];
  if (favCount) quick.push(`<button data-act="open-favorites"><span class="art fav">${icon('heart-fill')}</span><span class="q">Favoritas</span></button>`);
  quick.push(`<button data-act="shuffle-everything"><span class="art ph" style="--h:300">${icon('shuffle')}</span><span class="q">Todo en aleatorio</span></button>`);
  for (const r of S.recent) {
    if (quick.length >= 6) break;
    const x = resolveRecent(r);
    if (x) quick.push(`<button ${x.act}>${x.art}<span class="q">${esc(x.label)}</span></button>`);
  }
  for (const p of [...S.playlists.values()].sort((a, b) => b.updatedAt - a.updatedAt)) {
    if (quick.length >= 6) break;
    if (!S.recent.some((r) => r.type === 'playlist' && r.key === p.id)) quick.push(`<button data-act="open-playlist" data-id="${esc(p.id)}">${playlistArt(p, '')}<span class="q">${esc(p.name)}</span></button>`);
  }
  if (quick.length % 2) quick.push(`<button data-act="open-list" data-key="added"><span class="art ph" style="--h:200">${icon('clock')}</span><span class="q">Añadido hace poco</span></button>`);
  const recent = all.filter((t) => t.lastPlayedAt).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt).slice(0, 15);
  const added = all.slice().sort(byAdded).slice(0, 15);
  const top = all.filter((t) => t.playCount >= 2).sort((a, b) => b.playCount - a.playCount).slice(0, 15);
  const albums = [...S.albums.values()].sort((a, b) => b.added - a.added).slice(0, 12);
  const artists = [...S.artists.values()].sort((a, b) => b.plays - a.plays || b.ids.length - a.ids.length || collator.compare(a.name, b.name)).slice(0, 12);
  registerList('recent', recent.map((t) => t.id), 'Escuchado hace poco', null);
  registerList('added', added.map((t) => t.id), 'Añadido hace poco', null);
  registerList('top', top.map((t) => t.id), 'Lo que más escuchas', null);
  const html = head + banners()
    + `<div class="quick">${quick.join('')}</div>`
    + shelf('Escuchado hace poco', recent.map((t, i) => trackTile(t, i, 'recent')))
    + shelf('Añadido hace poco', added.map((t, i) => trackTile(t, i, 'added')), '<button data-act="open-list" data-key="added">Ver todo</button>')
    + shelf('Lo que más escuchas', top.map((t, i) => trackTile(t, i, 'top')))
    + shelf('Álbumes', albums.map(albumTile), S.albums.size > 12 ? '<button data-act="seg-jump" data-seg="albums">Ver todo</button>' : '')
    + shelf('Artistas', artists.map(artistTile), S.artists.size > 12 ? '<button data-act="seg-jump" data-seg="artists">Ver todo</button>' : '');
  return { title: 'Inicio', html, actions: ['add', 'settings'] };
};

VIEWS.search = (e) => ({
  title: 'Buscar',
  html: `<h1 class="large-title">Buscar</h1>
    <div class="search-wrap"><label class="search-field">${icon('search')}
      <input id="q" type="search" placeholder="Canciones, artistas o letras" value="${esc(e.q || '')}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
      <button type="button" class="icon-btn clear" data-act="clear-search" aria-label="Borrar búsqueda"${e.q ? '' : ' hidden'}>${icon('close')}</button>
    </label></div>
    <div id="results">${searchResults(e.q || '')}</div>`,
  actions: [],
});

function trackSearchText(t) {
  let s = searchStr.get(t.id);
  if (!s) { s = fold(`${t.title} ${t.artist} ${t.album} ${t.albumArtist} ${t.genre}`); searchStr.set(t.id, s); }
  return s;
}

function lyricLine(id, nq) {
  const rec = lyricsMem.get(id);
  const parsed = rec ? parseLRC(rec.lrc || rec.plain) : null;
  if (!parsed) return '';
  const line = parsed.plain.split('\n').find((l) => norm(l).includes(nq));
  return line ? `«${esc(line.trim())}»` : '';
}

function snippet(text, q) {
  const i = text.indexOf(q);
  if (i < 0) return '';
  const a = Math.max(0, text.lastIndexOf(' ', Math.max(0, i - 12)));
  const b = Math.min(text.length, i + q.length + 40);
  return `${a > 0 ? '…' : ''}${esc(text.slice(a, i))}<mark>${esc(text.slice(i, i + q.length))}</mark>${esc(text.slice(i + q.length, b))}${b < text.length ? '…' : ''}`;
}

function searchResults(qRaw) {
  const q = fold(qRaw).trim();
  if (!S.tracks.size) return emptyLibrary();
  if (!q) {
    const genres = [...S.genres.values()].sort((a, b) => b.ids.length - a.ids.length).slice(0, 20);
    const tiles = [
      `<button class="genre" style="--h:200" data-act="open-list" data-key="added">Añadido hace poco</button>`,
      `<button class="genre" style="--h:20" data-act="open-list" data-key="top">Más escuchadas</button>`,
      `<button class="genre" style="--h:280" data-act="open-list" data-key="nolyrics">Sin letra<small>${plural(allTracks().filter((t) => t.lyrics !== 'found' && t.lyrics !== 'instrumental').length, 'canción', 'canciones')}</small></button>`,
      ...genres.map((g) => `<button class="genre" style="--h:${hue(g.name)}" data-act="open-genre" data-key="${esc(g.key)}">${esc(g.name)}<small>${plural(g.ids.length, 'canción', 'canciones')}</small></button>`),
    ];
    return `<div class="section-head"><h2>Explorar</h2></div><div class="genres">${tiles.join('')}</div>`;
  }
  const words = q.split(/\s+/).filter(Boolean);
  const rank = (t) => {
    const ti = fold(t.title);
    if (ti.startsWith(q)) return 0;
    if (ti.includes(q)) return 1;
    if (fold(t.artist).includes(q)) return 2;
    return 3;
  };
  const songs = allTracks()
    .filter((t) => { const s = trackSearchText(t); return words.every((w) => s.includes(w)); })
    .sort((a, b) => rank(a) - rank(b) || (b.playCount || 0) - (a.playCount || 0) || collator.compare(a.title, b.title))
    .slice(0, 60);
  const artists = [...S.artists.values()].filter((a) => fold(a.name).includes(q)).slice(0, 10);
  const albums = [...S.albums.values()].filter((a) => { const s = fold(`${a.name} ${a.artist}`); return words.every((w) => s.includes(w)); }).slice(0, 10);
  const lists = [...S.playlists.values()].filter((p) => fold(p.name).includes(q));
  const nq = norm(qRaw);
  const inLyrics = [];
  if (nq.length >= 3) {
    for (const [id, text] of S.lyricsIndex) {
      if (text && text.includes(nq)) { const t = S.tracks.get(id); if (t) inLyrics.push(t); }
      if (inLyrics.length >= 25) break;
    }
  }
  if (!songs.length && !artists.length && !albums.length && !lists.length && !inLyrics.length) {
    return `<div class="empty"><h2>Sin resultados para «${esc(qRaw.trim())}»</h2><p>Prueba con otra palabra o escribe una frase de la letra.</p></div>`;
  }
  let html = '';
  if (artists.length) html += shelf('Artistas', artists.map(artistTile));
  if (albums.length) html += shelf('Álbumes', albums.map(albumTile));
  if (songs.length) html += `<div class="section-head"><h2>Canciones</h2></div>${trackList(songs, 'sr', `Búsqueda «${qRaw.trim()}»`, null)}`;
  if (lists.length) html += `<div class="section-head"><h2>Listas</h2></div><div class="list">${lists.map(playlistRow).join('')}</div>`;
  if (inLyrics.length) {
    registerList('srl', inLyrics.map((t) => t.id), `En la letra: «${qRaw.trim()}»`, null);
    html += `<div class="section-head"><h2>En la letra</h2></div><div class="list">${inLyrics.map((t, i) => trackRow(t, i, 'srl', { sub: '' }).replace('<div class="t2">', `<div class="snippet">${lyricLine(t.id, nq) || snippet(S.lyricsIndex.get(t.id), nq)}</div><div class="t2" hidden>`)).join('')}</div>`;
  }
  return html;
}

function playlistArt(p, cls) {
  const arts = [];
  for (const id of p.ids) {
    const t = S.tracks.get(id);
    if (t && t.artId && !arts.includes(t.artId)) arts.push(t.artId);
    if (arts.length === 4) break;
  }
  if (arts.length === 4) return `<span class="art mosaic ${cls}">${arts.map((a) => `<img class="art" data-art="${a}" alt="">`).join('')}</span>`;
  if (arts.length) return `<img class="art ${cls}" data-art="${arts[0]}" alt="">`;
  return `<span class="art ph ${cls}" style="--h:${hue(p.name)}">${icon('list-plus')}</span>`;
}

function playlistRow(p) {
  return `<div class="row" data-act="open-playlist" data-id="${esc(p.id)}">${playlistArt(p, '')}<div class="meta"><div class="t1"><span>${esc(p.name)}</span></div><div class="t2">${plural(p.ids.length, 'canción', 'canciones')}</div></div>${icon('back', 'chev')}</div>`;
}

VIEWS.library = (e) => {
  const seg = e.seg || 'playlists';
  const chips = [['playlists', 'Listas'], ['songs', 'Canciones'], ['albums', 'Álbumes'], ['artists', 'Artistas']]
    .map(([k, l]) => `<button class="chip${seg === k ? ' on' : ''}" data-act="seg" data-seg="${k}">${l}</button>`).join('');
  let body = '';
  if (!S.tracks.size && seg !== 'playlists') body = emptyLibrary();
  else if (seg === 'playlists') {
    const favs = allTracks().filter((t) => t.favorite).length;
    const lists = [...S.playlists.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    body = `<div class="list">
      <div class="row" data-act="new-playlist"><span class="art ph" style="--h:220">${icon('plus')}</span><div class="meta"><div class="t1"><span>Nueva lista</span></div></div></div>
      <div class="row" data-act="open-favorites"><span class="art" style="background:linear-gradient(140deg,var(--accent),#6a3df0);display:grid;place-items:center;color:#fff">${icon('heart-fill')}</span><div class="meta"><div class="t1"><span>Favoritas</span></div><div class="t2">${plural(favs, 'canción', 'canciones')}</div></div>${icon('back', 'chev')}</div>
      ${lists.map(playlistRow).join('')}
    </div>`;
    if (!S.tracks.size) body += emptyLibrary();
  } else if (seg === 'songs') {
    const songs = sortedSongs();
    body = `${playButtons('lib')}<div class="toolbar"><span>${plural(songs.length, 'canción', 'canciones')}</span><button data-act="sort-songs">${esc(SORTS[S.settings.songSort])}${icon('down')}</button></div>`
      + trackList(songs, 'lib', 'Canciones', { type: 'songs' });
  } else if (seg === 'albums') {
    const albums = [...S.albums.values()].sort((a, b) => collator.compare(a.name, b.name));
    body = albums.length ? `<div class="grid">${albums.map(albumTile).join('')}</div>` : '<p class="note">Las canciones sin álbum en sus datos aparecen en Canciones.</p>';
  } else if (seg === 'artists') {
    const artists = [...S.artists.values()].sort((a, b) => collator.compare(a.name, b.name));
    body = `<div class="list">${artists.map((a) => `<div class="row" data-act="open-artist" data-key="${esc(a.key)}">${artHTML(a, 'round', a.name)}<div class="meta"><div class="t1"><span>${esc(a.name)}</span></div><div class="t2">${plural(a.ids.length, 'canción', 'canciones')}</div></div>${icon('back', 'chev')}</div>`).join('')}</div>`;
  }
  return { title: 'Biblioteca', html: `<h1 class="large-title">Biblioteca</h1><div class="chips">${chips}</div>${body}`, actions: ['add', 'settings'] };
};

function heroTint(artId) {
  const c = artId && artColors.get(artId);
  return c ? ` style="--tint:${c}"` : '';
}

VIEWS.album = (e) => {
  const a = S.albums.get(e.key);
  if (!a) return { title: 'Álbum', html: '<div class="empty"><h2>Este álbum ya no está en tu biblioteca</h2></div>' };
  const tracks = a.ids.map((id) => S.tracks.get(id));
  const numbered = tracks.every((t) => t.trackNo);
  const artistKey = norm(primaryArtist(a.artist)) || fold(a.artist);
  const html = `<div class="hero"${heroTint(a.artId)}>
      ${artHTML(a, 'cover big', a.name)}
      <h1>${esc(a.name)}</h1>
      <div class="sub">${S.artists.has(artistKey) ? `<button data-act="open-artist" data-key="${esc(artistKey)}">${esc(a.artist)}</button>` : esc(a.artist || 'Varios artistas')}</div>
      <div class="meta-line">${a.year ? `Álbum de ${a.year}` : 'Álbum'}</div>
      ${playButtons('v')}
    </div>
    ${trackList(tracks, 'v', a.name, { type: 'album', key: a.key }, (t, i) => ({ number: numbered ? t.trackNo : i + 1, sub: t.artist !== a.artist ? t.artist : (t.duration ? fmtTime(t.duration) : '') }))}
    <p class="list-foot">${plural(tracks.length, 'canción', 'canciones')}, ${fmtTotal(totalDuration(a.ids))}</p>`;
  return { title: a.name, html, actions: [['album-menu', a.key]] };
};

VIEWS.artist = (e) => {
  const a = S.artists.get(e.key);
  if (!a) return { title: 'Artista', html: '<div class="empty"><h2>Este artista ya no está en tu biblioteca</h2></div>' };
  const tracks = a.ids.map((id) => S.tracks.get(id));
  const popular = tracks.filter((t) => t.playCount > 0).sort((x, y) => y.playCount - x.playCount).slice(0, 5);
  const albums = [...S.albums.values()].filter((al) => al.ids.some((id) => a.ids.includes(id))).sort((x, y) => (y.year || 0) - (x.year || 0));
  const all = tracks.slice().sort((x, y) => collator.compare(x.album || '~', y.album || '~') || (x.trackNo || 0) - (y.trackNo || 0) || collator.compare(x.title, y.title));
  let html = `<div class="hero"${heroTint(a.artId)}>
      ${artHTML(a, 'cover round big', a.name)}
      <h1>${esc(a.name)}</h1>
      <div class="meta-line">${plural(tracks.length, 'canción', 'canciones')} en tu biblioteca</div>
      ${playButtons('v')}
    </div>`;
  registerList('v', all.map((t) => t.id), a.name, { type: 'artist', key: a.key });
  if (popular.length >= 3 && tracks.length > 6) html += `<div class="section-head"><h2>Lo que más escuchas</h2></div>${trackList(popular, 'pop', a.name, { type: 'artist', key: a.key })}`;
  if (albums.length) html += shelf('Álbumes', albums.map(albumTile));
  html += `<div class="section-head"><h2>Canciones</h2></div>${trackList(all, 'v', a.name, { type: 'artist', key: a.key }, (t) => ({ sub: t.album || t.artist }))}`;
  return { title: a.name, html, actions: [['artist-menu', a.key]] };
};

VIEWS.playlist = (e) => {
  const p = S.playlists.get(e.id);
  if (!p) return { title: 'Lista', html: '<div class="empty"><h2>Esta lista ya no existe</h2></div>' };
  const tracks = p.ids.map((id) => S.tracks.get(id)).filter(Boolean);
  const editing = !!e.edit;
  const rows = tracks.map((t, i) => trackRow(t, i, 'v', editing ? {
    extra: `<span class="reorder">
      <button class="icon-btn" data-act="pl-move" data-d="-1" data-i="${i}" aria-label="Subir"${i === 0 ? ' disabled' : ''}>${icon('up')}</button>
      <button class="icon-btn" data-act="pl-move" data-d="1" data-i="${i}" aria-label="Bajar"${i === tracks.length - 1 ? ' disabled' : ''}>${icon('down')}</button>
      <button class="icon-btn" data-act="pl-remove" data-i="${i}" aria-label="Quitar de la lista">${icon('close')}</button></span>`,
  } : {})).join('');
  registerList('v', tracks.map((t) => t.id), p.name, { type: 'playlist', key: p.id });
  const html = `<div class="hero">
      ${playlistArt(p, 'cover big')}
      <h1>${esc(p.name)}</h1>
      <div class="meta-line">${tracks.length ? `${plural(tracks.length, 'canción', 'canciones')}, ${fmtTotal(totalDuration(p.ids))}` : 'Lista vacía'}</div>
      ${tracks.length ? playButtons('v') : ''}
    </div>
    ${editing ? `<div class="btn-row" style="grid-template-columns:1fr"><button class="btn primary" data-act="pl-edit-done">${icon('check')}Listo</button></div>` : ''}
    <div class="list">
      ${editing ? '' : `<div class="row" data-act="pl-add" data-id="${esc(p.id)}"><span class="art ph" style="--h:220">${icon('plus')}</span><div class="meta"><div class="t1"><span>Añadir canciones</span></div></div></div>`}
      ${rows}
    </div>`;
  return { title: p.name, html, actions: [['playlist-menu', p.id]] };
};

VIEWS.favorites = () => {
  const tracks = allTracks().filter((t) => t.favorite).sort((a, b) => (b.favAt || 0) - (a.favAt || 0));
  const html = `<div class="hero">
      <span class="art cover" style="background:linear-gradient(140deg,var(--accent),#6a3df0);display:grid;place-items:center;color:#fff">${icon('heart-fill')}</span>
      <h1>Favoritas</h1>
      <div class="meta-line">${tracks.length ? plural(tracks.length, 'canción', 'canciones') : 'Toca el corazón de una canción para guardarla aquí'}</div>
      ${tracks.length ? playButtons('v') : ''}
    </div>${trackList(tracks, 'v', 'Favoritas', { type: 'favorites' })}`;
  return { title: 'Favoritas', html };
};

VIEWS.genre = (e) => {
  const g = S.genres.get(e.key);
  if (!g) return { title: 'Género', html: '<div class="empty"><h2>No hay canciones de este género</h2></div>' };
  const tracks = g.ids.map((id) => S.tracks.get(id)).sort(byAdded);
  return {
    title: g.name,
    html: `<h1 class="large-title">${esc(g.name)}</h1><p class="note" style="margin:-6px 16px 12px">${plural(tracks.length, 'canción', 'canciones')}</p>${playButtons('v')}${trackList(tracks, 'v', g.name, { type: 'genre', key: g.key })}`,
  };
};

const SMART = {
  added: { title: 'Añadido hace poco', get: () => allTracks().sort(byAdded).slice(0, 100) },
  top: { title: 'Más escuchadas', get: () => allTracks().filter((t) => t.playCount > 0).sort((a, b) => b.playCount - a.playCount).slice(0, 100) },
  recent: { title: 'Escuchado hace poco', get: () => allTracks().filter((t) => t.lastPlayedAt).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt).slice(0, 100) },
  nolyrics: { title: 'Sin letra', get: () => allTracks().filter((t) => t.lyrics !== 'found' && t.lyrics !== 'instrumental').sort(byAdded) },
};

VIEWS.list = (e) => {
  const def = SMART[e.key] || SMART.added;
  const tracks = def.get();
  let extra = '';
  if (e.key === 'nolyrics' && tracks.some((t) => t.lyrics === 'none')) {
    extra = `<div class="btn-row" style="grid-template-columns:1fr"><button class="btn" data-act="fetch-missing">${icon('lyrics')}Buscar sus letras en LRCLIB</button></div>`;
  }
  const empty = tracks.length ? '' : '<p class="note">No hay canciones aquí todavía.</p>';
  return {
    title: def.title,
    html: `<h1 class="large-title">${esc(def.title)}</h1>${tracks.length ? playButtons('v') : ''}${extra}${empty}${trackList(tracks, 'v', def.title, null, (t) => ({ sub: e.key === 'top' ? `${t.artist || 'Artista desconocido'}, ${plural(t.playCount, 'vez', 'veces')}` : null }))}`,
  };
};

VIEWS.settings = () => {
  const st = S.settings;
  const tracks = allTracks();
  const size = tracks.reduce((n, t) => n + (t.size || 0), 0);
  const missing = tracks.filter((t) => t.lyrics === 'none').length;
  const sw = (key, label, sub) => `<label class="cell"><span class="grow">${label}${sub ? `<small>${sub}</small>` : ''}</span><span class="switch"><input type="checkbox" data-setting="${key}"${st[key] ? ' checked' : ''}><span></span></span></label>`;
  const langs = [['auto', 'Detectar'], ['es', 'Español'], ['en', 'Inglés'], ['pt', 'Portugués'], ['fr', 'Francés'], ['it', 'Italiano'], ['de', 'Alemán'], ['ca', 'Catalán']];
  const folderCell = !CAN_LINK_FOLDER ? '' : S.folder
    ? `<button class="cell action" data-act="sync-folder">${icon('folder')}<span class="grow">Buscar canciones nuevas<small>Carpeta vinculada: ${esc(S.folder.name)}</small></span></button>
       <button class="cell danger" data-act="unlink-folder"><span class="grow">Desvincular la carpeta</span></button>`
    : `<button class="cell action" data-act="link-folder">${icon('folder')}<span class="grow">Vincular una carpeta<small>Al abrir la app se añaden solas las canciones nuevas de esa carpeta.</small></span></button>`;
  const html = `<h1 class="large-title">Ajustes</h1>
    <div class="group-title">Música</div>
    <div class="group">
      <button class="cell action" data-act="add-music">${icon('plus')}<span class="grow">Añadir canciones</span></button>
      ${folderCell}
    </div>
    <p class="note" style="margin:6px 32px 0">${IS_IOS ? 'En iPhone, las canciones se eligen desde la app Archivos.' : IS_ANDROID ? 'Con la app instalada, también puedes compartir canciones con Onda desde otras apps.' : 'Puedes arrastrar archivos de audio a esta ventana.'}</p>

    <div class="group-title">Letras</div>
    <div class="group">
      ${sw('autoLyrics', 'Buscar letras automáticamente', 'En LRCLIB, al añadir canciones y al ponerlas.')}
      ${sw('autoAI', 'Generar con IA si no aparecen', 'La IA escucha la canción en el propio móvil. Tarda un poco y gasta batería.')}
      <label class="cell"><span class="grow">Modelo de IA</span><select data-setting="aiModel">${Object.entries(AI_MODELS).map(([k, m]) => `<option value="${k}"${st.aiModel === k ? ' selected' : ''}>${m.label} (${m.size})</option>`).join('')}</select></label>
      <label class="cell"><span class="grow">Idioma de las canciones</span><select data-setting="aiLang">${langs.map(([k, l]) => `<option value="${k}"${st.aiLang === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <button class="cell action" data-act="fetch-missing"${missing ? '' : ' disabled'}><span class="grow">Buscar las letras que faltan</span><span class="val">${nf.format(missing)}</span></button>
    </div>
    <p class="note" style="margin:6px 32px 0">El modelo de IA se descarga una vez y después funciona sin conexión.</p>

    <div class="group-title">Apariencia</div>
    <div class="group"><div class="cell"><div class="seg grow">
      ${[['auto', 'Automática'], ['light', 'Clara'], ['dark', 'Oscura']].map(([k, l]) => `<button data-act="theme" data-v="${k}" class="${st.theme === k ? 'on' : ''}">${l}</button>`).join('')}
    </div></div></div>

    <div class="group-title">Almacenamiento</div>
    <div class="group">
      <div class="cell"><span class="grow">Canciones</span><span class="val">${plural(tracks.length, 'canción', 'canciones')}, ${fmtBytes(size)}</span></div>
      <div class="cell"><span class="grow">Espacio del dispositivo</span><span class="val" id="storage-est">…</span></div>
      <div class="cell" id="persist-cell"><span class="grow">Protección contra borrado</span><span class="val">…</span></div>
    </div>

    <div class="group-title">Copia de seguridad</div>
    <div class="group">
      <button class="cell action" data-act="export"><span class="grow">Exportar listas, favoritas y letras</span></button>
      <button class="cell action" data-act="import"><span class="grow">Importar una copia</span></button>
    </div>
    <p class="note" style="margin:6px 32px 0">La copia no incluye los archivos de audio. Si reinstalas, añade las canciones y después importa la copia.</p>

    <div class="group" style="margin-top:28px">
      <button class="cell danger" data-act="wipe"><span class="grow">Borrar toda la música</span></button>
    </div>
    <p class="note" style="margin:16px 32px 8px">Onda 1.0. Tus canciones se guardan solo en este dispositivo y no se suben a ningún sitio. Las letras vienen de LRCLIB (lrclib.net) o las genera la IA en el propio dispositivo.</p>`;
  return { title: 'Ajustes', html };
};

const AFTER = {
  search(e) {
    const input = $('#q');
    let timer = 0;
    input.addEventListener('input', () => {
      e.q = input.value;
      $('.search-field .clear').hidden = !input.value;
      clearTimeout(timer);
      timer = setTimeout(() => {
        ctxLists.clear();
        $('#results').innerHTML = searchResults(e.q);
        hydrate($('#results'));
      }, 140);
    });
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') input.blur(); });
  },
  async settings() {
    if (navigator.storage?.estimate) {
      try {
        const { usage, quota } = await navigator.storage.estimate();
        const el = $('#storage-est');
        if (el) el.textContent = `${fmtBytes(usage || 0)} usados de ${fmtBytes(quota || 0)}`;
      } catch { /* nada */ }
    }
    const cell = $('#persist-cell');
    if (cell && navigator.storage?.persisted) {
      const ok = await navigator.storage.persisted().catch(() => false);
      cell.querySelector('.val').innerHTML = ok ? 'Activada' : '<button class="btn small" data-act="persist">Activar</button>';
    } else if (cell) cell.hidden = true;
  },
};

function render() {
  const e = topEntry();
  ctxLists.clear();
  const view = (VIEWS[e.v] || VIEWS.home)(e);
  $('#view').innerHTML = view.html;
  hydrate($('#view'));
  // Barra superior
  const st = NAV.stacks[NAV.tab];
  $('#back').hidden = st.length <= 1;
  $('#topbar-title').textContent = view.title || '';
  const acts = (view.actions || []).map((a) => {
    const [name, arg] = Array.isArray(a) ? a : [a, ''];
    const ic = { add: 'plus', settings: 'sliders', 'album-menu': 'more', 'artist-menu': 'more', 'playlist-menu': 'more' }[name];
    const label = { add: 'Añadir canciones', settings: 'Ajustes' }[name] || 'Más opciones';
    const act = name === 'add' ? 'add-music' : name === 'settings' ? 'open-settings' : name;
    return `<button class="icon-btn" data-act="${act}" data-key="${esc(arg)}" data-id="${esc(arg)}" aria-label="${label}">${icon(ic)}</button>`;
  });
  $('#topbar-actions').innerHTML = acts.join('');
  for (const b of $$('#tabs button')) {
    const on = b.dataset.tab === NAV.tab;
    b.classList.toggle('on', on);
    b.setAttribute('aria-current', on ? 'page' : 'false');
    const u = b.querySelector('use');
    if (b.dataset.tab === 'home') u.setAttribute('href', on ? '#i-home-fill' : '#i-home');
  }
  updateTopbar();
  AFTER[e.v]?.(e);
}

function updateTopbar() {
  $('#topbar').classList.toggle('scrolled', window.scrollY > 36);
}
window.addEventListener('scroll', updateTopbar, { passive: true });

// ═════════════════════════ Mini reproductor y reproductor ═════════════════════════

let playerOpen = false;
let lyricsMode = false;
let viewDirty = false;

function updateMini() {
  const t = curTrack();
  const mini = $('#mini');
  mini.hidden = !t;
  document.body.classList.toggle('has-mini', !!t);
  if (!t) return;
  $('.mini-art').innerHTML = artHTML(t);
  $('.mini-title').textContent = t.title;
  $('.mini-artist').textContent = t.artist || 'Artista desconocido';
  hydrate(mini);
}

function updateControls() {
  const sh = $('.p-shuffle');
  sh.classList.toggle('on', P.shuffle);
  sh.setAttribute('aria-pressed', P.shuffle);
  const rp = $('.p-repeat');
  rp.classList.toggle('on', P.repeat !== 'off');
  rp.querySelector('use').setAttribute('href', P.repeat === 'one' ? '#i-repeat-one' : '#i-repeat');
  rp.setAttribute('aria-label', { off: 'Repetir: no', all: 'Repetir: la lista', one: 'Repetir: esta canción' }[P.repeat]);
}

function updateFav() {
  const t = curTrack();
  for (const b of $$('.p-fav')) {
    b.classList.toggle('on', !!t?.favorite);
    b.querySelector('use').setAttribute('href', t?.favorite ? '#i-heart-fill' : '#i-heart');
    b.setAttribute('aria-label', t?.favorite ? 'Quitar de Favoritas' : 'Añadir a Favoritas');
  }
}

function updatePlayerUI() {
  const t = curTrack();
  if (!t) return;
  $('.p-title').textContent = t.title;
  $('.p-artist').textContent = t.artist || 'Artista desconocido';
  $('.p-compact-title').textContent = t.title;
  $('.p-compact-artist').textContent = t.artist || 'Artista desconocido';
  $('.p-context').textContent = P.fromQueue ? 'Tu cola' : (P.ctxName || '');
  $('.p-art').innerHTML = artHTML(t, 'big');
  $('.p-compact-art').innerHTML = artHTML(t);
  hydrate($('#player'));
  updateFav();
  updateControls();
  updateProgress();
}

let seeking = false;
function updateProgress() {
  const d = curDuration();
  const c = Math.min(curTime(), d || Infinity);
  const pct = d ? (c / d) * 100 : 0;
  $('.mini-progress span').style.width = `${pct}%`;
  if (!playerOpen || seeking) return;
  const seek = $('#seek');
  seek.value = String(Math.round(pct * 10));
  seek.style.setProperty('--pct', `${pct}%`);
  $('#t-cur').textContent = fmtTime(c);
  $('#t-left').textContent = `-${fmtTime(Math.max(0, d - c))}`;
}

function openPlayer() {
  if (!P.cur || playerOpen) return;
  playerOpen = true;
  const pl = $('#player');
  pl.inert = false;
  pl.setAttribute('aria-hidden', 'false');
  pl.style.transform = '';
  pl.classList.add('open');
  document.body.classList.add('lock');
  history.pushState({ onda: 1 }, '');
  updatePlayerUI();
  setLyricsMode(lyricsMode);
  updateThemeColor();
}

function closePlayer() {
  if (!playerOpen) return Promise.resolve();
  return new Promise((resolve) => {
    playerCloseResolvers.push(resolve);
    expectBack++;
    history.back();
    setTimeout(() => { if (playerOpen) closePlayerNow(); }, 500);
  });
}
const playerCloseResolvers = [];
function closePlayerNow() {
  if (!playerOpen) return false;
  playerOpen = false;
  const pl = $('#player');
  pl.classList.remove('open');
  pl.style.transform = '';
  pl.inert = true;
  pl.setAttribute('aria-hidden', 'true');
  if (!sheet) document.body.classList.remove('lock');
  stopLyricsLoop();
  updateThemeColor();
  if (viewDirty) { viewDirty = false; render(); }
  playerCloseResolvers.splice(0).forEach((r) => r());
  return true;
}

// Deslizar hacia abajo para cerrar.
(() => {
  const pl = $('#player');
  let y0 = null;
  let dy = 0;
  let t0 = 0;
  pl.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || sheet) return;
    const target = e.target;
    if (target.closest('#seek') || target.closest('.p-controls')) return;
    const ly = target.closest('.p-lyrics');
    if (ly && ly.scrollTop > 2) return;
    y0 = e.touches[0].clientY;
    dy = 0;
    t0 = Date.now();
  }, { passive: true });
  pl.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (dy > 8) {
      pl.classList.add('dragging');
      pl.style.transform = `translateY(${dy}px)`;
    }
  }, { passive: true });
  const end = () => {
    if (y0 == null) return;
    pl.classList.remove('dragging');
    const fast = dy > 60 && Date.now() - t0 < 260;
    if (dy > 140 || fast) closePlayer();
    else pl.style.transform = '';
    y0 = null;
  };
  pl.addEventListener('touchend', end);
  pl.addEventListener('touchcancel', end);
})();

// Barra de progreso
(() => {
  const seek = $('#seek');
  const preview = () => {
    const d = curDuration();
    const c = (Number(seek.value) / 1000) * d;
    seek.style.setProperty('--pct', `${Number(seek.value) / 10}%`);
    $('#t-cur').textContent = fmtTime(c);
    $('#t-left').textContent = `-${fmtTime(Math.max(0, d - c))}`;
  };
  seek.addEventListener('input', () => { seeking = true; preview(); });
  seek.addEventListener('change', () => {
    seeking = false;
    seekTo((Number(seek.value) / 1000) * curDuration());
    if (lyricsMode) syncLyrics(true);
  });
})();

// ─── Letra en el reproductor ───

let lyLines = null;
let lyActive = -1;
let lyOffset = 0;
let lyUserScroll = 0;
let lyRAF = 0;
let lyRenderToken = 0;

function setLyricsMode(on) {
  lyricsMode = on;
  $('.p-inner').classList.toggle('lyrics-mode', on);
  $('.p-lyrics').hidden = !on;
  $('.p-compact').hidden = !on;
  $('.p-lyrics-btn').classList.toggle('on', on);
  $('.p-lyrics-btn').setAttribute('aria-pressed', on);
  if (on) renderLyrics(); else stopLyricsLoop();
}

function jobHTML(job) {
  if (job.kind === 'lrclib') return '<div class="ly-empty"><div class="progress-ring"></div><p>Buscando la letra en LRCLIB…</p></div>';
  let text = 'Preparando…';
  let pct = null;
  if (job.phase === 'decode') text = 'Preparando el audio…';
  else if (job.phase === 'load') text = 'Cargando la IA…';
  else if (job.phase === 'download') {
    pct = job.progress || 0;
    text = `Descargando la IA (solo la primera vez)${job.total ? `: ${fmtBytes(job.loaded || 0)} de ${fmtBytes(job.total)}` : '…'}`;
  } else if (job.phase === 'transcribe') {
    pct = job.progress || 0;
    text = `Escuchando la canción: ${Math.round(pct)} %`;
  }
  return `<div class="ly-empty">${pct == null ? '<div class="progress-ring"></div>' : `<div class="bar"><span style="width:${pct}%"></span></div>`}
    <p>${esc(text)}</p><button class="btn small" data-act="ly-cancel">Cancelar</button></div>`;
}

function noLyricsHTML(t) {
  const notFound = t.lyrics === 'notfound';
  const model = AI_MODELS[S.settings.aiModel] || AI_MODELS.tiny;
  return `<div class="ly-empty">
    <h3>Sin letra</h3>
    <p>${notFound ? 'No está en LRCLIB. Puedes generarla con la IA del móvil o escribirla tú.' : 'Búscala en LRCLIB o genérala con la IA del móvil.'}</p>
    <button class="btn${notFound ? '' : ' primary'}" data-act="ly-fetch">${icon('search')}Buscar la letra</button>
    <button class="btn${notFound ? ' primary' : ''}" data-act="ly-ai">${icon('sparkle')}Generar con IA</button>
    <button class="btn" data-act="ly-edit">${icon('edit')}Escribir la letra</button>
    <p style="font-size:13px;margin-top:6px">La primera vez se descarga el modelo de IA (${model.size}).</p>
  </div>`;
}

function sourceText(rec) {
  if (rec.source === 'lrclib') return 'Letra de LRCLIB';
  if (rec.source === 'embedded') return 'Letra incluida en el archivo';
  if (rec.source === 'manual') return 'Letra añadida por ti';
  if (rec.source === 'ai') return `Transcrita con Whisper (${(AI_MODELS[rec.model] || AI_MODELS.tiny).label.toLowerCase()})`;
  return '';
}

async function renderLyrics() {
  const box = $('.p-lyrics');
  const id = P.cur;
  if (!id || !lyricsMode) return;
  const token = ++lyRenderToken;
  const t = S.tracks.get(id);
  const job = jobs.get(id);
  const rec = job ? null : await getLyricsRec(id);
  if (token !== lyRenderToken || P.cur !== id) return;
  lyLines = null;
  lyActive = -1;
  const parsed = !job && rec && !rec.instrumental ? parseLRC(rec.lrc || rec.plain) : null;
  box.classList.toggle('is-empty', !parsed);
  if (job) { box.innerHTML = jobHTML(job); return; }
  if (rec && rec.instrumental) { box.innerHTML = '<div class="ly-empty"><h3>Instrumental</h3><p>Esta canción no tiene letra.</p></div>'; return; }
  if (!parsed) { box.innerHTML = noLyricsHTML(t); return; }
  const tag = rec.source === 'ai' ? `<div class="ly-tag">${icon('sparkle')}Generada con IA, puede tener errores</div>` : '';
  const foot = `<div class="ly-source">${esc(sourceText(rec))}${rec.offset ? `. Ajuste: ${rec.offset > 0 ? '+' : ''}${nf1.format(rec.offset)} s` : ''}</div>`;
  if (parsed.synced) {
    lyLines = parsed.synced;
    lyOffset = rec.offset || 0;
    box.innerHTML = tag + parsed.synced.map((l) => (l.text
      ? `<button class="ly" data-act="ly-seek" data-t="${l.t}">${esc(l.text)}</button>`
      : `<span class="ly gap" data-t="${l.t}" aria-hidden="true">•••</span>`)).join('') + foot;
    box.scrollTop = 0;
    syncLyrics(true);
    startLyricsLoop();
  } else {
    box.innerHTML = `${tag}<p class="ly-plain">${esc(parsed.plain)}</p>${foot}`;
    box.scrollTop = 0;
  }
}

function syncLyrics(force = false) {
  if (!lyLines || !lyricsMode || !playerOpen) return;
  const t = curTime() + lyOffset + 0.12;
  let lo = 0;
  let hi = lyLines.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (lyLines[mid].t <= t) lo = mid + 1; else hi = mid; }
  const i = lo - 1;
  if (i === lyActive && !force) return;
  const els = $$('.p-lyrics [data-t]');
  if (els[lyActive]) els[lyActive].classList.remove('on');
  lyActive = i;
  const el = els[i];
  if (el) el.classList.add('on');
  if (Date.now() - lyUserScroll > 3500) {
    const box = $('.p-lyrics');
    const target = el || els[0];
    if (target) {
      const y = el ? el.offsetTop - box.clientHeight * 0.3 : 0;
      box.scrollTo({ top: Math.max(0, y), behavior: force ? 'auto' : 'smooth' });
    }
  }
}

function startLyricsLoop() {
  if (lyRAF || !lyLines || !lyricsMode || !playerOpen || audio.paused) return;
  const tick = () => {
    if (!lyLines || !lyricsMode || !playerOpen || audio.paused) { lyRAF = 0; return; }
    syncLyrics();
    lyRAF = requestAnimationFrame(tick);
  };
  lyRAF = requestAnimationFrame(tick);
}
function stopLyricsLoop() { if (lyRAF) cancelAnimationFrame(lyRAF); lyRAF = 0; }

for (const ev of ['touchstart', 'wheel']) {
  $('.p-lyrics').addEventListener(ev, () => { lyUserScroll = Date.now(); }, { passive: true });
}

// ═════════════════════════ Hojas (menús y formularios) ═════════════════════════

let sheet = null;
let lyricSheetId = null;

function openSheet(html, { onClose } = {}) {
  lyricSheetId = null;
  if (sheet) {
    sheet.el.querySelector('.sheet-content').innerHTML = html;
    sheet.onClose = onClose || sheet.onClose;
    hydrate(sheet.el);
    return sheet.el;
  }
  const el = document.createElement('div');
  el.className = `sheet-wrap${playerOpen ? ' dark' : ''}`;
  el.innerHTML = `<div class="sheet-backdrop" data-act="sheet-cancel"></div>
    <div class="sheet" role="dialog" aria-modal="true"><div class="grabber"></div><div class="sheet-content">${html}</div></div>`;
  $('#sheet-root').append(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('open')));
  sheet = { el, onClose, resolvers: [] };
  history.pushState({ onda: 1 }, '');
  document.body.classList.add('lock');
  hydrate(el);
  return el;
}

function closeSheet() {
  if (!sheet) return Promise.resolve();
  return new Promise((resolve) => {
    sheet.resolvers.push(resolve);
    if (sheet.closing) return;
    sheet.closing = true;
    expectBack++;
    history.back();
    setTimeout(() => { if (sheet && sheet.closing) closeSheetNow(); }, 500);
  });
}

function closeSheetNow() {
  const s = sheet;
  if (!s) return false;
  sheet = null;
  lyricSheetId = null;
  s.el.classList.remove('open');
  setTimeout(() => s.el.remove(), 340);
  if (!playerOpen) document.body.classList.remove('lock');
  try { s.onClose?.(); } catch { /* nada */ }
  s.resolvers.forEach((r) => r());
  return true;
}

function sheetHead(t) {
  return `<div class="sheet-head">${artHTML(t)}<div class="grow"><h3>${esc(t.title)}</h3><p>${esc(t.artist || 'Artista desconocido')}</p></div></div>`;
}
function sheetItem(ic, label, act, data = {}, cls = '') {
  const attrs = Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  return `<button class="sheet-item ${cls}" data-act="${act}"${attrs}>${icon(ic)}<span>${esc(label)}</span></button>`;
}

let confirmResolve = null;
function confirmSheet({ title, text, yes, danger = true }) {
  return new Promise((resolve) => {
    confirmResolve = resolve;
    openSheet(`<div class="confirm-text"><p><strong>${esc(title)}</strong></p>${text ? `<p class="muted">${esc(text)}</p>` : ''}</div>
      <div class="actions"><button class="btn" data-act="sheet-cancel">Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" data-act="confirm-yes">${esc(yes)}</button></div>`,
    { onClose: () => { if (confirmResolve) { confirmResolve(false); confirmResolve = null; } } });
  });
}

function openTrackMenu(id, listKey) {
  const t = S.tracks.get(id);
  if (!t) return;
  const e = topEntry();
  const inPlaylist = e.v === 'playlist' && listKey === 'v' && S.playlists.has(e.id);
  const albumKey = t.album ? `${norm(t.albumArtist || primaryArtist(t.artist))}|${norm(t.album) || fold(t.album)}` : null;
  const items = [
    sheetItem('play-next', 'Reproducir a continuación', 'tm-next', { id }),
    sheetItem('queue', 'Añadir a la cola', 'tm-queue', { id }),
    sheetItem('list-plus', 'Añadir a una lista', 'tm-playlist', { id }),
    sheetItem(t.favorite ? 'heart-fill' : 'heart', t.favorite ? 'Quitar de Favoritas' : 'Añadir a Favoritas', 'tm-fav', { id }),
    albumKey && S.albums.has(albumKey) ? sheetItem('disc', 'Ir al álbum', 'tm-album', { key: albumKey }) : '',
    t.artist ? sheetItem('person', 'Ir al artista', 'tm-artist', { key: norm(primaryArtist(t.artist)) || fold(primaryArtist(t.artist)) }) : '',
    sheetItem('lyrics', 'Ver la letra', 'tm-lyrics', { id }),
    sheetItem('edit', 'Editar información', 'tm-edit', { id }),
    inPlaylist ? sheetItem('close', 'Quitar de esta lista', 'tm-remove-pl', { i: (ctxLists.get('v')?.ids || []).indexOf(id) }) : '',
    sheetItem('trash', 'Eliminar de la biblioteca', 'tm-delete', { id }, 'danger'),
  ];
  openSheet(sheetHead(t) + `<div class="sheet-body">${items.join('')}</div>`);
}

function openPlaylistPicker(ids) {
  const lists = [...S.playlists.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  pickerIds = ids;
  openSheet(`<div class="sheet-head"><div class="grow"><h3>Añadir a una lista</h3><p>${plural(ids.length, 'canción', 'canciones')}</p></div></div>
    <div class="sheet-body">
      ${sheetItem('plus', 'Nueva lista', 'pl-new-with')}
      ${lists.map((p) => sheetItem('list-plus', p.name, 'add-to-pl', { pl: p.id })).join('')}
    </div>`);
}
let pickerIds = [];

async function addToPlaylist(pid, ids) {
  const p = S.playlists.get(pid);
  if (!p) return;
  const fresh = ids.filter((id) => !p.ids.includes(id));
  if (!fresh.length) { toast(`Ya estaba en «${p.name}»`); return; }
  p.ids.push(...fresh);
  p.updatedAt = Date.now();
  await DB.put('playlists', p);
  toast(fresh.length === 1 ? `Añadida a «${p.name}»` : `${plural(fresh.length, 'canción añadida', 'canciones añadidas')} a «${p.name}»`);
}

function nameSheet({ title, value = '', button, form }) {
  openSheet(`<div class="sheet-head"><div class="grow"><h3>${esc(title)}</h3></div></div>
    <form data-form="${form}" class="pad">
      <label class="field"><span>Nombre</span><input name="name" value="${esc(value)}" maxlength="80" autocomplete="off" required></label>
      <div class="actions" style="padding:0"><button type="button" class="btn" data-act="sheet-cancel">Cancelar</button><button class="btn primary">${esc(button)}</button></div>
    </form>`);
  setTimeout(() => { const i = $('.sheet input[name="name"]'); if (i) { i.focus(); i.select(); } }, 350);
}

async function createPlaylist(name, ids = []) {
  const p = { id: uid(), name: name.trim() || 'Nueva lista', ids: ids.slice(), createdAt: Date.now(), updatedAt: Date.now() };
  S.playlists.set(p.id, p);
  await DB.put('playlists', p);
  return p;
}

function editInfoSheet(id) {
  const t = S.tracks.get(id);
  if (!t) return;
  const f = (name, label, value, type = 'text') => `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value ?? '')}" autocomplete="off"${type === 'number' ? ' inputmode="numeric"' : ''}></label>`;
  openSheet(`${sheetHead(t)}<div class="sheet-body"><form data-form="edit-info" data-id="${esc(id)}" class="pad">
    ${f('title', 'Título', t.title)}
    ${f('artist', 'Artista', t.artist)}
    ${f('album', 'Álbum', t.album)}
    ${f('albumArtist', 'Artista del álbum', t.albumArtist)}
    ${f('genre', 'Género', t.genre)}
    ${f('year', 'Año', t.year || '', 'number')}
    ${f('trackNo', 'Número de pista', t.trackNo || '', 'number')}
    <div class="actions" style="padding:0"><button type="button" class="btn" data-act="sheet-cancel">Cancelar</button><button class="btn primary">Guardar</button></div>
  </form></div>`);
}

async function editLyricsSheet(id) {
  const t = S.tracks.get(id);
  if (!t) return;
  const rec = await getLyricsRec(id);
  const text = rec ? (rec.lrc || rec.plain || '') : '';
  openSheet(`${sheetHead(t)}<div class="sheet-body"><form data-form="edit-lyrics" data-id="${esc(id)}" class="pad">
    <label class="field"><span>Letra</span><textarea name="text" spellcheck="false" placeholder="Pega aquí la letra">${esc(text)}</textarea></label>
    <p class="note" style="margin:0 4px 12px">Si cada línea empieza con su tiempo, como [01:23.45], la letra irá sincronizada.</p>
    <div class="actions" style="padding:0"><button type="button" class="btn" data-act="sheet-cancel">Cancelar</button><button class="btn primary">Guardar</button></div>
  </form></div>`);
}

let lyricResults = [];
function lyricSearchSheet(id, q) {
  const t = S.tracks.get(id);
  if (!t) return;
  const query = q ?? [t.artist, t.title].filter(Boolean).join(' ');
  openSheet(`${sheetHead(t)}<div class="sheet-body"><form data-form="ly-search" data-id="${esc(id)}" class="pad">
      <label class="field"><span>Buscar en LRCLIB</span><input name="q" type="search" value="${esc(query)}" autocomplete="off" enterkeyhint="search"></label>
      <button class="btn primary" style="width:100%">${icon('search')}Buscar</button>
    </form><div id="ly-results"></div></div>`);
  if (query) runLyricSearch(id, query);
}

async function runLyricSearch(id, q) {
  const box = $('#ly-results');
  if (!box) return;
  box.innerHTML = '<p class="note">Buscando…</p>';
  try {
    lyricResults = await searchLyrics(q);
    if (!lyricResults.length) { box.innerHTML = '<p class="note">No hay resultados. Prueba solo con el título.</p>'; return; }
    box.innerHTML = `<div class="list">${lyricResults.map((r, i) => `<div class="row no-art" data-act="ly-pick" data-i="${i}" data-id="${esc(id)}">
      <div class="meta"><div class="t1"><span>${esc(r.trackName || r.name)}</span></div>
      <div class="t2"><span>${esc(r.artistName || '')}${r.albumName ? `, ${esc(r.albumName)}` : ''}${r.duration ? `, ${fmtTime(r.duration)}` : ''}${r.syncedLyrics ? ', sincronizada' : r.instrumental ? ', instrumental' : ''}</span></div></div></div>`).join('')}</div>`;
  } catch {
    box.innerHTML = '<p class="note">No se ha podido conectar con LRCLIB.</p>';
  }
}

let lyricSheetToken = 0;
async function openLyricsSheet(id) {
  const t = S.tracks.get(id);
  if (!t) return;
  const token = ++lyricSheetToken;
  const job = jobs.get(id);
  const rec = await getLyricsRec(id);
  const parsed = rec ? parseLRC(rec.lrc || rec.plain) : null;
  let body;
  if (job) body = `<p class="note">${job.kind === 'lrclib' ? 'Buscando la letra…' : 'Generando la letra con IA…'}</p>`;
  else if (rec?.instrumental) body = '<p class="note">Instrumental: esta canción no tiene letra.</p>';
  else if (parsed) body = `<p class="pad" style="white-space:pre-wrap;line-height:1.5;margin:0">${esc(parsed.plain)}</p><p class="note" style="margin-bottom:8px">${esc(sourceText(rec))}</p>`;
  else body = '<p class="note">Esta canción aún no tiene letra.</p>';
  const html = `${sheetHead(t)}<div class="sheet-body">${body}<div class="sheet-sep"></div>
    ${sheetItem('search', parsed ? 'Buscar otra letra' : 'Buscar la letra', 'ly-search', { id })}
    ${sheetItem('sparkle', 'Generar con IA', 'ly-ai', { id })}
    ${sheetItem('edit', parsed ? 'Editar la letra' : 'Escribir la letra', 'ly-edit', { id })}
    ${rec ? sheetItem('trash', 'Borrar la letra', 'ly-delete', { id }, 'danger') : ''}
  </div>`;
  if (token !== lyricSheetToken) return;
  openSheet(html);
  lyricSheetId = id;
}

async function lyricsOptions() {
  const id = P.cur;
  if (!id) return;
  const rec = await getLyricsRec(id);
  const synced = rec && rec.lrc;
  const off = rec?.offset || 0;
  openSheet(`${sheetHead(S.tracks.get(id))}<div class="sheet-body">
    ${sheetItem('search', rec ? 'Buscar otra letra' : 'Buscar la letra', 'ly-search', { id })}
    ${sheetItem('sparkle', 'Generar con IA', 'ly-ai', { id })}
    ${sheetItem('edit', rec ? 'Editar la letra' : 'Escribir la letra', 'ly-edit', { id })}
    ${synced ? sheetItem('clock', `Adelantar la letra 0,5 s${off ? ` (ahora ${off > 0 ? '+' : ''}${nf1.format(off)} s)` : ''}`, 'ly-offset', { d: 0.5 }) : ''}
    ${synced ? sheetItem('clock', 'Retrasar la letra 0,5 s', 'ly-offset', { d: -0.5 }) : ''}
    ${rec ? sheetItem('trash', 'Borrar la letra', 'ly-delete', { id }, 'danger') : ''}
  </div>`);
}

function queueSheet() {
  const t = curTrack();
  if (!t) return;
  const upNext = P.upNext.map((id) => S.tracks.get(id)).filter(Boolean);
  const after = [];
  for (let i = P.idx + 1; i < P.ctx.length && after.length < 80; i++) { const x = S.tracks.get(P.ctx[i]); if (x) after.push([i, x]); }
  const row = (x, extra, act, data) => `<div class="row" data-act="${act}" ${data}>${artHTML(x)}<div class="meta"><div class="t1"><span>${esc(x.title)}</span></div><div class="t2"><span>${esc(x.artist || 'Artista desconocido')}</span></div></div>${extra}</div>`;
  openSheet(`<div class="sheet-head"><div class="grow"><h3>Cola</h3><p>${P.shuffle ? 'Aleatorio activado' : 'En orden'}${P.repeat !== 'off' ? (P.repeat === 'one' ? ', repitiendo esta canción' : ', repitiendo') : ''}</p></div></div>
    <div class="sheet-body">
      <div class="q-label">Sonando</div>
      <div class="list">${row(t, '', 'sheet-cancel', '')}</div>
      ${upNext.length ? `<div class="section-head" style="margin:16px 16px 4px"><span class="q-label" style="margin:0">En tu cola</span><button data-act="q-clear" style="font-size:15px">Vaciar</button></div>
        <div class="list">${upNext.map((x, i) => row(x, `<button class="icon-btn more" data-act="q-remove" data-i="${i}" aria-label="Quitar de la cola">${icon('close')}</button>`, 'q-play-up', `data-i="${i}"`)).join('')}</div>` : ''}
      ${after.length ? `<div class="q-label">${P.ctxName ? `A continuación de ${esc(P.ctxName)}` : 'A continuación'}</div>
        <div class="list">${after.map(([i, x]) => row(x, '', 'q-play', `data-i="${i}"`)).join('')}</div>` : ''}
      ${!upNext.length && !after.length ? '<p class="note">No hay más canciones en la cola.</p>' : ''}
    </div>`);
}

function sortSheet() {
  openSheet(`<div class="sheet-head"><div class="grow"><h3>Ordenar canciones</h3></div></div><div class="sheet-body">
    ${Object.entries(SORTS).map(([k, l]) => sheetItem(S.settings.songSort === k ? 'check' : 'text', l, 'set-sort', { sort: k })).join('')}
  </div>`);
}

function collectionMenu(kind, key) {
  let ids = [];
  let name = '';
  if (kind === 'album') { const a = S.albums.get(key); if (!a) return; ids = a.ids; name = a.name; }
  if (kind === 'artist') { const a = S.artists.get(key); if (!a) return; ids = a.ids; name = a.name; }
  collectionIds = ids;
  openSheet(`<div class="sheet-head"><div class="grow"><h3>${esc(name)}</h3><p>${plural(ids.length, 'canción', 'canciones')}</p></div></div><div class="sheet-body">
    ${sheetItem('play-next', 'Reproducir a continuación', 'col-next')}
    ${sheetItem('queue', 'Añadir a la cola', 'col-queue')}
    ${sheetItem('list-plus', 'Añadir a una lista', 'col-playlist')}
    ${kind === 'album' ? sheetItem('trash', 'Eliminar el álbum de la biblioteca', 'col-delete', {}, 'danger') : ''}
  </div>`);
}
let collectionIds = [];

function playlistMenu(id) {
  const p = S.playlists.get(id);
  if (!p) return;
  openSheet(`<div class="sheet-head"><div class="grow"><h3>${esc(p.name)}</h3><p>${plural(p.ids.length, 'canción', 'canciones')}</p></div></div><div class="sheet-body">
    ${sheetItem('plus', 'Añadir canciones', 'pl-add', { id })}
    ${p.ids.length > 1 ? sheetItem('text', 'Ordenar canciones', 'pl-edit', { id }) : ''}
    ${p.ids.length ? sheetItem('play-next', 'Reproducir a continuación', 'pl-next', { id }) : ''}
    ${sheetItem('edit', 'Cambiar el nombre', 'pl-rename', { id })}
    ${sheetItem('trash', 'Eliminar la lista', 'pl-delete', { id }, 'danger')}
  </div>`);
}

let pickSel = new Set();
let pickPid = null;
function songPicker(pid) {
  const p = S.playlists.get(pid);
  if (!p) return;
  pickPid = pid;
  pickSel = new Set();
  const songs = sortedSongs('added').filter((t) => !p.ids.includes(t.id));
  openSheet(`<div class="sheet-head"><div class="grow"><h3>Añadir a «${esc(p.name)}»</h3><p id="pick-count">Elige canciones</p></div>
      <button class="btn small primary" data-act="pick-done">Añadir</button></div>
    <div class="pad" style="padding-bottom:4px"><label class="search-field">${icon('search')}<input id="pick-q" type="search" placeholder="Buscar" autocomplete="off"></label></div>
    <div class="sheet-body"><div class="list" id="pick-list">${songs.length ? songs.map((t) => `<div class="row check" data-act="pick-toggle" data-id="${t.id}" data-s="${esc(trackSearchText(t))}">${artHTML(t)}<div class="meta"><div class="t1"><span>${esc(t.title)}</span></div><div class="t2"><span>${esc(t.artist || 'Artista desconocido')}</span></div></div><span class="tick">${icon('check')}</span></div>`).join('') : '<p class="note">Todas tus canciones ya están en esta lista.</p>'}</div></div>`);
  $('#pick-q').addEventListener('input', (e) => {
    const q = fold(e.target.value).trim();
    for (const r of $$('#pick-list .row')) r.hidden = !!q && !q.split(/\s+/).every((w) => r.dataset.s.includes(w));
  });
}

// ═════════════════════════ Acciones ═════════════════════════

async function toggleFavorite(id) {
  const t = S.tracks.get(id);
  if (!t) return;
  t.favorite = !t.favorite;
  t.favAt = t.favorite ? Date.now() : 0;
  await DB.put('tracks', t);
  toast(t.favorite ? 'Añadida a Favoritas' : 'Quitada de Favoritas', { ms: 1600 });
  if (P.cur === id) updateFav();
  if (!playerOpen) render(); else viewDirty = true;
}

async function deleteTracks(ids) {
  const wasPlaying = !audio.paused;
  const curGone = ids.includes(P.cur);
  for (const id of ids) {
    const t = S.tracks.get(id);
    if (!t) continue;
    dropFromQueue(id);
    await DB.batch(['tracks', 'files', 'lyrics'], (s) => { s('tracks').delete(id); s('files').delete(id); s('lyrics').delete(id); });
    S.tracks.delete(id);
    S.keys.delete(t.key);
    lyricsMem.delete(id);
    S.lyricsIndex.delete(id);
    searchStr.delete(id);
    for (const p of S.playlists.values()) {
      if (p.ids.includes(id)) { p.ids = p.ids.filter((x) => x !== id); await DB.put('playlists', p); }
    }
    if (t.artId && !allTracks().some((x) => x.artId === t.artId)) {
      await DB.del('art', t.artId).catch(() => {});
      artColors.delete(t.artId);
      const cached = artCache.get(t.artId);
      artCache.delete(t.artId);
      cached?.then((u) => { if (u) { URL.revokeObjectURL(u.thumb); URL.revokeObjectURL(u.full); } });
    }
  }
  if (curGone) {
    const nextId = P.upNext[0] || P.ctx[P.idx + 1] || P.ctx[0];
    if (nextId && S.tracks.has(nextId)) {
      if (P.upNext[0] === nextId) { P.upNext.shift(); P.fromQueue = true; } else { P.idx = P.ctx.indexOf(nextId); P.fromQueue = false; }
      await loadAndPlay(nextId, { autoplay: wasPlaying });
    } else stopPlayer();
  }
  rebuild();
  render();
  saveQueueSoon();
}

async function saveInfo(id, data) {
  const t = S.tracks.get(id);
  if (!t) return;
  const before = `${t.title}|${t.artist}`;
  t.title = data.title.trim() || t.title;
  t.artist = data.artist.trim();
  t.album = data.album.trim();
  t.albumArtist = data.albumArtist.trim();
  t.genre = data.genre.trim();
  t.year = parseInt(data.year, 10) || null;
  t.trackNo = parseInt(data.trackNo, 10) || null;
  searchStr.delete(id);
  await DB.put('tracks', t);
  rebuild();
  toast('Información guardada');
  if (P.cur === id) { updatePlayerUI(); updateMini(); setMediaSession(t); }
  if (before !== `${t.title}|${t.artist}` && t.lyrics === 'notfound') {
    t.lyrics = 'none';
    await DB.put('tracks', t);
    if (S.settings.autoLyrics) queueLyrics([id], true);
  }
}

async function exportBackup() {
  const lyr = await DB.entries('lyrics');
  const keyOf = (id) => S.tracks.get(id)?.key;
  const data = {
    app: 'onda',
    version: 1,
    exportedAt: new Date().toISOString(),
    tracks: allTracks().map((t) => ({
      key: t.key, title: t.title, artist: t.artist, album: t.album, albumArtist: t.albumArtist, genre: t.genre,
      year: t.year, trackNo: t.trackNo, favorite: t.favorite, favAt: t.favAt, playCount: t.playCount, lastPlayedAt: t.lastPlayedAt,
    })),
    lyrics: Object.fromEntries(lyr.filter(([id]) => keyOf(id)).map(([id, rec]) => [keyOf(id), rec])),
    playlists: [...S.playlists.values()].map((p) => ({ name: p.name, keys: p.ids.map(keyOf).filter(Boolean), createdAt: p.createdAt })),
  };
  const date = new Date().toISOString().slice(0, 10);
  const name = `onda-copia-${date}.json`;
  const file = new File([JSON.stringify(data)], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Copia de Onda' });
      return;
    }
  } catch (e) {
    if (e.name === 'AbortError') return;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Copia exportada');
}

async function importBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { toast('El archivo no es una copia de Onda'); return; }
  if (!data || data.app !== 'onda') { toast('El archivo no es una copia de Onda'); return; }
  const byKey = new Map(allTracks().map((t) => [t.key, t]));
  let matched = 0;
  for (const x of data.tracks || []) {
    const t = byKey.get(x.key);
    if (!t) continue;
    matched++;
    for (const k of ['title', 'artist', 'album', 'albumArtist', 'genre', 'year', 'trackNo']) if (x[k] !== undefined && x[k] !== null && x[k] !== '') t[k] = x[k];
    t.favorite = !!x.favorite || t.favorite;
    t.favAt = x.favAt || t.favAt;
    t.playCount = Math.max(t.playCount || 0, x.playCount || 0);
    t.lastPlayedAt = Math.max(t.lastPlayedAt || 0, x.lastPlayedAt || 0);
    searchStr.delete(t.id);
    await DB.put('tracks', t);
  }
  for (const [key, rec] of Object.entries(data.lyrics || {})) {
    const t = byKey.get(key);
    if (t && rec && t.lyrics !== 'found') await setLyricsRec(t.id, rec);
  }
  let lists = 0;
  for (const p of data.playlists || []) {
    const ids = (p.keys || []).map((k) => byKey.get(k)?.id).filter(Boolean);
    const existing = [...S.playlists.values()].find((x) => x.name === p.name);
    if (existing) {
      const fresh = ids.filter((id) => !existing.ids.includes(id));
      existing.ids.push(...fresh);
      existing.updatedAt = Date.now();
      await DB.put('playlists', existing);
    } else await createPlaylist(p.name, ids);
    lists++;
  }
  rebuild();
  render();
  const missing = (data.tracks || []).length - matched;
  toast(`Copia importada: ${plural(matched, 'canción reconocida', 'canciones reconocidas')}, ${plural(lists, 'lista', 'listas')}${missing ? `. Faltan ${nf.format(missing)}: añádelas y vuelve a importar` : ''}`, { ms: 6000 });
}

async function wipeAll() {
  stopPlayer();
  cancelAI();
  for (const s of ['tracks', 'files', 'art', 'lyrics', 'playlists']) await DB.clear(s);
  await DB.del('kv', 'queue').catch(() => {});
  await DB.del('kv', 'recent').catch(() => {});
  S.tracks.clear(); S.keys.clear(); S.playlists.clear(); S.lyricsIndex.clear(); S.recent = [];
  artColors.clear(); artCache.clear(); searchStr.clear(); lyricsMem.clear();
  Object.assign(P, { ctx: [], orig: [], idx: -1, upNext: [], cur: null, fromQueue: false, ctxName: '', ctxRef: null });
  rebuild();
  NAV.stacks.home.length = 1; NAV.stacks.library.length = 1; NAV.stacks.search.length = 1;
  render();
  toast('Se ha borrado toda la música');
}

function listFrom(el) { return ctxLists.get(el.dataset.list) || { ids: [], name: '' }; }

const ACTIONS = {
  'play'(el) {
    unlockAudio();
    const L = listFrom(el);
    const i = Number(el.dataset.i);
    if (P.cur && L.ids[i] === P.cur && audio.src.startsWith('blob:')) {
      if (audio.paused) { unlocked = true; audio.play().catch(() => {}); } else openPlayer();
      return;
    }
    playContext(L.ids, i, L.name, L.ref);
  },
  'play-all'(el) { unlockAudio(); const L = listFrom(el); playContext(L.ids, 0, L.name, L.ref, { shuffle: false }); },
  'shuffle-all'(el) { unlockAudio(); const L = listFrom(el); playContext(L.ids, 0, L.name, L.ref, { shuffle: true }); },
  'shuffle-everything'() { unlockAudio(); playContext(sortedSongs('added').map((t) => t.id), 0, 'Toda tu música', { type: 'songs' }, { shuffle: true }); },
  'track-menu'(el) { openTrackMenu(el.dataset.id, el.dataset.list); },
  'open-album'(el) { go({ v: 'album', key: el.dataset.key }); },
  'open-artist'(el) { go({ v: 'artist', key: el.dataset.key }); },
  'open-playlist'(el) { go({ v: 'playlist', id: el.dataset.id }); },
  'open-favorites'() { go({ v: 'favorites' }); },
  'open-genre'(el) { go({ v: 'genre', key: el.dataset.key }); },
  'open-list'(el) { go({ v: 'list', key: el.dataset.key }); },
  'open-settings'() { go({ v: 'settings' }); },
  'add-music'() { $('#file-input').click(); },
  'link-folder'() { linkFolder(); },
  'sync-folder'() { syncFolder(true); },
  async 'unlink-folder'() {
    S.folder = null;
    S.folderNeedsPermission = false;
    await DB.del('kv', 'folder').catch(() => {});
    render();
    toast('Carpeta desvinculada. Las canciones siguen en la app');
  },
  'seg'(el) { topEntry().seg = el.dataset.seg; render(); },
  'seg-jump'(el) {
    NAV.stacks.library.length = 1;
    NAV.stacks.library[0].seg = el.dataset.seg;
    switchTab('library');
  },
  'sort-songs'() { sortSheet(); },
  async 'set-sort'(el) { S.settings.songSort = el.dataset.sort; saveSettings(); await closeSheet(); render(); },
  'new-playlist'() { nameSheet({ title: 'Nueva lista', button: 'Crear', form: 'new-pl', value: `Mi lista ${S.playlists.size + 1}` }); },
  'pl-new-with'() { nameSheet({ title: 'Nueva lista', button: 'Crear y añadir', form: 'new-pl-with', value: `Mi lista ${S.playlists.size + 1}` }); },
  async 'add-to-pl'(el) { await closeSheet(); await addToPlaylist(el.dataset.pl, pickerIds); },
  'playlist-menu'(el) { playlistMenu(el.dataset.id); },
  async 'pl-add'(el) { const id = el.dataset.id; if (sheet) await closeSheet(); songPicker(id); },
  async 'pl-edit'(el) { await closeSheet(); topEntry().edit = true; render(); },
  'pl-edit-done'() { topEntry().edit = false; render(); },
  async 'pl-next'(el) { const p = S.playlists.get(el.dataset.id); await closeSheet(); if (p) playNextIds(p.ids); },
  'pl-rename'(el) { const p = S.playlists.get(el.dataset.id); if (p) nameSheet({ title: 'Cambiar el nombre', button: 'Guardar', form: 'rename-pl', value: p.name }); },
  async 'pl-delete'(el) {
    const p = S.playlists.get(el.dataset.id);
    if (!p) return;
    const ok = await confirmSheet({ title: `¿Eliminar «${p.name}»?`, text: 'Las canciones seguirán en tu biblioteca.', yes: 'Eliminar la lista' });
    if (!ok) return;
    S.playlists.delete(p.id);
    await DB.del('playlists', p.id);
    S.recent = S.recent.filter((r) => !(r.type === 'playlist' && r.key === p.id));
    DB.put('kv', S.recent, 'recent').catch(() => {});
    if (popView()) { skipPops++; history.back(); } else render();
    toast('Lista eliminada');
  },
  async 'pl-move'(el) {
    const p = S.playlists.get(topEntry().id);
    if (!p) return;
    const i = Number(el.dataset.i);
    const j = i + Number(el.dataset.d);
    if (j < 0 || j >= p.ids.length) return;
    [p.ids[i], p.ids[j]] = [p.ids[j], p.ids[i]];
    p.updatedAt = Date.now();
    await DB.put('playlists', p);
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  },
  async 'pl-remove'(el) {
    const p = S.playlists.get(topEntry().id);
    if (!p) return;
    p.ids.splice(Number(el.dataset.i), 1);
    p.updatedAt = Date.now();
    await DB.put('playlists', p);
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  },
  'pick-toggle'(el) {
    const id = el.dataset.id;
    if (pickSel.has(id)) pickSel.delete(id); else pickSel.add(id);
    el.classList.toggle('on', pickSel.has(id));
    $('#pick-count').textContent = pickSel.size ? plural(pickSel.size, 'canción elegida', 'canciones elegidas') : 'Elige canciones';
  },
  async 'pick-done'() {
    const ids = [...pickSel];
    await closeSheet();
    if (ids.length && pickPid) { await addToPlaylist(pickPid, ids); render(); }
  },
  // Reproductor
  'open-player'() { openPlayer(); },
  'close-player'() { closePlayer(); },
  'toggle'() { togglePlay(); },
  'next'() { unlockAudio(); next(); },
  'prev'() { unlockAudio(); prev(); },
  'shuffle'() { toggleShuffle(); },
  'repeat'() { cycleRepeat(); },
  'queue'() { queueSheet(); },
  'lyrics-toggle'() { setLyricsMode(!lyricsMode); },
  'player-menu'() {
    const t = curTrack();
    if (!t) return;
    const albumKey = t.album ? `${norm(t.albumArtist || primaryArtist(t.artist))}|${norm(t.album) || fold(t.album)}` : null;
    openSheet(sheetHead(t) + `<div class="sheet-body">
      ${sheetItem('list-plus', 'Añadir a una lista', 'tm-playlist', { id: t.id })}
      ${albumKey && S.albums.has(albumKey) ? sheetItem('disc', 'Ir al álbum', 'tm-album', { key: albumKey }) : ''}
      ${t.artist ? sheetItem('person', 'Ir al artista', 'tm-artist', { key: norm(primaryArtist(t.artist)) || fold(primaryArtist(t.artist)) }) : ''}
      ${sheetItem('lyrics', 'Opciones de la letra', 'ly-options')}
      ${sheetItem('edit', 'Editar información', 'tm-edit', { id: t.id })}
    </div>`);
  },
  async 'player-artist'() {
    const t = curTrack();
    if (!t || !t.artist) return;
    const key = norm(primaryArtist(t.artist)) || fold(primaryArtist(t.artist));
    if (!S.artists.has(key)) return;
    await closePlayer();
    go({ v: 'artist', key });
  },
  'fav-current'() { if (P.cur) toggleFavorite(P.cur); },
  // Letras
  'ly-seek'(el) { seekTo(Math.max(0, Number(el.dataset.t) - lyOffset)); lyUserScroll = 0; syncLyrics(true); if (audio.paused) audio.play().catch(() => {}); },
  'ly-fetch'() { if (P.cur) fetchLyricsNow(P.cur); },
  async 'ly-ai'(el) {
    const id = el.dataset.id || P.cur;
    if (sheet) await closeSheet();
    if (!id) return;
    if (navigator.onLine === false) toast('Si es la primera vez, la IA necesita conexión para descargarse');
    queueAI(id);
    if (!(playerOpen && lyricsMode && P.cur === id)) toast('Generando la letra con IA. Te aviso al terminar', { ms: 3000 });
  },
  async 'ly-edit'(el) { const id = el.dataset.id || P.cur; if (id) editLyricsSheet(id); },
  'ly-search'(el) { const id = el.dataset.id || P.cur; if (id) lyricSearchSheet(id); },
  'ly-options'() { lyricsOptions(); },
  'ly-cancel'() { cancelAI(); },
  async 'ly-offset'(el) {
    const id = P.cur;
    const rec = id && await getLyricsRec(id);
    if (!rec) return;
    rec.offset = Math.round(((rec.offset || 0) + Number(el.dataset.d)) * 10) / 10;
    await setLyricsRec(id, rec);
    lyOffset = rec.offset;
    toast(`Ajuste de la letra: ${rec.offset > 0 ? '+' : ''}${nf1.format(rec.offset)} s`, { ms: 1500 });
    lyricsOptions();
  },
  async 'ly-delete'(el) {
    const id = el.dataset.id || P.cur;
    const ok = await confirmSheet({ title: '¿Borrar la letra de esta canción?', yes: 'Borrar la letra' });
    if (!ok) return;
    await setLyricsRec(id, null);
    toast('Letra borrada');
  },
  async 'ly-pick'(el) {
    const r = lyricResults[Number(el.dataset.i)];
    const id = el.dataset.id;
    if (!r || !id) return;
    await closeSheet();
    await setLyricsRec(id, packResult(r));
    toast('Letra guardada');
  },
  // Menú de canción
  async 'tm-next'(el) { await closeSheet(); playNextIds([el.dataset.id]); },
  async 'tm-queue'(el) { await closeSheet(); addToQueue([el.dataset.id]); },
  'tm-playlist'(el) { openPlaylistPicker([el.dataset.id]); },
  async 'tm-fav'(el) { await closeSheet(); toggleFavorite(el.dataset.id); },
  async 'tm-album'(el) { await closeSheet(); if (playerOpen) await closePlayer(); go({ v: 'album', key: el.dataset.key }); },
  async 'tm-artist'(el) { await closeSheet(); if (playerOpen) await closePlayer(); if (S.artists.has(el.dataset.key)) go({ v: 'artist', key: el.dataset.key }); },
  'tm-lyrics'(el) { openLyricsSheet(el.dataset.id); },
  'tm-edit'(el) { editInfoSheet(el.dataset.id); },
  async 'tm-remove-pl'(el) {
    await closeSheet();
    const p = S.playlists.get(topEntry().id);
    if (!p) return;
    p.ids.splice(Number(el.dataset.i), 1);
    p.updatedAt = Date.now();
    await DB.put('playlists', p);
    render();
    toast(`Quitada de «${p.name}»`);
  },
  async 'tm-delete'(el) {
    const t = S.tracks.get(el.dataset.id);
    if (!t) return;
    const ok = await confirmSheet({ title: `¿Eliminar «${t.title}»?`, text: 'Se borrará de este dispositivo, junto con su letra.', yes: 'Eliminar' });
    if (!ok) return;
    await deleteTracks([t.id]);
    toast('Canción eliminada');
  },
  'album-menu'(el) { collectionMenu('album', el.dataset.key); },
  'artist-menu'(el) { collectionMenu('artist', el.dataset.key); },
  async 'col-next'() { const ids = collectionIds; await closeSheet(); playNextIds(ids); },
  async 'col-queue'() { const ids = collectionIds; await closeSheet(); addToQueue(ids); },
  'col-playlist'() { openPlaylistPicker(collectionIds); },
  async 'col-delete'() {
    const ids = collectionIds.slice();
    const ok = await confirmSheet({ title: `¿Eliminar ${plural(ids.length, 'canción', 'canciones')}?`, text: 'Se borrarán de este dispositivo.', yes: 'Eliminar' });
    if (!ok) return;
    await deleteTracks(ids);
    if (topEntry().v === 'album' && popView()) { skipPops++; history.back(); }
    toast('Álbum eliminado');
  },
  // Cola
  async 'q-play'(el) {
    unlockAudio();
    const i = Number(el.dataset.i);
    await closeSheet();
    P.idx = i;
    P.fromQueue = false;
    loadAndPlay(P.ctx[i]);
  },
  async 'q-play-up'(el) {
    unlockAudio();
    const i = Number(el.dataset.i);
    await closeSheet();
    const [id] = P.upNext.splice(i, 1);
    P.fromQueue = true;
    if (id) loadAndPlay(id);
  },
  'q-remove'(el) { P.upNext.splice(Number(el.dataset.i), 1); saveQueueSoon(); prepareNext(); queueSheet(); },
  'q-clear'() { P.upNext = []; saveQueueSoon(); prepareNext(); queueSheet(); },
  // Ajustes
  'theme'(el) { S.settings.theme = el.dataset.v; saveSettings(); applyTheme(); render(); },
  async 'persist'() {
    const ok = await navigator.storage.persist().catch(() => false);
    toast(ok ? 'Protección activada' : (IS_IOS ? 'Añade Onda a la pantalla de inicio para protegerla' : 'El navegador no lo ha permitido todavía. Instala la app y vuelve a intentarlo'), { ms: 4000 });
    render();
  },
  'export'() { exportBackup().catch(() => toast('No se ha podido exportar')); },
  'import'() { $('#backup-input').click(); },
  async 'wipe'() {
    const ok = await confirmSheet({ title: '¿Borrar toda la música?', text: 'Se borrarán las canciones, listas y letras de este dispositivo. No se puede deshacer.', yes: 'Borrar todo' });
    if (ok) wipeAll();
  },
  'fetch-missing'() {
    const ids = allTracks().filter((t) => t.lyrics === 'none').map((t) => t.id);
    if (!ids.length) return;
    queueLyrics(ids);
    toast(`Buscando ${plural(ids.length, 'letra', 'letras')} en segundo plano`);
  },
  'dismiss-ios-tip'() { S.settings.iosTipDismissed = true; saveSettings(); render(); },
  'clear-search'() { const i = $('#q'); i.value = ''; i.dispatchEvent(new Event('input')); i.focus(); },
  // Hojas
  'sheet-cancel'() { closeSheet(); },
  async 'confirm-yes'() { const r = confirmResolve; confirmResolve = null; await closeSheet(); r?.(true); },
};

const FORMS = {
  async 'new-pl'(form) {
    const name = form.elements.name.value;
    await closeSheet();
    const p = await createPlaylist(name);
    go({ v: 'playlist', id: p.id });
  },
  async 'new-pl-with'(form) {
    const name = form.elements.name.value;
    const ids = pickerIds.slice();
    await closeSheet();
    const p = await createPlaylist(name, ids);
    toast(`Lista «${p.name}» creada`);
    if (!playerOpen) render();
  },
  async 'rename-pl'(form) {
    const p = S.playlists.get(topEntry().id);
    const name = form.elements.name.value.trim();
    await closeSheet();
    if (!p || !name) return;
    p.name = name;
    p.updatedAt = Date.now();
    await DB.put('playlists', p);
    render();
  },
  async 'edit-info'(form) {
    const id = form.dataset.id;
    const data = Object.fromEntries(new FormData(form));
    await closeSheet();
    await saveInfo(id, data);
    if (!playerOpen) render(); else viewDirty = true;
  },
  async 'edit-lyrics'(form) {
    const id = form.dataset.id;
    const text = form.elements.text.value.trim();
    await closeSheet();
    if (!text) { await setLyricsRec(id, null); toast('Letra borrada'); return; }
    const parsed = parseLRC(text);
    await setLyricsRec(id, { lrc: parsed && parsed.synced ? text : null, plain: parsed && parsed.synced ? null : text, source: 'manual', offset: 0 });
    toast('Letra guardada');
  },
  'ly-search'(form) {
    const q = form.elements.q.value.trim();
    if (q) runLyricSearch(form.dataset.id, q);
    form.elements.q.blur();
  },
};

// ═════════════════════════ Aviso flotante ═════════════════════════

let toastTimer = 0;
function toast(msg, { ms = 2600 } = {}) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// ═════════════════════════ Arranque ═════════════════════════

function wireEvents() {
  document.addEventListener('click', (ev) => {
    const tab = ev.target.closest('#tabs [data-tab]');
    if (tab) { switchTab(tab.dataset.tab); return; }
    const el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const fn = ACTIONS[el.dataset.act];
    if (!fn) return;
    ev.preventDefault();
    Promise.resolve(fn(el, ev)).catch((e) => { console.error(e); toast('Algo ha fallado. Inténtalo otra vez'); });
  });
  document.addEventListener('submit', (ev) => {
    const form = ev.target.closest('form[data-form]');
    if (!form) return;
    ev.preventDefault();
    const fn = FORMS[form.dataset.form];
    if (fn) Promise.resolve(fn(form)).catch((e) => { console.error(e); toast('Algo ha fallado. Inténtalo otra vez'); });
  });
  document.addEventListener('change', (ev) => {
    const input = ev.target.closest('[data-setting]');
    if (!input) return;
    const key = input.dataset.setting;
    S.settings[key] = input.type === 'checkbox' ? input.checked : input.value;
    saveSettings();
    if (key === 'autoLyrics' && input.checked) ACTIONS['fetch-missing']();
    if (key === 'autoAI' && input.checked) toast('Se generará la letra al poner una canción que no esté en LRCLIB', { ms: 3500 });
  });
  $('#back').addEventListener('click', () => history.back());
  $('#file-input').addEventListener('change', async (ev) => {
    const files = [...ev.target.files];
    ev.target.value = '';
    if (files.length) await importFiles(files);
  });
  $('#backup-input').addEventListener('change', async (ev) => {
    const f = ev.target.files[0];
    ev.target.value = '';
    if (f) await importBackup(f);
  });
  // Arrastrar archivos (ordenador)
  window.addEventListener('dragover', (ev) => { if ([...ev.dataTransfer.types].includes('Files')) ev.preventDefault(); });
  window.addEventListener('drop', (ev) => {
    if (!ev.dataTransfer.files.length) return;
    ev.preventDefault();
    importFiles(ev.dataTransfer.files);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.target.closest('input, textarea, select') || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.code === 'Space') { ev.preventDefault(); togglePlay(); }
    else if (ev.key === 'Escape') { if (sheet) closeSheet(); else if (playerOpen) closePlayer(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { saveQueue(); flushSaves(); }
  });
  window.addEventListener('pagehide', () => { saveQueue(); flushSaves(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyColors(currentColor));
}

async function loadAll() {
  const [tracks, playlists, settings, recent, arts, lyrics, folder] = await Promise.all([
    DB.getAll('tracks'),
    DB.getAll('playlists'),
    DB.get('kv', 'settings'),
    DB.get('kv', 'recent'),
    DB.entries('art'),
    DB.entries('lyrics'),
    DB.get('kv', 'folder').catch(() => null),
  ]);
  if (settings) Object.assign(S.settings, settings);
  for (const t of tracks) { S.tracks.set(t.id, t); S.keys.add(t.key); }
  for (const p of playlists) S.playlists.set(p.id, p);
  S.recent = Array.isArray(recent) ? recent : [];
  for (const [id, rec] of arts) artColors.set(id, rec.color);
  for (const [id, rec] of lyrics) { lyricsMem.set(id, rec); S.lyricsIndex.set(id, searchableText(rec)); }
  S.folder = folder || null;
  rebuild();
}

async function checkFolder() {
  if (!S.folder || !CAN_LINK_FOLDER) return;
  try {
    const perm = await S.folder.queryPermission({ mode: 'read' });
    if (perm === 'granted') await syncFolder(false);
    else { S.folderNeedsPermission = true; render(); }
  } catch { /* carpeta ya no disponible */ }
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service worker:', e));
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    if (audio.paused && !importing && !sheet) { reloading = true; location.reload(); }
  });
}

async function init() {
  wireEvents();
  try {
    await loadAll();
  } catch (e) {
    console.error(e);
    toast('No se ha podido abrir la biblioteca. Revisa que el navegador no esté en modo privado', { ms: 6000 });
  }
  applyTheme();
  render();
  updateControls();
  await restoreQueue().catch((e) => console.warn(e));
  if (new URLSearchParams(location.search).has('compartido')) history.replaceState(null, '', location.pathname);
  await processInbox();
  checkFolder();
  registerSW();
  if (S.tracks.size && navigator.storage?.persisted) {
    navigator.storage.persisted().then((p) => p || navigator.storage.persist()).catch(() => {});
  }
  if (S.settings.autoLyrics) {
    const pending = allTracks().filter((t) => t.lyrics === 'none').map((t) => t.id);
    if (pending.length) setTimeout(() => queueLyrics(pending), 4000);
  }
}

init();
