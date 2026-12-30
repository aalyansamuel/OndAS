// mixes.js — Las mezclas para ti: listas que Onda hace cada día con tus canciones.
//
// De cada canción se mira cuánta energía tiene y qué ambiente. Si Onda la ha escuchado (snd), por cómo suena; si no, por el tipo de música que
// es y su versión. Después, cada mezcla reparte: unas que ya te sabes y otras que apenas han sonado, sin repetir artista seguido.

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

// Lo que se nota de cada tipo sin haberla oído: energía, tristeza y oscuridad, de -1 a 1.
const PRIOR = {
  reggaeton: [0.6, -0.3, 0], trap: [0.2, 0.1, 0.4], rap: [0.3, 0, 0.3], phonk: [1, -0.1, 1], pop: [0.3, -0.1, -0.3], poplat: [0.1, 0.2, -0.4], indie: [-0.2, 0.4, 0], rock: [0.5, 0, 0.1],
  metal: [1, 0, 0.9], electro: [0.9, -0.2, 0.2], rnb: [-0.4, 0.3, 0], jpop: [0.4, 0, -0.1], kpop: [0.6, -0.2, -0.1], tropical: [0.4, -0.2, -0.5], cumbia: [0.5, -0.4, -0.5], mex: [0.1, 0.2, -0.2],
  reggae: [0, -0.3, -0.3], bso: [-0.4, 0.4, 0.3], chill: [-1, 0.3, 0.1], folk: [-0.7, 0.4, -0.3], jazz: [-0.6, 0.1, -0.1], clasica: [-1, 0.4, 0], brasil: [0.2, -0.2, -0.4], flamenco: [0.1, 0.2, 0],
};
const TWIST = { sped: [0.5, -0.2, 0], slowed: [-0.6, 0.4, 0.6], live: [0.1, 0, 0], instr: [-0.4, 0.1, 0] };
// Lo que se oye, en qué se nota. Los números son los puestos de cada estilo en lo que dice la red (ver EAR_KEYS en genres.js).
const HEARD = [
  { exciting: 1, dance: 0.7, drums: 0.4, electronic: 0.4, techno: 0.3, metal: 0.4, angry: 0.4, punk: 0.3, tender: -1, ambient: -0.6, aguitar: -0.5, piano: -0.5, sad: -0.6 },
  { sad: 1, tender: 0.6, piano: 0.4, aguitar: 0.2, happy: -1, exciting: -0.5, dance: -0.4 },
  { scary: 1, angry: 0.7, metal: 0.3, techno: 0.3, happy: -0.8, tender: -0.3, children: -0.3 },
];

// songs: [{ id, who: [artistas], name: lo que la identifica, kind, vers: [versiones], snd, heard, plays, last, fav }]. keys: los nombres de snd.
// Le pone a cada una su energía (e), tristeza (t) y oscuridad (o), comparadas con el resto de la biblioteca.
export function feel(songs, keys) {
  const at = Object.fromEntries(keys.map((k, i) => [k, i]));
  const with_ = songs.filter((s) => s.snd?.length === keys.length);
  const norm = {};
  if (with_.length > 11) {
    for (const k of new Set(HEARD.flatMap(Object.keys))) {
      const v = with_.map((s) => Math.log(s.snd[at[k]] + 20)); // las probabilidades van de una milésima a casi uno: en logaritmos se comparan mejor
      const m = v.reduce((a, b) => a + b, 0) / v.length;
      norm[k] = [m, Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1];
    }
  }
  for (const s of songs) {
    const base = [0, 1, 2].map((i) => (PRIOR[s.kind]?.[i] || 0) + s.vers.reduce((n, v) => n + (TWIST[v]?.[i] || 0), 0));
    const heard = norm.sad && s.snd?.length === keys.length && HEARD.map((w) => {
      let [sum, all] = [0, 0];
      for (const [k, x] of Object.entries(w)) { sum += x * clamp((Math.log(s.snd[at[k]] + 20) - norm[k][0]) / norm[k][1], -2.5, 2.5); all += Math.abs(x); }
      return (sum / all) * 1.6;
    });
    [s.e, s.t, s.o] = base.map((b, i) => (heard ? heard[i] * 0.8 + b * 0.35 : b));
    s.sure = !!heard;
  }
  return songs;
}

// Un azar que siempre sale igual con la misma semilla: la mezcla de hoy es la misma todo el día.
function dice(seed) {
  let a = 2166136261;
  for (const c of seed) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const SIZE = 30;
const known = (s) => s.plays > 1 || s.heard > 240 || s.fav;

// pool: [[canción, lo bien que encaja (de 0 a 1)], …]. Devuelve sus ids en orden. most: cuántas puede haber de un artista. fresh: qué parte han de
// ser de las que apenas han sonado.
function brew(pool, rnd, { most = 3, fresh = 0.4, used = new Map(), size = SIZE } = {}) {
  const luck = ([s, fit]) => rnd() ** (1 / (0.02 + fit ** 2 * (s.fav ? 1.4 : 1) * 0.45 ** (used.get(s.id) || 0)));
  const sorted = pool.map((x) => [luck(x), x[0]]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  const [per, names, out] = [new Map(), new Set(), []];
  const want = { old: Math.round(size * (1 - fresh)), new: Math.round(size * fresh) };
  const take = (list, n) => {
    for (const s of list) {
      if (n <= 0) return;
      const who = s.who[0] || '';
      if (names.has(s.name) || (who && (per.get(who) || 0) >= most)) continue;
      names.add(s.name);
      per.set(who, (per.get(who) || 0) + 1);
      out.push(s);
      n--;
    }
  };
  take(sorted.filter(known), want.old);
  take(sorted.filter((s) => !known(s)), size - out.length);
  if (out.length < size) take(sorted.filter(known), size - out.length); // las que ya están no se repiten: su nombre ya ha salido
  // El orden: cada una se parece a la anterior, sin dos seguidas del mismo artista y empezando por una conocida.
  const left = new Set(out);
  let last = out.find(known) || out[0];
  const line = [];
  while (last) {
    line.push(last);
    left.delete(last);
    let best = null;
    let cost = Infinity;
    for (const s of left) {
      const c = Math.abs(s.e - last.e) + Math.abs(s.t - last.t) * 0.5 + (s.kind === last.kind ? 0 : 0.25) + (s.who.some((w) => last.who.includes(w)) ? 4 : 0) + (known(s) === known(last) ? 0.25 : 0) + rnd() * 0.5;
      if (c < cost) { cost = c; best = s; }
    }
    last = best;
  }
  return line;
}

// Las mejores de una lista según una medida: la parte de arriba, con lo bien que encaja cada una.
function topOf(songs, val, part, least = 0) {
  const l = songs.map((s) => [s, val(s)]).filter((x) => x[1] >= least).sort((a, b) => b[1] - a[1]);
  const n = Math.max(24, Math.round(songs.length * part));
  return l.slice(0, n).map(([s], i) => [s, 1 - (i / n) * 0.6]);
}

// Hace las mezclas del día. seed: el día (y cuántas veces se han renovado). Devuelve [{ id, who?, ids, by: [los artistas que más salen] }].
export function makeMixes(songs, seed, now = Date.now()) {
  if (songs.length < 40) return [];
  const used = new Map();
  const out = [];
  // Cuánto te gusta cada artista y cada tipo: por lo que los has escuchado.
  const like = new Map();
  const add = (k, v) => like.set(k, (like.get(k) || 0) + v);
  for (const s of songs) { const v = Math.sqrt(s.heard / 60) + (s.fav ? 2 : 0); if (v) { for (const w of s.who) add(`a:${w}`, v); add(`k:${s.kind}`, v); } }
  const top = (c) => Math.max(1, ...[...like].filter(([k]) => k[0] === c).map((x) => x[1]));
  const [ta, tk] = [top('a'), top('k')];
  const taste = (s) => clamp(0.15 + 0.5 * Math.sqrt(Math.max(0, ...s.who.map((w) => like.get(`a:${w}`) || 0)) / ta) + 0.35 * Math.sqrt((like.get(`k:${s.kind}`) || 0) / tk));
  const mix = (id, pool, opts = {}, extra = {}) => {
    if (pool.length < (opts.min || 14)) return;
    const line = brew(pool, dice(`${seed}|${id}|${extra.who || ''}`), { used, ...opts });
    if (line.length < 12) return;
    for (const s of line) used.set(s.id, (used.get(s.id) || 0) + 1);
    const n = new Map();
    for (const s of line) if (s.who[0]) n.set(s.who[0], (n.get(s.who[0]) || 0) + 1);
    out.push({ id, ...extra, ids: line.map((s) => s.id), by: [...n].sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]) });
  };
  const some = songs.some((s) => s.heard > 60);
  mix('hoy', songs.map((s) => [s, taste(s)]), { fresh: 0.35 });
  mix('arriba', topOf(songs, (s) => s.e, 0.34, 0.25).map(([s, f]) => [s, f * 0.7 + taste(s) * 0.3]));
  mix('calma', topOf(songs, (s) => -s.e, 0.26, 0.05).map(([s, f]) => [s, f * 0.8 + taste(s) * 0.2]));
  if (some) mix('nuevas', songs.filter((s) => s.heard < 40 && s.plays < 1).map((s) => [s, taste(s)]), { fresh: 1, most: 2 });
  // Con quién canta lo que más escuchas y los que suenan parecido.
  const stars = [...like].filter(([k]) => k[0] === 'a').sort((a, b) => b[1] - a[1]).map((x) => x[0].slice(2)).filter((w) => songs.filter((s) => s.who.includes(w)).length > 3).slice(0, 2);
  const around = (who) => {
    const own = songs.filter((s) => s.who.includes(who));
    const kinds = new Map();
    for (const s of own) kinds.set(s.kind, (kinds.get(s.kind) || 0) + 1);
    const e = own.reduce((n, s) => n + s.e, 0) / own.length;
    return songs.filter((s) => s.who.includes(who) || kinds.has(s.kind)).map((s) => [s, s.who.includes(who) ? 1 : clamp(((kinds.get(s.kind) || 0) / own.length) * 0.7 + 0.2 - Math.abs(s.e - e) * 0.2)]);
  };
  if (stars[0]) mix('artista', around(stars[0]), { most: 8 }, { who: stars[0] });
  mix('noche', topOf(songs, (s) => s.o + (s.vers.includes('slowed') ? 0.4 : 0), 0.22, 0.35));
  if (songs.filter((s) => s.sure).length > songs.length * 0.3) mix('triste', topOf(songs, (s) => s.t, 0.18, 0.3));
  mix('vuelven', songs.filter((s) => known(s) && now - s.last > 30 * 864e5).map((s) => [s, clamp(Math.sqrt(s.heard / 1800))]), { fresh: 0, min: 16 });
  if (stars[1]) mix('artista', around(stars[1]), { most: 8 }, { who: stars[1] });
  return out;
}
