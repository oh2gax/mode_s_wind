/**
 * stats_climate.js — the Climate tab of the Statistics page (from 2026-12-28).
 *
 * "What is normal here": one measure at a time (/api/stats/climate →
 * web/api/climate.py), shown as
 *   the year at a glance   one cell per UTC day (months down, days across)
 *   by hour of the day     UTC
 *   by month
 *   by runway              the landing runway
 *   by the surface wind    direction × speed of the airport's METAR, for all
 *                          landings or one runway
 * The Sounding page's Calendar shows single hours of the last weeks; this is
 * the long view, from the landings (kept without limit), the METARs and the
 * hourly boundary layer.  Landings only.
 *
 * The tab is switched by stats.js (document event "mst-climate", detail.on).
 * Kinds of measure (the server's): q a quantity per landing / report, e the
 * share of landings with an event, c a count, cat the runway in use, h an
 * hourly feature (share of the hours and its strength), s a share from counts.
 */
(function () {
  const $ = id => document.getElementById(id);
  if (!$('mst-climate')) return;
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* private mode */ } };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const light = () => document.documentElement.dataset.theme === 'light';
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const GNSS = !!window.MST_GNSS;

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
  const ORDER = ['edr', 'aci', 'ws', 'ga', 'land', 'rwyuse', 'llj', 'inv', 'sfc', 'gust'].concat(GNSS ? ['jam'] : []);
  const LABEL = { edr: 'Turbulence', aci: 'ACI', ws: 'Windshear', ga: 'Go-arounds', land: 'Landings', rwyuse: 'Runway in use', llj: 'Low-level jet',
                  inv: 'Inversion', sfc: 'Surface wind', gust: 'Gust', jam: 'GNSS' };
  const ZERO = () => (light() ? '#dbe3ec' : '#1f2c3b');
  const fillOf = (cls, v) => { if (v == null) return null; if (v < cls[0][0]) return ZERO(); let c = cls[0][1]; for (const k of cls) if (v >= k[0]) c = k[1]; return c; };

  const st = { m: lsGet('ms_clim_m', 'edr'), days: parseInt(lsGet('ms_clim_days', '365'), 10), stat: lsGet('ms_clim_stat', 'p50'), rwy: lsGet('ms_clim_rwy', 'ALL') };
  if (!ORDER.includes(st.m)) st.m = 'edr';
  if (![365, 730, 0].includes(st.days)) st.days = 365;
  let on = false, data = null, seqNo = 0, hit = [];        // hit: [{el, x, y, w, h | cx, cy, …, tip}] for the tooltips

  const fmt = (v, nd) => (v == null ? '–' : Number(v).toFixed(nd == null ? (data ? data.digits : 0) : nd));
  const nfmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009');
  const dmy = ts => { const d = new Date(ts * 1000); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };

  // ── controls ────────────────────────────────────────────────────────────────
  function controls() {
    $('mcl-measures').innerHTML = ORDER.map(k => `<button type="button" class="gps-zone-btn${k === st.m ? ' active' : ''}" data-m="${k}">${LABEL[k]}</button>`).join('');
    $('mcl-measures').querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.m === st.m) return;
      st.m = b.dataset.m; lsSet('ms_clim_m', st.m); controls(); load();
    }));
    $('mcl-period').querySelectorAll('button').forEach(b => {
      b.classList.toggle('active', parseInt(b.dataset.days, 10) === st.days);
      b.onclick = () => { st.days = parseInt(b.dataset.days, 10); lsSet('ms_clim_days', String(st.days)); controls(); load(); };
    });
    $('mcl-stat').style.display = $('mcl-stat-lbl').style.display = M[st.m].stat ? '' : 'none';
    $('mcl-stat').querySelectorAll('button').forEach(b => {
      b.classList.toggle('active', b.dataset.stat === st.stat);
      b.onclick = () => { st.stat = b.dataset.stat; lsSet('ms_clim_stat', st.stat); controls(); render(); };
    });
  }

  async function load() {
    const my = ++seqNo;
    $('mcl-status').textContent = 'Loading…';
    try {
      const r = await fetch(`/api/stats/climate?m=${encodeURIComponent(st.m)}&days=${st.days}`);
      if (!r.ok) throw new Error(r.status);
      const d = await r.json();
      if (my !== seqNo) return;
      data = d; render();
    } catch (e) {
      if (my === seqNo) $('mcl-status').textContent = 'Could not load the data — try again';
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
    $(elId).innerHTML = (zero ? `<span class="mst-legend"><i style="background:${ZERO()}"></i>${esc(zero)}</span>` : '')
      + cls.map(k => `<span class="mst-legend"><i style="background:${k[1]}"></i>${esc(k[2])}</span>`).join('') + (extra || '');
  }
  const catLegend = () => (data.cats || []).map((r, i) => `<span class="mst-legend"><i style="background:${rwyCol(r, i)}"></i>${esc(r)}</span>`).join('');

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
    const dayVal = d => {
      const a = d.slice(1);
      if (k === 'q') return st.stat === 'p90' ? a[4] : st.stat === 'max' ? a[5] : a[2];
      if (k === 'e') return st.m === 'ga' ? a[1] : a[0];
      if (k === 'c') return a[0];
      if (k === 'h') return a[4] == null ? 0 : a[4];      // the day's strongest
      if (k === 's') return a[0];
      return null;
    };
    const L = 70, Tp = 18, ch = 17, { g, w } = canvas('mcl-year', Tp + rows.length * ch + 6);
    const cw = Math.max(10, Math.min(26, Math.floor((w - L - 6) / 31)));
    g.fillStyle = T3(); g.textAlign = 'center';
    for (let d = 1; d <= 31; d++) if (d === 1 || d % 5 === 0) g.fillText(String(d), L + (d - 0.5) * cw, 8);
    hit = hit.filter(hh => hh.el !== 'mcl-year');
    rows.forEach((q, i) => {
      const y = Tp + i * ch, yr = Math.floor(q / 12), mo = q % 12, nd = new Date(Date.UTC(yr, mo + 1, 0)).getUTCDate();
      g.fillStyle = T3(); g.textAlign = 'right';
      g.fillText(MON[mo] + (mo === 0 || i === 0 || i === rows.length - 1 ? ' ' + yr : ''), L - 8, y + ch / 2);
      for (let d = 1; d <= nd; d++) {
        const rec = byMonth[q] && byMonth[q][d], x = L + (d - 1) * cw;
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
        hit.push({ el: 'mcl-year', x, y, w: cw - 1, h: ch - 1, tip });
      }
    });
    const what = k === 'q' ? ({ p50: 'the day\'s median', p90: 'the day\'s 90 % value', max: 'the day\'s highest' })[st.stat]
      : k === 'e' ? (st.m === 'ga' ? 'go-arounds of the day' : 'share of the day\'s landings') : k === 'c' ? 'landings of the day'
      : k === 'h' ? 'the day\'s strongest' : k === 's' ? 'share of the day\'s aircraft' : 'the day\'s most used runway';
    $('mcl-year-note').textContent = what + ' · UTC days';
    if (k === 'cat') $('mcl-year-leg').innerHTML = catLegend();
    else legend('mcl-year-leg', cls, mm.zero);
  }

  // ── 2 and 3. by hour of the day, by month ───────────────────────────────────
  function drawSeries(id, rows, labels, where) {
    const k = data.kind, { g, w, h } = canvas(id, 210), L = 38, R = 8, Tp = 8, B = 22, pw = w - L - R, ph = h - Tp - B;
    hit = hit.filter(hh => hh.el !== id);
    if (!rows.length) { g.fillStyle = T3(); g.textAlign = 'center'; g.fillText('No data', w / 2, h / 2); return; }
    const n = rows.length, bw = pw / n;
    let ymax;
    if (k === 'q') ymax = niceMax(Math.max(...rows.map(r => r[5])) * 1.05);
    else if (k === 'cat') ymax = 100;
    else {
      // a share is scaled by the bars that rest on enough samples (a bar on a handful can be 100 %) and never beyond 100 %
      const nOf = r => (k === 'e' || k === 'h' ? r[3] : 1e9), ok = rows.filter(r => !few(nOf(r)));
      ymax = niceMax(Math.max(...(ok.length ? ok : rows).map(r => primary(r.slice(1), where) || 0)) * 1.08);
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
    rows.forEach((r, i) => hit.push({ el: id, x: L + i * bw, y: Tp, w: bw, h: ph + B, tip: `<b>${esc(labels.full ? labels.full[i] : labels[i])}</b><br>` + describe(r.slice(1), where) }));
  }

  // ── 4. by runway ────────────────────────────────────────────────────────────
  function drawRwy() {
    const k = data.kind, rows = data.rwy || [];
    $('mcl-rwy-panel').style.display = data.rwy ? '' : 'none';
    if (!data.rwy) return;
    const rh = 26, { g, w } = canvas('mcl-rwy', Math.max(60, rows.length * rh + 26)), L = 46, R = 112, pw = w - L - R;
    hit = hit.filter(hh => hh.el !== 'mcl-rwy');
    let xmax;
    if (k === 'q') xmax = niceMax(Math.max(...rows.map(r => r[5])) * 1.05);
    else if (k === 'e') xmax = niceMax(Math.max(...rows.map(r => r[1])) * 1.1);
    else xmax = niceMax(Math.max(...rows.map(r => r[r.length - 1])) * 1.05);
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
      hit.push({ el: 'mcl-rwy', x: 0, y, w, h: rh, tip: `<b>Runway ${esc(r[0])}</b> · ${fmt(a[a.length - 1], 1)} % of the landings<br>` + (k === 'cat' ? `${nfmt(a[2])} landings` : describe(a)) });
    });
    $('mcl-rwy-note').textContent = k === 'q' ? 'box: the middle half · line: 10–90 % · mark: median · right: median and landings'
      : k === 'e' ? 'share of the runway\'s landings · right: share and landings' : 'share of all landings · right: share and landings';
  }

  // ── 5. by the surface wind ──────────────────────────────────────────────────
  function drawWind() {
    const wd = data.wind;
    $('mcl-wind-panel').style.display = wd ? '' : 'none';
    if (!wd) return;
    const k = data.kind, mm = M[st.m], whos = ['ALL'].concat((data.rwy || []).map(r => r[0]).filter(r => wd.by[r]));
    const sel = whos.includes(st.rwy) ? st.rwy : 'ALL';      // the saved choice is kept for the measures that have it
    $('mcl-wind-rwy').style.display = whos.length > 1 ? '' : 'none';
    $('mcl-wind-rwy').innerHTML = whos.map(r => `<button type="button" class="gps-zone-btn${r === sel ? ' active' : ''}" data-r="${esc(r)}">${r === 'ALL' ? 'All runways' : esc(r)}</button>`).join('');
    $('mcl-wind-rwy').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { st.rwy = b.dataset.r; lsSet('ms_clim_rwy', st.rwy); drawWind(); }));
    const cells = wd.by[sel] || [], tot = (wd.n || {})[sel] || 0;
    const S = Math.min(360, Math.max(240, $('mcl-wind').parentElement.clientWidth - 20)), { g, w, h } = canvas('mcl-wind', S);
    hit = hit.filter(hh => hh.el !== 'mcl-wind');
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
      const desc = wd.freq ? `<b>${fmt(a[0], 2)} %</b> of the reports · ${nfmt(a[1])}` : asShare ? `<b>${fmt(v, 1)} %</b> of ${sel === 'ALL' ? 'the' : 'this runway\'s'} landings · ${nfmt(a[0])}` : describe(a);
      if (di < 0) {
        g.arc(cx, cy, R0 - 1, 0, 6.3); g.fill();
        tip = `<b>Calm or variable</b> (below ${data.wind_edges[0]} kt)<br>` + desc;
        hit.push({ el: 'mcl-wind', cx, cy, r0: 0, r1: R0, a0: 0, a1: 7, tip });
      } else {
        const a0 = -Math.PI / 2 + (di - 0.5) * da, a1 = a0 + da, r0 = R0 + si * dr, r1 = r0 + dr;
        g.arc(cx, cy, r1 - 0.5, a0 + 0.012, a1 - 0.012); g.arc(cx, cy, r0 + 0.5, a1 - 0.012, a0 + 0.012, true); g.closePath(); g.fill();
        tip = `<b>Wind from ${DIR(di)} (${String((di * 30 + 345) % 360 + 1).padStart(3, '0')}–${String(di * 30 + 15).padStart(3, '0')}°), ${ringLbl(si)}</b><br>` + desc;
        hit.push({ el: 'mcl-wind', cx, cy, r0, r1, a0, a1, tip });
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
    const hd = RWY_HDG[sel];
    if (hd != null) {                                  // where this runway's headwind comes from
      const a = -Math.PI / 2 + hd * Math.PI / 180;
      g.strokeStyle = T1(); g.lineWidth = 2; g.beginPath(); g.moveTo(cx + Math.cos(a) * (RR + 2), cy + Math.sin(a) * (RR + 2)); g.lineTo(cx + Math.cos(a) * (RR + 12), cy + Math.sin(a) * (RR + 12)); g.stroke();
      g.strokeStyle = T3(); g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(cx + Math.cos(a) * (RR + 2), cy + Math.sin(a) * (RR + 2));
      g.lineTo(cx - Math.cos(a) * (RR + 2), cy - Math.sin(a) * (RR + 2)); g.stroke(); g.setLineDash([]);
    }
    $('mcl-wind-note').textContent = (wd.freq ? 'how often the wind blows from each direction and speed'
      : k === 'cat' ? 'the most used runway in each wind' : asShare ? 'where the landings' + (sel === 'ALL' ? '' : ' on ' + sel) + ' fall by wind'
      : (data.label + ' by the wind of the METAR')) + (hd != null ? ' · dashed: the runway, mark: its headwind side' : '') + ' · rings in kt, the wind blows from the edge';
    if (k === 'cat') $('mcl-wind-leg').innerHTML = catLegend();
    else legend('mcl-wind-leg', cls, (!wd.freq && !asShare) ? mm.zero : null, (!wd.freq && !asShare && data.min_n > 1) ? `<span class="mst-legend mcl-faint">faint: fewer than ${data.min_n} ${k === 'h' ? 'hours' : 'landings'}</span>` : '');
  }

  // ── all together ────────────────────────────────────────────────────────────
  function render() {
    if (!data || !on) return;
    const k = data.kind, a = data.all || [], u = data.unit ? ' ' + data.unit : '';
    $('mcl-title').textContent = data.label || '';
    $('mcl-about').textContent = M[st.m].about;
    if (!data.n) {
      $('mcl-status').textContent = 'No data for this measure in the period';
      ['mcl-year', 'mcl-hod', 'mcl-mon'].forEach(id => canvas(id, 60));
      $('mcl-rwy-panel').style.display = 'none'; $('mcl-wind-panel').style.display = 'none'; $('mcl-year-leg').innerHTML = ''; hit = []; return;
    }
    const what = data.m === 'sfc' || data.m === 'gust' ? 'reports' : (k === 'h' || k === 's') ? 'hours' : 'landings';
    $('mcl-status').innerHTML = `${nfmt(data.n)} ${what} · ${dmy(data.from)} – ${dmy(data.to)} · ` + (
      k === 'q' ? `median ${fmt(a[2])}${u}, 90 % below ${fmt(a[4])}${u}` : k === 'e' ? `${fmt(a[0], 2)} % (${nfmt(a[1])})` : k === 'c' ? `${fmt(a[0] / Math.max(1, data.ndays), 0)} a day`
      : k === 'h' ? `in ${fmt(a[0], 1)} % of the hours` : k === 's' ? `${fmt(a[0], 0)} %` : (data.cats || []).slice(0, 3).map((r, i) => `${r} ${fmt(a[1][i], 0)} %`).join(', '));
    drawYear();
    const hl = data.hod.map(r => String(r[0]).padStart(2, '0')); hl.full = data.hod.map(r => String(r[0]).padStart(2, '0') + '–' + String((r[0] + 1) % 24).padStart(2, '0') + ' UTC');
    drawSeries('mcl-hod', data.hod, hl, 'hod');
    const ml = data.mon.map((r, i) => { const [y, m] = r[0].split('-').map(Number); return MON[m - 1] + (m === 1 || i === 0 ? ' ' + String(y).slice(2) : ''); });
    ml.full = data.mon.map(r => { const [y, m] = r[0].split('-').map(Number); return MON[m - 1] + ' ' + y; });
    drawSeries('mcl-mon', data.mon, ml, 'mon');
    $('mcl-hod-note').textContent = k === 'q' ? 'line: median · bands: the middle half and 10–90 % · UTC' : k === 'c' ? 'landings in the hour on an average day · UTC'
      : k === 'cat' ? 'share of the hour\'s landings by runway · UTC' : k === 'h' ? 'share of the hours with it · UTC' : k === 's' ? 'share of the aircraft · UTC' : 'share of the hour\'s landings · UTC';
    $('mcl-mon-note').textContent = k === 'q' ? 'line: median · bands: the middle half and 10–90 %' : k === 'c' ? 'landings in the month'
      : k === 'cat' ? 'share of the month\'s landings by runway' : k === 'h' ? 'share of the month\'s hours with it' : k === 's' ? 'share of the aircraft' : 'share of the month\'s landings';
    $('mcl-hod-leg').innerHTML = k === 'cat' ? catLegend() : ''; $('mcl-mon-leg').innerHTML = k === 'cat' ? catLegend() : '';
    drawRwy(); drawWind();
  }

  // ── tooltip ─────────────────────────────────────────────────────────────────
  const tipEl = $('mcl-tip');
  function onMove(e) {
    const c = e.currentTarget, b = c.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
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
  ['mcl-year', 'mcl-hod', 'mcl-mon', 'mcl-rwy', 'mcl-wind'].forEach(id => { $(id).addEventListener('mousemove', onMove); $(id).addEventListener('mouseleave', () => { tipEl.style.display = 'none'; }); });

  document.addEventListener('mst-climate', e => {
    on = !!(e.detail && e.detail.on);
    tipEl.style.display = 'none';
    if (on) { controls(); if (data && data.m === st.m && data.days_asked === st.days && Date.now() / 1000 - data.generated < 600) render(); else load(); }
  });
  let rz = null;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(render, 120); });
  new MutationObserver(render).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  window.MstClimate = { state: st, get data() { return data; }, get hits() { return hit; }, render, load };
})();
