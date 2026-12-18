// 0.2.16 — aperçu, listes numérotées et citations, sous-tâches datées, vue Agenda, tâches épinglées (schéma v13).
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderBody } from '../../src/renderer/js/core/markdown.js';
import { resolveSubDates, datedSubtasks, nextSubtask, effectiveDue } from '../../src/renderer/js/core/subtasks.js';
import { buildAgenda } from '../../src/renderer/js/core/agenda.js';
import { taskVisible, compareTasks } from '../../src/renderer/js/core/filters.js';
import { loadState, SCHEMA_VERSION } from '../../src/renderer/js/core/schema.js';
import { shortcutFor, formatFor } from '../../src/renderer/js/core/keys.js';
import { COMMANDS } from '../../src/renderer/js/core/commands.js';

const ev = (key, o = {}) => ({ key, code: o.code || '', ctrlKey: !!o.ctrl, altKey: !!o.alt, shiftKey: !!o.shift, metaKey: !!o.meta });
const TODAY = new Date('2026-12-18T10:00:00');
const task = (id, extra = {}) => ({ id, title: id, desc: '', status: 'todo', prio: 0, due: null, tags: [], project: null, archived: false, order: 0, created: 1, updated: 1, ...extra });

test('listes numérotées et citations rendues ; texte échappé', () => {
  assert.equal(renderBody('1. un\n2) deux'), '<div class="li ol"><span class="num">1.</span> un</div><div class="li ol"><span class="num">2.</span> deux</div>');
  assert.equal(renderBody('  3. sous'), '<div class="li ol sub"><span class="num">3.</span> sous</div>');
  assert.equal(renderBody('> **cité**'), '<div class="quote"><b>cité</b></div>');
  assert.equal(renderBody('> <b>'), '<div class="quote">&lt;b&gt;</div>');
  assert.equal(renderBody('2026. une année'), '<div class="li ol"><span class="num">2026.</span> une année</div>');
  assert.equal(renderBody('1.5 litre'), '<div>1.5 litre</div>'); // pas d'espace après le point : texte ordinaire
});

test('sous-tâches : dates relatives figées, dates absolues lues, rendu court', () => {
  assert.equal(resolveSubDates('- [ ] a @dem\n- [ ] b @auj\n- [x] c @+3\nlibre @dem', TODAY), '- [ ] a @2026-12-19\n- [ ] b @2026-12-18\n- [x] c @2026-12-21\nlibre @dem');
  assert.equal(resolveSubDates('- [ ] mail@dem.fr', TODAY), '- [ ] mail@dem.fr'); // adresse e-mail : intacte
  const subs = datedSubtasks('- [ ] appeler @2026-12-20 le matin\n- [x] fait @2026-12-17\n- [ ] sans date\n- [ ] faux @2026-13-40');
  assert.deepEqual(subs, [{ line: 0, text: 'appeler le matin', done: false, due: '2026-12-20' }, { line: 1, text: 'fait', done: true, due: '2026-12-17' }]);
  assert.equal(nextSubtask('- [ ] b @2026-12-22\n- [ ] a @2026-12-20\n- [x] c @2026-12-01').due, '2026-12-20');
  assert.equal(nextSubtask('rien'), null);
  assert.ok(renderBody('- [ ] payer @2026-12-24').includes('<span class="sdue" title="Échéance : 24/12/2026">📅 24 déc.</span>'));
});

test('échéance effective : « Aujourd’hui » et « 7 jours » voient les sous-tâches datées', () => {
  const t = task('t', { desc: '- [ ] relancer @2026-12-18' });
  assert.equal(effectiveDue(t), '2026-12-18');
  assert.equal(effectiveDue(task('u', { due: '2026-12-10', desc: '- [ ] x @2026-12-18' })), '2026-12-10');
  const ui = { project: 'all', q: '', tag: null, view: 'list', smart: 'today' };
  assert.ok(taskVisible(t, ui, TODAY));
  assert.ok(!taskVisible(task('v', { desc: '- [ ] plus tard @2026-12-30' }), ui, TODAY));
  assert.ok(taskVisible(task('w', { desc: '- [ ] bientôt @2026-12-23' }), { ...ui, smart: 'week' }, TODAY));
  assert.ok(!taskVisible(task('x', { desc: '- [x] cochée @2026-12-18' }), ui, TODAY));
});

test('agenda : retard puis jours, tâches, sous-tâches et rappels ; filtres appliqués', () => {
  const at = (d, h) => new Date(`${d}T${h}:00`).getTime();
  const state = {
    tasks: [
      task('late', { due: '2026-12-15' }),
      task('today', { due: '2026-12-18', desc: '- [ ] sous @2026-12-19\n- [x] faite @2026-12-19' }),
      task('far', { due: '2027-01-15' }),
      task('done', { due: '2026-12-18', status: 'done' }),
      task('arch', { due: '2026-12-18', archived: true }),
      task('rem', { remindAt: at('2026-12-20', '14:30'), remindFired: false }),
      task('fired', { remindAt: at('2026-12-20', '15:00'), remindFired: true })
    ],
    notes: [{ id: 'n', title: 'Note', body: '', archived: false, remindAt: at('2026-12-19', '09:00'), remindFired: false },
      { id: 'na', title: 'Archivée', body: '', archived: true, remindAt: at('2026-12-19', '09:00'), remindFired: false }]
  };
  const g = buildAgenda(state, { today: TODAY });
  assert.deepEqual(g.map(x => [x.key, x.label]), [['late', 'En retard'], ['2026-12-18', 'Aujourd’hui'], ['2026-12-19', 'Demain'], ['2026-12-20', g[3].label]]);
  assert.match(g[3].label, /20 déc/);
  assert.deepEqual(g[0].items.map(i => i.task.id), ['late']);
  assert.deepEqual(g[2].items.map(i => `${i.type}:${(i.task || i.item).id}`), ['sub:today', 'rem:n']); // sous-tâche avant rappel
  assert.equal(g[2].items[0].sub.text, 'sous');
  assert.deepEqual(g[3].items.map(i => `${i.type}:${i.item.id}`), ['rem:rem']);
  const only = buildAgenda(state, { today: TODAY, taskOk: t => t.id === 'late', noteOk: () => false });
  assert.deepEqual(only.map(x => x.key), ['late']);
  assert.deepEqual(buildAgenda({ tasks: [], notes: [] }, { today: TODAY }), []);
});

test('tâches épinglées : en tête dans les deux tris ; schéma v13 et migration', () => {
  const a = task('a', { order: 0 }), b = task('b', { order: 1, pinned: true }), c = task('c', { order: 2, prio: 3 });
  assert.deepEqual([a, b, c].sort(compareTasks('manual')).map(t => t.id), ['b', 'a', 'c']);
  assert.deepEqual([a, b, c].sort(compareTasks('smart')).map(t => t.id), ['b', 'c', 'a']);
  assert.equal(SCHEMA_VERSION, 13);
  const r = loadState(JSON.stringify({ v: 12, settings: {}, notes: [], projects: [], tasks: [{ id: 't', title: 'x', status: 'todo' }, { id: 'p', title: 'y', status: 'todo', pinned: true }, { id: 'z', title: 'z', pinned: 'oui' }] }));
  assert.equal(r.state.v, 13);
  assert.deepEqual(r.state.tasks.map(t => t.pinned), [false, true, false]);
});

test('raccourcis : P épingle la carte, Ctrl+E aperçu ; commande Agenda dans la palette', () => {
  assert.equal(shortcutFor(ev('p')), 'pin');
  assert.equal(shortcutFor(ev('e', { ctrl: true })), 'preview');
  assert.equal(formatFor(ev('e', { ctrl: true })), null); // pas une mise en forme
  assert.ok(COMMANDS.some(c => c.id === 'agenda'));
});
