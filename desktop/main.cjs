'use strict';
// Lot Current for Windows: the desktop window around the sandbox.
//
// What it does, in order: starts a small server on 127.0.0.1 (a free port)
// that serves build/app/ (the sandbox pages, the extension and the practice
// websites, copied in by scripts/bundle.mjs), opens one window on the sandbox,
// and refuses every request that is not to that server. No Chrome, Node or
// terminal is needed to run it.
//
// Nothing here clicks, types or publishes anything. A person does all of that
// in the window, as in the extension.

const { app, BrowserWindow, dialog } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const guard = require('./lib/guard.cjs');

const TITLE = 'Lot Current';
let mainWindow = null;
let server = null;

// build/app is read from inside the app package. Electron runs the app from
// this folder (asar is off), so app.getAppPath() is the folder of this file
// when run from source and the resources/app folder when packaged.
function appDir() {
  return path.join(app.getAppPath(), 'build', 'app');
}

async function startSandboxServer() {
  // demo/serve.mjs is the same plain static server the test drive uses; it
  // only answers GET and HEAD and refuses paths outside the folder it serves.
  const { startServer } = await import(pathToFileURL(path.join(appDir(), 'demo', 'serve.mjs')).href);
  server = await startServer({ port: 0, host: '127.0.0.1', root: appDir(), quiet: true });
  return `http://127.0.0.1:${server.address().port}/demo/`;
}

function lockDownSession(origin) {
  const ses = mainWindow.webContents.session;
  // The sandbox asks for no camera, microphone, location, notification or
  // other permission; every request is refused.
  ses.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  // The one network rule: only the app's own server (and inline data:/blob:).
  ses.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !guard.isAllowedRequest(details.url, origin) });
  });
}

function lockDownWindow(origin) {
  const wc = mainWindow.webContents;
  wc.on('will-navigate', (event, url) => {
    if (!guard.isAppUrl(url, origin)) event.preventDefault();
  });
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-attach-webview', (event) => event.preventDefault());
  // The sandbox page sets its own title; the window keeps the product name.
  mainWindow.on('page-title-updated', (event) => event.preventDefault());
}

async function openWindow(url) {
  const origin = new URL(url).origin;
  mainWindow = new BrowserWindow({
    title: TITLE,
    width: 1600,
    height: 1000,
    minWidth: 1280,
    minHeight: 800,
    useContentSize: true,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
    },
  });
  lockDownSession(origin);
  lockDownWindow(origin);
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  await mainWindow.loadURL(url);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.setName(TITLE);
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => {
    if (server) server.close();
  });
  app
    .whenReady()
    .then(async () => {
      const url = await startSandboxServer();
      await openWindow(url);
    })
    .catch((error) => {
      dialog.showErrorBox('Lot Current could not start', String((error && error.message) || error));
      app.quit();
    });
}
