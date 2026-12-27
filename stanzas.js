// stanzas.js — Reparte la letra en estrofas. Si la letra ya las trae separadas, se respetan; si no, se deducen de las
// pausas al cantar, de lo que se repite (los estribillos) y de la rima.

const flat = (s) => s.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, '');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0; };

// Lo parecidas que son dos líneas (0 a 1), por las parejas de letras que comparten.
function pairsOf(k) { const m = new Map(); for (let i = 0; i < k.length - 1; i++) { const p = k.slice(i, i + 2); m.set(p, (m.get(p) || 0) + 1); } return m; }
function alike(a, b) {
  if (a.k === b.k) return a.k ? 1 : 0;
  const n = Math.max(1, a.k.length - 1);
  const m = Math.max(1, b.k.length - 1);
  if (Math.min(n, m) / Math.max(n, m) < 0.55) return 0;
  let both = 0;
  for (const [p, c] of a.m) both += Math.min(c, b.m.get(p) || 0);
  return (2 * both) / (n + m);
}

// Pistas de que en la línea i empieza una estrofa.
export function clues(L) {
  const n = L.length;
  const g = L.map((l, i) => (i ? Math.max(0, l.t - (L[i - 1].sure ? L[i - 1].e : Math.min(L[i - 1].e, L[i - 1].t + 0.5 + 0.1 * L[i - 1].text.length))) : 0));
  const med = median(g.slice(1));
  const x = L.map((l) => { const k = flat(l.text); return { k, m: pairsOf(k), r: k.slice(-2) }; });
  const sim = x.map((a, i) => x.map((b, j) => (j < i ? alike(a, b) : 0)));
  const s = (i, j) => (i < 0 || j < 0 || i >= n || j >= n || i === j ? 0 : i > j ? sim[i][j] : sim[j][i]);
  const rhyme = (a, b) => (a >= 0 && b >= 0 && a < n && b < n && x[a].r.length > 1 && x[a].r === x[b].r && x[a].k !== x[b].k ? 1 : 0);
  return L.map((l, i) => {
    if (!i) return null;
    const near = g.slice(Math.max(1, i - 4), i + 5);
    let from = 0;
    let to = 0;
    for (let j = 0; j < n; j++) {
      if (j !== i && s(i, j) > 0.72 && s(i + 1, j + 1) > 0.6 && s(i - 1, j - 1) < 0.5) from = 1;
      if (j !== i - 1 && s(i - 1, j) > 0.72 && s(i - 2, j - 1) > 0.6 && s(i, j + 1) < 0.5) to = 1;
    }
    return [1, Math.min(g[i], 4), Math.log((g[i] + 0.15) / (med + 0.15)), clamp(g[i] - median(near), -1, 3), g[i] >= Math.max(...near) ? 1 : 0, from, to, x[i].k === x[i - 1].k ? 1 : 0,
      rhyme(i, i - 1) || rhyme(i, i - 2) || rhyme(i + 1, i - 1), rhyme(i - 1, i - 2) || rhyme(i - 1, i - 3), rhyme(i, i + 1) || rhyme(i, i + 2)];
  });
}

// Pesos sacados de 70 canciones con las estrofas marcadas a mano, y lo habitual que es cada tamaño.
const W = [-1.51, 0.13, 0.19, 0.55, 0.49, 2.11, 1.31, -3.89, -1.58, 0.52, 0.39];
const SIZE = [-1.3, -0.81, -1.02, -0.41, -0.92, -0.8, -1.3, -1.12, -1.82, -2.06, -2.19, -1.97, -2.78, -1.6];

// El mejor reparto de las líneas a..b. Devuelve dónde empieza cada estrofa, sin contar la primera.
export function split(X, a, b, w = W, size = SIZE) {
  const n = b - a;
  const best = [0];
  const back = [0];
  for (let e = 1; e <= n; e++) {
    best[e] = -Infinity;
    for (let m = 1; m <= Math.min(e, size.length); m++) {
      const st = e - m;
      const v = best[st] + size[m - 1] + (st ? X[a + st].reduce((sum, x, k) => sum + x * w[k], 0) : 0);
      if (v > best[e]) { best[e] = v; back[e] = st; }
    }
  }
  const out = [];
  for (let e = back[n]; e > 0; e = back[e]) out.push(a + e);
  return out.reverse();
}

// Lo que ya viene separado: por renglones en blanco (letra sin tiempos) o por líneas vacías (LRC). null si no está claro.
function given(L, text) {
  const rows = [];
  let blank = true;
  for (const x of String(text || '').split('\n')) {
    const k = flat(x.replace(/^(\s*\[[\d:.]+\])+/, '').replace(/<[\d:.]+>/g, ''));
    if (k) rows.push({ k, p: blank });
    blank = !k;
  }
  if (rows.filter((r) => r.p).length < 2) return null;
  const k = L.map((l) => flat(l.text));
  const cuts = [];
  let at = -1; // por qué renglón va
  k.forEach((x, i) => {
    let j = at + 1;
    if (rows[j]?.k !== x) { // se ha saltado o repetido una parte: se busca dónde sigue
      const same = rows.flatMap((r, n) => (r.k === x ? [n] : []));
      j = same.filter((n) => i && rows[n - 1]?.k === k[i - 1]).concat(same.filter((n) => n > at), same)[0] ?? -1;
    }
    if (j < 0) return;
    at = j;
    if (i && rows[j].p) cuts.push(i);
  });
  const each = L.length / (cuts.length + 1);
  return each >= 2 && (cuts.length || L.length <= 8) ? cuts : null; // a doble espacio no dice nada
}

// Marca con p la primera línea de cada estrofa. lines: las de linesOf. texts: la letra tal como vino, de más a menos fiable.
const LONG = 10; // una estrofa más larga se lee mal: se parte por donde mejor quede
export function stanzas(lines, ...texts) {
  const L = lines.filter((l) => l.text);
  if (L.length < 2) { if (L[0]) L[0].p = true; return lines; }
  let cuts = null;
  for (const t of texts) if ((cuts = given(L, t))) break;
  // donde hay un rato sin voz, también empieza otra
  const after = new Set(lines.map((l, i) => (l.text && i && !lines[i - 1].text ? L.indexOf(l) : 0)).filter(Boolean));
  let X = null;
  const all = new Set([...(cuts || (X = clues(L), split(X, 0, L.length))), ...after]);
  const ends = [0, ...[...all].sort((a, b) => a - b), L.length];
  for (let n = 0; n < ends.length - 1; n++) if (ends[n + 1] - ends[n] > LONG) { X ||= clues(L); split(X, ends[n], ends[n + 1]).forEach((c) => all.add(c)); }
  L.forEach((l, i) => { if (!i || all.has(i)) l.p = true; else delete l.p; });
  return lines;
}
