import * as store from '../store.js';
import { uid, now, errMsg as cleanErr } from '../core/util.js';
import { COLORS, loadState } from '../core/schema.js';
import { topOrder } from '../core/order.js';
import { importKeep } from '../core/keep.js';
import { fileKind, jsonKind, noteFromText, dropSummary, DROP_MAX_FILES, DROP_LIMITS } from '../core/dropfile.js';
import { DRAG_TYPE } from './reorder.js';
import { ui } from './ui.js';
import { $ } from './dom.js';
import { toast } from './toast.js';
import { importDone } from './attach.js';
import { t as tr, tn } from '../i18n/index.js';

/*
 * Fichiers déposés sur le panneau (ou choisis par « Importer des fichiers… », équivalent clavier) :
 *  - .md / .markdown / .txt -> une note par fichier ;
 *  - .json Google Keep, ou .zip Takeout -> import Keep (doublons évités) ;
 *  - .json ou .zip de sauvegarde NoteDock -> import avec confirmation et résumé (remplace le contenu, annulable).
 * Le contenu est lu dans la page (aucun chemin) ; une archive .zip est ouverte par le processus principal à partir
 * de ses octets (canal file:drop-zip). Pas de calque si une fiche est ouverte : la fiche d'une note gère elle-même
 * le dépôt de pièces jointes.
 */
const hasFiles = e => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files') && ![...e.dataTransfer.types].includes(DRAG_TYPE);
const canDrop = e => hasFiles(e) && !ui.sheet && !ui.dragging && !store.isReadOnly();

function overlay() {
  let o = $('#filedrop');
  if (!o) {
    o = document.createElement('div');
    o.id = 'filedrop'; o.hidden = true; o.setAttribute('aria-hidden', 'true');
    o.innerHTML = `<div class="fd-box"><b>${tr('Déposez pour importer')}</b><span>${tr('.md, .txt : une note par fichier')}</span><span>${tr('.json, .zip : Google Keep ou sauvegarde NoteDock')}</span></div>`;
    document.body.append(o);
  }
  return o;
}
const show = on => { overlay().hidden = !on; };

export function initFileDrop(api) {
  document.addEventListener('dragenter', e => { if (canDrop(e)) { e.preventDefault(); show(true); } });
  document.addEventListener('dragover', e => { if (canDrop(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; show(true); } });
  // Sortie de la fenêtre : relatedTarget nul (les passages d'un élément à l'autre ne masquent pas le calque).
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) show(false); });
  document.addEventListener('drop', e => {
    show(false);
    if (!canDrop(e) || e.defaultPrevented) return;
    e.preventDefault();
    importFiles(api, [...e.dataTransfer.files]);
  });
}

/** Bouton « Importer des fichiers… » : sélecteur de fichiers du système (la page ne reçoit que les fichiers choisis). */
export function pickFiles(api) {
  const input = document.createElement('input');
  input.type = 'file'; input.multiple = true; input.accept = '.md,.markdown,.txt,.json,.zip'; input.hidden = true;
  input.addEventListener('change', () => { const f = [...input.files]; input.remove(); if (f.length) importFiles(api, f); });
  document.body.append(input);
  input.click();
}

/** Lit, classe et importe. Une sauvegarde NoteDock est traitée seule (elle remplace tout le contenu). */
export async function importFiles(api, files) {
  if (store.isReadOnly()) return toast.show(tr('Lecture seule : import impossible'));
  if (files.length > DROP_MAX_FILES) return toast.show(tr('Trop de fichiers ({n} au maximum à la fois)', { n: DROP_MAX_FILES }));
  const texts = [], keep = [], backups = [];
  let ignored = 0;
  for (const f of files) {
    const kind = fileKind(f.name);
    try {
      if (!kind || f.size > DROP_LIMITS[kind]) { ignored++; continue; }
      if (kind === 'text') texts.push(noteFromText(f.name, await f.text()));
      else if (kind === 'json') {
        const t = await f.text(), k = jsonKind(t);
        if (k === 'backup') backups.push({ name: f.name, text: t });
        else if (k === 'keep') keep.push(t);
        else ignored++;
      } else {
        if (!api.dropZip) { ignored++; continue; }
        const z = await api.dropZip(new Uint8Array(await f.arrayBuffer()));
        if (z.data !== null) backups.push({ name: f.name, text: z.data, files: z.files, failed: z.failed });
        else if (z.keep.length) keep.push(...z.keep);
        else ignored++;
      }
    } catch (e) { console.error('Import de fichier :', cleanErr(e)); ignored++; }
  }
  if (backups.length) return importBackup(backups[0], files.length - 1);
  if (!texts.length && !keep.length) return toast.show(ignored ? tr('Aucun fichier reconnu ({detail}) : .md, .txt, .json, .zip', { detail: dropSummary({ ignored }) }) : tr('Rien à importer'));
  const st = store.get();
  const k = keep.length ? importKeep(keep, st.notes) : { notes: [], skipped: 0 };
  let top = topOrder(st.notes);
  const created = texts.map(t => ({ id: uid(), title: t.title, body: t.body, color: COLORS[0], pinned: false, archived: false, tags: [], order: top--, created: now(), updated: now() }));
  const e = (created.length || k.notes.length) ? store.record(tr('Importer des fichiers'), s => { s.notes.push(...created, ...k.notes); }) : null;
  if (created.length || k.notes.length) { ui.tab = ui.tab === 'tasks' ? 'notes' : ui.tab; ui.archive = false; store.emit(); }
  toast.show(dropSummary({ notes: created.length, keep: k.notes.length, keepSkipped: k.skipped, ignored, truncated: texts.filter(t => t.truncated).length }), { undo: e });
}

function importBackup(b, others) {
  let r;
  try { r = loadState(b.text); } catch { importDone(false, store.get()); return toast.show(tr('« {nom} » : sauvegarde illisible', { nom: b.name })); }
  if (r.newer) { importDone(false, store.get()); return toast.show(tr('Sauvegarde créée par une version plus récente de NoteDock')); }
  const s = r.state;
  const extra = b.files ? `\n${tn(b.files, '{n} pièce jointe incluse.', '{n} pièces jointes incluses.')}` : '';
  const ignored = others > 0 ? `\n${tn(others, '({n} autre fichier ignoré : une sauvegarde s’importe seule.)', '({n} autres fichiers ignorés : une sauvegarde s’importe seule.)')}` : '';
  const content = [tn(s.notes.length, '{n} note', '{n} notes'), tn(s.tasks.length, '{n} tâche', '{n} tâches'), tn(s.projects.length, '{n} projet', '{n} projets')].join(', ');
  if (!window.confirm(`${tr('Importer la sauvegarde « {nom} » ?', { nom: b.name })}\n${content}.${extra}\n${tr('Elle remplace le contenu actuel (vos réglages sont gardés) ; vous pourrez annuler juste après.')}${ignored}`)) return importDone(false, store.get());
  importDone(true);
  const e = store.replaceContent(s, tr('Import de sauvegarde'));
  toast.show(`${tr('Sauvegarde importée : {contenu}', { contenu: `${tn(s.notes.length, '{n} note', '{n} notes')}, ${tn(s.tasks.length, '{n} tâche', '{n} tâches')}` })}${b.failed ? ` · ${tn(b.failed, '{n} pièce jointe refusée', '{n} pièces jointes refusées')}` : ''}`, { undo: e });
}
