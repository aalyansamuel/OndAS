// bg-worker.js — Trabajo en segundo plano: importar canciones, buscar dentro de las letras y preparar carátulas.
// Así la app sigue respondiendo aunque se estén añadiendo mil canciones.
import './db-schema.js';
import * as DB from './db.js';
import { processFile, store, makeMid, isFull, CAN_DRAW } from './media.js';
import { parseLRC, norm } from './lyrics.js';

const known = new Set();     // carátulas ya guardadas
let texts = null;            // letra de cada canción, lista para buscar (id → { lines, text })

const post = (id, msg) => self.postMessage({ id, ...msg });

// ───────────────────────── Importar ─────────────────────────

async function importBatch(id, { files }) {
  const ready = [];
  for (const { i, file, key, at } of files) {
    try {
      ready.push({ i, ...(await processFile(file, key, known, at)) });
    } catch (e) {
      post(id, { part: { i, error: String(e?.message || e) } });
    }
  }
  const save = async (list) => {
    await store(DB, list);
    for (const r of list) {
      if (r.lyr && texts) texts.set(r.t.id, prepare(r.lyr));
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

// ───────────────────────── Buscar en las letras ─────────────────────────

function prepare(rec) {
  const parsed = rec ? parseLRC(rec.lrc || rec.plain || '') : null;
  if (!parsed) return null;
  return { text: norm(parsed.plain), plain: parsed.plain };
}

async function loadTexts() {
  if (texts) return;
  const map = new Map();
  for (const [id, rec] of await DB.entries('lyrics')) {
    const p = prepare(rec);
    if (p) map.set(id, p);
  }
  texts = map;
}
let loading = null;
const ensureTexts = () => { if (!loading) loading = loadTexts().catch((e) => { loading = null; throw e; }); return loading; };

function snippet(p, q) {
  const line = p.plain.split('\n').find((l) => norm(l).includes(q));
  if (line) return { line: line.trim() };
  const i = p.text.indexOf(q);
  const a = Math.max(0, p.text.lastIndexOf(' ', Math.max(0, i - 12)));
  const b = Math.min(p.text.length, i + q.length + 40);
  return { before: (a > 0 ? '…' : '') + p.text.slice(a, i), match: p.text.slice(i, i + q.length), after: p.text.slice(i + q.length, b) + (b < p.text.length ? '…' : '') };
}

// ───────────────────────── Mensajes ─────────────────────────

const HANDLERS = {
  // Al empezar una importación, la app dice qué carátulas tiene guardadas.
  async 'import-init'(id, { arts }) { known.clear(); for (const a of arts) known.add(a); return {}; },
  import: importBatch,
  async 'ly-index'() { await ensureTexts(); return { n: texts.size }; },
  async 'ly-search'(id, { q, max = 25 }) {
    await ensureTexts();
    const nq = norm(q);
    const found = [];
    if (nq.length >= 3) {
      for (const [tid, p] of texts) {
        if (p.text.includes(nq)) found.push([tid, snippet(p, nq)]);
        if (found.length >= max) break;
      }
    }
    return { found };
  },
  async 'ly-set'(id, { track, rec }) {
    if (!texts && !loading) return {}; // aún no se ha cargado: se leerá de la base de datos
    await ensureTexts();
    const p = prepare(rec);
    if (p) texts.set(track, p); else texts.delete(track);
    return {};
  },
  async 'ly-clear'() { texts = null; loading = null; known.clear(); return {}; },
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
  async 'art-colors'() {
    const colors = {};
    for (const [a, rec] of await DB.entries('art')) colors[a] = rec.color;
    return { colors };
  },
};

self.onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    post(id, { result: (await HANDLERS[type](id, data)) || {} });
  } catch (e) {
    post(id, { error: String(e?.message || e) });
  }
};
post(0, { ready: true, draw: CAN_DRAW });
