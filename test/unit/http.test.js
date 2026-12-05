'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHttp } = require('../../src/main/google/http');
const { createGoogleAuth } = require('../../src/main/google/oauth');

const ok = (status, obj) => ({ status, ok: status >= 200 && status < 300, headers: { get: () => null }, json: async () => obj, text: async () => JSON.stringify(obj) });
const netErr = () => Object.assign(new TypeError('fetch failed'));
const timeoutErr = () => Object.assign(new Error('timeout'), { name: 'TimeoutError' });
const noWait = async () => {};

test('http : délai transmis à fetch, erreurs réseau ré-essayées puis message clair', async () => {
  let n = 0; const signals = [];
  const fetch = async (_u, o) => { signals.push(o.signal); n++; if (n < 3) throw netErr(); return ok(200, { fine: true }); };
  const call = createHttp({ fetch, getToken: async () => 'T', base: 'https://x', wait: noWait });
  assert.deepEqual(await call('GET', '/a'), { fine: true });
  assert.equal(n, 3);
  assert.ok(signals.every(s => s instanceof AbortSignal));

  const down = createHttp({ fetch: async () => { throw timeoutErr(); }, getToken: async () => 'T', base: 'https://x', wait: noWait, retries: 2, label: 'Google Tasks' });
  await assert.rejects(down('GET', '/a'), /Google Tasks : délai dépassé/);
});

test('http : une erreur réseau sur un POST n\'est pas ré-essayée (pas de doublon chez Google)', async () => {
  let n = 0;
  const call = createHttp({ fetch: async () => { n++; throw netErr(); }, getToken: async () => 'T', base: 'https://x', wait: noWait });
  await assert.rejects(call('POST', '/a', { body: {} }), /connexion impossible/);
  assert.equal(n, 1);
});

test('http : 401 -> un seul nouvel essai avec un jeton neuf', async () => {
  const tokens = [], asked = [];
  let n = 0;
  const fetch = async (_u, o) => { tokens.push(o.headers.authorization); n++; return n === 1 ? ok(401, {}) : ok(200, { id: 1 }); };
  const getToken = async opts => { asked.push(opts); return opts && opts.refresh ? 'NEUF' : 'VIEUX'; };
  const call = createHttp({ fetch, getToken, base: 'https://x', wait: noWait });
  assert.deepEqual(await call('GET', '/a'), { id: 1 });
  assert.deepEqual(tokens, ['Bearer VIEUX', 'Bearer NEUF']);
  assert.deepEqual(asked, [undefined, { refresh: true }]);

  const always401 = createHttp({ fetch: async () => ok(401, { error: { message: 'non' } }), getToken, base: 'https://x', wait: noWait, label: 'G' });
  await assert.rejects(always401('GET', '/a'), /G 401 : non/);
});

test('oauth : renouvellements simultanés regroupés en une seule requête ; refresh forcé', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notedock-h-'));
  const safeStorage = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from(s), decryptString: b => b.toString() };
  fs.writeFileSync(path.join(dir, 'google.json'), JSON.stringify({ v: 1, clientId: 'abc123456789.apps', enc: Buffer.from(JSON.stringify({ clientSecret: 'secretsecret', refreshToken: 'rt' })).toString('base64') }));
  let calls = 0;
  const fetch = async () => { calls++; await new Promise(r => setTimeout(r, 20)); return ok(200, { access_token: `at${calls}`, expires_in: 3600 }); };
  const auth = createGoogleAuth({ dir, fetch, safeStorage, openExternal() {}, logger: { warn() {} } });
  const all = await Promise.all([auth.getAccessToken(), auth.getAccessToken(), auth.getAccessToken()]);
  assert.deepEqual(all, ['at1', 'at1', 'at1']);
  assert.equal(calls, 1);
  assert.equal(await auth.getAccessToken(), 'at1'); // en cache
  assert.equal(await auth.getAccessToken({ refresh: true }), 'at2');

  const offline = createGoogleAuth({ dir, fetch: async () => { throw new TypeError('fetch failed'); }, safeStorage, openExternal() {}, logger: { warn() {} } });
  await assert.rejects(offline.getAccessToken(), /injoignable/);
  assert.equal(offline.status().connected, true); // une panne réseau ne déconnecte pas
});
