'use strict';
// Lot 0.3.0 — refonte de l'interface : menu clic droit, glisser en direct et cibles du bas, notes en colonnes, étapes
// d'une tâche, menu du panneau, recherche repliée, paramètres en liste (Electron réel).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, readData, tmpDir, waitFor, openSettings, settingsCat } = require('./helpers');

const ymd = (n = 0) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const note = (id, order, extra = {}) => ({ id, title: `Note ${id}`, body: 'du texte', color: 'yellow', pinned: false, archived: false, tags: [], order, created: 1, updated: 1, ...extra });
const task = (id, order, extra = {}) => ({ id, title: `Tâche ${id}`, desc: '', project: null, status: 'todo', prio: 0, due: null, tags: [], order, created: 1, updated: 1, completedAt: null, archived: false, ...extra });
const start = async (data, settings = {}) => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 13, settings: { dock: 'float', width: 400, alwaysOnTop: false, ...settings }, notes: [], tasks: [], projects: [], ...data }));
  const r = await launch(dir);
  const errors = [];
  r.page.on('pageerror', e => errors.push(String(e)));
  return { ...r, dir, errors, get: (kind, id) => readData(dir)[kind].find(x => x.id === id) };
};
const ids = (page, sel) => page.$$eval(sel, els => els.map(e => e.dataset.id).join());
const item = (page, label) => page.locator('#ctxMenu .mitem', { hasText: label }).first();
/** Position d'un élément une fois stable : pendant un rendu, le nœud est remplacé (position nulle) ou encore animé. */
async function box(page, sel) {
  let last = '';
  return waitFor(async () => {
    const r = await page.locator(sel).boundingBox(), k = JSON.stringify(r), ok = r && k === last;
    last = k;
    return ok ? r : null;
  });
}
/** Vrai glisser à la souris ; le curseur bouge sans arrêt, comme une main (immobile, Playwright n'émet plus rien). */
async function drag(page, from, to, fy = 0.5, then) {
  const a = await box(page, from);
  await page.mouse.move(a.x + 60, a.y + 14);
  await page.mouse.down();
  await page.mouse.move(a.x + 70, a.y + 26, { steps: 4 });
  await waitFor(() => page.locator('#tray').isVisible());
  const b = await box(page, to), x = b.x + Math.min(60, b.width / 2), y = b.y + b.height * fy;
  await page.mouse.move(x, y, { steps: 10 });
  for (let i = 0; i < 10; i++) { await page.waitForTimeout(25); await page.mouse.move(x + (i % 2), y); }
  if (then) await then(x, y);
  await page.mouse.up();
}

test('lot030 clic droit sur une tâche : échéance, priorité, terminer, dupliquer, supprimer ; Annuler ; clavier', async () => {
  const { app, page, get, dir, errors } = await start({ tasks: [task('a', 1), task('b', 2)] });
  try {
    await page.click('[data-tab=tasks]');
    await page.click('.task[data-id=a]', { button: 'right' });
    await page.locator('#ctxMenu').waitFor();
    await item(page, 'Échéance').click();
    await item(page, 'Demain').click();
    await waitFor(() => get('tasks', 'a').due === ymd(1));
    assert.ok(await page.locator('#ctxMenu').isHidden());
    await page.click('#toast [data-sa=undo]');
    await waitFor(() => get('tasks', 'a').due === null);

    // Clavier : Maj+F10, flèches, sous-menu avec →, Échap revient puis ferme et rend le focus
    await page.locator('.task[data-id=a]').focus();
    await page.keyboard.press('Shift+F10');
    await page.locator('#ctxMenu').waitFor();
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
    assert.match(await page.evaluate(() => document.activeElement.textContent), /Priorité/);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    assert.match(await page.evaluate(() => document.activeElement.textContent), /Priorité/);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await waitFor(() => get('tasks', 'a').prio === 3);
    await page.locator('.task[data-id=a] .prio.p3').waitFor();
    await page.locator('.task[data-id=a]').focus();
    await page.keyboard.press('Shift+F10');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.id), 'a');

    // Bouton « ⋯ » au survol : même menu. Copie juste après l'original.
    await page.hover('.task[data-id=a]');
    await page.click('.task[data-id=a] .cmore');
    await item(page, 'Dupliquer').click();
    await waitFor(() => readData(dir).tasks.length === 3);
    const copy = readData(dir).tasks.find(t => !['a', 'b'].includes(t.id));
    assert.equal(copy.title, 'Tâche a'); assert.equal(copy.prio, 3);
    assert.equal(await ids(page, '#list .task'), `a,${copy.id},b`);

    await page.click('.task[data-id=b]', { button: 'right' });
    await item(page, 'Terminer').click();
    await waitFor(() => get('tasks', 'b').status === 'done');
    await page.click('.task[data-id=a]', { button: 'right' });
    await item(page, 'Supprimer').click();
    await waitFor(() => readData(dir).trash.length === 1);
    assert.deepEqual(errors, []);
  } finally { await closeApp(app); }
});

test('lot030 clic droit sur une sélection : agit sur tout le groupe, annulable en une fois ; fond de liste : créer', async () => {
  const { app, page, get, dir, errors } = await start({ notes: [note('a', 1), note('b', 2), note('c', 3)] });
  try {
    await page.click('[data-tab=notes]');
    await page.click('.note[data-id=a]', { modifiers: ['Control'] });
    await page.click('.note[data-id=b]', { modifiers: ['Control'] });
    await page.click('.note[data-id=b]', { button: 'right' });
    assert.match(await page.locator('#ctxMenu .mtitle').innerText(), /2 notes sélectionnées/);
    await page.click('#ctxMenu [data-cc=green]');
    await waitFor(() => get('notes', 'a').color === 'green' && get('notes', 'b').color === 'green');
    assert.equal(get('notes', 'c').color, 'yellow');
    await page.click('#toast [data-sa=undo]');
    await waitFor(() => get('notes', 'a').color === 'yellow' && get('notes', 'b').color === 'yellow');
    // Une carte hors de la sélection : le menu ne vise qu'elle
    await page.click('.note[data-id=c]', { button: 'right' });
    assert.equal(await page.locator('#ctxMenu .mtitle').count(), 0);
    await item(page, 'Épingler').click();
    await waitFor(() => get('notes', 'c').pinned && !get('notes', 'a').pinned);
    // Fond de la liste
    await page.locator('#list').click({ button: 'right', position: { x: 100, y: 400 } });
    await item(page, 'Nouvelle note').click();
    await page.locator('#sheet .s-title').waitFor();
    await page.keyboard.press('Escape');
    await waitFor(() => readData(dir).notes.length === 3); // note vide non gardée
    assert.deepEqual(errors, []);
  } finally { await closeApp(app); }
});

test('lot030 glisser : la carte prend sa place en direct, l’ordre montré est enregistré ; cibles du bas', async () => {
  const { app, page, get, dir, errors } = await start({ tasks: [task('a', 1), task('b', 2), task('c', 3), task('d', 4)] });
  try {
    await page.click('[data-tab=tasks]');
    await page.locator('.viewseg').waitFor(); // vue Tâches affichée (la vue « Tout » a une autre disposition)
    let shown;
    await drag(page, '.task[data-id=d]', '.task[data-id=b]', 0.2, async (x, y) => {
      // La place suit le curseur après un court délai : on continue à le bouger, le temps qu'une machine lente l'affiche.
      for (let i = 0; i < 60 && (shown = await ids(page, '#list .task')) !== 'a,d,b,c'; i++) { await page.mouse.move(x + (i % 6), y); await page.waitForTimeout(40); }
    });
    assert.equal(shown, 'a,d,b,c', 'place montrée pendant le glisser');
    await waitFor(() => get('tasks', 'd').order < get('tasks', 'b').order && get('tasks', 'd').order > get('tasks', 'a').order);
    assert.equal(await ids(page, '#list .task'), 'a,d,b,c');
    assert.equal(await page.locator('#tray').count(), 0);
    // Glisser abandonné (dragend sans dépôt) : retour à la place d'origine
    await page.evaluate(() => {
      const dt = new DataTransfer(), card = document.querySelector('.task[data-id=c]'), to = document.querySelector('.task[data-id=a]'), r = to.getBoundingClientRect();
      const fire = (el, type, y = 0) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 30, clientY: y }));
      fire(card, 'dragstart'); fire(to, 'dragover', r.top + 2);
      window.__mid = [...document.querySelectorAll('#list .task')].map(x => x.dataset.id).join();
      fire(card, 'dragend');
    });
    assert.equal(await page.evaluate(() => window.__mid), 'c,a,d,b');
    await waitFor(async () => (await ids(page, '#list .task')) === 'a,d,b,c');
    // Cibles du bas : demain, puis corbeille
    await drag(page, '.task[data-id=a]', '[data-tray=tomorrow]');
    await waitFor(() => get('tasks', 'a').due === ymd(1));
    await drag(page, '.task[data-id=b]', '[data-tray=trash]');
    await waitFor(() => readData(dir).trash.some(e => e.item.id === 'b'));
    await page.click('#toast [data-sa=undo]');
    await waitFor(() => !!get('tasks', 'b'));
    assert.deepEqual(errors, []);
  } finally { await closeApp(app); }
});

test('lot030 notes : deux colonnes par défaut, une seule sur réglage, davantage si le panneau est large', async () => {
  const { app, page, dir, errors } = await start({ notes: ['a', 'b', 'c', 'd', 'e'].map((x, i) => note(x, i, { body: 'mot '.repeat(8 * (i + 1)) })) });
  try {
    await page.click('[data-tab=notes]');
    const cols = () => page.evaluate(() => new Set([...document.querySelectorAll('#list .note')].map(n => Math.round(n.getBoundingClientRect().left))).size);
    const overlap = () => page.evaluate(() => {
      const r = [...document.querySelectorAll('#list .note')].map(n => n.getBoundingClientRect());
      return r.some((a, i) => r.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
    });
    await waitFor(async () => (await cols()) === 2);
    assert.equal(await overlap(), false);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 700));
    await waitFor(async () => (await cols()) >= 3);
    await waitFor(async () => !(await overlap()));
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(400, 700));
    await waitFor(async () => (await cols()) === 2);
    await openSettings(page, 'items');
    await page.click('[data-setting="noteColumns:1"]');
    await waitFor(() => readData(dir).settings.noteColumns === 1);
    await page.click('#sheet .s-top [data-sa=close]');
    await waitFor(async () => (await cols()) === 1);
    assert.equal(await overlap(), false);
    assert.deepEqual(errors, []);
  } finally { await closeApp(app); }
});

test('lot030 fiche tâche : étapes cochées et ajoutées dans la description, statut toujours visible ; note : barre près de la sélection', async () => {
  const { app, page, get, errors } = await start({ tasks: [task('a', 1, { desc: '- [ ] un\nune remarque\n```\n- [ ] du code\n```' })], notes: [note('n', 1, { body: 'bonjour tout le monde' })] });
  try {
    await page.click('[data-tab=tasks]');
    await page.click('.task[data-id=a] .ttitle');
    assert.equal(await page.locator('[data-step]').count(), 1, 'une case dans un bloc de code n’est pas une étape');
    await page.click('[data-step]');
    await waitFor(() => get('tasks', 'a').desc.startsWith('- [x] un\n'));
    await page.fill('.s-addstep input', 'deux'); await page.keyboard.press('Enter');
    await page.locator('[data-step]', { hasText: 'deux' }).waitFor();
    await page.click('.s-status [data-set="status:doing"]');
    await waitFor(() => get('tasks', 'a').status === 'doing');
    await page.fill('.s-addstep input', 'trois'); // non validée : gardée à la fermeture
    await page.keyboard.press('Control+Enter');
    await waitFor(() => get('tasks', 'a').desc === '- [x] un\n- [ ] deux\n- [ ] trois\nune remarque\n```\n- [ ] du code\n```');

    await page.click('[data-tab=notes]');
    await page.click('.note[data-id=n] h3');
    const b = await box(page, '#sheet .s-body');
    assert.ok(await page.locator('.s-float').isHidden());
    await page.mouse.dblclick(b.x + 25, b.y + 16);
    await page.locator('.s-float').waitFor();
    await page.click('.s-float [data-fmt=bold]');
    await waitFor(() => get('notes', 'n').body === '**bonjour** tout le monde');
    assert.ok(await page.locator('.s-float').isHidden());
    assert.deepEqual(errors, []);
  } finally { await closeApp(app); }
});

test('lot030 barre du haut : recherche repliée, menu « ⋯ » ; agenda : reporter les retards ; animations coupées', async () => {
  const { app, page, get, errors } = await start({ tasks: [task('a', 1, { due: ymd(-3) }), task('b', 2, { due: ymd(-1) }), task('c', 3, { due: ymd(2) })] });
  try {
    assert.ok(await page.locator('#search').isHidden());
    await page.keyboard.press('Control+f');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'search');
    await page.keyboard.type('"Tâche c"');
    await waitFor(async () => (await page.locator('#list .task').count()) === 1);
    await page.keyboard.press('Escape');
    await waitFor(async () => (await page.locator('#list .task').count()) === 3);
    assert.ok(await page.locator('#search').isHidden());

    await page.click('#btnPanel');
    assert.equal(await page.getAttribute('#btnPanel', 'aria-expanded'), 'true');
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#panelMenu').isHidden());
    assert.equal(await page.evaluate(() => document.activeElement.id), 'btnPanel');
    await page.click('#btnPanel'); await page.click('#menuTrash');
    await page.locator('#sheet', { hasText: 'Corbeille vide' }).waitFor();
    await page.keyboard.press('Escape');

    await page.click('[data-tab=tasks]'); await page.click('[data-v=agenda]');
    await page.click('[data-act=late-today]');
    await waitFor(() => get('tasks', 'a').due === ymd(0) && get('tasks', 'b').due === ymd(0));
    assert.equal(get('tasks', 'c').due, ymd(2));
    await page.click('#toast [data-sa=undo]');
    await waitFor(() => get('tasks', 'a').due === ymd(-3) && get('tasks', 'b').due === ymd(-1));

    // Animations coupées : une carte supprimée disparaît sans copie qui s'efface
    await openSettings(page, 'appearance');
    await page.click('[data-toggle=motion]');
    await waitFor(() => page.evaluate(() => document.documentElement.dataset.motion === 'off'));
    await settingsCat(page, 'about');
    assert.equal(await page.locator('#setPanel .scat-title').innerText(), 'À propos');
    await page.click('#sheet .s-top [data-sa=close]');
    await page.click('[data-v=list]');
    await page.evaluate(() => { window.__fx = 0; new MutationObserver(m => { for (const x of m) for (const n of x.addedNodes) if (n.classList?.contains('fx')) window.__fx++; }).observe(document.body, { childList: true }); });
    await page.click('.task[data-id=c]', { button: 'right' });
    await item(page, 'Supprimer').click();
    await waitFor(async () => (await page.locator('#list .task').count()) === 2);
    assert.equal(await page.evaluate(() => window.__fx), 0);
    assert.deepEqual(errors, []);
  } finally { await closeApp(app); }
});

test('lot030 note verrouillée rouverte aussitôt fermée : le chiffrement en cours est attendu, la modification est là', async () => {
  const { app, page, get, errors } = await start({ notes: [note('n', 1, { title: 'Coffre', body: 'ancien texte' })] });
  try {
    await page.click('[data-tab=notes]');
    await page.click('.note[data-id=n] h3');
    await page.click('#sheet [data-sa=more]'); await page.click('#sheet .s-menu [data-sa=lock]');
    await page.fill('#vPw', 'mot de passe solide'); await page.fill('#vPw2', 'mot de passe solide'); await page.click('[data-sa=lock-go]');
    await waitFor(() => get('notes', 'n').locked);
    await page.click('.note[data-id=n] h3');
    await page.fill('#vPw', 'mot de passe solide'); await page.click('[data-sa=unlock-go]');
    await page.locator('#sheet .s-body').waitFor();
    await page.fill('#sheet .s-body', 'nouveau texte');
    // Fermer, rouvrir et déverrouiller dans la même foulée : le chiffrement ne peut pas être terminé.
    await page.evaluate(() => {
      document.querySelector('#sheet .s-head [data-sa=close]').click();
      document.querySelector('.note[data-id=n] h3').click();
      document.querySelector('#vPw').value = 'mot de passe solide';
      document.querySelector('[data-sa=unlock-go]').click();
    });
    await page.locator('#sheet .s-body').waitFor();
    assert.equal(await page.inputValue('#sheet .s-body'), 'nouveau texte');
    assert.deepEqual(errors, []);
  } finally { await closeApp(app); }
});
