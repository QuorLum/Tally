'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('tally', {
  init: () => ipcRenderer.invoke('tally:init'),
  save: (data) => ipcRenderer.invoke('tally:save', data),
  setAlwaysOnTop: (value) => ipcRenderer.invoke('tally:set-always-on-top', value),
  setMode: (mode) => ipcRenderer.invoke('tally:set-mode', mode),
  setCompact: (value) => ipcRenderer.invoke('tally:set-compact', value),
  setLogin: (value) => ipcRenderer.invoke('tally:set-login', value),
  hide: () => ipcRenderer.invoke('tally:hide'),
  quit: () => ipcRenderer.invoke('tally:quit'),
  updateSummary: (summary) => ipcRenderer.send('tally:update-summary', summary),
  exportBackup: () => ipcRenderer.invoke('tally:export-backup'),
  openDataFolder: () => ipcRenderer.invoke('tally:open-data-folder'),
  onWindowPrefs: (callback) => subscribe('tally:window-prefs', callback),
  onLoginChanged: (callback) => subscribe('tally:login', callback),
  onSummon: (callback) => subscribe('tally:summon', () => callback()),
  onWake: (callback) => subscribe('tally:wake', callback),
});
