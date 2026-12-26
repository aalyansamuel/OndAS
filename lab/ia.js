import { Transcriber, decodeForAI } from './lyrics.js';
const P = new URLSearchParams(location.search);
export default async function () {
  const f = P.get('f') || 'es'; const model = P.get('m') || 'small'; const lang = P.get('l') || 'auto';
  const blob = await (await fetch(`./${f}.mp3`)).blob();
  const tr = new Transcriber(); const w = tr._worker(); w.addEventListener('error', (e) => say('ERROR worker', e.message, e.filename || '', e.lineno || ''));
  const t0 = performance.now(); let phase = ''; const at = {}; let first = 0;
  w.addEventListener('message', (e) => { if (e.data.type === 'error') say('ERROR', e.data.message); });
  const r = await tr.transcribe(blob, { model, language: lang, onProgress: (p) => { if (p.phase !== phase) { phase = p.phase; at[phase] = Math.round((performance.now() - t0) / 1000); say(`fase ${phase} a los ${at[phase]} s`); } if (p.phase === 'transcribe') document.title = `${Math.round(p.progress)}%`; } });
  say(`idioma ${r.lang}, confianza ${r.sure.toFixed(2)}, ${r.lines.length} líneas, tardó ${((performance.now() - t0) / 1000 - at.transcribe).toFixed(0)} s en escuchar`);
  say(r.lines.map((l) => `${l.t.toFixed(1)} ${l.text}`).join(' / '));
  say(`aislada: ${self.crossOriginIsolated}, núcleos ${navigator.hardwareConcurrency}`);
}
