import { test, expect } from '@playwright/test';

const STREAM_CLIPPER = 'https://tim-creekmore.github.io/stream-clipper/';
const STREAM_CLIPPER_PRIVACY = 'https://tim-creekmore.github.io/stream-clipper/privacy.html';
const PAGES = ['/', '/systems/', '/receipts/', '/telemetry/', '/resume/', '/404.html'];

// Old URLs: Astro redirect stubs and the hand-written ones in public/. Each must answer 200 with an
// instant meta refresh to the homepage.
const REDIRECTS = [
  '/game/', '/notes/', '/notes/repair-debugging/', '/notes/ocr-human-review/', '/notes/biomes-data-assets/',
  '/game/play/', '/portfolio/', '/prophetcma.html', '/signature-extraction.html', '/ai-engineering-sandbox.html',
];

for (const url of REDIRECTS) {
  test(`redirect stub: ${url}`, async ({ request }) => {
    const res = await request.get(url);
    expect(res.status()).toBe(200);
    expect(await res.text()).toMatch(/http-equiv="?refresh"?[^>]*url=\/["'\s>]/i);
  });
}

test('an old note lands on the homepage in a browser', async ({ page }) => {
  await page.goto('/notes/repair-debugging/');
  await page.waitForURL((u) => u.pathname === '/');
  await expect(page.locator('h1')).toHaveText(/Tim\s*Creekmore/);
});

test('sitemap lists the live pages and none of the retired ones', async ({ request }) => {
  const xml = await (await request.get('/sitemap-0.xml')).text();
  for (const p of ['/', '/systems/', '/receipts/', '/telemetry/', '/resume/']) expect(xml).toContain(`<loc>https://www.timothycreekmore.com${p}</loc>`);
  expect(xml).not.toMatch(/\/(game|notes|404)/);
});

test('404 page has a way home', async ({ request, page }) => {
  expect((await request.get('/404.html')).status()).toBe(200);
  await page.goto('/404.html');
  await expect(page.locator('h1')).toContainText('Nothing is wired');
  await expect(page.locator('a[href="/"]').first()).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
});

for (const path of ['/', '/systems/', '/receipts/', '/telemetry/', '/404.html']) {
  test(`Stream Clipper and its privacy page are linked from ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator(`a[href="${STREAM_CLIPPER}"]`)).toHaveCount(1);
    await expect(page.locator(`a[href="${STREAM_CLIPPER_PRIVACY}"]`)).toHaveCount(1);
  });
}

for (const path of PAGES) {
  test(`no third-party requests on ${path}`, async ({ page, baseURL }) => {
    const origin = new URL(baseURL).origin;
    const foreign = [];
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (u.protocol !== 'data:' && u.origin !== origin) foreign.push(r.url());
    });
    await page.goto(path, { waitUntil: 'networkidle' });
    expect(foreign).toEqual([]);
  });
}

// /receipts is reachable: "See every call" from the homepage's receipts section and /systems' ledger, and
// a Receipts link in every footer.
test('the homepage receipts section links to every call', async ({ page }) => {
  await page.goto('/');
  const link = page.locator('#receipts a[href="/receipts/"]');
  await expect(link).toHaveText('See every call');
  await link.click();
  await page.waitForURL((u) => u.pathname === '/receipts/');
  await expect(page.locator('h1')).toHaveText('Receipts');
});

test('/systems links the receipts ledger to every call', async ({ page }) => {
  await page.goto('/systems/');
  await expect(page.locator('#receipts a[href="/receipts/"]')).toHaveText('See every call');
});

for (const path of PAGES.filter((p) => p !== '/resume/')) {
  test(`footer links to /receipts/ on ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('footer a[href="/receipts/"]')).toHaveText('Receipts');
  });
}

// /telemetry is reachable: one quiet link from the homepage's machines section and from /systems, and a
// Telemetry link in every footer.
for (const path of PAGES.filter((p) => p !== '/resume/')) {
  test(`footer links to /telemetry/ on ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('footer a[href="/telemetry/"]')).toHaveText('Telemetry');
  });
}

for (const [path, scope] of [['/', '#machines'], ['/systems/', 'header']]) {
  test(`${path} links to the telemetry`, async ({ page }) => {
    await page.goto(path);
    const link = page.locator(`${scope} a[href="/telemetry/"]`);
    await expect(link).toHaveText('See the telemetry');
    await link.click();
    await page.waitForURL((u) => u.pathname === '/telemetry/');
    await expect(page.locator('h1')).toHaveText('Telemetry');
  });
}

test('the share card is declared and served', async ({ page, request }) => {
  await page.goto('/');
  const og = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(og).toMatch(/^https:\/\/www\.timothycreekmore\.com\/.+\.png$/);
  const res = await request.get(new URL(og).pathname);
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toBe('image/png');
});
