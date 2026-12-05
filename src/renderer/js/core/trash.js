/**
 * Corbeille : les notes et tâches supprimées sont conservées `trashDays` jours (0 = suppression définitive immédiate).
 * Les liens Google sont retirés à l'envoi à la corbeille : la restauration recrée l'élément côté Google
 * au lieu d'être confondue avec une suppression distante.
 */
export const RETENTION = [7, 30, 90];
const DAY = 86400000;
const NOTE_G = ['fid', 'fname', 'fmd5', 'fhash'], TASK_G = ['gid', 'glist', 'gupdated', 'ghash', 'calId', 'calHash'];

export function toTrash(state, kind, item, now = Date.now()) {
  const days = state.settings.trashDays;
  const list = kind === 'note' ? state.notes : state.tasks;
  const i = list.indexOf(item);
  if (i >= 0) list.splice(i, 1);
  if (!days) return false;
  const copy = { ...item };
  for (const k of kind === 'note' ? NOTE_G : TASK_G) copy[k] = null;
  state.trash.push({ kind, at: now, item: copy });
  return true;
}

export function purgeExpired(state, now = Date.now()) {
  const days = state.settings.trashDays, before = state.trash.length;
  const keep = days ? state.trash.filter(e => now - e.at < days * DAY) : [];
  state.trash.length = 0; state.trash.push(...keep);
  return before - keep.length;
}

/** Remet l'élément en place (tête de liste). Une tâche dont le projet a disparu retourne dans la boîte de réception. */
export function restore(state, index, now = Date.now()) {
  const e = state.trash[index];
  if (!e) return null;
  state.trash.splice(index, 1);
  const o = { ...e.item, updated: now };
  if (e.kind === 'note') { o.order = state.notes.reduce((m, n) => Math.min(m, n.order), 0) - 1; state.notes.push(o); }
  else {
    if (o.project && !state.projects.some(p => p.id === o.project)) o.project = null;
    o.order = state.tasks.reduce((m, t) => Math.min(m, t.order), 0) - 1; state.tasks.push(o);
  }
  return e.kind;
}

export const daysLeft = (e, days, now = Date.now()) => Math.max(0, Math.ceil((e.at + days * DAY - now) / DAY));
