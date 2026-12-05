'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { encrypt, decrypt, PREFIX } = require('../../src/main/vault');

test('chiffrement : aller-retour, sel/IV différents à chaque fois, Unicode', async () => {
  const text = 'Mot de passe du NAS : ¡secret! 🔐\n- [ ] changer';
  const a = await encrypt('correct horse', text), b = await encrypt('correct horse', text);
  assert.ok(a.startsWith(PREFIX)); assert.notEqual(a, b);
  assert.ok(!a.includes('secret'));
  assert.equal(await decrypt('correct horse', a), text);
  assert.equal(await decrypt('correct horse', await encrypt('correct horse', '')), '');
});

test('chiffrement : mauvais mot de passe, données altérées et entrées invalides refusés', async () => {
  const blob = await encrypt('pw1', 'contenu');
  await assert.rejects(() => decrypt('pw2', blob), /incorrect/);
  const raw = Buffer.from(blob.slice(PREFIX.length), 'base64'); raw[raw.length - 1] ^= 1;
  await assert.rejects(() => decrypt('pw1', PREFIX + raw.toString('base64')), /incorrect/); // GCM détecte l'altération
  await assert.rejects(() => decrypt('pw1', 'texte clair'), /invalide/);
  await assert.rejects(() => decrypt('pw1', PREFIX + 'AAAA'), /invalide/);
  await assert.rejects(() => encrypt('', 'x'), /invalide/);
  await assert.rejects(() => encrypt('x'.repeat(300), 'x'), /invalide/);
  await assert.rejects(() => encrypt('pw', 5), /invalide/);
  await assert.rejects(() => encrypt('pw', 'x'.repeat(200001)), /invalide/);
});

test('chiffrement : normalisation Unicode du mot de passe (é composé / décomposé)', async () => {
  const blob = await encrypt('café', 'ok');
  assert.equal(await decrypt('café', blob), 'ok');
});
