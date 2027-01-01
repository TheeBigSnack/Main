// Draws desktop/icon.png, the 256 x 256 icon electron-builder puts on the
// .exe, from site/favicon.svg.
//
//   node desktop/scripts/icon.mjs

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { SOURCE, checkMark, chromePath, renderSizes } from '../../scripts/favicons.mjs';
import { DESKTOP_DIR, REPO_DIR } from './bundle.mjs';

const browser = await chromium.launch({ executablePath: chromePath(), headless: true });
try {
  const png = (await renderSizes(browser, readFileSync(join(REPO_DIR, SOURCE), 'utf8'), [256], () => true)).get(256);
  checkMark(png, 256, true);
  writeFileSync(join(DESKTOP_DIR, 'icon.png'), png);
  console.log('desktop/icon.png: 256 x 256');
} finally {
  await browser.close();
}
