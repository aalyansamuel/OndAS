// log.js — El diario de lo que se escucha, mes a mes, para «Tu resumen».
//
// De cada mes se guarda cuánto se ha escuchado cada día y a cada hora, y de cada canción, cuánto y cuántas veces. No sale del móvil. Ocupa unos
// 30 KB al mes. Se escribe cada poco, al parar la música y al salir de la app, no a cada segundo.

const two = (n) => String(n).padStart(2, '0');
export const monthOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}`;
const blank = () => ({ d: {}, h: new Array(24).fill(0), s: {}, u: 0 }); // d: día → segundos. h: por horas. s: canción → [segundos, veces]. u: sin saber el día
const KEY = (m) => `log:${m}`;

// Suma lo de un mes a otro.
function add(to, from) {
  for (const [k, v] of Object.entries(from.d)) to.d[k] = (to.d[k] || 0) + v;
  from.h.forEach((v, i) => { to.h[i] += v; });
  for (const [id, [secs, n]] of Object.entries(from.s)) { const x = to.s[id] ||= [0, 0]; x[0] += secs; x[1] += n; }
  to.u += from.u || 0;
  return to;
}
// Se queda con lo mayor de cada cosa.
function most(to, from) {
  for (const [k, v] of Object.entries(from.d || {})) to.d[k] = Math.max(to.d[k] || 0, v);
  (from.h || []).forEach((v, i) => { to.h[i] = Math.max(to.h[i], v); });
  for (const [id, [a, n]] of Object.entries(from.s || {})) { const x = to.s[id] ||= [0, 0]; x[0] = Math.max(x[0], a); x[1] = Math.max(x[1], n); }
  to.u = Math.max(to.u, from.u || 0);
  return to;
}
const round = (r) => ({
  d: Object.fromEntries(Object.entries(r.d).map(([k, v]) => [k, Math.round(v)])), h: r.h.map(Math.round),
  s: Object.fromEntries(Object.entries(r.s).map(([k, [a, n]]) => [k, [Math.round(a), n]])), u: Math.round(r.u),
});

export class Diary {
  constructor(db) {
    this.db = db;
    this.key = '';
    this.rec = blank();
    this.ready = null; // cuando acabe de leerse lo que había de este mes
    this.here = false; // y si se ha podido
    this.dirty = false;
    this.saved = 0;
  }

  // El mes de ahora. Lo que llegue antes de haberlo leído se suma después.
  now(date = new Date()) {
    const key = monthOf(date);
    if (key !== this.key) {
      if (this.key) this.flush();
      const rec = blank();
      Object.assign(this, { key, rec, dirty: false, here: false });
      this.#read(key, rec);
    }
    return this.rec;
  }
  #read(key, rec) {
    this.ready = this.db.get('kv', KEY(key)).then((old) => { if (old) add(rec, old); if (this.rec === rec) this.here = true; return true; }, () => false);
  }
  hear(id, secs, date = new Date()) {
    const r = this.now(date);
    r.d[date.getDate()] = (r.d[date.getDate()] || 0) + secs;
    r.h[date.getHours()] += secs;
    (r.s[id] ||= [0, 0])[0] += secs;
    this.dirty = true;
    if (Date.now() - this.saved > 60000) this.flush();
  }
  play(id, date = new Date()) {
    (this.now(date).s[id] ||= [0, 0])[1]++;
    this.dirty = true;
  }
  // now: la app se está yendo (ver db.js).
  flush(now = false) {
    if (!this.dirty) return Promise.resolve();
    const { key, rec } = this;
    const save = () => this.db.batch(['kv'], (s) => s('kv').put(round(rec), KEY(key)), { now });
    // Sin haber leído lo que había no se puede guardar, porque lo borraría: se vuelve a leer y se deja para la próxima vez.
    const late = (ok) => { if (ok) return save(); if (this.rec === rec) this.#read(key, rec); throw new Error('sin leer'); };
    this.dirty = false;
    this.saved = Date.now();
    return (this.here ? save() : this.ready.then(late)).catch(() => { if (this.rec === rec) this.dirty = true; });
  }

  // Los meses que hay, del más nuevo al más viejo: { '2026-12': {…} }
  async all() {
    this.now();
    await this.ready;
    await this.flush();
    const list = (await this.db.page('kv', 'log:', 600, 'log:\uffff')).map(([k, r]) => [k.slice(4), r]);
    return Object.fromEntries(list.sort((a, b) => (a[0] < b[0] ? 1 : -1)));
  }

  // La primera vez: de lo escuchado antes de llevar este diario solo se sabe el total de cada canción y cuándo sonó por última vez. Esa última vez
  // va a su día y a su hora; lo demás, al mismo mes, sin día.
  async begin(tracks, heardOf) {
    const months = {};
    for (const t of tracks) {
      const secs = heardOf(t);
      if (!secs && !t.playCount) continue;
      const at = new Date(t.lastPlayedAt || t.addedAt || Date.now());
      const r = months[monthOf(at)] ||= blank();
      const last = Math.min(secs, t.duration || 0);
      r.s[t.id] = [secs, t.playCount || 0];
      r.d[at.getDate()] = (r.d[at.getDate()] || 0) + last;
      r.h[at.getHours()] += last;
      r.u += secs - last;
    }
    await this.#mix(months);
  }
  // Lo que venía en una copia. Con lo mayor de cada cosa: así, importarla dos veces no cuenta doble.
  bring(months) { return this.#mix(months); }
  async #mix(months) {
    this.now();
    await this.ready;
    for (const [m, r] of Object.entries(months)) {
      if (m === this.key) { most(this.rec, r); this.dirty = true; continue; }
      await this.db.put('kv', round(most(add(blank(), (await this.db.get('kv', KEY(m))) || blank()), r)), KEY(m));
    }
    await this.flush();
  }
  // Una canción repetida que se quita: lo suyo pasa a la que se queda.
  async move(from, to) {
    for (const [m, r] of Object.entries(await this.all())) {
      const mine = m === this.key ? this.rec : r;
      let any = false;
      for (const id of Object.keys(mine.s)) if (from.has(id)) { const x = mine.s[to(id)] ||= [0, 0]; x[0] += mine.s[id][0]; x[1] += mine.s[id][1]; delete mine.s[id]; any = true; }
      if (!any) continue;
      if (m === this.key) this.dirty = true; else await this.db.put('kv', round(mine), KEY(m));
    }
    await this.flush();
  }
}

// Junta varios meses en uno. Con un año, además, cuánto se escuchó en cada mes.
export function sum(recs) { return recs.reduce(add, blank()); }
export const total = (r) => Object.values(r.d).reduce((a, b) => a + b, 0) + (r.u || 0);

// Los días seguidos con música, los más que haya habido. days: los días del mes con algo escuchado.
export function streak(days) {
  let [best, run, last] = [0, 0, -9];
  for (const d of days.map(Number).sort((a, b) => a - b)) { run = d === last + 1 ? run + 1 : 1; last = d; best = Math.max(best, run); }
  return best;
}
