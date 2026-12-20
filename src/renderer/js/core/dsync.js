import { uid } from './util.js';
import { parseTags } from './quick.js';
import { COLORS } from './schema.js';
import { t as tr } from '../i18n/index.js'; // « t » désigne souvent une tâche ici

/**
 * Synchronisation bidirectionnelle notes NoteDock <-> fichiers Markdown dans « Mon Drive / NoteDock » (logique pure, `api` injecté).
 *
 *   une note = un fichier `<titre>.md` ; le corps est le texte de la note, précédé d'un en-tête YAML minimal
 *   (nd, color, pinned, archived, tags, contact) pour que rien ne se perde et que le fichier reste lisible partout.
 * Liens locaux par note : `fid` (id du fichier), `fname`, `fmd5` (md5 distant au dernier passage), `fhash` (empreinte locale).
 * « Modifié ici » = empreinte locale != fhash ; « modifié sur Drive » = md5 ou nom différents. Les deux -> le plus récent gagne.
 *
 * `api` : folder() -> {id, created} · list(folderId) -> [{id,name,modifiedTime,md5Checksum,appProperties,trashed}] ·
 *         get(fileId) -> texte · create(folderId, {name, content, nd}) -> meta · update(fileId, {name, content}) -> meta · trash(fileId)
 */

export const hash53 = (str, seed = 0) => {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
};

const clean1 = s => String(s ?? '').replace(/[\r\n]+/g, ' ').trim();

const noCtl = str => Array.from(str, c => (c.charCodeAt(0) < 32 ? ' ' : c)).join('');
export const fileName = title => `${noCtl(clean1(title)).replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Sans titre'}.md`;
const titleOf = name => String(name || '').replace(/\.md$/i, '').slice(0, 300);

export function serialize(n) {
  const head = ['---', `nd: ${n.id}`, `color: ${n.color}`, `pinned: ${!!n.pinned}`, `archived: ${!!n.archived}`];
  if (n.tags && n.tags.length) head.push(`tags: ${n.tags.join(', ')}`);
  if (n.contact) head.push(`contact: ${[n.contact.name, n.contact.email, n.contact.phone, n.contact.org].map(clean1).join(' | ')}`);
  if (n.locked) head.push('locked: true');
  head.push('---', '');
  return head.join('\n') + (n.body || '');
}

/** Lit un fichier : en-tête facultatif et tolérant, corps = le reste tel quel. */
export function parseNote(name, text) {
  const out = { title: titleOf(name), body: String(text ?? ''), meta: {} };
  const m = out.body.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (m) {
    out.body = out.body.slice(m[0].length);
    for (const ln of m[1].split(/\r?\n/)) {
      const k = ln.match(/^(\w+):\s*(.*)$/);
      if (k) out.meta[k[1]] = k[2].trim();
    }
  }
  const x = out.meta;
  out.color = COLORS.includes(x.color) ? x.color : null;
  out.pinned = x.pinned === 'true' ? true : x.pinned === 'false' ? false : null;
  out.archived = x.archived === 'true' ? true : x.archived === 'false' ? false : null;
  out.locked = x.locked === 'true' && out.body.startsWith('nd1:');
  out.tags = x.tags !== undefined ? parseTags(x.tags) : null;
  if (x.contact !== undefined) {
    const [name = '', email = '', phone = '', org = ''] = x.contact.split('|').map(s => s.trim());
    out.contact = name || email ? { id: '', name: name || email, email, phone, org } : null;
  } else out.contact = undefined;
  return out;
}

export const hashLocalNote = n => hash53(`${fileName(n.title)}\n${serialize(n)}`);

const unlink = n => { n.fid = null; n.fname = null; n.fmd5 = null; n.fhash = null; };
const clone = o => JSON.parse(JSON.stringify(o));
const MASS = 5; // à partir de 5 suppressions représentant plus de la moitié des notes liées : on suspecte une panne, pas une volonté

export async function mergeDriveNotes(state, api, { now = Date.now() } = {}) {
  const W = { notes: clone(state.notes) };
  const stats = { pushed: 0, pulled: 0, created: 0, removedLocal: 0, removedRemote: 0, relinked: 0, errors: [] };
  const knownNotes = new Set((state.gknown || []).filter(k => k.kind === 'note').map(k => k.gid));
  const carry = new Set();
  const safe = async (label, fn) => { try { return await fn(); } catch (e) { stats.errors.push(`${label} : ${e && e.message ? e.message : e}`); return undefined; } };

  const folder = await api.folder();
  const files = await api.list(folder.id);

  // Dossier recréé (supprimé sur Drive) : on ne détruit rien ici, on renvoie tout.
  if (folder.created) for (const n of W.notes) if (n.fid) { unlink(n); stats.relinked++; }

  const byFid = new Map(W.notes.filter(n => n.fid).map(n => [n.fid, n]));
  const fileIds = new Set(files.map(f => f.id));
  const maxOrder = () => W.notes.reduce((m, n) => Math.max(m, Number.isFinite(n.order) ? n.order : 0), -1);

  // Suppressions candidates côté local (fichier mis à la corbeille ou disparu) : évaluées d'abord pour le garde-fou.
  const linked = W.notes.filter(n => n.fid);
  const gone = [];
  for (const f of files) if (f.trashed && byFid.has(f.id)) gone.push(byFid.get(f.id));
  for (const n of linked) if (!fileIds.has(n.fid) && !gone.includes(n)) gone.push(n);
  const unchangedGone = gone.filter(n => hashLocalNote(n) === n.fhash);
  const suspicious = (unchangedGone.length >= MASS && unchangedGone.length > linked.length / 2) || (files.length === 0 && linked.length > 0);
  const removeLocal = new Set();
  for (const n of gone) {
    if (!suspicious && hashLocalNote(n) === n.fhash) { removeLocal.add(n.id); stats.removedLocal++; } else { unlink(n); stats.relinked++; }
  }

  const fromFile = async (f, n) => {
    const text = await api.get(f.id);
    const p = parseNote(f.name, text);
    n.title = p.title; n.body = p.body; n.locked = p.locked;
    if (p.color) n.color = p.color;
    if (p.pinned !== null) n.pinned = p.pinned;
    if (p.archived !== null) n.archived = p.archived;
    if (p.tags !== null) n.tags = p.tags;
    if (p.contact !== undefined) n.contact = p.contact ? { ...p.contact, id: (n.contact && n.contact.id) || '' } : null;
    n.updated = now; n.fid = f.id; n.fname = f.name; n.fmd5 = f.md5Checksum || null; n.fhash = hashLocalNote(n);
  };
  const toFile = async (n, f) => {
    const name = fileName(n.title), content = serialize(n);
    const meta = await api.update(f.id, { name, content });
    n.fid = f.id; n.fname = (meta && meta.name) || name; n.fmd5 = (meta && meta.md5Checksum) || null; n.fhash = hashLocalNote(n);
  };

  for (const f of files) {
    if (f.trashed) continue;
    let n = byFid.get(f.id);
    if (!n) {
      if (knownNotes.has(f.id)) { // supprimée ici depuis le dernier passage
        const ok = await safe(tr('corbeille « {nom} »', { nom: f.name }), async () => { await api.trash(f.id); return true; });
        if (ok) stats.removedRemote++; else carry.add(f.id);
        continue;
      }
      const nd = f.appProperties && f.appProperties.nd;
      const twin = nd && W.notes.find(x => !x.fid && x.id === nd && !removeLocal.has(x.id));
      if (twin) { n = twin; n.fid = f.id; byFid.set(f.id, n); } // même note copiée d'un autre appareil : on relie au lieu de dupliquer
      else {
        const created = await safe(tr('import « {nom} »', { nom: f.name }), async () => {
          const nn = { id: uid(), title: '', body: '', color: 'yellow', pinned: false, archived: false, tags: [], order: maxOrder() + 1, created: now, updated: now, locked: false, contact: null, fid: f.id, fname: f.name, fmd5: null, fhash: null };
          await fromFile(f, nn);
          return nn;
        });
        if (created) { W.notes.push(created); byFid.set(f.id, created); stats.created++; }
        continue;
      }
    }
    if (removeLocal.has(n.id)) continue;
    const localChanged = hashLocalNote(n) !== n.fhash;
    const remoteChanged = (f.md5Checksum || null) !== n.fmd5 || f.name !== n.fname;
    if (!localChanged && !remoteChanged) continue;
    if (localChanged && !remoteChanged) { const ok = await safe(tr('envoi « {nom} »', { nom: n.title }), async () => { await toFile(n, f); return true; }); if (ok) stats.pushed++; continue; }
    if (!localChanged) { const ok = await safe(tr('lecture « {nom} »', { nom: f.name }), async () => { await fromFile(f, n); return true; }); if (ok) stats.pulled++; continue; }
    // modifiée des deux côtés : même contenu final -> rien à faire ; sinon le plus récent gagne
    await safe(tr('conflit « {nom} »', { nom: n.title }), async () => {
      const remoteNote = { ...clone(n) }; const before = hashLocalNote(n);
      await fromFile(f, remoteNote);
      if (hashLocalNote(remoteNote) === before) { n.fid = f.id; n.fname = f.name; n.fmd5 = f.md5Checksum || null; n.fhash = before; return; }
      if ((Date.parse(f.modifiedTime) || 0) >= n.updated) { Object.assign(n, remoteNote, { id: n.id, order: n.order, created: n.created }); stats.pulled++; }
      else { await toFile(n, f); stats.pushed++; }
    });
  }
  W.notes = W.notes.filter(n => !removeLocal.has(n.id));

  for (const n of W.notes) {
    if (n.fid) continue;
    const meta = await safe(tr('création « {nom} »', { nom: n.title }), () => api.create(folder.id, { name: fileName(n.title), content: serialize(n), nd: n.id }));
    if (meta && meta.id) { n.fid = meta.id; n.fname = meta.name || fileName(n.title); n.fmd5 = meta.md5Checksum || null; n.fhash = hashLocalNote(n); stats.created++; }
  }

  const known = [...W.notes.filter(n => n.fid).map(n => ({ kind: 'note', gid: n.fid })), ...[...carry].map(gid => ({ kind: 'note', gid }))];
  return { work: { ...W, gknown: known }, stats };
}

const CONTENT = ['title', 'body', 'locked', 'color', 'pinned', 'archived', 'tags', 'contact', 'updated'];
const LINK = ['fid', 'fname', 'fmd5', 'fhash'];

/** Reporte la fusion dans l'état vivant sans écraser ce que l'utilisateur a tapé pendant les échanges réseau. */
export function applyDriveMerge(live, before, work) {
  const beforeN = new Map(before.notes.map(n => [n.id, n])), workN = new Map(work.notes.map(n => [n.id, n]));
  const liveN = new Map(live.notes.map(n => [n.id, n]));
  for (const w of work.notes) {
    const b = beforeN.get(w.id), l = liveN.get(w.id);
    if (!b) { if (!l) live.notes.push(w); continue; }
    if (!l) continue;
    const untouched = l.updated === b.updated;
    for (const k of LINK) l[k] = w[k];
    if (untouched) for (const k of CONTENT) l[k] = w[k];
  }
  live.notes = live.notes.filter(l => { const b = beforeN.get(l.id); return !(b && !workN.has(l.id) && l.updated === b.updated); });
  live.gknown = [...(live.gknown || []).filter(k => k.kind !== 'note'), ...work.gknown];
}

export async function runDriveSync(store, api, opts) {
  const before = clone({ notes: store.get().notes, gknown: store.get().gknown || [] });
  const { work, stats } = await mergeDriveNotes(before, api, opts);
  store.mutate(live => { applyDriveMerge(live, before, work); });
  return stats;
}
