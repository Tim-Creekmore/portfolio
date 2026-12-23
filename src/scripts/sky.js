// The living system graph (DESIGN.md "Signature element"). Draws src/data/graph.json, handed over by
// SkyCanvas.astro as JSON in #sky-data. Decoration only: the canvas is aria-hidden and every word and number
// on the page is in the HTML. Ported from the approved reference build (branch design/r4-mix, champagne).
(() => {
'use strict';
const cv = document.getElementById('sky');
const dataEl = document.getElementById('sky-data');
if (!cv || !dataEl || !cv.getContext) return;
const DATA = JSON.parse(dataEl.textContent);
const ctx = cv.getContext('2d');
if (!ctx) return;
const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
const phoneMQ = matchMedia('(max-width: 860px)');
const FONT = '"Saira Numerals", Jura, sans-serif';

/* ---------- the graph: src/data/graph.json, statuses resolved for the season at build time ---------- */
// Same tuple shapes the drawing code was written against: id, label, kind line, type, x, y, z, phone?
const NODES = DATA.nodes.map(n => [n.id, n.label, n.kind, n.type, n.pos[0], n.pos[1], n.pos[2], n.phone ? 1 : 0]);
// from, to, style: auto (solid, carries pulses) | hand (dashed) | plan (short dash) | watch (dotted, slow pulse) | host | uses
const EDGES = DATA.edges.map(e => [e.from, e.to, e.style, e.label]);
const HUBS = DATA.hubs;
const FOCUS = DATA.focus;
const BASE_R = { ch: 5.2, sys: 4.6, host: 4.6, op: 4.2, rec: 3.6, out: 3.2, ext: 3.6, tool: 3, src: 2.8, part: 2, plan: 2.4 };
const FLAT_R = { ch: 6, sys: 6, host: 6, op: 5, out: 4.5, tool: 2.6 };
// status rings: closed = live, open = building, dashed = off season; from the live feed (DESIGN.md "Live
// feed"): broken (one small gap, still, no ping) = failed, closed without a ping = idle
const STATUS = DATA.status;
const STATUS_WORD = { live: 'live', build: 'building', off: 'off season', fail: 'failed', idle: 'idle' };
const LIVE = DATA.live || { note: {}, pulses: {} };
// The stale check (FeedLine.astro) marks <html> when the feed is older than stale_after_h: no pulses, and
// every ring dims to hollow until the next feed arrives.
const feedStale = () => document.documentElement.classList.contains('feed-stale');

/* ---------- pulses: the last 7 days of real events, replayed (DESIGN.md "Live feed") ----------
   One loop = the drift cycle, 70 s; each day gets 10 s, oldest first, so the newest day (the last 24 h,
   brighter) plays in the loop's last 10 s. A visitor starts 4 days in, so the newest day arrives within
   ~30 s. One pulse per event, at most 6 a day per wire (a day with more draws 6). Wires the feed has no
   counts for, or only zeros, get none. */
const LOOP = 70, DAY = LOOP / 7, PER_DAY = 6, START = 4 * DAY;
const SCHED = {};
for (const k in LIVE.pulses) {
  const c = LIVE.pulses[k], list = [];
  const off = ((k.length * 7919) % 97) / 97;   // a fixed nudge per wire, so wires don't fire in step
  c.forEach((n, d) => {
    const m = Math.min(n, PER_DAY);
    for (let i = 0; i < m; i++) list.push({ t: (d + (i + .3 + .4 * off) / m) * DAY, b: d === c.length - 1 ? 1 : .55 });
  });
  if (list.length) SCHED[k] = list;
}
// The Waiver Lab's graded calls in the order they were made. 1 = right, 0 = missed. No names.
const CALLS = DATA.calls;
// labels on the flat wiring diagram; phones get the short form
const dLab = k => { const l = DATA.diagram.labels[k]; return l ? (phone && l.short ? l.short : l.text) : ''; };

let nodes = [], edges = [], byId = {}, focus = {};
function build() {
  const phone = phoneMQ.matches;
  nodes = NODES.filter(n => !phone || n[7]).map((n, i) => ({
    id: n[0], label: n[1], kind: n[2], t: n[3], bx: n[4], by: n[5], bz: n[6],
    x: n[4], y: n[5], z: n[6], ph: i * 2.399, hub: HUBS.includes(n[0]) || ['ch','sys','host','op','rec','out','ext','tool','src'].includes(n[3]),
    st: STATUS[n[0]] || '', hl: 0, la: 0, la2: 0, sx: 0, sy: 0, px: 0, py: 0, cz: 0, r: 3, vis: false, show: false, dg: 0, fade: 1,
  }));
  byId = {}; nodes.forEach(n => byId[n.id] = n);
  edges = EDGES.filter(e => byId[e[0]] && byId[e[1]]).map((e, i) => ({ key: e[0] + '>' + e[1], a: byId[e[0]], b: byId[e[1]], s: e[2], label: e[3] || '', ph: (i * .618) % 1, hl: 0, de: null }));
  focus = {};
  for (const k in FOCUS) {
    const f = FOCUS[k];
    const set = (f.ids || nodes.map(n => n.id)).filter(id => byId[id]);
    let c, R;
    if (f.centre) { const n = byId[f.centre]; c = [n.bx, n.by, n.bz]; R = phone ? f.radius * .74 : f.radius; }
    else {
      c = [0, 0, 0];
      set.forEach(id => { const n = byId[id]; c[0] += n.bx; c[1] += n.by; c[2] += n.bz; });
      c = c.map(v => v / set.length);
      R = 0;
      set.forEach(id => { const n = byId[id]; R = Math.max(R, Math.hypot(n.bx - c[0], n.by - c[1], n.bz - c[2])); });
      R += 18;
    }
    focus[k] = { key: k, set: new Set(set), c, R: R * f.tight, yaw: f.yaw, pitch: f.pitch, whole: !f.ids };
  }
}

/* ---------- camera ---------- */
let W = 0, H = 0, DPR = 1, FL = 800, ox = 0, oy = 0, fitPx = 300, phone = false;
const cam = { c: [0, 0, 0], d: 1400, yaw: .9, pitch: .5 };   // starts far out, glides in
let tgt = { c: [0, 0, 0], d: 900, yaw: 0, pitch: 0 };
let wts = {};          // focus key -> weight 0..1
let sections = [], centres = [], domIdx = -1;
const roN = document.getElementById('ro-n'), roName = document.getElementById('ro-name'), rail = document.getElementById('rail');
let morph = 0;         // 0 = constellation, 1 = wiring diagram
let calm = 0;          // 0 = travelling, 1 = settled: the background recedes so black dominates while reading
let lastMove = performance.now() + 1600;

/* ---------- the wiring diagram: the same nodes, put in order (screen space) ---------- */
let DP = {}, BUS = null, tightDiagram = false, textRight = 0;
function layout() {
  const cols = phone ? [.10, .42, .78] : [.47, .635, .80];
  const rows = phone ? [.40, .63, .86] : [.34, .52, .70];
  const X = cols.map(v => v * W), Y = rows.map(v => v * H);
  const bus = (phone ? .955 : .93) * W, top = (phone ? .215 : .215) * H, stub = X[0] - (phone ? 20 : 30);
  const mid = (a, b) => (a + b) / 2, lo = phone ? 13 : 18, hi = phone ? -7 : -10;
  tightDiagram = W < 1100;
  BUS = [mid(stub, bus), top - (phone ? 7 : 10)];
  DP = {
    homelab: [X[0], Y[0], 0], clipper: [X[1], Y[0], 1], shorts: [X[2], Y[0], 2],
    desk: [X[0], Y[1], 0], pipeline: [X[1], Y[1], 1], waiver: [X[2], Y[1], 2],
    tim: [X[0], Y[2], 0], phluu: [X[2], Y[2], 2],
    dash: [bus, Y[1], 3], backups: [bus, Y[2], 3],
  };
  const DE = {
    'clipper>homelab':  { lab: dLab('clipper>homelab'), lx: mid(X[0], X[1]), ly: Y[0] + lo },
    'clipper>shorts':   { lab: dLab('clipper>shorts'), lx: mid(X[1], X[2]), ly: Y[0] + lo },
    'pipeline>desk':    { lab: dLab('pipeline>desk'), lx: mid(X[0], X[1]), ly: Y[1] + lo },
    'pipeline>waiver':  { lab: dLab('pipeline>waiver'), lx: mid(X[1], X[2]), ly: Y[1] + lo },
    'tim>phluu':        { lab: dLab('tim>phluu'), lx: mid(X[0], X[1]), ly: Y[2] + lo },
    'tim>pipeline':     { from: [X[1], Y[2]], lab: dLab('tim>pipeline'), lx: X[1] + 12, ly: mid(Y[1], Y[2]) + 3, left: true, dot: true },
    // the homelab's timer bus: up from the homelab, across the top, down the right side
    'dash>homelab':     { s: 'watch', via: [[bus, top], [stub, top], [stub, Y[0]]], f: [.25, .7, .9] },
    'backups>homelab':  { s: 'watch', to: [bus, Y[1]] },
    'dash>waiver':      { lab: dLab('dash>waiver'), lx: mid(X[2], bus) + (phone ? 5 : 0), ly: Y[1] + hi },
    'backups>phluu':    { lab: dLab('backups>phluu'), lx: mid(X[2], bus) + (phone ? 5 : 0), ly: Y[2] + hi },
  };
  for (const e of edges) e.de = DE[e.key] || null;
}

function resize() {
  phone = phoneMQ.matches;
  const r = cv.getBoundingClientRect();
  W = Math.max(1, r.width); H = Math.max(1, r.height);
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  if (phone) { FL = W * 1.05; ox = W * .5; oy = H * .55; fitPx = Math.min(W * .40, H * .36); }
  else { FL = H * 1.05; ox = W * .685; oy = H * .5; fitPx = Math.min(W * .26, H * .37); }
  sections = [...document.querySelectorAll('section[data-focus]')];
  const sy = window.scrollY;
  textRight = sections.length ? sections[0].getBoundingClientRect().right : 0;
  centres = sections.map(s => { const b = s.getBoundingClientRect(); return b.top + sy + b.height / 2; });
  layout();
}

const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = v => Math.min(1, Math.max(0, v));

function readScroll() {
  const vh = window.innerHeight;
  const probe = window.scrollY + (phone ? H + (vh - H) * .42 : vh * .5);
  let i = 0;
  while (i < centres.length - 2 && probe > centres[i + 1]) i++;
  let t = (probe - centres[i]) / Math.max(1, centres[i + 1] - centres[i]);
  t = smooth(.24, .76, t);
  if (phone && i === 0) t = 1;
  const A = focus[sections[i].dataset.focus], B = focus[sections[i + 1].dataset.focus];
  wts = {}; wts[A.key] = (wts[A.key] || 0) + (1 - t); wts[B.key] = (wts[B.key] || 0) + t;
  const dOf = f => f.R * FL / fitPx;
  tgt = {
    c: [lerp(A.c[0], B.c[0], t), lerp(A.c[1], B.c[1], t), lerp(A.c[2], B.c[2], t)],
    d: lerp(dOf(A), dOf(B), t), yaw: lerp(A.yaw, B.yaw, t), pitch: lerp(A.pitch, B.pitch, t),
  };
  const di = t > .5 ? i + 1 : i;
  if (di !== domIdx) {
    domIdx = di;
    roN.textContent = String(di).padStart(2, '0');
    roName.textContent = sections[di].dataset.name;
  }
  const max = document.documentElement.scrollHeight - vh;
  rail.style.setProperty('--p', max > 0 ? Math.min(1, window.scrollY / max).toFixed(4) : 0);
}

/* ---------- drawing ---------- */
// champagne, the only accent (DESIGN.md): #A8865C -> #C9A77C -> #F1DDB9
const ACCENT = [[168,134,92],[201,167,124],[241,221,185],[226,201,164],[201,167,124]];
function accent(p, a) {
  p = ((p % 1) + 1) % 1 * ACCENT.length;
  const i = Math.floor(p), f = p - i, c0 = ACCENT[i % ACCENT.length], c1 = ACCENT[(i + 1) % ACCENT.length];
  return `rgba(${Math.round(lerp(c0[0], c1[0], f))},${Math.round(lerp(c0[1], c1[1], f))},${Math.round(lerp(c0[2], c1[2], f))},${a})`;
}
const pearl = a => `rgba(236,233,226,${a})`;
const hasConic = typeof ctx.createConicGradient === 'function';
// an accent ring; a0..a1 lets it be left open (building)
function ring(x, y, r, rot, a, lw, a0, a1) {
  if (hasConic) {
    const g = ctx.createConicGradient(rot, x, y);
    for (let i = 0; i <= 5; i++) g.addColorStop(i / 5, accent(i / 5, a));
    ctx.strokeStyle = g;
  } else ctx.strokeStyle = accent(rot / 6.283, a);
  ctx.beginPath(); ctx.arc(x, y, r, a0 === undefined ? 0 : a0, a1 === undefined ? 6.2832 : a1);
  ctx.globalAlpha = .12; ctx.lineWidth = lw * 3.5; ctx.stroke();
  ctx.globalAlpha = 1; ctx.lineWidth = lw; ctx.stroke();
}
// point at fraction t along a polyline
function along(pts, t) {
  let total = 0; const L = [];
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); L.push(l); total += l; }
  let d = t * total;
  for (let i = 0; i < L.length; i++) { if (d <= L[i] || i === L.length - 1) { const f = L[i] ? d / L[i] : 0; return [lerp(pts[i][0], pts[i + 1][0], f), lerp(pts[i][1], pts[i + 1][1], f)]; } d -= L[i]; }
  return pts[0];
}

let R3, U3, F3, P3;    // camera basis
function setBasis(time) {
  const k = phone ? .6 : 1;
  const yaw = cam.yaw + (reduceMQ.matches ? 0 : .11 * k * Math.sin(time * .09) + .03 * Math.sin(time * .23));
  const pitch = cam.pitch + (reduceMQ.matches ? 0 : .045 * k * Math.sin(time * .07 + 1));
  const cp = Math.cos(pitch);
  const dir = [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp];
  P3 = [cam.c[0] + dir[0] * cam.d, cam.c[1] + dir[1] * cam.d, cam.c[2] + dir[2] * cam.d];
  F3 = [-dir[0], -dir[1], -dir[2]];
  R3 = [F3[2], 0, -F3[0]]; const rl = Math.hypot(R3[0], R3[2]) || 1; R3 = [-R3[0] / rl, 0, -R3[2] / rl];
  U3 = [R3[1] * F3[2] - R3[2] * F3[1], R3[2] * F3[0] - R3[0] * F3[2], R3[0] * F3[1] - R3[1] * F3[0]];
  if (U3[1] < 0) U3 = U3.map(v => -v);
}
function toCam(x, y, z) {
  const dx = x - P3[0], dy = y - P3[1], dz = z - P3[2];
  return [dx * R3[0] + dy * R3[1] + dz * R3[2], dx * U3[0] + dy * U3[1] + dz * U3[2], dx * F3[0] + dy * F3[1] + dz * F3[2]];
}
const NEAR = 14;
const depthK = z => Math.min(1.1, Math.max(.22, 1.5 - .62 * z / cam.d));

function weightOf(n) {
  let w = 0;
  for (const k in wts) {
    const f = focus[k]; if (!f.set.has(n.id)) continue;
    w = Math.max(w, wts[k] * (f.whole ? (HUBS.includes(n.id) ? .9 : .5) : 1));
  }
  return w;
}
function labelOf(n, specific) {
  let w = 0;
  for (const k in wts) {
    const f = focus[k]; if (!f.set.has(n.id)) continue;
    if (f.whole && (specific || !HUBS.includes(n.id))) continue;
    w = Math.max(w, wts[k] * (f.whole ? .8 : 1));
  }
  return Math.min(1, Math.max(0, (w - .45) * 2.4));
}

function frame(time, dt) {
  const still = reduceMQ.matches, slow = phone ? .55 : 1;
  // glide
  const k = still ? 1 : 1 - Math.exp(-dt * 2.1);
  for (let i = 0; i < 3; i++) cam.c[i] = lerp(cam.c[i], tgt.c[i], k);
  cam.d = lerp(cam.d, tgt.d, k); cam.yaw = lerp(cam.yaw, tgt.yaw, k); cam.pitch = lerp(cam.pitch, tgt.pitch, k);
  setBasis(time);

  // morph (constellation <-> wiring diagram) and calm (background recedes when the page is at rest)
  const mT = smooth(.3, .9, wts.wiring || 0);
  morph = still ? mT : lerp(morph, mT, 1 - Math.exp(-dt * 3.2));
  if (Math.abs(morph - mT) < .002) morph = mT;
  const m = morph * morph * (3 - 2 * morph);
  const calmT = still ? .7 : (performance.now() - lastMove > 600 ? 1 : 0);
  calm = still ? calmT : lerp(calm, calmT, 1 - Math.exp(-dt * (calmT ? 1.6 : 6)));
  const bg = 1 - .85 * calm;
  const toAuto = clamp01(1 - 2.2 * m), toFlat = clamp01(2.2 * m - 1.2);

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'lighter';

  for (const n of nodes) {
    const a = still ? 0 : time * .16 * slow;
    n.x = n.bx + (still ? 0 : 5 * Math.sin(a + n.ph));
    n.y = n.by + (still ? 0 : 5 * Math.sin(a * .8 + n.ph * 1.7));
    n.z = n.bz + (still ? 0 : 5 * Math.cos(a * .9 + n.ph * .6));
    const c = toCam(n.x, n.y, n.z);
    n.cx = c[0]; n.cy = c[1]; n.cz = c[2]; n.vis = c[2] > NEAR;
    if (n.vis) { n.sx = ox + FL * c[0] / c[2]; n.sy = oy - FL * c[1] / c[2]; }
    const d = DP[n.id];
    if (d && m > 0) {
      n.dg = m; n.fade = 1;
      if (n.vis) { n.px = lerp(n.sx, d[0], m); n.py = lerp(n.sy, d[1], m); } else { n.px = d[0]; n.py = d[1]; }
      n.show = n.vis || m > .6;
    } else { n.dg = 0; n.fade = 1 - m; n.px = n.sx; n.py = n.sy; n.show = n.vis && n.fade > .01; }
    const w = Math.max(weightOf(n), n.dg);
    n.hl = lerp(n.hl, w, still ? 1 : Math.min(1, dt * 4));
    n.la = lerp(n.la, labelOf(n), still ? 1 : Math.min(1, dt * 3.2));
    n.la2 = lerp(n.la2, labelOf(n, true), still ? 1 : Math.min(1, dt * 3.2));
    n.la1 = n.la * (d ? toAuto : n.fade) * (n.id === 'receipts' ? 1 - (wts.receipts || 0) : 1);   // the orbit speaks for the ledger
  }

  // edges
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const stale = feedStale();
  for (const e of edges) {
    const de = m > 0 ? e.de : null, fade = e.de ? 1 : 1 - m;
    if (fade < .01) continue;
    let A = [e.a.cx, e.a.cy, e.a.cz], B = [e.b.cx, e.b.cy, e.b.cz], ok = !(A[2] <= NEAR && B[2] <= NEAR);
    let x1 = 0, y1 = 0, x2 = 0, y2 = 0;
    if (ok) {
      if (A[2] <= NEAR || B[2] <= NEAR) {
        const t = (NEAR - A[2]) / (B[2] - A[2]);
        const C = [lerp(A[0], B[0], t), lerp(A[1], B[1], t), NEAR];
        if (A[2] <= NEAR) A = C; else B = C;
      }
      x1 = ox + FL * A[0] / A[2]; y1 = oy - FL * A[1] / A[2]; x2 = ox + FL * B[0] / B[2]; y2 = oy - FL * B[1] / B[2];
    } else if (!de || m < .6) continue;
    let pts, dk = ok ? depthK((A[2] + B[2]) / 2) : 1;
    if (de) {
      const p0 = de.from || DP[e.a.id], p1 = de.to || DP[e.b.id];
      if (!ok) { x1 = p0[0]; y1 = p0[1]; x2 = p1[0]; y2 = p1[1]; }
      const s0 = [lerp(x1, p0[0], m), lerp(y1, p0[1], m)], s1 = [lerp(x2, p1[0], m), lerp(y2, p1[1], m)];
      pts = [s0];
      if (de.via) de.via.forEach((v, i) => pts.push([lerp(lerp(s0[0], s1[0], de.f[i]), v[0], m), lerp(lerp(s0[1], s1[1], de.f[i]), v[1], m)]));
      pts.push(s1);
      dk = lerp(dk, 1, m);
    } else pts = [[x1, y1], [x2, y2]];
    const P0 = pts[0], P1 = pts[pts.length - 1];
    const hl = Math.max(Math.min(e.a.hl, e.b.hl), de ? m : 0); e.hl = hl;
    const style = de && de.s && m > .5 ? de.s : e.s;
    const uses = e.s === 'uses';
    const base = (uses ? .05 : .09) * dk * bg;
    ctx.setLineDash(style === 'hand' ? [7, 6] : style === 'plan' ? [2, 6] : style === 'watch' ? [1, 5] : []);
    if (hl > .04) {
      const g = ctx.createLinearGradient(P0[0], P0[1], P1[0], P1[1]);
      const p = Math.atan2(P1[1] - P0[1], P1[0] - P0[0]) / 6.2832 + cam.yaw * .35 + time * .012;
      const a = (base + hl * (uses ? .34 : .72)) * Math.min(1, dk + .2) * fade;
      g.addColorStop(0, accent(p, a)); g.addColorStop(.33, accent(p + .2, a)); g.addColorStop(.66, accent(p + .4, a)); g.addColorStop(1, accent(p + .6, a));
      ctx.strokeStyle = g; ctx.lineWidth = uses ? .8 : 1.3;
    } else { ctx.strokeStyle = pearl(base * fade); ctx.lineWidth = .7; }
    ctx.beginPath(); ctx.moveTo(P0[0], P0[1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
    ctx.setLineDash([]);
    if (de && de.dot && m > .3) { ctx.fillStyle = pearl(.9 * clamp01((m - .3) / .7)); ctx.beginPath(); ctx.arc(P0[0], P0[1], 2.2, 0, 6.2832); ctx.fill(); }
    // pulses: only real events from the live feed, on wires that run on their own. Timer jobs (dotted) travel
    // slower, back toward the homelab's tools.
    const timer = e.s === 'watch', sched = SCHED[e.key];
    if (!still && sched && !stale && (e.s === 'auto' || timer) && ok && e.a.vis && e.b.vis) {
      const dur = (timer ? 5.5 : 3.2) / slow, now = (time + START) % LOOP;
      for (const p of sched) {
        let age = now - p.t; if (age < 0) age += LOOP;
        if (age >= dur) continue;
        const t = age / dur, q = along(pts, timer ? 1 - t : t);
        const a = (.25 * bg + .75 * hl) * dk * Math.sin(t * Math.PI) * fade * (timer ? .75 : 1) * p.b;
        ctx.fillStyle = pearl(a * .9); ctx.beginPath(); ctx.arc(q[0], q[1], 1.3 + hl * .6, 0, 6.2832); ctx.fill();
        ctx.fillStyle = pearl(a * .10); ctx.beginPath(); ctx.arc(q[0], q[1], 4.5, 0, 6.2832); ctx.fill();
      }
    }
  }

  // receipts: every graded call in orbit, in the order it was made. Solid = right, hollow = missed.
  const rc = byId.receipts, wr = wts.receipts || 0;
  const ends = { first: null, last: null };
  if (rc && rc.vis && m < .99) {
    const N = CALLS.length, slots = N + 4, rad = 34, of = 1 - m;
    const spin = 2.2 + (still ? 0 : .22 * Math.sin(time * .05));
    const sa = (.2 * bg + .8 * wr) * of;
    const orbit = a => toCam(rc.x + rad * Math.cos(a), rc.y + rad * Math.sin(a) * .42, rc.z + rad * Math.sin(a) * .9);
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i <= 72; i++) {
      const c = orbit(i / 72 * 6.2832);
      if (c[2] <= NEAR) { pen = false; continue; }
      const x = ox + FL * c[0] / c[2], y = oy - FL * c[1] / c[2];
      pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = true;
    }
    ctx.strokeStyle = pearl((.04 * bg + .1 * wr) * of); ctx.lineWidth = .6; ctx.stroke();
    for (let i = 0; i < N; i++) {
      const a = spin - (i + 2.5) / slots * 6.2832;
      const c = orbit(a);
      if (c[2] <= NEAR) continue;
      const x = ox + FL * c[0] / c[2], y = oy - FL * c[1] / c[2];
      const r = Math.max(1.1, Math.min(7, 1.5 * Math.pow(FL / c[2], .75)));
      const al = sa * depthK(c[2]);
      if (CALLS[i]) { ctx.fillStyle = pearl(al); ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
        if (wr > .3) ring(x, y, r + 3, a + time * .2, wr * .8 * of, 1); }
      else { ctx.strokeStyle = pearl(al * .8); ctx.lineWidth = .9; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.stroke(); }
      if (i === 0) ends.first = [x, y]; if (i === N - 1) ends.last = [x, y];
    }
  }

  // nodes
  const order = nodes.filter(n => n.show).sort((a, b) => b.cz - a.cz);
  for (const n of order) {
    const dk = n.vis ? lerp(depthK(n.cz), 1, n.dg) : 1, s = n.vis ? FL / n.cz : 1;
    const r = lerp(BASE_R[n.t] * Math.min(3.4, Math.max(.55, Math.pow(s, .6) * 1.2)), (FLAT_R[n.t] || 3) * (phone ? .8 : 1), n.dg);
    n.r = r;
    const b = (.17 * bg + .83 * n.hl) * dk * n.fade;
    const blur = n.vis ? Math.max(0, Math.abs(n.cz - cam.d) / cam.d - .35) * (1 - n.hl) * (1 - n.dg) : 0;
    const hollow = n.t === 'src' || n.t === 'plan' || n.t === 'out';
    // halo: small and quiet
    const hr = r * (3.2 + blur * 3);
    const g = ctx.createRadialGradient(n.px, n.py, 0, n.px, n.py, hr);
    g.addColorStop(0, pearl(.11 * b)); g.addColorStop(1, pearl(0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(n.px, n.py, hr, 0, 6.2832); ctx.fill();
    if (hollow) {
      ctx.setLineDash(n.t === 'plan' ? [2, 3] : n.t === 'out' ? [3, 3] : []);
      ctx.strokeStyle = pearl(Math.min(1, b + .06)); ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.arc(n.px, n.py, r + 1, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]);
    } else {
      ctx.fillStyle = pearl(Math.min(1, b / (1 + blur * 2.5)));
      ctx.beginPath(); ctx.arc(n.px, n.py, r * (1 + blur), 0, 6.2832); ctx.fill();
    }
    // status ring, only on the things Tim runs: closed = live, open = building, dashed = off season
    if (n.hl > .3 && n.st) {
      const a = (n.hl - .3) / .7 * dk * n.fade, rot = cam.yaw * 2.2 + n.ph + time * .05;
      if (stale) {
        // no signal: every ring dims to a hollow pearl hairline, no ping, no spin
        ctx.strokeStyle = pearl(.32 * a); ctx.lineWidth = .9; ctx.beginPath(); ctx.arc(n.px, n.py, r + 5, 0, 6.2832); ctx.stroke();
      } else if (n.st === 'fail') {
        // failed: the closed ring with one small gap at the top, standing still, no ping
        ring(n.px, n.py, r + 5, -1.5708, a, 1.5, -1.5708 + .5, -1.5708 + 6.2832 - .5);
      } else if (n.st === 'idle') {
        ring(n.px, n.py, r + 5, rot, a, 1.5);
      } else if (n.st === 'live') {
        ring(n.px, n.py, r + 5, rot, a, 1.5);
        if (n.t === 'host') ring(n.px, n.py, r + 10, -rot, a * .5, .8);
        if (!still) { const u = (time * .22 + n.ph) % 1; ctx.strokeStyle = pearl(.22 * a * (1 - u) * (1 - u)); ctx.lineWidth = .8; ctx.beginPath(); ctx.arc(n.px, n.py, r + 5 + u * 13, 0, 6.2832); ctx.stroke(); }
      } else if (n.st === 'build') {
        const a0 = still ? -.6 : time * .35;
        ring(n.px, n.py, r + 5, rot, a, 1.5, a0, a0 + 4.4);
      } else {
        ctx.setLineDash([2, 4]); ctx.strokeStyle = pearl(.7 * a); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(n.px, n.py, r + 5, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]);
      }
    } else if (n.hl > .3 && n.t === 'op') {
      ctx.strokeStyle = pearl(.55 * (n.hl - .3) / .7 * dk); ctx.lineWidth = .9; ctx.beginPath(); ctx.arc(n.px, n.py, r + 5, 0, 6.2832); ctx.stroke();
    }
  }

  // labels: only for the cluster in focus
  ctx.globalCompositeOperation = 'source-over';
  const kindOf = n => (n.kind + (!n.st ? '' : stale && LIVE.status && LIVE.status[n.id] ? ' · no signal' : ' · ' + (LIVE.note[n.id] || STATUS_WORD[n.st]))).toUpperCase();
  let cxm = 0, cym = 0, cn = 0;
  for (const n of order) if (n.la1 > .05) { cxm += n.px; cym += n.py; cn++; }
  if (cn) { cxm /= cn; cym /= cn; }
  const placed = [];
  for (const n of order) if (n.la1 > .03) placed.push([n.px - n.r - 5, n.py - n.r - 5, n.px + n.r + 5, n.py + n.r + 5]);
  const lab = order.filter(n => n.la1 > .03).sort((a, b) => (b.hub - a.hub) || (BASE_R[b.t] - BASE_R[a.t]));
  for (const n of lab) {
    const big = n.t !== 'part' && n.t !== 'plan';
    const fs = big ? (phone ? 12 : 13.5) : (phone ? 10.5 : 11.5);
    ctx.font = `${big ? 500 : 400} ${fs}px ${FONT}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = big ? '0.06em' : '0.08em';
    const tw = ctx.measureText(n.label).width, gap = n.r + 12;
    const right = n.px >= cxm;
    const tries = [[right ? gap : -gap - tw, 4], [right ? -gap - tw : gap, 4], [-tw / 2, gap + 12], [-tw / 2, -gap - 4]];
    let pos = null;
    for (const t of tries) {
      const bx = n.px + t[0], by = n.py + t[1];
      const box = [bx - 4, by - fs - 2, bx + tw + 4, by + (big && n.kind ? 16 : 5)];
      if (box[0] < (phone ? 6 : textRight + 14) || box[2] > W - 6 || box[1] < 6 || box[3] > H - 6) continue;   // never write over the text column
      if (placed.some(p => box[0] < p[2] && box[2] > p[0] && box[1] < p[3] && box[3] > p[1])) continue;
      if (phone && box[1] < 52 && box[0] < 200) continue;
      pos = [bx, by]; placed.push(box); break;
    }
    if (!pos) continue;
    ctx.fillStyle = pearl((big ? .96 : .7) * n.la1);
    ctx.fillText(n.label, pos[0], pos[1]);
    if (big && n.kind) {
      ctx.font = `500 ${phone ? 8.5 : 9}px ${FONT}`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0.26em';
      ctx.fillStyle = pearl(.52 * n.la1);
      ctx.fillText(phone ? n.kind.toUpperCase() : kindOf(n), pos[0], pos[1] + 13);
    }
  }
  // edge notes in the constellation
  ctx.font = `500 ${phone ? 8.5 : 9.5}px ${FONT}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0.22em';
  if (!phone) for (const e of edges) {
    if (!e.label || !e.a.vis || !e.b.vis) continue;
    const a = Math.min(e.a.la2, e.b.la2) * (e.de ? toAuto : 1 - m); if (a < .05) continue;
    const mx = (e.a.px + e.b.px) / 2, my = (e.a.py + e.b.py) / 2, t = e.label.toUpperCase(), tw = ctx.measureText(t).width;
    const box = [mx - tw / 2 - 6, my - 9, mx + tw / 2 + 6, my + 7];
    if (placed.some(p => box[0] < p[2] && box[2] > p[0] && box[1] < p[3] && box[3] > p[1])) continue;
    placed.push(box);
    ctx.fillStyle = `rgba(0,0,0,${.82 * a})`; ctx.fillRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
    ctx.fillStyle = pearl(.62 * a); ctx.fillText(t, mx - tw / 2, my + 3);
  }
  // the wiring diagram's own labels: fixed places, like a drawing
  if (toFlat > .01) {
    for (const id in DP) {
      const n = byId[id], d = DP[id]; if (!n || d[2] === 3) continue;
      const name = (phone || tightDiagram) && id === 'pipeline' ? 'Pipeline' : n.label;
      ctx.font = `500 ${phone ? 12 : 13.5}px ${FONT}`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0.06em';
      let tw = ctx.measureText(name).width;
      const R = (FLAT_R[n.t] || 4) * (phone ? .8 : 1), ax = w => d[2] === 0 ? d[0] - R : d[2] === 1 ? d[0] - w / 2 : d[0] + R - w;
      const y = d[1] - R - (phone ? 12 : 26);
      ctx.fillStyle = pearl(.96 * toFlat); ctx.fillText(name, ax(tw), y);
      if (!phone) {
        const kt = kindOf(n);
        ctx.font = `500 9px ${FONT}`; if ('letterSpacing' in ctx) ctx.letterSpacing = '0.26em';
        tw = ctx.measureText(kt).width - 2.3;
        ctx.fillStyle = pearl(.52 * toFlat); ctx.fillText(kt, ax(tw), y + 14);
      }
    }
    ctx.font = `500 ${phone ? 8 : 9.5}px ${FONT}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = phone ? '0.18em' : '0.22em';
    if (BUS) { const t = DATA.diagram.bus.toUpperCase(), tw = ctx.measureText(t).width; ctx.fillStyle = pearl(.5 * toFlat); ctx.fillText(t, BUS[0] - tw / 2, BUS[1]); }
    for (const e of edges) {
      const de = e.de; if (!de || !de.lab) continue;
      const t = de.lab.toUpperCase(), tw = ctx.measureText(t).width;
      ctx.fillStyle = pearl(.66 * toFlat); ctx.fillText(t, de.left ? de.lx : de.lx - tw / 2, de.ly);
    }
  }
  // receipts: mark where the run of calls starts and ends
  if (wr > .5 && rc && rc.vis && m < .5) {
    const a = (wr - .5) * 2;
    ctx.font = `500 ${phone ? 8.5 : 9.5}px ${FONT}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0.22em';
    for (const [key, txt] of [['first', 'FIRST CALL'], ['last', 'LATEST']]) {
      const p = ends[key]; if (!p) continue;
      const dx = p[0] - rc.px, dy = p[1] - rc.py, L = Math.hypot(dx, dy) || 1, tw = ctx.measureText(txt).width;
      const x = p[0] + dx / L * 20 + (dx < 0 ? -tw : 0), y = p[1] + dy / L * 20 + 4;
      ctx.fillStyle = pearl(.7 * a); ctx.fillText(txt, x, y);
    }
  }
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

/* ---------- loop ---------- */
let last = 0, t0 = 0, raf = 0;
function tick(now) {
  if (!t0) { t0 = now; last = now; }
  if (document.hidden) { raf = 0; return; }
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  frame((now - t0) / 1000, dt);
  raf = requestAnimationFrame(tick);
}
function drawStill() { readScroll(); frame(0, 1); }
function start() {
  cancelAnimationFrame(raf);
  build(); resize(); readScroll();
  if (reduceMQ.matches) { Object.assign(cam, { c: tgt.c.slice(), d: tgt.d, yaw: tgt.yaw, pitch: tgt.pitch }); drawStill(); }
  else { t0 = 0; if (!document.hidden) raf = requestAnimationFrame(tick); }
}
addEventListener('scroll', () => { lastMove = performance.now(); readScroll(); if (reduceMQ.matches) frame(0, 1); }, { passive: true });
let rz = 0;
addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { const p = phone; resize(); if (p !== phoneMQ.matches) { build(); layout(); } readScroll(); if (reduceMQ.matches) frame(0, 1); }, 120); });
reduceMQ.addEventListener('change', start);
addEventListener('feedstale', () => { if (reduceMQ.matches) frame(0, 1); });
// pause when the tab is hidden; carry on from the same moment when it comes back
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cancelAnimationFrame(raf); raf = 0; hiddenAt = performance.now(); return; }
  if (reduceMQ.matches || raf) return;
  if (t0 && hiddenAt) { t0 += performance.now() - hiddenAt; last = performance.now(); }
  raf = requestAnimationFrame(tick);
});
phoneMQ.addEventListener('change', start);
if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('500 13px Jura'), document.fonts.load('500 13px "Saira Numerals"', '0123456789')]).then(() => { resize(); if (reduceMQ.matches) drawStill(); });
addEventListener('load', () => { resize(); readScroll(); if (reduceMQ.matches) frame(0, 1); });
start();
})();
