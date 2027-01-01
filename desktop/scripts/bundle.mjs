// Copies what the desktop window shows into desktop/build/app/: the sandbox
// (demo/) and the extension (extension/), side by side, as the sandbox pages
// expect; then the application page (desktop/ui/), which sits in demo/ because
// demo.js works out its paths from the page's own address; then the app's own
// words for the reused pages (wording.mjs), on the copies only. Nothing else from the repository is copied: not the backend, the
// Supabase functions, the legal drafts, the tests, or any .env file.
//
//   node desktop/scripts/bundle.mjs
//
// Run by `npm run dist:win` and by the desktop check before it starts.

import { cp, mkdir, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rewordBundle } from './wording.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const DESKTOP_DIR = resolve(here, '..');
export const REPO_DIR = resolve(DESKTOP_DIR, '..');
export const DEFAULT_OUT = join(DESKTOP_DIR, 'build', 'app');

// The folders the window needs, relative to the repository root.
export const BUNDLED_FOLDERS = ['demo', 'extension'];

// The application page, copied into the bundle's demo/ folder.
export const UI_FILES = ['app.html', 'app.css', 'app.js', 'ignition.js', 'live.js'];

// Names that are never shipped: the drive's screenshots, its driver, and any
// test or secret file that might sit in a folder above.
const SKIP_NAMES = new Set(['screenshots', 'drive.mjs', 'node_modules']);
export function keepEntry(src) {
  const name = basename(src);
  if (SKIP_NAMES.has(name)) return false;
  if (/\.test\.(m?js|cjs)$/.test(name)) return false;
  if (name === '.env' || name.startsWith('.env.')) return false;
  return true;
}

export async function bundle({ outDir = DEFAULT_OUT, repoDir = REPO_DIR } = {}) {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  for (const folder of BUNDLED_FOLDERS) {
    await cp(join(repoDir, folder), join(outDir, folder), { recursive: true, filter: keepEntry });
  }
  for (const file of UI_FILES) await cp(join(repoDir, 'desktop', 'ui', file), join(outDir, 'demo', file));
  await rewordBundle(outDir);
  return outDir;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  bundle()
    .then((out) => console.log(`Bundled the sandbox and the extension into ${out}`))
    .catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
}
