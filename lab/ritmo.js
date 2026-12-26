const U = 'https://lrclib.net/api/get?track_name=Gasolina&artist_name=';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function one(k) { const t = performance.now(); const r = await fetch(U + encodeURIComponent('Daddy Yankee' + (k % 3 ? '' : ' x' + k))); await r.text(); return { s: r.status, ms: Math.round(performance.now() - t), ra: r.headers.get('retry-after'), h: [...r.headers.keys()].join(',') }; }
export default async function () {
  await sleep(1000);
  const t0 = performance.now(); const at = () => ((performance.now() - t0) / 1000).toFixed(1);
  let first = null; let k = 0; const log = [];
  for (; k < 60; k++) { const r = await one(k); if (k === 0) say('cabeceras', r.h); if (r.s === 429) { first = r; break; } }
  say(`seguidas: ${k} bien antes del primer 429 a los ${at()} s; retry-after=${first?.ra}`);
  if (first) { for (let j = 0; j < 40; j++) { await sleep(1000); const r = await one(1); if (r.s !== 429) { say(`vuelve a los ${at()} s`); break; } } }
  for (const gap of [250, 500, 1000]) {
    await sleep(6000); let ok = 0; let bad = 0; let when = null; const n = gap < 500 ? 40 : gap < 1000 ? 30 : 20; const s0 = performance.now();
    for (let j = 0; j < n; j++) { const r = await one(j); if (r.s === 429) { bad++; when ??= j; } else ok++; await sleep(gap); }
    say(`cada ${gap} ms (+respuesta): ${ok} bien, ${bad} con 429${when != null ? `, el primero en la ${when}` : ''}; ${((performance.now() - s0) / n).toFixed(0)} ms por consulta`);
  }
}
