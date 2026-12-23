// The one door to the site's data. Pages call these in their frontmatter and pass plain props down;
// components never import the JSON themselves. Every number is rendered into the HTML at build time.
// A data file that doesn't match its schema, or doesn't add up, fails the build.
import siteJson from '../data/site.json';
import graphJson from '../data/graph.json';
import { siteSchema, graphSchema, type Site, type Graph } from './schemas';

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

const site = parse<Site>('site.json', siteSchema, siteJson);
const graph = parse<Graph>('graph.json', graphSchema, graphJson);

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

export type SiteData = ReturnType<typeof getSite>;
