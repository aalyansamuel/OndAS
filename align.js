// align.js — Pone cada palabra de la letra en el momento en que se canta, escuchando la canción.
// 1) Se separa la voz de la música. 2) Una red pequeña dice qué sonido se oye en cada instante. 3) Se busca el mejor encaje
// con la letra, que puede saltarse líneas o repetirlas (remixes, versiones recortadas). Aquí está el cálculo, sin la red.
export const RATE = 22050;          // frecuencia de la voz separada
export const STEP = 768 / RATE;     // segundos por fotograma de la red (≈ 0,035)
const BLANK = 71;
const SPACE = 69;

// ───────────────────────── Transformada de Fourier ─────────────────────────
class FFT {
  constructor(n) {
    this.n = n;
    this.cos = new Float32Array(n / 2);
    this.sin = new Float32Array(n / 2);
    for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos((2 * Math.PI * i) / n); this.sin[i] = Math.sin((2 * Math.PI * i) / n); }
    const bits = Math.log2(n);
    this.rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); this.rev[i] = r; }
  }

  // En el sitio. inverse no divide entre n.
  run(re, im, inverse = false) {
    const { n, cos, sin, rev } = this;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    const sg = inverse ? 1 : -1;
    for (let i = 0; i < n; i += 2) { const a = re[i]; const b = im[i]; const c = re[i + 1]; const d = im[i + 1]; re[i] = a + c; im[i] = b + d; re[i + 1] = a - c; im[i + 1] = b - d; }
    for (let size = 4; size <= n; size *= 2) {
      const half = size >> 1;
      const step = n / size;
      for (let k = 0, tw = 0; k < half; k++, tw += step) {
        const wr = cos[tw];
        const wi = sg * sin[tw];
        for (let i = k; i < n; i += size) {
          const j = i + half;
          const xr = re[j] * wr - im[j] * wi;
          const xi = re[j] * wi + im[j] * wr;
          re[j] = re[i] - xr; im[j] = im[i] - xi;
          re[i] += xr; im[i] += xi;
        }
      }
    }
  }
}
const hann = (n) => Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));

// ───────────────────────── Separar la voz ─────────────────────────
// La red (Spleeter) mira trozos de 512 fotogramas de 1024 frecuencias y dice qué parte de cada una es voz.
const N = 4096; const HOP = 1024; const BINS = 1024; const FRAMES = 512;
const TOP = Math.floor((8000 / 44100) * N); // la red de los sonidos se entrenó sin nada por encima de 8 kHz

// La canción se hace por trozos sueltos (512 fotogramas, unos 12 s), en cualquier orden y en el hilo que sea.
const count = (len) => Math.ceil(len / HOP) + 1; // fotogramas de la canción
const pieceEnd = (len, c) => Math.min(count(len), (c + 1) * FRAMES);
const pieces = (len) => Math.ceil(count(len) / FRAMES);
const pieceSpan = (len, c) => [Math.max(0, c * FRAMES * HOP - N / 2), Math.min(len, pieceEnd(len, c) * HOP + N / 2)]; // muestras que necesita

export class Splitter {
  constructor() {
    this.win = hann(N);
    this.win2 = hann(N / 2);
    this.big = new FFT(N);
    this.small = new FFT(N / 2);
    this.a = [new Float32Array(N), new Float32Array(N)];
    this.b = [new Float32Array(N / 2), new Float32Array(N / 2)];
    this.mag = new Float32Array(2 * FRAMES * BINS);
    this.spec = new Float32Array(4 * FRAMES * (TOP + 1)); // por fotograma: Lr, Li, Rr, Ri de cada frecuencia que se usa
  }

  // Las muestras que hacen falta para el trozo c: [desde, hasta).
  span(len, c) { return pieceSpan(len, c); }

  // La voz del trozo c, en un canal a 22.050 Hz, y dónde va. mask(Float32Array de 2×512×1024 con el sonido) → Promise de otro igual
  // con la parte que es voz (0–1).
  async run(len, c, [left, right], mask) {
    const { win, win2, big, small, mag, spec } = this;
    const [re, im] = this.a; const [sr, si] = this.b;
    const n = pieceEnd(len, c) - c * FRAMES;
    const [base] = pieceSpan(len, c);
    mag.fill(0);
    for (let f = 0; f < n; f++) {
      const from = (c * FRAMES + f) * HOP - N / 2 - base;
      for (let i = 0; i < N; i++) { const at = from + i; const inside = at >= 0 && at < left.length; re[i] = inside ? left[at] * win[i] : 0; im[i] = inside ? right[at] * win[i] : 0; }
      big.run(re, im); // los dos canales a la vez: uno en la parte real y otro en la imaginaria
      const m = f * BINS; const s = f * 4 * (TOP + 1);
      for (let k = 0; k < BINS; k++) {
        const j = (N - k) % N;
        const lr = 0.5 * (re[k] + re[j]); const li = 0.5 * (im[k] - im[j]);
        const rr = 0.5 * (im[k] + im[j]); const ri = 0.5 * (re[j] - re[k]);
        mag[m + k] = Math.hypot(lr, li);
        mag[FRAMES * BINS + m + k] = Math.hypot(rr, ri);
        if (k <= TOP) { spec[s + 4 * k] = lr; spec[s + 4 * k + 1] = li; spec[s + 4 * k + 2] = rr; spec[s + 4 * k + 3] = ri; }
      }
    }
    const part = await mask(mag);
    const out = new Float32Array(((n - 1) * HOP + N) / 2);
    for (let f = 0; f < n; f += 2) { // dos fotogramas por transformada
      sr.fill(0); si.fill(0);
      for (let g = 0; g < 2 && f + g < n; g++) {
        const m = (f + g) * BINS; const s = (f + g) * 4 * (TOP + 1);
        for (let k = 1; k <= TOP; k++) {
          const a = part[m + k]; const b = part[FRAMES * BINS + m + k];
          const xr = 0.5 * (a * spec[s + 4 * k] + b * spec[s + 4 * k + 2]);
          const xi = 0.5 * (a * spec[s + 4 * k + 1] + b * spec[s + 4 * k + 3]);
          const j = N / 2 - k;
          if (!g) { sr[k] += xr; si[k] += xi; sr[j] += xr; si[j] -= xi; } else { sr[k] -= xi; si[k] += xr; sr[j] += xi; si[j] += xr; }
        }
      }
      small.run(sr, si, true);
      for (let g = 0; g < 2 && f + g < n; g++) {
        const to = ((f + g) * HOP) / 2;
        const src = g ? si : sr;
        for (let i = 0; i < N / 2; i++) out[to + i] += src[i] * win2[i];
      }
    }
    const scale = 1 / (N * 1.5); // inversa sin dividir y ventanas solapadas a un cuarto
    for (let i = 0; i < out.length; i++) out[i] *= scale;
    return { at: (c * FRAMES * HOP - N / 2) / 2, out };
  }
}

// Reparte n trozos entre dos hilos. own(c) → Promise con lo hecho, que se da a put. mate, si lo hay, es el otro hilo:
// { ready, do(c) → Promise, drop(c) }. Este empieza por delante y aquel por detrás, siempre con dos trozos más esperando, porque
// mientras este calcula no puede atenderle. Cuando ya no queda nada por repartir, este hace los que el otro no ha empezado o
// los que se le resisten: así, si el otro va lento o se cae, no hay que esperarle.
// onStep(hecho, de 0 a 1) puede ser asíncrona, y si falla se deja todo.
export async function share(n, own, mate, put, onStep = null) {
  let a = 0; let b = n; let done = 0; let over = false; let halt = null;
  let slow = 1000; // lo que tarda este hilo en un trozo
  let wake = () => {};
  const got = new Uint8Array(n);
  const mine = new Set(); // los que ha acabado haciendo este
  let away = [];          // los que tiene el otro, por orden
  const keep = async (x, c) => {
    if (over || got[c] || !x) return;
    got[c] = 1;
    done++;
    put(x, c);
    await onStep?.(done / n);
  };
  const theirs = async () => {
    await mate.ready;
    while (!over && a < b) {
      const c = --b;
      away.push(c);
      const x = await mate.do(c);
      away = away.filter((y) => y !== c);
      await keep(x, c);
      wake();
    }
  };
  const lost = (e) => { if (e.code === 'stop') halt = e; else mate = null; wake(); };
  if (mate) for (let i = 0; i < 3; i++) theirs().catch(lost);
  try {
    if (mate) await new Promise((r) => { setTimeout(r, 0); }); // lo suyo, por delante: luego este hilo estará ocupado
    while (done < n) {
      if (halt) throw halt;
      let c = a < b ? a++ : -1;
      if (c < 0) {
        const left = away.filter((y) => !got[y] && !mine.has(y));
        c = left.pop();
        if (mate && !left.length) { // es el que está haciendo ahora mismo: se le da un poco más
          await new Promise((r) => { wake = r; setTimeout(r, slow); });
          if (halt || got[c] || !away.includes(c)) continue;
        }
        if (c == null) throw new Error('Falta un trozo');
        mine.add(c);
        mate?.drop(c);
      }
      const t = performance.now();
      const x = await own(c);
      slow = performance.now() - t;
      await keep(x, c);
    }
  } finally {
    over = true;
    away.forEach((c) => mate?.drop(c));
  }
}

// len: muestras de la canción, a 44.100 Hz. read(a, b) → Promise de [izquierdo, derecho] con las muestras de a hasta b: se piden
// por trozos para no tener dos veces la canción en memoria. mask: ver Splitter. mate: ver share. Devuelve la voz en
// un canal, a 22.050 Hz.
export async function isolate(len, read, mask, onStep = null, mate = null) {
  const voice = new Float32Array(Math.ceil(len / 2) + N);
  const own = new Splitter();
  const get = (c) => read(...own.span(len, c));
  await share(pieces(len), async (c) => own.run(len, c, await get(c), mask), mate,
    ({ at, out }) => { for (let i = Math.max(0, -at); i < out.length; i++) voice[at + i] += out[i]; }, onStep);
  return voice.subarray(0, Math.ceil(len / 2));
}

// ───────────────────────── Lo que oye la red ─────────────────────────
const MELS = 128; const WIN = 512; const MHOP = 256;
const bank = (() => { // triángulos en la escala mel (HTK), como en su entrenamiento
  const mel = (h) => 2595 * Math.log10(1 + h / 700);
  const top = mel(RATE / 2);
  const pts = Array.from({ length: MELS + 2 }, (_, i) => 700 * (10 ** ((top * i) / (MELS + 1) / 2595) - 1));
  return Array.from({ length: MELS }, (_, m) => {
    const w = [];
    for (let k = 0; k <= WIN / 2; k++) {
      const f = (k * RATE) / WIN;
      const v = Math.min((f - pts[m]) / (pts[m + 1] - pts[m]), (pts[m + 2] - f) / (pts[m + 2] - pts[m + 1]));
      if (v > 0) w.push([k, v]);
    }
    return w;
  });
})();
export const melFrames = (n) => 1 + Math.floor(n / MHOP);
// Fotogramas [from, to) → Float32Array de 128×(to-from), por bandas. Fuera de la canción, ceros. Puede bastar con un trozo de la
// voz (melSpan): base es dónde empieza y len, lo que mide la voz entera.
export const melSpan = (from, to, len) => [Math.max(0, from * MHOP - WIN), Math.min(len, to * MHOP + WIN)];
export function melOf(voice, from, to, base = 0, len = voice.length) {
  const n = to - from; const total = melFrames(len);
  const out = new Float32Array(MELS * n);
  const fft = melOf.fft ||= new FFT(WIN); const win = melOf.win ||= hann(WIN);
  const re = new Float32Array(WIN); const im = new Float32Array(WIN); const pow = [new Float32Array(WIN / 2 + 1), new Float32Array(WIN / 2 + 1)];
  const last = len - 1;
  const at = (i) => voice[(i < 0 ? Math.min(-i, last) : i > last ? Math.max(0, 2 * last - i) : i) - base];
  for (let f = 0; f < n; f += 2) {
    const a = (from + f) * MHOP - WIN / 2;
    for (let i = 0; i < WIN; i++) { re[i] = at(a + i) * win[i]; im[i] = at(a + MHOP + i) * win[i]; }
    fft.run(re, im);
    for (let k = 0; k <= WIN / 2; k++) {
      const j = (WIN - k) % WIN;
      pow[0][k] = 0.25 * ((re[k] + re[j]) ** 2 + (im[k] - im[j]) ** 2);
      pow[1][k] = 0.25 * ((im[k] + im[j]) ** 2 + (re[j] - re[k]) ** 2);
    }
    for (let g = 0; g < 2 && f + g < n; g++) {
      if (from + f + g < 0 || from + f + g >= total) continue;
      for (let m = 0; m < MELS; m++) { let s = 0; for (const [k, v] of bank[m]) s += v * pow[g][k]; out[m * n + f + g] = s; }
    }
  }
  return out;
}

// ───────────────────────── Encajar la letra ─────────────────────────
// logp: por fotograma, 72 logaritmos (70 sonidos, desconocido y «nada»). lines: por línea, sus sonidos con SPACE entre palabras.
// Cada línea se recorre en orden. Al acabar una se pasa a la siguiente o, pagando `jump`, a cualquier otra. `bonus` premia cada
// sonido encajado: sin él saldría a cuenta callarse. Entre líneas se admite voz que no está en la letra (`other`).
// Devuelve las líneas en el orden en que suenan: [{ i, on: [primer fotograma de cada sonido], end, fit }].
export function fitLines(logp, lines, { jump = 40, bonus = 5, other = 2, strict = false } = {}) {
  const T = logp.length / 72;
  const L = lines.length;
  const first = new Int32Array(L); const last = new Int32Array(L);
  let S = 0;
  lines.forEach((l, i) => { first[i] = S; S += 2 * l.length + 1; last[i] = S - 1; });
  const sym = new Uint8Array(S).fill(BLANK);
  const own = new Int32Array(S);
  const twin = new Uint8Array(S); // el mismo sonido dos veces seguidas: hay que pasar por el silencio
  lines.forEach((l, i) => {
    own.fill(i, first[i], last[i] + 1);
    l.forEach((s, k) => { sym[first[i] + 2 * k + 1] = s; if (k && l[k - 1] === s) twin[first[i] + 2 * k + 1] = 1; });
  });
  const LOW = -1e9;
  const FLOOR = Math.log(1e-10);
  let a = new Float32Array(S).fill(LOW);
  let b = new Float32Array(S);
  const back = new Uint8Array(Math.ceil((T * S) / 4)); // de dónde se viene: 0 mismo sitio, 1 uno atrás, 2 dos atrás, 3 otra línea
  const from = new Int32Array(T);               // mejor línea acabada, para los saltos
  const inOrder = new Uint8Array(T * L);        // ¿se entró en la línea desde la anterior?
  const closed = new Uint8Array(T * L);         // ¿la línea acababa en silencio?
  const cost = strict ? 1e6 : jump;
  const em = new Float32Array(72);
  const ends = new Float32Array(L);
  for (let t = 0; t < T; t++) {
    let best = LOW;
    for (let s = 0; s < 72; s++) { const v = logp[t * 72 + s]; em[s] = v > FLOOR ? v : FLOOR; if (em[s] > best) best = em[s]; }
    const quiet = Math.max(em[BLANK], best - other);
    let top = LOW; let topAt = 0;
    if (t) for (let i = 0; i < L; i++) {
      const e = last[i]; const shut = a[e] >= a[e - 1];
      ends[i] = shut ? a[e] : a[e - 1];
      closed[t * L + i] = shut ? 1 : 0;
      if (ends[i] > top) { top = ends[i]; topAt = i; }
    }
    from[t] = topAt;
    for (let i = 0; i < L; i++) {
      let enter;
      if (!t) enter = i ? -cost : 0;
      else {
        const prev = i ? ends[i - 1] : LOW; const jumped = top - cost;
        enter = prev >= jumped ? prev : jumped;
        inOrder[t * L + i] = prev >= jumped ? 1 : 0;
      }
      const lo = first[i]; const hi = last[i];
      for (let y = lo; y <= hi; y++) {
        const sound = (y - lo) & 1;
        let v = a[y]; let q = 0;
        if (y > lo) {
          const g = a[y - 1] + (sound ? bonus : 0);
          if (g > v) { v = g; q = 1; }
          if (sound && y > lo + 1 && !twin[y]) { const h = a[y - 2] + bonus; if (h > v) { v = h; q = 2; } }
        }
        if (y <= lo + 1) { const h = enter + (sound ? bonus : 0); if (h > v) { v = h; q = 3; } }
        b[y] = v + (sound ? em[sym[y]] : y === lo || y === hi ? quiet : em[BLANK]);
        if (q) { const k = t * S + y; back[k >> 2] |= q << ((k & 3) * 2); }
      }
    }
    const c = a; a = b; b = c;
  }
  let y = 0; let score = LOW;
  for (let i = 0; i < L; i++) for (const e of [last[i], last[i] - 1]) { const v = a[e] - (i < L - 1 ? cost : 0); if (v > score) { score = v; y = e; } }
  // Vuelta atrás.
  const out = [];
  let on = null; let fit = null; let end = -1;
  const close = (i) => {
    if (end >= 0) { let s = 0; let n = 0; lines[i].forEach((p, k) => { if (p !== SPACE) { s += fit[k]; n++; } }); out.push({ i, on: Array.from(on), end, fit: n ? s / n : 0 }); }
    on = null; end = -1;
  };
  for (let t = T - 1; t >= 0; t--) {
    const i = own[y]; const lo = first[i];
    if (!on) { on = new Int32Array(lines[i].length).fill(-1); fit = new Float32Array(lines[i].length); end = -1; }
    if ((y - lo) & 1) { const k = (y - lo) >> 1; on[k] = t; const p = Math.exp(logp[t * 72 + sym[y]]); if (p > fit[k]) fit[k] = p; if (end < 0) end = t; }
    const k = t * S + y;
    const q = (back[k >> 2] >> ((k & 3) * 2)) & 3;
    if (q === 3) {
      close(i);
      if (!t) break;
      const j = inOrder[t * L + i] ? i - 1 : from[t];
      y = closed[t * L + j] ? last[j] : last[j] - 1;
    } else y -= q;
    if (!t && q !== 3) close(i);
  }
  return { lines: out.reverse(), score: score / T };
}

// ───────────────────────── Con los tiempos que ya traía la letra ─────────────────────────
// La letra de internet suele traer los tiempos de otra versión: van desplazados, pero la distancia entre líneas es buena.
// Se busca cuánto hay que moverla en cada tramo de la canción y con eso se corrigen las líneas mal encajadas y se ponen las
// que faltan. sung: [{ i, t, end, fit, w }] en el orden en que suenan. times: segundo de cada línea en la letra original.
const median = (x) => { const s = [...x].sort((p, q) => p - q); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0; };

// Cuánto más rápida o lenta es esta versión (1 = igual), mirando pares de líneas separadas.
export function speedOf(sung, times) {
  const r = [];
  for (let a = 0; a < sung.length; a++) for (let b = a + 3; b < Math.min(sung.length, a + 14); b++) {
    const dx = times[sung[b].i] - times[sung[a].i];
    if (dx > 8 && sung[b].i - sung[a].i === b - a) r.push((sung[b].t - sung[a].t) / dx);
  }
  if (r.length < 12) return 1;
  const m = median(r);
  const spread = median(r.map((x) => Math.abs(x - m)));
  return Math.abs(m - 1) > 0.012 && spread < 0.05 && m > 0.6 && m < 1.7 ? m : 1;
}

export function shifts(sung, at) { // desplazamiento de cada línea cantada, a tramos
  const d = sung.map((s) => s.t - at[s.i]);
  const K = d.length;
  const C = [...new Set(d.map((x) => Math.round(x * 10) / 10))];
  const cost = (k, D) => Math.min(Math.abs(d[k] - D) / 0.35, 3) * (0.35 + sung[k].fit);
  let prev = C.map((D) => cost(0, D));
  const back = [];
  for (let k = 1; k < K; k++) {
    const now = new Array(C.length); const from = new Array(C.length);
    let best = 0; for (let c = 1; c < C.length; c++) if (prev[c] < prev[best]) best = c;
    for (let c = 0; c < C.length; c++) {
      let v = prev[c]; let q = c;
      if (prev[best] + 2.6 < v) { v = prev[best] + 2.6; q = best; }
      now[c] = v + cost(k, C[c]); from[c] = q;
    }
    back.push(from); prev = now;
  }
  let c = 0; for (let x = 1; x < C.length; x++) if (prev[x] < prev[c]) c = x;
  const out = new Array(K);
  for (let k = K - 1; k >= 0; k--) { out[k] = C[c]; if (k) c = back[k - 1][c]; }
  // Dentro de cada tramo se afina con la mediana de lo que tiene cerca.
  return out.map((D, k) => {
    const near = [];
    for (let j = Math.max(0, k - 5); j <= Math.min(K - 1, k + 5); j++) if (out[j] === D && Math.abs(d[j] - D) < 0.7) near.push(d[j]);
    return near.length >= 3 ? median(near) : D;
  });
}

// Una sola línea dentro de una ventana (segundos). Devuelve los inicios de sus sonidos, el final y lo bien que encaja.
function refit(logp, seq, from, to) {
  const T = logp.length / 72;
  const a = Math.max(0, Math.floor(from / STEP)); const b = Math.min(T, Math.ceil(to / STEP));
  if (b - a < seq.length + 2) return null;
  const r = fitLines(logp.subarray(a * 72, b * 72), [seq], { strict: true }).lines[0];
  return r && { on: r.on.map((x) => x + a), end: r.end + a, fit: r.fit };
}

// Tramos con el mismo desplazamiento, solo con las líneas que lo cumplen.
const TOL = 0.9;
function split(sung, at) {
  const D = shifts(sung, at);
  let parts = [];
  sung.forEach((s, k) => {
    let p = parts[parts.length - 1];
    if (!p || Math.abs(p.d - D[k]) > 1) { p = { d: D[k], in: [], w: 0 }; parts.push(p); }
    if (Math.abs(s.t - at[s.i] - D[k]) <= TOL) { p.in.push({ ...s, d: D[k] }); p.w += 0.1 + s.fit; p.d = D[k]; }
  });
  parts = parts.filter((p) => p.in.length);
  // Lo que queda entre dos tramos que casan entre sí, si pesa poco, es un error. Y lo que no tiene casi apoyo, también.
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < parts.length && !again; i++) for (let j = parts.length - 1; j > i + 1 && !again; j--) {
      const a = parts[i]; const b = parts[j];
      if (Math.abs(a.d - b.d) >= 1.5 || parts.slice(i + 1, j).reduce((n, p) => n + p.w, 0) >= 0.6 * Math.max(a.w, b.w)) continue;
      a.in.push(...b.in); a.w += b.w; a.d = b.d;
      parts.splice(i + 1, j - i);
      again = true;
    }
    if (again || parts.length < 2) continue;
    const k = parts.findIndex((p) => p.in.length < 2 || p.w < 0.5);
    if (k < 0) continue;
    parts.splice(k, 1);
    const p = parts[k - 1]; const q = parts[k];
    if (p && q && Math.abs(p.d - q.d) < 1.5) { p.in.push(...q.in); p.w += q.w; p.d = q.d; parts.splice(k, 1); }
    again = true;
  }
  return parts;
}

// Junta lo oído con los tiempos de la letra. lines: [{ seq, at }] (at: dónde empieza cada palabra en seq). found: lo que da fitLines.
// speeds: velocidades probables de esta versión (por lo que dura). one: dura lo mismo, así que seguramente no tiene cortes.
// Devuelve { lines: [{ i, t, end, w: [segundo de cada palabra], fit }], speed, parts, share }. share: qué parte de lo oído cuadra
// con esos tiempos.
export function settle(logp, lines, found, times, { speeds = [], one = false } = {}) {
  const dur = (logp.length / 72) * STEP;
  const sec = (r, i) => ({ i, t: r.on[0] * STEP, end: r.end * STEP, w: lines[i].at.map((k) => r.on[k] * STEP), fit: r.fit, ok: true });
  const sung = found.map((r) => sec(r, r.i));
  const alone = { lines: sung, speed: 1, parts: 1, share: 0 };
  if (!times || sung.length < 4) return alone;
  const total = sung.reduce((n, s) => n + 0.1 + s.fit, 0);
  // Un estribillo repetido suena igual todas las veces: cuál de ellas es se sabe por la hora, mirando la línea única más cercana.
  // Se prueba de las dos maneras y se queda la que mejor cuadra.
  const twins = new Map();
  lines.forEach((l, i) => { const k = l.seq.join(); if (twins.has(k)) twins.get(k).push(i); else twins.set(k, [i]); });
  const twinsOf = (i) => twins.get(lines[i].seq.join());
  const only = sung.filter((s) => twinsOf(s.i).length === 1);
  const sorted = (a) => (only.length < 3 ? sung : sung.map((s, k) => {
    const all = twinsOf(s.i);
    if (all.length < 2) return s;
    const u = only.reduce((x, y) => (Math.abs(y.t - s.t) < Math.abs(x.t - s.t) ? y : x));
    const off = (j) => Math.abs(s.t - a[j] - (u.t - a[u.i]));
    const j = all.reduce((x, y) => (off(y) < off(x) ? y : x));
    return j === s.i ? s : sec(found[k], j);
  }));
  let speed = 1; let at = times; let parts = []; let mark = -1; let heard = sung;
  for (const v of new Set([1, speedOf(sung, times), ...speeds])) {
    const a = times.map((t) => t * v);
    for (const list of [sung, sorted(a)]) {
      const p = split(list, a);
      const got = p.reduce((n, x) => n + x.w, 0) / total - 0.06 * (p.length - 1);
      if (got > mark + 0.02) { mark = got; speed = v; at = a; parts = p; heard = list; }
    }
  }
  if (one && parts.length > 1) { // dura lo mismo: si casi toda la letra casa con un solo tramo, los demás son errores
    const main = parts.reduce((x, y) => (y.w > x.w ? y : x));
    const rest = heard.filter((s) => Math.abs(s.t - at[s.i] - main.d) <= 1.2).map((s) => ({ ...s, d: main.d }));
    if (main.w > 0.85 * parts.reduce((n, x) => n + x.w, 0)) parts = [{ ...main, in: rest }];
  }
  if (!parts.length) return alone;
  const span = (i) => Math.min(4, Math.max(0.6, i + 1 < at.length ? at[i + 1] - at[i] : 3)); // lo que dura una línea, más o menos
  const out = [];
  parts.forEach((p, n) => {
    const byLine = new Map();
    for (const s of p.in) { const o = byLine.get(s.i); if (!o || Math.abs(s.t - at[s.i] - s.d) < Math.abs(o.t - at[o.i] - o.d)) byLine.set(s.i, s); }
    const ids = [...byLine.keys()].sort((x, y) => x - y);
    const shiftOf = (i) => { let best = ids[0]; for (const x of ids) if (Math.abs(x - i) < Math.abs(best - i)) best = x; return byLine.get(best).d; };
    let lo = ids[0]; let hi = ids[ids.length - 1];
    const before = out.length ? out[out.length - 1].end : -0.3;
    const next = parts[n + 1]; const after = next ? Math.min(...next.in.map((s) => s.t)) : dur + 0.5;
    while (lo > 0 && at[lo - 1] + shiftOf(lo - 1) > before - 0.1) lo--;
    while (hi < at.length - 1 && at[hi + 1] + shiftOf(hi + 1) + (next ? span(hi + 1) : 0.2) < after) hi++;
    const edge = (i) => next && i > ids[ids.length - 1]; // más allá de lo oído, con otro tramo detrás: solo si se oye
    let list = [];
    for (let i = lo; i <= hi; i++) {
      const s = byLine.get(i);
      list.push(s ? { ...s } : { i, t: Math.max(0, at[i] + shiftOf(i)), ok: false, weak: edge(i) || (n > 0 && i < ids[0]) });
    }
    // Las que faltan o estaban mal se buscan cerca de donde les toca.
    list = list.filter((s, k) => {
      if (s.ok) return true;
      const prev = k ? list[k - 1] : null; const nx = list.slice(k + 1).find((x) => x.ok);
      const from = Math.max(0, s.t - 1, prev ? Math.max(prev.t + 0.2, (prev.end ?? prev.t) - 0.4) : 0);
      const to = Math.min(dur, s.t + span(s.i) + 1, nx ? nx.t + 0.15 : dur);
      const r = to - from > 0.3 ? refit(logp, lines[s.i].seq, from, to) : null;
      if (r && r.fit > 0.1 && Math.abs(r.on[0] * STEP - s.t) < 1.1) { Object.assign(s, sec(r, s.i)); return true; }
      if (s.weak) return false;
      const len = Math.min(span(s.i) * 0.9, 0.25 + lines[s.i].seq.length * 0.085); // no se oye bien: a su hora y con las palabras repartidas
      s.w = lines[s.i].at.map((x) => s.t + (len * x) / lines[s.i].seq.length);
      s.end = s.t + len; s.fit = 0; s.ok = true;
      return true;
    });
    // Más de tres líneas seguidas sin oírse al principio o al final, cuando las demás se oyen bien: en esta versión esa parte
    // no se canta.
    if (!one && median(p.in.map((s) => s.fit)) > 0.13) for (const back of [false, true]) {
      if (back) list.reverse();
      const k = list.findIndex((s) => s.fit > 0);
      if (k > 3) list = list.slice(k);
      if (back) list.reverse();
    }
    out.push(...list);
  });
  out.sort((x, y) => x.t - y.t);
  return { lines: out, speed, parts: parts.length, share: parts.reduce((n, p) => n + p.w, 0) / total };
}

// La voz a otra velocidad (0,8 = estaba al 80 %: se acelera hasta su ritmo y su tono de siempre).
export function retime(voice, speed) {
  const n = Math.floor(voice.length * speed); const out = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / speed; const k = Math.floor(x); const f = x - k; out[i] = voice[k] * (1 - f) + (voice[k + 1] || 0) * f; }
  return out;
}
