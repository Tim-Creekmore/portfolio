// TRACE: one model for both places it shows (DESIGN.md "TRACE"). Given something the system produced and a
// day, it returns the path that made it, walked backwards (output first, sources and host last), with only
// facts the site already publishes: counts and UTC dates. /receipts calls it at build time for each call's
// thread; /telemetry's script calls the same functions in the browser for the day under the playhead.
//
// Pure on purpose: no imports, no data files. The caller hands in a TraceSrc, so the same code reads the
// build's data (site.ts, live.ts) or the numbers already on the page (#tl-data).
//
// Truth rules: a fact with no data for that day is left out (never a zero for a day nobody counted); a
// failed job stays, in words. No names, titles, links or times of day ever pass through here.

export type Fact = [value: string, label: string, flag?: 'fail'];
export interface TraceSrc<Day> {
  /** A counted series on a day: a wire "from>to", or "git:<repo>". null = no data for that day. */
  num(key: string, day: Day): number | null;
  /** The jobs that ran that day: [name, ok]. */
  jobs(day: Day): [string, boolean][];
  /** id -> [name, kind] */
  node: Record<string, [string, string]>;
  /** "from>to" -> [style, label] */
  wire: Record<string, [string, string]>;
}
export interface Step {
  id: string;
  name: string;
  kind: string;
  /** The wire walked backwards to reach this step from the one before it ('' for the first). */
  wire: string;
  style: string;
  /** What that wire is, in the graph's own words ("log + grade", "runs on"). */
  label: string;
  facts: Fact[];
  leaf?: boolean;
  fail?: boolean;
  mark?: string;
}
export interface Trace {
  type: string;
  /** The day's count of the traced output; null = that day isn't counted. */
  n: number | null;
  head: string;
  failed: boolean;
  steps: Step[];
  /** Timer wires that checked in on the path that day. */
  timers: { key: string; id: string; n: number; unit: string }[];
}

/** What can be traced on /telemetry: the unit it starts from and the series that counts it. */
export const OUTPUTS = {
  shorts: { node: 'shorts', key: 'shorts>youtube', label: 'Shorts', unit: 'Shorts went public' },
  video: { node: 'waiver', key: 'pipeline>waiver', label: 'The Waiver Lab', unit: 'Videos published' },
  calls: { node: 'receipts', key: 'pipeline>receipts', label: 'Receipts ledger', unit: 'Calls logged' },
} as const;
export type Output = keyof typeof OUTPUTS;

const pl = (n: number, one: string, many: string) => (n === 1 ? one : many);
const fact = (n: number | null, one: string, many: string): Fact | null => (n == null ? null : [String(n), pl(n, one, many)]);
const some = (n: number | null, one: string, many: string) => (n ? fact(n, one, many) : null);
const head = (n: number | null, one: string, many: string, none: string) => (n == null ? 'No data yet' : n ? `${n} ${pl(n, one, many)}` : none);

function step<D>(s: TraceSrc<D>, id: string, facts: (Fact | null)[], wire = '', extra: Partial<Step> = {}): Step {
  const [name, kind] = s.node[id], w = s.wire[wire];
  return { id, name, kind, wire, style: w ? w[0] : '', label: w ? (w[0] === 'host' ? 'runs on' : w[1]) : '', facts: facts.filter((f): f is Fact => !!f), ...extra };
}
// the sources a machine reads on its own: the leaves of its path
const sources = <D>(s: TraceSrc<D>, machine: string) =>
  Object.keys(s.wire)
    .filter((k) => k.endsWith('>' + machine) && s.wire[k][0] === 'auto' && s.node[k.split('>')[0]][1] === 'source')
    .map((k) => step(s, k.split('>')[0], [], k, { leaf: true }));
const timer = <D>(s: TraceSrc<D>, key: string, day: D, one: string, many: string) => {
  const n = s.num(key, day);
  return n ? [{ key, id: key.split('>')[0], n, unit: pl(n, one, many) }] : [];
};
const desk = <D>(s: TraceSrc<D>) => step(s, 'desk', [['', 'not on the live feed']], 'pipeline>desk');

function shorts<D>(s: TraceSrc<D>, day: D): Trace {
  const pub = s.num('shorts>youtube', day), jobs = s.jobs(day), failed = jobs.some((j) => !j[1]);
  return {
    type: 'shorts', n: pub, failed,
    head: head(pub, 'Short went public', 'Shorts went public', 'No Shorts went public'),
    steps: [
      step(s, 'youtube', [fact(pub, 'Short went public', 'Shorts went public')]),
      step(s, 'shorts', [fact(s.num('clipper>shorts', day), 'clip made Gold', 'clips made Gold')], 'shorts>youtube'),
      step(s, 'clipper', [
        ...jobs.map((j): Fact => (j[1] ? ['', `${j[0]} ok`] : ['', `${j[0]} FAILED`, 'fail'])),
        some(s.num('git:clipper', day), 'commit that day', 'commits that day'),
      ], 'clipper>shorts', { fail: failed }),
      step(s, 'twitch', [fact(s.num('twitch>clipper', day), 'VOD mined', 'VODs mined')], 'twitch>clipper'),
      step(s, 'homelab', [], 'clipper>homelab'),
    ],
    timers: timer(s, 'dash>clipper', day, 'stats refresh', 'stats refreshes'),
  };
}

function video<D>(s: TraceSrc<D>, day: D): Trace {
  const v = s.num('pipeline>waiver', day);
  return {
    type: 'video', n: v, failed: false,
    head: head(v, 'video published', 'videos published', 'No videos published'),
    steps: [
      step(s, 'youtube', [fact(v, 'video published', 'videos published')]),
      step(s, 'waiver', [], 'waiver>youtube'),
      step(s, 'pipeline', [
        some(s.num('pipeline>receipts', day), 'call logged that day', 'calls logged that day'),
        some(s.num('git:pipeline', day), 'commit that day', 'commits that day'),
      ], 'pipeline>waiver'),
      step(s, 'tim', [['', 'the voice, recorded by hand']], 'tim>pipeline'),
      ...sources(s, 'pipeline'),
      desk(s),
    ],
    timers: timer(s, 'dash>waiver', day, 'stats pull', 'stats pulls'),
  };
}

// a day's calls, for the wiring view: counts only, no names there
function calls<D>(s: TraceSrc<D>, day: D): Trace {
  const n = s.num('pipeline>receipts', day);
  return {
    type: 'calls', n, failed: false,
    head: head(n, 'call logged', 'calls logged', 'No calls logged'),
    steps: [
      step(s, 'receipts', [fact(n, 'call logged', 'calls logged')]),
      step(s, 'pipeline', [some(s.num('git:pipeline', day), 'commit that day', 'commits that day')], 'pipeline>receipts'),
      ...sources(s, 'pipeline'),
      desk(s),
    ],
    timers: [],
  };
}

const BY = { shorts, video, calls };
export const trace = <D>(s: TraceSrc<D>, type: Output, day: D): Trace => BY[type](s, day);

/** One call's thread, for /receipts. Nothing here says which video carried it or the day it was graded:
 *  the data has neither, so the words stop at what is known. */
export function traceCall<D>(
  s: TraceSrc<D>,
  c: { made: D & string; result: 'hit' | 'miss' | 'open'; lastWeek: number; youtube: boolean },
  ledger: { date: string; throughWeek: number },
): Trace {
  const WORD = { hit: 'Hit', miss: 'Miss', open: 'Open' };
  return {
    type: 'call', n: 1, failed: false, head: WORD[c.result],
    steps: [
      step(s, 'receipts', [
        [WORD[c.result], c.result === 'open' ? `graded after week ${c.lastWeek}` : `graded through week ${ledger.throughWeek}`],
        [ledger.date, 'ledger of'],
      ], '', { mark: c.result }),
      step(s, 'pipeline', [
        [c.made, 'logged'],
        some(s.num('pipeline>receipts', c.made), 'call that day', 'calls that day'),
        some(s.num('git:pipeline', c.made), 'commit that day', 'commits that day'),
        ['', c.youtube ? 'went out on YouTube' : 'Not on YouTube'],
      ], 'pipeline>receipts'),
      ...sources(s, 'pipeline'),
      desk(s),
    ],
    timers: [],
  };
}
