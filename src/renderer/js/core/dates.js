import { t, locale } from '../i18n/index.js';
const pad = n => String(n).padStart(2, '0');

/** Date locale -> 'YYYY-MM-DD'. */
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** Vrai pour une date calendaire réelle au format YYYY-MM-DD (refuse 2026-02-31). */
export function isYmd(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

/** Libellé + classe d'urgence d'une échéance. `today` est injectable pour les tests. */
export function dueInfo(due, today = new Date()) {
  if (!due) return null;
  const day = ymd(today);
  const label = due === day ? t('Aujourd’hui')
    : due === ymd(addDays(today, 1)) ? t('Demain')
    : new Date(due + 'T00:00:00').toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
  return { label, cls: due < day ? 'late' : due === day ? 'today' : '' };
}
