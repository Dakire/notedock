export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Les boutons-icônes n'ont qu'un `title` : on en déduit l'étiquette pour les lecteurs d'écran. */
export function labelize(root = document) {
  for (const el of root.querySelectorAll('[title]')) {
    if (!el.hasAttribute('aria-label') && !el.textContent.trim()) el.setAttribute('aria-label', el.getAttribute('title'));
  }
}

const FOCUSABLE = 'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
export const focusables = root => $$(FOCUSABLE, root).filter(el => !el.hidden && el.offsetParent !== null);
