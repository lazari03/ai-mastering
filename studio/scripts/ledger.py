#!/usr/bin/env python3
"""Append-only publish ledger: studio/analytics/publish_ledger.jsonl

Guards against double posting when a run fails after uploading.

  ledger.py check  <project_id>                  exit 0 = safe to publish, 3 = already attempted/published
  ledger.py record <project_id> <status> [--container-id X] [--post-id X] [--permalink URL] [--note TEXT]
        status: container_created | publish_requested | published | failed | abandoned
  ledger.py last   [n]                            print the last n entries (default 10)

A project with any container_created/publish_requested/published entry is NOT safe to
re-publish automatically: first check the account's recent media via Composio for a post
whose caption fingerprint (first 80 chars) matches, then record 'published' or 'abandoned'.
"""
import json, sys, datetime as dt
from pathlib import Path

LEDGER = Path(__file__).resolve().parents[1] / "analytics" / "publish_ledger.jsonl"
BLOCKING = {"container_created", "publish_requested", "published"}


def entries():
    if not LEDGER.exists():
        return []
    return [json.loads(l) for l in LEDGER.read_text().splitlines() if l.strip()]


def main(argv):
    if len(argv) < 2:
        print(__doc__); return 2
    cmd = argv[1]
    if cmd == "check":
        pid = argv[2]
        hist = [e for e in entries() if e["project_id"] == pid]
        statuses = {e["status"] for e in hist}
        if hist and hist[-1]["status"] == "abandoned":
            print("safe: previous attempt abandoned"); return 0
        if statuses & BLOCKING:
            print(json.dumps(hist[-1])); print("NOT SAFE: reconcile with Instagram before retrying"); return 3
        print("safe"); return 0
    if cmd == "record":
        pid, status = argv[2], argv[3]
        if status not in BLOCKING | {"failed", "abandoned"}:
            print("bad status"); return 2
        e = {"ts": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "project_id": pid, "status": status}
        rest = argv[4:]
        for i in range(0, len(rest) - 1, 2):
            e[rest[i].lstrip("-").replace("-", "_")] = rest[i + 1]
        LEDGER.parent.mkdir(parents=True, exist_ok=True)
        with LEDGER.open("a") as f:
            f.write(json.dumps(e) + "\n")
        print(json.dumps(e)); return 0
    if cmd == "last":
        n = int(argv[2]) if len(argv) > 2 else 10
        for e in entries()[-n:]:
            print(json.dumps(e))
        return 0
    print(__doc__); return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
