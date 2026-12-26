// Lot 0.3.0 : réglages « colonnes de notes » et « animations » (sans changement de version des données).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeSettings, DEFAULT_SETTINGS } from '../../src/renderer/js/core/schema.js';
import { CAT_KEYS, CHOICES, resetPatch } from '../../src/renderer/js/core/settingsmeta.js';

test('lot030 réglages : anciennes données complétées (2 colonnes, animations), valeurs invalides ramenées au défaut', () => {
  const old = sanitizeSettings({ theme: 'dark' });
  assert.equal(old.theme, 'dark');
  assert.equal(old.noteColumns, 2);
  assert.equal(old.motion, true);
  assert.equal(sanitizeSettings({ noteColumns: 1, motion: false }).noteColumns, 1);
  assert.equal(sanitizeSettings({ noteColumns: 1, motion: false }).motion, false);
  for (const bad of [0, 3, '2', null, {}]) assert.equal(sanitizeSettings({ noteColumns: bad }).noteColumns, 2);
  assert.equal(sanitizeSettings({ motion: 'non' }).motion, true);
});

test('lot030 réglages : rangés dans une catégorie et rétablis avec elle', () => {
  assert.ok(CAT_KEYS.items.includes('noteColumns') && CAT_KEYS.appearance.includes('motion'));
  assert.deepEqual(CHOICES.noteColumns.map(([v]) => v), [2, 1]);
  assert.deepEqual(resetPatch({ ...DEFAULT_SETTINGS, noteColumns: 1 }, 'items'), { noteColumns: 2 });
  assert.deepEqual(resetPatch({ ...DEFAULT_SETTINGS, motion: false }, 'appearance'), { motion: true });
});
