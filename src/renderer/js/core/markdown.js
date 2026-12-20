import { esc } from './util.js';
import { HL_COLORS, TEXT_COLORS } from './format.js';
import { t, getLang, locale } from '../i18n/index.js';

// Mini-markdown volontairement limité : cases à cocher, listes, titres, code, liens http(s) et mise en forme
// (**gras**, *italique*, ++souligné++, ~~barré~~, ==surligné==, =={vert}surligné==, {rouge}couleur{/} : core/format.js).
// Tout est échappé AVANT mise en forme -> pas d'injection HTML possible : seules des balises fixes sont produites,
// les couleurs viennent d'une liste fermée.

export const CHECKBOX = /^(\s*)- \[( |x|X)\] ?(.*)$/;

const HL = HL_COLORS.join('|'), TC = TEXT_COLORS.join('|');
// [motif, HTML, texte brut]
const STYLES = [
  [/\*\*(?=\S)(.*?\S)\*\*(?!\*)/g, '<b>$1</b>', '$1'],
  [/(^|[^*\w])\*(?=[^\s*])(.*?[^\s*])\*(?![*\w])/g, '$1<i>$2</i>', '$1$2'],
  [/(^|[^\w+])\+\+(?=[^\s+])(.*?[^\s+])\+\+(?![\w+])/g, '$1<u>$2</u>', '$1$2'],
  [/~~(?=[^\s~])(.*?[^\s~])~~/g, '<s>$1</s>', '$1'],
  [new RegExp(`(^|[^=])==(?:\\{(${HL})\\})?(?=[^\\s=])(.*?[^\\s=])==(?!=)`, 'g'), (_m, p, c, t) => `${p}<mark class="hl hl-${c || 'jaune'}">${t}</mark>`, '$1$3'],
  [new RegExp(`\\{(${TC})\\}(.+?)\\{/\\}`, 'g'), '<span class="tc tc-$1">$2</span>', '$2']
];
// Code et adresses web mis de côté (repères \uE000n\uE000) pendant la mise en forme : leur contenu reste littéral.
// Fin d'adresse : ponctuation laissée dehors, et un marqueur de mise en forme seulement s'il a été ouvert avant
// l'adresse sur la ligne (« **https://a.fr** » ; mais « https://a.fr/?t=ab== » garde ses « == »).
const URL_RE = /https?:\/\/[^\s<]+/g;
// entourée d'espace, de ponctuation, de marqueurs de mise en forme ou de < > (déjà échappés en &lt; &gt;)
const MAIL_RE = /(^|[\s(*~=+};])([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})(?=$|[\s),.;:!?*~=+{&])/g;
const URL_TAIL = /([.,;:!?)]|\*{1,3}|~~|==|\+\+|\{\/\})$/;
function urlEnd(u, before) {
  let m;
  while ((m = URL_TAIL.exec(u))) {
    const t = m[1];
    if (!/^[.,;:!?)]$/.test(t) && !before.includes(t === '{/}' ? '{' : t)) break;
    u = u.slice(0, -t.length);
  }
  return u;
}
function fmt(s) {
  const kept = [], keep = h => `\uE000${kept.push(h) - 1}\uE000`;
  let h = esc(String(s).replace(/\uE000/g, ''))
    .replace(/`([^`]+)`/g, (_m, c) => keep(`<code>${c}</code>`));
  h = h.replace(URL_RE, (m, at, all) => {
    const u = urlEnd(m, all.slice(0, at));
    return (u.length > 8 ? keep(`<a href="${u}" data-url="${u}">${u}</a>`) : u) + m.slice(u.length);
  });
  // adresse e-mail -> lien mailto: (ouvert par le processus principal, qui revérifie l'adresse)
  h = h.replace(MAIL_RE, (_m, pre, addr) => pre + keep(`<a href="mailto:${addr}" data-url="mailto:${addr}">${addr}</a>`));
  for (const [re, to] of STYLES) h = h.replace(re, to);
  return h.replace(/\uE000(\d+)\uE000/g, (_m, i) => kept[i]);
}

/** Texte sans les marqueurs de mise en forme (libellés, aperçus). */
export function plainText(s) {
  let t = String(s ?? '');
  for (const [re, , plain] of STYLES) t = t.replace(re, plain);
  return t;
}

/** Titre tiré d'un texte (tâche sans titre) : première ligne non vide, sans puce, case, titre ni mise en forme. */
export function titleFromText(text) {
  const ln = String(text || '').split('\n').map(x => x.replace(/^\s*(?:- \[[ xX]\] |[-*] |\d+\. |#{1,3} |```)/, '').trim()).find(Boolean) || '';
  return plainText(ln).trim().slice(0, 300);
}

// [[Titre]] : lien vers une note (ouvert par main.js, data-act="open-link"). Le texte brut est découpé AUTOUR des liens
// avant toute mise en forme : le titre est échappé seul et aucune autre règle ne s'applique à l'intérieur.
const WIKI = /\[\[([^[\]\n]{1,200})\]\]/g;
const wlink = ti => `<button type="button" class="wlink" data-act="open-link" data-title="${esc(ti)}" title="${t('Ouvrir la note « {titre} »', { titre: esc(ti) })}">${esc(ti)}</button>`;
function inline(s) {
  if (!s.includes('[[')) return fmt(s);
  let out = '', last = 0;
  for (const m of s.matchAll(WIKI)) {
    const t = m[1].trim();
    out += fmt(s.slice(last, m.index)) + (t ? wlink(t) : fmt(m[0]));
    last = m.index + m[0].length;
  }
  return out + fmt(s.slice(last));
}

const OL = /^(\s*)(\d{1,4})[.)] (.*)$/; // 1. ou 1) : liste numérotée (numéro écrit, gardé tel quel)
const QUOTE = /^> ?(.*)$/;             // > citation
// Date d'une sous-tâche (« @2026-12-19 », core/subtasks.js) : affichée en court, sans rien de relatif au jour
// (les cartes sont mises en cache d'un jour à l'autre).
const SUBDATE = /(^|\s)@(\d{4})-(\d{2})-(\d{2})(?=\s|<|$)/g;
let shortFmt = null, shortLang = null;
const short = (y, mo, d) => {
  if (shortLang !== getLang()) { shortLang = getLang(); shortFmt = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' }); }
  return shortFmt.format(new Date(Number(y), Number(mo) - 1, Number(d)));
};
const subDate = h => (h.includes('@') ? h.replace(SUBDATE, (m, a, y, mo, d) => (Number(mo) >= 1 && Number(mo) <= 12
  ? `${a}<span class="sdue" title="${t('Échéance : {date}', { date: `${d}/${mo}/${y}` })}">📅 ${short(y, mo, d)}</span>` : m)) : h);

export function renderBody(text) {
  const out = [];
  let code = null, n;
  String(text || '').split('\n').forEach((ln, i) => {
    if (/^```/.test(ln)) {
      if (code === null) code = [];
      else { out.push(`<pre>${esc(code.join('\n'))}</pre>`); code = null; }
      return;
    }
    if (code !== null) { code.push(ln); return; }
    const m = ln.match(CHECKBOX);
    if (m) {
      const done = m[2] !== ' ';
      out.push(`<label class="ck${done ? ' done' : ''}" data-line="${i}"><input type="checkbox" tabindex="-1" ${done ? 'checked' : ''}><span>${subDate(inline(m[3]))}</span></label>`);
    } else if (/^#{1,3} /.test(ln)) out.push(`<div class="h">${inline(ln.replace(/^#{1,3} /, ''))}</div>`);
    else if (/^\s*[-*] /.test(ln)) out.push(`<div class="li">• ${inline(ln.replace(/^\s*[-*] /, ''))}</div>`);
    else if ((n = ln.match(OL))) out.push(`<div class="li ol${n[1] ? ' sub' : ''}"><span class="num">${n[2]}.</span> ${inline(n[3])}</div>`);
    else if ((n = ln.match(QUOTE))) out.push(`<div class="quote">${n[1].trim() ? inline(n[1]) : '&nbsp;'}</div>`);
    else out.push(`<div>${ln.trim() ? inline(ln) : '&nbsp;'}</div>`);
  });
  if (code !== null) out.push(`<pre>${esc(code.join('\n'))}</pre>`);
  return out.join('');
}

/** Nombre de cases cochées / total. */
export function progress(text) {
  let d = 0, t = 0;
  for (const ln of String(text || '').split('\n')) {
    const m = ln.match(CHECKBOX);
    if (m) { t++; if (m[2] !== ' ') d++; }
  }
  return { d, t };
}

/** Coche/décoche la case de la ligne `idx` (index de ligne 0-based). */
export function toggleLine(text, idx) {
  const lines = String(text).split('\n');
  if (lines[idx] && CHECKBOX.test(lines[idx])) {
    lines[idx] = lines[idx].replace(/- \[( |x|X)\]/, (_m, c) => (c === ' ' ? '- [x]' : '- [ ]'));
  }
  return lines.join('\n');
}
