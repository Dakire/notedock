import { t } from '../i18n/index.js';
/** Rappels à heure précise (`remindAt` en ms, `remindFired` une fois notifié). */
const DAY = 86400000, STALE = DAY;

/** Sépare les rappels échus : à notifier, et périmés (> 24 h, app fermée) qu'on ne notifie plus. */
export function dueReminders(tasks, now = Date.now()) {
  const fire = [], stale = [];
  for (const t of tasks) {
    if (!Number.isFinite(t.remindAt) || t.remindFired || t.status === 'done' || t.archived || t.remindAt > now) continue;
    (now - t.remindAt > STALE ? stale : fire).push(t);
  }
  fire.sort((a, b) => a.remindAt - b.remindAt);
  return { fire, stale };
}

/** Nom affiché dans la notification (une note verrouillée : son titre seul, jamais son contenu chiffré). */
export function reminderName(o, kind) {
  if (kind === 'task') return o.title.trim() || t('(sans titre)');
  return o.title.trim() || (o.locked ? t('Note verrouillée') : o.body.split('\n').find(l => l.trim())?.trim().slice(0, 60)) || t('(note sans titre)');
}

/**
 * Rappels échus des tâches ET des notes : { fire: [{ kind, id, name, remindAt }], stale: [{ kind, id }] }, triés par
 * heure. Une note archivée ne sonne pas (comme une tâche terminée ou archivée).
 */
export function dueAllReminders(state, now = Date.now()) {
  const t = dueReminders(state.tasks, now), n = dueReminders(state.notes, now);
  const tag = kind => o => ({ kind, id: o.id, name: reminderName(o, kind), remindAt: o.remindAt });
  return {
    fire: [...t.fire.map(tag('task')), ...n.fire.map(tag('note'))].sort((a, b) => a.remindAt - b.remindAt),
    stale: [...t.stale.map(tag('task')), ...n.stale.map(tag('note'))]
  };
}

/** Report : '10m', '1h', 'tomorrow' (demain 9 h locale). */
export function snoozeAt(kind, now = Date.now()) {
  if (kind === '10m') return now + 10 * 60000;
  if (kind === '1h') return now + 3600000;
  const d = new Date(now); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0);
  return d.getTime();
}

const p2 = n => String(n).padStart(2, '0');
/** ms -> valeur d'un <input type="datetime-local"> (heure locale). */
export const toLocalInput = ms => {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
export const fromLocalInput = v => { const ms = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) ? new Date(v).getTime() : NaN; return Number.isFinite(ms) ? ms : null; };

export const setReminder = (t, ms, now = Date.now()) => { t.remindAt = Number.isFinite(ms) ? ms : null; t.remindFired = false; t.updated = now; };
