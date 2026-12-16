// 0.2.9 — recherche avancée : analyse de la requête, filtres (tag, état, échéance), surlignage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSearch, matchSearch, choosesState, hitRanges, fold } from '../../src/renderer/js/core/search.js';
import { visibleNotes, visibleTasks, matchQuery } from '../../src/renderer/js/core/filters.js';

const TODAY = new Date(2026, 11, 16); // 16 décembre 2026

test('analyse : mots sans accents, phrase, exclusions, tags, is:, due:, opérateur inconnu = texte', () => {
  const p = parseSearch('Été "mot de passe" -brouillon tag:Réseau #vpn -#vieux -tag:x is:archivée is:ÉPINGLÉE due:<7j http://a.b');
  assert.deepEqual(p.words, ['ete', 'mot de passe', 'http://a.b']);
  assert.deepEqual(p.not, ['brouillon']);
  assert.deepEqual(p.tags, ['reseau', 'vpn']);
  assert.deepEqual(p.notTags, ['vieux', 'x']);
  assert.deepEqual(p.is, ['archived', 'pinned']);
  assert.deepEqual(p.due, { kind: 'le', days: 7 });
  assert.equal(p.empty, false);
  assert.deepEqual(p.hl, ['mot de passe', 'http://a.b', 'ete']); // plus longs d'abord
  assert.equal(parseSearch('').empty, true);
  assert.equal(parseSearch('   ').empty, true);
  assert.equal(parseSearch('is:inconnu').words[0], 'is:inconnu'); // reste du texte
  assert.deepEqual(parseSearch('-is:fait').notIs, ['done']);
  assert.equal(parseSearch('due:bientot').words[0], 'due:bientot');
  assert.deepEqual(parseSearch('-').words, ['-']);
  assert.deepEqual(parseSearch('-"a b"').not, ['a b']);
  assert.deepEqual(parseSearch('"non fermé').words, ['non ferme']);
  for (const [q, d] of [['due:auj', { kind: 'le', days: 0 }], ["due:aujourd'hui", { kind: 'le', days: 0 }], ['due:demain', { kind: 'eq', days: 1 }],
    ['due:retard', { kind: 'late' }], ['due:aucune', { kind: 'none' }], ['due:>3j', { kind: 'gt', days: 3 }], ['due:>=3', { kind: 'gt', days: 2 }],
    ['due:<=2jours', { kind: 'le', days: 2 }], ['due:semaine', { kind: 'le', days: 7 }], ['due:2026-12-25', { kind: 'eq', date: '2026-12-25' }]]) {
    assert.deepEqual(parseSearch(q).due, d, q);
  }
  assert.equal(parseSearch('due:2026-02-31').due, null); // date impossible : texte
  assert.equal(choosesState(parseSearch('is:fait')), true);
  assert.equal(choosesState(parseSearch('is:epinglee')), false);
  assert.equal(parseSearch('abc'), parseSearch('abc')); // analyse mémorisée
});

test('filtre : texte, tags, exclusions, épinglées, note verrouillée (titre et tags seulement)', () => {
  const n = (o) => ({ title: '', body: '', tags: [], pinned: false, archived: false, locked: false, ...o });
  const m = (o, q) => matchSearch(n(o), parseSearch(q), TODAY);
  assert.equal(m({ title: 'Été à Paris' }, 'ete paris'), true);
  assert.equal(m({ title: 'Été', body: 'brouillon' }, 'ete -brouillon'), false);
  assert.equal(m({ body: 'le mot de passe wifi' }, '"mot de passe"'), true);
  assert.equal(m({ body: 'le mot, de passe' }, '"mot de passe"'), false);
  assert.equal(m({ tags: ['Réseau', 'vpn'] }, 'tag:reseau #VPN'), true);
  assert.equal(m({ tags: ['reseau'] }, 'tag:reseau #vpn'), false);
  assert.equal(m({ tags: ['reseau', 'vieux'] }, '#reseau -#vieux'), false);
  assert.equal(m({ tags: ['reseaux'] }, 'tag:reseau'), false); // tag exact
  assert.equal(m({ pinned: true }, 'is:epinglee'), true);
  assert.equal(m({}, 'is:pinned'), false);
  assert.equal(m({ title: 'Coffre', body: 'nd1:secret', locked: true }, 'secret'), false);
  assert.equal(m({ title: 'Coffre', body: 'nd1:secret', locked: true, tags: ['banque'] }, 'coffre banque'), true);
  assert.equal(m({ contact: { name: 'Dupont', email: 'd@x.fr', org: 'ACME' } }, 'acme'), true);
  assert.equal(m({}, 'due:auj'), false); // une note n'a pas d'échéance
  assert.equal(matchQuery({ title: 'Réseau', tags: [] }, 'RESEAU'), true); // compatibilité
  // texte replié mémorisé : une modification sur place (même objet) est vue tout de suite
  const o = n({ title: 'avant' });
  assert.equal(matchSearch(o, parseSearch('avant'), TODAY), true);
  o.title = 'après'; o.tags.push('neuf');
  assert.equal(matchSearch(o, parseSearch('avant'), TODAY), false);
  assert.equal(matchSearch(o, parseSearch('apres neuf'), TODAY), true);
  o.locked = true; o.body = 'nd1:apres-secret';
  assert.equal(matchSearch(o, parseSearch('secret'), TODAY), false);
});

test('filtre des tâches : états et échéances relatifs à aujourd’hui', () => {
  const t = (o) => ({ title: 't', desc: '', tags: [], status: 'todo', archived: false, due: null, ...o });
  const m = (o, q) => matchSearch(t(o), parseSearch(q), TODAY);
  assert.equal(m({ status: 'done' }, 'is:terminee'), true);
  assert.equal(m({}, 'is:done'), false);
  assert.equal(m({}, 'is:ouverte'), true);
  assert.equal(m({ archived: true }, 'is:open'), false);
  assert.equal(m({ status: 'done' }, 'is:open'), false);
  assert.equal(m({ archived: true }, 'is:archivee'), true);
  assert.equal(m({ due: '2026-12-15' }, 'due:retard'), true);
  assert.equal(m({ due: '2026-12-16' }, 'due:retard'), false);
  assert.equal(m({ due: '2026-12-16' }, 'due:auj'), true);
  assert.equal(m({ due: '2026-12-10' }, 'due:auj'), true); // retards compris, comme le filtre « Aujourd’hui »
  assert.equal(m({ due: '2026-12-17' }, 'due:auj'), false);
  assert.equal(m({ due: '2026-12-17' }, 'due:demain'), true);
  assert.equal(m({ due: '2026-12-23' }, 'due:<7j'), true);
  assert.equal(m({ due: '2026-12-24' }, 'due:<7j'), false);
  assert.equal(m({ due: '2026-12-24' }, 'due:>7j'), true);
  assert.equal(m({ due: '2026-12-23' }, 'due:>=7'), true);
  assert.equal(m({ due: '2026-12-22' }, 'due:>=7'), false);
  assert.equal(m({ due: '2026-12-25' }, 'due:2026-12-25'), true);
  assert.equal(m({}, 'due:aucune'), true);
  assert.equal(m({ due: '2026-12-25' }, 'due:aucune'), false);
  assert.equal(m({}, 'due:<7j'), false);
});

test('vues : « is: » remplace le filtre de la vue (archive, période), les autres filtres restent', () => {
  const state = {
    notes: [
      { id: 'a', title: 'Active', body: '', tags: [], archived: false, pinned: false, order: 0, updated: 1 },
      { id: 'b', title: 'Archivée', body: '', tags: [], archived: true, pinned: false, order: 1, updated: 1 }
    ],
    tasks: [
      { id: '1', title: 'Ouverte', desc: '', tags: [], status: 'todo', archived: false, project: null, due: '2026-12-15', order: 0, created: 1 },
      { id: '2', title: 'Finie', desc: '', tags: ['x'], status: 'done', archived: false, project: null, due: null, order: 1, created: 1 },
      { id: '3', title: 'Rangée', desc: '', tags: [], status: 'done', archived: true, project: 'p', due: null, order: 2, created: 1 }
    ]
  };
  const ui = { archive: false, tag: null, project: 'all', smart: 'open', view: 'list' };
  const notes = q => visibleNotes(state, { ...ui, q }).map(x => x.id).join();
  const tasks = (q, o = {}) => visibleTasks(state, { ...ui, q, ...o }, TODAY).map(x => x.id).join();
  assert.equal(notes(''), 'a');
  assert.equal(notes('is:archivee'), 'b');
  assert.equal(notes('is:ouverte'), 'a');
  assert.equal(notes('is:fait'), '');
  assert.equal(tasks(''), '1');
  assert.equal(tasks('is:fait'), '2,3');
  assert.equal(tasks('is:fait -is:archivee'), '2');
  assert.equal(notes('-is:archivee'), 'a'); // une négation seule ne change pas la vue
  assert.equal(tasks('is:archivee'), '3');
  assert.equal(tasks('is:archivee', { project: 'none' }), ''); // le projet choisi reste appliqué
  assert.equal(tasks('is:fait #x'), '2');
  assert.equal(tasks('due:retard'), '1');
  assert.equal(tasks('due:aucune'), ''); // période « Actives » : les terminées restent cachées
  assert.equal(tasks('due:aucune', { smart: 'done' }), '2');
});

test('surlignage : plages sur le texte d’origine, accents et casse ignorés, fusion des chevauchements', () => {
  assert.deepEqual(hitRanges('Été au café', ['ete', 'cafe']), [[0, 3], [7, 11]]);
  assert.deepEqual(hitRanges('aaaa', ['aa']), [[0, 4]]);
  assert.deepEqual(hitRanges('motdepasse', ['mot', 'depasse']), [[0, 10]]);
  assert.deepEqual(hitRanges('abc', []), []);
  assert.deepEqual(hitRanges('', ['a']), []);
  assert.deepEqual(hitRanges('x Œuvre', ['œuvre']), [[2, 7]]);
  const s = 'Ceci est déjà ÉCRIT';
  const [[a, b]] = hitRanges(s, [fold('ecrit')]);
  assert.equal(s.slice(a, b), 'ÉCRIT');
});
