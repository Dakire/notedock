// État purement visuel (non persistant). `sheet` = fiche ouverte : { type: 'note'|'task'|'project'|'settings', id? }
export const ui = {
  tab: 'all', quickType: 'note', allExpanded: false, q: '', project: 'all', smart: 'open', view: 'list', tag: null, archive: false, sheet: null
};

export const STATUS_LABELS = [['todo', 'À faire'], ['doing', 'En cours'], ['done', 'Terminé']];
export const PRIO_LABELS = ['Aucune', 'Basse', 'Moyenne', 'Haute'];
