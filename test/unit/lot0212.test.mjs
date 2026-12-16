// 0.2.12 — changer le mot de passe d'une note verrouillée : règles, rechiffrement (ancien mot de passe refusé ensuite).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { newPasswordError, passwordChangeError, PW_MIN } from '../../src/renderer/js/core/vaultpw.js';

const require = createRequire(import.meta.url);
const vault = require('../../src/main/vault.js');

test('règles : longueur, confirmation, mot de passe actuel requis et différent du nouveau', () => {
  assert.equal(PW_MIN, 8);
  assert.equal(newPasswordError('court', 'court'), '8 caractères minimum.');
  assert.equal(newPasswordError('x'.repeat(257), 'x'.repeat(257)), '256 caractères maximum.');
  assert.equal(newPasswordError('motdepasse', 'motdepass3'), 'Les deux mots de passe ne correspondent pas.');
  assert.equal(newPasswordError('motdepasse', 'motdepasse'), '');
  assert.equal(newPasswordError(undefined, undefined), '8 caractères minimum.');
  assert.equal(passwordChangeError('', 'nouveau-mdp', 'nouveau-mdp'), 'Saisissez le mot de passe actuel.');
  assert.equal(passwordChangeError('ancien-mdp', 'ancien-mdp', 'ancien-mdp'), 'Le nouveau mot de passe est identique à l’actuel.');
  assert.equal(passwordChangeError('ﬁchier-01', 'fichier-01', 'fichier-01'), 'Le nouveau mot de passe est identique à l’actuel.'); // même forme NFKC que la dérivation de clé
  assert.equal(passwordChangeError('ancien-mdp', 'court', 'court'), '8 caractères minimum.');
  assert.equal(passwordChangeError('ancien-mdp', 'nouveau-mdp', 'nouveau-mdp'), '');
});

test('rechiffrement : le nouveau mot de passe ouvre, l’ancien est refusé, le texte est intact (sel neuf)', async () => {
  const text = 'Code du coffre : 1234\nligne 2 é';
  const old = await vault.encrypt('ancien-mdp', text);
  const plain = await vault.decrypt('ancien-mdp', old);
  const neu = await vault.encrypt('nouveau-mdp', plain);
  assert.notEqual(neu, old);
  assert.notEqual(Buffer.from(neu.slice(4), 'base64').subarray(0, 16).toString('hex'), Buffer.from(old.slice(4), 'base64').subarray(0, 16).toString('hex'));
  assert.equal(await vault.decrypt('nouveau-mdp', neu), text);
  await assert.rejects(vault.decrypt('ancien-mdp', neu), /Mot de passe incorrect/);
});
