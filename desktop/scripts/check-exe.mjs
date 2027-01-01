// Runs the installer the way a person does (silently), times how long the
// installed app takes to open, and runs the walks in its window: the whole
// practice walk, then the Website screen's (live-walk.mjs). Windows only;
// build it first (npm run dist:win).
//
//   node desktop/scripts/check-exe.mjs

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { DESKTOP_DIR, REPO_DIR } from './bundle.mjs';

const PORT = 9333;
const address = `http://127.0.0.1:${PORT}`;
const dist = join(DESKTOP_DIR, 'dist');
const setup = readdirSync(dist).find((f) => /^LotCurrent-Setup-.*\.exe$/.test(f));
if (!setup) throw new Error('No LotCurrent-Setup-*.exe in desktop/dist. Run npm run dist:win in desktop/ first.');

const seconds = (from) => ((Date.now() - from) / 1000).toFixed(1);
let from = Date.now();
const installed = spawnSync(join(dist, setup), ['/S'], { stdio: 'inherit' });
if (installed.status !== 0) throw new Error(`The installer ended with ${installed.status}.`);
const programs = join(process.env.LOCALAPPDATA, 'Programs');
const exe = readdirSync(programs).map((d) => join(programs, d, 'Lot Current.exe')).find((f) => existsSync(f));
if (!exe) throw new Error(`Lot Current.exe is not under ${programs}.`);
console.log(`${setup} (${Math.round(statSync(join(dist, setup)).size / 1e6)} MB) installed in ${seconds(from)} s.`);

async function open() {
  from = Date.now();
  const app = spawn(exe, [`--remote-debugging-port=${PORT}`], { stdio: 'inherit' });
  while (Date.now() - from < 120000) {
    const pages = await fetch(`${address}/json/list`).then((r) => r.json(), () => []);
    if (pages.some((p) => /\/demo\/app\.html/.test(p.url))) {
      // open is when its screen is drawn and its buttons work, not when the window exists
      const browser = await chromium.connectOverCDP(address);
      const page = browser.contexts()[0].pages().find((p) => /\/demo\/app\.html/.test(p.url()));
      await page.waitForSelector('body[data-wired]');
      await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
      const took = seconds(from);
      await browser.close(); // lets go of it; the app stays open
      return { app, took };
    }
    await new Promise((ok) => setTimeout(ok, 100));
  }
  throw new Error('The window did not open within 2 minutes.');
}
const end = async (app) => {
  spawnSync('taskkill', ['/pid', String(app.pid), '/T', '/F'], { stdio: 'ignore' });
  await new Promise((ok) => setTimeout(ok, 1500));
};

let app = null;
let status = 1;
try {
  for (const which of ['first', 'second', 'third']) {
    if (app) await end(app);
    const opened = await open();
    app = opened.app;
    console.log(`Its window opened, ready to use, after ${opened.took} s (${which} start).`);
  }
  status = spawnSync(process.execPath, [join(REPO_DIR, 'demo', 'drive.mjs')], { cwd: REPO_DIR, stdio: 'inherit', env: { ...process.env, LOT_CURRENT_CDP: address } }).status ?? 1;
} finally {
  if (app) await end(app);
}
if (status === 0) {
  status = spawnSync(process.execPath, [join(DESKTOP_DIR, 'scripts', 'live-walk.mjs')], { cwd: REPO_DIR, stdio: 'inherit', env: { ...process.env, LOT_CURRENT_EXE: exe } }).status ?? 1;
}
console.log(status === 0 ? 'The packaged app passed.' : 'The packaged app failed the walk.');
process.exit(status);
