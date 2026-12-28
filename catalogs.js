// catalogs.js — De qué género dicen los catálogos que es una canción. Se pregunta con el título y el artista, nunca con el audio.
import { readName, people, bare, words, flat } from './names.js';
import { judge } from './lyrics.js';

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

// ───────────────────────── Deezer ─────────────────────────
// No contesta a otras webs con fetch, pero sí con un script. Para que ese script no pueda tocar nada de Onda se carga en una caja cerrada:
// un marco sin acceso a la app, que solo devuelve los datos.
const BOX = `<script>onmessage=(e)=>{const{i,u}=e.data,s=document.createElement('script'),end=(d)=>{delete window['c'+i];s.remove();parent.postMessage({onda:i,d},'*')};window['c'+i]=end;s.onerror=()=>end(null);s.src=u+'&output=jsonp&callback=c'+i;document.head.append(s)};parent.postMessage({onda:'ya'},'*')</` + 'script>';
let box = null;
let ready = null;
let seq = 0;
let idle = 0;
const jobs = new Map();
function openBox() {
  clearTimeout(idle);
  if (box) return ready;
  box = document.createElement('iframe');
  box.hidden = true;
  box.sandbox = 'allow-scripts';
  box.setAttribute('aria-hidden', 'true');
  ready = new Promise((r) => { jobs.set('ya', r); });
  box.srcdoc = BOX;
  document.body.append(box);
  return ready;
}
function closeBox() { box?.remove(); box = null; ready = null; }
window.addEventListener('message', (e) => {
  if (!box || e.source !== box.contentWindow || !e.data || e.data.onda === undefined) return;
  jobs.get(e.data.onda)?.(e.data.d);
  jobs.delete(e.data.onda);
});

const net = () => Object.assign(new Error('Sin respuesta'), { transient: true });
let next = 0;
async function deezer(url) {
  for (let n = 0; n < 5; n++) {
    const at = Math.max(Date.now(), next); // admite cincuenta preguntas cada cinco segundos
    next = at + 135;
    await wait(at - Date.now());
    await openBox();
    const i = ++seq;
    const d = await new Promise((r) => { jobs.set(i, r); box.contentWindow.postMessage({ i, u: url }, '*'); setTimeout(() => { if (jobs.delete(i)) r(null); }, 9000); });
    idle = setTimeout(closeBox, 30000);
    if (d?.error?.code === 4) { next = Date.now() + 2600; continue; }
    if (!d) throw net();
    return d;
  }
  throw net();
}

// ───────────────────────── iTunes ─────────────────────────
// Dice el género de cada canción y no solo el del disco, pero admite muy pocas preguntas por minuto. Solo se usa si Deezer no sabe.
let apple = 0;   // cuándo se puede volver a preguntar
let refused = 0; // en algunos iPhone no contesta: a la tercera se deja
async function itunes(q) {
  if (refused > 2) return [];
  const at = Math.max(Date.now(), apple);
  apple = at + 3300;
  await wait(at - Date.now());
  try {
    const r = await fetch(`https://itunes.apple.com/search?${new URLSearchParams({ term: q, media: 'music', entity: 'song', limit: 6, country: 'US' })}`, { signal: AbortSignal.timeout?.(9000) });
    if (!r.ok) throw new Error(r.status);
    refused = 0;
    return (await r.json()).results || [];
  } catch { refused++; apple = Date.now() + 20000; return []; }
}

// ───────────────────────── La pregunta ─────────────────────────

// Los nombres de género de una canción: ['Reggaeton', 'Latin Music'], o [] si no la conocen. Sin conexión da un error con transient.
export async function genresOf(t) {
  const n = readName({ title: t.title, artist: t.artist, fileName: t.fileName });
  const tries = [];
  if (t.real) tries.push({ title: bare(t.real[0]), artist: people(t.real[1])[1] || t.real[1] }); // ya se sabe cómo se llama de verdad
  for (const p of n.pairs.slice(0, 2)) tries.push({ title: bare(p.title), artist: people(p.artist)[1] || p.artist });
  const asked = new Set();
  const names = t.real ? readName({ title: t.real[0], artist: t.real[1] }) : n;
  const good = (list) => list.map((x) => judge(x, names)).filter((m) => m && m.left <= 0.4 && (m.artist >= 0.6 || (!names.who && !m.left))).sort((a, b) => b.s - a.s).map((m) => m.r);
  let query = '';
  for (const p of tries) {
    const q = [...new Set([...words(p.artist), ...words(p.title)])].join(' ');
    if (!flat(p.title) || !n.known || asked.has(q)) continue;
    asked.add(q);
    query ||= q;
    const d = await deezer(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=8`);
    const found = good((d.data || []).map((x) => ({ trackName: x.title, artistName: x.artist?.name || '', albumName: x.album?.title || '', duration: x.duration, album: x.album?.id })));
    for (const album of [...new Set(found.map((x) => x.album).filter(Boolean))].slice(0, 2)) {
      const a = await deezer(`https://api.deezer.com/album/${album}?a=1`);
      const l = (a.genres?.data || []).map((g) => g.name).filter(Boolean);
      if (l.length) return l;
    }
    if (asked.size > 1) break;
  }
  if (!query) return [];
  const l = good((await itunes(query)).map((x) => ({ trackName: x.trackName || '', artistName: x.artistName || '', albumName: x.collectionName || '', genre: x.primaryGenreName })));
  return l[0]?.genre ? [l[0].genre] : [];
}
