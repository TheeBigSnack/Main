// The application on the other kinds of dealership website it can read, and on
// a lot of 150 cars: link, first scan, a photo on the practice form, a rescan
// by the timer after a car sold. Every website is a mock on this computer.
//
//   npm run test:live          runs this after live-walk.mjs

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startMockPlatformSite, PLATFORM_LOT } from '../../test/e2e/mock-platform-sites.mjs';
import { startMockStandardSite } from '../../test/e2e/mock-standard-site.mjs';
import { platformCars } from '../../test/platformSites.js';
import { bundle, REPO_DIR } from './bundle.mjs';
import { openApp } from './live-app.mjs';

if (!process.env.LOT_CURRENT_EXE && !process.env.LOT_CURRENT_DESKTOP) await bundle();
const shots = join(REPO_DIR, 'demo', 'screenshots');
mkdirSync(shots, { recursive: true });

const BIG = platformCars(150, { from: 1 });
const SITES = [
  { name: 'DealerOn', start: () => startMockPlatformSite('dealerOn'), path: '/searchused.aspx', cars: PLATFORM_LOT.length },
  { name: 'Dealer.com', start: () => startMockPlatformSite('dealerCom'), path: '/used-inventory/index.htm', cars: PLATFORM_LOT.length },
  { name: 'standard data, from its home page', start: () => startMockStandardSite(), path: '/', cars: 5 },
  { name: 'a lot of 150', start: () => startMockPlatformSite('dealerCom', 0, BIG, 24), path: '/used-inventory/index.htm', cars: BIG.length, big: true },
  { name: 'a list too long to read whole', start: () => startMockPlatformSite('dealerCom', 0, BIG), path: '/used-inventory/index.htm', cars: 100, part: true },
];

for (const site of SITES) {
  const data = mkdtempSync(join(tmpdir(), 'lot-current-platform-'));
  const server = await site.start();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const app = await openApp({ data });
  const { page } = app;
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.setDefaultTimeout(60000);
  try {
    await page.waitForSelector('body[data-wired]');
    await page.fill('#siteLink', origin + site.path);
    await page.fill('#yourName', 'Sam');
    const began = Date.now();
    await page.click('#startEngine');
    await page.waitForFunction(() => !document.getElementById('startEngine').disabled, null, { timeout: 180000 });
    assert.match(await page.textContent('#engineState'), site.part ? /only part of your lot/ : /It's running/, site.name);
    if (site.part) { assert.match(await page.textContent('#runNote'), /\d/); console.log('  says:', await page.textContent('#runNote')); }
    const took = Date.now() - began;
    const cars = Number(await page.textContent('#carsNum'));
    if (site.cars) assert.ok(cars >= site.cars, `${site.name}: ${cars} cars`);
    const ready = Number(await page.textContent('#readyNum'));
    assert.ok(ready > 0, `${site.name}: none ready`);
    await page.click('#seeInventory');
    if (site.big) await page.screenshot({ path: join(shots, 'live-09-big-lot.png') });
    await page.frameLocator('#popupFrame').locator('[data-action="openPost"]').first().click();
    const panel = page.frameLocator('#panelFrame');
    await panel.locator('#rulesRead').check();
    await panel.locator('#rulesContinue').click();
    await panel.locator('#openForm').click();
    await panel.locator('#photos.done').waitFor();
    const clicks = await page.evaluate(() => ['publish', 'update', 'markSold', 'delete'].map((k) => Number(sessionStorage.getItem(`lotSyncSandbox.${k}Clicks`) || 0)));
    assert.deepEqual(clicks, [0, 0, 0, 0]);

    await fetch(`${origin}/scenario?name=day2`);
    await page.evaluate(() => {
      const hub = window.__lotSyncHub;
      const { sites } = hub.storageGet('local', 'sites');
      for (const o of Object.values(sites)) { o.lastScan = new Date(Date.now() - 181 * 60e3).toISOString(); o.lastAttempt = null; }
      hub.storageSet('local', { sites });
    });
    await page.waitForFunction(() => { const o = Object.values(window.__lotSyncHub.storageGet('local', 'sites').sites)[0]; return o.lastReason === 'alarm' || o.lastError; }, null, { timeout: 120000 });
    const after = await page.evaluate(() => Object.values(window.__lotSyncHub.storageGet('local', 'sites').sites)[0]);
    assert.equal(after.lastError, null, `${site.name}: the timed check`);
    assert.deepEqual(errors, [], site.name);
    await page.waitForTimeout(800);
    console.log(`${site.name}: ${cars} cars, ${ready} ready, first scan ${(took / 1000).toFixed(1)} s, saved ${Math.round(statSync(join(data, 'lot-current.json')).size / 1024)} KB`);
  } catch (e) {
    await page.screenshot({ path: join(shots, 'live-platform-failure.png') }).catch(() => {});
    console.error(site.name, '| said:', await page.textContent('#engineState').catch(() => ''), '|', errors.slice(0, 5));
    throw e;
  } finally {
    await app.close().catch(() => {});
    server.closeAllConnections();
    server.close();
    rmSync(data, { recursive: true, force: true });
  }
}
console.log('Live platforms passed.');
