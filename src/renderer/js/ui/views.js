import { esc } from '../core/util.js';
import { dueInfo } from '../core/dates.js';
import { renderBody, progress } from '../core/markdown.js';
import { visibleNotes, noteTags, visibleTasks, sortTasks, openTaskCount, activeNoteCount } from '../core/filters.js';
const ALL_TASK_LIMIT = 8;
import { ico } from './icons.js';
import { $, $$, labelize, focusKey } from './dom.js';
import { ui, STATUS_LABELS, PRIO_LABELS } from './ui.js';

const tagsHtml = t => (t && t.length ? `<div class="tags">${t.map(x => `<span class="tag">#${esc(x)}</span>`).join('')}</div>` : '');
const chip = (act, val, label, on, extra = '') =>
  `<button class="chip${on ? ' on' : ''}" data-act="${act}" data-v="${esc(val)}" aria-pressed="${!!on}">${extra}${label}</button>`;

export function render(state) {
  // Le rendu remplace le DOM de la liste/des filtres : on retrouve ensuite l'élément qui avait le focus clavier.
  const active = document.activeElement;
  const key = active && active !== document.body && ($('#list').contains(active) || $('#filters').contains(active)) ? focusKey(active) : null;
  draw(state);
  if (key) { const el = $(key); if (el && el !== document.activeElement) el.focus({ preventScroll: true }); }
}

function draw(state) {
  $$('.tab').forEach(b => { const on = b.dataset.tab === ui.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  $('#cNotes').textContent = activeNoteCount(state);
  $('#cTasks').textContent = openTaskCount(state);
  $('#btnView').hidden = ui.tab !== 'tasks';
  $('#quickType').hidden = ui.tab !== 'all';
  $('#quickType').textContent = ui.quickType === 'task' ? '☑ Tâche' : '▤ Note';
  $('#quickType').title = 'Type créé par la saisie rapide (préfixes : t: tâche · n: note · l: liste)';
  $('#btnView').innerHTML = ico(ui.view === 'list' ? 'board' : 'list');
  $('#btnView').title = ui.view === 'list' ? 'Passer en vue Kanban' : 'Passer en vue liste';
  $('#btnView').setAttribute('aria-label', $('#btnView').title);
  const kind = ui.tab === 'all' ? ui.quickType : ui.tab === 'notes' ? 'note' : 'task';
  $('#quick').placeholder = (kind === 'note' ? 'Nouvelle note…  #tag' : 'Nouvelle tâche…  #tag !1-3 @auj @dem @+3') + (ui.tab === 'all' ? '  ·  t: n: l:' : '');
  $$('[data-dock]').forEach(b => { const on = b.dataset.dock === state.settings.dock; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('#btnPin').classList.toggle('on', state.settings.alwaysOnTop);
  $('#btnPin').setAttribute('aria-pressed', state.settings.alwaysOnTop);
  $('#filters').innerHTML = ui.tab === 'notes' ? notesFilters(state) : ui.tab === 'tasks' ? tasksFilters(state) : allFilters(state);
  $('#list').innerHTML = ui.tab === 'notes' ? renderNotes(state) : ui.tab === 'tasks' ? renderTasks(state) : renderAll(state);
  labelize($('#filters'));
}

/* ---------- Notes ---------- */
const noteCard = n => {
  const short = n.body.length < 140 && n.body.split('\n').length < 6;
  return `<article class="note c-${n.color}" tabindex="0" role="button" draggable="true" data-kind="note" data-act="open-note" data-id="${n.id}" aria-label="${esc(n.title || n.body.slice(0, 40) || 'Note vide')}">${n.pinned ? `<span class="pin" title="Épinglée">${ico('pin')}</span>` : ''}${n.title ? `<h3>${esc(n.title)}</h3>` : ''}<div class="body${short ? ' short' : ''}">${renderBody(n.body)}</div>${tagsHtml(n.tags)}</article>`;
};
const notesGrid = a => `<div class="masonry" data-zone="notes">${a.map(noteCard).join('')}</div>`;
function notesFilters(state) {
  const tags = noteTags(state, ui.archive);
  return `<div class="chips" role="group" aria-label="Filtres">${chip('archive', '0', 'Notes', !ui.archive)}${chip('archive', '1', 'Archive', ui.archive)}<span class="sp"></span>${chip('tag', '', 'Tous', !ui.tag)}${tags.map(t => chip('tag', t, '#' + esc(t), ui.tag === t)).join('')}</div>`;
}

function renderNotes(state) {
  const a = visibleNotes(state, ui);
  if (!a.length) {
    if (ui.q || ui.tag) return '<div class="empty"><b>Aucun résultat</b><span>Essaie un autre mot ou retire le filtre.</span></div>';
    return `<div class="empty"><b>${ui.archive ? 'Archive vide' : 'Aucune note'}</b><span>Tape dans le champ du bas puis Entrée,<br>ou clique sur +</span></div>`;
  }
  return notesGrid(a);
}

/* ---------- Tâches ---------- */
function tasksFilters(state) {
  const smart = [['open', 'Actives'], ['today', 'Aujourd’hui'], ['week', '7 jours'], ['done', 'Terminées']];
  const projects = [chip('project', 'all', 'Tous', ui.project === 'all'), chip('project', 'none', 'Boîte de réception', ui.project === 'none')]
    .concat(state.projects.map(p =>
      chip('project', p.id, esc(p.name), ui.project === p.id, `<span class="pd d-${p.color}"></span>`) +
      (ui.project === p.id ? `<button class="chip" data-act="project-edit" data-id="${p.id}" title="Modifier le projet">${ico('edit')}</button>` : '')))
    .concat(`<button class="chip" data-act="project-new" title="Nouveau projet">${ico('plus')} Projet</button>`).join('');
  return (ui.view === 'list' ? `<div class="chips" role="group" aria-label="Période">${smart.map(([k, l]) => chip('smart', k, l, ui.smart === k)).join('')}</div>` : '') +
    `<div class="chips" role="group" aria-label="Projets">${projects}</div>`;
}

function taskCard(state, t) {
  const p = state.projects.find(x => x.id === t.project), di = dueInfo(t.due), pr = progress(t.desc);
  const badges = [
    p && ui.project === 'all' ? `<span class="badge"><span class="pd d-${p.color}"></span>${esc(p.name)}</span>` : '',
    di ? `<span class="badge ${di.cls}">${ico('cal')}${di.label}</span>` : '',
    t.prio ? `<span class="badge p${t.prio}">${ico('flag')}${PRIO_LABELS[t.prio]}</span>` : '',
    pr.t ? `<span class="badge">${ico('checksq')}${pr.d}/${pr.t}</span>` : '',
    ...t.tags.map(x => `<span class="badge">#${esc(x)}</span>`)
  ].join('');
  return `<div class="task ${t.status}" tabindex="0" role="button" data-kind="task" data-act="open-task" data-id="${t.id}" draggable="true">
    <button class="chk" data-act="toggle-task" data-id="${t.id}" title="${t.status === 'done' ? 'Rouvrir' : 'Terminer'}" aria-pressed="${t.status === 'done'}">${ico('check')}</button>
    <div class="tmain"><div class="ttitle">${esc(t.title)}</div>${badges ? `<div class="tmeta">${badges}</div>` : ''}</div>
    ${t.status === 'todo' ? `<button class="ib go" data-act="start-task" data-id="${t.id}" title="Démarrer">${ico('play')}</button>` : ''}</div>`;
}

function renderTasks(state) {
  const all = visibleTasks(state, ui);
  if (ui.view === 'board') {
    return `<div class="board">${STATUS_LABELS.map(([k, l]) => {
      const a = sortTasks(all.filter(t => t.status === k), state.settings.taskSort);
      return `<div class="col" data-col="${k}"><div class="grp">${l} <b>${a.length}</b></div><div class="cards">${a.map(t => taskCard(state, t)).join('')}</div></div>`;
    }).join('')}</div>`;
  }
  if (!all.length) {
    if (ui.q || ui.tag) return '<div class="empty"><b>Aucun résultat</b><span>Essaie un autre mot ou retire le filtre.</span></div>';
    return `<div class="empty"><b>${ui.smart === 'done' ? 'Rien de terminé' : 'Rien à faire 🎉'}</b><span>Ajoute une tâche ci-dessous.</span></div>`;
  }
  if (ui.smart === 'open') {
    return STATUS_LABELS.slice(0, 2).reverse().map(([k, l]) => {
      const a = sortTasks(all.filter(t => t.status === k), state.settings.taskSort);
      return a.length ? `<div class="grp">${l} <b>${a.length}</b></div>${a.map(t => taskCard(state, t)).join('')}` : '';
    }).join('');
  }
  return sortTasks(all, state.settings.taskSort).map(t => taskCard(state, t)).join('');
}

/* ---------- Page unifiée « Tout » : tâches ouvertes + notes sur la même page ---------- */
function allFilters(state) {
  const tags = [...new Set([...state.notes.filter(n => !n.archived).flatMap(n => n.tags), ...state.tasks.filter(t => t.status !== 'done').flatMap(t => t.tags)])].sort();
  if (!tags.length) return '';
  return `<div class="chips" role="group" aria-label="Tags">${chip('tag', '', 'Tous', !ui.tag)}${tags.map(t => chip('tag', t, '#' + esc(t), ui.tag === t)).join('')}</div>`;
}

function renderAll(state) {
  const tasks = sortTasks(visibleTasks(state, { ...ui, project: 'all', smart: 'open', view: 'list' }), state.settings.taskSort);
  const notes = visibleNotes(state, { ...ui, archive: false });
  if (!tasks.length && !notes.length) {
    if (ui.q || ui.tag) return '<div class="empty"><b>Aucun résultat</b><span>Essaie un autre mot ou retire le filtre.</span></div>';
    return '<div class="empty"><b>Rien ici pour l’instant</b><span>Tape dans le champ du bas puis Entrée.<br>Préfixes : <code>t:</code> tâche · <code>n:</code> note · <code>l:</code> liste</span></div>';
  }
  const shown = ui.allExpanded ? tasks : tasks.slice(0, ALL_TASK_LIMIT);
  const more = tasks.length - shown.length;
  const tasksHtml = tasks.length
    ? `<div class="grp">Tâches <b>${tasks.length}</b></div><div data-zone="tasks">${shown.map(t => taskCard(state, t)).join('')}</div>` +
      (more > 0 ? `<button class="more" data-act="expand-tasks">Afficher les ${more} autre${more > 1 ? 's' : ''}</button>` : (ui.allExpanded && tasks.length > ALL_TASK_LIMIT ? '<button class="more" data-act="expand-tasks">Réduire</button>' : ''))
    : '';
  const notesHtml = notes.length ? `<div class="grp">Notes <b>${notes.length}</b></div>${notesGrid(notes)}` : '';
  return tasksHtml + notesHtml;
}
