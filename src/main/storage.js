'use strict';
const fs = require('fs');
const path = require('path');

const MAX_BYTES = 64 * 1024 * 1024;
const ROLLING_MS = 10 * 60 * 1000; // une copie "précédente" au plus toutes les 10 min
const KEEP_DAILY = 14;
// Sous Windows, un antivirus ou l'indexeur peut tenir data.json quelques millisecondes : rename échoue alors
// (EPERM/EBUSY/EACCES). On réessaie brièvement avant de signaler une erreur (≈ 0,6 s au total au pire).
const RENAME_WAITS = [10, 30, 60, 120, 200, 200];
const TRANSIENT = new Set(['EPERM', 'EBUSY', 'EACCES']);
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const dayStamp = ms => new Date(ms).toISOString().slice(0, 10);

/**
 * Persistance JSON fiable :
 *  - écriture atomique (tmp + fsync + rename) : jamais de fichier à moitié écrit ;
 *  - refuse d'écrire du JSON invalide ;
 *  - sauvegardes : data.json.bak (glissante) + backups/data-YYYY-MM-DD.json (1/jour, 14 jours) ;
 *  - à la lecture, un fichier corrompu est mis de côté (jamais supprimé) et on restaure la sauvegarde la plus récente valide.
 */
function createStorage(dir, { logger = null, now = Date.now, fsx = fs, sleep = pause } = {}) {
  const file = path.join(dir, 'data.json');
  const tmp = file + '.tmp';
  const bak = file + '.bak';
  const backups = path.join(dir, 'backups');
  const log = (lvl, ...a) => logger && logger[lvl](...a);

  const isValid = text => {
    try { const v = JSON.parse(text); return v !== null && typeof v === 'object' && !Array.isArray(v); } catch { return false; }
  };
  const readIfValid = p => {
    try { const t = fs.readFileSync(p, 'utf8'); return isValid(t) ? t : null; } catch { return null; }
  };
  const backupFiles = () => {
    try { return fs.readdirSync(backups).filter(f => /^data-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse(); } catch { return []; }
  };

  /** -> { text: string|null, source: 'main'|'bak'|'daily:<file>'|null, recovered: boolean } */
  function load() {
    fs.mkdirSync(dir, { recursive: true });
    const exists = fs.existsSync(file);
    const main = readIfValid(file);
    if (main !== null) return { text: main, source: 'main', recovered: false };
    if (exists) {
      const aside = path.join(dir, `data.corrupt-${now()}.json`);
      try { fs.renameSync(file, aside); log('error', 'data.json illisible, conservé dans', aside); } catch (e) { log('error', 'mise de côté impossible', e); }
    }
    const candidates = [['bak', bak], ...backupFiles().map(f => [`daily:${f}`, path.join(backups, f)])];
    for (const [source, p] of candidates) {
      const t = readIfValid(p);
      if (t !== null) { log('warn', 'restauration depuis', source); return { text: t, source, recovered: exists }; }
    }
    return { text: null, source: null, recovered: false };
  }

  function rotate() {
    try {
      if (!fs.existsSync(file)) return;
      const t = now();
      let age = Infinity;
      try { age = t - fs.statSync(bak).mtimeMs; } catch { /* pas de .bak */ }
      if (age > ROLLING_MS) fs.copyFileSync(file, bak);
      fs.mkdirSync(backups, { recursive: true });
      const today = path.join(backups, `data-${dayStamp(t)}.json`);
      if (!fs.existsSync(today)) fs.copyFileSync(file, today);
      for (const old of backupFiles().slice(KEEP_DAILY)) fs.rmSync(path.join(backups, old), { force: true });
    } catch (e) { log('warn', 'rotation des sauvegardes impossible', e); }
  }

  function renameWithRetry(from, to) {
    for (let i = 0; ; i++) {
      try { fsx.renameSync(from, to); return; } catch (e) {
        if (!TRANSIENT.has(e.code) || i >= RENAME_WAITS.length) throw e;
        sleep(RENAME_WAITS[i]);
      }
    }
  }

  /** Lève une Error explicite en cas d'échec (l'appelant la renvoie au renderer). */
  function save(text) {
    if (typeof text !== 'string') throw new Error('Données invalides (type)');
    if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) throw new Error('Données trop volumineuses');
    if (!isValid(text)) throw new Error('Données invalides (JSON)');
    fs.mkdirSync(dir, { recursive: true });
    rotate();
    try {
      const fd = fsx.openSync(tmp, 'w');
      try { fsx.writeSync(fd, text); fsx.fsyncSync(fd); } finally { fsx.closeSync(fd); }
      renameWithRetry(tmp, file);
    } catch (e) {
      try { fs.rmSync(tmp, { force: true }); } catch { /* ignoré */ }
      if (e.code === 'ENOSPC') throw new Error('Disque plein : libérez de l’espace');
      if (TRANSIENT.has(e.code)) throw new Error('Fichier de données verrouillé par un autre programme (antivirus ?)');
      throw e;
    }
  }

  return { file, dir, load, save, isValid, MAX_BYTES };
}

module.exports = { createStorage, MAX_BYTES };
