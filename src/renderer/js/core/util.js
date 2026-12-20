// Utilitaires purs (sans DOM) : utilisables dans le renderer ET dans les tests Node.
import { t } from '../i18n/index.js';
import './maintexts.js'; // messages du processus principal traduits par errMsg (relevé des clés)

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);

export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Chaîne tronquée à `max` caractères ; '' si ce n'est pas une chaîne. */
export const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

export function uid() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID().replace(/-/g, '').slice(0, 16);
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export const now = () => Date.now();

/** Message lisible d'une erreur, sans le préfixe technique ajouté par Electron aux erreurs IPC. */
/** Message d'une erreur, sans le préfixe ajouté par Electron aux erreurs IPC : tel quel (pour le reconnaître) ou traduit (pour l'afficher). */
export const rawErrMsg = e => String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
export const errMsg = e => t(rawErrMsg(e));
