'use strict';
// Lot Current for Windows: the desktop window around the sandbox.
//
// What it does, in order: starts a small server on 127.0.0.1 (a free port)
// that serves build/app/ (the application page, the pages it reuses and the
// practice websites, copied in by scripts/bundle.mjs) and opens one window on
// it. Once a person gives it their dealership's link, it also keeps that
// website open in a hidden page and reads it (lib/website.cjs). lib/guard.cjs
// says what each of the two may request; Facebook is never among it. No Chrome,
// Node or terminal is needed to run it.
//
// Nothing here clicks, types or publishes anything. A person does all of that
// in the window, as in the extension.

const { app, BrowserWindow, Notification, dialog, ipcMain, screen, session, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const guard = require('./lib/guard.cjs');
const { windowSize } = require('./lib/windowSize.cjs');
const { createStore } = require('./lib/store.cjs');
const { createWebsite } = require('./lib/website.cjs');

const TITLE = 'Lot Current';
let mainWindow = null;
let server = null;
let website = null;
// The tests' mock dealerships run on this computer, which a real website never does.
const testSite = process.env.LOT_CURRENT_TEST_SITE === '1';
// A folder of the test's own for what the app remembers.
if (process.env.LOT_CURRENT_DATA) app.setPath('userData', process.env.LOT_CURRENT_DATA);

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
  return `http://127.0.0.1:${server.address().port}/demo/app.html`;
}

function lockDownSession(origin) {
  const ses = mainWindow.webContents.session;
  // Copying text is allowed; camera, microphone, location, notifications and
  // every other permission are refused.
  ses.setPermissionRequestHandler((_webContents, permission, callback) => callback(guard.isAllowedPermission(permission)));
  ses.setPermissionCheckHandler((_webContents, permission) => guard.isAllowedPermission(permission));
  // The window's network rule: the app's own server (and inline data:/blob:),
  // plus, while a dealership website is connected, its photos.
  ses.webRequest.onBeforeRequest((details, callback) => {
    const photo = Boolean(website && website.url) && guard.isAllowedPhoto(details.url, details.resourceType, { testSite });
    callback({ cancel: !(guard.isAllowedRequest(details.url, origin) || photo) });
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

// What the application page may ask for (preload.cjs). Each request is
// answered only when it comes from the application page itself.
function answerRequests(origin) {
  const store = createStore(app.getPath('userData'));
  website = createWebsite({ BrowserWindow, session, appFolder: appDir(), testSite });
  const answer = (name, work) => ipcMain.handle(`lot:${name}`, (event, ...args) => {
    const frame = event.senderFrame;
    if (!mainWindow || event.sender !== mainWindow.webContents || !frame || frame.parent || !guard.isAppUrl(frame.url, origin)) throw new Error('Not allowed.');
    return work(...args);
  });
  answer('saved', () => store.read());
  answer('save', (data) => store.write(data));
  answer('open', (link) => website.open(link));
  answer('letPersonAnswer', () => website.letPersonAnswer());
  answer('run', (source, args) => website.run(source, args));
  answer('fetch', (url, init) => website.request(url, init));
  answer('forget', async (how) => {
    website.close();
    if (!(how && how.keepSaved)) store.clear();
    if (how && how.signOut) await website.forget();
  });
  // a car's page on the dealership's website, in the person's own browser
  answer('openLink', (url) => {
    const ok = Boolean(website.url) && guard.isAllowedWebsiteRequest(url, { testSite }) && new URL(url).origin === new URL(website.url).origin;
    if (ok) shell.openExternal(url);
    return ok;
  });
  answer('notify', (title, message) => {
    if (Notification.isSupported() && !mainWindow.isFocused()) new Notification({ title: String(title).slice(0, 80), body: String(message).slice(0, 200) }).show();
  });
}

async function openWindow(url) {
  const origin = new URL(url).origin;
  mainWindow = new BrowserWindow({
    title: TITLE,
    ...windowSize(screen.getPrimaryDisplay().workAreaSize),
    center: true,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
      preload: path.join(__dirname, 'preload.cjs'),
      backgroundThrottling: false, // the 3-hour check keeps time while the window is minimised
    },
  });
  lockDownSession(origin);
  lockDownWindow(origin);
  answerRequests(origin);
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (website) website.close(); // the hidden page would keep the app running
  });
  await mainWindow.loadURL(url);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.setName(TITLE);
  app.setAppUserModelId('com.lotcurrent.desktop'); // Windows shows notifications under it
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
