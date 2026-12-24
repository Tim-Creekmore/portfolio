// /telemetry. The page is already drawn (src/lib/telemetry.ts); this moves three things over it and nothing
// else: the playhead (one day, shared by both views and the rail), the selection (one unit, shared), and the
// tab. No library. The numbers come from #tl-data, which holds counts per day only.
import { trace as model, OUTPUTS } from '../lib/trace';

const D = JSON.parse(document.getElementById('tl-data').textContent);
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const N = D.n, TODAY = N - 1, T0 = Date.parse(D.t0 + 'T00:00:00Z');
const iso = (i) => new Date(T0 + i * 864e5).toISOString().slice(0, 10);
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phoneMQ = matchMedia('(max-width: 860px)');
const root = document.documentElement, wiring = $('#wiring'), timeline = $('#timeline'), rail = $('#tl-rail');
const harness = $('#tl-harness svg'), rack = $('#tl-rack'), inspBody = $('#tl-insp-body'), range = $('input', rail), playBtn = $('.play', rail);
const ALL = inspBody.innerHTML, PLAY = RM ? 'Step through' : 'Replay build';
const X = (i) => ((i + 0.5) / N) * 100 + '%';
const tot = (k, to) => (D.S[k] || []).reduce((s, v, i) => s + (i <= to && v ? v : 0), 0);
const clamp = (i) => Math.max(0, Math.min(TODAY, Math.round(i)));
const params = new URLSearchParams(location.search);
let day = TODAY, sel = null, raf = 0, view = root.dataset.tlView, lock = 0, ut = 0;

/* ---------- the day ---------- */
// Everything that depends on the day carries it in the markup: data-b = the day it was born, data-i = its
// own day, data-tot = the series to sum up to the playhead.
function paint(scope, d) {
  $$('[data-b]', scope).forEach((e) => e.classList.toggle('unborn', +e.dataset.b > d));
  $$('[data-i]', scope).forEach((e) => e.classList.toggle('late', +e.dataset.i > d));
  $$('[data-tot]', scope).forEach((e) => (e.textContent = tot(e.dataset.tot, d)));
  $$('[data-span]', scope).forEach((e) => (e.textContent = d < TODAY ? 'to ' + iso(d) : 'to date'));
  $$('.sp .ph', scope).forEach((l) => { const x = d * 8 + 4; l.setAttribute('x1', x); l.setAttribute('x2', x); l.classList.toggle('off', d >= TODAY); });
}
const has = (r) => ((D.S[r.k] || [])[day] || 0) + (r.f ? D.S[r.f][day] || 0 : 0) > 0;
function paintDay() {
  unhover();
  paint(wiring, day);
  paint(timeline, raf ? day : TODAY);   // the timeline only dims what hasn't happened yet while it replays
  paint(rail, day);
  $$('.ev', timeline).forEach((e) => e.classList.toggle('sel', +e.dataset.i === day));
  const x = X(day), y = D.ph.top + (TODAY - day + 0.5) * D.ph.dh;
  let td = '', tp = '';
  for (let g = 0; g <= D.rows[D.rows.length - 1].g; g++) {
    const rs = D.rows.filter((r) => r.g === g && has(r));
    if (rs.length > 1) {
      td += `<line class="tr" x1="${x}" x2="${x}" y1="${rs[0].y}" y2="${rs[rs.length - 1].y}"/>`;
      tp += `<line class="tr" x1="${rs[0].x}%" x2="${rs[rs.length - 1].x}%" y1="${y}" y2="${y}"/>`;
    }
  }
  $('#tl-trace').innerHTML = td; $('#tl-trace-p').innerHTML = tp;
  for (const [id, a] of [['#tl-ph', { x1: x, x2: x }], ['#tl-ph-p', { y1: y, y2: y }], ['.strip .ph', { x1: x, x2: x }]]) for (const k in a) $(id).setAttribute(k, a[k]);
  $$('.tl-hdr span').forEach((s) => s.classList.toggle('on', has(D.rows[+s.dataset.c])));
  $('#tl-date').textContent = iso(day); $('#tl-dn').textContent = day + 1; $('#tl-beat').innerHTML = D.says[day];
  range.value = day; range.setAttribute('aria-valuetext', `${iso(day)}, day ${day + 1} of ${N}. ${$('#tl-beat').textContent}`);
  arcs(); wires = null;
  if (trace) renderTrace();
  if (!raf) { clearTimeout(ut); ut = setTimeout(url, 150); }   // the day goes in the link, once the scrub settles
}
function setDay(i) { i = clamp(i); if (i === day) return; day = i; paintDay(); }
const scoreP = $('#tl-score-p');
const onPhoneScore = () => phoneMQ.matches && view === 'timeline';
// phone timeline: the day on the reading line (42% down the screen) is the playhead, so going to a day scrolls to it
function toDay(i, smooth) {
  i = clamp(i);
  if (onPhoneScore()) {
    lock = performance.now() + (smooth && !RM ? 0 : 300);
    scrollTo({ top: scrollY + scoreP.getBoundingClientRect().top + D.ph.top + (TODAY - i + 0.5) * D.ph.dh - innerHeight * 0.42, behavior: smooth && !RM ? 'smooth' : 'auto' });
  }
  setDay(i);
}
function stop() { if (raf) { cancelAnimationFrame(raf); raf = 0; paintDay(); } playBtn.textContent = PLAY; }
const step = (dir) => { const b = dir > 0 ? D.beats.find((b) => b > day) : [...D.beats].reverse().find((b) => b < day); return b == null ? (dir > 0 ? TODAY : 0) : b; };
range.addEventListener('input', () => { stop(); toDay(+range.value); });
$('.prev', rail).onclick = () => { stop(); trace ? hop(-1) : toDay(step(-1), 1); };
$('.next', rail).onclick = () => { stop(); trace ? hop(1) : toDay(step(1), 1); };
playBtn.onclick = () => {
  if (trace) return replay();
  if (raf) return stop();
  if (RM || onPhoneScore()) return toDay(day >= TODAY ? D.beats[0] : step(1), 1);
  const t0 = performance.now();
  playBtn.textContent = 'Pause';
  const tick = (t) => { const u = Math.min(1, (t - t0) / 14000); setDay(u * TODAY); if (u < 1) raf = requestAnimationFrame(tick); else stop(); };
  raf = requestAnimationFrame(tick); day = 0; paintDay();
};
playBtn.textContent = PLAY;
// desktop timeline: the playhead follows the pointer. Phone: it follows the scroll.
const plot = $('#tl-plot');
$('#tl-score').addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  const r = plot.getBoundingClientRect(), u = (e.clientX - r.left) / r.width;
  if (u < 0 || u > 1.04) return;
  stop(); setDay(Math.floor(u * N));
});
scoreP.addEventListener('click', (e) => toDay(TODAY - Math.floor((e.clientY - scoreP.getBoundingClientRect().top - D.ph.top) / D.ph.dh), 1));
let again = 0;
addEventListener('scroll', function scrub() {
  if (!onPhoneScore()) return;
  if (performance.now() < lock) { clearTimeout(again); again = setTimeout(scrub, 320); return; }
  const y = innerHeight * 0.42 - scoreP.getBoundingClientRect().top;
  if (y > -40 && y < scoreP.offsetHeight + 40) setDay(TODAY - Math.floor((y - D.ph.top) / D.ph.dh));
}, { passive: true });

/* ---------- the selection ---------- */
const liOf = (id) => id && $(`li[data-id="${id}"]`, rack);
const into = (id) => liOf(id).scrollIntoView({ block: 'start', behavior: RM ? 'auto' : 'smooth' });
function panelOf(id) { const li = liOf(id), p = li ? $('.body', li) : $(`[data-panel="${id}"]`, $('#tl-parts')); return p ? p.innerHTML : ALL; }
function select(id, keep) {
  if (trace) endTrace(1);
  sel = sel === id && !keep ? null : id;
  for (const e of $$('[data-n]')) e.classList.toggle('on', !!sel && e.dataset.n.split(' ').includes(sel));
  harness.classList.toggle('has-sel', !!sel); rack.classList.toggle('has-sel', !!sel);
  timeline.classList.toggle('has-sel', !!sel && !!$('g.on', timeline));
  $$('.nd', harness).forEach((g) => g.classList.toggle('sel', g.dataset.id === sel));
  $$('.gn[data-hop]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.hop === sel));
  hc(sel);
  inspBody.innerHTML = sel ? panelOf(sel) : ALL; $('#tl-insp-leg').hidden = !!sel;
  $$('details', rack).forEach((d) => (d.open = d.parentNode.dataset.id === sel));
  paint(wiring, day); arcs(); url();
}
const hc = (p) => $$('#tl-mxd [data-p]').forEach((c) => c.classList.toggle('hc', !!p && c.dataset.p === p));
$$('details', rack).forEach((d) => d.addEventListener('toggle', () => {
  const id = d.parentNode.dataset.id;
  if (d.open !== (sel === id)) select(id);
}));
// phone: the wires are arcs in the rack's left gutter
function arcs() {
  if (!phoneMQ.matches || view !== 'wiring') return;
  const y = {};
  $$('li[data-id]', rack).forEach((li) => li.offsetParent && (y[li.dataset.id] = li.offsetTop + 27));   // a trace folds rows away
  $('.arcs svg', rack).innerHTML = D.arcs.map(([f, t, s, b]) => {
    const a = y[f], z = y[t], bl = Math.min(36, 8 + 0.3 * Math.abs(z - a) ** 0.82) * 1.33;
    if (a == null || z == null) return '';
    return `<path class="w ${s}${sel && (f === sel || t === sel) ? ' on' : ''}${b > day ? ' unborn' : ''}${litAttr(f + '>' + t)} d="M46,${a}C${46 - bl},${a} ${46 - bl},${z} 46,${z}"/>`;
  }).join('');
}
document.addEventListener('click', (e) => {
  const h = e.target.closest('[data-hop]'), n = e.target.closest('.nd'), tb = e.target.closest('[data-trace]');
  if (tb) startTrace(tb.dataset.trace);
  else if (h) {
    const id = h.dataset.hop;
    if (phoneMQ.matches && !liOf(id)) return;   // a part, on a phone: the link goes to the parts table
    e.preventDefault(); select(id, view === 'wiring' && h.tagName === 'A');
    if (phoneMQ.matches && view === 'wiring') setTimeout(into, 60, id);
  } else if (n) select(n.dataset.id);
  else if (sel && e.target.closest('#tl-harness')) select(null);
});
document.addEventListener('keydown', (e) => {
  const t = e.target, n = t.closest('.nd');
  if (n && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(n.dataset.id); }
  if (e.key === 'Escape') { if (trace) endTrace(); else if (sel) select(null); }
  if (t.closest('button,summary,a,input')) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { stop(); toDay(day + (e.key === 'ArrowLeft' ? -1 : 1)); }
});
$('#tl-mxd').addEventListener('mouseover', (e) => { const c = e.target.closest('[data-p]'); hc(c && c.dataset.p); });
$('#tl-mxd').addEventListener('mouseleave', () => hc(sel));

/* ---------- TRACE (DESIGN.md "TRACE"): an output and a day; the path that made it lights backwards with that
   day's real counts, everything else fades. The path comes from the same model /receipts builds its threads
   with (src/lib/trace.ts), read here over the numbers already on the page. A mode of the rail and the
   selection: the playhead is the traced day, Back and Next go between days the output came out, and ending
   the trace puts the selection back. ---------- */
const SRC = {
  num: (k, i) => { const v = (D.S[k] || [])[i]; return v == null ? null : v; },
  jobs: (i) => D.J.filter((j) => j[1][i] !== 'n').map((j) => [j[0], j[1][i] === 'o']),
  node: D.G.node, wire: D.G.wire,
};
let trace = null, back = null, tLit = {}, tT = 0, walk = 0, cur = -1, last = 0;
const stripSvg = $('.strip svg', rail), strip0 = stripSvg.innerHTML, ends = $('.ends span + span', rail), ends0 = ends.textContent;
const endBtn = $('.end', rail), hint = $('#tl-hint'), hint0 = hint.textContent, lit = $('#tl-lit');
const fx = (f) => `<p class="fx${f[2] ? ' fail' : ''}">${f[0] ? `<b>${f[0]}</b> ` : ''}<span>${f[1]}</span></p>`;
// a lit wire is drawn from its far end back toward the output; only solid lines can be drawn that way
// (closes the class attribute it is written into)
const litAttr = (k) => (trace && tLit[k] != null ? ` lit${SRC.num(k, day) === 0 ? ' dim' : ''}"${/auto|host/.test(D.G.wire[k][0]) ? ' pathLength="1"' : ''} style="--i:${tLit[k] - 1}"` : '"');
const xy = (id) => $(`.nd[data-id="${id}"]`, harness).getAttribute('transform').match(/[\d.]+/g);
function renderTrace() {
  const o = OUTPUTS[trace], tr = model(SRC, trace, day), on = {}, at = {};
  // each step's turn in the walk: the output is 0, the sources arrive together, timers come last
  let i = 0, leaf = 0;
  tLit = {};
  // a unit that hadn't arrived by that day isn't on the path (the page can't say what stood in for it)
  tr.steps = tr.steps.filter((s) => +liOf(s.id).dataset.b <= day);
  tr.steps.forEach((s, k) => { at[s.id] = on[s.id] = !k ? 0 : s.leaf ? (leaf ||= ++i) : ++i; if (s.wire) tLit[s.wire] = on[s.id]; });
  tr.timers.forEach((t) => { at[t.id] = on[t.id] = ++i; tLit[t.key] = i; });
  for (const k in D.inl) if (tLit[k] != null) at[D.inl[k]] = tLit[k];   // a tool drawn on a lit wire lights with it
  last = i; cur = -1;
  root.classList.add('tl-now');
  const mark = (e, s, fail) => { e.classList.toggle('tr', s != null); e.classList.toggle('tf', !!fail); e.classList.remove('cur'); e.style.setProperty('--i', s || 0); e.dataset.s = s; };
  const failed = (id) => tr.steps.some((s) => s.fail && s.id === id);
  // desktop: the harness
  $$('.nd', harness).forEach((e) => mark(e, at[e.dataset.id], failed(e.dataset.id)));
  lit.innerHTML = $$('.w[data-k]', harness).map((p) => { const k = p.dataset.k; const st = D.G.wire[k][0]; return tLit[k] == null ? '' : `<path class="${st}${litAttr(k)} d="${p.getAttribute('d')}${st === 'host' ? 'L' + xy(k.split('>')[1]) : ''}"/>`; }).join('');   // a host wire runs on along its rail to the host
  $$('.wl', harness).forEach((e) => {
    const t = $('[data-tot]', e), k = t && t.dataset.tot, n = k && tLit[k] != null ? SRC.num(k, day) : null;
    mark(e, n ? tLit[k] : null); e.classList.toggle('off', !n && !!k && tLit[k] != null);
    if (n) t.textContent = n;
  });
  const rows = [];
  tr.steps.forEach((s) => { if (!s.leaf) rows.push([s.id, s.name, s.style === 'host' ? 'runs on' : s.kind, s.facts, s.fail]); else if (rows.leaf) rows.leaf[1] += ', ' + s.name; else rows.push((rows.leaf = [s.id, s.name, 'sources', []])); });
  tr.timers.forEach((t) => rows.push([t.id, D.G.node[t.id][0], 'on a timer', [[t.n, t.unit]]]));
  inspBody.innerHTML = `<p class="handle kind">Trace · ${o.label} · day ${day + 1} of ${N}</p><h3>${tr.head}</h3><p class="when">${iso(day)}${tr.failed ? ' · a job FAILED that day' : ''}</p><ol class="steps">` +
    rows.map((r) => `<li data-s="${on[r[0]]}" style="--i:${on[r[0]]}"><p class="nm">${r[1]} <span>${r[2]}</span></p>${r[3].map(fx).join('')}</li>`).join('') + '</ol>';
  $('#tl-insp-leg').hidden = true;
  // phone: the rack folds down to the path's rows, each with its facts
  $$('li[data-id]', rack).forEach((li) => {
    const id = li.dataset.id, s = on[id], st = tr.steps.find((x) => x.id === id), tm = tr.timers.find((x) => x.id === id);
    let f = $('.tfx', li);
    mark(li, s, st && st.fail);
    if (s == null) return f && f.remove();
    if (!f) li.append((f = Object.assign(document.createElement('div'), { className: 'tfx' })));
    f.innerHTML = tm ? fx([tm.n, tm.unit + ' on a timer']) : st.facts.map(fx).join('') || (st.style === 'host' ? fx(['', 'runs on']) : '');
  });
  $$('li.g', rack).forEach((g) => { let n = g.nextElementSibling, any = 0; for (; n && n.dataset.id; n = n.nextElementSibling) any ||= n.classList.contains('tr'); g.classList.toggle('tr', !!any); });
  hint.textContent = `Trace · ${o.label} · read up = back`;
  $('#tl-beat').innerHTML = `<i>Trace · ${o.label}.</i> ${tr.head}${tr.failed ? ' · a job FAILED that day' : ''}`;
  arcs(); wires = null; tT = 0;
  if (walk && !RM) { void root.offsetWidth; root.classList.remove('tl-now'); tT = performance.now(); }
  walk = 0;
}
function startTrace(type, keepDay) {
  const o = OUTPUTS[type], s = o && D.S[o.key];
  if (!s) return;
  stop();
  const from = trace ? back : phoneMQ.matches ? o.node : sel;
  if (sel) select(null); else if (trace) endTrace(1);
  trace = root.dataset.tlTrace = type; back = from;
  // the nearest day it came out: this one, else the last before it, else the first after
  let d = day;
  if (!keepDay && !s[d]) { while (d >= 0 && !s[d]) d--; if (d < 0) d = s.findIndex((v) => v); }
  if (d >= 0) day = d;
  const m = Math.max(1, ...s.map((v) => v || 0));
  stripSvg.innerHTML = '<line class="base" x1="0" x2="100%" y1="30.5" y2="30.5"/>' + s.map((v, i) => { const h = v ? Math.max(2, (v / m) * 28) : 0; return h ? `<rect class="b" data-i="${i}" x="${X(i)}" y="${30 - h}" width="2" height="${h}" transform="translate(-1 0)"/>` : ''; }).join('') + '<line class="ph" y1="0" y2="40"/>';
  ends.textContent = `${o.unit} a day`;
  endBtn.hidden = false; playBtn.textContent = RM ? 'Step through' : 'Replay';
  walk = 1; paintDay(); url();
  const top = phoneMQ.matches ? hint : $('#tl-tabs');
  scrollTo(0, top.getBoundingClientRect().top + scrollY - 20);
}
function endTrace(quiet) {
  if (!trace) return;
  trace = null; delete root.dataset.tlTrace; root.classList.remove('tl-now');
  $$('[data-s]', wiring).forEach((e) => { e.classList.remove('tr', 'tf', 'cur', 'off'); delete e.dataset.s; });
  $$('.tfx', rack).forEach((e) => e.remove());
  lit.innerHTML = ''; stripSvg.innerHTML = strip0; ends.textContent = ends0; hint.textContent = hint0;
  endBtn.hidden = true; playBtn.textContent = PLAY; inspBody.classList.remove('stepping');
  if (!quiet) select(back, 1);
  paintDay();
}
const hop = (dir) => { const s = D.S[OUTPUTS[trace].key]; let d = day + dir; while (d >= 0 && d < N && !s[d]) d += dir; if (d >= 0 && d < N) { walk = 1; day = d; paintDay(); } };
// Replay walks the path again. Reduced motion: the whole path is already there, so "Step through" points at
// one station at a time instead, output first.
function replay() {
  if (!RM) { walk = 1; return renderTrace(); }
  cur = cur >= last ? 0 : cur + 1;
  inspBody.classList.add('stepping');
  $$('[data-s]', wiring).forEach((e) => e.classList.toggle('cur', +e.dataset.s === cur));
}
endBtn.onclick = () => endTrace();
// phone: tapping an output's row traces it; while a trace is on, its own row ends it and the others stay put
rack.addEventListener('click', (e) => {
  const s = e.target.closest('summary');
  if (!s || !phoneMQ.matches) return;
  const id = s.closest('li').dataset.id, t = Object.keys(OUTPUTS).find((k) => OUTPUTS[k].node === id);
  if (trace) { e.preventDefault(); if (OUTPUTS[trace].node === id) { back = null; endTrace(); } }
  else if (t && sel !== id && D.S[OUTPUTS[t].key]) { e.preventDefault(); startTrace(t); }
});

/* ---------- the tabs ---------- */
const tabs = $$('#tl-tabs a');
function url() {
  const q = new URLSearchParams();
  if (view === 'timeline') q.set('view', view);
  if (sel || (trace && back)) q.set('sel', sel || back);
  if (day < TODAY) q.set('day', iso(day));
  if (trace) q.set('trace', trace);
  history.replaceState(null, '', location.pathname + (q + '' ? '?' + q : ''));
}
function setView(v) {
  if (trace && v !== 'wiring') endTrace();
  view = root.dataset.tlView = v;
  tabs.forEach((a) => { const on = a.dataset.view === v; a.setAttribute('aria-selected', on); a.tabIndex = on ? 0 : -1; });
  url(); arcs(); wires = null;
  if (onPhoneScore() && day < TODAY) toDay(day);
}
$('#tl-tabs').setAttribute('role', 'tablist');
tabs.forEach((a, k) => {
  a.setAttribute('role', 'tab'); a.setAttribute('aria-controls', a.dataset.view);
  $('#' + a.dataset.view).setAttribute('role', 'tabpanel');
  a.addEventListener('click', (e) => { e.preventDefault(); stop(); lock = performance.now() + 300; setView(a.dataset.view); });
  a.addEventListener('keydown', (e) => {
    const to = { ArrowRight: k + 1, ArrowLeft: k - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to == null) { if (e.key === ' ') { e.preventDefault(); a.click(); } return; }
    e.preventDefault(); const b = tabs[(to + tabs.length) % tabs.length]; b.click(); b.focus();
  });
});

/* ---------- small multiples: one hairline through every chart in the group; the caption shows that day ---------- */
let spOn = null;
function unhover() {
  if (!spOn) return;
  $$('.sp', spOn).forEach((f) => { const v = $('.v', f); if (v.dataset.o != null) { v.innerHTML = v.dataset.o; delete v.dataset.o; } const l = $('.hl', f); l && l.classList.remove('on'); });
  spOn = null;
}
function spHover(e) {
  const s = e.target.closest ? e.target.closest('.sp:not(.tape) svg') : null, grp = s && (s.closest('.grp') || s.parentNode);
  if (spOn !== grp) unhover();
  if (!s) return;
  const r = s.getBoundingClientRect(), i = Math.max(0, Math.min(TODAY, Math.floor(((e.clientX - r.left) / r.width) * N)));
  spOn = grp;
  $$('.sp:not(.tape)', grp).forEach((f) => {
    const v = $('.v', f), l = $('.hl', f), k = f.dataset.k, n = D.R[k] ? D.R[k][i] : D.S[k][i];
    if (v.dataset.o == null) v.dataset.o = v.innerHTML;
    v.innerHTML = `${n == null ? 'no data yet' : n}<small>${iso(i)}</small>`;
    l.setAttribute('x1', i * 8 + 4); l.setAttribute('x2', i * 8 + 4); l.classList.add('on');
  });
}
addEventListener('pointermove', spHover); addEventListener('pointerdown', spHover);

/* ---------- pulses: one per real event on the playhead's day, at most 6 a wire; timer wires run back toward the
   homelab. Only from a live feed that isn't stale, and never with reduced motion (DESIGN.md "Live feed"). ---------- */
let wires = null;
const LOOP = 10, pulses = $('#tl-pulses');
function frame(t) {
  let s = '';
  if (view === 'wiring' && !phoneMQ.matches && !root.classList.contains('feed-stale')) {
    wires ||= $$('.w[data-k]', harness).map((p) => {
      const k = p.dataset.k, n = Math.min(6, (D.S[k] || [])[day] || 0);
      return n && !(trace && tLit[k] == null) && !p.classList.contains('unborn') && { p, L: p.getTotalLength(), w: p.classList.contains('watch'), ph: Array.from({ length: n }, (_, j) => ((j + ((k.length * 7) % 10) / 10) / n) % 1) };
    }).filter(Boolean);
    for (const { p, L, w, ph } of wires) {
      const dur = (w ? 5.5 : 3.2) / LOOP;
      if (trace && t < tT + tLit[p.dataset.k] * 700) continue;   // a traced wire pulses once the walk has lit it
      for (const f of ph) {
        const u = (((t / 1000 / LOOP - f) % 1) + 1) % 1;
        if (u > dur) continue;
        const q = p.getPointAtLength((w ? 1 - u / dur : u / dur) * L);
        s += `<circle class="pu${trace ? ' tr' : p.classList.contains('on') ? ' on' : ''}" cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="1.8"/>`;
      }
    }
  }
  pulses.innerHTML = s;
  if (!document.hidden) requestAnimationFrame(frame);
}
const live = D.live && !RM;
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else if (live) requestAnimationFrame(frame); });
let lw = innerWidth;
addEventListener('resize', () => { if (innerWidth !== lw) { lw = innerWidth; trace ? renderTrace() : arcs(); } });

for (let i = 0; i < N; i++) if (iso(i) === params.get('day')) day = i;   // anything else: quietly today
setView(view);
const p0 = params.get('sel');
if (p0 && (liOf(p0) || $(`[data-panel="${p0}"]`, $('#tl-parts')))) select(p0, 1);
paintDay();
if (view === 'wiring') startTrace(params.get('trace'), 1);
if (live) requestAnimationFrame(frame);
document.fonts && document.fonts.ready.then(() => { arcs(); if (phoneMQ.matches && view === 'wiring' && liOf(sel)) into(sel); });
