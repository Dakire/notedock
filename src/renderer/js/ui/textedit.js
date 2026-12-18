// Édition de texte partagée par la fiche et les post-it (aucune dépendance à l'état de l'application).
import { formatEdit } from '../core/format.js';

/**
 * Remplace [a, b] par `text` en passant par l'édition native (insertText) : Ctrl+Z annule aussi la mise en forme.
 * Repli sur setRangeText si la commande n'est pas disponible. Un événement « input » part dans les deux cas.
 */
function replaceRange(ta, a, b, text) {
  ta.focus();
  ta.setSelectionRange(a, b);
  const ok = text ? document.execCommand('insertText', false, text) : (a === b || document.execCommand('delete'));
  if (!ok || ta.value.slice(a, a + text.length) !== text) {
    ta.setRangeText(text, a, b, 'end');
    ta.dispatchEvent(new Event('input'));
  }
}

/** Gras, italique, souligné, barré, surligné, couleur : pose ou retire la mise en forme sur la sélection. */
export function applyFormat(ta, kind, color = null) {
  if (!ta || ta.readOnly || ta.disabled) return false;
  const r = formatEdit(ta.value, ta.selectionStart, ta.selectionEnd, kind, color);
  if (!r) { ta.focus(); return false; }
  if (ta.maxLength > 0 && ta.value.length - (r.to - r.from) + r.text.length > ta.maxLength) { ta.focus(); return false; }
  replaceRange(ta, r.from, r.to, r.text);
  ta.setSelectionRange(r.selStart, r.selEnd);
  return true;
}

/** Entrée prolonge les listes/cases ; Tab indente. */
export function listKeys(e, ta) {
  if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && ta.selectionStart === ta.selectionEnd) {
    const pos = ta.selectionStart, start = ta.value.lastIndexOf('\n', pos - 1) + 1, line = ta.value.slice(start, pos);
    const m = line.match(/^(\s*)(- \[[ xX]\] |- |\* |\d+\. |> )(.*)$/);
    if (m) {
      e.preventDefault();
      if (!m[3].trim()) ta.setRangeText('', start, pos, 'end'); // ligne vide : on sort de la liste
      else {
        const mark = m[2].startsWith('- [') ? '- [ ] ' : /^\d+\./.test(m[2]) ? `${parseInt(m[2], 10) + 1}. ` : m[2];
        ta.setRangeText('\n' + m[1] + mark, pos, pos, 'end');
      }
      ta.dispatchEvent(new Event('input'));
    }
  } else if (e.key === 'Tab' && !e.shiftKey) {
    e.preventDefault();
    ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end');
    ta.dispatchEvent(new Event('input'));
  }
}
