/**
 * sndclim.js — the Climate view of the Sounding page (from 2026-12-28).
 *
 * "What is normal here": one measure at a time (/api/sounding/climate →
 * web/api/climate.py), shown as
 *   the year at a glance   one cell per UTC day (months down, days across)
 *   by hour of the day     UTC
 *   by month
 *   by runway              the landing runway
 *   by the surface wind    direction × speed of the airport's METAR, for all
 *                          landings or one runway
 * The Calendar view shows single hours of the last weeks; this is the long
 * view, from the landings (kept without limit), the METARs and the hourly
 * boundary layer.  Landings only.
 *
 * A day or a span of days against the normal (from 2026-12-29): a click on a
 * day of the year panel, or a drag over several, picks them (sel = {a, b}, UTC
 * day starts).  The server then adds "sel" to its answer (&d0=&d1=): the same
 * numbers for those days only and their METAR winds.  They are drawn over the
 * long period in one ink (white on dark, black on light): ◆ marks by hour, by
 * month and by runway, dots on the wind diagram, an outline on the year panel,
 * and a line above the panels with the numbers, the day's rank and a jump to
 * the Time–height view.  ← → move the days, Shift + ← → make the span longer
 * or shorter, Esc or × lets go.  Not kept between visits.
 *
 * sounding.js switches the view (setMode 'clim'): SndClim.active(on),
 * SndClim.load(force), SndClim.render(); SndClim.init({openDay}) gives the jump
 * to the Time–height view.  The measure is a selector in the
 * page's control bar; its GNSS option is there for Full view only.
 * Kinds of measure (the server's): q a quantity per landing / report, e the
 * share of landings with an event, c a count, cat the runway in use, h an
 * hourly feature (share of the hours and its strength), s a share from counts.
 */
(function () {
  const $ = id => document.getElementById(id);
  if (!$('snd-clim')) return;
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* private mode */ } };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const light = () => document.documentElement.dataset.theme === 'light';
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // the runways' colours as on the Sounding page's strips (timeheight.js)
  const RWY_C = { '04L': '#2a78d6', '04R': '#7cb4f0', '15': '#eb6834', '33': '#e87ba4', '22L': '#1baf7a', '22R': '#8fd9b6' };
  const RWY_X = ['#a78bfa', '#facc15', '#94a3b8', '#f472b6'];
  const rwyCol = (r, i) => RWY_C[r] || RWY_X[(i || 0) % RWY_X.length];
  const RWY_HDG = { '04L': 44, '04R': 44, '22L': 224, '22R': 224, '15': 150, '33': 330 };

  // classes: [lower limit, colour, label]; below the first limit = the "zero" class
  const seq = (d, l) => (light() ? l : d);
  const SHARE = lim => () => [[lim[0], seq('#1e466e', '#c6dbef'), '< ' + lim[1]], [lim[1], seq('#2a6fa8', '#9ecae1'), lim[1] + '–' + lim[2]],
    [lim[2], seq('#3d95d6', '#4292c6'), lim[2] + '–' + lim[3]], [lim[3], seq('#7cc0f2', '#2171b5'), lim[3] + '–' + lim[4]],
    [lim[4], seq('#d6ecff', '#08306b'), '≥ ' + lim[4] + ' %']];
  const EDR = () => [[0, seq('#1e3a5f', '#9db8d6'), 'smooth'], [0.05, '#2fa86e', 'slight'], [0.10, '#f2d930', 'light'], [0.20, '#f28a1e', 'moderate'], [0.45, '#c7303c', 'severe']];
  const ACI = () => [[0, '#34d399', 'smooth'], [2, '#a3e635', 'light'], [4, '#facc15', 'choppy'], [6, '#fb923c', 'rough'], [8, '#f87171', 'very rough']];
  const WIND = lim => () => [[0, seq('#1d4e89', '#9db8d6'), '< ' + lim[0]], [lim[0], '#21918c', lim[0] + '–' + lim[1]], [lim[1], '#6cc24a', lim[1] + '–' + lim[2]],
    [lim[2], '#f2d930', lim[2] + '–' + lim[3]], [lim[3], '#f28a1e', lim[3] + '–' + lim[4]], [lim[4], '#c7303c', '≥ ' + lim[4] + ' kt']];
  const WARM = (lim, unit) => () => [[lim[0], '#a16207', '< ' + lim[1]], [lim[1], '#eab308', lim[1] + '–' + lim[2]], [lim[2], '#f97316', lim[2] + '–' + lim[3]],
    [lim[3], '#ef4444', lim[3] + '–' + lim[4]], [lim[4], '#b91c1c', '≥ ' + lim[4] + unit]];
  const M = {
    edr: { cls: EDR, stat: true, about: 'Turbulence met by each landing between 200 and 3 000 ft above the runway (EDR, research value). Measured since 9 October 2026.' },
    aci: { cls: ACI, stat: true, about: 'Approach-conditions index of each landing, 0 (smooth) to 10: how much the aircraft\'s speed, roll and descent rate varied on the final. Measured since October 2026.' },
    ws: { cls: WARM([0.01, 2, 5, 10, 20], ' %'), zero: 'landings, no report', about: 'Share of the landings with a windshear report (advisory or alert). Measured since October 2026.' },
    ga: { cls: WARM([0.01, 0.5, 1, 2, 4], ' %'), dayCls: () => [[1, '#eab308', '1'], [2, '#f97316', '2'], [3, '#ef4444', '3'], [4, '#b91c1c', '≥ 4 a day']],
          zero: 'landings, no go-around', about: 'Landings that followed a go-around, as a share of all landings (the year view counts them per day).' },
    land: { cls: SHARE([0, 1, 2, 5, 10]), dayCls: () => [[1, seq('#1e466e', '#c6dbef'), '< 100'], [100, seq('#2a6fa8', '#9ecae1'), '100–150'], [150, seq('#3d95d6', '#4292c6'), '150–200'],
            [200, seq('#7cc0f2', '#2171b5'), '200–250'], [250, seq('#d6ecff', '#08306b'), '≥ 250 a day']], about: 'Landings recorded at the airport.' },
    rwyuse: { cat: true, about: 'Which runway the landings used. The year view shows the day\'s most used runway (paler when it had a smaller share of the day).' },
    llj: { cls: SHARE([0.01, 5, 10, 20, 40]), dayCls: () => [[1, '#0e7490', '< 20'], [20, '#10b981', '20–25'], [25, '#eab308', '25–30'], [30, '#f97316', '30–40'], [40, '#dc2626', '≥ 40 kt']],
           zero: 'wind data, no jet', about: 'Low-level jet below 5 000 ft from the hourly boundary-layer analysis: the share of the hours with a jet (the year view shows the day\'s strongest). Since the end of September 2026.' },
    inv: { cls: SHARE([0.01, 5, 10, 20, 40]), dayCls: () => [[0.3, seq('#4c3a8f', '#c4b5fd'), '< 1'], [1, seq('#6d55c9', '#a78bfa'), '1–2'], [2, seq('#8b74ee', '#8b5cf6'), '2–4'],
           [4, seq('#b3a2ff', '#6d28d9'), '4–6'], [6, seq('#ede9fe', '#4c1d95'), '≥ 6 K']],
           zero: 'flights, no inversion', about: 'Surface inversion from the hourly boundary-layer analysis: the share of the hours with an inversion (the year view shows the day\'s strongest). Since October 2026.' },
    sfc: { cls: WIND([5, 10, 15, 20, 25]), stat: true, freq: SHARE([0, 0.5, 1, 2, 4]), about: 'Mean wind speed of the airport\'s METARs (every half hour). The wind diagram shows how often the wind blows from each direction and speed.' },
    gust: { cls: WIND([10, 20, 30, 40, 50]), stat: true, freq: SHARE([0, 0.5, 1, 2, 4]), about: 'Strongest wind of each METAR: the gust when one is reported, else the mean wind.' },
    jam: { cls: () => [[0, seq('#334155', '#cbd5e1'), '< 5'], [5, '#a16207', '5–20'], [20, '#f59e0b', '20–50'], [50, '#f97316', '50–80'], [80, '#ef4444', '≥ 80 %']],
           about: 'Share of the hour\'s aircraft that reported a degraded GNSS position (Full view only).' },
  };
  const ORDER = [...$('clim-m').options].map(o => o.value);      // the GNSS option is in the page for Full view only
  const ZERO = () => (light() ? '#dbe3ec' : '#1f2c3b');
  const fillOf = (cls, v) => { if (v == null) return null; if (v < cls[0][0]) return ZERO(); let c = cls[0][1]; for (const k of cls) if (v >= k[0]) c = k[1]; return c; };

  const st = { m: lsGet('ms_clim_m', 'edr'), days: parseInt(lsGet('ms_clim_days', '365'), 10), stat: lsGet('ms_clim_stat', 'p50'), rwy: lsGet('ms_clim_rwy', 'ALL') };
  if (!ORDER.includes(st.m)) st.m = 'edr';
  if (![365, 730, 0].includes(st.days)) st.days = 365;
  let on = false, data = null, seqNo = 0, hit = [];        // hit: [{el, x, y, w, h | cx, cy, …, tip}] for the tooltips
  let sel = null, drag = null, yearGeo = null, openDay = null;   // sel: {a, b} the picked UTC days; drag: {from, to} while the mouse is down
  const DAY = 86400, TH_DAYS = 120;                        // the Time–height view reaches about as far back as the Calendar
  const INK = () => (light() ? '#0f172a' : '#ffffff'), INKO = () => (light() ? '#ffffff' : '#0b1220');
  const ymd = ts => { const d = new Date(ts * 1000); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); };
  const today0 = () => Math.floor(Date.now() / 1000 / DAY) * DAY;
  const selOf = () => (data && data.sel && sel && data.sel.d0 === sel.a && data.sel.d1 === sel.b ? data.sel : null);   // the answer's days are the picked ones
  function span(a, b) {                                    // "27 Dec 2026", "22–27 Dec 2026", "28 Nov – 3 Dec 2026"
    if (a === b) return dmy(a);
    const x = new Date(a * 1000), y = new Date(b * 1000);
    if (x.getUTCFullYear() === y.getUTCFullYear() && x.getUTCMonth() === y.getUTCMonth()) return x.getUTCDate() + '–' + dmy(b);
    return x.getUTCDate() + ' ' + MON[x.getUTCMonth()] + (x.getUTCFullYear() === y.getUTCFullYear() ? '' : ' ' + x.getUTCFullYear()) + ' – ' + dmy(b);
  }
  const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd', 'th', 'th', 'th', 'th', 'th', 'th'][n % 10]);
  // a ◆ in the ink of the picked days
  function diamond(g, x, y, r, faint) {
    g.save(); g.globalAlpha = faint ? 0.45 : 1; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath();
    g.fillStyle = INK(); g.fill(); g.lineWidth = 1.2; g.strokeStyle = INKO(); g.stroke(); g.restore();
  }

  const fmt = (v, nd) => (v == null ? '–' : Number(v).toFixed(nd == null ? (data ? data.digits : 0) : nd));
  const nfmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009');
  const dmy = ts => { const d = new Date(ts * 1000); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };

  // ── controls ────────────────────────────────────────────────────────────────
  function controls() {
    const sel = $('clim-m');
    sel.value = st.m;
    sel.onchange = () => { st.m = sel.value; lsSet('ms_clim_m', st.m); controls(); load(); };
    $('clim-period').querySelectorAll('button').forEach(b => {
      b.classList.toggle('active', parseInt(b.dataset.days, 10) === st.days);
      b.onclick = () => { st.days = parseInt(b.dataset.days, 10); lsSet('ms_clim_days', String(st.days)); controls(); load(); };
    });
    $('clim-stat').style.display = $('clim-stat-lbl').style.display = M[st.m].stat ? '' : 'none';
    $('clim-stat').querySelectorAll('button').forEach(b => {
      b.classList.toggle('active', b.dataset.stat === st.stat);
      b.onclick = () => { st.stat = b.dataset.stat; lsSet('ms_clim_stat', st.stat); controls(); render(); };
    });
  }

  async function load() {
    const my = ++seqNo;
    $('clim-status').textContent = 'Loading…';
    try {
      const r = await fetch(`/api/sounding/climate?m=${encodeURIComponent(st.m)}&days=${st.days}` + (sel ? `&d0=${ymd(sel.a)}&d1=${ymd(sel.b)}` : ''));
      if (!r.ok) throw new Error(r.status);
      const d = await r.json();
      if (my !== seqNo) return;
      data = d;
      if (sel && data.day && data.day.length && sel.b < data.day[0][0]) { sel = null; delete data.sel; }   // the days are not in this period
      render();
    } catch (e) {
      if (my === seqNo) $('clim-status').textContent = 'Could not load the data — try again';
    }
  }

  // ── drawing helpers ─────────────────────────────────────────────────────────
  function canvas(id, hCss) {
    const c = $(id), dpr = window.devicePixelRatio || 1, w = Math.max(200, Math.floor(c.parentElement.clientWidth));
    c.style.width = w + 'px'; c.style.height = hCss + 'px';
    c.width = Math.round(w * dpr); c.height = Math.round(hCss * dpr);
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, hCss);
    g.font = '11px system-ui, -apple-system, "Segoe UI", sans-serif'; g.textBaseline = 'middle';
    return { c, g, w, h: hCss };
  }
  const T1 = () => css('--text-1') || '#e2e8f0', T3 = () => css('--text-3') || '#64748b', BD = () => css('--border') || '#2d3f52';
  // an axis top whose quarters are round numbers
  function niceMax(v) { if (!(v > 0)) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 4 ? 4 : f <= 6 ? 6 : f <= 8 ? 8 : 10) * p; }
  const tick = (v, top) => (top >= 40 ? String(Math.round(v)) : String(Number(v.toFixed(top >= 4 ? 1 : top >= 0.4 ? 2 : 3))));
  function legend(elId, cls, zero, extra) {
    $(elId).innerHTML = (zero ? `<span class="clim-lg"><i style="background:${ZERO()}"></i>${esc(zero)}</span>` : '')
      + cls.map(k => `<span class="clim-lg"><i style="background:${k[1]}"></i>${esc(k[2])}</span>`).join('') + (extra || '');
  }
  const catLegend = () => (data.cats || []).map((r, i) => `<span class="clim-lg"><i style="background:${rwyCol(r, i)}"></i>${esc(r)}</span>`).join('');

  // what a group's numbers mean, by kind (the server's agg): the value drawn and the tooltip
  function primary(a, where) {              // a = the numbers after the key
    const k = data.kind;
    if (k === 'q') return a[2];
    if (k === 'e') return a[0];
    if (k === 'c') return where === 'hod' ? a[1] : a[0];
    if (k === 'h') return a[0];
    if (k === 's') return a[0];
    return null;
  }
  function describe(a, where) {
    const k = data.kind, u = data.unit ? ' ' + data.unit : '';
    if (k === 'q') return `median <b>${fmt(a[2])}${u}</b> · half of them ${fmt(a[1])}–${fmt(a[3])} · 10–90 % ${fmt(a[0])}–${fmt(a[4])} · highest ${fmt(a[5])}<br>${nfmt(a[6])} ${data.m === 'sfc' || data.m === 'gust' ? 'reports' : 'landings'}`;
    if (k === 'e') return `<b>${fmt(a[0], a[0] < 10 ? 2 : 1)} %</b> of the landings · ${nfmt(a[1])} of ${nfmt(a[2])}`;
    if (k === 'c') return where === 'hod' ? `<b>${fmt(a[1], 1)}</b> landings in this hour on an average day · ${nfmt(a[0])} in all` : `<b>${nfmt(a[0])}</b> landings`;
    if (k === 'h') return `<b>${fmt(a[0], 1)} %</b> of the hours · ${nfmt(a[1])} of ${nfmt(a[2])}` + (a[3] != null ? `<br>when present: median ${fmt(a[3])}${u}, strongest ${fmt(a[4])}${u}` : '');
    if (k === 's') return `<b>${fmt(a[0], 0)} %</b> of the aircraft · ${nfmt(a[1])} hours`;
    if (k === 'cat') return (data.cats || []).map((r, i) => [r, a[1][i]]).filter(x => x[1] > 0).sort((x, y) => y[1] - x[1]).map(x => `${esc(x[0])} <b>${fmt(x[1], 0)} %</b>`).join(' · ') + `<br>${nfmt(a[2])} landings`;
    return '';
  }
  const few = n => n < (data.min_n || 1);
  // the value a day has on the year panel
  function dayVal(d) {
    const k = data.kind, a = d.slice(1);
    if (k === 'q') return st.stat === 'p90' ? a[4] : st.stat === 'max' ? a[5] : a[2];
    if (k === 'e') return st.m === 'ga' ? a[1] : a[0];
    if (k === 'c') return a[0];
    if (k === 'h') return a[4] == null ? 0 : a[4];        // the day's strongest
    if (k === 's') return a[0];
    return null;
  }
  // the picked days in words (a = the numbers of selection.all or of one of its groups)
  function selWords(a, where) {
    const k = data.kind, u = data.unit ? ' ' + data.unit : '';
    if (!a) return 'no data';
    if (k === 'q') return `median <b>${fmt(a[2])}${u}</b> · half of them ${fmt(a[1])}–${fmt(a[3])} · highest ${fmt(a[5])} · ${nfmt(a[6])} ${data.m === 'sfc' || data.m === 'gust' ? 'reports' : 'landings'}`;
    if (k === 'e') return `<b>${nfmt(a[1])} of ${nfmt(a[2])}</b> landings · ${fmt(a[0], a[0] < 10 ? 2 : 1)} %`;
    if (k === 'c') return where === 'hod' ? `<b>${fmt(a[1], 1)}</b> landings in this hour a day · ${nfmt(a[0])} in all` : `<b>${nfmt(a[0])}</b> landings`;
    if (k === 'h') return (a[1] ? `in <b>${nfmt(a[1])} of ${nfmt(a[2])}</b> hours · strongest ${fmt(a[4])}${u}` : `none in ${nfmt(a[2])} ${a[2] === 1 ? 'hour' : 'hours'} with data`);
    if (k === 's') return `<b>${fmt(a[0], 0)} %</b> of the aircraft · ${nfmt(a[1])} ${a[1] === 1 ? 'hour' : 'hours'}`;
    return (data.cats || []).map((r, i) => [r, a[1][i]]).filter(x => x[1] > 0).sort((x, y) => y[1] - x[1]).map(x => `${esc(x[0])} <b>${fmt(x[1], 0)} %</b>`).join(' · ') + ` · ${nfmt(a[2])} landings`;
  }
  const selN = a => { const k = data.kind; return k === 'q' ? a[6] : k === 'e' ? a[2] : k === 'h' ? a[2] : k === 'cat' ? a[2] : k === 'c' ? a[0] : a[1]; };
  const selTip = (a, where) => `<br><span class="clim-tsel">◆ ${esc(span(sel.a, sel.b))}: ${selWords(a, where)}</span>`;

  // ── 1. the year at a glance ─────────────────────────────────────────────────
  function drawYear() {
    const k = data.kind, mm = M[st.m];
    const rows = [], byMonth = {};
    for (const d of data.day) {
      const dt = new Date(d[0] * 1000), key = dt.getUTCFullYear() * 12 + dt.getUTCMonth();
      (byMonth[key] = byMonth[key] || {})[dt.getUTCDate()] = d;
    }
    const keys = Object.keys(byMonth).map(Number).sort((a, b) => b - a);
    if (keys.length) for (let q = keys[0]; q >= keys[keys.length - 1]; q--) rows.push(q);
    const cls = k === 'cat' ? null : (mm.dayCls || mm.cls)();
    const L = 70, Tp = 18, ch = 17, { g, w } = canvas('clim-year', Tp + rows.length * ch + 6);
    const cw = Math.max(10, Math.min(26, Math.floor((w - L - 6) / 31)));
    yearGeo = { L, Tp, ch, cw, rows };
    const pick = drag ? { a: Math.min(drag.from, drag.to), b: Math.max(drag.from, drag.to) } : sel, t0 = today0(), marks = [];
    g.fillStyle = T3(); g.textAlign = 'center';
    for (let d = 1; d <= 31; d++) if (d === 1 || d % 5 === 0) g.fillText(String(d), L + (d - 0.5) * cw, 8);
    hit = hit.filter(hh => hh.el !== 'clim-year');
    rows.forEach((q, i) => {
      const y = Tp + i * ch, yr = Math.floor(q / 12), mo = q % 12, nd = new Date(Date.UTC(yr, mo + 1, 0)).getUTCDate();
      g.fillStyle = T3(); g.textAlign = 'right';
      g.fillText(MON[mo] + (mo === 0 || i === 0 || i === rows.length - 1 ? ' ' + yr : ''), L - 8, y + ch / 2);
      for (let d = 1; d <= nd; d++) {
        const rec = byMonth[q] && byMonth[q][d], x = L + (d - 1) * cw, ts = Date.UTC(yr, mo, d) / 1000;
        if (pick && ts >= pick.a && ts <= pick.b && ts <= t0) marks.push([x, y]);
        if (!rec) { g.strokeStyle = BD(); g.globalAlpha = 0.35; g.strokeRect(x + 0.5, y + 0.5, cw - 2, ch - 2); g.globalAlpha = 1; continue; }
        const a = rec.slice(1);
        if (k === 'cat') { g.fillStyle = rwyCol(data.cats[a[0]], a[0]); g.globalAlpha = 0.4 + 0.6 * Math.max(0, Math.min(1, (a[1][a[0]] - 30) / 60)); }
        else g.fillStyle = fillOf(cls, dayVal(rec));
        g.fillRect(x, y, cw - 1, ch - 1); g.globalAlpha = 1;
        let tip = `<b>${dmy(rec[0])}</b><br>`;
        if (k === 'q') tip += describe(a);
        else if (k === 'e') tip += `${nfmt(a[1])} of ${nfmt(a[2])} landings · <b>${fmt(a[0], 1)} %</b>`;
        else if (k === 'c') tip += `<b>${nfmt(a[0])}</b> landings`;
        else if (k === 'h') tip += a[1] ? `strongest <b>${fmt(a[4])} ${data.unit}</b> · in ${a[1]} of ${a[2]} hours` : `none in ${a[2]} hours with data`;
        else if (k === 's') tip += `<b>${fmt(a[0], 0)} %</b> of the aircraft · ${a[1]} hours`;
        else tip += describe(a);
        hit.push({ el: 'clim-year', x, y, w: cw - 1, h: ch - 1, tip });
      }
    });
    g.lineWidth = 2; g.strokeStyle = INK();              // the picked days
    marks.forEach(([x, y]) => { g.strokeStyle = INKO(); g.lineWidth = 3.5; g.strokeRect(x + 0.5, y + 0.5, cw - 2, ch - 2); });
    marks.forEach(([x, y]) => { g.strokeStyle = INK(); g.lineWidth = 1.8; g.strokeRect(x + 0.5, y + 0.5, cw - 2, ch - 2); });
    const what = k === 'q' ? ({ p50: 'the day\'s median', p90: 'the day\'s 90 % value', max: 'the day\'s highest' })[st.stat]
      : k === 'e' ? (st.m === 'ga' ? 'go-arounds of the day' : 'share of the day\'s landings') : k === 'c' ? 'landings of the day'
      : k === 'h' ? 'the day\'s strongest' : k === 's' ? 'share of the day\'s aircraft' : 'the day\'s most used runway';
    $('clim-year-note').textContent = what + ' · UTC days' + (sel ? '' : ' · click a day or drag over days to set them against the normal');
    if (k === 'cat') $('clim-year-leg').innerHTML = catLegend();
    else legend('clim-year-leg', cls, mm.zero);
  }

  // ── 2 and 3. by hour of the day, by month ───────────────────────────────────
  function drawSeries(id, rows, labels, where) {
    const k = data.kind, S = selOf(), sr = {};             // the picked days' numbers by the same key
    if (S) for (const r of (where === 'hod' ? S.hod : S.mon) || []) sr[r[0]] = r.slice(1);
    const one = S && S.span === 1;
    // what of the picked days is drawn on this axis: nothing for a count by month (a month and a few days do not compare)
    // and for the runway in use; one day's hourly features and the runways by hour are a row of cells above the plot
    const strip = S && where === 'hod' && (k === 'cat' || (k === 'h' && one));
    const { g, w, h } = canvas(id, 210), L = 38, R = 8, Tp = strip ? 22 : 8, B = 22, pw = w - L - R, ph = h - Tp - B;
    const mark = S && !strip && k !== 'cat' && !(k === 'c' && where === 'mon');
    const sv = a => (k === 'q' ? a[2] : k === 'c' ? a[1] : a[0]);      // the value of the ◆
    const sFew = a => (k === 'q' ? a[6] < 3 : k === 'e' ? a[2] < 5 : false);
    hit = hit.filter(hh => hh.el !== id);
    if (!rows.length) { g.fillStyle = T3(); g.textAlign = 'center'; g.fillText('No data', w / 2, h / 2); return; }
    const n = rows.length, bw = pw / n;
    let ymax;
    const sTop = mark ? Math.max(0, ...Object.values(sr).filter(a => !sFew(a)).map(a => sv(a) || 0)) : 0;   // the axis makes room for the picked days
    if (k === 'q') ymax = niceMax(Math.max(sTop, ...rows.map(r => r[5])) * 1.05);
    else if (k === 'cat') ymax = 100;
    else {
      // a share is scaled by the bars that rest on enough samples (a bar on a handful can be 100 %) and never beyond 100 %
      const nOf = r => (k === 'e' || k === 'h' ? r[3] : 1e9), ok = rows.filter(r => !few(nOf(r)));
      ymax = niceMax(Math.max(sTop, ...(ok.length ? ok : rows).map(r => primary(r.slice(1), where) || 0)) * 1.08);
      if (k !== 'c') ymax = Math.min(100, ymax);
    }
    const Y = v => Tp + ph - (v / ymax) * ph, X = i => L + (i + 0.5) * bw;
    g.strokeStyle = BD(); g.fillStyle = T3(); g.lineWidth = 1; g.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const v = ymax * i / 4, y = Math.round(Y(v)) + 0.5;
      g.globalAlpha = i ? 0.5 : 1; g.beginPath(); g.moveTo(L, y); g.lineTo(L + pw, y); g.stroke(); g.globalAlpha = 1;
      g.fillText(tick(v, ymax), L - 5, y);
    }
    g.textAlign = 'center';
    const step = Math.max(1, Math.ceil(n / Math.max(4, Math.floor(pw / 44))));
    labels.forEach((t, i) => { if (t && (i % step === 0 || labels.forced && labels.forced[i])) g.fillText(t, X(i), h - 10); });
    const col = light() ? '#1d6fb8' : '#5aa9e6';
    if (k === 'q') {
      const band = (lo, hi, a) => { g.beginPath(); rows.forEach((r, i) => g[i ? 'lineTo' : 'moveTo'](X(i), Y(r[hi])));
        for (let i = n - 1; i >= 0; i--) g.lineTo(X(i), Y(rows[i][lo])); g.closePath(); g.globalAlpha = a; g.fillStyle = col; g.fill(); g.globalAlpha = 1; };
      if (n > 1) { band(1, 5, 0.16); band(2, 4, 0.30); }
      g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); rows.forEach((r, i) => g[i ? 'lineTo' : 'moveTo'](X(i), Y(r[3]))); g.stroke();
      rows.forEach((r, i) => { g.fillStyle = col; g.globalAlpha = few(r[7]) ? 0.35 : 1; g.beginPath(); g.arc(X(i), Y(r[3]), n > 40 ? 1.5 : 3, 0, 6.3); g.fill(); g.globalAlpha = 1; });
    } else if (k === 'cat') {
      rows.forEach((r, i) => { let y0 = 0; (data.cats || []).forEach((c, j) => { const s = r[2][j] || 0; if (!s) return;
        g.fillStyle = rwyCol(c, j); g.fillRect(X(i) - bw * 0.4, Y(y0 + s), Math.max(1, bw * 0.8), Y(y0) - Y(y0 + s)); y0 += s; }); });
    } else {
      rows.forEach((r, i) => { const v = primary(r.slice(1), where); if (v == null) return;
        const nn = k === 'e' ? r[3] : k === 'h' ? r[3] : 99;
        const vv = Math.min(v, ymax);
        g.fillStyle = col; g.globalAlpha = few(nn) ? 0.3 : 0.9; g.fillRect(X(i) - bw * 0.4, Y(vv), Math.max(1, bw * 0.8), Y(0) - Y(vv)); g.globalAlpha = 1; });
    }
    if (mark) {                                            // ◆ the picked days; a thin line joins neighbouring hours
      const pts = rows.map((r, i) => (sr[r[0]] && sv(sr[r[0]]) != null ? [X(i), Y(Math.min(ymax, sv(sr[r[0]]))), sr[r[0]]] : null));
      if (where === 'hod') { g.save(); g.strokeStyle = INK(); g.lineWidth = 1; g.globalAlpha = 0.55; g.beginPath(); let pen = false;
        pts.forEach(p => { if (!p) { pen = false; return; } g[pen ? 'lineTo' : 'moveTo'](p[0], p[1]); pen = true; }); g.stroke(); g.restore(); }
      if (k === 'q') pts.forEach(p => { if (!p || p[2][6] < 3) return; g.save(); g.strokeStyle = INK(); g.globalAlpha = 0.7; g.lineWidth = 1.2; g.beginPath();
        g.moveTo(p[0], Y(Math.min(ymax, p[2][3]))); g.lineTo(p[0], Y(Math.min(ymax, p[2][1]))); g.stroke(); g.restore(); });
      pts.forEach(p => { if (p) diamond(g, p[0], p[1], n > 16 ? 3.6 : 4.6, sFew(p[2])); });
    }
    if (strip) {                                           // one cell an hour above the plot
      const cls = k === 'cat' ? null : (M[st.m].dayCls || M[st.m].cls)(), sh = 10;
      rows.forEach((r, i) => { const a = sr[r[0]]; if (!a) return;
        const x = L + i * bw + 1, wv = Math.max(2, bw - 2);
        if (k === 'cat') { g.fillStyle = rwyCol(data.cats[a[0]], a[0]); g.globalAlpha = 0.45 + 0.55 * Math.max(0, Math.min(1, (a[1][a[0]] - 30) / 60)); }
        else g.fillStyle = a[1] ? fillOf(cls, a[4]) : ZERO();
        g.fillRect(x, 5, wv, sh); g.globalAlpha = 1; g.strokeStyle = INK(); g.lineWidth = 1; g.strokeRect(x + 0.5, 5.5, wv - 1, sh - 1); });
    }
    rows.forEach((r, i) => hit.push({ el: id, x: L + i * bw, y: Tp, w: bw, h: ph + B, tip: `<b>${esc(labels.full ? labels.full[i] : labels[i])}</b><br>` + describe(r.slice(1), where)
      + (S && (mark || strip) && sr[r[0]] ? selTip(sr[r[0]], where) : '') }));
  }

  // ── 4. by runway ────────────────────────────────────────────────────────────
  function drawRwy() {
    const k = data.kind, rows = data.rwy || [];
    $('clim-rwy-panel').style.display = data.rwy ? '' : 'none';
    if (!data.rwy) return;
    const rh = 26, { g, w } = canvas('clim-rwy', Math.max(60, rows.length * rh + 26)), L = 46, R = 112, pw = w - L - R;
    hit = hit.filter(hh => hh.el !== 'clim-rwy');
    let xmax;
    const S = selOf(), sr = {};
    if (S) for (const r of S.rwy || []) sr[r[0]] = r.slice(1);
    const sv = a => (k === 'q' ? a[2] : k === 'e' ? a[0] : a[a.length - 1]), sFew = a => (k === 'q' ? a[6] < 3 : k === 'e' ? a[2] < 5 : false);
    const sTop = Math.max(0, ...Object.values(sr).filter(a => !sFew(a)).map(a => sv(a) || 0));
    if (k === 'q') xmax = niceMax(Math.max(sTop, ...rows.map(r => r[5])) * 1.05);
    else if (k === 'e') xmax = Math.min(100, niceMax(Math.max(sTop, ...rows.map(r => r[1])) * 1.1));
    else xmax = Math.min(100, niceMax(Math.max(sTop, ...rows.map(r => r[r.length - 1])) * 1.05));
    const X = v => L + (v / xmax) * pw;
    g.strokeStyle = BD(); g.fillStyle = T3(); g.textAlign = 'center';
    for (let i = 0; i <= 4; i++) { const v = xmax * i / 4, x = Math.round(X(v)) + 0.5; g.globalAlpha = 0.5; g.beginPath(); g.moveTo(x, 4); g.lineTo(x, rows.length * rh + 4); g.stroke(); g.globalAlpha = 1;
      g.fillText(tick(v, xmax), x, rows.length * rh + 15); }
    rows.forEach((r, i) => {
      const y = 4 + i * rh, c = rwyCol(r[0], i), a = r.slice(1);
      g.fillStyle = c; g.fillRect(4, y + 5, 5, rh - 10);
      g.fillStyle = T1(); g.textAlign = 'left'; g.fillText(r[0], 13, y + rh / 2);
      let txt;
      if (k === 'q') {
        g.globalAlpha = few(a[6]) ? 0.35 : 1;
        g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); g.moveTo(X(a[0]), y + rh / 2); g.lineTo(X(a[4]), y + rh / 2); g.stroke();
        g.fillStyle = c; g.fillRect(X(a[1]), y + 6, Math.max(2, X(a[3]) - X(a[1])), rh - 12);
        g.fillStyle = light() ? '#0f172a' : '#fff'; g.fillRect(X(a[2]) - 1, y + 4, 2, rh - 8); g.globalAlpha = 1;
        txt = fmt(a[2]) + ' · ' + nfmt(a[6]);
      } else if (k === 'e') {
        g.fillStyle = c; g.globalAlpha = few(a[2]) ? 0.35 : 1; g.fillRect(L, y + 6, Math.max(1, X(a[0]) - L), rh - 12); g.globalAlpha = 1;
        txt = fmt(a[0], a[0] < 10 ? 2 : 1) + ' % · ' + nfmt(a[2]);
      } else {
        const sh = a[a.length - 1]; g.fillStyle = c; g.fillRect(L, y + 6, Math.max(1, X(sh) - L), rh - 12);
        txt = fmt(sh, 1) + ' % · ' + nfmt(k === 'c' ? a[0] : a[2]);
      }
      g.fillStyle = T3(); g.textAlign = 'left'; g.fillText(txt, L + pw + 6, y + rh / 2);
      const sa = sr[r[0]];
      if (sa && sv(sa) != null) {
        if (k === 'q' && sa[6] >= 3) { g.save(); g.strokeStyle = INK(); g.globalAlpha = 0.7; g.lineWidth = 1.2; g.beginPath(); g.moveTo(X(Math.min(xmax, sa[1])), y + rh / 2); g.lineTo(X(Math.min(xmax, sa[3])), y + rh / 2); g.stroke(); g.restore(); }
        diamond(g, X(Math.min(xmax, sv(sa))), y + rh / 2, 5, sFew(sa));
      }
      hit.push({ el: 'clim-rwy', x: 0, y, w, h: rh, tip: `<b>Runway ${esc(r[0])}</b> · ${fmt(a[a.length - 1], 1)} % of the landings<br>` + (k === 'cat' ? `${nfmt(a[2])} landings` : describe(a))
        + (sa ? `<br><span class="clim-tsel">◆ ${esc(span(sel.a, sel.b))}: ` + (k === 'cat' || k === 'c' ? `${fmt(sa[sa.length - 1], 1)} % of the landings · ${nfmt(k === 'c' ? sa[0] : sa[2])}` : selWords(sa)) + '</span>' : S ? `<br><span class="clim-tsel">◆ ${esc(span(sel.a, sel.b))}: no landings on this runway</span>` : '') });
    });
    $('clim-rwy-note').textContent = (k === 'q' ? 'box: the middle half · line: 10–90 % · mark: median · right: median and landings'
      : k === 'e' ? 'share of the runway\'s landings · right: share and landings' : 'share of all landings · right: share and landings') + (S ? ' · ◆ the chosen ' + (S.span > 1 ? 'days' : 'day') : '');
  }

  // ── 5. by the surface wind ──────────────────────────────────────────────────
  function drawWind() {
    const wd = data.wind;
    $('clim-wind-panel').style.display = wd ? '' : 'none';
    if (!wd) return;
    const k = data.kind, mm = M[st.m], whos = ['ALL'].concat((data.rwy || []).map(r => r[0]).filter(r => wd.by[r]));
    const rw = whos.includes(st.rwy) ? st.rwy : 'ALL';      // the saved choice is kept for the measures that have it
    $('clim-wind-rwy').style.display = whos.length > 1 ? '' : 'none';
    $('clim-wind-rwy').innerHTML = whos.map(r => `<button type="button" class="snd-mode-btn${r === rw ? ' active' : ''}" data-r="${esc(r)}">${r === 'ALL' ? 'All runways' : esc(r)}</button>`).join('');
    $('clim-wind-rwy').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { st.rwy = b.dataset.r; lsSet('ms_clim_rwy', st.rwy); drawWind(); }));
    const cells = wd.by[rw] || [], tot = (wd.n || {})[rw] || 0;
    const S = Math.min(360, Math.max(240, $('clim-wind').parentElement.clientWidth - 20)), { g, w, h } = canvas('clim-wind', S);
    hit = hit.filter(hh => hh.el !== 'clim-wind');
    const cx = w / 2, cy = h / 2, R0 = S * 0.07, RR = S / 2 - 22, rings = data.wind_edges.length, dr = (RR - R0) / rings, sec = data.wind_sectors, da = 2 * Math.PI / sec;
    const asShare = k === 'c';                       // a count is shown as its share of the runway's landings
    const cls = k === 'cat' ? null : (wd.freq ? mm.freq : mm.cls)();
    const valOf = c => { const a = c.slice(2); if (wd.freq) return a[0]; if (asShare) return tot ? 100 * a[0] / tot : null; return primary(a); };
    const nOf = c => { const a = c.slice(2); return wd.freq ? a[1] : k === 'q' ? a[6] : k === 'e' ? a[2] : k === 'c' ? a[0] : k === 'h' ? a[2] : a[2]; };
    const ringLbl = i => (i + 1 < rings ? data.wind_edges[i] + '–' + (data.wind_edges[i + 1] - 1) : '≥ ' + data.wind_edges[i]) + ' kt';
    const DIR = d => ['N', 'NNE', 'ENE', 'E', 'ESE', 'SSE', 'S', 'SSW', 'WSW', 'W', 'WNW', 'NNW'][d];
    for (const c of cells) {
      const [di, si] = c, a = c.slice(2), v = valOf(c), n = nOf(c);
      let fill, alpha = 1;
      if (k === 'cat') { fill = rwyCol(data.cats[a[0]], a[0]); alpha = n < 5 ? 0.25 : 0.4 + 0.6 * Math.max(0, Math.min(1, (a[1][a[0]] - 30) / 60)); }
      else { fill = fillOf(cls, v); if (!wd.freq && !asShare && few(n)) alpha = 0.3; }
      g.fillStyle = fill; g.globalAlpha = alpha; g.beginPath();
      let tip;
      const desc = wd.freq ? `<b>${fmt(a[0], 2)} %</b> of the reports · ${nfmt(a[1])}` : asShare ? `<b>${fmt(v, 1)} %</b> of ${rw === 'ALL' ? 'the' : 'this runway\'s'} landings · ${nfmt(a[0])}` : describe(a);
      if (di < 0) {
        g.arc(cx, cy, R0 - 1, 0, 6.3); g.fill();
        tip = `<b>Calm or variable</b> (below ${data.wind_edges[0]} kt)<br>` + desc;
        hit.push({ el: 'clim-wind', cx, cy, r0: 0, r1: R0, a0: 0, a1: 7, tip });
      } else {
        const a0 = -Math.PI / 2 + (di - 0.5) * da, a1 = a0 + da, r0 = R0 + si * dr, r1 = r0 + dr;
        g.arc(cx, cy, r1 - 0.5, a0 + 0.012, a1 - 0.012); g.arc(cx, cy, r0 + 0.5, a1 - 0.012, a0 + 0.012, true); g.closePath(); g.fill();
        tip = `<b>Wind from ${DIR(di)} (${String((di * 30 + 345) % 360 + 1).padStart(3, '0')}–${String(di * 30 + 15).padStart(3, '0')}°), ${ringLbl(si)}</b><br>` + desc;
        hit.push({ el: 'clim-wind', cx, cy, r0, r1, a0, a1, tip });
      }
      g.globalAlpha = 1;
    }
    g.strokeStyle = BD(); g.lineWidth = 1; g.globalAlpha = 0.7;
    for (let i = 0; i <= rings; i++) { g.beginPath(); g.arc(cx, cy, R0 + i * dr, 0, 6.3); g.stroke(); }
    g.globalAlpha = 1; g.fillStyle = T3(); g.textAlign = 'center';
    [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]].forEach(([t, dx, dy]) => g.fillText(t, cx + dx * (RR + 11), cy + dy * (RR + 11)));
    g.textAlign = 'left'; g.font = '9.5px system-ui, sans-serif';
    for (let i = 0; i < rings; i += 1) { const a = -Math.PI / 2 + da / 2, r = R0 + (i + 0.5) * dr; g.fillStyle = light() ? '#0f172a' : '#e2e8f0'; g.globalAlpha = 0.75;
      g.fillText(i + 1 < rings ? String(data.wind_edges[i]) : data.wind_edges[i] + '+', cx + Math.cos(a) * r - 5, cy + Math.sin(a) * r); g.globalAlpha = 1; }
    const Sd = selOf();
    if (Sd && Sd.pts && Sd.pts.length) {                      // the METAR winds of the picked days, each at its direction and speed
      const E = data.wind_edges, top = E[rings - 1] + (E[rings - 1] - E[rings - 2]);
      g.save();
      Sd.pts.forEach((p, i) => {
        const j1 = ((i * 7919) % 97) / 97 - 0.5, j2 = ((i * 104729) % 89) / 89 - 0.5;      // a fixed scatter inside the report's own step (10°, 1 kt)
        let x, y;
        if (p[0] < 0 || p[1] < E[0]) { const rr = (R0 - 4) * Math.abs(j1) * 1.6, aa = j2 * 12.6; x = cx + Math.cos(aa) * rr; y = cy + Math.sin(aa) * rr; }
        else {
          let si = 0; while (si + 1 < rings && p[1] >= E[si + 1]) si++;
          const lo = E[si], hi = si + 1 < rings ? E[si + 1] : top, fr = Math.max(0.04, Math.min(0.96, (p[1] + 0.5 + j2 * 0.9 - lo) / (hi - lo)));
          const a = -Math.PI / 2 + (p[0] + j1 * 9) * Math.PI / 180, r = R0 + (si + fr) * dr;
          x = cx + Math.cos(a) * r; y = cy + Math.sin(a) * r;
        }
        g.beginPath(); g.arc(x, y, Sd.pts.length > 400 ? 1.6 : 2.4, 0, 6.3); g.fillStyle = INK(); g.globalAlpha = Sd.pts.length > 400 ? 0.7 : 0.95; g.fill();
        g.lineWidth = 0.9; g.strokeStyle = INKO(); g.stroke();
      });
      g.restore();
    }
    const hd = RWY_HDG[rw];
    if (hd != null) {                                  // where this runway's headwind comes from
      const a = -Math.PI / 2 + hd * Math.PI / 180;
      g.strokeStyle = T1(); g.lineWidth = 2; g.beginPath(); g.moveTo(cx + Math.cos(a) * (RR + 2), cy + Math.sin(a) * (RR + 2)); g.lineTo(cx + Math.cos(a) * (RR + 12), cy + Math.sin(a) * (RR + 12)); g.stroke();
      g.strokeStyle = T3(); g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(cx + Math.cos(a) * (RR + 2), cy + Math.sin(a) * (RR + 2));
      g.lineTo(cx - Math.cos(a) * (RR + 2), cy - Math.sin(a) * (RR + 2)); g.stroke(); g.setLineDash([]);
    }
    $('clim-wind-note').textContent = (wd.freq ? 'how often the wind blows from each direction and speed'
      : k === 'cat' ? 'the most used runway in each wind' : asShare ? 'where the landings' + (rw === 'ALL' ? '' : ' on ' + rw) + ' fall by wind'
      : (data.label + ' by the wind of the METAR')) + (hd != null ? ' · dashed: the runway, mark: its headwind side' : '') + ' · rings in kt, the wind blows from the edge'
      + (Sd && Sd.pts && Sd.pts.length ? ' · dots: the wind reports of the chosen ' + (Sd.span > 1 ? 'days' : 'day') + (Sd.pts_n > Sd.pts.length ? ' (every ' + Math.round(Sd.pts_n / Sd.pts.length) + (Math.round(Sd.pts_n / Sd.pts.length) === 2 ? 'nd' : Math.round(Sd.pts_n / Sd.pts.length) === 3 ? 'rd' : 'th') + ')' : '') : '');
    if (k === 'cat') $('clim-wind-leg').innerHTML = catLegend();
    else legend('clim-wind-leg', cls, (!wd.freq && !asShare) ? mm.zero : null, (!wd.freq && !asShare && data.min_n > 1) ? `<span class="clim-lg clim-faint">faint: fewer than ${data.min_n} ${k === 'h' ? 'hours' : 'landings'}</span>` : '');
  }

  // ── all together ────────────────────────────────────────────────────────────
  function render() {
    if (!data || !on) return;
    const k = data.kind, a = data.all || [], u = data.unit ? ' ' + data.unit : '';
    $('clim-title').textContent = data.label || '';
    $('clim-about').textContent = M[st.m].about;
    if (!data.n) {
      $('clim-status').textContent = 'No data for this measure in the period';
      ['clim-year', 'clim-hod', 'clim-mon'].forEach(id => canvas(id, 60));
      $('clim-rwy-panel').style.display = 'none'; $('clim-wind-panel').style.display = 'none'; $('clim-year-leg').innerHTML = ''; hit = []; $('clim-sel').style.display = 'none'; return;
    }
    const what = data.m === 'sfc' || data.m === 'gust' ? 'reports' : (k === 'h' || k === 's') ? 'hours' : 'landings';
    $('clim-status').innerHTML = `${nfmt(data.n)} ${what} · ${dmy(data.from)} – ${dmy(data.to)} · ` + (
      k === 'q' ? `median ${fmt(a[2])}${u}, 90 % below ${fmt(a[4])}${u}` : k === 'e' ? `${fmt(a[0], 2)} % (${nfmt(a[1])})` : k === 'c' ? `${fmt(a[0] / Math.max(1, data.ndays), 0)} a day`
      : k === 'h' ? `in ${fmt(a[0], 1)} % of the hours` : k === 's' ? `${fmt(a[0], 0)} %` : (data.cats || []).slice(0, 3).map((r, i) => `${r} ${fmt(a[1][i], 0)} %`).join(', '));
    drawYear(); selLine();
    const hl = data.hod.map(r => String(r[0]).padStart(2, '0')); hl.full = data.hod.map(r => String(r[0]).padStart(2, '0') + '–' + String((r[0] + 1) % 24).padStart(2, '0') + ' UTC');
    drawSeries('clim-hod', data.hod, hl, 'hod');
    const ml = data.mon.map((r, i) => { const [y, m] = r[0].split('-').map(Number); return MON[m - 1] + (m === 1 || i === 0 ? ' ' + String(y).slice(2) : ''); });
    ml.full = data.mon.map(r => { const [y, m] = r[0].split('-').map(Number); return MON[m - 1] + ' ' + y; });
    drawSeries('clim-mon', data.mon, ml, 'mon');
    $('clim-hod-note').textContent = k === 'q' ? 'line: median · bands: the middle half and 10–90 % · UTC' : k === 'c' ? 'landings in the hour on an average day · UTC'
      : k === 'cat' ? 'share of the hour\'s landings by runway · UTC' : k === 'h' ? 'share of the hours with it · UTC' : k === 's' ? 'share of the aircraft · UTC' : 'share of the hour\'s landings · UTC';
    $('clim-mon-note').textContent = k === 'q' ? 'line: median · bands: the middle half and 10–90 %' : k === 'c' ? 'landings in the month'
      : k === 'cat' ? 'share of the month\'s landings by runway' : k === 'h' ? 'share of the month\'s hours with it' : k === 's' ? 'share of the aircraft' : 'share of the month\'s landings';
    const S = selOf();
    if (S) {
      const dd = S.span > 1 ? 'days' : 'day';
      $('clim-hod-note').textContent += (k === 'cat' || (k === 'h' && S.span === 1)) ? ' · row of cells: the chosen ' + dd : ' · ◆ the chosen ' + dd;
      if (k !== 'cat' && k !== 'c') $('clim-mon-note').textContent += ' · ◆ the chosen ' + dd;
    }
    $('clim-hod-leg').innerHTML = k === 'cat' ? catLegend() : ''; $('clim-mon-leg').innerHTML = k === 'cat' ? catLegend() : '';
    drawRwy(); drawWind();
  }

  // ── the picked days: the line above the panels ─────────────────────────────
  function rankOf(ts) {                                  // where a day stands among the days of the period, by the year panel's value
    const rec = data.day.find(d => d[0] === ts); if (!rec) return null;
    const v = dayVal(rec); if (v == null) return null;
    const vals = data.day.map(dayVal).filter(x => x != null), hi = vals.filter(x => x > v).length + 1, lo = vals.filter(x => x < v).length + 1;
    return { v, hi, lo, n: vals.length };
  }
  function selLine() {
    const el = $('clim-sel');
    if (!sel) { el.style.display = 'none'; el.innerHTML = ''; return; }
    const S = selOf(), k = data.kind, u = data.unit ? ' ' + data.unit : '', A = data.all || [];
    let txt, rank = '';
    if (!S) txt = '…';
    else if (!S.n || !S.all) txt = 'no data for this measure';
    else {
      txt = selWords(S.all);
      if (k === 'q') txt += ` <span class="clim-sel-n">(normal: median ${fmt(A[2])}${u})</span>`;
      else if (k === 'e') txt += ` <span class="clim-sel-n">(normal: ${fmt(A[0], A[0] < 10 ? 2 : 1)} %)</span>`;
      else if (k === 'c') txt += (S.span > 1 ? ` · ${fmt(S.all[0] / Math.max(1, S.ndays), 0)} a day` : '') + ` <span class="clim-sel-n">(normal: ${fmt(A[0] / Math.max(1, data.ndays), 0)} a day)</span>`;
      else if (k === 'h') txt += ` <span class="clim-sel-n">(normal: in ${fmt(A[0], 1)} % of the hours)</span>`;
      else if (k === 's') txt += ` <span class="clim-sel-n">(normal: ${fmt(A[0], 0)} %)</span>`;
      if (k !== 'cat') {
        const words = r => (r.hi <= r.lo ? (r.hi === 1 ? 'the' : ord(r.hi)) + ' highest' : (r.lo === 1 ? 'the' : ord(r.lo)) + ' lowest') + ' of ' + nfmt(r.n) + ' days';
        if (S.span === 1) { const r = rankOf(sel.a); if (r && !(k === 'h' && !r.v)) rank = words(r); }
        else { let best = null; for (let t = sel.a; t <= sel.b; t += DAY) { const r = rankOf(t); if (r && r.v && (!best || r.hi < best.r.hi)) best = { t, r }; }
          if (best) rank = 'its highest day ' + dmy(best.t).replace(/ \d{4}$/, '') + ': ' + words(best.r); }
      }
    }
    const th = openDay && sel.b >= today0() - TH_DAYS * DAY;
    el.innerHTML = `<span class="clim-sel-d"><i>◆</i> ${esc(span(sel.a, sel.b))}${sel.b > sel.a ? ' <span class="clim-sel-n">· ' + ((sel.b - sel.a) / DAY + 1) + ' days</span>' : ''}</span>`
      + `<span class="clim-sel-t">${txt}</span>` + (rank ? `<span class="clim-sel-r">${rank}</span>` : '')
      + (th ? '<button type="button" class="snd-mode-btn" id="clim-sel-th" title="Open these days in the Time–height view">Time–height</button>' : '')
      + '<button type="button" class="snd-mode-btn clim-sel-x" id="clim-sel-x" title="Let go of the chosen days (Esc)">×</button>'
      + '<span class="clim-sel-h">← → another day · Shift + ← → longer or shorter · Esc</span>';
    el.style.display = '';
    $('clim-sel-x').onclick = () => pickDays(null);
    if (th) $('clim-sel-th').onclick = () => { const d = (sel.b - sel.a) / DAY + 1; openDay(ymd(sel.b), [24, 48, 72, 168, 336].find(hh => hh >= d * 24) || 336, st.m); };
  }
  function pickDays(p) {                                 // null lets go
    sel = p ? { a: Math.min(p.a, p.b), b: Math.max(p.a, p.b) } : null;
    if (!sel) { if (data) delete data.sel; render(); return; }
    drawYear(); selLine(); load();
  }
  // which day lies under a point of the year panel (null outside the days; days after today cannot be picked)
  function dayAt(x, y) {
    const G = yearGeo; if (!G || !data) return null;
    const i = Math.floor((y - G.Tp) / G.ch), d = Math.floor((x - G.L) / G.cw) + 1;
    if (i < 0 || i >= G.rows.length || d < 1) return null;
    const q = G.rows[i], yr = Math.floor(q / 12), mo = q % 12;
    if (d > new Date(Date.UTC(yr, mo + 1, 0)).getUTCDate()) return null;
    const ts = Date.UTC(yr, mo, d) / 1000;
    return ts > today0() ? null : ts;
  }
  const yc = $('clim-year');
  const ptOf = e => { const b = yc.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  yc.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !data || !data.n) return;
    const t = dayAt(...ptOf(e)); if (t == null) return;
    drag = { from: t, to: t, touch: e.pointerType === 'touch' };
    if (!drag.touch) { try { yc.setPointerCapture(e.pointerId); } catch (_) { /* old browser */ } e.preventDefault(); }
  });
  yc.addEventListener('pointermove', e => {
    if (!drag || drag.touch) return;                     // a finger scrolls the page: a tap picks one day
    const t = dayAt(...ptOf(e)); if (t == null || t === drag.to) return;
    drag.to = t; drawYear();
    tipEl.innerHTML = `<b>${esc(span(Math.min(drag.from, drag.to), Math.max(drag.from, drag.to)))}</b> · ${Math.abs(drag.to - drag.from) / DAY + 1} days`; tipEl.style.display = 'block';
  });
  const endDrag = e => {
    if (!drag) return;
    const d = drag; drag = null;
    if (e.type === 'pointercancel') { drawYear(); return; }
    if (d.touch) { const t = dayAt(...ptOf(e)); if (t !== d.from) return; }
    if (d.from === d.to) {
      if (sel && sel.a === d.from && sel.b === d.from) return pickDays(null);          // a second click lets go
      if (!data.day.some(r => r[0] === d.from)) { drawYear(); return; }                // a day without data
      return pickDays({ a: d.from, b: d.from });
    }
    pickDays({ a: d.from, b: d.to });
  };
  yc.addEventListener('pointerup', endDrag); yc.addEventListener('pointercancel', endDrag);
  document.addEventListener('keydown', e => {
    if (!on || !sel || e.ctrlKey || e.metaKey || e.altKey) return;
    const tg = e.target && e.target.tagName; if (tg === 'INPUT' || tg === 'SELECT' || tg === 'TEXTAREA') return;
    if (e.key === 'Escape') { e.preventDefault(); return pickDays(null); }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const s = e.key === 'ArrowLeft' ? -DAY : DAY, first = data && data.day.length ? data.day[0][0] : 0, last = today0();
    if (e.shiftKey) { const b = sel.b + s; if (b < sel.a || b > last || (b - sel.a) / DAY >= 366) return; return pickDays({ a: sel.a, b }); }
    if (sel.a + s < first || sel.b + s > last) return;
    pickDays({ a: sel.a + s, b: sel.b + s });
  });

  // ── tooltip ─────────────────────────────────────────────────────────────────
  const tipEl = $('clim-tip');
  function onMove(e) {
    const c = e.currentTarget, b = c.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    if (drag && !drag.touch && drag.from !== drag.to) { tipEl.style.left = Math.max(4, Math.min(window.innerWidth - tipEl.offsetWidth - 6, e.clientX + 14)) + 'px'; tipEl.style.top = (e.clientY + 16) + 'px'; return; }
    let f = null;
    for (const hh of hit) {
      if (hh.el !== c.id) continue;
      if (hh.cx != null) {
        const dx = x - hh.cx, dy = y - hh.cy, r = Math.hypot(dx, dy);
        if (r < hh.r0 || r >= hh.r1) continue;
        if (hh.a1 - hh.a0 < 6.2) { let a = Math.atan2(dy, dx); while (a < hh.a0) a += 2 * Math.PI; while (a >= hh.a0 + 2 * Math.PI) a -= 2 * Math.PI; if (a >= hh.a1) continue; }
        f = hh; break;
      } else if (x >= hh.x && x < hh.x + hh.w && y >= hh.y && y < hh.y + hh.h) { f = hh; break; }
    }
    if (!f) { tipEl.style.display = 'none'; return; }
    tipEl.innerHTML = f.tip; tipEl.style.display = 'block';
    const tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
    tipEl.style.left = Math.max(4, Math.min(window.innerWidth - tw - 6, e.clientX + 14)) + 'px';
    tipEl.style.top = Math.max(4, e.clientY + 16 + th > window.innerHeight ? e.clientY - th - 10 : e.clientY + 16) + 'px';
  }
  ['clim-year', 'clim-hod', 'clim-mon', 'clim-rwy', 'clim-wind'].forEach(id => { $(id).addEventListener('mousemove', onMove); $(id).addEventListener('mouseleave', () => { tipEl.style.display = 'none'; }); });

  // sounding.js: the view is shown / left; load (force: the Refresh button — otherwise an answer of the
  // last 10 minutes is drawn again without asking the server)
  function active(v) { on = !!v; tipEl.style.display = 'none'; }
  function start(force) {
    on = true; controls();
    if (!force && data && data.m === st.m && data.days_asked === st.days && Date.now() / 1000 - data.generated < 600 && (!sel || selOf())) render(); else load();
  }
  let rz = null;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(render, 120); });
  new MutationObserver(render).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  function init(o) { openDay = (o && o.openDay) || null; }
  window.SndClim = { init, load: start, render, active, state: st, pick: pickDays, dayAt, get sel() { return sel; }, get geo() { return yearGeo; }, get data() { return data; }, get hits() { return hit; } };
})();
