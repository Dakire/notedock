import * as store from '../store.js';
import { ui } from './ui.js';
import { $, $$ } from './dom.js';
import { compareNotes, compareTasks } from '../core/filters.js';
import { assignOrder, neighbor } from '../core/order.js';
import { moveGroup } from '../core/selection.js';
import { selected, orderedSelection, clearSelection } from './selection.js';
import { now } from '../core/util.js';
import { toast } from './toast.js';
import { detach, stickyReady } from './stickies.js';
import { archiveItems } from './archive.js';
import { t as tr, tn } from '../i18n/index.js';

export const DRAG_TYPE = 'application/x-notedock-card';

let drag = null; // { kind: 'note' | 'task', id, ids (groupe : sélection multiple), last }
let mark = null; // marque d'insertion courante { el, cls } : changée seulement si elle bouge (plus de clignotement)
let col0 = null; // colonne Kanban survolée
let zone0 = null; // puce de filtre survolée (Archive / Notes, Archivées / Actives) : dépôt = archiver / désarchiver
let watchdog = null;

const clearMarks = () => {
  $$('.drop-before,.drop-after').forEach(el => el.classList.remove('drop-before', 'drop-after'));
  $$('.col.over, [data-col-tab].over').forEach(el => el.classList.remove('over'));
  $$('.drop-on').forEach(el => el.classList.remove('drop-on'));
  mark = null; col0 = null; zone0 = null;
};
function setMark(el, cls) {
  if (mark && mark.el === el && mark.cls === cls) return;
  if (mark) mark.el.classList.remove(mark.cls);
  mark = el ? { el, cls } : null;
  if (el) el.classList.add(cls);
}
function setCol(col) {
  if (col0 === col) return;
  if (col0) col0.classList.remove('over');
  col0 = col;
  if (col) col.classList.add('over');
}
function setZone(z) {
  if (zone0 === z) return;
  if (zone0) zone0.classList.remove('drop-on');
  zone0 = z;
  if (z) z.classList.add('drop-on');
}
/** Puce qui accepte la carte glissée (même type), ou null. */
const zoneAt = (e, kind) => { const z = e.target.closest?.('[data-drop]'); return z && z.dataset.dropKind === kind ? z : null; };

/** Défilement automatique de la liste quand le curseur approche de son bord haut ou bas (vitesse croissante). */
const EDGE = 48;
function autoScroll(e) {
  const l = $('#list');
  if (!l) return;
  const r = l.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right) return;
  const up = r.top + EDGE - e.clientY, down = e.clientY - (r.bottom - EDGE);
  if (up > 0 && up < EDGE + 40) l.scrollTop -= Math.ceil(up / 3);
  else if (down > 0 && down < EDGE + 40) l.scrollTop += Math.ceil(down / 3);
}

/**
 * Image de glisser compacte (le fantôme par défaut, la carte entière, masque la liste) :
 * - une note seule : un petit post-it à sa couleur, légèrement incliné, titre + début du texte ;
 * - une tâche ou un groupe : une étiquette avec le titre ou le nombre d'éléments.
 */
const colorOf = card => [...card.classList].find(c => c.startsWith('c-')) || 'c-yellow';
function dragImage(e, card, count) {
  if (!e.dataTransfer.setDragImage) return;
  const g = document.createElement('div');
  const title = (card.querySelector('h3, .ttitle')?.textContent || card.getAttribute('aria-label') || '').trim();
  const isNote = card.dataset.kind === 'note';
  if (isNote && count === 1) {
    g.className = 'dragghost post';
    const p = document.createElement('div');
    p.className = 'pg ' + colorOf(card);
    const b = document.createElement('b');
    b.textContent = title.slice(0, 60) || tr('Note');
    p.append(b);
    const txt = (card.querySelector('.body')?.textContent || '').replace(/\s+/g, ' ').trim();
    if (txt && txt !== title) { const s = document.createElement('span'); s.textContent = txt.slice(0, 90); p.append(s); }
    g.append(p);
    document.body.append(g);
    e.dataTransfer.setDragImage(g, 30, 16);
  } else {
    g.className = 'dragghost';
    g.textContent = count > 1 ? (isNote ? tn(count, '{n} note', '{n} notes') : tn(count, '{n} tâche', '{n} tâches')) : title.slice(0, 60) || (isNote ? tr('Note') : tr('Tâche'));
    document.body.append(g);
    e.dataTransfer.setDragImage(g, 14, 14);
  }
  setTimeout(() => g.remove(), 0);
}

/**
 * Bandeau d'indication pendant le glisser d'une note détachable : « Glissez hors du panneau… », puis
 * « Lâchez pour créer le post-it » quand le curseur a quitté la fenêtre. Affiché après un court délai pour ne pas
 * clignoter lors d'un simple réordonnancement.
 */
let hint = null, hintTimer = null;
function showHint() {
  hintTimer = null;
  if (!drag || !drag.detachable) return;
  hint = document.createElement('div');
  hint.className = 'draghint';
  hint.setAttribute('role', 'status');
  hint.textContent = tr('Glissez hors du panneau pour créer un post-it');
  // Posé au bas de la liste, au-dessus de la barre de saisie qu'il ne doit pas masquer.
  const l = $('#list');
  if (l) hint.style.bottom = Math.max(14, window.innerHeight - l.getBoundingClientRect().bottom + 12) + 'px';
  ($('#app') || document.body).append(hint);
}
function setOut(out) {
  if (!drag) return;
  drag.out = out;
  if (!hint) return;
  hint.classList.toggle('out', out);
  hint.textContent = out ? tr('Lâchez pour créer le post-it') : tr('Glissez hors du panneau pour créer un post-it');
}
function hideHint() {
  clearTimeout(hintTimer); hintTimer = null;
  if (hint) { hint.remove(); hint = null; }
}

/**
 * Texte glissé : titre puis contenu de chaque note (titre seul pour une note verrouillée : jamais le contenu chiffré),
 * titre puis description de chaque tâche ; éléments séparés par une ligne vide.
 */
export function dragText(kind, ids, st = store.get()) {
  const arr = kind === 'note' ? st.notes : st.tasks;
  return ids.map(id => arr.find(x => x.id === id)).filter(Boolean).map(x => {
    const body = kind === 'note' ? (x.locked ? '' : x.body) : x.desc;
    return [x.title, body].map(v => (v || '').trim()).filter(Boolean).join('\n');
  }).filter(Boolean).join('\n\n');
}

/**
 * Kanban étroit : un onglet survolé un instant pendant le glisser affiche sa colonne (le rendu est suspendu
 * pendant le glisser : on bascule les classes directement), pour déposer la carte à une place précise.
 */
let tab0 = null, tabTimer = null;
function hoverTab(tab) {
  if (tab === tab0) return;
  tab0 = tab;
  clearTimeout(tabTimer); tabTimer = null;
  if (!tab || tab.classList.contains('on')) return;
  tabTimer = setTimeout(() => {
    const k = tab.dataset.col, board = tab.closest('.board');
    if (!board || !drag) return;
    ui.boardCol = k;
    board.querySelectorAll('[data-col-tab]').forEach(b => { const on = b.dataset.col === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    board.querySelectorAll('.col').forEach(c => c.classList.toggle('cur', c.dataset.col === k));
  }, 450);
}

const isAfter = (e, el) => { const r = el.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; };

/**
 * Fin du glisser, quelle qu'en soit la cause. Le rendu de la liste est suspendu pendant le glisser : une synchro qui
 * remplacerait la carte en cours de route détacherait son nœud, et `dragend` n'arriverait plus au document.
 * Le rendu en attente est rattrapé ici.
 */
function endDrag() {
  drag = null;
  clearInterval(watchdog); watchdog = null;
  hideHint();
  hoverTab(null);
  clearMarks();
  $$('.dragging').forEach(el => el.classList.remove('dragging'));
  ui.dragging = false;
  if (ui.renderPending) { ui.renderPending = false; store.emit(); }
}

/**
 * Déplace une note/tâche (ou un groupe : `id` peut être une liste d'ids, ordre relatif conservé) avant (ou après)
 * `targetId`, ou en fin de liste si `targetId` est null.
 * - note déposée dans une autre zone (épinglées / autres) : adopte l'état « épinglé » de la cible ;
 * - tâche déposée dans une colonne Kanban (ou sur une carte d'un autre statut en vue groupée) : adopte ce statut ;
 * - en tri « Priorité puis échéance », le premier déplacement bascule en tri manuel.
 */
export function reorder(kind, id, targetId, after, { status = null } = {}) {
  let switched = false;
  const ids = Array.isArray(id) ? id : [id];
  if (targetId && ids.length > 1 && ids.includes(targetId)) return; // groupe déposé sur l'un des siens : rien à faire
  store.record(ids.length > 1 ? tr('Déplacer {n} éléments', { n: ids.length }) : tr('Déplacer'), st => {
    const arr = kind === 'note' ? st.notes : st.tasks;
    const items = ids.map(x => arr.find(it => it.id === x)).filter(Boolean);
    if (!items.length) return;
    const target = targetId ? arr.find(x => x.id === targetId) : null;
    const seq = [...arr].sort(kind === 'note' ? compareNotes : compareTasks(st.settings.taskSort)).map(x => x.id);
    for (const item of items) {
      if (kind === 'note' && target) item.pinned = target.pinned;
      if (kind === 'task') {
        const grouped = ui.view === 'board' || (ui.tab === 'tasks' && ui.smart === 'open');
        const next = status || (target && grouped ? target.status : null);
        if (next && next !== item.status) { item.status = next; item.completedAt = next === 'done' ? now() : null; item.updated = now(); }
      }
    }
    if (kind === 'task' && st.settings.taskSort !== 'manual') { st.settings.taskSort = 'manual'; switched = true; }
    assignOrder(arr, moveGroup(seq, items.map(x => x.id), target ? target.id : null, after));
  });
  if (switched) toast.show(tr('Tri manuel activé (réglable dans les paramètres)'));
}

/** Raccourcis « monter / descendre la carte » (Alt+↑ / Alt+↓ par défaut) : équivalent clavier du glisser-déposer. */
export function moveByKeyboard(e, dir) {
  if (dir !== -1 && dir !== 1) return false;
  const card = e.target.closest?.('.note, .task');
  if (!card) return false;
  const kind = card.dataset.kind;
  const ids = $$(`.${kind}`).map(c => c.dataset.id);
  const nb = neighbor(ids, card.dataset.id, dir);
  e.preventDefault();
  if (nb) reorder(kind, card.dataset.id, nb.targetId, nb.after);
  return true;
}

export function initReorder() {
  document.addEventListener('dragstart', e => {
    const card = e.target.closest?.('.note, .task');
    if (!card) return;
    drag = { kind: card.dataset.kind, id: card.dataset.id, ids: null, last: Date.now(), over: Date.now() };
    // Carte faisant partie d'une sélection multiple : tout le groupe est glissé.
    if (selected(drag.kind, drag.id) && ui.sel.ids.length > 1) drag.ids = orderedSelection();
    ui.dragging = true;
    card.classList.add('dragging');
    if (drag.ids) $$('#list .sel').forEach(el => el.classList.add('dragging'));
    e.dataTransfer.effectAllowed = 'copyMove';
    // Type propre à NoteDock : une autre application (éditeur, navigateur) n'accepte pas ce dépôt, si bien qu'une
    // carte lâchée hors du panneau termine sans cible (dropEffect « none ») et devient un post-it.
    e.dataTransfer.setData(DRAG_TYPE, drag.id);
    // Le texte de la carte voyage aussi : un champ de texte (ici ou dans une autre application) l'accepte et l'insère.
    // Lâchée là où rien n'accepte de texte (bureau, vide), la carte termine toujours sans cible et devient un post-it.
    const txt = dragText(drag.kind, drag.ids || [drag.id]);
    if (txt) e.dataTransfer.setData('text/plain', txt);
    dragImage(e, card, drag.ids ? drag.ids.length : 1);
    drag.detachable = drag.kind === 'note' && !drag.ids && stickyReady(drag.id);
    clearTimeout(hintTimer);
    if (drag.detachable) hintTimer = setTimeout(showHint, 350);
    // Filet de sécurité : sans aucun événement de glisser pendant 5 s, le glisser est considéré comme terminé.
    clearInterval(watchdog);
    watchdog = setInterval(() => { if (drag && Date.now() - drag.last > 5000) endDrag(); }, 1000);
  });
  // `drag` continue d'arriver à la carte source hors de la fenêtre, `dragover` seulement dedans : sans dragover
  // récent, le curseur est sorti du panneau et le dépôt créera un post-it.
  document.addEventListener('drag', () => {
    if (!drag) return;
    drag.last = Date.now();
    const t = drag.last;
    // Vérifié un peu après : à l'arrêt, drag et dragover arrivent ensemble, dans un ordre quelconque.
    if (drag.detachable && !drag.out) setTimeout(() => { if (drag && !drag.out && drag.over < t - 20) setOut(true); }, 80);
  });
  // Un clic alors qu'un glisser semble encore en cours : sa fin n'est jamais arrivée, on repart d'un état propre.
  document.addEventListener('pointerdown', () => { if (drag) endDrag(); }, true);
  document.addEventListener('dragover', e => {
    if (!drag) return;
    drag.last = drag.over = Date.now();
    if (drag.out) setOut(false);
    autoScroll(e);
    const z = zoneAt(e, drag.kind);
    setZone(z);
    if (z) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setMark(null); setCol(null); return; }
    const card = e.target.closest?.(`.${drag.kind}`);
    const col = drag.kind === 'task' ? e.target.closest?.('.col, [data-col-tab]') : null;
    hoverTab(col && col.hasAttribute('data-col-tab') ? col : null);
    if (!card && !col) { setMark(null); setCol(null); return; }
    e.preventDefault();
    setCol(col);
    setMark(card && card.dataset.id !== drag.id && !(drag.ids && drag.ids.includes(card.dataset.id)) ? card : null, card && isAfter(e, card) ? 'drop-after' : 'drop-before');
  });
  document.addEventListener('drop', e => {
    if (!drag) return;
    const z = zoneAt(e, drag.kind);
    if (z) { e.preventDefault(); const d = drag; endDrag(); archiveItems(d.kind, d.ids || [d.id], z.dataset.drop === '1'); if (d.ids) clearSelection(); return; }
    const card = e.target.closest?.(`.${drag.kind}`);
    const col = drag.kind === 'task' ? e.target.closest?.('.col, [data-col-tab]') : null;
    if (!card && !col) { endDrag(); return; }
    e.preventDefault();
    const d = drag, onCard = card && card.dataset.id !== d.id && !(d.ids && d.ids.includes(card.dataset.id));
    const target = onCard ? card.dataset.id : null, after = onCard ? isAfter(e, card) : false, status = col ? col.dataset.col : null;
    endDrag();
    if (card && !onCard && !col) return; // déposé sur lui-même (ou sur un membre du groupe) : rien ne bouge
    reorder(d.kind, d.ids || d.id, target, after, { status });
  });
  document.addEventListener('dragend', e => {
    const d = drag;
    endDrag();
    // Carte note lâchée sans cible : le main n'ouvre le post-it que si le curseur est hors du panneau.
    if (d && !d.ids && d.kind === 'note' && e.dataTransfer && e.dataTransfer.dropEffect === 'none') detach(d.id, 'drop');
  });
}
