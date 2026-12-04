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

/** Sélecteur stable d'un élément interactif (pour retrouver le focus après un re-rendu). */
export function focusKey(el) {
  if (!el || !el.getAttribute) return null;
  if (el.id) return `#${el.id}`;
  const act = el.getAttribute('data-act');
  if (!act) return null;
  let sel = `[data-act="${act}"]`;
  for (const a of ['data-id', 'data-v', 'data-tab']) { const v = el.getAttribute(a); if (v !== null) sel += `[${a}="${CSS.escape(v)}"]`; }
  return sel;
}
