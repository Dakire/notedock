'use strict';
const { app, BrowserWindow, Tray, Menu, globalShortcut, screen, ipcMain, nativeImage, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  const EDGE = 6; // largeur de la languette en mode masquage auto
  let win = null, tray = null, quitting = false;
  let collapsed = false, programmatic = false, floatBounds = null;
  let st = { dock: 'left', width: 400, alwaysOnTop: true, autoHide: false, openAtLogin: false };

  /* ---------- Données (JSON atomique + sauvegarde .bak) ---------- */
  const dataPath = () => path.join(app.getPath('userData'), 'notedock-data.json');
  function readData() {
    for (const p of [dataPath(), dataPath() + '.bak']) {
      try { const t = fs.readFileSync(p, 'utf8'); JSON.parse(t); return t; } catch { /* essaie le suivant */ }
    }
    return null;
  }
  function writeData(text) {
    const p = dataPath(), tmp = p + '.tmp', bak = p + '.bak';
    try {
      if (fs.existsSync(p)) {
        const old = !fs.existsSync(bak) || Date.now() - fs.statSync(bak).mtimeMs > 10 * 60 * 1000;
        if (old) fs.copyFileSync(p, bak);
      }
      fs.writeFileSync(tmp, text);
      fs.renameSync(tmp, p);
      return true;
    } catch (e) { console.error('save failed', e); return false; }
  }

  /* ---------- Dock / fenêtre ---------- */
  const workArea = () => screen.getDisplayMatching(win.getBounds()).workArea;
  function setBounds(b) {
    programmatic = true;
    win.setBounds(b);
    setTimeout(() => { programmatic = false; }, 300);
  }
  function layout() {
    if (!win) return;
    win.setAlwaysOnTop(!!st.alwaysOnTop, 'floating');
    if (st.dock === 'float') {
      collapsed = false;
      win.setMinimumSize(300, 300);
      win.setResizable(true);
      if (!floatBounds) {
        const wa = workArea();
        floatBounds = { width: 420, height: Math.min(680, wa.height - 80), x: wa.x + 80, y: wa.y + 40 };
      }
      setBounds(floatBounds);
      return;
    }
    const wa = workArea();
    const w = Math.min(Math.max(st.width, 300), Math.min(900, wa.width));
    const width = collapsed && st.autoHide ? EDGE : w;
    win.setMinimumSize(collapsed && st.autoHide ? 1 : 300, 300);
    win.setResizable(true);
    setBounds({
      x: st.dock === 'left' ? wa.x : wa.x + wa.width - width,
      y: wa.y, width, height: wa.height
    });
  }
  function patch(p) {
    if (p.dock && p.dock !== st.dock) {
      if (st.dock === 'float' && win && !collapsed) floatBounds = win.getBounds();
      if (st.dock !== 'float' && p.dock === 'float') { /* garde floatBounds existant */ }
    }
    Object.assign(st, p);
    layout();
    win && win.webContents.send('settings:patch', p);
  }
  let timer = null;
  const debounce = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
  function onGeometry() {
    if (!win || programmatic || collapsed) return;
    debounce(() => {
      if (programmatic || collapsed || !win) return;
      const b = win.getBounds();
      if (st.dock === 'float') { floatBounds = b; return; }
      const wa = workArea();
      const side = b.x + b.width / 2 < wa.x + wa.width / 2 ? 'left' : 'right';
      const width = Math.min(Math.max(b.width, 300), 900);
      const changed = side !== st.dock || width !== st.width;
      st.dock = side; st.width = width;
      layout();
      if (changed) win.webContents.send('settings:patch', { dock: side, width });
    }, 220);
  }
  function toggleWindow() {
    if (!win) return;
    if (win.isVisible() && !collapsed && win.isFocused()) win.hide();
    else showWindow();
  }
  function showWindow() {
    if (!win) return;
    collapsed = false; layout();
    win.show(); win.focus();
  }

  function createWindow() {
    win = new BrowserWindow({
      width: 400, height: 700, minWidth: 300, minHeight: 300,
      frame: false, show: false, backgroundColor: '#16181d', title: 'NoteDock',
      icon: path.join(__dirname, 'assets', 'icon.png'),
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true
      }
    });
    win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
    win.once('ready-to-show', () => { layout(); win.show(); });
    win.on('resize', onGeometry);
    win.on('move', onGeometry);
    win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } });
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
    win.webContents.on('will-navigate', e => e.preventDefault());
    screen.on('display-metrics-changed', () => { if (st.dock !== 'float') layout(); });
  }

  function createTray() {
    const img = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png')).resize({ width: 18, height: 18 });
    tray = new Tray(img);
    tray.setToolTip('NoteDock');
    tray.on('click', toggleWindow);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Afficher / masquer', click: toggleWindow },
      { type: 'separator' },
      { label: 'Docker à gauche', click: () => patch({ dock: 'left' }) },
      { label: 'Docker à droite', click: () => patch({ dock: 'right' }) },
      { label: 'Fenêtre flottante', click: () => patch({ dock: 'float' }) },
      { type: 'separator' },
      { label: 'Quitter', click: () => { quitting = true; app.quit(); } }
    ]));
  }

  /* ---------- Masquage auto : survol du bord = ouverture ---------- */
  function startAutoHide() {
    setInterval(() => {
      if (!win || !st.autoHide || st.dock === 'float' || !win.isVisible()) return;
      const p = screen.getCursorScreenPoint(), b = win.getBounds();
      const inside = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
      if (collapsed && inside) { collapsed = false; layout(); win.focus(); }
      else if (!collapsed && !inside && !win.isFocused()) { collapsed = true; layout(); }
    }, 150);
  }

  /* ---------- IPC ---------- */
  ipcMain.handle('data:load', () => readData());
  ipcMain.handle('data:save', (_e, text) => typeof text === 'string' && writeData(text));
  ipcMain.on('win:apply', (_e, s) => {
    if (!s || typeof s !== 'object') return;
    const next = {};
    if (['left', 'right', 'float'].includes(s.dock)) next.dock = s.dock;
    if (Number.isFinite(s.width)) next.width = Math.min(Math.max(s.width, 300), 900);
    if (typeof s.alwaysOnTop === 'boolean') next.alwaysOnTop = s.alwaysOnTop;
    if (typeof s.autoHide === 'boolean') next.autoHide = s.autoHide;
    if (next.dock && next.dock !== st.dock && st.dock === 'float' && win) floatBounds = win.getBounds();
    Object.assign(st, next);
    if (typeof s.openAtLogin === 'boolean' && s.openAtLogin !== st.openAtLogin) {
      st.openAtLogin = s.openAtLogin;
      try { app.setLoginItemSettings({ openAtLogin: s.openAtLogin }); } catch { /* non supporté */ }
    }
    if (!st.autoHide) collapsed = false;
    layout();
  });
  ipcMain.on('win:hide', () => win && win.hide());
  ipcMain.on('app:quit', () => { quitting = true; app.quit(); });
  ipcMain.on('shell:open', (_e, url) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); });
  ipcMain.on('shell:data', () => shell.showItemInFolder(dataPath()));
  ipcMain.handle('file:export', async (_e, name, content) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: name });
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, content); return true;
  });
  ipcMain.handle('file:import', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    return fs.readFileSync(r.filePaths[0], 'utf8');
  });

  app.on('second-instance', showWindow);
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', () => { /* reste dans la zone de notification */ });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    try {
      const saved = JSON.parse(readData() || '{}').settings || {};
      for (const k of ['dock', 'width', 'alwaysOnTop', 'autoHide', 'openAtLogin']) if (saved[k] !== undefined) st[k] = saved[k];
    } catch { /* défauts */ }
    createWindow();
    createTray();
    startAutoHide();
    globalShortcut.register('CommandOrControl+Alt+N', toggleWindow);
    globalShortcut.register('CommandOrControl+Alt+Q', () => { showWindow(); win.webContents.send('quick'); });
  });
}
