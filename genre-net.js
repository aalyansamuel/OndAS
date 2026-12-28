// genre-net.js — Qué estilos se oyen en un trozo de canción. La red es una de EfficientAT (Florian Schmid, MIT), entrenada con dos
// millones de vídeos para reconocer sonidos; aquí solo quedan los que hablan de música y ocupa menos de un mega.
import { FFT } from './align.js';

export const HZ = 32000;         // a cuántas muestras por segundo escucha
export const PIECE = 10 * HZ;    // de diez en diez segundos

const N = 1024;
const WIN = 800;
const HOP = 320;
const MELS = 128;
let kit = null;
function tools() {
  if (kit) return kit;
  const win = new Float32Array(N);
  for (let i = 0; i < WIN; i++) win[(N - WIN) / 2 + i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1));
  const mel = (f) => 1127 * Math.log(1 + f / 700);
  const step = mel(15000) / (MELS + 1);
  const bank = Array.from({ length: MELS }, (_, i) => { // cada franja: [primera frecuencia, pesos]
    const w = [];
    let from = -1;
    for (let k = 0; k < N / 2; k++) {
      const m = mel((HZ / N) * k);
      const v = Math.min((m - i * step) / step, ((i + 2) * step - m) / step);
      if (v > 0) { if (from < 0) from = k; w.push(v); }
    }
    return [Math.max(0, from), Float32Array.from(w)];
  });
  kit = { fft: new FFT(N), win, bank };
  return kit;
}

// El sonido como lo quiere la red: 128 franjas por fotograma (uno cada centésima de segundo).
export function picture(x) {
  const { fft, win, bank } = tools();
  const len = x.length - 1;
  const T = 1 + Math.floor(len / HOP);
  const out = new Float32Array(MELS * T);
  const at = (i) => { const j = i < 0 ? -i : i >= len ? 2 * len - 2 - i : i; return x[j + 1] - 0.97 * x[j]; }; // se repasan los agudos, y en los bordes hace espejo
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  const power = new Float32Array(N / 2 + 1);
  const two = new Float32Array(N / 2 + 1);
  const put = (p, t) => {
    for (let m = 0; m < MELS; m++) {
      const [from, w] = bank[m];
      let s = 0;
      for (let k = 0; k < w.length; k++) s += w[k] * p[from + k];
      out[m * T + t] = (Math.log(s + 1e-5) + 4.5) / 5;
    }
  };
  for (let t = 0; t < T; t += 2) { // dos fotogramas por transformada: uno en la parte real y otro en la imaginaria
    for (let i = 0; i < N; i++) {
      const w = win[i];
      re[i] = w ? w * at(t * HOP - N / 2 + i) : 0;
      im[i] = w && t + 1 < T ? w * at((t + 1) * HOP - N / 2 + i) : 0;
    }
    fft.run(re, im);
    for (let k = 0; k <= N / 2; k++) {
      const j = (N - k) % N;
      const a = 0.5 * (re[k] + re[j]); const b = 0.5 * (im[k] - im[j]);
      const c = 0.5 * (im[k] + im[j]); const d = 0.5 * (re[j] - re[k]);
      power[k] = a * a + b * b;
      two[k] = c * c + d * d;
    }
    put(power, t);
    if (t + 1 < T) put(two, t + 1);
  }
  return { data: out, dims: [1, 1, MELS, T] };
}

// De dónde se cogen los trozos: seis repartidos por la canción, sin el principio ni el final.
export function spots(len) {
  if (len <= PIECE * 1.6) return [Math.max(0, Math.floor((len - PIECE) / 2))];
  const n = Math.min(6, Math.max(2, Math.floor(len / (PIECE * 1.8))));
  return Array.from({ length: n }, (_, i) => Math.floor((len - PIECE) * (n === 1 ? 0.5 : 0.1 + (0.8 * i) / (n - 1))));
}

// Junta lo que ha dicho la red de cada trozo: la probabilidad media de cada estilo, en diezmilésimas (así ocupa muy poco guardada).
// Qué estilo es cada número está en sorter.js.
export function blend(list) {
  return Uint16Array.from(list[0], (_, i) => Math.round((list.reduce((s, l) => s + 1 / (1 + Math.exp(-l[i])), 0) / list.length) * 1e4));
}
