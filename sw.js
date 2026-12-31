/* Service worker de Onda: funciona sin conexión y recibe canciones compartidas (Android).
   Si cambias algún archivo de la app, sube el número de VERSION para que se actualice. */
importScripts('./db-schema.js');

const VERSION = 'onda-3.3.0';
const CDN_CACHE = 'onda-cdn';   // motores de IA
const KEEP_CACHE = 'onda-fijo'; // lo que pesa y casi nunca cambia: se baja la primera vez que hace falta y vale para las versiones siguientes
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './motion.js',
  './view.js',
  './media.js',
  './level.js',
  './share.js',
  './card.js',
  './clip.js',
  './aac.js',
  './wrap.js',
  './folder.js',
  './move.js',
  './bg-worker.js',
  './db.js',
  './db-schema.js',
  './tags.js',
  './lyrics.js',
  './subs.js',
  './sync.js',
  './stanzas.js',
  './align.js',
  './follow.js',
  './ear.js',
  './align-worker.js',
  './phones.js',
  './names.js',
  './find.js',
  './log.js',
  './twins.js',
  './mixes.js',
  './genres.js',
  './walls.js',
  './genre-net.js',
  './sorter.js',
  './artists.js',
  './catalogs.js',
  './cloud.js',
  './dropbox.js',
  './whisper-worker.js',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      // Solo borra versiones antiguas de la app; los modelos de IA (transformers-cache) se conservan.
      if (key.startsWith('onda-') && ![VERSION, CDN_CACHE, KEEP_CACHE].includes(key)) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (req.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/share-target')) {
    event.respondWith(receiveShared(req));
    return;
  }
  if (req.method !== 'GET') return;

  if (url.origin === location.origin) {
    event.respondWith(/\.(onnx|woff2)$|\/en\.txt$/.test(url.pathname) ? fromKeep(req, url) : fromApp(event));
    return;
  }
  // La librería de IA (transformers.js) y el motor que ajusta las letras se guardan para poder usarlos sin conexión.
  // Los modelos de Whisper los guarda la propia librería.
  if (url.hostname === 'cdn.jsdelivr.net' && /\/@huggingface\/transformers@|\/onnxruntime-web@/.test(url.pathname)) {
    event.respondWith(fromCDN(req));
  }
});

// Los archivos de la app salen siempre de la copia guardada: abre igual de rápido con conexión o sin ella.
async function fromApp(event) {
  const req = event.request;
  const opening = req.mode === 'navigate';
  const cache = await caches.open(VERSION);
  const key = opening ? './index.html' : req;
  const cached = await cache.match(key, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') cache.put(key, res.clone()).catch(() => {});
    return res;
  } catch {
    return new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

// Red de seguridad por si se cambia algo sin subir VERSION: la app lo pide un rato después de abrirse, se mira si hay
// archivos nuevos y, si los hay, se bajan todos juntos. Se ven la próxima vez que se abra.
// (La espera la hace la app: aquí dentro retrasaría la entrada de una versión nueva.)
self.addEventListener('message', (event) => { if (event.data === 'revisar') event.waitUntil(checkShell()); });

async function checkShell() {
  try {
    if (!(await caches.has(VERSION))) return; // ya manda una versión posterior
    const cache = await caches.open(VERSION);
    const stamp = (res) => res.headers.get('last-modified') || res.headers.get('etag');
    for (const file of ['./index.html', './app.js', './styles.css']) {
      const [now, mine] = await Promise.all([fetch(file, { method: 'HEAD', cache: 'no-store' }), cache.match(file)]);
      if (!now.ok || (mine && stamp(mine) === stamp(now))) continue;
      await cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
      return;
    }
  } catch { /* sin conexión */ }
}

async function fromCDN(req) {
  const cached = await caches.match(req); // también vale si ya lo guardó la IA de las letras
  if (cached) return cached;
  const res = await fetch(req);
  if (res.ok) { const copy = res.clone(); caches.open(CDN_CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
  return res;
}

// Voces, letras especiales y diccionario. Si cambia el número de versión de la dirección (?v=2), el de antes se borra.
async function fromKeep(req, url) {
  const cache = await caches.open(KEEP_CACHE);
  const cached = await cache.match(req);
  if (cached) return cached;
  const res = await fetch(req);
  if (res.ok) {
    const copy = res.clone();
    (async () => {
      for (const old of await cache.keys()) if (new URL(old.url).pathname === url.pathname) await cache.delete(old);
      await cache.put(req, copy);
    })().catch(() => {});
  }
  return res;
}

async function receiveShared(req) {
  let count = 0;
  try {
    const form = await req.formData();
    const files = form.getAll('audio').filter((f) => f && typeof f === 'object' && f.size > 0);
    if (files.length) {
      const db = await self.ONDA_DB.open();
      await new Promise((resolve, reject) => {
        const tx = db.transaction('inbox', 'readwrite');
        const store = tx.objectStore('inbox');
        for (const f of files) store.add({ blob: f, name: f.name || 'Canción', type: f.type || '', at: Date.now() });
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      count = files.length;
    }
  } catch (e) {
    // Si algo falla, la app se abre igualmente.
  }
  return Response.redirect(`./?compartido=${count}`, 303);
}
