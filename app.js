// Onda — reproductor de música personal (PWA). Todo se guarda en este dispositivo.
import * as DB from './db.js';
import {
  parseLRC, toLRC, findLyrics, searchLyrics, otherLyrics, versions, packResult, flat, plainOf, lyricTexts, snippet, timeLines, Transcriber, AI_MODELS, aiModel, SEARCH_V,
} from './lyrics.js';
import { Aligner, SYNC_V, EAR_V, SYNC_MAX, queryOf, linesOf, toWords, SURE, verdict, certain } from './sync.js';
import { Subs, STYLES, SIZES, FONTS, COLORS, BACKS, dress, faceReady, styleOf, specimen, tidy, inkOf, onWhite } from './subs.js';
import { readName, betterName } from './names.js';
import { GEN_V, GENRES, NONE, genre, wave, VERSIONS, VERSION_LOOK, versionsOf, LANGS, LANG_LOOK, EAR_KEYS } from './genres.js';
import { finder } from './find.js';
import { Diary, monthOf, sum, total, streak } from './log.js';
import { repeated, nameOf } from './twins.js';
import { makeMixes, feel } from './mixes.js';
import { WALLS, LET, TALL, paintWall, wallPalette, wallColor, measure } from './walls.js';
import { morph, longList, mountLists, hold, isBusy, whenFree, whenIdle } from './view.js';
import {
  SPRING, calm, setLite, setPlain, clamp, lerp, sample, springNow, tf, run, renewMoving, stop, playhead, spring, fade, flip, offsetNow, rubber, tick, drag, sideways, pressFeedback, ripple, arrivals,
} from './motion.js';


// Lo que no hace falta para arrancar se carga cuando se usa.
const loadDropbox = () => import('./dropbox.js');
const loadTags = () => import('./tags.js');
const loadMedia = () => import('./media.js');
const loadFolder = () => import('./folder.js');
const loadMove = () => import('./move.js');
const loadCatalogs = () => import('./catalogs.js');
const loadShare = () => import('./share.js');

// ═════════════════════════ Utilidades ═════════════════════════

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => { s = String(s ?? ''); return /[&<>"']/.test(s) ? s.replace(/[&<>"']/g, (c) => ESC[c]) : s; };
const icon = (id, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} aria-hidden="true"><use href="#i-${id}"/></svg>`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
const nf = new Intl.NumberFormat('es-ES');
const nf1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);
// Recuerda el resultado de funciones de texto que se repiten miles de veces.
const cached = (fn, max = 12000) => {
  const m = new Map();
  return (k) => {
    let v = m.get(k);
    if (v === undefined) { if (m.size > max) m.clear(); v = fn(k); m.set(k, v); }
    return v;
  };
};
const plainFold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const fold = cached(plainFold);
const flatC = cached(flat);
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
  const all = Math.round(sec / 60);
  const h = Math.floor(all / 60);
  return h ? `${nf.format(h)} h ${all % 60} min` : `${all} min`;
}
const fmtHeard = (sec) => (sec < 60 ? `${Math.round(sec)} s` : sec < 36e4 ? fmtTotal(sec) : `${nf.format(Math.round(sec / 3600))} h`);
// «hace 5 min», «hace 2 h», «ayer», «hace 3 días»: corto, para las filas.
function ago(ts) {
  const min = Math.max(0, (Date.now() - ts) / 6e4);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${Math.floor(min)} min`;
  if (min < 1440) return `hace ${Math.floor(min / 60)} h`;
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 864e5);
  return days <= 1 ? 'ayer' : days < 31 ? `hace ${days} días` : days < 365 ? `hace ${plural(Math.round(days / 30.4), 'mes', 'meses')}` : 'hace más de un año';
}
function fmtBytes(n) {
  if (n >= 1e9) return `${nf1.format(n / 1e9)} GB`;
  if (n >= 1e6) return `${nf1.format(n / 1e6)} MB`;
  return `${nf.format(Math.round(n / 1e3))} kB`;
}
// El saludo de Inicio, en tres trozos: lo de delante, el nombre y lo de detrás. (index.html hace lo mismo al abrir, antes de que cargue nada.)
const HELLO = [['', 'Según la hora'], ['hola', 'Hola'], ['tal', '¿Qué tal?'], ['name', 'Solo el nombre'], ['own', 'El tuyo']];
function helloParts() {
  const { name, hi } = S.settings;
  const { how, own } = hi || {};
  const h = new Date().getHours();
  const hour = h < 6 ? 'Buenas\u00a0noches' : h < 13 ? 'Buenos\u00a0días' : h < 21 ? 'Buenas\u00a0tardes' : 'Buenas\u00a0noches'; // si no cabe todo, que se parta por el nombre
  const a = how === 'hola' ? 'Hola' : how === 'tal' ? '¿Qué\u00a0tal' : how === 'own' && own ? own : how === 'name' && name ? '' : hour;
  return [a && name ? `${a}, ` : a, name || '', how === 'tal' ? '?' : ''];
}
const hello = () => helloParts().join('');
// Lo que se escribe, tal cual pero sin espacios de más. Se cuenta por letras enteras: un emoji pueden ser muchas.
const glyphs = (s) => (Intl.Segmenter ? [...new Intl.Segmenter('es').segment(s)].map((x) => x.segment) : [...s]);
const tidyName = (s, max = 24) => glyphs(String(s || '').replace(/\s+/g, ' ').trim()).slice(0, max).join('').trim();
const splitArtists = cached((s) => String(s || '')
  .split(/\s*(?:,|;|\/|\s&\s|\sx\s|\s(?:feat|ft|featuring)\.?\s)\s*/i)
  .map((x) => x.trim())
  .filter(Boolean));
// Al ordenar las canciones por tipo se apunta quién canta de verdad (who): «50 Cent - Topic» es 50 Cent, y «Becky G Y Anitta», dos.
// Si después cambia el artista, lo apuntado ya no vale.
const whoOf = (t) => (t.who?.[0] === t.artist ? t.who[1] : splitArtists(t.artist));
const primaryOf = (t) => whoOf(t)[0] || '';
const artistOf = (t) => (t.who?.[0] === t.artist ? t.who[1].join(', ') : t.artist) || 'Artista desconocido';

const UA = navigator.userAgent;
const IS_IOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IS_ANDROID = /Android/i.test(UA);
const IS_STANDALONE = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const CAN_LINK_FOLDER = 'showDirectoryPicker' in window;
const CAN_PICK_DIR = 'webkitdirectory' in document.createElement('input');
const SILENCE = 'data:audio/wav;base64,UklGRqQCAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YYACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

// ═════════════════════════ Estado ═════════════════════════

const S = {
  tracks: new Map(),
  keys: new Map(),        // «nombre|tamaño» del archivo → id de la canción
  videoKeys: new Set(),   // .mp4/.webm de carpetas que resultaron ser vídeos
  playlists: new Map(),
  albums: new Map(),
  artists: new Map(),
  genres: new Map(),      // por tipo de música
  recent: [],
  pics: {},               // fotos puestas a mano: de un tipo de música, de una lista, el fondo de la app o la tuya
  folder: null,           // carpeta vinculada
  ver: 0,                 // sube cuando cambia la biblioteca, para no recalcular lo que sigue igual
  lib: 0,                 // lo mismo, pero solo cuando entran, salen o cambian de nombre canciones (no al escucharlas)
  settings: {
    autoLyrics: true,
    autoAI: false,
    aiModel: 'small',
    aiLang: 'auto',
    voice: !(navigator.deviceMemory <= 2), // ajustar cada letra a la voz de la canción (gasta medio giga mientras trabaja)
    subs: null,                           // estilo de la letra (ver subs.js)
    lyOpen: false,                        // el reproductor se abre con la letra, si se dejó así
    lyAwake: true,                        // no apagar la pantalla mientras se lee la letra
    theme: 'auto',
    songSort: 'added',
    finds: [],                            // lo último que se ha buscado, de lo más nuevo a lo más viejo
    logFrom: '',                          // desde qué día se apunta lo que se escucha cada día (ver log.js)
    twinsSeen: 0,                         // cuántas copias había la última vez que se miraron las repetidas
    twinsKeep: [],                        // las que se ha decidido dejar repetidas
    iosTipDismissed: false,
    kinds: true,                          // ordenar las canciones por tipo de música
    home: null,                           // cómo está Inicio: qué apartados, en qué orden y cuáles abiertos
    lib: 'kinds',                         // por dónde se abre la Biblioteca
    name: null,                           // tu nombre (null: aún no lo ha preguntado)
    hi: null,                             // cómo te saluda en Inicio: { how: qué dice (ver HELLO), own: el tuyo, font y color: los del nombre }
    topBy: 'n',                           // las que más escuchas: por veces (n) o por tiempo (t)
    wall: null,                           // fondo de la app: { kind: 'photo', 'colors' o uno de walls.js; look: cuánto se ve; soft: desenfocado; player: también en el reproductor }
    palettes: {},                         // colores de cada fondo que se hayan cambiado: { lava: ['#…', '#…', '#…', '#…'] }
    flow: null,                           // movimiento al deslizar (null: puesto, salvo que el móvil vaya justo)
    lite: null,                           // reducir efectos (null: según el dispositivo)
    cleanup: 'off',                       // iPhone: borrar originales con un atajo (off | ask | auto)
    cleanupName: 'Borrar originales Onda',
    folderMode: 'copy',                   // carpeta vinculada: 'copy' (en los dos sitios), 'dir' (solo en la carpeta) o 'move' (solo en Onda)
    folderAuto: true,                     // revisarla sola al abrir la app
    even: true,                           // que todas las canciones suenen igual de fuerte
    level: 'mid',                         // a qué volumen se ponen (ver LEVELS)
    soft: true,                           // paso suave entre canciones: sin silencios, bajando una y subiendo la otra
    softLen: 'mid',                       // cuánto tarda (ver SOFT)
  },
};
const artColors = new Map();   // id de carátula → color dominante
const lyricsMem = new Map();   // id → registro de letra (o null)
const jobs = new Map();        // id → tarea de letra en curso
let groqKey = '';              // clave de la IA por internet (se guarda aparte: nunca sale en la copia de seguridad)

const pendingSaves = new Set();
let saveTimer = 0;
function saveSoon(t) {
  pendingSaves.add(t);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSaves, 1200);
}
// now: la app se está yendo (ver db.js). Lo que no se haya podido guardar se queda apuntado para la próxima vez.
function flushSaves(now = false) {
  const list = [...pendingSaves].filter((t) => S.tracks.get(t.id) === t); // una canción borrada no puede volver
  pendingSaves.clear();
  if (list.length) DB.batch(['tracks'], (s) => list.forEach((t) => s('tracks').put(t)), { now }).catch(() => list.forEach((t) => pendingSaves.add(t)));
}
let settingsDirty = false;
const saveSettings = () => { settingsDirty = false; return DB.put('kv', S.settings, 'settings').catch(() => { settingsDirty = true; }); };

// ─── Si la base de datos se queda colgada ───
// Pasa a veces en el iPhone (ver db.js). La música y las letras que ya se han leído siguen, pero no se guarda nada más hasta volver a abrir la app.

let ready = false; // ya se ha leído la biblioteca
DB.onStuck((what) => {
  if (!ready) { if (!what) location.reload(); return; } // al abrir (ver slowStart)
  if (what === 'write') {
    if (importing) { setTimeout(() => { if (DB.stuck() === 'write') tellStuck(); }, 60000); return; } // guardar cien canciones también tarda
    if (canRestart()) restart(); else tellStuck();
    return;
  }
  if (what) return;
  // Ha vuelto a contestar: se guarda lo que estaba esperando y llega la letra que faltaba.
  if (Date.now() - toldStuck < 12000) toastEl.classList.remove('show');
  flushSaves();
  if (settingsDirty) saveSettings();
  if (queueDirty) saveQueue();
  if (playerOpen && lyricsMode && lyBox.dataset.lost) renderLyrics();
});

let toldStuck = 0;
function tellStuck(text = 'Onda no puede guardar los cambios. Se arregla volviendo a abrirla', always = false) {
  if (!always && Date.now() - toldStuck < 90000) return;
  toldStuck = Date.now();
  toast(text, { ms: 12000, action: { label: 'Reiniciar', fn: restart } });
}
// Sin que nadie la esté usando se arregla sola, pero una vez: si no ha servido, que no entre en bucle.
function canRestart() {
  if (!document.hidden || !audio.paused || importing || dropboxBusy || F.run || aiBusy()) return false;
  try { return Date.now() - Number(sessionStorage.getItem('onda-again') || 0) > 30 * 60000; } catch { return false; }
}
// Al recargar la página, el sistema suelta lo que estaba colgado. La cola se la pasa a la siguiente, que a lo mejor no se había podido guardar.
async function restart() {
  try {
    sessionStorage.setItem('onda-again', Date.now());
    const q = RV.on ? RV.back.queue : P.cur && queueNow();
    if (q) sessionStorage.setItem('onda-back', JSON.stringify(q));
  } catch { /* sin sessionStorage */ }
  await DB.quiet(500);
  location.reload();
}

// «Wisin & Yandel» y «Wisin y Yandel» son los mismos, y «The Weeknd» y «Weeknd», también.
const artistKeyOf = cached((name) => { const f = flatC(name); return f.replace(/\b(?:y|and|the)\b ?/g, '').trim() || f || fold(name); });
const albumKeyOf = (t) => (t.album ? `${artistKeyOf(t.albumArtist || primaryOf(t))}|${flatC(t.album) || fold(t.album)}` : null);
const kindOf = (t) => t.kind || t.gen?.k || ''; // el tipo elegido a mano manda sobre el que decide Onda

// Añade una canción a los índices de álbumes, artistas y géneros.
function indexTrack(t) {
  if (t.album) {
    const key = albumKeyOf(t);
    let a = S.albums.get(key);
    if (!a) { a = { key, name: t.album, artist: t.albumArtist || primaryOf(t), ids: [], artId: null, year: null, added: 0 }; S.albums.set(key, a); }
    a.ids.push(t.id);
    a.sorted = false;
    if (!a.artId && t.artId) a.artId = t.artId;
    if (!a.year && t.year) a.year = t.year;
    a.added = Math.max(a.added, t.addedAt);
  }
  for (const name of whoOf(t)) {
    const key = artistKeyOf(name);
    let ar = S.artists.get(key);
    if (!ar) { ar = { key, name, ids: [], artId: null, plays: 0 }; S.artists.set(key, ar); }
    ar.ids.push(t.id);
    ar.plays += t.playCount || 0;
    if (!ar.artId && t.artId) ar.artId = t.artId;
  }
  const k = kindOf(t);
  let ge = S.genres.get(k);
  if (!ge) { ge = { key: k, ...genre(k), ids: [], secs: 0 }; S.genres.set(k, ge); }
  ge.ids.push(t.id);
  ge.secs += t.duration || 0;
}

function rebuild() {
  S.ver++;
  S.lib++;
  S.albums.clear();
  S.artists.clear();
  S.genres.clear();
  for (const t of S.tracks.values()) indexTrack(t);
  // index.html lo mira al abrir, antes de que cargue nada, para dibujar la pantalla que toca.
  try { localStorage.setItem('onda-n', S.tracks.size); } catch { /* sin localStorage */ }
}

function albumIds(a) {
  if (!a.sorted) {
    a.ids.sort((x, y) => {
      const A = S.tracks.get(x);
      const B = S.tracks.get(y);
      return (A.discNo || 1) - (B.discNo || 1) || (A.trackNo || 999) - (B.trackNo || 999) || collator.compare(A.title, B.title);
    });
    a.sorted = true;
  }
  return a.ids;
}

// Guarda un resultado mientras la biblioteca no cambie.
const memo = (fn, of = 'ver') => {
  const m = new Map();
  let ver = -1;
  return (k = '') => {
    if (ver !== S[of]) { m.clear(); ver = S[of]; }
    if (!m.has(k)) m.set(k, fn(k));
    return m.get(k);
  };
};

const allTracks = () => [...S.tracks.values()];
const byAdded = (a, b) => b.addedAt - a.addedAt;
const COMPARE = {
  added: byAdded,
  title: (a, b) => collator.compare(a.title, b.title),
  artist: (a, b) => collator.compare(a.artist || '~', b.artist || '~') || collator.compare(a.album || '', b.album || '') || (a.trackNo || 0) - (b.trackNo || 0),
  album: (a, b) => collator.compare(a.album || '~', b.album || '~') || (a.trackNo || 0) - (b.trackNo || 0),
  plays: (a, b) => (b.playCount || 0) - (a.playCount || 0) || heardOf(b) - heardOf(a) || byAdded(a, b),
  heard: (a, b) => heardOf(b) - heardOf(a) || (b.playCount || 0) - (a.playCount || 0) || byAdded(a, b),
};
const sortedBy = memo((sort) => allTracks().sort(COMPARE[sort] || byAdded));
const sortedSongs = (sort = S.settings.songSort) => sortedBy(sort);
const sortedAlbums = memo(() => [...S.albums.values()].sort((a, b) => collator.compare(a.name, b.name)));
const sortedArtists = memo(() => [...S.artists.values()].sort((a, b) => collator.compare(a.name, b.name)));
const sortedKinds = memo(() => [...S.genres.values()].sort((a, b) => (!a.key) - (!b.key) || b.ids.length - a.ids.length || collator.compare(a.name, b.name))); // las que faltan por ordenar, al final
const SORTS = { added: 'Añadidas recientemente', title: 'Título', artist: 'Artista', album: 'Álbum', plays: 'Más veces escuchadas', heard: 'Más minutos escuchadas' };
const sortName = () => ({ added: 'Recientes', plays: 'Más veces', heard: 'Más minutos' }[S.settings.songSort] || SORTS[S.settings.songSort]); // encima de las canciones, en corto

// ═════════════════════════ Trabajo en segundo plano ═════════════════════════
// Importar canciones, leer todas las letras o encoger portadas se hace en otro hilo para que la app no se pare.
// Cada hilo se crea cuando hace falta y se cierra al rato de no usarse: parado ocupa decenas de megas.

let noThreads = false; // el navegador no los admite: se trabaja en la propia página
class Background {
  constructor(i) {
    this.i = i;
    this.seq = 0;
    this.jobs = new Map();
    this.timer = 0;
    this.dead = noThreads;
    this.ready = new Promise((res) => { this.isReady = res; });
    if (this.dead) { this.isReady({ draw: false }); return; }
    try {
      this.w = new Worker(new URL('./bg-worker.js', import.meta.url), { type: 'module' });
      this.w.onmessage = ({ data }) => this.receive(data);
      this.w.onerror = (e) => { e.preventDefault?.(); this.fail(); };
      setTimeout(() => { if (!this.started) this.fail(); }, 15000);
    } catch { this.fail(); }
  }

  fail() {
    if (this.dead) return;
    if (!this.started) noThreads = true;
    this.close();
  }

  // Lo que estuviera a medias falla y quien lo pidió lo hace de otra manera. El siguiente trabajo abre un hilo nuevo.
  close() {
    if (this.dead) return;
    this.dead = true;
    clearTimeout(this.timer);
    this.isReady({ draw: false });
    // Se despide para que cierre su conexión con la base de datos: si se corta con algo a medias, en el iPhone se puede quedar colgada.
    const { w } = this;
    w?.postMessage({ type: 'bye' });
    setTimeout(() => w?.terminate(), 6000);
    for (const j of this.jobs.values()) j.reject(new Error('bg'));
    this.jobs.clear();
    if (threads[this.i] === this) threads[this.i] = null;
  }

  rest(ms = 12000) {
    clearTimeout(this.timer);
    if (!this.jobs.size) this.timer = setTimeout(() => this.close(), ms);
  }

  receive(m) {
    if (m.ready) { this.started = true; this.isReady({ draw: m.draw }); return; }
    const j = this.jobs.get(m.id);
    if (!j) return;
    if (m.part) { j.onPart?.(m.part); return; }
    this.jobs.delete(m.id);
    this.rest();
    if (m.error) j.reject(new Error(m.error)); else j.resolve(m.result);
  }

  // give: lo que se le entrega en vez de copiarlo (ArrayBuffer).
  call(type, data = {}, onPart = null, give = []) {
    if (this.dead) return Promise.reject(new Error('bg'));
    clearTimeout(this.timer);
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.jobs.set(id, { resolve, reject, onPart });
      this.w.postMessage({ ...data, id, type }, give);
    });
  }
}
const threads = [];
const background = (i = 0) => { if (!threads[i] || threads[i].dead) threads[i] = new Background(i); return threads[i]; };

// ─── Buscar dentro de las letras ───
// Al entrar en Buscar, el otro hilo lee las letras, manda solo el texto (sin acentos, signos ni tiempos) y se cierra.

let lyText = null;   // id → texto
let lyLoad = null;   // lectura en marcha
let lyLate = null;   // letras que cambian mientras se leen

function lyricIndex() {
  if (lyLoad) return lyLoad;
  const map = new Map();
  const late = lyLate = new Map();
  const add = (part) => { for (const [id, text] of part) map.set(id, text); };
  const w = background();
  lyLoad = w.call('ly-texts', {}, add)
    .then(() => w.rest(800))
    .catch(() => lyricTexts(DB, add))
    .then(() => {
      for (const [id, text] of late) if (text) map.set(id, text); else map.delete(id);
      if (lyLate === late) { lyText = map; lyLate = null; }
      return map;
    });
  lyLoad.catch(() => freeLyricIndex());
  return lyLoad;
}
function freeLyricIndex() { lyText = lyLoad = lyLate = null; }

// Una letra ha cambiado: que se encuentre al buscar.
function tellLyrics(id, rec) {
  const text = (lyText || lyLate) && flat(plainOf(rec));
  if (lyLate) lyLate.set(id, text); else if (text) lyText.set(id, text); else lyText?.delete(id);
}

// Canciones cuya letra contiene q (ya pasado por flat), con el trozo donde sale.
async function findInLyrics(q, max = 25) {
  const ids = [];
  for (const [id, text] of await lyricIndex()) if (text.includes(q) && S.tracks.has(id) && ids.push(id) >= max) break;
  const recs = ids.length ? await DB.getMany('lyrics', ids) : [];
  const out = [];
  for (let i = 0; i < ids.length; i++) {
    out.push([ids[i], snippet(plainOf(recs[i]), q)]);
    if (i % 6 === 5) await new Promise((r) => setTimeout(r, 0)); // que se pueda seguir escribiendo
  }
  return out;
}

// ═════════════════════════ Carátulas y color ═════════════════════════

// Las miniaturas (unos 5 kB) se tienen a mano. Las portadas medianas y grandes se leen al usarlas y se sueltan cuando hace
// rato que no se ven: lo que ya está en pantalla no lo nota.

const THUMB = 't:';          // clave de cada miniatura en el almacén de carátulas
const BIG_MAX = 80;          // portadas medianas o grandes que se conservan
const URL_MAX = 1500;        // miniaturas con dirección propia: es lo que más tarda al pintar una fila, y cada una son 5 kB
const bigArts = new Set();   // en orden de uso
const thumbUrls = new Set();

class Art {
  constructor(id) { this.id = id; this.data = {}; this.urls = {}; }

  has(size) { return !!this.data[size]; }

  blob(size) { const d = this.data[size]; return d instanceof Blob ? d : new Blob([d], { type: 'image/jpeg' }); }

  url(size) {
    if (size === 'thumb') { thumbUrls.delete(this); thumbUrls.add(this); } else { bigArts.delete(this); bigArts.add(this); }
    if (!this.urls[size]) {
      const b = this.blob(size);
      this.urls[size] = URL.createObjectURL(b);
      if (size === 'thumb') this.data.thumb = b; // los datos ya están en el blob: no se guardan dos veces
    }
    if (thumbUrls.size > URL_MAX * 1.5) trimSoon();
    return this.urls[size];
  }

  drop(size) { if (this.urls[size]) { URL.revokeObjectURL(this.urls[size]); delete this.urls[size]; } }

  slim() { for (const k of ['mid', 'full']) { this.drop(k); delete this.data[k]; } bigArts.delete(this); }

  free() { this.slim(); this.drop('thumb'); thumbUrls.delete(this); }
}

const artCache = new Map();  // id → Art
const artOf = (id) => { let a = artCache.get(id); if (!a) { a = new Art(id); artCache.set(id, a); } return a; };
const artWait = new Map();
const artQueue = { thumb: null, big: null };

// Se queda con lo más reciente. La portada de la canción que suena no se suelta nunca.
function trimArts(big = BIG_MAX, urls = URL_MAX) {
  const now = curTrack()?.artId;
  for (const a of bigArts) { if (bigArts.size <= big) break; if (a.id !== now) a.slim(); }
  for (const a of thumbUrls) { if (thumbUrls.size <= urls) break; a.drop('thumb'); thumbUrls.delete(a); }
}

let trimming = false;
function trimSoon() { if (!trimming) { trimming = true; whenIdle(() => { trimming = false; trimArts(); }); } }

// Pide una carátula en el tamaño que haga falta (thumb, mid o full). Las que se piden a la vez se leen juntas.
function loadArt(id, size = 'thumb') {
  const a = artCache.get(id);
  if (a?.has(size)) return Promise.resolve(a);
  const kind = size === 'thumb' ? 'thumb' : 'big';
  const key = kind + id;
  if (artWait.has(key)) return artWait.get(key);
  if (!artQueue[kind]) { artQueue[kind] = []; queueMicrotask(kind === 'thumb' ? readThumbs : readBig); }
  const p = new Promise((res) => artQueue[kind].push([id, (ok) => { artWait.delete(key); res(ok ? artCache.get(id) : null); }]));
  artWait.set(key, p);
  return p;
}

async function readThumbs() {
  const batch = artQueue.thumb;
  artQueue.thumb = null;
  const ids = batch.map((b) => b[0]);
  const found = await DB.getMany('art', ids.map((id) => THUMB + id)).catch(() => []);
  // Canciones añadidas con versiones anteriores: la miniatura estaba dentro de la carátula. Se saca una vez y se guarda aparte.
  const old = ids.filter((id, i) => !found[i]);
  const fresh = new Map();
  if (old.length) {
    const recs = await DB.getMany('art', old).catch(() => []);
    await Promise.all(old.map(async (id, i) => {
      const b = recs[i]?.thumb || recs[i]?.mid || recs[i]?.full;
      if (b) fresh.set(id, new Uint8Array(await b.arrayBuffer()));
    })).catch(() => {});
    if (fresh.size) DB.batch(['art'], (s) => fresh.forEach((v, id) => s('art').put(v, THUMB + id))).catch(() => {});
  }
  batch.forEach(([id, res], i) => {
    const d = found[i] || fresh.get(id);
    if (d) artOf(id).data.thumb = d;
    res(!!d);
  });
}

async function readBig() {
  const batch = artQueue.big;
  artQueue.big = null;
  const recs = await DB.getMany('art', batch.map((b) => b[0])).catch(() => []);
  batch.forEach(([id, res], i) => {
    const r = recs[i];
    if (!r) { res(false); return; }
    const a = artOf(id);
    a.data.full = r.full || r.mid || r.thumb;
    a.data.mid = r.mid || r.thumb || r.full;
    if (!r.mid) wantMid(id);
    bigArts.delete(a);
    bigArts.add(a);
    res(true);
  });
  trimArts();
}

const artSize = (cls) => (/\bbig\b/.test(cls) ? 'full' : /\bmid\b/.test(cls) ? 'mid' : 'thumb');

// Si la carátula ya está cargada sale pintada desde el primer fotograma; si no, aparece con un fundido.
function artHTML(item, cls = '', seed = '') {
  if (item && item.artId) {
    const a = artCache.get(item.artId);
    const size = artSize(cls);
    const at = item.at ? `object-position:${item.at};background-position:${item.at}` : ''; // por dónde se encuadra una foto
    if (size === 'full') {
      // Mientras llega la grande se ve la que haya.
      const under = a?.has('mid') ? 'mid' : a?.has('thumb') ? 'thumb' : '';
      const src = a?.has('full') ? ` src="${a.url('full')}"` : '';
      const css = [under && `background-image:url(${a.url(under)})`, at].filter(Boolean).join(';');
      return `<img class="art ${cls}${under ? ' ready' : ''}" data-art="${item.artId}"${src}${css ? ` style="${css}"` : ''} alt="" decoding="async">`;
    }
    const css = at ? ` style="${at}"` : '';
    if (!a?.has(size)) return `<img class="art ${cls}" data-art="${item.artId}"${css} alt="" decoding="async">`;
    return `<img class="art ${cls} ready" data-art="${item.artId}" src="${a.url(size)}"${css} alt="" decoding="${size === 'thumb' ? 'sync' : 'async'}">`;
  }
  return `<span class="art ph ${cls}" style="--h:${hue(seed || item?.album || item?.title || item?.name || '')}">${icon('note')}</span>`;
}

const near = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    near.unobserve(e.target);
    if (e.target.tagName === 'IMG') { if (!e.target.getAttribute('src')) loadImg(e.target); continue; }
    // En una estantería, primero las portadas que se ven; las demás, en cuanto haya un hueco.
    const imgs = [...e.target.querySelectorAll('img[data-art]:not([src])')];
    imgs.splice(0, 4).forEach(loadImg);
    const rest = () => { imgs.splice(0, 3).forEach(loadImg); if (imgs.length) whenIdle(rest); };
    if (imgs.length) whenIdle(rest);
  }
}, { rootMargin: '500px' });

function loadImg(img) {
  const id = img.dataset.art;
  const size = artSize(img.className);
  loadArt(id, size).then((a) => {
    if (img.dataset.art !== id) return;
    if (!a) {
      const ph = document.createElement('span');
      ph.className = `${img.className} ph`;
      ph.innerHTML = icon('note');
      img.replaceWith(ph);
      return;
    }
    if (size === 'full' && !img.style.backgroundImage) img.style.backgroundImage = `url(${a.url('mid')})`;
    img.onload = () => { img.onload = null; if (img.classList.contains('ready')) return; img.classList.add('ready'); if (!img.closest('.k-pic, .w-look')) fade(img, 0, 1, 180); };
    img.src = a.url(size);
  });
}

// Pone las carátulas que falten dentro de root. now: sin esperar a que se acerquen a la pantalla.
function hydrate(root, now = false) {
  const imgs = [...root.querySelectorAll('img[data-art]:not([src])')];
  for (const img of imgs) {
    if (now) { loadImg(img); continue; }
    near.observe(img.closest('.shelf') || img);
  }
  // Inicio es corto: las de más abajo se cargan en cuanto el móvil está libre, y así no hay que cargar nada mientras se desliza.
  if (now || !imgs.length || !root.closest('.v-home')) return;
  const rest = () => { for (const img of imgs.splice(0, 3)) if (img.isConnected && !img.getAttribute('src')) loadImg(img); if (imgs.length) whenIdle(rest); };
  setTimeout(() => whenIdle(rest), 700);
}
const hydrateNow = (root) => hydrate(root, true);

// Portadas medianas para canciones importadas con versiones anteriores: se crean con calma en segundo plano.
const midQueue = new Set();
let midTimer = 0;
function wantMid(id) {
  midQueue.add(id);
  clearTimeout(midTimer);
  midTimer = setTimeout(makeMids, 1800);
}
async function makeMids() {
  if (importing || document.hidden) { midTimer = setTimeout(makeMids, 5000); return; }
  const ids = [...midQueue].slice(0, 8);
  if (!ids.length) return;
  const { done = [] } = await background().call('art-mid', { ids }).catch(() => ({}));
  for (const id of ids) midQueue.delete(id);
  const recs = done.length ? await DB.getMany('art', done).catch(() => []) : [];
  done.forEach((id, i) => {
    const a = artCache.get(id);
    if (!a?.has('mid') || !recs[i]?.mid) return;
    a.drop('mid');
    a.data.mid = recs[i].mid;
    for (const img of $$(`img.mid[src][data-art="${id}"]`)) img.src = a.url('mid');
  });
  if (midQueue.size) midTimer = setTimeout(makeMids, 400);
}

// Deja a mano las miniaturas de la biblioteca para que las listas salgan completas al deslizar.
const THUMBS_MAX = 6e6; // en bytes: más de mil carátulas
async function warmArt() {
  let room = THUMBS_MAX;
  const PART = 100;
  for (let after = THUMB, part; room > 0; after = part[part.length - 1][0]) {
    if (document.hidden) return;
    await new Promise((res) => whenIdle(res));
    part = await DB.page('art', after, PART, `${THUMB}\uffff`);
    for (const [k, bytes] of part) { artOf(k.slice(THUMB.length)).data.thumb ||= bytes; room -= bytes.length; }
    if (part.length < PART) break;
  }
  // Las de versiones anteriores, que aún no están aparte.
  const old = room > 0 ? [...new Set(allTracks().map((t) => t.artId).filter(Boolean))].filter((id) => !artCache.get(id)?.has('thumb')) : [];
  for (let i = 0; i < old.length && !document.hidden; i += 20) {
    await new Promise((res) => whenIdle(res));
    await Promise.all(old.slice(i, i + 20).map((id) => loadArt(id)));
  }
  // Y se les da ya su dirección, unas pocas cada vez: así, al deslizar, pintar una fila es solo poner texto.
  const all = [...artCache.values()].filter((a) => a.has('thumb') && !a.urls.thumb).slice(0, URL_MAX);
  while (all.length && !document.hidden) {
    await new Promise((res) => whenIdle(res));
    for (const a of all.splice(0, 24)) if (a.has('thumb')) a.url('thumb');
  }
}

let colorsTimer = 0;
function saveArtColors() {
  clearTimeout(colorsTimer);
  colorsTimer = setTimeout(() => DB.put('kv', Object.fromEntries(artColors), 'artColors').catch(() => {}), 900);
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

const darkMQ = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => S.settings.theme === 'dark' || (S.settings.theme === 'auto' && darkMQ.matches);
let currentColor = null;
let playerTint = '#3a2a33';

// El reproductor se tiñe del color de la carátula que suena, y la app, también, si no tiene un fondo propio.
function applyColors(color) {
  currentColor = color || null;
  const player = $('#player').style;
  const [h, s, l] = color ? hexToHsl(color) : [336, 0, 30];
  const grey = !color || s < 14;
  playerTint = `hsl(${h} ${grey ? Math.min(s, 8) : Math.min(60, s * 0.85 + 8)}% ${Math.max(19, Math.min(31, l * 0.6))}%)`;
  player.setProperty('--p1', playerTint);
  player.setProperty('--p2', `hsl(${h} ${grey ? Math.min(s, 6) : Math.min(48, s * 0.65)}% 7%)`);
  tintApp();
}

// La luz de un color tal y como la mide la WCAG (de 0 a 1), y hasta dónde hay que bajar (way: -1) o subir (1) la de hsl para llegar a una.
function lumOf(h, s, l) {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n) => { const k = (n + h / 30) % 12; const v = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(0) + 0.7152 * f(8) + 0.0722 * f(4);
}
function litTo(h, s, l, way, lum) { while (l > 10 && l < 90 && (lumOf(h, s, l) - lum) * way < 0) l += way; return l; }

// Qué fondo es, para saber si lo guardado para el arranque es suyo.
const wallMark = () => { const { kind, look, soft } = S.settings.wall; return [kind, look, kind === 'photo' ? `${S.pics.wall?.a}${soft ? '|soft' : ''}` : palette(kind)].join('|'); };
let tinted = null; // con qué apariencia están puestos los colores: true, la oscura

// El color de los botones, los iconos y los títulos: el del fondo y, si no hay, el de la carátula que suena.
function tintApp() {
  const color = (wallOn() && wallInk()) || currentColor; // en un fondo gris, el color lo pone la canción
  const root = document.documentElement.style;
  let [h, s] = color ? hexToHsl(color) : [0, 0];
  if (s < 14 && wallOn()) [h, s] = [339, 66]; // ni el fondo ni la canción tienen color: el de Onda, pero con la luz que pide ese fondo
  if (s < 14) for (const k of ['--accent', '--accent-ink', '--accent-dark']) root.removeProperty(k);
  else {
    // La luz se ajusta hasta que se lee bien: el blanco sobre los botones y, según el tema, el color sobre blanco o sobre negro. Con un fondo
    // detrás hace falta más, y más cuanto más se ve.
    const sat = Math.max(46, Math.min(82, s));
    const yellowish = h > 38 && h < 190;
    const [need, most] = wallOn() ? [[0.36, 0.11], [0.5, 0.074], [0.81, 0.044]][S.settings.wall.look ?? 1] : [0.3, 0.13];
    root.setProperty('--accent', `hsl(${h} ${sat}% ${litTo(h, sat, yellowish ? 35 : 47, -1, 0.183)}%)`);
    const light = `hsl(${h} ${sat}% ${litTo(h, sat, yellowish ? 56 : 68, 1, need)}%)`;
    root.setProperty('--accent-dark', light); // el de los menús que salen sobre el reproductor, siempre oscuros
    root.setProperty('--accent-ink', isDark() ? light : `hsl(${h} ${sat}% ${litTo(h, sat, yellowish ? 29 : 41, -1, most)}%)`);
  }
  tinted = isDark();
  // index.html lo pone al abrir, antes de cargar nada, para que la app salga ya de su color. De cada fondo se guardan las dos apariencias.
  try {
    const of = wallOn() ? wallMark() : '';
    const old = JSON.parse(localStorage.getItem('onda-look') || 'null');
    localStorage.setItem('onda-look', of ? JSON.stringify({ ...(old?.of === of && old), of, [tinted ? 'dark' : 'light']: root.cssText }) : '');
  } catch { /* sin localStorage */ }
  updateThemeColor();
}

function updateThemeColor() {
  const back = wallOn() && wall.back;
  const c = playerOpen ? { black: '#000000', white: '#ffffff' }[$('#player').dataset.back] || playerTint : back || (isDark() ? '#000000' : '#ffffff');
  for (const m of $$('meta[name="theme-color"]')) m.setAttribute('content', c);
}

function applyTheme() {
  document.documentElement.dataset.theme = S.settings.theme;
  try { localStorage.setItem('onda-theme', JSON.stringify(S.settings.theme)); } catch { /* sin almacenamiento */ }
  applyColors(currentColor);
  if (wallOn()) applyWall().catch((e) => console.warn(e)); // cada tema tiene su versión del fondo
}

// Menos desenfoque y movimiento: a mano en Ajustes, o solo en móviles con poca memoria.
const SLOW_FOR = 10 * 864e5; // lo que dura quitar algo porque el móvil iba justo (ver feelPace)
const lately = (at) => Date.now() - (at || 0) < SLOW_FOR;
const isLite = () => S.settings.lite ?? ((navigator.deviceMemory > 0 && navigator.deviceMemory <= 3) || lately(S.settings.heavyAt));
// Movimiento al deslizar: puesto, si no se dice otra cosa en Ajustes.
const isFlow = () => !isLite() && (S.settings.flow ?? !lately(S.settings.slowAt));
// En Ajustes son tres niveles. Lo que hace cada uno, dicho tal cual:
const MOTION = {
  all: ['Completas', 'Los menús y las pantallas crecen desde lo que tocas, con el fondo desenfocado. Las listas entran fila a fila y las portadas acompañan al deslizar.'],
  soft: ['Suaves', 'Lo que tocas crece igual, pero nada se desenfoca, las listas entran de una vez y al deslizar no se mueve nada más. Gasta menos batería.'],
  min: ['Mínimas', 'Nada se desplaza ni crece: las pantallas cambian con un fundido corto y las barras son lisas. Para móviles antiguos o si el movimiento te molesta.'],
};
const motionNow = () => (isLite() ? 'min' : isFlow() ? 'all' : 'soft');
// Lo que Onda, o el propio móvil, ha decidido por su cuenta.
function motionNote() {
  const st = S.settings;
  const now = motionNow();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return `Este dispositivo tiene activado «Reducir movimiento», así que ahora se usan las mínimas${now === 'min' ? '' : ', elijas lo que elijas'}.`;
  if (now === 'soft' && st.flow == null) return 'Onda ha pasado sola a Suaves porque este móvil iba justo. Puedes volver a poner las completas cuando quieras.';
  if (now === 'min' && st.lite == null) return 'Onda ha pasado sola a Mínimas porque este móvil va justo. Puedes cambiarlo cuando quieras.';
  return now === 'all' ? 'Si el móvil va justo, Onda baja sola a Suaves y te lo dice aquí.' : '';
}
function applyLite() {
  const on = isLite();
  document.documentElement.classList.toggle('lite', on);
  document.documentElement.classList.toggle('flow', isFlow());
  setLite(on);
  setPlain(!isFlow());
  try { localStorage.setItem('onda-lite', on ? 1 : ''); } catch { /* sin localStorage */ } // para la animación del logo, que sale antes de cargar nada
}

// ═════════════════════════ Fotos puestas a mano ═════════════════════════
// Portadas de los tipos de música («kind:reggaeton») y de las listas («list:…»), el fondo de la app («wall») y tu foto («me»). La imagen se
// guarda con las carátulas. En S.pics solo está cuál es la de cada uno y por dónde se encuadra (x, y: de 0 a 100). La tuya además se puede
// acercar (z: de 1 a 4) y lleva su forma (r: ancho entre alto) y lo que se ve de ella, ya recortado (s: ver saveFace).

const picAt = (p) => `${p.x}% ${p.y}%`;
// La foto de un tipo, para poner detrás de su onda y su nombre. Su color la cubre por un lado (ver .k-pic).
function picHTML(key, cls) {
  const p = S.pics[key];
  return p ? `<span class="k-pic" data-pic="${esc(key)}" data-k="${p.a}">${artHTML({ artId: p.a, at: picAt(p) }, cls)}</span>` : '';
}

let picFor = ''; // para quién es la foto que se está eligiendo
function pickPhoto(key) { picFor = key; $('#photo-input').click(); }

async function photoChosen(file) {
  const key = picFor;
  if (!key || !(await setPhoto(key, file, key === 'me' ? { y: 35 } : {}))) return; // en un retrato, la cara está de la mitad para arriba
  if (key === 'wall') { setWall({ kind: 'photo' }); return; }
  if (key === 'me') { fitSheet('me'); await saveFace(); return; }
  staleAll();
  if (shown && !playerOpen) refresh();
  fitSheet(key);
}

async function setPhoto(key, file, { x = 50, y = 50, z = 1 } = {}) {
  const late = setTimeout(() => toast('Preparando la foto…', { ms: 30000 }), 450);
  let pic;
  try { pic = await (await loadMedia()).makePhoto(file, key === 'wall'); } catch (e) {
    console.warn('Foto:', e);
    toast('No se ha podido leer esa foto. Prueba con otra', { ms: 3500 });
    return false;
  } finally { clearTimeout(late); }
  const { thumb, ratio, ...rec } = pic;
  const id = `pic-${uid()}`;
  const old = S.pics[key];
  const pics = { ...S.pics, [key]: { a: id, x, y, ...(key === 'me' ? { z, r: ratio, s: old?.s } : {}) } }; // hasta que esté recortada la nueva se ve la de antes
  try {
    await DB.batch(['art', 'kv'], (s) => {
      s('art').put(rec, id);
      s('art').put(thumb, THUMB + id);
      if (old) { s('art').delete(old.a); s('art').delete(THUMB + old.a); }
      s('kv').put(pics, 'pics');
    });
  } catch (e) {
    console.warn('Foto:', e);
    toast(isFullError(e) ? 'No queda sitio para guardar la foto' : 'No se ha podido guardar la foto', { ms: 3500 });
    return false;
  }
  S.pics = pics;
  const a = artOf(id);
  Object.assign(a.data, { thumb, mid: rec.mid, full: rec.full });
  bigArts.add(a);
  artColors.set(id, rec.color);
  if (old) forgetArts([old.a]); else saveArtColors();
  if (toastText.textContent === 'Preparando la foto…') toastEl.classList.remove('show');
  return true;
}

async function dropPhoto(key) {
  const p = S.pics[key];
  if (!p) return;
  delete S.pics[key];
  forgetArts([p.a]);
  await DB.batch(['art', 'kv'], (s) => { s('art').delete(p.a); s('art').delete(THUMB + p.a); s('kv').put(S.pics, 'pics'); }).catch((e) => console.warn(e));
}

// Pone el encuadre nuevo en todos los sitios donde se ve esa foto, sin repintar nada más.
function paintPic(key) {
  const p = S.pics[key];
  if (key === 'me') { paintCut(); return; }
  for (const img of $$(`img[data-art="${p.a}"]`)) img.style.objectPosition = img.style.backgroundPosition = picAt(p);
  if (key === 'wall' && wall.in.lastElementChild?.tagName === 'IMG') wall.in.lastElementChild.style.objectPosition = picAt(p);
}

const picName = (key) => (key === 'wall' ? 'Fondo de la app' : key === 'me' ? 'Tu foto' : key.startsWith('list:') ? S.playlists.get(key.slice(5))?.name || 'Lista' : genre(key.slice(5)).name);

// Encuadrar: la foto se arrastra dentro de una muestra de cómo va a quedar. La tuya va en redondo: alrededor se ve, más oscuro, lo que se
// queda fuera, y se acerca con dos dedos o con la barra de abajo.
const FACE_ZOOM = 4;
function fitSheet(key) {
  const p = S.pics[key];
  if (!p) return;
  const mine = key === 'me';
  const g = key.startsWith('kind:') ? genre(key.slice(5)) : null;
  const img = artHTML({ artId: p.a, at: picAt(p) }, 'big');
  const box = g ? `<div class="fit f-kind" data-pic="${esc(key)}" style="--c:${g.color}"><span class="k-pic">${img}</span>${wave(g)}<b>${esc(g.name)}</b></div>`
    : mine ? `<div class="fit f-me" data-pic="me"><span class="cut">${img}</span></div>`
      : `<div class="fit ${key === 'wall' ? 'f-wall' : 'f-list'}" data-pic="${esc(key)}" style="--w:${window.innerWidth};--h:${window.innerHeight}">${img}</div>`;
  const zoom = mine ? `<label class="fit-zoom">${icon('minus')}<input type="range" class="range" id="face-zoom" min="0" max="100" step="1" aria-label="Acercar la foto">${icon('plus')}</label>` : '';
  openSheet(`<div class="sheet-head"><div class="grow"><h3>${esc(picName(key))}</h3><p>${mine ? 'Muévela y acércala' : 'Arrastra la foto para encuadrarla'}</p></div><button class="btn small" data-act="${mine ? 'me-done' : key === 'wall' ? 'wall-open' : 'sheet-cancel'}">Listo</button></div>
    <div class="fit-box">${box}</div>${zoom}
    <div class="actions"><button class="btn" data-act="pic-pick" data-key="${esc(key)}">Otra foto</button><button class="btn danger" data-act="pic-drop" data-key="${esc(key)}">Quitarla</button></div>`, { kind: `fit-${key}` });
  if (mine) paintCut();
}

// Lo que mide la muestra (side), la foto entera sin acercar (all) y dónde está la muestra en la pantalla.
function fitBox(box) {
  const p = S.pics[box.dataset.pic];
  const hole = $('.cut', box) || box;
  const img = $('img', box);
  const r = p?.r || (img?.naturalWidth ? img.naturalWidth / img.naturalHeight : 0);
  if (!p || !r) return null;
  const side = [hole.clientWidth, hole.clientHeight];
  const h = Math.max(side[1], side[0] / r);
  const at = hole.getBoundingClientRect();
  return { p, side, all: [h * r, h], at: [at.left, at.top] };
}
// Qué punto de la foto (de 0 a 1, a lo ancho y a lo alto) hay en el punto c de la muestra. Y al revés: el encuadre que deja ahí ese punto.
const fitPoint = ({ p, side, all }, c) => all.map((a, i) => (c[i] + ((a * (p.z || 1) - side[i]) * (i ? p.y : p.x)) / 100) / (a * (p.z || 1)));
function fitTo({ p, side, all }, u, c) {
  const [x, y] = all.map((a, i) => { const over = a * (p.z || 1) - side[i]; return over > 1 ? Math.round(clamp((u[i] * a * (p.z || 1) - c[i]) / over) * 1e4) / 100 : null; });
  p.x = x ?? p.x;
  p.y = y ?? p.y;
}

// Con un dedo se mueve. En la tuya, con dos se acerca. Cada vez que se pone o se quita un dedo se toma otra vez la medida, para que no salte.
let fitting = null;
function startFit(ev, box) {
  if (fitting?.box === box) { fitting.down(ev); return; }
  const key = box.dataset.pic;
  const f = fitBox(box);
  if (!f) return;
  const { p } = f;
  const fingers = new Map();
  let from = null;
  let raf = 0;
  const hand = () => {
    const l = [...fingers.values()].slice(0, key === 'me' ? 2 : 1);
    const [a, b = a] = l;
    return { c: [(a[0] + b[0]) / 2 - f.at[0], (a[1] + b[1]) / 2 - f.at[1]], d: Math.hypot(a[0] - b[0], a[1] - b[1]) };
  };
  const grab = () => { const { c, d } = hand(); from = { u: fitPoint(f, c), d, z: p.z || 1 }; };
  const down = (e) => { fingers.set(e.pointerId, [e.clientX, e.clientY]); box.setPointerCapture(e.pointerId); grab(); };
  const onMove = (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    const { c, d } = hand();
    if (from.d > 20 && d) p.z = clamp((from.z * d) / from.d, 1, FACE_ZOOM);
    fitTo(f, from.u, c);
    raf ||= requestAnimationFrame(() => { raf = 0; if (S.pics[key] === p) paintPic(key); });
  };
  const onEnd = (e) => {
    if (!fingers.delete(e.pointerId)) return;
    if (fingers.size) { grab(); return; }
    fitting = null;
    box.classList.remove('held');
    box.removeEventListener('pointermove', onMove);
    box.removeEventListener('pointerup', onEnd);
    box.removeEventListener('pointercancel', onEnd);
    if (key === 'me') { saveFace(); return; }
    staleAll(); // las pantallas guardadas aún tienen el encuadre de antes
    if (key === 'wall') { delete p.light; applyWall(); }
    DB.put('kv', S.pics, 'pics').catch(() => {});
  };
  fitting = { box, down };
  box.classList.add('held');
  box.addEventListener('pointermove', onMove);
  box.addEventListener('pointerup', onEnd);
  box.addEventListener('pointercancel', onEnd);
  down(ev);
}

// ─── Tu foto ───

// La foto, a su tamaño y en su sitio, dentro del editor; y la barra, donde toca. La barra va por veces: cada tramo acerca lo mismo a la vista.
function paintCut() {
  const box = $('.fit.f-me');
  const f = box && fitBox(box);
  if (!f) return;
  const { p, side, all } = f;
  const z = p.z || 1;
  Object.assign($('img', box).style, { width: `${all[0]}px`, height: `${all[1]}px`, transform: tf(-((all[0] * z - side[0]) * p.x) / 100, -((all[1] * z - side[1]) * p.y) / 100, z) });
  const bar = $('#face-zoom');
  const v = Math.log(z) / Math.log(FACE_ZOOM);
  if (bar !== document.activeElement || Math.abs(bar.value - v * 100) > 1) bar.value = Math.round(v * 100);
  bar.style.setProperty('--v', v.toFixed(3));
}
function zoomFace(v) {
  const f = $('.fit.f-me') && fitBox($('.fit.f-me'));
  if (!f) return;
  const middle = f.side.map((x) => x / 2);
  const u = fitPoint(f, middle);
  f.p.z = FACE_ZOOM ** clamp(v / 100);
  fitTo(f, u, middle);
  paintCut();
}
// Lo que se ve de la foto se guarda ya recortado y pequeño, dentro de los ajustes: así sale con el saludo desde el primer instante, antes de
// haber leído nada (index.html hace lo mismo).
async function saveFace() {
  const p = S.pics.me;
  if (!p) return;
  const at = () => [p.x, p.y, p.z].join();
  const was = at();
  try {
    const rec = await DB.get('art', p.a);
    const cut = await (await loadMedia()).cutFace(rec.full, p);
    if (S.pics.me !== p || at() !== was) return; // mientras tanto se ha movido o se ha cambiado: ya lo guarda la siguiente
    p.s = cut;
  } catch (e) { console.warn('Tu foto:', e); }
  await DB.put('kv', S.pics, 'pics').catch((e) => console.warn(e));
  showFace();
}
function showFace() {
  keepHello();
  paintHello();
  if (shown && shown.v !== 'home' && !playerOpen) whenFree(refresh);
}

// ─── Fondo de la app ───
// Una capa fija detrás de todas las pantallas: al deslizar no se vuelve a dibujar. Encima lleva un velo del color del tema, y cuánto cubre
// sale de la luz que tiene el propio fondo donde va el texto: así se lee siempre, sea el que sea. Los botones, los grises, las hojas y las
// barras toman su tono (dressApp).

const PHOTO_LET = { dark: [0.15, 0.25, 0.35], light: [0.08, 0.15, 0.24] }; // con una foto, menos luz que con los pintados (LET): tiene más detalle
const WALL_UP = 0.2; // lo que sigue por encima de la pantalla: asoma con el rebote del iPhone
const wall = { el: $('#wall'), move: $('#wall .w-move'), in: $('#wall .w-in'), veil: $('#wall b'), key: '', url: '', x: 0, y: -1, seen: null, back: '' };
const wallKind = () => S.settings.wall?.kind || '';
const wallOn = () => { const k = wallKind(); return k === 'photo' ? !!S.pics.wall : k === 'colors' || WALLS.has(k); };
// La paleta de un fondo: la que se haya puesto a mano o la suya. La de «Tus colores» sale de los cuatro tipos de música que más tienes.
const ownPalette = (kind) => (kind === 'colors'
  ? [...sortedKinds().filter((g) => g.key).slice(0, 4).map((g) => g.color), ...wallPalette('colors')].filter((c, i, all) => all.indexOf(c) === i).slice(0, 4)
  : wallPalette(kind));
const palette = (kind) => S.settings.palettes?.[kind] || ownPalette(kind);
const wallInk = () => (wallKind() === 'photo' ? S.pics.wall.light?.ink ?? artColors.get(S.pics.wall.a) ?? '' : wallColor(wallKind(), palette(wallKind())));
// Los fondos que ya no están: a cuál se parecen más de los que hay.
const WALL_NOW = { aurora: 'jade', atardecer: 'orbita', oceano: 'glaciar', neon: 'uva', bosque: 'jade', miel: 'arena', grafito: 'medianoche', song: 'colors' };
function knownWall() {
  const w = S.settings.wall;
  if (w && WALL_NOW[w.kind]) w.kind = WALL_NOW[w.kind];
  if (typeof S.settings.palettes !== 'object' || !S.settings.palettes) S.settings.palettes = {};
}

function setWall(change) {
  S.settings.wall = change && { look: 1, soft: false, ...S.settings.wall, ...change };
  saveSettings();
  applyWall().catch((e) => console.warn(e));
  tintApp();
  if (curTrack()) { bgKey = null; setBackdrop(curTrack()); }
  wallSheet();
  if (shown?.v === 'settings') refresh(); else NAV.stacks.home[0].stale = true; // ahí se dice cuál hay puesto
}

// live: mientras se elige un color, que cambia sin parar. Se pinta encima, sin fundido.
async function applyWall({ live = false } = {}) {
  if (!wallOn()) {
    Object.assign(wall, { key: '', seen: null, back: '' });
    wall.in.textContent = '';
    if (wall.url) URL.revokeObjectURL(wall.url);
    wall.url = '';
    dressApp();
    return;
  }
  const { kind, soft, look } = S.settings.wall;
  const dark = isDark();
  const p = S.pics.wall;
  const colors = kind === 'photo' ? null : palette(kind);
  const wide = window.innerWidth > window.innerHeight;
  const key = kind === 'photo' ? `${p.a}${soft ? '|soft' : ''}` : `${kind}|${colors.join()}|${look}|${dark}|${wide}`;
  if (key !== wall.key) {
    wall.key = key;
    let el = null;
    if (kind === 'photo') {
      const rec = await DB.get('art', p.a).catch(() => 0);
      if (wall.key !== key) return;
      if (!rec) { wall.key = ''; if (rec !== 0) { delete S.pics.wall; applyWall(); } return; } // no está; si solo ha fallado al leerla, otra vez será
      const url = URL.createObjectURL((soft && rec.soft) || rec.full);
      el = new Image();
      el.alt = '';
      el.decoding = 'sync';
      el.src = url;
      await el.decode().catch(() => {});
      if (wall.key !== key) { URL.revokeObjectURL(url); return; }
      if (wall.url) URL.revokeObjectURL(wall.url);
      wall.url = url;
    } else {
      el = paintWall(kind, dark, { colors, look, lead: WALL_UP, ...(wide && { w: 156, h: 96, tall: TALL }) });
      wall.seen = measure(el);
    }
    const old = [...wall.in.children];
    wall.in.append(el);
    if (live) old.forEach((o) => o.remove());
    else if (old.length || !$('#splash')) fade(el, 0, 1, old.length ? 420 : 240).then(() => old.forEach((o) => o.remove()));
  }
  if (kind === 'photo') {
    const img = wall.in.lastElementChild;
    if (img?.tagName !== 'IMG') return; // aún se está leyendo: lo termina la llamada de antes
    img.style.objectPosition = picAt(p);
    if (p.light?.lid == null) { // recién puesta o encuadrada, o de la 2.8
      p.light = measure(img, p);
      DB.put('kv', S.pics, 'pics').catch(() => {});
    }
    wall.seen = p.light;
  }
  dressApp();
}

// El velo, y toda la app a juego con el fondo: sus grises, sus cajas, sus hojas y sus barras llevan un punto de su tono.
const TINTS = ['--bg', '--bg-2', '--bg-elev', '--fill', '--fill-2', '--sep', '--text-2', '--text-3', '--material', '--solid', '--on-seg', '--fog', '--title'];
function dressApp() {
  const root = document.documentElement;
  const on = wallOn() && !!wall.seen;
  root.classList.toggle('walled', on);
  wall.el.classList.toggle('on', on);
  if (!on) { TINTS.forEach((k) => root.style.removeProperty(k)); tintApp(); return; }
  const dark = isDark();
  const { hi, lo, busy, tone, sat } = wall.seen;
  const look = S.settings.wall.look ?? 1;
  const [top, rest] = dark ? hi : lo;
  const photo = wallKind() === 'photo';
  const let1 = (photo ? PHOTO_LET : LET)[dark ? 'dark' : 'light'][look] ?? 0.2; // los pintados ya salen con esa luz: el velo solo cubre lo de arriba al deslizar
  const calmer = dark && photo ? clamp(1 - ((busy || 0) - 0.015) * 14, 0.5, 1) : 1; // con mucho detalle detrás, menos luz
  const need = (v, t) => (v > t ? 1 - t / v : 0);
  const a0 = need(top, let1 + 0.2);  // en Inicio, arriba solo va el saludo, en grande: puede quedar más luz
  const a1 = need(rest, let1 * calmer);
  const d = 1 - (1 - Math.max(a0, need(top, let1 * calmer))) / (1 - a0); // lo que falta ahí cuando suben las canciones
  for (const [k, v] of [['--a0', a0], ['--a1', a1], ['--d', d]]) wall.el.style.setProperty(k, v.toFixed(3));
  wall.el.style.setProperty('--lid', photo ? wall.seen.lid : 'transparent');
  const c = (s, l, a = 1) => `hsl(${tone} ${Math.round(s * sat)}% ${l}%${a < 1 ? ` / ${a}` : ''})`;
  wall.back = dark ? c(46, 4.5) : c(60, 97.5);
  wall.move.style.transform = tf(wall.x = wallX());
  const ink = wallInk();
  const [ih, is] = ink ? hexToHsl(ink) : [tone, 0];
  const tints = dark
    ? [wall.back, c(26, 27, 0.56), c(24, 12.5), c(26, 70, 0.22), c(26, 70, 0.34), c(34, 88, 0.2), c(44, 94, [0.78, 0.84, 0.92][look]), c(30, 92, 0.46), c(38, 9.5, 0.66), c(30, 9), c(22, 44, 0.74), c(46, 4.5, 0.82), `hsl(${ih} ${is < 14 ? 0 : 92}% ${is < 14 ? 78 : 80}%)`]
    : [wall.back, c(34, 40, 0.12), c(48, 98), c(30, 38, 0.17), c(30, 38, 0.29), c(30, 18, 0.2), c(30, 12, [0.82, 0.86, 0.92][look]), c(26, 20, 0.52), c(60, 98, 0.7), c(50, 97.5), 'rgb(255 255 255 / 0.92)', c(60, 97.5, 0.8), `hsl(${ih} ${is < 14 ? 0 : 74}% ${is < 14 ? 36 : 34}%)`];
  TINTS.forEach((k, i) => root.style.setProperty(k, tints[i]));
  tintApp();
}

// El fondo también se mueve, menos que lo de delante: un poco hacia el lado al cambiar de pestaña y hacia arriba al deslizar (esto, en el
// CSS: wall-back). Al cambiar de pantalla, lo deslizado cambia de golpe y ese salto lo recoge un muelle.
const WALL_DX = 24;
const FLOWS = !!window.CSS?.supports?.('(animation-timeline: view()) and ((not (-webkit-touch-callout: none)) or (display: grid-lanes))'); // lo mismo que en el CSS
const wallX = () => (1 - TABS.indexOf(NAV.tab)) * WALL_DX;
const wallY = (y) => (FLOWS && isFlow() ? -clamp(y / 900) * 0.04 * wall.in.offsetHeight : 0);
function shiftWall(y, animate) {
  const x0 = wall.x;
  wall.x = wallX();
  if (!wall.seen) return;
  wall.move.style.transform = tf(wall.x);
  const dy = wallY(y) - wallY(window.scrollY);
  if (animate && (dy || x0 !== wall.x)) spring(wall.move, { x: [x0, wall.x], y: [dy, 0] }, SPRING.page);
}

// Una copia del fondo, tal y como está ahora, para llevarla detrás de una pantalla que pasa por encima de otra: así no la deja ver a través.
function wallCopy(y) {
  const c = wall.el.cloneNode(true);
  c.removeAttribute('id');
  const from = $$('canvas', wall.el);
  $$('canvas', c).forEach((x, i) => x.getContext('2d').drawImage(from[i], 0, 0));
  $('.w-in', c).style.transform = tf(0, wallY(y));
  Object.assign(c.style, { position: 'absolute', top: `${y}px`, bottom: 'auto', height: `${wall.el.offsetHeight}px`, zIndex: -1 });
  return c;
}

// El mismo fondo para el reproductor, siempre en su versión oscura.
function playerWall() {
  const box = document.createElement('div');
  box.className = 'bg-slot p-wall';
  const { kind } = S.settings.wall;
  if (kind === 'photo') { const im = wall.in.lastElementChild?.cloneNode(); if (im) box.append(im); } else box.append(paintWall(kind, true, { colors: palette(kind) }));
  return box;
}
const playerWalled = () => wallOn() && !!S.settings.wall.player;

const wallName = () => (wallOn() ? WALLS.get(wallKind())?.name || { photo: 'Tu foto', colors: 'Tus colores' }[wallKind()] : 'Ninguno');
const wallThumbs = new Map();
function wallThumb(kind) {
  const [dark, colors] = [isDark(), palette(kind)];
  const key = `${kind}|${dark}|${colors.join()}`;
  if (!wallThumbs.has(key)) {
    if (wallThumbs.size > 60) wallThumbs.clear(); // de tanto probar colores
    wallThumbs.set(key, paintWall(kind, dark, { colors, w: 44, h: 70, tall: TALL }).toDataURL());
  }
  return `background-image:url(${wallThumbs.get(key)})`;
}

// Elegir el fondo. Detrás de la hoja se ve la app, tal y como va quedando.
function wallSheet() {
  const st = S.settings.wall;
  const now = wallOn() ? st.kind : '';
  const first = sheet?.kind !== 'wall';
  const opt = (v, name, look, act = 'wall-set') => `<button class="w-opt${now === v ? ' on' : ''}" data-k="w-${v}" data-act="${act}" data-v="${v}" data-key="wall" aria-pressed="${now === v}"><span class="w-look">${look}</span><span class="w-name">${name}</span></button>`;
  const paint = (v) => `<i style="${wallThumb(v)}"></i>`;
  const p = S.pics.wall;
  const check = (key, label, sub = '') => `<label class="cell"><span class="grow">${label}${sub ? `<small>${sub}</small>` : ''}</span><span class="switch"><input type="checkbox" switch data-wall="${key}"${st[key] ? ' checked' : ''}><span></span></span></label>`;
  openSheet(`<div class="sheet-head"><div class="grow"><h3>Fondo</h3><p>Se ve en toda la app</p></div><button class="btn small" data-act="sheet-cancel">Listo</button></div>
    <div class="sheet-body"><div class="w-opts" data-k="w-opts">
      ${opt('', 'Sin fondo', '')}
      ${p ? opt('photo', 'Tu foto', artHTML({ artId: p.a, at: picAt(p) }, 'mid')) : opt('photo', 'Una foto', icon('photo'), 'pic-pick')}
      ${opt('colors', 'Tus colores', paint('colors'))}
      ${[...WALLS.values()].map((w) => opt(w.id, w.name, paint(w.id))).join('')}
    </div>
    ${now && now !== 'photo' ? paletteBox(now) : ''}
    ${now ? `<div class="group-title">Cuánto se ve</div><div class="pad">${segment('wall-look', [['0', 'Poco'], ['1', 'Normal'], ['2', 'Mucho']], String(st.look ?? 1))}</div>
      ${check('player', 'También en el reproductor', 'Si no, lleva los colores de la portada.')}` : ''}
    ${now === 'photo' ? `${check('soft', 'Desenfocar la foto')}
      ${sheetItem('move', 'Encuadrar', 'pic-fit', { key: 'wall' })}${sheetItem('photo', 'Elegir otra foto', 'pic-pick', { key: 'wall' })}${sheetItem('trash', 'Borrar la foto', 'pic-drop', { key: 'wall' }, 'danger')}` : ''}
    </div>`, { kind: 'wall' });
  if (first) $('.w-opts .on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
}

// La paleta del fondo puesto. Cada color se cambia tocándolo (se abre el selector del móvil) o escribiendo su código.
const inkOn = (hex) => { const [h, s, l] = hexToHsl(hex); return lumOf(h, s, l) > 0.36 ? '#000' : '#fff'; };
function paletteBox(kind) {
  const mine = !!S.settings.palettes[kind];
  const colors = palette(kind);
  return `<div class="group-title with">Sus colores${mine ? `<button data-act="pal-reset">${kind === 'colors' ? 'Automáticos' : 'Originales'}</button>` : ''}</div>
    <div class="pal" data-k="pal-${kind}">${colors.map((c, i) => `<div class="swatch" data-k="sw-${kind}-${i}" style="--c:${c};--on:${inkOn(c)}"><label><input type="color" data-pal="${i}" value="${c}" aria-label="Color ${i + 1}">${icon('drop')}</label><input class="hex" data-hex="${i}" value="${c.toUpperCase()}" maxlength="7" aria-label="Código del color ${i + 1}" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false"></div>`).join('')}</div>
    <p class="note pal-note">${kind === 'colors' ? (mine ? 'Ahora son los que has puesto tú.' : 'Salen de los tipos de música que más tienes.') : ''} Toca un color para cambiarlo o escribe su código. Las letras y los botones se ajustan solos.</p>`;
}
// done: ya se ha elegido (si no, aún se está moviendo el dedo por el selector).
let palFrame = 0;
function setPaletteColor(i, hex, done) {
  const kind = wallKind();
  if (!wallOn() || kind === 'photo') return;
  const colors = [...palette(kind)];
  if (!(i in colors)) return;
  if (colors[i] !== hex) {
    colors[i] = hex;
    if (colors.join() === ownPalette(kind).join()) delete S.settings.palettes[kind]; else S.settings.palettes[kind] = colors;
    const sw = $(`.swatch[data-k="sw-${kind}-${i}"]`);
    if (sw) {
      sw.style.setProperty('--c', hex);
      sw.style.setProperty('--on', inkOn(hex));
      for (const input of $$('input', sw)) if (input !== document.activeElement || input.type === 'color') input.value = input.type === 'color' ? hex : hex.toUpperCase();
    }
    if (!palFrame) palFrame = requestAnimationFrame(() => { palFrame = 0; applyWall({ live: true }).catch((e) => console.warn(e)); });
  }
  if (!done) return;
  saveSettings();
  if (curTrack() && playerWalled()) { bgKey = null; setBackdrop(curTrack()); }
  if (sheet?.kind === 'wall') wallSheet();
}

// ═════════════════════════ Importar canciones ═════════════════════════

const AUDIO_EXT = /\.(mp3|m4a|m4b|aac|flac|ogg|oga|opus|wav|aif|aiff|webm|mp4)$/i;
const isAudioFile = (f) => (f.type && f.type.startsWith('audio/')) || AUDIO_EXT.test(f.name || '');
let importing = false;

// Las importaciones van de una en una, vengan de donde vengan (selector, carpeta, Dropbox, compartidas):
// así una canción que llega por dos sitios a la vez no se añade dos veces.
let inLine = 0;
let lastTurn = Promise.resolve();
function inTurn(fn) {
  inLine++;
  importing = true;
  const p = lastTurn.then(fn).finally(() => { if (!--inLine) { importing = false; soonKinds(1200); soonVz(2500); soonLevels(2000); } });
  lastTurn = p.catch(() => {});
  return p;
}

// Con la pantalla bloqueada el móvil pausa la app, así que no se deja apagar mientras se importa mucho; ni mientras se lee la letra.
const awakeFor = new Set(); // para qué tiene que seguir encendida
let wakeLock = null;
let wakePending = false;
function stayAwake(on, why = 'work') {
  if (on) awakeFor.add(why); else awakeFor.delete(why);
  return holdScreen();
}
async function holdScreen() {
  try {
    if (awakeFor.size) {
      if (wakeLock || wakePending || !navigator.wakeLock || document.visibilityState !== 'visible') return;
      wakePending = true;
      const w = await navigator.wakeLock.request('screen').finally(() => { wakePending = false; });
      if (!awakeFor.size) { w.release().catch(() => {}); return; }
      wakeLock = w;
      w.addEventListener('release', () => { if (wakeLock === w) wakeLock = null; });
    } else if (wakeLock) {
      const w = wakeLock;
      wakeLock = null;
      await w.release();
    }
  } catch { /* sin bloqueo de pantalla, se sigue igual */ }
}

const saveVideoKeys = () => DB.put('kv', [...S.videoKeys].slice(-3000), 'videoKeys').catch(() => {});

// Al importar carpetas enteras, los .mp4 y .webm que son vídeos se saltan.
async function withoutVideos(files) {
  const keep = [];
  const videos = [];
  for (const f of files) {
    const key = `${f.name}|${f.size}`;
    if (!/\.(mp4|webm)$/i.test(f.name) || S.keys.has(key)) { keep.push(f); continue; }
    if (S.videoKeys.has(key) || (await (await loadTags()).isVideo(f).catch(() => false))) {
      videos.push(f);
      if (!S.videoKeys.has(key)) { S.videoKeys.add(key); saveVideoKeys(); }
    } else keep.push(f);
  }
  return { keep, videos };
}

// Una canción ya guardada entra en la biblioteca que se ve.
function adopt({ t, lyr, art }) {
  S.tracks.set(t.id, t);
  S.keys.set(t.key, t.id);
  if (F.ix) delete F.ix.drop[t.key]; // si se había quitado y se vuelve a añadir, ya no está quitada
  if (art && !artColors.has(art.id)) { artColors.set(art.id, art.color); saveArtColors(); }
  if (lyr) tellLyrics(t.id, lyr);
  indexTrack(t);
  S.ver++;
  S.lib++;
  return t;
}

const isFullError = (e) => !!e && (e.name === 'QuotaExceededError' || /quota|space/i.test(e.message || ''));

// Procesa y guarda archivos en segundo plano, con dos hilos si son muchos.
// todo: [{ i, file, key, at, ref }]. onSong(t, file) y onFail(file) avisan según van terminando.
// ref: el archivo de la carpeta vinculada, si la canción se va a quedar solo allí.
async function addSongs(todo, { onSong, onFail }) {
  let next = 0;
  let full = false;
  const many = todo.length > 12;
  const lane = async (k) => {
    const w = background(k);
    clearTimeout(w.timer);
    let inPage = !(await w.ready).draw; // iPhone con iOS 16.3 o anterior
    if (!inPage) await w.call('import-init', { arts: [...artColors.keys()] }).catch(() => { inPage = true; });
    while (next < todo.length && !full) {
      const part = todo.slice(next, next + (many ? 4 : 1));
      next += part.length;
      const done = new Set();
      if (!inPage) {
        try {
          const r = await w.call('import', { files: part }, (p) => {
            const item = part.find((x) => x.i === p.i);
            done.add(p.i);
            if (p.error) { console.warn('No se pudo añadir', item.file.name, p.error); onFail(item.file); } else onSong(adopt(p), item.file);
          });
          if (r.full) full = true;
          continue;
        } catch { inPage = true; }
      }
      const media = await loadMedia();
      const known = new Set(artColors.keys());
      for (const item of part) {
        if (done.has(item.i) || full) continue;
        try {
          const r = await media.processFile(item.file, item.key, known, item.at);
          await media.store(DB, [{ ...r, ref: item.ref }]);
          onSong(adopt({ t: r.t, lyr: r.lyr, art: r.art }), item.file);
        } catch (e) {
          console.warn('No se pudo añadir', item.file.name, e);
          if (isFullError(e)) { full = true; break; }
          onFail(item.file);
        }
      }
    }
  };
  await Promise.all(Array.from({ length: many ? 2 : 1 }, (_, k) => lane(k)));
  return { full };
}

// Mientras se importa, las canciones van apareciendo sin molestar.
let liveTimer = 0;
function liveRefresh() {
  if (liveTimer) return;
  liveTimer = setTimeout(() => {
    liveTimer = 0;
    if (sheet || playerOpen || document.hidden || Date.now() - lastTouch < 900) { if (importing) liveRefresh(); return; }
    whenFree(render);
  }, 1100);
}

// Huella de un audio: unos bytes de cinco sitios. Con el mismo tamaño, sirve para reconocer la misma canción aunque
// se llame distinto («Canción 2.mp3»).
async function fingerprint(f) {
  const n = 2048;
  const parts = [0, 0.25, 0.5, 0.75, 1].map((k) => Math.floor(Math.max(0, f.size - n) * k)).map((at) => f.slice(at, at + n));
  const hash = await crypto.subtle.digest('SHA-1', await new Blob(parts).arrayBuffer());
  return String.fromCharCode(...new Uint8Array(hash));
}

// Añade archivos a la biblioteca. onFile(archivo, estado, id) cuenta qué ha pasado con cada uno:
// 'new' añadida, 'known' ya estaba, 'video' es un vídeo, 'bad' no se puede leer (los que no caben no se avisan).
// source: de dónde vienen («Música»). quiet: sin avisos si no hay nada nuevo. refs(archivo): para no copiar el audio.
// inView(): si la pantalla ya enseña cómo va, el aviso flotante sobra.
const importFiles = (list, opts) => { const files = [...list]; return inTurn(() => addFiles(files, opts)); };

async function addFiles(list, { quiet = false, fromFolder = false, skipVideos = fromFolder, source = '', refs = null, onFile = null, inView = null } = {}) {
  let files = list.filter(isAudioFile);
  let videos = 0;
  if (skipVideos && files.length) {
    const r = await withoutVideos(files);
    files = r.keep;
    videos = r.videos.length;
    r.videos.forEach((f) => onFile?.(f, 'video'));
  }
  const videoNote = videos ? `. ${plural(videos, 'vídeo no se ha añadido', 'vídeos no se han añadido')}` : '';
  if (!files.length) {
    if (!quiet) {
      toast(videos ? `No hay canciones nuevas en esa carpeta${videoNote}` : fromFolder ? 'No hay canciones en esa carpeta' : 'No hay archivos de audio en lo que has elegido', { ms: videos ? 4200 : 2600 });
    }
    return [];
  }
  const added = [];
  const todo = [];
  const again = []; // repetidas dentro de lo que se está añadiendo: se cuentan al final, cuando ya se sabe cuál es la canción
  const seen = new Set();
  const sizes = new Map(); // tamaño → canciones de Onda ({ t }) y archivos nuevos ({ f, key }) que ocupan lo mismo, sin mirar (wait) o por su huella (by)
  const note = (size, x) => { const g = sizes.get(size); if (g) g.wait.push(x); else sizes.set(size, { wait: [x], by: null }); };
  const print = (x) => (x.print ??= (x.f ? fingerprint(x.f) : x.t.src === 'dir' ? Promise.resolve(null) : audioOf(x.t).then(fingerprint)).catch(() => null));
  const twin = async (me) => {
    const g = sizes.get(me.f.size);
    const mine = g && (await print(me));
    if (!mine) return null;
    g.by ??= new Map();
    for (const x of g.wait.splice(0)) { const p = await print(x); if (p && !g.by.has(p)) g.by.set(p, x); }
    return g.by.get(mine) || null;
  };
  for (const t of S.tracks.values()) note(t.size, { t });
  const start = Date.now();
  let dup = 0;
  let failed = 0;
  for (const f of files) {
    const key = `${f.name}|${f.size}`;
    if (S.keys.has(key)) { dup++; onFile?.(f, 'known', S.keys.get(key)); continue; }
    if (seen.has(key)) { dup++; again.push([f, key]); continue; }
    const me = { f, key };
    const same = await twin(me);
    if (same) {
      dup++;
      if (same.t) onFile?.(f, 'known', same.t.id); else again.push([f, same.key]);
      continue;
    }
    seen.add(key);
    note(f.size, me);
    todo.push({ i: todo.length, file: f, key, at: start + todo.length, ref: refs?.(f) }); // at: conserva el orden aunque se procesen a la vez
  }
  const total = todo.length;
  if (!total) {
    if (!quiet) toast(fromFolder ? `No hay canciones nuevas en esa carpeta${videoNote}` : dup === 1 ? 'Esa canción ya está en tu biblioteca' : 'Esas canciones ya están en tu biblioteca');
    return [];
  }
  if (total > 3) stayAwake(true);
  let told = false;
  const say = (msg, o) => {
    if (!inView?.()) { toast(msg, o); told = true; } else if (told) { toastEl.classList.remove('show'); told = false; }
  };
  const where = source ? ` de «${source}»` : '';
  const progress = () => {
    if (total === 1) say(`Añadiendo una canción${where}…`, { ms: 60000 });
    else say(`Añadiendo canciones${where}: ${nf.format(added.length + failed)} de ${nf.format(total)}`, { ms: 60000, progress: (added.length + failed) / total });
  };
  progress();
  const { full } = await addSongs(todo, {
    onSong(t, file) { added.push(t); onFile?.(file, 'new', t.id); progress(); liveRefresh(); },
    onFail(file) { failed++; onFile?.(file, 'bad'); progress(); },
  });
  for (const [f, first] of again) { const id = S.keys.get(first); if (id || !full) onFile?.(f, id ? 'known' : 'bad', id); }
  stayAwake(false);
  clearTimeout(liveTimer);
  liveTimer = 0;
  rebuild();
  whenFree(render);
  let msg = added.length ? (added.length === 1 ? `«${added[0].title}» añadida${source ? ` desde «${source}»` : ''}` : `${plural(added.length, source ? 'canción nueva' : 'canción añadida', source ? 'canciones nuevas' : 'canciones añadidas')}${where}`) : 'No se ha añadido ninguna canción';
  if (dup && !fromFolder) msg += `. ${dup === 1 ? 'Una ya estaba' : `${dup} ya estaban`} en tu biblioteca`;
  if (failed) msg += `. ${plural(failed, 'archivo no se ha podido leer', 'archivos no se han podido leer')}`;
  msg += videoNote;
  if (full) msg = 'No queda espacio para más canciones en este dispositivo';
  say(msg, { ms: 4200 });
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

// ═════════════════════════ Carpeta vinculada ═════════════════════════
// Onda recuerda lo que ha visto en la carpeta (folder.js) y solo añade lo nuevo. Se revisa sola al abrir la app, al volver
// a ella y, en el ordenador, en cuanto cambia algo dentro.
// Permiso: en el ordenador, Chrome puede recordarlo para siempre; en Android lo olvida al cerrar la app.

const F = {
  ix: null,          // lo que se sabe de la carpeta (ver folder.js)
  state: '',         // '' sin mirar | 'busy' | 'ok' | 'locked' falta permiso | 'lost' no se encuentra | 'error'
  run: null,         // comprobación en marcha
  pending: new Map(), // ruta → archivo que se está añadiendo
  keep: 0,           // archivos que habría que borrar de la carpeta y falta permiso
  others: [],        // archivos que no son canciones
  asked: false,      // ya se ha pedido permiso desde que se abrió la app
  linked: false,     // vinculada desde que se abrió la app
  note: '',          // avance de la comprobación
  banner: '',
  stop: null,        // para dejar de vigilarla
  ver: 0,
};
const isSongName = (name) => AUDIO_EXT.test(name);
const folderIndex = async () => F.ix || (F.ix = await (await loadFolder()).readIndex(S.folder.name));
const saveFolder = async () => { if (F.ix && S.folder) await (await loadFolder()).saveIndex(F.ix); };

// Vuelve a pintar lo que dependa de la carpeta, si está a la vista.
function folderChanged() {
  F.ver++;
  for (const st of Object.values(NAV.stacks)) for (const e of st) if (e.v === 'folder' || e.v === 'settings') e.stale = true;
  const b = folderBanner();
  if (b !== F.banner) { F.banner = b; render(); return; }
  if (shown?.stale) { if (playerOpen) viewDirty = true; else whenFree(() => { if (shown?.stale) refresh(); }); }
}
let folderTimer = 0;
const folderSoon = () => { if (!folderTimer) folderTimer = setTimeout(() => { folderTimer = 0; folderChanged(); }, 700); };

// manual: la ha pedido el usuario (se comprueba todo y se dice cómo está, aunque no haya nada nuevo).
function syncFolder({ manual = false } = {}) {
  if (!S.folder) return Promise.resolve();
  if (!F.run) {
    F.run = lookFolder(manual)
      .catch((e) => { console.warn('Carpeta:', e); F.state = 'error'; if (manual) toast('No se ha podido revisar la carpeta'); })
      .finally(() => { F.run = null; F.note = ''; F.pending.clear(); folderChanged(); });
  } else if (manual) toast(`Ya se está revisando «${S.folder.name}»`, { ms: 1600 });
  return F.run;
}

async function lookFolder(manual) {
  const dir = S.folder;
  const Folder = await loadFolder();
  const ix = await folderIndex();
  F.state = 'busy';
  F.note = '';
  folderChanged();
  let r;
  try {
    r = await Folder.scan(dir, ix, {
      isAudio: isSongName,
      light: IS_ANDROID,
      full: manual,
      onTick: (n, of) => { F.note = of ? `${nf.format(n)} de ${nf.format(of)}` : `${nf.format(n)} archivos`; const el = $('#folder-state span'); if (el) el.textContent = folderStatus(); },
    });
  } catch (e) {
    F.state = e.name === 'NotAllowedError' ? 'locked' : e.name === 'NotFoundError' ? 'lost' : 'error';
    if (manual) toast(F.state === 'lost' ? `No se encuentra la carpeta «${dir.name}»` : F.state === 'locked' ? 'Onda necesita permiso para mirar la carpeta' : 'No se ha podido revisar la carpeta', { ms: 4000 });
    return;
  }
  if (S.folder !== dir) return; // se ha cambiado de carpeta mientras tanto
  F.others = r.others;
  const before = Object.keys(ix.files).length;
  const info = (x) => ({ s: x.file.size, m: x.file.lastModified });

  // Movidos de sitio o con otro nombre: siguen siendo la misma canción.
  for (const x of r.moved) {
    const old = ix.files[x.from];
    const wasKey = `${x.from.slice(x.from.lastIndexOf('/') + 1)}|${old.s}`;
    const key = `${x.name}|${x.file.size}`;
    delete ix.files[x.from];
    ix.files[x.path] = { ...old, ...info(x), gone: undefined };
    if (ix.drop[wasKey]) ix.drop[key] = 1;
    const t = S.tracks.get(old.id);
    if (!t) continue;
    if (S.keys.get(t.key) === t.id) S.keys.delete(t.key);
    Object.assign(t, { key, fileName: x.name });
    S.keys.set(key, t.id);
    await DB.batch(['tracks', 'files'], (s) => { s('tracks').put(t); if (t.src === 'dir') s('files').put(x.handle, t.id); });
  }

  // Los que ya no están. Una canción que solo vivía en la carpeta se queda en la biblioteca, marcada, por si vuelve.
  for (const p of r.gone) {
    if (S.tracks.get(ix.files[p].id)?.src === 'dir') ix.files[p].gone = 1; else delete ix.files[p];
  }
  for (const p of r.back) delete ix.files[p].gone;

  // Nuevos: los que ya estaban en Onda solo se apuntan; los que quitaste de Onda no vuelven a entrar solos.
  const todo = [];
  for (const x of r.fresh) {
    const key = `${x.name}|${x.file.size}`;
    const id = S.keys.get(key);
    if (id) {
      ix.files[x.path] = { ...info(x), id };
      if (S.tracks.get(id)?.src === 'dir') await DB.put('files', x.handle, id).catch(() => {}); // vuelve a estar accesible
    } else if (ix.drop[key]) ix.files[x.path] = info(x);
    else todo.push(x);
  }
  for (const x of r.changed) if (!ix.files[x.path].id && !ix.drop[`${x.name}|${x.file.size}`]) todo.push(x);
  const updated = r.changed.filter((x) => S.tracks.has(ix.files[x.path].id));

  let added = 0;
  if (todo.length) {
    F.pending = new Map(todo.map((x) => [x.path, x.file.size]));
    folderChanged();
    const byFile = new Map(todo.map((x) => [x.file, x]));
    await importFiles(todo.map((x) => x.file), {
      fromFolder: true,
      quiet: true,
      source: dir.name,
      refs: S.settings.folderMode === 'dir' ? (f) => byFile.get(f).handle : null,
      onFile(f, st, id) {
        const x = byFile.get(f);
        ix.files[x.path] = id ? { ...info(x), id } : { ...info(x), st };
        F.pending.delete(x.path);
        if (st === 'new') added++;
        folderSoon();
      },
    });
  }
  if (updated.length) await inTurn(() => updateSongs(updated, ix));
  if (S.folder !== dir) return;

  let removed = 0;
  F.keep = 0;
  if (S.settings.folderMode === 'move') removed = await clearOriginals(dir, ix, Folder);
  if (removed) toast(`${added ? `${plural(added, 'canción añadida', 'canciones añadidas')} y ${plural(removed, 'archivo borrado', 'archivos borrados')} de la carpeta` : `${plural(removed, 'archivo borrado', 'archivos borrados')} de la carpeta: ya estaban en Onda`}`, { ms: 4000 });
  else if (manual && !added && !updated.length && !todo.length) toast(`«${dir.name}» está al día`, { ms: 1800 });

  // De lo quitado solo se recuerda lo que sigue en la carpeta.
  const keys = new Set(Object.entries(ix.files).map(([p, f]) => `${p.slice(p.lastIndexOf('/') + 1)}|${f.s}`));
  for (const k of Object.keys(ix.drop)) if (!keys.has(k)) delete ix.drop[k];
  ix.checkedAt = Date.now();
  F.state = 'ok';
  if (manual || before !== Object.keys(ix.files).length || r.fresh.length || r.moved.length || r.gone.length || r.changed.length || removed) await Folder.saveIndex(ix);
  if (r.later) setTimeout(() => { if (S.folder === dir) syncFolder(); }, 4000);
}

// Archivos que has cambiado por fuera (etiquetas, otra versión del audio): la canción es la misma y conserva listas y favoritas.
async function updateSongs(list, ix) {
  const media = await loadMedia();
  const known = new Set(artColors.keys());
  let n = 0;
  for (const x of list) {
    const t = S.tracks.get(ix.files[x.path].id);
    if (!t) continue;
    if (list.length > 3) toast(`Actualizando canciones: ${nf.format(n)} de ${nf.format(list.length)}`, { ms: 60000, progress: n / list.length });
    try {
      const key = `${x.name}|${x.file.size}`;
      const r = await media.processFile(x.file, key, known, t.addedAt);
      if (S.keys.get(t.key) === t.id) S.keys.delete(t.key);
      const over = ['key', 'fileName', 'size', 'type', ...(t.edited ? [] : ['title', 'artist', 'album', 'albumArtist', 'genre', 'year', 'trackNo', 'discNo'])];
      for (const k of over) t[k] = r.t[k];
      if (r.t.duration) t.duration = r.t.duration;
      const oldArt = t.artId;
      if (r.t.artId) t.artId = r.t.artId;
      const lyr = t.lyrics === 'found' ? null : r.lyr;
      if (lyr) t.lyrics = 'found';
      await media.store(DB, [{ t, blob: r.blob, art: r.art, lyr, ref: t.src === 'dir' ? x.handle : null }]);
      if (r.art) { artColors.set(r.art.id, r.art.color); saveArtColors(); }
      if (oldArt && oldArt !== t.artId && !allTracks().some((o) => o.artId === oldArt)) {
        forgetArts([oldArt]);
        await DB.batch(['art'], (s) => { s('art').delete(oldArt); s('art').delete(THUMB + oldArt); });
      }
      if (lyr) { lyricsMem.delete(t.id); tellLyrics(t.id, lyr); }
      S.keys.set(key, t.id);
      ix.files[x.path] = { ...ix.files[x.path], s: x.file.size, m: x.file.lastModified };
      n++;
    } catch (e) { console.warn('No se pudo actualizar', x.path, e); if (isFullError(e)) break; }
  }
  if (!n) return;
  rebuild();
  whenFree(render);
  if (curTrack()) { updateMini(); updatePlayerUI(); }
  toast(n === 1 ? 'Una canción actualizada desde la carpeta' : `${plural(n, 'canción actualizada', 'canciones actualizadas')} desde la carpeta`);
}

// Modo «Solo en Onda»: borra de la carpeta los archivos cuya copia está entera dentro de Onda.
async function clearOriginals(dir, ix, Folder) {
  const can = (await dir.queryPermission({ mode: 'readwrite' }).catch(() => 'denied')) === 'granted';
  let n = 0;
  for (const [path, f] of Object.entries(ix.files)) {
    const t = f.id && S.tracks.get(f.id);
    if (!t || t.src === 'dir') continue;
    if (!can) { F.keep++; continue; }
    const copy = await DB.get('files', t.id).catch(() => null);
    if (!(copy instanceof Blob) || copy.size !== f.s) continue;
    try { await Folder.remove(dir, path); delete ix.files[path]; n++; } catch (e) { console.warn('No se pudo borrar', path, e); }
  }
  return n;
}

// ─── Permiso ───

const folderPerm = () => (S.settings.folderMode === 'move' ? 'readwrite' : 'read');

// Al abrir la app o volver a ella. Si el navegador recuerda el permiso, se revisa sin molestar;
// si no, se pide en cuanto toques la app (el navegador no deja pedirlo antes).
async function checkFolder() {
  if (!S.folder || !CAN_LINK_FOLDER || !S.settings.folderAuto) return;
  const ix = await folderIndex();
  const p = await S.folder.queryPermission({ mode: 'read' }).catch(() => 'denied');
  if (p === 'granted') {
    // Al recargar, o al venir de otra página del mismo sitio, sigue valiendo el permiso de esta vez: eso no es tenerlo para siempre.
    const again = performance.getEntriesByType?.('navigation')[0]?.type !== 'navigate' || document.referrer.startsWith(location.origin);
    if (!F.asked && !F.linked && !again && !ix.always) { ix.always = true; saveFolder(); }
    watchFolder();
    await syncFolder();
    return;
  }
  if (ix.always) { ix.always = false; saveFolder(); }
  F.state = 'locked';
  folderChanged();
  if (!F.asked && (ix.no || 0) < 2) armFolder();
}

let armed = false;
function armFolder() {
  if (armed) return;
  armed = true;
  const off = () => { armed = false; document.removeEventListener('click', ask); };
  const ask = (ev) => {
    if (!S.folder || F.asked || F.state !== 'locked') { off(); return; }
    // Lo que abre un selector o el teclado necesita el toque para sí.
    if (ev.target.closest?.('input, textarea, select, label, a[href], form, [data-act^="pick-"], [data-act="link-folder"], [data-act="ask-folder"]')) return;
    if (navigator.userActivation && !navigator.userActivation.isActive) return;
    off();
    askFolder();
  };
  document.addEventListener('click', ask);
}

// Pide permiso para la carpeta y, si se da, la revisa. Tiene que llamarse dentro de un toque.
async function askFolder({ manual = false } = {}) {
  const dir = S.folder;
  F.asked = true;
  const wait = dir.requestPermission({ mode: folderPerm() });
  // En el ordenador, Chrome ofrece recordar el permiso si ya se lo diste en la visita anterior.
  const tip = !IS_ANDROID ? 'Si aparece «Permitir en todas las visitas», elígelo y no volverá a preguntar'
    : F.ix?.tip ? '' : 'Android pide este permiso cada vez que abres la app desde cero';
  const tipTimer = tip && setTimeout(() => toast(tip, { ms: 30000 }), 150); // solo si el navegador llega a preguntar
  let p = await wait.catch(() => 'denied');
  if (p !== 'granted' && folderPerm() !== 'read') p = await dir.queryPermission({ mode: 'read' }).catch(() => 'denied'); // sin permiso para borrar, al menos se puede mirar
  clearTimeout(tipTimer);
  if (tip && toastText.textContent === tip) toastEl.classList.remove('show');
  const ix = await folderIndex();
  ix.tip = 1;
  ix.no = p === 'granted' ? 0 : (ix.no || 0) + 1;
  saveFolder();
  if (p !== 'granted') { F.state = 'locked'; folderChanged(); return false; }
  watchFolder();
  syncFolder({ manual });
  soonVz(4000); // las canciones de la carpeta ya se pueden escuchar
  return true;
}

async function watchFolder() {
  if (F.stop || !S.folder) return;
  const Folder = await loadFolder();
  if (!F.stop) F.stop = Folder.watch(S.folder, () => { if (S.settings.folderAuto) syncFolder(); }) || null;
}

// ─── Vincular y desvincular ───

async function linkFolder() {
  let dir;
  try {
    dir = await window.showDirectoryPicker({ id: 'onda-musica', mode: folderPerm(), startIn: 'music' });
  } catch (e) {
    if (e.name !== 'AbortError') toast('No se ha podido vincular la carpeta');
    return;
  }
  await useFolder(dir);
}
async function useFolder(dir) {
  const Folder = await loadFolder();
  if (F.run) await F.run;
  const same = !!S.folder && await S.folder.isSameEntry(dir).catch(() => false);
  const old = F.ix;
  F.stop?.();
  Object.assign(F, { stop: null, linked: true, asked: true, state: '', keep: 0, others: [], ix: same && old ? old : { ...Folder.newIndex(dir.name), drop: old?.drop || {} } });
  S.folder = dir;
  await DB.put('kv', dir, 'folder');
  await saveFolder();
  if (topEntry().v !== 'folder') go({ v: 'folder', path: '' }); else { topEntry().path = ''; render(); }
  watchFolder();
  await syncFolder({ manual: true });
}

async function unlinkFolder() {
  F.stop?.();
  const Folder = await loadFolder();
  Object.assign(F, { ix: null, state: '', keep: 0, others: [], stop: null, linked: false });
  S.folder = null;
  await Folder.forget();
}

// ─── De dónde sale el audio ───

// El audio de una canción: la copia de Onda o, si se guarda solo en la carpeta, el propio archivo.
// ask: se puede pedir permiso (hay un toque de por medio).
async function audioOf(t, { ask = false } = {}) {
  const v = await DB.get('files', t.id);
  if (!v || v instanceof Blob) return v || null;
  if ((await v.queryPermission({ mode: 'read' })) !== 'granted') {
    const ok = ask && (S.folder && F.state !== 'lost' ? await askFolder() : (await v.requestPermission({ mode: 'read' })) === 'granted');
    if (!ok) throw Object.assign(new Error('Sin permiso'), { code: 'locked' });
  }
  return v.getFile();
}

// Cambia dónde se guardan las canciones de la carpeta. Devuelve false si no se ha podido.
async function setFolderMode(mode) {
  const old = S.settings.folderMode;
  if (mode === old || !S.folder) return;
  const mine = [...S.tracks.values()].filter((t) => t.src === 'dir');
  const ix = await folderIndex();
  const paths = Object.entries(ix.files).filter(([, f]) => f.id && !f.gone && S.tracks.has(f.id));
  const bytes = (l) => l.reduce((n, t) => n + (t.size || 0), 0);
  if (mode === 'dir') {
    const both = paths.map(([, f]) => S.tracks.get(f.id)).filter((t) => t.src !== 'dir');
    const ok = !both.length || await confirmSheet({
      title: '¿Dejar las canciones solo en la carpeta?',
      text: `Se borrará la copia que guarda Onda de ${plural(both.length, 'canción', 'canciones')} y quedarán libres ${fmtBytes(bytes(both))}. Seguirán sonando desde la carpeta, así que no la muevas ni la borres.${IS_ANDROID ? ' En Android tendrás que dar permiso cada vez que abras la app para poder escucharlas.' : ''}`,
      yes: 'Solo en la carpeta',
      danger: false,
    });
    if (!ok) return;
  } else if (mine.length) {
    const est = await navigator.storage?.estimate?.().catch(() => null);
    if (est && est.quota - est.usage < bytes(mine) * 1.05) { toast(`No hay sitio: hacen falta ${fmtBytes(bytes(mine))}`, { ms: 4000 }); return; }
  }
  if (mode === 'move') {
    const ok = await confirmSheet({ title: '¿Guardar las canciones solo en Onda?', text: `Los archivos de «${S.folder.name}» que ya estén en Onda se borrarán de la carpeta, y también los que vayas añadiendo. El navegador te pedirá permiso para editarla.`, yes: 'Borrar de la carpeta' });
    if (!ok) return;
    const p = await S.folder.requestPermission({ mode: 'readwrite' }).catch(() => 'denied');
    if (p !== 'granted') { toast('Sin permiso, Onda no puede borrar en esa carpeta', { ms: 3500 }); return; }
  }
  S.settings.folderMode = mode;
  saveSettings();
  folderChanged();
  if (mode === 'dir') await inTurn(() => leaveInFolder(paths));
  else if (mine.length) await inTurn(() => bringToOnda(mine));
  folderChanged();
  syncFolder({ manual: mode === 'move' });
}

// Cambia la copia del audio por una referencia al archivo de la carpeta, comprobando antes que es el mismo.
async function leaveInFolder(paths) {
  const Folder = await loadFolder();
  let n = 0;
  let freed = 0;
  for (const [i, [path, f]] of paths.entries()) {
    const t = S.tracks.get(f.id);
    if (!t || t.src === 'dir') continue;
    if (i % 5 === 0 && paths.length > 8) toast(`Liberando espacio: ${nf.format(i)} de ${nf.format(paths.length)}`, { ms: 60000, progress: i / paths.length });
    try {
      const handle = await Folder.handleAt(S.folder, path);
      if ((await handle.getFile()).size !== t.size) continue;
      t.src = 'dir';
      await DB.batch(['tracks', 'files'], (s) => { s('tracks').put(t); s('files').put(handle, t.id); });
      n++;
      freed += t.size || 0;
    } catch (e) { t.src = undefined; console.warn('Se queda la copia de', path, e); }
  }
  if (n) toast(`${fmtBytes(freed)} liberados`, { ms: 3000 });
}

async function bringToOnda(tracks) {
  let n = 0;
  let missing = 0;
  for (const [i, t] of tracks.entries()) {
    toast(`Copiando a Onda: ${nf.format(i)} de ${nf.format(tracks.length)}`, { ms: 60000, progress: i / tracks.length });
    try {
      const file = await audioOf(t);
      const { src, ...rest } = t;
      await DB.batch(['tracks', 'files'], (s) => { s('tracks').put(rest); s('files').put(file.type === t.type ? file : new Blob([file], { type: t.type }), t.id); });
      delete t.src;
      n++;
    } catch (e) {
      if (isFullError(e)) { toast('No queda espacio en este dispositivo', { ms: 4000 }); return; }
      missing++;
    }
  }
  toast(`${plural(n, 'canción copiada', 'canciones copiadas')} a Onda${missing ? `. ${plural(missing, 'no se ha encontrado', 'no se han encontrado')}` : ''}`, { ms: 3500 });
}

// ═════════════════════════ Borrar los originales (iPhone, con Atajos) ═════════════════════════
// Una web no puede borrar archivos de la app Archivos. Onda le pasa a un atajo la lista exacta
// de archivos que ya ha guardado, y es el atajo quien los borra.

let lastCleanup = null;
const relName = (f) => {
  const r = f.webkitRelativePath || '';
  return r.includes('/') ? r.split('/').slice(1).join('/') : f.name;
};
const openURL = (u) => (window.__ondaOpenURL ? window.__ondaOpenURL(u) : (location.href = u));

function cleanupURL(names) {
  const name = (S.settings.cleanupName || 'Borrar originales Onda').trim();
  return `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${encodeURIComponent(names.join('\n'))}`;
}

function runCleanup() {
  if (lastCleanup && lastCleanup.length) openURL(cleanupURL(lastCleanup));
}

function offerCleanup(names) {
  const mode = S.settings.cleanup;
  if (!mode || mode === 'off' || !names.length) return;
  lastCleanup = names;
  const ask = () => toast(`¿Borrar ${names.length === 1 ? 'el original' : `los ${names.length} originales`} de Archivos?`, { ms: 10000, action: { label: 'Borrar', fn: runCleanup } });
  if (mode !== 'auto') { setTimeout(ask, 1800); return; }
  // Automático: se abre el atajo. Si el navegador no lo deja, queda el botón.
  let left = false;
  const onHide = () => { if (document.visibilityState === 'hidden') left = true; };
  document.addEventListener('visibilitychange', onHide);
  setTimeout(runCleanup, 1200);
  setTimeout(() => { document.removeEventListener('visibilitychange', onHide); if (!left) ask(); }, 4000);
}

async function importFromPicker(files, fromFolder) {
  const names = [];
  const fresh = new Set();
  await importFiles(files, { fromFolder, onFile: (f, st, id) => { if (st === 'new' || st === 'known') names.push(relName(f)); if (st === 'new') fresh.add(id); } });
  if (names.length) offerCleanup(names);
  await copyAmong(files, fresh);
}

// ═════════════════════════ Traer la música de Lark Player ═════════════════════════
// En el iPhone una app no puede leer lo que guarda otra: Lark Player saca las canciones a la app Archivos (Compartir ›
// Guardar en Archivos) y Onda las coge de allí. Cada subcarpeta puede convertirse en una lista.

const CAN_BRING = IS_IOS || (IS_ANDROID && CAN_PICK_DIR); // un iPhone que no deje elegir carpetas puede elegir las canciones
const ODD_MEDIA = /\.(wma|ape|mka|amr|caf|dsf|dff|mid|midi|mov|m4v|3gp|mkv|avi|wmv|flv)$/i;
let bringing = false; // lo próximo que se elija es para esta pantalla
let BR = null;        // lo que ha pasado con la última carpeta elegida

const pathOf = (f) => (f.webkitRelativePath || f.name).split('/');

async function bringSongs(files) {
  const songs = files.filter(isAudioFile);
  const root = files[0].webkitRelativePath ? pathOf(files[0])[0] : '';
  const r = BR = {
    root, state: 'busy', total: songs.length, done: 0, new: 0, known: 0, video: 0, bad: 0,
    videos: [], broken: [], odd: files.filter((f) => !isAudioFile(f) && ODD_MEDIA.test(f.name)).length, lists: [], made: 0,
  };
  render();
  const ids = new Map(); // archivo → canción
  const fresh = new Set();
  const onFile = (f, st, id) => {
    if (st === 'new') fresh.add(id);
    r[st]++;
    r.done++;
    if (st === 'video') r.videos.push(f); else if (st === 'bad') r.broken.push(f.name);
    if (id) ids.set(f, id);
    const el = $('#bring-state');
    if (el) el.textContent = bringStatus(r);
  };
  try {
    if (songs.length) await importFiles(songs, { fromFolder: true, quiet: true, source: root, onFile, inView: () => topEntry().v === 'bring' && !playerOpen });
    await bringLyrics(files, ids);
    await copyAmong(files, fresh);
  } catch (e) {
    console.warn('Traer canciones:', e);
    r.cut = true;
  }
  r.lists = listsIn(songs, ids);
  r.state = 'done';
  if (ids.size) { S.settings.brought = true; saveSettings(); }
  render();
}

// Letras .lrc que estén junto a la canción y se llamen igual.
async function bringLyrics(files, ids) {
  const bare = (f) => pathOf(f).join('/').replace(/\.\w+$/, '').toLowerCase();
  const at = new Map([...ids].map(([f, id]) => [bare(f), id]));
  for (const f of files) {
    const id = /\.lrc$/i.test(f.name) && at.get(bare(f));
    if (!id || S.tracks.get(id)?.lyrics === 'found') continue;
    const text = await f.text().catch(() => '');
    const parsed = parseLRC(text);
    if (parsed) await setLyricsRec(id, { lrc: parsed.synced ? text : null, plain: parsed.synced ? null : parsed.plain, source: 'embedded', offset: 0 });
  }
}

// Carpetas que pueden ser listas: [[nombre, canciones]…]. Las de dentro o, si no hay, la elegida cuando tiene nombre propio.
function listsIn(songs, ids) {
  const lists = new Map();
  for (const f of songs) {
    const path = pathOf(f);
    const id = ids.get(f);
    if (path.length < 3 || !id) continue;
    if (!lists.has(path[1])) lists.set(path[1], []);
    const l = lists.get(path[1]);
    if (!l.includes(id)) l.push(id);
  }
  const all = [...new Set(ids.values())];
  const root = pathOf(songs[0] || { name: '' });
  if (!lists.size && all.length && root.length > 1 && !/^(onda|lark ?player|descargas|downloads?|m[uú]sica|music)$/i.test(root[0])) return [[root[0], all]];
  return [...lists].filter(([, l]) => lists.size > 1 || l.length < all.length).sort((a, b) => collator.compare(a[0], b[0]));
}

function bringStatus(r) {
  if (r.state === 'busy') return `Añadiendo ${nf.format(r.done)} de ${nf.format(r.total)}`;
  if (r.new) return plural(r.new, 'canción nueva en Onda', 'canciones nuevas en Onda');
  return r.known && r.done === r.total ? 'Ya las tenías todas en Onda' : r.total ? 'No se ha podido añadir ninguna' : 'Ahí no hay canciones';
}

// ═════════════════════════ Pasar a un icono nuevo (iPhone) ═════════════════════════
// Al tocar la canción en el Centro de control, iOS busca la app web por el identificador que tenía su manifiesto el día que se
// añadió a la pantalla de inicio. Hasta la 2.3 Onda no llevaba uno que iOS entienda, y por eso abre otra app cualquiera
// (https://bugs.webkit.org/show_bug.cgi?id=267810). Hay que añadirla de nuevo, y cada icono guarda su propia música: las
// canciones salen por tandas a la app Archivos, con las listas y las letras, y el icono nuevo las recoge de allí.

const OLD_ICON = () => IS_IOS && IS_STANDALONE && !S.settings.icon && !!navigator.canShare;
const MOVE_TEST = 5; // la primera tanda es para probar que funciona
const MOVE_MAX = 100;
const NEW_MOVE = () => ({ done: {}, names: {}, bytes: 2e8, full: '' });
const MV = { st: null, step: null, run: 0, asked: 0 }; // st: lo ya guardado (id → huella, id → nombre). step: la tanda siguiente, lista para compartir

const movable = () => allTracks().filter((t) => t.src !== 'dir').sort((a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0) || a.addedAt - b.addedAt);

// Safari solo deja compartir en el mismo toque, así que la tanda se prepara antes.
async function prepareMove() {
  const run = ++MV.run;
  MV.step = null;
  if (!MV.st) {
    MV.st = (await DB.get('kv', 'move').catch(() => null)) || NEW_MOVE();
    if (MV.st.trying) { delete MV.st.trying; fewer(); saveMove(); } // la última vez se cerró a medias: puede que no hubiera memoria para tanto
  }
  const { st } = MV;
  const { ver } = S;
  if (topEntry().v === 'move') render();
  const Move = await loadMove();
  const songs = movable();
  const names = Move.fileNames(songs, st.names);
  const prints = {};
  const lost = []; // no se pueden leer: se dice y no se dan por guardadas
  for (;;) {
    const left = songs.filter((t) => !(t.id in st.done) && !lost.includes(t));
    const tested = songs.some((t) => t.id in st.done);
    const [now = [], ...later] = Move.parts(left, { bytes: st.bytes, max: tested ? MOVE_MAX : MOVE_TEST });
    const files = [];
    for (const t of now) {
      const print = await audioOf(t).then(async (blob) => {
        const p = blob && btoa(await fingerprint(blob)); // de paso, se comprueba que el archivo se deja leer
        if (p) files.push(new File([blob], names.get(t.id), { type: blob.type || t.type || 'audio/mpeg' }));
        return p;
      }).catch(() => '');
      if (run !== MV.run) return;
      if (print) prints[t.id] = print; else lost.push(t);
    }
    if (!files.length && later.length) continue;
    const count = files.length;
    const last = !later.length;
    let at = '';
    if (last && (files.length || !st.full)) {
      const data = await backupData({ names, prints: { ...st.done, ...prints } });
      at = data.exportedAt;
      files.push(new File([JSON.stringify(data)], Move.COPY_NAME, { type: 'application/json' }));
    }
    if (run !== MV.run) return;
    MV.step = { files, prints, names, last, at, ver, made: Date.now(), count, lost, left: files.length ? (tested ? later.length + 1 : Move.parts(later.flat(), { bytes: st.bytes, max: MOVE_MAX }).length + 1) : 0 };
    break;
  }
  if (topEntry().v === 'move') render();
}

const saveMove = () => DB.put('kv', MV.st, 'move').catch(() => {});
const fewer = () => { MV.st.bytes = Math.max(1e6, MV.st.bytes / 2); };
async function moveShared(step) {
  Object.assign(MV.st.done, step.prints);
  for (const id of Object.keys(step.prints)) MV.st.names[id] = step.names.get(id);
  if (step.last) { MV.st.full = step.at; knowCopy(step.at); } // esa copia ha salido de aquí: no hay que volver a aplicarla
  await saveMove();
}

// ═════════════════════════ Importación automática ═════════════════════════

let dbx = null; // configuración de Dropbox (null si no está conectado)
let dropboxBusy = false;
let lastAutoImport = 0;

const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
function fmtAgo(ts) {
  if (!ts) return 'todavía no';
  const s = Math.round((ts - Date.now()) / 1000);
  if (s > -60) return 'hace un momento';
  if (s > -3600) return rtf.format(Math.round(s / 60), 'minute');
  if (s > -86400) return rtf.format(Math.round(s / 3600), 'hour');
  return rtf.format(Math.round(s / 86400), 'day');
}

async function syncDropbox(interactive = false) {
  if (!dbx) { if (interactive) openDropboxSetup(); return; }
  if (navigator.onLine === false) { if (interactive) toast('Sin conexión: no se puede mirar Dropbox'); return; }
  if (dropboxBusy) { if (interactive) toast('Ya se está mirando Dropbox…'); return; }
  dropboxBusy = true;
  const added = [];
  if (interactive) toast('Buscando canciones nuevas en Dropbox…', { ms: 60000 });
  try {
    const Dropbox = await loadDropbox();
    const r = await Dropbox.sync({
      isAudioName: (name) => AUDIO_EXT.test(name),
      isKnown: (name, size) => S.keys.has(`${name}|${size}`),
      importFile: (file) => inTurn(async () => {
        const key = `${file.name}|${file.size}`;
        if (S.keys.has(key)) return 'duplicate';
        let ok = false;
        const { full } = await addSongs([{ i: 0, file, key }], { onSong(t) { added.push(t); ok = true; }, onFail() {} });
        if (full) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
        if (!ok) throw new Error('No se ha podido leer');
        liveRefresh();
        return 'added';
      }),
      onProgress: (i, n) => {
        if (n > 3) stayAwake(true);
        toast(n > 1 ? `Dropbox: añadiendo ${i} de ${n}` : 'Dropbox: añadiendo una canción nueva…', { ms: 120000, progress: n > 1 ? (i - 1) / n : null });
      },
    });
    dbx = await Dropbox.getConfig();
    if (added.length) {
      rebuild();
      whenFree(render);
      if (S.settings.autoLyrics) queueLyrics(added.filter((t) => t.lyrics === 'none').map((t) => t.id));
      if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
    }
    let msg = '';
    if (r.full) msg = 'No queda espacio para más canciones en este dispositivo';
    else if (added.length) msg = added.length === 1 ? `«${added[0].title}» añadida desde Dropbox` : `${plural(added.length, 'canción nueva', 'canciones nuevas')} desde Dropbox`;
    else if (interactive) msg = 'No hay canciones nuevas en Dropbox';
    if (r.failed) msg = `${msg ? `${msg}. ` : ''}${plural(r.failed, 'archivo no se ha podido descargar', 'archivos no se han podido descargar')}`;
    if (msg) toast(msg, { ms: 4200 });
  } catch (e) {
    console.warn('Dropbox:', e);
    if (interactive || e.code === 'revoked' || e.code === 'missing_scope') toast(e.message || 'No se ha podido conectar con Dropbox', { ms: 6000 });
  } finally {
    dropboxBusy = false;
    stayAwake(false);
    if (topEntry().v === 'settings' && !sheet) whenFree(render);
  }
}

// Al abrir la app (o volver a ella) se revisan la carpeta vinculada y Dropbox.
function autoImport(force = false) {
  if (importing || (!force && Date.now() - lastAutoImport < 30000)) return;
  lastAutoImport = Date.now();
  checkFolder().catch((e) => console.warn('Carpeta:', e));
  if (dbx) syncDropbox(false);
}

// ═════════════════════════ Reproductor ═════════════════════════

const audio = $('#audio');
const P = { ctx: [], orig: [], idx: -1, upNext: [], cur: null, fromQueue: false, ctxName: '', ctxRef: null, shuffle: false, repeat: 'off' };
let curURL = null;
let prepared = null;
let pendingSeek = 0;
let counted = false;     // ya se ha apuntado como escuchada
let listened = 0;        // segundos que han sonado de verdad desde que se puso
let errorStreak = 0;
let unlocked = false;
let loadToken = 0;
let switching = false;   // ya se ve la canción nueva, pero su audio aún se está leyendo
let going = false;       // y al llegar tiene que sonar
// El repaso de letras (más abajo) usa el reproductor. ids: las que hay que mirar; i: por cuál va; at: desde qué segundo suena; done: lo que se ha
// dicho de cada una; tried: la letra que se está probando; back: lo que sonaba antes, para volver a ponerlo.
const RV = { on: false, end: false, ids: [], i: 0, at: 0, done: new Map(), tried: null, back: null, turn: 0 };

// En iPhone, la primera reproducción tiene que empezar dentro del toque del usuario.
function unlockAudio() {
  if (unlocked) return;
  unlocked = true;
  if (!P.cur || !audio.src.startsWith('blob:')) {
    audio.src = SILENCE;
    audio.play().catch(() => {});
    return;
  }
  // Ya hay una canción cargada (sesión anterior): basta con llamar a play() dentro del toque. Se para enseguida,
  // salvo que para entonces ya esté puesta la que se ha tocado.
  const url = curURL;
  const wasMuted = audio.muted;
  audio.muted = true;
  audio.play().then(() => { if (curURL === url) audio.pause(); }).catch(() => {}).finally(() => { audio.muted = wasMuted; });
}

const curTrack = () => (P.cur ? S.tracks.get(P.cur) : null);
const curTime = () => (switching ? pendingSeek : pendingSeek || audio.currentTime || 0);
// Con los archivos que van por trozos, el iPhone cree que la canción dura el doble: vale lo que dice el propio archivo (secs).
const doubled = (t) => t?.secs > 0 && audio.duration > t.secs * 1.5;
function curDuration() {
  const t = curTrack();
  const all = !switching && Number.isFinite(audio.duration) && audio.duration > 0 ? (doubled(t) ? t.secs : audio.duration) : t?.duration || 0;
  return Math.min(all, tipsOf(t)?.b || all); // con el paso suave, la canción acaba donde acaba la música
}
// En qué segundo se pasa a la siguiente sin esperar a que se acabe el archivo: lo que queda es silencio.
const endOf = (t) => tipsOf(t)?.b || (doubled(t) ? t.secs - 0.05 : Infinity);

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
  return peekSkip();
}
// La que sonaría al pulsar «Siguiente» (aunque se esté repitiendo una).
function peekSkip() {
  if (P.upNext.length) return P.upNext[0];
  if (P.idx + 1 < P.ctx.length) return P.ctx[P.idx + 1];
  if (P.repeat === 'all' && !P.shuffle && P.ctx.length) return P.ctx[0];
  return null;
}
function peekPrev() {
  if (P.fromQueue && P.idx >= 0) return P.ctx[P.idx];
  if (P.idx > 0) return P.ctx[P.idx - 1];
  if (P.repeat === 'all' && P.ctx.length > 1) return P.ctx[P.ctx.length - 1];
  return null;
}

// ─── El mismo volumen en todas ───
// Cada disco está grabado más fuerte o más flojo, y al pasar de una canción a otra había que tocar el volumen. Onda mide lo fuerte que suena cada una
// (level.js) y la pone a la altura de las demás. Si solo hay que bajarla, se baja el reproductor. En el iPhone una web no puede, y para subir una floja
// no sirve: entonces suena una copia ya corregida. El archivo guardado no cambia.

const LV = 2;          // si cambia la manera de medir, se miden otra vez
const LV_STEP = 1.505; // un archivo se sube o se baja a saltos de estos decibelios
const LEVELS = { low: [-18, 'Suave'], mid: [-14, 'Normal'], high: [-11, 'Alto'] }; // a cuánto se ponen todas (LUFS): el normal es el de Spotify
// Si se puede bajar el reproductor. En el iPhone no vale con probar: hace como que lo acepta y al momento lo deja otra vez como estaba.
const CAN_TURN = !IS_IOS && (() => { const v = audio.volume; audio.volume = 0.5; const ok = audio.volume === 0.5; audio.volume = v; return ok; })();
const inBack = (job, data, give) => background().call('level', { job, ...data }, null, give).catch(async (e) => {
  if (e.message !== 'bg') throw e;
  return (await import('./level.js')).JOBS[job](data); // sin hilos, aquí mismo
});

// En cada canción se apunta lv: { v, n: tamaño del archivo medido, l: lo fuerte que suena, p: su pico, a y b: en qué segundo empieza y acaba de
// verdad (ver «Paso suave») }, no: 1 si no se ha podido medir y raw: 1 si se ha medido pero el archivo no se puede cambiar.
const lvDue = (t) => t.lv?.v !== LV || t.lv.n !== (t.size || 0);
const lvFails = new Map(); // las veces que la copia corregida de una canción no ha sonado en esta visita: a la segunda, se queda como está
// Los decibelios que hay que subirla o bajarla. Una floja se sube hasta donde llega sin distorsionar, y 6 como mucho.
function gainOf(t) {
  if (!S.settings.even || lvDue(t) || t.lv.no || lvFails.get(t.id) > 1) return 0;
  const want = (LEVELS[S.settings.level] || LEVELS.mid)[0] - t.lv.l;
  return want < 0 ? want : Math.max(0, Math.min(want, 6, -1.5 - t.lv.p));
}

const gauging = new Map(); // id → medida en marcha
function gauge(t, file = null) {
  if (!gauging.has(t.id)) gauging.set(t.id, gaugeNow(t, file).finally(() => gauging.delete(t.id)));
  return gauging.get(t.id);
}
async function gaugeNow(t, file) {
  file ||= await audioOf(t);
  if (!file) throw new Error('Sin audio');
  const lv = { v: LV, n: t.size || 0 };
  let got = null;
  if (file.size < 80e6) { // una mezcla de dos horas no cabe en la memoria de un móvil: se queda como está
    const { can, seek, sample, ends } = await inBack('parts', { blob: file });
    if (can || CAN_TURN) {
      const spec = ({ data, ...x }) => x;
      // Lo que se midió con la 3.1 vale: solo falta ver dónde empieza y dónde acaba.
      const was = t.lv?.v === 1 && t.lv.n === lv.n && !t.lv.no;
      const loud = was ? { l: t.lv.l, p: t.lv.p } : sample && (await hearPart(sample.data, sample.hz, 'loud', { sample: spec(sample) }, sample.secs))?.lv;
      const ed = loud && ends && (await hearPart(ends.data, ends.hz, 'edges', { l: loud.l, ends: spec(ends) }, ends.secs))?.ed;
      if (ed) got = { ...loud, ...ed };
      // Entera, si es corta o no se ha podido por trozos. Las largas, a la mitad de calidad: ocupan la mitad y casi no cambia.
      const secs = t.secs || t.duration || 0;
      if (!got && secs < 420) got = (await hearPart(await file.arrayBuffer(), secs < 90 ? 44100 : 24000, 'loud'))?.lv;
      got ||= loud;
      if (got?.a && !seek) got = { ...got, a: 0 };
    }
  }
  if (S.tracks.get(t.id) !== t) return;
  t.lv = got ? { ...lv, ...got } : { ...lv, no: 1 };
  saveSoon(t);
}
const decoders = new Map(); // uno para cada frecuencia
function decoderAt(hz) {
  if (!decoders.has(hz)) { let c; try { c = new OfflineAudioContext(1, 1, hz); } catch { c = new OfflineAudioContext(1, 1, 44100); } decoders.set(hz, c); }
  return decoders.get(hz);
}
// Descifra un trozo de sonido y se lo pasa a level.js. secs: lo que tiene que durar; si no, es que no lo ha entendido.
async function hearPart(data, hz, job, more = {}, secs = 0) {
  const buf = await decoderAt(hz).decodeAudioData(data).catch(() => null);
  if (!buf || (secs && Math.abs(buf.duration - secs) > 0.3)) return null;
  const chans = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, c) => buf.getChannelData(c).slice());
  return inBack(job, { chans, hz: buf.sampleRate, ...more }, chans.map((c) => c.buffer));
}

// ─── Paso suave entre canciones ───
// La música baja poco a poco al final de cada canción y sube al empezar la siguiente, sin esperar en silencio: se empieza y se acaba donde de
// verdad hay música (lv.a y lv.b). Como el volumen no se puede mover en el iPhone, la subida y la bajada van dentro de la copia que suena.

const SOFT = { low: [2, 0.7, 'Corto'], mid: [4, 1.1, 'Normal'], high: [8, 2, 'Largo'] }; // los segundos que tarda en bajar y en subir
// Un disco puesto en su orden suena tal cual: muchos enlazan una canción con otra.
const softOn = () => !!S.settings.soft && !RV.on && !(P.ctxRef?.type === 'album' && !P.shuffle && !P.fromQueue && !P.upNext.length);
const tipsOf = (t) => (softOn() && t?.lv?.v === LV && t.lv.b ? t.lv : null);
const startOf = (t) => tipsOf(t)?.a || 0;
// La bajada y la subida que le tocan. fresh: entra detrás de otra, así que sube.
function softOf(t, fresh) {
  const x = tipsOf(t);
  if (!x || x.raw) return {};
  const most = (x.b - x.a) * 0.12; // en una muy corta, menos
  const [down, up] = (SOFT[S.settings.softLen] || SOFT.mid).slice(0, 2).map((v) => Math.min(v, most));
  // Las dos puntas de la curva casi no se oyen: se quedan fuera, para que no parezca un silencio.
  return { down: [x.b - down * 0.9, x.b + down * 0.1], up: fresh ? [x.a - up * 0.1, x.a + up * 0.9] : null };
}

// La canción, lista para sonar a su volumen y con su entrada y su salida: { blob, vol: a cuánto va el reproductor, mark: qué se le ha cambiado al
// archivo; '' si es el original }. patience: si tarda más, suena tal cual. fresh: va detrás de otra.
function atLevel(t, blob, patience, fresh = false) {
  const plain = { blob, vol: 1, mark: '' };
  if (!S.settings.even && !softOn()) return plain;
  const work = async () => {
    if (lvDue(t)) await gauge(t, blob);
    if (lvFails.get(t.id) > 1) return plain;
    const db = gainOf(t);
    const vol = CAN_TURN && db < 0 ? 10 ** (db / 20) : 1;
    const steps = t.lv.raw || vol < 1 ? 0 : db > 0 ? Math.floor(db / LV_STEP) : Math.round(db / LV_STEP);
    const { up, down } = softOf(t, fresh);
    if (!steps && !down) return { ...plain, vol };
    const { data } = await inBack('turn', { blob, steps, up, down });
    if (data) return { blob: new Blob([data], { type: blob.type }), vol, mark: [steps, ...(down || [])].join() };
    t.lv = { ...t.lv, raw: 1 }; // por dentro es de un tipo que no se puede cambiar
    saveSoon(t);
    return { ...plain, vol };
  };
  return Promise.race([work().catch((e) => { console.warn('Volumen:', t.title, e); return plain; }), sleep(patience).then(() => plain)]);
}

// Al cambiar el ajuste, se nota al momento en la que suena.
let curMark = '';
let relevels = 0;
async function relevel() {
  const turn = ++relevels;
  if (prepared) { URL.revokeObjectURL(prepared.url); prepared = null; }
  prepareNext();
  if (switching) { setTimeout(() => { if (turn === relevels) relevel(); }, 1000); return; } // la que está entrando salió con lo de antes
  const t = curTrack();
  if (!t || !audio.src.startsWith('blob:')) return;
  const token = loadToken;
  const blob = await audioOf(t).catch(() => null);
  if (!blob) return;
  const out = await atLevel(t, blob, 6000);
  if (turn !== relevels || token !== loadToken) return; // se ha vuelto a cambiar, o ya suena otra
  if (out.mark !== curMark) {
    const old = curURL;
    const paused = audio.paused;
    pendingSeek = audio.currentTime;
    curMark = out.mark;
    curURL = URL.createObjectURL(out.blob);
    audio.src = curURL;
    if (paused) audio.load(); else audio.play().catch(() => {});
    URL.revokeObjectURL(old);
  }
  audio.volume = out.vol;
}

// Con la app en calma se miden todas, para que al tocar cualquiera ya se sepa: primero, las que van a sonar. Es una sola vez.
const LVQ = { run: false, left: 0, all: 0, bad: new Set() }; // bad: las que no se han podido leer en esta visita
let lvTimer = 0;
function soonLevels(ms = 4000) { clearTimeout(lvTimer); lvTimer = setTimeout(() => pumpLevels().catch((e) => console.warn(e)), ms); }
async function pumpLevels() {
  const can = () => (S.settings.even || S.settings.soft) && !document.hidden && !importing && !aiBusy() && !DB.stuck();
  if (LVQ.run || !can()) return;
  LVQ.run = true;
  try {
    const due = (t) => t && lvDue(t) && !LVQ.bad.has(t.id) && !(t.src === 'dir' && F.state === 'locked');
    const list = allTracks().filter(due).sort((a, b) => (a.lastPlayedAt || 0) - (b.lastPlayedAt || 0) || a.addedAt - b.addedAt); // se coge del final: las últimas que se han escuchado
    LVQ.left = LVQ.all = list.length;
    while (LVQ.left && can()) {
      const near = [P.cur, peekSkip(), ...P.upNext.slice(0, 3), ...P.ctx.slice(P.idx + 1, P.idx + 5)].map((id) => S.tracks.get(id)).find(due);
      let t = near;
      while (!t && list.length) { const x = list.pop(); if (due(x) && S.tracks.get(x.id) === x) t = x; }
      if (!t) break;
      await gauge(t).catch((e) => { console.warn('Volumen:', t.title, e); LVQ.bad.add(t.id); });
      LVQ.left = Math.max(0, LVQ.left - 1);
      if (LVQ.left % 10 === 0) flushSaves();
      paintLevels();
      await new Promise((r) => { whenIdle(r); });
      await sleep(120);
    }
    if (can()) LVQ.left = 0;
  } finally {
    LVQ.run = false;
    flushSaves();
    paintLevels();
  }
}
function lvCell() {
  if (!S.settings.even && !S.settings.soft) return '';
  if (LVQ.run && LVQ.all > 2) return `<div class="cell"><span class="grow">Midiendo tus canciones<span class="meter"><i style="transform:scaleX(${(1 - LVQ.left / LVQ.all).toFixed(3)})"></i></span><small>${nf.format(LVQ.all - LVQ.left)} de ${nf.format(LVQ.all)}. Puedes seguir usando Onda.</small></span></div>`;
  const no = allTracks().filter((t) => t.lv?.no || t.lv?.raw).length;
  return no && !CAN_TURN ? `<div class="cell"><span class="grow">Se quedan como están<small>Su formato (FLAC, HE-AAC…) no deja cambiar el volumen.</small></span><span class="val">${nf.format(no)}</span></div>` : '';
}
function paintLevels() { const box = $('.lv-job'); if (box) morph(box, lvCell()); }

let prepareTimer = 0;
// ¿Está lista? Lo está mientras le toque el mismo paso que cuando se preparó (un disco en su orden no lo lleva) o se siga escuchando lo mismo.
const isReady = (id) => prepared?.id === id && (prepared.soft === softOn() || (prepared.ctx === P.ctx && prepared.mixed === P.shuffle));
function prepareNext() {
  clearTimeout(prepareTimer);
  prepareTimer = setTimeout(async () => {
    const id = peekNext();
    if (!id || id === P.cur) return;
    const t = S.tracks.get(id);
    if (t?.artId) loadArt(t.artId, 'full').then((a) => a && warmCover(a)); // carátula ya descodificada para el cambio
    if (t && lyricsMode && !noLyrics(t)) getLyricsRec(id).catch(() => {}); // y su letra, a mano
    if (!t || isReady(id)) return;
    const blob = await audioOf(t).catch(() => null);
    const turn = relevels;
    const way = { soft: softOn(), ctx: P.ctx, mixed: P.shuffle };
    const out = blob && await atLevel(t, blob, 20000, true);
    if (!out || peekNext() !== id || turn !== relevels) return;
    if (prepared) URL.revokeObjectURL(prepared.url);
    prepared = { id, url: URL.createObjectURL(out.blob), vol: out.vol, mark: out.mark, ...way };
  }, 1500);
}

async function loadAndPlay(id, { autoplay = true, at = 0, dir = 1, plain = false } = {}) {
  const t = S.tracks.get(id);
  if (!t) return;
  const token = ++loadToken;
  if (ears.t && ears.t !== t) saveSoon(ears.t); // lo que se ha escuchado de la anterior
  P.cur = id;
  counted = false;
  listened = 0;
  pendingSeek = at > 1 ? at : startOf(t);
  switching = true;
  going = autoplay;
  if (autoplay && !RV.on) {
    t.lastPlayedAt = Date.now();
    staleAll(); // cambian «Sin escuchar» y las listas de lo último: lo que ya está pintado, al volver a verse
    saveSoon(t);
    lyricsOnPlay(t);
    vzTurn();
  }
  onTrackChange(t, dir); // primero lo que se ve; el audio llega unos milisegundos después
  let url;
  let out;
  if (isReady(id)) {
    out = prepared;
    url = prepared.url;
    prepared = null;
  } else {
    if (prepared?.id === id) { URL.revokeObjectURL(prepared.url); prepared = null; } // estaba lista para otra cosa
    let blob = null;
    let why = null;
    // Si tarda, la de antes no puede seguir sonando con el nombre de esta. Con la app detrás sí: en silencio, el iPhone la pararía del todo.
    const wait = () => token === loadToken && switching;
    const slow = [setTimeout(() => { if (wait() && !document.hidden) audio.pause(); }, 250), setTimeout(() => { if (wait() && going && !importing) tellStuck(`El audio de «${t.title}» no llega. Se arregla volviendo a abrir Onda`, true); }, 7000)];
    try { blob = await audioOf(t, { ask: autoplay && navigator.userActivation?.isActive !== false }); } catch (e) { why = e; }
    if (token !== loadToken || !blob) slow.forEach(clearTimeout);
    if (token !== loadToken) return; // ya se ha pedido otra
    if (!blob) { cantPlay(t, why, going); return; }
    out = plain ? { blob, vol: 1, mark: '' } : await atLevel(t, blob, document.hidden ? 300 : 900); // con la app detrás, un silencio largo la pararía
    slow.forEach(clearTimeout);
    if (token !== loadToken) return;
    url = URL.createObjectURL(out.blob);
  }
  const old = curURL;
  curURL = url;
  curMark = out.mark;
  audio.src = url;
  audio.volume = out.vol;
  switching = false;
  if (old && old !== url) URL.revokeObjectURL(old);
  if (going) audio.play().catch((e) => { if (e.name !== 'AbortError') console.warn(e); });
  else {
    audio.pause();
    audio.load();
    onPlayState();
  }
}

// El audio no está o no se puede leer: se para lo que sonaba (si no, seguiría con el título cambiado) y se pasa a la siguiente.
function cantPlay(t, e, autoplay) {
  switching = false;
  audio.pause();
  audio.removeAttribute('src');
  if (curURL) { URL.revokeObjectURL(curURL); curURL = null; }
  onPlayState();
  if (!autoplay) return; // al abrir la app no se dice nada: ya se verá al pulsar
  if (e?.code === 'locked') {
    toast(`Para escuchar «${t.title}», Onda necesita permiso para leer su carpeta`, { ms: 9000, action: { label: 'Dar permiso', fn: () => loadAndPlay(t.id) } });
    return;
  }
  if (DB.isStuck(e)) { tellStuck(`No se puede leer «${t.title}». Se arregla volviendo a abrir Onda`, true); return; } // con las demás pasaría lo mismo
  errorStreak++;
  toast(e?.name === 'NotFoundError' ? `«${t.title}» ya no está en la carpeta` : `No se puede leer «${t.title}»`, { ms: 3500 });
  if (errorStreak < 4 && (P.upNext.length || P.idx + 1 < P.ctx.length)) setTimeout(() => { if (P.cur === t.id) next(); }, 900);
}

function next(auto = false) {
  if (RV.on) { if (auto) { seekTo(RV.at); sound(true); } else skipReview(); return; }
  if (auto && P.repeat === 'one' && P.cur) {
    counted = false; // vuelve a empezar: es otra escucha
    listened = 0;
    audio.currentTime = startOf(curTrack());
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

// skip: va directa a la anterior; si no, primero vuelve al principio de la canción.
function prev({ skip = false } = {}) {
  if (!P.cur) return;
  if (RV.on) { if (RV.end) reviewGo(RV.i, -1); else if (RV.i && (skip || curTime() < RV.at + 3)) reviewGo(RV.i - 1, -1); else seekTo(RV.at); return; }
  if (!skip && curTime() > startOf(curTrack()) + 3) { seekTo(startOf(curTrack())); return; }
  if (P.fromQueue && P.idx >= 0) { P.fromQueue = false; loadAndPlay(P.ctx[P.idx], { dir: -1 }); return; }
  if (P.idx > 0) { P.idx--; loadAndPlay(P.ctx[P.idx], { dir: -1 }); return; }
  if (P.repeat === 'all' && P.ctx.length) { P.idx = P.ctx.length - 1; loadAndPlay(P.ctx[P.idx], { dir: -1 }); return; }
  seekTo(startOf(curTrack()));
}

function seekTo(t) {
  if (switching || (pendingSeek && !(audio.duration > 0))) { pendingSeek = t; updateProgress(); return; }
  try { audio.currentTime = t; } catch { /* aún sin cargar */ }
  updateProgress();
}

// Mientras entra una canción, los botones mandan sobre ella y no sobre la de antes, que aún está puesta.
const resting = () => (switching ? !going : audio.paused);
function sound(on) {
  if (switching) { going = on; if (!on) audio.pause(); onPlayState(); return; }
  if (on) audio.play().catch(() => {}); else audio.pause();
}

function togglePlay() {
  if (!P.cur) {
    unlockAudio();
    const ids = sortedSongs('added').map((t) => t.id);
    if (ids.length) playContext(ids, 0, 'Toda tu música', { type: 'songs' }, { shuffle: true });
    return;
  }
  if (!audio.src.startsWith('blob:')) { // recién abierta: el audio de la última canción aún se está leyendo
    unlockAudio();
    loadAndPlay(P.cur, { at: pendingSeek });
    return;
  }
  unlocked = true;
  sound(resting());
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
  loadToken++;
  switching = false;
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

// La cola solo se guarda cuando cambia. Por dónde va la canción cambia a cada momento: eso va en localStorage, que no gasta una escritura en la
// base de datos cada cinco segundos.
let saveQTimer = 0;
let queueDirty = false;
function saveQueueSoon() { queueDirty = true; clearTimeout(saveQTimer); saveQTimer = setTimeout(saveQueue, 700); }
const queueNow = () => ({
  ctx: P.ctx, orig: P.orig, idx: P.idx, upNext: P.upNext, cur: P.cur, fromQueue: P.fromQueue,
  ctxName: P.ctxName, ctxRef: P.ctxRef, shuffle: P.shuffle, repeat: P.repeat, pos: curTime(),
});
const POS = 'onda-pos';
function savePos() { try { if (P.cur) localStorage.setItem(POS, JSON.stringify({ id: P.cur, at: curTime(), n: counted ? 1 : 0 })); } catch { /* sin localStorage */ } }
function saveQueue(now = false) {
  if (RV.on) return; // la que vale es la de antes del repaso
  savePos();
  if (!queueDirty) return;
  queueDirty = false;
  DB.batch(['kv'], (s) => { s('kv').put(queueNow(), 'queue'); s('kv').delete('pos'); }, { now }).catch(() => { queueDirty = true; });
}

// Recupera la última cola. Devuelve la canción que sonaba y por dónde iba.
function restoreQueue(q, pos) {
  if (!q) return null;
  const ok = (id) => S.tracks.has(id);
  P.shuffle = !!q.shuffle;
  P.repeat = q.repeat || 'off';
  if (!q.cur || !ok(q.cur)) return null;
  P.ctx = (q.ctx || []).filter(ok);
  P.orig = (q.orig || []).filter(ok);
  P.upNext = (q.upNext || []).filter(ok);
  P.idx = Math.min(P.ctx.indexOf(q.cur) >= 0 && !q.fromQueue ? P.ctx.indexOf(q.cur) : q.idx, P.ctx.length - 1);
  P.fromQueue = !!q.fromQueue;
  P.ctxName = q.ctxName || '';
  P.ctxRef = q.ctxRef || null;
  P.cur = q.cur;
  const here = pos?.id === q.cur ? pos : null;
  return { id: q.cur, at: (here ? here.at : q.pos) || 0, counted: !!here?.n };
}

function onTrackChange(t, dir = 1) {
  dropSeek();
  markTwins();
  applyColors(t.artId ? artColors.get(t.artId) || null : null);
  markPlaying();
  updateMini(dir);
  updatePlayerUI(dir);
  setMediaSession(t);
  prepareNext();
  saveQueueSoon();
  NAV.stacks.home[0].stale = true; // «Escuchadas hace poco» ha cambiado
  homeSoon();
  if (playerOpen && lyricsMode) renderLyrics(); else blankLyrics(t.id);
  if (sheet?.kind === 'queue') queueSheet(); // la cola abierta enseña siempre lo que suena
  if (demo.subs) loadDemo().then(showDemo); // y la muestra de «Estilo de la letra», la letra de lo que suena
}

// Si se está viendo Inicio, la que suena sube a la primera fila en cuanto no haya un dedo encima.
let homeTimer = 0;
function homeSoon(ms = 1100) {
  clearTimeout(homeTimer);
  homeTimer = setTimeout(() => {
    if (shown?.v !== 'home' || !shown.stale || document.hidden || playerOpen || sheet) return; // ya se pintará al volver
    if (Date.now() - lastTouch < 900) { homeSoon(); return; }
    renderGlide();
  }, ms);
}

// Marca en las listas la canción que suena.
function markPlaying(root = document) {
  for (const row of root.querySelectorAll('.row.track.playing')) if (row.dataset.id !== P.cur) row.classList.remove('playing');
  if (P.cur) for (const row of root.querySelectorAll(`.row.track[data-id="${CSS.escape(P.cur)}"]`)) {
    row.classList.add('playing');
    if (!row.querySelector('.eq')) row.querySelector('.t1')?.insertAdjacentHTML('afterbegin', EQ); // las barras solo están en la fila que suena
  }
  const t = curTrack();
  for (const k of root.querySelectorAll('.kind[data-act="open-kind"]')) k.classList.toggle('on', !!t && k.dataset.key === kindOf(t));
}

// Pantalla de bloqueo, auriculares y mandos.
const artDataURLs = new Map();
function blobToDataURL(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
}
// El sistema enseña la carátula entera: las miniaturas de vídeo salían con franjas negras a los lados. Se recorta al cuadrado
// del centro y, si es un vídeo apaisado metido en una foto 4:3, también se quitan las franjas de arriba y abajo.
async function squareArt(blob) {
  if (typeof createImageBitmap !== 'function') return blobToDataURL(blob);
  const bmp = await createImageBitmap(blob);
  const { width: w, height: h } = bmp;
  let side = Math.min(w, h);
  if (Math.abs(w / h - 4 / 3) < 0.02) {
    const c = document.createElement('canvas');
    c.width = 24;
    c.height = 48;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0, 24, 48);
    const dark = (from, to) => { const d = g.getImageData(0, from, 24, to - from).data; let m = 0; for (let i = 0; i < d.length; i += 4) m = Math.max(m, d[i], d[i + 1], d[i + 2]); return m < 26; };
    if (dark(0, 5) && dark(43, 48) && !dark(8, 40)) side = Math.round(h * 0.75);
  }
  if (side === w && side === h) { bmp.close?.(); return blobToDataURL(blob); }
  const c = document.createElement('canvas');
  c.width = side;
  c.height = side;
  c.getContext('2d', { alpha: false }).drawImage(bmp, (w - side) / 2, (h - side) / 2, side, side, 0, 0, side, side);
  bmp.close?.();
  return c.toDataURL('image/jpeg', 0.9);
}
function setMediaSession(t) {
  if (!('mediaSession' in navigator)) return;
  try { navigator.mediaSession.setPositionState?.(t.duration > 0 ? { duration: t.duration, playbackRate: 1, position: Math.min(pendingSeek, t.duration) } : undefined); } catch { /* nada */ } // que no se quede el minuto de la de antes
  const set = (artwork) => {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist ? artistOf(t) : '', album: t.album || '', artwork });
    } catch { /* navegador sin soporte completo */ }
  };
  const ready = t.artId && artDataURLs.get(t.artId);
  if (ready) { set([{ src: ready, sizes: '900x900', type: 'image/jpeg' }]); return; }
  set([{ src: new URL('icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }]);
  if (!t.artId) return;
  const load = async () => {
    const a = await loadArt(t.artId, 'full');
    if (!a || P.cur !== t.id) return;
    const src = await squareArt(a.blob('full'));
    artDataURLs.set(t.artId, src);
    if (artDataURLs.size > 3) artDataURLs.delete(artDataURLs.keys().next().value);
    if (P.cur === t.id) set([{ src, sizes: '900x900', type: 'image/jpeg' }]);
  };
  // Con la app a la vista se deja para cuando terminen las animaciones.
  if (document.hidden) load().catch(() => {}); else whenIdle(() => load().catch(() => {}));
}
function updatePositionState() {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
  const d = curDuration();
  if (switching || !Number.isFinite(audio.duration) || d <= 0) return;
  try { navigator.mediaSession.setPositionState({ duration: d, playbackRate: audio.playbackRate || 1, position: Math.min(audio.currentTime, d) }); } catch { /* nada */ }
}
if ('mediaSession' in navigator) {
  const h = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch { /* acción no soportada */ } };
  h('play', () => { if (P.cur && audio.src.startsWith('blob:')) sound(true); else togglePlay(); });
  h('pause', () => sound(false));
  h('previoustrack', () => prev());
  h('nexttrack', () => next());
  h('seekto', (d) => { if (d.seekTime != null) seekTo(d.seekTime); });
}

audio.addEventListener('play', () => { onPlayState(); sharing?.musicOn(); });
audio.addEventListener('pause', () => { onPlayState(); if (!switching) saveQueue(); });
audio.addEventListener('playing', () => { errorStreak = 0; updatePositionState(); });
audio.addEventListener('loadedmetadata', () => {
  if (switching || !audio.src.startsWith('blob:')) return; // si se está cambiando, es la de antes
  if (pendingSeek) {
    const t = pendingSeek;
    pendingSeek = 0;
    try { audio.currentTime = t; } catch { /* nada */ }
  }
  const t = curTrack();
  if (t && Number.isFinite(audio.duration) && audio.duration > 0) {
    if (Math.abs((t.duration || 0) - curDuration()) > 1.5) {
      t.duration = Math.round(curDuration() * 100) / 100;
      saveSoon(t);
    }
    checkLength(t).then((ok) => { if (ok && P.cur === t.id) { updatePositionState(); updateProgress(); } }).catch(() => {});
  }
  updatePositionState();
  updateProgress();
});
audio.addEventListener('seeked', () => { updatePositionState(); if (lyricsMode) syncLyrics(true); lyricsTick(); });
// ¿Ha llegado ya a donde acaba la música? El navegador solo avisa de por dónde va cuatro veces por segundo: el último trecho, con un temporizador.
let overTimer = 0;
function overNow() {
  clearTimeout(overTimer);
  if (audio.paused || switching) return false;
  const left = endOf(curTrack()) - audio.currentTime;
  if (left < 0.03) { songOver(); return true; }
  if (left < 0.4) overTimer = setTimeout(overNow, (left * 1000) / (audio.playbackRate || 1));
  return false;
}
let overAt = 0;
function songOver() {
  if (Date.now() - overAt < 1500) return; // el final puede llegar por dos sitios
  overAt = Date.now();
  const { cur } = P;
  listenTick();
  countPlay();
  next(true);
  if (P.cur === cur && !switching && P.repeat !== 'one') audio.pause(); // no hay más: que no siga en silencio
}
audio.addEventListener('ended', () => { if (audio.src.startsWith('blob:') && !switching) songOver(); });
audio.addEventListener('error', () => {
  if (!P.cur || switching || !audio.src.startsWith('blob:')) return;
  const t = curTrack();
  if (t && curMark) { // si lo que no suena es la copia con el volumen cambiado, suena la original
    lvFails.set(t.id, (lvFails.get(t.id) || 0) + 1);
    const heard = [counted, listened];
    loadAndPlay(t.id, { at: curTime(), autoplay: !audio.paused, dir: 0, plain: true });
    [counted, listened] = heard; // es la misma escucha
    return;
  }
  errorStreak++;
  toast(`No se puede reproducir «${t ? t.title : 'esta canción'}» en este dispositivo`, { ms: 3500 });
  if (errorStreak < 3 && (P.upNext.length || P.idx + 1 < P.ctx.length)) setTimeout(() => next(), 900);
});
// Una canción cuenta como escuchada cuando ha sonado medio minuto, o la mitad si es corta. Saltar cerca del final, o seguir por donde se quedó, no.
function countPlay() {
  const t = curTrack();
  if (!t || counted || RV.on || listened < Math.min(30, (curDuration() || 60) * 0.5)) return;
  counted = true;
  t.playCount = (t.playCount || 0) + 1;
  diary.play(t.id);
  S.ver++;
  staleAll();
  saveSoon(t);
}
// Mira una vez cada canción que pueda ir por trozos. Devuelve si su duración estaba mal.
async function checkLength(t) {
  if (t.secs != null || !/mp4|m4a|aac/i.test(`${t.type} ${t.fileName}`)) return false;
  const blob = await audioOf(t);
  if (!blob) return false;
  const secs = Math.round((await (await loadTags()).pieceSeconds(blob).catch(() => 0)) * 100) / 100;
  t.secs = secs;
  const wrong = secs > 0 && Math.abs((t.duration || 0) - secs) > 1.5;
  if (wrong) {
    t.duration = secs;
    t.lyV = 0; // su letra se buscó con otra duración
    delete t.voz;
  }
  saveSoon(t);
  return wrong;
}
// Las que ya estaban en la biblioteca se repasan poco a poco, sin molestar. Es una sola vez.
async function checkLengths() {
  const list = allTracks().filter((t) => t.secs == null && t.src !== 'dir' && /mp4|m4a|aac/i.test(`${t.type} ${t.fileName}`));
  let wrong = 0;
  for (const t of list) {
    if (S.tracks.get(t.id) !== t) continue;
    if (await checkLength(t).catch(() => false)) wrong++;
    if (isBusy() || document.hidden) await new Promise((r) => { setTimeout(r, 400); });
  }
  if (wrong) { S.ver++; staleAll(); }
}

// ─── Tiempo escuchado ───
// En cada canción se suma lo que ha sonado de verdad (heard, en segundos). Saltar hacia delante o repetir un trozo no engaña: cuenta
// lo que ha avanzado la música en el tiempo que ha pasado. De lo escuchado con versiones anteriores solo se sabía cuántas veces: se
// calcula con lo que dura.
const heardOf = (t) => t.heard ?? (t.playCount || 0) * (t.duration || 0);
const ears = { t: null, at: 0, pos: 0, saved: 0 };
const diary = new Diary(DB); // y también se apunta en el diario, para «Tu resumen»
function listenTick() {
  if (RV.on) { ears.t = null; return; }
  const t = curTrack();
  const now = performance.now();
  const pos = audio.currentTime;
  const same = ears.t === t && t;
  const plus = same ? Math.min(pos - ears.pos, (now - ears.at) / 1000 * (audio.playbackRate || 1) + 0.6) : 0;
  Object.assign(ears, { t, at: now, pos });
  if (!(plus > 0)) return;
  listened += plus;
  t.heard = heardOf(t) + plus;
  diary.hear(t.id, plus);
  if (now - ears.saved > 20000) { ears.saved = now; saveSoon(t); }
}
audio.addEventListener('pause', () => { listenTick(); ears.t = null; if (curTrack()?.heard) saveSoon(curTrack()); diary.flush(); });
audio.addEventListener('seeking', () => { ears.t = null; });

let lastQueueSave = 0;
audio.addEventListener('timeupdate', () => {
  if (switching || !audio.src.startsWith('blob:')) return;
  listenTick();
  if (!document.hidden) updateProgress();
  if (overNow()) return;
  if (!counted) countPlay();
  if (Date.now() - lastQueueSave > 5000) { lastQueueSave = Date.now(); saveQueue(); }
  if (!lyTimer) lyricsTick();
});

function onPlayState() {
  const paused = resting();
  document.body.classList.toggle('paused', paused);
  setPausedArt(paused);
  $('.mini-toggle').setAttribute('aria-label', paused ? 'Reproducir' : 'Pausar');
  $('.p-play').setAttribute('aria-label', paused ? 'Reproducir' : 'Pausar');
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = paused ? 'paused' : 'playing';
  markTwins();
  updatePositionState();
  lyricsTick();
  watchReading();
}

// ═════════════════════════ Letras ═════════════════════════

const transcriber = new Transcriber();
const noLyrics = (t) => t.lyrics !== 'found' && t.lyrics !== 'instrumental';
// En cada canción se apunta con qué buscador (lyV) y cuándo (lyAt) se miró en internet, si la letra la hizo la IA (lyAI;
// 'old' es la de antes de la 2.3, que fallaba mucho) y los resultados que se han descartado (lyNo).
const LY_AGAIN = 21 * 864e5; // la colección crece a diario: lo que hoy no está puede estar dentro de unas semanas
const lyDue = (t) => (noLyrics(t) || !!t.lyAI) && (t.lyV !== SEARCH_V || Date.now() - (t.lyAt || 0) > LY_AGAIN);
const dueIds = () => allTracks().filter(lyDue).sort((a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0) || b.addedAt - a.addedAt).map((t) => t.id); // primero, lo que más se escucha

// La letra guardada de una canción, o null si no tiene. Si la base de datos no la da, es un error: no es lo mismo que no tenerla.
const lyReading = new Map(); // id → lectura en marcha
function getLyricsRec(id) {
  if (lyricsMem.has(id)) return Promise.resolve(lyricsMem.get(id));
  if (lyReading.has(id)) return lyReading.get(id);
  const p = DB.get('lyrics', id).then((r) => {
    if (!lyricsMem.has(id)) { // puede haber cambiado mientras se leía
      if (lyricsMem.size > 30) lyricsMem.delete(lyricsMem.keys().next().value);
      lyricsMem.set(id, r || null);
    }
    return lyricsMem.get(id);
  }).finally(() => lyReading.delete(id));
  lyReading.set(id, p);
  return p;
}
// Para lo que se abre con un toque: no se espera tanto.
const lyricsSoon = (id, ms = 4000) => Promise.race([getLyricsRec(id), sleep(ms).then(() => { throw Object.assign(new Error('La letra no llega'), { code: 'stuck' }); })]);

async function setLyricsRec(id, rec) {
  const t = S.tracks.get(id);
  if (!t) return;
  if (rec) {
    rec.updatedAt = Date.now();
    rec.offset = rec.offset || 0;
    await DB.put('lyrics', rec, id);
    lyricsMem.set(id, rec);
    t.lyrics = rec.instrumental ? 'instrumental' : 'found';
  } else {
    await DB.del('lyrics', id);
    lyricsMem.set(id, null);
    t.lyrics = 'none';
  }
  if (rec?.source === 'ai') t.lyAI = rec.v ? 'new' : 'old'; else delete t.lyAI;
  if (rec?.ok) t.lyOk = true; else delete t.lyOk;
  if (RV.tried?.id === id) RV.tried = null;
  if (rec?.words) t.voz = { v: SYNC_V, ok: true, s: rec.fit?.[0] }; else delete t.voz; // letra nueva: hay que volver a ajustarla
  delete t.odd;
  delete t.lang; // puede estar en otro idioma
  VZ.bad.delete(id);
  tellLyrics(id, rec); // para encontrarla al buscar
  await DB.put('tracks', t);
  emitLyrics(id);
  if (rec && !rec.words) soonVz();
  soonKinds(6000);
}

// Alguien ha dicho que la letra está bien: Onda deja de dudar de ella, y ya no la cambia por otra.
async function trustLyrics(id) {
  const t = S.tracks.get(id);
  const rec = await getLyricsRec(id);
  if (!t || !rec) return;
  const sure = { ...rec, ok: true };
  for (const k of ['odd', 'guess']) delete sure[k];
  lyricsMem.set(id, sure);
  t.lyOk = true;
  delete t.odd;
  await DB.batch(['lyrics', 'tracks'], (s) => { s('lyrics').put(sure, id); s('tracks').put(t); });
}

// Con la letra encontrada se sabe cómo se llama de verdad la canción y de quién es (para «Arreglar títulos y artistas»).
function knowReal(t, rec) {
  if (rec.source === 'lrclib' && rec.ref?.trackName && rec.ref.artistName && !rec.guess) t.real = [rec.ref.trackName, rec.ref.artistName];
}

// Una letra que se borra no debe volver sola: si vino de internet, ese resultado queda descartado.
async function dropLyrics(id) {
  const t = S.tracks.get(id);
  const rec = await getLyricsRec(id);
  if (!t) return;
  delete t.real;
  if (rec?.ref?.id) {
    t.lyNo = [...new Set([...(t.lyNo || []), rec.ref.id])];
    Object.assign(t, { lyV: SEARCH_V, lyAt: Infinity });
  }
  await setLyricsRec(id, null);
  t.lyrics = 'notfound';
  await DB.put('tracks', t);
  emitLyrics(id);
}

function emitLyrics(id) {
  if (P.cur === id && playerOpen && lyricsMode) renderLyrics();
  if (RV.on) paintReview();
  if (lyricSheetId === id && sheet) openLyricsSheet(id).catch(() => {});
}

// ─── En internet ───

// Busca la letra de una canción. rank: 0 en segundo plano, 1 la que suena, 2 la que se pide a mano (pasan delante).
// Devuelve si la ha encontrado. Si falla la conexión da error y la canción sigue pendiente.
const finding = new Map();   // id → búsqueda en marcha
function findFor(t, rank = 1, signal = undefined) {
  const { id } = t;
  if (finding.has(id)) return finding.get(id);
  const work = async () => {
    let told = noLyrics(t) && !jobs.has(id); // si ya hay una letra, se sigue viendo mientras tanto
    if (told) { jobs.set(id, { kind: 'search' }); emitLyrics(id); }
    try {
      let rec = null;
      try { rec = await findLyrics(t, { rank, signal, skip: t.lyNo }); } catch (e) {
        if (e.transient || e.cancelled) throw e;
        console.warn('Letra:', t.title, e); // el servicio no admite esta consulta: como si no estuviera
      }
      if (S.tracks.get(id) !== t) return false; // se ha borrado mientras tanto
      Object.assign(t, { lyV: SEARCH_V, lyAt: Date.now() });
      if (jobs.get(id)?.kind === 'search') jobs.delete(id);
      if (rec && (noLyrics(t) || t.lyAI)) { told = false; knowReal(t, rec); await setLyricsRec(id, { ...rec, v: SEARCH_V }); return true; }
      if (noLyrics(t)) { t.lyrics = 'notfound'; soonVz(); }
      await DB.put('tracks', t);
      return false;
    } finally {
      finding.delete(id);
      if (jobs.get(id)?.kind === 'search') jobs.delete(id);
      if (told) emitLyrics(id);
    }
  };
  const p = work();
  finding.set(id, p);
  return p;
}

async function fetchLyricsNow(id) {
  const t = S.tracks.get(id);
  if (!t) return;
  if (navigator.onLine === false) { toast('Sin conexión: no se puede buscar la letra'); return; }
  try {
    toast(await findFor(t, 2) ? 'Letra encontrada' : 'No aparece en internet. Prueba con otro nombre o genérala con IA', { ms: 3500 });
  } catch (e) {
    if (!e.cancelled) toast('No se ha podido buscar la letra. Inténtalo más tarde');
  }
}

// Al poner una canción se busca su letra, y también la de la siguiente para que esté lista cuando empiece.
function lyricsOnPlay(t) {
  if (!S.settings.autoLyrics || navigator.onLine === false) { maybeAutoAI(t); return; }
  const soon = () => { const n = S.tracks.get(peekNext()); if (n && n !== t && P.cur === t.id && lyDue(n)) findFor(n, 0).catch(() => {}); };
  if (lyDue(t)) findFor(t, 1).then(() => maybeAutoAI(t)).catch(() => {}).then(soon);
  else { maybeAutoAI(t); soon(); }
}

// Buscar en segundo plano: una canción detrás de otra, al ritmo que admite el servicio. Lo pendiente está apuntado en cada
// canción, así que si se corta (sin conexión, app cerrada) sigue por donde iba.
const LY = { list: [], now: null, total: 0, done: 0, found: 0, run: null, asked: false };

function queueLyrics(ids, { asked = false } = {}) {
  if (!LY.run && !LY.list.length) Object.assign(LY, { total: 0, done: 0, found: 0, asked: false });
  const have = new Set([LY.now, ...LY.list]);
  const fresh = ids.filter((id) => !have.has(id));
  LY.list.push(...fresh);
  LY.total += fresh.length;
  LY.asked ||= asked;
  pumpLyrics();
}

async function pumpLyrics() {
  if (LY.run) return;
  if (!LY.list.length || navigator.onLine === false) { paintLyJob(); return; }
  const run = LY.run = new AbortController();
  const tries = new Map();
  let bad = 0; // fallos de conexión seguidos
  paintLyJob();
  while (LY.list.length && !run.signal.aborted && navigator.onLine !== false) {
    const id = LY.now = LY.list.shift();
    const t = S.tracks.get(id);
    let again = false;
    if (t && lyDue(t)) {
      try { await findFor(t, 0, run.signal); bad = 0; } catch (e) {
        if (run.signal.aborted) break;
        bad++;
        tries.set(id, (tries.get(id) || 0) + 1);
        again = tries.get(id) < 4; // más tarde se vuelve a intentar; y si no, la próxima vez que se abra Onda
      }
    }
    LY.now = null;
    if (again) LY.list.push(id); else { LY.done++; if (t && !noLyrics(t) && !t.lyAI) LY.found++; }
    paintLyJob();
    if (bad) await pause(Math.min(60000, 1200 * 2 ** bad), run.signal);
  }
  if (LY.run === run) LY.run = null;
  if (!LY.list.length && !run.signal.aborted) {
    const { found, total, asked } = LY;
    if (S.settings.lyJob) { S.settings.lyJob = false; saveSettings(); }
    if (total && !document.hidden && (asked || found > 4)) toast(found ? `${plural(found, 'letra encontrada', 'letras encontradas')}${found < total ? `. ${plural(total - found, 'canción no aparece', 'canciones no aparecen')} en internet` : ''}` : 'No aparecen en internet', { ms: 4500 });
    Object.assign(LY, { total: 0, done: 0, found: 0, asked: false });
    soonVz(); // ahora, las que no han aparecido
  }
  paintLyJob(true);
}
// Espera que se acaba antes si se cancela, vuelve la conexión o se vuelve a la app.
const pause = (ms, signal) => new Promise((r) => {
  const end = () => { clearTimeout(timer); signal.removeEventListener('abort', end); LY.wake = null; r(); };
  const timer = setTimeout(end, ms);
  signal.addEventListener('abort', end);
  LY.wake = end;
});
function stopLySearch() {
  LY.run?.abort();
  Object.assign(LY, { list: [], now: null, total: 0, done: 0, found: 0, run: null });
  if (S.settings.lyJob) { S.settings.lyJob = false; saveSettings(); }
  paintLyJob(true);
}
window.addEventListener('online', () => { LY.wake?.(); pumpLyrics(); });
window.addEventListener('offline', () => paintLyJob());

// Las celdas de Ajustes y de «Sin letra» que cuentan cómo va el trabajo.
function lyCells() {
  const meter = (k) => `<span class="meter"><i style="transform:scaleX(${clamp(k).toFixed(3)})"></i></span>`;
  const cells = [];
  if (LY.run || LY.list.length) {
    const off = navigator.onLine === false;
    cells.push(`<div class="cell" data-k="ly-run"><span class="grow">${off ? 'Búsqueda de letras en pausa' : 'Buscando letras'}<small>${off ? 'Sin conexión. Sigue sola cuando vuelva.' : `${plural(LY.found, 'encontrada', 'encontradas')}. Puedes seguir usando Onda.`}</small>${meter(LY.done / (LY.total || 1))}</span><span class="val">${nf.format(LY.done)} de ${nf.format(LY.total)}</span><button class="btn small" data-act="ly-stop">Parar</button></div>`);
  } else {
    const n = dueIds().length;
    if (n) cells.push(`<button class="cell action" data-k="ly-due" data-act="fetch-missing"><span class="grow">Buscar las letras que faltan</span><span class="val">${nf.format(n)}</span></button>`);
  }
  if (AIQ.total > 1) {
    const { id } = AIQ.now || {};
    const job = jobs.get(id);
    const pct = job?.phase === 'transcribe' ? job.progress || 0 : 0;
    const what = AIQ.wait || (job?.phase === 'download' ? `Descargando la IA: ${Math.round(job.progress || 0)} %` : S.tracks.get(id)?.title) || 'Preparando…';
    cells.push(`<div class="cell" data-k="ai-run"><span class="grow">Generando letras con IA<small>${esc(what)}</small>${meter((AIQ.done + pct / 100) / AIQ.total)}</span><span class="val">${nf.format(Math.min(AIQ.total, AIQ.done + 1))} de ${nf.format(AIQ.total)}</span><button class="btn small" data-act="ly-cancel">Parar</button></div>`);
  } else if (!LY.run) {
    const todo = aiTodo();
    const n = todo.length;
    if (n) cells.push(`<button class="cell action" data-k="ai-due" data-act="ai-missing"><span class="grow">${todo.some((t) => t.odd) ? 'Generar con IA las que faltan o no coinciden' : 'Generar con IA las que no están en internet'}</span><span class="val">${nf.format(n)}</span></button>`);
  }
  return cells.join('');
}

// Cuántas letras hay, cuántas quedan por revisar y cuántas no casan del todo con lo que se canta.
function vzCount() {
  let all = 0;
  let left = 0;
  let odd = 0;
  for (const t of S.tracks.values()) { const due = vzDue(t); if (due) left++; else if (vzDoubt(t)) odd++; if (due || t.lyrics === 'found') all++; }
  return { all, left, odd };
}
const vzMeter = (all, left) => `<span class="meter"><i style="transform:scaleX(${((all - left + (VZ.phase === 'hear' ? VZ.pct / 100 : 0)) / all).toFixed(3)})"></i></span>`;
const vzTime = (left) => { const mins = Math.round((left * VZ.avg) / 60000); return mins > 90 ? `Quedan unas ${nf.format(Math.round(mins / 60))} h` : mins > 1 ? `Quedan unos ${nf.format(mins)} min` : ''; };

// Al pie de Inicio: cómo va el repaso de todas las letras, mientras dura. Las que no coincidan del todo quedan en Ajustes.
function vzHome() {
  if (!S.settings.voice) return '';
  const { all, left } = vzCount();
  if (left < 4) return '';
  const what = VZ.off ? 'Sin conexión. Sigue sola cuando vuelva.' : [vzTime(left), VZ.awake ? 'La pantalla no se apaga hasta acabar' : 'Sigue sola mientras usas Onda'].filter(Boolean).join('. ');
  return `<div class="banner" data-k="vz">${icon('voice')}<span class="grow">Repasando tus letras: ${nf.format(all - left)} de ${nf.format(all)}${what ? `<small>${what}</small>` : ''}${vzMeter(all, left)}</span>${VZ.off ? '' : `<button data-act="vz-all">${VZ.awake ? 'Más tarde' : 'Hacer ahora'}</button>`}</div>`;
}

// Lo mismo, en Ajustes.
function vzCell() {
  if (!S.settings.voice) return '';
  const { all, left, odd } = vzCount();
  if (!all) return '';
  const val = `<span class="val">${nf.format(all - left)} de ${nf.format(all)}</span>`;
  const check = odd ? `<button class="cell action" data-k="vz-odd" data-act="open-list" data-key="check"><span class="grow">Letras por repasar<small>Las que no coinciden del todo con lo que se canta.</small></span><span class="val">${nf.format(odd)}</span>${icon('back', 'chev')}</button>` : '';
  if (!left) return `<div class="cell" data-k="vz"><span class="grow">Letras revisadas</span>${val}</div>${check}`;
  const now = S.tracks.get(VZ.now);
  const time = vzTime(left);
  const what = VZ.off ? 'Sin conexión. Sigue sola cuando vuelva.' : VZ.phase === 'download' ? `Descargando lo necesario: ${VZ.pct} %`
    : `${now ? `Escuchando «${esc(now.title)}»` : 'Sigue sola con Onda abierta'}${time ? `. ${time}` : ''}`;
  const more = left > 3 && !VZ.off ? `<button class="cell action" data-k="vz-all" data-act="vz-all"><span class="grow">${VZ.awake ? 'Dejar de tener la pantalla encendida' : 'Terminar todas ahora'}${VZ.awake ? '' : '<small>La pantalla se queda encendida hasta acabar. Mejor con el móvil cargando.</small>'}</span></button>` : '';
  return `<div class="cell" data-k="vz"><span class="grow">Letras revisadas<small>${what}</small>${vzMeter(all, left)}</span>${val}</div>${more}${check}`;
}

let lyPaint = 0;
let lyListAt = 0;
function paintLyJob(end = false) {
  if (end) staleAll();
  if (lyPaint && !end) return;
  clearTimeout(lyPaint);
  lyPaint = setTimeout(() => {
    lyPaint = 0;
    if (document.hidden || !shown?.el) return;
    if (playerOpen) { viewDirty = true; return; }
    if (Date.now() - lastTouch < 350) { paintLyJob(end); return; } // mientras se desliza no se toca la pantalla
    // En «Sin letra» van desapareciendo las que ya la tienen, y en Ajustes crece la cuenta de nombres por arreglar. Cada
    // varios segundos y sin mover nada mientras se usa.
    const live = shown.v === 'settings' || (shown.v === 'list' && (shown.key === 'nolyrics' || shown.key === 'check'));
    if (live && (end || (Date.now() - lyListAt > 5000 && Date.now() - lastTouch > 2500))) { lyListAt = Date.now(); render(); return; }
    const box = $('.ly-job', shown.el);
    if (box) morph(box, lyCells());
    const vz = $('.vz-job', shown.el);
    if (vz) morph(vz, vzCell());
    const home = $('.vz-home', shown.el);
    if (home) morph(home, vzHome());
  }, end ? 0 : 250);
}

// ─── Con IA ───

const AIQ = { list: [], now: null, total: 0, done: 0, ok: 0, wait: '' };   // list: [{ id, auto }]
const aiBusy = () => !!AIQ.now;
// Una sesión de una hora no cabe en la memoria de un móvil.
const AI_MAX = 15 * 60;
const tooLong = (t) => S.settings.aiModel !== 'cloud' && t.duration > AI_MAX;
// Las que la IA puede hacer: no están en internet, las hizo la IA de antes, que casi nunca acertaba, o al escuchar la canción
// se ha visto que la letra es de otra (odd).
const aiTodo = () => allTracks().filter((t) => !lyDue(t) && !t.lyMute && !tooLong(t) && (t.lyrics === 'notfound' || t.lyAI === 'old' || t.odd));
const whenSeen = () => new Promise((r) => {
  if (!document.hidden) { r(); return; }
  const f = () => { if (document.hidden) return; document.removeEventListener('visibilitychange', f); r(); };
  document.addEventListener('visibilitychange', f);
});

let aiAsked = false;
async function maybeAutoAI(t) {
  if (!S.settings.autoAI || (t.lyrics !== 'notfound' && !t.odd) || t.lyMute || tooLong(t) || P.cur !== t.id) return;
  if (S.settings.voice && vzDue(t) && !VZ.off) return; // antes se prueban las letras parecidas
  if (await aiReady()) { queueAI([t.id], { auto: true }); return; }
  if (aiAsked) return;
  aiAsked = true; // no se descargan cientos de megas sin preguntar
  toast(`Para generar esta letra hay que descargar la IA (${AI_MODELS[S.settings.aiModel].size})`, { ms: 7000, action: { label: 'Descargar', fn: () => queueAI([t.id]) } });
}

// ¿Está descargado el modelo elegido?
async function aiReady() {
  if (S.settings.aiModel === 'cloud') return true;
  const { keys } = await aiFiles().catch(() => ({ keys: [] }));
  return keys.some((r) => r.url.includes(`${AI_MODELS[S.settings.aiModel].id}/`) && /decoder/.test(r.url));
}

async function aiAllowed() {
  if (await aiReady()) return true;
  if (navigator.onLine === false) { toast('La primera vez la IA necesita internet para descargarse', { ms: 3500 }); return false; }
  const m = AI_MODELS[S.settings.aiModel];
  return confirmSheet({ title: '¿Descargar la IA?', text: `Ocupa ${m.size.replace('≈ ', 'unos ')} y solo se descarga una vez: después funciona sin conexión. Mejor con wifi.`, yes: 'Descargar', danger: false });
}

function queueAI(ids, { auto = false } = {}) {
  if (!aiBusy() && !AIQ.list.length) Object.assign(AIQ, { total: 0, done: 0, ok: 0, wait: '' });
  for (const id of ids) {
    if (AIQ.now?.id === id) continue;
    const i = AIQ.list.findIndex((x) => x.id === id);
    if (i < 0) { AIQ.list.push({ id, auto }); AIQ.total++; } else if (ids.length === 1) AIQ.list.unshift(...AIQ.list.splice(i, 1)); // la que se pide suelta, la siguiente
  }
  pumpAI();
  if (ids.length === 1) emitLyrics(ids[0]);
}

function aiErrorText(e) {
  const m = String(e && e.message);
  if (e?.code === 'key') return 'Groq no acepta la clave. Revísala en Ajustes';
  if (e?.code === 'limit') return `Has llegado al límite gratuito de Groq. ${e.after > 90 ? `Podrás seguir dentro de ${plural(Math.ceil(e.after / 60), 'minuto', 'minutos')}` : 'Inténtalo dentro de un momento'}`;
  if (e?.code === 'long') return `Es demasiado larga para la IA del dispositivo (máximo ${AI_MAX / 60} minutos)`;
  if (e?.code === 'size') return 'Es demasiado larga para la IA por internet';
  if (e?.code === 'net') return 'No se ha podido conectar con Groq. Inténtalo más tarde';
  if (e?.code === 'load') return navigator.onLine === false ? 'La primera vez la IA necesita internet para descargarse' : 'No se ha podido descargar la IA. Revisa la conexión e inténtalo otra vez';
  if (navigator.onLine === false || /fetch|network|import|load/i.test(m)) return 'La primera vez la IA necesita internet para descargar el modelo';
  if (/decode|EncodingError|audio/i.test(m)) return 'No se ha podido leer el audio de esta canción';
  if (/memory|allocation|OOM/i.test(m)) return 'El dispositivo se ha quedado sin memoria. Prueba con la IA rápida, en Ajustes';
  return 'No se ha podido generar la letra';
}

// Si el móvil se queda sin memoria, cierra la app a mitad de camino. Se apunta antes de empezar para saberlo al volver a abrirla.
const AI_MARK = 'onda-ia';
let aiMark = ''; // modelo que está trabajando ahora mismo
function markAI(v) { try { if (v) localStorage.setItem(AI_MARK, v); else localStorage.removeItem(AI_MARK); } catch { /* sin localStorage */ } }
function checkAICrash() {
  let v = null;
  try { v = localStorage.getItem(AI_MARK); } catch { /* nada */ }
  markAI('');
  if (!v || v.endsWith('|')) return; // no estaba trabajando, o la app no estaba a la vista: la cerró el usuario
  if (v === 'small' && S.settings.aiModel === 'small') {
    S.settings.aiModel = 'base';
    saveSettings();
    toast('La IA precisa no cabe en la memoria de este dispositivo. A partir de ahora se usa la rápida', { ms: 7000 });
  } else toast('La IA se ha quedado sin memoria. En Ajustes puedes usar la que funciona por internet', { ms: 7000 });
}

async function hearSong(blob, long, onProgress) {
  const { aiModel: model, aiLang: language } = S.settings;
  if (model === 'cloud' && groqKey) {
    const { transcribeCloud } = await import('./cloud.js');
    AIQ.stop = new AbortController();
    return { model, ...(await transcribeCloud(blob, { key: groqKey, language, onProgress, signal: AIQ.stop.signal })) };
  }
  if (long) throw Object.assign(new Error('Demasiado larga'), { code: 'long' });
  const k = model === 'cloud' ? 'small' : model;
  markAI(document.hidden ? `${k}|` : k);
  aiMark = k;
  try { return { model: k, ...(await transcriber.transcribe(blob, { model: k, language, onProgress })) }; } finally { aiMark = ''; markAI(''); }
}

async function pumpAI() {
  if (aiBusy()) return;
  let last = null;
  if (AIQ.list.length) aligner.cancel(); // los dos a la vez no caben en la memoria de un móvil
  while ((AIQ.now = AIQ.list.shift())) {
    const { id, auto } = AIQ.now;
    if (auto) await whenSeen(); // con la app detrás, la memoria que gasta la IA podría cortar la música
    const t = S.tracks.get(id);
    const before = t && await getLyricsRec(id).catch(() => null);
    // Si la petición es automática y mientras tanto ha aparecido en internet, no hace falta.
    if (!t || (auto && !noLyrics(t) && t.lyAI !== 'old' && !t.odd)) { AIQ.done++; continue; }
    const blob = await audioOf(t).catch(() => null);
    if (!blob) { AIQ.done++; toast(`No se puede leer «${t.title}»`); continue; }
    if (audio.paused) stayAwake(true); // si no suena nada, al apagarse la pantalla se pararía
    jobs.set(id, { kind: 'ai', phase: 'decode' });
    emitLyrics(id);
    if (AIQ.list.some((x) => x.id === P.cur)) emitLyrics(P.cur); // la que se mira está en la cola: ha avanzado un puesto
    paintLyJob();
    try {
      const r = await hearSong(blob, tooLong(t), (p) => { jobs.set(id, { kind: 'ai', ...p }); emitLyrics(id); paintLyJob(); });
      jobs.delete(id);
      const ok = await keepAI(t, before, r);
      last = ok[1];
      if (ok[0]) AIQ.ok++;
    } catch (e) {
      jobs.delete(id);
      emitLyrics(id);
      if (e.cancelled) { AIQ.now = null; break; }
      console.warn(e);
      last = aiErrorText(e);
      if (e.code === 'limit' && AIQ.list.length) { AIQ.list.unshift({ id, auto }); AIQ.now = null; waitLimit(e.after); break; }
      if (['key', 'net', 'load'].includes(e.code)) AIQ.list.length = 0; // a las demás les pasaría lo mismo
      if (auto && AIQ.total === 1) last = null;
    }
    AIQ.done++;
    if (last && !AIQ.list.length) toast(AIQ.total === 1 || !AIQ.ok ? last : `${plural(AIQ.ok, 'letra generada', 'letras generadas')} con IA${AIQ.ok < AIQ.total ? `, de ${nf.format(AIQ.total)}` : ''}`, { ms: 4500 });
  }
  if (!importing) stayAwake(false);
  if (!AIQ.wait) Object.assign(AIQ, { now: null, total: 0, done: 0, ok: 0 });
  if (!AIQ.wait && !AIQ.list.length && S.settings.aiJob) { S.settings.aiJob = false; saveSettings(); }
  paintLyJob(true);
  soonVz(); // lo que acaba de escribir la IA también se ajusta a la voz
  soonLevels();
}

// Guarda lo que ha oído la IA. Devuelve si ha servido y lo que hay que decirle al usuario.
async function keepAI(t, before, r) {
  const { id } = t;
  const now = await getLyricsRec(id);
  if (S.tracks.get(id) !== t) return [false, '']; // se ha borrado mientras tanto
  if (now && now.updatedAt !== before?.updatedAt) return [true, 'Ha aparecido la letra en internet: se queda esa']; // mejor que la de la IA
  const text = before && !before.lrc && !before.odd && before.source !== 'ai' ? before.plain : '';
  if (text) {
    // La letra ya era buena pero sin tiempos: solo se le ponen.
    const timed = timeLines(text, r.segments || r.lines.map((l) => ({ start: l.t, end: l.t + 3, text: l.text })), t.duration);
    emitLyrics(id);
    if (!timed) return [false, 'La IA no ha podido seguir esta letra. Se queda como estaba'];
    await setLyricsRec(id, { ...before, lrc: toLRC(timed), timed: true, offset: 0 });
    return [true, `La letra de «${t.title}» ya va con la música`];
  }
  if (!r.lines.length) {
    t.lyMute = true;
    if (t.lyAI === 'old') await dropLyrics(id); // lo que había tampoco servía
    await DB.put('tracks', t);
    emitLyrics(id);
    return [false, 'La IA no distingue la voz en esta canción'];
  }
  await setLyricsRec(id, { lrc: toLRC(r.lines), plain: null, source: 'ai', model: r.model, lang: r.lang, weak: r.sure < -0.75, v: SEARCH_V, offset: 0 });
  return [true, `Letra generada para «${t.title}»`];
}

let limitTimer = 0;
function waitLimit(after = 60) {
  const at = new Date(Date.now() + after * 1000);
  AIQ.wait = `Límite gratuito de Groq. Sigue a las ${at.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}`;
  clearTimeout(limitTimer);
  limitTimer = setTimeout(() => { AIQ.wait = ''; pumpAI(); }, after * 1000 + 1500);
}

function cancelAI() {
  clearTimeout(limitTimer);
  if (S.settings.aiJob) { S.settings.aiJob = false; saveSettings(); }
  Object.assign(AIQ, { list: [], total: 0, done: 0, ok: 0, wait: '' });
  AIQ.stop?.abort();
  transcriber.cancel();
  markAI('');
  paintLyJob(true);
}

// ─── Al ritmo de la voz ───
// Onda escucha la canción y apunta cuándo se canta cada palabra (align.js): así la letra va a la vez aunque sea de otra versión,
// un remix, o venga sin tiempos. De paso comprueba que es la de la canción y, si no, prueba con otras. Trabaja en segundo plano
// de una en una, empezando por la que suena y las que vienen después, y sigue por donde iba cada vez que se abre la app.
const aligner = new Aligner();
const VZ = { run: false, now: null, phase: '', pct: 0, bad: new Set(), off: '', asked: null, awake: false, avg: 0 };
// off: por qué está parado. asked: la que se ha pedido a mano. awake: terminar todas ahora, con la pantalla encendida. avg: lo que tarda cada una.
const vzDue = (t) => !!t && (t.lyrics === 'found' ? t.voz?.v !== SYNC_V || (!t.lyOk && (t.voz.more || Date.now() - t.voz.at > LY_AGAIN) && navigator.onLine !== false) : vzGuess(t)) && !(t.duration > SYNC_MAX) && !VZ.bad.has(t.id)
  && !(t.src === 'dir' && F.state === 'locked');
// Ajustadas, pero sin estar segura: o la letra no casa del todo, o la voz se entiende muy poco. Si alguien ha dicho que está bien (lyOk), lo está.
const vzDoubt = (t) => t.lyrics === 'found' && !t.lyOk && t.voz?.v === SYNC_V && t.voz.why !== 'script' && (t.voz.ok ? t.voz.s < SURE : true);
const vzWhy = (t) => (t.voz.why === 'mute' ? 'No se distingue la voz' : t.voz.why === 'short' ? 'La letra es demasiado corta' : t.voz.ok ? 'La voz se entiende poco: puede fallar' : t.odd ? 'No coincide con lo que se canta' : 'No se ha podido comprobar');
// Las que no aparecen en internet por su nombre: se prueban letras de canciones que se llaman parecido, por si alguna encaja.
const vzGuess = (t) => t.lyrics === 'notfound' && t.vozNo !== SYNC_V && !t.lyMute && S.settings.autoLyrics && navigator.onLine !== false && t.lyAt !== Infinity;
// Mientras se buscan las letras que faltan, el turno de las consultas es para eso: estas esperan, salvo la que suena.
const vzNow = (t) => vzDue(t) && !(t.lyrics === 'notfound' && LY.run && t.id !== P.cur && t.id !== VZ.asked);
const vzLeft = () => { let n = 0; for (const t of S.tracks.values()) if (vzDue(t)) n++; return n; };

function vzNear() {
  const ids = [P.cur, peekSkip(), ...P.upNext.slice(0, 2), ...P.ctx.slice(P.idx + 1, P.idx + 4)];
  return ids.map((id) => S.tracks.get(id)).find(vzNow);
}
const vzNext = () => (vzDue(S.tracks.get(VZ.asked)) && S.tracks.get(VZ.asked)) || vzNear() || allTracks().filter(vzNow).sort((a, b) => (a.lyrics === 'notfound') - (b.lyrics === 'notfound') || (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0) || (b.playCount || 0) - (a.playCount || 0) || b.addedAt - a.addedAt)[0];

// Arriba del reproductor: de dónde sale la música o, mirando la letra, cómo va su ajuste.
function paintContext() {
  if (RV.on) { $('.p-context').textContent = RV.end ? 'Repaso de letras' : `Repaso: ${nf.format(RV.i + 1)} de ${nf.format(RV.ids.length)}`; return; }
  const busy = lyricsMode && VZ.now && VZ.now === P.cur;
  $('.p-context').textContent = !busy ? (P.fromQueue ? 'Tu cola' : P.ctxName || '')
    : VZ.phase === 'download' ? `Descargando lo necesario: ${VZ.pct} %`
      : `${noLyrics(curTrack()) ? 'Probando letras parecidas' : 'Ajustando la letra a la voz'}${VZ.pct ? `: ${VZ.pct} %` : '…'}`;
}
function paintVz() { if (playerOpen) paintContext(); paintLyJob(); }

let vzTimer = 0;
function soonVz(ms = 1500) { clearTimeout(vzTimer); vzTimer = setTimeout(() => pumpVz().catch((e) => console.warn(e)), ms); }

// Al cambiar de canción, la que suena pasa delante de lo que se estuviera haciendo.
function vzTurn() {
  if (VZ.now && VZ.now !== P.cur && vzDue(curTrack())) aligner.stop();
  soonVz(VZ.run ? 0 : 1200);
}

// Con la app detrás, la memoria que gasta podría cortar la música; y la IA y las importaciones necesitan el móvil para ellas.
const vzFree = () => !document.hidden && !aiBusy() && !importing && S.settings.voice && !RV.on;
// Con dos hilos se tarda casi la mitad. Hacen falta núcleos y memoria de sobra (los iPhone siempre dicen que tienen cuatro).
const vzPair = () => !S.settings.voiceSolo && (navigator.hardwareConcurrency || 2) >= 4 && (navigator.deviceMemory || 8) >= 4;

async function pumpVz() {
  if (VZ.run || !vzFree()) return;
  if (VZ.off === 'net' && navigator.onLine === false) return;
  VZ.run = true;
  VZ.off = '';
  try {
    while (vzFree()) {
      // Entre canción y canción, si no hay prisa, se escucha una de las que no se sabe de qué tipo son: es cosa de segundos.
      const odd = !VZ.asked && !vzNear() && kindEar();
      if (odd) { await tasteSong(odd); await new Promise((r) => { whenIdle(r); }); continue; }
      const t = vzNext();
      if (!t) {
        const next = mixEar();
        if (!next) break;
        await tasteForMix(next);
        await new Promise((r) => { whenIdle(r); });
        continue;
      }
      Object.assign(VZ, { now: t.id, phase: 'decode', pct: 0 });
      paintVz();
      aligner.pair = vzPair();
      try {
        markVz(aligner.pair ? `${t.id}|2` : t.id);
        if (VZ.awake) stayAwake(true);
        const t0 = performance.now();
        const said = await fitSong(t);
        if (VZ.phase === 'hear') VZ.avg = VZ.avg ? VZ.avg * 0.7 + (performance.now() - t0) * 0.3 : performance.now() - t0;
        if (VZ.asked === t.id) toast(said, { ms: 3500 });
      } catch (e) {
        if (e.cancelled) { await new Promise((r) => { setTimeout(r, 900); }); continue; } // se ha cambiado de canción
        if (VZ.asked === t.id) toast(e.code === 'load' ? 'No se ha podido descargar lo necesario. Revisa la conexión e inténtalo otra vez' : 'No se ha podido escuchar esta canción', { ms: 4000 });
        if (e.code === 'load') { VZ.off = 'net'; break; } // sin conexión: más tarde
        console.warn('Voz:', t.title, e);
        VZ.bad.add(t.id); // esta vez no; se volverá a intentar al abrir la app
      } finally { markVz(''); }
      if (VZ.asked === t.id) VZ.asked = null;
      VZ.now = null;
      paintVz();
      await new Promise((r) => { whenIdle(r); });
    }
  } finally {
    Object.assign(VZ, { run: false, now: null, phase: '', pct: 0, asked: null });
    if (playerOpen) paintContext();
    if (VZ.off || !vzNext()) aligner.rest(4000);
    if (VZ.awake && (VZ.off || !vzLeft())) {
      VZ.awake = false;
      stayAwake(false);
      if (!VZ.off) { const n = allTracks().filter(vzDoubt).length; toast(n ? `Letras revisadas. ${n === 1 ? 'Queda 1' : `Quedan ${nf.format(n)}`} por repasar: en Ajustes, «Letras por repasar»` : 'Todas las letras están revisadas', { ms: 4500 }); }
    }
    if (VZ.off) soonVz(60000); // por si la conexión vuelve sin avisar
    paintLyJob();
    if (VZ.off && playerOpen && lyricsMode) renderLyrics();
  }
}
window.addEventListener('online', () => soonVz());

// Lo que se oye en cada canción se guarda (unos 40 KB): para probar otra letra, o cuando Onda aprenda a seguirlas mejor, no hay que
// volver a escucharla.
const earKey = (id) => `ear:${id}`;
const earLen = (t) => t.secs || t.duration || 0;

// Devuelve cómo encajar letras en una canción: la primera vez la escucha, si no lo había hecho ya.
function fitter(t) {
  const { id } = t;
  let kept = null;
  return async (lyrics) => {
    kept ||= await DB.get('kv', earKey(id)).catch(() => null);
    if (kept && (kept.ver !== EAR_V || Math.abs(kept.len - earLen(t)) > 1)) kept = null; // de otras redes, o de otro audio
    if (kept) return aligner.again(id, lyrics, kept);
    const blob = await audioOf(t);
    if (!blob) throw new Error('Sin audio');
    const r = await aligner.hear(id, blob, lyrics, { onProgress: vzProgress, max: t.secs || 0 });
    if (r.heard) {
      kept = { ...r.heard, ver: EAR_V, len: earLen(t) };
      if (S.tracks.get(id) === t) await DB.put('kv', kept, earKey(id)).catch(() => {}); // sin sitio: se volverá a escuchar si hace falta
    }
    return r;
  };
}

// Busca entre las letras de títulos parecidos la que coincide con lo que se canta. Devuelve si la ha encontrado.
async function guessSong(t) {
  const { id } = t;
  const done = async () => { t.vozNo = SYNC_V; await DB.put('tracks', t); maybeAutoAI(t); return false; };
  let list;
  try { list = await otherLyrics(t, { skip: t.lyNo || [], max: 8, loose: true, rank: VZ.asked === id ? 2 : P.cur === id ? 1 : 0 }); } catch (e) {
    if (e.transient) { VZ.bad.add(id); return false; } // sin conexión: otro día
    return done();
  }
  const fit = fitter(t);
  let best = null;
  for (const rec of list) {
    const q = queryOf(rec, t.duration);
    if (!q) continue;
    const r = await fit([q]);
    if (certain(r) && (!best || r.sure > best.r.sure)) best = { rec, q, r };
    if (best && best.r.sure > 6) break;
  }
  if (S.tracks.get(id) !== t || t.lyrics !== 'notfound') return true; // ha aparecido por otro lado
  if (!best) return done();
  const { rec, q, r } = best;
  for (const k of ['guess', 'loose']) delete rec[k];
  knowReal(t, rec);
  await setLyricsRec(id, { ...rec, v: SEARCH_V, words: toWords(r.rows, [q]), offset: 0, fit: fitOf(r) });
  return true;
}
const vzProgress = (p) => { VZ.phase = p.phase; VZ.pct = p.progress; paintVz(); };
const fitOf = (r) => [r.sure, r.cover, r.speed];

// Devuelve lo que se le dice a quien lo ha pedido a mano.
async function fitSong(t) {
  const { id } = t;
  if (t.lyrics === 'notfound') return await guessSong(t) ? 'Letra encontrada por lo que se canta' : 'No aparece ninguna letra que coincida';
  const rec = await getLyricsRec(id);
  const own = rec && !rec.instrumental ? queryOf(rec, t.duration) : null;
  const settle = async (more) => { // no se puede ajustar: se queda como está
    t.voz = { v: SYNC_V, ok: false, at: Date.now(), ...more }; // dentro de unas semanas se vuelve a probar: puede haber letras nuevas
    await DB.put('tracks', t);
    if (P.cur === id) emitLyrics(id);
  };
  const stale = async () => S.tracks.get(id) !== t || (await getLyricsRec(id))?.updatedAt !== rec.updatedAt;
  const CHANGED = 'La letra ha cambiado mientras tanto'; // se volverá a ajustar
  if (!own) { await settle(); return 'Esta canción no tiene letra que ajustar'; }
  const fit = fitter(t);
  let r = await fit([own]);
  if (await stale()) return CHANGED;
  if (r.why) { await settle({ why: r.why }); return r.why === 'script' ? 'Onda aún no sabe seguir la voz en este idioma' : r.why === 'short' ? 'La letra es demasiado corta para ajustarla' : 'No se distingue la voz en esta canción'; }
  const alone = verdict(r);
  let recs = [rec];   // de qué letras salen las líneas
  let list = [own];
  let later = false;  // no ha habido conexión para mirar las de otras versiones
  if (!['manual', 'embedded', 'ai'].includes(rec.source) && !rec.picked && !rec.ok) {
    // Se cantan partes que no están en esta letra, o no parece la suya: a ver qué dicen las de otras versiones de la misma canción.
    if (!own.times || verdict(r) < 2 || r.holes > Math.max(8, r.voiced * (own.home ? 0.35 : 0.15))) {
      const more = await versions(t, { skip: t.lyNo || [], have: [rec], rank: VZ.asked === id ? 2 : P.cur === id ? 1 : 0 }).catch((e) => { later = !!e.transient; return []; });
      const all = [own, ...more.map((x) => queryOf(x, t.duration))];
      const r2 = more.length ? await fit(all) : null;
      if (r2?.rows && r2.gain > r.gain + 8) { r = r2; recs = [rec, ...more]; list = all; }
    }
    // Ni por esas: puede ser una canción distinta con un nombre parecido.
    if (verdict(r) < 2 && !later) {
      const others = await otherLyrics(t, { skip: [...(t.lyNo || []), rec.ref?.id], have: [own.texts.join('\n')] }).catch(() => []);
      let best = null;
      for (const o of others) {
        const q = queryOf(o, t.duration);
        const x = q && await fit([q]);
        if (x?.rows && x.sure > (best || r).sure + 0.4) best = Object.assign(x, { o, q });
      }
      if (best && verdict(best)) { r = best; recs = [best.o]; list = [best.q]; }
    }
  }
  if (await stale()) return CHANGED;
  if (later) VZ.bad.add(id); // en esta visita ya no se insiste
  const ok = verdict(r);
  if (ok) {
    // La que más líneas pone pasa a ser la letra de la canción; las demás solo prestan las que le faltaban.
    const top = r.used.indexOf(Math.max(...r.used));
    const main = recs[0] === rec && r.used[0] > r.used[top] * 0.4 ? rec : recs[top];
    const base = { ...main };
    for (const k of ['guess', 'odd', 'tuned', 'words', 'mix']) delete base[k];
    if (base.loose) delete base.loose;
    if (main !== rec) { knowReal(t, base); base.v = SEARCH_V; }
    if (r.used.filter(Boolean).length > 1) base.mix = true;
    await setLyricsRec(id, { ...base, words: toWords(r.rows, list), offset: 0, fit: fitOf(r), ...(ok < 2 && main === rec ? { guess: rec.guess } : {}) });
    if (later) { t.voz.more = true; await DB.put('tracks', t); VZ.bad.add(id); }
    return main === rec || alone ? 'Letra ajustada a la voz' : 'Esa letra no era la de la canción: se ha cambiado por otra que sí encaja';
  }
  // Ni esta ni otras: si era la de otra versión o ya había dudas, se avisa.
  const doubt = !later && !rec.ok && (rec.guess || rec.from || Math.abs(gapOf(rec, t)) > 3 || rec.source === 'ovh');
  if (doubt) {
    const next = { ...rec, odd: true };
    delete next.words;
    await DB.put('lyrics', next, id);
    lyricsMem.set(id, next);
    t.odd = true;
  }
  await settle({ s: r.sure, ...(later ? { more: true } : {}) });
  if (doubt) maybeAutoAI(t);
  return 'Lo que se canta no coincide con esta letra. Prueba con «Buscar otra letra»';
}

// Si el móvil cierra la app por falta de memoria mientras escucha una canción, esa no se repite; a la tercera, se deja de hacer.
// Si estaba usando dos hilos, la próxima vez usará uno, y esa vez no cuenta.
const VZ_MARK = 'onda-voz';
let vzMark = '';
function markVz(id) {
  vzMark = id;
  try { if (id && !document.hidden) localStorage.setItem(VZ_MARK, id); else localStorage.removeItem(VZ_MARK); } catch { /* sin localStorage */ }
}
function checkVzCrash() {
  let id = null;
  try { id = localStorage.getItem(VZ_MARK); localStorage.removeItem(VZ_MARK); } catch { /* nada */ }
  if (!id) return;
  if (id.endsWith('|2')) { S.settings.voiceSolo = true; saveSettings(); return; }
  if (id.startsWith('k|')) { const k = S.tracks.get(id.slice(2)); if (k?.gen) { k.gen = { ...k.gen, deaf: true }; saveSoon(k); } return; }
  const t = S.tracks.get(id);
  if (t) { t.voz = { v: SYNC_V, ok: false }; saveSoon(t); }
  S.settings.voiceFell = (S.settings.voiceFell || 0) + 1;
  if (S.settings.voiceFell >= 3) {
    Object.assign(S.settings, { voice: false, voiceFell: 0 });
    toast('Este dispositivo se queda sin memoria al ajustar las letras a la voz. Lo he desactivado en Ajustes', { ms: 8000 });
  }
  saveSettings();
}

// Una sola vez, al llegar de la 2.2: se apunta qué letras hizo la IA de antes y se borra el modelo que usaba.
async function lyricsUpgrade() {
  if (S.settings.lyUp === SEARCH_V) return;
  const changed = [];
  for (let after = null, part; ; after = part[part.length - 1][0]) {
    part = await DB.page('lyrics', after, 60);
    for (const [id, rec] of part) {
      const t = S.tracks.get(id);
      if (!t || !rec) continue;
      if (rec.source === 'ai' && !rec.v && !t.lyAI) { t.lyAI = 'old'; changed.push(t); } else if (rec.source === 'lrclib' && !t.real) { knowReal(t, rec); changed.push(t); }
    }
    if (part.length < 60) break;
  }
  if (changed.length) await DB.batch(['tracks'], (s) => changed.forEach((t) => s('tracks').put(t)));
  if (self.caches && await caches.has('transformers-cache')) {
    const cache = await caches.open('transformers-cache');
    for (const r of await cache.keys()) if (/whisper-tiny|ort-wasm[^/]*asyncify/.test(r.url)) await cache.delete(r);
  }
  S.settings.lyUp = SEARCH_V;
  saveSettings();
}


// ═════════════════════════ Tipos de música ═════════════════════════
// Onda pone cada canción con las de su tipo (reguetón, pop, phonk…). Primero lo decide para todas a la vez con lo que hay en el móvil:
// quién canta, qué dice el título y en qué idioma está la letra (sorter.js). De las que no lo tiene claro pregunta en los catálogos
// (catalogs.js) y, si allí tampoco están, las escucha. Lo que se elige a mano no se toca, y además sirve para las demás de ese artista.
// En cada canción: kind, lo elegido a mano; gen, lo que ha decidido Onda y por qué; lang, el idioma; who, los artistas por separado.

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const nameSig = (t) => hash(`${t.title}|${t.artist}|${t.fileName}|${(t.real || []).join('|')}`); // con otro nombre, puede que ahora sí aparezca
const kindSig = (t) => hash(`${t.title}|${t.artist}|${t.album}|${t.genre}|${(t.real || []).join('|')}|${t.lang ?? '?'}`); // si cambia, hay que volver a decidir
const kindDue = (t) => t.gen?.v !== GEN_V || t.gen.h !== kindSig(t);
const online = () => navigator.onLine !== false;

const KD = { run: false, all: 0, left: 0, bad: new Set(), deaf: false, painted: 0 };
// all y left: cuántas se están preguntando y cuántas faltan. bad: las que han fallado en esta visita. deaf: no se puede escuchar ahora.
const kindAsk = (t) => !t.kind && !!t.gen?.ask && t.gen.wq !== nameSig(t) && !KD.bad.has(t.id) && !kindDue(t);
// Las que se escuchan: nadie las conoce, o se duda entre dos tipos y ya se ha preguntado. Hace falta el motor que ajusta las letras.
const kindHear = (t) => !t.kind && !!t.gen && !t.gen.ear && !t.gen.deaf && (!t.gen.k || !!t.gen.alt) && !kindDue(t) && !kindAsk(t) && !KD.bad.has(t.id) && t.duration > 20 && t.duration < AI_MAX && !(t.src === 'dir' && F.state === 'locked');
const freshFirst = (a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0) || b.addedAt - a.addedAt;

// Lo que se ha elegido a mano, por artista: { artista: { tipo: cuántas } }
function myKinds() {
  const out = {};
  for (const t of S.tracks.values()) {
    const who = t.kind && primaryOf(t);
    if (!who) continue;
    const mine = out[artistKeyOf(who).replace(/ /g, '')] ||= {};
    mine[t.kind] = (mine[t.kind] || 0) + 1;
  }
  return out;
}

// Decide el tipo de estas canciones con lo que se sabe de ellas. Devuelve si ha cambiado algo de lo que se ve.
async function decideKinds(list) {
  const items = list.map((t) => ({
    id: t.id, title: t.title, artist: t.artist, album: t.album, genre: t.genre, fileName: t.fileName, real: t.real, lang: t.lang, lyrics: t.lyrics === 'found', web: t.gen?.web, ear: t.gen?.ear,
  }));
  const mine = myKinds();
  let out;
  try { ({ list: out } = await background().call('sort', { items, mine })); } catch { out = await (await import('./sorter.js')).sortSongs(DB, items, mine); }
  const saved = [];
  let changed = false;
  for (const { id, lang, who, ...r } of out) {
    const t = S.tracks.get(id);
    if (!t) continue;
    const look = () => `${kindOf(t)}|${t.lang}|${whoOf(t).join()}`;
    const before = look();
    t.lang = lang;
    const plain = splitArtists(t.artist);
    if (who.length && (who.length !== plain.length || who.some((x, i) => x !== plain[i]))) t.who = [t.artist, who]; else delete t.who;
    const { web, wq, ear, deaf } = t.gen || {};
    t.gen = { v: GEN_V, h: kindSig(t), ...r, ...(web ? { web, wq } : {}), ...(ear ? { ear } : {}), ...(deaf ? { deaf } : {}) };
    if (before !== look()) changed = true;
    saved.push(t);
  }
  if (saved.length) await DB.batch(['tracks'], (s) => saved.forEach((t) => s('tracks').put(t))).catch(() => {});
  return changed;
}

let kindTimer = 0;
function soonKinds(ms = 1500) { clearTimeout(kindTimer); kindTimer = setTimeout(() => pumpKinds().catch((e) => console.warn('Tipos:', e)), ms); }

async function pumpKinds() {
  if (KD.run || document.hidden || importing || !S.settings.kinds) return;
  KD.run = true;
  let fine = false;
  try {
    // Todas, con lo que ya se sabe.
    let changed = false;
    for (let list; !document.hidden && (list = allTracks().filter(kindDue).slice(0, 180)).length;) changed = await decideKinds(list) || changed;
    if (changed) { rebuild(); paintKinds(true); }
    // Las dudosas, en los catálogos. De una en una y sin prisa; cada pocas, se enseña lo que va saliendo.
    let list = allTracks().filter(kindAsk).sort(freshFirst);
    KD.all = KD.left = list.length;
    if (list.length && online()) {
      const { genresOf } = await loadCatalogs();
      let part = [];
      let fails = 0;
      const settle = async () => { const done = part; part = []; if (done.length && await decideKinds(done)) rebuild(); paintKinds(); };
      for (const t of list) {
        if (document.hidden || importing || !online() || !S.settings.kinds) break;
        if (S.tracks.get(t.id) !== t || !kindAsk(t)) { KD.left--; continue; }
        try {
          const web = await genresOf(t);
          t.gen = { ...t.gen, web, wq: nameSig(t) };
          part.push(t);
          fails = 0;
        } catch (e) {
          KD.bad.add(t.id); // otro día
          if (!e.transient) console.warn('Tipos:', t.title, e);
          if (++fails > 3) break; // no hay forma de llegar al catálogo
        }
        KD.left--;
        if (part.length >= 8) await settle();
      }
      await settle();
    }
    fine = true;
  } finally {
    Object.assign(KD, { run: false, all: 0, left: 0 });
    paintKinds(true);
    if (fine && !document.hidden && allTracks().some(kindDue)) soonKinds(1500); // mientras tanto han llegado letras o canciones nuevas
    soonVz(800); // ahora, las que haya que escuchar
  }
}
window.addEventListener('online', () => { KD.bad.clear(); KD.deaf = false; soonKinds(4000); });

// Escucha unos trozos de la canción para saber a qué suena. Lo llama pumpVz, que es quien reparte el turno.
const kindEar = () => (S.settings.kinds && !KD.run && !KD.deaf ? allTracks().filter(kindHear).sort(freshFirst)[0] : null);
async function tasteSong(t) {
  try {
    const blob = await audioOf(t);
    if (!blob) throw new Error('Sin audio');
    markVz(`k|${t.id}`);
    t.gen = { ...t.gen, ear: await aligner.taste(blob) };
  } catch (e) {
    if (e.cancelled) return;
    if (e.code === 'load') { KD.deaf = true; return; } // sin conexión para bajar lo necesario: en otra visita
    console.warn('Tipos:', t.title, e);
    t.gen = { ...t.gen, deaf: true };
  } finally { markVz(''); }
  if (S.tracks.get(t.id) !== t) return;
  if (await decideKinds([t])) { rebuild(); paintKinds(); }
}

// Cómo suena cada canción, para repartirlas por ambiente en las mezclas. Es lo último que se hace, cuando ya no queda nada más, y como mucho
// treinta cada vez que se abre la app: cada una es cosa de segundos, pero son muchas.
let mixHeard = 0;
const mixEar = () => (mixHeard < 30 && !KD.deaf && S.tracks.size >= 40 && !homeState().off.includes('mixes')
  ? allTracks().filter((t) => !t.snd && !t.gen?.ear && !t.gen?.deaf && !KD.bad.has(t.id) && t.duration > 45 && t.duration < 900 && !(t.src === 'dir' && F.state === 'locked')).sort((a, b) => heardOf(b) - heardOf(a) || b.addedAt - a.addedAt)[0]
  : null);
async function tasteForMix(t) {
  mixHeard++;
  try {
    const blob = await audioOf(t);
    if (!blob) throw new Error('Sin audio');
    markVz(`k|${t.id}`);
    t.snd = await aligner.taste(blob);
    if (S.tracks.get(t.id) === t) saveSoon(t);
  } catch (e) {
    if (e.cancelled) return;
    if (e.code === 'load') { KD.deaf = true; return; }
    console.warn('Mezclas:', t.title, e);
    KD.bad.add(t.id);
  } finally { markVz(''); }
}

// Repinta lo que enseña los tipos. Mientras se usa la pantalla no se mueve nada: espera a que quede quieta.
let kindPaint = 0;
function paintKinds(end = false) {
  staleAll();
  clearTimeout(kindPaint);
  kindPaint = setTimeout(() => {
    if (document.hidden || !shown?.el) return;
    const shows = shown.v === 'home' || (shown.v === 'library' && libSeg(shown) === 'kinds') || shown.v === 'genre';
    if (!shows) return;
    if (playerOpen) { viewDirty = true; return; }
    if (sheet || Date.now() - lastTouch < 1200 || (!end && Date.now() - KD.painted < 3500)) { paintKinds(end); return; }
    KD.painted = Date.now();
    whenFree(refresh);
  }, end ? 60 : 1300);
}

// El usuario dice de qué tipo es (null: que decida Onda). Vale también para las que añada de ese artista.
async function setKind(ids, kind) {
  const list = ids.map((id) => S.tracks.get(id)).filter(Boolean);
  for (const t of list) { if (kind) t.kind = kind; else { delete t.kind; if (t.gen) t.gen.h = 0; } }
  rebuild();
  render();
  await DB.batch(['tracks'], (s) => list.forEach((t) => s('tracks').put(t)));
  // Las demás de esos artistas que no estaban claras se vuelven a mirar.
  const who = new Set(list.map((t) => artistKeyOf(primaryOf(t))).filter(Boolean));
  for (const t of S.tracks.values()) if (!t.kind && t.gen?.ask && who.has(artistKeyOf(primaryOf(t)))) t.gen.h = 0;
  soonKinds(400);
}

// ─── Franjas de las carátulas ───
// Las que se guardaron con versiones anteriores se repasan una vez, poco a poco (las nuevas ya entran sin franjas).
const TRIM_V = 1; // se sube cuando frameOf (media.js) recorta mejor
let trimRun = false;
async function trimArtBars() {
  if (S.settings.artTrim === TRIM_V || trimRun) return;
  trimRun = true;
  try { await trimAll(); } finally { trimRun = false; }
}
async function trimAll() {
  const all = [...new Set(allTracks().map((t) => t.artId).filter(Boolean))].sort();
  if (!all.length) { S.settings.artTrim = TRIM_V; return; } // aún no hay canciones: las que entren ya vendrán bien
  const ids = all.filter((id) => id > (S.settings.artTrimAt || ''));
  while (ids.length) {
    if (document.hidden || importing) return; // sigue al volver
    await new Promise((r) => { whenIdle(r); });
    const part = ids.splice(0, 6);
    const r = await background().call('art-trim', { ids: part }).catch(() => null);
    if (!r || r.cant) return;
    for (const [id, color] of r.done) freshArt(id, color);
    S.settings.artTrimAt = part[part.length - 1];
    saveSettings();
  }
  S.settings.artTrim = TRIM_V;
  delete S.settings.artTrimAt;
  saveSettings();
}
// La carátula guardada ha cambiado: se suelta la que hubiera a mano y se vuelve a poner donde se vea.
function freshArt(id, color) {
  if (color) { artColors.set(id, color); saveArtColors(); }
  artCache.get(id)?.free();
  artCache.delete(id);
  artDataURLs.delete(id);
  const saved = Object.values(NAV.stacks).flat().map((e) => e.el).filter((el) => el && !el.isConnected); // las pantallas que se han dejado atrás
  for (const root of [document, ...saved]) for (const img of $$(`img[data-art="${id}"]`, root)) { img.style.backgroundImage = ''; loadImg(img); }
  const t = curTrack();
  if (t?.artId === id) { applyColors(artColors.get(id) || null); setMediaSession(t); backdrops.delete(id); bgKey = null; setBackdrop(t); }
}


// ═════════════════════════ Navegación ═════════════════════════
// Cada pantalla abierta conserva su contenido mientras esté en la pila: al volver está tal y como la dejaste.

const NAV = { tab: 'home', stacks: { home: [{ v: 'home' }], search: [{ v: 'search', q: '' }], library: [{ v: 'library' }] } };
const topEntry = () => NAV.stacks[NAV.tab][NAV.stacks[NAV.tab].length - 1];
const view = $('#view');
const shade = $('#shade');
let shown = null;      // pantalla visible
let pick = null;       // se están eligiendo canciones (ver «Elegir varias canciones»): { e: en qué pantalla, ids: cuáles }
let trans = null;      // transición en marcha
let lastTouch = 0;

// ─── Historial del navegador ───
// Una entrada por cada capa abierta (pantallas, reproductor y menús), para que el gesto o el botón de volver funcionen.
// La app cambia al momento y el historial se pone al día después, sin que nadie tenga que esperarlo.

let hDepth = 0;
let hBusy = false;
let hQueued = false;
let hTimer = 0;
const layers = () => NAV.stacks[NAV.tab].length - 1 + (pick ? 1 : 0) + (playerOpen ? 1 : 0) + (sheet ? 1 : 0);

function syncHistory() {
  if (hQueued) return;
  hQueued = true;
  queueMicrotask(() => { hQueued = false; if (!hBusy) alignHistory(); });
}
function alignHistory() {
  const want = layers();
  document.documentElement.classList.toggle('deep', want > 0);
  while (hDepth < want) history.pushState({ onda: ++hDepth }, '');
  if (hDepth > want) {
    hBusy = true;
    hTimer = setTimeout(() => { hBusy = false; hDepth = layers(); }, 900); // por si el navegador no avisa
    history.go(want - hDepth);
  }
}
window.addEventListener('popstate', (ev) => {
  const n = ev.state?.onda || 0;
  hDepth = n;
  if (hBusy) { clearTimeout(hTimer); hBusy = false; alignHistory(); return; }
  // En iPhone, el gesto de volver ya trae su propia animación: no se repite.
  const native = ev.hasUAVisualTransition === true;
  for (let extra = layers() - n; extra > 0; extra--) {
    if (sheet) dismissSheet({ native });
    else if (playerOpen) dismissPlayer({ native });
    else if (pick) endPick();
    else if (!popView({ native })) break;
  }
  syncHistory();
});

// ─── Abrir y cerrar pantallas ───

// Suelta el contenido de una pantalla guardada. Si se vuelve a ella, se pinta de nuevo en el mismo punto.
function dropPage(st, i) {
  const e = st[i];
  if (!e?.el || e === shown || e.el.isConnected) return;
  e.el = null;
  e.scrollers = null;
  if (st[i + 1]) st[i + 1].origin = null;
}

function go(entry, el = null, kind = 'push') {
  const from = topEntry();
  // De dónde sale: una portada vuela hasta la cabecera y una ficha de color crece hasta serlo.
  const from0 = el && (el.matches('.art, .kind, .mix-open') ? el : el.querySelector('.art'));
  if (from0) entry.origin = from0;
  const st = NAV.stacks[NAV.tab];
  st.push(entry);
  for (let i = 0; i < st.length - 3; i++) dropPage(st, i); // de las que quedan muy atrás basta con recordar dónde estaban
  show(entry, { kind: playerOpen || playerMoving ? 'none' : kind, from });
  syncHistory();
}

function popView({ native = false } = {}) {
  const st = NAV.stacks[NAV.tab];
  if (st.length <= 1) return false;
  const from = st.pop();
  show(topEntry(), { kind: native ? 'none' : from.v === 'find' ? 'fade' : 'pop', from });
  syncHistory();
  return true;
}

function switchTab(tab) {
  const st = NAV.stacks[NAV.tab];
  if (tab === NAV.tab) {
    if (st.length > 1) {
      const from = st[st.length - 1];
      st.length = 1;
      show(st[0], { kind: 'pop', from });
      syncHistory();
    } else scrollToTop();
    return;
  }
  const from = topEntry();
  const dir = Math.sign(TABS.indexOf(tab) - TABS.indexOf(NAV.tab)); // la pantalla entra por el lado de su pestaña
  NAV.tab = tab;
  updateTabs(true);
  show(topEntry(), { kind: 'tab', from, dir });
  syncHistory();
}

function scrollToTop() {
  const far = window.innerHeight * 3;
  if (window.scrollY > far) window.scrollTo(0, far); // en listas muy largas no se recorre todo el camino
  window.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
}

const TABS = Object.keys(NAV.stacks);
const tabPill = $('.tab-pill');
let pillAt = 0; // dónde está la pastilla: 0, 1, 2 o, mientras se arrastra, algo entre medias

function placePill(t) {
  pillAt = t;
  stop(tabPill);
  tabPill.style.setProperty('--t', t.toFixed(3));
}
function slidePill(to) {
  const from = pillAt;
  placePill(to);
  if (to === from || calm() || document.hidden) return;
  const w = tabPill.nextElementSibling.offsetWidth;
  run(tabPill, sample(SPRING.fly, (p) => ({ transform: tf((lerp(from, to, p) - 1) * w) })));
}

function updateTabs(animate = false) {
  if (animate) slidePill(TABS.indexOf(NAV.tab)); else placePill(TABS.indexOf(NAV.tab));
  for (const b of $$('#tabs button')) {
    const on = b.dataset.tab === NAV.tab;
    if (b.classList.contains('on') === on) continue;
    b.classList.toggle('on', on);
    b.setAttribute('aria-current', on ? 'page' : 'false');
    if (b.dataset.tab === 'home') b.querySelector('use').setAttribute('href', on ? '#i-home-fill' : '#i-home');
  }
}

// ─── Pintar una pantalla ───

let listScope = new Map(); // listas de la pantalla que se está pintando (para saber qué reproducir)

function paintPage(e) {
  e.stale = false;
  listScope = e.lists = new Map();
  const v = (VIEWS[e.v] || VIEWS.home)(e);
  e.title = v.title || '';
  e.actions = v.actions || [];
  if (!e.el) {
    e.el = document.createElement('div');
    e.el.className = `page v-${e.v}`;
    e.el._entry = e;
    e.el.innerHTML = v.html;
    MOUNT[e.v]?.(e);
  } else {
    // Si entran tarjetas nuevas por delante, el navegador se queda enganchado a la que se veía: aquí se vuelve al principio.
    const atStart = $$('.shelf', e.el).filter((s) => !s.scrollLeft);
    morph(e.el, v.html);
    for (const s of atStart) if (s.scrollLeft) s.scrollLeft = 0;
  }
  mountLists(e.el, hydrateNow);
  hydrate(e.el);
  comeIn?.(e.el);
  AFTER[e.v]?.(e);
}

// Todas las pantallas guardadas se volverán a pintar cuando se abran.
function staleAll() { for (const st of Object.values(NAV.stacks)) for (const e of st) e.stale = true; }

// Vuelve a pintar lo que se ve. Con el reproductor delante o en plena animación, espera.
function render() {
  staleAll();
  if (!shown) { show(topEntry()); return; }
  if (playerOpen) { viewDirty = true; return; }
  if (isBusy()) { whenFree(render); return; }
  refresh();
}
function refresh() {
  viewDirty = false;
  paintPage(shown);
  updateBar(shown);
  paintSides();
}
// Con la app quieta se dejan pintadas las pestañas de al lado, para que al deslizar hacia ellas ya estén.
let sidesTimer = 0;
function paintSides() {
  clearTimeout(sidesTimer);
  sidesTimer = setTimeout(() => whenIdle(() => {
    if (document.hidden || playerOpen || sheet || pick || hand.on || !S.tracks.size || performance.now() - slide.at < 400) return;
    const i = TABS.indexOf(NAV.tab);
    const e = [i + 1, i - 1].map((k) => NAV.stacks[TABS[k]]?.slice(-1)[0]).find((x) => x && x !== shown && (!x.el || x.stale));
    if (!e) return;
    const mine = listScope;
    paintPage(e);
    listScope = mine;
    $$('img[data-art]:not([src])', e.el).slice(0, 24).forEach(loadImg); // las primeras portadas, ya puestas cuando asome
    paintSides();
  }), 700);
}

// ─── Transiciones ───

const WIDE = () => window.innerWidth > 776;

function leave(a, y) {
  a.scroll = y;
  a.scrollers = $$('.shelf, .pills, .chips, .finds', a.el).filter((s) => s.scrollLeft).map((s) => [s, s.scrollLeft]);
}
// La que se va se queda quieta, en el mismo sitio, mientras entra la otra. El buscador, que va pegado arriba, se recoloca: al deslizarse la
// pantalla en vez de la ventana, su sitio se cuenta desde otro borde.
function freeze(a, y) {
  const s = $('.search-wrap', a.el);
  const top = s?.getBoundingClientRect().top;
  a.el.classList.add('frozen');
  a.el.scrollTop = y;
  if (s) s.style.transform = tf(0, top - s.getBoundingClientRect().top);
}
function thaw(a) {
  stop(a.el);
  a.el.classList.remove('frozen');
  a.el.style.cssText = '';
  const s = $('.search-wrap', a.el);
  if (s) s.style.transform = '';
}
// Una pantalla en movimiento se lleva pegado el fondo de la barra, para que lo de debajo no asome por detrás del título.
function capOn(el, y, o) {
  const c = document.createElement('div');
  c.className = 'cap';
  Object.assign(c.style, { top: `${y}px`, opacity: o });
  el.append(c);
  return c;
}
// Lo que lleva cada pantalla mientras se mueve se quita al acabar.
function putPage(e) {
  if (!e.el.isConnected) view.append(e.el);
  e.scrollers?.forEach(([s, x]) => { s.scrollLeft = x; });
  window.scrollTo(0, e.scroll || 0);
  nearTop(e, window.scrollY);
}

// Al tocar otra cosa antes de que acabe, la transición nueva empieza donde estuviera la anterior (mid): nada espera ni da saltos.
function show(e, { kind = 'none', from = shown, dir = 0 } = {}) {
  if (pick && pick.e !== e) dropPick(); // se ha ido a otra pantalla
  const mid = trans?.mid?.();
  trans?.end();
  const a = from && from !== e && from.el?.isConnected ? from : null;
  const y = window.scrollY;
  if (a) leave(a, y);
  if (!e.el || e.stale) paintPage(e);
  if (kind !== 'none' && (!a || document.hidden)) kind = 'none';
  if (calm() && kind !== 'none') kind = 'fade';
  const extra = []; // lo que se pone solo mientras dura
  const moves = kind === 'tab' || kind === 'push' || kind === 'pop';
  if (a && moves) {
    freeze(a, y);
    if (bar.o && !bar.under) extra.push(capOn(a.el, y, bar.o));
  } else if (a) a.el.remove();
  for (const el of [...view.children]) if (el !== e.el && el !== a?.el) el.remove();
  putPage(e);
  shown = e;
  markPlaying(e.el);
  updateBar(e, kind);
  shiftWall(y, kind !== 'none' && !calm());
  paintSides();
  if (kind === 'none') return;

  const clean = [];
  const t = {
    end() {
      if (trans !== t) return;
      trans = null;
      stop(e.el);
      e.el.style.cssText = '';
      if (a && moves) { a.el.remove(); thaw(a); }
      extra.forEach((x) => x.remove());
      stop(shade);
      shade.hidden = true;
      view.classList.remove('shifting');
      clean.forEach((f) => f());
    },
  };
  trans = t;
  if (moves) view.classList.add('shifting');
  const back = mid && mid.e === a && mid.a === e; // se vuelve atrás a mitad de camino
  hold(Promise.all(kind === 'fade' ? [fade(e.el, 0, 1, 140)] : kind === 'tab' ? tabIn(e, a) : travel(t, e, a, kind === 'push', back ? { p: 1 - mid.p, v: -mid.v } : { p: 0, v: 0 }, clean, extra))).then(() => t.end());
}

// Lo que entra en una pantalla nueva, pieza a pieza (ripple). Va por su cuenta: la transición acaba cuando acaba la pantalla, y lo que aún se
// esté posando sigue sin estorbar.
const BITS = '.large-title, .search-field, .pills, .chips, .kind-hero, .kind, .sec-head, .section-head, .sec-foot, .row, .shelf, .grid > .tile, .btn-row, .toolbar, .seg, .group-title, .group, .note, .tip, .banner, .lead, .steps, .folder-box, .empty, .hero > *, .home-foot';
const bitsOf = (root) => $$(BITS, root).filter((x) => { const up = x.parentElement.closest(BITS); return !up || !root.contains(up); });

// Al cambiar de pestaña, la de antes se funde y la nueva se posa, de arriba abajo.
function tabIn(e, a) {
  a.el.style.opacity = 0;
  ripple(bitsOf(e.el), { y: 14, wait: 20 }); // cuando la de antes ya casi no se ve: así no se leen las dos a la vez
  return [fade(a.el, 1, 0, 110)];
}

const visible = (r) => r.width > 0 && r.bottom > 50 && r.top < window.innerHeight - 60 && r.right > 8 && r.left < window.innerWidth - 8;
const seen = (el) => !!el && visible(el.getBoundingClientRect());

// Abrir una pantalla y volver de ella es el mismo camino, de ida o de vuelta. Cada pieza sabe cómo se ve en cualquier punto (p: 0, la de antes; 1,
// la que se abre), y por eso se puede dar la vuelta a mitad: sigue desde donde estaba y con la velocidad que llevaba (at).
function travel(t, e, a, opening, at, clean, extra) {
  const [top, under] = opening ? [e, a] : [a, e];
  const o = top.origin?.isConnected && seen(top.origin) ? top.origin : null;
  const cover = o?.matches('.art') && $('.hero .cover', top.el);
  const hero = o?.matches('.kind, .mix-open') && $('.kind-hero', top.el);
  top.el.style.zIndex = 3;
  under.el.style.zIndex = 1;
  const way = cover && seen(cover) ? coverWay(top, under, cover, o, clean) : hero && seen(hero) ? tileWay(top, under, hero, o, clean) : pushWay(top, under, extra);
  const left = 1 - at.p;
  const k = sample({ ...way.opts, velocity: left > 0.02 ? at.v / left : 0 }, (p) => { const q = lerp(at.p, 1, p); return opening ? q : 1 - q; });
  t.mid = () => { const n = springNow(k.x, playhead(way.parts[0][0]) ?? k.duration); return { e, a, p: lerp(at.p, 1, n.p), v: left * n.v }; };
  if (opening && at.p < 0.3) ripple(bitsOf(e.el).filter((x) => x !== hero && x !== cover), way.bits);
  return way.parts.map(([el, look]) => {
    Object.assign(el.style, look(opening ? 1 : 0));
    return run(el, { frames: k.frames.map(look), duration: k.duration });
  });
}

// Entra desde la derecha y empuja a la anterior.
function pushWay(top, under, extra) {
  const wide = WIDE();
  const d = wide ? 70 : view.clientWidth;
  if (!wide && wall.seen) { const back = wallCopy(top === shown ? window.scrollY : top.scroll); top.el.prepend(back); extra.push(back); } // tapa lo de debajo
  shade.hidden = wide && !!wall.seen;
  return { opts: SPRING.page, bits: { x: 18, o: 1, span: 110 }, parts: [
    [top.el, (p) => ({ transform: tf(d * (1 - p)), opacity: wide ? clamp(p) : 1 })],
    [under.el, (p) => ({ transform: tf(-0.28 * d * p), opacity: wide && wall.seen ? clamp(1 - p * 1.4) : 1 })],
    [shade, (p) => ({ opacity: clamp(p) * 0.24 })],
  ] };
}

// Copia flotante de una portada para llevarla de una pantalla a otra.
function flyer(cover, r, clean, hide) {
  const el = cover.cloneNode(true);
  el.classList.add('flyer');
  Object.assign(el.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: getComputedStyle(cover).borderRadius });
  document.body.append(el);
  for (const h of hide) h.style.visibility = 'hidden';
  clean.push(() => { stop(el); el.remove(); for (const h of hide) h.style.visibility = ''; });
  return el;
}

// La portada que se ha tocado crece hasta la cabecera, y la pantalla se funde a su alrededor.
function coverWay(top, under, cover, o, clean) {
  const [r0, r1] = [o.getBoundingClientRect(), cover.getBoundingClientRect()];
  const fl = flyer(cover, r1, clean, [cover, o]);
  fl.style.transformOrigin = '0 0';
  return { opts: SPRING.fly, bits: { y: 18, o: 1, span: 120 }, parts: [
    [fl, (p) => ({ transform: tf((r0.left - r1.left) * (1 - p), (r0.top - r1.top) * (1 - p), lerp(r0.width / r1.width, 1, p)) })],
    [top.el, (p) => ({ opacity: wall.seen ? clamp((p - 0.42) / 0.45) : clamp((p - 0.15) / 0.55) })],
    [under.el, (p) => ({ opacity: wall.seen ? clamp(1 - p / 0.5) : 1 })], // con un fondo, las pantallas se transparentan: una se va mientras llega la otra
  ] };
}

// Una ficha de color crece hasta ser la cabecera de su pantalla. El color va en una caja que se estira y lo escrito, aparte, para que no se
// deforme.
function tileWay(top, under, hero, o, clean) {
  const r = o.getBoundingClientRect();
  const h = hero.getBoundingClientRect();
  const box = document.createElement('div');
  box.className = 'flyer grow';
  Object.assign(box.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, background: o.style.getPropertyValue('--c') });
  const image = o.style.backgroundImage; // el cartel de una mezcla
  if (image) Object.assign(box.style, { background: `center / 100% 100% ${image}`, borderRadius: '16px' });
  document.body.append(box);
  const text = flyer(o, r, clean, [o]);
  text.classList.add('bare');
  text.style.background = 'none';
  const plate = document.createElement('i'); // el color de la cabecera, que no se pone hasta que la caja ha llegado
  plate.className = 'plate';
  if (image) plate.style.background = `center / 100% 100% ${image}`;
  const words = [...hero.children].map((x) => [x, Number(getComputedStyle(x).opacity)]); // y lo escrito en ella, cuando ya tiene el color debajo
  hero.prepend(plate);
  hero.classList.add('bare');
  clean.push(() => { stop(box); box.remove(); stop(plate); plate.remove(); hero.classList.remove('bare'); words.forEach(([x]) => { stop(x); x.style.opacity = ''; }); });
  const [sx, sy] = [h.width / r.width, h.bottom / r.height]; // la cabecera llega hasta arriba del todo, aunque esté deslizada
  return { opts: SPRING.fly, bits: { y: 18, o: 1, span: 120 }, parts: [
    [box, (p) => ({ transform: `translate3d(${lerp(0, h.left - r.left, p).toFixed(2)}px, ${lerp(0, -r.top, p).toFixed(2)}px, 0) scale(${lerp(1, sx, p).toFixed(4)}, ${lerp(1, sy, p).toFixed(4)})` })],
    [text, (p) => ({ opacity: clamp(1 - p / 0.35) })],
    [under.el, (p) => ({ opacity: clamp(1 - p / 0.5) })],
    [top.el, (p) => ({ opacity: clamp((p - 0.45) / 0.42) })], // cuando la de debajo ya se ha ido: nunca se leen las dos a la vez
    [plate, (p) => ({ opacity: clamp((p - 0.86) / 0.13) })],
    ...words.map(([x, o]) => [x, (p) => ({ opacity: o * clamp((p - 0.66) / 0.3) })]),
  ] };
}

// ─── Moverse con el dedo ───
// De lado y desde cualquier sitio: entre las pestañas, entre los apartados de Biblioteca y, en una pantalla interior, hacia atrás. Las dos
// pantallas van pegadas al dedo y hasta que se suelta no hay nada decidido: si no se llega, todo vuelve a su sitio.

const GAP = 26; // lo que separa a dos pestañas vecinas
const hand = { on: false, mode: '', way: 0, x: 0, w: 0, a: null, e: null, el: null, y: 0, dy: 0, bar: [0, 0], extra: [], side: {}, free: null };

function startSwipes() {
  sideways(view, {
    can: (ev) => !!shown && !sheet && !pick && !playerOpen && !playerMoving && ev.clientX > 24 && !ev.target.closest('.shelf, .pills, .chips, .finds, .az, .grip, input, select, textarea'),
    start(dx) {
      if (sheet || playerOpen || playerMoving) return false; // la pulsación larga ya ha abierto un menú
      trans?.end(); // si aún estaba llegando la anterior, ya ha llegado
      const h = hand;
      const st = NAV.stacks[NAV.tab];
      h.on = true;
      h.way = dx < 0 ? 1 : -1;
      h.x = 0;
      const next = TABS[TABS.indexOf(NAV.tab) + h.way];
      h.mode = st.length > 1 ? (h.way < 0 ? 'back' : 'edge') : shown.v === 'library' && libNext(shown, h.way) ? 'turn' : next ? 'tab' : 'edge';
      hold(new Promise((r) => { h.free = r; })); // mientras tanto no se vuelve a pintar nada
      if (calm()) return true; // sin movimiento: se cambia al soltar
      view.classList.add('shifting');
      h.side = {};
      if (h.mode === 'turn') { h.el = $('.lib-body', shown.el); stop(h.el); } else if (h.mode === 'edge') h.el = shown.el;
      else pairUp(h.mode === 'back' ? st[st.length - 2] : NAV.stacks[next][NAV.stacks[next].length - 1]);
      return true;
    },
    move(dx) {
      const h = hand;
      if (h.mode === 'turn') {
        const way = dx < 0 ? 1 : -1;
        h.x = libNext(shown, way) ? dx : rubber(dx, 150);
        if (calm()) return;
        h.el.style.transform = tf(h.x);
        const peek = libPeek(way);
        if (peek) peek.style.transform = tf(h.x + way * view.clientWidth);
        if (h.side[-way]) h.side[-way].style.transform = tf(-way * view.clientWidth);
        followChip(-h.x / view.clientWidth);
        return;
      }
      if (h.mode === 'edge') { h.x = rubber(dx, 120); if (!calm()) h.el.style.transform = tf(h.x); return; }
      h.x = h.way > 0 ? Math.min(0, dx) : Math.max(0, dx);
      if (!calm()) paintPair(h.x);
    },
    end({ dx, vx, ok }) {
      const h = hand;
      const far = Math.abs(h.x);
      const same = Math.abs(vx) > 380 ? vx < 0 === dx < 0 : null; // un golpe de dedo decide por sí solo
      h.on = false;
      h.free();
      if (h.mode === 'turn') {
        const way = dx < 0 ? 1 : -1;
        const to = libNext(shown, way);
        if (ok && to && (same ?? far > 90)) { turnTo(shown, to, way, h.x, vx); return; }
      }
      if (h.mode === 'turn' || h.mode === 'edge') {
        if (calm()) return;
        h.el.style.transform = '';
        if (h.mode === 'turn' && chipFly.el?.isConnected) landChip($('.chips.lib', shown.el), chipFly.at);
        const back = [spring(h.el, { x: [h.x, 0] }, SPRING.snap)];
        for (const [way, el] of Object.entries(h.side)) if (el) back.push(spring(el, { x: [h.x + way * view.clientWidth, way * view.clientWidth] }, SPRING.snap));
        const t = { end() { if (trans !== t) return; trans = null; stop(h.el); h.el.removeAttribute('style'); Object.values(h.side).forEach((el) => el?.remove()); view.classList.remove('shifting'); } };
        trans = t;
        hold(Promise.all(back)).then(() => t.end());
        return;
      }
      const go = ok && Math.sign(dx) === -h.way && (same ?? far > h.w * 0.34);
      if (calm()) { if (go) { if (h.mode === 'back') popView(); else switchTab(TABS[TABS.indexOf(NAV.tab) + h.way]); } return; }
      settlePair(go, vx);
    },
  });
}

// Pone las dos pantallas juntas: la de ahora, quieta donde estaba, y la otra, al lado (o debajo, si es la anterior).
function pairUp(e) {
  const h = hand;
  const a = shown;
  h.a = a;
  h.e = e;
  h.y = window.scrollY;
  h.w = h.mode === 'back' ? view.clientWidth : view.clientWidth + GAP;
  h.extra = [];
  leave(a, h.y);
  if (!e.el || e.stale) paintPage(e);
  freeze(a, h.y);
  bar.hold = true;
  bar.el.classList.add('away');
  const was = bar.under ? 0 : bar.o;
  if (h.mode === 'back') {
    if (was) h.extra.push(capOn(a.el, h.y, was));
    if (wall.seen) { const back = wallCopy(h.y); a.el.prepend(back); h.extra.push(back); }
    a.el.style.zIndex = 3;
    e.el.style.zIndex = 1;
    shade.hidden = false;
    bar.bg.style.opacity = 0;
  } else bar.el.classList.remove('flat');
  putPage(e);
  markPlaying(e.el);
  // Hacia atrás, cada pantalla lleva pegado el fondo de su barra. Entre pestañas la barra es la misma: pasa del que tenía al que tendrá.
  const o = SEEK.has(e.v) ? 0 : clamp((window.scrollY - barSpec(e).from) / 16);
  if (h.mode === 'back' && o) h.extra.push(capOn(e.el, window.scrollY, o));
  h.bar = [was, o];
  h.dy = wallY(h.y) - wallY(window.scrollY); // lo que saltaría el fondo al ser otro el deslizamiento
  paintPair(0);
}
const pairLook = (x) => {
  const h = hand;
  const p = Math.abs(x) / h.w;
  return h.mode === 'back'
    ? { a: tf(x), e: tf(-0.28 * h.w * (1 - p)), shade: (1 - p) * 0.24, p }
    : { a: tf(x), e: tf(x + h.way * h.w), p };
};
function paintPair(x) {
  const h = hand;
  const l = pairLook(x);
  h.a.el.style.transform = l.a;
  h.e.el.style.transform = l.e;
  if (h.mode === 'back') { shade.style.opacity = l.shade; return; }
  bar.bg.style.opacity = lerp(h.bar[0], h.bar[1], clamp(l.p));
  placePill(TABS.indexOf(NAV.tab) + h.way * l.p);
  if (wall.seen) wall.move.style.transform = tf(wall.x - h.way * WALL_DX * l.p, h.dy * (1 - l.p));
}
// Al soltar, un muelle termina el camino con la velocidad que llevaba el dedo.
function settlePair(go, vx) {
  const h = { ...hand };
  const { a, e, mode, way, x, w } = h;
  const to = go ? -way * w : 0;
  const left = to - x;
  const k = sample({ response: 0.36, damping: 1, velocity: left ? clamp(vx / left, 0, 16) : 0 }, (p) => lerp(x, to, p));
  const play = (el, f) => run(el, { frames: k.frames.map(f), duration: k.duration });
  const moves = [play(a.el, (v) => ({ transform: pairLook(v).a })), play(e.el, (v) => ({ transform: pairLook(v).e }))];
  a.el.style.transform = pairLook(to).a;
  e.el.style.transform = pairLook(to).e;
  if (mode === 'back') { moves.push(play(shade, (v) => ({ opacity: pairLook(v).shade }))); shade.style.opacity = pairLook(to).shade; } else {
    moves.push(play(bar.bg, (v) => ({ opacity: lerp(h.bar[0], h.bar[1], clamp(pairLook(v).p)) })));
    bar.bg.style.opacity = h.bar[go ? 1 : 0];
  }
  const wx = wall.x;
  if (go) {
    tick(6);
    if (mode === 'back') NAV.stacks[NAV.tab].pop(); else NAV.tab = TABS[TABS.indexOf(NAV.tab) + way];
    shown = e;
    if (mode === 'tab') updateTabs(true);
    wall.x = wallX();
    updateBar(e, mode === 'back' ? 'pop' : 'tab');
    if (mode === 'tab') bar.el.classList.remove('flat'); // hasta el final
    syncHistory();
  } else if (mode === 'tab') slidePill(TABS.indexOf(NAV.tab));
  if (mode === 'tab' && wall.seen) {
    const p = Math.abs(x) / w;
    const y = go ? 0 : h.dy;
    wall.move.style.transform = tf(wall.x, y);
    moves.push(spring(wall.move, { x: [wx - way * WALL_DX * p, wall.x], y: [h.dy * (1 - p), y] }, SPRING.page));
  }
  const t = {
    end() {
      if (trans !== t) return;
      trans = null;
      const [stay, gone] = go ? [e, a] : [a, e];
      gone.el.remove();
      thaw(gone);
      thaw(stay);
      h.extra.forEach((n) => n.remove());
      stop(shade);
      shade.hidden = true;
      if (!go) {
        window.scrollTo(0, h.y);
        if (mode === 'tab' && wall.seen) { stop(wall.move); wall.move.style.transform = tf(wall.x); }
      }
      bar.hold = false;
      bar.o = -1;
      stop(bar.bg);
      bar.el.classList.toggle('flat', !!bar.under);
      bar.el.classList.remove('away');
      view.classList.remove('shifting');
      updateTopbar();
      if (stay.stale) whenFree(render);
    },
  };
  trans = t;
  hold(Promise.all(moves)).then(() => t.end());
}

// ─── Barra superior ───

const bar = { el: $('#topbar'), bg: $('#topbar .tb-bg'), title: $('#topbar-title span'), back: $('#back'), acts: $('#topbar-actions'), html: null, o: 0, titled: null, from: 2, at: 36, tint: false, under: null, hold: false };
const BAR_ICON = { add: 'plus', settings: 'sliders', 'find-in': 'search', 'album-menu': 'more', 'artist-menu': 'more', 'playlist-menu': 'more', 'folder-menu': 'more', 'kind-menu': 'more', 'kind-photo': 'photo' };
const BAR_LABEL = { add: 'Añadir canciones', settings: 'Ajustes', 'find-in': 'Buscar aquí una canción', 'kind-photo': 'Foto de portada' };
const BAR_ACT = { add: 'add-music', settings: 'open-settings' };

const SEEK = new Set(['search', 'find']); // pantallas con un buscador arriba, que lleva su propio fondo

// Dónde cambia la barra en cada pantalla (at, from): el título pequeño aparece justo cuando el grande se esconde debajo. Si la cabecera es de
// color (tint), el fondo de la barra también espera hasta ahí.
function barSpec(e) {
  if (pick?.e === e) return { at: -1e4, tint: false, from: -1e4 }; // eligiendo canciones: cuántas van, siempre a la vista
  if (e.v === 'find') return { at: -1e4, tint: false, from: 2 }; // dónde se está buscando, siempre a la vista
  const h = e.el.querySelector('.hero h1, .kind-hero h1, .large-title');
  const at = h ? Math.max(20, h.getBoundingClientRect().bottom + window.scrollY - bar.el.offsetHeight - 6) : 36;
  const tint = !!h?.closest('.kind-hero');
  return { at, tint, from: tint ? at - 12 : 2 };
}

function updateBar(e, kind = 'none') {
  const picking = pick?.e === e;
  const deep = !picking && NAV.stacks[NAV.tab].length > 1;
  $('#bar-all').hidden = !picking;
  const moving = kind === 'push' || kind === 'pop';
  if (bar.back.hidden === deep) {
    bar.back.hidden = !deep;
    if (deep && moving) spring(bar.back, { x: [10, 0], o: [0, 1] }, SPRING.page);
  }
  const title = picking ? pickTitle() : e.title;
  if (bar.title.textContent !== title) {
    bar.title.textContent = title;
    if (moving) spring(bar.title, { x: [kind === 'push' ? 14 : -14, 0], o: [0, 1] }, SPRING.page);
  }
  const html = picking ? '<button class="bar-btn" data-act="sel-end">Listo</button>' : (e.actions || []).map((a) => {
    const [name, arg] = Array.isArray(a) ? a : [a, ''];
    return `<button class="icon-btn" data-act="${BAR_ACT[name] || name}" data-key="${esc(arg)}" data-id="${esc(arg)}" aria-label="${BAR_LABEL[name] || 'Más opciones'}">${icon(BAR_ICON[name])}</button>`;
  }).join('');
  if (html !== bar.html) {
    bar.html = html;
    bar.acts.innerHTML = html;
    if (html && kind !== 'none') fade(bar.acts, 0, 1, 220);
  }
  Object.assign(bar, barSpec(e));
  bar.under = SEEK.has(e.v) ? $('.search-back', e.el) : null;
  bar.el.classList.toggle('flat', !!bar.under);
  if (moving) bar.el.classList.add('still'); // al cambiar de pantalla no se funde: ya se mueve la pantalla
  updateTopbar();
  if (moving) requestAnimationFrame(() => requestAnimationFrame(() => bar.el.classList.remove('still')));
}

// El fondo de la barra aparece a la vez que se desliza, sin fundido: con uno, al deslizar rápido se veía el contenido por debajo.
function updateTopbar() {
  if (bar.hold) return; // con dos pantallas a la vista, cada una lleva lo suyo (pairUp)
  const y = window.scrollY;
  const o = Math.round(clamp((y - bar.from) / 16) * 100) / 100;
  const titled = y > bar.at;
  if (o !== bar.o) { bar.o = o; bar.bg.style.opacity = o; }
  if (bar.under) bar.under.style.opacity = o;
  if (titled !== bar.titled) { bar.titled = titled; bar.el.classList.toggle('titled', titled); }
  bar.el.classList.toggle('on-color', bar.tint && !titled);
  if (wall.seen) { // en Inicio, el fondo se ve más detrás del saludo; cuando las canciones suben hasta ahí, se cubre un poco
    const v = shown?.v === 'home' ? Math.round(clamp(y / 180) * 50) / 50 : 1;
    if (v !== wall.y) { wall.y = v; wall.veil.style.opacity = v; }
  }
  if (y < 0 || pull.y) stretch(Math.min(0, y));
  // Lo que acompaña al dedo arriba del todo (títulos y cabeceras) solo está puesto cerca del principio: más abajo no se ve y gastaría.
  if (shown && y < 420 !== shown.near) nearTop(shown, y);
}

function nearTop(e, y) { e.near = y < 420; e.el.classList.toggle('near-top', e.near); }

// Al tirar de la pantalla hacia abajo (el rebote del iPhone), el título o la portada crecen un poco con el dedo.
const pull = { y: 0, el: null };
function stretch(y) {
  if (y === pull.y || (calm() && y)) return;
  if (!pull.y) pull.el = $('.kind-hero > .k-pic, .kind-hero > .wave, .hero > .cover, .large-title', shown.el);
  pull.y = y;
  if (pull.el) pull.el.style.scale = y ? (1 - y / (pull.el.matches('.large-title') ? 1300 : 560)).toFixed(4) : '';
}

// ─── Ritmo ───
// El navegador avisa del deslizamiento una vez por fotograma: si esos avisos llegan tarde, el móvil va justo. Entonces Onda quita sola el
// movimiento al deslizar y, si aun así no llega, también los desenfoques. Pasados unos días lo vuelve a probar.
const pace = { at: 0, n: 0, slow: 0, good: 0 };
function feelPace() {
  const now = performance.now();
  const d = now - pace.at;
  pace.at = now;
  if (d > 400 || pace.good > 3) return; // es otro deslizamiento, o ya se ha visto que va bien
  pace.n++;
  if (d > 42) pace.slow++;
  if (pace.n < 150) return;
  const slow = pace.slow / pace.n > 0.2;
  pace.n = pace.slow = 0;
  if (!slow) { pace.good++; return; }
  const st = S.settings;
  if (isFlow() && st.flow == null) st.slowAt = Date.now(); else if (!isLite() && st.lite == null) st.heavyAt = Date.now(); else { pace.good = 9; return; }
  saveSettings();
  applyLite();
}
window.addEventListener('scroll', updateTopbar, { passive: true });
window.addEventListener('scroll', feelPace, { passive: true });

// ─── Al deslizar ───
// Lo que asoma por abajo se posa con suavidad. En casi todos los navegadores lo hace el CSS; en los que aún no saben, esto (arrivals).
const slide = { y: 0, at: 0, v: 0 };
function onSlide() {
  const now = performance.now();
  const y = window.scrollY;
  const dt = now - slide.at;
  slide.v = dt < 120 && dt > 0 ? lerp(slide.v, ((y - slide.y) / dt) * 1000, 0.6) : 0; // en píxeles por segundo. Tras un salto de pantalla, cero
  slide.y = y;
  slide.at = now;
}
window.addEventListener('scroll', onSlide, { passive: true });
const comeIn = FLOWS ? null : arrivals(() => isFlow() && !trans && slide.v > 30 && performance.now() - slide.at < 160);

// ═════════════════════════ Vistas ═════════════════════════

const ROW = 60;         // alto de una fila de canción
const ROW_ARTIST = 64;
const EQ = '<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>';
const TICK = `<span class="tick">${icon('check')}</span>`;

function trackRow(t, i, list, { number = null, sub = null, extra = '', lead = null, share = 0, find = '' } = {}) {
  const playing = P.cur === t.id;
  const second = sub ?? artistOf(t);
  if (pick) extra = TICK;
  return `<div class="row track${playing ? ' playing' : ''}${number != null ? ' no-art' : ''}${share ? ' ranked' : ''}${pick ? ` check${pick.ids.has(t.id) ? ' on' : ''}` : ''}" data-act="play" data-list="${list}" data-i="${i}" data-id="${t.id}"${share ? ` style="--share:${share.toFixed(3)};--c:${genre(kindOf(t)).color}"` : ''}>${lead ?? (number != null ? `<span class="num">${number}</span>` : artHTML(t))}<div class="meta"><div class="t1">${playing ? EQ : ''}<span>${lit(t.title, find)}</span></div><div class="t2">${t.favorite ? icon('heart-fill') : ''}<span>${lit(second, find)}</span></div></div>${extra || `<button class="icon-btn more dots" data-act="track-menu" data-id="${t.id}" data-list="${list}" aria-label="Opciones de ${esc(t.title)}"></button>`}</div>`;
}

// Lo que se ha buscado, de color dentro del texto. Se compara sin tildes ni mayúsculas, letra a letra para saber dónde cae.
function lit(text, find) {
  if (!find || !text) return esc(text);
  let plain = '';
  const at = [];
  [...text].forEach((c, i) => { for (const f of fold(c)) { plain += f; at.push(i); } });
  const chars = [...text];
  const on = new Set();
  for (const w of find.split(/\s+/).filter(Boolean)) for (let i = plain.indexOf(w); i >= 0; i = plain.indexOf(w, i + w.length)) for (let j = 0; j < w.length; j++) on.add(at[i + j]);
  return on.size ? chars.map((c, i) => (on.has(i) ? `<mark>${esc(c)}</mark>` : esc(c))).join('').replaceAll('</mark><mark>', '') : esc(text);
}

// Lo que va a la derecha de una fila: un dato y, debajo, otro más pequeño.
const stat = (top, under, heard = false) => `<span class="stat"><span class="s1">${heard ? icon('ears') : ''}${top}</span><span class="s2">${under}</span></span>`;
const times = (n) => plural(n || 0, 'vez', 'veces');

// Un selector de dos o tres opciones. La pastilla se desliza hasta la elegida (ver .seg.slide).
function segment(act, options, on, cls = '') {
  const i = Math.max(0, options.findIndex(([v]) => v === on));
  return `<div class="seg slide ${cls}" data-k="seg-${act}" style="--n:${options.length};--i:${i}">${options.map(([v, label], k) => `<button data-act="${act}" data-v="${v}" class="${k === i ? 'on' : ''}" aria-pressed="${k === i}">${label}</button>`).join('')}</div>`;
}

function registerList(key, ids, name, ref) { listScope.set(key, { ids, name, ref }); }

function trackList(tracks, key, name, ref, opts = {}) {
  registerList(key, tracks.map((t) => t.id), name, ref);
  const o = typeof opts === 'function' ? opts : () => opts;
  if (tracks.length <= 30) return `<div class="list">${tracks.map((t, i) => trackRow(t, i, key, o(t, i))).join('')}</div>`;
  return longList({ count: tracks.length, h: ROW, row: (i) => trackRow(tracks[i], i, key, o(tracks[i], i)) });
}

function albumTile(a) {
  return `<button class="tile" data-act="open-album" data-key="${esc(a.key)}">${artHTML(a, 'mid', a.name)}<span class="t1">${esc(a.name)}</span><span class="t2">${esc(a.artist || 'Varios artistas')}</span></button>`;
}
function artistTile(a) {
  return `<button class="tile center" data-act="open-artist" data-key="${esc(a.key)}">${artHTML(a, 'mid round', a.name)}<span class="t1">${esc(a.name)}</span><span class="t2">${plural(a.ids.length, 'canción', 'canciones')}</span></button>`;
}
function shelf(title, items, more = '') {
  if (!items.length) return '';
  return `<section data-k="s-${esc(title)}"><div class="section-head"><h2>${esc(title)}</h2>${more}</div><div class="shelf">${items.join('')}</div></section>`;
}

// Cuadrícula de portadas: columnas y alto de cada línea según el ancho de la pantalla.
function gridSize() {
  const w = Math.min(window.innerWidth, 760) - 32;
  const cols = Math.max(2, Math.floor((w + 16) / 164));
  return { cols, h: Math.round((w - 16 * (cols - 1)) / cols + 68) };
}
function tileGrid(items, tile) {
  const { cols, h } = gridSize();
  return `<div style="--cols:${cols};--line:${h}px">${longList({ count: items.length, h, cols, cls: 'grid', row: (i) => tile(items[i]) })}</div>`;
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
    <p>Las canciones se guardan en esta app y suenan sin conexión, con su letra. ${hint} También pueden entrar solas desde una carpeta de Dropbox.</p>
    <button class="btn primary" data-act="add-music">${icon('plus')}Añadir música</button>
    ${CAN_BRING ? '<button class="btn" data-act="bring">Traerla de Lark Player</button>' : ''}
  </div>`;
}

function banners() {
  let html = folderBanner();
  if (IS_IOS && !IS_STANDALONE && !S.settings.iosTipDismissed && S.tracks.size) {
    html += `<div class="banner">${icon('plus')}<span class="grow">Para que iOS no borre tu música, añade Onda a la pantalla de inicio: Compartir › Añadir a pantalla de inicio.</span><button data-act="dismiss-ios-tip" aria-label="Cerrar aviso">${icon('close')}</button></div>`;
  }
  return html;
}

const VIEWS = {};

// ─── Tipos de música ───

// Un mosaico donde cada tipo ocupa según las canciones que tiene. max: cuántos caben; los demás se juntan en el último.
function kindBoard(max = Infinity) {
  const all = sortedKinds();
  const known = all.filter((g) => g.key);
  if (!known.length && (!S.settings.kinds || KD.run || !all.length || allTracks().some(kindDue))) return `<div class="kinds"><div class="kind-row"><span class="kind wait" style="--c:${NONE.color}">${wave({ wave: [30, 55, 86, 62, 100, 70, 42] })}<span class="k1">${S.settings.kinds ? 'Ordenando tus canciones…' : 'Sin ordenar'}</span></span></div></div>`;
  const cut = all.length > max ? all.slice(0, max - 1) : all;
  const rest = all.slice(cut.length);
  const now = curTrack();
  const tiles = cut.map((g) => ({ n: g.ids.length, act: `data-act="open-kind" data-key="${g.key}"`, color: g.color, name: g.short, art: picHTML(`kind:${g.key}`, 'mid') + wave(g), cls: `${S.pics[`kind:${g.key}`] ? ' pic' : ''}${now && kindOf(now) === g.key ? ' on' : ''}` }));
  if (rest.length) tiles.push({ n: rest.reduce((n, g) => n + g.ids.length, 0), act: 'data-act="open-kinds"', color: NONE.color, name: `${rest.length} tipos más`, art: wave({ wave: [22, 44, 66, 88, 66, 44, 22] }) });
  return board(tiles);
}
// Fichas de color en filas de dos y de tres, con las de dos (más anchas) primero. Cada una ocupa según las canciones que tiene. even: de dos
// en dos y todas iguales.
function board(tiles, even = false) {
  const n = tiles.length;
  const rows = [];
  const twos = even ? n : n === 1 ? 0 : [0, 2, 1][n % 3];
  for (let i = 0; i < n;) { const w = n === 1 ? 1 : rows.length < twos ? 2 : 3; rows.push(tiles.slice(i, i + w)); i += w; }
  const tile = (t) => `<button class="kind${t.cls || ''}" ${t.act} style="--c:${t.color};flex-grow:${even ? 1 : Math.round(t.n ** 0.62 * 10)}" aria-label="${esc(t.name)}, ${t.note || plural(t.n, 'canción', 'canciones')}">${t.art}<span class="k1">${esc(t.name)}</span><span class="k2">${t.note || nf.format(t.n)}</span></button>`;
  return `<div class="kinds">${rows.map((r) => `<div class="kind-row">${r.map(tile).join('')}</div>`).join('')}</div>`;
}
// Mientras se ordenan, cuántas quedan.
const kindLeft = () => (KD.all && KD.left > 2 ? `Quedan ${nf.format(KD.left)} por ordenar` : '');

// ─── Inicio ───
// Apartados que se pliegan, se cambian de orden y se quitan. En los ajustes (home) se guarda cómo los ha dejado cada uno.

const HOME = { kinds: 'Tipos de música', mixes: 'Mezclas para ti', recent: 'Escuchadas hace poco', top: 'Las que más escuchas', added: 'Añadidas hace poco', lists: 'Tus listas', artists: 'Tus artistas', albums: 'Álbumes' };
// Las mezclas llevan tu nombre, con su letra y su color. plain: solo el texto.
const homeTitle = (k, plain = false) => (k === 'mixes' && S.settings.name ? `Mezclas para ${plain ? esc(S.settings.name) : nameHTML(S.settings.name)}` : HOME[k]);
function homeState() {
  const { order = [], off = ['lists', 'artists', 'albums'], shut = playedLast().length > 3 ? ['added'] : [] } = S.settings.home || {}; // al principio, las recién añadidas son lo único que hay
  const list = order.filter((k) => HOME[k]);
  Object.keys(HOME).forEach((k, i, all) => { if (!list.includes(k)) list.splice(list.indexOf(all[i - 1]) + 1, 0, k); }); // un apartado nuevo va detrás del que tiene delante de fábrica
  return { order: list, off, shut };
}
function setHome(change) { S.settings.home = { ...homeState(), ...change }; saveSettings(); }

const playedLast = () => allTracks().filter((t) => t.lastPlayedAt).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt).slice(0, 100);
// Las que más escuchas, de dos maneras: por las veces que han sonado y por los minutos que las has escuchado.
const TOP = {
  n: { name: 'Por veces', sort: 'plays', val: (t) => t.playCount || 0, right: (t) => stat(times(t.playCount), heardOf(t) >= 1 ? fmtHeard(heardOf(t)) : '') },
  t: { name: 'Por minutos', sort: 'heard', val: (t) => heardOf(t), right: (t) => stat(fmtHeard(heardOf(t)), times(t.playCount), true) },
};
const topNow = () => TOP[S.settings.topBy] || TOP.n;
const mostHeard = () => allTracks().filter((t) => t.playCount > 0 || heardOf(t) >= 60).sort(COMPARE[topNow().sort]).slice(0, 100);
const topSegment = () => segment('top-by', Object.entries(TOP).map(([k, x]) => [k, x.name]), S.settings.topBy === 't' ? 't' : 'n', 'top-seg');
// Su fila: el puesto, el dato por el que se ordena y una raya que lo compara con la primera.
const topRow = (t, i, songs) => ({ sub: subLong(t), lead: `<span class="rank">${i + 1}</span>${artHTML(t)}`, extra: topNow().right(t), share: topNow().val(t) / (topNow().val(songs[0]) || 1) });
const SONGS = { // apartados de canciones: cuáles son, qué se dice de cada una y qué va a la derecha
  recent: { get: playedLast, right: (t) => stat(fmtHeard(heardOf(t)), ago(t.lastPlayedAt), true) },
  top: { get: mostHeard, right: TOP.t.right },
  added: { get: () => sortedSongs('added').slice(0, 100), right: (t) => stat(t.duration ? fmtTime(t.duration) : '', ago(t.addedAt)) },
};
const subLong = (t) => (t.duration ? `${artistOf(t)} · ${fmtTime(t.duration)}` : artistOf(t));

function homeSongs(key, e) {
  const def = SONGS[key];
  const songs = def.get();
  if (!songs.length) return null;
  const long = !!e.more?.has(key);
  const show = songs.slice(0, long ? 12 : 4);
  registerList(key, songs.map((t) => t.id), HOME[key], null);
  const rows = show.map((t, i) => trackRow(t, i, key, key === 'top' ? topRow(t, i, songs) : { sub: key === 'added' ? null : subLong(t), extra: def.right(t) })).join('');
  const foot = songs.length > 4 ? `<button data-act="home-more" data-key="${key}">${long ? 'Ver menos' : 'Ver más'}</button>${long && songs.length > 12 ? `<button data-act="open-list" data-key="${key}">Ver todas</button>` : key === 'top' ? '<button data-act="open-recap">Tu resumen</button>' : ''}` : '';
  return { body: `${key === 'top' ? topSegment() : ''}<div class="list slim">${rows}</div>`, foot, arts: songs };
}

const HOME_PART = {
  kinds: () => (S.settings.kinds || sortedKinds().some((g) => g.key) ? { body: kindBoard(8), note: kindLeft() } : null),
  mixes() {
    const list = mixesNow();
    return list.length ? { body: `<div class="shelf mixes" data-k="mixes">${list.map(mixCard).join('')}</div>`, foot: '<button data-act="mix-renew">Hacer otras</button>', arts: list.map((m) => S.tracks.get(m.ids[0])).filter(Boolean) } : null;
  },
  recent: (e) => homeSongs('recent', e),
  top: (e) => homeSongs('top', e),
  added: (e) => homeSongs('added', e),
  lists() {
    const lists = [...S.playlists.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6);
    return lists.length ? { body: `<div class="list">${lists.map(playlistRow).join('')}</div>`, arts: lists.map((p) => S.tracks.get(p.ids[0])).filter(Boolean) } : null;
  },
  artists() {
    const list = [...S.artists.values()].map((a) => [a.ids.reduce((n, id) => n + heardOf(S.tracks.get(id)), 0), a]).filter(([, a]) => a.ids.length > 1).sort((a, b) => b[0] - a[0] || b[1].ids.length - a[1].ids.length).slice(0, 14).map((x) => x[1]);
    return list.length ? { body: `<div class="shelf small">${list.map(artistTile).join('')}</div>`, arts: list } : null;
  },
  albums() {
    const list = realAlbums().slice().sort((a, b) => b.added - a.added).slice(0, 14);
    return list.length ? { body: `<div class="shelf small">${list.map(albumTile).join('')}</div>`, arts: list } : null;
  },
};

function homeSection(key, e, shut) {
  const part = HOME_PART[key](e);
  if (!part) return '';
  const peek = shut && part.arts ? `<span class="peek">${part.arts.filter((x) => x.artId).slice(0, 4).map((x) => artHTML(x)).join('')}</span>` : part.note ? `<span class="sec-note">${part.note}</span>` : '';
  return `<section class="sec${shut ? ' shut' : ''}" data-k="h-${key}">
    <h2 class="sec-head"><button data-act="home-fold" data-key="${key}" aria-expanded="${!shut}"><span class="sec-name">${homeTitle(key)}</span>${peek}${icon('down', 'sec-chev')}</button></h2>
    ${shut ? '' : `<div class="sec-body"><div class="sec-in">${part.body}</div></div>${part.foot ? `<div class="sec-foot">${part.foot}</div>` : ''}`}
  </section>`;
}

// Los accesos: ponerlo todo en aleatorio, las listas y poco más.
function homePills() {
  const pills = [`<button class="pill go" data-act="shuffle-everything">${icon('shuffle')}Aleatorio</button>`];
  const favs = allTracks().filter((t) => t.favorite).length;
  if (favs) pills.push(`<button class="pill" data-act="open-favorites">${icon('heart-fill')}Favoritas</button>`);
  const used = (p) => S.recent.find((r) => r.type === 'playlist' && r.key === p.id)?.at || p.updatedAt;
  for (const p of [...S.playlists.values()].sort((a, b) => used(b) - used(a)).slice(0, 8)) pills.push(`<button class="pill" data-act="open-playlist" data-id="${esc(p.id)}">${playlistArt(p, '')}<span>${esc(p.name)}</span></button>`);
  const fresh = allTracks().filter((t) => !t.lastPlayedAt).length;
  if (fresh > 9 && fresh < S.tracks.size) pills.push(`<button class="pill" data-act="open-list" data-key="new">${icon('sparkle')}Sin escuchar</button>`);
  return `<div class="pills">${pills.join('')}</div>`;
}

VIEWS.home = (e) => {
  const head = helloHTML('h1');
  if (!S.tracks.size) return { title: 'Inicio', html: head + banners() + emptyLibrary(), actions: ['settings'] };
  const { order, off, shut } = homeState();
  const html = `${head}${banners()}${homePills()}${order.filter((k) => !off.includes(k)).map((k) => homeSection(k, e, shut.includes(k))).join('')}
    <div class="home-foot"><div class="vz-home">${vzHome()}</div><button class="quiet" data-act="home-edit">Personalizar Inicio</button></div>`;
  return { title: 'Inicio', html, actions: ['add', 'settings'] };
};

// El fondo, el nombre, qué apartados se ven y en qué orden.
function homeSheet() {
  const { order, off } = homeState();
  const cell = (act, ic, label, val) => `<button class="cell action" data-act="${act}">${icon(ic)}<span class="grow">${label}</span><span class="val">${esc(val)}</span>${icon('back', 'chev')}</button>`;
  openSheet(`<div class="sheet-head"><div class="grow"><h3>Personalizar Inicio</h3></div><button class="btn small" data-act="sheet-cancel">Listo</button></div>
    <div class="sheet-body">${cell('wall-open', 'photo', 'Fondo', wallName())}${cell('name-open', 'person', 'Tu nombre y tu foto', S.settings.name || 'Añadir')}
    <div class="group-title">Apartados</div><div class="list editing home-order">${order.map((k, i) => `<div class="row" data-k="o-${k}"><label class="switch"><input type="checkbox" switch data-home="${k}"${off.includes(k) ? '' : ' checked'} aria-label="${homeTitle(k, true)}"><span></span></label><div class="meta"><div class="t1"><span>${homeTitle(k, true)}</span></div></div>
      <span class="reorder"><button class="sr" data-act="home-move" data-d="-1" data-i="${i}" aria-label="Subir ${homeTitle(k, true)}"${i ? '' : ' disabled'}></button><button class="sr" data-act="home-move" data-d="1" data-i="${i}" aria-label="Bajar ${homeTitle(k, true)}"${i < order.length - 1 ? '' : ' disabled'}></button><span class="grip">${icon('grip')}</span></span></div>`).join('')}</div></div>`, { kind: 'home' });
}
function moveHome(from, to) {
  const { order } = homeState();
  if (to < 0 || to >= order.length) return;
  order.splice(to, 0, ...order.splice(from, 1));
  setHome({ order });
  NAV.stacks.home[0].stale = true;
  homeSheet();
  if (shown?.v === 'home') refresh();
}

VIEWS.search = (e) => ({
  title: 'Buscar',
  html: `<h1 class="large-title">Buscar</h1>
    <div class="search-wrap"><i class="search-back"></i><label class="search-field">${icon('search')}
      <input id="q" type="search" placeholder="Canciones, artistas o letras" value="${esc(e.q || '')}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
      <button type="button" class="icon-btn clear" data-act="clear-search" aria-label="Borrar búsqueda"${e.q ? '' : ' hidden'}>${icon('close')}</button>
    </label></div>
    <div id="results">${searchResults(e)}</div>`,
  actions: [],
});

const searchText = memo((id) => {
  const t = S.tracks.get(id);
  return t ? plainFold(`${t.title} ${t.artist} ${t.album} ${t.albumArtist} ${kindOf(t) ? genre(kindOf(t)).name : ''}`) : '';
});
const trackSearchText = (t) => searchText(t.id);

// Cuántas canciones hay de cada versión (aceleradas, remixes…) y en cada idioma.
const versionLists = memo(() => {
  const m = new Map(VERSIONS.map(([id]) => [id, []]));
  for (const t of S.tracks.values()) for (const v of versionsOf(t)) m.get(v).push(t.id);
  return m;
});
const langLists = memo(() => {
  const m = new Map(Object.keys(LANGS).map((id) => [id, []]));
  for (const t of S.tracks.values()) m.get(t.lang)?.push(t.id);
  return m;
});

// El aspecto de cada lista de Buscar, el mismo en su ficha y en su cabecera: un color y un abanico con sus portadas, el dibujo de esa versión
// o la palabra «canción» en ese idioma.
const LIST_COLOR = { new: '#5a3fd6', top: '#cf3166', old: '#855610', added: '#0a7a6b', recent: '#1f69ae', nolyrics: '#3a5dbd', check: '#94501f' };
function fan(ids, size = '') {
  const arts = [];
  for (const id of ids) { const a = S.tracks.get(id)?.artId; if (a && !arts.includes(a) && arts.push(a) === 3) break; }
  return arts.length ? `<span class="fan">${arts.map((a) => artHTML({ artId: a }, size)).join('')}</span>` : '';
}
function listLook(key, ids, size) {
  const [kind, id] = String(key).split(':');
  if (kind === 'v') { const [color, art] = VERSION_LOOK[id]; return { color, art }; }
  if (kind === 'l') { const [color, w] = LANG_LOOK[id]; return { color, art: `<span class="word" lang="${id}" style="--len:${/^[a-zà-ÿа-я]/i.test(w) ? w.length : w.length * 1.8}" aria-hidden="true">${w}</span>` }; }
  return { color: LIST_COLOR[key] || NONE.color, art: fan(ids, size) };
}

// Los artistas que más escuchas y, si aún no hay bastantes, los que más canciones tienen.
const topArtists = (n) => [...S.artists.values()].map((a) => [a.ids.reduce((sum, id) => sum + heardOf(S.tracks.get(id)), 0), a])
  .sort((a, b) => b[0] - a[0] || b[1].ids.length - a[1].ids.length || b[1].added - a[1].added).slice(0, n).map((x) => x[1]);

// Sin escribir nada: otras formas de recorrer la biblioteca. Los tipos de música están en Inicio y en Biblioteca.
function explore() {
  const tile = (key, name, ids) => ({ n: ids.length, act: `data-act="open-list" data-key="${key}"`, name, ...listLook(key, ids) });
  const recap = { n: playedLast().length, act: 'data-act="open-recap"', name: 'Tu resumen', note: monthName(monthOf(new Date())), color: recapColor(), art: wave({ wave: [30, 58, 40, 84, 52, 100, 68] }) };
  const group = (id, title, tiles, even) => { const l = tiles.filter((t) => t.n); return l.length ? `<section class="x-${id}" data-k="x-${id}"><div class="section-head"><h2>${title}</h2></div>${board(l, even)}</section>` : ''; };
  const ids = (key) => SMART[key].get().map((t) => t.id);
  const artists = topArtists(12);
  const lower = (name) => name.replace(/^En (.)/, (_, c) => c.toUpperCase());
  const { finds } = S.settings;
  return `<div data-k="explore" class="explore">
    ${finds.length ? `<section data-k="x-finds"><div class="section-head"><h2>Búsquedas recientes</h2><button data-act="finds-clear">Borrar</button></div>
      <div class="finds">${finds.map((q) => `<span class="find" data-k="q-${esc(q)}"><button data-act="find-again" data-q="${esc(q)}">${esc(q)}</button><button class="x" data-act="find-drop" data-q="${esc(q)}" aria-label="Quitar «${esc(q)}»">${icon('close')}</button></span>`).join('')}</div></section>` : ''}
    ${artists.length > 3 ? `<div class="shelf faces" data-k="x-faces">${artists.map((a) => `<button class="tile center" data-act="open-artist" data-key="${esc(a.key)}">${artHTML(a, 'mid round', a.name)}<span class="t1">${esc(a.name)}</span></button>`).join('')}</div>` : ''}
    ${group('mine', 'Tu música', [['new', 'Sin escuchar'], ['top', 'Más escuchadas'], ['added', 'Añadidas hace poco'], ['old', 'Hace tiempo que no suenan'], ['nolyrics', 'Sin letra']].map(([k, name]) => tile(k, name, ids(k))).concat(recap), true)}
    ${group('vers', 'Versiones', VERSIONS.map(([id, name, , short]) => tile(`v:${id}`, short || name, versionLists().get(id))))}
    ${group('lang', 'Idioma', Object.entries(LANGS).map(([id, name]) => tile(`l:${id}`, lower(name), langLists().get(id))).sort((a, b) => b.n - a.n))}
  </div>`;
}

// Todo lo que lleva justo eso escrito.
function literal(q) {
  const words = q.split(/\s+/).filter(Boolean);
  const has = (s) => words.every((w) => s.includes(w));
  const starts = (s) => s.startsWith(q) || s.includes(` ${q}`);
  const hits = [];
  for (const t of S.tracks.values()) {
    if (!has(trackSearchText(t))) continue;
    const ti = fold(t.title);
    hits.push([ti.startsWith(q) ? 0 : starts(ti) ? 1 : starts(fold(t.artist)) ? 2 : ti.includes(q) ? 3 : 4, t]);
  }
  hits.sort((a, b) => a[0] - b[0] || (b[1].playCount || 0) - (a[1].playCount || 0) || collator.compare(a[1].title, b[1].title));
  return {
    songs: hits.slice(0, 60).map((x) => x[1]),
    artists: [...S.artists.values()].filter((a) => fold(a.name).includes(q)).sort((a, b) => starts(fold(b.name)) - starts(fold(a.name)) || b.ids.length - a.ids.length).slice(0, 10),
    albums: [...S.albums.values()].filter((a) => has(fold(`${a.name} ${a.artist}`))).slice(0, 10),
    lists: [...S.playlists.values()].filter((p) => fold(p.name).includes(q)),
    kinds: q.length > 1 ? sortedKinds().filter((g) => g.key && fold(g.name).split(' ').some((w) => w.startsWith(q))) : [],
  };
}
const some = ({ songs, artists, albums, lists, kinds, lyr = [] }) => [songs, artists, albums, lists, kinds, lyr].some((l) => l.length);

// Si no hay nada escrito así, lo que más se le parece («vad buny» → «bad bunny»). El índice se hace la primera vez que hace falta.
const alike = memo(() => finder([...S.tracks.values()].map((t) => [t.id, [t.title, ...whoOf(t), t.album]])), 'lib');
function closest(q) {
  const near = alike()(q);
  if (!near) return null;
  const said = literal(near.said);
  const songs = near.hits.map(([id]) => S.tracks.get(id)).sort((a, b) => (b.playCount || 0) - (a.playCount || 0)).slice(0, 60);
  // Escrito como en la biblioteca, si es el nombre de alguien o de una canción.
  const name = [...S.artists.values()].find((a) => flatC(a.name) === near.said)?.name || songs.find((t) => flatC(t.title) === near.said)?.title || near.said;
  return { said: near.said, name, ...said, songs: said.songs.length ? said.songs : songs };
}

// e.q: lo escrito. e.inLyrics: coincidencias dentro de las letras (llegan un instante después). e.said: lo que se ha buscado de verdad.
function searchResults(e) {
  const qRaw = e.q || '';
  let q = fold(qRaw).trim();
  if (!S.tracks.size) return emptyLibrary();
  if (!q) return explore();
  let r = literal(q);
  const lyr = (flat(qRaw).length < 3 ? [] : e.inLyrics?.found || []).map(([id, s]) => [S.tracks.get(id), s]).filter(([t]) => t);
  const waiting = flat(qRaw).length >= 3 && e.inLyrics?.q !== qRaw;
  e.said = qRaw.trim();
  let html = '';
  if (!some(r)) {
    // Con tres palabras o más puede ser una frase de la letra: antes de corregir nada, se espera a saberlo.
    const near = lyr.length || (waiting && flat(qRaw).split(' ').length > 2) ? null : closest(q);
    if (near) {
      r = near;
      q = near.said;
      e.said = near.name;
      html = `<p class="near" data-k="s-near">No hay nada con «${esc(qRaw.trim())}». Lo más parecido: <b>${esc(near.name)}</b></p>`;
    }
  }
  const { songs, artists, albums, lists, kinds } = r;
  if (!some({ songs, artists, albums, lists, kinds, lyr })) {
    if (waiting) return '';
    return `<div class="empty">${wave({ wave: [10, 10, 10, 10, 10, 10, 10] })}<h2>Sin resultados para «${esc(qRaw.trim())}»</h2><p>Prueba con otra palabra o escribe una frase de la letra.</p></div>`;
  }
  if (kinds.length) html += `<div class="list" data-k="s-kinds">${kinds.map(kindRow).join('')}</div>`;
  if (artists.length) html += shelf('Artistas', artists.map(artistTile));
  if (albums.length) html += shelf('Álbumes', albums.map(albumTile));
  if (songs.length) html += `<section data-k="s-songs"><div class="section-head"><h2>Canciones</h2></div>${trackList(songs, 'sr', `Búsqueda «${e.said}»`, null, { find: q })}</section>`;
  if (lists.length) html += `<section data-k="s-lists"><div class="section-head"><h2>Listas</h2></div><div class="list">${lists.map(playlistRow).join('')}</div></section>`;
  if (lyr.length) {
    registerList('srl', lyr.map(([t]) => t.id), `En la letra: «${qRaw.trim()}»`, null);
    const text = (x) => (x.line ? `«${esc(x.line)}»` : `${esc(x.before)}<mark>${esc(x.match)}</mark>${esc(x.after)}`);
    html += `<section data-k="s-lyrics"><div class="section-head"><h2>En la letra</h2></div><div class="list">${lyr.map(([t, x], i) => trackRow(t, i, 'srl').replace(/<div class="t2">.*?<\/div>/, () => `<div class="snippet">${text(x)}</div>`)).join('')}</div></section>`;
  }
  return html;
}

// Una búsqueda se recuerda cuando ha servido: al abrir uno de los resultados o al darle a buscar.
function keepFind(e) {
  const q = (e?.said || '').trim().slice(0, 60);
  if (e?.v !== 'search' || !e.q || q.length < 2) return;
  setFinds([q, ...S.settings.finds.filter((x) => fold(x) !== fold(q))].slice(0, 8));
}
function setFinds(list) {
  S.settings.finds = list;
  saveSettings();
}

// Mientras escribes: las canciones salen al momento y las letras, un instante después.
let searchTimer = 0;
function paintSearch(e) {
  const box = $('#results', e.el);
  if (!box) return;
  listScope = e.lists = new Map();
  morph(box, searchResults(e));
  mountLists(box, hydrateNow);
  hydrateNow(box);
  if (pick) paintPicks();
}
async function searchLyricsText(e) {
  const q = e.q || '';
  if (flat(q).length < 3) { e.inLyrics = null; return; }
  const found = await Promise.race([findInLyrics(flat(q)).catch(() => []), sleep(9000).then(() => [])]); // si no llegan, sin ellas
  if (e.q !== q) return;
  e.inLyrics = { q, found };
  if (shown === e && !playerOpen) paintSearch(e); else e.stale = true;
}

// ─── Buscar dentro de un álbum, un artista, una lista o un tipo de música ───
// La lupa de arriba abre sus canciones con un buscador encima. Al tocar una suena desde ahí, con las demás detrás, igual que en su pantalla.

const findHere = (tracks) => (tracks.length > 2 ? [['find-in', '']] : []);
const ownText = memo((id) => { const t = S.tracks.get(id); return plainFold(`${t.title} ${artistOf(t)}`); });

VIEWS.find = (e) => ({
  title: e.list.name,
  html: `<div class="search-wrap"><i class="search-back"></i><label class="search-field">${icon('search')}
      <input id="q-in" type="search" placeholder="Buscar en ${esc(e.list.name)}" value="${esc(e.q || '')}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
      <button type="button" class="icon-btn clear" data-act="clear-search" aria-label="Borrar búsqueda"${e.q ? '' : ' hidden'}>${icon('close')}</button>
    </label></div>
    <div id="found">${foundIn(e)}</div>`,
});

function foundIn(e) {
  const { name, ref } = e.list;
  const all = e.list.ids.map((id) => S.tracks.get(id)).filter(Boolean);
  registerList('v', all.map((t) => t.id), name, ref);
  let q = fold(e.q || '').trim();
  const words = q.split(/\s+/).filter(Boolean);
  // En un álbum, el nombre del álbum lo llevan todas: ahí no cuenta.
  const has = (t) => words.every((w) => ownText(t.id).includes(w) || (ref?.type !== 'album' && fold(t.album).includes(w)));
  let hits = all.map((t, i) => [t, i]);
  let note = '';
  if (words.length) {
    const exact = hits.filter(([t]) => has(t));
    if (exact.length) hits = exact;
    else { // nada escrito así: lo que más se le parece, como en Buscar
      const like = ref?.type === 'album' && words.every((w) => fold(name).includes(w)) ? null : alike()(q);
      const ids = new Set((like?.hits || []).map(([id]) => id));
      hits = hits.filter(([t]) => ids.has(t.id));
      if (!hits.length) return `<div class="empty"><h2>No está aquí</h2><p>En ${esc(name)} no hay ninguna canción con «${esc(e.q.trim())}».</p><button class="btn" data-act="find-all" data-q="${esc(e.q.trim())}">${icon('search')}Buscar en toda tu música</button></div>`;
      q = like.said;
      note = `<p class="near" data-k="f-near">No hay nada con «${esc(e.q.trim())}». Lo más parecido:</p>`;
    }
  }
  e.hits = hits.map(([t]) => t.id);
  const row = (k) => { const [t, i] = hits[k]; return trackRow(t, i, 'v', { find: words.length ? q : '', sub: ref?.type === 'artist' ? [t.album, t.duration ? fmtTime(t.duration) : ''].filter(Boolean).join(' · ') : null }); };
  return `${note || `<p class="found-n" data-k="f-n">${words.length ? `${nf.format(hits.length)} de ${plural(all.length, 'canción', 'canciones')}` : plural(all.length, 'canción', 'canciones')}</p>`}
    ${hits.length > 30 ? longList({ count: hits.length, h: ROW, row }) : `<div class="list">${hits.map((_, k) => row(k)).join('')}</div>`}`;
}
function paintFound(e) {
  const box = $('#found', e.el);
  listScope = e.lists = new Map();
  morph(box, foundIn(e));
  mountLists(box, hydrateNow);
  hydrateNow(box);
  if (pick) paintPicks();
}

function playlistArt(p, cls) {
  const pic = S.pics[`list:${p.id}`]; // la que se le ha puesto a mano
  if (pic) return artHTML({ artId: pic.a, at: picAt(pic) }, cls);
  const arts = [];
  for (const id of p.ids) {
    const t = S.tracks.get(id);
    if (t && t.artId && !arts.includes(t.artId)) arts.push(t.artId);
    if (arts.length === 4) break;
  }
  if (arts.length === 4) return `<span class="art mosaic ${cls}" data-k="${arts.join('')}">${arts.map((a) => artHTML({ artId: a }, /cover/.test(cls) ? 'mid' : '')).join('')}</span>`;
  if (arts.length) return artHTML({ artId: arts[0] }, cls);
  return `<span class="art ph ${cls}" style="--h:${hue(p.name)}">${icon('list-plus')}</span>`;
}

function playlistRow(p) {
  return `<div class="row" data-act="open-playlist" data-id="${esc(p.id)}">${playlistArt(p, '')}<div class="meta"><div class="t1"><span>${esc(p.name)}</span></div><div class="t2">${plural(p.ids.length, 'canción', 'canciones')}</div></div>${icon('back', 'chev')}</div>`;
}

const kindArt = (g, pic = S.pics[`kind:${g.key}`]) => (pic ? artHTML({ artId: pic.a, at: picAt(pic) }) : `<span class="art kind-art" style="--c:${g.color}">${wave(g)}</span>`);
const kindRow = (g) => `<div class="row" data-act="open-kind" data-key="${g.key}">${kindArt(g)}<div class="meta"><div class="t1"><span>${esc(g.name)}</span></div><div class="t2">${plural(g.ids.length, 'canción', 'canciones')}</div></div>${icon('back', 'chev')}</div>`;
// Los álbumes de verdad. Cuando casi todo son canciones sueltas, un álbum por cada una solo estorba.
const realAlbums = memo(() => sortedAlbums().filter((a) => a.ids.length > 1));
const singles = memo(() => sortedSongs('title').filter((t) => { const a = S.albums.get(albumKeyOf(t)); return !a || a.ids.length < 2; }));

const LIB = [['kinds', 'Tipos'], ['songs', 'Canciones'], ['artists', 'Artistas'], ['albums', 'Álbumes'], ['playlists', 'Listas']];
const libSeg = (e) => (LIB.some(([k]) => k === (e.seg || S.settings.lib)) ? e.seg || S.settings.lib : 'kinds');
// Dos vistas de lo mismo: lo que tiene varias canciones y lo que solo tiene una. Lo segundo suele ser casi todo y taparía lo primero.
function halves(e, [name1, n1], [name2, n2]) {
  if (!n1 || !n2) return '';
  return segment('lib-half', [['', `${name1}<small>${nf.format(n1)}</small>`], ['1', `${name2}<small>${nf.format(n2)}</small>`]], e.alone ? '1' : '', 'halves');
}

VIEWS.library = (e) => {
  const seg = libSeg(e);
  const chips = LIB.map(([k, l]) => `<button class="chip${seg === k ? ' on' : ''}" data-act="seg" data-seg="${k}">${l}</button>`).join('');
  let body = '';
  if (!S.tracks.size && seg !== 'playlists') body = emptyLibrary();
  else if (seg === 'kinds') {
    const left = kindLeft();
    body = `${kindBoard()}<p class="note kinds-note">${left ? `${left}. ` : ''}${S.settings.kinds ? 'Onda las ordena sola. Si una canción no está donde toca, mantenla pulsada y elige «Tipo de música». Y para ponerle una foto a un tipo, mantén pulsado el tipo.' : 'Actívalo en Ajustes, «Ordenar por tipo de música».'}</p>`;
  } else if (seg === 'playlists') {
    const favs = allTracks().filter((t) => t.favorite).length;
    const lists = [...S.playlists.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    body = `<div class="list">
      <div class="row" data-act="new-playlist"><span class="art ph" style="--h:220">${icon('plus')}</span><div class="meta"><div class="t1"><span>Nueva lista</span></div></div></div>
      <div class="row" data-act="open-favorites"><span class="art fav-art">${icon('heart-fill')}</span><div class="meta"><div class="t1"><span>Favoritas</span></div><div class="t2">${plural(favs, 'canción', 'canciones')}</div></div>${icon('back', 'chev')}</div>
      ${lists.map(playlistRow).join('')}
    </div>`;
    if (!S.tracks.size) body += emptyLibrary();
  } else if (seg === 'songs') {
    const songs = sortedSongs();
    const names = betterNames().length;
    const tip = names > 4 ? `<button class="tip" data-act="open-names">${icon('edit')}<span class="grow">Arreglar títulos y artistas<small>Onda ha reconocido ${plural(names, 'canción', 'canciones')} con el nombre del vídeo o del canal.</small></span>${icon('back', 'chev')}</button>`
      : twinCount() > S.settings.twinsSeen ? `<button class="tip" data-act="open-twins">${icon('disc')}<span class="grow">${twinCount() === 1 ? 'Tienes una canción repetida' : `Tienes ${nf.format(twinCount())} canciones repetidas`}<small>Quita las copias sin perder lo que has escuchado ni tus listas.</small></span>${icon('back', 'chev')}</button>` : '';
    body = `${songIndex(songs)}${playButtons('lib')}${tip}<div class="toolbar"><span>${plural(songs.length, 'canción', 'canciones')}</span><span class="tools"><button data-act="pick-here">Elegir</button><button data-act="sort-songs">${sortName()}${icon('down')}</button></span></div>`
      + trackList(songs, 'lib', 'Canciones', { type: 'songs' }, S.settings.songSort === 'plays' ? (t) => ({ extra: TOP.n.right(t) }) : S.settings.songSort === 'heard' ? (t) => ({ extra: TOP.t.right(t) }) : {});
  } else if (seg === 'albums') {
    const albums = realAlbums();
    const one = singles();
    const alone = one.length && (e.alone || !albums.length);
    body = halves(e, ['Álbumes', albums.length], ['Canciones sueltas', one.length])
      + (!albums.length && one.length ? '<p class="note half-note">Ningún álbum tiene más de una canción. Estas son todas sueltas.</p>' : '')
      + (alone ? songIndex(one, 'title') + trackList(one, 'alone', 'Canciones sueltas', null) : tileGrid(albums, albumTile));
  } else if (seg === 'artists') {
    // Los que tienen varias canciones, del que más al que menos; los que solo tienen una, por orden alfabético.
    const all = sortedArtists();
    const many = all.filter((a) => a.ids.length > 1).sort((a, b) => b.ids.length - a.ids.length);
    const one = all.filter((a) => a.ids.length < 2);
    const alone = one.length && (e.alone || !many.length);
    const list = alone ? one : many;
    const row = (i) => {
      const a = list[i];
      return `<div class="row artist" data-act="open-artist" data-key="${esc(a.key)}">${artHTML(a, 'round', a.name)}<div class="meta"><div class="t1"><span>${esc(a.name)}</span></div><div class="t2">${alone ? esc(S.tracks.get(a.ids[0]).title) : plural(a.ids.length, 'canción', 'canciones')}</div></div>${icon('back', 'chev')}</div>`;
    };
    body = halves(e, ['Con varias canciones', many.length], ['Con una', one.length]) + (alone ? letterIndex(one, (a) => a.name) : '') + longList({ count: list.length, h: ROW_ARTIST, row });
  }
  return { title: 'Biblioteca', html: `<h1 class="large-title">Biblioteca</h1><div class="chips lib">${chips}</div><div class="lib-body" data-k="seg-${seg}">${body}</div>`, actions: ['add', 'settings'] };
};

// Biblioteca: al apartado de al lado se pasa deslizando con el dedo (startSwipes). El de ahora lo sigue y, al soltar, el otro entra pegado a él.
const libNext = (e, way) => LIB[LIB.findIndex(([k]) => k === libSeg(e)) + way]?.[0];
// El apartado de al lado, ya pintado, para que asome mientras se arrastra. Si la lista está bajada, asoma desde el principio, con su título.
function libPeek(way) {
  const { side } = hand;
  if (side[way] !== undefined) return side[way];
  const to = libNext(shown, way);
  if (!to) return (side[way] = null);
  const now = $('.lib-body', shown.el);
  const deep = $('.chips.lib', shown.el).getBoundingClientRect().top < bar.el.offsetHeight;
  const el = document.createElement('div');
  el.className = 'lib-peek';
  el.innerHTML = VIEWS.library({ ...shown, seg: to, alone: false }).html;
  if (!deep) $$('.large-title, .chips.lib', el).forEach((x) => x.remove());
  Object.assign(el.style, { top: `${deep ? window.scrollY : now.offsetTop}px`, paddingTop: deep ? 'var(--bar-h)' : '', transform: tf(way * view.clientWidth) });
  shown.el.append(el);
  mountLists(el, hydrateNow);
  hydrateNow(el);
  return (side[way] = el);
}
function turnTo(e, to, way, x, vx) {
  const old = $('.lib-body', e.el);
  const peek = hand.side[way];
  hand.side = {};
  const w = view.clientWidth;
  const at = old.getBoundingClientRect().top;
  const under = bar.el.offsetHeight;
  const deep = $('.chips.lib', e.el).getBoundingClientRect().top < under; // con los botones escondidos, el nuevo se ve desde el principio
  tick(5);
  if (peek) old.before($('.lib-body', peek)); // el que asomaba pasa a ser el bueno
  $$('.lib-peek', e.el).forEach((n) => n.remove());
  old.remove();
  setLib(e, to);
  if (deep) { window.scrollTo(0, 0); updateTopbar(); }
  showChip($(`.chip[data-seg="${to}"]`, e.el));
  const body = $('.lib-body', e.el);
  if (calm()) { fade(body, 0, 1, 140); return; }
  old.removeAttribute('data-k');
  Object.assign(old.style, { position: 'absolute', left: 0, right: 0, top: `${at - e.el.getBoundingClientRect().top}px`, transform: tf(-way * w), pointerEvents: 'none', clipPath: deep ? `inset(${under - at}px 0 0)` : '' });
  e.el.append(old);
  view.classList.add('shifting');
  const k = sample({ response: 0.38, damping: 1, velocity: clamp((-way * vx) / (w - Math.abs(x)), 0, 14) }, (p) => p);
  const play = (el, from, end) => run(el, { frames: k.frames.map((p) => ({ transform: tf(lerp(from, end, p)) })), duration: k.duration });
  const coming = deep ? [...$$('.large-title, .chips.lib', e.el), body] : [body];
  const t = { end() { if (trans !== t) return; trans = null; coming.forEach(stop); old.remove(); view.classList.remove('shifting'); } };
  trans = t;
  hold(Promise.all([play(old, x, -way * w), ...coming.map((el) => play(el, x + way * w, 0))])).then(() => t.end());
}

// La pastilla del apartado elegido va con el dedo hasta el de al lado o, si se toca otro, se desliza hasta él. Solo existe mientras se mueve.
const chipFly = { el: null, at: null };
const chipSpot = (b) => [b.offsetLeft, b.offsetWidth];
const chipLook = ([l, w]) => ({ transform: `translate3d(${l.toFixed(1)}px, 0, 0) scaleX(${(w / 80).toFixed(4)})` });
function moveChip(box, at) {
  if (!chipFly.el?.isConnected) { chipFly.el = document.createElement('i'); chipFly.el.className = 'chip-fly'; box.append(chipFly.el); box.classList.add('flying'); }
  chipFly.at = at;
  Object.assign(chipFly.el.style, chipLook(at));
}
function followChip(p) { // p: de -1 (el anterior) a 1 (el siguiente)
  const box = $('.chips.lib', shown.el);
  const on = $('.chip.on', box);
  const to = p > 0 ? on.nextElementSibling : on.previousElementSibling;
  const [a, b] = [chipSpot(on), chipSpot(to?.matches('.chip') ? to : on)];
  const k = Math.min(1, Math.abs(p));
  moveChip(box, [lerp(a[0], b[0], k), lerp(a[1], b[1], k)]);
  for (const c of $$('.chip', box)) c.classList.toggle('hot', c === (k > 0.5 ? to : on));
}
function landChip(box, from) {
  const to = chipSpot($('.chip.on', box));
  if (calm() || !from) return;
  moveChip(box, to);
  for (const c of $$('.chip', box)) c.classList.toggle('hot', c.matches('.on'));
  const { el } = chipFly;
  run(el, sample(SPRING.fly, (p) => chipLook([lerp(from[0], to[0], p), Math.max(30, lerp(from[1], to[1], p))]))).then((ok) => { if (!ok) return; el.remove(); box.classList.remove('flying'); });
}

function setLib(e, seg) {
  const from = chipFly.el?.isConnected ? chipFly.at : chipSpot($('.chip.on', e.el));
  e.seg = S.settings.lib = seg; // la próxima vez se abre por donde se dejó
  e.alone = false;
  saveSettings();
  refresh();
  landChip($('.chips.lib', e.el), from);
}

// Índice alfabético: con muchas canciones, deslizar el dedo por el borde lleva directo a la letra.
function letterIndex(list, name) {
  if (list.length < 50) return '';
  const marks = [];
  let last = '';
  list.forEach((x, i) => {
    const c = fold(name(x)).trim().charAt(0).toUpperCase();
    const l = /[A-ZÑ]/.test(c) ? c : '#';
    if (l !== last && !marks.some((m) => m[0] === l)) { marks.push([l, i]); last = l; }
  });
  if (marks.length < 4) return '';
  return `<div class="az" data-k="az" data-marks="${esc(JSON.stringify(marks))}" aria-hidden="true">${marks.map(([l]) => `<span>${l}</span>`).join('')}</div>`;
}
function songIndex(songs, sort = S.settings.songSort) {
  const field = { title: 'title', artist: 'artist', album: 'album' }[sort];
  return field ? letterIndex(songs, (t) => t[field]) : '';
}

function heroTint(artId) {
  const c = artId && artColors.get(artId);
  return c ? ` style="--tint:${c}"` : '';
}

VIEWS.album = (e) => {
  const a = S.albums.get(e.key);
  if (!a) return { title: 'Álbum', html: '<div class="empty"><h2>Este álbum ya no está en tu biblioteca</h2></div>' };
  const tracks = albumIds(a).map((id) => S.tracks.get(id));
  const numbered = tracks.every((t) => t.trackNo);
  const artistKey = artistKeyOf(S.artists.has(artistKeyOf(a.artist)) ? a.artist : splitArtists(a.artist)[0] || a.artist);
  const html = `<div class="hero"${heroTint(a.artId)}>
      ${artHTML(a, 'cover big', a.name)}
      <h1>${esc(a.name)}</h1>
      <div class="sub">${S.artists.has(artistKey) ? `<button data-act="open-artist" data-key="${esc(artistKey)}">${esc(a.artist)}</button>` : esc(a.artist || 'Varios artistas')}</div>
      <div class="meta-line">${a.year ? `Álbum de ${a.year}` : 'Álbum'}</div>
      ${playButtons('v')}
    </div>
    ${trackList(tracks, 'v', a.name, { type: 'album', key: a.key }, (t, i) => ({ number: numbered ? t.trackNo : i + 1, sub: t.artist !== a.artist ? t.artist : (t.duration ? fmtTime(t.duration) : '') }))}
    <p class="list-foot">${plural(tracks.length, 'canción', 'canciones')}, ${fmtTotal(totalDuration(a.ids))}</p>`;
  return { title: a.name, html, actions: [...findHere(tracks), ['album-menu', a.key]] };
};

VIEWS.artist = (e) => {
  const a = S.artists.get(e.key);
  if (!a) return { title: 'Artista', html: '<div class="empty"><h2>Este artista ya no está en tu biblioteca</h2></div>' };
  const tracks = a.ids.map((id) => S.tracks.get(id));
  const mine = new Set(a.ids);
  const popular = tracks.filter((t) => heardOf(t) >= 60).sort((x, y) => heardOf(y) - heardOf(x)).slice(0, 5);
  const albums = realAlbums().filter((al) => al.ids.some((id) => mine.has(id))).sort((x, y) => (y.year || 0) - (x.year || 0));
  const all = tracks.slice().sort((x, y) => collator.compare(x.album || '~', y.album || '~') || (x.trackNo || 0) - (y.trackNo || 0) || collator.compare(x.title, y.title));
  let html = `<div class="hero"${heroTint(a.artId)}>
      ${artHTML(a, 'cover round big', a.name)}
      <h1>${esc(a.name)}</h1>
      <div class="meta-line">${plural(tracks.length, 'canción', 'canciones')}${popular.length ? ` · ${fmtHeard(tracks.reduce((n, t) => n + heardOf(t), 0))} escuchadas` : ' en tu biblioteca'}</div>
      ${playButtons('v')}
    </div>`;
  registerList('v', all.map((t) => t.id), a.name, { type: 'artist', key: a.key });
  if (popular.length >= 3 && tracks.length > 6) html += `<div class="section-head"><h2>Lo que más escuchas</h2></div>${trackList(popular, 'pop', a.name, { type: 'artist', key: a.key }, (t) => ({ sub: t.duration ? fmtTime(t.duration) : '', extra: SONGS.top.right(t) }))}`;
  if (albums.length) html += shelf('Álbumes', albums.map(albumTile));
  html += `<div class="section-head"><h2>Canciones</h2></div>${trackList(all, 'v', a.name, { type: 'artist', key: a.key }, (t) => ({ sub: [realAlbums().includes(S.albums.get(albumKeyOf(t))) ? t.album : whoOf(t).length > 1 ? artistOf(t) : '', t.duration ? fmtTime(t.duration) : ''].filter(Boolean).join(' · ') }))}`;
  return { title: a.name, html, actions: [...findHere(tracks), ['artist-menu', a.key]] };
};

VIEWS.playlist = (e) => {
  const p = S.playlists.get(e.id);
  if (!p) return { title: 'Lista', html: '<div class="empty"><h2>Esta lista ya no existe</h2></div>' };
  const tracks = p.ids.map((id) => S.tracks.get(id)).filter(Boolean);
  const editing = !!e.edit;
  let rows;
  if (editing) {
    registerList('v', tracks.map((t) => t.id), p.name, { type: 'playlist', key: p.id });
    rows = `<div class="list editing" data-k="editing">${tracks.map((t, i) => trackRow(t, i, 'v', {
      lead: `<button class="icon-btn take" data-act="pl-remove" data-i="${i}" aria-label="Quitar ${esc(t.title)} de la lista"><span>${icon('minus')}</span></button>${artHTML(t)}`,
      extra: `<span class="reorder"><button class="sr" data-act="pl-move" data-d="-1" data-i="${i}" aria-label="Subir ${esc(t.title)}"${i === 0 ? ' disabled' : ''}></button><button class="sr" data-act="pl-move" data-d="1" data-i="${i}" aria-label="Bajar ${esc(t.title)}"${i === tracks.length - 1 ? ' disabled' : ''}></button><span class="grip">${icon('grip')}</span></span>`,
    })).join('')}</div>`;
  } else {
    rows = `<div class="list"><div class="row" data-act="pl-add" data-id="${esc(p.id)}"><span class="art ph" style="--h:220">${icon('plus')}</span><div class="meta"><div class="t1"><span>Añadir canciones</span></div></div></div></div>${trackList(tracks, 'v', p.name, { type: 'playlist', key: p.id })}`;
  }
  const html = `<div class="hero"${heroTint(S.pics[`list:${p.id}`]?.a)}>
      ${playlistArt(p, 'cover big')}
      <h1>${esc(p.name)}</h1>
      <div class="meta-line">${tracks.length ? `${plural(tracks.length, 'canción', 'canciones')}, ${fmtTotal(totalDuration(p.ids))}` : 'Lista vacía'}</div>
      ${editing ? `<div class="btn-row one"><button class="btn primary" data-act="pl-edit-done">${icon('check')}Listo</button></div>` : tracks.length ? playButtons('v') : ''}
    </div>
    ${rows}`;
  return { title: p.name, html, actions: editing ? [] : [...findHere(tracks), ['playlist-menu', p.id]] };
};

VIEWS.favorites = () => {
  const tracks = allTracks().filter((t) => t.favorite).sort((a, b) => (b.favAt || 0) - (a.favAt || 0));
  const html = `<div class="hero">
      <span class="art cover" style="background:linear-gradient(140deg,var(--accent),#6a3df0);display:grid;place-items:center;color:#fff">${icon('heart-fill')}</span>
      <h1>Favoritas</h1>
      <div class="meta-line">${tracks.length ? plural(tracks.length, 'canción', 'canciones') : 'Toca el corazón de una canción para guardarla aquí'}</div>
      ${tracks.length ? playButtons('v') : ''}
    </div>${trackList(tracks, 'v', 'Favoritas', { type: 'favorites' })}`;
  return { title: 'Favoritas', html, actions: findHere(tracks) };
};

// Un tipo de música: su color, su onda y sus canciones. Con muchas, se pueden ver solo las aceleradas, las de un idioma…
VIEWS.genre = (e) => {
  const g = S.genres.get(e.key);
  if (!g) return { title: genre(e.key).name, html: `<h1 class="large-title">${esc(genre(e.key).name)}</h1><p class="note">${e.key ? 'Ya no hay canciones de este tipo.' : 'Todas las canciones están ordenadas.'}</p>` };
  const has = new Set(g.ids);
  const cuts = [...VERSIONS.map(([id, name]) => [`v:${id}`, name, versionLists().get(id)]), ...Object.entries(LANGS).map(([id, name]) => [`l:${id}`, name, langLists().get(id)])]
    .map(([k, name, ids]) => [k, name, ids.filter((id) => has.has(id))]).filter(([k, , ids]) => ids.length > 2 && ids.length < g.ids.length * (k[0] === 'l' ? 0.9 : 1));
  const cut = cuts.find(([k]) => k === e.cut);
  if (!cut) e.cut = ''; // ya no quedan bastantes canciones de esa clase: se ven todas
  const ids = new Set(cut ? cut[2] : g.ids);
  const tracks = sortedSongs().filter((t) => ids.has(t.id));
  const heard = g.ids.reduce((n, id) => n + heardOf(S.tracks.get(id)), 0);
  const chips = cuts.length ? `<div class="chips">${[['', 'Todas', g.ids], ...cuts].map(([k, name, l]) => `<button class="chip${(e.cut || '') === k ? ' on' : ''}" data-act="kind-cut" data-key="${k}">${name}<small>${nf.format(l.length)}</small></button>`).join('')}</div>` : '';
  const pic = picHTML(`kind:${g.key}`, 'big');
  const html = `<div class="kind-hero${pic ? ' pic' : ''}" style="--c:${g.color}">${pic}${wave(g)}
      <h1>${esc(g.name)}</h1>
      <p>${plural(g.ids.length, 'canción', 'canciones')} · ${fmtTotal(g.secs)}${heard >= 60 ? `<br>${fmtHeard(heard)} escuchadas` : ''}</p>
    </div>
    ${songIndex(tracks)}${playButtons('v')}${g.key ? '' : `<p class="note" style="margin-bottom:12px">${kindLeft() ? `${kindLeft()}.` : 'Onda aún no sabe de qué tipo son.'} Mantén pulsada una canción y elige «Tipo de música» para ponerla en su sitio.</p>`}${chips}
    <div class="toolbar"><span>${cut ? plural(tracks.length, 'canción', 'canciones') : 'Canciones'}</span><span class="tools"><button data-act="pick-here">Elegir</button><button data-act="sort-songs">${sortName()}${icon('down')}</button></span></div>
    ${trackList(tracks, 'v', cut ? `${g.name}, ${cut[1].toLowerCase()}` : g.name, { type: 'genre', key: g.key }, S.settings.songSort === 'plays' ? (t) => ({ extra: TOP.n.right(t) }) : S.settings.songSort === 'heard' ? (t) => ({ extra: TOP.t.right(t) }) : {})}`;
  return { title: g.name, html, actions: [...findHere(tracks), ...(g.key ? [['kind-photo', g.key]] : []), ['kind-menu', g.key]] };
};

const LONG_AGO = 45 * 864e5;
const SMART = {
  added: { title: HOME.added, get: SONGS.added.get },
  top: { title: HOME.top, get: mostHeard },
  recent: { title: HOME.recent, get: playedLast },
  new: { title: 'Sin escuchar', get: () => allTracks().filter((t) => !t.lastPlayedAt).sort(byAdded) },
  old: { title: 'Hace tiempo que no suenan', get: () => allTracks().filter((t) => t.lastPlayedAt && Date.now() - t.lastPlayedAt > LONG_AGO).sort((a, b) => heardOf(b) - heardOf(a)) },
  nolyrics: { title: 'Sin letra', get: () => allTracks().filter(noLyrics).sort(byAdded) },
  check: { title: 'Letras por repasar', get: () => allTracks().filter(vzDoubt).sort((a, b) => (a.voz.ok - b.voz.ok) || (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0) || byAdded(a, b)) },
};
// También las de una versión («v:slowed») y las de un idioma («l:es»).
function smartOf(key) {
  if (SMART[key]) return SMART[key];
  const [kind, id] = String(key).split(':');
  const name = kind === 'v' ? VERSIONS.find((v) => v[0] === id)?.[1] : LANGS[id];
  return name ? { title: name, get: () => ((kind === 'v' ? versionLists() : langLists()).get(id) || []).map((x) => S.tracks.get(x)).sort(byAdded) } : SMART.added;
}

VIEWS.list = (e) => {
  const def = smartOf(e.key);
  const tracks = def.get();
  let extra = '';
  if (e.key === 'nolyrics' && tracks.length) extra = `<div class="group ly-job" style="margin-bottom:14px">${lyCells()}</div>`;
  if (e.key === 'check' && tracks.length) extra = `<p class="note" style="margin:0 16px 12px">Onda ha escuchado estas canciones y no está segura de que su letra sea la suya.</p><div class="group" style="margin-bottom:14px"><div class="cell"><span class="grow">Repaso rápido<small>Suena un trozo de cada una y dices si la letra está bien. Si no, Onda busca otra.</small></span><button class="btn small primary" data-act="rv-start">Empezar</button></div></div><div class="group ly-job" style="margin-bottom:14px">${lyCells()}</div>`;
  const empty = tracks.length ? '' : `<p class="note">${e.key === 'nolyrics' ? 'Todas tus canciones tienen letra.' : e.key === 'check' ? 'Ninguna. Las letras revisadas coinciden con lo que se canta.' : 'No hay canciones aquí todavía.'}</p>`;
  const { color, art } = listLook(SMART[e.key] || /^[vl]:/.test(e.key) ? e.key : 'added', tracks.map((t) => t.id), 'mid');
  const secs = tracks.reduce((n, t) => n + (t.duration || 0), 0);
  return {
    title: def.title,
    actions: findHere(tracks),
    html: `<div class="kind-hero" style="--c:${color}">${art}<h1>${esc(def.title)}</h1><p>${plural(tracks.length, 'canción', 'canciones')}${secs ? ` · ${fmtTotal(secs)}` : ''}</p></div>
    ${e.key === 'top' && tracks.length ? topSegment() : ''}${tracks.length ? playButtons('v') : ''}${extra}${empty}${trackList(tracks, 'v', def.title, null, (t, i) => (e.key === 'top' ? topRow(t, i, tracks) : SONGS[e.key] ? { sub: e.key === 'added' ? null : subLong(t), extra: SONGS[e.key].right(t) } : { sub: e.key === 'check' ? vzWhy(t) : null }))}`,
  };
};

// ─── Mezclas para ti ───
// Se hacen una vez al día (mixes.js) y se guardan: la de hoy es la misma todo el día, aunque se escuche o se cierre la app. Cada una lleva su
// cartel, un degradado pintado como los fondos.

const MIX_V = 1;
const MX = { v: 0, day: '', salt: 0, n: 0, list: [] }; // n: cuántas canciones había
const MIXES = { // cómo se llama cada una, qué lleva y su cartel
  hoy: ['Para hoy', 'Un poco de todo lo que te gusta y alguna que apenas has puesto.', 'orbita'],
  arriba: ['Arriba', 'Lo más movido de tu música.', 'lava'],
  calma: ['Con calma', 'Lo más tranquilo de tu música.', 'glaciar'],
  nuevas: ['Por descubrir', 'Canciones tuyas que aún no has escuchado, empezando por lo que más te va.', 'jade'],
  artista: ['', 'Sus canciones y las que más se le parecen.', 'flamenco'],
  noche: ['De madrugada', 'Lo que suena más oscuro.', 'uva', ['#a678ff', '#4a1fc4', '#ff3f86']],
  triste: ['Melancolía', 'Las que suenan más tristes.', 'medianoche'],
  vuelven: ['Cuánto tiempo', 'Las escuchabas mucho y llevan más de un mes sin sonar.', 'arena'],
};
const mixKey = (m) => `${m.id}${m.who ? `|${m.who}` : ''}`;
const mixName = (m) => (m.who ? `${m.who} y más` : MIXES[m.id][0]);
const mixIds = (m) => m.ids.filter((id) => S.tracks.has(id));
const mixDay = () => { const d = new Date(Date.now() - 4 * 36e5); return `${monthOf(d)}-${d.getDate()}`; }; // el día cambia a las cuatro de la mañana
const mixesFresh = () => MX.v === MIX_V && MX.day === mixDay() && S.tracks.size < MX.n * 1.25 + 8; // si entra mucha música nueva, se hacen otra vez
function mixesNow() {
  if (!mixesFresh()) soonMixes();
  return MX.list.filter((m) => MIXES[m.id] && mixIds(m).length > 7);
}

let mixTimer = 0;
function soonMixes(ms = 300) {
  if (mixesFresh() && MX.list.length) return;
  clearTimeout(mixTimer);
  mixTimer = setTimeout(async () => {
    const can = () => !document.hidden && !importing && !mixesFresh() && S.tracks.size >= 40 && !homeState().off.includes('mixes');
    if (can()) await warmNames();
    if (!can()) return;
    const had = MX.list.length;
    brewMixes();
    NAV.stacks.home[0].stale = true;
    // La primera vez, el apartado empuja hacia abajo lo que hay detrás: si ya se está más abajo, espera a la próxima vez que se abra Inicio.
    if (shown?.v !== 'home' || playerOpen || (!had && window.scrollY > 60)) return;
    if (sheet || Date.now() - lastTouch < 900) { homeSoon(); return; }
    render();
    const box = !had && !isBusy() && $('[data-k="h-mixes"]', shown.el);
    if (box) { if (calm()) fade(box, 0, 1, 140); else ripple($$('.sec-head, .mix, .sec-foot', box), { y: 14 }); }
  }, ms);
}
// Saber cómo se llama de verdad cada canción es lo que más tarda de las mezclas y de las repetidas: se hace por tandas, cuando no hay nada que mover.
async function warmNames() {
  const list = [...S.tracks.values()];
  while (list.length) { await new Promise((r) => { whenIdle(r); }); list.splice(0, 40).forEach(nameOf); }
}
function brewMixes() {
  const songs = allTracks().filter((t) => t.duration > 45 && t.duration < 900).map((t) => ({
    id: t.id, who: whoOf(t), name: nameOf(t), kind: kindOf(t), vers: versionsOf(t), snd: t.gen?.ear || t.snd, heard: heardOf(t), plays: t.playCount || 0, last: t.lastPlayedAt || 0, fav: !!t.favorite,
  }));
  Object.assign(MX, { v: MIX_V, day: mixDay(), n: S.tracks.size, list: makeMixes(feel(songs, EAR_KEYS), `${mixDay()}|${MX.salt}`) });
  MX.list.filter((m) => m.who).forEach((m, i) => { m.alt = i; }); // dos artistas, dos carteles distintos
  for (const m of MX.list) m.img = poster(m); // se guarda pintado: al abrir la app solo hay que enseñarlo
  DB.put('kv', { ...MX }, 'mixes').catch(() => {});
}

// El cartel. Los de un artista llevan los colores de sus portadas.
const designFor = (m) => (m.alt ? ['caramelo'] : MIXES[m.id].slice(2));
const posters = new Map();
function poster(m) {
  const [design, own] = designFor(m);
  let colors = own;
  if (m.who) {
    const mine = [...new Set(m.ids.map((id) => S.tracks.get(id)).filter((t) => t?.artId && whoOf(t).includes(m.who)).map((t) => artColors.get(t.artId)).filter((c) => c && hexToHsl(c)[1] > 22))].slice(0, 3);
    if (mine.length === 3) colors = m.alt ? [...mine, mine[0]] : ['#ffe9d6', ...mine];
  }
  const key = `${design}|${(colors || []).join()}`;
  if (!posters.has(key)) posters.set(key, paintWall(design, true, { colors, w: 42, h: 52, tall: 1.9, max: 0.46 }).toDataURL());
  return posters.get(key);
}
const mixLook = (m) => `background-image:url(${m.img || poster(m)})`;
const mixInk = (m) => { const [design, own] = designFor(m); return wallColor(design, own || wallPalette(design)); };
const listNames = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}` : l[0] || '');
const mixCard = (m) => `<div class="mix" data-k="mx-${esc(mixKey(m))}"><button class="mix-open" data-act="open-mix" data-key="${esc(mixKey(m))}" style="${mixLook(m)}"><span class="m1">${esc(mixName(m))}</span><span class="m2">${esc(listNames(m.by.filter((w) => w !== m.who)))}</span></button><button class="mix-play" data-act="play-mix" data-key="${esc(mixKey(m))}" aria-label="Reproducir «${esc(mixName(m))}»">${icon('play')}</button></div>`;
const mixOf = (key) => MX.list.find((m) => mixKey(m) === key);

VIEWS.mix = (e) => {
  const m = mixOf(e.key) || e.mix; // si mientras tanto han cambiado, se sigue viendo la que se abrió
  if (!m) return { title: 'Mezcla', html: '<div class="empty"><h2>Esta mezcla ya no está</h2><p>Las mezclas cambian cada día. En Inicio tienes las de hoy.</p></div>' };
  e.mix = m;
  const tracks = mixIds(m).map((id) => S.tracks.get(id));
  return {
    title: mixName(m),
    actions: findHere(tracks),
    html: `<div class="kind-hero mix-hero" style="--c:${mixInk(m)};${mixLook(m)}"><h1>${esc(mixName(m))}</h1><p>${MIXES[m.id][1]}</p></div>
    ${playButtons('v')}
    <div class="toolbar"><span>${plural(tracks.length, 'canción', 'canciones')} · ${fmtTotal(totalDuration(mixIds(m)))}</span><button data-act="mix-save">Guardar como lista</button></div>
    ${trackList(tracks, 'v', mixName(m), null)}<p class="list-foot">Onda hace mezclas nuevas cada día.</p>`,
  };
};

// ─── Tu resumen ───
// Lo que se ha escuchado en un mes o en un año, con el diario (log.js). La cabecera es el periodo entero hecho onda: una barra por día o por mes.

const RC = { all: null, at: 0, busy: false };
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const monthName = (key) => MONTHS[Number(key.slice(5)) - 1];
function startDiary() {
  const day = `${monthOf(new Date())}-${new Date().getDate()}`;
  if (S.settings.logFrom) { diary.now(); return; }
  diary.begin(allTracks(), heardOf).then(() => { S.settings.logFrom = day; saveSettings(); }).catch((e) => console.warn('Diario:', e));
}
async function loadRecap() {
  if (RC.busy) return;
  RC.busy = true;
  try { listenTick(); RC.all = await diary.all(); } catch (e) { console.warn('Diario:', e); RC.all ||= {}; } finally { RC.busy = false; RC.at = Date.now(); }
  if (shown?.v === 'recap' && !isBusy()) refresh(); else staleAll();
}

// Lo escuchado, por canciones, artistas y tipos: de más a menos.
function recapOf(keys) {
  const rec = sum(keys.map((k) => RC.all[k]).filter(Boolean));
  const songs = Object.entries(rec.s).map(([id, [secs, n]]) => ({ t: S.tracks.get(id), secs, n })).filter((x) => x.secs >= 1 || x.n);
  const add = (m, k, x) => { const o = m.get(k) || { secs: 0, n: 0 }; o.secs += x.secs; o.n += x.n; m.set(k, o); };
  const [who, kinds] = [new Map(), new Map()];
  for (const x of songs) if (x.t) { for (const w of whoOf(x.t)) add(who, artistKeyOf(w), x); add(kinds, kindOf(x.t), x); }
  const most = (m) => [...m].map(([k, o]) => ({ k, ...o })).sort((a, b) => b.secs - a.secs);
  return { rec, secs: total(rec), n: songs.length, songs: songs.filter((x) => x.t).sort((a, b) => b.secs - a.secs || b.n - a.n), artists: most(who).filter((x) => S.artists.has(x.k)), kinds: most(kinds) };
}
// Su color: el del tipo de música que más ha sonado este mes.
const recapColor = memo(() => {
  const k = RC.all && recapOf([Object.keys(RC.all)[0]]).kinds[0]?.k;
  if (k) return genre(k).color;
  const all = new Map();
  for (const t of S.tracks.values()) all.set(kindOf(t), (all.get(kindOf(t)) || 0) + heardOf(t));
  all.delete('');
  return genre([...all].sort((x, y) => y[1] - x[1])[0]?.[0]).color;
});
const hourText = (h) => `${h < 6 ? 'De madrugada' : h < 12 ? 'Por la mañana' : h < 13 ? 'A mediodía' : h < 21 ? 'Por la tarde' : 'Por la noche'}<small>${h === 0 ? 'hacia medianoche' : h === 1 ? 'sobre la 1' : `sobre las ${h}`}</small>`;

VIEWS.recap = (e) => {
  if (!RC.all) return { title: 'Tu resumen', html: '<h1 class="large-title">Tu resumen</h1><p class="lead">Contando lo que has escuchado…</p>' };
  const all = Object.keys(RC.all).filter((k) => total(RC.all[k]) > 30);
  if (!all.length) return { title: 'Tu resumen', html: `<h1 class="large-title">Tu resumen</h1><div class="empty">${wave({ wave: [20, 34, 26, 44, 26, 34, 20] })}<h2>Aún no hay nada que contar</h2><p>Escucha algo de música y aquí verás tus minutos, tus canciones y tus artistas de cada mes.</p></div>` };
  const year = e.per === 'y';
  const list = year ? [...new Set(all.map((k) => k.slice(0, 4)))] : all; // del más nuevo al más viejo
  const at = Math.max(0, list.indexOf(e.at));
  const now = list[at];
  const months = year ? all.filter((k) => k.startsWith(now)) : [now];
  const r = recapOf(months);
  const [y, m] = now.split('-').map(Number);
  const name = year ? now : monthName(now);
  const g = genre(r.kinds[0]?.k);
  // La onda: lo de cada día (o cada mes), comparado con el que más.
  const bars = year ? MONTHS.map((_, i) => total(RC.all[`${now}-${String(i + 1).padStart(2, '0')}`] || { d: {}, u: 0 })) : Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => r.rec.d[i + 1] || 0);
  const max = Math.max(...bars, 1);
  const label = (i) => (year ? MONTHS[i] : new Date(y, m - 1, i + 1).toLocaleDateString('es', { weekday: 'long', day: 'numeric' }));
  const pick = e.day != null && bars[e.day] ? e.day : -1;
  const best = bars.indexOf(Math.max(...bars));
  const caption = pick >= 0 ? `${label(pick)}: ${fmtHeard(bars[pick])}` : Math.max(...bars) ? `Tu mejor ${year ? 'mes' : 'día'}: ${label(best)}, con ${fmtHeard(bars[best])}` : '';
  const from = (S.settings.logFrom || '').split('-').map(Number);
  const late = !year && r.rec.u > 0 && from[0] === y && from[1] === m; // el mes en que llegó el diario: de lo de antes no se sabe el día
  const before = !year && !late && RC.all[all[all.indexOf(now) + 1]];
  const diff = before ? r.secs - total(before) : 0;
  const hour = Math.max(...r.rec.h) > 1200 ? r.rec.h.indexOf(Math.max(...r.rec.h)) : -1;
  const run = year ? 0 : streak(Object.entries(r.rec.d).filter(([, v]) => v > 60).map(([d]) => d));
  const fact = (what, val) => `<div class="cell"><span class="grow">${what}</span><span class="val strong">${val}</span></div>`;
  const topSongs = r.songs.slice(0, e.more ? 20 : 5);
  registerList('rc', r.songs.slice(0, 50).map((x) => x.t.id), `Lo mejor de ${name}`, null);
  const known = r.kinds.reduce((n, x) => n + x.secs, 0) || 1;
  const kinds = r.kinds.filter((x) => x.secs / known > 0.03).slice(0, 5);
  const rest = 1 - kinds.reduce((n, x) => n + x.secs, 0) / known;
  const parts = [...kinds.map((x) => [genre(x.k).name, genre(x.k).color, x.secs / known]), ...(rest > 0.005 ? [['Lo demás', NONE.color, rest]] : [])];
  // En tantos por ciento enteros que sumen cien: lo que se pierde al quitar decimales va a los que más cerca estaban del siguiente.
  const pct = parts.map((x) => Math.floor(x[2] * 100));
  const near = parts.map((x, i) => [x[2] * 100 - pct[i], i]).sort((a, b) => b[0] - a[0]);
  for (let i = 100 - pct.reduce((a, b) => a + b, 0); i > 0; i--) pct[near[i - 1]?.[1] ?? 0]++;
  const who = S.settings.name;
  return {
    title: who ? `El resumen de ${who}` : 'Tu resumen',
    html: `<div class="kind-hero recap" style="--c:${g.color}">
      ${who || S.pics.me?.s ? `<p class="rc-who">${faceImg('my-face')}<span>${who ? `El resumen de ${nameHTML(who, false)}` : 'Tu resumen'}</span></p>` : ''}
      <div class="rc-top"><h1>${who || S.pics.me?.s ? name[0].toUpperCase() + name.slice(1) : `Tu ${name}`}</h1>${list.length > 1 ? `<span class="rc-nav"><button class="icon-btn" data-act="recap-go" data-v="${list[at + 1] || ''}" aria-label="Anterior"${list[at + 1] ? '' : ' disabled'}>${icon('back')}</button><button class="icon-btn next" data-act="recap-go" data-v="${list[at - 1] || ''}" aria-label="Siguiente"${at ? '' : ' disabled'}>${icon('back')}</button></span>` : ''}</div>
      <p class="rc-sum">${fmtHeard(r.secs)} de música</p>
      <div class="rc-wave" data-k="rw-${now}" style="--n:${bars.length}">${bars.map((v, i) => `<button data-act="recap-day" data-i="${i}"${v ? '' : ' disabled'} class="${i === (pick >= 0 ? pick : best) && v ? 'on' : ''}" aria-label="${label(i)}: ${v ? fmtHeard(v) : 'nada'}"><i style="height:${(v ? Math.max(9, Math.sqrt(v / max) * 100) : 5).toFixed(1)}%"></i></button>`).join('')}</div>
      <p class="rc-cap">${caption}</p>
    </div>
    <div class="rc-seg">${segment('recap-per', [['m', 'Por meses'], ['y', 'Por años']], year ? 'y' : 'm')}</div>
    ${late ? `<p class="note rc-late">Onda apunta lo de cada día desde el ${from[2]} de ${name}. De antes solo sabe cuándo sonó cada canción por última vez, así que esos días se quedan cortos; los totales, no.</p>` : ''}
    <div class="group rc-facts">
      ${fact('Canciones distintas', nf.format(r.n))}${fact('Artistas', nf.format(r.artists.length))}
      ${hour >= 0 ? fact('Cuándo escuchas más', hourText(hour)) : ''}
      ${run > 1 ? fact('Días seguidos con música', nf.format(run)) : ''}
      ${Math.abs(diff) > 300 ? fact(`Comparado con ${monthName(all[all.indexOf(now) + 1])}`, `${fmtHeard(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'}`) : ''}
    </div>
    <section data-k="rc-songs"><div class="section-head"><h2>Tus canciones</h2><button data-act="recap-play">Escuchar</button></div>
      <div class="list slim">${topSongs.map((x, i) => trackRow(x.t, i, 'rc', { sub: artistOf(x.t), lead: `<span class="rank">${i + 1}</span>${artHTML(x.t)}`, extra: stat(fmtHeard(x.secs), times(x.n), true), share: x.secs / (r.songs[0].secs || 1) })).join('')}</div>
      <div class="sec-foot">${r.songs.length > 5 ? `<button data-act="recap-more">${e.more ? 'Ver menos' : 'Ver más'}</button>` : '<span></span>'}<button data-act="recap-save">Guardar como lista</button></div></section>
    ${r.artists.length ? `<section data-k="rc-who"><div class="section-head"><h2>Tus artistas</h2></div><div class="list slim">${r.artists.slice(0, 5).map((x, i) => { const w = S.artists.get(x.k); return `<div class="row artist" data-act="open-artist" data-key="${esc(x.k)}"><span class="rank">${i + 1}</span>${artHTML(w, 'round', w.name)}<div class="meta"><div class="t1"><span>${esc(w.name)}</span></div></div>${stat(fmtHeard(x.secs), times(x.n), true)}</div>`; }).join('')}</div></section>` : ''}
    <section data-k="rc-kinds"><div class="section-head"><h2>Tus tipos de música</h2></div>
      <div class="rc-mix" aria-hidden="true">${parts.map(([, c, v]) => `<i style="--c:${c};flex-grow:${v.toFixed(3)}"></i>`).join('')}</div>
      <div class="rc-key">${parts.map(([what, c], i) => `<div><i style="--c:${c}"></i><span class="grow">${esc(what)}</span><b>${pct[i] || 'menos de 1'} %</b></div>`).join('')}</div></section>
    <p class="list-foot">Se cuenta lo que suena de verdad: saltar trozos no suma. Nada de esto sale de tu móvil.</p>`,
  };
};

// ─── Canciones repetidas ───
// La misma canción guardada más de una vez (twins.js). Se propone quedarse con la mejor; lo escuchado, las favoritas y las listas de las otras
// pasan a ella.

const kbps = (t) => (t.size && t.duration ? Math.round((t.size * 8) / t.duration / 1000) : 0);
const fileKind = (t) => (/\.([a-z0-9]{3,4})$/i.exec(t.fileName || '')?.[1] || '').toUpperCase();
function betterCopy(a, b) {
  const sound = (t) => Math.min(320, kbps(t) * (/^(M4A|AAC|OPUS|OGG|WEBM|MP4)$/.test(fileKind(t)) ? 1.3 : 1)); // con los mismos bits, suenan mejor que un MP3
  const d = sound(b) - sound(a);
  return Math.abs(d) > 24 ? d : (b.lyrics === 'found') - (a.lyrics === 'found') || heardOf(b) - heardOf(a) || a.addedAt - b.addedAt;
}
const twins = memo(() => repeated([...S.tracks.values()], betterCopy), 'lib');
const twinSign = (g) => String(hash([...g.ids].sort().join()));
const twinCount = () => twins().reduce((n, g) => n + (S.settings.twinsKeep.includes(twinSign(g)) ? 0 : g.copies.size), 0);

const twinIcon = (id) => (P.cur === id && !resting() ? 'pause' : 'play');
function markTwins() { if (shown?.v === 'twins') for (const b of $$('.twin-art', shown.el)) $('use', b.lastElementChild).setAttribute('href', `#i-${twinIcon(b.dataset.id)}`); }

VIEWS.twins = (e) => {
  const list = twins();
  // De cada una, lo que se ha elegido; si no se ha tocado, lo que propone Onda. Las que se decidió dejar repetidas se quedan.
  e.picks ||= new Map();
  e.drop = new Set(list.flatMap((g) => [...(e.picks.get(twinSign(g)) || (S.settings.twinsKeep.includes(twinSign(g)) ? [] : g.copies))]));
  if (S.settings.twinsSeen !== twinCount()) { S.settings.twinsSeen = twinCount(); saveSettings(); }
  const row = (t) => {
    const out = e.drop.has(t.id);
    const facts = [fmtTime(t.duration), [fileKind(t), kbps(t) ? `${kbps(t)} kb/s` : ''].filter(Boolean).join(' '), t.playCount ? times(t.playCount) : '', t.lyrics === 'found' ? 'con letra' : ''].filter(Boolean).join(' · ');
    return `<div class="row twin${out ? ' out' : ''}" data-act="twin-flip" data-id="${t.id}" data-k="tw-${t.id}"><button class="twin-art" data-act="twin-play" data-id="${t.id}" aria-label="Escuchar ${esc(t.title)}">${artHTML(t)}<i>${icon(twinIcon(t.id))}</i></button><div class="meta"><div class="t1"><span>${esc(t.title)}</span></div><div class="t2"><span>${facts}</span></div></div><span class="fate">${out ? 'Se quita' : 'Se queda'}</span></div>`;
  };
  const card = (g) => { const ts = g.ids.map((id) => S.tracks.get(id)).filter(Boolean); return ts.length > 1 ? `<div class="twin-box" data-k="tb-${[...g.ids].sort()[0]}">${ts.map(row).join('')}</div>` : ''; };
  const [sure, maybe] = [list.filter((g) => g.copies.size), list.filter((g) => !g.copies.size)];
  const gone = [...e.drop].map((id) => S.tracks.get(id)).filter(Boolean);
  const bytes = gone.reduce((n, t) => n + (t.src === 'dir' ? 0 : t.size || 0), 0);
  const html = `<h1 class="large-title">Canciones repetidas</h1>
    ${list.length ? `<p class="lead" style="margin-bottom:14px">${sure.length ? `${plural(sure.length, 'canción está guardada', 'canciones están guardadas')} más de una vez. Onda te propone quedarte con la que mejor suena; toca una fila para cambiarlo.` : 'Ninguna es una copia segura, pero estas se llaman igual.'} Lo que has escuchado, tus favoritas y tus listas pasan a la que se queda.</p>
      <div class="btn-row one"><button class="btn primary" data-act="twins-drop"${gone.length ? '' : ' disabled'}>${gone.length ? `Quitar ${plural(gone.length, 'canción', 'canciones')}${bytes > 1e5 ? ` (${fmtBytes(bytes)})` : ''}` : 'Nada que quitar'}</button></div>
      ${sure.map(card).join('')}
      ${maybe.length ? `<div class="section-head"><h2>Pueden ser otra versión</h2></div><p class="note" style="margin:-4px 16px 12px">Se llaman igual, pero no duran lo mismo. Escúchalas antes de quitar ninguna: toca su portada.</p>${maybe.map(card).join('')}` : ''}`
    : `<div class="empty">${wave({ wave: [36, 66, 100, 74, 100, 66, 36] })}<h2>No hay ninguna repetida</h2><p>Onda compara el título, el artista, la versión y lo que dura cada canción.</p></div>`}`;
  return { title: 'Canciones repetidas', html };
};

// Quita estas canciones y pasa lo suyo a la que se queda de cada grupo: la que más se le parece en duración.
async function dropTwins(ids) {
  const to = new Map();
  for (const g of twins()) {
    const stay = g.ids.filter((id) => !ids.has(id)).map((id) => S.tracks.get(id)).filter(Boolean);
    if (!stay.length) continue; // de cada canción se queda al menos una
    for (const id of g.ids) {
      const t = ids.has(id) && S.tracks.get(id);
      if (t) to.set(id, stay.reduce((a, b) => (Math.abs(b.duration - t.duration) < Math.abs(a.duration - t.duration) ? b : a)).id);
    }
  }
  if (!to.size) return 0;
  listenTick();
  const [keeps, lists] = [new Set(), new Set()];
  let bytes = 0;
  for (const [id, k] of to) {
    const [t, keep] = [S.tracks.get(id), S.tracks.get(k)];
    keep.heard = heardOf(keep) + heardOf(t);
    keep.playCount = (keep.playCount || 0) + (t.playCount || 0);
    if (t.lastPlayedAt) keep.lastPlayedAt = Math.max(keep.lastPlayedAt || 0, t.lastPlayedAt);
    if (t.favorite && !keep.favorite) Object.assign(keep, { favorite: true, favAt: t.favAt });
    if (t.kind && !keep.kind) keep.kind = t.kind;
    if (noLyrics(keep) && t.lyrics === 'found') { const rec = await getLyricsRec(id); if (rec) await setLyricsRec(k, { ...rec }); }
    for (const p of S.playlists.values()) { const i = p.ids.indexOf(id); if (i >= 0 && !p.ids.includes(k)) { p.ids[i] = k; lists.add(p); } }
    if (t.src !== 'dir') bytes += t.size || 0;
    keeps.add(keep);
  }
  await DB.batch(['tracks', 'playlists'], (s) => { keeps.forEach((t) => s('tracks').put(t)); lists.forEach((p) => s('playlists').put(p)); });
  await diary.move(new Set(to.keys()), (id) => to.get(id)).catch((e) => console.warn('Diario:', e));
  await deleteTracks([...to.keys()]);
  return bytes;
}

// ─── Carpeta vinculada: lo que hay dentro ───

function folderStatus() {
  if (F.state === 'busy') return F.pending.size ? 'Añadiendo canciones nuevas…' : F.note ? `Revisando: ${F.note}` : 'Revisando la carpeta…';
  if (F.state === 'locked') return 'Falta permiso para mirarla';
  if (F.state === 'lost') return 'No se encuentra. Puede que la hayas movido o borrado';
  if (F.state === 'error') return 'No se ha podido revisar';
  return F.ix?.checkedAt ? `Al día. Revisada ${fmtAgo(F.ix.checkedAt)}` : 'Sin revisar todavía';
}

function folderBanner() {
  if (!S.folder) return '';
  const box = (text, act, label) => `<div class="banner" data-k="folder">${icon('folder')}<span class="grow">${text}</span><button data-act="${act}">${label}</button></div>`;
  if (F.state === 'lost') return box(`No se encuentra la carpeta «${esc(S.folder.name)}».`, 'open-folder', 'Ver');
  if (F.state === 'locked' && (F.asked || F.ix?.no >= 2)) return box(`Onda no puede mirar la carpeta «${esc(S.folder.name)}».`, 'ask-folder', 'Dar permiso');
  return '';
}

// Convierte la lista de rutas en carpetas: ruta → { dirs: nombre → canciones que contiene, files: [{ path, name, f, other, size }] }
let treeVer = -1;
let tree = null;
function folderTree() {
  if (tree && treeVer === F.ver) return tree;
  treeVer = F.ver;
  tree = new Map([['', { dirs: new Map(), files: [] }]]);
  const node = (path) => {
    let x = tree.get(path);
    if (!x) {
      x = { dirs: new Map(), files: [] };
      tree.set(path, x);
      const up = path.slice(0, path.lastIndexOf('/', path.length - 2) + 1);
      node(up).dirs.set(path.slice(up.length, -1), 0);
    }
    return x;
  };
  const add = (path, item) => {
    const i = path.lastIndexOf('/') + 1;
    node(path.slice(0, i)).files.push({ path, name: path.slice(i), ...item });
    if (item.other) return;
    for (let dir = path.slice(0, i); dir;) {
      const up = dir.slice(0, dir.lastIndexOf('/', dir.length - 2) + 1);
      const name = dir.slice(up.length, -1);
      const dirs = node(up).dirs;
      dirs.set(name, (dirs.get(name) || 0) + 1);
      dir = up;
    }
  };
  for (const [path, f] of Object.entries(F.ix?.files || {})) add(path, { f });
  for (const [path, size] of F.pending) if (!F.ix.files[path]) add(path, { size });
  for (const path of F.others) add(path, { other: true });
  for (const x of tree.values()) x.files.sort((a, b) => collator.compare(a.name, b.name));
  return tree;
}

function fileRow(x, i) {
  const t = x.f?.id && S.tracks.get(x.f.id);
  const size = x.f?.s ?? x.size;
  const bytes = size ? `, ${fmtBytes(size)}` : '';
  if (t) {
    const sub = x.f.gone ? 'Ya no está en la carpeta' : `${t.src === 'dir' ? 'Suena desde la carpeta' : 'En Onda'}${bytes}`;
    return `<div class="row track file${P.cur === t.id ? ' playing' : ''}" data-act="play" data-list="dir" data-i="${i}" data-id="${t.id}">${artHTML(t)}<div class="meta"><div class="t1">${EQ}<span>${esc(x.name)}</span></div><div class="t2 st ${x.f.gone ? 'bad' : 'ok'}">${icon(x.f.gone ? 'close' : 'check')}<span>${sub}</span></div></div><button class="icon-btn more" data-act="track-menu" data-id="${t.id}" data-list="dir" aria-label="Opciones de ${esc(t.title)}">${icon('more')}</button></div>`;
  }
  const [cls, ic, text, btn] = x.other ? ['off', 'text', 'No es una canción', '']
    : !x.f ? ['wait', 'clock', `Por añadir${bytes}`, '']
      : x.f.st === 'video' ? ['off', 'minus', `Es un vídeo${bytes}`, 'Añadir']
        : x.f.st === 'bad' ? ['bad', 'close', `No se puede leer${bytes}`, 'Reintentar']
          : ['off', 'minus', `La quitaste de Onda${bytes}`, 'Añadir'];
  return `<div class="row file ${x.other ? 'dim' : ''}" data-k="f-${esc(x.path)}"><span class="art ph" style="--h:220">${icon(x.other ? 'text' : 'note')}</span><div class="meta"><div class="t1"><span>${esc(x.name)}</span></div><div class="t2 st ${cls}">${icon(ic)}<span>${text}</span></div></div>${btn ? `<button class="btn small" data-act="folder-add" data-path="${esc(x.path)}">${btn}</button>` : ''}</div>`;
}

const FOLDER_MODES = {
  copy: ['En Onda y en la carpeta', 'Suenan siempre, aunque borres la carpeta. Ocupan el doble.'],
  dir: ['Solo en la carpeta', 'Onda las lee de ahí y no gasta espacio. La carpeta tiene que seguir en su sitio.'],
  move: ['Solo en Onda', 'Cada archivo se borra de la carpeta en cuanto Onda lo ha guardado.'],
};

VIEWS.folder = (e) => {
  if (!S.folder) {
    return { title: 'Carpeta', html: `<h1 class="large-title">Carpeta</h1><div class="empty"><h2>Ninguna carpeta vinculada</h2><p>Vincula la carpeta donde guardas tu música y Onda la revisará sola cada vez que la abras.</p><button class="btn primary" data-act="link-folder">${icon('folder')}Vincular una carpeta</button></div>` };
  }
  if (!F.ix) folderIndex().then(folderChanged);
  const path = e.path || '';
  const here = folderTree().get(path) || { dirs: new Map(), files: [] };
  const title = path ? path.slice(path.lastIndexOf('/', path.length - 2) + 1, -1) : S.folder.name;
  const dirs = [...here.dirs].sort((a, b) => collator.compare(a[0], b[0]));
  const songs = here.files.filter((x) => x.f?.id && S.tracks.has(x.f.id));
  registerList('dir', songs.map((x) => x.f.id), title, null);
  const at = new Map(songs.map((x, i) => [x, i]));
  const rows = [
    ...dirs.map(([name, n]) => () => `<div class="row" data-act="open-folder" data-path="${esc(`${path}${name}/`)}" data-k="d-${esc(name)}"><span class="art ph dir">${icon('folder')}</span><div class="meta"><div class="t1"><span>${esc(name)}</span></div><div class="t2">${n ? plural(n, 'canción', 'canciones') : 'Sin canciones'}</div></div>${icon('back', 'chev')}</div>`),
    ...here.files.map((x) => () => fileRow(x, at.get(x))),
  ];
  const list = !rows.length ? `<p class="note">${F.state === 'busy' ? 'Mirando qué hay dentro…' : F.ix?.checkedAt ? 'Aquí no hay nada todavía. Lo que guardes en esta carpeta entrará solo en Onda.' : 'Cuando se revise la carpeta verás aquí lo que hay dentro.'}</p>`
    : rows.length <= 30 ? `<div class="list">${rows.map((r) => r()).join('')}</div>` : longList({ count: rows.length, h: ROW, row: (i) => rows[i]() });
  if (path) return { title, html: `<h1 class="large-title">${esc(title)}</h1>${songs.length ? playButtons('dir') : ''}${list}` };

  // Resumen de toda la carpeta
  const all = Object.entries(F.ix?.files || {});
  const inside = all.filter(([, f]) => f.id && S.tracks.has(f.id)).length;
  const count = (fn) => all.filter(([, f]) => fn(f)).length;
  const off = count((f) => !f.st && !(f.id && S.tracks.has(f.id)));
  const bad = count((f) => f.st === 'bad');
  const facts = [
    plural(inside, 'canción en Onda', 'canciones en Onda'),
    F.pending.size ? plural(F.pending.size, 'por añadir', 'por añadir') : '',
    off ? plural(off, 'quitada', 'quitadas') : '',
    bad ? plural(bad, 'no se puede leer', 'no se pueden leer') : '',
    F.keep ? `${plural(F.keep, 'por borrar de la carpeta', 'por borrar de la carpeta')} (falta permiso)` : '',
    F.others.length ? plural(F.others.length, 'archivo que no es música', 'archivos que no son música') : '',
  ].filter(Boolean).join(', ');
  const st = F.state === 'busy' ? 'busy' : F.state === 'ok' || !F.state ? 'ok' : 'bad';
  const main = F.state === 'locked' || (F.keep && F.state !== 'busy') ? `<button class="btn primary" data-act="ask-folder">Dar permiso</button>`
    : F.state === 'lost' ? `<button class="btn primary" data-act="link-folder">Elegirla otra vez</button>`
      : `<button class="btn" data-act="sync-folder"${F.state === 'busy' ? ' disabled' : ''}>Revisar ahora</button>`;
  const access = F.state === 'locked' || F.state === 'lost' ? '' : IS_ANDROID
    ? 'Android olvida el permiso al cerrar la app: al volver a abrirla, toca «Permitir» y se revisará sola.'
    : F.ix?.always ? 'Tiene permiso permanente: se revisa sola al abrir Onda y en cuanto añades algo.'
      : 'Al volver a abrir Onda, el navegador pedirá permiso. Si aparece «Permitir en todas las visitas», elígelo y no volverá a preguntar.';
  const html = `<h1 class="large-title">${esc(title)}</h1>
    <div class="folder-box">
      <div class="folder-state ${st}" id="folder-state"><i></i><span>${folderStatus()}</span></div>
      <p>${facts}</p>
      <div class="btn-row one">${main}</div>
    </div>
    <div class="group">
      <label class="cell"><span class="grow">Revisarla sola<small>${access || 'Al abrir Onda y al volver a ella.'}</small></span><span class="switch"><input type="checkbox" switch data-setting="folderAuto"${S.settings.folderAuto ? ' checked' : ''}><span></span></span></label>
      <button class="cell action" data-act="folder-modes"><span class="grow">Dónde se guardan las canciones<small>${FOLDER_MODES[S.settings.folderMode][0]}</small></span></button>
    </div>
    <div class="section-head"><h2>Contenido</h2>${songs.length ? '<button data-act="play-all" data-list="dir">Reproducir</button>' : ''}</div>
    ${list}`;
  return { title, html, actions: [['folder-menu', '']] };
};

function folderModesSheet() {
  openSheet(`<div class="sheet-head"><div class="grow"><h3>Dónde se guardan las canciones</h3><p>De la carpeta «${esc(S.folder.name)}»</p></div></div><div class="sheet-body">
    ${Object.entries(FOLDER_MODES).map(([k, [label, sub]]) => sheetItem(S.settings.folderMode === k ? 'check' : 'folder', label, 'folder-mode', { mode: k }, '', sub)).join('')}
  </div>`);
}

VIEWS.bring = () => {
  const r = BR;
  const pick = (label, cls = 'primary') => `<button class="btn ${cls}" data-act="bring-pick">${icon('folder')}${label}</button>`;
  const loose = (label, cls = '') => `<button class="btn ${cls}" data-act="bring-files">${label}</button>`;
  let box;
  if (!r) {
    box = `<p>${IS_IOS ? `Toca el botón, entra en la carpeta <b>Onda</b>${CAN_PICK_DIR ? '' : ', selecciona todas las canciones'} y toca <b>Abrir</b>. Si hay muchas canciones, el iPhone tarda un poco en prepararlas.`
      : 'Si la vinculas, además, lo que guardes ahí entrará solo cada vez que abras Onda.'}</p>
      <div class="btn-row one">${CAN_LINK_FOLDER ? `<button class="btn primary" data-act="link-folder">${icon('folder')}Vincular la carpeta</button>` : ''}${CAN_PICK_DIR ? pick('Elegir la carpeta', CAN_LINK_FOLDER ? '' : 'primary') : loose('Elegir las canciones', 'primary')}${IS_IOS && CAN_PICK_DIR ? loose('Elegir canciones sueltas') : ''}</div>`;
  } else if (r.state === 'busy') {
    box = `<div class="folder-state busy"><i></i><span id="bring-state">${bringStatus(r)}</span></div><p>Deja Onda abierta hasta que termine.</p>`;
  } else {
    const left = r.total - r.done;
    const facts = [
      r.known && r.new ? plural(r.known, 'ya estaba', 'ya estaban') : '',
      r.bad ? `${plural(r.bad, 'no se ha podido leer', 'no se han podido leer')} (${r.broken.slice(0, 3).map(esc).join(', ')}${r.bad > 3 ? '…' : ''})` : '',
      r.odd ? plural(r.odd, 'es de un formato que Onda no puede leer', 'son de un formato que Onda no puede leer') : '',
      r.videos.length ? plural(r.videos.length, 'vídeo sin añadir', 'vídeos sin añadir') : '',
    ].filter(Boolean).join('. ');
    const all = r.new + r.known > 0;
    box = `<div class="folder-state ${all && !left ? 'ok' : 'bad'}"><i></i><span id="bring-state">${bringStatus(r)}</span></div>
      ${facts ? `<p>${facts}.</p>` : ''}
      ${left ? `<p>${r.cut ? `Se ha cortado y ${left === 1 ? 'falta una canción' : `faltan ${nf.format(left)} canciones`}.` : `${plural(left, 'canción no ha cabido', 'canciones no han cabido')}. Libera espacio y vuelve a intentarlo.`} Seguirá por donde iba.</p>` : ''}
      ${r.lists.length && !left ? `<p>${r.lists.length === 1 ? 'También puedes convertir esta carpeta en una lista' : 'También puedes convertir estas carpetas en listas'}: ${r.lists.map(([n, l]) => `${esc(n)} (${l.length})`).join(', ')}.</p>` : ''}
      ${r.made ? `<p>${plural(r.made, 'lista creada', 'listas creadas')} en tu Biblioteca.</p>` : ''}
      ${all && !left && IS_IOS ? `<p>Comprueba que suenan. Después puedes borrar ${r.root ? `la carpeta «${esc(r.root)}»` : 'los archivos'} en la app Archivos: Onda ya tiene su copia.</p>` : ''}
      <div class="btn-row one">
        ${left ? (r.root ? pick('Elegir la carpeta otra vez') : loose('Elegir las canciones otra vez', 'primary')) : ''}
        ${r.lists.length && !left ? `<button class="btn primary" data-act="bring-lists">${icon('list-plus')}${r.lists.length === 1 ? `Crear la lista «${esc(r.lists[0][0])}»` : `Crear ${r.lists.length} listas`}</button>` : ''}
        ${r.videos.length && !left ? `<button class="btn" data-act="bring-videos">${r.videos.length === 1 ? 'Añadir también el vídeo' : `Añadir también los ${r.videos.length} vídeos`}</button>` : ''}
        ${r.new ? '<button class="btn" data-act="open-list" data-key="added">Ver las canciones</button>' : ''}
        ${left ? '' : CAN_PICK_DIR ? pick('Elegir otra carpeta', all ? '' : 'primary') : loose('Elegir más canciones', all ? '' : 'primary')}
      </div>`;
  }
  const tip = (t, text) => `<div class="cell"><span class="grow">${t}<small>${text}</small></span></div>`;
  const html = `<h1 class="large-title">Traer de Lark Player</h1>
    ${IS_IOS && !IS_STANDALONE ? '<div class="banner"><span class="grow">Estás en el navegador. Abre Onda desde su icono en la pantalla de inicio: lo que añadas aquí no saldrá allí.</span></div>' : ''}
    ${IS_IOS ? `<p class="lead">En el iPhone, una app no puede leer lo que guarda otra. Por eso Lark Player saca las canciones a la app Archivos y Onda las coge de ahí.</p>
      <div class="section-head"><h2>Primero, en Lark Player</h2></div>
      <ol class="steps wide">
        <li>Mantén pulsada una canción y toca <b>Seleccionar</b>.</li>
        <li>Márcalas todas y toca <b>Compartir</b>.</li>
        <li>Elige <b>Guardar en Archivos</b>. En <b>En mi iPhone</b>, crea una carpeta que se llame <b>Onda</b> y toca <b>Guardar</b>.</li>
      </ol>
      <p class="note">Si en la app Archivos ya ves una carpeta de Lark Player, sáltate este paso y elígela abajo.</p>`
    : `<p class="lead">Lark Player reproduce los archivos que ya están en el móvil, así que basta con elegir la carpeta donde los guardas.</p>
      <div class="section-head"><h2>Primero, en Lark Player</h2></div>
      <p class="lead">Abre <b>Carpetas</b> y mira en cuál están tus canciones.</p>`}
    <div class="section-head"><h2>Después, en Onda</h2></div>
    <div class="folder-box">${box}</div>
    <div class="group-title">Conviene saber</div>
    <div class="group">
      ${tip('Si son muchas', `${IS_IOS ? 'Guárdalas por partes, siempre en la misma carpeta. ' : ''}Onda se salta las que ya tiene. Si se corta, elige la carpeta otra vez y sigue por donde iba.`)}
      ${!CAN_PICK_DIR ? '' : tip('Tus listas', IS_IOS ? 'Al compartir solo viajan las canciones. Guarda cada lista en una carpeta con su nombre, dentro de Onda, y aquí podrás crearlas de nuevo.' : 'Si tienes las canciones de cada lista en una subcarpeta, aquí podrás crearlas con su nombre.')}
      ${IS_IOS ? tip('Espacio', 'Mientras lo haces, cada canción ocupa tres veces: en Lark Player, en Archivos y en Onda. Al terminar, borra la carpeta de Archivos.') : ''}
    </div>`;
  return { title: 'Traer de Lark Player', html };
};

VIEWS.move = () => {
  const { st, step } = MV;
  const lost = step?.lost || [];
  const songs = movable().filter((t) => !lost.includes(t));
  const n = songs.length;
  const done = st ? songs.filter((t) => t.id in st.done).length : 0;
  const all = !!st?.full && done === n;
  const small = n <= MOVE_TEST;
  const count = plural(n, 'canción', 'canciones');
  const size = fmtBytes(songs.reduce((sum, t) => sum + (t.size || 0), 0));
  const enter = (plus) => (CAN_PICK_DIR ? `toca <b>${plus} › Elegir una carpeta entera</b> y elige la carpeta <b>Onda</b>`
    : `toca <b>${plus} › Elegir canciones</b>, entra en la carpeta <b>Onda</b> y selecciónalas todas`);
  const linked = st?.linked || done > MOVE_TEST; // ya se ha copiado la dirección: lo siguiente es guardar las demás
  const button = (label, main = true) => `<div class="btn-row one"><button class="btn${main ? ' primary' : ''}" data-act="move-save"${step?.files.length ? '' : ' disabled'}>${step ? label : 'Preparando las canciones…'}</button></div>`;
  const state = (text, cls = 'ok') => `<div class="folder-state ${cls}"><i></i><span>${text}</span></div>`;
  const tip = (t, text) => `<div class="cell"><span class="grow">${t}<small>${text}</small></span></div>`;
  const html = `<h1 class="large-title">Pasar a un icono nuevo</h1>
    <p class="lead">Al tocar la canción en el Centro de control, el iPhone puede abrir otra app. Se arregla añadiendo Onda otra vez a la pantalla de inicio. Cada icono guarda su propia música, así que aquí la pasas de uno a otro sin perder nada.</p>
    <div class="section-head"><h2>1. Guarda ${small ? 'tu música' : 'unas pocas para probar'}</h2></div>
    <div class="folder-box">${(small ? all : done) ? state(`${plural(done, 'canción', 'canciones')} en Archivos`) : `<p>Toca el botón y elige <b>Guardar en Archivos</b>. En <b>En mi iPhone</b>, crea una carpeta que se llame <b>Onda</b> y toca <b>Guardar</b>.</p>
      ${button(`Guardar ${plural(step?.count || Math.min(n, MOVE_TEST), 'canción', 'canciones')}`)}`}</div>
    <div class="section-head"><h2>2. Añade el icono nuevo</h2></div>
    <div class="folder-box"><p>Copia la dirección, ábrela en <b>Safari</b> y espera a que salgan los pasos. Después, en el icono nuevo, ${enter('Añadir música')}.</p>
      <div class="btn-row one"><button class="btn${done && !linked ? ' primary' : ''}" data-act="move-link">Copiar la dirección</button></div>
      <p style="margin:12px 0 0">Pon una canción y tócala en el Centro de control: tiene que abrirse Onda. Si se abre otra app, borra el icono nuevo y sigue con este.</p></div>
    ${small ? '' : `<div class="section-head"><h2>3. Si funciona, guarda las demás</h2></div>
    <div class="folder-box">${all ? `${state(`Guardadas las ${count}, tus listas y tus letras`)}<p>En el icono nuevo, ${enter('+')} otra vez. Solo entran las que faltan.</p>${lost.length ? `<p>No se ${lost.length === 1 ? 'ha' : 'han'} podido leer: ${lost.slice(0, 4).map((t) => esc(t.title)).join(', ')}${lost.length > 4 ? '…' : ''}.</p>` : ''}`
    : `<p>En la misma carpeta y por tandas, para que el iPhone no se quede sin memoria. Con la última van tus listas, favoritas y letras.</p>
      ${done > MOVE_TEST ? `<span class="meter" style="margin:0 0 14px"><i style="transform:scaleX(${clamp(done / n).toFixed(3)})"></i></span>` : ''}
      ${lost.length ? `<p>${lost.length === 1 ? 'Hay una canción que no se puede leer y se queda aquí' : `Hay ${nf.format(lost.length)} canciones que no se pueden leer y se quedan aquí`}: ${lost.slice(0, 4).map((t) => esc(t.title)).join(', ')}${lost.length > 4 ? '…' : ''}.</p>` : ''}
      ${done ? button(step?.left > 1 ? `Guardar ${step.count} más. Quedan ${step.left} tandas` : `Guardar ${step?.count ? `${plural(step.count, 'canción', 'canciones')}, ` : ''}listas y letras`, linked) : ''}`}</div>`}
    <div class="section-head"><h2>${small ? 3 : 4}. Borra el icono antiguo</h2></div>
    <p class="lead" style="margin-bottom:16px">Es este: en el nuevo no sale esta pantalla. Bórralo cuando en el nuevo estén ${n === 1 ? 'tu canción' : `las ${count}`} y tus listas. Comprueba que en el nuevo sigue todo y, solo entonces, borra la carpeta <b>Onda</b> de Archivos.</p>
    ${CAN_PICK_DIR ? '' : `<p class="lead" style="margin-bottom:16px">Para recuperar las listas y las letras, en el icono nuevo entra en <b>Ajustes › Importar una copia</b> y elige «Onda - listas y letras».</p>`}
    <div class="group-title">Conviene saber</div>
    <div class="group">
      ${tip('Espacio', `Mientras lo haces, tu música ocupa tres veces: aquí, en Archivos y en el icono nuevo. Son ${size} cada una.`)}
      ${tip('Lo que no se lleva', `${dbx ? 'Dropbox hay que conectarlo otra vez y l' : 'L'}a IA de las letras se descarga de nuevo si la usas.`)}
      ${done ? '<button class="cell action" data-act="move-reset"><span class="grow">Guardar todo desde el principio</span></button>' : ''}
    </div>`;
  return { title: 'Pasar a un icono nuevo', html };
};

// Se abre en Safari con la dirección que se copia desde la pantalla anterior. Que salga indica que Safari ya tiene la versión nueva.
VIEWS.install = () => ({
  title: 'Añadir el icono',
  html: `<h1 class="large-title">Añade Onda a la pantalla de inicio</h1>
    <ol class="steps wide">
      <li>Toca <b>Compartir</b>. Si no lo ves, está en el menú de página, junto a la dirección.</li>
      <li>Elige <b>Añadir a pantalla de inicio</b>. Si no aparece, toca <b>Editar acciones</b> al final de la lista.</li>
      <li>Deja activado <b>Abrir como app web</b> y toca <b>Añadir</b>.</li>
      <li>Abre Onda desde el icono nuevo, no desde Safari. Toca <b>Añadir música › ${CAN_PICK_DIR ? 'Elegir una carpeta entera' : 'Elegir canciones'}</b> y busca la carpeta <b>Onda</b>.</li>
    </ol>`,
});

// ─── Títulos y artistas ───
// Las canciones descargadas suelen llamarse como el vídeo y llevar de artista el nombre del canal.
const nameMem = new WeakMap(); // canción → [de qué se sacó, propuesta]
function betterOf(t) {
  if (!t.real || t.edited || t.asIs) return null;
  const from = [t.title, t.artist, ...t.real].join('|');
  let m = nameMem.get(t);
  if (!m || m[0] !== from) { m = [from, betterName(t, t.real)]; nameMem.set(t, m); }
  return m[1];
}
const betterNames = () => allTracks().filter(betterOf).sort((a, b) => collator.compare(a.title, b.title));

VIEWS.names = (e) => {
  const list = betterNames();
  const renamed = allTracks().filter((t) => t.was).length;
  e.off ||= new Set(); // las que se han desmarcado
  const n = list.filter((t) => !e.off.has(t.id)).length;
  const row = (t) => {
    const b = betterOf(t) || t;
    return `<div class="row check${e.off.has(t.id) ? '' : ' on'}" data-act="name-toggle" data-id="${t.id}">${artHTML(t)}<div class="meta"><div class="t1"><span>${esc(b.title)}</span></div><div class="t2"><span>${esc(b.artist)}. Antes: ${esc(t.title)}</span></div></div><span class="tick">${icon('check')}</span></div>`;
  };
  const html = `<h1 class="large-title">Títulos y artistas</h1>
    ${list.length ? `<p class="lead" style="margin-bottom:14px">Al encontrar las letras, Onda ha reconocido estas canciones. Desmarca las que quieras dejar como están. Los archivos no se tocan.</p>
      <div class="btn-row one"><button class="btn primary" data-act="names-fix"${n ? '' : ' disabled'}>${n === 1 ? 'Arreglar 1 canción' : `Arreglar ${nf.format(n)} canciones`}</button></div>
      ${list.length > 30 ? longList({ count: list.length, h: ROW, row: (i) => row(list[i]) }) : `<div class="list">${list.map(row).join('')}</div>`}`
    : '<p class="lead">No hay nada que arreglar: los títulos y artistas que Onda ha reconocido ya están bien.</p>'}
    ${renamed ? `<div class="group" style="margin-top:22px"><button class="cell action" data-act="names-undo"><span class="grow">Volver a los nombres de antes</span><span class="val">${nf.format(renamed)}</span></button></div>` : ''}`;
  return { title: 'Títulos y artistas', html };
};

async function undoNames(list) {
  const back = list.filter((t) => t.was && S.tracks.get(t.id) === t);
  await renameTracks(back, (t) => {
    [t.title, t.artist] = t.was;
    delete t.was;
    delete t.edited;
  });
  toast(`${plural(back.length, 'canción vuelve', 'canciones vuelven')} a llamarse como antes`);
}

async function renameTracks(list, how) {
  const now = curTrack();
  const was = list.map((t) => [t, keysOf(t)]);
  for (const t of list) how(t);
  rebuild();
  followNames(was);
  await DB.batch(['tracks'], (s) => list.forEach((t) => s('tracks').put(t)));
  soonKinds(500);
  if (now && list.includes(now)) { updatePlayerUI(); updateMini(); setMediaSession(now); }
  render();
}

const AI_NOTE = {
  small: 'Se descarga una vez y después funciona sin conexión. Puede tardar tanto como dura la canción.',
  base: 'Se descarga una vez y después funciona sin conexión. Se equivoca bastante más que la precisa.',
  cloud: 'La canción se envía a Groq, que devuelve la letra en unos segundos. Es la que menos se equivoca y no gasta batería, pero la cuenta gratuita tiene un límite por hora y por día.',
};

VIEWS.settings = () => {
  const st = S.settings;
  const tracks = allTracks();
  const size = tracks.reduce((n, t) => n + (t.src === 'dir' ? 0 : t.size || 0), 0);
  const away = tracks.filter((t) => t.src === 'dir');
  const names = betterNames().length;
  const fixed = tracks.filter((t) => t.was).length;
  const sw = (key, label, sub) => `<label class="cell"><span class="grow">${label}${sub ? `<small>${sub}</small>` : ''}</span><span class="switch"><input type="checkbox" switch data-setting="${key}"${st[key] ? ' checked' : ''}><span></span></span></label>`;
  const langs = [['auto', 'Detectar'], ['es', 'Español'], ['en', 'Inglés'], ['pt', 'Portugués'], ['fr', 'Francés'], ['it', 'Italiano'], ['de', 'Alemán'], ['ca', 'Catalán']];
  const folderCell = !CAN_LINK_FOLDER ? '' : S.folder
    ? `<button class="cell action" data-act="open-folder">${icon('folder')}<span class="grow">Carpeta «${esc(S.folder.name)}»<small>${folderStatus()}</small></span>${icon('back', 'chev')}</button>`
    : `<button class="cell action" data-act="link-folder">${icon('folder')}<span class="grow">Vincular una carpeta<small>Onda la revisa sola cada vez que la abres y añade lo nuevo.</small></span></button>`;
  const html = `<h1 class="large-title">Ajustes</h1>
    <div class="group"><button class="cell me-cell" data-act="name-open">${faceHTML()}<span class="grow">${esc(st.name || 'Tu nombre y tu foto')}<small>${st.name ? 'Tu nombre, tu foto y cómo te saluda Onda' : 'Para que Onda te salude en Inicio'}</small></span>${icon('back', 'chev')}</button></div>
    <div class="group-title">Música</div>
    <div class="group">
      <button class="cell action" data-act="pick-files">${icon('plus')}<span class="grow">Elegir canciones</span></button>
      ${CAN_PICK_DIR ? `<button class="cell action" data-act="pick-folder">${icon('folder')}<span class="grow">Elegir una carpeta entera<small>Solo se añaden las canciones nuevas.</small></span></button>` : ''}
      ${folderCell}
      ${CAN_BRING ? `<button class="cell action" data-act="bring">${icon('note')}<span class="grow">Traer tu música de Lark Player<small>${IS_IOS ? 'Toda de una vez y sin ordenador.' : 'Toda de una vez.'}</small></span>${icon('back', 'chev')}</button>` : ''}
      ${CAN_LINK_FOLDER ? '' : `<label class="cell"><span class="grow">Borrar los originales al importar<small>Con un atajo del iPhone. Solo se borran los archivos que ya están en Onda.</small></span><select data-setting="cleanup">${[['off', 'No'], ['ask', 'Preguntar'], ['auto', 'Siempre']].map(([k, l]) => `<option value="${k}"${st.cleanup === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
           <button class="cell action" data-act="cleanup-help"><span class="grow">Crear el atajo para borrar</span></button>`}
      ${sw('kinds', 'Ordenar por tipo de música', 'Por quién canta, el título y el idioma. Las dudosas se consultan en Deezer e iTunes por su título y artista y, si no están, Onda las escucha.')}
      ${names || fixed ? `<button class="cell action" data-act="open-names">${icon('edit')}<span class="grow">${names ? 'Arreglar títulos y artistas<small>Los de los vídeos y canales, por los de verdad.</small>' : 'Títulos y artistas arreglados'}</span><span class="val">${nf.format(names || fixed)}</span>${icon('back', 'chev')}</button>` : ''}
      ${tracks.length > 1 ? `<button class="cell action" data-act="open-twins">${icon('disc')}<span class="grow">Canciones repetidas<small>Las que tienes guardadas más de una vez.</small></span><span class="val">${twinCount() ? nf.format(twinCount()) : 'Ninguna'}</span>${icon('back', 'chev')}</button>` : ''}
    </div>
    <p class="note" style="margin:6px 32px 0">${IS_IOS ? 'En iPhone, las canciones y carpetas se eligen desde la app Archivos.' : IS_ANDROID ? 'Con la app instalada, también puedes compartir canciones con Onda desde otras apps. Android no deja vincular la carpeta Descargas entera: usa una subcarpeta o Música.' : CAN_LINK_FOLDER ? 'Puedes arrastrar a esta ventana archivos de audio, o una carpeta para vincularla.' : 'Puedes arrastrar a esta ventana archivos de audio o una carpeta entera.'}</p>

    <div class="group-title">Importación automática</div>
    ${dbx ? `<div class="group">
      <div class="cell">${icon('cloud')}<span class="grow">Dropbox conectado<small>Carpeta ${esc(dbx.folder || '/')}. Se revisa cada vez que abres Onda.</small></span></div>
      <button class="cell action" data-act="dbx-sync"><span class="grow">Buscar canciones nuevas ahora<small>Última vez: ${esc(fmtAgo(dbx.lastSync))}</small></span></button>
      <label class="cell"><span class="grow">Borrar de Dropbox después de importar<small>Así no se llena tu Dropbox. Si usas Onda en varios dispositivos, déjalo desactivado.</small></span><span class="switch"><input type="checkbox" switch data-dbx="deleteAfter"${dbx.deleteAfter ? ' checked' : ''}><span></span></span></label>
      <button class="cell action" data-act="dbx-help"><span class="grow">Cómo enviar canciones desde el iPhone</span></button>
      <button class="cell danger" data-act="dbx-disconnect"><span class="grow">Desconectar Dropbox</span></button>
    </div>` : `<div class="group">
      <button class="cell action" data-act="dbx-open">${icon('cloud')}<span class="grow">Conectar Dropbox<small>Lo que guardes en la carpeta Onda de tu Dropbox se añade solo al abrir la app, desde el iPhone, Android o el ordenador.</small></span></button>
    </div>`}

    <div class="group-title">Sonido</div>
    <div class="group">
      ${sw('even', 'Igualar el volumen', 'Todas las canciones suenan igual de fuerte. Los archivos no cambian.')}
      ${st.even ? `<div class="cell">${segment('level', Object.entries(LEVELS).map(([k, [, name]]) => [k, name]), st.level, 'grow')}</div>` : ''}
      ${sw('soft', 'Paso suave entre canciones', 'Sin silencios: una baja poco a poco y la siguiente sube. Los discos en su orden suenan tal cual.')}
      ${st.soft ? `<div class="cell">${segment('soft-len', Object.entries(SOFT).map(([k, x]) => [k, x[2]]), st.softLen, 'grow')}</div>` : ''}
      <div class="ly-job lv-job">${lvCell()}</div>
    </div>

    <div class="group-title">Letras</div>
    <div class="group">
      ${sw('autoLyrics', 'Buscar letras automáticamente', 'En internet y en segundo plano: las de las canciones nuevas y todas las que falten.')}
      <div class="ly-job">${lyCells()}</div>
    </div>
    <div class="group">
      <button class="cell action" data-act="subs-open"><span class="grow">Estilo de la letra<small>Estrofas, karaoke, clásica, foco y elegante.</small></span><span class="val">${styleOf(st.subs?.style).name}</span>${icon('back', 'chev')}</button>
      ${navigator.wakeLock ? sw('lyAwake', 'No apagar la pantalla con la letra', 'Mientras suena la canción y ves su letra.') : ''}
      ${sw('voice', 'Ajustar cada letra a la voz', 'Onda escucha tus canciones y pone cada palabra en su momento, aunque la letra sea de otra versión. La primera vez descarga 27 MB.')}
      <div class="ly-job vz-job">${vzCell()}</div>
    </div>
    <div class="group">
      ${sw('autoAI', 'Generar con IA si no aparecen', 'Al poner una canción que no está en internet, la IA la escucha y escribe su letra.')}
      <label class="cell"><span class="grow">Qué IA usar</span><select data-setting="aiModel">${Object.entries(AI_MODELS).map(([k, m]) => `<option value="${k}"${st.aiModel === k ? ' selected' : ''}>${m.label}${m.size ? ` (${m.size})` : ''}</option>`).join('')}</select></label>
      ${st.aiModel === 'cloud' ? '<button class="cell action" data-act="groq-key"><span class="grow">Clave de Groq</span><span class="val">Guardada</span></button>' : ''}
      <label class="cell"><span class="grow">Idioma de las canciones</span><select data-setting="aiLang">${langs.map(([k, l]) => `<option value="${k}"${st.aiLang === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    </div>
    <p class="note" style="margin:6px 32px 0">${AI_NOTE[st.aiModel]}</p>

    ${OLD_ICON() && tracks.length ? `<div class="group-title">Centro de control</div>
    <div class="group"><button class="cell action" data-act="open-move">${icon('note')}<span class="grow">Al tocar la canción se abre otra app<small>Se arregla con un icono nuevo, sin perder tu música.</small></span>${icon('back', 'chev')}</button></div>` : ''}

    <div class="group-title">Apariencia</div>
    <div class="group">
      <button class="cell action" data-act="wall-open"><span class="grow">Fondo de la app</span><span class="val">${wallName()}</span>${icon('back', 'chev')}</button>
      <div class="cell">${segment('theme', [['auto', 'Automática'], ['light', 'Clara'], ['dark', 'Oscura']], st.theme, 'grow')}</div>
    </div>

    <div class="group-title">Animaciones</div>
    <div class="group">
      ${Object.entries(MOTION).map(([k, [name, what]]) => `<button class="cell pick${motionNow() === k ? ' on' : ''}" data-act="motion" data-v="${k}" aria-pressed="${motionNow() === k}"><span class="grow">${name}<small>${what}</small></span>${icon('check')}</button>`).join('')}
    </div>
    ${motionNote() ? `<p class="note" style="margin:6px 32px 0">${motionNote()}</p>` : ''}

    <div class="group-title">Almacenamiento</div>
    <div class="group">
      <div class="cell"><span class="grow">Canciones guardadas en Onda</span><span class="val">${nf.format(tracks.length - away.length)}, ${fmtBytes(size)}</span></div>
      ${away.length ? `<div class="cell"><span class="grow">Canciones que suenan desde la carpeta<small>No gastan espacio en Onda.</small></span><span class="val">${nf.format(away.length)}, ${fmtBytes(away.reduce((n, t) => n + (t.size || 0), 0))}</span></div>` : ''}
      <div class="cell"><span class="grow">Espacio que ocupa Onda</span><span class="val" id="storage-est">${disk.used}</span></div>
      ${navigator.storage?.persisted ? `<div class="cell" id="persist-cell"><span class="grow">Protección contra borrado<small>${disk.safe === 'Activada' ? '' : disk.why}</small></span><span class="val">${disk.safe}</span></div>` : ''}
      <button class="cell action" id="ai-cell" data-act="ai-free"${disk.ai ? '' : ' hidden'}><span class="grow">Borrar la IA descargada<small>Si vuelves a generar una letra, se descargará otra vez.</small></span><span class="val">${disk.ai > 1 ? fmtBytes(disk.ai) : ''}</span></button>
    </div>

    <div class="group-title">Copia de seguridad</div>
    <div class="group">
      <button class="cell action" data-act="export"><span class="grow">Exportar listas, favoritas y letras</span></button>
      <button class="cell action" data-act="import"><span class="grow">Importar una copia</span></button>
    </div>
    <p class="note" style="margin:6px 32px 0">Lleva también tu nombre, tus fotos y tus ajustes, pero no los archivos de audio. Si reinstalas, añade las canciones y después importa la copia.</p>

    <div class="group" style="margin-top:28px">
      <button class="cell danger" data-act="wipe"><span class="grow">Borrar toda la música</span></button>
    </div>
    <p class="note" style="margin:16px 32px 8px">Onda 3.3. Tus canciones se guardan solo en este dispositivo${st.aiModel === 'cloud' ? ' y, para generar una letra, se envían a Groq' : ' y no se suben a ningún sitio'}. Las letras se buscan por el título y el artista en LRCLIB y lyrics.ovh, y el tipo de música, en Deezer y iTunes.</p>`;
  return { title: 'Ajustes', html };
};

// De un mes a otro, o a los años: lo nuevo entra desde el lado por el que se va. Las barras de la onda crecen desde el centro.
function recapTurn(way) {
  refresh();
  window.scrollTo(0, 0);
  if (calm()) { fade(shown.el, 0.3, 1, 140); return; }
  ripple($$('.rc-top h1, .rc-sum, .rc-cap, .rc-facts, .row, .rc-mix, .rc-key', shown.el), { x: way * 22, y: way ? 0 : 12 });
  growWave(shown.el);
}
function growWave(root) {
  if (calm()) return;
  $$('.rc-wave i', root).forEach((b, i, all) => spring(b, { o: [0.2, 1], s: [0.4, 1] }, SPRING.fly, { delay: (i / all.length) * 160 }));
}

// Una sola vez, al crear la pantalla.
const MOUNT = {
  find(e) {
    const input = $('#q-in', e.el);
    input.addEventListener('input', () => {
      e.q = input.value;
      $('.search-field .clear', e.el).hidden = !input.value;
      paintFound(e);
      if (window.scrollY > 0) window.scrollTo(0, 0);
    });
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') input.blur(); });
  },
  search(e) {
    const input = $('#q', e.el);
    input.addEventListener('input', () => {
      e.q = input.value;
      $('.search-field .clear', e.el).hidden = !input.value;
      paintSearch(e);
      if (window.scrollY > bar.at + 1) window.scrollTo(0, bar.at + 1); // los resultados nuevos, desde el principio y con el buscador donde está
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => searchLyricsText(e), 90);
    });
    input.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter') return;
      input.blur();
      if ($('#results .row, #results .tile', e.el)) keepFind(e);
    });
    $('#results', e.el).addEventListener('click', (ev) => { if (e.q && ev.target.closest('.row, .tile') && !ev.target.closest('.more')) keepFind(e); }, true);
  },
};

const disk = {
  used: '…', safe: '…', ai: 0,
  // En el iPhone lo decide el sistema: el botón no siempre sirve, y no por eso se pierden las canciones.
  why: IS_IOS && IS_STANDALONE ? 'La concede iOS. Sin ella, podría borrar canciones si el iPhone se queda sin espacio.' : 'Evita que el navegador borre tus canciones para ganar espacio.',
};

// Lo que ocupa la IA de las letras: el modelo y el motor que lo ejecuta se descargan la primera vez y se quedan guardados.
async function aiFiles() {
  if (!self.caches || !(await caches.has('transformers-cache'))) return { keys: [], bytes: 0 };
  const cache = await caches.open('transformers-cache');
  const keys = (await cache.keys()).filter((r) => /\/onnx-community\/whisper-|\/ort-wasm/.test(r.url));
  let bytes = 0;
  for (const r of keys) bytes += Number((await cache.match(r))?.headers.get('content-length')) || 0;
  return { cache, keys, bytes };
}

// Cada vez que se pinta.
const AFTER = {
  recap(e) {
    if (!e.grown && RC.all) { e.grown = true; growWave(e.el); }
    if (!RC.all || Date.now() - RC.at > 20000) loadRecap().catch((err) => console.warn('Resumen:', err));
  },
  // Si desde que se preparó la tanda han cambiado las canciones o las listas, se prepara otra vez.
  move() {
    const { step } = MV;
    if (step && (step.ver !== S.ver || Date.now() - step.made > 3000)) prepareMove().catch((e) => console.warn(e));
  },
  search(e) {
    if (e.q && e.inLyrics?.q !== e.q) searchLyricsText(e);
    else if (S.tracks.size && !document.hidden) whenIdle(() => { if (shown === e && NAV.tab === 'search') lyricIndex().catch(() => {}); });
  },
  async settings(e) {
    // Se guarda lo último que se supo para no volver a enseñar «…» cada vez que se pinta la pantalla.
    const put = (sel, key, html) => {
      disk[key] = html;
      const el = $(sel, e.el);
      if (el && el.innerHTML !== html) el.innerHTML = html;
    };
    const [est, ok] = await Promise.all([navigator.storage?.estimate?.().catch(() => null), navigator.storage?.persisted?.().catch(() => false)]);
    const ai = await aiFiles().catch(() => null);
    // Safari no cuenta los archivos de audio en lo que dice que ocupa la app: como mínimo es lo que suman.
    const songs = allTracks().reduce((n, t) => n + (t.src === 'dir' ? 0 : t.size || 0), 0);
    const used = Math.max(est?.usage || 0, songs + (ai?.bytes || 0));
    put('#storage-est', 'used', est ? `${fmtBytes(used)}${est.quota > used ? ` de ${fmtBytes(est.quota)}` : ''}` : fmtBytes(used));
    if (navigator.storage?.persisted) put('#persist-cell .val', 'safe', ok ? 'Activada' : '<button class="btn small" data-act="persist">Activar</button>');
    disk.ai = ai?.keys.length ? ai.bytes || 1 : 0;
    const cell = $('#ai-cell', e.el);
    if (cell) { cell.hidden = !disk.ai; $('.val', cell).textContent = disk.ai > 1 ? fmtBytes(disk.ai) : ''; }
  },
};

// ═════════════════════════ Mini reproductor y reproductor ═════════════════════════

let playerOpen = false;
let playerMoving = false;
let lyricsMode = false;
let viewDirty = false;

const pl = $('#player');
const mini = $('#mini');
const miniIn = $('.mini-in');
const miniFill = $('.mini-progress span');

// Cambia un texto con un pequeño desplazamiento en el sentido del salto (dir: 1 siguiente, -1 anterior, 0 sin animar).
function setText(el, text, dir = 0) {
  if (el.textContent === text) return;
  el.textContent = text;
  if (dir) spring(el, { x: [dir * 14, 0], o: [0, 1] }, SPRING.page);
}

function updateMini(dir = 0) {
  const t = curTrack();
  const was = !mini.hidden;
  mini.hidden = !t;
  document.body.classList.toggle('has-mini', !!t);
  if (!t) { mini.dataset.id = ''; return; }
  const change = mini.dataset.id !== t.id;
  mini.dataset.id = t.id;
  const live = was && change && dir && !playerOpen && !document.hidden && !calm();
  const art = $('.mini-art');
  if (art.dataset.art !== (t.artId || t.id)) {
    art.dataset.art = t.artId || t.id;
    art.innerHTML = artHTML(t);
    hydrateNow(art);
  }
  $('.mini-title').textContent = t.title;
  $('.mini-artist').textContent = artistOf(t);
  if (live) spring(miniIn, { x: [dir * 22, 0], o: [0, 1] }, SPRING.page);
  else if (!was && !document.hidden && dir) { if (calm()) fade(mini, 0, 1, 140); else spring(mini, { y: [70, 0], o: [0, 1] }, SPRING.sheet); }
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

function updateFav(pop = false) {
  const t = curTrack();
  for (const b of $$('.p-fav')) {
    b.classList.toggle('on', !!t?.favorite);
    b.querySelector('use').setAttribute('href', t?.favorite ? '#i-heart-fill' : '#i-heart');
    b.setAttribute('aria-label', t?.favorite ? 'Quitar de Favoritas' : 'Añadir a Favoritas');
    if (pop && playerOpen && !calm()) spring(b.querySelector('svg'), { s: [0.8, 1] }, SPRING.press);
  }
}

function updatePlayerUI(dir = 0) {
  const t = curTrack();
  if (!t) return;
  const change = pl.dataset.id !== t.id;
  pl.dataset.id = t.id;
  const live = change && playerOpen && !document.hidden && !calm() ? dir : 0;
  setTitle(t.title, live);
  setText($('.p-artist'), artistOf(t), live);
  setText($('.p-compact-title'), t.title, live);
  setText($('.p-compact-artist'), artistOf(t), live);
  paintContext();
  setCover(t, live);
  const small = $('.p-compact-art');
  if (small.dataset.art !== (t.artId || t.id)) {
    small.dataset.art = t.artId || t.id;
    small.innerHTML = artHTML(t);
    hydrateNow(small);
    if (live && lyricsMode) spring(small, { s: [0.94, 1], o: [0.3, 1] }, SPRING.snap);
  }
  if (playerOpen) setBackdrop(t); else whenIdle(() => { if (P.cur === t.id) setBackdrop(t); });
  updateFav();
  updateControls();
  updateProgress();
}

// ─── Título: si no cabe, se desliza ───

function setTitle(text, dir) {
  const box = $('.p-title');
  if (box.dataset.t !== text) {
    box.dataset.t = text;
    box.classList.remove('long');
    box.innerHTML = `<span class="mq"><span>${esc(text)}</span></span>`;
    if (dir) spring(box, { x: [dir * 14, 0], o: [0, 1] }, SPRING.page);
  }
  if (playerOpen) whenFree(marquee);
}
function marquee() {
  const box = $('.p-title');
  const el = box.firstElementChild;
  if (!el || el.children.length > 1 || calm() || !playerOpen || lyricsMode) return;
  const w = el.firstElementChild.offsetWidth;
  if (!w || w <= box.clientWidth + 2) return;
  const gap = 44;
  const copy = el.firstElementChild.cloneNode(true);
  copy.setAttribute('aria-hidden', 'true');
  copy.style.marginLeft = `${gap}px`;
  el.append(copy);
  box.classList.add('long');
  const travel = ((w + gap) / 34) * 1000;
  const wait = 2600;
  const total = travel + wait;
  el.animate([
    { transform: tf(0), offset: 0 },
    { transform: tf(0), offset: wait / total },
    { transform: tf(-(w + gap)), offset: 1 },
  ], { duration: total, iterations: Infinity });
}

// ─── Carátula grande ───

const warmed = new Map(); // carátulas grandes ya descodificadas
function warmCover(a) {
  const src = a.url('full');
  if (warmed.has(src)) return;
  const im = new Image();
  im.src = src;
  im.decode?.().catch(() => {});
  warmed.set(src, im);
  if (warmed.size > 2) warmed.delete(warmed.keys().next().value);
}

function coverCard(t) {
  const el = document.createElement('div');
  el.className = 'card';
  el.dataset.id = t.id;
  el.dataset.art = t.artId || '';
  el.innerHTML = artHTML(t, 'big');
  hydrateNow(el);
  return el;
}

// Con el móvil en horizontal, las portadas que se cruzan no pasan por encima de los botones (.sliding).
let slideTimer = 0;
function sliding(ms = 900) {
  clearTimeout(slideTimer);
  $('.p-stage').classList.add('sliding');
  if (ms) slideTimer = setTimeout(() => $('.p-stage').classList.remove('sliding'), ms);
}

function setCover(t, dir) {
  const box = $('.p-slide');
  const cur = box.lastElementChild;
  if (cur && cur.dataset.id === t.id && cur.dataset.art === (t.artId || '')) return;
  if (cur && t.artId && cur.dataset.art === t.artId) {
    cur.dataset.id = t.id; // mismo álbum: la portada se queda y solo da un toque
    if (dir && !lyricsMode) spring(cur, { x: [dir * 16, 0] }, SPRING.snap);
    return;
  }
  for (const c of [...box.children]) if (c !== cur || !dir || lyricsMode) { stop(c); c.remove(); }
  const el = coverCard(t);
  box.append(el);
  if (!cur || !dir || lyricsMode) return;
  sliding();
  const w = box.clientWidth + 48;
  cur.style.transform = tf(-dir * w, 0, 0.92);
  spring(el, { x: [dir * w, 0], s: [0.92, 1] }, SPRING.page);
  spring(cur, { x: [0, -dir * w], s: [1, 0.92] }, SPRING.page).then(() => cur.remove());
}

// En pausa la carátula se encoge un poco.
let artPaused = true;
function setPausedArt(paused) {
  if (artPaused === paused) return;
  artPaused = paused;
  pl.classList.toggle('paused', paused);
  if (playerOpen && !calm()) spring($('.p-art-in'), { s: paused ? [1, 0.86] : [0.86, 1] }, SPRING.player);
}

// ─── Fondo: la carátula muy desenfocada, moviéndose despacio ───
// Se calcula una vez en un lienzo diminuto y lo amplía la GPU, así que apenas cuesta nada.

const BG = 40;
const backdrops = new Map();
function blurPass(src, dst, w, h, r) {
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += src[(y * w + clamp(i, 0, w - 1)) * 4 + c];
      for (let x = 0; x < w; x++) {
        dst[(x * h + y) * 4 + c] = sum / n; // se gira para que la siguiente pasada vaya en vertical
        sum += src[(y * w + Math.min(w - 1, x + r + 1)) * 4 + c] - src[(y * w + Math.max(0, x - r)) * 4 + c];
      }
    }
  }
}
async function makeBackdrop(id) {
  if (backdrops.has(id)) return backdrops.get(id);
  const a = await loadArt(id);
  if (!a) return null;
  const bmp = await createImageBitmap(a.blob('thumb'));
  const c = document.createElement('canvas');
  c.width = c.height = BG;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, BG, BG);
  bmp.close?.();
  const img = ctx.getImageData(0, 0, BG, BG);
  let src = Float32Array.from(img.data);
  let dst = new Float32Array(src.length);
  for (let i = 0; i < 4; i++) { blurPass(src, dst, BG, BG, 4); [src, dst] = [dst, src]; }
  // Más color y nunca demasiado claro: el texto blanco tiene que leerse siempre.
  let lum = 0;
  for (let i = 0; i < src.length; i += 4) lum += (src[i] * 0.3 + src[i + 1] * 0.59 + src[i + 2] * 0.11);
  lum /= src.length / 4;
  const k = Math.min(1, 74 / Math.max(1, lum));
  const d = img.data;
  for (let i = 0; i < src.length; i += 4) {
    const g = src[i] * 0.3 + src[i + 1] * 0.59 + src[i + 2] * 0.11;
    for (let j = 0; j < 3; j++) d[i + j] = clamp((g + (src[i + j] - g) * 1.45) * k, 0, 132);
    d[i + 3] = 255;
  }
  backdrops.set(id, img);
  if (backdrops.size > 24) backdrops.delete(backdrops.keys().next().value);
  return img;
}

// La segunda mancha de color se desvanece hacia los bordes para que no se note dónde acaba.
function softEdge(img) {
  const out = new ImageData(new Uint8ClampedArray(img.data), BG, BG);
  const c = (BG - 1) / 2;
  for (let y = 0; y < BG; y++) {
    for (let x = 0; x < BG; x++) {
      const k = clamp(1 - Math.hypot(x - c, y - c) / c);
      out.data[(y * BG + x) * 4 + 3] = 255 * k * k * (3 - 2 * k);
    }
  }
  return out;
}

let bgKey = '';
async function setBackdrop(t) {
  const key = playerWalled() ? `wall|${wallKind()}|${wall.key}` : isLite() ? '' : t.artId || '';
  if (key === bgKey) return;
  bgKey = key;
  const box = $('.p-bg');
  const old = [...box.querySelectorAll('.bg-slot')];
  let slot = null;
  if (playerWalled()) { slot = playerWall(); box.append(slot); } else if (key) {
    const img = await makeBackdrop(key).catch(() => null);
    if (bgKey !== key) return;
    if (img) {
      slot = document.createElement('div');
      slot.className = 'bg-slot';
      for (const cls of ['b1', 'b2']) {
        const c = document.createElement('canvas');
        c.width = c.height = BG;
        c.className = cls;
        c.getContext('2d').putImageData(cls === 'b1' ? img : softEdge(img), 0, 0);
        slot.append(c);
      }
      box.append(slot);
    }
  }
  const drop = () => old.forEach((o) => { stop(o); o.remove(); });
  if (slot && playerOpen && !document.hidden && !calm()) fade(slot, 0, 1, 700).then(drop); else drop();
}

// ─── Progreso ───

let seeking = false;
let dropSeek = () => {}; // suelta la barra: se estaba arrastrando y ha cambiado la canción
const [skBox, skFill, skKnob] = ['.sk', '.sk-fill', '.sk-knob'].map((s) => $(s));
const seekInput = $('#seek');
const tCur = $('#t-cur');
const tLeft = $('#t-left');
let paintedSecond = '';

function updateProgress() {
  const d = curDuration();
  const c = Math.min(curTime(), d || Infinity);
  const p = d ? c / d : 0;
  miniFill.style.transform = `scaleX(${p.toFixed(4)})`;
  if (!seeking && (playerOpen || playerMoving)) paintSeek(p, d);
}
function paintSeek(p, d) {
  skFill.style.transform = `translate3d(${(p * 100 - 100).toFixed(3)}%, 0, 0)`;
  skKnob.style.transform = `translate3d(${(p * 100).toFixed(3)}%, 0, 0)`;
  const c = p * d;
  const key = `${Math.floor(c)}|${Math.floor(d - c)}`;
  if (key === paintedSecond) return;
  paintedSecond = key;
  tCur.textContent = fmtTime(c);
  tLeft.textContent = `-${fmtTime(Math.max(0, d - c))}`;
  seekInput.value = String(Math.round(p * 1000));
  seekInput.setAttribute('aria-valuetext', `${fmtTime(c)} de ${fmtTime(d)}`);
}

// Se puede arrastrar desde cualquier punto de la barra (no hace falta acertar en la bolita) o tocar para saltar.
(() => {
  let id = null;
  let x0 = 0;
  let p0 = 0;
  let p = 0;
  let w = 1;
  let left = 0;
  let moved = false;
  const show = () => paintSeek(p, curDuration());
  dropSeek = () => { id = null; seeking = false; };
  skBox.addEventListener('pointerdown', (ev) => {
    if (id !== null || !curDuration() || (ev.pointerType === 'mouse' && ev.button)) return;
    id = ev.pointerId;
    skBox.setPointerCapture(id);
    const r = skBox.getBoundingClientRect();
    w = r.width;
    left = r.left;
    x0 = ev.clientX;
    moved = ev.pointerType === 'mouse';
    p0 = p = moved ? clamp((x0 - left) / w) : clamp(curTime() / curDuration());
    seeking = true;
    show();
  });
  skBox.addEventListener('pointermove', (ev) => {
    if (ev.pointerId !== id) return;
    const dx = ev.clientX - x0;
    if (!moved && Math.abs(dx) < 4) return;
    moved = true;
    p = clamp(p0 + dx / w);
    show();
  });
  const end = (ev, ok) => {
    if (ev.pointerId !== id) return;
    id = null;
    if (ok && !moved) p = clamp((x0 - left) / w);
    seeking = false;
    if (ok) {
      seekTo(p * curDuration());
      if (lyricsMode) { lyUser = 0; syncLyrics(true); }
    }
    updateProgress();
  };
  skBox.addEventListener('pointerup', (ev) => end(ev, true));
  skBox.addEventListener('pointercancel', (ev) => end(ev, false));
  // Teclado y lectores de pantalla.
  seekInput.addEventListener('input', () => { seekTo((Number(seekInput.value) / 1000) * curDuration()); if (lyricsMode) syncLyrics(true); });
})();

// ─── Abrir, cerrar y arrastrar ───
// El mini reproductor crece hasta llenar la pantalla y vuelve a encogerse hasta su sitio. Todo depende de un solo número, p: 0 es la barra de
// abajo y 1, la pantalla completa. Con el dedo se mueve p directamente; al soltar, un muelle la lleva al final con la velocidad que llevaba.
// La portada sale de su hueco en la barra y aterriza en él, y lo demás se funde por el camino.

const PM = { p: 0, geo: null, run: null };
const pShade = $('#p-shade');
const pBlur = $('#p-blur');
const pWin = $('.p-win');
const pPane = $('.p-pane');

const LOOK = {
  player: (p, g) => { const q = 1 - clamp(p); return { transform: tf(g.x * q, g.y * q, lerp(1, g.s, q)), opacity: clamp(p * 7) }; },
  win: (p, g) => ({ transform: tf(0, -g.cut * (1 - clamp(p))) }),
  pane: (p, g) => ({ transform: tf(0, g.cut * (1 - clamp(p))) }),
  art: (p, g) => ({ transform: tf(g.ax * (1 - p), g.ay * (1 - p), lerp(g.k, 1, p)) }),
  ui: (p) => ({ opacity: clamp((p - 0.4) / 0.5) }),
  bg: (p) => ({ opacity: clamp(p * 3) }),
  shade: (p) => ({ opacity: clamp(p) }),
  // Lo de detrás, desenfocado: llega hasta un poco más abajo del borde de arriba. Al final ya no se nota y se aparta, que es lo que más gasta.
  blur: (p, g) => (p < 0.06 ? { transform: tf(0, -2 * g.h), opacity: 0 } : { transform: tf(0, g.y * (1 - clamp(p)) + 64 - g.h), opacity: clamp((p - 0.06) / 0.94) }),
};

// x, y, s y cut: cómo hay que mover, encoger y recortar la pantalla para que sea la barra. ax, ay y k: lo mismo con la portada, contado ya
// dentro de la pantalla encogida.
function measurePlayer() {
  const art = lyricsMode ? $('.p-compact-art') : $('.p-art');
  const [w, h] = [pl.offsetWidth, pl.offsetHeight];
  if (mini.hidden) return { art, h, x: 0, y: h, s: 1, cut: 0, ax: 0, ay: 0, k: 1 };
  const a = art.getBoundingClientRect();
  const m = mini.getBoundingClientRect();
  const ma = $('.mini-art').getBoundingClientRect();
  const x = m.left + (m.width - w) / 2;
  const s = m.width / w;
  const inner = artPaused && !lyricsMode ? 0.86 : 1; // en pausa, la carátula se ve más pequeña que su hueco
  const k = ma.width / s / ((a.width || 1) * inner);
  const off = (a.width * k * (1 - inner)) / 2;
  return { art, h, x, y: m.top, s, cut: h - m.height / s, ax: w / 2 + (ma.left - x - w / 2) / s - off - a.left, ay: (ma.top - m.top) / s - off - a.top, k };
}

function playerParts() {
  const ui = lyricsMode
    ? ['.p-grab', '.p-head', '.p-compact-text', '.p-compact .p-fav', '.p-lyrics', '.p-seek', '.p-controls', '.p-foot']
    : ['.p-grab', '.p-head', '.p-info', '.p-seek', '.p-controls', '.p-foot'];
  return [[pl, 'player'], [pWin, 'win'], [pPane, 'pane'], [PM.geo.art, 'art'], [$('.p-bg'), 'bg'], [pShade, 'shade'], ...(isFlow() ? [[pBlur, 'blur']] : []), ...ui.map((s) => [$(s, pl), 'ui'])];
}
const paintPlayer = (p) => { PM.p = p; for (const [el, k] of playerParts()) Object.assign(el.style, LOOK[k](p, PM.geo)); };
const clearPaint = (parts) => { for (const [el] of parts) { el.style.transform = ''; el.style.opacity = ''; } };

const playerRun = () => { const n = springNow(PM.run.x, playhead(pl) ?? PM.run.ms); const far = PM.run.to - PM.run.from; return { p: PM.run.from + far * n.p, v: far * n.v }; };
const playerNow = () => (PM.run ? playerRun().p : PM.p);

// Con el reproductor delante, lo de detrás no se dibuja: así no gasta.
function setFull(on) {
  if (document.body.classList.contains('player-full') === on) return;
  document.body.classList.toggle('player-full', on);
  renewMoving();
}

// Deja el reproductor quieto donde esté (para cogerlo con el dedo a mitad de una animación).
function grabPlayer() {
  if (!PM.geo) PM.geo = measurePlayer();
  const p = clamp(playerNow());
  PM.run = null;
  playerMoving = true;
  for (const [el] of playerParts()) stop(el);
  pl.classList.add('vis', 'moving');
  setFull(false);
  pShade.hidden = false;
  pBlur.hidden = !isFlow();
  paintPlayer(p);
  return p;
}

// velocity: del dedo, en píxeles por segundo (positiva hacia abajo). Sin ella, sigue con la que llevara.
async function movePlayer(to, velocity = null) {
  const going = PM.run ? playerRun().v : 0;
  const from = grabPlayer();
  const g = PM.geo;
  const dist = to - from;
  const parts = playerParts();
  const s = sample({ ...SPRING.player, velocity: dist ? (velocity == null ? going : -velocity / g.y) / dist : 0 }, (x) => lerp(from, to, x));
  const job = { from, to, x: s.x, ms: s.duration };
  PM.run = job;
  PM.p = to;
  const all = parts.map(([el, k]) => {
    Object.assign(el.style, LOOK[k](to, g));
    return run(el, { frames: s.frames.map((p) => LOOK[k](p, g)), duration: s.duration });
  });
  await hold(Promise.all(all));
  if (PM.run !== job) return; // se ha vuelto a coger antes de llegar
  PM.run = null;
  playerRest(to);
}

// El reproductor ha llegado a su sitio.
function playerRest(to) {
  if (PM.geo) clearPaint(playerParts());
  PM.geo = null;
  PM.p = to;
  playerMoving = false;
  pl.classList.remove('moving');
  pl.classList.toggle('vis', to === 1);
  pShade.hidden = pBlur.hidden = true;
  setFull(to === 1);
  if (to === 1) marquee();
  else if (viewDirty) whenFree(render);
}

function openPlayer({ velocity = null } = {}) {
  if (!P.cur || playerOpen) return;
  playerOpen = true;
  pl.inert = false;
  pl.setAttribute('aria-hidden', 'false');
  pl.classList.add('open', 'vis');
  document.body.classList.add('lock');
  updateThemeColor();
  syncHistory();
  setBackdrop(curTrack());
  updateProgress();
  if (lyricsMode) renderLyrics();
  watchReading();
  if (document.hidden) playerRest(1);
  else if (calm()) { fade(pl, 0, 1, 160); playerRest(1); }
  else movePlayer(1, velocity);
}

function dismissPlayer({ velocity = null, native = false } = {}) {
  if (!playerOpen) return;
  playerOpen = false;
  pl.classList.remove('open');
  pl.inert = true;
  pl.setAttribute('aria-hidden', 'true');
  if (!sheet) document.body.classList.remove('lock');
  stopLyrics();
  watchReading();
  updateThemeColor();
  if (native || document.hidden) {
    if (PM.geo) for (const [el] of playerParts()) stop(el);
    PM.run = null;
    playerRest(0);
  } else if (calm()) {
    setFull(false);
    pl.style.opacity = 0;
    fade(pl, 1, 0, 140).then(() => { if (!playerOpen) playerRest(0); pl.style.opacity = ''; });
  } else movePlayer(0, velocity);
  if (RV.on) whenFree(leaveReview);
}
function closePlayer(opts) {
  dismissPlayer(opts);
  syncHistory();
  return Promise.resolve();
}

// Gestos del reproductor: hacia abajo se cierra; hacia los lados, sobre la carátula, cambia de canción.
(() => {
  let mode = '';
  let base = 1;
  const inLyrics = (ev) => ev.target.closest('.p-lyrics:not(.is-empty)');
  drag(pl, {
    axis: 'xy',
    can: (ev) => playerOpen && !sheet && !ev.target.closest('.sk'),
    early: ({ dx, dy, ev }) => { const l = inLyrics(ev); return !!l && dy > Math.abs(dx) && l.scrollTop <= 0; },
    start({ dy, axis, ev }) {
      const l = inLyrics(ev);
      if (axis === 'y') {
        if (dy < 0 || (l && l.scrollTop > 0) || calm()) return false;
        mode = 'close';
        base = grabPlayer();
        return true;
      }
      if (lyricsMode || !ev.target.closest('.p-stage')) return false;
      mode = 'swipe';
      swipe.start($('.p-slide'));
      return true;
    },
    move({ dx, dy }) {
      if (mode === 'close') paintPlayer(clamp(base - dy / PM.geo.y)); else swipe.move(dx);
    },
    end({ dx, dy, vx, vy, cancelled }) {
      if (mode === 'swipe') { swipe.end(dx, vx, cancelled); return; }
      if (!cancelled && vy > -250 && (dy > 130 || vy > 520)) closePlayer({ velocity: vy });
      else movePlayer(1, vy);
    },
  });
})();

// Pasar de canción arrastrando la carátula: la siguiente asoma por el lado.
const swipe = {
  start(box) {
    this.box = box;
    this.w = box.clientWidth + 48;
    this.cur = box.lastElementChild;
    for (const c of [...box.children]) { stop(c); if (c !== this.cur) c.remove(); }
    this.side = {};
    sliding(0);
  },
  neighbour(dir) {
    if (this.side[dir] !== undefined) return this.side[dir];
    const t = S.tracks.get(dir > 0 ? peekSkip() : peekPrev());
    const el = t && t.id !== P.cur ? coverCard(t) : null;
    if (el) this.box.prepend(el);
    this.side[dir] = el;
    return el;
  },
  move(dx) {
    const dir = dx < 0 ? 1 : -1;
    const el = this.neighbour(dir);
    this.x = el ? dx : rubber(dx, 110);
    this.cur.style.transform = tf(this.x);
    if (el) el.style.transform = tf(this.x + dir * this.w);
    const other = this.side[-dir];
    if (other) other.style.transform = tf(-dir * this.w);
  },
  end(dx, vx, cancelled) {
    sliding();
    const dir = dx < 0 ? 1 : -1;
    const { cur, w, box, x = 0 } = this;
    const el = this.side[dir];
    const other = this.side[-dir];
    other?.remove();
    const go = !cancelled && el && Math.sign(vx || dx) === Math.sign(dx) && (Math.abs(dx) > w * 0.32 || Math.abs(vx) > 380);
    const to = go ? -dir * w : 0;
    const opts = { ...SPRING.page, response: 0.34, velocity: to - x ? vx / (to - x) : 0 };
    cur.style.transform = go ? tf(to) : '';
    const a = spring(cur, { x: [x, to] }, opts);
    if (el) {
      el.style.transform = go ? '' : tf(dir * w);
      const b = spring(el, { x: [x + dir * w, go ? 0 : dir * w] }, opts);
      if (go) a.then(() => cur.remove()); else b.then(() => el.remove());
    }
    this.x = 0;
    if (!go) return;
    box.append(el); // ya es la carátula actual
    tick(8);
    unlockAudio();
    if (dir > 0) next(); else prev({ skip: true });
  },
};

// Gestos del mini reproductor: hacia arriba se abre; hacia los lados cambia de canción.
(() => {
  let mode = '';
  drag(mini, {
    axis: 'xy',
    can: () => !!P.cur && !playerOpen,
    start({ dx, dy, axis }) {
      if (axis === 'y') {
        if (dy > 0 || calm()) return false;
        mode = 'open';
        setBackdrop(curTrack());
        grabPlayer();
        updateProgress();
        return true;
      }
      mode = 'swipe';
      stop(miniIn);
      return Math.abs(dx) > 0;
    },
    move({ dx, dy }) {
      if (mode === 'open') { paintPlayer(clamp(-dy / PM.geo.y)); return; }
      const has = dx < 0 ? peekSkip() : peekPrev();
      const x = has ? dx : rubber(dx, 60);
      miniIn.style.transform = tf(x);
      miniIn.style.opacity = clamp(1 - Math.abs(x) / 260);
    },
    end({ dx, dy, vx, vy, cancelled }) {
      if (mode === 'open') {
        if (!cancelled && (vy < -420 || (-dy > PM.geo.y * 0.3 && vy < 250))) openPlayer({ velocity: vy });
        else movePlayer(0, vy);
        return;
      }
      const dir = dx < 0 ? 1 : -1;
      const has = dir > 0 ? peekSkip() : peekPrev();
      const go = !cancelled && has && Math.sign(vx || dx) === Math.sign(dx) && (Math.abs(dx) > 90 || Math.abs(vx) > 380);
      const x = has ? dx : rubber(dx, 60);
      miniIn.style.transform = '';
      miniIn.style.opacity = '';
      if (!go) { spring(miniIn, { x: [x, 0], o: [clamp(1 - Math.abs(x) / 260), 1] }, { ...SPRING.snap, velocity: x ? -vx / x : 0 }); return; }
      tick(8);
      unlockAudio();
      if (dir > 0) next(); else prev({ skip: true });
    },
  });
})();

// ─── Letra en el reproductor ───

const lyBox = $('.p-lyrics');
const subs = new Subs(lyBox);
let lyOffset = 0;
let lyUser = 0;        // última vez que el usuario deslizó la letra
let lyTimer = 0;
let lyBack = 0;
let lyRenderToken = 0;
const lyNow = () => curTime() + lyOffset + (S.settings.subs?.shift || 0);

// El estilo de la letra. Para cuadrarla a mano hace falta ver las líneas.
const subsNow = () => tidy(S.settings.subs);
const subsFor = () => (lySync ? { ...subsNow(), style: 'clasica' } : subsNow());
// El color de la portada, aclarado para que se lea sobre fondo oscuro u oscurecido para el blanco.
function coverTint(back) {
  if (!currentColor) return '';
  const [h, k] = hexToHsl(currentColor);
  if (back === 'white') return onWhite(h, k);
  return k < 14 ? '#ffffff' : `hsl(${h} ${Math.max(58, Math.min(92, k + 14))}% 76%)`;
}
// El fondo de la letra, que en blanco cambia también el color de todo lo del reproductor.
function setBack(back) {
  if (back) pl.dataset.back = back; else delete pl.dataset.back;
  updateThemeColor();
}

// Mientras suena la canción y se ve su letra, la pantalla no se apaga. Si nadie la toca en media hora, ya no: igual está olvidada.
const READ_MAX = 30 * 60000;
let lastHand = Date.now(); // última vez que se ha tocado
let readTimer = 0;
function watchReading(ms = audio.paused ? 5000 : 300) {
  clearTimeout(readTimer);
  readTimer = setTimeout(() => {
    const left = lastHand + READ_MAX - Date.now();
    const on = S.settings.lyAwake && playerOpen && lyricsMode && !audio.paused && !document.hidden && !lyBox.classList.contains('is-empty') && left > 0;
    stayAwake(on, 'read');
    if (on) watchReading(left + 1000);
  }, ms);
}
function handOn() {
  lastHand = Date.now();
  if (playerOpen && lyricsMode && !awakeFor.has('read')) watchReading();
}

function setLyricsMode(on, animate = false) {
  if (on === lyricsMode) return;
  const move = animate && playerOpen && !playerMoving && !calm() && !document.hidden;
  const big = $('.p-art');
  const small = $('.p-compact-art');
  const card = $('.p-slide').lastElementChild;
  const from = move ? (on ? card || big : small).getBoundingClientRect() : null;
  lyricsMode = on;
  $('.p-inner').classList.toggle('lyrics-mode', on);
  lyBox.hidden = !on;
  $('.p-compact').hidden = !on;
  $('.p-lyrics-btn').classList.toggle('on', on);
  $('.p-lyrics-btn').setAttribute('aria-pressed', on);
  if (S.settings.lyOpen !== on) { S.settings.lyOpen = on; saveSettings(); }
  paintContext();
  watchReading();
  if (on) { if (playerOpen) renderLyrics(); } else { setBack(''); stopLyrics(); setFullLyrics(false); if (playerOpen) whenFree(marquee); }
  $('.p-fly')?.remove();
  if (!from) return;
  if (on) {
    // La que encoge es una copia de la portada grande: si se estirase la pequeña, Safari la enseñaría borrosa.
    const to = small.getBoundingClientRect();
    const k = to.width / from.width;
    const fly = document.createElement('div');
    fly.className = 'p-fly';
    fly.innerHTML = card ? card.innerHTML : '';
    Object.assign(fly.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`, transform: tf(to.left - from.left, to.top - from.top, k) });
    pl.append(fly);
    spring(fly, { x: [0, to.left - from.left], y: [0, to.top - from.top], s: [1, k] }, SPRING.page).then(() => fly.remove());
    fade(small, 0, 1, 130, 300);
    spring($('.p-compact-text'), { x: [-10, 0], o: [0, 1] }, SPRING.page, { delay: 60 });
    spring(lyBox, { y: [28, 0], o: [0, 1] }, SPRING.page, { delay: 40 });
  } else {
    flip(big, from, SPRING.fly);
    spring($('.p-info'), { y: [12, 0], o: [0, 1] }, SPRING.page, { delay: 60 });
  }
}

function jobHTML(job) {
  if (job.kind === 'search') return '<div class="ly-empty"><div class="progress-ring"></div><p>Buscando la letra…</p></div>';
  if (job.phase === 'queue') return `<div class="ly-empty"><div class="progress-ring"></div><p>${job.n ? `En cola: la IA tiene antes ${plural(job.n, 'canción', 'canciones')}` : 'Es la siguiente en la cola de la IA'}</p></div>`;
  let text = 'Preparando…';
  let pct = null;
  if (job.phase === 'decode') text = 'Preparando el audio…';
  else if (job.phase === 'load') text = 'Cargando la IA…';
  else if (job.phase === 'download') {
    pct = job.progress || 0;
    text = `Descargando la IA (solo la primera vez)${job.total ? `: ${fmtBytes(job.loaded || 0)} de ${fmtBytes(job.total)}` : '…'}`;
  } else if (job.phase === 'upload') {
    pct = job.progress || 0;
    text = 'Enviando la canción a Groq…';
  } else if (job.phase === 'cloud') text = 'Groq está escuchando la canción…';
  else if (job.phase === 'transcribe') {
    pct = job.progress || 0;
    text = `Escuchando la canción: ${Math.round(pct)} %`;
  }
  const heard = job.segments?.length ? job.segments[job.segments.length - 1].text : '';
  return `<div class="ly-empty">${pct == null ? '<div class="progress-ring"></div>' : `<div class="bar"><span style="transform:scaleX(${(pct / 100).toFixed(3)})"></span></div>`}
    <p>${esc(text)}</p>${heard ? `<p class="ly-heard">${esc(heard)}</p>` : ''}<button class="btn small" data-act="ly-cancel">Cancelar</button></div>`;
}

function noLyricsHTML(t) {
  const looked = !lyDue(t); // ya se ha buscado con el buscador de ahora
  return `<div class="ly-empty">
    <h3>Sin letra</h3>
    <p>${t.lyMute ? 'La IA no distingue la voz en esta canción.' : looked ? 'No aparece en internet. Puedes buscarla con otro nombre o generarla con IA.' : 'Búscala en internet o genérala con IA.'}</p>
    <button class="btn${looked ? '' : ' primary'}" data-act="${looked ? 'ly-search' : 'ly-fetch'}">${icon('search')}${looked ? 'Buscar con otro nombre' : 'Buscar la letra'}</button>
    <button class="btn${looked ? ' primary' : ''}" data-act="ly-ai">${icon('sparkle')}Generar con IA</button>
    <button class="btn" data-act="ly-edit">${icon('edit')}Escribir la letra</button>
  </div>`;
}

function sourceText(rec) {
  const name = rec.ref?.trackName ? `: «${rec.ref.trackName}»${rec.ref.artistName ? `, de ${rec.ref.artistName}` : ''}` : '';
  if (rec.source === 'lrclib') return `Letra de LRCLIB${name}`;
  if (rec.source === 'ovh') return `Letra de lyrics.ovh${name}`;
  if (rec.source === 'embedded') return 'Letra incluida en el archivo';
  if (rec.source === 'manual') return 'Letra añadida por ti';
  if (rec.source === 'ai') return rec.model === 'cloud' ? 'Transcrita por Groq con Whisper' : `Transcrita con Whisper en este dispositivo${rec.v ? '' : ' (IA antigua)'}`;
  return '';
}

// Segundos de más o de menos que dura la versión de la que es la letra.
const gapOf = (rec, t) => rec.loose ?? (rec.source === 'lrclib' && rec.ref?.duration && t?.duration ? Math.round(rec.ref.duration - t.duration) : 0);

// Aviso de encima de la letra: qué puede fallar y cómo arreglarlo con un toque.
function lyricNote(rec, t) {
  const note = (ic, text, act, label) => `<div class="ly-tag">${icon(ic)}<span>${text}</span>${act ? `<button data-act="${act}">${label}</button>` : ''}</div>`;
  if (rec.source === 'ai') {
    if (!rec.v) return note('sparkle', 'Hecha con la IA antigua, que fallaba mucho', 'ly-ai', 'Rehacer');
    return note('sparkle', rec.weak ? 'La IA no la ha oído bien: puede fallar bastante' : 'Generada con IA, puede tener errores');
  }
  if (rec.ok && (rec.lrc || rec.words)) return ''; // alguien ha dicho que está bien
  if (rec.words && !rec.odd) return rec.fit?.[0] < SURE && t.voz?.v === SYNC_V ? note('voice', 'La voz se entiende poco: puede fallar', 'ly-search', 'Buscar otra') : ''; // comprobada escuchando la canción
  if (rec.odd) return note('search', 'No coincide con lo que se canta', 'ly-search', 'Buscar otra');
  const gap = rec.lrc && !rec.tuned && !rec.offset ? gapOf(rec, t) : 0;
  const plain = rec.plain && !rec.lrc;
  if (vzDue(t) && S.settings.voice && !VZ.off) return ''; // se está ajustando o le toca pronto
  if (rec.guess) return note('search', 'Puede no ser la de esta canción', 'ly-search', 'Buscar otra');
  if (Math.abs(gap) > 3) return note('clock', `Es de una versión ${Math.abs(gap)} s más ${gap > 0 ? 'larga' : 'corta'}. ¿No va a la vez?`, 'ly-sync', 'Cuadrar');
  if (plain) return t.voz || t.duration > SYNC_MAX ? note('text', 'Sin sincronizar', 'ly-ai', 'Sincronizar con IA') : note('text', 'Sin sincronizar', 'ly-fit', 'Ajustar a la voz');
  return '';
}

// Al cambiar de canción, la letra de la anterior se quita en el mismo momento. Antes seguía ahí hasta tener la nueva y, si no llegaba, se quedaba
// puesta, avanzando con la música de otra.
function blankLyrics(id) {
  if (lyBox.dataset.id === id) return;
  stopLyrics();
  syncOff();
  subs.clear();
  clearTimeout(lyBack);
  lyUser = 0;
  lyOffset = 0;
  lyBox.classList.remove('free', 'is-empty');
  delete lyBox.dataset.lost;
  lyBox.dataset.id = id;
  lyBox.replaceChildren(); // sin nada dentro, vuelve arriba ella sola
}

let lyHungAt = -1e9; // cuándo dejó de llegar una letra por última vez
async function renderLyrics() {
  const id = P.cur;
  if (!id || !lyricsMode) return;
  const token = ++lyRenderToken;
  const mine = () => token === lyRenderToken && P.cur === id;
  blankLyrics(id);
  const t = S.tracks.get(id);
  const tried = RV.on && RV.tried?.id === id ? RV.tried : null; // en el repaso, otra letra que se está probando
  if (RV.end || (tried && !tried.rec)) { stopLyrics(); subs.clear(); noteLyrics(reviewNote(tried)); return; }
  const queued = AIQ.list.findIndex((x) => x.id === id);
  const job = jobs.get(id) || (queued >= 0 && noLyrics(t) ? { kind: 'ai', phase: 'queue', n: queued } : null);
  const o = subsFor();
  let rec = null;
  if (!job) {
    // Suele tardar milésimas. Si no, se dice; y si no llega, se busca otra manera de verla.
    const late = lyricsMem.has(id) ? [] : [
      setTimeout(() => { if (mine() && !lyBox.firstChild) noteLyrics('<div class="ly-empty"><div class="progress-ring"></div><p>Abriendo la letra…</p></div>'); }, 400),
      setTimeout(() => lostLyrics(t, mine), Date.now() - lyHungAt < 60000 ? 900 : 4000),
    ];
    try { rec = tried?.rec || await getLyricsRec(id); } catch (e) {
      console.warn('Letra:', e);
      if (mine()) lostLyrics(t, mine);
      return;
    } finally { late.forEach(clearTimeout); }
    if (rec) await Promise.race([faceReady(o), sleep(500)]);
    if (!mine()) return;
  }
  try { drawLyrics(t, rec, { job, o, trial: !!tried }); } catch (e) { // una letra mal guardada no puede dejar la pantalla a medias
    console.warn('Letra:', e);
    stopLyrics();
    subs.clear();
    lyBox.replaceChildren();
    noteLyrics(noLyricsHTML(t));
  }
}

// Un aviso en lugar de la letra. Si ya había otro de la misma canción, solo cambia lo que cambie.
function noteLyrics(html) {
  if (lyBox.classList.contains('is-empty') && lyBox.firstChild) morph(lyBox, html); else { lyBox.innerHTML = html; lyBox.classList.add('is-empty'); }
}

// La base de datos no da la letra (ver db.js). Mientras tanto se busca en internet, solo para verla; si la guardada llega después, se pone esa.
async function lostLyrics(t, mine) {
  if (!mine() || lyBox.dataset.lost || (lyBox.firstChild && !lyBox.classList.contains('is-empty'))) return;
  if (noLyrics(t)) { drawLyrics(t, null); return; } // no tenía: no hay nada que esperar
  lyHungAt = Date.now();
  lyBox.dataset.lost = 1;
  const rec = t.lyrics === 'instrumental' ? { instrumental: true } : await findLyrics(t, { rank: 2, skip: t.lyNo }).catch(() => null);
  if (!mine() || !lyBox.dataset.lost) return;
  if (rec) { drawLyrics(t, rec, { lent: true }); return; }
  noteLyrics(`<div class="ly-empty"><h3>La letra no llega</h3><p>Está guardada, pero ahora mismo no se puede leer. Se arregla volviendo a abrir Onda.</p><button class="btn primary" data-act="restart">Reiniciar Onda</button></div>`);
}

// lent: la letra es de internet porque la guardada no se puede leer. trial: es otra que se está probando en el repaso.
function drawLyrics(t, rec, { job = null, o = subsFor(), lent = false, trial = false } = {}) {
  const fresh = !lyBox.firstChild; // acaba de cambiar la canción
  const parsed = !job && rec && !rec.instrumental ? parseLRC(rec.lrc || rec.plain) : null;
  const read = parsed && lyBox.classList.contains('free') ? lyBox.scrollTop : null; // la está leyendo: que no se le mueva
  stopLyrics();
  subs.clear();
  if (read == null) { lyUser = 0; lyBox.classList.remove('free'); }
  if (lent) lyBox.dataset.lost = 1; else delete lyBox.dataset.lost;
  setBack(o.back);
  if (!parsed) {
    noteLyrics(job ? jobHTML(job) : rec?.instrumental ? '<div class="ly-empty"><h3>Instrumental</h3><p>Esta canción no tiene letra.</p></div>' : noLyricsHTML(t));
    watchReading();
    return;
  }
  lyBox.classList.remove('is-empty');
  watchReading();
  const head = lent ? '<div class="ly-tag"><span>De internet: la tuya no se puede leer ahora</span><button data-act="restart">Reiniciar</button></div>' : trial || RV.on ? '' : lyricNote(rec, t);
  const foot = `<div class="ly-source">${esc(sourceText(rec))}${rec.words ? `. Ajustada a la voz${rec.mix ? ', con partes de otras versiones de la canción' : ''}` : ''}${rec.offset ? `. Ajuste: ${rec.offset > 0 ? '+' : ''}${nf1.format(rec.offset)} s` : ''}</div>`;
  const lines = linesOf(rec, curDuration());
  if (lines) {
    lyOffset = rec.offset || 0;
    subs.show(lines, o, { head, foot, tint: coverTint(o.back) });
    syncLyrics(true, true);
    if (read != null) lyBox.scrollTop = read;
    lyricsTick();
  } else {
    dress(lyBox, { ...o, style: 'clasica' }, coverTint(o.back));
    lyBox.innerHTML = `${head}<p class="ly-plain${o.style === 'estrofas' ? ' small' : ''}">${esc(parsed.plain)}</p>${foot}`;
    lyBox.scrollTop = read ?? 0;
  }
  if (fresh && playerOpen && !playerMoving && !calm() && !document.hidden) fade(lyBox, 0, 1, 240);
}

// ═════════════════════════ Repaso rápido de letras ═════════════════════════
// Las letras de las que Onda no está segura (vzDoubt), una detrás de otra: suena la canción desde donde se canta y se dice si es la suya. Si no lo es,
// se prueban otras parecidas. Se hace en el propio reproductor: donde van los botones sale la pregunta. Lo que suena aquí no cuenta como escuchado y,
// al cerrar, vuelve lo que hubiera puesto.

async function startReview() {
  const ids = smartOf('check').get().sort((a, b) => (a.voz.skip || 0) - (b.voz.skip || 0)).map((t) => t.id); // las que se saltaron otro día, al final
  if (!ids.length || RV.on) return;
  unlockAudio();
  saveQueue();
  if (VZ.now) aligner.stop(); // que no estorbe a lo que haya que escuchar ahora
  Object.assign(RV, { on: true, end: false, ids, done: new Map(), tried: null, back: { queue: P.cur ? queueNow() : null, lyrics: lyricsMode, counted } });
  Object.assign(P, { ctx: ids.slice(), orig: ids.slice(), upNext: [], idx: 0, fromQueue: false, ctxName: '', ctxRef: null, shuffle: false, repeat: 'off' });
  $('.p-inner').classList.add('review');
  setFullLyrics(false);
  setLyricsMode(true);
  await reviewGo(0);
  openPlayer();
}

async function reviewGo(i, dir = 1) {
  const turn = ++RV.turn;
  while (RV.ids[i] && !S.tracks.has(RV.ids[i])) i += dir;
  if (i < 0) return;
  if (i >= RV.ids.length) { endReview(); return; }
  const at = await songPart(RV.ids[i]);
  if (turn !== RV.turn || !RV.on) return;
  Object.assign(RV, { i, at, tried: null, end: false });
  P.idx = i;
  loadAndPlay(RV.ids[i], { at, dir });
  paintReview();
}
// Desde dónde se oye bien si la letra es la suya: el primer sitio con tres líneas seguidas. Sin tiempos no se sabe: a un tercio de la canción.
async function songPart(id) {
  const long = S.tracks.get(id)?.duration || 0;
  const rec = await lyricsSoon(id, 1500).catch(() => null);
  const sung = ((rec && !rec.instrumental && linesOf(rec, long)) || []).filter((l) => l.text && (!long || l.t < long - 10));
  const first = sung.find((l, k) => sung[k + 2]?.t - l.t < 15) || sung[0];
  return first ? Math.max(0, first.t - 1) : long * 0.33;
}

const reviewed = () => S.tracks.get(RV.ids[RV.i]);
function reviewDone(said) {
  RV.done.set(RV.ids[RV.i], said);
  tick(10);
  reviewGo(RV.i + 1);
}
function skipReview() {
  const t = reviewed();
  if (RV.end || !t) return;
  if (t.voz && !RV.done.has(t.id)) { t.voz.skip = Date.now(); saveSoon(t); }
  reviewGo(RV.i + 1);
}
// La letra que se ve es la buena.
function reviewYes() {
  const t = reviewed();
  const { rec } = RV.tried || {};
  if (RV.end || !t) return;
  const save = async () => {
    if (!rec) { await trustLyrics(t.id); return; }
    const old = await getLyricsRec(t.id).catch(() => null);
    if (old?.ref?.id && old.ref.id !== rec.ref?.id) t.lyNo = [...new Set([...(t.lyNo || []), old.ref.id])];
    knowReal(t, rec);
    await setLyricsRec(t.id, { ...rec, v: SEARCH_V, picked: true, ok: true });
  };
  save().catch(failed);
  reviewDone(rec ? 'new' : 'yes');
}
function reviewNone() {
  const t = reviewed();
  if (RV.end || !t) return;
  setLyricsRec(t.id, { instrumental: true, source: 'manual' }).catch(failed);
  reviewDone('none');
}
// Otra letra: la siguiente de las parecidas. La primera vez hay que buscarlas.
async function reviewOther() {
  const t = reviewed();
  if (RV.end || !t) return;
  let x = RV.tried;
  if (x) {
    if (x.busy || !x.rec) return;
    x.k++;
    x.rec = x.list[x.k];
    showTried();
    return;
  }
  if (navigator.onLine === false) { toast('Sin conexión: ahora no se pueden buscar otras letras'); return; }
  x = RV.tried = { id: t.id, busy: true, list: [], k: 0, rec: null };
  showTried();
  const list = await likeLyrics(t).catch((e) => { console.warn('Letra:', e); return null; });
  if (RV.tried !== x) return; // ya se está con otra
  if (!list) { RV.tried = null; toast('No se ha podido buscar. Inténtalo otra vez'); showTried(); return; }
  Object.assign(x, { busy: false, list, rec: list[0] || null });
  showTried();
}
function showTried() {
  lyBox.dataset.id = ''; // que se dibuje de nuevo, desde arriba
  renderLyrics();
  paintReview();
}

// Letras de canciones que se llaman parecido, primero las que mejor encajan con lo que se canta (si Onda ya ha escuchado la canción).
async function likeLyrics(t) {
  const now = await getLyricsRec(t.id).catch(() => null);
  const skip = [...(t.lyNo || []), now?.ref?.id].filter(Boolean);
  const list = await otherLyrics(t, { skip, have: now ? [plainOf(now)] : [], max: 8, loose: true, rank: 2 });
  const kept = list.length > 1 ? await DB.get('kv', earKey(t.id)).catch(() => null) : null;
  if (!kept || kept.ver !== EAR_V || Math.abs(kept.len - earLen(t)) > 1) return list;
  const sure = new Map();
  const listen = async () => { for (const rec of list) { const q = queryOf(rec, t.duration); if (q) { const r = await aligner.again(t.id, [q], kept); sure.set(rec, r.rows?.length ? r.sure : -9); } } };
  await Promise.race([listen().catch(() => {}), sleep(2500)]);
  return list.slice().sort((a, b) => (sure.get(b) ?? -5) - (sure.get(a) ?? -5));
}

// Lo que sale en el sitio de la letra mientras se busca, si no hay más o al terminar.
function reviewNote(x) {
  if (!RV.end) {
    return x.busy ? '<div class="ly-empty"><div class="progress-ring"></div><p>Buscando otra letra…</p></div>'
      : `<div class="ly-empty"><h3>${x.list.length ? 'No hay más' : 'No aparece otra'}</h3><p>Puedes buscarla con otro nombre, dejar la que tenía o, si nadie canta, decir que no tiene letra.</p></div>`;
  }
  const n = { yes: 0, new: 0, none: 0 };
  for (const v of RV.done.values()) n[v]++;
  const said = [n.yes && plural(n.yes, 'estaba bien', 'estaban bien'), n.new && plural(n.new, 'cambiada', 'cambiadas'), n.none && `${nf.format(n.none)} sin letra`].filter(Boolean).join(' · ');
  const left = RV.ids.length - RV.done.size;
  return `<div class="ly-empty"><h3>${RV.done.size ? 'Repaso terminado' : 'No quedan más'}</h3><p>${said ? `${said}.` : ''}${left ? ` ${left === 1 ? 'La que has saltado sigue' : `Las ${nf.format(left)} que has saltado siguen`} en «Letras por repasar».` : ''}</p><button class="btn primary" data-act="close-player">Listo</button></div>`;
}

// La pregunta y sus botones.
function paintReview() {
  if (!RV.on) return;
  paintContext();
  $('.p-inner').classList.toggle('told', RV.end);
  const t = reviewed();
  const x = RV.tried;
  const said = t && RV.done.get(t.id);
  const btn = (act, label, ic = '', cls = '', off = false) => `<button class="${cls}" data-act="${act}" data-id="${esc(t.id)}"${off ? ' disabled' : ''}>${ic ? icon(ic) : ''}${label}</button>`;
  const [ask, why] = x?.busy ? ['Un momento…', ''] : x?.rec ? ['¿Y esta?', x.list.length > 1 ? `${x.k + 1} de ${x.list.length} parecidas` : 'La única parecida']
    : x ? ['¿Qué hacemos con esta?', ''] : ['¿Es esta la letra?', said ? { yes: 'Has dicho que sí', new: 'La has cambiado', none: 'Has dicho que no tiene' }[said] : t?.voz ? vzWhy(t) : ''];
  const main = x?.busy ? [btn('rv-old', 'Cancelar', '', 'rv-btn')]
    : x?.rec ? [btn('rv-yes', 'Esta sí', 'check', 'rv-btn yes'), btn('rv-other', 'Otra', 'search', 'rv-btn')]
      : x ? [btn('ly-search', 'Con otro nombre', 'search', 'rv-btn'), btn('rv-old', 'Dejar la de antes', '', 'rv-btn')]
        : [btn('rv-yes', 'Está bien', 'check', 'rv-btn yes'), btn('rv-other', 'Buscar otra', 'search', 'rv-btn')];
  morph($('.p-review'), RV.end || !t ? '' : `<p class="rv-ask" aria-live="polite">${ask}<small>${esc(why)}</small></p><div class="rv-row${main.length < 2 ? ' one' : ''}">${main.join('')}</div>
    <div class="rv-more">${x?.rec ? btn('rv-old', 'Dejar la de antes') : btn('rv-back', 'Anterior', '', '', !RV.i)}${btn('rv-none', 'No tiene letra')}${btn('rv-skip', 'Saltar')}</div>`);
}

function endReview() {
  RV.end = true;
  RV.tried = null;
  audio.pause();
  tick(10);
  lyBox.dataset.id = '';
  renderLyrics();
  paintReview();
}
// Al cerrar el reproductor vuelve lo que hubiera antes, en pausa y por donde iba.
function leaveReview() {
  if (!RV.on || playerOpen) return;
  const { back, done, end } = RV;
  RV.turn++;
  Object.assign(RV, { tried: null, end: false });
  $('.p-inner').classList.remove('review', 'told');
  $('.p-review').replaceChildren();
  setLyricsMode(back.lyrics);
  const last = restoreQueue(back.queue, null);
  RV.on = false;
  if (last) { loadAndPlay(last.id, { autoplay: false, at: last.at, dir: 0 }); ({ counted } = back); } else stopPlayer();
  updateControls();
  if (done.size && !end) { const n = smartOf('check').get().length; toast(`${plural(done.size, 'letra repasada', 'letras repasadas')}${n ? `. ${n === 1 ? 'Queda 1' : `Quedan ${nf.format(n)}`}` : ''}`, { ms: 3500 }); }
  render();
  soonVz();
}

// Una letra especial que llega tarde cambia las medidas.
document.fonts?.addEventListener?.('loadingdone', () => { if (subs.units && lyricsMode && playerOpen) { subs.measure(); syncLyrics(true, true); } });

// Cuadrar la letra: se toca la línea que está sonando y todas las demás se mueven con ella.
let lySync = 0;
function syncOff() {
  if (!lySync) return false;
  clearTimeout(lySync);
  lySync = 0;
  lyBox.classList.remove('syncing', 'free');
  toastEl.classList.remove('show');
  return true;
}
function endSync() { if (syncOff() && lyricsMode && lyBox.dataset.s !== subsFor().style) renderLyrics(); } // vuelve a su estilo
async function syncTo(t) {
  const id = P.cur;
  const now = curTime();
  const rec = await lyricsSoon(id);
  if (!rec) return;
  const REACT = 0.25; // lo que se tarda en tocar la pantalla después de oírla
  endSync();
  await setLyricsRec(id, { ...rec, tuned: true, offset: Math.round((t - (now - REACT) - (S.settings.subs?.shift || 0)) * 10) / 10 });
  toast('Letra cuadrada');
}

// Pone la letra en hora. Devuelve cuánto falta para el siguiente cambio.
function syncLyrics(force = false, jump = false) {
  if (!subs.units || !lyricsMode || !playerOpen) return Infinity;
  subs.quiet = playerMoving;
  return subs.at(lyNow(), { playing: !audio.paused && !switching, rate: audio.playbackRate || 1, force, jump, still: Date.now() - lyUser < 3400 || !!lySync });
}

// En vez de mirar la hora en cada fotograma, se programa para cuando toca la siguiente línea.
function lyricsTick() {
  clearTimeout(lyTimer);
  lyTimer = 0;
  if (!subs.units || !lyricsMode || !playerOpen || document.hidden || switching) return;
  const wait = syncLyrics();
  if (audio.paused || wait === Infinity) return;
  lyTimer = setTimeout(lyricsTick, clamp((wait * 1000) / (audio.playbackRate || 1) + 4, 20, 2000));
}
function stopLyrics() { clearTimeout(lyTimer); lyTimer = 0; }

// Si deslizas la letra, deja de seguir la canción unos segundos y luego vuelve sola.
function lyricsTouched() {
  if (!subs.list) return;
  lyUser = Date.now();
  lyBox.classList.add('free');
  clearTimeout(lyBack);
  lyBack = setTimeout(() => { if (lySync) return; lyBox.classList.remove('free'); if (subs.list && playerOpen && lyricsMode) subs.follow(); }, 3500);
}
lyBox.addEventListener('touchmove', lyricsTouched, { passive: true });
lyBox.addEventListener('wheel', lyricsTouched, { passive: true });

// ═════════════════════════ Hojas (menús y formularios) ═════════════════════════

let sheet = null;
let lyricSheetId = null;

// Dónde se ha tocado por última vez: de ahí salen los menús.
const tapped = { el: null, x: 0, y: 0, at: 0 };
document.addEventListener('pointerdown', (ev) => { Object.assign(tapped, { el: ev.target.closest('button, .row, .kind, .tile, .cell, label, a'), x: ev.clientX, y: ev.clientY, at: performance.now() }); }, { passive: true, capture: true });
// Al posar el dedo en algo que pone música se abre ya el hilo que prepara la canción (atLevel). Tarda una décima de segundo: cuando el dedo se levanta, está listo.
const PLAYS = ['play', 'play-all', 'play-mix', 'shuffle-all', 'shuffle-everything', 'q-play', 'next', 'prev'].map((a) => `[data-act="${a}"]`).join();
let touching = 0; // el toque de ahora. Se esperan dos fotogramas (con un dedo encima, Chrome retrasa los temporizadores): si se ha puesto a deslizar, no hace falta
document.addEventListener('pointerdown', (ev) => {
  const now = ++touching;
  if (!(S.settings.even || softOn()) || !ev.target.closest(PLAYS)) return;
  requestAnimationFrame(() => requestAnimationFrame(() => { if (touching === now) background().rest(); }));
}, { passive: true });
document.addEventListener('pointercancel', () => { touching++; }, { passive: true });
// Lo que ocupa: un botón pequeño, entero; una fila o una ficha, solo donde está el dedo.
function tapSpot() {
  const r = tapped.el?.isConnected && performance.now() - tapped.at < 1600 && tapped.el.getBoundingClientRect();
  if (!r || !r.width) return null;
  return r.width < (tapped.el.tagName === 'BUTTON' ? 260 : 160) && r.height < 60 ? r : { left: tapped.x - 8, right: tapped.x + 8, top: tapped.y - 8, bottom: tapped.y + 8 };
}

// Un menú se abre pegado a lo que se ha tocado y crece desde ahí. at: ese sitio (null: en el centro, como un aviso).
function placePop(box, at) {
  const [w, h, W, H] = [box.offsetWidth, box.offsetHeight, window.innerWidth, window.innerHeight];
  const top = bar.el.offsetHeight - 44 + 8;
  const end = H - parseFloat(getComputedStyle($('#tabs')).paddingBottom) - 10;
  const cx = at ? (at.left + at.right) / 2 : W / 2;
  const cy = at ? (at.top + at.bottom) / 2 : H / 2;
  const x = clamp(!at ? cx - w / 2 : cx > W / 2 ? at.right - w : at.left, 12, W - w - 12);
  const y = !at ? (H - h) / 2 : at.bottom + 6 + h <= end ? at.bottom + 6 : at.top - 6 - h >= top ? at.top - 6 - h : clamp(cy - h / 2, top, Math.max(top, end - h));
  Object.assign(box.style, { left: `${x.toFixed(1)}px`, top: `${y.toFixed(1)}px`, transformOrigin: `${clamp(cx - x, 0, w).toFixed(1)}px ${clamp(cy - y, 0, h).toFixed(1)}px` });
}

// Añade a la hoja abierta (s) una caja con este contenido y la hace entrar. pop: 'menu' (sale de lo que se ha tocado), 'alert' (en el centro) o
// '' (sube desde abajo). Va delante de la caja que hubiera, que se estará yendo.
function sheetBox(s, html, pop) {
  const box = document.createElement('div');
  box.className = `sheet${pop ? ` pop ${pop}` : ''}`;
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.innerHTML = `${pop ? '' : '<div class="grabber"></div>'}<div class="sheet-content">${html}</div>`;
  const name = $('[data-title], h3, strong, .art + .meta', box); // para quien usa la app con lector de pantalla
  box.setAttribute('aria-label', name?.dataset.title || name?.textContent.trim() || 'Menú');
  s.back.after(box);
  Object.assign(s, { box, pop, content: $('.sheet-content', box) });
  s.el.classList.toggle('popped', !!pop);
  hydrateNow(box);
  mountLists(box, hydrateNow, $('.sheet-body', box));
  if (pop) placePop(box, pop === 'menu' ? s.spot : null); else dragSheet(s);
  if (calm()) return;
  if (pop) spring(box, { s: [pop === 'menu' ? 0.5 : 0.9, 1], o: [-0.1, 2.3] }, SPRING.menu); // opaco enseguida: con lo de detrás transparentándose no se lee
  else {
    spring(box, { y: [box.offsetHeight + 12, 0] }, SPRING.sheet);
    ripple($$('.sheet-item, .cell, .w-opts, .kind, .confirm-text, .actions, .group-title, .row', s.content), { y: 14, o: 0.2, span: 160 });
  }
}

// kind: si ya está abierta una hoja del mismo tipo, solo se cambia lo que haya cambiado. pop: ver sheetBox.
function openSheet(html, { onClose, kind = '', pop = '' } = {}) {
  lyricSheetId = null;
  const spot = pop === 'menu' ? tapSpot() : null;
  if (pop === 'menu' && !spot) pop = ''; // no se sabe de dónde sale
  if (sheet) {
    const s = sheet;
    const same = kind && s.kind === kind;
    s.kind = kind;
    s.onClose = onClose || s.onClose;
    if (s.pop || pop) { // de un menú a otra cosa: el menú se encoge y lo nuevo entra a su manera
      const old = s.box;
      s.spot = spot;
      old.inert = true;
      sheetBox(s, html, pop);
      if (calm()) old.remove(); else spring(old, { s: [offsetNow(old).s, 0.92], o: [1, -0.4] }, { response: 0.26, damping: 1 }).then(() => old.remove());
      return s.el;
    }
    const h0 = s.box.offsetHeight;
    if (same) morph(s.content, html); else s.content.innerHTML = html;
    hydrateNow(s.el);
    mountLists(s.el, hydrateNow, $('.sheet-body', s.el));
    const h1 = s.box.offsetHeight;
    if (!calm()) {
      // La hoja crece o encoge hasta su nueva altura, y el contenido nuevo entra por la derecha.
      if (Math.abs(h1 - h0) > 1) spring(s.box, { y: [h1 - h0, 0] }, SPRING.sheet);
      if (!same) spring(s.content, { x: [16, 0], o: [0, 1] }, SPRING.page);
    }
    return s.el;
  }
  const el = document.createElement('div');
  el.className = `sheet-wrap${playerOpen ? ' dark' : ''}`;
  el.innerHTML = '<div class="sheet-backdrop" data-act="sheet-cancel"></div>';
  $('#sheet-root').append(el);
  const s = { el, back: $('.sheet-backdrop', el), onClose, kind, spot };
  sheet = s;
  document.body.classList.add('lock', 'sheet-open');
  if (calm()) fade(el, 0, 1, 140); else fade(s.back, 0, 1, 260);
  sheetBox(s, html, pop);
  syncHistory();
  return el;
}

function dismissSheet({ native = false, velocity = 0 } = {}) {
  const s = sheet;
  if (!s) return;
  sheet = null;
  lyricSheetId = null;
  s.el.classList.add('closing');
  if (s.el.contains(document.activeElement)) document.activeElement.blur();
  if (!playerOpen) document.body.classList.remove('lock');
  document.body.classList.remove('sheet-open');
  if (native || document.hidden) s.el.remove();
  else if (calm()) {
    s.el.style.opacity = 0;
    fade(s.el, 1, 0, 130).then(() => s.el.remove());
  } else {
    const now = offsetNow(s.box);
    const o = Number(getComputedStyle(s.back).opacity);
    const h = s.box.offsetHeight + 12;
    s.back.style.opacity = 0;
    if (s.pop) s.box.style.opacity = 0; else s.box.style.transform = tf(0, h);
    Promise.all([
      s.pop ? spring(s.box, { s: [now.s, s.pop === 'menu' ? 0.6 : 0.92], o: [1, -0.3] }, { response: 0.3, damping: 1 })
        : spring(s.box, { y: [now.y, h] }, { response: 0.38, damping: 1, velocity: h - now.y ? velocity / (h - now.y) : 0 }),
      fade(s.back, o, 0, 260),
    ]).then(() => s.el.remove());
  }
  try { s.onClose?.(); } catch { /* nada */ }
}
function closeSheet(opts) {
  dismissSheet(opts);
  syncHistory();
  return Promise.resolve();
}

// La hoja se cierra arrastrándola hacia abajo desde cualquier parte (si su lista está arriba del todo).
function dragSheet(s) {
  const { box } = s;
  let y0 = 0;
  let y = 0;
  const scroller = (ev) => { const b = ev.target.closest('.sheet-body'); return b && b.scrollHeight > b.clientHeight + 1 ? b : null; };
  drag(box, {
    axis: 'y',
    can: (ev) => sheet === s && s.box === box && !calm() && !ev.target.closest('input, textarea, select, .grip, .switch, .fit'),
    early: ({ dy, ev }) => { const b = scroller(ev); return !!b && dy > 0 && b.scrollTop <= 0; },
    start({ dy, ev }) {
      const b = scroller(ev);
      if (b && (dy < 0 || b.scrollTop > 0)) return false;
      y0 = offsetNow(box).y;
      stop(box);
      stop(s.back);
      return true;
    },
    move({ dy }) {
      y = y0 + dy;
      if (y < 0) y = rubber(y, 90);
      box.style.transform = tf(0, y);
      s.back.style.opacity = clamp(1 - y / box.offsetHeight);
    },
    end({ vy, cancelled }) {
      if (sheet !== s) return;
      if (!cancelled && vy > -200 && (y > box.offsetHeight * 0.33 || vy > 560)) { closeSheet({ velocity: vy }); return; }
      box.style.transform = '';
      s.back.style.opacity = '';
      spring(box, { y: [y, 0] }, { ...SPRING.snap, velocity: y ? -vy / y : 0 });
    },
  });
}

function sheetHead(t) {
  return `<div class="sheet-head">${artHTML(t)}<div class="grow"><h3>${esc(t.title)}</h3><p>${esc(artistOf(t))}</p></div></div>`;
}
function sheetItem(ic, label, act, data = {}, cls = '', sub = '', on = null) {
  const attrs = Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  return `<button class="sheet-item ${cls}${sub ? ' two' : ''}" data-act="${act}"${attrs}${on == null ? '' : ` aria-pressed="${on}"`}>${ic ? icon(ic) : '<svg aria-hidden="true"></svg>'}<span class="si">${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</span></button>`;
}

function addMusicSheet() {
  const items = [sheetItem('note', 'Elegir canciones', 'pick-files', {}, '', IS_IOS ? 'Desde la app Archivos' : 'Puedes elegir varias a la vez')];
  if (CAN_PICK_DIR) items.push(sheetItem('folder', 'Elegir una carpeta entera', 'pick-folder', {}, '', 'Solo se añaden las canciones nuevas'));
  if (CAN_LINK_FOLDER) {
    items.push(S.folder
      ? sheetItem('folder', `Carpeta «${S.folder.name}»`, 'open-folder', {}, '', folderStatus())
      : sheetItem('folder', 'Vincular una carpeta', 'link-folder', {}, '', 'Se revisa sola cada vez que abres la app'));
  }
  if (CAN_BRING && !S.settings.brought) items.push(sheetItem('note', 'Traer tu música de Lark Player', 'bring', {}, '', IS_IOS ? 'Toda de una vez y sin ordenador' : 'Toda de una vez'));
  if (!CAN_LINK_FOLDER && lastCleanup && S.settings.cleanup !== 'off') {
    items.push(sheetItem('trash', 'Borrar los originales de la última importación', 'cleanup-run', {}, '', plural(lastCleanup.length, 'archivo', 'archivos')));
  }
  items.push(dbx
    ? sheetItem('cloud', 'Buscar en Dropbox ahora', 'dbx-sync', {}, '', `También se mira sola al abrir la app. Última vez: ${fmtAgo(dbx.lastSync)}`)
    : sheetItem('cloud', 'Importación automática con Dropbox', 'dbx-open', {}, '', 'Lo que guardes en Dropbox › Onda entra solo, también desde el iPhone'));
  const note = IS_ANDROID ? '<p class="note" style="margin:8px 18px 6px">Con Onda instalada, también puedes compartir canciones con Onda desde cualquier app.</p>' : '';
  openSheet(`<div class="sheet-head"><div class="grow"><h3>Añadir música</h3><p>Las canciones repetidas no se duplican</p></div></div><div class="sheet-body">${items.join('')}${note}</div>`, { pop: 'menu' });
}

async function openDropboxSetup() {
  const Dropbox = await loadDropbox();
  const { appKey, url } = await Dropbox.prepareAuth();
  openSheet(`<div class="sheet-head"><div class="grow"><h3>Conectar Dropbox</h3><p>Se hace una sola vez</p></div></div>
    <div class="sheet-body"><form data-form="dbx-connect" class="pad" autocomplete="off">
      <ol class="steps">
        <li>Entra en <a href="https://www.dropbox.com/developers/apps/create" target="_blank" rel="noopener">Dropbox Developers</a> con tu cuenta y crea una app: elige <em>Scoped access</em>, <em>Full Dropbox</em> y un nombre libre, como «onda-» y tu nombre.</li>
        <li>En la pestaña <em>Permissions</em>, marca <code>files.metadata.read</code>, <code>files.content.read</code> y <code>files.content.write</code>, y pulsa <em>Submit</em>.</li>
        <li>En la pestaña <em>Settings</em>, copia la <em>App key</em> y pégala aquí.
          <label class="field"><input name="appKey" value="${esc(appKey)}" placeholder="App key" autocapitalize="off" autocorrect="off" spellcheck="false"></label></li>
        <li>Autoriza a Onda en Dropbox y copia el código que te muestre.
          <a class="btn small" id="dbx-auth" href="${url ? esc(url) : '#'}" target="_blank" rel="noopener"${url ? '' : ' aria-disabled="true"'}>${icon('cloud')}Autorizar en Dropbox</a></li>
        <li>Pega aquí el código.
          <label class="field"><input name="code" placeholder="Código de Dropbox" autocapitalize="off" autocorrect="off" spellcheck="false"></label></li>
      </ol>
      <label class="field"><span>Carpeta de Dropbox donde dejarás las canciones</span><input name="folder" value="/Onda" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
      <div class="actions" style="padding:0"><button type="button" class="btn" data-act="sheet-cancel">Cancelar</button><button class="btn primary">Conectar</button></div>
    </form></div>`);
  const keyInput = $('.sheet input[name="appKey"]');
  const link = $('#dbx-auth');
  if (!keyInput || !link) return;
  const update = async () => {
    if (!keyInput.value.trim()) { link.href = '#'; link.setAttribute('aria-disabled', 'true'); return; }
    const r = await Dropbox.prepareAuth(keyInput.value);
    if (r.url) { link.href = r.url; link.removeAttribute('aria-disabled'); }
  };
  keyInput.addEventListener('input', update);
  link.addEventListener('click', (e) => {
    if (link.getAttribute('aria-disabled') === 'true') {
      e.preventDefault();
      toast('Pega antes la App key de tu app de Dropbox');
      keyInput.focus();
    }
  });
}

function cleanupHelpSheet() {
  openSheet(`<div class="sheet-head"><div class="grow"><h3>Atajo para borrar los originales</h3><p>Se crea una vez en la app Atajos</p></div></div>
    <div class="sheet-body pad help">
      <p>Al importar desde Archivos, Onda abre este atajo con la lista de archivos que ya ha guardado, y el atajo los borra de tu carpeta de descargas. Si alguno no se ha podido importar, no se toca.</p>
      <ol class="steps">
        <li>En Atajos, crea un atajo nuevo con este nombre exacto:
          <label class="field"><input data-setting="cleanupName" value="${esc(S.settings.cleanupName)}" autocapitalize="off" autocorrect="off" spellcheck="false"></label></li>
        <li>Añade «Dividir texto» y haz que divida la «Entrada del atajo» por «Saltos de línea».</li>
        <li>Añade «Repetir con cada» con el texto dividido.</li>
        <li>Dentro, añade «Obtener archivo de la carpeta»: elige la carpeta donde descargas (por ejemplo iCloud Drive › Descargas), pon «Elemento repetido» como ruta y desactiva «Error si no se encuentra».</li>
        <li>Debajo, añade «Si» con la condición «tiene algún valor» y, dentro, «Eliminar archivos». Deja activado «Confirmar antes de eliminar» hasta comprobar que borra lo correcto.</li>
        <li>Si al probarlo el atajo no recibe la lista, abre sus detalles y activa «Mostrar en la hoja de compartir».</li>
      </ol>
      <p class="note" style="margin:0">Solo borra archivos que estén en la carpeta del paso 4. Si importas una carpeta entera, elige esa misma carpeta en el atajo.</p>
    </div>`);
}

function dropboxHelpSheet() {
  const folder = (dbx && dbx.folder) || '/Onda';
  const name = folder.replace(/^\//, '') || 'la carpeta de la app';
  openSheet(`<div class="sheet-head"><div class="grow"><h3>Enviar canciones a Onda</h3><p>Lo que llegue a Dropbox › ${esc(name)} se añade solo</p></div></div>
    <div class="sheet-body pad help">
      <h4>iPhone, con un toque desde Compartir</h4>
      <ol class="steps">
        <li>En la app Atajos, crea un atajo con la acción «Guardar en Dropbox» y escribe la ruta <code>${esc(folder)}/</code> (con la barra al final).</li>
        <li>En los detalles del atajo, activa «Mostrar en la hoja de compartir», haz que reciba Archivos y llámalo «Enviar a Onda».</li>
        <li>Desde Safari, Archivos o Telegram: Compartir › Enviar a Onda.</li>
      </ol>
      <h4>iPhone, sin tocar nada</h4>
      <ol class="steps">
        <li>En Atajos › Automatización, crea una con el disparador App › Safari › «Se cierra» y elige «Ejecutar inmediatamente».</li>
        <li>Añade «Obtener contenido de la carpeta» (iCloud Drive › Descargas), «Filtrar archivos» por extensión (mp3, m4a…), «Guardar en Dropbox» con <code>${esc(folder)}/</code> y, si quieres, «Eliminar archivos».</li>
        <li>Cuando cierres Safari después de descargar, las canciones pasarán a Dropbox y Onda las añadirá al abrirse.</li>
      </ol>
      <p class="note" style="margin:0 0 14px">Si «Guardar en Dropbox» no aparece, usa «Guardar archivo» y elige Dropbox › ${esc(name)}. Las automatizaciones de iOS a veces no se disparan; si una canción no llega, usa el atajo de Compartir.</p>
      <h4>Android y ordenador</h4>
      <p>En Android no necesitas Dropbox: comparte la canción con Onda o vincula una carpeta. En el ordenador, arrastra las canciones a la carpeta ${esc(name)} de tu Dropbox.</p>
    </div>`);
}

let confirmResolve = null;
function confirmSheet({ title, text, yes, danger = true }) {
  return new Promise((resolve) => {
    confirmResolve = resolve;
    openSheet(`<div class="confirm-text"><p><strong>${esc(title)}</strong></p>${text ? `<p class="muted">${esc(text)}</p>` : ''}</div>
      <div class="actions"><button class="btn" data-act="sheet-cancel">Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" data-act="confirm-yes">${esc(yes)}</button></div>`,
    { onClose: () => { if (confirmResolve) { confirmResolve(false); confirmResolve = null; } }, pop: 'alert' });
  });
}

function openTrackMenu(id, listKey) {
  const t = S.tracks.get(id);
  if (!t) return;
  const e = topEntry();
  const inPlaylist = e.v === 'playlist' && listKey === 'v' && S.playlists.has(e.id);
  const albumKey = albumKeyOf(t);
  const items = [
    sheetItem('play-next', 'Reproducir a continuación', 'tm-next', { id }),
    sheetItem('queue', 'Añadir a la cola', 'tm-queue', { id }),
    sheetItem('list-plus', 'Añadir a una lista', 'tm-playlist', { id }),
    sheetItem(t.favorite ? 'heart-fill' : 'heart', t.favorite ? 'Quitar de Favoritas' : 'Añadir a Favoritas', 'tm-fav', { id }),
    sheetItem('share', 'Compartir', 'tm-share', { id }),
    albumKey && S.albums.has(albumKey) ? sheetItem('disc', 'Ir al álbum', 'tm-album', { key: albumKey }) : '',
    t.artist ? sheetItem('person', 'Ir al artista', 'tm-artist', { key: artistKeyOf(primaryOf(t)) }) : '',
    sheetItem('lyrics', 'Ver la letra', 'tm-lyrics', { id }),
    sheetItem('wave', 'Tipo de música', 'tm-kind', { id }, '', genre(kindOf(t)).name),
    sheetItem('edit', 'Editar información', 'tm-edit', { id }),
    e.lists?.get(listKey)?.ids.length > 1 && listKey !== 'dir' ? sheetItem('select', 'Elegir varias', 'tm-pick', { id, list: listKey }) : '',
    inPlaylist ? sheetItem('close', 'Quitar de esta lista', 'tm-remove-pl', { i: (e.lists?.get('v')?.ids || []).indexOf(id) }) : '',
    sheetItem('trash', 'Eliminar de la biblioteca', 'tm-delete', { id }, 'danger'),
  ];
  openSheet(sheetHead(t) + `<div class="sheet-body">${items.join('')}</div>`, { pop: 'menu' });
}

function openPlaylistPicker(ids, from = null) {
  const lists = [...S.playlists.values()].filter((p) => p !== from).sort((a, b) => b.updatedAt - a.updatedAt);
  pickerIds = ids;
  pickerFrom = from;
  openSheet(`<div class="sheet-head"><div class="grow"><h3>Añadir a una lista</h3><p>${plural(ids.length, 'canción', 'canciones')}</p></div></div>
    <div class="sheet-body">
      ${from ? `<label class="cell pl-move"><span class="grow">Quitarlas de «${esc(from.name)}»<small>Para moverlas de una lista a otra.</small></span><span class="switch"><input type="checkbox" switch id="pl-move"><span></span></span></label>` : ''}
      ${sheetItem('plus', 'Nueva lista', 'pl-new-with')}
      ${lists.map((p) => sheetItem('list-plus', p.name, 'add-to-pl', { pl: p.id })).join('')}
    </div>`);
}
let pickerIds = [];
let pickerDone = () => {};
let pickerFrom = null; // la lista de la que salen, si se pueden mover
// Si se ha pedido moverlas, se quitan de la lista en la que estaban. Hay que preguntarlo antes de que se cierre la hoja.
function pickerMove() {
  const from = $('#pl-move')?.checked ? pickerFrom : null;
  const gone = new Set(pickerIds);
  return () => { if (from) { from.ids = from.ids.filter((id) => !gone.has(id)); from.updatedAt = Date.now(); DB.put('playlists', from).catch(failed); render(); } if (pick) endPick(); };
}

async function addToPlaylist(pid, ids) {
  const p = S.playlists.get(pid);
  if (!p) return;
  const fresh = ids.filter((id) => !p.ids.includes(id));
  if (!fresh.length) { toast(`${ids.length === 1 ? 'Ya estaba' : 'Ya estaban todas'} en «${p.name}»`); return; }
  p.ids.push(...fresh);
  p.updatedAt = Date.now();
  render();
  await DB.put('playlists', p);
  toast(fresh.length === 1 ? `Añadida a «${p.name}»` : `${plural(fresh.length, 'canción añadida', 'canciones añadidas')} a «${p.name}»`);
}

function nameSheet({ title, value = '', button, form, id = '' }) {
  openSheet(`<div class="sheet-head"><div class="grow"><h3>${esc(title)}</h3></div></div>
    <form data-form="${form}" data-id="${esc(id)}" class="pad">
      <label class="field"><span>Nombre</span><input name="name" value="${esc(value)}" maxlength="80" autocomplete="off" required></label>
      <div class="actions" style="padding:0"><button type="button" class="btn" data-act="sheet-cancel">Cancelar</button><button class="btn primary">${esc(button)}</button></div>
    </form>`);
  setTimeout(() => { const i = $('.sheet input[name="name"]'); if (i) { i.focus(); i.select(); } }, 350);
}

// ─── Tu nombre ───
// La primera vez lo pregunta Onda. Después, tocando el saludo de Inicio o en Ajustes, se elige cómo saluda y cómo se ve el nombre. Se aplica al
// momento.

// De las letras de subs.js, las que quedan bien en un nombre: cuánto se agranda para que no parezca más pequeña que lo de al lado, lo ancha que
// queda, contado en letras normales, y el hueco que hay que dejar detrás si va inclinada.
const NAME_FONTS = [['', 'Normal', 1, 1, 0], ['round', 'Redonda', 1.06, 1, 0], ['serif2', 'Elegante', 1.22, 0.92, 0.04], ['caveat', 'A mano', 1.32, 0.92, 0.12], ['anton', 'Cartel', 0.98, 0.8, 0], ['disco', 'Setentas', 1.02, 1.12, 0.06]];
const nameFace = (id) => FONTS.find((f) => f[0] === id)?.[2] || '';
const NAME_COLORS = [['', 'Como el saludo'], ['app', 'El de la app'], ...COLORS.filter(([c]) => c[0] === '#' && c !== '#ffffff')];
const nameInk = (c, dark) => (c === 'app' ? 'var(--accent-ink)' : inkOf(c, dark ? '' : 'white')); // sobre claro, el mismo tono más oscuro
// Cómo se ve el nombre: su letra y su color para cada tema.
function nameStyle({ font = '', color = '' } = S.settings.hi || {}) {
  const [id, , k, , gap] = NAME_FONTS.find((f) => f[0] === font) || NAME_FONTS[0];
  return [id && `--nf:${nameFace(id)};--nk:${k};--nw:${id === 'round' ? 700 : 400}${gap ? `;--ng:${gap}em` : ''}`, color && `--nl:${nameInk(color, false)};--nd:${nameInk(color, true)}`].filter(Boolean).join(';');
}
// El saludo encoge lo justo para caber en una línea (--n: lo que ocupa, en letras normales). Si ni así cabe, el nombre va debajo, entero. Con tu
// foto delante cabe menos.
const nameWide = () => glyphs(S.settings.name || '').length * (NAME_FONTS.find((f) => f[0] === (S.settings.hi?.font || ''))?.[3] || 1);
const TWO_LINES = 26;
const TWO_FACED = 22;
// El nombre, con su letra y su color. ink: false, sin el color, para donde ya hay uno.
const nameHTML = (n, ink = true) => { const { font, color } = S.settings.hi || {}; const css = nameStyle({ font, color: ink ? color : '' }); return `<span class="me${ink && color ? ' ink' : ''}"${css ? ` style="${esc(css)}"` : ''}>${esc(n)}</span>`; };
const faceImg = (cls) => (S.pics.me?.s ? `<img class="${cls}" src="${esc(S.pics.me.s)}" alt="" decoding="sync">` : '');
function helloHTML(tag, more = '') {
  const [a, n, b] = helloParts();
  const face = faceImg('my-face');
  const mine = nameWide() + b.length;
  const two = !!a && a.length + mine > (face ? TWO_FACED : TWO_LINES);
  const text = `${esc(a)}${two ? '<br>' : ''}${n ? nameHTML(n) : ''}${esc(b)}`;
  return `<${tag} class="large-title hello${face ? ` faced${two ? ' high' : ''}` : ''}"${tag === 'h1' ? ' data-act="name-open"' : ''} style="--n:${(two ? Math.max(a.length, mine) : a.length + mine).toFixed(1)}"${more}>${face ? `${face}<span class="hi">${text}</span>` : text}</${tag}>`;
}
// La cara de quien la usa: su foto o, si no la ha puesto, su inicial con su letra y su color.
const faceHTML = () => { const n = S.settings.name; const pic = faceImg(''); return pic ? `<span class="face" aria-hidden="true">${pic}</span>` : `<span class="face${S.settings.hi?.color ? ' ink' : ''}" style="${esc(nameStyle())}" aria-hidden="true">${n ? `<i>${esc(glyphs(n)[0].toUpperCase())}</i>` : icon('person')}</span>`; };

function helloSheet({ first = false } = {}) {
  if (first) { firstName(); return; }
  const { name, hi } = S.settings;
  const { how = '', own = '', font = '', color = '' } = hi || {};
  const chips = (k, list, on, extra = () => '') => `<div class="chips" data-k="${k}">${list.map(([v, label]) => `<button class="chip${on === v ? ' on' : ''}" data-act="hi-set" data-k="${k}-${v}" data-v="${v}" aria-pressed="${on === v}"${extra(v)}>${label}</button>`).join('')}</div>`;
  openSheet(`<div class="sheet-head"><div class="grow"><h3>Tu nombre y tu foto</h3><p>${S.pics.me ? 'Así te saluda Onda en Inicio' : 'Toca el círculo para poner tu foto'}</p></div><button class="btn small" data-act="sheet-cancel">Listo</button></div>
    <div class="hello-box">${helloHTML('p', ' aria-live="polite"')}</div>
    <div class="sheet-body hello-body">
      <div class="me-row"><button class="me-pic" data-act="me-photo" aria-label="${S.pics.me ? 'Cambiar tu foto' : 'Poner tu foto'}">${faceHTML()}<b>${icon(S.pics.me ? 'edit' : 'plus')}</b></button>
      <form data-form="hello" class="pad"><label class="search-field"><input name="name" value="${esc(name || '')}" maxlength="60" placeholder="Tu nombre" aria-label="Tu nombre" autocomplete="given-name" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="done"><button type="button" class="icon-btn clear" data-act="clear-search" aria-label="Borrar el nombre"${name ? '' : ' hidden'}>${icon('close')}</button></label></form></div>
      <div class="group-title">Saludo</div>
      ${chips('how', HELLO, how)}
      ${how === 'own' ? `<form data-form="hello" class="pad" data-k="own"><label class="search-field"><input name="own" value="${esc(own)}" maxlength="40" placeholder="Por ejemplo: A darle" aria-label="Tu saludo" autocomplete="off" autocapitalize="sentences" spellcheck="false" enterkeyhint="done"><button type="button" class="icon-btn clear" data-act="clear-search" aria-label="Borrar el saludo"${own ? '' : ' hidden'}>${icon('close')}</button></label></form>` : ''}
      <div class="group-title">Letra del nombre</div>
      ${chips('font', NAME_FONTS, font, (v) => (v ? ` style='font-family:${nameFace(v)};--fs:${{ caveat: 19, serif2: 18 }[v] || 15}px'` : ''))}
      <div class="group-title">Color del nombre</div>
      <div class="chips dots" data-k="color">${NAME_COLORS.map(([v, label]) => `<button class="dot${v ? '' : ' auto'}${color === v ? ' on' : ''}" data-act="hi-set" data-k="color-${v}" data-v="${v}" aria-pressed="${color === v}" aria-label="${label}"${v ? ` style="background:${nameInk(v, isDark())}"` : ''}>${v ? v === 'app' ? icon('disc') : '' : 'Auto'}</button>`).join('')}</div>
    </div>`, { kind: 'hello', onClose: () => flushHello() });
}

// Mientras se escribe solo se cambia el saludo; se guarda al parar.
let helloTimer = 0;
function flushHello() {
  if (!helloTimer) return;
  clearTimeout(helloTimer);
  helloTimer = 0;
  saveSettings();
  keepHello();
}
function paintHello() {
  // La foto que ya se ve se queda: al ponerla otra vez parpadearía.
  const swap = (el, html) => {
    if (!el) return;
    const t = document.createElement('template');
    t.innerHTML = html;
    const now = t.content.firstElementChild;
    const [a, b] = [$('.my-face', el), $('.my-face', now)];
    if (a && b && a.src === b.src) b.replaceWith(a);
    el.replaceWith(now);
  };
  swap($('.hello-box .hello'), helloHTML('p', ' aria-live="polite"'));
  const mine = $('.me-pic .face');
  if (mine && !S.pics.me) mine.outerHTML = faceHTML(); // la inicial
  for (const st of Object.values(NAV.stacks)) for (const e of st) if (e.v === 'home' || e.v === 'settings' || e.v === 'recap') e.stale = true;
  if (shown?.v !== 'home') return;
  swap($('h1.hello', shown.el), helloHTML('h1'));
  const mixes = $('[data-k="h-mixes"] .sec-name', shown.el);
  if (mixes) mixes.innerHTML = homeTitle('mixes');
}
function typeHello(input) {
  const v = tidyName(input.value, input.name === 'own' ? 28 : 24);
  if (input.name === 'own') S.settings.hi = { ...S.settings.hi, own: v }; else S.settings.name = v;
  $('.clear', input.closest('.search-field')).hidden = !input.value;
  paintHello();
  clearTimeout(helloTimer);
  helloTimer = setTimeout(flushHello, 500);
}
// index.html saluda antes de que cargue nada: aquí le deja lo que tiene que poner.
function keepHello() {
  const { name, hi } = S.settings;
  try {
    localStorage.setItem('onda-name', name || '');
    localStorage.setItem('onda-hi', JSON.stringify({ how: hi?.how, own: hi?.own, css: nameStyle(), ink: hi?.color ? 1 : 0, wide: nameWide() }));
    if ((localStorage.getItem('onda-face') || '') !== (S.pics.me?.s || '')) localStorage.setItem('onda-face', S.pics.me?.s || '');
  } catch { /* sin localStorage */ }
}

// La primera vez: solo el nombre.
function firstName() {
  const el = openSheet(`<div class="sheet-head"><div class="grow"><h3>¿Cómo te llamas?</h3><p>Onda te saludará por tu nombre en Inicio</p></div></div>
    <form data-form="my-name" class="pad">
      <p class="hello-demo" aria-hidden="true">${esc(hello())}</p>
      <label class="field"><input name="name" maxlength="60" placeholder="Tu nombre" aria-label="Tu nombre" autocomplete="given-name" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="done"></label>
      <div class="actions" style="padding:0"><button type="button" class="btn" data-act="sheet-cancel">Ahora no</button><button class="btn primary">Guardar</button></div>
    </form>`, { onClose: () => { if (S.settings.name == null) setName(''); }, kind: 'first-name' }); // si se cierra sin más, no se vuelve a preguntar
  const input = $('input[name="name"]', el);
  input.addEventListener('input', () => { const n = tidyName(input.value); $('.hello-demo', el).textContent = `${hello()}${n && `, ${n}`}`; });
}
function setName(name) {
  S.settings.name = tidyName(name);
  saveSettings();
  keepHello();
  NAV.stacks.home[0].stale = true;
}
// Solo la primera vez que se abre Onda, y si no se está haciendo otra cosa.
function askName() {
  let asked = S.settings.name != null;
  try { asked ||= localStorage.getItem('onda-name') != null; } catch { /* sin localStorage */ }
  if (asked || sheet || playerOpen || document.hidden || importing || shown !== NAV.stacks.home[0]) return;
  helloSheet({ first: true });
}

async function createPlaylist(name, ids = []) {
  const p = { id: uid(), name: name.trim() || 'Nueva lista', ids: ids.slice(), createdAt: Date.now(), updatedAt: Date.now() };
  S.playlists.set(p.id, p);
  staleAll();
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
    <label class="field"><span>Tipo de música</span><select name="kind"><option value="">${t.gen?.k ? `${esc(genre(t.gen.k).name)} (lo ha decidido Onda)` : 'Que lo decida Onda'}</option>${[...GENRES.values()].map((g) => `<option value="${g.id}"${t.kind === g.id ? ' selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
    ${f('year', 'Año', t.year || '', 'number')}
    ${f('trackNo', 'Número de pista', t.trackNo || '', 'number')}
    <div class="actions" style="padding:0"><button type="button" class="btn" data-act="sheet-cancel">Cancelar</button><button class="btn primary">Guardar</button></div>
  </form></div>`);
}

async function editLyricsSheet(id) {
  const t = S.tracks.get(id);
  if (!t) return;
  const rec = await lyricsSoon(id);
  const text = rec ? (rec.lrc || rec.plain || '') : '';
  openSheet(`${sheetHead(t)}<div class="sheet-body"><form data-form="edit-lyrics" data-id="${esc(id)}" class="pad">
    <label class="field"><span>Letra</span><textarea name="text" spellcheck="false" placeholder="Pega aquí la letra">${esc(text)}</textarea></label>
    <p class="note" style="margin:0 4px 12px">Si cada línea empieza con su tiempo, como [01:23.45], la letra irá sincronizada.</p>
    <div class="actions" style="padding:0"><button type="button" class="btn" data-act="sheet-cancel">Cancelar</button><button class="btn primary">Guardar</button></div>
  </form></div>`);
}

function groqSheet() {
  openSheet(`<div class="sheet-head"><div class="grow"><h3>IA por internet</h3><p>Groq, con el modelo grande de Whisper</p></div></div><div class="sheet-body">
    <p class="pad" style="margin:0 0 12px;line-height:1.45">Es la que menos se equivoca y tarda unos segundos. La canción se envía a Groq para escucharla. La cuenta es gratuita, con un límite por hora y por día.</p>
    <ol class="steps" style="margin:0 16px 14px">
      <li>Entra en <b>console.groq.com</b> y crea una cuenta.</li>
      <li>En <b>API Keys</b>, toca <b>Create API Key</b> y copia la clave.</li>
      <li>Pégala aquí.</li>
    </ol>
    <form data-form="groq-key" class="pad">
      <a class="btn" href="https://console.groq.com/keys" target="_blank" rel="noopener" style="width:100%;margin-bottom:12px">Abrir Groq</a>
      <label class="field"><span>Clave</span><input name="key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="gsk_…"></label>
      <p class="note" style="margin:0 4px 12px">Se guarda solo en este dispositivo y no sale en la copia de seguridad.</p>
      <div class="actions" style="padding:0"><button type="button" class="btn" data-act="${groqKey ? 'groq-forget' : 'sheet-cancel'}">${groqKey ? 'Borrar la clave' : 'Cancelar'}</button><button class="btn primary">Guardar</button></div>
    </form></div>`);
}

let lyricResults = []; // los de la lista que se ve
let lyricSearch = 0;
function lyricSearchSheet(id, q) {
  const t = S.tracks.get(id);
  if (!t) return;
  const n = readName(t);
  const query = q ?? [n.pairs[0]?.title || t.title, n.pairs[0]?.artist || ''].filter(Boolean).join(' '); // sin «(Official Video)» ni el nombre del canal
  openSheet(`${sheetHead(t)}<div class="sheet-body"><form data-form="ly-search" data-id="${esc(id)}" class="pad">
      <label class="field"><span>Título y artista</span><input name="q" type="search" value="${esc(query)}" autocomplete="off" enterkeyhint="search"></label>
      <button class="btn primary" style="width:100%">${icon('search')}Buscar</button>
    </form><div id="ly-results"></div></div>`);
  if (query) runLyricSearch(id, query);
}

async function runLyricSearch(id, q) {
  const box = $('#ly-results');
  if (!box) return;
  const token = ++lyricSearch;
  box.innerHTML = '<p class="note">Buscando…</p>';
  try {
    const list = await searchLyrics(q);
    if (token !== lyricSearch || !box.isConnected) return; // ya se ha buscado otra cosa: estos no son los suyos
    lyricResults = list;
    if (!lyricResults.length) { box.innerHTML = '<p class="note">No hay resultados. Prueba solo con el título.</p>'; return; }
    box.innerHTML = `<div class="list">${lyricResults.map((r, i) => `<div class="row no-art" data-act="ly-pick" data-i="${i}" data-id="${esc(id)}">
      <div class="meta"><div class="t1"><span>${esc(r.trackName || r.name)}</span></div>
      <div class="t2"><span>${esc(r.artistName || '')}${r.albumName ? `, ${esc(r.albumName)}` : ''}${r.duration ? `, ${fmtTime(r.duration)}` : ''}${r.syncedLyrics ? ', sincronizada' : r.instrumental ? ', instrumental' : ''}</span></div></div></div>`).join('')}</div>`;
  } catch {
    if (token === lyricSearch) box.innerHTML = '<p class="note">No se ha podido buscar. Revisa la conexión e inténtalo otra vez.</p>';
  }
}

const aiItem = (id, rec) => (rec?.plain && !rec.lrc && !rec.words && rec.source !== 'ai'
  ? sheetItem('sparkle', 'Sincronizar con IA', 'ly-ai', { id }, '', 'El texto no cambia: solo le pone los tiempos')
  : sheetItem('sparkle', rec?.source === 'ai' ? 'Volver a generar con IA' : 'Generar con IA', 'ly-ai', { id }));

let lyricSheetToken = 0;
async function openLyricsSheet(id) {
  const t = S.tracks.get(id);
  if (!t) return;
  const token = ++lyricSheetToken;
  const job = jobs.get(id);
  const rec = await lyricsSoon(id);
  const parsed = rec ? parseLRC(rec.lrc || rec.plain) : null;
  let body;
  if (job) body = `<p class="note">${job.kind === 'search' ? 'Buscando la letra…' : 'Generando la letra con IA…'}</p>`;
  else if (rec?.instrumental) body = '<p class="note">Instrumental: esta canción no tiene letra.</p>';
  else if (parsed) body = `<p class="pad" style="white-space:pre-wrap;line-height:1.5;margin:0">${esc(parsed.plain)}</p><p class="note" style="margin-bottom:8px">${esc(sourceText(rec))}</p>`;
  else body = '<p class="note">Esta canción aún no tiene letra.</p>';
  const html = `${sheetHead(t)}<div class="sheet-body">${body}<div class="sheet-sep"></div>
    ${sheetItem('search', parsed ? 'Buscar otra letra' : 'Buscar la letra', 'ly-search', { id })}
    ${aiItem(id, rec)}
    ${sheetItem('edit', parsed ? 'Editar la letra' : 'Escribir la letra', 'ly-edit', { id })}
    ${rec ? sheetItem('trash', 'Borrar la letra', 'ly-delete', { id }, 'danger') : ''}
  </div>`;
  if (token !== lyricSheetToken) return;
  openSheet(html, { kind: `lyrics-${id}` });
  lyricSheetId = id;
}

async function lyricsOptions(id = P.cur) {
  if (!id) return;
  const rec = await lyricsSoon(id);
  const synced = rec && (rec.lrc || rec.words);
  const off = rec?.offset || 0;
  const t = S.tracks.get(id);
  const heard = !!rec?.words;
  openSheet(`${sheetHead(t)}<div class="sheet-body">
    ${vzDoubt(t) && !RV.on ? sheetItem('check', 'La letra está bien', 'ly-trust', { id }, '', `${vzWhy(t)}. Si es la suya, Onda deja de dudar`) : ''}
    ${sheetItem('aa', 'Estilo de la letra', 'subs-open', {}, '', 'Formato, tamaño, color y fondo')}
    ${rec && !rec.instrumental ? sheetItem('voice', heard ? 'Volver a ajustar a la voz' : 'Ajustar a la voz', 'ly-fit', { id }, '', heard ? 'Ya está ajustada, palabra por palabra' : 'Onda escucha la canción y pone cada palabra en su momento') : ''}
    ${synced ? sheetItem('clock', 'Cuadrar con la música', 'ly-sync', { id }, '', 'Toca la línea que esté sonando y se ajusta toda la letra') : ''}
    ${sheetItem('search', rec ? 'Buscar otra letra' : 'Buscar la letra', 'ly-search', { id })}
    ${aiItem(id, rec)}
    ${sheetItem('edit', rec ? 'Editar la letra' : 'Escribir la letra', 'ly-edit', { id })}
    ${synced ? sheetItem('clock', `Adelantar la letra 0,5 s${off ? ` (ahora ${off > 0 ? '+' : ''}${nf1.format(off)} s)` : ''}`, 'ly-offset', { id, d: 0.5 }) : ''}
    ${synced ? sheetItem('clock', 'Retrasar la letra 0,5 s', 'ly-offset', { id, d: -0.5 }) : ''}
    ${rec ? sheetItem('trash', 'Borrar la letra', 'ly-delete', { id }, 'danger') : ''}
  </div>`, { kind: 'ly-options' });
}

// ─── Compartir una canción ───
// La hoja y todo lo que hace están en share.js, que se carga la primera vez. Aquí, lo que le hace falta de la app.

let sharing = null;
let hushed = false; // la canción se ha parado para que se oiga la muestra del vídeo
const wallShots = new Map();
const shareKit = {
  esc, icon, openSheet, artHTML, hydrate: hydrateNow, segment: (...a) => segment(...a), toast: (...a) => toast(...a),
  kindOf: (t) => `${fileKind(t)} · ${fmtBytes(t.size || 0)}`,
  ios: IS_IOS,
  canShare: (() => { try { return !!navigator.canShare?.({ files: [new File([new Uint8Array(1)], 'a.jpg', { type: 'image/jpeg' })] }); } catch { return false; } })(),
  saved: () => S.settings.share || {},
  save(o) { S.settings.share = o; saveSettings(); },
  artist: artistOf,
  hue: (t) => hue(t.album || t.title || ''),
  color: (t) => (t.artId && artColors.get(t.artId)) || `hsl(${hue(t.album || t.title || '')} 45% 40%)`,
  art: async (t) => { const a = t.artId && await loadArt(t.artId, 'full'); return a ? a.blob('full') : null; },
  audio: (t) => audioOf(t, { ask: true }),
  lyrics: (id) => lyricsSoon(id),
  // A cuánto hay que poner el trozo para que suene como las demás canciones de la app.
  gain: (t) => (lvDue(t) || t.lv.no ? 1 : 10 ** (Math.min(4, LEVELS.mid[0] - t.lv.l) / 20)),
  // La letra de los versos es la que se haya elegido para el reproductor.
  face: {
    ready: async () => { const o = subsNow(); await faceReady(o); },
    now() {
      const o = subsNow();
      const own = (FONTS.find((f) => f[0] === (o.font || (styleOf(o.style).id === 'elegante' ? 'serif2' : ''))) || FONTS[0])[2];
      return !own || own.startsWith('var(') ? { weight: 800, caps: o.caps } : { family: own, weight: /Onda /.test(own) && !/rounded/.test(own) ? 400 : 700, caps: o.caps };
    },
  },
  wall() {
    if (!wallOn()) return null;
    const { kind } = S.settings.wall;
    if (kind === 'photo') { const src = wall.in.lastElementChild; const p = S.pics.wall; return src?.naturalWidth ? { src, x: p.x, y: p.y } : null; }
    const key = `${kind}|${palette(kind).join()}`;
    if (!wallShots.has(key)) { wallShots.clear(); wallShots.set(key, paintWall(kind, true, { colors: palette(kind) })); }
    return { src: wallShots.get(key), dark: true };
  },
  work: (job, data) => background().call('clip', { job, ...data }).catch(async (e) => { if (e.message !== 'bg') throw e; return (await import('./clip.js')).JOBS[job](data); }),
  music(on) {
    if (on) { if (hushed && audio.paused && P.cur) sound(true); hushed = false; } else if (!audio.paused) { hushed = true; sound(false); }
  },
};
async function shareSong(t, more = {}) {
  if (!t) return;
  try { sharing ||= await loadShare(); } catch (e) { console.warn(e); toast('Para compartir la primera vez hace falta conexión'); return; }
  await sharing.openShare(shareKit, t, { ...more, at: P.cur === t.id ? curTime() : null });
}

// ─── Estilo de la letra ───
// Arriba, una muestra que se mueve: la letra de la canción que suena o, si no hay, una frase de ejemplo.
const DEMO = [['Elige cómo quieres verla', 0.2], ['palabra por palabra', 2.7], ['al ritmo de tu música', 4.7], ['', 7.2], ['Y cámbiala cuando quieras', 9.6]];
const demo = { subs: null, lines: null, timer: 0, own: false, from: 0, len: 1, t0: 0 };

// La muestra no se vacía al cerrar: la hoja aún se está yendo y se vería cambiar de aspecto.
function stopDemo() { clearTimeout(demo.timer); demo.subs = null; }

async function showDemo() {
  const box = $('.subs-box');
  if (!box) return;
  const o = subsNow();
  await Promise.race([faceReady(o), sleep(500)]);
  if (!demo.subs) return;
  box.dataset.back = o.back;
  for (const k of ['--p1', '--p2']) box.style.setProperty(k, pl.style.getPropertyValue(k));
  demo.subs.show(demo.lines, o, { tint: coverTint(o.back) });
  tickDemo(true);
}

function tickDemo(first = false) {
  clearTimeout(demo.timer);
  if (!demo.subs?.units || !sheet) return;
  const live = !demo.own && !audio.paused && !switching; // al compás de la canción
  const at = live ? lyNow() : demo.from + (((performance.now() - demo.t0) / 1000) % demo.len);
  const jump = first || at < (demo.last ?? 0) || live !== demo.live;
  Object.assign(demo, { last: at, live });
  const wait = demo.subs.at(at, { force: jump, jump });
  demo.timer = setTimeout(tickDemo, document.hidden ? 1000 : clamp(Math.min(wait, live ? Infinity : demo.from + demo.len - at) * 1000 + 4, 20, live ? 1500 : 4000));
}

async function loadDemo() {
  const t = curTrack();
  const rec = t && await lyricsSoon(t.id, 1200).catch(() => null);
  let lines = rec && !rec.instrumental && t === curTrack() ? linesOf(rec, curDuration()) : null;
  demo.own = !lines;
  if (lines) { // en pausa se repiten las frases de por donde va
    const i = Math.max(0, lines.findIndex((l) => l.text && l.e > curTime()));
    const end = lines[Math.min(lines.length - 1, i + 5)];
    Object.assign(demo, { from: Math.max(0, lines[i].t - 0.5), len: Math.max(6, end.t - lines[i].t) });
  } else {
    lines = DEMO.map(([text, at], i) => { const e = (DEMO[i + 1]?.[1] ?? at + 2.6) - 0.15; return { t: at, e, text, k: text ? text.split(' ').map((w, n, a) => at + ((e - at) * n) / a.length) : [], sure: true }; });
    Object.assign(demo, { from: 0, len: 12.4 });
  }
  Object.assign(demo, { lines, t0: performance.now(), last: 0 });
}

async function subsSheet() {
  await loadDemo();
  const o = subsNow();
  const st = styleOf(o.style);
  const seg = (k, list, on) => `<div class="seg grow" data-k="${k}">${list.map(([v, html, label]) => `<button data-act="subs-set" data-v="${v}" class="${on === v ? 'on' : ''}" aria-pressed="${on === v}"${label ? ` aria-label="${label}"` : ''}>${html}</button>`).join('')}</div>`;
  openSheet(`<div class="sheet-head"><div class="grow"><h3>Estilo de la letra</h3><p>Se aplica a todas las canciones</p></div><button class="btn small" data-act="subs-reset">Restablecer</button></div>
    <div class="subs-box" aria-hidden="true"><div class="p-lyrics subs-demo"></div></div>
    <div class="sheet-body subs-body">
      <div class="subs-grid" data-k="style">${STYLES.map((x) => `<button class="subs-tile${o.style === x.id ? ' on' : ''}" data-act="subs-set" data-v="${x.id}" aria-pressed="${o.style === x.id}" aria-label="${x.name}">${specimen(x)}</button>`).join('')}</div>
      <div class="group-title">Tamaño</div>
      <div class="group"><div class="cell">${seg('size', SIZES.map(([v, , label], i) => [v, `<span style="font-size:${13 + i * 4}px;font-weight:700">A</span>`, label]), o.size)}</div></div>
      <div class="group-title">Tipo de letra</div>
      <div class="chips" data-k="font">${FONTS.map(([v, name, css]) => `<button class="chip${o.font === v ? ' on' : ''}" data-act="subs-set" data-v="${v}" aria-pressed="${o.font === v}"${css ? ` style='font-family:${css}'` : ''}>${name}</button>`).join('')}</div>
      <div class="group-title" style="margin-top:10px">Color</div>
      <div class="chips dots" data-k="color">${COLORS.map(([v, name]) => `<button class="dot${v ? '' : ' auto'}${o.color === v ? ' on' : ''}" data-act="subs-set" data-v="${v}" aria-pressed="${o.color === v}" aria-label="${name}" style="${dotInk(v, o.back)}">${v === 'cover' ? icon('disc') : v ? '' : 'Auto'}</button>`).join('')}</div>
      <div class="group-title" style="margin-top:10px">Colocación</div>
      <div class="group">
        <div class="cell">${seg('align', [['left', 'Izquierda'], ['center', 'Centro'], ['right', 'Derecha']], o.align || (st.kind === 'stage' ? 'center' : 'left'))}</div>
        <label class="cell"><span class="grow">Todo en mayúsculas</span><span class="switch"><input type="checkbox" switch data-subs="caps"${o.caps ? ' checked' : ''}><span></span></span></label>
      </div>
      <div class="group-title">Fondo</div>
      <div class="group"><div class="cell">${seg('back', BACKS, o.back)}</div></div>
      <div class="group-title">A tiempo</div>
      <div class="group"><div class="cell"><span class="grow">Adelantar todas las letras<small>Por si van siempre tarde o pronto, por ejemplo con auriculares Bluetooth.</small></span>
        <span class="step"><button data-act="subs-shift" data-d="-0.1" aria-label="Menos">${icon('minus')}</button><b>${shiftText(o.shift)}</b><button data-act="subs-shift" data-d="0.1" aria-label="Más">${icon('plus')}</button></span></div></div>
    </div>`, { kind: 'subs', onClose: stopDemo });
  stopDemo();
  demo.subs = new Subs($('.subs-demo'));
  const body = $('.subs-body');
  const on = $('.subs-tile.on', body);
  if (on) body.scrollTop = on.offsetTop - body.offsetTop - 100;
  showDemo();
}
// Los colores se enseñan como se van a ver: sobre blanco, más oscuros.
const dotInk = (v, back) => (v ? `background:${inkOf(v, back, coverTint(back))}${back === 'white' ? ';color:#fff' : ''}` : '');
const shiftText = (n) => (n ? `${n > 0 ? '+' : ''}${nf1.format(n)} s` : '0 s');

function setSubs(change) {
  S.settings.subs = { ...S.settings.subs, ...change };
  saveSettings();
  const o = subsNow();
  const st = styleOf(o.style);
  for (const b of $$('[data-act="subs-set"]', sheet?.el)) {
    const k = b.parentElement.dataset.k;
    const on = b.dataset.v === (k === 'align' ? o.align || (st.kind === 'stage' ? 'center' : 'left') : o[k]);
    b.classList.toggle('on', on);
    if (k === 'color') b.style.cssText = dotInk(b.dataset.v, o.back);
    b.setAttribute('aria-pressed', on);
  }
  const caps = $('[data-subs="caps"]');
  if (caps) caps.checked = !!o.caps;
  const n = $('.step b');
  if (n) n.textContent = shiftText(o.shift);
  if ('style' in change || !sheet) NAV.stacks[NAV.tab].forEach((e) => { if (e.v === 'settings') e.stale = true; });
  if (demo.subs) showDemo();
  if (playerOpen && lyricsMode) renderLyrics();
}

// ─── Letra a pantalla completa ───
let lyFull = false;
function setFullLyrics(on) {
  if (lyFull === on) return;
  lyFull = on;
  $('.p-inner').classList.toggle('ly-full', on);
  document.body.classList.toggle('ly-wide', on);
  $('.p-shrink').hidden = !on;
  if (!lyricsMode || !playerOpen) return;
  if (!calm() && !document.hidden) for (const el of on ? [lyBox] : [lyBox, $('.p-seek'), $('.p-controls'), $('.p-foot')]) fade(el, 0, 1, 240);
  subs.measure();
  syncLyrics(true, true);
}

function queueSheet() {
  const t = curTrack();
  if (!t) return;
  const upNext = P.upNext.map((id) => S.tracks.get(id)).filter(Boolean);
  const after = [];
  for (let i = P.idx + 1; i < P.ctx.length; i++) { const x = S.tracks.get(P.ctx[i]); if (x) after.push([i, x]); }
  const row = (x, extra, act, data) => `<div class="row" data-act="${act}" data-id="${x.id}" ${data}>${artHTML(x)}<div class="meta"><div class="t1"><span>${esc(x.title)}</span></div><div class="t2"><span>${esc(artistOf(x))}</span></div></div>${extra}</div>`;
  const nextRow = ([i, x]) => row(x, '', 'q-play', `data-i="${i}"`);
  openSheet(`<div class="sheet-head"><div class="grow"><h3>Cola</h3><p>${P.shuffle ? 'Aleatorio activado' : 'En orden'}${P.repeat !== 'off' ? (P.repeat === 'one' ? ', repitiendo esta canción' : ', repitiendo') : ''}</p></div></div>
    <div class="sheet-body">
      <div class="q-label">Sonando</div>
      <div class="list">${row(t, '', 'sheet-cancel', '')}</div>
      ${upNext.length ? `<div class="section-head" data-k="q-head" style="margin:16px 16px 4px"><span class="q-label" style="margin:0">En tu cola</span><button data-act="q-clear" style="font-size:15px">Vaciar</button></div>
        <div class="list" data-k="q-list">${upNext.map((x, i) => row(x, `<button class="icon-btn more" data-act="q-remove" data-i="${i}" aria-label="Quitar de la cola">${icon('close')}</button>`, 'q-play-up', `data-i="${i}"`)).join('')}</div>` : ''}
      ${after.length ? `<div class="q-label" data-k="q-label">${P.ctxName ? `A continuación de ${esc(P.ctxName)}` : 'A continuación'}</div>
        ${after.length > 40 ? longList({ count: after.length, h: ROW, row: (i) => nextRow(after[i]) }) : `<div class="list" data-k="q-after">${after.map(nextRow).join('')}</div>`}` : ''}
      ${!upNext.length && !after.length ? '<p class="note">No hay más canciones en la cola.</p>' : ''}
    </div>`, { kind: 'queue' });
}

function sortSheet() {
  openSheet(`<div class="sheet-head"><div class="grow"><h3>Ordenar canciones</h3></div></div><div class="sheet-body">
    ${Object.entries(SORTS).map(([k, l]) => sheetItem(S.settings.songSort === k ? 'check' : '', l, 'set-sort', { sort: k }, '', '', S.settings.songSort === k)).join('')}
  </div>`, { pop: 'menu' });
}

function collectionMenu(kind, key) {
  let ids = [];
  let name = '';
  if (kind === 'album') { const a = S.albums.get(key); if (!a) return; ids = a.ids; name = a.name; }
  if (kind === 'artist') { const a = S.artists.get(key); if (!a) return; ids = a.ids; name = a.name; }
  if (kind === 'kind') { const g = S.genres.get(key); if (!g) return; ids = g.ids; name = g.name; }
  collectionIds = ids;
  openSheet(`<div class="sheet-head"><div class="grow"><h3>${esc(name)}</h3><p>${plural(ids.length, 'canción', 'canciones')}</p></div></div><div class="sheet-body">
    ${sheetItem('play-next', 'Reproducir a continuación', 'col-next')}
    ${sheetItem('queue', 'Añadir a la cola', 'col-queue')}
    ${sheetItem('list-plus', 'Añadir a una lista', 'col-playlist')}
    ${ids.length > 1 ? sheetItem('select', 'Elegir canciones', 'col-pick', { v: kind === 'kind' ? 'genre' : kind, key }) : ''}
    ${kind === 'artist' ? sheetItem('wave', 'Tipo de música', 'col-kind', {}, '', kindsOf(ids)) : ''}
    ${kind === 'kind' && key ? photoItems(`kind:${key}`) : ''}
    ${kind === 'album' ? sheetItem('trash', 'Eliminar el álbum de la biblioteca', 'col-delete', {}, 'danger') : ''}
  </div>`, { pop: 'menu' });
}
let collectionIds = [];
// Lo que se puede hacer con la foto de un tipo de música o de una lista.
const photoItems = (key) => (S.pics[key]
  ? sheetItem('photo', 'Cambiar la foto', 'pic-pick', { key }) + sheetItem('move', 'Encuadrar la foto', 'pic-fit', { key }) + sheetItem('close', 'Quitar la foto', 'pic-drop', { key })
  : sheetItem('photo', 'Poner una foto', 'pic-pick', { key }));
// Los tipos de unas canciones, del que más al que menos.
const kindsOf = (ids) => [...new Set(ids.map((id) => kindOf(S.tracks.get(id))))].map((k) => genre(k).name).slice(0, 3).join(', ');

// Elegir a mano el tipo de una o varias canciones.
const KIND_WHY = { artist: 'por quién la canta', title: 'por su título', tag: 'por los datos del archivo', web: 'por lo que dicen los catálogos de música', ear: 'por cómo suena', lang: 'por el idioma', mine: 'por otras de este artista que has puesto ahí' };
let kindIds = [];
function kindSheet(ids) {
  kindIds = ids;
  const list = ids.map((id) => S.tracks.get(id)).filter(Boolean);
  if (!list.length) return;
  const [t] = list;
  const now = list.every((x) => kindOf(x) === kindOf(t)) ? kindOf(t) : null;
  const mine = list.some((x) => x.kind);
  const why = list.length > 1 ? plural(list.length, 'canción', 'canciones') : t.kind ? 'Lo has elegido tú' : t.gen?.k ? `Onda la ha puesto en ${genre(t.gen.k).name}${KIND_WHY[t.gen.by] ? ` ${KIND_WHY[t.gen.by]}` : ''}` : 'Onda aún no sabe de qué tipo es';
  openSheet(`<div class="sheet-head"><div class="grow"><h3>${list.length > 1 ? 'Tipo de música' : esc(t.title)}</h3><p>${why}</p></div></div><div class="sheet-body">
    ${mine ? sheetItem('sparkle', 'Que lo decida Onda', 'kind-set', { kind: '' }) : ''}
    <div class="kind-pick">${[...GENRES.values()].map((g) => `<button class="kind${now === g.id ? ' on' : ''}" data-act="kind-set" data-kind="${g.id}" style="--c:${g.color}">${wave(g)}<span class="k1">${esc(g.short)}</span></button>`).join('')}</div>
  </div>`, { kind: 'kind' });
}

function playlistMenu(id) {
  const p = S.playlists.get(id);
  if (!p) return;
  openSheet(`<div class="sheet-head"><div class="grow"><h3>${esc(p.name)}</h3><p>${plural(p.ids.length, 'canción', 'canciones')}</p></div></div><div class="sheet-body">
    ${sheetItem('plus', 'Añadir canciones', 'pl-add', { id })}
    ${p.ids.length > 1 ? sheetItem('text', 'Ordenar canciones', 'pl-edit', { id }) : ''}
    ${p.ids.length > 1 ? sheetItem('select', 'Elegir canciones', 'col-pick', { v: 'playlist', key: id }) : ''}
    ${p.ids.length ? sheetItem('play-next', 'Reproducir a continuación', 'pl-next', { id }) : ''}
    ${photoItems(`list:${id}`)}
    ${sheetItem('edit', 'Cambiar el nombre', 'pl-rename', { id })}
    ${sheetItem('trash', 'Eliminar la lista', 'pl-delete', { id }, 'danger')}
  </div>`, { pop: 'menu' });
}

let pickSel = new Set();
let pickPid = null;
function songPicker(pid) {
  const p = S.playlists.get(pid);
  if (!p) return;
  pickPid = pid;
  pickSel = new Set();
  const mine = new Set(p.ids);
  const songs = sortedSongs('added').filter((t) => !mine.has(t.id));
  const rows = (list) => (list.length ? longList({
    count: list.length,
    h: ROW,
    row: (i) => {
      const t = list[i];
      return `<div class="row check${pickSel.has(t.id) ? ' on' : ''}" data-act="pick-toggle" data-id="${t.id}">${artHTML(t)}<div class="meta"><div class="t1"><span>${esc(t.title)}</span></div><div class="t2"><span>${esc(artistOf(t))}</span></div></div><span class="tick">${icon('check')}</span></div>`;
    },
  }) : `<p class="note">${songs.length ? 'No hay canciones con ese nombre.' : 'Todas tus canciones ya están en esta lista.'}</p>`);
  const el = openSheet(`<div class="sheet-head"><div class="grow"><h3>Añadir a «${esc(p.name)}»</h3><p id="pick-count">Elige canciones</p></div>
      <button class="btn small primary" data-act="pick-done">Añadir</button></div>
    <div class="pad" style="padding-bottom:4px"><label class="search-field">${icon('search')}<input id="pick-q" type="search" placeholder="Buscar" autocomplete="off"></label></div>
    <div class="sheet-body tall"><div id="pick-list">${rows(songs)}</div></div>`);
  $('#pick-q', el).addEventListener('input', (ev) => {
    const words = fold(ev.target.value).trim().split(/\s+/).filter(Boolean);
    const box = $('#pick-list', el);
    const body = $('.sheet-body', el);
    morph(box, rows(words.length ? songs.filter((t) => { const s = trackSearchText(t); return words.every((w) => s.includes(w)); }) : songs));
    body.scrollTop = 0;
    mountLists(box, hydrateNow, body);
  });
}

// ═════════════════════════ Elegir varias canciones ═════════════════════════
// Se entra desde el menú de una canción, de un álbum o de una lista, o con «Elegir» encima de las canciones. Al tocarlas ya no suenan: se marcan, y
// arrastrando el dedo por los círculos se marcan muchas. Abajo, en el sitio de las pestañas, sale lo que se puede hacer con todas. Es cosa de la
// pantalla en la que se empieza: al salir de ella, se acaba.

const picksEl = $('#picks');

// Las que marca «Todas»: las que hay en la pantalla.
function pickable() {
  const { e } = pick;
  if (e.v === 'search') return [...new Set([...e.lists.values()].flatMap((l) => l.ids))];
  if (e.v === 'find') return e.hits || [];
  const L = ['v', 'lib', 'alone'].map((k) => e.lists.get(k)).find(Boolean);
  return L ? L.ids : [...new Set($$('.row.track', e.el).map((r) => r.dataset.id))];
}
const pickTitle = () => (pick.ids.size ? plural(pick.ids.size, 'elegida', 'elegidas') : 'Elige canciones');
const picked = () => [...pick.ids].filter((id) => S.tracks.has(id));

// e: en qué pantalla; si no es la que se ve, se abre. id: la primera.
function startPick(e, id = null) {
  if (pick || !e) return;
  pick = { e, ids: new Set(id ? [id] : []) };
  document.documentElement.classList.add('picking');
  picksEl.hidden = false;
  paintPicks();
  if (shown === e) refresh(); else go(e);
  syncHistory();
  tick(8);
  if (calm()) fade(picksEl, 0, 1, 140); else spring(picksEl, { y: [14, 0], o: [0, 1] }, SPRING.menu);
}
function dropPick() {
  const { e } = pick;
  pick = null;
  e.stale = true;
  document.documentElement.classList.remove('picking');
  picksEl.hidden = true;
  if (!calm()) fade($('#tabs'), 0.3, 1, 180);
}
function endPick() {
  if (!pick) return;
  dropPick();
  if (shown?.stale) refresh();
  syncHistory();
}

function flipPick(id) {
  if (pick.ids.has(id)) pick.ids.delete(id); else pick.ids.add(id);
  tick(6);
  markPicks();
}
// Pone al día los círculos que se ven, cuántas van y los botones de abajo.
function markPicks() {
  for (const r of $$('.row.track', pick.e.el)) r.classList.toggle('on', pick.ids.has(r.dataset.id));
  bar.title.textContent = pickTitle();
  paintPicks();
}
function paintPicks() {
  const ids = picked();
  const none = !ids.length;
  const favs = !none && ids.every((id) => S.tracks.get(id).favorite);
  const list = [['sel-list', 'list-plus', 'Lista'], ['sel-queue', 'queue', 'Cola'], ['sel-fav', favs ? 'heart-fill' : 'heart', 'Favoritas'], ['sel-kind', 'wave', 'Tipo'], ['sel-drop', 'trash', pick.e.v === 'playlist' ? 'Quitar' : 'Borrar']];
  morph(picksEl, list.map(([act, ic, label]) => `<button data-act="${act}" data-k="${act}"${none ? ' disabled' : ''}>${icon(ic)}<span>${label}</span></button>`).join(''));
  const all = pick.e.lists ? pickable() : [];
  $('#bar-all').textContent = all.length && all.every((id) => pick.ids.has(id)) ? 'Ninguna' : 'Todas';
}

async function favMany(ids) {
  const list = ids.map((id) => S.tracks.get(id)).filter(Boolean);
  const on = list.some((t) => !t.favorite);
  const some = list.filter((t) => !!t.favorite !== on);
  for (const t of some) Object.assign(t, { favorite: on, favAt: on ? Date.now() : 0 });
  if (some.some((t) => t.id === P.cur)) updateFav(true);
  toast(on ? `${plural(some.length, 'canción', 'canciones')} más en Favoritas` : `${some.length === 1 ? 'Quitada' : `${nf.format(some.length)} quitadas`} de Favoritas`, { ms: 2200 });
  await DB.batch(['tracks'], (s) => some.forEach((t) => s('tracks').put(t)));
}

// Arrastrando por los círculos se marcan (o se quitan) todas las que quedan entre medias. Cerca del borde, la lista avanza sola.
function dragPicks() {
  let g = null;
  const rowAt = (x, y) => { const r = document.elementFromPoint(x, y)?.closest?.('.row.track'); return r && g && r.dataset.list === g.list ? r : null; };
  const reach = () => {
    const r = rowAt(g.x, g.y);
    const to = r ? g.order.indexOf(r.dataset.id) : -1;
    if (to < 0 || to === g.to) return;
    g.to = to;
    const ids = new Set(g.before);
    for (let k = Math.min(g.from, to); k <= Math.max(g.from, to); k++) if (g.add) ids.add(g.order[k]); else ids.delete(g.order[k]);
    pick.ids = ids;
    tick(4);
    markPicks();
  };
  const roll = () => {
    if (!g) return;
    const top = bar.el.offsetHeight + 60;
    const low = window.innerHeight - 170;
    const by = g.y < top ? g.y - top : g.y > low ? g.y - low : 0;
    if (g.on && by) { window.scrollBy(0, clamp(by / 5, -16, 16)); reach(); }
    g.raf = requestAnimationFrame(roll);
  };
  const end = () => { if (g) cancelAnimationFrame(g.raf); g = null; };
  view.addEventListener('pointerdown', (ev) => {
    end();
    const row = pick && ev.isPrimary && ev.target.closest('.tick')?.closest('.row.track');
    if (!row) return;
    const { id, list } = row.dataset;
    const main = ['v', 'lib', 'alone'].includes(list);
    const order = main ? pickable() : pick.e.lists.get(list)?.ids || [];
    const from = order.indexOf(id);
    if (from < 0) return;
    g = { list, order, from, to: from, add: !pick.ids.has(id), before: new Set(pick.ids), x: ev.clientX, y: ev.clientY, on: false, raf: 0 };
    g.raf = requestAnimationFrame(roll);
  });
  window.addEventListener('pointermove', (ev) => {
    if (!g || !ev.isPrimary) return;
    Object.assign(g, { x: Math.min(ev.clientX, window.innerWidth - 24), y: ev.clientY });
    if (!g.on) { const r = rowAt(g.x, g.y); g.on = !!r && r.dataset.id !== g.order[g.from]; } // hasta la fila de al lado es un toque normal
    if (g.on) reach();
  });
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

// ═════════════════════════ Acciones ═════════════════════════

async function toggleFavorite(id) {
  const t = S.tracks.get(id);
  if (!t) return;
  t.favorite = !t.favorite;
  t.favAt = t.favorite ? Date.now() : 0;
  tick(t.favorite ? 12 : 6);
  if (P.cur === id) updateFav(true);
  toast(t.favorite ? 'Añadida a Favoritas' : 'Quitada de Favoritas', { ms: 1600 });
  renderGlide(topEntry().v === 'favorites' && !t.favorite ? [id] : []);
  await DB.put('tracks', t);
}

// Carátulas que ya no usa ninguna canción.
function forgetArts(ids) {
  for (const id of ids) {
    artColors.delete(id);
    artCache.get(id)?.free();
    artCache.delete(id);
    midQueue.delete(id);
  }
  saveArtColors();
}

async function deleteTracks(ids) {
  if (S.folder) await folderIndex();
  const wasPlaying = !resting();
  const curGone = ids.includes(P.cur);
  const arts = new Set();
  const gone = new Set();
  // Primero desaparecen de la app, todas a la vez; después se borran del almacén en una sola operación.
  for (const id of ids) {
    const t = S.tracks.get(id);
    if (!t) continue;
    gone.add(id);
    dropFromQueue(id);
    S.tracks.delete(id);
    if (S.keys.get(t.key) === id) S.keys.delete(t.key);
    lyricsMem.delete(id);
    pendingSaves.delete(t);
    tellLyrics(id, null);
    if (F.ix) F.ix.drop[t.key] = 1; // si el archivo sigue en la carpeta vinculada, que no vuelva a entrar solo
    if (t.artId) arts.add(t.artId);
  }
  rebuild();
  const lists = [...S.playlists.values()].filter((p) => p.ids.some((id) => gone.has(id)));
  for (const p of lists) p.ids = p.ids.filter((id) => !gone.has(id));
  for (const t of S.tracks.values()) arts.delete(t.artId); // carátulas que ya no usa ninguna canción
  forgetArts(arts);
  await DB.batch(['tracks', 'files', 'lyrics', 'playlists', 'art', 'kv'], (s) => {
    for (const id of gone) { s('tracks').delete(id); s('files').delete(id); s('lyrics').delete(id); s('kv').delete(earKey(id)); }
    for (const p of lists) s('playlists').put(p);
    for (const id of arts) { s('art').delete(id); s('art').delete(THUMB + id); }
  });
  if (S.folder) {
    const ix = await folderIndex();
    for (const f of Object.values(ix.files)) if (gone.has(f.id)) delete f.id;
    saveFolder();
    folderChanged();
  }
  if (curGone) {
    const nextId = P.upNext[0] || P.ctx[P.idx + 1] || P.ctx[0];
    if (nextId && S.tracks.has(nextId)) {
      if (P.upNext[0] === nextId) { P.upNext.shift(); P.fromQueue = true; } else { P.idx = P.ctx.indexOf(nextId); P.fromQueue = false; }
      await loadAndPlay(nextId, { autoplay: wasPlaying });
    } else stopPlayer();
  }
  renderGlide(ids);
  saveQueueSoon();
}

// Vuelve a pintar haciendo que las filas se deslicen a su nuevo sitio (gone: las que desaparecen; fresh: las nuevas entran con un fundido).
function renderGlide(gone = [], fresh = false) {
  if (playerOpen || calm() || document.hidden || isBusy() || !shown?.el?.isConnected) { render(); return; }
  staleAll();
  const rows = () => $$('.row[data-id]', shown.el).map((r) => [r, r.getBoundingClientRect()]).filter(([, b]) => b.bottom > 0 && b.top < window.innerHeight);
  const key = (r) => `${r.dataset.act}|${r.dataset.list || ''}|${r.dataset.id}`;
  const before = new Map();
  for (const [r, b] of rows()) {
    before.set(key(r), b.top);
    if (!gone.includes(r.dataset.id) || !r.matches('.track, [data-act="open-playlist"]')) continue;
    const ghost = r.cloneNode(true);
    ghost.classList.add('flyer');
    ghost.classList.remove('pressed');
    Object.assign(ghost.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px`, opacity: 0 });
    document.body.append(ghost);
    spring(ghost, { x: [0, -60], o: [1, 0] }, { response: 0.26, damping: 1 }).then(() => ghost.remove());
  }
  const y = window.scrollY;
  refresh();
  if (Math.abs(window.scrollY - y) > 1) return;
  for (const [r, b] of rows()) {
    const top = before.get(key(r));
    if (top === undefined) { if (fresh) fade(r, 0, 1, 240, 70); } else if (Math.abs(top - b.top) > 1) spring(r, { y: [top - b.top, 0] }, fresh ? SPRING.page : SPRING.snap);
  }
}

// Abre (open), cierra (shut), alarga (more) o acorta (less) un apartado de Inicio. change es lo que lo cambia de verdad.
// El contenido no se mueve: se descubre o se tapa justo por donde pasa el apartado de abajo, como con una persiana. Todo son
// transformaciones: la caja (.sec-body) se desplaza y lo de dentro (.sec-in) se desplaza lo mismo al revés.
function glide(change, key, how) {
  const root = shown.el;
  if (playerOpen || calm() || document.hidden || isBusy()) { change(); return; }
  const top = (n) => n.getBoundingClientRect().top;
  const part = (c) => $(`[data-k="h-${key}"] .${c}`, root);
  const tall = () => (part('sec-body')?.offsetHeight || 0) + (part('sec-foot')?.offsetHeight || 0);
  const sel = '.sec, .sec-foot, .home-foot';
  const before = new Map($$(sel, root).map((n) => [n, top(n)]));
  const closing = how === 'shut' || how === 'less';
  const h0 = tall();
  const ghosts = closing ? [part('sec-body'), how === 'shut' && part('sec-foot')].filter(Boolean) : [];
  const at0 = ghosts.map((g) => [top(g) - top(root), g.offsetHeight]);
  for (const g of ghosts) g.remove(); // los de antes hacen de persiana mientras se cierra
  change();
  const now = part('sec-body');
  const d = tall() - h0; // lo que se mueve lo de abajo
  if (Math.abs(d) < 2) return;
  const k = sample(SPRING.page, (p) => p);
  const slide = (el, from, to, o = null) => run(el, { frames: k.frames.map((p) => ({ transform: tf(0, lerp(from, to, p)), ...(o ? { opacity: clamp(lerp(o[0], o[1], p)) } : {}) })), duration: k.duration });
  ghosts.forEach((g, i) => { Object.assign(g.style, { position: 'absolute', left: 0, right: 0, top: `${at0[i][0]}px`, height: `${at0[i][1]}px`, zIndex: 1, pointerEvents: 'none', transform: tf(0, d) }); root.append(g); });
  const box = closing ? ghosts[0] : now;
  const inside = box.firstElementChild;
  box.classList.add('rolling');
  if (closing) inside.style.transform = tf(0, -d);
  if (closing && now) now.style.visibility = 'hidden'; // es igual que lo de encima: que no se vea doble
  const foot = closing ? ghosts[1] : how === 'open' && part('sec-foot');
  if (foot) { if (closing) foot.style.opacity = 0; slide(foot, closing ? 0 : -d, closing ? d : 0, closing ? [1, -1] : [-1, 1]); }
  Promise.all([slide(box, closing ? 0 : -d, closing ? d : 0), slide(inside, closing ? 0 : d, closing ? -d : 0)]).then(() => {
    box.classList.remove('rolling');
    if (!closing) return;
    ghosts.forEach((g) => g.remove());
    if (now) now.style.visibility = '';
  });
  const moving = new Set();
  for (const [n, was] of before) {
    if (!n.isConnected || ghosts.includes(n)) continue;
    const by = was - top(n);
    if (Math.abs(by) < 1 || Math.min(was, was - by) > window.innerHeight) continue;
    moving.add(n);
    if (!moving.has(n.parentElement.closest(sel))) slide(n, by, 0); // si se mueve lo que lo contiene, ya va con él
  }
  const peek = how === 'shut' && part('peek');
  if (peek) fade(peek, 0, 1, 260);
}

// La dirección de un álbum o de un artista es su propio nombre: si cambia, lo que lo está enseñando lo sigue.
const keysOf = (t) => [['album', albumKeyOf(t)], ...whoOf(t).map((n) => ['artist', artistKeyOf(n)])];
function followNames(before) { // before: [[canción, sus claves de antes]]
  const all = { album: S.albums, artist: S.artists };
  const moved = (type, key) => {
    if (!all[type] || all[type].has(key)) return null;
    for (const [t, keys] of before) {
      if (!keys.some(([k, x]) => k === type && x === key)) continue;
      const to = keysOf(t).find(([k, x]) => k === type && all[type].has(x));
      if (to) return to[1];
    }
    return null;
  };
  for (const st of Object.values(NAV.stacks)) for (const e of st) { const to = moved(e.v, e.key); if (to) e.key = to; }
  const to = P.ctxRef && moved(P.ctxRef.type, P.ctxRef.key);
  if (!to) return;
  P.ctxRef = { ...P.ctxRef, key: to };
  P.ctxName = all[P.ctxRef.type].get(to).name;
  paintContext();
  saveQueueSoon();
}

async function saveInfo(id, data) {
  const t = S.tracks.get(id);
  if (!t) return;
  const before = `${t.title}|${t.artist}`;
  const was = [[t, keysOf(t)]];
  t.title = data.title.trim() || t.title;
  t.artist = data.artist.trim();
  t.album = data.album.trim();
  t.albumArtist = data.albumArtist.trim();
  if (data.kind) t.kind = data.kind; else if (t.kind) { delete t.kind; if (t.gen) t.gen.h = 0; }
  t.year = parseInt(data.year, 10) || null;
  t.trackNo = parseInt(data.trackNo, 10) || null;
  t.edited = true; // lo que escribes aquí manda sobre las etiquetas del archivo
  delete t.was;
  rebuild();
  followNames(was);
  await DB.put('tracks', t);
  soonKinds(400);
  toast('Información guardada');
  if (P.cur === id) { updatePlayerUI(); updateMini(); setMediaSession(t); }
  if (before !== `${t.title}|${t.artist}` && (noLyrics(t) || t.lyAI)) {
    delete t.vozNo;
    t.lyV = 0; // con el nombre corregido puede que ahora sí aparezca
    if (t.lyrics === 'notfound') t.lyrics = 'none';
    await DB.put('tracks', t);
    if (S.settings.autoLyrics) findFor(t, 1).catch(() => {});
  }
}

const pluck = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined && o[k] !== null && o[k] !== '').map((k) => [k, o[k]]));
const COPY_TAGS = ['title', 'artist', 'album', 'albumArtist', 'genre', 'year', 'trackNo', 'discNo', 'edited', 'real', 'was', 'asIs', 'lyNo', 'lyMute', 'lyOk', 'kind'];
const COPY_SETTINGS = ['theme', 'lite', 'songSort', 'autoLyrics', 'autoAI', 'aiModel', 'aiLang', 'voice', 'subs', 'lyAwake', 'cleanup', 'cleanupName', 'brought', 'kinds', 'home', 'lib', 'name', 'topBy', 'wall', 'palettes', 'flow', 'even', 'level', 'soft', 'softLen', 'hi'];

// Todo menos el audio. names y prints (nombre y huella con los que sale cada canción) solo van cuando también sale la música.
async function backupData({ names = null, prints = {} } = {}) {
  const lyr = await DB.entries('lyrics');
  const keyOf = (id) => S.tracks.get(id)?.key;
  return {
    app: 'onda',
    version: 1,
    exportedAt: new Date().toISOString(),
    ...(names ? { full: true, settings: pluck(S.settings, COPY_SETTINGS) } : {}),
    tracks: allTracks().map((t) => ({
      key: t.key,
      ...pluck(t, [...COPY_TAGS, 'favorite', 'favAt', 'playCount', 'heard', 'lastPlayedAt', 'addedAt', 'lyrics', 'lyV']),
      ...(t.lyV ? { lyAt: t.lyAt } : {}),
      ...(names ? { as: names.get(t.id), print: prints[t.id] || undefined } : {}),
    })),
    lyrics: Object.fromEntries(lyr.filter(([id]) => keyOf(id)).map(([id, rec]) => [keyOf(id), rec])),
    playlists: [...S.playlists.values()].map((p) => ({ name: p.name, keys: p.ids.map(keyOf).filter(Boolean), createdAt: p.createdAt })),
    you: { name: S.settings.name || '', wall: S.settings.wall, palettes: S.settings.palettes },
    log: Object.fromEntries(Object.entries(await diary.all().catch(() => ({}))).map(([m, r]) => [m, { ...r, s: Object.fromEntries(Object.entries(r.s).filter(([id]) => keyOf(id)).map(([id, v]) => [keyOf(id), v])) }])),
    pics: await picsForCopy(),
  };
}
// Las fotos puestas a mano van dentro de la copia. Las de las listas, con el nombre de la lista: al recuperarla tendrá otro número.
async function picsForCopy() {
  const out = {};
  for (const [key, p] of Object.entries(S.pics)) {
    const rec = await DB.get('art', p.a).catch(() => null);
    const list = key.startsWith('list:') ? S.playlists.get(key.slice(5)) : null;
    if (rec?.full && (list || !key.startsWith('list:'))) out[list ? `list:${list.name}` : key] = { x: p.x, y: p.y, z: p.z, jpg: await blobToDataURL(rec.full) };
  }
  return out;
}
// Lo que ya se haya puesto aquí no se cambia.
async function picsFromCopy(data) {
  for (const [name, v] of Object.entries(data.pics || {})) {
    const list = name.startsWith('list:') ? [...S.playlists.values()].find((p) => p.name === name.slice(5)) : null;
    const key = list ? `list:${list.id}` : name;
    if ((name.startsWith('list:') && !list) || S.pics[key] || !/^data:image\//.test(v.jpg)) continue;
    const ok = await setPhoto(key, await (await fetch(v.jpg)).blob(), { x: Number(v.x) || 0, y: Number(v.y) || 0, z: clamp(Number(v.z) || 1, 1, FACE_ZOOM) });
    if (ok && key === 'me') await saveFace();
  }
  const { you } = data;
  if (you?.name && !S.settings.name) setName(you.name);
  if (you?.wall && !S.settings.wall) S.settings.wall = you.wall;
  S.settings.palettes = { ...you?.palettes, ...S.settings.palettes };
  knownWall();
  saveSettings();
  await applyWall();
}

async function exportBackup() {
  const name = `onda-copia-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([JSON.stringify(await backupData())], name, { type: 'application/json' });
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

async function readCopy(file) {
  try {
    const data = JSON.parse(await file.text());
    return data?.app === 'onda' ? data : null;
  } catch { return null; }
}

async function importBackup(file) {
  const data = await readCopy(file);
  if (!data) { toast('El archivo no es una copia de Onda'); return; }
  await useCopy(data);
}
const useCopy = (data, only) => applyCopy(data, only).catch((e) => { console.warn('Copia:', e); toast('No se ha podido recuperar la copia entera. Inténtalo otra vez', { ms: 4500 }); });

// Al elegir una carpeta con música, si dentro está la copia de Onda se recupera también. La misma copia no se aplica dos
// veces, porque desharía lo que se haya cambiado después: la segunda vez, solo cuenta para las canciones que acaban de entrar.
async function copyAmong(files, fresh) {
  const copies = [];
  for (const f of files) if (/^onda.*\.json$/i.test(f.name) && f.size < 1e8) copies.push(await readCopy(f));
  const data = copies.filter(Boolean).sort((a, b) => String(b.exportedAt).localeCompare(String(a.exportedAt)))[0];
  if (!data) return;
  const again = (S.settings.copies || []).includes(data.exportedAt);
  if (!again || fresh.size) await useCopy(data, again ? fresh : null);
}
function knowCopy(at) {
  if (!at || S.settings.copies?.includes(at)) return;
  S.settings.copies = [...(S.settings.copies || []), at].slice(-20);
  saveSettings();
}

// only: aplicarla solo a estas canciones.
async function applyCopy(data, only = null) {
  const list = data.tracks || [];
  const songs = allTracks();
  if (songs.length > 40) toast('Recuperando listas y letras…', { ms: 60000 });
  const print = async (t) => { const f = await audioOf(t); return f ? btoa(await fingerprint(f)) : ''; };
  const found = await (await loadMove()).matchTracks(list, songs, print);
  const byKey = new Map([...found].map(([x, t]) => [x.key, t]));
  const mine = [...found].filter(([, t]) => !only || only.has(t.id));
  for (const [x, t] of mine) {
    Object.assign(t, pluck(x, COPY_TAGS));
    t.favorite = !!x.favorite || t.favorite;
    t.favAt = x.favAt || t.favAt;
    t.playCount = Math.max(t.playCount || 0, x.playCount || 0);
    t.heard = Math.max(heardOf(t), x.heard ?? (x.playCount || 0) * (t.duration || 0));
    t.lastPlayedAt = Math.max(t.lastPlayedAt || 0, x.lastPlayedAt || 0);
    t.addedAt = Math.min(t.addedAt || Infinity, x.addedAt || Infinity);
    if (!Number.isFinite(t.addedAt)) t.addedAt = Date.now();
    if (x.lyrics === 'notfound' && t.lyrics === 'none') t.lyrics = 'notfound';
    if (x.lyV && !t.lyV) Object.assign(t, { lyV: x.lyV, lyAt: x.lyAt ?? Infinity }); // en JSON, «nunca más» se queda en null
  }
  await DB.batch(['tracks'], (s) => mine.forEach(([, t]) => s('tracks').put(t)));
  for (const [x, t] of mine) {
    const rec = data.lyrics?.[x.key];
    if (rec && (data.full || t.lyrics !== 'found')) await setLyricsRec(t.id, rec);
  }
  let lists = 0;
  for (const p of data.playlists || []) {
    const ids = (p.keys || []).map((k) => byKey.get(k)?.id).filter(Boolean);
    const old = [...S.playlists.values()].find((x) => x.name === p.name);
    if (only && !ids.some((id) => only.has(id))) continue;
    if (old) {
      const all = new Set(ids);
      // Si la lista es la de la copia pero le faltaban canciones, se queda con su orden.
      if (old.ids.every((id) => all.has(id))) old.ids = only ? ids.filter((id) => only.has(id) || old.ids.includes(id)) : ids;
      else old.ids.push(...ids.filter((id) => !old.ids.includes(id) && (!only || only.has(id))));
      old.updatedAt = Date.now();
      await DB.put('playlists', old);
    } else if (only) continue; // se ha borrado después
    else await createPlaylist(p.name, ids);
    lists++;
  }
  if (data.full && data.settings && S.settings.icon && !S.settings.copies?.length) {
    Object.assign(S.settings, pluck(data.settings, COPY_SETTINGS));
    knownWall();
    if (S.settings.aiModel === 'cloud' && !groqKey) S.settings.aiModel = 'small'; // la clave no viaja en la copia
    if (S.settings.name) setName(S.settings.name);
    applyTheme();
    applyLite();
    if (!S.settings.autoLyrics && LY.run) stopLySearch();
  }
  if (!only) await picsFromCopy(data).catch((e) => console.warn('Fotos:', e));
  await logFromCopy(data, byKey, mine.map(([, t]) => t)).catch((e) => console.warn('Diario:', e));
  knowCopy(data.exportedAt);
  rebuild();
  render();
  soonKinds(800);
  const missing = list.length - found.size;
  toast(`Copia importada: ${plural(mine.length, 'canción', 'canciones')} y ${plural(lists, 'lista', 'listas')}${missing ? `. Faltan ${nf.format(missing)}: añádelas y vuelve a importar` : ''}`, { ms: 6000 });
}

// El diario de la copia, con los números que tienen aquí las canciones. De una anterior a la 3.0 solo se sabe cuánto se escuchó cada una.
async function logFromCopy(data, byKey, mine) {
  const months = {};
  if (data.log) {
    for (const [m, r] of Object.entries(data.log)) if (/^\d{4}-\d\d$/.test(m)) months[m] = { ...r, s: Object.fromEntries(Object.entries(r.s || {}).map(([k, v]) => [byKey.get(k)?.id, v]).filter(([id]) => id)) };
  } else if (Object.values(await diary.all()).every((r) => total(r) < 60)) { await diary.begin(mine, heardOf); }
  if (Object.keys(months).length) await diary.bring(months);
  RC.all = null;
}

async function wipeAll() {
  stopPlayer();
  cancelAI();
  stopLySearch();
  aligner.cancel();
  // Las fotos de los tipos y del fondo no son música: se quedan.
  for (const k of Object.keys(S.pics)) if (k.startsWith('list:')) delete S.pics[k];
  const mine = Object.values(S.pics).flatMap((p) => [p.a, THUMB + p.a]);
  const keep = await DB.getMany('art', mine).catch(() => []);
  for (const s of ['tracks', 'files', 'art', 'lyrics', 'playlists']) await DB.clear(s);
  await DB.batch(['art', 'kv'], (s) => { mine.forEach((k, i) => { if (keep[i]) s('art').put(keep[i], k); }); s('kv').put(S.pics, 'pics'); }).catch(() => {});
  for (const k of ['queue', 'pos', 'recent', 'artColors', 'mixes', IDBKeyRange.bound('ear:', 'ear:\uffff'), IDBKeyRange.bound('log:', 'log:\uffff')]) await DB.del('kv', k).catch(() => {});
  diary.key = '';
  Object.assign(MX, { day: '', list: [] });
  Object.assign(S.settings, { finds: [], twinsKeep: [], twinsSeen: 0 });
  saveSettings();
  RC.all = null;
  S.tracks.clear(); S.keys.clear(); S.playlists.clear(); S.recent = [];
  for (const x of artCache.values()) x.free();
  if (S.folder) await unlinkFolder(); // si no, al abrir la app volvería a entrar todo
  midQueue.clear();
  freeLyricIndex();
  artColors.clear(); artCache.clear(); lyricsMem.clear(); pendingSaves.clear();
  threads.forEach((w) => w?.close());
  Object.assign(P, { ctx: [], orig: [], idx: -1, upNext: [], cur: null, fromQueue: false, ctxName: '', ctxRef: null });
  rebuild();
  for (const st of Object.values(NAV.stacks)) { st.length = 1; st[0].stale = true; st[0].scroll = 0; }
  show(topEntry(), { kind: 'pop' });
  syncHistory();
  toast('Se ha borrado toda la música');
}

// Que la pastilla elegida se vea entera.
const showChip = (el) => el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });

function listFrom(el) { return el.closest('.page')?._entry?.lists?.get(el.dataset.list) || { ids: [], name: '' }; }

const ACTIONS = {
  'play'(el) {
    if (pick) { flipPick(el.dataset.id); return; }
    const L = listFrom(el);
    const i = Number(el.dataset.i);
    if (P.cur && L.ids[i] === P.cur && audio.src.startsWith('blob:')) {
      if (resting()) { unlocked = true; sound(true); } else openPlayer();
      return;
    }
    unlockAudio();
    playContext(L.ids, i, L.name, L.ref);
  },
  'play-all'(el) { unlockAudio(); const L = listFrom(el); playContext(L.ids, 0, L.name, L.ref, { shuffle: false }); },
  'shuffle-all'(el) { unlockAudio(); const L = listFrom(el); playContext(L.ids, 0, L.name, L.ref, { shuffle: true }); },
  'shuffle-everything'() { unlockAudio(); playContext(sortedSongs('added').map((t) => t.id), 0, 'Toda tu música', { type: 'songs' }, { shuffle: true }); },
  'track-menu'(el) { openTrackMenu(el.dataset.id, el.dataset.list); },
  'open-album'(el) { go({ v: 'album', key: el.dataset.key }, el); },
  'open-artist'(el) { go({ v: 'artist', key: el.dataset.key }, el); },
  'open-playlist'(el) { go({ v: 'playlist', id: el.dataset.id }, el); },
  'open-favorites'(el) { go({ v: 'favorites' }, el); },
  'open-kind'(el) { go({ v: 'genre', key: el.dataset.key }, el); },
  'open-kinds'() { ACTIONS['seg-jump']({ dataset: { seg: 'kinds' } }); },
  'kind-cut'(el) {
    const e = topEntry();
    if ((e.cut || '') === el.dataset.key) return;
    e.cut = el.dataset.key;
    refresh();
    showChip(el);
    const list = $('.vl, .toolbar ~ .list', e.el);
    if (list) (calm() ? fade(list, 0, 1, 140) : ripple($$('.row', list), { y: 12 }));
  },
  'kind-menu'(el) { collectionMenu('kind', el.dataset.key); },
  // Inicio
  'home-fold'(el) {
    const { key } = el.dataset;
    const { shut } = homeState();
    const open = shut.includes(key);
    setHome({ shut: open ? shut.filter((k) => k !== key) : [...shut, key] });
    tick(5);
    glide(refresh, key, open ? 'open' : 'shut');
  },
  'home-more'(el) {
    const e = topEntry();
    e.more ||= new Set();
    const less = e.more.delete(el.dataset.key);
    if (!less) e.more.add(el.dataset.key);
    glide(refresh, el.dataset.key, less ? 'less' : 'more');
    if (less) { // al recoger, que no se quede mirando a otra parte
      const y = $(`[data-k="h-${el.dataset.key}"]`, e.el).getBoundingClientRect().top - bar.el.offsetHeight;
      if (y < 0) window.scrollBy({ top: y - 8, behavior: calm() ? 'auto' : 'smooth' });
    }
  },
  'home-edit'() { homeSheet(); },
  'name-open'() {
    helloSheet();
    if (!S.settings.name) $('.hello-body input')?.focus({ preventScroll: true });
  },
  'hi-set'(el) {
    const [k] = el.dataset.k.split('-');
    const { v } = el.dataset;
    S.settings.hi = { ...S.settings.hi, [k]: v };
    tick(5);
    saveSettings();
    keepHello();
    paintHello();
    helloSheet(); // la hoja sigue abierta: solo cambia lo marcado
    if (k === 'how' && v === 'own' && !S.settings.hi.own) $('.hello-body input[name="own"]')?.focus({ preventScroll: true });
    else showChip($(`.hello-body [data-k="${el.dataset.k}"]`));
    const me = $('.hello-box .hello');
    if (me && !calm()) fade(me, 0.3, 1, 200);
  },
  'top-by'(el) {
    if (S.settings.topBy === el.dataset.v) return;
    S.settings.topBy = el.dataset.v;
    saveSettings();
    tick(5);
    renderGlide([], true);
  },
  // Fotos
  'pic-pick'(el) { pickPhoto(el.dataset.key); if (sheet && !/^(wall|me)$/.test(el.dataset.key)) closeSheet(); },
  'pic-fit'(el) { fitSheet(el.dataset.key); },
  async 'pic-drop'(el) {
    const { key } = el.dataset;
    const name = picName(key);
    if (key === 'me') {
      await dropPhoto('me');
      showFace();
      helloSheet();
      return;
    }
    if (key !== 'wall') await closeSheet();
    await dropPhoto(key);
    if (key === 'wall') { setWall(null); return; }
    render();
    toast(key.startsWith('kind:') ? `${name} vuelve a su color` : 'Foto quitada', { ms: 1800 });
  },
  'me-photo'() { if (S.pics.me) fitSheet('me'); else pickPhoto('me'); },
  'me-done'() { helloSheet(); },
  'kind-photo'(el) { const key = `kind:${el.dataset.key}`; if (S.pics[key]) fitSheet(key); else pickPhoto(key); },
  'wall-open'() { wallSheet(); },
  'wall-set'(el) { tick(5); setWall(el.dataset.v ? { kind: el.dataset.v } : null); },
  'wall-look'(el) { setWall({ look: Number(el.dataset.v) }); },
  'pal-reset'() {
    tick(5);
    delete S.settings.palettes[wallKind()];
    setWall({});
  },
  'home-move'(el) { const i = Number(el.dataset.i); moveHome(i, i + Number(el.dataset.d)); },
  'lib-half'(el) {
    const e = topEntry();
    if (!!e.alone === !!el.dataset.v) return;
    e.alone = !!el.dataset.v;
    refresh();
    const body = $('.lib-body > .vl, .lib-body > .list, .lib-body > div:last-child', e.el) || e.el;
    if (calm()) fade(body, 0, 1, 140); else ripple($$('.row, .tile', body), { x: el.dataset.v ? 16 : -16 });
  },
  'open-list'(el) { go({ v: 'list', key: el.dataset.key }, el); },
  // Mezclas
  'open-mix'(el) { go({ v: 'mix', key: el.dataset.key, mix: mixOf(el.dataset.key) }, el); },
  'play-mix'(el) {
    const m = mixOf(el.dataset.key);
    if (!m) return;
    unlockAudio();
    playContext(mixIds(m), 0, mixName(m), null, { shuffle: false });
  },
  'mix-renew'() {
    tick(6);
    MX.salt++;
    brewMixes();
    refresh();
    const box = $('.shelf.mixes', shown.el);
    if (box) { box.scrollLeft = 0; if (calm()) fade(box, 0, 1, 140); else ripple($$('.mix', box), { x: 20, o: 0.3, span: 60 }); }
  },
  async 'mix-save'() {
    const m = topEntry().mix;
    if (!m) return;
    const d = new Date();
    const p = await createPlaylist(`${mixName(m)}, ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`, mixIds(m));
    toast(`Guardada en Listas como «${p.name}»`);
  },
  // Tu resumen
  async 'open-recap'(el) { if (!RC.all) await loadRecap(); go({ v: 'recap' }, el.matches('.kind') ? el : null); },
  'recap-per'(el) { const e = topEntry(); if ((e.per || 'm') === el.dataset.v) return; Object.assign(e, { per: el.dataset.v, at: '', day: null }); recapTurn(0); },
  'recap-go'(el) { const e = topEntry(); const way = el.classList.contains('next') ? 1 : -1; Object.assign(e, { at: el.dataset.v, day: null }); recapTurn(way); },
  'recap-day'(el) { const e = topEntry(); const i = Number(el.dataset.i); e.day = e.day === i ? null : i; tick(4); refresh(); },
  'recap-more'() { const e = topEntry(); e.more = !e.more; refresh(); if (e.more && !calm()) ripple($$('.row', $('[data-k="rc-songs"]', e.el)).slice(5), { y: 14 }); },
  'recap-play'() { unlockAudio(); const L = topEntry().lists.get('rc'); playContext(L.ids, 0, L.name, null, { shuffle: false }); },
  async 'recap-save'() { const L = topEntry().lists.get('rc'); const p = await createPlaylist(L.name, L.ids.slice(0, 30)); toast(`Guardada en Listas como «${p.name}»`); },
  // Canciones repetidas
  'open-twins'() { go({ v: 'twins' }); },
  'twin-flip'(el) {
    const e = topEntry();
    const { id } = el.dataset;
    const g = twins().find((x) => x.ids.includes(id));
    if (!g) return;
    tick(5);
    const drop = new Set(g.ids.filter((x) => e.drop.has(x)));
    if (!drop.delete(id)) {
      drop.add(id);
      if (drop.size === g.ids.length) drop.delete(g.ids.find((x) => x !== id)); // siempre se queda una
    }
    const sign = twinSign(g);
    e.picks.set(sign, drop);
    const others = S.settings.twinsKeep.filter((x) => x !== sign);
    S.settings.twinsKeep = !drop.size && g.copies.size ? [...others, sign].slice(-300) : others;
    saveSettings();
    refresh();
  },
  'twin-play'(el) {
    const { id } = el.dataset;
    if (P.cur === id) { togglePlay(); return; }
    unlockAudio();
    playContext([id], 0, 'Canciones repetidas', null, { shuffle: false });
  },
  async 'twins-drop'() {
    const e = topEntry();
    const n = e.drop.size;
    if (!n) return;
    const away = [...e.drop].some((id) => S.tracks.get(id)?.src === 'dir') || S.folder;
    const ok = await confirmSheet({ title: n === 1 ? '¿Quitar esta copia?' : `¿Quitar ${nf.format(n)} canciones?`, text: `Se borran de Onda y no se pueden recuperar.${away ? ' Los archivos de tu carpeta no se tocan.' : ''}`, yes: 'Quitar' });
    if (!ok) return;
    const bytes = await dropTwins(e.drop);
    toast(`${plural(n, 'copia quitada', 'copias quitadas')}${bytes > 1e5 ? `. Has ganado ${fmtBytes(bytes)}` : ''}`, { ms: 3500 });
  },
  'open-settings'() { go({ v: 'settings' }); },
  'add-music'() { addMusicSheet(); },
  // El selector de archivos tiene que abrirse dentro del mismo toque, antes de cerrar el menú.
  'pick-files'() { bringing = false; $('#file-input').click(); if (sheet) closeSheet(); },
  'pick-folder'() { bringing = false; $('#folder-input').click(); if (sheet) closeSheet(); },
  async 'bring'() { if (sheet) await closeSheet(); if (BR?.state === 'done') BR = null; go({ v: 'bring' }); },
  'bring-pick'() { bringing = true; $('#folder-input').click(); },
  'open-move'() { go({ v: 'move' }); prepareMove().catch((e) => console.warn(e)); },
  'move-save'() {
    const { step } = MV;
    if (!step?.files.length || Date.now() - MV.asked < 1200) return;
    MV.asked = Date.now();
    let sent;
    try { sent = navigator.share({ files: step.files }); } catch (e) { sent = Promise.reject(e); }
    MV.st.trying = true;
    saveMove();
    sent.finally(() => { delete MV.st.trying; }).then(async () => {
      await moveShared(step);
      toast(step.last ? 'Ya está todo en Archivos' : plural(step.count, 'canción guardada', 'canciones guardadas'));
      await prepareMove();
    }, async (e) => {
      saveMove();
      if (e.name === 'NotAllowedError') toast('Toca el botón otra vez');
      else if (e.name === 'InvalidStateError') { // a veces iOS no avisa de que el menú se ha cerrado, y hasta recargar no deja abrir otro
        const saved = await confirmSheet({ title: '¿Se han guardado en Archivos?', text: 'El iPhone no ha dicho si ha terminado. Si las ves en la carpeta, sigue con las demás.', yes: 'Sí, seguir', danger: false });
        if (saved) await moveShared(step);
        location.reload();
      } else if (e.name !== 'AbortError' || /read/i.test(e.message)) {
        fewer();
        toast('No ha podido con tantas a la vez. Prueba otra vez: ahora irán menos', { ms: 4500 });
        await prepareMove();
      }
    }).catch((e) => console.warn(e));
  },
  async 'move-link'() {
    const url = `${location.origin}${location.pathname}?icono`;
    if (MV.st) { MV.st.linked = true; saveMove(); render(); }
    try { await navigator.clipboard.writeText(url); toast('Dirección copiada. Pégala en Safari'); } catch { toast(url, { ms: 9000 }); }
  },
  async 'move-reset'() {
    if (!(await confirmSheet({ title: '¿Guardar todo desde el principio?', text: 'Las canciones que ya estén en Archivos se quedan allí. Bórralas antes para no tenerlas dos veces.', yes: 'Empezar', danger: false }))) return;
    MV.st = NEW_MOVE();
    await saveMove();
    render();
    await prepareMove();
  },
  'bring-files'() { bringing = true; $('#file-input').click(); },
  async 'bring-videos'() {
    const r = BR;
    const files = r.videos;
    r.videos = [];
    render();
    await importFiles(files, { skipVideos: false, source: r.root, onFile: (f, st) => { if (st === 'new') r.new++; else if (st === 'known') r.known++; else { r.bad++; r.broken.push(f.name); } } });
    render();
  },
  async 'bring-lists'() {
    const r = BR;
    const lists = r.lists;
    r.lists = [];
    r.made = lists.length;
    for (const [name, ids] of lists) {
      const p = [...S.playlists.values()].find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!p) { await createPlaylist(name, ids); continue; }
      p.ids.push(...ids.filter((id) => !p.ids.includes(id)));
      p.updatedAt = Date.now();
      await DB.put('playlists', p);
    }
    staleAll();
    render();
  },
  'link-folder'() { const p = linkFolder(); if (sheet) closeSheet(); return p; },
  async 'open-folder'(el) { const path = el.dataset.path || ''; if (sheet) await closeSheet(); go({ v: 'folder', path }); },
  'sync-folder'() { return syncFolder({ manual: true }); },
  'ask-folder'() { return askFolder({ manual: true }); },
  'folder-modes'() { folderModesSheet(); },
  async 'folder-mode'(el) { const { mode } = el.dataset; await closeSheet(); await setFolderMode(mode); },
  'folder-menu'() {
    openSheet(`<div class="sheet-head"><div class="grow"><h3>${esc(S.folder.name)}</h3><p>Carpeta vinculada</p></div></div><div class="sheet-body">
      ${sheetItem('folder', 'Cambiar de carpeta', 'link-folder')}
      ${sheetItem('trash', 'Desvincular la carpeta', 'unlink-folder', {}, 'danger')}
    </div>`, { pop: 'menu' });
  },
  // Añade un archivo concreto de la carpeta: uno que quitaste, un vídeo o uno que no se pudo leer.
  async 'folder-add'(el) {
    const { path } = el.dataset;
    const ix = await folderIndex();
    let file;
    let handle;
    try {
      handle = await (await loadFolder()).handleAt(S.folder, path);
      file = await handle.getFile();
    } catch (e) { toast(e.name === 'NotAllowedError' ? 'Onda necesita permiso para leer la carpeta' : 'Ese archivo ya no está en la carpeta'); return; }
    delete ix.drop[`${file.name}|${file.size}`];
    await importFiles([file], {
      refs: S.settings.folderMode === 'dir' ? () => handle : null,
      onFile(f, st, id) { ix.files[path] = { s: f.size, m: f.lastModified, ...(id ? { id } : { st }) }; },
    });
    saveFolder();
    folderChanged();
  },
  async 'dbx-open'() { await openDropboxSetup(); },
  async 'dbx-sync'() { if (sheet) await closeSheet(); syncDropbox(true); },
  'dbx-help'() { dropboxHelpSheet(); },
  'cleanup-help'() { cleanupHelpSheet(); },
  'cleanup-run'() { runCleanup(); if (sheet) closeSheet(); },
  async 'dbx-disconnect'() {
    const ok = await confirmSheet({ title: '¿Desconectar Dropbox?', text: 'Las canciones ya añadidas se quedan en Onda. Lo que dejes en Dropbox dejará de entrar solo.', yes: 'Desconectar' });
    if (!ok) return;
    await (await loadDropbox()).disconnect();
    dbx = null;
    render();
    toast('Dropbox desconectado');
  },
  async 'unlink-folder'() {
    const away = allTracks().filter((t) => t.src === 'dir').length;
    const ok = await confirmSheet({
      title: `¿Desvincular «${S.folder.name}»?`,
      text: away
        ? `${plural(away, 'canción suena', 'canciones suenan')} desde esa carpeta y ${away === 1 ? 'dejará' : 'dejarán'} de sonar hasta que la vuelvas a vincular. Si quieres conservarlas, elige antes «En Onda y en la carpeta».`
        : 'Las canciones ya añadidas se quedan en Onda. Lo que guardes en la carpeta dejará de entrar solo.',
      yes: 'Desvincular',
    });
    if (!ok) return;
    await unlinkFolder();
    if (topEntry().v === 'folder') {
      const st = NAV.stacks[NAV.tab];
      while (st.length > 2 && st[st.length - 2].v === 'folder') st.splice(st.length - 2, 1);
      popView();
    }
    render();
    toast('Carpeta desvinculada');
  },
  'seg'(el) {
    const e = topEntry();
    const order = LIB.map(([k]) => k);
    const dir = Math.sign(order.indexOf(el.dataset.seg) - order.indexOf(libSeg(e)));
    if (!dir) return;
    setLib(e, el.dataset.seg);
    showChip(el);
    const body = $('.lib-body', e.el);
    if (calm()) fade(body, 0, 1, 140);
    else ripple(bitsOf(body), { x: dir * 18 });
  },
  'seg-jump'(el) {
    const st = NAV.stacks.library;
    st.length = 1;
    st[0].seg = el.dataset.seg;
    st[0].stale = true;
    st[0].scroll = 0;
    switchTab('library');
  },
  'sort-songs'() { sortSheet(); },
  async 'set-sort'(el) { S.settings.songSort = el.dataset.sort; saveSettings(); await closeSheet(); render(); fade($('.lib-body, .vl', topEntry().el) || view, 0.2, 1, 220); },
  'new-playlist'() { nameSheet({ title: 'Nueva lista', button: 'Crear', form: 'new-pl', value: `Mi lista ${S.playlists.size + 1}` }); },
  'pl-new-with'() { pickerDone = pickerMove(); nameSheet({ title: 'Nueva lista', button: 'Crear y añadir', form: 'new-pl-with', value: `Mi lista ${S.playlists.size + 1}` }); },
  async 'add-to-pl'(el) { const done = pickerMove(); await closeSheet(); await addToPlaylist(el.dataset.pl, pickerIds); done(); },
  'playlist-menu'(el) { playlistMenu(el.dataset.id); },
  async 'pl-add'(el) { const id = el.dataset.id; if (sheet) await closeSheet(); songPicker(id); },
  async 'pl-edit'(el) {
    const { id } = el.dataset;
    await closeSheet();
    const e = topEntry();
    if (e.v === 'playlist' && e.id === id) { e.edit = true; render(); } else go({ v: 'playlist', id, edit: true }); // desde el menú de la biblioteca
  },
  'pl-edit-done'() { topEntry().edit = false; render(); },
  async 'pl-next'(el) { const p = S.playlists.get(el.dataset.id); await closeSheet(); if (p) playNextIds(p.ids); },
  'pl-rename'(el) { const p = S.playlists.get(el.dataset.id); if (p) nameSheet({ title: 'Cambiar el nombre', button: 'Guardar', form: 'rename-pl', value: p.name, id: p.id }); },
  async 'pl-delete'(el) {
    const p = S.playlists.get(el.dataset.id);
    if (!p) return;
    const ok = await confirmSheet({ title: `¿Eliminar «${p.name}»?`, text: 'Las canciones seguirán en tu biblioteca.', yes: 'Eliminar la lista' });
    if (!ok) return;
    S.playlists.delete(p.id);
    dropPhoto(`list:${p.id}`);
    await DB.del('playlists', p.id);
    S.recent = S.recent.filter((r) => !(r.type === 'playlist' && r.key === p.id));
    DB.put('kv', S.recent, 'recent').catch(() => {});
    staleAll();
    const here = topEntry();
    if (here.v === 'playlist' && here.id === p.id) popView(); else whenFree(() => renderGlide([p.id]));
    toast('Lista eliminada');
  },
  async 'pl-move'(el) {
    const i = Number(el.dataset.i);
    await movePlaylistItem(i, i + Number(el.dataset.d));
  },
  async 'pl-remove'(el) {
    const p = S.playlists.get(topEntry().id);
    if (!p) return;
    const [id] = p.ids.splice(Number(el.dataset.i), 1);
    p.updatedAt = Date.now();
    renderGlide([id]);
    await DB.put('playlists', p);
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
    if (ids.length && pickPid) await addToPlaylist(pickPid, ids);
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
  'lyrics-toggle'() { setLyricsMode(!lyricsMode, true); },
  'player-menu'() {
    const t = curTrack();
    if (!t || RV.end) return;
    if (RV.on) return lyricsOptions();
    const albumKey = albumKeyOf(t);
    openSheet(sheetHead(t) + `<div class="sheet-body">
      ${sheetItem('share', 'Compartir', 'tm-share', { id: t.id })}
      ${sheetItem('list-plus', 'Añadir a una lista', 'tm-playlist', { id: t.id })}
      ${albumKey && S.albums.has(albumKey) ? sheetItem('disc', 'Ir al álbum', 'tm-album', { key: albumKey }) : ''}
      ${t.artist ? sheetItem('person', 'Ir al artista', 'tm-artist', { key: artistKeyOf(primaryOf(t)) }) : ''}
      ${sheetItem('lyrics', 'Opciones de la letra', 'ly-options')}
      ${sheetItem('wave', 'Tipo de música', 'tm-kind', { id: t.id }, '', genre(kindOf(t)).name)}
      ${sheetItem('edit', 'Editar información', 'tm-edit', { id: t.id })}
    </div>`, { pop: 'menu' });
  },
  async 'player-artist'() {
    const t = curTrack();
    if (!t || !t.artist) return;
    const key = artistKeyOf(primaryOf(t));
    if (!S.artists.has(key)) return;
    await closePlayer();
    go({ v: 'artist', key });
  },
  'fav-current'() { if (P.cur) toggleFavorite(P.cur); },
  // Letras
  'ly-seek'(el) { if (lySync) { syncTo(Number(el.dataset.t)); return; } seekTo(Math.max(0, Number(el.dataset.t) - lyOffset)); lyUser = 0; lyBox.classList.remove('free'); syncLyrics(true); lyricsTick(); if (resting()) togglePlay(); },
  'ly-fetch'() { if (P.cur) fetchLyricsNow(P.cur); },
  async 'ly-ai'(el) {
    const id = el.dataset.id || P.cur;
    if (sheet) await closeSheet();
    if (!id || !(await aiAllowed())) return;
    queueAI([id]);
    if (!(playerOpen && lyricsMode && P.cur === id)) toast('Generando la letra con IA. Te aviso al terminar', { ms: 3000 });
  },
  async 'ly-sync'(el) {
    if (sheet) await closeSheet();
    if (el.dataset.id && el.dataset.id !== P.cur) { toast('Esa canción ya no está sonando'); return; }
    if (!subs.units || !P.cur) return;
    if (resting()) togglePlay();
    clearTimeout(lySync);
    lySync = setTimeout(endSync, 25000);
    if (lyBox.dataset.s !== 'clasica') await renderLyrics();
    lyBox.classList.add('free', 'syncing');
    toast('Toca la línea que está sonando ahora', { ms: 25000, action: { label: 'Cancelar', fn: endSync } });
  },
  'ly-stop'() { stopLySearch(); toast(S.settings.autoLyrics ? 'Búsqueda parada. Seguirá la próxima vez que abras Onda' : 'Búsqueda parada', { ms: 3500 }); },
  async 'ai-missing'() {
    const ids = aiTodo().sort((x, y) => (y.lastPlayedAt || 0) - (x.lastPlayedAt || 0)).map((t) => t.id);
    if (!ids.length) return;
    if (ids.length > 3) {
      const m = AI_MODELS[S.settings.aiModel];
      const ready = await aiReady();
      if (!ready && navigator.onLine === false) { toast('La primera vez la IA necesita internet para descargarse', { ms: 3500 }); return; }
      const ok = await confirmSheet({
        title: `¿Generar ${nf.format(ids.length)} letras con IA?`,
        text: S.settings.aiModel === 'cloud' ? 'Las canciones se envían a Groq. Si se llega al límite gratuito, espera y sigue sola mientras Onda esté abierta.'
          : `${ready ? '' : `Primero se descarga la IA (${m.size.replace('≈ ', 'unos ')}, mejor con wifi). `}Cada canción puede tardar unos minutos y gasta batería: deja Onda abierta y el móvil cargando. Si la cierras, sigue la próxima vez que la abras.`,
        yes: 'Generar',
        danger: false,
      });
      if (!ok) return;
      S.settings.aiJob = true; // si no da tiempo, sigue la próxima vez que se abra Onda
      saveSettings();
    } else if (!(await aiAllowed())) return;
    queueAI(ids);
  },
  // Títulos y artistas
  'open-names'() { go({ v: 'names' }); },
  'name-toggle'(el) {
    const e = topEntry();
    if (!e.off.delete(el.dataset.id)) e.off.add(el.dataset.id);
    refresh();
  },
  async 'names-fix'() {
    const { off } = topEntry();
    const list = betterNames().filter((t) => !off.has(t.id));
    if (!list.length) return;
    await renameTracks(list, (t) => {
      const b = betterOf(t);
      t.was ||= [t.title, t.artist];
      Object.assign(t, b, { edited: true }); // así no vuelve el nombre del archivo
    });
    toast(`${plural(list.length, 'canción arreglada', 'canciones arregladas')}`, { ms: 6000, action: { label: 'Deshacer', fn: () => undoNames(list) } });
  },
  'names-undo'() { undoNames(allTracks().filter((t) => t.was)); },
  'groq-key'() { groqSheet(); },
  async 'groq-forget'() {
    groqKey = '';
    await DB.del('kv', 'groq').catch(() => {});
    S.settings.aiModel = 'small';
    saveSettings();
    await closeSheet();
    toast('Clave borrada. Se usa la IA del dispositivo');
    render();
  },
  async 'ly-edit'(el) { const id = el.dataset.id || P.cur; if (id) await editLyricsSheet(id); },
  'ly-search'(el) { const id = el.dataset.id || P.cur; if (id) lyricSearchSheet(id); },
  'rv-start'() { return startReview(); },
  'rv-yes'() { reviewYes(); },
  'rv-other'() { return reviewOther(); },
  'rv-none'() { reviewNone(); },
  'rv-skip'() { skipReview(); },
  'rv-back'() { return reviewGo(RV.i - 1, -1); },
  'rv-old'() { RV.tried = null; showTried(); },
  async 'ly-trust'(el) {
    await closeSheet();
    await trustLyrics(el.dataset.id);
    emitLyrics(el.dataset.id);
    render();
    toast('Onda ya no dudará de esta letra');
  },
  'ly-options'() { return lyricsOptions(); },
  'subs-open'() { return subsSheet(); },
  'subs-set'(el) { tick(5); setSubs({ [el.parentElement.dataset.k]: el.dataset.v }); },
  'subs-shift'(el) { setSubs({ shift: clamp(Math.round((subsNow().shift + Number(el.dataset.d)) * 10) / 10, -2, 2) }); },
  'subs-reset'() { S.settings.subs = null; setSubs({}); toast('Estilo restablecido', { ms: 1500 }); },
  'ly-full'() { setFullLyrics(!lyFull); },
  'vz-all'() {
    VZ.awake = !VZ.awake;
    stayAwake(VZ.awake);
    if (VZ.awake) { toast('La pantalla se queda encendida hasta terminar. Puedes seguir usando Onda', { ms: 3500 }); soonVz(100); }
    paintLyJob();
  },
  async 'ly-fit'(el) {
    const id = el.dataset.id || P.cur;
    const t = S.tracks.get(id);
    if (sheet) await closeSheet();
    if (!t) return;
    if (t.duration > SYNC_MAX) { toast(`Es demasiado larga para ajustarla (máximo ${SYNC_MAX / 60} minutos)`, { ms: 3500 }); return; }
    if (!S.settings.voice) { S.settings.voice = true; saveSettings(); }
    delete t.voz;
    VZ.bad.delete(id);
    VZ.asked = id;
    if (VZ.now && VZ.now !== id) aligner.stop();
    soonVz(100);
    toast(aiBusy() ? 'Se ajustará en cuanto acabe la IA' : 'Escuchando la canción para ajustar la letra', { ms: 2500 });
  },
  'ly-cancel'() {
    const many = AIQ.total > 1;
    cancelAI();
    if (many) toast('IA parada. Las letras ya generadas se quedan');
  },
  async 'ly-offset'(el) {
    const { id } = el.dataset;
    const old = id && await lyricsSoon(id);
    if (!old) return;
    const rec = { ...old, offset: Math.round(((old.offset || 0) + Number(el.dataset.d)) * 10) / 10 };
    await setLyricsRec(id, rec);
    if (id === P.cur) lyOffset = rec.offset;
    toast(`Ajuste de la letra: ${rec.offset > 0 ? '+' : ''}${nf1.format(rec.offset)} s`, { ms: 1500 });
    if (sheet) lyricsOptions(id);
  },
  async 'ly-delete'(el) {
    const id = el.dataset.id || P.cur;
    const ok = await confirmSheet({ title: '¿Borrar la letra de esta canción?', yes: 'Borrar la letra' });
    if (!ok) return;
    await dropLyrics(id);
    toast('Letra borrada');
  },
  async 'ly-pick'(el) {
    const r = lyricResults[Number(el.dataset.i)];
    const id = el.dataset.id;
    if (!r || !id) return;
    await closeSheet();
    const rec = packResult(r);
    const gap = Math.round((r.duration || 0) - (S.tracks.get(id)?.duration || 0));
    if (rec.lrc && r.duration && Math.abs(gap) > 3) rec.loose = gap;
    rec.picked = true; // elegida a mano: Onda la ajusta, pero no la cambia por otra
    if (S.tracks.has(id)) knowReal(S.tracks.get(id), rec);
    await setLyricsRec(id, rec);
    toast('Letra guardada');
  },
  // Menú de canción
  async 'tm-next'(el) { await closeSheet(); playNextIds([el.dataset.id]); },
  async 'tm-queue'(el) { await closeSheet(); addToQueue([el.dataset.id]); },
  'tm-playlist'(el) { openPlaylistPicker([el.dataset.id]); },
  'tm-share'(el) { return shareSong(S.tracks.get(el.dataset.id)); },
  'share-now'() { const t = curTrack(); if (t && !RV.on) return shareSong(t, { verses: lyricsMode }); },
  'sh'(el) { return sharing?.act(el); },
  'sh-mode'(el) { sharing?.mode(el.dataset.v); },
  async 'tm-fav'(el) { await closeSheet(); toggleFavorite(el.dataset.id); },
  async 'tm-album'(el) { await closeSheet(); if (playerOpen) await closePlayer(); go({ v: 'album', key: el.dataset.key }); },
  async 'tm-artist'(el) { await closeSheet(); if (playerOpen) await closePlayer(); if (S.artists.has(el.dataset.key)) go({ v: 'artist', key: el.dataset.key }); },
  // Elegir varias. Desde Inicio, en la pantalla de esa lista: ahí solo se ven unas pocas.
  async 'tm-pick'(el) {
    const { id, list } = el.dataset;
    await closeSheet();
    startPick(shown.v === 'home' ? { v: 'list', key: list } : shown, id);
  },
  async 'col-pick'(el) {
    const { v, key } = el.dataset;
    await closeSheet();
    const here = shown.v === v && (v === 'playlist' ? shown.id : shown.key) === key;
    startPick(here ? shown : v === 'playlist' ? { v, id: key } : { v, key });
  },
  'pick-here'() { startPick(shown); },
  'sel-end'() { endPick(); },
  'sel-all'() {
    if (!pick) return;
    const all = pickable();
    const every = all.every((id) => pick.ids.has(id));
    for (const id of all) if (every) pick.ids.delete(id); else pick.ids.add(id);
    tick(6);
    markPicks();
  },
  'sel-list'() { openPlaylistPicker(picked(), pick.e.v === 'playlist' ? S.playlists.get(pick.e.id) : null); },
  'sel-queue'() {
    openSheet(`<div class="sheet-head"><div class="grow"><h3>${plural(picked().length, 'canción', 'canciones')}</h3></div></div><div class="sheet-body">
      ${sheetItem('play', 'Reproducir ahora', 'sel-play')}
      ${sheetItem('play-next', 'Reproducir a continuación', 'sel-next')}
      ${sheetItem('queue', 'Añadir al final de la cola', 'sel-last')}</div>`, { pop: 'menu' });
  },
  async 'sel-play'() { const ids = picked(); unlockAudio(); await closeSheet(); endPick(); playContext(ids, 0, 'Las que has elegido', null, { shuffle: false }); },
  async 'sel-next'() { const ids = picked(); await closeSheet(); endPick(); playNextIds(ids); },
  async 'sel-last'() { const ids = picked(); await closeSheet(); endPick(); addToQueue(ids); },
  async 'sel-fav'() { const ids = picked(); const p = favMany(ids); staleAll(); endPick(); await p; },
  'sel-kind'() { kindSheet(picked()); },
  'sel-drop'() {
    const n = picked().length;
    if (pick.e.v !== 'playlist') return ACTIONS['sel-delete']();
    openSheet(`<div class="sheet-head"><div class="grow"><h3>${plural(n, 'canción', 'canciones')}</h3></div></div><div class="sheet-body">
      ${sheetItem('close', 'Quitar de esta lista', 'sel-out', {}, '', 'Siguen en tu biblioteca')}
      ${sheetItem('trash', 'Eliminar de la biblioteca', 'sel-delete', {}, 'danger')}</div>`, { pop: 'menu' });
  },
  async 'sel-out'() {
    const p = S.playlists.get(pick.e.id);
    const gone = new Set(picked());
    await closeSheet();
    if (!p) return;
    const before = p.ids;
    const put = (ids) => { p.ids = ids; p.updatedAt = Date.now(); render(); DB.put('playlists', p).catch(failed); };
    endPick();
    put(before.filter((id) => !gone.has(id)));
    toast(`${gone.size === 1 ? 'Quitada' : `${nf.format(gone.size)} quitadas`} de «${p.name}»`, { ms: 6000, action: { label: 'Deshacer', fn: () => put(before) } });
  },
  async 'sel-delete'() {
    const ids = picked();
    const ok = await confirmSheet({ title: ids.length === 1 ? `¿Eliminar «${S.tracks.get(ids[0]).title}»?` : `¿Eliminar ${nf.format(ids.length)} canciones?`, text: ids.length === 1 ? 'Se borrará de este dispositivo, junto con su letra.' : 'Se borrarán de este dispositivo, junto con sus letras. No se puede deshacer.', yes: 'Eliminar' });
    if (!ok) return;
    endPick();
    await deleteTracks(ids);
    toast(ids.length === 1 ? 'Canción eliminada' : `${nf.format(ids.length)} canciones eliminadas`);
  },
  'tm-lyrics'(el) { return openLyricsSheet(el.dataset.id); },
  'tm-kind'(el) { kindSheet([el.dataset.id]); },
  'col-kind'() { kindSheet(collectionIds.slice()); },
  async 'kind-set'(el) {
    const { kind } = el.dataset;
    const ids = kindIds;
    await closeSheet();
    if (pick) endPick();
    const t = S.tracks.get(ids[0]);
    await setKind(ids, kind || null);
    if (!kind) { toast('Onda decidirá su tipo'); return; }
    // Las demás del mismo artista que están en otro sitio: por si también son de este.
    const who = ids.length === 1 && t ? S.artists.get(artistKeyOf(primaryOf(t))) : null;
    const rest = who ? who.ids.filter((id) => id !== t.id && kindOf(S.tracks.get(id)) !== kind) : [];
    toast(`${ids.length === 1 ? 'Ahora está' : 'Ahora están'} en ${genre(kind).name}`, rest.length ? { ms: 7000, action: { label: rest.length === 1 ? `La otra de ${who.name}` : `Las otras ${rest.length} de ${who.name}`, fn: () => { setKind(rest, kind); toast(`Todo lo de ${who.name} está en ${genre(kind).name}`); } } } : {});
  },
  'tm-edit'(el) { editInfoSheet(el.dataset.id); },
  async 'tm-remove-pl'(el) {
    await closeSheet();
    const p = S.playlists.get(topEntry().id);
    if (!p) return;
    const [id] = p.ids.splice(Number(el.dataset.i), 1);
    p.updatedAt = Date.now();
    renderGlide([id]);
    toast(`Quitada de «${p.name}»`);
    await DB.put('playlists', p);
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
    if (topEntry().v === 'album') popView();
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
  'motion'(el) {
    const { v } = el.dataset;
    if (v === motionNow()) return;
    S.settings.lite = v === 'min';
    if (v !== 'min') S.settings.flow = v === 'all';
    saveSettings();
    tick(5);
    applyLite();
    if (curTrack()) { bgKey = null; setBackdrop(curTrack()); }
    refresh();
    if (!calm()) ripple(bitsOf(shown.el), { y: 14, o: 0.3 }); else fade(shown.el, 0.3, 1, 140); // una muestra de cómo entran las cosas con lo elegido
  },
  'restart'() { restart(); },
  'level'(el) { if (S.settings.level === el.dataset.v) return; S.settings.level = el.dataset.v; saveSettings(); relevel(); render(); },
  'soft-len'(el) { if (S.settings.softLen === el.dataset.v) return; S.settings.softLen = el.dataset.v; saveSettings(); relevel(); render(); },
  'theme'(el) { S.settings.theme = el.dataset.v; saveSettings(); applyTheme(); render(); },
  async 'persist'() {
    const ok = await navigator.storage.persist().catch(() => false);
    toast(ok ? 'Protección activada'
      : IS_IOS && IS_STANDALONE ? 'iOS no la ha concedido esta vez. Tus canciones siguen guardadas'
        : IS_IOS ? 'Añade Onda a la pantalla de inicio para protegerla' : 'El navegador no lo ha permitido todavía. Instala la app y vuelve a intentarlo', { ms: 4000 });
    render();
  },
  async 'ai-free'() {
    if (aiBusy()) { toast('La IA está trabajando. Espera a que acabe'); return; }
    transcriber.free();
    const { cache, keys, bytes } = await aiFiles();
    await Promise.all(keys.map((r) => cache.delete(r)));
    disk.ai = 0;
    toast(bytes ? `IA borrada: ${fmtBytes(bytes)} libres` : 'IA borrada');
    render();
  },
  'export'() { exportBackup().catch(() => toast('No se ha podido exportar')); },
  'import'() { $('#backup-input').click(); },
  async 'wipe'() {
    const ok = await confirmSheet({ title: '¿Borrar toda la música?', text: `Se borrarán las canciones, listas y letras de este dispositivo${S.folder ? `, y se desvinculará la carpeta «${S.folder.name}» (sus archivos no se tocan)` : ''}. No se puede deshacer.`, yes: 'Borrar todo' });
    if (ok) wipeAll();
  },
  'fetch-missing'() {
    const ids = dueIds();
    if (!ids.length) return;
    if (navigator.onLine === false) toast('Sin conexión: se buscarán en cuanto vuelva', { ms: 3500 });
    if (!S.settings.autoLyrics) { S.settings.lyJob = true; saveSettings(); } // para seguir la próxima vez si se corta
    queueLyrics(ids, { asked: true });
  },
  'dismiss-ios-tip'() { S.settings.iosTipDismissed = true; saveSettings(); render(); },
  'clear-search'(el) { const i = $('input', el.closest('.search-field')); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); i.focus(); },
  // El teclado del iPhone solo sale si se pide en el mismo toque.
  'find-in'() {
    const L = topEntry().lists?.get('v');
    if (!L) return;
    const e = { v: 'find', q: '', list: { ...L, ids: L.ids.slice() } };
    go(e, null, 'fade');
    $('#q-in', e.el)?.focus({ preventScroll: true });
  },
  'find-all'(el) {
    const st = NAV.stacks.search;
    if (NAV.tab !== 'search') st.length = 1;
    Object.assign(st[0], { q: el.dataset.q, inLyrics: null, stale: true });
    switchTab('search');
  },
  'find-again'(el) {
    const { q } = el.dataset;
    setFinds([q, ...S.settings.finds.filter((x) => x !== q)]);
    const i = $('#q');
    i.value = q;
    i.dispatchEvent(new Event('input'));
    if (!calm()) ripple(bitsOf($('#results', shown.el)), { y: 14 });
  },
  'find-drop'(el) {
    const box = el.closest('.find');
    const gone = () => { setFinds(S.settings.finds.filter((x) => x !== el.dataset.q)); if (shown?.v === 'search') paintSearch(shown); };
    if (calm()) gone(); else fade(box, 1, 0, 140).then(gone);
  },
  'finds-clear'() { setFinds([]); if (shown?.v === 'search') paintSearch(shown); },
  // Hojas
  'sheet-cancel'() { closeSheet(); },
  async 'confirm-yes'() { const r = confirmResolve; confirmResolve = null; await closeSheet(); r?.(true); },
};

const FORMS = {
  async 'my-name'(form) {
    setName(form.elements.name.value);
    await closeSheet();
    if (playerOpen) return;
    refresh();
    const h1 = shown.v === 'home' && $('.large-title', shown.el);
    if (h1 && !calm()) spring(h1, { y: [12, 0], o: [0, 1] }, SPRING.page);
    if (S.settings.name) toast('Toca el saludo para cambiar cómo se ve', { ms: 3500 });
  },
  'hello'(form) { form.elements[0].blur(); }, // ya se ha aplicado: solo se quita el teclado
  async 'dbx-connect'(form) {
    const appKey = form.elements.appKey.value.trim();
    const code = form.elements.code.value.trim();
    if (!appKey) { toast('Pega la App key de tu app de Dropbox'); return; }
    if (!code) { toast('Pega el código que te ha dado Dropbox'); return; }
    const btn = form.querySelector('button.primary');
    btn.disabled = true;
    toast('Conectando con Dropbox…', { ms: 30000 });
    try {
      const Dropbox = await loadDropbox();
      await Dropbox.prepareAuth(appKey);
      dbx = await Dropbox.finishAuth(code, form.elements.folder.value || '/Onda');
    } catch (e) {
      btn.disabled = false;
      toast(e.message || 'No se ha podido conectar con Dropbox', { ms: 6500 });
      return;
    }
    await closeSheet();
    toast('Dropbox conectado');
    render();
    syncDropbox(true);
  },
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
    render();
    pickerDone();
  },
  async 'rename-pl'(form) {
    const p = S.playlists.get(form.dataset.id);
    const name = form.elements.name.value.trim();
    await closeSheet();
    if (!p || !name) return;
    p.name = name;
    p.updatedAt = Date.now();
    if (P.ctxRef?.type === 'playlist' && P.ctxRef.key === p.id) { P.ctxName = name; paintContext(); saveQueueSoon(); } // arriba, en el reproductor
    render();
    await DB.put('playlists', p);
  },
  async 'edit-info'(form) {
    const id = form.dataset.id;
    const data = Object.fromEntries(new FormData(form));
    await closeSheet();
    await saveInfo(id, data);
    render();
  },
  async 'edit-lyrics'(form) {
    const id = form.dataset.id;
    const text = form.elements.text.value.trim();
    await closeSheet();
    if (!text) { await dropLyrics(id); toast('Letra borrada'); return; }
    const parsed = parseLRC(text);
    const old = await getLyricsRec(id);
    const offset = (parsed?.synced && old?.lrc && old.offset) || 0; // al corregir una palabra no se pierde el ajuste
    await setLyricsRec(id, { lrc: parsed && parsed.synced ? text : null, plain: parsed && parsed.synced ? null : text, source: 'manual', offset });
    toast('Letra guardada');
  },
  async 'groq-key'(form) {
    const key = form.elements.key.value.trim();
    if (!key) { toast('Pega la clave que te ha dado Groq'); return; }
    const btn = form.querySelector('button.primary');
    btn.disabled = true;
    try {
      const { checkKey } = await import('./cloud.js');
      if (!(await checkKey(key))) { toast('Groq no reconoce esa clave. Cópiala otra vez entera', { ms: 4500 }); return; }
      groqKey = key;
      await DB.put('kv', key, 'groq');
      S.settings.aiModel = 'cloud';
      saveSettings();
      await closeSheet();
      toast('Listo: las letras se generan con Groq');
      render();
    } catch {
      toast('No se ha podido conectar con Groq. Revisa la conexión', { ms: 4500 });
    } finally { btn.disabled = false; }
  },
  'ly-search'(form) {
    const q = form.elements.q.value.trim();
    if (q) runLyricSearch(form.dataset.id, q);
    form.elements.q.blur();
  },
};


// ═════════════════════════ Aviso flotante ═════════════════════════

const toastEl = $('#toast');
const toastText = $('.tx', toastEl);
const toastBar = $('.pg', toastEl);
let toastTimer = 0;
// progress: de 0 a 1, para trabajos largos.
function toast(msg, { ms = 2600, action = null, progress = null } = {}) {
  if (toastText.textContent !== msg) toastText.textContent = msg;
  toastBar.hidden = progress == null;
  if (progress != null) toastBar.firstElementChild.style.transform = `scaleX(${clamp(progress).toFixed(3)})`;
  toastEl.querySelector('button')?.remove();
  toastEl.classList.toggle('action', !!action);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = action.label;
    b.addEventListener('click', () => { toastEl.classList.remove('show'); action.fn(); });
    toastEl.append(b);
  }
  if (!toastEl.classList.contains('show') && !calm()) run(toastEl, sample(SPRING.list, (p) => ({ transform: `translate3d(-50%, ${((1 - p) * 16).toFixed(1)}px, 0) scale(${lerp(0.96, 1, p).toFixed(3)})`, opacity: clamp(p * 1.4) })));
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

// ═════════════════════════ Ordenar una lista arrastrando ═════════════════════════

async function movePlaylistItem(from, to) {
  const p = S.playlists.get(topEntry().id);
  if (!p || from === to || to < 0 || to >= p.ids.length) return;
  const [id] = p.ids.splice(from, 1);
  p.ids.splice(to, 0, id);
  p.updatedAt = Date.now();
  renderGlide();
  await DB.put('playlists', p);
}

function startReorder(ev, grip) {
  const row = grip.closest('.row');
  const list = row.parentElement;
  const rows = [...list.children];
  const from = rows.indexOf(row);
  const h = row.offsetHeight;
  const y0 = ev.clientY;
  const s0 = window.scrollY;
  let to = from;
  let y = y0;
  let raf = 0;
  let dy = 0;
  grip.setPointerCapture(ev.pointerId);
  row.classList.add('lifted');
  tick(10);
  const frame = () => {
    raf = requestAnimationFrame(frame);
    // Cerca de los bordes, la lista se desliza sola.
    const top = 150;
    const bottom = window.innerHeight - 190;
    const v = y < top ? (y - top) / 9 : y > bottom ? (y - bottom) / 9 : 0;
    if (v) window.scrollBy(0, clamp(v, -16, 16));
    dy = y - y0 + (window.scrollY - s0);
    row.style.transform = tf(0, dy, 1.02);
    const k = clamp(Math.round(from + dy / h), 0, rows.length - 1);
    if (k === to) return;
    to = k;
    tick(4);
    rows.forEach((r, i) => {
      if (r === row) return;
      const shift = i > from && i <= to ? -h : i < from && i >= to ? h : 0;
      r.style.transform = shift ? `translate3d(0, ${shift}px, 0)` : '';
    });
  };
  frame();
  const onMove = (e) => { y = e.clientY; };
  const onEnd = async (e) => {
    cancelAnimationFrame(raf);
    grip.removeEventListener('pointermove', onMove);
    grip.removeEventListener('pointerup', onEnd);
    grip.removeEventListener('pointercancel', onEnd);
    if (e.type === 'pointercancel') to = from;
    const target = (to - from) * h;
    row.style.transform = tf(0, target);
    if (!calm()) await spring(row, { y: [dy, target], s: [1.02, 1] }, SPRING.snap);
    list.classList.add('still'); // las filas ya están en su sitio: se ordenan de verdad sin moverse
    rows.forEach((r) => { r.style.transform = ''; });
    row.classList.remove('lifted');
    const p = S.playlists.get(topEntry().id);
    if (list.matches('.home-order')) { if (to !== from) moveHome(from, to); } else if (p && to !== from) {
      const [id] = p.ids.splice(from, 1);
      p.ids.splice(to, 0, id);
      p.updatedAt = Date.now();
      refresh();
      DB.put('playlists', p).catch(() => {});
    }
    requestAnimationFrame(() => requestAnimationFrame(() => list.classList.remove('still')));
  };
  grip.addEventListener('pointermove', onMove);
  grip.addEventListener('pointerup', onEnd);
  grip.addEventListener('pointercancel', onEnd);
}

// ═════════════════════════ Índice alfabético ═════════════════════════

function startIndex(ev, az) {
  const marks = JSON.parse(az.dataset.marks);
  const list = (az.closest('.lib-body') || shown.el).querySelector('.vl')?._list;
  if (!list || !marks.length) return;
  const bubble = $('#letter');
  const top = az.firstElementChild.getBoundingClientRect().top;
  const height = az.lastElementChild.getBoundingClientRect().bottom - top;
  let last = '';
  az.setPointerCapture(ev.pointerId);
  az.classList.add('held');
  const go = (e) => {
    const k = clamp(Math.floor(((e.clientY - top) / height) * marks.length), 0, marks.length - 1);
    const [letter, index] = marks[k];
    if (letter === last) return;
    last = letter;
    tick(4);
    bubble.textContent = letter;
    bubble.classList.add('show');
    list.ensure(index);
    window.scrollTo(0, list.el.getBoundingClientRect().top + window.scrollY + index * list.spec.h - bar.el.offsetHeight);
  };
  const end = () => {
    bubble.classList.remove('show');
    az.classList.remove('held');
    az.removeEventListener('pointermove', go);
    az.removeEventListener('pointerup', end);
    az.removeEventListener('pointercancel', end);
  };
  az.addEventListener('pointermove', go);
  az.addEventListener('pointerup', end);
  az.addEventListener('pointercancel', end);
  go(ev);
}

// ═════════════════════════ Arranque ═════════════════════════

// Menú de lo que haya bajo el dedo (pulsación larga) o el ratón (botón derecho).
const VERSE = '#player .p-lyrics .ly[data-t]:not(.gap)'; // dejando el dedo en un verso, se comparte
const MENU_FOR = 'html:not(.picking) :is(.page .row.track, .page .tile, .page .row[data-act="open-playlist"], .page [data-act="open-kind"], .pill[data-id])';
function openMenuFor(el) {
  if (pick) return;
  const { act, id, key, list } = el.dataset;
  if (act === 'play') openTrackMenu(id, list);
  else if (act === 'open-album') collectionMenu('album', key);
  else if (act === 'open-artist') collectionMenu('artist', key);
  else if (act === 'open-playlist') playlistMenu(id);
  else if (act === 'open-kind') collectionMenu('kind', key);
}

const failed = (e) => { console.error(e); if (DB.isStuck(e)) tellStuck(undefined, true); else toast('Algo ha fallado. Inténtalo otra vez'); };

function wireEvents() {
  document.addEventListener('click', (ev) => {
    const tab = ev.target.closest('#tabs [data-tab]');
    if (tab) { switchTab(tab.dataset.tab); return; }
    const el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const page = el.closest('.page');
    if (page && shown && page !== shown.el) return; // se ha tocado justo cuando esa pantalla se iba
    if (page && pick && !/^(play|clear-search)$/.test(el.dataset.act)) return; // eligiendo canciones, lo demás no hace nada
    const fn = ACTIONS[el.dataset.act];
    if (!fn) return;
    ev.preventDefault();
    Promise.resolve(fn(el, ev)).catch(failed);
  });
  document.addEventListener('submit', (ev) => {
    const form = ev.target.closest('form[data-form]');
    if (!form) return;
    ev.preventDefault();
    const fn = FORMS[form.dataset.form];
    if (fn) Promise.resolve(fn(form)).catch(failed);
  });
  document.addEventListener('input', (ev) => {
    const { pal } = ev.target.dataset;
    if (pal) setPaletteColor(Number(pal), ev.target.value.toLowerCase(), false);
    else if (ev.target.id === 'face-zoom') zoomFace(ev.target.value);
    else if (ev.target.closest('.hello-body')) typeHello(ev.target);
  });
  document.addEventListener('change', (ev) => {
    const dbxInput = ev.target.closest('[data-dbx]');
    if (dbxInput) {
      loadDropbox().then((D) => D.setOptions({ [dbxInput.dataset.dbx]: dbxInput.checked })).then((cfg) => { if (cfg) dbx = cfg; });
      return;
    }
    const { pal, hex } = ev.target.dataset;
    if (ev.target.id === 'face-zoom') { saveFace(); return; }
    if (pal) { setPaletteColor(Number(pal), ev.target.value.toLowerCase(), true); return; }
    if (hex) { // un código a medias se deja como estaba
      const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(ev.target.value.trim());
      const c = m && (m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1]).toLowerCase();
      if (c) setPaletteColor(Number(hex), `#${c}`, true);
      ev.target.value = palette(wallKind())[hex].toUpperCase();
      return;
    }
    const back = ev.target.closest('[data-wall]');
    if (back) { setWall({ [back.dataset.wall]: back.checked }); return; }
    const sub = ev.target.closest('[data-subs]');
    if (sub) { setSubs({ [sub.dataset.subs]: sub.checked }); return; }
    const part = ev.target.closest('[data-home]');
    if (part) {
      const { off, shut } = homeState();
      const k = part.dataset.home;
      setHome({ off: part.checked ? off.filter((x) => x !== k) : [...off, k], shut: part.checked ? shut.filter((x) => x !== k) : shut }); // al añadirlo, que se vea abierto
      NAV.stacks.home[0].stale = true;
      if (shown?.v === 'home') refresh();
      return;
    }
    const input = ev.target.closest('[data-setting]');
    if (!input) return;
    const key = input.dataset.setting;
    const prev = S.settings[key];
    if (key === 'aiModel' && input.value === 'cloud' && !groqKey) { input.value = prev; groqSheet(); return; } // se activa al guardar la clave
    S.settings[key] = input.type === 'checkbox' ? input.checked : input.value;
    saveSettings();
    if (key === 'aiModel') { aiAsked = false; render(); }
    if (key === 'folderAuto' && input.checked) checkFolder();
    if (key === 'lyAwake') watchReading(0);
    if (key === 'even' || key === 'soft') { relevel(); soonLevels(600); render(); }
    if (key === 'kinds') { if (input.checked) soonKinds(300); render(); }
    if (key === 'cleanup' && prev === 'off' && input.value !== 'off') cleanupHelpSheet();
    if (key === 'autoLyrics') { if (input.checked) ACTIONS['fetch-missing'](); else if (LY.run) stopLySearch(); }
    if (key === 'autoAI' && input.checked && curTrack()) maybeAutoAI(curTrack());
    if (key === 'voice') { if (input.checked) soonVz(300); else { aligner.cancel(); if (VZ.awake) { VZ.awake = false; stayAwake(false); } } render(); }
  });
  $('#back').addEventListener('click', () => popView());
  $('#file-input').addEventListener('change', async (ev) => {
    const files = [...ev.target.files];
    ev.target.value = '';
    if (!files.length) return;
    if (bringing) await bringSongs(files); else await importFromPicker(files, false);
  });
  $('#folder-input').addEventListener('change', async (ev) => {
    const files = [...ev.target.files];
    ev.target.value = '';
    if (!files.length) toast('Esa carpeta está vacía');
    else if (bringing) await bringSongs(files);
    else await importFromPicker(files, true);
  });
  $('#photo-input').addEventListener('change', async (ev) => {
    const f = ev.target.files[0];
    ev.target.value = '';
    if (f) await photoChosen(f);
  });
  $('#backup-input').addEventListener('change', async (ev) => {
    const f = ev.target.files[0];
    ev.target.value = '';
    if (f) await importBackup(f);
  });
  // Arrastrar archivos (ordenador)
  window.addEventListener('dragover', (ev) => { if ([...ev.dataTransfer.types].includes('Files')) ev.preventDefault(); });
  window.addEventListener('drop', async (ev) => {
    if (!ev.dataTransfer.files.length) return;
    ev.preventDefault();
    const files = [...ev.dataTransfer.files];
    const items = [...ev.dataTransfer.items];
    // Una carpeta suelta se vincula.
    const one = CAN_LINK_FOLDER && items.length === 1 ? await items[0].getAsFileSystemHandle?.().catch(() => null) : null;
    if (one?.kind !== 'directory') { importFiles(files); return; }
    if (S.folder && !(await S.folder.isSameEntry(one).catch(() => false))) {
      const ok = await confirmSheet({ title: `¿Vincular «${one.name}»?`, text: `Sustituirá a «${S.folder.name}». Las canciones que ya tienes en Onda se quedan.`, yes: 'Vincular', danger: false });
      if (!ok) return;
    }
    await useFolder(one);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.target.closest('input, textarea, select') || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.code === 'Space') { ev.preventDefault(); togglePlay(); }
    else if (ev.key === 'Escape') { if (sheet) closeSheet(); else if (playerOpen) closePlayer(); else endPick(); }
  });

  startSwipes();
  dragPicks();
  // Tacto: resaltado al pulsar, pulsación larga, ordenar arrastrando e índice alfabético.
  pressFeedback(document, {
    selector: '.row, .tile, h1.hello, .me-pic, .mix, .mix-play, .cell.action, .cell.danger, .cell.pick, .sheet-item, .kind, .pill, .tip, .quiet, .sec-head button, .sec-foot button, .toolbar button, .section-head button, .btn, .icon-btn, .chip, .find, .p-play, .rv-btn, .seg button, #tabs button, #picks button, .mini-open, .subs-tile, .w-opt, .swatch, .ly',
    longSelector: `${MENU_FOR}, ${VERSE}`,
    onLongPress: (el) => { if (!el.matches(VERSE)) openMenuFor(el); else if (!RV.on && !lySync && curTrack()) shareSong(curTrack(), { from: Number(el.dataset.t) }); },
  });
  document.addEventListener('contextmenu', (ev) => {
    const el = ev.target.closest(MENU_FOR);
    if (!el) return;
    ev.preventDefault(); // en el móvil ya lo abre la pulsación larga
    if (!sheet && ev.pointerType === 'mouse') openMenuFor(el);
  });
  document.addEventListener('pointerdown', (ev) => {
    const grip = ev.target.closest('.grip');
    if (grip) { ev.preventDefault(); startReorder(ev, grip); return; }
    const az = ev.target.closest('.az');
    if (az) { ev.preventDefault(); startIndex(ev, az); return; }
    const fit = ev.target.closest('.fit');
    if (fit) { ev.preventDefault(); startFit(ev, fit); }
  });
  const touched = () => { lastTouch = Date.now(); };
  document.addEventListener('touchstart', touched, { passive: true });
  window.addEventListener('scroll', touched, { passive: true });
  document.addEventListener('pointerdown', handOn, { passive: true, capture: true });
  document.addEventListener('click', () => { if (awakeFor.size) holdScreen(); }, { capture: true }); // en iPhone, a veces solo se concede al tocar

  document.addEventListener('visibilitychange', () => {
    clearTimeout(trimTimer);
    if (aiMark) markAI(document.hidden ? `${aiMark}|` : aiMark);
    if (vzMark) markVz(vzMark);
    if (document.visibilityState === 'hidden') {
      saveAll();
      if (DB.stuck() && canRestart()) restart(); else reloadIfNew();
      trimTimer = setTimeout(trimMemory, 4000);
      return;
    }
    if (awakeFor.size) holdScreen();
    handOn();
    LY.wake?.();
    pumpLyrics();
    updateProgress();
    const h1 = shown?.v === 'home' && $('.large-title', shown.el);
    if (h1 && h1.textContent !== hello()) render(); // se abrió por la mañana y ya es por la tarde
    if (lyricsMode && playerOpen) { syncLyrics(true, true); lyricsTick(); }
    soonKinds(2500);
    soonVz();
    soonLevels();
    setTimeout(() => trimArtBars().catch((e) => console.warn(e)), 3000);
    autoImport();
  });
  window.addEventListener('pagehide', () => { saveAll(); markAI(''); markVz(''); });
  // Al dejar la app en segundo plano, el iPhone la pone un instante en claro y en oscuro para hacerle fotos. Mientras no se ve no se hace caso, y al
  // volver se mira si de verdad ha cambiado.
  const onScheme = () => { if (!document.hidden && isDark() !== tinted) applyTheme(); };
  darkMQ.addEventListener?.('change', onScheme);
  document.addEventListener('visibilitychange', onScheme);
  let resizeTimer = 0;
  let width = window.innerWidth;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (subs.units && lyricsMode) { subs.measure(); syncLyrics(true, true); } else if (playerOpen) marquee();
      if (demo.subs) showDemo();
      paintCut();
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      if (wallOn()) applyWall().catch((e) => console.warn(e)); // al girar el móvil, el dibujo se hace a lo ancho
      placePill(TABS.indexOf(NAV.tab));
      render(); // cambia el número de columnas
    }, 160);
  });
}

// Al dejar la app se guarda todo de una vez, en una sola escritura: puede que el móvil no dé tiempo a más.
function saveAll() { saveQueue(true); flushSaves(true); diary.flush(true); }

// Con la app en segundo plano se suelta todo lo que se puede volver a crear. Cuanto menos ocupa, menos veces la cierra
// el móvil mientras suena la música.
let trimTimer = 0;
function trimMemory() {
  if (!document.hidden) return;
  threads.forEach((w) => { if (w && !w.jobs.size) w.close(); });
  transcriber.free();
  if (!aligner.busy) aligner.cancel();
  for (const st of Object.values(NAV.stacks)) st.forEach((_, i) => dropPage(st, i));
  trimArts(3);
  lyricsMem.clear();
  freeLyricIndex();
  warmed.clear();
}

// Hasta la 2.0, una canción que llegaba por dos sitios a la vez se podía añadir dos veces. Aquí se quedan en una,
// con las listas, las favoritas y las reproducciones de las dos.
const twice = []; // canciones cuyo archivo ya tiene otra
function joinTwice(queue, pos) {
  const swap = new Map();
  const changed = new Set();
  for (const t of twice) {
    const k = S.tracks.get(S.keys.get(t.key));
    if (!k || k === t) continue;
    k.heard = heardOf(k) + heardOf(t);
    k.playCount = (k.playCount || 0) + (t.playCount || 0);
    k.lastPlayedAt = Math.max(k.lastPlayedAt || 0, t.lastPlayedAt || 0);
    k.addedAt = Math.min(k.addedAt, t.addedAt);
    if (t.favorite && !k.favorite) { k.favorite = true; k.favAt = t.favAt; }
    S.tracks.delete(t.id);
    swap.set(t.id, k.id);
    changed.add(k);
  }
  if (!swap.size) return;
  const to = (id) => swap.get(id) || id;
  const lists = [...S.playlists.values()].filter((p) => p.ids.some((id) => swap.has(id)));
  for (const p of lists) p.ids = [...new Set(p.ids.map(to))];
  if (queue) {
    for (const k of ['ctx', 'orig', 'upNext']) queue[k] = [...new Set((queue[k] || []).map(to))];
    queue.cur = to(queue.cur);
  }
  if (pos) pos.id = to(pos.id);
  // Se guarda con calma, cuando ya se ve la app.
  setTimeout(async () => {
    const lyr = new Map();
    for (const t of twice) {
      const k = S.tracks.get(swap.get(t.id));
      if (!k || k.lyrics === 'found' || t.lyrics !== 'found') continue;
      const rec = await DB.get('lyrics', t.id).catch(() => null);
      if (rec) { lyr.set(k.id, rec); k.lyrics = 'found'; }
    }
    await DB.batch(['tracks', 'files', 'lyrics', 'playlists', 'kv'], (s) => {
      for (const k of changed) s('tracks').put(k);
      for (const p of lists) s('playlists').put(p);
      for (const [id, rec] of lyr) s('lyrics').put(rec, id);
      for (const id of swap.keys()) { s('tracks').delete(id); s('files').delete(id); s('lyrics').delete(id); s('kv').delete(earKey(id)); }
    });
    twice.length = 0;
    toast(swap.size === 1 ? 'Había una canción repetida: ahora está una sola vez' : `Había ${swap.size} canciones repetidas: ahora están una sola vez`, { ms: 4000 });
  }, 1500);
}

// Lo mínimo para enseñar la primera pantalla: ni carátulas ni letras.
async function loadAll() {
  let [tracks, playlists, settings, recent, folder, videoKeys, colors, queue, pos, dropbox, groq, pics, mixes] = await DB.read(['tracks', 'playlists', 'kv'], (s) => {
    const kv = s('kv');
    return [s('tracks').getAll(), s('playlists').getAll(), ...['settings', 'recent', 'folder', 'videoKeys', 'artColors', 'queue', 'pos', 'dropbox', 'groq', 'pics', 'mixes'].map((k) => kv.get(k))];
  });
  if (settings) Object.assign(S.settings, settings);
  else if (!tracks.length && IS_IOS && IS_STANDALONE) { S.settings.icon = 'onda-app'; saveSettings(); } // icono añadido con la 2.3.1 o posterior
  knownWall();
  groqKey = groq || '';
  S.settings.aiModel = aiModel(S.settings.aiModel);
  if (S.settings.aiModel === 'cloud' && !groqKey) S.settings.aiModel = 'small';
  if (S.settings.folderCleanup) { if (!settings.folderMode) S.settings.folderMode = 'move'; delete S.settings.folderCleanup; } // hasta la 2.0 era un interruptor
  for (const t of tracks) {
    S.tracks.set(t.id, t);
    const same = S.tracks.get(S.keys.get(t.key));
    if (!same) S.keys.set(t.key, t.id);
    else if (t.key && same.size === t.size && Math.abs((same.duration || 0) - (t.duration || 0)) < 1) twice.push(t);
  }
  for (const p of playlists) S.playlists.set(p.id, p);
  S.recent = Array.isArray(recent) ? recent : [];
  S.folder = folder || null;
  if (Array.isArray(videoKeys)) S.videoKeys = new Set(videoKeys);
  if (colors) for (const [id, c] of Object.entries(colors)) artColors.set(id, c);
  dbx = dropbox || null;
  S.pics = pics || {};
  if (S.settings.name || S.pics.me) keepHello();
  if (mixes?.list) Object.assign(MX, mixes);
  try {
    pos = JSON.parse(localStorage.getItem(POS)) || pos; // hasta la 3.0 estaba en la base de datos
    const back = JSON.parse(sessionStorage.getItem('onda-back')); // Onda se acaba de reiniciar sola (ver restart)
    sessionStorage.removeItem('onda-back');
    if (back) { queue = back; pos = null; queueDirty = true; }
  } catch { /* sin localStorage */ }
  joinTwice(queue, pos);
  rebuild();
  return { needColors: !colors && tracks.some((t) => t.artId), queue, pos };
}

// Bibliotecas de versiones anteriores: los colores estaban dentro de cada carátula.
async function readColors() {
  let colors = null;
  try { ({ colors } = await background().call('art-colors')); } catch {
    colors = Object.fromEntries((await DB.entries('art').catch(() => [])).filter(([, rec]) => rec.color).map(([id, rec]) => [id, rec.color]));
  }
  for (const [id, c] of Object.entries(colors)) artColors.set(id, c);
  saveArtColors();
  const t = curTrack();
  if (t) applyColors(artColors.get(t.artId) || null);
}

// Cuando hay versión nueva, se cambia al instante si acabas de abrir la app; si ya la estás usando, al dejarla.
const opened = Date.now();
let newVersion = false;
async function reloadIfNew() {
  const can = () => newVersion && !importing && !dropboxBusy && !F.run && !aiBusy() && audio.paused
    && (document.hidden || (Date.now() - opened < 14000 && !lastTouch && !sheet && !playerOpen));
  if (!can()) return;
  await DB.quiet(); // primero, que acabe lo que se esté guardando
  if (can()) location.reload();
}
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service worker:', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    newVersion = true;
    reloadIfNew();
  });
  setTimeout(() => whenIdle(() => { if (navigator.onLine && !newVersion) navigator.serviceWorker.controller?.postMessage('revisar'); }), 9000);
}

const painted = () => new Promise((r) => { if (document.hidden) r(); else requestAnimationFrame(() => setTimeout(r, 0)); });

// La base de datos no contesta al abrir (ver db.js). Se dice y se sigue esperando: si se diera por vacía, parecería que la música se ha perdido.
function slowStart() {
  const box = $('.boot');
  if (!box || $('.empty', box)) return;
  $('#tabs').inert = true;
  box.removeAttribute('aria-hidden');
  box.innerHTML = `<div class="empty"><h2>Onda está tardando en abrir</h2><p>Tu música sigue guardada. Si no se abre en un momento, cierra Onda del todo${IS_IOS ? ' (deslízala hacia arriba y échala de la pantalla)' : ''} y vuelve a entrar.</p><button class="btn primary" data-act="restart">Volver a intentarlo</button></div>`;
}

async function init() {
  history.scrollRestoration = 'manual';
  wireEvents();
  let last = null;
  let start = {};
  const slow = setTimeout(slowStart, 7000);
  try {
    start = await loadAll();
    last = restoreQueue(start.queue, start.pos);
  } catch (e) {
    console.error(e);
    if (DB.isStuck(e)) { slowStart(); return; }
    toast('No se ha podido abrir la biblioteca. Revisa que el navegador no esté en modo privado', { ms: 6000 });
  }
  clearTimeout(slow);
  ready = true;
  $('#tabs').inert = false;
  applyLite();
  applyTheme();
  updateTabs();
  updateControls();
  if (S.settings.lyOpen) setLyricsMode(true);
  if (last) {
    pendingSeek = last.at;
    updateMini();
    applyColors(artColors.get(curTrack().artId) || null);
  }
  applyWall().catch((e) => console.warn(e));
  show(topEntry());
  // Las barras del logo se abren y detrás llega Inicio, pieza a pieza.
  const logo = $('#splash')?.getAnimations()[0];
  if (logo && !calm()) ripple(bitsOf(shown.el), { y: 18, span: 160, wait: Math.max(0, 490 - (logo.currentTime || 0)) });
  // Al recargar en una pantalla interior quedan pasos de más en el historial: se vuelve al principio.
  if (history.state?.onda) { hDepth = history.state.onda; syncHistory(); }
  await painted();

  // A partir de aquí la app ya se puede usar; el resto llega sin prisa.
  if (IS_IOS && !IS_STANDALONE && new URLSearchParams(location.search).has('icono')) go({ v: 'install' });
  startDiary();
  if (last) {
    loadAndPlay(last.id, { autoplay: false, at: last.at, dir: 0 }).catch((e) => console.warn(e));
    counted = last.counted;
  }
  if (new URLSearchParams(location.search).has('compartido')) history.replaceState(history.state, '', location.pathname);
  if (start.needColors) readColors();
  await processInbox();
  autoImport(true);
  registerSW();
  if (S.tracks.size && navigator.storage?.persisted) {
    navigator.storage.persisted().then((p) => p || navigator.storage.persist()).catch(() => {});
  }
  checkAICrash();
  checkVzCrash();
  setTimeout(() => whenIdle(askName), 700);
  // Las letras que faltan se buscan solas en cuanto la app está en calma. Sigue por donde iba la última vez.
  setTimeout(() => whenIdle(async () => {
    await lyricsUpgrade().catch((e) => console.warn(e));
    const ids = S.settings.autoLyrics || S.settings.lyJob ? dueIds() : [];
    if (ids.length) queueLyrics(ids); else paintLyJob(true);
    soonVz(1000);
    if (S.settings.aiJob && !aiBusy() && await aiReady()) queueAI(aiTodo().map((t) => t.id), { auto: true });
  }), 3500);
  setTimeout(() => whenIdle(() => checkLengths().catch((e) => console.warn(e))), 2200);
  // Con la app en reposo se deja preparado lo que se suele abrir después.
  setTimeout(() => whenIdle(async () => {
    sortedSongs();
    await warmArt();
    await trimArtBars().catch((e) => console.warn(e));
  }), 900);
  soonKinds(1100);
  soonMixes(2600);
  soonLevels(5000);
  setTimeout(() => warmNames().then(() => twins()), 6000); // la cuenta de repetidas, ya hecha para cuando se abran los Ajustes
}

init();
