import { uid } from './util.js';
import { t as tr } from '../i18n/index.js'; // « t » désigne souvent une tâche ici

/**
 * Synchronisation bidirectionnelle tâches NoteDock <-> Google Tasks (logique pure, `api` injecté).
 *
 *   projet NoteDock  <->  liste Google          (sans projet <-> liste par défaut de Google)
 *   tâche NoteDock   <->  tâche Google           titre, description, échéance (jour), terminée oui/non
 * Non synchronisés (restent locaux) : priorité, tags, statut « en cours », ordre.
 *
 * Principe : chaque élément lié garde `gid` (id Google), `glist` et `ghash` = empreinte du contenu au dernier
 * passage. « Modifié ici » = empreinte locale != ghash ; « modifié chez Google » = empreinte distante != ghash.
 * Les deux modifiés et différents -> le plus récent gagne. Aucun horodatage d'horloge n'est requis ailleurs.
 *
 * `api` : lists() · defaultList() · tasks(listId) [tout, y compris supprimées] · insert(listId, body) ·
 *         patch(listId, id, body) · remove(listId, id) · insertList(title) · patchList(id, title)
 */

const MAX_TITLE = 1000, MAX_NOTES = 8000; // limites Google (8192 pour les notes) : on tronque de façon identique des deux côtés
const clip = (s, n) => String(s ?? '').slice(0, n);
const day = d => (d ? String(d).slice(0, 10) : null);

export const hashLocal = t => JSON.stringify([clip(t.title, MAX_TITLE), clip(t.desc, MAX_NOTES), t.status === 'done', t.due || null]);
export const hashRemote = r => JSON.stringify([clip(r.title, MAX_TITLE), clip(r.notes, MAX_NOTES), r.status === 'completed', day(r.due)]);
export const hashName = s => clip(s, 200);

const bodyOf = t => ({
  title: clip(t.title, MAX_TITLE),
  notes: clip(t.desc, MAX_NOTES),
  status: t.status === 'done' ? 'completed' : 'needsAction',
  due: t.due ? `${t.due}T00:00:00.000Z` : null,
  ...(t.status === 'done' ? {} : { completed: null })
});

const unlink = o => { o.gid = null; o.glist = null; o.ghash = null; o.gupdated = null; };
const clone = o => JSON.parse(JSON.stringify(o));
const lc = s => String(s ?? '').trim().toLowerCase();

/** Fusionne dans une COPIE de l'état et renvoie { work, stats }. Lève si les listes Google sont inaccessibles. */
export async function mergeGoogleTasks(state, api, { now = Date.now() } = {}) {
  const W = { projects: clone(state.projects), tasks: clone(state.tasks) };
  const stats = { pushed: 0, pulled: 0, created: 0, removedLocal: 0, removedRemote: 0, errors: [] };
  const knownTasks = new Set((state.gknown || []).filter(k => k.kind === 'task').map(k => k.gid));
  const knownProjects = new Set((state.gknown || []).filter(k => k.kind === 'project').map(k => k.gid));
  const safe = async (label, fn) => { try { return await fn(); } catch (e) { stats.errors.push(`${label} : ${e && e.message ? e.message : e}`); return undefined; } };

  const remoteLists = await api.lists();
  const def = await api.defaultList();
  const listIds = new Set(remoteLists.map(l => l.id));

  /* ---- 1. Projets <-> listes ---- */
  const ignoredProjects = new Set(); // supprimés ici : on ne les réimporte pas et on ne touche pas à la liste Google
  const linked = new Set();
  for (const p of W.projects) {
    if (!p.gid) continue;
    if (!listIds.has(p.gid) || p.gid === def.id) { unlink(p); for (const t of W.tasks) if (t.glist === p.gid) unlink(t); continue; } // liste supprimée côté Google
    linked.add(p.gid);
    const list = remoteLists.find(l => l.id === p.gid);
    const localChanged = hashName(p.name) !== p.ghash, remoteChanged = hashName(list.title) !== p.ghash;
    if (remoteChanged && list.title && (!localChanged || hashName(list.title) !== hashName(p.name))) {
      p.name = list.title; p.ghash = hashName(list.title); stats.pulled++;
    } else if (localChanged) {
      const r = await safe(tr('renommage « {nom} »', { nom: p.name }), () => api.patchList(p.gid, p.name));
      if (r) { p.ghash = hashName(p.name); stats.pushed++; }
    } else p.ghash = hashName(p.name);
  }
  for (const p of W.projects.filter(x => !x.gid)) {
    const match = remoteLists.find(l => l.id !== def.id && !linked.has(l.id) && !knownProjects.has(l.id) && lc(l.title) === lc(p.name));
    if (match) { p.gid = match.id; p.ghash = hashName(match.title); linked.add(match.id); continue; }
    const r = await safe(tr('création de la liste « {nom} »', { nom: p.name }), () => api.insertList(p.name));
    if (r && r.id) { p.gid = r.id; p.ghash = hashName(p.name); linked.add(r.id); stats.created++; }
  }
  for (const l of remoteLists) {
    if (l.id === def.id || linked.has(l.id)) continue;
    if (knownProjects.has(l.id)) { ignoredProjects.add(l.id); continue; }
    W.projects.push({ id: uid(), name: clip(l.title, 100).trim() || 'Liste', color: 'blue', gid: l.id, glist: null, gupdated: l.updated || null, ghash: hashName(l.title) });
    linked.add(l.id); stats.created++;
  }
  const projectById = new Map(W.projects.map(p => [p.id, p]));
  const desiredList = t => (t.project ? (projectById.get(t.project)?.gid || null) : def.id);

  /* ---- 2. Tâches déplacées vers un autre projet : suppression chez Google, recréation dans la bonne liste ---- */
  for (const t of W.tasks) {
    const want = desiredList(t);
    if (t.gid && want && want !== t.glist) {
      await safe(tr('déplacement « {nom} »', { nom: t.title }), async () => { await api.remove(t.glist, t.gid); });
      unlink(t);
    }
  }

  /* ---- 3. Google -> NoteDock, liste par liste ---- */
  const byGid = new Map(W.tasks.filter(t => t.gid).map(t => [t.gid, t]));
  const removedLocal = new Set(), carry = new Set();
  const maxOrder = () => W.tasks.reduce((m, t) => Math.max(m, Number.isFinite(t.order) ? t.order : 0), -1);
  for (const list of remoteLists) {
    if (ignoredProjects.has(list.id)) continue;
    const remote = await safe(tr('lecture de « {nom} »', { nom: list.title }), () => api.tasks(list.id));
    if (!remote) continue; // jamais de suppression sur la foi d'une lecture échouée
    const seen = new Set();
    const projectId = list.id === def.id ? null : (W.projects.find(p => p.gid === list.id)?.id ?? null);
    for (const r of remote) {
      seen.add(r.id);
      const t = byGid.get(r.id);
      if (r.deleted) {
        if (t && !removedLocal.has(t.id)) {
          if (hashLocal(t) === t.ghash) { removedLocal.add(t.id); stats.removedLocal++; } else unlink(t);
        }
        continue;
      }
      if (!t) {
        if (knownTasks.has(r.id)) { // supprimée ici depuis le dernier passage
          const ok = await safe(tr('suppression « {nom} »', { nom: r.title }), async () => { await api.remove(list.id, r.id); return true; });
          if (ok) stats.removedRemote++; else carry.add(r.id); // échec : on s'en souvient pour ne pas la réimporter
          continue;
        }
        // Création interrompue (coupure réseau après l'envoi) : la tâche existe chez Google mais n'est pas liée ici.
        // Contenu identique dans la liste voulue -> on relie au lieu d'importer un double (puis d'en recréer un autre).
        const hr = hashRemote(r);
        const twin = W.tasks.find(x => !x.gid && !removedLocal.has(x.id) && desiredList(x) === list.id && hashLocal(x) === hr);
        if (twin) { twin.gid = r.id; twin.glist = list.id; twin.ghash = hr; twin.gupdated = r.updated || null; byGid.set(r.id, twin); stats.relinked = (stats.relinked || 0) + 1; continue; }
        const n = {
          id: uid(), title: clip(r.title, 200), desc: clip(r.notes, 20000), project: projectId,
          status: r.status === 'completed' ? 'done' : 'todo', prio: 0, due: day(r.due), tags: [], order: maxOrder() + 1,
          created: now, updated: now, completedAt: r.status === 'completed' ? now : null,
          gid: r.id, glist: list.id, gupdated: r.updated || null, ghash: hashRemote(r)
        };
        W.tasks.push(n); byGid.set(r.id, n); stats.created++;
        continue;
      }
      if (t.glist !== list.id) continue;
      const hr = hashRemote(r), hl = hashLocal(t);
      const localChanged = hl !== t.ghash, remoteChanged = hr !== t.ghash;
      const pull = () => {
        t.title = clip(r.title, 200); t.desc = clip(r.notes, 20000); t.due = day(r.due);
        const done = r.status === 'completed';
        if (done && t.status !== 'done') { t.status = 'done'; t.completedAt = now; }
        else if (!done && t.status === 'done') { t.status = 'todo'; t.completedAt = null; }
        t.updated = now; t.ghash = hr; t.gupdated = r.updated || null; stats.pulled++;
      };
      const push = async () => {
        const res = await safe(tr('envoi « {nom} »', { nom: t.title }), () => api.patch(list.id, t.gid, bodyOf(t)));
        if (res) { t.ghash = hl; t.gupdated = res.updated || r.updated || null; stats.pushed++; }
      };
      if (!localChanged && !remoteChanged) { t.gupdated = r.updated || t.gupdated; continue; }
      if (hl === hr) { t.ghash = hr; t.gupdated = r.updated || null; continue; }
      if (localChanged && !remoteChanged) await push();
      else if (!localChanged) pull();
      else if ((Date.parse(r.updated) || 0) >= t.updated) pull(); // conflit : le plus récent gagne
      else await push();
    }
    // Tâches liées à cette liste que Google ne renvoie plus (purgées) : supprimées ici si non modifiées
    for (const t of W.tasks) {
      if (t.glist !== list.id || !t.gid || seen.has(t.gid) || removedLocal.has(t.id)) continue;
      if (hashLocal(t) === t.ghash) { removedLocal.add(t.id); stats.removedLocal++; } else unlink(t);
    }
  }
  W.tasks = W.tasks.filter(t => !removedLocal.has(t.id));

  /* ---- 4. NoteDock -> Google : nouvelles tâches ---- */
  for (const t of W.tasks) {
    if (t.gid) continue;
    const want = desiredList(t);
    if (!want || ignoredProjects.has(want)) continue;
    const res = await safe(tr('création « {nom} »', { nom: t.title }), () => api.insert(want, bodyOf(t)));
    if (res && res.id) { t.gid = res.id; t.glist = want; t.ghash = hashLocal(t); t.gupdated = res.updated || null; stats.created++; }
  }

  const known = [
    ...W.projects.filter(p => p.gid).map(p => ({ kind: 'project', gid: p.gid })),
    ...[...ignoredProjects].map(gid => ({ kind: 'project', gid })),
    ...W.tasks.filter(t => t.gid).map(t => ({ kind: 'task', gid: t.gid })),
    ...[...carry].map(gid => ({ kind: 'task', gid }))
  ];
  return { work: { ...W, gknown: known }, stats };
}

const CONTENT_T = ['title', 'desc', 'status', 'due', 'completedAt', 'project', 'updated'];
const LINK = ['gid', 'glist', 'gupdated', 'ghash'];

/**
 * Reporte la fusion dans l'état VIVANT (l'utilisateur a pu éditer pendant les échanges réseau) :
 * un contenu n'est écrasé que si l'élément n'a pas changé depuis la lecture ; les liens Google sont toujours posés.
 */
export function applyMerge(live, before, work) {
  const beforeT = new Map(before.tasks.map(t => [t.id, t])), workT = new Map(work.tasks.map(t => [t.id, t]));
  const liveT = new Map(live.tasks.map(t => [t.id, t]));
  for (const w of work.tasks) {
    const b = beforeT.get(w.id), l = liveT.get(w.id);
    if (!b) { if (!l) live.tasks.push(w); continue; }
    if (!l) continue;
    const untouched = l.updated === b.updated;
    for (const k of LINK) l[k] = w[k];
    if (untouched) for (const k of CONTENT_T) l[k] = w[k];
  }
  live.tasks = live.tasks.filter(l => { const b = beforeT.get(l.id); return !(b && !workT.has(l.id) && l.updated === b.updated); });

  const beforeP = new Map(before.projects.map(p => [p.id, p])), liveP = new Map(live.projects.map(p => [p.id, p]));
  for (const w of work.projects) {
    const l = liveP.get(w.id);
    if (!l) { if (!beforeP.has(w.id)) live.projects.push(w); continue; }
    for (const k of LINK) l[k] = w[k];
    if (l.name === beforeP.get(w.id)?.name) l.name = w.name;
  }
  live.gknown = [...(live.gknown || []).filter(k => k.kind === 'note'), ...work.gknown]; // les entrées « note » appartiennent à la synchro Drive
}

/** Une passe complète. `store` : { get, mutate }. Renvoie les statistiques. */
export async function runSync(store, api, opts) {
  const before = clone({ projects: store.get().projects, tasks: store.get().tasks, gknown: store.get().gknown || [] });
  const { work, stats } = await mergeGoogleTasks(before, api, opts);
  store.mutate(live => { applyMerge(live, before, work); });
  return stats;
}
