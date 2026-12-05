'use strict';
// Mesure rapide (développement) : rendu, recherche, mémoire et CPU au repos avec un gros jeu de données.
// Usage : xvfb-run -a node scripts/perf.js [nbNotes] [nbTâches]
const fs = require('fs');
const path = require('path');
const { launch, tmpDir, closeApp } = require('../test/e2e/helpers');

const N = Number(process.argv[2] || 2000), M = Number(process.argv[3] || 2000);
const t0 = Date.now();
const lorem = i => Array.from({ length: 3 + (i % 25) }, (_, k) => (k % 4 === 0 ? `- [${k % 8 ? ' ' : 'x'}] tâche ${i}.${k} avec un lien https://example.com/${i}` : `Ligne ${k} de la note ${i}, du texte un peu long pour occuper de la place dans la carte.`)).join('\n');
const data = {
  v: 3, settings: { dock: 'left', width: 400 },
  notes: Array.from({ length: N }, (_, i) => ({ id: `n${i}`, title: `Note ${i}`, body: lorem(i), color: 'yellow', pinned: i % 50 === 0, archived: false, tags: [`t${i % 20}`], order: i, created: t0, updated: t0 - i })),
  projects: [{ id: 'p', name: 'Infra', color: 'blue' }],
  tasks: Array.from({ length: M }, (_, i) => ({ id: `k${i}`, title: `Tâche ${i}`, desc: i % 3 ? '' : '- [ ] a\n- [x] b', project: i % 2 ? 'p' : null, status: i % 7 ? 'todo' : 'done', prio: i % 4, due: i % 5 ? null : '2026-12-30', tags: [`t${i % 20}`], order: i, created: t0, updated: t0, completedAt: null })),
  gknown: []
};
(async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(data));
  const s = Date.now();
  const { app, page } = await launch(dir);
  await page.waitForSelector('html[data-ready="1"]', { timeout: 60000 });
  const boot = Date.now() - s;
  const timeIt = async (label, fn) => { const a = Date.now(); await fn(); const ms = Date.now() - a; console.log(`${label.padEnd(34)} ${ms} ms`); };
  console.log(`jeu de données : ${N} notes, ${M} tâches (${(fs.statSync(path.join(dir, 'data.json')).size / 1e6).toFixed(1)} Mo)`);
  console.log(`démarrage jusqu'au premier rendu     ${boot} ms`);
  for (const tab of ['notes', 'tasks', 'all']) {
    await timeIt(`onglet ${tab}`, async () => { await page.click(`[data-tab=${tab}]`); await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); });
  }
  await page.click('[data-tab=notes]');
  await timeIt('recherche « note 19 »', async () => { await page.fill('#search', 'note 19'); await page.waitForFunction(() => document.querySelectorAll('#list .note').length < 200, null, { timeout: 30000 }); });
  await page.fill('#search', '');
  await timeIt('ajout rapide d\'une note', async () => { await page.fill('#quick', 'perf'); await page.press('#quick', 'Enter'); await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); });
  const dom = await page.evaluate(() => document.getElementsByTagName('*').length);
  console.log(`éléments DOM (onglet notes)          ${dom}`);
  await new Promise(r => setTimeout(r, 4000)); // laisse la sauvegarde différée se terminer
  // Les processus sont appariés par pid : l'ordre de getAppMetrics() change d'un appel à l'autre (CPU négatif sinon).
  const metrics = () => app.evaluate(({ app }) => app.getAppMetrics().map(x => ({ pid: x.pid, type: x.type, cpu: x.cpu.cumulativeCPUUsage || 0, mem: x.memory.workingSetSize })));
  const m0 = await metrics();
  await new Promise(r => setTimeout(r, 5000));
  const m1 = await metrics();
  const before = new Map(m0.map(x => [x.pid, x.cpu]));
  const delta = x => (before.has(x.pid) ? x.cpu - before.get(x.pid) : 0);
  const mem = m1.reduce((a, x) => a + x.mem, 0) / 1024, cpu = m1.reduce((a, x) => a + delta(x), 0);
  console.log(`mémoire totale (tous processus)      ${mem.toFixed(0)} Mo`);
  console.log(`CPU au repos sur 5 s                 ${(cpu / 5 * 100).toFixed(2)} % d'un cœur`);
  m1.forEach(x => console.log(`   ${x.type.padEnd(10)} ${(delta(x) / 5 * 100).toFixed(1)} %  ${(x.mem / 1024).toFixed(0)} Mo`));
  await closeApp(app);
})().catch(e => { console.error(e); process.exit(1); });
