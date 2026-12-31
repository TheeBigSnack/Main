// A real website, from the link to the next morning: the walk of the Website
// screen on a mock dealership (test/e2e/mock-dealer-site.mjs) that runs on
// this computer. It never goes near a real dealership or Facebook.
//
//   npm run test:live                                  the page in Chromium, the
//                                                      website part (lib/website.cjs)
//                                                      over a Playwright page
//   LOT_CURRENT_DESKTOP=<desktop/> node desktop/scripts/live-walk.mjs
//                                                      the Electron window itself
//   LOT_CURRENT_EXE=<the .exe> node desktop/scripts/live-walk.mjs
//                                                      the packaged file
//
// What it checks: links that are refused, a page with no cars, the key and the
// first scan, a post, the check that comes due by itself, everything still
// there after a restart, a website that is down at the start, Disconnect.

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startMockSite } from '../../test/e2e/mock-dealer-site.mjs';
import { bundle, DEFAULT_OUT, REPO_DIR } from './bundle.mjs';
import { launchDesktop } from './launch.mjs';

const require = createRequire(import.meta.url);
const desktopDir = process.env.LOT_CURRENT_DESKTOP || '';
const exe = process.env.LOT_CURRENT_EXE || '';
const shots = join(REPO_DIR, 'demo', 'screenshots');
mkdirSync(shots, { recursive: true });
const data = mkdtempSync(join(tmpdir(), 'lot-current-live-'));
const savedFile = join(data, 'lot-current.json');
process.env.LOT_CURRENT_DATA = data;
process.env.LOT_CURRENT_TEST_SITE = '1';

// ---------- three ways to open the application ----------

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
  const ses = { setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, on() {}, webRequest: { onBeforeRequest() {} }, fetch };
  return createWebsite({ BrowserWindow, session: { fromPartition: () => ses }, appFolder: folder, testSite: true });
}

async function openApp() {
  if (desktopDir) {
    const { app, page } = await launchDesktop(desktopDir);
    return { page, close: () => app.close() };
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
  const answers = { saved: () => store.read(), save: (d) => store.write(d), open: (l) => website.open(l), letPersonAnswer: () => website.letPersonAnswer(), run: (s, a) => website.run(s, a), fetch: async (u, i) => pack(await website.request(u, i)), forget: (how) => { website.close(); if (!(how && how.keepSaved)) store.clear(); }, openLink: () => true, notify: () => {} };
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

// ---------- the walk ----------

if (!exe) await bundle();
const mock = await startMockSite();
const siteUrl = `http://127.0.0.1:${mock.address().port}/used-vehicles/`;
const scenario = (name) => fetch(new URL(`/scenario?name=${name}`, siteUrl));
await scenario('day1');
const empty = createServer((req, res) => {
  if (req.url === '/ask') { res.writeHead(403, { 'content-type': 'text/html' }); return res.end(`<title>Check</title><button id="person" onclick="location.href='${siteUrl}'">I am a person</button>`); }
  res.writeHead(req.url === '/gone' ? 404 : 200, { 'content-type': 'text/html' });
  return res.end('<title>Bakery</title><h1>Bread</h1>');
});
await new Promise((ok) => empty.listen(0, '127.0.0.1', ok));
const emptyUrl = `http://127.0.0.1:${empty.address().port}/`;

let app = await openApp();
let { page } = app;
const errors = [];
const watch = () => {
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.setDefaultTimeout(40000);
};
watch();
const inv = () => page.frameLocator('#popupFrame');
const panel = () => page.frameLocator('#panelFrame');
const state = () => page.textContent('#engineState');
const shot = (name) => page.screenshot({ path: join(shots, name) });
const stateIs = (re) => page.waitForFunction((s) => new RegExp(s).test(document.getElementById('engineState').textContent), re.source, { timeout: 60000 });
const clicks = () => page.evaluate(() => ['publish', 'update', 'markSold', 'delete'].map((k) => Number(sessionStorage.getItem(`lotSyncSandbox.${k}Clicks`) || 0)));

try {
  // ---- 1. The app opens on the ignition; links that are no dealership are refused ----
  await page.waitForSelector('body[data-wired]');
  assert.equal(await page.textContent('#screenTitle'), 'Website');
  assert.equal(await page.locator('#sidepanel').isVisible(), false);
  await shot('live-01-ignition.png');
  await page.click('#startEngine');
  assert.match(await state(), /Paste the link/);
  await page.fill('#siteLink', siteUrl);
  await page.click('#startEngine');
  assert.match(await state(), /Add your name and role/);
  await page.fill('#yourName', 'Sam');
  for (const [link, why] of [['https://www.facebook.com/marketplace', /Facebook link/], ['https://192.168.1.1/', /doesn't look like a dealership/], [emptyUrl + 'gone', /no page at that link/], [emptyUrl, /can't read the cars on this page/]]) {
    await page.fill('#siteLink', link);
    await page.click('#startEngine');
    await stateIs(why);
    await page.waitForFunction(() => !document.getElementById('startEngine').disabled);
    assert.equal(existsSync(savedFile), false, 'nothing is saved for a link that did not work');
  }
  await shot('live-02-refused.png');

  // ---- 2. The website asks who is there; the person answers it, the key has turned, the lot is read ----
  await page.fill('#siteLink', emptyUrl + 'ask');
  await page.click('#startEngine');
  await page.waitForFunction(() => document.getElementById('hand').style.visibility === 'visible');
  for (const [n, ms] of [['a-hand', 900], ['b-carry', 500], ['c-turn', 700]]) { await page.waitForTimeout(ms); await shot(`live-03${n}.png`); }
  await stateIs(/wants to check who's visiting/);
  const browser = page.context().browser();
  const asks = (browser && browser.contexts().length ? browser.contexts() : [page.context()]).flatMap((c) => c.pages()).find((p) => /\/ask$/.test(p.url()));
  await asks.click('#person'); // the person
  await stateIs(/It's running/);
  await page.waitForTimeout(1000);
  await shot('live-04-running.png');
  assert.match(await page.textContent('#runNext'), /in (3 h 0|2 h 59) min/);
  const cars = Number(await page.textContent('#carsNum'));
  assert.ok(cars >= 5, `the gauge shows the lot (${cars})`);
  assert.equal(await page.locator('#linkForm').isVisible(), false);
  assert.match(await page.textContent('#banner'), /Real inventory from .+ practice copy: nothing is posted to Facebook/);
  assert.equal(await page.locator('#practice').isVisible(), false, 'no practice controls on a real lot');

  // ---- 3. A car is posted on the practice form, with the website's photos ----
  await page.click('#seeInventory');
  assert.equal(await page.textContent('#screenTitle'), 'Inventory');
  await shot('live-05-inventory.png');
  await inv().locator('[data-action="openPost"]').first().click();
  // set-up is this screen, so the posting rules are read and ticked before the first post
  await panel().locator('#rulesRead').check();
  await panel().locator('#rulesContinue').click();
  await panel().locator('#openForm').click();
  await panel().locator('#photos.done').waitFor();
  assert.match(await panel().locator('#photos').textContent(), /\d/);
  await shot('live-06-form.png');
  assert.deepEqual(await clicks(), [0, 0, 0, 0], 'nothing was clicked for the person');
  const form = page.frameLocator('iframe.tab.active');
  await form.locator('#publish').click(); // the person
  await panel().locator('#confirmPosted').click();
  await page.click('[data-go="mine"]');
  assert.equal(await page.textContent('[data-count="mine"]'), '1');

  // ---- 4. Three hours later the website is checked by itself ----
  await scenario('day2');
  await page.evaluate(() => { const a = window.__lotSyncHub.alarms; const n = 'lot-sync-rescan'; a.set(n, { ...a.get(n), scheduledTime: Date.now() - 1 }); const k = 'sites'; const s = window.__lotSyncHub.storageGet('local', k)[k]; for (const o of Object.values(s)) { o.lastScan = new Date(Date.now() - 3 * 3600e3).toISOString(); o.lastAttempt = null; } window.__lotSyncHub.storageSet('local', { [k]: s }); });
  await page.waitForFunction(() => Number(document.querySelector('[data-count="todo"]').textContent) > 0, null, { timeout: 40000 });
  // the timer asked for it, not a person (written just after the to-do list)
  await page.waitForFunction(() => Object.values(window.__lotSyncHub.storageGet('local', 'sites').sites)[0].lastReason === 'alarm', null, { timeout: 20000 });
  await page.click('[data-go="todo"]');
  await shot('live-07-todo.png');
  await page.click('#goEngine');
  await page.waitForTimeout(6000);
  assert.match(await page.textContent('#runNext'), /in (3 h 0|2 h 59) min/);

  // ---- 5. Closed and opened again: the same website, the same lists ----
  await page.waitForTimeout(800);
  await app.close();
  const kept = JSON.parse(readFileSync(savedFile, 'utf8'));
  assert.equal(kept.url, siteUrl);
  app = await openApp();
  page = app.page;
  watch();
  await page.waitForFunction(() => document.getElementById('screenTitle').textContent === 'Inventory' && document.body.dataset.live, null, { timeout: 60000 });
  assert.equal(await page.textContent('[data-count="mine"]'), '1', 'the posted car is still there');
  assert.ok(Number(await page.textContent('[data-count="todo"]')) > 0);
  assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('lotSyncSandbox.listings')) && 1), 1, 'and so is its practice listing');

  // ---- 6. The website is down at the next start: it says so and keeps the lists ----
  await app.close();
  await new Promise((ok) => { mock.closeAllConnections(); mock.close(ok); });
  app = await openApp();
  page = app.page;
  watch();
  await stateIs(/still saved/);
  assert.equal(JSON.parse(readFileSync(savedFile, 'utf8')).url, siteUrl);
  assert.equal(await page.inputValue('#yourName'), 'Sam');
  await page.waitForFunction(() => !document.getElementById('startEngine').disabled);
  await page.click('#startEngine');
  await page.waitForTimeout(2500);
  await page.waitForFunction(() => !document.getElementById('startEngine').disabled);
  assert.ok(existsSync(savedFile), 'a second failed try keeps the lists too');
  const again = await startMockSite(Number(new URL(siteUrl).port));
  await page.click('#startEngine');
  await stateIs(/It's running/);
  assert.equal(await page.textContent('[data-count="mine"]'), '1');

  // ---- 7. Disconnect: gone from this computer, and the practice dealership is back ----
  await page.click('#changeSite');
  await shot('live-08-disconnect.png');
  await page.click('#offYes');
  await stateIs(/Paste your link/);
  assert.equal(existsSync(savedFile), false);
  await page.waitForFunction(() => !document.getElementById('usePractice').disabled);
  await page.click('#usePractice');
  assert.match(await page.textContent('#banner'), /Sandbox with sample data/);
  await inv().locator('#scan').click();
  await inv().locator('.banner.info').waitFor();
  assert.equal(await page.textContent('[data-count="ready"]'), '4');
  assert.equal(existsSync(savedFile), false, 'practice data is never saved');
  again.closeAllConnections();
  again.close();

  // the browser logs a refused connection to a website that is down; anything else is a fault
  assert.deepEqual(errors.filter((e) => !/ERR_CONNECTION_REFUSED|ERR_INVALID_URL/.test(e)), []);
  console.log('Live walk passed. Screenshots in demo/screenshots/live-*.png');
} catch (e) {
  await shot('live-failure.png').catch(() => {});
  console.error('State:', await state().catch(() => ''), '\nErrors:', errors.slice(0, 8));
  throw e;
} finally {
  await app.close().catch(() => {});
  empty.close();
  if (mock.listening) mock.close();
  rmSync(data, { recursive: true, force: true });
}
