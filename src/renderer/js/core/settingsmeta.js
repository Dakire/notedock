// Structure des paramètres (pure) : catégories, réglages rangés par catégorie, recherche, valeurs par défaut.
import { DEFAULT_SETTINGS } from './schema.js';
import { hotkeyLabel, displayCombo } from './keys.js';
import { t, tk } from '../i18n/index.js';

/** [id, libellé] dans l'ordre de la navigation. */
// Libellés en français (clés de traduction) : passer par catLabel / choiceLabel pour l'affichage.
export const CATS = [
  ['general', tk('Général')], ['appearance', tk('Apparence')], ['window', tk('Fenêtre & dock')], ['items', tk('Notes & tâches')],
  ['reminders', tk('Rappels')], ['google', 'Google'], ['data', tk('Données & sauvegardes')], ['shortcuts', tk('Raccourcis')], ['about', tk('À propos')]
];
export const CAT_IDS = CATS.map(c => c[0]);
export const catLabel = id => t((CATS.find(c => c[0] === id) || CATS[0])[1]);

/** Réglages remis à leur valeur par défaut par « Rétablir » (les autres catégories n'ont que des actions). */
export const CAT_KEYS = {
  general: ['openAtLogin', 'autoUpdate'],
  appearance: ['theme', 'accent', 'density', 'fontSize', 'motion'], // la langue n'est jamais « rétablie »
  window: ['dock', 'width', 'alwaysOnTop', 'autoHide', 'reserveSpace'],
  items: ['noteColumns', 'taskSort'],
  reminders: ['reminders'],
  data: ['trashDays'],
  shortcuts: ['hotkeyShow', 'hotkeyQuick', 'keymap']
};

/** Libellés des valeurs (pour « Par défaut : … » et les contrôles segmentés). */
export const CHOICES = {
  theme: [['system', tk('Système')], ['light', tk('Clair')], ['dark', tk('Sombre')]],
  density: [['comfortable', tk('Confortable')], ['compact', tk('Compact')]],
  fontSize: [['sm', tk('Petit')], ['md', tk('Normal')], ['lg', tk('Grand')]],
  dock: [['left', tk('Gauche')], ['float', tk('Flottante')], ['right', tk('Droite')]],
  noteColumns: [[2, tk('Deux colonnes')], [1, tk('Une colonne')]],
  taskSort: [['manual', tk('Manuel (glisser-déposer)')], ['smart', tk('Priorité puis échéance')]],
  trashDays: [[0, tk('Jamais')], [7, tk('7 jours')], [30, tk('30 jours')], [90, tk('90 jours')]]
};
/** Choix traduits : [[valeur, libellé]]. */
export const choices = key => CHOICES[key].map(([v, l]) => [v, t(l)]);
const ACCENTS = { yellow: tk('jaune'), blue: tk('bleu'), green: tk('vert'), pink: tk('rose'), purple: tk('violet'), gray: tk('gris') };
export const accentLabel = c => (ACCENTS[c] ? t(ACCENTS[c]) : c);

/** Valeur par défaut lisible d'un réglage. */
export function defaultLabel(key) {
  const d = DEFAULT_SETTINGS[key];
  if (key === 'accent') return accentLabel(d);
  if (key === 'width') return `${d} px`;
  if (key.startsWith('hotkey')) return displayCombo(hotkeyLabel(d));
  if (key === 'keymap') return t('raccourcis d’origine');
  if (CHOICES[key]) return t((CHOICES[key].find(([v]) => v === d) || [d, String(d)])[1]);
  if (typeof d === 'boolean') return d ? t('activé') : t('désactivé');
  return String(d);
}

/** Réglages de la catégorie qui diffèrent de leur valeur par défaut : { clé: défaut }. */
export function resetPatch(settings, cat) {
  const out = {};
  for (const k of CAT_KEYS[cat] || []) {
    if (k === 'keymap') { if (Object.keys(settings.keymap || {}).length) out.keymap = {}; continue; } // objet : comparé par contenu
    if (settings[k] !== DEFAULT_SETTINGS[k]) out[k] = DEFAULT_SETTINGS[k];
  }
  return out;
}

/** Texte de recherche normalisé : minuscules, sans accents ni ponctuation superflue. */
export const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’'«»]/g, ' ');
/** Tous les mots de la requête doivent apparaître (dans n'importe quel ordre). */
export function matchSetting(text, q) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = norm(text);
  return words.every(w => hay.includes(w));
}

/** Catégorie valide (mémorisée d'une session à l'autre) ; sinon la première. */
export const validCat = c => (CAT_IDS.includes(c) ? c : CAT_IDS[0]);
