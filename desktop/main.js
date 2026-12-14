'use strict';
const { app, BrowserWindow, ipcMain, shell, Notification, Tray, Menu, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const { getBattery } = require('./lib/battery');
const { createEstimator } = require('./lib/estimator');
const { createSessionTracker } = require('./lib/sessions');
const { createAlerts } = require('./lib/alerts');
const { createStore, recordHealth } = require('./lib/store');
const logger = require('./lib/logger');

const SITE = 'https://jkusa87-art.github.io/';
const POLL_MS = 3000;

let win = null, tray = null, store = null, settings = null;
let sessions = [], health = [];
let latest = { ok: false, error: 'Odczyt jeszcze się nie zakończył' };
let lastLogAt = 0;
const estimator = createEstimator();
const tracker = createSessionTracker();
const alerts = createAlerts();

function createWindow() {
  win = new BrowserWindow({
    width: 660, height: 560, useContentSize: true, minWidth: 560, minHeight: 440,
    backgroundColor: '#455a64',
    title: 'Battery Info by Paker',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.removeMenu();
  win.setAlwaysOnTop(!!settings.alwaysOnTop);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('closed', () => { win = null; });
}

function showWindow() {
  if (!win) createWindow();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}

function createTray() {
  try {
    const img = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png')).resize({ width: 16, height: 16 });
    tray = new Tray(img);
    tray.setToolTip('Battery Info by Paker');
    tray.on('click', showWindow);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Pokaż okno', click: showWindow },
      { label: 'Zamknij', click: () => app.quit() }
    ]));
  } catch { tray = null; }
}

function updateTray(m) {
  if (!tray) return;
  const parts = ['Battery Info by Paker'];
  if (m.present) {
    parts.push(`${m.level != null ? m.level + '%' : '—'} · ${m.stateText}`);
    if (m.currentMa != null) parts.push(`${m.currentMa > 0 ? '+' : ''}${Math.round(m.currentMa).toLocaleString('pl-PL')} mA`);
  }
  tray.setToolTip(parts.join('\n'));
}

function notify(a) {
  try { if (Notification.isSupported()) new Notification({ title: a.title, body: a.body, silent: false }).show(); } catch { /* ignoruj */ }
}

async function pollOnce() {
  try {
    const m = await getBattery();
    estimator.apply(m);
    latest = { ok: true, data: m };

    const done = tracker.update(m);
    if (done) { sessions.push(done); store.saveSessions(sessions); }
    for (const a of alerts.check(m, settings.alerts)) notify(a);
    if (recordHealth(health, m)) store.saveHealth(health);
    if (settings.log.enabled && m.present && Date.now() - lastLogAt >= settings.log.intervalSec * 1000) {
      lastLogAt = Date.now();
      logger.append(store.logFile, m);
    }
    updateTray(m);
  } catch (e) {
    latest = { ok: false, error: String((e && e.message) || e) };
  }
  setTimeout(pollOnce, POLL_MS);
}

ipcMain.handle('battery:get', () => latest);
ipcMain.handle('site:open', () => shell.openExternal(SITE));
ipcMain.handle('settings:get', () => settings);
ipcMain.handle('settings:set', (_e, s) => {
  settings = store.saveSettings(s);
  if (win) win.setAlwaysOnTop(settings.alwaysOnTop);
  return settings;
});
ipcMain.handle('sessions:get', () => sessions.slice().reverse().slice(0, 30));
ipcMain.handle('health:get', () => health);
ipcMain.handle('log:show', () => {
  if (fs.existsSync(store.logFile)) shell.showItemInFolder(store.logFile);
  else shell.openPath(store.dir);
  return store.logFile;
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', showWindow);
  app.whenReady().then(() => {
    store = createStore(app.getPath('userData'));
    settings = store.loadSettings();
    sessions = store.loadSessions();
    health = store.loadHealth();
    createWindow();
    createTray();
    pollOnce();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
