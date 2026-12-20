'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { closeApp, stubOpenExternal, openedUrls, expectCount, launch, bounds, workArea, readData, tmpDir, waitFor, root, sheetAction, openProp } = require('./helpers');

// Sous Windows à mise à l'échelle fractionnaire (125 %, 175 %…), getBounds() d'une fenêtre sans cadre peut différer de 1 à 2 px.
const near = (a, b) => Math.abs(a - b) <= 3;

test('docking : collé à gauche, pleine hauteur, puis à droite, puis flottant', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    const wa = await workArea(app);
    await waitFor(async () => near((await bounds(app)).width, 400));
    let b = await bounds(app);
    assert.ok(near(b.x, wa.x) && near(b.y, wa.y) && near(b.width, 400) && near(b.height, wa.height), JSON.stringify(b));

    await page.click('[data-dock=right]');
    b = await waitFor(async () => { const x = await bounds(app); return x.x > wa.x ? x : null; });
    assert.ok(near(b.x + b.width, wa.x + wa.width) && near(b.height, wa.height), JSON.stringify(b));

    await page.click('[data-dock=float]');
    b = await waitFor(async () => { const x = await bounds(app); return x.height < wa.height ? x : null; });
    assert.ok(b.width >= 300 && b.y >= wa.y);
    await page.click('[data-dock=left]');
    b = await waitFor(async () => { const x = await bounds(app); return near(x.height, wa.height) && near(x.x, wa.x) ? x : null; });
    assert.ok(near(b.width, 400), JSON.stringify(b));
  } finally { await closeApp(app); }
});

test('paramètres : largeur appliquée à la fenêtre et mémorisée', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.click('#btnSettings'); await page.click('[data-scat=window]');
    await page.locator('#wRange').evaluate(el => { el.value = '560'; el.dispatchEvent(new Event('change', { bubbles: true })); });
    await waitFor(async () => near((await bounds(app)).width, 560));
    await waitFor(() => { try { return readData(dir).settings.width === 560; } catch { return false; } });
  } finally { await closeApp(app); }
});

test('thème / accent / densité : appliqués au DOM et persistés', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.click('#btnSettings'); await page.click('[data-scat=appearance]');
    await page.click('[data-setting="theme:light"]');
    await page.click('[data-setting="accent:blue"]');
    await page.click('[data-setting="density:compact"]');
    const d = await page.evaluate(() => ({ ...document.documentElement.dataset }));
    assert.equal(d.theme, 'light'); assert.equal(d.accent, 'blue'); assert.equal(d.density, 'compact');
    await waitFor(() => { try { const s = readData(dir).settings; return s.theme === 'light' && s.accent === 'blue'; } catch { return false; } });
  } finally { await closeApp(app); }
});

test('persistance : une note créée survit à la fermeture normale (flush à la sortie)', async () => {
  const dir = tmpDir();
  let r = await launch(dir);
  await r.page.fill('#quick', 'Note persistée #e2e'); await r.page.press('#quick', 'Enter');
  await r.page.fill('#quick', 'x'); await r.page.fill('#quick', '');
  await closeApp(r.app); // sans attendre le debounce de 250 ms : le flush de fermeture doit tout écrire
  assert.ok(readData(dir).notes.some(n => n.title === 'Note persistée' && n.tags.includes('e2e')));
  r = await launch(dir);
  try { assert.ok(await r.page.locator('.note', { hasText: 'Note persistée' }).count()); } finally { await closeApp(r.app); }
});

test('reprise sur corruption : fichier illisible -> sauvegarde restaurée, original conservé', async () => {
  const dir = tmpDir();
  const good = { v: 1, settings: { dock: 'left', width: 400 }, notes: [{ id: 'n1', title: 'Sauvée', body: '' }], projects: [], tasks: [] };
  fs.writeFileSync(path.join(dir, 'data.json'), '{"v":1,"notes":[ CORROMPU');
  fs.writeFileSync(path.join(dir, 'data.json.bak'), JSON.stringify(good));
  const { app, page } = await launch(dir);
  try {
    assert.ok(await page.locator('.note', { hasText: 'Sauvée' }).count());
    assert.match(await page.locator('#banner').innerText(), /restaur/i);
    assert.ok(fs.readdirSync(dir).some(f => f.startsWith('data.corrupt-')));
  } finally { await closeApp(app); }
});

test('données d\'une version future : lecture seule, fichier jamais écrasé', async () => {
  const dir = tmpDir();
  const future = JSON.stringify({ v: 999, notes: [{ id: 'z', title: 'Futur' }] });
  fs.writeFileSync(path.join(dir, 'data.json'), future);
  const { app, page } = await launch(dir);
  try {
    assert.match(await page.locator('#banner').innerText(), /plus récente/);
    await page.fill('#quick', 'tentative'); await page.press('#quick', 'Enter');
    await new Promise(r => setTimeout(r, 600));
  } finally { await closeApp(app); }
  assert.equal(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'), future);
});

test('sécurité : isolation du renderer, pas de navigation ni de nouvelle fenêtre', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    const r = await page.evaluate(() => ({ req: typeof require, proc: typeof process, api: Object.keys(window.api).sort().includes('save'), frozen: Object.isFrozen(window.api) }));
    assert.deepEqual(r, { req: 'undefined', proc: 'undefined', api: true, frozen: true });
    const before = page.url();
    await page.evaluate(() => { location.href = 'https://example.com/'; });
    await new Promise(r => setTimeout(r, 500));
    assert.equal(page.url(), before);
    await stubOpenExternal(app); // jamais de vrai xdg-open / navigateur pendant les tests
    await page.evaluate(() => { window.open('https://example.com/'); window.open('file:///etc/passwd'); window.open('javascript:alert(1)'); });
    await new Promise(r => setTimeout(r, 500));
    assert.equal(app.windows().length, 1);
    assert.deepEqual(await openedUrls(app), ['https://example.com/']); // seules les URL http(s) sont transmises à l'OS
    const csp = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]').content);
    assert.match(csp, /default-src 'none'/); assert.doesNotMatch(csp, /unsafe-/);
  } finally { await closeApp(app); }
});

test('XSS : un titre malveillant est affiché comme texte', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.fill('#quick', '<img src=x onerror=window.__pwn=1> <script>window.__pwn=1</script>'); await page.press('#quick', 'Enter');
    await page.waitForSelector('.note h3');
    await new Promise(r => setTimeout(r, 200));
    assert.equal(await page.evaluate(() => window.__pwn), undefined);
    assert.equal(await page.locator('.note h3 img').count(), 0);
  } finally { await closeApp(app); }
});

test('parcours complet : tâche, projet, kanban, suppression + annulation', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.click('[data-tab=tasks]');
    await page.click('[data-act=project-new]'); await page.fill('#pName', 'Homelab'); await page.click('[data-sa=psave]');
    await page.fill('#quick', 'Installer Proxmox !3 @dem #infra'); await page.press('#quick', 'Enter');
    await expectCount(page, '.task', 1, 'Installer Proxmox');
    await page.locator('.task', { hasText: 'Installer Proxmox' }).locator('.go').click({ force: true });
    await page.click('#btnView');
    await expectCount(page, '.col[data-col=doing] .task', 1, 'Proxmox');
    // Le glisser-déposer natif n'est pas pilotable par Playwright dans Electron : on émet les événements DnD.
    await page.evaluate(() => {
      const dt = new DataTransfer();
      const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
      const task = document.querySelector('.col[data-col=doing] .task'), target = document.querySelector('.col[data-col=done] .cards');
      fire(task, 'dragstart'); fire(target, 'dragover'); fire(target, 'drop'); fire(task, 'dragend');
    });
    await expectCount(page, '.col[data-col=done] .task', 1, 'Proxmox');
    // Panneau étroit (0.2.24) : une colonne à la fois ; la tâche est dans « Terminé », affichée par son onglet.
    await page.click('.bseg [data-col=done]');
    await page.locator('.task', { hasText: 'Proxmox' }).click();
    await sheetAction(page, 'del');
    await expectCount(page, '.task', 0, 'Proxmox');
    await page.click('[data-sa=undo]');
    await expectCount(page, '.task', 1, 'Proxmox');
  } finally { await closeApp(app); }
});

test('accessibilité : focus piégé dans la fiche, Échap ferme et rend le focus', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.locator('.note').first().focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#sheet .sheet').count(), 1);
    for (let i = 0; i < 25; i++) await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => document.querySelector('#sheet .sheet').contains(document.activeElement)));
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#sheet .sheet').count(), 0);
    assert.ok(await page.evaluate(() => document.activeElement.classList.contains('note')));
    // Un re-rendu tardif (ex. settings:patch envoyé par le processus principal après un re-collage) ne doit pas voler le focus.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('settings:patch', { width: 400 }));
    await new Promise(r => setTimeout(r, 300));
    assert.ok(await page.evaluate(() => document.activeElement.classList.contains('note')), 'le focus doit survivre à un re-rendu');
  } finally { await closeApp(app); }
});

test('instance unique : un second lancement se termine sans second processus fenêtré', async () => {
  const dir = tmpDir(); const { app } = await launch(dir);
  try {
    const r = spawnSync(require('electron'), [root, '--no-sandbox'], { env: { ...process.env, NOTEDOCK_DATA_DIR: dir, NOTEDOCK_NO_SANDBOX: '1' }, timeout: 20000 });
    assert.equal(r.status, 0);
    assert.equal(app.windows().length, 1);
  } finally { await closeApp(app); }
});

test('journal : le fichier de log est créé', async () => {
  const dir = tmpDir(); const { app } = await launch(dir);
  try { assert.ok(fs.readFileSync(path.join(dir, 'logs', 'main.log'), 'utf8').includes(`NoteDock ${require('../../package.json').version} démarré`)); } finally { await closeApp(app); }
});

const dnd = (page, from, to, after) => page.evaluate(([f, t, aft]) => {
  const dt = new DataTransfer();
  const fire = (el, type, y) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientY: y }));
  const src = [...document.querySelectorAll('.note,.task')].find(c => c.textContent.includes(f));
  const dst = [...document.querySelectorAll('.note,.task')].find(c => c.textContent.includes(t));
  const r = dst.getBoundingClientRect(), y = aft ? r.bottom - 1 : r.top + 1;
  fire(src, 'dragstart'); fire(dst, 'dragover', y); fire(dst, 'drop', y); fire(src, 'dragend');
}, [from, to, after]);
const titles = (page, sel) => page.$$eval(sel, els => els.map(e => e.textContent));

test('page unifiée : note, tâche et liste créées sans changer d\'onglet', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.fill('#quick', 'Idée vrac'); await page.press('#quick', 'Enter');
    await page.fill('#quick', 't: Appeler client !2'); await page.press('#quick', 'Enter');
    await page.fill('#quick', 'l: Courses: lait; pain'); await page.press('#quick', 'Enter');
    await expectCount(page, '.note', 1, 'Courses');
    await expectCount(page, '.note', 1, 'Idée vrac');
    await expectCount(page, '.task', 1, 'Appeler client');
    await waitFor(() => { try { const d = readData(dir); return d.tasks.some(t => t.title === 'Appeler client' && t.prio === 2) && d.notes.some(n => n.body === '- [ ] lait\n- [ ] pain'); } catch { return false; } });
  } finally { await closeApp(app); }
});

test('glisser-déposer : réordonner des notes, persisté ; Alt+↓ au clavier', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.click('[data-tab=notes]');
    for (const t of ['Alpha', 'Bravo', 'Charlie']) { await page.fill('#quick', t); await page.press('#quick', 'Enter'); }
    await expectCount(page, '.note', 4); // + note de bienvenue (épinglée)
    const KEYS = ['Alpha', 'Bravo', 'Charlie'];
    const order = async () => (await titles(page, '.note')).map(x => KEYS.find(k => x.includes(k))).filter(Boolean);
    assert.deepEqual(await order(), ['Charlie', 'Bravo', 'Alpha']); // les plus récentes en haut
    await dnd(page, 'Charlie', 'Alpha', true);
    await waitFor(async () => (await order()).join() === 'Bravo,Alpha,Charlie');
    await page.locator('.note', { hasText: 'Charlie' }).focus();
    await page.keyboard.press('Alt+ArrowUp');
    await waitFor(async () => (await order()).join() === 'Bravo,Charlie,Alpha');
    await waitFor(() => { try { const d = readData(dir); return d.notes.filter(n => KEYS.includes(n.title)).sort((a, b) => a.order - b.order).map(n => n.title).join() === 'Bravo,Charlie,Alpha'; } catch { return false; } });
  } finally { await closeApp(app); }
});

test('Google : identifiants invalides refusés, valides -> bouton de connexion ; aucun secret en clair sur disque', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.click('#btnSettings'); await page.click('[data-scat=google]');
    await page.fill('#gId', 'trop-court'); await page.fill('#gSecret', 'x');
    await page.click('[data-sa2=g-save]');
    await page.locator('#toast', { hasText: 'invalide' }).waitFor();
    await page.fill('#gId', 'abc123456789.apps.googleusercontent.com'); await page.fill('#gSecret', 'GOCSPX-secretsecret');
    await page.click('[data-sa2=g-save]');
    await page.locator('[data-sa2=g-connect]').waitFor();
    assert.equal(await page.locator('#gSecret').count(), 0);
    const raw = fs.readFileSync(path.join(dir, 'google.json'), 'utf8');
    assert.ok(!raw.includes('GOCSPX-secretsecret'));
  } finally { await closeApp(app); }
});

test('notes longues : bouton « Tout afficher » sans ouvrir la note, absent des notes courtes', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.click('[data-tab=notes]');
    await page.fill('#quick', `l: Longue: ${Array.from({ length: 25 }, (_, i) => `élément ${i + 1}`).join('; ')}`); await page.press('#quick', 'Enter');
    await page.fill('#quick', 'Courte'); await page.press('#quick', 'Enter');
    const long = page.locator('.note', { hasText: 'Longue' });
    await long.locator('.xp').waitFor({ state: 'visible' });
    assert.equal(await page.locator('.note', { hasText: 'Courte' }).locator('.xp').count(), 0);
    const hh = async () => ((await long.boundingBox()) || { height: 0 }).height; // la carte est re-rendue : l'élément peut être absent un instant
    let h0 = 0; // hauteur repliée stable (la carte peut encore se mettre en page)
    await waitFor(async () => { const h = await hh(); const ok = h > 0 && h === h0; h0 = h; return ok; });
    await long.locator('.xp').click();
    await waitFor(async () => (await long.locator('.xp').getAttribute('aria-expanded')) === 'true');
    await waitFor(async () => (await hh()) > h0 + 100);
    assert.equal(await page.locator('#sheet').isHidden(), true); // la note ne s'est pas ouverte
    assert.match(await long.locator('.badge').first().textContent(), /0\/25/); // progression des cases
    await long.locator('.xp').click();
    await waitFor(async () => { const h = await hh(); return h > 0 && h <= h0 + 2; });
  } finally { await closeApp(app); }
});

test('contacts : lier un client à une tâche (saisie libre sans Google), badge, recherche, retrait', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.click('[data-tab=tasks]');
    await page.fill('#quick', 'Envoyer le devis'); await page.press('#quick', 'Enter');
    await page.locator('.task', { hasText: 'Envoyer le devis' }).click();
    await openProp(page, 'contact');
    await page.click('[data-c=pick]');
    await page.fill('#cQ', 'Dupont SARL');
    await page.click('[data-c=manual]'); // pas de compte Google : option de saisie libre
    await page.locator('#cBox .contact', { hasText: 'Dupont SARL' }).waitFor();
    await page.click('.sheet [data-sa=close]');
    await page.locator('.task', { hasText: 'Envoyer le devis' }).locator('.badge', { hasText: 'Dupont SARL' }).waitFor();
    await waitFor(() => { try { return readData(dir).tasks.some(t => t.contact && t.contact.name === 'Dupont SARL'); } catch { return false; } });
    await page.fill('#search', 'dupont');
    await expectCount(page, '.task', 1);
    await page.fill('#search', '');
    await page.locator('.task', { hasText: 'Envoyer le devis' }).click();
    await openProp(page, 'contact');
    await page.click('[data-c=unlink]');
    await openProp(page, 'contact');
    await page.locator('[data-c=pick]').waitFor();
  } finally { await closeApp(app); }
});

test('import Google Keep : notes, listes, étiquettes, corbeille ignorée, doublons évités, annulation', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    const kdir = tmpDir();
    const write = (n, o) => { const f = path.join(kdir, n); fs.writeFileSync(f, JSON.stringify(o)); return f; };
    const files = [
      write('a.json', { title: 'Idée Keep', textContent: 'contenu keep', color: 'BLUE', labels: [{ name: 'Perso' }], createdTimestampUsec: 1700000000000000, userEditedTimestampUsec: 1700000000000000 }),
      write('b.json', { title: 'Liste Keep', listContent: [{ text: 'un', isChecked: false }, { text: 'deux', isChecked: true }], isPinned: true, userEditedTimestampUsec: 1700000500000000 }),
      write('c.json', { title: 'Corbeille', textContent: 'non', isTrashed: true })
    ];
    await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: f }); }, files); // pas de vraie boîte de dialogue
    await page.click('#btnSettings'); await page.click('[data-scat=data]');
    await page.click('[data-sa2=import-keep]');
    await page.locator('#toast', { hasText: '2 notes importées' }).waitFor();
    await waitFor(() => { try { const d = readData(dir); return d.notes.some(n => n.title === 'Idée Keep' && n.tags.includes('perso') && n.color === 'blue') && d.notes.some(n => n.body === '- [ ] un\n- [x] deux' && n.pinned) && !d.notes.some(n => n.title === 'Corbeille'); } catch { return false; } });
    await page.click('[data-sa2=import-keep]');
    await page.locator('#toast', { hasText: 'Rien de nouveau' }).waitFor();
    assert.equal(readData(dir).notes.filter(n => n.title === 'Idée Keep').length, 1);
  } finally { await closeApp(app); }
});

test('corbeille, archivage et récurrence des tâches', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.click('[data-tab=tasks]');
    await page.fill('#quick', 'Sauvegarde hebdo @auj'); await page.press('#quick', 'Enter');
    const card = () => page.locator('.task', { hasText: 'Sauvegarde hebdo' });
    await card().click();
    await openProp(page, 'repeat');
    await page.click('[data-rep=week]');
    await page.click('.sheet [data-sa=close]');
    // terminer = reconduire : la tâche reste à faire, échéance repoussée
    await card().locator('.chk').click();
    await page.locator('#toast', { hasText: 'reconduite' }).waitFor();
    await waitFor(async () => { const t = readData(dir).tasks.find(x => x.title === 'Sauvegarde hebdo'); return t && t.status === 'todo' && t.repeat && t.repeat.every === 'week' && t.due > new Date().toISOString().slice(0, 10); });
    // archiver : disparaît des actives, visible dans « Archivées »
    await card().click(); await sheetAction(page, 'archive');
    await expectCount(page, '.task', 0, 'Sauvegarde hebdo');
    await page.click('[data-act=smart][data-v=archived]');
    await expectCount(page, '.task', 1, 'Sauvegarde hebdo');
    // supprimer -> corbeille -> restaurer
    await card().click(); await sheetAction(page, 'del');
    await waitFor(async () => readData(dir).trash.length === 1 && readData(dir).tasks.every(x => x.title !== 'Sauvegarde hebdo'));
    await page.click('#btnSettings'); await page.click('[data-scat=data]'); await page.click('[data-sa2=open-trash]');
    await page.locator('.contact', { hasText: 'Sauvegarde hebdo' }).locator('[data-tr=restore]').click();
    await waitFor(async () => readData(dir).trash.length === 0 && readData(dir).tasks.some(x => x.title === 'Sauvegarde hebdo'));
  } finally { await closeApp(app); }
});

test('modèles (intégré + perso) et rappel à heure précise avec report', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    // modèle intégré -> note préremplie
    await page.click('#btnAddMenu');
    await page.click('#addMenu [data-am=tpl]');
    await page.locator('.contact', { hasText: 'Compte rendu de réunion' }).locator('[data-tp=use]').click();
    await page.locator('.sheet .s-title').waitFor();
    assert.match(await page.inputValue('.sheet .s-title'), /^Réunion \d{2}\/\d{2}\/\d{4}$/);
    assert.match(await page.inputValue('.sheet .s-body'), /## Décisions/);
    // enregistrer comme modèle perso
    await sheetAction(page, 'tpl');
    await waitFor(async () => readData(dir).templates.length === 1);
    await page.click('.sheet [data-sa=close]');
    // tâche + rappel dans le passé proche -> notification + report
    await page.click('[data-tab=tasks]');
    await page.fill('#quick', 'Appeler le client'); await page.press('#quick', 'Enter');
    await page.locator('.task', { hasText: 'Appeler le client' }).click();
    await page.evaluate(() => {});
    await openProp(page, 'remind');
    await page.fill('#sRemind', new Date(Date.now() - 60000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16));
    await page.dispatchEvent('#sRemind', 'change');
    await waitFor(async () => { const t = readData(dir).tasks.find(x => x.title === 'Appeler le client'); return t && Number.isFinite(t.remindAt) && t.remindFired === false; });
    await page.click('.sheet [data-sa=close]');
    await page.locator('#toast [data-toast="snooze:1h"]').waitFor({ timeout: 40000 });
    await page.click('#toast [data-toast="snooze:1h"]');
    await waitFor(async () => { const t = readData(dir).tasks.find(x => x.title === 'Appeler le client'); return t.remindFired === false && t.remindAt > Date.now() + 50 * 60000; });
  } finally { await closeApp(app); }
});

test('historique : version conservée à la fermeture, restauration réversible', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.click('[data-tab=notes]');
    await page.fill('#quick', 'Plan serveur'); await page.press('#quick', 'Enter');
    await page.locator('.note', { hasText: 'Plan serveur' }).click();
    await page.fill('.sheet .s-body', 'version A');
    await page.click('.sheet [data-sa=close]');
    await page.locator('.note', { hasText: 'Plan serveur' }).click();
    await page.fill('.sheet .s-body', 'version B');
    await sheetAction(page, 'hist');
    await page.locator('.contact', { hasText: 'version A' }).locator('[data-hv]').click();
    await page.locator('.sheet .s-body').waitFor();
    assert.equal(await page.inputValue('.sheet .s-body'), 'version A');
    await waitFor(async () => { try { const d = readData(dir); const h = d.history[d.notes.find(n => n.title === 'Plan serveur').id] || []; return h.some(v => v.body === 'version B'); } catch { return false; } }); // le fichier est écrit avec un léger différé
  } finally { await closeApp(app); }
});

test('note verrouillée : chiffrée sur disque, mauvais mot de passe refusé, déverrouillage, retrait', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.click('[data-tab=notes]');
    await page.fill('#quick', 'Coffre'); await page.press('#quick', 'Enter');
    await page.locator('.note', { hasText: 'Coffre' }).click();
    await page.fill('.sheet .s-body', 'code du portail 4812');
    await sheetAction(page, 'lock');
    await page.fill('#vPw', 'court'); await page.fill('#vPw2', 'court'); await page.click('[data-sa=lock-go]');
    await page.locator('#vErr', { hasText: '8 caractères' }).waitFor();
    await page.fill('#vPw', 'mot de passe solide'); await page.fill('#vPw2', 'mot de passe solide'); await page.click('[data-sa=lock-go]');
    await waitFor(async () => { const n = readData(dir).notes.find(x => x.title === 'Coffre'); return n && n.locked && n.body.startsWith('nd1:'); });
    const raw = fs.readFileSync(path.join(dir, 'data.json'), 'utf8');
    assert.ok(!raw.includes('4812')); // jamais en clair sur le disque (données, historique)
    await page.locator('.note.locked', { hasText: 'Coffre' }).click();
    await page.fill('#vPw', 'mauvais'); await page.click('[data-sa=unlock-go]');
    await page.locator('#vErr', { hasText: 'incorrect' }).waitFor();
    await page.fill('#vPw', 'mot de passe solide'); await page.click('[data-sa=unlock-go]');
    await page.locator('.sheet .s-body').waitFor();
    assert.equal(await page.inputValue('.sheet .s-body'), 'code du portail 4812');
    await page.fill('.sheet .s-body', 'code du portail 9999');
    await page.click('.sheet [data-sa=close]');
    await waitFor(async () => !fs.readFileSync(path.join(dir, 'data.json'), 'utf8').includes('9999') && readData(dir).notes.find(x => x.title === 'Coffre').body.startsWith('nd1:'));
    await page.locator('.note.locked', { hasText: 'Coffre' }).click();
    await page.fill('#vPw', 'mot de passe solide'); await page.click('[data-sa=unlock-go]');
    assert.equal(await page.inputValue('.sheet .s-body'), 'code du portail 9999'); // la modification a bien été rechiffrée
    page.once('dialog', d => d.accept());
    await sheetAction(page, 'unlock-perm');
    await waitFor(async () => { const n = readData(dir).notes.find(x => x.title === 'Coffre'); return n && !n.locked && n.body === 'code du portail 9999'; });
  } finally { await closeApp(app); }
});

test('pièces jointes : dépôt d’une image, vignette, type interdit refusé, retrait, pas sur une note chiffrée', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const drop = (name, b64) => page.evaluate(async ([n, b]) => {
    const bytes = Uint8Array.from(atob(b), c => c.charCodeAt(0));
    const dt = new DataTransfer(); dt.items.add(new File([bytes], n));
    document.querySelector('#sheet .sheet').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, [name, b64]);
  try {
    await page.click('[data-tab=notes]');
    await page.fill('#quick', 'Schéma réseau'); await page.press('#quick', 'Enter');
    await page.locator('.note', { hasText: 'Schéma réseau' }).click();
    await drop('schema.png', PNG);
    await page.locator('#aBox .att', { hasText: 'schema.png' }).waitFor();
    await waitFor(async () => (await page.getAttribute('#aBox .att img.th', 'src') || '').startsWith('data:image'));
    await drop('virus.exe', Buffer.from('MZ').toString('base64'));
    await page.locator('#aErr', { hasText: 'non pris en charge' }).waitFor();
    await waitFor(async () => { try { const n = readData(dir).notes.find(x => x.title === 'Schéma réseau'); return n.files.length === 1 && n.files[0].name === 'schema.png'; } catch { return false; } });
    assert.equal(fs.readdirSync(path.join(dir, 'attachments')).length, 1);
    await page.click('.sheet [data-sa=close]');
    await page.locator('.note', { hasText: 'Schéma réseau' }).locator('img.th').waitFor();
    await page.locator('.note', { hasText: '📎 1' }).waitFor();
    // une note avec pièce jointe ne peut pas être chiffrée
    await page.locator('.note', { hasText: 'Schéma réseau' }).click();
    await sheetAction(page, 'lock');
    await page.fill('#vPw', 'mot de passe solide'); await page.fill('#vPw2', 'mot de passe solide'); await page.click('[data-sa=lock-go]');
    await page.locator('#vErr', { hasText: 'pièces jointes' }).waitFor();
    await page.click('[data-sa=lock-cancel]');
    await page.click('#aBox [data-at=rm]');
    await waitFor(async () => { try { return readData(dir).notes.find(x => x.title === 'Schéma réseau').files.length === 0; } catch { return false; } });
  } finally { await closeApp(app); }
});

/* ---------- Post-it ---------- */
const stickyPages = app => app.windows().filter(w => w.url().endsWith('sticky.html'));
const waitSticky = async (app, n = 1) => {
  await waitFor(() => stickyPages(app).length === n);
  const p = stickyPages(app)[n - 1];
  await p.waitForLoadState('domcontentloaded');
  return p;
};

test('post-it : carte glissée hors du panneau -> post-it ; édition dans les deux sens ; rouvert au redémarrage', async () => {
  const dir = tmpDir();
  let r = await launch(dir);
  try {
    await r.page.fill('#quick', 'n: Courses du samedi'); await r.page.press('#quick', 'Enter');
    await expectCount(r.page, '.note', 1, 'Courses du samedi');
    // Le curseur est simulé hors du panneau, puis la carte est lâchée sans cible.
    const out = await r.app.evaluate(({ BrowserWindow, screen }) => {
      const b = BrowserWindow.getAllWindows()[0].getBounds(), wa = screen.getDisplayMatching(b).workArea;
      const p = { x: b.x + b.width + 120 <= wa.x + wa.width ? b.x + b.width + 120 : b.x - 200, y: b.y + 200 };
      screen.getCursorScreenPoint = () => p;
      return p;
    });
    await r.page.evaluate(() => {
      const dt = new DataTransfer(); dt.dropEffect = 'none';
      const card = [...document.querySelectorAll('.note')].find(c => c.textContent.includes('Courses du samedi'));
      card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
      card.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
    });
    const sp = await waitSticky(r.app);
    await waitFor(async () => (await sp.inputValue('#title')) === 'Courses du samedi');
    const sb = await r.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('sticky.html')).getBounds());
    assert.ok(Math.abs(sb.x - (out.x - 40)) <= 3, JSON.stringify({ sb, out }));
    // Le post-it n'a ni Node ni l'API de la page principale.
    assert.deepEqual(await sp.evaluate(() => [typeof require, typeof window.api, typeof window.sticky]), ['undefined', 'undefined', 'object']);

    // post-it -> page principale -> disque
    await sp.fill('#body', '- [ ] lait\n- [ ] pain');
    await waitFor(() => { try { return readData(dir).notes.some(n => n.title === 'Courses du samedi' && n.body === '- [ ] lait\n- [ ] pain'); } catch { return false; } });
    await r.page.locator('.note', { hasText: 'lait' }).waitFor();
    // page principale -> post-it (case cochée sur la carte)
    await sp.evaluate(() => document.activeElement.blur());
    await r.page.locator('.note', { hasText: 'Courses du samedi' }).locator('.ck').first().click();
    await waitFor(async () => (await sp.inputValue('#body')).startsWith('- [x] lait'));
    // couleur
    await sp.click('#bColor');
    await waitFor(() => { try { return readData(dir).notes.find(n => n.title === 'Courses du samedi').color !== 'yellow' && readData(dir).settings.stickies.length === 1; } catch { return false; } });
  } finally { await closeApp(r.app); }

  // Fermer l'application ne « ferme » pas le post-it : il revient au démarrage suivant.
  assert.equal(readData(dir).settings.stickies.length, 1);
  r = await launch(dir);
  try {
    const sp = await waitSticky(r.app);
    await waitFor(async () => (await sp.inputValue('#title')) === 'Courses du samedi');
    // Fermé par l'utilisateur : retiré de la liste, la note est conservée.
    await sp.click('#bClose');
    await waitFor(() => stickyPages(r.app).length === 0);
    await waitFor(() => { try { const d = readData(dir); return d.settings.stickies.length === 0 && d.notes.some(n => n.title === 'Courses du samedi'); } catch { return false; } });
  } finally { await closeApp(r.app); }
});

test('post-it : bouton de la fiche ; carte lâchée DANS le panneau = rien ; note mise à la corbeille -> post-it fermé', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.fill('#quick', 'n: Mémo bureau'); await page.press('#quick', 'Enter');
    await expectCount(page, '.note', 1, 'Mémo bureau');
    // Lâchée dans le panneau (curseur au centre de la fenêtre) : aucun post-it.
    await app.evaluate(({ BrowserWindow, screen }) => { const b = BrowserWindow.getAllWindows()[0].getBounds(); screen.getCursorScreenPoint = () => ({ x: b.x + 50, y: b.y + 50 }); });
    await page.evaluate(() => {
      const dt = new DataTransfer(); dt.dropEffect = 'none';
      const card = document.querySelector('.note');
      card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
      card.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
    });
    await new Promise(res => setTimeout(res, 600));
    assert.equal(stickyPages(app).length, 0);

    await page.locator('.note', { hasText: 'Mémo bureau' }).click();
    await sheetAction(page, 'sticky');
    const sp = await waitSticky(app);
    await waitFor(async () => (await sp.inputValue('#title')) === 'Mémo bureau');
    assert.equal(await page.locator('#sheet').isHidden(), true);
    // Une seconde demande ne crée pas de seconde fenêtre.
    await page.locator('.note', { hasText: 'Mémo bureau' }).click();
    await sheetAction(page, 'sticky');
    await new Promise(res => setTimeout(res, 400));
    assert.equal(stickyPages(app).length, 1);

    // Note mise à la corbeille : son post-it se ferme.
    await page.locator('.note', { hasText: 'Mémo bureau' }).click();
    await sheetAction(page, 'del');
    await waitFor(() => stickyPages(app).length === 0);
    await waitFor(() => { try { return readData(dir).settings.stickies.length === 0; } catch { return false; } });
  } finally { await closeApp(app); }
});
