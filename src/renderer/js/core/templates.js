import { ymd } from './dates.js';
import { cleanRepeat } from './repeat.js';
import { COLORS } from './schema.js';
import { uid } from './util.js';
import { t as tr, tk, locale } from '../i18n/index.js';

/**
 * Modèles de notes / tâches. `{{date}}` est remplacé par la date du jour à la création.
 * Les modèles de l'utilisateur sont stockés dans `state.templates` ; ceux-ci sont intégrés (non modifiables).
 */
// Textes en français (clés de traduction) : traduits à l'affichage (builtinName) et à la création (instantiate).
const RAW = [
  { id: 'b-meeting', kind: 'note', name: tk('Compte rendu de réunion'), title: tk('Réunion {{date}}'), color: 'blue', tags: [tk('réunion')],
    body: tk('## Participants\n- \n\n## Ordre du jour\n- \n\n## Décisions\n- \n\n## Actions\n- [ ] ') },
  { id: 'b-journal', kind: 'note', name: tk('Journal du jour'), title: tk('Journal {{date}}'), color: 'green', tags: [tk('journal')],
    body: tk('## À faire aujourd’hui\n- [ ] \n\n## Fait\n- \n\n## Notes\n') },
  { id: 'b-check', kind: 'note', name: tk('Checklist'), title: tk('Checklist'), color: 'yellow', tags: [], body: '- [ ] \n- [ ] \n- [ ] ' },
  { id: 'b-snippet', kind: 'note', name: tk('Commande / snippet'), title: tk('Snippet'), color: 'gray', tags: [tk('snippet')], body: tk('```\n\n```\n\nContexte : ') },
  { id: 'b-deploy', kind: 'task', name: tk('Procédure de déploiement'), title: tk('Déploiement {{date}}'), prio: 2, tags: [tk('déploiement')],
    body: tk('- [ ] Sauvegarder\n- [ ] Déployer\n- [ ] Vérifier les journaux\n- [ ] Prévenir l’équipe') },
  { id: 'b-weekly', kind: 'task', name: tk('Revue hebdomadaire'), title: tk('Revue de la semaine'), prio: 1, tags: [tk('revue')], repeat: { every: 'week', n: 1 },
    body: tk('- [ ] Relire les tâches en retard\n- [ ] Planifier la semaine\n- [ ] Archiver le terminé') }
];
RAW.forEach(x => Object.freeze(x));
export const BUILTIN = Object.freeze(RAW);
const isBuiltin = x => !!x && BUILTIN.includes(x);
/** Nom affiché d'un modèle (intégré : traduit ; de l'utilisateur : tel quel). */
export const templateName = x => (isBuiltin(x) ? tr(x.name) : x.name);

const short = d => d.toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
export const fill = (s, today = new Date()) => String(s ?? '').replace(/\{\{date\}\}/g, short(today)).replace(/\{\{iso\}\}/g, ymd(today));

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
export const instantiate = (t, today = new Date()) => {
  const l = isBuiltin(t) ? s => tr(s) : s => s;
  return { title: fill(l(t.title), today), body: fill(l(t.body), today), color: t.color || 'yellow', tags: (t.tags || []).map(l), prio: t.prio || 0, repeat: cleanRepeat(t.repeat) };
};

export const fromNote = n => cleanTemplate({ kind: 'note', name: n.title.trim() || tr('Modèle de note'), title: n.title, body: n.body, color: n.color, tags: n.tags });
export const fromTask = t => cleanTemplate({ kind: 'task', name: t.title.trim() || tr('Modèle de tâche'), title: t.title, body: t.desc, tags: t.tags, prio: t.prio, repeat: t.repeat });
