'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createAttachments } = require('../../src/main/attachments');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);
const mk = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-att-'));
  const opened = [];
  const a = createAttachments({ dir, nativeImage: { createFromPath: () => ({ isEmpty: () => true }) }, shell: { openPath: async p => { opened.push(p); return ''; }, showItemInFolder() {} }, logger: { warn() {} } });
  return { dir, a, opened };
};

test('pièces jointes : ajout dédoublonné par empreinte, nom assaini', () => {
  const { dir, a } = mk();
  const r1 = a.add('../../etc/photo.PNG', PNG), r2 = a.add('autre nom.png', PNG);
  assert.equal(r1.id, r2.id); assert.equal(r1.name, 'photo.PNG'); assert.equal(r1.ext, 'png');
  assert.match(r1.id, /^[0-9a-f]{64}$/);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'attachments')), [`${r1.id}.png`]);
});

test('pièces jointes : types interdits, faux contenu, taille et fichiers vides refusés', () => {
  const { a } = mk();
  assert.throws(() => a.add('virus.exe', Buffer.from('MZ')), /non pris en charge/);
  assert.throws(() => a.add('script.html', Buffer.from('<script>')), /non pris en charge/);
  assert.throws(() => a.add('sans-extension', Buffer.from('x')), /non pris en charge/);
  assert.throws(() => a.add('fausse.png', Buffer.from('ceci n est pas une image')), /ne correspond pas/);
  assert.throws(() => a.add('vide.txt', Buffer.alloc(0)), /vide/);
  assert.throws(() => a.add('gros.pdf', Buffer.alloc(10 * 1024 * 1024 + 1)), /volumineux/);
  assert.equal(a.add('note.txt', Buffer.from('bonjour')).ext, 'txt');
  assert.equal(a.add('photo.jpeg', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(8)])).ext, 'jpg');
});

test('pièces jointes : identifiants invalides, ouverture, ménage des orphelins', async () => {
  const { dir, a, opened } = mk();
  const keep = a.add('garde.txt', Buffer.from('a')), drop = a.add('jette.txt', Buffer.from('b'));
  for (const bad of ['../x', 'abc', `${keep.id}/../..`, 5, null]) assert.throws(() => a.thumb(bad), /invalide/);
  assert.throws(() => a.thumb('0'.repeat(64)), /introuvable/);
  await a.open(keep.id); assert.equal(opened.length, 1); assert.ok(opened[0].startsWith(path.join(dir, 'attachments')));
  const later = Date.now() + 8 * 24 * 3600 * 1000;
  assert.equal(a.gc([keep.id], undefined, Date.now()), 0); // période de grâce : rien n'est supprimé
  assert.equal(a.gc([keep.id], undefined, later), 1);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'attachments')), [`${keep.id}.txt`]);
  assert.equal(drop.id === keep.id, false);
  assert.equal(a.gc('pas une liste', undefined, later), 0); // liste invalide : rien n'est supprimé
});
