'use strict';
const crypto = require('crypto');

/**
 * Chiffrement d'une note : scrypt (N=2^15, r=8, p=1) -> clé AES-256, puis AES-256-GCM.
 * Format : "nd1:" + base64( sel[16] | iv[12] | tag[16] | chiffré ). Le sel et l'IV sont aléatoires à chaque chiffrement.
 * Aucun mot de passe n'est stocké ni journalisé ; un mot de passe oublié rend la note irrécupérable.
 */
const PREFIX = 'nd1:';
const AAD = Buffer.from('notedock:note:v1');
const PARAMS = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const MAX_TEXT = 200000, MAX_BLOB = 400000;

const kdf = (password, salt) => new Promise((resolve, reject) =>
  crypto.scrypt(password.normalize('NFKC'), salt, 32, PARAMS, (e, key) => (e ? reject(e) : resolve(key))));

function checkPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 1 || pw.length > 256) throw new Error('Mot de passe invalide');
}

async function encrypt(password, plaintext) {
  checkPassword(password);
  if (typeof plaintext !== 'string' || plaintext.length > MAX_TEXT) throw new Error('Texte invalide');
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), key = await kdf(password, salt);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(AAD);
  const enc = Buffer.concat([c.update(plaintext, 'utf8'), c.final()]);
  return PREFIX + Buffer.concat([salt, iv, c.getAuthTag(), enc]).toString('base64');
}

async function decrypt(password, blob) {
  checkPassword(password);
  if (typeof blob !== 'string' || !blob.startsWith(PREFIX) || blob.length > MAX_BLOB) throw new Error('Note chiffrée invalide');
  const raw = Buffer.from(blob.slice(PREFIX.length), 'base64');
  if (raw.length < 16 + 12 + 16) throw new Error('Note chiffrée invalide');
  const key = await kdf(password, raw.subarray(0, 16));
  const d = crypto.createDecipheriv('aes-256-gcm', key, raw.subarray(16, 28));
  d.setAAD(AAD); d.setAuthTag(raw.subarray(28, 44));
  try { return Buffer.concat([d.update(raw.subarray(44)), d.final()]).toString('utf8'); }
  catch { throw new Error('Mot de passe incorrect'); }
}

module.exports = { encrypt, decrypt, PREFIX };
