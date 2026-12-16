import { createSeed, loadState, sanitize } from './core/schema.js';

// Store unique : état + sauvegarde fiable (debounce, file d'attente, ré-essais) + annulation à un niveau.
let api = null;
let state = null;
let readOnly = false;
let dirty = false;
let saving = false;
let again = false;
let timer = null;
let retryTimer = null;
let undoSnap = null;
let renderQueued = false;
const renderSubs = new Set();
const statusSubs = new Set();

const raf = fn => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 16));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const notify = s => statusSubs.forEach(f => f(s));

export const init = a => { api = a; };
export const get = () => state;
export const isReadOnly = () => readOnly;
export const onRender = fn => renderSubs.add(fn);
/** Statuts : { kind: 'saved' } | { kind: 'error', message } | { kind: 'readonly' } */
export const onStatus = fn => statusSubs.add(fn);

export function emit() {
  if (renderQueued) return;
  renderQueued = true;
  raf(() => { renderQueued = false; renderSubs.forEach(f => f(state)); });
}

/** Charge l'état. Renvoie des infos pour l'UI : { recovered, source, newer, unreadable, fixes, first }. */
export async function load() {
  const info = { recovered: false, source: null, newer: null, unreadable: false, fixes: 0, first: false };
  let res = null;
  try { res = await api.load(); } catch { /* traité comme première exécution */ }
  if (res && res.text) {
    info.recovered = !!res.recovered;
    info.source = res.source;
    try {
      const r = loadState(res.text);
      if (r.newer) { info.newer = r.version; readOnly = true; state = createSeed(); }
      else { state = r.state; info.fixes = r.fixes; }
    } catch {
      info.unreadable = true; readOnly = true; state = createSeed();
    }
  } else {
    info.first = true;
    state = createSeed();
    dirty = true; schedule();
  }
  return info;
}

export function mutate(fn) {
  if (readOnly) { notify({ kind: 'readonly' }); return false; }
  fn(state);
  dirty = true;
  schedule();
  emit();
  return true;
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => { persist(); }, 250);
}

/** Écrit l'état. Renvoie true si tout est sur disque. Les échecs sont ré-essayés toutes les 5 s. */
async function persist() {
  if (readOnly) return true;
  if (saving) { again = true; return false; }
  saving = true;
  let ok = true;
  try {
    do {
      again = false;
      if (!dirty) break;
      dirty = false;
      let r;
      // Un rejet (IPC refusé, processus principal occupé…) doit laisser l'état « à écrire » : sinon le nouvel essai
      // ne réécrivait rien et la fermeture partait sans sauvegarde.
      try { r = await api.save(JSON.stringify(state)); } catch (e) { dirty = true; throw e; }
      if (!r || !r.ok) { dirty = true; throw new Error((r && r.error) || 'écriture impossible'); }
      notify({ kind: 'saved' });
    } while (again);
  } catch (e) {
    ok = false;
    notify({ kind: 'error', message: e.message });
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => { persist(); }, 5000);
  } finally {
    saving = false;
  }
  return ok;
}

/** Attend que tout soit écrit (fermeture de l'app). Borné à ~3 s. */
export async function flush() {
  clearTimeout(timer);
  for (let i = 0; i < 150 && (dirty || saving); i++) {
    if (!saving) { if (!(await persist())) break; } else await sleep(20);
  }
}
export const retryNow = () => { clearTimeout(retryTimer); return persist(); };

/* ---- Annulation (1 niveau) ---- */
export const snapshot = () => { undoSnap = JSON.stringify(state); };
export function undo() {
  if (!undoSnap || readOnly) return false;
  const { state: s } = sanitize(JSON.parse(undoSnap));
  s.settings = state.settings; // l'annulation ne touche jamais aux réglages
  state = s; undoSnap = null; dirty = true; schedule(); emit();
  return true;
}

/** Remplace tout le contenu (import) en conservant les réglages de cette machine. */
export function replaceContent(next) {
  snapshot();
  next.settings = state.settings;
  state = next; dirty = true; schedule(); emit();
}
