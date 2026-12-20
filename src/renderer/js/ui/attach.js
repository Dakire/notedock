import { esc, errMsg } from '../core/util.js';
import { ico } from './icons.js';
import { $$ } from './dom.js';
import { t as tr } from '../i18n/index.js';

/** Pièces jointes côté page : vignettes chargées à la demande (cache borné), liste dans les fiches. */
const cache = new Map(), pending = new Set();
const CACHE_MAX = 120;
const isImg = f => ['png', 'jpg', 'gif', 'webp'].includes(f.ext);
export const fmtSize = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : n >= 1024 ? `${Math.round(n / 1024)} Ko` : `${n} o`);
const api = () => window.api && window.api.attach;
const BLANK = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E';

export function hydrateThumbs(root = document) {
  for (const img of $$('img[data-th]', root)) {
    const id = img.dataset.th;
    if (cache.has(id)) { if (img.getAttribute('src') !== cache.get(id)) img.src = cache.get(id); continue; }
    if (pending.has(id) || !api()) continue;
    pending.add(id);
    api().thumb(id).then(url => {
      cache.set(id, url);
      if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    }).catch(() => { cache.set(id, BLANK); }).finally(() => { pending.delete(id); hydrateThumbs(); });
  }
}

export const thumbHtml = f => `<img class="th" data-th="${f.id}" alt="" draggable="false">`;
export const firstImage = o => (o.files || []).find(isImg);

export function attachHtml(o) {
  const rows = (o.files || []).map(f => `<div class="contact att"><span class="aico">${isImg(f) ? thumbHtml(f) : '📄'}</span><span class="cinfo"><b>${esc(f.name)}</b><small>${fmtSize(f.size)}</small></span>
    ${isImg(f) ? `<button class="btn" data-at="view" data-id="${f.id}">${tr('Aperçu')}</button>` : ''}<button class="btn" data-at="open" data-id="${f.id}">${tr('Ouvrir')}</button>
    <button class="ib danger" data-at="rm" data-id="${f.id}" title="${tr('Retirer')}" aria-label="${tr('Retirer la pièce jointe')}">${ico('x')}</button></div><div class="prev" data-prev="${f.id}"></div>`).join('');
  return `${rows}<div class="row wrap"><button class="btn" data-at="add"${(o.files || []).length >= 20 ? ' disabled' : ''}>${tr('＋ Ajouter un fichier…')}</button><span class="note-line">${tr('ou collez / glissez une image ici · 10 Mo max · stockées localement, non synchronisées')}</span></div><p class="note-line" id="aErr" role="alert"></p>`;
}

export const lockedAttachNote = () => `<p class="note-line">${tr('Les pièces jointes ne sont pas disponibles sur une note chiffrée (elles ne seraient pas protégées).')}</p>`;

/** Identifiants référencés par l'état (pour le ménage des fichiers orphelins). */
/**
 * Fin d'un import de sauvegarde .zip : refusé (ou illisible) -> le processus principal retire tout de suite les pièces
 * jointes que l'import vient d'ajouter, sauf celles que `current` (état actuel) cite ; accepté -> rien à retirer.
 */
export function importDone(kept, current) {
  const a = api();
  if (!a || !a.importKept) return;
  (kept ? a.importKept() : a.importRefused(current ? referencedIds(current) : [])).catch(() => {});
}
export const referencedIds = st => [...new Set([...st.notes, ...st.tasks, ...st.trash.map(e => e.item)].flatMap(o => (o.files || []).map(f => f.id)))];

export function wireAttach(box, find, edit, repaint) {
  const err = m => { const e = box.querySelector('#aErr'); if (e) e.textContent = m; };
  const clean = errMsg;
  const addRefs = refs => { edit(o => { o.files = o.files || []; for (const r of refs) if (o.files.length < 20 && !o.files.some(x => x.id === r.id)) o.files.push(r); }); repaint(); };
  async function addFiles(list) {
    const errors = [], refs = [];
    for (const f of [...list].slice(0, 20)) {
      try { refs.push(await api().add(f.name || 'image.png', new Uint8Array(await f.arrayBuffer()))); } catch (e) { errors.push(`${f.name || 'image'} : ${clean(e)}`); }
    }
    if (refs.length) addRefs(refs);
    if (errors.length) err(errors.join(' · '));
  }
  box.addEventListener('click', async e => {
    const b = e.target.closest('[data-at]'); if (!b) return;
    const act = b.dataset.at, id = b.dataset.id;
    try {
      if (act === 'add') { const r = await api().pick(); if (r.added.length) addRefs(r.added); if (r.errors.length) err(r.errors.join(' · ')); }
      else if (act === 'rm') { edit(o => { o.files = (o.files || []).filter(x => x.id !== id); }); repaint(); }
      else if (act === 'open') await api().open(id);
      else if (act === 'view') {
        const slot = box.querySelector(`[data-prev="${id}"]`);
        if (slot.firstChild) slot.innerHTML = ''; else { const img = document.createElement('img'); img.className = 'big'; img.alt = ''; img.src = await api().image(id); slot.appendChild(img); }
      }
    } catch (x) { err(clean(x)); }
  });
  const sheet = box.closest('.sheet');
  sheet.addEventListener('paste', e => {
    const files = [...(e.clipboardData ? e.clipboardData.files : [])];
    if (files.length) { e.preventDefault(); addFiles(files); }
  });
  sheet.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  sheet.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files); } });
}
