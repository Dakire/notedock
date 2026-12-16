// Recherche avancée (pur, sans DOM) : analyse de la requête, filtre des éléments, plages à surligner.
// Syntaxe : mots (tous requis, sans accents ni casse), "phrase exacte", -mot (exclu), tag:x ou #x, -tag:x,
// is:archived|done|open|pinned (alias français), due:<7j | >3j | auj | demain | retard | aucune | AAAA-MM-JJ.
import { addDays, ymd, isYmd } from './dates.js';

/** Minuscules sans accents. */
export const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const IS = {
  archived: 'archived', archive: 'archived', archivee: 'archived', archivees: 'archived', archives: 'archived',
  done: 'done', fait: 'done', faite: 'done', faites: 'done', termine: 'done', terminee: 'done', terminees: 'done',
  open: 'open', ouvert: 'open', ouverte: 'open', ouvertes: 'open', active: 'open', actives: 'open', afaire: 'open', todo: 'open',
  pinned: 'pinned', epingle: 'pinned', epinglee: 'pinned', epinglees: 'pinned'
};
const DUE_WORDS = { auj: 'today', aujourdhui: 'today', today: 'today', demain: 'tomorrow', tomorrow: 'tomorrow', retard: 'late', overdue: 'late', late: 'late', aucune: 'none', sans: 'none', none: 'none', semaine: '<7', week: '<7' };

/** Une échéance : { kind: 'le'|'gt'|'eq'|'late'|'none', days|date }, ou null si le texte n'est pas reconnu. */
function parseDue(v) {
  const w = DUE_WORDS[v.replace(/['’]/g, '')];
  const s = w === '<7' ? '<7' : v;
  if (w === 'today') return { kind: 'le', days: 0 };
  if (w === 'tomorrow') return { kind: 'eq', days: 1 };
  if (w === 'late') return { kind: 'late' };
  if (w === 'none') return { kind: 'none' };
  const m = /^(<=?|>=?)(\d{1,3})(j|d|jours?|days?)?$/.exec(s);
  if (m) {
    const n = Number(m[2]);
    // « <7j » comme « <=7j » : d'ici 7 jours, retards compris (comme le filtre « 7 jours ») ; « >=7j » : dans 7 jours ou plus
    return m[1][0] === '<' ? { kind: 'le', days: n } : { kind: 'gt', days: m[1] === '>' ? n : n - 1 };
  }
  if (isYmd(s)) return { kind: 'eq', date: s };
  return null;
}

/** Découpe en jetons ; "..." garde les espaces ; -"..." est accepté. */
function tokens(q) {
  const out = [];
  const re = /(-?)"([^"]*)"?|(\S+)/g;
  let m;
  while ((m = re.exec(q))) out.push(m[3] !== undefined ? { raw: m[3] } : { raw: m[1] + m[2], phrase: true, neg: m[1] === '-', text: m[2] });
  return out;
}

const EMPTY = Object.freeze({ empty: true, words: [], not: [], tags: [], notTags: [], is: [], notIs: [], due: null, hl: [] });
let lastQ = null, lastP = EMPTY;

/** Analyse la requête (mémorisée : la même chaîne est analysée une fois). */
export function parseSearch(q) {
  if (q === lastQ) return lastP;
  const p = { words: [], not: [], tags: [], notTags: [], is: [], notIs: [], due: null };
  for (const t of tokens(String(q || ''))) {
    if (t.phrase) { const f = fold(t.text).trim(); if (f) (t.neg ? p.not : p.words).push(f); continue; }
    let raw = t.raw, neg = false;
    if (raw.length > 1 && raw[0] === '-') { neg = true; raw = raw.slice(1); }
    const f = fold(raw);
    const op = /^([a-z]+):(.+)$/.exec(f);
    if (f.length > 1 && f[0] === '#') { (neg ? p.notTags : p.tags).push(f.slice(1)); continue; }
    if (op && op[1] === 'tag') { (neg ? p.notTags : p.tags).push(op[2].replace(/^#/, '')); continue; }
    if (op && op[1] === 'is' && IS[op[2]]) { const l = neg ? p.notIs : p.is; if (!l.includes(IS[op[2]])) l.push(IS[op[2]]); continue; }
    if (op && (op[1] === 'due' || op[1] === 'ech') && !neg) { const d = parseDue(op[2]); if (d) { p.due = d; continue; } }
    (neg ? p.not : p.words).push(f); // opérateur inconnu (ex. une adresse « http://… ») : simple texte
  }
  p.empty = !p.words.length && !p.not.length && !p.tags.length && !p.notTags.length && !p.is.length && !p.notIs.length && !p.due;
  p.hl = [...new Set(p.words)].sort((a, b) => b.length - a.length);
  lastQ = q; lastP = Object.freeze(p);
  return lastP;
}

/** Vrai si la requête choisit elle-même l'état (archivé / terminé / ouvert) : le filtre de la vue est alors ignoré. */
export const choosesState = p => p.is.includes('archived') || p.is.includes('done') || p.is.includes('open');

// Texte replié mémorisé par élément : recalculé seulement si le titre, le texte, les tags ou le contact changent
// (comparaison de chaînes : immédiate quand la chaîne est la même). Frappe fluide sur des milliers d'éléments.
const folded = new WeakMap();
function textOf(o) {
  const body = o.locked ? '' : (o.body ?? o.desc ?? ''), tags = (o.tags || []).join(' '), c = o.contact;
  const contact = c ? `${c.name} ${c.email} ${c.org}` : '';
  const hit = folded.get(o);
  if (hit && hit.t === o.title && hit.b === body && hit.g === tags && hit.c === contact) return hit.text;
  const text = fold([o.title, body, tags, contact].join('\n'));
  folded.set(o, { t: o.title, b: body, g: tags, c: contact, text });
  return text;
}

/** L'élément (note ou tâche) satisfait-il la requête ? L'état archivé n'est vérifié que si la requête le demande. */
export function matchSearch(o, p, today = new Date()) {
  if (p.empty) return true;
  const isTask = 'status' in o;
  if (p.words.length || p.not.length) {
    const text = textOf(o);
    if (!p.words.every(w => text.includes(w)) || p.not.some(w => text.includes(w))) return false;
  }
  if (p.tags.length || p.notTags.length) {
    const tags = (o.tags || []).map(fold);
    if (!p.tags.every(t => tags.includes(t)) || p.notTags.some(t => tags.includes(t))) return false;
  }
  const has = s => (s === 'archived' ? !!o.archived : s === 'done' ? isTask && o.status === 'done'
    : s === 'open' ? !o.archived && !(isTask && o.status === 'done') : !!o.pinned);
  if (!p.is.every(has) || p.notIs.some(has)) return false;
  if (p.due) {
    if (!isTask) return false;
    const d = p.due, due = o.due || '', day = ymd(today);
    if (d.kind === 'none') return !due;
    if (!due) return false;
    if (d.kind === 'late') return due < day;
    if (d.kind === 'eq') return due === (d.date || ymd(addDays(today, d.days)));
    const lim = ymd(addDays(today, d.days));
    return d.kind === 'le' ? due <= lim : due > lim;
  }
  return true;
}

/**
 * Plages [début, fin[ à surligner dans `text` pour les mots `words` (déjà repliés), sans accents ni casse, sans
 * chevauchement. Les indices sont ceux du texte d'origine (un caractère accentué compte pour un).
 */
export function hitRanges(text, words) {
  if (!text || !words.length) return [];
  const map = [];
  let folded = '';
  for (let i = 0; i < text.length; i++) {
    const f = fold(text[i]);
    for (let k = 0; k < f.length; k++) map.push(i);
    folded += f;
  }
  const out = [];
  for (const w of words) {
    let at = folded.indexOf(w);
    while (at !== -1) {
      out.push([map[at], map[at + w.length - 1] + 1]);
      at = folded.indexOf(w, at + w.length);
    }
  }
  out.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged = [];
  for (const r of out) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }
  return merged;
}

/** Aide affichée sous le champ de recherche (titre) et dans la documentation. */
export const SEARCH_HELP = 'Mots (sans accents) · "phrase" · -exclu · tag:x ou #x · is:archivée · is:terminée · is:ouverte · is:épinglée · due:<7j · due:auj · due:retard · due:aucune';
