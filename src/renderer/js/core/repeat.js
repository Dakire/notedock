import { isYmd, ymd } from './dates.js';
import { tn } from '../i18n/index.js';

/** Récurrence : { every: 'day'|'week'|'month'|'year', n: 1..99 } ou null. */
export const REPEAT_UNITS = ['day', 'week', 'month', 'year'];
export const REPEAT_LABELS = { day: 'jour', week: 'semaine', month: 'mois', year: 'an' };

export function cleanRepeat(r) {
  if (!r || typeof r !== 'object' || !REPEAT_UNITS.includes(r.every)) return null;
  const n = Number.isInteger(r.n) ? Math.min(99, Math.max(1, r.n)) : 1;
  return { every: r.every, n };
}

export const repeatLabel = r => {
  const c = cleanRepeat(r);
  if (!c) return '';
  const n = c.n;
  if (c.every === 'day') return tn(n, 'Chaque jour', 'Tous les {n} jours');
  if (c.every === 'week') return tn(n, 'Chaque semaine', 'Toutes les {n} semaines');
  if (c.every === 'month') return tn(n, 'Chaque mois', 'Tous les {n} mois');
  return tn(n, 'Chaque année', 'Tous les {n} ans');
};

/** Date suivante (YYYY-MM-DD). Fin de mois : le 31 janvier + 1 mois = 28/29 février (jamais de débordement). */
export function addRepeat(due, r) {
  const c = cleanRepeat(r);
  if (!c || !isYmd(due)) return null;
  const [y, m, d] = due.split('-').map(Number);
  if (c.every === 'day' || c.every === 'week') return ymd(new Date(y, m - 1, d + c.n * (c.every === 'week' ? 7 : 1)));
  const months = c.every === 'month' ? c.n : c.n * 12;
  const t = m - 1 + months, ty = y + Math.floor(t / 12), tm = ((t % 12) + 12) % 12;
  return ymd(new Date(ty, tm, Math.min(d, new Date(ty, tm + 1, 0).getDate())));
}

/** Prochaine échéance strictement après aujourd'hui (ne génère pas un arriéré si la tâche était très en retard). */
export function nextDue(due, r, today = new Date()) {
  let next = addRepeat(due, r);
  const day = ymd(today);
  for (let i = 0; next && next <= day && i < 1000; i++) next = addRepeat(next, r);
  return next;
}

const uncheck = s => s.replace(/^(\s*- \[)[xX](\] )/gm, '$1 $2');

/**
 * Change le statut d'une tâche. Terminer une tâche récurrente ne la clôt pas : l'échéance avance,
 * les sous-tâches sont décochées et le statut redevient « à faire ». Renvoie la nouvelle échéance si la tâche a été reconduite.
 */
export function setTaskStatus(t, status, now = Date.now(), today = new Date()) {
  if (status === 'done' && cleanRepeat(t.repeat)) {
    const base = isYmd(t.due) ? t.due : ymd(today);
    const next = nextDue(base, t.repeat, today);
    if (next) {
      if (Number.isFinite(t.remindAt)) {
        const days = Math.round((new Date(`${next}T00:00:00`) - new Date(`${base}T00:00:00`)) / 86400000);
        const d = new Date(t.remindAt); d.setDate(d.getDate() + days); t.remindAt = d.getTime(); t.remindFired = false;
      }
      t.due = next; t.status = 'todo'; t.completedAt = null; t.desc = uncheck(t.desc); t.updated = now;
      return next;
    }
  }
  t.status = status; t.completedAt = status === 'done' ? now : null; t.updated = now;
  return null;
}
