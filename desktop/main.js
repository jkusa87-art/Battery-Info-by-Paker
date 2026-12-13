'use strict';
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const { getBattery } = require('./lib/battery');

const SITE = 'https://jkusa87-art.github.io/';

function createWindow() {
  const win = new BrowserWindow({
    width: 980,
    height: 760,
    minWidth: 520,
    minHeight: 560,
    backgroundColor: '#455a64',
    title: 'Battery Info by Paker',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

ipcMain.handle('battery:get', async () => {
  try {
    return { ok: true, data: await getBattery() };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
});
ipcMain.handle('site:open', () => shell.openExternal(SITE));

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
