// Prints /resume/ from the built site to public/resume.pdf (one US-letter page).
//
// The page is served over http by scripts/static-server.mjs, not opened as file://: the fonts are
// self-hosted at root-absolute paths (/fonts/...), which over file:// resolve to the drive root and
// silently fall back to system fonts. The script fails if the fonts didn't load or the PDF isn't one page.
//
// Run: npm run build && npm run build:resume   (then rebuild, so dist/ gets the new PDF)

import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const output = join(root, 'public', 'resume.pdf');

if (!existsSync(join(root, 'dist', 'resume', 'index.html'))) {
  console.error('Missing dist/resume/index.html. Run "npm run build" first.');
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
  const page = await browser.newPage();
  await page.goto(`http://localhost:${port}/resume/`, { waitUntil: 'networkidle' });
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(() => document.fonts.ready);
  const fonts = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family));
  for (const family of ['Jura', 'Hanken Grotesk']) {
    if (!fonts.some((f) => f.replace(/"/g, '') === family)) throw new Error(`${family} did not load; the PDF would use a fallback font`);
  }
  await page.pdf({ path: output, preferCSSPageSize: true, printBackground: true });
  const pages = (readFileSync(output, 'latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  if (pages !== 1) throw new Error(`resume.pdf has ${pages} pages; it must be one`);
  console.log(`wrote ${output} (1 page; fonts: ${[...new Set(fonts)].join(', ')})`);
} catch (err) {
  console.error(err.message);
  code = 1;
} finally {
  await browser.close();
  server.kill();
}
process.exit(code);
