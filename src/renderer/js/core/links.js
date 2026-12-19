// Liens entre notes « [[Titre]] » et rétroliens (pur, sans DOM).
// Un lien vise une note par son titre (sans accents ni casse). Le contenu d'une note verrouillée n'est jamais lu :
// elle peut être visée (son titre est visible) mais ses propres liens restent inconnus.
import { fold } from './search.js';

export const LINK_MAX = 200;
/** Forme écrite : [[Titre]] sur une ligne, sans crochets dans le titre. */
export const LINK_RE = /\[\[([^[\]\n]{1,200})\]\]/g;

/** Clé de comparaison d'un titre : sans accents ni casse, espaces réduits. */
export const titleKey = t => fold(String(t || '').trim()).replace(/\s+/g, ' ');
const key = titleKey;

/** Titres liés depuis un texte, dans l'ordre, sans doublon (comparaison sans accents ni casse). */
export function linkTitles(text) {
  const out = [], seen = new Set();
  for (const m of String(text || '').matchAll(LINK_RE)) {
    const t = m[1].trim(), k = key(t);
    if (!k || seen.has(k)) continue;
    seen.add(k); out.push(t);
  }
  return out;
}

/** Note visée par un titre : une note active d'abord, puis la plus récemment modifiée. null si aucune. */
export function findByTitle(notes, title) {
  const k = key(title);
  if (!k) return null;
  let best = null;
  for (const n of notes) {
    if (key(n.title) !== k) continue;
    if (!best || (best.archived && !n.archived) || (best.archived === n.archived && n.updated > best.updated)) best = n;
  }
  return best;
}

/** Liens sortants d'une note : [{ title, id | null }] (id null : note à créer). Note verrouillée : aucun. */
export function outLinks(notes, note) {
  if (!note || note.locked) return [];
  return linkTitles(note.body).map(title => ({ title, id: findByTitle(notes, title)?.id || null }));
}

/** Notes qui pointent vers `note` (par son titre), plus récentes d'abord ; ni elle-même, ni les notes verrouillées. */
export function backlinks(notes, note) {
  const k = note && key(note.title);
  if (!k) return [];
  return notes
    .filter(n => n.id !== note.id && !n.locked && n.body.includes('[[') && linkTitles(n.body).some(t => key(t) === k))
    .sort((a, b) => b.updated - a.updated);
}

/** Titre valide pour une note créée depuis un lien (borné, sans crochets ni retour à la ligne). */
export const linkNoteTitle = t => String(t || '').replace(/[[\]\n\r]/g, ' ').trim().slice(0, LINK_MAX);

/**
 * Note renommée : textes à réécrire pour que ses liens la suivent. [{ kind: 'note' | 'task', id, text }].
 * Rien si l'ancien ou le nouveau titre est vide, s'ils ont la même clé, ou si une AUTRE note porte encore l'ancien
 * titre (les liens la visent alors). Notes verrouillées jamais lues ; descriptions de tâches comprises.
 */
export function retitleLinks(state, noteId, oldTitle, newTitle) {
  const ko = key(oldTitle), nt = linkNoteTitle(newTitle);
  if (!ko || !key(nt) || ko === key(nt)) return [];
  if (state.notes.some(n => n.id !== noteId && key(n.title) === ko)) return [];
  const rewrite = text => String(text).replace(LINK_RE, (m, t) => (key(t) === ko ? `[[${nt}]]` : m));
  const out = [];
  for (const n of state.notes) {
    if (n.locked || !n.body.includes('[[')) continue;
    const text = rewrite(n.body);
    if (text !== n.body) out.push({ kind: 'note', id: n.id, text });
  }
  for (const t of state.tasks) {
    if (!t.desc || !t.desc.includes('[[')) continue;
    const text = rewrite(t.desc);
    if (text !== t.desc) out.push({ kind: 'task', id: t.id, text });
  }
  return out;
}
