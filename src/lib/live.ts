// The live feed (phase 2): what the home server's exporter writes to src/data/live/, three small JSON files.
// Only the bot writes src/data/live/ (tools/site-export/); humans never edit it. src/data/fallback/ holds a
// committed snapshot of the same shape, made by the same exporter, for builds without a feed and for tests.
//
// Which one a build reads:
//   - SITE_DATA=fallback       -> fallback, always (the visual tests build this way so baselines don't move)
//   - live/ present and valid  -> live
//   - live/ missing            -> fallback, quietly
//   - live/ invalid            -> fallback, with a build warning naming the problem
//   - fallback invalid         -> the build fails
//
// The contract is in DESIGN.md ("Live feed") and tools/site-export/README.md. The JSON Schema the exporter
// checks itself against (tools/site-export/live.schema.json) is generated from the zod shapes below by
// scripts/build-live-schema.mjs, so keep this file free of anything plain Node can't run: the globs are
// only evaluated inside functions, which Vite rewrites and Node never calls.
import { z } from 'astro/zod';

/* ---------- shapes ---------- */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dates are UTC ISO days, e.g. 2026-12-23');
// as_of is the exporter's 3-hour timer slot, not the moment anything happened.
const slot = z.string().regex(/^\d{4}-\d{2}-\d{2}T(00|03|06|09|12|15|18|21):00:00Z$/, 'as_of is a 3-hour UTC slot, e.g. 2026-12-23T18:00:00Z');

export const EDGE_WHAT = [
  'VODs mined',
  'clips made Gold',
  'Shorts went public',
  'videos published',
  'stats pulls',
  'Shorts stats refreshes',
  'desktop backups ok',
] as const;
export const JOB_NAMES = ['Watch', 'Approvals', 'Nightly', 'Upload', 'Weekly report'] as const;
export const LIVE_NODES = ['clipper', 'homelab', 'dash', 'backups'] as const;
const nodeStatus = z.enum(['ok', 'fail', 'idle']);

export const manifestSchema = z
  .object({
    schema: z.literal(1),
    as_of: slot,
    stale_after_h: z.number().int().min(1).max(72),
    window: z.object({ start: isoDate, days: z.number().int().min(7).max(60) }).strict(),
    feeds: z
      .object({
        edges: z.object({ ok: z.boolean() }).strict(),
        nodes: z.object({ ok: z.boolean() }).strict(),
      })
      .strict(),
  })
  .strict();

// One key per graph.json edge "from>to"; only edges with a real source appear. counts = events per UTC day,
// oldest first, one entry per window day.
export const edgesSchema = z.record(
  z.string().regex(/^[a-z]+>[a-z]+$/),
  z.object({ what: z.enum(EDGE_WHAT), counts: z.array(z.number().int().min(0).max(100000)) }).strict(),
);

const job = z
  .object({
    name: z.enum(JOB_NAMES),
    status: nodeStatus,
    last_ok: isoDate.nullable(),
    last_fail: isoDate.nullable(),
    days: z.array(z.enum(['ok', 'fail', 'none'])),
  })
  .strict();

const liveNode = z
  .object({
    status: nodeStatus,
    last_ok: isoDate.nullable().optional(),
    last_fail: isoDate.nullable().optional(),
    up_days: z.number().int().min(0).max(10000).optional(),
    jobs: z.array(job).optional(),
  })
  .strict();

export const nodesSchema = z.record(z.enum(LIVE_NODES), liveNode);

export type Manifest = z.infer<typeof manifestSchema>;
export type Edges = z.infer<typeof edgesSchema>;
export type LiveNodes = z.infer<typeof nodesSchema>;
export type LiveNode = z.infer<typeof liveNode>;

/* ---------- loading ---------- */

export interface Feed {
  source: 'live' | 'fallback';
  manifest: Manifest;
  edges: Edges;
  nodes: LiveNodes;
}

export type Files = Record<string, unknown>;
const FILES = ['manifest', 'edges', 'nodes'] as const;

function byName(glob: Record<string, unknown>): Files {
  const out: Files = {};
  for (const [path, v] of Object.entries(glob)) out[path.replace(/^.*\/([^/]+)\.json$/, '$1')] = v;
  return out;
}

function issues(name: string, r: { success: boolean; error?: { issues: { path: (string | number)[]; message: string }[] } }) {
  return r.success ? [] : r.error!.issues.map((i) => `${name}.json ${i.path.join('.') || '(top)'}: ${i.message}`);
}

const addDays = (iso: string, n: number) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

// Validates one set (live or fallback). Returns the problems, or the feed. `graph` is graph.json, for the
// cross-checks the shapes can't express.
export function checkFeed(files: Files, graph: { edges: { from: string; to: string; style: string }[] }, source: Feed['source']): { feed?: Feed; problems: string[] } {
  const missing = FILES.filter((f) => !(f in files));
  if (missing.length) return { problems: missing.map((f) => `${f}.json is missing`) };
  const m = manifestSchema.safeParse(files.manifest);
  const e = edgesSchema.safeParse(files.edges);
  const n = nodesSchema.safeParse(files.nodes);
  const problems = [...issues('manifest', m), ...issues('edges', e), ...issues('nodes', n)];
  if (problems.length) return { problems };
  const manifest = m.data!, edges = e.data!, nodes = n.data!;
  const days = manifest.window.days;
  if (addDays(manifest.window.start, days - 1) !== manifest.as_of.slice(0, 10))
    problems.push(`manifest.json window ends ${addDays(manifest.window.start, days - 1)}, but as_of is ${manifest.as_of.slice(0, 10)}`);
  // Truth rule: pulses only on wires that run unattended, so only auto and timer edges can carry counts.
  const style = new Map(graph.edges.map((x) => [`${x.from}>${x.to}`, x.style]));
  for (const [k, v] of Object.entries(edges)) {
    if (!style.has(k)) problems.push(`edges.json "${k}" isn't a graph.json edge`);
    else if (style.get(k) !== 'auto' && style.get(k) !== 'watch') problems.push(`edges.json "${k}" is a ${style.get(k)} edge; only auto and watch edges pulse`);
    if (v.counts.length !== days) problems.push(`edges.json "${k}" has ${v.counts.length} counts for a ${days}-day window`);
  }
  if (!manifest.feeds.edges.ok && Object.keys(edges).length) problems.push('manifest.json says edges are not ok, but edges.json has edges');
  if (!manifest.feeds.nodes.ok && Object.keys(nodes).length) problems.push('manifest.json says nodes are not ok, but nodes.json has nodes');
  for (const [id, node] of Object.entries(nodes)) {
    for (const j of node!.jobs ?? []) if (j.days.length !== days) problems.push(`nodes.json ${id}.${j.name} has ${j.days.length} days for a ${days}-day window`);
    if (node!.status === 'fail' && !node!.last_fail) problems.push(`nodes.json ${id} is fail with no last_fail date`);
  }
  if (problems.length) return { problems };
  return { feed: { source, manifest, edges, nodes }, problems };
}

// Picks the set a build reads (rules at the top of this file). Pure, so tests can call it.
export function chooseFeed(
  live: Files,
  fallback: Files,
  graph: Parameters<typeof checkFeed>[1],
  forced: boolean,
  warn: (msg: string) => void = console.warn,
): Feed {
  if (!forced && Object.keys(live).length) {
    const r = checkFeed(live, graph, 'live');
    if (r.feed) return r.feed;
    warn(`\n[live feed] src/data/live/ is invalid, building from src/data/fallback/ instead:\n  ${r.problems.join('\n  ')}\n`);
  }
  const r = checkFeed(fallback, graph, 'fallback');
  if (!r.feed) throw new Error(`src/data/fallback/ is invalid:\n  ${r.problems.join('\n  ')}`);
  return r.feed;
}

let cached: Feed | null = null;

export function getFeed(): Feed {
  if (cached) return cached;
  const graph = Object.values(import.meta.glob('../data/graph.json', { eager: true, import: 'default' }))[0] as any;
  const live = byName(import.meta.glob('../data/live/*.json', { eager: true, import: 'default' }));
  const fallback = byName(import.meta.glob('../data/fallback/*.json', { eager: true, import: 'default' }));
  return (cached = chooseFeed(live, fallback, graph, process.env.SITE_DATA === 'fallback'));
}

/* ---------- what pages and the sky read ---------- */

// "2026-12-23T18:00:00Z" -> "2026-12-23 18:00 UTC"
export const slotLabel = (asOf: string) => `${asOf.slice(0, 10)} ${asOf.slice(11, 16)} UTC`;

// The feed line. Built from the data only, never from the build's clock. The page's stale check (FeedLine
// component) swaps in the "No signal" wording in the visitor's browser.
export function feedLine() {
  const f = getFeed();
  const when = slotLabel(f.manifest.as_of);
  return {
    source: f.source,
    asOf: f.manifest.as_of,
    staleAfterH: f.manifest.stale_after_h,
    text: f.source === 'live' ? `Live · as of ${when}` : `Snapshot ${f.manifest.as_of.slice(0, 10)} · not live`,
    staleText: `No signal · last ${when}`,
  };
}

export type RingStatus = 'live' | 'fail' | 'idle';
const RING: Record<z.infer<typeof nodeStatus>, RingStatus> = { ok: 'live', fail: 'fail', idle: 'idle' };

// A live node's status as words, for the HTML (the canvas ring says the same thing).
export function liveStatus(id: string): { ring: RingStatus; word: string; date: string | null } | null {
  const n = getFeed().nodes[id as (typeof LIVE_NODES)[number]];
  if (!n || !getFeed().manifest.feeds.nodes.ok) return null;
  // Dated words, so they stay true on a snapshot too: "Last ok 2026-12-23", never "Running".
  if (n.status === 'fail') return { ring: 'fail', word: `Failed ${n.last_fail}`, date: n.last_fail ?? null };
  if (n.status === 'idle') return { ring: 'idle', word: n.last_ok ? `Idle · last ok ${n.last_ok}` : 'Idle', date: n.last_ok ?? null };
  const day = getFeed().manifest.as_of.slice(0, 10);
  if (n.up_days !== undefined) return { ring: 'live', word: `Up ${n.up_days} ${n.up_days === 1 ? 'day' : 'days'} · ${day}`, date: day };
  return { ring: 'live', word: n.last_ok ? `Last ok ${n.last_ok}` : 'Ok', date: n.last_ok ?? null };
}

// What the sky adds on top of getSkyData(): status overlays for the nodes the server watches, the last 7
// days of each edge's counts (oldest first) for the pulse replay, and the feed's age for the stale check.
// A fallback build carries no pulses: a snapshot can't vouch that a wire is running now.
export function getLiveSky() {
  const f = getFeed();
  const status: Record<string, RingStatus> = {};
  const note: Record<string, string> = {};
  for (const id of LIVE_NODES) {
    const s = liveStatus(id);
    if (!s) continue;
    status[id] = s.ring;
    if (s.ring === 'fail') note[id] = `failed ${s.date}`;
  }
  const pulses = pulsesOf(f);
  return { status, note, pulses, feed: { source: f.source, as_of: f.manifest.as_of, stale_after_h: f.manifest.stale_after_h } };
}

// The last 7 days of each edge's counts, oldest first, for edges with at least one event in them. Empty for a
// fallback build or a feed whose edges aren't ok: a snapshot can't vouch that a wire is running now.
export function pulsesOf(f: Feed): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  if (f.source !== 'live' || !f.manifest.feeds.edges.ok) return out;
  for (const [k, v] of Object.entries(f.edges)) {
    const last7 = v.counts.slice(-7);
    if (last7.some((c) => c > 0)) out[k] = last7;
  }
  return out;
}

// 7-day sums, for copy that wants a number ("2 Shorts went public in the last 7 days").
export function weekSum(edge: string): number | null {
  const e = getFeed().edges[edge];
  return e ? e.counts.slice(-7).reduce((a, b) => a + b, 0) : null;
}
