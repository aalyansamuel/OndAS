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

function scaled(src, max) {
  const w0 = src.naturalWidth || src.width;
  const h0 = src.naturalHeight || src.height;
  const k = Math.min(1, max / Math.max(w0, h0));
  const c = makeCanvas(Math.max(1, Math.round(w0 * k)), Math.max(1, Math.round(h0 * k)));
  const ctx = c.getContext('2d', { alpha: false });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, c.width, c.height);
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

// Tres tamaños: el reproductor (full), las portadas de las estanterías (mid) y las filas (thumb).
export async function makeArt(blob) {
  const bmp = await loadBitmap(blob);
  const big = scaled(bmp, 1000);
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
