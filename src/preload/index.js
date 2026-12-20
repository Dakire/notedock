'use strict';
const { contextBridge, ipcRenderer, webFrame } = require('electron');

// Surface minimale exposée à la page. Aucun accès Node, aucun canal générique.
const sub = (channel, cb) => {
  const h = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

contextBridge.exposeInMainWorld('api', Object.freeze({
  load: () => ipcRenderer.invoke('data:load'),
  save: text => ipcRenderer.invoke('data:save', text),
  info: () => ipcRenderer.invoke('app:info'),
  setZoom: f => { if (Number.isFinite(f)) webFrame.setZoomFactor(Math.min(1.5, Math.max(0.7, f))); },
  applyWindow: s => ipcRenderer.send('win:apply', s),
  grip: phase => ipcRenderer.send('win:grip', phase),
  nextDisplay: () => ipcRenderer.invoke('win:next-display'),
  syncSettings: s => ipcRenderer.send('settings:sync', s),
  setLogin: on => ipcRenderer.send('login:set', !!on),
  dockChanged: () => ipcRenderer.send('dock:changed'),
  hide: () => ipcRenderer.send('win:hide'),
  quit: () => ipcRenderer.send('app:quit'),
  flushed: () => ipcRenderer.send('app:flushed'),
  attach: Object.freeze({
    add: (name, bytes) => ipcRenderer.invoke('attach:add', name, bytes), pick: () => ipcRenderer.invoke('attach:pick'),
    thumb: id => ipcRenderer.invoke('attach:thumb', id), image: id => ipcRenderer.invoke('attach:image', id),
    open: id => ipcRenderer.invoke('attach:open', id), reveal: id => ipcRenderer.invoke('attach:reveal', id), gc: ids => ipcRenderer.invoke('attach:gc', ids),
    importRefused: referenced => ipcRenderer.invoke('attach:import-refused', referenced), importKept: () => ipcRenderer.invoke('attach:import-kept')
  }),
  sticky: Object.freeze({
    open: (id, opts) => ipcRenderer.send('stickies:open', id, opts),
    drop: (id, opts) => ipcRenderer.send('stickies:drop', id, opts),
    push: (id, note) => ipcRenderer.send('stickies:push', id, note),
    close: id => ipcRenderer.send('stickies:close', id),
    onEvent: cb => sub('stickies:event', cb)
  }),
  vault: Object.freeze({ encrypt: (pw, text) => ipcRenderer.invoke('vault:encrypt', pw, text), decrypt: (pw, blob) => ipcRenderer.invoke('vault:decrypt', pw, blob) }),
  notify: (title, body) => ipcRenderer.send('notify:show', title, body),
  openExternal: url => ipcRenderer.send('shell:open', url),
  openData: () => ipcRenderer.send('shell:data'),
  openLogs: () => ipcRenderer.send('shell:logs'),
  exportFile: (name, content) => ipcRenderer.invoke('file:export', name, content),
  exportZip: (name, json, ids) => ipcRenderer.invoke('file:export-zip', name, json, ids),
  importFile: () => ipcRenderer.invoke('file:import'),
  dropZip: bytes => ipcRenderer.invoke('file:drop-zip', bytes),
  backups: Object.freeze({ list: () => ipcRenderer.invoke('backup:list'), restore: name => ipcRenderer.invoke('backup:restore', name) }),
  setShortcuts: h => ipcRenderer.invoke('shortcuts:set', h),
  importKeep: () => ipcRenderer.invoke('file:import-keep'),
  updateStatus: () => ipcRenderer.invoke('update:status'),
  updateCheck: () => ipcRenderer.invoke('update:check'),
  updateInstall: () => ipcRenderer.invoke('update:install'),
  google: Object.freeze({
    status: () => ipcRenderer.invoke('google:status'),
    setClient: (id, secret) => ipcRenderer.invoke('google:setClient', id, secret),
    connect: () => ipcRenderer.invoke('google:connect'),
    disconnect: () => ipcRenderer.invoke('google:disconnect'),
    call: (op, ...args) => ipcRenderer.invoke('google:call', op, args),
    contacts: q => ipcRenderer.invoke('google:contacts', q),
    drive: (op, ...args) => ipcRenderer.invoke('google:drive', op, args),
    calendar: (op, ...args) => ipcRenderer.invoke('google:calendar', op, args)
  }),
  onSettings: cb => sub('settings:patch', cb),
  onQuick: cb => sub('quick', cb),
  onFlush: cb => sub('app:flush', cb),
  onUpdate: cb => sub('update:status', cb)
}));
