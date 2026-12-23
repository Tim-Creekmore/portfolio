import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

// The live feed (DESIGN.md "Live feed"): the loader's choice between src/data/live/ and src/data/fallback/,
// and the visitor-side stale check. The suite's build is the fallback one (global-setup.js).
const read = (...p) => JSON.parse(readFileSync(join(process.cwd(), ...p), 'utf8'));
const fb = { manifest: read('src/data/fallback/manifest.json'), edges: read('src/data/fallback/edges.json'), nodes: read('src/data/fallback/nodes.json') };
const slot = (iso) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

// The loader's rules run under node:test in tests/live-loader.test.mjs: live.ts is an ES module, which this
// (CommonJS) suite can't load. This runs it as part of the suite.
test('loader: live vs fallback rules (node --test tests/live-loader.test.mjs)', () => {
  const r = spawnSync(process.execPath, ['--no-warnings', '--test', join('tests', 'live-loader.test.mjs')], { encoding: 'utf8' });
  expect(r.status, r.stdout + r.stderr).toBe(0);
  expect(r.stdout).toMatch(/pass 5/);
  expect(r.stdout).toMatch(/fail 0/);
});

test.describe('feed line', () => {
  test('a fallback build says Snapshot, dated, and never goes stale', async ({ page }) => {
    await page.clock.install({ time: new Date('2030-01-01T00:00:00Z') });
    await page.goto('/');
    const line = page.locator('.feed');
    await expect(line).toHaveText(`Snapshot ${fb.manifest.as_of.slice(0, 10)} · not live`);
    await expect(page.locator('html')).not.toHaveClass(/feed-stale/);
  });

  // The suite's build is the fallback one, so serve the same page with the line marked live, as a live build
  // writes it, and drive the visitor's clock.
  const asLive = async (page) => {
    await page.route('**/', async (route) => {
      const res = await route.fetch();
      const body = (await res.text())
        .replace('data-feed="fallback"', 'data-feed="live"')
        .replace(/>Snapshot \d{4}-\d{2}-\d{2} · not live</, `>Live · as of ${slot(fb.manifest.as_of)}<`);
      await route.fulfill({ response: res, body });
    });
  };
  const asOf = Date.parse(fb.manifest.as_of);
  const staleAt = asOf + fb.manifest.stale_after_h * 3600e3;

  test('a fresh live feed stays live; past stale_after_h it reads No signal', async ({ page }) => {
    await asLive(page);
    await page.clock.install({ time: new Date(asOf + 3600e3) });
    await page.goto('/');
    const line = page.locator('.feed');
    await expect(line).toHaveText(`Live · as of ${slot(fb.manifest.as_of)}`);
    await expect(page.locator('html')).not.toHaveClass(/feed-stale/);
    await expect(page.locator('[data-feed-word]').first()).not.toHaveText('No signal');

    // a page left open: the 10-minute re-check notices when the feed passes stale_after_h
    await page.clock.runFor(staleAt - (asOf + 3600e3) + 11 * 60e3);
    await expect(line).toHaveText(`No signal · last ${slot(fb.manifest.as_of)}`);
    await expect(page.locator('html')).toHaveClass(/feed-stale/);
    for (const w of await page.locator('[data-feed-word]').all()) await expect(w).toHaveText('No signal');
  });

  test('a visitor who arrives after stale_after_h sees No signal straight away', async ({ page }) => {
    await asLive(page);
    await page.clock.install({ time: new Date(staleAt + 60e3) });
    await page.goto('/');
    await expect(page.locator('.feed')).toHaveText(`No signal · last ${slot(fb.manifest.as_of)}`);
    await expect(page.locator('html')).toHaveClass(/feed-stale/);
  });
});
