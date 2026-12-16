import { addDays, isYmd, ymd } from './dates.js';

/**
 * Tâches -> Google Agenda (sens unique). Une tâche ouverte, non archivée et avec échéance devient un événement « journée entière »
 * (affiché comme disponible) sur l'agenda principal ; terminée, archivée, sans échéance ou supprimée, son événement est retiré.
 * Seuls les événements créés ici sont touchés (identifiants suivis dans `tasks[].calId` et `cknown`). Pur : `api` est injecté.
 *   api : insert(event) -> {id} · patch(id, event) · remove(id)
 */
const clip = (s, n) => String(s ?? '').slice(0, n);
export const GONE = /\b(404|410)\b/;

export const wantsEvent = (t, enabled = true) => !!enabled && isYmd(t.due) && t.status !== 'done' && !t.archived;

export function eventBody(t) {
  const [y, m, d] = t.due.split('-').map(Number);
  return {
    summary: clip(String(t.title ?? '').trim() || '(sans titre)', 200),
    description: clip(t.desc, 8000),
    start: { date: t.due }, end: { date: ymd(addDays(new Date(y, m - 1, d), 1)) },
    transparency: 'transparent', reminders: { useDefault: false },
    extendedProperties: { private: { nd: t.id } }
  };
}
export const hashEvent = t => JSON.stringify([clip(String(t.title ?? '').trim(), 200), clip(t.desc, 8000), t.due]);

/**
 * @param {{tasks: object[], cknown: string[]}} snap
 * @returns {{ work: {tasks: object[], cknown: string[]}, stats }}
 */
export async function mergeCalendar(snap, api, { enabled = true } = {}) {
  const tasks = snap.tasks.map(t => ({ id: t.id, title: t.title, desc: t.desc, due: t.due, status: t.status, archived: !!t.archived, calId: t.calId || null, calHash: t.calHash || null }));
  const known = new Set(snap.cknown || []);
  const stats = { created: 0, updated: 0, removed: 0, errors: [] };
  const safe = async (label, fn) => { try { return await fn(); } catch (e) { stats.errors.push(`${label} : ${e && e.message ? e.message : e}`); return undefined; } };
  const drop = async (id, label) => {
    try { await api.remove(id); } catch (e) { if (!GONE.test(String(e && e.message))) throw e; }
    known.delete(id); stats.removed++;
    return label;
  };
  const create = async t => {
    // Une création précédente a pu aboutir chez Google sans que la réponse arrive (coupure) : on la retrouve.
    const found = api.find ? await api.find(t.id) : null;
    if (found && found.id) {
      await api.patch(found.id, eventBody(t));
      t.calId = found.id; t.calHash = hashEvent(t); known.add(found.id); stats.updated++;
      return;
    }
    const r = await api.insert(eventBody(t));
    if (!r || !r.id) throw new Error('réponse invalide');
    t.calId = r.id; t.calHash = hashEvent(t); known.add(r.id); stats.created++;
  };

  for (const t of tasks) {
    if (wantsEvent(t, enabled)) {
      if (!t.calId) await safe(`événement « ${t.title} »`, () => create(t));
      else if (t.calHash !== hashEvent(t)) {
        await safe(`événement « ${t.title} »`, async () => {
          try { await api.patch(t.calId, eventBody(t)); t.calHash = hashEvent(t); stats.updated++; }
          catch (e) { // supprimé dans Agenda : on le recrée
            if (!GONE.test(String(e && e.message))) throw e;
            known.delete(t.calId); t.calId = null; t.calHash = null; await create(t);
          }
        });
      }
    } else if (t.calId) {
      const id = t.calId;
      const ok = await safe(`retrait « ${t.title} »`, () => drop(id, true));
      if (ok) { t.calId = null; t.calHash = null; }
    }
  }
  // Événements dont la tâche a disparu (supprimée, corbeille) : retirés.
  const linked = new Set(tasks.map(t => t.calId).filter(Boolean));
  for (const id of [...known]) if (!linked.has(id)) await safe('événement orphelin', () => drop(id, true));

  return { work: { tasks, cknown: [...known] }, stats };
}

/** Pose les liens obtenus sur l'état vivant (les tâches supprimées entre-temps sont ignorées : leur événement est orphelin et sera retiré). */
export function applyCalendar(live, work) {
  const byId = new Map(live.tasks.map(t => [t.id, t]));
  for (const w of work.tasks) {
    const l = byId.get(w.id);
    if (l) { l.calId = w.calId; l.calHash = w.calHash; }
  }
  live.cknown = work.cknown;
}

export async function runCalendarSync(store, api, opts) {
  const snap = JSON.parse(JSON.stringify({ tasks: store.get().tasks, cknown: store.get().cknown || [] }));
  const { work, stats } = await mergeCalendar(snap, api, opts);
  store.mutate(live => { applyCalendar(live, work); });
  return stats;
}
