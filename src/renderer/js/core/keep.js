import { uid } from './util.js';
import { COLORS } from './schema.js';
import { tn } from '../i18n/index.js';

/**
 * Import Google Keep (export Google Takeout : un fichier .json par note).
 * Pur : prend les textes JSON, renvoie des notes NoteDock. Les notes à la corbeille sont ignorées.
 */

const COLOR_MAP = { RED: 'pink', PINK: 'pink', ORANGE: 'yellow', YELLOW: 'yellow', GREEN: 'green', TEAL: 'green', BLUE: 'blue', CERULEAN: 'blue', PURPLE: 'purple', BROWN: 'gray', GRAY: 'gray', DEFAULT: 'yellow', WHITE: 'yellow' };
const slug = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, '-').slice(0, 40);
const usec = (v, def) => { const n = Number(v) / 1000; return Number.isFinite(n) && n > 0 ? Math.round(n) : def; };
const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Un export Keep -> note NoteDock, ou null (corbeille / JSON qui n'en est pas un). */
export function parseKeepNote(text, now = Date.now()) {
  let k;
  try { k = JSON.parse(text); } catch { return null; }
  if (!k || typeof k !== 'object' || Array.isArray(k) || k.isTrashed) return null;
  if (!('textContent' in k) && !('listContent' in k) && !('title' in k)) return null;
  const lines = [];
  if (typeof k.textContent === 'string' && k.textContent) lines.push(k.textContent);
  if (Array.isArray(k.listContent)) {
    for (const it of k.listContent) if (it && typeof it.text === 'string') lines.push(`- [${it.isChecked ? 'x' : ' '}] ${it.text.replace(/\r?\n/g, ' ')}`);
  }
  const links = (Array.isArray(k.annotations) ? k.annotations : []).filter(a => a && typeof a.url === 'string' && /^https?:\/\//i.test(a.url));
  if (links.length) lines.push('', ...links.map(a => `🔗 ${a.title ? `${String(a.title).replace(/[\r\n]+/g, ' ')} — ` : ''}${a.url}`));
  const attachments = Array.isArray(k.attachments) ? k.attachments.length : 0;
  if (attachments) lines.push('', `📎 ${tn(attachments, '{n} pièce jointe (non importée)', '{n} pièces jointes (non importées)')}`);
  const created = usec(k.createdTimestampUsec, now), updated = usec(k.userEditedTimestampUsec, created);
  const tags = [...new Set((Array.isArray(k.labels) ? k.labels : []).map(l => slug(l && l.name)).filter(Boolean))].slice(0, 20);
  const title = typeof k.title === 'string' ? k.title.slice(0, 300) : '';
  const body = lines.join('\n');
  if (!title.trim() && !body.trim()) return null;
  const color = COLOR_MAP[String(k.color || 'DEFAULT').toUpperCase()] || 'yellow';
  return { title, body, color: COLORS.includes(color) ? color : 'yellow', pinned: !!k.isPinned, archived: !!k.isArchived, tags, created, updated };
}

/**
 * Importe plusieurs fichiers. `existing` : notes déjà présentes (doublons ignorés : même titre et même contenu).
 * Renvoie { notes, skipped, ignored } — `ignored` = fichiers qui ne sont pas des notes (corbeille, autres JSON).
 */
export function importKeep(texts, existing = [], { now = Date.now() } = {}) {
  const seen = new Set(existing.map(n => `${norm(n.title)}\n${norm(n.body)}`));
  const base = existing.reduce((m, n) => Math.max(m, Number.isFinite(n.order) ? n.order : 0), -1) + 1;
  const notes = [];
  let skipped = 0, ignored = 0;
  for (const t of texts) {
    const p = parseKeepNote(t, now);
    if (!p) { ignored++; continue; }
    const key = `${norm(p.title)}\n${norm(p.body)}`;
    if (seen.has(key)) { skipped++; continue; }
    seen.add(key);
    notes.push({ id: uid(), ...p, order: 0, locked: false, contact: null, fid: null, fname: null, fmd5: null, fhash: null });
  }
  // Les plus récemment modifiées en premier, comme dans Keep.
  notes.sort((a, b) => b.updated - a.updated).forEach((n, i) => { n.order = base + i; });
  return { notes, skipped, ignored };
}
