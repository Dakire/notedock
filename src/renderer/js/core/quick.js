import { addDays, isYmd, ymd } from './dates.js';
import { REL_WORDS, relDays } from './keywords.js';

/**
 * Saisie rapide : "Migrer le NAS #stockage !2 @dem"
 *  #tag · !1..!3 (priorité) · @auj · @dem · @+N (jours) · @YYYY-MM-DD
 */
// @auj, @dem (et leurs équivalents dans les autres langues : core/keywords.js), @+N, @AAAA-MM-JJ.
const QUICK_DUE = new RegExp(`(^|\\s)@(${REL_WORDS}|\\+\\d{1,3}|\\d{4}-\\d{2}-\\d{2})(?=\\s|$)`, 'giu');

export function parseQuick(input, today = new Date()) {
  let prio = 0;
  let due = null;
  const tags = [];
  const title = String(input)
    .replace(/(^|\s)!([1-3])(?=\s|$)/g, (_m, a, n) => { prio = Number(n); return a; })
    .replace(/(^|\s)#([^\s#]+)/g, (_m, a, t) => { tags.push(t.toLowerCase().slice(0, 40)); return a; })
    .replace(QUICK_DUE, (m, a, d) => {
      const rel = relDays(d);
      if (rel !== null) due = ymd(addDays(today, rel));
      else if (d[0] === '+') due = ymd(addDays(today, Number(d.slice(1))));
      else if (isYmd(d)) due = d;
      else return m; // date invalide : laissée dans le titre
      return a;
    })
    .trim()
    .replace(/\s+/g, ' ');
  return { title, prio, due, tags: [...new Set(tags)].slice(0, 20) };
}

/** "infra, urgent  #db" -> ['infra','urgent','db'] */
export const parseTags = v =>
  [...new Set(String(v).split(/[\s,]+/).map(x => x.replace(/^#/, '').toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, 20);

/**
 * Capture universelle. Préfixes : `t:` tâche · `n:` note · `l:` liste (cases à cocher).
 *   "t: Migrer le NAS #stockage !2 @dem"   -> tâche
 *   "l: Courses: lait; pain; oeufs"        -> note-liste avec 3 cases
 * Sans préfixe, `defaultKind` ('note' | 'task') s'applique.
 */
export function parseCapture(input, defaultKind = 'note', today = new Date()) {
  const m = String(input).trim().match(/^(t|n|l)\s*:\s*(.*)$/is);
  const kind = m ? { t: 'task', n: 'note', l: 'list' }[m[1].toLowerCase()] : defaultKind;
  const text = m ? m[2] : String(input).trim();
  const q = parseQuick(text, today);
  if (kind !== 'list') return { kind, ...q };
  const colon = q.title.indexOf(':');
  const head = colon === -1 ? '' : q.title.slice(0, colon).trim();
  const rest = colon === -1 ? q.title : q.title.slice(colon + 1);
  const items = rest.split(/;/).map(x => x.trim()).filter(Boolean).slice(0, 200);
  return { kind: 'list', title: colon === -1 && items.length <= 1 ? q.title : head, tags: q.tags, items: colon === -1 && items.length <= 1 ? [] : items, prio: 0, due: null };
}
