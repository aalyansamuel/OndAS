// aac.js — Convierte sonido sin comprimir en AAC, que es lo que lleva dentro un vídeo MP4 y lo que entiende cualquier móvil.
//
// Los navegadores saben leer AAC, pero no todos saben hacerlo: el iPhone, solo desde iOS 26. Así funciona igual en todos. Es un AAC-LC sencillo y a
// buena calidad (unos 200 kbps): cada trozo de 1024 muestras se pasa a frecuencias, se mira cuánto ruido tapa la propia música en cada franja y se
// redondea hasta ahí. No hace falta que ocupe poco: es para trozos de medio minuto.

import { BOOKS, DELTAS, spell, bandsFor, AAC_HZ } from './level.js';

const N = 1024;        // lo que avanza cada trama
const OFFSET = 100;    // el cero de los volúmenes de franja, según la norma

// ───────────────────────── Tablas ─────────────────────────
// Los largos de los códigos están en level.js. Aquí, a qué valor corresponde cada uno, en el mismo orden: dos cifras en base 36 por valor.

const ORDER = [
  '141v0d131d1511170v1m0m121a0y162410040s1s1c0g181y0w1g1e0a1w0c1u0e0u210j1p1f1b0z0x1j1t190p0f070t1n1l0l010r1h1x250n270509231r0b030h1z1o0k0o1k2808200600221q0q0i021i26',
  '141v0d1511130v171d0y0m1a161c120c1m1s04101y1w0w0g1e0s0e0u0a241g181u1b1t0j0x1p231z0p0t270f010b1j211n0l070h05030r1x1r191h0n091f1l0z251o0k1k000o0q28061q0i08201i022226',
  '000r01090310040c0a0u0d0s13140v111i02051r1c070g190e1u060l0f0i0b1l1d0m16171a0x0y0j1v151s0w080h231f0t1j0p201g121m18240o0n0z211x260q271y1e1h0k1o1b1p1w1t28251z1n1k221q',
  '140d11130v0r1000040u0s0c010a03091v171d151u1s1c1m0g0e160m0w1a120y1r1l191j0b0l050f0j0t070x1i020i061g241y181e1w1f231x0p0h210n1p0z271b1n1t1h1z250o20081o0k1k280q26221q',
  '140v1d15131c0w0u1e0m161m120l1n0t1f0n1l0x1b0d1v11170c1g1w0s0e1u1a0y0o1o0k1k0b1t0p1j1x1p0f0j100425240318230r1h0z05191s0a0g0q02261i1q1y060i221r01071z0h27210920082800',
  '141d13150v1e0w1c0u1l1n0n0l0m0x1m1b1f120t161k0o0k1o0e1w1u0y0c1g1a0s1v0d11171x0b0p1p1t1j0j0f1y1s0a0g190r2505031h230z1006021q0i0426220q241i18090h1r211z27070128080020',
  '000801090h0a0g020p0b0i0o030j0q0c0x0d150r0k040w0y0l16051d140e0z0t0s170m1e0f0u061c101l111m181f0n1n1g19120v1k071h1a1o131b1p1q1i1j1r',
  '090h080a010i000g020p0b0q0j0r0x0c0y0k0o030z0s16150l0d170t101804110w0m1e1d0e0u1f19141g05121l1m0n1h1n0f1a0v1i1o1c13061p1q1j1b1k071r',
  '000d010e0r0f0q02140s0g13030t150h1h0u0i1i16041g1u0v0j171v271j050w1t0k180l2x1k1w282k062y0y190x1l3a0m2l261x292z073b1b1m1a083n2a0z1y2w2j2m3o3c300n2n2b1z1o1n1c402139313p1009413d2c4d1p320o3e3q202o110p4e421d222d33430a2p4f3m3r1q2e123f3g1r3z2f1e23342r4h1f442q4g453s1s2s240b4i2g4c3t252t3h0c46353i3u2u4j2h37472v2i363v383j3k3l3x4l3w484k494m4n3y4a4b4o',
  '0e0f0r0s0d010g15140t160q020u1i0h1h001j1713031k0v1v0i1u1w181x1l280w291g27040j191y2a1m2b2l1a0x1z2y2m1t2k052x0k2z2n1n0y2c2o0l1b301o2031212p2d3b262e3c1c3a0z06323d1p3o0m2q333e2r3p223q103n1d3f2f2w1q2j412s423s0n403g07343r1e2335440843112t2g3t1r0o4e3h4f45244g464h1f2h393u3m4d091s3i4i12363j0p474j2u252i3v374k0a2v3z3w48490b4a3k3x4c384l3y3l4b4n0c4m4o',
  '000i800h010z0j100k1g1h0y11021i1x0l1y121z1j1f032e2f13200m2g1k2h212w142v2x1l0n2c1v7p7n7o2y7q1w22041e2i2t7r7m7s153d1m2z2j3a7u3e3c7t3r0x0o237v3f7w487l304p162k567x3v3u1n2d7y5n3g24313h053w7z640p3t722l6l1o3x3i173y4b4c7j25322u4d2m3z3j0q4t064s4a4e26184f1p334u404v4g5a0r3b4w3k1q2n4r2759673468197k2o5c5b4h3l410g29071s5d66695r1b6a42354y4x6o5s0s28581r0u5q3m1t2p2q6q2a5e6p5t6b5u3s5f1a4i6r375075434j6s4z2r5g6n1c360t6d086c3n5v3o765p381d78770v4k2b6t456e442s1u515h5w797a46743p49094m4l5x6u536v5y393q4n7b5i5l0w52546g6f5k5j476x6h617c6w4q5z4o0a605762556i0d6y7d7e5m6z650b6j7f7g636m706k5o710e0c7h730f7i',
];
const SHAPE = [[4, 1, 1], [4, 1, 1], [4, 2, 0], [4, 2, 0], [2, 4, 1], [2, 4, 1], [2, 7, 0], [2, 7, 0], [2, 12, 0], [2, 12, 0], [2, 16, 0]]; // de cuántos en cuántos van, el mayor y si llevan el signo dentro

let kit = null;
function tools() {
  if (kit) return kit;
  // Los códigos se reparten por orden: el primero es el cero, y al alargarse se les añaden ceros por detrás.
  const codes = (lens) => { let c = 0; return lens.map((len, i) => { if (i) c = (c + 1) << (len - lens[i - 1]); return c; }); };
  const books = BOOKS.map(([s], b) => {
    const [dim, top, signed] = SHAPE[b];
    const lens = spell(s);
    const all = codes(lens);
    const len = new Uint8Array(lens.length);
    const code = new Uint16Array(lens.length);
    lens.forEach((l, i) => { const v = parseInt(ORDER[b].slice(i * 2, i * 2 + 2), 36); len[v] = l; code[v] = all[i]; });
    return { dim, top, signed, base: signed ? top * 2 + 1 : top + 1, len, code };
  });
  const lens = spell(DELTAS[0]);
  const all = codes(lens);
  const step = { len: new Uint8Array(121), code: new Uint32Array(121) };
  DELTAS[1].forEach((v, i) => { step.len[v + 60] = lens[i]; step.code[v + 60] = all[i]; });
  // La ventana y los giros para pasar a frecuencias.
  const win = Float64Array.from({ length: N * 2 }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / (N * 2)));
  const half = N / 2;
  const [tc, ts] = [new Float64Array(half), new Float64Array(half)];
  for (let i = 0; i < half; i++) { const a = (-Math.PI * (4 * i + 1)) / (4 * N); tc[i] = Math.cos(a); ts[i] = Math.sin(a); }
  const [fc, fs] = [new Float64Array(half / 2), new Float64Array(half / 2)];
  for (let i = 0; i < half / 2; i++) { fc[i] = Math.cos((-2 * Math.PI * i) / half); fs[i] = Math.sin((-2 * Math.PI * i) / half); }
  const flip = new Uint16Array(half);
  const deep = Math.log2(half);
  for (let i = 0; i < half; i++) { let r = 0; for (let k = 0; k < deep; k++) r |= ((i >> k) & 1) << (deep - 1 - k); flip[i] = r; }
  return (kit = { books, step, win, tc, ts, fc, fs, flip, re: new Float64Array(half), im: new Float64Array(half), u: new Float64Array(N) });
}

// ───────────────────────── A frecuencias (MDCT) ─────────────────────────

// x: 2048 muestras, ya con su ventana. out: 1024 valores.
function toBands(x, out) {
  const { tc, ts, fc, fs, flip, re, im, u } = tools();
  const h = N / 2;
  for (let n = 0; n < h; n++) { // las dos mitades se doblan una sobre otra
    u[n] = -x[3 * h - 1 - n] - x[3 * h + n];
    u[n + h] = x[n] - x[N - 1 - n];
  }
  for (let n = 0; n < h; n++) {
    const [a, b] = [u[2 * n], u[N - 1 - 2 * n]];
    const k = flip[n];
    re[k] = a * tc[n] - b * ts[n];
    im[k] = a * ts[n] + b * tc[n];
  }
  for (let size = 2; size <= h; size *= 2) {
    const [mid, jump] = [size / 2, h / size];
    for (let i = 0; i < h; i += size) {
      for (let k = 0, w = 0; k < mid; k++, w += jump) {
        const [p, q] = [i + k, i + k + mid];
        const xr = re[q] * fc[w] - im[q] * fs[w];
        const xi = re[q] * fs[w] + im[q] * fc[w];
        re[q] = re[p] - xr; im[q] = im[p] - xi;
        re[p] += xr; im[p] += xi;
      }
    }
  }
  for (let k = 0; k < h; k++) {
    out[2 * k] = 2 * (re[k] * tc[k] - im[k] * ts[k]);
    out[N - 1 - 2 * k] = -2 * (re[k] * ts[k] + im[k] * tc[k]);
  }
}

// ───────────────────────── Escribir bits ─────────────────────────

class Bits {
  constructor(size) { this.b = new Uint8Array(size); this.p = 0; }

  put(v, n) {
    while (n > 0) {
      const room = 8 - (this.p & 7);
      const take = Math.min(room, n);
      this.b[this.p >> 3] |= ((v >>> (n - take)) & ((1 << take) - 1)) << (room - take);
      this.p += take;
      n -= take;
    }
  }
}

// ───────────────────────── Un canal ─────────────────────────

const bitsOf = (v) => 31 - Math.clz32(v); // el mayor bit que lleva

// Lo que ocupa una franja con cada tabla que la pueda llevar.
function costs(q, from, to, most, out) {
  const { books } = tools();
  for (let b = 0; b < 11; b++) {
    const { dim, top, signed, base, len } = books[b];
    if (b < 10 && top < most) { out[b] = Infinity; continue; }
    let n = 0;
    for (let i = from; i < to; i += dim) {
      let v = 0;
      for (let k = 0; k < dim; k++) {
        const x = q[i + k];
        if (signed) { v = v * base + x + top; continue; }
        const a = x < 0 ? -x : x;
        if (a) n++; // su signo
        if (b === 10 && a > 15) { n += 2 * bitsOf(a) - 3; v = v * base + 16; } else v = v * base + a;
      }
      n += len[v];
    }
    out[b] = n;
  }
}

// Cuánto ruido se puede meter en cada franja sin que se note. e: su energía.
function hides(e, edges, hz, sharp) {
  const n = e.length;
  const s = new Float64Array(n);
  // Un sonido tapa lo que tiene cerca: bastante hacia los agudos y poco hacia los graves.
  for (let i = 0, run = 0; i < n; i++) { run = Math.max(e[i], run * 0.12); s[i] = run; }
  for (let i = n - 1, run = 0; i >= 0; i--) { run = Math.max(s[i], run * 0.02); s[i] = run; }
  for (let i = 0; i < n; i++) {
    const f = ((edges[i] + edges[i + 1]) / 2) * (hz / (2 * N));
    const db = f < 4500 ? 22 : f < 9000 ? 19.5 : f < 14000 ? 16 : 12;
    s[i] = s[i] * 10 ** (-(db + (sharp ? 7 : 0)) / 10) + (edges[i + 1] - edges[i]) * (f < 12000 ? 6 : 40);
  }
  return s;
}

// Redondea un canal. Devuelve { q, sf: volumen de cada franja, cb: tabla de cada franja, bands: cuántas suenan }.
function shape(X, edges, hz, sharp, extra, top) {
  const n = top;
  const e = new Float64Array(n);
  const root = new Float64Array(N);
  const form = new Float64Array(n);
  const peak = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    for (let i = edges[k]; i < edges[k + 1]; i++) {
      const a = X[i] < 0 ? -X[i] : X[i];
      e[k] += a * a;
      const r = Math.sqrt(a);
      root[i] = r * Math.sqrt(r); // elevado a tres cuartos: así se redondea más lo que suena más fuerte
      form[k] += r;
      if (a > peak[k]) peak[k] = a;
    }
  }
  const room = hides(e, edges, hz, sharp);
  const q = new Int16Array(N);
  const sf = new Int16Array(n);
  const cb = new Uint8Array(n);
  let bands = 0;
  const most = new Uint16Array(n);
  for (let k = 0; k < n; k++) {
    if (e[k] <= room[k] * 1.4 || form[k] <= 0) continue;
    // La fórmula del ruido que mete un redondeo así (3GPP TS 26.403).
    let v = Math.floor(8.8585 * (Math.log10(6.75 * room[k]) - Math.log10(form[k]))) + extra;
    v = Math.max(v, Math.ceil((16 / 3) * Math.log2(Math.max(1e-9, peak[k] ** 0.75 / 8000))), -OFFSET);
    v = Math.min(v, 255 - OFFSET);
    const m = 2 ** ((-3 / 16) * v);
    for (let i = edges[k]; i < edges[k + 1]; i++) {
      const x = Math.floor(root[i] * m + 0.4054);
      if (x > most[k]) most[k] = x;
      q[i] = X[i] < 0 ? -x : x;
    }
    if (!most[k]) continue;
    sf[k] = v + OFFSET;
    bands = k + 1;
  }
  // De una franja a la siguiente el volumen no puede cambiar más de 60.
  for (let k = 0, last = -1; k < bands; k++) { if (!most[k]) continue; if (last >= 0 && Math.abs(sf[k] - last) > 60) return null; last = sf[k]; }
  // Qué tabla le toca a cada franja. Cambiar de tabla cuesta nueve bits: se busca el reparto que ocupa menos en total.
  const cost = [new Float64Array(12), new Float64Array(12)];
  const back = [];
  const each = new Float64Array(11);
  for (let k = 0; k < bands; k++) {
    const [now, was] = [cost[k & 1], cost[1 - (k & 1)]];
    if (most[k]) costs(q, edges[k], edges[k + 1], most[k], each);
    let least = 0;
    if (k) for (let t = 1; t < 12; t++) if (was[t] < was[least]) least = t;
    const from = new Uint8Array(12);
    for (let t = 0; t < 12; t++) {
      const own = !most[k] ? (t ? Infinity : 0) : t ? each[t - 1] : Infinity;
      const [stay, move] = k ? [was[t], was[least] + 9] : [9, 9];
      now[t] = own + Math.min(stay, move);
      from[t] = stay <= move ? t : least;
    }
    back.push(from);
  }
  if (bands) {
    const end = cost[(bands - 1) & 1];
    let t = 0;
    for (let i = 1; i < 12; i++) if (end[i] < end[t]) t = i;
    for (let k = bands - 1; k >= 0; k--) { cb[k] = t; t = back[k][t]; }
  }
  return { q, sf, cb, bands };
}

// info: escribe cómo es la ventana, si no se ha dicho antes para los dos canales a la vez.
function writeChannel(w, { q, sf, cb }, edges, top, info) {
  const { books, step } = tools();
  let last = 0;
  for (let k = 0; k < top; k++) if (cb[k]) { last = sf[k]; break; }
  w.put(last, 8);
  info?.();
  for (let k = 0; k < top;) {
    let n = 1;
    while (k + n < top && cb[k + n] === cb[k]) n++;
    w.put(cb[k], 4);
    let left = n;
    while (left >= 31) { w.put(31, 5); left -= 31; }
    w.put(left, 5);
    k += n;
  }
  for (let k = 0; k < top; k++) if (cb[k]) { const d = sf[k] - last + 60; w.put(step.code[d], step.len[d]); last = sf[k]; }
  w.put(0, 3); // sin pulsos, sin TNS y sin control de ganancia
  for (let k = 0; k < top; k++) {
    if (!cb[k]) continue;
    const { dim, top: high, signed, base, len, code } = books[cb[k] - 1];
    for (let i = edges[k]; i < edges[k + 1]; i += dim) {
      let v = 0;
      for (let j = 0; j < dim; j++) { const x = q[i + j]; v = v * base + (signed ? x + high : Math.min(16, Math.abs(x))); }
      w.put(code[v], len[v]);
      if (signed) continue;
      for (let j = 0; j < dim; j++) if (q[i + j]) w.put(q[i + j] < 0 ? 1 : 0, 1);
      if (cb[k] === 11) {
        for (let j = 0; j < dim; j++) {
          const a = Math.abs(q[i + j]);
          if (a < 16) continue;
          const m = bitsOf(a);
          for (let z = 4; z < m; z++) w.put(1, 1);
          w.put(0, 1);
          w.put(a - (1 << m), m);
        }
      }
    }
  }
}

// ───────────────────────── Todo junto ─────────────────────────

// chans: uno o dos canales, de -1 a 1. Devuelve las tramas, pegadas (data), y lo que ocupa cada una (sizes).
export function encodeAAC(chans, hz, onStep = null) {
  const rate = AAC_HZ.indexOf(hz);
  if (rate < 0) throw new Error('frecuencia');
  const { win } = tools();
  const edges = bandsFor(rate);
  let top = edges.length - 1;
  while (edges[top - 1] * (hz / (2 * N)) > 18500) top--; // lo de más arriba no lo oye casi nadie
  const two = chans.length > 1;
  const frames = Math.ceil(chans[0].length / N);
  const w = new Bits(frames * 768 * chans.length + 64);
  const sizes = new Uint32Array(frames);
  const x = new Float64Array(N * 2);
  const X = chans.map(() => new Float64Array(N));
  const calm = chans.map(() => 0);
  for (let f = 0; f < frames; f++) {
    // Cada trama mira 2048 muestras: las suyas y las mil siguientes. La primera se queda sin la mitad de delante, pero ahí el sonido empieza subiendo.
    const sharp = chans.map((c, i) => {
      let hit = false;
      for (let part = 0; part < 8; part++) {
        let [e, prev] = [0, 0];
        for (let n = 0, p = f * N + N / 2 + part * 128; n < 128; n++, p++) { const v = c[p] || 0; e += (v - prev) ** 2; prev = v; }
        if (e > calm[i] * 10 + 1e-4) hit = true;
        calm[i] = calm[i] * 0.7 + e * 0.3;
      }
      return hit;
    });
    chans.forEach((c, i) => {
      const at = f * N;
      for (let n = 0; n < N * 2; n++) x[n] = (c[at + n] || 0) * win[n] * 32768;
      toBands(x, X[i]);
    });
    const start = w.p;
    for (let extra = 0; ; extra += 2) {
      const parts = X.map((s, i) => shape(s, edges, hz, sharp[i], extra, top));
      if (parts.some((p) => !p)) { if (extra < 40) continue; throw new Error('trama'); }
      const used = Math.max(...parts.map((p) => p.bands));
      w.put(two ? 1 : 0, 3);
      w.put(0, 4);
      const info = () => { w.put(0, 4); w.put(used, 6); w.put(0, 1); }; // una ventana larga, de seno, y cuántas franjas
      if (two) {
        w.put(1, 1);
        info();
        w.put(0, 2);
        parts.forEach((p) => writeChannel(w, p, edges, used));
      } else writeChannel(w, parts[0], edges, used, info);
      w.put(7, 3);
      w.p = (w.p + 7) & ~7;
      if (w.p - start <= 6000 * chans.length) break;
      w.b.fill(0, start >> 3); // demasiado grande: otra vez, redondeando más
      w.p = start;
    }
    sizes[f] = (w.p - start) >> 3;
    if (onStep && !(f & 63)) onStep(f / frames);
  }
  return { data: w.b.slice(0, w.p >> 3), sizes, hz, rate, chans: chans.length };
}
