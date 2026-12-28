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

// La onda como dibujo: siete barras, igual que el logo.
export const wave = (g, cls = 'wave') => `<svg class="${cls}" viewBox="0 0 58 40" aria-hidden="true"><path d="${g.wave.map((h, i) => `M${3 + i * 8.67} ${(20 - h * 0.17).toFixed(1)}v${(h * 0.34).toFixed(1)}`).join('')}"/></svg>`;

// Las versiones: no son un tipo de música, pero sirven para encontrarlas.
export const VERSIONS = [
  ['sped', 'Aceleradas y nightcore', /\b(sped up|speed up|spedup|nightcore|speed songs?|acelerad[ao]|fast version)\b/],
  ['slowed', 'Ralentizadas', /\b(slowed|slowed down|reverb|slow version|ralentizad[ao])\b/],
  ['remix', 'Remixes y mashups', /\b(remix|rmx|mashup|bootleg|edit audio|vip mix)\b/],
  ['live', 'En directo', /\b(en vivo|en directo|live (at|in|from|on|session|version|performance)|live$|unplugged|tiny desk|mtv live|concierto)\b/],
  ['instr', 'Instrumentales', /\b(instrumental|karaoke|backing track|piano (cover|version)|solo piano)\b/],
];
// Las versiones que dice el nombre de una canción.
export const versionsOf = (t) => { const f = flat(`${t.title} ${t.fileName || ''}`); return VERSIONS.filter(([, , re]) => re.test(f)).map(([id]) => id); };

export const LANGS = { es: 'En español', en: 'En inglés', ja: 'En japonés', ko: 'En coreano', pt: 'En portugués', ru: 'En ruso', fr: 'En francés', it: 'En italiano', de: 'En alemán', ca: 'En catalán' };
