// The one door to the site's data. Pages call these in their frontmatter and pass plain props down;
// components never import the JSON themselves. Every number is rendered into the HTML at build time.
// A data file that doesn't match its schema, or doesn't add up, fails the build.
//
// Test builds (SITE_DATA=fallback, `npm run build:test`) render the values the nightly site-sync job writes
// (receipts.json, git-activity.json, and snapshot.date + snapshot.calls in site.json) from frozen copies in
// src/data/fixtures/, the way live.ts renders the feed from src/data/fallback/, so a new graded call or a
// day's commits never moves a baseline. The real files are still parsed and cross-checked in every build,
// test builds included: a broken real file fails either way.
import siteJson from '../data/site.json';
import graphJson from '../data/graph.json';
import receiptsJson from '../data/receipts.json';
import gitJson from '../data/git-activity.json';
import receiptsFixture from '../data/fixtures/receipts.json';
import gitFixture from '../data/fixtures/git-activity.json';
import snapshotFixture from '../data/fixtures/snapshot.json';
import { traceCall, type TraceSrc } from './trace';
import { siteSchema, graphSchema, receiptsSchema, gitSchema, GIT_REPOS, type Site, type Graph, type Receipts, type CallCategory, type GitActivity } from './schemas';

export type Status = 'live' | 'build' | 'off';

function fail(msg: string): never {
  throw new Error(`src/data: ${msg}`);
}

function parse<T>(name: string, schema: { safeParse: (v: unknown) => any }, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) {
    const issues = r.error.issues.map((i: any) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    fail(`${name} is invalid:\n${issues}`);
  }
  return r.data as T;
}

const FROZEN = process.env.SITE_DATA === 'fallback';

const realSite = parse<Site>('site.json', siteSchema, siteJson);
const graph = parse<Graph>('graph.json', graphSchema, graphJson);
const realReceipts = parse<Receipts>('receipts.json', receiptsSchema, receiptsJson);
const realGit = parse<GitActivity>('git-activity.json', gitSchema, gitJson);

// Only date and calls are frozen: the rest of site.json (copy, clipperTests, units) is hand-edited, and a
// hand edit is meant to move the baselines.
const frozenSnapshot = snapshotFixture as { date: string; calls: number[] };
const site: Site = FROZEN
  ? parse<Site>('fixtures/snapshot.json (over site.json)', siteSchema, {
      ...siteJson,
      snapshot: { ...realSite.snapshot, date: frozenSnapshot.date, calls: frozenSnapshot.calls },
    })
  : realSite;
const receipts = FROZEN ? parse<Receipts>('fixtures/receipts.json', receiptsSchema, receiptsFixture) : realReceipts;
const git = FROZEN ? parse<GitActivity>('fixtures/git-activity.json', gitSchema, gitFixture) : realGit;

// "season" means live in season and off out of it (DESIGN.md: switched by hand, never by date).
function resolveStatus(s: string): Status {
  if (s === 'season') return site.season === 'in' ? 'live' : 'off';
  if (s === 'live' || s === 'build') return s;
  fail(`unknown status "${s}"`);
}

// Cross-checks the schemas can't express.
const ids = new Set(graph.nodes.map((n) => n.id));
if (ids.size !== graph.nodes.length) fail('graph.json has a duplicate node id');
for (const e of graph.edges) {
  if (!ids.has(e.from) || !ids.has(e.to)) fail(`graph.json edge ${e.from}>${e.to} names a node that isn't there`);
}
for (const id of graph.hubs) if (!ids.has(id)) fail(`graph.json hub "${id}" isn't a node`);
for (const [id, s] of Object.entries(graph.status)) {
  if (id === '$comment') continue;
  if (!ids.has(id)) fail(`graph.json status names "${id}", which isn't a node`);
  resolveStatus(s);
}
for (const [k, f] of Object.entries(graph.focus)) {
  for (const id of f.ids ?? []) if (!ids.has(id)) fail(`graph.json focus.${k} names "${id}", which isn't a node`);
  if (f.centre && !ids.has(f.centre)) fail(`graph.json focus.${k}.centre isn't a node`);
}
const edgeKeys = new Set(graph.edges.map((e) => `${e.from}>${e.to}`));
for (const k of Object.keys(graph.diagram.labels)) if (!edgeKeys.has(k)) fail(`graph.json diagram label "${k}" isn't an edge`);
for (const c of site.channels) {
  if (!ids.has(c.id)) fail(`site.json channel "${c.id}" isn't a graph node`);
  if (graph.status[c.id] !== c.status) fail(`site.json channel "${c.id}" status differs from graph.json status`);
}
for (const u of site.units) if (!ids.has(u.id)) fail(`site.json unit "${u.id}" isn't a graph node`);

// receipts.json (the /receipts list) and snapshot.calls (the homepage record and the moons) must tell the
// same story: same graded calls, same order, same hits. git-activity.json (npm run sync:git): the numbers have
// to add up, and no day may fall outside its own range. Run on the real files always, and on the frozen copies
// too in a test build; `where` names the set ("" for the real files, "fixtures/" for the copies).
function crossCheck(where: string, calls: number[], receipts: Receipts, git: GitActivity) {
  const right = calls.reduce<number>((a, b) => a + b, 0);
  for (const [k, list] of [['graded', receipts.graded], ['open', receipts.open]] as const) {
    list.forEach((c, i) => {
      if (c.window[0] > c.window[1]) fail(`${where}receipts.json ${k}[${i}] (${c.made_on}) has a window that ends before it starts`);
      if (i && list[i - 1].made_on > c.made_on) fail(`${where}receipts.json ${k} isn't sorted by made_on; run npm run sync:receipts`);
    });
  }
  const fromReceipts = receipts.graded.map((c) => (c.hit ? 1 : 0));
  const hits = fromReceipts.reduce<number>((a, b) => a + b, 0);
  if (fromReceipts.length !== calls.length || hits !== right || fromReceipts.join() !== calls.join()) {
    fail(
      `${where}receipts.json and ${where ? 'fixtures/snapshot.json' : 'site.json snapshot'}.calls disagree: receipts has ${hits} hits of ${fromReceipts.length} graded, ` +
        `snapshot.calls has ${right} of ${calls.length}` +
        (fromReceipts.length === calls.length && hits === right ? ' (same totals, different order)' : '') +
        (where ? '. Refresh the fixtures together (README "Tests").' : '. Run npm run sync:receipts -- --update-snapshot, or fix site.json by hand.'),
    );
  }

  if (git.from > git.as_of) fail(`${where}git-activity.json: from is after as_of; run npm run sync:git`);
  for (const id of GIT_REPOS) {
    const r = git.repos[id];
    const days = Object.keys(r.days);
    const sum = Object.values(r.days).reduce((a, b) => a + b, 0);
    if (r.first > git.as_of) fail(`${where}git-activity.json ${id}: first commit is after as_of`);
    if (days.some((d) => d < git.from || d > git.as_of || d < r.first)) fail(`${where}git-activity.json ${id}: a day is outside ${git.from}..${git.as_of}; run npm run sync:git`);
    if (sum > r.total || days.length > r.active_days) fail(`${where}git-activity.json ${id}: days add up to more than its totals; run npm run sync:git`);
    if (id !== 'site' && !ids.has(id)) fail(`${where}git-activity.json repo "${id}" isn't a graph node`);
  }
}
crossCheck('', realSite.snapshot.calls, realReceipts, realGit);
if (FROZEN) crossCheck('fixtures/', site.snapshot.calls, receipts, git);

const calls = site.snapshot.calls;
const right = calls.reduce<number>((a, b) => a + b, 0);

export interface Unit {
  id: string;
  group: string;
  name: string;
  title: string;
  say: string;
  status: Status | null;
  specs: [string, string][];
}

export function getSite() {
  const stats = { clipperTests: site.snapshot.clipperTests };
  const units: Unit[] = site.units.map((u) => ({
    id: u.id,
    group: u.group,
    name: u.name,
    title: u.title ?? u.name,
    say: u.say,
    status: graph.status[u.id] ? resolveStatus(graph.status[u.id]) : null,
    specs: (u.specs ?? []).map(([k, v]) => [k, typeof v === 'string' ? v : String(stats[v.stat])] as [string, string]),
  }));
  return {
    season: site.season,
    person: site.person,
    links: site.links,
    snapshotDate: site.snapshot.date,
    channels: site.channels.map((c) => ({ ...c, status: resolveStatus(c.status) })),
    receipts: { graded: calls.length, right, missed: calls.length - right, calls },
    units,
    unit(id: string): Unit {
      return units.find((u) => u.id === id) ?? fail(`no unit "${id}"`);
    },
  };
}

// What the sky canvas reads: the graph with statuses resolved for the current season, plus the call order.
export function getSkyData() {
  const status: Record<string, Status> = {};
  for (const [id, s] of Object.entries(graph.status)) if (id !== '$comment') status[id] = resolveStatus(s);
  return {
    nodes: graph.nodes,
    edges: graph.edges,
    hubs: graph.hubs,
    status,
    focus: graph.focus,
    diagram: { labels: graph.diagram.labels, bus: graph.diagram.bus },
    calls,
  };
}

// For /systems: what each unit is built with and what feeds it, straight from the graph's edges.
export function getLinks(id: string) {
  const label = (n: string) => graph.nodes.find((x) => x.id === n)!.label;
  const type = (n: string) => graph.nodes.find((x) => x.id === n)!.type;
  const used = graph.edges.filter((e) => e.from === id && e.style === 'uses');
  const uses = used.filter((e) => type(e.to) !== 'plan').map((e) => label(e.to));
  const planned = used.filter((e) => type(e.to) === 'plan').map((e) => label(e.to).replace(/ · planned$/, ''));
  const inputs = graph.edges
    .filter((e) => e.to === id && (e.style === 'auto' || e.style === 'hand') && graph.nodes.find((n) => n.id === e.from)!.type === 'src')
    .map((e) => label(e.from));
  const runsOn = graph.edges.filter((e) => e.from === id && e.style === 'host').map((e) => label(e.to));
  return { uses, planned, inputs, runsOn };
}

// Plain words for each kind of call, and what makes it a hit (the grading rules of the receipts file).
export const CALL: Record<CallCategory, { word: string; hit: string }> = {
  start: { word: 'Start', hit: 'Hit if he scores like a starter that week.' },
  sit: { word: 'Sit', hit: 'Hit if he doesn’t score like a starter that week.' },
  add: { word: 'Pick up', hit: 'Grab him off waivers. Hit if he keeps getting the ball for three weeks.' },
  stash: { word: 'Stash', hit: 'Grab him now for later. Hit if he keeps getting the ball for three weeks.' },
  fake_breakout: { word: 'Fake breakout', hit: 'His points jumped but his touches didn’t. Hit if he cools off.' },
  pass: { word: 'Pass', hit: 'Leave him: his role is ending. Hit if he cools off.' },
};
const ORDER: CallCategory[] = ['start', 'sit', 'add', 'stash', 'fake_breakout', 'pass'];

// The graph as the trace model reads it (src/lib/trace.ts): names and kinds, and every wire that isn't "built with".
export function traceGraph() {
  return {
    node: Object.fromEntries(graph.nodes.map((n) => [n.id, [n.label.replace(' · planned', ''), n.kind]])) as Record<string, [string, string]>,
    wire: Object.fromEntries(graph.edges.filter((e) => e.style !== 'uses').map((e) => [`${e.from}>${e.to}`, [e.style, e.label ?? '']])) as Record<string, [string, string]>,
  };
}

// For /receipts: every call by name, graded and open, plus the record by kind of call.
export function getReceipts() {
  const row = (c: Receipts['open'][number]) => ({
    made: c.made_on,
    name: c.name,
    team: c.team,
    position: c.position,
    category: c.category,
    call: CALL[c.category].word,
    weeks: c.window[0] === c.window[1] ? `Week ${c.window[0]}` : `Weeks ${c.window[0]}–${c.window[1]}`,
    youtube: c.youtube,
  });
  // TRACE (DESIGN.md "TRACE"): each call's thread, from the shared model. A call's day can be older than
  // any feed window, so this reads the dated files directly: calls per day from this file, commits per day
  // from git-activity.json (nothing outside its from..as_of range).
  const all = [...receipts.graded, ...receipts.open];
  const src: TraceSrc<string> = {
    num: (key, day) =>
      key === 'pipeline>receipts' ? all.filter((c) => c.made_on === day).length
      : key === 'git:pipeline' && day >= git.from && day <= git.as_of ? git.repos.pipeline.days[day] ?? 0
      : null,
    jobs: () => [],
    ...traceGraph(),
  };
  const thread = (c: Receipts['open'][number], result: 'hit' | 'miss' | 'open') =>
    traceCall(src, { made: c.made_on, result, lastWeek: c.window[1], youtube: c.youtube }, { date: receipts.date, throughWeek: receipts.data_through_week }).steps;
  const graded = receipts.graded.map((c) => { const result = c.hit ? ('hit' as const) : ('miss' as const); return { ...row(c), result, thread: thread(c, result) }; });
  const open = receipts.open.map((c) => ({ ...row(c), result: 'open' as const, thread: thread(c, 'open') }));
  const hits = graded.filter((c) => c.result === 'hit').length;
  const present = new Set([...receipts.graded, ...receipts.open].map((c) => c.category));
  return {
    date: receipts.date,
    throughWeek: receipts.data_through_week,
    graded,
    open,
    hits,
    rate: Math.round((hits / graded.length) * 100),
    notOnYouTube: graded.filter((c) => !c.youtube).length,
    kinds: ORDER.filter((k) => present.has(k)).map((k) => {
      const g = graded.filter((c) => c.category === k);
      return { id: k, ...CALL[k], n: g.length, hits: g.filter((c) => c.result === 'hit').length, open: open.filter((c) => c.category === k).length };
    }),
  };
}

// For /telemetry (src/lib/telemetry.ts): the graph as written, statuses unresolved, plus what it needs from the
// other files. Calls carry only the date made, the kind and the result: never the player (those are on
// /receipts only).
export function getTelemetrySources() {
  const status: Record<string, { status: Status; seasonal: boolean }> = {};
  for (const [id, s] of Object.entries(graph.status)) if (id !== '$comment') status[id] = { status: resolveStatus(s), seasonal: s === 'season' };
  return {
    nodes: graph.nodes,
    edges: graph.edges,
    status,
    git,
    calls: {
      date: receipts.date,
      graded: receipts.graded.map((c) => ({ made: c.made_on, hit: c.hit })),
      open: receipts.open.map((c) => ({ made: c.made_on })),
    },
    says: Object.fromEntries([...site.units.map((u) => [u.id, u.say]), ...site.channels.map((c) => [c.id, c.say])]) as Record<string, string>,
    clipperTests: site.snapshot.clipperTests,
    clipperTestsDate: site.snapshot.clipperTestsDate,
    snapshotDate: site.snapshot.date,
  };
}

export type SiteData = ReturnType<typeof getSite>;
