// Fichiers déposés sur le panneau (ou choisis avec « Importer des fichiers… ») : classement et conversion (pur).
import { LIMITS } from './schema.js';
import { t, tn } from '../i18n/index.js';

export const DROP_MAX_FILES = 50;
export const DROP_LIMITS = { text: 5 * 1024 * 1024, json: 64 * 1024 * 1024, zip: 200 * 1024 * 1024 };

/** Type d'un fichier d'après son nom : 'text' (.md .markdown .txt), 'json', 'zip', ou null (ignoré). */
export function fileKind(name) {
  const ext = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  if (ext === 'md' || ext === 'markdown' || ext === 'txt') return 'text';
  if (ext === 'json') return 'json';
  if (ext === 'zip') return 'zip';
  return null;
}

/** Contenu d'un .json : 'backup' (sauvegarde NoteDock), 'keep' (note Google Keep), ou null. */
export function jsonKind(text) {
  let v;
  try { v = JSON.parse(text); } catch { return null; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  if (Number.isInteger(v.v) && (Array.isArray(v.notes) || Array.isArray(v.tasks))) return 'backup';
  if ('textContent' in v || 'listContent' in v || ('title' in v && 'userEditedTimestampUsec' in v)) return 'keep';
  return null;
}

/**
 * Note créée depuis un fichier texte. Titre : premier titre Markdown « # … » s'il ouvre le fichier (retiré du corps),
 * sinon le nom du fichier sans extension. Corps tronqué à la limite d'une note (signalé par `truncated`).
 */
export function noteFromText(name, text) {
  let body = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  let title = String(name || '').replace(/\.[^.]+$/, '').trim();
  const h = /^#\s+(.+)\n?/.exec(body);
  if (h) { title = h[1].trim(); body = body.slice(h[0].length).replace(/^\n+/, ''); }
  const truncated = body.length > LIMITS.text;
  return { title: title.slice(0, LIMITS.title), body: body.slice(0, LIMITS.text), truncated };
}

/** Résumé lisible d'un dépôt : « 2 notes créées · 5 notes Keep importées (1 déjà présente) · 1 fichier ignoré ». */
export function dropSummary({ notes = 0, keep = 0, keepSkipped = 0, ignored = 0, truncated = 0 }) {
  return [
    notes ? tn(notes, '{n} note créée', '{n} notes créées') : '',
    keep ? tn(keep, '{n} note Keep importée', '{n} notes Keep importées') : '',
    keepSkipped ? tn(keepSkipped, '{n} déjà présente', '{n} déjà présentes') : '',
    truncated ? tn(truncated, '{n} note tronquée (trop longue)', '{n} notes tronquées (trop longues)') : '',
    ignored ? tn(ignored, '{n} fichier ignoré', '{n} fichiers ignorés') : ''
  ].filter(Boolean).join(' · ') || t('Rien à importer');
}
