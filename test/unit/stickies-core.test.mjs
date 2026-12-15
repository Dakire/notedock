import test from 'node:test';
import assert from 'node:assert/strict';
import { loadState, createSeed, sanitizeSettings, MAX_STICKIES } from '../../src/renderer/js/core/schema.js';
import { canDetach, upsertSticky, removeSticky, stickyPayload, samePayload } from '../../src/renderer/js/core/stickies.js';

test('post-it : réglage absent -> liste vide ; entrées invalides, doublons et excédent écartés', () => {
  assert.deepEqual(sanitizeSettings({}).stickies, []);
  const raw = [
    { id: 'a', x: 10.4, y: 20, w: 50, h: 5000, top: 'oui' },
    { id: 'a', x: 0, y: 0, w: 300, h: 300 },
    { id: '', x: 0, y: 0, w: 300, h: 300 },
    { id: 'b', x: 'x', y: 0, w: 300, h: 300 },
    null, 'texte',
    ...Array.from({ length: 40 }, (_, i) => ({ id: `n${i}`, x: 0, y: 0, w: 300, h: 300, top: false }))
  ];
  const s = sanitizeSettings({ stickies: raw }).stickies;
  assert.equal(s.length, MAX_STICKIES);
  assert.deepEqual(s[0], { id: 'a', x: 10, y: 20, w: 150, h: 1200, top: true });
  assert.equal(s.filter(r => r.id === 'a').length, 1);
  assert.ok(!s.some(r => r.id === 'b' || r.id === ''));
  assert.equal(sanitizeSettings({ stickies: { __proto__: 1 } }).stickies.length, 0);
});

test('post-it : aller-retour par loadState et graine modifiable', () => {
  const seed = createSeed();
  assert.ok(upsertSticky(seed.settings, 'x', { bounds: { x: 1, y: 2, width: 300, height: 200 } })); // pas d'objet figé partagé
  const r = loadState(JSON.stringify(seed));
  assert.deepEqual(r.state.settings.stickies, [{ id: 'x', x: 1, y: 2, w: 300, h: 200, top: true }]);
  assert.deepEqual(createSeed().settings.stickies, []);
});

test('post-it : ajout, mise à jour, retrait, limite', () => {
  const settings = { stickies: [] };
  upsertSticky(settings, 'a', { bounds: { x: 5, y: 6, width: 280, height: 260 }, top: false });
  upsertSticky(settings, 'a', { bounds: { x: 50, y: 60, width: 300.6, height: 200 } });
  upsertSticky(settings, 'a', { bounds: { x: NaN, y: 0, width: 1, height: 1 } }); // ignoré
  assert.deepEqual(settings.stickies, [{ id: 'a', x: 50, y: 60, w: 301, h: 200, top: false }]);
  upsertSticky(settings, 'a', { top: true });
  assert.equal(settings.stickies[0].top, true);
  assert.ok(removeSticky(settings, 'a'));
  assert.ok(!removeSticky(settings, 'a'));
  for (let i = 0; i < MAX_STICKIES; i++) assert.ok(upsertSticky(settings, `n${i}`));
  assert.ok(!upsertSticky(settings, 'trop'));
});

test('post-it : une note verrouillée ne se détache pas ; contenu envoyé limité au nécessaire', () => {
  assert.ok(!canDetach(null));
  assert.ok(!canDetach({ locked: true }));
  assert.ok(canDetach({ locked: false }));
  const n = { id: 'a', title: 'T', body: 'B', color: 'pink', tags: ['secret'], contact: { name: 'X' }, files: [{ id: 'f' }] };
  const look = { theme: 'light', accent: 'blue', fontSize: 'md' };
  const p = stickyPayload(n, look);
  assert.deepEqual(p, { title: 'T', body: 'B', color: 'pink', theme: 'light', accent: 'blue', fontSize: 'md' });
  assert.ok(samePayload(p, stickyPayload(n, look)));
  assert.ok(!samePayload(p, stickyPayload({ ...n, body: 'C' }, look)));
  assert.ok(!samePayload(undefined, p));
});
