'use strict';
const zlib = require('zlib');

/**
 * Lecteur ZIP minimal (stored + deflate) et écrivain « stored », sans dépendance, avec garde-fous contre les « bombes » :
 * nombre d'entrées, taille par entrée et taille totale décompressées bornées. Pas de zip64.
 * Les tailles annoncées par l'archive ne sont qu'indicatives : seuls les octets RÉELLEMENT décompressés comptent.
 */
const LIMITS = { entries: 20000, perEntry: 5 * 1024 * 1024, total: 200 * 1024 * 1024 };
const tooBig = () => new Error('Archive trop volumineuse');

function readZip(buf, { filter = () => true, limits = LIMITS } = {}) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Archive ZIP invalide');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || p === 0xffffffff) throw new Error('Archive ZIP64 non prise en charge (importez les fichiers .json)');
  if (count > limits.entries) throw tooBig();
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
    if (usize > limits.perEntry) continue; // fichier annoncé énorme : ignoré
    const left = limits.total - total;
    if (usize > left || left <= 0) throw tooBig();
    const budget = Math.min(limits.perEntry, left); // borne réelle de cette entrée
    if (lho + 30 > buf.length || buf.readUInt32LE(lho) !== 0x04034b50) throw new Error('Archive ZIP corrompue');
    const start = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
    const raw = buf.subarray(start, start + csize);
    let data;
    if (method === 0) data = raw;
    else if (method === 8) {
      try { data = zlib.inflateRawSync(raw, { maxOutputLength: budget }); } catch (e) {
        if (e && e.code !== 'ERR_BUFFER_TOO_LARGE') throw new Error('Archive ZIP corrompue');
        if (budget < limits.perEntry) throw tooBig();
        continue; // l'archive mentait sur la taille d'un fichier : ignoré, comme un fichier annoncé énorme
      }
    } else continue;
    if (data.length > budget) { if (budget < limits.perEntry) throw tooBig(); continue; }
    total += data.length;
    out.push({ name, data });
  }
  return out;
}

/* ---------- Écriture ---------- */
// Pièces jointes (1 Go max) + data.json (64 Mo max) : on reste loin de la limite du ZIP classique (4 Go, pas de zip64).
const WRITE_MAX = 1200 * 1024 * 1024;
let CRC_TABLE = null;
function crc32(buf) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Int32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_TABLE[n] = c; }
  }
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
const dosTime = d => ({ time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() });

/**
 * Archive ZIP « stored » (sans compression : les images et documents sont déjà compressés), noms UTF-8.
 * Noms relatifs uniquement (pas de « .. », pas de chemin absolu), sans doublon ; nombre d'entrées et taille bornés.
 */
function writeZip(entries, { date = new Date(), limits = { entries: LIMITS.entries, total: WRITE_MAX } } = {}) {
  if (!Array.isArray(entries) || entries.length > limits.entries) throw new Error('Trop de fichiers pour une archive');
  const { time, date: day } = dosTime(date);
  const seen = new Set(), locals = [], centrals = [];
  let offset = 0;
  for (const e of entries) {
    const name = String(e && e.name || '');
    if (!name || name.length > 200 || /^[/\\]|^[a-z]:|(^|[/\\])\.\.([/\\]|$)|\\/i.test(name) || seen.has(name)) throw new Error('Nom de fichier invalide dans l’archive');
    seen.add(name);
    const data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data);
    const nameBuf = Buffer.from(name, 'utf8'), crc = crc32(data);
    if (offset + 30 + nameBuf.length + data.length > limits.total) throw new Error('Archive trop volumineuse');
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(0, 8);
    h.writeUInt16LE(time, 10); h.writeUInt16LE(day, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22);
    h.writeUInt16LE(nameBuf.length, 26); h.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8); c.writeUInt16LE(0, 10);
    c.writeUInt16LE(time, 12); c.writeUInt16LE(day, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(nameBuf.length, 28); c.writeUInt32LE(offset, 42);
    locals.push(h, nameBuf, data); centrals.push(c, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

module.exports = { readZip, writeZip, crc32, LIMITS };
