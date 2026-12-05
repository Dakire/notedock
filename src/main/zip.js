'use strict';
const zlib = require('zlib');

/**
 * Lecteur ZIP minimal (stored + deflate), sans dépendance, avec garde-fous contre les « bombes » :
 * nombre d'entrées, taille par entrée et taille totale décompressées bornées. Pas de zip64.
 */
const LIMITS = { entries: 20000, perEntry: 5 * 1024 * 1024, total: 200 * 1024 * 1024 };

function readZip(buf, { filter = () => true, limits = LIMITS } = {}) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Archive ZIP invalide');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || p === 0xffffffff) throw new Error('Archive ZIP64 non prise en charge (importez les fichiers .json)');
  if (count > limits.entries) throw new Error('Archive trop volumineuse');
  const out = [];
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Archive ZIP corrompue');
    const flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), lho = buf.readUInt32LE(p + 42);
    const name = buf.toString(flags & 0x800 ? 'utf8' : 'latin1', p + 46, p + 46 + nlen);
    p += 46 + nlen + elen + clen;
    if (name.endsWith('/') || !filter(name)) continue;
    if (flags & 1) throw new Error('Archive ZIP chiffrée non prise en charge');
    if (usize > limits.perEntry) continue; // fichier inattendu et énorme : ignoré
    total += usize;
    if (total > limits.total) throw new Error('Archive trop volumineuse');
    if (lho + 30 > buf.length || buf.readUInt32LE(lho) !== 0x04034b50) throw new Error('Archive ZIP corrompue');
    const start = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
    const raw = buf.subarray(start, start + csize);
    let data;
    if (method === 0) data = raw;
    else if (method === 8) data = zlib.inflateRawSync(raw, { maxOutputLength: limits.perEntry });
    else continue;
    out.push({ name, data });
  }
  return out;
}

module.exports = { readZip, LIMITS };
