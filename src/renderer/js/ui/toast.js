import { esc } from '../core/util.js';
import { $ } from './dom.js';
import { t as tr } from '../i18n/index.js';

let timer = null;

export const TOAST_MS = 5000, TOAST_UNDO_MS = 8000;

/**
 * Notification temporaire. `undo` : entrée d'annulation renvoyée par store.record (bouton « Annuler » qui vise
 * CETTE action), `redo: true` : bouton « Rétablir ». Les toasts avec action restent plus longtemps.
 */
export const toast = {
  show(msg, { undo = null, redo = false, ms, actions = [] } = {}) {
    const t = $('#toast');
    const uid = undo && typeof undo === 'object' ? undo.id : '';
    t.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button data-sa="undo" data-undo="${esc(uid)}">${tr('Annuler')}</button>` : ''}${redo ? `<button data-sa="redo">${tr('Rétablir')}</button>` : ''}${actions.map(([id, label]) => `<button data-toast="${esc(id)}">${esc(label)}</button>`).join('')}`;
    t.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { t.hidden = true; }, ms ?? (undo || redo || actions.length ? TOAST_UNDO_MS : TOAST_MS));
  },
  hide() { clearTimeout(timer); $('#toast').hidden = true; }
};

/**
 * Bandeaux persistants en haut (priorité décroissante) :
 * lecture seule > erreur de sauvegarde > mise à jour prête > info de restauration.
 */
const ORDER = ['readonly', 'save', 'update', 'info'];
const banners = {};
export function setBanner(key, value) {
  if (value) banners[key] = value; else delete banners[key];
  const k = ORDER.find(x => banners[x]);
  const el = $('#banner');
  if (!k) { el.hidden = true; el.innerHTML = ''; return; }
  const b = banners[k];
  el.className = `banner ${b.kind || 'info'}`;
  el.innerHTML = `<span>${esc(b.text)}</span>${(b.actions || []).map(a => `<button data-banner="${a.id}">${esc(a.label)}</button>`).join('')}${b.dismiss ? `<button data-banner="dismiss" title="${tr('Fermer')}">✕</button>` : ''}`;
  el.dataset.key = k;
  el.hidden = false;
}
