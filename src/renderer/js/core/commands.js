// Palette de commandes (Ctrl+K) : table des commandes et classement des résultats (pur, sans DOM).
import { norm, CATS } from './settingsmeta.js';
import { SHORTCUTS } from './keys.js';
import { t, tk, getLang } from '../i18n/index.js';

const keysOf = id => (SHORTCUTS.find(s => s.id === id)?.keys || [])[0] || '';

/** `id` : action exécutée par main.js ; `words` : synonymes pour la recherche ; `keys` : raccourci affiché. */
export const COMMANDS = [
  { id: 'new-note', label: tk('Nouvelle note'), words: tk('créer ajouter') },
  { id: 'new-task', label: tk('Nouvelle tâche'), words: tk('créer ajouter todo') },
  { id: 'search', label: tk('Rechercher'), words: tk('chercher filtrer trouver'), keys: keysOf('search') },
  { id: 'tab-all', label: tk('Afficher : Tout'), words: tk('onglet page'), keys: keysOf('tab-all') },
  { id: 'tab-notes', label: tk('Afficher : Notes'), words: tk('onglet'), keys: keysOf('tab-notes') },
  { id: 'tab-tasks', label: tk('Afficher : Tâches'), words: tk('onglet'), keys: keysOf('tab-tasks') },
  { id: 'notes-archive', label: tk('Afficher : notes archivées'), words: tk('archive') },
  { id: 'tasks-archive', label: tk('Afficher : tâches archivées'), words: tk('archive') },
  { id: 'tasks-today', label: tk('Afficher : tâches d’aujourd’hui'), words: tk('échéance jour') },
  { id: 'board', label: tk('Basculer la vue Kanban / liste'), words: tk('tableau colonnes') },
  { id: 'agenda', label: tk('Agenda des 7 prochains jours'), words: tk('semaine calendrier planning prévu échéances rappels') },
  { id: 'undo', label: tk('Annuler la dernière action'), words: tk('défaire'), keys: keysOf('undo') },
  { id: 'redo', label: tk('Rétablir'), words: tk('refaire'), keys: keysOf('redo') },
  { id: 'trash', label: tk('Ouvrir la corbeille'), words: tk('supprimées restaurer') },
  { id: 'templates', label: tk('Gérer les modèles'), words: tk('template') },
  { id: 'theme-light', label: tk('Thème clair'), words: tk('apparence jour') },
  { id: 'theme-dark', label: tk('Thème sombre'), words: tk('apparence nuit') },
  { id: 'theme-system', label: tk('Thème du système'), words: tk('apparence auto') },
  { id: 'dock-left', label: tk('Ancrer à gauche'), words: tk('fenêtre position bord') },
  { id: 'dock-right', label: tk('Ancrer à droite'), words: tk('fenêtre position bord') },
  { id: 'dock-float', label: tk('Fenêtre flottante'), words: tk('fenêtre position libre') },
  { id: 'next-display', label: tk('Envoyer le panneau sur l’écran suivant'), words: tk('fenêtre moniteur écran déplacer multi') },
  { id: 'on-top', label: tk('Toujours au premier plan (activer / désactiver)'), words: tk('épingler fenêtre dessus') },
  { id: 'sync', label: tk('Synchroniser Google maintenant'), words: tk('tasks drive agenda') },
  { id: 'export', label: tk('Exporter les données'), words: tk('sauvegarde json zip') },
  { id: 'import-files', label: tk('Importer des fichiers…'), words: tk('md txt keep zip json') },
  { id: 'hide', label: tk('Masquer NoteDock'), words: tk('cacher réduire') },
  { id: 'settings', label: tk('Paramètres'), words: tk('réglages préférences options'), keys: keysOf('settings') },
  ...CATS.map(([id, l]) => ({ id: `settings:${id}`, label: l, settingsCat: true, words: tk('réglages') }))
];

/**
 * Table traduite dans la langue choisie. Les synonymes gardent aussi le français : une recherche en français trouve
 * toujours la commande.
 */
export function commands() {
  const fr = getLang() === 'fr';
  return COMMANDS.map(c => {
    const label = c.settingsCat ? t('Paramètres : {cat}', { cat: t(c.label) }) : t(c.label);
    const frLabel = c.settingsCat ? `Paramètres : ${c.label}` : c.label;
    return { ...c, label, words: fr ? c.words : `${t(c.words)} ${c.words} ${frLabel}` };
  });
}

/**
 * Commandes correspondant à la requête : tous les mots doivent apparaître (libellé ou synonymes) ; les libellés qui
 * COMMENCENT par la requête passent devant, puis ceux dont un mot commence par elle ; sinon l'ordre de la table.
 * Requête vide : toutes les commandes.
 */
export function rankCommands(q, list = commands()) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return list.slice();
  const nq = words.join(' ');
  const scored = [];
  list.forEach((c, i) => {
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
    ...state.notes.map(n => ({ kind: 'note', id: n.id, title: n.title || (n.locked ? t('Note verrouillée') : n.body.split('\n')[0].slice(0, 60)) || t('Note sans titre'), text: n.locked ? '' : n.body, archived: n.archived, done: false })),
    ...state.tasks.map(x => ({ kind: 'task', id: x.id, title: x.title || t('Tâche sans titre'), text: x.desc, archived: !!x.archived, done: x.status === 'done' }))
  ];
  const inTitle = [], inText = [];
  for (const it of all) {
    const nt = norm(it.title);
    if (words.every(w => nt.includes(w))) inTitle.push(it);
    else if (it.text && words.every(w => norm(`${it.title} ${it.text.slice(0, 4000)}`).includes(w))) inText.push(it); // début du texte seulement : frappe fluide
  }
  const later = it => Number(it.archived || it.done);
  return [...inTitle.sort((a, b) => later(a) - later(b)), ...inText.sort((a, b) => later(a) - later(b))].slice(0, limit)
    .map(({ kind, id, title, archived, done }) => ({ kind, id, title, archived, done }));
}
