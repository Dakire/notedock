'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const { readZip } = require('../../src/main/zip');

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** Petit écrivain ZIP pour les tests (deflate ou stored). */
function makeZip(entries) {
  const locals = [], centrals = []; let off = 0;
  for (const { name, data, store } of entries) {
    const raw = Buffer.from(data), comp = store ? raw : zlib.deflateRawSync(raw), nm = Buffer.from(name, 'utf8');
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x800, 6); lh.writeUInt16LE(store ? 0 : 8, 8);
    lh.writeUInt32LE(crc32(raw), 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x800, 8); ch.writeUInt16LE(store ? 0 : 8, 10);
    ch.writeUInt32LE(crc32(raw), 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nm, comp); centrals.push(ch, nm); off += 30 + nm.length + comp.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

test('zip : lecture stored + deflate, filtre, noms UTF-8, dossiers ignorés', () => {
  const zip = makeZip([{ name: 'Takeout/Keep/Idée.json', data: '{"a":"é"}' }, { name: 'Takeout/Keep/b.json', data: 'x'.repeat(5000), store: true }, { name: 'Takeout/Keep/Labels.txt', data: 'l' }, { name: 'Takeout/', data: '' }]);
  const r = readZip(zip, { filter: n => /Keep\/[^/]+\.json$/.test(n) });
  assert.deepEqual(r.map(e => e.name), ['Takeout/Keep/Idée.json', 'Takeout/Keep/b.json']);
  assert.equal(r[0].data.toString('utf8'), '{"a":"é"}'); assert.equal(r[1].data.length, 5000);
});

test('zip : garde-fous (invalide, bombe de décompression, trop d\'entrées, total)', () => {
  assert.throws(() => readZip(Buffer.from('pas un zip du tout')), /invalide/);
  const bomb = makeZip([{ name: 'Keep/a.json', data: Buffer.alloc(3 * 1024 * 1024, 'a') }]);
  // limite par entrée plus basse que le contenu : l'entrée est ignorée
  assert.equal(readZip(bomb, { limits: { entries: 10, perEntry: 1024, total: 1e9 } }).length, 0);
  // taille annoncée mensongère (petite) mais contenu réel énorme : l'inflate est borné
  const lie = makeZip([{ name: 'Keep/a.json', data: Buffer.alloc(3 * 1024 * 1024, 'a') }]);
  lie.writeUInt32LE(10, lie.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 24);
  assert.equal(readZip(lie, { limits: { entries: 10, perEntry: 1024 * 1024, total: 1e9 } }).length, 0);
  assert.throws(() => readZip(Buffer.concat([makeZip([{ name: 'a', data: 'x' }]).subarray(0, 10), Buffer.alloc(40)])), /invalide|corrompue/);
  assert.throws(() => readZip(makeZip([{ name: 'a', data: 'x' }, { name: 'b', data: 'y' }]), { limits: { entries: 1, perEntry: 10, total: 100 } }), /volumineuse/);
  assert.throws(() => readZip(makeZip([{ name: 'a', data: 'x'.repeat(50) }, { name: 'b', data: 'y'.repeat(50) }]), { limits: { entries: 5, perEntry: 100, total: 80 } }), /volumineuse/);
});

test('zip : bombe à plusieurs entrées qui mentent sur leur taille -> limite totale appliquée aux octets réels', () => {
  const entries = Array.from({ length: 30 }, (_, i) => ({ name: `Keep/n${i}.json`, data: Buffer.alloc(1024 * 1024, 32) }));
  const zip = makeZip(entries);
  for (let at = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])); at >= 0; at = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), at + 4)) zip.writeUInt32LE(0, at + 24);
  assert.ok(zip.length < 200 * 1024);
  assert.throws(() => readZip(zip, { limits: { entries: 100, perEntry: 2 * 1024 * 1024, total: 10 * 1024 * 1024 } }), /volumineuse/);
  const ok = readZip(zip, { limits: { entries: 100, perEntry: 2 * 1024 * 1024, total: 64 * 1024 * 1024 } });
  assert.equal(ok.length, 30);
});

test('zip : entrée deflate corrompue -> message clair', () => {
  const zip = makeZip([{ name: 'Keep/a.json', data: 'x'.repeat(2000) }]);
  zip.fill(0xff, 30 + 'Keep/a.json'.length, 30 + 'Keep/a.json'.length + 4);
  assert.throws(() => readZip(zip), /corrompue/);
});

test('keep : conversion des notes, listes, couleurs, labels, corbeille et doublons', async () => {
  const { parseKeepNote, importKeep } = await import('../../src/renderer/js/core/keep.js');
  const text = { title: 'Idées', textContent: 'Une idée\nsur 2 lignes', color: 'TEAL', isPinned: true, isArchived: false, isTrashed: false, labels: [{ name: 'Mon Projet' }, { name: 'infra' }], createdTimestampUsec: 1700000000000000, userEditedTimestampUsec: 1700000100000000,
    annotations: [{ url: 'https://example.com/x', title: 'Ex' }, { url: 'javascript:alert(1)' }], attachments: [{ filePath: 'a.jpg' }] };
  const list = { title: 'Courses', listContent: [{ text: 'lait', isChecked: false }, { text: 'pain', isChecked: true }], color: 'DEFAULT', createdTimestampUsec: 1600000000000000, userEditedTimestampUsec: 1600000000000000 };
  const trashed = { title: 'Vieux', textContent: 'x', isTrashed: true };
  const n = parseKeepNote(JSON.stringify(text));
  assert.equal(n.color, 'green'); assert.equal(n.pinned, true); assert.deepEqual(n.tags, ['mon-projet', 'infra']);
  assert.equal(n.created, 1700000000000); assert.equal(n.updated, 1700000100000);
  assert.ok(n.body.includes('Une idée\nsur 2 lignes') && n.body.includes('🔗 Ex — https://example.com/x') && n.body.includes('1 pièce jointe'));
  assert.ok(!n.body.includes('javascript:'));
  assert.equal(parseKeepNote(JSON.stringify(trashed)), null);
  assert.equal(parseKeepNote('pas du json'), null); assert.equal(parseKeepNote('[]'), null); assert.equal(parseKeepNote('{"autre":1}'), null);
  const existing = [{ title: 'courses', body: '- [ ] LAIT\n- [x] pain', order: 4 }];
  const r = importKeep([JSON.stringify(text), JSON.stringify(list), JSON.stringify(trashed), 'x', JSON.stringify(text)], existing, { now: 5 });
  assert.equal(r.notes.length, 1); assert.equal(r.skipped, 2); assert.equal(r.ignored, 2); // doublon existant + doublon dans le lot ; corbeille + invalide
  assert.equal(r.notes[0].order, 5);
  const r2 = importKeep([JSON.stringify(list), JSON.stringify(text)], [], { now: 5 });
  assert.deepEqual(r2.notes.map(x => x.title), ['Idées', 'Courses']); // la plus récente d'abord
  assert.equal(r2.notes[1].body, '- [ ] lait\n- [x] pain');
});
