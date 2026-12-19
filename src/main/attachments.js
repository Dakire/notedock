'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/**
 * Pièces jointes : fichiers stockés localement, nommés par leur empreinte SHA-256 (dédoublonnage), dans `<données>/attachments/`.
 * Seules des extensions de documents/images courants sont acceptées (jamais d'exécutable) ; les images sont vérifiées
 * par leurs premiers octets. Ouvrir un fichier ne passe que par un identifiant déjà validé (64 hexadécimaux).
 */
const MAX_FILE = 10 * 1024 * 1024;
const MAX_TOTAL = 1024 * 1024 * 1024;
const IMAGES = ['png', 'jpg', 'jpeg', 'gif', 'webp'];
const DOCS = ['pdf', 'txt', 'md', 'csv', 'json', 'zip', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'];
const ALLOWED = [...IMAGES, ...DOCS];
const ID = /^[0-9a-f]{64}$/;

function sniffImage(buf, ext) {
  const h = (...b) => b.every((v, i) => buf[i] === v);
  if (ext === 'png') return h(0x89, 0x50, 0x4e, 0x47);
  if (ext === 'jpg' || ext === 'jpeg') return h(0xff, 0xd8, 0xff);
  if (ext === 'gif') return buf.slice(0, 3).toString('latin1') === 'GIF';
  if (ext === 'webp') return buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP';
  return true;
}
const noCtl = str => Array.from(str, c => (c.charCodeAt(0) < 32 ? '_' : c)).join('');
const cleanName = n => noCtl(path.basename(String(n || 'fichier'))).replace(/[<>:"/\\|?*]+/g, '_').trim().slice(0, 120) || 'fichier';
const extOf = n => path.extname(n).slice(1).toLowerCase();

function createAttachments({ dir, nativeImage, shell, logger }) {
  const root = path.join(dir, 'attachments');
  const fileOf = id => {
    if (!ID.test(id)) throw new Error('Identifiant invalide');
    let names = [];
    try { names = fs.readdirSync(root); } catch { /* pas encore créé */ }
    const f = names.find(x => x.startsWith(`${id}.`));
    if (!f) throw new Error('Fichier introuvable : il a été supprimé du dossier « attachments ». Retirez-le de la fiche.');
    return path.join(root, f);
  };
  const totalSize = () => { try { return fs.readdirSync(root).reduce((s, f) => s + fs.statSync(path.join(root, f)).size, 0); } catch { return 0; } };

  return {
    MAX_FILE, ALLOWED, IMAGES,
    /** Enregistre un fichier. Renvoie la référence {id, name, size, ext}. */
    add(name, buf) {
      if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
      const clean = cleanName(name), ext = extOf(clean);
      if (!ALLOWED.includes(ext)) throw new Error(`Type de fichier non pris en charge (.${ext || '?'})`);
      if (buf.length === 0) throw new Error('Fichier vide');
      if (buf.length > MAX_FILE) throw new Error('Fichier trop volumineux (10 Mo maximum)');
      if (IMAGES.includes(ext) && !sniffImage(buf, ext)) throw new Error('Le contenu ne correspond pas à une image');
      const id = crypto.createHash('sha256').update(buf).digest('hex');
      fs.mkdirSync(root, { recursive: true });
      const target = path.join(root, `${id}.${ext === 'jpeg' ? 'jpg' : ext}`);
      const created = !fs.existsSync(target);
      if (created) {
        if (totalSize() + buf.length > MAX_TOTAL) throw new Error('Espace des pièces jointes plein (1 Go)');
        const tmp = `${target}.tmp`;
        fs.writeFileSync(tmp, buf, { mode: 0o600 }); fs.renameSync(tmp, target);
      }
      // created : le fichier n'existait pas avant (un import refusé peut alors le retirer, voir discard)
      return { id, name: clean, size: buf.length, ext: ext === 'jpeg' ? 'jpg' : ext, created };
    },
    /** Vignette d'une image (data URL PNG, 160 px max). */
    thumb(id) {
      const p = fileOf(id), ext = extOf(p);
      if (!IMAGES.includes(ext)) throw new Error('Pas une image');
      const img = nativeImage.createFromPath(p);
      if (img.isEmpty()) throw new Error('Image illisible');
      const { width } = img.getSize();
      return (width > 160 ? img.resize({ width: 160, quality: 'good' }) : img).toDataURL();
    },
    /** Image complète (data URL), pour l'aperçu. */
    image(id) {
      const p = fileOf(id), ext = extOf(p);
      if (!IMAGES.includes(ext)) throw new Error('Pas une image');
      return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${fs.readFileSync(p).toString('base64')}`;
    },
    /** Ouvre avec l'application du système (seulement les extensions autorisées, donc jamais un exécutable). */
    async open(id) {
      const p = fileOf(id);
      if (!ALLOWED.includes(extOf(p))) throw new Error('Type non autorisé');
      const err = await shell.openPath(p);
      if (err) throw new Error(err);
    },
    reveal(id) { shell.showItemInFolder(fileOf(id)); },
    /** Fichiers à exporter : { files: [{ name: '<id>.<ext>', data }], missing } (identifiants invalides ignorés). */
    async collect(ids) {
      const want = new Set((Array.isArray(ids) ? ids : []).filter(x => typeof x === 'string' && ID.test(x)));
      let names = [];
      try { names = await fs.promises.readdir(root); } catch { /* aucun fichier */ }
      const files = [];
      for (const f of names) {
        const [id, ext] = f.split('.');
        if (!want.has(id) || !ALLOWED.includes(ext) || f !== `${id}.${ext}`) continue;
        want.delete(id);
        files.push({ name: f, data: await fs.promises.readFile(path.join(root, f)) });
      }
      return { files, missing: want.size };
    },
    /** Supprime tout de suite les fichiers `ids` (identifiants valides) que `referenced` ne cite pas ; jamais d'erreur. */
    discard(ids, referenced = []) {
      if (!Array.isArray(ids) || !Array.isArray(referenced)) return 0;
      const drop = new Set(ids.filter(x => typeof x === 'string' && ID.test(x)));
      for (const x of referenced) drop.delete(x);
      if (!drop.size) return 0;
      let removed = 0, names = [];
      try { names = fs.readdirSync(root); } catch { return 0; }
      for (const f of names) {
        if (!drop.has(f.split('.')[0]) || f.endsWith('.tmp')) continue;
        try { fs.unlinkSync(path.join(root, f)); removed++; } catch (e) { if (logger) logger.warn('retrait pièce jointe', e); }
      }
      return removed;
    },
    /** Supprime les fichiers non référencés et plus vieux que `graceMs` (le temps qu'une référence soit enregistrée). */
    gc(referenced, graceMs = 7 * 24 * 3600 * 1000, now = Date.now()) {
      if (!Array.isArray(referenced)) return 0; // liste invalide : on ne supprime rien
      const keep = new Set(referenced.filter(x => typeof x === 'string' && ID.test(x)));
      let removed = 0;
      let names = [];
      try { names = fs.readdirSync(root); } catch { return 0; }
      for (const f of names) {
        const id = f.split('.')[0];
        if (!ID.test(id) || keep.has(id)) continue;
        try {
          const p = path.join(root, f);
          if (now - fs.statSync(p).mtimeMs > graceMs) { fs.unlinkSync(p); removed++; }
        } catch (e) { if (logger) logger.warn('gc pièce jointe', e); }
      }
      return removed;
    }
  };
}

module.exports = { createAttachments, ALLOWED, IMAGES, MAX_FILE };
