'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  load: () => ipcRenderer.invoke('data:load'),
  save: text => ipcRenderer.invoke('data:save', text),
  applyWindow: s => ipcRenderer.send('win:apply', s),
  hide: () => ipcRenderer.send('win:hide'),
  quit: () => ipcRenderer.send('app:quit'),
  openExternal: url => ipcRenderer.send('shell:open', url),
  openData: () => ipcRenderer.send('shell:data'),
  exportFile: (name, content) => ipcRenderer.invoke('file:export', name, content),
  importFile: () => ipcRenderer.invoke('file:import'),
  onSettings: cb => ipcRenderer.on('settings:patch', (_e, p) => cb(p)),
  onQuick: cb => ipcRenderer.on('quick', () => cb())
});
