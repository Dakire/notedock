// Animations de la liste : les cartes glissent vers leur nouvelle place, celles qui arrivent apparaissent, celles qui
// partent s'effacent. Uniquement visuel : l'état est déjà enregistré, rien n'attend la fin d'une animation.
import { $, $$ } from './dom.js';

const EASE = 'cubic-bezier(.2,.8,.3,1)';
const MAX = 80; // au-delà, seules les premières cartes visibles sont suivies

/** Animations permises : réglage « Animations » et préférence du système. */
export const motionOn = () => document.documentElement.dataset.motion !== 'off' && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Position des cartes visibles : Map « type:id » -> { el, r }. */
export function capture() {
  const box = $('#list').getBoundingClientRect(), out = new Map();
  for (const el of $$('#list .note, #list .task')) {
    const r = el.getBoundingClientRect();
    if (!r.height || r.bottom < box.top || r.top > box.bottom) continue;
    out.set(`${el.dataset.kind}:${el.dataset.id}`, { el, r });
    if (out.size >= MAX) break;
  }
  return out;
}

/** Joue le passage de l'état `prev` (capture) à l'état actuel de la liste. `leave` : montrer aussi les départs. */
export function play(prev, { leave = true } = {}) {
  if (!prev || !motionOn()) return;
  const next = capture(), fresh = [];
  for (const [k, { el, r }] of next) {
    const p = prev.get(k);
    if (!p) { fresh.push(el); continue; }
    const dx = p.r.left - r.left, dy = p.r.top - r.top;
    if (Math.abs(dx) + Math.abs(dy) > 1) el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 220, easing: EASE });
  }
  if (prev.size && fresh.length <= 6) for (const el of fresh) el.animate([{ transform: 'scale(.94)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: EASE });
  if (!leave) return;
  const gone = [...prev].filter(([k, { el }]) => !next.has(k) && !document.querySelector(`#list [data-kind="${el.dataset.kind}"][data-id="${CSS.escape(el.dataset.id)}"]`));
  if (gone.length <= 6) for (const [, { el, r }] of gone) ghost(el, r);
}

let finishing = null; // tâche cochée à l'instant : son départ montre la coche et le titre barré
export const markDone = id => { finishing = id; };

/** Copie inerte d'une carte partie, posée à son ancienne place le temps de s'effacer. */
function ghost(el, r) {
  const g = el.cloneNode(true), done = el.dataset.id === finishing;
  for (const x of [g, ...g.querySelectorAll('*')]) for (const a of ['id', 'data-id', 'data-act', 'data-kind', 'role', 'tabindex', 'draggable']) x.removeAttribute(a);
  g.className = `fx ${[...el.classList].filter(c => c !== 'note' && c !== 'task').join(' ')} fx-${el.dataset.kind}${done ? ' done' : ''}`;
  g.setAttribute('aria-hidden', 'true');
  g.inert = true;
  Object.assign(g.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  document.body.append(g);
  if (done) { finishing = null; g.querySelector('.chk')?.animate([{ transform: 'scale(.6)' }, { transform: 'scale(1)' }], { duration: 280, easing: 'cubic-bezier(.2,.9,.3,1.5)' }); }
  const a = g.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(.94)', opacity: 0 }], { duration: 180, delay: done ? 280 : 0, easing: 'ease-in', fill: 'forwards' });
  a.onfinish = a.oncancel = () => g.remove();
}
