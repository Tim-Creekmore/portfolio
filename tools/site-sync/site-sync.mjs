// site-sync: the nightly job that refreshes /receipts and the commit counts, and publishes them if every check
// passes. Runs on Tim's PC (Windows Task Scheduler, see register-task.ps1), from a checkout that is used by
// nothing else, so it may hard-reset that checkout to origin/main on every run. Never Tim's own checkout.
//
//   node tools/site-sync/site-sync.mjs              the real run: commit + push to main if anything changed
//   node tools/site-sync/site-sync.mjs --dry-run    everything except commit and push (shows what it would do)
//
// Options (all optional):
//   --checkout <dir>   the job's own checkout (default ~/repos/_jobs/timshouse-sync; cloned if missing)
//   --remote <url>     what to clone it from when missing (default the public GitHub repo)
//   --branch <name>    the branch to reset to (default main; anything else only with --dry-run)
//   --log-dir <dir>    where logs and state go (default %LOCALAPPDATA%/site-sync)
// Environment: SITE_SYNC_MAIN = Tim's own checkout (default ~/repos/TimsHouse; read only: its local branches
// are counted by sync:git, and its git-ignored .privacy-terms.local feeds the privacy scan), REPOS_DIR = the
// folder holding the other three repos (default ~/repos; read only).
//
// One run:
//   1. fetch, reset --hard to origin/<branch>; npm ci only when package-lock.json changed
//   2. npm run sync:receipts -- --update-snapshot --no-regrade, then npm run sync:git
//   3. nothing changed -> log "unchanged" and exit 0. Anything changed outside the three allowlisted files ->
//      fail (a sync script should never write anything else)
//   4. npm run build (real data: schema + cross-checks, link check, privacy scan, live-schema check), then
//      npm run build:test + the Playwright suite (frozen fixtures, so baselines don't depend on the new data)
//   5. commit ONLY the allowlisted files as "site-sync bot" with a UTC date (the day only, no time of day),
//      push to main. A rejected push (the home server's feed bot pushes every 3 h) starts the whole run over
//      once, so what gets pushed is always exactly what was tested.
// Any failure = no push, exit 1. Each run writes a log under --log-dir/logs; the newest 30 are kept.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, appendFileSync, openSync, closeSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ALLOW = ['src/data/receipts.json', 'src/data/site.json', 'src/data/git-activity.json'];
const BOT = { name: 'site-sync bot', email: '162663439+Tim-Creekmore@users.noreply.github.com' };
const SUBJECT = 'data(sync):'; // sync-git.mjs leaves commits with this subject out of the site's count
const KEEP_LOGS = 30;
const TEST_PORT = '3917'; // the visual suite's static server; never :3000, where a dev server may be running

// ---------------------------------------------------------------- args
const argv = process.argv.slice(2);
const flag = (f) => argv.includes(f);
const opt = (f, d) => {
  const i = argv.indexOf(f);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};
const DRY = flag('--dry-run');
const CHECKOUT = resolve(opt('--checkout', join(homedir(), 'repos', '_jobs', 'timshouse-sync')));
const REMOTE = opt('--remote', 'https://github.com/Tim-Creekmore/portfolio.git');
const BRANCH = opt('--branch', 'main');
const LOG_DIR = resolve(opt('--log-dir', join(process.env.LOCALAPPDATA || join(homedir(), '.local', 'state'), 'site-sync')));
const MAIN = resolve(process.env.SITE_SYNC_MAIN || join(homedir(), 'repos', 'TimsHouse'));
const REPOS_DIR = resolve(process.env.REPOS_DIR || join(homedir(), 'repos'));

// ---------------------------------------------------------------- log
const started = new Date();
const stamp = started.toISOString().replace(/[:.]/g, '-').slice(0, 19) + 'Z';
mkdirSync(join(LOG_DIR, 'logs'), { recursive: true });
const LOG = join(LOG_DIR, 'logs', `${stamp}${DRY ? '-dry-run' : ''}.log`);
function log(msg, { quiet = false } = {}) {
  const line = `${new Date().toISOString().slice(11, 19)}  ${msg}`;
  appendFileSync(LOG, line + '\n');
  if (!quiet) console.log(line);
}
function prune() {
  const dir = join(LOG_DIR, 'logs');
  const files = readdirSync(dir).filter((n) => n.endsWith('.log')).sort();
  for (const n of files.slice(0, Math.max(0, files.length - KEEP_LOGS))) rmSync(join(dir, n), { force: true });
}
const STATE = join(LOG_DIR, 'state.json');
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};

class Stop extends Error {}
const fail = (msg) => {
  throw new Stop(msg);
};

// Runs a command in the checkout. Output goes to the log (not the console unless it fails).
function run(cmd, args, { env = {}, allowFail = false, cwd = CHECKOUT, show = false } = {}) {
  const shell = process.platform === 'win32' && (cmd === 'npm' || cmd === 'npx');
  const fullEnv = { ...process.env, ...env };
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete fullEnv[k];
  log(`$ ${cmd} ${args.join(' ')}`, { quiet: !show });
  const r = spawnSync(cmd, args, { cwd, env: fullEnv, shell, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, windowsHide: true });
  const out = `${r.stdout || ''}${r.stderr || ''}`.trimEnd();
  if (out) appendFileSync(LOG, out.replace(/^/gm, '    ') + '\n');
  if (r.error) fail(`${cmd} could not start: ${r.error.message}`);
  if (r.status !== 0 && !allowFail) {
    console.error(out.split('\n').slice(-25).join('\n'));
    fail(`${cmd} ${args.join(' ')} exited ${r.status}`);
  }
  return { code: r.status, out: (r.stdout || '').trim(), raw: r.stdout || '' };
}
const git = (...args) => run('git', args).out;

// ---------------------------------------------------------------- lock (one run at a time)
const LOCK = join(LOG_DIR, 'lock');
function lock() {
  if (process.env.SITE_SYNC_LOCK_HELD) return () => {};
  try {
    if (existsSync(LOCK) && Date.now() - statSync(LOCK).mtimeMs > 3 * 3600e3) rmSync(LOCK, { force: true }); // stale
    closeSync(openSync(LOCK, 'wx'));
  } catch {
    console.log('site-sync: another run is in progress; nothing done');
    process.exit(0);
  }
  return () => rmSync(LOCK, { force: true });
}

// ---------------------------------------------------------------- steps
const sha = (p) => (existsSync(p) ? createHash('sha256').update(readFileSync(p)).digest('hex') : null);
const SELF = fileURLToPath(import.meta.url);
const SELF_IN_CHECKOUT = resolve(SELF).toLowerCase().startsWith(CHECKOUT.toLowerCase());

function ensureCheckout() {
  if (CHECKOUT.toLowerCase() === MAIN.toLowerCase()) fail('the job must never run in your own checkout; pass another --checkout');
  if (!existsSync(join(CHECKOUT, '.git'))) {
    log(`cloning ${REMOTE} into the job's checkout`);
    mkdirSync(CHECKOUT, { recursive: true });
    run('git', ['clone', '--quiet', '-c', 'core.autocrlf=false', '--branch', BRANCH, REMOTE, CHECKOUT], { cwd: CHECKOUT });
  }
  // Byte-exact files (the sync scripts write LF), and the bot's identity for this clone only.
  const crlf = run('git', ['config', '--get', 'core.autocrlf'], { allowFail: true }).out;
  git('config', 'core.autocrlf', 'false');
  git('config', 'user.name', BOT.name);
  git('config', 'user.email', BOT.email);
  return crlf !== 'false';
}

function resetToOrigin(rewriteAll) {
  git('fetch', '--quiet', 'origin', BRANCH);
  git('reset', '--quiet', '--hard', `origin/${BRANCH}`);
  if (rewriteAll) git('checkout-index', '--all', '--force'); // first run after turning autocrlf off
  git('clean', '--quiet', '-fd'); // untracked files go; ignored ones (node_modules, dist) stay
  return git('rev-parse', '--short', 'HEAD');
}

// The lock file's hash is kept inside node_modules, so it always describes the install that is there.
function installIfNeeded() {
  const h = sha(join(CHECKOUT, 'package-lock.json'));
  const mark = join(CHECKOUT, 'node_modules', '.site-sync-lock-hash');
  if (existsSync(mark) && readFileSync(mark, 'utf8').trim() === h) return log('deps: package-lock.json unchanged, no install');
  log('deps: package-lock.json changed (or first run): npm ci');
  run('npm', ['ci', '--no-audit', '--no-fund']);
  run('npx', ['playwright', 'install', 'chromium']);
  writeFileSync(mark, h + '\n');
}

function changedFiles() {
  // -z: exact paths; untracked files count too. Raw output: each entry starts "XY " and X may be a space.
  const raw = run('git', ['status', '--porcelain', '-z', '--untracked-files=all']).raw;
  return raw.split('\0').filter(Boolean).map((e) => e.slice(3).replace(/\\/g, '/'));
}

function privacyTerms() {
  const p = join(MAIN, '.privacy-terms.local');
  if (!existsSync(p)) fail(`no .privacy-terms.local in ${MAIN}: the privacy scan would run without the private terms`);
  return readFileSync(p, 'utf8');
}

function summary() {
  const r = JSON.parse(readFileSync(join(CHECKOUT, 'src/data/receipts.json'), 'utf8'));
  const g = JSON.parse(readFileSync(join(CHECKOUT, 'src/data/git-activity.json'), 'utf8'));
  const hits = r.graded.filter((c) => c.hit).length;
  return { receipts: r.date, record: `${hits}/${r.graded.length}`, gitAsOf: g.as_of };
}

// One full pass. Returns 'unchanged' | 'dry-run' | 'pushed' | 'rejected'.
function attempt(n, rewriteAll) {
  const head = resetToOrigin(rewriteAll && n === 1);
  log(`attempt ${n}: ${BRANCH} at ${head}`);

  // A newer version of this script came in with the reset: run that one instead (once).
  if (n === 1 && SELF_IN_CHECKOUT && !process.env.SITE_SYNC_REEXEC && sha(SELF) !== SELF_HASH) {
    log('the job script itself changed on origin; handing over to the new version');
    const r = spawnSync(process.execPath, [SELF, ...argv], { stdio: 'inherit', env: { ...process.env, SITE_SYNC_REEXEC: '1', SITE_SYNC_LOCK_HELD: '1' }, windowsHide: true });
    return { handedOver: r.status ?? 1 };
  }

  installIfNeeded();

  log('sync: receipts');
  run('node', ['scripts/sync-receipts.mjs', '--update-snapshot', '--no-regrade'], { show: true });
  log('sync: commit counts');
  run('node', ['scripts/sync-git.mjs'], { env: { REPOS_DIR, SITE_REPO: MAIN }, show: true });

  const changed = changedFiles();
  const outside = changed.filter((f) => !ALLOW.includes(f));
  if (outside.length) fail(`the syncs changed files outside the allowlist: ${outside.join(', ')}`);
  if (!changed.length) return 'unchanged';
  log(`changed: ${changed.join(', ')}`);
  appendFileSync(LOG, run('git', ['diff', '--stat']).out.replace(/^/gm, '    ') + '\n');

  const terms = privacyTerms();
  log('check: npm run build (real data)');
  run('npm', ['run', 'build'], { env: { SITE_DATA: undefined, PRIVACY_TERMS: terms } });
  log('check: npm run build:test (frozen fixtures)');
  run('npm', ['run', 'build:test'], { env: { PRIVACY_TERMS: terms } });
  log('check: Playwright suite');
  const t = run('npx', ['playwright', 'test', '--reporter=line'], { env: { PW_PORT: TEST_PORT, BASE_URL: undefined, CI: undefined } });
  log(`tests: ${(t.out.match(/\d+ passed[^\n]*/) || ['passed'])[0]}`);

  const after = changedFiles();
  const stray = after.filter((f) => !ALLOW.includes(f));
  if (stray.length) fail(`the checks left changes outside the allowlist: ${stray.join(', ')}`);

  const s = summary();
  const day = new Date().toISOString().slice(0, 10);
  const subject = `${SUBJECT} receipts ${s.receipts} (${s.record}), commits through ${s.gitAsOf}`;
  if (DRY) {
    log(`dry run: would commit ${after.join(', ')} as "${BOT.name}" <${BOT.email}>, dated ${day}T00:00:00+0000`);
    log(`dry run: subject "${subject}"; would push HEAD to ${BRANCH}`);
    return 'dry-run';
  }

  git('add', '--', ...ALLOW);
  const staged = git('diff', '--cached', '--name-only').split('\n').filter(Boolean);
  if (!staged.length) return 'unchanged';
  if (staged.some((f) => !ALLOW.includes(f))) fail(`staged files outside the allowlist: ${staged.join(', ')}`);
  const date = `${day}T00:00:00+0000`; // the UTC day only: never the time of day
  run('git', ['commit', '--quiet', '-m', subject], {
    env: {
      GIT_AUTHOR_NAME: BOT.name, GIT_AUTHOR_EMAIL: BOT.email, GIT_COMMITTER_NAME: BOT.name, GIT_COMMITTER_EMAIL: BOT.email,
      GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, TZ: 'UTC',
    },
  });
  const p = run('git', ['push', '--quiet', 'origin', `HEAD:${BRANCH}`], { allowFail: true });
  if (p.code === 0) {
    log(`pushed ${git('rev-parse', '--short', 'HEAD')}: ${subject}`);
    return 'pushed';
  }
  log(`push rejected (attempt ${n})`);
  return 'rejected';
}

// ---------------------------------------------------------------- main
const SELF_HASH = sha(SELF);
if (BRANCH !== 'main' && !DRY) {
  console.error('site-sync: --branch other than main is for --dry-run only');
  process.exit(2);
}
const unlock = lock();
let code = 0;
let handedOver = false;
try {
  log(`site-sync${DRY ? ' (dry run)' : ''}: checkout ${CHECKOUT}, log ${LOG}`, { quiet: false });
  const rewriteAll = ensureCheckout();
  let result;
  for (const n of [1, 2]) {
    result = attempt(n, rewriteAll);
    if (result !== 'rejected') break;
  }
  if (result?.handedOver !== undefined) {
    code = result.handedOver;
    handedOver = true;
  } else {
    if (result === 'rejected') fail('push rejected twice');
    if (!DRY) Object.assign(state, { last_run: started.toISOString(), result, fails_in_a_row: 0 }), delete state.error;
    log(result === 'unchanged' ? 'unchanged: nothing to publish' : `done: ${result}`);
  }
} catch (e) {
  code = 1;
  const msg = e instanceof Stop ? e.message : `${e?.name}: ${e?.message}`;
  log(`FAILED, nothing pushed: ${msg}`);
  if (!DRY) Object.assign(state, { last_run: started.toISOString(), result: 'error', error: msg.slice(0, 500), fails_in_a_row: (state.fails_in_a_row || 0) + 1 });
} finally {
  // A dry run leaves the real run's state alone; so does a run that handed over to a newer script.
  if (!DRY && !handedOver) writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');
  prune();
  unlock();
}
process.exit(code);
