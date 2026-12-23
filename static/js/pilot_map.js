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
 * More heights (from 23 Dec 2026, off by default): a value at every 200-ft height that fits
 * at the map's zoom instead of the three.
 * Traffic (from 22 Dec 2026, off by default): the live aircraft as on the Windshear
 * page's map with ATC labels — a button stepping Off → ILS Only → Departures →
 * All 30NM → All 100NM (/api/windshear/state?lite=1&map=1…, every 5 s), drawn with
 * atc_display.js: open squares, history plots, a 1-min speed vector, three-line full
 * labels (callsign / level, trend and the selected altitude / speed and type)
 * with leader lines kept apart from each other and from the wind values.
 * Independent of the tabs; it follows the Window select (#app-pilot-min) and refreshes
 * once a minute while the page is visible.
 * The phone view (/app, from 23 Dec 2026): the same map under the cards of the Pilot view's Now
 * tab (markup web/templates/_pilot_map.html, class pl-map-ph); loaded by app_pilot.js with
 * Leaflet and atc_display.js when the tab is first opened, shown and hidden with show().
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
    traffic: lsGet('ms_pilot_map_traffic', 'off'),      // off | ils | dep | all | all100
    more: lsGet('ms_pilot_map_more', '0') === '1',       // values at every 200 ft that fits at the zoom (from 2026-12-23)
  };
  if (!['off', 'hw', 'tw'].includes(S.wind)) S.wind = 'hw';
  const TR_MODES = ['off', 'ils', 'dep', 'all', 'all100'];
  const TR_TXT = { off: 'Off', ils: 'ILS Only', dep: 'Departures', all: 'All 30NM', all100: 'All 100NM' };
  const TR_Q = { ils: '', dep: '&near=1', all: '&near=1&nm=30&alt=all', all100: '&near=1&nm=100&alt=all' };
  if (!TR_MODES.includes(S.traffic)) S.traffic = 'off';
  const ATC = typeof AtcDisplay !== 'undefined' ? AtcDisplay : null;      // the labels need atc_display.js
  const T = { ac: [], hist: {}, pos: {}, layer: null, at: 0, seq: 0, timer: null };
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
  // the phone view (from 2026-12-23): the same map under the cards of the Now tab, as wide as the
  // screen; app_pilot.js shows and hides it (show()), its height comes from pilot.css
  const PH = () => { const el = $('pl-map'); return !!el && el.classList.contains('pl-map-ph'); };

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
    map.on('zoomend', drawBase);                               // the values and names stand a number of pixels from the lines
    map.on('moveend', drawData);                               // (also after a zoom) the values keep inside the map's edges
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
      const placed = [];                                          // the boxes of the values of the finals already done (container px)
      // the wind bands of the finals as boxes along them: a value should not lie on another final's band
      const bands = [];
      for (const rw of R) {
        const ln = finalLine(rw), stepNm = Math.max(0.15, 9 * pxNm());
        for (let d = 0; d <= 2700 / FT_PER_NM; d += stepNm) {
          const p = map.latLngToContainerPoint(dest(ln.o, ln.brg, d - ln.d0));
          bands.push({ rwy: rw.rwy, x: p.x - 9, y: p.y - 9, w: 18, h: 18 });
        }
      }
      for (const rw of R) {
        const ln = finalLine(rw), at = d => dest(ln.o, ln.brg, d - ln.d0);
        const outer = (rw.hdg + (/L$/.test(rw.rwy) ? -90 : 90) + 360) % 360;     // the outer side of a pair of parallel finals
        const edgeOf = sd => { const sx = Math.sin(sd * RAD); return Math.abs(sx) < 0.35 ? 'c' : sx > 0 ? 'e' : 'w'; };
        // Where the values of this final stand (from 2026-12-23; with the parallel final and the
        // other finals in mind from that evening, when the values of 04L and 04R stood on each
        // other on the phone).  By default on the outer side, on a small map with the height after
        // the value (one line).  The other ways — the height under the value again (narrower; on a
        // small map then without the 500-ft value), the other side of the final — are taken when
        // they keep more of the values inside the map and clear of the values of the finals already
        // done and of the other finals' wind bands.  Never the other side when the parallel final has
        // values too: they would stand on each other.  Counted for the card's three heights that are inside the map, with the text's
        // width estimated; a value may be pushed in from the edge by up to 26 px (nudge, below).
        const twin = rw.rwy.replace(/[LR]$/, c => c === 'L' ? 'R' : 'L');
        const twinOn = twin !== rw.rwy && R.some(x => x.rwy === twin);
        const sz = map.getSize();
        const wEst = (h, v, line1) => (kt(v[0]).length + (S.xw ? 3 + xwTxt(v[1]).length : 0)) * (tiny ? 8 : 9.2) + 10 + (line1 ? (ft(h).length + 3) * 6.2 + 6 : 0);
        const want1 = one || (S.more && !tw);                    // More heights: one line, to fit more of them
        const hsL = (D.fin.labels || []).filter(h => rw.h[String(h)]);
        const lay = (sd, line1, pen) => {
          const eg = edgeOf(sd), bh = line1 ? 22 : tiny ? 31 : 36, boxes = [];
          let score = pen;
          hsL.forEach((h, i) => {
            if (!S.more && !tw && (tiny || (want1 && !line1)) && i === 0 && hsL.length > 2) return;      // the 500-ft value is not drawn
            const v = rw.h[String(h)], p = map.latLngToContainerPoint(dest(at(h / FT_PER_NM), sd, off));
            if (p.x < 0 || p.x > sz.x || p.y < 0 || p.y > sz.y) return;
            const w = wEst(h, v, line1);
            let x0 = eg === 'e' ? p.x : eg === 'w' ? p.x - w : p.x - w / 2;
            const n = eg === 'c' ? 0 : Math.min(26, Math.max(0, eg === 'w' ? 3 - x0 : x0 + w - (sz.x - 3)));
            x0 += eg === 'w' ? n : -n;
            const bx = { x: x0, y: p.y - 11, w, h: bh };
            const on = q => bx.x < q.x + q.w && q.x < bx.x + bx.w && bx.y < q.y + q.h && q.y < bx.y + bx.h;
            score += n * 0.04 + (x0 < 2 || x0 + w > sz.x - 2 ? 4 : 0) + (placed.some(on) ? 6 : 0)
              + (bands.some(q => q.rwy !== rw.rwy && q.rwy !== twin && on(q)) ? 3 : 0);
            boxes.push(bx);
          });
          return { sd, line1, boxes, score };
        };
        const inner = (outer + 180) % 360;
        const mh = S.more && !tw;                                 // More heights: rather the other side than two lines (fewer values fit)
        const ways = [lay(outer, want1, 0)];
        if (one) ways.push(lay(outer, false, mh ? 3 : 1));
        if (!twinOn && edgeOf(outer) !== 'c') { ways.push(lay(inner, want1, mh ? 1 : 2)); if (one) ways.push(lay(inner, false, mh ? 4 : 3)); }
        const way = ways.reduce((x, y) => (y.score < x.score ? y : x));
        placed.push(...way.boxes);
        const side = way.sd, o1 = way.line1, edge = edgeOf(side);
        const two = want1 && !o1;                                 // two lines on a small map: no room for the 500-ft value
        // a value that still reaches over the edge is pushed in along its line, at most 26 px (to the
        // band's edge), while its point is inside the map
        const nudge = (ll, h, v) => {
          if (edge === 'c') return 0;
          const p = map.latLngToContainerPoint(ll), w = wEst(h, v, o1);
          if (p.x < 0 || p.x > sz.x || p.y < 0 || p.y > sz.y) return 0;
          return Math.round(Math.min(26, Math.max(0, edge === 'w' ? 3 - (p.x - w) : p.x + w - (sz.x - 3))));
        };
        const lbl = (h, v, col, ll = dest(at(h / FT_PER_NM), side, off), nx = nudge(ll, h, v)) => L.marker(ll, { interactive: false, keyboard: false,
          icon: L.divIcon({ className: `plm-lbl plm-lbl-${edge}${o1 ? ' one' : ''}${tiny ? ' tiny' : ''}`, iconSize: [170, o1 ? 22 : 34], iconAnchor: [edge === 'e' ? nx : edge === 'w' ? 170 - nx : 85, 11],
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
        else if (S.more) {
          // More heights (from 2026-12-23): a value at every 200-ft height that fits at the map's zoom.
          // When the 200-ft heights have room side by side they are all shown (200 … 2 600 ft); until
          // then first the three of the card (500, 1 000, 2 000 ft) and of the others, from the lowest,
          // those that do not stand on a value already placed.  Zooming in makes room.
          const pt = h => map.latLngToLayerPoint(dest(at(h / FT_PER_NM), side, off));
          const need = o1 ? 23 : tiny ? 32 : 37;                // the height of a value: one line, or two
          const hit = (p, q) => Math.abs(q.y - p.y) < need && Math.abs(q.x - p.x) < 176;
          const grid = (D.fin.heights || []).filter(h => rw.h[String(h)]), first = (D.fin.labels || []).filter(h => rw.h[String(h)]);
          const order = !hit(pt(1000), pt(1200)) ? grid : first.concat(grid.filter(h => !first.includes(h)));
          const put = [];
          for (const h of order) {
            const p = pt(h);
            if (put.some(q => hit(p, q))) continue;
            put.push(p);
            const v = rw.h[String(h)]; lbl(h, v, windCol(v[3], k));
          }
        }
        else {
          const hs = (D.fin.labels || []).filter(h => rw.h[String(h)]);
          for (const h of hs) { if ((tiny || two) && h === hs[0] && hs.length > 2) continue; const v = rw.h[String(h)]; lbl(h, v, windCol(v[3], k)); }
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
    if (T.layer) T.layer.redraw();                         // the aircraft labels keep clear of the wind values
  }
  function edrTracks() {
    const now = Date.now() / 1000, m = D.min || minutes();
    return (D.edr || []).filter(t => now - t.ts < m * 60 && (t.ph !== 'dep' || S.dep));
  }

  // ── traffic (from 2026-12-22) ──
  // the level as on a radar label: up to the transition altitude 5 000 ft the altitude on the
  // METAR's QNH in hundreds of feet, above it the flight level (as the Windshear page)
  const lvl3 = pa => {
    const q = D.fin && D.fin.metar && D.fin.metar.qnh, alt = pa - (1013.25 - (q || 1013.25)) * 27;
    return String(alt <= 5000 ? Math.max(0, Math.round(alt / 100)) : Math.round(pa / 100)).padStart(3, '0');
  };
  const trShown = () => T.ac.filter(a => a.lat != null && a.lon != null
    && (a.in_corridor || S.traffic === 'all' || S.traffic === 'all100' || (S.traffic === 'dep' && a.dep)));
  function drawTraffic(g, m, W, H) {
    if (S.traffic === 'off' || !ATC) return;
    const P = ATC.pal(), lbls = [];
    const obst = ATC.domObstacles(m, '#plm-map .leaflet-control-zoom, #plm-map .ms-map-home, #plm-map .plm-lbl > span, #plm-map .plm-rwy span');      // the values themselves, not their 170-px boxes
    const F = efhk();
    if (F.length) obst.push(...ATC.lineObstacles(m, F, W, H));
    for (const ac of trShown()) {
      const p0 = m.latLngToContainerPoint([ac.lat, ac.lon]);
      if (p0.x < -200 || p0.y < -200 || p0.x > W + 200 || p0.y > H + 200) continue;
      const col = ac.landed ? P.high : ATC.symColor(ac), fade = ac.landed ? 0.5 : 1;
      const pts = (T.hist[ac.icao] || []).filter(q => q[2] < ac._ts - 0.5).slice(-5);
      if (pts.length) ATC.drawPlots(g, m, pts, 5, col, fade, obst);
      if (!ac.landed) ATC.drawVector(g, m, p0, ac, 60, col, ac.in_corridor ? 0.95 : 0.7, ac.in_corridor ? 1.6 : 1.3, obst);
      g.globalAlpha = fade; g.strokeStyle = col; g.lineWidth = 2;
      g.strokeRect(Math.round(p0.x) - 5, Math.round(p0.y) - 5, 10, 10);                 // the open square
      obst.push({ x: p0.x - 7, y: p0.y - 7, w: 14, h: 14 });
      const lines = ATC.labelLines(ac, 'full', ac.callsign || ac.icao, lvl3);      // full: with the selected altitude (from 2026-12-23)
      if (lines) lbls.push({ key: ac.icao, p: p0, lines, fade, col: P.high, alt: (ac.altitude ?? 99999) - (ac.in_corridor ? 100000 : 0) });
    }
    g.globalAlpha = 1;
    if (lbls.length) ATC.drawLabels(g, lbls, W, H, obst, T.pos, 13, {});
  }
  // A landed aircraft stays in the server's list for about 1.5 min with an unchanged position: on the
  // approach (≤ 2 NM, below 1 000 ft) it is shown faded as landed from 15 s without a change and not
  // shown from 30 s — the rule of static/js/ils_profile.js landedFilter and windshear.js wsLandedFilter
  function landedFilter(list) {
    const srvNow = Math.max(0, ...list.map(a => a.last_seen || 0)), nowS = Date.now() / 1000;
    return list.filter(a => {
      a.landed = 0;
      const h = a.history;
      if (!(a.in_corridor && a.dist_thr_nm != null && a.dist_thr_nm <= 2 && a.altitude != null && a.altitude < 1000 && Array.isArray(h) && h.length)) return true;
      const last = h[h.length - 1];
      let t = last.ts;
      for (let i = h.length - 2; i >= 0 && h[i].altitude === last.altitude && h[i].dist_thr === last.dist_thr; i--) t = h[i].ts;
      const age = srvNow - t;
      if (age >= 30) return false;
      if (age >= 15) { a.landed = Math.round(age); a.last_seen = nowS - age; }
      return true;
    });
  }
  async function loadTraffic() {
    if (S.traffic === 'off' || !ATC || !started || !shown() || document.hidden) return;
    const my = ++T.seq, mode = S.traffic;
    try {
      const r = await fetch('/api/windshear/state?lite=1&map=1' + TR_Q[mode], { cache: 'no-store' });
      const st = r.ok ? await r.json() : null;
      if (my !== T.seq || mode !== S.traffic) return;
      const now = Date.now() / 1000, keep = new Set();
      T.ac = landedFilter((st && st.aircraft) || []).map(a => Object.assign({}, a, { _ts: a.pos_ts || a.last_seen || now }));
      for (const a of T.ac) {
        if (a.lat == null || a.lon == null) continue;
        keep.add(a.icao);
        const t = T.hist[a.icao] || (T.hist[a.icao] = []);
        if (!t.length && Array.isArray(a.trail) && a.trail.length > 2) {             // an aircraft on the approach: its plots at once
          const tr = a.trail.slice(-6, -1);
          tr.forEach((q, k) => t.push([q[0], q[1], a._ts - (tr.length - k) * 6]));
        }
        ATC.addTrail(t, a.lat, a.lon, a._ts);
      }
      for (const k of Object.keys(T.hist)) if (!keep.has(k)) { delete T.hist[k]; delete T.pos[k]; }
      T.at = Date.now();
    } catch (_) { /* the next poll tries again */ }
    if (T.layer) T.layer.redraw();
    trSub();
  }
  function trSync() {                                     // the button's text, the layer and the 5-s poll
    const b = $('plm-traffic');
    if (b) { b.textContent = TR_TXT[S.traffic]; b.classList.toggle('on', S.traffic !== 'off'); b.disabled = !ATC; }
    if (!map || !ATC) return;
    if (S.traffic === 'off') { T.ac = []; T.hist = {}; T.pos = {}; T.seq++; }
    if (!T.layer) T.layer = ATC.canvasLayer(map, drawTraffic);
    T.layer.redraw();
    clearInterval(T.timer); T.timer = null;
    if (S.traffic !== 'off') { loadTraffic(); T.timer = setInterval(loadTraffic, 5000); }
    trSub();
  }
  function trSub() {
    const el = $('plm-tr');
    if (el) el.textContent = S.traffic === 'off' ? '' : `${TR_TXT[S.traffic]}: ${trShown().length} aircraft`;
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
      if (k === 'traffic') continue;                       // a stepping button (trSync)
      const on = k === 'wind' ? S.wind === v : !!S[k];
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (k === 'xw') b.disabled = S.wind === 'off';
      if (k === 'more') b.disabled = S.wind !== 'hw';       // Tailwind shows the one strongest value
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
    if (PH()) { if (map) { if (moved) map.invalidateSize({ pan: false }); else home(); } return; }
    if (window.innerWidth < MIN_W) return;
    // as tall as the page below the tab bar, less the research banner at the page's foot (from
    // 2026-12-23), so the whole map and the banner show without scrolling when the cards fit
    // (the map then stays at the top while the cards scroll)
    const top = el.parentElement.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
    const ban = $('apl-ban'), foot = ban ? ban.offsetHeight + 9 : 0;
    el.style.height = Math.max(420, sc.clientHeight - top - 16 - foot) + 'px';
    if (map) { if (moved) map.invalidateSize({ pan: false }); else home(); }
  }
  async function start() {
    if (started || !window.L || !$('plm-map') || (PH() ? !shown() : window.innerWidth < MIN_W)) return;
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
    trSync();
  }
  function init() {
    const el = $('pl-map');
    if (!el) return;
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-plm]');
      if (!b || b.disabled) return;
      const [k, v] = b.dataset.plm.split(':');
      if (k === 'traffic') { S.traffic = TR_MODES[(TR_MODES.indexOf(S.traffic) + 1) % TR_MODES.length]; lsSet('ms_pilot_map_traffic', S.traffic); trSync(); return; }
      if (k === 'wind') { S.wind = v; lsSet('ms_pilot_map_wind', v); }
      else { S[k] = !S[k]; lsSet('ms_pilot_map_' + k, S[k] ? '1' : '0'); }
      chips(); drawData();
    });
    const sel = $('app-pilot-min');
    if (sel) sel.addEventListener('change', () => setTimeout(() => load(true), 0));
    let rt = null;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (!started) start(); else { size(); load(); } }, 150); });
    setInterval(() => { if (!document.hidden) load(); }, 60e3);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { load(); loadTraffic(); } });
    new MutationObserver(() => { drawBase(); drawData(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    chips(); trSync();
    start();
  }
  // the phone: the map belongs to the Now tab — shown, started (the first time) or brought up to
  // date when the tab opens, hidden on the other tabs (nothing is fetched while it is hidden)
  function show(v) {
    const el = $('pl-map');
    if (!el || !PH()) return;
    const was = !el.hidden;
    el.hidden = !v;
    if (!v) return;
    if (!started) start();
    else if (!was) { size(); load(); loadTraffic(); }
  }
  return { init, home, show, _state: () => ({ S, D, T, started, shown: trShown().length }) };
})();
