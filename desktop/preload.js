'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('paker', {
  getBattery: () => ipcRenderer.invoke('battery:get'),
  openSite: () => ipcRenderer.invoke('site:open')
});
