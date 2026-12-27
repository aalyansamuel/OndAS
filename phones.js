// phones.js — De la letra a los sonidos que entiende el alineador (símbolos de eSpeak). No busca una pronunciación perfecta:
// basta con que se parezca a lo que se canta.
export const PHONES = ['a', 'aɪ', 'aʊ', 'b', 'd', 'dʒ', 'e', 'ee', 'eɪ', 'eː', 'f', 'h', 'i', 'iː', 'j', 'k', 'l', 'm', 'n', 'o', 'oʊ', 'oː', 'p', 'r', 's', 'ss', 't', 'ts', 'tʃ', 'tː', 'u', 'uː', 'v', 'w', 'x', 'y', 'z', 'æ', 'ç', 'ð', 'ŋ', 'ɐ', 'ɑː', 'ɑːɹ', 'ɑ̃', 'ɔ', 'ɔː', 'ɔ̃', 'ə', 'ɚ', 'ɛ', 'ɛ̃', 'ɜ', 'ɜː', 'ɡ', 'ɣ', 'ɪ', 'ɲ', 'ɹ', 'ɾ', 'ʁ', 'ʃ', 'ʊ', 'ʊɹ', 'ʌ', 'ʒ', 'ʝ', 'β', 'θ', ' '];
export const ID = new Map(PHONES.map((p, i) => [p, i]));
const noMarks = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// ─── Español ───
export function es(word) {
  const w = word.replace(/á/g, 'a').replace(/é/g, 'e').replace(/í/g, 'I').replace(/ó/g, 'o').replace(/ú/g, 'U').replace(/ü/g, 'Ü').replace(/[àâä]/g, 'a').replace(/[èêë]/g, 'e');
  const out = [];
  const V = /[aeiouIUÜ]/;
  for (let i = 0; i < w.length; i++) {
    const c = w[i]; const n = w[i + 1] || ''; const n2 = w[i + 2] || ''; const p = w[i - 1] || '';
    const soft = !p || /[mn]/.test(p);
    const semi = n && /[aeo]/.test(n);
    if (c === 'a' || c === 'e' || c === 'o') {
      if ((n === 'i' || (n === 'y' && !V.test(n2))) && !(n2 === 'n' && c === 'a' && false)) { if (c === 'a') out.push('aɪ'); else if (c === 'e') out.push('eɪ'); else out.push('o', 'ɪ'); i++; continue; }
      if (n === 'u' && c === 'a') { out.push('aʊ'); i++; continue; }
      out.push(c);
    } else if (c === 'I') out.push('i');
    else if (c === 'U') out.push('u');
    else if (c === 'i') out.push(semi || n === 'u' || n === 'U' ? 'j' : 'i');
    else if (c === 'u') out.push(semi || n === 'i' || n === 'I' ? 'w' : 'u');
    else if (c === 'Ü') out.push('w');
    else if (c === 'y') out.push(n && V.test(n) ? 'ʝ' : 'i');
    else if (c === 'b' || c === 'v') out.push(soft ? 'b' : 'β');
    else if (c === 'd') out.push(soft || p === 'l' || !n ? 'd' : 'ð');
    else if (c === 'g') {
      if (n === 'u' && /[eiIé]/.test(n2)) { out.push(soft ? 'ɡ' : 'ɣ'); i++; } else if (/[eiI]/.test(n)) out.push('x'); else out.push(soft ? 'ɡ' : 'ɣ');
    } else if (c === 'c') {
      if (n === 'h') { out.push('tʃ'); i++; } else if (/[eiI]/.test(n)) out.push('s'); else out.push('k');
    } else if (c === 'q') { out.push('k'); if (n === 'u') i++; } else if (c === 'z' || c === 'ç') out.push('s');
    else if (c === 'h') { if (n === 'u' && /[aeio]/.test(n2)) { out.push('w'); i++; } else if (n === 'i' && n2 === 'e') { out.push('ʝ'); i++; } else if (p === 's') out[out.length - 1] = 'ʃ'; } else if (c === 'j') out.push('x');
    else if (c === 'ñ') out.push('ɲ');
    else if (c === 'l') { if (n === 'l') { out.push('ʝ'); i++; } else out.push('l'); } else if (c === 'r') { if (n === 'r') { out.push('r'); i++; } else out.push(!p || /[nls]/.test(p) ? 'r' : 'ɾ'); } else if (c === 'x') { if (!p) out.push('s'); else out.push('k', 's'); } else if (c === 'n') out.push(/[bvp]/.test(n) ? 'm' : /[gj]/.test(n) ? 'ŋ' : 'n');
    else if (c === 'k') out.push('k'); else if (c === 'w') out.push('w');
    else if ('fmpst'.includes(c)) { if (c === n) i++; out.push(c); }
  }
  return out;
}

// ─── Inglés ───
// Diccionario (en.txt, sacado de CMUdict): «número de letras que comparte con la palabra anterior + resto + sonidos».
const EN = { a: 'ɑː', '@': 'æ', '^': 'ʌ', '.': 'ə', c: 'ɔː', W: 'aʊ', Y: 'aɪ', b: 'b', C: 'tʃ', d: 'd', D: 'ð', E: 'ɛ', R: 'ɚ', A: 'eɪ', f: 'f', g: 'ɡ', h: 'h', I: 'ɪ', i: 'i', J: 'dʒ', k: 'k', l: 'l', m: 'm', n: 'n', G: 'ŋ', O: 'oʊ', o: 'ɔ ɪ', p: 'p', r: 'ɹ', s: 's', S: 'ʃ', t: 't', T: 'θ', U: 'ʊ', u: 'uː', v: 'v', w: 'w', y: 'j', z: 'z', Z: 'ʒ' };
let lexicon = null;
export function loadEnglish(text) {
  lexicon = new Map();
  let prev = '';
  for (const line of text.split('\n')) {
    const at = line.indexOf(' ');
    if (at < 1) continue;
    prev = prev.slice(0, +line[0]) + line.slice(1, at);
    lexicon.set(prev, line.slice(at + 1));
  }
}
const sounds = (code) => { const o = []; for (const c of code) if (EN[c]) o.push(...EN[c].split(' ')); return o; };
const RULES = [ // para lo que no está en el diccionario: de más largo a más corto
  ['tion', 'S.n'], ['sion', 'Z.n'], ['ight', 'Yt'], ['ough', 'O'], ['augh', 'c'], ['eigh', 'A'], ['tch', 'C'], ['dge', 'J'], ['sch', 'sk'], ['ing', 'IG'], ['igh', 'Y'], ['ous', '.s'], ['ure', 'yUr'], ['ear', 'Ir'], ['eer', 'Ir'], ['air', 'Er'], ['are', 'Er'], ['ire', 'Yr'], ['ore', 'cr'], ['our', 'cr'],
  ['th', 'T'], ['sh', 'S'], ['ch', 'C'], ['ph', 'f'], ['wh', 'w'], ['ck', 'k'], ['ng', 'G'], ['gh', ''], ['kn', 'n'], ['wr', 'r'], ['qu', 'kw'], ['ee', 'i'], ['ea', 'i'], ['oo', 'u'], ['ou', 'W'], ['ow', 'O'], ['oa', 'O'], ['ai', 'A'], ['ay', 'A'], ['ey', 'i'], ['ei', 'A'], ['ie', 'i'], ['oi', 'o'], ['oy', 'o'], ['au', 'c'], ['aw', 'c'], ['ew', 'u'], ['ue', 'u'], ['ui', 'u'], ['ar', 'ar'], ['or', 'cr'], ['er', 'R'], ['ir', 'R'], ['ur', 'R'],
  ['a', '@'], ['b', 'b'], ['c', 'k'], ['d', 'd'], ['e', 'E'], ['f', 'f'], ['g', 'g'], ['h', 'h'], ['i', 'I'], ['j', 'J'], ['k', 'k'], ['l', 'l'], ['m', 'm'], ['n', 'n'], ['o', 'a'], ['p', 'p'], ['r', 'r'], ['s', 's'], ['t', 't'], ['u', '^'], ['v', 'v'], ['w', 'w'], ['x', 'ks'], ['y', 'i'], ['z', 'z'],
];
function spell(w) {
  let code = '';
  const long = w.match(/^(.*[^aeiou])([aeiou])([bcdfgklmnpstvz])e(s?)$/); // «make», «time», «home»: la vocal suena como su nombre
  if (long && w.length > 3) return spell(long[1]) + { a: 'A', e: 'i', i: 'Y', o: 'O', u: 'u' }[long[2]] + (long[3] === 'c' ? 's' : long[3] === 'g' ? 'J' : long[3] === 's' ? 'z' : long[3]) + (long[4] ? 's' : '');
  for (let i = 0; i < w.length;) {
    if (i && w[i] === w[i - 1] && !/[aeiou]/.test(w[i])) { i++; continue; }
    if (w[i] === 'e' && i === w.length - 1 && i > 1) break;
    const r = RULES.find(([a]) => w.startsWith(a, i));
    if (!r) { i++; continue; }
    let s = r[1];
    if (r[0] === 'c' && /[eiy]/.test(w[i + 1] || '')) s = 's';
    if (r[0] === 'g' && /[eiy]/.test(w[i + 1] || '') && i) s = 'J';
    if (r[0] === 'y' && !i) s = 'y';
    code += s;
    i += r[0].length;
  }
  return code;
}
export function en(word) {
  const w = word.replace(/[^a-z']/g, '');
  if (!w) return [];
  const look = (x) => lexicon?.get(x);
  let code = look(w) ?? look(w.replace(/^'+|'+$/g, '')) ?? look(w.replace(/'/g, ''));
  if (code === undefined) {
    const b = w.replace(/^'+|'+$/g, '');
    if (/in$/.test(b) && look(`${b}g`) !== undefined) code = look(`${b}g`).replace(/G$/, 'n'); // «givin'»
    else if (/'s$/.test(b) && look(b.slice(0, -2)) !== undefined) code = `${look(b.slice(0, -2))}z`;
    else if (/s$/.test(b) && look(b.slice(0, -1)) !== undefined) code = `${look(b.slice(0, -1))}z`;
    else if (/ed$/.test(b) && look(b.slice(0, -2)) !== undefined) code = `${look(b.slice(0, -2))}d`;
    else {
      const s = b.replace(/(.)\1{2,}/g, '$1'); // «yeeeeah», «ohhhh»
      code = look(s) ?? look(s.replace(/(.)\1/g, '$1')) ?? spell(s.replace(/'/g, ''));
    }
  }
  return sounds(code);
}
export const FN = { es, en };

// ─── Italiano ───
export function it(word) {
  const w = word.replace(/[àáâ]/g, 'a').replace(/[èéê]/g, 'e').replace(/[ìíî]/g, 'I').replace(/[òóô]/g, 'o').replace(/[ùúû]/g, 'u');
  const out = [];
  for (let i = 0; i < w.length; i++) {
    const c = w[i]; const n = w[i + 1] || ''; const n2 = w[i + 2] || ''; const p = w[i - 1] || '';
    const soft = (x) => /[eiI]/.test(x);
    if (c === n && /[bcdfglmnprstvz]/.test(c)) continue; // doble: se dice una vez
    if (c === 'c' || c === 'g') {
      if (n === 'h') { out.push(c === 'c' ? 'k' : 'ɡ'); i++; } else if (c === 'g' && n === 'n') { out.push('ɲ'); i++; } else if (c === 'g' && n === 'l' && n2 === 'i') { out.push('l', 'j'); i += /[aeou]/.test(w[i + 3] || '') ? 2 : 1; } else if (soft(n)) { out.push(c === 'c' ? 'tʃ' : 'dʒ'); if (n === 'i' && /[aou]/.test(n2)) i++; } else out.push(c === 'c' ? 'k' : 'ɡ');
    } else if (c === 's' && n === 'c' && soft(n2)) { out.push('ʃ'); i++; if (n2 === 'i' && /[aou]/.test(w[i + 2] || '')) i++; } else if (c === 'q') { out.push('k'); if (n === 'u') { out.push('w'); i++; } } else if (c === 'z') out.push('ts');
    else if (c === 's') out.push(p && /[aeiou]/.test(p) && /[aeiou]/.test(n) ? 'z' : 's');
    else if (c === 'i') out.push(/[aeou]/.test(n) ? 'j' : 'i'); else if (c === 'I') out.push('i');
    else if (c === 'u') out.push(/[aeio]/.test(n) && p ? 'w' : 'u');
    else if (c === 'h') { /* muda */ } else if (c === 'j') out.push('j'); else if (c === 'w') out.push('v'); else if (c === 'x') out.push('k', 's'); else if (c === 'y') out.push('i');
    else if (c === 'e' || c === 'o' || c === 'a' || 'bdfklmnprtv'.includes(c)) out.push(c === 'e' && /[lmnr]/.test(n) && n2 ? 'ɛ' : c);
  }
  return out;
}

// ─── Portugués (de Brasil) ───
export function pt(word) {
  const w = word;
  const out = [];
  const V = /[aeiouáéíóúâêôãõà]/;
  for (let i = 0; i < w.length; i++) {
    const c = w[i]; const n = w[i + 1] || ''; const n2 = w[i + 2] || ''; const p = w[i - 1] || ''; const last = i === w.length - 1 || (i === w.length - 2 && n === 's');
    const nasal = /[mn]/.test(n) && !V.test(n2) && n2 !== 'h';
    if (/[aáàâã]/.test(c)) { if (c === 'ã' && n === 'o') { out.push('ɐ', 'ʊ'); i++; } else if (n === 'i') { out.push('aɪ'); i++; } else if (n === 'u') { out.push('aʊ'); i++; } else if (c === 'ã' || c === 'â' || nasal) out.push('ɐ'); else out.push(last && c === 'a' && i ? 'ɐ' : 'a'); } else if (/[eéê]/.test(c)) { if (n === 'i') { out.push('eɪ'); i++; } else if (c === 'é') out.push('ɛ'); else if (c === 'e' && last && w.length > 2) out.push('i'); else out.push('e'); } else if (/[oóôõ]/.test(c)) { if (n === 'u') { out.push('o'); i++; } else if (c === 'ó') out.push('ɔ'); else if (c === 'o' && last && w.length > 1) out.push('ʊ'); else out.push('o'); } else if (/[ií]/.test(c)) out.push(V.test(n) && p && c === 'i' ? 'j' : 'i'); else if (/[uúü]/.test(c)) out.push(V.test(n) && /[qg]/.test(p) ? 'w' : 'u');
    else if (c === 'c') { if (n === 'h') { out.push('ʃ'); i++; } else out.push(/[eiéíê]/.test(n) ? 's' : 'k'); } else if (c === 'ç') out.push('s');
    else if (c === 'g') { if (n === 'u' && /[eiéíê]/.test(n2)) { out.push('ɡ'); i++; } else out.push(/[eiéíê]/.test(n) ? 'ʒ' : 'ɡ'); } else if (c === 'j') out.push('ʒ');
    else if (c === 'q') { out.push('k'); if (n === 'u' && /[eiéíê]/.test(n2)) i++; } else if (c === 'l') { if (n === 'h') { out.push('l', 'j'); i++; } else out.push(!n || !V.test(n) ? 'ʊ' : 'l'); } else if (c === 'n') { if (n === 'h') { out.push('ɲ'); i++; } else if (V.test(n)) out.push('n'); else out.push(/[gck]/.test(n) ? 'ŋ' : 'n'); } else if (c === 'm') out.push(n ? 'm' : 'ŋ');
    else if (c === 'r') { if (n === 'r') { out.push('x'); i++; } else out.push(!p || /[nls]/.test(p) ? 'x' : 'ɾ'); } else if (c === 's') { if (n === 's') { out.push('s'); i++; } else out.push(p && V.test(p) && V.test(n) ? 'z' : 's'); } else if (c === 'x') out.push('ʃ'); else if (c === 'z') out.push(n ? 'z' : 's');
    else if (c === 't') out.push(/[ií]/.test(n) || (n === 'e' && !n2) ? 'tʃ' : 't'); else if (c === 'd') out.push(/[ií]/.test(n) || (n === 'e' && !n2) ? 'dʒ' : 'd');
    else if (c === 'h') { /* muda */ } else if (c === 'y') out.push('i'); else if (c === 'w') out.push('w'); else if ('bfkpv'.includes(c)) out.push(c);
  }
  return out;
}

// ─── Francés ───
export function fr(word) {
  let w = word.replace(/^(l|d|j|m|t|s|c|n|qu|jusqu|lorsqu|puisqu)'/, '$1 ').replace(/'/g, '').replace(/œu/g, 'eu').replace(/œ/g, 'e');
  const small = { les: 'l e', des: 'd e', mes: 'm e', tes: 't e', ses: 's e', ces: 's e', est: 'ɛ', et: 'e', es: 'ɛ', un: 'ɛ̃', eu: 'y', eux: 'ø', ai: 'e', ils: 'i l', elles: 'ɛ l', femme: 'f a m', monsieur: 'm ə s j ø', fils: 'f i s', tous: 't u s', plus: 'p l y', six: 's i s', dix: 'd i s', sept: 's ɛ t', ville: 'v i l', mille: 'm i l', tranquille: 't ʁ ɑ̃ k i l' };
  if (small[w]) return small[w].split(' ').map((x) => (x === 'ø' ? 'ə' : x));
  const out = [];
  for (const part of w.split(' ')) {
    w = part;
    if (/ient$/.test(w)) w = `${w.slice(0, -4)}in`; // «vient», «tient»
    else if (w.length > 4 && !/(ment|gent|cent|vent|dent|sent|lent|rent|tent|quent)$/.test(w)) w = w.replace(/ent$/, 'e'); // «ils chantent»
    else w = w.replace(/ent$/, 'an');
    w = w.replace(/([^c]|^)es$/, (m, a) => (a ? `${a}e` : m)).replace(/(er|ez)$/, 'é').replace(/[tdpsxz]+$/, (m, at) => (at > 1 ? '' : m));
    const V = /[aeiouyàâéèêëîïôùûü]/;
    for (let i = 0; i < w.length; i++) {
      const r = w.slice(i); const n = w[i + 1] || ''; const p = w[i - 1] || '';
      const nas = (len) => { const x = w[i + len] || ''; return !V.test(x) && x !== 'n' && x !== 'm'; };
      let m;
      if (r.startsWith('eau')) { out.push('o'); i += 2; } else if ((m = /^(ain|ein|aim|yn|ym|in|im)/.exec(r)) && nas(m[0].length)) { out.push('ɛ̃'); i += m[0].length - 1; } else if ((m = /^(an|am|en|em)/.exec(r)) && nas(2)) { out.push(p === 'i' ? 'ɛ̃' : 'ɑ̃'); i++; } else if (/^o[nm]/.test(r) && nas(2)) { out.push('ɔ̃'); i++; } else if (/^u[nm]/.test(r) && nas(2)) { out.push('ɛ̃'); i++; } else if (r.startsWith('oin')) { out.push('w', 'ɛ̃'); i += 2; } else if (/^o[iî]/.test(r)) { out.push('w', 'a'); i++; } else if (r.startsWith('oy')) { out.push('w', 'a', 'j'); i++; } else if (/^o[uùû]/.test(r)) { out.push(V.test(w[i + 2] || '') ? 'w' : 'u'); i++; } else if (/^a[iî]/.test(r)) { if (/^aill?/.test(r) && (r === 'ail' || r.startsWith('aill'))) { out.push('a', 'j'); i += r.startsWith('aill') ? 3 : 2; } else { out.push('ɛ'); i++; } } else if (r.startsWith('au')) { out.push('o'); i++; } else if (/^eill?/.test(r) && (r === 'eil' || r.startsWith('eill'))) { out.push('ɛ', 'j'); i += r.startsWith('eill') ? 3 : 2; } else if (r.startsWith('ei')) { out.push('ɛ'); i++; } else if (/^eu/.test(r)) { out.push('ə'); i++; } else if (r.startsWith('ill') && p) { out.push('i', 'j'); i += 2; } else if (r.startsWith('ch')) { out.push('ʃ'); i++; } else if (r.startsWith('ph')) { out.push('f'); i++; } else if (r.startsWith('gn')) { out.push('ɲ'); i++; } else if (r.startsWith('qu')) { out.push('k'); i++; } else if (r.startsWith('gu') && /[eéèêi]/.test(w[i + 2] || '')) { out.push('ɡ'); i++; } else if (r.startsWith('tion')) { out.push('s', 'j', 'ɔ̃'); i += 3; } else {
        const c = w[i];
        if (c === n && !V.test(c)) continue;
        if (c === 'c') out.push(/[eéèêiîy]/.test(n) ? 's' : 'k'); else if (c === 'ç') out.push('s'); else if (c === 'g') out.push(/[eéèêiîy]/.test(n) ? 'ʒ' : 'ɡ'); else if (c === 'j') out.push('ʒ'); else if (c === 'r') out.push('ʁ'); else if (c === 's') out.push(p && V.test(p) && V.test(n) ? 'z' : 's'); else if (c === 'h') { /* muda */ } else if (c === 'x') out.push('k', 's'); else if (c === 'é') out.push('e'); else if (/[èêë]/.test(c)) out.push('ɛ'); else if (c === 'e') { if (i === w.length - 1) { if (w.length < 3) out.push('ə'); } else out.push(!V.test(n) && !V.test(w[i + 2] || '') ? 'ɛ' : 'ə'); } else if (/[aàâ]/.test(c)) out.push('a'); else if (/[iîï]/.test(c)) out.push(V.test(n) && i < w.length - 1 && n !== 'e' ? 'j' : 'i'); else if (c === 'y') out.push(V.test(n) ? 'j' : 'i'); else if (/[oô]/.test(c)) out.push(/[ô]/.test(c) || i === w.length - 1 ? 'o' : 'ɔ'); else if (/[uùûü]/.test(c)) out.push('y'); else if (c === 'w') out.push('w'); else if ('bdfklmnptvz'.includes(c)) out.push(c);
      }
    }
  }
  return out;
}

// ─── Alemán ───
export function de(word) {
  const w = word.replace(/'/g, '');
  const out = [];
  const V = /[aeiouyäöü]/;
  for (let i = 0; i < w.length; i++) {
    const r = w.slice(i); const c = w[i]; const n = w[i + 1] || ''; const n2 = w[i + 2] || ''; const p = w[i - 1] || ''; const end = i === w.length - 1;
    const long = n === 'h' || (n && !V.test(n) && (V.test(n2) || !n2) && n !== 'x' && n + n2 !== 'ch');
    if (/^(ei|ai|ey|ay)/.test(r)) { out.push('aɪ'); i++; } else if (r.startsWith('ie')) { out.push('iː'); i++; } else if (/^(eu|äu)/.test(r)) { out.push('ɔ', 'ɪ'); i++; } else if (r.startsWith('au')) { out.push('aʊ'); i++; } else if (r.startsWith('sch')) { out.push('ʃ'); i += 2; } else if (r.startsWith('tsch')) { out.push('tʃ'); i += 3; } else if (r.startsWith('ch')) { if (n2 === 's') { out.push('k', 's'); i += 2; } else { out.push(/[aou]/.test(p) ? 'x' : 'ç'); i++; } } else if (r.startsWith('ck')) { out.push('k'); i++; } else if (r.startsWith('ph')) { out.push('f'); i++; } else if (r.startsWith('pf')) { out.push('p', 'f'); i++; } else if (r.startsWith('qu')) { out.push('k', 'v'); i++; } else if (r.startsWith('ng')) { out.push('ŋ'); i++; } else if (r.startsWith('nk')) { out.push('ŋ', 'k'); i++; } else if (r.startsWith('tz')) { out.push('ts'); i++; } else if ((r.startsWith('st') || r.startsWith('sp')) && !i) { out.push('ʃ', n); i++; } else if (r === 'er') { out.push('ɜ'); i++; } else if (r === 'ig') { out.push('ɪ', 'ç'); i++; } else {
      if (c === n && !V.test(c)) continue;
      if (c === 'a') out.push(long ? 'ɑː' : 'a'); else if (c === 'e') out.push(end || /^e[nlm]s?$/.test(r) ? 'ə' : long ? 'eː' : 'ɛ'); else if (c === 'i') out.push(long ? 'iː' : 'ɪ'); else if (c === 'o') out.push(long ? 'oː' : 'ɔ'); else if (c === 'u') out.push(long ? 'uː' : 'ʊ'); else if (c === 'ä') out.push('ɛ'); else if (c === 'ö') out.push('ɜː'); else if (c === 'ü' || c === 'y') out.push('y');
      else if (c === 'b') out.push(end ? 'p' : 'b'); else if (c === 'd') out.push(end ? 't' : 'd'); else if (c === 'g') out.push(end ? 'k' : 'ɡ'); else if (c === 'h') { if (!p || !V.test(p)) out.push('h'); } else if (c === 'j') out.push('j'); else if (c === 'c') out.push('k'); else if (c === 'r') out.push('ɾ'); else if (c === 's') out.push(V.test(n) && (!p || V.test(p) || /[lmnr]/.test(p)) ? 'z' : 's'); else if (c === 'ß') out.push('s'); else if (c === 'v') out.push('f'); else if (c === 'w') out.push('v'); else if (c === 'x') out.push('k', 's'); else if (c === 'z') out.push('ts'); else if ('fklmnpt'.includes(c)) out.push(c);
    }
  }
  return out;
}

// ─── Catalán ───
export function ca(word) {
  const w = word.replace(/·/g, '').replace(/[àá]/g, 'a').replace(/[ìíï]/g, 'i').replace(/[úü]/g, 'u');
  const out = [];
  const V = /[aeiouèéòó]/;
  for (let i = 0; i < w.length; i++) {
    const c = w[i]; const n = w[i + 1] || ''; const n2 = w[i + 2] || ''; const p = w[i - 1] || ''; const soft = /[eièéí]/;
    if (c === 'n' && n === 'y') { out.push('ɲ'); i++; } else if (c === 'l' && n === 'l') { out.push('l', 'j'); i++; } else if (c === 'i' && n === 'x') { out.push('ʃ'); i++; } else if (c === 't' && n === 'x') { out.push('tʃ'); i++; } else if (c === 'i' && n === 'g' && !n2) { out.push('tʃ'); i++; } else if (c === 't' && (n === 'g' || n === 'j')) { out.push('dʒ'); i++; } else if (c === 'q') { out.push('k'); if (n === 'u') { if (/[ao]/.test(n2)) out.push('w'); i++; } } else if (c === 'g' && n === 'u' && soft.test(n2)) { out.push('ɡ'); i++; } else if (c === 'g') out.push(soft.test(n) ? 'ʒ' : 'ɡ');
    else if (c === 'j') out.push('ʒ'); else if (c === 'c') out.push(soft.test(n) ? 's' : 'k'); else if (c === 'ç') out.push('s'); else if (c === 'x') out.push('ʃ'); else if (c === 's') { if (n === 's') { out.push('s'); i++; } else out.push(p && V.test(p) && V.test(n) ? 'z' : 's'); } else if (c === 'z') out.push('z'); else if (c === 'r') { if (n === 'r') { out.push('r'); i++; } else if (n || w.length < 4) out.push(!p ? 'r' : 'ɾ'); } else if (c === 'v' || c === 'b') out.push(!p || p === 'm' || p === 'n' ? 'b' : 'β'); else if (c === 'è') out.push('ɛ'); else if (c === 'é') out.push('e'); else if (c === 'ò') out.push('ɔ'); else if (c === 'ó') out.push('o');
    else if (c === 'a' || c === 'e') out.push(i === w.length - 1 || (i === w.length - 2 && /[sn]/.test(n)) ? 'ə' : c); else if (c === 'h') { /* muda */ } else if (c === 'i' && V.test(n) && V.test(p)) out.push('j'); else if ('ioudfklmnptw'.includes(c)) out.push(c); else if (c === 'y') out.push('i');
  }
  return out;
}

// ─── Otras escrituras ───
const CYR = { а: 'a', б: 'b', в: 'v', г: 'ɡ', ґ: 'ɡ', д: 'd', е: 'j e', ё: 'j o', є: 'j e', ж: 'ʒ', з: 'z', и: 'i', і: 'i', ї: 'j i', й: 'j', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'tʃ', ш: 'ʃ', щ: 'ʃ', ы: 'ɪ', э: 'ɛ', ю: 'j u', я: 'j a' };
export const ru = (word) => [...word].flatMap((c) => (CYR[c] ? CYR[c].split(' ') : []));
const HAN = ['k k n t t ɾ m p p s s - tʃ tʃ tʃ k t p h', 'a ɛ j_a j_ɛ ʌ e j_ʌ j_e o w_a w_ɛ w_e j_o u w_ʌ w_e w_i j_u ʊ i i', '- k k k n n n t l l l l l l l l m p p s s ŋ t t k t p t'].map((x) => x.split(' ').map((y) => (y === '-' ? [] : y.split('_'))));
export const ko = (word) => [...word].flatMap((c) => { const n = c.charCodeAt(0) - 0xac00; return n < 0 || n > 11171 ? [] : [...HAN[0][Math.floor(n / 588)], ...HAN[1][Math.floor(n / 28) % 21], ...HAN[2][n % 28]]; });
Object.assign(FN, { it, pt, fr, de, ca, ru, ko });

// ─── En qué idioma está ───
const COMMON = {
  es: 'que de no la el en y a me te lo un una por con mi tu si se es los las como más pero para yo ya del al esta este todo cuando sin soy eres estoy está quiero amor vida porque hay muy bien nada solo ella él ni donde también voy tengo sé dime mami noche',
  en: 'the you i to and a me my it in of that on your is for be we with this all but so just like know im dont can got what no up if when love out down now are do was its they get go one time there how never cause will want make her she he let back not see been',
  pt: 'que não de eu o a e você é um me uma pra com se do da no na meu te mais por em minha tá mas vou quero amor ela ele isso foi só quando vem tem muito sou nós sem seu esse essa até vai já então',
  fr: 'je de la le les et tu que pas un une est en dans moi mais on des pour qui ne toi me mon te ma plus suis comme avec il sur tout ça elle si nous vous sans au ce sont fait jamais rien quand mes ses sa où',
  it: 'che di non e la il un mi ti è per una sono con ma se come lo più in si io tu ho le amore del da questo cosa sei solo hai perché della quando mai ci anche alla poi te vita senza noi gli',
  de: 'ich du die und der das nicht ist ein es in zu mir mich wir dich sie wie so auf mit dir den was von für bin hab nur wenn mein alles noch doch kein immer sich hat aber dann sind wird uns nie mehr eine ihr',
  ca: 'que de no la el en i a em et és un una per amb més si es els les com però jo ja del al aquest tot quan sense soc estic vull amor vida perquè molt bé res només ella ell ni on també vaig tinc digue nit nosaltres',
};
const COMMON_SET = Object.fromEntries(Object.entries(COMMON).map(([k, v]) => [k, new Set(v.split(' '))]));
const LETTERS = { es: /[ñ¿¡]/, pt: /[ãõ]|ção|nh|lh/, fr: /[êèœùç]|eau|oi[sx]?$/, de: /[äöüß]|sch|icht/, it: /zz|gli|cch|[eou]lla$|tto$/, ca: /l·l|ny$|tx|ó$|ió$/, en: /ght|wh|th|'(s|m|re|ll|ve|t|d)$|ing$|w$|ck/ };
export const cleanWord = (w) => w.toLowerCase().normalize('NFC').replace(/[’‘`´]/g, "'").replace(/[^\p{L}\p{N}'·]/gu, '');
// words: palabras ya limpias. Devuelve { idioma: puntos por palabra } de mayor a menor, o la escritura si no es latina.
export function guessLang(words) {
  const all = words.join('');
  if (/[\u0400-\u04ff]/.test(all)) return [['ru', 1]];
  if (/[\uac00-\ud7a3]/.test(all)) return [['ko', 1]];
  if (/[\u3040-\u30ff\u4e00-\u9fff\u0600-\u06ff\u0590-\u05ff\u0900-\u097f\u0e00-\u0e7f\u0370-\u03ff]/.test(all)) return [[null, 1]];
  const n = Math.max(1, words.length);
  return Object.keys(COMMON).map((k) => [k, words.reduce((s, w) => s + (COMMON_SET[k].has(w) || COMMON_SET[k].has(w.replace(/'/g, '')) ? 1 : 0) + (LETTERS[k].test(w) ? 0.6 : 0), 0) / n]).sort((a, b) => b[1] - a[1]);
}

// ─── Números ───
const UNITS = { es: 'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve', en: 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen', pt: 'zero um dois três quatro cinco seis sete oito nove dez', fr: 'zéro un deux trois quatre cinq six sept huit neuf dix', it: 'zero uno due tre quattro cinque sei sette otto nove dieci', de: 'null eins zwei drei vier fünf sechs sieben acht neun zehn', ca: 'zero un dos tres quatre cinc sis set vuit nou deu' };
const TENS = { es: '- - veinte treinta cuarenta cincuenta sesenta setenta ochenta noventa', en: '- - twenty thirty forty fifty sixty seventy eighty ninety' };
function say(n, l) {
  const u = (UNITS[l] || UNITS.en).split(' ');
  if (n < u.length) return u[n];
  const t = TENS[l]?.split(' ');
  if (!t || n > 9999) return [...String(n)].map((d) => u[+d]).join(' ');
  if (n < 100) return t[Math.floor(n / 10)] + (n % 10 ? (l === 'es' ? ' y ' : ' ') + u[n % 10] : '');
  if (n < 1000) { const h = Math.floor(n / 100); const r = n % 100; return (l === 'es' ? (h === 1 ? (r ? 'ciento' : 'cien') : h === 5 ? 'quinientos' : h === 7 ? 'setecientos' : h === 9 ? 'novecientos' : `${u[h]}cientos`) : `${u[h]} hundred`) + (r ? ` ${say(r, l)}` : ''); }
  const m = Math.floor(n / 1000); const r = n % 1000;
  if (l === 'en' && n < 2000 && n % 100 && n > 1099) return `${say(Math.floor(n / 100), l)} ${say(n % 100, l)}`;
  return (l === 'es' ? (m === 1 ? 'mil' : `${say(m, l)} mil`) : `${say(m, l)} thousand`) + (r ? ` ${say(r, l)}` : '');
}
export const SPACE = 69;
const UNKNOWN = 70;
// Los sonidos de una palabra, como números. Una cifra puede dar varias palabras.
export function soundsOf(word, lang) {
  if (/^\d+$/.test(word)) return say(+word, lang).split(' ').flatMap((w, i) => [...(i ? [SPACE] : []), ...soundsOf(w, lang)]);
  const p = (FN[lang] || es)(word).map((x) => ID.get(x) ?? UNKNOWN);
  return p.length ? p : [UNKNOWN];
}

// De las líneas de una letra a lo que necesita el alineador. Devuelve { lang, lines: [{ words, seq, at }] }, sin las líneas que
// no se cantan (vacías o solo signos), o null si la escritura no se conoce. words: [dónde empieza en el texto, dónde acaba].
export function readLines(texts) {
  const cut = texts.map((text) => { const w = []; for (const m of text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’‘`´·]*|['’][\p{L}][\p{L}'’]*/gu)) w.push([m.index, m.index + m[0].length, cleanWord(m[0])]); return w; });
  const votes = {};
  for (const w of cut) if (w.length) { const [[l, v]] = guessLang(w.map((x) => x[2])); if (l === null) votes.none = (votes.none || 0) + w.length; else votes[l] = (votes[l] || 0) + v * w.length; }
  const lang = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0] || 'es';
  if (lang === 'none') return null;
  const lines = cut.map((w) => {
    if (!w.length) return null;
    const g = guessLang(w.map((x) => x[2]));
    if (g[0][0] === null) return null;
    const own = g.find(([l]) => l === lang)?.[1] ?? 0;
    const l = g[0][1] > own + 0.34 && g[0][1] * w.length >= 1.5 ? g[0][0] : lang; // una línea en otro idioma, solo si está claro
    const seq = []; const at = [];
    for (const x of w) { if (seq.length) seq.push(SPACE); at.push(seq.length); seq.push(...soundsOf(x[2], l)); }
    return { lang: l, words: w.map(([a, b]) => [a, b]), seq, at };
  });
  return { lang, lines };
}
