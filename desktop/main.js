'use strict';
const { app, BrowserWindow, ipcMain, shell, Notification, Tray, Menu, nativeImage, dialog, powerMonitor } = require('electron');
const fs = require('fs');
const path = require('path');
const { getBatteries } = require('./lib/battery');
const i18n = require('./lib/i18n');
const report = require('./lib/report');
const { createEstimator } = require('./lib/estimator');
const { createSessionTracker } = require('./lib/sessions');
const { createAlerts } = require('./lib/alerts');
const { createStore, recordHealth } = require('./lib/store');
const logger = require('./lib/logger');
const { createPcMeter } = require('./lib/pcpower');

const SITE = 'https://jkusa87-art.github.io/';
const POLL_MS = 3000;

let win = null, tray = null, store = null, settings = null;
let sessions = [], health = [];
let latest = { ok: false, error: '…' };
let lastLogAt = 0;
const estimators = [];
let lang = 'en', t = i18n.translator('en');
const tracker = createSessionTracker();
const alerts = createAlerts();
const pcMeter = createPcMeter();

function applyLanguage() {
  lang = i18n.pickLang(settings && settings.lang, app.getLocale());
  t = i18n.translator(lang);
  alerts.setTranslator(t);
  buildTrayMenu();
}

function buildTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: t('showwin'), click: showWindow },
    { label: t('quit'), click: () => app.quit() }
  ]));
}

function applyAutostart() {
  if (process.platform === 'win32' && app.isPackaged) app.setLoginItemSettings({ openAtLogin: !!settings.autostart });
}

function createWindow() {
  win = new BrowserWindow({
    width: 720, height: 600, useContentSize: true, minWidth: 600, minHeight: 440,
    backgroundColor: '#455a64',
    title: 'Battery Info by Paker',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.removeMenu();
  win.setAlwaysOnTop(!!settings.alwaysOnTop);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url); // baner (adres z naszej listy banerów)
    return { action: 'deny' };
  });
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
    buildTrayMenu();
  } catch { tray = null; }
}

function updateTray(m) {
  if (!tray) return;
  const parts = ['Battery Info by Paker'];
  if (m.present) {
    parts.push(`${m.level != null ? m.level + '%' : '—'} · ${t({ charging: 'charging', discharging: 'discharging', full: 'charged', ac: 'notcharging' }[m.state] || 'unknown')}`);
    if (m.currentMa != null) parts.push(`${m.currentMa > 0 ? '+' : ''}${Math.round(m.currentMa).toLocaleString('pl-PL')} mA`);
  }
  if (m.pc) parts.push(`${t('pcpower')}: ${m.pc.estimated ? '≈' : ''}${Math.round(m.pc.totalW)} W`);
  tray.setToolTip(parts.join('\n'));
}

function notify(a) {
  try { if (Notification.isSupported()) new Notification({ title: a.title, body: a.body, silent: false }).show(); } catch { /* ignoruj */ }
}

async function pollOnce() {
  try {
    const list = await getBatteries();
    list.forEach((b, i) => (estimators[i] || (estimators[i] = createEstimator())).apply(b));
    // komputer bez baterii: zamiast prądu baterii pokazujemy pobór mocy
    if (!list[0].present) list[0].pc = await pcMeter.read(settings.cpuMaxW);
    latest = { ok: true, data: list };
    const m = list[0]; // sesje, alarmy, dziennik i historia dotyczą pierwszej baterii

    const done = tracker.update(m);
    if (done) { sessions.push(done); store.saveSessions(sessions); }
    for (const a of alerts.check(m, settings.alerts)) notify(a);
    if (recordHealth(health, m)) store.saveHealth(health);
    if (settings.log.enabled && (m.present || m.pc) && Date.now() - lastLogAt >= settings.log.intervalSec * 1000) {
      lastLogAt = Date.now();
      logger.append(store.logFile, m.present ? m : { ...m, state: 'pc', powerW: -m.pc.totalW });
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
  applyLanguage();
  applyAutostart();
  if (win) win.setAlwaysOnTop(settings.alwaysOnTop);
  return settings;
});
ipcMain.handle('i18n:get', () => ({ lang, rtl: i18n.RTL.includes(lang), dict: i18n.DICT[lang], languages: i18n.languages() }));
ipcMain.handle('report:save', async () => {
  if (!latest.ok) return false;
  const r = await dialog.showSaveDialog(win, {
    title: t('save'),
    defaultPath: path.join(app.getPath('documents'), `battery-report-${new Date().toISOString().slice(0, 10)}.html`),
    filters: [{ name: 'HTML', extensions: ['html'] }, { name: 'TXT', extensions: ['txt'] }, { name: 'CSV', extensions: ['csv'] }]
  });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, report.build(report.formatOf(r.filePath), latest.data, lang), 'utf8');
  shell.showItemInFolder(r.filePath);
  return true;
});
ipcMain.handle('sessions:get', () => sessions.slice().reverse().slice(0, 30));
ipcMain.handle('health:get', () => health);
ipcMain.handle('log:show', () => {
  if (fs.existsSync(store.logFile)) shell.showItemInFolder(store.logFile);
  else shell.openPath(store.dir);
  return store.logFile;
});

// Zapis raportu z wiersza poleceń – bez okna, potem koniec
async function runCli(cli) {
  try {
    await app.whenReady();
    const saved = createStore(app.getPath('userData')).loadSettings();
    const list = await getBatteries();
    if (!list[0].present) {
      const meter = createPcMeter();
      await meter.read(saved.cpuMaxW);
      await new Promise((r) => setTimeout(r, 1000)); // obciążenie i energia liczone z dwóch próbek
      list[0].pc = await meter.read(saved.cpuMaxW);
    }
    fs.writeFileSync(path.resolve(cli.file), report.build(cli.format, list, i18n.pickLang(saved.lang, app.getLocale())), 'utf8');
    app.exit(0);
  } catch {
    app.exit(1);
  }
}

const cli = report.parseArgs(process.argv);
if (cli) runCli(cli);
else if (!app.requestSingleInstanceLock()) app.quit();

else {
  app.on('second-instance', showWindow);
  app.whenReady().then(() => {
    store = createStore(app.getPath('userData'));
    settings = store.loadSettings();
    sessions = store.loadSessions();
    health = store.loadHealth();
    applyLanguage();
    applyAutostart();
    createWindow();
    createTray();
    // wpis w dzienniku przy uśpieniu i wybudzeniu – widać, ile bateria traci we śnie
    for (const ev of ['suspend', 'resume']) {
      powerMonitor.on(ev, async () => {
        if (!settings.log.enabled) return;
        try {
          const m = (await getBatteries())[0];
          if (m.present) logger.append(store.logFile, { ...m, state: ev });
        } catch { /* ignoruj */ }
      });
    }
    pollOnce();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
