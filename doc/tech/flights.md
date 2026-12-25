# MODE-S Wind — Flights  `/flights`

*Part of the MODE-S Wind technical documentation — The Flights page. Back to the [README](../../README.md); the other parts are listed [there](../../README.md#documentation).*

---

### Flights  `/flights`

Browser for all flights stored in the database (redesigned 29 Oct 2026, in the style of the other pages): the flight list on the left, the selected flight on the right. Static files `web/templates/flights.html`, `static/js/flights.js`.

#### Toolbar

- **Search** — one box for a callsign (`FIN6`), an ICAO24 address (`4601F6`) or a registration (`OH-ATI`; registrations from the stored landings and departures and the optional BaseStation.sqb); after a short pause or Enter, Esc clears
- **Period** — 1h · 6h · **24h** (default) · 7d · All, or one UTC day typed as dd.mm.yyyy or picked from the calendar
- **Show** — All · Landings · Departures · Soundings, each with its count in the period: *Landings* are the flights with a landing in the Approach History, *Departures* those with a recorded climb-out, *Soundings* the climbs and descents of over 5 000 ft with meteo data (the per-flight Skew-T)
- The period, the Show choice and the map options are remembered in the browser

#### Flight list (left)

| Column | Description |
|--------|-------------|
| UTC | Last seen (the date as well when not today) |
| Callsign | Callsign, or the ICAO24 address when none was decoded (amber after a go-around, as in the Approach History) |
| Reg · Type | Registration and ICAO type: of the landing / departure record, else from the optional BaseStation.sqb |
| Altitude | The flight's altitude range as a grey bar on a 0 – FL450 scale, lowest – highest (ft below 10 000 ft, FL above) |
| Event | **↓ 22L** landed / **↑ 22R** departed and the runway (in the Approach History's runway colour); **GA** go-around; **WS** a windshear report |
| EDR | Turbulence (EDR) of the landing or climb-out: yellow from 0.10 (light), red from 0.20 (moderate) |
| Obs | Stored observations with meteo data |
| Skew-T | Opens the Sounding page with this flight's climb or descent |

The list uses the plain colours of the Windshear page's Approach History (calmer colours from 29 Oct 2026 evening): grey time, light-blue callsign, yellow runway. Newest first, 50 a page (*‹ Newer* / *Older ›*). Click a row to show the flight; ↑ / ↓ step through the list. On the first page of a period the list follows the newest flights every minute. A link `/flights?id=N` (the **Link** button) opens a given flight.

#### The selected flight (right)

- **Header** — callsign, registration · type · ICAO24, the time seen and duration, the altitude range, the number of observations, and the **landing** (runway, time, go-arounds, approach conditions ACI, EDR, windshear report) or the **departure** (runway, time, EDR, windshear report); buttons **Skew-T** and **Link**
- **Map** — the track coloured by **Altitude** (soft teal near the ground → sky blue → blue → lavender at FL400) or by meteo **Source**; dashed where the stored rows are more than 2 min apart (in `METEO_ONLY` mode only the rows with meteo are stored); wind **Barbs** along the track (at least 34 px apart, redrawn on zoom); start and end with time and altitude; the airport
- **Vertical profile** — wind speed (light blue, bottom axis) and temperature (soft red, top axis) of each observation against altitude, with the mean wind per band (1 000 ft below FL100, 2 000 ft above) as barbs at the right edge
- **Along the flight** — altitude (grey), wind speed (light blue) and direction (grey dots, right axis), and temperature (soft red) against time; hovering marks the point on the map (ring) and in the table
- **Observations** — the rows with wind or temperature: UTC, altitude, vertical rate, source, wind, temperature; hovering a row marks it on the map and the charts

The temperature is the measured (MRAR) or the Mach / TAS temperature, as on the other pages (until 29 Oct 2026 the flight view showed only the measured one, which most aircraft do not report). An aircraft that gave no Mach replies (e.g. most ATRs) has no temperature.
