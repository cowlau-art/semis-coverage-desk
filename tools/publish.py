#!/usr/bin/env python3
"""Make the public state.json from the private copy the scheduled runs keep.

Usage: python3 tools/publish.py PRIVATE_STATE_JSON

Leaves out the questions, the run log, positions and links to private pages, then runs validate.py. Writes nothing
if a field it doesn't know turns up, if anything still reads as private, or if the file fails validation: new fields
have to be looked at by a person before they are published.
"""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = {"schema", "asof", "updated", "brief", "calls", "names", "calendar", "ideas", "memory_history", "context",
          "watch_tier", "tools", "claims", "daily_calls", "edition"}
LEFT_OUT = {"questions", "runs", "next_runs", "updated_by"}
NAME_FIELDS = {"id", "ticker", "name", "status", "line", "price", "next_event", "open_alert", "thesis",
               "thesis_confirmed", "quarter", "kills", "confirms", "sources", "events", "log"}
PUBLIC_TOOLS = {"Ramp AI Index"}
PRIVATE = re.compile(r"claude\.ai|project doc|project notes|cost basis|shares held|\b(?:my|James's) (?:position|account"
                     r"|holdings|portfolio|options)\b", re.I)


def stop(message):
    sys.exit(f"Not published: {message}")


def edition_line(line, headline):
    """The run's one-line note, without its remarks about picks and about the run itself."""
    kept = [part.strip() for part in re.split(r"[;:]\s", line)
            if not re.search(r"\bpicks?\b|\bedition\b|\bsweep\b|\brun\b|\bcall due\b", part, re.I)]
    kept = "; ".join(kept)
    return kept[:1].upper() + kept[1:] if kept else headline


def make_public(state):
    unknown = state.keys() - PUBLIC - LEFT_OUT
    if unknown:
        stop(f"new fields {sorted(unknown)}")
    public = {key: value for key, value in state.items() if key in PUBLIC}
    public["tools"] = [tool for tool in public["tools"] if tool[0] in PUBLIC_TOOLS]
    for name in public["names"]:
        name.pop("position", None)
        if name.keys() - NAME_FIELDS:
            stop(f"new fields on {name['id']}: {sorted(name.keys() - NAME_FIELDS)}")
    public["edition"]["line"] = edition_line(public["edition"]["line"], public["brief"]["headline"])
    text = json.dumps(public, ensure_ascii=False, indent=1)
    # The private copy talks to its owner. The public one talks about him.
    for pattern, replacement in ((r"\bJordan\b", "James"), (r"\byour\b", "James's"), (r"\bYour\b", "James's"),
                                 (r"\byou\b", "James"), (r"\bYou\b", "James")):
        text = re.sub(pattern, replacement, text)
    found = PRIVATE.search(text)
    if found:
        stop(f'this reads as private: "{text[max(0, found.start() - 60):found.end() + 40]}"')
    return text + "\n"


def main():
    text = make_public(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")))
    with tempfile.NamedTemporaryFile("w", suffix=".json", encoding="utf-8") as draft:
        draft.write(text)
        draft.flush()
        check = subprocess.run([sys.executable, ROOT / "tools/validate.py", draft.name], capture_output=True, text=True)
    if check.returncode:
        stop(check.stdout + check.stderr)
    (ROOT / "state.json").write_text(text, encoding="utf-8")
    print("state.json is ready, as of", json.loads(text)["asof"])


if __name__ == "__main__":
    main()
