// share.js — Compartir una canción: una imagen con su portada o sus versos, un vídeo corto con la música y la letra, o el archivo.
//
// La tarjeta que se ve es la misma que se manda (card.js). Todo se prepara en el móvil y se entrega al menú de compartir del sistema: no se sube nada.
// app.js solo carga esto la primera vez que se usa.

import { Card, LOOKS, SIZES, BARS, readCover, toss, sheet as canvasOf } from './card.js';
import { FPS, HZ, readWave, trimSound, wavOf, mp4, film, filmConfig } from './clip.js';
import { wrapSong, fileName } from './wrap.js';
import { linesOf } from './sync.js';
import { parseLRC, toLRC, plainOf } from './lyrics.js';
import { SPRING, calm, clamp, lerp, spring, fade, tick, drag } from './motion.js';

const MOST = 6;          // versos seguidos que caben bien
const [SHORT, USUAL, LONG] = [7, 20, 30]; // lo que dura un vídeo, en segundos: como poco, si no se dice nada y como mucho

let K = null;            // lo que presta app.js
let N = null;            // lo que se está compartiendo ahora
const $ = (s) => N?.el.querySelector(s);
const nap = (ms) => new Promise((r) => { setTimeout(r, ms); });
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ───────────────────────── Abrir ─────────────────────────

// from: el verso que se ha tocado (su segundo en la letra). verses: abrir ya con letra. at: por dónde va la canción, si es la que suena.
export async function openShare(kit, t, { from = null, verses = false, at = null } = {}) {
  K = kit;
  const was = K.saved();
  const looks = [...LOOKS, ...(K.wall() ? [['wall', 'Tu fondo']] : [])];
  const me = N = {
    t, looks, look: Math.max(0, looks.findIndex(([id]) => id === was.look)), size: SIZES[was.size] ? was.size : 'chat', mode: 'image',
    pool: [], timed: false, sel: null, cover: null, wave: null, start: null, cards: [], turn: 0, film: null, ready: {}, el: null, open: true, at,
  };
  me.el = K.openSheet(shell(), { kind: 'share', onClose: () => close(me) }).querySelector('.sh');
  measure();
  me.el.querySelector('.sh-stage').addEventListener('scroll', onScroll, { passive: true });
  me.see = new ResizeObserver(() => { if (N === me && measure()) paintAll(); });
  me.see.observe($('.sh-stage'));
  drag($('.sh-strip'), { axis: 'x', slop: 2, can: () => !!N?.wave, start: ({ ev }) => grabStrip(ev.touches[0].clientX), move: moveStrip, end: dropStrip });
  let mouse = 0;
  $('.sh-strip').addEventListener('click', (ev) => { if (N?.wave && ev.timeStamp - mouse > 800) { grabStrip(ev.clientX); dropStrip(); } }); // un toque también vale
  $('.sh-strip').addEventListener('pointerdown', (ev) => { // y con el ratón
    if (ev.pointerType !== 'mouse' || !N?.wave) return;
    mouse = Infinity;
    grabStrip(ev.clientX);
    const go = (e) => moveStrip({ dx: e.clientX - ev.clientX });
    window.addEventListener('pointermove', go);
    window.addEventListener('pointerup', (e) => { mouse = e.timeStamp; window.removeEventListener('pointermove', go); dropStrip(); }, { once: true });
  });
  scrollToLook(false);

  const [img, rec] = await Promise.all([picture(t).catch(() => null), K.lyrics(t.id).catch(() => null), K.face.ready().catch(() => {})]);
  if (N !== me) return;
  me.cover = readCover(img, K.hue(t) / 360);
  readLines(rec);
  if (me.pool.length && (verses || from != null)) me.sel = around(from != null ? me.pool.findIndex((l) => l.at === from) : null);
  paintRow();
  paintAll({ first: true });
  dots();
  // La onda sale de la propia canción: hay que descifrarla. Mientras tanto se ve una línea de puntos, y al llegar crece.
  me.waving = soundOf(t).then((r) => { if (N !== me) return; Object.assign(me, r, { ready: {} }); grow(); strip(); }).catch((e) => { console.warn('Onda:', e); if (N === me) { Object.assign(me, { wave: invented(t.id), mute: true, ready: {} }); grow(); } });
  me.canFilm = !!(await filmConfig(...SIZES.chat)) && !!(await filmConfig(...SIZES.story));
  if (N === me && !me.canFilm) $('.sh-tabs').replaceWith(tabs());
}

function close(me) {
  if (!me.open) return;
  me.open = false;
  me.film?.stop.abort();
  me.see?.disconnect();
  hush(me);
  me.cards.forEach(shelve);
  setTimeout(() => me.cards.forEach((c) => c.canvas && toss(c.canvas)), 700); // cuando la hoja ya no se ve
  if (N === me) N = null;
  K.music(true);
}

const make = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; };
const tabs = () => make(K.segment('sh-mode', [['image', 'Imagen'], ...(N.canFilm === false ? [] : [['video', 'Vídeo']]), ['song', 'Canción']], N.mode, 'sh-tabs'));

function shell() {
  const { esc, icon } = K;
  return `<div class="sh" data-mode="image" data-title="Compartir «${esc(N.t.title)}»">
    <div class="sh-top">${tabs().outerHTML}<button class="icon-btn" data-act="sheet-cancel" aria-label="Cerrar">${icon('close')}</button></div>
    <div class="sh-stage" role="group" aria-label="Fondos de la tarjeta">${N.looks.map(([, name], i) => `<button class="sh-card" data-act="sh" data-do="card" data-i="${i}" aria-label="Tarjeta de «${esc(N.t.title)}», fondo ${esc(name)}"><span class="sh-face" style="background:${K.color(N.t)}"></span></button>`).join('')}</div>
    <div class="sh-file" hidden></div>
    <div class="sh-dots">${N.looks.map(([, name], i) => `<button class="dot${i === N.look ? ' on' : ''}" data-act="sh" data-do="look" data-i="${i}" aria-label="${esc(name)}" aria-pressed="${i === N.look}"></button>`).join('')}</div>
    <div class="chips sh-row"></div>
    <div class="sh-strip" hidden><div class="sh-wave"></div><div class="sh-win"><b></b></div></div>
    <div class="actions sh-go"><button class="btn sh-save" data-act="sh" data-do="save" aria-label="Guardar en el dispositivo" hidden>${icon('save')}</button><button class="btn primary sh-send" data-act="sh" data-do="send"><i class="sh-fill"></i><span></span></button></div>
    <div class="sh-lines" hidden></div>
  </div>`;
}

// ───────────────────────── De la canción ─────────────────────────

async function picture(t) {
  const blob = await K.art(t);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  try { const img = new Image(); img.src = url; await img.decode(); return img; } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}

// Los versos, seguidos y sin los ratos en los que nadie canta. t y e: el segundo de la canción en el que empieza y acaba cada uno. at: su segundo en la
// letra, que es con lo que se conoce en el reproductor. p: empieza estrofa.
function readLines(rec) {
  N.rec = rec;
  if (!rec || rec.instrumental) return;
  const off = Number(rec.offset) || 0;
  const lines = linesOf(rec, N.t.duration || 0);
  if (lines) {
    N.timed = true;
    N.pool = lines.filter((l) => l.text).map((l) => ({ text: l.text, t: Math.max(0, l.t - off), e: Math.max(0, l.e - off), k: (l.k || []).map((x) => Math.max(0, x - off)), p: !!l.p, at: l.t }));
    return;
  }
  let p = true;
  for (const text of (parseLRC(rec.plain || rec.lrc)?.plain || '').split('\n')) { if (text.trim()) { N.pool.push({ text: text.trim(), p }); p = false; } else p = true; }
}

// Los versos de los que se parte: la estrofa del que se ha tocado o, sin tocar ninguno, la de lo que suena o la que más se repite (el estribillo).
function around(i) {
  const { pool } = N;
  let now = i ?? -1;
  if (now < 0 && N.at != null && N.timed) now = pool.findLastIndex ? pool.findLastIndex((l) => l.t <= N.at + 0.5) : pool.reduce((r, l, k) => (l.t <= N.at + 0.5 ? k : r), -1);
  if (now < 0) {
    const seen = new Map();
    const key = (s) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '');
    for (const l of pool) if (l.text.length > 8) seen.set(key(l.text), (seen.get(key(l.text)) || 0) + 1);
    const top = Math.max(0, ...seen.values());
    now = top > 1 ? pool.findIndex((l) => seen.get(key(l.text)) === top) : 0;
  }
  let a = now;
  while (a > 0 && !pool[a].p) a--;
  let z = now;
  while (z + 1 < pool.length && !pool[z + 1].p) z++;
  if (i != null || now - a >= 4) a = now; // desde el que se ha tocado
  return [a, Math.min(z, a + 3)];
}

const waves = new Map(); // la onda de cada canción, por si se vuelve a compartir
async function soundOf(t) {
  if (waves.has(t.id)) return waves.get(t.id);
  const blob = await K.audio(t);
  if (!blob) throw new Error('sin audio');
  let r = { wave: invented(t.id), top: (t.duration || 60) * 0.3 };
  if (blob.size < 60e6) {
    const buf = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(await blob.arrayBuffer()).catch(() => null);
    if (buf) { const { wave, at } = readWave(Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, c) => buf.getChannelData(c)), buf.sampleRate, BARS, USUAL); r = { wave, top: at, long: buf.duration }; }
  }
  if (waves.size > 20) waves.delete(waves.keys().next().value);
  waves.set(t.id, r);
  return r;
}
// Si la canción no se puede leer: una onda de mentira, siempre la misma para cada una.
const invented = (id) => { let h = 7; for (const c of id) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0; return Array.from({ length: BARS }, (_, i) => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return 0.25 + 0.5 * Math.sin((Math.PI * (i + 1)) / (BARS + 1)) * (0.45 + 0.55 * ((h >>> 9) % 100) / 100); }); };

// Qué trozo de la canción lleva el vídeo: el de los versos elegidos o el que se haya puesto en la onda. Empieza donde más fuerte suena.
const whole = () => N.long || N.t.duration || 60;
// Los versos elegidos tienen su hora, y cae dentro de la canción (la letra puede ser de una versión más larga).
const sung = () => !!N.sel && N.timed && N.pool[N.sel[0]].t < whole() - 2;
function span() {
  const all = whole();
  const { sel, pool } = N;
  if (sung()) {
    const [a, z] = [pool[sel[0]], pool[sel[1]]];
    const from = Math.max(0, a.t - 0.7);
    const to = Math.min(all, Math.max(z.e, z.k[z.k.length - 1] + 0.8 || 0) + 0.9, from + LONG);
    return [from, clamp(to - from, Math.min(SHORT, all - from), LONG)];
  }
  const secs = Math.min(USUAL, all);
  const from = N.start ?? (N.at != null && N.at > 3 ? N.at - 2 : N.top ?? 0);
  return [clamp(from, 0, Math.max(0, all - secs)), secs];
}

// ───────────────────────── La tarjeta ─────────────────────────

const flatWave = Array(BARS).fill(0.05);
function recipe(i, more = {}) {
  const { t, sel, pool } = N;
  const lines = sel ? pool.slice(sel[0], sel[1] + 1) : null;
  return { size: N.size, look: N.looks[i][0], cover: N.cover, title: t.title, artist: K.artist(t), wave: N.wave || flatWave, lines, face: K.face.now(), seed: t.id, wall: K.wall(), ...more };
}

// Lo que mide cada tarjeta: lo más grande que cabe, dejando asomar un poco las de los lados. Devuelve si ha cambiado.
function measure() {
  const stage = $('.sh-stage');
  if (!stage) return false;
  const [w, h] = [stage.clientWidth, stage.clientHeight - 20];
  if (!w || h < 60) return false;
  const [W, H] = SIZES[N.size];
  const k = Math.min((w - 72) / W, h / H);
  const now = [Math.floor(W * k), Math.floor(H * k)];
  if (N.box?.join() === now.join()) return false;
  N.box = now;
  stage.style.setProperty('--cw', `${now[0]}px`);
  stage.style.setProperty('--ch', `${now[1]}px`);
  requestAnimationFrame(() => { if (N) scrollToLook(false); });
  return true;
}

// Las capas de una tarjeta ocupan: solo las guarda la que se está viendo.
const shelve = (c) => { c?.card?.drop(); if (c) c.card = null; };
const scaleNow = () => (N.box[0] * Math.min(3, window.devicePixelRatio || 1)) / SIZES[N.size][0];

// Pinta la tarjeta i y la pone en su sitio, encima de la que hubiera.
function paintOne(i, { quick = false } = {}) {
  const face = N.el.querySelectorAll('.sh-face')[i];
  const c = N.cards[i] ||= {};
  if (!face || !N.cover || c.turn === N.turn) return;
  if (N.mode === 'video' && i === N.look) { c.turn = N.turn; return; } // esa la lleva el vídeo (play)
  const k = Math.min(1, scaleNow());
  shelve(c);
  c.card = new Card(recipe(i), k);
  c.turn = N.turn;
  const [W, H] = SIZES[N.size];
  const canvas = canvasOf(W * k, H * k);
  c.ctx = canvas.getContext('2d', { alpha: false });
  c.card.paint(c.ctx);
  const old = [...face.children];
  old.forEach((o) => { o.style.objectFit = 'contain'; }); // si cambia de forma, la de antes se va entera y sin estirarse
  face.append(canvas);
  if (old.length) face.style.background = 'none';
  c.canvas = canvas;
  const bye = () => old.forEach((o) => { o.remove(); toss(o); });
  if (quick || calm() || document.hidden) bye(); else fade(canvas, 0, 1, old.length ? 200 : 260).then(bye);
  if (i !== N.look) shelve(c);
}

let painting = 0;
// Primero la que se ve; las demás, de una en una cuando no haya nada que mover.
function paintAll({ first = false } = {}) {
  if (!N?.cover || !N.box) return;
  N.turn++;
  N.ready = {};
  paintOne(N.look);
  if (first && !calm()) spring($(`.sh-card[data-i="${N.look}"] .sh-face`), { s: [0.94, 1] }, SPRING.fly);
  const me = N;
  const turn = N.turn;
  clearTimeout(painting);
  const order = N.looks.map((_, i) => i).filter((i) => i !== N.look).sort((a, b) => Math.abs(a - N.look) - Math.abs(b - N.look));
  const next = () => {
    if (N !== me || me.turn !== turn) return;
    const i = order.shift();
    if (i == null) { dots(); return; }
    paintOne(i);
    painting = setTimeout(next, 60);
  };
  painting = setTimeout(next, first ? 420 : 160);
  soon();
}

// La onda crece desde la línea de puntos. Solo se vuelve a pintar la tarjeta que se ve.
function grow() {
  const c = N.cards[N.look];
  const me = N;
  if (!c?.card || calm() || document.hidden) { paintAll(); return; }
  const { wave } = me;
  const t0 = performance.now();
  const step = (now) => {
    if (N !== me || c.turn !== me.turn || me.film?.on) return;
    if (!c.card) { paintAll(); return; } // se ha pasado a otro fondo mientras crecía
    const p = clamp((now - t0) / 620);
    c.card.o.wave = wave.map((v, i) => { const q = clamp(p * 1.6 - (i / BARS) * 0.6); return lerp(0.05, v, 1 - (1 - q) ** 3); });
    c.card.paint(c.ctx);
    if (p < 1) requestAnimationFrame(step); else { N.cards.forEach((x, i) => { if (i !== N.look) x.turn = -1; }); later(); soon(); }
  };
  requestAnimationFrame(step);
}
const later = () => { const me = N; const order = N.looks.map((_, i) => i).filter((i) => i !== N.look); const next = () => { if (N !== me) return; const i = order.shift(); if (i == null) { dots(); return; } paintOne(i, { quick: true }); setTimeout(next, 60); }; setTimeout(next, 80); };

// Los puntos de debajo: cada uno, con su fondo.
function dots() {
  N.el.querySelectorAll('.sh-dots .dot').forEach((d, i) => {
    const c = N.cards[i];
    if (!c?.canvas) return;
    const s = 72;
    const pic = canvasOf(s, s);
    const { width: w, height: h } = c.canvas;
    pic.getContext('2d').drawImage(c.canvas, 0, h * 0.9 - w * 0.02, w * 0.04, w * 0.04, 0, 0, s, s); // un trocito de la esquina: ahí no hay nada escrito
    d.style.backgroundImage = `url(${pic.toDataURL('image/jpeg', 0.8)})`;
    toss(pic);
  });
}

// ───────────────────────── Pasar de un fondo a otro ─────────────────────────

const stageStep = () => { const [a, b] = N.el.querySelectorAll('.sh-card'); return b ? b.offsetLeft - a.offsetLeft : 1; };
function scrollToLook(smooth = true) {
  const stage = $('.sh-stage');
  N.bound = N.look; // por el camino pasa por otras: hasta que llegue, no cuentan
  if (stage) stage.scrollTo({ left: stageStep() * N.look, behavior: smooth && !calm() ? 'smooth' : 'auto' });
}
let settle = 0;
function onScroll() {
  if (!N || N.mode === 'song' || !stageStep()) return; // al esconderla también se mueve
  const stage = $('.sh-stage');
  const follow = () => {
    const i = clamp(Math.round(stage.scrollLeft / stageStep()), 0, N.looks.length - 1);
    if (i === N.bound) N.bound = null;
    if (N.bound == null && i !== N.look && !N.film?.on) { tick(4); setLook(i); }
  };
  follow();
  clearTimeout(settle);
  settle = setTimeout(() => {
    if (!N || N.mode === 'song' || !stageStep()) return;
    N.bound = null;
    follow(); // se ha quedado en otra que la que se esperaba: vale la que se ve
    if (N.mode === 'video') play(); else paintOne(N.look, { quick: true });
  }, 130);
}
function setLook(i) {
  shelve(N.cards[N.look]);
  N.look = i;
  N.ready = {};
  N.el.querySelectorAll('.sh-dots .dot').forEach((d, k) => { d.classList.toggle('on', k === i); d.setAttribute('aria-pressed', k === i); });
  save();
  soon();
}
const save = () => K.save({ look: N.looks[N.look][0], size: N.size });

// ───────────────────────── Portada o versos, y el tamaño ─────────────────────────

function paintRow() {
  const { sel, pool, size, mode } = N;
  const { icon } = K;
  const chip = (what, label, on) => `<button class="chip${on ? ' on' : ''}" data-act="sh" data-do="${what}" aria-pressed="${!!on}">${label}</button>`;
  const words = pool.length ? chip('cover', 'Portada', !sel) + chip('verses', 'Letra', !!sel) : '';
  $('.sh-row').innerHTML = `${words}${sel ? `<button class="chip soft" data-act="sh" data-do="pick">${icon('edit')}Versos</button>` : ''}<span class="grow"></span><button class="chip soft${size === 'story' ? ' lit' : ''}" data-act="sh" data-do="size" aria-pressed="${size === 'story'}">${icon('tall')}Historia</button>`;
  $('.sh-row').hidden = mode === 'song';
  button();
  strip();
}

function setSize() {
  const old = N.box;
  N.size = N.size === 'story' ? 'chat' : 'story';
  save();
  measure();
  paintRow();
  paintAll();
  scrollToLook(false);
  if (!calm()) spring($(`.sh-card[data-i="${N.look}"] .sh-face`), { s: [clamp(old[0] / N.box[0], 0.86, 1.05), 1] }, SPRING.fly);
  if (N.mode === 'video') play();
}

function setVerses(sel) {
  if (sel?.join() === N.sel?.join()) return;
  N.sel = sel;
  paintRow();
  paintAll();
  if (N.mode === 'video') play();
}

// Elegir los versos: una hoja que entra por la derecha con la letra entera.
function openLines() {
  const { esc, icon } = K;
  const box = $('.sh-lines');
  box.hidden = false;
  box.innerHTML = `<div class="sheet-head"><button class="icon-btn" data-act="sh" data-do="lines-done" aria-label="Volver">${icon('back')}</button><div class="grow"><h3>Elige los versos</h3><p>Hasta ${MOST} seguidos</p></div><button class="btn small" data-act="sh" data-do="lines-done">Listo</button></div>
    <div class="sheet-body sh-list">${N.pool.map((l, i) => `<button class="sh-ly${l.p && i ? ' st' : ''}" data-act="sh" data-do="line" data-i="${i}">${esc(l.text)}</button>`).join('')}</div>`;
  markLines();
  $(`.sh-ly[data-i="${N.sel[0]}"]`)?.scrollIntoView({ block: 'center' });
  if (!calm()) spring(box, { x: [box.offsetWidth, 0] }, SPRING.page); else fade(box, 0, 1, 140);
  hush(N);
}
function markLines() {
  const [a, z] = N.sel;
  N.el.querySelectorAll('.sh-ly').forEach((b, i) => { const on = i >= a && i <= z; b.classList.toggle('on', on); b.classList.toggle('first', i === a); b.classList.toggle('last', i === z); b.setAttribute('aria-pressed', on); });
}
// Se toca un verso para añadirlo o quitarlo. Van siempre seguidos: si está lejos, se empieza otra vez desde él.
function pickLine(i) {
  let [a, z] = N.sel;
  if (i < a && z - i < MOST) a = i;
  else if (i > z && i - a < MOST) z = i;
  else if (i === a && z > a) a++;
  else if (i === z && z > a) z--;
  else [a, z] = [i, i];
  tick(5);
  N.sel = [a, z];
  markLines();
}
function closeLines() {
  const box = $('.sh-lines');
  const gone = () => { box.hidden = true; box.textContent = ''; };
  if (calm()) gone(); else { box.style.transform = `translate3d(${box.offsetWidth}px, 0, 0)`; spring(box, { x: [0, box.offsetWidth] }, SPRING.page).then(() => { box.style.transform = ''; gone(); }); }
  paintRow();
  paintAll();
  if (N.mode === 'video') play();
}

// ───────────────────────── La onda, para elegir el trozo ─────────────────────────

const free = () => N.mode === 'video' && !sung(); // con versos que llevan su hora, el trozo es el suyo
function strip() {
  const box = $('.sh-strip');
  if (!box) return;
  const on = free() && !!N.wave && !N.mute;
  if (box.hidden === on) { box.hidden = !on; if (on && !calm()) fade(box, 0, 1, 200); }
  if (!on) return;
  if (!box.dataset.full) { box.dataset.full = 1; $('.sh-wave').innerHTML = N.wave.map((v) => `<i style="transform:scaleY(${Math.max(0.08, v).toFixed(2)})"></i>`).join(''); }
  placeWin();
}
function placeWin(from = span()[0]) {
  const all = whole();
  const secs = Math.min(USUAL, all);
  const win = $('.sh-win');
  win.style.width = `${((secs / all) * 100).toFixed(2)}%`;
  win.style.transform = `translate3d(${((from / secs) * 100).toFixed(2)}%, 0, 0)`;
  win.firstElementChild.textContent = clock(from);
}
let held = 0;
function grabStrip(px) {
  const all = whole();
  const r = $('.sh-strip').getBoundingClientRect();
  const x = ((px - r.left) / r.width) * all;
  const [from, secs] = span();
  held = x >= from - 2 && x <= from + secs + 2 ? from : clamp(x - secs / 2, 0, Math.max(0, all - secs)); // si se toca fuera, el trozo va al dedo
  N.start = held;
  $('.sh-win').classList.add('held');
  hush(N, true);
  placeWin(held);
  return true;
}
function moveStrip({ dx }) {
  if (!N) return;
  const all = whole();
  const secs = Math.min(USUAL, all);
  const was = Math.floor(N.start / 5);
  N.start = clamp(held + (dx / $('.sh-strip').clientWidth) * all, 0, Math.max(0, all - secs));
  if (Math.floor(N.start / 5) !== was) tick(3);
  placeWin(N.start);
}
function dropStrip() {
  if (!N) return;
  $('.sh-win').classList.remove('held');
  N.ready = {};
  play();
}

// ───────────────────────── El vídeo, en marcha ─────────────────────────

// El trozo elegido, listo para sonar y para mandarse: { from, secs, chans, hz, beat, wave, url }.
function clip() {
  const [from, secs] = span();
  const key = `${from.toFixed(2)}|${secs.toFixed(2)}`;
  if (N.clip?.key === key) return Promise.resolve(N.clip);
  if (N.cutting?.key !== key) N.cutting = { key, p: cut(N, key, from, secs) };
  return N.cutting.p;
}
async function cut(me, key, from, secs) {
  const gone = () => { if (N !== me || me.cutting?.key !== key) throw new DOMException('Ya no hace falta', 'AbortError'); };
  await null; // que dé tiempo a apuntarlo en cutting
  try {
    const blob = await K.audio(me.t);
    if (!blob) throw new Error('sin audio');
    const { piece } = await K.work('piece', { blob, from, to: from + secs }).catch(() => ({ piece: null }));
    gone();
    const read = (data) => new OfflineAudioContext(2, 1, HZ).decodeAudioData(data);
    let buf = piece && await read(piece.data).catch(() => null);
    let skip = piece?.skip || 0;
    if (!buf) { buf = await read(await blob.arrayBuffer()); skip = from; } // de otro tipo: hay que descifrarla entera
    gone();
    const s = trimSound(buf, skip, secs, { gain: K.gain(me.t), start: from > 0.4 });
    if (me.clip) URL.revokeObjectURL(me.clip.url);
    me.clip = { key, from, secs, ...s, wave: readWave(s.chans, s.hz, BARS).wave, url: URL.createObjectURL(wavOf(s)) };
    return me.clip;
  } finally { if (me.cutting?.key === key) me.cutting = null; }
}
// Las horas de los versos, contadas desde que empieza el vídeo.
const shifted = (from) => (N.sel ? N.pool.slice(N.sel[0], N.sel[1] + 1).map((l) => (sung() ? { text: l.text, t: l.t - from, e: l.e - from, k: l.k.map((x) => x - from) } : { text: l.text, t: -9, e: -8, k: [] })) : null);

let tune = null;         // lo que suena de muestra
let woken = null;        // cuándo está listo para cambiar de sonido
// Hay que tocarlo dentro del propio toque: si no, el iPhone no deja que suene después.
function wake() {
  if (!tune) {
    tune = new Audio();
    tune.loop = true;
    tune.setAttribute('playsinline', '');
    // Al cambiarle el sonido mientras aún abría el anterior, Safari a veces da un error que no es: se pone otra vez y, si tampoco, se ve sin sonido.
    tune.addEventListener('error', () => {
      const c = N?.clip;
      if (!c || tune.src !== c.url || N.mode !== 'video') return;
      if (c.again) { N.muted = true; return; }
      c.again = true;
      tune.src = c.url;
      tune.play().catch(() => {});
    });
  }
  if (tune.src) return;
  tune.src = URL.createObjectURL(wavOf({ chans: [new Float32Array(800)], hz: 8000 }));
  woken = Promise.race([tune.play().catch(() => {}), nap(500)]);
}

async function play() {
  const me = N;
  if (me.mode !== 'video' || !me.cover || !me.box || me.film?.on) return;
  const run = me.run = Symbol('vídeo');
  let s;
  try { [s] = await Promise.all([clip(), woken]); } catch (e) {
    if (N !== me || e.name === 'AbortError') return;
    console.warn('Vídeo:', e);
    K.toast('No se puede leer el audio de esta canción');
    setMode('image');
    return;
  }
  if (N !== me || me.run !== run) return;
  // En su propio lienzo, con algo menos de detalle: se pinta treinta veces por segundo, las mismas que lleva el vídeo.
  const [W, H] = SIZES[me.size];
  const k = Math.min(1, (me.box[0] * Math.min(2, window.devicePixelRatio || 1)) / W);
  const card = new Card(recipe(me.look, { wave: s.wave, lines: shifted(s.from), long: s.secs }), k);
  const canvas = canvasOf(W * k, H * k);
  const ctx = canvas.getContext('2d', { alpha: false });
  card.paint(ctx, 0);
  const face = me.el.querySelectorAll('.sh-face')[me.look];
  const slot = me.cards[me.look] ||= {};
  shelve(slot);
  Object.assign(slot, { ctx, canvas, turn: me.turn });
  const old = [...face.children];
  face.replaceChildren(canvas);
  old.forEach(toss);
  if (tune.src !== s.url) tune.src = s.url; // al cambiar de fondo, la música sigue por donde iba
  tune.play().catch((e) => { if (N === me && e.name === 'NotAllowedError') me.muted = true; }); // sin permiso para sonar, se ve igual
  const t0 = performance.now();
  let last = -1;
  const step = (now) => {
    if (N !== me || me.run !== run || me.mode !== 'video' || me.film?.on) { card.drop(); return; }
    requestAnimationFrame(step);
    const t = me.muted ? ((now - t0) / 1000) % s.secs : tune.currentTime % s.secs;
    if (Math.floor(t * FPS) === last || document.hidden) return;
    last = Math.floor(t * FPS);
    card.paint(ctx, t, s.beat[Math.min(s.beat.length - 1, last)] || 0);
  };
  requestAnimationFrame(step);
}
// Calla la muestra. keep: solo mientras se elige otro trozo.
function hush(me, keep = false) {
  me.run = null;
  tune?.pause();
  if (keep || me.open) return;
  if (me.clip) { URL.revokeObjectURL(me.clip.url); me.clip = null; }
  if (tune) { tune.removeAttribute('src'); tune.load(); }
}

// ───────────────────────── Qué se manda ─────────────────────────

function setMode(mode) {
  if (mode === N.mode || N.film?.on) return;
  if (mode === 'video') wake(); // dentro del toque
  const was = N.mode;
  N.mode = mode;
  N.el.dataset.mode = mode;
  const seg = $('.sh-tabs');
  const list = [...seg.querySelectorAll('button')];
  list.forEach((b, i) => { const on = b.dataset.v === mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); if (on) seg.style.setProperty('--i', i); });
  tick(5);
  K.music(mode !== 'video'); // con el vídeo suena su trozo: la canción que hubiera puesta espera
  const [stage, file] = [$('.sh-stage'), $('.sh-file')];
  const song = mode === 'song';
  if (song !== (was === 'song')) {
    if (song) fileCard();
    stage.hidden = $('.sh-dots').hidden = song;
    file.hidden = !song;
    const on = song ? file : stage;
    if (!calm()) spring(on, { x: [song ? 26 : -26, 0], o: [0, 1] }, SPRING.page); else fade(on, 0, 1, 140);
    if (!song) scrollToLook(false);
  }
  paintRow();
  if (mode === 'video') play(); else {
    hush(N);
    if (was === 'video') { const c = N.cards[N.look]; if (c) c.turn = -1; paintOne(N.look); }
    soon();
  }
}

function fileCard() {
  const { esc } = K;
  const { t } = N;
  const inside = [K.kindOf(t), t.artId && 'Portada', N.pool.length && (N.timed ? 'Letra sincronizada' : 'Letra')].filter(Boolean);
  $('.sh-file').innerHTML = `${K.artHTML(t, 'mid')}<b>${esc(t.title)}</b><span>${esc(K.artist(t))}</span>
    <ul>${inside.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    <p class="note">Se manda la canción entera y suena en cualquier reproductor. Si quien la recibe usa Onda, le llega tal como la ves tú.</p>`;
  K.hydrate($('.sh-file'));
}

const SENDS = { image: 'Enviar imagen', video: 'Enviar vídeo', song: 'Enviar canción' };
const SAVES = { image: 'Guardar imagen', video: 'Guardar vídeo', song: 'Guardar canción' };
function button({ text = '', part = null, done = false } = {}) {
  const b = $('.sh-send');
  if (!b) return;
  b.lastElementChild.textContent = text || (K.canShare ? SENDS : SAVES)[N.mode];
  b.classList.toggle('busy', part != null);
  b.classList.toggle('done', done);
  b.firstElementChild.style.transform = `scaleX(${part ?? 0})`;
  $('.sh-save').hidden = !K.canShare || K.ios || part != null; // en el iPhone, «Guardar» ya está en el menú de compartir
}

// Lo que se va a mandar se tiene hecho antes de que se pida: el menú del sistema solo se abre si se le da el archivo en el mismo toque.
let brewing = 0;
function soon() {
  clearTimeout(brewing);
  brewing = setTimeout(() => {
    if (!N || N.mode === 'video' || N.ready[N.mode]) return;
    const { mode, ready } = N;
    ready[mode] = build(mode).then((f) => (ready[mode] = f), (e) => { delete ready[mode]; throw e; });
    ready[mode].catch(() => {}); // si al final se pide, se intenta otra vez
  }, 320);
}

async function build(mode, onStep, signal) {
  const me = N;
  const { t } = me;
  const [W, H] = SIZES[me.size];
  const name = (ext) => fileName(t.title, K.artist(t), ext);
  if (mode === 'song') {
    const blob = await K.audio(t);
    if (!blob) throw new Error('sin audio');
    const art = await K.art(t).catch(() => null);
    const plain = me.rec && !me.rec.instrumental ? plainOf(me.rec) : '';
    const lines = plain && me.timed ? linesOf(me.rec, t.duration || 0) : null;
    const cover = art && /jpe?g/.test(art.type) ? new Uint8Array(await art.arrayBuffer()) : null;
    return (await wrapSong(blob, { title: t.title, artist: t.artist, album: t.album, year: t.year, cover, plain, lrc: lines ? toLRC(lines.map((l) => ({ t: Math.max(0, l.t - (Number(me.rec.offset) || 0)), text: l.text }))) : '' })).file;
  }
  if (mode === 'image') {
    await Promise.race([me.waving, nap(1500)]); // que no salga sin su onda
    const card = new Card(recipe(me.look), 1);
    const c = canvasOf(W, H);
    card.paint(c.getContext('2d', { alpha: false }));
    card.drop();
    const blob = await new Promise((res, rej) => { c.toBlob((b) => (b ? res(b) : rej(new Error('imagen'))), 'image/jpeg', 0.94); });
    toss(c);
    return new File([blob], name('jpg'), { type: 'image/jpeg' });
  }
  const s = await clip();
  const song = K.work('sound', { chans: s.chans, hz: s.hz });
  song.catch(() => {});
  // A toda la calidad si el móvil puede; si va justo, un poco más pequeño y en la mitad de tiempo.
  for (const k of [1, 2 / 3]) {
    const c = canvasOf(Math.round((W * k) / 2) * 2, Math.round((H * k) / 2) * 2);
    const card = new Card(recipe(me.look, { wave: s.wave, lines: shifted(s.from), long: s.secs }), c.width / W);
    const slow = new AbortController();
    const off = () => slow.abort();
    signal.addEventListener('abort', off);
    const t0 = performance.now();
    let n = 0;
    try {
      const v = await film({
        canvas: c, secs: s.secs, signal: slow.signal,
        paint: (ctx, at) => card.paint(ctx, at, s.beat[Math.min(s.beat.length - 1, Math.round(at * FPS))] || 0),
        onStep(p) { n++; if (n === 24 && k === 1 && ((performance.now() - t0) / 24) * s.secs * FPS > 16000) slow.abort(); else onStep(p, c); },
      });
      const { sound } = await song;
      return new File([mp4(v, sound)], name('mp4'), { type: 'video/mp4' });
    } catch (e) { if (signal.aborted || e.name !== 'AbortError' || k < 1) throw e; } finally { signal.removeEventListener('abort', off); card.drop(); toss(c); }
  }
  return null;
}

// Se abre el menú del sistema con el archivo. Devuelve si se ha mandado, o «otra» si hay que volver a tocar.
async function hand(file) {
  if (!K.canShare || !navigator.canShare?.({ files: [file] })) { keep(file); return true; }
  try { await navigator.share({ files: [file] }); return true; } catch (e) {
    if (e.name === 'NotAllowedError') return 'otra';
    if (e.name === 'InvalidStateError') { K.toast('El iPhone aún tiene abierto el menú anterior. Cierra Onda y vuelve a abrirla', { ms: 5000 }); return false; }
    if (e.name !== 'AbortError') { console.warn('Compartir:', e); keep(file); }
    return false;
  }
}
function keep(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
  K.toast({ mp4: 'Vídeo guardado', jpg: 'Imagen guardada' }[file.name.split('.').pop()] || 'Canción guardada');
}

// save: guardarlo en vez de mandarlo.
async function send(save = false) {
  const me = N;
  if (me.film?.on) { me.film.stop.abort(); return; } // tocar mientras se prepara lo para
  const { mode } = me;
  let file = me.ready[mode];
  if (mode === 'video' && !file) {
    const stopper = new AbortController();
    me.film = { on: true, stop: stopper };
    hush(me, true);
    const c = me.cards[me.look];
    $('.sh-stage').classList.add('filming');
    button({ text: 'Preparando el vídeo…', part: 0 });
    let shown = 0;
    try {
      // Mientras se graba, la tarjeta enseña cómo va quedando, a toda velocidad.
      file = await build('video', (p, frame) => {
        if (N !== me) return;
        const now = performance.now();
        if (now - shown < 30 && p < 1) return;
        shown = now;
        c.ctx?.setTransform(1, 0, 0, 1, 0, 0);
        c.ctx?.drawImage(frame, 0, 0, c.canvas.width, c.canvas.height);
        button({ text: `Preparando el vídeo… ${Math.round(p * 100)} %`, part: p });
      }, stopper.signal);
    } catch (e) {
      if (N === me && e.name !== 'AbortError') { console.warn('Vídeo:', e); K.toast('No se ha podido hacer el vídeo. Prueba con la imagen', { ms: 3500 }); }
      file = null;
    }
    me.film = null;
    if (N !== me) return;
    $('.sh-stage').classList.remove('filming');
    if (!file) { button(); play(); return; }
    me.ready.video = file;
  } else if (!file) {
    file = me.ready[mode] = build(mode);
  }
  if (file instanceof Promise) {
    const wait = setTimeout(() => { if (N === me) button({ text: 'Un momento…', part: 0 }); }, 250);
    try { file = await file; } catch (e) { console.warn('Compartir:', e); file = null; me.ready = {}; }
    clearTimeout(wait);
    if (N !== me) return;
    if (!file) { button(); K.toast('No se ha podido preparar'); return; }
    me.ready[mode] = file;
  }
  if (save) { keep(file); button(); if (mode === 'video') play(); return; }
  button();
  const ok = await hand(file);
  if (N !== me) return;
  if (ok === 'otra') { // ha tardado más de lo que dura el permiso del toque: ya está hecho y solo falta mandarlo
    button({ text: `Listo. ${SENDS[mode]}`, done: true });
    if (!calm()) spring($('.sh-send'), { s: [1.05, 1] }, SPRING.press);
    tick(12);
    return;
  }
  if (ok) { tick(10); button({ text: K.canShare ? 'Enviado' : 'Guardado', done: true }); await nap(1500); if (N === me) button(); }
  if (N === me && me.mode === 'video' && !me.film) play();
}

// ───────────────────────── Lo que se toca ─────────────────────────

const DO = {
  look(i) { if (N.film?.on) return; if (i !== N.look) { setLook(i); scrollToLook(); } },
  // Tocar la tarjeta: la de al lado se pone en medio; la del medio, si es un vídeo, se para o sigue.
  card(i) { if (i !== N.look) { DO.look(i); return; } if (N.mode === 'video' && !N.film?.on && tune?.src) { if (tune.paused) tune.play().catch(() => {}); else tune.pause(); } },
  cover() { N.kept = N.sel || N.kept; setVerses(null); },
  verses() { if (!N.sel) setVerses(N.kept || around(null)); },
  pick: openLines,
  line: pickLine,
  'lines-done': closeLines,
  size: setSize,
  send: () => send(),
  save: () => send(true),
};
export function act(el) {
  if (!N || (N.film?.on && el.dataset.do !== 'send')) return undefined;
  return DO[el.dataset.do]?.(Number(el.dataset.i));
}
export const musicOn = () => { if (N?.mode === 'video') tune?.pause(); }; // ha vuelto a sonar la canción: las dos a la vez, no
export const mode = (v) => { if (N) setMode(v); };
export const now = () => N; // para las pruebas
