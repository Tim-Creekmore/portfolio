// Shapes of the hand-edited data in src/data/. A file that doesn't match fails the build.
import { z } from 'astro/zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dates are ISO, e.g. 2026-12-16');
const https = z.string().url().startsWith('https://');
const status = z.enum(['live', 'build', 'season']);

const statRef = z.object({ stat: z.enum(['clipperTests']) });
const spec = z.tuple([z.string().min(1), z.union([z.string().min(1), statRef])]);

export const siteSchema = z.object({
  $comment: z.string().optional(),
  season: z.enum(['in', 'off']),
  snapshot: z.object({
    $comment: z.string().optional(),
    date: isoDate,
    clipperTests: z.number().int().nonnegative(),
    clipperTestsDate: isoDate,
    calls: z.array(z.union([z.literal(0), z.literal(1)])).min(1),
  }),
  person: z.object({ name: z.string(), pitchLead: z.string(), pitchRest: z.string() }),
  links: z.object({ github: https, streamClipper: https, streamClipperPrivacy: https }),
  channels: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      handle: z.string().startsWith('@'),
      url: https,
      status,
      say: z.string(),
      sayWide: z.string().optional(),
    }),
  ),
  units: z.array(
    z.object({
      id: z.string(),
      group: z.enum(['Machines', 'Hosts', 'Tools', 'Records']),
      name: z.string(),
      title: z.string().optional(),
      say: z.string(),
      specs: z.array(spec).optional(),
    }),
  ),
});

const nodeType = z.enum(['op', 'ch', 'ext', 'out', 'sys', 'rec', 'host', 'tool', 'src', 'part', 'plan']);
const edgeStyle = z.enum(['auto', 'hand', 'plan', 'watch', 'host', 'uses']);
const focusKey = z.enum(['all', 'channels', 'wiring', 'clipper', 'pipeline', 'homelab', 'receipts', 'end']);

export const graphSchema = z.object({
  $comment: z.string().optional(),
  nodes: z.array(
    z.object({
      id: z.string().regex(/^[a-z]+$/),
      label: z.string().min(1),
      kind: z.string(),
      type: nodeType,
      pos: z.tuple([z.number(), z.number(), z.number()]),
      phone: z.boolean(),
    }),
  ),
  edges: z.array(
    z.object({ from: z.string(), to: z.string(), style: edgeStyle, label: z.string().optional() }),
  ),
  hubs: z.array(z.string()),
  status: z.record(z.string()),
  focus: z.record(
    focusKey,
    z.object({
      ids: z.array(z.string()).nullable(),
      yaw: z.number(),
      pitch: z.number(),
      tight: z.number(),
      centre: z.string().optional(),
      radius: z.number().optional(),
    }),
  ),
  diagram: z.object({
    $comment: z.string().optional(),
    labels: z.record(z.object({ text: z.string(), short: z.string().optional() })),
    bus: z.string(),
  }),
});

export type Site = z.infer<typeof siteSchema>;
export type Graph = z.infer<typeof graphSchema>;
export type FocusKey = z.infer<typeof focusKey>;

// src/data/receipts.json, written by scripts/sync-receipts.mjs. Only these fields, nothing else (strict).
const call = {
  made_on: isoDate,
  name: z.string().min(1),
  team: z.string().regex(/^[A-Z]{2,3}$/, 'team is an NFL abbreviation, e.g. JAX'),
  position: z.enum(['QB', 'RB', 'WR', 'TE']),
  category: z.enum(['start', 'sit', 'add', 'stash', 'fake_breakout', 'pass']),
  confidence: z.enum(['high', 'medium', 'low']),
  window: z.tuple([z.number().int().positive(), z.number().int().positive()]),
  youtube: z.boolean(),
};
export const receiptsSchema = z
  .object({
    $comment: z.string().optional(),
    date: isoDate,
    data_through_week: z.number().int().positive(),
    graded: z.array(z.object({ ...call, hit: z.boolean() }).strict()).min(1),
    open: z.array(z.object(call).strict()),
  })
  .strict();

export type Receipts = z.infer<typeof receiptsSchema>;
export type CallCategory = Receipts['graded'][number]['category'];

// src/data/git-activity.json, written by scripts/sync-git.mjs. Counts and UTC dates only (strict): there is no
// field a commit subject, an author, a time of day or a path could ride in on.
const dayCounts = z.record(isoDate, z.number().int().positive().max(1000));
const repoActivity = z
  .object({ first: isoDate, total: z.number().int().positive(), active_days: z.number().int().positive(), days: dayCounts })
  .strict();
export const GIT_REPOS = ['clipper', 'pipeline', 'homelab', 'site'] as const;
export const gitSchema = z
  .object({
    $comment: z.string().optional(),
    as_of: isoDate,
    from: isoDate,
    repos: z.object({ clipper: repoActivity, pipeline: repoActivity, homelab: repoActivity, site: repoActivity }).strict(),
  })
  .strict();
export type GitActivity = z.infer<typeof gitSchema>;
