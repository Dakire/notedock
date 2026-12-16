// Raccourcis clavier : UNE seule table, utilisée à la fois pour traiter les touches (main.js) et pour la liste
// affichée dans les paramètres. Pur (sans DOM) : testable.

/**
 * `keys` : combinaisons au format « Ctrl+Maj+Z » (Ctrl, Alt, Maj ; touche = valeur de KeyboardEvent.key).
 * `where` : 'global' (système, géré par le processus principal), 'app' (panneau), 'card' (carte sélectionnée),
 * 'sheet' (fiche ouverte).
 */
export const SHORTCUTS = [
  { id: 'toggle', keys: ['Ctrl+Alt+N'], label: 'Afficher / masquer NoteDock', where: 'global' },
  { id: 'capture', keys: ['Ctrl+Alt+Q'], label: 'Capture rapide', where: 'global' },
  { id: 'new', keys: ['Ctrl+N'], label: 'Nouvelle note / tâche', where: 'app' },
  { id: 'search', keys: ['Ctrl+F'], label: 'Rechercher (dans les paramètres : un réglage)', where: 'app' },
  { id: 'settings', keys: ['Ctrl+,'], label: 'Paramètres', where: 'app' },
  { id: 'tab-all', keys: ['Ctrl+1'], label: 'Onglet Tout', where: 'app' },
  { id: 'tab-notes', keys: ['Ctrl+2'], label: 'Onglet Notes', where: 'app' },
  { id: 'tab-tasks', keys: ['Ctrl+3'], label: 'Onglet Tâches', where: 'app' },
  { id: 'undo', keys: ['Ctrl+Z'], label: 'Annuler la dernière action de liste', where: 'app' },
  { id: 'redo', keys: ['Ctrl+Maj+Z', 'Ctrl+Y'], label: 'Rétablir', where: 'app' },
  { id: 'open', keys: ['Entrée', 'Espace'], label: 'Ouvrir la carte sélectionnée', where: 'card' },
  { id: 'move-up', keys: ['Alt+↑'], label: 'Monter la carte', where: 'card' },
  { id: 'move-down', keys: ['Alt+↓'], label: 'Descendre la carte', where: 'card' },
  { id: 'close-save', keys: ['Ctrl+Entrée'], label: 'Fermer l’éditeur', where: 'sheet' },
  { id: 'close', keys: ['Échap'], label: 'Fermer / effacer la recherche', where: 'app' }
];
export const WHERE_LABELS = { global: 'Partout (système)', app: 'Dans le panneau', card: 'Sur une carte sélectionnée', sheet: 'Dans une fiche' };

const KEY_NAMES = { 'entrée': 'Enter', espace: ' ', 'échap': 'Escape', '↑': 'ArrowUp', '↓': 'ArrowDown', '←': 'ArrowLeft', '→': 'ArrowRight' };
/** « Ctrl+Maj+Z » -> { ctrl, alt, shift, key } (touche en minuscules). */
export function parseCombo(combo) {
  const parts = combo.split('+');
  const raw = parts.pop() || '+'; // « Ctrl++ » : la touche est « + »
  const mods = parts.map(p => p.toLowerCase());
  const k = KEY_NAMES[raw.toLowerCase()] || raw;
  return { ctrl: mods.includes('ctrl'), alt: mods.includes('alt'), shift: mods.includes('maj'), key: k.toLowerCase() };
}

/** L'événement clavier correspond-il à la combinaison ? (Cmd vaut Ctrl sous macOS.) */
export function comboMatches(e, combo) {
  const c = parseCombo(combo);
  const ctrl = !!(e.ctrlKey || e.metaKey);
  if (ctrl !== c.ctrl || !!e.altKey !== c.alt) return false;
  const key = String(e.key || '').toLowerCase();
  // Chiffres : sur un clavier AZERTY, Ctrl+1 donne e.key « & » ; on regarde la touche physique (e.code).
  if (/^\d$/.test(c.key)) return e.code === `Digit${c.key}` || e.code === `Numpad${c.key}` || key === c.key;
  // La virgule ne dépend pas de Maj sur tous les claviers : Maj ne compte que pour les lettres et les touches nommées.
  if (/^[a-z]$|^(enter|escape|arrow| )/.test(c.key) && !!e.shiftKey !== c.shift) return false;
  return key === c.key;
}

/** Identifiant du raccourci (hors raccourcis globaux) correspondant à l'événement, ou null. */
export function shortcutFor(e) {
  for (const s of SHORTCUTS) if (s.where !== 'global' && s.keys.some(k => comboMatches(e, k))) return s.id;
  return null;
}
