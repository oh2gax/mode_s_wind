/**
 * stats.js — Mode S & ADS-B Statistics page (from 2026-10-25).
 *
 * Polls /api/msgstats every 10 s (not while the tab is hidden) and draws:
 * the summary bar, the message-rate chart (1 h every 10 s, 24 h per
 * minute or 7 d per 10 min, with a choice of series), the downlink formats, the Comm-B
 * registers, the ADS-B type codes, the reply cadence per flight phase, the
 * interrogators of the DF11 all-call replies, the signal-strength histogram
 * (Beast signal byte, dBFS) per message class, the range rings (farthest
 * ADS-B position per 10° sector and altitude band, positions and signal per
 * range band), the Radarcape receiver's own status (GPS flags, GPS module
 * temperature, time sources, uptimes, position, settings — from 2026-10-26),
 * the meteo yield and the Radarcape aircraft list; the radio horizon (how far low
 * aircraft are heard, by the hour over 7 days — from 2026-11-20).  The window
 * (1 min / 10 min / 1 h / 24 h / 7 d) is remembered in the browser.
 *
 * System health (from 2026-10-25): /api/health with every poll — a row of
 * coloured dots right of the Window buttons (one chip on narrower screens);
 * a click opens the detail panel (state, reason, details, time in that state,
 * the recent state changes).
 *
 * Mobile view (from 2026-10-28): app.html loads this file for its Statistics
 * view with window.MST_EMBED = {win} set — the same panels (_stats_panels.html)
 * in one column, the window chosen in the app's menu, polling only while the
 * view is shown (window.MsStats.start / stop / setWindow / redraw), short
 * format names, a narrower range table and the health panel shown inline.
 *
 * Receiver rights (from 2026-11-02, web/rights.py): the server sends only the
 * tabs the logged-in user may see — All receivers for everyone, a user's own
 * receivers (marked "yours") and with Full view every receiver; on the All
 * receivers tab the other receivers are summed up.  The row is shown whenever
 * the server has more than one receiver, even with one tab.
 */
(function () {
  'use strict';
  // the chart's range: 24 h by default (from 30 Oct 2026; before 1 h)
  let win = 10, range = '24h', series = 'rate', cadKind = '5,0', sigCat = 'all';
  // the receiver shown (from 2026-11-02): '' = the main receiver, else the id of
  // another receiver (EXTRA_RECEIVERS, collector/multirx.py)
  let rxSel = '', rxMiss = 0;
  // Message rate / Data transfer tabs of the chart panel (from 2026-10-27)
  let tab = 'msgs', trView = 'app', trData = null, chartType = null;
  const EMBED = window.MST_EMBED || null;      // the mobile view (from 2026-10-28)
  // every 10 s; on the phone every 30 s (one answer is about 55 kB compressed: ~6.6 MB an hour instead of ~20)
  const POLL_MS = EMBED ? 30000 : 10000;
  let active = !EMBED;
  try {
    win = EMBED ? (+EMBED.win || 1440) : parseInt(localStorage.getItem('ms_statsWindow') || '10', 10) || 10;
    series = localStorage.getItem('ms_statsSeries') || 'rate';
    // the chart tab: always Message rate when the page opens (from 30 Oct 2026 evening;
    // before the last tab was remembered as ms_statsTab, so the page could open on Data transfer)
    localStorage.removeItem('ms_statsTab');
    trView = localStorage.getItem('ms_statsTrView') === 'net' ? 'net' : 'app';
    cadKind = localStorage.getItem('ms_statsCad') || '5,0';
    sigCat = localStorage.getItem('ms_statsSig') || 'all';
    rxSel = localStorage.getItem('ms_statsRx') || '';
  } catch (e) { /* private mode */ }
  if (![1, 10, 60, 1440, 10080].includes(win)) win = 10;
  if (EMBED) range = '24h';
  let data = null, chart = null, sigChart = null, timer = null, health = null;

  const $ = id => document.getElementById(id);
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const fmt = (v, d = 1) => v == null ? '—' : Number(v).toFixed(d);
  const fmtRate = v => v == null ? '—' : v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
  const pct = (a, b) => b ? (100 * a / b).toFixed(a / b < 0.1 ? 1 : 0) + ' %' : '—';
  const hhmm = t => { if (!t) return '—'; const d = new Date(t * 1000); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
  const ago = s => s == null ? '—' : s < 90 ? Math.round(s) + ' s' : s < 5400 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1) + ' h';

  const DF_NAME = {
    0: 'Short air–air surveillance (ACAS)', 4: 'Surveillance reply, altitude', 5: 'Surveillance reply, identity (squawk)',
    11: 'All-call reply / acquisition squitter', 16: 'Long air–air surveillance (ACAS)',
    17: 'Extended squitter (ADS-B)', 18: 'Extended squitter, non-transponder (TIS-B / ADS-R)', 19: 'Military extended squitter',
    20: 'Comm-B reply, altitude', 21: 'Comm-B reply, identity', 24: 'Comm-D extended length message',
  };
  // the phone: one line each (from 2026-10-28)
  const DF_SHORT = {
    0: 'ACAS, short', 4: 'Surveillance, altitude', 5: 'Surveillance, squawk', 11: 'All-call / acquisition', 16: 'ACAS, long',
    17: 'ADS-B', 18: 'TIS-B / ADS-R', 19: 'Military ES', 20: 'Comm-B, altitude', 21: 'Comm-B, squawk', 24: 'Comm-D',
  };
  const BDS_NAME = {
    '1,0': 'Data link capability', '1,7': 'Common-usage GICB capability', '2,0': 'Aircraft identification (callsign)',
    '3,0': 'ACAS resolution advisory', '4,0': 'Selected vertical intention (MCP / FMS altitude, QNH)',
    '4,4': 'Meteorological routine air report (MRAR)', '4,5': 'Meteorological hazard report (MHR)',
    '5,0': 'Track and turn report (track, GS, TAS, roll)', '6,0': 'Heading and speed report (heading, IAS, Mach)',
    '?': 'Not identified by the decoder',
  };
  const TC_GROUPS = [
    [[1, 4], 'Identification (callsign, category)'], [[5, 8], 'Surface position'],
    [[9, 18], 'Airborne position, barometric altitude'], [[19, 19], 'Airborne velocity'],
    [[20, 22], 'Airborne position, GNSS height'], [[23, 27], 'Test / reserved / surface system status'],
    [[28, 28], 'Aircraft status (emergency, ACAS RA)'], [[29, 29], 'Target state and status (selected altitude, QNH)'],
    [[30, 30], 'Reserved'], [[31, 31], 'Operational status (version, NIC / NAC supplements)'],
  ];
  const CAD_NAME = { '5,0': 'BDS 5,0', '6,0': 'BDS 6,0', '4,0': 'BDS 4,0', '2,0': 'BDS 2,0', surv: 'DF4/5', es_pos: 'ADS-B position', es_vel: 'ADS-B velocity' };
  const PHASE_NAME = { final: 'Final', terminal: 'Terminal', enroute: 'En route' };

  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  // ── summary bar ───────────────────────────────────────────────────────────
  function renderBar(d) {
    const ten = (d.ten || []).filter(t => t[1] != null);
    const last = ten.length ? ten[ten.length - 1][1] / 10 : null;
    $('mst-k-rate').textContent = last == null ? '—' : fmtRate(last);
    $('mst-k-rate').title = `Last 10 s: ${last == null ? '—' : fmtRate(last)} /s · window average ${fmtRate(d.totals.rate)} /s`;
    $('mst-k-ac').textContent = d.totals.aircraft;
    $('mst-k-adsb').textContent = d.totals.adsb;
    $('mst-k-ehs').textContent = d.totals.ehs;
    if ($('mst-k-ehsnow')) $('mst-k-ehsnow').textContent = `${d.totals.ehs_now} / ${d.totals.ehs_silent}`;
    const j = d.json || {};
    $('mst-k-mlat').textContent = j.ts ? `${j.mlat} / ${j.adsb}` : '—';
    const f = d.feed;
    const age = f.last_msg_ts ? d.now - f.last_msg_ts : null;
    const el = $('mst-k-feed');
    el.textContent = age == null ? 'no data' : age < 5 ? 'live' : `silent ${ago(age)}`;
    el.className = 'gps-summary-val ' + (age != null && age < 5 ? 'mst-ok' : 'mst-warn');
    el.title = `Last frame ${ago(age)} ago · connected ${f.connected_ts ? ago(d.now - f.connected_ts) : '—'} · `
      + `${f.connects} connection(s) since the server started (${hhmm(f.started)} UTC) · ${f.total_msgs.toLocaleString('en')} frames in all`;
    const ws = d.window_sec;
    $('mst-updated').textContent = `Updated ${hhmm(d.now)}:${String(new Date(d.now * 1000).getUTCSeconds()).padStart(2, '0')} UTC · window `
      + (ws >= 2 * 86400 ? `${(ws / 86400).toFixed(1)} d` : ws >= 7200 ? `${(ws / 3600).toFixed(1)} h` : `${Math.round(ws / 60)} min`);
  }

  // ── tables ────────────────────────────────────────────────────────────────
  function table(id, head, rows) {
    $(id).innerHTML = '<thead><tr>' + head.map(h => `<th${h[1] ? ` title="${esc(h[1])}"` : ''}${h[2] ? ` class="${h[2]}"` : ''}>${h[0]}</th>`).join('') + '</tr></thead><tbody>'
      + (rows.length ? rows.join('') : `<tr><td colspan="${head.length}" class="mst-empty">No messages in the window</td></tr>`) + '</tbody>';
  }
  const bar = (frac, cls = '') => `<span class="mst-bar-cell"><span class="mst-fill ${cls}" style="width:${Math.max(0, Math.min(100, frac * 100)).toFixed(1)}%"></span></span>`;

  function renderDf(d) {
    const tot = d.totals.msgs - d.totals.err - d.totals.dec_err - d.totals.blocked - (d.totals.alt_rej || 0) - (d.totals.id_rej || 0);
    const rows = d.df.map(r => `<tr><td class="mst-code">DF${r.df}</td><td>${esc((EMBED ? DF_SHORT[r.df] || DF_NAME[r.df] : DF_NAME[r.df]) || '')}</td>`
      + `<td class="num">${fmtRate(r.rate)}</td><td class="num">${pct(r.n, tot)}</td><td>${bar(tot ? r.n / tot : 0)}</td><td class="num">${r.ac}</td></tr>`);
    table('mst-df', [['DF', 'Downlink format'], ['Meaning'], ['/s', 'Messages per second in the window', 'num'],
      ['Share', 'Of the decoded messages', 'num'], [''], ['Aircraft', 'Distinct aircraft in the window', 'num']], rows);
    const t = d.totals;
    $('mst-df-note').textContent = `${t.short.toLocaleString('en')} short · ${t.long.toLocaleString('en')} long · `
      + `${t.err + t.dec_err} undecodable · ${t.blocked} blocked`
      + (t.alt_rej ? ` · ${t.alt_rej} altitude-checked out` : '')
      + (t.id_rej ? ` · ${t.id_rej} identity-checked out` : '');
    $('mst-df-note').title = 'Short = 56-bit, long = 112-bit frames. Undecodable: rejected by the decoder (CRC / parity, unknown format). '
      + 'Blocked: addresses on the ICAO blocklist (BLOCKED_ICAO_PREFIXES). '
      + 'Altitude-checked out: DF0/4/16/20 replies whose altitude was not the aircraft\'s own (another aircraft\'s reply read with a bit error in its address/parity field) — not used. '
      + 'Identity-checked out (from 10 Nov 2026): DF5/21 replies whose squawk was not the aircraft\'s own, for the same reason — not used.';
  }

  function renderBds(d) {
    const cb = d.commb, ehs = cb.ehs_ac || 0, cbac = cb.ac || 0;
    const rows = cb.bds.sort((a, b) => b.n - a.n).map(r => `<tr><td class="mst-code">${esc(r.bds === '?' ? '—' : r.bds)}</td><td>${esc(BDS_NAME[r.bds] || 'Other')}</td>`
      + `<td class="num">${fmtRate(r.rate)}</td><td class="num">${pct(r.n, cb.total)}</td><td>${bar(cb.total ? r.n / cb.total : 0, 'mst-fill-b')}</td>`
      + `<td class="num">${r.ac}</td><td class="num">${pct(r.ac, cbac)}</td></tr>`);
    table('mst-bds', [['BDS', 'Comm-B data selector (register), as inferred from the reply by pyModeS'], ['Register'],
      ['/s', 'Replies per second', 'num'], ['Share', 'Of the Comm-B replies', 'num'], [''],
      ['Aircraft', 'Distinct aircraft that answered it', 'num'], ['of all', 'Share of the aircraft that sent any Comm-B reply in the window', 'num']], rows);
    $('mst-bds-foot').innerHTML = `${cb.total.toLocaleString('en')} Comm-B replies from ${cbac} aircraft, ${ehs} of them EHS (5,0 / 6,0). `
      + `<span title="The register is not stated in the reply: pyModeS infers it from the content. When the bits fit more than one register it picks one; these are counted here.">Ambiguous inference: ${pct(cb.ambig, cb.total)}</span> · `
      + `<span title="Replies whose address could not be tied to an aircraft already heard (address / parity overlay) — mostly new aircraft or corrupted replies">unverified address: ${pct(cb.unverified, cb.total)}</span>. `
      + `Register 4,0 also carries the aircraft's QNH setting; 4,4 / 4,5 are rarely answered.`;
  }

  function renderTc(d) {
    const tcs = d.adsb.tc;
    const tot = tcs.reduce((s, r) => s + r.n, 0);
    const rows = TC_GROUPS.map(([[a, b], name]) => {
      const sel = tcs.filter(r => r.tc != null && r.tc >= a && r.tc <= b);
      const n = sel.reduce((s, r) => s + r.n, 0);
      if (!n) return null;
      return `<tr><td class="mst-code">${a === b ? a : a + '–' + b}</td><td>${esc(name)}</td><td class="num">${fmtRate(n / d.window_sec)}</td>`
        + `<td class="num">${pct(n, tot)}</td><td>${bar(tot ? n / tot : 0, 'mst-fill-g')}</td></tr>`;
    }).filter(Boolean);
    table('mst-tc', [['TC', 'ADS-B type code'], ['Message'], ['/s', '', 'num'], ['Share', 'Of the DF17 messages', 'num'], ['']], rows);
    const v = d.adsb.v19, vt = Object.values(v).reduce((s, x) => s + x, 0);
    const gs = (v['1'] || 0) + (v['2'] || 0), as = (v['3'] || 0) + (v['4'] || 0);
    const ver = d.adsb.ver, vers = Object.keys(ver).sort().map(k => `v${k}: ${ver[k].ac}`).join(' · ') || '—';
    $('mst-tc-foot').innerHTML = `Velocity: ground speed ${pct(gs, vt)}, airspeed ${pct(as, vt)}; `
      + `<span title="TC 19 carries the difference between the GNSS height and the barometric altitude, used for the heights of the pressure surfaces">GNSS − baro difference in ${pct(d.adsb.gmb, vt)}</span>. `
      + `<span title="ADS-B version from the operational status message (TC 31): aircraft per version">Version (aircraft): ${vers}</span>.`;
  }

  function renderCad(d) {
    const edges = d.cadence.edges;
    const rows = d.cadence.rows.filter(r => r.kind === cadKind);
    const lbl = edges.map((e, i) => i + 1 < edges.length ? `${e}–${edges[i + 1]} s` : `${e}–60 s`);
    const out = ['final', 'terminal', 'enroute'].map(ph => {
      const r = rows.find(x => x.phase === ph);
      if (!r) return `<tr><td>${PHASE_NAME[ph]}</td><td colspan="6" class="mst-empty">—</td></tr>`;
      const mx = Math.max(1, ...r.hist);
      const hist = '<span class="mst-hist">' + r.hist.map((n, i) => `<span style="height:${(100 * n / mx).toFixed(0)}%" title="${esc(lbl[i])}: ${n}"></span>`).join('') + '</span>';
      const all = r.n + r.dup;
      return `<tr><td>${PHASE_NAME[ph]}</td><td class="num"><b>${fmt(r.median, 1)}</b></td><td class="num">${fmt(r.p90, 1)}</td>`
        + `<td class="num">${r.n.toLocaleString('en')}</td><td class="num">${pct(r.dup, all)}</td><td class="num">${r.gaps}</td><td>${hist}</td></tr>`;
    });
    table('mst-cad', [['Phase'], ['Median s', 'Median interval between successive replies', 'num'], ['p90 s', '90 % of the intervals are shorter', 'num'],
      ['Intervals', '', 'num'], ['Dup.', 'Near-duplicate replies (< 0.5 s after the previous one)', 'num'], ['Gaps', 'Pauses over 60 s', 'num'],
      ['0.5 → 60 s', 'Histogram of the intervals (hover a bar)']], out);
  }

  // the use of an interrogator code (ICAO EUR / MID practice, EUROCONTROL MICA): the IC value
  // (II, or SI modulo 16) 1–13 operational Mode S radars, 0 multilateration / WAM / mobile,
  // 14 test and development, 15 military
  function iidClass(type, code) {
    const ic = type === 'II' ? code : code % 16;
    return ic === 0 ? 'MLAT / WAM / mobile' : ic === 14 ? 'test / development' : ic === 15 ? 'military' : 'Mode S radar';
  }
  function renderIid(d) {
    const io = d.iid;
    const sq = io.rows.find(r => r.type === 'SQ');
    const rows = io.rows.filter(r => r.type !== 'SQ').map(r => `<tr><td class="mst-code">${r.type} ${r.code}</td>`
      + `<td class="mst-dim2">${iidClass(r.type, r.code)}</td>`
      + `<td class="num">${fmtRate(r.rate)}</td><td class="num">${r.n.toLocaleString('en')}</td><td class="num">${r.ac ?? '—'}</td>`
      + `<td class="num">${r.first != null && d.now - r.first > 72000 ? new Date(r.first * 1000).getUTCDate() + '.' + (new Date(r.first * 1000).getUTCMonth() + 1) + '. ' : ''}${hhmm(r.first)}</td><td class="num">${r.last == null ? '—' : ago(d.now - r.last)}</td></tr>`);
    if (sq) rows.push(`<tr class="mst-dim"><td>Squitter / II 0</td><td colspan="1">acquisition squitters (spontaneous) and replies to II 0</td><td class="num">${fmtRate(sq.rate)}</td><td class="num">${sq.n.toLocaleString('en')}</td><td colspan="3"></td></tr>`);
    table('mst-iid', [['Code', 'II = interrogator identifier (1–15), SI = surveillance identifier (1–63)'],
      ['Use', 'How codes with this value are allocated (ICAO EUR practice, EUROCONTROL MICA): 1–13 operational Mode S radars, 0 (SI 16 / 32 / 48) MLAT, WAM and mobile interrogators, 14 test and development, 15 military'],
      ['/s', 'Replies per second', 'num'],
      ['Replies', 'In the window', 'num'], ['Aircraft', 'Distinct aircraft that replied to it', 'num'],
      ['First', 'First heard (UTC; kept over restarts, from 25 Oct 2026)', 'num'], ['Last', 'Time since the last reply', 'num']], rows);
    const quiet = io.quiet.map(q => `${q.type} ${q.code} (last ${hhmm(q.last)})`).join(', ');
    const um = io.um.slice(0, 6).map(u => `IIS ${u.iis}/IDS ${u.ids}: ${u.n}`).join(' · ');
    $('mst-iid-foot').innerHTML = 'An all-call reply (DF11) carries the code of the Mode S interrogator that asked (an all-call '
      + 'with a code also locks out the aircraft it has already acquired, so the replies come mostly from aircraft new to that '
      + 'interrogator). Which code belongs to which site is not published, but a code that disappears or a new one shows a change. '
      + 'WAM interrogates selectively and usually needs no code (II 0). '
      + `Corrupted DF11: ${io.df11_bad}.`
      + (quiet ? `<br><b>Heard earlier, not in this window:</b> ${esc(quiet)}` : '')
      + (um ? `<br><span title="Utility message of the surveillance and Comm-B replies: IIS = the interrogator holding a reservation, IDS = its type (1 Comm-B, 2 Comm-C, 3 Comm-D)">Reservations (UM): ${esc(um)}</span>` : '');
  }

  // ── Radarcape receiver (its systemstatus.json, read by the server every 60 s) ─
  const dur = s => s == null ? '—' : s < 5400 ? ago(s) : s < 172800 ? (s / 3600).toFixed(1) + ' h' : Math.round(s / 86400) + ' d';
  const chip = (f, cls) => `<span class="mst-rc-chip ${cls}" title="${esc(f.text)}">${esc(f.flag)}</span>`;
  function distM(a, b, c, e) {
    const r = Math.PI / 180, x = (e - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r;
    return 6371000 * Math.hypot(x, y);
  }
  // the Radarcape status rows (systemstatus.json): the main receiver's panel and,
  // from 2026-11-05, another Radarcape's (EXTRA_RECEIVERS with rc_status_url).
  // Writes GPS / GPS module / Time / Uptime at once; tail() writes Settings / Versions.
  function rcRows(rc, row) {
    const x = rc.data;
    const red = new Set(['AntFail', 'notTrack', 'noSync', 'PpsFail', 'TsipUbxFail']);
    const gps = (rc.gps_flags || []).map(f => chip(f, f.ok ? 'ok' : red.has(f.flag) ? 'err' : 'warn')).join('');
    const fpga = (rc.fpga_flags || []).map(f => chip(f, f.ok ? 'ok' : 'warn')).join('')
      + (rc.fpga_other || []).map(f => chip({ flag: f, text: 'other setting' }, '')).join('');
    const t = x.temp, tcls = t == null ? '' : t >= 85 ? 'mst-rc-err' : t >= 70 ? 'mst-rc-warn' : '';
    row('GPS', `<span class="mst-rc-chips">${gps}</span>`, 'The GPS flags of the receiver (hover a flag): green as it should be, red a fault that spoils the timestamps (MLAT, the GPS quality monitor), amber a minor condition');
    row('GPS module', t == null ? '—' : `<span class="${tcls}">${fmt(t, 1)} °C</span> <span class="mst-dim2">(≈ ${fmt(t - 20, 0)} °C around it)</span>`
      + (rc.temp_min != null && rc.temp_n > 1 ? ` <span class="mst-dim2">· ${fmt(rc.temp_min, 0)}–${fmt(rc.temp_max, 0)} °C over ${rc.temp_n >= 1400 ? '24 h' : dur(rc.temp_n * 60)} (since the server started)</span>` : ''),
      'Temperature of the GPS module inside the receiver. It runs about 20 K above the air around it (Jetvision), so it is not the air temperature. Amber from 70 °C, red from 85 °C (about 50 / 65 °C around it)');
    const off = x.gps_time != null && x.sys_time != null ? x.sys_time - x.gps_time : null;
    row('Time', `timestamps ${esc(x.mlat_time_source || '?')} · system clock ${esc(x.ntp_source || '?')}`
      + (x.ntp_rms != null ? `, RMS offset ${x.ntp_rms} µs` : '')
      + (off != null ? ` · system − GPS ${off > 0 ? '+' : ''}${off} s` : ''),
      'Where the message timestamps and the receiver\'s system clock get their time (NTP RMS offset: the receiver\'s system clock against its time source, in microseconds)');
    row('Uptime', `receiver software ${dur(x.rcd_uptime)} · system ${dur(x.os_uptime)}`
      + (rc.restart_ts ? ` · <span class="mst-rc-warn">software restart seen ${hhmm(rc.restart_ts)} UTC</span>` : ''));
    return {
      tail() {
        row('Settings', `<span class="mst-rc-chips">${fpga}</span>`, 'Receiver (FPGA) settings that MODE-S Wind relies on (hover a setting); amber = differs from what this system expects');
        row('Versions', `${esc(x.sw_type || '')} software ${esc(x.sw_ver || '—')}<span class="mst-dim2"> · FPGA ${esc(x.fpga_ver || '—')}</span>`,
          `${x.board || ''}${x.distribution ? ', OS ' + x.distribution : ''}`);
      },
    };
  }
  function renderRc(d) {
    const rc = d.radarcape, tb = $('mst-rc'), foot = $('mst-rc-foot');
    if (!tb) return;
    const view = d.rx ? (d.rx.view || (d.rx.main ? 'main' : 'extra')) : 'main';
    if (view === 'all') { renderMerged(d); return; }
    if (view === 'extra') { renderXr(d); return; }
    if ($('mst-rc-title')) $('mst-rc-title').textContent = 'Radarcape receiver';
    if (!rc || !rc.enabled) {
      tb.innerHTML = '<tbody><tr><td class="mst-empty">Not read (RADARCAPE_STATUS = False, or no RADARCAPE_HOST)</td></tr></tbody>';
      $('mst-rc-note').textContent = '';
      foot.innerHTML = 'The receiver\'s own status (systemstatus.json) is read once a minute when RADARCAPE_STATUS is on (the default).';
      return;
    }
    const x = rc.data;
    if (!x) {
      tb.innerHTML = `<tbody><tr><td class="mst-empty">${rc.err ? 'No answer from the Radarcape status yet' : 'Waiting for the first reading…'}</td></tr></tbody>`;
      $('mst-rc-note').textContent = '';
      foot.innerHTML = '';
      return;
    }
    const rows = [];
    const row = (k, v, title) => rows.push(`<tr><td${title ? ` title="${esc(title)}"` : ''}>${k}</td><td>${v}</td></tr>`);
    const rcr = rcRows(rc, row);
    const p = x.position, rg = d.range || {};
    if (p && p.lat != null) {
      let pos = `${Number(p.lat).toFixed(4)}° N ${Number(p.lon).toFixed(4)}° E`
        + (p.alt != null ? ` · ${fmt(p.alt, 0)} m` : '') + (p.live ? ' · live GPS fix' : ' · stored position');
      if (rg.site_src === 'radarcape') pos += ' <span class="mst-dim2">· centre of the range rings</span>';
      else pos += ` <span class="mst-rc-warn">· not used for the range rings${rg.site_rc_why ? ' (' + esc(rg.site_rc_why) + ')' : ''} — ${rg.site_src === 'config' ? 'ANTENNA_LAT / LON' : 'the map centre'} in use</span>`;
      if (rg.site_cfg && rg.site_cfg.length) {
        const m = distM(rg.site_cfg[0], rg.site_cfg[1], p.lat, p.lon);
        pos += ` <span class="mst-dim2">· ${m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km'} from ANTENNA_LAT / LON</span>`;
      }
      row('Position', pos, 'The receiver\'s GPS position and height (GPS height, about the height above sea level)');
    }
    rcr.tail();
    const fe = Object.entries(x.feeders || {}).map(([k, v]) => `${esc(k.replace(/_/g, ' '))} ${esc(String(v).replace(/^[a-z0-9]+_/i, ''))}`);
    const inet = Object.entries(x.internet || {});
    const on = inet.filter(([, v]) => String(v).toUpperCase() !== 'DISABLED');
    row('Feeders', (fe.length ? fe.join(', ') : 'none')
      + (inet.length ? ` <span class="mst-dim2">· online services ${on.length ? on.map(([k, v]) => esc(k.replace(/_/g, ' ')) + ' ' + esc(String(v).toLowerCase())).join(', ') : 'all off'}</span>` : ''));
    tb.innerHTML = '<tbody>' + rows.join('') + '</tbody>';
    const age = d.now - rc.ok_ts;
    $('mst-rc-note').textContent = `read ${ago(age)} ago` + (rc.err && rc.err_ts > rc.ok_ts ? ' · last try failed' : '');
    $('mst-rc-note').className = 'mst-hdr-note' + (age > 900 ? ' mst-rc-err' : age > 300 ? ' mst-rc-warn' : '');
    foot.innerHTML = 'The receiver\'s own status page (systemstatus.json), read by the server once a minute and kept in memory only. '
      + 'The GPS gives the receiver its nanosecond timestamps (MLAT and the GPS quality monitor depend on them): a red flag points to the antenna, its cable or the GPS module. '
      + 'Network details are not shown.';
  }

  // ── another receiver (EXTRA_RECEIVERS, collector/multirx.py; from 2026-11-02) ──
  const RX_TYPE = { radarcape: 'Radarcape', airspy: 'AirSpy (airspy_adsb + readsb)', readsb: 'readsb' };
  const RX_TYPE_SHORT = { radarcape: 'Radarcape', airspy: 'AirSpy', readsb: 'readsb' };
  const CLOCK_NAME = { gps: 'GPS time', '12mhz': '12 MHz counter', '20mhz': '20 MHz counter', '24mhz': '24 MHz counter' };
  const nfmt = v => v == null ? '—' : Number(v).toLocaleString('en');
  function renderXr(d) {
    const x = d.rx, tb = $('mst-rc'), foot = $('mst-rc-foot');
    const mainId = d.main_id || ((d.receivers || [])[0] ? d.receivers[0].id : 'the main receiver');
    if ($('mst-rc-title')) $('mst-rc-title').textContent = `${RX_TYPE_SHORT[x.type] || 'Receiver'} receiver · ${x.id}`;
    const f = x.feed, ck = x.clock, cm = x.cmp, rs = x.readsb, dl = x.delay, rcs = x.radarcape;
    const rows = [];
    const row = (k, v, t) => rows.push(`<tr${t ? ` title="${esc(t)}"` : ''}><td>${esc(k)}</td><td>${v}</td></tr>`);
    row('Receiver', `<b>${esc(x.id)}</b> · ${esc(x.name)} · ${esc(RX_TYPE[x.type] || x.type)}`);
    const age = f.last_frame_age;
    row('Feed', (age != null && age < 60 ? '<span class="mst-ok">live</span>' : `<span class="mst-rc-warn">${age == null ? esc(f.err || 'no messages yet') : 'silent ' + ago(age) + (f.err ? ' — ' + esc(f.err) : '')}</span>`)
      + (f.connected_ts ? ` · connected ${ago(d.now - f.connected_ts)}` : '') + ` · ${f.connects} connection(s) since the server started`
      + ` · ${nfmt(f.frames)} frames${f.skipped && f.skipped.heartbeat ? ` (+${nfmt(f.skipped.heartbeat)} heartbeats skipped)` : ''}`,
      'Its Beast stream, read through its own tunnel; the frames counted here are the Mode S frames');
    const sp = x.site || {}, pos = sp.pos;
    row('Position', (pos ? `${pos[0].toFixed(sp.private ? 2 : 3)}° N ${pos[1].toFixed(sp.private ? 2 : 3)}° E${sp.private ? ' (shown to about 1 km)' : ''}` : '—')
      + ` · ${{ readsb: 'set in its readsb (receiver.json)', radarcape: 'its own GPS position', config: 'from EXTRA_RECEIVERS', centre: 'not known — the map centre in use' }[sp.src] || ''}`
      + (rcs && rcs.pos_why && sp.src !== 'radarcape' ? ` <span class="mst-rc-warn">· its GPS position not used: ${esc(rcs.pos_why)}</span>` : ''),
      rcs ? 'The centre of the range rings: the Radarcape\'s own GPS position while its fix is good (read once a minute), else lat / lon of its EXTRA_RECEIVERS entry'
        : 'The centre of the range rings. A mobile station: set the position in readsb at the site (readsb-set-location); it is read once a minute');
    const cst = ck.state === 'sync'
      ? `<span class="mst-ok">lined up with ${esc(mainId)}'s GPS time</span> (${ck.pairs} ADS-B pairs${ck.spread_us != null ? `, spread ${fmt(ck.spread_us, 0)} µs` : ''}${ck.ppm != null ? `, drift ${ck.ppm > 0 ? '+' : ''}${fmt(ck.ppm, 1)} ppm` : ''})`
      : ck.state === 'own' ? `<span class="mst-rc-warn">own clock</span> — ${ck.main_gps ? 'not yet lined up' : `no GPS time from ${esc(mainId)} now`}; accurate to some tens of ms`
      : ck.state === 'gps' ? '<span class="mst-ok">its own GPS time</span> — exact, on the same scale as ' + esc(mainId) + '\'s'
      : ck.state === 'off' ? `<span class="mst-dim2">off</span> — not connected for ${esc(dur(f.down_sec || 0))}: the station or its tunnel is off`
      : ck.state === 'nogps' ? `<span class="mst-rc-warn">no GPS time</span> — its arrival time is used (no GPS lock, or the timestamps set to 12 MHz)${ck.nogps ? ` · ${nfmt(ck.nogps)} frames` : ''}`
      : 'starting';
    row('Clock', `${esc(CLOCK_NAME[ck.kind] || ck.kind)} · ${cst}${ck.resets ? ` · ${ck.resets} counter restart${ck.resets > 1 ? 's' : ''}` : ''}`,
      'The receiver stamps each reply with a free-running counter, not real time. It is lined up with the main receiver\'s GPS time from the ADS-B messages both heard; the spread is mostly the different distance from the aircraft to the two antennas');
    if (dl) row('Delay to this server', `min ${fmt(dl.min, 0)} · median ${fmt(dl.p50, 0)} · p99 ${fmt(dl.p99, 0)} · max ${fmt(dl.max, 0)} ms`,
      'From the reply (its lined-up time) to its arrival here: the receiver\'s own buffering plus the tunnel');
    const wtxt = cm.window_min < d.window_min ? ' (last 24 h)' : '';
    if (cm.compared) {
      const only = Object.entries(cm.only_df || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `DF${k} ${nfmt(v)}`).join(' · ');
      row(`Heard also by ${mainId}`, `<b>${pct(cm.both, cm.compared)}</b> of ${nfmt(cm.compared)} replies${wtxt}`,
        `The same 56 / 112 bits within ${'5 ms'} of the lined-up time in ${mainId}'s stream`);
      row('Heard only here', `<b>${pct(cm.only, cm.compared)}</b> (${nfmt(cm.only)})${only ? ' · ' + only : ''}`,
        `Replies ${mainId} did not hear: what this receiver adds`);
      row(`BDS 5,0 below ${nfmt(cm.low_ft)} ft`, `${nfmt(cm.b50_low_only)} of ${nfmt(cm.b50_low)} heard only here`,
        'Track and turn reports of aircraft low on the approach or the climb-out (altitude from the replies)');
    } else {
      row(`Compared with ${mainId}`, cm.frames ? `not now — no GPS-timed frames from ${esc(mainId)}` : '—');
    }
    if (rcs) {
      if (rcs.data) {
        rcRows(rcs, row).tail();
        const age = d.now - rcs.ok_ts;
        row('Status page', `read ${ago(age)} ago` + (rcs.err && rcs.err_ts > rcs.ok_ts ? ' · <span class="mst-rc-warn">last try failed</span>' : ''),
          'Its own status page (systemstatus.json), read once a minute through its tunnel');
      } else {
        row('Status page', `<span class="mst-rc-warn">${rcs.err ? 'no answer yet (' + esc(rcs.err) + ')' : 'waiting for the first reading…'}</span>`,
          'Its own status page (systemstatus.json), read once a minute through its tunnel (rc_status_url)');
      }
    }
    if (rs) {
      const parts = [];
      if (rs.version) parts.push(esc(rs.version.split(' ')[0]));
      if (rs.msgs_1min != null) parts.push(`${nfmt(rs.msgs_1min)} messages in the last minute`);
      if (rs.ac_pos != null) parts.push(`${rs.ac_pos} aircraft with a position${rs.ac_nopos != null ? `, ${rs.ac_nopos} without` : ''}`);
      if (rs.max_dist_nm != null) parts.push(`farthest ${fmt(rs.max_dist_nm, 0)} NM (1 min)`);
      row('readsb', (parts.join(' · ') || '—') + (rs.err ? ` · <span class="mst-rc-warn">${esc(rs.err)}</span>` : rs.age != null ? ` · read ${ago(rs.age)} ago` : ''),
        'The receiver\'s own decoder, its status files (receiver.json, stats.json) read once a minute');
    }
    tb.innerHTML = `<tbody>${rows.join('')}</tbody>`;
    $('mst-rc-note').textContent = '';
    foot.innerHTML = (d.merged
        ? `This receiver's replies go into the weather together with ${esc(mainId)}'s (a reply heard by both counted once; the All receivers tab). `
          + 'Here its own Beast stream is decoded for its own statistics and compared with '
        : 'This receiver is watched: its own Beast stream is decoded for these statistics and compared with ')
      + `${esc(mainId)}'s${d.merged ? '' : ', whose replies alone give the weather'}. Each of its replies is looked up in ${esc(mainId)}'s stream (after waiting 0.6 s for it to arrive): `
      + 'the same bits at the same time are the same transmission heard by both, the rest is what this receiver adds. '
      + (x.type === 'radarcape' ? 'Its signal levels are on its own scale (another antenna and cable). ' : 'Its signal levels are on its own scale, not comparable with the Radarcape\'s. ')
      + (rcs ? `Its status page gives the GPS flags and its GPS position${x.site && x.site.private ? ' (to about 1 km here)' : ''}. ` : '') + 'Network details are not shown.';
  }
  // all receivers merged (RECEIVERS_MERGE; from 2026-11-02 afternoon): the receivers and the merger
  function renderMerged(d) {
    const x = d.rx, tb = $('mst-rc'), foot = $('mst-rc-foot'), mg = x.merged || {};
    if ($('mst-rc-title')) $('mst-rc-title').textContent = 'Receivers · merged';
    const list = x.receivers || [];
    const byBit = {};
    list.forEach(r => { byBit[r.bit] = r.id; });
    const nVis = list.filter(r => r.type !== 'other').length;
    const rows = list.map(r => {
      const ck = { gps: 'GPS time', sync: 'lined up', own: 'own clock', nogps: 'no GPS time', starting: 'starting', merged: 'merged', off: 'off' }[r.clock] || r.clock;
      // grey dot and 'off' for a station not connected for 30 min (also straight after a restart, from 2026-11-06)
      const dot = r.live ? 'ok' : r.off ? '' : 'warn';
      const ckCell = r.off && r.down_sec != null ? `<td title="Not connected for ${esc(dur(r.down_sec))} — the station or its tunnel is off">off</td>` : `<td>${esc(ck)}</td>`;
      if (r.type === 'other') {
        // the receivers this user may not see one by one, summed up (web/rights.py, from 2026-11-02)
        const lbl = nVis ? `${r.other} other receiver${r.other === 1 ? '' : 's'}` : `${r.other} receiver${r.other === 1 ? '' : 's'}`;
        return `<tr><td><i class="mst-rx-dot ${r.live ? 'ok' : 'warn'}" style="display:inline-block;margin-right:6px"></i><b>${esc(lbl)}</b> <span class="mst-dim2">${r.n_live} live</span></td>`
          + `<td class="num">${r.rate == null ? '—' : fmtRate(r.rate)} /s</td><td>${esc(ck)}</td><td class="num">—</td></tr>`;
      }
      return `<tr><td><i class="mst-rx-dot ${dot}" style="display:inline-block;margin-right:6px"></i><b>${esc(r.id)}</b> <span class="mst-dim2">${esc(r.name)}</span></td>`
        + `<td class="num">${r.rate == null ? '—' : fmtRate(r.rate)} /s</td>${ckCell}`
        + `<td class="num">${r.delay ? fmt(r.delay.p50, 0) + ' ms' : '—'}</td></tr>`;
    });
    const out = mg.out || 0;
    const masks = mg.groups ? mg.groups.slice() : Object.entries(mg.masks || {}).map(([m, n]) => {
      const ids = Object.keys(byBit).filter(b => (+m >> +b) & 1).map(b => byBit[b]);
      return [ids.length > 1 ? 'heard by ' + ids.join(' + ') : 'only ' + (ids[0] || '?'), n, ids.length];
    }).sort((a, b) => b[2] - a[2] || b[1] - a[1]);
    const mrows = masks.map(([lbl, n]) => `<tr><td>${esc(lbl)}</td><td class="num">${nfmt(n)}</td><td class="num">${pct(n, out)}</td><td></td></tr>`);
    tb.innerHTML = '<thead><tr><th>Receiver</th><th class="num">Frames</th><th>Clock</th><th class="num" title="Median delay from the reply to its arrival on this server">Delay</th></tr></thead>'
      + `<tbody>${rows.join('')}<tr class="mst-sep"><td><b>Replies passed on</b></td><td class="num"><b>${nfmt(out)}</b></td><td class="num">100 %</td><td></td></tr>`
      + mrows.join('')
      + `<tr><td title="Copies of a reply already taken from another receiver">Duplicates removed</td><td class="num">${nfmt(mg.dup)}</td><td class="num">${pct(mg.dup, out + (mg.dup || 0))}</td><td></td></tr>`
      + `<tr><td title="A copy that arrived after its reply had been passed on (dropped) / a reply that arrived later than the hold (passed on at once) / a frame that arrived more than ${mg.stale_sec ?? 2.5} s after it was sent, e.g. in a burst after a stall of a 4G link (dropped)">Late copies / late replies / too late</td><td class="num">${nfmt(mg.late_dup)} / ${nfmt(mg.late)} / ${nfmt(mg.stale ?? 0)}</td><td></td><td></td></tr>`
      + '</tbody>';
    $('mst-rc-note').textContent = mg.window_min && mg.window_min < d.window_min ? 'last 24 h' : '';
    foot.innerHTML = 'The replies of all receivers go into the weather together. Each receiver\'s frames are put on one time scale '
      + '(the Radarcape\'s GPS time; the other receivers\' clocks lined up with it) and a reply heard by more than one receiver is taken once: '
      + 'the same bits within 5 ms. The replies are passed on in time order ' + fmt(mg.hold_sec || 0.8, 1) + ' s after they were sent, '
      + 'so the copies coming through the slower tunnel are in time. The statistics on this tab count each reply once; '
      + ((d.receivers || []).length > 1 ? 'choose a receiver above for what it alone hears, its signal levels and its own status.'
        : 'a receiver\'s own statistics are shown to its owners.');
  }
  // ── MLAT tab (from 2026-11-18; the MLAT right, web/rights.py) ───────────
  // the pair recorder's state and the agreement of the GPS-timed receivers'
  // clocks (collector/mlat_rec.py, /api/mlat/state); the page has the tab only
  // for a user with the right (window.MST_MLAT, stats.html)
  const MLAT = !EMBED && !!window.MST_MLAT;
  let mlatOn = false, mlatTimer = null, mlatChart = null, mlatData = null, mlatHist = null, mlatSect = null;
  const bytesTxt = v => v == null ? '—' : v >= 1e9 ? (v / 1e9).toFixed(2) + ' GB' : v >= 1e6 ? (v / 1e6).toFixed(1) + ' MB' : Math.round(v / 1e3) + ' kB';
  const nsTxt = v => v == null ? '—' : (v > 0 ? '+' : '') + Number(v).toFixed(0) + ' ns';
  const rawHour = s => s ? `${s.slice(6, 8)}.${s.slice(4, 6)}. ${s.slice(9, 11)} UTC` : '—';
  // the tab's dot: green while the recorder runs, amber when it is off or has an error, grey before the first answer
  const mlatDot = () => !mlatData ? '' : (mlatData.on && !mlatData.err ? 'ok' : 'warn');
  // The Climate tab (from 2026-12-28, static/js/stats_climate.js): what is normal here.
  // For every user of the page; not in the phone's embedded Statistics.
  const CLIM = !EMBED && !!document.getElementById('mst-climate');
  let climOn = false;
  function setClimate(on) {
    if (!CLIM || on === climOn) return;
    if (on && mlatOn) setMlat(false);
    climOn = on;
    const body = document.querySelector('.mst-page > .mst-body:not(#mst-mlat)');
    if (body) body.style.display = on ? 'none' : '';
    $('mst-climate').style.display = on ? '' : 'none';
    if ($('mst-rx')) $('mst-rx').dataset.key = '';
    if (data) renderRx(data);
    if (!on && data) { renderRange(data); fitIid(); }
    document.dispatchEvent(new CustomEvent('mst-climate', { detail: { on } }));
    if (panelOrder) panelOrder.refresh();
  }
  function setMlat(on) {
    if (!MLAT || on === mlatOn) return;
    if (on && climOn) setClimate(false);
    mlatOn = on;
    const body = document.querySelector('.mst-page > .mst-body:not(#mst-mlat)');
    if (body) body.style.display = on ? 'none' : '';
    $('mst-mlat').style.display = on ? '' : 'none';
    clearTimeout(mlatTimer);
    if ($('mst-rx')) $('mst-rx').dataset.key = '';
    if (data) renderRx(data);
    if (on) pollMlat();
    else if (data) { renderRange(data); fitIid(); }
    // the tab's own views Recorder | Map (static/js/mlat_map.js, from 2026-11-19)
    document.dispatchEvent(new CustomEvent('mst-mlat', { detail: { on } }));
    if (panelOrder) panelOrder.refresh();                      // "Reset layout" belongs to the page's own panels
  }
  async function pollMlat(once) {
    clearTimeout(mlatTimer);
    if (!once && (!mlatOn || document.hidden)) return;
    try {
      const r = await fetch('/api/mlat/state' + (mlatOn ? '?detail=1' : ''));
      if (!r.ok) throw new Error(r.status);
      mlatData = await r.json();
      if (mlatOn) renderMlat(mlatData);
      if (data) renderRx(data);                              // the tab's dot
    } catch (e) {
      if (mlatOn) $('mst-mlat-note').textContent = 'Update failed — retrying';
    }
    if (mlatOn) mlatTimer = setTimeout(pollMlat, POLL_MS);
  }
  function renderMlat(d) {
    const kv = (k, v, tip) => `<tr><td${tip ? ` title="${esc(tip)}"` : ''}>${k}</td><td>${v}</td></tr>`;
    const st = $('mst-mlat-state');
    $('mst-mlat-note').textContent = d.on ? 'updated ' + hhmm(d.now) + ' UTC' : '';
    if (!d.on) {
      st.innerHTML = '<tbody>' + kv('Recorder', `<span class="mst-rc-warn">off</span> — ${esc(d.why || '')}`) + '</tbody>';
      $('mst-mlat-clock').innerHTML = '';
      $('mst-mlat-chart-wrap').style.display = 'none';
      $('mst-mlat-two').style.display = 'none';
      return;
    }
    const c = d.counters || {}, raw = d.raw || {}, name = {};
    (d.receivers || []).forEach(r => { name[r.bit] = r.id; });
    const site = r => r.site === 'config' ? 'antenna position from the settings'
      : r.site === 'config, GPS height' ? 'antenna position from the settings, height from its GPS'
      : r.site === 'gps' ? `its own GPS position, mean of ${r.site_n} min` : '<span class="mst-rc-warn">position not known yet</span>';
    const ck = { gps: '<span class="mst-ok">GPS time</span>', nogps: '<span class="mst-rc-warn">no GPS time</span>', starting: 'starting' };
    st.innerHTML = '<tbody>'
      + kv('Recorder', (d.err ? `<span class="mst-rc-warn">error: ${esc(d.err)}</span>` : '<span class="mst-ok">running</span>') + ` since ${hhmm(d.since)} UTC (${dur(d.now - d.since)})`,
           'Runs beside the weather: it only records, nothing of it goes into the weather')
      + (d.receivers || []).map(r => kv(esc(r.id), `${ck[r.clock] || esc(r.clock)} · ${site(r)}`
           + (r.gps_known ? ((r.gps_red || []).length ? ` · <span class="mst-rc-warn">GPS: ${esc(r.gps_red.join('; '))}</span>` : (r.gps_amber || []).length ? ` · GPS: ${esc(r.gps_amber.join('; '))}` : ' · GPS flags in order') : '')
           + (r.temp != null ? ` · ${fmt(r.temp, 1)} °C` : ''),
           'A receiver with GPS time (a Radarcape). Its place: the 1090 MHz antenna when it is given in the settings, else the mean of the Radarcape\'s own GPS position')).join('')
      // a receiver with a counter clock (from the evening of 2026-11-18): its raw stamps are recorded, nothing more
      + (d.counter_receivers || []).map(r => kv(esc(r.id), `${r.clock === 'sync' ? 'own counter, lined up' : '<span class="mst-rc-warn">own counter, not lined up — not recorded now</span>'} · raw stamps only · ${nfmt(r.n)} since the start`,
           'A receiver without GPS time: its own counter value is stored with each shared reply in the raw files (while the counter is lined up with the main receiver). No time difference is computed from it yet')).join('')
      + kv('Shared replies', `${d.rate == null ? '—' : fmtRate(d.rate)} pairs/s · last ${d.last_group ? ago(d.now - d.last_group) + ' ago' : '—'}`,
           'Replies that two or more GPS-timed receivers heard, in the last complete minutes')
      + kv('Since the start', `${nfmt(c.groups)} shared replies · ${nfmt(c.rows)} summary rows`,
           'A summary row: one aircraft and receiver pair for ' + (d.bucket_sec || 30) + ' s')
      + kv('Not used', `${nfmt(c.unknown)} address not checkable · ${nfmt(c.far)} too far apart · ${nfmt(c.blocked)} blocked · ${nfmt(c.no_address)} no address`
           + (d.ambiguous_24h != null ? ` · ${nfmt(d.ambiguous_24h)} twice within 5 ms (24 h)` : '') + (c.overflow ? ` · <span class="mst-rc-warn">${nfmt(c.overflow)} queue overflow</span>` : ''),
           'Address not checkable: a reply with its address in the parity field from an aircraft not seen before (kept in the raw file only). Too far apart: the two stamps differ by more than the distance between the sites allows. Twice within 5 ms: the same bits twice at one receiver (replies to two interrogators) — which copy belongs to which is not certain')
      + kv('Raw files', `${nfmt(raw.files)} hour${raw.files === 1 ? '' : 's'} · ${bytesTxt(raw.bytes)} of ${bytesTxt(raw.cap)} · ${rawHour(raw.oldest)} – ${rawHour(raw.newest)}`
           + (raw.why ? ` · <span class="mst-rc-warn">not writing: ${esc(raw.why)}</span>` : ''),
           'Every shared reply with each receiver\'s GPS stamp, one file per UTC hour; over the cap the oldest hours are removed. The numbers are refreshed every 10 min')
      + kv('Disk', `${bytesTxt(raw.dir_free)} free · summary database ${bytesTxt(d.db_bytes)}`)
      + '</tbody>';
    const rows = [];
    (d.pairs || []).forEach(p => {
      [['10', '10 min'], ['60', '1 h'], ['1440', '24 h']].forEach(([w, lbl], i) => {
        const x = p.windows[w] || {};
        rows.push(`<tr${i === 0 ? ' class="mst-sep"' : ''}><td>${i === 0 ? `<b>${esc(name[p.a])} → ${esc(name[p.b])}</b> ` : ''}<span class="mst-dim2">${lbl}</span></td>`
          + `<td class="num">${nfmt(x.n)}</td><td class="num">${nfmt(x.n_res)}</td><td class="num"><b>${nsTxt(x.med)}</b></td>`
          + `<td class="num">${x.lo == null ? '—' : nsTxt(x.lo) + ' … ' + nsTxt(x.hi)}</td>`
          + `<td class="num">${x.lo == null ? '—' : '±' + ((x.hi - x.lo) / 2).toFixed(0) + ' ns'}</td></tr>`);
      });
    });
    $('mst-mlat-clock').innerHTML = '<thead><tr><th>Receiver pair</th><th class="num" title="Replies both receivers stamped">Pairs</th>'
      + '<th class="num" title="Pairs of aircraft with a fresh own ADS-B position of declared good quality (NACp 8 and NIC 7 or better): the time difference can be compared with the expected one">With position</th>'
      + '<th class="num" title="Median of measured − expected time difference. A constant value is cable and receiver delay and the error of the site positions">Median</th>'
      + '<th class="num" title="16th … 84th percentile of the same">Middle 68 %</th><th class="num" title="Half of that range: about one standard deviation">Spread</th></tr></thead><tbody>'
      + (rows.join('') || '<tr><td colspan="6" class="mst-dim2">No pairs yet</td></tr>') + '</tbody>';
    mlatDraw(d);
    renderMlatDetail(d);
  }
  // ── the last 10 minutes in detail (from the evening of 2026-11-18) ──────
  const DFN = { 0: 'DF0 ACAS', 4: 'DF4 altitude', 5: 'DF5 squawk', 11: 'DF11 all-call', 16: 'DF16 ACAS', 17: 'DF17 ADS-B', 18: 'DF18', 20: 'DF20 Comm-B, altitude', 21: 'DF21 Comm-B, squawk' };
  const dbTxt = b => b ? (20 * Math.log10(b / 255)).toFixed(0) : '—';
  function renderMlatDetail(d) {
    const x = d.detail, name = {};
    (d.receivers || []).forEach(r => { name[r.bit] = r.id; });
    $('mst-mlat-two').style.display = x && x.n_res > 50 && typeof Chart !== 'undefined' ? '' : 'none';
    if (!x) return;
    const qn = $('mst-mlat-qnote');
    if (qn && x.quality) qn.textContent = `Aircraft that declare NACp ${x.quality.nacp} or better and NIC ${x.quality.nic} or better only`
      + (x.n_low ? ` (${nfmt(x.n_low)} pairs of the last 10 min left out)` : '') + `; each position moved on by ${Math.round((x.pos_latency || 0) * 1000)} ms, its age when sent.`;
    $('mst-mlat-df').innerHTML = '<thead><tr><th>Reply type</th><th class="num">Pairs</th><th class="num">With position</th><th class="num">Median</th><th class="num">Spread</th></tr></thead><tbody>'
      + (x.by_df.map(r => `<tr><td>${esc(DFN[r[0]] || 'DF' + r[0])}</td><td class="num">${nfmt(r[1])}</td><td class="num">${pct(r[2], r[1])}</td><td class="num">${nsTxt(r[3])}</td><td class="num">${r[4] == null ? '—' : '±' + r[4].toFixed(0) + ' ns'}</td></tr>`).join('')
         || '<tr><td colspan="5" class="mst-dim2">No pairs yet</td></tr>') + '</tbody>';
    $('mst-mlat-sig').innerHTML = '<thead><tr><th title="The weaker of the two receivers\' signal levels, median of the group">Signal (dBFS)</th><th class="num">Pairs</th><th class="num">Median</th><th class="num">Spread</th></tr></thead><tbody>'
      + (x.by_signal.map((r, i) => `<tr><td>${['weakest quarter', 'second quarter', 'third quarter', 'strongest quarter'][r[4] != null ? r[4] : i]} <span class="mst-dim2">${r[0].toFixed(0)}</span></td><td class="num">${nfmt(r[1])}</td><td class="num">${nsTxt(r[2])}</td><td class="num">${r[3] == null ? '—' : '±' + r[3].toFixed(0) + ' ns'}</td></tr>`).join('')
         || '<tr><td colspan="4" class="mst-dim2">Not enough pairs with a position yet</td></tr>') + '</tbody>';
    $('mst-mlat-ac-note').textContent = `${x.aircraft_n} aircraft · last 5 min` + (x.no_position_n ? ` · ${x.no_position_n} without an ADS-B position` : '')
      + (x.low_quality_n ? ` · ${x.low_quality_n} with a low position quality` : '');
    const noPos = '<span class="mst-dim2" title="This aircraft has sent no own ADS-B position in the last minute: its pairs have no expected time difference"> no ADS-B position</span>';
    // from 2026-11-19: the position quality the aircraft declares, and positions that do not fit the timing
    const q = x.quality || { nacp: 8, nic: 7 };
    const lowQ = r => `<span class="mst-dim2" title="The aircraft declares NACp ${r[11] == null ? '—' : r[11]} and NIC ${r[12] == null ? '—' : r[12]} (needed: NACp ${q.nacp} and NIC ${q.nic}): its pairs are not in the clock-agreement figures"> low position quality</span>`;
    const offM = '<span class="mst-rc-warn" title="The position this aircraft broadcasts is far from where the time differences put it"> position does not fit</span>';
    const mark = r => !r[8] ? noPos : (r[10] ? offM : '') + (r[2] && r[9] === false ? lowQ(r) : '');
    const mf = x.misfit || [], mfEl = $('mst-mlat-misfit');
    if (mfEl) {
      mfEl.style.display = mf.length ? '' : 'none';
      mfEl.innerHTML = mf.length ? `<b>${mf.length} aircraft whose own position does not fit the timing</b> (more than ${x.misfit_ns} ns from the others over at least ${x.misfit_min} pairs): `
        + mf.map(r => `<code>${esc(r[0])}</code> ${nsTxt(r[2])}${r[6] ? '' : ` <span class="mst-dim2">NACp ${r[3] == null ? '—' : r[3]}, NIC ${r[4] == null ? '—' : r[4]}</span>`}${r[5] == null ? '' : ` <span class="mst-dim2">${nfmt(Math.round(r[5] / 100) * 100)} ft</span>`}`).join(' · ') : '';
    }
    $('mst-mlat-ac').innerHTML = '<thead><tr><th>Address</th><th class="num">Pairs</th><th class="num">With position</th><th class="num">Median</th><th class="num">Spread</th>'
      + `<th class="num" title="Mean signal level at each receiver, dBFS">Signal ${esc(name[(d.pairs[0] || {}).a] || '')} / ${esc(name[(d.pairs[0] || {}).b] || '')}</th><th class="num">Altitude</th></tr></thead><tbody>`
      + (x.aircraft.map(r => `<tr><td><code>${esc(r[0])}</code>${mark(r)}</td><td class="num">${nfmt(r[1])}</td><td class="num">${nfmt(r[2])}</td><td class="num">${nsTxt(r[3])}</td><td class="num">${r[4] == null ? '—' : '±' + r[4].toFixed(0) + ' ns'}</td><td class="num">${r[5].toFixed(0)} / ${r[6].toFixed(0)}</td><td class="num">${r[7] == null ? '—' : nfmt(Math.round(r[7])) + ' ft'}</td></tr>`).join('')
         || '<tr><td colspan="7" class="mst-dim2">No aircraft yet</td></tr>') + '</tbody>';
    const hms = t => { const q = new Date(t * 1000); return q.toISOString().slice(11, 19) + '.' + String(q.getUTCMilliseconds()).padStart(3, '0'); };
    $('mst-mlat-raw').innerHTML = '<thead><tr><th>UTC</th><th>Address</th><th>Reply</th><th class="num" title="Second receiver\'s stamp minus the first\'s">Time difference</th><th class="num">Measured − expected</th><th class="num">Signal (dBFS)</th><th class="num">Altitude</th></tr></thead><tbody>'
      + (x.latest.map(r => `<tr><td>${hms(r[0])}</td><td><code>${esc(r[1])}</code>${r[8] ? '' : noPos}</td><td>DF${r[2]}</td><td class="num">${(r[3] / 1000).toFixed(3)} µs</td><td class="num">${r[4] == null ? '—' : nsTxt(r[4])}</td><td class="num">${dbTxt(r[5])} / ${dbTxt(r[6])}</td><td class="num">${r[7] == null ? '—' : nfmt(Math.round(r[7])) + ' ft'}</td></tr>`).join('')
         || '<tr><td colspan="7" class="mst-dim2">No pairs yet</td></tr>') + '</tbody>';
    if ($('mst-mlat-two').style.display === 'none') return;
    const grid = css('--border'), txt = css('--text-2'), acc = css('--accent');
    const hl = ['< −400'].concat(Array.from({ length: 32 }, (_, i) => String(-400 + 25 * i))).concat(['≥ 400']);
    const opt = yt => ({ animation: false, maintainAspectRatio: false, plugins: { legend: { display: false } },
      scales: { x: { grid: { display: false }, ticks: { color: txt, maxRotation: 0, autoSkip: true, maxTicksLimit: 9 } },
        y: { grid: { color: grid }, ticks: { color: txt }, title: { display: !!yt, text: yt, color: txt } } } });
    if (mlatHist) { mlatHist.data.datasets[0].data = x.hist; mlatHist.update('none'); }
    else mlatHist = new Chart($('mst-mlat-hist'), { type: 'bar', data: { labels: hl, datasets: [{ data: x.hist, backgroundColor: acc, barPercentage: 1, categoryPercentage: 0.95 }] }, options: opt('') });
    const sl = ['N', '30°', '60°', 'E', '120°', '150°', 'S', '210°', '240°', 'W', '300°', '330°'], sv = x.sectors.map(r => r[1]);
    if (mlatSect) { mlatSect.data.datasets[0].data = sv; mlatSect.$n = x.sectors.map(r => r[0]); mlatSect.update('none'); }
    else {
      const o = opt('ns');
      o.plugins.tooltip = { callbacks: { label: c => `${nsTxt(c.parsed.y)} · ${nfmt((c.chart.$n || [])[c.dataIndex])} pairs` } };
      mlatSect = new Chart($('mst-mlat-sect'), { type: 'bar', data: { labels: sl, datasets: [{ data: sv, backgroundColor: acc }] }, options: o });
      mlatSect.$n = x.sectors.map(r => r[0]);
    }
  }
  function mlatDraw(d) {
    const p = (d.pairs || [])[0], wrap = $('mst-mlat-chart-wrap');
    const pts = p ? p.series.filter(m => m[3] != null) : [];
    const can = pts.length > 1 && typeof Chart !== 'undefined';
    wrap.style.display = can ? '' : 'none';
    if (!can) return;
    // minutes without a pair with a position are gaps: a point without a value breaks the line there (from 2026-11-19)
    const gap = [];
    pts.forEach((m, i) => { if (i && m[0] - pts[i - 1][0] > 90) gap.push([pts[i - 1][0] + 30, null, null, null, null, null]); gap.push(m); });
    const line = (i, lbl, col, w) => ({ label: lbl, data: gap.map(m => ({ x: m[0], y: m[i] == null ? NaN : m[i] })), borderColor: col, borderWidth: w, pointRadius: 0, tension: 0, spanGaps: false });
    const sets = [line(3, 'Median', css('--accent'), 1.6), line(4, '16th percentile', css('--text-3'), 0.8), line(5, '84th percentile', css('--text-3'), 0.8)];
    const grid = css('--border'), txt = css('--text-2');
    // the y axis from the 5th–95th percentile of the band's edges (as in the phone app), so that one wild
    // minute does not flatten the rest; what lies outside is cut at the edge of the chart (from 2026-11-19)
    const los = pts.map(m => m[4]).sort((a, b) => a - b), his = pts.map(m => m[5]).sort((a, b) => a - b);
    const yLo = Math.floor(Math.min(0, los[Math.floor(los.length * 0.05)]) / 50) * 50 - 50;
    const yHi = Math.ceil(Math.max(0, his[Math.min(his.length - 1, Math.floor(his.length * 0.95))]) / 50) * 50 + 50;
    if (mlatChart) { mlatChart.data.datasets = sets; mlatChart.options.scales.y.min = yLo; mlatChart.options.scales.y.max = yHi; mlatChart.update('none'); return; }
    mlatChart = new Chart($('mst-mlat-chart'), {
      type: 'line', data: { datasets: sets },
      options: { animation: false, parsing: false, maintainAspectRatio: false, interaction: { mode: 'nearest', intersect: false },
        plugins: { legend: { labels: { color: txt, boxWidth: 14 } },
          tooltip: { callbacks: { title: it => hhmm(it[0].parsed.x) + ' UTC', label: c => `${c.dataset.label}: ${nsTxt(c.parsed.y)}` } } },
        scales: { x: { type: 'linear', grid: { color: grid }, ticks: { color: txt, maxTicksLimit: 9, callback: v => hhmm(v) } },
          y: { min: yLo, max: yHi, grid: { color: grid }, ticks: { color: txt }, title: { display: true, text: 'measured − expected, ns', color: txt } } } },
    });
  }
  // who sees which receivers (web/rights.py): Full view, own receivers or All receivers only
  function accNote(d, acc) {
    const own = (acc.own || []);
    if (acc.level === 'full') return ' · Full view' + (own.length ? ` · your receiver${own.length > 1 ? 's' : ''}: ${esc(own.join(', '))}` : '');
    if (acc.level === 'own') return ` · your receiver${own.length > 1 ? 's' : ''}: ${esc(own.join(', '))}`;
    return d.rx_count ? ` · ${d.rx_count} receivers, ${d.rx_live ?? 0} live` : '';
  }
  // the receiver selector (shown with more than one receiver)
  function renderRx(d) {
    const el = $('mst-rx');
    if (!el) return;
    const list = d.receivers || [];
    // with more receivers on this server the row is shown even with one tab:
    // the users who may not see the receivers one by one (web/rights.py, from
    // 2026-11-02) see All receivers only; "yours" marks the user's own receivers
    // (from 2026-12-28 the row is also shown with one receiver, for the Climate tab)
    const multi = Math.max(list.length, d.rx_count || 0) >= 2;
    if (!multi && !CLIM && !MLAT) { el.hidden = true; return; }
    const acc = d.access || { level: 'full', own: [] };
    const own = new Set(acc.own || []);
    el.hidden = false;
    const cur = rxSel;
    const key = list.map(r => r.id + (r.live ? '+' : '-')).join('|') + '#' + cur + '#' + acc.level + (d.rx_live ?? '') + (mlatOn ? '#mlat' : '') + (MLAT ? mlatDot() : '') + (climOn ? '#clim' : '') + (multi ? '' : '#one');
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    el.innerHTML = (EMBED ? '' : `<span class="gps-summary-label mst-rx-lbl">${multi ? 'Receiver' : 'View'}</span>`)
      + '<span class="mst-rx-btns">' + (multi ? list : [{ one: true }]).map(r => {
        if (r.one) return `<button type="button" class="mst-rx-btn${!mlatOn && !climOn ? ' active' : ''}" data-rx="${esc(cur)}" title="What the receiver hears: messages, registers, interrogators, the meteo yield and the system's health">`
          + '<i class="mst-rx-dot ok"></i><b>Statistics</b><small>messages · registers · health</small></button>';
        const sel = r.sel != null ? r.sel : (r.main ? '' : r.id);
        const sub = r.type === 'merged' ? 'merged · each reply once'
          : [RX_TYPE_SHORT[r.type] || r.type, r.clock === 'gps' ? 'GPS time' : 'own clock', r.name].filter(Boolean).join(' · ');
        const tip = r.type === 'merged' ? 'All receivers: the replies of every receiver, a reply heard by more than one counted once — the weather is computed from these'
          : d.merged ? `${r.id}: what this receiver alone hears (its replies also go into the weather)`
          : r.main ? `${r.id}: the weather is computed from this receiver's replies` : `${r.id}: watched — its own statistics, compared with ${list[0].id}`;
        return `<button type="button" class="mst-rx-btn${sel === cur && !mlatOn && !climOn ? ' active' : ''}" data-rx="${esc(sel)}" title="${esc(tip)}">`
          + `<i class="mst-rx-dot ${r.live ? 'ok' : r.off ? '' : 'warn'}"></i><b>${esc(r.type === 'merged' ? 'All receivers' : r.id)}`
          + `${own.has(r.id) ? '<em class="mst-rx-own" title="Your receiver: you see its own statistics">yours</em>' : ''}</b><small>${esc(sub)}</small></button>`;
      }).join('')
      // the MLAT tab: only for a user with the MLAT right (from 2026-11-18)
      + (MLAT ? `<button type="button" class="mst-rx-btn${mlatOn ? ' active' : ''}" data-mlat="1" title="MLAT: the pair recorder and how well the clocks of the GPS-timed receivers agree (shown to users with the MLAT right)"><i class="mst-rx-dot ${mlatDot()}"></i><b>MLAT</b><small>recorder · clock agreement</small></button>` : '')
      // the Climate tab (from 2026-12-28): for every user of the page
      + (CLIM ? `<button type="button" class="mst-rx-btn${climOn ? ' active' : ''}" data-climate="1" title="Climate: what is normal here — turbulence, windshear, runway use, low-level jet, inversion and wind by day, hour of the day, month, runway and surface wind"><i class="mst-rx-dot ok"></i><b>Climate</b><small>what is normal here</small></button>` : '')
      + '</span>'
      + (EMBED || !multi ? '' : `<span class="mst-rx-note">${d.merged ? 'The weather is computed from all receivers together'
          : `The weather is computed from ${esc(list[0].id)}; the other receivers are watched`}${accNote(d, acc)}</span>`);
    el.querySelectorAll('.mst-rx-btn').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.climate) { setClimate(true); return; }
      if (b.dataset.mlat) { setMlat(true); return; }
      if (climOn) { const same = b.dataset.rx === rxSel; setClimate(false); if (same) return; }
      if (mlatOn) { const same = b.dataset.rx === rxSel; setMlat(false); if (same) return; }
      if (b.dataset.rx === rxSel) return;
      rxSel = b.dataset.rx;
      try { if (rxSel) localStorage.setItem('ms_statsRx', rxSel); else localStorage.removeItem('ms_statsRx'); } catch (e) { /* */ }
      el.querySelectorAll('.mst-rx-btn').forEach(x => x.classList.toggle('active', x === b));
      if ($('mst-updated')) $('mst-updated').textContent = 'Loading…';
      poll();
    }));
  }

  function renderMeteo(d) {
    const view = d.rx ? (d.rx.view || (d.rx.main ? 'main' : 'extra')) : 'main';
    const full = view === 'all' || (view === 'main' && !d.merged);
    if ($('mst-meteo-title')) $('mst-meteo-title').textContent = full ? 'Meteo yield · Radarcape aircraft list' : 'Meteo yield';
    if (!full) {
      const mainId = d.main_id || ((d.receivers || [])[0] ? d.receivers[0].id : 'the main receiver');
      $('mst-meteo').innerHTML = d.merged
        ? '<div class="mst-foot">The weather (winds, temperatures, windshear, turbulence …) is computed from the replies of all receivers together, '
          + 'each reply once: its yield is on the <i>All receivers</i> tab. This tab shows what ' + esc(d.rx.id) + ' alone hears.</div>'
        : `<div class="mst-foot">The weather (winds, temperatures, windshear, turbulence …) is computed from ${esc(mainId)}'s replies only. `
          + `${esc(d.rx.id)} is watched: its replies are decoded for these statistics and compared with ${esc(mainId)}'s (the receiver panel), `
          + 'but not used for the weather. The aircraft list (MLAT positions, registrations) is the main receiver\'s.</div>';
      return;
    }
    const m = d.meteo, s = d.window_sec / 60, j = d.json || {};
    const pairs = m.wind + m.wind_old + m.nowind;
    const st = Object.entries(j.stations || {}).sort((a, b) => a[0].localeCompare(b[0]));
    $('mst-meteo').innerHTML = '<table class="mst-table mst-kv"><tbody>'
      + `<tr><td title="New BDS 5,0 / 6,0 replies that completed a wind (with the other register within the pairing limit)">Winds computed</td><td class="num">${fmt(m.wind / s, 1)} /min</td><td class="num">${pct(m.wind, pairs)}</td></tr>`
      // the share of the computed winds that also gave a temperature (from 2026-11-01)
      + `<tr><td title="… and with them a Mach/TAS temperature">with temperature</td><td class="num">${fmt(m.temp / s, 1)} /min</td>`
      + `<td class="num" title="Share of the computed winds that also gave a Mach/TAS temperature (per wind, not per aircraft)">${pct(m.temp, m.wind)}</td></tr>`
      + `<tr><td title="The partner reply was older than WIND_MAX_AGE_SEC: the wind is not stored">Partner too old</td><td class="num">${fmt(m.wind_old / s, 1)} /min</td><td class="num">${pct(m.wind_old, pairs)}</td></tr>`
      + `<tr><td title="No partner within WIND_MAX_PAIR_AGE, or rejected by the checks (roll, track rate, speed)">No wind</td><td class="num">${fmt(m.nowind / s, 1)} /min</td><td class="num">${pct(m.nowind, pairs)}</td></tr>`
      + `<tr><td>MRAR (BDS 4,4) / MHR (BDS 4,5)</td><td class="num">${m.mrar} / ${m.mhr}</td><td></td></tr>`
      + `<tr class="mst-sep"><td>Aircraft list entries (last poll)</td><td class="num">${j.ts ? j.entries : '—'}</td><td class="num">${j.ts ? ago(d.now - j.ts) + ' ago' : ''}</td></tr>`
      + `<tr><td title="Positions in the list by source: multilateration by the Radarcape network / the aircraft's ADS-B">Positions MLAT / ADS-B</td><td class="num">${j.mlat ?? '—'} / ${j.adsb ?? '—'}</td><td></td></tr>`
      + `<tr><td>Polls / errors</td><td class="num">${j.polls ?? 0} / ${j.errors ?? 0}</td><td></td></tr>`
      + `<tr><td title="Blocked addresses (BLOCKED_ICAO_PREFIXES, e.g. T40… WAM ground stations) listed by the Radarcape">Ground stations listed</td><td class="num">${st.length}</td><td></td></tr>`
      + '</tbody></table>'
      + (st.length ? '<div class="mst-foot mst-stations">' + st.map(([k, v]) => `<span title="${esc(`source ${v.src || '?'}${v.alt != null ? ', altitude ' + v.alt + ' ft' : ''}; first ${hhmm(v.first)}, last ${hhmm(v.last)} UTC`)}">${esc(k)}${d.now - v.last > 300 ? ' (' + ago(d.now - v.last) + ')' : ''}</span>`).join(' ') + '</div>' : '');
  }

  // ── signal strength ───────────────────────────────────────────────────────
  const SIG_MIN_SHARE = 0.0005;      // a bin with at least 0.05 % of all frames is inside the receiver's range
  const SIG_NAME = { all: 'All frames', adsb: 'ADS-B (DF17/18)', reply: 'Replies (DF4/5, DF20/21)', df11: 'All-call (DF11)', acas: 'ACAS (DF0/16)', other: 'Other formats' };
  function renderSig(d) {
    const sg = d.signal || {}, cats = sg.cats || {};
    const all = cats.all;
    if (!all || !all.n) {
      if (sigChart) { sigChart.destroy(); sigChart = null; }
      const why = sg.state === 'per_rx' ? 'The signal levels are each receiver\'s own (their scales differ): choose a receiver above.'
        : sg.state === 'off' ? 'Signal levels are switched off (MSG_STATS_SIGNAL = False in config.py).'
        : sg.state === 'unavailable' ? 'Signal levels are not available with this pyModeS version (its Beast parser was not found).'
        : 'No signal levels in the window yet.';
      // no empty histogram and lone "Class" header (from 2026-11-05): the reason in the
      // panel, and with merged receivers a button per receiver (as the receiver row)
      const wrap = $('mst-sig-chart') && $('mst-sig-chart').parentElement;
      if (wrap) wrap.hidden = true;
      if ($('mst-sig-cat')) $('mst-sig-cat').hidden = true;
      const rxb = sg.state === 'per_rx' ? (d.receivers || []).filter(r => r.type !== 'merged').map(r => {
        const sel = r.sel != null ? r.sel : (r.main ? '' : r.id);
        return `<button type="button" class="mst-sig-rx" data-rx="${esc(sel)}">${esc(r.id)}</button>`;
      }).join('') : '';
      $('mst-sig').innerHTML = `<tbody><tr><td class="mst-empty mst-sig-why">${esc(why)}${rxb ? `<span class="mst-sig-rxs">${rxb}</span>` : ''}</td></tr></tbody>`;
      $('mst-sig').querySelectorAll('.mst-sig-rx').forEach(b => b.addEventListener('click', () => {
        const t = [...document.querySelectorAll('#mst-rx .mst-rx-btn')].find(x => x.dataset.rx === b.dataset.rx);
        if (t) t.click();
      }));
      $('mst-sig-note').textContent = '';
      $('mst-sig-foot').textContent = '';
      return;
    }
    { const wrap = $('mst-sig-chart') && $('mst-sig-chart').parentElement; if (wrap) wrap.hidden = false;
      if ($('mst-sig-cat')) $('mst-sig-cat').hidden = false; }
    const rows = ['all', 'adsb', 'reply', 'df11', 'acas', 'other'].filter(k => cats[k] && cats[k].n).map(k => {
      const c = cats[k];
      return `<tr class="mst-click${k === sigCat ? ' mst-sel' : ''}" data-cat="${k}"><td>${esc(SIG_NAME[k])}</td><td class="num">${c.n.toLocaleString('en')}</td>`
        + `<td class="num"><b>${fmt(c.median, 1)}</b></td><td class="num">${fmt(c.p10, 1)}</td><td class="num">${fmt(c.p90, 1)}</td>`
        + `<td class="num">${pct(c.strong, c.n)}</td></tr>`;
    });
    table('mst-sig', [['Class', 'Click a row to show it in the histogram'], ['Frames', 'Frames with a signal level in the window', 'num'],
      ['Median', 'Median signal level, dBFS', 'num'], ['p10', '10 % of the frames are weaker (dBFS)', 'num'],
      ['p90', '90 % of the frames are weaker (dBFS)', 'num'], ['≥ −3 dB', 'Share of frames within 3 dB of the top of the receiver range (strong, possibly clipped)', 'num']], rows);
    $('mst-sig').querySelectorAll('tr[data-cat]').forEach(tr => tr.addEventListener('click', () => setSigCat(tr.dataset.cat)));
    $('mst-sig-note').textContent = `median ${fmt(all.median, 1)} dBFS`;
    // Automatic range (from 2026-10-28): the byte allows −48 … 0 dBFS, but a receiver
    // reports only what passes its detection threshold (the Radarcape about −26 dBFS),
    // so the axis starts one bin below the weakest bin holding at least SIG_MIN_SHARE
    // of all frames and ends at 0 dBFS — the same range for every class, so the axis
    // does not jump when another class is chosen.
    const nAll = all.hist.reduce((a, b) => a + b, 0) || 1;
    let iw = all.hist.findIndex(v => v >= nAll * SIG_MIN_SHARE);
    if (iw < 0) iw = 0;
    const i0 = Math.max(0, iw - 1);
    const weakDb = sg.lo_db + sg.step_db * iw;
    const below = all.hist.slice(0, i0).reduce((a, b) => a + b, 0);
    const dbs = v => String(v).replace('-', '−');
    $('mst-sig-foot').innerHTML = 'The level is the Beast signal byte of each frame, the receiver\'s peak amplitude of the reply, '
      + `shown as dBFS = 20·log₁₀(byte / 255): 0 dBFS is the top of its range; the weakest replies this receiver reports are about ${dbs(weakDb)} dBFS `
      + '(its detection threshold), and the chart starts just below them. '
      + 'It is not calibrated in dBm, but it is consistent for this receiver, so the shape and its changes are what count: '
      + 'the weak tail is the edge of the coverage (distant aircraft, low-elevation shadows), the strong end nearby aircraft '
      + 'and ground traffic; a strong-end share that grows can mean an overloaded front end. Replies to the ground interrogators '
      + '(DF4/5/20/21, DF11) and ADS-B come from the same transponder, so the classes differ mainly through where the aircraft are when they send.'
      + (below ? ` ${below.toLocaleString('en')} stray frame${below === 1 ? '' : 's'} below ${dbs(sg.lo_db + sg.step_db * i0)} dBFS not shown.` : '')
      + (sg.zero ? ` Frames with no level: ${sg.zero}.` : '')
      + (sg.parser && (sg.parser.skipped || sg.parser.misaligned) ? ` Bursts without levels (parser check): ${(sg.parser.skipped || 0) + (sg.parser.misaligned || 0)}.` : '');
    // chart
    if (typeof Chart === 'undefined') return;
    const c = cats[sigCat] && cats[sigCat].n ? cats[sigCat] : all;
    const lbl = c.hist.slice(i0).map((_, i) => dbs(sg.lo_db + sg.step_db * (i0 + i)));
    const share = h => { const n = h.reduce((a, b) => a + b, 0) || 1; return h.slice(i0).map(v => +(100 * v / n).toFixed(2)); };
    const sets = [{ type: 'bar', label: SIG_NAME[cats[sigCat] && cats[sigCat].n ? sigCat : 'all'], data: share(c.hist), backgroundColor: css('--accent'), borderWidth: 0, barPercentage: 1, categoryPercentage: 0.92 }];
    if (c !== all) sets.push({ type: 'line', label: 'All frames', data: share(all.hist), borderColor: css('--text-3'), borderWidth: 1.2, pointRadius: 0, tension: 0.25 });
    const grid = css('--border'), txt = css('--text-2');
    const cfg = {
      type: 'bar', data: { labels: lbl, datasets: sets },
      options: { animation: false, responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: sets.length > 1, labels: { color: txt, boxWidth: 12, font: { size: 11 } } },
          tooltip: { callbacks: { title: it => `${lbl[it[0].dataIndex]} … ${dbs(sg.lo_db + sg.step_db * (i0 + it[0].dataIndex + 1))} dBFS`,
            label: x => `${x.dataset.label}: ${x.parsed.y} %` } } },
        scales: { x: { title: { display: true, text: 'dBFS', color: txt, font: { size: 10 } }, ticks: { color: txt, maxRotation: 0, autoSkip: true, maxTicksLimit: 13, font: { size: 10 } }, grid: { display: false } },
                  y: { beginAtZero: true, title: { display: true, text: '% of frames', color: txt, font: { size: 10 } }, ticks: { color: txt, font: { size: 10 } }, grid: { color: grid } } } },
    };
    if (sigChart) { sigChart.data = cfg.data; sigChart.options = cfg.options; sigChart.update('none'); }
    else sigChart = new Chart($('mst-sig-chart'), cfg);
  }
  function setSigCat(k) {
    sigCat = k;
    const sel = $('mst-sig-cat'); if (sel) sel.value = k;
    try { localStorage.setItem('ms_statsSig', k); } catch (e) { /* */ }
    if (data) renderSig(data);
  }

  // ── range rings ───────────────────────────────────────────────────────────
  const BAND_NAME = { high: 'FL250 and above', mid: 'FL100–FL245', low: 'below FL100' };
  let polarGeom = null;
  function renderRange(d) {
    const rg = d.range || {}, mx = rg.max || {}, nsec = rg.sectors || 36;
    const cv = $('mst-polar');
    const w = Math.round(cv.getBoundingClientRect().width) || 300;
    const dpr = window.devicePixelRatio || 1;
    cv.width = w * dpr; cv.height = w * dpr;
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, w);
    let far = 0;
    for (const b in mx) for (const x of mx[b]) if (x && x[0] > far) far = x[0];
    const step = far > 260 ? 100 : 50;
    const outer = Math.max(100, Math.ceil(far / step) * step);
    const cx = w / 2, cy = w / 2, R = w / 2 - 18;
    const k = R / outer;
    polarGeom = { cx, cy, R, k, nsec, outer };
    const grid = css('--border'), txt = css('--text-3');
    g.font = '10px system-ui, sans-serif';
    // sectors (high first, the lower bands on top)
    const COL = { high: css('--accent'), mid: css('--green'), low: css('--amber') };
    for (const b of ['high', 'mid', 'low']) {
      const sec = mx[b]; if (!sec) continue;
      g.fillStyle = COL[b];
      for (let i = 0; i < nsec; i++) {
        const x = sec[i]; if (!x) continue;
        const a0 = (i * 360 / nsec - 90) * Math.PI / 180, a1 = ((i + 1) * 360 / nsec - 90) * Math.PI / 180;
        g.globalAlpha = 0.33;
        g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, x[0] * k, a0, a1); g.closePath(); g.fill();
        g.globalAlpha = 0.95;
        g.strokeStyle = COL[b]; g.lineWidth = 1.6;
        g.beginPath(); g.arc(cx, cy, x[0] * k, a0, a1); g.stroke();
      }
    }
    g.globalAlpha = 1;
    // rings and spokes
    g.strokeStyle = grid; g.lineWidth = 1; g.fillStyle = txt;
    for (let r = step; r <= outer; r += step) {
      g.beginPath(); g.arc(cx, cy, r * k, 0, 2 * Math.PI); g.stroke();
      const a = -Math.PI / 4;
      const lx = cx + r * k * Math.cos(a) + 2, ly = cy + r * k * Math.sin(a) - 2;
      g.lineWidth = 3; g.strokeStyle = css('--bg-1'); g.strokeText(`${r}`, lx, ly);
      g.lineWidth = 1; g.strokeStyle = grid; g.fillText(`${r}`, lx, ly);
    }
    for (let deg = 0; deg < 360; deg += 30) {
      const a = (deg - 90) * Math.PI / 180;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + R * Math.cos(a), cy + R * Math.sin(a)); g.stroke();
    }
    g.fillStyle = css('--text-2'); g.font = '600 11px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    [['N', 0], ['E', 90], ['S', 180], ['W', 270]].forEach(([t, deg]) => {
      const a = (deg - 90) * Math.PI / 180;
      g.fillText(t, cx + (R + 9) * Math.cos(a), cy + (R + 9) * Math.sin(a));
    });
    g.textAlign = 'start'; g.textBaseline = 'alphabetic';
    g.fillStyle = css('--text-1'); g.beginPath(); g.arc(cx, cy, 2.5, 0, 2 * Math.PI); g.fill();
    // table
    const rows = (rg.rows || []);
    const tot = rows.reduce((a, r) => a + r.pos, 0);
    const out = EMBED
      ? rows.map(r => `<tr><td class="num">${r.lo}–${r.hi == null ? '' : r.hi}${r.hi == null ? '+' : ''}</td><td class="num">${r.pos.toLocaleString('en')}</td>`
          + `<td class="num">${pct(r.pos, tot)}</td><td class="num">${r.ac}</td><td class="num">${fmt(r.sig_median, 1)}</td></tr>`)
      : rows.map(r => `<tr><td>${r.lo}–${r.hi == null ? '' : r.hi} NM${r.hi == null ? '+' : ''}</td><td class="num">${r.pos.toLocaleString('en')}</td>`
      + `<td class="num">${pct(r.pos, tot)}</td><td>${bar(tot ? r.pos / tot : 0, 'mst-fill-b')}</td><td class="num">${r.ac}</td>`
      + `<td class="num">${fmt(r.sig_median, 1)}</td><td class="num">${fmt(r.sig_p10, 1)}</td></tr>`);
    if (EMBED) table('mst-rng', [['NM', 'Distance from the antenna', 'num'], ['Positions', 'Accepted ADS-B airborne positions', 'num'], ['Share', '', 'num'],
      ['Aircraft', 'Distinct aircraft with a position in the band', 'num'], ['Signal', 'Median signal level of those position messages, dBFS', 'num']], out);
    else table('mst-rng', [['Range', 'Distance from the antenna'], ['Positions', 'Accepted ADS-B airborne positions', 'num'], ['Share', '', 'num'], [''],
      ['Aircraft', 'Distinct aircraft with a position in the band', 'num'], ['Signal', 'Median signal level of those position messages, dBFS', 'num'],
      ['p10', '10 % of them are weaker (dBFS)', 'num']], out);
    const f = rg.farthest;
    $('mst-rng-note').textContent = f ? `farthest ${fmt(f.nm, 0)} NM at ${String(f.brg).padStart(3, '0')}°` : '';
    $('mst-rng-note').title = f ? `${f.icao}${f.alt != null ? ', ' + f.alt.toLocaleString('en') + ' ft' : ''}` : '';
    const leg = ['high', 'mid', 'low'].map(b => `<span class="mst-legend"><i style="background:${COL[b]}"></i>${BAND_NAME[b]}</span>`).join('');
    const site = rg.site || [];
    const xr = d.rx && d.rx.view === 'extra' ? d.rx : null, sdec = xr && xr.site && xr.site.private ? 2 : 3;
    $('mst-rng-foot').innerHTML = leg + '<br>The farthest accepted position in each 10° sector, by altitude band, from the antenna '
      + `(${site.length ? site[0].toFixed(sdec) + '° N ' + site[1].toFixed(sdec) + '° E' + (sdec === 2 ? ', shown to about 1 km' : '') : '—'}${rg.site_alt != null ? ', ' + fmt(rg.site_alt, 0) + ' m' : ''}; `
      + `${xr ? { readsb: 'the position set in the receiver\'s readsb (receiver.json)', radarcape: 'the receiver\'s own GPS position', config: 'lat / lon of its EXTRA_RECEIVERS entry',
                  centre: 'the map centre — the receiver gives no position and its EXTRA_RECEIVERS entry has no lat / lon' }[rg.site_src] || ''
         : { radarcape: 'the Radarcape\'s own GPS position' + (rg.site_cfg ? ', ANTENNA_LAT / ANTENNA_LON as the fallback' : ''),
             config: 'ANTENNA_LAT / ANTENNA_LON in config.py' + (rg.site_rc_why ? ' — the Radarcape\'s GPS position not used: ' + rg.site_rc_why : ''),
             centre: 'the map centre — the Radarcape\'s GPS position not available; ANTENNA_LAT / ANTENNA_LON in config.py would be the fallback' }[rg.site_src] || 'ANTENNA_LAT / ANTENNA_LON in config.py'}); `
      + `rings every ${step} NM. Only positions decoded from our own reception count, and only when they fit the aircraft's previous position, `
      + 'so a single bad decode cannot make a record. The shape shows the horizon (higher aircraft are seen farther) and the shadows of nearby terrain and buildings; '
      + `a sector that shrinks at all levels suggests the antenna or its cable. ${EMBED ? 'Tap' : 'Hover'} a sector for its values.`
      + ` Positions ${(rg.n || 0).toLocaleString('en')} · rejected jumps ${rg.jumps || 0} · beyond ${rg.max_nm || 400} NM ${rg.far_rejected || 0}.`;
  }
  function polarHover(ev) {
    const tip = $('mst-polar-tip');
    if (!data || !polarGeom) return;
    const cv = $('mst-polar'), rect = cv.getBoundingClientRect();
    const x = ev.clientX - rect.left - polarGeom.cx, y = ev.clientY - rect.top - polarGeom.cy;
    const dist = Math.hypot(x, y) / polarGeom.k;
    if (dist > polarGeom.outer * 1.02) { tip.style.display = 'none'; return; }
    const brg = (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360;
    const i = Math.floor(brg / (360 / polarGeom.nsec)) % polarGeom.nsec;
    const mx = (data.range || {}).max || {};
    const lines = ['high', 'mid', 'low'].map(b => {
      const v = mx[b] && mx[b][i];
      return `${BAND_NAME[b]}: ${v ? `<b>${fmt(v[0], 0)} NM</b> (${esc(v[2])}${v[1] != null ? ', ' + v[1].toLocaleString('en') + ' ft' : ''})` : '—'}`;
    });
    const s0 = i * 360 / polarGeom.nsec;
    tip.innerHTML = `<b>${String(s0).padStart(3, '0')}–${String(s0 + 360 / polarGeom.nsec).padStart(3, '0')}°</b> · cursor ${fmt(dist, 0)} NM<br>` + lines.join('<br>');
    tip.style.display = 'block';
    const wrap = cv.parentElement.getBoundingClientRect();
    let left = ev.clientX - wrap.left + 12, top = ev.clientY - wrap.top + 12;
    if (left + tip.offsetWidth > wrap.width - 4) left = ev.clientX - wrap.left - tip.offsetWidth - 12;
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
  }

  // ── system health ─────────────────────────────────────────────────────────
  const ST_NAME = { ok: 'Healthy', warn: 'Degraded', err: 'Fault', off: 'Off' };
  const dot = st => `<i class="mst-hl-dot st-${st}"></i>`;
  const forDur = s => s < 90 ? `${Math.round(s)} s` : s < 5400 ? `${Math.round(s / 60)} min` : s < 172800 ? `${(s / 3600).toFixed(1)} h` : `${Math.round(s / 86400)} d`;
  function renderHealth(h) {
    if (!h) return;
    if (EMBED) { if ($('mst-hl-panel')) renderHealthPanel(); return; }   // the phone: the panel inline
    $('mst-hl-dots').innerHTML = h.items.map(i => `<span class="mst-hl" title="${esc(i.label + ' — ' + ST_NAME[i.state] + ': ' + i.text)}">${dot(i.state)}${esc(i.label)}</span>`).join('');
    const c = h.counts, act = h.items.length - c.off;
    const txt = h.overall === 'err' ? `${c.err} fault${c.err > 1 ? 's' : ''}`
      : h.overall === 'warn' ? `${c.warn} warning${c.warn > 1 ? 's' : ''}` : `Healthy ${c.ok}/${act}`;
    $('mst-hl-chip').innerHTML = `${dot(h.overall)}<span>${esc(txt)}</span>`;
    const bad = h.items.filter(i => i.state === 'err' || i.state === 'warn');
    $('mst-health').title = 'System health — ' + (bad.length ? bad.map(i => `${i.label}: ${i.text}`).join(' · ') : 'all parts working') + ' (click for details)';
    if (!$('mst-hl-panel').hidden) renderHealthPanel();
  }
  function renderHealthPanel() {
    const h = health, p = $('mst-hl-panel');
    if (!h) { p.innerHTML = '<div class="mst-hl-foot">Loading…</div>'; return; }
    const rows = h.items.map(i => `<tr><td>${dot(i.state)}</td><td class="mst-hl-name" title="${esc(i.title)}">${esc(i.label)}</td>`
      + `<td>${esc(i.text)}${i.detail && i.detail.length ? `<span class="mst-hl-det">${esc(i.detail.join(' · '))}</span>` : ''}</td>`
      + `<td class="mst-hl-since" title="In this state since ${hhmm(i.since)} UTC">${ST_NAME[i.state]}<br>${forDur(h.now - i.since)}</td></tr>`).join('');
    const ch = h.changes.length ? h.changes.slice(0, 12).map(x => `<div class="mst-hl-ch"><span>${hhmm(x.ts)}</span>${dot(x.from)}→${dot(x.to)}<b>${esc(x.label)}</b><span>${esc(x.text)}</span></div>`).join('')
      : `<div class="mst-hl-ch">No changes since the server started (${hhmm(h.started)} UTC).</div>`;
    p.innerHTML = `<div class="mst-hl-head">${dot(h.overall)} System health <small>· checked ${hhmm(h.now)} UTC · server running ${forDur(h.now - h.started)}</small>`
      + `<button class="mst-hl-x" title="Close" aria-label="Close">×</button></div>`
      + `<table><tbody>${rows}</tbody></table>`
      + `<div class="mst-hl-sub">Recent changes</div>${ch}`
      + '<div class="mst-hl-foot">Green: working normally · amber: working but late, retrying or on a fallback (e.g. the stored calibration when there is no new model data) · '
      + 'red: stopped, failing or out of date · grey ring: switched off in config.py, or an optional file not installed. MEPS and the registration database (Reg. DB) are optional, so they are never red. '
      + 'Checked every 10 s while the page is open and every minute in the background; the details of errors are in the server log.</div>';
    if (EMBED) { const x = p.querySelector('.mst-hl-x'); if (x) x.remove(); return; }
    p.querySelector('.mst-hl-x').addEventListener('click', ev => { ev.stopPropagation(); toggleHealth(false); });
  }
  function toggleHealth(open) {
    const p = $('mst-hl-panel');
    p.hidden = !(open ?? p.hidden);
    $('mst-health').setAttribute('aria-expanded', String(!p.hidden));
    if (!p.hidden) renderHealthPanel();
  }
  async function pollHealth() {
    try {
      const r = await fetch('/api/health');
      if (!r.ok) return;
      health = await r.json();
      renderHealth(health);
    } catch (e) { /* next poll */ }
  }

  // ── chart ─────────────────────────────────────────────────────────────────
  function chartData(d) {
    // 7 d: the 10-min means of the stored minutes (same units as the 24 h)
    const tr = range === '7d' && d.trend_week ? d.trend_week : d.trend;
    const keys = tr.keys, rows = tr.rows;
    const col = k => keys.indexOf(k);
    const sel = range === '1h' ? rows.slice(-60) : rows;
    const dm = t => { const x = new Date(t * 1000); return `${x.getUTCDate()}.${x.getUTCMonth() + 1}. `; };
    const lbl = range === '7d' ? r => dm(r[0]) + hhmm(r[0]) : r => hhmm(r[0]);
    const per = k => sel.map(r => r[col(k)] == null ? null : +(r[col(k)] / 60).toFixed(2));
    const per2 = (a, b) => sel.map(r => r[col(a)] == null ? null : +((r[col(a)] + r[col(b)]) / 60).toFixed(2));
    const raw = k => sel.map(r => r[col(k)]);
    const C = [css('--accent'), css('--green'), css('--amber'), css('--purple') || '#8b5cf6', css('--red')];
    if (series === 'rate' && range === '1h') {
      const ten = d.ten.slice(-360);
      return { labels: ten.map(t => hhmm(t[0])), sets: [['Messages/s', ten.map(t => t[1] == null ? null : t[1] / 10), C[0]]], unit: '/s' };
    }
    const L = sel.map(lbl);
    switch (series) {
      case 'formats': return { labels: L, unit: '/s', sets: [
        ['DF4/5', per2('df4', 'df5'), C[0]], ['DF11', per('df11'), C[3]],
        ['DF17', per('df17'), C[1]], ['DF20/21', per2('df20', 'df21'), C[2]]] };
      case 'regs': return { labels: L, unit: '/s', sets: [['BDS 5,0', per('bds50'), C[0]], ['BDS 6,0', per('bds60'), C[1]],
        ['BDS 4,0', per('bds40'), C[2]], ['BDS 2,0', per('bds20'), C[3]]] };
      case 'aircraft': return { labels: L, unit: '', sets: [['Aircraft', raw('ac'), C[0]], ['EHS aircraft', raw('ehs'), C[1]]] };
      case 'cad': return { labels: L, unit: 's', sets: [['Final', raw('cad50_final'), C[4]], ['Terminal', raw('cad50_term'), C[2]],
        ['En route', raw('cad50_enr'), C[0]]] };
      case 'iid': return { labels: L, unit: '', sets: [['Interrogator codes heard', raw('iid_n'), C[3]]] };
      default: return { labels: L, unit: '/s', sets: [['Messages/s', per('msgs'), C[0]]] };
    }
  }

  // ── Data transfer (collector/traffic.py, /api/traffic; from 2026-10-27) ──
  const fmtB = (b, d) => {
    if (b == null) return '—';
    const u = [['GB', 1e9], ['MB', 1e6], ['kB', 1e3]];
    for (const [n, f] of u) if (Math.abs(b) >= f) return (b / f).toFixed(d != null ? d : (b / f >= 100 ? 0 : b / f >= 10 ? 1 : 2)) + ' ' + n;
    return Math.round(b) + ' B';
  };
  const fmtRateB = v => v == null ? '—' : v >= 1e6 ? (v / 1e6).toFixed(2) + ' MB/s' : (v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + ' kB/s';
  // the summary table above the chart: one row per period
  function trRow(name, x, perSec, title) {
    const n = v => perSec ? fmtRateB(v) : fmtB(v);
    if (!x || (!perSec && !x.hours)) return `<tr><th>${esc(name)}</th><td colspan="4" class="mst-tr-none">no data yet</td></tr>`;
    const tip = `Beast stream ${n(x.beast)} · aircraft list ${n(x.json)} · receiver status ${n(x.status)}`
      + (x.beast2 || x.status2 ? ` · other receivers ${n((x.beast2 || 0) + (x.status2 || 0))}` : '');
    const net = trData.iface_ok;
    return `<tr${title ? ` title="${esc(title)}"` : ''}><th>${esc(name)}</th>` +
      `<td title="${esc(tip)}">${n(x.app_in)}</td><td>${n(x.web)}</td>` +
      `<td>${net ? n(x.rx) : '—'}</td><td>${net ? n(x.tx) : '—'}</td></tr>`;
  }
  function renderTrafficSum() {
    const el = $('mst-tr-sum');
    if (!trData) { el.innerHTML = ''; return; }
    const t = trData;
    const rows = [
      trRow('Now (per second)', t.rate && t.rate.app_in != null ? t.rate : null, true, 'The last full minute'),
      trRow('Today (UTC)', t.today), trRow('Yesterday', t.yesterday), trRow('Last 7 days', t.last7),
      trRow(`${t.month_label}`, t.month, false, `The month so far (UTC; counted ${t.month_counted_h} h)`),
      t.month_projection ? trRow('≈ whole month', Object.assign({ hours: 1 }, t.month_projection), false,
        `${t.month_label} at the rate of the ${t.month_counted_h} h counted so far, scaled to the whole month`) : '',
    ].join('');
    el.innerHTML = `<table class="mst-table mst-tr-table"><thead><tr><th></th>` +
      `<th title="The Beast stream, the aircraft list and the status page received from the receiver (hover a value for the parts)">From receiver</th>` +
      `<th title="The web pages and data sent to the users (bodies and headers; the Live Map's live stream included)">Served to users</th>` +
      `<th title="Everything the network interface${t.iface ? ' (' + esc(t.iface) + ')' : ''} received: also the encryption overhead, HTTPS, model / sounding / METAR downloads and system updates">Interface ↓</th>` +
      `<th title="Everything the network interface sent">Interface ↑</th></tr></thead><tbody>${rows}</tbody></table>`;
  }
  function trChartData() {
    const t = trData, keys = ['t'].concat(t.kinds), col = k => keys.indexOf(k);
    const bins = t.bins || [];
    const dm = x => `${x.getUTCDate()}.${x.getUTCMonth() + 1}.`;
    const lbl = t.bin_sec === 86400 ? b => dm(new Date(b[0] * 1000))
      : t.bin_sec === 3600 && range === '7d' ? b => dm(new Date(b[0] * 1000)) + ' ' + hhmm(b[0]) : b => hhmm(b[0]);
    const C = [css('--accent'), css('--green'), css('--purple') || '#8b5cf6', css('--amber'), css('--red')];
    const v = k => bins.map(b => b[col(k)]);
    const sets = trView === 'net'
      ? [['Received (interface)', v('rx'), C[0], 'in'], ['Sent (interface)', v('tx'), C[3], 'out']]
      : [['Beast stream', v('beast'), C[0], 'in'], ['Aircraft list', v('json'), C[1], 'in'],
         ['Receiver status', v('status'), C[2], 'in'], ['Web pages served', v('web'), C[3], 'out']];
    // the other receivers' Beast streams and status files (from 2026-11-02), when there are any
    if (trView !== 'net' && t.kinds.includes('beast2')) {
      const o = bins.map(b => { const a = b[col('beast2')], c = b[col('status2')]; return a == null && c == null ? null : (a || 0) + (c || 0); });
      if (o.some(x => x)) sets.splice(3, 0, ['Other receivers', o, css('--red') || '#dc2626', 'in']);
    }
    let max = 0;
    bins.forEach((b, i) => { const s = { in: 0, out: 0 }; sets.forEach(x => { s[x[3]] += x[1][i] || 0; }); max = Math.max(max, s.in, s.out); });
    const [unit, f] = max >= 2e9 ? ['GB', 1e9] : max >= 2e6 ? ['MB', 1e6] : ['kB', 1e3];
    const per = t.bin_sec === 60 ? 'minute' : t.bin_sec === 3600 ? 'hour' : 'day';
    return { labels: bins.map(lbl), unit, per, binSec: t.bin_sec,
             sets: sets.map(([l, vals, c, st]) => [l, vals.map(x => x == null ? null : +(x / f).toFixed(3)), c, st]) };
  }
  function renderTrafficChart() {
    if (typeof Chart === 'undefined' || !trData) return;
    const cd = trChartData();
    const grid = css('--border'), txt = css('--text-2');
    const cfg = {
      type: 'bar',
      data: { labels: cd.labels, datasets: cd.sets.map(([label, vals, color, stack]) => ({
        label, data: vals, backgroundColor: color, borderWidth: 0, stack, barPercentage: 0.95, categoryPercentage: 0.9 })) },
      options: {
        animation: false, responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: true, labels: { color: txt, boxWidth: 12, font: { size: 11 } } },
                   tooltip: { callbacks: {
                     label: c => c.parsed.y == null ? `${c.dataset.label}: —`
                       : `${c.dataset.label}: ${c.parsed.y} ${cd.unit} (${fmtRateB(c.parsed.y * (cd.unit === 'GB' ? 1e9 : cd.unit === 'MB' ? 1e6 : 1e3) / cd.binSec)})` } } },
        scales: { x: { stacked: true, ticks: { color: txt, maxTicksLimit: 8, maxRotation: 0, font: { size: 10 } }, grid: { color: grid } },
                  y: { stacked: true, beginAtZero: true, title: { display: true, text: `${cd.unit} per ${cd.per}`, color: txt, font: { size: 10 } },
                       ticks: { color: txt, font: { size: 10 } }, grid: { color: grid } } },
      },
    };
    if (chart && chartType === 'bar') { chart.data = cfg.data; chart.options = cfg.options; chart.update('none'); }
    else { if (chart) chart.destroy(); chart = new Chart($('mst-chart'), cfg); chartType = 'bar'; }
  }
  function setTab(t) {
    tab = t;
    document.querySelectorAll('#mst-chart-tabs .mst-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    const tr = tab === 'traffic';
    document.querySelectorAll('#mst-chart-range .mst-tr-only').forEach(b => { b.hidden = !tr; });
    $('mst-tr-view').hidden = !tr;
    $('mst-chart-series').hidden = tr;
    $('mst-tr-sum').hidden = !tr;
    if (!tr && range === '30d') {
      range = '7d';
      document.querySelectorAll('#mst-chart-range .gps-range-btn').forEach(x => x.classList.toggle('active', x.dataset.range === range));
    }
  }

  function renderChart(d) {
    if (typeof Chart === 'undefined') return;
    if (tab === 'traffic') { renderTrafficSum(); renderTrafficChart(); return; }
    const cd = chartData(d);
    const grid = css('--border'), txt = css('--text-2');
    const cfg = {
      type: 'line',
      data: { labels: cd.labels, datasets: cd.sets.map(([label, vals, color]) => ({
        label, data: vals, borderColor: color, backgroundColor: color, borderWidth: 1.5, pointRadius: 0, spanGaps: false, tension: 0.2 })) },
      options: {
        animation: false, responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: cd.sets.length > 1, labels: { color: txt, boxWidth: 12, font: { size: 11 } } },
                   tooltip: { callbacks: { label: c => `${c.dataset.label}: ${c.parsed.y == null ? '—' : c.parsed.y}${cd.unit ? ' ' + cd.unit : ''}` } } },
        scales: { x: { ticks: { color: txt, maxTicksLimit: 8, maxRotation: 0, font: { size: 10 } }, grid: { color: grid } },
                  y: { beginAtZero: true, ticks: { color: txt, font: { size: 10 } }, grid: { color: grid } } },
      },
    };
    if (chart && chartType === 'line') { chart.data = cfg.data; chart.options = cfg.options; chart.update('none'); }
    else { if (chart) chart.destroy(); chart = new Chart($('mst-chart'), cfg); chartType = 'line'; }
  }

  // ── polling ───────────────────────────────────────────────────────────────
  // ── Aircraft as sensors (from 2026-11-10, /api/sensors → collector/heading_cal.py sensors) ──
  // One row per aircraft type, one dot per calibrated airframe (no identities),
  // the type's median as a line; the quantity is chosen in the panel's header.
  let sens = null, sensQ = 'off', sensAt = 0, sensGeo = null;
  try { sensQ = localStorage.getItem('ms_statsSensQ') || 'off'; } catch (e) { /* */ }
  const SENS = {
    off: { name: 'Heading offset', unit: '°', idx: 1, lo: -3, hi: 5, zero: true },
    amp: { name: 'Direction-dependent heading error', unit: '°', idx: 2, lo: 0, hi: 2.5 },
    fsd: { name: 'Flight-to-flight spread', unit: '°', idx: 4, lo: 0, hi: 2.5 },
    rms: { name: 'Wind difference from the others', unit: ' kt', idx: 6, lo: 2, hi: 14 },
  };
  const SENS_TP = /^(AT[4-7]|DH8|SF34|SB20|PC12|C208|B190|JS[34]|E120|L410|F50|D328$|BE[0-9]|PA|C[12][0-9][0-9]$|DA[46])/;   // propeller types: amber
  async function pollSensors(force) {
    if (!$('mst-sens-panel')) return;
    if (!force && Date.now() - sensAt < 300000) return;
    sensAt = Date.now();
    try { sens = await fetch('/api/sensors').then(r => r.json()); } catch (e) { return; }
    renderSensors();
  }
  function renderSensors() {
    const cv = $('mst-sens-chart');
    if (!cv || !sens) return;
    const Q = SENS[sensQ] || SENS.off;
    // the 10 most common types and, below them, the propeller types (at least 2 airframes) — they sense their heading magnetically
    const allT = (sens.types || []).filter(t => t.type !== '?');
    const jets = allT.filter(t => !SENS_TP.test(t.type) && t.airframes >= 3).slice(0, 10);
    const types = jets.concat(allT.filter(t => SENS_TP.test(t.type) && t.airframes >= 2).slice(0, 8));
    const note = $('mst-sens-note');
    const nAf = (sens.airframes || []).filter(a => a[9] === 'A').length, nX = (sens.airframes || []).filter(a => a[9] === 'X').length;
    const nQ = (sens.airframes || []).filter(a => a[Q.idx] != null).length;
    if (note) note.textContent = sens.mode === 'off' ? 'heading calibration is off' : `${nAf} calibrated airframes` + (nX ? ` · ${nX} left out` : '') + (sensQ !== 'off' ? ` · ${nQ} with a value` : '');
    if (cv.parentElement.clientWidth < 120) return;                  // the section is hidden (the phone view)
    const W = cv.parentElement.clientWidth - 12, rh = 17, mt = 20, mb = 6, ml = 46, mr = 12, H = mt + mb + Math.max(1, types.length) * rh;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.height = H + 'px';
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const ink = css('--text-1') || '#e2e8f0', ink2 = css('--text-3') || '#94a3b8', grid = css('--border') || '#243447';
    const X = v => ml + (Math.max(Q.lo, Math.min(Q.hi, v)) - Q.lo) / (Q.hi - Q.lo) * (W - ml - mr);
    g.font = '10px system-ui'; g.textAlign = 'center';
    const step = (Q.hi - Q.lo) > 6 ? 2 : (Q.hi - Q.lo) > 3 ? 1 : 0.5;
    for (let v = Math.ceil(Q.lo / step) * step; v <= Q.hi + 1e-9; v += step) {
      g.strokeStyle = grid; g.globalAlpha = Q.zero && Math.abs(v) < 1e-9 ? 1 : 0.5; g.beginPath(); g.moveTo(X(v), mt - 3); g.lineTo(X(v), H - mb); g.stroke(); g.globalAlpha = 1;
      g.fillStyle = ink2; g.fillText((Q.zero && v > 0 ? '+' : '') + (step < 1 ? v.toFixed(1) : v) + (v + step > Q.hi + 1e-9 ? Q.unit : ''), X(v), 11);
    }
    sensGeo = { pts: [], Q };
    if (!types.length) { g.fillStyle = ink2; g.textAlign = 'left'; g.fillText('No calibrated airframes yet', ml, mt + 12); }
    const key = sensQ;
    types.forEach((t, r) => {
      const y = mt + r * rh + rh / 2, tp = SENS_TP.test(t.type), col = tp ? '#f59e0b' : '#38bdf8';
      g.fillStyle = ink; g.textAlign = 'right'; g.font = '11px system-ui'; g.fillText(t.type, ml - 8, y + 4);
      const afs = (sens.airframes || []).filter(a => a[0] === t.type && a[9] === 'A' && a[Q.idx] != null);
      g.fillStyle = col; g.globalAlpha = afs.length > 40 ? 0.45 : 0.7;
      afs.forEach((a, k) => {
        const yy = y + (((k * 7919) % 9) - 4) * 0.9;                 // a little vertical scatter so that dots do not hide each other
        g.beginPath(); g.arc(X(a[Q.idx]), yy, 2.4, 0, 2 * Math.PI); g.fill();
        sensGeo.pts.push({ x: X(a[Q.idx]), y: yy, a });
      });
      g.globalAlpha = 1;
      const m = t[key] && t[key].med;
      if (m != null) { g.strokeStyle = ink; g.lineWidth = 2; g.beginPath(); g.moveTo(X(m), y - 7); g.lineTo(X(m), y + 7); g.stroke(); g.lineWidth = 1; }
    });
    // table: the types with their medians
    const f = (o, d = 2, sign = false) => o && o.med != null ? (sign && o.med >= 0 ? '+' : '') + o.med.toFixed(d) : '—';
    const rng = o => o && o.n >= 3 && o.p10 != null ? `${o.p10.toFixed(1)} … ${o.p90.toFixed(1)}` : '—';
    const gated = sens.gated || {}, showGate = sens.gated !== null;       // the GNSS gate counts: Full view only
    const rows = types.map(t => `<tr><td><b>${esc(t.type)}</b></td><td class="num">${t.airframes}</td><td class="num">${f(t.off, 2, true)}</td>` +
      `<td class="num mst-dim2">${rng(t.off)}</td><td class="num" title="${t.amp ? t.amp.n : 0} airframes with a value">${f(t.amp)}</td><td class="num" title="${t.fsd ? t.fsd.n : 0} airframes with a value">${f(t.fsd)}</td><td class="num">${f(t.rms, 1)}</td>` +
      (showGate ? `<td class="num">${gated[t.type] ? gated[t.type] : ''}</td>` : '') + '</tr>');
    const extra = Object.keys(gated).filter(k => !types.some(t => t.type === k));
    for (const k of extra) rows.push(`<tr><td><b>${esc(k)}</b></td><td class="num">—</td><td colspan="5"></td><td class="num">${gated[k]}</td></tr>`);
    table('mst-sens', [['Type'], ['Airframes', 'Calibrated airframes of the type (at least 3 for a row)', 'num'], ['Offset °', 'Median heading offset', 'num'],
      ['10–90 %', 'Range of the offsets of the type\'s airframes', 'num'], ['Direction °', 'Median size of the direction-dependent heading error', 'num'],
      ['Flight ±°', 'Median flight-to-flight spread of the offset', 'num'], ['Wind kt', 'Median vector difference from the other aircraft, after the heading correction', 'num'],
      ].concat(showGate ? [['GNSS gate', 'Winds withheld by the GNSS gate since the server started', 'num']] : []), rows);
  }
  function sensHover(ev) {
    const tip = $('mst-sens-tip'), cv = $('mst-sens-chart');
    if (!sensGeo || !tip) return;
    const r = cv.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
    let best = null, bd = 8;
    for (const p of sensGeo.pts) { const d = Math.hypot(p.x - mx, p.y - my); if (d < bd) { bd = d; best = p; } }
    if (!best) { tip.style.display = 'none'; return; }
    const a = best.a, v = (x, d = 2, u = '°') => x == null ? '—' : x.toFixed(d) + u;
    tip.innerHTML = `<b>${esc(a[0])}</b> · one airframe<br>heading offset ${a[1] >= 0 ? '+' : ''}${a[1].toFixed(2)}°` +
      `<br>direction-dependent ${v(a[2])}${a[3] != null ? ` (largest on heading ${String(a[3]).padStart(3, '0')}°)` : ''}` +
      `<br>flight-to-flight ±${v(a[4])}<br>wind difference ${v(a[6], 1, ' kt')} (raw ${v(a[5], 1, ' kt')}${a[7] != null ? `, with the direction term ${a[7].toFixed(1)} kt` : ''})` +
      `<br><span style="opacity:.7">${a[8]} samples since 10 Nov 2026 or the last restart of its sums</span>`;
    tip.style.display = '';
    tip.style.left = Math.max(2, Math.min(cv.parentElement.clientWidth - tip.offsetWidth - 4, mx + 12)) + 'px';
    tip.style.top = (my + 14) + 'px';
  }
  (function () {
    const sel = $('mst-sens-q'), cv = $('mst-sens-chart');
    if (!sel || !cv) return;
    if (!SENS[sensQ]) sensQ = 'off';
    sel.value = sensQ;
    sel.addEventListener('change', () => { sensQ = sel.value; try { localStorage.setItem('ms_statsSensQ', sensQ); } catch (e) { /* */ } renderSensors(); });
    cv.addEventListener('mousemove', sensHover);
    cv.addEventListener('pointerdown', sensHover);                   // a tap on a phone
    cv.addEventListener('mouseleave', () => { $('mst-sens-tip').style.display = 'none'; });
    window.addEventListener('resize', () => { if (sens) renderSensors(); });
  })();

  // ── Radio horizon (from 2026-11-20, collector/radio_horizon.py) ───────────────
  // How far low aircraft are heard as a share of the standard radio horizon, by the hour:
  // the level now, the last 7 days as a line with the horizon and the ducting limit, and the
  // hours with a surface inversion at the airport marked along the bottom.  On the merged
  // All receivers view one line per receiver the user may see.
  let hzChart = null, hzKey = '';
  const hzS = { rows: [], lim: { ext: 1.0, duct: 1.2 }, txt: '#94a3b8', N: 168, usual: null };      // what the chart's own drawing reads
  const hzMarks = { id: 'hzMarks', afterDatasetsDraw(ch) {
    const { ctx, chartArea: a, scales: { x, y } } = ch, { rows, lim, txt, N, usual } = hzS;
    ctx.save(); ctx.font = '10px sans-serif'; ctx.fillStyle = txt; ctx.strokeStyle = txt; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
    for (const [v, name] of [[lim.ext, 'radio horizon'], [lim.duct, 'ducting']]) {
      const py = y.getPixelForValue(v);
      if (py < a.top || py > a.bottom) continue;
      ctx.beginPath(); ctx.moveTo(a.left, py); ctx.lineTo(a.right, py); ctx.stroke(); ctx.fillText(name, a.left + 4, py - 3);
    }
    if (usual != null) {                                   // the receiver's usual reach: dotted
      const py = y.getPixelForValue(usual);
      ctx.setLineDash([1, 3]); ctx.beginPath(); ctx.moveTo(a.left, py); ctx.lineTo(a.right, py); ctx.stroke(); ctx.fillText('usual', a.left + 4, py + 11);
    }
    ctx.setLineDash([]);
    // hours with a surface inversion at the airport: marks along the bottom, the stronger the more opaque
    const w = Math.max(1.5, (a.right - a.left) / N);
    rows.forEach((r, i) => { if (r && r[7] != null && r[7] >= 0.5) { ctx.globalAlpha = Math.min(1, 0.25 + r[7] / 6); ctx.fillRect(x.getPixelForValue(i) - w / 2, a.bottom - 5, w, 5); } });
    ctx.restore();
  } };
  const HZ_FAR = f => f ? `${fmt(f[1], 0)} NM at ${f[2].toLocaleString('en')} ft, bearing ${String(f[3]).padStart(3, '0')}°` +
    (f[4] > 0 ? `, ${fmt(f[4], 0)} NM beyond the horizon` : '') : '';
  const hzChip = (lv, names) => lv == null ? '<span class="mst-hz-lvl">no level</span>' : `<span class="mst-hz-lvl l${lv}">${names[lv] || ''}</span>`;
  function renderHorizon(d) {
    const pn = $('mst-hz-panel');
    if (!pn) return;
    const h = d.horizon;
    if (!h) { pn.style.display = 'none'; return; }
    pn.style.display = '';
    const names = h.levels || ['Normal', 'Extended', 'Ducting'], lim = h.limits || { low: 0.8, ext: 1.0, duct: 1.2, confirm: 3, min_ft: 1500, max_ft: 10000 };
    const about = `For each aircraft between ${lim.min_ft.toLocaleString('en')} and ${lim.max_ft.toLocaleString('en')} ft with a good position, the range is set against the standard radio horizon for its height, ` +
      `1.23 × (√aircraft height + √antenna height) NM with the heights in feet. An aircraft counts with its ${lim.confirm === 3 ? 'third' : lim.confirm + 'th'} largest value of the hour, ` +
      `and the hour's reach is the second largest of the aircraft, so that one wrong position cannot set it. <b>${names[1]}</b>: two aircraft heard beyond the horizon. ` +
      `<b>${names[2]}</b>: two aircraft more than ${Math.round((lim.duct - 1) * 100)} % beyond it — the signal is bent along the ground, usually under an inversion (radio amateurs know it as a tropo opening). ` +
      'The limits are provisional. On an ordinary day the reach is far below 1, because terrain, trees and buildings hide low aircraft far away and most distant traffic flies high; the dotted line is this receiver\'s usual reach (the middle one of the last 7 days\' hours), so an unusual hour stands out before it reaches a limit.';
    const cw = $('mst-hz-chart-wrap'), tb = $('mst-hz-rx');
    if (h.merged) {
      cw.style.display = 'none';
      const b = h.best;
      $('mst-hz-note').innerHTML = b ? hzChip(b.level, names) : '';
      $('mst-hz-now').innerHTML = b ? `Highest level of the receivers this hour${b.q != null ? ': reach ' + fmt(b.q, 2) + ' of the radio horizon' : ''}.`
                                    : '<span class="mst-hz-dim">No level yet this hour: fewer than two low aircraft at a distance at any receiver.</span>';
      const rows = (h.receivers || []).map(r => {
        const c = r.now || {};
        return `<tr><td>${r.id}</td><td>${hzChip(c.level, names)}</td><td class="num">${c.q != null ? fmt(c.q, 2) : '—'}</td><td class="num">${c.n_low != null ? c.n_low : '—'}</td>` +
               `<td class="mst-dim2">${c.far ? HZ_FAR(c.far) : ''}</td></tr>`;
      });
      tb.parentElement.style.display = rows.length ? '' : 'none';
      if (rows.length) table('mst-hz-rx', [['Receiver'], ['Level'], ['Reach', 'The reach confirmed by two aircraft, as a share of the radio horizon', 'num'],
        ['Aircraft', 'Low aircraft heard from 0.8 of the horizon this hour', 'num'], ['Farthest']], rows);
      $('mst-hz-foot').innerHTML = about + ' Choose a receiver above for its last 7 days.';
      return;
    }
    tb.parentElement.style.display = 'none';
    cw.style.display = '';
    const c = h.now, hrs = h.hours || [];
    $('mst-hz-note').innerHTML = c ? hzChip(c.level, names) : '';
    $('mst-hz-now').innerHTML = !c ? '<span class="mst-hz-dim">No low aircraft with a good position heard yet this hour.</span>'
      : (c.q != null ? `This hour: reach <b>${fmt(c.q, 2)}</b> of the radio horizon, confirmed by two aircraft` + (h.usual != null ? ` (usual ${fmt(h.usual, 2)})` : '')
                     : '<span class="mst-hz-dim">No level yet this hour: fewer than two low aircraft at a distance</span>') +
        ` · ${c.n_low} aircraft from ${lim.low} of the horizon` + (c.n_ext ? `, ${c.n_ext} beyond it` : '') +
        (c.far ? `<br><span class="mst-hz-dim">Farthest: ${HZ_FAR(c.far)}</span>` : '') +
        (c.inv != null ? `<br><span class="mst-hz-dim">Surface inversion at the airport this hour: +${fmt(c.inv, 1)} K</span>` : '');
    // the hourly axis of the last 7 days, the open hour last
    const H0 = Math.floor(d.now / 3600) * 3600, N = 168, by = new Map(hrs.map(x => [x[0], x]));
    if (c && c.ts != null) by.set(c.ts, [c.ts, c.q, c.level, c.n_low, c.n_ext, c.n_duct, c.far, c.inv]);
    const ts = Array.from({ length: N }, (_, i) => H0 - (N - 1 - i) * 3600);
    const rows = ts.map(t => by.get(t) || null);
    const pad2 = n => String(n).padStart(2, '0');
    const lab = t => { const x = new Date(t * 1000); return `${x.getUTCDate()}.${x.getUTCMonth() + 1}. ${pad2(x.getUTCHours())}`; };
    if (typeof Chart === 'undefined') { cw.style.display = 'none'; }
    else {
      const txt = css('--text-2'), grid = css('--border'), acc = css('--accent');
      Object.assign(hzS, { rows, lim, txt, N, usual: h.usual != null ? h.usual : null });
      const cfg = { type: 'line', plugins: [hzMarks],
        data: { labels: ts.map(lab), datasets: [{ label: 'reach', data: rows.map(r => r && r[1] != null ? r[1] : null), borderColor: acc, backgroundColor: acc, borderWidth: 2, pointRadius: 0, stepped: 'middle', spanGaps: false }] },
        options: { animation: false, responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
          plugins: { legend: { display: false }, tooltip: { callbacks: {
            title: it => lab(ts[it[0].dataIndex]) + ' UTC',
            label: it => { const r = rows[it.dataIndex]; if (!r) return 'no low aircraft at a distance';
              return [r[1] != null ? `reach ${fmt(r[1], 2)} of the horizon — ${names[r[2]] || ''}` : 'no level (fewer than two aircraft)',
                      `${r[3]} aircraft from ${lim.low}` + (r[4] ? `, ${r[4]} beyond the horizon` : ''),
                      ...(r[6] ? ['farthest ' + HZ_FAR(r[6])] : []), ...(r[7] != null ? [`surface inversion +${fmt(r[7], 1)} K`] : [])]; } } } },
          scales: { x: { ticks: { color: txt, maxTicksLimit: EMBED ? 4 : 8, maxRotation: 0, font: { size: 10 } }, grid: { display: false } },
                    y: { min: 0, suggestedMax: 1.3, ticks: { color: txt, font: { size: 10 }, stepSize: 0.2 }, grid: { color: grid },
                         title: { display: true, text: 'share of the radio horizon', color: txt, font: { size: 10 } } } } } };
      const key = (d.rx && d.rx.id || '') + '|' + document.documentElement.dataset.theme;
      if (hzChart && hzKey === key) { hzChart.data = cfg.data; hzChart.options = cfg.options; hzChart.update('none'); }
      else { if (hzChart) hzChart.destroy(); hzChart = new Chart($('mst-hz-chart'), cfg); hzKey = key; }
    }
    const nlev = [0, 0, 0]; let nh = 0;
    rows.forEach(r => { if (r && r[2] != null) { nlev[r[2]]++; nh++; } });
    $('mst-hz-foot').innerHTML = (nh ? `Last 7 days: ${nh} hours with a level — ${nlev[1]} ${names[1].toLowerCase()}, ${nlev[2]} ${names[2].toLowerCase()}. ` : 'The 7-day line fills as the hours close. ') +
      'The line is the reach by the hour (UTC); the marks along the bottom are hours with a surface inversion at the airport, found from the aircraft temperatures (the stronger, the darker).<br>' + about;
  }

  function renderAll() {
    if (!data) return;
    const parts = [renderRx, renderBar, renderDf, renderBds, renderTc, renderCad, renderIid, renderRc, renderSig, renderRange, renderHorizon, renderMeteo, renderChart];
    for (const f of parts) { try { f(data); } catch (e) { console.error('stats', f.name, e); } }
    fitIid();
  }
  // The Interrogators panel (middle column) ends level with the Meteo yield
  // panel (left column) when the two columns stand side by side; the rest of
  // its table and notes scroll inside it.  Stacked (one column): full height.
  function fitIid() {
    const sc = $('mst-iid-scroll'), ip = $('mst-iid-panel'), mp = $('mst-meteo-panel');
    if (!sc || !ip || !mp) return;
    const top = sc.scrollTop;
    sc.style.maxHeight = '';
    const ic = ip.parentElement, mc = mp.parentElement;
    if (ic === mc || ic.offsetLeft === mc.offsetLeft || Math.abs(ic.offsetTop - mc.offsetTop) > 2) return;
    const target = mp.getBoundingClientRect().bottom;
    if (ip.getBoundingClientRect().bottom <= target + 1) return;           // fits as it is
    const room = target - sc.getBoundingClientRect().top - 1;              // 1 px: the panel's bottom border
    sc.style.maxHeight = Math.max(160, Math.floor(room)) + 'px';
    sc.scrollTop = top;
  }
  async function poll() {
    clearTimeout(timer);
    if (document.hidden || !active) return;
    pollHealth();
    pollSensors();
    try {
      const wk = range === '7d' && tab === 'msgs';
      const r = await fetch('/api/msgstats?window=' + win + (wk ? '&trend=7d' : '') + (rxSel ? '&rx=' + encodeURIComponent(rxSel) : ''));
      data = await r.json();
      // a receiver no longer configured: back to the main one — from 2026-11-05 only after
      // 3 answers in a row without it (just after a server restart the receiver list can
      // be incomplete for a moment, which reset the choice to All receivers), and the
      // stored choice is kept for the next visit
      if (rxSel && !(data.rx && data.rx.id === rxSel && (data.receivers || []).some(r => r.sel === rxSel))) {
        rxMiss += 1;
        if (rxMiss >= 3) rxSel = '';
      } else rxMiss = 0;
      if (tab === 'traffic') await pollTraffic(false);
      renderAll();
    } catch (e) {
      if ($('mst-updated')) $('mst-updated').textContent = 'Update failed — retrying';
    }
    timer = setTimeout(poll, POLL_MS);
  }

  async function pollTraffic(render) {
    try {
      const r = await fetch('/api/traffic?range=' + encodeURIComponent(range));
      trData = await r.json();
    } catch (e) { /* the next poll tries again */ }
    if (render) renderChart(data);
  }

  function initButtons() {
    document.querySelectorAll('#mst-chart-tabs .mst-tab').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.tab === tab) return;
      setTab(b.dataset.tab);
      if (tab === 'traffic') pollTraffic(true);
      else if (range === '7d' && !(data && data.trend_week)) poll();
      else if (data) renderChart(data);
    }));
    const tv = $('mst-tr-view');
    tv.value = trView;
    tv.addEventListener('change', () => { trView = tv.value; try { localStorage.setItem('ms_statsTrView', trView); } catch (e) { /* */ } renderChart(data); });
    setTab(tab);
    document.querySelectorAll('#mst-win-btns .gps-zone-btn').forEach(b => {
      b.classList.toggle('active', +b.dataset.win === win);
      b.addEventListener('click', () => {
        win = +b.dataset.win;
        try { localStorage.setItem('ms_statsWindow', String(win)); } catch (e) { /* */ }
        document.querySelectorAll('#mst-win-btns .gps-zone-btn').forEach(x => x.classList.toggle('active', x === b));
        poll();
      });
    });
    document.querySelectorAll('#mst-chart-range .gps-range-btn').forEach(b => b.classList.toggle('active', b.dataset.range === range));
    document.querySelectorAll('#mst-chart-range .gps-range-btn').forEach(b => b.addEventListener('click', () => {
      range = b.dataset.range;
      document.querySelectorAll('#mst-chart-range .gps-range-btn').forEach(x => x.classList.toggle('active', x === b));
      if (tab === 'traffic') pollTraffic(true);
      else if (range === '7d' && !(data && data.trend_week)) poll();     // the 7 d series is sent only when asked for
      else if (data) renderChart(data);
    }));
    const s = $('mst-chart-series');
    s.value = series;
    s.addEventListener('change', () => { series = s.value; try { localStorage.setItem('ms_statsSeries', series); } catch (e) { /* */ } if (data) renderChart(data); });
    const k = $('mst-cad-kind');
    k.value = cadKind;
    k.addEventListener('change', () => { cadKind = k.value; try { localStorage.setItem('ms_statsCad', cadKind); } catch (e) { /* */ } if (data) renderCad(data); });
    const sc = $('mst-sig-cat');
    sc.value = sigCat;
    sc.addEventListener('change', () => setSigCat(sc.value));
    const hl = $('mst-health');
    if (hl && !EMBED) {
      hl.addEventListener('click', ev => { ev.stopPropagation(); toggleHealth(); });
      hl.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggleHealth(); } });
      $('mst-hl-panel').addEventListener('click', ev => ev.stopPropagation());
      document.addEventListener('click', () => { if (!$('mst-hl-panel').hidden) toggleHealth(false); });
      document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !$('mst-hl-panel').hidden) toggleHealth(false); });
    }
    const pv = $('mst-polar');
    let tapTip = false;                                      // a tap on a phone keeps its read-out
    pv.addEventListener('mousemove', ev => { if (!tapTip) polarHover(ev); });
    pv.addEventListener('pointerdown', ev => { tapTip = ev.pointerType !== 'mouse'; polarHover(ev); });
    pv.addEventListener('mouseleave', () => { if (!tapTip) $('mst-polar-tip').style.display = 'none'; });
    let rt = null;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (data) { renderRange(data); fitIid(); } }, 150); });
  }

  window.onThemeChange = () => {
    if (chart) { chart.destroy(); chart = null; chartType = null; }
    if (sigChart) { sigChart.destroy(); sigChart = null; }
    if (data) { renderChart(data); renderSig(data); renderRange(data); }
    if (sens) renderSensors();
    [mlatHist, mlatSect].forEach(c => { if (c) c.destroy(); }); mlatHist = mlatSect = null;
    if (mlatChart) { mlatChart.destroy(); mlatChart = null; if (mlatData && mlatOn) mlatDraw(mlatData); }
    if (mlatData && mlatOn) renderMlatDetail(mlatData);
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && active) { poll(); if (mlatOn) pollMlat(); } });
  initButtons();
  // The panels can be dragged into another place by their title bar, within a column or to another one
  // (from the evening of 2026-11-21; static/js/panel_order.js — the full page only, not the phone view).
  // A panel's name in the saved order is its own id or the first id inside it; kept in this browser.
  var panelOrder = null;
  if (!EMBED && window.PanelOrder) {
    const body = document.querySelector('.mst-page > .mst-body:not(#mst-mlat)');
    if (body) {
      body.querySelectorAll(':scope > .mst-col > .mst-panel').forEach(p => {       // named once, before anything is drawn into them
        if (!p.dataset.pk) p.dataset.pk = (p.id || (p.querySelector('[id]') || {}).id || '').replace(/^mst-/, '').replace(/-panel$/, '');
      });
      panelOrder = window.PanelOrder.attach({ root: body, groupSel: '.mst-col', key: 'ms_mst_order', fold: 'ms_mst_fold', reset: $('mst-reset'), visible: () => !mlatOn });
    }
    // the same for the MLAT tab's Recorder view (its Charts view: static/js/mlat_charts.js)
    if (MLAT && $('mst-mlat')) {
      const rec = window.PanelOrder.attach({ root: $('mst-mlat'), groupSel: '.mst-col', key: 'ms_mlr_order', fold: 'ms_mlr_fold', reset: $('mlr-reset'),
        visible: () => mlatOn && $('mst-mlat').style.display !== 'none' });
      document.addEventListener('mlm-view', () => rec && rec.refresh());       // the view bar's own switch (mlat_map.js)
    }
  }
  if (EMBED && window.PanelOrder && document.querySelector('#v-stats > .app-st-col')) {
    // the phone view (from 2026-11-22): one column of sections; a panel is taken by a finger held on its title bar,
    // and folds to that bar — an order and folds of the phone's own
    window.PanelOrder.attach({ root: $('v-stats'), groupSel: '.app-st-col', panelSel: '.app-st-sec', touch: true, scroll: $('v-stats'),
      keyOf: p => { const m = p.querySelector('.mst-panel[data-pk]'); return m ? m.dataset.pk : ''; },
      key: 'ms_app_st_order', fold: 'ms_app_st_fold', reset: $('app-st-reset') });
  }
  if (EMBED) {
    // the mobile view drives the polling: only while its Statistics view is shown
    window.MsStats = {
      start() { active = true; poll(); },
      stop() { active = false; clearTimeout(timer); },
      setWindow(w) { win = +w; if (active) poll(); },
      redraw() { if (data) { renderRange(data); renderChart(data); renderSig(data); } if (sens) renderSensors(); else pollSensors(); },
    };
  } else { poll(); if (MLAT) setTimeout(() => pollMlat(true), 1500); }
})();
