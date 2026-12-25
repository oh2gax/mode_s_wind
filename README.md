# MODE-S Wind

A Python-based system for collecting, decoding and visualising real-time meteorological data from aircraft using **MODE-S Enhanced Surveillance (EHS)** and **ADS-B** messages received by a [Jetvision Radarcape](https://www.jetvision.de/radarcape/) receiver.

Two complementary methods are used to extract meteorological data from aircraft transponder traffic. The primary method is direct decoding of **BDS 4,4 Meteorological Routine Air Report (MRAR)** messages, which carry onboard sensor readings for wind speed, wind direction, static air temperature, and humidity — but MRAR is optional equipment and relatively few aircraft in commercial service transmit it. The majority of observations are therefore derived indirectly from **MODE-S Enhanced Surveillance (EHS)** data: wind speed and direction are computed from the aircraft's air vector — magnetic heading (BDS 6,0, converted to true heading with the World Magnetic Model declination at the aircraft's position) and true airspeed (BDS 5,0, or derived from Mach / IAS in BDS 6,0) — and its ground vector (true track and groundspeed from BDS 5,0). These EHS-derived values are physically equivalent to sensor readings but are calculated rather than measured directly. The system handles both methods transparently, preferring direct MRAR data when available and falling back to EHS computation otherwise.

All decoded observations are stored in a local SQLite database and presented through a web dashboard with a live map, historical flight browser, Skew-T atmospheric sounding diagrams, a gridded historical wind map, a MEPS weather map (Weather page), an approach / windshear monitor with per-landing approach history and approach-conditions index, GPS-interference monitoring (hourly GPS Quality statistics and individual GPS degradation episodes), and receiver / Mode S statistics with system health indicators (Statistics page).

> **⚠ Note for test users:** GPS jamming is very common in the whole EFHK and Gulf of Finland area. Aircraft affected by it may broadcast degraded or no GPS-derived (ADS-B) positions, at times down to low altitudes on approach and departure, so position data should be interpreted with caution. The extent of the interference varies from day to day and over the day; it is monitored on the [GPS Quality](doc/tech/gps.md#gps-quality--gps) and [GPS Episodes](doc/tech/gps.md#gps-episodes--gps-episodes) pages (see also [GPS Jamming Note](doc/tech/gps.md#gps-jamming-note)).

![MODE-S Wind main screen — the Live Map in the ATC style with the area Skew-T](doc/Mode_S_Wind_Main_Screen_1.png)

*The Live Map on 1 Nov 2026, 09:53 UTC: the ATC style (dark theme) with full labels, history plots and 30-s speed vectors, the FMI radar with the MEPS rain (Radar 09:40 + MEPS 09–10 UTC), the aircraft list with their measured wind and temperature, and the area Skew-T with the Jokioinen sounding and the MEPS model, Analysis: Stability.*

> **Display note:** the web interface is optimised for **1920 × 1080** desktop resolution. On mobile phones the layout will adapt but the experience is limited. On tablets, horizontal (landscape) orientation gives significantly better results — an iPad in landscape mode works reasonably well.

---

## Features

- **Real-time live map** — ATC-style aircraft display with 1-minute position trails, colour-coded by meteo data source, with optional callsign or ICAO24 labels; optional weather overlay (MEPS rain / snow, cloud, fog, isobars or the FMI radar) and model / aircraft wind barbs at a level
- **Meteo data sources** decoded simultaneously:
  - BDS 4,4 MRAR — Meteorological Routine Air Report (direct temp, pressure, humidity, wind, turbulence from aircraft avionics)
  - BDS 4,5 MHR — Meteorological Hazard Report (icing, wind shear, microburst, turbulence levels; rare and often unreliable at EFHK, its temperature is not used — see [Data source priority](doc/tech/architecture.md#data-source-priority))
  - BDS 5,0 + 6,0 computed wind — wind vector derived from true track, ground speed, magnetic heading and airspeed
  - BDS 5,0 + 6,0 **air temperature** — static air temperature from the true airspeed and the Mach number (available for about 85 % of the observations, see [Air temperature](doc/tech/architecture.md#air-temperature-bds-50--60))
- **MLAT position support** — polls the Radarcape's JSON feed for multilateration-derived positions that remain accurate even when GPS jamming suppresses ADS-B position broadcasts
- **Skew-T atmospheric soundings** — area profile of all aircraft over the last 30 min – 3 h, an hourly profile archive kept indefinitely, and per-flight vertical profiles for climbing/descending flights (Sounding page, or directly from the Flights browser); the Jokioinen radiosonde (FMI open data) and the **MEPS** weather model (MET Norway open data) can be drawn for comparison, every sounding is verified against the area profile automatically (**Sonde check**) and every hour is compared with the model (**MEPS check**), from which a small correction of the fleet's warm bias at cruise levels is learnt; an **Indices** panel gives the stability indices and characteristic levels (CAPE, Lifted Index, LCL, freezing level, tropopause, lapse rates, wind shear …) of the shown profile next to those of the MEPS model and / or the sonde, with clear differences shaded
- **Mini atmosphere profile panel** — always-visible Skew-T profile in the live map sidebar; clicking any aircraft immediately loads its full historical wind and temperature profile from the database, then continues accumulating live updates on top. Profile persists across page navigation — navigating away and back restores the full picture instantly.
- **Weather page** — the MEPS weather model over Scandinavia and Finland with a time slider from the past 7 days to a 48 h forecast: isobars with highs and lows, rain and snow in radar-like colours, 10 m wind barbs and gusts, the 2 m temperature in colours or isotherms, cloud cover
- **Historical flight browser** — searchable and paginated table of all recorded flights with meteo statistics, time-series charts, and a flight track map
- **Light / Dark / Auto theme** — an icon button in the navbar, right next to the UTC clock (from 29 Oct 2026, as in the mobile view; before a *Dark / Light* text button left of the version): a **moon** for Dark, a **sun** for Light, a **half circle** for **Auto**, which follows the computer's own light / dark setting (`prefers-color-scheme`) and switches with it while the page is open; a click steps Dark → Light → Auto → Dark, the hover tells the setting in use and the next one. **Auto is the default** for whoever has not chosen (from 29 Oct 2026; before Dark). The setting is shared with the mobile view `/app` in the same browser (`ms_app_theme_auto` = 1 for Auto, a chosen Light / Dark in `ms_theme`); it is stored in `localStorage` and applied before first paint so there is no flash on page load; all canvas renderers (Skew-T diagrams, ILS profile, Wind Rose) redraw instantly with the new palette. In the dark theme the diagrams (Skew-T, ILS profile, Wind Rose and Approach Conditions chart) and the Windshear map overlays (Wind Rose / ACI, Approach History) use the same blue-grey as the panels (`--bg-1`)
- **About, What's new and User guides windows** — the navbar's version button opens the notes of the latest versions and the user guides (PDF); **About** tells who made the system, where the receiver is and how the measurements are made
- **Persistent UI preferences** — all toggles (Meteo only, Labels, label mode, history plots and speed vectors, map style, aircraft list order, wind history density, theme) are remembered across browser sessions via localStorage; the Live Map, the Wind Map and the Weather page also remember their map view (centre and zoom), and a **⌂** button under the zoom buttons returns to the receiver at the default zoom (from 2026-10-28); the Windshear map likewise from 2026-10-30 (`ms_wsMapView`; its ⌂ beside the zoom buttons, back to the airport at zoom 10; from 2026-11-01 ⌂ + − in one row at the top left, level with the map bar, and the Approach History starting at the chart panel's top, 44 px — was 90 px under the stacked + / −)
- **Configurable meteo source mode** — choose between EHS-only (pyModeS Beast decoding), JSON-only (Radarcape's own decoded values), or Hybrid priority for the live view (stored observations always come from pyModeS decoding); active mode shown as a read-only badge in the navbar on every page
- **Configurable storage mode** — store all observations or meteo-only to drastically reduce database size and SD-card write load; active mode shown in the navbar badge alongside source mode
- **Per-aircraft write throttle** — configurable minimum interval between successive database writes for the same aircraft, dramatically reducing write volume without meaningfully affecting sounding data quality
- **Gridded wind and temperature map** — select a flight level, altitude tolerance, time window (preset or custom historical range) and cell size (25 / 50 / 100 km square cells); per-aircraft-averaged wind barbs at each populated cell, colour-coded by wind speed, faded by the number of aircraft behind them, optional ΔT colouring (temperature difference from the layer mean: air masses and fronts), isotachs and streamlines from a smoothed field, the Jokioinen radiosonde at the level, the change since the previous period or the thermal wind to another level (warm / cold advection per cell), a time slider / animation over the last 24 hours, the MEPS model at the level and the Mode S − MEPS difference, and a vertical cross-section along a line; frozen and spoofed positions removed
- **QNH pressure-altitude correction** — for wind map layers below FL050, the query band is automatically shifted into pressure-altitude space using the METAR QNH of the period so that observations are binned to the correct MSL altitude. Raw pressure altitudes are kept intact in the database; correction is applied at query time only
- **Windshear approach monitoring page** — ATC-style real-time display of all aircraft established on ILS or RNP approach (RWY 04L, 04R, 22L, 22R, 15, 33), with flight strips, an ILS/RNP glideslope vertical profile canvas, server-side **windshear detection** (headwind ramps along the path and the change against the earlier landings and departures, with *WS advisory / WSA / MBA* alerts and a stored windshear report for every landing), a go-around detector, a wind rose (with an approach-conditions chart view, and an ACI + windshear view on one time axis) and a persistent **Approach History** of every landing — wind per 200 ft band, GNSS quality on final, and a provisional **Approach Conditions Index (ACI)** (roughness) from the aircraft's own bank-angle, airspeed and vertical-rate activity; see [Windshear](doc/tech/windshear.md#windshear--windshear) below
- **Boundary layer** (from 29 Oct 2026, research) — hour by hour the wind profile from the ground to 5 000 ft near the airport, the low-level jet and the surface inversion (Windshear page *BL*, mobile *Boundary layer* and a line in the ILS view); see [Boundary layer](doc/tech/windshear.md#boundary-layer-from-29-oct-2026)
- **Turbulence (EDR) of every landing and departure** (from 29 Oct 2026, research) — the ICAO turbulence measure EDR estimated from each flight's own Mode S replies, shown with the ACI and the windshear on one time axis (Windshear page *EDR*, mobile *ACI + EDR + WS*) and, optionally, along the paths on the mobile ILS map; see [Turbulence (EDR)](doc/tech/windshear.md#turbulence-edr-from-29-oct-2026)
- **METAR archive and pilot reports** (from 29 Oct 2026) — every METAR of the airport stored with its windshear group (`WS R22L`), the history loadable from the IEM archive since 2018 (`tools/load_metar_history.py`), and the ARS / WXREP pilot reports and SIGMETs of the FMI aviation weather service; shown on the Windshear page (Approach History → *Reports*, marks on the ACI + WS chart) and in the mobile view, for comparing the Mode S findings with what was reported officially
- **GPS Quality monitoring page** — area-wide real-time and historical GPS degradation monitor covering all tracked aircraft at all altitudes; detects self-reported degradation (NACp accuracy and NIC integrity), position freeze, position gap and ADS-B position loss (MLAT covering a GPS dropout); renders a stacked bar chart (NACp / NIC / Freeze / Gap / ADS-B signal breakdown, with a `1d`–`6m` range selector), a 9-FL-band heatmap with its own `14d` / `1m` day-range selector, an `Events` / `% aircraft` mode, a `10 min` view of degraded aircraft, a Severity & Spoofing panel (`1d` / `7d` / `1m`), hover details and click-through to the GPS Episodes page, a FL band distribution doughnut chart with a summary stats panel over the same window, and a **distance zone selector** (All / 50 nm / 20 nm) that filters all views to aircraft within a chosen radius from the airport; see [GPS Quality](doc/tech/gps.md#gps-quality--gps) below
- **GPS Episodes page** — map, list and altitude-vs-distance view of individual GPS degradation episodes (one aircraft's continuous degraded period: where it started, where the aircraft recovered or was lost); see [GPS Episodes](doc/tech/gps.md#gps-episodes--gps-episodes) below. GPS Quality and GPS Episodes share one **GPS** link in the navbar, with a *Quality / Episodes* switch at the top left of both pages
- **Mobile view `/app`** — Skew-T (Area now / Area hour), Time–height, the live ILS approach (glideslope and an approach map), EDR · WS · ACI · ST (with the space–time diagram), the History of landings and departures with a search, and the Statistics (sections chosen in the menu) on a phone, one product at a time filling the screen, all choices in a ☰ menu; *Add to Home Screen* gives it an icon and opens it full screen; see [Mobile view](doc/tech/mobile.md#mobile-view--app) below
- **Mode S & ADS-B Statistics page** — what the receiver hears, refreshed every 10 s: message rate (1 h / 24 h / 7 d), downlink formats, Comm-B registers, ADS-B type codes, the reply cadence per aircraft by flight phase (a view of the WAM / radar interrogation schedule), the active ground interrogators from the DF11 all-call replies, the **signal-strength histogram** and the **range rings** (coverage per bearing and altitude), the **radio horizon** (how far lower-level aircraft are heard by the hour — a sign of ducting; from 19 Nov 2026), the **Radarcape receiver's own status** (GPS lock and timestamp sync, GPS module temperature, uptime, position, receiver settings), the meteo yield and the Radarcape aircraft list, over 1 min / 10 min / 1 h / 24 h / 7 d, and **system health indicators** (green / amber / red for the feed, the aircraft list, the Radarcape receiver, decoding, the database and background jobs, windshear, GPS, MEPS, soundings, calibrations, METAR and the Raspberry Pi itself); counted in RAM, kept over restarts (one compressed row an hour in the database, 7 days); see [Statistics](doc/tech/statistics.md#statistics--stats) below
- **Maintenance page** — administrator tool for database housekeeping accessible at `/maintenance`; protected by a separate credential file independent of the main web auth; provides manual and scheduled purge of flight/meteo data (approach history, GPS quality data and the GPS degradation episode log are only ever purged manually); see [Maintenance](doc/tech/maintenance.md#maintenance--maintenance) below
- **ICAO24 blocklist** — a configurable prefix list (`BLOCKED_ICAO_PREFIXES`) silently drops non-aircraft Mode-S emitters system-wide at both the Beast TCP and JSON/MLAT live\_state entry points; default entry `T40` filters Finnish Air Navigation Services WAM ground interrogator stations that would otherwise inflate GPS quality counts and traffic statistics
- **Registration blocklist** — a complementary prefix list (`BLOCKED_REG_PREFIXES`) silently drops aircraft by registration system-wide (registration from the Radarcape JSON feed, or from an optional `BaseStation.sqb` aircraft database when the feed has none — see [WAM ground station filtering](doc/tech/gps.md#wam-ground-station-filtering)); default entry `OH-H` filters Finnish helicopters whose continuous manoeuvring near EFHK produces unreliable computed wind and should not feed any meteo analysis
- **SQLite database** with WAL mode — safe for Raspberry Pi SD-card or USB SSD operation
- **HTTP Basic Auth** — simple credentials-based access control for local network deployment; separate web users (hashed passwords) managed on the Maintenance page


---

## Project status and data checks

MODE-S Wind is a research system that is still collecting data. The current database at EFHK starts on 24 September 2026; every few days a snapshot is checked against the Jokioinen radiosondes and the MEPS weather model, and the methods are tuned with what the data shows. The latest check (26 October 2026, after two days of moderate south-easterly wind with a 100-kt jet aloft; 945 000 stored observations, 3 672 landings and 3 434 departures with raw replies since 9 October, 15 new soundings since 22 October):

| Area | Status | Latest finding |
|---|---|---|
| Wind (heading-calibrated) | in use | hourly area wind within 2.4–3.1 kt (vector RMS) of MEPS at 925–400 hPa, 4–5 kt at 300–250 hPa and 7 kt at 200 hPa, with the model taken at the aircraft positions (before: 3–4 / 6–10 kt against the area mean); jet-core speeds a few kt above the model |
| Temperature (Mach/TAS) | in use, upper levels corrected | warm by about +0.7 K at 300–250 hPa against both the model and the sondes, steady through the front; the correction learnt from MEPS cut the 200–300 hPa error against the sondes from 1.27 to 0.96 K RMS (see *Upper-level temperature correction*) |
| Heights of the pressure surfaces (GNSS) | in use | within ±2 m of MEPS at 400–250 hPa and 2–7 m below at 500–850 hPa, hourly correlation 0.996–0.999 — the earlier "3–16 m below" was mostly where the aircraft fly in the height gradient (see *MEPS check*) |
| Windshear detection v2 | experimental | 9–26 Oct: no windshear / microburst alerts from the ramps in 3 672 landings; advisories at 10–12 kt now need to stand out from the other flights' profile (59 → 26), after the stable evening boundary layer of 25 Oct flagged a quarter of the landings; through the front of 23 Oct: a real persistent shear layer, no false alarms at the runway changes; the band comparison now uses the wind vector so departures fill the gaps between the arrival waves (it caught the 17 October wind change ten minutes before the first landing, and a 16 kt change at 1 800 ft during the night-time frontal passage) — the levels still need windier and convective weather; 26 Oct (strong turbulent southerly flow): 12 ramp alerts, one real shear layer (confirmed by 4 landings), most of the others single-aircraft eddies — now labelled *confirmed* / *isolated*; landings and departures differ by about 3 kt of headwind (±1.5 kt against MEPS, an airspeed effect of the flight phase) — from 27 Oct each flight is compared with its own phase (or the bias removed), which balanced the departure flags |
| Moisture indicator | trial, data collection continues | no skill so far: over 110 hours (22–26 Oct) the correlation with the MEPS layer humidity is 0.14 at 1 000–5 000 ft and negative above, while MEPS stays within about 10 points of the sondes — kept running (can be switched off with *RH*) and re-evaluated in other seasons; the offsets are now learnt from the MEPS model humidity (removes the bias, not the scatter); kept running and re-evaluated after more varied weather |

All measurements come from the aircraft alone. The MEPS model (MET Norway open data) is optional: it is drawn for comparison, checks the aircraft every hour, and is used to learn two small calibrations (the upper-level temperature correction and the moisture offsets). Without it these fall back to the last learnt values or the soundings, and the rest of the system works as before.

---

## Documentation

This page is the overview. The technical reference — how each page and each part of the system works — is in `doc/tech/`, one file per page or area (split from this README on 25 Dec 2026, word for word):

| Document | What it covers |
|---|---|
| [Hardware, installation and running](doc/tech/install.md) | Hardware requirements, installation, configuration (`config.py`, `config_local.py`, API keys), running as a service, updating with `update.sh`, running in the cloud (AWS) behind HTTPS, operational modes |
| [More receivers](doc/tech/receivers.md) | More receivers: a second and further receivers beside the Radarcape, each with its own tunnel to the cloud server |
| [Software architecture and project structure](doc/tech/architecture.md) | Software architecture, data source priority, computed wind and air temperature, heading calibration, GNSS height, project structure (the file tree) |
| [Web interface — general](doc/tech/web-interface.md) | What all pages share: the status indicator, the version and the What's new / User guides window |
| [Live Map](doc/tech/live-map.md) | Live Map `/`: aircraft symbols and labels, the Meteo / ATC styles, the weather overlay, METAR / TAF, the atmosphere profile |
| [Flights](doc/tech/flights.md) | Flights `/flights` |
| [Sounding](doc/tech/sounding.md) | Sounding `/sounding`: Skew-T diagram, indices, level table, time–height section, calendar, sonde and MEPS checks, the Kivenlahti mast, the upper-level temperature correction |
| [Wind Map](doc/tech/wind-map.md) | Wind Map `/windmap`: barbs, analysis, cross-section, the comparison with the sondes and MEPS |
| [Weather](doc/tech/weather.md) | Weather `/weather`, with the GFS forecast and the meteogram |
| [Windshear](doc/tech/windshear.md) | Windshear `/windshear`: ILS corridor, flight strips, vertical profile, wind rose, alerts and go-arounds, the map, boundary layer, turbulence (EDR), windshear detection, the Approach Conditions Index |
| [GPS pages](doc/tech/gps.md) | GPS Quality `/gps`, GPS Aircraft `/gps-aircraft`, GPS Episodes `/gps-episodes`, the GPS jamming note |
| [Pilot](doc/tech/pilot.md) | Pilot `/pilot`: the briefing cards and the approach map |
| [Statistics](doc/tech/statistics.md) | Statistics `/stats`, with the own multilateration (MLAT) views |
| [Mobile view](doc/tech/mobile.md) | Mobile view `/app`: the phone app |
| [Database](doc/tech/database.md) | Database tables and direct queries |
| [Maintenance](doc/tech/maintenance.md) | Maintenance `/maintenance` |
| [API endpoints](doc/tech/api.md) | API endpoints |

The history of the changes is in [CHANGELOG.md](CHANGELOG.md), the short notes for the users of the pages in `doc/whats_new.md`, and the user guides (PDF) in `doc/` — listed in `doc/guides.md` and in the **User guides** window of the site.

---

## Special credits

MODE-S Wind stands on the work of two researchers in the Netherlands.

**Siebren de Haan** (KNMI, the Royal Netherlands Meteorological Institute) showed that wind and temperature derived from Mode S EHS radar replies (BDS 5,0 / 6,0) are accurate and dense enough for meteorology, worked out the corrections they need (heading, airspeed, the Mach/TAS temperature) and brought them into numerical weather prediction. The author's own interest in the subject began in 2009 with de Haan's KNMI report below; his first ADS-B receiver had been running since 2006, when all of this was still new.

- de Haan, S., 2009: *Quality assessment of high resolution wind and temperature observation from ModeS.* KNMI Scientific Report WR 2009-07 (revised 2010), De Bilt. [KNMI publication](https://www.knmi.nl/research/publications/quality-assessment-of-high-resolution-wind-and-temperature-observation-from-modes)
- de Haan, S., 2011: High-resolution wind and temperature observations from aircraft tracked by Mode-S air traffic control radar. *Journal of Geophysical Research*, 116, D10111. [doi:10.1029/2010JD015264](https://doi.org/10.1029/2010JD015264)
- de Haan, S. and A. Stoffelen, 2012: Assimilation of high-resolution Mode-S wind and temperature observations in a regional NWP model. *Weather and Forecasting*, 27, 918–937. [doi:10.1175/WAF-D-11-00088.1](https://doi.org/10.1175/WAF-D-11-00088.1)

**Junzi Sun** (TU Delft, Faculty of Aerospace Engineering) wrote **pyModeS**, the open-source Mode S / ADS-B decoder this system is built on, the open book that explains the signals, and research on reconstructing the weather from aircraft surveillance data.

- Sun, J., H. Vû, J. Ellerbroek and J. M. Hoekstra, 2020: pyModeS: Decoding Mode-S surveillance data for open air transportation research. *IEEE Transactions on Intelligent Transportation Systems*, 21(7), 2777–2786. [doi:10.1109/TITS.2019.2914770](https://doi.org/10.1109/TITS.2019.2914770) — [github.com/junzis/pyModeS](https://github.com/junzis/pyModeS)
- Sun, J., 2021: *The 1090 Megahertz Riddle: A Guide to Decoding Mode S and ADS-B Signals.* TU Delft OPEN Books. [doi:10.34641/mg.11](https://doi.org/10.34641/mg.11)
- Sun, J., H. Vû, J. Ellerbroek and J. M. Hoekstra, 2018: Weather field reconstruction using aircraft surveillance data and a novel meteo-particle model. *PLOS ONE*, 13(10), e0205029. [doi:10.1371/journal.pone.0205029](https://doi.org/10.1371/journal.pone.0205029)

**Open data.** The weather that MODE-S Wind compares with, and shows beside, the aircraft's own measurements comes from the open data of two national weather services, under the Creative Commons Attribution 4.0 licence (CC BY 4.0). Without them the system could not check itself against independent observations or show the forecast.

- **Finnish Meteorological Institute (FMI)** — the **radiosonde soundings** of Jokioinen (the sonde on the Skew-T, the sonde check and the upper-level calibrations; `collector/sondes.py`) and the national **weather radar composite** (the rain rate every 5 minutes, on the Live Map's weather panel and the phone's Weather view; `web/api/radar.py`). [FMI open data](https://en.ilmatieteenlaitos.fi/open-data)
- **MET Norway** (the Norwegian Meteorological Institute) — the **MEPS** weather model, the 2.5 km MetCoOp ensemble of the Nordic weather services (the Weather page and maps, the model profile on the Skew-T, the MEPS check, the model at the level on the Wind Map and the Live Map's weather panel; `collector/meps.py`). [thredds.met.no](https://thredds.met.no/)

The same credits are on the web pages' **About** window (from 30 Oct 2026 also the open-data sources).

---

## Acknowledgements

- **[pyModeS](https://github.com/junzis/pyModeS)** by Junzi Sun — the foundational MODE-S / ADS-B decoding library this project is built on
- **[Leaflet](https://leafletjs.com/)** — interactive maps
- **[Chart.js](https://www.chartjs.org/)** — time-series charts
- **[CARTO](https://carto.com/)** — basemap tiles (dark / light / no-labels)
- **[pygeomag](https://github.com/boxpet/pygeomag)** and the **World Magnetic Model (WMM2025, NOAA NCEI / BGS)** — position-based magnetic declination
- **[Jetvision Radarcape](http://jetvision.de/)** — hardware receiver providing Beast binary output and MLAT positions
- **[MET Norway](https://thredds.met.no/)** (MEPS model) and **[FMI open data](https://en.ilmatieteenlaitos.fi/open-data)** (radiosondes, radar composite) — CC BY 4.0; **NOAA / National Weather Service** — METAR and TAF

---

## Changelog

A detailed record of all changes, fixes and new features is maintained in [CHANGELOG.md](CHANGELOG.md).

---

## Contributing

This project is developed and maintained by **Otso Laakso / OH2GAX**. In active development. Feedback, observations and bug reports — especially from UI testing and real-world operational use — are welcome. If you encounter unexpected behaviour, display glitches, or data quality issues, please describe the conditions (runway in use, weather, time UTC) so they can be reproduced against the live feed.

This is a personal research tool built around a specific hardware setup at EFHK. Well-described issue reports and suggestions for improvement are appreciated.

---

## License

Copyright © 2026 Otso Laakso (OH2GAX)

This project is licensed under the **GNU General Public License v3.0**. You are free to use, study, modify and distribute this software under the terms of the GPLv3. Any derivative work must also be distributed under the same license.

See the [LICENSE](LICENSE) file for the full license text, or visit [https://www.gnu.org/licenses/gpl-3.0.html](https://www.gnu.org/licenses/gpl-3.0.html).

The project uses several open-source libraries (pyModeS, Leaflet, Chart.js, pygeomag) which retain their own respective licenses — see the Acknowledgements section.

### Credit and commercial use

MODE-S Wind is free software: you may use it — also commercially — under the terms of the GPLv3. If you build on it, for example as the base of a product, a service, a publication or a research project, a mention of the original project and its author is much appreciated, for example in the documentation, the "About" page or the credits:

> Based on MODE-S Wind by Otso Laakso (OH2GAX) — https://github.com/oh2gax/mode_s_wind

A short note to the author (a GitHub issue is fine) is also welcome — it is always nice to hear where the work is being used. For publications and research, GitHub's **Cite this repository** button (from [CITATION.cff](CITATION.cff)) gives a ready-made citation.

When you distribute the software or a work based on it, the GPLv3 itself requires, in short (the [LICENSE](LICENSE) text is what counts):

- keeping the copyright notice above and the license notices intact;
- marking your changes, with a date;
- releasing the whole work under the GPLv3 and giving its recipients the source code — so a closed-source (proprietary) product cannot include this code.

If you are interested in other licensing terms, please contact the author via GitHub.