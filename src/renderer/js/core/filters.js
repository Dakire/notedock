import { addDays, ymd } from './dates.js';
import { parseSearch, matchSearch, choosesState } from './search.js';
import { effectiveDue } from './subtasks.js';

/** Requête de recherche (syntaxe : core/search.js). Une note verrouillée n'est cherchée que par son titre et ses tags. */
export const matchQuery = (o, q, today) => !q || matchSearch(o, parseSearch(q), today);

/** Ordre d'affichage des notes : épinglées d'abord, puis ordre manuel, puis plus récentes. */
export const compareNotes = (a, b) => Number(b.pinned) - Number(a.pinned) || a.order - b.order || b.updated - a.updated;

export function visibleNotes(state, ui) {
  const p = parseSearch(ui.q), own = choosesState(p); // « is:archivée » : l'archive, quelle que soit la vue
  return state.notes
    .filter(n => (own || n.archived === ui.archive) && matchSearch(n, p) && (!ui.tag || n.tags.includes(ui.tag)))
    .sort(compareNotes);
}

/** Tags présents dans les notes (archivées ou non selon `archive`). */
export const noteTags = (state, archive) =>
  [...new Set(state.notes.filter(n => n.archived === archive).flatMap(n => n.tags))].sort();

/** `mode` : 'manual' (ordre glissé-déposé) ou 'smart' (priorité puis échéance). Épinglées d'abord dans les deux cas. */
export const compareTasks = (mode = 'manual') => (x, y) => Number(!!y.pinned) - Number(!!x.pinned) || (mode === 'smart'
  ? (y.prio || 0) - (x.prio || 0) || (x.due || '9999').localeCompare(y.due || '9999') || x.created - y.created
  : x.order - y.order || x.created - y.created);
export const sortTasks = (arr, mode = 'manual') => arr.sort(compareTasks(mode));

export function taskVisible(t, ui, today = new Date()) {
  const inProject = ui.project === 'all' || (ui.project === 'none' ? !t.project : t.project === ui.project);
  const p = parseSearch(ui.q);
  if (!inProject || !matchSearch(t, p, today)) return false;
  if (ui.tag && !t.tags.includes(ui.tag)) return false;
  if (choosesState(p)) return true; // la requête choisit l'état (is:archivée, is:terminée, is:ouverte) : filtre de période ignoré
  if (t.archived) return ui.view !== 'board' && ui.smart === 'archived';
  if (ui.view === 'board') return true;
  const day = ymd(today), week = ymd(addDays(today, 7));
  switch (ui.smart) {
    case 'open': return t.status !== 'done';
    // Échéance effective : celle de la tâche ou de sa prochaine sous-tâche datée (« - [ ] … @2026-12-19 »).
    case 'today': { if (t.status === 'done') return false; const d = effectiveDue(t); return !!d && d <= day; }
    case 'week': { if (t.status === 'done') return false; const d = effectiveDue(t); return !!d && d <= week; }
    case 'done': return t.status === 'done';
    case 'archived': return false;
    default: return true;
  }
}

export const visibleTasks = (state, ui, today) => state.tasks.filter(t => taskVisible(t, ui, today));

export const openTaskCount = state => state.tasks.filter(t => t.status !== 'done' && !t.archived).length;
export const activeNoteCount = state => state.notes.filter(n => !n.archived).length;
