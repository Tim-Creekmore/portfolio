// Fails the build if the published site or the hand-edited data carries something private.
//
// Scans dist/ (every text file: html, xml, txt, js, css, json, svg) and src/data/**.json for:
//   - private IPv4 addresses (10/8, 172.16/12, 192.168/16, 100.64/10 Tailscale) and *.ts.net names
//   - email addresses not on ALLOWED_EMAILS (there are none today: the site publishes no address)
//   - home-directory paths (/home/..., C:\Users\...)
//   - dollar amounts in visible text and data ($ followed by a digit)
//   - private terms (project names, people, places) from a list that is NOT in this repo, because the
//     list itself would name them: .privacy-terms.local (git-ignored, one term per line, # comments) on
//     Tim's machine, or the PRIVACY_TERMS environment variable (newline or comma separated) in CI.
//     A match prints the term's number, never the term.
//
// Run after `astro build` (npm run build does this), or with --data-only before it.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const ALLOWED_EMAILS = new Set([]);
const TEXT = new Set(['.html', '.xml', '.txt', '.js', '.mjs', '.css', '.json', '.svg', '.webmanifest']);

const PATTERNS = [
  ['private IP (10/8)', /\b10\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g],
  ['private IP (192.168/16)', /\b192\.168\.\d{1,3}\.\d{1,3}\b/g],
  ['private IP (172.16/12)', /\b172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}\b/g],
  ['Tailscale IP (100.64/10)', /\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/g],
  ['Tailscale name (.ts.net)', /[a-z0-9.-]+\.ts\.net\b/gi],
  ['home path (/home/)', /\/home\/[A-Za-z0-9._-]+/g],
  ['home path (C:\\Users)', /\b[A-Za-z]:(?:\\\\?|\/)Users(?:\\\\?|\/)/g],
];
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g;
const DOLLARS = /\$\s?\d/g;

function loadTerms() {
  let raw = process.env.PRIVACY_TERMS ?? '';
  const local = join(root, '.privacy-terms.local');
  if (existsSync(local)) raw += '\n' + readFileSync(local, 'utf8');
  return raw
    .split(/[\n,]/)
    .map((t) => t.trim())
    .filter((t) => t && !t.startsWith('#'));
}

function walk(dir, keep) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(full, keep));
    else if (keep(e.name)) out.push(full);
  }
  return out;
}

// The words a visitor can read: markup, scripts and styles removed, entities left as they are.
function visibleText(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
}

// --data-only: just src/data/ (CI runs this first on every push, before the build, so a bad feed push fails fast)
const dataOnly = process.argv.includes('--data-only');
const dist = join(root, 'dist');
if (!dataOnly && !existsSync(dist)) {
  console.error('No dist/ directory. Run "npx astro build" first.');
  process.exit(1);
}
const files = [
  ...(dataOnly ? [] : walk(dist, (n) => TEXT.has(extname(n).toLowerCase()))),
  ...walk(join(root, 'src', 'data'), (n) => n.endsWith('.json')),
];
const terms = loadTerms();
const termRes = terms.map((t) => new RegExp(`(?<![A-Za-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`, 'i'));

let failures = 0;
const report = (file, what, sample) => {
  failures++;
  console.error(`Privacy: ${what} in ${relative(root, file)}${sample ? `: "${sample}"` : ''}`);
};

for (const file of files) {
  const body = readFileSync(file, 'utf8');
  const ext = extname(file).toLowerCase();
  for (const [what, re] of PATTERNS) for (const m of body.matchAll(re)) report(file, what, m[0]);
  for (const m of body.matchAll(EMAIL)) if (!ALLOWED_EMAILS.has(m[0].toLowerCase())) report(file, 'email address', m[0]);
  const prose = ext === '.html' ? visibleText(body) : ext === '.json' ? body : '';
  for (const m of prose.matchAll(DOLLARS)) report(file, 'dollar amount', prose.slice(m.index, m.index + 12).trim());
  termRes.forEach((re, i) => {
    if (re.test(body)) report(file, `private term #${i + 1}`);
  });
}

const termNote = terms.length ? `${terms.length} private terms` : 'no private-term list found (.privacy-terms.local or PRIVACY_TERMS)';
console.log(`Privacy: scanned ${files.length} files; patterns + ${termNote}.`);
if (failures) {
  console.error(`${failures} privacy problem(s).`);
  process.exit(1);
}
console.log('Nothing private found.');
