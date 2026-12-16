// Archivage / désarchivage (pur, sans DOM) : utilisé par la fiche, le glisser-déposer sur les puces et la touche E.

/**
 * Archive (`on` = true) ou désarchive les éléments `ids` de `arr` (notes ou tâches). Les éléments déplacés passent
 * EN TÊTE de leur nouvelle liste, dans leur ordre relatif : on les retrouve tout de suite, et l'ordre des autres
 * éléments ne bouge pas. Les éléments déjà dans l'état voulu sont ignorés. Renvoie le nombre d'éléments changés.
 */
export function setArchived(arr, ids, on, at = Date.now()) {
  const want = new Set(ids);
  const moving = arr.filter(x => want.has(x.id) && !!x.archived !== on).sort((a, b) => a.order - b.order);
  if (!moving.length) return 0;
  const dest = arr.filter(x => !!x.archived === on && !want.has(x.id));
  const top = dest.length ? Math.min(...dest.map(x => x.order)) : 0;
  moving.forEach((x, i) => { x.archived = on; x.updated = at; x.order = top - moving.length + i; });
  return moving.length;
}

/** Libellés (historique d'annulation et toast) : « Note archivée », « 3 tâches désarchivées »… */
export function archiveLabels(kind, n, on) {
  const noun = kind === 'note' ? 'note' : 'tâche';
  const verb = on ? 'archivée' : 'désarchivée';
  return {
    action: `${on ? 'Archiver' : 'Désarchiver'} ${n > 1 ? `${n} ${noun}s` : `la ${noun}`}`,
    done: n > 1 ? `${n} ${noun}s ${verb}s` : `${noun[0].toUpperCase()}${noun.slice(1)} ${verb}`
  };
}
