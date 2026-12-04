import { addDays, isYmd, ymd } from './dates.js';

/**
 * Saisie rapide : "Migrer le NAS #stockage !2 @dem"
 *  #tag · !1..!3 (priorité) · @auj · @dem · @+N (jours) · @YYYY-MM-DD
 */
export function parseQuick(input, today = new Date()) {
  let prio = 0;
  let due = null;
  const tags = [];
  const title = String(input)
    .replace(/(^|\s)!([1-3])(?=\s|$)/g, (_m, a, n) => { prio = Number(n); return a; })
    .replace(/(^|\s)#([^\s#]+)/g, (_m, a, t) => { tags.push(t.toLowerCase().slice(0, 40)); return a; })
    .replace(/(^|\s)@(auj|dem|\+\d{1,3}|\d{4}-\d{2}-\d{2})(?=\s|$)/g, (m, a, d) => {
      if (d === 'auj') due = ymd(today);
      else if (d === 'dem') due = ymd(addDays(today, 1));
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
