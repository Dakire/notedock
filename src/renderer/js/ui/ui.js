// État purement visuel (non persistant). `sheet` = fiche ouverte : { type: 'note'|'task'|'project'|'settings', id? }
export const ui = {
  tab: 'all', quickType: 'note', allExpanded: false, expanded: new Set(), limit: { notes: 100, tasks: 200 }, q: '', project: 'all', smart: 'open', view: 'list', tag: null, archive: false, sheet: null,
  dragging: false, renderPending: false, // glisser-déposer en cours : rendu de la liste différé
  settingsCat: 'general', settingsQ: '', hkRec: null, hkMsg: '', exportFiles: false,
  sel: { kind: null, ids: [], anchor: null }, selTags: false // sélection multiple (core/selection.js) ; champ des tags de la barre ouvert // paramètres : catégorie affichée (mémorisée sur cette machine), recherche en cours
};

export const STATUS_LABELS = [['todo', 'À faire'], ['doing', 'En cours'], ['done', 'Terminé']];
export const PRIO_LABELS = ['Aucune', 'Basse', 'Moyenne', 'Haute'];
