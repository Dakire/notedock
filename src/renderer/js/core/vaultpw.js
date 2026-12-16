// Notes verrouillées : règles des mots de passe (pur). Le chiffrement lui-même reste dans le processus principal.
export const PW_MIN = 8, PW_MAX = 256;

/** Nouveau mot de passe + confirmation : message d'erreur, ou '' s'il est acceptable. */
export function newPasswordError(next, confirm) {
  if (typeof next !== 'string' || next.length < PW_MIN) return `${PW_MIN} caractères minimum.`;
  if (next.length > PW_MAX) return `${PW_MAX} caractères maximum.`;
  if (next !== confirm) return 'Les deux mots de passe ne correspondent pas.';
  return '';
}

/** Changement : mot de passe actuel requis, nouveau différent de l'actuel, puis mêmes règles qu'au verrouillage. */
export function passwordChangeError(current, next, confirm) {
  if (typeof current !== 'string' || !current) return 'Saisissez le mot de passe actuel.';
  const e = newPasswordError(next, confirm);
  if (e) return e;
  if (next.normalize('NFKC') === current.normalize('NFKC')) return 'Le nouveau mot de passe est identique à l’actuel.';
  return '';
}
