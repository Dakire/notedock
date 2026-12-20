import * as store from '../store.js';
import { COLORS } from '../core/schema.js';
import { emptySel, toggleSel, rangeSel, pruneSel, parseTagEdit, editTags, setColor } from '../core/selection.js';
import { setArchived, archiveLabels } from '../core/archive.js';
import { toTrash } from '../core/trash.js';
import { accentLabel } from '../core/settingsmeta.js';
import { ui } from './ui.js';
import { $, $$ } from './dom.js';
import { toast } from './toast.js';
import { ico } from './icons.js';
import { t as tr, tn } from '../i18n/index.js';

/*
 * Sélection multiple : Ctrl+clic (ou la case en haut à gauche d'une carte), Maj+clic pour une plage, touche X au clavier.
 * Tant qu'une sélection existe, un clic simple sur une carte l'ajoute ou la retire. Échap vide la sélection.
 * La barre d'actions agit sur tous les éléments sélectionnés en UNE action annulable.
 */
const listOf = (st, kind) => (kind === 'note' ? st.notes : st.tasks);
const visibleIds = kind => $$(`#list .${kind}`).map(c => c.dataset.id);

export const selected = (kind, id) => ui.sel.kind === kind && ui.sel.ids.includes(id);
export const hasSelection = () => ui.sel.ids.length > 0;

/** Clic sur une carte en mode sélection (ou avec Ctrl / Maj). */
export function selectClick(card, e) {
  const kind = card.dataset.kind, id = card.dataset.id;
  ui.sel = e.shiftKey ? rangeSel(ui.sel, kind, visibleIds(kind), id) : toggleSel(ui.sel, kind, id);
  paintSelection();
}
export function toggleCard(card) { ui.sel = toggleSel(ui.sel, card.dataset.kind, card.dataset.id); paintSelection(); }
export function clearSelection() { ui.sel = emptySel(); ui.selTags = false; paintSelection(); }

/** Ids sélectionnés dans l'ordre affiché (pour un glisser de groupe). */
export const orderedSelection = () => { const v = visibleIds(ui.sel.kind); return ui.sel.ids.slice().sort((a, b) => v.indexOf(a) - v.indexOf(b)); };

/** Applique la sélection au DOM (classes) et affiche la barre d'actions. Appelé après chaque rendu de la liste. */
export function paintSelection() {
  const st = store.get();
  if (st) ui.sel = pruneSel(ui.sel, new Set(listOf(st, ui.sel.kind || 'note').map(x => x.id)));
  const on = new Set(ui.sel.ids);
  for (const c of $$('#list .sel')) if (!(c.dataset.kind === ui.sel.kind && on.has(c.dataset.id))) c.classList.remove('sel');
  if (ui.sel.kind) for (const c of $$(`#list .${ui.sel.kind}`)) if (on.has(c.dataset.id)) c.classList.add('sel');
  document.body.classList.toggle('selecting', on.size > 0);
  drawBar(st);
}

function bar() {
  let b = $('#selbar');
  if (!b) {
    b = document.createElement('div');
    b.id = 'selbar'; b.setAttribute('role', 'toolbar'); b.setAttribute('aria-label', tr('Actions sur la sélection')); b.hidden = true;
    $('#foot').before(b);
  }
  return b;
}
function drawBar(st) {
  const b = bar(), n = ui.sel.ids.length, kind = ui.sel.kind;
  if (!n || !st) { b.hidden = true; b.innerHTML = ''; return; }
  const items = listOf(st, kind).filter(x => ui.sel.ids.includes(x.id));
  const allArchived = items.length > 0 && items.every(x => x.archived);
  const focus = document.activeElement && b.contains(document.activeElement) ? document.activeElement.dataset.bulk || document.activeElement.id : null;
  b.hidden = false;
  b.innerHTML = `<span class="selcount" role="status">${kind === 'note' ? tn(n, '{n} note sélectionnée', '{n} notes sélectionnées') : tn(n, '{n} tâche sélectionnée', '{n} tâches sélectionnées')}</span>
    <button class="btn" data-bulk="archive">${allArchived ? tr('Désarchiver') : tr('Archiver')}</button>
    <button class="btn" data-bulk="tags" aria-expanded="${!!ui.selTags}">${tr('Tags')}</button>
    ${kind === 'note' ? `<span class="accents" role="group" aria-label="${tr('Couleur')}">${COLORS.map(c => `<button class="dot d-${c}" data-bulk="color:${c}" aria-label="${tr('Couleur : {nom}', { nom: accentLabel(c) })}" title="${tr('Couleur : {nom}', { nom: accentLabel(c) })}"></button>`).join('')}</span>` : ''}
    <button class="btn danger" data-bulk="delete">${tr('Supprimer')}</button>
    <span class="sp"></span>
    <button class="btn" data-bulk="all" title="${tr('Sélectionner toutes les cartes affichées')}">${tr('Tout')}</button>
    <button class="ib" data-bulk="clear" title="${tr('Annuler la sélection (Échap)')}" aria-label="${tr('Annuler la sélection')}">${ico('x')}</button>
    ${ui.selTags ? `<input id="selTag" class="s-in" autocomplete="off" spellcheck="false" placeholder="${tr('tag à ajouter, -tag à retirer · Entrée')}" aria-label="${tr('Tags à ajouter ou retirer (préfixe - pour retirer), puis Entrée')}">` : ''}`;
  if (focus) (b.querySelector(`[data-bulk="${focus}"]`) || b.querySelector(`#${focus}`))?.focus();
}

/** Actions de la barre. Renvoie true si le clic a été traité. */
export function bulkClick(e) {
  const btn = e.target.closest('#selbar [data-bulk]');
  if (!btn) return false;
  const [act, arg] = btn.dataset.bulk.split(':');
  return runBulk(act, arg);
}
/** Action groupée : archive, delete, color, tags, all, clear. */
export function runBulk(act, arg) {
  const kind = ui.sel.kind, ids = [...ui.sel.ids];
  if (act === 'clear') { clearSelection(); return true; }
  if (act === 'all') { ui.sel = { kind, ids: [...new Set([...ids, ...visibleIds(kind)])], anchor: ui.sel.anchor }; paintSelection(); return true; }
  if (act === 'tags') { ui.selTags = !ui.selTags; paintSelection(); if (ui.selTags) $('#selTag')?.focus(); return true; }
  if (act === 'archive') {
    const st = store.get(), on = !listOf(st, kind).filter(x => ids.includes(x.id)).every(x => x.archived);
    let n = 0;
    const entry = store.record(archiveLabels(kind, ids.length, on).action, s => { n = setArchived(listOf(s, kind), ids, on); });
    done(n ? archiveLabels(kind, n, on).done : '', entry);
  } else if (act === 'delete') {
    let n = 0, kept = false;
    const entry = store.record(kind === 'note' ? tn(ids.length, 'Supprimer {n} note', 'Supprimer {n} notes') : tn(ids.length, 'Supprimer {n} tâche', 'Supprimer {n} tâches'), s => {
      for (const id of ids) { const it = listOf(s, kind).find(x => x.id === id); if (it) { kept = toTrash(s, kind, it); n++; } }
    });
    const msg = kind === 'note'
      ? (kept ? tn(n, '{n} note mise à la corbeille', '{n} notes mises à la corbeille') : tn(n, '{n} note supprimée définitivement', '{n} notes supprimées définitivement'))
      : (kept ? tn(n, '{n} tâche mise à la corbeille', '{n} tâches mises à la corbeille') : tn(n, '{n} tâche supprimée définitivement', '{n} tâches supprimées définitivement'));
    done(n ? msg : '', entry);
  } else if (act === 'color') {
    let n = 0;
    const entry = store.record(tn(ids.length, 'Couleur de {n} note', 'Couleur de {n} notes'), s => { n = setColor(s.notes, ids, arg); });
    done(n ? tn(n, 'Couleur changée : {n} note', 'Couleur changée : {n} notes') : '', entry, false);
  }
  return true;
}

/** Entrée dans le champ des tags de la barre. Renvoie true si la touche a été traitée. */
export function bulkTagKey(e) {
  if (e.target.id !== 'selTag') return false;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ui.selTags = false; paintSelection(); $('#selbar [data-bulk=tags]')?.focus(); return true; }
  if (e.key !== 'Enter') return false;
  e.preventDefault();
  const edit = parseTagEdit(e.target.value), kind = ui.sel.kind, ids = [...ui.sel.ids];
  if (!edit.add.length && !edit.remove.length) return true;
  let n = 0;
  const entry = store.record(kind === 'note' ? tn(ids.length, 'Tags de {n} note', 'Tags de {n} notes') : tn(ids.length, 'Tags de {n} tâche', 'Tags de {n} tâches'), s => { n = editTags(listOf(s, kind), ids, edit); });
  ui.selTags = false;
  done(n ? (kind === 'note' ? tn(n, 'Tags modifiés : {n} note', 'Tags modifiés : {n} notes') : tn(n, 'Tags modifiés : {n} tâche', 'Tags modifiés : {n} tâches')) : tr('Aucun changement'), entry, false);
  return true;
}

/** Fin d'une action groupée : toast avec « Annuler » ; la sélection est vidée sauf pour couleur / tags (enchaîner). */
function done(msg, entry, clear = true) {
  if (clear) ui.sel = emptySel();
  paintSelection();
  if (msg) toast.show(msg, { undo: entry });
}
