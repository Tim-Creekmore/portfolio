#!/usr/bin/env python3
"""Checks the live feed before it can leave the server. Python 3 stdlib only.

Three gates, all must pass or nothing is committed:
  1. Schema: the three files match live.schema.json (generated from the site's zod shapes).
  2. Structure: an allowlist. Every key is one the contract names (edge keys must be graph.json edges), and
     every string is a fixed enum value from the schema or an ISO date / 3-hour slot. Nothing free-form.
  3. Privacy: a port of the site's scripts/check-privacy.mjs patterns, plus the server-only private-term
     list. A match prints the term's number, never the term.

Usage: lint.py DIR --schema live.schema.json --graph graph.json [--terms FILE]
"""
import argparse
import json
import re
import sys
from pathlib import Path

FILES = ("manifest", "edges", "nodes")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
SLOT = re.compile(r"^\d{4}-\d{2}-\d{2}T(00|03|06|09|12|15|18|21):00:00Z$")

PATTERNS = [
    ("private IP (10/8)", re.compile(r"\b10\.\d{1,3}\.\d{1,3}\.\d{1,3}\b")),
    ("private IP (192.168/16)", re.compile(r"\b192\.168\.\d{1,3}\.\d{1,3}\b")),
    ("private IP (172.16/12)", re.compile(r"\b172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}\b")),
    ("Tailscale IP (100.64/10)", re.compile(r"\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b")),
    ("Tailscale name (.ts.net)", re.compile(r"[a-z0-9.-]+\.ts\.net\b", re.I)),
    ("home path (/home/)", re.compile(r"/home/[A-Za-z0-9._-]+")),
    ("home path (C:\\Users)", re.compile(r"\b[A-Za-z]:(?:\\\\?|/)Users(?:\\\\?|/)")),
    ("email address", re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b")),
    ("dollar amount", re.compile(r"\$\s?\d")),
]


class LintError(Exception):
    pass


# ---------- 1. a JSON Schema subset: exactly what zod-to-json-schema emits for live.ts ----------
def _type_ok(t, v):
    return {
        "object": isinstance(v, dict),
        "array": isinstance(v, list),
        "string": isinstance(v, str),
        "boolean": isinstance(v, bool),
        "null": v is None,
        "integer": isinstance(v, int) and not isinstance(v, bool),
        "number": isinstance(v, (int, float)) and not isinstance(v, bool),
    }[t]


def validate(s, v, path, errs):
    known = {"type", "properties", "required", "additionalProperties", "propertyNames", "enum", "const",
             "pattern", "minimum", "maximum", "items", "anyOf", "minItems", "maxItems", "$comment", "$schema"}
    unknown = set(s) - known
    if unknown:
        errs.append(f"{path}: schema uses {sorted(unknown)}, which this checker doesn't know (refusing to guess)")
        return
    if "anyOf" in s:
        if not any(not _collect(sub, v, path) for sub in s["anyOf"]):
            errs.append(f"{path}: matches none of the allowed shapes")
        return
    t = s.get("type")
    if t is not None:
        ts = t if isinstance(t, list) else [t]
        if not any(_type_ok(x, v) for x in ts):
            errs.append(f"{path}: expected {t}")
            return
    if "const" in s and v != s["const"]:
        errs.append(f"{path}: must be {s['const']!r}")
    if "enum" in s and v not in s["enum"]:
        errs.append(f"{path}: not an allowed value")
    if "pattern" in s and isinstance(v, str) and not re.search(s["pattern"], v):
        errs.append(f"{path}: wrong format")
    if "minimum" in s and isinstance(v, (int, float)) and v < s["minimum"]:
        errs.append(f"{path}: below {s['minimum']}")
    if "maximum" in s and isinstance(v, (int, float)) and v > s["maximum"]:
        errs.append(f"{path}: above {s['maximum']}")
    if isinstance(v, list):
        if "minItems" in s and len(v) < s["minItems"]:
            errs.append(f"{path}: fewer than {s['minItems']} items")
        if "maxItems" in s and len(v) > s["maxItems"]:
            errs.append(f"{path}: more than {s['maxItems']} items")
        if "items" in s:
            for i, x in enumerate(v):
                validate(s["items"], x, f"{path}[{i}]", errs)
    if isinstance(v, dict):
        props = s.get("properties", {})
        for k in s.get("required", []):
            if k not in v:
                errs.append(f"{path}: missing {k}")
        for k, x in v.items():
            if "propertyNames" in s:
                validate(s["propertyNames"], k, f"{path} key {k!r}", errs)
            if k in props:
                validate(props[k], x, f"{path}.{k}", errs)
            else:
                ap = s.get("additionalProperties", True)
                if ap is False:
                    errs.append(f"{path}: unexpected key {k!r}")
                elif isinstance(ap, dict):
                    validate(ap, x, f"{path}.{k}", errs)


def _collect(s, v, path):
    errs = []
    validate(s, v, path, errs)
    return errs


# ---------- 2. structural allowlist ----------
def _enums_and_keys(node, enums, keys):
    if isinstance(node, dict):
        for k, v in node.items():
            if k == "enum":
                enums.update(x for x in v if isinstance(x, str))
            elif k == "properties":
                keys.update(v.keys())
            _enums_and_keys(v, enums, keys)
    elif isinstance(node, list):
        for v in node:
            _enums_and_keys(v, enums, keys)


def structure(data, schema, edge_keys):
    enums, keys = set(), set()
    _enums_and_keys(schema, enums, keys)
    node_ids = set(schema["files"]["nodes"]["propertyNames"]["enum"])
    errs = []

    def walk(v, path, key_ok):
        if isinstance(v, dict):
            for k, x in v.items():
                if not key_ok(k):
                    errs.append(f"{path}: key {k!r} is not on the allowlist")
                walk(x, f"{path}.{k}", lambda kk: kk in keys)
        elif isinstance(v, list):
            for i, x in enumerate(v):
                walk(x, f"{path}[{i}]", lambda kk: kk in keys)
        elif isinstance(v, str):
            if not (v in enums or DATE.match(v) or SLOT.match(v)):
                errs.append(f"{path}: a string that isn't an allowed value or a date")
        elif v is None or isinstance(v, (bool, int)):
            pass
        else:
            errs.append(f"{path}: {type(v).__name__} values aren't allowed")

    walk(data["manifest"], "manifest", lambda k: k in keys)
    walk(data["edges"], "edges", lambda k: k in edge_keys)
    walk(data["nodes"], "nodes", lambda k: k in node_ids)
    return errs


# ---------- 3. privacy ----------
def load_terms(path):
    if not path or not Path(path).exists():
        return []
    raw = Path(path).read_text(encoding="utf-8")
    return [t.strip() for t in re.split(r"[\n,]", raw) if t.strip() and not t.strip().startswith("#")]


def privacy(texts, terms):
    errs = []
    term_res = [re.compile(r"(?<![A-Za-z0-9])" + re.escape(t) + r"(?![A-Za-z0-9])", re.I) for t in terms]
    for name, body in texts.items():
        for what, rx in PATTERNS:
            if rx.search(body):
                errs.append(f"{name}.json: {what}")
        for i, rx in enumerate(term_res):
            if rx.search(body):
                errs.append(f"{name}.json: private term #{i + 1}")
    return errs


def lint(data, schema, edge_keys, terms, texts=None):
    """Raises LintError listing every problem. data = {manifest, edges, nodes} as parsed JSON."""
    errs = []
    for f in FILES:
        if f not in data:
            errs.append(f"{f}.json is missing")
        else:
            validate(schema["files"][f], data[f], f, errs)
    if errs:
        raise LintError("\n".join(errs))
    errs += structure(data, schema, edge_keys)
    if texts is None:
        texts = {f: json.dumps(data[f], ensure_ascii=False) for f in FILES}
    errs += privacy(texts, terms)
    if not terms:
        errs.append("no private-term list: refusing to pass without one")
    if errs:
        raise LintError("\n".join(errs))


def graph_edge_keys(graph_path):
    g = json.loads(Path(graph_path).read_text(encoding="utf-8"))
    return {f"{e['from']}>{e['to']}" for e in g["edges"]}


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("dir")
    ap.add_argument("--schema", required=True)
    ap.add_argument("--graph", required=True)
    ap.add_argument("--terms")
    a = ap.parse_args()
    d = Path(a.dir)
    texts = {f: (d / f"{f}.json").read_text(encoding="utf-8") for f in FILES if (d / f"{f}.json").exists()}
    data = {f: json.loads(t) for f, t in texts.items()}
    schema = json.loads(Path(a.schema).read_text(encoding="utf-8"))
    try:
        lint(data, schema, graph_edge_keys(a.graph), load_terms(a.terms), texts)
    except LintError as e:
        print(f"lint: FAIL\n{e}", file=sys.stderr)
        sys.exit(1)
    print(f"lint: ok ({len(texts)} files)")


if __name__ == "__main__":
    main()
