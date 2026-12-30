// walls.js — Los fondos de la app: una paleta de tres o cuatro colores y un dibujo que los reparte.
//
// Se pintan una vez, punto a punto, en un lienzo pequeño, y la GPU lo amplía a toda la pantalla: por eso salen suaves, como la luz detrás de
// un cristal, y no cuestan nada al deslizar. El color se mezcla en OKLab para que entre dos tonos vivos no aparezca un gris sucio.

const [W, H] = [72, 156]; // con el doble de puntos se ve igual y tarda cuatro veces más
export const TALL = H / W;

// ───────────────────────── Color ─────────────────────────

const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const GAMMA = new Uint8ClampedArray(4097).map((_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
const LIN = Float32Array.from({ length: 256 }, (_, i) => lin(i / 255));

function labOf(r8, g8, b8) {
  const [r, g, b] = [LIN[r8], LIN[g8], LIN[b8]];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const toLab = (hex) => { const n = parseInt(hex.slice(1), 16); return labOf((n >> 16) & 255, (n >> 8) & 255, n & 255); };

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const set = (c, d) => { c[0] = d[0]; c[1] = d[1]; c[2] = d[2]; return c; };
const mix = (c, d, k) => { c[0] += (d[0] - c[0]) * k; c[1] += (d[1] - c[1]) * k; c[2] += (d[2] - c[2]) * k; };

// ───────────────────────── Dibujos ─────────────────────────
// Cada capa dice, para un punto de la pantalla (x de 0 a 1, y de 0 a 1 de arriba abajo), con qué color y cuánta fuerza cubre lo de debajo.

const TAU = Math.PI * 2;
let ratio = H / W; // para que lo redondo salga redondo

// Una luz difusa: fuerte en el centro y sin borde. Los bordes ondulan un poco para que no parezca un círculo.
const glow = (x, y, rx, ry, color, a = 1) => (c, u, v) => {
  const w = 0.05 * Math.sin(v * 7 + x * 9) + 0.03 * Math.sin(u * 9 + y * 11);
  const d = ((u - x + w) / rx) ** 2 + ((v - y + w * 0.5) / ry) ** 2;
  if (d < 1) mix(c, color, (1 - d) ** 2 * a);
};
// Anillos que se abren desde un punto, como el sonido.
const rings = (x, y, n, color, a = 0.5, far = 1.5) => (c, u, v) => {
  const r = Math.hypot(u - x, (v - y) * ratio);
  if (r > far) return;
  mix(c, color, (0.5 + 0.5 * Math.cos(TAU * r * n)) ** 2 * (1 - r / far) ** 1.4 * a);
};
const disc = (x, y, r, color, a = 1, soft = 0.04) => (c, u, v) => {
  const d = Math.hypot(u - x, (v - y) * ratio);
  if (d < r * 3.2) { mix(c, color, (1 - smooth(r - soft, r + soft, d)) * a); mix(c, color, Math.exp(-((d / (r * 1.7)) ** 2)) * 0.5 * a); }
};
// Un degradado que sigue una forma. at: por dónde del recorrido va cada punto. stops: en qué sitio del recorrido está cada color, de menor a
// mayor; sin color (null), se queda el oscuro de base.
const ramp = (at, ...stops) => (c, u, v) => {
  const t = at(u, v);
  let i = 0;
  while (i < stops.length && t > stops[i][0]) i++;
  const [a, b] = [stops[Math.max(0, i - 1)], stops[Math.min(stops.length - 1, i)]];
  const k = a === b ? 0 : smooth(a[0], b[0], t);
  if (a[1] && b[1]) mix(set(c, a[1]), b[1], k); else if (a[1]) mix(c, a[1], 1 - k); else if (b[1]) mix(c, b[1], k);
};
const from = (x, y) => (u, v) => Math.hypot(u - x, (v - y) * ratio); // en círculo, desde un punto

// ───────────────────────── La colección ─────────────────────────
// Cada fondo es una lista de tres o cuatro colores y un dibujo que los reparte; los colores se pueden cambiar en la app. dark: el tono oscuro
// de base (cuánta luz tiene y cuánto color toma de la paleta). ink: cuál de los colores se llevan los botones, los iconos y los títulos.

const LIST = [
  ['orbita', 'Órbita', ['#1f4bff', '#fff0dc', '#ff8f2b', '#e8382c'], { dark: [0.12, 0.1], ink: 2 }, ([a, b, c, d]) => [ramp(from(0.02, -0.14), [1.16, null], [1.42, a], [1.66, b], [1.9, c], [2.26, d], [2.95, null])]],
  ['lava', 'Lava', ['#ff4a24', '#ff9a1f', '#b0082a', '#ffd35a'], { dark: [0.155, 0.22], ink: 0 }, ([r, o, g, y]) => [glow(0.15, 0.04, 0.95, 0.3, g, 0.95), glow(0.95, 0.2, 0.7, 0.24, r, 0.9), glow(0.98, 0.16, 0.34, 0.12, o, 0.7), glow(0, 0.56, 0.72, 0.26, r, 0.9), glow(-0.02, 0.6, 0.36, 0.12, y, 0.6), glow(0.85, 0.96, 1, 0.34, o, 0.8), glow(0.6, 1.03, 0.5, 0.14, y, 0.6)]],
  ['caramelo', 'Caramelo', ['#ff7cc2', '#ff9e78', '#a77bff', '#5fb8ff'], { dark: [0.32, 1.3], ink: 0 }, ([p, m, l, s]) => [glow(0, 0.02, 1.15, 0.38, p, 0.92), glow(1.02, 0.2, 0.95, 0.32, l, 0.92), glow(-0.02, 0.47, 0.9, 0.26, s, 0.8), glow(1, 0.63, 0.98, 0.3, m, 0.92), glow(0.05, 0.98, 1.15, 0.34, l, 0.8), glow(0.85, 1.03, 0.75, 0.2, p, 0.85)]],
  ['medianoche', 'Medianoche', ['#4448ff', '#8f7dff', '#1f2f9c', '#c4bcff'], { dark: [0.14, 0.28], ink: 0, round: true }, ([i, v, n, m]) => [glow(0.5, 0.05, 1.5, 0.6, n, 0.95), glow(0.62, 0.12, 1, 0.38, i, 0.7), rings(0.615, 0.098, 3.1, v, 0.6, 1.8), disc(0.615, 0.098, 0.062, m, 0.9, 0.025), glow(0.05, 0.95, 1, 0.36, v, 0.5)]],
  ['glaciar', 'Glaciar', ['#e8f7ff', '#4cc3ff', '#2352ff', '#6a3dff'], { dark: [0.12, 0.2], ink: 1 }, ([a, b, c, d]) => [ramp(from(1.12, -0.1), [0.2, a], [0.72, b], [1.14, c], [1.62, d], [2.2, null]), glow(-0.05, 1.04, 0.95, 0.26, c, 0.75)]],
  ['jade', 'Jade', ['#0b7f78', '#19d3a2', '#d8ffc9', '#1668e8'], { dark: [0.13, 0.3], ink: 1 }, ([a, b, c, d]) => [ramp((u, v) => v + 0.085 * Math.sin(TAU * (u * 0.7 + 0.08)) + 0.1 * u, [0.1, null], [0.32, a], [0.48, b], [0.58, c], [0.7, b], [0.9, d], [1.22, null])]],
  ['flamenco', 'Flamenco', ['#ffe6d2', '#ff9b7d', '#ff3f86', '#7b2cf0'], { dark: [0.13, 0.2], ink: 2 }, ([a, b, c, d]) => [ramp(from(0.5, 1.2), [0.42, a], [0.78, b], [1.16, c], [1.64, d], [2.24, null])]],
  ['uva', 'Uva', ['#ff5cc8', '#8a2be8', '#ff8a3c'], { dark: [0.13, 0.25], ink: 0 }, ([a, b, c]) => [ramp(from(-0.08, -0.06), [0.1, a], [0.86, b], [1.42, null]), ramp(from(1.12, 1.08), [0.1, c], [0.5, a], [1, b], [1.56, null])]],
  ['arena', 'Arena', ['#f6e6cf', '#dba36a', '#a9552f'], { dark: [0.15, 0.2], ink: 1 }, ([a, b, c]) => [ramp((u, v) => v * 0.92 + (1 - u) * 0.3, [0.12, null], [0.4, c], [0.58, b], [0.7, a], [0.82, b], [1, c], [1.24, null])]],
];
export const WALLS = new Map(LIST.map(([id, name, colors, look, d]) => [id, { id, name, colors, ...look, d }]));

// «Tus colores»: cuatro luces en las esquinas, sobre negro.
const LIGHTS = { colors: ['#d42281', '#7622c8', '#ce4700', '#017d9f'], dark: [0, 0], ink: 0, d: ([a, b, c, e]) => [glow(0, 0, 1.02, 0.36, a, 1), glow(1, 0.17, 0.98, 0.36, b, 1), glow(0, 0.66, 1.02, 0.34, c, 1), glow(1, 1, 1.15, 0.38, e, 1)] };
const designOf = (kind) => WALLS.get(kind) || LIGHTS;
export const wallPalette = (kind) => designOf(kind).colors;

// El color que da nombre al fondo en el resto de la app. Si justo ese es un gris, el más vivo de los otros; si lo son todos, ninguno.
export function wallColor(kind, colors) {
  const vivid = (hex) => { const [, a, b] = toLab(hex); return Math.hypot(a, b); };
  const own = colors[designOf(kind).ink] || colors[0];
  const best = vivid(own) > 0.06 ? own : colors.reduce((x, y) => (vivid(y) > vivid(x) ? y : x));
  return vivid(best) > 0.03 ? best : '';
}

// ───────────────────────── Pintar ─────────────────────────

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
// Un ruido mínimo, siempre el mismo: en los tonos oscuros evita que se noten escalones de color.
const NOISE = Float32Array.from({ length: 997 }, (_, i) => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v) - 0.5; });

// Cuánta luz puede llevar el fondo para que lo de encima se lea, de 0 a 1 (poco, normal y mucho): con el tema oscuro, como mucho; con el claro,
// lo que le puede faltar para ser blanco. Arriba, donde solo va el título, un poco más (TOP).
export const LET = { dark: [0.19, 0.3, 0.4], light: [0.1, 0.2, 0.31] };
const TOP = 0.13;

const lumOf = (c) => {
  const l = (c[0] + 0.3963377774 * c[1] + 0.2158037573 * c[2]) ** 3;
  const m = (c[0] - 0.1055613458 * c[1] - 0.0638541728 * c[2]) ** 3;
  const s = (c[0] - 0.0894841775 * c[1] - 1.291485548 * c[2]) ** 3;
  return 0.2126 * (4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s) + 0.7152 * (-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s) + 0.0722 * (-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
};
// Tema oscuro: se apaga solo lo que tiene más luz de la cuenta, y poco a poco. Un azul se queda igual de vivo; un crema, que sin luz sería un
// gris sucio, gana color a cambio y se queda en dorado.
function toNight(c, max) {
  const y = Math.max(0, lumOf(c)) ** 0.4545;
  const knee = max * 0.36;
  if (y <= knee) return;
  const k = ((knee + (max - knee) * (1 - Math.exp((knee - y) / (max - knee)))) / y) ** (2.2 / 3);
  const vivid = Math.hypot(c[1], c[2]);
  const color = vivid * k;
  const more = vivid ? Math.max(color, Math.min(0.13, color + (1 - k) * 0.19 * smooth(0.006, 0.045, vivid))) / vivid : 0;
  const warm = c[2] > 0 ? c[2] * 0.4 * (1 - k) * smooth(-0.03, 0.005, c[1]) * clamp(1 - c[1] / c[2]) : 0; // un amarillo con poca luz tira a verde: se lleva hacia el naranja
  c[0] *= k; c[1] = (c[1] + warm) * more; c[2] *= more;
}
// Tema claro: como una acuarela. Lo oscuro pasa a blanco; lo vivo, a un tono claro de lo mismo; los cremas se quedan como son.
function toPaper(c, dim, much) {
  const vivid = Math.hypot(c[1], c[2]);
  const pale = smooth(0.8, 0.97, c[0]);
  const k = clamp(vivid / 0.19 + (c[0] - dim) * 0.22);
  const grey = smooth(dim + 0.06, 0.5, c[0]) * (1 - smooth(0.68, 0.95, c[0])) * clamp(1 - vivid / 0.07);
  c[0] = 0.985 - (k * (1 - pale) * (0.085 + 0.08 * clamp(-c[2] * 6)) + grey * 0.06) * much;
  const s = Math.min(0.92, 0.6 * much) * clamp(k * 1.25) + 0.75 * pale;
  c[1] *= s;
  c[2] *= s;
}
// max y min: de esta luz no se pasa, o no se baja, sea como sea la paleta.
function put(d, i, c, n, max = 1, min = 0) {
  const l = (c[0] + 0.3963377774 * c[1] + 0.2158037573 * c[2]) ** 3;
  const m = (c[0] - 0.1055613458 * c[1] - 0.0638541728 * c[2]) ** 3;
  const s = (c[0] - 0.0894841775 * c[1] - 1.291485548 * c[2]) ** 3;
  let r = clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  let g = clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  let b = clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
  if (max < 1 || min) {
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const [hi, lo] = [max ** 2.2, min ** 2.2];
    if (y > hi) { const k = hi / y; r *= k; g *= k; b *= k; } else if (y < lo) { const k = (lo - y) / (1 - y); r += (1 - r) * k; g += (1 - g) * k; b += (1 - b) * k; }
  }
  d[i] = GAMMA[r * 4096 | 0] + n;
  d[i + 1] = GAMMA[g * 4096 | 0] + n;
  d[i + 2] = GAMMA[b * 4096 | 0] + n;
  d[i + 3] = 255;
}

// kind: uno de la colección, o 'colors'. colors: su paleta, si no es la suya. look: cuánto se ve (0, 1 o 2). lead: cuánto sigue el dibujo por
// encima de la pantalla (una parte de su altura); se ve al tirar de ella hacia abajo. max: otra luz de la que no pasar. tall: la forma para la que se
// dibuja, si luego se va a ver en otra (las muestras y los carteles enseñan el dibujo entero, aplastado).
export function paintWall(kind, dark, { colors, look = 1, w = W, h = H, lead = 0, max = 0, tall = 0 } = {}) {
  const g = designOf(kind);
  ratio = (!g.round && tall) || h / w; // lo que lleva un círculo pequeño no se aplasta: se notaría
  const labs = (colors || g.colors).map(toLab);
  const [light, tint] = g.dark;
  const base = [light, ...[1, 2].map((k) => (labs.reduce((n, c) => n + c[k], 0) / labs.length) * tint)];
  const layers = g.d(labs);
  const much = [0.62, 1, 1.5][look];
  const lim = LET[dark ? 'dark' : 'light'][look];
  const rows = Math.round(h * (1 + lead));
  const canvas = Object.assign(canvasOf(w, rows), { lead });
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, rows);
  const d = img.data;
  const c = [0, 0, 0];
  for (let y = 0, i = 0; y < rows; y++) {
    const v = (y + 0.5) / h - lead;
    const most = max || lim + TOP * (1 - smooth(0.12, 0.34, v));
    for (let x = 0; x < w; x++, i += 4) {
      const u = (x + 0.5) / w;
      set(c, base);
      for (const f of layers) f(c, u, v);
      if (dark) toNight(c, most); else toPaper(c, light, much);
      put(d, i, c, NOISE[(x * 31 + y * 57) % 997] * 1.5, dark ? most : 1, dark ? 0 : 1 - most);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// ───────────────────────── Medir ─────────────────────────
// De lo que se ve del fondo (en una pantalla de vw × vh, con la foto encuadrada en x, y): la luz que hay arriba, donde va el título, y en
// el resto, y su color general. hi: lo más claro; lo: cuánto le falta a lo más oscuro; busy: cuánto cambia de un punto al de al lado (las
// ventanas de una ciudad de noche se confunden con las letras aunque no brillen mucho); lid: el color del borde de arriba.

export function measure(img, { x = 50, y = 50 } = {}, vw = window.innerWidth, vh = window.innerHeight) {
  const [w, h] = [56, 120];
  const [iw, all] = [img.naturalWidth || img.width, img.naturalHeight || img.height];
  const ih = all / (1 + (img.lead || 0)); // lo que queda por encima de la pantalla no cuenta
  const k = Math.max(vw / iw, vh / ih);
  const [sw, sh] = [vw / k, vh / k];
  const shrink = (from, fx, fy, fw, fh, tw, th) => {
    const c = canvasOf(tw, th);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(from, fx, fy, fw, fh, 0, 0, tw, th);
    return c;
  };
  // Cada punto que se mira es como una letra de grande. Las fotos se encogen en dos pasos, para que cuenten también las luces pequeñas.
  const cut = [(iw - sw) * (x / 100), all - ih + (ih - sh) * (y / 100), sw, sh];
  const small = iw > w * 5 ? shrink(shrink(img, ...cut, w * 4, h * 4), 0, 0, w * 4, h * 4, w, h) : shrink(img, ...cut, w, h);
  const d = small.getContext('2d').getImageData(0, 0, w, h).data;
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const zone = (y0, y1) => {
    // La luz, como la mide la WCAG (un verde da mucha más que un azul), pero en la escala de los grises de la pantalla: ahí es donde cubre el velo
    const l = [];
    for (let i = y0 * w * 4; i < y1 * w * 4; i += 4) l.push((0.2126 * LIN[d[i]] + 0.7152 * LIN[d[i + 1]] + 0.0722 * LIN[d[i + 2]]) ** 0.4545);
    let step = 0;
    for (let i = w; i < l.length; i++) if (i % w) step += Math.abs(l[i] - l[i - 1]) + Math.abs(l[i] - l[i - w]);
    const busy = r3(step / l.length / 2);
    l.sort((a, b) => a - b);
    return [r3(l[Math.floor(l.length * 0.97)]), r3(1 - l[Math.floor(l.length * 0.03)]), busy];
  };
  const [top, rest] = [zone(0, 34), zone(34, h)];
  // El tono: la media, dando más peso a lo que tiene color. Y el color que más se nota (ink): el de la familia con más peso, aunque la media
  // de una puesta de sol sobre el mar sea gris.
  let [a, b, n] = [0, 0, 0];
  const kin = new Float32Array(24);
  for (let i = 0; i < d.length; i += 28) {
    const c = labOf(d[i], d[i + 1], d[i + 2]);
    const v = Math.hypot(c[1], c[2]);
    a += c[1] * v; b += c[2] * v; n += v;
    if (v > 0.035) kin[Math.floor((Math.atan2(c[2], c[1]) / TAU + 1) * 24) % 24] += v * v * (0.4 + c[0]);
  }
  const vivid = n ? Math.hypot(a / n, b / n) : 0;
  const near = kin.map((v, i) => v + 0.6 * (kin[(i + 23) % 24] + kin[(i + 1) % 24]));
  const most = near.indexOf(Math.max(...near));
  const lid = [0, 0, 0];
  for (let i = 0; i < w * 12; i++) lid[i % 4] += i % 4 < 3 ? d[i] / (w * 3) : 0;
  return { lid: hex8(lid), hi: [top[0], rest[0]], lo: [top[1], rest[1]], busy: rest[2], tone: vivid > 0.006 ? hueOf(a, b) : 0, sat: r3(clamp(vivid / 0.1)), ink: near[most] > 0.6 ? hexOf(((most + 0.5) / 24) * TAU) : '' };
}
const hex8 = (rgb) => `#${rgb.slice(0, 3).map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
const hexOf = (turn) => { const px = [0, 0, 0, 0]; put(px, 0, [0.68, 0.15 * Math.cos(turn), 0.15 * Math.sin(turn)], 0); return hex8(px); };

// El tono (de 0 a 360, el de hsl) que corresponde a una dirección de OKLab.
function hueOf(a, b) {
  const k = 0.09 / Math.hypot(a, b);
  const px = [0, 0, 0, 0];
  put(px, 0, [0.6, a * k, b * k], 0);
  const [r, g, bl] = px;
  const max = Math.max(r, g, bl);
  const min = Math.min(r, g, bl);
  if (max === min) return 0;
  const e = max - min;
  return Math.round(60 * (max === r ? (g - bl) / e + (g < bl ? 6 : 0) : max === g ? (bl - r) / e + 2 : (r - g) / e + 4));
}
