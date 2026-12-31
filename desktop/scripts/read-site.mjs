// One visit to one real dealership website with the Electron window: types the
// link, turns the key, and prints what was read. It opens the first ready car
// on the practice listing form to see its photos arrive, and stops there:
// nothing is published anywhere. For the owner's own check of a website, with
// that dealership's agreement; not part of any automatic test.
//
//   node desktop/scripts/read-site.mjs https://www.example.com/used-vehicles/

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundle, DESKTOP_DIR } from './bundle.mjs';
import { launchDesktop } from './launch.mjs';

const link = process.argv[2];
if (!link) throw new Error('Give the link to a used inventory page.');
const data = mkdtempSync(join(tmpdir(), 'lot-current-read-'));
process.env.LOT_CURRENT_DATA = data;
await bundle();
const { app, page } = await launchDesktop(DESKTOP_DIR);
let ok = false;
try {
  await page.waitForSelector('body[data-wired]');
  await page.fill('#siteLink', link);
  await page.fill('#yourName', 'Test');
  await page.click('#startEngine');
  await page.waitForFunction(() => !document.getElementById('startEngine').disabled, null, { timeout: 240000 });
  console.log('Said:', await page.textContent('#engineState'));
  if (await page.locator('#running').isVisible()) {
    console.log('Used cars:', await page.textContent('#carsNum'), '· ready to post:', await page.textContent('#readyNum'), '· next check:', await page.textContent('#runNext'));
    // the same read the 3-hour check makes, now
    const again = await page.evaluate(() => window.__lotSyncHub.sendMessage(null, { type: 'rescanNow', origin: Object.keys(window.__lotSyncHub.storageGet('local', 'sites').sites)[0], reason: 'alarm' }));
    console.log('The automatic check:', JSON.stringify({ ok: again && again.ok, cars: again && again.cars, error: again && again.error, warnings: again && again.warnings }));
    await page.click('#seeInventory');
    await page.frameLocator('#popupFrame').locator('[data-action="openPost"]').first().click();
    const panel = page.frameLocator('#panelFrame');
    await panel.locator('#rulesRead').check({ timeout: 60000 });
    await panel.locator('#rulesContinue').click();
    await panel.locator('#openForm').click({ timeout: 60000 });
    await panel.locator('#photos.done').waitFor({ timeout: 120000 });
    console.log('Photos on the practice form:', (await panel.locator('#photos').textContent()).replace(/\s+/g, ' ').trim().slice(0, 200));
    ok = Boolean(again && again.ok);
  }
} finally {
  await app.close();
  rmSync(data, { recursive: true, force: true });
}
process.exit(ok ? 0 : 1);
