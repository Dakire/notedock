// Structure des paramètres (pure) : catégories, réglages rangés par catégorie, recherche, valeurs par défaut.
import { DEFAULT_SETTINGS } from './schema.js';
import { hotkeyLabel } from './keys.js';

/** [id, libellé] dans l'ordre de la navigation. */
export const CATS = [
  ['general', 'Général'], ['appearance', 'Apparence'], ['window', 'Fenêtre & dock'], ['items', 'Notes & tâches'],
  ['reminders', 'Rappels'], ['google', 'Google'], ['data', 'Données & sauvegardes'], ['shortcuts', 'Raccourcis'], ['about', 'À propos']
];
export const CAT_IDS = CATS.map(c => c[0]);
export const catLabel = id => (CATS.find(c => c[0] === id) || CATS[0])[1];

/** Réglages remis à leur valeur par défaut par « Rétablir » (les autres catégories n'ont que des actions). */
export const CAT_KEYS = {
  general: ['openAtLogin', 'autoUpdate'],
  appearance: ['theme', 'accent', 'density', 'fontSize'],
  window: ['dock', 'width', 'alwaysOnTop', 'autoHide', 'reserveSpace'],
  items: ['taskSort'],
  reminders: ['reminders'],
  data: ['trashDays'],
  shortcuts: ['hotkeyShow', 'hotkeyQuick', 'keymap']
};

/** Libellés des valeurs (pour « Par défaut : … » et les contrôles segmentés). */
export const CHOICES = {
  theme: [['system', 'Système'], ['light', 'Clair'], ['dark', 'Sombre']],
  density: [['comfortable', 'Confortable'], ['compact', 'Compact']],
  fontSize: [['sm', 'Petit'], ['md', 'Normal'], ['lg', 'Grand']],
  dock: [['left', 'Gauche'], ['float', 'Flottante'], ['right', 'Droite']],
  taskSort: [['manual', 'Manuel (glisser-déposer)'], ['smart', 'Priorité puis échéance']],
  trashDays: [[0, 'Jamais'], [7, '7 jours'], [30, '30 jours'], [90, '90 jours']]
};
const ACCENTS = { yellow: 'jaune', blue: 'bleu', green: 'vert', pink: 'rose', purple: 'violet', gray: 'gris' };
export const accentLabel = c => ACCENTS[c] || c;

/** Valeur par défaut lisible d'un réglage. */
export function defaultLabel(key) {
  const d = DEFAULT_SETTINGS[key];
  if (key === 'accent') return accentLabel(d);
  if (key === 'width') return `${d} px`;
  if (key.startsWith('hotkey')) return hotkeyLabel(d);
  if (key === 'keymap') return 'raccourcis d’origine';
  if (CHOICES[key]) return (CHOICES[key].find(([v]) => v === d) || [d, String(d)])[1];
  if (typeof d === 'boolean') return d ? 'activé' : 'désactivé';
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
  const t = norm(text);
  return words.every(w => t.includes(w));
}

/** Catégorie valide (mémorisée d'une session à l'autre) ; sinon la première. */
export const validCat = c => (CAT_IDS.includes(c) ? c : CAT_IDS[0]);
