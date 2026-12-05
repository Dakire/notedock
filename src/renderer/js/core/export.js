import { ymd } from './dates.js';

export function toMarkdown(state, today = new Date()) {
  const out = [`# NoteDock — export ${ymd(today)}`, '', '## Tâches', ''];
  const groups = [[null, 'Boîte de réception'], ...state.projects.map(p => [p.id, p.name])];
  for (const [pid, name] of groups) {
    const ts = state.tasks.filter(t => (t.project || null) === pid);
    if (!ts.length) continue;
    out.push(`### ${name}`, '');
    for (const t of ts) {
      out.push(`- [${t.status === 'done' ? 'x' : ' '}] ${t.title}${t.status === 'doing' ? ' *(en cours)*' : ''}${t.due ? ` — ${t.due}` : ''}${t.prio ? ` — P${t.prio}` : ''}${t.contact ? ` — 👤 ${t.contact.name}` : ''}${t.tags.length ? ' ' + t.tags.map(x => '#' + x).join(' ') : ''}`);
      if (t.desc.trim()) out.push(...t.desc.split('\n').map(l => '    ' + l));
    }
    out.push('');
  }
  out.push('## Notes', '');
  for (const n of state.notes) {
    out.push(`### ${n.title || '(sans titre)'}${n.archived ? ' *(archivée)*' : ''}${n.locked ? ' *(verrouillée)*' : ''}`, '', n.locked ? '*(contenu chiffré : non exporté en Markdown)*' : n.body);
    if (n.contact) out.push('', `👤 ${n.contact.name}${n.contact.email ? ` <${n.contact.email}>` : ''}`);
    if (n.tags.length) out.push('', n.tags.map(x => '#' + x).join(' '));
    out.push('');
  }
  return out.join('\n');
}
