import { ymd } from './dates.js';
import { t } from '../i18n/index.js';

export function toMarkdown(state, today = new Date()) {
  const out = [`# NoteDock — ${t('export')} ${ymd(today)}`, '', `## ${t('Tâches')}`, ''];
  const groups = [[null, t('Boîte de réception')], ...state.projects.map(p => [p.id, p.name])];
  for (const [pid, name] of groups) {
    const ts = state.tasks.filter(x => (x.project || null) === pid);
    if (!ts.length) continue;
    out.push(`### ${name}`, '');
    for (const k of ts) {
      out.push(`- [${k.status === 'done' ? 'x' : ' '}] ${k.title}${k.status === 'doing' ? ` *(${t('en cours')})*` : ''}${k.due ? ` — ${k.due}` : ''}${k.prio ? ` — P${k.prio}` : ''}${k.contact ? ` — 👤 ${k.contact.name}` : ''}${k.tags.length ? ' ' + k.tags.map(x => '#' + x).join(' ') : ''}`);
      if (k.desc.trim()) out.push(...k.desc.split('\n').map(l => '    ' + l));
    }
    out.push('');
  }
  out.push(`## ${t('Notes')}`, '');
  for (const n of state.notes) {
    out.push(`### ${n.title || t('(sans titre)')}${n.archived ? ` *(${t('archivée')})*` : ''}${n.locked ? ` *(${t('verrouillée')})*` : ''}`, '', n.locked ? `*(${t('contenu chiffré : non exporté en Markdown')})*` : n.body);
    if (n.contact) out.push('', `👤 ${n.contact.name}${n.contact.email ? ` <${n.contact.email}>` : ''}`);
    if (n.tags.length) out.push('', n.tags.map(x => '#' + x).join(' '));
    out.push('');
  }
  return out.join('\n');
}
