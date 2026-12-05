import { ymd } from './dates.js';
import { cleanRepeat } from './repeat.js';
import { COLORS } from './schema.js';
import { uid } from './util.js';

/**
 * Modèles de notes / tâches. `{{date}}` est remplacé par la date du jour à la création.
 * Les modèles de l'utilisateur sont stockés dans `state.templates` ; ceux-ci sont intégrés (non modifiables).
 */
export const BUILTIN = Object.freeze([
  { id: 'b-meeting', kind: 'note', name: 'Compte rendu de réunion', title: 'Réunion {{date}}', color: 'blue', tags: ['réunion'],
    body: '## Participants\n- \n\n## Ordre du jour\n- \n\n## Décisions\n- \n\n## Actions\n- [ ] ' },
  { id: 'b-journal', kind: 'note', name: 'Journal du jour', title: 'Journal {{date}}', color: 'green', tags: ['journal'],
    body: '## À faire aujourd’hui\n- [ ] \n\n## Fait\n- \n\n## Notes\n' },
  { id: 'b-check', kind: 'note', name: 'Checklist', title: 'Checklist', color: 'yellow', tags: [], body: '- [ ] \n- [ ] \n- [ ] ' },
  { id: 'b-snippet', kind: 'note', name: 'Commande / snippet', title: 'Snippet', color: 'gray', tags: ['snippet'], body: '```\n\n```\n\nContexte : ' },
  { id: 'b-deploy', kind: 'task', name: 'Procédure de déploiement', title: 'Déploiement {{date}}', prio: 2, tags: ['déploiement'],
    body: '- [ ] Sauvegarder\n- [ ] Déployer\n- [ ] Vérifier les journaux\n- [ ] Prévenir l’équipe' },
  { id: 'b-weekly', kind: 'task', name: 'Revue hebdomadaire', title: 'Revue de la semaine', prio: 1, tags: ['revue'], repeat: { every: 'week', n: 1 },
    body: '- [ ] Relire les tâches en retard\n- [ ] Planifier la semaine\n- [ ] Archiver le terminé' }
]);

const fr = d => d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
export const fill = (s, today = new Date()) => String(s ?? '').replace(/\{\{date\}\}/g, fr(today)).replace(/\{\{iso\}\}/g, ymd(today));

export function cleanTemplate(t) {
  if (!t || typeof t !== 'object' || (t.kind !== 'note' && t.kind !== 'task')) return null;
  const name = typeof t.name === 'string' ? t.name.trim().slice(0, 80) : '';
  if (!name) return null;
  const tags = Array.isArray(t.tags) ? [...new Set(t.tags.filter(x => typeof x === 'string').map(x => x.trim().toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, 20) : [];
  return {
    id: typeof t.id === 'string' && t.id.length <= 64 && t.id ? t.id : uid(), kind: t.kind, name,
    title: typeof t.title === 'string' ? t.title.slice(0, 300) : '', body: typeof t.body === 'string' ? t.body.slice(0, 100000) : '',
    color: COLORS.includes(t.color) ? t.color : 'yellow', tags, prio: Number.isInteger(t.prio) ? Math.min(3, Math.max(0, t.prio)) : 0, repeat: cleanRepeat(t.repeat)
  };
}

/** Modèle -> champs prêts à fusionner dans une nouvelle note ou tâche. */
export const instantiate = (t, today = new Date()) => ({ title: fill(t.title, today), body: fill(t.body, today), color: t.color || 'yellow', tags: [...(t.tags || [])], prio: t.prio || 0, repeat: cleanRepeat(t.repeat) });

export const fromNote = n => cleanTemplate({ kind: 'note', name: n.title.trim() || 'Modèle de note', title: n.title, body: n.body, color: n.color, tags: n.tags });
export const fromTask = t => cleanTemplate({ kind: 'task', name: t.title.trim() || 'Modèle de tâche', title: t.title, body: t.desc, tags: t.tags, prio: t.prio, repeat: t.repeat });
