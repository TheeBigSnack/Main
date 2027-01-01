// Opens the application for the tests of a connected website, three ways:
// the Electron window (LOT_CURRENT_DESKTOP), the packaged file
// (LOT_CURRENT_EXE), or the page in Chromium with lib/website.cjs over a
// Playwright page, for a computer without Electron.
//
//   const { page, electron, close } = await openApp({ data: <a folder of the test's own> });

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { DEFAULT_OUT } from './bundle.mjs';
import { launchDesktop } from './launch.mjs';

const require = createRequire(import.meta.url);
const desktopDir = process.env.LOT_CURRENT_DESKTOP || '';
const exe = process.env.LOT_CURRENT_EXE || '';

const { createWebsite } = require('../lib/website.cjs');
const { createStore } = require('../lib/store.cjs');

// lib/website.cjs over a Playwright page, for a computer without Electron.
function standIn(context, folder) {
  class BrowserWindow {
    constructor() {
      this.on = {};
      const handlers = {};
      this.webContents = {
        page: null,
        setAudioMuted() {}, setWindowOpenHandler() {}, isCrashed: () => false,
        on: (name, fn) => { handlers[name] = fn; }, off: (name) => { delete handlers[name]; },
        async loadURL(url) {
          if (!this.page) {
            this.page = await context.newPage();
            this.page.on('response', (r) => { if (r.request().isNavigationRequest() && r.frame() === this.page.mainFrame() && r.status() !== 302 && handlers['did-navigate']) handlers['did-navigate']({}, r.url(), r.status()); });
          }
          try { await this.page.goto(url); } catch (e) { throw Object.assign(new Error(String(e.message).replace('net::', '')), {}); }
        },
        getURL() { return this.page.url(); },
        executeJavaScript(code) { return this.page.evaluate(code); },
      };
      this.on = () => {};
    }
    show() {}
    hide() {}
    destroy() { if (this.webContents.page) this.webContents.page.close(); }
  }
  const ses = { setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, on() {}, webRequest: { onBeforeRequest() {} }, async clearStorageData() {}, async clearCache() {}, fetch };
  return createWebsite({ BrowserWindow, session: { fromPartition: () => ses }, appFolder: folder, testSite: true });
}

export async function openApp({ data }) {
  process.env.LOT_CURRENT_DATA = data;
  process.env.LOT_CURRENT_TEST_SITE = '1';
  if (desktopDir) {
    const { app, page } = await launchDesktop(desktopDir);
    return { page, electron: app, close: () => app.close() };
  }
  if (exe) {
    const child = spawn(exe, ['--remote-debugging-port=9334'], { stdio: 'inherit', env: process.env });
    for (let i = 0; i < 120; i += 1) {
      await new Promise((ok) => setTimeout(ok, 1000));
      const pages = await fetch('http://127.0.0.1:9334/json/list').then((r) => r.json(), () => []);
      if (pages.some((p) => /\/demo\/app\.html/.test(p.url))) break;
    }
    const browser = await chromium.connectOverCDP('http://127.0.0.1:9334');
    const page = browser.contexts().flatMap((c) => c.pages()).find((p) => /\/demo\/app\.html/.test(p.url()));
    assert.ok(page, 'the application window is open');
    return {
      page,
      close: async () => {
        await page.close().catch(() => {}); // the window's own close, so it saves as it would for a person
        await new Promise((ok) => setTimeout(ok, 1500));
        await browser.close().catch(() => {});
        if (child.exitCode === null) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        await new Promise((ok) => setTimeout(ok, 1500));
      },
    };
  }
  const { startServer } = await import('../../demo/serve.mjs');
  const server = await startServer({ port: 0, root: DEFAULT_OUT });
  const browser = await chromium.launch({ executablePath: process.env.LOTSYNC_CHROME || undefined });
  const context = await browser.newContext({ viewport: { width: 1536, height: 792 } });
  const website = standIn(context, DEFAULT_OUT);
  const store = createStore(data);
  const page = await context.newPage();
  const pack = (r) => (r.ok ? { ...r, body: Buffer.from(r.body).toString('base64') } : r);
  const answers = { saved: () => store.read(), save: (d) => store.write(d), open: (l) => website.open(l), letPersonAnswer: () => website.letPersonAnswer(), run: (s, a) => website.run(s, a), fetch: async (u, i) => pack(await website.request(u, i)), forget: async (how) => { website.close(); if (!(how && how.keepSaved)) store.clear(); if (how && how.signOut) await website.forget(); }, openLink: () => true, notify: () => {} };
  await page.exposeFunction('__app', (name, args) => answers[name](...args));
  await page.addInitScript((names) => {
    if (window !== window.top) return;
    window.lotCurrentDesktop = Object.fromEntries(names.map((n) => [n, (...args) => window.__app(n, args)]));
    const ask = window.lotCurrentDesktop.fetch;
    window.lotCurrentDesktop.fetch = async (...a) => { const r = await ask(...a); return r.ok ? { ...r, body: Uint8Array.from(atob(r.body), (c) => c.charCodeAt(0)).buffer } : r; };
  }, Object.keys(answers));
  await page.goto(`http://127.0.0.1:${server.address().port}/demo/app.html`);
  return { page, close: async () => { await page.close({ runBeforeUnload: false }); await browser.close(); server.close(); } };
}
