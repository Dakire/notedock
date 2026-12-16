// Sélection multiple (pur, sans DOM) : état, plages, actions groupées. Une sélection ne contient qu'un type
// d'élément à la fois (notes OU tâches) : les actions groupées n'ont pas toutes un sens pour les deux.
import { LIMITS } from './schema.js';

/** État vide. `anchor` : dernier élément cliqué, point de départ d'une plage (Maj+clic). */
export const emptySel = () => ({ kind: null, ids: [], anchor: null });

/** Ajoute ou retire `id`. Un élément d'un autre type remplace la sélection. */
export function toggleSel(sel, kind, id) {
  if (sel.kind !== kind) return { kind, ids: [id], anchor: id };
  const ids = sel.ids.includes(id) ? sel.ids.filter(x => x !== id) : [...sel.ids, id];
  return ids.length ? { kind, ids, anchor: id } : emptySel();
}

/**
 * Maj+clic : ajoute la plage entre l'ancre et `id`, dans l'ordre affiché `order` (ids visibles du même type).
 * Sans ancre visible : se comporte comme un simple ajout.
 */
export function rangeSel(sel, kind, order, id) {
  const a = sel.kind === kind ? order.indexOf(sel.anchor) : -1, b = order.indexOf(id);
  if (a < 0 || b < 0) return toggleSel(sel.kind === kind ? sel : emptySel(), kind, id);
  const span = order.slice(Math.min(a, b), Math.max(a, b) + 1);
  return { kind, ids: [...new Set([...sel.ids, ...span])], anchor: sel.anchor };
}

/** Retire de la sélection ce qui n'existe plus (supprimé ailleurs, synchro…). Renvoie la même référence si rien ne change. */
export function pruneSel(sel, existing) {
  if (!sel.ids.length) return sel;
  const ids = sel.ids.filter(id => existing.has(id));
  if (ids.length === sel.ids.length) return sel;
  return ids.length ? { ...sel, ids, anchor: ids.includes(sel.anchor) ? sel.anchor : null } : emptySel();
}

/**
 * Déplace un groupe d'ids avant (ou après) `targetId` dans la séquence `seq`, en gardant leur ordre relatif.
 * `targetId` null, inconnu ou membre du groupe : groupe en fin de séquence (cible membre : séquence inchangée).
 */
export function moveGroup(seq, ids, targetId, after = false) {
  const group = new Set(ids);
  if (targetId && group.has(targetId)) return [...seq];
  const moving = seq.filter(x => group.has(x)), rest = seq.filter(x => !group.has(x));
  const at = targetId ? rest.indexOf(targetId) : -1;
  if (at === -1) return [...rest, ...moving];
  rest.splice(after ? at + 1 : at, 0, ...moving);
  return rest;
}

/** Tags saisis dans la barre : « projet urgent -vieux » -> { add: ['projet','urgent'], remove: ['vieux'] }. */
export function parseTagEdit(text) {
  const add = [], remove = [];
  for (const raw of String(text || '').split(/[\s,]+/)) {
    const neg = raw.startsWith('-');
    const t = raw.replace(/^[-#]+/, '').trim().toLowerCase().slice(0, LIMITS.tag);
    if (!t) continue;
    (neg ? remove : add).push(t);
  }
  return { add: [...new Set(add)], remove: [...new Set(remove)] };
}

/** Ajoute / retire des tags sur les éléments `ids` (limite de tags respectée). Renvoie le nombre d'éléments changés. */
export function editTags(items, ids, { add = [], remove = [] }, at = Date.now()) {
  const want = new Set(ids);
  let n = 0;
  for (const it of items) {
    if (!want.has(it.id)) continue;
    const next = [...new Set([...it.tags.filter(t => !remove.includes(t)), ...add])].slice(0, LIMITS.tags);
    if (next.join() === it.tags.join()) continue;
    it.tags = next; it.updated = at; n++; // champ remplacé, jamais modifié en place (annulation)
  }
  return n;
}

/** Couleur de plusieurs notes. Renvoie le nombre de notes changées. */
export function setColor(notes, ids, color, at = Date.now()) {
  const want = new Set(ids);
  let n = 0;
  for (const it of notes) if (want.has(it.id) && it.color !== color) { it.color = color; it.updated = at; n++; }
  return n;
}
