import { addDays, ymd } from './dates.js';

const textOf = o => [o.title, o.body ?? o.desc, (o.tags || []).join(' ')].join('\n').toLowerCase();
export const matchQuery = (o, q) => !q || textOf(o).includes(q);

export function visibleNotes(state, ui) {
  return state.notes
    .filter(n => n.archived === ui.archive && matchQuery(n, ui.q) && (!ui.tag || n.tags.includes(ui.tag)))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated - a.updated);
}

/** Tags présents dans les notes (archivées ou non selon `archive`). */
export const noteTags = (state, archive) =>
  [...new Set(state.notes.filter(n => n.archived === archive).flatMap(n => n.tags))].sort();

export function sortTasks(arr) {
  return arr.sort((x, y) =>
    (y.prio || 0) - (x.prio || 0) ||
    (x.due || '9999').localeCompare(y.due || '9999') ||
    x.created - y.created);
}

export function taskVisible(t, ui, today = new Date()) {
  const inProject = ui.project === 'all' || (ui.project === 'none' ? !t.project : t.project === ui.project);
  if (!inProject || !matchQuery(t, ui.q)) return false;
  if (ui.tag && !t.tags.includes(ui.tag)) return false;
  if (ui.view === 'board') return true;
  const day = ymd(today), week = ymd(addDays(today, 7));
  switch (ui.smart) {
    case 'open': return t.status !== 'done';
    case 'today': return t.status !== 'done' && !!t.due && t.due <= day;
    case 'week': return t.status !== 'done' && !!t.due && t.due <= week;
    case 'done': return t.status === 'done';
    default: return true;
  }
}

export const visibleTasks = (state, ui, today) => state.tasks.filter(t => taskVisible(t, ui, today));

export const openTaskCount = state => state.tasks.filter(t => t.status !== 'done').length;
export const activeNoteCount = state => state.notes.filter(n => !n.archived).length;
