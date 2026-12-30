// twins.js — Canciones repetidas: la misma, guardada más de una vez con otro nombre de archivo o de otro sitio.
//
// No basta con mirar el título: «Daddy Yankee & Snow - Con Calma (Official Video)» y «Con Calma (feat. Snow)» son la misma, y «Con Calma» y
// «Con Calma (Remix)» no. Se comparan el título y el artista ya limpios (names.js), la versión y lo que dura.

import { flat, bare, people, readName, versionOf } from './names.js';
import { versionsOf } from './genres.js';

const SURE = 3;   // segundos de diferencia: dos copias de la misma grabación casi nunca se llevan más
const MAYBE = 40; // el vídeo, con su introducción, frente al disco
const plain = (s) => flat(s).replace(/\b(?:y|and|the|feat|ft)\b ?/g, '').replace(/ /g, '');
const VAGUE = /^(intro|outro|interlude|interludio|skit|bonus|audio|track|pista|untitled|sintitulo|live|remix|instrumental|preludio|prelude)?\d*$/;

// Lo que identifica a una canción. Es lo que más tarda, así que se recuerda mientras no cambie su nombre.
const memory = new WeakMap();
function identity(t) {
  const from = `${t.title}|${t.artist}|${t.fileName}|${(t.real || []).join('|')}`;
  const old = memory.get(t);
  if (old?.from === from) return old;
  const pairs = t.real ? [{ title: t.real[0], artist: t.real[1] }] : readName(t).pairs.slice(0, 2); // la segunda, por si el artista y el título van al revés
  if (!pairs.length) pairs.push({ title: t.title, artist: t.artist });
  const names = pairs.map((p) => plain(bare(p.title)));
  const who = pairs.map((p) => new Set([...people(p.artist), ...people(t.artist)].map(plain).filter(Boolean)));
  const version = [...versionsOf(t), ...flat(versionOf(t.title)).split(' ')].filter((w) => w && !/^(version|edit|mix|official|video|audio|the|en|de)$/.test(w));
  const me = { from, names, who, version: [...new Set(version)].sort().join(' ') };
  memory.set(t, me);
  return me;
}

// El nombre de la canción sin nada más: igual en todas sus versiones.
export const nameOf = (t) => identity(t).names[0] || t.id;

// tracks: todas. better(a, b): negativo si a es mejor que b para quedarse. Devuelve una lista por canción, con las que más copias tienen primero:
// { ids: [de mejor a peor], copies: las que sobran seguro, gap: la mayor diferencia de duración }.
export function repeated(tracks, better) {
  const byName = new Map();
  for (const t of tracks) {
    if (!t.duration) continue;
    for (const name of new Set(identity(t).names)) if (name) { const l = byName.get(name); if (l) l.push(t); else byName.set(name, [t]); }
  }
  const same = (a, b, name) => {
    const [x, y] = [identity(a), identity(b)];
    const [i, j] = [x.names.indexOf(name), y.names.indexOf(name)];
    if (i && j) return false; // al revés en las dos: lo que coincide es el artista
    return x.version === y.version && Math.abs(a.duration - b.duration) <= (VAGUE.test(name) ? 1.5 : MAYBE) && [...x.who[i]].some((w) => y.who[j].has(w));
  };
  const out = [];
  const done = new Set();
  for (const [name, all] of byName) {
    if (all.length < 2) continue;
    const left = new Set(all.filter((t) => !done.has(t.id)).sort((a, b) => a.duration - b.duration));
    for (const first of left) {
      left.delete(first);
      const mine = [first];
      for (const t of left) if (mine.some((m) => same(m, t, name))) { mine.push(t); left.delete(t); }
      if (mine.length < 2) continue;
      for (const t of mine) done.add(t.id);
      mine.sort(better);
      // De mejor a peor: sobra la que dura lo mismo que otra que ya se queda.
      const kept = [];
      const copies = new Set();
      for (const t of mine) if (kept.some((k) => Math.abs(k.duration - t.duration) <= SURE)) copies.add(t.id); else kept.push(t);
      const secs = mine.map((t) => t.duration);
      out.push({ ids: mine.map((t) => t.id), copies, gap: Math.max(...secs) - Math.min(...secs) });
    }
  }
  return out.sort((a, b) => b.copies.size - a.copies.size);
}
