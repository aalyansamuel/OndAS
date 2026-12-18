/* Esquema de la base de datos local. Lo comparten la app y el service worker
   (este último lo necesita para guardar las canciones compartidas en Android). */
self.ONDA_DB = {
  name: 'onda',
  version: 1,
  upgrade(db) {
    const make = (name, opts) => {
      if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, opts);
    };
    make('tracks', { keyPath: 'id' });   // datos de cada canción
    make('files');                        // el audio (Blob), clave = id de canción
    make('art');                          // carátulas {full, thumb, color}, clave = hash
    make('lyrics');                       // letras, clave = id de canción
    make('playlists', { keyPath: 'id' });
    make('kv');                           // ajustes, cola, carpeta vinculada…
    make('inbox', { autoIncrement: true }); // archivos recibidos al compartir
  },
  open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.name, this.version);
      req.onupgradeneeded = () => this.upgrade(req.result);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },
};
