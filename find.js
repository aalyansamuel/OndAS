// find.js — Encontrar una canción aunque esté mal escrita.
//
// «vad buny», «chakira» o «dadi yanki» no coinciden con nada letra por letra, pero suenan igual, o casi, que «Bad Bunny», «Shakira» y «Daddy
// Yankee». Cada palabra se compara por cómo suena en español y con alguna letra de más, de menos o cambiada de sitio.

import { flat } from './names.js';

// Lo que se escribe distinto y suena igual, igual: b/v, c/s/z, c/k/q, ll/y/i, g/j, la h y las letras dobles. (G: la g de «gato»; C: ch o sh.)
export const sound = (w) => w
  .replace(/ll(?=[aeiou])/g, 'y').replace(/(.)\1+/g, '$1').replace(/ph/g, 'f').replace(/[cs]h/g, 'C')
  .replace(/gu(?=[ei])/g, 'G').replace(/g(?=[ei])/g, 'j').replace(/g/g, 'G').replace(/ae/g, 'e')
  .replace(/qu(?=[ei])/g, 'k').replace(/c(?=[ei])/g, 's').replace(/[cq]/g, 'k').replace(/z/g, 's').replace(/x/g, 'ks')
  .replace(/v/g, 'b').replace(/w/g, 'u').replace(/h/g, '').replace(/y/g, 'i').replace(/(.)\1+/g, '$1');

// Letras que hay que cambiar, quitar, poner o girar para ir de a a b; si pasa de max, da igual cuántas. open: b puede seguir (a está a medio
// escribir).
export function apart(a, b, max, open = false) {
  if (a.length - b.length > max || (!open && b.length - a.length > max)) return max + 1;
  let [prev2, prev, row] = [null, Array.from({ length: b.length + 1 }, (_, j) => j), null];
  for (let i = 1; i <= a.length; i++) {
    row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2] + 1);
      row.push(d);
      if (d < least) least = d;
    }
    if (least > max) return max + 1;
    [prev2, prev] = [prev, row];
  }
  return open ? Math.min(...prev) : prev[b.length];
}
const slack = (n) => (n < 4 ? 0 : n < 6 ? 1 : 2); // cuántas letras puede haber mal, según lo larga que sea la palabra

// list: [[id, [título, artista, disco…]], …]
export function finder(list) {
  const all = new Map(); // palabra → { say, s, ids }
  const add = (key, say, id) => {
    let w = all.get(key);
    if (!w) { w = { key, say, s: sound(key), ids: new Set() }; all.set(key, w); }
    w.ids.add(id);
  };
  for (const [id, fields] of list) {
    for (const f of fields) {
      const ws = flat(f).split(' ').filter(Boolean);
      ws.forEach((w, i) => {
        add(w, w, id);
        const two = ws[i + 1] && w + ws[i + 1]; // «jbalvin», «badbunny»
        if (two && two.length > 4 && two.length < 19) add(two, `${w} ${ws[i + 1]}`, id);
      });
    }
  }
  const words = [...all.values()];

  // Las palabras que se parecen a esta y en qué canciones salen: id → [lo que se aleja, cómo se escribe]
  function like(w, last) {
    const s = sound(w);
    if (s.length < 2 && w.length > 1) return new Map(); // «zzzz» no suena a nada
    const max = slack(Math.min(w.length, s.length + 1));
    const out = new Map();
    for (const v of words) {
      let d = v.key === w ? 0 : apart(s, v.s, max);
      if (d > max) { // a medio escribir: solo cuenta la última palabra, o si lo que hay coincide
        if (s.length < 3) continue;
        const far = apart(s, v.s, last ? Math.min(max, 1) : 0, true);
        if (far > (last ? Math.min(max, 1) : 0)) continue;
        d = far + (last ? 0.3 : 0.6);
      } else if (d === 0 && v.key !== w) d = 0.15;
      if (d >= 2 && s[0] !== v.s[0]) continue;
      for (const id of v.ids) { const old = out.get(id); if (!old || d < old[0]) out.set(id, [d, v.say]); }
    }
    return out;
  }

  // Las canciones más parecidas a lo escrito, de más a menos: { said: «bad bunny», hits: [[id, lo que se aleja], …] }. null si no hay ninguna.
  return (q) => {
    const ws = flat(q).split(' ').filter(Boolean);
    if (ws.join('').length < 3) return null;
    const each = ws.map((w, i) => like(w, i === ws.length - 1));
    const miss = ws.length > 2 ? 1 : 0; // con tres palabras o más, una puede no estar
    const found = new Map();
    for (const id of new Set(each.flatMap((m) => [...m.keys()]))) {
      let [cost, gone] = [0, 0];
      const says = [];
      for (const m of each) { const x = m.get(id); if (x) { cost += x[0]; if (!says.includes(x[1])) says.push(x[1]); } else gone++; }
      if (gone <= miss) found.set(id, [cost + gone * 1.6, says.join(' ')]);
    }
    if (ws.length > 1) for (const [id, [d, say]] of like(ws.join(''), true)) if (!found.has(id) || d < found.get(id)[0]) found.set(id, [d, say]); // «cold play»
    const hits = [...found].map(([id, [cost, say]]) => [id, cost, say]).sort((a, b) => a[1] - b[1]);
    if (!hits.length || hits[0][1] > 0.6 + ws.length * 0.9 + (ws.join('').length > 5 ? 1 : 0)) return null;
    const near = hits.filter((h) => h[1] <= hits[0][1] + 0.5);
    return { said: near[0][2], cost: near[0][1], hits: near };
  };
}
