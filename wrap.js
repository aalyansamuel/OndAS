// wrap.js — El archivo de una canción, listo para mandarlo: con su nombre de verdad, y con la portada, el artista y la letra dentro.
//
// Una canción descargada suele llamarse «artista_-_titulo_(official_video)_320.mp3» y no llevar portada. Quien la recibe la ve igual que en Onda, en
// el reproductor que use. Es una copia: el archivo guardado no cambia, y el sonido se manda tal cual, sin volver a comprimirlo.

import { open, glue } from './level.js';

const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const n4 = (...v) => v.flatMap((n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const latin = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const utf8 = (s) => new TextEncoder().encode(s);
const tagAt = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
function join(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// ───────────────────────── El nombre ─────────────────────────

const EXT = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/ogg': 'ogg', 'audio/opus': 'opus', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/aiff': 'aif', 'audio/webm': 'webm' };
export function fileName(title, artist, ext) {
  const clean = (s) => String(s || '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').replace(/[/\\:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  let name = [clean(artist), clean(title)].filter(Boolean).join(' - ') || 'Canción';
  if (name.length > 96) name = name.slice(0, 96).trim();
  return `${name.replace(/^\.+|\.+$/g, '') || 'Canción'}.${ext}`;
}

// ───────────────────────── MP3 (ID3v2.3) ─────────────────────────

function id3({ title, artist, album, year, cover, plain, lrc }) {
  const wide = (s) => { const out = new Uint8Array(2 + s.length * 2); out[0] = 0xff; out[1] = 0xfe; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); out[2 + i * 2] = c & 255; out[3 + i * 2] = c >> 8; } return out; };
  const frame = (id, ...parts) => { const body = join(...parts); return join(latin(id), n4(body.length), [0, 0], body); };
  const text = (id, s) => (s ? frame(id, [1], wide(s)) : []);
  const body = join(
    text('TIT2', title), text('TPE1', artist), text('TALB', album), text('TYER', year && String(year)),
    cover ? frame('APIC', [0], latin('image/jpeg'), [0, 3, 0], cover) : [],
    plain ? frame('USLT', [1], latin('spa'), wide(''), [0, 0], wide(plain)) : [],
    lrc ? frame('TXXX', [1], wide('LYRICS'), [0, 0], wide(lrc)) : [], // con sus tiempos: si quien la recibe usa Onda, la letra ya le va a la vez que la música
  );
  const n = body.length;
  return join(latin('ID3'), [3, 0, 0, (n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127], body);
}

function intoMP3(b, info) {
  let from = 0; // lo que ya llevara se quita: puede ir repetido
  while (b[from] === 0x49 && b[from + 1] === 0x44 && b[from + 2] === 0x33 && from + 10 < b.length) from += 10 + (((b[from + 6] & 127) << 21) | ((b[from + 7] & 127) << 14) | ((b[from + 8] & 127) << 7) | (b[from + 9] & 127)) + (b[from + 5] & 16 ? 10 : 0);
  if (from >= b.length - 1000) return null;
  return [id3(info), b.subarray(from)];
}

// ───────────────────────── M4A ─────────────────────────

const box = (name, ...parts) => { const body = join(...parts); return join(n4(body.length + 8), latin(name), body); };
function boxesOf(b, from, to) {
  const out = [];
  for (let p = from; p + 8 <= to;) {
    let size = u32(b, p);
    if (size === 1) size = u32(b, p + 8) * 4294967296 + u32(b, p + 12); else if (!size) size = to - p;
    if (size < 8 || p + size > to) return null;
    out.push({ name: tagAt(b, p + 4), at: p, end: p + size, head: u32(b, p) === 1 ? 16 : 8 });
    p += size;
  }
  return out;
}

function ilst({ title, artist, album, year, cover, plain, lrc }) {
  const item = (name, kind, value) => box(name, box('data', n4(kind, 0), value));
  const own = (name, value) => box('----', box('mean', n4(0), latin('com.apple.iTunes')), box('name', n4(0), latin(name)), box('data', n4(1, 0), utf8(value)));
  const list = box('ilst',
    lrc ? own('LYRICS', lrc) : [], // delante: Onda se queda con la primera que encuentra
    item('\xa9nam', 1, utf8(title)), artist ? item('\xa9ART', 1, utf8(artist)) : [], album ? item('\xa9alb', 1, utf8(album)) : [], year ? item('\xa9day', 1, utf8(String(year))) : [],
    cover ? item('covr', 13, cover) : [], plain ? item('\xa9lyr', 1, utf8(plain)) : []);
  return box('udta', box('meta', n4(0), box('hdlr', n4(0, 0), latin('mdirappl'), n4(0, 0), [0]), list));
}

function intoM4A(b, info) {
  const top = boxesOf(b, 0, b.length);
  const moov = top?.find((x) => x.name === 'moov');
  if (!moov || top[0].name !== 'ftyp' || top.some((x) => x.name === 'moof')) return null;
  const kids = boxesOf(b, moov.at + moov.head, moov.end);
  if (!kids) return null;
  const body = join(...kids.filter((k) => k.name !== 'udta' && k.name !== 'meta').map((k) => b.slice(k.at, k.end)), ilst(info));
  const next = join(n4(body.length + 8), latin('moov'), body);
  // Si el índice va delante del sonido y cambia de tamaño, el sonido se corre: hay que apuntarlo en cada sitio que diga dónde está.
  const move = next.length - (moov.end - moov.at);
  let ok = true;
  const walk = (from, to) => {
    for (const x of boxesOf(next, from, to) || []) {
      if (/^(trak|mdia|minf|stbl)$/.test(x.name)) walk(x.at + x.head, x.end);
      if (x.name !== 'stco' && x.name !== 'co64') continue;
      const wide = x.name === 'co64';
      const n = u32(next, x.at + 12);
      for (let i = 0; i < n; i++) {
        const p = x.at + 16 + i * (wide ? 8 : 4) + (wide ? 4 : 0);
        const was = u32(next, p);
        if (was < moov.at) continue;
        if (was + move > 0xffffffff || (wide && u32(next, p - 4))) { ok = false; return; }
        next.set(n4(was + move), p);
      }
    }
  };
  if (move) walk(8, next.length);
  return ok ? [b.subarray(0, moov.at), next, b.subarray(moov.end)] : null;
}

// Los M4A hechos de trozos, como los que salen de YouTube, y los AAC sueltos no se abren en todas partes ni admiten portada: el mismo sonido, trama a
// trama, en un M4A corriente.
function plainM4A(b) {
  const x = open(b);
  if (x?.kind !== 'aac' || x.at.length > 120000) return null;
  return new Uint8Array(glue(b, x, Array.from({ length: x.at.length / 2 }, (_, i) => i)).data);
}

// ───────────────────────── Lo que usa la app ─────────────────────────

// info: { title, artist, album, year, cover: los datos de un JPEG, plain: la letra, lrc: la letra con sus tiempos }.
// Devuelve { file, full: si lleva todo dentro }. Si es de un tipo que no se sabe retocar, va con su nombre y nada más.
export async function wrapSong(blob, info) {
  const type = blob.type || 'audio/mpeg';
  let ext = EXT[type] || 'mp3';
  let parts = null;
  try {
    const b = new Uint8Array(await blob.arrayBuffer());
    if (tagAt(b, 4) === 'ftyp') parts = intoM4A(b, info);
    else if (/^ID3/.test(tagAt(b, 0)) || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) { ext = 'mp3'; parts = intoMP3(b, info); }
    if (!parts) { const m = plainM4A(b); if (m) { parts = intoM4A(m, info); ext = 'm4a'; } } else if (ext !== 'mp3') ext = 'm4a';
  } catch (e) { console.warn('Archivo:', e); }
  const kind = parts ? (ext === 'mp3' ? 'audio/mpeg' : 'audio/mp4') : type;
  return { file: new File(parts || [blob], fileName(info.title, info.artist, ext), { type: kind }), full: !!parts };
}
