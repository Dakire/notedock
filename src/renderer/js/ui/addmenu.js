// Bouton « + » de la barre du bas : un clic crée comme avant (note ou tâche selon l'onglet) ; la flèche voisine,
// un clic droit sur « + » (ou ↑ / ↓ sur la flèche) ouvrent un menu : nouvelle note, nouvelle tâche, depuis un modèle.
import { $ } from './dom.js';
import { ico } from './icons.js';
import { t as tr, tk } from '../i18n/index.js';

let actions = { note() {}, task() {}, tpl() {} };
const ITEMS = [['note', 'note', tk('Nouvelle note')], ['task', 'checksq', tk('Nouvelle tâche')], ['tpl', 'tpl', tk('Depuis un modèle…')]];

export const addMenuOpen = () => !!$('#addMenu') && !$('#addMenu').hidden;

function el() {
  let m = $('#addMenu');
  if (m) return m;
  m = document.createElement('div');
  m.id = 'addMenu'; m.hidden = true;
  m.setAttribute('role', 'menu');
  m.setAttribute('aria-label', tr('Créer'));
  m.innerHTML = ITEMS.map(([k, i, l]) => `<button role="menuitem" tabindex="-1" data-am="${k}">${ico(i)}<span>${tr(l)}</span></button>`).join('');
  document.body.append(m);
  m.addEventListener('click', e => { const b = e.target.closest('[data-am]'); if (b) choose(b.dataset.am); });
  m.addEventListener('keydown', e => {
    const items = [...m.querySelectorAll('[data-am]')], i = items.indexOf(document.activeElement);
    const mv = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (mv) items[(i + mv + items.length) % items.length].focus();
    else if (e.key === 'Home' || e.key === 'End') items[e.key === 'Home' ? 0 : items.length - 1].focus();
    else if (e.key === 'Escape' || e.key === 'Tab') closeAddMenu();
    else return;
    e.preventDefault(); e.stopPropagation(); // le menu garde ces touches (Échap ne ferme pas autre chose)
  });
  return m;
}

export function openAddMenu() {
  const m = el(), btn = $('#btnAddMenu');
  m.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  // Au-dessus de la barre du bas, aligné à droite sur le bouton.
  const r = btn.getBoundingClientRect();
  m.style.right = Math.max(6, window.innerWidth - r.right) + 'px';
  m.style.bottom = (window.innerHeight - r.top + 6) + 'px';
  m.querySelector('[data-am]').focus();
  setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
}
export function closeAddMenu({ restore = true } = {}) {
  const m = $('#addMenu');
  if (!m || m.hidden) return;
  m.hidden = true;
  $('#btnAddMenu').setAttribute('aria-expanded', 'false');
  document.removeEventListener('pointerdown', outside, true);
  if (restore) $('#btnAddMenu').focus();
}
function outside(e) { if (!e.target.closest('#addMenu, #btnAddMenu')) closeAddMenu({ restore: false }); }
function choose(k) { closeAddMenu({ restore: false }); actions[k]?.(); }

export function initAddMenu(a) {
  actions = { ...actions, ...a };
  const btn = $('#btnAddMenu');
  btn.innerHTML = ico('chev');
  btn.title = tr('Créer…');
  btn.setAttribute('aria-label', tr('Créer…'));
  btn.setAttribute('aria-haspopup', 'menu');
  btn.setAttribute('aria-expanded', 'false');
  btn.onclick = () => (addMenuOpen() ? closeAddMenu() : openAddMenu());
  $('#btnAdd').addEventListener('contextmenu', e => { e.preventDefault(); openAddMenu(); });
  btn.addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); openAddMenu(); } });
}
