# MODE-S Wind — Software architecture and project structure

*Part of the MODE-S Wind technical documentation — How the data flow through the system, the computed wind and temperature, the heading calibration, the GNSS height, and the files of the project. Back to the [README](../../README.md); the other parts are listed [there](../../README.md#documentation).*

---

## Software Architecture

```
Radarcape receiver (192.168.0.119)
        │
        ├─ HTTP /systemstatus.json ──► collector/radarcape_status.py
        │                                (receiver GPS / time / settings, every 60 s; RAM)
        │
        ├─ TCP :10003  Beast binary  ──► collector/receiver.py
        │                                      │  pyModeS decoding
        │                                      │  BDS 4,4 / 4,5 / 5,0 / 6,0
        │                                      │  CPR position decoding
        │                                      ▼
        └─ HTTP /aircraftlist.json ──► collector/radarcape_json.py
                                               │  MLAT positions
                                               │  Pre-decoded temp & wind
                                               ▼
                                     ┌─────────────────┐
                                     │  live_state dict │  (shared in-memory)
                                     └────────┬────────┘
                                              │
                             ┌────────────────┼──────────────────┬──────────────────┐
                             │                │                  │                  │
                       collector/      windshear sweep     gps sweep         wx poll        web/app.py
                       writer.py       daemon (3 s)         daemon (5 s)      thread (10 m)  Flask + SSE
                       (SQLite WAL)         │                    │                │           │
                             │       WindshearTracker    GpsQualityTracker   _wx_cache       ├─ /              Live map
                             │       (RAM; landings →    (RAM; hourly rows   (METAR/TAF)     ├─ /flights       History
                             │       approach_history)   + episode log)                      ├─ /sounding      Skew-T
                       data/modes_meteo.db                                                   ├─ /windmap       Wind map
                                                                                             ├─ /weather       Weather
                                                                                             ├─ /windshear     Approach
                                                                                             ├─ /gps           GPS Quality
                                                                                             ├─ /gps-episodes  GPS Episodes
                                                                                             ├─ /stats         Statistics
                                                                                             ├─ /app           Mobile view
                                                                                             └─ /maintenance   DB maintenance
```

Further background threads in `run.py`: **edr_backfill** (at start-up, the turbulence of the stored flights without one), **pilot_reports** (from 29 Oct 2026: the pilot reports of the FMI aviation weather service, see [METAR & pilot reports](windshear.md#metar--pilot-reports-from-29-oct-2026)), **housekeeping** (see below), **autopurge** (daily flight / meteo purge when enabled on the Maintenance page) and **hourly_jobs** (hourly profile archive `profile_hours`, the boundary layer `bl_hours` (from 29 Oct 2026), vorticity profile `kinematics_hours` and GNSS-height cells `gnss_hours` with the height calibration `gnss_cal` a few minutes after each hour, back-fill at startup, daily retention purges of `approach_series`, `departure_profiles`, `height_series` and (optional) `gnss_hours` — archived first when enabled — and the hourly save of the heading calibration `heading_cal`, the radiosonde verification `sonde_verification` and the upper-level temperature correction `t_correction`), **sondes** (radiosonde soundings from FMI open data) and **meps** (MEPS model profiles, Wind Map fields and Weather page maps from MET Norway every 3 h into `meps_hours`, `meps_ml_hours`, `meps_map_hours` and `meps_wx_hours`, see *MEPS check* and *Weather*) and **rc_status** (the Radarcape's own status page `systemstatus.json` every 60 s, `collector/radarcape_status.py`; off with `RADARCAPE_STATUS = False`) and **traffic** (the data transfer counters: network interface sampled every minute, one `traffic_hours` row per hour, `collector/traffic.py`). The **ws_sweep** thread also runs the departure climb-out capture (`collector/departures.py`). On the first start with the heading calibration a one-off **heading_cal_boot** thread learns the offsets from the stored observations; a one-off **shear_backfill** thread writes the windshear report of older landings that have stored raw replies and of the stored departures, and upgrades reports of an older version (a few seconds to about a minute on a Pi, updates in batches of 200). The BDS 5,0 / 6,0 replies decoded by `receiver.py` are also kept briefly per aircraft (last 16 of each) for the windshear tracker's approach-roughness capture.

**Message times** (from 31 Oct 2026): pyModeS turns the Radarcape's Beast counter into a time. pyModeS 3.3 (the version on the Pi) pairs the *first* frame of each TCP read with the clock and dates the later frames from the counter, so a read that starts with a delayed frame put the rest up to tens of seconds in the future — 0.1–0.7 % of the stored replies (data check of 31 Oct 2026). Such a reply was taken again on every sweep of a climb-out (the same reply at several heights, false turbulence) and made the approach series skip the replies stamped before it. `receiver.py` now sets a message time later than the clock, or more than `TS_MAX_AGE_SEC` (10 s) before it, to the clock (any pyModeS version; pyModeS 3.6 itself no longer dates frames ahead); the collector's 10-minute *Stats* log line is followed by *Message times corrected …* when it happened. The climb-out capture (`departures.py`) takes each reply once — the replies later than the last one taken, in time order, not later than the previous sweep — and skips a reply stamped more than `FUTURE_SEC` (1 s) ahead of the sweep. The turbulence (EDR) drops such replies from the stored series (record version 2, see *Turbulence (EDR)*).

A small **housekeeping thread** (`run.py`) runs every 60 s and removes aircraft from `live_state` that have not been seen for 10 minutes, prunes the BDS 5,0 / 6,0 pairing caches, and writes the Statistics page's completed hours to `msg_stats_hours`. Without it every aircraft ever received would stay in RAM for the life of the process. 10 minutes is longer than every consumer window (map/API 5 min, GPS sweep 60 s, windshear sweep 30 s), so nothing displayed or analysed is affected — an aircraft that reappears is simply re-created from its next message.

**Bounded memory for long uptimes:** besides `live_state` and the BDS caches, the other per-aircraft structures are also cleaned up: the database writer forgets flight sessions and write-throttle timestamps of inactive aircraft every 10 minutes; the windshear and GPS quality trackers drop aircraft that go stale; completed GPS quality hours keep only their counts (the per-aircraft sets are dropped when the hour ends, and the per-band detail is kept for the last 31 days); closed GPS episodes waiting for a failed database write are capped at 20 000; and the Live Map page forgets callsigns of aircraft that are no longer live. The message statistics (`collector/msg_stats.py`) keep per-minute records for one hour, the same merged per clock hour for 24 hours and a compact per-minute series for 24 hours, and forget per-aircraft reply times and positions after 10 minutes (a few MB for the hour, up to about 10–15 MB with the 24 hourly records in daytime traffic).

### Data source priority

When multiple sources are available for the same observation the `best_*` consolidated fields are populated in this order of preference:

1. **MRAR** (BDS 4,4) — highest quality, direct avionics measurement with Figure of Merit
2. **MHR** (BDS 4,5) — secondary hazard report (pressure only; its temperature is not used, see below)
3. **COMPUTED** — wind vector calculated from BDS 5,0 + 6,0 pair
4. **JSON** — temperature or wind injected from Radarcape's JSON feed (live view only, never stored)

Temperature (`best_temp`): **MRAR → Mach/TAS temperature** (→ JSON in the live view). At EFHK MRAR is practically never received. BDS 4,5 (MHR) temperatures are **not used** — not for `best_temp`, the area profiles, the Sounding page, the Live Map Skew-T or the hourly profile archive (`TEMP_SQL` in `collector/atmos.py`). Most BDS 4,5 replies at EFHK are other Comm-B registers misidentified as BDS 4,5: in 24 Sep – 10 Oct 2026 two thirds of their temperatures were more than 40 K from ISA (median ISA + 47 K, mostly FL340–400), and they widened the p10–p90 spread of the profile layers by up to 60 K. They made up only 0.5 % of the temperatures. The raw value is still stored in `mhr_temp`. Hourly profiles archived before this rule may still contain them (wide p10–p90 bars in some hours).

### Computed wind (BDS 5,0 + 6,0)

Wind = ground vector − air vector. The ground vector is the true track and groundspeed from BDS 5,0; the air vector is the true heading and true airspeed. A BDS 5,0 and a BDS 6,0 reply from the same aircraft at most `WIND_MAX_PAIR_AGE` (10 s) apart are paired, and the result is rejected while the aircraft banks more than `WIND_MAX_ROLL_DEG` or turns faster than `WIND_MAX_TRACK_RATE`.

**Fresh pairs only where the altitude matters** — the live view recomputes the wind with every message of the aircraft from the latest BDS 5,0 / 6,0 pair in memory (up to 60 s old), so the aircraft keeps its wind and temperature between its Comm-B replies. When these replies stop while ADS-B positions continue — typically low on final, below about 1 000 ft — that pair would be placed at the aircraft's current, lower altitude. Where the altitude matters, the wind and the Mach/TAS temperature are therefore only used when the older of the two replies is at most `WIND_MAX_AGE_SEC` (optional, default 6 s) old: stored observations (a stale pair is not stored; the next fresh one is), the Windshear page's ILS barbs, approach bands, wind rose buffer and detection, and the Live Map aircraft profile on the Skew-T. The live wind shown in the aircraft list, popups and flight strips keeps the latest value. On 10–11 Oct 2026, 28–33 % of the live approach winds at 400–600 ft were an exact copy of the band 200 ft above, measured higher up.

**True heading** — BDS 6,0 reports magnetic heading. The magnetic declination is taken from the **World Magnetic Model (WMM2025)** at the aircraft's own position via the `pygeomag` package (cached on a 0.5° grid, rebuilt daily so the ~0.15°/year drift is followed automatically). Within 150 NM of EFHK declination ranges from about 8.7° (west / south-west) to 12.6° (north-east); a single fixed value would be off by up to ~2°, which at 450 kt TAS is a ~16 kt wind error. `MAG_DECLINATION` is used only as a fallback — when the position is not yet known, `pygeomag` is not installed, or `USE_WMM_DECLINATION = False`. The value used is stored per observation (`mag_decl`). A missing `pygeomag` used to show only as one warning line at start-up; from 27 Oct 2026 it also turns the **Calibrations** health indicator of the Statistics page amber (*Magnetic declination model (pygeomag) missing — fixed … ° in use*), as does a WMM past its validity period (`collector/declination.py` `status()`).

**True airspeed** — taken from the best available source, stored per observation as `tas_source`:

| `tas_source` | Source | Notes |
|---|---|---|
| `BDS50` | TAS field of BDS 5,0 | Normal case — the same register that carries track and groundspeed; 2 kt resolution |
| `MACH` | Mach (BDS 6,0) × speed of sound | Temperature = ISA at the pressure altitude + the current ISA deviation for that altitude band. The deviation is estimated continuously from aircraft that report both TAS and Mach (Mach ≥ 0.40, at most one sample per aircraft per 20 s, absolute deviation ≤ 30 K) (their air-data computer's temperature: T = (TAS / Mach)² / (γ·R)), median of the last 30 min per 5 000 ft band; plain ISA when fewer than 5 samples exist. A 10 °C deviation left uncorrected would be ~2 % TAS error (~9 kt at cruise) |
| `IAS` | IAS (BDS 6,0) converted to TAS | Compressible-flow CAS → Mach → TAS at the ISA pressure for the altitude, same temperature as above. Requires a known altitude |

If none of these can be determined (e.g. no TAS and no altitude yet), no wind is computed. (IAS is never used directly as TAS: at altitude it is badly wrong, ≈200 kt too low at FL350.)

### Heading calibration (per airframe)

The system learns and corrects a **heading offset for each airframe** (`collector/heading_cal.py`). The declination is already correct (WMM2025, above), but the magnetic heading an aircraft reports in BDS 6,0 has its own small offset: most airliners convert their inertial true heading to magnetic heading with a magnetic-variation table stored in the avionics, and that table is often years old. Declination at Helsinki has grown from 7.0° (2005) to 10.5° (2026), so for example a 2015 table makes the reported heading about 2° too large once today's declination is added back. One degree at 450 kt is about 8 kt of wind error across the aircraft's heading.

The study behind this (the author's working paper *Mode S Upper-Air Profiles*, Oct 2026, Sect. 3.6, not in the repository) found offsets of +1.5° on average for 403 airframes (24 Sep – 10 Oct 2026), stable between two periods and grouped by aircraft type (E190 3.5°, CRJ900 / A220 2.1–2.3°, A320neo / A350 1.1–1.2°, B777-300ER ≈ 0°). Correcting them reduced the difference between the area-mean wind and the Jokioinen soundings from 11.5 to 9.1 kt RMS and halved the spread of single-aircraft winds. A replay of the stored data through the live learner (starting from nothing, using only past data) gave 11.1 → 8.9 kt.

**Learning** (continuous, in RAM): for each aircraft at most one sample every 30 s — true airspeed ≥ 100 kt, roll ≤ 5°, within `HEADING_CAL_RADIUS_KM` (default `SOUNDING_RADIUS_KM`) of the receiver. The aircraft's wind is compared with the mean (corrected) wind of the *other* aircraft in the same altitude layer during the last 60 minutes (at least 4 other airframes). A heading offset δ shows up as a wind error at right angles to the heading, proportional to the airspeed, so per airframe δ = −Σ V (r·n̂) / Σ V² (r = wind difference, n̂ = unit vector to the right of the heading; differences above 40 kt ignored). The sums fade with a half-life of `HEADING_CAL_HALFLIFE_DAYS` (30 days), so an avionics database update is followed within weeks; if three consecutive flights of an airframe disagree with its long-term value by more than 1.5°, it restarts from those flights.

**Applying** — true heading = magnetic heading + declination − δ, where δ is:

| `hdg_src` | Offset used | Shown in Live Map as |
|---|---|---|
| `A` | the airframe's own value, after data from ≥ `HEADING_CAL_MIN_FLIGHTS` (2) flights and ≥ 20 samples (about ±0.5°) | `+1.6° own` |
| `T` | otherwise the median of its aircraft type (≥ 3 calibrated airframes; type from the JSON feed or BaseStation.sqb) | `+2.1° type` |
| `F` | otherwise the median of all calibrated airframes (≥ 10) | `+1.6° fleet` |
| `D` | otherwise `HEADING_CAL_DEFAULT_DEG` (1.5°) | `+1.5° default` |
| `X` | airframe whose own offset exceeds `HEADING_CAL_EXCLUDE_DEG` (5°) — probably a different heading reference: its winds are **not used** (no best wind) | `excluded` |
| `G` | (from 10 Nov 2026) the **GNSS gate**, below: the aircraft's GNSS is degraded and its type has no inertial reference — its wind is **not used** (no best wind, no calibration sample) | `wind not used — GPS degraded` |
| `J` | (from 13 Nov 2026, stored rows only) held by the **own-wind check**, below: the raw wind and the BDS values of the pair are kept for the data checks; no best wind, no temperature, never in the live state. From 15 Nov 2026 **every** held pair is stored (`BatchWriter.add(obs, force=True)` — outside the per-aircraft write throttle and not counted by it): until then only the pair that happened to be the aircraft's one stored row of the interval was kept, 2 of the 483 pairs held on 13–15 Nov (both far off: 275 kt against the aircraft's own 42 kt, 194 kt against 76 kt). From 16 Nov 2026 the row also passes the writer's `METEO_ONLY` filter (a held row has no best wind and no temperature, so its `meteo_source` is `NONE`, and the filter had dropped all but the rows whose message also carried an MHR report: 16 of 338 held pairs on 15–16 Nov) and each held pair is **one** row (the pair stays current for every message of the aircraft until a new reply comes; the stored ones had up to 14 identical rows). A few hundred rows a day | — |

**GNSS gate of the winds** (from 10 Nov 2026; `collector/receiver.py`, `gnss_gated()`). The wind needs the ground speed and track of BDS 5,0, which come from the aircraft's navigation system. Airliners keep them right through a loss of GNSS (inertial reference); some aircraft without one do not. Winds more than 20 kt off the MEPS model, 20 Oct – 10 Nov 2026, with NACp < 8 against NACp ≥ 8: ATR 72-600 (`AT76`) 11.0 % against 0.5 % (below FL100 27 % against 0 %; 978 winds, 916 of them one airframe — the one other airframe with data, 41 winds, showed nothing), PC-12 50 % against 16 %; ATR 72-500 (`AT75`) 2.1 % against 1.7 % and the jets below FL100 0.1 % against 0.1 % — no effect. Example: 9 Nov 2026 21:20 UTC, an ATR 72-600 on final with NACp 0 reported a ground speed of 74 kt at 118 kt true airspeed, a "wind" of 50 kt where every other landing had 12–24 kt (its landing was already kept out of the windshear reports by their own GNSS rules, but the observations were stored as normal winds). For the types in `GNSS_GATE_TYPES` (optional config key, default `("AT76", "PC12")`; `()` switches the gate off) no wind is used while the aircraft's NACp of the last 120 s is below 8: the raw wind and the BDS values are still stored, `best_wind_*` stays empty, `hdg_src` = `G`, the aircraft's last best wind is taken off the live state, and the approach / departure profiles take no wind from it. The Mach/TAS temperature does not depend on GNSS and is kept. Cost: 9.4 % of the winds of those two types, 0.15 % of all winds. The 10-minute *Stats* log line is followed by *GNSS gate in the last 10 min: the winds of N aircraft not used* when there were any. The Citation CJ1 (`C25A`, 20 % against 8 %, mostly at cruise where the model comparison is weaker) is a borderline case left out of the default list.

**Wind speed limit** (from 10 Nov 2026). A computed wind is dropped when, after the heading correction, it exceeds `WIND_MAX_SPEED_KT` (150 kt) below `WIND_MAX_HIGH_FT` (15 000 ft, optional key) or `WIND_MAX_SPEED_HIGH_KT` (250 kt, optional key) from there up. Until then 150 kt applied at all heights to the *uncorrected* wind: of the 104 stored winds with a raw 140–150 kt, 94 were under 130 kt after the correction (E190s with a 3.5° offset lost their wind in a 125-kt jet for one flight direction), and a jet stream above 150 kt would have been removed for every aircraft, biasing the profile low. (None of about 170 Jokioinen soundings of January, October and November 2026 reached 150 kt; the strongest was 130 kt.)

**Own-wind check** (from 12 Nov 2026; `collector/receiver.py`, `wind_jump_suspect()`). Now and then a single BDS 5,0 or 6,0 reply carries values that are not the aircraft's own state of that moment — a ground speed of 472 kt between replies of 294 and 322 kt, a heading 31° off for one reply — and the wind computed from it is far from everything around it: 248 kt at FL380 on 11 Nov 2026 where the same aircraft had 31–36 kt seconds before and after. Such winds pass the speed limits. In the 890 000 stored winds of 13 Oct – 12 Nov 2026, 141 (18 in 100 000) were more than 50 kt from the aircraft's own winds before and after, which agreed with each other. Now a wind more than `WIND_JUMP_KT` (optional config key, default 60 kt; 0 switches the check off) from the **median of the aircraft's own last winds** (at most five, of the last 120 s, at least two; two that disagree by more than the limit are no reference) is not used: no wind, no Mach/TAS temperature and no calibration sample from that pair of replies — the observation is stored without them. A real change of that size within seconds is rare; it is accepted with its **second** wind — a later pair made of two newer replies that agrees with the held one within half the limit, at most 90 s after it. The pair of replies is used again with every message of the aircraft until a new reply arrives; it keeps its answer. Run on the stored winds (sparser than the live pairs) the rule held 134: 112 of the 141 above and 22 others, 18 of them the first wind of a real change. The winds of the GNSS gate are not judged and do not enter the reference. The 10-minute *Stats* log line is followed by *Own-wind check in the last 10 min: N wind(s) of M aircraft not used* when there were any. **Held winds are kept for checking** (from 13 Nov 2026): in the first 28 hours of live use 230 pairs were held — four to five times what the stored-row test suggested — mostly in bursts of one aircraft that coincide with GNSS interference episodes (in one, an aircraft's ADS-B ground speed ran from 462 to 564 kt against 384–388 kt before and after), but the held values had been thrown away and could not be judged. Now the row that is stored while a held pair is current carries its raw wind and BDS 5,0 / 6,0 values with `hdg_src = "J"` (`_with_held_wind()`): no best wind, no Mach/TAS temperature and no Mach (so that the temperature expression of `collector/atmos.py` computes nothing from the row). Nothing reads these rows — the pages use the best wind, and the live state never sees a held pair; the start-up replay of the heading calibration now leaves out rows marked `G` or `J`.

The **raw wind is kept**: `observations.wind_spd / wind_dir` stay uncorrected, while `best_wind_spd / best_wind_dir` — used by everything (Live Map, area profiles, Sounding, Wind Map, Windshear and approach history, hourly profile archive) — are corrected. The offset applied and its source are stored per observation (`hdg_off`, `hdg_src`), so the raw and corrected winds can always be compared or recomputed. The approach-profile winds on final (`prof_json`) are corrected the same way; the crab angle and the raw approach series keep the reported heading. Observations stored before the calibration existed are not changed.

**Storage and start-up** — the learnt values are kept in the `heading_cal` table (one row per airframe, about 1–2 thousand rows), written **once an hour** (only the airframes that changed) and at shutdown, and loaded at startup. On the first start with an empty table the offsets are learnt once from the stored observations of the last `HEADING_CAL_BOOTSTRAP_DAYS` (30) days in a background thread (read only; about 30 s and up to ~70 MB of memory on a Raspberry Pi 4 for 30 days of data), so the correction is in use from the start. `/api/heading_cal` lists the mode, fleet and type medians and every airframe's offset. From 10 Nov 2026 the table also has the column `ext`: the sums behind the Statistics page's *Aircraft as sensors* panel (the direction-dependent heading error, the flight-to-flight spread and the wind difference from the others), added to an existing table at the start; `/api/sensors` gives them per type and per airframe without identities.

**Config** (all optional, `getattr` defaults):

| Key | Default | |
|---|---|---|
| `HEADING_CAL_MODE` | `"apply"` | `"apply"` learn and correct · `"learn"` learn only (offset stored with a lower-case `hdg_src`, wind not corrected) · `"off"` disabled |
| `HEADING_CAL_DEFAULT_DEG` | `1.5` | offset before any airframe / type / fleet value exists |
| `HEADING_CAL_MIN_FLIGHTS` | `2` | flights with data before an airframe's own value is used |
| `HEADING_CAL_MIN_SAMPLES` | `20` | samples (faded) before an airframe's own value is used |
| `HEADING_CAL_EXCLUDE_DEG` | `5.0` | airframes with a larger own offset are excluded |
| `HEADING_CAL_HALFLIFE_DAYS` | `30` | fading half-life of the learnt sums |
| `HEADING_CAL_RADIUS_KM` | `SOUNDING_RADIUS_KM` | learning area around the receiver |
| `HEADING_CAL_SAMPLE_SEC` | `30` | at most one learning sample per aircraft per this many seconds |
| `HEADING_CAL_BOOTSTRAP_DAYS` | `30` | days of stored observations learnt from on the first start (0 = no bootstrap) |

The offsets are relative to the fleet as a whole (the shared part was confirmed against the radiosondes); the radiosonde comparison remains the long-term check. Airspeed (TAS) is not corrected — its per-airframe offsets were not repeatable.

### Air temperature (BDS 5,0 + 6,0)

Every observation with a wind pair also gets the **static air temperature** computed from the true airspeed (BDS 5,0, 2 kt resolution) and the Mach number (BDS 6,0, 0.004 resolution) reported by the same aircraft's air-data computer (`tm_temp` column, also `best_temp`):

> a = TAS / M,  T = a² / (γ·R)  →  T [K] = 288.15 · (TAS / (661.47 kt · M))²

MRAR temperatures are rare (on 8–9 Oct 2026 just 147 of 35 841 stored observations had one); with the Mach/TAS temperature about 85 % have a temperature. A single value scatters by about ±1.3 K at cruise (Mach 0.75–0.85) and ±3–4 K on approach (Mach 0.2–0.25), because the Mach step of 0.004 is a larger fraction of a small Mach number, so profiles use the (10 % trimmed) mean of many replies. Not computed below Mach 0.2 or more than 40 K from ISA. Checked against the Jokioinen radiosonde (8 Oct 2026 12 UTC, 850–260 hPa, two-hour mean over 150 km): mean difference +0.7 K, standard deviation 1.6 K. Older observations have no `tm_temp`, but the Sounding page computes it on the fly from their stored TAS and Mach (`collector/atmos.py`).

**Why there is no per-airframe temperature calibration** (unlike the [heading calibration](#heading-calibration-per-airframe)) — tested on 24 Sep – 19 Oct 2026 data (408 000 temperatures within 150 km, 396 airframes), comparing each airframe with the other aircraft of the same layer and hour:
- **Airframe biases are small**: about ±0.6 K between airframes, of which only about ±0.45 K repeats from one half of the period to the other; just 5 % of airframes are more than 1 K off, and the fleet as a whole has no common offset between airframes (+0.04 K).
- **They are not the main error**: a single airframe's temperature in a layer and hour scatters about ±2 K (±3.4 K at approach speeds) — almost all of it from the 0.004 Mach and 2 kt TAS steps, which the averaging of many replies removes.
- **The bias depends on the speed**: an airframe's offset at cruise says little about its offset at low speed (correlation 0.2), so a single offset per airframe would not even carry to the low levels.
- **The decisive test**: biases learnt from the first half of the period and applied to the second half reduced the scatter from 1.673 K to 1.658 K — **1 %**. The heading calibration, in comparison, cut the single-wind error from 14.7 to 9.3 kt, because heading offsets are large (typically 1.5°, 8–12 kt of wind) and share a common cause (outdated magnetic-variation tables); temperatures have no such cause.

A few airframes (mostly business jets) are repeatably 1–4 K off; in busy hours the trimmed mean removes them, and they matter only at night when one or two aircraft make up a layer. The remaining common offset against the radiosonde (about +0.3 K, see the Sounding page's Sonde check) cannot be found by comparing aircraft with each other at all — only an independent reference can, such as the radiosonde or, later, layer temperatures from the GNSS heights of pressure surfaces (see [GNSS height](#gnss-height-gnss--baro-difference)).

**A footnote — the vertical rates of the A220.** The ratio of an aircraft's inertial (BDS 6,0) to its barometric vertical rate should in principle follow the air temperature (dh/dH = Tv / T_ISA), a second, independent temperature source. Tested on 1 958 landings of 9–20 Oct 2026, it does not work for the fleet: the measured ratio did not follow the expected one at all (correlation −0.09) — most types blend the barometric altitude into their "inertial" vertical channel, so its long-term ratio to the baro rate carries no temperature signal. The one exception was the **Airbus A220 (BCS3)**: 55 landings, correlation +0.53 and a slope of 0.68 (95 % range 0.41–0.96), the only type that followed the temperature — possibly a GNSS-aided vertical channel. Not used (the GNSS heights of the pressure surfaces do the same job for all aircraft), but noted as a curiosity.

### GNSS height (GNSS − baro difference)

Aircraft report their barometric altitude as **pressure altitude** (referenced to 1013.25 hPa), so it tells which pressure surface they fly on; their ADS-B velocity messages (TC 19, about twice a second) also carry the **difference between the GNSS height and the barometric altitude** (25 ft steps, up to ±3 125 ft). Pressure altitude + this difference is the GNSS height of that pressure surface, and the difference itself is close to the surface's deviation from the standard atmosphere (D-value) — the quantity of a height chart: negative in cold air and troughs, positive in warm air and ridges. Each stored observation carries the aircraft's latest difference (`gmb_ft`, only when at most 5 s old; NULL when not sent or saturated) and its NACp (`nacp`, at most 30 s old), taken from the aircraft's ADS-B messages in memory — no extra database writes. Shown as the heights of the pressure surfaces and thickness temperatures on the Sounding page's Time–height section and as height contours with the geostrophic wind on the Wind Map (see *Heights of the pressure surfaces* below).

What the first days of data (19–21 Oct 2026) showed: the aircraft send the difference whenever their GNSS is healthy (96 % of the rows with NACp ≥ 8 carry it) and mostly stop when it is degraded, so jammed aircraft simply have none. Against the Jokioinen radiosonde the raw aircraft heights of the pressure surfaces lie about 24 m too high near the ground, about 0 m at FL250–FL330 and 6 m too low above: the GNSS height is ellipsoidal (about 18 m above mean sea level here, the geoid — removed separately since 22 Oct 2026, see *Geoid* below), and the rest follows the aircraft's speed — the static pressure error of the altimeter grows with Mach. Each airframe has its own offset of typically ±9 m, but only about 40 % of it repeated from one day to the next. A climb's height gain between two pressure altitudes gives the mean temperature of the layer to about ±0.5 K (FL100–FL300) or ±0.8 K (5 000 ft layers) — once the speed-dependent error is corrected (uncorrected, the layers came out 1–2 K too cold). Above about FL170 the slope of the pressure surface gave geostrophic winds within about 7–13 kt of the measured ones.

#### Heights of the pressure surfaces (calibration and products)

`collector/gnss_heights.py` turns the difference into the height of the pressure surface above mean sea level:

    z = (pressure altitude + GNSS − baro) × 0.3048 − N(lat, lon) − curve(altitude) − offset(airframe)

**Geoid.** The aircraft's GNSS height is measured from the WGS84 ellipsoid; `N` is the EGM96 geoid height at the aircraft's position (`collector/geoid.py`: a 5′ grid over 57.5–65.5° N, 16–34° E built into the file, about 12 kB, bilinear) — about 17.9 m at EFHK, 19.1 m at Jokioinen, 18.2 m at Tallinn and 14.9 m east of Kotka, falling by about 3 m per 100 km east of Helsinki. It is removed from every aircraft value (D-values, the Wind Map heights and geostrophic wind, thickness edges and the sonde comparison), so the calibration `curve` holds only the aircraft's pressure error. On 20–22 Oct 2026 data this moved the Wind Map geostrophic wind by about 1 kt and the layer thicknesses by 0.03–0.1 K — small, but it removes a false east–west slope of the pressure surfaces. Hours and sonde comparisons stored before the change are computed again once at start while their observations exist; older stored hours get the geoid at the receiver subtracted when read.

**Calibration (self-tuning).** After each Jokioinen sounding the hourly jobs compare every aircraft within 150 km of the balloon that passed a level within ±1 h of it (NACp ≥ 8, outside its GPS degradation episodes) with the sounding's measured height of that pressure surface — the balloon's position at each level is followed from the sounding's own winds as it drifts (tens of km by FL300), and keep the residuals per airframe and 5 000 ft band in `gnss_cal`. The correction is then fitted again from the last 30 days: `curve` per 5 000 ft band (linear between band centres; blended with a built-in default from the October 2026 data while a band has fewer than about 5 airframe cells, so it works from the first start and follows the data as they accumulate) and a small per-airframe `offset` (shrunk towards 0 until the airframe has been seen at several soundings). `/api/gnss/calibration` shows the current curve, the soundings and pairs used and the offsets, and the Sounding page's **Sonde check** lists them per band, per aircraft type and per airframe (see below). The optional `GNSS_CAL_SLOPE = True` also moves each aircraft's value from FL200 up to the balloon's position with the slope of the pressure surface seen by the aircraft of the band: on the first 6 soundings this halved the sounding-to-sounding scatter at FL250–FL350 (12–13 → 4–7 m), but it also removed most of the fall of the correction with altitude and made the independent thickness-temperature check worse (FL100–FL300 −0.6 → −0.9 K against Mach/TAS), so it is off until more soundings decide.

**Hourly products** (`gnss_hours`, stored raw so a new calibration also corrects the past): per hour and altitude layer the airframes' mean difference (→ **D-value**, the height of the surface minus its standard-atmosphere height, median of the airframes, moved to the layer centre), and per climb or descent the GNSS heights of the pressure surfaces at the edges of the 5 000 ft layers 0–40 000 ft, of 1 000–5 000 ft and of FL100–FL300, with whether it climbed or descended (hours stored by an older version are computed again once at start while their height series still exist) (→ **thickness temperature** Tv = g₀ ΔH / (R ln(p₁/p₂)), with H the geopotential height — the airframe offset cancels, and it does not use the Mach/TAS temperatures at all). **The slope of the pressure surfaces** (from 12 Nov 2026, cells version 4; `slope_dz()`, `layer_winds()`, `tk_slope()` in `collector/gnss_heights.py`): the aircraft crosses the two edges of a layer at different places — 14 / 20 / 25 km apart in the median at 1 000–5 000 / 5 000–10 000 / 10 000–15 000 ft — so the measured height difference also contains the slope of the pressure surface over that distance, by the geostrophic relation Δz = (f / g) · (v · Δx − u · Δy), with (Δx, Δy) east / north from the lower to the upper crossing and (u, v) the wind of the layer. 30 kt across 20 km is 4 m, 0.7 K in a 5 000 ft layer; and because (Δx, Δy) points away from the airport for climbs and descents alike it does not average out, but changes sign when the flow turns. This was the unexplained *drift* of the thickness temperature: against the MEPS model +0.5…+1.4 K in every layer above 5 000 ft on 3–9 Nov 2026 and −0.7…−1.8 K at 15 000–30 000 ft on 10–12 Nov. Each thickness row now also stores (Δx, Δy) in km and Δz in m, computed with **the hour's own area wind** (`profile_hours`; the hour before while the hour is in progress — no model), and the read side subtracts Δz; the stored hours are computed again once after the update (logged as *GNSS heights: stored N hour(s)*), and the Moisture (trial) offsets are then learnt again. Tested on 6 083 layer crossings of 3–12 Nov 2026: the difference aircraft − MEPS against the predicted Δz has a regression slope of 0.96 / 1.17 / 1.23 and r 0.24 / 0.57 / 0.68 (1–5 / 5–10 / 10–15 thousand ft); the hourly thickness temperature against the model's layer temperature has an SD of 0.43–0.77 K in place of 0.71–1.40 K above 5 000 ft, and the two periods now differ by 0.2–0.7 K in place of 1.2–2.8 K. What is left at 15 000–30 000 ft is a steady −0.3…−1.2 K, the level of the height calibration bands. Where the hour has no wind for a layer the row is used as before. Rows are written 4 h after the hour (an aircraft's visit is stored only when it has left), the newer hours are computed when the page asks; at the first start the hours since the logging began are back-filled. Shown on the Sounding page's Time–height section (**Height of the pressure surfaces**, **Height change 6 h**, **Thickness temperature check**) and on the Wind Map (**Heights**). These are new and will be tuned as data accumulate — in particular the calibration in stronger winds and the geostrophic wind of the Wind Map.

**Dense height series** — besides the throttled observations, every aircraft visit is recorded as a compact series in the `height_series` table (`collector/height_series.py`): a row whenever the pressure altitude of its ADS-B positions or the GNSS − baro difference steps by 25 ft, when its NACp changes or the difference stops, plus a position keyframe every 20 s (a value flickering between two neighbours in level flight is recorded at most every 10 s). From 7 Nov 2026 a difference or NACp change writes a row only while the altitude is current (an airborne position at most 10 s before, `ALT_STALE_SEC`): before, when the positions paused (e.g. GNSS lost) while the aircraft kept sending its velocity, such rows carried the altitude of minutes earlier (6 Nov: 39 000 ft one second, 4 875 ft the next). Both quantities come in 25 ft steps, so the series is as exact as twice-a-second samples but small: about 2–4 kB per climb or descent, under 1 kB for a level overflight, one INSERT per visit (written once a minute). Visits with fewer than 10 rows with a difference are not stored. Research data for thin-layer thickness temperatures, the speed-dependent altimeter error and level-leg geostrophic winds; kept `HEIGHT_SERIES_DAYS` (default 30) days and purged daily (archived first when **Archive before purge** is on); `HEIGHT_SERIES = False` turns it off.

---

## Project Structure

```
mode_s_wind/
├── README.md                  # The overview and the index of the documentation (the technical reference is in doc/tech/, from 25 Dec 2026)
├── CHANGELOG.md               # Dated record of all changes
├── LICENSE                    # GNU GPL v3
├── CITATION.cff               # How to cite / credit the project (GitHub "Cite this repository")
├── config.py                  # All configuration settings
├── config_local.py            # This machine's own settings (optional, gitignored — not committed)
├── config_local.py.example    # Template for config_local.py (the cloud-server case)
├── config_override.py         # Reads config_local.py into Config at start-up
├── api_keys.py                # Local API keys (gitignored — not committed)
├── api_keys.py.example        # Template for api_keys.py (safe to commit)
├── run.py                     # Main entry point; starts collector, JSON poller, Radarcape status, windshear / GPS sweeps,
│                              # housekeeping, hourly-jobs, radiosonde, MEPS and autopurge threads, then Flask
├── requirements.txt           # Python dependencies (pyModeS, flask, pygeomag)
├── install.sh                 # Raspberry Pi install script (venv + dependencies)
├── update.sh                  # Update from GitHub: backup, git pull, checks, restart, rollback
├── deploy/                    # Examples for the cloud server: nginx-mode-s-wind.conf (HTTPS proxy),
│                              # modes-wind.service (venv), modes-tunnel.service (home → cloud tunnel)
├── tools/
│   ├── archive_query.py       # Combine monthly archive files + running DB into one analysis DB / CSV query
│   ├── load_metar_history.py  # Load the airport's METAR history (IEM archive) into metar_reports
│   └── repair_ap_altitudes.py # One-off: remove the rows with another aircraft's altitude (2–6 Nov 2026), recompute the hours
├── database/
│   ├── db.py                  # SQLite connection management + schema migrations
│   ├── maintenance.py         # Purge / statistics / autopurge logic for the Maintenance page
│   ├── archive.py             # Monthly archive files before purge, snapshots (VACUUM INTO, gzip), downloads
│   └── schema.sql             # Database schema
├── collector/
│   ├── receiver.py            # Beast TCP connection + EHS decoder (NACp / NIC, BDS 5,0/6,0 pairing + raw reply buffer)
│   ├── radarcape_json.py      # Radarcape JSON/MLAT poller
│   ├── json_feed.py           # local JSON feed of the aircraft list for other programs (127.0.0.1, off by default)
│   ├── beast_feed.py          # local Beast feed of the (merged) replies for other programs (127.0.0.1, off by default)
│   ├── radarcape_status.py    # The Radarcape's own status (systemstatus.json, every 60 s, RAM only)
│   ├── mlat_rec.py            # Pair recorder (own multilateration, step 0a): the GPS stamps of replies heard by two or more GPS-timed receivers → data/mlat_raw/ and data/mlat.db (merged servers only)
│   ├── mlat_fix.py            # Own multilateration, step 1: position fixes from replies heard by three or more receivers (counter-clock line, solver, two-solution tracker, error against ADS-B)
│   ├── msg_stats.py           # Mode S / ADS-B message statistics for the Statistics page (RAM; hourly rows kept over restarts)
│   ├── radio_horizon.py       # Radio horizon / ducting indicator: how far lower-level aircraft are heard, per receiver and hour (table horizon_hours)
│   ├── traffic.py             # Data transfer counters for the Statistics page: Beast, aircraft list, status, web served, network interface (traffic_hours)
│   ├── beast_sig.py           # Beast signal-level byte beside pyModeS's parser (Statistics page signal histogram)
│   ├── health.py              # Heartbeats of the background parts for the system health indicators (RAM only)
│   ├── aircraft_db.py         # Optional BaseStation.sqb registration / type lookup (cached, read-only)
│   ├── regdb_update.py        # Daily aircraft database update: tar1090-db + plane-alert-db → aircraft_ref.db, completes BaseStation.sqb
│   ├── special_traffic.py     # Military / government visit log (Maintenance page only)
│   ├── writer.py              # Batched SQLite writer (storage mode, write throttle, flight sessions)
│   ├── wind_calc.py           # BDS 5,0 + 6,0 computed wind, TAS sources, ISA-deviation estimate
│   ├── atmos.py               # Mach/TAS air temperature, altitude-layer profiles, hourly profile archive
│   ├── declination.py         # Position-based magnetic declination (WMM2025 via pygeomag)
│   ├── heading_cal.py         # Per-airframe heading offset learning and wind correction
│   ├── departures.py          # Departure climb-out profile capture (200 ft bands, raw replies, windshear band comparison of the climb-out; bands 5 200–10 000 ft for the inversion aloft, 2026-11-10)
│   ├── sondes.py              # Radiosonde soundings from FMI open data (fetch, store in data/soundings)
│   ├── mast.py                # Kivenlahti mast from FMI open data (10-min steps, table mast_obs, 7-day back-fill)
│   ├── gfs.py                 # GFS forecast to +384 h for the Weather pages (NOMADS GRIB filter → data/gfs_wx.db; GFS_WX)
│   ├── gfs_skill.py           # how good GFS (and MEPS) has been at the airport against its METAR, by lead day
│   ├── grib2.py               # small plain-Python GRIB2 reader (lat / lon grid, simple packing) for the GFS cut-outs
│   ├── wx_reports.py          # METAR archive (metar_reports) and pilot reports of ilmailusaa.fi (pilot_reports)
│   ├── edr.py                 # Turbulence (EDR) of each landing / departure from its raw reply series
│   ├── boundary.py            # Boundary layer per hour: wind 0–5000 ft, low-level jet, surface inversion (bl_hours; temperatures / winds to 10 000 ft for the inversion aloft)
│   ├── meps.py                # MEPS model profiles from MET Norway (OPeNDAP, plain Python), MEPS check
│   ├── sonde_verif.py         # Automatic verification of the area profile against the radiosonde (Sonde check)
│   ├── height_series.py       # Dense pressure-altitude / GNSS − baro series per aircraft visit
│   ├── kinematics.py          # Hourly vorticity / divergence from plane fits of the aircraft winds
│   ├── gnss_heights.py        # Heights of the pressure surfaces: sonde calibration, D-values, thickness temperatures
│   ├── moisture.py            # Trial moisture indicator (thickness Tv − Mach/TAS T, offsets from the MEPS model or the soundings)
│   ├── tcorr.py               # Upper-level temperature correction learnt from the MEPS check (applied when served)
│   ├── geoid.py               # EGM96 geoid height over southern Finland (built-in 5′ grid)
│   ├── windshear.py           # Approach tracker: ILS corridor, go-arounds, live windshear alerts, approach history capture (wind bands, GNSS quality, roughness, autopilot, band profile, raw series, windshear report)
│   ├── blind_approach.py      # Approach record without a position (GNSS lost): runway from the BDS 5,0 track, distance from the altitude; the daily check
│   ├── shear.py               # Windshear detection v2: TAS − GS headwind ramps along the path, F-factor, band wind change vs all flights of 45 min
│   ├── approach_cond.py       # Provisional approach-conditions index (roughness → 0–10)
│   ├── gps_switch.py          # GPS pages: dates the morning step down and the evening step up of the degraded share from the tracker's minute counts (change point) and by the 10-minute rule
│   ├── gps_quality.py         # Area-wide GPS quality monitor: hourly buckets (RAM + DB), degradation episode log
│   └── filter.py              # Observation quality filters
├── web/
│   ├── app.py                 # Flask app + all API routes
│   ├── access_log.py          # Compact access / misuse log (logs/access.log), login lockout
│   ├── users.py               # Web users: built-in, maintenance and users-file logins (hashed), Maintenance page management
│   ├── rights.py              # Which receivers a user sees one by one (own receivers, Full view; webrights.json), the filtering of the API answers, and the GNSS data (Full view only), the Pilot right (the Pilot view and page), the MLAT right (the Statistics page's MLAT tab), the FIN right (the meteograms in Finnish)
│   ├── shared_login.py        # Phasing out the shared built-in login: end date, notice, usage counts
│   ├── whats_new.py           # Version v.DDMMYYYY (newest of doc/whats_new.md, CHANGELOG.md), What's new notes, user guides
│   ├── api/
│   │   ├── gps_aircraft.py    # GPS history of one aircraft / type by day, the overview of all traffic; the gps_aircraft_days / gps_flights / gps_rx_days roll-ups (2026-11-08)
│   │   ├── pilot.py           # The Pilot view and page: briefing, final approach and climb-out by runway, winds aloft, icing, turbulence, GNSS counts, My flight (Pilot right)
│   │   ├── sounding.py        # Sounding aggregation logic (area, hourly archive, single flight)
│   │   ├── lowlevel.py        # Airport low-level profile (landings + departures, 200 ft bands)
│   │   ├── windmap.py         # Gridded wind map aggregation logic, cross-section along a line
│   │   ├── weather.py         # Weather page: stored MEPS surface maps → frames for the browser
│   │   ├── radar.py           # FMI radar composite (rain rate) on demand: FMI's new layer read through our own style, the old one as the fallback
│   │   ├── spacetime.py       # Windshear page ST view: headwind change of every band of every flight
│   │   ├── mast.py            # Kivenlahti mast: series, hour means, profile with Mode S / MEPS / sonde, comparison
│   │   ├── health.py          # System health indicators of the Statistics page
│   │   └── climate.py         # Climate tab of the Statistics page: a measure by day, hour of the day, month, runway and surface wind (reads only; landings and METARs kept in memory)
│   └── templates/
│       ├── base.html          # Navbar, status indicator, config badges
│       ├── _about.html        # The About window (author, receiver site, MODE-S Wind in a nutshell), included by base.html
│       ├── _contact.html      # The author's contact rows (About window and the shared-login notices)
│       ├── _shared_notice.html # Notice window of the shared test login (grace period)
│       ├── _moved_notice.html # "MODE-S Wind has moved" notice of an old server (SITE_MOVED_URL), pages and /app
│       ├── shared_ended.html  # Page shown to the shared test login after its end date
│       ├── live.html          # Live map page
│       ├── flights.html       # Flights page: flight list + the selected flight
│       ├── sounding.html      # Skew-T sounding page
│       ├── windmap.html       # Gridded wind map page
│       ├── weather.html       # Weather page (MEPS surface maps)
│       ├── windshear.html     # Approach monitoring + windshear page
│       ├── gps_quality.html   # GPS quality monitoring page
│       ├── gps_episodes.html  # GPS degradation episode map / list / scatter page
│       ├── gps_aircraft.html  # GPS Aircraft page: one aircraft's (or type's) good and bad days, overview of all traffic (2026-11-08)
│       ├── gnss_locked.html   # The GPS pages' former notice for users without Full view (unused from 5 Nov 2026: 404)
│       ├── pilot.html         # Pilot page /pilot (Pilot right only; 404 for everyone else)
│       ├── stats.html         # Mode S & ADS-B Statistics page
│       ├── _pilot_map.html    # The Pilot view's approach map: one markup for pilot.html and the mobile view's Now tab (from 23 Dec 2026)
│       ├── _stats_panels.html # The Statistics panels as Jinja macros (stats.html and the mobile view's Statistics)
│       ├── _mlat_charts.html  # The MLAT tab's Charts panels as Jinja macros (stats.html and the mobile view's MLAT view; from 22 Nov 2026)
│       ├── app.html           # Mobile view /app (Skew-T, Time–height, ILS, EDR · WS · ACI · ST, History, Statistics; ☰ menu)
│       └── maintenance.html   # Database maintenance page
├── static/
│   ├── css/style.css          # Dark/light theme stylesheet
│   ├── css/app.css            # Mobile view layout (top bar, menu, full-screen views)
│   ├── css/pilot.css          # The Pilot view's cards, charts and tabs (the phone and the /pilot page)
│   ├── icons/                 # Home-screen icons of the mobile view (app-192.png, app-512.png, apple-touch-icon.png;
│   │                          # from 18 Dec 2026 the MODE-S Wind badge on its navy, the ring inside the maskable safe zone)
│   └── js/
│       ├── live_map.js        # Live map, ATC display, atmosphere profile
│       ├── atc_display.js     # ATC map style shared by the Live Map and the Windshear map: history plots, vectors, range rings, labels with anti-overlap, map lines
│       ├── skewt_analysis.js  # Skew-T analysis: tropopause, isotherms, wind max, inversions, stability, shear / Ri
│       ├── skewt_chart.js     # Skew-T diagram (createSkewT), shared by the Live Map and the Sounding page
│       ├── skewt_indices.js   # Stability indices and levels for the Sounding page's Indices panel
│       ├── hw_profile.js      # The headwind profile of one flight (Windshear Approach History click, phone History card; from 31 Oct 2026)
│       ├── flights.js         # Flights page: list, search, map, vertical profile, time series (from 29 Oct 2026)
│       ├── sounding.js        # Sounding page: sources, data table, diagram controls
│       ├── timeheight.js      # Sounding page: time–height section of the hourly profiles
│       ├── mast.js            # Sounding page: the Mast view (tiles, profile, time series, comparison)
│       ├── windmap.js         # Wind map barb rendering + controls
│       ├── weather.js         # Weather page: time slider, controls, hover read-out
│       ├── weather_mg.js      # Weather page: the Meteogram view (place, model, range, panels)
│       ├── meteogram.js       # Shared meteogram drawing (SVG): temperature, precipitation, wind, pressure, clouds (Weather page and phone)
│       ├── wx_layer.js        # Shared weather canvas: rain / snow, clouds, fog, gusts, 2 m temperature, isobars, H / L (MEPS and FMI radar grids; smooth bands / shading or cells); the frame store (the fetched hours kept in memory by model and grid)
│       ├── live_wx.js         # Live Map weather overlay panel (MEPS / FMI radar / both, 2.5 km detail, wind, receiver coverage, opacity)
│       ├── live_inset.js      # Live Map: the EFHK close-up box (its own zoom, minimized by default; follows the map and label settings)
│       ├── apt_now.js         # The airport's weather of now as a box (MEPS, Δ METAR, mast rows): Live Map and the phone's Mast view
│       ├── windmap_analysis.js # Wind map smoothed field, isotachs, streamlines, jet axis
│       ├── windmap_xsection.js # Wind map vertical cross-section along a drawn line
│       ├── windshear.js       # Approach strips, ILS profile, windshear detection
│       ├── ws_cond_chart.js   # ACI / ACI + WS chart of the Windshear page, shared with the mobile view
│       ├── app.js             # Mobile view /app: menu, views, refresh, touch read-outs
│       ├── app_wx.js          # Mobile view /app: the Weather view (MEPS maps, 2.5 km detail, radar, slider, animation, live traffic)
│       ├── rx_markers.js      # The receivers as small triangles on the maps (Live Map, Weather, Wind Map and the phone's Weather view)
│       ├── app_mast.js        # Mobile view /app: the Mast view (EFHK now, profile, boundary layer with the mast, comparison)
│       ├── app_mg.js          # Mobile view /app: the Meteogram view (meteogram.js compact)
│       ├── app_gnss.js        # Mobile view /app: the GNSS view (Full view only: degraded GPS now, per hour, live list, spoofing indicators)
│       ├── app_mlat.js        # Mobile view /app: the MLAT view (MLAT right only): the panel chips and the Recorder panel (recorder state, clock agreement, histogram, by direction, by reply type / signal / aircraft; loads mlat_charts.js for the Charts panel)
│       ├── app_mlat_map.js    # Mobile view /app: the MLAT view's own-MLAT map, replay bar, selected aircraft and the panels Traffic / Fixes / Flights (from 20 Nov 2026)
│       ├── app_pilot.js       # The Pilot view (/app) and the Pilot page (/pilot), Pilot right: EFHK now, approach, departure, aloft, icing, turbulence, GNSS, My flight, weather map presets
│       ├── pilot_map.js       # The approach map on the right of the wide Pilot page: wind band, values and turbulence on the finals, live traffic with ATC labels on request
│       ├── ils_profile.js     # Compact ILS profile (glideslope, traffic, barbs) for the mobile view
│       ├── gps_quality.js     # GPS quality charts, heatmap, live table
│       ├── gps_episodes.js    # GPS Episodes page: map, episode list, altitude/distance scatter
│       ├── gps_aircraft.js    # GPS Aircraft page: key figures, day chart, calendar, flights; overview: weekday × hour, types, airlines (2026-11-08)
│       ├── stats.js           # Statistics page: polling, tables, rate chart, signal histogram, range rings, system health (also embedded in /app, window.MST_EMBED / MsStats)
│       ├── mlat_map.js        # Own MLAT map (Statistics → MLAT → Map, MLAT right): our own position fixes against the broadcast ADS-B tracks
│       ├── stats_climate.js   # Statistics page, Climate tab: year grid, hour and month charts, runway bars, wind diagram (canvas)
│       ├── panel_order.js     # Statistics page: the panels can be dragged into another order by their title bar and folded to it (also the MLAT tab's Recorder and Charts views, and the phone's Statistics and MLAT Charts); kept in the browser
│       ├── mlat_charts.js     # MLAT tab, Charts view: statistics of the own position fixes (error over time and by distance, scatter, clock, aircraft, unresolved)
│       └── maintenance.js     # Maintenance page client-side logic (purge controls, autopurge, stats)
├── overlays/                  # GeoJSON overlays served to the Windshear map
│   ├── efhk_ils.geojson       # EFHK ILS centreline geometry (all runways)
│   ├── efhk_apt.geojson       # EFHK airport layout (runways, taxiways)
│   ├── efhk_coast.geojson     # Coastline overlay (the ATC map style of the Live Map and the Windshear map)
│   ├── efhk_aqua.geojson      # Water / aqua polygons (not drawn since 30 Oct 2026; was the ATC+CA / Black+CA overlay level)
│   └── efhk_ats.geojson, efhk_border.geojson, efhk_fir.geojson, efhk_nav.geojson
│                              # Present but not currently loaded by any page (reserved for future overlays)
├── doc/                       # README screenshots, Skew-T user guide (SkewT_User_Guide.pdf), Approach Conditions Index article,
│                              # Sounding page / Wind Map guide (Sounding_Page_User_Guide.pdf), windshear guide
│                              # (Windshear_User_Guide.pdf), Mode S & ADS-B / Statistics page guide
│                              # (Statistics_User_Guide.pdf), mobile view guide (Mobile_User_Guide.pdf), meteogram guide
│                              # (Meteogram_User_Guide.pdf, in Finnish Meteogram_User_Guide_FI.pdf), GPS pages guide (GPS_User_Guide.pdf), MODE-S Wind Tactical field test (MODE-S_Wind_Tactical_First_Outdoor_Test_08112026.pdf) and brochure (MODE-S_Wind_Tactical_Brochure_Green_11_2026.pdf), retired windshear algorithms
│                              # (Windshear_Algorithms_v1_Legacy.pdf), windshear study log
│                              # (EFHK_MODE_S_EHS_Windshear_Detection_Study.pdf), Mode S & mast study log (EFHK_Mode_S_Mast_Wind_Study.pdf),
│                              # EDR explained (EDR_Explained.pdf), the D-D-D method note (Data_Driven_Development_DDD.pdf),
│                              # receiving station overview
│                              # (MODE_S_Wind_Receiving_Station_OH2GAX.pdf) and its 2-page brochure
│                              # (MODE_S_Wind_Receiving_Station_Poster_OH2GAX.pdf, _A3), whats_new.md (user notes of the
│                              # latest versions) and guides.md (the guides of the User guides tab) for the What's new window
│   └── tech/                  # The technical reference, split from the README on 25 Dec 2026 — one file per page or area:
│                              # install.md, receivers.md, architecture.md (this file), web-interface.md, live-map.md, flights.md,
│                              # sounding.md, wind-map.md, weather.md, windshear.md, gps.md, pilot.md, statistics.md, mobile.md,
│                              # database.md, maintenance.md, api.md
├── data/                      # SQLite database (created at runtime); BaseStation.sqb and aircraft_ref.db (daily aircraft database update); soundings/ (radiosondes)
├── logs/                      # Log files (created at runtime)
└── tmp_files/                 # Local scratch folder (gitignored)
```
