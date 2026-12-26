// cloud.js — La IA que funciona por internet: Groq, con el modelo grande de Whisper. Solo se usa si el usuario pone su clave,
// que se queda en este dispositivo y solo se envía a Groq.
import { decodeForAI, segmentsToLines } from './lyrics.js';

const API = 'https://api.groq.com/openai/v1';
const MAX = 24 * 1024 * 1024; // la cuenta gratuita admite archivos de hasta 25 MB
const EXT = {
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/m4a': 'm4a', 'audio/x-m4a': 'm4a',
  'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/webm': 'webm',
};
const fail = (code, message, more) => Object.assign(new Error(message), { code }, more);

// ¿Vale la clave? Si no hay conexión, da error.
export async function checkKey(key) {
  let res;
  try { res = await fetch(`${API}/models`, { headers: { Authorization: `Bearer ${key}` } }); } catch { throw fail('net', 'Sin conexión con Groq'); }
  if (res.status === 401 || res.status === 403) return false;
  if (!res.ok) throw fail('net', `Groq respondió ${res.status}`);
  return true;
}

// Muestras de 16 kHz → archivo WAV.
function toWav(pcm) {
  const v = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const str = (at, s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  str(0, 'RIFF');
  v.setUint32(4, 36 + pcm.length * 2, true);
  str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
  return new Blob([v], { type: 'audio/wav' });
}

// «Please try again in 7m12.5s» → segundos
export function waitOf(message) {
  if (/try again in\s+[\d.]+ms/i.test(message)) return 1;
  const m = String(message || '').match(/try again in\s+(?:(\d+)h)?\s*(?:(\d+)m(?!s))?\s*(?:([\d.]+)s)?/i);
  return m ? Math.ceil(Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)) : 0;
}

// Con XMLHttpRequest se sabe cuánto falta por enviar.
const send = (form, key, signal, onProgress) => new Promise((resolve, reject) => {
  const x = new XMLHttpRequest();
  const stop = () => { x.abort(); reject(Object.assign(new Error('Cancelado'), { cancelled: true })); };
  x.open('POST', `${API}/audio/transcriptions`);
  x.setRequestHeader('Authorization', `Bearer ${key}`);
  x.responseType = 'json';
  x.timeout = 240000;
  x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.({ phase: 'upload', progress: (e.loaded / e.total) * 100 }); };
  x.upload.onload = () => onProgress?.({ phase: 'cloud' });
  x.onload = () => {
    signal?.removeEventListener('abort', stop);
    if (x.status === 200 && x.response) { resolve(x.response); return; }
    const message = x.response?.error?.message || `Groq respondió ${x.status}`;
    if (x.status === 401 || x.status === 403) reject(fail('key', message));
    else if (x.status === 429) reject(fail('limit', message, { after: waitOf(message) || 60 }));
    else reject(fail(x.status === 413 ? 'size' : x.status === 400 ? 'format' : 'net', message));
  };
  x.onerror = () => reject(fail('net', 'Sin conexión con Groq'));
  x.ontimeout = x.onerror;
  if (signal?.aborted) { stop(); return; }
  signal?.addEventListener('abort', stop);
  x.send(form);
});

// Devuelve lo mismo que la IA del dispositivo: { lines, segments, lang, sure }.
export async function transcribeCloud(blob, { key, language = 'auto', signal, onProgress }) {
  onProgress?.({ phase: 'decode' });
  let file = blob;
  let ext = EXT[String(blob.type).split(';')[0].toLowerCase()];
  const shrink = async () => { file = toWav(await decodeForAI(blob)); ext = 'wav'; };
  if (!ext || file.size > MAX) await shrink();
  if (file.size > MAX) throw fail('size', 'Canción demasiado larga');
  const go = () => {
    const form = new FormData();
    form.append('file', file, `cancion.${ext}`);
    form.append('model', 'whisper-large-v3');
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    if (language !== 'auto') form.append('language', language);
    return send(form, key, signal, onProgress);
  };
  let r;
  try { r = await go(); } catch (e) {
    if (e.code !== 'format' || ext === 'wav') throw e;
    await shrink(); // no entiende este archivo: se le manda el sonido sin comprimir
    r = await go();
  }
  // Fuera lo que se inventa cuando nadie canta.
  const segments = (r.segments || []).filter((s) => !(s.no_speech_prob > 0.6 && s.avg_logprob < -0.8) && !(s.avg_logprob < -1.4) && !(s.compression_ratio > 3.2));
  let sum = 0;
  let n = 0;
  for (const s of segments) { const k = String(s.text).length; sum += (s.avg_logprob || 0) * k; n += k; }
  return { lines: segmentsToLines(segments), segments, lang: String(r.language || '').toLowerCase(), sure: n ? sum / n : -9 };
}
