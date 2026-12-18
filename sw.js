/* Service worker de Onda: funciona sin conexión y recibe canciones compartidas (Android).
   Si cambias algún archivo de la app, sube el número de VERSION para que se actualice. */
importScripts('./db-schema.js');

const VERSION = 'onda-1.0.0';
const CDN_CACHE = 'onda-cdn';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './db.js',
  './db-schema.js',
  './tags.js',
  './lyrics.js',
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
      if (key.startsWith('onda-') && key !== VERSION && key !== CDN_CACHE) await caches.delete(key);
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
    event.respondWith(fromApp(req));
    return;
  }
  // La librería de IA (transformers.js) se guarda para poder usarla sin conexión.
  // Sus archivos .wasm y los modelos los guarda la propia librería.
  if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('/@huggingface/transformers@')) {
    event.respondWith(fromCDN(req));
  }
});

async function fromApp(req) {
  const cache = await caches.open(VERSION);
  const key = req.mode === 'navigate' ? './index.html' : req;
  const cached = await cache.match(key, { ignoreSearch: true });
  const network = fetch(req)
    .then((res) => {
      if (res.ok && res.type === 'basic') cache.put(key, res.clone());
      return res;
    })
    .catch(() => null);
  if (cached) return cached;
  return (await network) || new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

async function fromCDN(req) {
  const cache = await caches.open(CDN_CACHE);
  const cached = await cache.match(req);
  if (cached) return cached;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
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
