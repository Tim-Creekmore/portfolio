import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';

// Pages retired in MK-II. GitHub Pages can't send a 301, so Astro writes an instant meta-refresh page
// (with a canonical link to the target) at each old URL. Keep this list in step with LEGACY_URLS in
// scripts/check-links.mjs.
const RETIRED = ['/game', '/notes', '/notes/repair-debugging', '/notes/ocr-human-review', '/notes/biomes-data-assets'];

export default defineConfig({
  site: 'https://www.timothycreekmore.com',
  output: 'static',
  build: { inlineStylesheets: 'always' },
  redirects: Object.fromEntries(RETIRED.map((from) => [from, '/'])),
  integrations: [
    mdx(),
    sitemap({ filter: (url) => !/\/(game|notes)(\/|$)/.test(new URL(url).pathname) && !/\/404\/?$/.test(url) }),
  ],
});
