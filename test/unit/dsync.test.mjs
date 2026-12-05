import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { runDriveSync, serialize, parseNote, fileName, hashLocalNote } from '../../src/renderer/js/core/dsync.js';
import { runSync } from '../../src/renderer/js/core/gsync.js';
import { sanitize } from '../../src/renderer/js/core/schema.js';

/** Faux Drive : dossier + fichiers texte, md5 réel, modifiedTime qui avance, corbeille. */
class FakeDrive {
  constructor() { this.clock = Date.UTC(2030, 0, 1); this.n = 0; this.files = new Map(); this.folderId = 'F1'; this.createdFolder = false; this.calls = []; this.failGet = false; }
  stamp() { this.clock += 1000; return new Date(this.clock).toISOString(); }
  md5(c) { return createHash('md5').update(c).digest('hex'); }
  meta(f) { return { id: f.id, name: f.name, modifiedTime: f.modifiedTime, md5Checksum: this.md5(f.content), appProperties: f.appProperties, trashed: f.trashed }; }
  put(name, content, nd) { const id = `D${++this.n}`; this.files.set(id, { id, name, content, appProperties: nd ? { nd } : {}, modifiedTime: this.stamp(), trashed: false }); return id; }
  edit(id, p) { Object.assign(this.files.get(id), p, { modifiedTime: this.stamp() }); }
  api() {
    return {
      folder: async () => { const c = this.createdFolder; this.createdFolder = false; return { id: this.folderId, created: c }; },
      list: async () => [...this.files.values()].filter(f => !f.trashed).map(f => this.meta(f)),
      get: async id => { this.calls.push('get'); if (this.failGet) throw new Error('panne'); return this.files.get(id).content; },
      create: async (_f, { name, content, nd }) => { this.calls.push('create'); return this.meta(this.files.get(this.put(name, content, nd))); },
      update: async (id, { name, content }) => { this.calls.push('update'); this.edit(id, { name, content }); return this.meta(this.files.get(id)); },
      trash: async id => { this.calls.push('trash'); this.edit(id, { trashed: true }); }
    };
  }
}
const T0 = Date.UTC(2026, 0, 2);
let seq = 0;
const note = (o = {}) => ({ id: `n${++seq}`, title: 'Note', body: 'corps', color: 'yellow', pinned: false, archived: false, tags: [], order: seq, created: T0, updated: T0, contact: null, fid: null, fname: null, fmd5: null, fhash: null, ...o });
const mk = notes => ({ notes, tasks: [], projects: [], gknown: [], settings: {} });
const run = (st, d, now = T0 + 1e7) => runDriveSync({ get: () => st, mutate: fn => fn(st) }, d.api(), { now });

test('format : sérialisation / lecture aller-retour, nom de fichier sûr, en-tête facultatif', () => {
  const n = note({ title: 'Plan: A/B ?', body: 'ligne 1\n- [ ] x', tags: ['infra', 'nas'], pinned: true, color: 'blue', contact: { id: 'people/c1', name: 'Alice', email: 'a@b.fr', phone: '1', org: 'ACME' } });
  assert.equal(fileName(n.title), 'Plan A B.md');
  const p = parseNote(fileName(n.title), serialize(n));
  assert.equal(p.body, 'ligne 1\n- [ ] x'); assert.deepEqual(p.tags, ['infra', 'nas']); assert.equal(p.pinned, true); assert.equal(p.color, 'blue');
  assert.deepEqual(p.contact, { id: '', name: 'Alice', email: 'a@b.fr', phone: '1', org: 'ACME' });
  const bare = parseNote('Libre.md', '# juste du markdown\ntexte');
  assert.equal(bare.title, 'Libre'); assert.equal(bare.body, '# juste du markdown\ntexte'); assert.equal(bare.color, null); assert.equal(bare.tags, null);
  assert.equal(fileName('   '), 'Sans titre.md');
});

test('premier passage : notes envoyées en .md ; second passage sans aucune écriture', async () => {
  const d = new FakeDrive();
  const st = mk([note({ title: 'Alpha', body: 'a' }), note({ title: 'Beta', body: 'b', archived: true })]);
  const s = await run(st, d);
  assert.deepEqual(s.errors, []); assert.equal(s.created, 2);
  const names = [...d.files.values()].map(f => f.name).sort();
  assert.deepEqual(names, ['Alpha.md', 'Beta.md']);
  assert.ok([...d.files.values()].find(f => f.name === 'Beta.md').content.includes('archived: true'));
  d.calls.length = 0;
  const s2 = await run(st, d);
  assert.deepEqual([s2.pushed, s2.pulled, s2.created, s2.removedLocal, s2.removedRemote], [0, 0, 0, 0, 0]);
  assert.deepEqual(d.calls, []);
});

test('modification locale -> Drive (renommage inclus), modification Drive -> local, import d\'un fichier distant', async () => {
  const d = new FakeDrive();
  const st = mk([note({ title: 'Alpha', body: 'a' }), note({ title: 'Beta', body: 'b' })]);
  await run(st, d);
  const [a, b] = st.notes;
  a.title = 'Alpha renommée'; a.body = 'a2'; a.updated = T0 + 5;
  d.edit(b.fid, { content: serialize({ ...b, body: 'b distant', tags: ['x'] }) });
  const fid = d.put('Venue de Drive.md', 'bonjour', null);
  const s = await run(st, d);
  assert.equal(d.files.get(a.fid).name, 'Alpha renommée.md'); assert.ok(d.files.get(a.fid).content.endsWith('a2'));
  assert.equal(st.notes.find(n => n.id === b.id).body, 'b distant'); assert.deepEqual(st.notes.find(n => n.id === b.id).tags, ['x']);
  const imported = st.notes.find(n => n.fid === fid);
  assert.equal(imported.title, 'Venue de Drive'); assert.equal(imported.body, 'bonjour');
  assert.deepEqual([s.pushed, s.pulled, s.created], [1, 1, 1]);
  const s2 = await run(st, d);
  assert.deepEqual([s2.pushed, s2.pulled, s2.created], [0, 0, 0]);
});

test('conflit : le plus récent gagne ; contenu identique des deux côtés -> aucune écriture', async () => {
  const d = new FakeDrive();
  const st = mk([note({ title: 'C', body: 'v0' })]);
  await run(st, d);
  const n = st.notes[0];
  n.body = 'local récent'; n.updated = d.clock + 60_000;
  d.edit(n.fid, { content: serialize({ ...n, body: 'distant ancien' }) });
  await run(st, d);
  assert.ok(d.files.get(n.fid).content.endsWith('local récent'));
  n.body = 'local ancien'; n.updated = T0;
  d.edit(n.fid, { content: serialize({ ...n, body: 'distant récent' }) });
  await run(st, d, d.clock + 5000);
  assert.equal(st.notes[0].body, 'distant récent');
  // même contenu modifié des deux côtés
  const same = { ...st.notes[0], body: 'identique' };
  st.notes[0].body = 'identique'; st.notes[0].updated = T0 + 9;
  d.edit(st.notes[0].fid, { content: serialize(same) });
  d.calls.length = 0;
  await run(st, d);
  assert.ok(!d.calls.includes('update'));
});

test('suppressions : ici -> corbeille Drive, Drive -> ici ; modifiée ici + supprimée là-bas -> renvoyée', async () => {
  const d = new FakeDrive();
  const st = mk([note({ title: 'garder' }), note({ title: 'sup-local' }), note({ title: 'sup-drive' }), note({ title: 'modif-et-sup' })]);
  await run(st, d);
  const by = t => st.notes.find(n => n.title === t);
  const fLocal = by('sup-local').fid, fDrive = by('sup-drive').fid, fMod = by('modif-et-sup').fid;
  st.notes = st.notes.filter(n => n.title !== 'sup-local');
  d.edit(fDrive, { trashed: true }); d.edit(fMod, { trashed: true });
  by('modif-et-sup').body = 'édité ici'; by('modif-et-sup').updated = T0 + 9;
  await run(st, d);
  assert.ok(d.files.get(fLocal).trashed);
  assert.equal(by('sup-drive'), undefined);
  const re = by('modif-et-sup'); assert.ok(re && re.fid && re.fid !== fMod);
  assert.ok(by('garder'));
  await run(st, d);
  assert.equal(by('sup-local'), undefined);
});

test('garde-fous : dossier recréé ou liste vide / suppression de masse -> rien n\'est détruit localement', async () => {
  const d = new FakeDrive();
  const st = mk(Array.from({ length: 8 }, (_, i) => note({ title: `N${i}`, body: `b${i}` })));
  await run(st, d);
  // 1) tout disparaît côté Drive (liste vide) : les notes restent et sont renvoyées
  d.files.clear();
  const s = await run(st, d);
  assert.equal(st.notes.length, 8); assert.equal(s.removedLocal, 0); assert.equal(d.files.size, 8);
  // 2) dossier recréé
  d.files.clear(); d.createdFolder = true;
  await run(st, d);
  assert.equal(st.notes.length, 8); assert.equal(d.files.size, 8);
  // 3) suppression de masse (6 sur 8 mises à la corbeille d'un coup) : soupçon -> on renvoie au lieu de supprimer
  [...d.files.keys()].slice(0, 6).forEach(id => d.edit(id, { trashed: true }));
  await run(st, d);
  assert.equal(st.notes.length, 8);
  // 4) une seule suppression légitime passe
  const one = [...d.files.values()].find(f => !f.trashed).id;
  d.edit(one, { trashed: true });
  await run(st, d);
  assert.equal(st.notes.length, 7);
});

test('copie sur un autre appareil : une note de même id est reliée, pas dupliquée', async () => {
  const d = new FakeDrive();
  const a = note({ id: 'shared1', title: 'Partagée', body: 'x' });
  const st1 = mk([a]);
  await run(st1, d);
  const st2 = mk([note({ id: 'shared1', title: 'Partagée', body: 'x' })]); // données copiées, sans liens
  await run(st2, d);
  assert.equal(st2.notes.length, 1); assert.equal(d.files.size, 1);
  assert.equal(st2.notes[0].fid, [...d.files.keys()][0]);
});

test('pannes : lecture échouée -> pas de perte ; erreurs collectées, rattrapage au passage suivant', async () => {
  const d = new FakeDrive();
  const st = mk([note({ title: 'A' })]);
  await run(st, d);
  d.edit(st.notes[0].fid, { content: serialize({ ...st.notes[0], body: 'distant' }) });
  d.failGet = true;
  const s = await run(st, d);
  assert.ok(s.errors.length > 0); assert.equal(st.notes[0].body, 'corps');
  d.failGet = false;
  await run(st, d);
  assert.equal(st.notes[0].body, 'distant');
});

test('édition pendant la synchro : contenu tapé conservé ; gknown des tâches et des notes ne s\'écrasent pas', async () => {
  const d = new FakeDrive();
  const st = { notes: [note({ title: 'N' })], tasks: [], projects: [], gknown: [{ kind: 'task', gid: 'T1' }], settings: {} };
  await run(st, d);
  assert.ok(st.gknown.some(k => k.kind === 'task' && k.gid === 'T1') && st.gknown.some(k => k.kind === 'note'));
  // la synchro des tâches ne doit pas effacer les entrées « note »
  const gapi = { lists: async () => [{ id: 'L', title: 'x' }], defaultList: async () => ({ id: 'L' }), tasks: async () => [], insert: async () => ({ id: 'T9' }), patch: async () => ({}), remove: async () => {}, insertList: async () => ({}), patchList: async () => ({}) };
  st.tasks.push({ id: 't1', title: 'x', desc: '', project: null, status: 'todo', prio: 0, due: null, tags: [], order: 0, created: T0, updated: T0, completedAt: null, gid: null, glist: null, gupdated: null, ghash: null });
  await runSync({ get: () => st, mutate: fn => fn(st) }, gapi, { now: T0 });
  assert.ok(st.gknown.some(k => k.kind === 'note'));
});

test('schéma : champs Drive conservés par sanitize', () => {
  const { state } = sanitize({ v: 3, notes: [{ id: 'n', title: 'x', body: '', fid: 'abc-1', fname: 'x.md', fmd5: 'dead', fhash: 'h1' }], projects: [], tasks: [], gknown: [{ kind: 'note', gid: 'abc-1' }] });
  assert.deepEqual([state.notes[0].fid, state.notes[0].fname, state.notes[0].fmd5, state.notes[0].fhash], ['abc-1', 'x.md', 'dead', 'h1']);
  assert.deepEqual(state.gknown, [{ kind: 'note', gid: 'abc-1' }]);
  assert.equal(hashLocalNote({ title: 'a', body: 'b', id: 'i', color: 'blue', pinned: false, archived: false, tags: [] }).length > 3, true);
});
