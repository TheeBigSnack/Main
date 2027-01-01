// The desktop check: rebuilds the bundle, runs the sandbox walk (demo/drive.mjs)
// inside the desktop window instead of Chromium, then checks what only the
// window does: its title, and that the one network rule holds.
//
//   npm run test:desktop        (from the repository root)
//
// On Linux without a display, run it under a virtual one:
//   xvfb-run -a -s "-screen 0 1920x1080x24" npm run test:desktop
// Needs the desktop's dependencies (cd desktop && npm install) and the repo's
// (npm install at the root, for Playwright).

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { bundle, DESKTOP_DIR, REPO_DIR } from './bundle.mjs';
import { launchDesktop } from './launch.mjs';

function run(command, args, options) {
  return new Promise((ok, fail) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options });
    child.on('error', fail);
    child.on('exit', (code) => (code === 0 ? ok() : fail(new Error(`${command} ${args.join(' ')} exited ${code}`))));
  });
}

await bundle();
console.log('Bundle ready. Running the sandbox walk in the desktop window.');
await run(process.execPath, [join(REPO_DIR, 'demo', 'drive.mjs')], {
  cwd: REPO_DIR,
  env: { ...process.env, LOT_CURRENT_DESKTOP: DESKTOP_DIR },
});

console.log('Walk passed. Checking the window itself.');
const { app, page } = await launchDesktop(DESKTOP_DIR);
try {
  const title = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.getTitle())[0]);
  assert.equal(title, 'Lot Current', 'the window keeps the product name');

  // The one network rule (desktop/main.cjs, lockDownSession): a request to any
  // other address is cancelled by the window before it leaves. A second server
  // on another loopback port stands in for "anywhere else": the page's fetch
  // must reject and that server must never see a request. (A request to
  // Facebook would fail anyway in a container with no network, so it proves nothing.)
  let otherHits = 0;
  const other = createServer((req, res) => {
    otherHits += 1;
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('not the app');
  });
  await new Promise((ok) => other.listen(0, '127.0.0.1', ok));
  try {
    const elsewhere = `http://127.0.0.1:${other.address().port}/elsewhere.txt`;
    const outcome = await page.evaluate((url) => fetch(url, { cache: 'no-store' }).then(() => 'reached', () => 'refused'), elsewhere);
    assert.equal(outcome, 'refused', 'a request to another address does not get out of the window');
    await page.waitForTimeout(300);
    assert.equal(otherHits, 0, 'the other server never saw the request');
  } finally {
    other.close();
  }

  // The Copy buttons can write to the clipboard; nothing can read it.
  await page.bringToFront();
  const copied = await page.evaluate(() => navigator.clipboard.writeText('Lot Current').then(() => 'copied', (e) => e.message));
  assert.equal(copied, 'copied');
  const read = await page.evaluate(() => navigator.clipboard.readText().then(() => 'read', () => 'refused'));
  assert.equal(read, 'refused');

  // The window's own address still answers: the sandbox is served by the app.
  const own = await page.evaluate(() => fetch('../extension/manifest.json', { cache: 'no-store' }).then((r) => r.status));
  assert.equal(own, 200, 'the app serves its own files');
  // What the page can ask of the app is refused where it must be: a function that is no reader, Facebook, and a link with no website open.
  const asked = await page.evaluate(async () => {
    const d = window.lotCurrentDesktop;
    const tries = {
      code: await d.run('function probeInPage() { document.title = "x"; }', []).then(() => 'ran', () => 'refused'),
      facebook: (await d.fetch('https://www.facebook.com/', {})).ok ? 'reached' : 'refused',
      network: (await d.fetch('http://192.168.0.1/', {})).ok ? 'reached' : 'refused',
      link: (await d.openLink('https://www.example.com/')) ? 'opened' : 'refused',
      inFrame: document.getElementById('panelFrame').contentWindow.lotCurrentDesktop ? 'there' : 'refused',
    };
    return tries;
  });
  assert.deepEqual(asked, { code: 'refused', facebook: 'refused', network: 'refused', link: 'refused', inFrame: 'refused' });
  console.log('Desktop checks passed.');
} finally {
  await app.close();
}

console.log('Now a real website, on a mock dealership.');
for (const script of ['live-walk.mjs', 'live-platforms.mjs']) {
  await run(process.execPath, [join(DESKTOP_DIR, 'scripts', script)], { cwd: REPO_DIR, env: { ...process.env, LOT_CURRENT_DESKTOP: DESKTOP_DIR } });
}
