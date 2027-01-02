'use strict';
const { app, BrowserWindow, ipcMain, shell, Notification, screen, Tray, Menu, nativeImage, dialog, powerMonitor } = require('electron');
require('./menu-pol.js'); // Wklej pod prawym przyciskiem
const fs = require('fs');
const path = require('path');
const saveDir = require('./paker-folder')('Bateria i zasilanie', 'Battery Info'); // Pulpit/Paker/<nazwa>, do zmiany w ustawieniach
const { getBatteries } = require('./lib/battery');
const { getDevices, stopDevices, createDeviceAlerts, badge } = require('./lib/devices');
const i18n = require('./lib/i18n');
const report = require('./lib/report');
const { createEstimator } = require('./lib/estimator');
const { createSessionTracker } = require('./lib/sessions');
const { createAlerts } = require('./lib/alerts');
const { createStore, recordHealth } = require('./lib/store');
const { createFaults } = require('./lib/faults');
const logger = require('./lib/logger');
const { createPcMeter, learnRest } = require('./lib/pcpower');
const { createUsage } = require('./lib/usage');
const { bootTime } = require('./lib/boottime');

// Nazwa programu się zmieniła, ale ustawienia i historia zostają w tym samym folderze
app.setPath('userData', path.join(app.getPath('appData'), 'Battery Info by Paker'));

const SITE = 'https://pakersoft.com/';
const POLL_MS = 3000;

let win = null, tray = null, store = null, settings = null;
let sessions = [], health = [];
let latest = { ok: false, waiting: true, error: '' }; // do pierwszego odczytu okno pokazuje, że program pracuje
let lastLogAt = 0;
const estimators = [];
let lang = 'en', t = i18n.translator('en');
const tracker = createSessionTracker();
const alerts = createAlerts();
const pcMeter = createPcMeter();
let usage = null, bootAt = 0, pcMode = false, quitting = false, lastBatteryAt = 0, lastUsageSave = 0, noBattery = null, grown = false, chips = null, chipsAt = 0, laptopRest = null, faults = createFaults();
const REST_DEFAULT_W = 8; // dopóki laptop nie popracował na baterii z otwartym programem

let devices = [], devicesReady = false;
const deviceAlerts = createDeviceAlerts(), deviceTrays = new Map();
const LEVEL_KEY = { low: 'lvlow', medium: 'lvmed', high: 'lvhigh', full: 'lvfull' };
const deviceLevel = (d) => (d.percent != null ? `${d.percent}%` : t(LEVEL_KEY[d.level]));

const withUsage = (m, s, u) => { m.usage = { ...u.summary(Date.now()), price: s.price, currency: s.currency }; return m; };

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
  if (process.platform !== 'win32' || !app.isPackaged) return;
  // wpisy autostartu spod dawnej nazwy
  for (const name of ['electron.app.Battery Info by Paker', 'pl.paker.batteryinfo']) app.setLoginItemSettings({ openAtLogin: false, name });
  app.setLoginItemSettings({ openAtLogin: !!settings.autostart, name: 'PakerBatteryInfo', args: ['--hidden'] });
}

function createWindow(show = true) {
  win = new BrowserWindow({
    width: 720, height: 600, useContentSize: true, minWidth: 600, minHeight: 440,
    backgroundColor: settings.dark ? '#0b101b' : '#f6f7fa', show,
    title: 'Battery & Power Info by Paker',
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
  // komputer bez baterii albo ikony urządzeń przy zegarze: zamknięcie okna chowa je do zasobnika, żeby pomiar trwał dalej
  win.on('close', (e) => { if ((pcMode || deviceTrays.size) && tray && !quitting) { e.preventDefault(); win.hide(); } });
  win.on('closed', () => { win = null; grown = false; });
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
    tray.setToolTip('Battery & Power Info by Paker');
    tray.on('click', showWindow);
    buildTrayMenu();
  } catch { tray = null; }
}

function updateTray(m) {
  if (!tray) return;
  const parts = ['Battery & Power Info by Paker'];
  if (m.present) {
    parts.push(`${m.level != null ? m.level + '%' : '—'} · ${t({ charging: 'charging', discharging: 'discharging', full: 'charged', ac: 'notcharging' }[m.state] || 'unknown')}`);
    if (m.currentMa != null) parts.push(`${m.currentMa > 0 ? '+' : ''}${Math.round(m.currentMa).toLocaleString('pl-PL')} mA`);
  }
  if (m.pc) parts.push(`${t('pcpower')}: ${m.pc.estimated ? '≈' : ''}${Math.round(m.pc.totalW)} W`);
  tray.setToolTip(parts.join('\n'));
}

// ikona z liczbą procent przy zegarze dla każdego podłączonego urządzenia
function updateDeviceTrays() {
  const shown = settings.devices.tray ? devices.slice(0, 6) : [];
  for (const [key, x] of deviceTrays) if (!shown.some((d) => d.key === key)) { x.destroy(); deviceTrays.delete(key); }
  for (const d of shown) {
    try {
      const b = badge(d);
      const img = nativeImage.createFromBitmap(b.buffer, { width: b.size, height: b.size, scaleFactor: 2 });
      let x = deviceTrays.get(d.key);
      if (x) x.setImage(img); else { x = new Tray(img); x.on('click', showWindow); deviceTrays.set(d.key, x); }
      x.setToolTip(`${d.name}: ${deviceLevel(d)}`);
      x.setContextMenu(Menu.buildFromTemplate([{ label: t('showwin'), click: showWindow }, { label: t('quit'), click: () => app.quit() }]));
    } catch { /* bez ikony; poziom jest w oknie */ }
  }
}

async function pollDevices() {
  try {
    devices = await getDevices();
    for (const d of deviceAlerts(devices, settings.devices.low, settings.alerts.lowPct)) {
      notify({ title: d.percent != null ? t('devT', d.name, d.percent) : `${d.name}: ${deviceLevel(d)}`, body: t('devB') });
    }
    updateDeviceTrays();
  } catch { /* zostaje poprzedni odczyt */ }
  devicesReady = true;
  setTimeout(pollDevices, win && win.isVisible() ? 60000 : 300000);
}

function notify(a) {
  try { if (Notification.isSupported()) new Notification({ title: a.title, body: a.body, silent: false }).show(); } catch { /* ignoruj */ }
}

async function pollOnce() {
  try {
    // bez baterii nie ma po co pytać o nią co 3 sekundy
    let list;
    if (noBattery && Date.now() - lastBatteryAt < 60000) list = [{ ...noBattery, time: Date.now() }];
    else {
      list = await getBatteries();
      lastBatteryAt = Date.now();
      noBattery = list[0].present ? null : { ...list[0] };
    }
    estimators.length = Math.min(estimators.length, list.length);
    list.forEach((b, i) => (estimators[i] || (estimators[i] = createEstimator())).apply(b));
    pcMode = !list[0].present;
    // komputer bez baterii: zamiast prądu baterii pokazujemy pobór mocy, zużycie i koszt
    if (pcMode) {
      list[0].pc = await pcMeter.read(settings.cpuMaxW, settings.restW);
      usage.add(list[0].pc.totalW, Date.now(), bootAt);
      withUsage(list[0], settings, usage);
      if (Date.now() - lastUsageSave >= 60000) { lastUsageSave = Date.now(); store.saveUsage(usage.data()); }
    }
    const faultFound = faults.update(list[0]);
    if (faultFound) store.saveLaptop({ restW: laptopRest, faults: faults.data() });
    list[0].faults = faults.active();
    // laptop: gdzie płynie prąd. Procesor i grafika z czujnika albo szacunku, reszta zmierzona na baterii.
    // Tylko przy widocznym oknie i co 10 s, żeby sam pomiar nie zużywał prądu.
    const b = list[0];
    if (!pcMode && b.acOnline != null && win && win.isVisible() && !win.isMinimized()) {
      if (!chips || chips.acOnline !== b.acOnline || Date.now() - chipsAt >= 10000) {
        chipsAt = Date.now();
        chips = { ...(await pcMeter.read(settings.cpuMaxBatW, 0)), acOnline: b.acOnline };
        if (b.acOnline === false && b.state === 'discharging') {
          const next = learnRest(laptopRest, Math.abs(b.powerW || 0), chips.cpuW + (chips.gpuW || 0));
          if (next !== laptopRest) { laptopRest = next; store.saveLaptop({ restW: next, faults: faults.data() }); }
        }
      }
      b.chips = { ...chips, restW: laptopRest == null ? REST_DEFAULT_W : laptopRest };
    } else chips = null;
    // wyższe okno, żeby tabela zużycia i wykres mieściły się bez przewijania
    if (pcMode && win && !grown) {
      grown = true;
      const [w, h] = win.getContentSize();
      const room = screen.getDisplayMatching(win.getBounds()).workAreaSize.height - 40;
      if (h < 780) { win.setContentSize(w, Math.min(780, room)); win.center(); }
    }
    latest = { ok: true, data: list };
    const m = list[0]; // sesje, alarmy, dziennik i historia dotyczą pierwszej baterii

    const done = tracker.update(m);
    if (done) { sessions.push(done); sessions = sessions.slice(-100); store.saveSessions(sessions); }
    for (const a of alerts.check(m, settings.alerts)) notify(a);
    if (recordHealth(health, m)) { health = health.slice(-730); store.saveHealth(health); }
    if (settings.log.enabled && (m.present || m.pc) && Date.now() - lastLogAt >= settings.log.intervalSec * 1000) {
      lastLogAt = Date.now();
      logger.append(store.logFile, m.present ? m : { ...m, state: 'pc', powerW: -m.pc.totalW });
    }
    updateTray(m);
  } catch (e) {
    noBattery = null;
    estimators.forEach(e => e?.reset());
    tracker.reset();
    latest = { ok: false, error: String((e && e.message) || e) };
  }
  // schowane okno: mierzymy rzadziej, żeby sam program nie zużywał prądu
  setTimeout(pollOnce, pcMode && !(win && win.isVisible()) ? 10000 : POLL_MS);
}

ipcMain.handle('battery:get', () => latest);
ipcMain.handle('devices:get', () => ({ ready: devicesReady, list: devices.map((d) => ({ ...d, text: deviceLevel(d) })) }));
ipcMain.handle('site:open', () => shell.openExternal(SITE));
ipcMain.handle('settings:get', () => settings);
ipcMain.handle('settings:set', (_e, s) => {
  settings = store.saveSettings(s);
  applyLanguage();
  applyAutostart();
  updateDeviceTrays();
  if (win) win.setAlwaysOnTop(settings.alwaysOnTop);
  return settings;
});
ipcMain.handle('i18n:get', () => ({ lang, rtl: i18n.RTL.includes(lang), dict: i18n.DICT[lang], languages: i18n.languages() }));
ipcMain.handle('report:save', async () => {
  if (!latest.ok) return false;
  const r = await dialog.showSaveDialog(win, {
    title: t('save'),
    defaultPath: path.join(saveDir(), `battery-report-${new Date().toISOString().slice(0, 10)}.html`),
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
    const desktop = !list[0].present;
    if (desktop || list[0].acOnline === true) {
      const meter = createPcMeter();
      const args = desktop ? [saved.cpuMaxW, saved.restW] : [saved.cpuMaxBatW, 0];
      await meter.read(...args);
      await new Promise((r) => setTimeout(r, 1000)); // obciążenie i energia liczone z dwóch próbek
      list[0][desktop ? 'pc' : 'chips'] = await meter.read(...args);
      if (!desktop) list[0].chips.restW = createStore(app.getPath('userData')).loadLaptop().restW ?? REST_DEFAULT_W;
      if (desktop) withUsage(list[0], saved, createUsage(createStore(app.getPath('userData')).loadUsage()));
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
    const savedUsage = store.loadUsage();
    usage = createUsage(savedUsage);
    laptopRest = store.loadLaptop().restW ?? null;
    faults = createFaults(store.loadLaptop().faults);
    applyLanguage();
    applyAutostart();
    createTray();
    // start razem z Windows na komputerze bez baterii: od razu w zasobniku
    pcMode = !!savedUsage;
    createWindow(!(process.argv.includes('--hidden') && pcMode && tray));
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
    bootTime().then((t) => { bootAt = t; pollOnce(); });
    if (process.platform !== 'darwin') setTimeout(pollDevices, 3000);
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('before-quit', () => { quitting = true; stopDevices(); if (usage && usage.data().since) store.saveUsage(usage.data()); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
