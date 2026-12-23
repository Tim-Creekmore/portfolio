// Builds the three self-contained /graph mockups from src/ + the site's real data. Run: node design/graph/build.mjs
// Data in: src/data/graph.json, src/data/live/*, src/data/site.json, src/data/receipts.json (names dropped),
// design/graph/git-activity.json (commit counts per UTC day). Nothing else.
import { readFileSync, writeFileSync } from 'node:fs';
const here = new URL('./', import.meta.url);
const J = (p) => JSON.parse(readFileSync(new URL(p, here), 'utf8'));
const T = (p) => readFileSync(new URL(p, here), 'utf8');

const graph = J('../../src/data/graph.json'), site = J('../../src/data/site.json'), rc = J('../../src/data/receipts.json');
const man = J('../../src/data/live/manifest.json'), le = J('../../src/data/live/edges.json'), ln = J('../../src/data/live/nodes.json');
const git = J('./git-activity.json');
delete git.$comment;

const D = {
  asOf: man.as_of, staleH: man.stale_after_h, start: '2026-11-18', days: 36,
  feed: { start: man.window.start, edges: le, nodes: ln },
  nodes: graph.nodes.map(({ id, label, kind, type, pos, phone }) => ({ id, label: label.replace(' · planned', ''), kind, type, pos, phone })),
  edges: graph.edges, hubs: graph.hubs, status: Object.fromEntries(Object.entries(graph.status).filter(([k]) => k[0] !== '$')),
  season: site.season, snapshot: { date: site.snapshot.date, clipperTests: site.snapshot.clipperTests },
  units: Object.fromEntries(site.units.map((u) => [u.id, { say: u.say, title: u.title }])),
  channels: Object.fromEntries(site.channels.map((c) => [c.id, { say: c.say, url: c.url, handle: c.handle }])),
  // receipts: date made, kind of call, hit, on YouTube. Never the player (those are on /receipts only).
  receipts: { date: rc.date, week: rc.data_through_week, graded: rc.graded.map((g) => [g.made_on, g.category, g.hit ? 1 : 0]), open: rc.open.map((g) => [g.made_on, g.category]) },
  git,
};

const css = T('src/shared.css'), lib = T('src/lib.js');
for (const [src, out] of [['a.html', 'a-harness.html'], ['b.html', 'b-orrery.html'], ['c.html', 'c-score.html']]) {
  const html = T('src/' + src).replace('/*@css*/', () => css).replace('/*@data*/', () => 'const D=' + JSON.stringify(D) + ';').replace('/*@lib*/', () => lib);
  writeFileSync(new URL(out, here), html);
  console.log(out, (html.length / 1024).toFixed(1) + ' KB');
}
