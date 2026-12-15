import * as store from '../store.js';
import { ui } from './ui.js';
import { $$ } from './dom.js';
import { compareNotes, compareTasks } from '../core/filters.js';
import { moveInSequence, assignOrder, neighbor } from '../core/order.js';
import { now } from '../core/util.js';
import { toast } from './toast.js';
import { detach } from './stickies.js';

export const DRAG_TYPE = 'application/x-notedock-card';

let drag = null; // { kind: 'note' | 'task', id }

const clearMarks = () => {
  $$('.drop-before,.drop-after').forEach(el => el.classList.remove('drop-before', 'drop-after'));
  $$('.col.over').forEach(el => el.classList.remove('over'));
};
const isAfter = (e, el) => { const r = el.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; };

/**
 * Déplace une note/tâche avant (ou après) `targetId`, ou en fin de liste si `targetId` est null.
 * - note déposée dans une autre zone (épinglées / autres) : adopte l'état « épinglé » de la cible ;
 * - tâche déposée dans une colonne Kanban (ou sur une carte d'un autre statut en vue groupée) : adopte ce statut ;
 * - en tri « Priorité puis échéance », le premier déplacement bascule en tri manuel.
 */
export function reorder(kind, id, targetId, after, { status = null } = {}) {
  let switched = false;
  store.mutate(st => {
    const arr = kind === 'note' ? st.notes : st.tasks;
    const item = arr.find(x => x.id === id);
    if (!item) return;
    const target = targetId ? arr.find(x => x.id === targetId) : null;
    const seq = [...arr].sort(kind === 'note' ? compareNotes : compareTasks(st.settings.taskSort)).map(x => x.id);
    if (kind === 'note' && target) item.pinned = target.pinned;
    if (kind === 'task') {
      const grouped = ui.view === 'board' || (ui.tab === 'tasks' && ui.smart === 'open');
      const next = status || (target && grouped ? target.status : null);
      if (next && next !== item.status) { item.status = next; item.completedAt = next === 'done' ? now() : null; item.updated = now(); }
      if (st.settings.taskSort !== 'manual') { st.settings.taskSort = 'manual'; switched = true; }
    }
    assignOrder(arr, moveInSequence(seq, id, target ? target.id : null, after));
  });
  if (switched) toast.show('Tri manuel activé (réglable dans les paramètres)');
}

/** Alt+↑ / Alt+↓ sur une carte focalisée : équivalent clavier du glisser-déposer. */
export function moveByKeyboard(e) {
  if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return false;
  const card = e.target.closest?.('.note, .task');
  if (!card) return false;
  const kind = card.dataset.kind;
  const ids = $$(`.${kind}`).map(c => c.dataset.id);
  const nb = neighbor(ids, card.dataset.id, e.key === 'ArrowUp' ? -1 : 1);
  e.preventDefault();
  if (nb) reorder(kind, card.dataset.id, nb.targetId, nb.after);
  return true;
}

export function initReorder() {
  document.addEventListener('dragstart', e => {
    const card = e.target.closest?.('.note, .task');
    if (!card) return;
    drag = { kind: card.dataset.kind, id: card.dataset.id };
    card.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    // Type propre à NoteDock : une autre application (éditeur, navigateur) n'accepte pas ce dépôt, si bien qu'une
    // carte lâchée hors du panneau termine sans cible (dropEffect « none ») et devient un post-it.
    e.dataTransfer.setData(DRAG_TYPE, drag.id);
  });
  document.addEventListener('dragover', e => {
    if (!drag) return;
    const card = e.target.closest?.(`.${drag.kind}`);
    const col = drag.kind === 'task' ? e.target.closest?.('.col') : null;
    if (!card && !col) return;
    e.preventDefault();
    clearMarks();
    if (col) col.classList.add('over');
    if (card && card.dataset.id !== drag.id) card.classList.add(isAfter(e, card) ? 'drop-after' : 'drop-before');
  });
  document.addEventListener('drop', e => {
    if (!drag) return;
    const card = e.target.closest?.(`.${drag.kind}`);
    const col = drag.kind === 'task' ? e.target.closest?.('.col') : null;
    clearMarks();
    if (!card && !col) { drag = null; return; }
    e.preventDefault();
    const onCard = card && card.dataset.id !== drag.id;
    reorder(drag.kind, drag.id, onCard ? card.dataset.id : null, onCard ? isAfter(e, card) : false, { status: col ? col.dataset.col : null });
    drag = null;
  });
  document.addEventListener('dragend', e => {
    const d = drag;
    drag = null; clearMarks(); $$('.dragging').forEach(el => el.classList.remove('dragging'));
    // Carte note lâchée sans cible : le main n'ouvre le post-it que si le curseur est hors du panneau.
    if (d && d.kind === 'note' && e.dataTransfer && e.dataTransfer.dropEffect === 'none') detach(d.id, 'drop');
  });
}
