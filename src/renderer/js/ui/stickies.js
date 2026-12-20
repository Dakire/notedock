// Post-it côté page principale : ouvre/ferme les fenêtres, leur pousse le contenu à jour et applique leurs
// modifications au store (seul écrivain de data.json). Les positions sont des réglages propres à cette machine.
import * as store from '../store.js';
import { now } from '../core/util.js';
import { snapshot } from '../core/history.js';
import { COLORS } from '../core/schema.js';
import { canDetach, upsertSticky, removeSticky, stickyPayload, samePayload } from '../core/stickies.js';
import { toast } from './toast.js';
import { t as tr, getLang } from '../i18n/index.js';

let api = null;
let hooks = { onFocus() {}, onEdit() {} };
const sent = new Map(); // id -> dernier contenu envoyé (évite les envois inutiles)
const base = new Map(); // id -> { title, body } avant la séance d'édition (pour l'historique)

const available = () => !!(api && api.sticky);
const getNote = id => store.get().notes.find(n => n.id === id);
const look = () => {
  const s = store.get().settings;
  return { theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', accent: s.accent, fontSize: s.fontSize, lang: getLang() };
};
const change = fn => !store.isReadOnly() && store.mutate(fn);

/** La note peut-elle devenir un post-it ici (sans message) ? Sert au bandeau d'indication pendant le glisser. */
export const stickyReady = id => available() && !store.isReadOnly() && canDetach(getNote(id));

/** Ouverture : fenêtre à la couleur de la note (pas d'éclair sombre) et fondu, sauf si l'animation est réduite. */
const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
function openLook(n) {
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--c-' + n.color).trim();
  return { bg: /^#[0-9a-f]{6}$/i.test(bg) ? bg : undefined, fade: !reduced() };
}
const flashWanted = new Map(); // id -> instant de la demande (glisser) : la carte s'illumine quand le post-it s'ouvre
function flash(id) {
  const t0 = flashWanted.get(id);
  flashWanted.delete(id);
  if (!t0 || Date.now() - t0 > 3000 || reduced()) return;
  const card = document.querySelector(`#list .note[data-id="${CSS.escape(id)}"]`);
  if (!card) return;
  card.classList.remove('flash');
  void card.offsetWidth; // relance l'animation
  card.classList.add('flash');
  card.addEventListener('animationend', () => card.classList.remove('flash'), { once: true });
}

/** Détache une note : `drop` = fin d'un glisser hors du panneau (le main vérifie la position du curseur). */
export function detach(id, how = 'button') {
  if (!available()) { toast.show(tr('Post-it indisponible ici')); return false; }
  if (store.isReadOnly()) { toast.show(tr('Mode lecture seule : post-it indisponibles')); return false; }
  const n = getNote(id);
  if (!n) return false;
  if (!canDetach(n)) { toast.show(n.locked ? tr('Note verrouillée : elle ne peut pas être détachée en post-it') : tr('Note archivée : désarchivez-la pour la détacher en post-it')); return false; }
  const lk = openLook(n);
  if (how === 'drop') { flashWanted.set(id, Date.now()); api.sticky.drop(id, lk); }
  else api.sticky.open(id, { beside: true, ...lk });
  return true;
}

/** Garde chaque post-it ouvert synchronisé avec sa note ; ferme ceux dont la note a disparu ou a été verrouillée. */
export function syncStickies(state = store.get()) {
  if (!available() || !state) return;
  const gone = [];
  for (const r of state.settings.stickies) {
    const n = state.notes.find(x => x.id === r.id);
    if (!canDetach(n)) { gone.push(r.id); continue; }
    const p = stickyPayload(n, look());
    if (samePayload(sent.get(r.id), p)) continue;
    sent.set(r.id, p);
    api.sticky.push(r.id, p);
  }
  if (!gone.length) return;
  for (const id of gone) { api.sticky.close(id); sent.delete(id); base.delete(id); }
  // Hors du rendu en cours : retirer les entrées relance un rendu, qui n'aura alors plus rien à retirer.
  queueMicrotask(() => change(st => { for (const id of gone) removeSticky(st.settings, id); }));
}

function edit(id, title, body) {
  const n = getNote(id);
  if (!canDetach(n) || store.isReadOnly() || (n.title === title && n.body === body)) return;
  if (!base.has(id)) base.set(id, { title: n.title, body: n.body });
  store.mutate(() => { n.title = title; n.body = body; n.updated = now(); });
  sent.set(id, stickyPayload(n, look())); // le post-it a déjà ce contenu : pas d'écho
  hooks.onEdit(id, n);
}

/** Fin d'une séance d'édition dans un post-it : la version d'avant rejoint l'historique de la note. */
function commit(id) {
  const b = base.get(id);
  base.delete(id);
  const n = b && getNote(id);
  if (n && !n.locked && (n.title !== b.title || n.body !== b.body)) change(st => { snapshot(st, id, b); });
}

function onEvent(ev) {
  if (!ev || typeof ev !== 'object' || typeof ev.id !== 'string') return;
  const { id } = ev;
  switch (ev.type) {
    case 'opened': sent.delete(id); change(st => { upsertSticky(st.settings, id, { bounds: ev.bounds, top: ev.top }); }); flash(id); break;
    case 'need': sent.delete(id); syncStickies(); break;
    case 'bounds': change(st => { upsertSticky(st.settings, id, { bounds: ev.bounds }); }); break;
    case 'top': change(st => { upsertSticky(st.settings, id, { top: !!ev.top }); }); break;
    case 'closed': commit(id); sent.delete(id); change(st => { removeSticky(st.settings, id); }); break;
    case 'edit': if (typeof ev.title === 'string' && typeof ev.body === 'string') edit(id, ev.title, ev.body); break;
    case 'done': commit(id); break;
    case 'color': {
      const n = getNote(id);
      if (n && COLORS.includes(ev.color)) change(() => { n.color = ev.color; n.updated = now(); });
      break;
    }
    case 'focus': if (getNote(id)) hooks.onFocus(id); break;
  }
}

/** Branche les événements et rouvre les post-it de la dernière session (après le chargement du store). */
export function initStickies(a, h = {}) {
  api = a;
  hooks = { ...hooks, ...h };
  if (!available()) return;
  api.sticky.onEvent(onEvent);
  store.onRender(syncStickies);
  if (store.isReadOnly()) return;
  for (const r of [...store.get().settings.stickies]) {
    if (canDetach(getNote(r.id))) api.sticky.open(r.id, { bounds: { x: r.x, y: r.y, width: r.w, height: r.h }, top: r.top, focus: false });
  }
  syncStickies(); // retire les entrées dont la note n'existe plus
}
