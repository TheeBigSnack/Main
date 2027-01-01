'use strict';
// The few things the application page can ask of the app itself
// (desktop/main.cjs answers them): the saved website, and reading it.
// Nothing here reaches a page of the website or the practice listing form.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lotCurrentDesktop', {
  saved: () => ipcRenderer.invoke('lot:saved'),
  save: (data) => ipcRenderer.invoke('lot:save', data),
  open: (link) => ipcRenderer.invoke('lot:open', link),
  letPersonAnswer: () => ipcRenderer.invoke('lot:letPersonAnswer'),
  run: (source, args) => ipcRenderer.invoke('lot:run', source, args),
  fetch: (url, init) => ipcRenderer.invoke('lot:fetch', url, init),
  forget: (how) => ipcRenderer.invoke('lot:forget', how),
  openLink: (url) => ipcRenderer.invoke('lot:openLink', url),
  notify: (title, message) => ipcRenderer.invoke('lot:notify', title, message),
});
