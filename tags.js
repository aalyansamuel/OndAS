// tags.js — Lee título, artista, álbum, carátula, letra incrustada y duración
// de MP3 (ID3), M4A/AAC/ALAC/MP4, FLAC, OGG/Opus y WAV, sin librerías externas.

const decoder = (label) => { try { return new TextDecoder(label); } catch { return new TextDecoder('utf-8'); } };
const LATIN1 = decoder('windows-1252');
const UTF8 = decoder('utf-8');
const UTF16LE = decoder('utf-16le');
const UTF16BE = decoder('utf-16be');

async function bytes(blob, start, end) {
  start = Math.max(0, start);
  end = Math.min(blob.size, end);
  if (end <= start) return new Uint8Array(0);
  return new Uint8Array(await blob.slice(start, end).arrayBuffer());
}

const str = (b, s, e) => {
  let r = '';
  for (let i = s; i < e && i < b.length; i++) r += String.fromCharCode(b[i]);
  return r;
};
const u16 = (b, o) => (b[o] << 8) | b[o + 1];
const u24 = (b, o) => (b[o] << 16) | (b[o + 1] << 8) | b[o + 2];
const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const u32le = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const syncsafe = (b, o) => ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f);

export const GENRES = ['Blues', 'Classic Rock', 'Country', 'Dance', 'Disco', 'Funk', 'Grunge', 'Hip-Hop', 'Jazz', 'Metal',
  'New Age', 'Oldies', 'Other', 'Pop', 'R&B', 'Rap', 'Reggae', 'Rock', 'Techno', 'Industrial', 'Alternative', 'Ska',
  'Death Metal', 'Pranks', 'Soundtrack', 'Euro-Techno', 'Ambient', 'Trip-Hop', 'Vocal', 'Jazz+Funk', 'Fusion', 'Trance',
  'Classical', 'Instrumental', 'Acid', 'House', 'Game', 'Sound Clip', 'Gospel', 'Noise', 'Alternative Rock', 'Bass', 'Soul',
  'Punk', 'Space', 'Meditative', 'Instrumental Pop', 'Instrumental Rock', 'Ethnic', 'Gothic', 'Darkwave',
  'Techno-Industrial', 'Electronic', 'Pop-Folk', 'Eurodance', 'Dream', 'Southern Rock', 'Comedy', 'Cult', 'Gangsta',
  'Top 40', 'Christian Rap', 'Pop/Funk', 'Jungle', 'Native American', 'Cabaret', 'New Wave', 'Psychedelic', 'Rave',
  'Showtunes', 'Trailer', 'Lo-Fi', 'Tribal', 'Acid Punk', 'Acid Jazz', 'Polka', 'Retro', 'Musical', 'Rock & Roll',
  'Hard Rock', 'Folk', 'Folk-Rock', 'National Folk', 'Swing', 'Fast Fusion', 'Bebop', 'Latin', 'Revival', 'Celtic',
  'Bluegrass', 'Avantgarde', 'Gothic Rock', 'Progressive Rock', 'Psychedelic Rock', 'Symphonic Rock', 'Slow Rock',
  'Big Band', 'Chorus', 'Easy Listening', 'Acoustic', 'Humour', 'Speech', 'Chanson', 'Opera', 'Chamber Music', 'Sonata',
  'Symphony', 'Booty Bass', 'Primus', 'Porn Groove', 'Satire', 'Slow Jam', 'Club', 'Tango', 'Samba', 'Folklore',
  'Ballad', 'Power Ballad', 'Rhythmic Soul', 'Freestyle', 'Duet', 'Punk Rock', 'Drum Solo', 'A Cappella', 'Euro-House',
  'Dance Hall'];

function mapGenre(g) {
  if (!g) return '';
  g = String(g).trim();
  let m = g.match(/^\((\d+)\)(.*)$/);
  if (m) return m[2].trim() || GENRES[+m[1]] || '';
  m = g.match(/^(\d+)$/);
  if (m) return GENRES[+m[1]] || '';
  return g;
}

export function sniffImage(d) {
  if (!d || d.length < 12) return null;
  if (d[0] === 0xff && d[1] === 0xd8) return 'image/jpeg';
  if (d[0] === 0x89 && d[1] === 0x50 && d[2] === 0x4e && d[3] === 0x47) return 'image/png';
  if (str(d, 0, 4) === 'RIFF' && str(d, 8, 12) === 'WEBP') return 'image/webp';
  if (str(d, 0, 3) === 'GIF') return 'image/gif';
  return null;
}

// ───────────────────────── ID3v2 (MP3, a veces AAC/FLAC) ─────────────────────────

function decodeText(enc, b) {
  let s;
  if (enc === 1) {
    if (b[0] === 0xff && b[1] === 0xfe) s = UTF16LE.decode(b.subarray(2));
    else if (b[0] === 0xfe && b[1] === 0xff) s = UTF16BE.decode(b.subarray(2));
    else s = UTF16LE.decode(b);
  } else if (enc === 2) s = UTF16BE.decode(b);
  else if (enc === 3) s = UTF8.decode(b);
  else s = LATIN1.decode(b);
  return s.replace(/\uFEFF/g, '');
}

// Separa un texto terminado en nulo (según la codificación) del resto de bytes.
function splitTerm(b, enc) {
  const wide = enc === 1 || enc === 2;
  let i = 0;
  if (wide) {
    while (i + 1 < b.length && !(b[i] === 0 && b[i + 1] === 0)) i += 2;
    if (i + 1 >= b.length) return [decodeText(enc, b), new Uint8Array(0)];
    return [decodeText(enc, b.subarray(0, i)), b.subarray(i + 2)];
  }
  while (i < b.length && b[i] !== 0) i++;
  return [decodeText(enc, b.subarray(0, i)), b.subarray(Math.min(b.length, i + 1))];
}

function unsync(b) {
  const out = new Uint8Array(b.length);
  let j = 0;
  for (let i = 0; i < b.length; i++) {
    out[j++] = b[i];
    if (b[i] === 0xff && b[i + 1] === 0x00) i++;
  }
  return out.subarray(0, j);
}

const V22 = { TT2: 'TIT2', TP1: 'TPE1', TP2: 'TPE2', TAL: 'TALB', TCO: 'TCON', TYE: 'TYER', TRK: 'TRCK', TPA: 'TPOS', PIC: 'PIC', ULT: 'USLT', TXX: 'TXXX', TLE: 'TLEN' };
const TEXT_FRAMES = { TIT2: 'title', TPE1: 'artist', TPE2: 'albumArtist', TALB: 'album', TCON: 'genre', TYER: 'year', TDRC: 'year', TORY: 'year', TDOR: 'year', TRCK: 'trackNo', TPOS: 'discNo', TLEN: 'tlen' };
const frameIdOk = (b, p, len) => /^[A-Z0-9]+$/.test(str(b, p, p + len)) && str(b, p, p + len).length === len;

export function parseID3(tag, ver, flags) {
  let b = tag;
  if (ver < 4 && (flags & 0x80)) b = unsync(b);
  let p = 0;
  if (flags & 0x40) {
    if (ver === 3) p = 4 + u32(b, 0);
    else if (ver === 4) p = syncsafe(b, 0);
  }
  const idLen = ver === 2 ? 3 : 4;
  const hdrLen = ver === 2 ? 6 : 10;
  const out = {};
  const pics = [];
  const lyrics = [];
  while (p + hdrLen <= b.length) {
    if (b[p] === 0 || !frameIdOk(b, p, idLen)) break; // relleno o fin
    const rawId = str(b, p, p + idLen);
    let size;
    if (ver === 2) size = u24(b, p + 3);
    else if (ver === 3) size = u32(b, p + 4);
    else {
      size = syncsafe(b, p + 4);
      const plain = u32(b, p + 4);
      // Algunos programas escriben tamaños normales en ID3v2.4: se comprueba cuál cuadra.
      const next = (n) => p + hdrLen + n;
      const okAt = (q) => q === b.length || q + 4 > b.length || b[q] === 0 || frameIdOk(b, q, 4);
      if (plain !== size && !okAt(next(size)) && okAt(next(plain))) size = plain;
    }
    const fflags = ver === 2 ? 0 : u16(b, p + 8);
    let data = b.subarray(p + hdrLen, Math.min(b.length, p + hdrLen + size));
    p += hdrLen + size;
    if (size <= 0) continue;
    if (ver === 3) {
      if (fflags & 0x00c0) continue; // comprimido o cifrado
      if (fflags & 0x0020) data = data.subarray(1);
    } else if (ver === 4) {
      if (fflags & 0x000c) continue;
      let off = 0;
      if (fflags & 0x0040) off += 1;
      if (fflags & 0x0001) off += 4;
      data = data.subarray(off);
      if (fflags & 0x0002) data = unsync(data);
    }
    const id = ver === 2 ? (V22[rawId] || rawId) : rawId;
    readFrame(id, data, out, pics, lyrics);
  }
  if (pics.length) {
    const front = pics.find((x) => x.type === 3) || pics[0];
    out.picture = { mime: front.mime, data: front.data };
  }
  if (lyrics.length) out.lyrics = lyrics.sort((a, b2) => b2.length - a.length)[0];
  return out;
}

function readFrame(id, d, out, pics, lyrics) {
  if (!d.length) return;
  if (id === 'TXXX') {
    const enc = d[0];
    const [desc, rest] = splitTerm(d.subarray(1), enc);
    const value = decodeText(enc, rest).replace(/\u0000+$/, '').trim();
    if (!value) return;
    if (/lyrics|^uslt$/i.test(desc)) lyrics.push(value);
    else if (/^album ?artist$/i.test(desc) && !out.albumArtist) out.albumArtist = value;
    return;
  }
  if (id[0] === 'T') {
    const key = TEXT_FRAMES[id];
    if (!key || out[key]) return;
    const values = decodeText(d[0], d.subarray(1)).split('\u0000').map((s) => s.trim()).filter(Boolean);
    if (values.length) out[key] = key === 'genre' ? values.map(mapGenre).filter(Boolean).join(', ') : values.join(', ');
    return;
  }
  if (id === 'APIC') {
    const enc = d[0];
    let i = 1;
    while (i < d.length && d[i] !== 0) i++;
    const mime = str(d, 1, i).toLowerCase();
    const type = d[i + 1];
    const [, img] = splitTerm(d.subarray(i + 2), enc);
    if (img.length > 64) pics.push({ type, mime: sniffImage(img) || (mime.includes('/') ? mime : 'image/jpeg'), data: img });
    return;
  }
  if (id === 'PIC') {
    const enc = d[0];
    const type = d[4];
    const [, img] = splitTerm(d.subarray(5), enc);
    if (img.length > 64) pics.push({ type, mime: sniffImage(img) || 'image/jpeg', data: img });
    return;
  }
  if (id === 'USLT') {
    const enc = d[0];
    const [, rest] = splitTerm(d.subarray(4), enc);
    const text = decodeText(enc, rest).replace(/\u0000+$/, '').trim();
    if (text) lyrics.push(text);
  }
}

async function readID3v1(file) {
  if (file.size < 128) return {};
  const b = await bytes(file, file.size - 128, file.size);
  if (str(b, 0, 3) !== 'TAG') return {};
  const field = (s, e) => LATIN1.decode(b.subarray(s, e)).replace(/\u0000.*$/s, '').trim();
  const out = { title: field(3, 33), artist: field(33, 63), album: field(63, 93), year: field(93, 97) };
  if (b[125] === 0 && b[126] !== 0) out.trackNo = String(b[126]);
  if (b[127] < GENRES.length) out.genre = GENRES[b[127]];
  return out;
}

// ───────────────────────── Duración de MP3 ─────────────────────────

const BITRATES = {
  '1-1': [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  '1-2': [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  '1-3': [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  '2-1': [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  '2-2': [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  '2-3': [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const RATES = { 1: [44100, 48000, 32000], 2: [22050, 24000, 16000], 25: [11025, 12000, 8000] };

function mpegHeader(b, i) {
  if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) return null;
  const vbits = (b[i + 1] >> 3) & 3;
  const lbits = (b[i + 1] >> 1) & 3;
  const bri = (b[i + 2] >> 4) & 15;
  const sri = (b[i + 2] >> 2) & 3;
  if (vbits === 1 || lbits === 0 || bri === 0 || bri === 15 || sri === 3) return null;
  const ver = vbits === 3 ? 1 : vbits === 2 ? 2 : 25;
  const layer = 4 - lbits;
  const bitrate = BITRATES[`${ver === 1 ? 1 : 2}-${layer}`][bri];
  const sr = RATES[ver][sri];
  const pad = (b[i + 2] >> 1) & 1;
  const mono = ((b[i + 3] >> 6) & 3) === 3;
  const spf = layer === 1 ? 384 : layer === 2 ? 1152 : ver === 1 ? 1152 : 576;
  let len;
  if (layer === 1) len = (Math.floor((12000 * bitrate) / sr) + pad) * 4;
  else len = Math.floor(((spf / 8) * bitrate * 1000) / sr) + pad;
  return { ver, layer, bitrate, sr, mono, spf, len };
}

export async function mp3Duration(file, start) {
  const b = await bytes(file, start, start + 131072);
  let i = 0;
  let h = null;
  for (; i + 4 < b.length; i++) {
    h = mpegHeader(b, i);
    if (!h) continue;
    const n = i + h.len;
    if (n + 2 > b.length || mpegHeader(b, n)) break; // la siguiente trama confirma la sincronía
    h = null;
  }
  if (!h) return null;
  const xo = i + 4 + (h.ver === 1 ? (h.mono ? 17 : 32) : (h.mono ? 9 : 17));
  const tag = str(b, xo, xo + 4);
  if (tag === 'Xing' || tag === 'Info') {
    const fl = u32(b, xo + 4);
    if (fl & 1) {
      const frames = u32(b, xo + 8);
      if (frames) return (frames * h.spf) / h.sr;
    }
  }
  if (str(b, i + 36, i + 40) === 'VBRI') {
    const frames = u32(b, i + 36 + 14);
    if (frames) return (frames * h.spf) / h.sr;
  }
  let end = file.size;
  const tail = await bytes(file, file.size - 128, file.size);
  if (str(tail, 0, 3) === 'TAG') end -= 128;
  const audioBytes = end - (start + i);
  return audioBytes > 0 ? (audioBytes * 8) / (h.bitrate * 1000) : null;
}

// ───────────────────────── MP4 / M4A ─────────────────────────

function walk(b, start, end, cb) {
  let p = start;
  while (p + 8 <= end) {
    let size = u32(b, p);
    const type = str(b, p + 4, p + 8);
    let hdr = 8;
    if (size === 1) { size = u32(b, p + 8) * 4294967296 + u32(b, p + 12); hdr = 16; }
    else if (size === 0) size = end - p;
    if (size < hdr || p + size > end + 8) break;
    cb(type, p + hdr, Math.min(end, p + size));
    p += size;
  }
}

async function readMP4(file) {
  const out = {};
  let pos = 0;
  for (let guard = 0; guard < 512 && pos + 8 <= file.size; guard++) {
    const h = await bytes(file, pos, pos + 16);
    let size = u32(h, 0);
    const type = str(h, 4, 8);
    let hdr = 8;
    if (size === 1) { size = u32(h, 8) * 4294967296 + u32(h, 12); hdr = 16; }
    else if (size === 0) size = file.size - pos;
    if (size < hdr) break;
    if (type === 'moov') {
      if (size > 96 * 1048576) break;
      const m = await bytes(file, pos + hdr, pos + size);
      parseMoov(m, out);
      out.secs = await pieceSeconds(file).catch(() => 0);
      if (out.secs) out.duration = out.secs;
      break;
    }
    pos += size;
  }
  return out;
}

// Cuánto dura de verdad un MP4 hecho de trozos, como los que salen de YouTube. El iPhone suma lo que dice la cabecera y lo que
// duran los trozos, así que cree que dura el doble. Devuelve los segundos, o 0 si el archivo no es de esos.
export async function pieceSeconds(file) {
  const tracks = new Map(); // número de pista → { scale, sound, each }
  let pos = 0;
  let last = null;
  for (let guard = 0; guard < 20000 && pos + 8 <= file.size; guard++) {
    const h = await bytes(file, pos, pos + 16);
    let size = u32(h, 0);
    const type = str(h, 4, 8);
    let hdr = 8;
    if (size === 1) { size = u32(h, 8) * 4294967296 + u32(h, 12); hdr = 16; }
    else if (size === 0) size = file.size - pos;
    if (size < hdr) break;
    if (type === 'moov') {
      if (size > 8 * 1048576 || !pieceTracks(await bytes(file, pos + hdr, pos + size), tracks)) return 0;
    } else if (type === 'sidx' && tracks.size) { // el índice de los trozos
      const d = await bytes(file, pos + hdr, pos + size);
      const scale = u32(d, 8);
      const p = d[0] ? 28 : 20;
      let sum = 0;
      for (let i = 0, n = u16(d, p + 2); i < n; i++) sum += u32(d, p + 8 + i * 12);
      if (scale && sum) return sum / scale;
    } else if (type === 'moof') last = [pos + hdr, pos + size];
    pos += size;
  }
  if (!last || !tracks.size) return 0;
  // Sin índice: cuándo empieza el último trozo y lo que dura.
  const d = await bytes(file, ...last);
  let best = 0;
  walk(d, 0, d.length, (t, s, e) => {
    if (t !== 'traf') return;
    let track = null;
    let each = 0;
    let end = 0;
    walk(d, s, e, (t2, s2) => {
      const flags = u24(d, s2 + 1);
      if (t2 === 'tfhd') {
        track = tracks.get(u32(d, s2 + 4));
        const p = s2 + 8 + (flags & 1 ? 8 : 0) + (flags & 2 ? 4 : 0);
        each = flags & 8 ? u32(d, p) : track?.each || 0;
      } else if (t2 === 'tfdt') end = d[s2] ? u32(d, s2 + 4) * 4294967296 + u32(d, s2 + 8) : u32(d, s2 + 4);
      else if (t2 === 'trun') {
        const n = u32(d, s2 + 4);
        const step = [0x100, 0x200, 0x400, 0x800].filter((f) => flags & f).length * 4;
        const p = s2 + 8 + (flags & 1 ? 4 : 0) + (flags & 4 ? 4 : 0);
        if (flags & 0x100) for (let i = 0; i < n; i++) end += u32(d, p + i * step); else end += n * each;
      }
    });
    if (track?.scale && (track.sound || !best)) best = end / track.scale;
  });
  return best;
}

// Apunta las pistas de la cabecera. Devuelve si el archivo va por trozos.
function pieceTracks(m, tracks) {
  let pieces = false;
  const each = new Map();
  walk(m, 0, m.length, (t, s, e) => {
    if (t === 'mvex') {
      pieces = true;
      walk(m, s, e, (t2, s2) => { if (t2 === 'trex') each.set(u32(m, s2 + 4), u32(m, s2 + 12)); });
    } else if (t === 'trak') {
      const k = { id: 0, scale: 0, sound: false, each: 0 };
      walk(m, s, e, (t2, s2, e2) => {
        if (t2 === 'tkhd') k.id = u32(m, s2 + (m[s2] ? 20 : 12));
        else if (t2 === 'mdia') walk(m, s2, e2, (t3, s3) => {
          if (t3 === 'mdhd') k.scale = u32(m, s3 + (m[s3] ? 20 : 12));
          else if (t3 === 'hdlr') k.sound = str(m, s3 + 8, s3 + 12) === 'soun';
        });
      });
      tracks.set(k.id, k);
    }
  });
  for (const [id, n] of each) if (tracks.has(id)) tracks.get(id).each = n;
  return pieces;
}

// ───────────────────────── ¿Es un vídeo? ─────────────────────────
// Los .mp4 y .webm pueden ser canciones o vídeos. Al importar carpetas enteras, los vídeos se saltan.

async function mp4HasVideo(file) {
  let pos = 0;
  for (let guard = 0; guard < 512 && pos + 8 <= file.size; guard++) {
    const h = await bytes(file, pos, pos + 16);
    let size = u32(h, 0);
    const type = str(h, 4, 8);
    let hdr = 8;
    if (size === 1) { size = u32(h, 8) * 4294967296 + u32(h, 12); hdr = 16; }
    else if (size === 0) size = file.size - pos;
    if (size < hdr) break;
    if (type === 'moov') {
      if (size > 8 * 1048576) return true; // un índice tan grande solo lo tiene un vídeo
      const m = await bytes(file, pos + hdr, pos + size);
      let video = false;
      walk(m, 0, m.length, (t, s, e) => {
        if (t !== 'trak') return;
        let handler = '';
        let samples = -1;
        walk(m, s, e, (t2, s2, e2) => {
          if (t2 !== 'mdia') return;
          walk(m, s2, e2, (t3, s3, e3) => {
            if (t3 === 'hdlr') handler = str(m, s3 + 8, s3 + 12);
            else if (t3 === 'minf') walk(m, s3, e3, (t4, s4, e4) => {
              if (t4 === 'stbl') walk(m, s4, e4, (t5, s5) => { if (t5 === 'stsz' || t5 === 'stz2') samples = u32(m, s5 + 8); });
            });
          });
        });
        // Una pista de imagen con un solo fotograma es la portada, no un vídeo.
        if (handler === 'vide' && samples !== 1) video = true;
      });
      return video;
    }
    pos += size;
  }
  return false;
}

function ebmlNum(b, p, isId) {
  const first = b[p];
  if (!first) return null;
  let len = 1;
  while (!(first & (0x80 >> (len - 1)))) len++;
  if (len > (isId ? 4 : 8) || p + len > b.length) return null;
  let v = isId ? first : first & (0xff >> len);
  for (let i = 1; i < len; i++) v = v * 256 + b[p + i];
  return { v, len, unknown: !isId && v === 2 ** (7 * len) - 1 };
}

async function mkvHasVideo(file) {
  const b = await bytes(file, 0, Math.min(file.size, 1048576));
  const each = (s, e, fn) => {
    let p = s;
    while (p < e) {
      const id = ebmlNum(b, p, true);
      if (!id) return;
      const size = ebmlNum(b, p + id.len, false);
      if (!size) return;
      const ds = p + id.len + size.len;
      const de = size.unknown ? e : Math.min(e, ds + size.v);
      if (fn(id.v, ds, de) === false || size.unknown) return;
      p = ds + size.v;
    }
  };
  let video = false;
  each(0, b.length, (id, s, e) => {
    if (id !== 0x18538067) return;                // Segment
    each(s, e, (id2, s2, e2) => {
      if (id2 === 0x1f43b675) return false;       // Cluster: empiezan los datos
      if (id2 !== 0x1654ae6b) return;             // Tracks
      each(s2, e2, (id3, s3, e3) => {
        if (id3 === 0xae) each(s3, e3, (id4, s4) => { if (id4 === 0x83 && b[s4] === 1) video = true; }); // TrackType 1 = vídeo
      });
      return false;
    });
    return false;
  });
  return video;
}

export async function isVideo(file) {
  try {
    const head = await bytes(file, 0, Math.min(file.size, 12));
    if (head.length >= 8 && str(head, 4, 8) === 'ftyp') return await mp4HasVideo(file);
    if (head.length >= 4 && u32(head, 0) === 0x1a45dfa3) return await mkvHasVideo(file);
  } catch (e) {
    console.warn('isVideo', file.name, e);
  }
  return false;
}

function parseMeta(m, s, e, out) {
  const off = /^(hdlr|ilst|keys|free)$/.test(str(m, s + 4, s + 8)) ? 0 : 4;
  walk(m, s + off, e, (t, s2, e2) => { if (t === 'ilst') parseIlst(m, s2, e2, out); });
}

function parseMoov(m, out) {
  walk(m, 0, m.length, (type, s, e) => {
    if (type === 'mvhd') {
      const v = m[s];
      const scale = v === 1 ? u32(m, s + 20) : u32(m, s + 12);
      const dur = v === 1 ? u32(m, s + 24) * 4294967296 + u32(m, s + 28) : u32(m, s + 16);
      if (scale) out.duration = dur / scale;
    } else if (type === 'udta') {
      walk(m, s, e, (t2, s2, e2) => { if (t2 === 'meta') parseMeta(m, s2, e2, out); });
    } else if (type === 'meta') {
      parseMeta(m, s, e, out);
    }
  });
}

const ILST = { '\xa9nam': 'title', '\xa9ART': 'artist', aART: 'albumArtist', '\xa9alb': 'album', '\xa9gen': 'genre', '\xa9day': 'year', '\xa9lyr': 'lyrics' };

function parseIlst(m, s, e, out) {
  walk(m, s, e, (type, is, ie) => {
    let name = '';
    walk(m, is, ie, (t, ds, de) => {
      if (t === 'name') name = UTF8.decode(m.subarray(ds + 4, de));
      if (t !== 'data') return;
      const kind = u24(m, ds + 1);
      const val = m.subarray(ds + 8, de);
      const key = ILST[type];
      if (key) {
        if (!out[key]) out[key] = UTF8.decode(val).trim();
      } else if (type === 'trkn' || type === 'disk') {
        const n = val.length >= 4 ? u16(val, 2) : 0;
        if (n) out[type === 'trkn' ? 'trackNo' : 'discNo'] = String(n);
      } else if (type === 'gnre') {
        const n = val.length >= 2 ? u16(val, 0) : 0;
        if (n && !out.genre) out.genre = GENRES[n - 1] || '';
      } else if (type === 'covr' && !out.picture && val.length > 64) {
        out.picture = { mime: sniffImage(val) || (kind === 14 ? 'image/png' : 'image/jpeg'), data: val };
      } else if (type === '----' && /lyrics/i.test(name) && !out.lyrics) {
        out.lyrics = UTF8.decode(val).trim();
      }
    });
  });
}

// ───────────────────────── FLAC, Vorbis comments ─────────────────────────

function b64(s) {
  const bin = atob(s.replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function parsePictureBlock(d) {
  let p = 0;
  const type = u32(d, p); p += 4;
  const ml = u32(d, p); p += 4;
  const mime = str(d, p, p + ml); p += ml;
  const dl = u32(d, p); p += 4 + dl;
  p += 16;
  const len = u32(d, p); p += 4;
  const data = d.subarray(p, p + len);
  return data.length > 64 ? { type, mime: sniffImage(data) || mime || 'image/jpeg', data } : null;
}

export function parseVorbisComments(d, p, out) {
  const vlen = u32le(d, p); p += 4 + vlen;
  const n = u32le(d, p); p += 4;
  const all = {};
  for (let i = 0; i < n && p + 4 <= d.length; i++) {
    const len = u32le(d, p); p += 4;
    const s = UTF8.decode(d.subarray(p, p + len)); p += len;
    const eq = s.indexOf('=');
    if (eq < 1) continue;
    (all[s.slice(0, eq).toUpperCase()] ||= []).push(s.slice(eq + 1));
  }
  const first = (...keys) => { for (const k of keys) if (all[k]?.length) return all[k][0].trim(); return ''; };
  const joined = (k) => (all[k] || []).map((v) => v.trim()).filter(Boolean).join(', ');
  const set = (key, value) => { if (value && !out[key]) out[key] = value; };
  set('title', first('TITLE'));
  set('artist', joined('ARTIST'));
  set('album', first('ALBUM'));
  set('albumArtist', first('ALBUMARTIST', 'ALBUM ARTIST', 'ALBUM_ARTIST'));
  set('genre', joined('GENRE'));
  set('year', first('DATE', 'YEAR', 'ORIGINALDATE'));
  set('trackNo', first('TRACKNUMBER'));
  set('discNo', first('DISCNUMBER'));
  set('lyrics', first('LYRICS', 'UNSYNCEDLYRICS', 'SYNCEDLYRICS'));
  if (!out.picture) {
    try {
      if (all.METADATA_BLOCK_PICTURE) {
        const pics = all.METADATA_BLOCK_PICTURE.map((v) => parsePictureBlock(b64(v))).filter(Boolean);
        out.picture = pics.find((x) => x.type === 3) || pics[0];
      } else if (all.COVERART) {
        const data = b64(all.COVERART[0]);
        out.picture = { mime: sniffImage(data) || 'image/jpeg', data };
      }
    } catch { /* carátula dañada */ }
  }
  return out;
}

async function readFLAC(file, start) {
  const out = {};
  let pos = start + 4;
  for (let n = 0; n < 128 && pos + 4 <= file.size; n++) {
    const h = await bytes(file, pos, pos + 4);
    const last = h[0] & 0x80;
    const type = h[0] & 0x7f;
    const len = u24(h, 1);
    if (type === 0 || type === 4 || (type === 6 && !out.picture && len < 24 * 1048576)) {
      const d = await bytes(file, pos + 4, pos + 4 + len);
      if (type === 0 && d.length >= 18) {
        const sr = (d[10] << 12) | (d[11] << 4) | (d[12] >> 4);
        const total = (d[13] & 0x0f) * 4294967296 + u32(d, 14);
        if (sr && total) out.duration = total / sr;
      } else if (type === 4) parseVorbisComments(d, 0, out);
      else if (type === 6) out.picture = parsePictureBlock(d) || undefined;
    }
    pos += 4 + len;
    if (last) break;
  }
  return out;
}

// ───────────────────────── OGG (Vorbis / Opus) ─────────────────────────

function concat(parts) {
  const n = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function oggPackets(b, want) {
  const list = [];
  let cur = [];
  let p = 0;
  let serial = null;
  while (p + 27 <= b.length && list.length < want) {
    if (str(b, p, p + 4) !== 'OggS') break;
    const ser = u32le(b, p + 14);
    const nseg = b[p + 26];
    const table = p + 27;
    let data = table + nseg;
    if (data > b.length) break;
    let pageLen = 0;
    for (let i = 0; i < nseg; i++) pageLen += b[table + i];
    if (data + pageLen > b.length) break;
    if (serial === null) serial = ser;
    if (ser === serial) {
      for (let i = 0; i < nseg && list.length < want; i++) {
        const l = b[table + i];
        cur.push(b.subarray(data, data + l));
        data += l;
        if (l < 255) { list.push(concat(cur)); cur = []; }
      }
    }
    p = table + nseg + pageLen;
  }
  return { list, done: list.length >= want };
}

async function readOgg(file) {
  const out = {};
  let limit = 262144;
  let packets;
  for (;;) {
    packets = oggPackets(await bytes(file, 0, limit), 2);
    if (packets.done || limit >= file.size || limit >= 32 * 1048576) break;
    limit *= 4;
  }
  const [p0, p1] = packets.list;
  let rate = 0;
  let preskip = 0;
  let codec = '';
  if (p0 && p0[0] === 1 && str(p0, 1, 7) === 'vorbis') { codec = 'vorbis'; rate = u32le(p0, 12); }
  else if (p0 && str(p0, 0, 8) === 'OpusHead') { codec = 'opus'; rate = 48000; preskip = p0[10] | (p0[11] << 8); }
  if (p1) {
    if (codec === 'vorbis' && p1[0] === 3 && str(p1, 1, 7) === 'vorbis') parseVorbisComments(p1, 7, out);
    else if (codec === 'opus' && str(p1, 0, 8) === 'OpusTags') parseVorbisComments(p1, 8, out);
  }
  if (rate) {
    const tail = await bytes(file, Math.max(0, file.size - 65536), file.size);
    for (let i = tail.length - 27; i >= 0; i--) {
      if (tail[i] === 0x4f && tail[i + 1] === 0x67 && str(tail, i, i + 4) === 'OggS') {
        const g = u32le(tail, i + 6) + u32le(tail, i + 10) * 4294967296;
        if (g > 0 && g < 2 ** 52) { out.duration = Math.max(0, g - preskip) / rate; break; }
      }
    }
  }
  return out;
}

// ───────────────────────── WAV ─────────────────────────

async function readWAV(file) {
  const out = {};
  let pos = 12;
  let byteRate = 0;
  const INFO = { INAM: 'title', IART: 'artist', IPRD: 'album', IGNR: 'genre', ICRD: 'year', ITRK: 'trackNo' };
  for (let guard = 0; guard < 256 && pos + 8 <= file.size; guard++) {
    const h = await bytes(file, pos, pos + 8);
    const id = str(h, 0, 4);
    const size = u32le(h, 4);
    if (id === 'fmt ') {
      const d = await bytes(file, pos + 8, pos + 8 + Math.min(size, 64));
      byteRate = u32le(d, 8);
    } else if (id === 'data') {
      if (byteRate) out.duration = Math.min(size, file.size - pos - 8) / byteRate;
    } else if (id === 'LIST' && size < 1048576) {
      const d = await bytes(file, pos + 8, pos + 8 + size);
      if (str(d, 0, 4) === 'INFO') {
        let q = 4;
        while (q + 8 <= d.length) {
          const k = str(d, q, q + 4);
          const n = u32le(d, q + 4);
          const v = UTF8.decode(d.subarray(q + 8, q + 8 + n)).replace(/\u0000+$/, '').trim();
          if (INFO[k] && v && !out[INFO[k]]) out[INFO[k]] = v;
          q += 8 + n + (n & 1);
        }
      }
    }
    pos += 8 + size + (size & 1);
  }
  return out;
}

// ───────────────────────── Entrada principal ─────────────────────────

function tidy(r) {
  const out = {};
  for (const k of ['title', 'artist', 'album', 'albumArtist', 'genre', 'lyrics']) {
    const v = typeof r[k] === 'string' ? r[k].replace(/\u0000/g, '').trim() : '';
    if (v) out[k] = v;
  }
  if (out.genre) out.genre = out.genre.split(/\s*[;,/]\s*/).map(mapGenre).filter(Boolean)[0] || '';
  const year = String(r.year || '').match(/\d{4}/);
  if (year) out.year = +year[0];
  const tn = parseInt(String(r.trackNo || ''), 10);
  if (tn > 0) out.trackNo = tn;
  const dn = parseInt(String(r.discNo || ''), 10);
  if (dn > 0) out.discNo = dn;
  let duration = Number(r.duration);
  if (!(duration > 0) && r.tlen) duration = Number(r.tlen) / 1000;
  if (duration > 0 && duration < 86400) out.duration = Math.round(duration * 100) / 100;
  if (r.secs != null) out.secs = Math.round(r.secs * 100) / 100;
  if (r.picture && r.picture.data && r.picture.data.length > 64 && r.picture.data.length < 24 * 1048576) out.picture = r.picture;
  return out;
}

export async function readTags(file) {
  const head = await bytes(file, 0, 16);
  let r = {};
  let mpeg = false;
  try {
    if (str(head, 0, 3) === 'ID3') {
      const ver = head[3];
      const flags = head[5];
      const size = syncsafe(head, 6);
      const end = 10 + size + (flags & 0x10 ? 10 : 0);
      if (ver >= 2 && ver <= 4) r = parseID3(await bytes(file, 10, 10 + size), ver, flags);
      const after = await bytes(file, end, end + 8);
      if (str(after, 0, 4) === 'fLaC') r = { ...r, ...(await readFLAC(file, end)) };
      else { mpeg = true; r.duration = await mp3Duration(file, end); }
    } else if (str(head, 4, 8) === 'ftyp') r = await readMP4(file);
    else if (str(head, 0, 4) === 'fLaC') r = await readFLAC(file, 0);
    else if (str(head, 0, 4) === 'OggS') r = await readOgg(file);
    else if (str(head, 0, 4) === 'RIFF' && str(head, 8, 12) === 'WAVE') r = await readWAV(file);
    else if (head[0] === 0xff && (head[1] & 0xe0) === 0xe0) { mpeg = true; r.duration = await mp3Duration(file, 0); }
    if (mpeg && (!r.title || !r.artist)) {
      const v1 = await readID3v1(file);
      for (const k of Object.keys(v1)) if (!r[k] && v1[k]) r[k] = v1[k];
    }
  } catch (e) {
    console.warn('No se pudieron leer las etiquetas de', file.name, e);
  }
  return tidy(r);
}

// "01 - Artista - Título (Official Video).mp3" → { artist, title }
export function fromFileName(name) {
  let base = String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  base = cleanTitle(base.replace(/^\d{1,3}\s*[-.)]\s+/, ''));
  const parts = base.split(/\s+[-–—]\s+/);
  if (parts.length >= 2 && parts[0] && parts[1]) return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
  return { title: base };
}

export function cleanTitle(s) {
  return String(s || '')
    .replace(/\s*[([](?:[^)\]]*\b(?:official|oficial|video|v[ií]deo|audio|lyrics?|letra|visuali[sz]er|videoclip|hd|hq|4k|explicit|clip)\b[^)\]]*)[)\]]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
