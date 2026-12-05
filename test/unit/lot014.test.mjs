import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadState, createSeed } from '../../src/renderer/js/core/schema.js';
import { serialize, parseNote } from '../../src/renderer/js/core/dsync.js';
import { matchQuery } from '../../src/renderer/js/core/filters.js';
import { toMarkdown } from '../../src/renderer/js/core/export.js';
const { encrypt, decrypt } = createRequire(import.meta.url)('../../src/main/vault.js');

test('note verrouillée : blob complet conservé (> 100 000 caractères), drapeau cohérent', async () => {
  const blob = await encrypt('motdepasse', 'x'.repeat(100000));
  assert.ok(blob.length > 100000);
  const raw = createSeed(); raw.notes[0].body = blob; raw.notes[0].locked = true;
  const r = loadState(JSON.stringify(raw)).state.notes[0];
  assert.equal(r.locked, true); assert.equal(r.body, blob);
  assert.equal(await decrypt('motdepasse', r.body), 'x'.repeat(100000));
  const fake = createSeed(); fake.notes[0].locked = true; fake.notes[0].body = 'texte en clair';
  assert.equal(loadState(JSON.stringify(fake)).state.notes[0].locked, false); // pas de faux verrou
  const plain = createSeed(); plain.notes[0].body = 'nd1:AAAA';
  assert.equal(loadState(JSON.stringify(plain)).state.notes[0].locked, false);
});

test('note verrouillée : Drive (en-tête), recherche et export ne fuient rien', async () => {
  const blob = await encrypt('motdepasse', 'code secret 1234');
  const n = { id: 'n1', title: 'Coffre', body: blob, locked: true, color: 'blue', pinned: false, archived: false, tags: [], contact: null };
  const text = serialize(n);
  assert.match(text, /locked: true/);
  const p = parseNote('Coffre.md', text);
  assert.equal(p.locked, true); assert.equal(p.body, blob);
  assert.equal(parseNote('x.md', serialize({ ...n, locked: false, body: 'clair' })).locked, false);
  assert.equal(serialize({ ...n, locked: false, body: 'a' }).includes('locked'), false); // en-têtes inchangés pour les notes normales
  assert.equal(matchQuery({ title: 'Coffre', body: blob, locked: true, tags: [] }, 'nd1'), false);
  const md = toMarkdown({ tasks: [], projects: [], notes: [n] });
  assert.ok(!md.includes(blob)); assert.match(md, /chiffré/);
});
