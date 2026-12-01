'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mini', {
  onState: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('mini:state', listener);
    return () => ipcRenderer.removeListener('mini:state', listener);
  },
  command: (action) => ipcRenderer.invoke('volna:mini-command', { action }),
  settings: () => ipcRenderer.invoke('volna:get-settings'),
  setSettings: (patch) => ipcRenderer.invoke('volna:set-settings', patch),
});
