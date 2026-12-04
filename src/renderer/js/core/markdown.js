import { esc } from './util.js';

// Mini-markdown volontairement limité : cases à cocher, listes, titres, code, gras, liens http(s).
// Tout est échappé AVANT mise en forme -> pas d'injection HTML possible.

export const CHECKBOX = /^(\s*)- \[( |x|X)\] ?(.*)$/;

function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(https?:\/\/[^\s<]+?)([.,;:!?)]*)(?=\s|$)/g, '<a href="$1" data-url="$1">$1</a>$2');
}

export function renderBody(text) {
  const out = [];
  let code = null;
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
      out.push(`<label class="ck${done ? ' done' : ''}" data-line="${i}"><input type="checkbox" tabindex="-1" ${done ? 'checked' : ''}><span>${inline(m[3])}</span></label>`);
    } else if (/^#{1,3} /.test(ln)) out.push(`<div class="h">${inline(ln.replace(/^#{1,3} /, ''))}</div>`);
    else if (/^\s*[-*] /.test(ln)) out.push(`<div class="li">• ${inline(ln.replace(/^\s*[-*] /, ''))}</div>`);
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
