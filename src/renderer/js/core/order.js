// Ordre manuel des notes / tâches (champ `order`, entier). Fonctions pures.

/** `order` d'un nouvel élément : tout en haut de la collection. */
export const topOrder = items => (items.length ? Math.min(...items.map(i => i.order)) - 1 : 0);

/**
 * Déplace `id` juste avant (ou après) `targetId` dans la séquence d'ids `seq`.
 * `targetId` null/inconnu => fin de séquence. Renvoie une nouvelle séquence.
 */
export function moveInSequence(seq, id, targetId, after = false) {
  const rest = seq.filter(x => x !== id);
  const at = targetId ? rest.indexOf(targetId) : -1;
  if (at === -1) return [...rest, id];
  rest.splice(after ? at + 1 : at, 0, id);
  return rest;
}

/** Renumérote `items` (objets) selon la séquence d'ids : order = position. */
export function assignOrder(items, ids) {
  const pos = new Map(ids.map((id, i) => [id, i]));
  for (const it of items) if (pos.has(it.id)) it.order = pos.get(it.id);
}

/** Voisin à échanger pour Alt+↑/↓ : renvoie { targetId, after } ou null. */
export function neighbor(ids, id, dir) {
  const i = ids.indexOf(id);
  if (i === -1) return null;
  if (dir < 0) return i > 0 ? { targetId: ids[i - 1], after: false } : null;
  return i < ids.length - 1 ? { targetId: ids[i + 1], after: true } : null;
}
