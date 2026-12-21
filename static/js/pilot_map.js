/**
 * pilot_map.js — the approach map of the full site's Pilot page (/pilot, from 21 Dec 2026).
 *
 * The right side of the wide Pilot page (from 1250 px of window width): EFHK in the
 * centre in the ATC style (no map tiles: airport outline, coast, the finals of all
 * six runway ends), and on every final that had landings in the page's Window
 *   – the wind band: one piece per 200 ft from 200 to 2 600 ft ABOVE THE RUNWAY,
 *     coloured by the median head / tailwind of the landings — /api/pilot/finals, the
 *     same calculation as Now's "Wind on final" card, so card and map agree;
 *   – the values at the card's heights (500 / 1 000 / 2 000 ft) beside it, head / tail
 *     and crosswind ("+3 · 17R": 17 kt from the right);
 *   – the turbulence (EDR) pieces of the landings on top (/api/windshear/edr-tracks).
 * Colours as on the Windshear page and the phone: the wind alone green / amber / red;
 * under the EDR lines blue / grey / violet; Tailwind: only the violet pieces.
 * No live traffic.  Independent of the tabs; it follows the Window select
 * (#app-pilot-min) and refreshes once a minute while the page is visible.
 * Research data — not for flight operations.
 */
const PilotMap = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* private mode */ } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const APT = [60.3172, 24.9633];
  const FT_PER_NM = 318.5;                       // the 3° path (collector/windshear.py GS_FT_PER_NM)
  const HOME_NM = 9.6;                           // the finals to 2 600 ft above the runway fit, with their values
  const RWY_NM = 9.2;                            // the runway's name on its final, just beyond the band's end (2 700 ft = 8.5 NM)
  const MIN_W = 1250;                            // narrower windows: no map (pilot.css hides it)
  const RAD = Math.PI / 180;

  const S = {
    wind: lsGet('ms_pilot_map_wind', 'hw'),      // off | hw | tw
    xw: lsGet('ms_pilot_map_xw', '1') === '1',
    edr: lsGet('ms_pilot_map_edr', '1') === '1',
    dep: lsGet('ms_pilot_map_dep', '0') === '1',
  };
  if (!['off', 'hw', 'tw'].includes(S.wind)) S.wind = 'hw';
  const D = { fin: null, edr: null, geo: null, min: 0, at: 0, err: false };
  let map = null, base = null, band = null, edrL = null, lbls = null, started = false, seq = 0;
  let footH = -1, moved = false, auto = false;      // moved: the user has zoomed or moved the map (then it is not re-fitted)

  const light = () => document.documentElement.dataset.theme === 'light';
  // the ATC style's map colours (static/js/atc_display.js PAL — that file is not loaded on this page)
  const pal = () => light() ? { bg: '#e2e4e7', apt: '#59626e', ils: '#2a4a7a', rnp: '#8a5a1c', coast: '#8d9bb0' }
                            : { bg: '#161a20', apt: '#5b6573', ils: '#46566a', rnp: '#6b5a3c', coast: '#36414e' };
  const minutes = () => { const v = parseInt(($('app-pilot-min') || {}).value || lsGet('ms_app_pilot_min', '60'), 10); return [30, 60, 120].includes(v) ? v : 60; };
  const perTxt = m => m === 120 ? '2 h' : m + ' min';
  const shown = () => { const el = $('pl-map'); return !!el && el.offsetWidth > 0; };

  // ── geometry (as the Windshear page's band: the piece lies on the drawn final) ──
  const brg = (a, b) => (Math.atan2(Math.sin((b[1] - a[1]) * RAD) * Math.cos(b[0] * RAD),
    Math.cos(a[0] * RAD) * Math.sin(b[0] * RAD) - Math.sin(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.cos((b[1] - a[1]) * RAD)) / RAD + 360) % 360;
  const nm = (a, b) => Math.hypot((a[0] - b[0]) * 60, (a[1] - b[1]) * 60 * Math.cos(a[0] * RAD));
  const dest = (o, b, d) => [o[0] + d * Math.cos(b * RAD) / 60, o[1] + d * Math.sin(b * RAD) / (60 * Math.cos(o[0] * RAD))];
  const efhk = () => ((D.geo && D.geo.ils && D.geo.ils.features) || []).filter(f => f.properties && f.properties.airport === 'EFHK');
  function finalLine(rw) {
    const out = (rw.hdg + 180) % 360;
    let best = null;
    for (const f of efhk()) {
      const c = f.geometry && f.geometry.type === 'LineString' ? f.geometry.coordinates : null;
      if (!c || c.length < 2) continue;
      const A = [c[0][1], c[0][0]], B = [c[c.length - 1][1], c[c.length - 1][0]];
      for (const [n, x] of [[A, B], [B, A]]) {
        const d0 = nm(rw.thr, n), b = brg(n, x), off = Math.abs(((b - out + 540) % 360) - 180);
        if (d0 <= 0.7 && off <= 15 && (!best || d0 < best.d0)) best = { o: n, brg: b, d0 };
      }
    }
    return best || { o: rw.thr, brg: out, d0: 0 };
  }
  const pxNm = () => 40075016.686 * Math.cos(APT[0] * RAD) / Math.pow(2, map.getZoom() + 8) / 1852;    // NM per pixel

  // ── colours (the Windshear page's) ──
  const kind = () => S.wind === 'hw' && S.edr ? 'hwu' : S.wind;
  function windCol(hw, k) {
    const lt = light();
    const vio = hw < -10 ? (lt ? '#6d28d9' : '#7c3aed') : hw < -5 ? (lt ? '#8b5cf6' : '#a78bfa') : null;
    if (k === 'tw') return vio;
    if (k === 'hwu') return vio || (hw > 5 ? (lt ? '#0284c7' : '#38bdf8') : (lt ? '#64748b' : '#94a3b8'));
    return hw > 5 ? (lt ? '#15803d' : '#4ade80') : hw < -5 ? (lt ? '#b91c1c' : '#f87171') : (lt ? '#a16207' : '#fbbf24');
  }
  const edrCol = v => v >= 0.45 ? '#ef4444' : v >= 0.20 ? '#fb923c' : v >= 0.10 ? '#facc15' : (light() ? '#059669' : '#34d399');
  const edrName = v => v >= 0.45 ? 'severe' : v >= 0.20 ? 'moderate' : v >= 0.10 ? 'light' : 'smooth';
  const kt = r => `${r > 0 ? '+' : r < 0 ? '\u2212' : ''}${Math.abs(r)}`;                 // whole knots from the server, as on the card
  const xwTxt = r => r ? `${Math.abs(r)}${r > 0 ? 'R' : 'L'}` : '0';
  const ft = h => h >= 1000 ? `${Math.floor(h / 1000)}\u202f${String(h % 1000).padStart(3, '0')}` : String(h);
  const hhmm = t => new Date(t * 1000).toISOString().slice(11, 16);

  // ── the map ──
  function initMap() {
    map = L.map('plm-map', { zoomSnap: 0.25, zoomDelta: 0.5, attributionControl: false, zoomControl: true, minZoom: 8, maxZoom: 13.5,
      maxBounds: L.latLngBounds(dest(APT, 225, 70), dest(APT, 45, 70)) });
    for (const [n, z] of [['plmBase', 405], ['plmBand', 415], ['plmEdr', 420]]) { map.createPane(n).style.zIndex = z; map.getPane(n).style.pointerEvents = 'none'; }
    base = L.layerGroup().addTo(map); band = L.layerGroup().addTo(map); edrL = L.layerGroup().addTo(map); lbls = L.layerGroup().addTo(map);
    const Home = L.Control.extend({ options: { position: 'topleft' }, onAdd() {
      const c = L.DomUtil.create('div', 'leaflet-bar ms-map-home'), a = L.DomUtil.create('a', 'plm-home', c);
      a.href = '#'; a.title = 'Back to the airport (default view)'; a.setAttribute('role', 'button'); a.setAttribute('aria-label', a.title);
      a.innerHTML = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">'
        + '<path d="M2.5 7.5 8 2.5l5.5 5M4 6.6V13.5h3V10h2v3.5h3V6.6" fill="none" stroke="currentColor" '
        + 'stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>';
      L.DomEvent.on(a, 'click', e => { L.DomEvent.stop(e); home(); }); L.DomEvent.disableClickPropagation(c); return c; } });
    map.addControl(new Home());
    home();
    map.on('zoomend', () => { drawBase(); drawData(); });      // the values and names stand a number of pixels from the lines
    map.on('movestart zoomstart', () => { if (!auto) moved = true; });
  }
  function home() {
    if (!map) return;
    auto = true;
    map.invalidateSize({ pan: false });
    map.fitBounds(L.latLngBounds(dest(APT, 225, HOME_NM * Math.SQRT2), dest(APT, 45, HOME_NM * Math.SQRT2)), { animate: false });
    auto = false; moved = false;
  }
  function drawBase() {
    if (!map) return;
    base.clearLayers();
    const P = pal();
    $('plm-map').style.background = P.bg;
    if (!D.geo) return;
    const r = L.canvas({ pane: 'plmBase', padding: 0.3 }), opt = st => ({ renderer: r, interactive: false, style: st });
    if (D.geo.coast) L.geoJSON(D.geo.coast, opt({ color: P.coast, weight: 1, opacity: 0.9, fill: false })).addTo(base);
    if (D.geo.apt) L.geoJSON(D.geo.apt, opt({ color: P.apt, weight: 1.5, opacity: 0.95, fill: false })).addTo(base);
    L.geoJSON({ type: 'FeatureCollection', features: efhk() }, opt(f => f.properties.approach_type === 'RNP'
      ? { color: P.rnp, weight: 1.5, opacity: 0.95, dashArray: '10 6', fill: false }
      : { color: P.ils, weight: 1.5, opacity: 0.95, dashArray: '6 5', fill: false })).addTo(base);
    // the runway names at the outer ends of the finals; brighter with landings in the window
    const ends = {};                               // per runway: the final's point nearest to the airport and its farthest
    for (const f of efhk()) for (const c of f.geometry.coordinates) {
      const p = [c[1], c[0]], d = nm(APT, p), k = f.properties.runway;
      if (!k) continue;
      const e = ends[k] || (ends[k] = { n: p, dn: d, f: p, df: d });
      if (d < e.dn) { e.n = p; e.dn = d; }
      if (d > e.df) { e.f = p; e.df = d; }
    }
    const used = new Set(((D.fin && D.fin.rwys) || []).map(x => x.rwy));
    // the names of a pair of parallel finals (0.9 NM apart) move to their outer sides when the map is small
    const push = Math.max(0, (50 - 0.94 / pxNm()) / 2) * pxNm();
    for (const [k, e] of Object.entries(ends)) {
      const b = brg(e.n, e.f), sd = /[LR]$/.test(k) ? (b + 180 + (/L$/.test(k) ? -90 : 90) + 360) % 360 : null;
      L.marker(dest(dest(e.n, b, RWY_NM), sd == null ? 0 : sd, sd == null ? 0 : push), { interactive: false, keyboard: false, pane: 'markerPane',
        icon: L.divIcon({ className: 'plm-rwy' + (used.has(k) ? ' on' : ''), iconSize: [48, 22], iconAnchor: [24, 11], html: `<span>${esc(k)}</span>` }) }).addTo(base);
    }
  }
  function drawData() {
    if (!map) return;
    band.clearLayers(); edrL.clearLayers(); lbls.clearLayers();
    const P = pal(), k = kind(), tw = k === 'tw', under = k !== 'hw' && k !== 'off';
    const ink = light() ? '#0b1220' : '#f1f5f9';
    const R = (D.fin && D.fin.rwys) || [];
    const rb = L.canvas({ pane: 'plmBand', padding: 0.3 });
    if (k !== 'off') {
      const off = Math.max(0.3, 26 * pxNm());                     // the values 26 px beside the band's centre line
      // a small map: the height on the value's own line (under 34 px per NM two-line values of 500 and
      // 1 000 ft would overlap); a very small one (under 21): no 500-ft value and a smaller type
      const ppn = 1 / pxNm(), one = ppn < 34, tiny = ppn < 21;
      for (const rw of R) {
        const ln = finalLine(rw), at = d => dest(ln.o, ln.brg, d - ln.d0);
        const side = (rw.hdg + (/L$/.test(rw.rwy) ? -90 : 90) + 360) % 360;      // the outer side of a pair of parallel finals
        const sx = Math.sin(side * RAD), edge = Math.abs(sx) < 0.35 ? 'c' : sx > 0 ? 'e' : 'w';
        const lbl = (h, v, col) => L.marker(dest(at(h / FT_PER_NM), side, off), { interactive: false, keyboard: false,
          icon: L.divIcon({ className: `plm-lbl plm-lbl-${edge}${one ? ' one' : ''}${tiny ? ' tiny' : ''}`, iconSize: [170, one ? 22 : 34], iconAnchor: [edge === 'e' ? 0 : edge === 'w' ? 170 : 85, 11],
            html: `<span style="color:${ink};border-color:${col}">${kt(v[0])}${S.xw ? ` \u00b7 ${xwTxt(v[1])}` : ''}</span><small>${ft(h)} ft</small>` }) }).addTo(lbls);
        let worst = null;
        for (const h of (D.fin.heights || [])) {
          const v = rw.h[String(h)];
          if (!v) continue;
          const col = windCol(v[3], k);
          if (!col) continue;
          const p = [at(Math.max(0, h - 100) / FT_PER_NM), at((h + 100) / FT_PER_NM)];
          if (!under) L.polyline(p, { renderer: rb, interactive: false, color: P.bg, weight: 19, opacity: 0.6, lineCap: 'butt' }).addTo(band);
          L.polyline(p, { renderer: rb, interactive: false, color: col, lineCap: 'butt',
            weight: tw ? 18 : under ? 22 : 14, opacity: tw ? 0.8 : under ? 0.6 : 0.95 }).addTo(band);
          if (tw && (!worst || v[3] < worst.v[3])) worst = { h, v };
        }
        if (tw) { if (worst) lbl(worst.h, worst.v, windCol(worst.v[3], 'tw')); }
        else {
          const hs = (D.fin.labels || []).filter(h => rw.h[String(h)]);
          for (const h of hs) { if (tiny && h === hs[0] && hs.length > 2) continue; const v = rw.h[String(h)]; lbl(h, v, windCol(v[3], k)); }
        }
      }
    }
    // the turbulence pieces of the window's landings (and departures), the strongest on top
    const ET = edrTracks();
    if (S.edr) {
      const re = L.canvas({ pane: 'plmEdr', padding: 0.3 }), SG = [];
      for (const t of ET) for (const g of t.seg) if (g.p && g.p.length > 1) SG.push(g);
      SG.sort((x, y) => x.e - y.e);
      for (const g of SG) {
        L.polyline(g.p, { renderer: re, interactive: false, color: P.bg, weight: 7, opacity: 0.6 }).addTo(edrL);
        L.polyline(g.p, { renderer: re, interactive: false, color: edrCol(g.e), weight: 4.5, opacity: 0.95 }).addTo(edrL);
      }
    }
    drawBox(ET);
  }
  function edrTracks() {
    const now = Date.now() / 1000, m = D.min || minutes();
    return (D.edr || []).filter(t => now - t.ts < m * 60 && (t.ph !== 'dep' || S.dep));
  }

  // ── the box, the key and the line above the map ──
  function drawBox(ET) {
    const box = $('plm-box'), key = $('plm-key'), sub = $('plm-sub');
    if (!box) return;
    const m = D.min || minutes(), k = kind(), R = (D.fin && D.fin.rwys) || [];
    if (sub) sub.textContent = D.err && !D.fin ? 'Could not load the map data.' : D.fin ? `last ${perTxt(m)} \u00b7 updated ${hhmm(D.fin.now)} UTC` : 'Loading\u2026';
    const vcol = k === 'hwu' ? 'hwu' : 'hw';
    let h = '';
    const dp = D.fin ? Object.entries(D.fin.dep || {}).sort((a, b) => b[1] - a[1]) : [];
    if (D.fin) {
      const w = D.fin.metar, bits = [];
      if (w && w.wspd != null) bits.push(`Surface wind (METAR ${hhmm(w.ts)}) <b>${w.wdir == null ? 'VRB' : String(w.wdir).padStart(3, '0') + '\u00b0'} ${w.wspd} kt${w.wgst ? ' G' + w.wgst : ''}</b>`);
      if (dp.length) bits.push(`Departures ${dp.map(([r, n]) => `<b>${esc(r)}</b> \u00d7${n}`).join(', ')}`);
      bits.push('<span class="plm-dim plm-note">heights above the runway \u00b7 medians of the landings</span>');
      h += `<div class="plm-sfc">${bits.join(' \u00b7 ')}</div>`;
    }
    if (D.fin && !R.length) h += `<div class="plm-dim">No landings with wind in the last ${perTxt(m)}.</div>`;
    h += '<div class="plm-rws">';
    for (const rw of R.slice(0, 3)) {
      h += `<div class="plm-rwb"><div class="plm-rw"><b>${esc(rw.rwy)}</b> \u00b7 ${rw.n} landing${rw.n === 1 ? '' : 's'}</div>`;
      if (k !== 'off') {
        const vals = (D.fin.labels || []).map(x => [x, rw.h[String(x)]]).filter(x => x[1])
          .map(([x, v]) => `<span class="plm-v"><small>${ft(x)} ft</small> <b style="color:${windCol(v[3], vcol) || 'inherit'}">${kt(v[0])}</b>${S.xw ? ` \u00b7 ${xwTxt(v[1])}` : ''}</span>`).join('');
        h += `<div class="plm-vals">${vals || '<span class="plm-dim">no wind values</span>'}</div>`;
        h += rw.min ? `<div>Strongest tailwind <b style="color:${windCol(rw.min.hw, vcol) || 'inherit'}">${Math.abs(Math.round(rw.min.hw))} kt</b> at ${ft(rw.min.h)} ft (${rw.min.ty ? esc(rw.min.ty) + ' ' : ''}${hhmm(rw.min.t)})</div>`
                    : '<div>No tailwind</div>';
      }
      if (S.edr) {
        let mx = null;
        for (const t of ET) if (t.ph !== 'dep' && t.rwy === rw.rwy) for (const g of t.seg) if (g.e != null && (!mx || g.e > mx.e)) mx = { e: g.e, a: g.a };
        if (mx) {
          const aal = Math.max(0, Math.round(((mx.a ? (mx.a[0] + mx.a[1]) / 2 : rw.elev) - rw.elev) / 100) * 100);
          h += `<div>Turbulence max <b style="color:${edrCol(mx.e)}">${mx.e.toFixed(2)} ${edrName(mx.e)}</b> at ${ft(aal)} ft</div>`;
        }
      }
      h += '</div>';
    }
    h += '</div>';
    if (R.length > 3) h += `<div class="plm-dim">and ${R.length - 3} more runway${R.length - 3 === 1 ? '' : 's'} on the map</div>`;
    box.innerHTML = h;
    if (key) {
      const sw = (c, n, cls) => `<span class="plm-ki"><i class="${cls}" style="background:${c}"></i>${n}</span>`;
      const tk = [sw(windCol(-7, 'tw'), 'tailwind 5\u201310 kt', 'b'), sw(windCol(-12, 'tw'), 'over 10 kt', 'b')];
      const wk = k === 'off' ? [] : k === 'tw' ? tk
        : k === 'hwu' ? [sw(windCol(8, 'hwu'), 'headwind > 5 kt', 'b'), sw(windCol(0, 'hwu'), '\u00b15 kt', 'b'), ...tk]
        : [sw(windCol(8, 'hw'), 'headwind > 5 kt', 'b'), sw(windCol(0, 'hw'), '\u00b15 kt', 'b'), sw(windCol(-8, 'hw'), 'tailwind > 5 kt', 'b')];
      const ek = S.edr ? [sw(edrCol(0), 'smooth', 'l'), sw(edrCol(0.1), 'light 0.10', 'l'), sw(edrCol(0.2), 'moderate 0.20', 'l'), sw(edrCol(0.45), 'severe 0.45', 'l')] : [];
      key.innerHTML = (wk.length ? `<div><b>Wind along the runway</b> ${wk.join(' ')}</div>` : '')
        + (S.xw && k !== 'off' ? '<div>Crosswind: <b>R</b> from the right, <b>L</b> from the left of an aircraft on final</div>' : '')
        + (ek.length ? `<div><b>Turbulence (EDR)</b> ${ek.join(' ')}</div>` : '')
        + '<div class="plm-res">Research data \u2014 not for flight operations</div>';
    }
    // the summary's height changed: the map got another size
    const fh = box.parentElement.offsetHeight;
    if (map && fh !== footH) { footH = fh; map.invalidateSize({ pan: false }); if (!moved) home(); }
  }
  function chips() {
    for (const b of document.querySelectorAll('#pl-map [data-plm]')) {
      const [k, v] = b.dataset.plm.split(':');
      const on = k === 'wind' ? S.wind === v : !!S[k];
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (k === 'xw') b.disabled = S.wind === 'off';
    }
  }

  // ── data ──
  async function load(force) {
    if (!started || !shown()) return;
    const m = minutes();
    if (!force && D.min === m && Date.now() - D.at < 55000) return;
    const my = ++seq;
    D.at = Date.now();
    if (D.min !== m) { D.fin = null; D.edr = null; D.min = m; drawBase(); drawData(); }
    const get = u => fetch(u, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
    try {
      const [fin, edr] = await Promise.all([get(`/api/pilot/finals?min=${m}`), get(`/api/windshear/edr-tracks?minutes=${m}`).catch(() => null)]);
      if (my !== seq) return;
      D.fin = fin; D.edr = Array.isArray(edr) ? edr : (D.edr || []); D.err = false;
    } catch (_) { if (my !== seq) return; D.err = true; D.at = 0; }
    drawBase(); drawData();
  }
  function size() {
    const el = $('pl-map'), sc = $('v-pilot');
    if (!el || !sc) return;
    if (window.innerWidth < MIN_W) return;
    // as tall as the page below the tab bar and the banner, so the whole map shows without scrolling
    // (it then stays at the top while the cards scroll)
    const top = el.parentElement.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
    el.style.height = Math.max(420, sc.clientHeight - top - 16) + 'px';
    if (map) { if (moved) map.invalidateSize({ pan: false }); else home(); }
  }
  async function start() {
    if (started || !window.L || !$('plm-map') || window.innerWidth < MIN_W) return;
    started = true;
    size();
    initMap();
    chips(); drawBase(); drawData();
    try {
      const [ils, apt, coast] = await Promise.all(['efhk_ils', 'efhk_apt', 'efhk_coast']
        .map(n => fetch(`/overlays/${n}.geojson`).then(r => r.ok ? r.json() : null).catch(() => null)));
      D.geo = { ils, apt, coast };
    } catch (_) { D.geo = {}; }
    drawBase(); drawData();
    load(true);
  }
  function init() {
    const el = $('pl-map');
    if (!el) return;
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-plm]');
      if (!b || b.disabled) return;
      const [k, v] = b.dataset.plm.split(':');
      if (k === 'wind') { S.wind = v; lsSet('ms_pilot_map_wind', v); }
      else { S[k] = !S[k]; lsSet('ms_pilot_map_' + k, S[k] ? '1' : '0'); }
      chips(); drawData();
    });
    const sel = $('app-pilot-min');
    if (sel) sel.addEventListener('change', () => setTimeout(() => load(true), 0));
    let rt = null;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (!started) start(); else { size(); load(); } }, 150); });
    setInterval(() => { if (!document.hidden) load(); }, 60e3);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
    new MutationObserver(() => { drawBase(); drawData(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    chips();
    start();
  }
  return { init, home, _state: () => ({ S, D, started }) };
})();
