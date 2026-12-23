// The live-feed loader's rules (src/lib/live.ts), under node:test. Run: node --test tests/live-loader.test.mjs
// (the Playwright suite runs it too, in live.spec.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkFeed, chooseFeed, pulsesOf } from '../src/lib/live.ts';

const read = (p) => JSON.parse(readFileSync(join(process.cwd(), p), 'utf8'));
const graph = read('src/data/graph.json');
const fb = { manifest: read('src/data/fallback/manifest.json'), edges: read('src/data/fallback/edges.json'), nodes: read('src/data/fallback/nodes.json') };
const clone = (x) => JSON.parse(JSON.stringify(x));
const expect = (v) => ({ toBe: (w) => assert.equal(v, w), toEqual: (w) => assert.deepEqual(v, w), toBeUndefined: () => assert.equal(v, undefined),
  toMatch: (re) => assert.match(v, re), toThrow: (re) => assert.throws(v, re) });

test('the committed fallback is valid', () => {
  expect(checkFeed(fb, graph, 'fallback').problems).toEqual([]);
});

test('valid live data wins; SITE_DATA=fallback forces the fallback', () => {
  const live = clone(fb);
  expect(chooseFeed(live, fb, graph, false).source).toBe('live');
  expect(chooseFeed(live, fb, graph, true).source).toBe('fallback');
  expect(chooseFeed({}, fb, graph, false).source).toBe('fallback');
});

test('invalid live data falls back, with a warning that names the problem', () => {
  const cases = [
    ['short counts', (d) => { d.edges['twitch>clipper'].counts.pop(); }, /twitch>clipper" has 29 counts/],
    ['unknown edge', (d) => { d.edges['tim>youtube'] = { what: 'stats pulls', counts: Array(30).fill(0) }; }, /isn't a graph.json edge/],
    ['hand edge', (d) => { d.edges['tim>phluu'] = { what: 'stats pulls', counts: Array(30).fill(0) }; }, /only auto and watch edges pulse/],
    ['free text', (d) => { d.edges['twitch>clipper'].what = 'some streamer'; }, /what/],
    ['extra key', (d) => { d.nodes.clipper.title = 'x'; }, /title|Unrecognized/],
    ['as_of not a slot', (d) => { d.manifest.as_of = '2026-12-23T17:42:00Z'; }, /3-hour UTC slot/],
    ['window mismatch', (d) => { d.manifest.window.start = '2026-11-20'; }, /window ends/],
    ['fail without a date', (d) => { d.nodes.clipper.status = 'fail'; d.nodes.clipper.last_fail = null; }, /no last_fail/],
    ['missing file', (d) => { delete d.nodes; }, /nodes.json is missing/],
  ];
  for (const [name, spoil, why] of cases) {
    const live = clone(fb);
    spoil(live);
    const warnings = [];
    const feed = chooseFeed(live, fb, graph, false, (m) => warnings.push(m));
    assert.equal(feed.source, 'fallback', name);
    assert.match(warnings.join('\n'), why, name);
  }
});

test('an invalid fallback fails the build', () => {
  const bad = clone(fb);
  bad.manifest.schema = 2;
  expect(() => chooseFeed({}, bad, graph, false)).toThrow(/fallback\/ is invalid/);
});

test('pulses: live only, last 7 days, none for all-zero wires', () => {
  const live = checkFeed(clone(fb), graph, 'live').feed;
  live.edges['dash>clipper'].counts = Array(30).fill(0);
  live.edges['clipper>shorts'].counts = [...Array(23).fill(5), ...Array(7).fill(0)];
  const p = pulsesOf(live);
  expect(p['dash>clipper']).toBeUndefined();
  expect(p['clipper>shorts']).toBeUndefined();
  expect(p['twitch>clipper']).toEqual(fb.edges['twitch>clipper'].counts.slice(-7));
  expect(pulsesOf(checkFeed(fb, graph, 'fallback').feed)).toEqual({});
});
