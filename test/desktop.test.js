// The Windows desktop shell (desktop/): the rules its window keeps, what
// goes into its bundle, and the packaging settings. The window itself is run
// by `npm run test:desktop` (desktop/scripts/check.mjs), which needs Electron;
// these tests need only Node.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DESKTOP = join(ROOT, 'desktop');
const require = createRequire(import.meta.url);
const guard = require(join(DESKTOP, 'lib', 'guard.cjs'));
const { bundle, keepEntry, BUNDLED_FOLDERS } = await import(
  new URL('../desktop/scripts/bundle.mjs', import.meta.url).href
);

const ORIGIN = guard.appOrigin(54321);

test('the window loads only the app itself and about:blank', () => {
  assert.equal(ORIGIN, 'http://127.0.0.1:54321');
  assert.equal(guard.isAppUrl('http://127.0.0.1:54321/demo/', ORIGIN), true);
  assert.equal(guard.isAppUrl('http://127.0.0.1:54321/demo/site/index.html#/used-vehicles/', ORIGIN), true);
  assert.equal(guard.isAppUrl('about:blank', ORIGIN), true);
  assert.equal(guard.isAppUrl('https://www.facebook.com/marketplace/create/vehicle', ORIGIN), false);
  assert.equal(guard.isAppUrl('https://www.ronlewischryslerdodgejeepramwaynesburg.com/used-vehicles/', ORIGIN), false);
  // another port on the same machine is another origin
  assert.equal(guard.isAppUrl('http://127.0.0.1:54322/demo/', ORIGIN), false);
  assert.equal(guard.isAppUrl('http://localhost:54321/demo/', ORIGIN), false);
  assert.equal(guard.isAppUrl('not a url', ORIGIN), false);
});

test('the window makes requests only to the app itself and inline data or blob resources', () => {
  assert.equal(guard.isAllowedRequest('http://127.0.0.1:54321/demo/chrome-shim.js', ORIGIN), true);
  assert.equal(guard.isAllowedRequest('data:image/png;base64,AAAA', ORIGIN), true);
  assert.equal(guard.isAllowedRequest('blob:http://127.0.0.1:54321/abc', ORIGIN), true);
  for (const url of [
    'https://www.facebook.com/favicon.ico',
    'https://m.facebook.com/marketplace/',
    'https://lkibnrnxkxapbcqgiztt.supabase.co/rest/v1/accounts',
    'https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVin/1FTSAMPL9LE000001',
    'https://www.ronlewischryslerdodgejeepramwaynesburg.com/used-vehicles/',
    'http://127.0.0.1:9/anything',
    'ws://127.0.0.1:54321/socket',
    'file:///etc/passwd',
    'garbage',
  ]) {
    assert.equal(guard.isAllowedRequest(url, ORIGIN), false, `refused: ${url}`);
  }
});

test('the bundle keeps the sandbox and the extension, and nothing else', () => {
  assert.deepEqual(BUNDLED_FOLDERS, ['demo', 'extension']);
  assert.equal(keepEntry('/x/demo/index.html'), true);
  assert.equal(keepEntry('/x/demo/chrome-shim.js'), true);
  assert.equal(keepEntry('/x/extension/src/cap.js'), true);
  assert.equal(keepEntry('/x/demo/drive.mjs'), false, 'the test driver is not shipped');
  assert.equal(keepEntry('/x/demo/screenshots'), false, 'the drive screenshots are not shipped');
  assert.equal(keepEntry('/x/extension/src/cap.test.js'), false);
  assert.equal(keepEntry('/x/extension/.env'), false, 'no secrets file, ever');
  assert.equal(keepEntry('/x/extension/.env.local'), false);
  assert.equal(keepEntry('/x/extension/node_modules'), false);
});

test('a bundle copies the sandbox and the extension side by side, without drive.mjs or screenshots', async () => {
  const out = mkdtempSync(join(tmpdir(), 'lotcurrent-bundle-'));
  try {
    await bundle({ outDir: join(out, 'app') });
    const app = join(out, 'app');
    for (const file of [
      'demo/index.html',
      'demo/serve.mjs',
      'demo/chrome-shim.js',
      'demo/site/index.html',
      'demo/site-standard/index.html',
      'demo/marketplace/create.html',
      'extension/manifest.json',
      'extension/popup.html',
      'extension/sidepanel.html',
      'extension/background.js',
    ]) {
      assert.ok(existsSync(join(app, file)), `bundled: ${file}`);
    }
    assert.equal(existsSync(join(app, 'demo', 'drive.mjs')), false);
    assert.equal(existsSync(join(app, 'demo', 'screenshots')), false);
    // the bundle has no file that a test or a secret would be in
    const names = [];
    const walk = (dir) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        else names.push(entry);
      }
    };
    walk(app);
    assert.deepEqual(names.filter((n) => /\.test\.|^\.env/.test(n)), []);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('the desktop package pins Electron, names its entry and builds only the bundle', () => {
  const pkg = JSON.parse(readFileSync(join(DESKTOP, 'package.json'), 'utf8'));
  assert.equal(pkg.main, 'main.cjs');
  assert.match(pkg.devDependencies.electron, /^\d+\.\d+\.\d+$/, 'Electron is pinned to one version');
  assert.ok(pkg.devDependencies['electron-builder'], 'electron-builder packages the Windows file');
  assert.equal(pkg.dependencies, undefined, 'the shell has no runtime dependencies');
  const builder = JSON.parse(readFileSync(join(DESKTOP, 'electron-builder.json'), 'utf8'));
  assert.equal(builder.productName, 'Lot Current');
  assert.equal(builder.asar, false);
  assert.deepEqual(builder.win.target, [{ target: 'portable', arch: ['x64'] }]);
  assert.ok(builder.files.includes('build/app/**/*'));
  assert.ok(!builder.files.some((f) => /\.env|backend|supabase|legal/.test(f)), 'the build ships no backend or legal folder');
});

test('the shell and its scripts parse as Node code', () => {
  for (const file of ['main.cjs', 'lib/guard.cjs', 'scripts/bundle.mjs', 'scripts/launch.mjs', 'scripts/check.mjs']) {
    execFileSync(process.execPath, ['--check', resolve(DESKTOP, file)], { stdio: 'pipe' });
  }
});
