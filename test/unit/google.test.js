'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createGoogleAuth } = require('../../src/main/google/oauth');
const { createTasksApi } = require('../../src/main/google/tasks-api');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'notedock-g-'));
const logger = { warn() {}, error() {}, info() {} };
const listen = handler => new Promise(res => { const s = http.createServer(handler); s.listen(0, '127.0.0.1', () => res(s)); });
const stop = s => { s.closeAllConnections(); s.close(); };
const readBody = req => new Promise(res => { let b = ''; req.on('data', c => { b += c; }); req.on('end', () => res(b)); });
const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(obj === undefined ? '' : JSON.stringify(obj)); };
// « Chiffrement » factice mais vérifiable : le fichier ne doit jamais contenir le jeton en clair.
const safeStorage = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from([...Buffer.from(s)].reverse()), decryptString: b => Buffer.from([...b].reverse()).toString() };
const CID = 'abc123456789.apps.googleusercontent.com', SECRET = 'GOCSPX-secretsecret';

async function fakeOAuth({ refreshFails = false } = {}) {
  const seen = { token: [], revoked: 0, revokeUrls: [], revokeBodies: [] };
  const server = await listen(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/token') {
      const p = new URLSearchParams(await readBody(req)); seen.token.push(Object.fromEntries(p));
      if (p.get('grant_type') === 'refresh_token' && refreshFails) return json(res, 400, { error: 'invalid_grant' });
      const idt = `x.${Buffer.from(JSON.stringify({ email: 'moi@example.com' })).toString('base64')}.y`;
      return json(res, 200, { access_token: `at-${seen.token.length}`, expires_in: 3600, id_token: idt, scope: 'openid email https://www.googleapis.com/auth/tasks https://www.googleapis.com/auth/contacts.readonly', ...(p.get('grant_type') === 'authorization_code' ? { refresh_token: 'rt-secret-value' } : {}) });
    }
    if (u.pathname === '/revoke') { seen.revoked++; seen.revokeUrls.push(req.url); seen.revokeBodies.push(await readBody(req)); return json(res, 200, {}); }
    res.writeHead(404).end();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { server, seen, urls: { auth: `${base}/auth`, token: `${base}/token`, revoke: `${base}/revoke` } };
}

test('oauth : flux complet PKCE, jetons chiffrés au repos, reconnexion au redémarrage, rafraîchissement', async () => {
  const dir = tmp(); const g = await fakeOAuth();
  let authUrl = null;
  const auth = createGoogleAuth({
    dir, safeStorage, logger, urls: g.urls,
    openExternal: url => { authUrl = new URL(url); setImmediate(() => { // le « navigateur » revient sur la boucle locale
      const q = authUrl.searchParams;
      fetch(`${q.get('redirect_uri')}?code=CODE1&state=${q.get('state')}`).catch(() => {});
    }); }
  });
  assert.deepEqual(auth.status(), { configured: false, connected: false, contacts: false, drive: false, calendar: false, persistent: true, email: '' });
  assert.throws(() => auth.setClient('x', 'y'), /invalide/);
  auth.setClient(CID, SECRET);
  const st = await auth.connect();
  assert.equal(st.connected, true); assert.equal(st.email, 'moi@example.com'); assert.equal(st.contacts, true);
  // PKCE : le vérificateur envoyé à l'échange correspond au challenge de l'URL d'autorisation
  const ex = g.seen.token[0];
  assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(crypto.createHash('sha256').update(ex.code_verifier).digest('base64url'), authUrl.searchParams.get('code_challenge'));
  assert.equal(ex.code, 'CODE1'); assert.equal(ex.client_secret, SECRET);
  assert.match(authUrl.searchParams.get('scope'), /auth\/tasks/);
  assert.ok(new URL(authUrl.searchParams.get('redirect_uri')).hostname === '127.0.0.1');
  const raw = fs.readFileSync(path.join(dir, 'google.json'), 'utf8');
  assert.ok(!raw.includes('rt-secret-value') && !raw.includes(SECRET), 'secrets en clair dans le fichier');
  assert.equal(await auth.getAccessToken(), 'at-1');
  // redémarrage : connecté sans nouvelle autorisation ; rafraîchit au besoin
  let t = Date.now();
  const again = createGoogleAuth({ dir, safeStorage, logger, urls: g.urls, openExternal() {}, now: () => t });
  assert.equal(again.status().connected, true); assert.equal(again.status().contacts, true);
  assert.equal(await again.getAccessToken(), 'at-2');       // nouveau jeton via refresh_token
  assert.equal(await again.getAccessToken(), 'at-2');       // réutilisé
  t += 3_600_000;
  assert.equal(await again.getAccessToken(), 'at-3');       // expiré -> rafraîchi
  assert.equal((await again.disconnect()).connected, false);
  assert.equal(g.seen.revoked, 1);
  // jeton de rafraîchissement dans le corps du POST, jamais dans l'URL
  assert.ok(!g.seen.revokeUrls[0].includes('rt-secret-value'));
  assert.equal(new URLSearchParams(g.seen.revokeBodies[0]).get('token'), 'rt-secret-value');
  stop(g.server);
});

test('oauth : mauvais « state » rejeté (la connexion reste possible), refus utilisateur, révocation détectée', async () => {
  const dir = tmp(); const g = await fakeOAuth({ refreshFails: true });
  let mode = 'badstate', status400 = null;
  const auth = createGoogleAuth({
    dir, safeStorage, logger, urls: g.urls,
    openExternal: url => { const q = new URL(url).searchParams; setImmediate(async () => {
      const redirect = q.get('redirect_uri');
      if (mode === 'badstate') { status400 = (await fetch(`${redirect}?code=C&state=FAUX`)).status; }
      if (mode === 'denied') await fetch(`${redirect}?error=access_denied&state=${q.get('state')}`);
      else await fetch(`${redirect}?code=C&state=${q.get('state')}`);
    }); }
  });
  auth.setClient(CID, SECRET);
  await auth.connect();
  assert.equal(status400, 400);
  mode = 'denied'; await auth.disconnect();
  await assert.rejects(auth.connect(), /refusée/);
  mode = 'ok'; await auth.connect();
  await auth.getAccessToken(); // 1er jeton (mémoire)
  const later = createGoogleAuth({ dir, safeStorage, logger, urls: g.urls, openExternal() {}, now: () => Date.now() + 7_200_000 });
  await assert.rejects(later.getAccessToken(), /révoqué/);  // invalid_grant
  assert.equal(later.status().connected, false);
  stop(g.server);
});

test('oauth : sans chiffrement disponible, aucun secret n\'est écrit sur disque', async () => {
  const dir = tmp(); const g = await fakeOAuth();
  const auth = createGoogleAuth({
    dir, safeStorage: { isEncryptionAvailable: () => false }, logger, urls: g.urls,
    openExternal: url => { const q = new URL(url).searchParams; setImmediate(() => fetch(`${q.get('redirect_uri')}?code=C&state=${q.get('state')}`).catch(() => {})); }
  });
  auth.setClient(CID, SECRET);
  await auth.connect();
  const raw = fs.readFileSync(path.join(dir, 'google.json'), 'utf8');
  assert.ok(!raw.includes('rt-secret-value') && !raw.includes(SECRET));
  assert.equal(auth.status().persistent, false);
  stop(g.server);
});

test('tasks-api : pagination, ré-essai 429, 204, filtrage du corps, identifiants validés', async () => {
  const calls = []; let flaky = 0;
  const server = await listen(async (req, res) => {
    const u = new URL(req.url, 'http://x'); const body = await readBody(req);
    calls.push({ m: req.method, p: u.pathname, q: Object.fromEntries(u.searchParams), auth: req.headers.authorization, body: body && JSON.parse(body) });
    if (u.pathname === '/lists/L1/tasks' && req.method === 'GET') {
      if (!u.searchParams.get('pageToken')) return json(res, 200, { items: [{ id: 'a' }], nextPageToken: 'P2' });
      return json(res, 200, { items: [{ id: 'b' }] });
    }
    if (u.pathname === '/users/@me/lists' && req.method === 'GET') { if (flaky++ < 2) { res.writeHead(429, { 'retry-after': '0' }); return res.end(); } return json(res, 200, { items: [{ id: 'L1', title: 'x' }] }); }
    if (req.method === 'DELETE') { res.writeHead(204); return res.end(); }
    return json(res, 200, { id: 'new' });
  });
  const api = createTasksApi({ base: `http://127.0.0.1:${server.address().port}`, getToken: async () => 'TOK', wait: async () => {} });
  assert.deepEqual((await api.lists()).map(l => l.id), ['L1']);
  assert.equal(flaky, 3);
  assert.deepEqual((await api.tasks('L1')).map(t => t.id), ['a', 'b']);
  const q = calls.find(c => c.p === '/lists/L1/tasks').q;
  assert.deepEqual([q.showDeleted, q.showHidden, q.showCompleted], ['true', 'true', 'true']);
  assert.equal(await api.remove('L1', 't1'), null);
  await api.insert('L1', { title: 'x', evil: 'drop', notes: 'n' });
  assert.deepEqual(calls.at(-1).body, { title: 'x', notes: 'n' });
  assert.equal(calls.at(-1).auth, 'Bearer TOK');
  await assert.rejects(api.remove('../etc', 't'), /invalide/);
  await assert.rejects(api.patch('L1', 'a/b', {}), /invalide/);
  stop(server);
});

/* ---- Intégration : moteur de synchro + client REST + faux serveur Google HTTP ---- */
test('intégration : synchro complète via HTTP (envoi, import, modification, suppression)', async () => {
  const { runSync } = await import('../../src/renderer/js/core/gsync.js');
  const lists = new Map([['@default', { id: 'DEF', title: 'Mes tâches' }]]);
  const tasks = new Map([['DEF', new Map()]]);
  let n = 0, clock = 1;
  const server = await listen(async (req, res) => {
    const u = new URL(req.url, 'http://x'); const b = (await readBody(req)); const body = b ? JSON.parse(b) : {};
    let m;
    if (u.pathname === '/users/@me/lists/@default') return json(res, 200, lists.get('@default'));
    if (u.pathname === '/users/@me/lists' && req.method === 'GET') return json(res, 200, { items: [...lists.values()] });
    if (u.pathname === '/users/@me/lists' && req.method === 'POST') { const id = `L${++n}`; lists.set(id, { id, title: body.title }); tasks.set(id, new Map()); return json(res, 200, lists.get(id)); }
    if ((m = u.pathname.match(/^\/lists\/([^/]+)\/tasks$/))) {
      const col = tasks.get(m[1] === '@default' ? 'DEF' : m[1]);
      if (req.method === 'GET') return json(res, 200, { items: [...col.values()] });
      const t = { id: `T${++n}`, status: 'needsAction', updated: new Date(Date.UTC(2030, 0, 1, 0, 0, clock++)).toISOString(), ...body }; col.set(t.id, t); return json(res, 200, t);
    }
    if ((m = u.pathname.match(/^\/lists\/([^/]+)\/tasks\/([^/]+)$/))) {
      const col = tasks.get(m[1] === '@default' ? 'DEF' : m[1]), t = col.get(m[2]);
      if (req.method === 'DELETE') { t.deleted = true; res.writeHead(204); return res.end(); }
      Object.assign(t, body, { updated: new Date(Date.UTC(2030, 0, 1, 0, 0, clock++)).toISOString() }); if (body.due === null) delete t.due; if ('completed' in body && body.completed === null) delete t.completed;
      return json(res, 200, t);
    }
    res.writeHead(404).end();
  });
  const api = createTasksApi({ base: `http://127.0.0.1:${server.address().port}`, getToken: async () => 'T', wait: async () => {} });
  const wrap = Object.fromEntries(['lists', 'defaultList', 'tasks', 'insert', 'patch', 'remove', 'insertList', 'patchList'].map(k => [k, api[k]]));
  const T0 = Date.UTC(2026, 0, 2);
  const mk = o => ({ id: `t${++n}`, title: 'x', desc: '', project: null, status: 'todo', prio: 0, due: null, tags: [], order: 0, created: T0, updated: T0, completedAt: null, gid: null, glist: null, gupdated: null, ghash: null, ...o });
  const state = { projects: [{ id: 'p', name: 'Clients', color: 'blue', gid: null, glist: null, gupdated: null, ghash: null }], tasks: [mk({ title: 'Local A', due: '2026-06-01' }), mk({ title: 'Local B', project: 'p', status: 'done' })], gknown: [], settings: {} };
  const store = { get: () => state, mutate: fn => fn(state) };
  const s1 = await runSync(store, wrap, { now: T0 + 1e7 });
  assert.deepEqual(s1.errors, []);
  assert.equal([...tasks.get('DEF').values()].length, 1);
  assert.equal([...tasks.get(state.projects[0].gid).values()][0].status, 'completed');
  const s2 = await runSync(store, wrap, { now: T0 + 2e7 });
  assert.deepEqual([s2.pushed, s2.pulled, s2.created, s2.removedLocal, s2.removedRemote, s2.errors.length], [0, 0, 0, 0, 0, 0]);
  const remoteA = [...tasks.get('DEF').values()][0];
  remoteA.title = 'A depuis Google'; remoteA.updated = new Date(Date.UTC(2031, 0, 1)).toISOString();
  tasks.get('DEF').set('NEW', { id: 'NEW', title: 'Ajoutée dans Google', status: 'needsAction', updated: remoteA.updated });
  await runSync(store, wrap, { now: Date.UTC(2031, 0, 2) });
  assert.ok(state.tasks.find(t => t.title === 'A depuis Google'));
  assert.ok(state.tasks.find(t => t.title === 'Ajoutée dans Google'));
  state.tasks = state.tasks.filter(t => t.title !== 'Local B');
  await runSync(store, wrap, { now: Date.UTC(2031, 0, 3) });
  assert.ok([...tasks.get(state.projects[0].gid).values()][0].deleted);
  stop(server);
});

test('people-api : résultats normalisés, échauffement unique, requête vide ignorée', async () => {
  const { createPeopleApi } = require('../../src/main/google/people-api');
  const calls = [];
  const server = await listen((req, res) => {
    const u = new URL(req.url, 'http://x'); calls.push(Object.fromEntries(u.searchParams));
    json(res, 200, { results: [
      { person: { resourceName: 'people/c1', names: [{ displayName: 'Alice Martin' }], emailAddresses: [{ value: 'alice@acme.fr' }], phoneNumbers: [{ value: '+33 1 23' }], organizations: [{ name: 'ACME' }] } },
      { person: { resourceName: 'people/c2', emailAddresses: [{ value: 'sans-nom@x.fr' }] } },
      { person: { names: [{ displayName: 'Sans id' }] } }] });
  });
  const api = createPeopleApi({ base: `http://127.0.0.1:${server.address().port}`, getToken: async () => 'T', wait: async () => {} });
  assert.deepEqual(await api.search('  '), []);
  assert.equal(calls.length, 0);
  const r = await api.search('ali');
  assert.deepEqual(r[0], { id: 'people/c1', name: 'Alice Martin', email: 'alice@acme.fr', phone: '+33 1 23', org: 'ACME' });
  assert.equal(r.length, 2); // l'entrée sans identifiant est écartée
  assert.equal(calls.length, 2); assert.equal(calls[0].query, ''); // échauffement
  await api.search('bob');
  assert.equal(calls.length, 3);
  stop(server);
});

test('drive-api + moteur : dossier NoteDock créé une fois, fichiers .md multipart, relecture, corbeille (faux serveur HTTP)', async () => {
  const { runDriveSync } = await import('../../src/renderer/js/core/dsync.js');
  const { createDriveApi } = require('../../src/main/google/drive-api');
  const files = new Map(); let n = 0, folderCreated = 0; const log = [];
  const md5 = c => crypto.createHash('md5').update(c).digest('hex');
  const meta = f => ({ id: f.id, name: f.name, modifiedTime: f.mt, md5Checksum: md5(f.content), appProperties: f.appProperties, mimeType: f.mimeType, trashed: !!f.trashed });
  const server = await listen(async (req, res) => {
    const u = new URL(req.url, 'http://x'); const body = await readBody(req); let m;
    log.push(`${req.method} ${u.pathname}`);
    if (u.pathname === '/drive/files' && req.method === 'GET') {
      const q = u.searchParams.get('q');
      if (q.includes("mimeType = 'application/vnd.google-apps.folder'")) return json(res, 200, { files: files.has('FOLD') ? [{ id: 'FOLD' }] : [] });
      return json(res, 200, { files: [...files.values()].filter(f => f.parent === 'FOLD' && !f.trashed).map(meta) });
    }
    if (u.pathname === '/drive/files' && req.method === 'POST') { folderCreated++; files.set('FOLD', { id: 'FOLD', name: 'NoteDock', content: '' }); return json(res, 200, { id: 'FOLD' }); }
    if (u.pathname === '/upload/files' || (m = u.pathname.match(/^\/upload\/files\/([\w-]+)$/))) {
      assert.match(req.headers['content-type'], /^multipart\/related; boundary=/);
      const parts = body.split(/--nd[0-9a-f]+(?:--)?\r\n?/).filter(p => p.trim());
      const [mj, text] = parts.map(p => p.split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, ''));
      const md = JSON.parse(mj);
      if (m) { const f = files.get(m[1]); Object.assign(f, { name: md.name, content: text, mt: new Date(Date.now() + ++n * 1000).toISOString() }); return json(res, 200, meta(f)); }
      const f = { id: `F${++n}`, name: md.name, content: text, parent: md.parents[0], appProperties: md.appProperties || {}, mimeType: md.mimeType, mt: new Date(Date.now() + n * 1000).toISOString() };
      files.set(f.id, f); return json(res, 200, meta(f));
    }
    if ((m = u.pathname.match(/^\/drive\/files\/([\w-]+)$/))) {
      const f = files.get(m[1]);
      if (req.method === 'GET') { res.writeHead(200, { 'content-type': 'text/markdown' }); return res.end(f.content); }
      if (req.method === 'PATCH') { Object.assign(f, JSON.parse(body)); return json(res, 200, { id: f.id }); }
    }
    res.writeHead(404).end();
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const api = createDriveApi({ base: `${origin}/drive`, upload: `${origin}/upload`, getToken: async () => 'T', wait: async () => {} });
  const mk = o => ({ id: `n${++n}`, title: 'x', body: '', color: 'yellow', pinned: false, archived: false, tags: [], order: 0, created: 1, updated: 1, contact: null, fid: null, fname: null, fmd5: null, fhash: null, ...o });
  const state = { notes: [mk({ title: 'Réseau & VLAN', body: 'ligne é\n- [ ] x', tags: ['infra'] }), mk({ title: 'Deux', body: 'b' })], gknown: [], tasks: [], projects: [], settings: {} };
  const store = { get: () => state, mutate: fn => fn(state) };
  const ops = Object.fromEntries(['folder', 'list', 'get', 'create', 'update', 'trash'].map(k => [k, api[k]]));
  let s = await runDriveSync(store, ops, { now: 5 });
  assert.deepEqual(s.errors, []); assert.equal(folderCreated, 1); assert.equal([...files.values()].filter(f => f.parent === 'FOLD').length, 2);
  const f1 = [...files.values()].find(f => f.name === 'Réseau & VLAN.md');
  assert.ok(f1.content.includes('ligne é') && f1.content.startsWith('---\n'));
  s = await runDriveSync(store, ops, { now: 6 });
  assert.equal(folderCreated, 1); assert.deepEqual([s.pushed, s.pulled, s.created, s.errors.length], [0, 0, 0, 0]);
  f1.content = f1.content.replace('ligne é', 'modifié sur Drive'); f1.mt = new Date(Date.now() + 99999).toISOString();
  await runDriveSync(store, ops, { now: 7 });
  assert.match(state.notes[0].body, /modifié sur Drive/);
  state.notes = state.notes.filter(x => x.title !== 'Deux'); await runDriveSync(store, ops, { now: 8 });
  assert.ok([...files.values()].find(f => f.name === 'Deux.md').trashed);
  await assert.rejects(api.get('../x'), /invalide/);
  await assert.rejects(api.create('FOLD', { name: '  ', content: 'x' }), /invalide/);
  stop(server);
});
