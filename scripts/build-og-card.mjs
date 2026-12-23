// Renders the social share card (1200x630 PNG, DESIGN.md "Other pages"): a still frame of the
// homepage's sky on black with the name in Jura 300 and the pitch in Hanken Grotesk. Champagne shows
// only on the wires the camera is focused on, exactly as the page draws them.
//
// It photographs the real built homepage (served over http, reduced motion = one still frame) instead of
// a separate mock-up, so the card can't drift from the site. Needs no network: fonts are self-hosted.
//
// Run: npm run build && npm run build:og   (then rebuild, so dist/ gets the new card)

import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const output = join(root, 'public', 'assets', 'images', 'og-sky.png');

if (!existsSync(join(root, 'dist', 'index.html'))) {
  console.error('Missing dist/index.html. Run "npm run build" first.');
  process.exit(1);
}

const port = await new Promise((resolve) => {
  const s = createServer().listen(0, () => {
    const p = s.address().port;
    s.close(() => resolve(p));
  });
});
const server = spawn(process.execPath, [join(root, 'scripts', 'static-server.mjs'), 'dist', String(port)], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve) => server.stdout.once('data', resolve));

let code = 0;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
  // Only the name and the pitch over the sky: no rail, readout, stamp or skip link.
  await page.addStyleTag({
    content: `.rail,.readout,.stamp,.skip{display:none!important}
      .sky-page .hero{padding-left:88px}
      .sky-page h1{font-size:88px}
      .sky-page .pitch{font-size:26px;margin-top:30px;max-width:15em}`,
  });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await page.waitForTimeout(600);
  await page.screenshot({ path: output });
  console.log(`wrote ${output}`);
} catch (err) {
  console.error(err.message);
  code = 1;
} finally {
  await browser.close();
  server.kill();
}
process.exit(code);
