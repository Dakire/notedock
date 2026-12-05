import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderBody, progress, toggleLine } from '../../src/renderer/js/core/markdown.js';
import { parseQuick, parseTags, parseCapture } from '../../src/renderer/js/core/quick.js';
import { isYmd, dueInfo, ymd } from '../../src/renderer/js/core/dates.js';
import { sanitize, migrate, loadState, createSeed, SCHEMA_VERSION, WIDTH } from '../../src/renderer/js/core/schema.js';
import { topOrder, moveInSequence, assignOrder, neighbor } from '../../src/renderer/js/core/order.js';
import { visibleTasks, visibleNotes, sortTasks } from '../../src/renderer/js/core/filters.js';
import { toMarkdown } from '../../src/renderer/js/core/export.js';

const D = new Date(2026, 11, 4); // 4 déc. 2026

test('markdown: échappe le HTML (pas d\'injection)', () => {
  const h = renderBody('<img src=x onerror=alert(1)> **gras** `c<d>`');
  assert.ok(!h.includes('<img'));
  assert.match(h, /&lt;img/);
  assert.match(h, /<b>gras<\/b>/);
});
test('markdown: liens http(s) seulement, ponctuation finale exclue', () => {
  assert.match(renderBody('voir https://a.io/x?y=1&z=2.'), /data-url="https:\/\/a\.io\/x\?y=1&amp;z=2">.*<\/a>\./);
  assert.ok(!renderBody('javascript:alert(1)').includes('<a '));
});
test('markdown: cases à cocher, progression et bascule', () => {
  const t = '- [ ] a\n- [x] b\ntexte\n  - [X] c';
  assert.deepEqual(progress(t), { d: 2, t: 3 });
  assert.equal(toggleLine(t, 0).split('\n')[0], '- [x] a');
  assert.equal(toggleLine(t, 1).split('\n')[1], '- [ ] b');
  assert.equal(toggleLine(t, 2), t); // ligne non-case : inchangée
});
test('markdown: bloc de code non fermé et contenu non interprété', () => {
  const h = renderBody('```\n- [ ] pas une case\n**pas gras**');
  assert.match(h, /<pre>- \[ \] pas une case\n\*\*pas gras\*\*<\/pre>/);
});

test('quick: tags, priorité, dates', () => {
  assert.deepEqual(parseQuick('Migrer le NAS #Stockage !2 @dem', D),
    { title: 'Migrer le NAS', prio: 2, due: '2026-12-05', tags: ['stockage'] });
  assert.equal(parseQuick('x @+10', D).due, '2026-12-14');
  assert.equal(parseQuick('x @auj', D).due, '2026-12-04');
  assert.equal(parseQuick('x @2026-02-31', D).due, null);          // date impossible
  assert.equal(parseQuick('x @2026-02-31', D).title, 'x @2026-02-31'); // laissée dans le titre
  assert.equal(parseQuick('mail!3 test', D).prio, 0);              // "!3" collé à un mot : ignoré
});
test('quick: parseTags', () => assert.deepEqual(parseTags('Infra, #urgent  infra'), ['infra', 'urgent']));

test('dates: isYmd / dueInfo', () => {
  assert.ok(isYmd('2028-02-29')); assert.ok(!isYmd('2027-02-29')); assert.ok(!isYmd('2026-13-01')); assert.ok(!isYmd(null));
  assert.equal(dueInfo('2026-12-03', D).cls, 'late');
  assert.equal(dueInfo('2026-12-04', D).cls, 'today');
  assert.equal(dueInfo('2026-12-05', D).label, 'Demain');
  assert.equal(dueInfo(null, D), null);
});

test('schema: sanitize répare sans planter', () => {
  const { state, fixes } = sanitize({
    settings: { theme: 'pink', width: 5, dock: 'top', autoHide: 'yes' },
    projects: [{ id: 'p1', name: '  ', color: 'nope' }],
    notes: [{ id: 'n', title: 42, body: 'x'.repeat(200000), tags: ['A', 'a', 3, ''] }, { id: 'n', color: 'blue' }, null, 'junk'],
    tasks: [{ id: 't', title: 'ok', project: 'ghost', status: 'weird', prio: 99, due: '2026-02-31', completedAt: 5 }]
  });
  assert.equal(state.settings.theme, 'system'); assert.equal(state.settings.width, WIDTH.min);
  assert.equal(state.settings.dock, 'left'); assert.equal(state.settings.autoHide, false);
  assert.equal(state.projects[0].name, 'Projet'); assert.equal(state.projects[0].color, 'blue');
  assert.equal(state.notes.length, 2);
  assert.notEqual(state.notes[0].id, state.notes[1].id);           // ids dédoublonnés
  assert.equal(state.notes[0].title, ''); assert.equal(state.notes[0].body.length, 100000);
  assert.deepEqual(state.notes[0].tags, ['a']);
  const t = state.tasks[0];
  assert.deepEqual([t.project, t.status, t.prio, t.due, t.completedAt], [null, 'todo', 3, null, null]);
  assert.ok(fixes > 0);
});
test('schema: données plus récentes refusées, JSON invalide lève', () => {
  assert.equal(loadState(JSON.stringify({ v: SCHEMA_VERSION + 1 })).newer, true);
  assert.throws(() => loadState('{oops'));
  assert.throws(() => migrate([]));
  assert.equal(loadState('{}').newer, false); // v absent => v1, états vides valides
});
test('schema: roundtrip stable (seed -> JSON -> loadState)', () => {
  const seed = createSeed(D);
  const { state, fixes } = loadState(JSON.stringify(seed));
  assert.equal(fixes, 0); assert.deepEqual(state, seed);
});

test('filtres: tâches par projet / smart / recherche, tri', () => {
  const S = { notes: [], projects: [], tasks: [
    { id: '1', title: 'A', desc: '', project: 'p', status: 'todo', prio: 1, due: '2026-12-04', tags: [], created: 1, order: 2 },
    { id: '2', title: 'B réseau', desc: '', project: null, status: 'doing', prio: 3, due: null, tags: ['vpn'], created: 2, order: 1 },
    { id: '3', title: 'C', desc: '', project: 'p', status: 'done', prio: 0, due: '2026-12-01', tags: [], created: 3, order: 0 }] };
  const ui = { project: 'all', smart: 'open', view: 'list', q: '', tag: null };
  const ids = u => visibleTasks(S, { ...ui, ...u }, D).map(t => t.id).sort().join();
  assert.equal(ids({}), '1,2'); assert.equal(ids({ smart: 'done' }), '3'); assert.equal(ids({ smart: 'today' }), '1');
  assert.equal(ids({ project: 'p', smart: 'all' }), '1,3'); assert.equal(ids({ project: 'none' }), '2');
  assert.equal(ids({ q: 'réseau' }), '2'); assert.equal(ids({ tag: 'vpn' }), '2');
  assert.equal(ids({ view: 'board' }), '1,2,3');
  assert.deepEqual(sortTasks([...S.tasks], 'smart').map(t => t.id), ['2', '1', '3']); // priorité puis échéance
  assert.deepEqual(sortTasks([...S.tasks]).map(t => t.id), ['3', '2', '1']);          // ordre manuel (champ order)
});
test('filtres: notes épinglées d\'abord, archive séparée', () => {
  const S = { notes: [
    { id: 'a', pinned: false, archived: false, updated: 9, order: 0, title: '', body: '', tags: [] },
    { id: 'b', pinned: true, archived: false, updated: 1, order: 5, title: '', body: '', tags: [] },
    { id: 'c', pinned: false, archived: true, updated: 5, order: 1, title: '', body: '', tags: [] }] };
  assert.deepEqual(visibleNotes(S, { archive: false, q: '', tag: null }).map(n => n.id), ['b', 'a']);
  assert.deepEqual(visibleNotes(S, { archive: true, q: '', tag: null }).map(n => n.id), ['c']);
});
test('export markdown', () => {
  const s = createSeed(D); const md = toMarkdown(s, D);
  assert.match(md, /### Infra/); assert.match(md, /- \[ \] Renouveler le certificat SSL — 2026-12-04 — P3 #ssl/); assert.match(md, /### Bienvenue/);
  assert.equal(ymd(D), '2026-12-04');
});

test('ordre manuel : déplacer avant/après, fin, voisin', () => {
  const seq = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moveInSequence(seq, 'd', 'a', false), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moveInSequence(seq, 'a', 'c', true), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveInSequence(seq, 'b', null), ['a', 'c', 'd', 'b']);
  assert.deepEqual(moveInSequence(seq, 'b', 'zzz'), ['a', 'c', 'd', 'b']);
  assert.deepEqual(moveInSequence(seq, 'b', 'b', true), ['a', 'c', 'd', 'b']); // soi-même : fin, jamais de doublon
  assert.equal(moveInSequence(seq, 'c', 'a').length, 4);
  assert.deepEqual(neighbor(seq, 'a', -1), null); assert.deepEqual(neighbor(seq, 'd', 1), null);
  assert.deepEqual(neighbor(seq, 'b', -1), { targetId: 'a', after: false });
  assert.deepEqual(neighbor(seq, 'b', 1), { targetId: 'c', after: true });
  const items = [{ id: 'a', order: 9 }, { id: 'b', order: 9 }, { id: 'x', order: 7 }];
  assignOrder(items, ['b', 'a']); assert.deepEqual(items.map(i => i.order), [1, 0, 7]);
  assert.equal(topOrder([{ order: 3 }, { order: -2 }]), -3); assert.equal(topOrder([]), 0);
});
test('migration v1 -> v2 : ordre visuel figé, rien de perdu', () => {
  const v1 = { v: 1, notes: [{ id: 'n1', updated: 1, pinned: false }, { id: 'n2', updated: 9, pinned: false }, { id: 'n3', updated: 0, pinned: true }],
    tasks: [{ id: 't2', created: 20 }, { id: 't1', created: 10 }], projects: [], settings: {} };
  const { state, fixes } = loadState(JSON.stringify(v1));
  assert.equal(state.v, SCHEMA_VERSION); assert.equal(fixes, 0);
  assert.deepEqual([...state.notes].sort((a, b) => a.order - b.order).map(n => n.id), ['n3', 'n2', 'n1']);
  assert.deepEqual([...state.tasks].sort((a, b) => a.order - b.order).map(t => t.id), ['t1', 't2']);
  assert.equal(state.settings.taskSort, 'manual');
});
test('capture universelle : préfixes t: n: l: et défaut', () => {
  const D2 = new Date(2026, 11, 4);
  assert.deepEqual(parseCapture('t: Migrer le NAS #stockage !2 @dem', 'note', D2), { kind: 'task', title: 'Migrer le NAS', prio: 2, due: '2026-12-05', tags: ['stockage'] });
  assert.equal(parseCapture('Acheter du café', 'task', D2).kind, 'task');
  assert.equal(parseCapture('Idée', 'note', D2).kind, 'note');
  assert.equal(parseCapture('n: truc', 'task', D2).kind, 'note');
  const l = parseCapture('l: Courses: lait; pain; oeufs #maison', 'task', D2);
  assert.deepEqual([l.kind, l.title, l.items, l.tags], ['list', 'Courses', ['lait', 'pain', 'oeufs'], ['maison']]);
  const l2 = parseCapture('l: juste un titre', 'note', D2);
  assert.deepEqual([l2.kind, l2.title, l2.items], ['list', 'juste un titre', []]);
  assert.equal(parseCapture('thé: vert', 'note', D2).kind, 'note'); // "thé:" n'est pas un préfixe
});

import { dueSummary, shouldRemind, reminderText } from '../../src/renderer/js/core/reminders.js';
test('rappels : tâches du jour / en retard, un seul rappel par jour dès 9 h', () => {
  const d = new Date(2026, 5, 10, 10, 0);
  const t = (title, due, status = 'todo') => ({ title, due, status });
  const s = dueSummary([t('A', '2026-06-10'), t('B', '2026-06-01'), t('C', '2026-06-11'), t('D', '2026-06-10', 'done'), t('E', null), t('', '2026-06-09')], d);
  assert.deepEqual([s.today, s.late], [1, 2]);
  assert.equal(s.titles[0], 'B');
  assert.equal(shouldRemind({ reminders: true, remindedDay: '' }, s, d), true);
  assert.equal(shouldRemind({ reminders: true, remindedDay: '2026-06-10' }, s, d), false);
  assert.equal(shouldRemind({ reminders: false, remindedDay: '' }, s, d), false);
  assert.equal(shouldRemind({ reminders: true, remindedDay: '' }, s, new Date(2026, 5, 10, 8, 30)), false);
  assert.equal(shouldRemind({ reminders: true, remindedDay: '' }, { titles: [] }, d), false);
  const r = reminderText({ today: 1, late: 4, titles: ['a', 'b', 'c', 'd', 'e'] });
  assert.match(r.title, /5 tâches/); assert.match(r.body, /1 pour aujourd’hui · 4 en retard/); assert.match(r.body, /2 autres/);
});

test('util : errMsg retire le préfixe IPC d\'Electron', async () => {
  const { errMsg } = await import('../../src/renderer/js/core/util.js');
  assert.equal(errMsg(new Error("Error invoking remote method 'attach:add': Error: Fichier vide")), 'Fichier vide');
  assert.equal(errMsg(new Error('simple')), 'simple');
  assert.equal(errMsg('texte'), 'texte');
});
