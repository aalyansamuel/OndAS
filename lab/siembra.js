// Deja en este navegador una biblioteca como la del vídeo (versión 2.2): 60 canciones sin letra y dos con la IA antigua.
import { L } from './lista.js';
const wav = (s) => { const n = 8000 * s; const v = new DataView(new ArrayBuffer(44 + n)); const t = (a, x) => [...x].forEach((c, i) => v.setUint8(a + i, c.charCodeAt(0))); t(0, 'RIFF'); v.setUint32(4, 36 + n, true); t(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); t(36, 'data'); v.setUint32(40, n, true); for (let i = 0; i < n; i++) v.setUint8(44 + i, 128 + 40 * Math.sin(i / 6)); return new Blob([v], { type: 'audio/wav' }); };
export default async function () {
  await new Promise((r) => { const q = indexedDB.deleteDatabase('onda'); q.onsuccess = q.onerror = q.onblocked = r; });
  await new Promise((r) => { const s = document.createElement('script'); s.src = './app/db-schema.js'; s.onload = r; document.head.append(s); });
  const db = await self.ONDA_DB.open(); const tx = db.transaction(['tracks', 'files', 'lyrics', 'kv'], 'readwrite'); const S = (n) => tx.objectStore(n);
  const blob = wav(4); const list = L.slice(0, 60);
  list.forEach(([title, artist, dur], i) => { const id = `s${i}`; const ia = i === 1 || i === 15;
    S('tracks').put({ id, key: `s${i}.wav|${i}`, fileName: `s${i}.wav`, title, artist, album: '', albumArtist: '', genre: '', year: null, trackNo: null, duration: dur || 0, size: blob.size, type: 'audio/wav', artId: null, addedAt: Date.now() - i * 1000, playCount: 0, lastPlayedAt: ia ? Date.now() : 0, favorite: false, lyrics: ia ? 'found' : i % 9 === 4 ? 'notfound' : 'none' });
    S('files').put(blob, id);
    if (ia) S('lyrics').put({ lrc: '[00:01.00]Yeah texto inventado\n[00:04.00]Yeah texto inventado', plain: null, source: 'ai', model: 'tiny', offset: 0, updatedAt: 1 }, id); });
  S('kv').put({ autoLyrics: true, autoAI: false, aiModel: 'tiny', aiLang: 'auto', theme: 'auto', songSort: 'added' }, 'settings');
  await new Promise((r) => { tx.oncomplete = r; }); db.close(); say(`listo: ${list.length} canciones`); location.href = './app/index.html';
}
