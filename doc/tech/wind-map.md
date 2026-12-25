# MODE-S Wind — Wind Map  `/windmap`

*Part of the MODE-S Wind technical documentation — The Wind Map page. Back to the [README](../../README.md); the other parts are listed [there](../../README.md#documentation).*

---

### Wind Map  `/windmap`

User guide with screenshots and examples (Section 10 of the Sounding page guide): [`doc/Sounding_Page_User_Guide.pdf`](../Sounding_Page_User_Guide.pdf).

A gridded horizontal wind and temperature map built from the observations stored in the database: one wind barb per grid cell, averaged over the aircraft that crossed the cell in the chosen level band and period. It shows the horizontal structure that the area profile (one column within 150 km) averages away — where the jet core lies, how the wind changes across the region, and with **ΔT** the warm and cold air masses and frontal zones.

#### Controls

| Control | Options | Description |
|---------|---------|-------------|
| FL | 1 000 ft – 4 000 ft, FL050 – FL450 | Centre altitude. Low-altitude options (1 000–4 000 ft) are MSL altitudes (QNH corrected, see below); FL050 and above are flight levels |
| ± | 500 / 1 000 / 2 000 / 3 000 ft | Altitude band around the chosen level |
| Period | Last 1 h / 3 h / 6 h / 12 h / 24 h / Custom | Time window. **Custom** shows date+time pickers for any historical period in the database |
| Cell | 25 / 50 / 100 km | Square grid cells (the east–west size is scaled with latitude, so a cell is as wide as it is tall) |
| Min | 1 / 2 / 3 a/c | Show only cells with at least this many different aircraft |
| ΔT | tick box | Colour the cells by their temperature difference from the mean of the whole layer (see below) |
| GNSS ok only | tick box | Leave out the observations of aircraft while their GPS position was degraded (see *Positions* below) |
| Auto | tick box | Reload every 2 minutes (Last … periods), and at once when the page becomes visible again |
| Load | — | Runs the query (also Enter in the control strip). The page loads the map at once when opened |
| Isotachs | tick box | Lines of equal wind speed and the strongest analysed wind (see *Analysis* below) |
| Streamlines | tick box | Streamlines through the smoothed wind field |
| Isotherms | tick box | Lines of equal temperature at the level (dotted red, every 1 K, 2 K when the range exceeds 8 K) from the same smoothed field, with the band's temperatures moved to its centre |
| Heights | tick box | Experimental: height contours of the pressure surface and the geostrophic wind of the area (see *Heights* below) |
| Jet, ≥ 80 / 60 kt, Depth | tick box, speed, tick box | The jet-stream symbol of aviation charts along the axis of strongest wind; Depth also loads FL250–FL410 for its vertical extent (see *Jet stream* below) |
| Sonde | tick box | The Jokioinen radiosonde at the chosen level (see below) |
| MEPS | tick box (off by default) | The MEPS weather model at the level, averaged into the same cells: teal barbs (see *MEPS model at the level* below) |
| Compare | Off / Change since previous period / Other level (thermal wind) + level / Mode S − MEPS model | Purple arrows and cell tints comparing with the previous period of the same length, with another level, or with the MEPS model (see below) |
| ✎ Section | button | Vertical cross-section along a line: click A and B on the map (see *Cross-section* below) |
| ▶ and slider | 0 … −23 h | Moves the period back in whole hours from the chosen end (the label shows the new end); ▶ animates the last 24 hours, ■ stops (one frame about every second). On the first slider move or ▶ all 24 frames are loaded at once and kept in the browser, so dragging the slider and the animation show them without waiting; a thin strip under the slider marks the frames already loaded (the ones needed next are loaded first). With a *Last …* period 0 is *now* and the earlier positions end on whole hours (−1 = the last full hour), so the loaded frames stay valid while the clock runs; a changed setting or **Load** loads them again |

The settings (including a custom period) are remembered in the browser, and so is the map view: the map opens with the centre and zoom it was left at (`ms_windMapView`), and the **⌂** button under the zoom buttons goes back to the receiver at zoom 7, the first-visit view (from 2026-10-28, `static/js/windmap.js`). The status line (with the ΔT and Compare legends) floats over the bottom left of the map, so the control strips keep their height while it changes. It shows the number of aircraft and observations used, the cells shown, the positions removed, the period, the mean temperature of the layer with the lapse rate used, and for low layers the QNH used with its source.

#### Averaging and reliability

Within a cell, each aircraft's observations are averaged first (wind as U/V components, so 350° and 010° give 000°), then the aircraft means are averaged — one aircraft with 30 stored replies counts as much as one with 3. The barb's **opacity** shows how many different aircraft are behind it: faint = 1, medium = 2, full = 3 or more (a single airframe's error, e.g. a heading or temperature bias, is not averaged out in the faint ones). The popup gives the aircraft and observation counts, the **spread between aircraft** (vector RMS difference of the wind, SD of the temperature) and how many of the aircraft had degraded GNSS.

How many aircraft to expect (50 km cells, ±2 000 ft, October 2026, medians): at FL350 about 50 cells with data in 3 h, of which about 25 with ≥ 3 aircraft (17 at night), about 10 in 1 h; at FL150–250 about 9 such cells in 3 h (3–5 at night), mostly within about 100 km of Helsinki; at FL050 and below only the 3–4 cells around the airport — for the lowest levels the airport low-level profile of the Live Map is the better tool.

#### Wind barbs

Each cell is represented by a standard meteorological wind barb at the cell centre:

- **Staff** — points FROM the direction the wind is coming from (meteorological convention)
- **Pennant** — filled triangle = 50 kt
- **Full barb** — line = 10 kt
- **Half barb** — short line = 5 kt
- **Calm** — open circle when averaged speed rounds to 0 kt

**Colour** indicates averaged wind speed: green < 15 kt, blue 15–30 kt, amber 30–50 kt, red > 50 kt (darker shades in the Light theme). When the cells are wide enough on screen, a two-line label next to the barb shows `direction° speed kt` and `temperature° N ac` (number of aircraft); zoom in to see the labels at small cell sizes. Hovering shows a compact tooltip, clicking opens the popup. The map style follows the page's Light / Dark button.

#### Temperature and ΔT

A ± band of 2 000 ft spans about 8 K of normal cooling with height, more than the horizontal differences. Each temperature is therefore moved to the band centre with the lapse rate fitted to all temperatures of the band and period (least squares, limited to −3.5 … +1.5 K per 1 000 ft; an inversion inside the band gives a positive value; about −2 K / 1 000 ft when there are too few points). The labels and popups show these level temperatures. **ΔT** is the cell temperature minus the mean of all cells of the layer (weighted by aircraft): blue cells are colder, red cells warmer, full colour at ±3 K, fainter with fewer aircraft. Differences of 1 K or less are within the Mach/TAS temperature noise of single aircraft; look for coherent areas of several cells.

#### Positions

Under GNSS interference an aircraft's broadcast position can freeze (the last fix is repeated while the aircraft moves on) or jump to a false (spoofed) place — e.g. a fixed point about 60 km east-north-east of St Petersburg and its decoding twin over the Sea of Åland. The wind itself (BDS 5,0 / 6,0) is not affected, but it would be drawn in the wrong cell. Always removed: **frozen** positions (the same position as the aircraft's previous stored row ≥ 10 s earlier while moving) and **jumps** (each aircraft's rows are split where a step is impossible — more than 3 NM + 800 kt × time — and only its largest consistent part is kept). With **GNSS ok only** also every observation inside a GPS degradation episode of the aircraft (the GPS Episodes table, + 120 s) is left out. That is off by default: at cruise levels about two thirds of the observations fall inside an episode (the Gulf of Finland traffic), while most of those positions still move normally (inertial / hybrid navigation).

#### Analysis: isotachs and streamlines

For these layers the cell winds are smoothed onto a regular grid of points half a cell apart (a Barnes-type weighted average with a Gaussian weight of one cell length, each cell weighted by its number of aircraft, up to 10). A grid point is analysed only when a cell centre lies within ¾ of a cell, so the field is drawn only where there are data — never extrapolated over empty areas. **Isotachs** are dashed yellow lines every 10 kt (20 kt when the speeds span more than 60 kt) with their values; **▲ max** marks the strongest analysed wind (it may lie at the edge of the data, so it is not necessarily the jet core). **Streamlines** are traced through the smoothed field with a small arrow showing the flow direction. Both follow the **Min** aircraft filter. The isotachs show where the wind strengthens — a jet stream at cruise levels, or the narrow speed maximum of a low-level jet — and the streamlines its curvature (troughs, ridges, confluence).

#### Heights and geostrophic wind (experimental)

With **Heights**, each cell also gets the height of the pressure surface from the aircraft's GNSS − baro difference (the [GNSS height](architecture.md#gnss-height-gnss--baro-difference) calibration, NACp ≥ 8, outside GPS degradation episodes, moved to the band centre with the band's temperature; median of the cell's aircraft, in the popup with its D-value). The heights are smoothed like the winds and drawn as teal **height contours** (metres above mean sea level, every 5, 10 or 20 m depending on the range), only near cells with heights. The wind blows along the contours with the lower heights on its left, faster where they are closer together.

A plane fitted to all aircraft heights of the band (one point per aircraft and cell, outliers beyond 3 × the RMS — at least 20 m — left out; at least 6 points spread over 30 km in both directions) gives the **geostrophic wind** of the area, Vg = (g / f) × the slope: a dashed teal arrow **Vg** at the centre of the points, next to the mean measured wind of the same aircraft (**V**, grey); the hover and the status line give both, the slope (m / 100 km), the ageostrophic difference and the residual. In a high the real wind is somewhat stronger than the geostrophic and in a low weaker (curved flow), and the difference also shows the acceleration into and out of jet streams. First test (20–21 Oct 2026, a weak high): at FL250–FL350 within about 10–20° and 2–10 kt of the measured winds, poorer at FL180 and below (traffic clustered near Helsinki). To be tuned with more data — especially in stronger flow.

#### Jet stream

With **Jet**, the jet stream is drawn like on aviation significant-weather (SIGWX) charts: a thick line along its **axis**, an **arrowhead** at the downstream end, **barb flags** on the line at the maximum (pennant 50 kt, flag 10 kt, half flag 5 kt) with the level and speed (e.g. `FL350 107 kt`), and double **change bars** across the line where the speed has dropped by 20 kt, 40 kt … from the maximum. The axis is found in the smoothed wind field (the same analysis as the isotachs): the mean direction of the points with at least the chosen speed (**≥ 80 kt** as on aviation charts, or **≥ 60 kt** for weaker jets) defines the flow; the field is cut into sections across the flow two grid steps (one cell) apart, and in each section the strongest point lies on the axis. The sections with at least the chosen speed around the overall maximum form the jet (a single empty section is bridged); the axis position is smoothed over three sections.

The line is **solid** where the speed falls off on both sides of the axis inside the data — the axis is really seen — and **dashed** where the strongest wind of the section lies at the edge of the data, so the real axis is probably beyond what the receiver sees; the label then adds `↑ stronger beyond?`. At cruise levels the data reach about 250–300 km from Helsinki, and a jet is often wider than that: in the 16–18 Oct 2026 jet (85–114 kt) the maximum lay at the edge of the data in almost every 3-hour period, so the direction, speed and passage of the jet are right but the axis position is often uncertain.

With **Depth**, FL250, FL290, FL330, FL370 and FL410 (±2 000 ft, same period and cells) are loaded as well, and the label adds the levels where the wind at the jet maximum is at least the chosen speed, as on the charts: `330/410` = from about FL330 to FL410 (the levels next to each other around the shown one; slower to load). The hover gives all of it with the speeds per level.

#### Cross-section along a line

**✎ Section** turns the map into drawing mode: click the start point **A** and the end point **B** (Esc cancels). A panel at the bottom of the map then shows a vertical cross-section along the line for the map's period: all observations within one cell size of the line (e.g. ±50 km with 50 km cells), at all levels, binned every half cell along the line and into the time–height altitude layers (1 000 ft up to 10 000 ft, 2 000 ft above; pressure altitude on a square-root scale, ISA pressure on the right), each aircraft averaged first, with the same position checks as the map (`/api/windmap/xsection`). The colour field: **temperature anomaly** (minus the layer's mean along the section, full at ±4 K — fronts slope through it), **wind speed**, **wind across the section** (red blowing from the left to the right when looking from A to B, blue the opposite, full at ±60 kt — a jet across the line is a red or blue core) or **height of the pressure surface** (D-value from the GNSS heights). Wind barbs, the 0 / −10 / −20 °C isotherms; faint cells rest on one aircraft; hover for the values. The section is reloaded with the map when the period changes; × closes it. Low levels have data only near the airport.

#### Radiosonde at the level

With **Sonde**, the newest Jokioinen sounding launched before the end of the period (at most 24 h old) is shown at its launch site as a pink barb with a square dot (the Skew-T sonde colour), interpolated in log-pressure to the level's ISA pressure (the band centre in pressure altitude). The label gives the launch hour, the speed and the temperature; the popup the values, the age of the sounding at the end of the period and the difference from the nearest Mode S cell (within one cell size). If the sounding stops below the level, a pink ring says so.

#### MEPS model at the level

With **MEPS** (off by default, remembered with the other settings) the MEPS weather model (MET Norway open data, CC BY 4.0; see *MEPS check*) is drawn at the chosen level for the same period, averaged into the same cells as the aircraft: cells without aircraft get a **teal barb with a square dot** and the label `125° 24kt / −54.3° MEPS` (tooltip and popup: the model wind and temperature, the number of model points and hours); in cells with aircraft a thin teal barb lies under the aircraft barb, and the cell's popup adds the model's wind and temperature and Mode S − MEPS (vector, speed and temperature difference). The model also covers the parts of the map no aircraft reach — e.g. where the jet axis is dashed. The status line names the runs and hours used (`MEPS 09/12 UTC runs (4 h) at 238 hPa`) or says that no model data is stored for the period.

How it works: besides the profiles the `meps` thread fetches for each run the forecast hours +0 … +8 (+6 … +8 from 13 Nov 2026, as the profiles) of temperature, wind and geopotential on the pressure levels 1000 … 150 hPa in a ± 300 km box around the receiver every 20 km (31 × 31 points, one OPeNDAP request of about 1.5 MB), turns the winds to true north and stores each valid hour as compressed 16-bit arrays in `meps_map_hours` (about 50 kB per hour), keeping `MEPS_MAP_DAYS` (7) days (optional `MEPS_MAP = False` switches it off; the first start back-fills `MEPS_BACKFILL_DAYS`). For a map the model is taken at the pressure of the band centre (the flight level is a pressure altitude: FL350 = 238 hPa), interpolated in log pressure between the levels (between 700 and 500 hPa that is one 4.6 km step), each model hour weighted by the part of the period it covers, and the model points in each cell averaged (cells cut by the box edge are left out). Above about FL445 (150 hPa) there are no model levels. The decoded hours are kept in memory, so the 24 frames of the time slider cost only a fraction of a second more.

#### Compare: change since previous period, thermal wind, MEPS

- **Change since previous period** loads the previous period of the same length (e.g. 07–10 UTC for 10–13 UTC) and draws, in every cell with data in both, a purple arrow of the **vector change of the wind** (pointing in the direction of the change, longer for a larger change) with its size and the temperature change; the cells are tinted red where the level has warmed and blue where it has cooled (full at ±3 K) — the passage of a front or a trough shows as a band of cooling with a turn of the wind.
- **Other level (thermal wind)** loads the second level chosen next to it for the same period and draws in each common cell the **thermal wind** — the difference of the wind vectors from the lower to the upper level. It blows along the isotherms of the layer between the two levels with the cold air on its left. The cells are tinted by how the wind turns with height: **veering** (clockwise) = warm advection, red; **backing** = cold advection, blue (full at 30°, shown when both winds are at least 8 kt) — the same rule as the advection analysis of the Skew-T, now for every cell. The popup adds the turning angle and the lapse rate between the two levels. Mid levels (FL100–250) have cells mostly near Helsinki, so the thermal wind is usually available within about 100 km.

- **Mode S − MEPS model** compares each cell with aircraft with the MEPS model in the same cell (see above; works also with the MEPS tick box off): a purple arrow of the vector difference aircraft − model with its size and the temperature difference, the cell tinted red where the aircraft are warmer than the model and blue where colder (full at ± 3 K). Over the area the differences are typically 3–7 kt and a few tenths of a kelvin; a band of large arrows usually marks a front, trough or jet the model has slightly displaced in place or time, and at the jet levels the aircraft are on average about 0.7 K warmer (the warm bias of the Mach/TAS temperature).

While a comparison is shown, the ΔT colouring is switched off (the tint shows the comparison) and the barb labels of the compared cells are replaced by the arrow labels.

#### Interpreting the map

Observations are concentrated along the main flight routes visible from your receiver — approach / departure corridors and overfly routes; areas with no traffic have no barbs. A longer period and a wider band populate more cells but may mix different weather; a shorter period gives a snapshot closer to current conditions. For a specific weather event use the Custom period.

#### QNH correction for low-altitude layers

Aircraft transponders always broadcast pressure altitude referenced to the ICAO standard pressure of 1013.25 hPa, regardless of what QNH the pilot has set. Above the transition altitude (FL050 / 5 000 ft) this is correct by convention — pressure altitude IS the reference. Below FL050, however, the difference between pressure altitude and true MSL altitude can reach several hundred feet when QNH departs significantly from standard, which is common in Finnish winter conditions (QNH can be 980–990 hPa, causing 600–900 ft of offset).

When a low-altitude layer (1 000–4 000 ft) is selected, the query window is shifted into pressure-altitude space:

```
pressure_alt = msl_alt + (1013.25 − qnh_hpa) × 27.3
```

For example, if QNH is 998 hPa, a request for the 2 000 ft layer queries pressure altitudes between about 1 916 ft and 2 916 ft (correction (1013.25 − 998) × 27.3 ≈ +416 ft, ±500 ft tolerance), which correspond to aircraft actually flying at 1 500–2 500 ft MSL. The displayed layer name always shows the MSL altitude you selected. The QNH is the **QNH of the period**: for a period ending within the last hour the current METAR (fetched by the server's background weather thread every 10 minutes), for an older period the METAR QNH stored with the hourly profile archive (`profile_hours`) nearest to the middle of the period (within 3 h); 1013.25 hPa when neither is available. The status line shows which (`QNH 1014 hPa (METAR 17 07 UTC)`). Raw pressure altitudes are never modified in the database.
