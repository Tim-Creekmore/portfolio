import { test, expect } from '@playwright/test';

// The sky's motion rules (DESIGN.md "Motion"). Asserted on what the page does (animation frames
// requested, pixels drawn, computed CSS), not on what the script believes.

// Counts requestAnimationFrame calls and lets a test fake a hidden tab.
const instrument = () => {
  window.__raf = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => { window.__raf++; return raf(cb); };
  window.__hidden = false;
  Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => window.__hidden });
  Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get: () => (window.__hidden ? 'hidden' : 'visible') });
};
const framesIn = async (page, ms) => {
  const a = await page.evaluate(() => window.__raf);
  await page.waitForTimeout(ms);
  return (await page.evaluate(() => window.__raf)) - a;
};
// How much of the canvas is lit (anything brighter than near-black), as a fraction of its pixels.
const litFraction = (page) =>
  page.evaluate(() => {
    const c = document.getElementById('sky');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let lit = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 30) lit++;
    return lit / (d.length / 4);
  });
const canvasHash = (page) =>
  page.evaluate(() => {
    const c = document.getElementById('sky');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (let i = 0; i < d.length; i += 3) h = (h * 31 + d[i]) | 0;
    return h;
  });

test.describe('reduced motion (the config default)', () => {
  test('one still frame: no animation loop, the graph is still drawn', async ({ page }) => {
    await page.addInitScript(instrument);
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    expect(await framesIn(page, 1000)).toBe(0);
    expect(await litFraction(page)).toBeGreaterThan(0.001);
    const before = await canvasHash(page);
    await page.waitForTimeout(600);
    expect(await canvasHash(page)).toBe(before);
    await expect(page.locator('a.go').first()).toHaveCSS('transition-duration', '0s');
  });

  test('the camera jumps to the section on scroll', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.locator('#receipts').scrollIntoViewIfNeeded();
    await page.evaluate(() => { const s = document.getElementById('receipts'); scrollTo(0, s.offsetTop + s.offsetHeight / 2 - innerHeight / 2); });
    await expect(page.locator('#ro-name')).toHaveText('Receipts');
    await expect(page.locator('#ro-n')).toHaveText('06');
  });
});

test.describe('motion allowed', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('the sky animates, and pauses while the tab is hidden', async ({ page }) => {
    await page.addInitScript(instrument);
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    expect(await framesIn(page, 1000)).toBeGreaterThan(20);
    const a = await canvasHash(page);
    await page.waitForTimeout(300);
    expect(await canvasHash(page)).not.toBe(a);

    await page.evaluate(() => { window.__hidden = true; document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForTimeout(100);
    expect(await framesIn(page, 800)).toBe(0);

    await page.evaluate(() => { window.__hidden = false; document.dispatchEvent(new Event('visibilitychange')); });
    expect(await framesIn(page, 800)).toBeGreaterThan(10);
  });

  test('Watch links widen on hover', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('a.go').first()).toHaveCSS('transition-duration', '0.35s');
  });
});
