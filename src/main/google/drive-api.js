'use strict';
const crypto = require('crypto');
const { createHttp } = require('./http');

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER = 'application/vnd.google-apps.folder';
const FIELDS = 'id,name,modifiedTime,md5Checksum,appProperties,mimeType,trashed';
const ID = /^[\w-]{1,200}$/;
const MAX_CONTENT = 2 * 1024 * 1024;

/** Dossier « NoteDock » à la racine de Mon Drive + un fichier Markdown par note (portée drive.file : seuls nos fichiers sont visibles). */
function createDriveApi({ fetch = globalThis.fetch, getToken, base = API, upload = UPLOAD, wait, retries, folderName = 'NoteDock' }) {
  const call = createHttp({ fetch, getToken, base, wait, retries, label: 'Google Drive' });
  const id = v => { if (typeof v !== 'string' || !ID.test(v)) throw new Error('Identifiant invalide'); return v; };
  const name = v => { const s = Array.from(String(v ?? ''), c => (c.charCodeAt(0) < 32 ? ' ' : c)).join('').slice(0, 200).trim(); if (!s) throw new Error('Nom invalide'); return s; };
  const content = v => { if (typeof v !== 'string' || v.length > MAX_CONTENT) throw new Error('Contenu invalide'); return v; };

  function multipart(meta, text) {
    const boundary = `nd${crypto.randomBytes(12).toString('hex')}`;
    return {
      contentType: `multipart/related; boundary=${boundary}`,
      rawBody: `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\ncontent-type: text/markdown; charset=UTF-8\r\n\r\n${text}\r\n--${boundary}--`
    };
  }

  const api = {
    /** Trouve (ou crée) le dossier. `created` = vrai s'il vient d'être créé : le moteur ne supprime alors rien localement. */
    async folder() {
      const q = `name = '${folderName}' and mimeType = '${FOLDER}' and 'root' in parents and trashed = false`;
      const j = await call('GET', '/files', { query: { q, fields: 'files(id,createdTime)', orderBy: 'createdTime', pageSize: '10' } });
      if (j && j.files && j.files[0]) return { id: j.files[0].id, created: false };
      const f = await call('POST', '/files', { query: { fields: 'id' }, body: { name: folderName, mimeType: FOLDER, parents: ['root'] } });
      return { id: f.id, created: true };
    },
    async list(folderId) {
      const out = [];
      let token = null;
      do {
        const j = await call('GET', '/files', { query: { q: `'${id(folderId)}' in parents and trashed = false`, fields: `nextPageToken,files(${FIELDS})`, pageSize: '200', ...(token ? { pageToken: token } : {}) } });
        out.push(...((j && j.files) || []).filter(f => !String(f.mimeType || '').startsWith('application/vnd.google-apps')));
        token = j && j.nextPageToken;
      } while (token);
      return out;
    },
    get: fileId => call('GET', `/files/${id(fileId)}`, { query: { alt: 'media' }, text: true }),
    create(folderId, { name: n, content: c, nd }) {
      const meta = { name: name(n), parents: [id(folderId)], mimeType: 'text/markdown', ...(typeof nd === 'string' && ID.test(nd) ? { appProperties: { nd } } : {}) };
      return call('POST', `${upload}/files`, { query: { uploadType: 'multipart', fields: FIELDS }, ...multipart(meta, content(c)) });
    },
    update(fileId, { name: n, content: c }) {
      return call('PATCH', `${upload}/files/${id(fileId)}`, { query: { uploadType: 'multipart', fields: FIELDS }, ...multipart({ name: name(n) }, content(c)) });
    },
    async trash(fileId) { await call('PATCH', `/files/${id(fileId)}`, { query: { fields: 'id' }, body: { trashed: true } }); }
  };
  // Toute opération renvoie une promesse, y compris quand la validation des arguments échoue.
  return Object.fromEntries(Object.entries(api).map(([k, fn]) => [k, async (...a) => fn(...a)]));
}

const DRIVE_OPS = ['folder', 'list', 'get', 'create', 'update', 'trash'];
module.exports = { createDriveApi, DRIVE_OPS };
