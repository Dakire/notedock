import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeGoogleTasks, applyMerge, runSync } from '../../src/renderer/js/core/gsync.js';
import { sanitize } from '../../src/renderer/js/core/schema.js';

/** Faux Google Tasks en mémoire (mêmes sémantiques que l'API : suppression = drapeau `deleted`, `updated` qui avance). */
class FakeGoogle {
  constructor() { this.clock = Date.UTC(2026, 0, 1); this.n = 0; this.lists = new Map(); this.items = new Map(); this.ops = []; this.fail = new Set();
    this.addList('@def', 'Mes tâches'); }
  stamp() { this.clock += 1000; return new Date(this.clock).toISOString(); }
  addList(id, title) { this.lists.set(id, { id, title, updated: this.stamp() }); this.items.set(id, new Map()); return id; }
  addTask(listId, t) { const id = `g${++this.n}`; this.items.get(listId).set(id, { id, status: 'needsAction', updated: this.stamp(), ...t }); return id; }
  edit(listId, id, p) { Object.assign(this.items.get(listId).get(id), p, { updated: this.stamp() }); }
  guard(op) { if (this.fail.has(op)) throw new Error(`panne ${op}`); this.ops.push(op); }
  async lists_() { return [...this.lists.values()]; }
  async defaultList() { return this.lists.get('@def'); }
  async tasks(l) { this.guard('tasks'); return [...this.items.get(l).values()].map(x => ({ ...x })); }
  async insert(l, b) { this.guard('insert'); const id = this.addTask(l, { ...b }); return { ...this.items.get(l).get(id) }; }
  async patch(l, id, b) { this.guard('patch'); const o = this.items.get(l).get(id); Object.assign(o, b, { updated: this.stamp() }); if (b.due === null) delete o.due; return { ...o }; }
  async remove(l, id) { this.guard('remove'); this.edit(l, id, { deleted: true }); }
  async insertList(title) { this.guard('insertList'); const id = this.addList(`L${++this.n}`, title); return this.lists.get(id); }
  async patchList(id, title) { this.guard('patchList'); this.lists.get(id).title = title; this.lists.get(id).updated = this.stamp(); return this.lists.get(id); }
}
const apiOf = g => ({
  lists: () => g.lists_(), defaultList: () => g.defaultList(), tasks: l => g.tasks(l), insert: (l, b) => g.insert(l, b),
  patch: (l, i, b) => g.patch(l, i, b), remove: (l, i) => g.remove(l, i), insertList: t => g.insertList(t), patchList: (i, t) => g.patchList(i, t)
});

const T0 = Date.UTC(2026, 0, 2);
const task = (o = {}) => ({ id: `t${Math.random().toString(36).slice(2, 8)}`, title: 'Tâche', desc: '', project: null, status: 'todo', prio: 0, due: null, tags: [], order: 0, created: T0, updated: T0, completedAt: null, gid: null, glist: null, gupdated: null, ghash: null, ...o });
const mkStore = (state) => ({ get: () => state, mutate: fn => fn(state) });
const mkState = (tasks = [], projects = []) => ({ v: 3, settings: {}, notes: [], projects, tasks, gknown: [] });
const sync = (state, g, now = T0 + 10_000_000) => runSync(mkStore(state), apiOf(g), { now });

test('premier passage : tâches locales envoyées (liste par défaut) et projets -> listes', async () => {
  const g = new FakeGoogle();
  const p = { id: 'p1', name: 'Infra', color: 'blue', gid: null, glist: null, gupdated: null, ghash: null };
  const st = mkState([task({ title: 'Sans projet', due: '2026-03-05' }), task({ title: 'Migrer NAS', project: 'p1', desc: 'détails', status: 'done' })], [p]);
  const s = await sync(st, g);
  assert.equal(s.errors.length, 0);
  assert.equal([...g.lists.values()].filter(l => l.title === 'Infra').length, 1);
  const def = [...g.items.get('@def').values()];
  assert.equal(def.length, 1); assert.equal(def[0].due, '2026-03-05T00:00:00.000Z');
  const infra = [...g.items.get(st.projects[0].gid).values()];
  assert.equal(infra[0].title, 'Migrer NAS'); assert.equal(infra[0].status, 'completed'); assert.equal(infra[0].notes, 'détails');
  assert.ok(st.tasks.every(t => t.gid && t.ghash));
});

test('idempotent : un deuxième passage ne fait aucune écriture', async () => {
  const g = new FakeGoogle();
  const st = mkState([task({ title: 'A' }), task({ title: 'B', due: '2026-04-01' })]);
  await sync(st, g);
  g.ops.length = 0;
  const s = await sync(st, g);
  assert.deepEqual(g.ops.filter(o => o !== 'tasks'), []);
  assert.deepEqual([s.pushed, s.pulled, s.created, s.removedLocal, s.removedRemote], [0, 0, 0, 0, 0]);
});

test('import : tâches et listes Google deviennent tâches et projets locaux', async () => {
  const g = new FakeGoogle();
  g.addTask('@def', { title: 'Appeler le client', notes: 'urgent', due: '2026-05-01T00:00:00.000Z' });
  const l = g.addList('LX', 'Clients'); g.addTask(l, { title: 'Devis', status: 'completed' });
  const st = mkState();
  await sync(st, g);
  assert.equal(st.projects.length, 1); assert.equal(st.projects[0].name, 'Clients');
  const a = st.tasks.find(t => t.title === 'Appeler le client'), b = st.tasks.find(t => t.title === 'Devis');
  assert.equal(a.project, null); assert.equal(a.due, '2026-05-01'); assert.equal(a.desc, 'urgent');
  assert.equal(b.project, st.projects[0].id); assert.equal(b.status, 'done');
});

test('modification locale -> Google, modification Google -> local, « en cours » préservé', async () => {
  const g = new FakeGoogle();
  const st = mkState([task({ title: 'A' }), task({ title: 'B', status: 'doing' })]);
  await sync(st, g);
  const [a, b] = st.tasks;
  a.title = 'A modifiée'; a.updated = T0 + 5;
  g.edit('@def', b.gid, { title: 'B distante' });
  const s = await sync(st, g);
  assert.equal(g.items.get('@def').get(a.gid).title, 'A modifiée');
  assert.equal(st.tasks.find(t => t.id === b.id).title, 'B distante');
  assert.equal(st.tasks.find(t => t.id === b.id).status, 'doing'); // statut local conservé
  assert.equal(s.pushed, 1); assert.equal(s.pulled, 1);
  // Cocher chez Google termine la tâche locale ; décocher la rouvre
  g.edit('@def', b.gid, { status: 'completed' });
  await sync(st, g);
  assert.equal(st.tasks.find(t => t.id === b.id).status, 'done');
  g.edit('@def', b.gid, { status: 'needsAction' });
  await sync(st, g);
  assert.equal(st.tasks.find(t => t.id === b.id).status, 'todo');
});

test('conflit : la modification la plus récente gagne', async () => {
  const g = new FakeGoogle();
  const st = mkState([task({ title: 'X' })]);
  await sync(st, g);
  const t = st.tasks[0];
  // local plus récent que Google
  g.edit('@def', t.gid, { title: 'Google ancien' });
  t.title = 'Local récent'; t.updated = g.clock + 60_000;
  await sync(st, g);
  assert.equal(g.items.get('@def').get(t.gid).title, 'Local récent');
  // Google plus récent que local
  t.title = 'Local ancien'; t.updated = T0;
  g.clock = Math.max(g.clock, T0 + 1_000_000);
  g.edit('@def', t.gid, { title: 'Google récent' });
  await sync(st, g, g.clock + 5000);
  assert.equal(st.tasks[0].title, 'Google récent');
});

test('suppressions : ici -> Google, Google -> ici ; modifiée ici + supprimée là-bas -> recréée', async () => {
  const g = new FakeGoogle();
  const st = mkState([task({ title: 'garder' }), task({ title: 'sup-local' }), task({ title: 'sup-distante' }), task({ title: 'modif-et-sup' })]);
  await sync(st, g);
  const by = n => st.tasks.find(t => t.title === n);
  const gidLocal = by('sup-local').gid, gidDist = by('sup-distante').gid, gidMod = by('modif-et-sup').gid;
  st.tasks = st.tasks.filter(t => t.title !== 'sup-local');          // supprimée ici
  g.edit('@def', gidDist, { deleted: true });                        // supprimée chez Google
  g.edit('@def', gidMod, { deleted: true });                         // supprimée chez Google...
  by('modif-et-sup').desc = 'édité ici'; by('modif-et-sup').updated = T0 + 9;       // ...mais éditée ici
  await sync(st, g);
  assert.ok(g.items.get('@def').get(gidLocal).deleted);
  assert.equal(st.tasks.find(t => t.title === 'sup-distante'), undefined);
  const re = st.tasks.find(t => t.title === 'modif-et-sup');
  assert.ok(re && re.gid && re.gid !== gidMod);                      // recréée chez Google
  assert.ok(st.tasks.find(t => t.title === 'garder'));
  // la suppression locale n'est pas « ressuscitée » au passage suivant
  await sync(st, g);
  assert.equal(st.tasks.find(t => t.title === 'sup-local'), undefined);
});

test('changement de projet : la tâche est recréée dans la bonne liste', async () => {
  const g = new FakeGoogle();
  const p = { id: 'p1', name: 'Infra', color: 'blue', gid: null, glist: null, gupdated: null, ghash: null };
  const st = mkState([task({ title: 'Déplacée' })], [p]);
  await sync(st, g);
  const oldGid = st.tasks[0].gid;
  st.tasks[0].project = 'p1'; st.tasks[0].updated = T0 + 7;
  await sync(st, g);
  assert.ok(g.items.get('@def').get(oldGid).deleted);
  assert.equal(st.tasks[0].glist, st.projects[0].gid);
  assert.equal([...g.items.get(st.projects[0].gid).values()].filter(x => !x.deleted).length, 1);
});

test('projets : renommage local -> Google, renommage Google -> local, liste supprimée -> projet délié, projet supprimé -> non réimporté', async () => {
  const g = new FakeGoogle();
  const st = mkState([], [
    { id: 'a', name: 'Alpha', color: 'blue', gid: null, glist: null, gupdated: null, ghash: null },
    { id: 'b', name: 'Bravo', color: 'blue', gid: null, glist: null, gupdated: null, ghash: null },
    { id: 'c', name: 'Charlie', color: 'blue', gid: null, glist: null, gupdated: null, ghash: null }]);
  await sync(st, g);
  const [a, b, c] = st.projects;
  a.name = 'Alpha 2';
  g.lists.get(b.gid).title = 'Bravo 2';
  g.lists.delete(c.gid); g.items.delete(c.gid);
  await sync(st, g);
  assert.equal(g.lists.get(a.gid).title, 'Alpha 2');
  assert.equal(st.projects.find(p => p.id === 'b').name, 'Bravo 2');
  assert.equal(st.projects.find(p => p.id === 'c').gid !== null, true); // recréée au passage (liée à une nouvelle liste)
  // projet supprimé ici : la liste Google reste et n'est pas réimportée
  const gidA = st.projects.find(p => p.id === 'a').gid;
  st.projects = st.projects.filter(p => p.id !== 'a');
  await sync(st, g);
  assert.ok(g.lists.has(gidA));
  assert.equal(st.projects.some(p => p.gid === gidA), false);
});

test('liaison par titre : une liste Google homonyme est réutilisée (pas de doublon)', async () => {
  const g = new FakeGoogle();
  g.addList('LH', 'infra');
  const st = mkState([], [{ id: 'p', name: 'Infra', color: 'blue', gid: null, glist: null, gupdated: null, ghash: null }]);
  await sync(st, g);
  assert.equal(st.projects[0].gid, 'LH');
  assert.equal([...g.lists.values()].filter(l => /infra/i.test(l.title)).length, 1);
});

test('pannes : lecture échouée = aucune suppression ; erreurs collectées sans bloquer le reste', async () => {
  const g = new FakeGoogle();
  const st = mkState([task({ title: 'A' }), task({ title: 'B' })]);
  await sync(st, g);
  g.fail.add('tasks');
  const s = await sync(st, g);
  assert.ok(s.errors.length > 0); assert.equal(st.tasks.length, 2);
  g.fail.delete('tasks'); g.fail.add('insert');
  st.tasks.push(task({ title: 'C' }));
  const s2 = await sync(st, g);
  assert.ok(s2.errors.length > 0); assert.equal(st.tasks.find(t => t.title === 'C').gid, null);
  g.fail.delete('insert');
  await sync(st, g);
  assert.ok(st.tasks.find(t => t.title === 'C').gid); // rattrapé au passage suivant
});

test('édition pendant la synchro : le contenu local n\'est pas écrasé, les liens sont posés', async () => {
  const before = mkState([task({ id: 't1', title: 'v1', updated: 1, gid: 'g', glist: '@def', ghash: 'h' })]);
  const { work } = await mergeGoogleTasks(
    { ...before, gknown: [] },
    { lists: async () => [{ id: '@def', title: 'x' }], defaultList: async () => ({ id: '@def' }), insert: async () => ({}), patch: async () => ({}), remove: async () => {}, insertList: async () => ({}), patchList: async () => ({}),
      tasks: async () => [{ id: 'g', title: 'distante', notes: '', status: 'needsAction', updated: new Date(Date.UTC(2030, 0, 1)).toISOString() }] },
    { now: 99 });
  assert.equal(work.tasks[0].title, 'distante');
  const live = { ...before, tasks: [{ ...before.tasks[0], title: 'tapé pendant la synchro', updated: 50 }], projects: [] };
  applyMerge(live, before, work);
  assert.equal(live.tasks[0].title, 'tapé pendant la synchro');
  assert.ok(live.tasks[0].ghash);
});

test('schéma : champs Google conservés par sanitize, gknown filtré', () => {
  const { state } = sanitize({ v: 3, notes: [], projects: [{ id: 'p', name: 'P', gid: 'abc', ghash: 'P' }], tasks: [{ id: 't', title: 'x', gid: 'g-1', glist: 'L', ghash: 'h', gupdated: '2026-01-01T00:00:00Z' }], gknown: [{ kind: 'task', gid: 'g-1' }, { kind: 'x', gid: 'zz' }, { kind: 'task', gid: '<bad>' }] });
  assert.equal(state.projects[0].gid, 'abc'); assert.equal(state.tasks[0].gid, 'g-1'); assert.equal(state.tasks[0].glist, 'L');
  assert.deepEqual(state.gknown, [{ kind: 'task', gid: 'g-1' }]);
});

test('schéma : contact lié conservé et assaini (nom requis, longueurs bornées)', () => {
  const { state } = sanitize({ v: 3, notes: [{ id: 'n', title: 'x', body: '', contact: { id: 'people/c1', name: 'Alice', email: 'a@b.fr', phone: '1', org: 'ACME', extra: 'x' } }], projects: [],
    tasks: [{ id: 't', title: 'y', contact: { name: '   ' } }, { id: 'u', title: 'z', contact: { email: 'seul@x.fr' } }, { id: 'w', title: 'w', contact: 'nope' }] });
  assert.deepEqual(state.notes[0].contact, { id: 'people/c1', name: 'Alice', email: 'a@b.fr', phone: '1', org: 'ACME' });
  assert.equal(state.tasks[0].contact, null); assert.equal(state.tasks[1].contact.name, 'seul@x.fr'); assert.equal(state.tasks[2].contact, null);
});
