// Pequeño envoltorio de IndexedDB con promesas.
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

const done = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

// Ya está todo pedido: se cierra sin esperar otra vuelta. Así acaba antes y, si el navegador congela la página al salir,
// no se queda a medias bloqueando la base de datos a la siguiente.
const finished = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error || new Error('Transacción cancelada'));
  tx.commit?.();
});

export const get = (store, key) => use((db) => done(db.transaction(store).objectStore(store).get(key)));

// Varias claves del mismo almacén en una sola transacción (mucho más rápido que pedirlas de una en una).
export const getMany = (store, keys) => use((db) => {
  const os = db.transaction(store).objectStore(store);
  return Promise.all(keys.map((k) => done(os.get(k))));
});

// Varias lecturas en una sola transacción: fn recibe s(nombre) => objectStore y devuelve una lista de peticiones.
export const read = (stores, fn) => use((db) => {
  const tx = db.transaction(stores);
  return Promise.all(fn((name) => tx.objectStore(name)).map(done));
});

export const getAll = (store) => use((db) => done(db.transaction(store).objectStore(store).getAll()));

// Una tanda de [clave, valor], a partir de una clave: para recorrer un almacén grande sin tenerlo entero en memoria.
export const page = (store, after, n, until = null) => use(async (db) => {
  const os = db.transaction(store).objectStore(store);
  const range = after == null ? null : until == null ? IDBKeyRange.lowerBound(after, true) : IDBKeyRange.bound(after, until, true);
  const [keys, values] = await Promise.all([done(os.getAllKeys(range, n)), done(os.getAll(range, n))]);
  return keys.map((k, i) => [k, values[i]]);
});

export const entries = (store) => page(store, null, undefined);

export const put = (store, value, key) => use((db) => {
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  if (key === undefined) os.put(value); else os.put(value, key);
  return finished(tx);
});

export const del = (store, key) => use((db) => {
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  return finished(tx);
});

export const clear = (store) => use((db) => {
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).clear();
  return finished(tx);
});

// Varias operaciones en una sola transacción: fn recibe s(nombre) => objectStore
export const batch = (stores, fn) => use((db) => {
  const tx = db.transaction(stores, 'readwrite');
  fn((name) => tx.objectStore(name));
  return finished(tx);
});
