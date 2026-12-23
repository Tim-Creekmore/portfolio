// Commit COUNTS per UTC DATE for the four repos already on the site. Nothing else is ever read:
// no subjects, no authors, no times of day, no file names. Run: node collect-git.mjs <folder that holds the repos>
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const REPOS = { clipper: 'stream-clipper', pipeline: 'fantasy-football', homelab: 'homelab', site: 'TimsHouse' };
const base = process.argv[2];
if (!base) throw new Error('usage: node collect-git.mjs <repos folder>');
const WINDOW_START = '2026-11-18';
const out = { $comment: 'Commit counts per UTC day, all branches. Counts and dates only. Written by collect-git.mjs.', as_of: new Date().toISOString().slice(0, 10) };
for (const [id, dir] of Object.entries(REPOS)) {
  const txt = execFileSync('git', ['log', '--all', '--date=format-local:%Y-%m-%d', '--format=%ad'], { cwd: join(base, dir), env: { ...process.env, TZ: 'UTC' }, encoding: 'utf8' });
  const days = {};
  for (const d of txt.split('\n').filter(Boolean)) days[d] = (days[d] || 0) + 1;
  const keys = Object.keys(days).sort();
  const inWin = Object.fromEntries(keys.filter((k) => k >= WINDOW_START).map((k) => [k, days[k]]));
  out[id] = { first: keys[0], total: keys.reduce((s, k) => s + days[k], 0), active_days: keys.length, days: inWin };
}
writeFileSync(new URL('./git-activity.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log('wrote git-activity.json');
