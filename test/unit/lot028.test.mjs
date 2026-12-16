// 0.2.8 — palette de commandes (Ctrl+K) : table, classement, recherche de notes et tâches.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COMMANDS, rankCommands, findItems } from '../../src/renderer/js/core/commands.js';
import { CATS } from '../../src/renderer/js/core/settingsmeta.js';
import { shortcutFor } from '../../src/renderer/js/core/keys.js';

const ev = (key, o = {}) => ({ key, code: o.code || '', ctrlKey: !!o.ctrl, altKey: !!o.alt, shiftKey: !!o.shift, metaKey: !!o.meta });

test('commandes : identifiants uniques, libellés non vides, une entrée par catégorie des paramètres ; Ctrl+K ouvre la palette', () => {
  const ids = COMMANDS.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const c of COMMANDS) assert.ok(c.label.trim(), c.id);
  for (const [id] of CATS) assert.ok(ids.includes(`settings:${id}`), id);
  assert.equal(shortcutFor(ev('k', { ctrl: true, code: 'KeyK' })), 'palette');
  assert.equal(shortcutFor(ev('K', { ctrl: true, shift: true, code: 'KeyK' })), null);
  assert.equal(COMMANDS.find(c => c.id === 'settings').keys, 'Ctrl+,');
});

test('classement des commandes : sans accents ni casse, tous les mots requis, préfixe du libellé d’abord, synonymes', () => {
  assert.equal(rankCommands('').length, COMMANDS.length);
  assert.equal(rankCommands('  ').length, COMMANDS.length);
  assert.equal(rankCommands('theme')[0].id, 'theme-light'); // « Thème » sans accent
  assert.deepEqual(rankCommands('THEME SOMBRE').map(c => c.id), ['theme-dark']);
  assert.equal(rankCommands('param')[0].id, 'settings'); // préfixe exact avant « Paramètres : … »
  assert.ok(rankCommands('param').length > CATS.length);
  assert.ok(rankCommands('corbeille').some(c => c.id === 'trash'));
  assert.ok(rankCommands('restaurer').some(c => c.id === 'trash')); // synonyme
  assert.equal(rankCommands('kanban')[0].id, 'board');
  assert.deepEqual(rankCommands('zzz introuvable'), []);
  // un mot du libellé qui commence par la requête passe devant une correspondance au milieu
  const r = rankCommands('arch').map(c => c.id);
  assert.ok(r.indexOf('notes-archive') >= 0 && r.indexOf('notes-archive') < 3, r.join());
});

test('recherche d’éléments : titre d’abord, puis texte ; archivés et terminés en dernier ; note verrouillée : titre seul, rien du corps', () => {
  const state = {
    notes: [
      { id: 'n1', title: 'Courses du samedi', body: 'pain', archived: true },
      { id: 'n2', title: 'Réunion', body: 'apporter les courses', archived: false },
      { id: 'n3', title: 'Courses Noël', body: '', archived: false },
      { id: 'n4', title: '', body: 'nd1:BLOBCOURSES', locked: true, archived: false },
      { id: 'n5', title: 'Coffre', body: 'nd1:courses', locked: true, archived: false },
      { id: 'n6', title: '', body: 'Première ligne\nsuite', archived: false }
    ],
    tasks: [
      { id: 't1', title: 'Faire les courses', desc: '', status: 'done', archived: false },
      { id: 't2', title: 'Appeler', desc: 'pour les COURSES', status: 'todo' },
      { id: 't3', title: '', desc: '', status: 'todo' }
    ]
  };
  const r = findItems(state, 'courses');
  assert.deepEqual(r.map(x => x.id), ['n3', 'n1', 't1', 'n2', 't2']);
  assert.deepEqual(r[1], { kind: 'note', id: 'n1', title: 'Courses du samedi', archived: true, done: false });
  assert.equal(r[2].done, true);
  assert.ok(!r.some(x => x.id === 'n4' || x.id === 'n5'), 'le corps chiffré n’est jamais cherché');
  assert.deepEqual(findItems(state, 'note verrouillee').map(x => x.title), ['Note verrouillée']); // titre de repli, pas le blob
  assert.deepEqual(findItems(state, 'premiere').map(x => x.title), ['Première ligne']);
  assert.deepEqual(findItems(state, 'sans titre').map(x => x.id), ['t3']);
  assert.deepEqual(findItems(state, ''), []);
  assert.equal(findItems(state, 'e', 3).length, 3);
  // seul le début d'un texte très long est parcouru
  const long = { notes: [{ id: 'l', title: 'x', body: `${'a '.repeat(3000)}fin` }], tasks: [] };
  assert.deepEqual(findItems(long, 'fin'), []);
});
