// folder.js — Carpeta vinculada (Chrome y Edge, en el ordenador y en Android).
// Mira qué hay dentro, recuerda lo que ya ha visto y dice qué ha cambiado. No toca la biblioteca: de eso se encarga app.js.
import * as DB from './db.js';

export const SUPPORTED = 'showDirectoryPicker' in self;
const DEEP = 8;            // niveles de subcarpetas que se miran
const SETTLE = 3000;       // un archivo tocado hace menos de esto puede estar aún copiándose

// ───────────────────────── Memoria de la carpeta ─────────────────────────
// files: ruta → { s: tamaño, m: fecha, id: canción } o { s, m, st: 'bad' | 'video' }
// drop: «nombre|tamaño» de lo que se ha quitado de Onda, para que no vuelva a entrar solo.

export const newIndex = (name) => ({ v: 1, name, linkedAt: Date.now(), checkedAt: 0, always: false, no: 0, files: {}, drop: {} });
export async function readIndex(name) {
  const ix = await DB.get('kv', 'folderIndex').catch(() => null);
  return ix && ix.v === 1 && ix.name === name ? ix : newIndex(name);
}
export const saveIndex = (ix) => DB.put('kv', ix, 'folderIndex').catch(() => {});
export const forget = () => DB.batch(['kv'], (s) => { s('kv').delete('folder'); s('kv').delete('folderIndex'); }).catch(() => {});

// ───────────────────────── Leer la carpeta ─────────────────────────

const breathe = () => new Promise((r) => setTimeout(r, 0));

// Recorre la carpeta sin abrir los archivos: en Android abrirlos uno a uno es lentísimo.
// Devuelve { songs: ruta → acceso al archivo, others: [rutas], broken: [subcarpetas que no se han podido leer] }
// keep(ruta): si hará falta abrirlo; de los demás solo se guarda que están.
async function walk(root, isAudio, keep, onTick) {
  const songs = new Map();
  const others = [];
  const broken = [];
  let n = 0;
  const into = async (dir, base, depth) => {
    for await (const h of dir.values()) {
      if (!h.name || h.name.startsWith('.')) continue; // sin nombre: el sistema no ha sabido leerlo
      if (h.kind === 'directory') {
        if (depth >= DEEP) continue;
        try { await into(h, `${base}${h.name}/`, depth + 1); } catch (e) {
          if (e.name === 'NotAllowedError') throw e;
          broken.push(`${base}${h.name}/`);
        }
      } else if (isAudio(h.name)) songs.set(base + h.name, keep(base + h.name) ? h : null);
      else others.push(base + h.name);
      if (++n % 250 === 0) { onTick?.(n); await breathe(); }
    }
  };
  await into(root, '', 0);
  return { songs, others, broken };
}

// Ejecuta fn sobre una lista, unos cuantos a la vez.
async function pool(list, size, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, list.length) }, async () => { while (i < list.length) { const k = i++; await fn(list[k], k); } }));
}

const baseName = (path) => path.slice(path.lastIndexOf('/') + 1);

// Compara la carpeta con lo que se recordaba.
//   fresh:   [{ path, name, file, handle }] archivos nuevos
//   changed: los mismos datos, de archivos conocidos cuyo contenido ha cambiado
//   moved:   [{ from, path, handle }] archivos conocidos que ahora están en otro sitio o tienen otro nombre
//   gone:    [rutas] que ya no están; back: las que faltaban y han vuelto
//   later:   true si había algo a medio copiar y conviene volver a mirar en unos segundos
// light: no abre los conocidos (Android). full: los comprueba todos aunque tarde.
export async function scan(root, ix, { isAudio, light = false, full = false, onTick } = {}) {
  const { songs, others, broken } = await walk(root, isAudio, (path) => full || !light || !ix.files[path], onTick);
  const out = { fresh: [], changed: [], moved: [], gone: [], others, broken, total: songs.size, later: false, back: [...songs.keys()].filter((p) => ix.files[p]?.gone) };

  // Los conocidos se abren para ver si han cambiado, salvo que abrir archivos sea lento y no se haya pedido expresamente.
  const known = [];
  const unknown = [];
  for (const [path, handle] of songs) if (handle) (ix.files[path] ? known : unknown).push([path, handle]);
  const open = async ([path, handle]) => {
    try { return { path, name: baseName(path), handle, file: await handle.getFile() }; } catch (e) {
      if (e.name === 'NotAllowedError') throw e;
      return null; // ha desaparecido mientras se miraba, o es un acceso directo roto
    }
  };
  if (known.length) {
    const sample = known.slice(0, 12);
    const t0 = performance.now();
    const check = async (x) => {
      const r = await open(x);
      const old = ix.files[x[0]];
      if (r && old && (r.file.size !== old.s || r.file.lastModified !== old.m)) out.changed.push(r);
    };
    await pool(sample, 6, check);
    if (full || (performance.now() - t0) / sample.length < 4) await pool(known.slice(12), 12, check);
  }

  let opened = 0;
  await pool(unknown, 12, async (x) => {
    const r = await open(x);
    if (++opened % 40 === 0) onTick?.(opened, unknown.length);
    if (!r) return;
    if (Date.now() - r.file.lastModified < SETTLE && Date.now() >= r.file.lastModified) { out.later = true; return; }
    out.fresh.push(r);
  });

  // Lo que ya no está. Si una subcarpeta no se ha podido leer, lo de dentro no se da por perdido.
  const missing = Object.keys(ix.files).filter((p) => !songs.has(p) && !broken.some((b) => p.startsWith(b)));
  if (missing.length && out.fresh.length) {
    // Mismo tamaño y misma fecha (o mismo nombre y tamaño) en otra ruta: es el mismo archivo, movido o con otro nombre.
    const bySign = new Map();
    for (const p of missing) {
      const f = ix.files[p];
      bySign.set(`${f.s}|${f.m}`, p);
      bySign.set(`${baseName(p)}|${f.s}`, p);
    }
    const used = new Set();
    out.fresh = out.fresh.filter((r) => {
      const from = bySign.get(`${r.name}|${r.file.size}`) || bySign.get(`${r.file.size}|${r.file.lastModified}`);
      if (!from || used.has(from)) return true;
      used.add(from);
      out.moved.push({ from, path: r.path, name: r.name, handle: r.handle, file: r.file });
      return false;
    });
    out.gone = missing.filter((p) => !used.has(p));
  } else out.gone = missing;
  // En el orden en que se ven en la carpeta, no en el que han ido llegando.
  const col = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
  out.fresh.sort((a, b) => col.compare(a.path, b.path));
  return out;
}

// Acceso a un archivo a partir de su ruta.
export async function handleAt(root, path) {
  const parts = path.split('/');
  let dir = root;
  for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
  return dir.getFileHandle(parts[parts.length - 1]);
}

export async function remove(root, path) {
  const parts = path.split('/');
  let dir = root;
  for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
  await dir.removeEntry(parts[parts.length - 1]);
}

// ───────────────────────── Vigilarla mientras la app está abierta ─────────────────────────
// Solo en el ordenador (Chrome y Edge 133 o posterior). Avisa cuando la carpeta lleva un par de segundos quieta.

export function watch(root, onChange) {
  if (!('FileSystemObserver' in self)) return null;
  let timer = 0;
  try {
    const ob = new self.FileSystemObserver((records) => {
      if (!records.some((r) => r.type !== 'unknown')) return;
      clearTimeout(timer);
      timer = setTimeout(onChange, 2200);
    });
    ob.observe(root, { recursive: true }).catch(() => {});
    return () => { clearTimeout(timer); ob.disconnect(); };
  } catch { return null; }
}
