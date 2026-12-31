// card.js — La tarjeta que se manda al compartir una canción: una imagen o, si es un vídeo, cada uno de sus fotogramas.
//
// Se dibuja siempre con las mismas medidas (1080 de ancho) y se amplía o se encoge al pintarla: lo que se ve en la app es justo lo que se manda.
// Lo que no se mueve (portada, textos) se prepara una vez en capas; en cada fotograma solo se colocan encima el fondo, la onda y la letra.

import { paintWall } from './walls.js';

export const SIZES = { chat: [1080, 1350], story: [1080, 1920] };
export const LOOKS = [['cover', 'Portada'], ['color', 'Color'], ['wave', 'Onda'], ['paper', 'Papel'], ['night', 'Noche']];
export const BARS = 52; // las barras de la onda

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const TAU = Math.PI * 2;
const ROOM = 140; // lo que ocupa la sombra de la portada grande por cada lado
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const ease = (v) => { const t = clamp(v); return t * t * (3 - 2 * t); };

export function sheet(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export const toss = (c) => { c.width = 0; c.height = 0; };

// ───────────────────────── Color ─────────────────────────
// En OKLCH: luz, viveza y tono (en vueltas). Al aclarar u oscurecer un color, sigue pareciendo el mismo.

const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v) => Math.round(255 * clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
function toLCH(r8, g8, b8) {
  const [r, g, b] = [lin(r8 / 255), lin(g8 / 255), lin(b8 / 255)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const [a, bb] = [1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, bb), (Math.atan2(bb, a) / TAU + 1) % 1];
}
const rgbOf = ([L, C, h]) => rgbLab(L, C * Math.cos(h * TAU), C * Math.sin(h * TAU));
function rgbLab(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
// Si la pantalla no llega a un color tan vivo, se le quita viveza hasta que quepa: el tono no cambia.
function hexOf([L, C, h]) {
  let c = C;
  let rgb = rgbOf([L, c, h]);
  for (let i = 0; i < 12 && rgb.some((v) => v < -0.002 || v > 1.002); i++) rgb = rgbOf([L, c *= 0.9, h]);
  return `#${rgb.map((v) => gam(v).toString(16).padStart(2, '0')).join('')}`;
}

// Los colores de la portada: los tonos que más se notan, de más a menos, y si apenas tiene color (grey).
function readColors(src) {
  const n = 40;
  const c = sheet(n, n);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, n, n);
  const d = ctx.getImageData(0, 0, n, n).data;
  const bins = Array.from({ length: 24 }, () => [0, 0, 0, 0, 0]); // peso, luz, viveza y tono (como dirección)
  let light = 0;
  for (let i = 0; i < d.length; i += 4) {
    const [L, C, h] = toLCH(d[i], d[i + 1], d[i + 2]);
    light += L / (n * n);
    if (C < 0.03) continue;
    const w = C * (0.25 + (1 - Math.abs(L - 0.62) * 1.6)) || 0;
    if (w <= 0) continue;
    const b = bins[Math.floor(h * 24) % 24];
    b[0] += w; b[1] += L * w; b[2] += C * w; b[3] += Math.cos(h * TAU) * w; b[4] += Math.sin(h * TAU) * w;
  }
  const all = bins.map((b, i) => { // cada tono, con los de al lado
    const near = [bins[(i + 23) % 24], b, bins[(i + 1) % 24]];
    const sum = [0, 1, 2, 3, 4].map((k) => near.reduce((s, x, j) => s + x[k] * (j === 1 ? 1 : 0.5), 0));
    return sum[0] ? { w: sum[0], c: [sum[1] / sum[0], sum[2] / sum[0], (Math.atan2(sum[4], sum[3]) / TAU + 1) % 1] } : null;
  }).filter(Boolean).sort((a, b) => b.w - a.w);
  const far = (a, b) => { const x = Math.abs(a - b); return Math.min(x, 1 - x); };
  const out = [];
  for (const x of all) if (x.w > (all[0].w * 0.06) && out.every((o) => far(o[2], x.c[2]) > 0.09)) out.push(x.c);
  return { list: out.slice(0, 4), grey: (all[0]?.w || 0) < 4, light };
}

// ───────────────────────── Fondos ─────────────────────────

// La portada, reducida a manchas de color: seis pasadas de media corrida sobre una copia diminuta. Se mezcla en OKLab: así, de un naranja y un
// morado sale un rosa, y no un marrón sucio.
const DOT = 48;
function soften(src, { most = 0.4, top = 0.56, vivid = 1.22 } = {}) {
  const c = sheet(DOT, DOT);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, DOT, DOT);
  const img = ctx.getImageData(0, 0, DOT, DOT);
  const d = img.data;
  let a = new Float32Array(DOT * DOT * 3);
  let b = new Float32Array(a.length);
  for (let i = 0; i < DOT * DOT; i++) { const [L, C, h] = toLCH(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); a[i * 3] = L; a[i * 3 + 1] = C * Math.cos(h * TAU); a[i * 3 + 2] = C * Math.sin(h * TAU); }
  const R = 5;
  for (let i = 0; i < 6; i++) {
    for (let y = 0; y < DOT; y++) {
      for (let k = 0; k < 3; k++) {
        const at = (x) => a[(y * DOT + (x < 0 ? 0 : x > DOT - 1 ? DOT - 1 : x)) * 3 + k];
        let sum = 0;
        for (let x = -R; x <= R; x++) sum += at(x);
        for (let x = 0; x < DOT; x++) { b[(x * DOT + y) * 3 + k] = sum / (2 * R + 1); sum += at(x + R + 1) - at(x - R); } // se gira: la siguiente pasada va por el otro lado
      }
    }
    [a, b] = [b, a];
  }
  // Más viva y nunca demasiado clara: las letras blancas se tienen que leer siempre.
  let light = 0;
  for (let i = 0; i < a.length; i += 3) light += a[i] / (DOT * DOT);
  const k = Math.min(1, most / Math.max(0.01, light));
  for (let i = 0; i < DOT * DOT; i++) {
    const L = Math.min(top, a[i * 3] * k);
    const rgb = rgbLab(L, a[i * 3 + 1] * vivid, a[i * 3 + 2] * vivid);
    for (let j = 0; j < 3; j++) d[i * 4 + j] = gam(rgb[j]);
    d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // Ampliarla de golpe treinta veces deja ver la cuadrícula: se hace en dos pasos.
  const mid = sheet(DOT * 5, DOT * 5);
  const m = mid.getContext('2d');
  m.imageSmoothingQuality = 'high';
  m.drawImage(c, 0, 0, mid.width, mid.height);
  toss(c);
  return mid;
}

// Un grano muy fino: en los degradados oscuros evita que se noten escalones de color, sobre todo después de que WhatsApp los comprima.
let grain = null;
function grainTile() {
  if (grain) return grain;
  grain = sheet(192, 192);
  const ctx = grain.getContext('2d');
  const img = ctx.createImageData(192, 192);
  for (let i = 0, s = 7; i < img.data.length; i += 4) {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    const v = (s >> 8) & 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v > 127 ? 255 : 0;
    img.data[i + 3] = Math.abs(v - 127.5) * 0.075;
  }
  ctx.putImageData(img, 0, 0);
  return grain;
}

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

// Cada aspecto: el fondo (still: lo que no se mueve; drift: lo que se pasea despacio en el vídeo), el color de las letras y el que destaca.
const MAKE = {
  cover({ img, tone }) {
    const soft = img ? soften(img) : flat(tone, 0.3);
    return { drift: soft, ink: '#ffffff', dim: 0.4, hot: '#ffffff', shade: 'rgba(0,0,0,0.16)' };
  },
  color({ tone }) {
    const [L, C, h] = tone;
    const sunny = C > 0.06 && h > 0.17 && h < 0.33 && L > 0.7; // un amarillo oscurecido sería marrón: se queda claro, con letras oscuras
    const base = sunny ? [0.86, Math.min(0.17, Math.max(C, 0.13)), h] : [clamp(L, 0.4, 0.56), C < 0.03 ? C : clamp(C * 1.15, 0.12, 0.22), h];
    const up = [base[0] + 0.05, base[1], (h + 0.985) % 1];
    const down = [base[0] - 0.09, base[1], (h + 0.02) % 1];
    return { fill: [up, base, down].map(hexOf), ink: sunny ? hexOf([0.2, 0.04, h]) : '#ffffff', hot: sunny ? hexOf([0.2, 0.04, h]) : '#ffffff', dim: sunny ? 0.42 : 0.46, rings: sunny ? 0.13 : 0.052 };
  },
  wave({ tone, colors, seed }) {
    const [a, b = a, c = b] = colors.length ? colors : [tone];
    const vivid = ([, C, h], l) => hexOf([l, clamp(C, C < 0.03 ? 0 : 0.11, 0.23), h]);
    const near = (x, d) => [x[0], x[1], (x[2] + d + 1) % 1];
    const own = [vivid(near(a, 0.03), 0.48), vivid(a, 0.66), hexOf([0.93, Math.min(0.06, a[1] * 0.4), a[2]]), vivid(colors.length > 1 ? b : near(a, -0.09), 0.58), vivid(c, 0.5)];
    const [kind, pick] = [['jade', [0, 1, 2, 3]], ['orbita', [0, 2, 1, 3]], ['glaciar', [2, 1, 0, 3]], ['flamenco', [2, 1, 0, 3]], ['uva', [1, 0, 3]]][seed % 5];
    return { drift: paintWall(kind, true, { colors: pick.map((i) => own[i]), w: 84, h: 126, tall: 1.9, max: 0.52 }), calm: true, ink: '#ffffff', hot: '#ffffff', dim: 0.44 };
  },
  paper({ tone }) {
    const [L, C, h] = tone;
    return { fill: [[0.975, Math.min(0.012, C * 0.1), h], [0.965, Math.min(0.016, C * 0.13), h], [0.945, Math.min(0.022, C * 0.18), h]].map(hexOf), ink: '#141416', hot: C < 0.04 ? '#141416' : hexOf([Math.min(L, 0.55), Math.max(C, 0.12), h]), dim: 0.34, light: true };
  },
  night({ tone, colors }) {
    const [L, C, h] = tone;
    const glow = [C < 0.03 ? [0.5, C, h] : [clamp(L, 0.5, 0.66), Math.max(C, 0.13), h], colors[1] ? [clamp(colors[1][0], 0.45, 0.6), colors[1][1], colors[1][2]] : [0.42, C, (h + 0.94) % 1]].map(hexOf);
    return { fill: ['#000000', '#000000', '#000000'], glow, ink: '#ffffff', hot: C < 0.04 ? '#ffffff' : hexOf([Math.max(L, 0.76), Math.min(C, 0.16), h]), dim: 0.36 };
  },
  // El fondo que el usuario le ha puesto a la app.
  wall({ wall }) { return { photo: wall, ink: '#ffffff', hot: '#ffffff', dim: 0.44, shade: wall.dark ? 'rgba(0,0,0,0.08)' : 'rgba(0,0,0,0.42)' }; },
};
function flat([, C, h], l) {
  const c = sheet(DOT, DOT);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, DOT, DOT);
  g.addColorStop(0, hexOf([l + 0.12, C, h]));
  g.addColorStop(1, hexOf([l - 0.08, C, (h + 0.06) % 1]));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, DOT, DOT);
  return c;
}

// ───────────────────────── Texto ─────────────────────────

const pen = sheet(1, 1).getContext('2d');
const faceOf = (px, weight, family) => `${weight} ${px}px ${family || FONT}`;
const widthOf = (s, font) => { pen.font = font; return pen.measureText(s).width; };

// Las piezas que no se pueden partir: las palabras y, en japonés, chino o coreano, cada letra, porque ahí no hay espacios. w: de qué palabra es; at: qué
// parte de ella (de 0 a 1), para saber cuándo se canta. gap: si lleva un espacio delante.
const TALLIES = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;
const piecesOf = (text) => text.split(/\s+/).filter(Boolean).flatMap((s, w) => {
  if (!TALLIES.test(s)) return [{ s, w, a: 0, z: 1, gap: true }];
  const all = [...s];
  return all.map((c, i) => ({ s: c, w, a: i / all.length, z: (i + 1) / all.length, gap: !i }));
});
const textOf = (list) => list.reduce((r, p, i) => r + (i && p.gap ? ' ' : '') + p.s, '');

// Parte un texto en renglones que quepan en w y los deja lo más iguales posible: mejor «largo / largo» que «larguísimo / corto».
function wrap(text, font, w) {
  const all = piecesOf(text);
  const wide = all.map((p) => widthOf(p.s, font));
  const space = widthOf(' ', font);
  const cut = (max) => {
    const rows = [[]];
    let now = 0;
    all.forEach((p, i) => {
      const row = rows[rows.length - 1];
      const more = (row.length && p.gap ? space : 0) + wide[i];
      if (row.length && now + more > max) { rows.push([p]); now = wide[i]; } else { now += more; row.push(p); }
    });
    return rows;
  };
  let best = cut(w);
  if (best.length > 1) {
    let [lo, hi] = [Math.max(...wide), w];
    for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; const r = cut(m); if (r.length === best.length) { best = r; hi = m; } else lo = m; }
  }
  return { rows: best.map((list) => ({ text: textOf(list), list })), widest: Math.max(0, ...wide) };
}

// El texto en uno o dos renglones, encogiendo lo justo. Si ni así cabe, acaba en puntos suspensivos.
function title(text, w, { px, min, weight, most = 2, family }) {
  for (let s = px; s >= min; s -= 2) {
    const { rows, widest } = wrap(text, faceOf(s, weight, family), w);
    if (rows.length <= most && widest <= w && (rows.length === 1 || s <= px * 0.86 || s === min)) return { px: s, rows: rows.map((r) => r.text) };
  }
  const font = faceOf(min, weight, family);
  const { rows } = wrap(text, font, w);
  const out = rows.slice(0, most).map((r) => r.text);
  if (rows.length > most || widthOf(out[out.length - 1], font) > w) {
    let last = rows.slice(most - 1).map((r) => r.text).join(' ');
    while (last.length > 1 && widthOf(`${last}…`, font) > w) last = last.slice(0, -1).trimEnd();
    out[most - 1] = `${last.replace(/[\s,.;:–-]+$/, '')}…`;
  }
  return { px: min, rows: out.filter(Boolean) };
}

// La letra: el tamaño más grande con el que caben todos los versos.
function verses(lines, w, h, { max, min, weight, family }) {
  const at = (px) => {
    const font = faceOf(px, weight, family);
    const all = lines.map((l) => wrap(l, font, w));
    const rows = all.reduce((n, l) => n + l.rows.length, 0);
    return { px, all, high: rows * px * 1.13 + (lines.length - 1) * px * 0.3, fits: all.every((l) => l.widest <= w) };
  };
  let [lo, hi] = [min, max];
  for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; const r = at(m); if (r.fits && r.high <= h) lo = m; else hi = m; }
  return at(Math.floor(lo));
}

function round(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ───────────────────────── La tarjeta ─────────────────────────

// Lo que se saca de la portada vale para todos los aspectos: se hace una vez por canción.
export function readCover(img, hue = 0.93) {
  const { list, grey } = img ? readColors(img) : { list: [], grey: true };
  const tone = grey ? (img ? [0.42, 0.012, 0.75] : [0.5, 0.17, hue]) : list[0];
  return { img, tone, colors: grey && img ? [] : list };
}

// o: { size, look, cover (de readCover), title, artist, wave: [0-1…], lines: [{ text, t, e, k: [segundo de cada palabra] }] o null, long: lo que dura el
// vídeo, face: el tipo de letra de los versos, seed: el identificador de la canción, wall: { src, x, y } }. k: a qué escala se va a pintar.
export class Card {
  constructor(o, k = 1) {
    // En mayúsculas, si así está puesta la letra en el reproductor.
    this.o = o.face?.caps && o.lines ? { ...o, lines: o.lines.map((l) => ({ ...l, text: l.text.toLocaleUpperCase() })) } : o;
    this.k = k;
    [this.W, this.H] = SIZES[o.size] || SIZES.chat;
    this.look = MAKE[o.look]({ ...o.cover, wall: o.wall, seed: hash(o.seed || o.title) });
    this.place();
    this.back = this.backdrop();
    this.front = this.layer((ctx) => { this.dust(ctx); this.still(ctx); });
    if (this.art.big) this.pic = this.picture();
    if (this.ly) this.lit = this.layer((ctx) => this.words(ctx));
  }

  // Suelta los lienzos. El iPhone tiene un tope de memoria para todos juntos, y si se espera a que los recoja él, a veces ya no deja crear más.
  drop() { for (const c of [this.front, this.pic, this.lit, this.back, this.look.drift]) if (c) toss(c); }

  layer(draw) {
    const c = sheet(this.W * this.k, this.H * this.k);
    const ctx = c.getContext('2d');
    ctx.scale(this.k, this.k);
    ctx.textBaseline = 'alphabetic';
    draw(ctx);
    return c;
  }

  // Dónde va cada cosa. En las historias, Instagram y WhatsApp tapan un buen trozo de arriba y de abajo: ahí no se pone nada.
  place() {
    const { o, W, H } = this;
    const story = o.size === 'story';
    const m = 96;
    const [top, bottom] = story ? [270, H - 330] : [96, H - 84];
    if (o.lines?.length) {
      const head = 124;
      const foot = 56;
      const box = { x: m, w: W - m * 2, y: top + head + 64, h: bottom - foot - 64 - (top + head + 64) };
      const chars = o.lines.reduce((n, l) => n + l.text.length, 0);
      const v = verses(o.lines.map((l) => l.text), box.w, box.h, { max: chars < 14 ? 190 : chars < 34 ? 142 : story ? 118 : 112, // pocas palabras, más grandes
        min: 34, weight: o.face?.weight || 800, family: o.face?.family });
      this.art = { x: m, y: top, s: head, r: 24 };
      this.head = { x: m + head + 30, w: W - m * 2 - head - 30, mid: top + head / 2 };
      this.wave = { x: m, w: 330, y: bottom - foot / 2, h: 52, n: 26 };
      this.mark = { x: W - m, y: bottom - foot / 2, right: true };
      this.ly = { ...v, x: m, y: box.y + (box.h - v.high) * 0.46, w: box.w };
      this.ly.at = this.rowsOf();
      return;
    }
    // El texto no se sale de la portada, y la portada deja sitio al texto: dos vueltas bastan para que cuadren.
    let [t, a, text] = [null, null, 0];
    let s = W - m * 2;
    for (let i = 0; i < 3; i++) {
      t = title(o.title, s, { px: 72, min: 46, weight: 800 });
      a = o.artist ? title(o.artist, s, { px: 42, min: 34, weight: 500, most: 1 }) : null;
      text = t.rows.length * t.px * 1.12 + (a ? 14 + a.px * 1.2 : 0);
      s = Math.min(s, bottom - top - text - 56 - 56 - 108 - 40);
    }
    const all = s + 56 + text + 56 + 108;
    const y = top + Math.max(0, (bottom - top - 40 - all) / 2);
    const x = (W - s) / 2;
    this.art = { x, y, s, r: 44, big: true };
    this.name = { x, y: y + s + 56, w: W - x * 2, t, a };
    this.wave = { x, w: W - x * 2, y: y + s + 56 + text + 56 + 54, h: 108, n: BARS };
    this.mark = { x: W / 2, y: Math.min(H - (story ? 150 : 52), y + all + (story ? 120 : 62)) };
  }

  // Cada renglón de la letra, con dónde empieza y acaba cada palabra y cuándo se canta.
  rowsOf() {
    const { ly, o } = this;
    const font = faceOf(ly.px, o.face?.weight || 800, o.face?.family);
    const out = [];
    let y = ly.y;
    o.lines.forEach((l, i) => {
      const long = l.text.split(/\s+/).filter(Boolean);
      const when = long.map((x, n) => { // de qué segundo a qué segundo se canta cada palabra
        const t0 = l.k?.[n] ?? l.t;
        const t1 = Math.min(l.k?.[n + 1] ?? Math.max(l.e ?? t0 + 0.5, t0 + 0.2), t0 + 0.4 + 0.14 * x.length);
        return [t0, Math.max(t1, t0 + 0.08)];
      });
      for (const r of ly.all[i].rows) {
        const pts = r.list.map((p, n) => {
          const before = r.list.slice(0, n);
          const x0 = widthOf(textOf(before) + (n && p.gap ? ' ' : ''), font);
          const [t0, t1] = when[p.w] || [l.t, l.t + 0.5];
          return [t0 + (t1 - t0) * p.a, t0 + (t1 - t0) * p.z, x0, widthOf(textOf([...before, p]), font)];
        });
        out.push({ text: r.text, y, h: ly.px * 1.13, base: y + ly.px * 0.92, line: i, pts });
        y += ly.px * 1.13;
      }
      y += ly.px * 0.3;
    });
    return out;
  }

  backdrop() {
    const { look, W, H } = this;
    if (!look.fill) return null;
    return this.layer((ctx) => {
      const g = ctx.createLinearGradient(0, 0, W * 0.55, H);
      look.fill.forEach((c, i) => g.addColorStop(i / 2, c));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      if (look.glow) {
        const orb = (x, y, r, c, a) => { const q = ctx.createRadialGradient(x, y, 0, x, y, r); for (let i = 0; i <= 8; i++) q.addColorStop(i / 8, `${c}${Math.round(255 * a * (1 - ease(i / 8))).toString(16).padStart(2, '0')}`); ctx.fillStyle = q; ctx.fillRect(0, 0, W, H); };
        orb(W * 0.12, H * 1.02, W * 0.95, look.glow[0], 0.62);
        orb(W * 1.02, H * 0.9, W * 0.7, look.glow[1], 0.4);
      }
    });
  }

  // Lo que no se mueve.
  still(ctx) {
    const { o, look, art, W } = this;
    ctx.fillStyle = look.ink;
    if (!art.big) this.cover(ctx);
    if (this.head) {
      const { x, w, mid } = this.head;
      const t = title(o.title, w, { px: 42, min: 34, weight: 700, most: 1 });
      const a = o.artist && title(o.artist, w, { px: 35, min: 30, weight: 500, most: 1 });
      ctx.font = faceOf(t.px, 700);
      ctx.fillText(t.rows[0], x, a ? mid - 8 : mid + t.px * 0.34);
      if (a) { ctx.globalAlpha = 0.72; ctx.font = faceOf(a.px, 500); ctx.fillText(a.rows[0], x, mid + a.px * 1.08); ctx.globalAlpha = 1; }
    }
    if (this.name) {
      const { x, t, a } = this.name;
      let { y } = this.name;
      ctx.font = faceOf(t.px, 800);
      for (const r of t.rows) { ctx.fillText(r, x, y + t.px * 0.86); y += t.px * 1.12; }
      if (a) { ctx.globalAlpha = 0.74; ctx.font = faceOf(a.px, 500); ctx.fillText(a.rows[0], x, y + 14 + a.px * 0.84); ctx.globalAlpha = 1; }
    }
    // La firma: las barras del icono y el nombre.
    const { x, y, right } = this.mark;
    const px = 32;
    ctx.font = faceOf(px, 600);
    const w = ctx.measureText('Onda').width;
    const all = w + 14 + 45;
    const x0 = right ? x - all : W / 2 - all / 2;
    ctx.globalAlpha = 0.66;
    [0.26, 0.52, 0.86, 0.58, 1, 0.76, 0.4].forEach((v, i) => { const h = 27 * v; round(ctx, x0 + i * 6.6, y - h / 2, 3.8, h, 1.9); ctx.fill(); });
    ctx.fillText('Onda', x0 + 59, y + px * 0.35);
    ctx.globalAlpha = 1;
  }

  // El grano fino que lleva por encima el fondo.
  dust(ctx) {
    const { W, H, k, look } = this;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = look.light ? 0.5 : 1;
    ctx.fillStyle = ctx.createPattern(grainTile(), 'repeat');
    ctx.fillRect(0, 0, W * k, H * k);
    ctx.restore();
  }

  // La portada grande con su sombra, en una capa aparte: desenfocar la sombra en cada fotograma sería lo más lento de todo.
  picture() {
    const side = (this.art.s + ROOM * 2) * this.k;
    const c = sheet(side, side);
    const ctx = c.getContext('2d');
    ctx.scale(this.k, this.k);
    ctx.translate(ROOM - this.art.x, ROOM - this.art.y);
    this.cover(ctx);
    return c;
  }

  cover(ctx) {
    const { art, o, look } = this;
    const { x, y, s, r } = art;
    ctx.save();
    ctx.translate(x, y);
    // La sombra se mide en puntos del lienzo y no en las medidas de la tarjeta.
    ctx.shadowColor = look.light ? 'rgba(20,16,10,0.26)' : 'rgba(0,0,0,0.42)';
    ctx.shadowBlur = (art.big ? 84 : 26) * this.k;
    ctx.shadowOffsetY = (art.big ? 34 : 8) * this.k;
    round(ctx, 0, 0, s, s, r);
    ctx.fillStyle = '#222';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.clip();
    if (o.cover.img) {
      const im = o.cover.img;
      const [iw, ih] = [im.naturalWidth || im.width, im.naturalHeight || im.height];
      const side = Math.min(iw, ih);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(im, (iw - side) / 2, (ih - side) / 2, side, side, -0.5, -0.5, s + 1, s + 1);
    } else { // sin portada: un degradado y las barras de Onda
      const [L, C, h] = o.cover.tone;
      const g = ctx.createLinearGradient(0, 0, s, s);
      g.addColorStop(0, hexOf([L + 0.14, C, h]));
      g.addColorStop(1, hexOf([L - 0.1, C, (h + 0.05) % 1]));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      [0.3, 0.55, 0.88, 0.6, 1, 0.78, 0.5].forEach((v, i) => { const b = s * 0.062; const hh = s * 0.5 * v; round(ctx, s * 0.5 + (i - 3) * b * 1.62 - b / 2, (s - hh) / 2, b, hh, b / 2); ctx.fill(); });
    }
    ctx.restore();
  }

  words(ctx) {
    const { o, ly, look } = this;
    ctx.font = faceOf(ly.px, o.face?.weight || 800, o.face?.family);
    ctx.fillStyle = look.ink;
    for (const r of ly.at) ctx.fillText(r.text, ly.x, r.base);
  }

  // Pinta la tarjeta. t: el segundo del vídeo; null, si es una imagen quieta. level: lo fuerte que suena ahora (0-1).
  paint(ctx, t = null, level = 0) {
    const { W, H, k, look } = this;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = t == null ? 'high' : 'low'; // en el vídeo se pinta treinta veces por segundo, y ya viene todo a su tamaño
    if (this.back) ctx.drawImage(this.back, 0, 0, W, H);
    else if (look.photo) {
      const { src, x = 50, y = 50 } = look.photo;
      const [iw, ih] = [src.naturalWidth || src.width, src.naturalHeight || src.height];
      const z = Math.max(W / iw, H / ih) * (1.06 + 0.03 * Math.sin((t ?? 0) * 0.16));
      ctx.drawImage(src, (W - iw * z) * (x / 100), (H - ih * z) * (y / 100), iw * z, ih * z);
    } else {
      // El fondo se pasea: una vuelta muy lenta, y siempre lo bastante grande para que no asomen los bordes.
      const p = (t ?? 6) * 0.11 + 0.9;
      const [far, turn] = look.calm ? [0.05, 0] : [0.12, 0.24];
      const [w, h] = [W * (0.5 + far), H * (0.5 + far)];
      const z = 2.04 * Math.max((w * Math.cos(turn) + h * Math.sin(turn)) / W, (h * Math.cos(turn) + w * Math.sin(turn)) / H);
      ctx.save();
      ctx.translate(W / 2 + Math.sin(p) * W * far, H / 2 + Math.cos(p * 0.8) * H * far);
      ctx.rotate(Math.sin(p * 0.6) * turn);
      ctx.drawImage(look.drift, (-W * z) / 2, (-H * z) / 2, W * z, H * z);
      ctx.restore();
    }
    if (look.shade) { ctx.fillStyle = look.shade; ctx.fillRect(0, 0, W, H); }
    if (look.rings) this.rings(ctx, t, level);
    ctx.drawImage(this.front, 0, 0, W, H);
    if (this.pic) { // la portada late un poco con los graves
      const { x, y, s } = this.art;
      const z = t == null ? 1 : 1 + level * 0.022;
      const side = s + ROOM * 2;
      ctx.drawImage(this.pic, x + s / 2 - (side * z) / 2, y + s / 2 - (side * z) / 2, side * z, side * z);
    }
    this.bars(ctx, t, level);
    if (this.ly) this.sing(ctx, t);
  }

  // Ondas que salen de la portada, como las del agua. En el vídeo se van abriendo.
  rings(ctx, t, level) {
    const { art, look, W, H } = this;
    const [x, y] = [art.x + art.s / 2, art.y + art.s / 2];
    const far = Math.hypot(Math.max(x, W - x), Math.max(y, H - y));
    const gap = art.big ? 132 : 172;
    const from = art.s * (art.big ? 0.62 : 0.86);
    const move = ((t ?? 0) * 0.16) % 1;
    ctx.fillStyle = '#ffffff';
    for (let i = Math.ceil((far - from) / gap); i >= -1; i--) {
      const r = from + (i + move) * gap + level * 10;
      const near = clamp((r - from * 0.6) / gap); // la que nace, poco a poco
      ctx.globalAlpha = look.rings * near * clamp(1.15 - r / (far * 1.15), 0.15, 1);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0, r), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // La onda de la canción. En el vídeo se va llenando y lo que está sonando se mueve un poco.
  bars(ctx, t, level) {
    const { x, y, w, h, n } = this.wave;
    const { look, o } = this;
    const step = w / (n - 0.38);
    const b = step * 0.62;
    const now = t == null ? 1 : clamp(t / (o.long || 1));
    ctx.fillStyle = look.hot;
    const pill = (i) => {
      const live = t == null ? 0 : level * Math.exp(-((((i + 0.5) / n - now) * n) ** 2) / 9) * 0.5;
      const bh = Math.max(b, h * clamp((o.wave ? sample(o.wave, i, n) : 0) * 0.94 + live));
      const [px, py, r] = [x + i * step, y - bh / 2, b / 2];
      ctx.moveTo(px, py + r);
      ctx.arc(px + r, py + r, r, Math.PI, 0);
      ctx.lineTo(px + b, py + bh - r);
      ctx.arc(px + r, py + bh - r, r, 0, Math.PI);
      ctx.closePath();
    };
    // De una vez las que ya han sonado, de otra las que faltan, y suelta la que se está encendiendo.
    const lit = (i) => (t == null ? 1 : ease((now - (i + 0.5) / n) * n + 0.5));
    const all = Array.from({ length: n }, (_, i) => i);
    const draw = (list, a) => { if (!list.length) return; ctx.globalAlpha = a; ctx.beginPath(); list.forEach(pill); ctx.fill(); };
    draw(all.filter((i) => lit(i) === 1), 1);
    draw(all.filter((i) => lit(i) === 0), 0.34);
    all.filter((i) => lit(i) > 0 && lit(i) < 1).forEach((i) => draw([i], 0.34 + 0.66 * lit(i)));
    ctx.globalAlpha = 1;
  }

  // La letra: apagada mientras no se ha cantado; al cantarse se llena palabra por palabra y se queda encendida.
  sing(ctx, t) {
    const { ly, W, H, k, look } = this;
    if (t == null) { ctx.drawImage(this.lit, 0, 0, W, H); return; }
    ctx.globalAlpha = look.dim;
    ctx.drawImage(this.lit, 0, 0, W, H);
    ctx.globalAlpha = 1;
    for (const r of ly.at) {
      let to = -1;
      for (const [t0, t1, x0, x1] of r.pts) { if (t < t0) break; to = x0 + (x1 - x0) * clamp((t - t0) / (t1 - t0)); }
      if (to < 0) continue;
      const [y0, hh] = [r.y - ly.px * 0.12, r.h + ly.px * 0.16];
      const cut = ly.x + to;
      const soft = Math.min(46, ly.px * 0.5); // el borde de lo cantado va difuminado
      const last = r.pts[r.pts.length - 1];
      if (t >= last[1]) { ctx.drawImage(this.lit, 0, y0 * k, W * k, hh * k, 0, y0, W, hh); continue; }
      const solid = Math.max(0, cut - soft);
      if (solid > 0) ctx.drawImage(this.lit, 0, y0 * k, solid * k, hh * k, 0, y0, solid, hh);
      const parts = 8;
      for (let i = 0; i < parts; i++) {
        const a = solid + (soft * i) / parts;
        ctx.globalAlpha = 1 - (i + 0.5) / parts;
        ctx.drawImage(this.lit, a * k, y0 * k, (soft / parts) * k, hh * k, a, y0, soft / parts, hh);
      }
      ctx.globalAlpha = 1;
    }
  }
}

// La barra i de n, sacada de una onda con más o menos barras.
function sample(wave, i, n) {
  const a = (i * wave.length) / n;
  const z = ((i + 1) * wave.length) / n;
  let [sum, w] = [0, 0];
  for (let j = Math.floor(a); j < Math.ceil(z) && j < wave.length; j++) { const part = Math.min(z, j + 1) - Math.max(a, j); sum += wave[j] * part; w += part; }
  return w ? sum / w : 0;
}
