// feel.js — Los detalles que responden al dedo: ondas que bailan al deslizar, listas que dan un tirón al pararse, portadas que saltan al
// reproductor, corazones que estallan. Cada uno dura un momento y se apaga: con la app quieta no queda nada en marcha.
import { SPRING, calm, clamp, lerp, sample, run, spring } from './motion.js';

const onScreen = (r, extra = 0) => r.width > 0 && r.bottom > -extra && r.top < window.innerHeight + extra && r.right > 0 && r.left < window.innerWidth;

// ───────────────────────── Ondas ─────────────────────────
// Mientras se desliza, las barras de cada onda bailan, las pares a destiempo de las impares. Al parar se quedan vibrando, como una cuerda.

const dancing = new Map(); // dibujo → su animación
let looked = 0;

export function dance(root) {
  const now = performance.now();
  if (now - looked < 380) return; // de vez en cuando se mira si han asomado más
  looked = now;
  for (const el of root.querySelectorAll('.wave > svg')) {
    if (dancing.has(el) || dancing.size > 60 || el.closest('.kind.on') || !onScreen(el.getBoundingClientRect(), 120)) continue;
    const to = el.nextElementSibling ? 0.48 : 1.22; // una mitad se encoge mientras la otra crece
    dancing.set(el, el.animate([{ transform: 'scaleY(1)' }, { transform: `scaleY(${to})` }], { duration: 200 + ((dancing.size * 53) % 110), iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' }));
  }
}
export function rest() {
  looked = 0;
  if (!dancing.size) return;
  const all = [...dancing].map(([el, a]) => [el, a, new DOMMatrixReadOnly(getComputedStyle(el).transform).d]); // primero se lee todo
  dancing.clear();
  for (const [el, a, s] of all) {
    a.cancel();
    if (el.isConnected) run(el, sample({ response: 0.38, damping: 0.3 }, (p) => ({ transform: `scaleY(${lerp(s, 1, p).toFixed(3)})` })));
  }
}

// ───────────────────────── Tirones ─────────────────────────
// Un vaivén que empieza y acaba en su sitio. Cada pieza se mueve lo suyo (px) y empieza cuando le toca (wait), según dónde esté.

const SWING = Array.from({ length: 34 }, (_, i) => { const t = i / 60; return Math.exp(-6.4 * t) * Math.sin(14 * t) * 1.75 * (1 - (i / 33) ** 6); });
function swing(els, how) {
  if (calm() || document.hidden) return;
  const seen = [...els].map((el) => [el, el.getBoundingClientRect()]).filter(([, r]) => onScreen(r));
  for (const [el, r] of seen) {
    const { px, wait = 0 } = how(r);
    if (Math.abs(px) > 0.4) run(el, { frames: SWING.map((x) => ({ transform: `translate3d(0, ${(x * px).toFixed(2)}px, 0)` })), duration: 560 }, { delay: wait });
  }
}
// Una lista lanzada que se para de golpe: las filas se pasan un poco y vuelven, más cuanto más lejos del dedo. v: a qué velocidad iba.
export function tug(els, v, y = window.innerHeight / 2) {
  const far = -Math.sign(v) * clamp(Math.abs(v) / 130, 0, 24);
  swing(els, (r) => ({ px: far * clamp(Math.abs((r.top + r.bottom) / 2 - y) / (window.innerHeight * 0.55)) }));
}
// Una ola que baja por la pantalla.
export function wash(els, px = 16) { swing(els, (r) => ({ px, wait: (Math.max(0, r.top) / window.innerHeight) * 260 })); }

// ───────────────────────── Tirar hacia abajo ─────────────────────────
// Arriba del todo, al tirar de la pantalla (el rebote del iPhone), la onda del logo crece con el dedo.

const LOGO = [0.42, 0.66, 0.9, 0.72, 1, 0.78, 0.52];
export function stretchWave(page, d) {
  let el = page.querySelector(':scope > .pull');
  if (!d) { el?.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.className = 'pull';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = LOGO.map(() => '<i></i>').join('');
    page.append(el);
  }
  const amp = clamp(d / 96);
  el.style.opacity = clamp(d / 30);
  [...el.children].forEach((b, i) => { b.style.transform = `scaleY(${(0.1 + 0.9 * LOGO[i] * amp * (0.74 + 0.26 * Math.sin(d / 10 + i * 1.4))).toFixed(3)})`; });
}

// ───────────────────────── Llegadas ─────────────────────────
// Lo que el CSS hace con animation-timeline, para los navegadores que aún no lo llevan (el iPhone, hasta iOS 26.4): lo que asoma por abajo al
// deslizar llega con un muelle. can: si ahora se está deslizando hacia abajo.

const COMES = [
  ['.kind-row', (p) => ({ transform: `perspective(700px) rotateX(${((1 - p) * -46).toFixed(1)}deg) scale(${lerp(0.94, 1, p).toFixed(3)})`, opacity: clamp(lerp(0.3, 1, p * 1.4)) })],
  ['.sec-name, .section-head > h2, .group-title', (p) => ({ transform: `translate3d(${((1 - p) * -16).toFixed(1)}px, 0, 0)`, opacity: clamp(lerp(0.1, 1, p * 1.4)) })],
  ['.list:not(.vc):not(.editing) > .row', (p) => ({ transform: `translate3d(0, ${((1 - p) * 18).toFixed(1)}px, 0) scale(${lerp(0.92, 1, p).toFixed(3)})`, opacity: clamp(lerp(0.2, 1, p * 1.4)) })],
];
export function arrivals(can) {
  const made = COMES.map(([, look]) => sample({ response: 0.42, damping: 0.72 }, look));
  const io = new IntersectionObserver((list) => {
    if (!can()) return;
    for (const { target, isIntersecting, boundingClientRect: r } of list) if (isIntersecting && r.top > window.innerHeight * 0.55) run(target, made[target._comes]);
  }, { rootMargin: '0px 0px -84px 0px' });
  return (root) => COMES.forEach(([sel], i) => { for (const el of root.querySelectorAll(sel)) if (el._comes === undefined) { el._comes = i; io.observe(el); } });
}

// ───────────────────────── Al tocar ─────────────────────────

// Siete chispas, como las siete barras del logo.
export function burst(btn) {
  for (let i = 0; i < 7; i++) {
    const el = document.createElement('i');
    el.className = 'spark';
    btn.append(el);
    const turn = (i * 360) / 7 - 90;
    run(el, sample({ response: 0.62, damping: 1 }, (p) => ({ transform: `rotate(${turn.toFixed(1)}deg) translateX(${lerp(12, 33 + (i % 2) * 7, p).toFixed(1)}px) scaleX(${lerp(1.5, 0.3, p).toFixed(2)})`, opacity: clamp((1 - p) * 2.2) }))).then(() => el.remove());
  }
}
// Un anillo que se abre desde un botón redondo.
export function ringOut(btn) {
  const el = document.createElement('i');
  el.className = 'halo';
  btn.prepend(el);
  run(el, sample({ response: 0.7, damping: 1 }, (p) => ({ transform: `scale(${lerp(0.9, 1.62, p).toFixed(3)})`, opacity: clamp(1 - p) * 0.42 }))).then(() => el.remove());
}

// La portada de la fila que se toca salta al mini reproductor. slot: su hueco.
export function toss(art, slot) {
  const [a, b] = [art.getBoundingClientRect(), slot.getBoundingClientRect()];
  if (!onScreen(a) || !b.width || document.hidden) return;
  const el = art.cloneNode(true);
  el.classList.add('flyer', 'toss');
  Object.assign(el.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px`, borderRadius: getComputedStyle(art).borderRadius });
  document.body.append(el);
  slot.style.opacity = 0;
  const [dx, dy, k] = [a.left - b.left + (a.width - b.width) / 2, a.top - b.top + (a.height - b.height) / 2, a.width / b.width];
  const side = Math.min(54, 14 + Math.abs(dy) * 0.07); // el salto va en curva
  run(el, sample({ response: 0.5, damping: 0.92 }, (p) => {
    const up = Math.sin(Math.PI * clamp(p));
    return { transform: `translate3d(${(dx * (1 - p) + side * up).toFixed(1)}px, ${(dy * (1 - p)).toFixed(1)}px, 0) scale(${(lerp(k, 1, p) + 0.2 * up).toFixed(3)}) rotate(${(9 * up).toFixed(1)}deg)` };
  })).then(() => {
    el.remove();
    slot.style.opacity = '';
    if (slot.isConnected) spring(slot, { s: [1.26, 1] }, SPRING.bouncy);
  });
}

// El icono de un botón se mueve según lo que hace.
const NUDGE = {
  next: (p) => ({ transform: `translate3d(${((1 - p) * 11).toFixed(1)}px, 0, 0)` }),
  prev: (p) => ({ transform: `translate3d(${((1 - p) * -11).toFixed(1)}px, 0, 0)` }),
  shuffle: (p) => ({ transform: `scale(${lerp(0.8, 1, p).toFixed(3)}, ${lerp(-1, 1, p).toFixed(3)})` }),
  repeat: (p) => ({ transform: `rotate(${((1 - p) * -200).toFixed(1)}deg)` }),
  pop: (p) => ({ transform: `scale(${lerp(0.6, 1, p).toFixed(3)})` }),
};
export function nudge(btn, how = 'pop') {
  const el = btn?.querySelector('svg');
  if (el && !calm() && !document.hidden) run(el, sample(how === 'repeat' || how === 'shuffle' ? { response: 0.5, damping: 0.7 } : { response: 0.36, damping: 0.45 }, NUDGE[how]));
}

// ───────────────────────── Índice alfabético ─────────────────────────
// Las letras se abren en ola alrededor del dedo. Al soltar, el CSS las devuelve a su sitio.
export function bulge(az, y) {
  az._at ||= [...az.children].map((s) => { const r = s.getBoundingClientRect(); return (r.top + r.bottom) / 2; });
  [...az.children].forEach((s, i) => {
    const g = y == null ? 0 : Math.exp(-(((az._at[i] - y) / 36) ** 2));
    s.style.transform = g > 0.02 ? `translate3d(${(-34 * g).toFixed(1)}px, 0, 0) scale(${(1 + 0.9 * g).toFixed(3)})` : '';
  });
  if (y == null) az._at = null;
}
