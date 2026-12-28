// sorter.js — Decide de qué tipo de música es cada canción. Trabaja en segundo plano (bg-worker.js).
// Las etiquetas de los archivos no bastan: lo que baja de YouTube viene como «Music» o «People & Blogs». Aquí se junta todo lo que
// se sabe (quién canta, qué dice el título, en qué idioma, lo que pone en los catálogos y cómo suena) y gana el que más suma.
import { flat, people, cleanArtist, readName } from './names.js';
import { plainOf } from './lyrics.js';
import { guessLang, cleanWord } from './phones.js';
import { ARTISTS } from './artists.js';

// ───────────────────────── Quién canta ─────────────────────────

const key = (name) => flat(name).replace(/\b(y|and|the)\b/g, ' ').replace(/ /g, '');
let who = null; // nombre → [grupos]
function artists() {
  if (who) return who;
  who = new Map();
  for (const [g, names] of Object.entries(ARTISTS)) {
    for (const n of names.split(',')) {
      const k = key(n);
      const l = who.get(k);
      if (!l) who.set(k, [g]); else if (!l.includes(g)) l.push(g);
    }
  }
  return who;
}
const known = (name) => (name ? artists().get(key(name)) || artists().get(key(cleanArtist(name))) : null);

// ───────────────────────── Lo que dicen las etiquetas y los catálogos ─────────────────────────
// Cada nombre, a qué grupos apunta. Se mira de arriba abajo y vale el primero que encaja.
const NAMES = [
  [/^(music|musica|people blogs|entertainment|gaming|film animation|education|howto style|news politics|sports|autos vehicles|pets animals|science technology|travel events|nonprofits activism|unknown|other|otros?|otras|none|genre|genero|unclassifiable|misc|default|blues 0|\d+)$/, {}],
  [/phonk|funk (carioca|brasileiro|brasileno|mandelao|automotivo|ostentacao|consciente)|baile funk|brazilian funk|mandelao|montagem/, { phonk: 1.3 }],
  [/reggaeton|regueton|reguetton|urbano latino|latin urban|musica urbana|perreo|dembow/, { reggaeton: 1, trap: 0.5 }],
  [/trap latino|latin trap|latin rap|latin hip hop|rap latino|rap (en )?(espanol|chileno|argentino|mexicano|conciencia)|hip hop (en )?espanol/, { trap: 1.2 }],
  [/\bk pop\b|korean|corean/, { kpop: 1.3 }],
  [/\bj pop\b|\bj rock\b|jpop|jrock|anime|anison|japan|japon|vocaloid|visual kei|city pop|shibuya kei|enka|kayokyoku/, { jpop: 1.3 }],
  [/asian|asiatic/, { jpop: 0.7, kpop: 0.4 }],
  [/salsa|bachata|merengue|bolero|mambo|tropical|timba|son cubano|cubana?|charanga|guaguanco/, { tropical: 1 }],
  [/balada/, { poplat: 0.8, tropical: 0.15 }],
  [/cumbia|vallenato|cuarteto|champeta|porro/, { cumbia: 1.1 }],
  [/mexican|corrido|norten|banda sinaloense|ranchera|mariachi|grupero|sierreno|tejano|musica popular/, { mex: 1.1 }],
  [/flamenco|rumba|copla|sevillana/, { flamenco: 1.1 }],
  [/pop latino|latin pop|pop en espanol|pop rock latino/, { poplat: 1.1 }],
  [/(rock|alternativ).*(espanol|latin)|latin (alternative|rock)|rock y alternativ/, { indie: 0.7, rock: 0.7 }],
  [/latin|latina/, { poplat: 0.5, reggaeton: 0.45, tropical: 0.35, cumbia: 0.15 }],
  [/brasil|brazil|mpb|sertanejo|samba|bossa|pagode|forro|axe\b|piseiro/, { brasil: 1 }],
  [/soundtrack|banda sonora|bandas sonoras|original score|film score|films? games|game score|video ?game|videojuego|musical|cinema|cine\b|pelicula|theme/, { bso: 1.1 }],
  [/lo ?fi|chill|ambient|new age|lounge|downtempo|trip hop|meditation|sleep|relax/, { chill: 1 }],
  [/hip hop|hiphop|\brap\b|\btrap\b|gangsta|drill|dirty south|crunk/, { rap: 1 }],
  [/metal|deathcore|hardcore punk/, { metal: 1 }],
  [/reggae|dancehall|\bdub\b|\bska\b|afro ?beat|afrobeats|afro pop|african|africana|amapiano|soca|kompa|zouk/, { reggae: 1 }],
  [/electro|electronic|dance|\bedm\b|house|techno|trance|dubstep|drum (and |n )?bass|hardstyle|eurodance|breakbeat|jungle|synthwave|hyperpop|garage|idm\b|club/, { electro: 1 }],
  [/r b\b|\brnb\b|soul|\bfunk\b|motown|disco|quiet storm/, { rnb: 1 }],
  [/indie|alternativ|new wave|shoegaze|dream pop|post punk|bedroom pop|singer songwriter|cantautor/, { indie: 1 }],
  [/rock|punk|grunge|\bemo\b/, { rock: 1 }],
  [/clasic[ao]s?|classical|opera|orquesta|orchestral|piano|baroque|barroc|choral/, { clasica: 1 }],
  [/jazz|blues|swing|big band|vocal|easy listening/, { jazz: 0.9 }],
  [/folk|country|americana|bluegrass|celtic|trova|world|andina|llanera|acoustic/, { folk: 0.9 }],
  [/comed|humor|children|infantil|kids|christmas|navidad|holiday|karaoke|fitness|workout|spoken|audiobook|podcast|christian|gospel|cristian|\bindian\b|bollywood|arabi[ac]|arabe|turkish|turca|persian|balkan/, { otros: 0.8 }],
  [/pop|adult contemporary|teen|boy band/, { pop: 1 }],
];
const nameMem = new Map();
// Un nombre de género → { grupo: puntos }, o null si no dice nada.
export function read(name) {
  const f = flat(name);
  if (!nameMem.has(f)) { const m = f && NAMES.find(([re]) => re.test(f)); nameMem.set(f, m && Object.keys(m[1]).length ? m[1] : null); }
  return nameMem.get(f);
}

// ───────────────────────── Lo que dice el título ─────────────────────────

const CUES = [
  [/\b(phonk|fonk|montagem|mtg|tekk|automotivo|mandelao|ritmada|bruxaria|brazilian funk|funk (automotivo|mandelao|rj|sp|bh)|beat bruxaria|slaaap|eletro funk)\b/, { phonk: 4 }],
  [/\b(super|ultra|extremely|mega|hyper) slowed\b/, { phonk: 1.6 }],
  [/\b(anime|opening|ending|shingeki|attack on titan|jujutsu|demon slayer|kimetsu|chainsaw man|one piece|naruto|bleach|dragon ball|tokyo ghoul|boku no hero|my hero academia|evangelion|death note|hunter x hunter|sword art online|solo leveling|oshi no ko|frieren|blue lock|haikyuu|dandadan|vinland saga|saint seiya|caballeros del zodiaco|kaiju no|tokyo revengers|black clover|fairy tail|spy x family|inuyasha|sailor moon|digimon|vocaloid|miku)\b/, { jpop: 2.4 }],
  [/\b(ost|soundtrack|banda sonora|main theme|theme song|undertale|deltarune|omori|minecraft|fnaf|five nights|cuphead|hollow knight|genshin|zelda|super mario|silent hill|roblox|metal gear|final fantasy|skyrim|interstellar|piratas del caribe|pirates of the caribbean|harry potter|star wars|shrek|disney|the musical|hazbin|helluva|poppy playtime)\b/, { bso: 2.2 }],
  [/\b(lo ?fi|chillhop|study beats|ambient|relax|relaxing|relajante|para dormir|white noise)\b/, { chill: 2.6 }],
  [/\b(salsa|bachata|merengue|mambo)\b/, { tropical: 2.4 }],
  [/\b(cumbia|cumbias|vallenato|vallenata|champeta|rkt|cuartetazo)\b/, { cumbia: 2.4 }],
  [/\b(corridos?|corridos? tumbados?|norten[oa]s?|mariachi|rancheras?|banda ms)\b/, { mex: 2.2 }],
  [/\b(reggaeton|regueton|reguetton|perreo|dembow)\b/, { reggaeton: 2.4 }],
  [/\b(guaracha|aleteo|zapateo|techno|tech house|deep house|house music|edm|hardstyle|hardtekk|trance|dubstep|dnb|drum and bass|drum n bass|eurodance|speedcore|festival mix|dj set)\b/, { electro: 2 }],
  [/\b(freestyle|batalla de gallos|bzrp|trap|rap|cypher|drill)\b/, { rap: 1.4 }],
  [/\bk ?pop\b/, { kpop: 3 }],
  [/\bj ?pop\b/, { jpop: 3 }],
  [/\b(reggae|dancehall|afrobeats?|amapiano)\b/, { reggae: 2.4 }],
  [/\b(sonata|nocturne|nocturno|preludio|prelude|concerto|symphony|sinfonia|requiem|bwv)\b/, { clasica: 2.4 }],
  [/\b(jazz|blues)\b/, { jazz: 1.6 }],
  [/\b(flamenco|bulerias|sevillanas|rumba)\b/, { flamenco: 2.2 }],
  [/\b(metal|metalcore|deathcore)\b/, { metal: 1.4 }],
  [/\b(rock|punk|grunge)\b/, { rock: 1 }],
  [/\b(villancicos?|navidad|navideno|christmas|jingle bells|infantil(es)?|parodia|parody|tiktok sound|meme)\b/, { otros: 1.6 }],
];
// Los productores de phonk cambian una vocal por una X: HXVRMXN, ZIMXN, ATLXS.
const XNAME = /(^|[^\p{L}])[A-Z]*[BCDFGHJKLMNPQRSTVWZ]X[BCDFGHJKLMNPQRSTVWZ][A-Z]*($|[^\p{L}])/u;

// ───────────────────────── En qué idioma ─────────────────────────

export const scriptOf = (s) => (/[\u3040-\u30ff]/.test(s) ? 'ja' : /[\uac00-\ud7a3]/.test(s) ? 'ko' : /[\u0400-\u04ff]/.test(s) ? 'ru' : /[\u4e00-\u9fff]/.test(s) ? 'ja' : '');

// Un mismo estilo cambia de grupo según el idioma: pop cantado en español es pop latino, y casi todo lo japonés va con el anime.
function byLang(s, lang) {
  const move = (from, to, k) => { const v = (s[from] || 0) * k; if (v) { s[from] -= v; s[to] = (s[to] || 0) + v; } };
  if (lang === 'ja' || lang === 'ko') {
    const to = lang === 'ja' ? 'jpop' : 'kpop';
    for (const g of ['pop', 'poplat', 'rock', 'indie', 'rap', 'trap', 'electro', 'rnb', 'metal', 'reggae', 'otros', 'folk', 'jazz', 'chill', lang === 'ja' ? 'kpop' : 'jpop']) move(g, to, 0.85);
    s[to] = (s[to] || 0) + 1.4;
  } else if (lang === 'es') {
    move('pop', 'poplat', 0.88);
    move('rap', 'trap', 0.88);
    move('rnb', 'poplat', 0.35);
    move('rnb', 'trap', 0.35);
    move('phonk', 'electro', 0.1);
  } else if (lang === 'pt') {
    move('electro', 'phonk', 0.7);
    for (const g of ['pop', 'poplat', 'rap', 'trap', 'rock', 'indie', 'rnb', 'folk', 'tropical', 'reggaeton']) move(g, 'brasil', 0.7);
  } else if (lang === 'en') {
    move('poplat', 'pop', 0.4);
    move('trap', 'rap', 0.7);
  }
}

// ───────────────────────── Cómo suena ─────────────────────────
// La red que escucha (genre-net.js) da la probabilidad de cada uno de estos estilos, pero cada una tiene su escala: que diga «reggae» con un 5 % es lo
// normal en cualquier canción, y con un 5 % de «salsa» casi seguro que lo es. Por eso cuenta cuánto se sale de lo habitual.
const KEYS = 'hiphop rapping afrobeat reggae africa latin ska electronic edm house techno trance dubstep dnb electronica dance rock punk grunge rocknroll prog psych eguitar metal angry independent rnb soul funk jazz swing blues country folk bluegrass classical opera orchestra ambient newage background salsa flamenco soundtrack theme game pop singing song happy tender children christmas funny asia drums synth aguitar piano exciting sad scary speech music'.split(' ');
const USUAL = {
  hiphop: 0.047, rapping: 0.04, afrobeat: 0.017, reggae: 0.051, latin: 0.01, ska: 0.018, electronic: 0.027, edm: 0.006, house: 0.01, techno: 0.009, trance: 0.007, dubstep: 0.008, dnb: 0.004,
  dance: 0.019, rock: 0.029, punk: 0.03, grunge: 0.038, rocknroll: 0.029, prog: 0.03, psych: 0.01, metal: 0.026, angry: 0.004, rnb: 0.037, soul: 0.021, funk: 0.028, jazz: 0.017, swing: 0.005,
  blues: 0.021, country: 0.029, folk: 0.003, bluegrass: 0.011, classical: 0.002, opera: 0.001, orchestra: 0.003, ambient: 0.004, newage: 0.008, salsa: 0.007, flamenco: 0.004, soundtrack: 0.014,
  theme: 0.005, game: 0.003, pop: 0.025,
};
const EAR = [ // grupo, en qué se nota, cuánto se le quita por ser raro o fácil de confundir
  ['rap', ['hiphop', 'rapping'], 0], ['reggaeton', ['afrobeat', 'reggae'], 0], ['reggae', ['reggae', 'ska'], 0], ['electro', ['electronic', 'house', 'techno', 'trance', 'edm', 'dance', 'dubstep', 'dnb'], 0],
  ['rock', ['rock', 'punk', 'grunge', 'rocknroll', 'prog', 'psych'], 0], ['metal', ['metal', 'angry'], 0.2], ['folk', ['country', 'bluegrass', 'folk'], 0], ['jazz', ['jazz', 'swing', 'blues'], 0.4],
  ['rnb', ['rnb', 'soul', 'funk'], 0], ['chill', ['ambient', 'newage'], 1.2], ['clasica', ['classical', 'opera', 'orchestra'], 1.4], ['tropical', ['salsa', 'latin'], 0.7], ['flamenco', ['flamenco'], 0.7],
  ['bso', ['soundtrack', 'theme', 'game'], 1.9], ['pop', ['pop'], 0.2],
];
// ear: lo que ha dicho la red, en diezmilésimas. Devuelve { grupo: puntos } con los que destacan; si no destaca ninguno, es pop.
export function hear(ear, lang = '') {
  const p = {};
  KEYS.forEach((k, i) => { p[k] = (ear[i] || 0) / 1e4; });
  const s = {};
  for (const [g, keys, less] of EAR) {
    const l = keys.map((k) => Math.log2(((p[k] || 0) + 0.015) / (USUAL[k] + 0.015))).sort((a, b) => b - a);
    s[g] = (l.length > 1 ? l[0] * 0.55 + l[1] * 0.45 : l[0] * 0.8) - less;
  }
  // El compás del reguetón lo toma por reggae y afrobeat: si se canta en español es reguetón, y si no, lo que parece.
  if (lang === 'es') s.reggae -= 0.6; else if (lang) s.reggaeton -= 1.2;
  const out = {};
  for (const [g, v] of Object.entries(s).sort((a, b) => b[1] - a[1]).slice(0, 3)) if (v > 1.1) out[g] = Math.round(Math.min(1.3, 0.35 + v * 0.32) * 100) / 100;
  if (!Object.keys(out).length) out.pop = 0.7;
  return out;
}

// ───────────────────────── Quién canta, uno por uno ─────────────────────────

const STRONG = /\s*[,;|•]\s*|\s+\/\s+|\s+(?:feat|ft|featuring)\b\.?\s*/i;
const WITH = /\s+(?:&|\+|x|vs\.?)\s+|(?<=\p{L}{3})\/(?=\p{L}{3})/iu;
const AND = /\s+(?:con|with)\s+/i;
const AND2 = /\s+(?:y|e|and)\s+/i;
// «50 Cent - Topic» → «50 Cent», «LuisFonsiVEVO» → «Luis Fonsi», «21 Savage -» → «21 Savage»
function neat(name) {
  let a = name.replace(/\s*[-–—]\s*(topic|tema)$/i, '').replace(/[\u200b-\u200f\ufeff]/g, '');
  if (/vevo$/i.test(a)) a = a.replace(/\s*vevo$/i, '').replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, '$1 $2');
  return a.replace(/^[\s\-–—|~•·,:&]+|[\s\-–—|~•·,:&]+$/g, '').trim();
}
// Los artistas de una canción. «Becky G Y Anitta» son dos; «Wisin & Yandel» y «Tyler, The Creator», uno.
export function singers(field) {
  const all = neat(String(field || ''));
  if (!all) return [];
  if (known(all)) return [all];
  let l = all.split(STRONG).map(neat).filter(Boolean);
  for (let i = 0; i + 1 < l.length; i++) if (known(`${l[i]}, ${l[i + 1]}`)) l.splice(i, 2, `${l[i]}, ${l[i + 1]}`);
  const cut = (re, sure) => (name) => {
    if (known(name)) return [name];
    const p = name.split(re).map(neat).filter(Boolean);
    return p.length > 1 && (sure || p.some(known)) ? p : [name];
  };
  // Con «y» o «con» puede ser el nombre de un grupo (Café con Leche): solo se separan si se conoce a alguno.
  l = l.flatMap(cut(WITH, true)).flatMap(cut(AND, false)).flatMap(cut(AND2, false));
  const seen = new Set();
  return l.filter((name) => { const k = key(name) || name; if (seen.has(k)) return false; seen.add(k); return true; });
}

// ───────────────────────── La decisión ─────────────────────────

const add = (s, w, k = 1) => { if (w) for (const [g, v] of Object.entries(w)) s[g] = (s[g] || 0) + v * k; };

// t: la canción. lang: idioma de su letra. web: nombres de género que dan los catálogos. ear: cómo suena (ver hear).
// mine: { artista: { tipo: cuántas } }, lo que ha elegido a mano el usuario para otras canciones suyas.
// Devuelve { k: tipo o '', s: puntos, alt: el segundo si está cerca, by: qué ha pesado más, ask: si conviene seguir averiguando }.
export function decide(t, { lang = '', web = null, ear = null, mine = null } = {}) {
  const proof = {}; // de dónde viene cada punto
  const say = (from, w, k) => add(proof[from] ||= {}, w, k);
  const real = t.real || [];
  const n = readName({ title: t.title, artist: t.artist, fileName: t.fileName });
  // Quién canta. Vale más el nombre de verdad que el del canal, y el primero más que los invitados.
  const lists = [real[1], t.artist, n.pairs[0]?.artist, n.pairs[1]?.artist].filter(Boolean);
  let by = 0;
  for (const [i, field] of lists.entries()) {
    const names = singers(field);
    let first = true;
    for (const name of names) {
      const g = known(name);
      if (g) { say('artist', Object.fromEntries(g.map((x) => [x, 1 / g.length])), (first ? 3 : 0.9) * (i < 2 ? 1 : 0.8)); by = Math.max(by, first ? 2 : 1); }
      const m = first && mine?.[key(name)];
      if (m) for (const [k, times] of Object.entries(m)) say('mine', { [k]: times > 1 ? 4 : 1.4 });
      first = false;
    }
    if (by === 2 || proof.mine) break;
  }
  if (by < 2) for (const f of n.feats) for (const name of people(f)) { const g = known(name); if (g) { say('artist', Object.fromEntries(g.map((x) => [x, 1 / g.length])), 0.7); by = Math.max(by, 1); break; } }
  // El título y el álbum.
  const text = `${flat(t.title)} | ${flat(real[0] || '')} | ${flat(t.album || '')} | ${flat(t.fileName || '')}`;
  for (const [re, w] of CUES) if (re.test(text)) say('title', w);
  if (XNAME.test(` ${t.artist} `) && /slowed|sped up|funk|x|phonk/i.test(text)) say('title', { phonk: 1.6 });
  // La etiqueta del archivo, si dice algo. Los catálogos.
  say('tag', read(t.genre), 2);
  if (web?.length) {
    const l = web.map(read).filter(Boolean);
    // «Rap» y «Latin» a la vez: así llaman los catálogos al reguetón de las discográficas grandes.
    if (l.some((w) => w.rap) && l.some((w) => w.poplat && w.reggaeton) && !l.some((w) => w.poplat > 1)) say('web', { reggaeton: 1.5, trap: 1 });
    else for (const w of l) say('web', w, 2.3 / Math.sqrt(l.length));
  }
  if (ear) say('ear', hear(ear, lang), 1.6);
  const tongue = lang || scriptOf(`${t.title} ${real[0] || ''} ${t.artist} ${real[1] || ''}`);
  const s = {};
  for (const w of Object.values(proof)) add(s, w);
  byLang(s, tongue);
  const top = Object.entries(s).filter(([, v]) => v > 0.05).sort((a, b) => b[1] - a[1]);
  const [k, v] = top[0] || ['', 0];
  const [k2, v2] = top[1] || ['', 0];
  if (v < 0.85) return { k: '', s: Math.round(v * 100) / 100, alt: '', by: '', ask: true };
  let why = ['', 0];
  for (const [from, w] of Object.entries(proof)) { const x = { ...w }; byLang(x, tongue === 'ja' || tongue === 'ko' ? '' : tongue); if ((x[k] || 0) > why[1]) why = [from, x[k]]; }
  return { k, s: Math.round(v * 100) / 100, alt: v2 > v * 0.6 ? k2 : '', by: why[0] || 'lang', ask: v < 2 || v2 >= v * 0.72 };
}

// ───────────────────────── Una tanda de canciones ─────────────────────────

// En qué idioma está un texto, o '' si no está claro.
export function langOf(text) {
  const script = scriptOf(text);
  if (script) return script;
  const w = String(text).split(/\s+/).slice(0, 500).map(cleanWord).filter(Boolean);
  if (w.length < 3) return '';
  const [[l, v], [, v2]] = [...guessLang(w), [null, 0]];
  return l && v >= (w.length < 12 ? 0.6 : 0.3) && v2 < v * 0.93 ? l : '';
}

// items: [{ id, title, artist, album, genre, fileName, real, lang, web, ear, lyrics }]. Si no traen el idioma, se saca de su letra.
// Devuelve lo mismo que decide, con el idioma y los artistas por separado.
export async function sortSongs(DB, items, mine = null) {
  const ids = items.filter((x) => x.lang === undefined && x.lyrics).map((x) => x.id);
  const recs = new Map((ids.length ? await DB.getMany('lyrics', ids).catch(() => []) : []).map((r, i) => [ids[i], r]));
  return items.map((x) => {
    try {
      const rec = recs.get(x.id);
      const lang = x.lang ?? (rec ? langOf(plainOf(rec)) : langOf(x.title));
      return { id: x.id, lang, who: singers(x.artist), ...decide(x, { lang, web: x.web, ear: x.ear, mine }) };
    } catch (e) { // un nombre muy raro no puede dejar a las demás sin ordenar
      console.warn('Tipos:', x.title, e);
      return { id: x.id, lang: x.lang ?? '', who: [], k: '', s: 0, alt: '', by: '', ask: false };
    }
  });
}
