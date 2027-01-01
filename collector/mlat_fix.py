"""Own multilateration, step 1: position fixes (from 2026-11-19).

The pair recorder (collector/mlat_rec.py) hands every reply heard by two or
more receivers to this engine.  A reply heard by three or more receivers with
a known site gives a position:

  time base      the receivers with GPS time stamp in UTC; a constant per
                 receiver (cables, receiver delay) is learnt from aircraft
                 with good own positions.
  counter clock  a receiver without GPS time (12 MHz counter) is lined up
                 with a straight line (offset + drift) through the replies of
                 OTHER aircraft with good positions, −CLK_BACK … +DELAY s
                 around the reply — which is why a fix is made DELAY seconds
                 late.  Two or more other aircraft are the rule; from
                 2026-11-20 one is enough when it gives many references over
                 a long stretch (CLK1_*), with a wider timing error.  Short replies are stamped SHORT_NS apart from long
                 ones (the two receiver types stamp different ends).
                 From 2026-11-21 the clock is carried on for up to
                 CLK_HOLD_MAX seconds when the references stop (GNSS
                 interference: the aircraft send no usable position), along a
                 curve through the line ends of the last ten minutes and with
                 a timing error that grows with the time carried; and every
                 reference is first checked against the GPS-timed receivers
                 (REF_PAIR_NS) — a position that disagrees with them is not
                 used, whatever integrity it reports.
  height         known: the reply's pressure altitude (or the aircraft's last
                 one) plus the GNSS − barometric difference the traffic at
                 that level reports; else QNH altitude + geoid height.
  solver         east / north by Gauss–Newton on the range differences, in a
                 local east-north-up frame; three receivers leave up to two
                 solutions.
  tracker        one hypothesis per solution, a constant-velocity filter
                 each; the wrong one is dropped when its motion does not fit
                 the speed and track the aircraft reports.  The aircraft's
                 own ADS-B position is never used for its fix — only to
                 measure the error afterwards.

Everything is kept in RAM (tracks of the last KEEP_SEC); nothing is written.
All of it runs in the recorder's thread; public() is called from the web
threads.
"""
from __future__ import annotations

import logging
import math
import threading
import time
from collections import Counter, deque
from random import random as _rnd

log = logging.getLogger("modes.mlat")

C_AIR = 299_792_458.0 / 1.0003
A_WGS = 6378137.0
E2_WGS = 6.69437999014e-3
FT = 0.3048
KT = 0.514444

DELAY        = 4.0      # s: a reply is solved this late (clock references on both sides)
CLK_BACK     = 26.0     # s of references before the reply
CLK_MIN_N    = 12       # references needed for the line …
CLK_MIN_AC   = 2        # … from this many aircraft …
CLK_MIN_SPAN = 6.0      # … spanning this many seconds
CLK_MAX_SIG  = 250.0    # ns: a worse line gives no fix
# A line from ONE other aircraft (from 2026-11-20).  In thin traffic the receiver without GPS time often
# shares a single aircraft with a good position with the others: in the 07 UTC hour of 20 Nov 43 % of the
# attempts had no line, and in 70 % of those there were plenty of references, but all of one aircraft.
# Measured on two busy hours against the line of all the OTHER aircraft (56 700 comparisons, 58
# aircraft): under these conditions a one-aircraft line lies within 24 ns in half, 38 ns in 68 %, 76 ns
# in 90 % and 179 ns in 99 % of the cases; the lines that fail them within 92 / 194 / 1 067 ns (50 / 68 /
# 90 %).  Replayed on four thin hours: 34 % more fixes, the gained ones as close to the aircraft's own
# positions as the others within 40 NM (median 40 m, 90 % 199 m within 20 NM).
CLK1_MIN_N    = 60      # references of that one aircraft …
CLK1_MIN_SPAN = 15.0    # … spanning this many seconds …
CLK1_MAX_SIG  = 100.0   # … and scattered no more than this (ns)
CLK1_ADD_NS   = 40.0    # added to the receiver's timing error in such a fix (1 sigma)
CLK1_CONFIRMED = True   # from 2026-11-21: … and at least half of its references confirmed by the GPS-timed receivers
                        # (REF_PAIR_NS below): under interference an aircraft may report a good integrity with a wrong
                        # position, and a line of one aircraft has no second aircraft to show it
CLK_BIN_MAX  = 40       # references kept per second
# Hold-over (from 2026-11-21).  With GNSS interference the aircraft around stop sending usable positions for
# minutes to hours, and the counter receiver's clock has nothing to be set by.  Measured on the recording of
# 20 Nov 14 UTC - 21 Nov 07 UTC (about 900 moments with a line, the clock then predicted without the later references and
# compared with them): the 26-second line extended is off by 100-150 ns (68 %) after one minute and by 440-670 ns
# after five; a curve through the last ten minutes by 40-75 ns after one minute, 55-95 ns after two, 80-135 ns after
# three and 135-225 ns after five (the lower figure in the afternoon with many references, the higher in the evening
# and night); after ten minutes 0.4-0.6 us, which is no clock any more.  The crystal's drift wanders by 0.4-0.8 ns/s
# from one five-minute stretch to the next.  The same recording showed no jump of the sample count in 17 hours.
CLK_HOLD_MAX   = 180.0  # s: the clock is carried this long past the last reference
CLK_HOLD_KEEP  = 600.0  # s of references kept for the curve (one entry per second and aircraft)
CLK_HOLD_NS_S  = 0.75   # ns of timing error (1 sigma) added per second carried
CLK_HOLD_AFTER = 8.0    # s: a line whose last reference is older than this is replaced by the carried clock
CLK_HOLD_MAX_SIG = 100.0   # ns: entries scattered more than this around the curve carry no clock
CLK_HOLD_QUAD  = (360.0, 60)   # the curve (2nd degree): entries over at least this many seconds, this many of them
CLK_HOLD_LIN   = (60.0, 20)    # else a straight line over the last 120 s: at least this span and this many
CLK_HOLD_END   = (30.0, 10, 30)   # … and, either way, in the last 30 s before the gap: this many entries with this many replies
                                  # from two or more aircraft — or one aircraft under the conditions of a one-aircraft line
                                  # (CLK1_MIN_N replies over CLK1_MIN_SPAN seconds; CLK1_ADD_NS is then added as there)
# The steady clock (from 2026-12-30).  A counter receiver whose sample clock runs on a GPS-disciplined reference
# (RX-02's Airspy R2 with a 10 MHz GPSDO from 29 Dec 2026, 16:54 UTC) counts at GPS rate: its offset against GPS
# time is a constant until the decoder restarts.  Measured on the first night (604 738 references of 118 aircraft,
# 14.8 h): one straight line through all of it has a slope of +0.0006 ns/s (2 ns an hour); all references about ONE
# constant scatter by 71.5 ns (robust sd), as about a 26-second line; the level held from the last minutes is off
# from the level found later by 24 / 82 ns (68 / 95 %) after one minute and by 37 / 78 ns after eight hours — no
# growth with the gap.  The hold-over above cannot be given more time for this: its line / curve through the last
# ten minutes has a slope that is only noise now (the same test: 64 ns after 10 min, 234 after an hour, 2 400
# after eight).  So, for a clock that has PROVEN steady, the level is held:
#   sample   every STEADY_STEP seconds, from the references of the last STEADY_WIN: the median over the aircraft of
#            each aircraft's median offset (an aircraft counts with STEADY_AC_SEC seconds of references; a sample
#            needs STEADY_MIN_AC aircraft — one aircraft with a position a little off cannot move it);
#   proven   when the samples of the last STEADY_AVG seconds span STEADY_PROVE[0] seconds, number STEADY_PROVE[1]
#            and nearly all lie within STEADY_TOL of each other — a rate under about 0.2 ns/s.  A free-running
#            crystal (RX-02's own: 40-60 ns/s, 2 400 ns and more from one sample to the next) never passes;
#   level    the median of the samples of the last STEADY_AVG seconds;
#   used     when there is no fitted line of two or more aircraft (none, an old one, or a one-aircraft line): the
#            level with rate zero, for up to STEADY_MAX seconds past the last reference that agreed with it.  The
#            timing error grows with the time carried by the rate the clock could still have: the slope of the
#            samples kept (up to STEADY_HIST seconds of them) plus twice its standard error, at least STEADY_NS_S.
#            So the level is carried as far as the clock has shown itself steady — some 2 hours right after it is
#            proven, the whole STEADY_MAX once an hour or two of samples lie behind it — and a clock that only just
#            passes the proof (0.1 ns/s) is let go after about 40 minutes (CLK_MAX_SIG);
#   in question  when the references leave the level: in the last two minutes no aircraft agrees with it (within
#            STEADY_DROP) and two or more aircraft — at least half of them — are off it by the same amount.  The level is then NOT used (for
#            STEADY_Q_HOLD seconds past the last such second), and the time the disagreement lasts is added up:
#              - an aircraft back on the level ends it, and the sum starts from nothing — the aircraft were off, not
#                the clock;
#              - STEADY_Q_SEC seconds of it: the clock has moved (the reference signal was lost and the clock
#                drifted, or stepped) — dropped, and proven again from nothing;
#              - a pause of more than STEADY_Q_FORGET seconds also starts the sum from nothing.
#            To the afternoon of 30 Dec 2026 the level was dropped at the first such second.  That afternoon it
#            went at 13:59:07 UTC with "2 aircraft off by about 407 ns": one aircraft alone had been 310-500 ns off
#            for three minutes, a second came into view 433 ns off — and was within 5 ns of the old level two and a
#            half minutes later.  The clock had not moved.  Replies of an aircraft that has just come into view, or
#            is about to leave it, reach this receiver 0.3-0.9 us late (always late: a longer path), and with two
#            such aircraft and nobody else in a thin sky the rule took them for the clock.  After a drop the proof
#            needs STEADY_MIN_AC aircraft for twenty minutes, which a thin sky does not give: the level stayed lost;
#   dropped  at once only when the references are off by more than STEADY_JUMP for ten seconds — the decoder
#            restarted and the count began anew (not used from the third such second).  Until it is proven again,
#            as for every clock that is not steady, the rules above hold as before.  ONE aircraft off the level is
#            not the clock but the aircraft: on the first night 74 minutes had exactly one aircraft more than
#            300 ns off (up to 1.4 us, also among those the GPS-timed receivers had confirmed within their 400 ns).
#            Its references are simply not followed — until then the engine had to take such an aircraft's line
#            at night.
STEADY_ON      = True
STEADY_STEP    = 60.0
STEADY_WIN     = 300.0
STEADY_AC_SEC  = 20
STEADY_MIN_AC  = 3
STEADY_PROVE   = (1200.0, 6)
STEADY_TOL     = 250.0    # ns
STEADY_AVG     = 3600.0
STEADY_DROP    = 300.0    # ns
STEADY_JUMP    = 1e6      # ns
STEADY_Q_SEC   = 600.0    # s of disagreement (aircraft off alike, nobody on the level) before the level is dropped
STEADY_Q_HOLD  = 120.0    # s past the last such second the level is not used
STEADY_Q_GAP   = 5.0      # s: at most this much is added per check (references come second by second)
STEADY_Q_FORGET = 1800.0  # s: after a pause this long the sum starts from nothing
STEADY_MAX     = 6 * 3600.0
STEADY_HIST    = 6 * 3600.0
STEADY_NS_S    = 0.002    # ns/s
STEADY_PREFER  = False    # True: the level also in place of a fitted line of two or more aircraft (tried on the replay)
# The proof kept over a restart of the service (from 2027-01-01).  A restart makes a new engine, and the clock had to
# be proven steady again: six level samples over 20 minutes, each of three reference aircraft — hours at night —
# and until then a minute whose reference aircraft scatter gives no position (1 Jan 2027, the 21 minutes after a
# restart at 11:11 UTC: 2 530 of 19 960 attempts lost; with the proof kept 45, those of the first 12 seconds).  The
# counter of the receiver does not stop with the service, so the level is as true after the start as before it —
# provided the offsets are counted from the same base.  The recorder therefore stores, with its minute,
# steady_save(): per counter receiver the base, the steady state and the level samples; and at its start hands the
# row to steady_restore().
#   Restored only when: saved at most STKEEP_MAX_SEC ago, the same constants, main receiver and counter rate, the
#            antenna places within STKEEP_SITE_M, the values sound, the level still within its hold limit.
#   Waiting: a restored level gives no position before the sky has confirmed it (st["wait"]) — an aircraft with
#            STKEEP_N entries in the two-minute check whose median is within STKEEP_TOL of it, and not more aircraft
#            off alike than on it.  Not kept (proven anew, as before 2027): every such aircraft off and two or
#            more of them alike — at once, not after the ten minutes of the in-question rule; a new count;
#            STKEEP_WAIT_SEC of reference aircraft in view without a decision.  With no reference at all it waits.
#   Saved    only while the level is in use (not waiting, not in question, not suspected): in those states the
#            entry saved before stays, with its time.  A dropped level leaves the row at the next minute.
#   After the confirmation the engine is one that never stopped and had no reference for the length of the stop:
#   "t" (the last agreeing reference) is restored as saved, so the stated uncertainty has grown over it.
#   MLAT_STEADY_KEEP = False (config_local.py) switches it off.  Any error in saving or restoring: proven anew.
STKEEP_V        = 1
STKEEP_MAX_SEC  = 1800.0
STKEEP_N        = 10
STKEEP_TOL      = 150.0   # ns
STKEEP_WAIT_SEC = 600.0
STKEEP_SITE_M   = 3.0
# References checked against the GPS-timed receivers (from 2026-11-21).  The reply of a reference aircraft is also
# stamped by the GPS-timed receivers; the difference of their stamps must fit the position the aircraft reports.
# On the same recording the aircraft with a good reported integrity fitted within 147 ns in 90 % and 326 ns in 99 %
# of 33 000 replies, but two aircraft reported a good integrity for a few seconds with positions 24 and 37 km
# off, which spoils the line for up to half a minute.  Positions with NIC 6 (NACp still good) fitted as well as the
# good ones (90 % within 114 ns) and are used when they pass a tighter check; positions with zero integrity were
# mostly right too but with a tail tens of kilometres off, and are not used.
REF_PAIR_NS     = 400.0  # a reference whose GPS-pair time difference is this far from its position is not used
REF_LOW_NACP    = 8      # a position reported with at least this NACp …
REF_LOW_NIC     = 6      # … and at least this NIC is used when the GPS pair confirms it within …
REF_LOW_PAIR_NS = 200.0  # … this
REF_SEEN_SEC    = 60.0   # the reference count shown on the map looks this far back
# Positions that do not fit (from 2026-11-21 midday): the same check, kept for EVERY aircraft that sends a position
# and is heard by two GPS-timed receivers, whatever integrity it reports — a list for the page.  An aircraft is listed
# when the median of its last two minutes (at least PCHK_MIN_N replies) is PCHK_NS or more off: 1 us is 300 m of
# range difference, far above the 150-330 ns (90 / 99 %) of positions that are right, and the position itself is at
# least that far off (the check sees only the part across the line of sight).
PCHK_SEC, PCHK_MIN_N, PCHK_NS = 120.0, 15, 1000.0
PCHK_KEEP = 3600.0       # a listed aircraft stays in the list this long after it last failed the check
STAT_SKIP_OFF = True     # our fix is not compared with a position that is on that list at the moment (from 2026-12-04)
PCHK_OWN_M = 2000.0      # our own fix is shown beside a listed position only when it is resolved and states at most this error
SHORT_NS     = 56_000   # counter receivers: stamp of a 56-bit reply minus this
GOOD_NACP, GOOD_NIC = 8, 7
BIAS_SEC     = 600.0    # a GPS receiver's constant: median over this long …
BIAS_MIN_N   = 15       # … of the medians of the aircraft with this many replies (each aircraft counts once)
BIAS_EVERY   = 10.0     # s between recalculations
POS_MAX_AGE  = 3.0      # s: own position used as a reference
POS_LATENCY  = 0.09     # s: age of a broadcast position when sent
SIG_GPS_NS   = 25.0     # timing error of a GPS-timed receiver (measured 19 Nov 2026: about 23 ns)
SIG_CNT_NS   = 60.0     # … of a counter receiver with its line
MAX_RANGE_M  = 400e3    # solutions farther from the airport are dropped
SOLVES_PER_S = 3        # per aircraft
GATE_M       = 1500.0   # a fix belongs to a track within this + GATE_MPS × dt
GATE_MPS     = 150.0
GATE_SIGMA   = 4.0      # … or this many times the fix's expected error
# The stated error of a fix has a floor (from 2026-11-20).  expected_error() knows the timing errors only;
# near the receivers those give 20-30 m, while the fixes there are 40-45 m from the aircraft's own positions:
# within 10 NM only 23 % of the resolved fixes lay inside their stated error, beyond 20 NM 60-63 % (about two
# thirds is right for a 1-sigma radial error).  With 35 m added in quadrature it is 51 % within 10 NM, 67 % at
# 10-20 NM and 62 % overall (40 m fitted best; part of that is the error of the broadcast position itself).
# Only the value that is reported and stored: the gates and the choice between two solutions use the plain
# value, and a replay of 182 000 fixes gave the same fixes with and without it.
EXP_FLOOR_M  = 35.0
MAX_EXP_M    = 2500.0   # a fix expected to be worse than this is not made (poor geometry)
MERGE_M      = 400.0    # two hypotheses this close are one
HYP_DROP_SEC = 30.0     # a hypothesis without a fix for this long is dropped
RES_MIN_N    = 6        # fixes and seconds before a hypothesis is judged by its motion
RES_MIN_SEC  = 12.0
RES_OK_MPS   = 20.0     # motion fits the reported speed / track within this … (25 until 2026-11-23, see RES_MATCH below)
RES_SEP_MPS  = 30.0     # … and the other hypothesis is this much worse
RES_DROP_MPS = 75.0     # a single track whose motion is this far from the reported one is dropped (the mirror solution);
                        # a limit of its own from 2026-11-23 — before, three times RES_OK_MPS
VEL_FRESH    = 15.0     # s: reported speed / track used
SINGLE_OK_SEC = 60.0    # a single hypothesis this old counts as the position without a motion check …
# … but only when it really is the only one (from 2026-12-04).  With three receivers the time differences have, as a
# rule, two solutions.  When the other one lies too far away or is too poorly determined to be used (MAX_RANGE_M,
# MAX_EXP_M) it was simply left out, and the one that remained became "the position" by its age alone — for an
# aircraft far outside the receivers that is the wrong one, a slow track close to the receivers (4 Dec 2026: wide-body
# aircraft at cruise level shown 13-22 km from the airport at about 20 kt, stated error 50 m; one of them was
# 236 km away five minutes later).  Now the other
# solution is looked for as long as a single track waits, and while there is one the track stays unresolved unless
# its motion confirms it.
SINGLE_ALONE  = True     # False = as before
OTHER_EVERY   = 20.0     # s between the searches for another solution while a single track waits
OTHER_SEP_M   = 3000.0   # a solution this far from the track is another one
OTHER_MAX_M   = 600e3    # … up to this far from the airport (the starts reach 300 km) …
OTHER_RES_M   = 50.0     # … when it really solves the time differences (rms residual, m)
# A single unresolved track that hardly moves is not an aircraft (from 2026-12-04, evening).  The wrong solution of an
# aircraft far outside the receivers lies close to them and creeps along; on 15 recorded hours, of the single
# unresolved tracks that had run for half a minute at 5 000 ft or higher with an own speed under 100 kt, 1 167 were
# more than 3 km from the aircraft and 2 were within 1 km.  Such a track is not shown: no fix is counted, its points
# are taken off the map, and it comes back the moment it moves like an aircraft or is resolved.  Below SLOW_OFF_FT
# nothing is hidden (helicopters and light aircraft do fly that slowly).
# From 2026-12-05 the same holds for an unresolved track that has a second candidate: in the first night and morning
# after the change such tracks were what still crept about near the airport.  On the same 15 hours, of the
# unresolved points with a second candidate that met the three conditions, 1 257 were more than 3 km from the
# aircraft and 6 within 1 km (at 100-150 kt 140 against 18, from 150 kt 551 against 772: the limit stays).
SLOW_OFF_KT   = 100.0    # 0 = off
SLOW_OFF_FT   = 5000.0   # pressure altitude from which the rule applies
SLOW_OFF_SEC  = 30.0     # the track must have run this long
SLOW_OFF_ANY  = True     # False = single tracks only, as on 2026-12-04
# The motion check in turns (2026-11-23).  A track's own motion is the chord between the first and the last third of
# its history — a velocity averaged over 12 s and more, centred well in the past — and it was compared with the
# velocity the aircraft reports NOW (in fact 4 s after the fix: the fix is solved DELAY late).  In a turn the two
# differ by construction: nine replayed daytime hours of 19-20 Nov gave a difference of 26 m/s (median) after a turn
# against 5 m/s in straight flight, 65 % of the fixes after a turn unresolved against 5 %, and those fixes were right
# (61 m median from the aircraft's own position).  Now like is compared with like: every history point keeps the
# velocity report of its moment, and the chord is compared with the reported velocity averaged over the SAME span
# in the same way (integrated along the history's own times).  Where the reports do not cover the span the latest
# report is used as before.
# The limits after that (the same day).  With the matched comparison a right track differs from the reports by 2 m/s
# in the median (90 %: 5 m/s in straight flight, 17 after a turn; before 5 / 11 and 28 / 56), and the wrong positions
# that are still shown sit at 15 m/s and above.  So the limits could come in: accepted within 20 m/s (was 25), put in
# doubt above 30 (was 40); the drop limit stays at 75 and is a constant of its own (RES_DROP_MPS).  Replayed against
# 25 / 40 on 16 hours of 19-20 Nov and on 3 hours of 22 Nov that played no part: shown fixes more than 3 km off
# 354 -> 246 and 320 -> 245, more than 10 km 111 -> 7 and 134 -> 126; 2.2 and 2.3 % fewer fixes shown; unresolved
# 19.3 -> 21.5 and 22.2 -> 24.3 %.  A tighter pair (15 / 25) cost twice as much and gained less on the first set
# (354 -> 314) though more on the second (320 -> 191): not taken.  To be looked at again in the tuning round.
RES_MATCH      = True   # compare a track's motion with the reported velocity over the same span (False = the latest report)
RES_MATCH_N    = 4      # … when the history holds at least this many different velocity reports …
RES_MATCH_EDGE = 6.0    # … the first no later than this after its first point and the last no earlier than this before its last …
RES_MATCH_GAP  = 12.0   # … and no two reports in between are farther apart than this (s)
# The tracker of 2026-11-20 (afternoon).  On the morning of 20 Nov one aircraft was held on the wrong one of
# the two solutions for a minute and a half and shown as resolved; the trace showed three gaps, closed here:
# (1) a resolved track stayed resolved while its motion disagreed with the reported one by 30-70 m/s (only
#     above 3 x RES_OK_MPS was it dropped)                                   -> RES_DOUBT_MPS
# (2) while a track got fixes, the other solution was never looked for again -> REINIT_DOUBT
# (3) where the two solutions cross, the single fixes are poor (1 km and more) and the track's own velocity
#     swung by 100 m/s from fix to fix, so the next fix was looked for in the wrong place -> the filter (KF_*)
# and a track that had been silent for HYP_DROP_SEC was picked up again by the next fix and, being old,
# counted as resolved without a motion check                                -> STALE_DROP
# Replayed on 13 hours of 19-20 Nov (busy and thin; 115 000 resolved fixes of aircraft with a good own
# position): resolved fixes more than 3 km off 1.06 -> 0.15 %, more than 10 km 0.04 -> 0.01 %; track error in
# the map's default view 47 / 343 / 1 417 m (median / 90 / 99 %) -> 38 / 193 / 612 m; median by distance
# 35 / 32 / 92 / 463 m -> 37 / 27 / 57 / 203 m (0-10 / 10-20 / 20-40 / 40-80 NM).  The price: 5 % fewer fixes
# count as resolved (unresolved share 19.7 -> 25.6 %).
RES_DOUBT_MPS = 30.0    # a resolved track whose motion is this far from the reported one is unresolved again (0 = off;
                        # 40 until 2026-11-23)
REINIT_DOUBT  = True    # … and the other solutions are looked for again
RES_MIN_JUDGED = 6      # both hypotheses must have been compared with the reported motion this often before one is chosen
STALE_DROP   = True     # a hypothesis silent for HYP_DROP_SEC is dropped before the next fix, not revived by it
KF_ON        = True     # the track is a filter (position and velocity) that weighs each fix by its error ellipse
KF_ACC       = 2.0      # m/s²: how hard an aircraft may accelerate or turn between fixes (process noise)
KF_R_SCALE   = 1.5      # the fixes of one second share their clock errors: their stated error counts this many times
KF_VEL_SIG   = 20.0     # m/s per axis: the reported speed / track as a measurement of the track's velocity (0 = not
                        # used; 12 smooths more — 36 / 167 / 547 m — but holds a wrong track longer: 0.22 % beyond 3 km)
KF_VEL_AGE   = 6.0      # s: … when it is at most this old
# The 24-hour replay of the map (from 2026-11-20): one point of each aircraft's shown track every REPLAY_STEP
# seconds is handed to the recorder, which stores it in data/mlat.db (collector/mlat_rec.py, table mlat_trk)
REPLAY_STEP  = 2.0
REPLAY_BUF   = 30000    # points held if the recorder does not fetch them (about half an hour of busy traffic)
TRACK_STEP   = 2.0      # s between stored track points
KEEP_SEC     = 3600.0   # tracks kept
STAT_SEC     = 600.0    # window of the error statistics
GMB_BAND_FT  = 2000
GMB_KEEP_SEC = 1800.0
GEOID_M      = 18.0     # geoid above the ellipsoid in southern Finland (fallback height)
BANDS_NM     = (10, 20, 40, 80)


def ecef(lat, lon, h):
    la, lo = math.radians(lat), math.radians(lon)
    s, c = math.sin(la), math.cos(la)
    n = A_WGS / math.sqrt(1.0 - E2_WGS * s * s)
    return ((n + h) * c * math.cos(lo), (n + h) * c * math.sin(lo), (n * (1.0 - E2_WGS) + h) * s)


def _med(v):
    s = sorted(v)
    n = len(s)
    return None if not n else (s[n // 2] if n % 2 else 0.5 * (s[n // 2 - 1] + s[n // 2]))


def _pct(s, q):
    return None if not s else s[min(len(s) - 1, int(q * len(s)))]


def _polyfit(xs, ys, deg: int):
    """Least-squares c0 + c1 x + c2 x² (c2 = 0 for deg 1) or None.  x is scaled inside for the conditioning."""
    n = len(xs)
    if n < deg + 1:
        return None
    k = 100.0
    u = [x / k for x in xs]
    s1 = sum(u)
    s2 = sum(v * v for v in u)
    y0 = sum(ys)
    y1 = sum(v * y for v, y in zip(u, ys))
    if deg == 1:
        det = n * s2 - s1 * s1
        if abs(det) < 1e-9:
            return None
        c1 = (n * y1 - s1 * y0) / det
        return ((y0 - c1 * s1) / n, c1 / k, 0.0)
    s3 = sum(v ** 3 for v in u)
    s4 = sum(v ** 4 for v in u)
    y2 = sum(v * v * y for v, y in zip(u, ys))
    m = [[float(n), s1, s2, y0], [s1, s2, s3, y1], [s2, s3, s4, y2]]
    for i in range(3):
        piv = max(range(i, 3), key=lambda r: abs(m[r][i]))
        if abs(m[piv][i]) < 1e-9:
            return None
        m[i], m[piv] = m[piv], m[i]
        for r in range(i + 1, 3):
            f = m[r][i] / m[i][i]
            for c in range(i, 4):
                m[r][c] -= f * m[i][c]
    c2 = m[2][3] / m[2][2]
    c1 = (m[1][3] - m[1][2] * c2) / m[1][1]
    c0 = (m[0][3] - m[0][2] * c2 - m[0][1] * c1) / m[0][0]
    return (c0, c1 / k, c2 / (k * k))



def _matched_velocity(pts: list, k: int, dtm: float):
    """The reported velocity averaged over a track history the way the track's own chord is: the reports
    kept with the history points (report time, east, north m/s) are joined into a velocity that changes
    linearly from report to report, integrated along the history's own times, and the same chord — last
    third against first third — is taken of that path.  None when the reports do not cover the span."""
    rep = sorted({(p[3], p[4], p[5]) for p in pts if len(p) > 5 and p[3] is not None})
    if len(rep) < RES_MATCH_N or rep[0][0] > pts[0][0] + RES_MATCH_EDGE or rep[-1][0] < pts[-1][0] - RES_MATCH_EDGE:
        return None
    if any(rep[i + 1][0] - rep[i][0] > RES_MATCH_GAP for i in range(len(rep) - 1)):
        return None
    j = 0
    vs = []
    for p in pts:                                    # the reported velocity at each history time
        tt = p[0]
        while j < len(rep) - 2 and rep[j + 1][0] <= tt:
            j += 1
        r0, r1 = rep[j], rep[j + 1]
        f = (tt - r0[0]) / (r1[0] - r0[0]) if r1[0] > r0[0] else 0.0
        f = min(max(f, 0.0), 1.0)                    # before the first and after the last report: that report
        vs.append((r0[1] + f * (r1[1] - r0[1]), r0[2] + f * (r1[2] - r0[2])))
    qe = qn = 0.0
    q = [(0.0, 0.0)]
    for i in range(1, len(pts)):
        d = pts[i][0] - pts[i - 1][0]
        qe += 0.5 * (vs[i - 1][0] + vs[i][0]) * d
        qn += 0.5 * (vs[i - 1][1] + vs[i][1]) * d
        q.append((qe, qn))
    return ((sum(x[0] for x in q[-k:]) - sum(x[0] for x in q[:k])) / k / dtm,
            (sum(x[1] for x in q[-k:]) - sum(x[1] for x in q[:k])) / k / dtm)

class Frame:
    """Local east-north-up frame at (lat0, lon0, 0 m)."""

    def __init__(self, lat0: float, lon0: float) -> None:
        self.lat0, self.lon0 = lat0, lon0
        la, lo = math.radians(lat0), math.radians(lon0)
        sl, cl, so, co = math.sin(la), math.cos(la), math.sin(lo), math.cos(lo)
        self.o = ecef(lat0, lon0, 0.0)
        self.e = (-so, co, 0.0)
        self.n = (-sl * co, -sl * so, cl)
        self.u = (cl * co, cl * so, sl)
        w = math.sqrt(1.0 - E2_WGS * sl * sl)
        m_r, n_r = A_WGS * (1.0 - E2_WGS) / w ** 3, A_WGS / w
        self.r = math.sqrt(m_r * n_r)              # radius of the height surface

    def enu(self, lat, lon, h):
        x, y, z = ecef(lat, lon, h)
        dx, dy, dz = x - self.o[0], y - self.o[1], z - self.o[2]
        return (dx * self.e[0] + dy * self.e[1],
                dx * self.n[0] + dy * self.n[1] + dz * self.n[2],
                dx * self.u[0] + dy * self.u[1] + dz * self.u[2])

    def up(self, e, n, h):
        """Up coordinate of the point at height h above the ellipsoid."""
        return h - (e * e + n * n) / (2.0 * (self.r + h))

    def enu_xyz(self, x, y, z):
        dx, dy, dz = x - self.o[0], y - self.o[1], z - self.o[2]
        return (dx * self.e[0] + dy * self.e[1],
                dx * self.n[0] + dy * self.n[1] + dz * self.n[2],
                dx * self.u[0] + dy * self.u[1] + dz * self.u[2])

    def ll(self, e, n, h):
        z = self.up(e, n, h)
        x = self.o[0] + e * self.e[0] + n * self.n[0] + z * self.u[0]
        y = self.o[1] + e * self.e[1] + n * self.n[1] + z * self.u[1]
        zz = self.o[2] + n * self.n[2] + z * self.u[2]
        lon = math.atan2(y, x)
        p = math.hypot(x, y)
        lat = math.atan2(zz, p * (1.0 - E2_WGS))
        for _ in range(4):
            s = math.sin(lat)
            nn = A_WGS / math.sqrt(1.0 - E2_WGS * s * s)
            lat = math.atan2(zz + E2_WGS * nn * s, p)
        return math.degrees(lat), math.degrees(lon)


def solve(fr: Frame, rx: list, h: float, e: float, n: float, iters: int = 12):
    """Gauss–Newton for (e, n) at height h.  rx: [(x, y, z, range difference to
    rx[0] in m, weight)], rx[0] the reference.  → (e, n, rms residual m) or None."""
    x0, y0, z0 = rx[0][0], rx[0][1], rx[0][2]
    rr = fr.r + h
    for _ in range(iters):
        z = h - (e * e + n * n) / (2.0 * rr)
        dze, dzn = -e / rr, -n / rr
        ax, ay, az = e - x0, n - y0, z - z0
        d0 = math.sqrt(ax * ax + ay * ay + az * az) or 1.0
        g0e, g0n = (ax + az * dze) / d0, (ay + az * dzn) / d0
        a11 = a12 = a22 = b1 = b2 = 0.0
        ss = 0.0
        for x, y, zr, dr, w in rx[1:]:
            bx, by, bz = e - x, n - y, z - zr
            d = math.sqrt(bx * bx + by * by + bz * bz) or 1.0
            f = (d - d0) - dr
            je, jn = (bx + bz * dze) / d - g0e, (by + bz * dzn) / d - g0n
            a11 += w * je * je
            a12 += w * je * jn
            a22 += w * jn * jn
            b1 += w * je * f
            b2 += w * jn * f
            ss += f * f
        det = a11 * a22 - a12 * a12
        if abs(det) < 1e-18:
            return None
        de, dn = -(a22 * b1 - a12 * b2) / det, -(a11 * b2 - a12 * b1) / det
        st = math.hypot(de, dn)
        if st > 50e3:
            de, dn = de * 50e3 / st, dn * 50e3 / st
        e += de
        n += dn
        if st < 0.5:
            return e, n, math.sqrt(ss / max(1, len(rx) - 1))
    return None


def expected_error(fr: Frame, rx: list, h: float, e: float, n: float):
    """1-sigma horizontal error (m) of a fix at (e, n): rx = [(x, y, z, sigma m of
    the range difference to rx[0])], rx[0] the reference."""
    rr = fr.r + h
    z = h - (e * e + n * n) / (2.0 * rr)
    dze, dzn = -e / rr, -n / rr
    ax, ay, az = e - rx[0][0], n - rx[0][1], z - rx[0][2]
    d0 = math.sqrt(ax * ax + ay * ay + az * az) or 1.0
    g0e, g0n = (ax + az * dze) / d0, (ay + az * dzn) / d0
    a11 = a12 = a22 = 0.0
    for x, y, zr, sg in rx[1:]:
        bx, by, bz = e - x, n - y, z - zr
        d = math.sqrt(bx * bx + by * by + bz * bz) or 1.0
        je, jn = (bx + bz * dze) / d - g0e, (by + bz * dzn) / d - g0n
        w = 1.0 / (sg * sg)
        a11 += w * je * je
        a12 += w * je * jn
        a22 += w * jn * jn
    det = a11 * a22 - a12 * a12
    if det <= 1e-30:
        return None
    return math.sqrt((a11 + a22) / det)


def fix_cov(fr: Frame, rx: list, h: float, e: float, n: float):
    """Covariance (m², east-east, east-north, north-north) of a fix at (e, n); rx as in expected_error."""
    rr = fr.r + h
    z = h - (e * e + n * n) / (2.0 * rr)
    dze, dzn = -e / rr, -n / rr
    ax, ay, az = e - rx[0][0], n - rx[0][1], z - rx[0][2]
    d0 = math.sqrt(ax * ax + ay * ay + az * az) or 1.0
    g0e, g0n = (ax + az * dze) / d0, (ay + az * dzn) / d0
    a11 = a12 = a22 = 0.0
    for x, y, zr, sg in rx[1:]:
        bx, by, bz = e - x, n - y, z - zr
        d = math.sqrt(bx * bx + by * by + bz * bz) or 1.0
        je, jn = (bx + bz * dze) / d - g0e, (by + bz * dzn) / d - g0n
        w = 1.0 / (sg * sg)
        a11 += w * je * je
        a12 += w * je * jn
        a22 += w * jn * jn
    det = a11 * a22 - a12 * a12
    if det <= 1e-30:
        return None
    return a22 / det, -a12 / det, a11 / det


def _kf_predict(x: list, P: list, dt: float, acc: float) -> None:
    """Constant velocity over dt, in place.  x = [e, n, ve, vn], P = 4 x 4 (lists)."""
    x[0] += x[2] * dt
    x[1] += x[3] * dt
    for i in (0, 1):                               # P = F P F'
        j = i + 2
        for k in range(4):
            P[i][k] += dt * P[j][k]
        for k in range(4):
            P[k][i] += dt * P[k][j]
    q = acc * acc
    q4, q3, q2 = q * dt ** 4 / 4.0, q * dt ** 3 / 2.0, q * dt * dt
    for i in (0, 1):
        j = i + 2
        P[i][i] += q4
        P[i][j] += q3
        P[j][i] += q3
        P[j][j] += q2


def _kf_update(x: list, P: list, i0: int, z0: float, z1: float, r11: float, r12: float, r22: float):
    """A two-dimensional measurement of the state's elements i0, i0 + 1 with covariance r; in place.
    Returns the squared normalised innovation (how many sigmas the measurement lay off, squared)."""
    i1 = i0 + 1
    y0, y1 = z0 - x[i0], z1 - x[i1]
    s11, s12, s22 = P[i0][i0] + r11, P[i0][i1] + r12, P[i1][i1] + r22
    det = s11 * s22 - s12 * s12
    if det <= 0.0:
        return None
    v11, v12, v22 = s22 / det, -s12 / det, s11 / det
    nis = y0 * (v11 * y0 + v12 * y1) + y1 * (v12 * y0 + v22 * y1)
    K = [(P[k][i0] * v11 + P[k][i1] * v12, P[k][i0] * v12 + P[k][i1] * v22) for k in range(4)]
    for k in range(4):
        x[k] += K[k][0] * y0 + K[k][1] * y1
    r0, r1 = P[i0][:], P[i1][:]
    for k in range(4):
        for m in range(4):
            P[k][m] -= K[k][0] * r0[m] + K[k][1] * r1[m]
    for k in range(4):                             # keep it symmetric
        for m in range(k + 1, 4):
            P[k][m] = P[m][k] = 0.5 * (P[k][m] + P[m][k])
    return nis


_STARTS = [(0.0, 0.0)] + [(r * math.sin(math.radians(b)), r * math.cos(math.radians(b)))
                          for r in (20e3, 60e3, 120e3, 200e3, 300e3) for b in range(0, 360, 45)]


def _hist_velocity(hy: dict):
    """A track's own velocity (east, north; m/s): the last third of its fixes of the last seconds against the first
    third, else the filter's; None while there is too little."""
    hi = hy["hist"]
    if len(hi) >= 6 and hi[-1][0] - hi[0][0] >= 8.0:
        k = max(2, len(hi) // 3)
        h0, h1 = list(hi)[:k], list(hi)[-k:]
        dtm = (sum(p[0] for p in h1) - sum(p[0] for p in h0)) / k
        if dtm > 3.0:
            return ((sum(p[1] for p in h1) - sum(p[1] for p in h0)) / k / dtm,
                    (sum(p[2] for p in h1) - sum(p[2] for p in h0)) / k / dtm)
    if hy["k"] >= 8:
        return (hy["ve"], hy["vn"])
    return None


# ── statistics of the fixes (from 2026-11-19, the MLAT tab's Charts view) ───
STAT_BANDS  = (10, 20, 40, 80)          # NM from the airport → 5 bands
ALT_BANDS   = (5000, 15000, 30000)      # ft → 4 bands
GRID_LAT, GRID_LON = 0.05, 0.10         # the accuracy grid's cell (about 5.5 km)
MIN_KEEP    = 1500                      # minutes kept in RAM (25 h)
HOUR_KEEP   = 24 * 8                    # hours kept in RAM (8 d)
GRID_HOURS  = (1, 3, 6, 12, 24, 168)    # the periods the map's accuracy grid can be asked for (/api/mlat/grid)
NEAR_NM     = 10.0                      # "lowest fix near the airport"


def _band(v: float, edges: tuple) -> int:
    for i, e in enumerate(edges):
        if v < e:
            return i
    return len(edges)


class _Acc:
    """One period (a minute or an hour) of fix statistics."""

    def __init__(self, t0: int, cap: int, grid: bool) -> None:
        self.t0, self.cap = t0, cap
        self.c = Counter()
        nb = len(STAT_BANDS) + 1
        self.raw = [[] for _ in range(nb)]         # single-fix error m, resolved fixes with an own position
        self.trk = [[] for _ in range(nb)]         # … of the smoothed track
        self.exp = [[] for _ in range(nb)]         # expected error of the same fixes
        self.nseen = [0] * nb
        self.ac, self.nopos = set(), set()
        na = len(ALT_BANDS) + 1
        self.heard = [set() for _ in range(na)]
        self.fixed = [set() for _ in range(na)]
        self.clock: list = []                      # (sigma ns, drift ns/s, replies, aircraft)
        self.hm = 0.0                              # the longest time (s) the level of a steady clock was held for an attempt (from 2026-12-30; c["hl"] counts them)
        self.sv = None                             # the steady clock at the close: [level, newest sample (ns from the level at the proof), proven at, rate bound ns/s, 1]
        self.rs: list = []                         # seconds from a hypothesis' first fix to its confirmation
        self.gb: dict = {}                         # GPS receiver id → [(constant ns against the main one, aircraft)]
        self.low = None
        self.grid: dict | None = {} if grid else None
        # from 2026-11-21 midday, for the Charts view:
        self.rf = [set(), set(), set()]            # aircraft heard by a counter receiver with the main one: all, sending a position, usable
        self.ins = [[0, 0] for _ in range(nb)]     # of the nseen fixes: inside their stated error, inside twice it
        self.a3 = [set(), set()]                   # aircraft heard by three receivers: all, without a position of their own
        self.a0: set = set()                       # … of those without: saying so themselves, with ADS-B type code 0 (from 2026-11-22)
        self.pc = [set(), set()]                   # aircraft with a position checked against the GPS-timed receivers: all, not fitting
        self.cb: Counter = Counter()               # replies by the receivers that heard them (bit mask)
        self.cg: dict | None = {} if grid else None    # coverage cells: key → [aircraft-minutes heard by 2+, by 3+, by 3+ with a resolved fix]
        self._cv: dict = {}                        # icao → [minute, cell, heard by three, resolved fix]

    def _res(self, lst: list, n: int, v) -> None:
        if len(lst) < self.cap:
            lst.append(v)
        else:
            k = int(_rnd() * n)
            if k < self.cap:
                lst[k] = v

    def cover(self, icao, minute: int, cell: str, three: bool) -> None:
        """An aircraft with a good own position heard by two or more receivers, for the coverage cells: one count
        per aircraft and minute, in the cell where it was last."""
        v = self._cv.get(icao)
        if v is None or v[0] != minute:
            if v is not None:
                g = self.cg.setdefault(v[1], [0, 0, 0])
                g[0] += 1
                g[1] += 1 if v[2] else 0
                g[2] += 1 if (v[2] and v[3]) else 0
            v = self._cv[icao] = [minute, cell, False, False]
        v[1] = cell
        if three:
            v[2] = True

    def fix(self, icao, pos, amb, alt, dist_nm, exp, err_raw, err_trk, lat, lon) -> None:
        self.c["fx"] += 1
        self.ac.add(icao)
        if not pos:
            self.nopos.add(icao)
        if amb:
            self.c["am"] += 1
            return
        v = self._cv.get(icao)
        if v is not None:
            v[3] = True
        self.fixed[_band(alt, ALT_BANDS)].add(icao)
        if self.grid is not None:
            key = "%d,%d" % (math.floor(lat / GRID_LAT), math.floor(lon / GRID_LON))
            g = self.grid.get(key)
            if g is None:
                g = self.grid[key] = [0, []]
            g[0] += 1
            if err_raw is not None and len(g[1]) < 40:
                g[1].append(int(err_raw))
        if err_raw is None or dist_nm is None:
            return
        b = _band(dist_nm, STAT_BANDS)
        self.nseen[b] += 1
        n = self.nseen[b]
        if exp:
            if err_raw <= exp:
                self.ins[b][0] += 1
            if err_raw <= 2.0 * exp:
                self.ins[b][1] += 1
        self._res(self.raw[b], n, err_raw)
        if len(self.trk[b]) < self.cap:
            self.trk[b].append(err_trk)
            self.exp[b].append(exp if exp is not None else 0.0)
        if dist_nm < NEAR_NM and (self.low is None or alt < self.low):
            self.low = alt

    def close(self) -> dict:
        def st(v):
            if not v:
                return None
            v = sorted(v)
            return int(v[len(v) // 2])
        def p90(v):
            if not v:
                return None
            v = sorted(v)
            return int(v[min(len(v) - 1, int(0.9 * len(v)))])
        c = self.c
        out = {"t": self.t0, "h3": c["h3"], "tr": c["tr"], "fx": c["fx"], "am": c["am"], "nc": c["nc"],
               "hd": c["hd"],                      # attempts made with a carried clock (from 2026-11-21)
               # from 2026-11-21 midday: not tried (three a second per aircraft), no height, expected error too
               # large, tracks put in doubt; reference candidates; fixes inside the stated error by distance;
               # aircraft heard by three (all, without own position); positions checked (all, not fitting);
               # replies by the receivers that heard them
               "sk": c["sk"], "nh": c["nh"], "po": c["po"], "dz": c["dz"],
               "rf": [len(x) for x in self.rf], "ie": [list(x) for x in self.ins],
               "a3": [len(x) for x in self.a3], "pc": [len(x) for x in self.pc], "a0": len(self.a0),
               "cb": {str(k): v for k, v in self.cb.items()},
               "b": [[self.nseen[i], st(self.raw[i]), p90(self.raw[i]), st(self.exp[i]), st(self.trk[i])]
                     for i in range(len(self.raw))],
               "ac": len(self.ac), "np": len(self.nopos),
               "cov": [[len(self.heard[i]), len(self.fixed[i] & self.heard[i]) if self.heard[i] else len(self.fixed[i])]
                       for i in range(len(self.heard))],
               "low": self.low}
        near = self.raw[0] + self.raw[1]
        out["e20"] = [self.nseen[0] + self.nseen[1], st(near), p90(near)]
        out["e40"] = [self.nseen[2], st(self.raw[2]), p90(self.raw[2])]
        if self.clock:
            out["ck"] = [round(_med([x[0] for x in self.clock]), 1), round(_med([x[1] for x in self.clock]), 2),
                         int(_med([x[2] for x in self.clock])), int(_med([x[3] for x in self.clock]))]
        if self.rs:
            out["rs"] = [len(self.rs), int(_med(self.rs))]
        # from 2026-12-30, the steady clock: attempts on the held level (part of "hd"), the longest time held (s),
        # and the level itself — only in the periods that have them
        if c["hl"]:
            out["hl"], out["hm"] = c["hl"], int(self.hm)
        if self.sv is not None:
            out["sv"] = self.sv
        if self.gb:                                # [median, aircraft, lowest, highest] of the period's values
            out["gb"] = {k: [round(_med([x[0] for x in v]), 1), int(_med([x[1] for x in v])),
                             round(min(x[0] for x in v), 1), round(max(x[0] for x in v), 1)]
                         for k, v in self.gb.items() if v}
        if self.grid is not None:
            out["grid"] = {k: [g[0], st(g[1]), len(g[1])] for k, g in self.grid.items()}
        if self.cg is not None:
            # with the aircraft of the running minute (close() is also asked for the open hour: nothing is changed here)
            cg = {k: list(v) for k, v in list(self.cg.items())}
            for v in list(self._cv.values()):
                g = cg.setdefault(v[1], [0, 0, 0])
                g[0] += 1
                g[1] += 1 if v[2] else 0
                g[2] += 1 if (v[2] and v[3]) else 0
            out["cg"] = cg
        return out


def combine(recs: list, t0: int | None = None) -> dict:
    """Several closed periods as one (sums; medians as the count-weighted median of the periods' medians)."""
    def wmed(pairs):
        pairs = sorted((v, n) for v, n in pairs if v is not None and n)
        tot = sum(n for _, n in pairs)
        if not tot:
            return None
        acc = 0
        for v, n in pairs:
            acc += n
            if acc * 2 >= tot:
                return v
        return pairs[-1][0]
    if not recs:
        return {}
    out = {"t": t0 if t0 is not None else recs[0]["t"]}
    for k in ("h3", "tr", "fx", "am", "nc", "hd", "sk", "nh", "po", "dz"):
        out[k] = sum(r.get(k, 0) for r in recs)
    # the records from before 2026-11-21 midday have none of the following: the sums then cover the later ones only
    new = [r for r in recs if r.get("rf") is not None]
    if new:
        out["nn"] = len(new)                       # periods behind the following
        for k, n in (("rf", 3), ("a3", 2), ("pc", 2)):
            out[k] = [max(r[k][i] for r in new) for i in range(n)]       # aircraft: the busiest period
            out[k + "s"] = [sum(r[k][i] for r in new) for i in range(n)]  # aircraft × periods, for shares
        out["nps"] = sum(r.get("np", 0) for r in new)
        new0 = [r for r in new if r.get("a0") is not None]       # the records from 2026-11-22 on: type code 0
        if new0:
            out["a0"] = max(r["a0"] for r in new0)
            out["a0s"] = [sum(r["a0"] for r in new0), sum(r["a3"][1] for r in new0)]   # saying so, of those without a position
        out["ie"] = [[sum(r["ie"][i][j] for r in new) for j in (0, 1)] + [sum(r["b"][i][0] for r in new)]
                     for i in range(len(new[0]["ie"]))]
        cb: Counter = Counter()
        for r in new:
            cb.update(r.get("cb") or {})
        out["cb"] = dict(cb)
    nb = len(recs[0]["b"])
    out["b"] = [[sum(r["b"][i][0] for r in recs)] + [wmed([(r["b"][i][j], r["b"][i][0]) for r in recs]) for j in (1, 2, 3, 4)]
                for i in range(nb)]
    for k in ("e20", "e40"):
        out[k] = [sum(r[k][0] for r in recs), wmed([(r[k][1], r[k][0]) for r in recs]), wmed([(r[k][2], r[k][0]) for r in recs])]
    out["ac"] = max(r.get("ac", 0) for r in recs)
    out["np"] = max(r.get("np", 0) for r in recs)
    # aircraft heard / with a resolved fix, summed over the periods (aircraft × periods): for the share
    out["cov"] = [[sum(r["cov"][i][0] for r in recs), sum(r["cov"][i][1] for r in recs)] for i in range(len(recs[0]["cov"]))]
    out["n"] = len(recs)
    lows = [r["low"] for r in recs if r.get("low") is not None]
    out["low"] = min(lows) if lows else None
    cks = [r["ck"] for r in recs if r.get("ck")]
    if cks:
        out["ck"] = [round(_med([c[0] for c in cks]), 1), round(_med([c[1] for c in cks]), 2),
                     int(_med([c[2] for c in cks])), int(_med([c[3] for c in cks]))]
    # the steady clock (from 2026-12-30): attempts on the held level, the longest hold; the level as the median of
    # the periods of the newest proof (a level is counted from its own proof: two proofs are not mixed)
    hl = sum(r.get("hl", 0) for r in recs)
    if hl:
        out["hl"], out["hm"] = hl, max(r.get("hm", 0) for r in recs)
    svs = [r["sv"] for r in recs if r.get("sv")]
    if svs:
        same = [x for x in svs if x[2] == svs[-1][2]]
        sm = [x[1] for x in same if x[1] is not None]
        out["sv"] = [round(_med([x[0] for x in same]), 1), round(_med(sm), 1) if sm else None, svs[-1][2], svs[-1][3],
                     sum(x[4] for x in same)]
    rss = [r["rs"] for r in recs if r.get("rs")]
    if rss:
        out["rs"] = [sum(x[0] for x in rss), wmed([(x[1], x[0]) for x in rss])]
    gbs: dict = {}
    for r in recs:
        for k, v in (r.get("gb") or {}).items():
            gbs.setdefault(k, []).append(v)
    if gbs:
        out["gb"] = {k: [round(_med([x[0] for x in v]), 1), int(_med([x[1] for x in v])),
                         round(min(x[2] for x in v), 1), round(max(x[3] for x in v), 1)] for k, v in gbs.items()}
    return out


def merge_cover(recs: list) -> dict:
    """The coverage cells of several hours as one: key → [aircraft-minutes heard by 2+, by 3+, by 3+ with a fix]."""
    out: dict = {}
    for r in recs:
        for k, g in (r.get("cg") or {}).items():
            c = out.setdefault(k, [0, 0, 0])
            c[0] += g[0]
            c[1] += g[1]
            c[2] += g[2]
    return out


def days(hours: list) -> list:
    """One line per UTC day from the hour records (the day-by-day table of the Charts view): fixes, attempts, lost
    and carried, the error within 20 NM, aircraft-hours with a fix and of aircraft without a position of their own."""
    by: dict = {}
    for h in hours:
        by.setdefault(h["t"] // 86400 * 86400, []).append(h)
    out = []
    for d, recs in sorted(by.items()):
        c = combine(recs, d)
        new = [r for r in recs if r.get("a3") is not None]
        out.append({"t": d, "hours": len(recs), "h3": c["h3"], "tr": c["tr"], "fx": c["fx"], "am": c["am"], "nc": c["nc"],
                    "hd": c["hd"], "hl": c.get("hl", 0), "hm": c.get("hm", 0),      # on the held level, the longest hold s (from 2026-12-30)
                    "e20": c["e20"], "e40": c["e40"], "ach": sum(r.get("ac", 0) for r in recs),
                    "nph": sum(r.get("np", 0) for r in recs),
                    "a3n": sum(r["a3"][1] for r in new) if new else None, "nphn": sum(r.get("np", 0) for r in new) if new else None,
                    "ie": c.get("ie"), "pc": c.get("pcs")})
    return out


def merge_grids(recs: list) -> dict:
    cells: dict = {}
    for r in recs:
        for k, g in (r.get("grid") or {}).items():
            c = cells.setdefault(k, [0, []])
            c[0] += g[0]
            if g[1] is not None and g[2]:
                c[1].append((g[1], g[2]))
    out = {}
    for k, (n, meds) in cells.items():
        meds.sort()
        tot = sum(w for _, w in meds)
        med = None
        acc = 0
        for v, w in meds:
            acc += w
            if acc * 2 >= tot:
                med = v
                break
        out[k] = [n, med, tot]
    return out


class Fixer:
    def __init__(self, cfg, gps_bits: dict, counter_bits: dict, live_state: dict) -> None:
        """gps_bits / counter_bits: bit → receiver (.id, .hz).

        MLAT_FIX_RX (from 2026-11-20 evening): the ids of the receivers the fixes are computed with.
        A receiver that is connected but not in the list is left out of everything here — its
        stamps are still recorded by the pair recorder, so a new receiver can be tried on the
        recording before it joins the live calculation.  Without the setting every receiver is
        used, as before.  (A receiver with GPS time gets its place from its own GPS when
        MLAT_SITES has none, so without this list it would join the moment it is connected.)"""
        self.cfg = cfg
        self.live = live_state
        self.rec_only: dict = {}                   # bit → id of the receivers left out by MLAT_FIX_RX
        self.use_why: str | None = None
        use = getattr(cfg, "MLAT_FIX_RX", None)
        if use:
            use = {str(x).strip() for x in ([use] if isinstance(use, str) else use)}
            every = dict(list(gps_bits.items()) + list(counter_bits.items()))
            self.rec_only = {b: r.id for b, r in every.items() if r.id not in use}
            unknown = sorted(use - {r.id for r in every.values()})
            if unknown:
                log.warning("MLAT_FIX_RX names receivers that are not connected: %s", ", ".join(unknown))
            gps_bits = {b: r for b, r in gps_bits.items() if r.id in use}
            counter_bits = {b: r for b, r in counter_bits.items() if r.id in use}
            if self.rec_only:
                log.info("MLAT fixes: %s recorded only (not in MLAT_FIX_RX)", ", ".join(sorted(self.rec_only.values())))
            if len(gps_bits) + len(counter_bits) < 3:
                self.use_why = "MLAT_FIX_RX leaves fewer than three connected receivers" + (
                    " (not connected: " + ", ".join(unknown) + ")" if unknown else "")
                log.warning("MLAT fixes: %s — no fixes", self.use_why)
        self.gps = dict(gps_bits)
        self.cnt = dict(counter_bits)
        self.names = {b: r.id for b, r in list(self.gps.items()) + list(self.cnt.items())}
        self.hz = {b: float(r.hz) for b, r in self.cnt.items()}
        self.fr = Frame(float(cfg.WINDSHEAR_AIRPORT_LAT), float(cfg.WINDSHEAR_AIRPORT_LON))
        self.cfg_sites = dict(getattr(cfg, "MLAT_SITES", None) or {})
        sh = getattr(cfg, "MLAT_SHORT_NS", None) or {}
        self.short = {b: int(sh.get(r.id, SHORT_NS)) for b, r in self.cnt.items()}
        self.site: dict = {}                       # bit → (x, y, z) in the frame
        self.why_site: dict = {}
        self.qnh_fn = None                         # callable() → QNH hPa | None (run.py)
        self.rp: list = []                         # track points for the replay store (take_replay)
        self.blocked_reg = tuple(getattr(cfg, "BLOCKED_REG_PREFIXES", ()) or ())
        self.main = min(self.gps) if self.gps else None
        self.bias: dict = {b: 0.0 for b in self.gps}       # ns, GPS receiver against the main one
        self._bias_ac: dict = {b: {} for b in self.gps}    # bit → {icao: deque[(t, residual ns)]}
        self._bias_t: dict = {b: 0.0 for b in self.gps}
        self.bias_n: dict = {b: 0 for b in self.gps}       # aircraft behind the constant
        self.refs: dict = {b: {} for b in self.cnt}        # bit → {second: [(t, o, icao, confirmed by the GPS pair)]}
        self.base: dict = {}                               # bit → integer ns base of the offsets
        self.clk: dict = {}                                # bit → last line {"t", "n", "ac", "sig", "drift"}
        self.hold: dict = {b: deque() for b in self.cnt}   # bit → the references by second and aircraft: (t, median offset, replies, icao)
        self._hold_ics: dict = {b: Counter() for b in self.cnt}   # bit → how many of those entries each aircraft has
        self._hold_done: dict = {}                         # bit → last second summarised
        self._hold_fit: dict = {}                          # (bit, aircraft left out | None) → (last second, model)
        self.held: dict = {}                               # bit → (t, seconds carried, sigma ns) of the last carried use
        self._held = None                                  # seconds carried, of the line just returned (None: a fitted line)
        # the steady clock (from 2026-12-30)
        self.steady: dict = {}                             # bit → {"lvl", "lvl0" at the proof, "t" last agreeing reference, "since", "n" samples, "r" rate bound, "smp" newest sample, "susp"} while proven
        self._st_s: dict = {b: deque() for b in self.cnt}  # bit → level samples (t, level ns, aircraft)
        self._st_next: dict = {}                           # bit → the second the next sample is due
        self._st_chk: dict = {b: deque() for b in self.cnt}   # bit → (t, ns off the level, aircraft) of the entries of the last two minutes
        self._lvl = False                                  # the line just returned is the level of a steady clock
        self.keep_on = STEADY_ON and bool(getattr(cfg, "MLAT_STEADY_KEEP", True))   # the proof kept over a restart (from 2027-01-01)
        self._keep: dict = {}                              # bit → the entry of steady_save() last made for it
        self.seen: dict = {}                               # icao → [t, level] of the aircraft heard by a counter receiver and the main one
        self.pchk: dict = {}                               # icao → the position check of the last PCHK_SEC seconds
        self.susp: dict = {}                               # icao → an aircraft whose position does not fit (the page's list)
        self._fit_cache: dict = {}
        self.pending: deque = deque()
        self.now = 0.0
        self.gmb: dict = {}                        # band → [value ft, t]
        self.ac: dict = {}                         # icao → aircraft state
        self.c = Counter()
        self.t_fix = None                          # when the last fix was made, and the last reply lost for want of a
        self.t_nc = None                           # clock line (engine time): the maps' message goes by their age
        self.stat: deque = deque()                 # (t, dist NM, raw error m, track error m)
        self.cpu = 0.0
        # statistics: the open minute and hour, the closed ones (also loaded from / stored to
        # mlat.db by the recorder), and a sample of where the fixes lie from the own positions
        self.acc_m: _Acc | None = None
        self.acc_h: _Acc | None = None
        self.minutes: deque = deque(maxlen=MIN_KEEP)
        self.hours: deque = deque(maxlen=HOUR_KEEP)
        self._out: list = []                       # ("min" | "hour", record) waiting to be stored
        self.scatter: deque = deque(maxlen=4000)   # (t, along m, across m, dist NM)
        self.t_start = time.monotonic()
        self._lock = threading.Lock()
        for b, r in self.cnt.items():
            self._cfg_site(b, r.id)

    # ── sites ────────────────────────────────────────────────────────────
    def _cfg_site(self, bit: int, rid: str) -> None:
        cs = self.cfg_sites.get(rid)
        try:
            la, lo, h = float(cs[0]), float(cs[1]), float(cs[2])
        except Exception:                          # noqa: BLE001
            self.why_site[bit] = "no MLAT_SITES entry with a height for " + rid
            return
        self.site[bit] = self.fr.enu(la, lo, h)
        self.why_site.pop(bit, None)

    def set_gps_site(self, bit: int, lat: float, lon: float, h: float) -> None:
        """From the recorder, once a minute (configured place or GPS mean)."""
        self.site[bit] = self.fr.enu(lat, lon, h)

    # ── helpers ──────────────────────────────────────────────────────────
    @staticmethod
    def _gps_abs(t: float, ticks: int) -> int:
        """Absolute ns of a GPS stamp (second of the UTC day << 30 | ns)."""
        ns = (ticks >> 30) * 1_000_000_000 + (ticks & 0x3FFFFFFF)
        day = int((t - ns / 1e9 + 43200.0) // 86400.0)
        return day * 86_400_000_000_000 + ns

    def _truth(self, ls: dict, t: float):
        """(e, n, z, lat, lon) of the aircraft from its own ADS-B position at t, or None."""
        lat, lon, pts, alt = ls.get("adsb_lat"), ls.get("adsb_lon"), ls.get("last_adsb_pos_ts"), ls.get("altitude")
        if lat is None or lon is None or pts is None or alt is None:
            return None
        dt = t - pts
        if abs(dt) > POS_MAX_AGE:
            return None
        gs, trk = ls.get("groundspeed"), ls.get("track")
        dt += POS_LATENCY
        if gs is not None and trk is not None:
            d = float(gs) * KT * dt
            tr = math.radians(float(trk))
            lat = lat + math.degrees(d * math.cos(tr) / 6.38e6)
            lon = lon + math.degrees(d * math.sin(tr) / (6.39e6 * math.cos(math.radians(lat))))
        gmb = ls.get("geo_minus_baro")
        if isinstance(gmb, (int, float)) and abs(gmb) < 3000:
            h = (float(alt) + float(gmb)) * FT
        else:
            h = self._height(float(alt), t)
            if h is None:
                return None
        e, n, z = self.fr.enu(lat, lon, h)
        return e, n, z, lat, lon

    def _height(self, alt_ft: float, t: float):
        """Height above the ellipsoid (m) of a pressure altitude."""
        b = int(alt_ft // GMB_BAND_FT)
        best = None
        for k in (b, b - 1, b + 1, b - 2, b + 2, b - 3, b + 3):
            g = self.gmb.get(k)
            if g and t - g[1] <= GMB_KEEP_SEC:
                best = g[0]
                break
        if best is not None:
            return (alt_ft + best) * FT
        q = None
        if self.qnh_fn is not None:
            try:
                q = self.qnh_fn()
            except Exception:                      # noqa: BLE001
                q = None
        if q is None:
            return None
        return (alt_ft - (1013.25 - float(q)) * 27.3) * FT + GEOID_M

    @staticmethod
    def _good(ls: dict) -> bool:
        a, b = ls.get("nac_p"), ls.get("nic")
        return a is not None and b is not None and a >= GOOD_NACP and b >= GOOD_NIC

    @staticmethod
    def _ref_level(ls: dict) -> int:
        """How far a position can serve as a clock reference: 2 = good reported integrity, 1 = good accuracy
        but a lower integrity (used only when the GPS-timed receivers confirm it), 0 = not."""
        a, b = ls.get("nac_p"), ls.get("nic")
        if a is None or b is None:
            return 0
        if a >= GOOD_NACP and b >= GOOD_NIC:
            return 2
        return 1 if (a >= REF_LOW_NACP and b >= REF_LOW_NIC) else 0

    # ── input (recorder thread) ──────────────────────────────────────────
    def feed(self, t: float, nbytes: int, icao: str, st: list, ls: dict) -> None:
        """One reply: st = [(bit, ticks, signal)] of every receiver that heard it."""
        t0c = time.perf_counter()
        self.now = max(self.now, t)
        arr = {}
        for bit, ticks, _ in st:
            if bit in self.gps:
                arr[bit] = self._gps_abs(t, ticks)
            elif bit in self.cnt:
                ns = int(ticks * 1_000_000_000 // int(self.hz[bit]))
                if nbytes == 7:
                    ns -= self.short[bit]
                arr[bit] = ns
        gbits = [b for b in arr if b in self.gps and b in self.site]
        cbits = [b for b in arr if b in self.cnt and b in self.site]
        if gbits:
            tr = None
            lvl = self._ref_level(ls)
            pts = ls.get("last_adsb_pos_ts")
            if lvl or (pts is not None and len(gbits) >= 2 and self.main in arr):
                tr = self._truth(ls, t)
            if tr is not None:
                if lvl:
                    self._reference(t, icao, arr, gbits, cbits, tr, ls, lvl)
                else:
                    self._pair_only(t, icao, arr, gbits, tr, ls)      # no reference: the position check alone
            self._roll(t)
            fresh = pts is not None and t - pts <= 10.0 and ls.get("adsb_lat") is not None
            if cbits and self.main in arr:
                # for the message on the map: of the aircraft heard by a counter receiver and the main one, how
                # many send a position at all, and how many one that can set the clock
                k = 0 if not fresh else (2 if lvl else 1)
                sn = self.seen.get(icao)
                if sn is None:
                    self.seen[icao] = [t, k]
                else:
                    sn[0], sn[1] = t, k
                for acc in (self.acc_m, self.acc_h):
                    for i in range(k + 1):
                        acc.rf[i].add(icao)
            nrx = len(gbits) + len(cbits)
            if nrx >= 2:
                mask = 0
                for b in gbits:
                    mask |= 1 << b
                for b in cbits:
                    mask |= 1 << b
                self.acc_m.cb[mask] += 1
                self.acc_h.cb[mask] += 1
                if lvl >= 2 and fresh:
                    # where the receivers hear an aircraft together (the coverage cells of the map)
                    try:
                        cell = "%d,%d" % (math.floor(float(ls["adsb_lat"]) / GRID_LAT), math.floor(float(ls["adsb_lon"]) / GRID_LON))
                        self.acc_h.cover(icao, int(t // 60), cell, nrx >= 3)
                    except Exception:              # noqa: BLE001
                        pass
            al = ls.get("altitude")
            if al is not None:
                ab = _band(al, ALT_BANDS)
                self.acc_m.heard[ab].add(icao)
                self.acc_h.heard[ab].add(icao)
            if nrx >= 3:
                self.c["heard3"] += 1
                self.acc_m.c["h3"] += 1
                self.acc_h.c["h3"] += 1
                nopos = pts is None or t - pts >= 60.0
                t0 = ls.get("tc0_ts")                        # its last ADS-B position message with type code 0
                says = nopos and t0 is not None and t - t0 < 60.0
                for acc in (self.acc_m, self.acc_h):
                    acc.a3[0].add(icao)
                    if nopos:
                        acc.a3[1].add(icao)
                    if says:
                        acc.a0.add(icao)
                self.pending.append((t, icao, arr, gbits, cbits, ls.get("altitude"), ls))
        self._process()
        self.cpu += time.perf_counter() - t0c

    def _roll(self, t: float) -> None:
        """Close the minute / the hour when the time has moved on."""
        m0 = int(t // 60) * 60
        if self.acc_m is None:
            self.acc_m = _Acc(m0, 300, False)
            self.acc_h = _Acc(int(t // 3600) * 3600, 3000, True)
            return
        if m0 > self.acc_m.t0:
            # the steady clock as the minute ends (the first counter receiver that has one), for the Charts view
            sv = None
            for b in sorted(self.steady):
                st = self.steady[b]
                if st.get("wait") is not None:
                    continue                       # kept over a restart, not yet confirmed: not in use
                smp = st.get("smp")
                sv = [round(st["lvl"] - st["lvl0"], 1),
                      round(smp[1] - st["lvl0"], 1) if smp is not None and smp[0] >= self.acc_m.t0 else None,
                      int(st["since"]), round(st["r"], 4), 1]
                break
            self.acc_m.sv = self.acc_h.sv = sv
            rec = self.acc_m.close()
            with self._lock:
                self.minutes.append(rec)
                self._out.append(("min", rec))
            self.acc_m = _Acc(m0, 300, False)
            h0 = int(t // 3600) * 3600
            if h0 > self.acc_h.t0:
                rec = self.acc_h.close()
                with self._lock:
                    self.hours.append(rec)
                    self._out.append(("hour", rec))
                self.acc_h = _Acc(h0, 3000, True)

    def take_replay(self) -> list:
        """The track points gathered for the replay store since the last call: (t, icao, lat, lon, alt ft,
        stated error m, unresolved, distance from the own position m, own lat, own lon, our speed kt, our track °,
        selected altitude ft, callsign, type, has a position of its own)."""
        with self._lock:
            out, self.rp = self.rp, []
        return out

    def take(self) -> list:
        """The closed minutes / hours not yet stored (the recorder writes them to mlat.db)."""
        with self._lock:
            out, self._out = self._out, []
        return out

    def _reference(self, t, icao, arr, gbits, cbits, tr, ls, lvl: int = 2) -> None:
        e, n, z = tr[0], tr[1], tr[2]
        rng = {}
        for b in gbits + cbits:
            s = self.site[b]
            rng[b] = math.sqrt((e - s[0]) ** 2 + (n - s[1]) ** 2 + (z - s[2]) ** 2)
        m = self.main
        pair = None                                # the position against the GPS-timed receivers: True / False / not heard by two
        # the constant of each GPS receiver against the main one
        if m in arr and m in rng:
            for b in gbits:
                if b != m:
                    r = (arr[b] - arr[m]) - (rng[b] - rng[m]) / C_AIR * 1e9
                    if self.bias_n.get(b):
                        ok = abs(r - self.bias[b]) <= (REF_PAIR_NS if lvl >= 2 else REF_LOW_PAIR_NS)
                        pair = ok if pair is None else (pair and ok)
                        self._pair_note(t, icao, r - self.bias[b], ls, tr)
                    if lvl >= 2 and abs(r) < 2000:
                        dq = self._bias_ac[b].get(icao)
                        if dq is None:
                            dq = self._bias_ac[b][icao] = deque()
                        if not dq or t - dq[-1][0] >= 0.5:
                            dq.append((t, r))
                        if t - self._bias_t[b] >= BIAS_EVERY:
                            self._bias_t[b] = t
                            self._bias_update(b, t)
        # a position the GPS-timed receivers contradict is no reference, whatever integrity it reports; one with a
        # lower integrity is a reference only when they confirm it
        if pair is False or (lvl < 2 and pair is not True):
            if cbits:
                self.c["ref_off" if pair is False else "ref_unchecked"] += 1
            return
        if lvl < 2:
            self.c["ref_low"] += 1
        # the counter receivers' offset against GPS time
        g = m if m in rng else gbits[0]
        for b in cbits:
            base = self.base.get(b)
            raw = arr[b] - arr[g]
            if base is None:
                base = self.base[b] = raw
            o = (raw - base) + self.bias.get(g, 0.0) + (rng[g] - rng[b]) / C_AIR * 1e9
            sec = int(t)
            bins = self.refs[b]
            lst = bins.get(sec)
            if lst is None:
                self._hold_sync(b, sec - 1)        # the finished seconds, before the old ones are dropped
                lst = bins[sec] = []
                for k in [k for k in bins if k < sec - 90]:
                    del bins[k]
            if len(lst) < CLK_BIN_MAX:
                lst.append((t, o, icao, pair is True))
        # the height difference GNSS − barometric of the traffic, by level
        gmb, alt = ls.get("geo_minus_baro"), ls.get("altitude")
        if isinstance(gmb, (int, float)) and abs(gmb) < 3000 and alt is not None:
            k = int(float(alt) // GMB_BAND_FT)
            g0 = self.gmb.get(k)
            if g0 is None or t - g0[1] > GMB_KEEP_SEC:
                self.gmb[k] = [float(gmb), t]
            else:
                g0[0] += 0.05 * (float(gmb) - g0[0])
                g0[1] = t

    def _pair_only(self, t, icao, arr, gbits, tr, ls) -> None:
        """A position that is no clock reference (reported integrity too low), checked against the GPS-timed
        receivers all the same — for the list of positions that do not fit."""
        m = self.main
        s0 = self.site.get(m)
        if s0 is None:
            return
        e, n, z = tr[0], tr[1], tr[2]
        r0 = math.sqrt((e - s0[0]) ** 2 + (n - s0[1]) ** 2 + (z - s0[2]) ** 2)
        for b in gbits:
            if b != m and self.bias_n.get(b):
                s = self.site[b]
                rb = math.sqrt((e - s[0]) ** 2 + (n - s[1]) ** 2 + (z - s[2]) ** 2)
                self._pair_note(t, icao, (arr[b] - arr[m]) - (rb - r0) / C_AIR * 1e9 - self.bias[b], ls, tr)
                return

    def _pair_note(self, t, icao, d, ls, tr) -> None:
        """One result of the position check (d: ns between the measured and the expected time difference of two
        GPS-timed receivers).  Kept for PCHK_SEC seconds per aircraft, two a second at most, judged every five
        seconds: a median of PCHK_NS or more puts the aircraft on the list of positions that do not fit."""
        p = self.pchk.get(icao)
        if p is None:
            p = self.pchk[icao] = {"dq": deque(), "tj": 0.0}
        dq = p["dq"]
        if dq and t - dq[-1][0] < 0.5:
            return
        dq.append((t, d))
        while dq and t - dq[0][0] > PCHK_SEC:
            dq.popleft()
        p["t"] = t
        if self.acc_m is not None:
            self.acc_m.pc[0].add(icao)
            self.acc_h.pc[0].add(icao)
        if t - p["tj"] < 5.0 or len(dq) < PCHK_MIN_N:
            return
        p["tj"] = t
        med = _med([abs(x[1]) for x in dq])
        if med < PCHK_NS:
            return
        if self.acc_m is not None:
            self.acc_m.pc[1].add(icao)
            self.acc_h.pc[1].add(icao)
        sgn = _med([x[1] for x in dq])
        s = self.susp.get(icao)
        if s is None:
            s = self.susp[icao] = {"t0": t, "n": 0, "max": 0.0}
        s["t"] = t
        s["n"] += 1
        s["med"] = round(sgn, 0)
        s["max"] = max(s["max"], round(med, 0))
        s["k"] = len(dq)
        s["q"] = (ls.get("nac_p"), ls.get("nic"))
        s["alt"] = ls.get("altitude")
        s["cs"] = ls.get("callsign") or s.get("cs")
        s["typ"] = ls.get("aircraft_type") or s.get("typ")
        s["reg"] = ls.get("registration") or s.get("reg")
        s["bc"] = (round(tr[3], 5), round(tr[4], 5))           # the position it broadcasts
        if "bc0" not in s:                                     # … and the first one of this listing (from 2026-11-22):
            s["bc0"] = s["bc"]                                 # a false position that stands still shows as bc0 == bc
        a = self.ac.get(icao)
        own = a["last"] if a is not None else None
        if own is not None and t - own[0] <= 15.0 and not own[6] and own[4] is not None and own[4] <= PCHK_OWN_M:
            # our own fix of the same moment, when there is a good one (resolved, stated error small): where the
            # aircraft is by the arrival times
            e, n, _ = self.fr.enu(own[1], own[2], 0.0)
            s["own"] = (own[1], own[2], own[4], own[6])
            s["km"] = round(math.hypot(e - tr[0], n - tr[1]) / 1000.0, 1)
            s["kmx"] = max(s.get("kmx", 0.0), s["km"])
            s["t_own"] = t

    def suspects(self) -> dict:
        """The aircraft whose broadcast position did not fit the GPS-timed receivers' stamps in the last hour."""
        now = self.now or time.time()
        out, items = [], []
        for _ in range(3):
            try:
                items = list(self.susp.items())
                break
            except RuntimeError:                   # the recorder thread added one meanwhile
                continue
        for icao, s in items:
            if now - s.get("t", 0) > PCHK_KEEP:
                continue
            out.append({"icao": icao, "cs": s.get("cs"), "typ": s.get("typ"), "reg": s.get("reg"), "t0": round(s["t0"], 1),
                        "t": round(s["t"], 1), "n": s["n"], "k": s.get("k"), "ns": s.get("med"), "max_ns": s["max"],
                        "min_km": round(s["max"] * 1e-9 * C_AIR / 1000.0, 1), "q": s.get("q"), "alt": s.get("alt"),
                        "bc": s.get("bc"), "own": s.get("own") if s.get("t_own") and s["t"] - s["t_own"] <= 60.0 else None,
                        "km": s.get("km") if s.get("t_own") and s["t"] - s["t_own"] <= 60.0 else None,
                        "bc0": s.get("bc0"), "kmx": s.get("kmx"), "own_last": s.get("own"), "t_own": s.get("t_own")})
        out.sort(key=lambda x: -x["t"])
        return {"on": True, "now": round(now, 1), "keep": PCHK_KEEP, "limit_ns": PCHK_NS, "sec": PCHK_SEC,
                "checked": len([1 for p in list(self.pchk.values()) if now - p.get("t", 0) <= 60.0]), "aircraft": out}

    def _bias_update(self, bit: int, t: float) -> None:
        """The constant of a GPS receiver against the main one: every aircraft
        with a good position counts once (the median of its residuals of the
        last BIAS_SEC), the constant is the median of the aircraft — one
        aircraft whose position is a little off cannot pull it.  (Leaving the
        aircraft far from it out of the references was tried on the recording
        of 19 Nov 2026 and made the fixes worse — not done.)"""
        meds = {}
        allr = []
        acs = self._bias_ac[bit]
        for ic in list(acs):
            dq = acs[ic]
            while dq and t - dq[0][0] > BIAS_SEC:
                dq.popleft()
            if not dq:
                del acs[ic]
                continue
            allr.extend(x[1] for x in dq)
            if len(dq) >= BIAS_MIN_N:
                meds[ic] = _med([x[1] for x in dq])
        if meds:
            c = _med(list(meds.values()))
        elif len(allr) >= 30:
            c = _med(allr)
        else:
            return
        self.bias[bit] = c
        self.bias_n[bit] = len(meds)
        # for the Charts view: the constant over time shows how steady the receivers' GPS time is
        # (from 2026-11-20; only values that rest on at least three aircraft)
        if len(meds) >= 3 and self.acc_m is not None:
            rid = self.names.get(bit, str(bit))
            for acc, cap in ((self.acc_m, 12), (self.acc_h, 400)):
                lst = acc.gb.setdefault(rid, [])
                if len(lst) < cap:
                    lst.append((c, len(meds)))

    # ── the counter clock ────────────────────────────────────────────────
    def _line(self, bit: int, t: float, icao: str):
        """Offset (ns, relative to base) of counter receiver bit at t and its
        sigma, from the other aircraft's references; None without enough."""
        key = (bit, icao, int(t))
        hit = self._fit_cache.get(key)
        if hit is not None:
            if hit is False:
                self._held = None
                self._lvl = False
                return None
            self._held = hit[4]
            self._lvl = hit[5]
            if hit[4] is not None:
                self.held[bit] = (t, hit[4], hit[3])
            return (hit[0] + hit[1] * (t - hit[2]), hit[3])
        bins = self.refs[bit]
        pts = []
        for sec in range(int(t - CLK_BACK), int(t + DELAY) + 1):
            for p in bins.get(sec, ()):
                if p[2] != icao:
                    pts.append(p)
        res = False
        late = False                               # fitted, but its last reference is old: the carried clock is better
        one_ln = False                             # fitted on the references of one aircraft
        nac = len({p[2] for p in pts})
        span = max(p[0] for p in pts) - min(p[0] for p in pts) if pts else 0.0
        # several other aircraft, or one with many references over a long stretch (from 2026-11-20)
        if len(pts) >= CLK_MIN_N and span >= CLK_MIN_SPAN and (
                nac >= CLK_MIN_AC or (nac == 1 and len(pts) >= CLK1_MIN_N and span >= CLK1_MIN_SPAN)):
            a = b = sig = None
            use = pts
            for _ in range(3):
                nn = len(use)
                mt = sum(p[0] for p in use) / nn
                mo = sum(p[1] for p in use) / nn
                sxx = sum((p[0] - mt) ** 2 for p in use)
                if sxx <= 0:
                    break
                b = sum((p[0] - mt) * (p[1] - mo) for p in use) / sxx
                a = mo
                rs = [abs(p[1] - (a + b * (p[0] - mt))) for p in use]
                sig = 1.4826 * _med(rs)
                lim = max(150.0, 3.0 * sig)
                nxt = [p for p, r in zip(use, rs) if r <= lim]
                if len(nxt) == len(use) or len(nxt) < CLK_MIN_N:
                    break
                use = nxt
            if a is not None and sig is not None:
                uac = len({p[2] for p in use})
                if uac >= CLK_MIN_AC:
                    if sig <= CLK_MAX_SIG:
                        res = (a, b, mt, sig)
                # what is left is of one aircraft (also when the others' references were thrown out as
                # outliers): the stricter conditions, and a wider timing error for the fix
                elif len(use) >= CLK1_MIN_N and sig <= CLK1_MAX_SIG \
                        and max(p[0] for p in use) - min(p[0] for p in use) >= CLK1_MIN_SPAN \
                        and (not CLK1_CONFIRMED or 2 * sum(1 for p in use if p[3]) >= len(use)):
                    res = (a, b, mt, math.hypot(max(sig, SIG_CNT_NS), CLK1_ADD_NS))
                    one_ln = True
                self.clk[bit] = {"t": t, "n": len(use), "ac": uac,
                                 "sig": round(sig, 1), "drift": round(b, 2)}
                if res is False:
                    self.clk[bit]["weak"] = True       # fitted, but not good enough for a fix
                else:
                    late = t - max(p[0] for p in use) > CLK_HOLD_AFTER
                if self.acc_m is not None and len(self.acc_m.clock) < 200:
                    ck = (sig, b, len(use), uac)
                    self.acc_m.clock.append(ck)
                    if len(self.acc_h.clock) < 3000:
                        self.acc_h.clock.append(ck)
        held = None
        # a clock proven steady (from 2026-12-30): its level, where no line of two or more aircraft is at hand
        sm = self._steady_line(bit, t) if STEADY_ON and (res is False or late or one_ln or STEADY_PREFER) else None
        if sm is not None:
            if res is False or late:
                held = sm[4]                       # carried: no reference aircraft for this reply
            res = sm[:4]
        elif res is False or late:
            hm = self._hold_line(bit, t, icao)
            if hm is not None:
                res, held = hm[:4], hm[4]
        if len(self._fit_cache) > 4000:
            self._fit_cache.clear()
        self._fit_cache[key] = False if res is False else res + (held, sm is not None)
        self._held = held
        self._lvl = sm is not None
        if res is False:
            return None
        if held is not None:
            self.held[bit] = (t, held, res[3])
        return (res[0] + res[1] * (t - res[2]), res[3])

    def _hold_sync(self, bit: int, upto: int) -> None:
        """The references of the finished seconds (≤ upto) as one entry per second and aircraft — the memory of the
        carried clock (CLK_HOLD_KEEP seconds; the references themselves are kept for 90 s only)."""
        done = self._hold_done.get(bit, -1)
        if upto <= done:
            return
        bins = self.refs[bit]
        hq, ics = self.hold[bit], self._hold_ics[bit]
        n0 = len(hq)
        for sec in sorted(k for k in bins if done < k <= upto):
            by: dict = {}
            for p in bins[sec]:
                by.setdefault(p[2], []).append(p)
            for ic, v in by.items():
                hq.append((sum(p[0] for p in v) / len(v), _med([p[1] for p in v]), len(v), ic, sum(1 for p in v if p[3])))
                ics[ic] += 1
        self._hold_done[bit] = upto
        if STEADY_ON:
            self._steady_feed(bit, upto, [hq[i] for i in range(n0, len(hq))])
        while hq and upto - hq[0][0] > CLK_HOLD_KEEP:
            ic = hq.popleft()[3]
            ics[ic] -= 1
            if ics[ic] <= 0:
                del ics[ic]

    def _steady_feed(self, bit: int, upto: int, new: list) -> None:
        """The steady clock of counter receiver bit, kept up with the entries of the seconds just finished: do the
        references still agree with the level, is a level sample due, is the clock proven steady (STEADY_*)."""
        st = self.steady.get(bit)
        chk = self._st_chk[bit]
        if st is not None and new:
            off = False
            for e in new:
                dv = e[1] - st["lvl"]
                chk.append((e[0], dv, e[3]))
                if abs(dv) <= STEADY_DROP:
                    if e[0] > st["t"]:
                        st["t"] = e[0]             # a reference agrees: the level is confirmed up to here
                else:
                    off = True
            while chk and upto - chk[0][0] > 120.0:
                chk.popleft()
            last = list(chk)[-3:]
            st["susp"] = len(last) == 3 and all(abs(x[1]) > STEADY_JUMP for x in last)    # a new count: not used from the first seconds
            jump = len(chk) >= 10 and all(abs(x[1]) > STEADY_JUMP for x in list(chk)[-10:])     # ten seconds of a new count
            q = st.get("q")
            w = st.get("wait")
            why = None
            if w is not None:
                why = self._steady_wait(bit, st, w, chk, upto, jump)
            elif off or q is not None:
                by: dict = {}
                for _, dv, ic in chk:
                    by.setdefault(ic, []).append(dv)
                md = [_med(v) for v in by.values() if len(v) >= 10]
                offs = [m for m in md if abs(m) > STEADY_DROP]
                none_on = bool(offs) and len(offs) == len(md)
                far = none_on and max(abs(m) for m in offs) > STEADY_JUMP
                # off alike: two or more of them, and at least half, within STEADY_DROP of each other (around their
                # median) — with several aircraft one that is late on top of it must not hide the others' agreement
                m0 = _med(offs) if offs else 0.0
                near = [m for m in offs if abs(m - m0) <= STEADY_DROP / 2.0]
                alike = none_on and len(near) >= 2 and 2 * len(near) >= len(offs)
                if jump or far:
                    why = "a new count"            # ten seconds of it, or every aircraft: dropped at once
                elif alike:
                    # nobody on the level and several aircraft off alike: in question (see STEADY_Q_*) — not used,
                    # and dropped only when it lasts
                    if q is None or upto - q["t"] > STEADY_Q_FORGET:
                        if q is None:
                            self.c["steady_q"] += 1
                            log.info("MLAT: the references of %s disagree with its level (%d aircraft off by about %d ns) — the level is "
                                     "not used until one agrees, and dropped if this lasts %d min", self.names.get(bit, bit),
                                     len(near), int(_med(near)), int(STEADY_Q_SEC / 60))
                        q = st["q"] = {"t0": float(upto), "t": float(upto), "dur": 0.0, "off": _med(near), "n": len(near)}
                    else:
                        q["dur"] += min(max(0.0, upto - q["t"]), STEADY_Q_GAP)
                        q["t"], q["off"], q["n"] = float(upto), _med(near), len(near)
                    if q["dur"] >= STEADY_Q_SEC:
                        why = "%d aircraft off by about %d ns for %d min" % (len(near), int(_med(near)), int(q["dur"] / 60))
                elif q is not None and len(md) > len(offs):
                    # an aircraft is on the level again: they were off, not the clock
                    log.info("MLAT: a reference of %s agrees with its level again (in question for %d s) — the level is used as before",
                             self.names.get(bit, bit), int(upto - q["t0"]))
                    st.pop("q", None)
            if why is not None:
                self.steady.pop(bit, None)
                self._st_s[bit].clear()
                chk.clear()
                if w is not None:
                    self.c["steady_unkept"] += 1
                    log.info("MLAT: the level of %s kept over the restart is not used (%s) — proving its clock steady again",
                             self.names.get(bit, bit), why)
                else:
                    self.c["steady_drop"] += 1
                    log.info("MLAT: the clock of %s has left its level (%s) — proving it steady again", self.names.get(bit, bit), why)
                st = None
        if upto < self._st_next.get(bit, 0):
            return
        self._st_next[bit] = upto + STEADY_STEP
        if st is not None and st.get("wait") is not None:
            return                                 # a kept level not yet confirmed: no samples move it
        by: dict = {}
        for e in reversed(self.hold[bit]):
            if upto - e[0] > STEADY_WIN:
                break
            by.setdefault(e[3], []).append(e[1])
        meds = [_med(v) for v in by.values() if len(v) >= STEADY_AC_SEC]
        if len(meds) < STEADY_MIN_AC:
            return
        lv = _med(meds)
        if st is not None and abs(lv - st["lvl"]) > STEADY_DROP:
            return                                 # a sample off the level does not move it (the check above decides)
        s = self._st_s[bit]
        if st is None and s and abs(lv - s[-1][1]) > STEADY_JUMP:
            s.clear()                              # a new count: the samples of the old one prove nothing
        s.append((float(upto), lv, len(meds)))
        # samples behind the level: the last STEADY_AVG seconds; kept for the rate: STEADY_HIST while steady
        while s[-1][0] - s[0][0] > (STEADY_HIST if st is not None else STEADY_AVG):
            s.popleft()
        rc = [x for x in s if s[-1][0] - x[0] <= STEADY_AVG]
        mid = _med([x[1] for x in rc])
        if st is not None:
            st["lvl"], st["n"], st["r"], st["smp"] = mid, len(rc), self._steady_rate(s), (float(upto), lv)
            return
        near = [x for x in s if abs(x[1] - mid) <= STEADY_TOL / 2.0]
        if len(near) >= STEADY_PROVE[1] and near[-1][0] - near[0][0] >= STEADY_PROVE[0] and 20 * len(near) >= 17 * len(s):
            l0 = _med([x[1] for x in near])
            self.steady[bit] = {"lvl": l0, "lvl0": l0, "t": float(upto), "since": float(upto), "n": len(near), "susp": False,
                                "r": self._steady_rate(near), "smp": (float(upto), lv)}
            chk.clear()
            # only the samples on the level stay (a restart of the count within the last hour left others, far off —
            # in the rate they would make the clock look unsteady for good)
            s.clear()
            s.extend(near)
            self.c["steady_on"] += 1
            log.info("MLAT: the clock of %s is steady (%d level samples over %d min within %d ns) — its level is held "
                     "when no reference aircraft is heard", self.names.get(bit, bit), len(near),
                     int((near[-1][0] - near[0][0]) / 60), int(max(x[1] for x in near) - min(x[1] for x in near)))

    def _steady_wait(self, bit: int, st: dict, w: dict, chk, upto: int, jump: bool):
        """A level kept over a restart, not yet confirmed (STKEEP_*): confirm it (the wait ends, None), leave it
        waiting (None) or give the reason why it is not kept."""
        by: dict = {}
        for _, dv, ic in chk:
            by.setdefault(ic, []).append(dv)
        md = [_med(v) for v in by.values() if len(v) >= STKEEP_N]
        if jump or (md and all(abs(m) > STEADY_JUMP for m in md)):
            return "a new count"
        if not md:
            return None
        on = [m for m in md if abs(m) <= STKEEP_TOL]
        offs = [m for m in md if abs(m) > STEADY_DROP]
        m0 = _med(offs) if offs else 0.0
        near = [m for m in offs if abs(m - m0) <= STEADY_DROP / 2.0]
        alike = len(near) >= 2 and 2 * len(near) >= len(offs)
        if on and not (alike and len(near) > len(on)):
            st.pop("wait", None)
            self.c["steady_kept"] += 1
            log.info("MLAT: the level of %s kept over the restart is confirmed (%d aircraft on it, %d ns off; %d s after the "
                     "start) — the clock is steady as before, proven %d min ago", self.names.get(bit, bit), len(on),
                     int(round(_med(on))), int(upto - w["t0"]), int(max(0.0, upto - st["since"]) / 60))
            return None
        if alike and len(offs) == len(md):
            return "%d aircraft off by about %d ns and none on it" % (len(near), int(_med(near)))
        w["dur"] += min(max(0.0, upto - w["t"]), STEADY_Q_GAP)
        w["t"] = float(upto)
        if w["dur"] >= STKEEP_WAIT_SEC:
            return "no aircraft confirmed it in %d min" % int(STKEEP_WAIT_SEC / 60)
        return None

    def _keep_sig(self) -> list:
        """What a kept level rests on besides the receiver itself: a change of any of it and the level is proven anew."""
        return [STKEEP_V, self.names.get(self.main), STEADY_STEP, STEADY_WIN, STEADY_AC_SEC, STEADY_MIN_AC,
                list(STEADY_PROVE), STEADY_TOL, STEADY_AVG, STEADY_DROP, STEADY_JUMP]

    def steady_save(self, now: float):
        """The steady clocks as they are, for the recorder's row (mlat_meta "steady_keep"): {"v", "sig", "rx": {id:
        entry}} — per counter receiver the base of its offsets, the state, the level samples, the antenna places
        the level rests on and the time.  A level that is waiting, in question or suspected keeps the entry made
        before; one that is gone has none.  None: the keeping is switched off."""
        if not self.keep_on:
            return None
        for b in self.cnt:
            st = self.steady.get(b)
            base = self.base.get(b)
            if st is None or base is None:
                self._keep.pop(b, None)
                continue
            if st.get("wait") is not None or st.get("q") is not None or st["susp"]:
                continue
            sm, sb = self.site.get(self.main), self.site.get(b)
            if sm is None or sb is None:
                self._keep.pop(b, None)
                continue
            smp = st.get("smp")
            self._keep[b] = {
                "saved": round(float(now), 1), "hz": self.hz[b], "base": int(base),
                "lvl": round(st["lvl"], 2), "lvl0": round(st["lvl0"], 2), "t": round(st["t"], 2), "since": round(st["since"], 1),
                "n": int(st["n"]), "r": round(st["r"], 6), "smp": None if smp is None else [round(smp[0], 1), round(smp[1], 2)],
                "s": [[round(x[0], 1), round(x[1], 2), int(x[2])] for x in self._st_s[b]],
                "site": [[round(v, 1) for v in sm], [round(v, 1) for v in sb]],
            }
        return {"v": STKEEP_V, "sig": self._keep_sig(), "rx": {self.names[b]: e for b, e in self._keep.items()}}

    def steady_restore(self, row, now: float) -> int:
        """At the start of the engine, before its first reply: the row of steady_save() as the recorder stored it.
        Every level that may be kept is put back, waiting for its confirmation; the number of them.  Whatever is
        wrong with the row: nothing is restored and the clock is proven anew, as before 2027."""
        if not self.keep_on or not isinstance(row, dict):
            return 0
        rxs = row.get("rx")
        if not isinstance(rxs, dict) or not rxs:
            return 0
        if row.get("v") != STKEEP_V or row.get("sig") != self._keep_sig():
            log.info("MLAT: the steady clock is proven anew after this start (the saved level was made with other settings)")
            return 0
        n = 0
        for b in self.cnt:
            e = rxs.get(self.names[b])
            if e is None:
                continue
            try:
                why = self._keep_put(b, e, float(now))
            except Exception as exc:               # noqa: BLE001 — a row that does not read: as if there were none
                self.steady.pop(b, None)
                self.base.pop(b, None)
                self._st_s[b].clear()
                self._keep.pop(b, None)
                why = "the saved level does not read: %s" % exc
            if why is None:
                n += 1
                st = self.steady[b]
                log.info("MLAT: the steady clock of %s is kept over the restart (proven %d min ago, saved %d s ago, %d level "
                         "samples) — its level is used once a reference aircraft agrees with it", self.names[b],
                         int(max(0.0, now - st["since"]) / 60), int(st["wait"]["age"]), len(self._st_s[b]))
            else:
                log.info("MLAT: the steady clock of %s is proven anew after this start (%s)", self.names[b], why)
        return n

    def _keep_put(self, b: int, e: dict, now: float):
        """One saved entry put back for counter receiver b, or the reason why not (nothing is changed then)."""
        if b in self.base or b in self.steady:
            return "the engine has already heard references"
        fin = math.isfinite
        age = now - float(e["saved"])
        if not (-5.0 <= age <= STKEEP_MAX_SEC):
            return "the level was saved %d min ago, more than %d" % (int(age / 60), int(STKEEP_MAX_SEC / 60)) if age > 0 \
                else "the level was saved in the future"
        if float(e["hz"]) != self.hz[b]:
            return "another counter rate"
        sm, sb = self.site.get(self.main), self.site.get(b)
        if sm is None or sb is None:
            return "an antenna place is not known yet"
        if math.dist(sm, e["site"][0]) > STKEEP_SITE_M or math.dist(sb, e["site"][1]) > STKEEP_SITE_M:
            return "an antenna place has changed"
        base = e["base"]
        if isinstance(base, bool) or not isinstance(base, int):
            return "no base"
        lvl, lvl0, t, since, r, cnt = float(e["lvl"]), float(e["lvl0"]), float(e["t"]), float(e["since"]), float(e["r"]), int(e["n"])
        if not (fin(lvl) and fin(lvl0) and fin(t) and fin(since) and fin(r)) or r <= 0.0 or cnt < 1:
            return "values that cannot be"
        if not (since <= t <= float(e["saved"]) + 5.0):
            return "values that cannot be"
        smp = e.get("smp")
        if smp is not None:
            smp = (float(smp[0]), float(smp[1]))
            if not (fin(smp[0]) and fin(smp[1])):
                return "values that cannot be"
        s = [(float(x[0]), float(x[1]), int(x[2])) for x in e["s"]]
        if not (STEADY_PROVE[1] <= len(s) <= int(STEADY_HIST / STEADY_STEP) + 10):
            return "too few or too many level samples"
        if any(not (fin(x[0]) and fin(x[1])) for x in s) \
                or any(s[i][0] <= s[i - 1][0] for i in range(1, len(s))) or s[-1][0] > float(e["saved"]) + 5.0:
            return "level samples that cannot be"
        g = max(0.0, now - t)
        if g > STEADY_MAX or math.hypot(SIG_CNT_NS, r * g) > CLK_MAX_SIG:
            return "no reference has agreed with the level for %d min: past its hold limit" % int(g / 60)
        self.base[b] = base
        self._st_s[b].clear()
        self._st_s[b].extend(s)
        self._st_chk[b].clear()
        self.steady[b] = {"lvl": lvl, "lvl0": lvl0, "t": t, "since": since, "n": cnt, "susp": False, "r": r, "smp": smp,
                          "wait": {"t0": now, "t": now, "dur": 0.0, "age": age}}
        self._keep[b] = e
        return None

    def _steady_line(self, bit: int, t: float):
        """The level of a clock proven steady at t: (offset, 0, t, sigma, seconds since the last agreeing reference),
        or None — not proven, its newest references disagree (a new count, or in question), or carried for more than
        STEADY_MAX."""
        st = self.steady.get(bit)
        if st is None or st["susp"] or st.get("wait") is not None:
            return None                            # … or kept over a restart and not yet confirmed (STKEEP_*)
        q = st.get("q")
        if q is not None and t - q["t"] <= STEADY_Q_HOLD:
            return None                            # the references disagree with it right now (STEADY_Q_*)
        g = max(0.0, t - st["t"])
        if g > STEADY_MAX:
            return None
        sig = math.hypot(SIG_CNT_NS, st["r"] * g)
        if sig > CLK_MAX_SIG:
            return None
        return (st["lvl"], 0.0, t, sig, g)

    @staticmethod
    def _steady_rate(smp) -> float:
        """The rate (ns/s) the clock behind these level samples could still have: |slope| + twice its standard
        error, at least STEADY_NS_S."""
        n = len(smp)
        if n < 3:
            return 1.0
        mt = sum(x[0] for x in smp) / n
        ml = sum(x[1] for x in smp) / n
        sxx = sum((x[0] - mt) ** 2 for x in smp)
        if sxx <= 0:
            return 1.0
        b = sum((x[0] - mt) * (x[1] - ml) for x in smp) / sxx
        rs = sum((x[1] - ml - b * (x[0] - mt)) ** 2 for x in smp) / max(1, n - 2)
        return max(STEADY_NS_S, abs(b) + 2.0 * math.sqrt(rs / sxx))

    def _hold_line(self, bit: int, t: float, icao: str):
        """The carried clock of counter receiver bit at t: (offset at t, slope, t, sigma, seconds carried) or None.
        A curve through the references of the last CLK_HOLD_KEEP seconds (one point per second and aircraft, so that
        every aircraft counts alike), continued past the last of them; the timing error grows by CLK_HOLD_NS_S for
        every second carried.  The aircraft's own references are left out — its fix never rests on its own position."""
        if bit not in self.hold or CLK_HOLD_MAX <= 0:
            return None
        self._hold_sync(bit, int(self.now) - 1)
        hq = self.hold[bit]
        if len(hq) < CLK_HOLD_LIN[1]:
            return None
        own = icao if self._hold_ics[bit].get(icao) else None
        key = (bit, own)
        c = self._hold_fit.get(key)
        if c is not None and c[0] == self._hold_done[bit]:
            md = c[1]
        else:
            md = self._hold_model([e for e in hq if e[3] != own] if own else list(hq))
            if len(self._hold_fit) > 200:
                self._hold_fit.clear()
            self._hold_fit[key] = (self._hold_done[bit], md)
        if md is False:
            return None
        te, c0, c1, c2, sg, one = md
        g = t - te
        if g > CLK_HOLD_MAX or g < -(DELAY + 1.0):
            return None
        ga = max(0.0, g)
        sig = math.hypot(math.hypot(max(sg, SIG_CNT_NS), CLK1_ADD_NS if one else 0.0), CLK_HOLD_NS_S * ga)
        if sig > CLK_MAX_SIG:
            return None
        return (c0 + c1 * g + c2 * g * g, c1 + 2.0 * c2 * g, t, sig, ga)

    @staticmethod
    def _hold_model(pts: list):
        """(t of the last reference, offset there, slope, curvature, scatter, rests on one aircraft) of the
        entries, or False."""
        if len(pts) < CLK_HOLD_LIN[1]:
            return False
        te = pts[-1][0]
        deg = 2 if (te - pts[0][0] >= CLK_HOLD_QUAD[0] and len(pts) >= CLK_HOLD_QUAD[1]) else 1
        if deg == 1:
            pts = [e for e in pts if te - e[0] <= 120.0]
            if len(pts) < CLK_HOLD_LIN[1] or te - pts[0][0] < CLK_HOLD_LIN[0]:
                return False
        if len(pts) > 1500:                        # busy minutes: every k-th of the older entries is enough
            k = len(pts) // 1200 + 1
            pts = pts[:-120:k] + pts[-120:]
        o0 = pts[-1][1]
        co, sg = None, 0.0
        for _ in range(3):
            co = _polyfit([e[0] - te for e in pts], [e[1] - o0 for e in pts], deg)
            if co is None:
                return False
            rs = [abs(e[1] - o0 - (co[0] + co[1] * (e[0] - te) + co[2] * (e[0] - te) ** 2)) for e in pts]
            sg = 1.4826 * _med(rs)
            lim = max(150.0, 3.0 * sg)
            keep = [e for e, r in zip(pts, rs) if r <= lim]
            if len(keep) == len(pts) or len(keep) < CLK_HOLD_LIN[1]:
                break
            pts = keep
        if sg > CLK_HOLD_MAX_SIG:
            return False
        # what the end of the curve rests on, after the outliers are gone: two or more aircraft with a few seconds
        # each — or one, under the conditions of a one-aircraft line
        by: dict = {}
        for e in pts:
            if te - e[0] <= CLK_HOLD_END[0]:
                by.setdefault(e[3], []).append(e)
        strong = [v for v in by.values() if len(v) >= 3]
        one = len(strong) < CLK_MIN_AC
        if one:
            v = max(by.values(), key=len) if by else []
            nrep = sum(e[2] for e in v)
            if nrep < CLK1_MIN_N or len(v) < CLK1_MIN_SPAN or v[-1][0] - v[0][0] < CLK1_MIN_SPAN \
                    or (CLK1_CONFIRMED and 2 * sum(e[4] for e in v) < nrep):
                return False
        else:
            nrep = sum(e[2] for v in strong for e in v)
            if sum(len(v) for v in strong) < CLK_HOLD_END[1] or nrep < CLK_HOLD_END[2]:
                return False
        return (te, o0 + co[0], co[1], co[2], sg, one)

    # ── solving (recorder thread) ────────────────────────────────────────
    def _process(self) -> None:
        lim = self.now - DELAY
        while self.pending and self.pending[0][0] <= lim:
            t, icao, arr, gbits, cbits, alt, ls = self.pending.popleft()
            try:
                self._one(t, icao, arr, gbits, cbits, alt, ls)
            except Exception as exc:               # noqa: BLE001
                self.c["error"] += 1
                log.debug("MLAT fix failed for %s: %s", icao, exc)
        if self.c["heard3"] % 500 == 0:
            self._prune()

    def _one(self, t, icao, arr, gbits, cbits, alt, ls) -> None:
        if alt is None:
            self.c["no_alt"] += 1
            self.acc_m.c["nh"] += 1
            self.acc_h.c["nh"] += 1
            return
        a = self.ac.get(icao)
        if a is None:
            reg = ls.get("registration") or ""
            if self.blocked_reg and any(reg.upper().startswith(p.upper()) for p in self.blocked_reg if p):
                self.c["blocked"] += 1
                return
            a = self.ac[icao] = {"hyps": [], "sec": 0, "nsec": 0, "trk": deque(), "adsb": deque(),
                                 "last": None, "n": 0, "t0": t, "res": False, "init_t": 0.0,
                                 "errs": deque(maxlen=120), "amb": 0}
        sec = int(t)
        if a["sec"] != sec:
            a["sec"], a["nsec"] = sec, 0
        if a["nsec"] >= SOLVES_PER_S:
            self.c["skipped"] += 1
            self.acc_m.c["sk"] += 1
            self.acc_h.c["sk"] += 1
            return
        a["nsec"] += 1
        h = self._height(float(alt), t)
        if h is None:
            self.c["no_height"] += 1
            self.acc_m.c["nh"] += 1
            self.acc_h.c["nh"] += 1
            return
        ref = self.main if self.main in gbits else gbits[0]
        t_ref = arr[ref] - self.bias.get(ref, 0.0)
        s0 = self.site[ref]
        rx = [(s0[0], s0[1], s0[2], 0.0, 1.0)]
        sg = [(s0[0], s0[1], s0[2], 0.0)]
        s_gps = SIG_GPS_NS * math.sqrt(2.0) * C_AIR * 1e-9
        for b in gbits:
            if b == ref:
                continue
            dr = ((arr[b] - self.bias.get(b, 0.0)) - t_ref) * C_AIR * 1e-9
            s = self.site[b]
            rx.append((s[0], s[1], s[2], dr, 1.0 / (s_gps * s_gps)))
            sg.append((s[0], s[1], s[2], s_gps))
        for b in cbits:
            ln = self._line(b, t, icao)
            if ln is None:
                self.c["no_clock"] += 1
                self.t_nc = self.now
                self.acc_m.c["nc"] += 1
                self.acc_h.c["nc"] += 1
                continue
            o, sig = ln
            if self._held is not None:
                self.c["held"] += 1
                self.acc_m.c["hd"] += 1
                self.acc_h.c["hd"] += 1
                if self._lvl:                      # … on the held level of a steady clock (from 2026-12-30)
                    for acc in (self.acc_m, self.acc_h):
                        acc.c["hl"] += 1
                        if self._held > acc.hm:
                            acc.hm = self._held
            # arrival in GPS time = counter ns − (base + offset); against the reference receiver
            dr = ((arr[b] - self.base[b] - arr[ref]) - o + self.bias.get(ref, 0.0)) * C_AIR * 1e-9
            s = self.site[b]
            s_c = math.hypot(max(sig, SIG_CNT_NS), SIG_GPS_NS) * C_AIR * 1e-9
            rx.append((s[0], s[1], s[2], dr, 1.0 / (s_c * s_c)))
            sg.append((s[0], s[1], s[2], s_c))
        if len(rx) < 3:
            return
        self.c["tried"] += 1
        self.acc_m.c["tr"] += 1
        self.acc_h.c["tr"] += 1
        hyps = a["hyps"]
        if STALE_DROP and hyps and any(t - hy["tu"] > HYP_DROP_SEC for hy in hyps):
            # a hypothesis that has had no fix for this long is not picked up again: after a gap in the
            # reception the aircraft starts afresh, and is unresolved until its motion has been checked
            a["hyps"] = hyps = [hy for hy in hyps if t - hy["tu"] <= HYP_DROP_SEC]
            if not hyps:
                a["res"] = False
                a["doubt"] = False
        got = poor = False
        vrep = None                                # the aircraft's reported motion, when fresh
        if KF_ON and KF_VEL_SIG > 0.0:
            gs_, tk_, vt_ = ls.get("groundspeed"), ls.get("track"), ls.get("vel_ts")
            if gs_ is not None and tk_ is not None and vt_ is not None and abs(t - vt_) <= KF_VEL_AGE and 40 <= gs_ <= 700:
                a_ = math.radians(float(tk_))
                vrep = (float(gs_) * KT * math.sin(a_), float(gs_) * KT * math.cos(a_))
        vh = (None, None, None)                    # the velocity report of this moment, kept with the history point
        gs_, tk_, vt_ = ls.get("groundspeed"), ls.get("track"), ls.get("vel_ts")
        if gs_ is not None and tk_ is not None and vt_ is not None and abs(t - vt_) <= VEL_FRESH and 40 <= gs_ <= 700:
            a_ = math.radians(float(tk_))
            vh = (float(vt_), float(gs_) * KT * math.sin(a_), float(gs_) * KT * math.cos(a_))
        for hy in hyps:
            dt = t - hy["t"]
            pe, pn = hy["e"] + hy["ve"] * dt, hy["n"] + hy["vn"] * dt
            s = solve(self.fr, rx, h, pe, pn)
            if s is None:
                continue
            ex = expected_error(self.fr, sg, h, s[0], s[1])
            if ex is None or ex > MAX_EXP_M:
                poor = True
                continue
            young = hy["k"] < 3
            gate = max(GATE_M, GATE_SIGMA * ex) * (2.0 if young else 1.0) + GATE_MPS * max(dt, 0.0) * (2.5 if young else 1.0)
            de, dn = s[0] - pe, s[1] - pn
            if math.hypot(de, dn) > gate or (len(rx) > 3 and s[2] > 600.0):
                continue
            if dt > 0.05 and KF_ON and hy.get("P") is not None:
                cv = fix_cov(self.fr, sg, h, s[0], s[1])
                if cv is not None:
                    x, P = [hy["e"], hy["n"], hy["ve"], hy["vn"]], hy["P"]
                    _kf_predict(x, P, dt, KF_ACC)
                    f2 = KF_R_SCALE * KF_R_SCALE
                    fl = 0.5 * EXP_FLOOR_M * EXP_FLOOR_M
                    _kf_update(x, P, 0, s[0], s[1], f2 * cv[0] + fl, f2 * cv[1], f2 * cv[2] + fl)
                    if vrep is not None:
                        vs = KF_VEL_SIG * KF_VEL_SIG
                        _kf_update(x, P, 2, vrep[0], vrep[1], vs, 0.0, vs)
                    hy["e"], hy["n"], hy["ve"], hy["vn"] = x
                    hy["t"] = t
            elif dt > 0.05:
                al, be = (0.4, 0.05) if hy["k"] >= 6 else (0.7, 0.3)
                hy["e"], hy["n"] = pe + al * de, pn + al * dn
                d_ = max(dt, 0.4)
                hy["ve"] += be * de / d_
                hy["vn"] += be * dn / d_
                hy["t"] = t
            hy["k"] += 1
            hy["raw"] = (s[0], s[1])
            hy["tu"] = t
            hi = hy["hist"]
            if not hi or t - hi[-1][0] >= 0.5:
                hi.append((t, s[0], s[1]) + vh)
            got = True
        if len(hyps) > 1:
            # hypotheses that have run into the same solution are one: the older stays
            hyps.sort(key=lambda hy: hy["t0"])
            keep = []
            for hy in hyps:
                if not any(math.hypot(hy["e"] - k["e"], hy["n"] - k["n"]) < MERGE_M for k in keep):
                    keep.append(hy)
            if len(keep) != len(hyps):
                a["hyps"] = hyps = keep
        if poor and not got:
            self.c["poor"] += 1
            self.acc_m.c["po"] += 1
            self.acc_h.c["po"] += 1
        if not got and t - a["init_t"] >= (2.0 if not hyps else 6.0):
            a["init_t"] = t
            self._init(a, rx, sg, h, t)
        elif REINIT_DOUBT and a.get("doubt") and len(hyps) == 1 and t - a["init_t"] >= 6.0:
            a["init_t"] = t                        # the track is in doubt: let the other solution compete
            self._init(a, rx, sg, h, t)
        self._judge(a, t, ls)
        if len(rx) > 3 and len(a["hyps"]) == 1:
            a["res"] = True                        # four receivers: the fix checks itself
            a["other"] = False
        elif SINGLE_ALONE and len(a["hyps"]) == 1 and not a["res"] and t - a.get("oth_t", 0.0) >= OTHER_EVERY:
            self._others(a, a["hyps"][0], rx, h, t)
        hy = a["hyps"][0] if a["hyps"] else None
        if hy is None or hy.get("tu") != t:
            return
        self._emit(icao, a, hy, t, h, float(alt), sg, ls, len(rx))

    def _init(self, a: dict, rx: list, sg: list, h: float, t: float) -> None:
        found = []
        left = []                                  # solutions that exist but cannot be used (too far / too poor)
        for e0, n0 in _STARTS:
            s = solve(self.fr, rx, h, e0, n0)
            if s is None:
                continue
            if len(rx) > 3 and s[2] > 600.0:
                continue
            if math.hypot(s[0], s[1]) > MAX_RANGE_M:
                if math.hypot(s[0], s[1]) <= OTHER_MAX_M and s[2] <= OTHER_RES_M:
                    left.append(s)
                continue
            if any(math.hypot(s[0] - f[0], s[1] - f[1]) < 300.0 for f in found):
                continue
            ex = expected_error(self.fr, sg, h, s[0], s[1])
            if ex is None or ex > MAX_EXP_M:
                if s[2] <= OTHER_RES_M:
                    left.append(s)
                continue
            found.append(s)
        if len(rx) == 3:
            a["other"] = any(all(math.hypot(s[0] - f[0], s[1] - f[1]) > OTHER_SEP_M for f in found) for s in left)
            a["oth_t"] = t
        for s in found:
            cv = fix_cov(self.fr, sg, h, s[0], s[1]) if KF_ON else None
            if any(math.hypot(s[0] - hy["e"], s[1] - hy["n"]) < 3000.0 for hy in a["hyps"]):
                continue
            if len(a["hyps"]) >= 3:
                break
            self._hid = getattr(self, "_hid", 0) + 1
            a["hyps"].append({"id": self._hid, "e": s[0], "n": s[1], "ve": 0.0, "vn": 0.0, "t": t, "t0": t, "k": 1,
                              "raw": (s[0], s[1]), "tu": t, "dv": None,
                              "hist": deque([(t, s[0], s[1])], maxlen=50)})
            if cv is not None:
                f2 = KF_R_SCALE * KF_R_SCALE
                fl = 0.5 * EXP_FLOOR_M * EXP_FLOOR_M
                a["hyps"][-1]["P"] = [[f2 * cv[0] + fl, f2 * cv[1], 0.0, 0.0], [f2 * cv[1], f2 * cv[2] + fl, 0.0, 0.0],
                                      [0.0, 0.0, 250.0 ** 2, 0.0], [0.0, 0.0, 0.0, 250.0 ** 2]]
        if found:
            self.c["init"] += 1

    def _others(self, a: dict, hy: dict, rx: list, h: float, t: float) -> None:
        """Is there another solution of the same time differences than the single track's?  (Three receivers; one
        that is too far or too poorly determined to be used counts: the aircraft may be there.)"""
        a["oth_t"] = t
        dt = t - hy["t"]
        pe, pn = hy["e"] + hy["ve"] * dt, hy["n"] + hy["vn"] * dt
        for e0, n0 in _STARTS:
            s = solve(self.fr, rx, h, e0, n0)
            if s is None or s[2] > OTHER_RES_M or math.hypot(s[0], s[1]) > OTHER_MAX_M:
                continue
            if math.hypot(s[0] - pe, s[1] - pn) > OTHER_SEP_M:
                a["other"] = True
                return
        a["other"] = False

    def _judge(self, a: dict, t: float, ls: dict) -> None:
        """Drop silent hypotheses; choose between two by the reported motion."""
        hyps = [hy for hy in a["hyps"] if t - hy["tu"] <= HYP_DROP_SEC]
        v = None
        gs, trk, vts = ls.get("groundspeed"), ls.get("track"), ls.get("vel_ts")
        if gs is not None and trk is not None and vts is not None and abs(t - vts) <= VEL_FRESH and 40 <= gs <= 700:
            tr = math.radians(float(trk))
            v = (float(gs) * KT * math.sin(tr), float(gs) * KT * math.cos(tr))
        for hy in hyps:
            hi = hy["hist"]
            if v is not None and hy["tu"] == t and len(hi) >= RES_MIN_N and hi[-1][0] - hi[0][0] >= RES_MIN_SEC:
                # the hypothesis' own motion: the last third of its fixes against the first third
                k = max(2, len(hi) // 3)
                h0, h1 = list(hi)[:k], list(hi)[-k:]
                dtm = sum(p[0] for p in h1) / k - sum(p[0] for p in h0) / k
                if dtm > 3.0:
                    ve = (sum(p[1] for p in h1) - sum(p[1] for p in h0)) / k / dtm
                    vn = (sum(p[2] for p in h1) - sum(p[2] for p in h0)) / k / dtm
                    vm = _matched_velocity(list(hi), k, dtm) if RES_MATCH else None
                    if vm is None:
                        vm = v                     # the reports do not cover the span: the latest one, as before
                    d = math.hypot(ve - vm[0], vn - vm[1])
                    hy["dv"] = d if hy["dv"] is None else hy["dv"] + 0.3 * (d - hy["dv"])
                    hy["nj"] = hy.get("nj", 0) + 1
        judged = [hy for hy in hyps if hy["dv"] is not None]
        if len(hyps) >= 2 and len(judged) == len(hyps):
            judged.sort(key=lambda hy: hy["dv"])
            if judged[0]["dv"] <= RES_OK_MPS and judged[1]["dv"] >= judged[0]["dv"] + RES_SEP_MPS \
                    and min(hy.get("nj", 0) for hy in judged[:2]) >= RES_MIN_JUDGED:
                hyps = [judged[0]]
                a["res"] = True
                self.c["resolved"] += 1
        elif len(hyps) == 1 and hyps[0]["dv"] is not None:
            if hyps[0]["dv"] <= RES_OK_MPS:
                a["res"] = True
                a["doubt"] = False
            elif RES_DOUBT_MPS > 0.0 and RES_DOUBT_MPS < hyps[0]["dv"] <= RES_DROP_MPS:
                a["res"] = False                   # it no longer moves like the aircraft: not the position for sure
                if not a.get("doubt") and self.acc_m is not None:
                    self.acc_m.c["dz"] += 1        # a track put in doubt (counted once, when it happens)
                    self.acc_h.c["dz"] += 1
                a["doubt"] = True
            elif hyps[0]["dv"] > RES_DROP_MPS and t - hyps[0]["t0"] > 25.0:
                hyps = []                          # moves unlike the aircraft: the mirror solution
                a["res"] = False
                a["init_t"] = 0.0
                self.c["mirror"] += 1
        if len(hyps) >= 2:
            # the first one is shown: best motion fit, else the most fixes
            hyps.sort(key=lambda hy: (hy["dv"] if hy["dv"] is not None else 1e9, -hy["k"]))
            a["res"] = False
        if not hyps:
            a["res"] = False
        if len(hyps) != 1:
            a["doubt"] = False
        # the stored track: the points of dropped hypotheses go, those of a confirmed one count
        alive = {hy["id"] for hy in hyps}
        gone = {hy["id"] for hy in a["hyps"]} - alive
        if gone or (a["res"] and len(hyps) == 1 and not a.get("res_was")):
            with self._lock:
                if gone:
                    a["trk"] = deque(p for p in a["trk"] if p[7] not in gone)
                if a["res"] and len(hyps) == 1:
                    for p in a["trk"]:
                        if p[7] == hyps[0]["id"]:
                            p[6] = 0
        if a["res"] and len(hyps) == 1 and not a.get("res_was") and self.acc_m is not None:
            dt_res = t - hyps[0]["t0"]
            self.acc_m.rs.append(dt_res)
            self.acc_h.rs.append(dt_res)
        a["res_was"] = bool(a["res"] and len(hyps) == 1)
        a["hyps"] = hyps

    def _emit(self, icao, a, hy, t, h, alt, sg, ls, nrx) -> None:
        e, n = hy["e"], hy["n"]
        # unresolved: two candidates, or one that is neither confirmed by its motion nor old enough
        amb = len(a["hyps"]) > 1 or bool(a.get("doubt")) or not (
            a["res"] or (t - hy["t0"] >= SINGLE_OK_SEC and not (SINGLE_ALONE and a.get("other"))))
        if (SLOW_OFF_KT > 0.0 and amb and (SLOW_OFF_ANY or len(a["hyps"]) == 1) and alt >= SLOW_OFF_FT
                and t - hy["t0"] >= SLOW_OFF_SEC):
            v0 = _hist_velocity(hy)
            if v0 is not None and math.hypot(v0[0], v0[1]) < SLOW_OFF_KT * KT:
                self.c["slow"] += 1
                if not a.get("off"):
                    with self._lock:
                        a["off"] = True            # public() leaves the aircraft out; its track's points go
                        a["trk"] = deque(p for p in a["trk"] if p[7] != hy["id"])
                return
        a["off"] = False
        exp = expected_error(self.fr, sg, h, e, n)
        if exp is not None and EXP_FLOOR_M > 0.0:
            exp = math.hypot(exp, EXP_FLOOR_M)
        self.c["fix"] += 1
        self.t_fix = self.now
        a["n"] += 1
        if amb:
            self.c["ambiguous"] += 1
        err_raw = err_trk = dist = None
        tr = self._truth(ls, t) if self._good(ls) else None
        # a broadcast position that does not fit the time differences (the list of the position check) is no
        # yardstick for our fix, whatever accuracy it reports (from 2026-12-04; 4 Dec 2026 12 UTC: 844 "errors" of
        # 1 340 km in the hour's outer band, from false positions reported with full accuracy)
        sp = self.susp.get(icao) if STAT_SKIP_OFF else None
        if tr is not None and sp is not None and abs(t - sp.get("t", -1e9)) <= PCHK_SEC:
            self.c["cmp_off"] += 1
        elif tr is not None:
            err_raw = math.hypot(hy["raw"][0] - tr[0], hy["raw"][1] - tr[1])
            err_trk = math.hypot(e - tr[0], n - tr[1])
            a["errs"].append(err_trk)
            dist = math.hypot(tr[0], tr[1]) / 1852.0
            self.stat.append((t, dist, err_raw, err_trk, amb))
            while self.stat and t - self.stat[0][0] > STAT_SEC:
                self.stat.popleft()
        lat, lon = self.fr.ll(e, n, h)
        # the track's own speed and direction (for the map's speed vector and label): from the
        # first and last third of the hypothesis' fixes of the last seconds, else the filter's
        vel = _hist_velocity(hy)
        rgs = ls.get("groundspeed") if (ls.get("vel_ts") is not None and abs(t - ls["vel_ts"]) <= VEL_FRESH) else None
        pt = [round(t, 1), round(lat, 5), round(lon, 5), int(alt),
              None if exp is None else int(min(exp, 99999)), None if err_trk is None else int(err_trk), 1 if amb else 0,
              hy["id"],
              None if vel is None else int(round(math.hypot(vel[0], vel[1]) / KT)),     # our own ground speed, kt
              None if rgs is None else int(round(rgs))]                                 # the speed the aircraft reports
        has_pos = tr is not None or (ls.get("last_adsb_pos_ts") is not None and t - ls["last_adsb_pos_ts"] < 60)
        for acc in (self.acc_m, self.acc_h):
            acc.fix(icao, has_pos, amb, float(alt), dist, exp, err_raw, err_trk, lat, lon)
        with self._lock:
            a["last"] = pt
            a["vel"] = None if vel is None else (int(round(math.hypot(vel[0], vel[1]) / KT)),
                                                 int(round(math.degrees(math.atan2(vel[0], vel[1])) % 360)))
            # the altitude selected in the cockpit, when the aircraft sends it (for the map's label, from 2026-11-20)
            sa_, sat_ = ls.get("sel_alt"), ls.get("sel_alt_ts")
            a["sal"] = int(sa_) if (sa_ is not None and sat_ is not None and abs(t - sat_) <= 120.0) else None
            if t - a.get("rp_t", 0.0) >= REPLAY_STEP and len(self.rp) < REPLAY_BUF:
                a["rp_t"] = t
                v_ = a["vel"]
                self.rp.append((pt[0], icao, pt[1], pt[2], pt[3], pt[4], pt[6], pt[5],
                                None if tr is None else round(tr[3], 5), None if tr is None else round(tr[4], 5),
                                None if v_ is None else v_[0], None if v_ is None else v_[1], a["sal"],
                                ls.get("callsign") or a.get("cs"), ls.get("aircraft_type") or a.get("typ"), 1 if has_pos else 0))
            a["vr"] = ls.get("vert_rate")
            a["nrx"] = nrx
            a["cs"] = ls.get("callsign") or a.get("cs")
            a["typ"] = ls.get("aircraft_type") or a.get("typ")
            a["reg"] = ls.get("registration") or a.get("reg")      # for the map's lists (from 2026-11-20 evening)
            a["has_pos"] = tr is not None or (ls.get("last_adsb_pos_ts") is not None
                                              and t - ls["last_adsb_pos_ts"] < 60)
            # no position, and the aircraft says so itself (ADS-B type code 0 in the last minute; from 2026-11-22)
            a["np0"] = (not a["has_pos"]) and ls.get("tc0_ts") is not None and t - ls["tc0_ts"] < 60
            if not a["trk"] or t - a["trk"][-1][0] >= TRACK_STEP:
                a["trk"].append(pt)
                trk_r = ls.get("track")
                if tr is not None and err_raw is not None and not amb and trk_r is not None:
                    # where the single fix lies from the own position: along and across the flight direction
                    de, dn = hy["raw"][0] - tr[0], hy["raw"][1] - tr[1]
                    br = math.radians(float(trk_r))
                    self.scatter.append((round(t), int(de * math.sin(br) + dn * math.cos(br)),
                                         int(de * math.cos(br) - dn * math.sin(br)), round(dist, 1)))
                if tr is not None:
                    a["adsb"].append((round(t, 1), round(tr[3], 5), round(tr[4], 5)))
                while a["trk"] and t - a["trk"][0][0] > KEEP_SEC:
                    a["trk"].popleft()
                while a["adsb"] and t - a["adsb"][0][0] > KEEP_SEC:
                    a["adsb"].popleft()

    def _prune(self) -> None:
        t = self.now
        with self._lock:
            for k in [k for k, a in self.ac.items()
                      if (a["last"] is None and t - a["t0"] > 300) or (a["last"] is not None and t - a["last"][0] > KEEP_SEC)]:
                del self.ac[k]
            for k in [k for k, v in self.seen.items() if t - v[0] > 300.0]:
                del self.seen[k]
            for k in [k for k, v in self.pchk.items() if t - v.get("t", 0.0) > 300.0]:
                del self.pchk[k]
            for k in [k for k, v in self.susp.items() if t - v.get("t", 0.0) > PCHK_KEEP]:
                del self.susp[k]

    # ── for the page (web threads) ───────────────────────────────────────
    def stats(self, rng: str = "1h") -> dict:
        """The statistics of the Charts view: rng "1h" (by the minute), "24h" (10-minute steps) or
        "7d" (hours) — the series, the whole range as one, the accuracy grid and the scatter sample."""
        now = self.now or time.time()
        with self._lock:
            mins, hours = list(self.minutes), list(self.hours)
            sc = list(self.scatter)
        if rng == "7d":
            ser = [{k: v for k, v in h.items() if k not in ("grid", "cg")} for h in hours if h["t"] >= now - 7 * 86400]
            step, gr = 3600, [h for h in hours if h["t"] >= now - 7 * 86400]
        elif rng == "24h":
            by: dict = {}
            for m in mins:
                if m["t"] >= now - 86400:
                    by.setdefault(m["t"] // 600 * 600, []).append(m)
            ser = [combine(v, k) for k, v in sorted(by.items())]
            step, gr = 600, [h for h in hours if h["t"] >= now - 86400]
        else:
            rng = "1h"
            ser = [m for m in mins if m["t"] >= now - 3600]
            step, gr = 60, [h for h in hours if h["t"] >= now - 3600]
        grids = list(gr)
        open_h = None
        if self.acc_h is not None:
            try:
                open_h = self.acc_h.close()        # the open hour so far
                grids.append(open_h)
            except Exception:                      # noqa: BLE001  (changed while read: next time)
                pass
        return {"on": True, "range": rng, "step": step, "now": round(now, 1), "series": ser,
                "total": combine(ser) if ser else {}, "bands": list(STAT_BANDS), "alt_bands": list(ALT_BANDS),
                "grid": merge_grids(grids), "cell": [GRID_LAT, GRID_LON],
                "scatter": [s[1:] for s in sc if s[0] >= now - 3600][-2500:],
                # from 2026-11-21 midday: the receivers behind the bit masks of "cb", and one line per day
                "rx": {str(b): n for b, n in sorted(self.names.items())},
                "days": days(hours + ([open_h] if open_h is not None else [])),
                # from 2026-12-30: the limits of the carried clock (s; ns), for the text under the level chart
                "hold": {"short": int(CLK_HOLD_MAX), "max": int(STEADY_MAX), "sig_ns": SIG_CNT_NS, "limit_ns": CLK_MAX_SIG}}

    def grid(self, hours: int = 1) -> dict:
        """The accuracy grid alone, for the map (from 2026-11-20 evening): the cells of the last `hours` hours
        (one of GRID_HOURS), each cell [fixes, median error m, fixes with an error].  The grid is kept by the
        clock hour, so the period is the last `hours` whole hours and the running hour: between `hours` and
        `hours` + 1 hours, never just the few minutes since the hour changed."""
        hours = int(hours) if hours in GRID_HOURS else 1
        now = self.now or time.time()
        with self._lock:
            grids = [h for h in self.hours if h["t"] > now - (hours + 1) * 3600]
        if self.acc_h is not None:
            try:
                grids.append(self.acc_h.close())   # the open hour so far
            except Exception:                      # noqa: BLE001  (changed while read: next time)
                pass
        return {"on": True, "hours": hours, "now": round(now, 1), "n_hours": len(grids),
                "grid": merge_grids(grids), "cover": merge_cover(grids), "cell": [GRID_LAT, GRID_LON]}

    def public(self, win: float = 600.0, since: float = 0.0) -> dict:
        now = self.now or time.time()
        win = max(30.0, min(float(win), KEEP_SEC))
        t_from = max(now - win, float(since or 0.0))
        acs = []
        with self._lock:
            for icao, a in self.ac.items():
                last = a["last"]
                if last is None or now - last[0] > win or a.get("off"):
                    continue
                er = sorted(a["errs"])
                # for the Traffic list (from 2026-11-20): the track's motion against the reported one (m/s),
                # the number of candidate positions, how long the present track has run, and whether it is in doubt
                hy0 = None
                try:
                    hs = a["hyps"]
                    hy0 = hs[0] if hs else None
                    nh = len(hs)
                except Exception:                  # noqa: BLE001 — the solver thread may be replacing the list
                    nh = 0
                acs.append({"icao": icao, "cs": a.get("cs"), "typ": a.get("typ"), "reg": a.get("reg"), "last": last[:7],
                            "n": a["n"], "nrx": a.get("nrx"), "pos": bool(a.get("has_pos")), "np0": bool(a.get("np0")),
                            "res": bool(a["res"]), "err": None if not er else int(er[len(er) // 2]),
                            "vel": a.get("vel"), "vr": a.get("vr"), "sal": a.get("sal"),
                            "mm": None if hy0 is None or hy0.get("dv") is None else round(hy0["dv"], 1),
                            "nh": nh, "tage": None if hy0 is None else int(max(0.0, now - hy0["t0"])),
                            "doubt": bool(a.get("doubt")),
                            "trk": [p[:7] + p[8:10] for p in a["trk"] if p[0] > t_from],
                            "adsb": [p for p in a["adsb"] if p[0] > t_from]})
            st = list(self.stat)
        bands = []
        lo = 0
        for hi in BANDS_NM + (9999,):
            v = sorted(s[2] for s in st if lo <= s[1] < hi and not s[4])
            w = sorted(s[3] for s in st if lo <= s[1] < hi and not s[4])
            bands.append({"lo": lo, "hi": None if hi == 9999 else hi, "n": len(v),
                          "med": None if not v else int(_pct(v, 0.5)), "p68": None if not v else int(_pct(v, 0.68)),
                          "p90": None if not v else int(_pct(v, 0.9)), "trk": None if not w else int(_pct(w, 0.5))})
            lo = hi
        up = max(1.0, time.monotonic() - self.t_start)
        c = self.c
        qnh = None                                 # for the altitudes below the transition altitude (the map's labels)
        if self.qnh_fn is not None:
            try:
                qnh = self.qnh_fn()
            except Exception:                      # noqa: BLE001
                qnh = None
        # for the message on the map: the aircraft heard by a counter receiver together with the main one in the last
        # REF_SEEN_SEC seconds — how many send a position, and how many one that can set the clock
        seen = None
        if self.cnt:
            for _ in range(3):
                try:
                    v = [x[1] for x in list(self.seen.values()) if now - x[0] <= REF_SEEN_SEC]
                    seen = {"sec": int(REF_SEEN_SEC), "heard": len(v), "pos": sum(1 for k in v if k >= 1),
                            "good": sum(1 for k in v if k >= 2)}
                    break
                except RuntimeError:               # the recorder thread added an aircraft meanwhile
                    continue
        def keep_wait(b):
            w = (self.steady.get(b) or {}).get("wait")
            return None if w is None else int(max(0.0, time.time() - w["t0"]))

        def clock(b):
            if b not in self.cnt:
                return None
            ck = self.clk.get(b)
            hd = self.held.get(b)
            out = None if ck is None else dict(ck, age=round(now - ck["t"], 1))
            # carried: the last fixes were made on the carried clock (the solver runs DELAY seconds behind)
            if hd is not None and now - hd[0] <= DELAY + 6.0:
                out = dict(out or {"t": hd[0], "n": 0, "ac": 0, "sig": None, "drift": None, "age": None},
                           hold=round(hd[1]), hold_sig=round(hd[2]), hold_max=int(CLK_HOLD_MAX))
            # the steady clock (from 2026-12-30): proven since …, level from n samples, seconds since a reference agreed
            st = self.steady.get(b)
            if st is not None and st.get("wait") is None:
                out = dict(out or {"t": st["t"], "n": 0, "ac": 0, "sig": None, "drift": None, "age": None},
                           steady={"since": round(st["since"]), "n": st["n"], "ref_age": round(max(0.0, now - st["t"])),
                                   "max": int(min(STEADY_MAX, math.sqrt(max(0.0, CLK_MAX_SIG ** 2 - SIG_CNT_NS ** 2)) / st["r"])),
                                   "rate": round(st["r"], 4), "susp": bool(st["susp"])})
                # in question (from the evening of 2026-12-30): the references disagree with the level right now
                q = st.get("q")
                if q is not None and now - q["t"] <= STEADY_Q_HOLD + DELAY:
                    out["steady"]["q"] = {"off": int(round(q["off"])), "n": q["n"], "dur": int(q["dur"]), "max": int(STEADY_Q_SEC)}
                if out.get("hold") is not None:
                    out["hold_max"] = out["steady"]["max"]
            return out
        return {
            "on": True, "now": round(now, 1), "delay": DELAY, "keep": KEEP_SEC,
            "qnh": None if qnh is None else round(float(qnh), 1), "ta_ft": 5000,
            "receivers": [{"id": self.names[b], "bit": b, "gps": b in self.gps, "site": b in self.site,
                           "why": self.why_site.get(b),
                           "bias": None if b not in self.gps else round(self.bias.get(b, 0.0), 1),
                           "bias_ac": self.bias_n.get(b),
                           # from 2027-01-01: seconds a level kept over a restart has waited for its confirmation
                           "keep_wait": keep_wait(b),
                           "clock": clock(b)}
                          for b in sorted(self.names)]
                         # the receivers MLAT_FIX_RX leaves out: listed, so that it is seen that they are connected
                         + [{"id": rid, "bit": b, "rec_only": True} for b, rid in sorted(self.rec_only.items())],
            "use_why": self.use_why,
            "refs": seen,
            # seconds since the last fix and since the last reply lost for want of a clock line (None: none since the start)
            "fix_age": None if self.t_fix is None else round(max(0.0, now - self.t_fix), 1),
            "nc_age": None if self.t_nc is None else round(max(0.0, now - self.t_nc), 1),
            "counters": {k: c[k] for k in ("heard3", "tried", "fix", "ambiguous", "no_clock", "no_height", "no_alt",
                                           "skipped", "poor", "init", "resolved", "mirror", "error",
                                           "held", "ref_off", "ref_low")},
            "cpu": round(100.0 * self.cpu / up, 2),
            "height": {"levels": len([1 for g in self.gmb.values() if now - g[1] <= GMB_KEEP_SEC])},
            "bands": bands, "stat_n": len(st), "stat_amb": sum(1 for s in st if s[4]), "stat_sec": STAT_SEC,
            "aircraft": acs,
        }
