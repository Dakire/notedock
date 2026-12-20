import en from './en.js';
import es from './es.js';
import de from './de.js';
import pt from './pt.js';
import it from './it.js';
import nl from './nl.js';
import pl from './pl.js';
import ru from './ru.js';

/*
 * Traductions de l'interface. Le texte français du code source sert de clé : t('Nouvelle note') renvoie la traduction
 * dans la langue choisie, ou le français s'il en manque une (jamais une clé technique à l'écran).
 * - t(clé, { n: 3 }) remplace {n} ;
 * - tn(n, 'forme singulier', 'forme pluriel') choisit la forme selon les règles de pluriel de la langue (Intl.PluralRules) ;
 *   la traduction est alors un objet { one, few, many, other } (seules les formes utiles à la langue) ;
 * - tk('…') ne traduit rien : il marque un texte gardé dans une constante pour la vérification des clés (test lot0221),
 *   traduit plus tard par t(variable).
 * Les clés manquantes sont détectées par le test, pas à l'exécution.
 */
export const LANGS = Object.freeze([
  { id: 'fr', name: 'Français' }, { id: 'en', name: 'English' }, { id: 'es', name: 'Español' }, { id: 'de', name: 'Deutsch' },
  { id: 'pt', name: 'Português' }, { id: 'it', name: 'Italiano' }, { id: 'nl', name: 'Nederlands' }, { id: 'pl', name: 'Polski' },
  { id: 'ru', name: 'Русский' }
]);
export const LANG_IDS = Object.freeze(LANGS.map(l => l.id));
export const DICTS = Object.freeze({ fr: null, en, es, de, pt, it, nl, pl, ru });
/** Région par défaut de chaque langue pour les dates, quand celle du système ne correspond pas. */
const REGION = { fr: 'fr-FR', en: 'en-US', es: 'es-ES', de: 'de-DE', pt: 'pt-BR', it: 'it-IT', nl: 'nl-NL', pl: 'pl-PL', ru: 'ru-RU' };

let lang = 'fr';
let dict = null;
let rules = new Intl.PluralRules('fr');
const subs = new Set();

const sysLangs = () => (typeof navigator !== 'undefined' ? [...(navigator.languages || []), navigator.language].filter(Boolean) : []);
const base = tag => String(tag || '').toLowerCase().split(/[-_]/)[0];

/** Langue d'un nouveau profil : la première langue du système qui est traduite, sinon l'anglais. */
export function detectLang(list = sysLangs()) {
  for (const tag of list) { const b = base(tag); if (LANG_IDS.includes(b)) return b; }
  return 'en';
}

export const getLang = () => lang;
/** Change la langue (identifiant inconnu : français). Prévient les abonnés si elle a changé. */
export function setLang(id) {
  const next = LANG_IDS.includes(id) ? id : 'fr';
  if (next === lang) return false;
  lang = next; dict = DICTS[next]; rules = new Intl.PluralRules(next);
  subs.forEach(f => f(next));
  return true;
}
export const onLang = fn => subs.add(fn);

/** Code régional pour Intl (dates) : celui du système s'il est de la même langue (en-GB, pt-PT…), sinon le défaut. */
export function locale() {
  const sys = sysLangs().find(tag => base(tag) === lang);
  try { if (sys) return Intl.getCanonicalLocales(sys)[0]; } catch { /* code système invalide : défaut */ }
  return REGION[lang];
}

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m)) : s);

export function t(key, vars) {
  const v = dict ? dict[key] : null;
  return fill(typeof v === 'string' && v ? v : key, vars);
}

export function tn(n, one, other, vars) {
  const all = { n, ...vars };
  const cat = rules.select(n);
  const v = dict ? dict[`${one}|${other}`] : null;
  if (v && typeof v === 'object') return fill(v[cat] || v.other || other, all);
  // Français (ou traduction manquante) : règle française, 0 et 1 au singulier.
  return fill((dict ? new Intl.PluralRules('fr').select(n) : cat) === 'one' ? one : other, all);
}

export const tk = s => s;
