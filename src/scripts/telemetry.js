// /telemetry. The page is already drawn (src/lib/telemetry.ts); this moves three things over it and nothing
// else: the playhead (one day, shared by both views and the rail), the selection (one unit, shared), and the
// tab. No library. The numbers come from #tl-data, which holds counts per day only.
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
$('.prev', rail).onclick = () => { stop(); toDay(step(-1), 1); };
$('.next', rail).onclick = () => { stop(); toDay(step(1), 1); };
playBtn.onclick = () => {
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
  $$('li[data-id]', rack).forEach((li) => (y[li.dataset.id] = li.offsetTop + 27));
  $('.arcs svg', rack).innerHTML = D.arcs.map(([f, t, s, b]) => {
    const a = y[f], z = y[t], bl = Math.min(36, 8 + 0.3 * Math.abs(z - a) ** 0.82) * 1.33;
    return `<path class="w ${s}${sel && (f === sel || t === sel) ? ' on' : ''}${b > day ? ' unborn' : ''}" d="M46,${a}C${46 - bl},${a} ${46 - bl},${z} 46,${z}"/>`;
  }).join('');
}
document.addEventListener('click', (e) => {
  const h = e.target.closest('[data-hop]'), n = e.target.closest('.nd');
  if (h) {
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
  if (e.key === 'Escape' && sel) select(null);
  if (t.closest('button,summary,a,input')) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { stop(); toDay(day + (e.key === 'ArrowLeft' ? -1 : 1)); }
});
$('#tl-mxd').addEventListener('mouseover', (e) => { const c = e.target.closest('[data-p]'); hc(c && c.dataset.p); });
$('#tl-mxd').addEventListener('mouseleave', () => hc(sel));

/* ---------- the tabs ---------- */
const tabs = $$('#tl-tabs a');
function url() {
  const q = new URLSearchParams();
  if (view === 'timeline') q.set('view', view);
  if (sel) q.set('sel', sel);
  if (day < TODAY) q.set('day', iso(day));
  history.replaceState(null, '', location.pathname + (q + '' ? '?' + q : ''));
}
function setView(v) {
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
      return n && !p.classList.contains('unborn') && { p, L: p.getTotalLength(), w: p.classList.contains('watch'), ph: Array.from({ length: n }, (_, j) => ((j + ((k.length * 7) % 10) / 10) / n) % 1) };
    }).filter(Boolean);
    for (const { p, L, w, ph } of wires) {
      const dur = (w ? 5.5 : 3.2) / LOOP;
      for (const f of ph) {
        const u = (((t / 1000 / LOOP - f) % 1) + 1) % 1;
        if (u > dur) continue;
        const q = p.getPointAtLength((w ? 1 - u / dur : u / dur) * L);
        s += `<circle class="pu${p.classList.contains('on') ? ' on' : ''}" cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="1.8"/>`;
      }
    }
  }
  pulses.innerHTML = s;
  if (!document.hidden) requestAnimationFrame(frame);
}
const live = D.live && !RM;
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else if (live) requestAnimationFrame(frame); });
let lw = innerWidth;
addEventListener('resize', () => { if (innerWidth !== lw) { lw = innerWidth; arcs(); } });

for (let i = 0; i < N; i++) if (iso(i) === params.get('day')) day = i;   // anything else: quietly today
setView(view);
const p0 = params.get('sel');
if (p0 && (liOf(p0) || $(`[data-panel="${p0}"]`, $('#tl-parts')))) select(p0, 1);
paintDay();
if (live) requestAnimationFrame(frame);
document.fonts && document.fonts.ready.then(() => { arcs(); if (phoneMQ.matches && view === 'wiring' && liOf(sel)) into(sel); });
