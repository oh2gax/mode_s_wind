"""
MODE-S Wind — meteorological data system — main entry point.

Usage (on RPi):
    cd /home/rspi22/modes_wind
    python3 run.py

Or in the background:
    nohup python3 run.py > logs/modes_wind.log 2>&1 &

Press Ctrl-C to stop.
"""

import json
import logging
import os
import queue
import sys
import threading
import time

# ── Configure logging before any imports ─────────────────────────────────
LOG_FORMAT = "%(asctime)s  %(levelname)-8s  %(name)-20s  %(message)s"
logging.basicConfig(
    level=logging.INFO,
    format=LOG_FORMAT,
    handlers=[
        logging.StreamHandler(sys.stdout),
    ],
)
log = logging.getLogger("modes.main")

# ── Project root on sys.path ──────────────────────────────────────────────
ROOT = os.path.dirname(os.path.abspath(__file__))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from config import Config
import config_override
# this machine's own settings (optional, gitignored config_local.py; from
# 2026-10-27) — applied before any other module reads the settings
config_override.apply(Config)
from database.db import init_db
from collector.receiver import run_collector, prune_bds_cache, get_bds_samples, get_vel_samples
from collector.radarcape_json import run_json_poller
from collector.windshear import WindshearTracker
from collector.departures import DepartureTracker
from collector.gps_quality import GpsQualityTracker
from database import maintenance as maint
from collector import aircraft_db
from collector import heading_cal
from collector import sondes
from collector import meps
from collector import health
from collector import msg_stats
from web.app import create_app, start_wx_poll_thread


def _autopurge_thread(db_path: str, interval_sec: float = 3_600.0) -> None:
    """
    Background daemon: checks autopurge configuration once per hour and
    runs flight/observation data purge when it is due (at most once per day).
    Approach history and GPS quality data are never auto-purged.
    """
    import time as _time
    from database.db import get_db as _get_db
    log = logging.getLogger("modes.autopurge")
    while True:
        try:
            conn = _get_db()
            maint.run_autopurge_if_needed(conn, db_path)
            health.beat("autopurge")
        except Exception as exc:
            log.warning("Autopurge error: %s", exc)
            health.fail("autopurge", "automatic purge check failed")
        _time.sleep(interval_sec)


LIVE_STATE_MAX_AGE_SEC = 600.0   # drop aircraft unseen for 10 min (map window is 5 min)


def _housekeeping_thread(
    live_state: dict,
    live_lock: threading.RLock,
    interval_sec: float = 60.0,
    max_age_sec: float = LIVE_STATE_MAX_AGE_SEC,
) -> None:
    """
    Background daemon: removes aircraft from live_state that have not been
    seen for max_age_sec, and prunes the BDS 5,0 / 6,0 pairing caches.

    Without this, every aircraft ever received stays in RAM for the life of the
    process.  max_age_sec (10 min) is longer than every consumer window —
    map/API 300 s, GPS sweep 60 s, windshear sweep 30 s — so nothing that is
    displayed or analysed is affected.  An aircraft that reappears later is
    simply re-created from its next message, exactly like a new aircraft.
    """
    hk_log = logging.getLogger("modes.housekeeping")
    while True:
        time.sleep(interval_sec)
        try:
            cutoff = time.time() - max_age_sec
            with live_lock:
                stale = [k for k, v in live_state.items()
                         if v.get("last_seen", 0) < cutoff]
                for k in stale:
                    del live_state[k]
                remaining = len(live_state)
            n_bds = prune_bds_cache()
            # Statistics page: closed hours → msg_stats_hours (one row an hour)
            try:
                from database.db import get_db as _get_db
                for _msi in msg_stats.all_stats():          # also the other receivers' (multirx)
                    _msi.persist(_get_db())
            except Exception as exc:
                hk_log.warning("Statistics history write failed: %s", exc)
            if stale or n_bds:
                hk_log.debug("Pruned %d live_state entries (%d remain), %d BDS cache entries",
                             len(stale), remaining, n_bds)
            health.beat("housekeeping", live=remaining)
        except Exception as exc:
            hk_log.warning("Housekeeping error: %s", exc)
            health.fail("housekeeping", "memory clean-up failed")


def _hourly_jobs_thread(cfg, metar_fn=None) -> None:
    """
    Background daemon for once-per-hour jobs (from 2026-10-09):

      • Hourly atmospheric profile archive (profile_hours): a few minutes
        after each hour change the area profile (wind + Mach/TAS temperature
        per altitude layer) of the hour that ended is computed from the
        observations and stored — one read query and one INSERT, with the
        latest METAR temperature / dewpoint / QNH / lowest cloud (from
        2026-10-11, for the Sounding page's ground line and parcel analysis).
        At startup hours missing within the observations still in the
        database are back-filled (slowly, in the background).
      • Retention: approach_series and departure_series (from 2026-10-27)
        rows older than APPROACH_SERIES_DAYS,
        departure_profiles rows older than DEPARTURE_PROFILE_DAYS (default 90
        each) and height_series rows older than HEIGHT_SERIES_DAYS (default
        30) are deleted once a day — archived first when "Archive before
        purge" is enabled (database/archive.py).
      • Hourly kinematics (from 2026-10-20, collector/kinematics.py): the
        vorticity / divergence profile of the hour that ended, from plane
        fits of the aircraft winds within KINEMATICS_RADIUS_KM (200 km), in
        kinematics_hours; at the first start back-filled from all
        observations still in the database (slowly).
      • Heading calibration (from 2026-10-10): the per-airframe heading
        offsets that changed during the hour are written to heading_cal.
      • GNSS heights (from 2026-10-21, collector/gnss_heights.py): the
        height calibration is refitted after each new sounding, and the
        raw hourly D-value / thickness cells are stored 4 h after the hour
        (gnss_hours; back-filled at the first start).
      • Boundary layer (from 2026-10-29, collector/boundary.py): the wind
        profile up to 5 000 ft, the low-level jet and the surface inversion
        of the hour that ended (bl_hours; back-filled at the first start).
      • Radiosonde verification (collector/sonde_verif.py): the area profile
        around each stored sounding's launch and every archived hourly
        profile are compared with the sounding (table sonde_verification).
    """
    from database.db import get_db as _get_db
    from collector.atmos import store_missing_profile_hours
    from collector.kinematics import store_missing_kinematics_hours
    kin_radius = float(getattr(cfg, "KINEMATICS_RADIUS_KM", 200))
    hj_log = logging.getLogger("modes.hourly")
    series_days = float(getattr(cfg, "APPROACH_SERIES_DAYS", 90))
    dep_days    = float(getattr(cfg, "DEPARTURE_PROFILE_DAYS", 90))
    hser_days   = float(getattr(cfg, "HEIGHT_SERIES_DAYS", 30))
    gnss_days   = float(getattr(cfg, "GNSS_HOURS_DAYS", 0))      # 0 = keep
    last_purge = 0.0
    first = True
    while True:
        health.mark("hourly", run_ts=time.time())
        try:
            db = _get_db()
            n = store_missing_profile_hours(
                db, cfg.RECEIVER_LAT, cfg.RECEIVER_LON, cfg.SOUNDING_RADIUS_KM,
                max_hours=31 * 24 if first else 48, pause_sec=0.2 if first else 0.0,
                metar_sfc=metar_fn() if metar_fn else None)
            if n:
                hj_log.info("Hourly profile archive: stored %d hour(s)", n)
            # Hourly vorticity / divergence profile (kinematics_hours); the
            # first run back-fills from the observations still in the database
            try:
                n_k = store_missing_kinematics_hours(
                    db, cfg.RECEIVER_LAT, cfg.RECEIVER_LON, kin_radius,
                    max_hours=31 * 24 if first else 48, pause_sec=0.2 if first else 0.0)
                if n_k > 1:
                    hj_log.info("Hourly kinematics (vorticity): stored %d hour(s)", n_k)
            except Exception as exc:
                hj_log.warning("Hourly kinematics failed: %s", exc)
            # Heights of the pressure surfaces (collector/gnss_heights.py):
            # calibration against each new sounding, then the raw hourly
            # cells (D-values, thickness temperatures), back-filled at start
            try:
                from collector import gnss_heights as _gh
                n_c = _gh.update_calibration(db, sondes.get(),
                                             slope=bool(getattr(cfg, "GNSS_CAL_SLOPE", False)))
                if n_c:
                    hj_log.info("GNSS heights: calibration refitted with %d new sounding(s)", n_c)
                n_g = _gh.store_missing_gnss_hours(
                    db, cfg.RECEIVER_LAT, cfg.RECEIVER_LON, cfg.SOUNDING_RADIUS_KM,
                    max_hours=31 * 24 if first else 48, pause_sec=0.2 if first else 0.0)
                if n_g > 1:
                    hj_log.info("GNSS heights: stored %d hour(s)", n_g)
            except Exception as exc:
                hj_log.warning("GNSS heights failed: %s", exc)
            # The boundary layer of the hour (collector/boundary.py, from
            # 2026-10-29): wind profile, low-level jet, surface inversion;
            # the first run back-fills from the observations still stored
            try:
                from collector import boundary as _bl
                n_b = _bl.store_missing(db, max_hours=31 * 24 if first else 48,
                                        pause_sec=0.2 if first else 0.0)
                if n_b > 1:
                    hj_log.info("Boundary layer: stored %d hour(s)", n_b)
                # the hour before last once more (from 2026-11-10): the high bands
                # of its last climb-outs came after its own job; replaced only if changed
                _bl.refresh_hour(db, int(time.time() // 3600) * 3600 - 7200)
                if first:
                    # one-time (22 Nov 2026: the criterion of the surface inversion; 10 Nov 2026: its top)
                    n_i = _bl.reinvert(db)
                    if n_i:
                        hj_log.info("Boundary layer: surface inversion recomputed for %d hour(s)", n_i)
            except Exception as exc:
                hj_log.warning("Boundary layer failed: %s", exc)
            first = False
            _ss = sondes.get()
            if _ss is not None:
                try:
                    from collector.sonde_verif import run_verification
                    n_sv = run_verification(db, _ss, cfg.RECEIVER_LAT, cfg.RECEIVER_LON,
                                            cfg.SOUNDING_RADIUS_KM)
                    if n_sv:
                        hj_log.info("Sonde verification: %d row(s) added", n_sv)
                except Exception as exc:
                    hj_log.warning("Sonde verification failed: %s", exc)
            # Upper-level temperature correction learnt from the MEPS model
            # (collector/tcorr.py): relearnt every hour from the raw hourly
            # profiles; without model data the last learnt values stay in use
            try:
                from collector import tcorr as _tc
                if _tc.ENABLED:
                    _tv = _tc.update(db)
                    if _tv and (_tv["ts"] // 3600) % 24 == 0:
                        hj_log.info("Temperature correction (MEPS): %s",
                                    " ".join(f"{p} hPa {c:+.2f} K" for p, c in sorted(_tv["corr"].items())))
            except Exception as exc:
                hj_log.warning("Temperature correction failed: %s", exc)
            _hc = heading_cal.get()
            if _hc is not None and _hc.enabled:
                n_hc = _hc.save(db)
                if n_hc:
                    hj_log.info("Heading calibration: saved %d airframe(s)", n_hc)
            # GPS Aircraft page (from 2026-11-08): the flights of each completed day
            # into gps_aircraft_days, before height_series is purged
            try:
                from web.api.gps_aircraft import rollup_days as _ga_rollup
                n_ga = _ga_rollup(db)
                if n_ga:
                    hj_log.info("GPS aircraft days: %d day(s) rolled up", n_ga)
            except Exception as exc:
                hj_log.warning("GPS aircraft roll-up failed: %s", exc)
            # GPS overview (from 2026-11-08 afternoon): each pass's entry / exit
            # (gps_flights, kept 400 days; the first run back-fills height_series)
            # and the receivers' minutes up per day (gps_rx_days)
            try:
                from web.api.gps_aircraft import flights_update as _ga_fl, rx_days_update as _ga_rx
                n_fl = _ga_fl(db, (cfg.WINDSHEAR_AIRPORT_LAT, cfg.WINDSHEAR_AIRPORT_LON))
                n_rx = _ga_rx(db)
                if n_fl or n_rx:
                    hj_log.info("GPS flights: %d pass(es) stored, %d receiver day(s)", n_fl, n_rx)
            except Exception as exc:
                hj_log.warning("GPS flights update failed: %s", exc)
            if time.time() - last_purge > 86_400:
                last_purge = time.time()
                # Retention purges of the raw approach series and the departure
                # profiles; with "Archive before purge" enabled the rows are
                # first copied to the monthly archive files (skipped on error)
                from database import archive as _arc
                for table, days in (("approach_series", series_days),
                                    ("departure_series", series_days),
                                    ("departure_profiles", dep_days),
                                    ("height_series", hser_days),
                                    ("gnss_hours", gnss_days)):
                    if days <= 0:
                        continue
                    cutoff = time.time() - days * 86_400
                    try:
                        _arc.archive_before_delete(db, 0.0, cutoff, (table,))
                    except _arc.ArchiveError:
                        continue                  # logged; nothing deleted
                    cur = db.execute(f"DELETE FROM {table} WHERE ts < ?", (cutoff,))
                    db.commit()
                    if cur.rowcount:
                        hj_log.info("%s: deleted %d rows older than %g days",
                                    table, cur.rowcount, days)
            health.beat("hourly", run_ts=None)
        except Exception as exc:
            hj_log.warning("Hourly jobs error: %s", exc)
            health.fail("hourly", "hourly jobs failed", run_ts=None)
        # wake up 3 minutes after the next hour change
        now = time.time()
        time.sleep(max(60.0, (now // 3600 + 1) * 3600 + 180 - now))


def _gps_quality_sweep(
    live_state: dict,
    live_lock: threading.RLock,
    tracker: GpsQualityTracker,
    sweep_sec: float = 5.0,
    special=None,
) -> None:
    """
    Background daemon: sweeps live_state every sweep_sec seconds, feeds
    each aircraft into the GPS quality tracker, then rebuilds the live
    degraded-aircraft list.  The military / government visit log
    (collector/special_traffic.py, from 2026-11-01) runs in the same sweep.
    """
    while True:
        try:
            with live_lock:
                snapshot = list(live_state.values())
            now = time.time()
            recent = [ac for ac in snapshot if now - ac.get("last_seen", 0) < 60]
            for ac in recent:
                tracker.update(ac)
                if special is not None:
                    try:
                        special.update(ac, tracker.current_flags(ac.get("icao", "")))
                    except Exception as exc:
                        log.debug("Visit log error: %s", exc)
            tracker.prune_stale()
            tracker.rebuild_live(recent)
            if special is not None:
                special.flush()
            health.beat("gps_sweep", sweep=sweep_sec)
        except Exception as exc:
            log.debug("GPS quality sweep error: %s", exc)
            health.fail("gps_sweep", "GPS quality sweep failed")
        time.sleep(sweep_sec)


def _windshear_sweep(
    live_state: dict,
    live_lock: threading.RLock,
    tracker: WindshearTracker,
    dep_tracker: "DepartureTracker | None" = None,
) -> None:
    """
    Background daemon: sweeps live_state every 3 seconds, feeds each
    aircraft into the windshear tracker, then prunes stale entries.
    Runs independently of the SSE endpoint so the approach history is
    always current even when no browser tab is open.  The departure
    climb-out capture (collector/departures.py) runs in the same sweep.
    """
    while True:
        try:
            with live_lock:
                snapshot = list(live_state.values())
            now = time.time()
            for ac in snapshot:
                if now - ac.get("last_seen", 0) < 30:   # windshear tracker drops stale ac fast
                    tracker.update(ac)
                    if dep_tracker is not None:
                        try:
                            dep_tracker.update(ac, now)
                        except Exception as exc:
                            log.debug("Departure capture error: %s", exc)
            tracker.prune_stale()
            if dep_tracker is not None:
                dep_tracker.prune(now)
            # ramp alerts: final confirmation by the following landings (once a minute)
            upd = tracker.confirm_pending(now)
            if upd:
                _write_shear_updates(upd)
            # the alert log's new and changed entries → ws_alert_log (from 2026-12-27)
            chg = tracker.take_ws_log_changes()
            if chg:
                _store_ws_log(chg)
            health.beat("ws_sweep")
        except Exception as exc:
            log.debug("Windshear sweep error: %s", exc)
            health.fail("ws_sweep", "windshear sweep failed")
        time.sleep(3)


_WS_LOG_PRUNED = [0.0]


def _store_ws_log(entries: list) -> None:
    """The windshear alert log's new and changed entries → the ws_alert_log
    table (sweep thread; one row per log line, key (ts, id, lvl), the entry as
    JSON), so the Windshear page's log survives a restart.  Rows older than
    24 h — the log's own range — are deleted here at most once an hour."""
    from database.db import get_db
    try:
        db = get_db()
        db.executemany("INSERT OR REPLACE INTO ws_alert_log (ts, key, lvl, data) VALUES (?,?,?,?)",
                       [(e["ts"], e["id"], e["lvl"], json.dumps(e, separators=(",", ":"), default=str))
                        for e in entries])
        now = time.time()
        if now - _WS_LOG_PRUNED[0] > 3600:
            _WS_LOG_PRUNED[0] = now
            db.execute("DELETE FROM ws_alert_log WHERE ts < ?", (now - 86400,))
        db.commit()
    except Exception as exc:                              # noqa: BLE001
        log.warning("Windshear alert log not stored: %s", exc)


def _preload_ws_log(ws_tracker) -> None:
    """Windshear alerts of the last 24 h from the ws_alert_log table → the
    tracker's alert log, so the Windshear page shows them also after a restart
    (as the go-arounds, _preload_ga_events)."""
    from database.db import get_db
    try:
        db = get_db()
        t0 = time.time() - 86400
        db.execute("DELETE FROM ws_alert_log WHERE ts < ?", (t0,))
        db.commit()
        _WS_LOG_PRUNED[0] = time.time()
        rows = db.execute("SELECT data FROM ws_alert_log WHERE ts >= ? ORDER BY ts DESC LIMIT 100",
                          (t0,)).fetchall()
        ents = []
        for r in rows:
            try:
                ents.append(json.loads(r[0]))
            except Exception:                             # noqa: BLE001
                pass
        n = ws_tracker.preload_ws_log(ents)
        if n:
            log.info("Windshear alert log: %d alerts of the last 24 h restored", n)
    except Exception as exc:                              # noqa: BLE001
        log.debug("Windshear alert log not pre-loaded: %s", exc)


def _write_shear_updates(upd: list) -> None:
    """Write the windshear reports [(ts, icao, report)] whose ramp-alert
    confirmation was completed (WindshearTracker.confirm_pending) to
    approach_history — sweep thread, its own DB connection."""
    from database.db import get_db
    db = get_db()
    try:
        db.executemany("UPDATE approach_history SET shear_json = ? WHERE ts = ? AND icao = ?",
                       [(json.dumps(w, separators=(",", ":")), ts, icao) for ts, icao, w in upd])
        db.commit()
    except Exception as exc:                              # noqa: BLE001
        log.warning("Windshear confirmation not stored: %s", exc)


def _shear_confirm_backfill(ws_tracker) -> None:
    """One-off at start (after _shear_backfill, same thread): the
    confirmation of the ramp alerts by the neighbouring landings (from
    27 Oct 2026, collector/shear.py confirmation()) for the stored landings
    whose report has a ramp at advisory strength but no final confirmation
    yet — older landings, and those whose window passed while the server was
    down.  Read in time order per runway direction; updates in one batch and
    on the landings in RAM."""
    from database.db import get_db
    from collector import shear as _shear
    sl = logging.getLogger("modes.windshear")
    try:
        t_start = time.time()
        db = get_db()
        rows = db.execute("SELECT id, ts, icao, runway, shear_json FROM approach_history "
                          "WHERE shear_json IS NOT NULL ORDER BY ts").fetchall()
        by_dir: dict = {}
        for r in rows:
            try:
                w = json.loads(r["shear_json"])
            except ValueError:
                continue
            by_dir.setdefault(_shear.rwy_dir(r["runway"]), []).append((r["ts"], r["id"], r["icao"], w))
        cut = time.time() - _shear.CONFIRM_WINDOW_SEC - 120
        win = _shear.CONFIRM_WINDOW_SEC
        upd, done = [], {}
        for lst in by_dir.values():
            for i, (ts, rid, icao, w) in enumerate(lst):
                if ts > cut or (w.get("cf") or {}).get("fin") or _shear.alert_ramp(w)[1] is None:
                    continue
                j0 = i
                while j0 > 0 and lst[j0 - 1][0] >= ts - win:
                    j0 -= 1
                j1 = i
                while j1 + 1 < len(lst) and lst[j1 + 1][0] <= ts + win:
                    j1 += 1
                before = [x[3] for x in lst[j0:i] if x[0] < ts]
                after = [x[3] for x in lst[i + 1:j1 + 1] if x[0] > ts]
                cf = _shear.confirmation(w, before, after)
                if cf:
                    w["cf"] = cf
                    upd.append((json.dumps(w, separators=(",", ":")), rid))
                    done[(int(ts), icao)] = w
        if upd:
            db.executemany("UPDATE approach_history SET shear_json = ? WHERE id = ?", upd)
            db.commit()
            ws_tracker.attach_shear(done)
        sl.info("Windshear alert confirmation back-filled for %d landing(s) in %.1f s",
                len(upd), time.time() - t_start)
    except Exception as exc:                              # noqa: BLE001
        sl.warning("Windshear confirmation back-fill failed: %s", exc)


def _shear_startup(ws_tracker) -> None:
    """Startup thread: windshear report back-fill, then the confirmation
    back-fill, then (once) the detection v8 shadow back-fill and (once) the
    fine headwind profiles."""
    _shear_backfill(ws_tracker)
    _shear_confirm_backfill(ws_tracker)
    _shear_v8_backfill(ws_tracker)
    _hp_backfill(ws_tracker)


# maintenance_config: the one-time back-fill below is done.  "_2" from 5 Nov 2026: run once
# more — the report version 9 back-fill of 4 Nov 2026 dropped "hp" from the stored departures
HP_BACKFILL_KEY = "ws_hp_backfill_2"


def _hp_backfill(ws_tracker=None) -> None:
    """One-time at start (from 2026-10-31): the fine headwind profile "hp"
    (collector/shear.py analyze: 100-ft bins 200–5 000 ft) in the windshear
    report of the stored landings and departures that have a raw series —
    for the Time–height section's flight columns.  v8 where the series has
    ADS-B ground speed, else v7.  Batches of 100 with short pauses; marked
    done in maintenance_config."""
    from database.db import get_db
    from collector import shear as _shear
    from collector.windshear import WindshearTracker
    sl = logging.getLogger("modes.windshear")
    try:
        db = get_db()
        try:
            if db.execute("SELECT value FROM maintenance_config WHERE key = ?", (HP_BACKFILL_KEY,)).fetchone():
                return
        except Exception:                                 # noqa: BLE001  (older database)
            return
        t0 = time.time()
        n = 0
        done: dict = {}                 # landings: also put on the reports in RAM
        for main, ser in (("approach_history", "approach_series"), ("departure_profiles", "departure_series")):
            todo = db.execute(f"SELECT m.id, m.ts, m.icao FROM {main} m WHERE m.shear_json IS NOT NULL "
                              f"AND EXISTS (SELECT 1 FROM {ser} s WHERE s.ts = m.ts AND s.icao = m.icao) "
                              f"ORDER BY m.ts").fetchall()
            for i in range(0, len(todo), 100):
                upd = []
                for rid, ts, icao in todo[i:i + 100]:
                    try:
                        row = db.execute(f"SELECT m.shear_json, s.data FROM {main} m JOIN {ser} s "
                                         f"ON s.ts = m.ts AND s.icao = m.icao WHERE m.id = ?", (rid,)).fetchone()
                        rep = json.loads(row[0])
                        if not isinstance(rep, dict) or "hp" in rep:
                            continue
                        d = WindshearTracker.decode_series(row[1])
                        b50 = _rows(d, "b50", ("t", "roll", "trate", "trk", "gs", "tas", "alt"))
                        sw = _rows(d, "sw", ("t", "alt", "palt", "dthr", "xt"))
                        a = (_shear.analyze_v8(b50, _rows(d, "b60", ("t", "ias", "hdg", "vri", "vrb", "mach", "alt")),
                                               _rows(d, "v19", ("t", "gs", "trk", "vr", "alt")), sw)
                             if (d.get("v19") or {}).get("t") else None) or _shear.analyze(b50, sw)
                        if a and a.get("hp"):
                            rep["hp"] = a["hp"]
                            upd.append((json.dumps(rep, separators=(",", ":")), rid))
                            if main == "approach_history":
                                done[(int(ts), icao)] = rep
                    except Exception as exc:              # noqa: BLE001
                        sl.debug("Headwind profile back-fill failed for %s: %s", rid, exc)
                if upd:
                    db.executemany(f"UPDATE {main} SET shear_json = ? WHERE id = ?", upd)
                    db.commit()
                    n += len(upd)
                time.sleep(0.3)
        db.execute("INSERT OR REPLACE INTO maintenance_config (key, value) VALUES (?, ?)", (HP_BACKFILL_KEY, "1"))
        db.commit()
        if ws_tracker is not None and done:
            ws_tracker.attach_shear(done)
        sl.info("Fine headwind profiles back-filled for %d landing(s) / departure(s) in %.0f s", n, time.time() - t0)
    except Exception as exc:                              # noqa: BLE001
        sl.warning("Headwind profile back-fill failed: %s", exc)


V8_BACKFILL_KEY = "ws_v8_backfill"     # maintenance_config: the one-time back-fill below is done


class _SkipV8(Exception):
    """A landing whose report is already of version 8 (v8 back-fill)."""


def _shear_v8_backfill(ws_tracker) -> None:
    """One-time at start (from 2026-10-30): the detection v8 SHADOW result
    (collector/shear.py analyze_v8 — both airspeed registers against the ADS-B
    ground speed) for the stored landings ("v8" in shear_json) and departures
    ("trial8") whose raw series have ADS-B ground speed (stored from
    24 Oct 2026), so that v8 can be compared with v7 from the start.  The
    reference flights and the band comparison are those of each stored report
    (the band comparison is v7's, unchanged); in time order, so a flight
    without its own ISA deviation takes that of the flights within ±1 h.  The
    last 30 minutes are left to the live tracker.  Marked done in
    maintenance_config, so it runs once.  Background thread, low priority."""
    from collections import deque
    from database.db import get_db
    from collector import shear as _shear
    from collector.windshear import WindshearTracker
    sl = logging.getLogger("modes.windshear")
    try:
        db = get_db()
        try:
            if db.execute("SELECT value FROM maintenance_config WHERE key = ?", (V8_BACKFILL_KEY,)).fetchone():
                return
        except Exception:                                 # noqa: BLE001  (older database)
            return
        t_start = time.time()
        t_end = t_start - 1800
        t_from = 1792868400.0 - _shear.BAND_WINDOW_SEC    # 24 Oct 2026 19:00 UTC: before the first ADS-B GS
        land = db.execute(
            """SELECT h.id, h.ts, h.icao, h.runway, h.rwy_heading, h.prof_json, h.shear_json, s.data
               FROM approach_history h LEFT JOIN approach_series s ON s.ts = h.ts AND s.icao = h.icao
               WHERE h.ts >= ? AND h.ts < ? ORDER BY h.ts""", (t_from, t_end)).fetchall()
        dep = db.execute(
            """SELECT p.id, p.ts, p.track, p.lat, p.lon, p.prof_json, p.shear_json, s.data
               FROM departure_profiles p LEFT JOIN departure_series s ON s.ts = p.ts AND s.icao = p.icao
               WHERE p.ts >= ? AND p.ts < ? AND p.ga = 0 ORDER BY p.ts""", (t_from, t_end)).fetchall()
        events = sorted([(r["ts"], 0, r) for r in land] + [(r["ts"], 1, r) for r in dep],
                        key=lambda e: (e[0], e[1]))
        hist: deque = deque()
        dts: deque = deque(maxlen=200)
        done: dict = {}
        b_land, b_dep = [], []

        def rows(d, key, cols):
            b = d.get(key) or {}
            return list(zip(*(b.get(c, []) for c in cols))) if b.get("t") else []

        def fallback(ts):
            v = sorted(x for t, x in dts if abs(t - ts) <= 3600)
            return v[len(v) // 2] if len(v) >= 3 else None

        for i, (ts, kind, row) in enumerate(events):
            while hist and hist[0]["ts"] < ts - _shear.BAND_WINDOW_SEC:
                hist.popleft()
            try:
                prof = json.loads(row["prof_json"]) if row["prof_json"] else None
            except ValueError:
                prof = None
            if row["data"] and row["shear_json"]:
                try:
                    d = WindshearTracker.decode_series(row["data"])
                    if (d.get("v19") or {}).get("t"):
                        rep = json.loads(row["shear_json"])
                        refs = _shear.vec_refs(hist, ts)
                        if kind == 0 and rep.get("v", 0) >= 8:
                            raise _SkipV8              # already a v8 report (from 31 Oct 2026)
                        if kind == 0:
                            rwy, hdg, band = row["runway"], row["rwy_heading"], rep.get("band")
                        else:
                            rwy, hdg = ws_tracker._dep_runway(row["lat"], row["lon"], row["track"])
                            band = None
                        a8 = _shear.analyze_v8(
                            rows(d, "b50", ("t", "roll", "trate", "trk", "gs", "tas", "alt")),
                            rows(d, "b60", ("t", "ias", "hdg", "vri", "vrb", "mach", "alt")),
                            rows(d, "v19", ("t", "gs", "trk", "vr", "alt")),
                            rows(d, "sw", ("t", "alt", "palt", "dthr", "xt")),
                            ws_tracker._thr_ft(rwy), fallback(ts))
                        if a8 is not None:
                            info = a8.get("v8") or {}
                            if info.get("dTsrc") == "own" and info.get("dT") is not None:
                                dts.append((ts, info["dT"]))
                            v8 = _shear.v8_report(a8, band, refs, hdg)
                            if kind == 0:
                                rep["v8"] = v8
                                b_land.append((json.dumps(rep, separators=(",", ":")), row["id"]))
                                done[(int(ts), row["icao"])] = rep
                            else:
                                rep["trial8"] = v8
                                b_dep.append((json.dumps(rep, separators=(",", ":")), row["id"]))
                except _SkipV8:
                    pass
                except Exception as exc:                  # noqa: BLE001
                    sl.debug("Windshear v8 back-fill failed at %s: %s", ts, exc)
            bv = _shear.vec_bands(prof, 1)
            if bv:
                hist.append({"ts": ts, "bv": bv, "ph": "arr" if kind == 0 else "dep",
                             "hdg": row["rwy_heading"] if kind == 0 else row["track"]})
            if len(b_land) >= 100 or len(b_dep) >= 100:
                db.executemany("UPDATE approach_history SET shear_json = ? WHERE id = ?", b_land)
                db.executemany("UPDATE departure_profiles SET shear_json = ? WHERE id = ?", b_dep)
                db.commit()
                b_land, b_dep = [], []
                time.sleep(0.2)
            if i % 50 == 49:
                time.sleep(0.05)
        db.executemany("UPDATE approach_history SET shear_json = ? WHERE id = ?", b_land)
        db.executemany("UPDATE departure_profiles SET shear_json = ? WHERE id = ?", b_dep)
        db.execute("INSERT OR REPLACE INTO maintenance_config (key, value) VALUES (?, ?)", (V8_BACKFILL_KEY, "1"))
        db.commit()
        n_ram = ws_tracker.attach_shear(done)
        sl.info("Windshear detection v8 (shadow) back-filled for %d landing(s) (%d in RAM) and the departures "
                "in %.0f s", len(done), n_ram, time.time() - t_start)
    except Exception as exc:                              # noqa: BLE001
        sl.warning("Windshear v8 back-fill failed: %s", exc)


def _edr_json(series_blob, dep: bool = False) -> str | None:
    """Turbulence (EDR) record of a flight from its raw reply series
    (collector/edr.py, from 2026-10-29) as JSON, or None; departures use the
    climb up to 5 000 ft (edr.DEP_TOP_FT, from 2026-10-29)."""
    from collector import edr as _edr
    rec = _edr.from_blob(series_blob, top_ft=_edr.DEP_TOP_FT if dep else None, dep=dep)
    return json.dumps(rec, separators=(",", ":")) if rec else None


# maintenance_config: the one-time pass below is done
EDR_SPIKE_KEY = "edr_spike_backfill"


def _edr_spike_backfill(db, el) -> None:
    """One-time (from 2026-12-28, EDR record version 4): the stored landings
    and departures whose raw series has a reply with a ground speed standing
    alone (collector/edr.py _despike — one wrong ground speed made EDR 1.06
    of a calm landing on 17 Dec 2026) get their turbulence computed again.
    Every stored series is read once (batches of 100 with short pauses); only
    the few flights concerned are written.  Marked done in
    maintenance_config."""
    from collector import edr as _edr
    from collector.windshear import WindshearTracker
    try:
        if db.execute("SELECT value FROM maintenance_config WHERE key = ?", (EDR_SPIKE_KEY,)).fetchone():
            return
    except Exception:                                     # noqa: BLE001  (older database)
        return
    t0 = time.time()
    n_seen = n_spike = n_upd = 0
    for main, ser in (("approach_history", "approach_series"), ("departure_profiles", "departure_series")):
        dep = main == "departure_profiles"
        todo = db.execute(f"SELECT m.id, m.ts, m.icao FROM {main} m WHERE m.edr_json IS NOT NULL "
                          f"AND EXISTS (SELECT 1 FROM {ser} s WHERE s.ts = m.ts AND s.icao = m.icao) "
                          f"ORDER BY m.ts DESC").fetchall()
        for i in range(0, len(todo), 100):
            upd = []
            for rid, ts, icao in todo[i:i + 100]:
                try:
                    row = db.execute(f"SELECT m.edr_json, s.data FROM {main} m JOIN {ser} s "
                                     f"ON s.ts = m.ts AND s.icao = m.icao WHERE m.id = ?", (rid,)).fetchone()
                    n_seen += 1
                    if not row or not row[1] or not _edr.spike_count(WindshearTracker.decode_series(row[1])):
                        continue
                    n_spike += 1
                    new = _edr_json(row[1], dep) or '{"v":%d,"m":null}' % _edr.VERSION
                    if new != row[0]:
                        upd.append((new, rid))
                except Exception:                         # noqa: BLE001  (a damaged blob)
                    continue
            if upd:
                db.executemany(f"UPDATE {main} SET edr_json = ? WHERE id = ?", upd)
                db.commit()
                n_upd += len(upd)
            time.sleep(0.2)
    db.execute("INSERT OR REPLACE INTO maintenance_config (key, value) VALUES (?, ?)", (EDR_SPIKE_KEY, "1"))
    db.commit()
    el.info("Turbulence (EDR): %d stored flights checked for a lone reply in %.0f s — %d found, %d recomputed",
            n_seen, time.time() - t0, n_spike, n_upd)


def _edr_backfill() -> None:
    """Startup thread (from 2026-10-29): the turbulence (EDR) of the stored
    landings and departures that have a raw reply series but no EDR yet (or
    one of an older method version) — the series are kept
    APPROACH_SERIES_DAYS, so after an update the last 90 days are filled in.
    Small batches with short pauses, so the Pi's collector is not disturbed.
    From 2026-11-23 (record version 3): a record of an earlier version that
    has a value and is unchanged by the new version (edr.KEEP_VERSIONS) is
    left as it is — only the flights without a value are computed again, so
    the update writes about a quarter of the rows and not all of them."""
    from database.db import get_db
    from collector import edr as _edr
    el = logging.getLogger("modes.edr")
    try:
        time.sleep(60)
        t0 = time.time()
        db = get_db()
        n_done = 0
        for main, ser in (("approach_history", "approach_series"), ("departure_profiles", "departure_series")):
            # ids first, the blobs (about 10 kB each) batch by batch
            keep = "".join(f" AND NOT (instr(m.edr_json, '\"v\":{int(v)},') > 0 "
                           f"AND instr(m.edr_json, '\"m\":null') = 0)" for v in _edr.KEEP_VERSIONS)
            todo = db.execute(
                f"SELECT m.id, m.ts, m.icao FROM {main} m "
                f"WHERE (m.edr_json IS NULL OR (instr(m.edr_json, '\"v\":{_edr.VERSION},') = 0{keep})) "
                f"AND EXISTS (SELECT 1 FROM {ser} s WHERE s.ts = m.ts AND s.icao = m.icao) "
                f"ORDER BY m.ts DESC").fetchall()
            for i in range(0, len(todo), 50):
                upd = []
                for rid, ts, icao in todo[i:i + 50]:
                    b = db.execute(f"SELECT data FROM {ser} WHERE ts = ? AND icao = ?", (ts, icao)).fetchone()
                    # no value (too few straight replies): a marker, so it is not tried again
                    upd.append((_edr_json(b[0] if b else None, main == "departure_profiles")
                                or '{"v":%d,"m":null}' % _edr.VERSION, rid))
                db.executemany(f"UPDATE {main} SET edr_json = ? WHERE id = ?", upd)
                db.commit()
                n_done += len(upd)
                time.sleep(0.5)
        if n_done:
            el.info("Turbulence (EDR) back-filled for %d landing(s) / departure(s) in %.0f s",
                    n_done, time.time() - t0)
        _edr_spike_backfill(db, el)
    except Exception as exc:                              # noqa: BLE001
        el.warning("EDR back-fill failed: %s", exc)


def _dep_hiband_backfill() -> None:
    """Startup thread (from 2026-10-30, one-time): the departure bands went
    from 3 000 to 5 000 ft (collector/departures.py DEP_BANDS) — the stored
    climb-outs whose raw series reach that high get the temperatures of the
    bands 3 200–5 000 ft, and the boundary-layer hours of those flights are
    computed again.  Marked done in maintenance_config, so it runs once."""
    from database.db import get_db
    from collector import departures as _dep
    from collector import boundary as _bl
    dl = logging.getLogger("modes.departures")
    try:
        time.sleep(90)
        t0 = time.time()
        db = get_db()
        n, hours = _dep.backfill_high_bands(db, pause_sec=0.2)
        n_h = _bl.recompute(db, hours, pause_sec=0.1) if hours else 0
        if n:
            dl.info("Departure bands to 5 000 ft: back-filled %d climb-out(s), boundary layer of %d hour(s) "
                    "recomputed in %.0f s", n, n_h, time.time() - t0)
    except Exception as exc:                              # noqa: BLE001
        dl.warning("Departure 5 000 ft back-fill failed: %s", exc)


def _on_departure_committed(record: dict) -> None:
    """Write one departure climb-out profile (collector/departures.py) to
    departure_profiles — called from the windshear sweep thread."""
    from database.db import get_db
    db = get_db()
    try:
        db.execute(
            """INSERT INTO departure_profiles
               (ts, t_start, icao, callsign, registration, aircraft_type, qnh_hpa,
                track, lat, lon, ga, prof_json, shear_json, edr_json)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (record["ts"], record.get("t_start"), record["icao"], record.get("callsign"),
             record.get("registration"), record.get("aircraft_type"), record.get("qnh_hpa"),
             record.get("track"), record.get("lat"), record.get("lon"),
             1 if record.get("ga") else 0,
             json.dumps(record["prof"], separators=(",", ":")),
             json.dumps(record["shear"], separators=(",", ":")) if record.get("shear") else None,
             _edr_json(record.get("series"), dep=True)))
        # raw climb-out series (research data, from 2026-10-27; retention
        # APPROACH_SERIES_DAYS like the approach series) — same transaction
        if record.get("series"):
            db.execute("INSERT INTO departure_series (ts, icao, runway, data) VALUES (?,?,?,?)",
                       (record["ts"], record["icao"], record.get("runway"), record["series"]))
        db.commit()
    except Exception as exc:
        log.warning("departure_profiles DB write failed: %s", exc)


def _on_departure_high(ts: float, icao: str, bands: dict) -> None:
    """The temperatures of the bands 5 200–10 000 ft of a climb-out already
    stored (collector/departures.py, the high part of the climb, from
    2026-11-10) → added to its prof_json: one UPDATE.  For the inversion aloft
    of the Pilot page (collector/boundary.py "ta")."""
    from database.db import get_db
    db = get_db()
    try:
        row = db.execute("SELECT id, prof_json FROM departure_profiles WHERE ts = ? AND icao = ?",
                         (ts, icao)).fetchone()
        if not row:
            return
        prof = json.loads(row[1]) if row[1] else {}
        prof.update(bands)
        db.execute("UPDATE departure_profiles SET prof_json = ? WHERE id = ?",
                   (json.dumps(prof, separators=(",", ":")), row[0]))
        db.commit()
    except Exception as exc:
        log.warning("departure_profiles high bands write failed: %s", exc)


def _preload_dep_refs(ws_tracker) -> None:
    """Climb-out profiles of the last 45 min → the band comparison references
    of the windshear tracker (so a restart does not leave the comparison
    without them)."""
    from database.db import get_db
    try:
        rows = get_db().execute(
            "SELECT ts, prof_json, track, json_extract(shear_json, '$.gq'), json_extract(shear_json, '$.tb') "
            "FROM departure_profiles "
            "WHERE ts >= ? AND ga = 0 AND prof_json IS NOT NULL", (time.time() - 2700,)).fetchall()
        # "gbad": the climb's bands with a degraded GNSS (GNSS gate, from 4 Nov 2026) and an
        # older ATR's bands flown after its first turn ("tb", from 13 Nov 2026)
        ws_tracker.preload_dep_refs([{"ts": r[0], "prof": json.loads(r[1]), "ph": "dep", "hdg": r[2],
                                      "gbad": sorted(set(json.loads(r[3]) if r[3] else ())
                                                     | set(json.loads(r[4]) if r[4] else ())) or None}
                                     for r in rows])
    except Exception as exc:                              # noqa: BLE001
        log.debug("Departure windshear references not loaded: %s", exc)


def _seed_ws_day(ws_tracker) -> None:
    """Today's (UTC) windshear reports from the DB → the status line of the
    Windshear page (counts, levels, strongest values survive a restart)."""
    from database.db import get_db
    try:
        t0 = time.time() // 86400 * 86400
        db = get_db()
        recs = []
        for ts, cs, sj in db.execute("SELECT ts, callsign, shear_json FROM approach_history "
                                     "WHERE ts >= ? AND shear_json IS NOT NULL", (t0,)):
            recs.append(("arr", ts, cs, json.loads(sj)))
        for ts, cs, sj in db.execute("SELECT ts, callsign, shear_json FROM departure_profiles "
                                     "WHERE ts >= ? AND ga = 0 AND shear_json IS NOT NULL", (t0,)):
            recs.append(("dep", ts, cs, json.loads(sj)))
        ws_tracker.seed_day(recs)
    except Exception as exc:                              # noqa: BLE001
        log.debug("Windshear day statistics not seeded: %s", exc)


def _on_go_around(ev: dict) -> None:
    """Callback wired into WindshearTracker.on_go_around: one row in the
    go_arounds table per go-around (a few a day)."""
    from database.db import get_db
    try:
        db = get_db()
        db.execute("INSERT INTO go_arounds (ts, icao, callsign, aircraft_type, runway, alt_ft, "
                   "count, low, ws) VALUES (?,?,?,?,?,?,?,?,?)",
                   (ev["ts"], ev["icao"], ev.get("callsign"), ev.get("ac_type"), ev.get("rwy"),
                    ev.get("alt_ft"), ev.get("count"), 1 if ev.get("low") else 0, ev.get("ws")))
        db.commit()
    except Exception as exc:                              # noqa: BLE001
        log.warning("go_arounds DB write failed: %s", exc)


_NOPOS_BUF: list = []
_NOPOS_T0 = [0.0]


def _on_blind_event(row: dict) -> None:
    """Callback of the position-free approach logic (collector/
    blind_approach.py, from 2026-11-19): one nopos_log row per event.  The
    rows of the check (about 200 a day) are written in batches — at 20 rows,
    after 10 minutes or with the next record made without a position."""
    from database.db import get_db
    info = {k: v for k, v in row.items()
            if k not in ("ts", "icao", "callsign", "aircraft_type", "kind", "result", "runway", "true_rwy")
            and v is not None}
    if not _NOPOS_BUF:
        _NOPOS_T0[0] = time.time()
    _NOPOS_BUF.append((row.get("ts") or time.time(), row.get("icao", ""), row.get("callsign"),
                       row.get("aircraft_type"), row.get("kind", ""), row.get("result", ""),
                       row.get("runway"), row.get("true_rwy"),
                       json.dumps(info, separators=(",", ":")) if info else None))
    if len(_NOPOS_BUF) < 20 and time.time() - _NOPOS_T0[0] < 600 and row.get("kind") != "blind":
        return
    rows = list(_NOPOS_BUF)
    del _NOPOS_BUF[:]
    try:
        db = get_db()
        db.executemany("INSERT INTO nopos_log (ts, icao, callsign, aircraft_type, kind, result, "
                       "runway, true_rwy, info_json) VALUES (?,?,?,?,?,?,?,?,?)", rows)
        db.commit()
    except Exception as exc:                              # noqa: BLE001
        log.warning("nopos_log DB write failed: %s", exc)


def _ga_fix_landings() -> None:
    """Landings stored with go_arounds 0 although the go_arounds table has a
    go-around of the same aircraft in the 2 h before (and after its previous
    landing) get that count (from 2026-10-31).  Before, the count was kept in
    RAM only and a restart between the go-around and the landing lost it
    (FIN20, 31 Oct 2026).  Runs at every start before the history is pre-loaded;
    only a few rows are checked (aircraft that had a go-around)."""
    from database.db import get_db
    try:
        db = get_db()
        g0 = db.execute("SELECT MIN(ts) FROM go_arounds").fetchone()[0]
        if g0 is None:
            return
        rows = db.execute(
            "SELECT id, ts, icao, callsign FROM approach_history "
            "WHERE ts > ? AND COALESCE(go_arounds, 0) = 0 "
            "AND icao IN (SELECT DISTINCT icao FROM go_arounds)", (g0,)).fetchall()
        fixed = []
        for rid, ts, icao, cs in rows:
            prev = db.execute("SELECT MAX(ts) FROM approach_history WHERE icao = ? AND ts < ?",
                              (icao, ts)).fetchone()[0] or 0.0
            n = db.execute("SELECT COUNT(*) FROM go_arounds WHERE icao = ? AND ts < ? AND ts > ?",
                           (icao, ts, max(prev, ts - 7200))).fetchone()[0]
            if n:
                db.execute("UPDATE approach_history SET go_arounds = ? WHERE id = ?", (n, rid))
                fixed.append(f"{cs or icao} {time.strftime('%d.%m %H:%M', time.gmtime(ts))} ×{n}")
        if fixed:
            db.commit()
            log.info("Go-arounds: count restored for %d stored landing(s): %s",
                     len(fixed), ", ".join(fixed))
    except Exception as exc:                              # noqa: BLE001
        log.warning("Go-around count repair skipped: %s", exc)


def _preload_ga_events(ws_tracker) -> None:
    """Go-arounds of the last 24 h → the tracker's event list, so the
    Windshear page's alert log shows them also after a restart."""
    from database.db import get_db
    try:
        rows = get_db().execute(
            "SELECT ts, icao, callsign, aircraft_type, runway, alt_ft, count, low, ws "
            "FROM go_arounds WHERE ts >= ? ORDER BY ts", (time.time() - 86400,)).fetchall()
        ws_tracker.preload_ga_events([
            {"type": "go_around", "ts": r[0], "icao": r[1], "callsign": r[2], "ac_type": r[3],
             "rwy": r[4] or "?", "alt_ft": r[5], "count": r[6] or 1, "low": bool(r[7]),
             "ws": r[8] or "none"} for r in rows])
    except Exception as exc:                              # noqa: BLE001
        log.debug("Go-arounds not pre-loaded: %s", exc)


def _on_approach_committed(record: dict) -> None:
    """
    Callback wired into WindshearTracker.on_approach_committed.

    Called from the ws_sweep thread each time an APPROACHING aircraft goes
    stale (assumed landed).  Writes the approach record to the persistent
    approach_history table using the sweep thread's own thread-local DB
    connection (get_db() is thread-local so this is safe).
    """
    from database.db import get_db
    db   = get_db()
    ts   = record.get("ts", time.time())
    t    = time.gmtime(ts)
    date = f"{t.tm_year:04d}-{t.tm_mon:02d}-{t.tm_mday:02d}"
    try:
        db.execute(
            """INSERT INTO approach_history
               (ts, date_utc, time_utc, icao, callsign, registration,
                aircraft_type, runway, rwy_heading, bands_json, go_arounds, qnh_hpa,
                gnss_json, rough_json, prof_json, shear_json, edr_json)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                ts,
                date,
                record.get("time_utc", ""),
                record.get("icao", ""),
                record.get("callsign"),
                record.get("registration"),
                record.get("aircraft_type"),
                record.get("runway", "?"),
                record.get("rwy_heading"),
                json.dumps(record.get("bands", {})),
                record.get("go_arounds", 0),
                record.get("qnh_hpa"),
                (json.dumps(record["gnss"], separators=(",", ":"))
                 if record.get("gnss") else None),
                (json.dumps(record["rough"], separators=(",", ":"))
                 if record.get("rough") else None),
                (json.dumps(record["prof"], separators=(",", ":"))
                 if record.get("prof") else None),
                (json.dumps(record["shear"], separators=(",", ":"))
                 if record.get("shear") else None),
                # turbulence (EDR) from the raw reply series (from 2026-10-29)
                _edr_json(record.get("series")),
            ),
        )
        # Raw reply series (research data, retention APPROACH_SERIES_DAYS) —
        # same transaction, so no extra commit
        if record.get("series"):
            db.execute(
                "INSERT INTO approach_series (ts, icao, runway, data) VALUES (?,?,?,?)",
                (ts, record.get("icao", ""), record.get("runway"), record["series"]))
        db.commit()
    except Exception as exc:
        log.warning("approach_history DB write failed: %s", exc)


def _heading_cal_bootstrap(hc) -> None:
    """One-off: learn the heading offsets from the stored observations of the
    last HEADING_CAL_BOOTSTRAP_DAYS when the heading_cal table is empty
    (first start with the feature), then save them."""
    from database.db import get_db as _get_db
    hc_log = logging.getLogger("modes.heading_cal")
    try:
        t0 = time.time()
        time.sleep(20)                      # let the collector start first
        db = _get_db()
        n = hc.bootstrap(db, typ_fn=lambda icao: aircraft_db.lookup(icao)[1])
        hc.save(db)
        s = hc.summary(include_airframes=False)
        hc_log.info("Heading calibration bootstrap: %d airframe(s) from the last %g days "
                    "(%d calibrated, %d excluded, fleet median %s°) in %.0f s",
                    n, hc.bootstrap_days, s["calibrated"], s["excluded"],
                    s["fleet_median_deg"], time.time() - t0 - 20)
    except Exception as exc:
        hc_log.warning("Heading calibration bootstrap failed: %s", exc)


def _preload_approach_history(ws_tracker, db_path: str, hours: int = 24) -> None:
    """
    Load the last `hours` of approach records from the DB into the tracker's
    RAM list on startup.  Called once from main() before the sweep thread
    starts so the RAM list is immediately populated (no wait for first landing).
    """
    from database.db import get_db
    cutoff = time.time() - hours * 3600
    try:
        db   = get_db()
        rows = db.execute(
            """SELECT ts, time_utc, icao, callsign, registration,
                      aircraft_type, runway, rwy_heading, bands_json, go_arounds,
                      gnss_json, rough_json, prof_json, shear_json
               FROM approach_history
               WHERE ts > ?
               ORDER BY ts DESC
               LIMIT 500""",
            (cutoff,),
        ).fetchall()
        records = [
            {
                "ts":           row["ts"],
                "time_utc":     row["time_utc"],
                "icao":         row["icao"],
                "callsign":     row["callsign"],
                "registration": row["registration"],
                "aircraft_type": row["aircraft_type"],
                "runway":       row["runway"],
                "rwy_heading":  row["rwy_heading"],
                "bands":        json.loads(row["bands_json"]),
                "go_arounds":   row["go_arounds"] if row["go_arounds"] is not None else 0,
                "gnss":         json.loads(row["gnss_json"]) if row["gnss_json"] else None,
                "rough":        json.loads(row["rough_json"]) if row["rough_json"] else None,
                "prof":         json.loads(row["prof_json"]) if row["prof_json"] else None,
                "shear":        json.loads(row["shear_json"]) if row["shear_json"] else None,
            }
            for row in rows
        ]
        ws_tracker.preload_approach_history(records)
    except Exception as exc:
        log.warning("approach_history preload failed: %s", exc)


def _rows(d: dict, key: str, cols: tuple) -> list:
    """Rows of one part of a decoded raw series (WindshearTracker.decode_series)."""
    b = d.get(key) or {}
    return list(zip(*(b.get(c, []) for c in cols))) if b.get("t") else []


def _dt_near(dts, ts: float):
    """Median ISA deviation of the flights within ±1 h (≥ 3) from (ts, dT) pairs, else None."""
    v = sorted(x for t, x in dts if abs(t - ts) <= 3600)
    return v[len(v) // 2] if len(v) >= 3 else None


def _shear_backfill(ws_tracker) -> None:
    """One-off at start: windshear reports (detection v2, collector/shear.py)
    for the stored landings and departures that have none or an older version
    (REPORT_V; 3 = band comparison on the wind vector, from 24 Oct 2026).
    Landings without a report need their raw reply series (approach_series,
    kept APPROACH_SERIES_DAYS) for the ramps; a landing with an older report
    keeps its ramps and gets the new band comparison.  Departures get the band
    comparison of their climb-out profile; 4 (from 26 Oct 2026) re-levels the
    ramp advisories against the reference profile; 5 (from 27 Oct 2026) redoes
    the band comparison by flight phase; 6 (27 Oct 2026, evening) with the
    higher band limits of turboprop departures (TP_DEP_SCALE); 10 (5 Nov 2026)
    those limits by height (TP_DEP_SCALE_HI from TP_DEP_HI_FT); 11 (13 Nov 2026)
    the second register of detection v8 with BDS 5,0 replies up to 5 s apart
    (shear.V8_OFF_GAP), and the bands of an ATR 42 / 72-500 climb-out flown after
    its first turn left out (shear.turned_bands, from the stored series); 12 (15 Nov
    2026) an advisory from a ramp needs a headwind change of at least 10 kt
    (shear.RAMP_ADV_MIN_DV) and the confirmation carries its verdict "c"
    (shear.confirmed).  In time order, so each flight is
    compared with the landings and departures before it; written in batches,
    then put on the landings in RAM.  Background thread, low priority."""
    from collections import deque
    from database.db import get_db
    from collector import shear as _shear
    from collector.windshear import WindshearTracker
    sl = logging.getLogger("modes.windshear")
    V = _shear.REPORT_V
    # the report's own version (from 31 Oct 2026 by json_extract: the shadow
    # results inside a report — "v8" 30–31 Oct, "trial8" — carry a "v" of their own)
    old = f"COALESCE(json_extract(shear_json, '$.v'), 0) < {V}"
    try:
        time.sleep(30)                      # let the collector start first
        t_start = time.time()
        db = get_db()
        f1 = db.execute(
            f"""SELECT MIN(h.ts) FROM approach_history h
               WHERE (h.shear_json IS NULL
                      AND EXISTS (SELECT 1 FROM approach_series s WHERE s.ts = h.ts AND s.icao = h.icao))
                  OR (h.shear_json IS NOT NULL AND {old.replace('shear_json', 'h.shear_json')})""").fetchone()[0]
        f2 = db.execute(f"""SELECT MIN(ts) FROM departure_profiles
                            WHERE ga = 0 AND (shear_json IS NULL OR {old})""").fetchone()[0]
        first = min([x for x in (f1, f2) if x is not None], default=None)
        if first is None:
            return
        t_from = first - _shear.BAND_WINDOW_SEC
        land = db.execute(
            """SELECT h.id, h.ts, h.icao, h.runway, h.rwy_heading, h.prof_json, h.shear_json, h.gnss_json, s.data
               FROM approach_history h LEFT JOIN approach_series s ON s.ts = h.ts AND s.icao = h.icao
               WHERE h.ts >= ? ORDER BY h.ts""", (t_from,)).fetchall()
        dep = db.execute(
            """SELECT id, ts, icao, track, lat, lon, prof_json, shear_json, aircraft_type FROM departure_profiles
               WHERE ts >= ? AND ga = 0 ORDER BY ts""", (t_from,)).fetchall()
        events = sorted([(r["ts"], 0, r) for r in land] + [(r["ts"], 1, r) for r in dep],
                        key=lambda e: (e[0], e[1]))
        hist: deque = deque()
        dts: deque = deque(maxlen=200)          # ISA deviations of the flights (v8)
        done: dict = {}

        def dep_turned(row) -> list:
            """The bands of an ATR's climb-out flown after its first turn (REPORT_V 11):
            as stored with a report of that version, else from the raw series."""
            if (row["aircraft_type"] or "").upper() not in _shear.TP_DEP_TURN_TYPES:
                return []
            try:
                sj = (json.loads(row["shear_json"]) if row["shear_json"] else None) or {}
                if sj.get("v", 0) >= 11:
                    return [int(b) for b in sj.get("tb") or ()]
                ser = db.execute("SELECT data FROM departure_series WHERE ts = ? AND icao = ?",
                                 (row["ts"], row["icao"])).fetchone()
                if not ser or not ser["data"]:
                    return []
                dd = WindshearTracker.decode_series(ser["data"])
                hdg = ws_tracker._dep_runway(row["lat"], row["lon"], row["track"])[1]
                return _shear.turned_bands_series(
                    _rows(dd, "b50", ("t", "roll", "trate", "trk", "gs", "tas", "alt")), hdg, row["aircraft_type"])
            except Exception:                   # noqa: BLE001  (a damaged record)
                return []

        b_land, b_dep = [], []
        n_dep = 0

        def is_old(sj):
            if sj is None:
                return True
            try:
                return (json.loads(sj) or {}).get("v", 0) < V
            except (ValueError, AttributeError):
                return True

        for i, (ts, kind, row) in enumerate(events):
            while hist and hist[0]["ts"] < ts - _shear.BAND_WINDOW_SEC:
                hist.popleft()
            try:
                prof = json.loads(row["prof_json"]) if row["prof_json"] else None
            except ValueError:
                prof = None
            # GNSS gate (REPORT_V 9): the bands where the flight's GNSS was degraded —
            # a landing's gnss_json (with the ADS-B velocity of its series, or of
            # a v8 report: it had some), a climb-out's "gq" in its report (from 4 Nov 2026)
            try:
                if kind == 0:
                    gb = ((json.loads(row["gnss_json"]) if row["gnss_json"] else None) or {}).get("bands")
                    sj = (json.loads(row["shear_json"]) if row["shear_json"] else None) or {}
                    d = WindshearTracker.decode_series(row["data"]) if row["data"] else None
                    if d and (d.get("v19") or {}).get("t"):
                        vel = _shear.vel_bands(_rows(d, "v19", ("t", "gs", "trk", "vr", "alt")))
                    elif sj.get("src") == "v8":
                        vel = set(range(0, 5001, 200))
                    else:
                        vel = None
                    bad = _shear.gnss_bad_bands(gb, vel)
                else:
                    d = None
                    bad = _shear.gnss_bad_bands(
                        ((json.loads(row["shear_json"]) if row["shear_json"] else None) or {}).get("gq"))
            except (ValueError, AttributeError, TypeError):
                d, bad = None, []
            turned = dep_turned(row) if kind == 1 else []
            if turned and prof:
                prof = {b: v for b, v in prof.items() if int(b) not in turned}
            if ts >= first and is_old(row["shear_json"]):
                refs = _shear.vec_refs(hist, ts)
                try:
                    if kind == 0:
                        rep_old = json.loads(row["shear_json"]) if row["shear_json"] else None
                        band = _shear.gate_band(_shear.band_anomaly(_shear.vec_bands(prof, _shear.VEC_MIN_N_ARR),
                                                                    refs, row["rwy_heading"], phase="arr"), bad)
                        rep = None
                        if d and (d.get("v19") or {}).get("t"):
                            # 8 (from 31 Oct 2026): the ramps of detection v8 from the raw
                            # series, v7 beside them (shear.report8); the confirmation of
                            # the ramp alert is computed again (_shear_confirm_backfill)
                            thr = ws_tracker._thr_ft(row["runway"])
                            b50 = _rows(d, "b50", ("t", "roll", "trate", "trk", "gs", "tas", "alt"))
                            sw = _rows(d, "sw", ("t", "alt", "palt", "dthr", "xt"))
                            # the temperature of the flights nearby: the one the stored report
                            # was made with (live it comes from the flights of the hour around,
                            # here only from those recomputed before — from 13 Nov 2026), else
                            # as before
                            dt_near = (rep_old["dT"] if rep_old and rep_old.get("dTsrc") == "near"
                                       and rep_old.get("dT") is not None else _dt_near(dts, ts))
                            a8 = _shear.analyze_v8(b50, _rows(d, "b60", ("t", "ias", "hdg", "vri", "vrb", "mach", "alt")),
                                                   _rows(d, "v19", ("t", "gs", "trk", "vr", "alt")), sw, thr,
                                                   dt_near)
                            if a8 is not None:
                                info = a8.get("v8") or {}
                                if info.get("dTsrc") == "own" and info.get("dT") is not None:
                                    dts.append((ts, info["dT"]))
                            rep = _shear.report8(a8, _shear.analyze(b50, sw, thr), band, refs,
                                                 row["rwy_heading"], bad)
                        elif rep_old is not None:
                            rep = {k: v for k, v in rep_old.items() if k not in ("band", "ulvl", "unv")}
                            for k in ("loss", "gain"):
                                if rep.get(k):
                                    rep[k] = {kk: vv for kk, vv in rep[k].items() if kk not in ("unv", "ulvl")}
                            _shear.gate_ramps(rep, bad)
                            if band:
                                rep["band"] = band
                            rep["lvl"] = max(_shear.ramps_level(rep, refs, row["rwy_heading"]),
                                             (band or {}).get("lvl") or "none", key=_shear.LEVELS.index)
                            rep["v"] = V
                            _shear.mark_unverified(rep)
                            rep.pop("gq", None)
                            if bad:
                                rep["gq"] = bad
                            if V >= 8 and rep.get("src") is None:
                                # a v7 report kept as it is (no ADS-B ground speed stored);
                                # 30–31 Oct 2026 the shadow "v8" went with it, now "v7" is shadow
                                rep.pop("v8", None)
                                rep["src"] = "v7"
                        elif d:
                            b50 = _rows(d, "b50", ("t", "roll", "trate", "trk", "gs", "tas", "alt"))
                            sw = _rows(d, "sw", ("t", "alt", "palt", "dthr", "xt"))
                            rep = _shear.report8(None, _shear.analyze(b50, sw, ws_tracker._thr_ft(row["runway"])),
                                                 band, refs, row["rwy_heading"], bad)
                        if rep is not None:
                            if (rep_old and rep_old.get("cf") and rep.get("src") != "v8"
                                    and _shear.alert_ramp(rep)[1] is not None):
                                rep["cf"] = rep_old["cf"]       # same ramps: the confirmation stays
                                # (not for a ramp below the advisory limits of REPORT_V 12)
                                cfo = rep["cf"]
                                cfo["c"] = _shear.confirmed((cfo.get("b") or 0) + (cfo.get("a") or 0),
                                                            (cfo.get("nb") or 0) + (cfo.get("na") or 0))
                            b_land.append((json.dumps(rep, separators=(",", ":")), row["id"]))
                            done[(int(ts), row["icao"])] = rep
                    else:
                        rwy, hdg = ws_tracker._dep_runway(row["lat"], row["lon"], row["track"])
                        band = (_shear.gate_band(_shear.band_anomaly(_shear.vec_bands(prof, _shear.VEC_MIN_N_DEP), refs, hdg,
                                                                     phase="dep", aircraft_type=row["aircraft_type"]), bad)
                                if hdg is not None and prof else None)
                        rep = {"rwy": rwy, "hdg": hdg, "band": band,
                               "lvl": (band or {}).get("lvl") or "none", "v": V}
                        try:            # keep the climb's fine headwind profile (from 31 Oct 2026; not recomputed here)
                            hp_old = (json.loads(row["shear_json"]) or {}).get("hp") if row["shear_json"] else None
                        except ValueError:
                            hp_old = None
                        if hp_old:
                            rep["hp"] = hp_old
                        if turned:
                            rep["tb"] = turned
                        if bad:
                            rep["gq"] = bad
                        try:            # keep the frozen-position bands of the gate (from 5 Nov 2026)
                            gqf = (json.loads(row["shear_json"]) or {}).get("gqf") if row["shear_json"] else None
                        except ValueError:
                            gqf = None
                        if gqf:
                            rep["gqf"] = gqf
                        _shear.mark_unverified(rep)
                        try:            # keep the trial ramps of the climb (from 27 Oct 2026)
                            tr = (json.loads(row["shear_json"]) or {}).get("trial") if row["shear_json"] else None
                        except ValueError:
                            tr = None
                        if tr:
                            tr = dict(tr)               # re-levelled with the current rules (v7)
                            _shear.gate_ramps(tr, bad)
                            tr["lvl"] = _shear.ramps_level(tr, refs, hdg)
                            rep["trial"] = _shear.mark_unverified(tr)
                        try:            # keep the v8 shadow result of the climb (from 30 Oct 2026)
                            t8 = (json.loads(row["shear_json"]) or {}).get("trial8") if row["shear_json"] else None
                        except ValueError:
                            t8 = None
                        if t8:
                            rep["trial8"] = t8
                        b_dep.append((json.dumps(rep, separators=(",", ":")), row["id"]))
                        n_dep += 1
                except Exception as exc:            # noqa: BLE001
                    sl.debug("Windshear back-fill failed at %s: %s", ts, exc)
            bv = _shear.vec_bands(prof, 1)
            if bv:
                if kind == 0:
                    hist.append({"ts": ts, "bv": bv, "ph": "arr", "hdg": row["rwy_heading"], "gbad": bad})
                else:
                    hist.append({"ts": ts, "bv": bv, "ph": "dep", "hdg": row["track"], "gbad": bad})
            if len(b_land) >= 200:
                db.executemany("UPDATE approach_history SET shear_json = ? WHERE id = ?", b_land)
                db.commit()
                b_land = []
            if len(b_dep) >= 200:
                db.executemany("UPDATE departure_profiles SET shear_json = ? WHERE id = ?", b_dep)
                db.commit()
                b_dep = []
            if i % 50 == 49:
                time.sleep(0.05)
        if b_land:
            db.executemany("UPDATE approach_history SET shear_json = ? WHERE id = ?", b_land)
        if b_dep:
            db.executemany("UPDATE departure_profiles SET shear_json = ? WHERE id = ?", b_dep)
        db.commit()
        n_ram = ws_tracker.attach_shear(done)
        _seed_ws_day(ws_tracker)
        sl.info("Windshear reports back-filled for %d stored landing(s) (%d in RAM) and %d departure(s) in %.0f s",
                len(done), n_ram, n_dep, time.time() - t_start)
    except Exception as exc:
        sl.warning("Windshear back-fill failed: %s", exc)


def main() -> None:
    cfg = Config()

    # ── Ensure data directory exists ──────────────────────────────────────
    os.makedirs(os.path.dirname(cfg.DB_PATH), exist_ok=True)

    # Log to file as well — rotated: at LOG_MAX_MB (default 10) the file is
    # renamed modes_meteo.log.1 (older ones .2, .3 …) and LOG_BACKUPS (default 3)
    # old files are kept, so the logs never take more than about
    # (LOG_BACKUPS + 1) × LOG_MAX_MB.  An existing larger file is rotated at the
    # first line written.
    from logging.handlers import RotatingFileHandler
    log_dir = os.path.join(ROOT, "logs")
    os.makedirs(log_dir, exist_ok=True)
    fh = RotatingFileHandler(os.path.join(log_dir, "modes_meteo.log"),
                             maxBytes=int(float(getattr(cfg, "LOG_MAX_MB", 10)) * 1024 * 1024),
                             backupCount=int(getattr(cfg, "LOG_BACKUPS", 3)))
    fh.setFormatter(logging.Formatter(LOG_FORMAT))
    logging.getLogger().addHandler(fh)
    # The web server's own access lines (one per page request — the pages poll
    # every few seconds, two thirds of the log) are off unless LOG_HTTP_ACCESS
    # = True; its warnings and errors are still logged.
    # The compact access / misuse log goes to logs/access.log instead (logins,
    # sessions, refused requests, wrong passwords, probes — web/access_log.py).
    from web import access_log
    access_log.setup(cfg, log_dir)
    access_log.quiet_werkzeug(bool(getattr(cfg, "LOG_HTTP_ACCESS", False)))

    log.info("=" * 60)
    log.info("MODE-S Wind System starting")
    log.info("  Database    : %s", cfg.DB_PATH)
    log.info("  Radarcape   : %s:%d", cfg.RADARCAPE_HOST, cfg.RADARCAPE_PORT)
    log.info("  Web         : http://%s:%d", cfg.WEB_HOST, cfg.WEB_PORT)
    log.info("  Source mode : %s", cfg.METEO_SOURCE_MODE)
    log.info("  Storage mode: %s", cfg.STORAGE_MODE)
    _local = config_override.apply(Config)
    if _local:
        # only the names: the file may hold passwords
        log.info("  Local config: %s (%s)", config_override.LOCAL_FILE, ", ".join(_local))
    log.info("=" * 60)

    # ── Initialise database ───────────────────────────────────────────────
    init_db(cfg.DB_PATH)

    # Optional BaseStation.sqb aircraft database (registrations / types for
    # aircraft the Radarcape JSON feed has none for) — default: next to the
    # main database (data/BaseStation.sqb); used only if the file exists.
    # From 2026-11-01 also the reference data of the daily aircraft database
    # update (data/aircraft_ref.db, collector/regdb_update.py), which completes
    # BaseStation.sqb every morning (Maintenance page; on by default, no
    # network requests when switched off).
    _data_dir = os.path.dirname(os.path.abspath(cfg.DB_PATH))
    _ref_path = getattr(cfg, "AIRCRAFT_REF_DB_PATH", None) or os.path.join(_data_dir, "aircraft_ref.db")
    aircraft_db.init(getattr(cfg, "BASESTATION_DB_PATH", None)
                     or os.path.join(_data_dir, "BaseStation.sqb"), _ref_path)
    from collector import regdb_update
    from database.db import get_db as _get_db_rd
    _rd = regdb_update.init(cfg, _ref_path, _get_db_rd)
    threading.Thread(target=_rd.run, name="regdb_update", daemon=True).start()
    log.info("Aircraft database: daily update thread started (settings on the Maintenance page)")

    # ── Per-airframe heading calibration (collector/heading_cal.py) ───────
    hc = heading_cal.init(cfg)
    if hc.enabled:
        from database.db import get_db as _get_db
        try:
            n_loaded = hc.load(_get_db())
            log.info("Heading calibration: mode %s, %d airframe(s) loaded", hc.mode, n_loaded)
            if n_loaded == 0 and hc.bootstrap_days > 0:
                threading.Thread(target=_heading_cal_bootstrap, args=(hc,),
                                 name="heading_cal_boot", daemon=True).start()
        except Exception as exc:
            log.warning("Heading calibration load failed: %s", exc)
    else:
        log.info("Heading calibration: off")

    # ── Statistics page history (collector/msg_stats.py) ──────────────────
    # The last 24 h of hourly rows and the state saved at the last clean
    # stop, read back before the collector starts counting
    _ms = msg_stats.get()
    _ms.keep_days = float(getattr(cfg, "MSG_STATS_DAYS", 7))
    # (the radio horizon's antenna heights — collector/radio_horizon.py, from 2026-11-20)
    from collector import radio_horizon as _rhz
    _rhz.configure(cfg, str(getattr(cfg, "RECEIVER_ID", "MODES-RX-01") or "MODES-RX-01"))
    try:
        from database.db import get_db as _get_db
        log.info("Statistics page: restored %s", _ms.restore(_get_db()) or "nothing (no history yet)")
    except Exception as exc:
        log.warning("Statistics page: history not restored: %s", exc)

    # ── Other receivers, watched (collector/multirx.py, from 2026-11-02) ──
    # EXTRA_RECEIVERS (config_local.py): own Beast readers, statistics and
    # the comparison with this receiver
    from collector import multirx as _mrx
    # (RECEIVERS_MERGE: their replies merged into the weather, the main
    # receiver then read by an own reader too — from 2026-11-02 afternoon)
    _extra_rx = _mrx.init(cfg)
    for _xr in ([_mrx.main_rx()] if _mrx.main_rx() is not None else []) + _extra_rx:
        try:
            from database.db import get_db as _get_db
            log.info("Statistics page, %s: restored %s", _xr.id,
                     _xr.ms.restore(_get_db()) or "nothing (no history yet)")
        except Exception as exc:
            log.warning("Statistics page, %s: history not restored: %s", _xr.id, exc)
    _mrx.start(_extra_rx)

    # ── Radarcape receiver status (systemstatus.json, collector/radarcape_status.py)
    from collector import radarcape_status as _rcs
    _rc = _rcs.init(cfg)
    if _rc.enabled:
        threading.Thread(target=_rc.run, name="rc_status", daemon=True).start()
        log.info("Radarcape status reader started (%s, every %.0f s)", _rc.url, _rcs.POLL_SEC)
    else:
        log.info("Radarcape status reader off (RADARCAPE_STATUS = False)")

    # ── Data transfer counters for the Statistics page (collector/traffic.py,
    # from 2026-10-27): Beast, aircraft list, status, web pages served, and the
    # network interface totals; one row per hour in traffic_hours
    from collector import traffic as _traffic
    _tr = _traffic.get()
    _tr.init(cfg.DB_PATH)
    threading.Thread(target=_tr.run, name="traffic", daemon=True).start()
    log.info("Data transfer counters started (network interface: %s)",
             ", ".join(_tr.ifaces) or ("all" if _tr.if_ok else "not available"))

    # ── Shared live state ─────────────────────────────────────────────────
    live_state: dict = {}
    live_lock = threading.RLock()
    sse_queue: queue.Queue = queue.Queue(maxsize=500)

    # ── Start collector thread ────────────────────────────────────────────
    collector_thread = threading.Thread(
        target=run_collector,
        args=(cfg, live_state, live_lock, sse_queue),
        name="collector",
        daemon=True,
    )
    collector_thread.start()
    log.info("Collector thread started")

    # ── Pair recorder (own multilateration, step 0a; collector/mlat_rec.py,
    # from 2026-11-18): only with merged receivers and two or more of them on
    # GPS time; it records the time differences, nothing goes into the weather
    from collector import mlat_rec as _mlat
    if _mlat.init(cfg, live_state) is None:
        log.info("MLAT recorder off: %s", _mlat.public().get("why"))

    # ── Start Radarcape JSON poller thread ────────────────────────────────
    json_thread = threading.Thread(
        target=run_json_poller,
        args=(cfg.RADARCAPE_JSON_URL, live_state, live_lock, cfg.METEO_SOURCE_MODE, cfg.BLOCKED_ICAO_PREFIXES, cfg.BLOCKED_REG_PREFIXES),
        name="json_poller",
        daemon=True,
    )
    json_thread.start()
    log.info("JSON poller thread started — %s", cfg.RADARCAPE_JSON_URL)

    # ── Local JSON feed for other programs (collector/json_feed.py, from 2026-11-03) ──
    # the Radarcape aircraft list on 127.0.0.1:JSON_FEED_PORT (31009) for e.g.
    # modes_logger on the same machine; switched on / off on the Maintenance page
    # (off by default: no socket)
    from collector import json_feed as _jf
    from database.db import get_db as _get_db_jf
    _jf.bind_live(live_state, live_lock)            # the merged list (all receivers)
    _jfeed = _jf.init(cfg, _get_db_jf)
    log.info("Local JSON feed %s (127.0.0.1:%d)", "on" if _jfeed.running else "off", _jfeed.port)
    # ── Local Beast feed for other programs (collector/beast_feed.py, from 2026-11-03) ──
    # every reply (merged receivers on AWS) as a Beast stream on 127.0.0.1:BEAST_FEED_PORT
    # (31005); switched on / off on the Maintenance page (off by default: no socket)
    from collector import beast_feed as _bf
    _bfeed = _bf.init(cfg, _get_db_jf)
    log.info("Local Beast feed %s (127.0.0.1:%d)", "on" if _bfeed.running else "off", _bfeed.port)

    # ── Start Windshear approach tracker ─────────────────────────────────
    ws_tracker = WindshearTracker(
        airport_lat           = cfg.WINDSHEAR_AIRPORT_LAT,
        airport_lon           = cfg.WINDSHEAR_AIRPORT_LON,
        max_dist_nm           = cfg.WINDSHEAR_RADIUS_NM,
        max_alt_ft            = cfg.WINDSHEAR_MAX_ALT_FT,
        corridor_half_width   = cfg.WINDSHEAR_CORRIDOR_HALF_WIDTH_NM,
        max_ils_nm            = cfg.WINDSHEAR_MAX_ILS_NM,
        thr_elevation_ft      = cfg.WINDSHEAR_THR_ELEVATION_FT,
        max_track_dev         = cfg.WINDSHEAR_MAX_TRACK_DEV_DEG,
        ga_min_descent_polls  = cfg.WINDSHEAR_GA_MIN_DESCENT_POLLS,
        ga_min_climb_polls    = cfg.WINDSHEAR_GA_MIN_CLIMB_POLLS,
        ga_min_alt_gain_ft    = cfg.WINDSHEAR_GA_MIN_ALT_GAIN_FT,
        ga_climb_fpm          = cfg.WINDSHEAR_GA_CLIMB_FPM,
        ga_max_alt_ft         = cfg.WINDSHEAR_GA_MAX_ALT_FT,
        ga_flash_sec          = cfg.WINDSHEAR_GA_FLASH_SEC,
        blocked_reg_prefixes  = cfg.BLOCKED_REG_PREFIXES,
        on_approach_committed = _on_approach_committed,
        on_go_around          = _on_go_around,
        bds_sample_fn         = get_bds_samples,
        vel_sample_fn         = get_vel_samples,
        mag_declination       = cfg.MAG_DECLINATION,
        wind_max_age          = float(getattr(cfg, "WIND_MAX_AGE_SEC", 6.0)),
    )

    # Approach record without a position (collector/blind_approach.py, from
    # 2026-11-19): on unless APPROACH_NO_POSITION = False; the runway side from
    # the pair recorder's time differences where it runs
    ws_tracker.blind_enabled = bool(getattr(cfg, "APPROACH_NO_POSITION", True))
    ws_tracker.on_blind_event = _on_blind_event
    if _mlat.get() is not None:
        ws_tracker.tdoa_fn = _mlat.tdoa_rows
        ws_tracker.tdoa_expected_fn = _mlat.tdoa_expected
        # own position fixes (collector/mlat_fix.py): the QNH for the height of an
        # aircraft at a level no other aircraft reports its GNSS height from
        if getattr(_mlat.get(), "fix", None) is not None:
            _mlat.get().fix.qnh_fn = lambda: ws_tracker._qnh_hpa
            log.info("MLAT position fixes: on (%s)", ", ".join(
                f"{n}{'' if b in _mlat.get().fix.site or b in _mlat.get().rxs else ' — no site position'}"
                for b, n in sorted(_mlat.get().fix.names.items())))
    try:
        from database.db import get_db as _gdb
        _nd = int(getattr(cfg, "NOPOS_LOG_DAYS", 90) or 0)
        if _nd > 0:
            _gdb().execute("DELETE FROM nopos_log WHERE ts < ?", (time.time() - _nd * 86400,))
            _gdb().commit()
    except Exception as exc:                              # noqa: BLE001
        log.debug("nopos_log not pruned: %s", exc)
    log.info("Approach records without a position: %s%s",
             "on" if ws_tracker.blind_enabled else "off (APPROACH_NO_POSITION = False)",
             ", runway side from time differences" if ws_tracker.tdoa_fn else "")

    # Pre-populate RAM approach history from the last 24 h of DB records so
    # the list is immediately available without waiting for the first landing.
    _ga_fix_landings()
    _preload_approach_history(ws_tracker, cfg.DB_PATH, hours=24)
    # Windshear reports (detection v2) for stored landings that have none
    threading.Thread(target=_shear_startup, args=(ws_tracker,),
                     name="shear_backfill", daemon=True).start()
    # Turbulence (EDR) of the stored landings / departures without one (from 2026-10-29)
    from collector import edr as _edr_mod
    _edr_mod.ELEV_FT = float(cfg.WINDSHEAR_THR_ELEVATION_FT)
    from collector import boundary as _bl_mod
    _bl_mod.init(cfg)
    threading.Thread(target=_edr_backfill, name="edr_backfill", daemon=True).start()
    # Departure bands 3 200–5 000 ft of the stored climb-outs (one-time, from 2026-10-30)
    threading.Thread(target=_dep_hiband_backfill, name="dep_hiband_backfill", daemon=True).start()
    _preload_dep_refs(ws_tracker)
    _seed_ws_day(ws_tracker)
    _preload_ga_events(ws_tracker)
    _preload_ws_log(ws_tracker)

    # Departure climb-out profiles (collector/departures.py); optional
    # DEPARTURE_PROFILES = False turns the capture off
    dep_tracker = None
    if getattr(cfg, "DEPARTURE_PROFILES", True):
        dep_tracker = DepartureTracker(
            cfg.WINDSHEAR_AIRPORT_LAT, cfg.WINDSHEAR_AIRPORT_LON, get_bds_samples,
            qnh_fn=lambda: (ws_tracker._qnh_hpa, ws_tracker._qnh_corr_ft()),
            on_commit=_on_departure_committed,
            # bands 5 200–10 000 ft of the climb, added afterwards (from 2026-11-10)
            on_hi_commit=_on_departure_high,
            # go-around only when the aircraft was established on an approach:
            # the windshear tracker also holds departures seen on the runway
            approach_state_fn=lambda icao: (
                (ws_tracker._state.get(icao) or {}).get("ga_phase") in ("APPROACHING", "GO_AROUND")
                # past the threshold of an approach, landing not yet confirmed
                # (climb-out of a low go-around / touch-and-go)
                or bool((ws_tracker._state.get(icao) or {}).get("landing_rwy")
                        and not (ws_tracker._state.get(icao) or {}).get("landing_committed"))),
            mag_declination=cfg.MAG_DECLINATION,
            # windshear band comparison of the climb-outs (detection v2)
            shear_fn=ws_tracker.dep_shear,
            # ADS-B ground speed for the raw climb-out series (from 2026-10-27)
            vel_sample_fn=get_vel_samples,
        )
        # the maps mark (and by default hide) the climb-outs it follows (2026-10-29)
        ws_tracker.departures_fn = dep_tracker.following

    ws_thread = threading.Thread(
        target=_windshear_sweep,
        args=(live_state, live_lock, ws_tracker, dep_tracker),
        name="ws_sweep",
        daemon=True,
    )
    ws_thread.start()
    log.info("Windshear sweep thread started (radius=%.0f NM, max_alt=%.0f ft)",
             cfg.WINDSHEAR_RADIUS_NM, cfg.WINDSHEAR_MAX_ALT_FT)

    # ── Start GPS Quality monitor ─────────────────────────────────────────
    gps_tracker = GpsQualityTracker(
        nacp_threshold = cfg.GPS_NACP_THRESHOLD,
        nic_threshold  = getattr(cfg, "GPS_NIC_THRESHOLD", 6),
        freeze_polls   = cfg.GPS_FREEZE_POLLS,
        gap_sec        = cfg.GPS_GAP_SEC,
        min_gs_kt      = cfg.GPS_MIN_GS_KT,
        min_alt_ft     = cfg.GPS_MIN_ALT_FT,
        db_path        = cfg.DB_PATH,
        airport_lat    = cfg.WINDSHEAR_AIRPORT_LAT,
        airport_lon    = cfg.WINDSHEAR_AIRPORT_LON,
        episode_radius_nm = getattr(cfg, "GPS_EPISODE_RADIUS_NM", 100.0),
    )
    from collector import special_traffic
    from database.db import get_db as _get_db_sp
    sp_tracker = special_traffic.init(_get_db_sp, cfg.WINDSHEAR_AIRPORT_LAT, cfg.WINDSHEAR_AIRPORT_LON)
    gps_thread = threading.Thread(
        target=_gps_quality_sweep,
        args=(live_state, live_lock, gps_tracker, cfg.GPS_SWEEP_SEC, sp_tracker),
        name="gps_sweep",
        daemon=True,
    )
    gps_thread.start()
    log.info("GPS quality sweep thread started (NACp threshold=%d, sweep=%.0f s)",
             cfg.GPS_NACP_THRESHOLD, cfg.GPS_SWEEP_SEC)

    # ── Housekeeping thread (live_state + BDS cache pruning) ──────────────
    hk_thread = threading.Thread(
        target=_housekeeping_thread,
        args=(live_state, live_lock),
        name="housekeeping",
        daemon=True,
    )
    hk_thread.start()
    log.info("Housekeeping thread started (live_state max age %.0f s)", LIVE_STATE_MAX_AGE_SEC)

    sonde_store = sondes.init(cfg)

    # ── Hourly jobs (profile archive, approach series retention) ─────────
    hourly_thread = threading.Thread(
        target=_hourly_jobs_thread,
        args=(cfg, ws_tracker.metar_surface),
        name="hourly_jobs",
        daemon=True,
    )
    hourly_thread.start()
    log.info("Hourly jobs thread started (profile archive, approach series %g days)",
             float(getattr(cfg, "APPROACH_SERIES_DAYS", 90)))

    # ── Kivenlahti mast (FMI open data → mast_obs, from 2026-11-01) ───────
    # every 10 min, back-filled up to 7 days after a start; on / off on the
    # Maintenance page (no network requests when off)
    from collector import mast as _mast
    from database.db import get_db as _get_db_mast
    _mf = _mast.init(cfg, _get_db_mast)
    threading.Thread(target=_mf.run, name="mast", daemon=True).start()
    log.info("Kivenlahti mast fetcher started (fmisid %d; settings on the Maintenance page)", _mf.fmisid)

    # ── GFS forecast for the Weather pages (NOAA NOMADS → data/gfs_wx.db, from 2026-11-05) ──
    # only with GFS_WX = True (config_local.py; off by default — the home station
    # fetches nothing); the 00 / 12 UTC runs to +384 h, for viewing only
    from collector import gfs as _gfs
    from database.db import get_db as _get_db_gfs
    _gf = _gfs.init(cfg, _get_db_gfs)
    if _gf is not None:
        threading.Thread(target=_gf.run, name="gfs", daemon=True).start()
        log.info("GFS forecast fetcher started (runs %s UTC to +%d h, box %s; settings on the Maintenance page)",
                 "/".join(f"{h:02d}" for h in _gf.runs), _gf.max_h, _gf.box)

    # ── Radiosonde soundings (FMI open data → data/soundings) ─────────────
    # (store created before the hourly jobs thread, which runs the verification)
    if sonde_store.enabled:
        threading.Thread(target=sonde_store.run, name="sondes", daemon=True).start()
        log.info("Sounding fetcher started (%s, kept %g days, %s)", sonde_store.place,
                 sonde_store.keep_days, sonde_store.folder)
    else:
        log.info("Sounding fetcher off (SONDE_FETCH = False); stored soundings still shown")

    # ── MEPS model profiles (MET Norway open data → meps_hours) ──────────
    # Model-learnt calibrations (optional; without model data both fall back:
    # moisture offsets to the soundings, the temperature correction to the
    # last learnt values or none)
    from collector import moisture as _moist, tcorr as _tcorr
    _moist.USE_MEPS = bool(getattr(cfg, "MOIST_MEPS_OFFSETS", True))
    _tcorr.init(cfg)
    meps_fetcher = meps.init(cfg)
    if meps_fetcher.enabled:
        threading.Thread(target=meps_fetcher.run, name="meps", daemon=True).start()
        log.info("MEPS fetcher started (back-fill %g days, area %g km)",
                 meps_fetcher.backfill_days, meps_fetcher.radius)
    else:
        log.info("MEPS fetcher off (MEPS_FETCH = False)")

    # ── Autopurge background thread ───────────────────────────────────────
    autopurge_thread = threading.Thread(
        target=_autopurge_thread,
        args=(cfg.DB_PATH,),
        name="autopurge",
        daemon=True,
    )
    autopurge_thread.start()
    log.info("Autopurge thread started (checks every hour)")

    # Give the collector a moment to connect before Flask starts accepting
    time.sleep(1)

    # ── Create Flask app ──────────────────────────────────────────────────
    app = create_app(cfg, live_state, live_lock, ws_tracker, gps_tracker)

    # ── Behind an HTTPS reverse proxy (nginx; from 2026-10-27) ────────────
    # Every request then comes from the proxy (127.0.0.1); the visitor's own
    # address — for the login protection and the access log — is taken from
    # the X-Forwarded-For header the proxy sets (one proxy trusted).  Only
    # safe when this server is reachable through the proxy alone, so it is
    # used only with WEB_HOST on the loopback address; otherwise anyone could
    # send that header.
    if getattr(cfg, "WEB_BEHIND_PROXY", False):
        if str(cfg.WEB_HOST).strip() in ("127.0.0.1", "localhost", "::1"):
            from werkzeug.middleware.proxy_fix import ProxyFix
            app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)
            log.info("Web: behind a reverse proxy (visitor address from X-Forwarded-For)")
        else:
            log.warning("WEB_BEHIND_PROXY ignored: WEB_HOST is %s — set WEB_HOST = \"127.0.0.1\" "
                        "so that the web server is reachable only through the proxy", cfg.WEB_HOST)

    # ── Start background WX (METAR / TAF) polling thread ─────────────────
    # (from 2026-10-29 every new METAR is also stored in metar_reports)
    from collector import wx_reports as _wxr
    _icao = cfg.AIRPORT_ICAO.upper()

    def _on_metar(txt):
        ws_tracker.set_metar(txt)
        _wxr.store_live_metar(txt, _icao)

    start_wx_poll_thread(_icao, on_qnh=ws_tracker.set_qnh, on_metar=_on_metar)
    log.info("WX poll thread started (ICAO=%s, interval=600s, retries=3; METARs stored)", _icao)

    # ── Pilot reports: SIGMET + ARS + WXREP of ilmailusaa.fi (from 2026-10-29) ──
    _pr = _wxr.init_poller(cfg)
    if _pr.enabled:
        threading.Thread(target=_pr.run, name="pilot_reports", daemon=True).start()
        log.info("Pilot report fetcher started (ilmailusaa.fi every %g min, near = %g NM)",
                 _pr.interval / 60, _pr.near_nm)
    else:
        log.info("Pilot report fetcher off (PILOT_REPORTS_FETCH = False); stored reports still shown")

    log.info("Web interface starting on http://%s:%d", cfg.WEB_HOST, cfg.WEB_PORT)
    log.info("Access at  http://192.168.0.114:%d  (local network)", cfg.WEB_PORT)
    log.info("Username: %s  Password: %s (set in config.py)", cfg.WEB_USER, "*" * 8)
    from web import users as _wu
    if not _wu.cfg_login_allowed(cfg):
        log.info("Built-in config.py login off (%s) — personal users and the maintenance "
                 "user only", "empty WEB_PASS" if not cfg.WEB_PASS else
                 "default password behind the public proxy")
    elif cfg.WEB_PASS in ("admin123", "admin", "password", "") or cfg.WEB_PASS == cfg.WEB_USER:
        log.warning("WEB_PASS is still a default / trivial password — change WEB_USER and "
                    "WEB_PASS in config.py, the web interface is reachable from the internet")
    log.info("Access log  : %s", os.path.join(ROOT, "logs", "access.log"))


    # systemd / kill send SIGTERM: turn it into a normal exit so the final
    # checkpoint below runs (Ctrl+C arrives as KeyboardInterrupt)
    import signal

    def _on_sigterm(signum, frame):
        raise SystemExit(0)
    signal.signal(signal.SIGTERM, _on_sigterm)

    try:
        # use_reloader=False is essential — reloader forks the process and
        # would start a second collector thread.
        app.run(
            host=cfg.WEB_HOST,
            port=cfg.WEB_PORT,
            debug=False,
            use_reloader=False,
            threaded=True,
            request_handler=access_log.RequestHandler,
        )
    except KeyboardInterrupt:
        log.info("Shutting down…")
    finally:
        # Shared test login: usage counts not yet written (web/shared_login.py)
        try:
            from web import shared_login as _sl
            _sl.flush(cfg)
        except Exception:
            pass
        # Statistics page: the hour in progress and the recent series
        try:
            from database.db import get_db as _get_db
            n_ms = 0
            for _msi in msg_stats.all_stats():              # also the other receivers' (multirx)
                n_ms += _msi.save_state(_get_db())
            log.info("Statistics page: state saved at shutdown (%d kB)", n_ms // 1024)
        except Exception as exc:
            log.warning("Statistics page: state not saved: %s", exc)
        # Save the hour in progress, the open GPS episodes and the closed
        # episodes not yet written, so a restart loses nothing of them
        try:
            gps_tracker.checkpoint(force=True)
            log.info("GPS quality: final checkpoint written")
        except Exception as exc:
            log.warning("GPS quality: final checkpoint failed: %s", exc)
        # Military / government visits still open (visit log, from 2026-11-01)
        try:
            sp_tracker.flush(force=True)
        except Exception as exc:
            log.warning("Visit log: final write failed: %s", exc)
        try:
            if hc.enabled:
                from database.db import get_db as _get_db
                n_hc = hc.save(_get_db())
                log.info("Heading calibration: %d airframe(s) saved at shutdown", n_hc)
        except Exception as exc:
            log.warning("Heading calibration: final save failed: %s", exc)


if __name__ == "__main__":
    main()
