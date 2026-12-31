// Opens the packaged .exe the way a person does and runs the whole practice
// walk in its window, then the Website screen's (live-walk.mjs). Windows only; build it first (npm run dist:win).
//
//   node desktop/scripts/check-exe.mjs

import { spawn, spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DESKTOP_DIR, REPO_DIR } from './bundle.mjs';

const PORT = 9333;
const address = `http://127.0.0.1:${PORT}`;
const dist = join(DESKTOP_DIR, 'dist');
const exe = readdirSync(dist).find((f) => /^LotCurrent-.*\.exe$/.test(f));
if (!exe) throw new Error('No LotCurrent-*.exe in desktop/dist. Run npm run dist:win in desktop/ first.');

console.log(`Opening ${exe}`);
const app = spawn(join(dist, exe), [`--remote-debugging-port=${PORT}`], { stdio: 'inherit' });
let status = 1;
try {
  let open = false;
  for (let i = 0; i < 120 && !open; i += 1) {
    await new Promise((ok) => setTimeout(ok, 1000));
    const pages = await fetch(`${address}/json/list`).then((r) => r.json(), () => []);
    open = pages.some((p) => /\/demo\/app\.html/.test(p.url));
    if (open) console.log(`Its window opened after ${i + 1} s.`);
  }
  if (!open) throw new Error('The window did not open within 2 minutes.');
  status = spawnSync(process.execPath, [join(REPO_DIR, 'demo', 'drive.mjs')], { cwd: REPO_DIR, stdio: 'inherit', env: { ...process.env, LOT_CURRENT_CDP: address } }).status ?? 1;
} finally {
  // the portable file starts the app as a child of its own; end both
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(app.pid), '/T', '/F'], { stdio: 'ignore' });
  else app.kill();
}
if (status === 0) {
  status = spawnSync(process.execPath, [join(DESKTOP_DIR, 'scripts', 'live-walk.mjs')], { cwd: REPO_DIR, stdio: 'inherit', env: { ...process.env, LOT_CURRENT_EXE: join(dist, exe) } }).status ?? 1;
}
console.log(status === 0 ? 'The packaged app passed.' : 'The packaged app failed the walk.');
process.exit(status);
