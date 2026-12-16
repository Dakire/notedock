// Annuler / rétablir à plusieurs niveaux (logique pure, sans DOM).
//
// Une entrée ne garde que ce que l'action a changé, élément par élément et champ par champ (pas l'état entier) :
// une synchronisation Google faite entre-temps, ou une modification d'un AUTRE élément, n'est jamais défaite.
// Les champs de liaison Google ne sont jamais annulés ; un élément ressuscité repart sans lien (il sera recréé
// chez Google plutôt que supprimé à nouveau comme « disparu »).

/** Collections suivies : tableaux d'objets à `id` (+ corbeille indexée par type:id, historique indexé par note). */
const ARRAYS = ['notes', 'tasks', 'projects', 'templates'];
export const LINK_FIELDS = ['gid', 'glist', 'ghash', 'gupdated', 'fid', 'fname', 'fmd5', 'fhash', 'calId', 'calHash'];
const SKIP = new Set([...LINK_FIELDS, 'updated']);
export const UNDO_MAX = 50;

const trashKey = e => `${e.kind}:${e.item && e.item.id}`;
function entries(state, c) {
  if (c === 'trash') return (state.trash || []).map(e => [trashKey(e), e]);
  if (c === 'history') return Object.entries(state.history || {});
  return (state[c] || []).map(x => [x.id, x]);
}
const COLLS = [...ARRAYS, 'trash', 'history'];

/**
 * Empreinte de l'état avant une action : collection -> (clé -> copie SUPERFICIELLE de l'élément), quelques ms
 * pour 4000 éléments (contre ≈ 30 ms en JSON). Les champs sont comparés par valeur (types simples) ou par
 * référence (tags, pièces jointes, contact…) : une action annulable REMPLACE un champ objet (`t.tags = [...]`),
 * elle ne le modifie jamais en place. Corbeille et historique : entrées comparées par référence.
 */
export function capture(state) {
  const cap = {};
  for (const c of COLLS) {
    const byRef = c === 'trash' || c === 'history';
    cap[c] = new Map(entries(state, c).map(([k, v]) => [k, byRef ? v : { ...v }]));
  }
  return cap;
}
const clone = v => (v === undefined ? null : structuredClone(v));
const unfreeze = f => structuredClone(f);
const pickNow = (o, keys) => Object.fromEntries(keys.map(k => [k, clone(o[k])]));

/**
 * Changements entre l'empreinte `cap` et l'état courant : [{ c, key, before, after, full }].
 * `full` : before/after sont des éléments entiers (ajout / retrait) ; sinon seulement les champs modifiés.
 */
export function diff(cap, state) {
  const out = [];
  for (const c of COLLS) {
    const prev = cap[c], now = new Map(entries(state, c));
    const byRef = c === 'trash' || c === 'history';
    for (const [k, old] of prev) {
      const cur = now.get(k);
      if (byRef) {
        if (cur === old) continue;
        out.push({ c, key: k, before: structuredClone(old), after: cur === undefined ? null : structuredClone(cur), full: true });
        continue;
      }
      if (cur === undefined) { out.push({ c, key: k, before: unfreeze(old), after: null, full: true }); continue; }
      const keys = [];
      for (const f in old) if (!SKIP.has(f) && old[f] !== cur[f]) keys.push(f);
      for (const f in cur) if (!(f in old) && !SKIP.has(f)) keys.push(f);
      if (keys.length) out.push({ c, key: k, before: Object.fromEntries(keys.map(f => [f, clone(old[f])])), after: pickNow(cur, keys), full: false });
    }
    for (const [k, v] of now) if (!prev.has(k)) out.push({ c, key: k, before: null, after: structuredClone(v), full: true });
  }
  return out;
}

const unlinked = o => { const x = structuredClone(o); for (const k of LINK_FIELDS) if (k in x) x[k] = null; return x; };

/** Applique une entrée dans un sens (`undo` : vers `before`, `redo` : vers `after`). Renvoie le nombre d'éléments touchés. */
export function apply(state, changes, dir, { now = Date.now() } = {}) {
  let n = 0;
  for (const ch of changes) {
    const target = dir === 'undo' ? ch.before : ch.after;
    if (ch.c === 'history') {
      state.history = state.history || {};
      if (target === null) delete state.history[ch.key]; else state.history[ch.key] = structuredClone(target);
      n++; continue;
    }
    const arr = ch.c === 'trash' ? (state.trash = state.trash || []) : (state[ch.c] = state[ch.c] || []);
    const idx = arr.findIndex(x => (ch.c === 'trash' ? trashKey(x) : x.id) === ch.key);
    if (target === null) { if (idx >= 0) { arr.splice(idx, 1); n++; } continue; }
    if (ch.full) {
      if (ch.c === 'trash') { if (idx >= 0) arr[idx] = structuredClone(target); else arr.push(structuredClone(target)); n++; continue; }
      if (idx >= 0) { Object.assign(arr[idx], pickContent(target)); touch(arr[idx], now); } else { const x = unlinked(target); touch(x, now); arr.push(x); }
      n++; continue;
    }
    if (idx < 0) continue; // élément disparu depuis (supprimé ailleurs) : rien à défaire sur lui
    Object.assign(arr[idx], structuredClone(target)); touch(arr[idx], now); n++;
  }
  // Un même identifiant ne doit jamais exister à la fois dans une liste et dans la corbeille.
  const live = new Set([...(state.notes || []), ...(state.tasks || [])].map(x => x.id));
  if (state.trash) state.trash = state.trash.filter(e => !(e.item && live.has(e.item.id)));
  return n;
}
const pickContent = o => Object.fromEntries(Object.entries(structuredClone(o)).filter(([k]) => !LINK_FIELDS.includes(k)));
const touch = (o, now) => { if ('updated' in o) o.updated = now; };

/** Pile bornée annuler / rétablir. */
export function createHistory(max = UNDO_MAX) {
  const undo = [], redo = [];
  let seq = 0;
  return {
    push(label, changes) {
      if (!changes.length) return null;
      const e = { id: ++seq, label, changes };
      undo.push(e); if (undo.length > max) undo.shift();
      redo.length = 0;
      return e;
    },
    top: () => undo[undo.length - 1] || null,
    popUndo() { const e = undo.pop() || null; if (e) redo.push(e); return e; },
    popRedo() { const e = redo.pop() || null; if (e) undo.push(e); return e; },
    clear() { undo.length = 0; redo.length = 0; },
    /** Oublie toute entrée qui touche l'élément `id` (note qu'on verrouille : son texte en clair ne doit plus pouvoir revenir). */
    forget(id) {
      const touches = e => e.changes.some(ch => ch.key === id || ch.key.endsWith(`:${id}`));
      for (const list of [undo, redo]) for (let i = list.length - 1; i >= 0; i--) if (touches(list[i])) list.splice(i, 1);
    },
    get size() { return { undo: undo.length, redo: redo.length }; },
    nextRedo: () => redo[redo.length - 1] || null
  };
}
