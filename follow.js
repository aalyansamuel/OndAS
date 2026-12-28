// follow.js — Sigue la letra por la canción: qué línea se canta en cada momento.
// La canción puede ser otra versión (con partes de más, de menos o cambiadas de sitio) y puede entenderse a medias. Por eso no
// basta con encajar la letra de principio a fin: a cada línea se le pone nota en cada instante, y se busca el recorrido por la
// letra que mejor explica todo lo que se oye. Si hay varias letras de la misma canción, el recorrido puede pasar de una a otra.
import { STEP, fitLines } from './align.js';
import { TABLE, WEIGHTS } from './ear.js';

const K = 72;           // 70 sonidos, desconocido y «nada»
const SPACE = 69;
const BLANK = 71;
const B = 3;            // se mira cada tres fotogramas (una décima de segundo)
export const BIN = B * STEP;

// ───────────────────────── Lo que se ha oído ─────────────────────────
// Ocupa unos 40 KB por canción, así que se puede guardar: con otra letra, o cuando esto mejore, no hay que volver a escucharla.

// logp: por fotograma, los 72 logaritmos de la red. voice: la voz separada. → { n, s, v }: cuántos sonidos son posibles en cada
// fotograma, cuáles y con qué fuerza, y lo fuerte que suena la voz en cada décima.
export function pack(logp, voice) {
  const T = logp.length / K;
  const n = new Uint8Array(T);
  const s = [];
  for (let t = 0; t < T; t++) {
    for (let j = 0; j < K; j++) {
      const v = logp[t * K + j];
      if (v > -5.1) { s.push(j, Math.min(255, Math.round(-v * 50))); n[t]++; }
    }
  }
  const v = new Uint8Array(Math.ceil(T / B));
  const hop = Math.round(STEP * 22050) * B;
  for (let b = 0; b < v.length; b++) {
    let e = 0;
    const z = Math.min(voice.length, (b + 1) * hop);
    for (let i = b * hop; i < z; i++) e += voice[i] * voice[i];
    v[b] = Math.max(0, Math.min(255, Math.round((10 * Math.log10(e / hop + 1e-10) + 100) * 2.5)));
  }
  return { n, s: Uint8Array.from(s), v };
}

// Los logaritmos otra vez, para las letras sin tiempos.
function unpack({ n, s }) {
  const out = new Float32Array(n.length * K).fill(-9);
  for (let t = 0, i = 0; t < n.length; t++) for (let k = 0; k < n[t]; k++, i += 2) out[t * K + s[i]] = -s[i + 1] / 50;
  return out;
}

// ¿Canta alguien? De 0 a 1 en cada décima. El corte se busca en cada canción: entre lo que suena y lo que es solo fondo.
function singing(v) {
  const N = v.length;
  const db = new Float32Array(N);
  for (let b = 0; b < N; b++) db[b] = v[b] / 2.5;
  const hi = Float32Array.from(db).sort()[Math.floor(N * 0.92)];
  const hist = new Float32Array(50);
  let all = 0;
  let sum = 0;
  for (let b = 0; b < N; b++) { const x = Math.max(0, Math.floor(hi + 3 - db[b])); if (x < 50) { hist[x]++; all++; sum += x; } }
  let cut = 18;
  for (let x = 0, best = -1, w = 0, m = 0; x < 49; x++) {
    w += hist[x]; m += x * hist[x];
    if (!w || w === all) continue;
    const d = m / w - (sum - m) / (all - w);
    if (w * (all - w) * d * d > best) { best = w * (all - w) * d * d; cut = x + 1; }
  }
  const at = Math.max(48, hi + 3 - Math.max(12, Math.min(26, cut + 2))); // y por debajo de -52 dB no canta nadie
  return db.map((x) => Math.max(0, Math.min(1, (x - at) / 6 + 0.5)));
}

// Prepara lo oído para puntuar líneas. em: por fotograma y sonido, cuánto más probable es oír lo que se oye si se está cantando ese
// sonido (con lo que la red suele confundir y dejarse, ver ear.js).
export function open(heard) {
  const { n, s, v } = heard;
  const T = n.length;
  const N = Math.ceil(T / B);
  const em = new Float32Array(T * K);
  const count = new Float32Array(T + 1); // sonidos distintos oídos hasta cada fotograma
  let was = -1;
  for (let t = 0, i = 0; t < T; t++) {
    let top = BLANK;
    let low = 999;
    const row = em.subarray(t * K, t * K + K);
    for (let k = 0; k < n[t]; k++, i += 2) {
      const j = s[i];
      if (s[i + 1] < low) { low = s[i + 1]; top = j; }
      const p = Math.exp(-s[i + 1] / 50);
      for (let q = 0; q < K; q++) row[q] += TABLE[q * K + j] * p;
    }
    for (let q = 0; q < K; q++) row[q] = Math.log(row[q] + 1e-3);
    count[t + 1] = count[t] + (top < SPACE && top !== was ? 1 : 0);
    was = top;
  }
  const talk = singing(v);
  const sung = new Float32Array(N + 1);
  for (let b = 0; b < N; b++) sung[b + 1] = sung[b] + (talk[b] || 0);
  return { heard, T, N, em, count, talk, sung };
}

// ───────────────────────── La nota de cada línea ─────────────────────────
const WAIT = 0.35; // lo que cuesta cada fotograma sin avanzar
const MOST = 4;    // lo más que suma un sonido

// Lo bien que encaja la línea si empieza en cada fotograma. Va hacia atrás en el tiempo: así cada comienzo tiene su nota.
function spot(em, seq) {
  const T = em.length / K;
  const S = 2 * seq.length - 1; // sonidos y, entre ellos, esperas
  const v = new Float32Array(S + 2).fill(-1e9);
  const out = new Float32Array(T);
  for (let t = T - 1; t >= 0; t--) {
    const e = t * K;
    const quiet = em[e + BLANK] - WAIT;
    for (let y = 0; y < S; y += 2) {
      const p = em[e + seq[y >> 1]];
      const next = y < S - 1 ? (v[y + 1] > v[y + 2] ? v[y + 1] : v[y + 2]) : 0;
      v[y] = next + (p > MOST ? MOST : p);
      if (y === S - 1) break;
      const long = (p < 0 ? p : 0) - WAIT; // el sonido se alarga
      const w = v[y + 1] > v[y + 2] ? v[y + 1] : v[y + 2];
      v[y + 1] = w + (long > quiet ? long : quiet);
    }
    out[t] = v[0];
  }
  return out;
}

// Lo mejor cerca de cada décima.
function near(x, N) {
  const out = new Float32Array(N);
  for (let b = 0; b < N; b++) {
    let m = -300;
    for (let t = Math.max(0, b * B - 7), z = Math.min(x.length - 1, b * B + 9); t <= z; t++) if (x[t] > m) m = x[t];
    out[b] = m;
  }
  return out;
}

const over = (x, a) => (x > a ? x - a : 0);

// Cuántas veces más probable es (en logaritmos) que la línea se esté cantando ahí a que no. uniq: [{ seq, gap }], con gap lo que
// tarda en llegar la siguiente. Se mira: cuánto mejor encaja que ella misma desordenada y que las demás líneas; si se oyen tantos
// sonidos como tiene (muchos menos: no se entiende y la nota dice poco; más: es otra cosa); y si canta alguien.
export function evidence(ear, uniq) {
  const { em, T, N, count, sung } = ear;
  const marks = uniq.map(({ seq }) => {
    const h = seq.length >> 1;
    const a = near(spot(em, seq), N);
    const c = near(spot(em, [...seq].reverse()), N);
    const d = near(spot(em, [...seq.slice(h), ...seq.slice(0, h)]), N);
    const k = 1 / Math.sqrt(seq.length);
    for (let b = 0; b < N; b++) a[b] = (a[b] - (c[b] + d[b]) / 2) * k;
    return a;
  });
  const mid = new Float32Array(N).fill(0.42);
  if (marks.length > 6) {
    const col = new Float32Array(marks.length);
    for (let b = 0; b < N; b++) { for (let i = 0; i < marks.length; i++) col[i] = marks[i][b]; col.sort(); mid[b] = col[marks.length >> 1]; }
  }
  const W = WEIGHTS;
  const at = (b) => Math.max(0, Math.min(N, b));
  const mean = (a, z) => (sung[at(z)] - sung[at(a)]) / Math.max(1, z - a);
  return uniq.map(({ seq, gap }, u) => {
    const x = marks[u];
    const L = seq.length;
    const l = Math.log(L);
    const n = seq.reduce((q, s) => q + (s < SPACE), 0) || 1;
    const wide = Math.round(Math.max(0.35, Math.min(gap + 0.1, L * 0.16 + 1.5)) / STEP);
    const span = Math.max(4, Math.round(Math.max(0.4, Math.min(gap, L * 0.06 + 0.2)) / BIN));
    const out = new Float32Array(N);
    for (let b = 0; b < N; b++) {
      const z = Math.max(-2.5, Math.min(8, x[b] - mid[b]));
      const f = b * B + 1;
      const r = Math.min(2.2, (count[Math.min(T, f + wide)] - count[Math.min(T, Math.max(0, f - 2))] + 0.3) / (n + 1));
      const q = Math.min(1, r);
      const act = mean(b, b + span);
      const start = mean(b, b + 4);
      out[b] = W[0] + W[1] * z + W[2] * over(z, 0.5) + W[3] * over(z, 1.5) + W[4] * over(z, 3) + W[5] * over(z, 5)
        + W[6] * r + W[7] * over(r, 0.25) + W[8] * over(r, 0.5) + W[9] * over(r, 0.75) + W[10] * over(r, 1) + W[11] * over(r, 1.3)
        + W[12] * z * q + W[13] * over(z, 1.5) * q + W[14] * Math.min(z, 1) * q
        + W[15] * act + W[16] * over(act, 0.5) + W[17] * over(act, 0.8) + W[18] * start + W[19] * over(start, 0.6) + W[20] * mean(b - 4, b)
        + W[21] * l + W[22] * l * z;
      const most = Math.min(7, L * 0.45); // un «oh» suelto no demuestra nada
      if (out[b] > most) out[b] = most; else if (out[b] < -7) out[b] = -7;
    }
    // Un poco antes de donde empieza también encaja (esperando): solo vale del todo el mejor sitio en dos segundos a la redonda.
    const own = Float32Array.from(out);
    for (let b = 0; b < N; b++) {
      let m = own[b];
      for (let t = Math.max(0, b - 20), z = Math.min(N - 1, b + 20); t <= z; t++) if (own[t] > m) m = own[t];
      out[b] = Math.max(-7, 2 * own[b] - m);
    }
    return out;
  });
}

// ───────────────────────── El recorrido por la letra ─────────────────────────
// Lo que cuesta (en la misma moneda que las notas): saltar a otra parte, entrar o salir a mitad de estrofa, que la siguiente no llegue
// a su hora, saltarse una línea, repetirla, y que alguien cante sin letra. home: si la letra dura lo mismo que la canción, lo normal
// es que cada línea vaya a su hora.
export const COST = { jump: 7, inside: 1.2, late: 5.5, skip: 3.5, again: 7, sig: 0.26, mute: 0.02, end: 6, home: 6, stay: 1, reach: 8 };

// lyrics: [{ lines: [{ u, t }], home }], con t en segundos. E: las notas. Devuelve { lines: [{ c, i, t, e }], gain }: qué línea de
// qué letra empieza en cada momento, y cuánto mejor explica la canción que no enseñar nada.
export function route(ear, E, uniq, lyrics, cost = COST) {
  const { N, talk } = ear;
  const o = cost;
  const quiet = new Float32Array(N + 1); // lo que cuesta callarse hasta cada momento
  for (let b = 0; b < N; b++) quiet[b + 1] = quiet[b] + o.mute * (talk[b] || 0);
  const width = (sig, late) => ({ S: 2 * (sig / BIN) ** 2, D: Math.ceil(Math.sqrt(late * 2 * (sig / BIN) ** 2)), late });
  const tight = width(o.sig, o.late);
  const slack = width(1, 3); // sus horas son a ojo
  const nodes = [];
  lyrics.forEach(({ lines, home, stay = o.stay, loose = false }, c) => {
    const reach = loose ? 16 : o.reach;
    const gap = lines.map((l, i) => (lines[i + 1] ? lines[i + 1].t - l.t : 9));
    const long = (i) => gap[i] > uniq[lines[i].u].seq.length * 0.12 + 1.6; // después viene un descanso
    lines.forEach((l, i) => {
      const say = uniq[l.u].seq.length * 0.075 + 0.3; // lo que se tarda en cantarla, por lo menos
      nodes.push({
        c, i, u: l.u, say: say / BIN, dur: Math.max(3, Math.round(Math.min(loose ? 9 : Math.max(0.4, gap[i] * 0.9), say) / BIN)),
        gap: gap[i] / BIN, two: lines[i + 2] ? (gap[i] + gap[i + 1]) / BIN : 0,
        first: !i || long(i - 1), last: i === lines.length - 1 || long(i), end: i === lines.length - 1,
        home: home ? Math.round(l.t / BIN) : -1e6, stay, reach, ...(loose ? slack : tight),
      });
    });
  });
  const M = nodes.length;
  const V = new Float32Array(M * N).fill(-1e9); // lo mejor que se puede llevar al empezar la línea k en el momento b
  const from = new Int32Array(M * N).fill(-1);
  const done = new Float32Array(M).fill(-1e9);  // lo mismo, ya acabada
  const doneAt = new Int32Array(M).fill(-1);
  let v = 0; // lo mejor con lo que se llega a la línea que se mira, y de dónde se viene
  let q = 0;
  const step = (p, nd, b, gap, extra) => { // viene de la línea p, que empezó hace más o menos gap
    const w = done[p] - nd.late - extra;
    if (w > v) { v = w; q = p * N + doneAt[p]; }
    const at = b - gap;
    for (let s = Math.max(0, Math.ceil(at - nd.D)), z = Math.min(b - 2, Math.floor(at + nd.D)); s <= z; s++) {
      const x = V[p * N + s] - extra - ((s - at) ** 2) / nd.S;
      if (x > v) { v = x; q = p * N + s; }
    }
  };
  for (let b = 0; b < N; b++) {
    const hush = b ? quiet[b] - quiet[b - 1] : 0;
    let top = -1e9;
    let topAt = -1;
    for (let k = 0; k < M; k++) {
      const nd = nodes[k];
      done[k] -= hush;
      const s = b - nd.dur;
      if (s >= 0 && V[k * N + s] > done[k]) { done[k] = V[k * N + s]; doneAt[k] = s; }
      const w = done[k] - (nd.last ? 0 : o.inside);
      if (w > top) { top = w; topAt = k; }
    }
    for (let k = 0; k < M; k++) {
      const nd = nodes[k];
      const home = Math.abs(b - nd.home) <= nd.reach;
      v = -quiet[b] - (nd.i && !home ? o.jump * 0.6 : 0) + (home ? 1 : 0); // empieza aquí
      q = -2;
      if (nd.i) step(k - 1, nd, b, nodes[k - 1].gap, 0);
      if (nd.i > 1) step(k - 2, nd, b, nodes[k - 2].two, o.skip);
      const rep = done[k] - o.again;
      if (rep > v) { v = rep; q = k * N + doneAt[k]; }
      if (topAt >= 0 && topAt !== k) {
        const p = nodes[topAt];
        const on = home && (p.c !== nd.c || topAt < k); // a su hora solo se vuelve hacia delante
        const far = top - o.jump - (nd.first ? 0 : o.inside) + (on ? o.home : 0);
        const twice = p.u === nd.u && b - doneAt[topAt] < nd.say * 1.4; // es la misma frase, no otra vez
        if (far > v && !twice) { v = far; q = topAt * N + doneAt[topAt]; }
      }
      V[k * N + b] = v + E[nd.u][b] + (home ? nd.stay : 0);
      from[k * N + b] = q;
    }
  }
  let best = -quiet[N];
  let at = -1;
  for (let k = 0; k < M; k++) for (let s = 0; s < N; s++) {
    const v = V[k * N + s] - (quiet[N] - quiet[Math.min(N, s + nodes[k].dur)]) - (nodes[k].end ? 0 : o.end);
    if (v > best) { best = v; at = k * N + s; }
  }
  const seen = [];
  while (at >= 0) { seen.push([Math.floor(at / N), at % N]); at = from[at]; }
  seen.reverse();
  // Entre dos líneas de la misma letra que van a su hora, las de en medio también están, aunque no se entiendan.
  const out = [];
  const put = (k, b) => { const nd = nodes[k]; const s = Math.max(0, Math.min(N - 1, b)); out.push({ c: nd.c, i: nd.i, u: nd.u, t: b * BIN, e: E[nd.u][s], home: Math.abs(b - nd.home) <= nd.reach }); };
  seen.forEach(([k, b], n) => {
    if (n) {
      const [p, a] = seen[n - 1];
      if (nodes[p].c === nodes[k].c && k > p + 1) {
        const T = lyrics[nodes[p].c].lines;
        const d = (b - a) * BIN - (T[nodes[k].i].t - T[nodes[p].i].t);
        if (Math.abs(d) < 0.8) for (let j = p + 1; j < k; j++) put(j, Math.round(a + (T[nodes[j].i].t - T[nodes[p].i].t + (d * (j - p)) / (k - p)) / BIN));
      }
    }
    put(k, b);
  });
  // Si la canción va con su letra de principio a fin, las que faltan (un coro lejano, un eco al acabar) también están.
  lyrics.forEach(({ lines, home, loose, stay = o.stay }, c) => {
    const mine = out.filter((x) => x.c === c && x.home);
    if (!home || loose || !stay || mine.length < 0.6 * out.length || mine.length < 0.4 * lines.length) return;
    const has = new Set(out.filter((x) => x.c === c).map((x) => x.i));
    lines.forEach((l, i) => {
      if (has.has(i)) return;
      const by = mine.reduce((p, x) => (Math.abs(x.i - i) < Math.abs(p.i - i) ? x : p));
      const t = l.t + by.t - lines[by.i].t;
      if (t < 0 || t > (N - 4) * BIN || out.some((x) => Math.abs(x.t - t) < 0.6)) return;
      out.push({ c, i, u: l.u, t, e: Math.min(0, E[l.u][Math.round(t / BIN)]), home: true });
    });
    out.sort((a, b) => a.t - b.t);
  });
  return { lines: out, gain: best + quiet[N] };
}

// ───────────────────────── La hora justa de cada palabra ─────────────────────────
// Encaja a la vez todas las líneas del recorrido, en orden y cada una cerca de su sitio.
// items: [{ seq, t, span, e, home }]. Devuelve, por línea, { on: [fotograma de cada sonido], end } o null si no cabe.
export function place(em, items) {
  const T = em.length / K;
  const steps = [];
  let prev = null; // lo mejor con las líneas anteriores acabadas en cada fotograma
  let base = 0;
  items.forEach(({ seq, t, span, e: well = 9, home = false }, i) => {
    const n = seq.length;
    const pull = well < 0 ? (home ? 0.15 : 0.22) : well < 1.5 ? 0.35 : 0.5; // si apenas se oye, no se aleja de su hora
    const S = 2 * n - 1;
    let a = Math.max(0, Math.floor((t - 0.9) / STEP));
    let z = Math.min(T, Math.ceil((Math.min(t + span, items[i + 1]?.t ?? 1e9) + 0.9) / STEP));
    if (z < a + n + 4) z = Math.min(T, a + n + 4);
    if (z < a + n + 2) a = Math.max(0, z - n - 2);
    const v = new Float32Array(S).fill(-1e9);
    const back = new Uint8Array((z - a) * S);
    const done = new Float32Array(z - a);
    const doneAt = new Int32Array(z - a);
    let best = -1e9;
    let bestAt = -1;
    for (let f = a; f < z; f++) {
      const e = f * K;
      const quiet = em[e + BLANK] - 0.12;
      const r = (f - a) * S;
      for (let y = S - 1; y >= 0; y--) {
        let b;
        let q;
        const p = em[e + seq[y >> 1]];
        if (y & 1) {
          b = v[y]; q = 0;
          if (v[y - 1] > b) { b = v[y - 1]; q = 1; }
          b += Math.max(quiet, (p < 0 ? p : 0) - 0.12);
        } else {
          if (y) { b = v[y - 1]; q = 1; if (v[y - 2] > b) { b = v[y - 2]; q = 2; } } else {
            const d = (f * STEP - t) / pull;
            b = (prev ? (f - 1 < base ? -1e9 : prev[Math.min(f - 1 - base, prev.length - 1)]) : 0) - (d * d) / 2;
            q = 3;
          }
          b += p > MOST ? MOST : p;
        }
        v[y] = b;
        back[r + y] = q;
      }
      if (v[S - 1] > best) { best = v[S - 1]; bestAt = f; }
      done[f - a] = best;
      doneAt[f - a] = bestAt;
    }
    steps.push({ a, S, back, doneAt });
    prev = done;
    base = a;
  });
  const out = new Array(items.length).fill(null);
  for (let i = items.length - 1, limit = 1e9; i >= 0; i--) {
    const { a, S, back, doneAt } = steps[i];
    const k = Math.min(limit - a, doneAt.length - 1);
    if (k < 0 || doneAt[k] < 0) continue;
    const on = new Array((S + 1) >> 1);
    const end = doneAt[k];
    for (let f = end, y = S - 1; f >= a; f--) {
      if (!(y & 1)) on[y >> 1] = f;
      const q = back[(f - a) * S + y];
      if (q === 3) break;
      y -= q;
    }
    limit = on[0] - 1;
    out[i] = { on, end };
  }
  return out;
}

// Cuándo empieza una línea, por sus primeros sonidos: si el primero no se ha oído, puede haberse encajado mucho antes.
function startOf(on) {
  const t = on.slice(0, 10).map((f, k) => (f - k * 2) * STEP).sort((a, b) => a - b);
  return Math.max(on[0] * STEP, t[t.length >> 1] - 0.15);
}

// Cuánto más despacio va la canción que la letra (1,1: un diez por ciento), por lo que tardan en llegar las líneas que se oyen bien.
// all: el recorrido. c: la letra que se mira. rows: sus líneas, con su hora.
function pace(all, c, rows) {
  const well = [];
  all.forEach((l, n) => { if (l.c === c && l.e > 1.5) well.push({ i: l.i, t: l.t, n }); });
  const r = [];
  for (let a = 0; a < well.length; a++) for (let b = a + 1; b < Math.min(well.length, a + 14); b++) {
    const d = rows[well[b].i].t - rows[well[a].i].t;
    if (d > 9 && d < 60 && well[b].i - well[a].i === well[b].n - well[a].n) r.push((well[b].t - well[a].t) / d); // seguidas, sin saltos
  }
  if (r.length < 12) return 1;
  r.sort((a, b) => a - b);
  const k = r[r.length >> 1];
  return Math.abs(k - 1) > 0.012 && r[Math.floor(r.length * 0.75)] - r[Math.floor(r.length * 0.25)] < 0.09 && k > 0.6 && k < 1.7 ? k : 1;
}

// ───────────────────────── Todo junto ─────────────────────────
// lyrics: [{ lines: [{ seq, at }], times: [segundos] o null, home, loose, k }]. at: dónde empieza cada palabra en seq. home: dura lo mismo
// que la canción. loose: sus tiempos son aproximados. k: lo que dura la canción entre lo que dura la de la letra, por si está
// acelerada o ralentizada.
// Devuelve { lines: [{ c, i, t, end, w: [segundo de cada palabra], e }], sure, gain, cover, holes, voiced, speed }. e: lo bien que se oye cada
// línea. sure: si es la letra de lo que se canta. gain: cuánto explica en total. cover: qué parte de lo cantado explican las líneas que se oyen bien. holes: segundos
// cantados sin línea. voiced: segundos cantados.
export function follow(ear, lyrics, cost = COST) {
  const tracks = lyrics.flatMap(({ lines, times, home = false, loose = false, k = 1 }, c) => {
    const said = times && { c, rows: lines.map((l, i) => ({ l, i, t: times[i] })), home, loose, k, ...(loose ? { stay: 0 } : {}) };
    if (said && !loose) return [said];
    // Sin tiempos, o a ojo: se encaja de principio a fin y lo que salga se toma como su hora, que luego se comprueba.
    ear.logp ||= unpack(ear.heard);
    const found = { c, rows: fitLines(ear.logp, lines.map((l) => l.seq)).lines.map((r) => ({ l: lines[r.i], i: r.i, t: startOf(r.on) })), home: true, stay: 0 };
    return said ? [said, found] : [found];
  }).filter((x) => x.rows.length);
  const uniq = [];
  const ids = new Map();
  for (const { rows, loose } of tracks) rows.forEach((r, j) => {
    const key = r.l.seq.join();
    const n = r.l.seq.length;
    const gap = rows[j + 1] ? rows[j + 1].t - r.t : 6;
    if (!ids.has(key)) { ids.set(key, uniq.length); uniq.push({ seq: r.l.seq, gap: 1e9, span: 0 }); }
    r.u = ids.get(key);
    const u = uniq[r.u];
    if (gap > 0.2 && !loose) u.gap = Math.min(u.gap, gap);
    u.span = Math.max(u.span, Math.min(Math.max(gap, n * 0.05 + 0.3), n * 0.16 + 1.5));
  });
  if (!uniq.length) return { lines: [], sure: -9, gain: 0, cover: 0, holes: 0, voiced: 0, speed: 1 };
  const E = evidence(ear, uniq);
  const walk = (speeds) => ({ ...route(ear, E, uniq, tracks.map((x, c) => ({ lines: speeds[c] === 1 ? x.rows : x.rows.map((r) => ({ ...r, t: r.t * speeds[c] })), home: x.home || (x.k !== 1 && Math.abs(speeds[c] - x.k) < 0.015), stay: x.stay, loose: x.loose })), cost), speeds });
  const voiced = Math.max(1, ear.sung[ear.N] * BIN);
  const cover = (r) => r.lines.reduce((n, x) => n + (x.e > 1.5 ? Math.min(uniq[x.u].span, 6) : 0), 0) / voiced;
  // ¿Va a otra velocidad que la letra? Se parte de una y se corrige con lo que tardan en llegar las líneas que se oyen bien.
  let best = null;
  const attempt = (from) => {
    let r = walk(from);
    for (let n = 0; n < 3; n++) {
      const next = tracks.map((x, c) => r.speeds[c] * pace(r.lines, c, x.rows.map((q) => ({ t: q.t * r.speeds[c] }))));
      if (next.every((k, c) => k === r.speeds[c])) break;
      const q = walk(next);
      if (q.gain <= r.gain + 3) break;
      r = q;
    }
    if (!best || r.gain > best.gain + 3) best = r;
  };
  attempt(tracks.map(() => 1));
  if (tracks.some((x) => x.k && x.k !== 1)) attempt(tracks.map((x) => x.k || 1)); // por lo que duran
  if (cover(best) < 0.6 && lyrics.some((x) => x.times)) for (const k of [0.8, 0.88, 1.12, 1.24]) attempt(tracks.map(() => k)); // a tientas
  const { lines, gain } = best;
  const spots = place(ear.em, lines.map((x) => ({ seq: uniq[x.u].seq, t: x.t, span: uniq[x.u].span, e: x.e, home: x.home })));
  const out = lines.map((x, n) => {
    const r = tracks[x.c].rows[x.i];
    const p = spots[n];
    return { c: tracks[x.c].c, i: r.i, t: p ? p.on[0] * STEP : x.t, end: p ? p.end * STEP : x.t + uniq[x.u].span, w: r.l.at.map((k) => (p ? p.on[k] * STEP : x.t)), e: x.e };
  });
  // Segundos en los que alguien canta y no hay ninguna línea que encaje.
  let holes = voiced;
  let to = 0;
  for (const x of out) {
    if (x.e < 0) continue;
    const a = Math.max(to, Math.min(ear.N, Math.round((x.t - 0.2) / BIN)));
    const z = Math.max(a, Math.min(ear.N, Math.round((x.end + 0.5) / BIN)));
    holes -= (ear.sung[z] - ear.sung[a]) * BIN;
    to = z;
  }
  const some = Math.max(lines.length, voiced / 8); // tres líneas sueltas no son una letra
  const mean = lines.reduce((n, x) => n + x.e, 0) / some;
  const well = lines.filter((x) => x.e > 1.5).length / some;
  // ¿Es la letra de lo que se canta? Por encima de 1, sí; por debajo de -0,5, no. Medido con letras buenas y con letras de otras canciones.
  const sure = 7.06 * Math.min(1.2, gain / voiced) + 4.37 * Math.min(1, cover(best)) + 1.21 * Math.max(-1, Math.min(4, mean)) + 0.51 * well - 3.98;
  return { lines: out, sure, gain, cover: cover(best), holes: Math.max(0, holes), voiced, speed: best.speeds[lines[0]?.c ?? 0] ?? 1 };
}
