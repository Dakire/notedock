import { t, tk } from '../i18n/index.js';
// Raccourcis clavier : UNE seule table, utilisée à la fois pour traiter les touches (main.js) et pour la liste
// affichée dans les paramètres. Pur (sans DOM) : testable.

/**
 * `keys` : combinaisons au format « Ctrl+Maj+Z » (Ctrl, Alt, Maj ; touche = valeur de KeyboardEvent.key).
 * `where` : 'global' (système, géré par le processus principal), 'app' (panneau), 'card' (carte sélectionnée),
 * 'sheet' (fiche ouverte).
 */
export const SHORTCUTS = [
  { id: 'toggle', keys: ['Ctrl+Alt+N'], label: tk('Afficher / masquer NoteDock'), where: 'global' },
  { id: 'capture', keys: ['Ctrl+Alt+Q'], label: tk('Capture rapide'), where: 'global' },
  { id: 'new', keys: ['Ctrl+N'], label: tk('Nouvelle note / tâche'), where: 'app' },
  { id: 'search', keys: ['Ctrl+F'], label: tk('Rechercher (dans les paramètres : un réglage)'), where: 'app' },
  { id: 'settings', keys: ['Ctrl+,'], label: tk('Paramètres'), where: 'app' },
  { id: 'palette', keys: ['Ctrl+K'], label: tk('Palette de commandes (actions, notes, tâches)'), where: 'app' },
  { id: 'tab-all', keys: ['Ctrl+1'], label: tk('Onglet Tout'), where: 'app' },
  { id: 'tab-notes', keys: ['Ctrl+2'], label: tk('Onglet Notes'), where: 'app' },
  { id: 'tab-tasks', keys: ['Ctrl+3'], label: tk('Onglet Tâches'), where: 'app' },
  { id: 'undo', keys: ['Ctrl+Z'], label: tk('Annuler la dernière action de liste'), where: 'app' },
  { id: 'redo', keys: ['Ctrl+Maj+Z', 'Ctrl+Y'], label: tk('Rétablir'), where: 'app' },
  { id: 'open', keys: ['Entrée', 'Espace'], label: tk('Ouvrir la carte sélectionnée'), where: 'card' },
  { id: 'move-up', keys: ['Alt+↑'], label: tk('Monter la carte'), where: 'card' },
  { id: 'move-down', keys: ['Alt+↓'], label: tk('Descendre la carte'), where: 'card' },
  { id: 'archive', keys: ['E'], label: tk('Archiver / désarchiver la carte (ou la sélection)'), where: 'card' },
  { id: 'pin', keys: ['P'], label: tk('Épingler / désépingler la carte (note ou tâche)'), where: 'card' },
  { id: 'select', keys: ['X'], label: tk('Sélectionner / désélectionner la carte (Ctrl+clic, Maj+clic : plage)'), where: 'card' },
  { id: 'close-save', keys: ['Ctrl+Entrée'], label: tk('Enregistrer et fermer la fiche'), where: 'sheet' },
  { id: 'preview', keys: ['Ctrl+E'], label: tk('Aperçu mis en forme / retour à l’édition du texte'), where: 'sheet' },
  { id: 'fmt-bold', keys: ['Ctrl+B'], label: tk('Gras (dans le texte)'), where: 'sheet' },
  { id: 'fmt-italic', keys: ['Ctrl+I'], label: tk('Italique (dans le texte)'), where: 'sheet' },
  { id: 'fmt-underline', keys: ['Ctrl+U'], label: tk('Souligné (dans le texte)'), where: 'sheet' },
  { id: 'fmt-strike', keys: ['Ctrl+Maj+X'], label: tk('Barré (dans le texte)'), where: 'sheet' },
  { id: 'fmt-highlight', keys: ['Ctrl+Maj+H'], label: tk('Surligner (dans le texte)'), where: 'sheet' },
  { id: 'close', keys: ['Échap'], label: tk('Fermer / effacer la recherche'), where: 'app' }
];
// Libellés en français (clés) : t(s.label), t(WHERE_LABELS[w]) à l'affichage.
export const WHERE_LABELS = { global: tk('Partout (système)'), app: tk('Dans le panneau'), card: tk('Sur une carte sélectionnée'), sheet: tk('Dans une fiche') };

// Les combinaisons sont stockées avec les noms français des touches (« Ctrl+Maj+Z », « Entrée ») ; affichage traduit.
const KEY_WORDS = { Maj: tk('Maj'), Shift: tk('Maj'), 'Entrée': tk('Entrée'), Espace: tk('Espace'), Space: tk('Espace'), 'Échap': tk('Échap') };
/** Combinaison telle qu'affichée dans la langue choisie : « Ctrl+Maj+Z » -> « Ctrl+Shift+Z » en anglais. */
export const displayCombo = c => String(c || '').split('+').map(p => (KEY_WORDS[p] ? t(KEY_WORDS[p]) : p)).join('+');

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
  // Lettre : celle du clavier ; touche physique seulement si le clavier ne donne pas de lettre (Ctrl+Alt = AltGr : « € »).
  if (/^[a-z]$/.test(c.key) && !/^[a-z]$/.test(key)) return e.code === `Key${c.key.toUpperCase()}`;
  return key === c.key;
}

/** Mise en forme correspondant à l'événement ('bold', 'italic'…), ou null. Utilisé aussi par les post-it. */
export function formatFor(e, keymap = null) {
  for (const s of SHORTCUTS) if (s.id.startsWith('fmt-') && keysFor(s, keymap).some(k => comboMatches(e, k))) return s.id.slice(4);
  return null;
}

/* ---------- Raccourcis du panneau personnalisables (réglage `keymap` : { id: combinaison | '' }) ---------- */
// Entrée / Espace (ouvrir) et Échap (fermer) restent fixes ; les globaux ont leurs propres réglages (plus bas).
const FIXED = new Set(['open', 'close']);
export const editableShortcut = id => SHORTCUTS.some(s => s.id === id && s.where !== 'global' && !FIXED.has(id));
export const shortcutById = id => SHORTCUTS.find(s => s.id === id) || null;

/** Combinaisons en vigueur : celles du réglage si le raccourci est personnalisé ('' = désactivé), sinon celles d'origine. */
export function keysFor(s, keymap) {
  if (!s) return [];
  if (keymap && editableShortcut(s.id) && Object.prototype.hasOwnProperty.call(keymap, s.id)) return keymap[s.id] ? [keymap[s.id]] : [];
  return s.keys;
}

/** Identifiant du raccourci (hors raccourcis globaux) correspondant à l'événement, ou null. */
export function shortcutFor(e, keymap = null) {
  for (const s of SHORTCUTS) if (s.where !== 'global' && keysFor(s, keymap).some(k => comboMatches(e, k))) return s.id;
  return null;
}

// Format : « Ctrl+Alt+Maj+K » (dans cet ordre). Touches : lettre, chiffre, F1-F12, flèches, Entrée, , ; . - =
const APP_RE = /^(Ctrl\+)?(Alt\+)?(Maj\+)?([A-Z0-9]|F[1-9]|F1[0-2]|↑|↓|←|→|Entrée|[,;.=-])$/;
/** Combinaisons réservées au système ou à l'édition de texte. */
export const RESERVED = ['Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+A', 'Alt+F4', 'Ctrl+W'];

/**
 * Combinaison acceptable pour ce raccourci ? Dans le panneau et les fiches, Ctrl ou Alt est obligatoire (sauf F1-F12),
 * sinon la frappe dans un champ le déclencherait. Sur une carte, une touche seule suffit, mais pas Entrée ni une
 * flèche seule (ouverture, navigation).
 */
export function validAppCombo(c, where) {
  if (typeof c !== 'string' || c.length > 24) return false;
  const m = APP_RE.exec(c);
  if (!m) return false;
  const mod = !!(m[1] || m[2]), key = m[4];
  if (where === 'card') return mod || !/^(Entrée|↑|↓|←|→)$/.test(key);
  return mod || /^F\d/.test(key);
}

const ARROWS = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
/**
 * Combinaison tapée -> { combo } ou { error } ; null tant que seul un modificateur est enfoncé.
 * Lettres et chiffres : mêmes règles que les raccourcis globaux (AltGr, AZERTY).
 */
export function comboFromEvent(e, where) {
  if (['Control', 'Alt', 'Shift', 'Meta', 'AltGraph'].includes(e.key)) return null;
  const code = String(e.code || '');
  let key = null;
  if (/^[a-z]$/i.test(e.key || '')) key = e.key.toUpperCase();
  else if (/^Key[A-Z]$/.test(code)) key = code.slice(3);
  else if (/^(Digit|Numpad)\d$/.test(code)) key = code.slice(-1);
  else if (/^F([1-9]|1[0-2])$/.test(e.key || '')) key = e.key;
  else if (ARROWS[e.key]) key = ARROWS[e.key];
  else if (e.key === 'Enter') key = 'Entrée';
  else if (/^[,;.=-]$/.test(e.key || '')) key = e.key;
  if (!key) return { error: t('Touche non prise en charge : lettre, chiffre, F1 à F12, flèche, Entrée ou , ; . - =') };
  const combo = [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Maj' : '', key].filter(Boolean).join('+');
  if (!validAppCombo(combo, where)) {
    return { error: where === 'card' ? t('Entrée et les flèches seules sont réservées : ajoutez Ctrl, Alt ou Maj') : t('Ajoutez Ctrl ou Alt (sinon la frappe dans un champ le déclencherait)') };
  }
  return { combo };
}

const overlaps = (a, b) => a === b || a === 'app' || b === 'app';
/**
 * Conflit d'une combinaison pour le raccourci `id` : réservée, raccourci global, ou autre raccourci actif au même endroit
 * (le panneau recouvre cartes et fiches). Renvoie un message, ou '' sans conflit.
 */
export function shortcutConflict(id, combo, settings = {}) {
  if (!combo) return '';
  if (RESERVED.includes(combo)) return t('{combo} est réservé (copier, coller, fermer…)', { combo: displayCombo(combo) });
  for (const g of Object.keys(HOTKEY_DEFAULTS)) if (settings[g] && hotkeyLabel(settings[g]) === combo) return t('Déjà utilisé par le raccourci global « {nom} »', { nom: t(HOTKEY_LABELS[g]) });
  const me = shortcutById(id);
  const other = SHORTCUTS.find(s => s.id !== id && s.where !== 'global' && overlaps(s.where, me?.where) && keysFor(s, settings.keymap).includes(combo));
  return other ? t('Déjà utilisé par « {nom} »', { nom: t(other.label) }) : '';
}

/** Réglage `keymap` nettoyé : identifiants modifiables seulement, combinaisons valides ou '' (désactivé). */
export function cleanKeymap(v) {
  const out = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [id, c] of Object.entries(v)) {
    if (!editableShortcut(id)) continue;
    if (c === '' || validAppCombo(c, shortcutById(id).where)) out[id] = c;
  }
  return out;
}

/** Nouveau `keymap` après un changement : revenir à l'origine efface la personnalisation. */
export function setKeymap(keymap, id, combo) {
  const out = { ...(keymap || {}) };
  const s = shortcutById(id);
  if (combo === null || (s && s.keys.length === 1 && s.keys[0] === combo)) delete out[id];
  else out[id] = combo;
  return out;
}

/* ---------- Raccourcis globaux personnalisables ---------- */
// Format stocké : « Ctrl+Alt+N » (Ctrl, Alt, Shift dans cet ordre ; touche A-Z, 0-9, F1-F12, Space) ; '' = désactivé.
// Même règle que src/main/hotkeys.js (vérifié par un test commun).
const HOTKEY_RE = /^(Ctrl\+)?(Alt\+)?(Shift\+)?([A-Z0-9]|F[1-9]|F1[0-2]|Space)$/;
export const HOTKEY_DEFAULTS = Object.freeze({ hotkeyShow: 'Ctrl+Alt+N', hotkeyQuick: 'Ctrl+Alt+Q' });
export const HOTKEY_LABELS = { hotkeyShow: tk('Afficher / masquer NoteDock'), hotkeyQuick: tk('Capture rapide') };

/** Au moins Ctrl ou Alt ; pour une lettre, un chiffre ou Espace, au moins deux modificateurs. */
export function validHotkey(h) {
  if (h === '') return true;
  if (typeof h !== 'string' || h.length > 30) return false;
  const m = HOTKEY_RE.exec(h);
  if (!m || !(m[1] || m[2])) return false;
  return /^F\d/.test(m[4]) || [m[1], m[2], m[3]].filter(Boolean).length >= 2;
}

/**
 * Combinaison saisie au clavier -> { hotkey } ou { error } ; null tant que seul un modificateur est enfoncé.
 * Lettres : la lettre affichée par le clavier (e.key) quand c'est une lettre simple, sinon la touche physique
 * (Ctrl+Alt = AltGr sous Windows : e.key vaut « € » pour E). Chiffres : la touche physique (AZERTY).
 */
export function hotkeyFromEvent(e) {
  if (['Control', 'Alt', 'Shift', 'Meta', 'AltGraph'].includes(e.key)) return null;
  const code = String(e.code || '');
  let key = null;
  if (/^[a-z]$/i.test(e.key || '')) key = e.key.toUpperCase();
  else if (/^Key[A-Z]$/.test(code)) key = code.slice(3);
  else if (/^(Digit|Numpad)\d$/.test(code)) key = code.slice(-1);
  else if (/^F([1-9]|1[0-2])$/.test(e.key || '')) key = e.key;
  else if (e.key === ' ' || code === 'Space') key = 'Space';
  if (!key) return { error: t('Touche non prise en charge : lettre, chiffre, F1 à F12 ou Espace') };
  const h = [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', key].filter(Boolean).join('+');
  if (!validHotkey(h)) return { error: t('Ajoutez des touches : au moins deux parmi Ctrl, Alt, Maj (ou Ctrl / Alt avec F1 à F12)') };
  return { hotkey: h };
}

/** Libellé au format des raccourcis du panneau : « Ctrl+Maj+K », « Ctrl+Alt+Espace » ; « Désactivé » (traduit) si vide. Afficher avec displayCombo. */
export const hotkeyLabel = h => (h ? h.replace('Shift', 'Maj').replace('Space', 'Espace') : t('Désactivé'));

/**
 * Conflit avec l'autre raccourci global ou avec un raccourci du panneau (qui ne marcherait plus dans NoteDock).
 * `settings` : réglages actuels ; `key` : 'hotkeyShow' | 'hotkeyQuick'. Renvoie un message, ou '' sans conflit.
 */
export function hotkeyConflict(h, key, settings) {
  if (!h) return '';
  for (const other of Object.keys(HOTKEY_DEFAULTS)) if (other !== key && settings[other] === h) return t('Déjà utilisé par « {nom} »', { nom: t(HOTKEY_LABELS[other]) });
  const same = SHORTCUTS.find(s => s.where !== 'global' && keysFor(s, settings.keymap).some(k => k === hotkeyLabel(h)));
  return same ? t('Déjà utilisé dans NoteDock : « {nom} »', { nom: t(same.label) }) : '';
}
