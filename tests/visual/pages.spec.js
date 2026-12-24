import { test, expect } from '@playwright/test';

// Full-page baselines of every page, at zero tolerance (playwright.config.js).
//
// The homepage's sky is a canvas that drifts and follows the scroll, so it is masked to black here: these
// baselines guard the HTML/CSS, and the canvas has its own checks in motion.spec.js. Everything else on
// the page (text, rail, readout) is in the capture. The build these run against (SITE_DATA=fallback) reads
// only committed snapshots: the feed from src/data/fallback/, and receipts, commit counts and the snapshot's
// date and calls from src/data/fixtures/ (the nightly site-sync job never writes those), so a baseline
// changes only when a human commit changes it.
//
// `expectTitle` is a distinctive substring of the page's <title>, asserted before the screenshot so a
// wrong response (404, directory listing, bad redirect) fails loudly instead of becoming the baseline.
export const PAGES = [
  { name: 'home', path: '/', expectTitle: 'Tim Creekmore — phluu\\., The Waiver Lab' },
  { name: 'systems', path: '/systems/', expectTitle: 'Systems — Tim Creekmore' },
  { name: 'receipts', path: '/receipts/', expectTitle: 'Receipts — Tim Creekmore' },
  // /telemetry's rail sticks to the bottom of the window, so the window is made as tall as the page (fit)
  // and the rail lands at the end. Its two views are one page: ?view= picks the tab.
  { name: 'telemetry', path: '/telemetry/', expectTitle: 'Telemetry — Tim Creekmore', fit: true },
  { name: 'telemetry-timeline', path: '/telemetry/?view=timeline', expectTitle: 'Telemetry — Tim Creekmore', fit: true },
  { name: 'resume', path: '/resume/', expectTitle: 'Timothy Creekmore Resume' },
  { name: '404', path: '/404.html', expectTitle: 'Not found — Tim Creekmore' },
];

for (const p of PAGES) {
  test(p.name, async ({ page }) => {
    await page.goto(p.path, { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle(new RegExp(p.expectTitle));
    // font-display: swap paints a fallback first; networkidle doesn't guarantee the swap has painted.
    await page.evaluate(() => document.fonts.ready);
    if (p.fit) {
      const { width } = page.viewportSize();
      await page.setViewportSize({ width, height: await page.evaluate(() => document.documentElement.scrollHeight) });
    }
    await expect(page).toHaveScreenshot(`${p.name}.png`, {
      fullPage: true,
      mask: [page.locator('#sky')],
      maskColor: '#000000',
    });
  });
}
