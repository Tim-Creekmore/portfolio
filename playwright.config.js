import { defineConfig, devices } from '@playwright/test';

// Build first with the committed fallback feed (`npm run build:test`, i.e. SITE_DATA=fallback), then
// `npm run visual`; global-setup.js refuses a build of the live feed. The suite serves dist/ itself on port 3000
// (or reuses a server already there); set BASE_URL to test something else. PW_PORT moves the port (the nightly
// site-sync job uses its own, so a dev server left on :3000 is never what it tests).
const PORT = Number(process.env.PW_PORT) || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './tests/visual',
  globalSetup: './tests/visual/global-setup.js',
  snapshotDir: './tests/visual/__snapshots__',
  // One baseline per page per viewport, shared by every spec that takes it: the no-JS test compares
  // against the same home baseline as the JS-on test, which proves JS adds nothing needed to read it.
  snapshotPathTemplate: '{snapshotDir}/{arg}-{projectName}-{platform}{ext}',
  fullyParallel: true,
  reporter: 'list',
  webServer: process.env.BASE_URL
    ? undefined
    : { command: `node scripts/static-server.mjs dist ${PORT}`, url: `http://localhost:${PORT}/`, reuseExistingServer: true },
  use: {
    baseURL: BASE_URL,
    // prefers-reduced-motion: reduce, so the sky draws one still frame and baselines are stable.
    // It has to go in contextOptions: a bare `reducedMotion` under `use` is silently ignored by the
    // test runner (the old suite's setting never took effect). motion.spec.js turns it off where needed.
    contextOptions: { reducedMotion: 'reduce' },
  },
  expect: {
    // Full-page screenshots under 8 parallel workers can take longer than the 5 s default.
    timeout: 15000,
    // Zero tolerance, deliberately: a loose threshold once let a real regression through. Zero works
    // because the build reads only the committed snapshot in src/data/ and the sky canvas is masked in
    // full-page baselines. Treat an unexplained diff as a question about the page, not the threshold.
    toHaveScreenshot: {
      threshold: 0,
      maxDiffPixelRatio: 0,
      animations: 'disabled',
    },
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      // Viewport-independent checks (smoke, layout, motion) run once, in the desktop project.
      name: 'mobile',
      testMatch: /(pages|nojs|static-server)\.spec\.js/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, isMobile: false },
    },
  ],
});
