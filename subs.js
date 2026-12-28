// subs.js — Los cinco estilos de la letra. Las palabras van con la hora de la canción y, mientras suena, solo se mueven capas
// que ya están pintadas (transform y opacity): el navegador no tiene que volver a dibujar nada en cada fotograma.
import { SPRING, calm, clamp, spring, fade, isRunning, offsetNow } from './motion.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ESC[c]);

// kind: page, la letra entera por estrofas; list, líneas grandes que van subiendo; stage, una frase cada vez.
// fill: la línea que suena se va llenando. at: a qué altura va, de 0 a 1. cut, chars: palabras y letras por frase.
export const STYLES = [
  { id: 'estrofas', name: 'Estrofas', kind: 'page', fill: true },
  { id: 'karaoke', name: 'Karaoke', kind: 'list', fill: true },
  { id: 'clasica', name: 'Clásica', kind: 'list' },
  { id: 'foco', name: 'Foco', kind: 'list', fill: true, at: 0.36 },
  { id: 'elegante', name: 'Elegante', kind: 'stage', cut: 9, chars: 46 },
];
export const styleOf = (id) => STYLES.find((s) => s.id === id) || STYLES[0];
export const SIZES = [['s', 0.8, 'Pequeña'], ['m', 1, 'Normal'], ['l', 1.22, 'Grande'], ['xl', 1.5, 'Enorme']];
export const FONTS = [
  ['', 'Del estilo', ''], ['sf', 'Normal', 'var(--font)'], ['round', 'Redonda', 'ui-rounded, "SF Pro Rounded", "Onda Fredoka", sans-serif'], ['serif', 'Libro', 'ui-serif, "New York", Georgia, serif'],
  ['anton', 'Cartel', '"Onda Anton", Impact, sans-serif'], ['caveat', 'A mano', '"Onda Caveat", cursive'], ['serif2', 'Elegante', '"Onda Instrument", ui-serif, serif'],
  ['elite', 'Máquina', '"Onda Elite", ui-monospace, monospace'], ['neon', 'Neón', '"Onda Neon", ui-rounded, sans-serif'], ['pixel', 'Píxel', '"Onda Pixel", ui-monospace, monospace'], ['disco', 'Setentas', '"Onda Disco", ui-serif, serif'],
];
export const COLORS = [['', 'Del estilo'], ['cover', 'De la portada'], ['#ffffff', 'Blanco'], ['#ffe14d', 'Amarillo'], ['#ffa94d', 'Naranja'], ['#ff7a70', 'Coral'], ['#ff86cf', 'Rosa'], ['#bda4ff', 'Violeta'], ['#7cbcff', 'Azul'], ['#54e6d4', 'Turquesa'], ['#86ec8d', 'Verde']];
export const BACKS = [['', 'Portada'], ['black', 'Negro'], ['white', 'Blanco']];
export const PLAIN = { style: STYLES[0].id, size: 'm', font: '', color: '', align: '', caps: null, back: '', shift: 0 };

// Lo guardado, puesto al día: los estilos y fondos que ya no están pasan al que más se les parece.
export function tidy(o) {
  const out = { ...PLAIN, ...o };
  if (!STYLES.some((s) => s.id === out.style)) out.style = PLAIN.style;
  if (!BACKS.some((b) => b[0] === out.back)) out.back = out.back === 'dark' ? 'black' : '';
  return out;
}

// ───────────────────────── Colores ─────────────────────────

const light = (r, g, b) => [r, g, b].reduce((n, v, i) => { const c = v / 255; return n + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); }, 0);
const rgb = (h, s, l) => { const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; };
// El mismo tono, tan oscuro como haga falta para leerlo sobre blanco (contraste de 4,6 o más). Sin tono, negro.
export function onWhite(h, s) {
  if (s < 12) return '#111113';
  for (let l = 0.5; l > 0.06; l -= 0.01) { const c = rgb(h, Math.max(0.62, s / 100), l); if (1.05 / (light(...c) + 0.05) >= 4.6) return `rgb(${c.join(' ')})`; }
  return '#111113';
}
const hueOf = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const top = Math.max(r, g, b);
  const d = top - Math.min(r, g, b);
  if (!d) return [0, 0];
  const h = top === r ? ((g - b) / d + 6) % 6 : top === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, (d / (1 - Math.abs(2 * top - d - 1) || 1)) * 100];
};
// El color elegido, tal como se ve sobre ese fondo. cover: el de la portada, ya preparado.
export function inkOf(color, back, cover = '') {
  if (color === 'cover') return cover || (back === 'white' ? '#111113' : '#ffffff');
  return color && back === 'white' ? onWhite(...hueOf(color)) : color;
}

// Aplica a una caja el estilo elegido y los ajustes. cover: color de la portada.
export function dress(box, o, cover = '') {
  const st = styleOf(o.style);
  box.dataset.s = st.id;
  box.dataset.al = o.align;
  const put = (k, v) => { if (v) box.style.setProperty(k, v); else box.style.removeProperty(k); };
  const k = (SIZES.find((s) => s[0] === o.size) || SIZES[1])[1];
  put('--k', k === 1 ? '' : String(k));
  put('--on', inkOf(o.color, o.back, cover));
  put('--ff', (FONTS.find((f) => f[0] === o.font) || FONTS[0])[2]);
  put('--al', o.align);
  put('--caps', o.caps ? 'uppercase' : '');
  return st;
}

// Que las letras especiales estén listas antes de medir. Sin conexión se usan las del sistema.
export function faceReady(o) {
  const face = o.font ? (FONTS.find((f) => f[0] === o.font)?.[2].match(/"(Onda [^"]+)"/) || [])[1] : styleOf(o.style).id === 'elegante' ? 'Onda Instrument' : '';
  return face && document.fonts?.load ? document.fonts.load(`20px "${face}"`, 'Añ').catch(() => {}) : Promise.resolve();
}

// ───────────────────────── Tiempos ─────────────────────────

// Letra sin escuchar: a cada palabra le toca un rato según lo larga que es. Vale para enseñarlas por orden, no para ir clavado.
export function spread(text, from, to) {
  const w = text.split(/\s+/);
  const all = w.reduce((n, x) => n + x.length + 2, 0);
  const len = Math.min(Math.max(0.3, to - from - 0.05), 0.5 + 0.1 * all);
  let done = 0;
  return w.map((x) => { const t = from + (len * done) / all; done += x.length + 2; return t; });
}

// Parte las líneas en frases cortas, sin separar lo que se canta seguido ni dejar una palabra suelta al final.
function cutLines(lines, max, chars) {
  const out = [];
  lines.forEach((l) => {
    if (!l.text) { out.push({ t: l.t, e: l.e, w: null }); return; }
    const w = l.text.split(/\s+/);
    const put = (a, b) => out.push({ t: l.k[a], e: b < w.length ? Math.min(l.k[b], l.k[b - 1] + 1.6) : l.e, w: w.slice(a, b), k: l.k.slice(a, b), sure: l.sure });
    const size = (a, b) => w.slice(a, b).join(' ').length;
    let a = 0;
    for (let b = 1; b <= w.length; b++) {
      if (b < w.length && l.k[b] - l.k[b - 1] < 1.1) continue;
      const n = Math.max(1, Math.ceil((b - a) / max), Math.ceil(size(a, b) / chars));
      const step = size(a, b) / n;
      let from = a;
      for (let p = 1; p <= n && from < b; p++) {
        let to = p === n ? b : from + 1;
        while (to < b && p < n && size(a, to + 1) <= step * p + 1.5) to++;
        put(from, to);
        from = to;
      }
      a = b;
    }
  });
  return out;
}

// ───────────────────────── La letra en pantalla ─────────────────────────

const LEAD = 0.42;       // la lista empieza a moverse antes de que se cante la línea, y así ya está en su sitio cuando toca
const LEAD_STAGE = 0.14;
const HEAD = 0.1;       // cada palabra se empieza a llenar un pelín antes: si va justa, el ojo la ve tarde
const DOTS = '<i></i><i></i><i></i>';
const px = (n) => `${n.toFixed(2)}px`;
let pen = null; // para medir texto sin colocarlo

export class Subs {
  constructor(box) { this.box = box; box.classList.add('subs'); this.clear(); }

  clear() {
    this._drop();
    this.units = null;
    this.els = [];
    this.tops = [];
    this.i = -1;
    this.cue = null;
    this.stage = null;
    this.page = null;
    this.box.classList.remove('stage', 'paged');
  }

  get list() { return !!this.units && !this.stage; }

  // lines: [{ t, e, text, k: [segundo de cada palabra], sure, p: empieza estrofa }]; las que no llevan texto son ratos sin voz.
  // tint: el color de la portada.
  show(lines, o, { head = '', foot = '', tint = '' } = {}) {
    this.clear();
    const st = this.st = dress(this.box, o, tint);
    const stage = st.kind === 'stage';
    const U = this.units = stage ? cutLines(lines, st.cut, st.chars) : lines.map((l) => ({ t: l.t, e: l.e, w: l.text ? l.text.split(/\s+/) : null, k: l.k, sure: l.sure }));
    // Cuándo entra cada una: un poco antes, sin pisar el final de la anterior.
    const lead = stage ? LEAD_STAGE : LEAD;
    U.forEach((u, i) => { const p = U[i - 1]; u.s = Math.min(u.t - Math.min(lead, 0.1), Math.max(u.t - lead, p?.w && p.sure ? p.e : 0)); if (p && u.s <= p.s) u.s = p.s + 0.01; });
    if (stage) {
      this.box.classList.add('stage');
      this.box.innerHTML = `${head}<div class="stg"></div>`;
      this.stage = this.box.lastElementChild;
      return;
    }
    const paged = st.kind === 'page';
    const html = lines.map((l) => (l.text ? `<button class="ly${paged && l.p ? ' st' : ''}" data-act="ly-seek" data-t="${l.t}"><span>${esc(l.text)}</span></button>`
      : `<span class="ly gap" data-t="${l.t}" aria-hidden="true">${DOTS}</span>`)).join('');
    this.box.classList.toggle('paged', paged);
    this.box.innerHTML = head + (paged ? `<div class="verses">${html}</div>` : html) + foot;
    this.page = paged ? this.box.querySelector('.verses') : null;
    this.els = [...this.box.querySelectorAll('.ly')];
    if (paged) { // de qué línea a qué línea va la estrofa de cada una; un rato sin voz cuenta con la que viene
      let from = 0;
      this.verse = lines.map((l, i) => { if (l.p) from = i; return from; });
      for (let i = lines.length - 2; i >= 0; i--) if (!lines[i].text) this.verse[i] = this.verse[i + 1];
    }
    this.measure();
  }

  // La posición de cada línea se mide una vez; después solo se hacen cuentas.
  measure() {
    if (this.stage) { for (const el of this.stage.querySelectorAll('.cue')) this._fit(el); return; }
    if (this.page) this._size();
    const base = this.page ? this.page.offsetTop : 0;
    this.tops = this.els.map((el) => base + el.offsetTop);
    this.end = this.page ? base + this.page.offsetHeight : 0;
    this.h = this.box.clientHeight;
    this.max = this.box.scrollHeight - this.h;
  }

  // Estrofas: el tamaño con el que casi todos los versos caben en un renglón, sin que quede pequeña.
  _size() {
    const first = this.els.find((el) => !el.classList.contains('gap'));
    const W = this.page.clientWidth;
    if (!first || !W) return;
    pen ||= document.createElement('canvas').getContext('2d');
    const cs = getComputedStyle(first);
    pen.font = `${cs.fontWeight} 100px ${cs.fontFamily}`;
    const caps = cs.textTransform === 'uppercase';
    const wide = this.units.filter((u) => u.w).map((u) => { const s = u.w.join(' '); return pen.measureText(caps ? s.toUpperCase() : s).width / 100; }).sort((a, b) => a - b);
    this.box.style.setProperty('--fit', px(clamp((W - 4) / (wide[Math.floor((wide.length - 1) * 0.94)] || 1), 15.5, W > 640 ? 27 : 20)));
  }

  // Coloca la letra en el segundo now. Devuelve cuánto falta para el siguiente cambio.
  // force: todo otra vez, porque se ha saltado a otro punto. jump: sin animar. still: sin mover la lista.
  at(now, { playing = true, rate = 1, force = false, still = false, jump = false } = {}) {
    const U = this.units;
    if (!U) return Infinity;
    let lo = 0;
    let hi = U.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (U[mid].s <= now) lo = mid + 1; else hi = mid; }
    const i = lo - 1;
    if (i !== this.i || force) {
      const old = this.i;
      this.i = i;
      this._drop();
      if (this.stage) { this._cue(i, force); this._rise(i); } else { this._line(i, old, force, still, jump); this._fill(i); }
      this.run = null;
    }
    // Las animaciones se ponen en hora al cambiar de frase, al saltar y al pausar; entre medias corren solas.
    if (force || this.run !== `${playing}${rate}`) {
      this.run = `${playing}${rate}`;
      for (const [a, t0, end] of this.anims) { // las que ya han acabado se dejan quietas: al darles a play volverían a empezar
        const at = (now - t0) * 1000;
        a.pause();
        a.playbackRate = rate;
        a.currentTime = at;
        if (playing && at < end) a.play();
      }
    }
    return U[i + 1] ? U[i + 1].s - now : Infinity;
  }

  _anim(el, frames, t0, delay, duration, easing = 'linear') {
    const a = el.animate(frames, { delay, duration, easing, fill: 'both' });
    a.pause();
    this.anims.push([a, t0, delay + duration]);
  }

  _drop() {
    for (const [a] of this.anims || []) a.cancel();
    for (const el of this.fills || []) el.remove();
    this.anims = [];
    this.fills = [];
  }

  // Lo que dura la palabra n de una frase.
  _long(u, n) { return clamp((u.k[n + 1] ?? Math.max(u.e, u.k[n] + 0.12)) - u.k[n], 0.08, 0.35 + 0.14 * u.w[n].length); }

  // La línea que suena se llena: encima va una copia con el color de lo ya cantado, que asoma por una ventana. La ventana avanza
  // y la copia retrocede lo mismo, así que las letras no se mueven y no hay que repintar nada.
  _fill(i) {
    const u = this.units[i];
    const el = this.els[i]?.firstElementChild;
    if (!this.st.fill || !u?.w || !u.sure || !el || calm() || document.hidden) return;
    const box = el.getBoundingClientRect();
    const W = el.offsetWidth;
    if (!box.width) return;
    const z = W / box.width; // por si la línea está a otra escala
    const text = el.firstChild;
    const r = document.createRange();
    const rows = []; // renglones: [{ y, h, pts: [[segundo, por dónde va]] }]
    let at = 0;
    u.w.forEach((w, n) => {
      at = Math.max(at, text.data.indexOf(w, at));
      r.setStart(text, at);
      r.setEnd(text, Math.min(text.length, at + w.length));
      at += w.length;
      const parts = [...r.getClientRects()].filter((q) => q.width > 0.4);
      const all = parts.reduce((s, q) => s + q.width, 0);
      const d = this._long(u, n);
      let t = u.k[n] - HEAD;
      for (const q of parts) {
        const y = (q.top - box.top) * z;
        let row = rows[rows.length - 1];
        if (!row || Math.abs(row.y - y) > q.height * z * 0.5) rows.push(row = { y, h: q.height * z, pts: [] });
        const last = row.pts[row.pts.length - 1];
        row.pts.push([Math.max(t, last?.[0] ?? 0), (q.left - box.left) * z]);
        t += (d * q.width) / all;
        row.pts.push([Math.max(t, row.pts[row.pts.length - 1][0]), (q.right - box.left) * z]);
      }
    });
    const t0 = u.t - 1;
    for (const { y, h, pts } of rows) {
      const from = pts[0][0];
      pts.push([pts[pts.length - 1][0] + 0.05, W]); // al acabar, la ventana se queda abierta del todo
      const len = pts[pts.length - 1][0] - from;
      const win = document.createElement('span');
      win.className = 'fill';
      win.setAttribute('aria-hidden', 'true');
      win.style.cssText = `top:${px(y)};height:${px(h)}`;
      const copy = document.createElement('span');
      copy.textContent = text.data;
      copy.style.cssText = `top:${px(-y)};width:${px(W)}`;
      win.append(copy);
      el.append(win);
      this.fills.push(win);
      const go = (f) => pts.map(([t, x]) => ({ transform: `translate3d(${px(f(x))}, 0, 0)`, offset: clamp((t - from) / len) }));
      this._anim(win, go((x) => x - W), t0, (from - t0) * 1000, len * 1000);
      this._anim(copy, go((x) => W - x), t0, (from - t0) * 1000, len * 1000);
    }
  }

  // Elegante: cada palabra sube y aparece cuando se canta.
  _rise(i) {
    const u = this.units[i];
    if (!u?.w || !this.cue) return;
    const still = calm() || document.hidden;
    this.cue.classList.toggle('lit', still);
    if (still) return;
    const t0 = u.t - 1;
    [...this.cue.querySelectorAll('.w')].forEach((w, n) => {
      this._anim(w, [{ opacity: 0, transform: 'translateY(0.32em)' }, { opacity: 1, transform: 'none' }], t0, (u.k[n] - 0.14 - t0) * 1000, 500, 'cubic-bezier(0.2, 0.7, 0.2, 1)');
    });
  }

  // ─── Lista y estrofas ───
  _line(i, old, force, still, jump) {
    const { els } = this;
    const whole = !this.st.fill || !this.units[i]?.sure || calm() || document.hidden; // se enciende entera
    for (let j = Math.max(0, force ? 0 : Math.min(old, i)); j <= (force ? els.length - 1 : Math.max(old, i)); j++) {
      if (!els[j]) continue;
      const c = els[j].classList;
      c.toggle('on', j === i);
      c.toggle('past', j < i);
      c.toggle('lit', j === i && whole);
    }
    if (this.st.id === 'foco') for (let j = Math.max(0, force ? 0 : Math.min(old, i) - 1); j < Math.min(els.length, force ? els.length : Math.max(old, i) + 2); j++) els[j].classList.toggle('near', Math.abs(j - i) === 1);
    this._dots(els[i], this.units[i], this.units[i + 1]);
    if (!still) this.follow(jump);
  }

  _dots(el, u, next) {
    if (el?.classList.contains('gap')) el.style.setProperty('--len', `${clamp((next?.t ?? u.t + 4) - u.t, 1, 40).toFixed(1)}s`);
  }

  // A qué altura hay que dejar la letra. Por estrofas, la que suena se queda quieta y entera; si es muy larga, manda la línea.
  _goal(i) {
    const { tops, h } = this;
    if (i < 0) return 0;
    if (!this.page) return tops[i] - h * (this.st.at || 0.27);
    const a = this.verse[i];
    const b = this.verse.findIndex((v) => v > a);
    const tall = (b < 0 ? this.end : tops[b]) - tops[a];
    const top = tops[a] - h * 0.2;
    return tall < h * 0.62 ? top : Math.max(top, tops[i] - h * 0.42);
  }

  // Lleva la letra a su sitio. Las líneas grandes suben una detrás de otra, como una ola; las estrofas, todas a la vez.
  follow(jump = false) {
    if (!this.list) return;
    const { i, box, tops, els, h } = this;
    const to = clamp(this._goal(i), 0, Math.max(0, this.max));
    const from = box.scrollTop;
    const d = to - from;
    if (Math.abs(d) < 1) return;
    box.scrollTop = to;
    if (jump || calm() || document.hidden || this.quiet) return;
    if (Math.abs(d) > h) { fade(box, 0.15, 1, 260); return; }
    if (this.page) { spring(this.page, { y: [d + (isRunning(this.page) ? offsetNow(this.page).y : 0), 0] }, SPRING.verse); return; }
    const a = Math.min(from, to) - 60;
    const b = Math.max(from, to) + h + 20;
    for (let j = 0; j < els.length; j++) {
      if (tops[j] < a) continue;
      if (tops[j] > b) break;
      const el = els[j];
      const now = isRunning(el) ? offsetNow(el).y : 0;
      spring(el, { y: [d + now, 0] }, SPRING.lyric, { delay: d > 0 ? clamp(j - i + 1, 0, 8) * 18 : 0 });
    }
  }

  // ─── Una frase cada vez ───
  _cue(i, force) {
    const { stage } = this;
    const u = this.units[i];
    const old = this.cue;
    const el = this.cue = document.createElement('div');
    el.className = 'cue';
    if (u && !u.w) { el.classList.add('gap'); el.innerHTML = DOTS; this._dots(el, u, this.units[i + 1]); }
    if (u?.w) {
      Object.assign(el.dataset, { act: 'ly-seek', t: u.t }); // al tocarla se repite
      el.innerHTML = `<span class="tx">${u.w.map((w) => `<span class="w">${esc(w)}</span>`).join(' ')}</span>`;
    }
    stage.append(el);
    this._fit(el);
    const move = !force && !calm() && !document.hidden;
    if (move) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 130, easing: 'ease-out' });
    if (!old) return;
    if (move) { old.classList.add('out'); old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: 'ease-out', fill: 'forwards' }).onfinish = () => old.remove(); } else old.remove();
  }

  // Que quepa: si es muy larga, encoge.
  _fit(el) {
    const { stage } = this;
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (!el?.firstElementChild || el.classList.contains('gap') || !W || !H) return;
    el.style.fontSize = '';
    for (let n = 0; n < 6 && (el.scrollHeight > H * 0.96 || el.scrollWidth > W + 2); n++) el.style.fontSize = `${parseFloat(getComputedStyle(el).fontSize) * 0.86}px`;
  }
}

// Muestra de un estilo con su propio nombre, para elegirlo.
export function specimen(st) {
  const name = `<span>${esc(st.name)}</span>`;
  const bars = (n) => `<i style="width:${n}%"></i>`;
  const body = st.kind === 'page' ? `<span class="sheetlet"><b>${esc(st.name)}</b>${bars(58)}${bars(46)}</span><span class="sheetlet soft">${bars(50)}${bars(62)}${bars(44)}${bars(56)}</span>`
    : st.kind === 'stage' ? `<span class="cue">${name}</span>` : `<span class="ly on${st.fill ? '' : ' lit'}">${name}</span>`;
  return `<span class="subs mini ${st.kind === 'page' ? 'paged' : st.kind}" data-s="${st.id}" aria-hidden="true">${body}</span>`;
}
