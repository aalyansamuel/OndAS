// walls.js — Los fondos de la app: una paleta y un dibujo.
//
// Se pintan una vez, punto a punto, en un lienzo pequeño, y la GPU lo amplía a toda la pantalla: por eso salen suaves, como la luz detrás de
// un cristal, y no cuestan nada al deslizar. El color se mezcla en OKLab para que entre dos tonos vivos no aparezca un gris sucio.

const [W, H] = [72, 156]; // con el doble de puntos se ve igual y tarda cuatro veces más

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
const own = [0, 0, 0]; // el color propio de una capa, mientras se calcula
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
// Una ola: todo lo que queda por debajo de una línea ondulada, con el lomo iluminado.
const swell = (y, amp, freq, at, crest, deep, { soft = 0.035, a = 1, rim = 0.5, len = 0.34 } = {}) => (c, u, v) => {
  const top = y + amp * Math.sin(TAU * (u * freq + at)) + amp * 0.42 * Math.sin(TAU * (u * freq * 2.1 + at * 1.7 + 0.2));
  const k = smooth(top - soft, top + soft, v) * a;
  if (!k) return;
  const d = clamp((v - top) / len);
  mix(set(own, crest), deep, d ** 0.7);
  mix(c, own, k);
  if (rim) { const e = (v - top - soft * 0.4) / (soft * 0.9); c[0] += Math.exp(-e * e) * 0.09 * rim; }
};
// Una aurora: el borde de abajo, vivo; hacia arriba se deshace en rayos y cambia de color.
const curtain = (y, amp, at, low, high, a = 1, len = 0.2) => (c, u, v) => {
  const line = y + amp * Math.sin(TAU * (u * 0.62 + at)) + amp * 0.46 * Math.sin(TAU * (u * 1.5 + at * 2.3)) + amp * 0.12 * Math.sin(TAU * (u * 3.7 + at));
  const d = line - v; // cuánto queda por encima del borde
  const x = u + d * 0.16;
  const rays = 0.76 + 0.15 * Math.sin(TAU * (x * 6.3 + 0.4 * Math.sin(TAU * (x * 1.7 + at)))) + 0.09 * Math.sin(TAU * (x * 14.3 + at * 5));
  const k = (d < 0 ? Math.exp(-((d / 0.036) ** 2)) : Math.exp(-((d / (len * (0.5 + 0.9 * rays))) ** 1.35))) * (0.55 + 0.6 * (rays - 0.5));
  if (k < 0.004) return;
  mix(set(own, low), high, smooth(0.02, len * 1.5, d));
  mix(c, own, clamp(k * a * 1.5));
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
// Las siete barras del logo, como un ecualizador encendido que sube desde abajo.
const LOGO = [0.42, 0.66, 0.9, 0.72, 1, 0.78, 0.52];
const bars = (tall, up, down, a = 1) => (c, u, v) => {
  let k = 0;
  let top = 1;
  for (let i = 0; i < 7; i++) {
    const dx = (u - (i + 0.5) / 7) / 0.047;
    const h = 1 - LOGO[i] * tall;
    const side = Math.exp(-((dx * dx) ** 1.5));
    const g = side * smooth(h - 0.03, h + 0.035, v) + 0.2 * Math.exp(-(dx * dx) * 0.16) * smooth(h - 0.16, h + 0.12, v);
    if (g > k) { k = g; top = h; }
  }
  mix(set(own, up), down, smooth(top, 1.02, v));
  mix(c, own, clamp(k * a) * (1 - 0.42 * smooth(top, 1.1, v)));
};

// ───────────────────────── La colección ─────────────────────────
// ink: el color con el que se tiñen los botones, los iconos y los títulos. d: el dibujo, con los colores ya preparados (b, el de base).

const LIST = [
  ['aurora', 'Aurora', '#1fbf92', ['#050f16', '#22e0a0', '#17a9b8', '#8257ff', '#123a86'], ([, g, t, v, b]) => [glow(0.4, 0, 1.5, 0.5, b, 0.8), curtain(0.3, 0.05, 0.12, t, v, 0.7, 0.2), curtain(0.47, 0.06, 0.62, g, v, 0.95, 0.24), curtain(0.62, 0.04, 0.3, g, t, 0.4, 0.13), glow(0.7, 1.02, 1.3, 0.3, t, 0.32)]],
  ['atardecer', 'Atardecer', '#ff6a4d', ['#1c0c1e', '#ff8a3d', '#ff4474', '#8d3fd6', '#ffab80'], ([, o, p, v, y]) => [glow(0.5, 0.02, 1.4, 0.5, v, 0.75), glow(0.5, 0.3, 1.2, 0.34, p, 0.9), glow(0.56, 0.4, 0.95, 0.2, o, 0.95), disc(0.62, 0.335, 0.13, y, 0.95), swell(0.47, 0.012, 1.1, 0.1, p, v, { a: 0.92, len: 0.2 }), swell(0.6, 0.02, 0.9, 0.55, p, v, { a: 0.75, rim: 0.7, len: 0.26 }), swell(0.75, 0.026, 0.8, 0.2, v, [0.2, 0.05, -0.05], { a: 0.95, len: 0.3 })]],
  ['oceano', 'Océano', '#1b9bf0', ['#04121f', '#1b9bff', '#11c4d4', '#0b50c4', '#5fe9d6'], ([, s, t, d, f]) => [glow(0.8, 0, 1.1, 0.34, s, 0.8), glow(0.1, 0.1, 0.8, 0.26, t, 0.6), swell(0.24, 0.03, 0.9, 0.15, t, d, { a: 0.62, len: 0.3 }), swell(0.4, 0.034, 0.8, 0.62, s, d, { a: 0.78, len: 0.3 }), swell(0.57, 0.032, 1.0, 0.33, f, s, { a: 0.5, rim: 0.9, len: 0.2 }), swell(0.7, 0.036, 0.75, 0.9, s, [0.24, -0.02, -0.12], { a: 0.95, len: 0.36 })]],
  ['neon', 'Neón', '#f03bd2', ['#0b0719', '#ff2fd2', '#1ccfff', '#7a35ff', '#2c62ff'], ([, m, c, v, b]) => [glow(0.1, 0, 1.1, 0.36, v, 0.8), glow(1, 0.12, 0.8, 0.26, m, 0.4), glow(0.5, 1, 1.2, 0.5, b, 0.6), bars(0.74, m, c, 0.86)]],
  ['lava', 'Lava', '#ff5230', ['#160606', '#ff4a24', '#ff9a1f', '#b0082a', '#ffd35a'], ([, r, o, g, y]) => [glow(0.15, 0.04, 0.95, 0.3, g, 0.95), glow(0.95, 0.2, 0.7, 0.24, r, 0.9), glow(0.98, 0.16, 0.34, 0.12, o, 0.7), glow(0, 0.56, 0.72, 0.26, r, 0.9), glow(-0.02, 0.6, 0.36, 0.12, y, 0.6), glow(0.85, 0.96, 1, 0.34, o, 0.8), glow(0.6, 1.03, 0.5, 0.14, y, 0.6)]],
  ['bosque', 'Bosque', '#43b25d', ['#07130c', '#37b765', '#a3d65c', '#0f7d62', '#e0e58a'], ([, g, l, t, y]) => [glow(0.75, 0.04, 1.1, 0.36, l, 0.65), glow(0.2, 0, 0.7, 0.2, y, 0.4), swell(0.24, 0.035, 0.7, 0.3, l, t, { a: 0.4, soft: 0.06, len: 0.24 }), swell(0.38, 0.04, 0.85, 0.75, g, t, { a: 0.65, soft: 0.045, len: 0.26 }), swell(0.55, 0.036, 0.7, 0.15, g, [0.3, -0.06, 0.02], { a: 0.85, len: 0.26 }), swell(0.74, 0.04, 0.9, 0.55, t, [0.17, -0.03, 0.01], { a: 0.95, len: 0.26 })]],
  ['medianoche', 'Medianoche', '#7c80ff', ['#070920', '#4448ff', '#8f7dff', '#1f2f9c', '#c4bcff'], ([, i, v, n, m]) => [glow(0.5, 0.05, 1.5, 0.6, n, 0.95), glow(0.62, 0.12, 1, 0.38, i, 0.7), rings(0.615, 0.098, 3.1, v, 0.6, 1.8), disc(0.615, 0.098, 0.062, m, 0.9, 0.025), glow(0.05, 0.95, 1, 0.36, v, 0.5)]],
  ['caramelo', 'Caramelo', '#f26ab0', ['#43205c', '#ff7cc2', '#ff9e78', '#a77bff', '#5fb8ff'], ([, p, m, l, s]) => [glow(0, 0.02, 1.15, 0.38, p, 0.92), glow(1.02, 0.2, 0.95, 0.32, l, 0.92), glow(-0.02, 0.47, 0.9, 0.26, s, 0.8), glow(1, 0.63, 0.98, 0.3, m, 0.92), glow(0.05, 0.98, 1.15, 0.34, l, 0.8), glow(0.85, 1.03, 0.75, 0.2, p, 0.85)]],
  ['miel', 'Miel', '#e59a20', ['#160d04', '#ffb02e', '#ff7f1e', '#a9581a', '#ffe190'], ([, a, o, b, y]) => [glow(0.1, 0, 1.2, 0.46, b, 0.95), glow(0, 0.02, 0.7, 0.26, a, 0.85), rings(0.02, 0.02, 3.4, y, 0.55, 2.3), glow(1, 0.9, 1.1, 0.42, o, 0.7), glow(0.95, 1, 0.6, 0.2, a, 0.7)]],
  ['grafito', 'Grafito', '', ['#0c0e11', '#7d8a9c', '#4a5567', '#2f3745', '#b9c4d2'], ([, a, b, c, d]) => [glow(0.9, 0, 1.2, 0.42, b, 0.9), glow(0.1, 0.06, 0.6, 0.2, a, 0.6), swell(0.34, 0.04, 0.7, 0.2, a, c, { a: 0.45, soft: 0.05, len: 0.26 }), swell(0.52, 0.045, 0.8, 0.7, b, c, { a: 0.7, len: 0.3 }), swell(0.72, 0.04, 0.65, 0.4, d, c, { a: 0.35, rim: 1, len: 0.2 })]],
];
export const WALLS = new Map(LIST.map(([id, name, ink, colors, d]) => [id, { id, name, ink, colors, d }]));

// Cuatro luces en las esquinas, con los colores que se le den.
const lights = (colors) => ({ colors: ['#000000', ...colors], d: ([, a, b, c, e]) => [glow(0, 0, 1.02, 0.36, a, 1), glow(1, 0.17, 0.98, 0.36, b, 1), glow(0, 0.66, 1.02, 0.34, c, 1), glow(1, 1, 1.15, 0.38, e, 1)] });

// ───────────────────────── Pintar ─────────────────────────

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
// Un ruido mínimo, siempre el mismo: en los tonos oscuros evita que se noten escalones de color.
const NOISE = Float32Array.from({ length: 997 }, (_, i) => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v) - 0.5; });

// Con el tema oscuro van vivos sobre negro; con el claro, como acuarelas: lo oscuro pasa a blanco y lo vivo, a un tono claro de lo mismo.
function toPaper(c, dim) {
  const vivid = Math.hypot(c[1], c[2]);
  const k = clamp(vivid / 0.19 + (c[0] - dim) * 0.22);
  c[0] = 0.985 - k * (0.085 + 0.08 * clamp(-c[2] * 6)) - clamp(c[0] - dim - 0.06) * 0.3 * clamp(1 - vivid / 0.07); // los grises, por su luz
  const s = 0.6 * clamp(k * 1.25);
  c[1] *= s;
  c[2] *= s;
}
function put(d, i, c, n) {
  const l = (c[0] + 0.3963377774 * c[1] + 0.2158037573 * c[2]) ** 3;
  const m = (c[0] - 0.1055613458 * c[1] - 0.0638541728 * c[2]) ** 3;
  const s = (c[0] - 0.0894841775 * c[1] - 1.291485548 * c[2]) ** 3;
  d[i] = GAMMA[clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s) * 4096 | 0] + n;
  d[i + 1] = GAMMA[clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s) * 4096 | 0] + n;
  d[i + 2] = GAMMA[clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s) * 4096 | 0] + n;
  d[i + 3] = 255;
}

// kind: uno de la colección, o una lista de cuatro colores. lead: cuánto sigue el dibujo por encima de la pantalla (una parte de su altura);
// se ve al tirar de ella hacia abajo.
export function paintWall(kind, dark, { w = W, h = H, lead = 0 } = {}) {
  const g = Array.isArray(kind) ? lights(kind) : WALLS.get(kind) || lights(['#d42281', '#7622c8', '#ce4700', '#017d9f']);
  ratio = h / w;
  const labs = g.colors.map(toLab);
  const base = labs[0];
  const layers = g.d(labs);
  const rows = Math.round(h * (1 + lead));
  const canvas = Object.assign(canvasOf(w, rows), { lead });
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, rows);
  const d = img.data;
  const c = [0, 0, 0];
  for (let y = 0, i = 0; y < rows; y++) {
    const v = (y + 0.5) / h - lead;
    for (let x = 0; x < w; x++, i += 4) {
      const u = (x + 0.5) / w;
      c[0] = base[0]; c[1] = base[1]; c[2] = base[2];
      for (const f of layers) f(c, u, v);
      if (!dark) toPaper(c, base[0]);
      put(d, i, c, NOISE[(x * 31 + y * 57) % 997] * 1.5);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// Una portada ya desenfocada (los píxeles de makeBackdrop), como fondo. Por encima de la pantalla sigue en espejo.
export function paintCover(img, dark, { lead = 0 } = {}) {
  const { width: w, height: h } = img;
  const up = Math.round(h * lead);
  const canvas = Object.assign(canvasOf(w, h + up), { lead });
  const ctx = canvas.getContext('2d');
  const out = ctx.createImageData(w, h + up);
  const c = [0, 0, 0];
  for (let i = 0; i < out.data.length; i += 4) {
    const y = Math.floor(i / 4 / w) - up;
    const j = ((y < 0 ? -y - 1 : y) * w + ((i / 4) % w)) * 4;
    set(c, labOf(img.data[j], img.data[j + 1], img.data[j + 2]));
    if (dark) { c[1] *= 1.12; c[2] *= 1.12; } else toPaper(c, 0.2);
    put(out.data, i, c, NOISE[i % 997] * 1.5);
  }
  ctx.putImageData(out, 0, 0);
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
