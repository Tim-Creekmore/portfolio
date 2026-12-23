import { test, expect } from '@playwright/test';

// DESIGN.md page rules: no sideways scroll at 320, 360, 390 or 1440px; on a 390x844 phone both channels'
// Watch links sit inside the first ~700px; body text never below 16px on phones (micro labels, the legend,
// the résumé's contact line, /telemetry's micro labels and notes, and footer notes are labels, not body text).
const PATHS = ['/', '/systems/', '/receipts/', '/telemetry/', '/telemetry/?view=timeline', '/resume/', '/404.html'];
const WIDTHS = [320, 360, 390, 1440];

for (const path of PATHS) {
  for (const width of WIDTHS) {
    test(`no horizontal scroll: ${path} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(path, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      const { scroll, client } = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(scroll, `${path} is ${scroll}px wide in a ${client}px window`).toBeLessThanOrEqual(client);
    });
  }
}

test('both Watch links are inside the first 700px on a 390x844 phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const links = page.locator('a.go');
  await expect(links).toHaveCount(2);
  await expect(links.nth(0)).toHaveText(/Watch phluu\. on YouTube/);
  await expect(links.nth(1)).toHaveText(/Watch The Waiver Lab on YouTube/);
  for (const box of [await links.nth(0).boundingBox(), await links.nth(1).boundingBox()]) {
    expect(box.y + box.height).toBeLessThanOrEqual(700);
  }
});

test('body text is at least 16px on a 390px phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of PATHS) {
    await page.goto(path);
    const sizes = await page.evaluate(() =>
      [document.body, ...document.querySelectorAll('.say, .pitch, main p:not(.handle):not(.stamp):not(.date):not(.contact):not(.micro):not(.note), main li:not(.legend li):not(.tl-legend li):not(.micro)')]
        .filter((el) => el === document.body || (el.offsetParent !== null && !el.closest('footer')))
        .map((el) => [parseFloat(getComputedStyle(el).fontSize), el.outerHTML.slice(0, 60)]),
    );
    const small = sizes.filter(([px]) => px < 16);
    expect(small, path).toEqual([]);
  }
});
