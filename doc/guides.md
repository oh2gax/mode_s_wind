# User guides

The user guides listed in the **User guides** tab of the What's new window
(web/whats_new.py). Each guide: a `## title` heading, then `key: value` lines —
`file` (PDF in this folder; only these files are served, at /doc/<file>),
`version`, `date` (YYYY-MM-DD), `pages`, `open` (the pages whose **?** button
opens this guide: live and skewt (the Skew-T panels), sounding, windmap, windshear, stats, mg (the Weather page's meteogram), mgfi (the same for the users with the FIN right) and gps / gpsep / gpsac (the GPS Quality, Episodes and Aircraft pages); `windmap@30` opens it at PDF page 30)
— then a blank line and the description (bullets, **bold**, `code`).

## The receiving station (brochure)
file: MODE_S_Wind_Receiving_Station_Poster_OH2GAX.pdf
version: 1.5
date: 2026-11-10
pages: 2

A two-page brochure of MODE-S Wind and its receiving station — for handing to interested people; always two pages (A4; an A3 print version beside it in the repository). The ten-page overview below has the details.

- **Front**: airliners as weather sensors — the key numbers, how it works from the transponder to the browser (with photos of the antenna, the Radarcape, the workstation and the mobile **MODE-S Wind Tactical** station), what the aircraft measure (wind, temperature, the heights of the pressure surfaces) and a graph of how well they agree with the radiosonde and the MEPS model, with the self-correction
- **Back**: low-level windshear and turbulence for every landing and departure (a front band by band in the space–time picture, the alert levels and message, wind shear flight by flight), the phone view `/app` with five screens (also the Pilot view for users with the Pilot right) and a QR code, the pages in the browser (the GPS page for users with the Full view right), and how to see it live — a research system, not for flight operations

## The receiving station (A4 overview)
file: MODE_S_Wind_Receiving_Station_OH2GAX.pdf
version: 1.20
date: 2026-11-22
pages: 10

A ten-page overview of the station behind MODE-S Wind — poster style, for printing or showing to others.

- The hardware: the 1090 MHz antenna, the Jetvision Radarcape and the Raspberry Pi 4, and the signal chain from the aircraft's transponder to the browser
- What the aircraft send: Mode S EHS, the Comm-B registers (BDS 5,0, 6,0 …), ADS-B and the quality gates
- From replies to weather: the formulas for wind, temperature and the heights of the pressure surfaces; the self-correction and calibration against the soundings and the MEPS model; data storage and the pages (the GPS pages for users with the Full view right)
- **Windshear detection and the ongoing study** (page 3): headwind ramps and the band comparison, the alert levels (with the 14-kt rule), the alert message in the controllers' short form with its spoken form, the study phases so far and the results
- **One system, two sites** (page 4): the off-grid capable local station and the cloud server at https://mode-s-wind.oh2gax.org that serves the users, the tunnel between them, how both are kept up to date, and what comes next
- **MODE-S Wind on your phone** (page 5): the mobile view `/app` for all users — opening it, *Add to Home Screen*, a QR code, screens of the Skew-T, the ILS approach with the turbulence (EDR) of the last hour on the approach map, ACI + windshear, Statistics and the Pilot view (Pilot right), and the thirteen views (from 10 Nov 2026 with the Calendar)
- **Turbulence and the boundary layer** (page 6): EDR from the headwind replies of every landing and departure, with the ICAO classes and the first results; the low-level jet and the surface inversion hour by hour (from 10 Nov 2026 with the corrected top of the inversion in both figures), and how they relate to the windshear levels
- **The ATC-style map** (page 7, research): the Live Map and the Windshear map as a radar display for readers with an air traffic control background — how a full label is read (callsign / level, trend and selected level / ground speed and type), history plots, speed vectors, labels kept apart, the selected altitude (BDS 4,0 / ADS-B), **Hover** — the six-line extended label of the aircraft under the mouse (airspeeds, Mach, heading, drift, bank, wind components, AP / APP) — with live traffic of 30 Oct 2026 drawn in the style; not for air traffic control
- **Windshear v8 and the boundary layer per flight** (page 8): the headwind every 0.5 s from the aircraft's own ADS-B ground speed (detection v8, from 31 Oct 2026) with one landing's headwind profile, and the headwind, its change and the wind shear of every landing and departure as its own column
- **More receivers, one weather** (page 9, from 2 Nov 2026): how the multi-receiver system works — each receiver sends its live stream through its own outbound, encrypted tunnel and the cloud server merges them into one stream of replies (one clock, each reply once, in time order); the merge in four steps with an illustration, what it gives (more of the low approach, fewer gaps, it keeps going when one receiver stops), where it shows, what comes next (RX-02 on 4G, the second Radarcape ready for its site), and how a new receiver joins
- **MODE-S Wind Tactical** (page 10, from 8 Nov 2026): the station that travels — a whole receiving station on a tripod, fed over 4G (it is MODES-RX-02): the key numbers, deploying it in three steps, what is inside, and the first off-grid field test of 8 Nov 2026 with its chronology and photos

## MODE-S Wind Tactical (brochure)
file: MODE-S_Wind_Tactical_Brochure_Green_11_2026.pdf
version: 1.1
date: 2026-11-08
pages: 1

A one-page brochure of **MODE-S Wind Tactical** — the deployable receiving station on a tripod, fed over 4G — for printing or showing to others.

- What it is and what it does, in three steps: mount the tripod, connect the antenna and coax, power on
- Why: zero configuration, self-healing, it fills the gaps of the fixed receivers, goes where you go (**field-tested 8 Nov 2026**: from the car boot to live data in 8 minutes, packed in 5, about 10 W from a portable battery), proven on live data as MODES-RX-02, light on mobile data
- What is inside: the 1090 MHz antenna, the coax, the receiver, the Raspberry Pi 5 and the 4G router

## MODE-S Wind Tactical — first off-grid field test
file: MODE-S_Wind_Tactical_First_Outdoor_Test_08112026.pdf
version: 1.0
date: 2026-11-08
pages: 3

A three-page field test report: the deployable **MODE-S Wind Tactical** receiving station taken off the balcony, set up in a forest clearing and powered from a portable battery — no mains, no fixed network — on 8 November 2026.

- From the car boot to live data on the server in **8 minutes**, packed again in about **5** — the minute-by-minute **chronology** from the photos and the server log
- **Off-grid power**: the whole station draws about **10 W** from a portable power station's 230 V outlet — roughly a day from one charge
- What it received in two minutes on the air (ADS-B and the Comm-B weather registers, 9 aircraft; 22 % of its replies heard by no other receiver) and how it reconnected by itself back on the balcony
- What the test shows, and what is next (a longer field day on a higher site, a new 4G router, a 12 V supply)

## Reading the Atmosphere Profile (Skew-T)
file: SkewT_User_Guide.pdf
version: 4.9
date: 2026-10-29
pages: 21
open: live, skewt

How to read the Skew-T diagram of the **Live Map** (the *Atmosphere Profile* panel) and the **Sounding page**: what the lines and the wind barbs mean, where the temperatures and winds come from (the aircraft themselves, not a balloon) and how reliable they are.

- The diagram element by element, the **data-quality** badge and rings, smoothing and a selected aircraft
- The **Airport** low-level profile from the landings and departures at Helsinki-Vantaa, with the hour's **low-level jet** and **surface inversion**
- The **Analysis** button: tropopause, freezing level, jet streams, inversions, stability, turbulence risk, warm / cold advection, contrails and the surface parcel (cloud base, CAPE, Lifted Index) — of the aircraft, the MEPS model or the sonde (**Analysis of**, with likely cloud layers)
- The comparison profiles: the Jokioinen **radiosonde**, the **MEPS** weather model on its own levels (its wind barbs beside the aircraft's) and the trial **RH** strip (the hour in progress and the last full hour) with the sonde's and the model's humidity
- The **upper-level temperature correction** (*upper T corr.*): the fleet's warm bias at cruise levels, learnt from the MEPS model

## The Sounding and Wind Map pages
file: Sounding_Page_User_Guide.pdf
version: 3.19
date: 2026-12-29
pages: 64
open: sounding, windmap@50

All views of the **Sounding page** and the **Wind Map** page, with the physics behind them and worked examples from a cold front and a strong high in October 2026.

- **Area · now**, **Area · hour** and **Flight** profiles, the **Indices** panel (Mode S, MEPS and the sonde side by side) and the level table
- The **Time–height section**: temperature anomaly, wind, vertical motion, vorticity, heights of the pressure surfaces, tropopause and max-wind lines, the airport's **boundary layer** (low-level jet and surface inversion, also as an overlay; and **flight by flight** — the headwind of every landing and departure, its change against the flights before it and its vertical shear) — and the **Moisture (trial)** indicator, with its offsets from the MEPS model and the check through the front of 23–24 October
- **Sonde check**: how well the aircraft profile agrees with the Jokioinen radiosonde, and the GNSS height calibration
- **MEPS check**: the aircraft against the MEPS weather model every hour, and how much of the difference to the sonde is the distance to Jokioinen; the MEPS profile on the Skew-T on the model's own levels, the comparison at the aircraft's own positions, and the **upper-level temperature correction** learnt from it
- **New in 3.14**: the **slope of the pressure surfaces** taken out of the thickness temperature and the Moisture (trial) — why both drifted with the weather, with a sketch and a before / after figure
- **New in 3.12**: the **hodograph** beside the level table; in the Time–height section the fields *wind direction*, *wind turning with height*, *Mode S − MEPS*, *data coverage* and *boundary-layer turbulence*, the **isentropes**, the METAR cloud base, the **MEPS forecast** to the right of now, the **average day** and the runway / weather / GNSS strips; and the **Calendar** view — weeks at a glance, one row per day
- **Mast** (new in 3.11): the Kivenlahti mast's 10-minute temperatures and winds of the lowest 300 m against the aircraft, MEPS and the sonde — tiles, profile, time series and comparison — and the mast in the time–height section and on the Skew-T, with the night inversion of 3–4 November 2026
- **Calendar** — every hour of the last weeks coloured by one quantity — and **Climate** (new in 3.18): what is normal at the station. Turbulence, approach conditions, windshear reports, go-arounds, landings, runway in use, low-level jet, surface inversion and wind as a year at a glance, by hour of the day, by month, by runway and by surface wind
- **New in 3.19**: a day picked by a click, or a span of days by a drag, drawn against the normal — its marks in every panel, its wind reports on the wind diagram, its numbers and the day's rank
- The **Wind Map** (Section 11): cells and averaging, ΔT, isotachs and streamlines, jet stream, height contours and geostrophic wind, the MEPS model at the level, cross-section, compare modes (also Mode S − MEPS) and the time slider

## Windshear detection and the Windshear page
file: Windshear_User_Guide.pdf
version: 2.65
date: 2026-12-29
pages: 39
open: windshear

How MODE-S Wind finds low-level windshear from the aircraft's own Mode S replies (detection v2), the science behind it and how to read the **Windshear** page.

- The method step by step: the headwind from both airspeed registers against the aircraft's ADS-B ground speed (**detection v8**, from 31 October 2026; before, and for a flight without ADS-B ground speed, TAS − GS from each BDS 5,0 reply), **headwind ramps** scaled to a 1-km equivalent, the horizontal **F-factor**, and the **band comparison** with the landings and departures of the last 45 minutes (each flight with its own phase; higher limits for turboprop departures), the trial ramps along the departures
- The alert levels **ADV / WSA / MBA** (small ramps judged against the other flights' profile; a windshear alert needs a real change of 14 kt, as at Hong Kong), ramp alerts **confirmed** or **isolated** by the nearby landings, **unverified** levels from aircraft with jammed GNSS (no alert, shown as `WSA?`; a frozen position counts only while the aircraft keeps sending positions, from 6 November 2026), the higher limits of **turboprop climb-outs** (by height from 5 November 2026), how an event becomes an alert, and the windshear report of every landing and departure
- **Landings without a position** (from 19 November 2026): an arrival that has lost GNSS is found from its BDS 5,0 track and its altitude on the glide path — the *no pos* tag, the runway side measured or assumed (*22L?*), no alert from such a landing, and the daily check of the method
- The scientific basis with references: ICAO definitions, the NASA/FAA F-factor, the Hong Kong Observatory's headwind-ramp alerting, LLWAS/TDWR alert levels
- The **alert message** in the controllers' short form (e.g. `15A WSA 15K+ 2MF` — runway one five arrival, windshear alert, 15-kt gain, two-mile final), marked as research
- The page: banner, flight-strip badges, the map (the traffic **ILS Only / Departures / All 30NM / All 100NM**, labels with A023 / FL061, speed vectors, history plots and the **ATC** map style shared with the Live Map — radar look, three-line labels kept apart and clear of the finals, range rings, **Hover** for the extended label, the **EDR** button for the turbulence of the recent landings — and departures — on the finals, and the **Wind** button for their head- or tailwind along the finals), ILS profile, alert log (alerts and go-arounds of the last 3, 6, 12 or 24 hours, dated and fading with age) and the **engine status line**, Approach History (**«** for a narrow panel) **WS** view with **landings and departures** and a click for **one flight's headwind profile** against the flights before it, the chart views **ACI + EDR**, **WS** and **EDR + WS** on one time axis and the **space–time diagram (ST)**, wind rose
- **The boundary layer** (research): the low-level jet and the surface inversion hour by hour, the **BL** view (also **flight by flight**: headwind, its change and the wind shear of every landing and departure), and the **LLJ / INV** tag of the windshear alerts and reports
- **Turbulence (EDR)** (research): the ICAO turbulence measure of every landing and departure from the aircraft's own replies (departures up to 5 000 ft), the **EDR + WS** and **ACI + EDR** views and the Approach History **EDR** view with its filter
- **METAR and pilot reports**: the METAR windshear groups (`WS R22L`) and the pilot reports (ARS, WXREP) near the airport on the ACI + windshear view, and the Approach History's **Reports** list with the archive of windshear METARs
- **Any day in the chart window**: the ACI, WS, EDR, BL and ST views for a chosen date (yesterday or any stored day) instead of the last hours, with the WS and ST views of 2 November 2026
- **New in 2.61** (28 Dec 2026): the chart views keep the range of one day at half width
- **New in 2.59 and 2.60** (27 Dec 2026): the **More** button — with *Wind HW* a wind value at every 200-ft height of the final that fits on the map, each with its height (`+3 · 16R 1200 ft`), with a picture (2.59); the alert log is kept over a restart of the server (2.60)
- **New in 2.58** (21 Dec 2026): the **XW** button — the median crosswind after each wind value on the finals (`+3 · 17R`: 17 kt from the right), with a picture
- **New in 2.56 and 2.57**: the figure of the **Wind** button has a second picture from the live page — 19 Dec 2026, runways 04L and 04R, the band grey and violet (a tailwind higher up) under the EDR lines (2.56); a value that rounds to zero is written 0 (2.57)
- **New in 2.55**: the chart views ACI, WS and EDR can show all flights, only the landings or only the departures (**All / App / Dep**)
- **New in 2.51 to 2.54**: the **Wind** button — the median head- or tailwind of the recent landings drawn along each final, alone (*Wind HW*) or as a tailwind band under the EDR lines (*Wind TW*), with a figure from the live page (2.52); with EDR on, *Wind HW* lies under the EDR lines in blue, grey and violet (2.53, the figure showing it from 2.54); the alert log's **time range**; choosing an aircraft by a **click on its square** on the map; and the selected aircraft no longer shows the extended label on this page
- Cases from October 2026 (the wind change of 17 October, a shear layer on 23 October, turbulence on 26 October), first results and the limitations

## Mode S & ADS-B and the Statistics page
file: Statistics_User_Guide.pdf
version: 1.40
date: 2026-12-31
pages: 31
open: stats

What the receiver hears from the aircraft, and how to read and use the **Statistics** page.

- Mode S and ADS-B in a nutshell: interrogations and replies, all-call and roll-call, the 24-bit address, interrogator codes (II / SI), squitters, and who interrogates around Helsinki (Fintraffic's WAM network and the Mode S radars)
- The messages: the downlink formats, parity and why some addresses cannot be verified; Comm-B and the registers 1,0 … 6,0 (ELS / EHS) with their contents; the ADS-B type codes, versions and the GNSS − baro difference
- The page part by part: **arranging the panels** by dragging them (new in 1.29 and 1.30, with *Reset layout* and the packed Charts view) and **folding** a panel to its title bar (new in 1.34), summary bar, the **system health** dots and panel (including the magnetic declination model, and the **Pi / Server** dot of the computer the page runs on), the windows 1 min … **7 d**, message rate (1 h / 24 h / 7 d), the **data transfer** meter (bytes from the receiver, served to the users and through the network interface — per minute, hour, day and month), downlink formats, **signal strength**, Comm-B registers, ADS-B type codes, **reply cadence** per flight phase, **interrogators** from the all-call replies, the **Radarcape receiver**'s own status (GPS flags, timestamps, GPS module temperature, settings), **range rings**, meteo yield and the Radarcape aircraft list — and how the history is kept over restarts
- **Aircraft as sensors** (new in 1.16): the aircraft types compared as wind sensors — heading offset, direction-dependent heading error, flight-to-flight spread and wind difference from the others
- **More receivers** (from 2 Nov 2026): the receiver row — **All receivers** (every receiver's replies, each once: what the weather uses) and each receiver's own tab; how the cloud server merges them (one time scale, each reply once, late and too-late frames); the *Receivers · merged* panel and a receiver's own panel; a feed dot per receiver; and who sees which receiver — everyone *All receivers*, the owners their own (**yours**), Full view every receiver
- **Radio horizon** (new in 1.18): how far aircraft at lower levels are heard compared with the standard radio horizon, by the hour over 7 days — what ducting is, how the reach is counted, the levels *Normal* / *Extended* / *Ducting*, the marks for surface inversions, and why the reach is far below 1 on an ordinary day
- **A quiet sky is not a fault** (new in 1.37): the Feed dot stays green when no aircraft is in range — the receiver answers and its own aircraft list is nearly empty — instead of warning after 30 seconds and showing a fault after 10 minutes
- **The MLAT tab** (for users with the MLAT right; new in 1.35: an aircraft that reports no speed stays unresolved while the arrival times have a second solution, a creeping unresolved track is not drawn (from 1.36 also when it has a second candidate), the error charts leave out aircraft whose position does not fit, and how good the positions of aircraft without a position are; new in 1.33: a figure of the Map view from the live page; new in 1.32: *no position · says so* for aircraft that report it themselves, the band of the GPS-time chart, the Charts figures in the present arrangement; new in 1.31: the table of positions that do not fit for 24 h and 7 d, with the column *Position moved*; new in 1.28: the new panels of the Charts view — the clock through the period, what became of the replies, whether the stated error is right, positions that do not fit the receivers' timing, which receivers hear a reply together, day by day — and the grid's three choices on the map; new in 1.26 and 1.27: the line in the *Position fixes* window that says when no positions can be made and why, and the clock carried over short gaps; new in 1.19 to 1.25: the map's trails up to 24 hours, the accuracy grid's period, its Traffic window, which can stand over the map or beside it, its two lists *Now* and *Flights* and what the columns mean, the replay of the last 24 hours, Solo, Show Sel Alt and the levels on the QNH): how positions come from the receivers' time stamps with two receivers that have GPS time and one that has not, the two possible positions, what two receivers alone can do; the *Recorder*, *Map* and *Charts* views and the new *GPS time of the receivers* panel
- What you can analyse: the sample rate of the wind data, changes in the ground system, the aircraft fleet, receiver, antenna and data quality, ACAS activity — and the limitations of a passive receiver
- **New in 1.40** (31 Dec 2026), the MLAT tab: the receiver without GPS time on a **GPS-disciplined reference** and its **steady clock** — the level held for up to six hours when no aircraft can set it, *in question*, what a restart costs; the **clock's status line** with its colours; the **info label** of the selected aircraft, line by line; the **Clock chart window** on the map; the Traffic window's Type column and the tags *no ADS-B position* / *position unavailable (TC 0)*; the clock charts with the held share, the longest hold, the level of the steady clock and a mark at each restart of the service


## The GPS pages — Quality, Episodes and Aircraft
file: GPS_User_Guide.pdf
version: 1.9
date: 2026-11-27
pages: 12
open: gps@3, gpsep@5, gpsac@7

GPS interference as the aircraft themselves report it, and how to read the three **GPS** pages (shown to users with the **Full view** right).

- What is measured: the aircraft's own **NACp** and **NIC**, the five degradation signals (NACp, NIC, Freeze, Gap, ADS-B loss), severe looks, **episodes** within 100 NM of EFHK and how they end, the four **spoofing indicators** and *2+*, and what a flight is
- **GPS Quality**: the summary bar and zones, the events chart and the 10-minute view, the FL-band heatmap (days, or weeks over 3 months, 6 months and a year; 3 months also day by day), the live table (with the **TC 0** marker, new in 1.3: the aircraft itself says that it has no position; new in 1.4: its share as a dashed line in the 10-minute view) and the **Steps** view (new in 1.5): the minute at which the degraded share steps down in the morning and up in the evening, day by day, the FL-band analysis and the severity and spoofing panel
- **GPS Episodes**: the window and filters, the map, the list with its chips and *altitude vs distance*; and, for users who also have the **MLAT** right, **false positions on the map** — where a spoofed aircraft said it was and where it was by the station's own fix (27 November 2026, versions 1.6 to 1.9)
- **GPS Aircraft**: one aircraft, a callsign or a type — key figures, the days with the **receivers' coverage**, the calendar and the flights
- **The overview of all traffic**: the Hours and Airline filters, key figures with *today vs the last 7 days*, day by day, **week by week**, **time of day × weekday**, **arrivals and departures** (where GPS came back, still degraded below 1 000 ft; where it was lost), **direction and altitude**, the **kind of degradation**, and the tables by type, airline and aircraft
- How to read it sensibly, and the first results of 9 Oct – 7 Nov 2026 — all figures with real data

## MODE-S Wind on a phone
file: Mobile_User_Guide.pdf
version: 2.05
date: 2026-12-31
pages: 80

How to use the mobile view **`/app`** on a phone: one product at a time, filling the screen, every choice in the ☰ menu.

- Opening `/app`, **Add to Home Screen** on Android and iPhone, the top bar (UTC time, theme Dark / Light / **Auto** following the phone) and the system-health dot
- The menu: view tiles, folding options of each product, tap buttons, switches and the date / hour steppers; **What's new**, **About** and all the **User guides** in the General section (among them the **Meteograms** guide and, from 8 Nov 2026, **The GPS pages**)
- Tap for values, scrolling, portrait and landscape, when each view is updated (and the data the live ILS view uses)
- **Skew-T** (Area now / Area hour), **Time–height** (also the boundary layer and its flight-by-flight headwind, change and shear), the live **ILS approach** (glideslope, traffic, wind barbs, windshear alerts, strips with ATC-style altitudes, the **approach map** with speed vectors, departures and **turbulence (EDR)** on request, ATC labels placed apart with leader lines and the **extended label** on a tap, **All tracked (30 NM)** and the **ATC map style** of the big pages, the **approach history** of the last 3–6 h under the strips, and the optional **WS + EDR** or **WS + ACI chart**, 3–12 h), **EDR · WS · ACI · ST** with **ACI + EDR + WS**, **EDR + WS** and a **boundary-layer chart below** on the same hours (also under the ILS view's chart), the space–time diagram and the **boundary layer** (low-level jet, inversion, and flight by flight: headwind, its change and the shear; also a line in the ILS view) and the list of the period's flights, the **History** of landings and departures (also **Both** in one list, the departures' runway in light blue) with its search and each flight's **headwind profile** chart, the **EDR** chip and *Show: Turbulence*, the **METAR & reports** list (windshear METARs and pilot reports, also on the charts), and the **Statistics** (message rate, downlink formats, meteo yield, range rings and the sections you switch on; with more receivers *All receivers* and, for its owners and Full view, a receiver's own tab marked **yours**), and the **Weather** maps (MEPS, 6 h back to 24 / 48 h ahead, slider and animation, tap for values, the **2.5 km detail** near the airport when zoomed in, **smooth shading** or grid cells, the **2 m temperature** in colours or isotherms, and as **numbers** on their own, the **FMI radar** at the present hour, one **Opacity** for all the coloured layers, the live air traffic with the ATC map and labels, and the extended label on a tap, and the receivers as small triangles), and — for users with the **Full view** right — **GNSS** (degraded GPS now, hour by hour or day by day up to 3 months, the **FL band heatmap**, the live list and the spoofing indicators), with their options
- From 10 Nov 2026: the **hodograph** under the Skew-T, the new Time–height fields (wind direction, turning, Mode S − MEPS, coverage, boundary-layer turbulence), **isentropes, cloud base, the MEPS forecast, the average day** and the runway / weather strips, the new **Calendar** view (weeks at a glance; tap an hour, tap again to open the day) and **Aircraft as sensors** in the Statistics
- **Pilot** (the Pilot right, research only): **Now** — the METAR, the boundary layer (a surface inversion and, from 9 Nov 2026, an **inversion aloft** — up to 10 000 ft from 10 Nov 2026 —, the low-level jet), runways in use, the wind on final (of the runways in use or of runways you choose; at 3, 7 or 13 heights), windshear, turbulence and go-arounds; **Approach** — the headwind on final by runway in ft above the runway, your aircraft class highlighted; **Departure** — the headwind, crosswind and temperature on the climb-out with a climb table and the low-level jet; **Aloft** — winds and temperatures by flight level for your class, the tropopause and the jet; **Icing** — freezing levels and a warm layer above a sub-freezing surface; **Turbulence** — EDR by height and over 6 hours; **GNSS** — degraded GPS as counts; **My flight** — a landing or departure against the flights before it; **Map** — the Weather view's pilot presets; and the full site's **Pilot page** with the same tabs
- **Weather with GFS** (from 5 Nov 2026, where the server has it): *Model* MEPS or NOAA's GFS to 16 days, the 3-hour steps after +120 h, −1d / +1d, the GFS grid
- **Mast** (from 1 Nov 2026): the Kivenlahti mast's lowest 300 m — EFHK now with the mast against MEPS and the aircraft, the tiles, the profile, the boundary layer with the mast's 10-minute steps, the time series and the comparison
- **Meteogram** (from 5 Nov 2026): one place — EFHK, a receiver site or a pinned place (a place tapped on the Weather map; from 1.92 up to eight, each can be named and removed) — over the days from MEPS, GFS (to 16 days) or both: temperature, precipitation, wind, pressure and clouds on one time axis, tap or drag for the values; from 6 Nov 2026 the **typical error** — a band showing how far the forecast has been off at EFHK by the days ahead, and up to which day GFS has been useful; from 7 Nov 2026 the **850 hPa temperature** — the models' line and the value measured by the aircraft near the receiver — and, as options, the **freezing level** (model and measured), **dew point & visibility**, **thunderstorm potential (CAPE)**, the **850 hPa wind**, the **landings' winds** at 1 000 / 2 000 ft, the **METAR** observations and the **sun times** (from 11 Nov 2026 on the long ranges too: on a row of their own, or on two short rows when the days are narrow)
- **MLAT** (the MLAT right, from 19 Nov 2026; new in 1.92: **folding and moving the panels** of the Charts panel with a finger (also in the Statistics view), **Misfit positions** on the map, the line under the map says for how long no positions have come; new in 1.89: *no position, says so*; new in 1.88: the **Charts** panel — the full site's charts of how the positioning does, for 1 h, 24 h or 7 d; new in 1.87: the line under the map that says when no positions can be made and why; new in 1.81 to 1.86: the **map** of the system's own position fixes with radar labels, the **replay** of the last 24 hours, the selected aircraft, the panels **Traffic**, **Fixes** and **Flights** and the MLAT options): in the **Recorder** panel the monitoring view of the recording for MODE-S Wind's own multilateration — recorder and receiver clocks, the clock agreement (measured − expected time difference) for 10 min, 1 h and 24 h, by the minute, by direction, reply type and signal strength — and the order of the menu tiles from 19 Nov 2026
- **New in 2.05** (31 Dec 2026): the **MLAT** view with the clock that is held for hours — RX-02 on a GPS-disciplined reference, the clock's status line in the *Fixes* panel (*Clock: level held 15 min of 6 h*), *steady · holds up to 6 h*, the tags *no ADS-B position* and *position unavailable (TC 0)*, the Charts panel's clock bars with the held share, the longest hold and a mark at each restart of the service, and the level of the steady clock; three new phone screens
- **New in 2.03** (23 Dec 2026, evening): the research banner at the foot of the phone's Pilot view as well; the EDR figures of the *In use · turbulence* card in the colours of the turbulence scale; pictures retaken
- **New in 2.01 and 2.02** (23 Dec 2026, later the same day; 2.02 with the corrected placing of the map's values and the two map pictures retaken): the phone's **Pilot view, Now** in the full page's order and form — METAR, *In use · turbulence* (the EDR and go-arounds moved into it, on both views), Windshear, Wind on final, the short boundary-layer card — and the **approach map under the cards on the phone**; four new phone screens
- **New in 2.00** (23 Dec 2026): on the full site's **Pilot page** the *In use* card in large type with the runway names in boxes, the *Heights* buttons on the row of the runway buttons, **More heights** on the approach map (a wind value at every 200 ft that fits at the zoom; a new figure), the **selected altitude** in the traffic labels, and the research banner at the foot of the page
- **New in 1.98 and 1.99** (22 Dec 2026): on the full site's **Pilot page** the *Now* cards in a new order (METAR, In use, Windshear, Wind on final, Boundary layer — *In use* under the METAR from 1.99), a **short boundary-layer card** in large type, and a **Traffic** button on the approach map — live aircraft with ATC labels, Off by default; both pictures of the page retaken
- **New in 1.97** (21 Dec 2026): the full site's **Pilot page** has an **approach map** beside the cards on a wide window — the wind band, the head / tail and crosswind values and the turbulence on every final in use; two pictures of the page at 1920 × 1080
- **New in 1.95 and 1.96** (21 Dec 2026): the ILS approach view's **Departures** option (was *Departures on the map*) now counts for the whole view — with Hidden also the chart under the view and the boundary layer's flight columns show the landings only; a figure of the two settings (1.95). The option **Crosswind value** adds the crosswind after each value of *Wind on the finals* (`+3 · 15R`), with a figure (1.96)
- **New in 1.93 and 1.94** (19 Dec 2026): **Wind on the finals** in the ILS approach view — the median head- or tailwind of the latest landings as a band on each final, alone in green / amber / red or under the turbulence lines in blue / grey / violet, with the values beside the final and a summary line; the **Flights** option of the *EDR · WS · ACI · ST* view (All / Landings / Departures, in the chart and the list; from 1.94 also in the line under the view's name); the aircraft's **registration** in the read-out of a tapped flight; the **new icon** (the MODE-S Wind badge) and how a phone that already has the app gets it
- What to do when something looks wrong, and a quick reference

## Meteograms
file: Meteogram_User_Guide.pdf
version: 1.06
date: 2026-11-22
pages: 13
open: mg

How to read the **meteograms** of the Weather page and the phone: the model weather of one place over the days, with what was measured next to it.

- Opening a meteogram: the airport, a receiver site or a pinned place (new in 1.05: several pinned places, each can be **renamed** and **removed** — in 1.06 on the phone too), the address `#mg`, the controls; the phone's Meteogram view
- **MEPS** and **GFS** — grids, runs, ranges, *Both*, the past hours and the grid cell
- The panels one by one: **temperature** with the **850 hPa** temperature and the **dew point**, the **freezing level**, **precipitation**, **thunderstorm (CAPE)**, **wind** with barbs, **wind values** in kt or m/s, the **850 hPa wind** and the **landings' winds**, **pressure**, **clouds** with the cloud base / ceiling and visibility, the **sun times** (from 11 Nov 2026 on the long ranges too: on a row of their own, or on two short rows when the days are narrow)
- **What MODE-S Wind measures itself**: the aircraft's 850 hPa temperature and wind and the freezing level, the landings' winds and the METAR
- The values of one hour, the **typical error** band and the forecast-check table — how far the forecast can be trusted, day by day
- **UTC or Finnish time** (from 11 Nov 2026): the *Time* selector and what follows the Finnish clock
- The meteograms **in Finnish** (FIN right), sensible reading, and the terms in English and Finnish
- All figures with real data: the model runs and the forecast check of 6–7 Nov 2026

## Meteogrammit (suomeksi)
file: Meteogram_User_Guide_FI.pdf
version: 1.06
date: 2026-11-22
pages: 13
open: mgfi

The Meteograms guide **in Finnish** — *meteogrammien käyttöopas suomeksi*: the same contents with the Finnish meteogram (FIN right) in the figures. The Weather page's meteogram opens it with **?** for the users with the FIN right.

- Meteogrammin avaaminen ja ohjaimet (uutta 1.05:ssä: useita kiinnitettyjä paikkoja, jotka voi **nimetä** ja **poistaa** — 1.06:ssa myös puhelimessa), MEPS ja GFS, paneelit yksi kerrallaan, tuulen arvot, MODE-S Windin omat mittaukset, yhden tunnin arvot, tyypillinen virhe ja ennustetarkistus, puhelin, **Aika**-valinta (UTC tai Suomen aika, 11.11.2026 alkaen), suomenkielinen meteogrammi, järkevä lukeminen ja termit suomeksi ja englanniksi

## EFHK windshear detection study (study log)
file: EFHK_MODE_S_EHS_Windshear_Detection_Study.pdf
version: 1.13
date: 2026-11-18
pages: 38

The development of the windshear detection as a study log for aviation meteorologists and atmospheric scientists — each change of the method, why it was made and what the stored data showed. Updated whenever the method changes or the database is checked.

- Phase 0: the six browser algorithms (May – 24 October 2026) and why they were abandoned; the move to the Hong Kong Observatory's headwind-ramp method
- Phases 1–5: detection v2/v3 (ramps and the band comparison on the wind vector), the relative rule for weak ramp advisories, the **confirmed / isolated** label, the band comparison by flight phase and the higher limits for turboprop departures — each with its evidence and replay; the new tools (space–time diagram, trial ramps along the climb-out); the first night of the departure trial — a **nocturnal low-level jet**, the climb into it and two departure advisories during its weakening
- **Comparison with the Hong Kong lidar method** (GLYGA): a replay of its 14-kt alert rule over all stored landings, the severity–length (Woodfield) diagram and the alert duration
- **Turbulence (EDR)** from the replies (method, the rejected first version, results against the ACI and the wind, class independence, why the departure series now reach 5 000 ft), the **boundary layer** (low-level jet and surface inversion hour by hour, and how both relate to the windshear flags and the turbulence) and the **validation data** (METAR windshear groups, pilot reports)
- **Phase 7: the ADS-B ground speed and the BDS 6,0 airspeed** in the headwind — timing, temperature, agreement of the two registers, noise and density, the replay of the ramps and whether the extra short ramps are real; detection v8 running in shadow beside v7
- **Phase 8: v8 becomes the detection** (31 October 2026) — receiver message times ahead of the clock found and corrected, the replay of v8 against v7 with the correction, and why v8 was switched on after one day in shadow, with v7 kept beside it
- **Phase 9: two weeks of v8** (4–13 November 2026, version 1.11) — a false alert from an aircraft with jammed GNSS and the **GNSS gate** (unverified levels), the **turboprop climb-outs** (limits by height; no level from the older ATRs' bands after their first turn, with the test that kept a real advisory of a frontal passage), and the **second airspeed register** that 38 % of the landings had not used
- **Phase 10: a real change of 10 kt for an advisory, and a stricter *confirmed*** (15 November 2026) — two gusty days, the neighbouring landings tested against chance (a small short ramp is seen by the next aircraft 1.7 times as often as chance, a larger one three times), the two new rules and their replay over all stored landings (103 → 64 with a level)
- **The first windshear group in a METAR** (16 November 2026, version 1.12) — *WS R15* in two METARs, against the landings of that hour (no level, losses of 4–7 kt) and of the two louder periods of the day before (9 of 23 and 5 of 34 landings flagged, no group): what the receivers and an observer at the airport can and cannot see, and how further cases will be tabulated
- **An outside reference** (18 November 2026, version 1.13) — the accuracy of Mode S winds near the ground in the European UFO project (EHS winds against a lidar: bias 1.8, scatter 2.5 m/s; the detection here uses airspeed minus ground speed along the track, which needs no heading), the same numbers for MODE-S Wind against the Kivenlahti mast, and published targets for a glide-path wind product
- The dated log of the database checks (to 17 November 2026: a wind shift, a frontal passage, gusty days, a third receiver), the results with the current rules (first, then the earlier states), the current parameters, the limits (gusts and shear, no independent reference yet) and the next steps (the convective season, validation, showers)

## Mode S and the Kivenlahti mast (study log)
file: EFHK_Mode_S_Mast_Wind_Study.pdf
version: 1.4
date: 2026-11-22
pages: 17

The aircraft's winds and temperatures in the lowest 300 m against the FMI's 327-m weather mast at Kivenlahti, Espoo (24 km south-west of the airport), with the MEPS model and the Jokioinen radiosonde — a study log for aviation meteorologists and atmospheric scientists, updated as the data grow.

- The mast and how it is matched with the Mode S boundary layer, MEPS and the soundings (at the same height above the ground)
- **Temperature** level by level: Mode S within 0.1 K of the mast at 217–297 m, colder below 200 m; MEPS within 0.12 K
- **Stability and inversions**: the aircraft's T(297 m) − METAR against the mast's T(297 m) − T(2 m) (r 0.83), the shallow evening and night inversions the aircraft do not see, and the case of 29 October 2026 — with MEPS too warm near the ground
- **Wind**: speeds that follow the mast closely, direction differences at the mast's 217 and 327 m shared by all three other sources, the speed profile and the low-level jet
- **Mast data quality** (version 1.1): the wind differences by wind sector — the mast's 217-m and 327-m directions off by a nearly constant +16° / −8° (a sensor alignment, not the flow; a 30° turn between them where the aircraft see 6°), its 92-m speed low in south-westerly winds; temperatures without a fault
- **Update to 4 November 2026** (version 1.2, 237 hours): the tables for the whole period; the direction offsets unchanged in the new north-westerly and northerly winds, the 92-m speed loss confined to the south-west; the strong surface inversion of 3–4 November ahead of a front (up to 5 K), seen by the aircraft from 04 UTC and with MEPS 2.8 K too warm at 26 m
- **Update to 22 November 2026** (versions 1.3 and 1.4, 661 hours; in 1.4 the pages' inversion flag uses the rule the scores favour): four weeks of tables; the direction offsets constant week by week and in every wind sector, now marked on the pages and corrected in the comparison; the 92-m level by wind direction; the aircraft's cold difference below 200 m split by landings and departures, runway and type; inversion criteria scored against the mast; 8 November, when the same inversion lay 300 m lower at the coast
- What the mast adds, the dated log of the checks (the latest of 22 November 2026), limits and next steps

## Own multilateration from Mode S replies (study log)
file: MODE_S_Own_Multilateration_Study.pdf
version: 1.15
date: 2026-12-31
pages: 46

How a small network of receivers learns to locate aircraft by itself, from the tiny differences in the time at which the receivers hear the same Mode S reply — a study log that explains each step as it is taken, for readers who know Mode S and ADS-B from the receiving side. The positions are for study only; the map and charts of the *MLAT* tab are for users with the MLAT right.

- **The principle**: one reply, several arrival times; lines of equal time difference; how many receivers give what; what limits the accuracy (clocks, antenna positions, cables, the air, reflections, geometry)
- **The pair recorder** (18 November 2026): every reply heard by two receivers with GPS time, how the expected time difference is computed, the test with simulated receivers and the first half hour of data
- **The first data check** (19 November 2026): replies without positions at night, how well the clocks agree, the receiver without GPS time, the first positions and the parallel runways from one time difference
- **How two receivers with GPS time and one without can locate an aircraft**: aircraft that broadcast a good position set the third receiver's counter, reply by reply; then any aircraft can be located, also one that sends no position. The two possible positions and how the aircraft's own motion picks one; the result on six hours
- **What two receivers alone can do**: one time difference, with the altitude on the glide path and the track, is enough to record a landing without a position and to tell the parallel runways apart
- **Calibrating the receivers from the traffic**: positions that lay too far out, one fit for all the possible causes, an antenna with a blocked side that behaves as if it stood elsewhere, strong replies stamped early, and why a receiver's own GPS position is not a survey
- **The second day**: the antenna sites surveyed again; the calibration checked on a morning it had not seen (positions that lay up to 350 m too far out are now within 8 m at every distance); why the positions stopped for minutes in thin traffic, and the clock line from one reference aircraft that fills a third of those gaps
- **The tuning round** (new in 1.12): how good are the positions of aircraft that send no position? Measured by hiding the positions of some aircraft from the calculation — for an aircraft that reports neither position nor speed, one in eight of the positions shown as certain was more than 3 km wrong; why (the other possible place had been left out), what was changed, what it costs, and a replay that lacked one of the system's inputs
- **A month on, and the receiver that moved indoors** (new in 1.14): the engine three weeks after the last change, and RX-02 (an AirSpy R2 on a Raspberry Pi) before and after its move from an outdoor enclosure to a room — its clock rate against GPS time went from −135 to +63 parts per billion, outdoors it followed the temperature (15 ns/s over a day in the median, up to 69), indoors it is half as restless and creeps 1.3 ns/s a day; what that changes for the positions (practically nothing: the clock is fitted again every few seconds) and what it means for the planned GPS-disciplined oscillator
- **A GPS-disciplined reference for the third receiver, and a clock that is held** (new in 1.15): RX-02's sample clock on a GPS-disciplined 10 MHz oscillator from 29 Dec 2026 — the first night in the raw time stamps, why a steady clock alone gained nothing, the level that is now held for up to six hours, a false alarm from replies heard late at the edge of reception and the rule of a level *in question*, and the first whole night: no position attempt lost for want of a clock
- **The first night after the changes** (new in 1.13): the corrected calculation checked on the server's own stored tracks and against a replay of the same recorded hours — creeping tracks shown as certain 957 → 1, the price as measured; and the creeping tracks that were left, all with a second candidate: wrong 200 times for each time right, and now left out as well
- **The fifth day: lost in the turns** (new in 1.10; the limits drawn in afterwards in 1.11): why an aircraft often vanished from the map in a sharp turn near the airport — a motion check that compared an average over many seconds with the report of the moment, its correction and the replay before and after — and the part that is reception
- **The aircraft say it themselves** (new in 1.9): an aircraft that has lost its satellite position goes on sending position messages with type code 0, "no position" — nine in ten missing positions in the recording come with them; shown in the Traffic lists and the Charts view, and as a marker on the GPS pages
- **The fourth day** (new in 1.8): the first full day of the changed engine, which was a day of long GNSS interference — seven in ten aircraft heard by all three receivers sent no position and most of them were located; every broadcast position checked over five days of recordings (positions that stood still far from the aircraft, and one false position measured with our own fixes); our own wrong positions found by the same check
- **The third day** (new in 1.6; 1.7: where the message stands and when it shows): what GNSS interference does to the positions — the receiver without GPS time loses the aircraft that set its clock; whether its counter jumps, how long its clock can be carried (about three minutes), and why the position quality an aircraft reports is not the error of its position (checked against the two GPS-timed receivers); the carried clock and the checked references, with a first version that tested itself against its own input
- **The afternoon of the second day** (new in 1.5): the error stated with each position checked against the aircraft's own positions and given a floor; why the tracker could hold the wrong one of two possible positions and show it as good, and the tracker that now doubts such a track and follows each one with a filter (positions shown as good but more than 3 km off: 1.1 → 0.15 %); the map's traffic window and replay
- What others have published (three readings, 24 references), the plan and its state, open questions, a dated diary and the terms

## EDR explained — turbulence intensity
file: EDR_Explained.pdf
version: 1.4
date: 2026-11-23
pages: 16
open: edr

The eddy dissipation rate (EDR), the ICAO measure of turbulence, for aviation meteorologists and atmospheric scientists — with a first section in plain words for everyone. Updated whenever the MODE-S Wind calculation changes.

- **EDR in plain words**: what turbulence and EDR are, and the ICAO scale (light 0.10, moderate 0.20, severe 0.45)
- **The physics**: Kolmogorov's cascade and inertial subrange, the structure function, why EDR describes the air and not the aircraft, mean and peak
- **History and use in aviation**: from pilot reports and gust loads to MacCready, the NCAR in-situ algorithms and the ICAO standard (2001; the limits of Amendment 79, 2020, and PANS-MET), WAFS and GTG forecasts in EDR
- **Hong Kong International Airport**: the Hong Kong Observatory's anemometer, lidar and flight-data EDR and ADS-B turbulence detection
- **The MODE-S Wind method**: EDR from the headwind TAS − GS of the Mode S replies on final approach and climb-out (straight 2-km pieces, the 100–200 m structure function, the noise floor of the 2-kt rounding), its parameters (method v2 from 31 October 2026: repeated and out-of-order reply times dropped) and the scale problem
- **The wider pairs** (23 November 2026, version 1.4, method v3): why a quarter of the flights had no value — the two radars' replies falling almost together — and how such a flight now uses reply pairs 200–400 m apart, calibrated against the 100–200 m pairs and tested on the flights that have both
- **Results at Helsinki-Vantaa** 9–30 October 2026: distribution, surface wind and height, class independence, the daily agreement with the ACI, departures; where EDR is shown (also the Windshear map and one flight's headwind profile); limitations, calibration (the first pilot reports) and the version history
- **Three checks of the method** (18 November 2026, version 1.3): how accurate Mode S winds are near the ground (the UFO project's comparison with lidars, and MODE-S Wind against the Kivenlahti mast), what the outer scale of the turbulence costs at the 100–200 m separation used (about 10 %, from simulated turbulence), and the EDR expected from the surface wind (same order of magnitude; measured 1.0–1.5 times the expected value in winds of 10 kt and more)

## Data-Driven Development (D-D-D) — method note
file: Data_Driven_Development_DDD.pdf
version: 1.0
date: 2026-11-04
pages: 1

How MODE-S Wind is developed: a simple loop in which the stored data decide what the code should do next — one page for software developers, engineers and scientists.

- **The loop**: collect the raw data and keep it, check it regularly, analyse it against independent references, correct the code only when the data say so, replay all stored data through the new version, and record the result
- **Seven cycles** of October–November 2026 with their numbers — among them two where the data said *not* to change the code — and one cycle in a day (the GNSS gate of 4 November 2026)
- What makes it work, and its limits

## Windshear detection v1 — retired algorithms (legacy)
file: Windshear_Algorithms_v1_Legacy.pdf
version: 1.0
date: 2026-10-24
pages: 8

The six browser algorithms of the **Windshear** page used May – 24 October 2026 (Pair, Gradient, Energy, Rate, Baseline, Kinematic), kept for reference after their retirement.

- Why they were retired: a replay of 3 084 landings showed that they mostly flagged the normal change of the wind with height
- A short summary of how they worked, and the README text of 23 October 2026
- What replaced them: detection v2, one server-side headwind-ramp detector with a windshear report for every landing
