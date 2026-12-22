// Pequeño envoltorio de IndexedDB con promesas.
const schema = self.ONDA_DB;
let dbPromise = null;

export function open() {
  if (!dbPromise) {
    dbPromise = schema.open().then((db) => {
      db.onversionchange = () => db.close();
      return db;
    });
  }
  return dbPromise;
}

const done = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

const finished = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error || new Error('Transacción cancelada'));
});

export async function get(store, key) {
  const db = await open();
  return done(db.transaction(store).objectStore(store).get(key));
}

// Varias claves del mismo almacén en una sola transacción (mucho más rápido que pedirlas de una en una).
export async function getMany(store, keys) {
  const db = await open();
  const os = db.transaction(store).objectStore(store);
  return Promise.all(keys.map((k) => done(os.get(k))));
}

// Varias lecturas en una sola transacción: fn recibe s(nombre) => objectStore y devuelve una lista de peticiones.
export async function read(stores, fn) {
  const db = await open();
  const tx = db.transaction(stores);
  return Promise.all(fn((name) => tx.objectStore(name)).map(done));
}

export async function getAll(store) {
  const db = await open();
  return done(db.transaction(store).objectStore(store).getAll());
}

export async function entries(store) {
  const db = await open();
  const tx = db.transaction(store);
  const os = tx.objectStore(store);
  const [keys, values] = await Promise.all([done(os.getAllKeys()), done(os.getAll())]);
  return keys.map((k, i) => [k, values[i]]);
}

export async function put(store, value, key) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  if (key === undefined) os.put(value); else os.put(value, key);
  return finished(tx);
}

export async function del(store, key) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  return finished(tx);
}

export async function clear(store) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).clear();
  return finished(tx);
}

// Varias operaciones en una sola transacción: fn recibe s(nombre) => objectStore
export async function batch(stores, fn) {
  const db = await open();
  const tx = db.transaction(stores, 'readwrite');
  fn((name) => tx.objectStore(name));
  return finished(tx);
}
