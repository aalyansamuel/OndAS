// move.js — Llevar la biblioteca a otro icono o a otro iPhone: reparte las canciones en tandas para sacarlas a la app Archivos
// y, cuando vuelven a entrar, reconoce cuál es cada una aunque el sistema le haya cambiado el nombre.

const SONG = /\.(mp3|m4a|m4b|aac|flac|ogg|oga|opus|wav|aif|aiff|webm|mp4)$/i;
const EXT = { 'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/aac': '.aac', 'audio/flac': '.flac', 'audio/ogg': '.ogg', 'audio/wav': '.wav', 'audio/aiff': '.aiff', 'audio/webm': '.webm' };
export const COPY_NAME = 'Onda - listas y letras.json';

// Recorta sin partir un carácter: el iPhone no admite nombres de más de 255 bytes.
const enc = new TextEncoder();
function fit(text, max) {
  let out = '';
  let n = 0;
  for (const c of text) {
    n += enc.encode(c).length;
    if (n > max) break;
    out += c;
  }
  return out;
}

// Nombre con el que sale cada canción (id → nombre): el de su archivo, sin los caracteres que el sistema cambia y sin repetir.
// kept: los nombres con los que ya han salido otras, para que ninguna tanda pise un archivo de la anterior.
export function fileNames(tracks, kept = {}) {
  const used = new Set(Object.values(kept).map((n) => n.toLowerCase()));
  const names = new Map(Object.entries(kept));
  for (const t of tracks) {
    if (names.has(t.id)) continue;
    const raw = String(t.fileName || t.title || '').normalize('NFC');
    const ext = raw.match(SONG)?.[0] || EXT[t.type] || '.mp3';
    const clean = raw.replace(SONG, '').replace(/[\\/:*?"<>|%\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '');
    const base = fit(clean, 200) || 'Canción';
    let name = base + ext;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n})${ext}`;
    used.add(name.toLowerCase());
    names.set(t.id, name);
  }
  return names;
}

// Safari carga en memoria todo lo que se comparte de una vez, así que se hacen tandas de hasta `bytes` o `max` canciones.
export function parts(tracks, { bytes, max }) {
  const out = [];
  let sum = 0;
  for (const t of tracks) {
    const size = t.size || 0;
    if (!out.length || out[out.length - 1].length >= max || sum + size > bytes) { out.push([]); sum = 0; }
    out[out.length - 1].push(t);
    sum += size;
  }
  return out;
}

// Qué canción de la biblioteca es cada una de la copia (x → t): por su nombre y tamaño o, si no coincide, entre las que
// ocupan exactamente lo mismo, por su huella o por las letras del nombre. print(t) da la huella de una canción guardada.
export async function matchTracks(list, tracks, print) {
  const sizeOf = (x) => Number(x.key.slice(x.key.lastIndexOf('|') + 1));
  const letters = (s) => String(s || '').replace(SONG, '').normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const byKey = new Map(tracks.map((t) => [t.key, t]));
  const free = new Set(tracks);
  const found = new Map();
  const rest = [];
  const take = (x, t) => { found.set(x, t); free.delete(t); };
  for (const x of list) {
    if (!x?.key) continue;
    const t = [byKey.get(x.key), x.as && byKey.get(`${x.as}|${sizeOf(x)}`)].find((y) => y && free.has(y));
    if (t) take(x, t); else rest.push(x);
  }
  if (!rest.length || !free.size) return found;
  const bySize = new Map();
  for (const t of free) { if (bySize.has(t.size)) bySize.get(t.size).push(t); else bySize.set(t.size, [t]); }
  for (const x of rest) {
    const same = (bySize.get(sizeOf(x)) || []).filter((t) => free.has(t));
    let t = null;
    if (x.print) { for (const y of same) if ((await print(y).catch(() => '')) === x.print) { t = y; break; } }
    else { const name = letters(x.key.slice(0, x.key.lastIndexOf('|'))); t = same.find((y) => letters(y.fileName) === name); }
    if (t) take(x, t);
  }
  return found;
}
