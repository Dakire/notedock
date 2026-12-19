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
const pause = ms => new Promise(r => setTimeout(r, ms));

const dayStamp = ms => new Date(ms).toISOString().slice(0, 10);
const KEEP_PRE = 5; // copies « avant restauration » conservées
const DAILY_RE = /^data-\d{4}-\d{2}-\d{2}\.json$/;
const PRE_RE = /^avant-restauration-\d{8}-\d{6}\.json$/;
const MIG_RE = /^avant-migration-v\d{1,4}-\d{8}-\d{6}\.json$/;
const KEEP_MIG = 3; // copies « avant migration » conservées
// Version du format en tête du fichier (« {"v":13, » : c'est ainsi que l'écrit le renderer) ; null si absente.
const versionOf = text => { const m = /^\s*\{\s*"v"\s*:\s*(\d{1,4})\s*[,}]/.exec(String(text).slice(0, 64)); return m ? Number(m[1]) : null; };
const preStamp = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

/**
 * Persistance JSON fiable :
 *  - écriture atomique (tmp + fsync + rename) : jamais de fichier à moitié écrit ;
 *  - refuse d'écrire du JSON invalide ;
 *  - sauvegardes : data.json.bak (glissante) + backups/data-YYYY-MM-DD.json (1/jour, 14 jours)
 *    + backups/avant-restauration-AAAAMMJJ-HHMMSS.json (5 dernières, faites avant chaque restauration)
 *    + backups/avant-migration-vN-AAAAMMJJ-HHMMSS.json (3 dernières : le fichier tel qu'il était avant le premier
 *      enregistrement dans un format plus récent, après une mise à jour) ;
 *  - à la lecture, un fichier corrompu est mis de côté (jamais supprimé) et on restaure la sauvegarde la plus récente valide.
 */
function createStorage(dir, { logger = null, now = Date.now, fsp = fs.promises, sleep = pause } = {}) {
  const file = path.join(dir, 'data.json');
  const tmp = file + '.tmp';
  const bak = file + '.bak';
  const backups = path.join(dir, 'backups');
  const log = (lvl, ...a) => logger && logger[lvl](...a);
  let queue = Promise.resolve();
  let diskVersion = null; // format de data.json tel que lu au démarrage (pour la copie avant migration)

  const isValid = text => {
    try { const v = JSON.parse(text); return v !== null && typeof v === 'object' && !Array.isArray(v); } catch { return false; }
  };
  const readIfValid = p => {
    try { const t = fs.readFileSync(p, 'utf8'); return isValid(t) ? t : null; } catch { return null; }
  };
  const backupFiles = () => {
    try { return fs.readdirSync(backups).filter(f => DAILY_RE.test(f)).sort().reverse(); } catch { return []; }
  };
  const preFiles = () => { try { return fs.readdirSync(backups).filter(f => PRE_RE.test(f)).sort().reverse(); } catch { return []; } };
  const migFiles = () => { try { return fs.readdirSync(backups).filter(f => MIG_RE.test(f)).sort().reverse(); } catch { return []; } };
  const statOf = async p => { try { const s = await fsp.stat(p); return { size: s.size, mtime: s.mtimeMs }; } catch { return null; } };

  /**
   * État des données pour les paramètres : fichier, taille, dernière écriture, sauvegardes disponibles
   * (quotidiennes, copie glissante « .bak », copies faites avant une restauration). Rien d'autre n'est listé.
   */
  async function info() {
    const main = await statOf(file);
    const items = [];
    const add = async (name, kind, p) => { const s = await statOf(p); if (s) items.push({ name, kind, ...s }); };
    for (const f of backupFiles()) await add(f, 'daily', path.join(backups, f));
    await add('data.json.bak', 'rolling', bak);
    for (const f of preFiles()) await add(f, 'pre', path.join(backups, f));
    for (const f of migFiles()) await add(f, 'migration', path.join(backups, f));
    items.sort((a, b) => b.mtime - a.mtime);
    return { file, size: main ? main.size : 0, saved: main ? main.mtime : 0, items };
  }

  /**
   * Pièces jointes citées par les sauvegardes gardées (quotidiennes, .bak, avant restauration / migration) : le ménage
   * des orphelins ne doit pas effacer ce qu'une restauration ferait réapparaître. Une pièce jointe a pour identifiant
   * son empreinte SHA-256 (64 hexadécimaux) ; les autres identifiants (notes, tâches) n'ont jamais cette forme.
   */
  async function attachmentsInBackups() {
    const ids = new Set();
    const paths = [...backupFiles(), ...preFiles(), ...migFiles()].map(f => path.join(backups, f)).concat(bak);
    for (const p of paths) {
      try {
        const s = await statOf(p);
        if (!s || s.size > MAX_BYTES) continue;
        for (const m of (await fsp.readFile(p, 'utf8')).matchAll(/"id"\s*:\s*"([0-9a-f]{64})"/g)) ids.add(m[1]);
      } catch { /* sauvegarde illisible : ignorée */ }
    }
    return [...ids];
  }

  /** Chemin d'une sauvegarde à partir de son NOM seul (motifs stricts : jamais un chemin arbitraire). */
  const backupPath = name => {
    if (typeof name !== 'string') return null;
    if (name === 'data.json.bak') return bak;
    if (DAILY_RE.test(name) || PRE_RE.test(name) || MIG_RE.test(name)) return path.join(backups, name);
    return null;
  };

  /**
   * Lit une sauvegarde pour la restaurer. Copie d'abord le data.json actuel (backups/avant-restauration-….json),
   * pour pouvoir revenir en arrière même après avoir quitté l'application. Rejette si le fichier est invalide.
   */
  async function readBackup(name) {
    const p = backupPath(name);
    if (!p) throw new Error('Sauvegarde inconnue');
    const s = await statOf(p);
    if (!s) throw new Error('Sauvegarde introuvable');
    if (s.size > MAX_BYTES) throw new Error('Sauvegarde trop volumineuse');
    const text = await fsp.readFile(p, 'utf8');
    if (!isValid(text)) throw new Error('Sauvegarde illisible');
    await queue; // aucune écriture en cours pendant la copie
    await fsp.mkdir(backups, { recursive: true });
    try { await fsp.copyFile(file, path.join(backups, `avant-restauration-${preStamp(now())}.json`)); } catch (e) { if (e.code !== 'ENOENT') throw new Error('Copie de l’état actuel impossible : restauration annulée'); }
    for (const old of preFiles().slice(KEEP_PRE)) await fsp.rm(path.join(backups, old), { force: true });
    return text;
  }

  /**
   * Texte de data.json, ou null s'il n'existe pas. Un verrou passager (antivirus, indexeur, synchro cloud) est réessayé
   * brièvement ; s'il persiste, on JETTE : un fichier qu'on ne peut pas lire n'est pas un fichier corrompu (le mettre
   * de côté et repartir d'une sauvegarde perdrait les dernières modifications, ou pire, l'écraser).
   */
  function readMain() {
    for (let i = 0; ; i++) {
      try { return fs.readFileSync(file, 'utf8'); } catch (e) {
        if (e.code === 'ENOENT') return null;
        if (!TRANSIENT.has(e.code) || i >= RENAME_WAITS.length) throw new Error(`Fichier de données inaccessible (${e.code || e.message})`);
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, RENAME_WAITS[i]); // lecture de démarrage : attente synchrone courte
      }
    }
  }

  /**
   * -> { text: string|null, source: 'main'|'bak'|'daily:<file>'|null, recovered: boolean }
   * Jette si data.json existe mais ne peut être ni lu ni mis de côté : l'appelant doit alors passer en lecture seule.
   */
  function load() {
    fs.mkdirSync(dir, { recursive: true });
    const raw = readMain();
    const exists = raw !== null;
    if (exists && isValid(raw)) { diskVersion = versionOf(raw); return { text: raw, source: 'main', recovered: false }; }
    if (exists) {
      const aside = path.join(dir, `data.corrupt-${now()}.json`);
      try { fs.renameSync(file, aside); } catch (e) {
        // Le renommage peut échouer (fichier tenu par un autre programme) : une COPIE suffit à le conserver. Sans
        // copie possible, on s'arrête là plutôt que de restaurer une sauvegarde qui finirait par l'écraser.
        try { fs.copyFileSync(file, aside); } catch { throw new Error(`data.json illisible et impossible à mettre de côté (${e.code || e.message})`); }
      }
      log('error', 'data.json illisible, conservé dans', aside);
    }
    const candidates = [['bak', bak], ...backupFiles().map(f => [`daily:${f}`, path.join(backups, f)])];
    for (const [source, p] of candidates) {
      const t = readIfValid(p);
      if (t !== null) { log('warn', 'restauration depuis', source); return { text: t, source, recovered: exists }; }
    }
    return { text: null, source: null, recovered: false };
  }

  async function rotate() {
    try {
      const t = now();
      let age = Infinity;
      try { age = t - (await fsp.stat(bak)).mtimeMs; } catch { /* pas de .bak */ }
      if (age > ROLLING_MS) await fsp.copyFile(file, bak);
      await fsp.mkdir(backups, { recursive: true });
      const today = path.join(backups, `data-${dayStamp(t)}.json`);
      try { await fsp.copyFile(file, today, fs.constants.COPYFILE_EXCL); } catch (e) { if (e.code !== 'EEXIST') throw e; }
      for (const old of backupFiles().slice(KEEP_DAILY)) await fsp.rm(path.join(backups, old), { force: true });
    } catch (e) { if (e.code !== 'ENOENT') log('warn', 'rotation des sauvegardes impossible', e); }
  }

  async function renameWithRetry(from, to) {
    for (let i = 0; ; i++) {
      try { await fsp.rename(from, to); return; } catch (e) {
        if (!TRANSIENT.has(e.code) || i >= RENAME_WAITS.length) throw e;
        await sleep(RENAME_WAITS[i]);
      }
    }
  }

  /**
   * Premier enregistrement dans un format plus récent que celui lu au démarrage (mise à jour de l'application) :
   * copie du fichier d'origine, intacte, avant qu'il soit remplacé. Les copies quotidienne et glissante ne suffisent
   * pas : la première peut dater du matin, la seconde est réécrite 10 minutes plus tard.
   */
  async function keepBeforeMigration(text) {
    const next = versionOf(text);
    if (diskVersion === null || next === null || next <= diskVersion) return;
    await fsp.mkdir(backups, { recursive: true });
    try {
      await fsp.copyFile(file, path.join(backups, `avant-migration-v${diskVersion}-${preStamp(now())}.json`));
      for (const old of migFiles().slice(KEEP_MIG)) await fsp.rm(path.join(backups, old), { force: true });
    } catch (e) {
      // Sans copie possible, on enregistre quand même (bloquer toutes les écritures serait pire) ; restent les
      // sauvegardes quotidiennes.
      if (e.code !== 'ENOENT') log('warn', 'copie avant migration impossible', e);
    }
    diskVersion = next;
  }

  async function write(text) {
    await fsp.mkdir(dir, { recursive: true });
    await keepBeforeMigration(text);
    await rotate();
    try {
      const fh = await fsp.open(tmp, 'w');
      try { await fh.writeFile(text, 'utf8'); await fh.sync(); } finally { await fh.close(); }
      await renameWithRetry(tmp, file);
    } catch (e) {
      try { await fs.promises.rm(tmp, { force: true }); } catch { /* ignoré */ }
      if (e.code === 'ENOSPC') throw new Error('Disque plein : libérez de l’espace');
      if (TRANSIENT.has(e.code)) throw new Error('Fichier de données verrouillé par un autre programme (antivirus ?)');
      throw e;
    }
  }

  /**
   * Écrit sans bloquer le processus principal (disque, fsync, antivirus : jusqu'à ~150 ms sur un gros fichier).
   * Les écritures sont sérialisées : une seule à la fois, dans l'ordre d'appel (jamais deux renommages croisés).
   * Rejette avec une Error explicite (l'appelant la renvoie au renderer). La validation reste synchrone et immédiate.
   */
  function save(text) {
    if (typeof text !== 'string') return Promise.reject(new Error('Données invalides (type)'));
    if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) return Promise.reject(new Error('Données trop volumineuses'));
    if (!isValid(text)) return Promise.reject(new Error('Données invalides (JSON)'));
    const run = queue.then(() => write(text));
    queue = run.catch(() => {}); // un échec ne bloque pas les écritures suivantes
    return run;
  }

  return { file, dir, load, save, isValid, info, readBackup, attachmentsInBackups, MAX_BYTES };
}

module.exports = { createStorage, MAX_BYTES };
