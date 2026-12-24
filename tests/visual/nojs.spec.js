import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The page must read completely without JavaScript: the sky is decoration. Every word and number is in
// the HTML, and with the canvas masked the page is pixel-identical to the JS-on baseline (home.png).
test.use({ javaScriptEnabled: false });

const read = (...p) => JSON.parse(readFileSync(join(process.cwd(), 'src', 'data', ...p), 'utf8'));
// The suite builds with SITE_DATA=fallback: the bot-written values (snapshot date and calls, receipts) come
// from the frozen copies in src/data/fixtures/; the rest of site.json (copy, units, clipperTests) is real.
const site = read('site.json');
const snapshot = read('fixtures', 'snapshot.json');
const calls = snapshot.calls;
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
  await expect(page.locator('#receipts')).toContainText(`Snapshot ${snapshot.date}`);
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
  const r = read('fixtures', 'receipts.json');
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

// TRACE A (DESIGN.md "TRACE"): each row is a <details>, so its thread opens without JS, under the row, with
// the same numbers. The close button needs the script, so it isn't offered.
test('receipts: a call’s thread opens without JS', async ({ page }) => {
  const r = read('fixtures', 'receipts.json'), git = read('fixtures', 'git-activity.json');
  const c = r.graded[5];
  const sameDay = [...r.graded, ...r.open].filter((x) => x.made_on === c.made_on).length;
  await page.goto('/receipts/');
  const li = page.locator('#graded li.call').nth(5), thread = li.locator('.thread');
  await expect(thread).toBeHidden();
  await li.locator('summary').click();
  await expect(thread).toBeVisible();
  await expect(thread).toHaveCSS('position', 'static');
  await expect(thread).toContainText(`graded through week ${r.data_through_week}`);
  await expect(thread).toContainText(`ledger of ${r.date}`);
  await expect(thread).toContainText(`logged ${c.made_on}`);
  await expect(thread).toContainText(`${sameDay} ${sameDay === 1 ? 'call' : 'calls'} that day`);
  const commits = git.repos.pipeline.days[c.made_on];
  if (commits) await expect(thread).toContainText(`${commits} ${commits === 1 ? 'commit' : 'commits'} that day`);
  for (const name of ['Receipts ledger', 'Waiver Lab pipeline', 'nflverse', 'Sleeper', 'ESPN data', 'Workstation']) await expect(thread).toContainText(name);
  await expect(thread.locator('.th-end')).toBeHidden();
  const s = await li.locator('summary').boundingBox(), t = await thread.boundingBox();
  expect(t.y).toBeGreaterThanOrEqual(s.y + s.height - 1);
  await li.locator('summary').click();
  await expect(thread).toBeHidden();
});

test('systems: every unit renders without JS', async ({ page }) => {
  await page.goto('/systems/');
  for (const u of site.units) await expect(page.locator(`#${u.id} h3`)).toHaveText(u.name);
  await expect(page.locator('#receipts')).toContainText(`${right} / ${graded}`);
});

// /telemetry without JS: both views are on the page, stacked (Wiring, then Timeline), with the numbers in
// text; the tabs are plain links to the two sections; the rail (which needs JS) isn't shown.
test('telemetry: both views render stacked without JS, numbers in text', async ({ page }) => {
  const edges = JSON.parse(readFileSync(join(process.cwd(), 'src', 'data', 'fallback', 'edges.json'), 'utf8'));
  const sum = (k) => String(edges[k].counts.reduce((a, b) => a + b, 0));
  await page.goto('/telemetry/');
  await expect(page.locator('h1')).toHaveText('Telemetry');
  await expect(page.locator('#wiring')).toBeVisible();
  await expect(page.locator('#timeline')).toBeVisible();
  await expect(page.locator('#h-wiring')).toBeVisible();
  await expect(page.locator('#h-timeline')).toBeVisible();
  const w = await page.locator('#wiring').boundingBox(), t = await page.locator('#timeline').boundingBox();
  expect(w.y + w.height).toBeLessThanOrEqual(t.y);
  await expect(page.locator('#tl-rail')).toBeHidden();
  // TRACE needs the script: nothing that starts one is offered without it
  for (const t of await page.locator('[data-trace]').all()) await expect(t).toBeHidden();
  await expect(page.locator('#tl-hint')).toBeHidden();
  await expect(page.locator('#tl-tabs a[href="#wiring"]')).toBeVisible();
  await expect(page.locator('#tl-tabs a[href="#timeline"]')).toBeVisible();
  // the wiring as text: every rack unit by name with its count, and its panel opens natively
  await expect(page.locator('#u-clipper summary')).toContainText('Stream Clipper');
  await expect(page.locator('#u-clipper summary')).toContainText(`${sum('clipper>shorts')} made Gold`);
  await expect(page.locator('#u-twitch summary')).toContainText(`${sum('twitch>clipper')} VODs mined`);
  for (const id of ['takes', 'uploader']) await expect(page.locator(`#u-${id} summary`)).toBeVisible();
  await page.locator('#u-clipper summary').click();
  await expect(page.locator('#u-clipper .body')).toContainText('It watches Twitch chat.');
  await expect(page.locator('#u-clipper .body')).toContainText('FAILED');
  // the timeline as text: the table holds every series' total
  await page.locator('#timeline details.tbl summary').click();
  const rows = page.locator('#timeline table.nums tbody tr');
  await expect(rows.filter({ hasText: 'Stream Clipper · VODs mined' }).locator('td').nth(1)).toHaveText(sum('twitch>clipper'));
  await expect(rows.filter({ hasText: 'This site · Commits' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Job runs FAILED' })).toHaveCount(1);
});
