// level.js — Que todas las canciones suenen igual de fuerte y pasen de una a otra con suavidad.
//
// Cada disco se graba a su volumen, y en el iPhone una web no puede tocar el del reproductor. Pero los MP3 y los M4A llevan en cada trocito de
// sonido (unos 40 por segundo) un número que dice lo fuerte que suena: sumando o restando lo mismo en todos, la canción es la misma, más alta o
// más baja, sin volver a comprimirla. Se hace sobre una copia al ponerla; el archivo guardado no se toca. Cada paso son 1,5 dB.
//
// Lo fuerte que suena se mide como en la radio y en Spotify (ITU-R BS.1770): lo que oye una persona, sin contar los silencios.
//
// Con ese mismo número se baja la música poco a poco al final de la canción y se sube al principio de la siguiente (turn), y para no esperar en
// silencio se mira dónde empieza y dónde acaba de verdad cada una (edges).

const u24 = (b, o) => (b[o] << 16) | (b[o + 1] << 8) | b[o + 2];
const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const tag = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

export const STEP = 20 * Math.log10(2 ** 0.25); // los decibelios de cada paso

// ───────────────────────── MP3 ─────────────────────────

const KBPS = [[0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]];
const MP3_HZ = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

function mp3Head(b, i) {
  if (b[i] !== 0xff || (b[i + 1] & 0xe6) !== 0xe2) return null; // capa III
  const ver = (b[i + 1] >> 3) & 3;
  const rate = b[i + 2] >> 4;
  const hz = MP3_HZ[ver]?.[(b[i + 2] >> 2) & 3];
  if (!hz || !rate || rate === 15) return null;
  const mono = b[i + 3] >> 6 === 3;
  const one = ver === 3;
  return { hz, mono, one, size: Math.floor(((one ? 144000 : 72000) * KBPS[one ? 0 : 1][rate]) / hz) + ((b[i + 2] >> 1) & 1), crc: !(b[i + 1] & 1) };
}

function openMP3(b, from) {
  const at = [];
  let h0 = null;
  let bad = 0;
  let [least, most] = [Infinity, 0];
  for (let i = from; i + 4 < b.length;) {
    const h = mp3Head(b, i);
    // Se da por buena si detrás viene otra igual; así no se confunde con unos bytes cualesquiera.
    if (h && (!h0 || (h.hz === h0.hz && h.one === h0.one)) && (h0 || i + h.size + 4 >= b.length || mp3Head(b, i + h.size)?.hz === h.hz)) {
      if (i + h.size > b.length) break; // la última, cortada
      if (!h0) {
        h0 = h;
        const x = i + 4 + (h.one ? (h.mono ? 17 : 32) : (h.mono ? 9 : 17));
        if (/^(Xing|Info)$/.test(tag(b, x)) || tag(b, i + 36) === 'VBRI') { i += h.size; continue; } // la primera solo lleva la ficha
      }
      at.push(i, h.size);
      least = Math.min(least, h.size);
      most = Math.max(most, h.size);
      i += h.size;
      continue;
    }
    if (h0 && /^(TAG|APE|LYR|ID3)/.test(tag(b, i))) break;
    if (++bad > 200000) return null;
    i++;
  }
  // seek: si se puede empezar por la mitad y caer justo donde se pide. En los que cambian de calidad a cada momento, el reproductor lo calcula a ojo.
  return h0 && at.length > 40 ? { kind: 'mp3', at, hz: h0.hz, spf: h0.one ? 1152 : 576, bad, seek: most - least < 2 } : null;
}

// Dónde está el volumen de cada trozo: siempre en el mismo sitio de la cabecera, dos veces por trama y por canal.
function gainsMP3(b, { at }) {
  const out = [];
  const of = []; // de qué trama es cada uno
  for (let n = 0; n < at.length; n += 2) {
    const h = mp3Head(b, at[n]);
    const chans = h.mono ? 1 : 2;
    const each = h.one ? 59 : 63;
    const first = (at[n] + 4 + (h.crc ? 2 : 0)) * 8 + (h.one ? (h.mono ? 18 : 20) : (h.mono ? 9 : 10));
    for (let k = 0; k < chans * (h.one ? 2 : 1); k++) { out.push(first + k * each + 21); of.push(n / 2); }
  }
  return { at: out, of };
}
// Las tramas con suma de comprobación llevan también la del volumen: se vuelve a calcular.
function fixCRC(b, { at }) {
  for (let n = 0; n < at.length; n += 2) {
    const i = at[n];
    const h = mp3Head(b, i);
    if (!h.crc) continue;
    let c = 0xffff;
    const eat = (x) => { for (let k = 7; k >= 0; k--) { const top = (c >> 15) ^ ((x >> k) & 1); c = (c << 1) & 0xffff; if (top) c ^= 0x8005; } };
    eat(b[i + 2]);
    eat(b[i + 3]);
    for (let k = 0, m = h.one ? (h.mono ? 17 : 32) : (h.mono ? 9 : 17); k < m; k++) eat(b[i + 6 + k]);
    b[i + 4] = c >> 8;
    b[i + 5] = c & 255;
  }
}

// ───────────────────────── AAC: dónde están las tramas ─────────────────────────

export const AAC_HZ = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];

function openADTS(b, from) {
  const at = [];
  let head = null;
  for (let i = from; i + 7 <= b.length;) {
    if (b[i] !== 0xff || (b[i + 1] & 0xf6) !== 0xf0) { if (head) break; return null; }
    const size = ((b[i + 3] & 3) << 11) | (b[i + 4] << 3) | (b[i + 5] >> 5);
    const rate = (b[i + 2] >> 2) & 15;
    if (!(b[i + 1] & 1) || (b[i + 6] & 3) || size < 8 || rate > 11 || b[i + 2] >> 6 !== 1) return null; // solo LC, sin suma de comprobación y con una trama en cada una
    if (i + size > b.length) break;
    head ||= { rate, chans: ((b[i + 2] & 1) << 2) | (b[i + 3] >> 6) };
    at.push(i + 7, size - 7);
    i += size;
  }
  return head && at.length > 40 ? { kind: 'aac', at, ...head, hz: AAC_HZ[head.rate], spf: 1024, seek: false } : null;
}

function boxes(b, from, to, cb) {
  for (let p = from; p + 8 <= to;) {
    let size = u32(b, p);
    let head = 8;
    if (size === 1) { size = u32(b, p + 8) * 4294967296 + u32(b, p + 12); head = 16; } else if (!size) size = to - p;
    if (size < head || p + size > to) { if (p + size > to && to === b.length) cb(tag(b, p + 4), p + head, to, p); return; }
    cb(tag(b, p + 4), p + head, p + size, p);
    p += size;
  }
}

// La ficha del sonido: { rate, chans }, o null si no es AAC-LC normal y corriente.
function readASC(b, from, to) {
  let p = from * 8;
  const bits = (n) => { let v = 0; while (n--) { v = (v << 1) | ((b[p >> 3] >> (7 - (p & 7))) & 1); p++; } return v; };
  if (to - from < 2) return null;
  const kind = bits(5);
  const rate = bits(4);
  const chans = bits(4);
  if (kind !== 2 || rate > 11 || !chans || bits(1)) return null; // los que llevan los agudos aparte (HE-AAC) no se pueden cambiar así
  return { rate, chans };
}
function findASC(b, from, to) {
  for (let i = from; i + 4 < to; i++) {
    if (tag(b, i) !== 'esds') continue;
    let p = i + 8;
    const len = () => { let n = 0; for (let k = 0; k < 4; k++) { const x = b[p++]; n = (n << 7) | (x & 127); if (!(x & 128)) break; } return n; };
    if (b[p++] !== 3) return null;
    len();
    const flags = b[p + 2];
    p += 3 + (flags & 128 ? 2 : 0) + (flags & 64 ? 1 + b[p + 3] : 0) + (flags & 32 ? 2 : 0);
    if (b[p++] !== 4) return null;
    len();
    if (b[p] !== 0x40 && b[p] !== 0x67) return null;
    p += 13;
    if (b[p++] !== 5) return null;
    const n = len();
    return readASC(b, p, p + n);
  }
  return null;
}

function openMP4(b) {
  const at = [];
  let info = null;
  let id = 0;
  let each = 0;       // lo que ocupa cada trama si no se dice otra cosa (va por trozos)
  let whole = true;   // no hay nada raro
  const kid = (from, to, name) => { let r = null; boxes(b, from, to, (t, s, e) => { if (t === name) r ||= [s, e]; }); return r; };
  boxes(b, 0, b.length, (type, from, to, top) => {
    if (type === 'moov') {
      boxes(b, from, to, (t, s, e) => {
        if (t === 'mvex') boxes(b, s, e, (t2, s2) => { if (t2 === 'trex' && (!id || u32(b, s2 + 4) === id)) each = u32(b, s2 + 16); });
        if (t !== 'trak' || info) return;
        const mdia = kid(s, e, 'mdia');
        const hdlr = mdia && kid(...mdia, 'hdlr');
        if (!hdlr || tag(b, hdlr[0] + 8) !== 'soun') return;
        const minf = kid(...mdia, 'minf');
        const stbl = minf && kid(...minf, 'stbl');
        const stsd = stbl && kid(...stbl, 'stsd');
        if (!stsd || tag(b, stsd[0] + 12) !== 'mp4a') { whole = false; return; }
        info = findASC(b, stsd[0] + 16, stsd[1]);
        if (!info) { whole = false; return; }
        const tkhd = kid(s, e, 'tkhd');
        id = u32(b, tkhd[0] + (b[tkhd[0]] ? 20 : 12));
        // De una pieza: cuánto ocupa cada trama, cuántas hay en cada bloque y dónde empieza cada bloque.
        const [stsz, stsc, stco, co64] = ['stsz', 'stsc', 'stco', 'co64'].map((n) => kid(...stbl, n));
        if (!stsz || !stsc || !(stco || co64)) return;
        const same = u32(b, stsz[0] + 4);
        const count = u32(b, stsz[0] + 8);
        const places = u32(b, (stco || co64)[0] + 4);
        const runs = u32(b, stsc[0] + 4);
        for (let c = 0, r = 0, n = 0; c < places && n < count; c++) {
          while (r + 1 < runs && u32(b, stsc[0] + 8 + (r + 1) * 12) <= c + 1) r++;
          let p = stco ? u32(b, stco[0] + 8 + c * 4) : u32(b, co64[0] + 8 + c * 8) * 4294967296 + u32(b, co64[0] + 12 + c * 8);
          for (let k = u32(b, stsc[0] + 12 + r * 12); k > 0 && n < count; k--, n++) { const size = same || u32(b, stsz[0] + 12 + n * 4); at.push(p, size); p += size; }
        }
      });
      if (id && !each) boxes(b, from, to, (t, s, e) => { if (t === 'mvex') boxes(b, s, e, (t2, s2) => { if (t2 === 'trex' && u32(b, s2 + 4) === id) each = u32(b, s2 + 16); }); });
    } else if (type === 'moof' && info) {
      let next = top; // sin otra indicación, los datos se cuentan desde el principio del trozo
      boxes(b, from, to, (t, s, e) => {
        if (t !== 'traf') return;
        let mine = false;
        let size0 = each;
        let base = next;
        let p = next;
        boxes(b, s, e, (t2, s2) => {
          const flags = u24(b, s2 + 1);
          if (t2 === 'tfhd') {
            mine = u32(b, s2 + 4) === id;
            let q = s2 + 8;
            if (flags & 1) { base = u32(b, q) * 4294967296 + u32(b, q + 4); q += 8; } else if (flags & 0x20000) base = top;
            if (flags & 2) q += 4;
            if (flags & 8) q += 4;
            if (flags & 0x10) size0 = u32(b, q);
            p = base;
          } else if (t2 === 'trun') {
            const n = u32(b, s2 + 4);
            let q = s2 + 8;
            if (flags & 1) { p = base + (u32(b, q) | 0); q += 4; }
            if (flags & 4) q += 4;
            const lead = flags & 0x100 ? 4 : 0;
            const step = [0x100, 0x200, 0x400, 0x800].filter((f) => flags & f).length * 4;
            for (let k = 0; k < n; k++) { const size = flags & 0x200 ? u32(b, q + k * step + lead) : size0; if (mine) at.push(p, size); p += size; }
          }
        });
        next = p;
      });
    }
  });
  if (!info || !whole || at.length < 40) return null;
  for (let n = 0; n < at.length; n += 2) if (at[n] + at[n + 1] > b.length) { at.length = n; break; } // descarga cortada: hasta donde llegue
  return at.length < 40 ? null : { kind: 'aac', at, ...info, hz: AAC_HZ[info.rate], spf: 1024, seek: true };
}

// ───────────────────────── AAC: dentro de una trama ─────────────────────────
// El volumen del primer canal está casi al principio, pero el del segundo va detrás de todo lo del primero, y lo único que dice dónde acaba es
// leerlo entero. No hace falta descifrarlo: solo saltar cada código, y para eso basta con saber cuánto ocupa.

// Los códigos de la norma (ISO 14496-3), ordenados: cuántos hay de cada largo y, en los que llevan detrás el signo de cada valor, cuántos valores
// no son cero en cada uno. En la última se suma tres por cada valor que lleva una cola aparte.
export const BOOKS = [
  ['1:1 5:8 7:24 9:24 10:8 11:16'],
  ['3:1 4:1 5:7 6:24 7:15 8:19 9:14'],
  ['1:1 4:4 5:2 6:6 7:3 8:5 9:15 10:15 11:8 12:9 13:3 14:3 15:5 16:2', '011112222232343311223232331221224334323244332333223243344233333344442233434443233'],
  ['4:10 5:6 7:9 8:21 9:8 10:14 11:11 12:2', '433331202222121144443333333333332222222222221111444444333333333433344422222243333'],
  ['1:1 4:4 5:4 7:4 8:12 9:12 10:12 11:18 12:10 13:4'],
  ['4:9 6:16 7:13 8:8 9:23 10:8 11:4'],
  ['1:1 3:2 4:1 6:4 7:5 8:10 9:14 10:15 11:8 12:4', '0112221122211222222221122212122222222211222222222222112222222222'],
  ['3:1 4:5 5:7 6:10 7:14 8:15 9:8 10:4', '2212120112222222221122222222221212222222121222222222221212222112'],
  ['1:1 3:2 4:1 6:4 7:3 8:8 9:11 10:20 11:31 12:38 13:32 14:14 15:4', '0112221122211222222221122222221212222222212222222212221222212222112222222222222122212222222222222222222212212222222122222222222222212212222122222222222222222222222222222'],
  ['4:3 5:8 6:14 7:17 8:25 9:31 10:41 11:22 12:8', '2222112222211222202211222222222222121222222222222121222222222222222222122222122222222222222222121222222212222221222222222222222221212122222222222222212122212221222222122'],
  ['4:2 5:6 6:7 7:16 8:59 9:55 10:95 11:43 12:6', '0281122222212122222221122222222222222255555251215255552222255225552252555252255222155222212552252522222225221222222122222222222222122222222222422222242122222222222222222222222222222212222222222222222221222222222222222222222222222112222222222222222222222222212212122212222211222212212112112'],
];
// Lo que cambia el volumen de una franja a otra: los códigos y lo que dice cada uno.
export const DELTAS = ['1:1 3:1 4:3 5:2 6:4 7:3 8:5 9:4 10:6 11:6 12:6 13:5 14:8 15:4 16:7 17:3 18:7 19:46', [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, 6, -6, 7, -7, 8, -8, 9, -9, 10, -10, -11, 11, 12, -12, 13, -13, 14, -14, 16, 15, 17, 18, -15, -17, -16, 19, -18, -19, 20, -20, 21,
  -21, 22, -22, 23, -23, -25, 25, -27, -24, -26, 24, -28, 27, 29, -30, -29, 26, -31, -34, -33, -32, -36, 28, -35, -38, -37, 30, -39, -41, -57, -59, -58, -60, 38, 39, 40, 41, 42, 57, 37, 31, 32, 33, 34, 35, 36, 44, 51, 52, 53, 54, 55, 56, 50, 45,
  46, 47, 48, 49, 58, -54, -52, -51, -50, -55, 43, 60, 59, -56, -53, -45, -44, -42, -40, -43, -49, -48, -46, -47]];
// Lo que mide cada franja de sonido (y cuántas seguidas miden lo mismo), según las muestras por segundo: en las tramas normales y en las cortas.
const BANDS = {
  96: ['4x14 8x5 12x5 16x2 24 28 36 44 64x11', '4x6 8x3 16 28 36'],
  64: ['4x14 8x4 12x3 16x3 20 24x2 28 36 40x18', '4x6 8x3 16 28 36'],
  48: ['4x10 8x7 12x4 16x2 20x2 24x2 28x2 32x19 96', '4x5 8x3 12x3 16x3'],
  32: ['4x10 8x7 12x4 16x2 20x2 24x2 28x2 32x22', '4x5 8x3 12x3 16x3'],
  24: ['4x11 8x10 12x4 16x3 20x2 24x2 28x2 32 36x2 40 44 48 52x2 64x5', '4x7 8x3 12x2 16x2 20'],
  16: ['8x11 12x9 16x4 20x3 24x2 28x2 32 36 40x2 44 48 52 56 60 64x3', '4x8 8x2 12x2 16 20x2'],
  8: ['12x13 16x7 20x4 24x3 28x2 32 36x2 40 44 48 52 56 60 64 80', '4x7 8x4 12 16 20x2'],
};
const BAND_OF = [96, 96, 64, 48, 48, 32, 24, 24, 16, 16, 16, 8];

export const spell = (s) => s.split(' ').flatMap((x) => { const [len, n] = x.split(':').map(Number); return Array(n).fill(len); });
const edgesOf = (s) => { const out = [0]; for (const x of s.split(' ')) { const [w, n = 1] = x.split('x').map(Number); for (let i = 0; i < n; i++) out.push(out[out.length - 1] + w); } return out; };
export const bandsFor = (rate) => edgesOf(BANDS[BAND_OF[rate]][0]); // dónde empieza cada franja de una trama normal

let kit = null;
function tools() {
  if (kit) return kit;
  // Se entra con los bits que vienen y sale cuánto hay que saltar (t): el código con sus signos y, por encima de 255, cuántas colas lleva. Y para ir más
  // deprisa, lo mismo de varios de una vez (many): los que caben enteros en doce bits, cuánto ocupan todos y, por encima de 255, cuántos son.
  const books = BOOKS.map(([lens, more = ''], b) => {
    const all = spell(lens);
    const max = all[all.length - 1];
    const t = new Uint16Array(1 << max);
    let at = 0;
    all.forEach((len, i) => {
      const k = Number(more[i] || 0);
      const tails = b === 10 ? Math.floor(k / 3) : 0;
      const next = at + (1 << (max - len));
      t.fill((len + k - tails * 3) | (tails << 8), at, next);
      at = next;
    });
    const many = new Uint16Array(4096);
    for (let w = 0; w < 4096; w++) {
      let used = 0;
      let n = 0;
      while (used < 12) { const v = t[(w << (20 + used)) >>> (32 - max)]; if (used + v > 12) break; used += v; n++; }
      many[w] = (n << 8) | used;
    }
    return { t, many, down: 32 - max };
  });
  // Los cambios de volumen: los de hasta diez bits, de una vez; los demás son raros y se buscan por su largo.
  const all = spell(DELTAS[0]);
  const near = new Int16Array(1024);
  const far = []; // [largo, primer código, cuántos, lo que dice el primero]
  let code = 0;
  all.forEach((len, i) => {
    if (i) code = (code + 1) << (len - all[i - 1]);
    if (len <= 10) near.fill(((DELTAS[1][i] + 60) << 5) | len, code << (10 - len), (code + 1) << (10 - len));
    else if (far[far.length - 1]?.[0] === len) far[far.length - 1][2]++;
    else far.push([len, code, 1, i]);
  });
  const bands = Object.fromEntries(Object.entries(BANDS).map(([hz, l]) => [hz, l.map(edgesOf)]));
  return (kit = { books, near, far, bands });
}

// Apunta dónde está el volumen de cada canal de cada trama (at) y hasta dónde se puede mover sin salirse de lo que admite la norma (low, high).
// Cada trama se lee entera y tiene que acabar justo donde acaba: si una sola no cuadra, devuelve null y no se toca nada.
// want: qué tramas hacen falta, si no son todas.
function gainsAAC(b, { at, rate }, want = null) {
  const { books, near, far, bands: { [BAND_OF[rate]]: [LONG, SHORT] } } = tools();
  const places = [];
  const of = []; // de qué trama es cada uno
  const low = [];
  const high = [];
  let p = 0;   // por qué bit va
  let end = 0; // y dónde acaba la trama
  const view = new DataView(b.buffer, b.byteOffset, b.length);
  const safe = b.length - 4;
  const word = (i) => (i <= safe ? view.getInt32(i) : (b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);
  const look = () => word(p >> 3) << (p & 7); // los 25 siguientes, por lo menos
  const bits = (n) => { const v = look() >>> (32 - n); p += n; return v; };
  let short = false;             // la trama va partida en ocho
  let bands = 0;                 // cuántas franjas suenan
  let groups = 1;                // de cuántas en cuántas van las partes
  const group = new Uint8Array(8);
  const cbs = new Uint8Array(512); // qué tabla usa cada franja
  const window = () => {
    p++;
    short = bits(2) === 2;
    p++;
    groups = 1;
    group[0] = 1;
    if (!short) { bands = bits(6); return bands < LONG.length && !bits(1); }
    bands = bits(4);
    const join = bits(7);
    for (let k = 6; k >= 0; k--) if ((join >> k) & 1) group[groups - 1]++; else group[groups++] = 1;
    return bands < SHORT.length;
  };
  // Cuánto cambia el volumen de una franja a la siguiente.
  const delta = () => {
    const v = look();
    const x = near[v >>> 22];
    if (x) { p += x & 31; return (x >> 5) - 60; }
    for (const [len, first, n, i] of far) { const k = (v >>> (32 - len)) - first; if (k < n) { p += len; return DELTAS[1][i + k]; } }
    return 0;
  };
  const channel = (common) => {
    const place = p;
    const gain = bits(8);
    if (!common && !window()) return false;
    const E = short ? SHORT : LONG;
    const [size, more] = short ? [3, 7] : [5, 31];
    for (let g = 0; g < groups; g++) {
      for (let k = g * 64, stop = k + bands; k < stop;) {
        const cb = bits(4);
        let n = 0;
        let x = more;
        while (x === more) { x = bits(size); n += x; }
        if (!n || k + n > stop || cb === 12 || p > end) return false;
        for (n += k; k < n; k++) cbs[k] = cb;
      }
    }
    // El volumen de cada franja se cuenta desde el general. 0: no suena. 13: ruido. 14 y 15: sale del otro canal.
    let now = gain;
    let lo = gain;
    let hi = gain;
    let noise = false;
    for (let g = 0; g < groups; g++) {
      for (let k = g * 64, stop = k + bands; k < stop; k++) {
        const cb = cbs[k];
        if (!cb) continue;
        if (cb === 13 && !noise) { noise = true; p += 9; continue; }
        const d = delta();
        if (cb > 11) continue;
        now += d;
        if (now < lo) lo = now; else if (now > hi) hi = now;
      }
    }
    if (bits(1)) { if (short) return false; const n = bits(2) + 1; p += 6 + n * 9; }
    if (bits(1)) {
      for (let w = short ? 8 : 1; w > 0; w--) {
        const n = bits(short ? 1 : 2);
        const res = n ? bits(1) + 3 : 0;
        for (let f = 0; f < n; f++) {
          p += short ? 4 : 6;
          const order = bits(short ? 3 : 5);
          if (order) { p++; const less = bits(1); p += order * (res - less); }
        }
      }
    }
    if (bits(1) || p > end) return false;
    for (let g = 0; g < groups; g++) {
      for (let k = 0; k < bands;) {
        const cb = cbs[g * 64 + k];
        const from = E[k];
        while (k < bands && cbs[g * 64 + k] === cb) k++;
        if (!cb || cb > 11) continue;
        const { t, many, down } = books[cb - 1];
        let q = p; // en una variable de aquí dentro va el doble de rápido
        for (let left = ((E[k] - from) * group[g]) >> (cb < 5 ? 2 : 1); left > 0;) {
          const v = word(q >> 3) << (q & 7);
          const m = many[v >>> 20];
          if (m > 255 && m >> 8 <= left) { q += m & 255; left -= m >> 8; continue; }
          const one = t[v >>> down];
          q += one & 255;
          left--;
          for (let tail = one >> 8; tail > 0; tail--) { let ones = 0; while ((b[q >> 3] >> (7 - (q & 7))) & 1) { q++; if (++ones > 20) return false; } q += ones + 5; }
        }
        p = q;
        if (p > end) return false;
      }
    }
    places.push(place);
    low.push(lo);
    high.push(255 - hi);
    return true;
  };
  for (let n = 0; n < at.length; n += 2) {
    if (want && !want(n / 2)) continue;
    p = at[n] * 8;
    end = p + at[n + 1] * 8;
    let done = false;
    while (!done && p + 3 <= end) {
      const id = bits(3);
      if (id === 7) done = true;
      else if (id === 0 || id === 3) { p += 4; if (!channel(false)) return null; } else if (id === 1) {
        p += 4;
        const common = bits(1);
        if (common) {
          if (!window()) return null;
          const ms = bits(2);
          if (ms === 3) return null;
          if (ms === 1) p += groups * bands;
        }
        if (!channel(common) || !channel(common)) return null;
      } else if (id === 4) {
        p += 4;
        const align = bits(1);
        let size = bits(8);
        if (size === 255) size += bits(8);
        if (align) p = (p + 7) & ~7;
        p += size * 8;
      } else if (id === 6) {
        let size = bits(4);
        if (size === 15) size += bits(8) - 1;
        const kind = size ? bits(4) : 0;
        if (kind === 13 || kind === 14) return null; // lleva los agudos aparte (HE-AAC)
        if (size) p += size * 8 - 4;
      } else return null; // canales acoplados o una ficha en medio: no es de una canción normal
    }
    if (!done || p > end) return null;
    p = (p + 7) & ~7;
    for (; p < end; p += 8) if (b[p >> 3]) return null; // solo puede quedar relleno
    while (of.length < places.length) of.push(n / 2);
  }
  return { at: places, of, low, high };
}

// ───────────────────────── Lo que usa la app ─────────────────────────

// Mira de qué tipo es el archivo y dónde está cada trama. null si no es un MP3 ni un AAC normal.
export function open(b) {
  let from = 0;
  while (b[from] === 0x49 && b[from + 1] === 0x44 && b[from + 2] === 0x33) from += 10 + ((b[from + 6] & 127) << 21 | (b[from + 7] & 127) << 14 | (b[from + 8] & 127) << 7 | (b[from + 9] & 127)) + (b[from + 5] & 16 ? 10 : 0);
  if (tag(b, 4) === 'ftyp') return openMP4(b);
  if (/^(OggS|fLaC|RIFF|FORM)$/.test(tag(b, from))) return null;
  return openADTS(b, from) || openMP3(b, from);
}

// Cuántos pasos menos en cada momento para que la música suba poco a poco (up: de qué segundo a cuál) o baje (down). La curva es una S: empieza y
// acaba sin que se note.
const HUSH = -40; // sesenta decibelios menos: ya no se oye
function slope(up, down) {
  const s = (t, [a, z]) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, (t - a) / (z - a))));
  return (t) => {
    const k = (up ? s(t, up) : 1) * (down ? 1 - s(t, down) : 1);
    return k > 0.001 ? Math.max(HUSH, Math.round((20 * Math.log10(k)) / STEP)) : HUSH;
  };
}

// Sube o baja el volumen de toda la canción, ahí mismo, y le pone la entrada (up) y la salida (down). Devuelve si se ha podido; si no, no ha
// cambiado nada.
export function turn(b, all, { up = null, down = null } = {}, x = open(b)) {
  if (!x || !(all || up || down)) return false;
  const less = slope(up, down);
  const each = Array.from({ length: x.at.length / 2 }, (_, k) => all + (up || down ? less(((k + 0.5) * x.spf) / x.hz) : 0));
  const g = x.kind === 'aac' ? gainsAAC(b, x, all ? null : (k) => each[k]) : gainsMP3(b, x);
  if (!g) return false;
  for (let n = 0; n < g.at.length; n++) {
    const steps = each[g.of[n]];
    if (!steps) continue;
    const p = g.at[n];
    const i = p >> 3;
    const r = 8 - (p & 7);
    const now = (((b[i] << 8) | b[i + 1]) >> r) & 255;
    if (!now) continue; // silencio
    const by = steps < 0 ? Math.max(steps, -(g.low ? g.low[n] : now)) : Math.min(steps, g.high ? g.high[n] : 255 - now);
    const v = (((b[i] << 8) | b[i + 1]) & ~(255 << r)) | (Math.max(0, Math.min(255, now + by)) << r);
    b[i] = v >> 8;
    b[i + 1] = v & 255;
  }
  if (x.kind === 'mp3') fixCRC(b, x);
  return true;
}

// Un M4A con solo estas tramas (sizes: lo que ocupa cada una). Es lo mínimo que hace falta para que cualquier móvil lo sepa abrir.
function m4a({ hz, rate, chans }, sizes, data) {
  const n4 = (...v) => v.flatMap((n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
  const box = (name, ...parts) => { const l = parts.flat(); return [...n4(l.length + 8), ...[...name].map((c) => c.charCodeAt(0)), ...l]; };
  const long = sizes.length * 1024;
  const grid = n4(65536, 0, 0, 0, 65536, 0, 0, 0, 0x40000000);
  const head = (at) => [
    ...box('ftyp', [77, 52, 65, 32], n4(0), [77, 52, 65, 32, 109, 112, 52, 50, 105, 115, 111, 109]),
    ...box('moov',
      box('mvhd', n4(0, 0, 0, hz, long, 65536, 0x01000000, 0, 0), grid, n4(0, 0, 0, 0, 0, 0, 2)),
      box('trak',
        box('tkhd', n4(7, 0, 0, 1, 0, long, 0, 0, 0, 0x01000000), grid, n4(0, 0)),
        box('mdia',
          box('mdhd', n4(0, 0, 0, hz, long, 0x55c40000)),
          box('hdlr', n4(0, 0), [115, 111, 117, 110], n4(0, 0, 0), [0]),
          box('minf',
            box('smhd', n4(0, 0)),
            box('dinf', box('dref', n4(0, 1), box('url ', n4(1)))),
            box('stbl',
              box('stsd', n4(0, 1), box('mp4a', n4(0, 1, 0, 0, (chans << 16) | 16, 0, hz < 65536 ? hz * 65536 : 0),
                box('esds', n4(0), [3, 25, 0, 0, 0, 4, 17, 0x40, 0x15, 0, 24, 0], n4(128000, 128000), [5, 2, (2 << 3) | (rate >> 1), ((rate & 1) << 7) | (chans << 3), 6, 1, 2]))),
              box('stts', n4(0, 1, sizes.length, 1024)),
              box('stsc', n4(0, 1, 1, sizes.length, 1)),
              box('stsz', n4(0, 0, sizes.length, ...sizes)),
              box('stco', n4(0, 1, at))))))),
    ...n4(data.length + 8), 109, 100, 97, 116,
  ];
  const h = head(head(0).length);
  const out = new Uint8Array(h.length + data.length);
  out.set(h);
  out.set(data, h.length);
  return out;
}

// Unas tramas sueltas, pegadas en un archivo pequeño.
export function glue(b, x, list) {
  const sizes = list.map((k) => x.at[k * 2 + 1]);
  const data = new Uint8Array(sizes.reduce((a, v) => a + v, 0));
  let p = 0;
  for (const k of list) { const at = x.at[k * 2]; const size = x.at[k * 2 + 1]; data.set(b.subarray(at, at + size), p); p += size; }
  return { data: (x.kind === 'aac' ? m4a(x, sizes, data) : data).buffer, hz: x.hz, secs: (list.length * x.spf) / x.hz };
}
export const leadOf = (x) => (x.kind === 'mp3' ? 8 : 2); // las primeras tramas de un trozo no valen: les falta lo que iba antes

// Unos trozos repartidos por la canción: para saber lo fuerte que suena no hace falta descifrarla entera.
// Devuelve { data, hz, secs, parts, lead } o null si es corta: entonces, mejor entera.
// parts: cuántos trozos iguales lleva. secs: lo que dura todo. lead: lo que no vale al principio de cada uno, porque le falta lo que iba antes.
export function sampler(b, x = open(b), { parts = 14, each = 2.6 } = {}) {
  if (!x) return null;
  const count = x.at.length / 2;
  const lead = leadOf(x);
  const n = Math.round((each * x.hz) / x.spf) + lead;
  if (count < n * parts * 1.3) return null;
  const list = Array.from({ length: parts }, (_, k) => Math.floor((count - n) * (0.02 + (0.95 * k) / (parts - 1)))).flatMap((f) => Array.from({ length: n }, (_, i) => f + i));
  return { ...glue(b, x, list), parts, lead: (lead * x.spf) / x.hz };
}

// El principio y el final, pegados, para ver dónde empieza y dónde acaba de verdad la música (edges).
// cut: dónde se juntan. from: qué segundo de la canción es ese. long: lo que dura entera.
export function tips(b, x = open(b), { head = 12, tail = 24 } = {}) {
  if (!x) return null;
  const count = x.at.length / 2;
  const lead = leadOf(x);
  const per = x.hz / x.spf;
  const n1 = Math.round(head * per);
  const n2 = Math.round(tail * per) + lead;
  if (count < (n1 + n2) * 1.2) return null;
  const list = Array.from({ length: n1 + n2 }, (_, i) => (i < n1 ? i : count - n1 - n2 + i));
  return { ...glue(b, x, list), cut: n1 / per, from: (count - n2) / per, lead: lead / per, long: count / per };
}

// Lo fuerte que suena un sonido ya descifrado. chans: sus canales. Si son trozos pegados, lo que dice sampler: no se mide donde se juntan.
// Devuelve { l: sonoridad (LUFS), p: el pico (dB) }, o null si es silencio.
export function loudness(chans, hz, { parts = 1, secs = 0, lead = 0 } = {}) {
  // Lo que oímos: los graves más hondos cuentan poco y los agudos, algo más.
  const w1 = Math.tan((Math.PI * 1681.974450955533) / hz);
  const vh = 10 ** (3.999843853973347 / 20);
  const vb = vh ** 0.4996667741545416;
  const q1 = w1 / 0.7071752369554196;
  const n1 = 1 + q1 + w1 * w1;
  const [b0, b1, b2, a1, a2] = [(vh + vb * q1 + w1 * w1) / n1, (2 * (w1 * w1 - vh)) / n1, (vh - vb * q1 + w1 * w1) / n1, (2 * (w1 * w1 - 1)) / n1, (1 - q1 + w1 * w1) / n1];
  const w2 = Math.tan((Math.PI * 38.13547087602444) / hz);
  const q2 = w2 / 0.5003270373238773;
  const n2 = 1 + q2 + w2 * w2;
  const [c1, c2] = [(2 * (w2 * w2 - 1)) / n2, (1 - q2 + w2 * w2) / n2];
  const len = chans[0].length;
  const hop = Math.round(hz / 10);
  const cells = new Float64Array(Math.floor(len / hop)); // energía de cada décima de segundo
  // Donde se juntan dos trozos hay un chasquido que no es de la canción, y cada navegador empieza unas milésimas antes o después.
  const part = (secs * hz) / parts;
  const inside = (at, long) => parts < 2 || (at % part > (lead + 0.1) * hz && (at % part) + long < part - 0.1 * hz);
  let peak = 0;
  for (const x of chans) {
    let [x1, x2, y1, y2, z1, z2] = [0, 0, 0, 0, 0, 0];
    for (let c = 0, i = 0; c < cells.length; c++) {
      let sum = 0;
      const ok = inside(c * hop, hop);
      for (let k = 0; k < hop; k++, i++) {
        const v = x[i];
        if (ok) { const a = v < 0 ? -v : v; if (a > peak) peak = a; }
        const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        const z = y - 2 * y1 + y2 - c1 * z1 - c2 * z2;
        x2 = x1; x1 = v; y2 = y1; y1 = y; z2 = z1; z1 = z;
        sum += z * z;
      }
      cells[c] += sum;
    }
  }
  // Ventanas de cuatro décimas. Primero se quita el silencio y, después, lo que suena mucho más bajo que el resto.
  const both = chans.length === 1 ? 2 : 1; // en mono suena por los dos lados
  const blocks = [];
  for (let c = 0; c + 4 <= cells.length; c++) {
    if (inside(c * hop, 4 * hop)) blocks.push(((cells[c] + cells[c + 1] + cells[c + 2] + cells[c + 3]) * both) / (4 * hop));
  }
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const loud = blocks.filter((v) => v > 10 ** ((-70 + 0.691) / 10));
  if (!loud.length) return null;
  const floor = mean(loud) * 0.1;
  const kept = loud.filter((v) => v > floor);
  return { l: Math.round((-0.691 + 10 * Math.log10(mean(kept))) * 10) / 10, p: Math.round(20 * Math.log10(peak || 1e-9) * 10) / 10 };
}

// Dónde empieza (a) y dónde acaba (b) de verdad una canción que suena a l, en segundos. chans: el sonido entero o, con lo que dice tips, sus dos
// puntas. Al principio solo se salta el silencio; al final, también lo que ya casi no se oye: muchas acaban apagándose poco a poco.
export function edges(chans, hz, l, { cut = 0, from = 0, lead = 0, long = chans[0].length / hz } = {}) {
  const hop = Math.round(hz / 20); // de cinco en cinco centésimas
  const cells = Array(Math.floor(chans[0].length / hop)).fill(0);
  for (const x of chans) for (let c = 0; c < cells.length; c++) { let sum = 0; for (let i = c * hop, z = i + hop; i < z; i++) sum += x[i] * x[i]; cells[c] += (sum * (chans.length === 1 ? 2 : 1)) / hop; }
  const over = (db) => { const min = 10 ** ((db + 0.691) / 10); return (v) => v > min; };
  const [starts, lasts] = [over(Math.max(-58, l - 45)), over(Math.max(-55, l - 26))];
  const when = (c) => (c * hop) / hz;
  const headEnd = cut ? cut - 0.1 : long;
  let a = cells.findIndex((v, c) => starts(v) && when(c) < headEnd);
  a = a < 0 ? headEnd : when(a) - 0.06;
  let z = cells.length - 1;
  const tailFrom = cut ? cut + lead + 0.1 : 0;
  while (z > 0 && !lasts(cells[z]) && when(z) > tailFrom) z--;
  const b = Math.min(long, (cut ? from - cut : 0) + when(z + 1) + 0.25);
  const cs = (v) => Math.round(v * 100) / 100;
  return b - a > 5 ? { a: a < 0.3 ? 0 : cs(a), b: cs(b) } : { a: 0, b: cs(long) };
}

// Lo que hace el otro hilo (bg-worker.js) o, si no los hay, la propia página. give: lo que se entrega en vez de copiarlo.
export const JOBS = {
  // Los trozos que hay que descifrar para medir una canción. can: si se le puede cambiar el volumen. seek: si se puede empezar por la mitad.
  async parts({ blob }) {
    const b = new Uint8Array(await blob.arrayBuffer());
    const x = open(b);
    const can = !!x && (x.kind === 'mp3' || !!gainsAAC(b, { ...x, at: x.at.slice(0, 160) }));
    const [sample, ends] = can ? [sampler(b, x), tips(b, x)] : [];
    return { can, seek: !!x?.seek, sample, ends, give: [sample, ends].filter(Boolean).map((s) => s.data) };
  },
  // Lo fuerte que suena y, si se le da la canción entera, también dónde empieza y dónde acaba.
  loud({ chans, hz, sample }) { const lv = loudness(chans, hz, sample || {}); return { lv: lv && !sample ? { ...lv, ...edges(chans, hz, lv.l) } : lv }; },
  edges: ({ chans, hz, l, ends }) => ({ ed: edges(chans, hz, l, ends) }),
  // La copia con el volumen cambiado, la entrada y la salida, o null si no se puede.
  async turn({ blob, steps, up, down }) {
    const data = await blob.arrayBuffer();
    return turn(new Uint8Array(data), steps, { up, down }) ? { data, give: [data] } : { data: null };
  },
};
