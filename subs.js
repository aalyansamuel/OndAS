// subs.js — Los estilos de la letra. Cada uno se dibuja como lista que se desliza (list) o como frases sueltas en el centro
// (stage). Las palabras se animan con la hora de la canción: nada se calcula en cada fotograma.
import { SPRING, calm, clamp, spring, fade, isRunning, offsetNow } from './motion.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ESC[c]);

// fx: cómo se enciende cada palabra. cut: palabras por frase. grow: las líneas aparecen al cantarse. at: a qué altura va la
// línea que suena. tint: a qué afecta el color elegido (on: la letra; hl: el segundo color). caps: en mayúsculas de entrada.
export const STYLES = [
  { id: 'karaoke', name: 'Karaoke', kind: 'list', fx: 'sweep', tint: 'on' },
  { id: 'clasica', name: 'Clásica', kind: 'list', tint: 'on' },
  { id: 'foco', name: 'Foco', kind: 'list', fx: 'sweep', tint: 'on', at: 0.36 },
  { id: 'viral', name: 'Viral', kind: 'stage', fx: 'now', cut: 4, chars: 20, tint: 'hl', caps: true },
  { id: 'impacto', name: 'Impacto', kind: 'stage', cut: 1, chars: 9, tint: 'hl', caps: true, fit: 'word', enter: 'hit' },
  { id: 'cartel', name: 'Cartel', kind: 'stage', fx: 'stamp', cut: 7, chars: 34, tint: 'on', caps: true, fit: 'rows' },
  { id: 'cine', name: 'Cine', kind: 'stage', tint: 'on', cover: true, enter: 'cut' },
  { id: 'neon', name: 'Neón', kind: 'stage', fx: 'neon', layer: true, cut: 8, chars: 40, tint: 'hl', enter: 'cut' },
  { id: 'rebote', name: 'Rebote', kind: 'stage', fx: 'drop', cut: 7, chars: 34, tint: 'on', enter: 'cut' },
  { id: 'burbujas', name: 'Burbujas', kind: 'list', grow: true, at: 0.62, tint: 'hl' },
  { id: 'maquina', name: 'Máquina', kind: 'list', fx: 'type', grow: true, at: 0.6, tint: 'hl' },
  { id: 'mano', name: 'A mano', kind: 'stage', fx: 'write', cut: 8, chars: 40, tint: 'on', enter: 'cut' },
  { id: 'subrayador', name: 'Subrayador', kind: 'list', fx: 'mark', tint: 'hl' },
  { id: 'bar', name: 'De bar', kind: 'stage', fx: 'sweep', layer: true, duo: true, tint: 'hl', enter: 'cut' },
  { id: 'arcade', name: 'Arcade', kind: 'stage', fx: 'type', cut: 12, chars: 62, tint: 'on', cover: true, enter: 'cut' },
  { id: 'elegante', name: 'Elegante', kind: 'stage', fx: 'rise', cut: 9, chars: 46, tint: 'on', enter: 'cut' },
  { id: 'luminoso', name: 'Luminoso', kind: 'stage', strip: true, tint: 'on', caps: true },
  { id: 'setentas', name: 'Setentas', kind: 'stage', fx: 'rise', cut: 6, chars: 28, tint: 'hl' },
];
export const RANDOM = 'sorpresa'; // uno distinto en cada canción
export const styleOf = (id) => STYLES.find((s) => s.id === id) || STYLES[0];
export const SIZES = [['s', 0.8, 'Pequeña'], ['m', 1, 'Normal'], ['l', 1.22, 'Grande'], ['xl', 1.5, 'Enorme']];
export const FONTS = [
  ['', 'Del estilo', ''], ['sf', 'Normal', 'var(--font)'], ['round', 'Redonda', 'ui-rounded, "SF Pro Rounded", "Onda Fredoka", sans-serif'], ['serif', 'Libro', 'ui-serif, "New York", Georgia, serif'],
  ['anton', 'Cartel', '"Onda Anton", Impact, sans-serif'], ['caveat', 'A mano', '"Onda Caveat", cursive'], ['serif2', 'Elegante', '"Onda Instrument", ui-serif, serif'],
  ['elite', 'Máquina', '"Onda Elite", ui-monospace, monospace'], ['neon', 'Neón', '"Onda Neon", ui-rounded, sans-serif'], ['pixel', 'Píxel', '"Onda Pixel", ui-monospace, monospace'], ['disco', 'Setentas', '"Onda Disco", ui-serif, serif'],
];
export const COLORS = [['', 'Del estilo'], ['cover', 'De la portada'], ['#ffffff', 'Blanco'], ['#ffe14d', 'Amarillo'], ['#ffa94d', 'Naranja'], ['#ff7a70', 'Coral'], ['#ff86cf', 'Rosa'], ['#bda4ff', 'Violeta'], ['#7cbcff', 'Azul'], ['#54e6d4', 'Turquesa'], ['#86ec8d', 'Verde']];
export const PLAIN = { style: STYLES[0].id, size: 'm', font: '', color: '', align: '', caps: null, back: '', shift: 0 };

// Aplica a una caja el estilo elegido y los ajustes. cover: color de la portada.
export function dress(box, o, cover = '') {
  const st = styleOf(o.style);
  box.dataset.s = st.id;
  const put = (k, v) => { if (v) box.style.setProperty(k, v); else box.style.removeProperty(k); };
  const color = o.color === 'cover' ? cover || '#ffffff' : o.color;
  put('--k', (SIZES.find((s) => s[0] === o.size) || SIZES[1])[1] === 1 ? '' : String((SIZES.find((s) => s[0] === o.size) || SIZES[1])[1]));
  put('--on', st.tint === 'on' ? color : '');
  put('--hl', st.tint === 'hl' ? color : '');
  put('--ff', (FONTS.find((f) => f[0] === o.font) || FONTS[0])[2]);
  put('--al', o.align);
  put('--caps', o.caps === true ? 'uppercase' : o.caps === false ? 'none' : '');
  box.classList.toggle('tinted', !!color);
  return st;
}

// Que las letras especiales estén listas antes de medir. Sin conexión se usan las del sistema.
const FACES = { impacto: 'Onda Anton', cartel: 'Onda Anton', neon: 'Onda Neon', rebote: 'Onda Fredoka', maquina: 'Onda Elite', mano: 'Onda Caveat', arcade: 'Onda Pixel', elegante: 'Onda Instrument', luminoso: 'Onda Doto', setentas: 'Onda Disco' };
export function faceReady(o) {
  const face = o.font ? (FONTS.find((f) => f[0] === o.font)?.[2].match(/"(Onda [^"]+)"/) || [])[1] : FACES[styleOf(o.style).id];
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
  lines.forEach((l, line) => {
    if (!l.text) { out.push({ t: l.t, e: l.e, line, w: null }); return; }
    const w = l.text.split(/\s+/);
    const put = (a, b) => out.push({ t: l.k[a], e: b < w.length ? Math.min(l.k[b], l.k[b - 1] + 1.6) : l.e, line, w: w.slice(a, b), k: l.k.slice(a, b), sure: l.sure });
    const size = (a, b) => w.slice(a, b).join(' ').length;
    if (max === 1) { // de una en una; las muy cortas y rápidas van con la siguiente
      for (let a = 0; a < w.length;) {
        let b = a + 1;
        while (b < w.length && size(a, b) <= 3 && l.k[b] - l.k[a] < 0.4 && size(a, b + 1) <= chars) b++;
        put(a, b);
        a = b;
      }
      return;
    }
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

// ───────────────────────── Efectos ─────────────────────────
// Cada uno devuelve [fotogramas, inicio, duración, curva] para la palabra que empieza en t y dura d.
const NIL = 'none';
const FX = {
  sweep: (t, d) => [[{ backgroundPosition: '100% 0' }, { backgroundPosition: '0% 0' }], t, d, 'linear'],
  mark: (t, d) => [[{ backgroundSize: '0% 100%', color: 'var(--on)' }, { color: '#14110a', offset: 0.55 }, { backgroundSize: '100% 100%', color: '#14110a' }], t - 0.03, Math.min(d, 0.2), 'linear'],
  stamp: (t) => [[{ opacity: 0.16, transform: 'scale(1)' }, { opacity: 1, transform: 'scale(1.045)', offset: 0.45 }, { opacity: 1, transform: NIL }], t - 0.04, 0.24, 'ease-out'],
  neon: (t) => [[{ opacity: 0 }, { opacity: 1, offset: 0.18 }, { opacity: 0.25, offset: 0.4 }, { opacity: 1, offset: 0.62 }, { opacity: 0.7, offset: 0.78 }, { opacity: 1 }], t - 0.05, 0.3, 'linear'],
  drop: (t, d, n) => [[{ opacity: 0, transform: `translateY(-1.1em) rotate(${n % 2 ? 9 : -9}deg)` }, { opacity: 1, transform: `translateY(0.1em) rotate(${n % 2 ? -2 : 2}deg)`, offset: 0.42 }, { opacity: 1, transform: `translateY(-0.16em) rotate(${n % 2 ? 1 : -1}deg)`, offset: 0.68 }, { opacity: 1, transform: NIL }], t - 0.12, 0.5, 'ease-in-out'],
  rise: (t) => [[{ opacity: 0, transform: 'translateY(0.32em)' }, { opacity: 1, transform: NIL }], t - 0.14, 0.5, 'cubic-bezier(0.2, 0.7, 0.2, 1)'],
  type: (t, d, n, w, el) => [letters(el).map((x, k, all) => ({ clipPath: `inset(-0.3em ${x} -0.3em ${k ? '-0.1em' : '0'})`, offset: k / (all.length - 1), easing: 'step-end' })), t, Math.min(d, 0.06 * w.length + 0.05), 'linear'],
  write: (t, d, n, w) => [[{ clipPath: 'inset(-0.4em 100% -0.4em 0)' }, { clipPath: 'inset(-0.4em -0.2em -0.4em -0.15em)' }], t - 0.03, Math.min(d, 0.08 * w.length + 0.1), 'linear'],
  now: (t, d) => { const a = Math.min(0.4, 0.07 / d); return [[{ color: 'var(--on)', transform: NIL }, { color: 'var(--hl)', transform: 'scale(1.09)', offset: a }, { color: 'var(--hl)', transform: 'scale(1.05)', offset: 1 - a }, { color: 'var(--on)', transform: NIL }], t - 0.03, d + 0.05, 'linear']; },
};
// Hasta dónde llega cada letra de una palabra, para teclearla sin partir ninguna.
function letters(el) {
  const text = el.firstChild;
  const box = el.getBoundingClientRect();
  const k = el.offsetWidth / (box.width || 1); // por si la línea está a otra escala
  const r = document.createRange();
  const out = ['100%'];
  for (let i = 1; i < text.length; i++) { r.setStart(text, 0); r.setEnd(text, i); out.push(`${Math.max(0, (box.right - r.getBoundingClientRect().right) * k).toFixed(1)}px`); }
  return [...out, '-0.1em'];
}
const ENTER = {
  pop: [[{ opacity: 0, transform: 'scale(0.86)' }, { opacity: 1, transform: 'scale(1.03)', offset: 0.6 }, { opacity: 1, transform: NIL }], 200],
  hit: [[{ opacity: 0.2, transform: 'scale(1.34)' }, { opacity: 1, transform: 'scale(0.98)', offset: 0.65 }, { opacity: 1, transform: NIL }], 170],
  cut: [[{ opacity: 0 }, { opacity: 1 }], 130],
};

// ───────────────────────── La letra en pantalla ─────────────────────────

const LEAD = 0.42;       // la lista empieza a moverse antes de que se cante la línea, y así ya está en su sitio cuando toca
const LEAD_STAGE = 0.14;
const wordHTML = (w, st) => (st.layer ? `<span class="w${w.length > 16 ? ' lg' : ''}"><b>${esc(w)}</b><i aria-hidden="true">${esc(w)}</i></span>` : `<span class="w">${esc(w)}</span>`);
const wordsHTML = (list, st) => list.map((w) => wordHTML(w, st)).join(' ');
const DOTS = '<i></i><i></i><i></i>';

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
    this.box.classList.remove('stage', 'grow');
  }

  get list() { return !!this.units && !this.stage; }

  // lines: [{ t, e, text, k: [segundo de cada palabra], sure }]; las que no llevan texto son ratos sin voz.
  // cover: dirección de la portada. tint: su color. name: quién canta.
  show(lines, o, { head = '', foot = '', cover = '', tint = '', name = '' } = {}) {
    this.clear();
    const st = this.st = dress(this.box, o, tint);
    this.lines = lines;
    this.box.classList.toggle('grow', !!st.grow);
    const stage = st.kind === 'stage';
    this.units = stage ? (st.cut ? cutLines(lines, st.cut, st.chars) : lines.map((l, line) => ({ t: l.t, e: l.e, line, w: l.text ? l.text.split(/\s+/) : null, k: l.k, sure: l.sure })))
      : lines.map((l, line) => ({ t: l.t, e: l.e, line, w: l.text ? l.text.split(/\s+/) : null, k: l.k, sure: l.sure }));
    // Cuándo entra cada una: un poco antes, sin pisar el final de la anterior.
    const lead = stage ? LEAD_STAGE : st.grow ? 0.12 : LEAD;
    this.units.forEach((u, i) => { const p = this.units[i - 1]; u.s = Math.min(u.t - Math.min(lead, 0.1), Math.max(u.t - lead, p?.w && p.sure ? p.e : 0)); if (p && u.s <= p.s) u.s = p.s + 0.01; });
    if (stage) {
      this.box.classList.add('stage');
      this.box.innerHTML = `${head}<div class="stg">${st.cover ? `<div class="pic"${cover ? ` style="background-image:url('${cover}')"` : ''}></div>` : ''}${st.id === 'arcade' ? `<div class="who">${esc(name)}</div>` : ''}</div>`;
      this.stage = this.box.lastElementChild;
      if (st.id === 'arcade' && cover) pixels(cover).then((url) => { if (url && this.st === st && this.stage) this.stage.firstElementChild.style.backgroundImage = `url('${url}')`; });
      if (st.strip) this.stage.insertAdjacentHTML('beforeend', '<div class="strip"></div>');
      return;
    }
    // En las burbujas se turnan dos voces: cambia en cada pausa y, si no las hay, cada cuatro líneas.
    let side = 1;
    let run = 9;
    const who = this.units.map((u) => { if (!u.w) { run = 9; return -1; } if (run > 3) { side ^= 1; run = 0; } run++; return side; });
    this.box.innerHTML = head + this.units.map((u, i) => {
      const l = lines[i];
      if (!u.w) return `<span class="ly gap" data-t="${l.t}" aria-hidden="true">${DOTS}</span>`;
      return `<button class="ly${st.id === 'burbujas' ? ` b${who[i]}${who[i + 1] !== who[i] ? ' tail' : ''}` : ''}" data-act="ly-seek" data-t="${l.t}"><span>${st.fx ? wordsHTML(u.w, st) : esc(l.text)}</span></button>`;
    }).join('') + foot;
    this.els = [...this.box.querySelectorAll('.ly')];
    this.measure();
  }

  // La posición de cada línea se mide una vez; después solo se hacen cuentas.
  measure() {
    if (this.stage) { for (const el of this.stage.querySelectorAll('.cue')) this._fit(el); return; }
    this.tops = this.els.map((el) => el.offsetTop);
    this.h = this.box.clientHeight;
    this.max = this.box.scrollHeight - this.h;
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
      if (this.stage) this._cue(i, force); else this._line(i, old, force, still, jump);
      this._words(i);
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

  _drop() { for (const [a] of this.anims || []) a.cancel(); this.anims = []; }

  // Prepara la animación de cada palabra de la frase i.
  _words(i) {
    const u = this.units[i];
    const { st } = this;
    const el = this.stage ? this.cue : this.els[i];
    if (!u?.w || !el || !st.fx) return;
    if (this.stage) el.classList.toggle('lit', calm() || document.hidden);
    if (calm() || document.hidden || (this.list && !u.sure && !st.grow)) return; // sin las horas de cada palabra, la línea se enciende entera
    const t0 = u.t - 1;
    [...el.querySelectorAll('.w')].slice(0, u.w.length).forEach((w, n) => {
      const next = u.k[n + 1] ?? Math.max(u.e, u.k[n] + 0.12);
      const d = clamp(next - u.k[n], 0.08, 0.35 + 0.14 * u.w[n].length);
      const [frames, t, dur, easing] = FX[st.fx](u.k[n], st.fx === 'now' ? clamp(next - u.k[n], 0.12, 1.4) : d, n, u.w[n], w);
      this._anim(st.layer ? w.lastElementChild : w, frames, t0, (t - t0) * 1000, Math.max(40, dur * 1000), easing);
    });
  }

  // ─── Lista ───
  _line(i, old, force, still, jump) {
    const { els } = this;
    const whole = !this.units[i]?.sure || calm();
    for (let j = Math.max(0, force ? 0 : Math.min(old, i)); j <= (force ? els.length - 1 : Math.max(old, i)); j++) {
      if (!els[j]) continue;
      const c = els[j].classList;
      c.toggle('on', j === i);
      c.toggle('past', j < i);
      c.toggle('near', j === i - 1 || j === i + 1);
      c.toggle('lit', j === i && whole);
    }
    if (this.st.id === 'foco') for (const j of [i - 2, i - 1, i + 1, i + 2]) els[j]?.classList.toggle('near', Math.abs(j - i) === 1);
    this._dots(els[i], this.units[i], this.units[i + 1]);
    if (this.st.grow && els[i] && !force && !calm() && i === old + 1) els[i].firstElementChild.animate(ENTER.pop[0], { duration: 260, easing: 'ease-out' });
    if (!still) this.follow(jump);
  }

  _dots(el, u, next) {
    if (el?.classList.contains('gap')) el.style.setProperty('--len', `${clamp((next?.t ?? u.t + 4) - u.t, 1, 40).toFixed(1)}s`);
  }

  // Lleva la línea activa a su sitio. Las líneas suben una detrás de otra, como una ola.
  follow(jump = false) {
    if (!this.list) return;
    const { i, box, tops, els, h } = this;
    const to = i < 0 ? 0 : clamp(tops[i] - h * (this.st.at || 0.27), 0, Math.max(0, this.max));
    const from = box.scrollTop;
    const d = to - from;
    if (Math.abs(d) < 1) return;
    box.scrollTop = to;
    if (jump || calm() || document.hidden || this.quiet) return;
    if (Math.abs(d) > h) { fade(box, 0.15, 1, 260); return; }
    const a = Math.min(from, to) - 60;
    const b = Math.max(from, to) + h + 20;
    for (let j = 0; j < els.length; j++) {
      if (tops[j] < a) continue;
      if (tops[j] > b || (this.st.grow && j > i)) break;
      const el = els[j];
      const now = isRunning(el) ? offsetNow(el).y : 0;
      spring(el, { y: [d + now, 0] }, SPRING.lyric, { delay: d > 0 && !this.st.grow ? clamp(j - i + 1, 0, 8) * 18 : 0 });
    }
  }

  // ─── Frases sueltas ───
  _make(u, n) {
    const el = document.createElement('div');
    el.className = `cue c${(u?.line ?? 0) % 2} n${n % 4}`;
    if (!u) return el;
    if (!u.w) { el.classList.add('gap'); el.innerHTML = DOTS; return el; }
    Object.assign(el.dataset, { act: 'ly-seek', t: u.t }); // al tocarla se repite
    if (this.st.fit === 'rows') el.innerHTML = rows(u.w).map((r) => `<div class="r"><span>${wordsHTML(r, this.st)}</span></div>`).join('');
    else el.innerHTML = `<span class="tx">${wordsHTML(u.w, this.st)}</span>${this.st.id === 'arcade' ? '<b class="tri"></b>' : ''}`;
    return el;
  }

  _cue(i, force) {
    const { st, stage } = this;
    const u = this.units[i];
    if (st.strip) { this._strip(i); return; }
    if (st.duo) { this._duo(i); return; }
    const old = this.cue;
    const el = this.cue = this._make(u, i);
    stage.append(el);
    this._dots(el, u, this.units[i + 1]);
    this._fit(el);
    const move = !force && !calm() && !document.hidden;
    if (move) { const [f, ms] = ENTER[st.enter || 'pop']; el.animate(f, { duration: ms, easing: 'ease-out' }); }
    if (!old) return;
    if (move && st.fx && st.fx !== 'now') { old.classList.add('out'); old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: 'ease-out', fill: 'forwards' }).onfinish = () => old.remove(); } else old.remove();
  }

  // Dos renglones, como en los karaokes de los bares: mientras se canta uno, el otro ya enseña el siguiente.
  _duo(i) {
    const { stage } = this;
    const want = [i, i + 1].filter((n) => this.units[n]);
    if (i < 0) want.length = Math.min(1, want.length);
    for (const el of [...stage.children]) if (!want.includes(Number(el.dataset.n))) el.remove();
    for (const n of want) {
      let el = stage.querySelector(`[data-n="${n}"]`);
      if (!el) {
        el = this._make(this.units[n], n);
        el.dataset.n = n;
        el.classList.add(n % 2 ? 'low' : 'high');
        this._dots(el, this.units[n], this.units[n + 1]);
        stage.append(el);
        this._fit(el);
        if (!calm()) fade(el, 0, 1, 200);
      }
      el.classList.toggle('on', n === i);
    }
    this.cue = stage.querySelector(`[data-n="${i}"]`);
  }

  // Un rótulo luminoso: la letra pasa de derecha a izquierda y la palabra que suena va por el centro.
  _strip(i) {
    const strip = this.stage.lastElementChild;
    const near = [i - 1, i, i + 1].filter((n) => this.units[n]);
    strip.innerHTML = near.map((n) => { const u = this.units[n]; return `<span class="cue${n === i ? ' on' : ''}" data-n="${n}">${u.w ? wordsHTML(u.w, this.st) : '<span class="w">♪</span> <span class="w">♪</span> <span class="w">♪</span>'}</span>`; }).join('');
    this.cue = strip.querySelector('.cue.on');
    const mid = this.stage.clientWidth / 2;
    const x = (w) => mid - (w.offsetLeft + w.offsetWidth / 2);
    const u = this.units[i];
    const next = strip.querySelector(`[data-n="${i + 1}"] .w`);
    if (!u) { strip.style.transform = next ? `translateX(${x(next)}px)` : ''; return; }
    const pts = [...this.cue.querySelectorAll('.w')].map((w, n, all) => [u.w ? u.k[n] : u.t + ((u.e - u.t) * n) / all.length, x(w)]);
    if (next) pts.push([Math.max(this.units[i + 1].t, pts[pts.length - 1][0] + 0.1), x(next)]);
    strip.style.transform = `translateX(${pts[0][1]}px)`;
    if (document.hidden || pts.length < 2) return;
    const [t0] = pts[0];
    const len = pts[pts.length - 1][0] - t0;
    this._anim(strip, pts.map(([t, p]) => ({ transform: `translateX(${p.toFixed(1)}px)`, offset: clamp((t - t0) / len), easing: calm() ? 'step-end' : 'linear' })), t0 - 1, 1000, len * 1000);
  }

  // Que quepa: las filas del cartel y las palabras sueltas ocupan todo el ancho; lo demás encoge si es muy largo.
  _fit(el) {
    const { st, stage } = this;
    if (!el?.firstElementChild || st.strip || el.classList.contains('gap')) return;
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (!W || !H) return;
    el.style.fontSize = '';
    if (st.fit) {
      const list = st.fit === 'rows' ? [...el.querySelectorAll('.r')] : [el];
      const base = 40;
      for (const r of list) r.style.fontSize = `${base}px`;
      const wide = list.map((r) => r.firstElementChild.offsetWidth);
      const k = Number(this.box.style.getPropertyValue('--k')) || 1;
      let sizes = wide.map((w) => Math.min((base * W * 0.98) / (w || 1), W * (st.fit === 'rows' ? 0.42 : 0.4)));
      if (st.fit === 'word') sizes = sizes.map((s) => Math.min(s, W * 0.3 * k));
      const tall = sizes.reduce((n, s) => n + s * 1.02, 0);
      const z = Math.min(st.fit === 'rows' ? Math.min(1, 0.8 * k + 0.12) : 1, (H * 0.9) / tall);
      list.forEach((r, n) => { r.style.fontSize = `${(sizes[n] * z).toFixed(1)}px`; });
      return;
    }
    const pic = st.id === 'arcade' ? stage.firstElementChild.offsetHeight : 0;
    const room = pic ? H - pic - 46 : H * (st.duo ? 0.48 : 0.96); // en Arcade, el cuadro va debajo de la portada
    for (let n = 0; n < 6 && (el.scrollHeight > room || el.scrollWidth > W + 2); n++) el.style.fontSize = `${parseFloat(getComputedStyle(el).fontSize) * 0.86}px`;
  }
}

// Muestra de un estilo con su propio nombre, para elegirlo.
export function specimen(st) {
  const w = wordHTML(st.name.replace(' ', '\u00a0'), st);
  const body = st.kind === 'list' ? `<span class="ly on b1 tail"><span>${w}</span></span>`
    : st.strip ? `<span class="stg"><span class="strip"><span class="cue on">${w}</span></span></span>`
      : `<span class="stg">${st.cover ? '<span class="pic"></span>' : ''}<span class="cue on lit c0 n0"><span class="tx">${w}</span></span></span>`;
  return `<span class="subs mini ${st.kind}" data-s="${st.id}" aria-hidden="true">${body}</span>`;
}

// La portada en 24×24 puntos, para el retrato del estilo Arcade.
async function pixels(url) {
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 24;
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    c.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 24, 24);
    return c.toDataURL();
  } catch { return ''; }
}

// Reparte las palabras en filas parecidas de largo, para que al estirarlas a lo ancho quede como un cartel.
function rows(w) {
  const all = w.join(' ').length;
  const n = clamp(Math.round(Math.sqrt(all / 2.6)), 1, Math.min(5, w.length));
  const out = [[]];
  let len = 0;
  w.forEach((x, i) => {
    const row = out[out.length - 1];
    if (row.length && out.length < n && len + x.length / 2 > (all * out.length) / n && w.length - i >= 1) out.push([x]); else row.push(x);
    len += x.length + 1;
  });
  return out;
}
