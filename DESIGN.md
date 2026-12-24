# Design

Every screen follows this file. If something isn't covered, ask; then add the answer here.
Approved by: Tim, 2026-12-23. Direction: **Constellation (round 3, #2) + Gallery's calm black (#1) + the
wiring-diagram morph, champagne accent.** Reference build: branch `design/r4-mix` in the
`tim-creekmore.github.io` repo, viewed with `?accent=champagne` (that accent becomes the only one).

## Brief

- **For:** people who saw a phluu. episode or a Waiver Lab call and tapped through to see who makes it. Mostly
  on a phone, from YouTube or TikTok, staying about 20 seconds. Second audience: anyone curious how the machines
  work.
- **Should feel like:** looking up at a clear night sky where the stars are Tim's real system. Quiet, black and
  expensive (go.arch's restraint), and every light means something: the node that glows is the thing you're
  reading about, the wire that pulses really runs by itself.
- **Never:** the graphite control panel (rejected), grey backgrounds, a template portfolio, crypto/SaaS glow,
  a hacker terminal, a hairball graph, a LinkedIn page. Nothing decorative that isn't true.
- **Pitch:** "I make some of it by hand. The rest runs on machines I built."
- **References:** go.arch architecture template (mood only); research and mockups in the
  `.research/` folder of the `tim-creekmore.github.io` repo (private, never commit here).

## Type

| Role | Font | Weight | Source and licence |
|---|---|---|---|
| Display, labels | Jura | 300, 500 | Google Fonts, self-hosted woff2 (latin), SIL OFL |
| Body | Hanken Grotesk | 400 (300–600 variable file) | Google Fonts, self-hosted woff2 (latin), SIL OFL |
| Numerals | Saira, digits only, as "Saira Numerals" | 300 (wght 220 cut) and 400 (wght 300 cut) | Google Fonts, subset to U+0030–0039, self-hosted, SIL OFL |

"Saira Numerals" is listed before Jura in the display stack with `unicode-range: U+30-39`, so every digit,
including on the canvas, has a plain zero (Jura's zero is dotted). Fallbacks: `"Segoe UI", sans-serif`.
`font-display: swap`. No other fonts.

Scale (desktop / phone ≤ 860px):

| Token | Size | Line height | Tracking | Font | Use |
|---|---|---|---|---|---|
| display | clamp(3rem, 5.2vw, 5.2rem) / 2.15rem | 1 | -0.008em / 0 | Jura 300 | name (h1), once |
| numeral | clamp(8rem, 13.5vw, 13.5rem) / 40vw | 0.8 | -0.02em | Saira Numerals 300 | the receipts tally only |
| h3 | clamp(2rem, 2.9vw, 2.8rem) / 2rem | 1.06 | -0.003em | Jura 300 | channel and machine names |
| pitch | 1.1875rem / 1.0625rem | 1.5 / 1.45 | 0 | Hanken 400 | the one line under the name |
| statement | clamp(1.35rem, 1.75vw, 1.7rem) / 1.3rem | 1.4 | 0 | Jura 300 | operator note |
| body | 1.0625rem (17px) both | 1.6 | 0 | Hanken 400 | all paragraphs |
| value | 1rem | 1.5rem | 0.02em | Jura 400 | spec values (dd) |
| link | 0.8125rem | 1.2 | 0.2em, uppercase | Jura 500 | Watch links |
| label (h2) | 0.75rem | 1 | 0.46em / 0.38em, uppercase | Jura 500 | section labels "01 Channels" |
| micro | 0.6875rem | 1.5–1.8 | 0.24–0.28em, uppercase | Jura 500 | dt, legend, readout, stamps |
| canvas label | 13px name / 10px kind | — | kind 0.2em uppercase | Jura 500 | graph node labels |

Body text never below 16px on phones (it is 17px).

## Colour

True black only. One accent family: champagne.

| Token | Hex | Use |
|---|---|---|
| bg | `#000000` | page, canvas, scrim. Never a grey. |
| surface | none | there are no cards or panels |
| ink | `#ECE9E2` (pearl) | headings, values, links, node labels, live dots |
| ink-muted | `#B7B4AD` | body text (9.9:1 on black) |
| ink-faint | `#85837D` | micro labels, kind lines, "/ 19" (5.6:1 on black) |
| line | `rgba(236,233,226,.14)` | hairlines: rail track, footer link underline |
| accent | `#C9A77C` champagne, ramp `#A8865C` → `#C9A77C` → `#F1DDB9` | ONLY: the 1px underline of the two Watch links, the scroll-rail fill, footer link underline on hover, status rings on focused nodes, focused graph edges and their pulses. Never text, never a fill, never a background. |
| status | words, not colours | live = closed ring (+ filled dot in text), building = open ring, off season = dashed ring. No green/red. |

Dark mode: the site is dark only. No light theme.

## Space

Base unit 4px; layout uses rem and viewport units. Steps used: 0.55, 0.8, 1, 1.3, 2.2, 2.4, 3, 3.4, 4.6rem.
Page gutter: 9vw desktop / 1.5rem phone. Text column: min(25rem, 32vw) desktop / 100% phone.
Sections: each at least one screen tall on desktop (100svh), 16vh padding top and bottom, 16vh between
sections. Phone: 5.5rem top and bottom, no extra gap.
Scrim: the left 24% of the screen is solid black on desktop, fading to transparent by 46%, so text never sits
on the graph. On phone the graph is a fixed window across the top 34svh and text scrolls below it.

## Shape

- Radius: 0 everywhere except circles (nodes, rings, status dots).
- Borders: 1px only. Lines are pearl at low alpha or champagne; dashed = by hand, dotted = on a timer, solid =
  runs on its own (the same code in the graph, the legend and any future chart).
- Shadows: none. The only glow is a ring's own halo on the canvas (3.5× line width at 12% alpha).
- Texture: none. The living graph is the only "image".

## Signature element

**The living system graph.** A canvas behind the page draws Tim's real system (35 publishable nodes: channels,
machines, hosts, tools, sources, parts; edges typed auto / hand / watch / host / uses / planned) in slow 3D drift
on true black.

- **Camera follows the reader.** Each section has a focus cluster (whole system, channels, wiring, Stream
  Clipper, Waiver Lab pipeline, homelab, receipts, end). Scrolling glides the camera to it; only the focused
  cluster gets labels and champagne; a readout bottom right says where the camera is ("03 / 07 Stream Clipper").
- **Calm at rest.** 0.6 s after scrolling stops, everything outside the focus fades to ~15% so black dominates;
  it returns while travelling.
- **The morph.** At "02 The machines – What runs what" the same nodes settle into the flat wiring diagram
  (Homelab → Stream Clipper → Shorts; Workstation → Waiver Lab pipeline → The Waiver Lab; Tim → phluu. by hand;
  voice into the pipeline; dotted homelab timers: stats every 3 h, nightly backup), then loosen back.
- **Receipts as moons.** The graded calls orbit the Receipts ledger node in real call order (hit = filled with
  champagne ring, miss = hollow), marked FIRST CALL and LATEST. Hits/misses only, never player names (those are
  on /receipts only).
- **Truth rules.** Pulses only on wires that really run unattended. A node's ring shows its real status. If the
  data is a snapshot, the page says "Snapshot <date>". Nothing is drawn that isn't true; the graph data is an
  allowlist (never the private projects named in `.privacy-terms.local`, money, private people's names, hostnames).
- **Names (Tim, 2026-12-23).** No private people's names anywhere: league-mates, team owners, chat usernames,
  family. NFL players named in The Waiver Lab's receipts are public athletes and are allowed on /receipts only.
- **Where it doesn't appear:** the graph is the homepage's. Deeper pages may show a small static local graph of
  their own node only, never the full drifting sky. /resume has no canvas.

## Imagery and icons

No photography, no illustration, no icon set. The only glyph is "↗" on outbound links. Graph nodes are
circles: 3px core, ring radius by type. No emoji.

## Motion

- The sky: drift period ~70 s (yaw ±0.11 rad, pitch ±0.045 rad), camera glides between focus clusters with
  ease-in-out; phone runs at 0.55× speed with ~20 nodes.
- Pulses: travel along auto edges; timer edges pulse slower and travel back toward the homelab.
- Status: live rings ping slowly; building rings rotate slowly.
- Links: Watch links widen tracking 0.2em → 0.26em over 0.35s ease on hover/focus. Nothing else animates on
  hover.
- Never: fade-up on sections, parallax, counters rolling, typing text, glitch, starfields, blinking.
- `prefers-reduced-motion`: no drift, no pulses; the camera jumps to each section's settled view on scroll.
- Pause the canvas when the tab is hidden.

## Voice

Two voices that never mix (see `.research/round2/r2-3-voice-and-copy.md`):
- Labels: uppercase, 1–4 words, a fact or a function. "Runs on its own", "By hand", "Snapshot 2026-12-16".
- Human text: first person ("I"), sentence case, plain, under ~15 words a sentence. Never "Tim" in body copy.
- Links say where they go: "Watch phluu. on YouTube ↗", "Watch The Waiver Lab on YouTube ↗", "Résumé".
- Stale/empty line: "Snapshot 2026-12-16 · not live." Off season: "Off season · final record."
- Never claim what isn't true yet (no "every Friday" before episodes exist).

## Page rules (this is a content site, not an app)

- Phone order: name + pitch, then both channels with Watch links inside the first ~700px at 390px wide.
- Numbers: Saira numerals; dates ISO `2026-12-16`; record as "10 / 19".
- Spec lists: two-column `dl`, label column 8.5rem (7rem phone).
- Focus ring: 1px solid pearl, 6px offset.
- No sideways scroll at 320, 360, 390 or 1440px.
- Works without JS: all text and numbers are in the HTML; the canvas is decoration (`aria-hidden`).

## Other pages (decided 2026-12-23, Claude's call with Tim's OK)

- /resume, /receipts, /systems and 404: same type, colour, space and voice; no moving sky. Where it helps, a small
  static local graph of that page's node and its direct links (SVG, champagne focus, pearl at low alpha for the
  rest). /resume has no graph.
- Social share image (1200×630 PNG): a still frame of the sky on black with "Tim Creekmore" in Jura 300 pearl and
  the pitch in Hanken; champagne only on the focused wires.
- Off season: switched by hand (a single flag in the site data, `season: "in" | "off"`), never by date.
- Internal "more" links inside a section ("See every call" on the homepage and /systems): the footer link style
  (Jura 500 0.75rem uppercase, pearl text, `line` underline, champagne underline on hover). No arrow: "↗" is
  for outbound links only. The two Watch links stay the only `.go` links.

### /receipts (decided 2026-12-23)

- Order: header, 01 Record (the tally numeral, the record in words with the hit rate, a SNAPSHOT stamp with the
  data's date and week, the record by kind of call), 02 Open, 03 Graded. Open calls come first because the newest
  calls are the ones a visitor just watched, and their dates prove they were made before the games. Graded calls
  are in call order, the same order as the moons. Every miss is shown.
- A call is a row in an `ol`, never a table. Rows are separated by 1px `line` hairlines (top of each, bottom of
  the last). Desktop: four columns (date made 6.6rem · player 1fr · call 9.5rem · result 4.2rem), each a value
  line (Jura 400 1rem) over a micro line (MADE / team · position / weeks). Phone (≤ 860px): three lines: player +
  team · position with the result at the right; call + weeks; MADE + date.
- Result marks echo the moons, words always beside them: HIT = solid pearl dot, MISS = hollow 1px pearl ring,
  OPEN = dotted 1px ring in ink-faint (dotted = waiting on a timer, here the games). No green/red, no champagne.
- Calls that never went out in a YouTube video carry a micro "Not on YouTube" mark and count the same.
- Call kinds in plain words: Start, Sit, Pick up (add), Stash, Fake breakout, Pass, each with a one-line "hit if"
  rule in the record. Data comes only from `src/data/receipts.json` (`npm run sync:receipts`, an allowlist).

### /telemetry (decided 2026-12-23)

- /telemetry is the one sub-page that may carry a living graph. It never shows the homepage sky, and it keeps
  every homepage truth rule. It is one system in **two views**: **Wiring** (lanes input → machine → output →
  platform, host rails, a pin matrix for parts, an inspector) and **Timeline** (one row per counted series,
  36 days left to right).
- **The two-tab pattern.** The views are tabs: label type (Jura 500 0.75rem uppercase, numbered 01 / 02 like
  section labels), ink-faint with a `line` underline; the selected tab is pearl with a 1px champagne underline.
  Wiring is the default. Each view has its own link (`?view=timeline`, `#timeline`). Without JS there are no
  tabs: both views are on the page, stacked, Wiring first, and the tab links jump to them.
- **One rail, one selection.** A single time rail (sticks to the bottom of the window) and a single selected
  unit serve both views. A day picked in either view is the day in the other; a unit picked in Wiring lights
  its rows in Timeline and back. Switching tabs keeps both. The rail needs JS, so it only shows with it.
- Calm at rest: nothing moves except status rings and the pulses of the day under the playhead. The default
  playhead is the newest day in the feed.
- Pulses are the real events of the playhead's day, at most 6 a wire, same speeds as the homepage, and only
  from a live feed that isn't stale (a fallback build has none, as on the homepage).
- Charts are small multiples on one shared 36-day axis: 2px pearl bars on a hairline, no fills, no cards, no
  colour. Solid = ok or hit, hollow = failed or miss, dotted = open. Champagne stays a 1px line: the playhead,
  the selected wire, the selected ring, the selected tab's underline.
- A number on a wire is a real count up to the playhead, in Saira, with its unit in micro type. A series that
  has no data for a day draws nothing there (never a zero): before the feed window opens, and after the last
  `npm run sync:git` for commits ("Commits counted through <date>").
- **Dot size may carry a count, in Timeline only**: radius grows with the square root of the day's count, with
  a size key ("Dot size = count") beside the legend. Everywhere else a dot is one size.
- **Failures stay**, like the misses on /receipts: a failed job is a hollow pearl ring (around that day's dot
  in Timeline, a hollow bar in the inspector), and the text says FAILED with the date. No red.
- A tool that works on one wire (Takes on the voice wire, the Uploader on the video wire) is drawn on that
  wire, like an inline part on a harness.
- Time: a native range plus Back / Next / Replay buttons. Replay is offered, never forced. Reduced motion:
  Replay becomes "Step through" and jumps between the dated steps.
- Phone: no pinch, no pan, no sideways scroll. Wiring is the rack: the list is the graph, wires are arcs in the
  left gutter, tap a row to open it. Timeline turns sideways: days run down (newest first), series are
  columns, and scrolling is the scrubber. Rows are at least 52px, buttons 44px.
- Screen readers and no-JS readers get the same numbers as text: the rack's rows and panels, the parts tables,
  and "Numbers as a table" under the timeline.
- Dates are UTC calendar dates. Never times of day, commit subjects, authors or file names.
- Live and stale follow "Live feed" below: the same feed line, the same "No signal".

## Not covered yet

(nothing open)

## Live feed (phase 2, decided 2026-12-23)

The home server pushes real data every 3 hours (`src/data/live/`, contract in `tools/site-export/README.md`).
These rules add to "Signature element", "Colour" (status) and "Motion"; nothing above changes.

- **Pulses are real events.** Each wire with counts in `edges.json` replays the last 7 days: one pulse per
  event, at most 6 a day per wire (a busier day draws 6). One loop is the drift cycle, 70 s; each day gets
  10 s, oldest first, so the newest day (the last 24 h) plays last and brighter (older days at 55%). A
  visitor joins 4 days in, so the newest day arrives within ~30 s. Pulses travel 3.2 s on solid wires and
  5.5 s on timer wires (back toward the homelab), and run 0.55× slower on phones like everything else. A wire
  with no counts, or only zeros in the last 7 days, gets **no pulses**: today that includes the
  workstation's wires (the server can't see them) and, when it's quiet, the Shorts wire. Never faked.
- **Fallback builds have no pulses.** A build from `src/data/fallback/` (no feed, or `SITE_DATA=fallback`)
  keeps its dated statuses but draws no pulses: a snapshot can't vouch that a wire runs now.
- **Status rings, champagne only, no red or green:**
  - ok = the closed ring + the slow ping (as "live" above).
  - building = the open ring that turns slowly (unchanged).
  - **failed** = the closed ring with one small gap at the top (about 0.4 rad either side), standing still,
    no ping. The kind line and the page text say "FAILED" and the date: "Machine · failed 2026-12-22",
    "Failed 2026-12-22". In text the dot is a hairline ring with the same gap; the legend adds "broken ring:
    failed".
  - idle = the closed ring, no ping ("Idle · last ok <date>").
  - **no signal** (stale): when the feed's `as_of` is more than `stale_after_h` (12) hours behind the
    visitor's clock, every status ring dims to a hollow pearl hairline (about 30%), no ping, no spin, and all
    pulses stop. Nodes the feed covers say "no signal" in the sky and "No signal" in the page text.
- **The feed line**, under the legend in "02 The machines", micro-label style: "Live · as of 2026-12-23
  18:00 UTC" (the feed's 3-hour slot, never the build's clock), "No signal · last 2026-12-23 18:00 UTC" when
  stale, "Snapshot 2026-12-23 · not live" from the fallback. The stale check is a few lines of inline JS
  that re-checks every 10 minutes; without JS the line keeps its build-time words.
- **Status words in the page** (homepage units, /systems): dated, so they stay true on a snapshot: "Last ok
  2026-12-23", "Up 5 days · 2026-12-23", "Failed 2026-12-22", "Idle · last ok 2026-12-20".
- Reduced motion: no pulses (as before); rings and words follow the same states, drawn still.

## TRACE (decided 2026-12-23)

Tap something the system produced and the path that made it lights up **backwards**: what made it, what that
ran on, on which real day, with that day's real counts. These rules add to "/receipts", "/telemetry", "Motion"
and "Live feed"; nothing above changes. One model serves both places (`src/lib/trace.ts`).

- **Two places, no third.** The Thread on /receipts and Backtrace on /telemetry (Wiring). The homepage sky
  does not show past days.
- **The path lights backward, pulses travel forward.** The light walks from the output toward its sources,
  one wire at a time (solid wires are drawn from the output's end; dashed and dotted wires fade in, so the
  line code stays readable). Pulses never run backward: a pulse is a real event that flowed, so on a lit wire
  it still travels in the direction of flow (timer wires back toward the homelab, as everywhere), one per
  real event of the traced day, at most 6 a wire, and only from a live feed that isn't stale.
- **Champagne is the path, as 1px lines and rings only.** Everything off the path fades to about 15%. A
  wire on the path that nothing went down that day is lit faint (about 40%) and has no pulse.
- **Only what is known.** Counts and UTC dates the site already publishes. A fact with no data for that day
  is left out, never shown as zero. A unit that hadn't arrived by that day is not on the path. Nothing says
  which video carried a call or the day a call was graded (the data has neither): the words are "Graded
  through week N", "Ledger of <date>", "Went out on YouTube" / "Not on YouTube". The workstation's steps say
  "Not on the live feed".
- **Failures stay.** A traced day on which a job failed shows the broken ring (champagne, standing still) on
  that machine and the word FAILED beside the job's name and in the rail's sentence. No red.
- **Backtrace (/telemetry, Wiring).** A mode of the one rail and the one selection, not a third view. Three
  things can be traced: Shorts, a Waiver Lab video, a day's calls (counts only; no player names here). The
  playhead is the traced day; Back / Next go between days the output came out; the rail's strip shows that
  output's days; the inspector lists the path as numbered steps. "End trace" or Esc puts the selection and
  the rail back as they were; the playhead stays on the day. The link carries it: `&trace=shorts` beside
  `view`, `sel` and `day`.
- **Backtrace on a phone.** Tapping an output's row folds the rack down to the path's rows, each with its
  facts; the arcs in the gutter light; read up = back. The rail is Back / Next / End trace, 44px each.
- **The Thread (/receipts).** Every call row opens its own thread: the ledger, the pipeline with that day's
  calls and commits, its sources, the workstation. Read down = back. It is a `<details>` in the HTML, so it
  opens with JavaScript off. On wide screens (1280px and up, with JavaScript) the thread stands in the black
  to the right of the list, joined to the row's result mark by one champagne line, and the other rows fade;
  everywhere else it opens under its row. One thread at a time; the row, Esc or "Close the trace" closes it.
- **Reduced motion.** The whole path is simply there: no walk, no pulses. On /telemetry "Replay" becomes
  "Step through", which points at one station at a time, output first.
