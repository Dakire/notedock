import { esc } from '../core/util.js';
import { $ } from './dom.js';

let timer = null;

/** Notification temporaire, avec action "Annuler" optionnelle (gérée par data-sa="undo"). */
export const toast = {
  show(msg, { undo = false, ms = 5000, actions = [] } = {}) {
    const t = $('#toast');
    t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-sa="undo">Annuler</button>' : ''}${actions.map(([id, label]) => `<button data-toast="${esc(id)}">${esc(label)}</button>`).join('')}`;
    t.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { t.hidden = true; }, ms);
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
  el.innerHTML = `<span>${esc(b.text)}</span>${(b.actions || []).map(a => `<button data-banner="${a.id}">${esc(a.label)}</button>`).join('')}${b.dismiss ? '<button data-banner="dismiss" title="Fermer">✕</button>' : ''}`;
  el.dataset.key = k;
  el.hidden = false;
}
