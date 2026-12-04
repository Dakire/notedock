'use strict';
const fs = require('fs');
const path = require('path');

const MAX_BYTES = 64 * 1024 * 1024;
const ROLLING_MS = 10 * 60 * 1000; // une copie "précédente" au plus toutes les 10 min
const KEEP_DAILY = 14;

const dayStamp = ms => new Date(ms).toISOString().slice(0, 10);

/**
 * Persistance JSON fiable :
 *  - écriture atomique (tmp + fsync + rename) : jamais de fichier à moitié écrit ;
 *  - refuse d'écrire du JSON invalide ;
 *  - sauvegardes : data.json.bak (glissante) + backups/data-YYYY-MM-DD.json (1/jour, 14 jours) ;
 *  - à la lecture, un fichier corrompu est mis de côté (jamais supprimé) et on restaure la sauvegarde la plus récente valide.
 */
function createStorage(dir, { logger = null, now = Date.now } = {}) {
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

  /** Lève une Error explicite en cas d'échec (l'appelant la renvoie au renderer). */
  function save(text) {
    if (typeof text !== 'string') throw new Error('Données invalides (type)');
    if (text.length > MAX_BYTES) throw new Error('Données trop volumineuses');
    if (!isValid(text)) throw new Error('Données invalides (JSON)');
    fs.mkdirSync(dir, { recursive: true });
    rotate();
    const fd = fs.openSync(tmp, 'w');
    try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  }

  return { file, dir, load, save, isValid, MAX_BYTES };
}

module.exports = { createStorage, MAX_BYTES };
