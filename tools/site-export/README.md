# site-export: the home server's live feed

The homelab runs this every 3 hours. It reads what really ran on the server, reduces it to counts per UTC
day and ok/fail per job, and commits three small JSON files to `src/data/live/` on `main`. The push deploys the
site, and the sky's pulses and status rings show it. The site's side is `src/lib/live.ts` (loader and zod
shapes) and DESIGN.md "Live feed".

Python 3 standard library only (the server has no node and no venv to keep up). This repo is public, so the
code holds **no paths, hosts, unit names or private terms**: they live in a server-only config file.

| File | What |
|---|---|
| `export.py` | Reads the sources, builds the three files, lints them, commits and pushes when due. `--dry-run --out DIR` writes them to a folder, no git |
| `lint.py` | The gate: JSON Schema check, a structural allowlist, and a port of `scripts/check-privacy.mjs` plus the private-term list. Any failure means no commit |
| `live.schema.json` | GENERATED from `src/lib/live.ts` by `npm run build:live-schema`; `npm run build` fails if it's out of date |
| `site-export.service`, `site-export.timer` | User systemd units. Timer: 10 min into each 3-hour UTC slot, `Persistent=true` |

## The contract (`src/data/live/`, written only by the bot)

All dates are UTC `YYYY-MM-DD`. Arrays are dense, one entry per day of a 30-day window ending on `as_of`'s
day, oldest first, so the browser does no date arithmetic.

- `manifest.json`: `schema` (1), `as_of` (the run's 3-hour UTC slot, e.g. `2026-12-23T18:00:00Z`, not when
  anything happened), `stale_after_h` (12), `window` {`start`, `days`}, `feeds` {`edges`, `nodes`} each `{ok}`.
- `edges.json`: one key per `graph.json` edge `from>to`, only auto and timer edges with a real source:
  `{ "what": <fixed label>, "counts": [30 ints] }`.
- `nodes.json`: `clipper` (with `jobs`: Watch, Approvals, Nightly, Upload, Weekly report, each with `status`,
  `last_ok`, `last_fail` and 30 `days` of `ok | fail | none`), `homelab` (`up_days`), `dash`, `backups`.
  `status` is `ok | fail | idle`; `fail` always carries `last_fail`.

| Edge | Counts | Source |
|---|---|---|
| `twitch>clipper` | VODs mined | the clipper's nightly "packet: N VODs" + fast-lane "mining vod" log lines |
| `clipper>shorts` | clips made Gold | "done: N new Gold" log lines |
| `shorts>youtube` | Shorts went public | the upload log: `publish_at`, else the upload time. Counts only, never titles or names |
| `pipeline>waiver`, `waiver>youtube` | videos published | the dashboard's channel file, `posts[].published` |
| `dash>waiver` | stats pulls | distinct pull times in the dashboard's stats history files |
| `dash>clipper` | Shorts stats refreshes | the exporter's ledger: the stats file's last refresh, seen once per run (a floor) |
| `backups>phluu` | desktop backups ok | the exporter's ledger: the desktop backup status (the job that holds the phluu. recordings) |

Job status comes from systemd's own start/finish messages in the journal, plus the clipper's logs: a run
that logged `HH:MM:SS FAILED:` is a failure even though it exited 0 (the nightly catches its own errors).
Before the journal reaches back, the logs alone say which days a job ran and failed.

Nothing else is published: no views, subscribers or followers, no streamer names, titles or URLs, no times
of day (dates and the 3-hour slot only). Workstation-only edges (the pipeline's data sources, receipts) get
nothing: the server can't see them.

## Failure behaviour

- A source that can't be read drops its edge (no pulses), never a guess. A node that can't be read is left
  out. If every edge (or node) fails, that feed is written `ok: false`. The reasons go to the local state file
  only.
- Lint failure: no commit. Push rejected: fetch, reset, rebuild and try once more, then give up.
- After two failed runs in a row, an optional ntfy alert. If the server stops, the site turns "No signal" on
  its own `stale_after_h` after the last feed.

## Commit rules

- The clone is the bot's alone: each run does `git fetch` + `git reset --hard origin/main` first.
- Commit only if the counts or statuses changed, or the last push is `heartbeat_h` (6) hours old.
- Identity `site-export bot` <the account's GitHub noreply address>; author and committer dates are `as_of`
  in `+0000` (never the server's own offset).
- CI (`deploy.yml`, job `guard`) fails a push if a bot commit touches anything outside `src/data/live/`, or a
  human commit touches it, then runs the privacy check over `src/data/` before the build.

## Server setup

Config, `~/.config/site-export/config.json` (mode 0600). Placeholder values; the real file is only on the server:

```json
{
  "tz": "Area/City",
  "window_days": 30,
  "stale_after_h": 12,
  "heartbeat_h": 6,
  "status_url": "http://127.0.0.1:PORT/api/status",
  "paths": {
    "upload_log": "~/path/to/upload_log.csv",
    "clipper_logs": "~/path/to/clipper/logs",
    "waiver_posts": "~/path/to/channel-posts.json",
    "waiver_pulls": ["~/path/to/stats-history-1.jsonl", "~/path/to/stats-history-2.jsonl"],
    "shorts_stats": "~/path/to/shorts-stats.csv",
    "backup_server": "~/path/to/server-backup-status.json",
    "backup_desktop": "~/path/to/desktop-backup-status.json",
    "ledger": "~/apps/site-export/ledger.jsonl",
    "state": "~/.local/state/site-export/last.json",
    "terms": "~/.config/site-export/privacy-terms",
    "schema": "~/apps/site-export/live.schema.json",
    "graph": "~/apps/site-export/graph.json",
    "repo": "~/apps/site-export/portfolio"
  },
  "units": { "Watch": "UNIT.service", "Approvals": "UNIT.service", "Nightly": "UNIT.service",
             "Upload": "UNIT.service", "Weekly report": "UNIT.service" },
  "git": { "remote": "git@SSH-HOST-ALIAS:OWNER/REPO.git", "branch": "main",
           "name": "site-export bot", "email": "ID+USER@users.noreply.github.com" },
  "ntfy": { "url": "https://ntfy.example/TOPIC" }
}
```

`privacy-terms` (0600): the same list as the site's `.privacy-terms.local`, one term per line. The lint refuses
to pass without it. `schema` and `graph` are only used by `--dry-run`; a real run reads `graph.json` from the
clone.

Install (from a checkout of this repo):

```sh
mkdir -p ~/apps/site-export ~/.config/systemd/user
cp tools/site-export/{export.py,lint.py,live.schema.json} src/data/graph.json ~/apps/site-export/
cp tools/site-export/site-export.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload
python3 ~/apps/site-export/export.py --dry-run --out /tmp/site-export   # look at the three files
```

Git: an ed25519 key without a passphrase (`~/.ssh/site_export_deploy`), added to the repo as a **deploy key with write access**, and an
`~/.ssh/config` host alias that uses only that key (`IdentitiesOnly yes`); the config's `git.remote` uses the
alias. Then `systemctl --user enable --now site-export.timer`.

Turning it off: `systemctl --user disable --now site-export.timer`. The site goes "No signal" 12 hours
later and stays honest. To go back to the fallback for good, `src/data/live/` has to go, and the guard blocks
any human commit that touches it: change the guard in the same commit, on purpose.
