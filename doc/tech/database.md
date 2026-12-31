# MODE-S Wind — Database

*Part of the MODE-S Wind technical documentation — The tables and direct queries. Back to the [README](../../README.md); the other parts are listed [there](../../README.md#documentation).*

---

## Database

The SQLite database is stored at the path configured in `DB_PATH` (default: `data/modes_meteo.db`). It uses WAL journal mode for safe concurrent access.

### Tables

**`flights`** — one row per continuous contact session with an aircraft:

| Column | Description |
|--------|-------------|
| id | Auto-increment primary key |
| icao | ICAO24 hex address |
| callsign | Flight callsign (if decoded) |
| first_seen / last_seen | Unix timestamps (UTC) |
| first_lat / first_lon | Position of the first observation of the session (if known) |
| max_altitude / min_altitude | Altitude range observed (ft) |
| obs_count | Total raw observations stored |
| meteo_count | Observations with any meteo data |

**`gps_quality_hours`** — one row per completed UTC hour of GPS degradation monitoring:

| Column | Description |
|--------|-------------|
| ts | Unix timestamp of the hour start (UTC) — primary key |
| events | Total GPS degradation event count this hour |
| total | Unique aircraft seen this hour |
| degraded | Unique aircraft with at least one degradation event |
| fl_bands | JSON object mapping FL band labels to per-band event counts |
| nacp_events | Events flagged by the NACp signal this hour |
| freeze_events | Events flagged by the Freeze signal this hour |
| gap_events | Events flagged by the Gap signal this hour |
| adsb_loss_events | Events flagged by the ADS-B loss signal this hour (MLAT covering GPS dropout) |
| method | Counting-method version the hour was recorded with (1 – 4, see *Counting-method versions* under GPS Quality); existing rows were assigned 1 or 2 automatically by timestamp |
| nic_events | Events flagged by the NIC (integrity) signal this hour (0 before method 4) |
| band_detail | JSON per-band detail (`NULL` in older rows): `{"ac": {band: distinct aircraft seen}, "deg": {band: distinct degraded aircraft}, "sig": {band: {signal: events}}}`; bands below FL010 are not counted in `ac`; zero entries are omitted. Also `sev` / `s0` (severity), `spf` / `spa` / `spl` (spoofing indicators) and `t10` (10-minute slots) — see *Finer detail* under GPS Quality |

Written automatically when each hour rolls over (24 writes per day). Loaded on startup to restore up to 6 months of time-series history (the heatmap uses the most recent 31 days). Rows written before a per-signal column existed carry 0 in it and are displayed as grey "Unknown" bars in the chart until they age out.

**`gps_quality_zone_hours`** — same structure as `gps_quality_hours` but with an additional `zone` column and a composite `PRIMARY KEY (ts, zone)`; stores hourly buckets for the **50 nm** and **20 nm** distance zones separately from the All view:

| Column | Description |
|--------|-------------|
| ts | Unix timestamp of the hour start (UTC) |
| zone | Zone identifier: `'50nm'` or `'20nm'` |
| events | Total GPS degradation event count this hour within the zone |
| total | Unique aircraft seen this hour within the zone |
| degraded | Unique aircraft with at least one event within the zone |
| fl_bands | JSON object mapping FL band labels to per-band event counts |
| nacp_events | Events flagged by NACp within the zone |
| freeze_events | Events flagged by Freeze within the zone |
| gap_events | Events flagged by Gap within the zone |
| adsb_loss_events | Events flagged by ADS-B loss within the zone |

Written in parallel with `gps_quality_hours` on each hour rollover (up to 2 extra rows per hour — one per zone). Zone data begins accumulating from the first deployment of this feature; the `gps_quality_hours` table is not modified. Loaded on startup via a separate query per zone. Also has the `method`, `nic_events` and `band_detail` columns.

**`gps_quality_live`** — checkpoint of the hour in progress, one row per zone (`all`, `50nm`, `20nm`): `zone`, `ts` (hour start) and `data` (JSON bucket including the ICAO lists of aircraft seen / degraded). Rewritten every 60 s; read on startup to resume the current hour after a restart. An additional row `_episodes` holds the GPS degradation episodes open at the last checkpoint (JSON), so that they continue after a restart.

**`gps_episodes`** — GPS degradation episode log: one row per aircraft per continuous degraded period within `GPS_EPISODE_RADIUS_NM` (default 100 NM) of the airport; see *Degradation episode log* under [GPS Quality](gps.md#gps-quality--gps):

| Column | Description |
|--------|-------------|
| id | Auto-increment primary key |
| icao / callsign / registration / aircraft_type | Aircraft identity (last known value during the episode) |
| t_start / t_end | Unix timestamps (UTC) of the first and last degraded sweep |
| duration_s | `t_end − t_start` in seconds |
| sweeps | Number of degraded 5-s sweeps in the episode |
| signals | Comma-separated signals that occurred: `nacp`, `nic`, `freeze`, `gap`, `adsb_loss` |
| min_nacp / min_nic | Lowest fresh (≤ 30 s old) NACp and NIC during the episode, `NULL` if none received |
| min_alt / max_alt | Altitude range (ft, pressure altitude) during the degraded sweeps |
| start_lat / start_lon / start_alt / start_track / start_vrate / start_gs / start_dist_nm | Snapshot at the first degraded sweep (position as currently known, distance from the airport) |
| end_lat / end_lon / end_alt / end_track / end_vrate / end_gs / end_dist_nm / end_pos_age | Snapshot at the last degraded sweep; `end_pos_age` = age (s) of the position at that moment |
| rec_lat / rec_lon / rec_alt / rec_dist_nm | First clean sweep after the last degraded one (recovery point); `NULL` when the episode ended `lost` or `below_min_alt` without a clean sweep |
| end_reason | `recovered`, `lost`, `below_min_alt` or `shutdown` (server stopped > 10 min while the episode was open) |
| method | GPS counting-method version (4) |
| severe_sweeps | Degraded sweeps with an unusable position (NACp 0, NIC 0 or no own ADS-B position); `NULL` in older rows |
| spoof | Spoofing indicators seen while the episode was open, e.g. `mlat_dis,gmb_jump` (`mlat_dis`, `gmb_sat`, `gmb_jump`, `pos_jump`; see *Finer detail* under GPS Quality); `NULL` = none |
| max_mlat_nm | Largest flagged distance between the own ADS-B and the MLAT position (NM) |
| mlat_cmp | Sweeps in which the own ADS-B position could be compared with an MLAT position |
| gmb_min / gmb_max | Range of the GNSS − barometric altitude difference (ft, TC 19) while the episode was open |

Unique index on `(icao, t_start)`, index on `t_start`. Never auto-purged; manual purge on the Maintenance page.

**`approach_history`** — one row per completed landing approach (persisted by `WindshearTracker` via callback hook in `run.py`):

| Column | Description |
|--------|-------------|
| id | Auto-increment primary key |
| ts | Unix timestamp (UTC) of the landing: contact-lost (stale-out) moment, or the threshold-crossing time when the aircraft was tracked through the threshold |
| date_utc | `"YYYY-MM-DD"` — used for date-based filtering |
| time_utc | `"HH:MM"` — display time |
| icao | ICAO24 hex address |
| callsign | Flight callsign |
| registration | Aircraft registration (if known) |
| aircraft_type | Aircraft type code (if known) |
| runway | Runway designator, e.g. `"22L"` |
| rwy_heading | Runway approach heading (°) |
| bands_json | JSON object keyed by altitude ft MSL (as string; see `qnh_hpa`); value is `{"dir": int, "spd": float}` or `null` when no fresh wind was captured at that level (see `WIND_MAX_AGE_SEC`); e.g. `{"200": {"dir": 270, "spd": 15}, "400": null, …}` |
| go_arounds | Integer count of go-arounds performed by this aircraft before the final landing; 0 for normal straight-in approaches |
| qnh_hpa | METAR QNH (hPa) used to convert the band altitudes from pressure altitude to MSL; `NULL` when no METAR QNH was available (bands are then raw pressure altitude) |
| gnss_json | GNSS quality during the approach (`NULL` in older rows or when nothing was captured). `bands`: per altitude band (same keys and ±100 ft tolerance as `bands_json`) `{"nacp": lowest fresh NACp, "nic": lowest fresh NIC, "pa": largest age (s) of the aircraft's own ADS-B position, "fz": 1 if the position-freeze gate fired (from 6 Nov 2026 only while the own ADS-B position is fresh), "n": sweeps}`; `n` / `deg_n`: in-corridor sweeps / degraded sweeps; `first_deg`, `last_deg`, `rec`: `{"alt": ft MSL, "dist": NM to threshold}` of the first and last degraded sweep and of the first clean sweep after degradation. A sweep counts as degraded when NACp ≤ 6, NIC ≤ 6, the position freeze gate fired, or the aircraft is sending extended squitters but its own ADS-B position is ≥ 10 s old. Note that at the lowest altitudes `pa` also grows when the aircraft drops below the receiver's line of sight, so a large `pa` alone is not proof of jamming |
| rough_json | Approach roughness on the established final (`NULL` in older rows): per segment `hi` (3 000–1 000 ft MSL) and `lo` (1 000–200 ft MSL) bank-angle, track-rate, IAS, vertical-rate and crab-angle statistics from all raw BDS 5,0 / 6,0 replies, plus the METAR at landing time and the autopilot state `ap`; see [Approach roughness logging](windshear.md#approach-roughness-logging) |
| prof_json | Wind / temperature profile of the final approach per 200-ft band (`NULL` in older rows): averaged wind with sample count and spread, headwind component (TAS − GS) and Mach/TAS temperature; see [Approach roughness logging](windshear.md#approach-roughness-logging) |
| shear_json | Windshear report of the landing (detection v2, `NULL` when there were too few raw replies): `n` replies used, `drop` dropped, `noise` (kt), `len` path length (m), `a` / `d` highest / lowest height (ft MSL) and distance (NM) followed, `loss` / `gain` strongest ramp each way `{dv, sc (1-km equivalent), L (m), a1, a2, d1, d2, zone, exp, rel}` (`exp` the reference flights' change over the same heights, `rel` the ramp beyond it, from version 4), `cf` the confirmation of a ramp alert by the landings on the same runway direction within ±15 min `{k loss/gain, b confirming landings before, nb landings before, a / na the same after (null until known), fin}` (from 27 Oct 2026, only for reports with a zone ramp of ≥ 10 kt per 1 km), `fh` / `fh_a` horizontal F-factor over 1 km and its height, `bd` cleaned 200-ft band headwinds (TAS − GS), `band` the band change of the wind (as headwind along the runway) against all landings and departures of the previous 45 min `{b, a, ref, n (reference flights), np (wind pairs of the band), dv (vector change kt), lvl}`, `lvl` overall level (`none` / `adv` / `wsa` / `mba`), `v` = 5 (4 = band comparison of all flights mixed, before 27 Oct 2026; 3 = ramp advisories without the reference profile, before 26 Oct 2026; 2 = band comparison on TAS − GS, before the evening of 24 Oct 2026). Filled for older landings from `approach_series`, and upgraded from older versions, by a back-fill at startup. About 0.35 kB |

Indexed on `ts`, `date_utc`, and `runway`. Data volume: about 2 kB per landing with all JSON columns (bands ~0.4 kB, rough ~0.4 kB, GNSS ~0.6 kB, profile ~0.6 kB — measured 9 Oct 2026; windshear report ~0.35 kB from 24 Oct 2026), i.e. roughly 0.5 MB per day or 150–200 MB per year at EFHK traffic (about 230 landings per day); never auto-purged (manual purge on the Maintenance page). Older rows without the JSON columns are much smaller (bands only). Loaded on server startup to pre-populate the RAM approach list for immediate display in fresh browser sessions.

**`maintenance_config`** — key/value store for maintenance page settings:

| Column | Description |
|--------|-------------|
| key | Setting name (primary key) |
| value | Setting value as text |

Used keys: `autopurge_flight_enabled` (`'0'`/`'1'`), `autopurge_flight_days` (integer as text), `autopurge_last_run` (Unix timestamp as text); `archive_enabled` (`'0'`/`'1'`, Archive before purge), `archive_last_run`, `archive_last_rows`, `archive_last_error` (written by `database/archive.py`). Written by the maintenance API; read by the autopurge thread and the archive code.

**`observations`** — decoded observations, subject to `STORAGE_MODE` and the write throttle:

- Position: `lat`, `lon`, `altitude` (ft)
- Motion: `groundspeed` (kt), `track` (°), `vert_rate` (ft/min)
- `flight_id` (→ `flights.id`), `icao`, `ts`
- MRAR: `mrar_wind_spd/dir/temp/pressure/humidity/turbulence/fom`
- MHR: `mhr_temp/pressure/turbulence/wind_shear/icing/microburst/radio_height`
- Computed wind: `wind_spd/dir/qual`, `tas_source` (`BDS50` / `MACH` / `IAS`, see [Computed wind](architecture.md#computed-wind-bds-50--60)), `mag_decl` (declination used, °E)
- Raw BDS 5,0 / 6,0 inputs (stored for re-processing): `bds50_true_track`, `bds50_groundspeed`, `bds50_true_airspeed`, `bds50_roll`, `bds60_mag_heading`, `bds60_ias`, `bds60_mach`
- Consolidated best values: `best_wind_spd/dir/temp/pressure`, `meteo_source`
- `tm_temp` — static air temperature from BDS 5,0 TAS and BDS 6,0 Mach (°C; see [Air temperature](architecture.md#air-temperature-bds-50--60))
- `gmb_ft`, `nacp` — GNSS − barometric altitude difference (ft, from the ADS-B velocity message) and the NACp at the time of the observation, `NULL` when not available; used for the heights of the pressure surfaces (see [GNSS height](architecture.md#gnss-height-gnss--baro-difference))
- `rx_mask` (from 6 Nov 2026) — which receivers heard the reply that completed the observation: a bit per receiver (bit 0 the main receiver, bit 1 RX-02 …, the order of `EXTRA_RECEIVERS`), only when the receivers are merged (`RECEIVERS_MERGE`); `NULL` otherwise and for the rows before. For counting wind outliers per receiver later (e.g. `rx_mask = 2` — heard by RX-02 alone)
- `hdg_off`, `hdg_src` — heading calibration: offset (°) subtracted from the true heading for `best_wind_*` and its source (`A` own airframe, `T` type median, `F` fleet median, `D` default, `X` excluded — no best wind, `G` GNSS gate from 10 Nov 2026 — no best wind, `J` held by the own-wind check, from 13 Nov 2026 — raw values only, for the data checks; lower case = learn mode, not applied). `wind_spd / wind_dir` are the raw, uncorrected wind. See [Heading calibration](architecture.md#heading-calibration-per-airframe)

**`heading_cal`** — per-airframe heading offsets learnt from the data: `icao` (primary key), `typ` (ICAO aircraft type), `s`, `w`, `n` (faded least-squares sums and sample count; offset = −s/w), `t` (time the sums were last faded to), `flights` (completed flights with data), `last_ts`, `delta` (current offset, °), `updated`. One row per airframe (about 1–2 thousand rows), written once an hour for the airframes that changed and at shutdown; rows of airframes unseen for 8 half-lives (240 days) are deleted.

**`departure_profiles`** — climb-out profile of each departure (`collector/departures.py`): `ts` (end of capture), `t_start`, `icao`, `callsign`, `registration`, `aircraft_type`, `qnh_hpa`, `track` (initial climb track), `lat` / `lon` (first position), `ga` (1 = climb-out of a go-around: the aircraft was established on an approach, descending in an ILS corridor, or had crossed the threshold of its approach without a confirmed landing — low go-around or touch-and-go — when its climb began), `prof_json` (same format as `approach_history.prof_json`: per 200 ft band from 200 to 3 000 ft MSL — to 5 000 ft from 30 Oct 2026 — `n` / `ws` / `wd` / `sd` wind pairs and vector mean, `t` / `tn` Mach/TAS temperature trimmed mean and replies; from 10 Nov 2026 also the bands 5 200–10 000 ft with `t` / `tn` only, added a few minutes after the record). A departure is followed from within 6 NM of the airport, below 1 500 ft MSL, climbing ≥ 300 fpm, until it is above 5 300 ft (from 29 Oct 2026; before 3 300 ft), 25 NM away, descending or not updated for 60 s — the bands, the band comparison and the trial ramps still end at 3 300 ft, where the windshear report is made and whose time is the row's `ts` (as before); above it only the raw series grows, for the turbulence (EDR) of the climb (the climb no longer counts as *followed* for the maps there); every raw BDS 6,0 reply is paired with the nearest BDS 5,0 reply (≤ 2 s), its altitude interpolated between the 3-s sweeps (a climbing jet moves 150 ft in 3 s); temperature always, wind only with ≤ 5° bank and with the heading calibration applied. Committed when ≥ 3 bands have a temperature or a wind (turboprops report no Mach, so their climbs give winds only); one INSERT per departure, about 0.5–1 kB. Departures give fewer replies per band than approaches (they climb 4–5 times faster than a 3° glide path) and turn earlier (fewer wind pairs pass the bank gate); temperature is not affected by turns. Kept `DEPARTURE_PROFILE_DAYS` (default 90) days, purged daily (archived first when **Archive before purge** is on). `shear_json` (from 24 Oct 2026; `NULL` for go-arounds): windshear band comparison of the climb-out — `rwy`, `hdg` runway and its direction (`null` when the climb is not on a runway axis), `band` `{b band ft, a headwind change kt, ref the references' headwind kt, n reference flights, np wind pairs of the band, dv vector change kt, lvl}` (`null` without references), `lvl`, `v` = 9 (5: band by phase, 6: turboprop limits — the band then has `thr`; 9: the GNSS gate — `gq` the climb's degraded bands, `unv` / `ulvl` when it kept a level from an alert), the band with `ph` (`same` = compared with departures only, `all` = all flights with the phase bias removed), from 27 Oct 2026 `trial` = the trial headwind ramps along the climb (see *Departure ramps — trial*; no alert) (about 0.15–0.5 kB); filled for the stored departures by the back-fill at startup. The raw reply series of the climb is in `departure_series`. `DEPARTURE_PROFILES = False` turns the capture off.

**`profile_hours`** — hourly atmospheric profile archive: one row per completed UTC hour (`ts` = hour start) with the area profile of all aircraft within `SOUNDING_RADIUS_KM` of the receiver, `data` = `{"r": radius km, "n": observations used, "a": distinct aircraft, "lv": [[alt_lo, temp, temp_p10, temp_p90, temp_count, wind_dir, wind_spd, wind_sd, wind_count, ac_count], …]}` per altitude layer (1 000 ft to 10 000 ft, 2 000 ft above), and `"m": {"z": "DDHHMM", "q": QNH, "tt": °C, "td": °C, "cld": "BKN014"}` — the latest METAR of that hour (observation time within the hour or up to 20 min after; back-filled hours have none), for the Sounding page's ground line, dewpoint and parcel analysis. Computed a few minutes after each hour change from the observations (one read query and one insert; at startup missing hours of the last 31 days are back-filled from the observations still in the database), so the profiles survive the observation autopurge. About 0.4–1.2 kB per row, 24 rows per day; never purged. Shown on the Sounding page (**Area · hour**) and, from 7 Nov 2026, as the measured 850 hPa temperature of the meteograms (the 4 000–5 000 and 5 000–6 000 ft layers interpolated to 4 781 ft).

**`kinematics_hours`** — hourly vorticity / divergence profile (`collector/kinematics.py`): `ts` (hour start), `data` = `{"r": radius km, "lv": [[alt_lo, vort, div, se_vort, se_div, aircraft], …]}` in 10⁻⁵ s⁻¹, only layers with at least 6 aircraft spread in two directions (an hour without any has `"lv": []`). Computed by the hourly jobs from plane fits of the aircraft winds within `KINEMATICS_RADIUS_KM` (default 200 km); at startup missing hours of the last 31 days are back-filled. About 0.3 kB per row; never purged. Shown on the Sounding page's Time–height section (**Vorticity**).

**`gnss_cal`** — calibration of the GNSS heights of the pressure surfaces (`collector/gnss_heights.py`): `key` `sonde:YYYYMMDDHH` = the aircraft − sonde residuals of one sounding (`data` = `{"n": pairs, "c": [[icao, band, residual m, replies], …]}`, a few kB), `key` `current` = the fitted correction (`curve` per 5 000 ft band, airframe offsets `b`, `soundings`, `pairs`). Updated by the hourly jobs after each sounding; the correction uses the last 30 days.

**`gnss_hours`** — hourly raw GNSS-height cells: `ts` (hour start), `data` = zlib-compressed JSON `{"d": [[layer bottom, icao, mean GNSS − baro ft, mean altitude ft, replies], …], "tk": [[lo ft, hi ft, icao, height m at lo, height m at hi, mid time, +1 climb / −1 descent], …], "v": 3, "g": 1}` (the EGM96 geoid removed at each position, otherwise uncorrected — the current calibration is applied when read). Written 4 h after the hour, about 1–2 kB per row; kept `GNSS_HOURS_DAYS` days (default 0 = always).

**`sonde_verification`** — automatic comparison of the area profile with the radiosonde (`collector/sonde_verif.py`, shown under **Sonde check** on the Sounding page): `kind` (`launch` — area profile ±1 h around a sounding's launch; `hour` — an archived hourly profile vs the newest earlier sounding), `ts` (launch time / hour start, unique per kind), `sonde_key` (YYYYMMDDHH), `age_h` (profile middle − launch, h), `min_p` (top of the sounding, hPa), `aircraft`, `obs`, `n_t` / `t_bias` / `t_rms` (temperature layers, area − sonde, K), `n_w` / `w_rms` / `ws_bias` (wind layers, vector RMS difference and speed bias, kt) and `bands` (JSON, the same per altitude band). Written by the hourly jobs (3 launch rows and up to 24 hour rows a day, about 0.3 kB each); never purged.

**`meps_hours`** — MEPS model profiles (`collector/meps.py`, MET Norway open data, CC BY 4.0; shown under **MEPS check** and with the Skew-T **MEPS** tick box): `ts` (valid time, UTC hour), `run` (run start), `lead` (hours after it; +0 … +2 verification values, +3 … +8 provisional), `data` = JSON `{"p": [200 … 1000 hPa], "n": model points, "rad": km, "a": {"t": °C, "u": kt, "v": kt, "z": gpm, "rh": %, "q": g/kg}` (mean over the sounding radius), `"j": {…}` (the model column at Jokioinen)}. About 0.9 kB per hour (8 MB a year); never purged.

**`t_correction`** — the upper-level temperature correction learnt from the MEPS check (`collector/tcorr.py`, from 24 Oct 2026): `ts` (time of learning), `data` = JSON `{"ts", "days", "src": "meps", "n": {hPa: hours}, "bias": {hPa: Mode S − MEPS K}, "corr": {hPa: K added — 400, 300, 250, 200 hPa}}`. One row per hour, kept 90 days (about 0.3 kB per row); the newest row is applied. Created by the module when missing.

**`meps_ml_hours`** — MEPS on the model's own levels (`collector/meps.py`; the Skew-T **MEPS** profile; `MEPS_MODEL_LEVELS`): `ts`, `run`, `lead` as in `meps_hours` (+0 … +9), `data` = JSON `{"n": model points, "rad": km, "ps": [area, Jokioinen] surface pressure hPa, "a": {"p": hPa, "t": °C, "u": kt, "v": kt, "q": g/kg}` per model level from the top (56 levels, about 190 hPa … 12 m above the ground; area mean on the level, `p` = ap + b · mean surface pressure), `"j": {…}` (Jokioinen)}. About 3.3 kB per hour (29 MB a year); never purged.

**`meps_map_hours`** — MEPS model maps for the Wind Map (`collector/meps.py`; **MEPS** tick box and *Mode S − MEPS model*; `MEPS_MAP`): `ts`, `run`, `lead` as in `meps_hours`, `meta` = JSON `{"p": [150 … 1000 hPa], "x": [x0, dx, nx], "y": [y0, dy, ny]}` (the 31 × 31 points of the ± 300 km box in the model's Lambert projection, m), `data` = zlib-compressed little-endian int16 arrays `[t °C × 100, u kt × 10, v kt × 10 (true north), z gpm][level][point]` (−32768 = missing). About 50 kB per hour; rows older than `MEPS_MAP_DAYS` (7) are deleted at each fetch.

**`meps_wx_hours`** — MEPS surface maps for the Weather page (`collector/meps.py` kind `wx`, `web/api/weather.py`; `MEPS_WX`): `ts` (valid hour; rain and snow are those of the hour ending then), `run`, `lead` (the shortest stored), `meta` = JSON `{"x": [x0, dx, nx], "y": [y0, dy, ny], "f": ["p", "r", "s", "c", "l", "m", "h", "f", "b", "u", "v", "g", "t"]}` (10 km grid in the model's Lambert projection, m), `data` = zlib-compressed little-endian int16 planes in the order of `f`: sea-level pressure (hPa − 1000) × 10, rain and snow of the hour (mm × 100), total, low, medium and high cloud and fog (%, in 5 % steps), cloud base (m, in 50 m steps; missing where there is none), 10 m wind towards east / north and 10 m gust (kt, in 2 kt steps), 2 m temperature (°C × 10, whole degrees) and, from 7 Nov 2026, the **850 hPa temperature** `t8` (°C × 10; from the run's pressure-level file, the same hours and 10 km grid — not in `meps_wx25_hours`) and, from the afternoon, the meteograms' `td` `vi` `zl` `ca` (dew point °C × 10 from the 2 m temperature and `relative_humidity_2m`, visibility in 100 m with 500-m steps, freezing level m with 50-m steps from `altitude_of_0_degree_isotherm_from_above`, CAPE J/kg in 10-J/kg steps; with the surface fields) and `u8` `v8` (850 hPa wind, kt in 2-kt steps, turned to true north; with `t8`) — also 10 km only, −32768 = missing (rows of the first version have only `p r s c l`, rows before 24 Oct 2026 no `u v g`, rows before 1 Nov 2026 no `t`, rows before 7 Nov 2026 no `t8`). About 250 kB per hour for the whole MEPS area; rows older than `MEPS_WX_DAYS` (7) are deleted at each fetch.

**`height_series`** — dense pressure-altitude / GNSS − baro series per aircraft visit (`collector/height_series.py`): `ts` / `t_end` (first / last row), `icao`, `callsign`, `n` (rows), `n_gmb` (rows with a difference), `alt_min` / `alt_max` (ft pressure altitude), `data` = zlib-compressed JSON of integer columns `t` (0.1 s), `alt` (ft), `gmb` (ft), `lat` / `lon` (1e-4°), `nacp`, delta-coded except NACp; decoded by `height_series.decode()`. Rows older than `HEIGHT_SERIES_DAYS` (default 30) are deleted daily.

**`traffic_hours`** — data transfer counters of the Statistics page (from 27 Oct 2026, `collector/traffic.py`): `ts` (UTC hour), bytes of `beast`, `json` (aircraft list), `status` (receiver status page), `web` (served to the users), `rx` / `tx` (network interface); one row per hour, the hour in progress rewritten every 15 min; kept 400 days (purged daily).

**`service_starts`** — the starts of the service (from 31 Dec 2026, `collector/starts.py`): `ts` (the start), `stop` (the clean stop before it, or NULL), `kind` (`deploy` / `upgrade` / `reboot` / `other`), `info` (the version, the packages, *not clean*). One row per start; the last 200 are kept. Shown on the Maintenance page; the MLAT clock charts get the times alone.

**`msg_stats_hours`** — Statistics page history (from 25 Oct 2026, `collector/msg_stats.py`): `ts` (clock hour, UTC), `data` = zlib-compressed JSON with the hour's record — counters, interval and signal histograms, aircraft sets (for the distinct counts), the range-ring sectors — and its per-minute chart series; about 2–8 kB per hour, one INSERT an hour (also read by the 7 d window, see above) (housekeeping thread). Kept `MSG_STATS_DAYS` (default 7) days, older rows deleted at each write; shown in the Maintenance page's Database Statistics with a **Clear** button (the counts in memory stay). **`msg_stats_state`** — one row (`k` = `state`, `saved`, `data`) written at a clean stop and read back and deleted at the next start.

**`go_arounds`** — one row per go-around detected by the windshear tracker (from 25 Oct 2026): `ts` (time confirmed), `icao`, `callsign`, `aircraft_type`, `runway`, `alt_ft` (altitude when confirmed), `count` (go-around number of this flight), `low` (1 = climb-out at / after the threshold: low go-around or touch-and-go), `ws` (highest windshear level active at that moment for the aircraft or its runway: `none` / `adv` / `wsa` / `mba`). The last 24 h are loaded at startup for the Windshear page's log. A few rows a day (~0.1 kB each); never auto-purged — deleted with the approach history (Maintenance purges, Approach History *Clear*).

**`ws_alert_log`** (from 27 Dec 2026) — the Windshear page's alert log, so that it survives a restart: one row per log line — an alert when it is raised, a second row when it escalates. `ts` (time the line was logged), `key` (the alert: `icao:kind:dir`, a climb-out `icao:dep:kind:dir`), `lvl` (`adv` / `wsa` / `mba`), `data` (the entry as JSON, as the page gets it in `ws_log` of `/api/windshear/state`); primary key (`ts`, `key`, `lvl`), no other index. The row is written again when the entry gets a stronger value or its confirmation by the neighbouring landings. Written by the tracker's sweep in `run.py` (`_store_ws_log`), read at start-up (`_preload_ws_log`: the last 24 h, newest 100). About 0.4 kB a row; rows older than 24 h — the log's own range — are deleted at start-up and at most once an hour. Created at the first start of the new version (`CREATE TABLE IF NOT EXISTS` in `database/schema.sql`). Not archived, not in the Maintenance purges.

**`nopos_log`** (from 19 Nov 2026) — the events of the position-free approach logic: `ts`, `icao`, `callsign`, `aircraft_type`, `kind` (`blind` = an arrival without a position, `check` = the logic run on a landing that has one), `result` (`record` / `unconfirmed`; `match` / `missed` / `extra`), `runway` (of the logic), `true_rwy` (of the landing recorded from the position) and `info_json` (side source and its time-difference fit, seconds on final, lowest height, distance and time differences, the reason of a miss). About 200 rows a day (0.2 kB each), written in batches of 20 or every 10 minutes; rows older than `NOPOS_LOG_DAYS` (default 90) are deleted at start-up, and with the Approach History purges.

**`departure_series`** (from 27 Oct 2026) — raw reply series of each climb-out: `ts`, `icao`, `runway` (same `ts` / `icao` as the `departure_profiles` row) and `data` in the format of `approach_series` (BDS 5,0 / 6,0 replies with the height interpolated to the reply time, ADS-B velocity `v19`, the sweeps; `sw.dthr` = distance from the airport NM). From 29 Oct 2026 the series runs to 5 300 ft (before 3 300 ft) for the departures' EDR (200–5 000 ft): only about a third of the climb-outs had two straight 2-km pieces below 3 000 ft (a climb crosses it in about 80 s and turns early; a heading-based wind vector or the turning pieces were tried on the stored flights and did not agree with the straight-piece values, r 0.28 / 0.33). About 2–4 kB per departure (before 1–3 kB), for the trial departure ramps and the EDR; kept `APPROACH_SERIES_DAYS` like the approach series (archived first when **Archive before purge** is on).

**`bl_hours`** (from 29 Oct 2026, `collector/boundary.py`) — the boundary layer per UTC hour: `ts` (hour start), `data` = JSON {`w`: [[ft MSL, kt, dir, n]] wind 250–5 000 ft, `t`: [[ft MSL, °C, flights]] 400–3 000 ft (to 5 000 ft from 30 Oct 2026), `tt` / `q` METAR temperature / QNH, `llj` {ft, kt, dir, drop m/s, sh kt per 1 000 ft} or null, `inv` {dT, top} or null (top: the top of the warmest layer from 10 Nov 2026, stored hours recomputed), and from 10 Nov 2026, only with data, `ta`: [[ft MSL, °C, flights]] 5 200–10 000 ft and `wh`: [[ft MSL, kt, dir, n]] 5 500–10 000 ft in 500-ft bins}. See [Boundary layer](windshear.md#boundary-layer-from-29-oct-2026).

**`edr_json`** (from 29 Oct 2026, a column of `approach_history` and `departure_profiles`) — the flight's turbulence (EDR) from `collector/edr.py`: `{"v": method version, "m", "lo", "hi", "pk", "n", "seg": [{"e", "a": [alt0, alt1], "p": [[lat, lon], …]}]}`; `{"v":4,"m":null}` = no value (too few straight replies); `"w": 1` (from 23 Nov 2026) marks a value from the 200–400 m pairs; `"sp": n` (from 28 Dec 2026, version 4) the replies left out because their ground speed stood alone. `maintenance_config` key `edr_spike_backfill` marks the one-time recomputation of 28 Dec 2026 as done. See [Turbulence (EDR)](windshear.md#turbulence-edr-from-29-oct-2026).

**`metar_reports`** (from 29 Oct 2026, `collector/wx_reports.py`) — every METAR of the airport once: `station`, `ts` (observation time), `kind` (METAR / SPECI), `cor`, `auto`, `raw` (the full text), `src` (`live` = the WX poll, `iem` = `tools/load_metar_history.py`), `fetched`, the parsed `wdir` / `wspd` / `wgst` (kt) / `wvar`, `vis` (m), `wx`, `cld` (lowest cloud group or CAVOK / NSC …), `tt` / `td` (°C), `qnh` (hPa) and `ws` — the windshear group as `R22L`, `R22L R22R` or `ALL` (NULL = none). Unique per station, time and correction. Never purged (about 17 500 rows a year).

**`special_visits`** (from 1 Nov 2026, `collector/special_traffic.py`) — military / government visit log: `icao`, `callsign`, `cls` (mil / gov / pol), `src` (pad = plane-alert-db, tar1090), `operator`, `ac_type`, `descr`, `registration`, `country` (of the ICAO address block), `t_first` / `t_last`, `min_dist_nm` with `cl_lat` / `cl_lon` (0.01°), `min_alt` / `max_alt`, `sweeps`, `pos_sweeps` (own ADS-B position), `deg_sweeps` (GNSS degradation signal), `min_nacp`. Unique per aircraft and first time; written at most every 10 minutes; kept 365 days (Maintenance page).

**`pilot_reports`** (from 29 Oct 2026) — ARS, WXREP and SIGMET messages of ilmailusaa.fi: `ts` (message time), `obs_ts` (observed at, if given), `kind`, `raw`, `src` (`ilmailusaa`), `fetched`, `ident` (callsign / aircraft type), `phen` (e.g. `MOD ICE`, `FBL WS, INV`), `place` (WXREP place text), `lat` / `lon` (reported position), `lo_ft` / `hi_ft`, `near` (1 = near the airport, see above). Unique per source, time and text. Never purged.

**`approach_series`** — raw reply series on final per landing: `ts`, `icao`, `runway` (same as the `approach_history` row) and `data` = zlib-compressed JSON of integer columns (BDS 5,0 / 6,0 replies, the 3-s sweeps and, from 24 Oct 2026, the ADS-B velocity messages `v19`; layout in `WindshearTracker.SERIES_COLS`, decoded by `WindshearTracker.decode_series()`). About 2–3 kB per landing; rows older than `APPROACH_SERIES_DAYS` (default 90) are deleted daily, and with the approach history purges. See [Approach roughness logging](windshear.md#approach-roughness-logging).

### Direct database queries

The database can be queried while the system is running (WAL mode allows concurrent reads):

```bash
sqlite3 data/modes_meteo.db
```

Useful queries:

```sql
-- Meteo observation counts by source
SELECT meteo_source, COUNT(*) FROM observations GROUP BY meteo_source;

-- Which true-airspeed source computed winds used (last 7 days)
SELECT tas_source, COUNT(*) FROM observations
WHERE meteo_source = 'COMPUTED' AND ts > unixepoch('now','-7 days')
GROUP BY tas_source;

-- Recent temperature readings
SELECT datetime(ts,'unixepoch'), icao, altitude, best_temp, best_wind_spd, best_wind_dir
FROM observations
WHERE meteo_source != 'NONE' AND ts > unixepoch('now','-1 hour')
ORDER BY ts DESC LIMIT 20;

-- Flights with most meteo data
SELECT icao, callsign, meteo_count, max_altitude, min_altitude,
       datetime(first_seen,'unixepoch') AS first, datetime(last_seen,'unixepoch') AS last
FROM flights ORDER BY meteo_count DESC LIMIT 20;

-- All approaches today
SELECT time_utc, callsign, registration, aircraft_type, runway
FROM approach_history
WHERE date_utc = date('now')
ORDER BY ts DESC;

-- Wind at 800 ft and 1000 ft for RWY 22L over the last 7 days
SELECT time_utc, callsign,
       json_extract(bands_json, '$.800.dir')  AS dir_800,
       json_extract(bands_json, '$.800.spd')  AS spd_800,
       json_extract(bands_json, '$.1000.dir') AS dir_1000,
       json_extract(bands_json, '$.1000.spd') AS spd_1000
FROM approach_history
WHERE runway = '22L'
  AND ts > unixepoch('now', '-7 days')
ORDER BY ts DESC;

-- Approach count by runway today
SELECT runway, COUNT(*) AS approaches
FROM approach_history
WHERE date_utc = date('now')
GROUP BY runway
ORDER BY approaches DESC;
```
