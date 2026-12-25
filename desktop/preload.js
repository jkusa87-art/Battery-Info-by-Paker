'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('paker', {
  getBattery: () => ipcRenderer.invoke('battery:get'),
  getDevices: () => ipcRenderer.invoke('devices:get'),
  getI18n: () => ipcRenderer.invoke('i18n:get'),
  saveReport: () => ipcRenderer.invoke('report:save'),
  openSite: () => ipcRenderer.invoke('site:open'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (s) => ipcRenderer.invoke('settings:set', s),
  getSessions: () => ipcRenderer.invoke('sessions:get'),
  getHealth: () => ipcRenderer.invoke('health:get'),
  showLog: () => ipcRenderer.invoke('log:show')
});
contextBridge.exposeInMainWorld('pakerFolder', (a) => ipcRenderer.invoke('paker-folder', a));
