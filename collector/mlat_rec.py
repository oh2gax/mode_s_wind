"""
collector/mlat_rec.py — the pair recorder (own multilateration, step 0a; from
2026-11-18).

Two or more receivers with GPS time (Radarcapes) stamp the same reply at their
own antennas.  The difference of the stamps (TDOA) is the raw material of
multilateration: 1 ns = 0.3 m of range difference.  Two receivers give one
TDOA per reply — not a position — but everything needed to measure how well
the clocks agree and to calibrate the sites before a third GPS-timed receiver
exists.  This module only RECORDS; nothing here goes into the weather.

Where the data come from: the merger (collector/multirx.py) keeps the raw
48-bit GPS stamp of every copy of a reply (its float time is good to 0.24 µs
only) and hands a reply heard by two or more GPS-timed receivers to put() when
it is passed on.  put() only appends to a bounded queue; a thread of its own
does the rest, so the weather never waits for the recorder.

What is stored (all under the data folder, none of it in the main database):

  data/mlat_raw/YYYYMMDD_HH.mlr[.gz]   every shared reply of that UTC hour
      a text line  MLR1 {"rx": {bit: id}, "hour": …}  and then per reply
        <d  time (Unix s, the merger's)      B  message bytes (7 / 14)
        B  receivers                          the message
        per receiver: B bit, 6 bytes stamp (big-endian; a Radarcape's GPS
        time: 18 bit second of the UTC day, 30 bit ns; another receiver: its
        counter), B signal
      A closed hour is gzip-compressed.  The folder is capped (MLAT_RAW_MAX_GB,
      default 10): the oldest hours are removed first; nothing is written
      while less than 2 GB of the disk is free.

  data/mlat.db
      mlat_sum   one row per aircraft, receiver pair and 30 s: number of
                 pairs, median TDOA, the signal levels, and for an aircraft
                 with an own ADS-B position its place and the residual
                 (measured − expected TDOA: median and the 16th / 84th
                 percentile, ns).  Kept MLAT_SUM_DAYS (default 90).
      mlat_min   one row per receiver pair and minute: pairs, the residual's
                 median and percentiles, and the counters.
      mlat_meta  the receivers' bits and the averaged site positions.

The residual is a first, rough one: the aircraft's position is its last own
ADS-B position moved on with its ground speed and track to the time of the
reply (at most 3 s), its height the barometric altitude, the sites the
Radarcapes' averaged GPS positions (the GPS antenna, not the 1090 MHz one)
unless MLAT_SITES gives them.  Everything needed to do it better later is in
the raw files.

A receiver without GPS time (an SDR with a free-running counter, e.g. 12 MHz)
is recorded too once its counter is lined up with the main receiver (from the
evening of 2026-11-18): its raw counter value goes into the raw files with
the reply, nothing else — no time difference is computed from it here.  The
files' first line says which bit has which clock ("clock": {bit: "gps" |
"12mhz" | …}).  Whether such a receiver can be lined up well enough to serve
as a rough third station is a question for the stored data.

Also from that evening: each minute's row keeps the GPS-timed receivers' clock
state, their Radarcapes' GPS flags and GPS module temperature and where their
position came from (mlat_min.extra "rx" — none of this is in the raw files);
the expected time difference uses the aircraft's GNSS − barometric height
difference when it has sent one; and public(detail=True) sums up the last 10
minutes pair by pair for the MLAT tab (histogram of the residual, by
direction from the middle of the two sites, by signal level, by reply type,
by aircraft, the newest pairs).  An aircraft without an own ADS-B position is
listed there too, with its address and marked as such (the page is for users
with the MLAT right only).

Not recorded: addresses the system blocks (BLOCKED_ICAO_PREFIXES), replies
whose address cannot be checked (a parity-overlaid reply of an aircraft not
seen before) — those are in the raw files only — pairs further apart than the
distance between the sites allows, and replies that came twice within 5 ms at
one receiver (replies to two interrogators; the merger counts them).

Settings (config_local.py; none is needed):
    MLAT_RECORD = True            # False: no recorder
    MLAT_DIR = None               # the raw folder (default data/mlat_raw)
    MLAT_RAW_MAX_GB = 10
    MLAT_SUM_DAYS = 90
    MLAT_TRK_HOURS = 24         # the replay store of the Own MLAT map (track points every 2 s); 0 = none
    MLAT_SITES = {"MODES-RX-01": (lat, lon, height_m), …}   # the 1090 MHz antennas, when known
                                  # (height above the WGS-84 ellipsoid; left out: the GPS mean's height)
    MLAT_POS_LATENCY = 0.09       # s, the age of a broadcast position when it is sent

From 2026-11-19 (after the first data check): the clock-agreement figures
(minute rows, the windows, the charts of the MLAT tab) use only aircraft that
declare a good position (NACp ≥ 8 and NIC ≥ 7) — at night most replies come
from aircraft without GNSS, whose positions drift by hundreds of ns; the
pairs of the others are counted (`pos_low` in the minute's extra) and their
residuals still go into mlat_sum.  The expected value moves the position on by
0.09 s; an aircraft whose own position is more than 250 ns from the timing over
100 pairs is listed as "does not fit the timing"; the write-ahead log is
written into mlat.db every ten minutes.
"""

from __future__ import annotations

import gzip
import json
import logging
import math
import os
import shutil
import sqlite3
import struct
import threading
import time
from collections import Counter, deque

log = logging.getLogger("modes.mlat")

C_AIR = 299_792_458.0 / 1.0003      # m/s near the ground
BUCKET_SEC = 30
QUEUE_MAX = 200_000
POS_MAX_AGE = 3.0                   # s between the reply and the own ADS-B position
# From 2026-11-19 (the first data check, claude/aws_check_2026-11-19.md):
POS_LATENCY = 0.09                  # s: a broadcast position is this old when it is sent (fitted 0.087 and 0.092 s);
                                    # the aircraft is moved on by it (MLAT_POS_LATENCY)
GOOD_NACP, GOOD_NIC = 8, 7          # the clock-agreement figures use only aircraft that declare at least this
                                    # position quality: an aircraft without GNSS keeps sending a (drifting) position
MISFIT_NS = 250                     # an own position this far from the timing …
MISFIT_MIN = 100                    # … over at least this many pairs in 5 min "does not fit the timing"
CHECKPOINT_SEC = 600                # the database's write-ahead log is written into the file this often,
                                    # so that a plain copy of mlat.db is complete to within ten minutes
TRK_SEG_GAP = 900.0             # s: an aircraft not located for this long starts a new stretch in the replay store
TRK_REQ_SEC = 1800.0            # the longest time one replay request may ask for
TRK_REQ_ROWS = 60000            # … and the most points it gets
FAR_MARGIN_NS = 20_000              # allowed beyond the distance between the sites
FAR_DEFAULT_NS = 500_000            # sites not known yet
MIN_FREE_BYTES = 2 * 1024 ** 3
DAY_NS = 86_400 * 1_000_000_000
A_WGS, E2_WGS = 6378137.0, 6.69437999014e-3

# ── Mode S parity ───────────────────────────────────────────────────────────
_TAB = []
for _i in range(256):
    _c = _i << 16
    for _ in range(8):
        _c = ((_c << 1) ^ 0xFFF409) if _c & 0x800000 else (_c << 1)
    _TAB.append(_c & 0xFFFFFF)


def parity_rest(data: bytes) -> int:
    """The message's parity field XOR the parity computed from its bits: 0 for
    a good DF17 / DF18, the interrogator code for DF11, the address for the
    parity-overlaid replies (DF0 / 4 / 5 / 16 / 20 / 21)."""
    c = 0
    for b in data[:-3]:
        c = ((c << 8) ^ _TAB[((c >> 16) ^ b) & 0xFF]) & 0xFFFFFF
    return c ^ int.from_bytes(data[-3:], "big")


def address(data: bytes):
    """(DF, ICAO address or None, checked): checked = the address is certain
    from the message alone (DF11 / 17 / 18 with good parity)."""
    df = data[0] >> 3
    if df >= 24:
        return 24, None, False
    r = parity_rest(data)
    if df in (17, 18):
        return df, (data[1:4].hex().upper() if r == 0 else None), True
    if df == 11:
        return df, (data[1:4].hex().upper() if r < 0x80 else None), True
    if df in (0, 4, 5, 16, 20, 21):
        return df, f"{r:06X}", False
    return df, None, False


def ecef(lat: float, lon: float, h: float):
    la, lo = math.radians(lat), math.radians(lon)
    s, c = math.sin(la), math.cos(la)
    n = A_WGS / math.sqrt(1.0 - E2_WGS * s * s)
    return ((n + h) * c * math.cos(lo), (n + h) * c * math.sin(lo), (n * (1.0 - E2_WGS) + h) * s)


def _pct(v: list, q: float):
    return v[min(len(v) - 1, int(q * len(v)))]


def _stats(vals: list):
    """(median, 16th, 84th percentile) of the residuals, None without any."""
    if not vals:
        return None, None, None
    v = sorted(vals)
    return _pct(v, 0.5), _pct(v, 0.16), _pct(v, 0.84)


_SNAP = ("adsb_lat", "adsb_lon", "altitude", "groundspeed", "track", "nac_p", "nic")


def _good(nacp, nic) -> bool:
    """The aircraft declares a position good enough to compare clocks with."""
    return (isinstance(nacp, (int, float)) and nacp >= GOOD_NACP
            and isinstance(nic, (int, float)) and nic >= GOOD_NIC)


def _snap(ls: dict) -> dict:
    return {k: ls.get(k) for k in _SNAP}


def _wmed(pairs: list):
    """Weighted median of [(value, weight), …], None without any."""
    pairs = sorted(p for p in pairs if p[1] > 0)
    if not pairs:
        return None
    half, acc = sum(w for _, w in pairs) / 2.0, 0.0
    for v, w in pairs:
        acc += w
        if acc >= half:
            return v
    return pairs[-1][0]


def stamp_ns(ticks: int) -> int:
    """ns of the UTC day of a Radarcape GPS stamp."""
    return (ticks >> 30) * 1_000_000_000 + (ticks & 0x3FFFFFFF)


class Recorder:
    def __init__(self, cfg, rxs: list, live_state: dict, counter_rxs: list = ()) -> None:
        self.cfg = cfg
        self.rxs = {r.bit: r for r in rxs}         # the GPS-timed receivers
        self.crx = {r.bit: r for r in counter_rxs} # counter-clock receivers: raw stamps recorded only
        self.crx_n = Counter()                     # bit → shared replies with its stamp (since the start)
        self.live = live_state
        self.blocked = tuple(p.upper() for p in (getattr(cfg, "BLOCKED_ICAO_PREFIXES", ()) or ()))
        data_dir = os.path.dirname(os.path.abspath(cfg.DB_PATH))
        self.raw_dir = str(getattr(cfg, "MLAT_DIR", None) or os.path.join(data_dir, "mlat_raw"))
        self.db_path = os.path.join(data_dir, "mlat.db")
        self.raw_cap = int(float(getattr(cfg, "MLAT_RAW_MAX_GB", 10)) * 1024 ** 3)
        self.sum_days = float(getattr(cfg, "MLAT_SUM_DAYS", 90))
        # the stored listings of positions that do not fit (the GPS Episodes map's "False positions" layer):
        # from 2026-11-27 kept without limit — some tens of rows a day, about 2 MB a year, and nothing else
        # holds them once the raw hours are gone.  MLAT_MISFIT_DAYS > 0 sets a limit in days (never shorter
        # than the sums); 0, the default, keeps everything.
        _md = float(getattr(cfg, "MLAT_MISFIT_DAYS", 0) or 0)
        self.misfit_days = max(self.sum_days, _md) if _md > 0 else 0.0
        self.trk_hours = max(0.0, float(getattr(cfg, "MLAT_TRK_HOURS", 24)))   # the replay store; 0 = none
        self._seg: dict = {}                       # icao → [t0, t1, n, cs, typ, pos]: the stretch being written
        self.cfg_sites = dict(getattr(cfg, "MLAT_SITES", None) or {})
        self.q: deque = deque()
        self.overflow = 0
        self.started = time.time()
        self.c = Counter()                         # since the start
        self.cmin = Counter()                      # this minute
        self.sites: dict = {}                      # bit → {"src", "xyz", "n"}
        self.site_sum: dict = {}                   # bit → [n, lat, lon, alt] (running mean of the GPS position)
        self.far: dict = {}                        # (a, b) → ns
        self.buckets: dict = {}                    # (icao, a, b) → bucket
        self.bucket_t0 = None
        self.min_t0 = None
        self.min_res: dict = {}                    # (a, b) → [residual, …] this minute (good position quality only)
        self.min_low: Counter = Counter()          # (a, b) → pairs with a position of lower quality this minute
        try:
            self.pos_lat = float(getattr(cfg, "MLAT_POS_LATENCY", POS_LATENCY))
        except (TypeError, ValueError):
            self.pos_lat = POS_LATENCY
        self.min_n: Counter = Counter()            # (a, b) → pairs this minute
        self.minutes: deque = deque(maxlen=8640)   # (t0, a, b, n, n_res, med, lo, hi): 24 h of up to 6 pairs
        self.raw_f = None
        self.raw_hour = None
        self.raw_why = None                        # why nothing is written (None: writing)
        self.raw_info = {"files": 0, "bytes": 0, "cur_at": 0, "oldest": None, "newest": None}
        self.raw_buf = bytearray()
        self.last_group = None
        self.recent: deque = deque(maxlen=150_000)   # the last minutes pair by pair, for the page
        self._detail_cache = (0.0, None)
        self.err = None
        self._lock = threading.Lock()
        self._db = None
        self.fix = None                            # position fixes (collector/mlat_fix.py, from 2026-11-19)
        self._keep_js = None                       # the steady_keep row as last written (from 2027-01-01)
        self._keep_err = False

    # ── from the merger (collector thread) ──────────────────────────────
    def put(self, t: float, hx: str, st: list) -> None:
        if len(self.q) >= QUEUE_MAX:
            self.overflow += 1
            return
        self.q.append((t, hx, tuple(st)))

    # ── the recorder's own thread ───────────────────────────────────────
    def run(self) -> None:
        try:
            os.makedirs(self.raw_dir, exist_ok=True)
            self._open_db()
            self._load()
        except Exception as exc:                   # noqa: BLE001
            self.err = f"not started: {exc}"
            log.error("MLAT recorder not started: %s", exc)
            return
        self._sites()
        self._steady_restore()
        self._raw_scan()
        log.info("MLAT recorder started: %s%s; raw files in %s (cap %.0f GB), summaries in %s",
                 " + ".join(self.rxs[b].id for b in sorted(self.rxs)),
                 (" (raw stamps also of " + ", ".join(self.crx[b].id for b in sorted(self.crx)) + ")") if self.crx else "",
                 self.raw_dir, self.raw_cap / 1024 ** 3, self.db_path)
        last_site = last_scan = last_ckpt = time.time()
        while True:
            time.sleep(1.0)
            try:
                now = time.time()
                self._drain()
                self._flush_raw(now)
                self._close_buckets(now)
                self._close_minute(now)
                if now - last_site >= 60:
                    last_site = now
                    self._sites()
                if now - last_scan >= 600:
                    last_scan = now
                    self._raw_scan()
                    self._prune(now)
                if now - last_ckpt >= CHECKPOINT_SEC:
                    last_ckpt = now
                    self._checkpoint()
                self.err = None
            except Exception as exc:               # noqa: BLE001
                if str(exc) != self.err:
                    log.warning("MLAT recorder: %s", exc)
                self.err = str(exc)

    # ── the database ────────────────────────────────────────────────────
    def _open_db(self) -> None:
        db = self._db = sqlite3.connect(self.db_path, timeout=10, check_same_thread=False)
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("PRAGMA synchronous=NORMAL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS mlat_sum (
                ts INTEGER, icao TEXT, a INTEGER, b INTEGER, n INTEGER, tdoa INTEGER, t_mid REAL,
                sig_a REAL, sig_b REAL, n_res INTEGER, res_med REAL, res_lo REAL, res_hi REAL,
                lat REAL, lon REAL, alt REAL, gs REAL, trk REAL, nacp INTEGER, nic INTEGER, dfs TEXT);
            CREATE INDEX IF NOT EXISTS mlat_sum_ts ON mlat_sum (ts);
            CREATE TABLE IF NOT EXISTS mlat_min (
                ts INTEGER, a INTEGER, b INTEGER, n INTEGER, n_res INTEGER,
                res_med REAL, res_lo REAL, res_hi REAL, extra TEXT, PRIMARY KEY (ts, a, b));
            CREATE TABLE IF NOT EXISTS mlat_meta (k TEXT PRIMARY KEY, v TEXT);
            -- statistics of the position fixes (collector/mlat_fix.py, from 2026-11-19): one JSON
            -- row per minute (kept 2 days) and per hour (kept MLAT_SUM_DAYS, with the accuracy grid)
            CREATE TABLE IF NOT EXISTS mlat_fix_min (ts INTEGER PRIMARY KEY, j TEXT);
            CREATE TABLE IF NOT EXISTS mlat_fix_hour (ts INTEGER PRIMARY KEY, j TEXT);
            -- the 24-hour replay of the Own MLAT map (from 2026-11-20): one point per aircraft every 2 s
            -- (kept MLAT_TRK_HOURS, default 24) and one row per stretch of an aircraft (a gap of 15 min starts a new one)
            CREATE TABLE IF NOT EXISTS mlat_trk (ts REAL, icao TEXT, lat REAL, lon REAL, alt INTEGER, exp INTEGER,
                amb INTEGER, err INTEGER, olat REAL, olon REAL, gs INTEGER, trk INTEGER, sal INTEGER);
            CREATE INDEX IF NOT EXISTS mlat_trk_ts ON mlat_trk (ts);
            CREATE TABLE IF NOT EXISTS mlat_trk_ac (icao TEXT, t0 REAL, t1 REAL, n INTEGER, cs TEXT, typ TEXT, pos INTEGER,
                PRIMARY KEY (icao, t0));
            -- positions that did not fit the GPS-timed receivers' time stamps (from 2026-11-22; the engine's list
            -- lives for an hour only): one row per listing of an aircraft, rewritten while it lasts, kept MLAT_SUM_DAYS
            -- (from 2026-11-27 without limit, unless MLAT_MISFIT_DAYS sets one).
            -- lat0/lon0 first and lat1/lon1 last broadcast position; olat/olon our own fix when there was a good one;
            -- km its distance from the broadcast position then, kmx the largest such distance; max_ns the largest misfit.
            CREATE TABLE IF NOT EXISTS mlat_misfit (icao TEXT, t0 REAL, t1 REAL, n INTEGER, ns REAL, max_ns REAL,
                nacp INTEGER, nic INTEGER, alt INTEGER, cs TEXT, typ TEXT, reg TEXT, lat0 REAL, lon0 REAL, lat1 REAL, lon1 REAL,
                olat REAL, olon REAL, km REAL, kmx REAL, PRIMARY KEY (icao, t0));
            CREATE INDEX IF NOT EXISTS mlat_misfit_t1 ON mlat_misfit (t1);
        """)
        db.commit()

    def _meta(self, k: str, v=None):
        if v is None:
            row = self._db.execute("SELECT v FROM mlat_meta WHERE k = ?", (k,)).fetchone()
            try:
                return json.loads(row[0]) if row else None
            except ValueError:
                return None
        self._db.execute("INSERT OR REPLACE INTO mlat_meta (k, v) VALUES (?, ?)", (k, json.dumps(v)))
        return None

    def _load(self) -> None:
        cut = int(time.time()) - 86400
        for r in self._db.execute("SELECT ts, a, b, n, n_res, res_med, res_lo, res_hi FROM mlat_min "
                                  "WHERE ts >= ? ORDER BY ts", (cut,)):
            self.minutes.append(tuple(r))
        if self.fix is not None:
            try:
                for (j,) in self._db.execute("SELECT j FROM mlat_fix_min WHERE ts >= ? ORDER BY ts", (cut - 3600,)):
                    self.fix.minutes.append(json.loads(j))
                for (j,) in self._db.execute("SELECT j FROM mlat_fix_hour WHERE ts >= ? ORDER BY ts", (cut - 7 * 86400,)):
                    self.fix.hours.append(json.loads(j))
            except Exception as exc:               # noqa: BLE001
                log.debug("MLAT fix statistics not loaded: %s", exc)
        ss = self._meta("site_sum") or {}
        for rx in self.rxs.values():
            v = ss.get(rx.id)
            if isinstance(v, list) and len(v) == 4:
                self.site_sum[rx.bit] = v
        self._meta("rx", {str(b): r.id for b, r in {**self.rxs, **self.crx}.items()})
        self._meta("clock", self._clocks())
        self._db.commit()

    def _prune(self, now: float) -> None:
        cut = int(now - self.sum_days * 86400)
        self._db.execute("DELETE FROM mlat_sum WHERE ts < ?", (cut,))
        self._db.execute("DELETE FROM mlat_min WHERE ts < ?", (cut,))
        self._db.execute("DELETE FROM mlat_fix_hour WHERE ts < ?", (cut,))
        self._db.execute("DELETE FROM mlat_fix_min WHERE ts < ?", (int(now - 2 * 86400),))
        _md = getattr(self, "misfit_days", self.sum_days)
        if _md > 0:                                # 0 = the listings are kept without limit (from 2026-11-27)
            self._db.execute("DELETE FROM mlat_misfit WHERE t1 < ?", (int(now - _md * 86400),))
        cut_t = now - self.trk_hours * 3600.0 - 600.0
        self._db.execute("DELETE FROM mlat_trk WHERE ts < ?", (cut_t,))
        self._db.execute("DELETE FROM mlat_trk_ac WHERE t1 < ?", (cut_t,))
        for k in [k for k, v in self._seg.items() if now - v[1] > 2 * TRK_SEG_GAP]:
            del self._seg[k]
        self._db.commit()

    def _rx_state(self) -> dict:
        """Each GPS-timed receiver now: clock state, its Radarcape's GPS flags
        and GPS module temperature, and where its position comes from — stored
        with every minute (from the evening of 2026-11-18): none of it is in
        the raw files."""
        out = {}
        for bit, rx in self.rxs.items():
            try:
                if rx.main:
                    from collector import radarcape_status
                    rcs = radarcape_status.get()
                else:
                    rcs = rx.rcs
                d = (rcs.data or {}) if rcs is not None else {}
            except Exception:                      # noqa: BLE001
                d = {}
            st = self.sites.get(bit) or {}
            out[rx.id] = {"clock": rx.clock_state, "gps": d.get("gps"), "temp": d.get("temp"),
                          "site": st.get("src"), "site_n": st.get("n")}
        return out

    def _clocks(self) -> dict:
        return {**{str(b): "gps" for b in self.rxs}, **{str(b): r.clock for b, r in self.crx.items()}}

    # ── the sites ───────────────────────────────────────────────────────
    def _gps_pos(self, rx):
        """The Radarcape's own GPS position (lat, lon, height) while its fix
        is good, else None."""
        if rx.main:
            from collector import radarcape_status
            rcs = radarcape_status.get()
        else:
            rcs = rx.rcs
        if rcs is None or rcs.position_problem() is not None:
            return None
        p = (rcs.data or {}).get("position") or {}
        alt = p.get("alt")
        return (float(p["lat"]), float(p["lon"]), float(alt) if isinstance(alt, (int, float)) else None)

    def _sites(self) -> None:
        """Once a minute: each receiver's place.  MLAT_SITES first (the 1090
        MHz antenna), else the running mean of the Radarcape's GPS position
        (one GPS fix wanders by metres; 1 m = 3 ns).  The GPS mean is kept up
        in both cases; an MLAT_SITES entry without a height takes the GPS
        mean's height (from 2026-11-19 — before, it was taken as 0 m, which is
        worse than no entry), and waits for it when there is none yet."""
        changed = False
        for bit, rx in self.rxs.items():
            try:
                p = self._gps_pos(rx)
            except Exception:                      # noqa: BLE001
                p = None
            s = self.site_sum.get(bit)
            if p is not None and p[2] is not None:
                if s is None:
                    s = self.site_sum[bit] = [0, 0.0, 0.0, 0.0]
                n = min(s[0], 10_080)              # a week of minutes, then a slow follower
                s[1] = (s[1] * n + p[0]) / (n + 1)
                s[2] = (s[2] * n + p[1]) / (n + 1)
                s[3] = (s[3] * n + p[2]) / (n + 1)
                s[0] = n + 1
                changed = True
            cs = self.cfg_sites.get(rx.id)
            if cs and len(cs) >= 2:
                try:
                    la, lo = float(cs[0]), float(cs[1])
                    h = float(cs[2]) if len(cs) > 2 and cs[2] is not None else None
                except (TypeError, ValueError):
                    la = None
                if la is not None:
                    src = "config"
                    if h is None:
                        if not (s and s[0] >= 1):
                            continue               # no height yet: no expected value this minute
                        h, src = s[3], "config, GPS height"
                    self.sites[bit] = {"src": src, "xyz": ecef(la, lo, h), "n": None, "ll": (la, lo)}
                    continue
            if s and s[0] >= 1:
                self.sites[bit] = {"src": "gps", "xyz": ecef(s[1], s[2], s[3]), "n": s[0], "ll": (s[1], s[2])}
        if self.fix is not None:
            for bit, s in self.sites.items():
                if bit in self.fix.gps or bit in self.fix.cnt:      # not the receivers MLAT_FIX_RX leaves out
                    self.fix.site[bit] = self.fix.fr.enu_xyz(*s["xyz"])
        bits = sorted(self.rxs)
        for i, a in enumerate(bits):
            for b in bits[i + 1:]:
                sa, sb = self.sites.get(a), self.sites.get(b)
                self.far[(a, b)] = (int(math.dist(sa["xyz"], sb["xyz"]) / C_AIR * 1e9) + FAR_MARGIN_NS
                                    if sa and sb else FAR_DEFAULT_NS)
        if changed:
            self._meta("site_sum", {self.rxs[b].id: v for b, v in self.site_sum.items()})
            self._db.commit()

    # ── the replies ─────────────────────────────────────────────────────
    def _checkpoint(self) -> None:
        """Write the write-ahead log into mlat.db (from 2026-11-19): a copy of
        the file alone used to end at the last automatic checkpoint, hours
        back.  Nothing else reads the database, so it never waits."""
        try:
            self._db.commit()
            self._db.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchall()
        except Exception as exc:                   # noqa: BLE001
            log.debug("MLAT checkpoint: %s", exc)

    def _drain(self) -> None:
        q = self.q
        while q:
            try:
                t, hx, st = q.popleft()
            except IndexError:
                break
            self._one(t, hx, st)

    def _expected(self, ls: dict, t: float, a: int, b: int):
        """(expected TDOA in ns, receiver b − receiver a; lat; lon) from the
        aircraft's own ADS-B position, None without a fresh one or without both
        sites.  The height is the barometric altitude plus the aircraft's own
        GNSS − barometric difference when it has sent one (from the evening of
        2026-11-18; before: the barometric altitude alone).  From 2026-11-19
        the position is also moved on by its own age when sent (POS_LATENCY)."""
        sa, sb = self.sites.get(a), self.sites.get(b)
        if sa is None or sb is None:
            return None
        lat, lon, pts, alt = ls.get("adsb_lat"), ls.get("adsb_lon"), ls.get("last_adsb_pos_ts"), ls.get("altitude")
        if lat is None or lon is None or pts is None or alt is None:
            return None
        dt = t - pts
        if abs(dt) > POS_MAX_AGE:
            return None
        gs, trk = ls.get("groundspeed"), ls.get("track")
        dt += self.pos_lat                         # the position was already this old when it was sent
        if dt and gs is not None and trk is not None:
            d = float(gs) * 0.514444 * dt
            la = math.radians(lat)
            s2 = math.sin(la) ** 2
            w = math.sqrt(1.0 - E2_WGS * s2)
            m_r, n_r = A_WGS * (1.0 - E2_WGS) / w ** 3, A_WGS / w
            tr = math.radians(float(trk))
            lat = lat + math.degrees(d * math.cos(tr) / m_r)
            lon = lon + math.degrees(d * math.sin(tr) / (n_r * math.cos(la)))
        gmb = ls.get("geo_minus_baro")
        h_ft = float(alt) + (float(gmb) if isinstance(gmb, (int, float)) and abs(gmb) < 3000 else 0.0)
        p = ecef(lat, lon, h_ft * 0.3048)
        return (math.dist(p, sb["xyz"]) - math.dist(p, sa["xyz"])) / C_AIR * 1e9, lat, lon

    def _one(self, t: float, hx: str, st: tuple) -> None:
        try:
            data = bytes.fromhex(hx)
        except ValueError:
            return
        if len(data) not in (7, 14):
            return
        df, icao, checked = address(data)
        c = self.cmin
        c["groups"] += 1
        if icao is None:
            c["no_address"] += 1
            return
        if self.blocked and icao.startswith(self.blocked):
            c["blocked"] += 1
            return
        self._raw_add(t, data, st)
        ls = self.live.get(icao) or self.live.get(icao.lower())
        if ls is None:
            # a parity-overlaid reply of an aircraft not seen before cannot be
            # checked (any bit error gives another "address"): raw file only
            c["unknown" if not checked else "new"] += 1
            if not checked:
                return
            ls = {}
        self.last_group = t
        for bit, _, _ in st:
            if bit in self.crx:
                self.crx_n[bit] += 1
        if self.fix is not None:
            # own position fixes from the replies heard by three or more receivers
            try:
                self.fix.feed(t, len(data), icao, st, ls)
            except Exception as exc:               # noqa: BLE001
                self.fix.c["error"] += 1
                log.debug("MLAT fix: %s", exc)
        st = sorted(x for x in st if x[0] in self.rxs)     # time differences: the GPS-timed receivers only
        for i, (a, ta, siga) in enumerate(st):
            for b, tb, sigb in st[i + 1:]:
                d = stamp_ns(tb) - stamp_ns(ta)
                if d > DAY_NS // 2:
                    d -= DAY_NS
                elif d < -DAY_NS // 2:
                    d += DAY_NS
                if abs(d) > self.far.get((a, b), FAR_DEFAULT_NS):
                    c["far"] += 1
                    continue
                ex = self._expected(ls, t, a, b)
                res = d - ex[0] if ex is not None else None
                # for the page: the last minutes pair by pair (direction from the
                # middle of the two sites; has_pos: the aircraft has an own
                # ADS-B position)
                sec = None
                if ex is not None:
                    la, lb = self.sites[a]["ll"], self.sites[b]["ll"]
                    mlat, mlon = (la[0] + lb[0]) / 2, (la[1] + lb[1]) / 2
                    brg = math.degrees(math.atan2((ex[2] - mlon) * math.cos(math.radians(mlat)), ex[1] - mlat)) % 360
                    sec = int(brg // 30)
                pts = ls.get("last_adsb_pos_ts")
                has_pos = pts is not None and abs(t - pts) < 60
                nacp, nic = ls.get("nac_p"), ls.get("nic")
                good = _good(nacp, nic)
                self.recent.append((t, icao, df, d, res, siga or 0, sigb or 0, a, b, sec,
                                    ls.get("altitude"), has_pos, good, nacp, nic))
                self.min_n[(a, b)] += 1
                if res is not None:
                    # the clock-agreement figures: aircraft with a position of declared good quality only
                    if good:
                        self.min_res.setdefault((a, b), []).append(res)
                    else:
                        self.min_low[(a, b)] += 1
                bk = self.buckets.get((icao, a, b))
                if bk is None:
                    bk = self.buckets[(icao, a, b)] = {"n": 0, "td": [], "ts": 0.0, "sa": 0.0, "sb": 0.0,
                                                       "res": [], "dfs": Counter(), "ls": None}
                bk["n"] += 1
                bk["td"].append(d)
                bk["ts"] += t
                bk["sa"] += siga or 0
                bk["sb"] += sigb or 0
                bk["dfs"][df] += 1
                if res is not None:
                    bk["res"].append(res)
                    bk["ls"] = _snap(ls)           # the aircraft at its last pair with a residual
                elif bk["ls"] is None:
                    bk["ls"] = ls

    def _close_buckets(self, now: float) -> None:
        t0 = int(now // BUCKET_SEC) * BUCKET_SEC
        if self.bucket_t0 is None:
            self.bucket_t0 = t0
            return
        if t0 == self.bucket_t0:
            return
        rows = []
        for (icao, a, b), bk in self.buckets.items():
            n = bk["n"]
            td = sorted(bk["td"])
            med, lo, hi = _stats(bk["res"])
            ls = bk["ls"] or {}
            has = bool(bk["res"])
            rows.append((self.bucket_t0, icao, a, b, n, td[len(td) // 2], bk["ts"] / n,
                         round(bk["sa"] / n, 1), round(bk["sb"] / n, 1), len(bk["res"]),
                         None if med is None else round(med, 1), None if lo is None else round(lo, 1),
                         None if hi is None else round(hi, 1),
                         ls.get("adsb_lat") if has else None, ls.get("adsb_lon") if has else None,
                         ls.get("altitude"), ls.get("groundspeed"), ls.get("track"),
                         ls.get("nac_p"), ls.get("nic"),
                         ",".join(f"{k}:{v}" for k, v in sorted(bk["dfs"].items()))))
        self.buckets = {}
        self.bucket_t0 = t0
        if rows:
            self._db.executemany("INSERT INTO mlat_sum VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", rows)
            self._db.commit()
            self.c["rows"] += len(rows)

    def _store_tracks(self) -> None:
        """The replay store (from 2026-11-20): the engine's thinned track points into mlat_trk, and the
        stretch of each aircraft (first and last point, callsign, type) into mlat_trk_ac.  One commit."""
        pts = self.fix.take_replay()
        if not pts or self.trk_hours <= 0:
            return
        if not self._seg:                          # after a start: carry on the stretches that are still open
            cut = pts[0][0] - TRK_SEG_GAP
            for r in self._db.execute("SELECT icao, t0, t1, n, cs, typ, pos FROM mlat_trk_ac WHERE t1 >= ?", (cut,)):
                old = self._seg.get(r[0])
                if old is None or r[2] > old[1]:
                    self._seg[r[0]] = [r[1], r[2], r[3], r[4], r[5], r[6]]
        touched = set()
        for p in pts:
            t, icao = p[0], p[1]
            sg = self._seg.get(icao)
            if sg is None or t - sg[1] > TRK_SEG_GAP:
                sg = self._seg[icao] = [t, t, 0, None, None, 0]
            sg[1] = max(sg[1], t)
            sg[2] += 1
            if p[13]:
                sg[3] = p[13]
            if p[14]:
                sg[4] = p[14]
            if p[15]:
                sg[5] = 1
            touched.add(icao)
        self._db.executemany("INSERT INTO mlat_trk VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", [p[:13] for p in pts])
        self._db.executemany("INSERT OR REPLACE INTO mlat_trk_ac VALUES (?,?,?,?,?,?,?)",
                             [(k, *self._seg[k]) for k in touched])
        self._db.commit()

    def _store_misfits(self, now: float) -> None:
        """The engine's list of positions that do not fit → mlat_misfit, once a minute: the listings that
        changed in the last three minutes (a listing is one aircraft from its first failed check until an
        hour after its last one)."""
        try:
            lst = self.fix.suspects().get("aircraft") or []
        except Exception:                          # the list is a by-product: never in the recorder's way
            return
        rows = []
        for a in lst:
            if now - a.get("t", 0) > 180.0:
                continue
            q = a.get("q") or (None, None)
            b0, b1, own = a.get("bc0") or a.get("bc") or (None, None), a.get("bc") or (None, None), a.get("own_last")
            rows.append((a["icao"], a["t0"], a["t"], a.get("n"), a.get("ns"), a.get("max_ns"), q[0], q[1], a.get("alt"),
                         a.get("cs"), a.get("typ"), a.get("reg"), b0[0], b0[1], b1[0], b1[1],
                         own[0] if own else None, own[1] if own else None, a.get("km") if own else None, a.get("kmx")))
        if rows:
            self._db.executemany("INSERT OR REPLACE INTO mlat_misfit VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", rows)
            self._db.commit()

    def _close_minute(self, now: float) -> None:
        if self.fix is not None:
            # the closed minutes / hours of the fix statistics
            rows = self.fix.take()
            if rows:
                for kind, rec in rows:
                    self._db.execute("INSERT OR REPLACE INTO mlat_fix_%s VALUES (?, ?)" % ("min" if kind == "min" else "hour"),
                                     (rec["t"], json.dumps(rec, separators=(",", ":"))))
                self._db.commit()
            self._store_tracks()
            self._store_misfits(now)
        t0 = int(now // 60) * 60
        if self.min_t0 is None:
            self.min_t0 = t0
            return
        if t0 == self.min_t0:
            return
        cm, self.cmin = self.cmin, Counter()
        cm["overflow"], self.overflow = self.overflow, 0
        ex = {k: v for k, v in cm.items() if v}
        low = sum(self.min_low.values())
        if low:
            ex["pos_low"] = low                    # pairs with a position below GOOD_NACP / GOOD_NIC (not in n_res)
        ex["rx"] = self._rx_state()
        extra = json.dumps(ex)
        with self._lock:
            self.c.update(cm)
            for (a, b), n in self.min_n.items():
                res = self.min_res.get((a, b)) or []
                med, lo, hi = _stats(res)
                row = (self.min_t0, a, b, n, len(res),
                       None if med is None else round(med, 1), None if lo is None else round(lo, 1),
                       None if hi is None else round(hi, 1))
                self.minutes.append(row)
                self._db.execute("INSERT OR REPLACE INTO mlat_min VALUES (?,?,?,?,?,?,?,?,?)", row + (extra,))
        self._steady_save(now)
        self._db.commit()
        self.min_n, self.min_res, self.min_low, self.min_t0 = Counter(), {}, Counter(), t0

    # ── the steady clock kept over a restart (from 2027-01-01) ──────────
    # A restart makes a new engine, and the clock of a counter receiver had to be proven steady again (20 minutes
    # with three reference aircraft; hours at night).  The engine's steady clocks are therefore stored with each
    # minute — row "steady_keep" of mlat_meta, in the minute's own commit, so that a kill or a crash is covered as
    # well as a clean stop — and handed back at the start, before the first reply.  What may be kept, and the
    # waiting for a reference aircraft before a kept level is used: mlat_fix.steady_restore().  An error on
    # either side costs nothing but the keeping: the clock is proven anew.
    def _steady_save(self, now: float) -> None:
        """The row is written when it has changed (once a minute while a level is in use); the caller commits."""
        if self.fix is None:
            return
        try:
            row = self.fix.steady_save(now)
            if row is None:
                return                             # MLAT_STEADY_KEEP = False
            js = json.dumps(row, separators=(",", ":"))
            if js != self._keep_js:
                self._db.execute("INSERT OR REPLACE INTO mlat_meta (k, v) VALUES (?, ?)", ("steady_keep", js))
                self._keep_js = js
        except Exception as exc:                   # noqa: BLE001
            if not self._keep_err:
                self._keep_err = True
                log.warning("MLAT: the steady clock could not be saved for a restart (%s)", exc)

    def _steady_restore(self) -> None:
        if self.fix is None:
            return
        try:
            row = self._meta("steady_keep")
            if row:
                self.fix.steady_restore(row, time.time())
        except Exception as exc:                   # noqa: BLE001
            log.warning("MLAT: the saved steady clock was not read (%s) — it is proven anew", exc)

    # ── the raw files ───────────────────────────────────────────────────
    def _raw_add(self, t: float, data: bytes, st: tuple) -> None:
        buf = self.raw_buf
        buf += struct.pack("<dBB", t, len(data), len(st))
        buf += data
        for bit, ticks, sig in st:
            buf += struct.pack("<B6sB", bit, ticks.to_bytes(6, "big"), (sig or 0) & 0xFF)

    def _flush_raw(self, now: float) -> None:
        hour = int(now // 3600) * 3600
        if self.raw_hour is not None and hour != self.raw_hour:
            self._raw_close()
        if not self.raw_buf:
            return
        if self.raw_f is None:
            try:
                free = shutil.disk_usage(self.raw_dir).free
            except OSError:
                free = None
            if free is not None and free < MIN_FREE_BYTES:
                self.raw_why = "less than 2 GB of the disk is free"
                self.raw_buf = bytearray()
                return
            name = time.strftime("%Y%m%d_%H", time.gmtime(hour)) + ".mlr"
            path = os.path.join(self.raw_dir, name)
            new = not os.path.exists(path)
            self.raw_f = open(path, "ab")
            self.raw_hour = hour
            self.raw_why = None
            if new:
                head = {"rx": {str(b): r.id for b, r in {**self.rxs, **self.crx}.items()},
                        "clock": self._clocks(), "hour": hour}
                self.raw_f.write(b"MLR1 " + json.dumps(head).encode() + b"\n")
                self._raw_scan()
        self.raw_f.write(self.raw_buf)
        self.raw_f.flush()
        self.c["raw_bytes"] += len(self.raw_buf)
        self.raw_buf = bytearray()

    def _raw_close(self) -> None:
        f, self.raw_f, self.raw_hour = self.raw_f, None, None
        if f is None:
            return
        path = f.name
        f.close()
        try:                                       # compress the closed hour
            with open(path, "rb") as src, gzip.open(path + ".gz", "wb", compresslevel=5) as dst:
                shutil.copyfileobj(src, dst, 1 << 20)
            os.remove(path)
        except OSError as exc:
            log.warning("MLAT recorder: %s not compressed: %s", os.path.basename(path), exc)
        self._raw_scan()

    def _raw_scan(self) -> None:
        """The folder's size; over the cap the oldest hours go first.  Hours
        left open by a restart are compressed here."""
        try:
            names = sorted(n for n in os.listdir(self.raw_dir) if n.endswith((".mlr", ".mlr.gz")))
        except OSError:
            return
        cur = os.path.basename(self.raw_f.name) if self.raw_f is not None else None
        this_hour = time.strftime("%Y%m%d_%H", time.gmtime()) + ".mlr"
        files = []
        for n in names:
            p = os.path.join(self.raw_dir, n)
            if n.endswith(".mlr") and n != cur and n != this_hour:
                try:
                    with open(p, "rb") as src, gzip.open(p + ".gz", "wb", compresslevel=5) as dst:
                        shutil.copyfileobj(src, dst, 1 << 20)
                    os.remove(p)
                    p, n = p + ".gz", n + ".gz"
                except OSError:
                    pass
            try:
                files.append((n, os.path.getsize(p)))
            except OSError:
                pass
        files.sort()
        total = sum(s for _, s in files)
        while files and total > self.raw_cap and len(files) > 1:
            n, s = files.pop(0)
            try:
                os.remove(os.path.join(self.raw_dir, n))
                total -= s
                self.c["raw_removed"] += 1
            except OSError:
                break
        cur_at = next((s for n, s in files if n == cur), 0)
        self.raw_info = {"files": len(files), "bytes": total, "cur_at": cur_at,
                         "oldest": files[0][0][:11] if files else None,
                         "newest": files[-1][0][:11] if files else None}

    # ── for the page (web threads) ──────────────────────────────────────
    def _detail(self, now: float) -> dict:
        """The last 10 minutes pair by pair, summed up for the MLAT tab
        (cached 5 s): histogram of the residual, by direction, by signal
        level, by reply type, by aircraft (5 min) and the newest pairs."""
        if now - self._detail_cache[0] < 5 and self._detail_cache[1] is not None:
            return self._detail_cache[1]
        rec = [r for r in list(self.recent) if r[0] >= now - 600]
        # the figures: pairs of aircraft with a position of declared good quality (from 2026-11-19)
        wr = [r for r in rec if r[4] is not None and r[12]]
        n_low = sum(1 for r in rec if r[4] is not None and not r[12])

        def st(vals):
            med, lo, hi = _stats(vals)
            return (None, None) if med is None else (round(med, 1), round((hi - lo) / 2, 1))

        hist = [0] * 34                            # < −400, 32 bins of 25 ns, ≥ 400
        for r in wr:
            hist[min(33, max(0, int((r[4] + 400) // 25) + 1))] += 1
        sect = []
        for k in range(12):
            v = [r[4] for r in wr if r[9] == k]
            sect.append([len(v), st(v)[0] if len(v) >= 20 else None])
        sig = []
        if len(wr) >= 200:
            ws = sorted(min(r[5], r[6]) for r in wr)
            cuts = [ws[len(ws) // 4], ws[len(ws) // 2], ws[3 * len(ws) // 4]]
            for q in range(4):
                v = [r for r in wr if (q == 0 or min(r[5], r[6]) > cuts[q - 1]) and (q == 3 or min(r[5], r[6]) <= cuts[q])]
                if v:
                    m = sorted(min(r[5], r[6]) for r in v)[len(v) // 2]
                    s_ = st([r[4] for r in v])
                    sig.append([round(20 * math.log10(max(m, 1) / 255.0), 1), len(v), s_[0], s_[1], q])
        dfs = {}
        for r in rec:
            dfs.setdefault(r[2], []).append(r[4] if r[12] else None)
        by_df = []
        for df, v in sorted(dfs.items()):
            w = [x for x in v if x is not None]
            s_ = st(w)
            by_df.append([df, len(v), len(w), s_[0], s_[1]])
        ac = {}
        for r in rec:
            if r[0] >= now - 300:
                ac.setdefault(r[1], []).append(r)
        all_s = st([r[4] for r in wr])
        ref = all_s[0] if all_s[0] is not None and len(wr) >= 200 else 0.0
        rows, misfit = [], []
        for icao, v in ac.items():
            w = [x[4] for x in v if x[4] is not None]      # every pair with a position, whatever its quality
            s_ = st(w)
            last = v[-1]
            # the own position does not fit the timing (plan step 0c, a first form): the aircraft's median
            # is far from that of the aircraft with good positions.  Typical: no GNSS, the position drifts.
            off = len(w) >= MISFIT_MIN and s_[0] is not None and abs(s_[0] - ref) > MISFIT_NS
            rows.append([icao, len(v), len(w), s_[0], s_[1],
                         round(20 * math.log10(max(sum(x[5] for x in v) / len(v), 1) / 255.0), 1),
                         round(20 * math.log10(max(sum(x[6] for x in v) / len(v), 1) / 255.0), 1), last[10],
                         any(x[11] for x in v), bool(last[12]), bool(off), last[13], last[14]])
            if off:
                misfit.append([icao, len(w), round(s_[0] - ref), last[13], last[14], last[10], bool(last[12])])
        rows.sort(key=lambda x: -x[1])
        misfit.sort(key=lambda x: -abs(x[2]))
        latest = [[round(r[0], 3), r[1], r[2], r[3], None if r[4] is None else round(r[4]), r[5], r[6], r[10], r[11],
                   bool(r[12])] for r in rec[-60:]][::-1]
        out = {"window_sec": 600, "n": len(rec), "n_res": len(wr), "med": all_s[0], "spread": all_s[1],
               "hist": hist, "sectors": sect, "by_signal": sig, "by_df": by_df,
               "aircraft": rows[:80], "aircraft_n": len(rows), "no_position_n": sum(1 for x in rows if not x[8]),
               "latest": latest,
               # from 2026-11-19
               "n_low": n_low, "low_quality_n": sum(1 for x in rows if x[2] and not x[9]),
               "misfit": misfit[:20], "misfit_ns": MISFIT_NS, "misfit_min": MISFIT_MIN,
               "quality": {"nacp": GOOD_NACP, "nic": GOOD_NIC}, "pos_latency": self.pos_lat}
        self._detail_cache = (now, out)
        return out

    def public(self, detail: bool = False) -> dict:
        now = time.time()
        with self._lock:
            minutes = [m for m in self.minutes if m[0] >= now - 86400]
            c = dict(self.c)
        try:
            from collector import multirx
            amb = multirx.merger().public(1440).get("mlat_amb", 0)
        except Exception:                          # noqa: BLE001
            amb = None
        bits = sorted(self.rxs)
        pairs = []
        for i, a in enumerate(bits):
            for b in bits[i + 1:]:
                wins = {}
                mine = [m for m in minutes if m[1] == a and m[2] == b]
                for w in (10, 60, 1440):
                    cut = now - w * 60
                    mm = [m for m in mine if m[0] >= cut]
                    n = sum(m[3] for m in mm)
                    n_res = sum(m[4] for m in mm)
                    # from the minutes' own values (kept over a restart): the
                    # median of the minute medians and the typical range within
                    # a minute, each minute weighted by its pairs
                    med, lo, hi = (_wmed([(m[i], m[4]) for m in mm if m[i] is not None]) for i in (5, 6, 7))
                    wins[str(w)] = {"n": n, "n_res": n_res,
                                    "med": None if med is None else round(med, 1),
                                    "lo": None if lo is None else round(lo, 1),
                                    "hi": None if hi is None else round(hi, 1)}
                pairs.append({"a": a, "b": b, "windows": wins,
                              "series": [[m[0], m[3], m[4], m[5], m[6], m[7]] for m in mine]})
        last_min = [m for m in minutes if m[0] >= now - 120]
        try:
            du = shutil.disk_usage(self.raw_dir)
            free = du.free
        except OSError:
            free = None
        db_bytes = 0
        for ext in ("", "-wal"):
            try:
                db_bytes += os.path.getsize(self.db_path + ext)
            except OSError:
                pass
        raw = dict(self.raw_info)
        f = self.raw_f
        if f is not None:                          # the open hour has grown since the last look at the folder
            try:
                raw["bytes"] += max(0, os.path.getsize(f.name) - raw.get("cur_at", 0))
            except OSError:
                pass
        raw.pop("cur_at", None)
        rxs = self._rx_state()
        from collector import radarcape_status as _rs
        recv = []
        for b in bits:
            x = rxs.get(self.rxs[b].id) or {}
            red, amber = _rs.gps_problems(x["gps"]) if isinstance(x.get("gps"), list) else ([], [])
            recv.append({"bit": b, "id": self.rxs[b].id, "clock": self.rxs[b].clock_state,
                         "site": x.get("site"), "site_n": x.get("site_n"), "temp": x.get("temp"),
                         "gps_known": isinstance(x.get("gps"), list), "gps_red": red, "gps_amber": amber})
        return {
            "on": True, "since": self.started, "err": self.err, "now": now,
            "detail": self._detail(now) if detail else None,
            "receivers": recv,
            "counter_receivers": [{"bit": b, "id": r.id, "clock": r.clock_state, "kind": r.clock,
                                   "n": self.crx_n.get(b, 0)} for b, r in sorted(self.crx.items())],
            "pairs": pairs,
            "rate": (sum(m[3] for m in last_min) / (60.0 * max(1, len({m[0] for m in last_min})))
                     if last_min else None),
            "last_group": self.last_group, "queue": len(self.q),
            "counters": {k: c.get(k, 0) for k in ("groups", "blocked", "no_address", "unknown", "new", "far",
                                                  "overflow", "rows", "raw_bytes", "raw_removed")},
            "ambiguous_24h": amb,
            "raw": dict(raw, cap=self.raw_cap, why=self.raw_why,
                        writing=self.raw_f is not None, dir_free=free),
            "db_bytes": db_bytes, "bucket_sec": BUCKET_SEC,
        }


_REC: Recorder | None = None
_WHY = "the collector has not started it"
_FIX_WHY = "needs three receivers (MLAT_FIX)"      # why there are no own position fixes


def init(cfg, live_state: dict):
    """Start the recorder when the receivers are merged and two or more of
    them have GPS time (Radarcapes).  Returns it, or None with the reason kept
    for the page."""
    global _REC, _WHY, _FIX_WHY
    from collector import multirx
    if not bool(getattr(cfg, "MLAT_RECORD", True)):
        _WHY = "switched off (MLAT_RECORD = False)"
        return None
    if not multirx.merging():
        _WHY = "the receivers are not merged on this server"
        return None
    rxs = [r for r in [multirx.main_rx()] + list(multirx.extras()) if r is not None and r.hz is None]
    if len(rxs) < 2:
        _WHY = "fewer than two receivers with GPS time"
        return None
    # the receivers with a counter clock: their raw stamps are recorded with the
    # replies (once lined up with the main receiver), no time differences yet
    counters = [r for r in multirx.extras() if r.hz is not None]
    _REC = Recorder(cfg, rxs, live_state, counters)
    # own position fixes (from 2026-11-19): with three or more receivers
    if bool(getattr(cfg, "MLAT_FIX", True)) and len(rxs) + len(counters) >= 3:
        try:
            from collector import mlat_fix
            _REC.fix = mlat_fix.Fixer(cfg, _REC.rxs, _REC.crx, live_state)
            if _REC.fix.use_why:                   # MLAT_FIX_RX leaves fewer than three receivers: no engine, and say why
                _FIX_WHY = _REC.fix.use_why
                _REC.fix = None
        except Exception as exc:                   # noqa: BLE001
            log.warning("MLAT fixes not started: %s", exc)
    multirx._MLAT_PUT = _REC.put
    threading.Thread(target=_REC.run, name="mlat_rec", daemon=True).start()
    return _REC


def get() -> Recorder | None:
    return _REC


def tdoa_rows(icao: str, t0: float, t1: float) -> list:
    """[(t, a, b, tdoa ns (receiver b − a), pressure altitude ft)] of one
    aircraft between t0 and t1, from the pairs of the last minutes — for the
    runway side of a landing found without a position (collector/
    blind_approach.py, from 2026-11-19).  [] without a recorder."""
    if _REC is None:
        return []
    ic = (icao or "").upper()
    return [(r[0], r[7], r[8], r[3], r[10]) for r in list(_REC.recent)
            if t0 <= r[0] <= t1 and r[1] is not None and r[1].upper() == ic]


def tdoa_expected(a: int, b: int, lat: float, lon: float, h_m: float):
    """Expected time difference in ns (receiver b − a) of a reply sent at
    (lat, lon, height h_m), None without both sites."""
    if _REC is None:
        return None
    sa, sb = _REC.sites.get(a), _REC.sites.get(b)
    if sa is None or sb is None:
        return None
    p = ecef(lat, lon, h_m)
    return (math.dist(p, sb["xyz"]) - math.dist(p, sa["xyz"])) / C_AIR * 1e9


def fix_public(win: float = 600.0, since: float = 0.0) -> dict:
    """The own position fixes for the MLAT map (collector/mlat_fix.py)."""
    if _REC is None:
        return {"on": False, "why": _WHY}
    if _REC.fix is None:
        return {"on": False, "why": _FIX_WHY}
    return _REC.fix.public(win, since)


def _trk_ro():
    """A read-only connection to the replay store for a web request (the recorder's own connection belongs
    to its thread; the database is in WAL mode, so a reader does not hold the writer up)."""
    if _REC is None or _REC.fix is None or _REC.trk_hours <= 0:
        return None
    try:
        return sqlite3.connect("file:%s?mode=ro" % _REC.db_path.replace("\\", "/"), uri=True, timeout=5)
    except sqlite3.Error:
        return None


def replay_points(t_from: float, t_to: float) -> dict:
    """The stored track points of t_from … t_to (at most TRK_REQ_SEC) for the map's replay, by aircraft:
    {icao: {cs, typ, pos, p: [[t, lat, lon, alt, stated, unresolved, distance from own, own lat, own lon,
    our speed kt, our track °, selected altitude ft], …]}}."""
    db = _trk_ro()
    if db is None:
        return {"on": False, "why": _WHY if _REC is None else "no replay store"}
    t_from = float(t_from)
    t_to = min(float(t_to), t_from + TRK_REQ_SEC)
    try:
        acs: dict = {}
        for r in db.execute("SELECT ts, icao, lat, lon, alt, exp, amb, err, olat, olon, gs, trk, sal FROM mlat_trk "
                            "WHERE ts >= ? AND ts < ? ORDER BY ts LIMIT ?", (t_from, t_to, TRK_REQ_ROWS)):
            a = acs.get(r[1])
            if a is None:
                a = acs[r[1]] = {"p": []}
            a["p"].append([r[0], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], r[11], r[12]])
        if acs:
            qm = ",".join("?" * len(acs))
            for icao, cs, typ, pos in db.execute(
                    "SELECT icao, cs, typ, pos FROM mlat_trk_ac WHERE icao IN (%s) AND t1 >= ? AND t0 <= ? ORDER BY t0" % qm,
                    (*acs.keys(), t_from - 1.0, t_to + 1.0)):
                acs[icao].update(cs=cs, typ=typ, pos=bool(pos))
            for icao, a in acs.items():
                a["reg"] = _reg_of(icao)
        return {"on": True, "from": t_from, "to": t_to, "step": 2.0, "aircraft": acs}
    except sqlite3.Error as exc:
        return {"on": False, "why": str(exc)}
    finally:
        db.close()


def _reg_of(icao: str) -> str | None:
    """The registration of a stored aircraft for the map's lists (from 2026-11-20 evening).  The replay store has
    no registration column; it is looked up by the address in the aircraft database (collector/aircraft_db.py —
    BaseStation.sqb and aircraft_ref.db, answers kept in memory), so it is there for old tracks as well."""
    try:
        from collector import aircraft_db
        return aircraft_db.lookup(icao)[0]
    except Exception:                              # noqa: BLE001 — a list without registrations is still a list
        return None


TRAIL_MAX_SEC = 31 * 3600.0      # the longest stretch of thinned track points in one request
TRAIL_MIN_STEP = 5.0
TRAIL_MAX_ROWS = 250_000


def trail_points(t_from: float, t_to: float, step: float) -> dict:
    """The stored tracks thinned for the map's long trails (from 2026-11-20 evening): of every aircraft the first
    point of each `step` seconds (at least TRAIL_MIN_STEP) between t_from and t_to (at most TRAIL_MAX_SEC apart),
    {icao: {pos, p: [[t, lat, lon, stated error m, unresolved], …]}}.  The steps are counted from the Unix epoch,
    so a later request that starts on a step's edge continues the earlier one."""
    db = _trk_ro()
    if db is None:
        return {"on": False, "why": _WHY if _REC is None else "no replay store"}
    step = max(TRAIL_MIN_STEP, float(step))
    t_from = float(t_from)
    t_to = min(float(t_to), t_from + TRAIL_MAX_SEC, time.time())
    try:
        acs: dict = {}
        if t_to > t_from:
            # SQLite gives the other columns of the row that holds MIN(ts)
            for icao, ts, lat, lon, exp, amb in db.execute(
                    "SELECT icao, MIN(ts), lat, lon, exp, amb FROM mlat_trk WHERE ts >= ? AND ts < ? "
                    "GROUP BY icao, CAST(ts / ? AS INTEGER) ORDER BY 2 LIMIT ?", (t_from, t_to, step, TRAIL_MAX_ROWS)):
                a = acs.get(icao)
                if a is None:
                    a = acs[icao] = {"pos": False, "p": []}
                a["p"].append([round(ts, 1), round(lat, 5), round(lon, 5), exp, amb])
            if acs:
                for icao, pos in db.execute("SELECT icao, MAX(pos) FROM mlat_trk_ac WHERE t1 >= ? AND t0 <= ? GROUP BY icao",
                                            (t_from - 1.0, t_to + 1.0)):
                    if icao in acs:
                        acs[icao]["pos"] = bool(pos)
        return {"on": True, "from": t_from, "to": t_to, "step": step, "aircraft": acs}
    except sqlite3.Error as exc:
        return {"on": False, "why": str(exc)}
    finally:
        db.close()


def replay_flights() -> dict:
    """What the replay store holds: its time range and the stretches of each aircraft (newest first)."""
    db = _trk_ro()
    if db is None:
        return {"on": False, "why": _WHY if _REC is None else "no replay store"}
    try:
        lo, hi = db.execute("SELECT MIN(ts), MAX(ts) FROM mlat_trk").fetchone()
        fl = [{"icao": r[0], "t0": r[1], "t1": r[2], "n": r[3], "cs": r[4], "typ": r[5], "pos": bool(r[6]), "reg": _reg_of(r[0])}
              for r in db.execute("SELECT icao, t0, t1, n, cs, typ, pos FROM mlat_trk_ac WHERE n >= 5 ORDER BY t0 DESC LIMIT 3000")]
        return {"on": True, "t0": lo, "t1": hi, "hours": _REC.trk_hours, "flights": fl}
    except sqlite3.Error as exc:
        return {"on": False, "why": str(exc)}
    finally:
        db.close()


def fix_grid(hours: int = 1) -> dict:
    """The accuracy grid of the own position fixes for the map: the last 1, 3, 6, 12, 24 or 168 hours."""
    if _REC is None or _REC.fix is None:
        return {"on": False, "why": _WHY if _REC is None else _FIX_WHY}
    return _REC.fix.grid(hours)


def fix_suspects(hours: int = 0) -> dict:
    """The aircraft whose broadcast position does not fit the GPS-timed receivers' time stamps: the engine's
    list of the last hour, or (hours 24 / 168, from 2026-11-22) the stored listings of that period with the
    live ones on top."""
    if _REC is None or _REC.fix is None:
        return {"on": False, "why": _WHY if _REC is None else _FIX_WHY}
    out = _REC.fix.suspects()
    for a in out.get("aircraft") or []:
        a.pop("own_last", None)
        a.pop("t_own", None)
    if hours not in (24, 168):
        out["hours"] = 1
        return out
    out["hours"] = hours
    live = {(a["icao"], a["t0"]): a for a in out.get("aircraft") or []}
    try:
        db = sqlite3.connect("file:%s?mode=ro" % _REC.db_path.replace("\\", "/"), uri=True, timeout=5)
    except sqlite3.Error:
        return out
    try:
        rows = db.execute("SELECT icao, t0, t1, n, ns, max_ns, nacp, nic, alt, cs, typ, reg, lat0, lon0, lat1, lon1, olat, olon, km, kmx "
                          "FROM mlat_misfit WHERE t1 >= ? ORDER BY t1 DESC LIMIT 500", (out["now"] - hours * 3600.0,)).fetchall()
    except sqlite3.Error:
        rows = []
    finally:
        db.close()
    for r in rows:
        if (r[0], r[1]) in live:
            continue
        out["aircraft"].append({"icao": r[0], "cs": r[9], "typ": r[10], "reg": r[11], "t0": r[1], "t": r[2], "n": r[3], "k": None,
                                "ns": r[4], "max_ns": r[5], "min_km": round((r[5] or 0.0) * 1e-9 * C_AIR / 1000.0, 1),
                                "q": (r[6], r[7]), "alt": r[8], "bc": (r[14], r[15]) if r[14] is not None else None,
                                "own": (r[16], r[17]) if r[16] is not None else None, "km": r[18],
                                "bc0": (r[12], r[13]) if r[12] is not None else None, "kmx": r[19]})
    out["aircraft"].sort(key=lambda x: -x["t"])
    return out


FALSEPOS_MAX_DAYS = 366               # the longest period one request may ask for (the page's "1 year")
# Listings stored before the position fallback was corrected (collector/receiver.py, 27 Nov 2026) can hold a
# far false position one longitude zone too far west — over the sea west of Åland, where no aircraft said it
# was.  false_positions() shows such a place where it was broadcast and marks the row ("alias").
ALIAS_BEFORE = 1795910400.0         # 28 Nov 2026 00:00 UTC: listings that began before this may hold the wrong zone
ALIAS_WEST_LON = 20.3               # … when their place lies west of this


def _unalias(rows: list) -> None:
    """rows: the dicts of false_positions(), changed in place."""
    try:
        from pyModeS.position._cpr import cprNL
    except Exception:                              # noqa: BLE001
        return
    east = [r[k] for r in rows for k in ("bc0", "bc") if r.get(k) and r[k][1] >= ALIAS_WEST_LON + 5.0]
    for r in rows:
        if r["t0"] >= ALIAS_BEFORE:
            continue
        for k, other in (("bc0", "bc"), ("bc", "bc0")):
            p = r.get(k)
            if not p or not ALIAS_WEST_LON - 3.5 <= p[1] < ALIAS_WEST_LON:
                continue
            nl = cprNL(p[0])
            cands = [p[1] + 360.0 / nl, p[1] + 360.0 / max(nl - 1, 1)]      # an even or an odd frame's zone
            o = r.get(other)
            refs = [o[1]] if o and o[1] >= ALIAS_WEST_LON + 5.0 else [e[1] for e in east if abs(e[0] - p[0]) < 0.1]
            # only when one zone further east is a place the same or another aircraft did broadcast
            best = min(((abs(c - x), c) for c in cands for x in refs), default=None)
            if best is None or best[0] > 0.15:
                continue
            r[k] = (p[0], round(best[1], 4))
            r["alias"] = True


def false_positions(t_from: float, t_to: float) -> dict:
    """The stored listings of positions that do not fit (mlat_misfit) that overlap t_from … t_to, for the
    "False positions" layer of the GPS Episodes map (from 2026-11-27): where the aircraft said it was (first
    and last broadcast position), where it was by our own fix when there was one, how far off, and who.
    {on, rows: [...] newest first, since (the oldest stored listing), days (how long they are kept;
    0 = without limit)}."""
    if _REC is None:
        return {"on": False, "why": _WHY}
    try:
        db = sqlite3.connect("file:%s?mode=ro" % _REC.db_path.replace("\\", "/"), uri=True, timeout=5)
    except sqlite3.Error as exc:
        return {"on": False, "why": str(exc)}
    try:
        since = db.execute("SELECT MIN(t0) FROM mlat_misfit").fetchone()[0]
        rows = db.execute("SELECT icao, t0, t1, n, ns, max_ns, nacp, nic, alt, cs, typ, reg, lat0, lon0, lat1, lon1, olat, olon, km, kmx "
                          "FROM mlat_misfit WHERE t1 >= ? AND t0 < ? ORDER BY t1 DESC LIMIT 20000", (t_from, t_to)).fetchall()
    except sqlite3.Error as exc:
        return {"on": False, "why": str(exc)}
    finally:
        db.close()
    out = []
    for r in rows:
        if r[14] is None or r[15] is None:           # no broadcast place: nothing to draw
            continue
        out.append({"icao": r[0], "t0": r[1], "t1": r[2], "n": r[3], "cs": r[9], "typ": r[10], "reg": r[11] or _reg_of(r[0]),
                    "nacp": r[6], "nic": r[7], "alt": r[8],
                    "min_km": round(abs(r[5] or 0.0) * 1e-9 * C_AIR / 1000.0, 1),
                    "bc0": (r[12], r[13]) if r[12] is not None else None, "bc": (r[14], r[15]),
                    "own": (r[16], r[17]) if r[16] is not None else None, "km": r[18], "kmx": r[19]})
    _unalias(out)
    return {"on": True, "rows": out, "since": since,
            "days": float(getattr(_REC, "misfit_days", getattr(_REC, "sum_days", 90)))}      # 0 = kept without limit


def fix_stats(rng: str = "1h") -> dict:
    """The statistics of the own position fixes for the MLAT tab's Charts view."""
    if _REC is None or _REC.fix is None:
        return {"on": False, "why": _WHY if _REC is None else _FIX_WHY}
    return _REC.fix.stats(rng)


def public(detail: bool = False) -> dict:
    if _REC is None:
        return {"on": False, "why": _WHY}
    return _REC.public(detail)
