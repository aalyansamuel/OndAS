const E = encodeURIComponent;
async function T(n, u, f, o = {}) {
  const t = Date.now();
  try {
    const c = new AbortController(); setTimeout(() => c.abort(), 12000);
    const r = await fetch(u, { signal: c.signal, ...o }); const x = await r.text(); let j = null; try { j = JSON.parse(x); } catch {}
    say(`${n} [${r.status} ${Date.now() - t}ms ${x.length}b]`, j ? String(f ? f(j) : JSON.stringify(j)).slice(0, 420) : x.replace(/\s+/g, ' ').slice(0, 60));
  } catch (e) { say(`${n} NO: ${e.message}`); }
}
const L = (j) => { const l = Array.isArray(j) ? j : [j]; return l.length + ' :: ' + l.slice(0, 5).map((r) => [r.trackName, r.artistName, r.albumName, r.duration, r.syncedLyrics ? 'S' : r.plainLyrics ? 'P' : '-', r.message || ''].join('|')).join(' ;; '); };
export default async function () {
  const B = 'https://lrclib.net/api/';
  await T('get t+a+dur 245', B + 'get?track_name=The%20Anthem&artist_name=Pitbull&duration=245', L);
  await T('get t+a+dur 257', B + 'get?track_name=The%20Anthem&artist_name=Pitbull&duration=257', L);
  await T('get t+a sin dur', B + 'get?track_name=The%20Anthem&artist_name=Pitbull', L);
  await T('get minúsculas', B + 'get?track_name=the%20anthem&artist_name=pitbull', L);
  await T('search t+a+album', B + 'search?track_name=the%20anthem&artist_name=pitbull&album_name=the%20boatlift', L);
  await T('acentos: corazon partio', B + 'search?q=' + E('corazon partio alejandro sanz'), L);
  await T('acentos: Corazón Partío', B + 'search?q=' + E('Corazón Partío Alejandro Sanz'), L);
  await T('apóstrofo', B + 'search?q=' + E("dont stop believin journey"), L);
  await T('musicbrainz', 'https://musicbrainz.org/ws/2/recording?fmt=json&limit=5&query=' + E('the anthem pitbull lil jon 1sickgts'), (j) => j.count + ' :: ' + j.recordings.map((r) => [r.score, r.title, r['artist-credit']?.map((a) => a.name).join('+'), r.length].join('|')).join(' ;; '));
  await T('itunes', 'https://itunes.apple.com/search?entity=song&limit=3&term=' + E('the anthem pitbull lil jon'), (j) => j.results.map((r) => [r.trackName, r.artistName, r.trackTimeMillis].join('|')).join(' ;; '));
  await T('deezer', 'https://api.deezer.com/search?limit=3&q=' + E('the anthem pitbull'), (j) => j.data.length);
  await T('lyrics.ovh v1', 'https://api.lyrics.ovh/v1/Pitbull/' + E('The Anthem'), (j) => (j.lyrics || j.error || '').length + ' letras');
  await T('lyrics.ovh suggest', 'https://api.lyrics.ovh/suggest/' + E('the anthem pitbull lil jon'), (j) => j.data?.slice(0, 3).map((r) => [r.title, r.artist?.name, r.duration].join('|')).join(' ;; '));
  await T('kugou', 'https://lyrics.kugou.com/search?ver=1&man=yes&client=pc&duration=245000&keyword=' + E('Pitbull - The Anthem'), (j) => j.candidates?.length);
  await T('netease', 'https://music.163.com/api/search/get?type=1&limit=3&s=' + E('the anthem pitbull'), (j) => j.code);
  await T('groq', 'https://api.groq.com/openai/v1/models', (j) => j.error?.message, { headers: { Authorization: 'Bearer x' } });
  await T('hf small', 'https://huggingface.co/api/models/onnx-community/whisper-small/tree/main/onnx', (j) => j.map((f) => f.path.replace('onnx/', '') + ' ' + Math.round((f.lfs?.size || f.size) / 1e6)).join(', '));
}
