import { repeatLabel } from '../core/repeat.js';
import { hydrateThumbs, thumbHtml, firstImage } from './attach.js';
import { esc } from '../core/util.js';
import { ymd } from '../core/dates.js';
import { dueInfo } from '../core/dates.js';
import { renderBody, progress, plainText } from '../core/markdown.js';
import { visibleNotes, noteTags, visibleTasks, sortTasks, openTaskCount, activeNoteCount, taskVisible, matchQuery } from '../core/filters.js';
import { nextSubtask } from '../core/subtasks.js';
import { buildAgenda } from '../core/agenda.js';
const ALL_TASK_LIMIT = 8;
export const NEXT_VIEW = { list: 'board', board: 'agenda', agenda: 'list' };
const VIEW_ICONS = { list: 'list', board: 'board', agenda: 'cal' }, VIEW_NAMES = { list: 'liste', board: 'Kanban', agenda: 'Agenda (7 jours)' };
const NOTE_PAGE = 100, TASK_PAGE = 200; // rendu par tranches : DOM, mémoire et temps de rendu restent bornés
import { ico } from './icons.js';
import { $, $$, labelize, focusKey } from './dom.js';
import { ui, STATUS_LABELS, PRIO_LABELS } from './ui.js';
import { paintSelection } from './selection.js';
import { parseSearch, hitRanges, choosesState } from '../core/search.js';
import { titleKey } from '../core/links.js';

const chip = (act, val, label, on, extra = '', attrs = '') =>
  `<button class="chip${on ? ' on' : ''}" data-act="${act}" data-v="${esc(val)}" aria-pressed="${!!on}"${attrs}>${extra}${label}</button>`;
/** Puce qui accepte une carte déposée : '1' archive, '0' désarchive (équivalent clavier : touche E sur la carte). */
const dropZone = (kind, archive) => ` data-drop="${archive ? 1 : 0}" data-drop-kind="${kind}" title="Déposez ${kind === 'note' ? 'une note' : 'une tâche'} ici pour ${archive ? 'l’archiver' : 'la désarchiver'} (ou touche E sur la carte)"`;

export function render(state) {
  // Pendant un glisser-déposer, la liste ne doit pas être remplacée (la carte glissée perdrait son nœud) : rendu différé.
  if (ui.dragging) { ui.renderPending = true; return; }
  // Le rendu remplace le DOM de la liste/des filtres : on retrouve ensuite l'élément qui avait le focus clavier.
  const active = document.activeElement;
  const key = active && active !== document.body && ($('#list').contains(active) || $('#filters').contains(active)) ? focusKey(active) : null;
  draw(state);
  if (key) { const el = $(key); if (el && el !== document.activeElement) el.focus({ preventScroll: true }); }
}

let viewKey = '';
function draw(state) {
  const key = [ui.tab, ui.q, ui.tag, ui.archive, ui.project, ui.smart, ui.view].join('|');
  if (key !== viewKey) { viewKey = key; ui.limit.notes = NOTE_PAGE; ui.limit.tasks = TASK_PAGE; $('#list').scrollTop = 0; ui.sel = { kind: null, ids: [], anchor: null }; ui.selTags = false; }
  $$('.tab').forEach(b => { const on = b.dataset.tab === ui.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  $('#cNotes').textContent = activeNoteCount(state);
  $('#cTasks').textContent = openTaskCount(state);
  $('#btnView').hidden = ui.tab !== 'tasks';
  $('#quickType').hidden = ui.tab !== 'all';
  $('#quickType').textContent = ui.quickType === 'task' ? '☑ Tâche' : '▤ Note';
  $('#quickType').title = 'Type créé par la saisie rapide (préfixes : t: tâche · n: note · l: liste)';
  // Bascule Liste -> Kanban -> Agenda -> Liste : l'icône montre la vue suivante.
  const nextView = NEXT_VIEW[ui.view] || 'list';
  $('#btnView').innerHTML = ico(VIEW_ICONS[nextView]);
  $('#btnView').title = `Passer en vue ${VIEW_NAMES[nextView]} (vue actuelle : ${VIEW_NAMES[ui.view] || 'liste'})`;
  $('#btnView').setAttribute('aria-label', $('#btnView').title);
  const kind = ui.tab === 'all' ? ui.quickType : ui.tab === 'notes' ? 'note' : 'task';
  $('#quick').placeholder = (kind === 'note' ? 'Nouvelle note…  #tag' : 'Nouvelle tâche…  #tag !1-3 @auj @dem @+3') + (ui.tab === 'all' ? '  ·  t: n: l:' : '');
  document.documentElement.dataset.side = state.settings.dock; // poignée de largeur (bord intérieur) ; pas data-dock : réservé aux boutons de position
  $$('[data-dock]').forEach(b => { const on = b.dataset.dock === state.settings.dock; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('#btnPin').classList.toggle('on', state.settings.alwaysOnTop);
  $('#btnPin').setAttribute('aria-pressed', state.settings.alwaysOnTop);
  $('#filters').innerHTML = ui.tab === 'notes' ? notesFilters(state) : ui.tab === 'tasks' ? tasksFilters(state) : allFilters(state);
  $('#list').innerHTML = ui.tab === 'notes' ? renderNotes(state) : ui.tab === 'tasks' ? renderTasks(state) : renderAll(state);
  labelize($('#filters'));
  markLong();
  watchMore();
  hydrateThumbs();
  paintSelection();
  paintHits();
  paintLinks(state);
}

/** Liens [[Titre]] des cartes vers une note absente : style « à créer » (index des titres fait une fois par rendu). */
function paintLinks(state) {
  const links = $$('#list .wlink');
  if (!links.length) return;
  const titles = new Set(state.notes.map(n => titleKey(n.title)));
  for (const l of links) {
    const missing = !titles.has(titleKey(l.dataset.title));
    l.classList.toggle('missing', missing);
    l.title = missing ? `Créer la note « ${l.dataset.title} »` : `Ouvrir la note « ${l.dataset.title} »`;
  }
}

/** Surligne les mots cherchés dans les titres et le texte des cartes affichées (nœuds texte : aucun HTML injecté). */
function paintHits() {
  const words = parseSearch(ui.q).hl;
  if (!words.length) return;
  for (const root of $$('#list .note h3, #list .note:not(.locked) .body, #list .ttitle')) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const ranges = hitRanges(node.data, words);
      for (let i = ranges.length - 1; i >= 0; i--) { // de la fin vers le début : les indices restent justes
        const [a, b] = ranges[i];
        const hit = node.splitText(a);
        hit.splitText(b - a);
        const mark = document.createElement('mark');
        mark.className = 'hit';
        hit.before(mark);
        mark.append(hit);
      }
    }
  }
}

/* ---------- Notes ---------- */
// Case de sélection (souris) ; au clavier : touche X sur la carte. Masquée hors survol tant que rien n'est sélectionné.
const SELBOX = '<span class="selbox" aria-hidden="true" title="Sélectionner (Ctrl+clic)"></span>';
const noteCache = new Map(), taskCache = new Map();
const cached = (cache, id, sig, build) => {
  if (cache.size > 6000) cache.clear();
  const c = cache.get(id);
  if (c && c.sig === sig) return c.html;
  const html = build();
  cache.set(id, { sig, html });
  return html;
};
const noteCard = n => cached(noteCache, n.id, [n.updated, n.pinned, n.color, n.title, n.body.length, n.locked, (n.files || []).map(f => f.id).join(), n.tags.join(), ui.expanded.has(n.id), n.contact && n.contact.name, n.remindFired ? '' : n.remindAt].join('|'), () => buildNote(n));
/** Rappel en attente d'une note : badge « ⏰ 16 déc. 14:30 ». */
const remindBadge = n => {
  if (!Number.isFinite(n.remindAt) || n.remindFired) return '';
  const when = new Date(n.remindAt).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return `<span class="badge" title="Rappel le ${esc(when)}">⏰ ${esc(when)}</span>`;
};
const buildNote = n => {
  if (n.locked) return buildLocked(n);
  const short = n.body.length < 140 && n.body.split('\n').length < 6;
  const open = ui.expanded.has(n.id), pr = progress(n.body);
  const badge = remindBadge(n) + (n.contact ? `<span class="badge" title="${esc(n.contact.email || 'Contact')}">👤 ${esc(n.contact.name)}</span>` : '') + (pr.t ? `<span class="badge${pr.d === pr.t ? ' ok' : ''}" title="Cases cochées">${ico('checksq')}${pr.d}/${pr.t}</span>` : '');
  const img = firstImage(n);
  const files = (n.files || []).length ? `<span class="badge" title="Pièces jointes">📎 ${n.files.length}</span>` : '';
  const foot = n.tags.length || badge || files ? `<div class="tags">${badge}${files}${n.tags.map(x => `<span class="tag">#${esc(x)}</span>`).join('')}</div>` : '';
  // Le bouton est présent pour les notes non courtes ; le CSS ne l'affiche que si le texte est réellement coupé (classe .long, posée après mesure).
  const more = short ? '' : `<button class="xp" data-act="expand-note" data-id="${n.id}" aria-expanded="${open}">${open ? '▴ Réduire' : '▾ Tout afficher'}</button>`;
  return `<article class="note c-${n.color}${open ? ' open long' : ''}" tabindex="0" role="button" draggable="true" data-kind="note" data-act="open-note" data-id="${n.id}" aria-label="${esc(n.title || plainText(n.body.slice(0, 60)).slice(0, 40) || 'Note vide')}">${SELBOX}${n.pinned ? `<span class="pin" title="Épinglée">${ico('pin')}</span>` : ''}${img ? thumbHtml(img) : ''}${n.title ? `<h3>${esc(n.title)}</h3>` : ''}<div class="body${short ? ' short' : ''}">${renderBody(n.body)}</div>${more}${foot}</article>`;
};

const buildLocked = n => `<article class="note locked c-${n.color}" tabindex="0" role="button" draggable="true" data-kind="note" data-act="open-note" data-id="${n.id}" aria-label="${esc(n.title || 'Note verrouillée')} (verrouillée)">${SELBOX}${n.pinned ? `<span class="pin" title="Épinglée">${ico('pin')}</span>` : ''}<h3>🔒 ${esc(n.title || 'Note verrouillée')}</h3><div class="body short"><em>Contenu chiffré — ouvrir pour déverrouiller</em></div>${n.tags.length || remindBadge(n) ? `<div class="tags">${remindBadge(n)}${n.tags.map(x => `<span class="tag">#${esc(x)}</span>`).join('')}</div>` : ''}</article>`;

/** Marque les notes dont le texte est réellement coupé (une lecture groupée puis une écriture groupée : pas de reflow en cascade). */
function markLong() {
  const bodies = $$('#list .note:not(.open) .body:not(.short)');
  const cut = bodies.map(b => b.scrollHeight > b.clientHeight + 2);
  bodies.forEach((b, i) => b.closest('.note').classList.toggle('long', cut[i]));
}
const moreBtn = (act, n, auto = true) => `<button class="more" data-act="${act}"${auto ? ' data-auto="1"' : ''}>Afficher ${n} autre${n > 1 ? 's' : ''}</button>`;
const notesGrid = a => {
  const shown = a.slice(0, ui.limit.notes), rest = a.length - shown.length;
  return `<div class="masonry" data-zone="notes">${shown.map(noteCard).join('')}</div>${rest > 0 ? moreBtn('more-notes', rest) : ''}`;
};

/** Chargement progressif : quand le bouton « Afficher N autres » approche du bas de la liste, on l'active tout seul. */
let moreObserver = null;
function watchMore() {
  if (typeof IntersectionObserver === 'undefined') return;
  if (moreObserver) moreObserver.disconnect();
  const b = $('#list .more[data-auto]');
  if (!b) return;
  moreObserver = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { moreObserver.disconnect(); b.click(); } }, { root: $('#list'), rootMargin: '300px' });
  moreObserver.observe(b);
}
function notesFilters(state) {
  const tags = noteTags(state, ui.archive);
  return `<div class="chips" role="group" aria-label="Filtres">${chip('archive', '0', 'Notes', !ui.archive, '', dropZone('note', false))}${chip('archive', '1', 'Archive', ui.archive, '', dropZone('note', true))}<span class="sp"></span>${chip('tag', '', 'Tous', !ui.tag)}${tags.map(t => chip('tag', t, '#' + esc(t), ui.tag === t)).join('')}</div>`;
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
  const smart = [['open', 'Actives'], ['today', 'Aujourd’hui'], ['week', '7 jours'], ['done', 'Terminées'], ['archived', 'Archivées']];
  const projects = [chip('project', 'all', 'Tous', ui.project === 'all'), chip('project', 'none', 'Boîte de réception', ui.project === 'none')]
    .concat(state.projects.map(p =>
      chip('project', p.id, esc(p.name), ui.project === p.id, `<span class="pd d-${p.color}"></span>`) +
      (ui.project === p.id ? `<button class="chip" data-act="project-edit" data-id="${p.id}" title="Modifier le projet">${ico('edit')}</button>` : '')))
    .concat(`<button class="chip" data-act="project-new" title="Nouveau projet">${ico('plus')} Projet</button>`).join('');
  return (ui.view === 'list' ? `<div class="chips" role="group" aria-label="Période">${smart.map(([k, l]) => chip('smart', k, l, ui.smart === k, '', k === 'archived' ? dropZone('task', true) : k === 'open' ? dropZone('task', false) : '')).join('')}</div>` : '') +
    `<div class="chips" role="group" aria-label="Projets">${projects}</div>`;
}

const taskCard = (state, t) => {
  const p0 = state.projects.find(x => x.id === t.project);
  const sig = [t.updated, t.status, t.title, t.desc.length, t.due, t.pinned, t.prio, t.repeat && t.repeat.every + t.repeat.n, (t.files || []).length, t.tags.join(), t.contact && t.contact.name, p0 ? p0.name + p0.color : '', ui.project === 'all', ymd(new Date())].join('|');
  return cached(taskCache, t.id, sig, () => buildTask(state, t));
};
function buildTask(state, t) {
  const p = state.projects.find(x => x.id === t.project), di = dueInfo(t.due), pr = progress(t.desc);
  const sub = t.status !== 'done' ? nextSubtask(t.desc) : null, si = sub && (!t.due || sub.due < t.due) ? dueInfo(sub.due) : null;
  const badges = [
    t.pinned ? `<span class="badge pinb" title="Épinglée">${ico('pin')}</span>` : '',
    p && ui.project === 'all' ? `<span class="badge"><span class="pd d-${p.color}"></span>${esc(p.name)}</span>` : '',
    t.contact ? `<span class="badge" title="${esc(t.contact.email || 'Contact')}">👤 ${esc(t.contact.name)}</span>` : '',
    di ? `<span class="badge ${di.cls}">${ico('cal')}${di.label}</span>` : '',
    si ? `<span class="badge ${si.cls}" title="Prochaine sous-tâche : ${esc(plainText(sub.text))}">↳ ${si.label}</span>` : '',
    (t.files || []).length ? `<span class="badge" title="Pièces jointes">📎 ${t.files.length}</span>` : '',
    t.repeat ? `<span class="badge" title="${esc(repeatLabel(t.repeat))}">↻</span>` : '',
    t.prio ? `<span class="badge p${t.prio}">${ico('flag')}${PRIO_LABELS[t.prio]}</span>` : '',
    pr.t ? `<span class="badge">${ico('checksq')}${pr.d}/${pr.t}</span>` : '',
    ...t.tags.map(x => `<span class="badge">#${esc(x)}</span>`)
  ].join('');
  return `<div class="task ${t.status}" tabindex="0" role="button" data-kind="task" data-act="open-task" data-id="${t.id}" draggable="true">${SELBOX}
    <button class="chk" data-act="toggle-task" data-id="${t.id}" title="${t.status === 'done' ? 'Rouvrir' : 'Terminer'}" aria-pressed="${t.status === 'done'}">${ico('check')}</button>
    <div class="tmain"><div class="ttitle">${esc(t.title)}</div>${badges ? `<div class="tmeta">${badges}</div>` : ''}</div>
    ${t.status === 'todo' ? `<button class="ib go" data-act="start-task" data-id="${t.id}" title="Démarrer">${ico('play')}</button>` : ''}</div>`;
}

/** Vue Agenda : retard + 7 jours ; filtres de projet, tag et recherche appliqués. */
function renderAgenda(state) {
  const base = { ...ui, smart: 'open', view: 'list' };
  const groups = buildAgenda(state, { taskOk: t => taskVisible(t, base), noteOk: n => !ui.tag && !n.locked ? matchQuery(n, ui.q) : !ui.tag && !ui.q });
  if (!groups.length) return '<div class="empty"><b>Rien de prévu sur 7 jours</b><span>Les tâches datées, les sous-tâches datées (<code>- [ ] … @dem</code>) et les rappels apparaissent ici.</span></div>';
  const time = ms => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const item = x => {
    if (x.type === 'task') return taskCard(state, x.task).replace('draggable="true"', 'draggable="false"'); // pas de tri manuel ici
    if (x.type === 'sub') return `<button class="agi" data-act="open-task" data-id="${x.task.id}"><span class="agk">↳</span><span class="agt">${esc(plainText(x.sub.text) || 'Sous-tâche')}</span><small>${esc(x.task.title || 'Tâche sans titre')}</small></button>`;
    const title = x.item.title || (x.kind === 'note' && !x.item.locked ? plainText(x.item.body).split('\n')[0].slice(0, 80) : '') || (x.kind === 'note' ? 'Note' : 'Tâche');
    return `<button class="agi" data-act="open-${x.kind}" data-id="${x.item.id}"><span class="agk">⏰ ${time(x.at)}</span><span class="agt">${esc(title)}</span><small>${x.kind === 'note' ? 'Rappel · note' : 'Rappel · tâche'}</small></button>`;
  };
  return groups.map(g => `<div class="grp${g.late ? ' late' : ''}">${esc(g.label)} <b>${g.items.length}</b></div><div class="agday">${g.items.map(item).join('')}</div>`).join('');
}

function renderTasks(state) {
  if (ui.view === 'agenda') return renderAgenda(state);
  const all = visibleTasks(state, ui);
  if (ui.view === 'board') {
    return `<div class="board">${STATUS_LABELS.map(([k, l]) => {
      const a = sortTasks(all.filter(t => t.status === k), state.settings.taskSort);
      const rest = a.length - ui.limit.tasks;
      return `<div class="col" data-col="${k}"><div class="grp">${l} <b>${a.length}</b></div><div class="cards">${a.slice(0, ui.limit.tasks).map(t => taskCard(state, t)).join('')}${rest > 0 ? moreBtn('more-tasks', rest, false) : ''}</div></div>`;
    }).join('')}</div>`;
  }
  if (!all.length) {
    if (ui.q || ui.tag) return '<div class="empty"><b>Aucun résultat</b><span>Essaie un autre mot ou retire le filtre.</span></div>';
    return `<div class="empty"><b>${ui.smart === 'done' ? 'Rien de terminé' : ui.smart === 'archived' ? 'Aucune tâche archivée' : 'Rien à faire 🎉'}</b><span>Ajoute une tâche ci-dessous.</span></div>`;
  }
  let budget = ui.limit.tasks; // plafond partagé entre les groupes
  const take = a => { const part = a.slice(0, Math.max(0, budget)); budget -= part.length; return part; };
  let html;
  if (ui.smart === 'open' && !choosesState(parseSearch(ui.q))) { // « is:terminée » : liste à plat (pas de groupes par statut)
    html = STATUS_LABELS.slice(0, 2).reverse().map(([k, l]) => {
      const a = sortTasks(all.filter(t => t.status === k), state.settings.taskSort);
      return a.length ? `<div class="grp">${l} <b>${a.length}</b></div>${take(a).map(t => taskCard(state, t)).join('')}` : '';
    }).join('');
  } else html = take(sortTasks(all, state.settings.taskSort)).map(t => taskCard(state, t)).join('');
  const rest = all.length - (ui.limit.tasks - Math.max(0, budget));
  return html + (rest > 0 ? moreBtn('more-tasks', rest) : '');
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
  const shown = (ui.allExpanded ? tasks : tasks.slice(0, ALL_TASK_LIMIT)).slice(0, ui.limit.tasks);
  const more = tasks.length - shown.length;
  const tasksHtml = tasks.length
    ? `<div class="grp">Tâches <b>${tasks.length}</b></div><div data-zone="tasks">${shown.map(t => taskCard(state, t)).join('')}</div>` +
      (more > 0 ? `<button class="more" data-act="expand-tasks">Afficher les ${more} autre${more > 1 ? 's' : ''}</button>` : (ui.allExpanded && tasks.length > ALL_TASK_LIMIT ? '<button class="more" data-act="expand-tasks">Réduire</button>' : ''))
    : '';
  const notesHtml = notes.length ? `<div class="grp">Notes <b>${notes.length}</b></div>${notesGrid(notes)}` : '';
  return tasksHtml + notesHtml;
}
