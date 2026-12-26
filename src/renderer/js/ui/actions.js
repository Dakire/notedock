// Actions sur une ou plusieurs cartes (menu clic droit, cibles du glisser-déposer) : chacune est annulable en une fois.
import * as store from '../store.js';
import { now, uid } from '../core/util.js';
import { compareNotes, compareTasks } from '../core/filters.js';
import { assignOrder } from '../core/order.js';
import { moveGroup } from '../core/selection.js';
import { setTaskStatus } from '../core/repeat.js';
import { setReminder } from '../core/remindat.js';
import { toTrash } from '../core/trash.js';
import { toast } from './toast.js';
import { markDone } from './anim.js';
import { t as tr, tn, locale } from '../i18n/index.js';

const listOf = (st, kind) => (kind === 'note' ? st.notes : st.tasks);
export const itemsOf = (kind, ids, st = store.get()) => ids.map(id => listOf(st, kind).find(x => x.id === id)).filter(Boolean);

/** Modifie chaque élément (fn) ; toast avec « Annuler ». */
function edit(kind, ids, label, fn, msg = tr('Modification enregistrée')) {
  const e = store.record(label, st => { for (const x of itemsOf(kind, ids, st)) { fn(x); x.updated = now(); } });
  if (e) toast.show(msg, { undo: e });
  return e;
}
export const setDue = (ids, due) => edit('task', ids, tr('Changer l’échéance'), t => { t.due = due; });
export const setPrio = (ids, prio) => edit('task', ids, tr('Changer la priorité'), t => { t.prio = prio; });
export const setProject = (ids, id) => edit('task', ids, tr('Changer le projet'), t => { t.project = id; });
export const setRemind = (kind, ids, at) => edit(kind, ids, tr('Changer le rappel'), x => { setReminder(x, at); });
export const setPinned = (kind, ids, on) => edit(kind, ids, on ? tr('Épingler') : tr('Désépingler'), x => { x.pinned = on; }, on ? tr('Épinglée en haut de la liste') : tr('Désépinglée'));

/** Statut d'une ou plusieurs tâches ; une tâche récurrente terminée est reconduite. */
export function setStatus(ids, status) {
  let next = null;
  if (status === 'done' && ids.length === 1) markDone(ids[0]);
  const e = store.record(tr('Changer le statut'), st => { for (const t of itemsOf('task', ids, st)) next = setTaskStatus(t, status) || next; });
  if (!e) return;
  toast.show(next ? tr('Tâche reconduite : prochaine échéance le {date}', { date: new Date(`${next}T00:00:00`).toLocaleDateString(locale()) }) : tr('Modification enregistrée'), { undo: e });
}

/** Copie juste après l'original. Les liens Google et l'état « déjà rappelé » ne sont pas copiés ; ni l'épingle. */
const LINKS = ['fid', 'fname', 'fmd5', 'fhash', 'gid', 'glist', 'gupdated', 'ghash', 'calId', 'calHash'];
export function duplicate(kind, ids) {
  const e = store.record(tr('Dupliquer'), st => {
    const arr = listOf(st, kind);
    for (const x of itemsOf(kind, ids, st)) {
      const c = { ...structuredClone(x), id: uid(), pinned: false, created: now(), updated: now() };
      for (const k of LINKS) if (k in c) c[k] = null;
      arr.push(c);
      const seq = [...arr].sort(kind === 'note' ? compareNotes : compareTasks('manual')).map(y => y.id);
      assignOrder(arr, moveGroup(seq, [c.id], x.id, true));
    }
  });
  if (e) toast.show(tr('Copie créée'), { undo: e });
}

/** Corbeille (ou suppression définitive si elle est désactivée). Renvoie { n, msg, entry }. */
export function removeItems(kind, ids) {
  let n = 0, kept = false;
  const entry = store.record(kind === 'note' ? tn(ids.length, 'Supprimer {n} note', 'Supprimer {n} notes') : tn(ids.length, 'Supprimer {n} tâche', 'Supprimer {n} tâches'), s => {
    for (const it of itemsOf(kind, ids, s)) { kept = toTrash(s, kind, it); n++; }
  });
  const msg = kind === 'note'
    ? (kept ? tn(n, '{n} note mise à la corbeille', '{n} notes mises à la corbeille') : tn(n, '{n} note supprimée définitivement', '{n} notes supprimées définitivement'))
    : (kept ? tn(n, '{n} tâche mise à la corbeille', '{n} tâches mises à la corbeille') : tn(n, '{n} tâche supprimée définitivement', '{n} tâches supprimées définitivement'));
  return { n, msg, entry };
}
export function trashItems(kind, ids) {
  const r = removeItems(kind, ids);
  if (r.entry && r.n) toast.show(r.msg, { undo: r.entry });
}
