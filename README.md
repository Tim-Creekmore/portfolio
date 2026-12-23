# timothycreekmore.com (MK-II)

Tim Creekmore's site: phluu., The Waiver Lab, and a living map of the machines behind them.

Live: <https://www.timothycreekmore.com/> (GitHub Pages, custom domain via `public/CNAME`).
The MK-I site is tagged `mk1` (git history is the archive).

All UI follows [`DESIGN.md`](DESIGN.md). Project rules for anyone (or any agent) working here are in
[`CLAUDE.md`](CLAUDE.md).

## Stack

- [Astro](https://astro.build/) 5, static output. Plain CSS with custom properties (no Tailwind), inlined
  into each page at build time.
- Three self-hosted fonts in `public/fonts/` (Jura, Hanken Grotesk, Saira Numerals), SIL OFL.
- One script: `src/scripts/sky.js`, the homepage's canvas graph. Everything else is HTML and CSS.
  The page reads the same with JavaScript off; the canvas is `aria-hidden` decoration.
- No third-party requests at runtime (a test enforces it).

## Pages

| URL | Source | Notes |
|---|---|---|
| `/` | `src/pages/index.astro` | The sky: hero, channels, the machines, homelab, receipts, operator |
| `/systems/` | `src/pages/systems/index.astro` | Every unit as a plain list; no sky |
| `/resume/` | `src/pages/resume.astro` | Screen: dark. Print/PDF: black on white, one page |
| `/resume.pdf` | `public/resume.pdf` | Made from `/resume/` by `npm run build:resume` |
| 404 | `src/pages/404.astro` | GitHub Pages serves it for unknown paths |
| `/game/`, `/notes/`, the three notes | `astro.config.mjs` `redirects` | Instant meta refresh to `/` |
| `/portfolio/`, `/game/play/`, `/*.html` stubs | `public/` | Hand-written refresh stubs to `/` |

Stream Clipper's pages stay on `https://tim-creekmore.github.io/stream-clipper/` (its OAuth app points
there), so the footer links to them with absolute URLs.

## Layout

```
src/
  data/site.json        hand-edited: season, the snapshot numbers, channels, units (copy + spec rows)
  data/graph.json       the sky: nodes, edges, focus clusters, statuses, wiring-diagram labels
  lib/schemas.ts        zod shapes for both files
  lib/site.ts           the one door to the data: validates, cross-checks, resolves statuses
  layouts/Layout.astro  html shell
  components/           Head, SkyCanvas, Section, Unit, SpecList, Legend, Tally, ChannelUnit, SiteFooter
  scripts/sky.js        the canvas graph
  styles/tokens.css     DESIGN.md as custom properties
  styles/base.css       fonts, reset, type roles, shared pieces
scripts/
  check-links.mjs       every local link, CSS url(), meta refresh and legacy URL resolves; no relative links
  check-privacy.mjs     nothing private in dist/ or src/data/
  build-resume.mjs      /resume/ -> public/resume.pdf
  build-og-card.mjs     the homepage sky -> public/assets/images/og-sky.png (share card)
  static-server.mjs     tiny static server for dist/
tests/visual/           Playwright: pages (baselines), layout, nojs, motion, smoke, static-server
```

## Updating the numbers (the snapshot)

Every number that changes lives in `src/data/site.json` under `snapshot`. They are a dated snapshot, and the
page says so ("Snapshot 2026-12-16", "numbers are a dated snapshot, not live").

1. Edit `snapshot` together:
   - `date`: the day the numbers were true, ISO (`2026-12-23`).
   - `clipperTests`: Stream Clipper's test count.
   - `calls`: every graded Waiver Lab call, **in the order the calls were made**, `1` = right, `0` = missed.
     Append new calls at the end. The record ("10 / 19"), the caption and the moons in the sky are all
     computed from this list. Never add names.
2. `npm run build`. A value of the wrong shape, an unknown node or a status mismatch fails the build with a
   message naming the field.
3. Regenerate the baselines that show the numbers and look at them before committing:
   `npx playwright test --update-snapshots`, then `npx playwright test` twice.
4. Optional: `npm run build:og` if the hero changed, `npm run build:resume` if the résumé changed, then
   `npm run build` again so `dist/` carries the new files.

## Flipping the season

`"season": "in" | "off"` at the top of `site.json`. Switched by hand, never by date (DESIGN.md).

- `in`: The Waiver Lab and its pipeline show **live** (closed ring, "In season"); the receipts caption says
  "graded so far".
- `off`: both show **off season** (dashed ring, "Off season"); the caption says "Final record."

Statuses written `"season"` in `site.json` and `graph.json` follow this flag; `"live"` and `"build"` don't.
Change the flag, build, regenerate the baselines (step 3 above).

## Commands

| Command | What |
|---|---|
| `npm run build` | `astro build`, then `check:links` and `check:privacy` (CI runs exactly this) |
| `npm run visual` | Playwright suite against `dist/` (serves it on :3000 itself) |
| `npm run build:resume` | Print `/resume/` to `public/resume.pdf`; fails unless fonts load and it's 1 page |
| `npm run build:og` | Render the share card |
| `npm run serve:dist` | Serve `dist/` on :3000 |
| `npm run astro:dev` | Astro dev server |

## Tests

`npm run build:test && npm run visual` (the fallback feed; see "Live feed" below). Full-page baselines are zero-tolerance and Windows-only
(`*-win32.png`, Tim's machine); the sky canvas is masked in them and checked separately in `motion.spec.js`.
Reduced motion is on for the whole suite (`contextOptions`), so the sky draws one still frame.

## Privacy

This repo is public. `scripts/check-privacy.mjs` runs on every build and fails on private IPs, `.ts.net`
names, email addresses, home-directory paths and dollar amounts in `dist/` and `src/data/`. Names of private
projects and people can't be listed here (the list would publish them): they live in a git-ignored
`.privacy-terms.local` (one term per line) on Tim's machine and in the `PRIVACY_TERMS` repository secret for
CI. A match prints only the term's number.

## Deploy

Push to `main` runs `.github/workflows/deploy.yml`: `npm ci`, `npm run build`, upload `dist/` to Pages.
Work goes feature branch → `dev` → `main`.

## Live feed (phase 2)

The home server's exporter (`tools/site-export/`, see its README) pushes `src/data/live/` to `main` every
3 hours as `site-export bot`; that push deploys the site. **Humans never edit `src/data/live/`**: the `guard`
job in `deploy.yml` fails a push where a bot commit touches anything else, or anyone else touches that folder.

- `src/lib/live.ts` loads it (zod shapes + cross-checks). Order: `SITE_DATA=fallback` forces
  `src/data/fallback/`; else valid `live/` wins; invalid `live/` falls back with a build warning; an invalid
  fallback fails the build.
- `src/data/fallback/` is a committed snapshot in the same shape, made by the same exporter (`--dry-run`).
  Refresh it by copying a dry run's three files in.
- The visual suite runs against `npm run build:test` (`SITE_DATA=fallback`), so baselines don't move when the
  feed does; `tests/visual/global-setup.js` refuses a live build. So the test flow is
  `npm run build:test && npm run visual`.
- Change the contract in `src/lib/live.ts`, then `npm run build:live-schema` (regenerates
  `tools/site-export/live.schema.json`; `npm run build` fails if it's stale) and redeploy the exporter.
