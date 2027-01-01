# What's new in MODE-S Wind

Short notes for users of the web pages, newest first. Each version is one day of
development (v.DDMMYYYY) and lists what is **New**, what has **Changed** and what is **Fixed**,
one short line each: what is on the pages now, without the background. The technical history is in CHANGELOG.md.

## v.01012027 — MLAT positions go on over a restart; shorter notes and guide descriptions; a quiet night is no fault for RX-02 either

**Changed**
- Own MLAT positions: the steady clock is kept over a restart of the service and used again once a reference aircraft agrees with it (before: proven anew, 20 minutes or more); the status line says *waiting for a reference after the restart* meanwhile.
- What's new: shorter lines — what has changed on the pages, without the background.
- User guides: each guide is described in a few lines — what it covers and what is new in it.
- Statistics, system health: the **Feed RX-02** dot also stays green and says *Quiet sky* when no aircraft is in its range.

**Guides:** Statistics guide 1.41.

## v.31122026 — MLAT: restarts marked on the clock charts, the hold limit shown, a Type column, tidier labels

**New**
- MLAT clock charts (Charts view, phone app, the map's Clock chart window): a **small mark at each restart of the service**, named in the tooltip.

**Changed**
- MLAT tab and the phone app: the receivers table says **how long a steady clock can be held** (*steady · holds up to 6 h*).
- MLAT tab: the aircraft **type has its own column** in the Traffic and Flights lists.

**Fixed**
- MLAT tab and the phone app: the label of an aircraft that has **stopped sending positions** now says so.
- MLAT tab and the phone app: the **receivers' markers** are drawn under the aircraft labels.
- MLAT map: the **Traffic and Clock chart windows keep their place**.

**Guides:** Statistics guide 1.40, Mobile guide 2.05, Own multilateration study log 1.15.

## v.30122026 — Own positions through the quiet hours: RX-02's clock on a GPS reference

**New**
- RX-02 runs on a **GPS-disciplined 10 MHz reference**: its clock no longer drifts.
- MLAT: a clock that has proven steady is **held when no reference aircraft is heard**, for up to six hours instead of three minutes, so the positions go on through the quiet hours.
- MLAT tab and the phone app: a **clock status line** with a coloured dot at the top of the position fixes window.
- MLAT map: a **Clock chart window** (tick *Clock chart*) — how the position attempts were clocked, for the last hour or 24 hours.
- MLAT Charts: a chart of **the steady clock's level**; the clock bars show the **held share** and the **longest hold**.

**Changed**
- MLAT map: the **selected aircraft keeps its info label**, now an extended label as on the Live Map, with the ground speed, the track's state and the clock added.
- MLAT tab and the phone app: the tags **position unavailable (TC 0)** and **no ADS-B position** for aircraft without a position of their own.

**Fixed**
- MLAT map: the first click on the map could miss its aircraft.

## v.29122026 — Climate: a day or a storm against the normal; the runway in use on every Windshear chart; a short map bar with a Settings window; more values in Wind TW

**New**
- Sounding page, Climate: **click a day** of the year panel, or **drag over several days**, to draw them against the normal.
- Windshear page and the phone app: the **runway in use** along the top of every chart.

**Changed**
- Windshear page: a **short bar** over the map; the other options are in a **Settings** window.
- Windshear page: the **More** button is now **Heights**, in the Settings window.
- Windshear page: the full-width chart ends beside the open Approach History.
- Windshear page, **Wind TW**: values at 1 000 / 2 000 / 3 000 ft and at the strongest piece of the final; **Heights** works in TW too.

**Guides:** Sounding guide 3.19, Windshear guide 2.65, Mobile guide 2.04.

## v.28122026 — Climate view; one day at half width; a quiet night is no longer a fault; turbulence fix

**New**
- Sounding page: the **Climate** view — what is normal here, one measure at a time: through the year, by hour, by month, by runway and by wind.

**Changed**
- Sounding page: the **Calendar** button stands after Mast, followed by Climate.
- Windshear page: the charts can show **1 d** also at half width.
- Statistics, system health: with no aircraft in range the **Feed** dot stays green and says *Quiet sky*.

**Fixed**
- Turbulence (EDR): a single reply with a wrong ground speed could turn a calm landing or departure into *severe*.

**Guides:** Sounding guide 3.18, Windshear guide 2.61, Statistics guide 1.39, Own multilateration study log 1.14.

## v.27122026 — Windshear page: more wind heights on the finals; the alert log survives a restart

**New**
- Windshear map: the **More** button — a wind value at every 200-ft height of the final that fits.

**Fixed**
- Windshear Alert log: the alerts of the last 24 hours are kept over a restart of the server.
- Windshear map: the button bar no longer lies over the zoom buttons on mid-width windows.

**Guides:** Windshear guide 2.60.

## v.25122026 — Shorter What's new; the technical documentation in one file per page

**Changed**
- What's new is shorter: each version lists what is new, changed and fixed, one line each.
- The project's technical documentation (README) is split into one file per page, in `doc/tech/`. Nothing changes on the pages.

## v.23122026 — Pilot view: a simpler Now, more wind heights, the approach map in the phone app

**New**
- Pilot view, *Now* (full site and phone app): one order — METAR, In use · turbulence, Windshear, Wind on final, Boundary layer.
- **In use · turbulence** card: the runways in boxes with their counts, the EDR median and highest in the colours of the turbulence scale, and the go-arounds.
- Phone app: the **approach map** under the cards of *Now*, and the short boundary-layer card.
- Approach map: **More heights** — a wind value every 200 ft from 200 to 2 600 ft, as the zoom gives room.
- Approach map: the traffic labels show the selected altitude (*035↑110*).
- Full site: the *Heights* buttons stand beside the runway buttons.
- The research banner is at the foot of the Pilot view, on the full site and in the phone app.

**Fixed**
- Approach map: the wind values of two finals in use at once (e.g. 04L and 04R) were drawn on top of each other, and a value could be cut at the map's edge.

**Guides:** Mobile guide 2.03.

## v.22122026 — Pilot page: live traffic on the approach map, a shorter boundary-layer card

**New**
- Approach map: a **Traffic** button, Off by default — ILS Only, Departures, All 30NM, All 100NM. The aircraft have ATC labels as on the Windshear page.
- A short boundary-layer card: one row each for the surface inversion, the inversion aloft and the low-level jet, in large type. The explanations are under *What these mean*.
- *Now*: In use, Windshear and Wind on final come right after the METAR.

**Guides:** Mobile guide 1.99.

## v.21122026 — Pilot page: an approach map; the crosswind beside the wind values on the finals

**New**
- Pilot page (full site): an **approach map** beside the cards on a wide window — the wind along each final as a coloured band, the head / tail and crosswind values at 500, 1 000 and 2 000 ft, and the turbulence of the landings.
- Crosswind beside the wind values on the finals (*+3 · 15R*): the **XW** button on the Windshear page, the option *Crosswind value* in the phone app. Off by default.

**Fixed**
- Phone app, ILS approach: with the departures hidden, the charts under the view still showed them. *Departures: Hidden* now hides them in the whole view.

**Guides:** Mobile guide 1.97, Windshear guide 2.58.

## v.19122026 — Windshear charts: landings, departures or both

**New**
- Windshear charts (ACI, WS, EDR): **All / App / Dep** — all flights, only the landings or only the departures. In the phone app the option *Flights* does the same.

**Fixed**
- Phone app: the new badge icon did not reach an app that was already installed. Remove the app from the Home Screen and add it again.
- Wind on the finals: a value that rounds to zero read *+0*; it now reads *0*.
- Phone app: with *Flights: Departures* the top line gave the number of landings; it now gives the departures.

**Guides:** Mobile guide 1.94, Windshear guide 2.57.

## v.18122026 — Windshear page: head / tailwind on the approach lines

**New**
- Windshear map: a **Wind** button (Off → Wind HW → Wind TW) — a band along each final in use, coloured by the median head or tailwind of the last landings, with the values beside it. It can be shown together with the EDR lines. Also in the phone app's ILS approach view (*Wind on the finals*).
- Windshear Alert log: a time range of 3, 6, 12 or 24 h (12 h by default).
- Windshear map: click an aircraft's square to select it.
- The registration in the hover of a flight in the Windshear charts and of a go-around in the Alert log.
- Phone app: the MODE-S Wind badge as the app's icon.

**Changed**
- A click on a flight strip only selects the aircraft. The extended label is shown with the **Hover** button.

**Guides:** Windshear guide 2.54.

## v.05122026 — Own MLAT: the slow tracks near the airport are gone

**Fixed**
- Own MLAT map (MLAT right): slow, unresolved tracks near the airport that belonged to aircraft far away are no longer drawn, also when the aircraft has a second candidate position.

**Guides:** own multilateration study log 1.13, Statistics guide 1.36.

## v.04122026 — Own MLAT: a position that could not be checked is no longer shown as certain

**Fixed**
- Own MLAT map (MLAT right): for an aircraft that sends neither its position nor its speed, a track that could not be checked was shown as certain, and about one in eight of such positions was more than 3 km wrong. Such a track now stays *unresolved* (about one in eighty wrong).
- An unresolved track that creeps (under 100 kt at 5 000 ft or higher) is not drawn.
- MLAT charts: false positions broadcast by aircraft no longer count as our error.
- GPS Episodes, False positions: the dot "where the aircraft really was" is drawn only from a checked position. The stored dots were checked again: 71 of 87 are confirmed.

**Guides:** own multilateration study log 1.12, Statistics guide 1.35.

## v.27112026 — GPS Episodes: false positions on the map; a third Radarcape is planned

**New**
- GPS Episodes (Full view and the MLAT right): **False positions** — a ring where a spoofed aircraft said it was, and a dot where it really was by our own multilateration. Click a ring for its list; *Episode lines hidden* leaves only the false positions on the map.
- A third Radarcape, MODES-RX-04, is planned.

**Fixed**
- MLAT map and the list of misfit positions (MLAT right): a far false position was shown about 690 km too far west. It is now drawn where it was broadcast.

**Guides:** GPS guide 1.9.

## v.23112026 — A turbulence value for nearly every flight; own MLAT through the turns

**Fixed**
- Turbulence (EDR): about a quarter of the flights had no value though their data were complete. Landings with a value go from 76 to 98 %, departures from 72 to 97 %.
- MLAT map (MLAT right): aircraft vanished from the map while they turned near the airport. In a turn they are now shown about twice as often.

**Guides:** *EDR explained* 1.4, Windshear guide 2.50, own multilateration study log 1.11.

## v.22112026 — GPS steps to the minute; panels that fold; a better surface-inversion rule

**New**
- GPS Quality (Full view): **Steps** — the minute of the morning and evening steps of degraded GPS, day by day; a second line in the 10-minute view for aircraft that say they have no position; *TC 0* in the live list.
- Panels fold to their title bar (Statistics page and phone app). In the phone app they can also be moved: hold the title bar and drag.
- Phone app: up to eight named meteogram places; misfit positions on the MLAT map and the MLAT **Charts** (MLAT right).
- MLAT (MLAT right): *no position · says so* in the Traffic lists; the table of positions that do not fit for 24 h and 7 d; a ±50 ns band in *GPS time of the receivers*.

**Changed**
- Surface inversion: a new rule — the air about 1 000 ft above the airport more than 0.3 K warmer than the METAR. The stored hours are computed again.
- Mast view: the wind directions at 217 m and 327 m are marked as suspect (†).

**Fixed**
- MLAT maps: "No position fixes for 5 min" says for how long, and is right as soon as the page opens.

**Guides:** The receiving station 1.20, Statistics 1.34, Mobile 1.92, The GPS pages 1.5, Meteograms 1.06, Sounding page 3.17, Windshear 2.49, mast study log 1.4, own multilateration study log 1.9.

## v.21112026 — Own MLAT: the map says why no positions come, short gaps are bridged, and ten new charts show how the positions come about; pinned places of the meteogram can be named and removed; the panels of the Statistics page can be moved

- **Statistics page: put the panels where you want them** — take a panel by its title bar with the mouse and drag it to another place: within its column, into another column, or in the *Recorder* and *Charts* views of the MLAT tab. The other panels make room, the page scrolls when you come near its edge, and Esc puts the panel back. The *Charts* view is now packed like the rest of the page — a band over the whole width, three columns and a second band — so there are no empty areas between the panels, before or after a move; a panel dragged into a band becomes as wide as the page. The arrangement is remembered in your browser, and **Reset layout** (shown once something has been moved) brings the original one back. The **Statistics guide** is now 1.30.
- **Weather page: name and remove the pinned places of the meteogram** — a place pinned on the Weather map (*Point values* → a click → *Meteogram*) used to stay in the *Place* list under its coordinates until the next pin replaced it. The list now keeps up to eight pinned places. While one is chosen, **Rename** and **Remove** stand beside the list: give the place a name of your own (Enter saves, Esc cancels) or take it off the list. The names are kept in your browser. The **Meteograms guide** and its Finnish version are now 1.05.
- **MLAT tab: ten more ways to see how the positions come about** (MLAT right) — the *Charts* view has new panels. *The clock of the receiver without GPS time, through the period* shows by the minute whether positions were made on a normal clock, on the carried clock, or not at all, and how many aircraft could set the clock. *What became of the replies* follows the replies heard by three receivers down to the positions. *Is the stated error right?* shows how many positions lie inside the error they state — about two thirds should. *Which receivers hear a reply together* and a *Day by day* table complete it, and three older panels got more: the aircraft without a position of their own that were heard against those located, the air temperature under the clock's drift, and the tracks confirmed and put in doubt.
- **MLAT tab: positions that do not fit** (MLAT right) — every position an aircraft broadcasts is now compared with the time stamps of our two GPS-timed receivers, whatever accuracy the aircraft reports. Aircraft whose position does not fit are listed in the *Charts* view with how far off they are at least, and *Misfit positions* on the map draws a dotted ring where such an aircraft says it is. In a replay of one evening the list caught two aircraft broadcasting the same false position, hundreds of kilometres from where they were.
- **Own MLAT map: the grid shows more** (MLAT right) — *Accuracy grid* is now *Grid*, with a choice: the accuracy as before, the share of the aircraft heard by three receivers that got a position, or where three receivers hear an aircraft at all. The last one is the map to look at when a place for another receiver is discussed.
- **Own MLAT map: a plain line when no positions can be made** (MLAT right) — one of our receivers has no GPS time, and its clock is set by aircraft that send a usable position of their own. GNSS interference takes those away, mostly in the evening and at night, and the map then stood empty and looked broken. A line in the *Position fixes* window beside the map (on the phone, under the map) now says what is going on, with the numbers: *No position fixes at the moment: none of the 10 aircraft RX-02 hears sends a usable position … This is GNSS interference in the area, not a fault.* It goes away by itself when the positions return.
- **Own MLAT: short gaps are bridged** (MLAT right) — when the reference aircraft disappear for a moment, the receiver's clock is now carried on along the path it was following, for up to three minutes, and the positions continue with a larger stated error. A quieter line on the map says for how long the clock has been carried. In a replay of 17 hours this gave 6 % more positions, 13–16 % more in the evening and early-morning hours, as accurate as the others. The deep night, when no usable aircraft is heard for an hour or more, is not helped.
- **Own MLAT: reference aircraft are checked first** (MLAT right) — before an aircraft's position is used to set that clock, it is compared with the time stamps of our two GPS-timed receivers; a position that does not fit is left out, whatever accuracy the aircraft reports. In one night's recording 3 of 88 aircraft that reported a good position did not fit, two of them tens of kilometres off for a few seconds.
- **Own multilateration — study log 1.7** (User guides) — a new chapter on the third day: what GNSS interference does to our own positions, how long a clock can be carried, why the quality an aircraft reports is not the error of its position, and a first version of the change that tested itself and had to be corrected.
- **Statistics guide 1.28**, **Mobile guide 1.87** (User guides) — the new line of the MLAT map and what the receivers table says while the clock is carried; the Statistics guide also describes the new panels of the Charts view, the list of positions that do not fit and the grid's three choices.

## v.20112026 — Own MLAT map: replay of the last 24 hours, a Traffic window, Solo and selected altitudes, also on the phone; steadier tracks and fewer gaps

- **Own MLAT map: replay of the last 24 hours** (MLAT right) — the bar at the bottom of the map plays back the tracks of the last 24 hours: back and forward by 1 or 10 minutes, play and pause, speeds from ×1 to ×50, a slider over the whole time, and *Live* to return to the present. To start at a clock time, type it in the field after *from* (14:00, 1400 or just 14, UTC) and press Enter; the 24 hours are counted back from now, so a time later than now means yesterday's. The replay holds what was stored since this version was installed, so it starts empty and fills up over a day.
- **Own MLAT map: registrations** (MLAT right) — the Traffic window has a *Reg* column in both of its lists, and the registration is shown when the pointer rests on an aircraft on the map. On the phone it stands before the address in the lists and in the selected aircraft's line.
- **Own MLAT map: accuracy grid with its own period, also on the phone** (MLAT right) — the *Accuracy grid* has a drop-down beside it for the last 1, 3, 6, 12 or 24 hours or 7 days (before, it followed the period of the Charts view). The phone map has the grid too, under *MLAT options*. A long period still includes positions from before the latest improvements, so the short ones show how the system does now.
- **Own MLAT map: trails up to 24 hours** (MLAT right) — *Trail* now also offers 3, 6, 12 and 24 hours, on the web map and on the phone. The last hour is drawn as before; the older part comes from the stored tracks as thinner lines, so you can see where aircraft were located over the day.
- **Own MLAT map: remembers where you left it** (MLAT right) — the map opens at the place and zoom you last used; the house button under + and − goes back to the default view.
- **Own MLAT map: Flights list with Replay buttons** (MLAT right) — the Traffic window has two lists, chosen in its title bar: *Now* and *Flights*. *Flights* shows the aircraft located in the last 3, 6, 12 or 24 hours, and the *Replay* button on a row plays that aircraft alone from the start of its track.
- **Own MLAT map: Traffic window** (MLAT right) — a window over the map lists every aircraft that has a position, with what the multilateration knows of it: level, our speed and the one it reports, the stated and the measured error, how well our track's motion fits the reported one, whether the position is resolved, and how long the track has run. Drag it by its title bar, resize it from its corner, minimize it with the button; click a heading to sort and a row to select the aircraft. The window can also be dragged beside the map, over the column on the right, when you want the whole map free.
- **Phone app: the MLAT map** (MLAT right) — the MLAT view of the phone app now opens with the map of our own position fixes, as on the Statistics page: squares with speed vectors and radar labels, our track beside the one the aircraft broadcasts. Under the map is the replay of the last 24 hours (Live, back and forward, play, speed, a slider), a line for the aircraft you tap, and four chips: *Traffic* (every aircraft with a position and how good it is), *Fixes* (accuracy by distance and the receivers' clocks), *Flights* (the last 3 to 24 hours; tap one to replay it alone) and *Recorder* (what the view showed before). The map's choices are in the menu under *MLAT options*.
- **Own MLAT map: Solo, Show Sel Alt and levels on the QNH** (MLAT right) — *Solo* shows only the selected aircraft. *Show Sel Alt* adds the altitude selected in the cockpit to the label, as on the Live Map (062↑280). Below 5 000 ft the level is now the altitude on the airport's QNH (A023), above it the flight level, as on the Windshear map.
- **Own MLAT: steadier tracks, fewer wrong positions** (MLAT right) — with three receivers a reply has two possible positions, and the aircraft's motion decides between them. The tracker could hold the wrong one for a minute or more and show it as a good position. It now puts a track in doubt as soon as it stops moving like the aircraft, looks at the other position again, and follows each track with a filter that knows how uncertain each fix is. In replays the positions shown as good but more than 3 km off fell from 1.1 % to 0.15 %, and the track error far out was halved. More positions are shown as unresolved (dashed) than before; that is the tracker being more careful.
- **Own MLAT: fewer gaps in the evening and early morning** (MLAT right) — one of our receivers has no GPS time, and its clock is set from other aircraft whose positions are known. Until now two such aircraft were needed, and in thin traffic there was often only one, so no positions came for minutes at a time (the *Position fixes* window then showed the clock line as, for example, *127 s old*). One aircraft is now enough when it is heard often enough and long enough. In a replay of four quiet hours this gave a third more positions, as accurate as the others within 40 NM. At night, when no such aircraft is heard at all, there are still no positions.
- **Own MLAT: what the *Position fixes* window says about the clock** (MLAT right) — the receivers table now marks a clock line that rests on one aircraft *(one reference)*, says *too weak for a fix* when a line exists but is not good enough, and explains *… s old* when you point at it.
- **Own MLAT: a more honest error figure** (MLAT right) — each position comes with a stated error. Checked against the aircraft's own positions it was right far out but too small near the airport, where it said about 20 m and the real figure is about 40 m. It now has a floor, so near the airport about half of the positions lie within their stated error instead of a quarter. The positions themselves are unchanged.
- **Own MLAT: the calibration confirmed** (MLAT right) — the antenna positions and heights were surveyed again from the national map service, and the calibration of 19 Nov was checked on a morning that was not used for it. Our positions used to lie up to 350 m too far out at 40–60 NM; that is now within 10 m at every distance, and the track error beyond 20 NM is about a quarter smaller.
- **Mobile guide 1.86** (User guides) — the MLAT chapter now describes the map, the replay bar, the panels under the map and the options.
- **Statistics guide 1.25** (User guides) — the MLAT tab's part now describes the map's Traffic window with its two lists and what each column means, the replay, Solo, Show Sel Alt and the levels on the QNH.
- **Own multilateration — study log 1.5** (User guides) — adds the afternoon: how the stated error was checked and corrected, and why the tracker could show a wrong position as a good one and what was changed, with the measurements behind it.
- **Own multilateration — study log 1.4** (User guides) — a new chapter on the second day: the survey of the antenna sites, the check of the calibration on fresh traffic, why the positions stopped in thin traffic and how a clock line from one aircraft fills part of those gaps; and what a third reading of published work adds, among it the first full evaluation of the open-source multilateration server.

## v.19112026 — Landings without a position are now recorded; the first positions from our own multilateration; phone app: a monitoring view for the multilateration recording, a new order of the menu tiles; a ducting indicator on the Statistics page; a new study log in the User guides: own multilateration

- **Radio horizon** (Statistics page, under the range rings) — a new panel shows by the hour how far aircraft at lower levels are heard, compared with the normal radio horizon for their height. When an inversion bends the signal along the ground, low aircraft are heard much further than usual; radio amateurs know this as a tropo opening. The panel names the hour *Normal*, *Extended* or *Ducting*, draws the last 7 days as a line and marks the hours in which the aircraft temperatures showed a surface inversion at the airport. On an ordinary day the reach is well under half of the horizon; the limits are provisional until the first real openings have been seen.
- **Own MLAT positions are more accurate** (MLAT right) — the receivers were calibrated from the day's traffic. Our positions used to lie a little too far out from the receivers, the more the further away the aircraft was; that is corrected, and in a replay of the morning's recording the typical error beyond 10 NM became 15–30 % smaller. The *Charts* view has a new last panel, *GPS time of the receivers*: how steadily the GPS-timed receivers' clocks hold together.
- **Own multilateration — study log 1.3** (User guides, new in the list) — how MODE-S Wind has begun to locate aircraft from the arrival times of their replies at our own receivers. Version 1.3 explains in plain words how this works with two receivers that have GPS time and one that has not, what two receivers alone can do (the landings without a position), and how the receivers were calibrated from one day's traffic. The positions are for study only.
- **Statistics guide 1.18** (User guides) — two new parts: the *Radio horizon* panel, and the *MLAT* tab that users with the MLAT right see (how the positions come about, its three views, the new *GPS time of the receivers* panel).
- **Landings without a position** — an arriving aircraft that has lost its satellite position before the final approach used to leave no row in the Approach History (at night up to one landing in eight). It is now found from what it still sends: the runway direction from its track, the distance from its altitude on the glide path. The row has a dashed tag *no pos* beside the runway (phone: the runway in a dashed frame); a question mark after the runway (*22L?*) means that the side of a parallel runway was not measured but taken from the other landings. Such a landing has its winds, approach conditions and turbulence, but it never raises a windshear alert and is not drawn on the maps. The chip *no position* in the Approach History header shows how well the method does each day on the landings that do have a position. Described in the *Windshear guide* 2.48 and the *Mobile guide* 1.80 (User guides).
- **Own MLAT map** (MLAT right) — the MLAT tab of the Statistics page has a second view, *Map*: the first aircraft positions computed from the time stamps of our own receivers, a few seconds behind real time. Blue tracks are aircraft that also broadcast their position — their broadcast track can be drawn beside ours, and the difference is measured (about 50–60 m within 20 NM of the airport in the first test). Orange ones send no position of their own. The targets look like the Live Map's ATC style (square, label, optional 30-second vector). A third view, *Charts*, shows how good the positions are — the error against ADS-B over time and by distance, where the fixes lie from the true position, the state of the clock that has no GPS, and how many aircraft without a position of their own were located — for the last hour, 24 hours or 7 days; the map can also colour the area by accuracy. Nothing else has changed: the other maps show what they showed before.
- **Phone app** — users with the MLAT right get an *MLAT* tile: the state of the recording that started yesterday and how well the receivers' clocks agree, as on the Statistics page. It is described in the *Mobile guide* (User guides).
- **Phone app: the order of the menu tiles** — *Mast* now comes before *Weather*, and *Statistics* after *Meteogram*. With the GNSS and MLAT tiles this puts *GNSS*, *Statistics* and *MLAT* one above the other in the right-hand column.
- **Documents** — the title pages of the guides and study logs now give the author's place as Vantaa, Finland. Nothing else in them has changed.
- **Multilateration: the first check of the recording** — after a day and a half the two receivers' clocks agree to about 30 billionths of a second, and the recording already shows something useful: at night most of the aircraft heard by both receivers have lost their satellite position, and the position such an aircraft keeps broadcasting can be seen to drift away from where the timing puts it. The MLAT tab (MLAT right) now marks these aircraft and leaves them out of its clock figures.
- **MLAT charts** (MLAT right) — the *by the minute* line no longer runs straight across minutes without data, and on the Statistics page a single wild minute no longer flattens it.

## v.18112026 — Two documents updated, and the first step towards multilateration

- **Two documents updated** (User guides) — *EDR explained* 1.3 has a new chapter with three checks of the turbulence estimate: what others have measured for Mode S winds near the ground, how much the size of the eddies changes the result (about 10 %), and whether the values fit the surface wind (they do, in order of magnitude). The *windshear study log* 1.13 sets the detection beside the same published comparison. Nothing in the calculations has changed.
- **Multilateration: recording has started** — the receivers with GPS time stamp each reply very precisely. From today the time differences between them are recorded, so that the accuracy of the clocks can be measured before positions are computed from them. This runs beside the weather and changes nothing on the pages.

## v.17112026 — A third receiver in the network, and the windshear study log 1.12

- **A third receiver** — one new receiver has been added to the network, which now consists of three receivers. On the Statistics page the *All receivers* numbers are larger since it joined. More sites are planned.
- **Multilateration** — preliminary studies on implementing multilateration (finding the position of an aircraft from the times at which several receivers hear the same reply) are under way. Nothing of it is on the pages yet.
- **Windshear study log 1.12** (User guides) — a new chapter on the windshear report in the METARs of 16 Nov (*WS R15*, 17:50 and 18:20 UTC): what the landings of that hour showed (no advisory, headwind losses of 4–7 kt), the two stronger periods of the day before that had no report, and why an observer at the airport and the receivers can see different things. 36 pages.

## v.16112026 — Behind the scenes: a data check, no changes to the pages

- **Windshear: the first windshear report in a METAR** — the EFHK METAR of 16 Nov 17:50 UTC carried *WS R15*, the first such report since the detection began in October. MODE-S Wind showed no advisory on runway 15 at that time: the landings around it had headwind changes of only 4–7 kt. The same morning and the evening before it had shown clear, confirmed advisories without any report in the METAR. One report cannot settle which is right; the case is kept and studied.
- **Rejected wind values are kept for checking** — a wind that is far from the aircraft's own other winds is not used on any page. These values are now all stored (each one once), so that the rule that rejects them can be judged from the data.
- **Update script** — after an update it now reports the same version as the top bar.

## v.15112026 — Windshear: fewer advisories on gusty days, the alert log scrolls

- **Windshear page** — on a gusty day the Windshear Alert log can have more entries than fit. The lines were then squeezed until they could not be read; now they keep their size and the list scrolls.
- **Windshear: an advisory needs a real change of 10 kt** — on gusty days the log filled with advisories from small, short headwind changes (7–9 kt within 400–800 m). A comparison with the landings around them showed these are mostly single gusts, not a shear layer. A ramp is now an advisory only when the headwind really changes by 10 kt or more (a windshear alert needs 14 kt, as before). The stored landings were recomputed: 99 advisories became 60, the windshear alerts stayed. The gustiness itself is shown by the turbulence figures (EDR, ACI).
- **Windshear: *Confirmed*** — a ramp used to be *confirmed* when one nearby landing saw a similar one, which on a gusty day happens by chance. It now needs at least two landings that are also a quarter of those compared (one is enough when there are only up to three). Otherwise the hover says *Not confirmed* or *Isolated*.
- **System health** — the MEPS dot no longer flickers between amber and green while the model server at MET Norway is down in the early morning; it stays amber until a run has been received again.
- **Windshear study log 1.11** (User guides) — two new chapters for those who follow how the detection is developed: the first two weeks of the new detection (the GNSS gate, the ATR climb-outs, the second airspeed report on every landing) and the test behind this version's two rules, with the numbers and three new figures. 34 pages.

## v.14112026 — GPS Quality: the heatmap over 3 months, 6 months or a year

- **GPS Quality: longer heatmap ranges** (the GPS pages are shown to users with the Full view right) — the FL Band Heatmap has three new buttons, *3m*, *6m* and *1y*. They show one column per week (Monday–Sunday), and the number in a cell is that week's events per day, so the current week compares with the full ones. Hover a cell for the week's details, click it to open GPS Episodes for the Monday of that week. The stored data begin on 30 May 2026, so *1y* fills up over the coming months. Two things to remember when looking far back: the way events are counted changed on 25–26 September (the dashed line; the two sides have their own colour scales and are not comparable), and FL050–080 and FL080–100 were a single band until 7 September (empty cells before that).
- **GPS Quality: 3m day by day** — with *3m* selected a *Weeks | Days* switch appears. *Days* shows the same 13 weeks as about 91 daily columns in colour only (they are too narrow for numbers): hover a cell for the day's figures, click it for that day's episodes. Good for spotting the single bad days inside a week.
- **Phone app: 3 m heatmap** — the FL band heatmap of the GNSS view has a third choice, *3 m*: 13 weekly columns with the same rules. Tap a cell for the week's figures.

## v.13112026 — MEPS model: no gap when a run is late; windshear detection sharper on four landings in ten, fewer false advisories from ATR departures

- **MEPS model** — on three mornings the model's 03 UTC run reached MET Norway's archive about three hours late, and for a short time around 07:30 UTC the model profile of the current hour was missing on the Skew-T and in the other MEPS comparisons. The station now keeps three more hours of every run, so the run before covers a late one.
- **Winds** — the winds that the own-wind check leaves out are now kept in the database (marked, not used on any page), so that the data checks can show what the check removes.
- **Windshear: more data on many landings** — the detection uses two of the aircraft's airspeed reports. A check of two weeks showed that on almost four landings in ten the second one had been left out, because of a too strict timing rule. It is now used on nearly every landing: those landings are analysed from almost three times as many headwind values. The stored landings are recomputed after the update; a few more short ramps (8–11 kt over about half a kilometre) now show as advisories.
- **Windshear: ATR departures** — the older ATR 72s (the -500) gave a false advisory now and then at 1 400–1 800 ft, always after their first turn, where their reported heading is slightly off. Those heights of their climb-out are no longer compared (the hover of the departure says *flown after the first turn — not compared*). Five such advisories of the last two weeks are gone; the real ones, such as those of the front of 4 November, stay.
- **Approach Conditions Index** — the class factors were measured again from almost 8 000 landings. Regional jets are now divided by 1.1 (was 1.15) and widebodies by 0.9 (was 1.0), and the A220 counts as a narrowbody — also as the *Aircraft class* of the Pilot view. Past landings are shown with the new factors; the changes are small.
- **System health** — the amber *Few winds* of the Decoding dot now appears only when it has lasted 30 minutes. It used to come on for a few minutes on many nights, when one or two aircraft with jammed GPS were most of the traffic.

## v.12112026 — Weather map: switching model, grid or layers no longer downloads the forecast again; the thickness temperature and the Moisture trial corrected for the slope of the pressure surfaces; rare wrong winds removed

- **Weather map (page and phone)** — the forecast hours you have loaded now stay in the page's memory. Go from MEPS to GFS and back, or from the 20 km grid to 10 km and back, and the hours are there at once without a new download. Turning on a layer (wind, gust, temperature, clouds) fetches only that layer for the hours already loaded. A reload of the page starts empty again; only a very large set (the 10 km grid with *Past* 3 or 7 days and several layers) is fetched partly again.
- **Thickness temperature and Moisture (trial)** — both had a slow error that followed the weather: up to 1–2 K too warm or too cold for days, depending on the direction of the wind. The cause was found: an aircraft crosses the bottom and the top of a layer 14–25 km apart, and the pressure surfaces slope between those two places. That slope is now taken out with the aircraft's own winds, also for the past hours (they are recomputed within an hour or so after the update). The *Thickness temperature check* field of the Time–height section is steadier, and the Moisture (trial) no longer reads far too dry or too humid for days — but it is still a trial with a lot of noise; the MEPS line in the RH strip remains the better guide. The Sounding guide (3.14) explains it with a sketch and a before / after figure.
- **Winds: rare wrong values removed** — now and then a single reply from an aircraft carried a wrong speed or heading, which gave one wildly wrong wind (for example 248 kt between winds of 31–36 kt). A wind far from the same aircraft's own winds of the last two minutes is now left out. About 15–18 winds in 100 000 were affected.
- **Pilot reports** — an icing or turbulence layer reported top first (*FL080/FL050*) is now shown the right way round (5 000–8 000 ft).

## v.11112026 — Pilot view: GNSS counts for the whole coverage, 50 NM or 20 NM; the phone app tells you of a new version; FMI radar from FMI's new layer; sun times in the 16-day Meteogram; the Meteogram in UTC or Finnish time

- **Pilot · GNSS** — a new *Area* selector at the top of the tab: *Coverage*, *50 NM* or *20 NM* from the airport. It applies to the aircraft degraded now and to the bars of the last 24 hours. The default is 50 NM and your choice is remembered; *Coverage* is what the "now" count showed before.
- **Phone app: new versions** — when a new version arrives while the app is open, a bar *New version available* appears at the bottom: tap *Reload*. You can also reload at any time from the menu: ☰ → General → *Reload*. Your view and options are kept. (Returning to the app after an update still reloads it by itself.)
- **FMI radar** — FMI is renewing its open-data radar layers and removes the old ones this November. The radar on the Live Map's weather panel, the Weather page and the phone's Weather view is now read from FMI's new rain-rate composite, so it keeps working. It is a different product: quality-filtered by FMI, so it shows fewer echoes than before, and it reaches a little further (Stockholm and northernmost Lapland are inside).
- **Meteogram: Sun on the long ranges** — with *Sun* (phone: *Sun times*) on, the sunrise and sunset are now shown at 16 days too. Where the days are too narrow for the day's title, the times get a row of their own under it; on the phone they are stacked on two short rows (☀↑ sunrise, ☀↓ sunset), at 16 days at every second day.
- **Meteogram: UTC or Finnish time** — a new *Time* selector: *UTC* or *Finnish time* (in the Finnish version *Aika*: *UTC* / *Suomen aika*). With Finnish time the days change at Finnish midnight, the day's highest and lowest temperature and rain total are for the Finnish day, and the sun times and the values under the pointer are in Finnish time (*13 EET*). The names of the model runs stay in UTC. On the phone: ☰ → Meteogram → *Time*.

## v.10112026 — A hodograph, a Calendar, a much richer Time–height graph with a model forecast, aircraft compared as sensors; a truer top for the surface inversion, inversions aloft up to 10 000 ft, and no wrong winds from aircraft that lost GPS

- **Sounding: hodograph** — above the level table, the wind of every layer as one point, joined from the ground upwards and coloured by height. The length of the curve is the wind shear; clockwise turning means warm air arriving, anticlockwise cold. The faint discs show how well each point is known; tick *Previous hours* to see the profile turning.
- **Sounding: Calendar** — a new button next to Time–height: one row per day, one column per hour, coloured by the surface inversion, the low-level jet, the wind at 2 000 ft, windshear reports, turbulence, GPS interference or the number of aircraft. Weeks at a glance — click an hour to open that day in the Time–height graph.
- **Time–height: new colour fields** — *Wind direction*, *Wind turning with height* (warm or cold air arriving), *Mode S − MEPS* (where the weather model was off), *Data coverage*, and *Boundary layer · turbulence* with pilot reports and SIGMETs marked.
- **Time–height: Isentropes, Cloud base, Forecast** — three new tick boxes: lines of potential temperature that show fronts and inversions; the METAR cloud base in the boundary-layer views; and the **MEPS model forecast continuing the graph to the right of "now"** (hatched — a forecast, not a measurement; it appears a few hours after the update while the first model runs are fetched).
- **Time–height: Average day** — folds the shown days into one 24-hour day: the night inversion, the evening jet and the afternoon mixing as an average picture.
- **Time–height: strips** — *Runway* in use, METAR *Weather* and *GNSS* interference as strips under the graph, to see what the airport experienced at the same time.
- **Statistics: Aircraft as sensors** — a new panel compares the aircraft types as wind sensors: heading offset, how much the heading error depends on the flight direction, how much it changes from flight to flight, and how well the winds agree with the others. Turboprops with a magnetic compass (ATR 72, PC-12) clearly differ from the jets. The last three fill up over the coming days.
- **On the phone too** — the mobile view `/app` has all of the above: a *Hodograph* switch in the Skew-T options (scroll down under the diagram), a new **Calendar** tile (tap an hour for its values, tap it again to open that day in Time–height), the new Time–height fields and switches, and *Aircraft as sensors* in the Statistics options.

- **Surface inversion: where it ends** — the *top* of a surface inversion is now the height where the temperature stops rising. Before, it could read much too high (on some evenings 3 000–4 000 ft) when the air above the inversion cooled only slowly; compared with the Kivenlahti mast the new top is right to about 300 ft. Past hours were corrected too. You see it on the Pilot view, the Windshear page's boundary-layer view, the Time–height section and the Skew-T.
- **Pilot → Now: inversion aloft up to 10 000 ft** (Pilot right) — the *Boundary layer* card now looks for an inversion as high as 10 000 ft, not only to 5 000 ft: the departing jets are followed that high. A grey line tells how high the temperatures of the last hour reached; on quiet nights that can still be low. The winds below and above the inversion no longer vanish just after the full hour.
- **GPS pages** — a day could wrongly show a receiver gap (8 November) because its last hour was counted too late; fixed, and that day corrects itself.
- **Winds during GPS loss** — an aircraft without inertial navigation (here the ATR 72-600 and the PC-12) can report a wrong ground speed when it loses GPS, which gave a few wildly wrong winds near the ground. Their winds are now left out while their GPS is degraded; the Live Map then says *wind not used — GPS degraded*. Jets and the ATR 72-500s were not affected.
- **Strong jet streams** — winds up to 250 kt are now accepted above 15 000 ft (before, anything above 150 kt was dropped), so a strong jet is no longer cut out of the profiles.
- The Mobile guide (1.69) has the new figures and a new Calendar section; in it and in the Sounding guide (3.13) the boundary-layer pictures now show the corrected top of the surface inversion.
- **The receiving station** documents are up to date (overview 1.18, brochure 1.5): the boundary-layer pictures on page 6 now show the corrected top of the surface inversion, and the new views are named.

## v.09112026 — An inversion aloft on the Pilot view

- **Pilot → Now: inversion aloft** (Pilot right) — the *Boundary layer* card now also shows an **inversion higher up**, between about 1 000 and 5 000 ft, not only at the surface: where it is above the airport, how strong, the temperature at its bottom and top, the wind below and above it and since when it has lasted. A warm layer above 0 °C over colder air gets an icing note. The Mobile guide (1.66) shows an example.

## v.08112026 — MODE-S Wind Tactical field test, surface inversion on the Pilot view, the GPS history of one aircraft, the GPS overview of all traffic, and a GPS user guide

- **MODE-S Wind Tactical in the field** — the first real outdoor test of the deployable receiving station (MODES-RX-02): taken off the balcony, set up in a forest clearing on a portable battery, **from the car boot to live data in 8 minutes** and packed again in about 5, drawing only about 10 W. The whole test with its chronology and photos is in the **User guides**: *MODE-S Wind Tactical — first off-grid field test*; next to it the station's one-page **brochure**, *MODE-S Wind Tactical (brochure)*, now with a photo from the field.
- **Pilot → Now: surface inversion** (Pilot right) — a new *Boundary layer* card under the METAR shows a **surface inversion** as the aircraft measure it: how strong, how high its top is, the temperature and the wind below and above it, and since when it has lasted; also a **low-level jet**. On the phone and the full Pilot page.
- **GPS → Aircraft** (Full view) — type an ICAO24 address, a registration, a callsign or an aircraft type (e.g. *AT75* for the whole fleet seen) and see its **good and bad GPS days**: the flights seen each day, how many had GPS degradation and how long, the lowest accuracy and any spoofing signs — next to how bad the day was for all aircraft. A calendar and the list of flights with their landings and departures; *On the map* shows the episodes on the GPS Episodes map.
- **GPS → Aircraft: all traffic** — with the search box empty the page gives the overview: how many flights had GPS degradation **day by day**, at **which hours and weekdays** (a coloured matrix), and **by aircraft type, airline and aircraft** — sortable tables; click a type or an aircraft for its own history. Choose the period and, with *Hours (UTC)*, a time of day, e.g. only the night or the morning.
- **GPS overview: arrivals, directions and more** — **where GPS came back** for the aircraft landing at EFHK (and how many were still degraded below 1 000 ft) and where it was lost after take-off; compass roses of **which directions** are worst for arrivals, departures and overflights; the share **by altitude**; **week by week** and *today against the last 7 days*; the **kind of degradation** (position lost, accuracy reduced); and an **Airline** choice to compare one airline's types. A thin strip under the day charts shows when a **receiver was down**, so a quiet day is not mistaken for a good one.
- **The receiving station** — the two-page brochure and the A4 overview now show **MODE-S Wind Tactical**: the overview has a new page 10 on the station that travels — what it is, three steps to deploy, what is inside and the first off-grid field test with photos; the brochure has its photo in *How it works*. Both in the **User guides**.
- **GPS user guide** — *The GPS pages* explains the Quality, Episodes and Aircraft pages and what the aircraft's GPS figures mean, with the first results; in the User guides and as **?** on each GPS page. The Mobile guide (1.64) now points to the Meteogram and GPS guides.

## v.07112026 — The 850 hPa temperature and seven more options on the meteograms, measured by the aircraft too, meteograms in Finnish, wind values in numbers, a Meteogram user guide, and 13 heights in the Pilot view

- **850 hPa temperature** — the meteograms (Weather page and phone) can show the temperature at 850 hPa, about 1 500 m: the usual level for telling the air mass, e.g. rain or snow. Switch on *850 hPa*: a fuchsia line from MEPS and GFS and, for the past hours near EFHK, **dots measured by the aircraft themselves** (MODE-S Wind's own hourly profile). Tap or move over the chart for the values.
- **Seven more meteogram options** (Weather page and phone, all off by default): the **freezing level** — forecast, and measured each hour by the aircraft near EFHK; **dew point & visibility** — where mist or fog is possible; **thunderstorm potential (CAPE)** for the summer; the **850 hPa wind** — forecast and measured; the **winds the landings met** at 1 000 and 2 000 ft; the **EFHK METAR** as dots; and the **sunrise and sunset** times. Tap or move over the chart for all the values. Mobile guide 1.63.
- **Meteograms in Finnish** — for users with the new *FIN* permission the meteograms on the Weather page and the phone are in Finnish: the controls, the chart, the read-out and the help texts, with decimal commas (*Meteogrammit suomeksi*). Times stay UTC; the rest of the site stays in English.
- **Wind values in numbers** — the meteograms (Weather page and phone) can show the wind direction and speed as numbers under the wind barbs, in knots or m/s: *Wind values Off / kt / m/s*; the values of an hour now give the gust in m/s too.
- **Meteogram user guide** — a new guide to the meteograms (Weather page and phone): the panels, the models, what the aircraft measure, how far the forecast can be trusted; in English and in Finnish (*Meteogrammit*). In the User guides, and as **?** next to the meteogram's controls (the Finnish one for the FIN users).
- **Pilot · Now: 13 heights** — the wind on final every 200 ft from 200 to 2 600 ft above the runway (*Heights 3 / 7 / 13*).

## v.06112026 — More meteogram ranges, your own runways and more heights in the Pilot view, correct heights again, and how far GFS can be trusted

- **How far can GFS be trusted?** — the meteograms now show the GFS forecast's **typical error**: a light band around the temperature and wind lines that widens with the days ahead (8 in 10 hours of the last 30 days were within it at EFHK), and on the Weather page a table by lead day with *GFS has been useful to about day N here*. Measured against the EFHK METAR; on the phone one line under the chart. Switch it off with *Typical error*. Mobile guide 1.61 shows it with the live data of 6 November.
- **Correct heights again** — since 2 November about 1–3 % of the stored winds and temperatures were filed at another aircraft's height (a reply with a bit error looked like it came from a neighbouring aircraft). Such replies are now checked and left out, and the stored data of 2–6 November is repaired: the sonde check above 30 000 ft is back to 1–2 K.
- **Fewer false "frozen position" marks** — on final a landing's position counts as frozen (GPS) only while the aircraft keeps sending positions, not when they are simply not received for a while. Windshear guide 2.45.
- **Meteogram ranges** — the Weather page's meteogram now has 2, 5, 7, 10 and 16 days with GFS; the phone 2 d, 5 d, 7 d, 10 d and 16 d.
- **Pilot · Now: choose the runway** — under *In use*, pick the runways for the *Wind on final* yourself (Auto, 04L … 33, up to three), for example when your turboprop is given a different runway than the jets. A runway without landings in the last hour gets the winds aloft of the other landings, turned to its heading. On the phone and on the Pilot page.
- **The receiving station 1.16 and its brochure 1.3** — the 16-day GFS and the meteograms, the phone's twelve views with the Pilot view, and the receivers: RX-02 on 4G, the second Radarcape ready for its site.
- **Tidier Pilot page** — on the full site the Pilot cards now run from top to bottom in one column on the left, as on the phone, instead of wherever they fitted side by side.
- **Pilot · Now: more heights** — *Heights 3 / 7*: the wind on final at 500, 1 000 and 2 000 ft, or at seven heights from 300 to 2 500 ft above the runway.
- **Statistics guide 1.15** — the replies left out by the new altitude check (*altitude-checked out* under Downlink formats). A receiver that is switched off now shows grey and *off* straight after a server restart — in the health dots and on the Statistics page — not amber or *starting* for half an hour.

## v.05112026 — A Pilot view on the phone and a Pilot page, a 16-day GFS forecast and meteograms on the Weather page and the phone, the departures back in the flight-by-flight boundary layer, steadier Weather buttons

- **Pilot view (phone, research only)** — for users with the new *Pilot* permission: **Now** (the METAR, runways in use, the wind on final, windshear, turbulence and go-arounds of the last hour), **Approach** (the headwind on final of the recent landings, in feet above the runway, your aircraft class highlighted), **Icing** (freezing levels, a warm layer above a sub-freezing ground, cloud and icing reports) and **My flight** (find your landing or departure and see what it met against the flights before it). Choose your aircraft class in *Pilot options*. Not for flight operations.
- **Five more Pilot tabs** — **Departure** (the headwind, crosswind and temperature on the climb-out of the recent departures, with a climb table and the low-level jet), **Aloft** (winds and temperatures by flight level for your aircraft class, with the tropopause and the jet), **Turbulence** (EDR by height and over the last 6 hours, the roughest flights and the reports), **GNSS** (how many aircraft have degraded GPS now, and how many landings and departures at EFHK) and **Map** (the Weather map set for approach, icing or fog in one tap). On the phone the tabs scroll sideways.
- **Pilot page** — the same tabs on the full site: *Pilot* in the top bar for users with the Pilot permission, the cards side by side.
- **Fewer false turboprop departure advisories** — ATR climb-outs measure the wind less steadily at 1 600–1 800 ft, where they accelerate and turn, so their windshear limits there are a little higher; frontal events are still caught. Windshear guide 2.43.
- **Statistics page** — the receivers' panel (*Receivers · merged*) is now at the top of the right column, the reply cadence under the range rings. In *All receivers* the Signal strength panel now just says why it is empty, with a button per receiver, and your receiver choice stays after an update.
- **Windshear charts on a chosen day** — the readouts now say *23:00–24:00 UTC* and the date, not *Last 1h*.
- **16-day forecast on the Weather page** (on the cloud server) — a *Model* choice: MEPS as before, or **GFS**, NOAA's global model, from now up to 16 days ahead (the 00 and 12 UTC runs), with −1d / +1d buttons. For viewing; beyond a week a rough guide only.
- **16 days on the phone's Weather map** — the Weather options have *Model*: MEPS or **GFS**, up to 16 days ahead, with −1d / +1d buttons.
- **Mobile guide 1.58** — a new section on the phone's **Mast** view, and GFS in the Weather section.
- **Meteograms** — the Weather page has **Map | Meteogram**: the temperature, precipitation, wind, pressure and clouds of one place over the days, from MEPS, GFS (to 16 days) or both together. Choose EFHK, one of the receiver sites, or pin any place on the map (*Point values* → *Meteogram ›*). On the phone: the new **Meteogram** view, and *Meteogram here* in the Weather view's tap card. For viewing; beyond a week GFS is a rough guide only.
- **Ready for a second Radarcape** — the Statistics page shows another Radarcape's own GPS and receiver status in its receiver panel, and its feed dot warns when its GPS is not working.
- **Sounding guide 3.11** — a new section on the **Mast** view: the Kivenlahti mast's lowest 300 m against the aircraft, the model and the sonde, and the mast in the time–height section and on the Skew-T, with the night inversion of 3–4 November.

- **Departures back in the flight-by-flight fields** — after yesterday's update the boundary layer's flight-by-flight headwind fields (and the departures' headwind profile in the Approach History) showed only the newest departures; the older ones are filled in again after this update.
- **Steadier Weather buttons on the phone** — −1h, ▶, +1h and Now stay in place when you step from Now to the other hours; *Temperature numbers grid* now reads Normal, Dense, Very dense.

## v.04112026 — No windshear alerts from aircraft with jammed GPS, the mast study updated, how MODE-S Wind is developed

- **No false alerts from jammed GPS** — an aircraft whose GPS is jammed may report a wrong ground speed, and so a wrong wind. When that happens where a windshear advisory or alert would come from, it is not raised: the Approach History and the phone's History show it as a dashed grey *WSA?* or *ADV?* (unverified), with the reason when you hover or open it. Aircraft that keep a good speed from their inertial systems are not affected.
- **How MODE-S Wind is developed** — a one-page note in the *User guides* tab: *Data-Driven Development (D-D-D)*, the loop of collecting, checking and analysing the data before the code is changed, with examples from the last weeks.
- **Mast study, ten days** — the study log of the aircraft against the Kivenlahti mast (1.2) now covers 25 October – 4 November, with the north-westerly winds of the last days and the strong ground inversion of the night before the front of 4 November.

## v.03112026 — The EFHK close-up moves, a crosshair on the Live Map, both landings and departures in the phone's History, temperature numbers, GNSS on the phone for Full view, wind in colours, smoother weather maps, any day in the Windshear charts

- **Any day in the Windshear charts** — the chart window at the right of the Windshear map (ACI, WS, EDR, BL, ST) has a date box: type a date (dd.mm.yyyy) or pick it from the calendar to see that whole day, for example yesterday's. **Live** goes back to the last hours.
- **A steadier chart window** — the Windshear chart window keeps the same size whichever view (ACI, WS, EDR, BL, ST) or BL field you choose.
- **Move the EFHK close-up** — drag the box by its *EFHK* tag (or the minimized tab) anywhere over the Live Map. Zoom it with the mouse wheel; the small ⌂ brings it back to 15 NM.
- **Crosshair on the Live Map** — the mouse is a crosshair over the map, as on the Weather page, for picking aircraft more precisely.
- **Landings and departures together** — the phone's History has *List: Both*; the departures have their runway in a light-blue box.
- **GPS pages for Full view** — the GPS Quality and Episodes pages are now open to users with the *Full view* right; others no longer see the GPS link. The user guides stay open to everyone.
- **Smoother weather maps** — on the Weather page and the phone's Weather view the slider follows the mouse or finger more smoothly, and −1h / +1h usually show the next hour at once: the hours next to the one shown are drawn ahead while you look. With *Clouds* on the maps are now much quicker too.
- **Weather follows the clock** — when the weather map shows the present hour, it now moves on to the next hour by itself as time passes; if you have chosen another hour, it stays there until you press ⟲ (Now). On the Weather page the shown hour beside the slider is now bigger and easier to read.
- **Denser temperature numbers** — with temperature *Numbers*, choose the grid: *Normal*, *Dense* (now the default) or *Very dense*; zoomed in near the airport the numbers follow the 2.5 km detail grid. On the phone: *Temperature numbers grid* in the Weather options.
- **Departures in the phone's ILS view** — with *Departures on the map: Shown*, the approach history under the strips also lists the departures, mixed with the landings as in History's *Both* (the departures' runway in a light-blue box).
- **Even quicker weather slider** — while you drag the slider, the colours and clouds are drawn a little softer, and sharp again when you let go; weather hours that someone has already opened come from the server's memory, so the page and the phone load them faster.
- **Wind in colours** — on the Weather page *Wind* is now a menu: *Barbs*, *Colours* (the wind speed in colour bands of 5 kt) or both.
- **More GNSS on the phone** — the GNSS view has *1 m* and *3 m* (day by day), and *FL band heatmap* in the GNSS options shows the flight levels day by day, as on the GPS Quality page.
- **Lighter map buttons** — the ⌂ and + / − on the maps are now see-through, on the phone's maps too.
- **GNSS on the phone** — with Full view, the phone's menu has a new **GNSS** view: how many aircraft have degraded GPS right now, the last 24 hours, degraded aircraft per hour, the live list and the spoofing indicators. Choose the zone and the window in *GNSS options*.
- **Temperature as numbers** — on the phone, *Temperature numbers* now shows the whole degrees over the whole map on its own, also without the colours; on the Weather page the Temperature menu has *Numbers*.

## v.02112026 — A second receiver, now part of the weather, a study log of Mode S and the mast, thinner lines in the mast profile, dark map buttons on the phone

- **EFHK close-up on the Live Map** — a small map at the bottom right shows the airport, its approach lines and the traffic about 15 NM around it, with its own zoom (mouse wheel, + / −) and drag; resize it from its top-left corner. It starts minimized: click *EFHK · 15 NM* to open it, ▾ to minimize. It uses the same map and labels as the Live Map, and a click on an aircraft in it selects that aircraft.
- **Receivers on the phone's Weather map** — the receivers are small triangles on the map, as on the full site; tap one for its name. *Receivers (triangles)* in the Weather options switches them off.
- **The receiving station, page 9** — now a short explanation of how several receivers make one weather: the merge in four steps, what it gives and how a receiver joins.
- **Guides: more receivers** — the Statistics guide (1.11) explains the receiver row, how the receivers are merged and who sees which receiver; the phone guide (1.44) the same in the phone's Statistics view, whose receiver panels now also fit a narrow screen.
- **Your own receiver on the Statistics page** — everyone sees *All receivers*. If a receiver is yours, its own tab appears beside it with a **yours** badge — on the phone too — with its feed in the system health and, on the Live Map (Coverage → *Per receiver*), its own coverage line beside the line of all receivers combined. Users with Full view see every receiver.
- **The receiving station: two receivers** — the station overview in the User guides has a new page 9 on the second receiver: how the two receivers are merged into one weather in the cloud, how far each one hears, and how many more replies come in low on the approach. The two-page brochure mentions the second receiver too.
- **Receivers on or off** — in the Live Map's ☂ Weather panel, *Receiver → Markers* shows or hides the receivers' triangles, with or without the coverage line; on the Weather page the new **Receivers** box does the same. The Live Map's weather panel also keeps its size now when you tick options.
- **Follow one aircraft on the Live Map** — tick **Solo** at the top of the aircraft list and select an aircraft on the map or in the list: the other traffic is hidden, its track is drawn and the map follows it. Deselect it (Esc) or untick Solo to see all traffic again.
- **The same on the Windshear map** — next to the map style (ATC / Dark / Grey) a new **ATC lbl / Std lbl** button chooses the labels, so the controller-style labels work on the street maps too and the normal labels on the ATC map. The buttons above the map no longer move when you press them. Windshear guide 2.39.
- **ATC labels on the street map** — the Live Map's former *Meteo / ATC* button is now two: **Street / ATC map** chooses the background and **Normal / ATC labels** the labels, so you can have, for example, the street map with the controller-style labels (with Hover and the extended label of the selected aircraft), or the ATC map with the normal labels. Both choices are remembered, and the buttons now stay in their places when you click them.
- **Receivers in the right place on the maps** — the blue receiver dot on the Live Map, the Weather page and the Wind Map stood at the airport (the map centre), not at the antenna. Each receiver is now marked at its real position, to about 1 km, with the same small triangle as on the coverage line: MODES-RX-01 light blue, MODES-RX-02 violet; hover for the name.
- **Turbulence lines by flight phase** — on the Windshear map, with *Departures*, *All 30NM* or *All 100NM* and **EDR** on, the new button right after EDR chooses which turbulence lines are drawn: **All** (landings and departures), **App** (landings only) or **Dep** (departures only). The summary at the lower left counts the same flights. Windshear guide 2.38.
- **Ready for a receiver on a mobile link** — when a receiver's connection stalls for a few seconds (as a 4G link can) and then delivers its backlog at once, the replies that arrive more than 2.5 s late are now left out instead of risking a reply being counted twice. The Statistics page shows them as *too late* in the *Receivers · merged* panel.
- **Each receiver's coverage on the Live Map** — with *Coverage (24 h)* on (☂ Weather → Receiver), small triangles now mark the receivers, and the new *Per receiver* draws each receiver's own coverage line in its colour (RX-01 blue, RX-02 violet) instead of their combined outline. Hover a triangle or a line for the receiver and its farthest position.
- **Two receivers, one weather** — the replies of both receivers now go into the weather together; a reply heard by both is counted once. The Statistics page opens on *All receivers* (what the weather is computed from, with a panel showing how many replies each receiver added); *MODES-RX-01* and *MODES-RX-02* show what each receiver hears alone. If one receiver goes quiet, the weather continues from the other.
- **A second receiver** — MODE-S Wind now also listens to a second receiver, *MODES-RX-02* (an AirSpy, later also a mobile station). On the Statistics page a row of buttons above the figures switches between *MODES-RX-01* (the Radarcape, from which the weather is computed) and *MODES-RX-02*: every panel then shows what that receiver hears, and its own panel tells how much of it the Radarcape heard too and how much only it heard. The weather still comes from the Radarcape alone; combining the receivers comes next. Also in the phone's Statistics view.
- **Mast study log 1.1** — a new section on the mast's own data quality: its wind directions at 217 m and 327 m are off by a nearly constant amount in every wind direction, so the large turn of the wind between them is not real; its 92-m wind reads low in south-westerly winds. The temperatures look right.
- **Mast tab steady** — the status line beside Refresh no longer pushes the page down when an older time is shown.
- **Mast profile of any time** — on the Sounding page's Mast tab, pick a date and the hour and minute (UTC) from the dropdowns, or step by 10 minutes or an hour, to see the mast's profile of that moment beside the aircraft, the model and the sounding; the time series follows. *Now* returns to the present.
- **Mast: 2 days and tidier phone choices** — the Sounding page's Mast tab has a 2-day period too; in the phone's Mast view the time-series choices (Mode S, Mast) each have their own row and no longer wrap oddly.
- **Study log: Mode S and the Kivenlahti mast** — a new document in the User guides compares the aircraft's winds and temperatures in the lowest 300 m with the FMI weather mast, the MEPS model and the radiosonde over the first week: how well they agree, the shallow evening inversions only the mast sees, and why some of the differences point at the mast itself.
- **Mast time series: Mode S alone** — the time series can now also hide the mast's own lines (*Mast: off*), so only the aircraft's hourly values and the METAR are shown; also on the phone.
- **Phone: map buttons stay dark** — in the Dark theme the + and − of the ILS view's and the Weather view's map turned white after a tap; they now keep their colour.
- **Mast profile with thinner lines** — on the Sounding page's Mast tab (and in the phone's Mast view) the profile's temperature lines and wind barbs are now as fine as in the time series, so the sources are easier to tell apart.

## v.01112026 — The temperature on the weather maps, all traffic on the Windshear map

- **Mast view on the phone** — a new *Mast* view in the phone menu: the airport's weather of now (the same box as on the Live Map, on by default), the mast's latest wind, inversion and wind shear, its profile beside the aircraft, the model and the sounding, the boundary layer's temperature and wind with the mast's 10-minute values below about 1 200 ft and the aircraft's above it (up to 3 000 ft), the mast's time series, and how the sources compare with the mast. *Mast in the charts* chooses how the mast is drawn in the boundary-layer charts: filling the lowest 1 200 ft, as narrow columns beside the aircraft's values, or off. Tap the charts for the values; a tap on the mast shows its profile of that moment. The mast can also be switched on in the phone's Time–height, EDR · WS · ACI · ST and ILS boundary-layer charts. Research data — for flight operations use the METAR / ATIS.
- **The Kivenlahti mast** — the FMI weather mast at Kivenlahti, Espoo (327 m, 24 km south-west of the airport) measures the temperature and the wind of the lowest 300 m every 10 minutes. The Sounding page has a new **Mast** view: the mast's profile beside the aircraft's (Mode S), the MEPS model and the sounding, its last 24 hours to 7 days (click a moment to see its profile; the temperatures on an inverted axis, colder up, so the levels lie as their heights; the aircraft's hourly values at the mast's top level — or all levels — as circles beside the mast's lines, and the mast as a 1-hour mean if you like), and how the sources compare. The mast can also be shown in the Time–height section (its own strip, and inside the boundary-layer fields — night inversions near the ground show clearly), in the Skew-T, in the Live Map's airport box (with its differences to the model and to Mode S) and in the Windshear page's boundary-layer chart (*Mast* button).
- **Statistics: winds with a temperature in %** — the Meteo yield panel now shows what share of the computed winds also gave a temperature.
- **Weather at EFHK now on the Live Map** — tick *Airport: Current MEPS & radar wx at EFHK* in the ☂ Weather panel: a box at the top left shows the model's wind, gust, temperature, pressure, rain, clouds (total, low, medium, high, cloud base) and fog at the airport, and the radar's rain there; a third column shows how the newest METAR differs from the model (+ = the METAR higher or warmer, − = lower or colder; wind, gust, temperature, pressure, cloud base, and the METAR's rain and fog codes), large differences in amber; « makes it one line.
- **Phone: up to date when opened again** — after the screen has been off or you have used other apps, MODE-S Wind refreshes itself: the Weather view goes to the present hour, and after more than an hour away (or after an update of the system) the page reloads itself — no need for the browser's Refresh.
- **Windshear reports on the Live Map** — under the METAR at the bottom, the Live Map now lists the METARs with a windshear group (*WS R22L* …) and the pilot reports near the airport of the last 12 hours, as on the Windshear page; when there are none, only the METAR is shown.
- **Weather values on the Live Map** — in the ☂ Weather panel tick *Hover: Weather values*, and moving the mouse over the map shows the model's weather (pressure, rain, clouds …), the radar's rain and the model wind at the pointer. Off by default.
- **Point values on the Weather page** — tick *Point values* and click anywhere on the map: a card gives the model's values at that place (pressure, wind, gust, temperature, rain, cloud …) and follows the time slider, as a tap does on the phone. Off by default.
- **A steady top bar** — the clock at the top right no longer jumps a few pixels when the number of aircraft changes.
- **Landing runway after a go-around** — hover a go-around (✈ GA) in the Windshear page's alert log: it now also tells on which runway and when the aircraft landed after it, e.g. *Landed RWY 22R at 14:33 UTC, 10 min after the go-around*.
- **GNSS jamming in the guides** — the Windshear, Sounding and EDR guides and the windshear study log now say what the jamming does to the data: about one landing in twenty, and one in eight at night, gets no Approach History record because its GNSS is still jammed at touchdown; the recorded landings are not affected.
- **Go-around mark on the Windshear map** — the red GA after a go-around's callsign flashes for the first minute and then stays steady until the next approach; it is now shown also with *Departures*, *All 30NM* and *All 100NM*.
- **Registrations and aircraft types kept up to date** — every morning the aircraft database is updated from the open tar1090-db database, so new and re-registered aircraft show their registration and type (on the maps, in the lists and in the Approach History) — also the first time they are heard.
- **Phone: EDR · WS · ACI · ST** — the view formerly called *ACI · WS · ST* has its new name, and its list of flights looks like the History view: a card per flight with its ACI, windshear, EDR and GA chips.
- **One Opacity for the weather maps** — the Weather page and the phone's Weather view have a single *Opacity* (25–100 %, 75 % as before) for rain, radar, gusts, clouds, fog and temperature; the phone's two rain / radar opacities are gone. With *Both* the radar is kept a little stronger than the model's rain.
- **Windshear map: Departures, All 30NM and All 100NM** — the *ILS Only* button now steps *ILS Only → Departures → All 30NM → All 100NM*: the climb-outs too, or every aircraft within 30 or 100 NM at any level; the EDR lines then show the departures as well.
- **Extended label in the phone's Weather view** — with the air traffic on and the ATC map style, tap an aircraft for its six-line extended label (speeds, heading, wind, temperature …), as on the ILS map; tap elsewhere to close it.
- **Documents up to date** — *EDR explained* 1.1 (the improved calculation of 31 October and where the turbulence is now shown), the windshear study log 1.9 (the check of 1 November) and *The receiving station* 1.12 in the User guides.
- **A two-page brochure** — *The receiving station (brochure)* in the User guides: MODE-S Wind on two pages, to print or pass on to anyone interested (A4; an A3 version for printing).
- **Lighter ATC map in the Light theme** — on the Live Map, the Windshear map and the phone the ATC style now has a very light grey background (it was a mid grey), nearly white but still grey beside the panels.
- **Pilot report heights** — a report like *3000/4000FT* now shows 3 000–4 000 ft in its hover (it showed 4 000 ft only).
- **Windshear reports under the METAR** — on the Windshear page the METAR box now also lists the METARs with a windshear group (*WS R22L* …) and the pilot reports near the airport of the last 12 hours, coloured as in the Approach History's *Reports* list, so they are seen at a glance; when there are none, it shows only the METAR.
- **Tidy panel edges on the Windshear map** — the chart panel at the right (ACI, WS, EDR, boundary layer, space–time) now ends exactly level with the Approach History at the left, in every view, and the Turbulence (EDR) box and the ATC legend stay fully hidden under the Approach History. The home and zoom buttons are now one row at the top left (⌂ + −), so the Approach History starts at the same height as the chart panel and is taller.
- **A smaller Approach History** — the new **«** button at its top left keeps only the time, callsign, registration, type and runway in a narrow panel, leaving more of the map free, e.g. beside a full-size boundary-layer chart. The chart panel's half-width button uses the same icons now (**»** narrower, **«** wider) instead of ½, at the panel's top right corner.
- **Windshear map opens in the ATC style** — Dark, Grey and ATC are now one button that steps through them (a narrower button bar); ATC is the default, and the page remembers if you choose Dark or Grey.
- **Calmer ATC labels** — on the Live Map and the Windshear map in the ATC style the labels are grey for all aircraft; the square stays light below 6 000 ft.
- **2 m temperature** — the Weather page and the phone's Weather view can show the MEPS model's temperature near the ground: *Colours* (bands of 2 °C, blue below freezing, then green, yellow, orange and red, with the 0 °C line) and, if you like, the whole degrees as small numbers, or *Isotherms* — lines every 2 °C, which go well together with the rain. Hover or tap for the value. It is stored from today's model runs on.

## v.31102026 — Sharper weather maps near the airport, tidier labels on the phone's approach map

- **Phone: turbulence, windshear and the boundary layer together** — *ACI · WS · ST* has a new *EDR + WS* chart, and *Boundary layer below* puts one of the boundary-layer charts (wind, temperature, headwind, its change or shear per flight) under it on the same hours — in the ILS approach view too, under its turbulence and windshear chart.
- **Smooth weather maps** — rain and snow, gusts, clouds, fog and the FMI radar are now drawn as smooth areas that follow the colour steps between the model's grid points, instead of square boxes (Weather page and phone: *Shading*, Live Map ☂ panel: *Smooth*; switch back to *Cells* any time). The values are the same — only the drawing is smoother. On the Live Map the cloud layer now shows the **total cloud cover** instead of the low cloud.
- **The selected aircraft's extended label** — on the Live Map in the ATC style, the aircraft you select shows the six-line extended label (speeds, heading, bank, wind, temperature …), the same as *Hover* shows under the mouse — in grey, with a frame around its square and without the info box. On the Windshear map the same for the aircraft whose flight strip you click.
- **The receiving station, page 8** — the overview of the station has a new page on the windshear detection with the aircraft's own ADS-B ground speed and on the boundary layer flight by flight.
- **The boundary layer flight by flight on the Windshear page and the phone** — the BL chart's button now steps on from Wind and T to *HW*, *ΔHW* and *Shear*: every landing and departure as its own column, as in the Sounding page's Time–height section, beside the low-level jet and inversion marks. On the phone they are *BL headwind*, *BL Δ headwind* and *BL shear* in *ACI · WS · ST*; tap a column for the flight.
- **Receiver coverage on the Live Map** — in the ☂ Weather panel, *Receiver → Coverage (24 h)* draws a thin light-blue line around where the receiver heard aircraft in the last 24 hours (hover it for the distance and height in that direction). And when you zoom in near the airport, the MEPS weather on the Live Map now uses the sharper 2.5 km grid, as on the Weather page.
- **Go-arounds remembered over a restart** — an aircraft that went around keeps its *2nd APP* badge, and its landing its go-around, even when the server is restarted in between (FIN20's go-around this morning was lost that way and is now restored).
- **Wind shear per flight and one flight's headwind profile** — a third flight-by-flight Time–height field, *BL shear*, colours each flight by how fast its headwind changes with height, so the shear layers at the top of an inversion or around a low-level jet show as bands. On the Windshear page a click on a landing or departure in the Approach History (WS or EDR view) opens its headwind profile from the ground up against the flights of the previous 45 minutes, with its windshear ramps and turbulence; on the phone the same chart heads an opened History card.
- **The boundary layer flight by flight** — two new Time–height fields: the headwind of every landing and departure as its own thin column (0–5 000 ft, with the runway in use along the top), and how much it differs from the flights of the previous 45 minutes — fronts, low-level jets and gusts show up within minutes instead of hour by hour. Sounding guide 3.8.
- **Windshear detection v8 switched on** — the windshear alerts and reports now use the ground speed every aircraft broadcasts by ADS-B together with both of its airspeed reports, a headwind value about every half second instead of every two. It sees short, sharp changes better (a few more advisories on gusty days). The former method is kept beside it for comparison and shown in the Approach History's hover. Windshear guide 2.26, study log 1.8.
- **Truer turbulence on climb-outs** — a few receiver messages carried a time in the future, and a departure could then read the same reply at several heights as a gust (one climb-out on 30 Oct showed moderate turbulence that was not there). Message times are now checked against the clock and every stored flight's turbulence (EDR) is recomputed once at the next start.
- **More colour on the GPS page** — the bar graphs and the FL-band ring of GPS Quality have clear, distinct colours again (a little softer than before), the ring from teal for the lowest bands to indigo for FL300+; the one-colour heatmap stays.
- **Tap for the extended label on the phone** — with ATC labels on the phone's approach map, tap an aircraft and its label grows into the six-line extended label of the big pages' Hover (speeds, heading, bank, wind, temperature, distance …), updated every 2 seconds; tap an empty place on the map to close it. Mobile guide 1.35.
- **Trail dots on the phone's ATC map** — with *Map style: ATC* and *Trails* every aircraft on the approach map now leaves the small fading dots of its last positions, as on the big pages' ATC maps (the street map keeps its trail lines). Mobile guide 1.34.
- **Dates in the Windshear alert log** — alerts and go-arounds from an earlier day now show their date (e.g. `30.10. 22:15`), and older entries fade: dimmer after 1 hour (a go-around turns from red to grey), faint after 6 hours. Point at an entry for the full date and how long ago it was. Windshear guide 2.25.
- **Approach-map labels out of the way** — on the phone's ILS map the labels now have a thin leader line and move away from each other, the aircraft, the speed vectors and the approach lines, as on the big pages' maps; before, the first aircraft on 04L / 04R had its label right over the approach line ahead of it.
- **All tracked (30 NM)** — the phone map's *All tracked* now shows every aircraft within 30 NM of the airport at any level (before 15 NM and below 5 000 ft).
- **About next to the guides** — at the top of the phone's *What's new* there is now also an **About** button after *User guides* (and each of the three links to the other two).
- **2.5 km detail near Helsinki-Vantaa** — the Weather page and the phone's Weather view now show the MEPS model on its full 2.5 km grid in a box of about 300 × 300 km around the airport when you zoom in (zoom 7 and closer): showers, rain bands, fog patches and the clouds along the coast get their real shape instead of 10 km squares. A faint dotted line marks the box; outside it the 10 km map continues. Switch it off with *Detail: Off* (phone: *Detail near EFHK: Off*). Mobile guide 1.32.

## v.30102026 — Departures and all traffic on the phone's approach map, thinner turbulence lines, clearer charts

- **Open-data credits in About** — *Special credits* now also thanks the Finnish Meteorological Institute (radiosonde soundings and weather radar) and MET Norway (the MEPS weather model), whose open data MODE-S Wind compares with and shows.
- **FMI radar on the phone's Weather view** — the new option *Rain source* (MEPS model / FMI radar / Both) shows the rain the Finnish weather radars see now at the present hour of the slider, with the model's forecast at the other hours; *Both* outlines the model's rain over the radar to compare them. Tap for the radar's rain rate. Two new opacity settings make the model's rain and the radar fainter or stronger separately. Mobile guide 1.31.
- **Windshear map labels beside the approach line** — in the ATC style the label of the first aircraft on a final no longer lies straight ahead over the approach line; all labels now keep clear of the finals, also when only one aircraft is on the approach. Windshear guide 2.24.
- **Weather on the phone** — the menu's new **Weather** view shows the MEPS weather maps from 6 hours back to 24 or 48 hours ahead (10 or 20 km grid): all hours are loaded at once, so the slider and ▶ animation run smoothly. Rain and snow, isobars, wind, gusts and clouds as on the Weather page; tap a place for its values. Optionally the live air traffic (all aircraft) on a street map or the ATC map, with ATC or standard labels. Mobile guide 1.30.
- **Calmer GPS and Statistics page buttons** — GPS Quality, GPS Episodes and the Statistics page now have the same buttons as the Windshear page: grey when off, dark blue when on.
- **Fix: Sounding page Refresh stays put** — pressing ↻ Refresh in the Time–height view no longer makes the button and the section jump; the status text just fades until the new data are in.
- **Approach history in the phone's ILS view** — under the flight strips the landings of the last 3 hours (or 6 h, or off) as in the History view, by default with their turbulence (EDR); tap a landing for its details. Mobile guide 1.29.
- **ATC map on the phone** — the ILS approach view's new option *Map style: ATC* gives the approach map the radar-display look of the Live Map and the Windshear page: a plain dark or light grey background with the coast, the airport and the approach lines, and grey aircraft. Goes well with *Labels on the map: ATC*. Mobile guide 1.28.
- **Statistics opens on Message rate** — the Statistics page now always starts with the *Message rate* chart, also after you have looked at *Data transfer*.
- **Calmer Windshear page buttons** — all buttons of the Windshear page — over the map, in the chart panel (WR, ACI, WS, EDR, BL, ST, ½ …), the Approach History, the statistics (Live, Yest, 1w) and the ILS profile (Barbs, Hi, Auto, Val, HW, Trk, Zoom) — are now alike: grey when off, dark blue when on (as ATC was), instead of amber, teal, magenta, purple and blue.
- **Grey ATC symbols on the Windshear map** — in the ATC style the aircraft whose wind barbs the profile shows is no longer yellow (blue in Light): it is grey like the others, as on the Live Map. Its flight strip still shows which one it is.
- **Windshear charts no longer cover the alert title** — on the Windshear page the ACI, EDR and BL charts are now the same height as the WS chart, so they stay above the *Windshear alert* title on a 1920 × 1080 screen, and the chart no longer changes height by itself after switching view.
- **Go-around runway in the aircraft types** — pointing at a type's red **GA** badge now shows each go-around with its own runway, time and height, then the landing runway: `go-around RWY 22L 08:43 at 1,725 ft` / `landed RWY 22L 08:57`. Windshear guide 2.22.
- **Turbulence on the Windshear map** — the new **EDR** button in the map bar (off at the start, then 30 min or 1 h) colours the paths of the recent landings on the finals by their turbulence, as on the phone: thin lines, green smooth, yellow light, orange moderate, red severe, the roughest piece on top, and a short summary at the lower left. Windshear guide 2.21.
- **ATC labels on the phone's approach map** — the new option *Labels on the map: ATC* gives every aircraft the three-line label of the ATC view in a small font: callsign / level and selected level (`007↓020`) / speed and type (`14 A320`). Mobile guide 1.27.
- **Half-width charts on the Windshear page** — the new **½** button next to the chart range makes the ACI, WS, EDR, BL and ST charts half as wide, so more of the map (and the ATC view) is free; up to 12 hours of data. Click again for the full width. Windshear guide 2.20.
- **Selected altitude written the same everywhere** — the Windshear map's *Full* labels and the phone's *Selected altitude* now use the Live Map's form: `FL120-A030` descending from FL120 to 3 000 ft, `A023+A050` climbing to 5 000 ft, `FL390=FL390` level (before `A023+020`).
- **Receiving-station overview, page 7: the extended label** — the ATC-style map page now shows Hover with live traffic of this afternoon: an A321 turning towards the final at 25° of bank, its six-line label with airspeeds, heading, bank and tailwind (User guides: *The receiving station*, version 1.8).
- **Hover for an extended ATC label** — in the ATC style of the Live Map and the Windshear map, the new **Hover** button (off at the start) makes the label of the aircraft under the mouse grow into six lines, as on a controller's display: also the selected level, vertical rate and autopilot mode, true and indicated airspeed and Mach, magnetic heading and track, drift and bank angle, wind with head- and crosswind, temperature, distance from the airport, NACp and squawk — what the receiver has just heard, updated every 2 s. Windshear guide 2.18.
- **Windshear map remembers where you left it** — position and zoom are kept in your browser; the **⌂** button beside the zoom buttons brings it back to the airport.
- **Windshear detection v8 on trial** — a sharper version of the windshear detection now runs beside the current one for a week, without alerts: it also uses the ground speed the aircraft broadcast twice a second and the second airspeed register, so it gets about twice as many headwind values. Its result shows in the Approach History when you point at a flight (*v8 (shadow)*). Study log 1.7, Windshear guide 2.16.
- **Tidier Windshear alert header** — the *ⓘ v2* link to the old, retired windshear algorithms is gone (their description is still in the User guides); next to the **?** of the Windshear guide a **? EDR** now opens *EDR explained*.
- **Receiving-station overview, page 7** — a new page on the ATC-style map for readers with an air traffic control background: how a full label is read, with live traffic of 30 October (User guides: *The receiving station*, version 1.7).
- **Calmer GPS pages** — GPS Quality and GPS Episodes now use softer colours, as the Flights page: muted signal colours, a one-colour heatmap, outlined tags and lighter episode lines on the map.
- **Statistics chart opens at 24 h** — the *Message rate* and *Data transfer* chart now shows the last 24 hours by default (before 1 h).
- **ATC style on the Windshear map too** — the Windshear map's **ATC** button now gives the same radar-display look as the Live Map (it replaces the old ATC and Black backgrounds), with **Rings** for range rings, and a new **Hist** button adds history plots in every map style. Windshear user guide 2.14.
- **ATC style on the Live Map** — the new **Style** button switches the map to a radar-display look: no street map, the airport, the approach lines, the coastline and range rings, light and grey symbols and labels in three lines (callsign / level and selected level / speed and type) with a leader line, kept apart automatically. Range rings around the airport with the **Rings** button (off, every 5 or 10 NM). A research display, not for controlling traffic.
- **Live Map like a radar display** — the aircraft are open squares (as on the Windshear map) with small square history plots behind them instead of the round dots. **Hist** chooses how many plots (off, 5, 10, 20 — about 30 s to 2 min) and **Vec** shows speed vectors: where each aircraft will be in 30 s, 1 min or 2 min.
- **New guide: EDR explained** — what the turbulence number EDR is, how aviation and the Hong Kong Observatory use it, and how MODE-S Wind computes it from the aircraft's replies, with the first results at Helsinki-Vantaa (User guides tab).
- **Pages open in the same tab** — the navigation no longer opens every page in a tab of its own; Ctrl- or middle-click still gives a new tab.
- **Selected altitude in the Live Map list** — after the altitude, the altitude set on the autopilot: `FL120-A030` descending to 3 000 ft, `FL120-FL080` descending to FL080, `FL108+FL380` climbing to FL380, `FL390=FL390` level.
- **Live Map labels like the Windshear map** — the new **Lbl** button steps the labels: off, callsign, registration, ICAO24, type, callsign + altitude (A023 / FL061), + type, and full with the autopilot's selected altitude (A023+A050, FL061-FL070).
- **Boundary-layer temperature to 5 000 ft** — the temperatures of the climb-outs now reach 5 000 ft (before 3 000 ft) in the time–height section and the BL charts; the hours since yesterday evening are filled in at the update. At night few aircraft depart, so the upper part is often empty then.
- **Receiving-station overview updated** — page 5 now shows the phone's approach map with the turbulence (EDR) of the last hour (User guides: *The receiving station*, version 1.6).
- **Go-arounds in the aircraft types** — on the Windshear page's statistics a type with a go-around gets a red **GA** badge; point at it to see those landings.
- **GA on the Windshear map** — after a go-around the aircraft's label shows a flashing red **GA** until it turns onto its next approach or leaves the map as a climb-out.
- **Fix: the boundary-layer chart kept jumping wider** — on the Windshear page the BL chart widened for a moment when the last hour had both a low-level jet and an inversion; it now keeps its width.
- **Calmer Windshear map labels** — callsign and altitude in the same size; the selected aircraft's square is smaller and only lightly marked.
- **Label levels on the Windshear map** — the new **Lbl** button steps the labels: callsign · type · callsign + altitude · + type · full (also the autopilot's selected altitude, `A023+020`).
- **Windshear landings in the aircraft types** — on the Windshear page's statistics a type with a windshear report (ADV, WSA, MBA) in the period is coloured and gets a badge (e.g. `WSA` `ADV×5`); point at it to see those landings and what raised the alert.
- **Trails under Speed vectors** — in the phone's ILS approach options the *Trails* switch is now right under *Speed vectors*.
- **What's new at the top of the phone menu** — next to the *MODE-S Wind* title, with the red dot when there is something new (it is still in *General* too). From *What's new*, the **User guides** button next to the title opens the guides.
- **Aircraft type on the phone's approach map** — *Aircraft type on the map: On* shows the type after the callsign (`FIN456 AT75`); with it or the selected altitude on, the labels and squares are a little smaller so that everything fits.
- **Selected altitude on the phone** — with *Selected altitude: On* the ILS approach view shows after each altitude the altitude the pilots have set on the autopilot panel, when the aircraft sends it: `A023+020` is at 2 300 ft, climbing (+) or descending (−), with 2 000 ft set.
- **Lighter selection on the phone's approach map** — the selected aircraft now has a thin white frame of the same size as the other approach traffic, and its label is like the others.
- **Clearer charts on the Windshear page** — the buttons under the chart now show less at a time: **ACI** the approach conditions with the turbulence (EDR) below them, so the two can be compared; **WS** the windshear alone; **EDR** the turbulence above the windshear.
- **WS + EDR chart on the phone** — the ILS approach view now shows by default a chart of the turbulence and the windshear of every landing and departure under the profile or the map (*Chart under the view*: WS + EDR, WS + ACI or Off), for 3, 6 or 12 hours (*Chart range*).
- **Thinner turbulence lines on the phone's approach map** — the turbulence (EDR) colours no longer cover the aircraft and their labels, and the departures' turbulence is drawn only when *Departures on the map* is *Shown*.
- **Departures on the phone's approach map** — with *Departures: Shown* the ILS approach map now shows every climb-out within 15 NM, with its runway (`22R↑`); before, almost none appeared. *All tracked (15 NM)* likewise shows all traffic in the area, also aircraft that are climbing.

## v.29102026 — The boundary layer (low-level jet, inversion) — also in the Sounding page's time–height section, the windshear reports and on the Skew-T, turbulence in the Approach History, turbulence (EDR) of every landing and departure, METARs and pilot reports, altitudes as ATC sees them on the phone, speed vectors, more room for the strips, the WS + ACI chart in the ILS view, landed aircraft leave sooner, a new Flights page

- **The receiving station overview, page 6** — the A4 / A3 overview (User guides) has a new page on turbulence (EDR) and the boundary layer: what they are, how MODE-S Wind measures them from the aircraft's replies, the first results and where to find them.
- **Windshear page map, lighter labels** — the selected aircraft has a thin white frame of the same size as the other approach traffic, and the callsigns are no longer bold.
- **Flights page in calmer colours** — the list now looks like the Approach History on the Windshear page, and the charts and the map track use softer colours.
- **Live Map: landed aircraft leave sooner** — an aircraft that has landed at the airport fades out 15 s after its last new position and is gone after 30 s, instead of staying on the map for many minutes (as already on the Windshear page and the phone).
- **The Flights page redesigned**: the flights on the left and the chosen flight on the right — its track on the map with wind barbs, the wind and temperature against altitude, the charts along the flight and the observations; hover a chart or a row to see the point on the map. One search box finds a callsign, an aircraft address or a registration (OH-ATI), and Landings / Departures / Soundings pick those flights, with the runway, the approach conditions, turbulence and windshear report of each landing or departure. The temperature now shows for most flights (it was mostly empty).
- **Registration database in the system health**: the Statistics page has a new health dot, **Reg. DB**, telling whether the optional aircraft registration database (BaseStation.sqb) is in use — green with the number of aircraft in it, a grey ring when it is not installed. It turns green within 5 minutes of placing the file, without a restart.
- **The boundary layer** — research: hour by hour the wind from the ground to 5 000 ft near the airport, the **low-level jet** (a band of strong wind a few hundred metres up, mostly at night) and the **surface inversion** (air above warmer than at the ground, on calm clear nights). On the Windshear page the Wind Rose panel has a new **BL** button (with **Wind / T** for the temperature), on the phone *ACI · WS · ST* has *Boundary layer · wind* and *· temperature*, and the ILS approach view a line under the aircraft, e.g. *LLJ 1750 ft · 20 kt* and *surface INV +8 K*.
- **Turbulence (EDR) in the Approach History**: the Windshear page's Approach History has a new view, **EDR** — how turbulent each landing and departure was, coloured by the ICAO classes (light from 0.10, moderate from 0.20), with a filter to list only the bumpy ones. On the phone each History card shows an **EDR** chip, and *Show: Turbulence* lists the values. Research — an average over the approach.
- **The boundary layer at the time of a windshear report**: an alert that happened during a low-level jet or a surface inversion gets a small **LLJ** / **INV** tag, and its details tell what the boundary layer was like then — in the alert log, the Approach History and the phone's History cards.
- **Low-level jet and inversion on the Skew-T**: with the **Airport** profile on, the Skew-T marks the low-level jet (◆ with its speed) and the surface inversion (a red bracket from the ground to its top) — on the Live Map, the Sounding page and the phone.
- **Departures followed higher**: climb-outs are now recorded up to 5 000 ft, so most departures get a turbulence value too.
- **Theme: Dark, Light or Auto** — the theme button at the top of every page is now an icon next to the clock, as on the phone: moon Dark, sun Light, half circle **Auto**, which follows your computer's light or dark setting. Auto is the new default; a click changes it, and your choice is remembered.
- **The Windshear page map looks like a radar screen**: open squares in the colour of the wind source, and labels in a radar-label font with the callsign over the altitude as ATC shows it (**A023**, **FL061**) and an arrow when climbing or descending; the speed vectors are on (30 s) from the start.
- **Departures stay hidden on the phone's approach map** (when *Departures* is *Hidden*) for their whole climb — before, they could appear above 3 300 ft, or when they turned across another runway's final.
- The guides explain them: Windshear (version 2.9), the phone guide (version 1.20) and the Skew-T guide (version 4.9). The windshear **study log** (version 1.6) adds what the turbulence and the boundary layer showed: the windshear flags of October came in turbulent air, and were rare in the calm, stable hours.
- **The boundary layer in the time–height section** (Sounding page and phone): two new fields, *Boundary layer · wind* and *· temperature*, show the lowest 5 000 ft at the airport for up to 14 days — the low-level jet as ◆ with its speed, the surface inversion in red. The new *Boundary layer* tick box draws the jet and the inversion on any other field, e.g. the lapse rate. Explained in the Sounding page guide (version 3.6) and the phone guide (version 1.19).
- **Turbulence (EDR)** — research: MODE-S Wind now works out how turbulent the air was for every landing and departure, from the aircraft's own Mode S replies, as the international turbulence measure EDR (ICAO: light from 0.10, moderate from 0.20, severe from 0.45). On the Windshear page the Wind Rose panel has a new **EDR** button and on the phone *ACI · WS · ST* a new choice **ACI + EDR + WS**: the approach conditions, the turbulence and the windshear on one time axis. On the phone's ILS approach map, *Turbulence on the map* (Off by default, 30 min or 1 h) colours the paths of the latest landings and departures by their turbulence, with a summary line under the aircraft.
- **METARs and pilot reports**: MODE-S Wind now keeps every METAR of Helsinki-Vantaa, and the pilot reports (ARS, WXREP) and SIGMETs of the FMI aviation weather service. When a METAR reports windshear (**WS R22L**) or a pilot reports windshear, turbulence or an inversion near the airport, the *ACI + windshear* chart shows it — an amber bar for the METAR, a **P** for the pilot report — so you can compare it with what the landings and departures showed. The messages themselves: on the Windshear page **Apch Hist › Reports**, on the phone **History › METAR & reports**; *WS & near* keeps only the windshear METARs and the pilot reports near the airport, *WS archive* the same for every date stored (also years back once the history has been loaded).
- **Altitudes as a controller sees them** (ILS approach on the phone): the map, the strips and the selected aircraft show the altitude as on a radar label — **A023** is 2 300 ft above sea level on today's QNH, above 5 000 ft the flight level (**FL061**). The map's altitudes are now corrected for the air pressure, as the Windshear page's profile already was.
- **The approach map looks like a radar screen**: each aircraft is an open square in the colour of its wind source, the selected one framed in white, with just its callsign and altitude.
- **Speed vectors** (phone and Windshear page): as on a radar screen, a line from each aircraft to where it will be in 30 seconds, 1 or 2 minutes — the faster it flies, the longer the line. On the phone: menu › ILS approach options › *Speed vectors*; on the Windshear page the **Vec** button above the map. Off by default.
- **Departures on the phone's map if you want them**: menu › ILS approach options › *Departures on the map* — Hidden (default) or Shown, marked with their runway and an arrow (`22R↑`). On the Windshear page the map shows no departures.
- **A smaller dot for the chosen aircraft** on the phone's ILS profile — the same size as the others, marked by its ring.
- **Lighter labels on the phone's approach map**: the callsigns are no longer bold (only the selected aircraft's is), and in the light theme the label plates are see-through, so the map under them stays visible.
- **More room for the flight strips**: with *Show: Both* the profile is lower and with *Show: Map* the map is smaller, so three or four strips fit under them on a phone.
- **WS + ACI chart in the ILS approach view**: the menu has a new option *WS + ACI chart* (Off, 3 h, 6 h). Switched on, the approach conditions and windshear chart of the last hours is shown under the profile or the map, before the strips.
- **Landed aircraft leave sooner** (Windshear page and phone): an aircraft that has landed used to stay on the map and in the strips for about a minute and a half. Now it fades 15 seconds after its last position near the runway (**LANDED?**) and goes after 30 seconds.
- The *MODE-S Wind on a phone* guide (version 1.15) and the Windshear guide (version 2.4) explain them.

## v.28102026 — History, space–time, Statistics and an approach map on the phone; a better search; maps remember their view; Pi or Server; signal chart

- **MODE-S Wind on your phone (`/app`): History** — a new tile shows the landings or the departures of the last hour to a day, or of any date, as cards: time, flight, type, runway, the ACI and windshear level, and a strip with the headwind (or crosswind, or wind) in each height band. The runway is shown in a small frame, lined up from card to card. Tap a card for all its bands and its reports. The search field on top finds a callsign, registration or aircraft type, e.g. *FIN7*, *OH-LX* or *AT75*.
- **Space–time on the phone**: the *ACI · WS · ST* tile (until now *ACI & WS*) has a third choice, **Space–time** — the same diagram as on the Windshear page, showing how the wind changes move through the successive flights. Tap a cell for its flights.
- **ACI · WS · ST — the list under the chart follows your choice**: it now lists the flights of the chosen period (before, always the latest 15 landings) — with *ACI + windshear* the departures too, with *Space–time* the flights of the diagram, or of the cell you tap. 15 rows, **Show all** for the rest, and **Landings / Departures in History** open the History view with the same period.
- **Approach History search** on the Windshear page: the box now finds a callsign, registration, aircraft type or ICAO address anywhere in the text (before only the beginning of a registration).
- Lighter on mobile data: the landings list now comes compressed and, for the phone, without the details it does not show.
- **A map in the phone's ILS approach view**: the aircraft on the approach are now also shown on a map above the glideslope profile (beside it when the phone is turned), as on the Windshear page — a small square with callsign and altitude (easy to read in both themes), the ILS lines and the airport. Tap an aircraft on the map to see its wind barbs on the profile. In the menu, *Show* chooses Profile, Map or Both, and *Aircraft on the map* also the other aircraft near the airport. The map stays where you leave it; the house button takes you back to the airport.
- **Statistics on the phone**: a new **Statistics** tile in `/app` shows what the receiver hears — the message rate (and the data transfer), the downlink formats, the meteo yield and the range rings, for the last 24 hours (or 10 min, 1 h, 7 d). In the menu's *Statistics options* you choose which sections are shown: signal strength, Comm-B registers, ADS-B type codes, reply cadence, the Radarcape receiver, the interrogators and the system health can be switched on. Each panel's explanation is folded under *About this panel*; tap the range rings for the farthest aircraft in that direction.
- **The time in UTC on the phone**: all times in MODE-S Wind are UTC (two hours behind Finnish time in winter), so `/app` now shows the current UTC time at the top right.
- **Light, dark or automatic on the phone**: the theme button at the top right of `/app` has three settings — **Dark** (moon), **Light** (sun) and **Auto** (half circle), which follows your phone's own dark / light setting, also when it changes in the evening. Each tap steps to the next one. Auto is used until you choose one.
- **About** now also tells about the two sites: the cloud server that serves you, and the Raspberry Pi station at the receiver that keeps observing even without the internet.
- **About and all the user guides on the phone**: the menu's *General* section now has **About** (the same as on the full site) and **User guides** — every guide, e.g. the Windshear guide or the windshear study log, opens as PDF on the phone.
- The *MODE-S Wind on a phone* user guide (version 1.11) has the new views.
- **The login is remembered**: after you log in, the browser remembers it for 30 days (renewed while you use MODE-S Wind) — the phone no longer asks for the user name and password again after the screen has been off, and the computer not after the browser has been closed. A new password logs you in again once.
- **What's new on the phone**: these notes are now also in `/app` — menu › *General* › **What's new**. A small red dot on the ☰ button tells when there is something new to read.
- **User guides always up to date**: a guide opened from the *User guides* list (also on the phone) is now always its newest version — before, a phone could keep showing a copy it had saved earlier.
- **The receiving station overview** (in the *User guides* tab) has a fifth page: **MODE-S Wind on your phone** — how to open `/app` (with a QR code to scan), pictures of the Skew-T, the ILS approach, the approach conditions and windshear chart and the Statistics on a phone, and what each view shows.
- **Windshear alerts: the change must be at least 14 kt**: a windshear alert (WSA) from a headwind ramp now needs the headwind itself to change by at least 14 kt, as at Hong Kong. Before, a short, sharp change of only 11 kt over 400 m could become a WSA; it is now an advisory (ADV). Since 9 October this changes two of the three ramp alerts (both on 26 October). The Windshear user guide (version 2.1) and the study log (version 1.5) explain it.
- **Windshear alerts in the controllers' short form**: each alert now also reads like the messages that airport windshear systems give to the tower — e.g. **15A WSA 15K+ 2MF** is *"Runway one five arrival, windshear alert, one five knot gain, two mile final"*, and **22RD WSA 15K- 1400FT** a 15-kt loss on the runway 22R climb-out at 1400 ft. You see it in the alert banner, the alert log and the ILS profile on the Windshear page, and in the ILS approach view on the phone; point at it (or at the WSA badge) for the spoken form. ADV is our own *advisory* level. They are marked **research**: MODE-S Wind is a research system, not an operational windshear alert. The Windshear user guide (version 2.2) explains the message.
- **The receiving station overview**: its windshear page now has the 14-kt rule and the new alert message with its spoken form.
- **Windshear study log (version 1.4)**: a comparison with the Hong Kong Observatory's lidar windshear method — what their papers say, how our alerts would look with their 14-kt alert rule (two of the three windshear alerts since 9 October would have been advisories), a diagram of every ramp's size against its length, and how much of the time an alert is in force (rarely: about 0.3 % of the time for a windshear alert).
- **Windshear study log (version 1.3)**: the first night of the trial ramps along the climb-outs — a night-time low-level jet over Helsinki-Vantaa, which the departures climbed straight into, and what that means before the departure ramps may give alerts.
- **Live Map, Wind Map and Weather remember where you were**: the map now opens with the same zoom and position you left it at. The new **⌂** button under the + / − buttons takes you back to the receiver.
- **Statistics page — Pi or Server**: the last health dot shows the computer the page runs on. On the cloud server it is now called **Server** (it never showed the receiving station's Pi there); on the Raspberry Pi it is still **Pi**. The Statistics user guide (version 1.7) explains it.
- **Statistics page — signal strength chart**: the chart now spans only the levels the receiver actually reports (here about −28 to 0 dBFS instead of −50 to 0), so the bars fill the chart and the scale is readable. The Statistics user guide (version 1.8) has the new picture.

## v.27102026 — Windshear alerts confirmed or isolated; departures compared fairly

- **Statistics page: data transfer** — a new tab **Data transfer** beside *Message rate* shows how much data the server moves: what it receives from the receiver (the raw Beast stream, the aircraft list), what it sends to the users, and everything through its network connection — now, today, yesterday, the last 7 days and this month, with an estimate for the whole month, and as a chart per minute, hour or day. The Statistics user guide (version 1.5) explains it.
- **Windshear page — confirmed or isolated**: a shear layer or a front is met by every aircraft that passes it, a turbulent eddy in strong wind by just one. Each ramp alert now shows whether the other landings on the same runway within 15 minutes saw the same: **✓2** = seen by two of them, **iso** = by none (probably turbulence), **iso?** = the landings after it are not known yet. Shown in the alert log and the Approach History *WS* view (hover for the details); the alert level itself does not change.
- **Fairer comparison of departures**: the aircraft's airspeed reads a little differently on approach and in the climb — departures showed about 3 kt more headwind than the landings at the same height, which made many departures look like a windshear advisory with "more headwind". Departures are now compared with the other departures (and landings with landings), or the difference is removed first. Fewer false departure advisories.
- The Windshear user guide (version 1.8) explains both, with the turbulent southerly day of 26 October as an example.
- **New: the windshear study log** (in the *User guides* tab) — how the windshear detection has developed and why: from the six first algorithms to the Hong Kong Observatory's method and each change since, with the checks of the collected data. Written for meteorologists and scientists, and kept up to date as the study goes on.
- **The receiving station** overview (in the *User guides* tab): three A4 pages with photos of the antenna, receiver and workstation, how the aircraft's replies become wind and temperature, the calibrations and the pages — and now also a page on the windshear detection and the ongoing study, and one on the two sites: the station at the receiver and the new cloud server.
- **New address: https://mode-s-wind.oh2gax.org** — MODE-S Wind now runs on a cloud server with a secure address; on a phone use **https://mode-s-wind.oh2gax.org/app** (and *Add to Home Screen* again from there). Please update your bookmarks and log in there with your personal user name and password. The old address shows a notice with the new one, and **Open this page there** takes you to the same page.
- **Windshear — space–time diagram**: a new **ST** button beside WR / ACI / WS shows how the wind changes move through the successive landings and departures — height upwards, time to the right, blue where the headwind dropped compared with the flights before, red where it rose. A front shows as a coloured streak through the flights, turbulence as scattered single cells. Hover a cell for its flights.
- **Windshear — departures in the history**: the Approach History has a **Landings | Departures** switch; the departures show the wind of each climb-out per height band and, in the WS view, their windshear report.
- **Departure ramps on trial**: the headwind-ramp analysis of the landings now also runs along each climb-out, as a trial without alerts (shown in italics in the departures' WS view) — they will alert only after the data has shown that they work. The Windshear user guide (2.0) and the study log (1.2) explain it.
- **Windshear page opens ready to watch the approaches**: on your first visit the ILS profile shows the wind barbs of the lowest aircraft (**Barbs**, **Hi**, **Auto**, **HW**), the **Approach History** is open and the **ACI** chart covers 12 hours. Whatever you change — barb buttons, Approach History open or closed, the chart view and range — is remembered in your browser for the next visit.
- **Windshear — turboprop departures**: the ATR 72's climb-out winds vary more than those of the jets (it accelerates, retracts its flaps and turns at 1 200–1 800 ft), so its departures got a band advisory five times as often. For turboprop departures the band limits are now 13 kt (advisory) and 19.5 kt (windshear alert) instead of 10 and 15 kt; jets and all landings are unchanged. About half as many false departure advisories. The Windshear user guide (1.9) and the windshear study log (1.1) explain it.
- **System health**: the **Calibrations** dot on the Statistics page now also turns amber when the magnetic declination model is missing on the server. The aircraft report their magnetic heading; the wind needs the true one, and without the model the winds far from the airport are a few knots less accurate. This happened unnoticed for a few hours on 27 October and is now shown at once (Statistics user guide 1.6).
- **Maintenance page — database snapshots**: a snapshot can now be written **compressed (gzip)**, about half the size, and the snapshots and monthly archive files have a **Download** button, so a copy of the database for analysis is a click away; old snapshots can be deleted there.
- **Behind the scenes**: MODE-S Wind can now also run on a cloud server with a secure **https://** address, fed live from the same receiver as the home station; it is updated from GitHub with one command, and the Radarcape receiver panel on the Statistics page works there too.

## v.26102026 — The Radarcape receiver's own status on the Statistics page; MODE-S Wind on a phone

- **MODE-S Wind on your phone: `/app`** — open the address of MODE-S Wind with `/app` at the end. One picture at a time fills the screen: the **Skew-T** (now, or any stored hour), the **Time–height** section, the live **ILS approach** — the glideslope with the aircraft on final, their trails and the wind barbs of the lowest one (tap another aircraft or its strip to follow it) — or the **approach conditions and windshear** chart with the latest landings. Everything is chosen from the **☰** menu at the top left: tap a view's tile, and its options open below as tap buttons and switches; the other views' options are one tap away. Tap the diagram for the values. Use *Add to Home Screen* in the phone's browser to get a MODE-S Wind icon that opens it full screen like an app. The small **NEW · Mobile: /app** notice in the top bar is a reminder of the address (hover it for a short explanation).
- **Statistics page: 7 days** — a fifth **7 d** window button shows the whole last week in every table, the signal histogram and the range rings, and the message-rate chart has a **7 d** view (per 10 minutes, with the date) to compare the days. It uses the hourly records already saved, so the week fills up as the history grows (it began on 25 October). The Statistics user guide (version 1.4) is updated.
- **Less mobile data in the phone's ILS view**: it now loads only the aircraft on the approach and the alerts, compressed — about a tenth of before, roughly 1–4 MB for an hour of watching. The Windshear page's live data is compressed too.
- **Radarcape receiver** panel on the Statistics page (under the range rings): is the receiver's GPS working — antenna, satellites, the 1PPS pulse and the nanosecond timestamps that MLAT and the GPS quality monitor depend on — each shown as a green, amber or red chip (hover it for the meaning); the temperature of its GPS module with the lowest and highest of the day (the module runs about 20 °C warmer than the air around it, so this is not the outside temperature), how long the receiver has been running, where its clock takes the time from, its position and height, and whether its settings are the ones this system expects.
- The **Interrogators** list on the Statistics page now ends level with the Meteo yield panel; scroll inside it for the rest of the codes.
- A new **Radarcape** dot among the system health indicators turns amber or red when the receiver's GPS or timestamps have a problem, it runs hot, a setting has changed or its status cannot be read.
- The **range rings** are centred on the receiver's own GPS position while its GPS is working well; otherwise on the antenna position set in the configuration (or the map centre).
- The Statistics user guide (version 1.2) has a new section on the receiver panel.
- New user guide **MODE-S Wind on a phone** (in the *User guides* tab, and in the phone menu under *General*); the Skew-T and Sounding page guides show the new place of the MEPS wind barbs.
- **Live Map weather overlay, Both**: the model's rain is no longer hidden under the radar — inside the radar area it is drawn as outlines (thin from 0.1 mm/h, thick from 1 mm/h; white on the dark map, dark on the light one) over the radar's colours, so you can see where the forecast expected rain and where the radar actually sees it.
- **Skew-T with MEPS**: the model's wind barbs now stand beside the aircraft's in the right margin instead of over the diagram, so the two columns of barbs and the values are side by side and the curves stay clear. On a narrow Skew-T (a phone, or with **RH** on) the labels at the top left now continue on a second line instead of disappearing under the RH strip, and the temperature lines no longer run over the barbs and values.
- **MEPS check**: the model is now compared at the places where the aircraft actually flew, not as an average over the whole area. The aircraft heights now agree with the model within a few metres (before they looked 10–25 m too low on windy days), and the wind differences at the jet levels halved.
- **Windshear advisories**: a small headwind change (10–12 kt) on final is an advisory only when it stands out from what the other aircraft of the last 45 minutes met at the same heights — the normal increase of the wind with height on a calm evening is no longer flagged. Stronger changes and the windshear and microburst alerts work as before.
- The **system health** dots no longer flicker: the Raspberry Pi dot stays green until 72 °C, and quiet night-time traffic no longer turns the feed or decoding dot amber or red.
- **RH strip (trial) on the Live Map**: each layer now shows two bars — the upper, filled one is the hour in progress (it changes as new flights come in), the lower, outlined one the last full hour, which is steadier. Hover the strip for both values. Still an experiment.
- Weather page: the **−1h** / **+1h** buttons by the time slider now show their text centred.
- Windshear page: an aircraft on its third approach (after two go-arounds) is now marked **3x APP** instead of 2x.
- **When the MEPS model data runs out**: if newer model runs have not arrived (e.g. MET Norway's server is down), the Skew-T now says up to which hour the model data reaches and from which run, and the **MEPS** health dot turns amber instead of staying green.

## v.25102026 — About window, Statistics page, go-arounds kept for 24 hours, model and aircraft winds on the Live Map

- **About**: the new button right of the version (**What's new**) opens a window with who made MODE-S Wind and how to reach him, where the receiver is, and a description for meteorologists and scientists: how the wind, temperature and pressure-surface heights are measured and verified, the derived products (temperature anomaly, lapse rate, vertical motion, vorticity, …), the new windshear detection, why the system is interesting, and special credits to Siebren de Haan (KNMI) and Junzi Sun (TU Delft, pyModeS), whose work this system builds on. On smaller screens it is a small **i**.
- The top bar now fits also on 1 280 px wide screens; below 1 550 px the clock shows the time only (hover it for the date).
- **New Statistics page**: what the receiver hears from the aircraft, updated every 10 seconds — messages per second, the message formats, which Comm-B registers the aircraft are asked for, the ADS-B messages, and **how often each aircraft answers** on final, in the terminal area and en route (the rhythm of the WAM and radar interrogations behind the wind and windshear data). It also lists the **ground interrogators** whose all-call replies are heard, so a change in the ground system shows up, and how many winds the replies give.
- **Model winds on the Live Map**: the ☂ weather panel has a new **Wind** choice — the MEPS model's 10 m wind (with gusts if you like) or its wind at **FL50, FL100, FL200, FL300, FL340 or FL390** (within about 300 km of the receiver). The barbs are drawn in a muted grey under the aircraft, so you can compare the model with the winds the aircraft measure; hover a barb for its wind and temperature. It works with the radar too.
- **Aircraft winds on the Live Map too**: under *Barbs* tick **Mode S** to draw the winds the aircraft themselves measured at the chosen flight level over the last 3 hours (or 1, 6, 12, 24 h), averaged into 50 km squares as on the Wind Map page — in colour by speed, faint where only one or two aircraft were there. Tick **MEPS model** as well to compare them with the model's grey barbs; hover a barb for the details.
- **Statistics page: signal strength, range rings and 24 hours.** A histogram of how strongly the replies arrive (for all messages or one kind, e.g. ADS-B), and **range rings** that show how far the receiver hears aircraft in each direction at high, middle and low levels — hover a sector for the farthest aircraft. The table below them gives the positions and the typical signal per distance. The **Window** now also has **24 h**.
- **Personal logins for all testers**: the shared test login is being retired. If you use it, a notice tells you until when it works — please send the author a short email (contact details in the notice and in **About**) for your own user name and password.
- **Windshear and approach conditions side by side** on the Windshear page: the Wind Rose / ACI panel has a new **WS** view — the ACI dots above and, on the same time axis below, the windshear of every landing and departure in knots (headwind loss down, gain up, with the ADV / WSA / MBA lines) and the go-arounds. Hover a mark for the flight's windshear report. In the ACI view, landings with a windshear advisory or alert now have a coloured ring. The Windshear user guide (version 1.5) shows it with the wind change of 17 October.
- **The Statistics page keeps its data over a restart** of the server: the last 24 hours (and the hour in progress at a normal restart) are there again when the server comes back; the time it was down shows as a break in the charts.
- **System health at a glance** on the Statistics page, right of the Window buttons: a green, amber or red dot for each important part — the receiver feed, the aircraft list, decoding, the database, windshear, GPS, MEPS, soundings, calibrations, METAR and the Raspberry Pi itself (temperature, power, memory, disk). Hover a dot for the reason, click for the details and the recent changes. Amber also shows when the system is running on its stored calibration because there is no new model data. On smaller screens it is one chip, e.g. *Healthy 10/10*.
- **New user guide: Mode S & ADS-B and the Statistics page** (User guides tab, or the **?** on the Statistics page): how Mode S interrogations, replies and ADS-B work, what every register contains, how to read each part of the page and what you can analyse with it — the sample rate of the wind data, changes in the radar and WAM network, the aircraft fleet, the receiver itself. The Interrogators table now also says what each code is used for (radar, WAM / multilateration, test, military). Updated the same evening (version 1.1) for the health dots, the signal strength, the range rings and the history kept over restarts.
- **GPS Quality and GPS Episodes now share one GPS link** in the top bar; switch between them with *Quality / Episodes* at the top left of the page.
- **Go-arounds stay in the Windshear alert log for 24 hours** — also when you open the page later or after a restart of the server — and are stored with the windshear level active at that moment, so they can later be compared with the alerts.
- The Windshear user guide (version 1.4) is updated for these.

## v.24102026 — New windshear detection; the old algorithms are retired; wind and gusts on the Weather page; upper-level temperatures corrected; MEPS in the Indices panel and in the Skew-T analysis

- **The six old windshear algorithms are retired.** Pairwise, Gradient, Energy, Rate, Baseline and Kinematic are no longer on the Windshear page, and the algorithm selector, the ON/OFF button and the F-factor gate are gone. A study of more than 3 000 recorded landings showed that in calm weather they mostly reacted to the normal increase of the wind with height — Energy, for example, would have warned on almost every approach. Their description is kept in the user guide *Windshear detection v1 — retired algorithms* (User guides tab), so older screenshots and notes can still be read.
- **New windshear detection (v2) runs on the server** for every aircraft on final, all the time — also when nobody has the page open. It follows each aircraft's own headwind along its path (true airspeed − ground speed, straight from the aircraft's replies) and looks for sudden changes over 0.4–4 km, and it compares each flight's wind at each height with all landings and departures of the last 45 minutes, which shows a front or gust front changing the wind between flights.
- **New alert names**, as at airports: **WS advisory (ADV)** from 10 kt, **Windshear alert (WSA)** from 15 kt and **Microburst alert (MBA)** from a 30 kt headwind loss. Choose from which level the banner, strip badge and ILS-profile band appear (default WSA, or *Banner off*).
- **The alert log keeps the last 24 hours** and is shown again when you reopen the page; hover an entry for heights, distance and the F-factor.
- **Departures count too**: every climb-out is compared with the landings and departures of the last 45 minutes — whatever runway they used — and becomes a reference for the next flights. Helsinki-Vantaa works in waves and often lands on one runway while departing from another, so during a departure wave there may be no comparable landing for half an hour; the departures now fill those gaps. Their alerts are marked *departure* (`dep` in the log). In the recorded data a departure on 22R showed the sudden wind change of 17 October ten minutes before the first landing did, and another one a 16 kt change during the frontal passage on the night of 24 October.
- **A windshear report for every landing** (and departure): the Approach History has a new **WS** view with the level, the strongest headwind loss and gain, the F-factor and the change against the earlier flights. Flights of the last weeks get their report automatically after the update.
- In the first two weeks of data (calm weather) the new detector gave no windshear alert from a single approach and advisories on about 1 % of landings — mostly real low-level wind changes such as the night inversion of 11 October. The comparison with earlier landings caught the sudden wind change on runway 22L on 17 October around 09:04 UTC. The alerts are experimental research output, not an operational warning.
- **Upper-level temperatures corrected**: the aircraft read about 0.7 K too warm at cruise levels (around FL300), found the same way against the weather model and the radiosondes. The Skew-T and the time–height section now take this off above about FL240, learnt every hour from the MEPS model comparison; the Skew-T says *upper T corr.* and the hover shows the raw value. Against the soundings the error at these levels fell from 1.3 to 1.0 K. Below FL180 nothing changes, and the checks keep the raw values.
- **Humidity (trial)**: the moisture indicator now learns its offsets from the MEPS model's humidity every hour as well as from the soundings. The check after the front showed only a weak signal below 5 000 ft and none above so far, so it stays a trial while more data is collected — for the humidity itself use the MEPS line in the RH strip.
- **User guides updated**: the Sounding and Wind Map guide (version 3.1) explains the upper-level temperature correction and the new columns of the MEPS and Sonde checks, what the humidity trial showed through the front, the MEPS column of the Indices panel and *Analysis of*; the Skew-T guide (version 4.5) the *upper T corr.* badge and hover and the analysis of the MEPS model or the sonde with its cloud layers.
- **Model data stays optional**: everything is still measured from the aircraft alone; the MEPS model is only used for comparison and to learn these two small calibrations, and without it the system keeps working with the last learnt values or the soundings.
- **MEPS in the Indices panel** (Sounding page): tick **MEPS** above the Skew-T and the panel shows the model's indices in their own column next to Mode S — with **Sonde** ticked as well, all three side by side. The model's humidity gives the indices the aircraft cannot (Showalter, K index, Total Totals, precipitable water), and its surface values come from the model itself. Values of the model or the sonde that differ clearly from Mode S are shaded; hover any value to see the difference. In *Area · now* the model column is a short forecast (*fcst*).
- **Skew-T analysis of the model or the sonde** (Live Map and Sounding page): the new **Analysis of** selector below the diagram runs the Analysis on the **MEPS** model or the **Sonde** instead of the aircraft (Mode S stays the default). The model and the sonde bring their own surface values and humidity, so the cloud base, CAPE and Lifted Index of *Full* come from them. A tag at the top left says which profile is analysed; if it is not available (box unticked, no data, no network) the analysis stays with Mode S and the tag says so. From *Stability* up, the model or sonde analysis also shades the **likely cloud layers** — where the relative humidity is 90 % or more (over ice in sub-zero air) — with their base and top, e.g. *CLOUD 3,800ft–7,800ft*.
- **Windshear engine status line**: under the Windshear Alert header a single line now shows that the detection is running on the server (green dot), how many aircraft it is analysing, how many earlier flights the comparison can use (fewer than 3 at night: *band check waiting*), how many landings and departures it has checked today with their levels, and the strongest value of the day. Hover it for the details.
- **Wind barbs right away**: the wind barbs on the Windshear page's ILS profile are now collected on the server. When you open the page, the aircraft already on final show their barbs from the whole approach so far, instead of starting empty.
- **More data for windshear research**: each landing now also stores the aircraft's own ADS-B ground speed, broadcast about twice a second, to test later whether it can make the windshear detection finer. The user guides now say that the interrogations come from Fintraffic's wide-area multilateration (WAM) network as well as radars.
- **New user guide: Windshear detection** (User guides tab, or the **?** in the *Windshear Alert* header of the Windshear page): how the new detection works and is calculated, the research it builds on, how to read the alerts, the log and the WS view of the Approach History, with the wind change of 17 October as a worked example.
- **Wind and gusts on the Weather page**: two new tick boxes show the MEPS model's wind at 10 m as wind barbs and its gusts as shading — from 25 kt through gale (34 kt) and storm (48 kt) to hurricane force. Hover the map for the wind direction and speed (kt and m/s) and the gust. After the update the last day and the forecast get the wind within about half an hour; older hours show the map without it.

## v.23102026 — Weather page, MEPS on the model's own levels and on the Wind Map

- **New Weather page**: the MEPS weather model over Scandinavia and Finland as a moving weather map — isobars with highs (H) and lows (L), rain and snow in radar-like colours and, if you like, the clouds. The time slider goes up to 7 days back and 48 hours ahead; press ▶ to watch the weather systems move, or step one hour at a time with **−1h** / **+1h**. Remember it is a model, not a radar: showers can be somewhat off in place and time.
- **Weather on the Live Map**: the new ☂ button at the top right of the map puts the weather under the aircraft — the **MEPS model** (rain and snow, low cloud, fog, isobars) or the **FMI radar** (observed rain every 5 minutes; Finland only), or **Both**: the radar's rain where the radar sees and the model's rain beyond it (Baltic states, Sweden), with the model's clouds and isobars — with an opacity slider. A dashed line marks the edge of the radar coverage. It updates by itself.
- **More cloud layers on the Weather page**: total, low, medium and high cloud and fog, and the cloud base in the hover read-out.
- **MEPS on the Skew-T in much more detail**: the model profile (the **MEPS** tick box on the Live Map and the Sounding page) is now drawn on the model's own levels — 56 levels from just above the ground up to about 190 hPa instead of the 10 standard pressure levels. Near the ground they are only 25 m apart, so the model line is a smooth curve that shows its surface inversions and the shape of the tropopause, also in the Airport zoom. If the detailed levels of an hour are missing, the old 10 levels are used and the label says *10 std levels*.
- **Model humidity in the RH strip**: with both **RH** and **MEPS** ticked, the strip beside the Skew-T also shows the model's relative humidity as a teal line, next to the aircraft moisture bars and the sonde's pink line — so you can follow every hour, also between the soundings, whether the aircraft moisture indicator sees the moist layers of a front arriving. Hover the strip for the layer averages.
- **User guides updated**: the Skew-T guide (version 4.2) and the Sounding and Wind Map guide (version 2.7) explain the model's levels, the new humidity line and the MEPS model on the Wind Map.
- **MEPS on the Wind Map**: the new **MEPS** tick box draws the weather model's winds at the chosen level as teal barbs — also where no aircraft fly — and the new compare mode **Mode S − MEPS model** shows in each cell how much the aircraft differ from the model (arrow and warmer / colder colour). Model maps of the last 7 days.
- **Personal logins**: the administrator can now give each tester their own username and password.
- **Calmer dark theme**: the Skew-T diagrams and the Windshear page's ILS profile, Wind Rose and Approach Conditions windows now have the same blue-grey background as the rest of the page instead of a darker shade.

## v.22102026 — MEPS check, What's new and user guides, geoid correction, honest moisture uncertainty

- **MEPS check** (Sounding page, new view): our aircraft profile compared every hour with the MEPS weather model (the model FMI uses; data from MET Norway) — temperature, wind and the heights of the pressure surfaces, level by level, also at night and between the soundings. It also shows how much of the difference to the Jokioinen radiosonde comes simply from the 100 km between Helsinki and Jokioinen.
- **MEPS** tick box on the Skew-T (Live Map and Sounding page): the model profile — temperature, dewpoint and winds in teal — next to the aircraft profile, with the difference in the label. On the Live Map it is the newest model forecast for the present hour. The model is published on 10 standard pressure levels only, so its lines are straight between them and it has fewer wind barbs than the aircraft profile — that is not missing data.
- **Live Map: bigger Skew-T** — the Atmosphere Profile panel now uses the full height of the page; METAR and TAF sit under the map, and the selected aircraft's details are in a smaller box (empty fields such as humidity are left out until an aircraft actually sends them).
- **User guides updated**: the Sounding and Wind Map guide (version 2.4) and the Skew-T guide (version 4) now explain the MEPS profile and the MEPS check.
- **What's new**: this window. The version of the system is shown in the top bar; a small dot on the link means there are changes you have not opened yet.
- **User guides**: the second tab of this window lists the PDF user guides with a short description; **Open PDF** opens a guide in a new browser tab. A small **?** next to the Live Map *Atmosphere Profile*, the Sounding page Skew-T and controls and the Wind Map controls opens the matching guide directly (the Wind Map one at its own section).
- **More accurate heights of the pressure surfaces**: the aircraft GNSS heights are now corrected with the geoid (the sea level is about 19 m above the GPS reference surface at Jokioinen but only 15 m east of Kotka). The Wind Map heights, the geostrophic wind and the time–height height fields are affected only slightly.
- **Moisture (trial) is more honest about its uncertainty**: a first comparison with the radiosondes showed that the indicator is a tendency, uncertain by about ±30–50 %. Uncertain cells are now drawn faint, and the hover shows how much of the uncertainty comes from the flights and how much is systematic.
- User guide (Sounding and Wind Map pages, PDF) updated to version 2.3.

## v.21102026 — Heights of the pressure surfaces, jet stream, moisture trial, faster Wind Map

- **Sounding page, Time–height section**: new colour fields **Height of the pressure surfaces**, **Height change 6 h** and **Thickness temperature check**, from the GNSS heights of the aircraft, calibrated automatically against every Jokioinen radiosonde.
- **Time–height section extras**: **Tropopause** and **Max wind** lines, each radiosonde as its own narrow column (**Sonde**), and **PNG** to save the picture.
- **Moisture (trial)**: a first experiment that shows dry / moist / humid layers between 1 000 and 15 000 ft from the aircraft heights — in the Time–height section and, with the new **RH** tick box, as a narrow strip beside the Skew-T diagram (Live Map and Sounding page) together with the radiosonde's humidity.
- **Wind Map — Jet**: the jet stream drawn as on aviation weather charts (axis line, barb flags with level and speed, change bars); **Depth** shows the levels where it is strong.
- **Wind Map — Heights, Isotherms and Section**: height contours of the pressure surface with the geostrophic wind, temperature contours at the level, and a vertical cross-section along a line you draw with two clicks.
- **Wind Map time slider**: all 24 frames are loaded at once, so dragging the slider and the ▶ animation run smoothly; maps also load much faster.
- **Sonde check**: shows the GNSS height calibration, per aircraft type and per airframe.
- Flight lists load faster; the user guide now covers the Wind Map page too.

## v.20102026 — Vertical motion and vorticity

- **Sounding page, Time–height section**: new **Vertical motion** field (rising / sinking air in cm/s, about 5 000 ft–FL200) and **Vorticity** field (the spin of the wind field: troughs and ridges).
- **Skew-T**: a dashed line now joins the airport's METAR temperature to the lowest aircraft layer, so surface inversions on calm mornings show without switching on the airport profile.
- Behind the scenes, every climb and descent is now recorded in detail for the coming height and humidity products.
- User guide updated (version 1.1).

## v.19102026 — Time–height section and the new Wind Map

- **Sounding page — Time–height section** (new view): the hourly profiles side by side over 1–14 days — temperature anomaly, 3-hour change, wind speed or lapse rate, with wind barbs and the 0 / −10 / −20 °C lines. Fronts, inversions and jet streams are seen as they pass.
- **Wind Map** rebuilt: square cells of 25 / 50 / 100 km, each aircraft counted once per cell, faint barbs where only one or two aircraft were seen, **ΔT** colouring of warm and cold air, **Isotachs** and **Streamlines**, the radiosonde at the level, **Compare** with the previous period or another level, and a **time slider** with ▶ animation over the last 24 hours.
- False GPS positions (jamming / spoofing) are removed from the Wind Map; **GNSS ok only** can leave out disturbed aircraft completely.
- New radiosondes appear sooner (about 30 minutes after launch) and are updated as the balloon climbs.
- New **Sounding page user guide** (PDF).

## v.13102026 — Clearer aircraft list and layout

- **Live Map aircraft list**: flight levels above 5 000 ft and QNH altitudes below it, the vertical rate, small ▲ / ▼ arrows for climbing and descending aircraft; no flickering scrollbar.
- **Live Map layout** adapts to large screens and tablets: the Skew-T keeps its shape.
- **Windshear page**: labels and colours readable in the Light theme; the ILS profile labels are no longer hidden behind barbs; the wind rose button is now **WR / ACI**.
- **Sounding page**: the level table is listed from the top of the profile down, like the diagram.

## v.12102026 — Radiosonde on the Skew-T and the Sonde check

- **Sonde** tick box on the Skew-T (Live Map and Sounding page): the Jokioinen radiosonde — temperature, dewpoint and winds — beside the aircraft profile, with its age and the difference from the aircraft.
- **Sounding page**: choose any stored sounding, sonde columns in the level table, a new **Indices** panel (stability indices and levels for the aircraft and the sonde side by side) and a new **Sonde check** view that measures how well the aircraft profile agrees with the radiosondes.
- **Live Map aircraft list** sorted by altitude (or A–Z), with the aircraft's heading correction.
- **Windshear page**: the map follows Light / Dark; go-arounds that begin over the runway are now counted; autopilot shown as an **AP** box.

## v.11102026 — Airport low-level profile and the new Sounding page

- **Airport** selector on the Live Map Skew-T: temperature and wind every 200 ft from the landings and departures of the last hour — as an overlay or zoomed to the lowest 5 000 ft.
- **METAR dewpoint** on the Skew-T, and with **Analysis Full** the surface parcel: cloud base (LCL), CAPE and Lifted Index.
- **Data-quality badge** on the Skew-T (GOOD / FAIR / LOW) and red rings on layers measured by only one or two aircraft.
- The **Sounding page** now uses the same Skew-T diagram as the Live Map.
- **Windshear page**: the METAR surface wind at the runway threshold on the ILS profile; approach winds low on final are more reliable.
- Skew-T user guide updated (versions 2 and 3).

## v.10102026 — Analysis on the Skew-T and heading calibration

- **Skew-T**: dry and moist adiabats, a ground line from the METAR QNH, **Smooth** (3 / 5 layers) and the **Analysis** button: tropopause, freezing level, jets, stability, turbulence and warm / cold advection.
- **Heading calibration**: the system learns each aircraft's heading error and corrects the winds — about 2 kt better on average.
- **Live Map**: registrations and aircraft types in the list and the aircraft details.
- **GPS Quality / GPS Episodes**: aircraft flagged by two or more independent spoofing checks are marked (**2+**).
- New **Skew-T user guide** (PDF).

## v.09102026 — Air temperature from every aircraft

- **Temperature from Mach and true airspeed**: almost every aircraft with wind data now gives the air temperature too, so the Skew-T profiles are full instead of nearly empty.
- **Sounding page** rebuilt: **Area · now**, **Area · hour** (hourly archive kept long-term) and **Flight**.
- **Windshear**: autopilot mark on the ILS profile and flight strips.
- **GPS Quality**: 10-minute resolution, severe vs mild degradation and spoofing indicators, with a new Severity & Spoofing panel.
- **Live Map**: the selected aircraft's track line no longer disappears; click on the map or press Esc to deselect.

## v.08102026 — One tab per page

- **Navigation**: each page opens in its own browser tab; a page that is already open is brought to the front without reloading, so your selections are kept.
- **Approach History**: a **Reg** filter shows only the landings of the registrations you type (e.g. `OH-A`).
- The approach-conditions index was tuned for turboprops, narrowbodies and widebodies.
