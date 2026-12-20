import { t, tk } from '../i18n/index.js';
// Messages d'erreur Google lisibles par l'utilisateur (pur). Le message technique reste dans le journal.

const RULES = [
  [/réseau|network|fetch failed|ENOTFOUND|ECONNRE|ETIMEDOUT|délai dépassé/i, tk('Pas de connexion à Google : nouvel essai automatique')],
  [/invalid_grant|token.*(expired|revoked)|jeton.*(expiré|révoqué)|reconnect/i, tk('Session Google expirée : reconnectez-vous dans Paramètres › Google')],
  [/\b401\b/, tk('Session Google expirée : reconnectez-vous dans Paramètres › Google')],
  [/has not been used|is disabled|accessNotConfigured|SERVICE_DISABLED/i, tk('API non activée dans votre projet Google Cloud (voir le guide de configuration)')],
  [/insufficient.*scope|insufficientPermissions|\b403\b/i, tk('Autorisation manquante : cliquez sur « Autoriser » dans Paramètres › Google')],
  [/\b429\b|quota|rate ?limit/i, tk('Limite de requêtes Google atteinte : nouvel essai plus tard')],
  [/\b5\d\d\b/, tk('Google est momentanément indisponible : nouvel essai automatique')]
];

/** Message court et utile pour l'utilisateur ; sinon le message d'origine (déjà lisible). */
export function googleErrorText(msg) {
  const s = String(msg || '');
  for (const [re, text] of RULES) if (re.test(s)) return t(text);
  return s ? t(s) : t('Erreur inconnue'); // message fixe du processus principal : traduit
}
