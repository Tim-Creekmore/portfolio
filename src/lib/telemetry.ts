// /telemetry: one model, two views (Wiring and Timeline), built from the same doors as the rest of the site:
// graph.json, site.json, receipts.json and git-activity.json through site.ts, and the feed through live.ts
// (so SITE_DATA=fallback is respected). Everything is drawn here at build time, at the newest day, as plain
// HTML and SVG: the page reads without JavaScript. src/scripts/telemetry.js only moves the playhead, the
// selection and the tabs over what this file drew.
//
// Truth rules (DESIGN.md "/telemetry"): every number is a real count on a real UTC day inside the window;
// a series is null before its data starts (and after git-activity.json's as_of), never zero; births come
// only from what the data can date. No names, no times of day, no commit subjects.
import { getTelemetrySources, traceGraph } from './site';
import { OUTPUTS } from './trace';
import { getFeed, liveStatus } from './live';
import { GIT_REPOS } from './schemas';

export const DAYS = 36;
type Vals = (number | null)[];
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f1 = (n: number) => String(Math.round(n * 10) / 10);
const pct = (n: number) => `${Math.round(n * 1000) / 1000}%`;

// ---------- hand-placed layout of the wiring diagram (viewBox 830 x 474), like the sky's `pos` ----------
const P: Record<string, [number, number]> = {
  nflverse: [70, 96], sleeper: [70, 132], espn: [70, 168], tim: [70, 256], twitch: [70, 366], pipeline: [330, 132], clipper: [330, 366],
  receipts: [590, 96], waiver: [590, 168], phluu: [590, 256], shorts: [590, 366], youtube: [800, 256], desk: [250, 44], homelab: [250, 446],
  dash: [450, 446], backups: [620, 446], takes: [230, 196], uploader: [510, 168],
};
const WP: Record<string, string> = {
  'twitch>clipper': 'M70,366H330', 'clipper>shorts': 'M330,366H590', 'shorts>youtube': 'M590,366H720V256H800',
  'nflverse>pipeline': 'M70,96H200V132H330', 'sleeper>pipeline': 'M70,132H330', 'espn>pipeline': 'M70,168H200V132H330',
  'tim>pipeline': 'M70,256H230V132H330', 'pipeline>receipts': 'M330,132H540V96H590', 'pipeline>waiver': 'M330,132H400V168H590',
  'waiver>youtube': 'M590,168H720V256H800', 'tim>phluu': 'M70,256H590', 'phluu>youtube': 'M590,256H800',
  'clipper>homelab': 'M330,366V446', 'pipeline>desk': 'M330,132V44',
  'dash>waiver': 'M450,446V416H545V204H590V178', 'dash>clipper': 'M450,446V416H342V377', 'backups>phluu': 'M620,446V288H590V266',
};
const WL: Record<string, [number, number, string]> = {
  'twitch>clipper': [200, 383, 'middle'], 'clipper>shorts': [350, 383, 'start'], 'shorts>youtube': [632, 383, 'start'], 'pipeline>receipts': [548, 113, 'start'],
  'pipeline>waiver': [500, 186, 'start'], 'dash>waiver': [553, 223, 'start'], 'dash>clipper': [352, 409, 'start'], 'backups>phluu': [628, 307, 'start'],
  'tim>phluu': [400, 247, 'middle'], 'tim>pipeline': [240, 240, 'start'], 'phluu>youtube': [606, 273, 'start'],
};
// A tool that sits on a wire, like an inline part on a harness: the pipeline uses it for what that wire carries.
const INLINE: Record<string, string> = { takes: 'tim>pipeline', uploader: 'pipeline>waiver' };
const SHORT: Record<string, string> = { 'twitch>clipper': 'VODs mined', 'clipper>shorts': 'made Gold', 'shorts>youtube': 'went public', 'pipeline>receipts': 'calls', 'pipeline>waiver': 'videos', 'dash>waiver': 'stats pulls', 'dash>clipper': 'refreshes', 'backups>phluu': 'backup ok' };
const HANDL: Record<string, string> = { 'tim>phluu': 'by hand', 'tim>pipeline': 'voice', 'phluu>youtube': 'planned' };
const RV: Record<string, string> = { twitch: 'twitch>clipper', clipper: 'clipper>shorts', shorts: 'shorts>youtube', pipeline: 'pipeline>waiver', receipts: 'pipeline>receipts', waiver: 'pipeline>waiver', dash: 'dash>waiver', backups: 'backups>phluu' };
const RACK: [string, string[]][] = [
  ['Input', ['twitch', 'nflverse', 'sleeper', 'espn', 'tim']], ['Machine', ['clipper', 'pipeline', 'takes', 'uploader']],
  ['Output', ['shorts', 'receipts', 'waiver', 'phluu']], ['Platform', ['youtube']], ['Hosts and timers', ['homelab', 'dash', 'backups', 'desk']],
];
const UNITS = ['clipper', 'pipeline', 'takes', 'uploader', 'phluu', 'dash', 'backups', 'homelab'];
const ONE: Record<string, string> = { 'VODs mined': 'VOD mined', 'clips made Gold': 'clip made Gold', 'Shorts went public': 'Short went public', 'videos published': 'video published', 'stats pulls': 'stats pull', 'Shorts stats refreshes': 'Shorts stats refresh', 'desktop backups ok': 'desktop backup ok', 'calls logged': 'call logged' };
const BEGINS: Record<string, string> = { 'stats pulls': 'Stats pulls begin.', 'Shorts stats refreshes': 'First Shorts stats refresh counted.', 'desktop backups ok': 'First desktop backup counted.' };
const SAY: Record<string, string> = {};

export function getTelemetry() {
  const src = getTelemetrySources();
  const feed = getFeed();
  const end = feed.manifest.as_of.slice(0, 10);
  const N = DAYS, TODAY = N - 1;
  const T0 = Date.parse(end + 'T00:00:00Z') - TODAY * 864e5;
  const iso = (i: number) => new Date(T0 + i * 864e5).toISOString().slice(0, 10);
  const idx = (d: string) => Math.round((Date.parse(d + 'T00:00:00Z') - T0) / 864e5);
  const start = iso(0);
  const FS = idx(feed.manifest.window.start);
  const byId = Object.fromEntries(src.nodes.map((n) => [n.id, n]));
  const label = (id: string) => esc(byId[id].label.replace(' · planned', ''));
  const ek = (e: { from: string; to: string }) => `${e.from}>${e.to}`;
  const tot = (v: Vals, to = TODAY) => v.reduce<number>((s, x, i) => s + (i <= to && x ? x : 0), 0);
  const first = (v: Vals) => v.findIndex((x) => !!x && x > 0);
  const from = (v: Vals) => Math.max(0, v.findIndex((x) => x != null));
  const upTo = (v: Vals) => { let k = TODAY; while (k > 0 && v[k] == null) k--; return k; };

  // ---- series on the 36-day axis. null = no data for that day.
  const S: Record<string, Vals> = {};
  const WHAT: Record<string, string> = {};
  for (const [k, v] of Object.entries(feed.manifest.feeds.edges.ok ? feed.edges : {})) {
    S[k] = Array.from({ length: N }, (_, i) => (i < FS || i - FS >= v.counts.length ? null : v.counts[i - FS]));
    WHAT[k] = v.what;
  }
  {
    const v: Vals = Array(N).fill(0);
    for (const c of [...src.calls.graded, ...src.calls.open]) { const i = idx(c.made); if (i >= 0 && i < N) v[i] = (v[i] ?? 0) + 1; }
    const all = [...src.calls.graded, ...src.calls.open].map((c) => idx(c.made));
    const f = Math.max(0, Math.min(...all));
    for (let i = 0; i < Math.min(f, N); i++) v[i] = null;
    S['pipeline>receipts'] = v; WHAT['pipeline>receipts'] = 'calls logged';
  }
  const gitTo = Math.min(TODAY, idx(src.git.as_of)), gitFrom = Math.max(0, idx(src.git.from));
  for (const id of GIT_REPOS) {
    const r = src.git.repos[id], f = Math.max(gitFrom, idx(r.first));
    S['git:' + id] = Array.from({ length: N }, (_, i) => (i < f || i > gitTo ? null : r.days[iso(i)] || 0));
  }
  const JOBS = (feed.manifest.feeds.nodes.ok && feed.nodes.clipper?.jobs) || [];
  const jd = (j: (typeof JOBS)[number], i: number) => (i < FS || i - FS >= j.days.length ? 'none' : j.days[i - FS]);
  if (JOBS.length) {
    S['jobs'] = Array.from({ length: N }, (_, i) => (i < FS ? null : JOBS.filter((j) => jd(j, i) === 'ok').length));
    S['jobs:fail'] = Array.from({ length: N }, (_, i) => (i < FS ? null : JOBS.filter((j) => jd(j, i) === 'fail').length));
  }
  const R: Record<string, string[]> = {};
  if (JOBS.length) R['jobs:fail'] = Array.from({ length: N }, (_, i) => (i < FS ? 'no data yet' : `${S.jobs[i]} ok` + (S['jobs:fail'][i] ? ` · ${S['jobs:fail'][i]} failed` : '')));

  // ---- births: only what the data can date. Everything else arrives with the unit it belongs to.
  const BORN: Record<string, number> = { tim: 0, phluu: 0 };
  const WHY: Record<string, [string, string]> = {};
  const born = (i: number) => (i < 0 ? undefined : i);
  for (const id of ['clipper', 'pipeline', 'homelab'] as const) { BORN[id] = Math.max(0, idx(src.git.repos[id].first)); WHY[id] = ['First commit', src.git.repos[id].first]; }
  const firstOf = (...keys: string[]) => { const f = keys.filter((k) => S[k]).map((k) => first(S[k])).filter((i) => i >= 0); return f.length ? Math.min(...f) : undefined; };
  const setBorn = (id: string, i: number | undefined, why: string) => { if (i != null) { BORN[id] = i; if (i > Math.max(0, FS) || why === 'First call logged') WHY[id] = [why, iso(i)]; } };
  setBorn('receipts', born(first(S['pipeline>receipts'])), 'First call logged');
  setBorn('shorts', firstOf('clipper>shorts'), 'First counted');
  setBorn('waiver', firstOf('pipeline>waiver'), 'First counted');
  setBorn('youtube', firstOf('shorts>youtube', 'waiver>youtube'), 'First counted');
  setBorn('dash', firstOf('dash>waiver', 'dash>clipper'), 'First counted');
  setBorn('backups', firstOf('backups>phluu'), 'First counted');
  for (let pass = 0; pass < 4; pass++) for (const n of src.nodes) {
    if (BORN[n.id] != null) continue;
    const b = src.edges.filter((e) => e.from === n.id || e.to === n.id).map((e) => BORN[e.from === n.id ? e.to : e.from]).filter((x) => x != null);
    if (b.length) BORN[n.id] = Math.min(...b);
  }
  for (const n of src.nodes) BORN[n.id] ??= 0;
  const EBORN = (e: { from: string; to: string }) => (S[ek(e)] ? Math.max(0, first(S[ek(e)])) : Math.max(BORN[e.from], BORN[e.to]));

  // ---- beats: the days the rail stops on, all derived from the data above.
  const beatMap = new Map<number, string[]>();
  const beat = (i: number | undefined, text: string) => { if (i == null || i < 0 || i > TODAY) return; beatMap.set(i, [...(beatMap.get(i) ?? []), text]); };
  for (const id of ['clipper', 'pipeline', 'homelab'] as const) if (idx(src.git.repos[id].first) >= 0) beat(BORN[id], `${byId[id].label}: first commit.`);
  if (FS > 0) beat(FS, 'The feed window opens. Counts start here.');
  if (first(S['pipeline>receipts']) >= 0 && WHY.receipts) beat(first(S['pipeline>receipts']), 'First calls logged.');
  {
    let best: [number, number, string] = [0, 0, ''];
    for (const j of JOBS) { let run = 0; for (let i = Math.max(0, FS); i < N; i++) { run = jd(j, i) === 'fail' ? run + 1 : 0; if (run > best[1]) best = [i - run + 1, run, j.name]; } }
    if (best[1] >= 2) beat(best[0], `Stream Clipper’s ${best[2]} job fails, ${best[1]} days running.`);
  }
  for (const k of ['dash>waiver', 'dash>clipper', 'backups>phluu']) if (S[k] && first(S[k]) > Math.max(0, FS)) beat(first(S[k]), BEGINS[WHAT[k]] ?? `First ${ONE[WHAT[k]]} counted.`);
  {
    const starts = new Map<number, number>();
    for (const j of JOBS) { const f = Array.from({ length: N }, (_, i) => jd(j, i)).findIndex((d) => d !== 'none'); if (f > Math.max(0, FS)) starts.set(f, (starts.get(f) ?? 0) + 1); }
    for (const [i, n] of starts) if (n > 1) beat(i, `${n} more Stream Clipper jobs start running.`);
  }
  beatMap.set(TODAY, ['The newest day.', ...(beatMap.get(TODAY) ?? [])]);
  const BEATS = [...beatMap.keys()].sort((a, b) => a - b);

  // what happened on day i, in words
  const ROW_KEYS = ['twitch>clipper', 'clipper>shorts', 'shorts>youtube', 'pipeline>receipts', 'pipeline>waiver', 'dash>waiver', 'dash>clipper', 'backups>phluu'];
  const dayHtml = (i: number) => {
    const out: string[] = [];
    for (const id of GIT_REPOS) { const v = S['git:' + id][i]; if (v) out.push(`<b>${v}</b> ${v === 1 ? 'commit to ' : 'commits to '}${id === 'site' ? 'this site' : label(id)}`); }
    for (const k of ROW_KEYS) { const v = S[k]?.[i]; if (v) out.push(`<b>${v}</b> ${v === 1 ? ONE[WHAT[k]] : WHAT[k]}`); }
    const f = JOBS.filter((j) => jd(j, i) === 'fail');
    if (f.length) out.push(`<b>${f.length}</b> ${f.length === 1 ? 'job' : 'jobs'} FAILED (${f.map((j) => j.name).join(', ')})`);
    const b = beatMap.get(i);
    return (b ? `<i>${esc(b.join(' '))}</i> ` : '') + (out.join(' · ') || (b ? '' : 'Nothing counted.'));
  };
  const SAYS = Array.from({ length: N }, (_, i) => dayHtml(i));

  // ---- status, in the site's own words and rings
  const WORD = { live: 'Live', build: 'Building', off: 'Off season' } as const;
  function statusOf(id: string): { ring: string; word: string; live: boolean } | null {
    const l = liveStatus(id);
    if (l) return { ring: l.ring, word: l.word, live: true };
    const g = src.status[id];
    if (!g) return null;
    return { ring: g.status, word: g.seasonal && g.status === 'live' ? 'In season' : WORD[g.status], live: false };
  }

  // ---- small multiples. Every chart shares the same x axis: 36 days, 8 units a day.
  const CW = 288, BW = CW / N;
  const wrap = (h: number, inner: string) => `<svg viewBox="0 0 ${CW} ${h}" aria-hidden="true">${inner}<line class="ph off" y1="0" y2="${h}"/><line class="hl" y1="0" y2="${h}"/></svg>`;
  function bars(vals: Vals, h = 28) {
    const m = Math.max(1, ...vals.map((v) => v || 0)), a = from(vals), z = upTo(vals);
    let s = `<line class="base" x1="${f1(a * BW)}" x2="${f1((z + 1) * BW)}" y1="${h + 0.5}" y2="${h + 0.5}"/>`;
    vals.forEach((v, i) => { if (!v) return; const bh = Math.max(2, Math.round((v / m) * h)); s += `<rect class="b" data-i="${i}" x="${f1(i * BW + BW / 2 - 1)}" y="${h - bh}" width="2" height="${bh}"/>`; });
    return wrap(h + 2, s);
  }
  const fig = (lab: string, key: string, val: string, small: string, svg: string, cls = '') =>
    `<figure class="sp${cls}" data-k="${key}"><figcaption><span class="l">${lab}</span><span class="v">${val}<small${small === 'to date' ? ' data-span' : ''}>${small}</small></span></figcaption>${svg}</figure>`;
  const barFig = (lab: string, key: string, h?: number) => fig(lab, key, `<span data-tot="${key}">${tot(S[key])}</span>`, 'to date', bars(S[key], h));
  function jobsFig() {
    let s = '';
    JOBS.forEach((j, r) => {
      const y = r * 13;
      s += `<text class="rl" x="0" y="${y + 8}">${esc(j.name)}</text>`;
      for (let i = Math.max(0, FS); i < N; i++) {
        const d = jd(j, i), x = i * BW + BW / 2 - 2;
        if (d === 'none') continue;
        s += d === 'ok' ? `<rect class="b" data-i="${i}" x="${f1(x)}" y="${y + 1}" width="4" height="8"/>` : `<rect class="hol" data-i="${i}" x="${f1(x + 0.5)}" y="${y + 1.5}" width="3" height="7"/>`;
      }
    });
    return fig('Jobs · hollow = failed', 'jobs:fail', `<span data-tot="jobs:fail">${tot(S['jobs:fail'])}</span>`, 'failed runs', wrap(JOBS.length * 13, s));
  }
  function tapeFig() {
    const g = src.calls.graded, o = src.calls.open, step = Math.min(13, (CW - 60) / Math.max(1, g.length - 1, o.length - 1));
    const at = (d: string) => Math.max(0, idx(d));
    let s = '';
    g.forEach((c, k) => { s += `<circle class="${c.hit ? 'b' : 'hol'}" data-i="${at(c.made)}" cx="${f1(4 + k * step)}" cy="5" r="3.5"/>`; });
    o.forEach((c, k) => { s += `<circle class="dot" data-i="${at(c.made)}" cx="${f1(4 + k * step)}" cy="20" r="3.5"/>`; });
    s += `<text class="rl" x="${CW}" y="8" text-anchor="end">graded</text><text class="rl" x="${CW}" y="23" text-anchor="end">open</text>`;
    const hits = g.filter((c) => c.hit).length;
    return `<figure class="sp tape"><figcaption><span class="l">Calls · hollow = miss</span><span class="v">${hits} / ${g.length}<small>right</small></span></figcaption><svg viewBox="0 0 ${CW} 26" aria-hidden="true">${s}</svg></figure>`;
  }
  const axis = `<div class="axis"><span>${start}</span><span>${end}</span></div>`;

  // ---- the inspector: one node as words + small multiples
  const inRack = new Set(RACK.flatMap((g) => g[1]));
  const hop = (id: string, extra?: string) =>
    `<a class="hop" href="${inRack.has(id) ? '#u-' + id : '#parts'}" data-hop="${id}">${label(id)}</a>${extra ? `<span class="hop plain">${esc(extra)}</span>` : ''}`;
  const lastFail = JOBS.map((j) => j.last_fail).filter((d): d is string => !!d).sort().pop();
  function panel(id: string) {
    const n = byId[id], st = statusOf(id), say = src.says[id] ?? SAY[id];
    const kind = n.kind || (n.type === 'plan' ? 'part · planned' : 'part');
    let h = `<p class="handle kind">${st ? `<span class="state first ${st.ring}"${st.live ? ' data-feed-word' : ''}>${esc(st.word)}</span> · ` : ''}${esc(kind)}</p><h3>${label(id)}</h3>`;
    if (say) h += `<p class="say">${esc(say)}</p>`;
    let figs = '';
    if (S['git:' + id]) figs += barFig('Commits a day', 'git:' + id);
    if (id === 'clipper' && JOBS.length) figs += jobsFig();
    if (id === 'receipts') figs += tapeFig();
    const seen = new Set<string>();
    const mine = (e: { from: string; to: string }) => e.from === id || e.to === id || INLINE[id] === ek(e);
    for (const e of src.edges) {
      const k = ek(e);
      if (!mine(e) || !S[k] || seen.has(WHAT[k])) continue;
      seen.add(WHAT[k]); figs += barFig(esc(WHAT[k]), k);
    }
    if (figs) h += `<div class="grp">${figs}${axis}</div>`;
    const rows: string[] = [];
    const pick = (f: (e: (typeof src.edges)[number]) => boolean) => src.edges.filter(f);
    const add = (dt: string, es: typeof src.edges, side: 'from' | 'to') => { if (es.length) rows.push(`<dt>${dt}</dt><dd>${es.map((e) => hop(e[side], e.label && !/runs on/.test(e.label) ? e.label : '')).join('')}</dd>`); };
    const flow = (e: { style: string }) => ['auto', 'hand', 'plan'].includes(e.style);
    add('Fed by', pick((e) => e.to === id && flow(e)), 'from'); add('Feeds', pick((e) => e.from === id && flow(e)), 'to');
    add('Runs on', pick((e) => e.from === id && e.style === 'host'), 'to'); add('Runs here', pick((e) => e.to === id && e.style === 'host'), 'from');
    add('Checks on', pick((e) => e.from === id && e.style === 'watch'), 'to'); add('Checked by', pick((e) => e.to === id && e.style === 'watch'), 'from');
    add('Built with', pick((e) => e.from === id && e.style === 'uses'), 'to'); add('Used by', pick((e) => e.to === id && e.style === 'uses'), 'from');
    const out = Object.entries(OUTPUTS).find(([, o]) => o.node === id);
    if (out && S[out[1].key]) rows.push(`<dt class="trc">Trace</dt><dd class="trc"><button type="button" class="hop" data-trace="${out[0]}">Trace it back</button></dd>`);
    if (id === 'clipper') {
      rows.push(`<dt>Tests</dt><dd>${src.clipperTests} <span class="hop plain">snapshot ${src.clipperTestsDate}</span></dd>`);
      if (JOBS.length) rows.push(`<dt>Failed</dt><dd><span data-tot="jobs:fail">${tot(S['jobs:fail'])}</span> job runs${lastFail ? ` <span class="hop plain">last FAILED ${lastFail}</span>` : ''}</dd>`);
    }
    if (WHY[id]) rows.push(`<dt>${WHY[id][0]}</dt><dd>${WHY[id][1]}</dd>`);
    if (rows.length) h += `<dl class="sents">${rows.join('')}</dl>`;
    if (S['git:' + id] && gitTo < TODAY) h += `<p class="note">Commits counted through ${src.git.as_of}.</p>`;
    if (id === 'pipeline' || id === 'desk') h += `<p class="note">No pulses on the workstation’s wires: the server can’t see them.</p>`;
    if (INLINE[id]) h += `<p class="note">Drawn on the wire it works on. Date not logged: it arrives with the pipeline.</p>`;
    else if (n.type === 'part' || n.type === 'src' || n.type === 'plan') h += `<p class="note">${n.type === 'plan' ? 'Planned, not running yet.' : 'Date not logged. It arrives with its unit.'}</p>`;
    return h;
  }
  const counted = ROW_KEYS.filter((k) => S[k]);
  const wires = src.edges.filter((e) => e.style !== 'uses');
  const allPanel = `<p class="handle kind">${src.nodes.length} parts · ${src.edges.length} wires</p><h3>The whole system</h3>` +
    `<p class="say">${counted.length + (S['waiver>youtube'] ? 1 : 0)} of the wires are counted, day by day. Pick anything to see what went down it.</p>` +
    `<div class="grp">${counted.map((k) => barFig(esc(WHAT[k]), k, 15)).join('')}${axis}</div>` +
    // TRACE: the outputs that can be followed back (needs the script, so it only shows with it)
    `<dl class="sents trc"><dt>Trace back</dt><dd>${Object.entries(OUTPUTS).filter(([, o]) => S[o.key]).map(([k, o]) => `<button type="button" class="hop" data-trace="${k}">${esc(o.label)}</button>`).join('')}</dd></dl>`;

  // ---- who lights up with whom (one selection across both views): data-n = every id that lights this element
  const touches = (e: { from: string; to: string }, id: string) => e.from === id || e.to === id;
  const usesOf = (p: string) => src.edges.filter((e) => e.style === 'uses' && e.to === p).map((e) => e.from);
  const partsOf = (u: string) => src.edges.filter((e) => e.style === 'uses' && e.from === u).map((e) => e.to);
  const wireIds = (e: { from: string; to: string }) => [e.from, e.to, ...Object.keys(INLINE).filter((t) => INLINE[t] === ek(e))];
  const nodeLit = (id: string) => {
    const s = new Set<string>([id, ...partsOf(id)]);
    for (const e of wires) if (wireIds(e).includes(id)) wireIds(e).forEach((x) => s.add(x));
    return [...s].join(' ');
  };

  // ---- Wiring, desktop: the harness
  function ring(id: string, r: number) {
    const st = statusOf(id);
    if (!st) return '';
    const live = st.live ? ' data-live' : '';
    if (st.ring === 'build') return `<path class="rg spin" d="M${r},0A${r},${r} 0 1 1 0,${-r}"/>`;
    if (st.ring === 'off') return `<circle class="rg" r="${r}" stroke-dasharray="2 4"/>`;
    if (st.ring === 'fail') { const x = f1(r * Math.sin(0.4)), y = f1(-r * Math.cos(0.4)); return `<path class="rg"${live} d="M${x},${y}A${r},${r} 0 1 1 -${x},${y}"/>`; }
    if (st.ring === 'idle') return `<circle class="rg"${live} r="${r}"/>`;
    return `<circle class="rg"${live} r="${r}"/><circle class="pg"${live} r="${r}"/>`;
  }
  let hs = `<text class="lane" x="66" y="12">Input</text><text class="lane" x="326" y="12">Machine</text><text class="lane" x="586" y="12">Output</text><text class="lane" x="804" y="12" text-anchor="end">Platform</text>`;
  const hosted = (h: string) => [h, ...src.edges.filter((e) => e.style === 'host' && e.to === h).map((e) => e.from)].join(' ');
  hs += `<path class="w bar" data-n="${hosted('desk')}" data-b="${BORN.desk}" d="M250,44H410"/><path class="w bar" data-n="${hosted('homelab')}" data-b="${BORN.homelab}" d="M250,446H660"/>`;
  for (const e of wires) { const d = WP[ek(e)]; if (d) hs += `<path class="w ${e.style}" data-k="${ek(e)}" data-n="${wireIds(e).join(' ')}" data-b="${EBORN(e)}" d="${d}"/>`; }
  for (const [k, [x, y, a]] of Object.entries(WL)) {
    const [f, t] = k.split('>'), e = { from: f, to: t };
    if (!S[k] && !HANDL[k]) continue;
    hs += `<text class="wl" data-n="${wireIds(e).join(' ')}" data-b="${EBORN(e)}" x="${x}" y="${y}" text-anchor="${a}">${S[k] ? `<tspan class="n" data-tot="${k}">${tot(S[k])}</tspan> ${SHORT[k]}` : HANDL[k]}</text>`;
  }
  hs += '<g id="tl-lit"></g><g id="tl-pulses"></g>';
  for (const [id, [x, y]] of Object.entries(P)) {
    const n = byId[id], st = statusOf(id), Rr = n.type === 'op' ? 10 : 8;
    let lx = -4, ly = -13, an = 'start';
    if (id === 'youtube') { lx = 4; ly = 24; an = 'end'; } else if (id === 'desk' || id === 'homelab') { lx = -16; ly = 4; an = 'end'; } else if (id === 'dash' || id === 'backups') { ly = 22; }
    else if (id === 'takes') { lx = 12; ly = 4; } else if (id === 'uploader') { lx = 4; an = 'end'; }
    hs += `<g class="nd" data-id="${id}" data-n="${nodeLit(id)}" data-b="${BORN[id]}" transform="translate(${x},${y})" tabindex="0" role="button" aria-label="${label(id)}, ${esc(n.kind)}${st ? ', ' + esc(st.word) : ''}"><circle class="hit" r="22"/>${ring(id, Rr)}${n.type === 'op' ? `<circle class="rg" r="${Rr}"/>` : ''}<circle class="core" r="3"/>` +
      `<text x="${lx}" y="${ly}" text-anchor="${an}"><tspan class="nm">${label(id)}</tspan><tspan class="kd" dx="9">${esc(n.kind)}</tspan></text></g>`;
  }
  const harness = `<svg viewBox="0 0 830 474" role="group" aria-label="Wiring diagram: input, machine, output, platform. The same units are listed below.">${hs}</svg>`;

  // ---- Wiring, phone (and the text version everywhere): the rack
  const rack = RACK.map(([g, ids]) => ({
    name: g,
    items: ids.map((id) => {
      const st = statusOf(id), k = RV[id];
      return {
        id, label: label(id), born: BORN[id], lit: nodeLit(id),
        ring: st ? `<i class="state ${st.ring}"${st.live ? ' data-live' : ''}></i>` : '<i class="plain"></i>',
        key: S[k] ? `<span class="n" data-tot="${k}">${tot(S[k])}</span> ${SHORT[k]}` : esc(byId[id].kind),
        panel: panel(id),
      };
    }),
  }));
  const arcs = [...wires, ...src.edges.filter((e) => e.style === 'uses' && inRack.has(e.from) && inRack.has(e.to))].map((e) => [e.from, e.to, e.style, EBORN(e)]);

  // ---- Parts: which unit is built with which part
  const PARTS = src.nodes.filter((n) => n.type === 'part' || n.type === 'plan').map((n) => n.id)
    .sort((a, b) => usesOf(b).length - usesOf(a).length || UNITS.indexOf(usesOf(a)[0]) - UNITS.indexOf(usesOf(b)[0]));
  const pin = (u: string, p: string) => (src.edges.some((e) => e.style === 'uses' && e.from === u && e.to === p)
    ? (byId[p].type === 'plan' ? `<i class="pl" data-b="${BORN[u]}"></i><span class="vh">planned</span>` : `<i class="pin" data-b="${BORN[u]}"></i><span class="vh">in use</span>`) : '<i></i>');
  const pbtn = (id: string) => `<a href="${inRack.has(id) ? '#u-' + id : '#parts'}" data-hop="${id}">${label(id)}</a>`;
  const matrixD = `<caption class="vh">Which unit is built with which part</caption><thead><tr><td></td>${PARTS.map((p) => `<th scope="col" data-p="${p}">${pbtn(p)}</th>`).join('')}</tr></thead><tbody>` +
    UNITS.map((u) => `<tr data-n="${[u, ...partsOf(u)].join(' ')}"><th scope="row">${pbtn(u)}</th>${PARTS.map((p) => `<td data-p="${p}">${pin(u, p)}</td>`).join('')}</tr>`).join('') + '</tbody>';
  const matrixP = `<caption class="vh">Which part is used by which unit</caption><thead><tr class="u2"><td></td>${UNITS.map((u) => `<th scope="col">${pbtn(u)}</th>`).join('')}</tr></thead><tbody>` +
    PARTS.map((p) => `<tr><th scope="row"><span>${label(p)}</span></th>${UNITS.map((u) => `<td>${pin(u, p)}</td>`).join('')}</tr>`).join('') + '</tbody>';
  const partPanels = PARTS.map((p) => `<div data-panel="${p}">${panel(p)}</div>`).join('');

  // ---- the rail: commits a day across the three machine repos, the steps, the playhead
  const X = (i: number) => ((i + 0.5) / N) * 100;
  const rc = Array.from({ length: N }, (_, i) => (S['git:clipper'][i] || 0) + (S['git:pipeline'][i] || 0) + (S['git:homelab'][i] || 0)), rm = Math.max(1, ...rc);
  let strip = `<line class="base" x1="0" x2="100%" y1="30.5" y2="30.5"/>`;
  rc.forEach((v, i) => { if (v) { const bh = Math.max(2, (v / rm) * 28); strip += `<rect class="b" data-i="${i}" x="${pct(X(i))}" y="${f1(30 - bh)}" width="2" height="${f1(bh)}" transform="translate(-1 0)"/>`; } });
  BEATS.forEach((b) => { strip += `<circle class="bt" cx="${pct(X(b))}" cy="36" r="2.5"/>`; });
  strip += `<line class="ph" x1="${pct(X(TODAY))}" x2="${pct(X(TODAY))}" y1="0" y2="40"/>`;

  // ---- Timeline: every counted series as a row (desktop) or a column (phone), 36 days
  type Row = { key: string; name: string; sh: string; line: string; ids: string[]; fail?: string };
  const row = (key: string, name: string, sh: string, line: string, ids: string[], fail?: string): Row | null => (S[key] ? { key, name, sh, line, ids, fail } : null);
  const groups = [
    { name: 'Stream Clipper', id: 'clipper', st: 'clipper', rows: [
      row('twitch>clipper', 'VODs mined', 'VODs mined', 'auto', ['clipper', 'twitch']),
      row('git:clipper', 'Commits', 'Clipper commits', 'hand', ['clipper']),
      row('jobs', 'Jobs run', 'Clipper jobs', 'watch', ['clipper'], 'jobs:fail'),
      row('clipper>shorts', 'Clips made Gold', 'Clips made Gold', 'auto', ['clipper', 'shorts']),
      row('shorts>youtube', 'Shorts went public', 'Shorts went public', 'auto', ['clipper', 'shorts', 'youtube'])] },
    { name: 'The Waiver Lab', id: 'pipeline', st: 'waiver', rows: [
      row('git:pipeline', 'Commits', 'Pipeline commits', 'hand', ['pipeline']),
      row('pipeline>receipts', 'Calls logged', 'Calls logged', 'auto', ['pipeline', 'receipts']),
      row('pipeline>waiver', 'Videos published', 'Videos published', 'auto', ['pipeline', 'waiver', 'uploader', 'youtube'])] },
    { name: 'Homelab', id: 'homelab', st: 'homelab', rows: [
      row('git:homelab', 'Commits', 'Homelab commits', 'hand', ['homelab']),
      row('dash>waiver', 'Stats pulls', 'Stats pulls', 'watch', ['homelab', 'dash', 'waiver']),
      row('dash>clipper', 'Shorts stats refreshes', 'Stats refreshes', 'watch', ['homelab', 'dash', 'clipper']),
      row('backups>phluu', 'Desktop backups ok', 'Backups ok', 'watch', ['homelab', 'backups', 'phluu'])] },
    { name: 'This site', id: '', st: '', note: `Since ${src.git.repos.site.first}`, rows: [row('git:site', 'Commits', 'Site commits', 'hand', [])] },
    { name: 'phluu.', id: 'phluu', st: 'phluu', rows: [{ key: 'phluu', name: 'Episodes', sh: 'phluu. episodes', line: 'hand', ids: ['phluu'] } as Row] },
  ].map((g) => ({ ...g, rows: g.rows.filter((r): r is Row => !!r) })).filter((g) => g.rows.length);
  S['phluu'] = Array(N).fill(0);
  const ROWS = groups.flatMap((g, gi) => g.rows.map((r, k) => ({ ...r, g: gi, firstOfG: k === 0, gname: g.name })));
  const vmax = Math.max(1, ...ROWS.flatMap((r) => S[r.key].map((v) => v || 0)));
  const rad = (v: number, ph: boolean) => (ph ? 1 + 1.32 * Math.sqrt(v) : 1.2 + 1.55 * Math.sqrt(v));
  const isWeek = (i: number) => new Date(T0 + i * 864e5).getUTCDay() === 1;
  function mark(x: string, y: number, r: Row, i: number, ph: boolean) {
    const v = S[r.key][i] || 0, f = r.fail ? S[r.fail][i] || 0 : 0;
    if (!v && !f) return '';
    const rr = v ? rad(v, ph) : 0, fr = f ? rad(v + f, ph) + (v ? 1.5 : 0) : 0, big = Math.max(rr, fr);
    return `<svg class="ev" data-i="${i}" x="${x}" y="${f1(y)}" width="1" height="1">${f ? `<circle class="hol" r="${f1(fr)}"/>` : ''}${v ? `<circle class="d" r="${f1(rr)}"/>` : ''}<circle class="sr" r="${f1(big + 3)}"/><circle class="pg" r="${f1(big + 3)}"/></svg>`;
  }
  // desktop: rows
  const RH = 30, GAP = 14, TOP = 40;
  const ys: number[] = [];
  { let y = TOP + RH / 2; ROWS.forEach((r, j) => { if (r.firstOfG && j) y += GAP; ys.push(y); y += RH; }); }
  const deskH = ys[ys.length - 1] + RH / 2 + 8;
  let dp = '', dl = '';
  for (let i = 0; i < N; i++) if (isWeek(i) || i === 0 || i === TODAY) {
    const edge = i === 0 || i === TODAY;
    dp += `<line class="grid${edge ? '' : ' soft'}" x1="${pct(X(i))}" x2="${pct(X(i))}" y1="${TOP - 6}" y2="${deskH}"/>`;
    if (edge || (i > 3 && i < TODAY - 3)) dp += `<text class="ax" x="${pct(X(i))}" y="12" text-anchor="${i === TODAY ? 'end' : i === 0 ? 'start' : 'middle'}" dx="${i === TODAY ? 6 : i === 0 ? -6 : 0}">${iso(i).slice(edge ? 0 : 5)}</text>`;
  }
  BEATS.forEach((b) => { dp += `<circle class="bt" cx="${pct(X(b))}" cy="26" r="2.5"/>`; });
  dp += `<g id="tl-trace"></g><line class="ph" id="tl-ph" x1="${pct(X(TODAY))}" x2="${pct(X(TODAY))}" y1="20" y2="${deskH}"/>`;
  groups.forEach((g, gi) => {
    const j = ROWS.findIndex((r) => r.g === gi), st = g.st ? statusOf(g.st) : null;
    const name = g.id ? `<button type="button" class="gn" data-hop="${g.id}" data-n="${g.id}" aria-pressed="false">${esc(g.name)}</button>` : `<span class="gn">${esc(g.name)}</span>`;
    dl += `<div class="g" style="top:${ys[j] - 11}px">${name}<span class="gs"${st?.live ? ' data-feed-word' : ''}>${esc(st ? st.word : g.note ?? '')}</span></div>`;
  });
  ROWS.forEach((r, j) => {
    const y = ys[j], a = from(S[r.key]), z = upTo(S[r.key]), n = r.ids.join(' ');
    dl += `<span class="rn" data-n="${n}" style="top:${y - 10}px">${esc(r.name)}</span><span class="rt" data-n="${n}" data-tot="${r.key}" style="top:${y - 11}px">${tot(S[r.key])}</span>`;
    dp += `<g data-n="${n}"><line class="ln ${r.line}" x1="${pct(a ? X(a) : 0)}" x2="${pct(z < TODAY ? X(z) : 100)}" y1="${y}" y2="${y}"/>${z < TODAY ? '' : `<circle class="end" cx="100%" cy="${y}" r="3.5" transform="translate(18 0)"/>`}`;
    for (let i = 0; i < N; i++) dp += mark(pct(X(i)), y, r, i, false);
    dp += '</g>';
  });
  // phone: the page turned sideways. Days run down, newest first; series are columns.
  const DH = 30, PT = 8, C = ROWS.length;
  const cx = (j: number) => ((j + 0.5) / C) * 100, Y = (i: number) => PT + (TODAY - i + 0.5) * DH, phoneH = PT + N * DH + 6;
  let pp = '', pd = '';
  for (let i = 0; i < N; i++) {
    pd += `<span class="dl${isWeek(i) || i === TODAY ? ' wk' : ''}" style="top:${Y(i) - 9}px">${iso(i).slice(5)}</span>`;
    if (isWeek(i)) pp += `<line class="grid soft" x1="0" x2="100%" y1="${Y(i) + DH / 2}" y2="${Y(i) + DH / 2}"/>`;
  }
  pp += `<g id="tl-trace-p"></g><line class="ph" id="tl-ph-p" x1="0" x2="100%" y1="${Y(TODAY)}" y2="${Y(TODAY)}"/>`;
  ROWS.forEach((r, j) => {
    const a = from(S[r.key]), z = upTo(S[r.key]);
    pp += `<g data-n="${r.ids.join(' ')}"><line class="ln ${r.line}" x1="${pct(cx(j))}" x2="${pct(cx(j))}" y1="${z < TODAY ? Y(z) : PT - 6}" y2="${a ? Y(a) : Y(0) + DH / 2}"/>`;
    for (let i = 0; i < N; i++) pp += mark(pct(cx(j)), Y(i), r, i, true);
    pp += '</g>';
  });
  const table = ROWS.flatMap((r) => {
    const v = S[r.key], m = Math.max(...v.map((x) => x || 0));
    const out = [`<tr><td>${esc(r.gname)} · ${esc(r.name)}</td><td>${tot(v)}</td><td>${m ? `${iso(v.indexOf(m))} · ${m}` : ''}</td></tr>`];
    if (r.fail) { const fv = S[r.fail], fm = Math.max(...fv.map((x) => x || 0)); out.push(`<tr><td>${esc(r.gname)} · Job runs FAILED</td><td>${tot(fv)}</td><td>${fm ? `${iso(fv.indexOf(fm))} · ${fm}` : ''}</td></tr>`); }
    return out;
  }).join('');
  const sizes = [...new Set([1, Math.min(10, vmax), vmax])];
  let kx = 6;
  const sizeKey = `<svg width="${sizes.length * 34}" height="24" aria-hidden="true">${sizes.map((v) => { const r0 = rad(v, false), x = kx + r0 - 3; kx = x + r0 + 26; return `<circle cx="${f1(x)}" cy="12" r="${f1(r0)}"/><text x="${f1(x + r0 + 4)}" y="15">${v}</text>`; }).join('')}</svg>`;

  // ---- what the script needs: numbers only
  // TRACE (src/lib/trace.ts runs in the page over these): names and kinds of the units on a wire, the wires'
  // styles and labels, each job's days on the 36-day axis (o = ok, f = failed, n = didn't run or not counted),
  // and the tools drawn on a wire.
  const tg = traceGraph();
  const onWire = new Set(Object.keys(tg.wire).flatMap((k) => k.split('>')));
  const data = {
    n: N, t0: start, live: feed.source === 'live',
    G: { node: Object.fromEntries(Object.entries(tg.node).filter(([id]) => onWire.has(id))), wire: tg.wire },
    J: JOBS.map((j) => [j.name, Array.from({ length: N }, (_, i) => jd(j, i)[0]).join('')]),
    inl: Object.fromEntries(Object.entries(INLINE).map(([t, k]) => [k, t])),
    S,
    R, says: SAYS, beats: BEATS,
    arcs,
    rows: ROWS.map((r, j) => ({ g: r.g, k: r.key, f: r.fail ?? null, y: ys[j], x: Math.round(cx(j) * 1000) / 1000 })),
    ph: { top: PT, dh: DH },
  };

  return {
    start, end, days: N, source: feed.source, gitAsOf: src.git.as_of, gitStale: gitTo < TODAY,
    counts: { nodes: src.nodes.length, wires: src.edges.length, rows: ROWS.length },
    harness, rack, allPanel, partPanels, matrixD, matrixP,
    rail: { strip, say: SAYS[TODAY] },
    timeline: { deskPlot: dp, deskLabels: dl, deskH, phonePlot: pp, phoneDays: pd, phoneH, cols: ROWS.map((r) => ({ sh: r.sh, n: r.ids.join(' '), on: !!(S[r.key][TODAY] || (r.fail && S[r.fail][TODAY])) })), table, sizeKey },
    data,
  };
}
