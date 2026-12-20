import { createSeed, loadState } from './core/schema.js';
import { capture, diff, apply, createHistory } from './core/undo.js';
import { t, setLang, detectLang } from './i18n/index.js';

// Store unique : état + sauvegarde fiable (debounce, file d'attente, ré-essais) + annuler / rétablir.
let api = null;
let state = null;
let readOnly = false;
let dirty = false;
let saving = false;
let again = false;
let timer = null;
let retryTimer = null;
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

/** Données d'exemple dans la langue du système (nouveau profil, ou affichage en lecture seule). */
const seed = () => { const lang = detectLang(); setLang(lang); return createSeed(new Date(), lang); };

/** Charge l'état. Renvoie des infos pour l'UI : { recovered, source, newer, unreadable, fixes, first }. */
export async function load() {
  const info = { recovered: false, source: null, newer: null, unreadable: false, fixes: 0, first: false };
  let res = null;
  // Un échec de lecture n'est JAMAIS une première exécution : écrire les données d'exemple écraserait le vrai fichier.
  try { res = await api.load(); } catch (e) { res = { text: null, error: String((e && e.message) || e) }; }
  if (res && res.error && !res.text) {
    info.unreadable = true; info.error = res.error; readOnly = true; state = seed();
  } else if (res && res.text) {
    info.recovered = !!res.recovered;
    info.source = res.source;
    try {
      const r = loadState(res.text);
      if (r.newer) { info.newer = r.version; readOnly = true; state = seed(); }
      else { state = r.state; info.fixes = r.fixes; }
    } catch {
      info.unreadable = true; readOnly = true; state = seed();
    }
  } else {
    info.first = true;
    state = seed();
    dirty = true; schedule();
  }
  setLang(state.settings.lang); // fichier d'avant la 0.2.21 : français ; nouveau profil : langue du système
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
      if (!r || !r.ok) { dirty = true; throw new Error((r && r.error) || t('écriture impossible')); }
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

/* ---- Annuler / rétablir (plusieurs niveaux, différences élément par élément : voir core/undo.js) ---- */
const hist = createHistory();
const historySubs = new Set();
export const onHistory = fn => historySubs.add(fn);
const notifyHistory = () => historySubs.forEach(f => f(hist.size));

/**
 * Action de liste annulable : applique `fn` comme `mutate` et retient ce qu'elle a changé.
 * Renvoie l'entrée ({ id, label }) ou null (rien changé / lecture seule). Les réglages ne sont jamais annulés.
 */
export function record(label, fn) {
  if (readOnly) { notify({ kind: 'readonly' }); return null; }
  const cap = capture(state);
  fn(state);
  dirty = true; schedule(); emit();
  const e = hist.push(label, diff(cap, state));
  notifyHistory();
  return e;
}
/** Annule la dernière action (ou rien si `id` est donné et n'est plus la dernière). Renvoie l'entrée annulée ou null. */
export function undo(id = null) {
  if (readOnly) return null;
  const top = hist.top();
  if (!top || (id !== null && top.id !== id)) return null;
  hist.popUndo();
  apply(state, top.changes, 'undo');
  dirty = true; schedule(); emit(); notifyHistory();
  return top;
}
export function redo() {
  if (readOnly) return null;
  const e = hist.popRedo();
  if (!e) return null;
  apply(state, e.changes, 'redo');
  dirty = true; schedule(); emit(); notifyHistory();
  return e;
}
/** Retire de la pile tout ce qui concerne cet élément (appelé au verrouillage d'une note). */
export const forgetUndo = id => { hist.forget(id); notifyHistory(); };
export const canUndo = () => hist.size.undo > 0;
export const canRedo = () => hist.size.redo > 0;
export const lastAction = () => hist.top();

/** Remplace tout le contenu (import) en conservant les réglages de cette machine ; annulable. */
export function replaceContent(next, label = t('Import')) {
  return record(label, st => {
    const keep = st.settings;
    for (const k of Object.keys(st)) delete st[k];
    Object.assign(st, next, { settings: keep });
  });
}
