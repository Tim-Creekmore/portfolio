import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The page must read completely without JavaScript: the sky is decoration. Every word and number is in
// the HTML, and with the canvas masked the page is pixel-identical to the JS-on baseline (home.png).
test.use({ javaScriptEnabled: false });

const site = JSON.parse(readFileSync(join(process.cwd(), 'src', 'data', 'site.json'), 'utf8'));
const calls = site.snapshot.calls;
const right = String(calls.filter((c) => c === 1).length);
const graded = String(calls.length);

test('home: all text and numbers render without JS', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('h1')).toHaveText(/Tim\s*Creekmore/);
  await expect(page.locator('.pitch')).toContainText('I make some of it by hand.');
  await expect(page.getByRole('link', { name: /Watch phluu\. on YouTube/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Watch The Waiver Lab on YouTube/ })).toBeVisible();
  await expect(page.locator('.tally .n')).toHaveText(right);
  await expect(page.locator('.tally .of b')).toHaveText(graded);
  await expect(page.locator('#stream-clipper dd').filter({ hasText: String(site.snapshot.clipperTests) })).toBeVisible();
  await expect(page.locator('#receipts')).toContainText(`Snapshot ${site.snapshot.date}`);
  for (const id of ['channels', 'machines', 'stream-clipper', 'pipeline', 'homelab', 'receipts', 'operator']) {
    await expect(page.locator(`#${id} h2`)).toBeAttached();
  }
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('home.png', {
    fullPage: true,
    mask: [page.locator('#sky')],
    maskColor: '#000000',
  });
});

// /receipts is static: every call, its date made and its result are in the HTML.
test('receipts: every call renders without JS', async ({ page }) => {
  const r = JSON.parse(readFileSync(join(process.cwd(), 'src', 'data', 'receipts.json'), 'utf8'));
  await page.goto('/receipts/');
  await expect(page.locator('.tally .n')).toHaveText(right);
  await expect(page.locator('.tally .of b')).toHaveText(graded);
  await expect(page.locator('main')).toContainText(`Snapshot ${r.date}`);
  await expect(page.locator('#open li.call')).toHaveCount(r.open.length);
  await expect(page.locator('#graded li.call')).toHaveCount(r.graded.length);
  await expect(page.locator('#graded li.call.hit')).toHaveCount(Number(right));
  await expect(page.locator('#graded li.call.miss')).toHaveCount(Number(graded) - Number(right));
  // graded rows are in call order, each with its date made and the player's name
  const rows = page.locator('#graded li.call');
  for (const [i, c] of r.graded.entries()) {
    await expect(rows.nth(i).locator('.d')).toHaveText(c.made_on);
    await expect(rows.nth(i).locator('.name')).toHaveText(c.name);
    await expect(rows.nth(i).locator('.res')).toHaveText(c.hit ? 'Hit' : 'Miss');
  }
  await expect(page.locator('#open li.call .res').first()).toHaveText('Open');
  const noYT = [...r.graded, ...r.open].filter((c) => !c.youtube).length;
  await expect(page.locator('.noyt')).toHaveCount(noYT);
});

test('systems: every unit renders without JS', async ({ page }) => {
  await page.goto('/systems/');
  for (const u of site.units) await expect(page.locator(`#${u.id} h3`)).toHaveText(u.name);
  await expect(page.locator('#receipts')).toContainText(`${right} / ${graded}`);
});
