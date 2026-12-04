(() => {
'use strict';

/* ============ API (Electron, ou repli localStorage pour tester dans un navigateur) ============ */
const fallback = {
  load: async () => localStorage.getItem('notedock'),
  save: async d => { localStorage.setItem('notedock', d); return true; },
  applyWindow() {}, hide() {}, quit() {}, openData() {}, onSettings() {}, onQuick() {},
  openExternal: u => window.open(u, '_blank', 'noopener'),
  exportFile: async (name, content) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content])); a.download = name; a.click(); return true; },
  importFile: () => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = async () => res(i.files[0] ? await i.files[0].text() : null); i.click(); })
};
const api = window.api || fallback;

/* ============ Utilitaires ============ */
const $ = (s, r = document) => r.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const now = () => Date.now();
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const COLORS = ['yellow', 'blue', 'green', 'pink', 'purple', 'gray'];
const STATUS = [['todo', 'À faire'], ['doing', 'En cours'], ['done', 'Terminé']];
const PRIO = ['Aucune', 'Basse', 'Moyenne', 'Haute'];

const ICONS = {
  pin: '<path d="M12 17v5M9 3h6l-1 7 3 3v2H7v-2l3-3z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>',
  dockL: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  dockR: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  float: '<rect x="3" y="4" width="18" height="16" rx="2"/><rect x="8" y="9" width="8" height="7" rx="1"/>',
  more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  hide: '<path d="M5 12h14"/>',
  archive: '<rect x="3" y="4" width="18" height="4"/><path d="M5 8v12h14V8M10 12h4"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  board: '<rect x="3" y="3" width="7" height="18" rx="1"/><rect x="14" y="3" width="7" height="11" rx="1"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  edit: '<path d="M12 20h9M16.5 3.5l4 4L8 20H4v-4z"/>',
  check: '<path d="M5 13l4 4L19 7"/>',
  code: '<path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/>',
  checksq: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12l3 3 5-6"/>',
  bullet: '<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  head: '<path d="M6 4v16M18 4v16M6 12h12"/>',
  flag: '<path d="M4 22V4M4 4h13l-2 4 2 4H4"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  sub: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12l3 3 5-6"/>'
};
const ico = n => `<svg viewBox="0 0 24 24">${ICONS[n]}</svg>`;

/* ============ État ============ */
const DEF = { theme: 'dark', dock: 'left', width: 400, alwaysOnTop: true, autoHide: false, openAtLogin: false };
let S;
const ui = { tab: 'notes', q: '', project: 'all', smart: 'open', view: 'list', tag: null, archive: false, sheet: null };

function seed() {
  const t = now(), pid = uid();
  return {
    v: 1, settings: { ...DEF },
    notes: [{
      id: uid(), title: 'Bienvenue 👋', color: 'yellow', pinned: true, archived: false, tags: ['aide'], created: t, updated: t,
      body: 'Clique pour éditer. Cases à cocher :\n- [ ] Créer une note\n- [x] Ouvrir NoteDock\n\nSnippets :\n```\nsudo systemctl status nginx\n```\nRaccourcis : Ctrl+Alt+N (afficher/masquer), Ctrl+Alt+Q (capture rapide).'
    }],
    projects: [{ id: pid, name: 'Infra', color: 'blue' }],
    tasks: [{
      id: uid(), title: 'Renouveler le certificat SSL', desc: '- [ ] Générer la CSR\n- [ ] Déployer sur le load balancer', project: pid,
      status: 'todo', prio: 3, due: ymd(new Date()), tags: ['ssl'], created: t, updated: t, completedAt: null
    }]
  };
}
function migrate(d) {
  d = d && typeof d === 'object' ? d : seed();
  d.settings = { ...DEF, ...(d.settings || {}) };
  d.notes = (d.notes || []).map(n => ({ title: '', body: '', color: 'yellow', pinned: false, archived: false, tags: [], created: now(), updated: now(), ...n, id: n.id || uid() }));
  d.projects = (d.projects || []).map(p => ({ color: 'blue', name: 'Projet', ...p, id: p.id || uid() }));
  d.tasks = (d.tasks || []).map(t => ({ title: '', desc: '', project: null, status: 'todo', prio: 0, due: null, tags: [], created: now(), updated: now(), completedAt: null, ...t, id: t.id || uid() }));
  return d;
}

let saveT;
const flush = () => { clearTimeout(saveT); return api.save(JSON.stringify(S)); };
const save = () => { clearTimeout(saveT); saveT = setTimeout(flush, 250); };
window.addEventListener('beforeunload', flush);
const applyWin = () => api.applyWindow({ ...S.settings });
function applyTheme() { document.documentElement.dataset.theme = S.settings.theme; }

const getNote = id => S.notes.find(n => n.id === id);
const getTask = id => S.tasks.find(t => t.id === id);
const getProj = id => S.projects.find(p => p.id === id);

/* ============ Mini-markdown (cases à cocher, code, titres, listes) ============ */
const CK = /^(\s*)- \[( |x|X)\] ?(.*)$/;
function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" data-url="$1">$1</a>');
}
function renderBody(text) {
  const lines = String(text || '').split('\n'), out = [];
  let code = null;
  lines.forEach((ln, i) => {
    if (/^```/.test(ln)) {
      if (code === null) code = [];
      else { out.push(`<pre>${esc(code.join('\n'))}</pre>`); code = null; }
      return;
    }
    if (code !== null) { code.push(ln); return; }
    let m;
    if ((m = ln.match(CK))) {
      const done = m[2] !== ' ';
      out.push(`<label class="ck${done ? ' done' : ''}" data-line="${i}"><input type="checkbox" ${done ? 'checked' : ''}><span>${inline(m[3])}</span></label>`);
    } else if (/^#{1,3} /.test(ln)) out.push(`<div class="h">${inline(ln.replace(/^#{1,3} /, ''))}</div>`);
    else if (/^\s*[-*] /.test(ln)) out.push(`<div class="li">• ${inline(ln.replace(/^\s*[-*] /, ''))}</div>`);
    else out.push(`<div>${ln.trim() ? inline(ln) : '&nbsp;'}</div>`);
  });
  if (code !== null) out.push(`<pre>${esc(code.join('\n'))}</pre>`);
  return out.join('');
}
function progress(text) {
  let d = 0, t = 0;
  for (const ln of String(text || '').split('\n')) { const m = ln.match(CK); if (m) { t++; if (m[2] !== ' ') d++; } }
  return { d, t };
}
function toggleLine(text, idx) {
  const lines = text.split('\n');
  if (lines[idx] && CK.test(lines[idx])) lines[idx] = lines[idx].replace(/- \[( |x|X)\]/, (m, c) => c === ' ' ? '- [x]' : '- [ ]');
  return lines.join('\n');
}

/* ============ Rendu ============ */
const tagsHtml = t => t && t.length ? `<div class="tags">${t.map(x => `<span class="tag">#${esc(x)}</span>`).join('')}</div>` : '';
const textOf = o => [o.title, o.body ?? o.desc, (o.tags || []).join(' ')].join('\n').toLowerCase();
const matchQ = o => !ui.q || textOf(o).includes(ui.q);

function dueInfo(d) {
  if (!d) return null;
  const t = ymd(new Date());
  const label = d === t ? 'Aujourd’hui' : d === ymd(addDays(new Date(), 1)) ? 'Demain' : new Date(d + 'T00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return { label, cls: d < t ? 'late' : d === t ? 'today' : '' };
}

function render() {
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
  $('#cNotes').textContent = S.notes.filter(n => !n.archived).length;
  $('#cTasks').textContent = S.tasks.filter(t => t.status !== 'done').length;
  $('#btnView').style.display = ui.tab === 'tasks' ? '' : 'none';
  $('#btnView').innerHTML = ico(ui.view === 'list' ? 'board' : 'list');
  $('#quick').placeholder = ui.tab === 'notes' ? 'Nouvelle note…  (Entrée) · #tag' : 'Nouvelle tâche…  #tag !1-3 @auj @dem @+3';
  document.querySelectorAll('[data-dock]').forEach(b => b.classList.toggle('on', b.dataset.dock === S.settings.dock));
  $('#btnPin').classList.toggle('on', S.settings.alwaysOnTop);
  $('#btnTheme').innerHTML = ico(S.settings.theme === 'dark' ? 'sun' : 'moon');
  $('#filters').innerHTML = ui.tab === 'notes' ? notesFilters() : tasksFilters();
  $('#list').innerHTML = ui.tab === 'notes' ? renderNotes() : renderTasks();
}
let softT;
const softRender = () => { clearTimeout(softT); softT = setTimeout(render, 120); };

/* --- Notes --- */
function notesFilters() {
  const tags = [...new Set(S.notes.filter(n => !!n.archived === ui.archive).flatMap(n => n.tags))].sort();
  const chip = (act, val, label, on) => `<button class="chip${on ? ' on' : ''}" data-act="${act}" data-v="${esc(val)}">${label}</button>`;
  return `<div class="chips">${chip('archive', '0', 'Notes', !ui.archive)}${chip('archive', '1', 'Archive', ui.archive)}<span style="width:6px;flex:none"></span>${chip('tag', '', 'Tous', !ui.tag)}${tags.map(t => chip('tag', t, '#' + esc(t), ui.tag === t)).join('')}</div>`;
}
function renderNotes() {
  const a = S.notes.filter(n => !!n.archived === ui.archive && matchQ(n) && (!ui.tag || n.tags.includes(ui.tag)))
    .sort((x, y) => (y.pinned | 0) - (x.pinned | 0) || y.updated - x.updated);
  if (!a.length) return `<div class="empty"><b>${ui.archive ? 'Archive vide' : 'Aucune note'}</b><span>Tape dans le champ du bas puis Entrée,<br>ou clique sur +</span></div>`;
  return `<div class="masonry">${a.map(n => `<article class="note c-${n.color}" data-act="open-note" data-id="${n.id}">${n.pinned ? `<span class="pin">${ico('pin')}</span>` : ''}${n.title ? `<h3>${esc(n.title)}</h3>` : ''}<div class="body${n.body.length < 140 && n.body.split('\n').length < 6 ? ' short' : ''}">${renderBody(n.body)}</div>${tagsHtml(n.tags)}</article>`).join('')}</div>`;
}

/* --- Tâches --- */
function tasksFilters() {
  const smart = [['open', 'Actives'], ['today', 'Aujourd’hui'], ['week', '7 jours'], ['done', 'Terminées']];
  const chip = (act, val, label, on, extra = '') => `<button class="chip${on ? ' on' : ''}" data-act="${act}" data-v="${esc(val)}">${extra}${label}</button>`;
  const projChips = [chip('project', 'all', 'Tous', ui.project === 'all'), chip('project', 'none', 'Boîte de réception', ui.project === 'none')]
    .concat(S.projects.map(p => chip('project', p.id, esc(p.name), ui.project === p.id, `<span class="pd d-${p.color}"></span>`) + (ui.project === p.id ? `<button class="chip" data-act="project-edit" data-id="${p.id}" title="Modifier le projet">${ico('edit')}</button>` : '')))
    .concat(`<button class="chip" data-act="project-new" title="Nouveau projet">${ico('plus')} Projet</button>`).join('');
  return (ui.view === 'list' ? `<div class="chips">${smart.map(([k, l]) => chip('smart', k, l, ui.smart === k)).join('')}</div>` : '') + `<div class="chips">${projChips}</div>`;
}
const prioRank = t => 3 - (t.prio || 0);
function sortTasks(a) {
  return a.sort((x, y) => prioRank(x) - prioRank(y) || (x.due || '9999') .localeCompare(y.due || '9999') || x.created - y.created);
}
function taskVisible(t) {
  if (!(ui.project === 'all' || (ui.project === 'none' ? !t.project : t.project === ui.project))) return false;
  if (!matchQ(t)) return false;
  if (ui.tag && !t.tags.includes(ui.tag)) return false;
  if (ui.view === 'board') return true;
  const today = ymd(new Date()), week = ymd(addDays(new Date(), 7));
  switch (ui.smart) {
    case 'open': return t.status !== 'done';
    case 'today': return t.status !== 'done' && t.due && t.due <= today;
    case 'week': return t.status !== 'done' && t.due && t.due <= week;
    case 'done': return t.status === 'done';
  }
  return true;
}
function taskCard(t) {
  const p = getProj(t.project), di = dueInfo(t.due), pr = progress(t.desc);
  const badges = [
    p && ui.project === 'all' ? `<span class="badge"><span class="pd d-${p.color}"></span>${esc(p.name)}</span>` : '',
    di ? `<span class="badge ${di.cls}">${ico('cal')}${di.label}</span>` : '',
    t.prio ? `<span class="badge p${t.prio}">${ico('flag')}${PRIO[t.prio]}</span>` : '',
    pr.t ? `<span class="badge">${ico('sub')}${pr.d}/${pr.t}</span>` : '',
    ...t.tags.map(x => `<span class="badge">#${esc(x)}</span>`)
  ].join('');
  return `<div class="task ${t.status}" data-act="open-task" data-id="${t.id}" draggable="true">
    <button class="chk" data-act="toggle-task" data-id="${t.id}" title="Terminer">${ico('check')}</button>
    <div class="tmain"><div class="ttitle">${esc(t.title)}</div>${badges ? `<div class="tmeta">${badges}</div>` : ''}</div>
    ${t.status === 'todo' ? `<button class="ib go" data-act="start-task" data-id="${t.id}" title="Démarrer">${ico('play')}</button>` : ''}</div>`;
}
function renderTasks() {
  const all = S.tasks.filter(taskVisible);
  if (ui.view === 'board') {
    return `<div class="board">${STATUS.map(([k, l]) => {
      const a = sortTasks(all.filter(t => t.status === k));
      return `<div class="col" data-col="${k}"><div class="grp">${l} <b>${a.length}</b></div><div class="cards">${a.map(taskCard).join('')}</div></div>`;
    }).join('')}</div>`;
  }
  if (!all.length) return `<div class="empty"><b>${ui.smart === 'done' ? 'Rien de terminé' : 'Rien à faire 🎉'}</b><span>Ajoute une tâche ci-dessous.</span></div>`;
  if (ui.smart === 'open') {
    return STATUS.slice(0, 2).reverse().map(([k, l]) => {
      const a = sortTasks(all.filter(t => t.status === k));
      return a.length ? `<div class="grp">${l} <b>${a.length}</b></div>${a.map(taskCard).join('')}` : '';
    }).join('');
  }
  return sortTasks(all).map(taskCard).join('');
}

/* ============ Fiche d'édition ============ */
function renderSheet() {
  const el = $('#sheet'), s = ui.sheet;
  if (!s) { el.hidden = true; el.innerHTML = ''; return; }
  let html = '';
  if (s.type === 'note') html = noteSheet(getNote(s.id));
  else if (s.type === 'task') html = taskSheet(getTask(s.id));
  else html = projectSheet(s.id ? getProj(s.id) : null);
  el.innerHTML = `<div style="position:absolute;inset:0" data-sa="close"></div>${html}`;
  el.hidden = false;
  wireSheet();
  const first = $('.s-title', el) || $('.s-in', el);
  if (first && !first.value) first.focus();
}
const dots = cur => COLORS.map(c => `<button class="dot d-${c}${c === cur ? ' on' : ''}" data-color="${c}" title="${c}"></button>`).join('');
function noteSheet(n) {
  return `<div class="sheet c-${n.color}" style="position:relative">
  <div class="s-top">${dots(n.color)}<span class="grow"></span>
    <button class="ib${n.pinned ? ' on' : ''}" data-sa="pin" title="Épingler">${ico('pin')}</button>
    <button class="ib" data-sa="archive" title="${n.archived ? 'Désarchiver' : 'Archiver'}">${ico('archive')}</button>
    <button class="ib danger" data-sa="del" title="Supprimer">${ico('trash')}</button>
    <button class="ib" data-sa="close" title="Fermer (Échap)">${ico('x')}</button></div>
  <input class="s-title" placeholder="Titre" value="${esc(n.title)}">
  <div class="s-tools">${toolBtns()}</div>
  <textarea class="s-body" spellcheck="false" placeholder="Écris ici…  ( - [ ] = case à cocher · ${'```'} = bloc de code )">${esc(n.body)}</textarea>
  <input class="s-tags" placeholder="Tags : infra, urgent" value="${esc(n.tags.join(', '))}"></div>`;
}
const toolBtns = () => `<button class="ib" data-ins="check" title="Case à cocher">${ico('checksq')}</button><button class="ib" data-ins="bullet" title="Puce">${ico('bullet')}</button><button class="ib" data-ins="head" title="Titre">${ico('head')}</button><button class="ib" data-ins="code" title="Bloc de code">${ico('code')}</button>`;
function taskSheet(t) {
  const seg = (key, items, cur) => `<div class="segb">${items.map(([v, l]) => `<button data-set="${key}:${v}" class="${String(cur) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  return `<div class="sheet plain" style="position:relative">
  <div class="s-top"><span class="grow"></span>
    <button class="ib danger" data-sa="del" title="Supprimer">${ico('trash')}</button>
    <button class="ib" data-sa="close" title="Fermer (Échap)">${ico('x')}</button></div>
  <input class="s-title" placeholder="Titre de la tâche" value="${esc(t.title)}">
  <div class="lbl">Statut</div>${seg('status', STATUS, t.status)}
  <div class="lbl">Priorité</div>${seg('prio', PRIO.map((l, i) => [i, l]), t.prio)}
  <div class="lbl">Échéance</div>
  <div class="row"><input type="date" class="s-in" id="sDue" value="${t.due || ''}" style="flex:1">
    <div class="segb"><button data-due="0">Auj.</button><button data-due="1">Dem.</button><button data-due="7">+7j</button><button data-due="x">✕</button></div></div>
  <div class="lbl">Projet</div>
  <select id="sProj"><option value="">Boîte de réception</option>${S.projects.map(p => `<option value="${p.id}"${p.id === t.project ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
  <div class="lbl">Description / sous-tâches</div>
  <div class="s-tools">${toolBtns()}</div>
  <textarea class="s-body" style="min-height:110px" spellcheck="false" placeholder="Notes, commandes… (- [ ] pour des sous-tâches)">${esc(t.desc)}</textarea>
  <input class="s-tags" placeholder="Tags : réseau, urgent" value="${esc(t.tags.join(', '))}"></div>`;
}
function projectSheet(p) {
  const cur = p ? p.color : COLORS[S.projects.length % COLORS.length];
  return `<div class="sheet plain" style="position:relative"><div class="s-top"><b>${p ? 'Modifier le projet' : 'Nouveau projet'}</b><span class="grow"></span>
    <button class="ib" data-sa="close">${ico('x')}</button></div>
  <input class="s-in" id="pName" placeholder="Nom du projet" value="${esc(p ? p.name : '')}">
  <div class="s-top" id="pDots">${dots(cur)}</div>
  <div class="row">${p ? '<button class="btn danger" data-sa="del">Supprimer</button>' : ''}<span class="grow"></span><button class="btn primary" data-sa="psave">Enregistrer</button></div></div>`;
}

let draftColor = null;
function wireSheet() {
  const s = ui.sheet, el = $('#sheet');
  if (s.type === 'project') {
    draftColor = $('#pDots .dot.on')?.dataset.color || 'blue';
    $('#pName').addEventListener('keydown', e => { if (e.key === 'Enter') saveProject(); });
    return;
  }
  const o = s.type === 'note' ? getNote(s.id) : getTask(s.id), field = s.type === 'note' ? 'body' : 'desc';
  const touch = () => { o.updated = now(); save(); softRender(); };
  $('.s-title', el).oninput = e => { o.title = e.target.value; touch(); };
  const ta = $('.s-body', el);
  ta.oninput = () => { o[field] = ta.value; touch(); };
  ta.onkeydown = e => listKeys(e, ta, () => { o[field] = ta.value; touch(); });
  $('.s-tags', el).oninput = e => { o.tags = parseTags(e.target.value); touch(); };
  if (s.type === 'task') {
    $('#sDue').oninput = e => { o.due = e.target.value || null; touch(); };
    $('#sProj').onchange = e => { o.project = e.target.value || null; touch(); };
  }
}
const parseTags = v => [...new Set(v.split(/[\s,]+/).map(x => x.replace(/^#/, '').toLowerCase()).filter(Boolean))];

/* Continuation automatique des listes + insertion d'outils */
function listKeys(e, ta, changed) {
  if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && ta.selectionStart === ta.selectionEnd) {
    const pos = ta.selectionStart, start = ta.value.lastIndexOf('\n', pos - 1) + 1, line = ta.value.slice(start, pos);
    const m = line.match(/^(\s*)(- \[[ xX]\] |- |\* |\d+\. )(.*)$/);
    if (m) {
      e.preventDefault();
      if (!m[3].trim()) { ta.setRangeText('', start, pos, 'end'); }
      else {
        let mark = m[2].startsWith('- [') ? '- [ ] ' : /^\d+\./.test(m[2]) ? (parseInt(m[2], 10) + 1) + '. ' : m[2];
        ta.setRangeText('\n' + m[1] + mark, pos, pos, 'end');
      }
      changed();
    }
  }
  if (e.key === 'Tab') {
    e.preventDefault();
    ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end'); changed();
  }
}
function insertTool(kind) {
  const ta = $('#sheet .s-body'); if (!ta) return;
  const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd;
  if (kind === 'code') {
    const sel = v.slice(a, b);
    const pre = a > 0 && v[a - 1] !== '\n' ? '\n' : '';
    ta.setRangeText(`${pre}\`\`\`\n${sel}\n\`\`\`\n`, a, b, 'end');
    const p = a + pre.length + 4; ta.setSelectionRange(p, p + sel.length);
  } else {
    const prefix = { check: '- [ ] ', bullet: '- ', head: '## ' }[kind];
    const start = v.lastIndexOf('\n', a - 1) + 1;
    ta.setRangeText(prefix, start, start, 'end');
    ta.setSelectionRange(a + prefix.length, b + prefix.length);
  }
  ta.focus(); ta.dispatchEvent(new Event('input'));
}

function openSheet(s) { ui.sheet = s; renderSheet(); }
function closeSheet() {
  const s = ui.sheet; if (!s) return;
  if (s.type === 'note') { const n = getNote(s.id); if (n && !n.title.trim() && !n.body.trim()) S.notes = S.notes.filter(x => x !== n); }
  if (s.type === 'task') { const t = getTask(s.id); if (t && !t.title.trim()) S.tasks = S.tasks.filter(x => x !== t); }
  ui.sheet = null; renderSheet(); save(); render();
}
function saveProject() {
  const name = $('#pName').value.trim(); if (!name) { $('#pName').focus(); return; }
  const id = ui.sheet.id;
  if (id) { const p = getProj(id); p.name = name; p.color = draftColor; }
  else { const p = { id: uid(), name, color: draftColor }; S.projects.push(p); ui.project = p.id; }
  ui.sheet = null; renderSheet(); save(); render();
}

/* ============ Actions ============ */
let undoSnap = null, toastT;
function snapshot() { undoSnap = JSON.stringify(S); }
function toast(msg, withUndo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${withUndo ? '<button data-sa="undo">Annuler</button>' : ''}`;
  t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 5000);
}
function setStatus(t, st) { t.status = st; t.completedAt = st === 'done' ? now() : null; t.updated = now(); }
function newNote(open) {
  const n = { id: uid(), title: '', body: '', color: COLORS[S.notes.length % COLORS.length], pinned: false, archived: false, tags: [], created: now(), updated: now() };
  S.notes.unshift(n); if (open) openSheet({ type: 'note', id: n.id }); return n;
}
function newTask() {
  const t = { id: uid(), title: '', desc: '', project: S.projects.find(p => p.id === ui.project) ? ui.project : null, status: 'todo', prio: 0, due: null, tags: [], created: now(), updated: now(), completedAt: null };
  S.tasks.push(t); openSheet({ type: 'task', id: t.id });
}
function parseQuick(txt) {
  let prio = 0, due = null; const tags = [];
  txt = txt
    .replace(/(^|\s)!([1-3])(?=\s|$)/g, (m, a, n) => { prio = +n; return a; })
    .replace(/(^|\s)#([^\s#]+)/g, (m, a, t) => { tags.push(t.toLowerCase()); return a; })
    .replace(/(^|\s)@(auj|dem|\+\d+|\d{4}-\d{2}-\d{2})(?=\s|$)/g, (m, a, d) => {
      due = d === 'auj' ? ymd(new Date()) : d === 'dem' ? ymd(addDays(new Date(), 1)) : d[0] === '+' ? ymd(addDays(new Date(), +d.slice(1))) : d; return a;
    });
  return { title: txt.trim().replace(/\s+/g, ' '), prio, due, tags: [...new Set(tags)] };
}
function quickAdd(open) {
  const inp = $('#quick'), raw = inp.value.trim(); if (!raw) return;
  const q = parseQuick(raw); if (!q.title) return;
  if (ui.tab === 'notes') { const n = newNote(false); n.title = q.title; n.tags = q.tags; if (open) openSheet({ type: 'note', id: n.id }); }
  else {
    const pj = S.projects.find(p => p.id === ui.project) ? ui.project : null;
    S.tasks.push({ id: uid(), title: q.title, desc: '', project: pj, status: 'todo', prio: q.prio, due: q.due, tags: q.tags, created: now(), updated: now(), completedAt: null });
  }
  inp.value = ''; save(); render();
}

document.addEventListener('click', async e => {
  const a = e.target.closest('[data-act]'), sa = e.target.closest('[data-sa]');
  const link = e.target.closest('a[data-url]');
  if (link) { e.preventDefault(); e.stopPropagation(); api.openExternal(link.dataset.url); return; }

  // case à cocher dans une carte de note
  const ck = e.target.closest('.ck');
  if (ck && e.target.closest('.note')) {
    e.preventDefault(); e.stopPropagation();
    const n = getNote(e.target.closest('.note').dataset.id);
    n.body = toggleLine(n.body, +ck.dataset.line); n.updated = now(); save(); render(); return;
  }
  if (!e.target.closest('#menu') && !e.target.closest('#btnMenu')) $('#menu').hidden = true;

  if (sa) return sheetAction(sa.dataset.sa);
  const col = e.target.closest('[data-color]');
  if (col && ui.sheet) {
    if (ui.sheet.type === 'project') { draftColor = col.dataset.color; document.querySelectorAll('#pDots .dot').forEach(d => d.classList.toggle('on', d === col)); return; }
    const n = getNote(ui.sheet.id); n.color = col.dataset.color; n.updated = now();
    $('#sheet .sheet').className = `sheet c-${n.color}`;
    document.querySelectorAll('#sheet .dot').forEach(d => d.classList.toggle('on', d === col)); save(); softRender(); return;
  }
  const ins = e.target.closest('[data-ins]'); if (ins) return insertTool(ins.dataset.ins);
  const set = e.target.closest('[data-set]');
  if (set && ui.sheet) {
    const [k, v] = set.dataset.set.split(':'), t = getTask(ui.sheet.id);
    if (k === 'status') setStatus(t, v); else t[k] = +v;
    t.updated = now(); save(); renderSheet(); softRender(); return;
  }
  const due = e.target.closest('[data-due]');
  if (due && ui.sheet) {
    const t = getTask(ui.sheet.id), v = due.dataset.due;
    t.due = v === 'x' ? null : ymd(addDays(new Date(), +v)); $('#sDue').value = t.due || ''; t.updated = now(); save(); softRender(); return;
  }
  const dk = e.target.closest('[data-dock]');
  if (dk) { S.settings.dock = dk.dataset.dock; save(); applyWin(); render(); return; }
  if (!a) return;
  const id = a.dataset.id, v = a.dataset.v;
  switch (a.dataset.act) {
    case 'tab': ui.tab = a.dataset.tab; ui.tag = null; render(); break;
    case 'view': ui.view = ui.view === 'list' ? 'board' : 'list'; render(); break;
    case 'smart': ui.smart = v; render(); break;
    case 'project': ui.project = v; render(); break;
    case 'project-new': openSheet({ type: 'project' }); break;
    case 'project-edit': openSheet({ type: 'project', id }); break;
    case 'archive': ui.archive = v === '1'; ui.tag = null; render(); break;
    case 'tag': ui.tag = v || null; render(); break;
    case 'open-note': openSheet({ type: 'note', id }); break;
    case 'open-task': openSheet({ type: 'task', id }); break;
    case 'toggle-task': { e.stopPropagation(); const t = getTask(id); setStatus(t, t.status === 'done' ? 'todo' : 'done'); save(); render(); break; }
    case 'start-task': { e.stopPropagation(); setStatus(getTask(id), 'doing'); save(); render(); break; }
  }
});

function sheetAction(act) {
  const s = ui.sheet;
  if (act === 'close') return closeSheet();
  if (act === 'undo') { if (undoSnap) { S = migrate(JSON.parse(undoSnap)); applyTheme(); save(); render(); $('#toast').hidden = true; } return; }
  if (act === 'psave') return saveProject();
  if (!s) return;
  if (s.type === 'note') {
    const n = getNote(s.id);
    if (act === 'pin') { n.pinned = !n.pinned; $('#sheet [data-sa=pin]').classList.toggle('on', n.pinned); save(); softRender(); }
    if (act === 'archive') { n.archived = !n.archived; ui.sheet = null; renderSheet(); save(); render(); toast(n.archived ? 'Note archivée' : 'Note restaurée'); }
    if (act === 'del') { snapshot(); S.notes = S.notes.filter(x => x !== n); ui.sheet = null; renderSheet(); save(); render(); toast('Note supprimée', true); }
  } else if (s.type === 'task' && act === 'del') {
    snapshot(); S.tasks = S.tasks.filter(x => x.id !== s.id); ui.sheet = null; renderSheet(); save(); render(); toast('Tâche supprimée', true);
  } else if (s.type === 'project' && act === 'del') {
    snapshot(); S.tasks.forEach(t => { if (t.project === s.id) t.project = null; });
    S.projects = S.projects.filter(p => p.id !== s.id); ui.project = 'all'; ui.sheet = null; renderSheet(); save(); render(); toast('Projet supprimé (tâches conservées)', true);
  }
}

/* Glisser-déposer Kanban */
let dragId = null;
document.addEventListener('dragstart', e => { const t = e.target.closest?.('.task'); if (t) { dragId = t.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); } });
document.addEventListener('dragover', e => { const c = e.target.closest?.('.col'); if (c && dragId) { e.preventDefault(); document.querySelectorAll('.col').forEach(x => x.classList.toggle('over', x === c)); } });
document.addEventListener('drop', e => {
  const c = e.target.closest?.('.col'); document.querySelectorAll('.col').forEach(x => x.classList.remove('over'));
  if (c && dragId) { e.preventDefault(); const t = getTask(dragId); if (t && t.status !== c.dataset.col) { setStatus(t, c.dataset.col); save(); render(); } }
  dragId = null;
});
document.addEventListener('dragend', () => { dragId = null; document.querySelectorAll('.col').forEach(x => x.classList.remove('over')); });

/* ============ Menu ============ */
function renderMenu() {
  const st = S.settings, sw = on => `<span class="sw${on ? ' on' : ''}"></span>`;
  $('#menu').innerHTML = `
    <div style="padding:6px 10px 2px"><div class="lbl" style="margin-bottom:4px">Largeur du panneau : <span id="wv">${st.width}</span> px</div><input type="range" id="wRange" min="300" max="800" step="10" value="${st.width}"></div>
    <button class="mi" data-m="autoHide">Masquage auto (survol du bord)${sw(st.autoHide)}</button>
    <button class="mi" data-m="login">Lancer au démarrage${sw(st.openAtLogin)}</button>
    <hr>
    <button class="mi" data-m="expJson">Exporter (JSON, sauvegarde)</button>
    <button class="mi" data-m="expMd">Exporter (Markdown)</button>
    <button class="mi" data-m="import">Importer un JSON…</button>
    <button class="mi" data-m="folder">Ouvrir le dossier de données</button>
    <hr>
    <button class="mi" data-m="quit">Quitter NoteDock</button>`;
  const r = $('#wRange');
  r.oninput = () => { $('#wv').textContent = r.value; };
  r.onchange = () => { S.settings.width = +r.value; save(); applyWin(); };
}
$('#menu').addEventListener('click', async e => {
  const b = e.target.closest('[data-m]'); if (!b) return;
  const m = b.dataset.m, st = S.settings;
  if (m === 'autoHide') { st.autoHide = !st.autoHide; save(); applyWin(); renderMenu(); }
  else if (m === 'login') { st.openAtLogin = !st.openAtLogin; save(); applyWin(); renderMenu(); }
  else if (m === 'expJson') { await flush(); api.exportFile(`notedock-${ymd(new Date())}.json`, JSON.stringify(S, null, 2)); }
  else if (m === 'expMd') { api.exportFile(`notedock-${ymd(new Date())}.md`, toMarkdown()); }
  else if (m === 'import') {
    const txt = await api.importFile(); if (!txt) return;
    try {
      const d = migrate(JSON.parse(txt));
      if (!confirm(`Remplacer les données actuelles par ${d.notes.length} notes et ${d.tasks.length} tâches ?`)) return;
      snapshot(); const keep = S.settings; S = d; S.settings = keep; save(); render(); toast('Import terminé', true);
    } catch { toast('Fichier invalide'); }
    $('#menu').hidden = true;
  }
  else if (m === 'folder') api.openData();
  else if (m === 'quit') api.quit();
});
function toMarkdown() {
  const out = ['# NoteDock — export ' + ymd(new Date()), '', '## Tâches', ''];
  const groups = [[null, 'Boîte de réception'], ...S.projects.map(p => [p.id, p.name])];
  for (const [pid, name] of groups) {
    const ts = S.tasks.filter(t => (t.project || null) === pid); if (!ts.length) continue;
    out.push(`### ${name}`, '');
    for (const t of ts) {
      out.push(`- [${t.status === 'done' ? 'x' : ' '}] ${t.title}${t.status === 'doing' ? ' *(en cours)*' : ''}${t.due ? ` — ${t.due}` : ''}${t.prio ? ` — P${t.prio}` : ''}${t.tags.length ? ' ' + t.tags.map(x => '#' + x).join(' ') : ''}`);
      if (t.desc.trim()) out.push(...t.desc.split('\n').map(l => '    ' + l));
    }
    out.push('');
  }
  out.push('## Notes', '');
  for (const n of S.notes) out.push(`### ${n.title || '(sans titre)'}${n.archived ? ' *(archivée)*' : ''}`, '', n.body, n.tags.length ? '\n' + n.tags.map(x => '#' + x).join(' ') : '', '');
  return out.join('\n');
}

/* ============ Événements globaux ============ */
$('#btnMenu').onclick = e => { e.stopPropagation(); const m = $('#menu'); m.hidden = !m.hidden; if (!m.hidden) renderMenu(); };
$('#btnPin').onclick = () => { S.settings.alwaysOnTop = !S.settings.alwaysOnTop; save(); applyWin(); render(); };
$('#btnTheme').onclick = () => { S.settings.theme = S.settings.theme === 'dark' ? 'light' : 'dark'; applyTheme(); save(); render(); };
$('#btnHide').onclick = () => api.hide();
$('#btnAdd').onclick = () => { if ($('#quick').value.trim()) quickAdd(true); else if (ui.tab === 'notes') newNote(true); else newTask(); };
$('#search').oninput = e => { ui.q = e.target.value.trim().toLowerCase(); render(); };
$('#quick').onkeydown = e => { if (e.key === 'Enter') quickAdd(e.shiftKey); };
$('#sheet').addEventListener('keydown', e => { if (e.key === 'Enter' && e.ctrlKey) closeSheet(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (ui.sheet) closeSheet(); else if (!$('#menu').hidden) $('#menu').hidden = true;
    else if (ui.q) { $('#search').value = ''; ui.q = ''; render(); }
  } else if (e.ctrlKey && e.key.toLowerCase() === 'f') { e.preventDefault(); $('#search').focus(); $('#search').select(); }
  else if (e.ctrlKey && e.key.toLowerCase() === 'n' && !ui.sheet) { e.preventDefault(); $('#btnAdd').click(); }
  else if (e.ctrlKey && e.key === '1') { ui.tab = 'notes'; render(); }
  else if (e.ctrlKey && e.key === '2') { ui.tab = 'tasks'; render(); }
});
api.onSettings(p => { Object.assign(S.settings, p); save(); render(); });
api.onQuick(() => { $('#quick').focus(); });
$('#dockSeg .ib[data-dock=left]').innerHTML = ico('dockL');
$('#dockSeg .ib[data-dock=float]').innerHTML = ico('float');
$('#dockSeg .ib[data-dock=right]').innerHTML = ico('dockR');
$('#btnPin').innerHTML = ico('pin');
$('#btnMenu').innerHTML = ico('more');
$('#btnHide').innerHTML = ico('hide');
$('#btnAdd').innerHTML = ico('plus');
$('.sicon').innerHTML = ico('search');

/* ============ Démarrage ============ */
(async () => {
  let raw = null;
  try { raw = await api.load(); } catch { /* première exécution */ }
  try { S = migrate(raw ? JSON.parse(raw) : null); } catch { S = seed(); }
  applyTheme(); applyWin(); render();
})();
})();
