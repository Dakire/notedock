/**
 * Historique des notes : instantanés « avant édition », bornés (20 par note, ~4 M caractères au total).
 * state.history = { [noteId]: [{ at, title, body }] } (le plus récent en dernier).
 */
export const MAX_VERSIONS = 20;
export const MAX_TOTAL = 4_000_000;
const size = v => v.title.length + v.body.length;

/** Ajoute un instantané {title, body} si non vide et différent du dernier. Renvoie true si ajouté. */
export function snapshot(state, noteId, snap, now = Date.now()) {
  if (noteId === '__proto__' || !snap || (!snap.title.trim() && !snap.body.trim())) return false;
  const list = state.history[noteId] || (state.history[noteId] = []);
  const last = list[list.length - 1];
  if (last && last.title === snap.title && last.body === snap.body) return false;
  list.push({ at: now, title: snap.title, body: snap.body });
  if (list.length > MAX_VERSIONS) list.splice(0, list.length - MAX_VERSIONS);
  trim(state);
  return true;
}

/** Respecte le plafond global : retire les plus anciennes versions de toutes les notes. */
export function trim(state) {
  const all = [];
  let total = 0;
  for (const [id, list] of Object.entries(state.history)) for (const v of list) { all.push({ id, v }); total += size(v); }
  if (total <= MAX_TOTAL) return;
  all.sort((a, b) => a.v.at - b.v.at);
  for (const { id, v } of all) {
    if (total <= MAX_TOTAL) break;
    const list = state.history[id];
    list.splice(list.indexOf(v), 1); total -= size(v);
    if (!list.length) delete state.history[id];
  }
}

/** Oublie l'historique des notes qui n'existent plus (ni actives, ni en corbeille). */
export function pruneHistory(state) {
  const keep = new Set([...state.notes.map(n => n.id), ...state.trash.filter(e => e.kind === 'note').map(e => e.item.id)]);
  let n = 0;
  for (const id of Object.keys(state.history)) if (!keep.has(id)) { delete state.history[id]; n++; }
  return n;
}

export const versions = (state, noteId) => [...(state.history[noteId] || [])].reverse();

/** Restaure la version `at` : l'état courant est d'abord sauvegardé (la restauration est réversible). */
export function restoreVersion(state, note, at, now = Date.now()) {
  const v = (state.history[note.id] || []).find(x => x.at === at);
  if (!v) return false;
  const target = { title: v.title, body: v.body };
  snapshot(state, note.id, { title: note.title, body: note.body }, now);
  note.title = target.title; note.body = target.body; note.updated = now;
  return true;
}
