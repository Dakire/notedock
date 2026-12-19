// 0.2.18 : données jamais écrasées quand la lecture échoue ; identifiants importés sans caractère HTML.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../../src/renderer/js/store.js';
import { loadState, SCHEMA_VERSION } from '../../src/renderer/js/core/schema.js';

test('lot0218 store : data.json illisible (verrouillé) -> lecture seule, rien n’est écrit, même après une modification', async () => {
  const saves = [];
  store.init({ load: async () => ({ text: null, source: null, recovered: false, error: 'Fichier de données inaccessible (EBUSY)' }), save: async t => { saves.push(t); return { ok: true }; } });
  const info = await store.load();
  assert.equal(info.unreadable, true);
  assert.match(info.error, /EBUSY/);
  assert.equal(info.first, false, 'jamais traité comme une première exécution');
  assert.equal(store.isReadOnly(), true);
  assert.equal(store.mutate(st => { st.notes = []; }), false);
  await store.flush();
  await new Promise(r => setTimeout(r, 350)); // au-delà de l'anti-rebond d'écriture
  assert.equal(saves.length, 0, 'les données d’exemple n’écrasent pas le vrai fichier');
});

test('lot0218 schéma : identifiants importés avec guillemet ou balise remplacés ; ceux de NoteDock gardés', () => {
  const data = {
    v: SCHEMA_VERSION, settings: {},
    projects: [{ id: 'p"><img src=x>', name: 'Hostile' }, { id: 'a1b2c3d4e5f60718', name: 'Normal' }],
    notes: [{ id: '" autofocus x="', title: 'n1', body: '' }, { id: 'lzq4k2m1abc', title: 'n2', body: '' }],
    tasks: [{ id: "t'1", title: 't', project: 'a1b2c3d4e5f60718' }, { id: 'ok-id_2', title: 'u', project: 'p"><img src=x>' }],
    trash: [{ kind: 'note', item: { id: '<b>', title: 'x', body: '' }, at: 1 }]
  };
  const { state, fixes } = loadState(JSON.stringify(data));
  const ids = [...state.projects, ...state.notes, ...state.tasks, ...state.trash.map(e => e.item)].map(x => x.id);
  for (const id of ids) assert.doesNotMatch(id, /["'<>&\s`\\]/, id);
  assert.equal(state.projects[1].id, 'a1b2c3d4e5f60718');
  assert.equal(state.notes[1].id, 'lzq4k2m1abc');
  assert.equal(state.tasks[1].id, 'ok-id_2');
  assert.equal(state.tasks[0].project, 'a1b2c3d4e5f60718', 'référence vers un identifiant sain conservée');
  assert.equal(state.tasks[1].project, null, 'référence vers un identifiant remplacé : boîte de réception');
  assert.ok(fixes > 0, 'corrections comptées (bandeau « données réparées »)');
});
