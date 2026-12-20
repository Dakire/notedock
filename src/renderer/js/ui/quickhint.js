import { esc } from '../core/util.js';
import { parseCapture } from '../core/quick.js';
import { dueInfo } from '../core/dates.js';
import { ico } from './icons.js';
import { $ } from './dom.js';
import { ui, PRIO_LABELS } from './ui.js';
import { t, tn } from '../i18n/index.js';

/**
 * Saisie rapide visible : pendant la frappe, ce que NoteDock a compris (type, échéance, priorité, tags, éléments
 * d'une liste) s'affiche en puces au-dessus du champ, tel que l'élément sera créé. Rien de compris : rien d'affiché.
 */
export function quickHint() {
  const box = $('#qhint'), raw = $('#quick').value.trim();
  const fallback = ui.tab === 'notes' ? 'note' : ui.tab === 'tasks' ? 'task' : ui.quickType;
  const q = raw ? parseCapture(raw, fallback) : null;
  const prefixed = !!raw && /^(t|n|l)\s*:/i.test(raw);
  const chip = (icon, label, cls = '') => `<span class="qh${cls ? ` ${cls}` : ''}">${icon}${label}</span>`;
  const parts = [];
  if (q) {
    if (prefixed) parts.push(chip(ico(q.kind === 'task' ? 'checksq' : q.kind === 'list' ? 'list' : 'tpl'), esc(q.kind === 'task' ? t('Tâche') : q.kind === 'list' ? t('Liste') : t('Note')), 'kind'));
    if (q.kind === 'task') { // une note ne garde que ses tags (échéance et priorité sont propres aux tâches)
      const di = dueInfo(q.due);
      if (di) parts.push(chip(ico('cal'), esc(di.label), di.cls));
      if (q.prio) parts.push(chip(ico('flag'), esc(t(PRIO_LABELS[q.prio])), `p${q.prio}`));
    }
    if (q.kind === 'list' && q.items.length) parts.push(chip(ico('checksq'), esc(tn(q.items.length, '{n} élément', '{n} éléments'))));
    for (const x of q.tags) parts.push(chip('', `#${esc(x)}`));
  }
  box.hidden = !parts.length;
  box.innerHTML = parts.length ? `<span class="qlbl">${t('Compris :')}</span>${parts.join('')}` : '';
}
