import { ymd } from './dates.js';
import { t, tn } from '../i18n/index.js';

export const REMIND_HOUR = 9;

/** Tâches ouvertes en retard ou dues aujourd'hui. */
export function dueSummary(tasks, today = new Date()) {
  const day = ymd(today);
  const open = tasks.filter(t => t.status !== 'done' && t.due && t.due <= day);
  const late = open.filter(t => t.due < day), now = open.filter(t => t.due === day);
  return { late: late.length, today: now.length, titles: [...late, ...now].map(x => x.title.trim() || t('(sans titre)')) };
}

/** Un seul rappel par jour, à partir de 9 h, seulement s'il y a quelque chose à signaler. */
export const shouldRemind = (settings, summary, now = new Date()) =>
  !!settings.reminders && settings.remindedDay !== ymd(now) && now.getHours() >= REMIND_HOUR && summary.titles.length > 0;

export function reminderText(summary) {
  const n = summary.titles.length;
  const parts = [summary.today && t('{n} pour aujourd’hui', { n: summary.today }), summary.late && t('{n} en retard', { n: summary.late })].filter(Boolean);
  const shown = summary.titles.slice(0, 3).map(x => `• ${x.slice(0, 60)}`).join('\n');
  return { title: tn(n, 'NoteDock : {n} tâche à traiter', 'NoteDock : {n} tâches à traiter'), body: `${parts.join(' · ')}\n${shown}${n > 3 ? `\n${tn(n - 3, '… et {n} autre', '… et {n} autres')}` : ''}` };
}
