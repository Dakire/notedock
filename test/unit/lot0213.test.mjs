// 0.2.13 — liens [[Titre]] entre notes et rétroliens : extraction, résolution, rendu sûr.
import test from 'node:test';
import assert from 'node:assert/strict';
import { linkTitles, findByTitle, outLinks, backlinks, linkNoteTitle } from '../../src/renderer/js/core/links.js';
import { renderBody } from '../../src/renderer/js/core/markdown.js';

const note = (id, title, body = '', o = {}) => ({ id, title, body, archived: false, locked: false, updated: 1, ...o });

test('extraction : ordre, doublons (sans accents ni casse), titres vides et crochets ignorés', () => {
  assert.deepEqual(linkTitles('Voir [[Projet Été]] et [[projet ete]], puis [[ Budget ]]'), ['Projet Été', 'Budget']);
  assert.deepEqual(linkTitles('[[]] [[  ]] [[a[b]] [[sur\ndeux]] [x]'), []);
  assert.deepEqual(linkTitles('[[[Gras]]]'), ['Gras']);
  assert.deepEqual(linkTitles(''), []);
  assert.deepEqual(linkTitles(null), []);
  assert.equal(linkTitles(`[[${'x'.repeat(201)}]]`).length, 0);
  assert.equal(linkNoteTitle(' a[b]\nc '), 'a b  c');
  assert.equal(linkNoteTitle('x'.repeat(300)).length, 200);
});

test('résolution : titre sans accents ni casse ni espaces doublés ; note active avant archivée, puis la plus récente', () => {
  const notes = [
    note('a', 'Budget  2026', '', { archived: true, updated: 9 }),
    note('b', 'budget 2026', '', { updated: 2 }),
    note('c', 'BUDGET 2026', '', { updated: 5 }),
    note('d', 'Réunion')
  ];
  assert.equal(findByTitle(notes, 'Budget 2026').id, 'c');
  assert.equal(findByTitle(notes, 'reunion').id, 'd');
  assert.equal(findByTitle(notes, 'absente'), null);
  assert.equal(findByTitle(notes, '  '), null);
  assert.equal(findByTitle([note('z', 'Seule', '', { archived: true })], 'seule').id, 'z');
});

test('liens sortants et rétroliens ; note verrouillée : visée possible, jamais lue', () => {
  const notes = [
    note('p', 'Projet', 'Voir [[Budget]] et [[Inexistante]]', { updated: 3 }),
    note('b', 'Budget', 'Retour au [[projet]]', { updated: 1 }),
    note('r', 'Revue', 'cf. [[Budget]]', { updated: 7 }),
    note('s', 'Coffre', 'nd1:[[Budget]]', { locked: true }),
    note('x', 'Budget', 'auto [[budget]]', { updated: 0, archived: true })
  ];
  assert.deepEqual(outLinks(notes, notes[0]), [{ title: 'Budget', id: 'b' }, { title: 'Inexistante', id: null }]);
  assert.deepEqual(backlinks(notes, notes[1]).map(n => n.id), ['r', 'p', 'x']); // pas la note verrouillée, plus récentes d'abord
  assert.deepEqual(backlinks(notes, notes[0]).map(n => n.id), ['b']);
  assert.deepEqual(outLinks(notes, notes[3]), []);
  assert.deepEqual(backlinks(notes, note('v', '')), []);
  assert.deepEqual(backlinks(notes, notes[3]).map(n => n.id), []); // « Coffre » : personne ne la vise
});

test('rendu : bouton de lien échappé ; aucune autre règle à l’intérieur ; texte autour inchangé', () => {
  const html = renderBody('Voir [[<img src=x onerror=alert(1)>]] et **gras** https://a.b');
  assert.ok(!html.includes('<img'));
  assert.match(html, /<button type="button" class="wlink" data-act="open-link" data-title="&lt;img src=x onerror=alert\(1\)&gt;"/);
  assert.match(html, /<b>gras<\/b> <a href="https:\/\/a\.b" data-url="https:\/\/a\.b">/);
  const url = renderBody('[[http://x.y truc]]');
  assert.ok(!url.includes('<a'), url); // l'adresse dans un titre de lien n'est pas transformée
  assert.match(url, /data-title="http:\/\/x\.y truc"/);
  assert.equal(renderBody('[[ ]]'), '<div>[[ ]]</div>');
  assert.match(renderBody('- [ ] lire [[Livre]]'), /<span>lire <button[^>]*>Livre<\/button><\/span>/);
  assert.equal(renderBody('sans lien'), '<div>sans lien</div>');
  const q = renderBody('[["guillemets" & \'apostrophe\']]');
  assert.match(q, /data-title="&quot;guillemets&quot; &amp; &#39;apostrophe&#39;"|data-title="&quot;guillemets&quot; &amp; &#x27;apostrophe&#x27;"/);
});
