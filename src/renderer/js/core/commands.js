// Palette de commandes (Ctrl+K) : table des commandes et classement des résultats (pur, sans DOM).
import { norm, CATS } from './settingsmeta.js';
import { SHORTCUTS } from './keys.js';

const keysOf = id => (SHORTCUTS.find(s => s.id === id)?.keys || [])[0] || '';

/** `id` : action exécutée par main.js ; `words` : synonymes pour la recherche ; `keys` : raccourci affiché. */
export const COMMANDS = [
  { id: 'new-note', label: 'Nouvelle note', words: 'créer ajouter' },
  { id: 'new-task', label: 'Nouvelle tâche', words: 'créer ajouter todo' },
  { id: 'search', label: 'Rechercher', words: 'chercher filtrer trouver', keys: keysOf('search') },
  { id: 'tab-all', label: 'Afficher : Tout', words: 'onglet page', keys: keysOf('tab-all') },
  { id: 'tab-notes', label: 'Afficher : Notes', words: 'onglet', keys: keysOf('tab-notes') },
  { id: 'tab-tasks', label: 'Afficher : Tâches', words: 'onglet', keys: keysOf('tab-tasks') },
  { id: 'notes-archive', label: 'Afficher : notes archivées', words: 'archive' },
  { id: 'tasks-archive', label: 'Afficher : tâches archivées', words: 'archive' },
  { id: 'tasks-today', label: 'Afficher : tâches d’aujourd’hui', words: 'échéance jour' },
  { id: 'board', label: 'Basculer la vue Kanban / liste', words: 'tableau colonnes' },
  { id: 'agenda', label: 'Agenda des 7 prochains jours', words: 'semaine calendrier planning prévu échéances rappels' },
  { id: 'undo', label: 'Annuler la dernière action', words: 'défaire', keys: keysOf('undo') },
  { id: 'redo', label: 'Rétablir', words: 'refaire', keys: keysOf('redo') },
  { id: 'trash', label: 'Ouvrir la corbeille', words: 'supprimées restaurer' },
  { id: 'templates', label: 'Gérer les modèles', words: 'template' },
  { id: 'theme-light', label: 'Thème clair', words: 'apparence jour' },
  { id: 'theme-dark', label: 'Thème sombre', words: 'apparence nuit' },
  { id: 'theme-system', label: 'Thème du système', words: 'apparence auto' },
  { id: 'dock-left', label: 'Ancrer à gauche', words: 'fenêtre position bord' },
  { id: 'dock-right', label: 'Ancrer à droite', words: 'fenêtre position bord' },
  { id: 'dock-float', label: 'Fenêtre flottante', words: 'fenêtre position libre' },
  { id: 'next-display', label: 'Envoyer le panneau sur l’écran suivant', words: 'fenêtre moniteur écran déplacer multi' },
  { id: 'on-top', label: 'Toujours au premier plan (activer / désactiver)', words: 'épingler fenêtre dessus' },
  { id: 'sync', label: 'Synchroniser Google maintenant', words: 'tasks drive agenda' },
  { id: 'export', label: 'Exporter les données', words: 'sauvegarde json zip' },
  { id: 'import-files', label: 'Importer des fichiers…', words: 'md txt keep zip json' },
  { id: 'hide', label: 'Masquer NoteDock', words: 'cacher réduire' },
  { id: 'settings', label: 'Paramètres', words: 'réglages préférences options', keys: keysOf('settings') },
  ...CATS.map(([id, l]) => ({ id: `settings:${id}`, label: `Paramètres : ${l}`, words: 'réglages' }))
];

/**
 * Commandes correspondant à la requête : tous les mots doivent apparaître (libellé ou synonymes) ; les libellés qui
 * COMMENCENT par la requête passent devant, puis ceux dont un mot commence par elle ; sinon l'ordre de la table.
 * Requête vide : toutes les commandes.
 */
export function rankCommands(q, commands = COMMANDS) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return commands.slice();
  const nq = words.join(' ');
  const scored = [];
  commands.forEach((c, i) => {
    const label = norm(c.label), hay = `${label} ${norm(c.words || '')}`;
    if (!words.every(w => hay.includes(w))) return;
    const score = label.startsWith(nq) ? 0 : label.split(/[\s:]+/).some(w => w.startsWith(words[0])) ? 1 : 2;
    scored.push([score, i, c]);
  });
  return scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
}

/**
 * Notes et tâches dont le TITRE contient tous les mots de la requête (puis, s'il en manque, le texte) ; notes
 * verrouillées : titre seulement. Les éléments archivés viennent après les autres. `limit` résultats au plus.
 */
export function findItems(state, q, limit = 8) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const all = [ // note verrouillée : rien de son corps chiffré (ni texte, ni titre de repli)
    ...state.notes.map(n => ({ kind: 'note', id: n.id, title: n.title || (n.locked ? 'Note verrouillée' : n.body.split('\n')[0].slice(0, 60)) || 'Note sans titre', text: n.locked ? '' : n.body, archived: n.archived, done: false })),
    ...state.tasks.map(t => ({ kind: 'task', id: t.id, title: t.title || 'Tâche sans titre', text: t.desc, archived: !!t.archived, done: t.status === 'done' }))
  ];
  const inTitle = [], inText = [];
  for (const it of all) {
    const t = norm(it.title);
    if (words.every(w => t.includes(w))) inTitle.push(it);
    else if (it.text && words.every(w => norm(`${it.title} ${it.text.slice(0, 4000)}`).includes(w))) inText.push(it); // début du texte seulement : frappe fluide
  }
  const later = it => Number(it.archived || it.done);
  return [...inTitle.sort((a, b) => later(a) - later(b)), ...inText.sort((a, b) => later(a) - later(b))].slice(0, limit)
    .map(({ kind, id, title, archived, done }) => ({ kind, id, title, archived, done }));
}
