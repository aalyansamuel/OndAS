// Pequeño envoltorio de IndexedDB con promesas.
//
// En el iPhone, la base de datos se puede quedar colgada: lo que se le pide no contesta nunca, ni siquiera con un error, hasta que se vuelve a abrir
// la app. Safari hace las escrituras de una en una y, si una no termina, las que esperan detrás tampoco dejan leer lo que iban a cambiar: así había
// letras que no llegaban. Por eso:
//  · Aquí también se hace cola, y a Safari le llega una sola escritura cada vez. Si esa no termina, lo demás se sigue leyendo.
//  · Lo que tarda demasiado da un error (code: 'stuck') en lugar de dejar a la app esperando para siempre. Si al final contesta, se avisa.
const schema = self.ONDA_DB;
let dbPromise = null;

export function open() {
  if (!dbPromise) {
    const p = schema.open().then((db) => {
      const gone = () => { if (dbPromise === p) dbPromise = null; };
      db.onversionchange = () => { gone(); db.close(); };
      db.onclose = gone; // la ha cerrado el sistema (en iPhone pasa tras mucho rato en segundo plano)
      return db;
    });
    dbPromise = p;
    p.catch(() => { if (dbPromise === p) dbPromise = null; });
  }
  return dbPromise;
}

// Si la conexión se ha caído, se abre otra y se repite una vez. Repetir es seguro: todo se guarda con su clave.
const lost = (e) => !!e && (e.name === 'InvalidStateError' || (e.name === 'UnknownError' && /connection|lost|clos/i.test(e.message || '')));
async function use(fn) {
  const p = open();
  try { return await fn(await p); } catch (e) {
    if (!lost(e)) throw e;
    if (dbPromise === p) dbPromise = null;
    return fn(await open());
  }
}

// ───────────────────────── Lo que tarda demasiado ─────────────────────────

const READ = 15000;
const WRITE = 15000;
const HEAVY = 120000; // si hay canciones de por medio, cada una son varios megas
const busy = new Set();  // lo que aún no ha contestado
const late = new Set();  // y de eso, lo que ya ha pasado de su hora
let jam = 0;             // escrituras que no terminan: mientras tanto no se manda ninguna más
let watch = 0;
let last = 0;
let tell = null;

// ¿Hay algo colgado? 'read' o 'write' (que también cuenta como lectura), o ''.
export const stuck = () => (jam ? 'write' : late.size ? 'read' : '');
// Avisa cuando se cuelga y cuando vuelve a contestar.
export const onStuck = (fn) => { tell = fn; };
export const isStuck = (e) => e?.code === 'stuck';
const stuckError = () => Object.assign(new Error('La base de datos no contesta'), { code: 'stuck' });

// Solo cuenta el tiempo con la app en marcha: en segundo plano, el iPhone la congela, y al volver no se ha pasado nadie de su hora.
function look() {
  const now = performance.now();
  const gone = Math.min(now - last, 1200);
  last = now;
  for (const x of busy) if (!x.over && (x.left -= gone) <= 0) x.expire();
  if (!busy.size) { clearInterval(watch); watch = 0; }
}
function within(p, ms, write = false) {
  return new Promise((resolve, reject) => {
    const x = {
      left: ms,
      over: false,
      expire() { x.over = true; late.add(x); if (write) jam++; reject(stuckError()); tell?.(stuck()); },
    };
    const end = () => {
      busy.delete(x);
      if (!x.over) return;
      late.delete(x);
      if (write) jam--;
      tell?.(stuck());
    };
    busy.add(x);
    if (!watch) { last = performance.now(); watch = setInterval(look, 500); }
    p.then((v) => { resolve(v); end(); }, (e) => { reject(e); end(); });
  });
}

// Espera a que acabe lo que esté en marcha (como mucho, ms): recargar la página con algo a medias es una de las maneras de que se quede colgada.
export async function quiet(ms = 2000) {
  const end = performance.now() + ms;
  while (busy.size && performance.now() < end) await new Promise((r) => { setTimeout(r, 25); });
  return !busy.size;
}
// Cierra la conexión, para no dejarla abierta al cerrar un hilo.
export async function shut() {
  await quiet(4000);
  (await dbPromise?.catch(() => null))?.close();
  dbPromise = null;
}

// ───────────────────────── Leer ─────────────────────────

const done = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

const see = (fn, ms = READ) => within(use(fn), ms);

export const get = (store, key) => see((db) => done(db.transaction(store).objectStore(store).get(key)), store === 'files' ? HEAVY / 4 : READ);

// Varias claves del mismo almacén en una sola transacción (mucho más rápido que pedirlas de una en una).
export const getMany = (store, keys) => see((db) => {
  const os = db.transaction(store).objectStore(store);
  return Promise.all(keys.map((k) => done(os.get(k))));
});

// Varias lecturas en una sola transacción: fn recibe s(nombre) => objectStore y devuelve una lista de peticiones.
export const read = (stores, fn) => see((db) => {
  const tx = db.transaction(stores);
  return Promise.all(fn((name) => tx.objectStore(name)).map(done));
}, READ * 2);

export const getAll = (store) => see((db) => done(db.transaction(store).objectStore(store).getAll()), READ * 2);

// Una tanda de [clave, valor], a partir de una clave: para recorrer un almacén grande sin tenerlo entero en memoria.
export const page = (store, after, n, until = null) => see(async (db) => {
  const os = db.transaction(store).objectStore(store);
  const range = after == null ? null : until == null ? IDBKeyRange.lowerBound(after, true) : IDBKeyRange.bound(after, until, true);
  const [keys, values] = await Promise.all([done(os.getAllKeys(range, n)), done(os.getAll(range, n))]);
  return keys.map((k, i) => [k, values[i]]);
}, READ * 2);

export const entries = (store) => page(store, null, undefined);

// ───────────────────────── Escribir ─────────────────────────

// Ya está todo pedido: se cierra sin esperar otra vuelta. Así acaba antes y, si el navegador congela la página al salir,
// no se queda a medias bloqueando la base de datos a la siguiente.
const finished = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error || new Error('Transacción cancelada'));
  tx.commit?.();
});

let line = Promise.resolve();

// Varias operaciones en una sola transacción: fn recibe s(nombre) => objectStore. now: sin hacer cola, porque la app se está yendo.
export function batch(stores, fn, { now = false } = {}) {
  const go = () => {
    if (jam) throw stuckError();
    return within(use((db) => {
      const tx = db.transaction(stores, 'readwrite');
      fn((name) => tx.objectStore(name));
      return finished(tx);
    }), stores.includes('files') ? HEAVY : WRITE, true);
  };
  if (now) return Promise.resolve().then(go);
  const p = line.then(go);
  line = p.catch(() => {});
  return p;
}

export const put = (store, value, key) => batch([store], (s) => { if (key === undefined) s(store).put(value); else s(store).put(value, key); });
export const del = (store, key) => batch([store], (s) => s(store).delete(key));
export const clear = (store) => batch([store], (s) => s(store).clear());
