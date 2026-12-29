#!/usr/bin/env python3
"""Validate state.json for the Semis coverage desk before publishing.

Usage: python3 validate.py state.json
Exits 0 and prints "OK" when the file passes; exits 1 and lists every problem otherwise.
Never publish a state.json that fails.
"""
import json, re, sys
from datetime import date

GRADES = {"hard", "company", "forecast", "sellside", "press"}
KINDS = {"fundamental", "flow", "governance", "legal", "insider", "macro", "data"}
STATUS = {"draft", "intact", "watch", "atrisk", "broken"}
KSTATE = {"clear", "watch", "near", "hit", "open"}
VERDICT = {"against", "for", "contested", "early"}
OUTCOME = {"kept", "mixed", "missed", "pending"}
NAMES = ["nvda", "amd", "avgo", "intc", "tsmc", "mu", "skhynix", "samsung"]
TOPICS = {"compute", "memory", "foundry", "macro", "flows"}
ISO = re.compile(r"^\d{4}-\d\d-\d\d$")
SHORTHAND = re.compile(r"\bkill\s*\d\b", re.I)

errs = []
def err(path, msg): errs.append(f"{path}: {msg}")
def maxlen(path, v, n):
    if not isinstance(v, str) or not v.strip(): err(path, "missing text")
    elif len(v) > n: err(path, f"{len(v)} chars, limit {n}; cut it")
def plain(path, v):
    if isinstance(v, str) and SHORTHAND.search(v): err(path, "uses 'kill N' shorthand; write the kill line in words")
def iso(path, v):
    if not isinstance(v, str) or not ISO.match(v): err(path, f"not an ISO date: {v!r}")
    else:
        try: date.fromisoformat(v)
        except ValueError: err(path, f"invalid date {v}")
def srclist(path, v, required=True):
    if not v:
        if required: err(path, "no source")
        return
    for i, x in enumerate(v):
        if not (isinstance(x, list) and len(x) == 2 and x[0]): err(f"{path}[{i}]", "source must be [label, url]")
        elif x[1] and not str(x[1]).startswith(("http://", "https://")): err(f"{path}[{i}]", "url must start with http")

def main(fn):
    s = json.load(open(fn))
    iso("asof", s.get("asof"))
    b = s.get("brief", {})
    maxlen("brief.headline", b.get("headline"), 120); plain("brief.headline", b.get("headline"))
    items = b.get("items", [])
    if not 1 <= len(items) <= 3: err("brief.items", "must hold 1 to 3 items, most important first")
    for i, it in enumerate(items):
        p = f"brief.items[{i}]"
        maxlen(p + ".text", it.get("text"), 280); plain(p + ".text", it.get("text"))
        maxlen(p + ".settles", it.get("settles"), 150)
        if it.get("grade") not in GRADES: err(p + ".grade", "bad grade")
        if it.get("kind") not in KINDS: err(p + ".kind", "bad kind")
        for n in it.get("names", []):
            if n not in NAMES: err(p + ".names", f"unknown name {n}")
        srclist(p + ".src", it.get("src"))
    maxlen("brief.quiet", b.get("quiet"), 220); plain("brief.quiet", b.get("quiet"))

    for i, c in enumerate(s.get("calls", [])):
        p = f"calls[{i}]"
        if c.get("verdict") not in VERDICT: err(p + ".verdict", "bad verdict")
        maxlen(p + ".verdict_line", c.get("verdict_line"), 110)
        maxlen(p + ".settles", c.get("settles"), 110)
        for j, e in enumerate(c.get("evidence", [])):
            q = f"{p}.evidence[{j}]"
            if e.get("side") not in ("for", "against"): err(q, "side must be for or against")
            if e.get("grade") not in GRADES: err(q, "bad grade")
            maxlen(q + ".text", e.get("text"), 140)
        for j, m in enumerate(c.get("meters", [])):
            q = f"{p}.meters[{j}]"
            maxlen(q + ".label", m.get("label"), 40)
            for k in ("now", "line"):
                if not isinstance(m.get(k), (int, float)): err(q + "." + k, "must be a number")
            if m.get("wrong_if") not in ("below", "above"): err(q + ".wrong_if", "must be below or above")
            iso(q + ".asof", m.get("asof"))
            srclist(q + ".src", [m.get("src")] if m.get("src") else None)

    ed = s.get("edition", {})
    iso("edition.date", ed.get("date"))
    if ed.get("kind") not in ("premarket", "sweep", "event", "migration"): err("edition.kind", "bad kind")
    maxlen("edition.line", ed.get("line"), 160); plain("edition.line", ed.get("line"))
    dc = s.get("daily_calls", [])
    seen = set()
    for i, c in enumerate(dc):
        p = f"daily_calls[{i}]"
        if not re.match(r"^[a-z0-9-]{3,40}$", c.get("id", "")): err(p + ".id", "lowercase letters, digits and dashes only")
        if c.get("id") in seen: err(p + ".id", "duplicate id; ids are permanent db keys")
        seen.add(c.get("id"))
        if c.get("topic") not in TOPICS: err(p + ".topic", f"must be one of {sorted(TOPICS)}")
        for k in ("posted", "closes", "resolves"): iso(f"{p}.{k}", c.get(k))
        maxlen(p + ".question", c.get("question"), 160); plain(p + ".question", c.get("question"))
        maxlen(p + ".context", c.get("context"), 160)
        maxlen(p + ".resolves_on", c.get("resolves_on"), 80)
        opts = [o.get("id") for o in c.get("options", [])]
        if len(opts) != 2: err(p + ".options", "exactly two options")
        if c.get("outcome") is not None and c.get("outcome") not in opts: err(p + ".outcome", "must be null or one option id")
        if c.get("outcome") is not None: maxlen(p + ".outcome_note", c.get("outcome_note"), 160)
        srclist(p + ".src", [c.get("src")] if c.get("src") else None)
    if len(dc) > 60: err("daily_calls", "keep the newest 60; resolved ones older than that can go")

    ids = [n.get("id") for n in s.get("names", [])]
    if ids != NAMES: err("names", f"must be exactly {NAMES} in that order")
    for n in s.get("names", []):
        p = f"names.{n.get('id')}"
        if n.get("status") not in STATUS: err(p + ".status", "bad status")
        maxlen(p + ".line", n.get("line"), 90); plain(p + ".line", n.get("line"))
        maxlen(p + ".open_alert", n.get("open_alert") or "x", 90); plain(p + ".open_alert", n.get("open_alert"))
        pr = n.get("price", {})
        for k in ("text", "date", "day", "vs"):
            if not pr.get(k): err(p + ".price." + k, "missing")
        iso(p + ".next_event.date", n.get("next_event", {}).get("date"))
        maxlen(p + ".next_event.text", n.get("next_event", {}).get("text"), 60)
        for j, k in enumerate(n.get("kills", [])):
            if k.get("state") not in KSTATE: err(f"{p}.kills[{j}].state", "bad state")
            maxlen(f"{p}.kills[{j}].note", k.get("note"), 140)
            iso(f"{p}.kills[{j}].since", k.get("since"))
        log = n.get("log", [])
        dates = [l.get("date", "") for l in log]
        if dates != sorted(dates, reverse=True): err(p + ".log", "must be newest first")
        for j, l in enumerate(log):
            q = f"{p}.log[{j}]"
            iso(q + ".date", l.get("date"))
            if l.get("kind") not in KINDS: err(q + ".kind", "bad kind")
            if l.get("grade") not in GRADES: err(q + ".grade", "bad grade")
            maxlen(q + ".what", l.get("what"), 240)
            maxlen(q + ".impact", l.get("impact"), 200); plain(q + ".impact", l.get("impact"))
            srclist(q + ".src", l.get("src"))
        for j, e in enumerate(n.get("events", [])): iso(f"{p}.events[{j}].date", e.get("date"))

    cal = s.get("calendar", [])
    cd = [e.get("date", "") for e in cal]
    if cd != sorted(cd): err("calendar", "must be in date order, earliest first")
    for i, e in enumerate(cal):
        iso(f"calendar[{i}].date", e.get("date"))
        for n in e.get("names", []):
            if n not in NAMES + ["all"]: err(f"calendar[{i}].names", f"unknown {n}")
    for i, r in enumerate(s.get("claims", {}).get("rows", [])):
        if r.get("outcome") not in OUTCOME: err(f"claims.rows[{i}].outcome", "bad outcome")
    runs = s.get("runs", [])  # the public snapshot leaves the run log out
    rd = [r.get("date", "") for r in runs]
    if rd != sorted(rd, reverse=True): err("runs", "must be newest first")
    for i, r in enumerate(runs): iso(f"runs[{i}].date", r.get("date")); maxlen(f"runs[{i}].changed", r.get("changed"), 320)
    if len(runs) > 40: err("runs", "keep the newest 40 runs")
    for n in s.get("names", []):
        if len(n.get("log", [])) > 40: err(f"names.{n['id']}.log", "keep the newest 40 rows; move older ones out")

    if errs:
        print(f"FAILED: {len(errs)} problem(s)"); [print(" -", e) for e in errs]; sys.exit(1)
    print("OK")

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "state.json")
