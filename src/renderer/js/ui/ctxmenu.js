// Menu clic droit des cartes (aussi : touche Menu / Maj+F10 sur une carte, bouton « ⋯ » au survol). Il agit sur la
// carte visée, ou sur toute la sélection si elle en fait partie. Les sous-menus remplacent le contenu sur place : le
// panneau est trop étroit pour en ouvrir un à côté.
import * as store from '../store.js';
import { esc } from '../core/util.js';
import { COLORS } from '../core/schema.js';
import { addDays, ymd } from '../core/dates.js';
import { dueInfo } from '../core/dates.js';
import { snoozeAt } from '../core/remindat.js';
import { setColor, editTags } from '../core/selection.js';
import { keysFor, shortcutById, displayCombo } from '../core/keys.js';
import { accentLabel } from '../core/settingsmeta.js';
import { ui, PRIO_LABELS } from './ui.js';
import { $, focusKey } from './dom.js';
import { ico } from './icons.js';
import { toast } from './toast.js';
import { archiveItems } from './archive.js';
import { selected, clearSelection, orderedSelection } from './selection.js';
import { detach } from './stickies.js';
import * as act from './actions.js';
import { t as tr, tn, locale } from '../i18n/index.js';

let hooks = { open() {}, create() {} };
let ctx = null; // { kind, ids, x, y, sub, back }

const key = id => { const k = keysFor(shortcutById(id), store.get().settings.keymap); return k.length ? displayCombo(k[0]) : ''; };
const it = (icon, label, run, o = {}) => ({ icon, label, run, ...o });

function noteTags() { return [...new Set([...store.get().notes, ...store.get().tasks].filter(x => !x.archived).flatMap(x => x.tags))].sort().slice(0, 40); }

/** Entrées du menu selon ce qui est visé. `sub` : ouvre un sous-menu au lieu d'agir. */
function build() {
  const { kind, ids, sub } = ctx, st = store.get(), items = kind ? act.itemsOf(kind, ids, st) : [], x = items[0], many = ids.length > 1;
  if (!kind) return { title: tr('Créer'), items: [it('note', tr('Nouvelle note'), () => hooks.create('note')), it('checksq', tr('Nouvelle tâche'), () => hooks.create('task')), it('tpl', tr('Depuis un modèle…'), () => hooks.create('tpl'))] };
  if (!x) return null;
  const all = f => items.every(f);
  if (sub === 'due') {
    const day = n => ymd(addDays(new Date(), n)), wd = n => addDays(new Date(), n).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric' });
    return { title: tr('Échéance'), items: [
      ...[[0, tr('Aujourd’hui')], [1, tr('Demain')], [7, tr('Dans une semaine')]].map(([n, l]) => it('cal', l, () => act.setDue(ids, day(n)), { hint: wd(n), on: all(t => t.due === day(n)) })),
      ...(many ? [] : [it('edit', tr('Autre date…'), () => hooks.open('task', x.id, 'due'), { sep: true })]),
      it('x', tr('Retirer l’échéance'), () => act.setDue(ids, null), { sep: many })] };
  }
  if (sub === 'prio') return { title: tr('Priorité'), items: [3, 2, 1, 0].map(p => it(p ? `prio${p}` : 'x', tr(PRIO_LABELS[p]), () => act.setPrio(ids, p), { on: all(t => t.prio === p), sep: !p })) };
  if (sub === 'project') return { title: tr('Projet'), items: [it('folder', tr('Boîte de réception'), () => act.setProject(ids, null), { on: all(t => !t.project) }),
    ...st.projects.map(p => it(`<i class="pd d-${p.color}"></i>`, p.name, () => act.setProject(ids, p.id), { on: all(t => t.project === p.id) }))] };
  if (sub === 'remind') return { title: tr('Rappel'), items: [it('clock', tr('Dans 1 heure'), () => act.setRemind(kind, ids, snoozeAt('1h'))), it('clock', tr('Demain 9 h'), () => act.setRemind(kind, ids, snoozeAt('tomorrow'))),
    ...(many ? [] : [it('edit', tr('Autre date…'), () => hooks.open(kind, x.id, 'remind'), { sep: true })]), it('x', tr('Retirer le rappel'), () => act.setRemind(kind, ids, null), { sep: many })] };
  if (sub === 'tags') return { title: tr('Tags'), items: [
    ...noteTags().map(g => { const on = all(o => o.tags.includes(g)); return it('tag', `#${g}`, () => { store.record(tr('Tags'), s => { editTags(kind === 'note' ? s.notes : s.tasks, ids, on ? { remove: [g] } : { add: [g] }); }); }, { on, stay: true }); }),
    ...(many ? [] : [it('plus', tr('Nouveau tag…'), () => hooks.open(kind, x.id, 'tags'), { sep: true })])] };

  const archived = all(o => o.archived), pinned = all(o => o.pinned);
  const tail = [
    it('dup', tr('Dupliquer'), () => act.duplicate(kind, ids), { sep: true }),
    it('archive', archived ? tr('Désarchiver') : tr('Archiver'), () => archiveItems(kind, ids, !archived), { hint: key('archive') }),
    it('trash', tr('Supprimer'), () => act.trashItems(kind, ids), { red: true, sep: true })];
  if (many) tail.push(it('x', tr('Annuler la sélection'), () => clearSelection(), { hint: tr('Échap'), sep: true, keep: true }));
  const open = many ? [] : [it('edit', tr('Ouvrir'), () => hooks.open(kind, x.id), { hint: tr('Entrée') })];
  const pin = it('pin', pinned ? tr('Désépingler') : tr('Épingler'), () => act.setPinned(kind, ids, !pinned), { hint: key('pin') });
  const title = many ? (kind === 'note' ? tn(ids.length, '{n} note sélectionnée', '{n} notes sélectionnées') : tn(ids.length, '{n} tâche sélectionnée', '{n} tâches sélectionnées')) : x.title || (kind === 'note' ? tr('Note') : tr('Tâche'));
  if (kind === 'note') {
    return { title, colors: true, many, items: [...open, pin,
      ...(many || x.locked || x.archived ? [] : [it('sticky', tr('Détacher en post-it'), () => detach(x.id))]),
      it('tag', tr('Tags'), null, { sub: 'tags' }), it('bell', tr('Rappel'), null, { sub: 'remind' }), ...tail] };
  }
  const done = all(t => t.status === 'done'), doing = all(t => t.status === 'doing'), pj = st.projects.find(p => p.id === x.project);
  return { title, many, items: [
    done ? it('undo', tr('Rouvrir'), () => act.setStatus(ids, 'todo')) : it('check', tr('Terminer'), () => act.setStatus(ids, 'done')),
    ...(done ? [] : [doing ? it('undo', tr('Remettre à faire'), () => act.setStatus(ids, 'todo')) : it('play', tr('Démarrer'), () => act.setStatus(ids, 'doing'))]),
    ...open, pin,
    it('cal', tr('Échéance'), null, { sub: 'due', sep: true, hint: many ? '' : dueInfo(x.due)?.label || '' }),
    it(x.prio && !many ? `prio${x.prio}` : 'flag', tr('Priorité'), null, { sub: 'prio', hint: !many && x.prio ? tr(PRIO_LABELS[x.prio]) : '' }),
    it('folder', tr('Projet'), null, { sub: 'project', hint: !many && pj ? pj.name : '' }),
    it('tag', tr('Tags'), null, { sub: 'tags' }), it('bell', tr('Rappel'), null, { sub: 'remind' }), ...tail] };
}

function el() {
  let m = $('#ctxMenu');
  if (m) return m;
  m = document.createElement('div');
  m.id = 'ctxMenu'; m.className = 'menu'; m.hidden = true; m.setAttribute('role', 'menu');
  document.body.append(m);
  m.addEventListener('click', e => {
    e.stopPropagation();
    const c = e.target.closest('[data-cc]');
    if (c) return color(c.dataset.cc);
    const b = e.target.closest('[data-ci]');
    if (b) choose(Number(b.dataset.ci));
  });
  m.addEventListener('keydown', onKey);
  m.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); });
  return m;
}
let shown = [];
function paint(focus = 0) {
  const m = el(), d = build();
  if (!d) return closeCtx();
  shown = [...(ctx.sub ? [{ icon: 'left', label: d.title, back: true }] : []), ...d.items];
  const cur = ctx.kind === 'note' ? act.itemsOf('note', ctx.ids) : [];
  const colors = d.colors ? `<div class="mcolors" role="group" aria-label="${tr('Couleur')}">${COLORS.map(c => { const on = cur.every(n => n.color === c), l = esc(tr('Couleur : {nom}', { nom: accentLabel(c) })); return `<button class="swatch c-${c}${on ? ' on' : ''}" role="menuitemradio" aria-checked="${on}" tabindex="-1" data-cc="${c}" title="${l}" aria-label="${l}">${on ? ico('check') : ''}</button>`; }).join('')}</div>` : '';
  m.setAttribute('aria-label', d.title);
  m.innerHTML = (d.many && !ctx.sub ? `<div class="mtitle">${esc(d.title)}</div>` : '') + colors + shown.map((x, i) => `<button class="mitem${x.red ? ' danger' : ''}${x.sep || (ctx.sub && i === 1) || (d.colors && !i) ? ' sep' : ''}${x.on ? ' on' : ''}" role="${'on' in x ? 'menuitemcheckbox' : 'menuitem'}"${'on' in x ? ` aria-checked="${!!x.on}"` : ''}${x.sub ? ' aria-haspopup="menu"' : ''} tabindex="-1" data-ci="${i}">${x.icon.startsWith('<') ? `<span class="mico">${x.icon}</span>` : ico(x.icon)}<span class="ml">${esc(x.label)}</span>${x.hint ? `<small>${esc(x.hint)}</small>` : ''}${x.on ? ico('check') : ''}${x.sub ? ico('right') : ''}</button>`).join('');
  m.hidden = false;
  // Toujours entier dans la fenêtre ; s'ouvre depuis le curseur.
  const w = m.offsetWidth, h = m.offsetHeight, W = window.innerWidth, H = window.innerHeight;
  const x = Math.max(6, Math.min(ctx.x, W - w - 6)), y = Math.max(6, ctx.y + h > H - 6 ? Math.max(6, Math.min(ctx.y, H) - h) : ctx.y);
  m.style.left = `${x}px`; m.style.top = `${y}px`;
  m.style.transformOrigin = `${ctx.x > x + w / 2 ? '100%' : '0'} ${ctx.y > y + h / 2 ? '100%' : '0'}`;
  m.querySelector(`[data-ci="${focus}"]`)?.focus({ preventScroll: true });
}
function color(c) {
  const ids = [...ctx.ids];
  closeCtx();
  const e = store.record(tr('Couleur'), s => { setColor(s.notes, ids, c); });
  if (e) toast.show(tr('Modification enregistrée'), { undo: e });
}
function choose(i) {
  const x = shown[i];
  if (!x) return;
  if (x.back) { const s = ctx.sub; ctx.sub = null; paint(Math.max(0, build().items.findIndex(y => y.sub === s))); return; }
  if (x.sub) { ctx.sub = x.sub; paint(1); return; }
  if (x.stay) { x.run(); paint(i); return; } // tags : plusieurs à la suite
  const wasSel = ctx.ids.length > 1 && !x.keep;
  closeCtx();
  if (wasSel) clearSelection();
  x.run();
}
function onKey(e) {
  const b = [...el().querySelectorAll('button')], i = b.indexOf(document.activeElement), cur = shown[Number(document.activeElement?.dataset.ci)];
  if (e.key === 'ArrowDown') b[(i + 1) % b.length].focus();
  else if (e.key === 'ArrowUp') b[(i - 1 + b.length) % b.length].focus();
  else if (e.key === 'Home') b[0].focus();
  else if (e.key === 'End') b[b.length - 1].focus();
  else if (e.key === 'ArrowRight') { if (cur?.sub) choose(shown.indexOf(cur)); else if (document.activeElement?.dataset.cc) b[(i + 1) % b.length].focus(); }
  else if (e.key === 'ArrowLeft' || e.key === 'Escape') { if (ctx.sub) choose(0); else if (e.key === 'Escape') closeCtx(); else if (document.activeElement?.dataset.cc) b[Math.max(0, i - 1)].focus(); }
  else if (e.key === 'Tab') closeCtx();
  else if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); return; } // clic natif du bouton
  else return;
  e.preventDefault(); e.stopPropagation();
}
const outside = e => { if (!e.target.closest?.('#ctxMenu')) closeCtx({ restore: false }); };

export const ctxOpen = () => !!ctx;
export function closeCtx({ restore = true } = {}) {
  if (!ctx) return;
  const back = ctx.back;
  ctx = null;
  el().hidden = true; el().innerHTML = '';
  document.removeEventListener('pointerdown', outside, true);
  if (restore && back) $(back)?.focus({ preventScroll: true });
}
/** Ouvre le menu pour une carte (null : fond de la liste) au point donné. */
export function openCtx(card, x, y) {
  closeCtx({ restore: false });
  const kind = card ? card.dataset.kind : null, id = card?.dataset.id;
  const ids = !card ? [] : selected(kind, id) && ui.sel.ids.length > 1 ? orderedSelection() : [id];
  ctx = { kind, ids, x, y, sub: null, back: card ? focusKey(card) : null };
  paint();
  document.addEventListener('pointerdown', outside, true);
}

export function initCtx(h) {
  hooks = { ...hooks, ...h };
  document.addEventListener('contextmenu', e => {
    if (ui.sheet || ui.dragging || store.isReadOnly()) return;
    const list = e.target.closest?.('#list');
    if (!list) return;
    const card = e.target.closest('.note, .task');
    if (!card && e.target.closest('button, input, a')) return;
    e.preventDefault();
    let x = e.clientX, y = e.clientY;
    if (card && e.button !== 2) { const r = card.getBoundingClientRect(); x = r.left + 24; y = Math.min(r.top + 32, r.bottom); } // clavier
    openCtx(card, x, y);
  });
  window.addEventListener('blur', () => closeCtx({ restore: false }));
  window.addEventListener('resize', () => closeCtx({ restore: false }));
  document.addEventListener('wheel', e => { if (ctx && !e.target.closest?.('#ctxMenu')) closeCtx({ restore: false }); }, { passive: true });
}
