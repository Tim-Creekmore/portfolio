#!/usr/bin/env python3
"""site-export: the home server's live feed for timothycreekmore.com. Python 3 stdlib only.

Reads what really ran on the server (logs, the systemd journal, the status dashboard, backup status
files), reduces it to counts per UTC day and ok/fail per job, and writes three small JSON files:
manifest.json, edges.json and nodes.json (the contract: README.md, src/lib/live.ts).

  export.py --dry-run --out DIR   write the files to DIR; no git
  export.py                       write them into the clone's src/data/live/, lint, commit + push if due

Everything machine-specific (paths, the dashboard URL, unit names, the git remote, the term list) comes
from a server-only config file, never from this code: --config, default ~/.config/site-export/config.json.
"""
import argparse
import csv
import hashlib
import json
import os
import re
import subprocess
import sys
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
import lint  # noqa: E402

UTC = timezone.utc
FILES = lint.FILES
# The five clipper jobs, as the site names them, and how long each may go quiet before it counts as idle.
JOBS = [("Watch", 2), ("Approvals", 1), ("Nightly", 50), ("Upload", 50), ("Weekly report", 8 * 24 + 2)]
# systemd's "job finished" and "job started" journal messages.
MSG_DONE = "39f53479d3a045ac8e11786248231fbf"
MSG_START = "7d4958e842da4a758f6c1cdc7b36dcc5"
# A clipper run that caught its own exception logs "HH:MM:SS FAILED:" and still exits 0.
FAILED_LINE = re.compile(r"^(\d\d):(\d\d):(\d\d) FAILED:")
TIME_LINE = re.compile(r"^(\d\d):(\d\d):(\d\d) ")
PACKET = re.compile(r"^(\d\d):(\d\d):(\d\d) packet: (\d+) VODs")
MINING = re.compile(r"^(\d\d):(\d\d):(\d\d) .*\bmining vod\b")
GOLD = re.compile(r"^(\d\d):(\d\d):(\d\d) done: (\d+) new Gold")


def log(msg):
    print(f"site-export: {msg}", file=sys.stderr)


# ---------------------------------------------------------------- time
def slot_of(now):
    """as_of: now rounded down to the 3-hour UTC slot."""
    return now.astimezone(UTC).replace(hour=now.astimezone(UTC).hour // 3 * 3, minute=0, second=0, microsecond=0)


class Window:
    def __init__(self, as_of, days):
        self.end = as_of.date()
        self.days = [self.end - timedelta(days=days - 1 - i) for i in range(days)]
        self.index = {d: i for i, d in enumerate(self.days)}
        self.start_dt = datetime.combine(self.days[0], datetime.min.time(), UTC)
        self.as_of = as_of

    def counts(self):
        return [0] * len(self.days)

    def add(self, arr, when, n=1):
        """when: aware datetime. Counts only what happened inside the window and not after as_of's day."""
        i = self.index.get(when.astimezone(UTC).date())
        if i is not None:
            arr[i] += n


def iso(d):
    return d.isoformat()


# ---------------------------------------------------------------- sources
class Ctx:
    def __init__(self, cfg, now, dry):
        self.cfg = cfg
        self.p = {k: (Path(os.path.expanduser(v)) if isinstance(v, str) else v) for k, v in cfg["paths"].items()}
        self.tz = ZoneInfo(cfg.get("tz", "UTC"))
        self.now = now
        self.as_of = slot_of(now)
        self.w = Window(self.as_of, int(cfg.get("window_days", 30)))
        self.dry = dry
        self.problems = []   # local only (state file), never published

    def local(self, day, hh, mm, ss):
        return datetime(day.year, day.month, day.day, int(hh), int(mm), int(ss), tzinfo=self.tz)


def clipper_logs(c):
    """[(kind, local_date, path)] for the clipper's nightly and watch logs, named <YYYY-MM-DD>_<kind>.log."""
    out = []
    for f in sorted(c.p["clipper_logs"].glob("*_*.log")):
        m = re.match(r"^(\d{4})-(\d{2})-(\d{2})_(nightly|watch)\.log$", f.name)
        if m:
            day = datetime(int(m[1]), int(m[2]), int(m[3])).date()
            if day >= c.w.days[0] - timedelta(days=1):
                out.append((m[4], day, f))
    return out


def read_lines(path):
    return path.read_text(encoding="utf-8", errors="replace").splitlines()


def edge_twitch_clipper(c):
    """VODs mined: the nightly packet's VOD count plus each fast-lane 'mining vod'."""
    arr = c.w.counts()
    for kind, day, f in clipper_logs(c):
        for line in read_lines(f):
            m = PACKET.match(line)
            if m and kind == "nightly":
                c.w.add(arr, c.local(day, m[1], m[2], m[3]), int(m[4]))
            elif kind == "watch" and MINING.match(line):
                m = MINING.match(line)
                c.w.add(arr, c.local(day, m[1], m[2], m[3]))
    return arr


def edge_clipper_shorts(c):
    """Clips made Gold: every 'done: N new Gold' line, nightly and fast lane."""
    arr = c.w.counts()
    for _kind, day, f in clipper_logs(c):
        for line in read_lines(f):
            m = GOLD.match(line)
            if m:
                c.w.add(arr, c.local(day, m[1], m[2], m[3]), int(m[4]))
    return arr


def edge_shorts_youtube(c):
    """Shorts that went public: publish_at if it has one, else the upload time (local). Counts only, never titles."""
    arr = c.w.counts()
    with c.p["upload_log"].open(encoding="utf-8", newline="") as fh:
        for row in csv.DictReader(fh):
            pub = (row.get("publish_at") or "").strip()
            if pub and pub.lower() != "now":
                when = datetime.fromisoformat(pub)
                if when.tzinfo is None:
                    when = when.replace(tzinfo=c.tz)
            else:
                when = datetime.fromisoformat(row["uploaded_at"].strip()).replace(tzinfo=c.tz)
            if when <= c.now:
                c.w.add(arr, when)
    return arr


def edge_videos_published(c):
    arr = c.w.counts()
    posts = json.loads(c.p["waiver_posts"].read_text(encoding="utf-8"))["posts"]
    for p in posts:
        when = datetime.fromisoformat(p["published"].replace("Z", "+00:00"))
        if when <= c.now:
            c.w.add(arr, when)
    return arr


def edge_stats_pulls(c):
    """The dashboard's channel-stats pulls: distinct pull times (10-minute buckets) across its history files."""
    seen = set()
    for f in c.p["waiver_pulls"]:
        f = Path(os.path.expanduser(f))
        for line in read_lines(f):
            if line.strip():
                at = json.loads(line).get("at")
                if isinstance(at, (int, float)):
                    seen.add(int(at) // 600)
    arr = c.w.counts()
    for b in seen:
        c.w.add(arr, datetime.fromtimestamp(b * 600, UTC))
    return arr


# ---------- the ledger: events the server keeps no history of, recorded by this exporter from its first run
def ledger_read(c):
    f = c.p["ledger"]
    if not f.exists():
        return []
    return [json.loads(l) for l in read_lines(f) if l.strip()]


def ledger_record(c, entries):
    have = {(e["k"], e["t"]) for e in ledger_read(c)}
    new = [e for e in entries if (e["k"], e["t"]) not in have]
    if new:
        c.p["ledger"].parent.mkdir(parents=True, exist_ok=True)
        with c.p["ledger"].open("a", encoding="utf-8") as fh:
            for e in new:
                fh.write(json.dumps(e) + "\n")


def ledger_observe(c):
    """Notes the Shorts stats file's last refresh and the desktop backup's last run. Seen once per run, so a
    refresh that happens and is overwritten between two runs is missed (the count is a floor)."""
    entries = []
    try:
        entries.append({"k": "shorts_stats", "t": int(c.p["shorts_stats"].stat().st_mtime)})
    except OSError as e:
        c.problems.append(f"shorts stats: {type(e).__name__}")
    try:
        d = json.loads(c.p["backup_desktop"].read_text(encoding="utf-8-sig"))
        t = datetime.fromisoformat(d["finished"]).timestamp()
        entries.append({"k": "desktop", "t": int(t), "ok": bool(d.get("ok"))})
    except (OSError, ValueError, KeyError) as e:
        c.problems.append(f"desktop backup: {type(e).__name__}")
    ledger_record(c, entries)


def edge_ledger(c, key, ok_only=False):
    arr = c.w.counts()
    for e in ledger_read(c):
        if e["k"] == key and (not ok_only or e.get("ok")):
            c.w.add(arr, datetime.fromtimestamp(e["t"], UTC))
    return arr


EDGES = [
    ("twitch>clipper", "VODs mined", edge_twitch_clipper),
    ("clipper>shorts", "clips made Gold", edge_clipper_shorts),
    ("shorts>youtube", "Shorts went public", edge_shorts_youtube),
    ("pipeline>waiver", "videos published", edge_videos_published),
    ("waiver>youtube", "videos published", edge_videos_published),
    ("dash>waiver", "stats pulls", edge_stats_pulls),
    ("dash>clipper", "Shorts stats refreshes", lambda c: edge_ledger(c, "shorts_stats")),
    ("backups>phluu", "desktop backups ok", lambda c: edge_ledger(c, "desktop", ok_only=True)),
]


# ---------------------------------------------------------------- nodes
def journal_runs(c, units):
    """{unit: [(start, end, ok)]} from systemd's own start/finish messages, since the window start."""
    args = ["journalctl", "-o", "json", "--no-pager", "--since", c.w.start_dt.strftime("%Y-%m-%d %H:%M:%S UTC"),
            "_PID=1", f"MESSAGE_ID={MSG_DONE}", f"MESSAGE_ID={MSG_START}"] + [f"UNIT={u}" for u in units]
    out = subprocess.run(args, capture_output=True, text=True, timeout=120, check=True).stdout
    runs = {u: [] for u in units}
    open_ = {}
    for line in out.splitlines():
        d = json.loads(line)
        u = d.get("UNIT")
        if u not in runs:
            continue
        t = datetime.fromtimestamp(int(d["__REALTIME_TIMESTAMP"]) / 1e6, UTC)
        if d.get("MESSAGE_ID") == MSG_START:
            open_[u] = t
        elif d.get("MESSAGE_ID") == MSG_DONE:
            res = d.get("JOB_RESULT")
            if res in ("done", "failed", "timeout", "dependency"):
                runs[u].append((open_.pop(u, t), t, res == "done"))
    return runs


def failed_lines(c, kind):
    """Times of 'FAILED:' lines and of any line at all (evidence the job ran) in the clipper's <kind> logs."""
    fails, seen = [], []
    for k, day, f in clipper_logs(c):
        if k != kind:
            continue
        for line in read_lines(f):
            m = TIME_LINE.match(line)
            if not m:
                continue
            t = c.local(day, m[1], m[2], m[3]).astimezone(UTC)
            seen.append(t)
            if FAILED_LINE.match(line):
                fails.append(t)
    return fails, seen


def job_summary(c, name, runs, log_kind, api_state):
    """Per job: day states (ok | fail | none), last ok, last fail, and its status now."""
    days = ["none"] * len(c.w.days)
    events = []   # (time, ok)
    fails, seen = failed_lines(c, log_kind) if log_kind else ([], [])
    for start, end, ok in runs:
        bad = not ok or any(start - timedelta(seconds=5) <= f <= end + timedelta(seconds=60) for f in fails)
        events.append((end, not bad))
    # Before the journal reaches back, the logs are the only record: a log line means it ran, FAILED means it failed.
    first_run = min((s for s, _e, _o in runs), default=None)
    for t in seen:
        if first_run is None or t < first_run:
            events.append((t, True))
    for t in fails:
        if first_run is None or t < first_run:
            events.append((t, False))
    for t, ok in events:
        i = c.w.index.get(t.date())
        if i is None:
            continue
        if not ok:
            days[i] = "fail"
        elif days[i] == "none":
            days[i] = "ok"
    events = [e for e in events if e[0] <= c.now]
    oks = [t for t, ok in events if ok]
    bad = [t for t, ok in events if not ok]
    last_ok = max(oks) if oks else None
    last_fail = max(bad) if bad else None
    quiet_h = dict(JOBS)[name]
    latest = max([t for t, _ in events], default=None)
    if api_state == "failed":
        status, last_fail = "fail", max(filter(None, [last_fail, c.now]))
    elif last_fail and (not last_ok or last_fail > last_ok):
        status = "fail"
    elif latest is None or c.now - latest > timedelta(hours=quiet_h):
        status = "idle"
    else:
        status = "ok"
    return {
        "name": name,
        "status": status,
        "last_ok": iso(last_ok.date()) if last_ok else None,
        "last_fail": iso(last_fail.date()) if last_fail else None,
        "days": days,
    }


def get_api(c):
    try:
        with urllib.request.urlopen(c.cfg["status_url"], timeout=15) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception as e:  # noqa: BLE001 - any failure means the dashboard didn't answer
        c.problems.append(f"status api: {type(e).__name__}")
        return None


def node_clipper(c, api):
    units = c.cfg["units"]
    runs = journal_runs(c, [units[n] for n, _ in JOBS])
    states = {j.get("name"): j.get("state") for j in ((api or {}).get("clipper") or {}).get("jobs", [])}
    logs = {"Watch": "watch", "Nightly": "nightly"}
    jobs = [job_summary(c, n, runs[units[n]], logs.get(n), states.get(n)) for n, _ in JOBS]
    failing = [j for j in jobs if j["status"] == "fail"]
    oks = [j["last_ok"] for j in jobs if j["last_ok"]]
    node = {"status": "fail" if failing else ("ok" if any(j["status"] == "ok" for j in jobs) else "idle"),
            "last_ok": max(oks) if oks else None,
            "last_fail": max(j["last_fail"] for j in failing) if failing else None,
            "jobs": jobs}
    return node


def node_homelab(c):
    up = float(Path("/proc/uptime").read_text().split()[0])
    return {"status": "ok", "up_days": int(up // 86400)}


def node_dash(c, api):
    newest = None
    for f in c.p["waiver_pulls"]:
        for line in read_lines(Path(os.path.expanduser(f))):
            if line.strip():
                at = json.loads(line).get("at")
                if isinstance(at, (int, float)):
                    newest = max(newest or 0, at)
    newest_dt = datetime.fromtimestamp(newest, UTC) if newest else None
    fresh = newest_dt is not None and c.now - newest_dt < timedelta(hours=6)
    ok = api is not None and fresh
    if not fresh:
        c.problems.append("dashboard: newest stats pull is over 6 h old")
    return {"status": "ok" if ok else "fail",
            "last_ok": iso(newest_dt.date()) if newest_dt else None,
            "last_fail": None if ok else iso(c.as_of.date())}


def node_backups(c):
    """The server backup and the desktop backup (the one with the phluu. recordings). Fail if either's latest
    run failed; idle if either hasn't run for over 50 hours."""
    latest = []
    for key in ("backup_server", "backup_desktop"):
        d = json.loads(c.p[key].read_text(encoding="utf-8-sig"))
        latest.append((datetime.fromisoformat(d["finished"]).astimezone(UTC), bool(d.get("ok"))))
    failing = [t for t, ok in latest if not ok]
    ok_dates = [t for t, ok in latest if ok]
    if failing:
        status = "fail"
    elif any(c.now - t > timedelta(hours=50) for t, _ in latest):
        status = "idle"
    else:
        status = "ok"
    return {"status": status,
            "last_ok": iso(min(ok_dates).date()) if len(ok_dates) == 2 else None,
            "last_fail": iso(max(failing).date()) if failing else None}


# ---------------------------------------------------------------- build
def build(c):
    ledger_observe(c)
    edges, nodes = {}, {}
    for key, what, fn in EDGES:
        try:
            edges[key] = {"what": what, "counts": fn(c)}
        except Exception as e:  # noqa: BLE001 - an unreadable source drops its edge, never guesses
            c.problems.append(f"edge {key}: {type(e).__name__}")
    api = get_api(c)
    for key, fn in (("clipper", lambda: node_clipper(c, api)), ("homelab", lambda: node_homelab(c)),
                    ("dash", lambda: node_dash(c, api)), ("backups", lambda: node_backups(c))):
        try:
            nodes[key] = fn()
        except Exception as e:  # noqa: BLE001
            c.problems.append(f"node {key}: {type(e).__name__}")
    manifest = {
        "schema": 1,
        "as_of": c.as_of.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "stale_after_h": int(c.cfg.get("stale_after_h", 12)),
        "window": {"start": iso(c.w.days[0]), "days": len(c.w.days)},
        "feeds": {"edges": {"ok": bool(edges)}, "nodes": {"ok": bool(nodes)}},
    }
    return {"manifest": manifest, "edges": edges, "nodes": nodes}


def dump(obj):
    """Compact, stable, one edge or node per line: diffs stay readable."""
    if not obj:
        return "{}\n"
    if "schema" in obj:
        return json.dumps(obj, separators=(", ", ": ")) + "\n"
    rows = [f"  {json.dumps(k)}: {json.dumps(v, separators=(',', ':'))}" for k, v in obj.items()]
    return "{\n" + ",\n".join(rows) + "\n}\n"


def content_hash(data):
    """What changed, ignoring as_of: the cadence rule commits on a change or a heartbeat."""
    m = dict(data["manifest"])
    m.pop("as_of", None)
    return hashlib.sha256(json.dumps([m, data["edges"], data["nodes"]], sort_keys=True).encode()).hexdigest()


def check(c, data, graph_path):
    schema = json.loads(c.p["schema"].read_text(encoding="utf-8"))
    texts = {f: dump(data[f]) for f in FILES}
    lint.lint(data, schema, lint.graph_edge_keys(graph_path), lint.load_terms(c.p["terms"]), texts)
    return texts


def write(dir_, texts):
    dir_.mkdir(parents=True, exist_ok=True)
    for f, t in texts.items():
        (dir_ / f"{f}.json").write_text(t, encoding="utf-8", newline="\n")


# ---------------------------------------------------------------- git
def git(repo, *args, env=None, check=True):
    return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True, timeout=180,
                          check=check, env={**os.environ, **(env or {})})


def publish(c, state):
    g = c.cfg["git"]
    repo = c.p["repo"]
    if not (repo / ".git").exists():
        subprocess.run(["git", "clone", "--filter=blob:none", "--branch", g.get("branch", "main"), g["remote"], str(repo)],
                       capture_output=True, text=True, timeout=600, check=True)
    git(repo, "config", "user.name", g["name"])
    git(repo, "config", "user.email", g["email"])
    for attempt in (1, 2):
        git(repo, "fetch", "--quiet", "origin", g.get("branch", "main"))
        git(repo, "reset", "--quiet", "--hard", f"origin/{g.get('branch', 'main')}")
        data = build(c)
        texts = check(c, data, repo / "src" / "data" / "graph.json")
        h = content_hash(data)
        last = state.get("pushed_at")
        heartbeat = not last or c.now - datetime.fromisoformat(last) >= timedelta(hours=float(c.cfg.get("heartbeat_h", 6)))
        if h == state.get("pushed_hash") and not heartbeat:
            return "unchanged"
        write(repo / "src" / "data" / "live", texts)
        git(repo, "add", "--", "src/data/live")
        if git(repo, "diff", "--cached", "--quiet", "--", "src/data/live", check=False).returncode == 0:
            return "unchanged"
        stamp = c.as_of.strftime("%Y-%m-%dT%H:%M:%S+0000")   # +0000, never the server's own offset
        env = {"GIT_AUTHOR_DATE": stamp, "GIT_COMMITTER_DATE": stamp, "TZ": "UTC"}
        git(repo, "commit", "--quiet", "-m", f"data(live): feed {data['manifest']['as_of']}", env=env)
        r = git(repo, "push", "--quiet", "origin", f"HEAD:{g.get('branch', 'main')}", check=False)
        if r.returncode == 0:
            state.update(pushed_at=c.now.isoformat(), pushed_hash=h, pushed_as_of=data["manifest"]["as_of"])
            return "pushed"
        log(f"push rejected (attempt {attempt})")
    raise RuntimeError("push rejected twice")


def alert(c, text):
    n = c.cfg.get("ntfy")
    if not n:
        return
    try:
        req = urllib.request.Request(n["url"], data=text.encode(), headers={"Title": "site-export"}, method="POST")
        urllib.request.urlopen(req, timeout=15).close()
    except Exception:  # noqa: BLE001
        pass


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--config", default="~/.config/site-export/config.json")
    ap.add_argument("--dry-run", action="store_true", help="write to --out, no git")
    ap.add_argument("--out", help="folder for --dry-run output")
    ap.add_argument("--now", help="pretend it is this time (ISO with offset), for testing")
    a = ap.parse_args()
    cfg = json.loads(Path(os.path.expanduser(a.config)).read_text(encoding="utf-8"))
    now = datetime.fromisoformat(a.now) if a.now else datetime.now(UTC)
    c = Ctx(cfg, now, a.dry_run)
    state_f = c.p["state"]
    state = json.loads(state_f.read_text()) if state_f.exists() else {}
    try:
        if a.dry_run:
            if not a.out:
                ap.error("--dry-run needs --out")
            data = build(c)
            texts = check(c, data, c.p["graph"])
            write(Path(os.path.expanduser(a.out)), texts)
            result = "dry-run"
        else:
            result = publish(c, state)
        state.update(last_run=now.isoformat(), result=result, problems=c.problems, fails_in_a_row=0)
        log(f"{result}; as_of {c.as_of:%Y-%m-%dT%H:%MZ}; problems: {c.problems or 'none'}")
        code = 0
    except Exception as e:  # noqa: BLE001
        state["fails_in_a_row"] = state.get("fails_in_a_row", 0) + 1
        state.update(last_run=now.isoformat(), result="error", error=f"{type(e).__name__}: {e}"[:500], problems=c.problems)
        log(f"error: {type(e).__name__}: {e}")
        if state["fails_in_a_row"] == 2:
            alert(c, f"site-export failed twice in a row: {type(e).__name__}")
        code = 1
    if not a.dry_run:   # a dry run leaves the real run's state alone
        state_f.parent.mkdir(parents=True, exist_ok=True)
        state_f.write_text(json.dumps(state, indent=2) + "\n")
    sys.exit(code)


if __name__ == "__main__":
    main()
