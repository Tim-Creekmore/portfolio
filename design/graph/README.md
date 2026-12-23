# /graph mockups (round 1)

> Decided 2026-12-23: A (The Harness) and C (The Score) were both built, as the Wiring and Timeline views of
> `/telemetry/` (`src/pages/telemetry/`, `src/lib/telemetry.ts`). The rules below are in DESIGN.md under
> "/telemetry". This folder is design history: nothing in it ships.

Three directions for the `/graph` page. Mockups only: nothing here is wired into the Astro site.
Open the built files in a browser: `a-harness.html`, `b-orrery.html`, `c-score.html`.
Rebuild after editing `src/`: `node design/graph/build.mjs`. Add `?stale` to any of them to see "no signal".

| | Idea | Signature move | Phone (390px) |
|---|---|---|---|
| **A · The Harness** | Fixed lanes (input, machine, output, platform), host rails, a pin matrix for parts, a build rail, an inspector. | One selection lights the wire, the pins and the charts at once; the rail rebuilds it day by day. | The rack: the list is the graph. Wires are arcs in the left gutter; tap a row to open it, tap a neighbour to hop. |
| **B · The Orrery** | The homepage sky, explorable. Pick a star and it moves to the centre. | Position starts to mean something: left feeds it, right is what it feeds, below is what it stands on, above is what leans on it. | The sky is a fixed window on top; the camera frames whatever you pick, so no pinch or pan. Text scrolls below. |
| **C · The Score** | Time is the layout. Every counted wire is a line; every day's real events are dots on it. | The playhead follows the pointer and one day's path lights top to bottom. | The page turns sideways: days run down, wires are columns, and scrolling is the scrubber. |

## Data (all real, all already public-safe)

- `src/data/graph.json`: nodes, wires, line styles.
- `src/data/live/`: 30 days of counts per wire, job runs, statuses, the feed's time slot.
- `src/data/receipts.json`: date, kind and hit or miss of each call. No player names here.
- `src/data/site.json`: the sentences and the test count.
- `git-activity.json`: commit counts per UTC day for the four repos already on the site
  (`collect-git.mjs` reads dates only: no subjects, authors, times of day or file names).

Births on the rail come only from that data: a repo's first commit, the first call logged, the first
count in the feed. Sources and parts have no date, so they arrive with their unit and say so.

## What DESIGN.md would need (proposed, not applied)

Under "Other pages":

> ### /graph
> - /graph is the one sub-page that may carry a living graph. It never shows the homepage sky at the same
>   time as page text over it without the scrim, and it keeps every homepage truth rule.
> - Calm at rest: nothing moves except status rings and the pulses of the day under the playhead. The
>   default playhead is today.
> - Pulses on /graph are the real events of the playhead's day, at most 6 a wire, same speeds as the homepage.
> - Charts are small multiples on one shared 36-day axis: 2px pearl bars on a hairline, no fills, no cards,
>   no colour. Solid = ok or hit, hollow = failed or miss, dotted = open. Champagne stays a 1px line: the
>   playhead, the selected wire, the selected ring.
> - A number on a wire is a real count up to the playhead, in Saira, with its unit in micro type.
> - Time: a native range plus Back / Next / Replay buttons. Replay is offered, never forced. Reduced motion:
>   Replay becomes "Step through" and jumps between the dated steps.
> - Phone: no pinch, no pan, no sideways scroll. Rows are at least 52px, buttons 44px.
> - Dates are UTC calendar dates. Never times of day, commit subjects or file names.
