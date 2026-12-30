// genres.js — Los tipos de música: cómo se llaman, su color y su onda. Quién decide el de cada canción es sorter.js.
import { flat } from './names.js';

export const GEN_V = 1; // se sube cuando se decide mejor: todas se vuelven a ordenar con lo que ya se sabe de cada una

// La onda de cada uno son las siete barras del logo puestas a su ritmo: el reguetón marca el 3-3-2; la electrónica, el bombo a negras;
// el reggae, el contratiempo; una banda sonora, un crescendo. El último dato es el nombre corto, para los sitios pequeños.
const LIST = [
  ['reggaeton', 'Reguetón', '#ce4700', [100, 34, 46, 100, 34, 46, 88]],
  ['trap', 'Trap y rap latino', '#c2152f', [100, 26, 52, 26, 70, 26, 100], 'Trap latino'],
  ['rap', 'Hip-hop', '#986600', [46, 100, 40, 70, 40, 100, 46]],
  ['phonk', 'Phonk y funk', '#7622c8', [100, 72, 100, 22, 100, 72, 100], 'Phonk'],
  ['pop', 'Pop', '#d42281', [36, 66, 100, 74, 100, 66, 36]],
  ['poplat', 'Pop latino', '#bb1ba5', [44, 84, 56, 100, 56, 84, 44]],
  ['indie', 'Indie', '#1c7f55', [30, 44, 72, 50, 88, 60, 38]],
  ['rock', 'Rock', '#1e5ba1', [70, 100, 56, 92, 48, 100, 80]],
  ['metal', 'Metal', '#4a4d56', [100, 88, 100, 78, 100, 88, 100]],
  ['electro', 'Electrónica', '#017d9f', [100, 24, 100, 24, 100, 24, 100]],
  ['rnb', 'R&B y soul', '#5550c0', [28, 50, 82, 100, 82, 50, 28], 'R&B'],
  ['jpop', 'Anime y J-pop', '#c64060', [24, 52, 34, 68, 48, 86, 100], 'J‑pop'],
  ['kpop', 'K-pop', '#9d47bf', [100, 60, 82, 40, 82, 60, 100], 'K‑pop'],
  ['tropical', 'Salsa y bachata', '#b45700', [90, 30, 90, 48, 100, 62, 30], 'Tropical'],
  ['cumbia', 'Cumbia y vallenato', '#7e6f01', [48, 96, 48, 58, 96, 48, 58], 'Cumbia'],
  ['mex', 'Corridos y rancheras', '#9c470d', [100, 46, 46, 90, 40, 40, 66], 'Corridos'],
  ['reggae', 'Reggae y afro', '#367b24', [24, 100, 24, 100, 24, 100, 24], 'Reggae'],
  ['bso', 'Bandas sonoras y juegos', '#2d5c82', [18, 28, 40, 54, 70, 86, 100], 'Soundtrack'],
  ['chill', 'Lo-fi y chill', '#047879', [26, 38, 48, 54, 48, 38, 26], 'Lo‑fi'],
  ['folk', 'Folk y cantautores', '#626930', [44, 66, 44, 74, 44, 66, 44], 'Folk'],
  ['jazz', 'Jazz y blues', '#2e4b83', [52, 30, 92, 42, 74, 26, 62], 'Jazz'],
  ['clasica', 'Clásica', '#726042', [18, 42, 78, 100, 90, 56, 22]],
  ['brasil', 'Música brasileña', '#598005', [70, 42, 100, 60, 42, 92, 52], 'Brasil'],
  ['flamenco', 'Flamenco', '#b71a18', [32, 42, 100, 32, 42, 100, 66]],
  ['otros', 'Otras', '#515b6c', [40, 60, 40, 60, 40, 60, 40]],
];
export const GENRES = new Map(LIST.map(([id, name, color, wave, short]) => [id, { id, name, short: short || name, color, wave }]));
export const NONE = { id: '', name: 'Por ordenar', short: 'Por ordenar', color: '#515b6c', wave: [16, 16, 16, 16, 16, 16, 16] };
export const genre = (id) => GENRES.get(id) || NONE;

// Un dibujo en dos capas, para que puedan bailar a destiempo.
const twin = (a, b, cls = '') => `<span class="wave${cls}" aria-hidden="true"><svg viewBox="0 0 58 40">${a}</svg><svg viewBox="0 0 58 40">${b}</svg></span>`;
const bars = (hs, step, take, at = 3) => `<path d="${hs.map((h, i) => (take(i) ? `M${(at + i * step).toFixed(2)} ${(20 - h * 0.17).toFixed(1)}v${(h * 0.34).toFixed(1)}` : '')).join('')}"/>`;
// La onda: siete barras, igual que el logo. En una capa van las impares y en la otra, las pares.
export const wave = (g) => twin(bars(g.wave, 8.67, (i) => !(i % 2)), bars(g.wave, 8.67, (i) => i % 2));

// Las versiones: no son un tipo de música, pero sirven para encontrarlas. El último dato es el nombre corto, para su ficha.
export const VERSIONS = [
  ['sped', 'Aceleradas y nightcore', /\b(sped up|speed up|spedup|nightcore|speed songs?|acelerad[ao]|fast version)\b/, 'Aceleradas'],
  ['slowed', 'Ralentizadas', /\b(slowed|slowed down|reverb|slow version|ralentizad[ao])\b/],
  ['remix', 'Remixes y mashups', /\b(remix|rmx|mashup|bootleg|edit audio|vip mix)\b/, 'Remixes'],
  ['live', 'En directo', /\b(en vivo|en directo|live (at|in|from|on|session|version|performance)|live$|unplugged|tiny desk|mtv live|concierto)\b/],
  ['instr', 'Instrumentales', /\b(instrumental|karaoke|backing track|piano (cover|version)|solo piano)\b/, 'Instrumental'],
];
// Su color y un dibujo que se comporta como ellas: las aceleradas van apretadas; las ralentizadas, anchas y con eco; en un remix se cruzan dos
// ondas; un directo llega de lejos, y una instrumental son teclas.
export const VERSION_LOOK = {
  sped: ['#cc4310', twin(...[0, 1].map((k) => bars([38, 74, 52, 100, 60, 88, 44, 100, 66, 84, 48, 94, 58], 4.33, (i) => i % 2 === k)), ' thin')],
  slowed: ['#5a3cc2', twin(bars([52, 100, 74, 90], 14.5, () => true, 5), bars([52, 100, 74, 90], 14.5, () => true, 11.5), ' slow')],
  remix: ['#b3179a', twin('<path d="M3 20C8 0 14 0 20.3 20S32.7 40 37.7 20 50 0 55 20"/>', '<path d="M3 20C8 40 14 40 20.3 20S32.7 0 37.7 20 50 40 55 20"/>', ' cross')],
  live: ['#a5560c', twin('<path d="M29 36v.01M19.5 36a9.5 9.5 0 0 1 19 0M2 36a27 27 0 0 1 54 0"/>', '<path d="M10.8 36a18.2 18.2 0 0 1 36.4 0"/>', ' arcs')],
  instr: ['#41506a', twin(`<path class="k" d="${[0, 1, 2, 3, 4].map((i) => `M${3 + i * 10.6} 4h9.4v30a2.4 2.4 0 0 1-2.4 2.4h-4.6a2.4 2.4 0 0 1-2.4-2.4z`).join('')}"/>`, `<path class="k" d="${[0, 1, 3].map((i) => `M${9.6 + i * 10.6} 4h6.8v17a1.8 1.8 0 0 1-1.8 1.8h-3.2a1.8 1.8 0 0 1-1.8-1.8z`).join('')}"/>`, ' keys')],
};
// Las versiones que dice el nombre de una canción.
export const versionsOf = (t) => { const f = flat(`${t.title} ${t.fileName || ''}`); return VERSIONS.filter(([, , re]) => re.test(f)).map(([id]) => id); };

// Los idiomas: su color y la palabra «canción» en cada uno.
export const LANG_LOOK = {
  es: ['#c93a1c', 'canción'], en: ['#2159b8', 'song'], ja: ['#bd2a5b', '歌'], ko: ['#7a3fc4', '노래'], pt: ['#167a4a', 'canção'],
  ru: ['#3c4fb5', 'песня'], fr: ['#4a5f9e', 'chanson'], it: ['#3d7a26', 'canzone'], de: ['#806400', 'Lied'], ca: ['#a84d08', 'cançó'],
};
export const LANGS = { es: 'En español', en: 'En inglés', ja: 'En japonés', ko: 'En coreano', pt: 'En portugués', ru: 'En ruso', fr: 'En francés', it: 'En italiano', de: 'En alemán', ca: 'En catalán' };

// Lo que reconoce la red que escucha las canciones (genre-net.js), en el orden en que lo dice.
export const EAR_KEYS = 'hiphop rapping afrobeat reggae africa latin ska electronic edm house techno trance dubstep dnb electronica dance rock punk grunge rocknroll prog psych eguitar metal angry independent rnb soul funk jazz swing blues country folk bluegrass classical opera orchestra ambient newage background salsa flamenco soundtrack theme game pop singing song happy tender children christmas funny asia drums synth aguitar piano exciting sad scary speech music'.split(' ');
