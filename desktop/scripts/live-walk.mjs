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
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startMockSite } from '../../test/e2e/mock-dealer-site.mjs';
import { bundle, REPO_DIR } from './bundle.mjs';
import { openApp } from './live-app.mjs';

const exe = process.env.LOT_CURRENT_EXE || '';
const shots = join(REPO_DIR, 'demo', 'screenshots');
mkdirSync(shots, { recursive: true });
const data = mkdtempSync(join(tmpdir(), 'lot-current-live-'));
const savedFile = join(data, 'lot-current.json');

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

let app = await openApp({ data });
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
  for (const [n, ms] of [['a-hand', 250], ['b-carry', 250], ['c-turn', 400]]) { await page.waitForTimeout(ms); await shot(`live-03${n}.png`); }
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

  // ---- 4b. A check that fails is tried once more after ten minutes, and only once ----
  const back = (minutes, error) => page.evaluate(([m, e]) => { const hub = window.__lotSyncHub; const { sites } = hub.storageGet('local', 'sites'); const o = Object.values(sites)[0]; o.lastAttempt = new Date(Date.now() - m * 60e3).toISOString(); o.lastError = e; hub.storageSet('local', { sites }); }, [minutes, error]);
  const siteNow = () => page.evaluate(() => Object.values(window.__lotSyncHub.storageGet('local', 'sites').sites)[0]);
  await back(4, 'Failed to fetch');
  await page.waitForFunction(() => /^in [56] min$/.test(document.getElementById('runNext').textContent), null, { timeout: 15000 });
  assert.match(await state(), /last check failed/);
  await back(11, 'Failed to fetch');
  await page.waitForFunction(() => !Object.values(window.__lotSyncHub.storageGet('local', 'sites').sites)[0].lastError, null, { timeout: 30000 });
  await stateIs(/It's running/);
  await back(11, 'Failed to fetch'); // the second failure in a row
  await page.waitForTimeout(7000);
  assert.equal((await siteNow()).lastError, 'Failed to fetch', 'no third try before the next 3-hour check');
  assert.match(await page.textContent('#runNext'), /^in (3 h 0|2 h [45]\d) min$/);
  await page.click('#checkNow');
  await stateIs(/It's running/);
  await page.waitForFunction(() => !document.getElementById('checkNow').disabled);
  await page.waitForTimeout(6000);

  // ---- 5. Closed and opened again: the same website, the same lists ----
  await page.waitForTimeout(800);
  await app.close();
  const kept = JSON.parse(readFileSync(savedFile, 'utf8'));
  assert.equal(kept.url, siteUrl);
  app = await openApp({ data });
  page = app.page;
  watch();
  await page.waitForFunction(() => document.getElementById('screenTitle').textContent === 'Inventory' && document.body.dataset.live, null, { timeout: 60000 });
  assert.equal(await page.textContent('[data-count="mine"]'), '1', 'the posted car is still there');
  assert.ok(Number(await page.textContent('[data-count="todo"]')) > 0);
  assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('lotSyncSandbox.listings')) && 1), 1, 'and so is its practice listing');

  // ---- 6. The website is down at the next start: the saved lot is there at once, says it is old, and recovers ----
  await app.close();
  await new Promise((ok) => { mock.closeAllConnections(); mock.close(ok); });
  app = await openApp({ data });
  page = app.page;
  watch();
  await page.waitForFunction(() => document.getElementById('screenTitle').textContent === 'Inventory' && document.body.dataset.live);
  assert.equal(await page.textContent('[data-count="mine"]'), '1');
  await page.waitForFunction(() => !document.getElementById('offNote').hidden);
  assert.match(await page.textContent('#offNote'), /didn't open, so this is your lot from the last check/);
  await page.click('#goEngine');
  await shot('live-10-offline.png');
  assert.match(await page.textContent('#runNote'), /^The website is not answering right now\. It tries again by itself/);
  await stateIs(/didn't open/);
  await page.click('#checkNow');
  await page.waitForFunction(() => !document.getElementById('checkNow').disabled);
  assert.match(await state(), /didn't open/);
  assert.equal(JSON.parse(readFileSync(savedFile, 'utf8')).url, siteUrl, 'a failed try keeps the lists');
  const again = await startMockSite(Number(new URL(siteUrl).port));
  await page.click('#checkNow');
  await stateIs(/It's running/);
  assert.equal(await page.locator('#offNote').getAttribute('hidden'), '');
  assert.equal(await page.textContent('[data-count="mine"]'), '1');

  // ---- 7. Disconnect: gone from this computer, and the practice dealership is back ----
  const cookies = () => app.electron.evaluate(({ session }) => session.fromPartition('persist:website').cookies.get({}).then((c) => c.length));
  if (app.electron) {
    await app.electron.evaluate(({ session }, url) => session.fromPartition('persist:website').cookies.set({ url, name: 'visit', value: '1', expirationDate: Date.now() / 1000 + 9999 }), siteUrl);
    assert.equal(await cookies(), 1);
  }
  await page.click('#changeSite');
  await shot('live-08-disconnect.png');
  await page.click('#offYes');
  await stateIs(/Paste your link/);
  assert.equal(existsSync(savedFile), false);
  if (app.electron) assert.equal(await cookies(), 0, "the website's cookies went too");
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
