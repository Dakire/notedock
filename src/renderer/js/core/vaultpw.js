import { t } from '../i18n/index.js';
// Notes verrouillées : règles des mots de passe (pur). Le chiffrement lui-même reste dans le processus principal.
export const PW_MIN = 8, PW_MAX = 256;

/** Nouveau mot de passe + confirmation : message d'erreur, ou '' s'il est acceptable. */
export function newPasswordError(next, confirm) {
  if (typeof next !== 'string' || next.length < PW_MIN) return t('{n} caractères minimum.', { n: PW_MIN });
  if (next.length > PW_MAX) return t('{n} caractères maximum.', { n: PW_MAX });
  if (next !== confirm) return t('Les deux mots de passe ne correspondent pas.');
  return '';
}

/** Changement : mot de passe actuel requis, nouveau différent de l'actuel, puis mêmes règles qu'au verrouillage. */
export function passwordChangeError(current, next, confirm) {
  if (typeof current !== 'string' || !current) return t('Saisissez le mot de passe actuel.');
  const e = newPasswordError(next, confirm);
  if (e) return e;
  if (next.normalize('NFKC') === current.normalize('NFKC')) return t('Le nouveau mot de passe est identique à l’actuel.');
  return '';
}
