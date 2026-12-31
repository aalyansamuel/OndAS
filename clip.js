// clip.js — El vídeo que se manda al compartir: la tarjeta (card.js) en movimiento con un trozo de la canción.
//
// Todo se hace en el móvil, sin subir nada: el navegador comprime la imagen (WebCodecs, H.264), aac.js el sonido, y aquí se juntan los dos en un MP4
// corriente, que se abre en cualquier sitio.

import { open, glue, leadOf } from './level.js';
import { encodeAAC } from './aac.js';

export const FPS = 30;
export const HZ = 44100;

// ───────────────────────── La onda de una canción ─────────────────────────

// chans: la canción entera, ya descifrada (basta con poca calidad). Devuelve la forma de la onda en n barras, de 0 a 1, y en qué segundo empieza
// el trozo de secs que suena con más fuerza: casi siempre, el estribillo.
export function readWave(chans, hz, n, secs = 20) {
  const cell = Math.round(hz / 10); // de décima en décima
  const count = Math.max(1, Math.floor(chans[0].length / cell));
  const e = new Float64Array(count);
  for (const x of chans) for (let c = 0; c < count; c++) { let s = 0; for (let i = c * cell, z = i + cell; i < z; i++) s += x[i] * x[i]; e[c] += s / cell / chans.length; }
  const rms = e.map(Math.sqrt);
  const bars = Array.from({ length: n }, (_, i) => {
    const [a, z] = [Math.floor((i * count) / n), Math.max(Math.floor((i * count) / n) + 1, Math.floor(((i + 1) * count) / n))];
    let [sum, top] = [0, 0];
    for (let c = a; c < z && c < count; c++) { sum += rms[c]; if (rms[c] > top) top = rms[c]; }
    return (sum / (z - a)) * 0.6 + top * 0.4;
  });
  // Las canciones de ahora suenan casi igual de fuerte todo el rato: se estira la diferencia para que la onda tenga forma.
  const sorted = [...bars].sort((a, b) => a - b);
  const [low, high] = [sorted[Math.floor(n * 0.08)], sorted[n - 1] || 1];
  const base = Math.min(low, high * 0.72);
  const wave = bars.map((v) => Math.max(0.05, Math.min(1, ((v - base * 0.82) / (high - base * 0.82 || 1)))) ** 1.15);
  // El trozo más fuerte, sin contar los primeros segundos ni el final.
  const long = Math.min(count, Math.round(secs * 10));
  let [best, at, sum] = [-1, 0, 0];
  for (let c = 0; c < count; c++) {
    sum += rms[c];
    if (c >= long) sum -= rms[c - long];
    if (c >= long - 1) { const from = c - long + 1; const v = sum * (from < 80 ? 0.94 : 1) * (from > count * 0.8 ? 0.95 : 1); if (v > best) { best = v; at = from; } }
  }
  return { wave, at: at / 10 };
}

// ───────────────────────── El sonido ─────────────────────────

// Lo que hace el otro hilo (bg-worker.js).
export const JOBS = {
  // Solo las tramas que hacen falta, en un archivo pequeño: descifrar la canción entera para sacar veinte segundos sería una pena.
  async piece({ blob, from, to }) {
    const b = new Uint8Array(await blob.arrayBuffer());
    const x = open(b);
    if (!x) return { piece: null };
    const count = x.at.length / 2;
    const per = x.hz / x.spf;
    const a = Math.max(0, Math.floor(from * per) - leadOf(x) - 1);
    const z = Math.min(count, Math.ceil(to * per) + 3);
    if (z - a < 8) return { piece: null };
    const piece = glue(b, x, Array.from({ length: z - a }, (_, i) => a + i));
    return { piece: { ...piece, skip: from - a / per }, give: [piece.data] };
  },
  sound({ chans, hz }) { const s = encodeAAC(chans, hz); return { sound: s, give: [s.data.buffer] }; },
};

// Corta de un sonido ya descifrado lo que va de from a from + secs, lo pone a su volumen y le da una entrada y una salida suaves.
// Devuelve sus canales y lo fuerte que suena en cada fotograma (beat, de 0 a 1), contando sobre todo los graves.
export function trimSound(buf, from, secs, { gain = 1, start = true } = {}) {
  const hz = buf.sampleRate;
  const [a, n] = [Math.max(0, Math.round(from * hz)), Math.round(secs * hz)];
  const chans = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, c) => { const out = new Float32Array(n); out.set(buf.getChannelData(c).subarray(a, a + n)); return out; });
  let peak = 0;
  for (const x of chans) for (let i = 0; i < n; i++) { const v = Math.abs(x[i]); if (v > peak) peak = v; }
  const k = Math.min(gain, 0.98 / (peak || 1));
  const up = Math.round((start ? 0.25 : 0.03) * hz);
  const down = Math.round(Math.min(1.4, secs * 0.12) * hz);
  for (const x of chans) {
    for (let i = 0; i < n; i++) x[i] *= k;
    for (let i = 0; i < up; i++) x[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / up);
    for (let i = 0; i < down; i++) x[n - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / down);
  }
  const frames = Math.ceil(secs * FPS);
  const beat = new Float32Array(frames);
  const x = chans[0];
  const soft = 1 - Math.exp((-2 * Math.PI * 160) / hz);
  let [low, top] = [0, 1e-6];
  for (let f = 0, i = 0; f < frames; f++) {
    let s = 0;
    const z = Math.min(n, Math.round(((f + 1) * hz) / FPS));
    const m = Math.max(1, z - i);
    for (; i < z; i++) { low += (x[i] - low) * soft; s += low * low + 0.08 * x[i] * x[i]; }
    beat[f] = Math.sqrt(s / m);
    if (beat[f] > top) top = beat[f];
  }
  let now = 0;
  for (let f = 0; f < frames; f++) { const v = (beat[f] / top) ** 1.4; now = v > now ? now + (v - now) * 0.7 : now * 0.82 + v * 0.18; beat[f] = now; }
  return { chans, hz, beat };
}

// Lo mismo en un WAV, para oírlo antes de mandarlo.
export function wavOf({ chans, hz }) {
  const n = chans[0].length;
  const c = chans.length;
  const out = new DataView(new ArrayBuffer(44 + n * c * 2));
  const put = (at, s) => { for (let i = 0; i < 4; i++) out.setUint8(at + i, s.charCodeAt(i)); };
  put(0, 'RIFF'); out.setUint32(4, 36 + n * c * 2, true); put(8, 'WAVE'); put(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, c, true); out.setUint32(24, hz, true); out.setUint32(28, hz * c * 2, true);
  out.setUint16(32, c * 2, true); out.setUint16(34, 16, true); put(36, 'data'); out.setUint32(40, n * c * 2, true);
  for (let i = 0, p = 44; i < n; i++) for (let k = 0; k < c; k++, p += 2) { const v = chans[k][i]; out.setInt16(p, v < 0 ? v * 32768 : v * 32767, true); }
  return new Blob([out], { type: 'audio/wav' });
}

// ───────────────────────── El MP4 ─────────────────────────

const n2 = (...v) => v.flatMap((n) => [(n >>> 8) & 255, n & 255]);
const n4 = (...v) => v.flatMap((n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const str = (s) => [...s].map((c) => c.charCodeAt(0));
const box = (name, ...parts) => {
  let size = 8;
  for (const p of parts) size += p.length;
  const out = new Uint8Array(size);
  out.set(n4(size));
  out.set(str(name), 4);
  let at = 8;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const GRID = n4(65536, 0, 0, 0, 65536, 0, 0, 0, 0x40000000);

// video: { w, h, desc: la ficha que da el navegador, list: [{ data, key, at: su microsegundo }] en el orden en que se descifran, color }
// audio: lo que devuelve encodeAAC. El índice va delante: así empieza a verse antes de haber llegado entero.
export function mp4({ w, h, desc, list, color = null }, audio) {
  const TV = FPS * 1000;
  const long = list.length * 1000;
  // Si algún fotograma se descifra antes de cuando toca verlo, se dice cuánto hay que esperar.
  const wait = list.map((c, i) => Math.round((c.at * TV) / 1e6) - i * 1000);
  const shift = -Math.min(0, ...wait);
  const late = wait.some((v) => v + shift);
  const as = audio ? audio.sizes.length : 0;
  // Los datos van a trozos de medio segundo, uno de imagen y otro de sonido.
  const V = { places: [], counts: [], sizes: list.map((c) => c.data.length) };
  const A = { places: [], counts: [], sizes: audio ? [...audio.sizes] : [] };
  const body = [];
  let [at, i, j, ap] = [0, 0, 0, 0];
  for (let t = 0.5; i < list.length || j < as; t += 0.5) {
    const v0 = i;
    if (i < list.length) V.places.push(at);
    for (; i < list.length && (i / FPS < t || j >= as); i++) { body.push(list[i].data); at += V.sizes[i]; }
    if (i > v0) V.counts.push(i - v0); else V.places.length = V.counts.length;
    const a0 = j;
    let size = 0;
    for (; j < as && ((j * 1024) / audio.hz < t || i >= list.length); j++) size += A.sizes[j];
    if (j > a0) { A.places.push(at); A.counts.push(j - a0); body.push(audio.data.subarray(ap, ap + size)); ap += size; at += size; }
  }
  const secs = Math.max(long / TV, audio ? (as * 1024) / audio.hz : 0);
  const table = (T, from) => {
    const runs = [];
    T.counts.forEach((c, k) => { if (!k || c !== T.counts[k - 1]) runs.push(k + 1, c, 1); });
    return [box('stsc', n4(0, runs.length / 3, ...runs)), box('stsz', n4(0, 0, T.sizes.length), Uint8Array.from(n4(...T.sizes))), box('stco', n4(0, T.places.length, ...T.places.map((p) => p + from)))];
  };
  const trak = (id, kind, scale, dur, size, head, entry, times, T, from, edit) => box('trak',
    box('tkhd', n4(7, 0, 0, id, 0, Math.round(secs * 1000), 0, 0, 0, kind === 'soun' ? 0x01000000 : 0), GRID, n4(size[0] * 65536, size[1] * 65536)),
    edit ? box('edts', box('elst', n4(0, 1, Math.round((dur / scale) * 1000), edit, 65536))) : [],
    box('mdia',
      box('mdhd', n4(0, 0, 0, scale, dur, 0x55c40000)),
      box('hdlr', n4(0, 0), str(kind), n4(0, 0, 0), str('Onda'), [0]),
      box('minf', head, box('dinf', box('dref', n4(0, 1), box('url ', n4(1)))),
        box('stbl', box('stsd', n4(0, 1), entry), ...times, ...table(T, from)))));
  const keys = list.flatMap((c, k) => (c.key ? [k + 1] : []));
  const c9 = color?.primaries && color.primaries !== 'bt709' ? [6, 6, 6] : [1, 1, 1];
  const picture = box('avc1', n4(0, 1, 0, 0, 0, 0), n2(w, h), n4(0x480000, 0x480000, 0, 0x00010000), new Uint8Array(30), n4(0x0018ffff), box('avcC', desc), box('colr', str('nclx'), n2(...c9), [color?.fullRange ? 128 : 0]));
  const sound = audio && box('mp4a', n4(0, 1, 0, 0), n2(audio.chans, 16, 0, 0), n4(audio.hz * 65536),
    box('esds', n4(0), [3, 25, 0, 2, 0, 4, 17, 0x40, 0x15, 0, 24, 0], n4(256000, 256000), [5, 2, (2 << 3) | (audio.rate >> 1), ((audio.rate & 1) << 7) | (audio.chans << 3), 6, 1, 2]));
  const head = (from) => [
    box('ftyp', str('isom'), n4(512), str('isomiso2avc1mp41')),
    box('moov',
      box('mvhd', n4(0, 0, 0, 1000, Math.round(secs * 1000), 65536, 0x01000000, 0, 0), GRID, n4(0, 0, 0, 0, 0, 0, 3)),
      trak(1, 'vide', TV, long, [w, h], box('vmhd', n4(1, 0, 0)), picture, [box('stts', n4(0, 1, list.length, 1000)), box('stss', n4(0, keys.length, ...keys)), ...(late ? [box('ctts', n4(0, list.length), Uint8Array.from(wait.flatMap((v) => n4(1, v + shift))))] : [])], V, from, late ? shift : 0),
      audio ? trak(2, 'soun', audio.hz, as * 1024, [0, 0], box('smhd', n4(0, 0)), sound, [box('stts', n4(0, 1, as, 1024))], A, from, 0) : []),
    Uint8Array.from([...n4(at + 8), ...str('mdat')]),
  ];
  const from = head(0).reduce((s, p) => s + p.length, 0);
  return new Blob([...head(from), ...body], { type: 'video/mp4' });
}

// ───────────────────────── La imagen ─────────────────────────

// Lo que sabe hacer este móvil, o null si no puede: sin esto, solo se mandan imágenes.
const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.42e01f'];
const known = new Map();
export async function filmConfig(w, h) {
  const key = `${w}x${h}`;
  if (known.has(key)) return known.get(key);
  let found = null;
  if (typeof VideoEncoder === 'function' && typeof VideoFrame === 'function') {
    for (const codec of CODECS) {
      const config = { codec, width: w, height: h, framerate: FPS, bitrate: Math.round(w * h * 2.6), latencyMode: 'quality', avc: { format: 'avc' } };
      try { if ((await VideoEncoder.isConfigSupported(config)).supported) { found = config; break; } } catch { /* la siguiente */ }
    }
  }
  known.set(key, found);
  return found;
}

const breathe = (() => { // cede el turno sin las cuatro milésimas de espera que pone setTimeout
  const { port1, port2 } = new MessageChannel();
  const queue = [];
  port1.onmessage = () => queue.shift()?.();
  return () => new Promise((r) => { queue.push(r); port2.postMessage(0); });
})();
const nap = (ms) => new Promise((r) => { setTimeout(r, ms); });

// Graba secs segundos de paint(ctx, t). signal: para pararlo a medias. onStep: por dónde va, de 0 a 1.
export async function film({ canvas, paint, secs, signal, onStep }) {
  const { width: w, height: h } = canvas;
  const config = await filmConfig(w, h);
  if (!config) throw new Error('sin códec');
  const ctx = canvas.getContext('2d', { alpha: false });
  const list = [];
  let [desc, color, bad] = [null, null, null];
  const enc = new VideoEncoder({
    output(chunk, meta) {
      const d = meta?.decoderConfig;
      if (d?.description && !desc) { desc = new Uint8Array(ArrayBuffer.isView(d.description) ? d.description.buffer.slice(d.description.byteOffset, d.description.byteOffset + d.description.byteLength) : d.description.slice(0)); color = d.colorSpace || null; }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      list.push({ data, key: chunk.type === 'key', at: chunk.timestamp });
    },
    error(e) { bad = e; },
  });
  const n = Math.round(secs * FPS);
  try {
    enc.configure(config);
    for (let i = 0; i < n; i++) {
      if (signal?.aborted) throw new DOMException('Parado', 'AbortError');
      if (bad) throw bad;
      paint(ctx, i / FPS);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      enc.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      onStep?.((i + 1) / n);
      await breathe();
      for (let tries = 0; enc.encodeQueueSize > 6 && tries < 2500 && !bad; tries++) await nap(2);
    }
    await enc.flush();
    if (bad) throw bad;
  } finally { if (enc.state !== 'closed') enc.close(); }
  if (!desc || list.length < n * 0.9) throw new Error('vídeo a medias');
  return { w, h, desc, list, color };
}
