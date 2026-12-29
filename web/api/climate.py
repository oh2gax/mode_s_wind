"""
web/api/climate.py — the Climate view of the Sounding page (from 2026-12-28).

"What is normal here": one measure at a time, shown four ways —
  day   one value per UTC day (the year at a glance)
  hod   by hour of the day (UTC)
  mon   by calendar month
  rwy   by landing runway
  wind  by the surface wind of the airport's METAR (direction × speed), for all
        landings and for each runway
The Sounding page's Calendar (web/api/th_extra.py) shows single hours of the
last weeks; this is the long view of the same station, from tables that are
never purged:
  approach_history   every landing: runway, go-arounds, the approach-conditions
                     index (ACI, rough_json), the windshear report (shear_json)
                     and the turbulence (EDR, edr_json)
  metar_reports      the airport's METARs (surface wind and gust)
  bl_hours           the hourly boundary layer (low-level jet, surface inversion)
  gps_quality_hours  the hourly share of aircraft with a degraded GNSS position
                     (Full view only — the caller checks the right)
Landings only: the departures' records are purged after 90 days.

Nothing is written.  The landings and METARs are read once and then only the
new rows (by id), the landings again in full once a day, because a stored
record can be recomputed; an answer is kept for CACHE_SEC.

A day or a span of days against the normal (from 2026-12-29): selection() gives
the same numbers for the chosen UTC days only — in all, by hour of the day, by
month and by runway — and the surface winds of those days, so that the page
can draw them over the long period ("how unusual was this day, this storm?").
It is worked out for each request from the rows in memory; not kept.

Measures (kind):
  edr     q   turbulence of a landing (EDR, the flight's pooled value; research)
  aci     q   approach-conditions index of a landing (0–10)
  ws      e   landings with a windshear report (advisory or alert)
  ga      e   landings after a go-around
  land    c   landings
  rwyuse  cat landing runway in use
  llj     h   low-level jet of the hour (kt; 0 = wind data, no jet)
  inv     h   surface inversion of the hour (K; 0 = flights, no inversion)
  sfc     q   surface wind speed of a METAR (kt)
  gust    q   strongest wind of a METAR: the gust, else the mean wind (kt)
  jam     s   aircraft with a degraded GNSS position (% of the hour's aircraft)
"""
from __future__ import annotations

import bisect
import calendar
import json
import logging
import threading
import time
from array import array
from collections import defaultdict

from collector import approach_cond

log = logging.getLogger("modes.climate")

CACHE_SEC = 600               # an answer is kept this long
SETTLE_SEC = 900              # a landing's record may still change this long (confirmation of a report)
FULL_RELOAD_SEC = 86400       # the landings are read again in full once a day (recomputed records)
METAR_MAX_AGE = 3600          # a landing takes the last METAR at most this old
WIND_EDGES = (1, 5, 10, 15, 20, 25)      # kt: rings 1–4, 5–9, 10–14, 15–19, 20–24, 25+; below 1 kt or variable = calm
WIND_SECTORS = 12             # 30° each, the first centred on north
MIN_N = {"q": 5, "e": 20, "h": 10}       # a cell or bar with fewer samples is drawn faint
SEL_MAX_DAYS = 366            # the longest span of days that can be picked
SEL_PTS_MAX = 1500            # at most this many METAR winds of the span are sent (thinned evenly)

MEASURES = {
    #         label                               kind   unit  digits  source
    "edr":    ("Turbulence (EDR)",                "q",   "",    3, "f"),
    "aci":    ("Approach conditions (ACI)",       "q",   "",    1, "f"),
    "ws":     ("Windshear reports",               "e",   "%",   1, "f"),
    "ga":     ("Go-arounds",                      "e",   "%",   2, "f"),
    "land":   ("Landings",                        "c",   "",    0, "f"),
    "rwyuse": ("Runway in use",                   "cat", "%",   0, "f"),
    "llj":    ("Low-level jet",                   "h",   "kt",  0, "b"),
    "inv":    ("Surface inversion",               "h",   "K",   1, "b"),
    "sfc":    ("Surface wind",                    "q",   "kt",  0, "m"),
    "gust":   ("Strongest wind (gust)",           "q",   "kt",  0, "m"),
    "jam":    ("GNSS-degraded aircraft",          "s",   "%",   0, "g"),
}
GNSS_MEASURES = ("jam",)

_lock = threading.Lock()              # the answers
_data_lock = threading.Lock()         # the landings and METARs kept in memory
_fl: list = []                # settled landings: (ts, rwy, aci, ws flag or None, edr, edr peak, ga)
_fl_last_id = 0
_fl_loaded = 0.0
_mt = {"id": 0, "ts": array("d"), "dir": array("h"), "spd": array("h"), "gst": array("h")}
_ans: dict = {}


# ── reading ───────────────────────────────────────────────────────────────────
def _flight(row) -> tuple:
    ts, typ, rwy, ga, rj, sj, ej = row
    aci = ws = edr = pk = None
    if rj:
        try:
            a = approach_cond.approach_index(json.loads(rj), typ)
            aci = a.get("idx") if a else None
        except Exception:                               # noqa: BLE001
            pass
    if sj:
        try:
            lvl = (json.loads(sj) or {}).get("lvl")
            ws = None if lvl is None else (0 if lvl == "none" else 1)
        except (ValueError, TypeError):
            pass
    if ej:
        try:
            e = json.loads(ej) or {}
            edr, pk = e.get("m"), e.get("pk")
        except (ValueError, TypeError):
            pass
    return (ts, rwy or "", aci, ws, edr, pk, 1 if (ga or 0) > 0 else 0)


def _load_flights(db, now: float) -> list:
    """All landings as tuples; the settled ones are kept between calls."""
    global _fl, _fl_last_id, _fl_loaded
    sql = ("SELECT id, ts, aircraft_type, runway, go_arounds, rough_json, shear_json, edr_json "
           "FROM approach_history WHERE id > ? ORDER BY id")
    with _data_lock:
        if now - _fl_loaded > FULL_RELOAD_SEC:
            _fl, _fl_last_id, _fl_loaded = [], 0, now
        fresh = []
        for r in db.execute(sql, (_fl_last_id,)):
            if r[1] is None:
                continue
            f = _flight(r[1:])
            if r[1] <= now - SETTLE_SEC and not fresh:
                _fl.append(f)
                _fl_last_id = r[0]
            else:
                fresh.append(f)                         # still changing: read again next time
        return _fl + fresh


def _load_metars(db, station: str) -> dict:
    """The airport's METARs as arrays sorted by time (direction −1 = variable or missing)."""
    with _data_lock:
        rows = db.execute("SELECT id, ts, wdir, wspd, wgst FROM metar_reports "
                          "WHERE station = ? AND id > ? AND wspd IS NOT NULL ORDER BY id", (station, _mt["id"])).fetchall()
        if rows:
            ordered = not len(_mt["ts"]) or rows[0][1] >= _mt["ts"][-1]
            for i, ts, wd, ws, wg in rows:
                if ts is None:
                    continue
                if ordered and len(_mt["ts"]) and ts < _mt["ts"][-1]:
                    ordered = False
                _mt["ts"].append(ts)
                _mt["dir"].append(-1 if wd is None else int(wd) % 360)
                _mt["spd"].append(int(round(ws)))
                _mt["gst"].append(-1 if wg is None else int(round(wg)))
            _mt["id"] = rows[-1][0]
            if not ordered:                             # the history loader added older reports
                o = sorted(range(len(_mt["ts"])), key=_mt["ts"].__getitem__)
                for k, tc in (("ts", "d"), ("dir", "h"), ("spd", "h"), ("gst", "h")):
                    _mt[k] = array(tc, (_mt[k][i] for i in o))
        return {k: _mt[k] for k in ("ts", "dir", "spd", "gst")}


def _load_bl(db) -> list:
    """(ts, jet kt or 0 or None, inversion K or 0 or None) per hour."""
    out = []
    try:
        for ts, data in db.execute("SELECT ts, data FROM bl_hours ORDER BY ts"):
            try:
                d = json.loads(data)
            except (ValueError, TypeError):
                continue
            inv, llj = d.get("inv"), d.get("llj")
            j = llj.get("kt") if llj else (0 if d.get("w") else None)
            i = inv.get("dT") if inv else (0.0 if d.get("t") else None)
            out.append((ts, j, i))
    except Exception:                                   # noqa: BLE001
        pass
    return out


def _load_gps(db) -> list:
    try:
        return [(ts, tot, deg or 0) for ts, tot, deg in
                db.execute("SELECT ts, total, degraded FROM gps_quality_hours WHERE total > 0 ORDER BY ts")]
    except Exception:                                   # noqa: BLE001
        return []


# ── small helpers ─────────────────────────────────────────────────────────────
def _q(v: list, p: float):
    """Quantile of a sorted list (linear between the neighbours)."""
    if not v:
        return None
    x = p * (len(v) - 1)
    i = int(x)
    return v[i] if i + 1 >= len(v) else v[i] + (v[i + 1] - v[i]) * (x - i)


_ym_cache: dict = {}


def _ym(day: int) -> str:
    s = _ym_cache.get(day)
    if s is None:
        g = time.gmtime(day)
        s = _ym_cache[day] = "%04d-%02d" % (g.tm_year, g.tm_mon)
    return s


def _wind_bin(wdir: int, wspd: int) -> tuple:
    """(sector 0–11 or −1 for calm / variable, speed ring 0–5)."""
    if wspd < WIND_EDGES[0] or wdir < 0:
        return (-1, 0)
    return (int(((wdir + 15) % 360) // 30), bisect.bisect_right(WIND_EDGES, wspd) - 1)


def _metar_at(mt: dict, ts: float):
    i = bisect.bisect_right(mt["ts"], ts) - 1
    if i < 0 or ts - mt["ts"][i] > METAR_MAX_AGE:
        return None
    return _wind_bin(mt["dir"][i], mt["spd"][i])


# ── the answer ────────────────────────────────────────────────────────────────
def measures(gnss: bool) -> list:
    return [{"m": k, "label": v[0], "kind": v[1], "unit": v[2]} for k, v in MEASURES.items()
            if gnss or k not in GNSS_MEASURES]


def _samples(db, m: str, t0: float, t1, station: str, now: float) -> tuple:
    """The samples of measure `m` with t0 <= ts (< t1 when given): (ts, value, runway or None,
    wind bin or None), and for the runway in use the runways by their number of landings."""
    label, kind, unit, nd, src = MEASURES[m]
    hi = float("inf") if t1 is None else t1
    S: list = []
    cats: list = []
    if src == "f":
        mt = _load_metars(db, station)
        for ts, rwy, aci, ws, edr, pk, ga in _load_flights(db, now):
            if ts < t0 or ts >= hi:
                continue
            if kind == "q":
                v = edr if m == "edr" else aci
            elif m == "ws":
                v = ws
            elif m == "ga":
                v = ga
            else:
                v = 1
            if v is None:
                continue
            S.append((ts, v, rwy, _metar_at(mt, ts)))
        if kind == "cat":
            n_r = defaultdict(int)
            for x in S:
                n_r[x[2]] += 1
            cats = sorted((r for r in n_r if r), key=lambda r: -n_r[r])
    elif src == "m":
        mt = _load_metars(db, station)
        i0 = bisect.bisect_left(mt["ts"], t0)
        i1 = len(mt["ts"]) if t1 is None else bisect.bisect_left(mt["ts"], t1)
        for i in range(i0, i1):
            sp, g = mt["spd"][i], mt["gst"][i]
            S.append((mt["ts"][i], sp if m == "sfc" else max(sp, g), None, _wind_bin(mt["dir"][i], sp)))
    elif src == "b":
        mt = _load_metars(db, station)
        k = 1 if m == "llj" else 2
        for r in _load_bl(db):
            if t0 <= r[0] < hi and r[k] is not None:
                S.append((r[0], r[k], None, _metar_at(mt, r[0] + 1800)))
    else:
        for ts, tot, deg in _load_gps(db):
            if t0 <= ts < hi:
                S.append((ts, (tot, deg), None, None))
    return S, cats


def _agg(kind: str, nd: int, cats: list, vals: list) -> list:
    """The numbers of one group, by kind."""
    rd = (lambda x: None if x is None else (int(round(x)) if nd == 0 else round(x, nd)))
    n = len(vals)
    if kind == "q":
        v = sorted(vals)
        return [rd(_q(v, .10)), rd(_q(v, .25)), rd(_q(v, .50)), rd(_q(v, .75)), rd(_q(v, .90)), rd(v[-1]), n]
    if kind == "e":
        k = sum(vals)
        return [round(100.0 * k / n, 2), k, n]
    if kind == "c":
        return [n]
    if kind == "cat":
        c = defaultdict(int)
        for r in vals:
            c[r] += 1
        sh = [round(100.0 * c.get(r, 0) / n, 1) for r in cats]
        return [max(range(len(cats)), key=sh.__getitem__) if cats else None, sh, n]
    if kind == "h":
        w = sorted(x for x in vals if x > 0)
        return [round(100.0 * len(w) / n, 1), len(w), n, rd(_q(w, .5)), rd(w[-1]) if w else None]
    tot = sum(x[0] for x in vals)                       # "s": a share from counts
    return [round(100.0 * sum(x[1] for x in vals) / tot, 1) if tot else None, n, tot]


def climate(db, m: str, days: int, station: str, now: float | None = None) -> dict:
    """The five views of measure `m` over the last `days` days (0 = everything stored)."""
    now = time.time() if now is None else now
    if m not in MEASURES:
        m = "edr"
    days = max(0, min(int(days or 0), 36600))
    key = (m, days, int(now // CACHE_SEC))
    with _lock:
        a = _ans.get(key)
    if a:
        return a
    label, kind, unit, nd, src = MEASURES[m]
    t_end = (int(now // 86400) + 1) * 86400
    t0 = t_end - days * 86400 if days else 0
    out = {"m": m, "label": label, "kind": kind, "unit": unit, "digits": nd, "days_asked": days,
           "generated": int(now), "min_n": MIN_N.get(kind, 1),
           "wind_edges": list(WIND_EDGES), "wind_sectors": WIND_SECTORS}

    S, cats = _samples(db, m, t0, None, station, now)
    out["n"] = len(S)
    if not S:
        out.update(day=[], hod=[], mon=[], rwy=None, wind=None, cats=cats)
        return out
    out["from"], out["to"] = int(min(s[0] for s in S)), int(max(s[0] for s in S))

    agg = (lambda vals: _agg(kind, nd, cats, vals))
    val = (lambda s: s[2]) if kind == "cat" else (lambda s: s[1])
    D, H, M, R, W = defaultdict(list), defaultdict(list), defaultdict(list), defaultdict(list), defaultdict(list)
    for s in S:
        day = int(s[0] // 86400) * 86400
        v = val(s)
        D[day].append(v)
        H[int(s[0] % 86400 // 3600)].append(v)
        M[_ym(day)].append(v)
        if src == "f" and s[2]:
            R[s[2]].append(v)
        if s[3] is not None:
            W[("ALL",) + s[3]].append(v)
            if src == "f" and s[2] and kind != "cat":
                W[(s[2],) + s[3]].append(v)
    ndays = len(D)
    out["day"] = [[d] + agg(D[d]) for d in sorted(D)]
    out["hod"] = [[h] + agg(H[h]) + ([round(len(H[h]) / ndays, 2)] if kind == "c" else []) for h in sorted(H)]
    out["mon"] = [[k] + agg(M[k]) for k in sorted(M)]
    out["all"] = agg([val(s) for s in S])
    out["ndays"] = ndays
    out["cats"] = cats
    out["rwy"] = ([[r] + agg(R[r]) + [round(100.0 * len(R[r]) / len(S), 1)]
                   for r in sorted(R, key=lambda r: -len(R[r]))] if src == "f" else None)
    if kind == "s" or not W:
        out["wind"] = None
    else:
        by: dict = defaultdict(list)
        n_by = defaultdict(int)
        for (who, di, si), vals in W.items():
            n_by[who] += len(vals)
        for (who, di, si), vals in sorted(W.items()):
            a = agg(vals)
            if src == "m":                              # the wind itself: how often it blows from there
                a = [round(100.0 * len(vals) / n_by[who], 2), len(vals)]
            by[who].append([di, si] + a)
        out["wind"] = {"by": by, "n": dict(n_by), "freq": src == "m"}
    with _lock:
        for k in [k for k in _ans if k[2] != key[2]]:
            _ans.pop(k, None)
        _ans[key] = out
    return out


def _day_ts(x):
    """'YYYY-MM-DD' → the epoch second of 00 UTC of that day, else None."""
    try:
        y, mo, d = (int(v) for v in str(x).strip().split("-"))
        if not (1970 <= y <= 2200):
            return None
        return calendar.timegm((y, mo, d, 0, 0, 0))
    except (ValueError, TypeError, OverflowError):
        return None


def selection(db, m: str, days: int, d0, d1, station: str, now: float | None = None):
    """The UTC days d0 … d1 ('YYYY-MM-DD', d1 empty = one day) of measure `m`, in the shape of
    climate(): the numbers in all, by hour of the day, by month and by runway, and the METAR winds
    of those days ("pts": [direction or −1, speed kt]).  None when the days cannot be read."""
    now = time.time() if now is None else now
    a = _day_ts(d0)
    b = _day_ts(d1) if d1 not in (None, "") else a
    if a is None or b is None:
        return None
    if b < a:
        a, b = b, a
    b = min(b, a + (SEL_MAX_DAYS - 1) * 86400)
    main = climate(db, m, days, station, now)           # the runway order of the long period (kept for CACHE_SEC)
    m = main["m"]
    label, kind, unit, nd, src = MEASURES[m]
    cats = main.get("cats") or []
    S, _ = _samples(db, m, a, b + 86400, station, now)
    sel = {"d0": a, "d1": b, "span": (b - a) // 86400 + 1, "n": len(S)}
    mt = _load_metars(db, station)
    i0, i1 = bisect.bisect_left(mt["ts"], a), bisect.bisect_left(mt["ts"], b + 86400)
    step = max(1, -(-(i1 - i0) // SEL_PTS_MAX))
    sel["pts"] = [[mt["dir"][i], mt["spd"][i]] for i in range(i0, i1, step)]
    sel["pts_n"] = i1 - i0
    if not S:
        sel.update(ndays=0, all=None, hod=[], mon=[], rwy=None)
        return sel
    agg = (lambda vals: _agg(kind, nd, cats, vals))
    val = (lambda x: x[2]) if kind == "cat" else (lambda x: x[1])
    D, H, M, R = set(), defaultdict(list), defaultdict(list), defaultdict(list)
    for x in S:
        day = int(x[0] // 86400) * 86400
        v = val(x)
        D.add(day)
        H[int(x[0] % 86400 // 3600)].append(v)
        M[_ym(day)].append(v)
        if src == "f" and x[2]:
            R[x[2]].append(v)
    sel["ndays"] = len(D)
    sel["all"] = agg([val(x) for x in S])
    sel["hod"] = [[h] + agg(H[h]) + ([round(len(H[h]) / len(D), 2)] if kind == "c" else []) for h in sorted(H)]
    sel["mon"] = [[k] + agg(M[k]) for k in sorted(M)]
    sel["rwy"] = ([[r] + agg(R[r]) + [round(100.0 * len(R[r]) / len(S), 1)]
                   for r in sorted(R, key=lambda r: -len(R[r]))] if src == "f" else None)
    return sel
