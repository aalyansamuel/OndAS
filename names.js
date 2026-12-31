// names.js — De qué canción es un archivo. Entiende títulos como los de YouTube
// («The Anthem - Pitbull feat, Lil Jon» subido por «1sickgts») y propone título y artista.

// Sin acentos, mayúsculas ni signos, pero con todas las palabras.
export const flat = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’´`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const words = (s) => flat(s).split(' ').filter(Boolean);

// Lo que se añade al subir una canción y no forma parte de su nombre.
const NOISE = new Set(('official oficial officiel offizielles video videos vid videoclip clip audio lyric lyrics letra letras lyrical subtitulado subtitulada subtitulos subtitled subs '
  + 'visualizer visualiser visualizador hd hq uhd 4k 8k 1080p 720p 480p 360p mv explicit explicita kbps 320kbps 256kbps 192kbps 128kbps mp3 mp4 m4a wav flac '
  + 'remaster remastered remasterizado remasterizada restored premiere estreno vevo ncs tiktok viral shorts copyright download descargar musicvideo').split(' '));
const VERSION = /\b(live|en vivo|directo|concierto|concert|sessions?|acoustic|acustic[oa]|unplugged|remix|rmx|mix|edit|bootleg|mashup|cover|karaoke|instrumental|sped up|speed up|spedup|slowed|reverb|nightcore|8d|bass boosted|demo|version|reprise|remake|orchestral|piano)\b/;
const FEAT = /(?:^|\s)(?:feat|ft|featuring)(?:[.,:]+\s*|\s+)(.+)$/i;
const STOP = new Set('the a an el la los las lo de del y and e i x con with vs prod by of o or feat ft featuring vol pt part parte no nr'.split(' '));
const NOBODY = /^(unknown( artist)?|artista desconocido|desconocido|various( artists)?|varios( artistas)?|va|na|n a|null|undefined|artist|artista|youtube|track \d+|pista \d+)$/;
const isNoise = (w) => NOISE.has(w) || /^(19|20)\d\d$/.test(w);
const noisy = (n) => n.split(' ').some(isNoise) || /\b(music video|prod|produced|con letra|sub espanol|full song|full album|color coded|free download|no copyright|out now)\b/.test(n);

const tidy = (s) => String(s || '').normalize('NFKC')
  .replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '')
  .replace(/[❌✖✘×]/gu, ' x ').replace(/\p{Extended_Pictographic}[\ufe0f\u200d]*/gu, ' ')
  .replace(/#(?=\p{L})[\p{L}\p{N}_]+/gu, ' ')           // etiquetas (#shorts), no «#53»
  .replace(/\bM\/V\b/gi, 'MV').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

// Quita las palabras que sobran al principio y al final («Letra», «Video Oficial»…), sin dejarlo vacío.
function trimNoise(s) {
  let p = s.split(/\s+/).filter(Boolean);
  const junk = (w) => { const n = flat(w); return !n || isNoise(n) || n === 'con' || n === 'music' || n === 'musica'; };
  const real = (w) => { const n = flat(w); return !n || (isNoise(n) && !/^(19|20)\d\d$/.test(n)); };
  while (p.length > 1 && real(p[p.length - 1])) { p.pop(); while (p.length > 1 && junk(p[p.length - 1])) p.pop(); }
  while (p.length > 1 && real(p[0])) p = p.slice(1);
  return p.join(' ').replace(/^[\s\-–—|~•·,:.]+|[\s\-–—|~•·,:]+$/g, '').trim();
}

// Separa los paréntesis: colaboraciones, versiones (en directo, remix…), ruido y texto que sí es del título.
function unwrap(s) {
  const feats = [];
  const versions = [];
  const labels = []; // las versiones, tal y como estaban escritas
  const asides = [];
  let base = s.replace(/[([{【「『]([^)\]}】」』]*)[)\]}】」』]/g, (all, inner) => {
    const n = flat(inner);
    if (!n) return ' ';
    const f = inner.match(/^\s*(?:feat|ft|featuring|con|with|w\/)\b[.,:]?\s*(.+)$/i);
    if (f) { feats.push(f[1]); return ' '; }
    if (VERSION.test(n)) { versions.push(n); labels.push(trimNoise(inner)); return ' '; }
    if (noisy(n)) return ' ';
    asides.push(inner.trim());
    return ' ';
  });
  base = base.replace(/[([{【「『].*$/, (rest) => (noisy(flat(rest)) || VERSION.test(flat(rest)) ? ' ' : rest)); // paréntesis sin cerrar
  return { base: base.replace(/\s+/g, ' ').trim(), feats, versions, labels, asides };
}

const splitFeat = (s, feats) => { const m = s.match(FEAT); if (!m) return s; feats.push(m[1]); return s.slice(0, m.index).trim(); };

// Los nombres de un campo de artista: «KAROL G, Shakira» → ['KAROL G, Shakira', 'KAROL G', 'Shakira']
export function people(s) {
  const all = String(s || '').trim();
  if (!all) return [];
  const list = all.split(/\s*(?:[,;&+/]|\s(?:x|y|e|and|und|et|vs\.?|feat\.?|ft\.?|featuring|con|with)\s)\s*/i).map((x) => x.trim()).filter((x) => flat(x));
  return [...new Set([all, ...list])];
}

// Nombre de un canal: «PitbullVEVO» → «Pitbull», «Eagles - Topic» → «Eagles», «LuisFonsiVEVO» → «Luis Fonsi»
export function cleanArtist(s) {
  let a = tidy(s).replace(/\s*[-–—]\s*(topic|tema)$/i, '');
  if (/vevo$/i.test(a)) a = a.replace(/\s*vevo$/i, '').replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, '$1 $2');
  a = a.replace(/\s*[([][^)\]]*[)\]]/g, '').trim() || a;
  const p = a.split(' ');
  while (p.length > 1 && /^(official|oficial|channel|canal|tv|music|musica|records|lyrics|letras|videos?|hd|hq)$/.test(flat(p[p.length - 1]))) p.pop();
  a = p.join(' ').trim();
  return NOBODY.test(flat(a)) ? '' : a;
}

// ¿Parece un canal que sube música y no un artista? («1sickgts», «Letras de canciones», «Música 2017»)
const CHANNEL = /\b(lyrics?|letras?|musica?|musik|radio|tv|canal|channel|hits?|mix|records?|videos?|officials?|nation|sounds?|audios?|songs?|cancion(es)?|clips?|karaoke|exitos|temazos|playlist|top|viejitas?|clasic[oa]s|classics|vault|beats|hd|hq)\b/;
export const channelLike = (a) => { const t = String(a || '').trim(); const n = flat(t); return !n || CHANNEL.test(n) || /^[a-z0-9._-]+$/.test(t) || (/[a-z]\d|\d[a-z]/i.test(n) && !n.includes(' ')) || /\b(19|20)\d\d\b/.test(n); };

// Todo lo que se puede saber por el nombre:
//   pairs: parejas { title, artist } por probar, de más a menos probable
//   main / bag: palabras del título / todas las que pueden explicar un resultado
export function readName({ title = '', artist = '', fileName = '' } = {}) {
  let raw = tidy(title);
  if (!flat(raw)) raw = tidy(String(fileName).replace(/\.[a-z0-9]{2,5}$/i, ''));
  raw = raw.replace(/\.(mp3|m4a|wav|flac|ogg|opus|mp4|webm)$/i, '').replace(/^\s*\d{1,3}\s*[-.)]\s+(?=\S)/, '').replace(/^0\d\s+(?=\S)/, '');
  const quoted = raw.match(/^(.{1,60}?)\s*[“"'‘«]([^”"’»]{2,60})[”"'’»](?=\s|$|\()/u);
  const { base, feats, versions, labels, asides } = unwrap(raw);
  let text = splitFeat(base, feats);
  const who = cleanArtist(artist);
  // «Título | Disco», «SHAKIRA || BZRP Music Sessions #53»
  const segs = text.split(/\s*(?:\|+|\/\/|•|·)\s*/).map(trimNoise).filter((x, i) => flat(x) && (!i || !words(x).every(isNoise)));
  const first = segs[0] || text;
  // «Artista- Título»: el guion pegado a la palabra se cambia por una raya antes de partir. Mirar hacia atrás con (?<=…) dejaba la app en blanco en iPhone con iOS anterior a 16.4.
  const parts = first.replace(/(\p{L}\p{L})-(?=\s)/gu, '$1–').split(/\s+[-–—~]\s+|\s+[-–—]|[–—]\s+/).map((x) => trimNoise(splitFeat(x, feats))).filter((x) => flat(x));
  const same = (a, b) => { const x = flat(a).replace(/ /g, ''); const y = flat(b).replace(/ /g, ''); return !!x && !!y && (x === y || (Math.min(x.length, y.length) > 3 && (x.includes(y) || y.includes(x)))); };
  // «Título | Disco», subido por el propio artista: lo de detrás no es el artista. Si lo sube un canal, puede que sí.
  const others = parts.length < 2 ? segs.slice(1, 3) : [];
  const official = who && !channelLike(artist) && ![segs[0], ...others].some((p) => people(p).some((x) => same(x, who)));
  if (others.length && !official) parts.push(...others.splice(0));
  const tail = VERSION.exec(flat(parts.length > 1 ? parts[parts.length - 1] : ''));
  if (tail && parts.length > 2) { labels.push(parts[parts.length - 1]); versions.push(flat(parts.pop())); }
  const pairs = [];
  const seen = new Set();
  const add = (t, a) => {
    if (!flat(t)) return;
    const k = `${flat(t)}|${flat(a)}`;
    if (!seen.has(k)) { seen.add(k); pairs.push({ title: t, artist: a || '' }); }
  };
  if (quoted && !/^\W*$/.test(quoted[1]) && parts.length < 2) add(quoted[2], unwrap(quoted[1]).base || quoted[1]);
  if (parts.length >= 2) {
    const mine = who ? parts.findIndex((p) => people(p).some((x) => same(x, who))) : -1;
    if (mine === 0) add(parts[1], parts[0]);
    else if (mine > 0) add(parts[0], parts[mine]);
    add(parts[1], parts[0]);
    add(parts[0], parts[1]);
    if (parts.length > 2) { add(parts[2], parts[0]); add(parts[0], parts[2]); }
    if (who && mine < 0) add(parts.join(' - '), who);
  } else {
    const t = parts[0] || trimNoise(first) || raw;
    const by = t.match(/^(.+?)\s+by\s+(.+)$/i);
    if (who) add(t, who);
    if (asides.length && who) add(`${t} (${asides[0]})`, who);
    if (by) add(by[1], by[2]);
    for (const x of asides) if (/[&,]|\s(y|x|and)\s/i.test(x)) add(t, x);   // «Danza Kuduro (Lucenzo & Don Omar)»
    if (!who) add(t, '');
    for (const x of others) { add(t, x); add(x, t); }
  }
  // El artista, si se sabe cuál de las partes es: la que coincide con la etiqueta o el canal.
  const mineAt = who && parts.length > 1 ? parts.findIndex((p) => people(p).some((x) => same(x, who))) : -1;
  const main = words(parts.join(' '));
  const known = !/^(track|pista|audio|cancion|song|grabacion|recording|aud|ptt|whatsapp|voice|sin titulo|untitled)?[\s\d]*(wa\d+)?$/.test(main.join(' ')) || (who && /^\d+$/.test(main.join('')));
  const extra = [...segs.slice(1), ...feats, ...asides].flatMap(words);
  return {
    pairs,
    parts,
    main,
    who,
    feats,
    versions,
    labels,
    asides,
    tails: segs.slice(1),
    known,   // false: el nombre no dice qué canción es («Track 05»)
    whoWords: words(who),
    channel: channelLike(artist),
    artistSet: mineAt >= 0 ? new Set([...words(parts[mineAt]), ...feats.flatMap(words), ...words(who)]) : null,
    bag: new Set([...main, ...extra, ...words(who), ...words(artist)]),
  };
}

// ── Comparar palabras ──

function lev1(a, b) { // ¿se diferencian en una letra como mucho?
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; }
  }
  return d + (a.length - i) + (b.length - j) <= 1;
}
export const near = (a, b) => a === b || (a.length > 4 && b.length > 4 && lev1(a, b));
const has = (set, w) => set.has(w) || [...set].some((x) => near(x, w));

// Qué parte de estas palabras está en el conjunto (las de relleno solo cuentan si no hay otras).
export function covered(list, set) {
  const key = list.filter((w) => !STOP.has(w));
  const use = key.length ? key : list;
  if (!use.length) return 0;
  const glued = [...set].join('');
  return use.filter((w) => has(set, w) || (w.length > 5 && glued.includes(w))).length / use.length;
}

export const bare = (s) => unwrap(tidy(s)).base || tidy(s);
export const versionOf = (s) => {
  const u = unwrap(tidy(s));
  const dash = u.base.match(/\s[-–—]\s(.+)$/);
  return [...u.versions, dash && VERSION.test(flat(dash[1])) ? flat(dash[1]) : ''].join(' ').trim();
};

// ── Nombres bien puestos ──

const mixed = (s) => /\p{Lu}/u.test(s) && /\p{Ll}/u.test(s);
const capital = (s) => (s === s.toLowerCase() ? s.replace(/(^|[\s("-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : s);

// «Sweet Dreams (Are Made Of This) [feat. X] (Remastered)» → «Sweet Dreams (Are Made Of This)»
const proper = (s) => tidy(s).replace(/\s*[([]([^)\]]*)[)\]]/g, (all, inner) => (/^\s*(feat|ft|featuring|with)\b/i.test(inner) || VERSION.test(flat(inner)) || noisy(flat(inner)) ? '' : all))
  .replace(FEAT, '').replace(/\s+/g, ' ').trim() || tidy(s);

// Título y artista de verdad, sabiendo qué canción es (real: los del resultado que coincidió). Conserva las colaboraciones y
// la versión que ponía el archivo. Devuelve null si ya estaban bien.
export function betterName({ title, artist, fileName }, [realTitle, realArtist]) {
  const n = readName({ title, artist, fileName });
  const want = flat(bare(realTitle));
  const who = people(realArtist).map(flat);
  const mine = n.pairs.find((p) => flat(bare(p.title)) === want && people(p.artist).some((x) => who.includes(flat(x))));
  let t = proper(realTitle);
  if (!mixed(t)) t = mine && mixed(bare(mine.title)) ? bare(mine.title) : capital(t);
  let a = tidy(realArtist).replace(/\s+[•/]\s+/g, ', ');
  // Si el archivo ya dice lo mismo, se queda como está escrito («Feid, ATL Jacob» y no «Feid/ATL Jacob»), salvo que le falten
  // los acentos o esté todo en mayúsculas.
  const accents = (x) => (x.normalize('NFD').match(/[\u0300-\u036f]/g) || []).length;
  if (mine?.artist && (a === a.toLowerCase() || (flat(a) === flat(mine.artist) && accents(a) <= accents(mine.artist) && (mixed(mine.artist) || !mixed(a))))) a = mine.artist;
  const all = flat(`${t} ${a}`);
  // Un paréntesis que no se sabe qué es («Restrung») puede ser otra versión: mejor no tocar nada.
  if (n.asides.some((x) => /\p{Script=Latin}/u.test(x) && !words(x).every((w) => all.includes(w) || STOP.has(w)))) return null;
  if (n.tails.some((x) => VERSION.test(flat(x)) && !words(x).every((w) => all.includes(w)))) return null; // «Quevedo || BZRP Music Sessions #52»
  const feat = n.feats.map((x) => trimNoise(x).replace(/[)\]]+$/, '')).find((x) => flat(x));
  if (feat && !words(feat).every((w) => all.includes(w))) t += ` (feat. ${feat})`;
  const version = n.labels.find((x) => flat(x));
  if (version && !flat(t).includes(flat(version))) t += ` (${version})`;
  return flat(t) === flat(title) && flat(a) === flat(artist) ? null : { title: t, artist: a };
}
