# User guides

The user guides listed in the **User guides** tab of the What's new window
(web/whats_new.py). Each guide: a `## title` heading, then `key: value` lines —
`file` (PDF in this folder; only these files are served, at /doc/<file>),
`version`, `date` (YYYY-MM-DD), `pages`, `open` (the pages whose **?** button
opens this guide: live and skewt (the Skew-T panels), sounding, windmap, windshear, stats, mg (the Weather page's meteogram), mgfi (the same for the users with the FIN right) and gps / gpsep / gpsac (the GPS Quality, Episodes and Aircraft pages); `windmap@30` opens it at PDF page 30)
— then a blank line and the description (bullets, **bold**, `code`).

Keep each description short: one or two sentences on what the guide gives, at most six short bullets
on what is in it, and one **New in x.y** line for the latest version only. The documents hold the detail,
and CHANGELOG.md the history of the versions.

## The receiving station (brochure)
file: MODE_S_Wind_Receiving_Station_Poster_OH2GAX.pdf
version: 1.5
date: 2026-11-10
pages: 2

A two-page brochure of MODE-S Wind and its receiving station, for handing to interested people.

- **Front**: airliners as weather sensors — how it works, what the aircraft measure and how well it agrees with the radiosonde and the MEPS model
- **Back**: windshear and turbulence for every landing and departure, the phone view `/app` with a QR code, and the pages in the browser

## The receiving station (A4 overview)
file: MODE_S_Wind_Receiving_Station_OH2GAX.pdf
version: 1.20
date: 2026-11-22
pages: 10

A ten-page overview of the station behind MODE-S Wind, poster style, for printing or showing to others.

- The hardware and the signal chain from the transponder to the browser, what the aircraft send, and how replies become weather
- Windshear detection, turbulence and the boundary layer, and the ATC-style map
- One system on two sites, the phone view, several receivers merged into one weather, and the mobile **MODE-S Wind Tactical** station

## MODE-S Wind Tactical (brochure)
file: MODE-S_Wind_Tactical_Brochure_Green_11_2026.pdf
version: 1.1
date: 2026-11-08
pages: 1

A one-page brochure of **MODE-S Wind Tactical**, the deployable receiving station on a tripod, fed over 4G.

- What it is, how it is set up in three steps, why, and what is inside

## MODE-S Wind Tactical — first off-grid field test
file: MODE-S_Wind_Tactical_First_Outdoor_Test_08112026.pdf
version: 1.0
date: 2026-11-08
pages: 3

A three-page report of the first off-grid test on 8 November 2026: the station set up in a forest clearing and run from a portable battery.

- From the car boot to live data in 8 minutes, about 10 W of power, what it received, and what comes next

## Reading the Atmosphere Profile (Skew-T)
file: SkewT_User_Guide.pdf
version: 4.9
date: 2026-10-29
pages: 21
open: live, skewt

How to read the Skew-T diagram of the **Live Map** and the **Sounding page**: what the lines and the wind barbs mean, where the values come from and how reliable they are.

- The diagram element by element, the data-quality badge, smoothing and a selected aircraft
- The **Airport** low-level profile with the low-level jet and the surface inversion
- The **Analysis** button: tropopause, freezing level, jet streams, inversions, stability, cloud base and CAPE
- The comparison profiles: the radiosonde, the MEPS model and the trial RH strip

## The Sounding and Wind Map pages
file: Sounding_Page_User_Guide.pdf
version: 3.19
date: 2026-12-29
pages: 64
open: sounding, windmap@50

All views of the **Sounding page** and the **Wind Map** page, with the physics behind them and worked examples.

- The **Area** and **Flight** profiles, the Indices panel, the hodograph and the level table
- The **Time–height section**: its fields, the boundary layer, the MEPS forecast and the average day
- **Sonde check**, **MEPS check** and **Mast**: the aircraft against the radiosonde, the model and the Kivenlahti mast
- **Calendar** and **Climate**: the last weeks hour by hour, and what is normal at the station
- The **Wind Map**: cells, isotachs and streamlines, the jet stream, height contours, the cross-section and the compare modes
- **New in 3.19**: a day, or a span of days, picked on the Climate year panel and drawn against the normal

## Windshear detection and the Windshear page
file: Windshear_User_Guide.pdf
version: 2.65
date: 2026-12-29
pages: 39
open: windshear

How MODE-S Wind finds low-level windshear from the aircraft's own Mode S replies, the science behind it and how to read the **Windshear** page.

- The method: headwind ramps, the F-factor and the comparison with the other landings and departures; the alert levels **ADV / WSA / MBA** and the alert message
- The page: the map with its traffic, labels and Settings, the ILS profile, the alert log, the Approach History and the chart views (ACI, WS, EDR, ST) for the last hours or any stored day
- **Wind on the finals**: head- or tailwind, crosswind and more heights along each final
- **Turbulence (EDR)** and **the boundary layer** (low-level jet, surface inversion) of every landing and departure
- METAR windshear groups and pilot reports, landings without a position, cases, first results and limitations
- **New in 2.62 to 2.65**: the runway in use along the top of every chart, the short map bar with its Settings window, and Wind TW with values at three heights

## Mode S & ADS-B and the Statistics page
file: Statistics_User_Guide.pdf
version: 1.41
date: 2027-01-01
pages: 31
open: stats

What the receiver hears from the aircraft, and how to read and use the **Statistics** page.

- Mode S and ADS-B in a nutshell: interrogations and replies, the message types and the Comm-B registers
- The page part by part: system health, message rates, data transfer, signal strength, reply cadence, interrogators, range rings and the Radarcape's own status — and arranging and folding the panels
- **Aircraft as sensors**, **More receivers** and the **Radio horizon** (ducting)
- **The MLAT tab** (MLAT right): the map of the system's own position fixes with its Traffic window and replay, the Charts view and the recorder
- What you can analyse, and the limits of a passive receiver
- **New in 1.40 and 1.41**: the clock that is held for hours — the clock's status line, the info label of the selected aircraft, the Clock chart window and the restart marks on the clock charts; a quiet sky is not a fault for RX-02 either

## The GPS pages — Quality, Episodes and Aircraft
file: GPS_User_Guide.pdf
version: 1.9
date: 2026-11-27
pages: 12
open: gps@3, gpsep@5, gpsac@7

GPS interference as the aircraft themselves report it, and how to read the three **GPS** pages (for users with the **Full view** right).

- What is measured: NACp and NIC, the degradation signals, episodes and the spoofing indicators
- **GPS Quality**: zones, the events chart, the heatmap, the live table and the Steps view
- **GPS Episodes**: the map, the list and its filters; false positions on the map (with the MLAT right)
- **GPS Aircraft**: one aircraft, a callsign or a type, and the overview of all traffic
- How to read it sensibly, and the first results

## MODE-S Wind on a phone
file: Mobile_User_Guide.pdf
version: 2.05
date: 2026-12-31
pages: 80

How to use the mobile view **`/app`** on a phone: one product at a time, filling the screen, every choice in the ☰ menu.

- Getting started: opening `/app`, **Add to Home Screen**, the top bar, the menu and its options
- The weather views: **Skew-T**, **Time–height**, **Calendar**, **Weather** (MEPS and GFS), **Meteogram** and **Mast**
- The airport views: the live **ILS approach** with its approach map, **EDR · WS · ACI · ST**, the boundary layer, the **History** of landings and departures, and METAR & reports
- **Statistics**, and for users with the right **Pilot** (research only) and **MLAT**
- What to do when something looks wrong, and a quick reference
- **New in 2.05**: the MLAT view's clock that is held for hours — the status line in the *Fixes* panel and the clock charts with the restart marks

## Meteograms
file: Meteogram_User_Guide.pdf
version: 1.06
date: 2026-11-22
pages: 13
open: mg

How to read the **meteograms** of the Weather page and the phone: the model weather of one place over the days, with what was measured beside it.

- Opening a meteogram: the airport, a receiver site or a pinned place; **MEPS**, **GFS** or both
- The panels one by one: temperature, precipitation, wind, pressure, clouds and the options
- What MODE-S Wind measures itself, the **typical error** band and how far the forecast can be trusted
- UTC or Finnish time, and the meteograms in Finnish (FIN right)

## Meteogrammit (suomeksi)
file: Meteogram_User_Guide_FI.pdf
version: 1.06
date: 2026-11-22
pages: 13
open: mgfi

The Meteograms guide **in Finnish** — *meteogrammien käyttöopas suomeksi* — with the Finnish meteogram (FIN right) in the figures.

- Meteogrammin avaaminen, MEPS ja GFS, paneelit yksi kerrallaan, MODE-S Windin omat mittaukset, tyypillinen virhe ja termit suomeksi ja englanniksi

## EFHK windshear detection study (study log)
file: EFHK_MODE_S_EHS_Windshear_Detection_Study.pdf
version: 1.13
date: 2026-11-18
pages: 38

The development of the windshear detection as a study log for aviation meteorologists and atmospheric scientists: each change of the method, why it was made and what the stored data showed.

- From the six browser algorithms to the headwind-ramp method, phase by phase to **detection v8**, each with its evidence and replay
- The comparison with the Hong Kong lidar method, turbulence (EDR), the boundary layer and the validation data
- The GNSS gate, turboprop climb-outs, the rules for an advisory and for *confirmed*, and the first windshear group in a METAR
- The dated log of the database checks, the current parameters, limits and next steps

## Mode S and the Kivenlahti mast (study log)
file: EFHK_Mode_S_Mast_Wind_Study.pdf
version: 1.4
date: 2026-11-22
pages: 17

The aircraft's winds and temperatures in the lowest 300 m against the FMI's 327-m weather mast at Kivenlahti, with the MEPS model and the Jokioinen radiosonde — a study log for aviation meteorologists and atmospheric scientists.

- How the mast is matched with the aircraft, the model and the soundings
- **Temperature**, **stability and inversions**, and **wind**, level by level
- The mast's own data quality: direction offsets at two levels and a low speed at one
- The updates to 22 November 2026, limits and next steps

## Own multilateration from Mode S replies (study log)
file: MODE_S_Own_Multilateration_Study.pdf
version: 1.15
date: 2026-12-31
pages: 46

How a small network of receivers learns to locate aircraft by itself, from the tiny differences in the time at which they hear the same Mode S reply — a study log that explains each step as it is taken. The positions are for study only; the *MLAT* tab is for users with the MLAT right.

- **The principle** and what limits the accuracy; the pair recorder and the first data
- How two receivers with GPS time and one without can locate an aircraft, and what two receivers alone can do
- Calibrating the receivers from the traffic; the tracker, the stated error and the tuning rounds, day by day
- What GNSS interference does to the positions, and aircraft that report *no position* themselves
- What others have published, the plan, open questions, a diary and the terms
- **New in 1.15**: the third receiver on a GPS-disciplined reference, and a clock that is held for up to six hours

## EDR explained — turbulence intensity
file: EDR_Explained.pdf
version: 1.4
date: 2026-11-23
pages: 16
open: edr

The eddy dissipation rate (EDR), the ICAO measure of turbulence, for aviation meteorologists and atmospheric scientists — with a first section in plain words for everyone.

- EDR in plain words and the ICAO scale, the physics, and its history and use in aviation
- **The MODE-S Wind method**: EDR from the headwind of the Mode S replies on final approach and climb-out, its parameters and the checks made of it
- Results at Helsinki-Vantaa, where EDR is shown, limitations and the version history

## Data-Driven Development (D-D-D) — method note
file: Data_Driven_Development_DDD.pdf
version: 1.0
date: 2026-11-04
pages: 1

How MODE-S Wind is developed: a loop in which the stored data decide what the code should do next — one page for software developers, engineers and scientists.

- The loop, seven cycles of October–November 2026 with their numbers, what makes it work and its limits

## Windshear detection v1 — retired algorithms (legacy)
file: Windshear_Algorithms_v1_Legacy.pdf
version: 1.0
date: 2026-10-24
pages: 8

The six browser algorithms of the **Windshear** page used May – 24 October 2026, kept for reference after their retirement.

- Why they were retired, how they worked, and what replaced them
