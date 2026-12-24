import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// /telemetry (DESIGN.md "/telemetry"): two views of one model. One playhead and one selection serve both,
// and both survive a tab switch. The suite's build is the fallback feed, with reduced motion on.
const read = (...p) => JSON.parse(readFileSync(join(process.cwd(), ...p), 'utf8'));
const fb = { manifest: read('src/data/fallback/manifest.json'), edges: read('src/data/fallback/edges.json') };
const end = fb.manifest.as_of.slice(0, 10);
const DAYS = 36;
const iso = (i) => new Date(Date.parse(end + 'T00:00:00Z') - (DAYS - 1 - i) * 864e5).toISOString().slice(0, 10);
// the feed's counts on the page's 36-day axis, summed up to day i
const upTo = (k, i) => {
  const first = DAYS - fb.manifest.window.days;
  return fb.edges[k].counts.reduce((s, v, d) => s + (d + first <= i ? v : 0), 0);
};
const tab = (page, v) => page.locator(`#tl-tabs a[data-view="${v}"]`);

test('tabs: Wiring by default, each view has its own link, arrow keys switch', async ({ page }) => {
  await page.goto('/telemetry/');
  await expect(tab(page, 'wiring')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#wiring')).toBeVisible();
  await expect(page.locator('#timeline')).toBeHidden();
  await tab(page, 'timeline').click();
  await expect(page).toHaveURL(/\/telemetry\/\?view=timeline$/);
  await expect(page.locator('#timeline')).toBeVisible();
  await expect(page.locator('#wiring')).toBeHidden();
  await page.keyboard.press('ArrowLeft');
  await expect(tab(page, 'wiring')).toBeFocused();
  await expect(page).toHaveURL(/\/telemetry\/$/);
  await expect(page.locator('#wiring')).toBeVisible();
  for (const url of ['/telemetry/?view=timeline', '/telemetry/#timeline']) {
    await page.goto(url);
    await expect(tab(page, 'timeline')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#tl-plot')).toBeVisible();
  }
});

test('the playhead is shared: a day picked in one view is the day in the other', async ({ page }) => {
  await page.goto('/telemetry/');
  const wire = page.locator('#tl-harness [data-tot="twitch>clipper"]');
  await expect(wire).toHaveText(String(upTo('twitch>clipper', DAYS - 1)));
  // Wiring: the rail's range is a native input, so the keyboard moves it
  await page.locator('#tl-rail input[type=range]').focus();
  for (let k = 0; k < 9; k++) await page.keyboard.press('ArrowLeft');
  const day = DAYS - 1 - 9;
  await expect(page.locator('#tl-date')).toHaveText(iso(day));
  await expect(wire).toHaveText(String(upTo('twitch>clipper', day)));
  // Timeline: the same day is under its playhead, and its dots carry the ring
  await tab(page, 'timeline').click();
  await expect(page.locator('#tl-date')).toHaveText(iso(day));
  const x = await page.locator('#tl-ph').getAttribute('x1');
  expect(parseFloat(x)).toBeCloseTo(((day + 0.5) / DAYS) * 100, 2);
  expect(await page.locator('#tl-plot .ev.sel').evaluateAll((els) => [...new Set(els.map((e) => e.dataset.i))])).toEqual([String(day)]);
  // pick another day here (the playhead follows the pointer), then go back: Wiring counts up to it
  const box = await page.locator('#tl-plot').boundingBox();
  const day2 = 12;
  await page.mouse.move(box.x + ((day2 + 0.5) / DAYS) * box.width, box.y + 80);
  await expect(page.locator('#tl-date')).toHaveText(iso(day2));
  await tab(page, 'wiring').click();
  await expect(page.locator('#tl-date')).toHaveText(iso(day2));
  await expect(wire).toHaveText(String(upTo('twitch>clipper', day2)));
  await expect(page.locator('#tl-harness [data-tot="dash>waiver"]')).toHaveText('0');
});

test('the selection is shared: a unit picked in Wiring lights its rows in Timeline, and back', async ({ page }) => {
  await page.goto('/telemetry/');
  await page.locator('#tl-harness .nd[data-id="clipper"] .hit').click();
  await expect(page).toHaveURL(/sel=clipper/);
  await expect(page.locator('#tl-insp-body h3')).toHaveText('Stream Clipper');
  await expect(page.locator('#tl-harness .w[data-k="twitch>clipper"]')).toHaveClass(/\bon\b/);
  await tab(page, 'timeline').click();
  await expect(page).toHaveURL(/view=timeline&sel=clipper/);
  await expect(page.locator('#timeline')).toHaveClass(/has-sel/);
  await expect(page.locator('#timeline .gn[data-hop="clipper"]')).toHaveAttribute('aria-pressed', 'true');
  const lit = await page.locator('#timeline .labels .rn.on').allTextContents();
  expect(lit).toEqual(expect.arrayContaining(['VODs mined', 'Clips made Gold', 'Shorts went public', 'Jobs run']));
  expect(lit).not.toContain('Calls logged');
  // pick another unit here; Wiring opens on it
  await page.locator('#timeline .gn[data-hop="homelab"]').click();
  await tab(page, 'wiring').click();
  await expect(page.locator('#tl-harness .nd[data-id="homelab"]')).toHaveClass(/\bsel\b/);
  await expect(page.locator('#tl-insp-body h3')).toHaveText('Homelab');
  await page.keyboard.press('Escape');
  await expect(page.locator('#tl-insp-body h3')).toHaveText('The whole system');
  // a link carries the view and the selection
  await page.goto('/telemetry/?view=timeline&sel=pipeline');
  await expect(page.locator('#timeline .gn[data-hop="pipeline"]')).toHaveAttribute('aria-pressed', 'true');
});

test('keyboard: nodes are buttons; reduced motion steps instead of replaying', async ({ page }) => {
  await page.goto('/telemetry/');
  await page.locator('#tl-harness .nd[data-id="takes"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#tl-insp-body h3')).toHaveText('Takes');
  const play = page.locator('#tl-rail .play');
  await expect(play).toHaveText('Step through');
  await play.click();   // from the newest day it wraps to the first step
  const first = await page.locator('#tl-date').textContent();
  expect(first < end).toBe(true);
  await play.click();
  expect((await page.locator('#tl-date').textContent()) > first).toBe(true);
  await expect(play).toHaveText('Step through');
});

test('failures stay visible: hollow marks, the word FAILED and a date', async ({ page }) => {
  await page.goto('/telemetry/?sel=clipper');
  await expect(page.locator('#tl-insp-body')).toContainText(/last FAILED \d{4}-\d{2}-\d{2}/);
  expect(await page.locator('#tl-insp-body .sp rect.hol').count()).toBeGreaterThan(0);
  await tab(page, 'timeline').click();
  expect(await page.locator('#tl-plot .ev .hol').count()).toBeGreaterThan(0);
  // a day with a failed job says so in the rail's sentence
  const i = await page.locator('#tl-plot .ev:has(.hol)').first().getAttribute('data-i');
  const box = await page.locator('#tl-plot').boundingBox();
  await page.mouse.move(box.x + ((+i + 0.5) / DAYS) * box.width, box.y + 80);
  await expect(page.locator('#tl-beat')).toContainText('FAILED');
  for (const el of await page.locator('#tl-plot .ev .hol').all()) expect(await el.evaluate((e) => getComputedStyle(e).stroke)).toBe('rgb(236, 233, 226)');
});

test('phone: the rack is the wiring, and scrolling the timeline is the scrubber', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/telemetry/');
  await expect(page.locator('#tl-harness')).toBeHidden();
  await page.locator('#u-clipper summary').click();
  await expect(page.locator('#u-clipper .body')).toBeVisible();
  // the details' toggle event arrives a task after the click, so wait for it rather than count once
  await expect(page.locator('#tl-rack .arcs path.on').first()).toBeAttached();
  await tab(page, 'timeline').click();
  await expect(page.locator('#tl-plot-p')).toBeVisible();
  await expect(page.locator('#tl-date')).toHaveText(end);
  await page.mouse.wheel(0, 700);
  await expect(page.locator('#tl-date')).not.toHaveText(end);
  const day = await page.locator('#tl-date').textContent();
  await tab(page, 'wiring').click();
  await expect(page.locator('#tl-date')).toHaveText(day);
  await expect(page.locator('#u-clipper .body')).toBeVisible();
});

test('a stale live feed reads No signal here too', async ({ page }) => {
  await page.route(/\/telemetry\/(\?.*)?$/, async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, body: (await res.text()).replace('data-feed="fallback"', 'data-feed="live"') });
  });
  await page.clock.install({ time: new Date(Date.parse(fb.manifest.as_of) + (fb.manifest.stale_after_h + 1) * 3600e3) });
  await page.goto('/telemetry/?sel=clipper');
  await expect(page.locator('.feed')).toHaveText(/^No signal · last /);
  await expect(page.locator('html')).toHaveClass(/feed-stale/);
  await expect(page.locator('#tl-insp-body [data-feed-word]')).toHaveText('No signal');
});
