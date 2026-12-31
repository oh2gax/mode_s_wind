# MODE-S Wind — Hardware, installation and running

*Part of the MODE-S Wind technical documentation — The hardware, installing and configuring the system, running it in the cloud (AWS) behind HTTPS, and the operational modes. Back to the [README](../../README.md); the other parts are listed [there](../../README.md#documentation).*

---

## Hardware Requirements

| Component | Requirement |
|-----------|-------------|
| MODE-S receiver | Jetvision Radarcape (Beast binary TCP output on port 10003, JSON feed on port 80) |
| Computer | Raspberry Pi 4 (2 GB RAM or more recommended) or any Linux machine |
| Storage | SD card works; USB SSD strongly recommended for long-term database growth |
| Network | Receiver and Raspberry Pi on same local network |

The system was developed and tested with a Radarcape receiver and Raspberry Pi 4 near EFHK (Helsinki-Vantaa Airport, Finland). Any receiver that outputs Beast binary format over TCP will work, though the JSON/MLAT feed integration is specific to the Radarcape.

A ten-page A4 overview of the receiving station (eight pages until 1 Nov 2026, nine until 8 Nov 2026) — the hardware with photos, the Mode S registers used, the formulas, calibration, storage, the pages, the windshear detection with the ongoing study, the two sites (the off-grid capable local station and the cloud server that serves the users) and, from 28 Oct 2026, the phone view `/app` (light-theme screens of the Skew-T, ILS approach, ACI + windshear and Statistics, the seven views — eight from 31 Oct 2026, with Weather, a QR code of the address) and, from 29 Oct 2026, turbulence (EDR) and the boundary layer (low-level jet, surface inversion); from 30 Oct 2026 page 5's ILS approach screen shows the phone's turbulence on the approach map (the paths of 28 Oct 2026, 12:22–13:22 UTC, replayed from the stored flights) and, from 30 Oct 2026 (version 1.7), page 7: the ATC-style map of the Live Map and the Windshear map for readers with an air traffic control background — how a full label is read, with live traffic of 30 Oct 2026, 11:32–11:33 UTC, captured from the station's live stream and drawn in the style on a test copy, and the research notice; from version 1.8 (30 Oct 2026 evening) also **Hover**, the extended label, with a map of live traffic of 13:23–13:24 UTC and the mouse on FIN33V (stream and hover replies captured from the station); from version 1.9 (31 Oct 2026) page 8: windshear detection v8 with the ADS-B ground speed (a headwind every 0.5 s, the replay of 24–31 Oct, one landing's headwind profile) and the boundary layer flight by flight (headwind, its change and the wind shear per flight, 28 Oct 2026), with pointers from pages 3 and 6; the same day the whole overview was checked against the day's changes (page 2: receiver coverage on the Live Map; page 3: the headwind formula points to v8; page 5: eight phone views with Weather, the boundary layer per flight and the History's headwind profile; page 7: the Light theme's mid-grey ATC background and the selected aircraft in its own colour with a frame and the grey extended label) — is in [`doc/MODE_S_Wind_Receiving_Station_OH2GAX.pdf`](../MODE_S_Wind_Receiving_Station_OH2GAX.pdf) (also in the *User guides* tab). Version 1.10 (1 Nov 2026): page 5 names the phone view *EDR · WS · ACI · ST* (was *ACI · WS · ST*). Version 1.11 (1 Nov 2026): page 3's headwind-ramp figure (one landing of 23 Oct 2026) is replaced by the space–time picture of the front of 17 Oct 2026 — every 200-ft band's headwind change, flight by flight (the Windshear user guide's figure, from the stored flights). Version 1.12 (1 Nov 2026, document audit): pages 6 and 8 name the phone view *EDR · WS · ACI · ST*, page 7 the very light grey Light-theme ATC background and the Windshear page's single style button. Version 1.13 (2 Nov 2026, 9 pages): a new page 9, **two receivers, one weather** — the second receiver MODES-RX-02 (AirSpy R2 + Raspberry Pi 5 in Vantaa) and the cloud server's merger (one time scale from the ADS-B messages both receivers hear, each reply once, the receiver mark), the two receivers side by side (frames per second, ADS-B range, delay to the cloud; from a 10-minute recording of both streams on the cloud server, 2 Nov 2026 11:06–11:16 UTC), each receiver's range by direction (the farthest ADS-B position per 10°, 2 Nov 2026 12:32–18:36 UTC, from the cloud server's `/api/coverage`), what the second receiver adds low on the approach (BDS 5,0 / 6,0 replies below 1 000 ft MSL on runway 04, 2 Nov 2026 12:20–14:08 UTC: 04L 354 → 473, 04R 88 → 115), where it shows on the pages and what comes next; page 1's hardware line, page 4's *Next* (the second receiver, page 9) and page 7 (the Live Map's map and labels chosen apart) updated; '/ 9' on every page. The Finnish copy the same. Version 1.14 (2 Nov 2026 evening): page 9 made general — *more receivers, one weather*: how the multi-receiver system works (the receivers and their own tunnels, the cloud merger: one clock, each reply once, in time order), the merge in four steps with an illustration, what it gives, where it shows, what comes next and how a receiver joins; the reception details of 1.13 (the table, the range by direction and the low-reply chart) were taken out. Version 1.15 (3 Nov 2026): the GPS pages for users with the Full view right. Version 1.16 (6 Nov 2026): page 2's Weather tile with the GFS to 16 days and the meteograms (for viewing) and *NOAA (METAR, GFS)* in the open data; page 5 a fifth phone screen — the **Pilot** view's *Now* (Pilot right, research only; the stored data of 4 Nov 2026 10:45 UTC drawn in a test) — and *Twelve views* (Mast, Meteogram, GNSS (Full view) and Pilot (Pilot right) added); page 9 RX-02 on a 4G link since 4 Nov 2026 and the second Radarcape set up and tested with its own tunnel, ready for its rural site west of Helsinki. The Finnish copy the same. Version 1.17 (8 Nov 2026, 10 pages): a new page 10, **MODE-S Wind Tactical — the station that travels**: the mobile station that feeds as MODES-RX-02 (antenna, AirSpy R2, Raspberry Pi 5 and a battery-powered 4G router on one tripod; no fixed network, no public address, no settings on site), its key numbers (3 steps to deploy, about a minute from power-on to live data, about 10 W, 80–100 MB of mobile data a day), deploying it in three steps, what is inside, and the first off-grid field test of 8 Nov 2026 (the chronology in local time, 2 648 replies from 9 aircraft in two minutes, 9–10 W from a portable battery) with the field photo of the Tactical brochure and three photos of the field-test report; page 1's hardware line and page 9's RX-02 box and *Next* card point to it; '/ 10' on every page. The Finnish copy the same. Version 1.18 (10 Nov 2026): page 6's two boundary-layer figures drawn again with the new top of the surface inversion — the airport profile of 18 Oct 2026 now reads +2.1 K up to 800 ft (it read 1 200 ft), and in the time–height section of 17–20 Oct the tops lie mostly at 600–1 200 ft (they ran up to 3 000 ft) — with the Pilot view and its inversions aloft named; page 2's Sounding tile with the hodograph and the Calendar and its Statistics tile with *aircraft as sensors*; page 5 *Thirteen views* (the two Skew-T tiles in one, a Calendar tile). The Finnish copy the same. Version 1.20 (22 Nov 2026, evening): page 9 says that the second Radarcape has been added as MODES-RX-03, and its last section (*Since then*) that the own multilateration is running; 1.19 (the same day) shortened two lines of that page.

**The receiving station — brochure** (from 1 Nov 2026, [`doc/MODE_S_Wind_Receiving_Station_Poster_OH2GAX.pdf`](../MODE_S_Wind_Receiving_Station_Poster_OH2GAX.pdf), A3: `doc/MODE_S_Wind_Receiving_Station_Poster_OH2GAX_A3.pdf`; English; first in the *User guides* tab): a two-page "product brochure" of MODE-S Wind for interested people, in the style of the overview and combining its main points — front: the hero (airliners as weather sensors, the Live Map photo), six key numbers, how it works (antenna, Radarcape, Raspberry Pi 4, the cloud server, the user; with photos), what the aircraft measure (wind, temperature, pressure-surface heights) and the self-correction with a graph of how well the aircraft agree with the radiosonde and MEPS (the RMS difference of temperature and wind by height from the system's own Sonde check, 66 launches since 10 Oct, and MEPS check, 21 days to 1 Nov 2026; raw temperatures) and its results; back: low-level windshear and turbulence (the front of 17 Oct 2026 band by band in the space–time picture, the alert levels and message, wind shear flight by flight, the key results), the phone view with four screens (a new EDR · WS · ACI · ST screen of the last 24 h to 1 Nov 2026 08:37 UTC from a test copy of that morning's database) and the QR code, the browser pages, and a "See it live" band with the address, the open data and source and the research notice. It is kept at exactly two pages when updated (HTML + CSS printed with Chromium; the A3 file is the same pages scaled by √2). Version 1.1 (2 Nov 2026): the key number *2 receivers* (merged in the cloud — and two servers, local and cloud), the second receiver in *How it works* and the Receiver step, and the cloud server fed by outbound encrypted tunnels. Version 1.2 (3 Nov 2026): the GPS tile *(Full view users)*. Version 1.3 (6 Nov 2026): the Pilot view's *Now* as a fifth phone screen, *Twelve views*, the Weather tile with the GFS to 16 days and the meteograms, *NOAA (METAR, GFS)*; still two pages. Version 1.4 (8 Nov 2026): the field photo of **MODE-S Wind Tactical** as a third photo in *How it works*, and the Receiver step names it; still two pages. Version 1.5 (10 Nov 2026): *Thirteen views* with the calendar, the Sounding tile with the hodograph and the calendar, the Statistics tile with *aircraft as sensors*; still two pages.

**Data-Driven Development (D-D-D)** (from 4 Nov 2026, [`doc/Data_Driven_Development_DDD.pdf`](../Data_Driven_Development_DDD.pdf), also in the *User guides* tab): a one-page method note on how MODE-S Wind is developed — collect the raw data and keep it, check it regularly, analyse it against independent references (sondes, MEPS, the mast, METARs, the other aircraft), correct the code only when the data say so, replay all stored data through the new version (the report versions and the back-fill at start-up) and record the result in the study logs and the changelog — with seven cycles of October–November 2026 and their numbers. LaTeX source kept with the project notes.

**EDR explained** (from 30 Oct 2026, [`doc/EDR_Explained.pdf`](../EDR_Explained.pdf), also in the *User guides* tab; version 1.4 of 23 Nov 2026 describes method v3 — the reply pairs 200–400 m apart for the flights without a value, their calibration and tests; version 1.3 of 18 Nov 2026 added three checks of the method — Mode S wind accuracy in the literature and against the Kivenlahti mast, the cost of the outer scale at the separation used (about 10 %) and the EDR expected from the surface wind): the eddy dissipation rate for aviation meteorologists and atmospheric scientists, opening with a section in plain words — the physics (Kolmogorov's inertial subrange, the structure function), the history from pilot reports and gust loads to the NCAR in-situ algorithms and the ICAO standard (the limits of Annex 3 Amendment 79 and PANS-MET, WAFS / GTG forecasts in EDR), its use at Hong Kong International Airport (anemometer, lidar, flight-data and ADS-B methods of the Hong Kong Observatory), the MODE-S Wind method (`collector/edr.py`) with its parameters and limits, and the results at Helsinki-Vantaa 9–30 October 2026. It is updated whenever the calculation changes (its version history table; version 1.1 of 1 Nov 2026: method v2 — repeated and out-of-order reply times dropped — the Windshear map's EDR lines, one flight's headwind profile and the phone's *EDR · WS · ACI · ST* view among the displays, and the first pilot reports); LaTeX source with the figure script kept with the project notes.

---

## Installation

### 1. Clone the repository

```bash
git clone https://github.com/oh2gax/mode_s_wind.git
cd mode_s_wind
```

### 2. Install Python dependencies

Python 3.11 or newer is required (pyModeS 3.x requires 3.11).

```bash
pip3 install flask pyModeS pygeomag --break-system-packages
```

Install them as the user that runs MODE-S Wind (the systemd service's `User=`), not with `sudo`: a service run by `oh2gax` with `/usr/bin/python3` does not see packages installed for root. Check with `/usr/bin/python3 -c "import pygeomag"` as that user.

Or inside a virtual environment:

```bash
python3 -m venv venv
source venv/bin/activate
pip install flask pyModeS pygeomag
```

> **Note:** pyModeS (by Junzi Sun) is installed from PyPI as a normal dependency — the repository does not include a copy of the library. MODE-S Wind requires pyModeS 3.x (`requirements.txt`: `pyModeS>=3.0.0`).

### 3. Configure the system

Edit `config.py` — all settings are in one place:

```python
class Config:
    # ── Radarcape connection ──────────────────────────────────────────────
    RADARCAPE_HOST = "192.168.0.119"   # change to your receiver's IP
    RADARCAPE_PORT = 10003             # Beast binary TCP port (Radarcape default)

    # ── Web interface ─────────────────────────────────────────────────────
    WEB_HOST = "0.0.0.0"
    WEB_PORT = 5010
    WEB_USER = "admin"                 # change before exposing to network
    WEB_PASS = "admin123"              # change before exposing to network

    # ── Database path ─────────────────────────────────────────────────────
    DB_PATH = "data/modes_meteo.db"    # relative to project root
    # For USB SSD: "/mnt/usb/modes_meteo.db"
    DB_WRITE_INTERVAL = 5.0            # seconds between batched observation writes
    FLIGHT_GAP_SEC = 1800.0            # contact gap (s) that starts a new flight session

    # ── ICAO24 blocklist ──────────────────────────────────────────────────
    BLOCKED_ICAO_PREFIXES = ("T40",)   # Finnish WAM ground interrogators — not aircraft
    BLOCKED_REG_PREFIXES  = ("OH-H",)  # Finnish helicopters — unreliable meteo, exclude everywhere
    # BASESTATION_DB_PATH = "data/BaseStation.sqb"  # optional: aircraft database for registrations
    #                                               # missing from the JSON feed (default: data/BaseStation.sqb, used if present)

    # ── Receiver location ─────────────────────────────────────────────────
    RECEIVER_LAT = 60.317              # decimal degrees N
    RECEIVER_LON = 24.963             # decimal degrees E

    # ── Magnetic declination ──────────────────────────────────────────────
    MAG_DECLINATION = 10.5            # degrees E — fallback only (see USE_WMM_DECLINATION)
    USE_WMM_DECLINATION = True        # position-based declination from WMM2025 (needs pygeomag)

    # ── Radarcape JSON / MLAT feed ────────────────────────────────────────
    RADARCAPE_JSON_URL = "http://192.168.0.119/aircraftlist.json"
    RADARCAPE_JSON_INTERVAL = 5.0     # not currently used — poller runs every 2 s (radarcape_json.py)

    # ── Sounding aggregation ──────────────────────────────────────────────
    SOUNDING_RADIUS_KM = 150.0        # area sounding + hourly profile archive: obs within this radius
    SOUNDING_WINDOW_MIN = 60          # default window of the "Area · now" sounding (minutes)
    # APPROACH_SERIES_DAYS = 90       # optional: days to keep the raw approach / departure series (approach_series, departure_series; 0 = never purge)
    # WRITE_ON_LAYER_CHANGE = True    # optional: also store a row when an aircraft enters a new sounding layer
    # ARCHIVE_DIR = "data/archive"    # optional: folder of the monthly archive files and snapshots
    # DEPARTURE_PROFILES = True       # optional: departure climb-out profile capture (departure_profiles)
    # DEPARTURE_PROFILE_DAYS = 90     # optional: days to keep departure_profiles (0 = never purge)
    # HEIGHT_SERIES = True            # optional: dense pressure-altitude / GNSS − baro series per visit (height_series)
    # HEIGHT_SERIES_DAYS = 30         # optional: days to keep height_series (0 = never purge)
    # KINEMATICS_RADIUS_KM = 200      # optional: radius of the hourly vorticity plane fits (kinematics_hours)
    # GNSS_HOURS_DAYS = 0             # optional: days to keep the hourly GNSS-height cells gnss_hours (0 = always)
    # GNSS_CAL_SLOPE = False          # optional: slope correction of the sonde pairing above FL200 (experimental)
    # SONDE_FETCH = True              # optional: fetch radiosonde soundings from FMI open data
    # PILOT_REPORTS_FETCH = True      # optional: fetch ARS / WXREP pilot reports and SIGMETs from ilmailusaa.fi (pilot_reports)
    # PILOT_REPORTS_INTERVAL_MIN = 30 # optional: minutes between the fetches (min 15; the site keeps 24 h)
    # PILOT_REPORTS_NEAR_NM = 30      # optional: distance from the airport for a "near" pilot report (and ≤ 10 000 ft)
    # SONDE_PLACE = "Jokioinen"       # optional: FMI sounding station
    # SONDE_KEEP_DAYS = 365           # optional: days to keep the files in data/soundings (0 = forever)
    # MEPS_FETCH = True               # optional: fetch MEPS model profiles (MET Norway open data) for the MEPS check
    # MEPS_MODEL_LEVELS = True        # optional: also fetch the model levels (dense MEPS profile on the Skew-T, about 50 MB a day)
    # MEPS_MAP = True                 # optional: also fetch the model maps for the Wind Map (about 8 MB a day)
    # MEPS_MAP_DAYS = 7               # optional: days of Wind Map model maps kept
    # MEPS_WX = True                  # optional: fetch the surface weather maps for the Weather page
    # MEPS_WX_KM = 3000               # optional: area of the weather maps (3000 = whole MEPS area; 800 = ± 800 km)
    # MEPS_WX_FORECAST_H = 48         # optional: forecast hours of the weather maps (6 … 66)
    # MEPS_FORECAST_PROFILE = True    # optional: forecast profiles (+3 … +48 h, 10 pressure levels, about 5 MB a day) for the
    #                                 #   Forecast tick box of the Time–height section; a display only
    # MEPS_WX_DAYS = 7                # optional: days of weather maps kept
    # MEPS_WX_FINE_KM = 300           # optional: the 2.5 km detail box around the receiver (km; 0 = off; about 5 MB, +25 % weather-map download)
    # MEPS_BACKFILL_DAYS = 3          # optional: days of model runs fetched at the first start
    # MEPS_URL = "https://thredds.met.no/thredds/dodsC/meps25epsarchive"   # optional: MEPS archive (OPeNDAP)
    # TEMP_CORRECTION = True          # optional: correct the upper-level warm bias of the Mach/TAS temperature with a correction learnt from MEPS
    # TEMP_CORRECTION_DAYS = 21       # optional: days of MEPS check differences the correction is learnt from
    # MOIST_MEPS_OFFSETS = True       # optional: learn the moisture-indicator offsets from the MEPS model humidity (else from the soundings)
    # WIND_MAX_AGE_SEC = 6.0          # optional: max age (s) of the older BDS 5,0 / 6,0 reply for a wind placed at an altitude
    # ANTENNA_LAT = 60.317            # optional: antenna position for the Statistics page range rings
    # ANTENNA_LON = 24.963            #           (fallback when the Radarcape's GPS position is not good; else RECEIVER_LAT / RECEIVER_LON)
    # RADARCAPE_STATUS = True         # optional: read the Radarcape's systemstatus.json every 60 s (Statistics page, health)
    # RADARCAPE_STATUS_URL = ""       # optional: another address for it, e.g. through a tunnel "http://127.0.0.1:8080/systemstatus.json"
    # WEB_BEHIND_PROXY = False        # optional: behind an HTTPS reverse proxy (nginx) — only with WEB_HOST = "127.0.0.1" (Running in the cloud)
    # MSG_STATS_SIGNAL = True         # optional: read the Beast signal byte for the Statistics page signal histogram
    # MSG_STATS_DAYS = 7              # optional: days of Statistics page history kept in msg_stats_hours
    # HEADING_CAL_MODE = "apply"      # optional: per-airframe heading calibration "apply" | "learn" | "off"
    #                                 # (other HEADING_CAL_* keys: see "Heading calibration" above)

    # ── Meteo source mode ─────────────────────────────────────────────────
    METEO_SOURCE_MODE = "HYBRID"      # "EHS" | "JSON" | "HYBRID"

    # ── Storage mode ──────────────────────────────────────────────────────
    STORAGE_MODE = "METEO_ONLY"       # "ALL" | "METEO_ONLY"

    # ── Airport ICAO ──────────────────────────────────────────────────────
    AIRPORT_ICAO = "EFHK"             # used for METAR/TAF display and QNH correction

    # ── Per-aircraft write throttle ───────────────────────────────────────
    WRITE_MIN_INTERVAL_SEC = 30.0     # 0 = disabled (store every observation)

    # ── Windshear / Approach monitoring ───────────────────────────────────
    WINDSHEAR_AIRPORT_LAT = 60.3172   # airport reference point (lat)
    WINDSHEAR_AIRPORT_LON = 24.9634   # airport reference point (lon)
    WINDSHEAR_RADIUS_NM = 15.0        # outer tracking radius (NM)
    WINDSHEAR_MAX_ALT_FT = 5000.0     # altitude gate (ft) — ignore aircraft above
    WINDSHEAR_CORRIDOR_HALF_WIDTH_NM = 1.5   # ILS corridor half-width (NM)
    WINDSHEAR_MAX_ILS_NM = 25.0       # max along-track range from threshold
    WINDSHEAR_THR_ELEVATION_FT = 179.0        # fallback threshold elevation (per-runway values in EFHK_RUNWAYS)
    WINDSHEAR_GS_OFFSET_FT = 0.0      # manual glideslope calibration trim (ft)
    WINDSHEAR_MAX_TRACK_DEV_DEG = 60.0        # max track deviation from approach hdg (°)
    WINDSHEAR_GA_MIN_DESCENT_POLLS = 8        # go-around detector: descending sweeps before "approaching"
    WINDSHEAR_GA_MIN_CLIMB_POLLS = 3          # consecutive climbing sweeps (3 s each) to confirm a go-around
    WINDSHEAR_GA_MIN_ALT_GAIN_FT = 50.0       # minimum real altitude gain during the climb
    WINDSHEAR_GA_CLIMB_FPM = 600.0            # climb rate that counts as go-around climb
    WINDSHEAR_GA_MAX_ALT_FT = 2200.0          # go-around detection ceiling (ft)
    WINDSHEAR_GA_FLASH_SEC = 60.0             # seconds the GO-AROUND flash stays on the strip

    # ── GPS Quality monitoring ────────────────────────────────────────────
    GPS_NACP_THRESHOLD = 6       # NACp ≤ this value is flagged as degraded
    GPS_FREEZE_POLLS   = 3       # consecutive same-position polls to flag freeze
    GPS_GAP_SEC        = 45.0    # seconds without position (EHS still active) → gap
    GPS_MIN_GS_KT      = 50.0    # minimum groundspeed for freeze detection
    GPS_SWEEP_SEC      = 5.0     # sweep interval for GPS quality thread
    GPS_MIN_ALT_FT     = 1000.0  # no degradation checks below this altitude (landing aircraft)
    GPS_NIC_THRESHOLD  = 6       # NIC ≤ this value (Rc ≥ 0.3 NM) is flagged as degraded integrity (optional, default 6)
    # GPS_EPISODE_RADIUS_NM = 100.0  # optional: radius (NM from the airport) for the degradation episode log (default 100)
    # GPS_EPISODE_EDGE_NM = 130.0    # optional: "lost" episodes ending this far out are shown as "Left coverage" (default 130)

    # ── Wind calculation quality gates (BDS 5,0 + 6,0) ────────────────────
    WIND_MAX_ROLL_DEG   = 5.0     # reject computed wind when bank angle exceeds this
    WIND_MAX_TRACK_RATE = 1.0     # °/s — reject while turning
    WIND_MAX_PAIR_AGE   = 10.0    # s — max time between the paired BDS 5,0 and 6,0 replies
    WIND_MAX_SPEED_KT   = 150.0   # limit of the corrected wind below WIND_MAX_HIGH_FT (from 10 Nov 2026; before: all heights, uncorrected)
    # WIND_MAX_SPEED_HIGH_KT = 250.0  # optional: the limit at and above WIND_MAX_HIGH_FT (jet streams)
    # WIND_MAX_HIGH_FT = 15000.0      # optional
    # GNSS_GATE_TYPES = ("AT76", "PC12")  # optional: types whose wind is not used while their GNSS is degraded; () = off
    # WIND_JUMP_KT = 60.0             # optional: a wind further than this from the aircraft's own last winds is not used; 0 = off
    MRAR_MIN_FOM        = 1       # minimum BDS 4,4 Figure of Merit accepted (0–4)

    # ── Maintenance page ──────────────────────────────────────────────────
    MAINTENANCE_AUTH_FILE = ""        # path to username:password file — page stays locked while empty
    # WEB_USERS_FILE = ""             # optional: web users file (default: webusers.txt next to MAINTENANCE_AUTH_FILE)
    # WEB_USER_EXPIRES = "2026-11-04" # optional: last day (UTC) the shared WEB_USER login works (the Maintenance page setting takes precedence)
```

> **Keep a note of your local edits.** `config.py` is part of the repository, so replacing it with a newer version (e.g. copying the updated file from GitHub to the Pi) resets any values you changed locally — such as `MAINTENANCE_AUTH_FILE`, `WEB_USER` / `WEB_PASS` or IP addresses. Re-apply them after updating `config.py`. Optional settings added later are read with safe defaults (e.g. `USE_WMM_DECLINATION`, `GPS_EPISODE_RADIUS_NM`, `APPROACH_SERIES_DAYS`, `HEADING_CAL_*`, `WRITE_ON_LAYER_CHANGE`, `ARCHIVE_DIR`, `DEPARTURE_PROFILE*`, `HEIGHT_SERIES*`, `KINEMATICS_RADIUS_KM`, `GNSS_HOURS_DAYS`, `GNSS_CAL_SLOPE`, `WIND_MAX_AGE_SEC`, `ANTENNA_LAT` / `ANTENNA_LON`, `RADARCAPE_STATUS`, `MSG_STATS_SIGNAL`, `MSG_STATS_DAYS`, `WEB_USER_EXPIRES`, `SONDE_*`, `MEPS_*`, `TEMP_CORRECTION*`, `MOIST_MEPS_OFFSETS`, `BASESTATION_DB_PATH`, `WEB_USERS_FILE`, `GPS_EPISODE_EDGE_NM`, `GPS_NIC_THRESHOLD`, `APPROACH_NO_POSITION`, `NOPOS_LOG_DAYS`, `MLAT_FIX`, `MLAT_SHORT_NS` — most shown as commented lines in the block above; `ACCESS_*` and `LOG_*` are described under *Running in the background*), so an update of the code does not require updating `config.py` unless the change notes say so. The other settings in the block above — including the `WINDSHEAR_GA_*` go-around keys — must exist in `config.py`.

> **From 27 Oct 2026: keep your own values in `config_local.py` instead.** Any setting can be overridden in an optional file `config_local.py` next to `config.py` (gitignored, never committed) — then `config.py` stays exactly as in git and updates never reset your values. See [8. This machine's own settings](#8-this-machines-own-settings--config_localpy).

Key values to change for your installation:

- `RADARCAPE_HOST` and `RADARCAPE_JSON_URL` — IP address of your Radarcape on the local network (the JSON URL carries the address separately; the Beast feed and the status page `systemstatus.json` use `RADARCAPE_HOST`, the status page `RADARCAPE_STATUS_URL` when it is set)
- `RECEIVER_LAT` / `RECEIVER_LON` — your receiver's location (used for CPR position decoding and sounding radius)
- `ANTENNA_LAT` / `ANTENNA_LON` (optional) — the antenna's position, the **fallback** centre of the Statistics page range rings: the Radarcape's own GPS position from its status page comes first while it is good (live GPS fix, not a privacy-alias position, antenna OK, 3 or more satellites, status read within 15 min; from 26 Oct 2026), then these, and without them `RECEIVER_LAT` / `RECEIVER_LON`, which is often the map centre or the airport
- `RADIO_HORIZON_ANT_FT` (optional, from 19 Nov 2026; in `config_local.py`) — the antenna's height above sea level in feet for the Statistics page's **Radio horizon** panel: one number, or a value per receiver id (`{"MODES-RX-01": 175}`). Without it the height of the receiver's `MLAT_SITES` entry less the geoid (18 m) is used, else the Radarcape's own GPS height, else 30 ft
- `RADARCAPE_STATUS` (optional, default `True`) — read the Radarcape's status page (`systemstatus.json`) once a minute for the Statistics page panel and health indicator
- `RADARCAPE_STATUS_URL` (optional, from 27 Oct 2026) — the status page's address when it is not `http://<RADARCAPE_HOST>/systemstatus.json`, e.g. through a tunnel on another port (`http://127.0.0.1:8080/systemstatus.json`, see *Running in the cloud*)
- `SITE_MOVED_URL`, `SITE_MOVED_HIDE_LAN`, `SITE_MOVED_REDIRECT` (optional, from 27 Oct 2026) — on an old server whose users should move to a new address: see *Pointing the users to the new server* under *Running in the cloud*
- `WEB_BEHIND_PROXY` (optional, default `False`, from 27 Oct 2026) — the web server runs behind an HTTPS reverse proxy on the same machine; the visitor's address is then taken from the proxy's `X-Forwarded-For` header (login protection, access log). Used only together with `WEB_HOST = "127.0.0.1"` (otherwise ignored with a warning), so that nobody can reach the server past the proxy and send that header themselves
- `MAG_DECLINATION` — magnetic declination at your receiver in degrees East. With `pygeomag` installed and `USE_WMM_DECLINATION = True` (default) the declination at each aircraft's own position is calculated automatically and this value is only a fallback (aircraft without a known position, or pygeomag missing — a warning is logged at startup). Find your value at [NOAA magnetic declination calculator](https://www.ngdc.noaa.gov/geomag/calculators/magcalc.shtml); WMM2025 is valid until 2030, after which it is extrapolated with a warning — upgrade pygeomag then
- `AIRPORT_ICAO` — ICAO code of your nearest airport (used for METAR/TAF display on the Live Map bottom strip and as the QNH source for Wind Map low-altitude corrections)
- `WEB_USER` / `WEB_PASS` — the built-in user of the web interface (further users: **Web Users** on the Maintenance page); when it has been shared with testers it can be phased out with an end date (see *Shared test login* under Maintenance). From 27 Oct 2026 this login is **off** when `WEB_PASS` is empty, and on a server behind a public reverse proxy (`WEB_BEHIND_PROXY = True`) also when `WEB_PASS` is a default one (`admin123`, `admin`, `password` or the same as `WEB_USER`) — `config.py` is public in git, so its default login must not open a server on the internet; the start-up log says *Built-in config.py login off*. The personal users and the maintenance user always work
- `MAINTENANCE_AUTH_FILE` — full path to the maintenance credential file (see [Maintenance](maintenance.md#maintenance--maintenance)); empty by default, which keeps the maintenance operations locked
- `METEO_SOURCE_MODE`, `STORAGE_MODE`, and `WRITE_MIN_INTERVAL_SEC` — see the [Operational Modes](#operational-modes) section below
- `WINDSHEAR_AIRPORT_LAT` / `WINDSHEAR_AIRPORT_LON` — reference point for the 15 NM outer tracking circle on the Windshear page (set to your monitoring airport coordinates)
- `WINDSHEAR_THR_ELEVATION_FT` — fallback threshold elevation (ft MSL), used only for a runway definition without its own `thr_elevation_ft`; the EFHK runways in `EFHK_RUNWAYS` carry their own values (179 ft, RWY 33 148 ft), which anchor the 3° glideslope on the ILS vertical profile
- `WINDSHEAR_GS_OFFSET_FT` — manual calibration trim for the glideslope line; adjust if aircraft you know to be on glideslope still appear consistently high or low after the threshold and QNH corrections are applied
- `WINDSHEAR_MAX_TRACK_DEV_DEG` — maximum allowed deviation in degrees between an aircraft's ADS-B ground track and the runway's approach heading; the default of 60° rejects departures on parallel runways (which fly ~180° off the approach heading) while accepting all legitimate approach aircraft including those still rolling out of a late vector intercept

### 4. Configure API keys

The Live Map, Wind Map and Windshear pages use **CARTO** raster basemaps (dark / light / no-labels tile styles). CARTO requires a free API key to serve tiles without an "API key required" watermark — get one at [carto.com/basemaps/apikey](https://carto.com/basemaps/apikey/) (free up to 5,000,000 tile requests/month).

API keys are kept out of the git repository in a local, gitignored file so you can commit and push freely without ever exposing your key:

```bash
cp api_keys.py.example api_keys.py
```

Then edit `api_keys.py` and fill in your key:

```python
CARTO_API_KEY = "your-carto-key-here"
```

`api_keys.py` is listed in `.gitignore` and will never be committed — `api_keys.py.example` is the safe-to-commit template documenting what needs to be filled in. `config.py` imports from `api_keys.py` at startup and falls back to an empty string with a console warning if the file is missing, so the app still starts (map tiles just show the watermark until the key is added). As more API keys are needed in the future, add them to both files following the same pattern.

### 5. Run

```bash
python3 run.py
```

The system will log startup information and the web interface address:

```
2025-05-11 12:00:00  INFO     modes.main           ============================================================
2025-05-11 12:00:00  INFO     modes.main           MODE-S Wind System starting
2025-05-11 12:00:00  INFO     modes.main             Database    : /home/pi/mode_s_wind/data/modes_meteo.db
2025-05-11 12:00:00  INFO     modes.main             Radarcape   : 192.168.0.119:10003
2025-05-11 12:00:00  INFO     modes.main             Web         : http://0.0.0.0:5010
2025-05-11 12:00:00  INFO     modes.main             Source mode : HYBRID
2025-05-11 12:00:00  INFO     modes.main             Storage mode: METEO_ONLY
```

Open `http://<raspberry-pi-ip>:5010` in a browser. You will be prompted for username and password.

### 6. Running in the background (optional)

```bash
mkdir -p logs
nohup python3 run.py > logs/modes_wind.log 2>&1 &
echo $! > run.pid          # save PID to stop later
```

`run.py` already writes its own log to `logs/modes_meteo.log`, so the redirected file contains the same lines (plus any uncaught error output); redirect to `/dev/null` instead if you do not want the duplicate.

The log `logs/modes_meteo.log` is rotated: at 10 MB it is renamed `modes_meteo.log.1` (older ones `.2`, `.3`) and 3 old files are kept, so the logs take at most about 40 MB. The web server's access lines (one per page request — the open pages poll every few seconds) are not logged; its warnings and errors are. Optional `config.py` keys: `LOG_MAX_MB` (default `10`), `LOG_BACKUPS` (default `3`), `LOG_HTTP_ACCESS` (default `False`; `True` logs every request again). The redirected `nohup` file above is not rotated.

**Access log.** Who uses the web interface and any misuse are written to a separate compact log, `logs/access.log` — one line per event rather than per request (the open pages poll every few seconds), typically a few kilobytes a day:

| Line | Meaning |
|---|---|
| `LOGIN` | A successful login from an address (first request of a session), with the user name, the first page and the browser; `new address` when this address has never logged in before (also a warning in the main log), `LAN` for the local network |
| `SESSION` | End of that session (no requests for 30 min): time span, number of requests, pages opened |
| `DENIED` | A request without credentials — internet scanners, link checkers. The browser's own first request before the login dialog is not listed when the same address logs in within 30 s |
| `BADPASS` | A wrong user name or password (the user name tried is shown, never the password) |
| `BLOCKED` | 10 *different* wrong logins (user name / password combinations, or wrong maintenance passwords) within 10 min from one address: it gets HTTP 429 for 15 min (not applied to local-network addresses); also a warning in the main log. The same wrong combination sent again — e.g. an open page still polling with an old or mistyped password — counts only once, so one stale browser tab cannot lock out everybody behind a shared company or mobile-operator address; guessing different passwords still triggers it. Only a salted digest of each attempt is kept, in memory. The block is held in memory: restarting the service lifts it |
| `PROBE` | A connection that is not HTTP at all, classified: TLS handshake (`https://` to the plain-HTTP port), SOCKS4 / SOCKS5 open-proxy test, Remote Desktop (RDP) probe, SSH, other malformed request |
| `ACTION` | A successful changing request — maintenance purge / delete / settings, Approach History clear |
| `MAINT-PW` | A wrong maintenance password |
| `ERROR` | A server error (HTTP 5xx) |
| `DAILY` | Summary of the day at local midnight: logins and their addresses, denied requests, wrong passwords, blocks, probes, actions. From 1 Nov 2026 the counts include the lines of the day written before a restart: at start the tracker reads today's lines back from `access.log` (and `access.log.1` when it was written today) — `LOGIN`, `DENIED`, `BADPASS` / `MAINT-PW`, `BLOCKED` (the blocking line, not the refused requests), `PROBE`, `ACTION`, and the numbers of the `… N more in the last hour not listed` lines. Before, the counters started from zero at every restart, so on a deploy day the summary could say 0 logins. A session that runs on over a restart is counted again (its new `LOGIN` line). |
| `START` | The web server started |

At most 20 lines per address and kind are written per clock hour; the rest are counted in one summary line (`… 190 more in the last hour not listed (e.g. /.env, /phpinfo.php …)`), so a path scanner costs a few lines. The log rotates at 1 MB with 5 old files. The addresses that have logged in are kept in `logs/access_known.json` (written only when a session starts). The startup log no longer prints the web password, and warns while `WEB_PASS` is still a default value. Optional `config.py` keys: `ACCESS_LOG` (default `True`), `ACCESS_SESSION_IDLE_MIN` (`30`), `ACCESS_LOG_PER_IP_HOUR` (`20`), `ACCESS_LOCKOUT_FAILS` (`10`; `0` = no blocking), `ACCESS_LOCKOUT_MIN` (`15`), `ACCESS_LOG_MAX_MB` (`1`), `ACCESS_LOG_BACKUPS` (`5`).

> **Exposing the web interface to the internet.** The interface uses HTTP Basic authentication over plain HTTP, so the password is sent readable with every request — anyone on the network path (public Wi-Fi, a company proxy) could see it. Use a password that is not used anywhere else, and preferably put an HTTPS reverse proxy (e.g. nginx or Caddy with a Let's Encrypt certificate; see [Running in the cloud](#running-in-the-cloud-aws-behind-https) for a complete nginx setup) or a VPN (WireGuard, Tailscale) in front instead of forwarding the port directly.

To stop:

```bash
kill $(cat run.pid)
```

### 7. Run as a systemd service (recommended for permanent deployment)

Create `/etc/systemd/system/modes-wind.service`:

```ini
[Unit]
Description=MODE-S Wind System
After=network.target

[Service]
Type=simple
User=pi
WorkingDirectory=/home/pi/mode_s_wind
ExecStart=/usr/bin/python3 run.py
Restart=on-failure
RestartSec=10

[Install]
WantedBy=multi-user.target
```

Enable and start:

```bash
sudo systemctl daemon-reload
sudo systemctl enable modes-wind
sudo systemctl start modes-wind
sudo systemctl status modes-wind
```

With a Python virtual environment (`venv/`), use its Python in `ExecStart` — `deploy/modes-wind.service` is a ready example (user `ubuntu`, `ExecStart=/home/ubuntu/mode_s_wind/venv/bin/python run.py`, `Restart=always`, `PYTHONUNBUFFERED=1` so that the log lines reach `journalctl -u modes-wind` at once).

### 8. This machine's own settings — `config_local.py`

From 27 Oct 2026 the settings in which one machine differs from the others go into an optional file **`config_local.py`** next to `config.py`, not into `config.py` itself:

```bash
cp config_local.py.example config_local.py
nano config_local.py        # keep only the lines this machine needs
```

Every UPPERCASE name in it replaces the setting of the same name in `config.py` (or adds an optional one), e.g.

```python
RADARCAPE_HOST = "192.168.1.50"
WEB_PORT = 8000
WEB_PASS = "…"              # passwords belong here, not in the public config.py
```

`config_local.py` is listed in `.gitignore`, so it is never committed and `git pull` never touches it; `config.py` stays exactly as in git on every machine. Without the file everything works as before. It is read once at start-up by `run.py` (`config_override.py`), before any other part of the system reads the settings; the log lists the names taken from it (`Local config: config_local.py (RADARCAPE_HOST, WEB_PORT)` — never the values). A mistake in the file (a Python syntax error) stops the start with the error message instead of running with wrong settings.

### 9. Updating with git — `update.sh`

On a machine installed with `git clone` (the cloud server, and the recommended way for a new home station), one command updates MODE-S Wind:

```bash
cd ~/mode_s_wind
bash update.sh              # show the new commits, ask, back up, update, restart, show the log
bash update.sh --check      # only show what an update would bring
bash update.sh --rollback   # back to the version before the last update
```

What it does, in this order:

1. `git fetch`, then lists the new commits and the files they change; it notes when the database code or the start-up changes (the first start may then migrate or recompute stored data).
2. Refuses when a tracked file has local edits — this machine's own settings belong in `config_local.py`; restore an edited file with `git checkout -- <file>`.
3. A consistent copy of the database to `data/archive/pre_update_<UTC time>.db` (the SQLite backup API, safe while MODE-S Wind runs; the newest 3 are kept, and it checks the free disk first). `--no-backup` skips it — on a Raspberry Pi this saves writing the whole database to the SD card.
4. `git merge --ff-only` — never mixes in local commits.
5. `pip install -r requirements.txt` when that file changed (with `venv/`).
6. Compiles the changed Python files; when one does not compile, it goes back to the previous version at once and restarts nothing.
7. `sudo systemctl restart modes-wind` (`--service NAME` or `MODES_SERVICE` for another name) and shows the first log lines, with a warning when error lines appear.

Just before the restart the script leaves a mark (`data/archive/deploy_marker`, from 31 Dec 2026): the service's list of starts on the Maintenance page then names this start a *deploy*.

`-y` answers yes to the questions. The previous version and the backup are recorded in `data/archive/update_state.txt`; `--rollback` returns to that version and restarts, and prints — but does not run — the commands to restore the database copy (that would lose the data collected since the update, so it is left to you). Run it as the user that owns the folder (`ubuntu` on AWS).

---

## Running in the cloud (AWS) behind HTTPS

From 27 Oct 2026 MODE-S Wind also runs on a cloud server (AWS Lightsail, Ubuntu 24.04 LTS, 2 vCPU, 4 GB, 80 GB SSD) for public use, while the home station keeps running on its own — the off-grid station. Both get the same receiver data: the home station reads the Radarcape on the local network as before, and an outbound **reverse SSH tunnel** from the home station gives the cloud server the Radarcape's Beast port and web server on its own `127.0.0.1`. The cloud server runs an unchanged MODE-S Wind with its own database (started from a snapshot of the home database), behind **nginx** with a **Let's Encrypt** certificate.

```
Radarcape ──LAN── home station ══ reverse SSH tunnel (outbound) ══▶ cloud: 127.0.0.1:10003 (Beast)
                                                                      127.0.0.1:8080  (aircraft list, status)
browser ══ https (443) ══▶ nginx ──▶ 127.0.0.1:8000 MODE-S Wind ──┘
```

**Data volume.** The Beast stream is about 130 messages a second, roughly 10–30 GB a month; the aircraft list every 2 s adds about 40–80 GB — a small part of a 4 TB transfer allowance, and nothing for a fibre line. No port is opened at home, and the Radarcape is never reachable from the internet.

**Timing.** The decoder stamps each message with its arrival time (refined with the Radarcape's own clock within a burst), so the tunnel must deliver the stream live: SSH does. A relay that stored messages during a break and sent them later would give them wrong times.

**The two databases.** Each machine stores and learns on its own (heading calibration, temperature correction); they stay close but not identical. The home database remains the reference of the data checks and the windshear study.

### 1. The tunnel (home station → cloud)

On the **home station**, a key used only for the tunnel:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/modes_tunnel -N "" -C "modes-tunnel"
cat ~/.ssh/modes_tunnel.pub
```

On the **cloud server**, a user that may do nothing but open the two forwards (paste the key after `ssh-ed25519` — the line must hold `ssh-ed25519` once):

```bash
sudo adduser --disabled-password --gecos "" tunnel
sudo mkdir -p /home/tunnel/.ssh
KEY='ssh-ed25519 AAAA… modes-tunnel'
echo "restrict,port-forwarding,permitlisten=\"127.0.0.1:10003\",permitlisten=\"127.0.0.1:8080\" $KEY" | sudo tee /home/tunnel/.ssh/authorized_keys
sudo chown -R tunnel:tunnel /home/tunnel/.ssh
sudo chmod 700 /home/tunnel/.ssh && sudo chmod 600 /home/tunnel/.ssh/authorized_keys
# drop a dead tunnel within ~45 s, so that a reconnect can take the ports again
printf 'Match User tunnel\n  ClientAliveInterval 15\n  ClientAliveCountMax 3\n' | sudo tee /etc/ssh/sshd_config.d/tunnel.conf
sudo systemctl reload ssh
```

Test from the home station (answer *yes* to the server's key once; `RADARCAPE_IP` is the receiver's address on the home network, `SERVER` the cloud server's name or IP — use the same form later in the service):

```bash
ssh -i ~/.ssh/modes_tunnel -N -o ExitOnForwardFailure=yes \
  -R 127.0.0.1:10003:RADARCAPE_IP:10003 -R 127.0.0.1:8080:RADARCAPE_IP:80 tunnel@SERVER
```

and on the cloud server: `timeout 3 nc 127.0.0.1 10003 | head -c 64 | xxd` shows Beast frames (`1a 32`, `1a 33`), `curl -s http://127.0.0.1:8080/aircraftlist.json | head -c 200` the aircraft list. Then make it permanent on the home station with `deploy/modes-tunnel.service` (fill in `USER`, `RADARCAPE_IP`, `SERVER`; `Restart=always` reconnects by itself, `StrictHostKeyChecking=yes` refuses a server whose key has changed).

### 2. Installing MODE-S Wind on the cloud server

```bash
sudo apt update && sudo apt install -y git python3-venv sqlite3
git clone https://github.com/oh2gax/mode_s_wind.git && cd mode_s_wind
python3 -m venv venv && venv/bin/pip install -r requirements.txt
cp config_local.py.example config_local.py      # the cloud settings: tunnel, 127.0.0.1:8000, proxy
```

Copy from the home station (not in git): a **consistent snapshot** of the database (Maintenance page snapshot, or `sqlite3 data/modes_meteo.db ".backup snap.db"`) as `data/modes_meteo.db` — before the first start, otherwise an empty database is created —, the folder `data/soundings/`, and `api_keys.py`, `webusers.txt` and `dbauth.txt` (then `chmod 600` them; from 2 Nov 2026 also `webrights.json` if receiver rights are used). Check the copy with `sqlite3 data/modes_meteo.db "pragma quick_check;"`. The cloud database lacks only the time between the snapshot and the first start.

Run once in the foreground (`venv/bin/python run.py`): the log shows `Local config: config_local.py (…)`, `Connected to Radarcape at 127.0.0.1:10003` and `Radarcape status reader started (http://127.0.0.1:8080/systemstatus.json …)`. Then install the service: `sudo cp deploy/modes-wind.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now modes-wind`. Updates later: `bash update.sh`.

### 3. HTTPS with nginx and Let's Encrypt

The domain's A record must point to the server's static IP first, and the Lightsail firewall must allow HTTP (80, for the certificate) and HTTPS (443).

```bash
sudo apt install -y nginx certbot python3-certbot-nginx
sudo cp deploy/nginx-mode-s-wind.conf /etc/nginx/sites-available/mode-s-wind
sudo sed -i 's/mode-s-wind.example.org/YOUR.DOMAIN/' /etc/nginx/sites-available/mode-s-wind
sudo ln -s /etc/nginx/sites-available/mode-s-wind /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d YOUR.DOMAIN             # certificate, HTTPS server and http → https redirect
```

Certbot renews the certificate automatically (`systemctl list-timers | grep certbot`; test with `sudo certbot renew --dry-run`). nginx passes every request to `127.0.0.1:8000` and sets `X-Forwarded-For` to the visitor's address (set, not appended, so a visitor cannot add its own). With `WEB_HOST = "127.0.0.1"` and `WEB_BEHIND_PROXY = True` in `config_local.py`, MODE-S Wind is reachable only through nginx and the login protection, the *new address* warning and the access log see the real visitor addresses — without it every visitor would look like `127.0.0.1`, a local address, which the login lockout does not apply to. The Live Map's live stream works through nginx unchanged (it sends `X-Accel-Buffering: no` itself). When everything works, close the temporary direct port (e.g. 8000) in the Lightsail firewall and add HSTS (the commented `Strict-Transport-Security` line in `deploy/nginx-mode-s-wind.conf`, inside the HTTPS server block certbot wrote).

**Logins on the public server.** The built-in `config.py` login is off behind the proxy while `WEB_PASS` is a default one (see `WEB_USER` / `WEB_PASS` above); the personal users of the users file and the maintenance user work as at home — over HTTPS their passwords are encrypted. The Maintenance page is reachable with the maintenance login; to allow it only from certain addresses, add to the nginx server block e.g. `location /maintenance { allow 203.0.113.10; deny all; proxy_pass http://127.0.0.1:8000; … }` (and the same for `/api/maintenance/`).

### 4. Pointing the users to the new server

On the old server (here the home Raspberry Pi), a setting in its `config_local.py` makes every page and the mobile view show a notice with the new address (from 27 Oct 2026):

```python
SITE_MOVED_URL = "https://mode-s-wind.oh2gax.org"
# SITE_MOVED_HIDE_LAN = True     # default: no notice for visitors from the local network
# SITE_MOVED_REDIRECT = False    # True: visitors from outside are sent straight to the new server
```

- **Desktop pages** (`web/templates/_moved_notice.html`, included by `base.html`): a strip floating under the navbar — *MODE-S Wind has moved to …, please update your bookmark; on a phone …/app; log in there with your personal user name and password* — with **Open this page there** (the same page and query on the new server) and **×**, which hides it in that browser until the next day (`localStorage` `ms_moved_hide`). It floats over the page instead of pushing the layout down (the pages use the full window height) and stays below the What's new / About windows.
- **Mobile view `/app`**: the same notice under the top bar, with the new `/app` address and the hint to use *Add to Home Screen* again (the old home-screen icon keeps opening the old address).
- **`SITE_MOVED_HIDE_LAN`** (default `True`): visitors from the local network (private, loopback and link-local addresses) do not see it — the station's own use at home goes on undisturbed.
- **`SITE_MOVED_REDIRECT`** (default `False`): visitors from outside the local network get an HTTP 302 to the same page on the new server before any login; only pages — `/api/…`, `/static/…`, `/doc/…` and the web-app manifest answer as before, so pages left open keep working until they are reloaded. Behind a router that forwards the port with the visitor's own address (the usual port forward), the outside addresses are seen correctly.
- The new server does not set these, so it never shows the notice. Logins are separate on each server: users added on one are not known on the other (`webusers.txt`; their receiver rights in `webrights.json` likewise), and the built-in `config.py` login does not work on a server behind the proxy — give the moving users personal accounts on the new server first.

**Web server.** MODE-S Wind keeps Flask's built-in threaded server: the collector runs in the same process, so it must stay one process (an app server with several worker processes would start several collectors). nginx in front handles TLS, slow clients and the connections.

## Operational Modes

Three independent settings in `config.py` control how the system collects and stores data. The first two are displayed as read-only pill badges in the navbar on every page of the web interface so you always know which modes are active without opening any files.

Changing either setting requires editing `config.py` and restarting the service. The active configuration is also printed in the startup log.

---

### Meteo Source Mode (`METEO_SOURCE_MODE`)

Controls which data source provides the meteorological values (wind speed/direction, temperature, pressure) that appear in the live view (Live Map, aircraft list, popups). Stored observations, and everything computed from them, always come from pyModeS decoding of the Beast feed.

| Value | Behaviour |
|-------|-----------|
| `"HYBRID"` | **Default.** EHS data from the Beast feed has priority. The Radarcape JSON feed provides MLAT positions and fills in meteo values only for aircraft where pyModeS has not yet produced any EHS data. This preserves the full decode chain while also capturing aircraft that are only reachable via MLAT. |
| `"EHS"` | The JSON feed is used exclusively for MLAT positions. It never injects meteo values. All wind, temperature and pressure data comes from pyModeS decoding of BDS 4,4 / 4,5 / 5,0 / 6,0 registers received via the Beast TCP feed. Use this mode to work with fully transparent, self-decoded data. |
| `"JSON"` | The Radarcape's own decoded wind and temperature values from `aircraftlist.json` are always used and overwrite any EHS-derived values for the same aircraft on every poll cycle. Use this to compare the Radarcape's internal processing against the pyModeS decode chain, or to rely on the receiver hardware's own algorithms. |

**Tip:** If you are seeing mostly `COMPUTED` source tags (green symbols on the map), EHS decoding is working well. Switch to `"EHS"` mode to confirm that the JSON feed is not contributing anything and that all meteo originates from pyModeS. Switch to `"JSON"` mode to see what the Radarcape produces on its own and compare values.

---

### Storage Mode (`STORAGE_MODE`)

Controls which decoded observations are written to the SQLite database.

| Value | Behaviour |
|-------|-----------|
| `"METEO_ONLY"` | **Default.** Only observations that carry at least one decoded meteo value (`meteo_source ≠ NONE`) are written to disk. Position-only messages are used to update the live map in memory but are never persisted. This typically reduces database growth by 60–80% depending on what fraction of tracked aircraft are producing meteo data. Recommended for long-running deployments on SD card or when storage is limited. |
| `"ALL"` | Every decoded observation is stored — positions, motion data, and meteo — regardless of whether it carries any meteorological values. This gives the most complete flight tracks and motion history but grows the database quickly. At a busy location like EFHK, the database can accumulate several hundred megabytes per day. |

**Note:** In `METEO_ONLY` mode observations without meteo data are dropped before they reach the database, so a `flights` row is created only once at least one meteo observation of that contact is stored, and its observation count and altitude range cover the stored rows only. Flight track maps in the Flights browser will show only the positions where meteo was decoded rather than the full continuous path.

**SD card recommendation:** Even with `METEO_ONLY`, SQLite WAL mode generates frequent small writes which accelerate SD card wear. Moving the database to a USB SSD (update `DB_PATH` in `config.py`) is strongly recommended for any deployment intended to run continuously for more than a few days.

---

### Write Throttle (`WRITE_MIN_INTERVAL_SEC`)

Controls the minimum time gap (in seconds) between successive database writes for the same aircraft. This is the most effective single setting for controlling database growth during extended operation.

| Value | Behaviour |
|-------|-----------|
| `30.0` | **Default.** At most one observation stored per aircraft per 30 seconds. An aircraft cruising at FL350 for 20 minutes produces ~40 rows instead of potentially hundreds. During climbs and descents a typical jet ascends ~1 000 ft per 30-second interval, so consecutive stored observations naturally sample different altitude layers — sounding profile quality is essentially unaffected. |
| `60.0` | One observation per minute per aircraft. Halves the write volume again compared to 30 s. Suitable for very long-running deployments or slower storage media. Sounding resolution remains good since standard pressure levels are typically 1 000–2 000 ft apart. |
| `0` | Throttle disabled — every qualifying observation is stored immediately. Use only for short diagnostic sessions or when studying individual message rates. |

**Combined effect:** Running `METEO_ONLY` together with `WRITE_MIN_INTERVAL_SEC = 30.0` is the recommended configuration for continuous long-term operation. At a busy location like EFHK, testing has shown this reduces database growth from several hundred MB per hour (all observations, no throttle) to a much more manageable level while preserving all the data needed for sounding profiles and historical analysis.

**Layer-aware throttle (`WRITE_ON_LAYER_CHANGE`, default `True`)** — an observation with meteo data is also written before the interval has passed when the aircraft has entered a new sounding layer (1 000 ft below 10 000 ft, 2 000 ft above) since its last stored row, but not sooner than 5 s after it. A jet climbing at 3 000–4 000 fpm crosses a 1 000 ft layer in 15–20 s, so with a plain 30 s throttle its single-aircraft profile (Flights page sounding, aircraft overlay) skipped layers; now it gets a value in every layer. Level flight is unchanged; the cost is estimated at a few per cent more rows.

**How much does the interval matter?** Tested on 24 Sep – 10 Oct 2026 data: thinning the stored observations from 30 s to 60 s or 120 s per aircraft left the agreement of the 60-min area profile with the Jokioinen soundings practically unchanged (temperature SD 1.27 / 1.28 / 1.35 K, wind 11.5 / 11.7 / 11.8 kt RMS, also below 5 000 ft). The area profile already averages dozens of aircraft per layer; its accuracy is limited by the 150 km × 60 min averaging and per-aircraft biases, not by the number of replies. So **15 s would double the database for no measurable gain in the area profile**; low-level inversions are better seen in the **airport low-level profile** (Live Map, Airport selector), which uses every raw reply of landings and departures at 200 ft resolution.

**Tuning guide:**

- Start with `30.0` and monitor database growth over a few hours of peak traffic.
- If growth is still too fast, increase to `60.0`.
- Thin inversions near the airport: use the Live Map **Airport** profile rather than a shorter interval.
- Set to `0` temporarily if you want to capture a specific event at full resolution, then restore your normal value.

**Note:** the throttle applies to every observation regardless of source. Because computed wind is available on almost every message, a rare BDS 4,4 MRAR / BDS 4,5 MHR report arriving within the interval after a computed-wind row is not stored.
