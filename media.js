// media.js — Convierte un archivo de audio en una canción lista para guardar: datos, carátula y letra incrustada.
// Trabaja en segundo plano (bg-worker.js); si el navegador no puede, lo usa la propia app.
import { readTags, fromFileName } from './tags.js';
import { parseLRC } from './lyrics.js';

const MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', m4b: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', aif: 'audio/aiff', aiff: 'audio/aiff', webm: 'audio/webm' };
const IN_PAGE = typeof document !== 'undefined';
export const CAN_DRAW = IN_PAGE || (typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function');
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);

// ───────────────────────── Carátulas ─────────────────────────

function makeCanvas(w, h) {
  if (!IN_PAGE) return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// box: [x, y, ancho, alto] de la parte que se quiere, de 0 a 1.
function scaled(src, max, box = [0, 0, 1, 1]) {
  const w0 = src.naturalWidth || src.width;
  const h0 = src.naturalHeight || src.height;
  const [x, y, w, h] = [box[0] * w0, box[1] * h0, box[2] * w0, box[3] * h0];
  const k = Math.min(1, max / Math.max(w, h));
  const c = makeCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
  const ctx = c.getContext('2d', { alpha: false });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
  return c;
}

const jpeg = (c, quality) => (c.convertToBlob
  ? c.convertToBlob({ type: 'image/jpeg', quality })
  : new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/jpeg', quality)));

async function loadBitmap(blob) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(blob); } catch (e) { if (!IN_PAGE) throw e; }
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

// Color que mejor representa la carátula: pesa más lo saturado y ni muy claro ni muy oscuro.
function dominantColor(src) {
  const c = scaled(src, 24);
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

// ─── Franjas ───
// Las carátulas de los vídeos traen franjas negras arriba y abajo, o son una portada pequeña en mitad de un fondo liso. Se busca la
// imagen de verdad quitando bordes de un solo color, siempre que lo que quede dentro sea un rectángulo: un logo sobre un fondo liso
// o un texto suelto se dejan como están.
export function frameOf(data, W, H) {
  let [x0, y0, x1, y1] = [0, 0, W, H];
  // Una línea horizontal, o vertical (v), entre a y b: su color medio, qué parte se aparta de otro color y el tramo seguido más largo que lo hace.
  const line = (v, at, a, b) => {
    const step = Math.max(1, Math.floor((b - a) / 160));
    const px = (i) => (v ? i * W + at : at * W + i) * 4;
    const n = Math.ceil((b - a) / step);
    return {
      mean() { const c = [0, 0, 0]; for (let i = a; i < b; i += step) for (let k = 0; k < 3; k++) c[k] += data[px(i) + k] / n; return c; },
      off(c, tol) {
        let m = 0; let run = 0; let best = 0; let gap = 0;
        for (let i = a; i < b; i += step) {
          const p = px(i);
          if (Math.max(Math.abs(data[p] - c[0]), Math.abs(data[p + 1] - c[1]), Math.abs(data[p + 2] - c[2])) > tol) { m++; run++; gap = 0; best = Math.max(best, run); } else if (++gap > 1) run = 0;
        }
        return [m / n, best / n];
      },
    };
  };
  // Cuánto borde liso hay desde un lado (n) y qué parte de la línea cambia de golpe donde se acaba (edge). La compresión ensucia
  // unas pocas líneas antes del canto: se busca el salto de verdad un poco más allá.
  const side = (v, end) => {
    const [a, b] = v ? [y0, y1] : [x0, x1];
    const [from, to] = v ? [x0, x1] : [y0, y1];
    const size = to - from;
    const at = (i) => line(v, end ? to - 1 - i : from + i, a, b);
    const ref = at(3).mean(); // las tres primeras pueden venir sucias
    let n = 3;
    while (n < size && at(n).off(ref, 11)[0] <= 0.03) n++;
    if (n < 6 || n >= size * 0.8) return { n: 0, edge: n < 6 ? 1 : 0, run: 0, size };
    const next = Array.from({ length: Math.min(14, size - n) }, (_, i) => at(n + i).off(ref, 14));
    const edge = Math.max(...next.slice(0, 7).map((x) => x[0]));
    const m = next.findIndex((x) => x[0] >= edge * 0.7);
    const run = (i) => next[Math.min(next.length - 1, i)][1];
    return { n: n + m, edge, run: run(m + 1) >= run(m + 6) * 0.85 ? run(m + 1) : 0, size }; // si sigue ensanchándose es una curva
  };
  // Las dos franjas de una dirección, si de verdad lo son: iguales y con el canto recto, o al menos un buen trozo.
  // Las letras y los dibujos no valen: empiezan poco a poco o a trozos.
  const pair = (v) => {
    const p = side(v, false);
    const q = side(v, true);
    const { size } = p;
    if (size < 60) return null;
    const inner = size - p.n - q.n;
    if (!p.n || !q.n || p.n + q.n < size * 0.03 || inner < size * 0.2) return null;
    if (Math.abs(p.n - q.n) > size * 0.03) return null; // siempre van a la par: una banda lisa a un solo lado es de la portada
    return (p.edge >= 0.5 && q.edge >= 0.5) || (p.run >= 0.16 && q.run >= 0.16) ? [p.n + 1, q.n + 1] : null; // sin la línea del canto
  };
  for (let i = 0; i < 4; i++) {
    const rows = pair(false);
    if (rows) { y0 += rows[0]; y1 -= rows[1]; }
    const cols = pair(true);
    if (cols) { x0 += cols[0]; x1 -= cols[1]; }
    if (!rows && !cols) break;
  }
  const all = [x0 / W, y0 / H, (W - x1) / W, (H - y1) / H];
  if (all.every((x) => x === 0) || (x1 - x0) * (y1 - y0) < W * H * 0.06) return null;
  // Un marco fino por los cuatro lados es parte del diseño de la portada.
  if (all.every((x) => x > 0.01 && x < 0.12)) return null;
  return [all[0], all[1], 1 - all[0] - all[2], 1 - all[1] - all[3]];
}
function findFrame(bmp) {
  const c = scaled(bmp, 480);
  return frameOf(c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data, c.width, c.height);
}

// Tres tamaños: el reproductor (full), las portadas grandes (mid) y las filas (thumb). onlyFramed: solo si tenía franjas.
export async function makeArt(blob, onlyFramed = false) {
  const bmp = await loadBitmap(blob);
  let box = null;
  try { box = findFrame(bmp); } catch { /* sin acceso a los píxeles: se queda entera */ }
  if (onlyFramed && !box) { bmp.close?.(); return null; }
  const big = scaled(bmp, 1000, box || undefined);
  bmp.close?.();
  const medium = scaled(big, 480);
  const small = scaled(medium, 160);
  const color = dominantColor(small);
  const [full, mid, thumb] = await Promise.all([jpeg(big, 0.86), jpeg(medium, 0.82), jpeg(small, 0.8)]);
  return { full, mid, thumb: new Uint8Array(await thumb.arrayBuffer()), color };
}

// La miniatura se guarda aparte (clave «t:» + id) y como datos sueltos: ocupa poco y se leen cientos de golpe.
export const THUMB = 't:';
export const putArt = (os, { id, full, mid, thumb, color }) => { os.put({ full, mid, color }, id); os.put(thumb, THUMB + id); };

export async function makeMid(blob) {
  const bmp = await loadBitmap(blob);
  const c = scaled(bmp, 480);
  bmp.close?.();
  return jpeg(c, 0.82);
}

// ─── Fotos ───
// La que se elige para un tipo de música, para una lista o para el fondo de Inicio. Se guarda entera y en los tamaños de una carátula;
// el encuadre se decide al pintarla. La del fondo lleva también una copia desenfocada: así no hay que desenfocar nada al deslizar.
async function loadPhoto(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image(); // y no createImageBitmap: en algunos iPhone dejaba tumbadas las fotos hechas en vertical
    img.src = url;
    await img.decode();
    return img;
  } catch { return createImageBitmap(blob); } finally { setTimeout(() => URL.revokeObjectURL(url), 4000); }
}

// Tu foto, ya recortada en cuadrado y pequeña. x, y: por dónde (de 0 a 100); z: cuánto se ha acercado.
export async function cutFace(blob, { x, y, z = 1 }) {
  const src = await loadPhoto(blob);
  const [w, h] = [src.naturalWidth || src.width, src.naturalHeight || src.height];
  const side = Math.min(w, h) / (z || 1);
  const c = scaled(src, 216, [((1 - side / w) * x) / 100, ((1 - side / h) * y) / 100, side / w, side / h]);
  src.close?.();
  return c.toDataURL('image/jpeg', 0.88);
}

export async function makePhoto(blob, wall = false) {
  const src = await loadPhoto(blob);
  const big = scaled(src, wall ? 1800 : 1300);
  src.close?.();
  const medium = scaled(big, 720);
  const small = scaled(medium, 220);
  const [full, mid, thumb, soft] = await Promise.all([jpeg(big, 0.84), jpeg(medium, 0.82), jpeg(small, 0.8), wall ? softCopy(medium) : null]);
  return { full, mid, thumb: new Uint8Array(await thumb.arrayBuffer()), color: dominantColor(small), ratio: big.width / big.height, ...(soft ? { soft } : {}) };
}

// Tres pasadas de media corrida, por filas y por columnas, sobre una copia pequeña: al ampliarla queda un desenfoque limpio.
function softCopy(src) {
  const c = scaled(src, 300);
  const { width: W, height: H } = c;
  const ctx = c.getContext('2d');
  const img = ctx.getImageData(0, 0, W, H);
  let a = Float32Array.from(img.data);
  let b = new Float32Array(a.length);
  const R = Math.max(3, Math.round(Math.max(W, H) / 50));
  const pass = (w, h) => {
    for (let y = 0; y < h; y++) {
      for (let k = 0; k < 3; k++) {
        const at = (x) => a[(y * w + (x < 0 ? 0 : x > w - 1 ? w - 1 : x)) * 4 + k];
        let sum = 0;
        for (let x = -R; x <= R; x++) sum += at(x);
        for (let x = 0; x < w; x++) { b[(x * h + y) * 4 + k] = sum / (2 * R + 1); sum += at(x + R + 1) - at(x - R); } // se gira: la siguiente pasada va por el otro lado
      }
    }
    [a, b] = [b, a];
  };
  for (let i = 0; i < 3; i++) { pass(W, H); pass(H, W); }
  for (let i = 0; i < a.length; i++) if (i % 4 < 3) img.data[i] = a[i];
  ctx.putImageData(img, 0, 0);
  return c.convertToBlob ? c.convertToBlob({ type: 'image/png' }) : new Promise((res) => { c.toBlob(res, 'image/png'); });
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

// ───────────────────────── Canción ─────────────────────────

// Descargas fallidas: archivos vacíos, rellenos de ceros o páginas web guardadas con nombre de canción.
async function isBroken(f) {
  if (!f.size) return true;
  const head = new Uint8Array(await f.slice(0, 2048).arrayBuffer());
  if (head.every((x) => x === 0)) return true;
  return /^\s*(<!doctype|<html|<head|<\?xml|<!--)/i.test(String.fromCharCode(...head.subarray(0, 80)).replace(/^ï»¿/, ''));
}

// known: Set con las carátulas que ya están guardadas (se actualiza aquí).
// Devuelve { t, blob, lyr, art } — art es { id, full, mid, thumb, color } solo si es nueva.
export async function processFile(f, key, known, at = Date.now()) {
  if (await isBroken(f)) throw new Error('No es un archivo de audio');
  const tags = await readTags(f);
  const ext = ((f.name || '').match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
  const type = f.type && f.type.startsWith('audio/') ? f.type : (MIME[ext] || 'audio/mpeg');
  const guess = fromFileName(f.name);
  let artId = null;
  let art = null;
  if (tags.picture) {
    try {
      const id = `a${(await sha1(tags.picture.data)).slice(0, 24)}`;
      if (!known.has(id)) {
        art = { id, ...(await makeArt(new Blob([tags.picture.data], { type: tags.picture.mime }))) };
        known.add(id);
      }
      artId = id;
    } catch (e) {
      console.warn('Carátula no válida', f.name, e);
    }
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
    ...(tags.secs != null ? { secs: tags.secs } : {}), // lo que dura de verdad, si el archivo va por trozos
    size: f.size,
    type,
    fileName: f.name || '',
    artId,
    addedAt: at,
    playCount: 0,
    lastPlayedAt: 0,
    favorite: false,
    favAt: 0,
    lyrics: 'none',
  };
  let lyr = null;
  if (tags.lyrics) {
    const parsed = parseLRC(tags.lyrics);
    if (parsed) {
      lyr = { lrc: parsed.synced ? tags.lyrics : null, plain: parsed.synced ? null : parsed.plain, source: 'embedded', offset: 0, updatedAt: Date.now() };
      t.lyrics = 'found';
    }
  }
  return { t, lyr, art, blob: f.type === type ? f : new Blob([f], { type }) };
}

// Guarda en una sola transacción lo que devuelve processFile (uno o varios).
// ref: archivo de la carpeta vinculada. Se guarda solo la referencia y no una copia del audio.
export function store(DB, items) {
  return DB.batch(['tracks', 'files', 'lyrics', 'art'], (s) => {
    for (const { t, blob, lyr, art, ref } of items) {
      if (ref) t.src = 'dir';
      s('tracks').put(t);
      s('files').put(ref || blob, t.id);
      if (lyr) s('lyrics').put(lyr, t.id);
      if (art) putArt(s('art'), art);
    }
  });
}

export const isFull = (e) => !!e && (e.name === 'QuotaExceededError' || /quota|space/i.test(e.message || ''));
