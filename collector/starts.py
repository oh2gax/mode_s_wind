"""
starts.py — the starts of the service (from 2026-12-31).

One row for each start of MODE-S Wind on this machine: when, how long it had
been down, and what restarted it —

  deploy    update.sh left its mark just before it restarted the service
            (data/archive/deploy_marker: the time, and the version it put in);
  reboot    the machine itself came up in the last minutes;
  upgrade   the system's package upgrade ran just before the stop: Ubuntu's
            automatic upgrade restarts the services that use a library it has
            replaced (needrestart) — the packages are named when the system's
            log of upgrades can be read;
  other     none of these: a restart by hand, or by the system for another
            reason; "not clean" when no state had been saved at the stop.

Why: a start that nobody made looks like a fault of something else on the
pages.  On the morning of 31 Dec 2026 the service was restarted at 06:19 UTC
in the hour of the automatic upgrade; the steady clock of the receiver without
GPS time had to be proven again, and for 51 minutes the MLAT charts showed
"no clock" as if that receiver had failed.

The list is shown on the Maintenance page (the maintenance user only).  The
MLAT clock charts get the times alone and mark them.  One small row is
written per start; the last KEEP are kept.  The rows are also held in RAM, so
that the pages ask no database.
"""

from __future__ import annotations

import logging
import os
import re
import threading
import time

log = logging.getLogger("modes.starts")

KEEP = 200                 # starts kept
DEPLOY_SEC = 300.0         # update.sh's mark is this fresh at the most
REBOOT_SEC = 600.0         # the machine has been up for less than this: a reboot
UPGRADE_BEFORE = 20.0      # s: the stop may come this much before the upgrade's own start line
UPGRADE_AFTER = 240.0      # s: … and this long after its end (needrestart runs when the packages are in)
APT_HISTORY = "/var/log/apt/history.log"
APT_MAX_BYTES = 400_000    # only the end of the log is read

_lock = threading.Lock()
_rows: list = []           # oldest first: {"ts", "stop", "kind", "info"}


def ensure_table(db) -> None:
    db.execute("""CREATE TABLE IF NOT EXISTS service_starts (
                      ts   REAL PRIMARY KEY,      -- the start (Unix s)
                      stop REAL,                  -- the clean stop before it, or NULL
                      kind TEXT NOT NULL,         -- deploy / reboot / upgrade / other
                      info TEXT)""")              # a few words: the version, the packages, "not clean"


# update.sh's mark: in the folder of the program, beside update.sh's own record (data/archive/update_state.txt)
MARKER = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "archive", "deploy_marker")


def _deploy(now: float):
    """update.sh's mark, if it is fresh: (True, 'version …') else (False, None)."""
    try:
        with open(MARKER, "r", encoding="utf-8") as f:
            parts = f.read(200).split()
        t = float(parts[0])
    except Exception:                                  # noqa: BLE001 — no mark
        return False, None
    if not (-5.0 <= now - t <= DEPLOY_SEC):
        return False, None
    rev = parts[1] if len(parts) > 1 else ""
    return True, ("update.sh" + (" · " + rev[:12] if rev.isalnum() else ""))


def _uptime():
    try:
        with open("/proc/uptime", "r", encoding="ascii") as f:
            return float(f.read().split()[0])
    except Exception:                                  # noqa: BLE001 — not Linux
        return None


def _apt_blocks(path: str | None = None):
    """The last blocks of the system's upgrade log: [(start, end, [package, …]), …]; [] when it cannot be read."""
    path = path or APT_HISTORY
    try:
        with open(path, "rb") as f:
            f.seek(0, os.SEEK_END)
            size = f.tell()
            f.seek(max(0, size - APT_MAX_BYTES))
            txt = f.read().decode("utf-8", "replace")
    except Exception:                                  # noqa: BLE001 — no log, or not ours to read
        return []
    out = []
    for blk in txt.split("\n\n"):
        t0 = t1 = None
        pk: list = []
        for ln in blk.splitlines():
            key, _, val = ln.partition(":")
            val = val.strip()
            try:
                if key == "Start-Date":
                    t0 = time.mktime(time.strptime(" ".join(val.split()), "%Y-%m-%d %H:%M:%S"))
                elif key == "End-Date":
                    t1 = time.mktime(time.strptime(" ".join(val.split()), "%Y-%m-%d %H:%M:%S"))
                elif key in ("Upgrade", "Install"):
                    # "libssl3t64:amd64 (3.0.13-0ubuntu3.4, 3.0.13-0ubuntu3.5), openssl:amd64 (…)"
                    for part in re.sub(r"\([^)]*\)", "", val).split(","):
                        name = part.strip().split(":")[0]
                        if name:
                            pk.append(name)
            except Exception:                          # noqa: BLE001 — a line of another shape
                continue
        if t0 is not None:
            out.append((t0, t1 if t1 is not None else t0, pk))
    return out


def _upgrade(when: float):
    """An upgrade of the system just before `when` (the stop): (True, 'libsqlite3-0, sqlite3') else (False, None).

    The automatic upgrade installs its packages in several steps, a block of the log each, and after each step
    restarts the services that use what it replaced.  The step that restarted us is the one that ENDED last before
    the stop (31 Dec 2026: four steps between 06:18:35 and 06:19:20 UTC; the one with libsqlite3 ended at 06:19:04
    and the service was stopped seconds later) — not just any step of that minute."""
    blocks = _apt_blocks()
    before = [b for b in blocks if b[1] <= when + 10.0 and when - b[1] <= UPGRADE_AFTER]
    pick = max(before, key=lambda b: b[1]) if before else None
    if pick is None:                                   # stopped while a step was still running
        inside = [b for b in blocks if b[0] - UPGRADE_BEFORE <= when <= b[1] + 10.0]
        pick = inside[-1] if inside else None
    if pick is None:
        return False, None
    pk = pick[2]
    names = [p for p in pk if all(c.isalnum() or c in "+-._" for c in p)][:6]
    more = len(pk) - len(names)
    return True, (", ".join(names) + (f" … +{more}" if more > 0 else "")) or None


def classify(now: float, stop):
    """(kind, info) of the start at `now`, after a clean stop at `stop` (None: no state was saved)."""
    ok, info = _deploy(now)
    if ok:
        return "deploy", info
    up = _uptime()
    if up is not None and up < REBOOT_SEC:
        return "reboot", None
    ok, info = _upgrade(stop if stop else now)
    if ok:
        return "upgrade", info
    return "other", (None if stop else "not clean")


def record(db, now: float, stop) -> None:
    """At the start, once: the row of this start; the RAM list is filled from the table."""
    try:
        ensure_table(db)
        kind, info = classify(now, stop)
        db.execute("INSERT OR REPLACE INTO service_starts (ts, stop, kind, info) VALUES (?, ?, ?, ?)",
                   (float(now), float(stop) if stop else None, kind, info))
        db.execute("DELETE FROM service_starts WHERE ts NOT IN (SELECT ts FROM service_starts ORDER BY ts DESC LIMIT ?)", (KEEP,))
        db.commit()
        rows = db.execute("SELECT ts, stop, kind, info FROM service_starts ORDER BY ts").fetchall()
        with _lock:
            _rows[:] = [{"ts": float(r[0]), "stop": (float(r[1]) if r[1] is not None else None), "kind": r[2], "info": r[3]} for r in rows]
        down = f"down {now - stop:.0f} s" if stop else "no clean stop before it"
        log.info("Service start recorded: %s (%s)", kind, down)
    except Exception as exc:                           # noqa: BLE001 — never in the way of the start
        log.warning("Service start not recorded (%s)", exc.__class__.__name__)


def recent(since: float = 0.0) -> list:
    """The starts from `since` on, oldest first (copies)."""
    with _lock:
        return [dict(r) for r in _rows if r["ts"] >= since]


def times(since: float = 0.0) -> list:
    """Only the times — for the pages of users who are not the maintenance user."""
    with _lock:
        return [int(r["ts"]) for r in _rows if r["ts"] >= since]
