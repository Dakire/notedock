import * as store from '../store.js';
import { esc } from '../core/util.js';
import { rankCommands, findItems } from '../core/commands.js';
import { keysFor, shortcutById, displayCombo } from '../core/keys.js';
import { $ } from './dom.js';
import { ico } from './icons.js';
import { t as tr, tk } from '../i18n/index.js';

/*
 * Palette de commandes (Ctrl+K) : champ (combobox) + liste (listbox). ↑ ↓ Début Fin pour choisir, Entrée pour lancer,
 * Échap ou clic à côté pour fermer ; le focus revient où il était. Résultats : commandes, puis notes et tâches à ouvrir.
 * `run(command)` est fourni par main.js : { type: 'cmd', id } ou { type: 'open', kind, id }.
 */
let run = () => {}, results = [], active = 0, back = null, timer = null, pending = false;
export const paletteOpen = () => !!$('#palette') && !$('#palette').hidden;

function el() {
  let p = $('#palette');
  if (!p) {
    p = document.createElement('div');
    p.id = 'palette'; p.hidden = true;
    p.innerHTML = `<div class="pal" role="dialog" aria-modal="true" aria-label="${tr('Palette de commandes')}">
      <input id="palQ" role="combobox" aria-expanded="true" aria-controls="palList" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="${tr('Commande, note ou tâche…')}">
      <ul id="palList" role="listbox" aria-label="${tr('Résultats')}"></ul></div>`;
    document.body.append(p);
    p.addEventListener('mousedown', e => { if (e.target === p) { e.preventDefault(); closePalette(); } }); // clic à côté
    p.addEventListener('click', e => { const o = e.target.closest('[role=option]'); if (o) choose(Number(o.dataset.i)); });
    p.addEventListener('mousemove', e => {
      // Chromium envoie un mousemove quand la liste change sous un pointeur immobile : seul un vrai déplacement choisit
      const o = (e.movementX || e.movementY) && e.target.closest('[role=option]');
      if (o && Number(o.dataset.i) !== active) { active = Number(o.dataset.i); paint(); }
    });
    $('#palQ').addEventListener('input', () => { pending = true; clearTimeout(timer); timer = setTimeout(update, 40); });
  }
  return p;
}

export function initPalette(onRun) { run = onRun; }

export function openPalette() {
  if (paletteOpen()) return;
  back = document.activeElement;
  const p = el();
  p.hidden = false;
  $('#palQ').value = '';
  update();
  $('#palQ').focus();
}
export function closePalette({ restore = true } = {}) {
  const p = $('#palette');
  if (!p || p.hidden) return;
  p.hidden = true;
  clearTimeout(timer);
  if (restore && back && document.contains(back)) back.focus();
  back = null;
}

function update() {
  pending = false;
  const q = $('#palQ').value;
  const items = findItems(store.get(), q).map(it => ({ type: 'open', ...it }));
  const cmds = rankCommands(q).map(c => ({ type: 'cmd', ...c }));
  results = q.trim() ? [...cmds.slice(0, 12), ...items] : cmds;
  active = 0;
  paint();
}

const KIND = { note: tk('Note'), task: tk('Tâche') };
/** Icône de chaque ligne : type de commande, ou note / tâche ouverte. */
const CMD_ICONS = {
  'new-note': 'plus', 'new-task': 'plus', search: 'search', 'tab-all': 'list', 'tab-notes': 'note', 'tab-tasks': 'checksq',
  'notes-archive': 'archive', 'tasks-archive': 'archive', 'tasks-today': 'cal', board: 'board', agenda: 'cal',
  undo: 'undo', redo: 'redo', trash: 'trash', templates: 'tpl', 'theme-light': 'sun', 'theme-dark': 'moon', 'theme-system': 'palette',
  'dock-left': 'dockL', 'dock-right': 'dockR', 'dock-float': 'float', 'next-display': 'external', 'on-top': 'pin',
  sync: 'refresh', export: 'download', 'import-files': 'folder', hide: 'hide', settings: 'gear',
};
const iconOf = r => (r.type === 'open' ? (r.kind === 'note' ? 'note' : 'checksq') : r.settingsCat ? 'gear' : CMD_ICONS[r.id] || 'play');
function paint() {
  const list = $('#palList');
  if (!results.length) {
    list.innerHTML = `<li class="pal-empty" role="presentation">${tr('Aucun résultat')}</li>`;
    $('#palQ').removeAttribute('aria-activedescendant');
    return;
  }
  let lastGroup = '';
  list.innerHTML = results.map((r, i) => {
    const group = r.type === 'cmd' ? tr('Commandes') : tr('Notes et tâches');
    const head = group !== lastGroup ? `<li class="pal-grp" role="presentation">${group}</li>` : '';
    lastGroup = group;
    const label = r.type === 'cmd' ? esc(r.label) : `${tr(KIND[r.kind])} · ${esc(r.title)}${r.archived ? ` <small>${tr('(archivée)')}</small>` : r.done ? ` <small>${tr('(terminée)')}</small>` : ''}`;
    // raccourci en vigueur (personnalisé dans les paramètres) ; l'identifiant de commande est celui du raccourci
    const k = r.type === 'cmd' && r.keys ? keysFor(shortcutById(r.id), store.get().settings.keymap)[0] : '';
    const keys = k ? `<kbd>${esc(displayCombo(k))}</kbd>` : '';
    return `${head}<li id="pal-${i}" role="option" data-i="${i}" aria-selected="${i === active}" class="${i === active ? 'on' : ''}"><i class="pi">${ico(iconOf(r))}</i><span>${label}</span>${keys}</li>`;
  }).join('');
  $('#palQ').setAttribute('aria-activedescendant', `pal-${active}`);
  $(`#pal-${active}`)?.scrollIntoView({ block: 'nearest' });
}

function choose(i) {
  const r = results[i];
  if (!r) return;
  closePalette({ restore: r.type === 'cmd' && !/^(new-|search|settings|trash|templates|import-files)/.test(r.id) });
  run(r.type === 'cmd' ? { type: 'cmd', id: r.id } : { type: 'open', kind: r.kind, id: r.id });
}

/** Touches dans la palette. Renvoie true si l'événement est traité (la palette garde le clavier tant qu'elle est ouverte). */
export function paletteKey(e) {
  if (!paletteOpen()) return false;
  const n = results.length;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePalette(); return true; }
  if (e.key === 'Tab') { e.preventDefault(); $('#palQ').focus(); return true; } // le focus reste dans la boîte
  if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); if (pending) update(); choose(active); return true; } // frappe encore en attente : résultats à jour
  const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (move && n) { e.preventDefault(); active = (active + move + n) % n; paint(); return true; }
  if ((e.key === 'Home' || e.key === 'End') && n && e.ctrlKey) { e.preventDefault(); active = e.key === 'Home' ? 0 : n - 1; paint(); return true; }
  return false; // saisie normale dans le champ
}
