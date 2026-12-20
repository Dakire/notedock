// Vue Agenda : ce qui arrive sur les 7 prochains jours (et le retard), groupé par jour. Pur (sans DOM).
//   - tâches ouvertes par échéance ;
//   - sous-tâches datées non cochées (« - [ ] … @2026-12-19 ») de tâches ouvertes ;
//   - rappels à heure précise en attente (tâches et notes non archivées).
import { addDays, ymd } from './dates.js';
import { datedSubtasks } from './subtasks.js';
import { t, locale } from '../i18n/index.js';

const DAY_FMT = { weekday: 'short', day: 'numeric', month: 'short' };

/**
 * `taskOk(t)` : la tâche passe-t-elle les filtres de la vue (projet, tag, recherche) ? `noteOk(n)` : idem pour une note.
 * Renvoie [{ key, label, late, items }] dans l'ordre : « En retard » puis chaque jour qui a quelque chose.
 * items : { type: 'task', task } | { type: 'sub', task, sub } | { type: 'rem', kind: 'task' | 'note', item, at }.
 */
export function buildAgenda(state, { today = new Date(), days = 7, taskOk = () => true, noteOk = () => true } = {}) {
  const t0 = ymd(today), last = ymd(addDays(today, days - 1));
  const groups = new Map();
  const put = (key, item) => { if (!groups.has(key)) groups.set(key, []); groups.get(key).push(item); };
  const bucket = d => (d < t0 ? 'late' : d <= last ? d : null);
  const open = state.tasks.filter(t => t.status !== 'done' && !t.archived && taskOk(t));
  for (const t of open) {
    const b = t.due && bucket(t.due);
    if (b) put(b, { type: 'task', task: t, sort: `0${t.due}` });
    for (const sub of datedSubtasks(t.desc)) {
      const sb = !sub.done && bucket(sub.due);
      if (sb) put(sb, { type: 'sub', task: t, sub, sort: `1${sub.due}` });
    }
  }
  const startMs = new Date(`${t0}T00:00:00`).getTime(), endMs = new Date(`${last}T00:00:00`).getTime() + 86400000;
  const rem = (kind, item) => {
    if (!Number.isFinite(item.remindAt) || item.remindFired || item.remindAt < startMs || item.remindAt >= endMs) return;
    put(ymd(new Date(item.remindAt)), { type: 'rem', kind, item, at: item.remindAt, sort: `2${item.remindAt}` });
  };
  for (const t of open) rem('task', t);
  for (const n of state.notes) if (!n.archived && noteOk(n)) rem('note', n);

  const tomorrow = ymd(addDays(today, 1));
  return [...groups.keys()].sort((a, b) => (a === 'late' ? -1 : b === 'late' ? 1 : a.localeCompare(b))).map(key => ({
    key,
    late: key === 'late',
    label: key === 'late' ? t('En retard') : key === t0 ? t('Aujourd’hui') : key === tomorrow ? t('Demain')
      : new Date(`${key}T00:00:00`).toLocaleDateString(locale(), DAY_FMT),
    items: groups.get(key).sort((a, b) => a.sort.localeCompare(b.sort) || (b.task?.prio || 0) - (a.task?.prio || 0)).map(({ sort: _sort, ...x }) => x)
  }));
}
