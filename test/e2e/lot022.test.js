'use strict';
// 0.2.2 — annuler / rétablir à plusieurs niveaux (Electron réel).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { closeApp, expectCount, launch, readData, tmpDir, waitFor, sheetAction } = require('./helpers');

test('Ctrl+Z / Ctrl+Maj+Z : plusieurs niveaux (corbeille puis tâche terminée), persistés ; Ctrl+Z dans un champ = texte', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.fill('#quick', 'n: Alpha'); await page.press('#quick', 'Enter');
    await expectCount(page, '.note', 1, 'Alpha');
    // 1) Alpha à la corbeille
    await page.locator('.note', { hasText: 'Alpha' }).click();
    await sheetAction(page, 'del');
    await expectCount(page, '.note', 0, 'Alpha');
    // 2) la tâche d'exemple terminée
    const task = page.locator('.task').first();
    await task.locator('.chk').click();
    await waitFor(() => { try { return readData(dir).tasks[0].status === 'done'; } catch { return false; } });

    await page.locator('#list').focus().catch(() => {});
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press('Control+z');
    await page.locator('#toast', { hasText: 'Annulé : Terminer' }).waitFor();
    await waitFor(() => { try { return readData(dir).tasks[0].status === 'todo'; } catch { return false; } });
    await page.keyboard.press('Control+z');
    await page.locator('#toast', { hasText: 'Annulé : Supprimer la note' }).waitFor();
    await expectCount(page, '.note', 1, 'Alpha');
    await waitFor(() => { try { const d = readData(dir); return d.notes.some(n => n.title === 'Alpha') && d.trash.length === 0; } catch { return false; } });

    await page.keyboard.press('Control+Shift+z');
    await page.locator('#toast', { hasText: 'Rétabli : Supprimer la note' }).waitFor();
    await expectCount(page, '.note', 0, 'Alpha');
    // Bouton « Annuler » du toast de rétablissement
    await page.click('#toast [data-sa=undo]');
    await expectCount(page, '.note', 1, 'Alpha');

    // Dans le champ de saisie, Ctrl+Z reste l'annulation du texte : aucune action de liste n'est annulée.
    await page.evaluate(() => { document.getElementById('toast').hidden = true; });
    await page.fill('#quick', 'brouillon');
    await page.focus('#quick');
    await page.keyboard.press('Control+z');
    await new Promise(r => setTimeout(r, 300));
    assert.equal(await page.locator('#toast').isHidden(), true, 'aucun toast « Annulé » / « Rien à annuler »');
    await expectCount(page, '.note', 1, 'Alpha');
  } finally { await closeApp(app); }
});
