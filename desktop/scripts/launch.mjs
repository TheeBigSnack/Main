// Starts the desktop window for a test (the Playwright driver for Electron)
// and hands back its first page. The app itself is desktop/main.cjs; the
// bundle it shows must exist first (scripts/bundle.mjs).
//
//   const { app, page } = await launchDesktop(desktopDir);
//   ... drive `page` ...
//   await app.close();

import { createRequire } from 'node:module';
import { join } from 'node:path';
import { _electron as electron } from 'playwright';

export async function launchDesktop(desktopDir, { timeout = 90000 } = {}) {
  const requireFromDesktop = createRequire(join(desktopDir, 'package.json'));
  const electronBinary = requireFromDesktop('electron');
  // Linux as root (a container) needs --no-sandbox for Electron's own
  // process sandbox. Windows and a normal Linux user do not.
  const args = [];
  if (process.platform === 'linux' && typeof process.getuid === 'function' && process.getuid() === 0) {
    args.push('--no-sandbox');
  }
  args.push(desktopDir);
  const app = await electron.launch({ executablePath: electronBinary, args, timeout });
  const page = await app.firstWindow({ timeout });
  await page.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\/demo\//, { timeout });
  await page.waitForLoadState('load', { timeout });
  return { app, page, url: page.url() };
}
