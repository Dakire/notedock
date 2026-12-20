// Sous-tâches datées : « - [ ] appeler le support @2026-12-19 » dans la description d'une tâche. Pur (sans DOM).
// Saisie : @auj, @dem, @+3 (jours) ou @AAAA-MM-JJ ; les dates relatives sont figées à la fermeture de la fiche
// (resolveSubDates), sinon « @dem » glisserait chaque jour.
import { CHECKBOX } from './markdown.js';
import { addDays, isYmd, ymd } from './dates.js';
import { REL_WORDS, relDays } from './keywords.js';

const REL = new RegExp(`(^|\\s)@(${REL_WORDS}|\\+\\d{1,3})(?=\\s|$)`, 'giu'); // @auj, @dem (toutes langues : core/keywords.js), @+N
const ABS = /(^|\s)@(\d{4}-\d{2}-\d{2})(?=\s|$)/;

/** Remplace @auj / @dem / @+N des lignes à cocher par la date (AAAA-MM-JJ). Le reste du texte est inchangé. */
export function resolveSubDates(text, today = new Date()) {
  const s = String(text || '');
  if (!s.includes('@')) return s;
  return s.split('\n').map(ln => {
    if (!CHECKBOX.test(ln)) return ln;
    return ln.replace(REL, (_m, a, d) => `${a}@${ymd(addDays(today, relDays(d) ?? Number(d.slice(1))))}`);
  }).join('\n');
}

/** Lignes à cocher datées : [{ line, text, done, due }] (texte sans la date). */
export function datedSubtasks(text) {
  const s = String(text || '');
  if (!s.includes('@')) return [];
  const out = [];
  s.split('\n').forEach((ln, line) => {
    const m = ln.match(CHECKBOX);
    if (!m) return;
    const d = m[3].match(ABS);
    if (!d || !isYmd(d[2])) return;
    out.push({ line, text: m[3].replace(ABS, '$1').replace(/\s+/g, ' ').trim(), done: m[2] !== ' ', due: d[2] });
  });
  return out;
}

/** Prochaine sous-tâche non cochée (la plus proche échéance), ou null. */
export function nextSubtask(text) {
  let best = null;
  for (const x of datedSubtasks(text)) if (!x.done && (!best || x.due < best.due)) best = x;
  return best;
}

/** Échéance effective d'une tâche : la sienne ou celle de sa prochaine sous-tâche, la plus proche. */
export function effectiveDue(t) {
  const sub = nextSubtask(t.desc);
  if (!sub) return t.due || null;
  return !t.due || sub.due < t.due ? sub.due : t.due;
}
