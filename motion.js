// motion.js — Muelles, gestos y respuesta al tacto.
//
// Safari mueve en la GPU las animaciones de transform y opacity con curvas sencillas, pero con linear() o con un
// cubic-bezier que rebota las pasa al hilo principal, y ahí dan tirones. Por eso los muelles se calculan aquí y se
// entregan como fotogramas ya hechos: se ven igual y no dependen de lo ocupado que esté JavaScript.

const prefersCalm = matchMedia('(prefers-reduced-motion: reduce)');
let lite = false;
export const setLite = (v) => { lite = !!v; };
// «Reducir movimiento» del sistema, o las animaciones mínimas en Ajustes: solo fundidos cortos.
export const calm = () => lite || prefersCalm.matches;

export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, p) => a + (b - a) * p;

// ───────────────────────── Muelles ─────────────────────────

export const SPRING = {
  page: { response: 0.4, damping: 1 },
  fly: { response: 0.42, damping: 0.86 },
  sheet: { response: 0.36, damping: 0.92 },
  player: { response: 0.42, damping: 0.9 },
  snap: { response: 0.3, damping: 0.86 },
  lyric: { response: 0.62, damping: 0.94 },
  verse: { response: 0.7, damping: 1 },
  bouncy: { response: 0.34, damping: 0.55 },
};

// x(t) es lo que falta por recorrer: empieza en 1 y acaba en 0.
// velocity: velocidad con la que ya venía, en recorridos por segundo hacia el destino.
export function springCurve({ response = 0.4, damping = 1, velocity = 0 } = {}) {
  const w = (2 * Math.PI) / response;
  const v = -clamp(velocity, -40, 40);
  let x;
  if (damping < 1) {
    const wd = w * Math.sqrt(1 - damping * damping);
    const b = (v + damping * w) / wd;
    x = (t) => Math.exp(-damping * w * t) * (Math.cos(wd * t) + b * Math.sin(wd * t));
  } else {
    x = (t) => Math.exp(-w * t) * (1 + (v + w) * t);
  }
  let last = 0;
  for (let t = 0; t < 2; t += 1 / 60) if (Math.abs(x(t)) > 0.0012) last = t;
  return { x, T: last + 1 / 60 };
}

// Convierte un muelle en fotogramas. fn recibe el avance p (0 → 1, con rebote si lo hay).
export function sample(opts, fn) {
  const { x, T } = springCurve(opts);
  const n = Math.max(2, Math.ceil(T * 60));
  const frames = [];
  for (let i = 0; i <= n; i++) frames.push(fn(i === n ? 1 : 1 - x((i / n) * T)));
  return { frames, duration: T * 1000, x };
}

export const tf = (x = 0, y = 0, s = 1) => `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${s.toFixed(4)})`;

const running = new WeakMap();

// Chrome guarda el estilo de lo que se está moviendo. Si justo entonces cambia algo heredado, como la visibilidad de lo que
// tapa el reproductor, se queda con el de antes y el elemento no se vuelve a ver. Tocar su estilo le obliga a calcularlo.
let fresh = 0;
const renew = (el) => el.style.setProperty('--fresh', (fresh = (fresh + 1) % 10));
export function renewMoving() {
  for (const a of document.getAnimations?.() || []) if (a.effect?.target?.style && !a.effect.pseudoElement) renew(a.effect.target);
}

// Lanza una animación sobre un elemento (cancela la anterior). El estado final es siempre el del CSS.
// Devuelve una promesa: true si terminó, false si se interrumpió.
export function run(el, { frames, duration }, { delay = 0, easing = 'linear' } = {}) {
  running.get(el)?.cancel();
  if (document.hidden || !el.animate) return Promise.resolve(true);
  const a = el.animate(frames, { duration, delay, easing, fill: 'backwards' });
  running.set(el, a);
  renew(el);
  return new Promise((resolve) => {
    let timer = 0;
    const end = (ok) => {
      clearTimeout(timer);
      if (running.get(el) === a) running.delete(el);
      resolve(ok);
    };
    a.onfinish = () => end(true);
    a.oncancel = () => end(false);
    // Por si el navegador no avisa del final.
    let tries = 0;
    const check = () => {
      if (!document.hidden && a.playState !== 'finished' && a.playState !== 'idle' && (a.currentTime ?? 0) < duration + delay - 1 && tries++ < 60) timer = setTimeout(check, 250);
      else end(true);
    };
    timer = setTimeout(check, duration + delay + 250);
  });
}

export function stop(el) { running.get(el)?.cancel(); }
export const isRunning = (el) => running.has(el);

// Muelle sobre posición, tamaño y opacidad: spring(el, { y: [40, 0], o: [0, 1] }, SPRING.sheet)
export function spring(el, { x = [0, 0], y = [0, 0], s = [1, 1], o = null }, opts = SPRING.snap, { delay = 0 } = {}) {
  return run(el, sample(opts, (p) => {
    const f = { transform: tf(lerp(x[0], x[1], p), lerp(y[0], y[1], p), lerp(s[0], s[1], p)) };
    if (o) f.opacity = clamp(lerp(o[0], o[1], p));
    return f;
  }), { delay });
}

export function fade(el, from, to, ms = 180, delay = 0) {
  return run(el, { frames: [{ opacity: from }, { opacity: to }], duration: ms }, { delay, easing: 'ease-out' });
}

// Una ola que recorre la pantalla de arriba abajo: cada pieza entra un poco después que la que tiene encima. Las que no se ven, ni se tocan.
// x, y, s, o: de dónde sale cada una. span: lo que tarda la ola en llegar abajo, en milésimas.
export function ripple(els, { x = 0, y = 0, s = 1, o = 0, opts = SPRING.page, span = 150, wait = 0 } = {}) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const seen = [];
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width && r.bottom > 0 && r.top < h && r.right > 0 && r.left < w) seen.push([el, wait + (Math.max(0, r.top) / h + (Math.max(0, r.left) / w) * 0.3) * span]);
  }
  const k = sample(opts, (p) => ({ transform: tf(x * (1 - p), y * (1 - p), lerp(s, 1, p)), opacity: clamp(lerp(o, 1, p * 1.3)) }));
  return Promise.all(seen.map(([el, delay]) => run(el, k, { delay })));
}

// El elemento ya está en su sitio final: se anima desde el hueco que ocupaba antes.
export function flip(el, from, opts = SPRING.fly, { fadeIn = false, delay = 0 } = {}) {
  const to = el.getBoundingClientRect();
  if (!from || !to.width || !from.width) return Promise.resolve(true);
  const k = from.width / to.width;
  el.style.transformOrigin = '0 0';
  return spring(el, { x: [from.left - to.left, 0], y: [from.top - to.top, 0], s: [k, 1], o: fadeIn ? [0, 1] : null }, opts, { delay })
    .then((ok) => { if (ok) el.style.transformOrigin = ''; return ok; });
}

// Cuánto está desplazado ahora mismo un elemento a mitad de animación.
export function offsetNow(el) {
  const t = getComputedStyle(el).transform;
  if (!t || t === 'none') return { x: 0, y: 0, s: 1 };
  const m = new DOMMatrixReadOnly(t);
  return { x: m.m41, y: m.m42, s: m.a };
}

// Resistencia elástica al pasarse de un límite.
export const rubber = (d, size = 300, k = 0.55) => (d === 0 ? 0 : Math.sign(d) * (1 - 1 / ((Math.abs(d) * k) / size + 1)) * size);

// ───────────────────────── Vibración ─────────────────────────
// Solo Android la permite desde una web. En iPhone, los interruptores vibran solos.
export const tick = (ms = 8) => { try { navigator.vibrate?.(ms); } catch { /* no disponible */ } };

// ───────────────────────── Arrastre ─────────────────────────
// axis: 'x', 'y' o 'xy' (se queda con la dirección dominante).
// can(ev) decide al tocar; start({ dx, dy, axis, ev }) puede devolver false para dejarlo pasar al scroll.
// early({ dx, dy, ev }): true si hay que quitarle el gesto al scroll desde el primer milímetro (iPhone no deja hacerlo después).

export function drag(el, { axis = 'y', slop = 7, can, early, start, move, end }) {
  let phase = 'idle';
  let sx = 0;
  let sy = 0;
  let cx = 0;
  let cy = 0;
  let dir = '';
  let pts = [];
  let raf = 0;
  const flush = () => { raf = 0; if (phase === 'on') move?.({ dx: cx - sx, dy: cy - sy, axis: dir }); };
  const finish = (cancelled) => {
    if (phase !== 'on') { phase = 'idle'; return; }
    phase = 'idle';
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    const now = performance.now();
    const recent = pts.filter((p) => now - p[0] < 110);
    const a = recent[0];
    const b = pts[pts.length - 1];
    const dt = a && b ? (b[0] - a[0]) / 1000 : 0;
    end?.({
      dx: cx - sx, dy: cy - sy, axis: dir, cancelled,
      vx: dt > 0.008 ? (b[1] - a[1]) / dt : 0,
      vy: dt > 0.008 ? (b[2] - a[2]) / dt : 0,
    });
  };
  el.addEventListener('touchstart', (ev) => {
    if (ev.touches.length !== 1) { finish(true); phase = 'dead'; return; }
    const t = ev.touches[0];
    sx = cx = t.clientX;
    sy = cy = t.clientY;
    pts = [[performance.now(), sx, sy]];
    phase = can && !can(ev) ? 'dead' : 'maybe';
  }, { passive: true });
  el.addEventListener('touchmove', (ev) => {
    if (phase !== 'maybe' && phase !== 'on') return;
    const t = ev.touches[0];
    cx = t.clientX;
    cy = t.clientY;
    if (phase === 'maybe') {
      const dx = cx - sx;
      const dy = cy - sy;
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      if (Math.max(ax, ay) < slop) {
        if (Math.max(ax, ay) > 2 && early?.({ dx, dy, ev }) && ev.cancelable) ev.preventDefault();
        return;
      }
      dir = ax > ay ? 'x' : 'y';
      if ((axis !== 'xy' && dir !== axis) || (start && start({ dx, dy, axis: dir, ev }) === false)) { phase = 'dead'; return; }
      phase = 'on';
      sx = cx; // se cuenta desde aquí para que no dé un salto
      sy = cy;
    }
    if (ev.cancelable) ev.preventDefault();
    pts.push([performance.now(), cx, cy]);
    if (pts.length > 12) pts.shift();
    if (!raf) raf = requestAnimationFrame(flush);
  }, { passive: false });
  el.addEventListener('touchend', () => finish(false), { passive: true });
  el.addEventListener('touchcancel', () => finish(true), { passive: true });
}

// ───────────────────────── De lado ─────────────────────────
// Para pasar de pantalla deslizando en horizontal. Lo vertical es del navegador desde el primer milímetro (touch-action: pan-y en el CSS):
// deslizar una lista no espera a JavaScript, aquí solo llegan los gestos que van de lado.
const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
let unpress = () => {}; // suelta lo que estuviera pulsado (pressFeedback)
export function sideways(el, { can, start, move, end }) {
  let id = null; // el dedo que se sigue
  let on = false;
  let sx = 0;
  let sy = 0;
  let cx = 0;
  let pts = [];
  let raf = 0;
  const flush = () => { raf = 0; if (on) move(cx - sx); };
  const finish = (ok) => {
    id = null;
    if (!on) return;
    on = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    window.addEventListener('click', swallow, true); // soltar el dedo aquí no es tocar lo que haya debajo
    setTimeout(() => window.removeEventListener('click', swallow, true), 60);
    const now = performance.now();
    const a = pts.find((p) => now - p[0] < 110);
    const b = pts[pts.length - 1];
    const dt = a ? (b[0] - a[0]) / 1000 : 0;
    end({ dx: cx - sx, vx: ok && dt > 0.008 ? (b[1] - a[1]) / dt : 0, ok });
  };
  el.addEventListener('pointerdown', (ev) => {
    finish(false);
    if (ev.pointerType === 'mouse' || !ev.isPrimary || !can(ev)) return;
    id = ev.pointerId;
    sx = cx = ev.clientX;
    sy = ev.clientY;
    pts = [[performance.now(), sx]];
  });
  window.addEventListener('pointermove', (ev) => {
    if (id == null || ev.pointerId !== id) return;
    cx = ev.clientX;
    if (!on) {
      const ax = Math.abs(cx - sx);
      const ay = Math.abs(ev.clientY - sy);
      if (Math.max(ax, ay) < 10) return;
      if (ax < ay * 1.4 || start(cx - sx) === false) { id = null; return; }
      on = true;
      unpress(); // en Android, el aviso de que el dedo se mueve (touchmove) llega más tarde que este, y se abriría el menú de la pulsación larga
      sx = cx; // se cuenta desde aquí para que no dé un salto
    }
    pts.push([performance.now(), cx]);
    if (pts.length > 12) pts.shift();
    if (!raf) raf = requestAnimationFrame(flush);
  });
  window.addEventListener('pointerup', (ev) => { if (ev.pointerId === id) finish(true); });
  window.addEventListener('pointercancel', (ev) => { if (ev.pointerId === id) finish(false); });
}

// ───────────────────────── Pulsación ─────────────────────────
// Como en una app nativa: lo que tocas responde al momento, pero no parpadea si solo estabas deslizando la lista.

export function pressFeedback(root, { selector, onLongPress, longSelector, tilts }) {
  let el = null;
  let x = 0;
  let y = 0;
  let sy = 0;
  let showTimer = 0;
  let longTimer = 0;
  let long = false;
  const still = () => Math.abs(window.scrollY - sy) < 3; // en un móvil lento, el aviso de que el dedo se mueve puede llegar después que el de pulsación larga
  // Al soltar, el resaltado se va con suavidad. La transición solo está puesta en ese momento.
  const letGo = (e) => { e.classList.add('let-go'); e.classList.remove('pressed'); setTimeout(() => e.classList.remove('let-go'), 420); };
  const release = () => {
    clearTimeout(showTimer);
    clearTimeout(longTimer);
    if (el?.classList.contains('pressed')) letGo(el);
    el = null;
  };
  unpress = release;
  root.addEventListener('touchstart', (ev) => {
    release();
    long = false;
    if (ev.touches.length !== 1) return;
    const target = ev.target.closest?.(selector);
    if (!target || target.disabled) return;
    el = target;
    x = ev.touches[0].clientX;
    y = ev.touches[0].clientY;
    sy = window.scrollY;
    const scrolls = target.matches('.row, .tile, .cell, .sheet-item, .kind, .pill, .sec-head button, .w-opt');
    if (target.matches(tilts)) { // las fichas se hunden por donde se tocan (ver .pressed en el CSS): --tx y --ty van de -1 a 1 desde el centro
      const r = target.getBoundingClientRect();
      target.style.setProperty('--tx', (((x - r.left) / r.width) * 2 - 1).toFixed(2));
      target.style.setProperty('--ty', (((y - r.top) / r.height) * 2 - 1).toFixed(2));
    }
    showTimer = setTimeout(() => { if (still()) el?.classList.add('pressed'); }, scrolls ? 55 : 0);
    const holder = longSelector && ev.target.closest?.(longSelector);
    if (holder && !ev.target.closest('.more, .reorder')) {
      longTimer = setTimeout(() => {
        if (!still()) { release(); return; }
        long = true;
        tick(12);
        onLongPress(holder);
        release();
      }, 460);
    }
  }, { passive: true });
  root.addEventListener('touchmove', (ev) => {
    if (!el) return;
    const t = ev.touches[0];
    if (Math.abs(t.clientX - x) > 9 || Math.abs(t.clientY - y) > 9) release();
  }, { passive: true });
  root.addEventListener('touchend', () => {
    if (!el) return;
    clearTimeout(longTimer);
    // En un toque muy rápido el resaltado aún no se había visto: se enseña un instante.
    const e = el;
    if (!e.classList.contains('pressed')) {
      clearTimeout(showTimer);
      e.classList.add('pressed');
      el = null;
      setTimeout(() => letGo(e), 90);
    } else release();
  }, { passive: true });
  root.addEventListener('touchcancel', release, { passive: true });
  // Tras una pulsación larga, soltar el dedo no debe contar como toque.
  root.addEventListener('click', (ev) => {
    if (long) { long = false; ev.stopPropagation(); ev.preventDefault(); }
  }, true);
}
