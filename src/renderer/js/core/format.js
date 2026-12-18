// Mise en forme du texte (gras, italique, souligné, barré, surligné, couleur) : marqueurs du mini-markdown
// (core/markdown.js) posés ou retirés autour de la sélection. Pur (sans DOM) : testable.
//
//   **gras**  *italique*  ++souligné++  ~~barré~~  ==surligné==  =={vert}surligné vert==  {rouge}texte rouge{/}

export const TEXT_COLORS = ['rouge', 'orange', 'vert', 'bleu', 'violet', 'gris'];
export const HL_COLORS = ['jaune', 'vert', 'bleu', 'rose'];
export const FORMATS = ['bold', 'italic', 'underline', 'strike', 'highlight', 'color'];

const HL_ALT = HL_COLORS.join('|'), TC_ALT = TEXT_COLORS.join('|');
const SIMPLE = {
  underline: { open: () => '++', close: '++', before: /\+\+$/, sel: /^\+\+([\s\S]+)\+\+$/ },
  strike: { open: () => '~~', close: '~~', before: /~~$/, sel: /^~~([\s\S]+)~~$/ },
  highlight: {
    open: c => (c && c !== 'jaune' ? `=={${c}}` : '=='), close: '==',
    before: new RegExp(`==(?:\\{(${HL_ALT})\\})?$`), sel: new RegExp(`^==(?:\\{(${HL_ALT})\\})?([\\s\\S]+)==$`)
  },
  color: {
    open: c => `{${c}}`, close: '{/}',
    before: new RegExp(`\\{(${TC_ALT})\\}$`), sel: new RegExp(`^\\{(${TC_ALT})\\}([\\s\\S]*)\\{/\\}$`)
  }
};
const hasColor = k => k === 'highlight' || k === 'color';
const normColor = (k, c) => (k === 'highlight' ? (HL_COLORS.includes(c) ? c : 'jaune') : k === 'color' ? (TEXT_COLORS.includes(c) ? c : null) : null);

const starsBefore = (v, i) => { let n = 0; while (i - n - 1 >= 0 && v[i - n - 1] === '*') n++; return n; };
const starsAfter = (v, i) => { let n = 0; while (v[i + n] === '*') n++; return n; };
// Gras = au moins 2 étoiles de chaque côté ; italique = nombre impair (1 ou 3 : ***gras italique***).
const starMark = (kind, before, after) => (kind === 'bold' ? (before >= 2 && after >= 2 ? 2 : 0) : (before % 2 === 1 && after % 2 === 1 ? 1 : 0));

/** Le texte `s` est-il entièrement entouré du marqueur ? -> { inner, color } ou null. */
function wrapped(s, kind) {
  if (kind === 'bold' || kind === 'italic') {
    const n = starMark(kind, starsAfter(s, 0), starsBefore(s, s.length));
    return n && s.length > 2 * n ? { inner: s.slice(n, s.length - n), color: null } : null;
  }
  const m = SIMPLE[kind].sel.exec(s);
  if (!m) return null;
  return hasColor(kind) ? { inner: m[2], color: kind === 'highlight' ? (m[1] || 'jaune') : m[1] } : { inner: m[1], color: null };
}

/** Marqueurs juste autour de [a, b] -> { from, to, color } (from/to : bornes des marqueurs) ou null. */
function around(v, a, b, kind) {
  if (kind === 'bold' || kind === 'italic') {
    const n = starMark(kind, starsBefore(v, a), starsAfter(v, b));
    return n ? { from: a - n, to: b + n, color: null } : null;
  }
  const s = SIMPLE[kind], m = s.before.exec(v.slice(Math.max(0, a - 12), a));
  if (!m || !v.startsWith(s.close, b)) return null;
  return { from: a - m[0].length, to: b + s.close.length, color: kind === 'highlight' ? (m[1] || 'jaune') : kind === 'color' ? m[1] : null };
}

const markers = (kind, color) => (kind === 'bold' ? ['**', '**'] : kind === 'italic' ? ['*', '*'] : [SIMPLE[kind].open(color), SIMPLE[kind].close]);

function single(v, a, b, kind, color) {
  const sel = v.slice(a, b);
  const w = wrapped(sel, kind), o = w ? null : around(v, a, b, kind);
  const cur = w || o;
  if (cur) {
    const inner = w ? w.inner : sel, from = w ? a : o.from, to = w ? b : o.to;
    // Autre couleur demandée : on remplace la couleur ; même couleur (ou aucune) : on retire la mise en forme.
    if (hasColor(kind) && color && color !== cur.color) {
      const [op, cl] = markers(kind, color);
      return { from, to, text: op + inner + cl, selStart: from + op.length, selEnd: from + op.length + inner.length };
    }
    return { from, to, text: inner, selStart: from, selEnd: from + inner.length };
  }
  if (kind === 'color' && !color) return null; // « aucune couleur » sur un texte sans couleur
  const [op, cl] = markers(kind, color);
  return { from: a, to: b, text: op + sel + cl, selStart: a + op.length, selEnd: a + op.length + sel.length };
}

// Préfixes de ligne laissés hors de la mise en forme : listes, cases à cocher, titres, citations.
const PREFIX = /^(\s*(?:- \[[ xX]\] |[-*] |\d+\. |#{1,3} |> )?)/;

function multi(v, a, b, kind, color) {
  const from = v.lastIndexOf('\n', a - 1) + 1;
  let to = v.indexOf('\n', b); if (to === -1) to = v.length;
  if (b > a && v[b - 1] === '\n') { to = b - 1; } // sélection jusqu'au début de la ligne suivante : celle-ci n'est pas prise
  const lines = v.slice(from, to).split('\n').map(ln => {
    const pre = PREFIX.exec(ln)[1], rest = ln.slice(pre.length), body = rest.trimEnd();
    return { pre, body, tail: rest.slice(body.length) };
  });
  const filled = lines.filter(l => l.body.trim());
  if (!filled.length) return null;
  const all = filled.every(l => { const w = wrapped(l.body, kind); return w && (!hasColor(kind) || !color || w.color === color); });
  const text = lines.map(l => {
    if (!l.body.trim()) return l.pre + l.body + l.tail;
    const w = wrapped(l.body, kind);
    let body = l.body;
    if (all || (kind === 'color' && !color)) body = w ? w.inner : l.body;
    else { const [op, cl] = markers(kind, color); body = op + (w ? w.inner : l.body) + cl; }
    return l.pre + body + l.tail;
  }).join('\n');
  return { from, to, text, selStart: from, selEnd: from + text.length };
}

/**
 * Pose ou retire une mise en forme sur la sélection [a, b] de `v`.
 * `kind` : 'bold' | 'italic' | 'underline' | 'strike' | 'highlight' | 'color' ; `color` : pour highlight (jaune par défaut)
 * et color (null = retirer la couleur). Renvoie { from, to, text, selStart, selEnd } — remplacer v.slice(from, to) par
 * `text` puis sélectionner [selStart, selEnd] — ou null s'il n'y a rien à faire.
 * Sélection vide : marqueurs insérés, curseur au milieu (ou retirés s'ils entourent déjà le curseur).
 */
export function formatEdit(v, a, b, kind, color = null) {
  v = String(v ?? '');
  if (!FORMATS.includes(kind)) return null;
  if (a > b) [a, b] = [b, a];
  a = Math.max(0, Math.min(a, v.length)); b = Math.max(a, Math.min(b, v.length));
  color = normColor(kind, color);
  if (v.slice(a, b).replace(/\n$/, '').includes('\n')) return multi(v, a, b, kind, color);
  // Espaces en bord de sélection (double-clic sous Windows) laissés dehors : « **mot **» ne serait pas reconnu.
  while (a < b && /\s/.test(v[a])) a++;
  while (b > a && /\s/.test(v[b - 1])) b--;
  return single(v, a, b, kind, color);
}
