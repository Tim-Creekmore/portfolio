import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// The suite runs against a build of the committed fallback feed (SITE_DATA=fallback, `npm run build:test`), so
// the baselines don't move every time the home server pushes new numbers. Refuse a live build.
export default function globalSetup() {
  if (process.env.BASE_URL) return;
  const index = join(process.cwd(), 'dist', 'index.html');
  if (!existsSync(index)) throw new Error('No dist/. Run `npm run build:test` first.');
  if (!readFileSync(index, 'utf8').includes('data-feed="fallback"'))
    throw new Error('dist/ was built from the live feed. Run `npm run build:test` (SITE_DATA=fallback) before the visual suite.');
}
