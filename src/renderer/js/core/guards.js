// Gardes pures (sans DOM) : cohérence entre l'interface et l'état.

const TARGET = { note: 'notes', history: 'notes', task: 'tasks' };

/**
 * La fiche ouverte vise-t-elle un élément qui n'existe plus ? (synchro Drive/Tasks, post-it, autre action pendant
 * qu'elle était ouverte). Les fiches sans cible (paramètres, corbeille…) ne disparaissent jamais ;
 * une fiche « projet » sans id est une création.
 */
export function sheetGone(state, sheet) {
  if (!state || !sheet) return false;
  if (sheet.type === 'project') return !!sheet.id && !state.projects.some(p => p.id === sheet.id);
  const key = TARGET[sheet.type];
  return !!key && !state[key].some(x => x.id === sheet.id);
}
