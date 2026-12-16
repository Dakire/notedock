'use strict';
// 0.2.12 — changer le mot de passe d'une note verrouillée (Electron réel).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vault = require('../../src/main/vault');
const { closeApp, launch, readData, tmpDir } = require('./helpers');

async function unlock(page, pw) {
  await page.click('#list .note[data-id="v1"]');
  await page.locator('#vPw').fill(pw);
  await page.click('[data-sa="unlock-go"]');
}

test('mot de passe : erreurs (actuel faux, confirmation, identique), puis changement ; l’ancien ne déverrouille plus', async () => {
  const dir = tmpDir();
  const body = await vault.encrypt('ancien-mdp', 'Code : 1234');
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 11, settings: {}, tasks: [], projects: [], notes: [
    { id: 'v1', title: 'Coffre', body, locked: true, color: 'blue', pinned: false, archived: false, tags: [], order: 0, created: 1, updated: 1 }
  ] }));
  const { app, page } = await launch(dir);
  try {
    await unlock(page, 'ancien-mdp');
    await page.locator('#sheet .s-body').waitFor();
    await page.locator('#sheet .s-body').fill('Code : 5678'); // modification en attente : enregistrée avant le changement
    await page.click('[data-sa="repw"]');
    await page.locator('#vPw3').waitFor();
    const err = () => page.locator('#vErr').textContent();
    await page.fill('#vPw', 'faux-mdp'); await page.fill('#vPw2', 'nouveau-mdp'); await page.fill('#vPw3', 'nouveau-mdp');
    await page.click('[data-sa="repw-go"]');
    await page.locator('#vErr', { hasText: 'Mot de passe incorrect' }).waitFor();
    await page.fill('#vPw', 'ancien-mdp'); await page.fill('#vPw3', 'autre-chose');
    await page.click('[data-sa="repw-go"]');
    assert.equal(await err(), 'Les deux mots de passe ne correspondent pas.');
    await page.fill('#vPw2', 'ancien-mdp'); await page.fill('#vPw3', 'ancien-mdp');
    await page.click('[data-sa="repw-go"]');
    assert.equal(await err(), 'Le nouveau mot de passe est identique à l’actuel.');
    await page.fill('#vPw2', 'nouveau-mdp'); await page.fill('#vPw3', 'nouveau-mdp');
    await page.keyboard.press('Enter'); // Entrée valide aussi
    await page.locator('#toast', { hasText: 'Mot de passe changé' }).waitFor();
    assert.equal(await page.locator('#sheet .s-body').inputValue(), 'Code : 5678'); // la note reste ouverte
    // le fichier passe d'abord par la modification en attente (ancien mot de passe), puis par le rechiffrement
    let blob = '';
    for (let i = 0; i < 50; i++) {
      blob = readData(dir).notes[0].body;
      if (await vault.decrypt('nouveau-mdp', blob).then(() => true, () => false)) break;
      await new Promise(r => setTimeout(r, 200));
    }
    assert.equal(await vault.decrypt('nouveau-mdp', blob), 'Code : 5678');
    await assert.rejects(vault.decrypt('ancien-mdp', blob), /incorrect/);
    assert.ok(!fs.readFileSync(path.join(dir, 'data.json'), 'utf8').includes('5678'), 'rien en clair sur le disque');
    // reverrouiller, l'ancien mot de passe est refusé, le nouveau ouvre
    await page.click('[data-sa="relock"]');
    await unlock(page, 'ancien-mdp');
    await page.locator('#vErr', { hasText: 'Mot de passe incorrect' }).waitFor();
    await page.locator('#vPw').fill('nouveau-mdp');
    await page.click('[data-sa="unlock-go"]');
    await page.locator('#sheet .s-body').waitFor();
    assert.equal(await page.locator('#sheet .s-body').inputValue(), 'Code : 5678');
    // Annuler ramène à la note sans rien changer
    await page.click('[data-sa="repw"]');
    await page.click('[data-sa="repw-cancel"]');
    await page.locator('#sheet .s-body').waitFor();
    assert.equal(readData(dir).notes[0].body, blob);
  } finally { await closeApp(app); }
});
