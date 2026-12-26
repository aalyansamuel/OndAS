// view.js — Dibujar sin parpadeos: cambios mínimos en pantalla y listas largas que solo pintan lo que se ve.

// ───────────────────────── Cambios mínimos ─────────────────────────
// En vez de tirar la pantalla y volverla a crear, se compara con la nueva y se toca solo lo que cambia.
// Así las carátulas no parpadean y no se pierde el foco ni la posición.

function keyOf(n) {
  if (n.nodeType !== 1) return '';
  const k = n.id || n.getAttribute('data-k');
  if (k) return k;
  const id = n.getAttribute('data-id') || n.getAttribute('data-key');
  return id ? `${n.getAttribute('data-act')}:${id}` : '';
}

function syncAttrs(a, b) {
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
}

function morphNode(a, b) {
  if (a.nodeType === 3 || a.nodeType === 8) {
    if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
    return;
  }
  if (a.nodeType !== 1) return;
  if (a.tagName === 'IMG' && a.hasAttribute('data-art')) {
    // Misma carátula: se queda la que ya está cargada.
    const ready = a.classList.contains('ready');
    const cls = b.className.replace(/\s*\bready\b/, '') + (ready ? ' ready' : '');
    if (a.className !== cls) a.className = cls;
    return;
  }
  if (a.classList.contains('vl') && b.classList.contains('vl')) {
    // Lista larga: sus filas las gestiona LongList.
    a.dataset.vl = b.dataset.vl;
    return;
  }
  const pressed = a.classList.contains('pressed');
  syncAttrs(a, b);
  if (pressed) a.classList.add('pressed');
  if (a.tagName === 'INPUT') {
    if (a.type === 'checkbox') a.checked = b.hasAttribute('checked');
    else if (a !== document.activeElement && a.value !== b.value) a.value = b.value;
    return;
  }
  morphKids(a, b);
  if (a.tagName === 'SELECT') a.value = b.value;
}

const sameKind = (a, b) => a.nodeType === b.nodeType
  && (a.nodeType !== 1 || (a.tagName === b.tagName && keyOf(a) === keyOf(b)
    && a.classList.contains('vl') === b.classList.contains('vl')
    && (a.tagName !== 'IMG' || a.getAttribute('data-art') === b.getAttribute('data-art'))));

function morphKids(a, b) {
  let keyed = null;
  let cur = a.firstChild;
  for (const next of [...b.childNodes]) {
    if (cur && cur.isEqualNode(next)) { cur = cur.nextSibling; continue; } // igual: ni se mira por dentro
    if (cur && sameKind(cur, next)) {
      const n = cur;
      cur = cur.nextSibling;
      morphNode(n, next);
      continue;
    }
    const k = keyOf(next);
    let found = null;
    if (k) {
      if (!keyed) {
        keyed = new Map();
        for (let n = cur; n; n = n.nextSibling) { const kk = keyOf(n); if (kk && !keyed.has(kk)) keyed.set(kk, n); }
      }
      found = keyed.get(k);
      if (found && !sameKind(found, next)) found = null;
    }
    if (found) {
      keyed.delete(k);
      if (found === cur) cur = cur.nextSibling;
      a.insertBefore(found, cur);
      morphNode(found, next);
    } else a.insertBefore(next, cur);
  }
  while (cur) { const n = cur; cur = cur.nextSibling; n.remove(); }
}

export function morph(el, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  morphKids(el, t.content);
}

// ───────────────────────── Listas largas ─────────────────────────
// La lista se divide en trozos de altura conocida. Solo tienen filas los que están cerca de la pantalla;
// los demás son un hueco vacío del tamaño exacto, así que la barra de desplazamiento es la real.

// Preguntar el alto de la ventana obliga al navegador a recolocarlo todo: se pregunta una vez y se recuerda.
let tall = 0;
const viewH = () => tall || (tall = window.innerHeight);
window.addEventListener('resize', () => { tall = 0; });

const PER = 24;
const MARGIN = 1500;
const specs = new Map();
let seq = 0;

// Devuelve el HTML de una lista larga. row(i) da el HTML de cada elemento.
// Para cuadrículas: cols columnas y alto por línea en h.
export function longList({ count, h, row, cols = 1, cls = 'list' }) {
  const id = String(++seq);
  specs.set(id, { count, h, row, cols, cls });
  return `<div class="vl" data-vl="${id}"></div>`;
}

let pageIO = null;
const ios = new WeakMap();
function observerFor(root) {
  const make = (r) => new IntersectionObserver(onCross, { root: r, rootMargin: `${r ? 700 : MARGIN}px 0px` });
  if (!root) { if (!pageIO) pageIO = make(null); return pageIO; }
  if (!ios.has(root)) ios.set(root, make(root));
  return ios.get(root);
}
function onCross(entries) {
  for (const e of entries) {
    const c = e.target;
    // Una pantalla guardada (fuera del documento) conserva sus filas.
    if (!c.isConnected || !c._list || (!e.isIntersecting && !e.boundingClientRect.height)) continue;
    if (e.isIntersecting) c._list.fill(c); else c._list.empty(c);
  }
}

class LongList {
  constructor(el, spec, root, ready) {
    this.el = el;
    this.io = observerFor(root);
    this.ready = ready;
    this.set(spec);
  }

  set(spec) {
    this.spec = spec;
    const { count, h, cols, cls } = spec;
    const per = PER - (PER % cols);
    this.per = per;
    const n = Math.ceil(count / per);
    const kids = this.el.children;
    while (kids.length > n) { this.io.unobserve(kids[kids.length - 1]); kids[kids.length - 1].remove(); }
    for (let i = 0; i < n; i++) {
      let c = kids[i];
      const lines = Math.ceil((Math.min(count, (i + 1) * per) - i * per) / cols);
      const height = `${lines * h}px`;
      if (!c) {
        c = document.createElement('div');
        c.className = `vc ${cls}`;
        c._list = this;
        c._i = i;
        c.style.height = height;
        this.el.append(c);
        this.io.observe(c);
      } else {
        if (c.style.height !== height) c.style.height = height;
        if (c._on) this.paint(c);
      }
    }
    // El primer trozo se pinta ya; el resto, según se acerque a la pantalla.
    if (n && !kids[0]._on) this.fill(kids[0]);
    if (n > 1 && spec.h * (per / cols) < viewH() && !kids[1]._on) this.fill(kids[1]);
  }

  html(c) {
    const a = c._i * this.per;
    const b = Math.min(this.spec.count, a + this.per);
    let s = '';
    for (let i = a; i < b; i++) s += this.spec.row(i);
    return s;
  }

  fill(c) {
    if (c._on) return;
    c._on = true;
    c.classList.add('on');
    c.innerHTML = this.html(c);
    this.ready?.(c);
  }

  paint(c) { morph(c, this.html(c)); this.ready?.(c); }

  empty(c) {
    if (!c._on) return;
    c._on = false;
    c.classList.remove('on');
    c.textContent = '';
  }

  // Pinta ya la zona que rodea a un elemento (para saltos con el índice).
  ensure(index) {
    const k = Math.floor(index / this.per);
    for (const i of [k, k + 1]) if (this.el.children[i]) this.fill(this.el.children[i]);
  }

  offsetOf(index) { return this.el.offsetTop + Math.floor(index / this.spec.cols) * this.spec.h; }
}

// Pone en marcha (o actualiza) las listas largas que haya dentro de root.
export function mountLists(root, ready, scroller = null) {
  for (const el of root.querySelectorAll('.vl')) {
    const spec = specs.get(el.dataset.vl);
    if (!spec) continue;
    specs.delete(el.dataset.vl);
    if (el._list) el._list.set(spec); else el._list = new LongList(el, spec, scroller, ready);
  }
}

// ───────────────────────── Turnos ─────────────────────────

const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 2500 }) : (f) => setTimeout(f, 120);

// Ejecuta algo cuando no haya una animación en marcha, para no quitarle fotogramas.
let busy = 0;
const waiting = new Set();
export function hold(promise) {
  busy++;
  promise.finally(() => {
    busy--;
    if (!busy && waiting.size) requestAnimationFrame(() => { if (busy) return; const l = [...waiting]; waiting.clear(); l.forEach((f) => f()); });
  });
  return promise;
}
export const isBusy = () => busy > 0;
export function whenFree(fn) { if (busy) waiting.add(fn); else fn(); }
export const whenIdle = (fn) => idle(() => whenFree(fn));
