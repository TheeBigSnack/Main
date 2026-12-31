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
import { pngSize } from '../scripts/favicons.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DESKTOP = join(ROOT, 'desktop');
const require = createRequire(import.meta.url);
const guard = require(join(DESKTOP, 'lib', 'guard.cjs'));
const { windowSize } = require(join(DESKTOP, 'lib', 'windowSize.cjs'));
const { WORDING, applyWording } = await import(new URL('../desktop/scripts/wording.mjs', import.meta.url).href);
const { bundle, keepEntry, BUNDLED_FOLDERS, UI_FILES } = await import(
  new URL('../desktop/scripts/bundle.mjs', import.meta.url).href
);

const ORIGIN = guard.appOrigin(54321);

test('the window loads only the app itself and about:blank', () => {
  assert.equal(ORIGIN, 'http://127.0.0.1:54321');
  assert.equal(guard.isAppUrl('http://127.0.0.1:54321/demo/', ORIGIN), true);
  assert.equal(guard.isAppUrl('http://127.0.0.1:54321/demo/site/index.html#/used-vehicles/', ORIGIN), true);
  assert.equal(guard.isAppUrl('about:blank', ORIGIN), true);
  assert.equal(guard.isAppUrl('https://www.facebook.com/marketplace/create/vehicle', ORIGIN), false);
  assert.equal(guard.isAppUrl('https://www.example.com/used-vehicles/', ORIGIN), false);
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
    'https://example.supabase.co/rest/v1/accounts',
    'https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVin/1FTSAMPL9LE000001',
    'https://www.example.com/used-vehicles/',
    'http://127.0.0.1:9/anything',
    'ws://127.0.0.1:54321/socket',
    'file:///etc/passwd',
    'garbage',
  ]) {
    assert.equal(guard.isAllowedRequest(url, ORIGIN), false, `refused: ${url}`);
  }
});

test('the window grants copying text and no other permission', () => {
  assert.equal(guard.isAllowedPermission('clipboard-sanitized-write'), true);
  for (const p of ['clipboard-read', 'media', 'geolocation', 'notifications', 'openExternal', 'fullscreen', 'display-capture', '', undefined]) assert.equal(guard.isAllowedPermission(p), false, String(p));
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
      'demo/app.html',
      'demo/app.css',
      'demo/app.js',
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
  assert.equal(builder.win.icon, 'icon.png', "the file carries Lot Current's icon, not Electron's");
  assert.equal(builder.win.signExecutable, false, 'not signed: a certificate is a paid service the owner has to approve');
  assert.deepEqual(pngSize(readFileSync(join(DESKTOP, 'icon.png'))), { width: 256, height: 256 });
  assert.ok(builder.files.includes('build/app/**/*'));
  assert.ok(!builder.files.some((f) => /\.env|backend|supabase|legal/.test(f)), 'the build ships no backend or legal folder');
});

test('the shell and its scripts parse as Node code', () => {
  for (const file of ['main.cjs', 'lib/guard.cjs', 'scripts/bundle.mjs', 'scripts/launch.mjs', 'scripts/check.mjs', 'scripts/check-page.mjs', 'scripts/check-exe.mjs', 'scripts/wording.mjs', 'lib/windowSize.cjs']) {
    execFileSync(process.execPath, ['--check', resolve(DESKTOP, file)], { stdio: 'pipe' });
  }
});

const ui = (name) => readFileSync(join(DESKTOP, 'ui', name), 'utf8');

test('the application page has every element id the test-drive page has, since demo.js finds them by id', () => {
  const ids = (html) => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const app = ids(ui('app.html'));
  const wanted = ids(readFileSync(join(ROOT, 'demo', 'index.html'), 'utf8'));
  assert.deepEqual(wanted.filter((id) => !app.includes(id)), []);
  assert.equal(new Set(app).size, app.length, 'no id twice');
});

test('the application page loads the same scripts in the same order, then app.js, and nothing from outside', () => {
  const scripts = (html) => [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(scripts(ui('app.html')), [...scripts(readFileSync(join(ROOT, 'demo', 'index.html'), 'utf8')), 'app.js']);
  for (const file of UI_FILES) assert.doesNotMatch(ui(file), /(src|href)="https?:|url\(\s*['"]?https?:|@import/, file);
});

test('app.js clicks nothing on a listing: no Publish, Update, Delete or Mark as sold', () => {
  const code = ui('app.js').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(code, /publish|#update|mark ?-?sold|delete['"\])]|\.submit\(|requestSubmit|dispatchEvent/i);
  // every click it makes is on its own tab strip or on the inventory frame's own Settings button and tabs
  assert.deepEqual([...code.matchAll(/^.*\.click\(\).*$/gm)].map((m) => m[0].trim()), [
    'tab.click();',
    "if (view !== 'settings') doc.getElementById('settingsBtn').click(); // the button toggles",
    "doc.querySelector(`button[data-view=\"${go === 'ready' && !scanned() ? 'todo' : go}\"]`)?.click();",
  ]);
});

test('every wording replacement is found in its file, and a phrase that is gone fails the bundle', () => {
  for (const [file, entries] of Object.entries(WORDING)) {
    const source = readFileSync(join(ROOT, file), 'utf8');
    assert.notEqual(applyWording(file, source), source, file);
    for (const [find] of entries) assert.ok(find.trim().split(/\s+/).length > 1, `a phrase, not a lone word: ${find}`);
  }
  assert.throws(() => applyWording('x.js', 'nothing here', [['the old sentence', 'the new one']]), /expected 1 of this phrase in x\.js, found 0: "the old sentence"/);
  assert.throws(() => applyWording('x.js', 'a b a b', [['a b', 'c d']]), /found 2/);
});

test('the window fits the screen it opens on, down to a small laptop', () => {
  assert.deepEqual(windowSize({ width: 2560, height: 1400 }), { width: 1600, height: 1000, minWidth: 1100, minHeight: 640 });
  // 1920 x 1080 at 125 % scaling, less the taskbar
  assert.deepEqual(windowSize({ width: 1536, height: 824 }), { width: 1536, height: 824, minWidth: 1100, minHeight: 640 });
  assert.deepEqual(windowSize({ width: 1024, height: 600 }), { width: 1024, height: 600, minWidth: 1024, minHeight: 600 });
});
