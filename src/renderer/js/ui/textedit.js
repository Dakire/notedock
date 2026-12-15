// Édition de texte partagée par la fiche et les post-it (aucune dépendance à l'état de l'application).

/** Entrée prolonge les listes/cases ; Tab indente. */
export function listKeys(e, ta) {
  if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && ta.selectionStart === ta.selectionEnd) {
    const pos = ta.selectionStart, start = ta.value.lastIndexOf('\n', pos - 1) + 1, line = ta.value.slice(start, pos);
    const m = line.match(/^(\s*)(- \[[ xX]\] |- |\* |\d+\. )(.*)$/);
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
