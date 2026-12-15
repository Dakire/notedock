'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// Surface exposée à un post-it : bien plus réduite que celle de la page principale (aucune lecture/écriture de
// fichier, aucun accès Google, aucun chiffrement). La note concernée est déduite de la fenêtre côté main.
const sub = (channel, cb) => {
  const h = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

contextBridge.exposeInMainWorld('sticky', Object.freeze({
  ready: () => ipcRenderer.send('sticky:ready'),
  edit: (title, body) => ipcRenderer.send('sticky:edit', { title, body }),
  done: () => ipcRenderer.send('sticky:done'),
  setColor: color => ipcRenderer.send('sticky:color', color),
  setTop: top => ipcRenderer.send('sticky:top', !!top),
  openInApp: () => ipcRenderer.send('sticky:open-main'),
  close: () => ipcRenderer.send('sticky:close'),
  onNote: cb => sub('sticky:note', cb),
  onTop: cb => sub('sticky:top', cb)
}));
