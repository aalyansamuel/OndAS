// bg-worker.js — Trabajo en segundo plano: importar canciones, leer las letras para buscar en ellas, preparar carátulas e igualar el volumen.
// Así la app sigue respondiendo aunque se estén añadiendo mil canciones.
import './db-schema.js';
import * as DB from './db.js';
import { processFile, store, makeArt, makeMid, putArt, isFull, CAN_DRAW } from './media.js';
import { lyricTexts } from './lyrics.js';

const known = new Set();     // carátulas ya guardadas

const post = (id, msg) => self.postMessage({ id, ...msg });

// ───────────────────────── Importar ─────────────────────────

async function importBatch(id, { files }) {
  const ready = [];
  for (const { i, file, key, at, ref } of files) {
    try {
      ready.push({ i, ref, ...(await processFile(file, key, known, at)) });
    } catch (e) {
      post(id, { part: { i, error: String(e?.message || e) } });
    }
  }
  const save = async (list) => {
    await store(DB, list);
    for (const r of list) {
      post(id, { part: { i: r.i, t: r.t, lyr: r.lyr, art: r.art ? { id: r.art.id, color: r.art.color } : null } });
    }
  };
  if (!ready.length) return {};
  try {
    await save(ready);
  } catch (e) {
    // Si no caben todas a la vez, se guardan de una en una hasta donde llegue.
    for (const r of ready) {
      try {
        await save([r]);
      } catch (err) {
        if (r.art) known.delete(r.art.id);
        if (isFull(err)) return { full: true };
        post(id, { part: { i: r.i, error: String(err?.message || err) } });
      }
    }
  }
  return {};
}

// ───────────────────────── Mensajes ─────────────────────────

const HANDLERS = {
  // Al empezar una importación, la app dice qué carátulas tiene guardadas.
  async 'import-init'(id, { arts }) { known.clear(); for (const a of arts) known.add(a); return {}; },
  import: importBatch,
  // Texto de las letras para buscar en ellas.
  async 'ly-texts'(id) { await lyricTexts(DB, (part) => post(id, { part })); return {}; },
  // Portadas de tamaño medio para las canciones importadas con versiones anteriores.
  async 'art-mid'(id, { ids }) {
    if (!CAN_DRAW) return { done: [] };
    const done = [];
    for (const a of ids) {
      const rec = await DB.get('art', a).catch(() => null);
      if (rec?.mid) { done.push(a); continue; }
      if (!rec || !rec.full) continue;
      try {
        rec.mid = await makeMid(rec.full);
        await DB.put('art', rec, a);
        done.push(a);
      } catch { /* se queda la miniatura */ }
    }
    return { done };
  },
  // Quita las franjas a las carátulas que ya estaban guardadas (ver frameOf en media.js). Devuelve las que han cambiado.
  async 'art-trim'(id, { ids }) {
    if (!CAN_DRAW) return { done: [], cant: true };
    const done = [];
    for (const a of ids) {
      const rec = await DB.get('art', a).catch(() => null);
      if (!rec?.full) continue;
      const art = await makeArt(rec.full, true).catch(() => null); // una que no se puede leer se queda como está
      if (!art) continue;
      await DB.batch(['art'], (s) => putArt(s('art'), { id: a, ...art }));
      done.push([a, art.color]);
    }
    return { done };
  },
  // De qué tipo de música es cada canción (ver sorter.js).
  async sort(id, { items, mine }) { return { list: await (await import('./sorter.js')).sortSongs(DB, items, mine) }; },
  // Lo fuerte que suena cada canción (ver level.js).
  async level(id, { job, ...data }) { return (await import('./level.js')).JOBS[job](data); },
  // Cortar y comprimir el sonido de un vídeo para compartir (ver clip.js).
  async clip(id, { job, ...data }) { return (await import('./clip.js')).JOBS[job](data); },
  async 'art-colors'() {
    const colors = {};
    for (const [a, rec] of await DB.entries('art')) if (rec.color) colors[a] = rec.color;
    return { colors };
  },
};

self.onmessage = async ({ data }) => {
  const { id, type } = data;
  if (type === 'bye') { await DB.shut(); self.close(); return; } // antes de cerrarse suelta la base de datos (ver db.js)
  try {
    const { give = [], ...result } = (await HANDLERS[type](id, data)) || {}; // give: lo que se entrega en vez de copiarlo
    self.postMessage({ id, result }, give);
  } catch (e) {
    post(id, { error: String(e?.message || e) });
  }
};
post(0, { ready: true, draw: CAN_DRAW });
