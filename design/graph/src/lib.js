// Shared by the three /graph mockups: the 36-day axis, the real series, births, beats, the small multiples,
// the inspector and the build rail. No library.
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const T0 = Date.parse(D.start + 'T00:00:00Z'), N = D.days, TODAY = N - 1;
const iso = (i) => new Date(T0 + i * 864e5).toISOString().slice(0, 10);
const idx = (d) => Math.round((Date.parse(d + 'T00:00:00Z') - T0) / 864e5);
const FS = idx(D.feed.start);
const byId = Object.fromEntries(D.nodes.map((n) => [n.id, n]));
const ek = (e) => e.from + '>' + e.to;
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PHONE = () => innerWidth <= 860;
// Mockup only: the clock is frozen at the feed's slot so the page shows its live state. ?stale shows "no signal".
const STALE = /[?&]stale/.test(location.search);
const FEEDLINE = STALE ? `No signal · last ${D.asOf.slice(0, 10)} ${D.asOf.slice(11, 16)} UTC` : `Live · as of ${D.asOf.slice(0, 10)} ${D.asOf.slice(11, 16)} UTC`;

// ---- series on the 36-day axis. null = before that series has data.
const SER = {};
for (const [k, v] of Object.entries(D.feed.edges)) SER[k] = { what: v.what, vals: Array.from({ length: N }, (_, i) => (i < FS ? null : v.counts[i - FS])) };
{
  const v = Array(N).fill(0);
  for (const c of [...D.receipts.graded, ...D.receipts.open]) v[idx(c[0])]++;
  const f = v.findIndex((x) => x > 0);
  for (let i = 0; i < f; i++) v[i] = null;
  SER['pipeline>receipts'] = { what: 'calls logged', vals: v };
}
const ONE = { 'VODs mined': 'VOD mined', 'clips made Gold': 'clip made Gold', 'Shorts went public': 'Short went public', 'videos published': 'video published', 'stats pulls': 'stats pull', 'Shorts stats refreshes': 'Shorts stats refresh', 'desktop backups ok': 'desktop backup ok', 'calls logged': 'call logged' };
const GIT = {};
for (const id of ['clipper', 'pipeline', 'homelab', 'site']) {
  const f = Math.max(0, idx(D.git[id].first));
  GIT[id] = Array.from({ length: N }, (_, i) => (i < f ? null : D.git[id].days[iso(i)] || 0));
}
const tot = (v, to = TODAY) => v.reduce((s, x, i) => s + (i <= to && x ? x : 0), 0);
const first = (v) => v.findIndex((x) => x > 0);
const JOBS = D.feed.nodes.clipper.jobs;

// ---- births: only what the data can date. Everything else arrives with the unit it belongs to.
const BORN = { tim: 0, phluu: 0 }, WHY = {};
for (const id of ['clipper', 'pipeline', 'homelab']) { BORN[id] = idx(D.git[id].first); WHY[id] = 'First commit'; }
BORN.receipts = first(SER['pipeline>receipts'].vals); WHY.receipts = 'First call logged';
BORN.shorts = first(SER['clipper>shorts'].vals); BORN.waiver = first(SER['pipeline>waiver'].vals);
BORN.youtube = Math.min(first(SER['shorts>youtube'].vals), first(SER['waiver>youtube'].vals));
BORN.dash = Math.min(first(SER['dash>waiver'].vals), first(SER['dash>clipper'].vals)); BORN.backups = first(SER['backups>phluu'].vals);
for (const id of ['shorts', 'waiver', 'youtube', 'dash', 'backups']) WHY[id] = 'First counted';
for (let pass = 0; pass < 4; pass++) for (const n of D.nodes) {
  if (BORN[n.id] != null) continue;
  const b = D.edges.filter((e) => e.from === n.id || e.to === n.id).map((e) => BORN[e.from === n.id ? e.to : e.from]).filter((x) => x != null);
  if (b.length) BORN[n.id] = Math.min(...b);
}
const EBORN = (e) => (SER[ek(e)] ? first(SER[ek(e)].vals) : Math.max(BORN[e.from], BORN[e.to]));

// ---- beats: the days the build rail stops on. All derived from the data above.
const BEATS = (() => {
  const w = JOBS[0].days; let best = [0, 0], run = 0;
  w.forEach((d, i) => { run = d === 'fail' ? run + 1 : 0; if (run > best[1]) best = [i - run + 1, run]; });
  const started = JOBS.filter((j) => j.days.findIndex((d) => d !== 'none') + FS === BORN.dash).length;
  return [
    [BORN.clipper, 'Stream Clipper: first commit.'],
    [BORN.pipeline, 'Waiver Lab pipeline: first commit.'],
    [FS, 'The feed window opens. Counts start here. First calls logged.'],
    [best[0] + FS, `Stream Clipper’s Watch job fails, ${best[1]} days running.`],
    [BORN.homelab, 'Homelab: first commit.'],
    [BORN.dash, `Stats pulls begin. ${started} more Stream Clipper jobs start running.`],
    [TODAY, 'Today. First desktop backup counted.'],
  ].sort((a, b) => a[0] - b[0]);
})();
const beatAt = (i) => (BEATS.find((b) => b[0] === i) || [])[1];

// what happened on day i, as [count, words, key]
function dayEvents(i) {
  const out = [];
  for (const id of ['clipper', 'pipeline', 'homelab', 'site']) { const v = GIT[id][i]; if (v) out.push([v, (v === 1 ? 'commit to ' : 'commits to ') + (id === 'site' ? 'this site' : byId[id].label), 'git:' + id]); }
  for (const [k, s] of Object.entries(SER)) { if (k === 'waiver>youtube') continue; const v = s.vals[i]; if (v) out.push([v, v === 1 ? ONE[s.what] : s.what, k]); }
  const f = i >= FS ? JOBS.filter((j) => j.days[i - FS] === 'fail') : [];
  if (f.length) out.push([f.length, (f.length === 1 ? 'job failed' : 'jobs failed') + ' (' + f.map((j) => j.name).join(', ') + ')', 'jobs']);
  return out;
}
const daySentence = (i) => dayEvents(i).map((e) => `<b>${e[0]}</b> ${e[1]}`).join(' · ') || 'Nothing counted.';

function statusOf(id) {
  const l = D.feed.nodes[id];
  if (l) {
    if (STALE) return { s: 'none', word: 'No signal' };
    if (l.up_days != null) return { s: 'ok', word: `Up ${l.up_days} days · ${D.asOf.slice(0, 10)}` };
    return l.status === 'ok' ? { s: 'ok', word: `Last ok ${l.last_ok}` } : { s: 'fail', word: `Failed ${l.last_fail}` };
  }
  const g = D.status[id]; if (!g) return null;
  const s = g === 'season' ? (D.season === 'in' ? 'live' : 'off') : g;
  return { s: s === 'live' ? 'ok' : s, word: { live: 'Live', build: 'Building', off: 'Off season' }[s] };
}

// pulses for day i: one per real event, at most 6 a wire (DESIGN.md "Live feed"). {edgeKey: [phase 0..1]}
function pulsesFor(i) {
  const out = {};
  if (RM || STALE) return out;
  for (const [k, s] of Object.entries(SER)) { const n = Math.min(6, s.vals[i] || 0); if (n) out[k] = Array.from({ length: n }, (_, j) => (j + ((k.length * 7) % 10) / 10) / n % 1); }
  return out;
}

// ---- small multiples. Every chart shares the same x axis: 36 days, 8 units a day.
const CW = 288, BW = CW / N;
const svgWrap = (h, inner, to) => `<svg viewBox="0 0 ${CW} ${h}" aria-hidden="true">${inner}${to < TODAY ? `<line class="ph" x1="${to * BW + BW / 2}" x2="${to * BW + BW / 2}" y1="0" y2="${h}"/>` : ''}<line class="hl" y1="0" y2="${h}"/></svg>`;
function bars(vals, to = TODAY, h = 28) {
  const m = Math.max(1, ...vals.map((v) => v || 0)), f = Math.max(0, vals.findIndex((v) => v != null));
  let s = `<line class="base" x1="${f * BW}" x2="${CW}" y1="${h + 0.5}" y2="${h + 0.5}"/>`;
  vals.forEach((v, i) => { if (!v) return; const bh = Math.max(2, Math.round((v / m) * h)); s += `<rect class="b${i > to ? ' late' : ''}" x="${i * BW + BW / 2 - 1}" y="${h - bh}" width="2" height="${bh}"/>`; });
  return svgWrap(h + 2, s, to);
}
function fig(label, val, small, svg, read) {
  return `<figure class="sp" data-r='${JSON.stringify(read).replace(/'/g, '&#39;')}'><figcaption><span class="l">${label}</span><span class="v">${val}<small>${small}</small></span></figcaption>${svg}</figure>`;
}
const span = (to) => (to < TODAY ? 'to ' + iso(to) : 'to date');
const barFig = (label, vals, to, h) => fig(label, tot(vals, to), span(to), bars(vals, to, h), vals.map((v) => (v == null ? 'no data yet' : v)));
function jobsFig(to) {
  let s = '';
  JOBS.forEach((j, r) => {
    const y = r * 13;
    s += `<text class="rl" x="0" y="${y + 8}">${j.name}</text>`;
    j.days.forEach((d, k) => { const i = k + FS, x = i * BW + BW / 2 - 2; if (d === 'none') return; s += `<rect class="${d === 'ok' ? 'b' : 'hol'}${i > to ? ' late' : ''}" x="${d === 'ok' ? x : x + 0.5}" y="${d === 'ok' ? y + 1 : y + 1.5}" width="${d === 'ok' ? 4 : 3}" height="${d === 'ok' ? 8 : 7}"/>`; });
  });
  const read = Array.from({ length: N }, (_, i) => { if (i < FS) return 'no data yet'; const ok = JOBS.filter((j) => j.days[i - FS] === 'ok').length, f = JOBS.filter((j) => j.days[i - FS] === 'fail').length; return `${ok} ok` + (f ? ` · ${f} failed` : ''); });
  const fails = JOBS.reduce((n, j) => n + j.days.filter((d, k) => d === 'fail' && k + FS <= to).length, 0);
  return fig('Jobs · hollow = failed', fails, 'failed runs', svgWrap(JOBS.length * 13, s, to), read);
}
function tapeFig(to) {
  const g = D.receipts.graded, o = D.receipts.open; let s = '';
  g.forEach((c, k) => { s += `<circle class="${c[2] ? 'b' : 'hol'}${idx(c[0]) > to ? ' late' : ''}" cx="${4 + k * 13}" cy="5" r="3.5"/>`; });
  o.forEach((c, k) => { s += `<circle class="dot${idx(c[0]) > to ? ' late' : ''}" cx="${4 + k * 13}" cy="20" r="3.5"/>`; });
  s += `<text class="rl" x="${CW}" y="8" text-anchor="end">graded</text><text class="rl" x="${CW}" y="23" text-anchor="end">open</text>`;
  const hits = g.filter((c) => c[2]).length;
  return `<figure class="sp tape"><figcaption><span class="l">Calls · hollow = miss</span><span class="v">${hits} / ${g.length}<small>right</small></span></figcaption><svg viewBox="0 0 ${CW} 26" aria-hidden="true">${s}</svg></figure>`;
}

// ---- the inspector: one node (or the whole system) as words + small multiples
const hop = (id, extra) => `<button class="hop" type="button" data-hop="${id}">${byId[id].label}</button>${extra ? `<span class="hop plain">${extra}</span>` : ''}`;
function inspect(id, to = TODAY) {
  const axis = `<div class="axis"><span>${D.start}</span><span>${iso(TODAY)}</span></div>`;
  if (!id) {
    const figs = Object.entries(SER).filter(([k]) => k !== 'waiver>youtube').map(([k, s]) => barFig(s.what, s.vals, to, 15)).join('');
    return `<p class="micro kind">${FEEDLINE}</p><h3>The whole system</h3>
      <p class="say">${D.nodes.length} parts, ${D.edges.length} wires. ${Object.keys(SER).length} of the wires are counted. Pick anything.</p>
      <div class="grp">${figs}${axis}</div>`;
  }
  const n = byId[id], st = statusOf(id), u = D.units[id] || D.channels[id];
  let h = `<p class="micro kind">${st ? `<i class="ring ${st.s}"></i>` : ''}${n.kind || (n.type === 'plan' ? 'part · planned' : 'part')}${st ? ' · ' + st.word : ''}</p><h3>${n.label}</h3>`;
  if (u) h += `<p class="say">${u.say}</p>`;
  let figs = '';
  if (GIT[id]) figs += barFig('Commits a day', GIT[id], to);
  if (id === 'clipper') figs += jobsFig(to);
  if (id === 'receipts') figs += tapeFig(to);
  const seen = new Set();
  for (const e of D.edges) {
    if (e.from !== id && e.to !== id) continue;
    const s = SER[ek(e)]; if (!s || seen.has(s.what)) continue;
    seen.add(s.what); figs += barFig(s.what, s.vals, to);
  }
  if (figs) h += `<div class="grp">${figs}${axis}</div>`;
  const rows = [], pick = (f) => D.edges.filter(f);
  const add = (dt, es, side) => { if (es.length) rows.push(`<dt>${dt}</dt><dd>${es.map((e) => hop(e[side], e.label && !/runs on/.test(e.label) ? e.label : '')).join('')}</dd>`); };
  const flow = (e) => ['auto', 'hand', 'plan'].includes(e.style);
  add('Fed by', pick((e) => e.to === id && flow(e)), 'from'); add('Feeds', pick((e) => e.from === id && flow(e)), 'to');
  add('Runs on', pick((e) => e.from === id && e.style === 'host'), 'to'); add('Runs here', pick((e) => e.to === id && e.style === 'host'), 'from');
  add('Checks on', pick((e) => e.from === id && e.style === 'watch'), 'to'); add('Checked by', pick((e) => e.to === id && e.style === 'watch'), 'from');
  add('Built with', pick((e) => e.from === id && e.style === 'uses'), 'to'); add('Used by', pick((e) => e.to === id && e.style === 'uses'), 'from');
  if (id === 'clipper') rows.push(`<dt>Tests</dt><dd>${D.snapshot.clipperTests} <span class="hop plain">snapshot ${D.snapshot.date}</span></dd>`);
  if (WHY[id]) rows.push(`<dt>${WHY[id]}</dt><dd>${iso(BORN[id])}</dd>`);
  h += `<dl class="sents">${rows.join('')}</dl>`;
  if (id === 'pipeline' || id === 'desk') h += `<p class="note">No pulses on the workstation’s wires: the server can’t see them.</p>`;
  if (n.type === 'part' || n.type === 'src' || n.type === 'plan') h += `<p class="note">${n.type === 'plan' ? 'Planned, not running yet.' : 'Date not logged. It arrives with its unit.'}</p>`;
  return h;
}

// linked hover: one hairline through every chart in the group, the caption shows that day
let spOn = null;
function spHover(e) {
  const s = e.target.closest ? e.target.closest('.sp:not(.tape) svg') : null;
  if (spOn && (!s || s.closest('.grp') !== spOn)) { $$('.sp', spOn).forEach((f) => { const v = $('.v', f); if (v.dataset.o != null) { v.innerHTML = v.dataset.o; delete v.dataset.o; } const l = $('.hl', f); l && l.classList.remove('on'); }); spOn = null; }
  if (!s) return;
  const r = s.getBoundingClientRect(), i = Math.max(0, Math.min(TODAY, Math.floor(((e.clientX - r.left) / r.width) * N)));
  spOn = s.closest('.grp') || s.closest('.sp').parentNode;
  $$('.sp:not(.tape)', spOn).forEach((f) => {
    const v = $('.v', f), l = $('.hl', f), rd = JSON.parse(f.dataset.r);
    if (v.dataset.o == null) v.dataset.o = v.innerHTML;
    v.innerHTML = `${rd[i]}<small>${iso(i)}</small>`;
    l.setAttribute('x1', i * BW + BW / 2); l.setAttribute('x2', i * BW + BW / 2); l.classList.add('on');
  });
}
addEventListener('pointermove', spHover); addEventListener('pointerdown', spHover);

// ---- the build rail (A and B): commit bars, beats, a native range, Back / Next / Replay
function mkRail(root, onDay) {
  root.innerHTML = `<div class="read"><span class="date"></span><span class="beat"></span></div>
    <div class="ctl"><button class="play" type="button">${RM ? 'Step through' : 'Replay build'}</button><button class="prev" type="button">Back</button><button class="next" type="button">Next</button></div>
    <div class="strip"><svg aria-hidden="true"></svg><input type="range" min="0" max="${TODAY}" value="${TODAY}" step="1" aria-label="Day on the build rail"><span class="fx"></span></div>
    <div class="ends"><span>${D.start}</span><span>Commits a day · 3 repos · rings mark the steps</span><span>${iso(TODAY)}</span></div>`;
  const sv = $('svg', root), rg = $('input', root), strip = $('.strip', root);
  const c = Array.from({ length: N }, (_, i) => (GIT.clipper[i] || 0) + (GIT.pipeline[i] || 0) + (GIT.homelab[i] || 0)), m = Math.max(...c);
  let day = TODAY, raf = 0;
  function draw() {
    const w = strip.clientWidth, h = strip.clientHeight, bw = w / N, top = h - 10;
    let s = `<line class="base" x1="0" x2="${w}" y1="${top + 0.5}" y2="${top + 0.5}"/>`;
    c.forEach((v, i) => { if (v) { const bh = Math.max(2, (v / m) * (top - 2)); s += `<rect class="b${i > day ? ' late' : ''}" x="${i * bw + bw / 2 - 1}" y="${top - bh}" width="2" height="${bh}"/>`; } });
    BEATS.forEach((b) => { s += `<circle class="bt" cx="${b[0] * bw + bw / 2}" cy="${top + 6}" r="2.5"/>`; });
    s += `<line class="ph" x1="${day * bw + bw / 2}" x2="${day * bw + bw / 2}" y1="0" y2="${h}"/>`;
    sv.setAttribute('viewBox', `0 0 ${w} ${h}`); sv.innerHTML = s;
  }
  function set(i, silent) {
    day = Math.max(0, Math.min(TODAY, Math.round(i))); rg.value = day;
    $('.date', root).innerHTML = `${iso(day)} <span class="micro">· day ${day + 1} of ${N}</span>`;
    $('.beat', root).innerHTML = beatAt(day) || daySentence(day);
    rg.setAttribute('aria-valuetext', `${iso(day)}, day ${day + 1} of ${N}. ${beatAt(day) || ''}`);
    draw(); if (!silent) onDay(day);
  }
  const stop = () => { cancelAnimationFrame(raf); raf = 0; $('.play', root).textContent = RM ? 'Step through' : 'Replay build'; };
  rg.addEventListener('input', () => { stop(); set(+rg.value); });
  $('.prev', root).onclick = () => { stop(); const b = [...BEATS].reverse().find((b) => b[0] < day); set(b ? b[0] : 0); };
  $('.next', root).onclick = () => { stop(); const b = BEATS.find((b) => b[0] > day); set(b ? b[0] : TODAY); };
  $('.play', root).onclick = () => {
    if (raf) return stop();
    if (RM) { const b = BEATS.find((b) => b[0] > day); return set(b ? b[0] : BEATS[0][0]); }
    const t0 = performance.now(), dur = 14000; $('.play', root).textContent = 'Pause';
    const tick = (t) => { const u = Math.min(1, (t - t0) / dur); set(u * TODAY); if (u < 1) raf = requestAnimationFrame(tick); else stop(); };
    set(0); raf = requestAnimationFrame(tick);
  };
  addEventListener('resize', draw); document.addEventListener('visibilitychange', () => document.hidden && stop());
  set(TODAY, true);
  return { set, get day() { return day; }, play: () => $('.play', root).click() };
}
