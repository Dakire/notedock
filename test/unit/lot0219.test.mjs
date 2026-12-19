// 0.2.19 : adresses e-mail cliquables (mailto:), …
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderBody } from '../../src/renderer/js/core/markdown.js';

const link = a => `<a href="mailto:${a}" data-url="mailto:${a}">${a}</a>`;

test('lot0219 markdown : adresse e-mail -> lien mailto:, ponctuation et mise en forme laissées dehors', () => {
  assert.equal(renderBody('Écrire à moi@example.com.'), `<div>Écrire à ${link('moi@example.com')}.</div>`);
  assert.equal(renderBody('**marie.d@ex.org**'), `<div><b>${link('marie.d@ex.org')}</b></div>`);
  assert.equal(renderBody('<x@y.fr>'), `<div>&lt;${link('x@y.fr')}&gt;</div>`);
  // pas d'adresse : rien ne change
  assert.equal(renderBody('pas@mail'), '<div>pas@mail</div>');
  assert.equal(renderBody('`a@b.fr`'), '<div><code>a@b.fr</code></div>');
  // dans une adresse web : un seul lien, celui de l'adresse web
  const h = renderBody('https://a.fr/?x=b@c.fr');
  assert.equal((h.match(/<a /g) || []).length, 1);
  assert.ok(!h.includes('mailto:'));
  // date de sous-tâche intacte à côté
  assert.match(renderBody('- [ ] écrire à nom@dem.fr @2026-12-24'), /mailto:nom@dem\.fr.*📅 24 déc\./);
});
