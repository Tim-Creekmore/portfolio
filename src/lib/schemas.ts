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
