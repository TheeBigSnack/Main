// The application page without Electron: rebuilds the bundle and runs the
// whole practice walk (demo/drive.mjs) on it in Chromium.
//
//   npm run test:app        (from the repository root)
//
// `npm run test:desktop` runs the same walk in the real window.

import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { bundle, REPO_DIR } from './bundle.mjs';

const out = await bundle();
const run = spawnSync(process.execPath, [join(REPO_DIR, 'demo', 'drive.mjs')], { cwd: REPO_DIR, stdio: 'inherit', env: { ...process.env, LOT_CURRENT_APP: out } });
process.exit(run.status ?? 1);
