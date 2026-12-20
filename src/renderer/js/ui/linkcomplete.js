// Autocomplétion des liens « [[Titre]] » dans le texte d'une fiche : après « [[ », liste des titres de notes qui
// correspondent (sans accents ni casse) ; ↑/↓ pour choisir, Entrée ou Tab pour insérer, Échap pour fermer.
import { esc } from '../core/util.js';
import { fold } from '../core/search.js';
import { linkNoteTitle } from '../core/links.js';
import { t as tr } from '../i18n/index.js';

const OPEN = /\[\[([^[\]\n]{0,60})$/; // « [[ » ouvert avant le curseur, sur la même ligne
const MAX = 6;

/** Titres proposés pour `query` : ceux qui commencent par la saisie d'abord, puis ceux qui la contiennent. */
export function linkSuggestions(titles, query, exclude = '') {
  const q = fold(query.trim()), ex = fold(exclude.trim()), seen = new Set(), starts = [], inside = [];
  for (const t of titles) {
    const k = fold(String(t || '').trim());
    if (!k || k === ex || seen.has(k)) continue;
    seen.add(k);
    if (!q || k.startsWith(q)) starts.push(t); else if (k.includes(q)) inside.push(t);
  }
  return [...starts, ...inside].slice(0, MAX);
}

/**
 * Branche l'autocomplétion sur `ta`. `titles()` : titres candidats ; `self()` : titre de la note ouverte (exclu).
 * Renvoie `key(e)` : à appeler en tête du keydown du champ ; vrai si la touche a été consommée.
 */
export function wireLinkComplete(ta, { titles, self = () => '' }) {
  const box = document.createElement('div');
  box.className = 'lk-ac';
  box.id = `lkac-${Math.random().toString(36).slice(2, 8)}`;
  box.setAttribute('role', 'listbox');
  box.setAttribute('aria-label', tr('Notes à lier'));
  box.hidden = true;
  ta.after(box);
  ta.setAttribute('aria-autocomplete', 'list');
  ta.setAttribute('aria-controls', box.id);
  let items = [], active = 0, start = -1;

  const close = () => {
    if (box.hidden) return;
    box.hidden = true; items = []; start = -1;
    ta.removeAttribute('aria-activedescendant'); ta.setAttribute('aria-expanded', 'false');
  };
  const paint = () => {
    box.innerHTML = items.map((t, i) => `<div class="lk-opt${i === active ? ' on' : ''}" id="${box.id}-${i}" role="option" aria-selected="${i === active}" data-i="${i}">${esc(t)}</div>`).join('');
    ta.setAttribute('aria-activedescendant', `${box.id}-${active}`);
  };
  const update = () => {
    const before = ta.value.slice(0, ta.selectionStart);
    const m = ta.selectionStart === ta.selectionEnd && before.match(OPEN);
    if (!m) return close();
    items = linkSuggestions(titles(), m[1], self());
    if (!items.length) return close();
    start = ta.selectionStart - m[1].length; // juste après « [[ »
    active = Math.min(active, items.length - 1);
    box.hidden = false; ta.setAttribute('aria-expanded', 'true');
    paint();
  };
  const pick = i => {
    const t = linkNoteTitle(items[i]);
    if (!t || start < 0) return close();
    const end = ta.selectionStart, after = ta.value.slice(end);
    const tail = after.startsWith(']]') ? '' : ']]';
    ta.setRangeText(`${t}${tail}`, start, end, 'end');
    if (!tail) ta.setSelectionRange(ta.selectionStart + 2, ta.selectionStart + 2); // après les « ]] » déjà là
    close();
    ta.dispatchEvent(new Event('input', { bubbles: true })); // enregistrement habituel du champ
  };

  ta.addEventListener('input', update);
  ta.addEventListener('click', update);
  ta.addEventListener('blur', () => setTimeout(close, 120));
  box.addEventListener('mousedown', e => { // garde le focus dans le texte
    e.preventDefault();
    const o = e.target.closest('[data-i]');
    if (o) pick(Number(o.dataset.i));
  });

  return function key(e) {
    if (box.hidden || e.altKey || e.ctrlKey || e.metaKey) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      active = (active + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
      paint();
    } else if (e.key === 'Enter' || e.key === 'Tab') pick(active);
    else if (e.key === 'Escape') close();
    else return false;
    e.preventDefault(); e.stopPropagation();
    return true;
  };
}
