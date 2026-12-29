/**
 * windshear.js — Approach monitoring page for MODE-S Wind.
 *
 * Displays aircraft currently on approach within WS_RADIUS_NM of the
 * configured airport on:
 *   • ATC-style flight strips (left panel)
 *   • Leaflet map with airport + ILS overlays (top right)
 *   • ILS vertical profile / glideslope canvas (bottom right)
 *
 * Data source: /api/windshear/state  — polled every 3 s (RAM-only, no DB):
 *              aircraft, go-arounds and the windshear alerts of the server's
 *              detection (collector/shear.py, from 2026-10-24).
 * Weather:     /api/wx               — polled every 10 min.
 *
 * Glideslope reference: 3° → 318.5 ft per NM (tan(3°) × 6 076 ft/NM).
 */

'use strict';

// ── Constants ─────────────────────────────────────────────────────────────────
const GS_FT_PER_NM   = 318.5;
const GS_TOL_FT      = 300;
const PROFILE_MAX_NM  = 15;    // full-range view
const PROFILE_ZOOM_NM = 7.5;   // zoomed view (half range, denser barb spacing)
const PROFILE_MAX_FT = 5_000;

// Wind barb history accumulation — standard (Lo) resolution
const WS_WIND_HIST_MAX    = 40;   // max stored observations per tracked aircraft
const WS_WIND_MIN_ALT_GAP = 400;  // ft — minimum altitude change before storing a new point
const WS_WIND_MIN_DIST_GAP = 0.5; // NM — OR minimum distance change (for level segments)

// Wind barb history accumulation — high (Hi) resolution (research mode, separate buffer)
const WS_WIND_HI_HIST_MAX    = 100;  // larger buffer — covers full 15 NM approach at Hi density
const WS_WIND_HI_MIN_ALT_GAP = 150;  // ft — tighter altitude gate
const WS_WIND_HI_MIN_DIST_GAP = 0.2; // NM — tighter distance gate (~3–4× denser than Lo)

// EFHK runway approach headings (true, same table as collector/windshear.py) — ILS-profile wind components
const RWY_HEADINGS = {
  '04L': 47, '04R': 47, '22L': 227, '22R': 227, '15': 152, '33': 323,
};

// Meteo-source colour palette (matches live map)
const SRC_COLOR = {
  MRAR:     '#3b82f6',
  COMPUTED: '#10b981',
  MHR:      '#f59e0b',
  JSON:     '#a855f7',
  NONE:     '#6b7280',
};

function acColor(src) {
  return SRC_COLOR[src] || SRC_COLOR.NONE;
}

// GS-status → dot colour for ILS profile
const GS_COLOR = {
  ON:   '#6ee7b7',
  HIGH: '#fcd34d',
  LOW:  '#fca5a5',
  FAR:  '#6b7280',
};
// Light theme: darker shades of the same hues, readable on the pale canvas
const GS_COLOR_LIGHT = {
  ON:   '#047857',
  HIGH: '#b45309',
  LOW:  '#b91c1c',
  FAR:  '#64748b',
};

// ── Map initialisation ────────────────────────────────────────────────────────
// The map view (centre and zoom) is remembered in this browser (from
// 2026-10-30, as the Live Map, Wind Map and Weather maps; ms_wsMapView) and
// the page opens where it was left; the ⌂ button under the zoom buttons goes
// back to the airport at the default zoom.
const WS_MAP_HOME_ZOOM = 10;
const WS_MAP_VIEW_KEY  = 'ms_wsMapView';
function wsSavedView() {
  try {
    const v = JSON.parse(localStorage.getItem(WS_MAP_VIEW_KEY) || 'null');
    if (v && Number.isFinite(v.lat) && Number.isFinite(v.lon) && Number.isFinite(v.z)
        && Math.abs(v.lat) <= 85 && Math.abs(v.lon) <= 180 && v.z >= 3 && v.z <= 18) return v;
  } catch (e) { /* private mode / broken value: the default view */ }
  return null;
}
const _wsView = wsSavedView();
const map = L.map('ws-map', { zoomControl: false })   // zoom added after the ⌂ below: one row ⌂ + − (from 2026-11-01)
             .setView(_wsView ? [_wsView.lat, _wsView.lon] : [WS_AIRPORT_LAT, WS_AIRPORT_LON],
                      _wsView ? _wsView.z : WS_MAP_HOME_ZOOM);
map.on('moveend', () => {
  if (!map.getSize().x) return;                   // hidden map: nothing to keep
  const c = map.getCenter();
  try {
    localStorage.setItem(WS_MAP_VIEW_KEY, JSON.stringify({ lat: +c.lat.toFixed(4), lon: +c.lng.toFixed(4), z: map.getZoom() }));
  } catch (e) { /* private mode */ }
});
(function () {
  const Home = L.Control.extend({
    options: { position: 'topleft' },
    onAdd() {
      const box = L.DomUtil.create('div', 'leaflet-bar ms-map-home');
      const a = L.DomUtil.create('a', '', box);
      a.href = '#';
      a.title = 'Back to the airport (default view)';
      a.setAttribute('role', 'button');
      a.setAttribute('aria-label', a.title);
      a.innerHTML = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">'
        + '<path d="M2.5 7.5 8 2.5l5.5 5M4 6.6V13.5h3V10h2v3.5h3V6.6" fill="none" stroke="currentColor" '
        + 'stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>';
      L.DomEvent.disableClickPropagation(box);
      L.DomEvent.on(a, 'click', e => {
        L.DomEvent.preventDefault(e);
        map.setView([WS_AIRPORT_LAT, WS_AIRPORT_LON], WS_MAP_HOME_ZOOM);
      });
      return box;
    },
  });
  new Home().addTo(map);
  // From 1 Nov 2026 the ⌂ and the zoom buttons are one row at the top left, in the order
  // ⌂ + − (before + / − stacked, ⌂ beside them), level with the map bar at the right, so the
  // Approach History panel can start at the chart panel's top (style.css)
  L.control.zoom({ position: 'topleft' }).addTo(map);
})();

// CARTO_API_KEY is injected server-side in base.html (from local api_keys.py);
// appended as a query param so raster tiles are served without the watermark.
const _cartoKeyQs = CARTO_API_KEY ? `?key=${encodeURIComponent(CARTO_API_KEY)}` : '';

// Tile layers for theme switching
const TILES = {
  dark: L.tileLayer(
    `https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png${_cartoKeyQs}`,
    { attribution: '© OSM © CARTO', subdomains: 'abcd', maxZoom: 18 }
  ),
  grey: L.tileLayer(
    `https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png${_cartoKeyQs}`,
    { attribution: '© OSM © CARTO', subdomains: 'abcd', maxZoom: 18 }
  ),
};

// Map styles (from 30 Oct 2026; before Dark · Grey · ATC · Black): Dark and Grey
// are the street maps with the symbols in the colour of the meteo source; ATC
// is the radar-display look shared with the Live Map (static/js/atc_display.js):
// no street map, the airport, the finals, the coastline and range rings (the
// Rings button), monochrome symbols, history plots and labels in three lines
// with leader lines and automatic anti-overlap — dark grey in the Dark page
// theme, light grey in Light (it replaces the old flat ATC and Black styles).
// Dark ↔ Grey follow the page's Light / Dark theme (window.onThemeChange at the
// end); the ATC choice is remembered (ms_ws_style).
const pageIsLight = () => document.documentElement.dataset.theme === 'light';
let currentTheme = pageIsLight() ? 'grey' : 'dark';
TILES[currentTheme].addTo(map);
const wsIsAtc = () => currentTheme === 'atc';
// The labels apart from the map (from 2026-11-02, as the Live Map): ATC labels — on the
// canvas, three lines with leader lines, kept apart, the extended label and Hover — on any
// map style, or the normal labels beside the squares on any.  ms_ws_lbls 'atc' | 'normal';
// the first time it follows the style (ATC → ATC labels), as before when the style set both.
var wsLblsAtc = (() => { try { const v = localStorage.getItem('ms_ws_lbls'); return v === 'atc' ? true : v === 'normal' ? false : localStorage.getItem('ms_ws_style') !== 'meteo'; } catch (_) { return true; } })();
const wsLblAtc = () => wsLblsAtc;
// ATC labels over the street maps: a lighter / darker text with an outline (Dark / Grey map)
const wsStreetLblCol = () => currentTheme === 'grey' ? '#1f2937' : '#e5e7eb';
const wsStreetLblOpt = () => ({ halo: currentTheme === 'grey' ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.8)',
                                leader: currentTheme === 'grey' ? '#64748b' : '#94a3b8' });
let wsIlsFeat = null;            // the EFHK finals of the street maps' overlay (label obstacles)

// Airport marker (not in the ATC style)
const wsAptMarker = L.circleMarker([WS_AIRPORT_LAT, WS_AIRPORT_LON], {
  radius: 6, color: '#fff', fillColor: '#1d4ed8',
  fillOpacity: 1, weight: 2,
}).bindTooltip('EFHK').addTo(map);

// 30 NM range circle (not in the ATC style)
const wsRangeCircle = L.circle([WS_AIRPORT_LAT, WS_AIRPORT_LON], {
  radius:      WS_RADIUS_NM * 1_852,
  color:       '#334155',
  weight:      1,
  fill:        false,
  dashArray:   '4 6',
}).addTo(map);

// ── GeoJSON overlays ──────────────────────────────────────────────────────────

let ilsLayer   = null;
let aptLayer   = null;
let coastLayer = null;
let aquaLayer  = null;

function ilsStyle(theme) {
  if (theme === 'atc')  return { color: '#1a3a6b', weight: 2,   opacity: 0.9, dashArray: '6 5',  fillOpacity: 0 };
  if (theme === 'grey') return { color: '#64748b', weight: 1.5, opacity: 0.7, dashArray: '6 5',  fillOpacity: 0 };
  return                       { color: '#38bdf8', weight: 1.5, opacity: 0.6, dashArray: '6 5',  fillOpacity: 0 };
}
// RNP approach centreline — amber, longer dash, visually distinct from ILS
function rnpStyle(theme) {
  if (theme === 'atc')  return { color: '#92400e', weight: 2,   opacity: 0.9, dashArray: '10 5', fillOpacity: 0 };
  if (theme === 'grey') return { color: '#a8a29e', weight: 1.5, opacity: 0.7, dashArray: '10 5', fillOpacity: 0 };
  return                       { color: '#f59e0b', weight: 1.5, opacity: 0.7, dashArray: '10 5', fillOpacity: 0 };
}
function aptStyle(theme) {
  if (theme === 'atc')  return { color: '#2d4a6b', weight: 1, opacity: 0.7, fillOpacity: 0 };
  if (theme === 'grey') return { color: '#475569', weight: 1, opacity: 0.5, fillOpacity: 0 };
  return                       { color: '#94a3b8', weight: 1, opacity: 0.5, fillOpacity: 0 };
}
function coastStyle(theme) {
  if (theme === 'atc') return { color: '#4a6080', weight: 1,   opacity: 0.8, fillOpacity: 0 };
  return                      { color: '#2a4060', weight: 1,   opacity: 0.7, fillOpacity: 0 };
}
function aquaStyle(theme) {
  if (theme === 'atc') return { color: '#7098b8', weight: 0.5, opacity: 0.6, fillColor: '#b8d0e8', fillOpacity: 0.35 };
  return                      { color: '#1a3a60', weight: 0.5, opacity: 0.5, fillColor: '#0a1e3a', fillOpacity: 0.45 };
}

let _ovlSeq = 0;   // newest loadOverlays call; an older, slower call adds nothing
async function loadOverlays(theme, level = 0) {
  const seq = ++_ovlSeq;
  // Remove all overlay layers
  if (ilsLayer)   { map.removeLayer(ilsLayer);   ilsLayer   = null; }
  if (aptLayer)   { map.removeLayer(aptLayer);   aptLayer   = null; }
  if (coastLayer) { map.removeLayer(coastLayer); coastLayer = null; }
  if (aquaLayer)  { map.removeLayer(aquaLayer);  aquaLayer  = null; }

  try {
    if (theme === 'atc') return;              // the ATC style has its own map lines (wsAtcLines)
    // ILS — always loaded; filtered to EFHK features
    const ilsGeo = await fetch('/overlays/efhk_ils.geojson').then(r => r.json());
    if (seq !== _ovlSeq) return;
    const efhkIls = {
      type: 'FeatureCollection',
      features: ilsGeo.features.filter(
        f => f.properties && f.properties.airport === 'EFHK'
      ),
    };
    wsIlsFeat = efhkIls.features;
    ilsLayer = L.geoJSON(efhkIls, {
      style: f => f.properties?.approach_type === 'RNP' ? rnpStyle(theme) : ilsStyle(theme),
    }).addTo(map);

    // Airport layout — only for tile-based themes (dark / grey)
    if (theme === 'dark' || theme === 'grey') {
      const aptGeo = await fetch('/overlays/efhk_apt.geojson').then(r => r.json());
      if (seq !== _ovlSeq) return;
      aptLayer = L.geoJSON(aptGeo, { style: aptStyle(theme) }).addTo(map);
    }

    // Level 1+: coastline
    if (level >= 1) {
      const coastGeo = await fetch('/overlays/efhk_coast.geojson').then(r => r.json());
      if (seq !== _ovlSeq) return;
      coastLayer = L.geoJSON(coastGeo, { style: coastStyle(theme) }).addTo(map);
    }

    // Level 2: water / aqua polygons
    if (level >= 2) {
      const aquaGeo = await fetch('/overlays/efhk_aqua.geojson').then(r => r.json());
      if (seq !== _ovlSeq) return;
      aquaLayer = L.geoJSON(aquaGeo, { style: aquaStyle(theme) }).addTo(map);
    }
  } catch (e) {
    console.warn('Overlay load failed:', e);
  }
}

loadOverlays(currentTheme);

// ── Theme switching ───────────────────────────────────────────────────────────

// one button for the map style (from 2026-11-01; before Dark · Grey · ATC side by side):
// it shows the style in use and steps ATC → Dark → Grey → ATC; ATC is the default (a first
// visit, or no choice stored) — Dark / Grey only once chosen (ms_ws_style 'meteo')
const WS_STYLE_TXT = { dark: 'Dark', grey: 'Grey', atc: 'ATC' };
function updateThemeButtons() {
  const sb = document.getElementById('ws-style-btn');
  if (sb) { sb.textContent = WS_STYLE_TXT[currentTheme] || 'Dark'; sb.dataset.theme = currentTheme; sb.classList.add('active'); }
  // Rings (ATC map) and Hover (ATC labels) stay in the bar, greyed while they do not apply
  // (from 2026-11-02; before hidden — the other buttons then moved)
  const rb = document.getElementById('ws-rings-btn');
  if (rb) rb.disabled = !wsIsAtc();
  const hb = document.getElementById('ws-hover-btn');
  if (hb) hb.disabled = !wsLblAtc();
  const lb = document.getElementById('ws-lbls-btn');
  if (lb) { lb.textContent = wsLblAtc() ? 'ATC lbl' : 'Std lbl'; lb.classList.toggle('active', wsLblAtc()); }
  wsHoverSync();
}
// The Hover button's state; the extended label replaces the symbol's tooltip
function wsHoverSync() {
  const hb = document.getElementById('ws-hover-btn'), on = wsLblAtc() && wsHoverOn;
  if (hb) { hb.textContent = wsHoverOn ? 'Hover On' : 'Hover'; hb.classList.toggle('active', wsHoverOn); }
  document.getElementById('ws-map').classList.toggle('ws-atc-hover', on);
  if (!on && wsHov) wsHov.clear();
}

function applyTheme(theme) {
  const container = document.getElementById('ws-map');
  currentTheme = theme;
  const atc = theme === 'atc';
  try { localStorage.setItem('ms_ws_style', atc ? 'atc' : 'meteo'); } catch (_) { /* private mode */ }

  // Swap tile layer (none in the ATC style)
  Object.values(TILES).forEach(t => map.removeLayer(t));
  if (!atc) TILES[theme].addTo(map);
  container.style.background = atc ? AtcDisplay.pal().bg : '';
  if (atc) { wsAptMarker.remove(); wsRangeCircle.remove(); }
  else     { wsAptMarker.addTo(map); wsRangeCircle.addTo(map); }
  const lg = document.getElementById('ws-atc-legend');
  if (lg) { lg.hidden = !atc; if (atc) lg.innerHTML = AtcDisplay.legendHtml({ noSel: true }); }   // no selected colour here

  loadOverlays(theme);
  wsAtcLines.show(atc);
  updateThemeButtons();
  updateMapMarkers(wsMapAircraft());          // symbols, labels and vectors in the style's colours
  try { wsDrawEdr(); } catch (_) { /* before the EDR layer exists */ }   // the turbulence lines' colours

  // Redraw ILS canvas with updated colours
  drawIlsProfile(lastAircraft);
}

document.getElementById('ws-style-btn')?.addEventListener('click', () =>
  applyTheme({ atc: 'dark', dark: 'grey', grey: 'atc' }[currentTheme] || 'atc'));
// the labels: ATC lbl ↔ Std lbl (from 2026-11-02)
document.getElementById('ws-lbls-btn')?.addEventListener('click', () => {
  wsLblsAtc = !wsLblsAtc;
  try { localStorage.setItem('ms_ws_lbls', wsLblsAtc ? 'atc' : 'normal'); } catch (_) { /* private mode */ }
  updateThemeButtons();
  updateMapMarkers(wsMapAircraft());
});
updateThemeButtons();   // initial style may be Grey (light page theme)

// ── Aircraft markers on map ───────────────────────────────────────────────────
const acMarkers = {};   // icao → { marker, label }

// The aircraft symbol as on a radar screen (from 2026-10-29, as the mobile view's
// approach map): an open square framed in the colour of the wind source — 10 px on
// the approach, 8 px others; the aircraft whose barbs the profile shows has a thin
// white frame (near-black in the light theme), 8 px, only lightly marked (from
// 2026-10-30; 10 px from 2026-10-29 evening, before 12 px with a heavy frame);
// drawn in a 22-px icon.
function makeAcIcon(src, ac) {
  // ATC style: monochrome (below 6 000 ft light, above grey, landed grey); from 30 Oct
  // 2026 evening the aircraft whose barbs the profile shows is not marked there at all
  // (was yellow / blue, its label too), as on the Live Map — the flight strip shows it
  const sel = !!(ac && barbLayerActive && ac.icao === barbSelectedIcao) && !wsIsAtc();
  const onA = !!(ac && ac.in_corridor);
  const color = wsIsAtc() ? (ac && !ac.landed ? AtcDisplay.symColor(ac) : AtcDisplay.pal().high)
                          : sel ? (pageIsLight() ? '#0f172a' : '#ffffff') : acColor(src);
  const s = sel ? 8 : onA ? 10 : 8, H = 22, o = (H - s) / 2;
  // ATC style (from 2026-10-31, as the Live Map): the aircraft whose barbs the profile
  // shows keeps its colour and gets a thin frame around its square
  const atcSel = !!(ac && barbLayerActive && ac.icao === barbSelectedIcao) && wsIsAtc();
  const fo = Math.max(1, o - 3);
  const frame = atcSel ? `<rect x="${fo}" y="${fo}" width="${H - 2 * fo}" height="${H - 2 * fo}" rx="1.5" fill="none" stroke="${color}" stroke-width="1" stroke-opacity="0.75"/>` : '';
  return L.divIcon({
    html: `<svg xmlns="http://www.w3.org/2000/svg" width="${H}" height="${H}" viewBox="0 0 ${H} ${H}">` + frame +
          `<rect x="${o}" y="${o}" width="${s}" height="${s}" rx="1" fill="none" stroke="${color}"` +
          ` stroke-opacity="${sel ? 0.9 : onA ? 1 : 0.7}" stroke-width="${sel ? 1.3 : onA ? 2 : 1.5}"/></svg>`,
    className:  '',
    iconSize:   [H, H],
    iconAnchor: [H / 2, H / 2],
  });
}
// The altitude as on a controller's radar label: up to the transition altitude
// (5 000 ft) A + hundreds of feet on the METAR QNH (A023), above it the flight
// level (FL061), and the trend ↑ / ↓ when climbing or descending 300 fpm or more.
const WS_ATC_TA_FT = 5000;
function wsAtcAlt(pa) {
  if (pa == null) return '—';
  const alt = pa - (1013.25 - (currentQnh || 1013.25)) * 27;
  return alt <= WS_ATC_TA_FT ? 'A' + String(Math.max(0, Math.round(alt / 100))).padStart(3, '0')
                             : 'FL' + String(Math.round(pa / 100)).padStart(3, '0');
}
// Label levels (from 30 Oct 2026): the Lbl button steps through them (ms_ws_lbl).
//   cs    callsign                  type   ICAO type only (AT75)
//   alt   callsign / altitude (the default, as before)
//   type+ callsign + type / altitude
//   full  callsign + type / altitude + selected altitude (A023+A050, FL061-FL070, as the Live Map)
// With the type or the selected altitude the label is a little smaller.
const WS_LBL_STEPS = ['cs', 'type', 'alt', 'type+', 'full'];
const WS_LBL_NAME  = { cs: 'CS', type: 'Type', alt: 'CS+Alt', 'type+': '+Type', full: 'Full' };
let wsLblLvl = (() => { try { const v = localStorage.getItem('ms_ws_lbl'); return WS_LBL_STEPS.includes(v) ? v : 'alt'; } catch (_) { return 'alt'; } })();
const _wsEsc = t => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function wsAcLabelHtml(ac) {
  const sel = barbLayerActive && ac.icao === barbSelectedIcao;
  const dim = !(ac.in_corridor && !ac.landed);
  const lv = wsLblLvl;
  const vr = ac.vert_rate, tr = vr == null ? '' : vr >= 300 ? '↑' : vr <= -300 ? '↓' : '';
  // the selected altitude (MCP / FCU) after the altitude, as in the Live Map list (from 30 Oct 2026
  // evening; before A023+020): + climbing, - descending (300 ft/min or more), = level; A and the
  // hundreds of feet up to the transition altitude, FL above — A023+A050, FL120-A030, FL390=FL390
  const selA = lv === 'full' && ac.sel_alt != null && ac.altitude != null
    ? ((vr || 0) >= 300 ? '+' : (vr || 0) <= -300 ? '-' : '=') + (ac.sel_alt > WS_ATC_TA_FT ? 'FL' : 'A')
      + String(Math.round(ac.sel_alt / 100)).padStart(3, '0') : '';
  const l2 = ac.landed ? 'landed' : wsAtcAlt(ac.altitude) + (selA || tr);
  // the right-hand runway's traffic labelled to the left of its square, as on the phone
  const left = ac.in_corridor && /R$/.test(ac.approach_runway || '');
  const cs = _wsEsc(ac.callsign || ac.icao), ty = _wsEsc(ac.aircraft_type || '');
  // Go-around (from 30 Oct 2026): a flashing red GA after the first line while the
  // tracker has the aircraft in its go-around phase (ga_phase GO_AROUND: from the
  // detected go-around until it enters a corridor again for the next approach);
  // a climb-out marked as a departure is hidden from the map as before.
  // From 2026-11-01 it flashes for the first 60 s (the server's ga_flash, WINDSHEAR_GA_FLASH_SEC)
  // and then stays steady until the go-around phase ends.
  const ga = ac.ga_phase === 'GO_AROUND' && !ac.landed
    ? ` <span class="ws-ac-ga${ac.ga_flash ? '' : ' ws-ac-ga-steady'}">GA</span>` : '';
  let body;
  if (lv === 'cs')        body = cs + ga;
  else if (lv === 'type') body = (ty || '<span class="ws-ac-notype">—</span>') + ga;
  else body = cs + ((lv === 'type+' || lv === 'full') && ty ? ` <span class="ws-ac-type">${ty}</span>` : '') + ga + `<small>${l2}</small>`;
  const dense = lv === 'type+' || lv === 'full';
  return `<div class="ws-ac-label${dim ? ' ws-ac-label-dim' : ''}${sel ? ' ws-ac-label-sel' : ''}${left ? ' ws-ac-label-left' : ''}${dense ? ' ws-ac-label-dense' : ''}">` +
         `${body}</div>`;
}
function wsAcLabelIcon(ac) {
  // the ATC labels are drawn on the canvas (wsDrawCanvas)
  if (wsLblAtc()) return L.divIcon({ html: '', className: '', iconSize: [0, 0] });
  const sel = barbLayerActive && ac.icao === barbSelectedIcao;
  const s = sel ? 8 : ac.in_corridor ? 10 : 8;   // as makeAcIcon
  const left = ac.in_corridor && /R$/.test(ac.approach_runway || '');
  return L.divIcon({ html: wsAcLabelHtml(ac), className: '', iconSize: [0, 0],
                     iconAnchor: left ? [s / 2 + 4, 7] : [-(s / 2 + 4), 7] });
}

// The point an aircraft reaches after sec seconds at its ground speed (kt) along its
// track (great circle; the end of a speed vector, from 29 Oct 2026).
function wsVecEnd(lat, lon, trackDeg, gsKt, sec) {
  const d = gsKt * sec / 3600 * 1852 / 6371000, br = trackDeg * Math.PI / 180;
  const la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
  const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(br));
  const lo2 = lo + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
  return [la2 * 180 / Math.PI, lo2 * 180 / Math.PI];
}

// Speed vectors on the map (from 29 Oct 2026): the button cycles Off → 30 s →
// 1 min → 2 min (ms_ws_vec); each aircraft gets a line to where it will be after
// that time at its ground speed along its track, in the colour of its square.
const WS_VEC_STEPS = [0, 30, 60, 120];
// 30 s by default (from 2026-10-29, ATC style); the choice is remembered
let wsVecSec = (() => { try { const v = parseInt(localStorage.getItem('ms_ws_vec') ?? '30', 10); return WS_VEC_STEPS.includes(v) ? v : 30; } catch (_) { return 30; } })();

// History plots, range rings and the ATC labels (from 30 Oct 2026, as the Live
// Map; static/js/atc_display.js): one canvas layer over the map.  Hist: Off · 5 ·
// 10 · 20 plots, one per ~6 s (ms_ws_hist, default 5); Rings (ATC style only):
// Off · 5 NM · 10 NM (ms_ws_rings, default off).  In the ATC style the speed
// vectors are drawn on the canvas too, in the symbols' colours.
let wsHistN  = AtcDisplay.lsInt('ms_ws_hist',  AtcDisplay.HIST_STEPS, 5);
let wsRingNm = AtcDisplay.lsInt('ms_ws_rings', AtcDisplay.RING_STEPS, 0);
const wsTrails = {};             // icao → [[lat, lon, ts], ...]
const wsShown  = {};             // icao → the aircraft as last drawn on the map
const wsLblPos = {};             // icao → the ATC label's position (0–15)
let wsGaOn = true;               // the GA mark's blink phase
// Hover (ATC style, from 30 Oct 2026, as the Live Map): the Hover button
// (ms_ws_hover, default off); the aircraft under the mouse gets the extended label
// (var: updateThemeButtons above runs before this point at the page load)
var wsHoverOn = (() => { try { return localStorage.getItem('ms_ws_hover') === '1'; } catch (_) { return false; } })();
var wsHov = null;                // the hover (created after the canvas below)
let wsLblRects = {};             // the label boxes of the last draw
const wsAtcLvl3 = pa => wsAtcAlt(pa).replace(/^(A|FL)/, '');
// The selected aircraft's extended label (ATC style, 2026-10-31 to 2026-12-18, as the Live
// Map): the aircraft chosen by a click on its strip (not Auto) showed the six-line extended
// label in the palette's grey, also with Hover off, its values from /api/live/ac/<icao>
// at once and every 2 s while it stayed selected.
// OFF from 2026-12-18: a click on a strip selects the aircraft for its wind data in the
// profile (barbs, components) and nothing else; the extended label is the Hover button's.
// WS_SEL_EXT = true brings the label of the selection back.
const WS_SEL_EXT = false;
const wsSelExtIcao = () => {
  if (!WS_SEL_EXT) return null;
  // (the first draw of the canvas comes before the barb state below is declared)
  try { return (wsLblAtc() && barbLayerActive && !barbAutoActive && barbSelectedIcao) || null; }
  catch (_) { return null; }
};
let wsSelExt = { key: null, data: null, timer: null };
function wsSelExtSync(redraw = true) {
  const want = wsSelExtIcao();
  if (want === wsSelExt.key) return;
  clearInterval(wsSelExt.timer);
  wsSelExt = { key: want, data: null, timer: null };
  if (want) {
    const poll = () => fetch(`/api/live/ac/${encodeURIComponent(want)}`)
      .then(r => (r.ok ? r.json() : null)).catch(() => null)
      .then(d => { if (wsSelExt.key === want) { wsSelExt.data = d; wsCanvas.redraw(); } });
    poll();
    wsSelExt.timer = setInterval(() => { if (wsSelExt.key === want && !document.hidden) poll(); }, 2000);
  }
  if (redraw) wsCanvas.redraw();
}
function wsDrawCanvas(g, m, W, H) {
  const atc = wsIsAtc(), lblA = wsLblAtc();   // the ATC map / the ATC labels (apart from 2026-11-02)
  wsSelExtSync(false);                   // the selected aircraft's extended label (ATC labels)
  if (!wsHistN && !atc && !lblA) return;
  if (atc) AtcDisplay.drawRings(g, m, W, H, wsRingNm, WS_AIRPORT_LAT, WS_AIRPORT_LON);
  const P = AtcDisplay.pal(), lbls = [];
  // the labels keep clear of the plots, the vectors and the panels over the map
  const obst = lblA ? AtcDisplay.domObstacles(m, '.ws-map-controls, #ws-set-panel, .ws-windrose-panel:not(.ws-windrose-hidden), .ws-aphist-panel:not(.ws-aphist-hidden), #ws-atc-legend, #ws-edr-sum, .leaflet-control-zoom, .ms-map-home') : null;
  // and of the approach lines, so that the leading aircraft on a final does not
  // put its label straight ahead over the line (from 30 Oct 2026; on the street maps
  // from their own ILS overlay, from 2026-11-02)
  if (obst && atc && wsAtcLines) obst.push(...wsAtcLines.obstacles(W, H));
  if (obst && !atc && wsIlsFeat) obst.push(...AtcDisplay.lineObstacles(m, wsIlsFeat, W, H));
  // the street maps' speed vectors are map lines (updateMapMarkers): the labels keep clear of them too
  if (obst && !atc && wsVecSec) for (const ac of Object.values(wsShown)) {
    if (ac.landed || !(ac.groundspeed > 30) || ac.track == null) continue;
    const p = m.latLngToContainerPoint([ac.lat, ac.lon]), pe = m.latLngToContainerPoint(wsVecEnd(ac.lat, ac.lon, ac.track, ac.groundspeed, wsVecSec));
    const dx = pe.x - p.x, dy = pe.y - p.y, L0 = Math.hypot(dx, dy);
    for (let d = 8; d < L0; d += 8) obst.push({ x: p.x + dx * d / L0 - 2, y: p.y + dy * d / L0 - 2, w: 4, h: 4 });
  }
  for (const [icao, ac] of Object.entries(wsShown)) {
    const p0 = m.latLngToContainerPoint([ac.lat, ac.lon]);
    if (p0.x < -300 || p0.y < -300 || p0.x > W + 300 || p0.y > H + 300) continue;
    const sel = barbLayerActive && icao === barbSelectedIcao;
    // In the ATC style the aircraft whose barbs the profile shows (nearly always one,
    // chosen by Auto) is drawn like the others — square, label, plots and vector grey,
    // as on the Live Map (from 30 Oct 2026 evening; before all yellow in Dark, blue in Light)
    const col = atc ? (ac.landed ? P.high : AtcDisplay.symColor(ac))
                    : acColor(ac.landed ? 'NONE' : ac.meteo_source);
    const fade = ac.landed ? 0.5 : 1;
    if (wsHistN) {
      const pts = (wsTrails[icao] || []).filter(q => q[2] < ac._ts).slice(-wsHistN);   // not the current position
      AtcDisplay.drawPlots(g, m, pts, wsHistN, col, fade, obst);
    }
    if (atc && !ac.landed) AtcDisplay.drawVector(g, m, p0, ac, wsVecSec, col, ac.in_corridor ? 0.95 : 0.7, ac.in_corridor ? 1.6 : 1.3, obst);
    if (lblA) {
      const hov = wsHov && wsHov.key() === icao, selExt = !hov && wsSelExt.key === icao, ext = hov || selExt;
      const lines = ext ? AtcDisplay.extLines(ac, hov ? wsHov.data() : wsSelExt.data, { cs: ac.callsign || ac.icao, lvl3: wsAtcLvl3,
                                                                 apt: [WS_AIRPORT_LAT, WS_AIRPORT_LON, WS_AIRPORT_NAME] })
                        : AtcDisplay.labelLines(ac, wsLblLvl, ac.callsign || ac.icao, wsAtcLvl3);
      // the labels grey (from 2026-11-01, as the Live Map; the square keeps its colour)
      if (lines) lbls.push({ key: icao, p: p0, lines, sel: selExt, fade, col: atc ? P.high : wsStreetLblCol(), ext,
                             alt: (ac.altitude ?? 99999) - (ac.in_corridor ? 100000 : 0),   // the approach traffic placed first
                             ga: ac.ga_phase === 'GO_AROUND' && !ac.landed, gaOn: ac.ga_flash ? wsGaOn : true });
    }
  }
  wsLblRects = lblA && lbls.length ? AtcDisplay.drawLabels(g, lbls, W, H, obst, wsLblPos, 12, atc ? {} : wsStreetLblOpt()) : {};
}
const wsCanvas   = AtcDisplay.canvasLayer(map, wsDrawCanvas);
wsHov = AtcDisplay.hover(map, {
  active:  () => wsLblAtc() && wsHoverOn,
  targets: () => Object.entries(wsShown).map(([k, a]) => [k, a.lat, a.lon]),
  rects:   () => wsLblRects,
  redraw:  () => wsCanvas.redraw(),
});
wsHoverSync();
var wsAtcLines = AtcDisplay.mapLines(map);   // var: the canvas may draw before this line
// the GA mark blinks as on the street-map labels (only redrawn while one is shown)
setInterval(() => {
  if (!wsLblAtc() || !Object.values(wsShown).some(a => a.ga_phase === 'GO_AROUND' && !a.landed && a.ga_flash)) return;
  wsGaOn = !wsGaOn;
  wsCanvas.redraw();
}, 500);

function updateMapMarkers(aircraft) {
  const seen = new Set();

  for (const ac of aircraft) {
    if (ac.lat == null || ac.lon == null) continue;

    // The map's traffic (from 2026-11-01): ILS Only — the aircraft in an ILS corridor;
    // Departures — also the climb-outs (marked dep by the server); All 30NM / All 100NM —
    // every aircraft within 30 / 100 NM at any level (the list comes from wsMapAircraft)
    if (!ac.in_corridor && !(wsMapMode === 'all' || wsMapMode === 'all100' || (wsMapMode === 'dep' && ac.dep))) {
      // Remove existing marker if present so it disappears immediately
      if (acMarkers[ac.icao]) {
        map.removeLayer(acMarkers[ac.icao].marker);
        map.removeLayer(acMarkers[ac.icao].label);
        if (acMarkers[ac.icao].vec) map.removeLayer(acMarkers[ac.icao].vec);
        delete acMarkers[ac.icao];
      }
      delete wsShown[ac.icao];
      continue;
    }

    seen.add(ac.icao);
    // history plots: the position time when the server gives it, else now
    const ts = ac.pos_ts || Date.now() / 1000;
    AtcDisplay.addTrail(wsTrails[ac.icao] || (wsTrails[ac.icao] = []), ac.lat, ac.lon, ts);
    wsShown[ac.icao] = Object.assign({}, ac, { _ts: ts });

    const tip = [
      `${ac.callsign || ac.icao}${ac.aircraft_type ? ' ' + ac.aircraft_type : ''}${ac.ga_phase === 'GO_AROUND' ? ' · GO-AROUND' : ''}`,
      ac.approach_runway ? `RWY ${ac.approach_runway}` : ac.dep ? `departure${ac.dep_rwy ? ' RWY ' + ac.dep_rwy : ''}` : 'No ILS match',
      `${ac.altitude?.toLocaleString()} ft`,
      ac.dist_thr_nm != null
        ? `${ac.dist_thr_nm.toFixed(1)} NM`
        : ac.dist_apt_nm != null ? `${ac.dist_apt_nm.toFixed(1)} NM (apt)` : '',
    ].filter(Boolean).join(' · ');

    if (acMarkers[ac.icao]) {
      acMarkers[ac.icao].marker.setLatLng([ac.lat, ac.lon]);
      acMarkers[ac.icao].marker.setIcon(makeAcIcon(ac.landed ? 'NONE' : ac.meteo_source, ac));
      const mk = acMarkers[ac.icao].marker;
      // no tooltip while the aircraft shows the selection's extended label (from 2026-10-31)
      if (wsSelExtIcao() === ac.icao) { if (mk.getTooltip()) mk.unbindTooltip(); }
      else if (mk.getTooltip()) mk.setTooltipContent(tip);
      else mk.bindTooltip(tip, { direction: 'top', offset: [0, -12] });
      acMarkers[ac.icao].label.setLatLng([ac.lat, ac.lon]);
      // Refresh label text so callsign appears as soon as the server provides it,
      // rather than staying frozen as ICAO24 from the first poll.
      acMarkers[ac.icao].label.setIcon(wsAcLabelIcon(ac));
    } else {
      const marker = L.marker([ac.lat, ac.lon], {
        icon: makeAcIcon(ac.landed ? 'NONE' : ac.meteo_source, ac),
        zIndexOffset: ac.in_corridor ? 100 : 50,
      }).bindTooltip(tip, { direction: 'top', offset: [0, -12] }).addTo(map);
      marker.on('click', () => wsSelectFromMap(ac.icao));   // as a click on its strip (2026-12-18)

      const label = L.marker([ac.lat, ac.lon], {
        icon: wsAcLabelIcon(ac),
        interactive: false,
        zIndexOffset: ac.in_corridor ? 50 : 10,
      }).addTo(map);

      acMarkers[ac.icao] = { marker, label };
    }
    // speed vector (not for a landed aircraft)
    const m = acMarkers[ac.icao];
    if (m.vec) { map.removeLayer(m.vec); m.vec = null; }
    if (wsVecSec && !wsIsAtc() && !ac.landed && ac.groundspeed > 30 && ac.track != null) {   // ATC: on the canvas
      m.vec = L.polyline([[ac.lat, ac.lon], wsVecEnd(ac.lat, ac.lon, ac.track, ac.groundspeed, wsVecSec)], {
        interactive: false, color: ac.landed ? acColor('NONE') : acColor(ac.meteo_source), weight: ac.in_corridor ? 1.8 : 1.4,
        opacity: ac.in_corridor ? 0.95 : 0.6 }).addTo(map);
    }
  }

  // Remove stale markers
  for (const icao of Object.keys(acMarkers)) {
    if (!seen.has(icao)) {
      map.removeLayer(acMarkers[icao].marker);
      map.removeLayer(acMarkers[icao].label);
      if (acMarkers[icao].vec) map.removeLayer(acMarkers[icao].vec);
      delete acMarkers[icao];
    }
  }
  for (const icao of Object.keys(wsShown)) if (!seen.has(icao)) delete wsShown[icao];
  for (const icao of Object.keys(wsTrails)) if (!seen.has(icao)) { delete wsTrails[icao]; delete wsLblPos[icao]; }
  wsCanvas.redraw();
}

// ── ILS vertical profile canvas ───────────────────────────────────────────────
const ilsCanvas = document.getElementById('ws-ils-canvas');
const ilsCtx    = ilsCanvas.getContext('2d');

// Margin constants (computed in draw)
const M = { left: 52, right: 20, top: 18, bottom: 34 };

function resizeIlsCanvas() {
  const wrap = ilsCanvas.parentElement;
  ilsCanvas.width  = wrap.clientWidth;
  ilsCanvas.height = wrap.clientHeight;
}

new ResizeObserver(() => {
  resizeIlsCanvas();
  drawIlsProfile(lastAircraft);
}).observe(ilsCanvas.parentElement);
resizeIlsCanvas();

// ── Theme-aware colour palette for the ILS and Wind Rose canvases ─────────
// Dark theme: the panel colour (--bg-1 #162030) as background since 23 Oct 2026
// (before #0f1923 / #0a121c); grid and rings one step lighter with it.
function wsCanvasTheme() {
  const light = document.documentElement.dataset.theme === 'light';
  return {
    bg:         light ? '#eef2f7' : '#162030',
    grid:       light ? '#c5d0da' : '#28394f',
    gsband:     light ? 'rgba(37,99,235,0.08)'  : 'rgba(56,189,248,0.07)',
    gsline:     light ? '#2563eb' : '#38bdf8',
    annot:      light ? '#475569' : '#475569',
    axisLabel:  light ? '#475569' : '#64748b',
    noTraffic:  light ? '#64748b' : '#3d4b60',
    trail:      light ? 'rgba(0,0,0,0.26)'      : 'rgba(255,255,255,0.32)',
    staleRing:  light ? 'rgba(37,99,235,0.30)'  : 'rgba(56,189,248,0.30)',
    staleGlow:  light ? 'rgba(37,99,235,0.08)'  : 'rgba(56,189,248,0.08)',
    dotBorder:  '#000',
    barbHint:   light ? '#64748b' : '#475569',
    metar:      light ? '#0284c7' : '#38bdf8',   // METAR surface wind barb at the threshold
    // Wind Rose
    roseBg:     light ? '#e8edf3' : '#162030',
    roseOuter:  light ? '#b8c8d8' : '#243a52',
    roseRing:   light ? '#94a3b8' : '#28446f',
    roseSpeed:  light ? '#94a3b8' : '#475569',
    roseInner:  light ? '#c5d5e5' : '#3b6ea0',
    roseLabel:  light ? '#475569' : '#475569',
    labelBg:    light ? 'rgba(238,242,247,0.88)' : 'rgba(22,32,48,0.85)',   // behind callsign labels
  };
}

function drawIlsProfile(aircraft, shearEvents = []) {
  // Honour the zoom toggle — half the horizontal range for denser barb spacing
  const profileNm = profileZoomActive ? PROFILE_ZOOM_NM : PROFILE_MAX_NM;

  const W = ilsCanvas.width;
  const H = ilsCanvas.height;
  const PW = W - M.left - M.right;
  const PH = H - M.top  - M.bottom;

  ilsCtx.clearRect(0, 0, W, H);
  const CT = wsCanvasTheme();

  // Background
  ilsCtx.fillStyle = CT.bg;
  ilsCtx.fillRect(0, 0, W, H);

  if (PW < 20 || PH < 20) return;

  // Helper: convert distance (NM) to X pixel
  // 0 NM (threshold) → right edge, profileNm → left edge
  const distX = d => M.left + (1 - d / profileNm) * PW;
  // Helper: convert altitude (ft) to Y pixel
  const altY  = a => M.top  + (1 - a / PROFILE_MAX_FT) * PH;

  // ── Grid ──────────────────────────────────────────────────────────────────
  ilsCtx.strokeStyle = CT.grid;
  ilsCtx.lineWidth   = 1;

  // Altitude grid lines (every 500 ft)
  for (let a = 0; a <= PROFILE_MAX_FT; a += 500) {
    const y = altY(a);
    ilsCtx.beginPath();
    ilsCtx.moveTo(M.left, y);
    ilsCtx.lineTo(M.left + PW, y);
    ilsCtx.stroke();
  }
  // Distance grid lines (every 5 NM, or every 2.5 NM when zoomed)
  const gridStepNm = profileZoomActive ? 2.5 : 5;
  for (let d = 0; d <= profileNm; d += gridStepNm) {
    const x = distX(d);
    ilsCtx.beginPath();
    ilsCtx.moveTo(x, M.top);
    ilsCtx.lineTo(x, M.top + PH);
    ilsCtx.stroke();
  }

  // ── 3° glideslope ─────────────────────────────────────────────────────────
  // The glideslope reference is computed in pressure-altitude terms so that
  // aircraft dots (always plotted at MODE-S pressure altitude) land on the
  // line when they are geometrically on the 3° slope.
  //
  //   gs_ref(d) = THR_ELEV_FT           ← threshold above MSL
  //             + d × 318.5             ← 3° geometric climb (ft/NM)
  //             + (1013.25 − QNH) × 27  ← convert geometric → pressure alt
  //             + GS_OFFSET_FT          ← manual calibration trim
  //
  const qnhCorr   = (1013.25 - currentQnh) * 27;   // positive when QNH < std
  const gsBaseline = WS_THR_ELEVATION_FT + WS_GS_OFFSET_FT + qnhCorr;
  const gsRef = d => gsBaseline + d * GS_FT_PER_NM;

  // GS tolerance band (±300 ft around the corrected line); cap at canvas width
  const gsMaxDist = Math.min(profileNm, (PROFILE_MAX_FT - gsBaseline) / GS_FT_PER_NM);
  ilsCtx.beginPath();
  ilsCtx.moveTo(distX(0),         altY(gsRef(0) + GS_TOL_FT));
  ilsCtx.lineTo(distX(gsMaxDist), altY(gsRef(gsMaxDist) + GS_TOL_FT));
  ilsCtx.lineTo(distX(gsMaxDist), altY(gsRef(gsMaxDist) - GS_TOL_FT));
  ilsCtx.lineTo(distX(0),         altY(gsRef(0) - GS_TOL_FT));
  ilsCtx.closePath();
  ilsCtx.fillStyle = CT.gsband;
  ilsCtx.fill();

  // Glideslope centreline
  ilsCtx.beginPath();
  ilsCtx.moveTo(distX(0),         altY(gsRef(0)));
  ilsCtx.lineTo(distX(gsMaxDist), altY(gsRef(gsMaxDist)));
  ilsCtx.strokeStyle  = CT.gsline;
  ilsCtx.lineWidth    = 1.5;
  ilsCtx.setLineDash([6, 4]);
  ilsCtx.globalAlpha = 0.7;
  ilsCtx.stroke();
  ilsCtx.setLineDash([]);
  ilsCtx.globalAlpha = 1;

  // Small annotation: active corrections
  const corrSign = qnhCorr >= 0 ? '+' : '';
  ilsCtx.fillStyle = CT.annot;
  ilsCtx.font      = '9px "Courier New", monospace';
  ilsCtx.textAlign = 'right';
  ilsCtx.fillText(
    `GS ref: thr+${WS_THR_ELEVATION_FT}ft  QNH${corrSign}${Math.round(qnhCorr)}ft  trim${WS_GS_OFFSET_FT >= 0 ? '+' : ''}${WS_GS_OFFSET_FT}ft`,
    M.left + PW - 4, M.top + 10
  );

  // ── Windshear zones ───────────────────────────────────────────────────────
  if (wsAlertLevel !== 'off' && shearEvents.length > 0) {
    const selectedRwyForShear = document.getElementById('ws-ils-rwy').value;
    for (const ev of shearEvents) {
      if (!levelShown(ev.lvl)) continue;
      if (!matchesRwyFilter(ev.rwy, selectedRwyForShear)) continue;
      const color = ev.severity === 'alarm'   ? '#ef4444'
                  : ev.severity === 'warning' ? '#d97706'
                  : '#3b82f6';  // monitor — blue informational band
      const yTop  = altY(ev.alt_high);
      const yBot  = altY(ev.alt_low);
      const zoneH = yBot - yTop;
      if (zoneH <= 0) continue;

      // Full-width semi-transparent band
      ilsCtx.fillStyle = color + '22';
      ilsCtx.fillRect(M.left, yTop, PW, zoneH);

      // Left and right edge lines
      ilsCtx.strokeStyle = color + '88';
      ilsCtx.lineWidth   = 1;
      ilsCtx.setLineDash([3, 3]);
      ilsCtx.beginPath();
      ilsCtx.moveTo(M.left, yTop);   ilsCtx.lineTo(M.left + PW, yTop);
      ilsCtx.moveTo(M.left, yBot);   ilsCtx.lineTo(M.left + PW, yBot);
      ilsCtx.stroke();
      ilsCtx.setLineDash([]);

      // Label on the right edge
      ilsCtx.fillStyle  = color;
      ilsCtx.font       = '10px "Courier New", monospace';
      ilsCtx.textAlign  = 'right';
      const label = wsMsg(ev);
      ilsCtx.fillText(label, M.left + PW - 4, yTop + zoneH / 2 + 4);
    }
  }

  // ── Axis labels ───────────────────────────────────────────────────────────
  ilsCtx.fillStyle  = CT.axisLabel;
  ilsCtx.font       = '10px "Courier New", monospace';
  ilsCtx.textAlign  = 'right';
  for (let a = 0; a <= PROFILE_MAX_FT; a += 500) {
    if (a === 0) continue;
    ilsCtx.fillText(a.toLocaleString(), M.left - 4, altY(a) + 3);
  }
  ilsCtx.textAlign = 'center';
  for (let d = 0; d <= profileNm; d += gridStepNm) {
    ilsCtx.fillText(d === 0 ? 'THR' : `${d}`, distX(d), M.top + PH + 12);
  }

  // Axis unit labels
  ilsCtx.save();
  ilsCtx.translate(10, M.top + PH / 2);
  ilsCtx.rotate(-Math.PI / 2);
  ilsCtx.textAlign = 'center';
  ilsCtx.fillText('ft', 0, 0);
  ilsCtx.restore();
  ilsCtx.textAlign = 'center';
  ilsCtx.fillText('NM from threshold', M.left + PW / 2, H - 4);

  // ── Plot aircraft ─────────────────────────────────────────────────────────
  if (!aircraft || aircraft.length === 0) {
    // Only return early if there are no NONE circles to draw for the selected
    // aircraft.  When an aircraft briefly exits the corridor geometry during a
    // wide localizer intercept (while transitioning from NONE to valid meteo),
    // the corridor list becomes empty but the NONE history is still valid.
    // Returning here would hide those circles for the duration of the gap.
    const hasNoneToShow = barbLayerActive && barbSelectedIcao &&
      ((wsNoneHistory[barbSelectedIcao]        || []).length > 0 ||
       (wsPreCorridorHistory[barbSelectedIcao] || []).length > 0);
    if (!hasNoneToShow) {
      ilsCtx.fillStyle  = CT.noTraffic;
      ilsCtx.font       = '12px system-ui, sans-serif';
      ilsCtx.textAlign  = 'center';
      ilsCtx.fillText('No approach traffic', M.left + PW / 2, M.top + PH / 2);
      return;
    }
    // Fall through: draw the grid and NONE circles even with no corridor dots.
  }

  const selectedRwy = document.getElementById('ws-ils-rwy').value;
  // Callsign labels are collected here and drawn last, on a background, so
  // the wind barbs and the glideslope do not hide them
  const acLabels = [];

  for (const ac of aircraft) {
    if (!matchesRwyFilter(ac.approach_runway, selectedRwy)) continue;
    if (ac.dist_thr_nm == null) continue;

    const gs = computeGsStatus(ac);
    const gsPal = pageIsLight() ? GS_COLOR_LIGHT : GS_COLOR;
    const color = gsPal[gs] || gsPal.FAR;

    // ── History trail ────────────────────────────────────────────────────────
    // A gap of >10 s between consecutive history points indicates a position
    // outage (GPS freeze or ADS-B dropout).  Use moveTo instead of lineTo at
    // those breaks so the trail shows a visible blank rather than a straight
    // line connecting across the outage.  Normal polling jitter is 3–6 s so
    // 10 s cleanly separates real gaps from minor timing variation.
    const TRAIL_GAP_SEC = 10;
    if (trkActive && ac.history && ac.history.length > 1) {
      ilsCtx.beginPath();
      let first = true;
      let prevTs = null;
      for (const h of ac.history) {
        if (h.dist_thr > profileNm || h.altitude > PROFILE_MAX_FT) continue;
        const hx = distX(h.dist_thr);
        const hy = altY(h.altitude);
        const isGap = prevTs !== null && (h.ts - prevTs) > TRAIL_GAP_SEC;
        if (first || isGap) { ilsCtx.moveTo(hx, hy); first = false; }
        else ilsCtx.lineTo(hx, hy);
        prevTs = h.ts;
      }
      ilsCtx.strokeStyle  = CT.trail;
      ilsCtx.lineWidth    = 1;
      ilsCtx.stroke();
    }

    // ── Current position dot ─────────────────────────────────────────────────
    if (ac.dist_thr_nm > profileNm || ac.altitude > PROFILE_MAX_FT) continue;

    const x = distX(ac.dist_thr_nm);
    const y = altY(ac.altitude);

    // Near-ground stale: below 1 000 ft AND no data for >20 s.
    // Signal is likely lost on short final.  Show a dimmed dot without label;
    // normal tracker pruning (30–45 s) will remove the aircraft shortly after.
    const nowSec = Date.now() / 1000;
    const nearStale = ac.altitude < 1_000 && (nowSec - ac.last_seen) > 10;

    const dotColor = nearStale ? CT.staleRing : color;

    // Glow ring
    ilsCtx.beginPath();
    ilsCtx.arc(x, y, 8, 0, Math.PI * 2);
    ilsCtx.fillStyle = nearStale ? CT.staleGlow : color + '22';
    ilsCtx.fill();

    // Dot
    ilsCtx.beginPath();
    ilsCtx.arc(x, y, 5, 0, Math.PI * 2);
    ilsCtx.fillStyle = dotColor;
    ilsCtx.fill();
    ilsCtx.strokeStyle = CT.dotBorder;
    ilsCtx.lineWidth   = 1;
    ilsCtx.stroke();

    // Label: callsign, or ICAO24 when no callsign is known.  Omitted when
    // near-stale (dot only).  The glideslope deviation is shown by the dot
    // colour (ON / HIGH / LOW) and no longer printed in the label.
    if (!nearStale) {
      // "*" = autopilot engaged (ADS-B TC 29, version 2 transponders only)
      const label = (ac.callsign || ac.icao) + (ac.ap ? '*' : '');

      acLabels.push({ text: label, x, y, color, right: x > M.left + PW * 0.7 });
    }
  }

  // ── Wind barb overlay for selected aircraft ───────────────────────────────
  if (barbLayerActive && barbSelectedIcao) {
    const hist = (barbHiResActive ? wsWindHiHistory : wsWindHistory)[barbSelectedIcao] || [];
    if (hist.length > 0) {
      // Label and fallback colour from current aircraft state (callsign may not
      // be in the history entry).  Each barb is coloured from its own captured
      // src tag so grey observations stay grey even after the aircraft recovers.
      const selAc = aircraft.find(a => a.icao === barbSelectedIcao);
      const bLabel = selAc ? (selAc.callsign || barbSelectedIcao) : barbSelectedIcao;
      // Corner-label colour: the aircraft's current meteo source (grey when it
      // has left the corridor list).  The per-barb colour is defined inside the
      // loop below and is not in scope for the label.
      const labelColor = selAc ? acColor(selAc.meteo_source) : (pageIsLight() ? '#64748b' : '#94a3b8');

      // Resolve runway heading for HW/TW annotation (once, before the loop).
      // Priority: matched runway of the selected aircraft → runway filter dropdown.
      // If neither resolves to a single known heading, HW annotation is suppressed.
      let barbRwyHdg = null;
      if (selAc?.approach_runway) {
        barbRwyHdg = getRwyHeading(selAc.approach_runway);
      } else {
        barbRwyHdg = getRwyHeading(document.getElementById('ws-ils-rwy').value) ?? null;
      }

      ilsCtx.save();

      for (const obs of hist) {
        if (obs.dist_nm == null || obs.dist_nm < 0 || obs.dist_nm > profileNm) continue;
        if (obs.alt_ft  == null || obs.alt_ft  < 0 || obs.alt_ft  > PROFILE_MAX_FT) continue;
        if (obs.wind_spd == null || obs.wind_dir == null) continue;

        const bx = distX(obs.dist_nm);
        const by = altY(obs.alt_ft);

        // Colour each barb from its own captured quality tag.
        // Falls back to neutral grey when src is absent (old buffer entries).
        const bColor = (obs.src && obs.src !== 'NONE') ? acColor(obs.src) : (pageIsLight() ? '#64748b' : '#94a3b8');
        drawWindBarb(ilsCtx, bx, by, obs.wind_spd, obs.wind_dir, bColor);

        // Label placement — edge detection for canvas boundaries
        const plotBottom = M.top + PH;
        const nearTop    = by - 24 < M.top + 6;
        const nearBot    = by + 24 > plotBottom - 6;
        ilsCtx.textAlign = 'center';

        if (barbHwMode !== 'off' && barbRwyHdg != null) {
          // ── Compute the active component (HW or XW) ──────────────────────
          const isHwMode  = barbHwMode === 'hw';
          const compVal   = isHwMode
            ? hwKt(obs.wind_spd, obs.wind_dir, barbRwyHdg)
            : xwKt(obs.wind_spd, obs.wind_dir, barbRwyHdg);
          const compRound = Math.round(compVal);

          // HW: green = headwind, red = tailwind, amber = near-zero (±5 kt)
          // XW: magnitude-based red gradient (matches approach history palette)
          const lt = pageIsLight();
          const compColor = isHwMode
            ? (compVal > 5 ? (lt ? '#15803d' : '#4ade80') : compVal < -5 ? (lt ? '#b91c1c' : '#f87171') : (lt ? '#a16207' : '#fbbf24'))
            : (Math.abs(compVal) >= 10 ? (lt ? '#b91c1c' : '#fca5a5') : Math.abs(compVal) >= 5 ? (lt ? '#a16207' : '#fcd34d') : (lt ? '#047857' : '#6ee7b7'));

          // HW label: "+12" / "-5"   XW label: "+8" (from right) / "-3" (from left) — knots implied
          const compLabel = `${compRound >= 0 ? '+' : ''}${compRound}`;

          // ── Values off (Val): component label only, in the single-label slot ─
          if (!barbValActive) {
            ilsCtx.fillStyle = compColor;
            ilsCtx.font      = 'bold 10px "Courier New", monospace';
            ilsCtx.fillText(compLabel, bx, nearTop ? by + 16 : by - 38);
            continue;
          }

          // ── Label Y positions (identical logic for HW and XW) ────────────
          let compY, rawY;
          if (barbDclActive) {
            // Dcl ON: raw wind ABOVE (lifted clear of staff), component BELOW
            if (nearTop) {
              compY = by + 14; rawY = by + 26;  // near top: both go down
            } else if (nearBot) {
              rawY = by - 34; compY = by - 22;  // near bottom: both go up
            } else {
              rawY = by - 34; compY = by + 16;  // normal: raw above, component below
            }
          } else {
            // Dcl OFF: both labels on same side, lifted clear of the barb staff (sLen=18 px)
            compY = nearTop ? by + 16 : by - 46;
            rawY  = nearTop ? by + 27 : by - 34;
          }

          ilsCtx.fillStyle = compColor;
          ilsCtx.font      = 'bold 9px "Courier New", monospace';
          ilsCtx.fillText(compLabel, bx, compY);

          ilsCtx.fillStyle = bColor + 'bb';
          ilsCtx.font      = '9px "Courier New", monospace';
          ilsCtx.fillText(
            `${Math.round(obs.wind_dir)}/${Math.round(obs.wind_spd)}`,
            bx, rawY
          );
        } else if (barbValActive) {
          // ── No component annotation active: dir°/spd only ────────────────
          // Lifted ~20 px clear of the barb origin so it doesn't sit on the staff
          const lblY = nearTop ? by + 16 : by - 38;
          ilsCtx.fillStyle = bColor + 'ee';
          ilsCtx.font      = '10px "Courier New", monospace';
          ilsCtx.fillText(
            `${Math.round(obs.wind_dir)}/${Math.round(obs.wind_spd)}`,
            bx, lblY
          );
        }
      }

      // Aircraft identifier in the top-left corner of the plot area
      const hwTag  = (barbHwMode !== 'off' && barbRwyHdg != null)
        ? `  · ${barbHwMode.toUpperCase()} ref ${selAc?.approach_runway ?? '?'} (${barbRwyHdg}°)` : '';
      const hiTag  = barbHiResActive ? '  · HI' : '';
      const dclTag = (barbHwMode !== 'off' && barbDclActive && barbValActive) ? '  · DCL' : '';
      const valTag = barbValActive ? '' : '  · NOVAL';
      ilsCtx.fillStyle = labelColor;
      ilsCtx.font      = 'bold 9px "Courier New", monospace';
      ilsCtx.textAlign = 'left';
      ilsCtx.fillText(
        `\u{1F32C} ${bLabel}  (${hist.length} obs)${barbAutoActive ? '  · AUTO' : ''}${hiTag}${valTag}${dclTag}${hwTag}`,
        M.left + 4, M.top + 22
      );

      ilsCtx.restore();
    } else {
      // Aircraft selected but no wind history yet — show hint, noting any NONE-position data
      const noneHintCount = (wsNoneHistory[barbSelectedIcao] || []).length;
      const hintSuffix    = noneHintCount > 0 ? `  (${noneHintCount} pos-only)` : '';
      ilsCtx.fillStyle  = CT.barbHint;
      ilsCtx.font       = '9px "Courier New", monospace';
      ilsCtx.textAlign  = 'left';
      ilsCtx.fillText(`\u{1F32C} Waiting for wind data…${hintSuffix}`, M.left + 4, M.top + 22);
    }

    // ── NONE position markers: hollow circles colour-coded by reason ────────
    //    'qc'     → amber  — pyModeS quality rejection (turn / high bank angle);
    //               normal maneuvering, no GPS issue.
    //    'freeze' → grey   — our position-freeze gate fired; GPS likely jammed.
    //    'gap'    → grey   — no ADS-B position at all; GPS source dropped out.
    //
    //    Amber circles during localizer intercept are expected and operationally
    //    normal.  Grey circles on established final are worth investigating.
    const NONE_COLOR_QC     = '#fb923c';   // amber  — EHS quality rejection (turns)
    const NONE_COLOR_FREEZE = '#6b7280';   // grey   — position freeze (GPS jamming)
    const NONE_COLOR_GAP    = '#6b7280';   // grey   — position gap   (GPS drop-out)

    const noneObs = wsNoneHistory[barbSelectedIcao] || [];
    if (noneObs.length > 0) {
      ilsCtx.save();
      ilsCtx.lineWidth = 1.5;
      for (const obs of noneObs) {
        if (obs.dist_nm < 0 || obs.dist_nm > profileNm) continue;
        if (obs.alt_ft  < 0 || obs.alt_ft  > PROFILE_MAX_FT) continue;
        ilsCtx.strokeStyle = obs.reason === 'qc' ? NONE_COLOR_QC
                           : obs.reason === 'gap' ? NONE_COLOR_GAP
                           : NONE_COLOR_FREEZE;
        ilsCtx.beginPath();
        ilsCtx.arc(distX(obs.dist_nm), altY(obs.alt_ft), 3, 0, 2 * Math.PI);
        ilsCtx.stroke();
      }
      ilsCtx.restore();
    }

    // ── Pre-corridor NONE markers: smaller amber circles ─────────────────
    // Drawn for the selected aircraft when it was outside the corridor
    // (e.g. wide localizer intercept turn) — only 'qc' reason.
    // Smaller radius (2px vs 3px) distinguishes these from corridor circles.
    const preObs = wsPreCorridorHistory[barbSelectedIcao] || [];
    if (preObs.length > 0) {
      ilsCtx.save();
      ilsCtx.strokeStyle = NONE_COLOR_QC;   // amber — always qc in this buffer
      ilsCtx.lineWidth   = 1.2;
      ilsCtx.setLineDash([2, 2]);            // dashed outline to further distinguish
      for (const obs of preObs) {
        if (obs.dist_nm < 0 || obs.dist_nm > profileNm) continue;
        if (obs.alt_ft  < 0 || obs.alt_ft  > PROFILE_MAX_FT) continue;
        ilsCtx.beginPath();
        ilsCtx.arc(distX(obs.dist_nm), altY(obs.alt_ft), 2, 0, 2 * Math.PI);
        ilsCtx.stroke();
      }
      ilsCtx.setLineDash([]);
      ilsCtx.restore();
    }
  } else if (barbLayerActive) {
    // Layer active but no aircraft selected yet
    ilsCtx.fillStyle  = CT.barbHint;
    ilsCtx.font       = '9px "Courier New", monospace';
    ilsCtx.textAlign  = 'left';
    ilsCtx.fillText('Click a strip to show wind barbs', M.left + 4, M.top + 22);
  }

  // ── METAR surface wind at the threshold ───────────────────────────────────
  // The 10 m wind of the METAR as a barb at 0 NM on the threshold elevation:
  // the lowest true wind of the profile (aircraft replies usually stop at
  // 400–800 ft), so the change from the lowest aircraft barb to the surface
  // is visible.  With HW / XW on, the component for the same runway is shown.
  if (barbLayerActive && metarWind) {
    // anchored just left of the threshold so a barb pointing right stays on the canvas
    drawMetarBarb(aircraft, distX(0) - 10, altY(gsBaseline), CT);
  }

  // ── Callsign labels (on top, with a background) ────────────────────────────
  // Above-right of the dot (above-left near the threshold); a label that
  // would overlap one already placed is moved up.
  ilsCtx.save();
  ilsCtx.font = 'bold 10px "Courier New", monospace';
  ilsCtx.textBaseline = 'alphabetic';
  const placed = [];
  for (const L of acLabels.sort((a, b) => b.y - a.y)) {
    const w = ilsCtx.measureText(L.text).width + 6, h = 12;
    let bx = L.right ? L.x - 9 - w : L.x + 9 - 3;
    let by = L.y - 7 - 10;                                  // box top
    for (let k = 0; k < 6; k++) {
      const hit = placed.find(r => bx < r.x + r.w && bx + w > r.x && by < r.y + r.h && by + h > r.y);
      if (!hit) break;
      by = hit.y - h - 1;
    }
    by = Math.max(M.top, by);
    placed.push({ x: bx, y: by, w, h });
    ilsCtx.fillStyle = CT.labelBg;
    ilsCtx.fillRect(bx, by, w, h);
    ilsCtx.fillStyle = L.color;
    ilsCtx.textAlign = 'left';
    ilsCtx.fillText(L.text, bx + 3, by + 10);
  }
  ilsCtx.restore();
}

/** METAR surface-wind barb (cyan) with its label, at the threshold point. */
function drawMetarBarb(aircraft, x, y, CT) {
  const mw = metarWind;
  const gust = mw.gust ? `G${mw.gust}` : '';
  let txt;
  ilsCtx.save();
  if (mw.variable || mw.dir == null) {
    ilsCtx.strokeStyle = CT.metar; ilsCtx.lineWidth = 1.5;
    ilsCtx.beginPath(); ilsCtx.arc(x, y, 5, 0, 2 * Math.PI); ilsCtx.stroke();
    txt = `MET VRB/${mw.spd}${gust}`;
  } else {
    drawWindBarb(ilsCtx, x, y, mw.spd, mw.dir, CT.metar);
    ilsCtx.fillStyle = CT.metar;
    ilsCtx.beginPath(); ilsCtx.arc(x, y, 2.5, 0, 2 * Math.PI); ilsCtx.fill();
    txt = `MET ${String(mw.dir).padStart(3, '0')}/${mw.spd}${gust}`;
    // Component for the runway of the selected aircraft (or the dropdown)
    if (barbHwMode !== 'off') {
      const selAc = aircraft.find(a => a.icao === barbSelectedIcao);
      const hdg = getRwyHeading(selAc?.approach_runway || document.getElementById('ws-ils-rwy').value);
      if (hdg != null) {
        const c = Math.round(barbHwMode === 'hw' ? hwKt(mw.spd, mw.dir, hdg) : xwKt(mw.spd, mw.dir, hdg));
        txt += `  ${c >= 0 ? '+' : ''}${c} ${barbHwMode.toUpperCase()}`;
      }
    }
  }
  ilsCtx.fillStyle = CT.metar;
  ilsCtx.font      = 'bold 9px "Courier New", monospace';
  ilsCtx.textAlign = 'right';
  ilsCtx.fillText(txt, x - 10, y + 13);
  ilsCtx.restore();
}

// ── QNH-corrected glideslope status ──────────────────────────────────────────
/**
 * Compute GS badge status in the browser where the live QNH is available.
 * The server also QNH-corrects its gs_status once the METAR QNH is known, but
 * this JS version additionally applies the WS_GS_OFFSET_FT trim and reacts to
 * the browser's own QNH refresh immediately, so the strip badge and the canvas
 * dot always agree.
 */
function computeGsStatus(ac) {
  if (ac.dist_thr_nm == null || ac.dist_thr_nm > 20) return 'FAR';
  const qnhCorr  = (1013.25 - currentQnh) * 27;
  const baseline = WS_THR_ELEVATION_FT + WS_GS_OFFSET_FT + qnhCorr;
  const expected = baseline + ac.dist_thr_nm * GS_FT_PER_NM;
  const delta    = ac.altitude - expected;
  if (Math.abs(delta) <= GS_TOL_FT) return 'ON';
  return delta > 0 ? 'HIGH' : 'LOW';
}

// ── Wind barb drawing ─────────────────────────────────────────────────────────
/**
 * Draw a standard meteorological wind barb at canvas position (x, y).
 *
 * Staff points FROM the wind direction (meteorological convention).
 * Pennant = 50 kt, full barb = 10 kt, half barb = 5 kt.
 */
function drawWindBarb(ctx, x, y, speedKt, dirFrom, color) {
  if (speedKt == null || dirFrom == null) return;
  const spd = Math.round(speedKt / 5) * 5;

  if (spd === 0) {
    // Calm — open circle
    ctx.strokeStyle = color; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.stroke();
    return;
  }

  const rad  = dirFrom * Math.PI / 180;
  const sLen = 18;
  const ex   = x + sLen * Math.sin(rad);
  const ey   = y - sLen * Math.cos(rad);

  // Staff
  ctx.strokeStyle = color; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();

  let rem = spd, pos = 0;
  const step = 4;

  // Pennants (50 kt) — filled triangle
  while (rem >= 50) {
    const sx = ex - pos * Math.sin(rad), sy = ey + pos * Math.cos(rad);
    const tx = sx + 9 * Math.cos(rad),  ty = sy + 9 * Math.sin(rad);
    const mx = sx + step * Math.sin(rad), my = sy - step * Math.cos(rad);
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(tx, ty); ctx.lineTo(mx, my);
    ctx.closePath(); ctx.fill();
    pos += step + 2; rem -= 50;
  }
  // Full barbs (10 kt)
  ctx.lineWidth = 1.5;
  while (rem >= 10) {
    const sx = ex - pos * Math.sin(rad), sy = ey + pos * Math.cos(rad);
    const px = sx + 8 * Math.cos(rad),  py = sy + 8 * Math.sin(rad);
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(px, py); ctx.stroke();
    pos += step; rem -= 10;
  }
  // Half barb (5 kt)
  if (rem >= 5) {
    const sx = ex - pos * Math.sin(rad), sy = ey + pos * Math.cos(rad);
    const px = sx + 4 * Math.cos(rad),  py = sy + 4 * Math.sin(rad);
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(px, py); ctx.stroke();
  }
}

// ── Runway filter helper ──────────────────────────────────────────────────────
/**
 * Returns true if `rwy` matches the selector value.
 * Supports paired options: "04L&R" matches "04L" or "04R";
 * "22L&R" matches "22L" or "22R".  Empty selector matches all.
 */
function matchesRwyFilter(rwy, filter) {
  if (!filter) return true;
  if (filter === '04L&R') return rwy === '04L' || rwy === '04R';
  if (filter === '22L&R') return rwy === '22L' || rwy === '22R';
  return rwy === filter;
}

// ── Flight strips ─────────────────────────────────────────────────────────────

function srcClass(src) {
  const s = (src || 'NONE').toLowerCase();
  return `src-${s}`;
}

function fmtVs(vr) {
  if (vr == null) return { text: '—', cls: '' };
  const abs  = Math.abs(Math.round(vr));
  const sign = vr > 50 ? '↑' : vr < -50 ? '↓' : '→';
  const cls  = vr > 50 ? 'climbing' : vr < -50 ? 'descending' : '';
  return { text: `${sign} ${abs}`, cls };
}

function fmtAlt(alt) {
  if (alt == null) return '—';
  return alt.toLocaleString() + ' ft';
}

function fmtDist(nm) {
  if (nm == null) return '—';
  return nm.toFixed(1) + ' NM';
}

function fmtWind(spd, dir) {
  if (spd == null || dir == null) return null;
  return `${Math.round(dir)}° / ${Math.round(spd)} kt`;
}

function fmtTemp(t) {
  if (t == null) return null;
  const sign = t >= 0 ? '+' : '';
  return `${sign}${t.toFixed(1)} °C`;
}

function gsClass(gs) {
  switch (gs) {
    case 'ON':   return 'gs-on';
    case 'HIGH': return 'gs-high';
    case 'LOW':  return 'gs-low';
    default:     return 'gs-far';
  }
}

// ── Windshear detection (v2, server-side) ─────────────────────────────────────
// From 24 Oct 2026 the detection runs on the server for every aircraft on final
// (collector/shear.py): headwind ramps along the path from the aircraft's own
// BDS 5,0 replies (TAS − GS), scaled to a 1-km equivalent ΔV·(1 km/L)^⅓, and the
// change of the 200-ft band winds (as headwind) against all landings and departures of the previous
// 45 min.  /api/windshear/state returns the active alerts (ws_events) and the
// alert log of the last 24 h (ws_log).  The six browser algorithms of May –
// Oct 2026 (Pair, Gradient, Energy, Rate, Baseline, Kinematic) were retired —
// see doc/Windshear_Algorithms_v1_Legacy.pdf.
const WS_LEVEL = {
  adv: { name: 'WS advisory',      short: 'ADV', sev: 'monitor' },
  wsa: { name: 'Windshear alert',  short: 'WSA', sev: 'warning' },
  mba: { name: 'Microburst alert', short: 'MBA', sev: 'alarm'   },
};
const LV_RANK   = { adv: 0, wsa: 1, mba: 2 };
const SEV_ORDER = { monitor: 0, warning: 1, alarm: 2 };
const SEV_LV    = { monitor: 'adv', warning: 'wsa', alarm: 'mba' };
let lastShearEvents = [];   // active alerts (mapped for drawing)
let wsServerLog     = [];   // the server's alert log, newest first

/** Server alert → the fields the strips, banner and ILS profile draw. */
function mapWsEvent(e) {
  const lv = WS_LEVEL[e.lvl] || WS_LEVEL.adv;
  const a1 = e.a1 ?? 0, a2 = e.a2 ?? 0;
  return { ...e, severity: lv.sev, alt_high: Math.max(a1, a2), alt_low: Math.min(a1, a2),
           delta_kt: Math.round(e.kind === 'band' ? Math.abs(e.a) : Math.abs(e.dv)),
           hw_trend: e.dir };
}

// ── ICAO-style alert message (from 28 Oct 2026, collector/shear.py alert_msg) ──
// "15A WSA 15K+ 2MF": runway + A arrival / D departure · level · headwind change
// in kt (- loss, + gain) · where first met: RWY, <n>MF (n-mile final) or, on a
// climb-out, the altitude (1400FT).  The form of the airport windshear systems
// (LLWAS / TDWR, Hong Kong); ADV is our own advisory level.  Research messages
// from Mode S data, not operational alerts.
const WS_MSG_NOTE = 'Research message from Mode S data — not an operational windshear alert';
/** The alert's ICAO-style message (server field msg; a short fallback without it). */
function wsMsg(e) {
  if (e.msg) return e.msg;
  const kt = Math.round(Math.abs(e.kind === 'band' ? e.a : e.dv) || 0);
  return `${e.rwy || '??'}${e.ph === 'dep' ? 'D' : 'A'} ${(WS_LEVEL[e.lvl] || WS_LEVEL.adv).short} ${kt}K${e.dir === 'loss' ? '-' : '+'}`;
}
/** Message + spoken form for a tooltip. */
function wsMsgTip(e) {
  return `${wsMsg(e)}${e.say ? `  ·  “${e.say}”` : ''}\n(${WS_MSG_NOTE})`;
}

/** One-line description of an alert (banner / log tooltip). */
function wsEventText(e, long = false) {
  const kt  = e.kind === 'band' ? Math.abs(e.a) : Math.abs(e.dv);
  const dir = e.dir === 'loss' ? 'headwind loss' : 'headwind gain';
  if (e.kind === 'band') {
    const s = `${Math.round(kt)} kt ${dir} at ${e.b} ft vs the last 45 min`;
    // a turboprop's climb-out has higher limits (from 27 Oct 2026, report version 6)
    const thr = e.bthr ? `\nTurboprop climb-out: limits ${e.bthr} / ${+(e.bthr * 1.5).toFixed(1)} kt (more scatter than the jets)` : '';
    return long ? `${s} (${e.ref >= 0 ? '+' : ''}${e.ref} kt before, ${wsRefWho(e.bph, e.ph === 'dep', e.n)})${thr}` : s;
  }
  const km = (e.L / 1000).toFixed(1);
  const s = `${Math.round(kt)} kt ${dir} over ${km} km, ${e.a1}→${e.a2} ft`;
  if (!long) return s;
  const f = e.fh != null ? `  ·  F (horizontal, 1 km) ${e.fh.toFixed(2)}` : '';
  const d = (e.d1 != null && e.d2 != null) ? `  ·  ${e.d1.toFixed(1)}→${e.d2.toFixed(1)} NM` : '';
  return `${s}${d}\n1-km equivalent ${e.sc} kt${f}`;
}

// Reference flights of a band comparison (from 27 Oct 2026, report version 5): the
// flights of the same phase when there were ≥ 5 of them in the band, else all of them
// with the landing / departure airspeed bias removed (collector/shear.py PHASE_HW_BIAS).
function wsRefWho(ph, dep, n) {
  if (ph === 'same') return `${n} ${dep ? 'departures' : 'landings'}`;
  if (ph === 'all') return `${n} landings and departures, phase bias removed`;
  return `${n} landings and departures`;
}

// ── Confirmation of ramp alerts by the neighbouring landings (from 27 Oct 2026) ──
// Server side (collector/shear.py confirmation()): another landing on the same
// runway direction within ±15 min had a ramp of the same sign (≥ 7 kt per 1 km)
// within ±300 ft.  Only a label — the alert level is not changed.
// From 15 Nov 2026 "confirmed" needs at least 2 such landings that are also a
// quarter of those checked (1 is enough among up to 3): on a gusty day one of
// six neighbours has such a ramp at the right height by chance, and with the
// old rule (1 is enough) 66 % of the advisories were "confirmed" where chance
// alone gave 50 %.  The server sends the verdict as cf.c (collector/shear.py
// confirmed()); reports stored before that are judged here by the same rule.
const WS_CF_RULE = 'same runway direction ±15 min, same-sign ramp ≥ 7 kt per 1 km within ±300 ft; confirmed when at least 2 and a quarter of them had it, or 1 of up to 3';
function wsCfOk(cf) { if (!cf) return false; if (cf.c != null) return !!cf.c;
  const n = (cf.b || 0) + (cf.a || 0), m = (cf.nb || 0) + (cf.na || 0);
  return n > 0 && (m <= 3 || (n >= 2 && n >= 0.25 * m)); }
/** Short tag of a report's confirmation (cf): ' ✓2', ' iso', or '' (none). */
function wsCfTag(cf) {
  if (!cf) return '';
  const n = (cf.b || 0) + (cf.a || 0);
  return wsCfOk(cf) ? ` ✓${n}` : (cf.fin ? ' iso' : ' iso?');
}
/** One line for a tooltip: confirmed / not confirmed / isolated, with the counts. */
function wsCfText(cf) {
  if (!cf) return '';
  const n = (cf.b || 0) + (cf.a || 0);
  const seen = cf.fin ? `${cf.nb + cf.na} nearby landings (${cf.nb} before, ${cf.na} after)` : `${cf.nb} earlier landings (the following ones not yet known)`;
  const again = cf.fin ? '' : ' (checked again 15 min after the landing)';
  if (wsCfOk(cf)) return `Confirmed: the same ramp was seen by ${n} of ${seen} — a shear layer or front`;
  return (n ? `Not confirmed: the same ramp was seen by only ${n} of ${seen} — as often happens by chance in gusty air; probably turbulence`
            : `Isolated: not seen by ${seen} — a single aircraft, probably turbulence`) + again;
}
/** The same for a live alert of the log (cf / cfn / cfin; cfc = the server's verdict). */
function wsEvCf(e) {
  if (e.kind !== 'ramp' || e.cfn == null) return null;
  const c = e.cfc == null ? undefined : e.cfc;
  return e.cfin ? { b: e.cf || 0, a: 0, nb: e.cfn, na: 0, fin: true, c, _ev: true }
                : { b: e.cf || 0, a: null, nb: e.cfn, na: null, fin: false, c };
}

// ── Windshear helpers ────────────────────────────────────────────────────────

/** Return the approach magnetic heading for a runway designator, or null. */
function getRwyHeading(rwy) { return RWY_HEADINGS[rwy] ?? null; }

/**
 * Headwind component (kt) of a wind observation for a given runway heading.
 * Positive = headwind, negative = tailwind.
 * Formula: spd × cos(windDir − rwyHdg)
 */
function hwKt(windSpd, windDir, rwyHdg) {
  return windSpd * Math.cos((windDir - rwyHdg) * Math.PI / 180);
}

/**
 * Crosswind component (kt) of a wind observation for a given runway heading.
 * Positive = wind from right of runway centreline, negative = from left.
 * Formula: spd × sin(windDir − rwyHdg)
 */
function xwKt(windSpd, windDir, rwyHdg) {
  return windSpd * Math.sin((windDir - rwyHdg) * Math.PI / 180);
}


// ── Alert level selector ──────────────────────────────────────────────────────
/**
 * Minimum level that shows the alert banner, the flight-strip badge and the
 * band on the ILS profile: off · adv (advisory ≥ 10 kt) · wsa (windshear
 * alert ≥ 15 kt) · mba (microburst alert ≥ 30 kt loss).  The log always lists
 * all levels.  Earlier saved choices (monitor / warning / alarm) are mapped.
 */
let wsAlertLevel = (() => {
  try {
    const v = localStorage.getItem('ms_ws_alert_lvl');
    if (v) return v;
    return ({ monitor: 'adv', warning: 'wsa', alarm: 'mba' })[localStorage.getItem('ms_ws_alert_level')] || 'wsa';
  } catch (_) { return 'wsa'; }
})();

function levelShown(lvl) {
  return wsAlertLevel !== 'off' && (LV_RANK[lvl] ?? 0) >= (LV_RANK[wsAlertLevel] ?? 1);
}
function severityMeetsLevel(severity) { return levelShown(SEV_LV[severity]); }

/** Alert banner at the top of the page (active alerts at or above the chosen level). */
function updateAlertBanner(events) {
  const banner = document.getElementById('ws-alert-banner');
  const active = events.filter(e => levelShown(e.lvl));
  if (active.length === 0) {
    banner.className = 'ws-alert-banner ws-alert-hidden';
    return;
  }
  const hasMba = active.some(e => e.lvl === 'mba');
  const hasWsa = active.some(e => e.lvl === 'wsa');
  const cls  = hasMba ? 'ws-alert-severe' : 'ws-alert-moderate';
  const icon = hasMba ? '🔴' : '⚠';
  const head = hasMba ? 'MICROBURST ALERT' : hasWsa ? 'WINDSHEAR ALERT' : 'WINDSHEAR ADVISORY';
  const tags = active.map(e => {
    const tip = wsMsgTip(e).replace(/\n/g, ' ').replace(/"/g, '&quot;');
    return `<span class="ws-alert-tag" title="${tip}"><span class="ws-alert-msg">${wsMsg(e)}</span> · ${wsEventText(e).replace(/^\d+ kt headwind (loss|gain) /, '')}  [${e.cs || e.icao}]</span>`;
  }).join(' ');
  banner.className = `ws-alert-banner ${cls}`;
  banner.innerHTML = `${icon} ${head} <span class="ws-research-tag" title="${WS_MSG_NOTE}">research</span> &nbsp; ${tags}`;
}

// ── Emergency squawk alarm banner ─────────────────────────────────────────────
/**
 * Show/hide the full-page emergency squawk banner.
 * Scans ALL tracked aircraft (not just corridor) so a squawking aircraft
 * that is still on radar but outside the ILS corridor is still flagged.
 */
function updateSqkAlarm(aircraft) {
  const alarm = document.getElementById('ws-sqk-alarm');
  if (!alarm) return;

  const SQK_EMG = { '7500': 'HIJACK', '7600': 'NORDO', '7700': 'MAYDAY' };
  const emgAc = (aircraft || []).filter(ac => {
    const sqk = ac.squawk ? String(ac.squawk).padStart(4, '0') : null;
    return sqk && SQK_EMG[sqk];
  });

  if (emgAc.length === 0) {
    alarm.className = 'ws-sqk-alarm ws-sqk-alarm-hidden';
    return;
  }

  const tags = emgAc.map(ac => {
    const sqk  = String(ac.squawk).padStart(4, '0');
    const type = SQK_EMG[sqk];
    const cs   = ac.callsign || ac.icao;
    return `<span class="ws-sqk-alarm-tag">${cs} · ${sqk} ${type}</span>`;
  }).join(' ');

  alarm.className = 'ws-sqk-alarm';
  alarm.innerHTML = `⚠ EMERGENCY SQUAWK &nbsp; ${tags}`;
}

// ── Alert level selector (dropdown) ──────────────────────────────────────────
(function () {
  const sel = document.getElementById('ws-alert-level');
  if (!sel) return;
  sel.value = wsAlertLevel;
  sel.addEventListener('change', e => {
    wsAlertLevel = e.target.value;
    try { localStorage.setItem('ms_ws_alert_lvl', wsAlertLevel); } catch (_) {}
    renderStrips(lastAircraft, lastShearEvents);
    drawIlsProfile(lastAircraft.filter(ac => ac.in_corridor), lastShearEvents);
    updateAlertBanner(lastShearEvents);
  });
})();

function buildStrip(ac, wsSeverity = null, wsTip = '') {
  const vs     = fmtVs(ac.vert_rate);
  const wind   = fmtWind(ac.best_wind_spd, ac.best_wind_dir);
  const temp   = fmtTemp(ac.best_temp);
  const gs     = computeGsStatus(ac);
  const rwyTxt = ac.approach_runway || '?';
  const rwyClass = ac.approach_runway ? '' : 'rwy-none';

  const wsBadge = wsSeverity
    ? `<div class="ws-ws-badge ws-${wsSeverity}"${wsTip ? ` title="${wsTip.replace(/\n/g, ' ').replace(/"/g, '&quot;')}"` : ''}>${(WS_LEVEL[SEV_LV[wsSeverity]] || WS_LEVEL.adv).short}</div>`
    : '';

  // Squawk badge
  const SQK_EMG = { '7500': 'HIJACK', '7600': 'NORDO', '7700': 'MAYDAY' };
  const sqk     = ac.squawk ? String(ac.squawk).padStart(4, '0') : null;
  const sqkType = sqk ? SQK_EMG[sqk] : null;
  const sqkBadge = sqk
    ? `<span class="ws-sqk-badge${sqkType ? ' ws-sqk-emg' : ''}">${sqk}</span>`
    : '';

  // Emergency squawk flash (higher priority than GA flash in the label slot)
  const sqkFlash = sqkType
    ? `<div class="ws-sqk-flash">⚠ ${sqkType}</div>`
    : '';

  // Go-around flash label (only shown when no emergency squawk overrides)
  const gaFlash = (!sqkType && ac.ga_flash)
    ? `<div class="ws-ga-flash">✈ GO-AROUND</div>`
    : '';

  // Return-approach badge next to callsign
  const returnBadge = ac.is_return
    ? `<span class="ws-return-badge">${ac.ga_count > 1 ? (ac.ga_count + 1) + 'x' : '2nd'} APP</span>`
    : '';

  // Headwind component label: positive = headwind, negative = tailwind
  const hw = ac.headwind_kt != null
    ? (ac.headwind_kt >= 0
        ? `+${ac.headwind_kt.toFixed(0)} kt HW`
        : `${ac.headwind_kt.toFixed(0)} kt TW`)
    : null;

  const row = (label, val) =>
    `<div class="ws-sd"><span class="ws-sd-label">${label}</span><span class="ws-sd-val${val == null ? ' ws-sd-nil' : ''}">${val ?? '—'}</span></div>`;

  // Row 2: callsign (always shown, — if unknown) | aircraft type (always shown, — if unknown)
  const csDisplay   = (ac.callsign && ac.callsign !== ac.icao) ? ac.callsign : '—';
  const typeDisplay = ac.aircraft_type || '—';
  const typeNil     = ac.aircraft_type ? '' : ' ws-sd-nil';

  // Row 3: registration · ICAO24 (both always shown)
  const regDisplay  = ac.registration || '—';
  const icaoDisplay = ac.icao;

  const barbSelClass = (barbLayerActive && ac.icao === barbSelectedIcao) ? ' ws-strip-barb-sel' : '';

  return `
<div class="ws-strip ${srcClass(ac.meteo_source)}${wsSeverity ? ' ws-strip-shear' : ''}${barbSelClass}${ac.landed ? ' ws-strip-landed' : ''}" data-icao="${ac.icao}"${ac.landed ? ` title="Landed? No new position for ${ac.landed} s — goes after 30 s"` : ''}>
  <div class="ws-strip-top">
    <div class="ws-strip-rwy ${rwyClass}">${rwyTxt}</div>
    <div class="ws-strip-vs ${vs.cls}">${vs.text} fpm</div>
    ${ac.ap ? `<div class="ws-ap-badge" title="Autopilot engaged${ac.ap_app ? ', approach mode' : ''} (ADS-B target state, version 2 transponders only)">AP</div>` : ''}
    <div class="ws-gs-badge ${ac.landed ? 'ws-gs-landed' : gsClass(gs)}">${ac.landed ? 'LANDED?' : gs}</div>
    ${sqkBadge}${wsBadge}
  </div>
  ${(sqkFlash || gaFlash) ? `<div class="ws-strip-flash-row">${sqkFlash}${gaFlash}</div>` : ''}
  <div class="ws-strip-id">
    <span class="ws-strip-callsign">${csDisplay}</span>
    ${returnBadge}
    <span class="ws-strip-type${typeNil}">${typeDisplay}</span>
  </div>
  <div class="ws-strip-reg">
    <span>${regDisplay}</span>
    <span class="ws-strip-icao">${icaoDisplay}</span>
  </div>
  <div class="ws-strip-data">
    ${row('Alt',  fmtAlt(ac.altitude))}
    ${row('Dist', fmtDist(ac.dist_thr_nm))}
    ${row('Wind', wind)}
    ${row('HW',   hw)}
    ${row('GS',   ac.groundspeed != null ? Math.round(ac.groundspeed) + ' kt' : null)}
    ${row('Temp', temp)}
    ${row('IAS',  ac.ias != null ? ac.ias + ' kt' : null)}
    ${row('XT',   ac.cross_track_nm != null ? ac.cross_track_nm.toFixed(1) + ' NM' : null)}
  </div>
</div>`;
}

function renderStrips(aircraft, shearEvents = []) {
  const container  = document.getElementById('ws-strips');
  const selectedRwy = document.getElementById('ws-ils-rwy').value;

  // Only show aircraft that are inside an ILS corridor, filtered by runway selector
  const onApproach = (aircraft || []).filter(ac =>
    ac.in_corridor && matchesRwyFilter(ac.approach_runway, selectedRwy)
  );

  if (onApproach.length === 0) {
    const msg = selectedRwy
      ? `No aircraft on ${selectedRwy}`
      : 'No aircraft inside ILS corridor';
    container.innerHTML = `<div class="ws-no-traffic">${msg}</div>`;
    return;
  }

  // Build a map of icao → highest shear severity for badge rendering.
  // Only events at or above the active alert level get a strip badge.
  // Pairwise events carry icao_low / icao_high; single-aircraft carry icao.
  const wsMap = new Map(), wsMsgMap = new Map();
  for (const ev of shearEvents) {
    if (!levelShown(ev.lvl)) continue;
    const bump = (icao) => {
      if (!icao) return;
      const cur = wsMap.get(icao);
      if (!cur || SEV_ORDER[ev.severity] > SEV_ORDER[cur]) { wsMap.set(icao, ev.severity); wsMsgMap.set(icao, wsMsgTip(ev)); }
    };
    bump(ev.icao_low);
    bump(ev.icao_high);
    bump(ev.icao);
  }

  // Preserve scroll position
  const scrollTop = container.scrollTop;
  container.innerHTML = onApproach.map(ac => buildStrip(ac, wsMap.get(ac.icao) || null, wsMsgMap.get(ac.icao))).join('');
  container.scrollTop = scrollTop;
}

// ── Weather (METAR / TAF / QNH) ───────────────────────────────────────────────
// QNH kept as a module-level variable so drawIlsProfile() can use it.
let currentQnh = 1013.25;

// ── METAR staleness indicator ─────────────────────────────────────────────────
let metarIssuedMs = null;   // UTC timestamp (ms) of the most recently parsed METAR issue time

/**
 * Parse the DDHHMM Z group from a raw METAR string (e.g. "EFHK 281550Z …")
 * and return a UTC Date timestamp in milliseconds, or null on failure.
 */
function parseMetarTime(metarStr) {
  if (!metarStr) return null;
  const m = metarStr.match(/\b(\d{2})(\d{2})(\d{2})Z\b/);
  if (!m) return null;
  const day = parseInt(m[1], 10);
  const hr  = parseInt(m[2], 10);
  const mn  = parseInt(m[3], 10);
  const now = new Date();
  let   yr  = now.getUTCFullYear();
  let   mo  = now.getUTCMonth();   // 0-based
  // If reported day is ahead of today by more than 1 (clock skew / month boundary),
  // the METAR belongs to the previous month.
  if (day > now.getUTCDate() + 1) {
    mo -= 1;
    if (mo < 0) { mo = 11; yr -= 1; }
  }
  return Date.UTC(yr, mo, day, hr, mn, 0, 0);
}

/**
 * Apply or remove the staleness colour class on the METAR <pre> element
 * based on how many minutes have passed since the METAR was issued.
 * Called after every fetchWx() AND every minute via setInterval so the
 * colour transitions happen on time even when no new METAR arrives.
 */
function checkMetarAge() {
  const el = document.getElementById('ws-metar-text');
  if (!el) return;
  if (metarIssuedMs == null) { el.classList.remove('ws-metar-stale-orange', 'ws-metar-stale-red'); return; }
  const ageMin = (Date.now() - metarIssuedMs) / 60_000;
  if (ageMin >= 90) {
    el.classList.remove('ws-metar-stale-orange');
    el.classList.add('ws-metar-stale-red');
  } else if (ageMin >= 60) {
    el.classList.remove('ws-metar-stale-red');
    el.classList.add('ws-metar-stale-orange');
  } else {
    el.classList.remove('ws-metar-stale-orange', 'ws-metar-stale-red');
  }
}

async function fetchWx() {
  try {
    const r = await fetch('/api/wx');
    if (!r.ok) return;
    const d = await r.json();

    const metarEl = document.getElementById('ws-metar-text');
    const tafEl   = document.getElementById('ws-taf-text');
    if (metarEl) metarEl.textContent = d.metar || '—';
    if (tafEl)   tafEl.textContent   = d.taf   || '—';

    // Parse the METAR issue time and immediately update the staleness colour
    metarIssuedMs = parseMetarTime(d.metar);
    checkMetarAge();

    if (d.qnh_hpa != null) {
      currentQnh = d.qnh_hpa;
      document.getElementById('ws-qnh-val').textContent = d.qnh_hpa.toFixed(0);
      // Redraw profile with updated QNH immediately
      drawIlsProfile(lastAircraft.filter(ac => ac.in_corridor), lastShearEvents);
    }

    // Update METAR wind for the Windrose and redraw
    if (d.metar_wind !== undefined) {
      metarWind = d.metar_wind;
      drawWindrose();
    }
  } catch (_) { /* silent */ }
}

fetchWx();
setInterval(fetchWx,       10 * 60 * 1000);

// ── WS & near reports in the METAR box (from 2026-11-01) ──────────────────────
// Under the METAR, the METARs with a windshear group (WS R22L …) and the pilot
// reports near the airport (ARS / WXREP / SIGMET within the set distance, at or
// below 10 000 ft) of the last 12 hours — the Approach History's Reports list
// "WS & near" with the same colours and font; nothing is shown when there are none.
const METAR_REPS_HOURS = 12;
async function fetchMetarReps() {
  const box = document.getElementById('ws-metar-reps'), body = document.getElementById('ws-metar-reps-body');
  const nEl = document.getElementById('ws-metar-reps-n');
  if (!box || !body) return;
  try {
    const r = await fetch(`/api/wx/reports?hours=${METAR_REPS_HOURS}&ws=1&near=1&limit=200`);
    if (!r.ok) return;
    const list = _repItems(await r.json());
    const sec = box.parentElement;
    if (!list.length) {
      box.style.display = 'none'; body.innerHTML = ''; sec.classList.remove('ws-wx-has-reps');
      if (nEl) { nEl.textContent = ''; nEl.title = ''; }
      return;
    }
    body.innerHTML = list.map(_repRowHtml).join('');
    box.style.display = ''; sec.classList.add('ws-wx-has-reps');
    if (nEl) {
      const nMet = list.filter(i => i.met).length, nRep = list.length - nMet;
      nEl.textContent = ` · WS & near ${METAR_REPS_HOURS} h: ` +
        [nMet ? `${nMet} METAR${nMet === 1 ? '' : 's'} with WS` : '', nRep ? `${nRep} pilot report${nRep === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');
      nEl.title = `The METARs with a windshear group and the pilot reports near the airport of the last ${METAR_REPS_HOURS} hours, newest first — as the Approach History's Reports list with "WS & near"`;
    }
  } catch (_) { /* silent */ }
}
fetchMetarReps();
setInterval(fetchMetarReps, 3 * 60 * 1000);  // the pilot reports are fetched every few minutes on the server
setInterval(checkMetarAge,      60 * 1000);  // re-check age every minute for timely colour transitions

// ── The map's traffic (from 2026-11-01; before an ILS Only on / off toggle) ───────
// The button steps ILS Only → Departures → All 30NM → All 100NM (ms_ws_mapac, default ILS Only;
// All 100NM from 2026-11-01 later the same morning, to follow the traffic of a wider area),
// as the phone's approach map: Departures adds the climb-outs within the windshear
// radius (15 NM, below 5 000 ft), All 30NM every aircraft within 30 NM at any level
// (/api/windshear/state &near=1, the list "near"); with either of them the EDR lines
// also show the departures.
const WS_MAP_MODES = ['ils', 'dep', 'all', 'all100'];
const WS_MAP_TXT = { ils: 'ILS Only', dep: 'Departures', all: 'All 30NM', all100: 'All 100NM' };
const WS_MAP_NM = { all: 30, all100: 100 };
let wsMapMode = (() => { try { const v = localStorage.getItem('ms_ws_mapac'); return WS_MAP_MODES.includes(v) ? v : 'ils'; } catch (_) { return 'ils'; } })();
let wsNear = [];                                    // the other traffic of the last poll
const ilsFilterBtn  = document.getElementById('ws-ils-filter');
function wsMapAircraft() {                          // the tracker's corridor aircraft + the others
  if (wsMapMode === 'ils') return lastAircraft;
  const corr = lastAircraft.filter(a => a.in_corridor);
  // a go-around that has left the corridor comes in the other traffic (live_state),
  // which has no go-around phase: take it from the tracker, so that its label shows
  // the red GA in Departures / All 30NM / All 100NM as well (from 2026-11-01)
  const ga = {};
  for (const a of lastAircraft) if (!a.in_corridor && a.ga_phase === 'GO_AROUND' && !a.landed) ga[a.icao] = a;
  const near = (wsMapMode === 'dep' ? wsNear.filter(a => a.dep || ga[a.icao]) : wsNear)
    .map(a => ga[a.icao] ? Object.assign({}, a, { ga_phase: 'GO_AROUND', ga_flash: !!ga[a.icao].ga_flash }) : a);
  return corr.concat(near);
}
function wsMapModeShow() {
  ilsFilterBtn.textContent = WS_MAP_TXT[wsMapMode];
  ilsFilterBtn.classList.add('active');
}
wsMapModeShow();
ilsFilterBtn.addEventListener('click', () => {
  wsMapMode = WS_MAP_MODES[(WS_MAP_MODES.indexOf(wsMapMode) + 1) % WS_MAP_MODES.length];
  try { localStorage.setItem('ms_ws_mapac', wsMapMode); } catch (_) {}
  wsMapModeShow();
  if (wsMapMode === 'ils') wsNear = [];
  updateMapMarkers(wsMapAircraft());
  wsDrawEdr();
  fetchApproachState();
});

// ── Speed vectors button (from 29 Oct 2026) ───────────────────────────────────
(function () {
  const btn = document.getElementById('ws-vec-btn');
  if (!btn) return;
  const show = () => {
    btn.textContent = wsVecSec ? `Vec ${wsVecSec < 60 ? wsVecSec + ' s' : wsVecSec / 60 + ' min'}` : 'Vec';
    btn.classList.toggle('active', !!wsVecSec);
  };
  show();
  btn.addEventListener('click', () => {
    wsVecSec = WS_VEC_STEPS[(WS_VEC_STEPS.indexOf(wsVecSec) + 1) % WS_VEC_STEPS.length];
    try { localStorage.setItem('ms_ws_vec', String(wsVecSec)); } catch (_) {}
    show();
    updateMapMarkers(wsMapAircraft());
  });
})();

// ── Label level button (from 30 Oct 2026) ─────────────────────────────────────
(function () {
  const btn = document.getElementById('ws-lbl-btn');
  if (!btn) return;
  const show = () => { btn.textContent = `Lbl ${WS_LBL_NAME[wsLblLvl]}`; };
  show();
  btn.addEventListener('click', () => {
    wsLblLvl = WS_LBL_STEPS[(WS_LBL_STEPS.indexOf(wsLblLvl) + 1) % WS_LBL_STEPS.length];
    try { localStorage.setItem('ms_ws_lbl', wsLblLvl); } catch (_) {}
    show();
    updateMapMarkers(wsMapAircraft());
  });
})();

// ── History plots and range rings buttons (from 30 Oct 2026, as the Live Map) ──
(function () {
  const hb = document.getElementById('ws-hist-btn'), rb = document.getElementById('ws-rings-btn');
  const showH = () => { if (hb) { hb.textContent = wsHistN ? `Hist ${wsHistN}` : 'Hist'; hb.classList.toggle('active', !!wsHistN); } };
  const showR = () => { if (rb) { rb.textContent = wsRingNm ? `Rings ${wsRingNm}` : 'Rings'; rb.classList.toggle('active', !!wsRingNm); } };
  showH(); showR();
  if (hb) hb.addEventListener('click', () => {
    const S = AtcDisplay.HIST_STEPS;
    wsHistN = S[(S.indexOf(wsHistN) + 1) % S.length];
    AtcDisplay.lsSet('ms_ws_hist', wsHistN); showH(); wsCanvas.redraw();
  });
  if (rb) rb.addEventListener('click', () => {
    const S = AtcDisplay.RING_STEPS;
    wsRingNm = S[(S.indexOf(wsRingNm) + 1) % S.length];
    AtcDisplay.lsSet('ms_ws_rings', wsRingNm); showR(); wsCanvas.redraw();
  });
  const vb = document.getElementById('ws-hover-btn');
  if (vb) vb.addEventListener('click', () => {
    wsHoverOn = !wsHoverOn;
    AtcDisplay.lsSet('ms_ws_hover', wsHoverOn ? '1' : '0'); wsHoverSync();
  });
})();

// ── Turbulence on the map (from 30 Oct 2026, RESEARCH; as the mobile ILS map) ──
// The EDR button steps Off → 30 min → 1 h (ms_ws_edrmap, default off): the
// straight 2-km pieces of the paths of the landings of the period coloured by
// their EDR (collector/edr.py, /api/windshear/edr-tracks) as thin lines over the
// finals, the strongest drawn last so that the colour shows the worst piece, and
// a summary box at the lower left.  Fetched at most once a minute while on.
const WS_EDR_STEPS = [0, 30, 60];
let wsEdrMin = (() => { try { const v = parseInt(localStorage.getItem('ms_ws_edrmap') ?? '0', 10); return WS_EDR_STEPS.includes(v) ? v : 0; } catch (_) { return 0; } })();
const WE = { tracks: [], at: 0, min: 0 };
// Which phases the lines show while both are drawn (Departures / All 30NM / All 100NM;
// from 2026-11-02): the button next to EDR steps All → App (landings) → Dep
// (departures), ms_ws_edrph; with ILS Only only the landings, as before
const WS_EDR_PH = ['all', 'app', 'dep'];
const WS_EDR_PH_TXT = { all: 'All', app: 'App', dep: 'Dep' };   // short: it sits right after the EDR button (the bar fits at 1280 px)
let wsEdrPh = (() => { try { const v = localStorage.getItem('ms_ws_edrph'); return WS_EDR_PH.includes(v) ? v : 'all'; } catch (_) { return 'all'; } })();
function wsEdrPhShow() {
  const b = document.getElementById('ws-edrph-btn');
  if (!b) return;
  b.disabled = !wsEdrMin || wsMapMode === 'ils';   // greyed, not hidden: the bar keeps its places (2026-11-02)
  b.textContent = WS_EDR_PH_TXT[wsEdrPh];
  b.classList.toggle('active', wsEdrPh !== 'all');
}
map.createPane('wsEdrPane').style.zIndex = 420;            // over the finals, under the aircraft
map.getPane('wsEdrPane').style.pointerEvents = 'none';
const wsEdrLayer = L.layerGroup().addTo(map);
const wsEdrRenderer = L.canvas({ pane: 'wsEdrPane', padding: 0.3 });
const wsEdrName = v => v >= 0.45 ? 'severe' : v >= 0.20 ? 'moderate' : v >= 0.10 ? 'light' : 'smooth';
const wsMapLight = () => currentTheme === 'grey' || (wsIsAtc() && pageIsLight());
const wsEdrCol = v => v >= 0.45 ? '#ef4444' : v >= 0.20 ? '#fb923c' : v >= 0.10 ? '#facc15' : (wsMapLight() ? '#059669' : '#34d399');
async function wsLoadEdrTracks(force) {
  if (!wsEdrMin) return;
  if (!force && Date.now() - WE.at < 60000 && WE.min === wsEdrMin) return;
  WE.at = Date.now(); WE.min = wsEdrMin;
  try {
    const d = await (await fetch(`/api/windshear/edr-tracks?minutes=${wsEdrMin}`, { cache: 'no-store' })).json();
    WE.tracks = Array.isArray(d) ? d : [];
  } catch (_) { WE.at = 0; return; }
  wsDrawEdr();
}
function wsDrawEdr() {
  wsEdrLayer.clearLayers();
  wsEdrPhShow();
  wsDrawFw();                              // the head / tailwind band of the finals (from 2026-12-18)
  const box = document.getElementById('ws-edr-sum');
  if (box) box.hidden = !wsEdrMin && wsFwMode === 'off';
  // its width: 250 px in CSS (from 2026-11-01 — narrower than the minimized Approach History,
  // so it hides fully under that panel and keeps clear of the approaches; it wraps), and it
  // sits just above the ATC legend, which now takes two lines
  const lg = document.getElementById('ws-atc-legend');
  // (bottom 24 px from 2026-11-01, was 10: 2 px above the Approach History's bottom edge, which
  // moved from 8 to 22 px — the box and the legend stay hidden under it; style.css)
  if (box) box.style.bottom = lg && !lg.hidden && lg.offsetHeight ? (24 + lg.offsetHeight + 6) + 'px' : '';
  if (!wsEdrMin) { if (box) box.innerHTML = wsFwHtml(); return; }
  const now = Date.now() / 1000, light = wsMapLight();
  // the landings, and with Departures / All 30NM the departures too (from 2026-11-01)
  // (the All / App / Dep button after EDR, from 2026-11-02, chooses among them)
  const ph = wsMapMode === 'ils' ? 'app' : wsEdrPh;
  const withLdg = ph !== 'dep', withDep = ph !== 'app';
  const ET = WE.tracks.filter(t => (t.ph === 'dep' ? withDep : withLdg) && now - t.ts < wsEdrMin * 60);
  const nDep = ET.filter(t => t.ph === 'dep').length, nLdg = ET.length - nDep;
  const SG = []; for (const t of ET) for (const g of t.seg) if (g.p && g.p.length > 1) SG.push(g);
  SG.sort((x, y) => x.e - y.e);
  const halo = wsIsAtc() ? AtcDisplay.pal().bg : light ? '#ffffff' : '#0b1220';
  // (not with Wind HW: that view is the wind alone — the two colour scales would read as one)
  for (const g of SG) {      // thin lines (4-px halo, 2.5-px colour) as on the phone; with Wind HW on they lie over its band
    L.polyline(g.p, { renderer: wsEdrRenderer, interactive: false, color: halo, weight: 4, opacity: 0.6 }).addTo(wsEdrLayer);
    L.polyline(g.p, { renderer: wsEdrRenderer, interactive: false, color: wsEdrCol(g.e), weight: 2.5, opacity: 0.9 }).addTo(wsEdrLayer);
  }
  if (!box) return;
  let mx = null; const lay = { lo: [], hi: [] };
  for (const t of ET) for (const g of t.seg) {
    const h = (g.a[0] + g.a[1]) / 2 - WS_THR_ELEVATION_FT;
    (h < 1000 ? lay.lo : lay.hi).push(g.e);
    if (!mx || g.e > mx.e) mx = { e: g.e, h: Math.round(h / 100) * 100, cs: t.cs, rwy: t.rwy };
  }
  const md = a => { a = a.slice().sort((x, y) => x - y); return a.length ? a[a.length >> 1].toFixed(2) : '—'; };
  const key = [[0.05, 'smooth'], [0.15, 'light 0.10'], [0.3, 'moderate 0.20'], [0.5, 'severe 0.45']]
    .map(([v, n]) => `<span class="ws-edr-ki"><span class="ws-edr-key" style="background:${wsEdrCol(v)}"></span>${n}</span>`).join(' ');   // a swatch stays with its name
  box.innerHTML = `<div><b>Turbulence (EDR), last ${wsEdrMin < 60 ? wsEdrMin + ' min' : '1 h'}</b> ${key} <span class="ws-research-tag">research</span></div>`
    + (mx ? `<div>${[withLdg ? `${nLdg} landing${nLdg === 1 ? '' : 's'}` : '', withDep ? `${nDep} departure${nDep === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ')} · max <b style="color:${wsEdrCol(mx.e)}">${mx.e.toFixed(2)} ${wsEdrName(mx.e)}</b>`
          + ` at ${mx.h} ft (${_wsEsc(mx.cs || '')} ${_wsEsc(mx.rwy || '')}) · median below 1000 ft ${md(lay.lo)}, 1000–3000 ft ${md(lay.hi)}</div>`
          : `<div>No ${withDep ? (withLdg ? 'flights' : 'departures') : 'landings'} with EDR in the last ${wsEdrMin < 60 ? wsEdrMin + ' min' : 'hour'}</div>`)
    + wsFwHtml();
}
(function () {
  const btn = document.getElementById('ws-edr-btn');
  if (!btn) return;
  const show = () => {
    btn.textContent = wsEdrMin ? `EDR ${wsEdrMin < 60 ? wsEdrMin + ' min' : '1 h'}` : 'EDR';
    btn.classList.toggle('active', !!wsEdrMin);
  };
  show();
  btn.addEventListener('click', () => {
    wsEdrMin = WS_EDR_STEPS[(WS_EDR_STEPS.indexOf(wsEdrMin) + 1) % WS_EDR_STEPS.length];
    try { localStorage.setItem('ms_ws_edrmap', String(wsEdrMin)); } catch (_) {}
    show();
    wsDrawEdr();
    wsLoadEdrTracks(true);
    wsLoadFw(true);                        // the wind band follows the EDR period (2026-12-18)
  });
  wsLoadEdrTracks(true);
  setInterval(() => { if (wsEdrMin && !document.hidden) wsLoadEdrTracks(); }, 60_000);
  const pb = document.getElementById('ws-edrph-btn');
  if (pb) pb.addEventListener('click', () => {
    wsEdrPh = WS_EDR_PH[(WS_EDR_PH.indexOf(wsEdrPh) + 1) % WS_EDR_PH.length];
    try { localStorage.setItem('ms_ws_edrph', wsEdrPh); } catch (_) {}
    wsDrawEdr();
  });
})();

// ── Head / tailwind on the finals (from 18 Dec 2026) ─────────────────────────
// The Wind button after EDR's All / App / Dep steps Off → HW → TW (ms_ws_finwind,
// default off).  From the landings of the period (the EDR button's 30 min / 1 h when
// EDR is on, else 30 min; /api/windshear/final-wind) every runway in use gets ONE band
// along its final: the 200-ft pieces of the 3° path from 200 to 3 000 ft, each coloured
// by the MEDIAN headwind along the runway of the landings in that band.
//   HW  the whole final in the colours of the ILS approach view's HW barbs: green
//       headwind over 5 kt, amber within ±5 kt, red tailwind over 5 kt; the EDR lines
//       are not drawn meanwhile (wind alone).
//   TW  only the pieces with more than 5 kt of tailwind, violet (deeper over 10 kt; the
//       tailwind colour of the BL view — red and amber already mean turbulence), wide and
//       under the EDR lines: turbulence and tailwind together.
// The values at 1 000 / 2 000 / 3 000 ft stand beside the band (TW: at the strongest
// piece); the box at the lower left names them and the strongest tailwind any single
// landing had.  The band lies on the drawn final: bearing and start from the overlay's
// own line (efhk_ils.geojson), else from the runway heading.
const WS_FW_MODES = ['off', 'hw', 'tw'];
const WS_FW_TXT = { off: 'Wind', hw: 'Wind HW', tw: 'Wind TW' };
const WS_FW_TXT_S = { off: 'Wind', hw: 'HW', tw: 'TW' };     // on a window up to 1540 px wide (the bar must clear the zoom buttons; 1400 px before the More button, 2026-12-27)
const wsFwNarrow = window.matchMedia ? window.matchMedia('(max-width: 1000px)') : { matches: false };
let wsFwMode = (() => { try { const v = localStorage.getItem('ms_ws_finwind'); return WS_FW_MODES.includes(v) ? v : 'off'; } catch (_) { return 'off'; } })();
const WF = { data: null, at: 0, min: 0, geo: null, geoTried: false };
// XW button (from 21 Dec 2026; ms_ws_finwind_xw, default off): the median crosswind of the same landings
// after each value, beside the band and in the box — "13R" = 13 kt from the right of an aircraft on final
let wsFwXw = (() => { try { return localStorage.getItem('ms_ws_finwind_xw') === '1'; } catch (_) { return false; } })();
const _fwXw = v => { const r = Math.round(v); return r ? `${Math.abs(r)}${r > 0 ? 'R' : 'L'}` : '0'; };
const _fwXwOn = b => wsFwXw && b.xw != null;        // an older server sends no xw
// Heights button ("More" until 29 Dec 2026, now in the Settings window; from 27 Dec 2026;
// ms_ws_finwind_more, default off; with HW — and from 29 Dec 2026 with TW —, as More heights on the
// Pilot page's map): a value at every 200-ft band that fits at the map's zoom, each with its height
// after it ("+6 · 8R 1200 ft").  First the values at 1 000 / 2 000 / 3 000 ft of every final, then the
// others from the lowest; a value that would touch one already placed (of any final) or lie on
// another final's band is left out.  Zooming in makes room: one step in from the home view every
// height of a single final fits.  TW shows the one strongest value as before.
let wsFwMore = (() => { try { return localStorage.getItem('ms_ws_finwind_more') === '1'; } catch (_) { return false; } })();
const _fwMain = b => b.ft === 1000 || b.ft === 2000 || b.ft === 3000;
const wsFwMin = () => wsEdrMin || 30;
map.createPane('wsFwPane').style.zIndex = 415;             // over the finals, under the EDR lines (420)
map.getPane('wsFwPane').style.pointerEvents = 'none';
const wsFwLayer = L.layerGroup().addTo(map);
const wsFwRenderer = L.canvas({ pane: 'wsFwPane', padding: 0.3 });
// the colour of a piece, or null when the mode does not draw it
// 'hw' with the EDR lines on ('hwu', from the evening of 2026-12-18): a wide half-transparent band
// under those lines, in colours of its own — EDR's green / yellow / orange / red mean something else
const wsFwKind = () => wsFwMode === 'hw' && wsEdrMin ? 'hwu' : wsFwMode;
function wsFwCol(hw, mode) {
  const lt = wsMapLight();
  const vio = hw < -10 ? (lt ? '#6d28d9' : '#7c3aed') : hw < -5 ? (lt ? '#8b5cf6' : '#a78bfa') : null;
  if (mode === 'tw') return vio;
  if (mode === 'hwu') return vio || (hw > 5 ? (lt ? '#0284c7' : '#38bdf8') : (lt ? '#64748b' : '#94a3b8'));
  return hw > 5 ? (lt ? '#15803d' : '#4ade80') : hw < -5 ? (lt ? '#b91c1c' : '#f87171') : (lt ? '#a16207' : '#fbbf24');
}
const _fwRad = Math.PI / 180;
const _fwBrg = (a, b) => (Math.atan2(Math.sin((b[1] - a[1]) * _fwRad) * Math.cos(b[0] * _fwRad),
  Math.cos(a[0] * _fwRad) * Math.sin(b[0] * _fwRad) - Math.sin(a[0] * _fwRad) * Math.cos(b[0] * _fwRad) * Math.cos((b[1] - a[1]) * _fwRad)) / _fwRad + 360) % 360;
const _fwNm = (a, b) => Math.hypot((a[0] - b[0]) * 60, (a[1] - b[1]) * 60 * Math.cos(a[0] * _fwRad));
const _fwDest = (o, brg, d) => [o[0] + d * Math.cos(brg * _fwRad) / 60, o[1] + d * Math.sin(brg * _fwRad) / (60 * Math.cos(o[0] * _fwRad))];
// the drawn final of a runway: {o: start [lat, lon], brg: outbound bearing, d0: NM of o from the threshold}
function wsFwLine(rw) {
  const out = (rw.hdg + 180) % 360;
  let best = null;
  for (const f of (WF.geo || [])) {
    const c = f.geometry && f.geometry.type === 'LineString' ? f.geometry.coordinates : null;
    if (!c || c.length < 2) continue;
    const A = [c[0][1], c[0][0]], B = [c[c.length - 1][1], c[c.length - 1][0]];
    for (const [n, x] of [[A, B], [B, A]]) {
      const d0 = _fwNm(rw.thr, n), brg = _fwBrg(n, x);
      const off = Math.abs(((brg - out + 540) % 360) - 180);
      // (15°: the configured heading of a runway can differ from its drawn line — runway 33's does by 10°)
      if (d0 <= 0.7 && off <= 15 && (!best || d0 < best.d0)) best = { o: n, brg, d0 };
    }
  }
  return best || { o: rw.thr, brg: out, d0: 0 };
}
async function wsLoadFw(force) {
  if (wsFwMode === 'off') return;
  if (!WF.geoTried) {            // the overlay's lines, once (the band then lies exactly on the drawn final)
    WF.geoTried = true;
    try { WF.geo = (await (await fetch('/overlays/efhk_ils.geojson')).json()).features || null; } catch (_) { WF.geo = null; }
  }
  const mins = wsFwMin();
  if (!force && Date.now() - WF.at < 60000 && WF.min === mins) return;
  WF.at = Date.now(); WF.min = mins;
  try {
    WF.data = await (await fetch(`/api/windshear/final-wind?minutes=${mins}`, { cache: 'no-store' })).json();
  } catch (_) { /* keep the last one */ }
  wsDrawEdr();
}
// the sign goes by the rounded value: 0.3 kt is "0", not "+0"
const _fwKt = v => { const r = Math.round(v); return `${r > 0 ? '+' : r < 0 ? '\u2212' : ''}${Math.abs(r)}`; };
function wsDrawFw() {
  wsFwLayer.clearLayers();
  const btn = document.getElementById('ws-fw-btn');
  if (btn) { btn.textContent = (wsFwNarrow.matches ? WS_FW_TXT_S : WS_FW_TXT)[wsFwMode]; btn.classList.toggle('active', wsFwMode !== 'off'); }
  const xbtn = document.getElementById('ws-fwx-btn');
  if (xbtn) { xbtn.disabled = wsFwMode === 'off'; xbtn.classList.toggle('active', wsFwXw && wsFwMode !== 'off'); }
  const mbtn = document.getElementById('ws-fwm-btn');
  if (mbtn) { mbtn.disabled = wsFwMode === 'off'; mbtn.classList.toggle('active', wsFwMore && wsFwMode !== 'off'); }   // in TW too (from 2026-12-29)
  if (wsFwMode === 'off' || !WF.data || WF.min !== wsFwMin()) return;
  const kind = wsFwKind(), tw = kind === 'tw', under = kind !== 'hw', light = wsMapLight();
  const halo = wsIsAtc() ? AtcDisplay.pal().bg : light ? '#ffffff' : '#0b1220';
  const ink = light ? '#0b1220' : '#f1f5f9';
  // TW (from 2026-12-29): a value at 1 000 / 2 000 / 3 000 ft where there is tailwind and at the strongest
  // piece of each final (marked "max"), with Heights at every piece that fits — always with the height
  // after it, since only some heights have a value.  Until then TW showed the one strongest value,
  // without its height, and Heights was for HW only.
  const more = wsFwMore, todo = [], placed = [], bandPts = [];
  for (const rw of (WF.data.rwys || [])) {
    const ln = wsFwLine(rw), at = d => _fwDest(ln.o, ln.brg, d - ln.d0);
    // the labels stand on the outer side of a pair of parallel finals
    const side = (rw.hdg + (/L$/.test(rw.rwy) ? -90 : 90) + 360) % 360;
    // with the crosswind the label is wider: it is hung by its near edge, so that it grows away from the band
    const sx = Math.sin(side * Math.PI / 180), edge = Math.abs(sx) < 0.35 ? 'c' : sx > 0 ? 'e' : 'w';
    // More: the value with its height, hung by its near edge; drawn after the bands of all finals (below)
    const lblM = (b, col, max) => {
      const ll = _fwDest(at((b.d[0] + b.d[1]) / 2), side, 0.45), p = map.latLngToLayerPoint(ll);
      const txt = `${_fwKt(b.hw)}${_fwXwOn(b) ? ` \u00b7 ${_fwXw(b.xw)}` : ''}`, ft = `${b.ft} ft${max ? ' max' : ''}`;
      const w = Math.max(22, txt.length * 6.1) + 6 + 4 + ft.length * 5.5;       // the text's width, estimated (with " max" when marked)
      const x0 = edge === 'e' ? p.x : edge === 'w' ? p.x - w : p.x - w / 2;
      const bx = { x: x0 - 2, y: p.y - 8, w: w + 4, h: 16 };
      if (placed.some(q => bx.x < q.x + q.w && q.x < bx.x + bx.w && bx.y < q.y + q.h && q.y < bx.y + bx.h)) return;
      // (the strongest tailwind of a final is shown even where it lies on another final's band)
      if (!max && bandPts.some(q => q.rwy !== rw.rwy && q.x > bx.x - 5 && q.x < bx.x + bx.w + 5 && q.y > bx.y - 5 && q.y < bx.y + bx.h + 5)) return;
      placed.push(bx);
      L.marker(ll, { pane: 'wsFwPane', interactive: false, keyboard: false,
        icon: L.divIcon({ className: `ws-fw-lbl ws-fw-lbl-x ws-fw-lbl-m ws-fw-lbl-${edge}${max ? ' ws-fw-lbl-max' : ''}`, iconSize: [150, 14], iconAnchor: [edge === 'e' ? 0 : edge === 'w' ? 150 : 75, 7],
          html: `<span style="color:${ink};border-color:${col}">${txt}</span><small style="color:${ink}">${ft}</small>` }) }).addTo(wsFwLayer);
    };
    const lbl = (b, col) => L.marker(_fwDest(at((b.d[0] + b.d[1]) / 2), side, 0.45), {
      pane: 'wsFwPane', interactive: false, keyboard: false,
      icon: _fwXwOn(b)
        ? L.divIcon({ className: `ws-fw-lbl ws-fw-lbl-x ws-fw-lbl-${edge}`, iconSize: [70, 14], iconAnchor: [edge === 'e' ? 0 : edge === 'w' ? 70 : 35, 7],
            html: `<span style="color:${ink};border-color:${col}">${_fwKt(b.hw)} \u00b7 ${_fwXw(b.xw)}</span>` })
        : L.divIcon({ className: 'ws-fw-lbl', iconSize: [34, 14], iconAnchor: [17, 7],
            html: `<span style="color:${ink};border-color:${col}">${_fwKt(b.hw)}</span>` }),
    }).addTo(wsFwLayer);
    let worst = null;
    for (const b of rw.bands) {
      const col = wsFwCol(b.hw, kind);
      if (!col) continue;
      const p = [at(b.d[0]), at(b.d[1])];
      if (!under) L.polyline(p, { renderer: wsFwRenderer, interactive: false, color: halo, weight: 8, opacity: 0.6, lineCap: 'butt' }).addTo(wsFwLayer);
      // under the EDR lines: wide enough to show on both sides of them (TW 9 px; the whole final 11 px, lighter)
      L.polyline(p, { renderer: wsFwRenderer, interactive: false, color: col, lineCap: 'butt',
        weight: tw ? 9 : under ? 11 : 5.5, opacity: tw ? 0.8 : under ? 0.6 : 0.95 }).addTo(wsFwLayer);
      if (more || tw) {
        if (more || _fwMain(b)) todo.push({ b, col, put: lblM });
        for (const f of [0, 0.25, 0.5, 0.75, 1]) {             // the band as an obstacle for the other finals' values
          const q = map.latLngToLayerPoint(at(b.d[0] + (b.d[1] - b.d[0]) * f)); bandPts.push({ rwy: rw.rwy, x: q.x, y: q.y });
        }
      }
      else if (_fwMain(b)) lbl(b, col);
      if (tw && (!worst || b.hw < worst.hw)) worst = b;
    }
    if (tw && worst) {                                     // the strongest piece: always in the list, marked
      let t = todo.find(q => q.b === worst);
      if (!t) todo.push(t = { b: worst, col: wsFwCol(worst.hw, 'tw'), put: lblM });
      t.max = true;
    }
  }
  // the values with heights: first the strongest tailwind of every final (TW), then the three heights of
  // the box, then the others from the lowest — a value that would touch one already placed is left out
  for (const t of todo) if (t.max) t.put(t.b, t.col, true);
  for (const t of todo) if (!t.max && _fwMain(t.b)) t.put(t.b, t.col);
  for (const t of todo.filter(t => !t.max && !_fwMain(t.b)).sort((x, y) => x.b.ft - y.b.ft)) t.put(t.b, t.col);
}
// the wind part of the summary box at the lower left (after the EDR part when both are on)
function wsFwHtml() {
  if (wsFwMode === 'off') return '';
  const mins = wsFwMin(), per = mins < 60 ? mins + ' min' : '1 h';
  const kind = wsFwKind(), vcol = kind === 'hwu' ? 'hwu' : 'hw';     // the values' colour follows the band's
  const sw = (v, n) => `<span class="ws-edr-ki"><span class="ws-edr-key ws-fw-key" style="background:${wsFwCol(v, kind)}"></span>${n}</span>`;
  const twKey = [sw(-7, 'tailwind 5\u201310 kt'), sw(-12, 'over 10 kt')];
  const key = (kind === 'tw' ? twKey
             : kind === 'hwu' ? [sw(8, 'headwind > 5 kt'), sw(0, '\u00b15 kt'), ...twKey]
             : [sw(8, 'headwind > 5 kt'), sw(0, '\u00b15 kt'), sw(-8, 'tailwind > 5 kt')]).join(' ');
  const R = WF.data && WF.min === mins ? (WF.data.rwys || []) : null;
  const xwKey = R && R.some(rw => rw.bands.some(_fwXwOn));      // not with an older server that sends no crosswind
  let h = `<div class="ws-fw-head"><b>${wsFwMode === 'tw' ? 'Tailwind' : 'Headwind'} on final, last ${per}</b> ${key}` +
    `${xwKey ? ' <span class="ws-fw-note">\u00b7 crosswind: R from the right, L from the left</span>' : ''}</div>`;
  if (!R) return h + '<div>Loading\u2026</div>';
  if (!R.length) return h + `<div>No landings with wind in the last ${per}</div>`;
  for (const rw of R.slice(0, 3)) {
    const at = rw.bands.filter(b => b.ft === 1000 || b.ft === 2000 || b.ft === 3000)
      .map((b, i) => `<b style="color:${wsFwCol(b.hw, vcol)}">${_fwKt(b.hw)}</b>${i ? '' : ' kt'}${_fwXwOn(b) ? ` \u00b7 ${_fwXw(b.xw)}` : ''} at ${b.ft} ft`).join(', ');
    const m = rw.min && rw.min.hw < 0
      ? ` \u00b7 strongest tailwind <b style="color:${wsFwCol(rw.min.hw, vcol)}">${Math.abs(Math.round(rw.min.hw))} kt</b> at ${rw.min.ft} ft (${_wsEsc(rw.min.cs || '')} ${_hms(rw.min.ts).slice(0, 5)})`
      : ' \u00b7 no tailwind';
    h += `<div>${_wsEsc(rw.rwy)} \u00b7 ${rw.n} landing${rw.n === 1 ? '' : 's'}, median: ${at || '\u2014'}${m}</div>`;
  }
  return h;
}
(function () {
  const btn = document.getElementById('ws-fw-btn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    wsFwMode = WS_FW_MODES[(WS_FW_MODES.indexOf(wsFwMode) + 1) % WS_FW_MODES.length];
    try { localStorage.setItem('ms_ws_finwind', wsFwMode); } catch (_) {}
    wsDrawEdr();
    wsLoadFw(true);
  });
  const xbtn = document.getElementById('ws-fwx-btn');
  if (xbtn) xbtn.addEventListener('click', () => {
    wsFwXw = !wsFwXw;
    try { localStorage.setItem('ms_ws_finwind_xw', wsFwXw ? '1' : '0'); } catch (_) {}
    wsDrawEdr();                           // the band's labels and the box
  });
  const mbtn = document.getElementById('ws-fwm-btn');
  if (mbtn) mbtn.addEventListener('click', () => {
    wsFwMore = !wsFwMore;
    try { localStorage.setItem('ms_ws_finwind_more', wsFwMore ? '1' : '0'); } catch (_) {}
    wsDrawFw();
  });
  map.on('zoomend', () => { if (wsFwMode === 'tw' || (wsFwMore && wsFwMode === 'hw')) wsDrawFw(); });      // which values fit goes by the zoom
  if (wsFwNarrow.addEventListener) wsFwNarrow.addEventListener('change', () => wsDrawFw());
  wsDrawFw();                              // the button's text and state at once
  wsLoadFw(true);
  setInterval(() => { if (wsFwMode !== 'off' && !document.hidden) wsLoadFw(); }, 60_000);
})();

// ── Settings window (from 2026-12-29) ────────────────────────────────────────
// The bar keeps the buttons that are switched while the map is watched (aircraft, EDR and its
// phase, Wind, XW, WR / ACI, Apch Hist); the others — Vec, Lbl, Hist, Hover, Heights, the map
// style, ATC lbl, Rings — and the traffic count are in a window under the bar, opened with the
// Settings button.  Only their place changed: ids, handlers, tooltips and stored settings are the
// same.  Open / closed is remembered (ms_ws_set_open); Esc and the window's ✕ close it.
(function () {
  const btn = document.getElementById('ws-set-btn'), pan = document.getElementById('ws-set-panel');
  if (!btn || !pan) return;
  let open = (() => { try { return localStorage.getItem('ms_ws_set_open') === '1'; } catch (_) { return false; } })();
  const apply = () => {
    pan.hidden = !open;
    btn.classList.toggle('active', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.textContent = open ? 'Settings \u25B4' : 'Settings \u25BE';
  };
  const set = v => { open = v; try { localStorage.setItem('ms_ws_set_open', open ? '1' : '0'); } catch (_) {} apply(); };
  btn.addEventListener('click', () => set(!open));
  const x = document.getElementById('ws-set-x');
  if (x) x.addEventListener('click', () => { set(false); btn.focus(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !open) return;
    const t = e.target;
    if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;     // Esc in a field is the field's
    set(false);
  });
  apply();
})();

// ── Wind Rose toggle ──────────────────────────────────────────────────────────
document.getElementById('ws-windrose-btn').addEventListener('click', () => {
  windroseEnabled = !windroseEnabled;
  document.getElementById('ws-windrose-btn').classList.toggle('active', windroseEnabled);
  document.getElementById('ws-windrose-panel').classList.toggle('ws-windrose-hidden', !windroseEnabled);
  if (windroseEnabled) {
    // Re-sync the server windrose buffer immediately on open so the panel
    // always shows the freshest available data (mirrors the periodic 60 s poll).
    fetchWindroseObs().then(drawWindrose);
    if (wrIsChart()) fetchCondData();
  }
});

// ── Windshear event log ───────────────────────────────────────────────────────
const WS_LOG_MAX = 50;   // maximum entries kept in memory
let wsLog = [];          // newest first

let wsLogClearedAt = 0;   // Unix s — the Clear button hides older entries

// ── Compact log tooltip ───────────────────────────────────────────────────────
const _wsTooltipEl = () => document.getElementById('ws-log-tooltip');

function _showLogTooltip(ev, html) {
  const tip = _wsTooltipEl(); if (!tip) return;
  tip.innerHTML = html;
  tip.style.display = 'block';
  _posLogTooltip(ev);
}
function _posLogTooltip(ev) {
  const tip = _wsTooltipEl(); if (!tip) return;
  const vw = window.innerWidth, vh = window.innerHeight;
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  let x = ev.clientX + 14, y = ev.clientY + 14;
  if (x + tw > vw - 8) x = ev.clientX - tw - 14;
  if (y + th > vh - 8) y = ev.clientY - th - 14;
  tip.style.left = x + 'px';
  tip.style.top  = y + 'px';
}
function _hideLogTooltip() {
  const tip = _wsTooltipEl(); if (tip) tip.style.display = 'none';
}

// ── Engine status line (ws_engine of /api/windshear/state, from 2026-10-24) ─
// One line under the Windshear Alert header: is the server-side detection
// running, how many aircraft it analyses now, the reference flights of the
// band comparison, today's (UTC) windshear reports by level and the strongest
// values of the day; the hover gives the details.
function _ago(sec) {
  if (sec == null) return '—';
  if (sec < 90) return `${Math.round(sec)} s`;
  if (sec < 5400) return `${Math.round(sec / 60)} min`;
  return `${Math.floor(sec / 3600)} h ${String(Math.round(sec % 3600 / 60)).padStart(2, '0')} min`;
}
function _hm(ts) {
  const d = new Date(ts * 1000);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}
function renderEngineStatus(e) {
  const el = document.getElementById('ws-engine');
  if (!el) return;
  if (!e) { el.style.display = 'none'; return; }
  el.style.display = '';
  const stalled = e.final > 0 && (e.age == null || e.age > 120);
  const idle = !stalled && e.age == null;
  const st = stalled ? 'stalled' : idle ? 'idle' : 'ok';
  const dot = `<span class="ws-eng-dot ws-eng-${st}"></span>`;
  const head = stalled ? `no analysis for ${_ago(e.age)}` : idle ? 'waiting for traffic' : 'running';
  const now = stalled ? `${e.final} in the ILS corridors`
    : e.arr_now || e.dep_now ? `${e.arr_now} on final${e.dep_now ? ` · ${e.dep_now} dep` : ''}` : 'none on final';
  const refsLow = e.refs != null && e.refs < e.refs_min;
  const refs = e.refs == null ? '' : refsLow
    ? `<span class="ws-eng-dim">refs ${e.refs} · band check waiting</span>` : `refs ${e.refs}`;
  const lv = e.lvl || {};
  const lvTxt = `<span class="ws-eng-adv">ADV ${lv.adv || 0}</span> <span class="ws-eng-wsa">WSA ${lv.wsa || 0}</span>` +
                (lv.mba ? ` <span class="ws-eng-mba">MBA ${lv.mba}</span>` : '');
  const rS = e.ramp ? e.ramp.sc : null, bS = e.band ? Math.abs(e.band.a) : null;
  let mx = '';
  if (rS != null || bS != null) {
    const ramp = rS != null && (bS == null || rS >= bS);
    mx = `max ${Math.round(ramp ? rS : bS)} kt ${ramp ? 'ramp' : 'band'}`;
  }
  // [html, optional] — optional parts are hidden on narrow screens (CSS)
  const parts = [[`${dot}${head}`], [now, true], [refs], [`today ${e.arr} ldg / ${e.dep} dep`], [lvTxt], [mx, true]]
    .filter(p => p[0]);
  const sep = '<span class="ws-eng-sep"> · </span>';
  el.innerHTML = parts.map(([h, opt], i) => opt ? `<span class="ws-eng-opt">${sep}${h}</span>` : (i ? sep : '') + h).join('');
  // too long for the panel: leave out the optional parts (they stay in the hover)
  el.classList.remove('ws-eng-narrow');
  if (el.scrollWidth > el.clientWidth + 1) el.classList.add('ws-eng-narrow');

  const r = e.ramp, b = e.band;
  const tip = [
    '<b>Windshear detection v2 — on the server</b>',
    stalled ? `<span style="color:#f59e0b">No analysis for ${_ago(e.age)} although ${e.final} aircraft are in the ILS corridors — check the server log</span>`
            : e.age != null ? `Last analysis ${_ago(e.age)} ago` : 'No aircraft analysed since the server started',
    `Analysed now: ${e.arr_now} landing${e.arr_now === 1 ? '' : 's'} on final, ${e.dep_now} departure${e.dep_now === 1 ? '' : 's'} climbing out (in the ILS corridors: ${e.final})`,
    e.refs == null ? '' : `Band comparison: ${e.refs} landings and departures in the last 45 min` +
      (refsLow ? ` — at least ${e.refs_min} needed, so the change against earlier flights waits` : ` (at least ${e.refs_min} needed)`),
    `Today (UTC ${e.day}): ${e.arr} landings and ${e.dep} departures checked; flights with a report at ADV ${lv.adv || 0} · WSA ${lv.wsa || 0} · MBA ${lv.mba || 0}`,
    r ? `Strongest ramp: ${r.sc} kt per 1 km (${r.dir} ${Math.abs(r.dv)} kt over ${(r.L / 1000).toFixed(1)} km) — ${r.cs || '?'} ${_hm(r.ts)}` : 'Strongest ramp: none above the noise yet',
    b ? `Largest band change: ${b.a > 0 ? '+' : ''}${b.a} kt at ${b.b} ft — ${b.cs || '?'} ${_hm(b.ts)}${b.ph === 'dep' ? ' (departure)' : ''}` : 'Largest band change: no comparison yet',
    (e.noise != null || e.low != null) ? `Median of today's landings: reply noise ±${e.noise != null ? e.noise.toFixed(1) : '?'} kt · lowest height followed ${e.low != null ? e.low + ' ft' : '?'}` : '',
    e.last_alert ? `Last alert ${_hms(e.last_alert)} UTC (${_ago(e.now - e.last_alert)} ago)` : 'No alert in the last 24 h',
    `<span class="ws-eng-dim">Server running for ${_ago(e.uptime)} · levels: ADV ≥ 10 kt, WSA ≥ 15 kt, MBA ≥ 30 kt loss</span>`,
  ].filter(Boolean).join('<br>');
  el.onmouseenter = ev => _showLogTooltip(ev, tip);
  el.onmousemove  = ev => _posLogTooltip(ev);
  el.onmouseleave = () => _hideLogTooltip();
}

/** UTC hh:mm:ss of a Unix time (s). */
function _hms(ts) {
  const d = new Date(ts * 1000);
  return String(d.getUTCHours()).padStart(2,'0') + ':' + String(d.getUTCMinutes()).padStart(2,'0') + ':' + String(d.getUTCSeconds()).padStart(2,'0');
}

// The age of a log entry (from 2026-10-31): the date before the time when it is from an
// earlier UTC day (the log reaches 24 h back, so a go-around of last evening could be
// taken for one of today), and fainter with age — under 1 h as before, 1–6 h dimmer
// (a go-around's red text grey), 6–24 h faint; the hover gives the full date and the age.
const _WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function _logAge(tsS) {
  const now = Date.now() / 1000, age = Math.max(0, now - tsS), d = new Date(tsS * 1000), n = new Date(now * 1000);
  const otherDay = d.getUTCDate() !== n.getUTCDate() || d.getUTCMonth() !== n.getUTCMonth() || d.getUTCFullYear() !== n.getUTCFullYear();
  const h = Math.floor(age / 3600), m = Math.floor(age % 3600 / 60);
  return {
    date: otherDay ? `${d.getUTCDate()}.${d.getUTCMonth() + 1}. ` : '',
    cls:  age >= 6 * 3600 ? ' ws-log-old' : age >= 3600 ? ' ws-log-aged' : '',
    full: `${_WD[d.getUTCDay()]} ${d.getUTCDate()}.${d.getUTCMonth() + 1}.${d.getUTCFullYear()}`,
    ago:  h ? `${h} h ${m} min ago` : `${m} min ago`,
  };
}

// The log's time range (from 18 Dec 2026): the button in the header steps 3 h → 6 h →
// 12 h → 24 h (ms_ws_log_h, default 12 h — before always the 24 h the server keeps, so a
// go-around of yesterday evening stood in today's list)
const WS_LOG_HOURS = [3, 6, 12, 24];
let wsLogH = (() => { try { const v = parseInt(localStorage.getItem('ms_ws_log_h') ?? '12', 10); return WS_LOG_HOURS.includes(v) ? v : 12; } catch (_) { return 12; } })();
(function () {
  const b = document.getElementById('ws-log-range');
  if (!b) return;
  const show = () => { b.textContent = wsLogH + ' h'; };
  show();
  b.addEventListener('click', () => {
    wsLogH = WS_LOG_HOURS[(WS_LOG_HOURS.indexOf(wsLogH) + 1) % WS_LOG_HOURS.length];
    try { localStorage.setItem('ms_ws_log_h', String(wsLogH)); } catch (_) {}
    show();
    renderWsLog();
  });
})();

function renderWsLog() {
  const el = document.getElementById('ws-ws-log-entries');
  if (!el) return;

  // Windshear alerts from the server log (last 24 h) + go-arounds (last 24 h, from 25 Oct 2026
  // also those before the page was opened or the server restarted)
  // (from 2026-12-18 both within the chosen range, wsLogH hours)
  const gaCut = Math.max(wsLogClearedAt, Date.now() / 1000 - wsLogH * 3600);
  const ws = wsServerLog.filter(e => e.ts > gaCut)
    .map(e => ({ ...mapWsEvent(e), _type: 'ws', _ts: e.ts * 1000, _time: _hms(e.ts) }));
  const all = ws.concat(wsLog.filter(e => e._ts / 1000 > gaCut))
    .sort((a, b) => b._ts - a._ts).slice(0, WS_LOG_MAX);

  if (ws.length) loadBlAt(null).then(ch => { if (ch) renderWsLog(); });   // the boundary layer of the alerts' hours
  if (all.length === 0) {
    el.innerHTML = `<div class="ws-ws-log-empty">No windshear alerts in the last ${wsLogH} h<br>`
      + `<span class="ws-ws-log-note">The detection runs on the server for every landing and departure.</span></div>`;
    return;
  }

  el.innerHTML = all.map(e => {
    // ── Go-around entry (compact) ─────────────────────────────────────────
    const A = _logAge(e._ts / 1000);
    if (e._type === 'go_around') {
      const lowTxt = e.low ? '\nClimb-out at / after the threshold (low go-around or touch-and-go)' : '';
      const wsTxt = e.ws && e.ws !== 'none' && WS_LEVEL[e.ws] ? `\n${WS_LEVEL[e.ws].name} active at that moment` : '';
      // the landing that followed (from 2026-11-01; the server's next approach record of
      // the aircraft within 2 h — the runway may differ from the go-around's)
      const landTxt = e.land_rwy
        ? `\nLanded RWY ${e.land_rwy} at ${_hms(e.land_ts).slice(0, 5)} UTC, ${Math.max(1, Math.round((e.land_ts - e._ts / 1000) / 60))} min after the go-around`
        : (Date.now() - e._ts > 7200e3 ? '\nNo landing recorded within 2 h' : '\nNo landing recorded yet');
      const tip = `${A.full} ${e._time} UTC  ·  ${A.ago}\nRWY ${e.rwy}  ·  ✈ Go-Around  ·  ${e._ordinal} go-around of this flight\nAlt: ${e.alt_ft} ft${lowTxt}${wsTxt}${landTxt}\nAircraft: ${e.callsign || e.icao}${e.ac_type ? '  ' + e.ac_type : ''}${e.reg ? '  ' + e.reg : ''}`;
      // HH:MM as the alerts, with the date from an earlier day (the seconds and the landing
      // that followed are in the hover)
      return `<div class="ws-log-entry-compact ws-log-ga${A.cls}"
  data-tip="${tip.replace(/"/g,'&quot;')}"
>${A.date}${e._time.slice(0, 5)} ✈ GA ${e.rwy}${e.low ? ' low' : ''}  ${e.callsign || e.icao}</div>`;
    }

    // ── Windshear alert (compact) ─────────────────────────────────────────
    const lv     = WS_LEVEL[e.lvl] || WS_LEVEL.adv;
    const sevCls = e.lvl === 'mba' ? ' ws-log-alarm' : e.lvl === 'wsa' ? ' ws-log-warning' : ' ws-log-monitor';
    const dep = e.ph === 'dep';
    const cfe = wsEvCf(e);
    // HH:MM so that the message fits the narrow column (the seconds are in the hover)
    const compact = `${A.date}${e._time.slice(0, 5)} ${wsMsg(e)} ${e.cs || e.icao}${wsCfTag(cfe)}${blAtTag(e._ts / 1000)}`;
    const how = dep ? 'climb-out compared with the earlier landings and departures'
              : e.kind === 'band' ? 'change against the earlier landings and departures' : 'headwind ramp along the path';
    const cfLine = cfe ? '\n' + (cfe._ev ? (wsCfOk(cfe) ? `Confirmed: the same ramp was seen by ${cfe.b} of ${cfe.nb} nearby landings` : cfe.b ? `Not confirmed: the same ramp was seen by only ${cfe.b} of ${cfe.nb} nearby landings — probably turbulence` : `Isolated: not seen by ${cfe.nb} nearby landings — probably turbulence`) : wsCfText(cfe)) : '';
    const tip = `${A.full} ${e._time} UTC  ·  ${A.ago}\nRWY ${e.rwy}${dep ? ' departure' : ''}  ·  ${lv.name}\n${wsMsgTip(e)}\n${wsEventText(e, true)}\n(${how})${cfLine}${blAtLine(e._ts / 1000, '\n')}\n${e.cs || e.icao}${e.type ? '  ' + e.type : ''}`;

    return `<div class="ws-log-entry-compact${sevCls}${A.cls}"
  data-tip="${tip.replace(/"/g,'&quot;')}"
>${compact}</div>`;
  }).join('');

  // Wire tooltip events
  el.querySelectorAll('[data-tip]').forEach(row => {
    row.addEventListener('mouseenter', ev => _showLogTooltip(ev, row.dataset.tip.replace(/\n/g,'<br>')));
    row.addEventListener('mousemove',  ev => _posLogTooltip(ev));
    row.addEventListener('mouseleave', _hideLogTooltip);
  });
}

// ── Today's approach statistics ───────────────────────────────────────────────
// ── Stats range state ────────────────────────────────────────────────────────
let wsStatsRange    = localStorage.getItem('ms_ws_stats_range') || 'live';
let wsStatsDateMode = false;   // true when a specific date is selected via calendar
let wsStatsDate     = '';      // YYYY-MM-DD selected date (empty when not in date mode)

function _statsUrl() {
  const now = new Date();
  const fmt = d => `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
  if (wsStatsDateMode && wsStatsDate) {
    return `/api/windshear/approach-history?date=${wsStatsDate}`;
  }
  if (wsStatsRange === 'yesterday') {
    return `/api/windshear/approach-history?date=${fmt(new Date(now - 86_400_000))}`;
  } else if (wsStatsRange === '1w') {
    return `/api/windshear/approach-history?window=604800`;
  }
  return `/api/windshear/approach-history?date=${fmt(now)}`;
}

function _statsLabel() {
  if (wsStatsDateMode && wsStatsDate) {
    // Format YYYY-MM-DD → "01 Jun 2026" for display in section labels
    const [y, m, d] = wsStatsDate.split('-');
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return `${d} ${months[Number(m) - 1]} ${y}`;
  }
  if (wsStatsRange === 'yesterday') return 'Yesterday';
  if (wsStatsRange === '1w')        return 'Last 7 Days';
  return 'Today';
}

function _syncStatsButtons() {
  // Range buttons are deactivated when a specific date is selected
  document.querySelectorAll('.ws-stats-time-btn').forEach(b =>
    b.classList.toggle('active', !wsStatsDateMode && b.dataset.statsRange === wsStatsRange));
  const lbl = _statsLabel();
  const rwyLbl  = document.getElementById('ws-stats-rwy-label');
  const typeLbl = document.getElementById('ws-stats-type-label');
  if (rwyLbl)  rwyLbl.textContent  = `Runway Usage · ${lbl}`;
  if (typeLbl) typeLbl.textContent = `Aircraft Types · ${lbl}`;
  // Show/hide the date badge
  const badge = document.getElementById('ws-stats-date-badge');
  if (badge) {
    if (wsStatsDateMode && wsStatsDate) {
      badge.innerHTML = `${lbl} <span class="ws-stats-date-clear" title="Clear date, return to Live">×</span>`;
      badge.style.display = 'inline-flex';
    } else {
      badge.style.display = 'none';
    }
  }
  // Totals are appended by renderTodayStats after data loads
}

async function fetchTodayStats() {
  try {
    const r = await fetch(_statsUrl());
    if (!r.ok) return;
    const data = await r.json();
    renderTodayStats(Array.isArray(data) ? data : []);
  } catch (_) {}
}

function renderTodayStats(approaches) {
  const rwyEl  = document.getElementById('ws-stats-rwy');
  const typeEl = document.getElementById('ws-stats-types');
  if (!rwyEl || !typeEl) return;

  const total = approaches.length;
  if (total === 0) {
    rwyEl.innerHTML  = '<span class="ws-stats-empty">No landings yet</span>';
    typeEl.innerHTML = '<span class="ws-stats-empty">No data</span>';
    return;
  }

  // Count per runway and per aircraft type
  const rwyCounts  = {};
  const typeCounts = {};
  const typeWs     = {};          // the landings with a windshear report level (ADV / WSA / MBA), from 2026-10-30
  const typeGa     = {};          // the landings after one or more go-arounds (go_arounds > 0), from 2026-10-30
  for (const ap of approaches) {
    if (ap.runway)       rwyCounts[ap.runway]                     = (rwyCounts[ap.runway]       || 0) + 1;
    const t = ap.aircraft_type || 'NIL';
    typeCounts[t] = (typeCounts[t] || 0) + 1;
    const lv = ap.shear && ap.shear.lvl;
    if (lv && WS_LEVEL[lv]) (typeWs[t] || (typeWs[t] = [])).push(ap);
    if (ap.go_arounds > 0) (typeGa[t] || (typeGa[t] = [])).push(ap);
  }

  // Render runway bars (sorted by count desc)
  const rwySorted = Object.entries(rwyCounts).sort((a,b) => b[1]-a[1]);
  const maxRwy = rwySorted[0]?.[1] || 1;
  rwyEl.innerHTML = rwySorted.map(([rwy, cnt]) => {
    const pct = Math.round(cnt / total * 100);
    const barW = Math.round(cnt / maxRwy * 100);
    const tip  = `RWY ${rwy}: ${cnt} landing${cnt !== 1 ? 's' : ''}`;
    return `<div class="ws-stats-row" data-tip="${tip}">
  <span class="ws-stats-rwy-name">${rwy}</span>
  <div class="ws-stats-bar-wrap"><div class="ws-stats-bar" style="width:${barW}%;background:var(--accent)"></div></div>
  <span class="ws-stats-pct">${pct}%</span>
</div>`;
  }).join('');

  // Render top 10 aircraft types (sorted by count desc)
  const typeSorted = Object.entries(typeCounts).sort((a,b) => b[1]-a[1]);
  const maxType = typeSorted[0]?.[1] || 1;
  const anyWs = Object.keys(typeWs).length + Object.keys(typeGa).length > 0;   // then every row gets the badge slot, so that the bars stay aligned
  typeEl.innerHTML = typeSorted.map(([type, cnt]) => {
    const pct = Math.round(cnt / total * 100);
    const barW = Math.round(cnt / maxType * 100);
    const ws   = typeWs[type], ga = typeGa[type];
    const top  = ws ? ws.reduce((m, ap) => LV_RANK[ap.shear.lvl] > LV_RANK[m] ? ap.shear.lvl : m, 'adv') : null;
    const nGa  = ga ? ga.reduce((s, ap) => s + ap.go_arounds, 0) : 0;
    const tip  = _escStats(`${type}: ${cnt} approach${cnt !== 1 ? 'es' : ''}`) + (ws ? _statsWsTip(ws) : '') + (ga ? _statsGaTip(ga) : '');
    // the name in the colour of the highest windshear level, or red with go-arounds only
    const nameAttr = ws ? ` style="color:${WS_LV_COLOR[top]}"` : ga ? ' data-ga="1"' : '';
    return `<div class="ws-stats-row${ws || ga ? ' ws-stats-ws' : ''}" data-tip="${tip.replace(/"/g, '&quot;')}">
  <span class="ws-stats-type-name"${nameAttr}>${_escStats(type)}</span>${anyWs
    ? `<span class="ws-stats-wsbox">${ws ? ['mba', 'wsa', 'adv'].map(l => { const k = ws.filter(ap => ap.shear.lvl === l).length;
        return k ? `<span class="ws-stats-wsb" style="background:${WS_LV_COLOR[l]}">${WS_LEVEL[l].short}${k > 1 ? `×${k}` : ''}</span>` : ''; }).join('') : ''}` +
      `${ga ? `<span class="ws-stats-wsb ws-stats-gab">GA${nGa > 1 ? `×${nGa}` : ''}</span>` : ''}</span>` : ''}
  <div class="ws-stats-bar-wrap"><div class="ws-stats-bar" style="width:${barW}%;background:#10b981"></div></div>
  <span class="ws-stats-pct">${pct}%</span>
</div>`;
  }).join('');

  // Update section labels with totals
  const totalTypes = Object.keys(typeCounts).length;
  const lbl = _statsLabel();
  const rwyLblEl  = document.getElementById('ws-stats-rwy-label');
  const typLblEl  = document.getElementById('ws-stats-type-label');
  if (rwyLblEl)  rwyLblEl.textContent  = `Runway Usage · ${lbl}  Total: ${total}`;
  if (typLblEl)  typLblEl.textContent  = `Aircraft Types · ${lbl}  Total types: ${totalTypes}`;

  // Go-around count — appended below the runway bars
  const gaTotal = approaches.reduce((sum, e) => sum + (e.go_arounds || 0), 0);
  rwyEl.innerHTML += `<div class="ws-stats-ga-row${gaTotal === 0 ? ' ws-stats-ga-none' : ''}">Go-arounds: ${gaTotal}</div>`;

  // Wire hover tooltips (reuse the existing log tooltip element and helpers)
  [rwyEl, typeEl].forEach(container => {
    container.querySelectorAll('[data-tip]').forEach(row => {
      row.addEventListener('mouseenter', ev => _showLogTooltip(ev, row.dataset.tip));
      row.addEventListener('mousemove',  ev => _posLogTooltip(ev));
      row.addEventListener('mouseleave', _hideLogTooltip);
    });
  });
  if (anyWs) {                                        // the slot as wide as the widest badges
    const boxes = [...typeEl.querySelectorAll('.ws-stats-wsbox')];
    const w = Math.max(...boxes.map(b => b.scrollWidth));
    boxes.forEach(b => { b.style.width = w + 'px'; });
  }
  _fitWholeRows(typeEl);
}

/**
 * Windshear in the Aircraft Types list (from 2026-10-30): a type with a landing
 * whose windshear report has a level (ADV / WSA / MBA — the WS column of the
 * Approach history) in the period is written in the colour of its highest
 * level with a badge per level (WSA, ADV×5 …); the hover lists those landings, newest
 * first: level, time, callsign, registration, runway and what raised it —
 * the headwind ramps with a level of their own, the band change.
 */
const _escStats = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function _statsWsTip(list) {
  const multiDay = wsStatsRange === '1w' && !(wsStatsDateMode && wsStatsDate);
  const when = ap => {
    const d = new Date(ap.ts * 1000), p = n => String(n).padStart(2, '0');
    return (multiDay ? `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)} ` : '') + `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
  };
  const ramp = (r, lbl, loss) => r
    ? `  ${lbl} ${Math.abs(r.dv).toFixed(0)} kt / ${(r.L / 1000).toFixed(1)} km, ${r.a1}→${r.a2} ft` : '';
  const rows = [...list].sort((a, b) => b.ts - a.ts);
  const out = rows.slice(0, 8).map(ap => {
    const w = ap.shear, lv = w.lvl;
    const why = [];
    for (const [r, lbl, loss] of [[w.loss, 'loss', true], [w.gain, 'gain', false]])
      if (r && r.zone && _wsLvOfSc(r.sc, loss, r.dv)) why.push(ramp(r, lbl, loss));
    if (w.band && w.band.lvl && w.band.lvl !== 'none')
      why.push(`  band ${w.band.a > 0 ? '+' : ''}${Math.round(w.band.a)} kt @${w.band.b} ft`);
    if (!why.length) { if (w.loss) why.push(ramp(w.loss, 'loss', true)); if (w.gain) why.push(ramp(w.gain, 'gain', false)); }
    return `<b style="color:${WS_LV_COLOR[lv]}">${WS_LEVEL[lv].short}</b> ${when(ap)} ${_escStats(ap.callsign || ap.icao || '')}` +
      `${ap.registration ? ' ' + _escStats(ap.registration) : ''}${ap.runway ? ' RWY ' + _escStats(ap.runway) : ''}` +
      (why.length ? '\n' + why.join('\n') : '');
  });
  if (rows.length > 8) out.push(`… and ${rows.length - 8} more (Approach history, WS)`);
  return `\nWindshear on ${rows.length} landing${rows.length !== 1 ? 's' : ''}:\n` + out.join('\n');
}

/**
 * Go-arounds in the Aircraft Types list (from 2026-10-30): a type with a landing
 * that came after one or more go-arounds (go_arounds of the approach record, the
 * same count as the runway section's "Go-arounds: N") gets a red outlined GA badge
 * (GA×2: two go-arounds), and its name is red when it has no windshear level;
 * the hover lists those landings, newest first.
 */
function _statsGaTip(list) {
  const multiDay = wsStatsRange === '1w' && !(wsStatsDateMode && wsStatsDate);
  const when = ap => {
    const d = new Date(ap.ts * 1000), p = n => String(n).padStart(2, '0');
    return (multiDay ? `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)} ` : '') + `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
  };
  const rows = [...list].sort((a, b) => b.ts - a.ts);
  const n = rows.reduce((s, ap) => s + ap.go_arounds, 0);
  // the go-arounds themselves (ga_ev of the API, from 2026-10-30): their runway — not
  // always the landing runway — time and height; older landings have only the count
  const gaLine = ap => (ap.ga_ev || []).map(g => `\n  go-around${g.rwy ? ' RWY ' + _escStats(g.rwy) : ''} ${when({ ts: g.ts })}` +
    `${g.low ? ' (low, at the threshold)' : g.alt != null ? ` at ${Number(g.alt).toLocaleString('en-US')} ft` : ''}`).join('');
  const out = rows.slice(0, 8).map(ap =>
    `<b class="ws-stats-ga-tip">GA</b> ${when(ap)} ${_escStats(ap.callsign || ap.icao || '')}${ap.registration ? ' ' + _escStats(ap.registration) : ''}` +
    gaLine(ap) +
    `\n  landed${ap.runway ? ' RWY ' + _escStats(ap.runway) : ''} ${when(ap)}` +
    ((ap.ga_ev || []).length ? '' : ` after ${ap.go_arounds} go-around${ap.go_arounds !== 1 ? 's' : ''}`));
  if (rows.length > 8) out.push(`… and ${rows.length - 8} more (Approach history)`);
  return `\n${n} go-around${n !== 1 ? 's' : ''} before ${rows.length} landing${rows.length !== 1 ? 's' : ''}:\n` + out.join('\n');
}

/**
 * Aircraft Types list: show whole rows only (from 2026-10-25).  When the list
 * is longer than its space, the scroll area is cut to a whole number of rows
 * (no half row at the bottom); scrolling snaps to the rows (CSS), so it stays
 * that way while scrolling.  Recomputed after each render and on resize.
 */
function _fitWholeRows(el) {
  if (!el) return;
  el.style.flex = ''; el.style.height = '';           // back to the space the layout gives it
  const rows = el.querySelectorAll('.ws-stats-row');
  if (rows.length < 2) return;
  const avail = el.clientHeight;                       // forces the layout
  if (el.scrollHeight <= avail + 1) return;            // everything fits
  const r0 = rows[0].getBoundingClientRect();
  const pitch = rows[1].getBoundingClientRect().top - r0.top;   // row + gap
  const gap = Math.max(0, pitch - r0.height);
  if (pitch <= 0) return;
  const n = Math.max(1, Math.floor((avail + gap) / pitch));
  el.style.flex = '0 0 auto';
  el.style.height = Math.floor(n * pitch - gap) + 'px';
}
window.addEventListener('resize', () => {
  clearTimeout(_fitWholeRows._t);
  _fitWholeRows._t = setTimeout(() => _fitWholeRows(document.getElementById('ws-stats-types')), 120);
});

/**
 * Add go-around events from the server to the shared log.
 * Deduplicates by icao + time using a persistent Set that survives log
 * clears — this prevents cleared GA entries from bouncing back on the next
 * poll cycle (the server keeps returning the same events from RAM).
 * GA events are always logged regardless of whether windshear detection
 * is enabled.
 */
const wsGaSeenKeys   = new Set();          // persists across Clear button presses

function addGaToWsLog(events) {
  if (!events || events.length === 0) return;
  for (const ev of events) {
    if (ev.ts < Date.now() / 1000 - 86400) continue;   // older than the 24 h log
    const key = `ga:${ev.icao}:${Math.round(ev.ts)}`;
    if (wsGaSeenKeys.has(key)) {           // already seen — don't re-add after clear, but take
      const old = wsLog.find(x => x._key === key);   // the landing that followed (from 2026-11-01)
      if (old && ev.land_rwy && !old.land_rwy) { old.land_rwy = ev.land_rwy; old.land_ts = ev.land_ts; }
      continue;
    }
    wsGaSeenKeys.add(key);

    const n = ev.count;
    const ordinal = n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
    wsLog.unshift({
      ...ev,
      _type:    'go_around',
      _key:     key,
      _ts:      ev.ts * 1000,
      _time:    (() => { const d = new Date(ev.ts * 1000); return String(d.getUTCHours()).padStart(2,'0') + ':' + String(d.getUTCMinutes()).padStart(2,'0') + ':' + String(d.getUTCSeconds()).padStart(2,'0'); })(),
      _ordinal: ordinal,
    });
  }
  if (wsLog.length > WS_LOG_MAX) wsLog.length = WS_LOG_MAX;
}

// Clear button — hides the entries so far (the server keeps its log)
document.getElementById('ws-log-clear')?.addEventListener('click', () => {
  wsLogClearedAt = Date.now() / 1000;
  wsLog = [];
  renderWsLog();
});

// ── Wind barb layer state ─────────────────────────────────────────────────────
const wsWindHistory        = {};  // icao → [{dist_nm, alt_ft, wind_spd, wind_dir}, …]  Lo buffer
const wsWindHiHistory      = {};  // icao → [{dist_nm, alt_ft, wind_spd, wind_dir}, …]  Hi buffer (research, display-only)
const wsNoneHistory        = {};  // icao → [{dist_nm, alt_ft, reason}, …]  in-corridor NONE positions
const wsPreCorridorHistory = {};  // icao → [{dist_nm, alt_ft, reason}, …]  pre-corridor NONE positions (e.g. wide turns)
const wsNoneHistLastSeen   = {};  // icao → ms timestamp — guards against brief poll gaps clearing NONE history
// How long (ms) an icao must be absent from the live feed before its NONE history is cleared.
// Matches the server's ~30-45 s stale-out window so circles survive GPS-jamming reception gaps.
const WS_NONE_HIST_STALE_MS = 45_000;
let barbLayerActive  = false;  // toggle: show barb overlay on ILS canvas
let barbSelectedIcao = null;   // which aircraft's barbs are displayed (null = none)
let barbAutoActive   = false;  // auto-select mode: always show lowest approach aircraft
let barbAutoTarget   = null;   // icao currently held by auto mode (null = none yet)
let barbHwMode       = 'off';  // cycle 'off' → 'hw' → 'xw': which component annotation is active
let barbHiResActive  = false;  // toggle: use Hi-resolution buffer instead of Lo for barb display
let barbDclActive    = false;  // toggle: split component/raw labels above+below barb for readability
let barbValActive    = localStorage.getItem('ms_ws_barb_val') !== 'false'; // show dir/spd value labels (default on, persisted)
let trkActive          = localStorage.getItem('ms_ws_trk') !== 'false'; // trail visible by default
let profileZoomActive  = false;  // toggle: zoom ILS profile to PROFILE_ZOOM_NM (7.5 NM) half-range

// ── Wind Rose state ───────────────────────────────────────────────────────────
const WINDROSE_ALT_MAX       = 2_000;              // ft — ceiling for MODE-S wind samples
const WINDROSE_MAX_AGE_MS    = 30 * 60 * 1000;     // 30-minute window for main M-S arrow
const WINDROSE_HIST_MAX_AGE_MS = 6 * 60 * 60 * 1000; // 6-hour buffer for Hist trend arrows

let windroseEnabled      = true;   // shown by default
let wrView               = ['cond', 'ws', 'st', 'edr', 'bl'].includes(   // 'edr': ACI + EDR + WS, 'bl': boundary layer (from 2026-10-29)
                             localStorage.getItem('ms_ws_wr_view'))
                           ? localStorage.getItem('ms_ws_wr_view')
                           : (localStorage.getItem('ms_ws_wr_view') === 'rose' ? 'rose' : 'cond');
                           // 'rose' | 'cond' | 'ws' (ACI + windshear) | 'st' (space–time, from 27 Oct 2026); first visit: ACI
const wrIsChart = () => wrView === 'cond' || wrView === 'ws' || wrView === 'st' || wrView === 'edr' || wrView === 'bl';   // the views with the range button
let wrStData             = null;   // /api/windshear/spacetime answer (ST view)
const WR_COND_RANGES     = [3, 6, 12, 24];   // Cond chart range options (h), cycled by the range button
let wrCondHours          = WR_COND_RANGES.includes(Number(localStorage.getItem('ms_ws_wr_cond_h')))
                           ? Number(localStorage.getItem('ms_ws_wr_cond_h')) : 12;   // Cond chart range (first visit 12 h)
// Half width (from 30 Oct 2026): the ½ button makes the chart views half as wide, leaving
// more of the map (and the ATC style) free.  Until 28 Dec 2026 their range then went up to
// 12 h only; now 1 d as at full width (a chosen day was drawn at half width all along)
// which flights the ACI / WS / EDR charts show (from 2026-12-19): all, landings only, departures only
const WR_PHASES = ['all', 'app', 'dep'], WR_PHASE_TXT = { all: 'All', app: 'App', dep: 'Dep' };
let wrPhase              = (() => { try { const v = localStorage.getItem('ms_ws_wr_phase'); return WR_PHASES.includes(v) ? v : 'all'; } catch (_) { return 'all'; } })();
let wrHalf               = (() => { try { return localStorage.getItem('ms_ws_wr_half') === '1'; } catch (_) { return false; } })();
const wrRanges           = () => WR_COND_RANGES;      // the same at half width (from 2026-12-28)
// A chosen UTC day in the chart views (from 2026-11-03): '' = live (the rolling range), else
// 'YYYY-MM-DD' — the ACI, WS, EDR, BL and ST charts then show that day 00–24 UTC (not saved)
let wrDate               = '';
let wrDateGa             = [];     // the go-arounds of that day (/api/windshear/go-arounds)
const wrDayEnd   = () => Date.parse(wrDate + 'T00:00:00Z') / 1000 + 86400;          // Unix s
const wrHours    = () => (wrDate ? 24 : wrCondHours);
const wrDayLabel = () => { const [y, m, d] = wrDate.split('-'); return `${+d}.${+m}.${y}`; };
let wrCondEntries        = [];     // landings with a conditions index (last 6 h), newest first
let wrCondFetchedMs      = 0;
let wrAphEntries         = [];     // all landings of the chart range (ACI + WS view: also those without an index)
let wrDepEntries         = [];     // departures with a windshear report (ACI + WS view)
let wrWxRep              = null;   // METAR WS groups + pilot reports near the airport (ACI + WS view, from 2026-10-29)
let wrBl                 = null;   // boundary layer hours (BL view, /api/boundary, from 2026-10-29)
// BL view field (from 2026-10-31 also the flights one by one, as the Sounding
// page's Time–height section): wind / temp (hourly) · blh / bld / bls (per flight)
const WR_BL_FIELDS = ['wind', 'temp', 'blh', 'bld', 'bls'];
const WR_BL_LABEL  = { wind: 'Wind', temp: 'T', blh: 'HW', bld: 'ΔHW', bls: 'Shear' };
const WR_BL_TITLE  = {
  wind: 'Boundary layer: the wind speed hour by hour (median of the aircraft within 25 km). Click: the next field (Wind → T → HW → ΔHW → Shear)',
  temp: 'Boundary layer: the temperature against the surface (METAR) hour by hour — red warmer than the surface (inversion), blue colder. Click: the next field',
  blh:  'Boundary layer flight by flight: the headwind of every landing and departure along its runway, 100 ft steps, held until the next flight (violet: tailwind). Click: the next field',
  bld:  'Boundary layer flight by flight: the headwind change against the median of the flights of the previous 45 min in the same direction — blue less, red more headwind. Click: the next field',
  bls:  'Boundary layer flight by flight: the vertical wind shear of each flight\'s own headwind profile, kt per 100 ft — red the headwind grows with height (a descent loses headwind), blue it falls. Click: the next field' };
let wrBlField            = (() => { try { const v = localStorage.getItem('ms_ws_bl_field'); return WR_BL_FIELDS.includes(v) ? v : 'wind'; }
                                      catch (_) { return 'wind'; } })();
let wrBlFl               = null;   // the flights' fine headwind profiles (/api/boundary/flights, from 2026-10-31)
// the Kivenlahti mast on the BL chart (from 2026-11-01; Mast button, off by default)
let wrBlMast             = (() => { try { return localStorage.getItem('ms_ws_bl_mast') === '1'; } catch (_) { return false; } })();
let wrMast               = null, wrMastElev = 44;
let wrGaEvents           = [];     // go-arounds of the last 24 h (from /api/windshear/state)
let wrHistMode           = 0;      // 0=off  1=3h  2=6h
let wrHistDots           = [];     // last-drawn hist dots for hover tooltip: [{x,y,dotR,label,color}]
let metarWind            = null;   // { dir, spd, variable } — updated by fetchWx
const recentLandingWinds    = [];          // { dir, spd, alt, ts } — low-alt obs from departed aircraft
const windroseServerTsSeen  = new Set();   // Unix-ms ts values already ingested from the server buffer
let prevLiveIcaos            = new Set();  // icao set from previous poll, used to detect departures

// ── Wind Rose helpers ─────────────────────────────────────────────────────────

/**
 * Vector-average a list of {dir, spd} wind observations.
 * Uses U/V decomposition to handle 360°→0° wraparound correctly.
 * Returns { dir, spd, count } or null if the list is empty.
 */
function vectorAvgWind(obs) {
  if (!obs || obs.length === 0) return null;
  let sumU = 0, sumV = 0;
  for (const o of obs) {
    const r = o.dir * Math.PI / 180;
    sumU += o.spd * Math.sin(r);
    sumV += o.spd * Math.cos(r);
  }
  const avgU = sumU / obs.length;
  const avgV = sumV / obs.length;
  const spd  = Math.sqrt(avgU * avgU + avgV * avgV);
  let   dir  = Math.atan2(avgU, avgV) * 180 / Math.PI;
  if (dir < 0) dir += 360;
  return { dir: Math.round(dir), spd: Math.round(spd), count: obs.length };
}

/**
 * Draw the EFHK wind rose on the ws-windrose-canvas and update the
 * text readout div below it.
 *
 * Compass convention:
 *   Arrow tip points in the DOWNWIND direction (where the wind is blowing TO).
 *   e.g. wind FROM 050° → arrow points toward 230° (SW/"04" end), showing
 *   that RWY 04 approaches have a headwind.  This makes head/tailwind
 *   assessment immediate: arrowhead toward a runway label = headwind for it.
 *
 * Runways drawn as plain crossing lines:
 *   047°/227°  (04L, 04R, 22L, 22R — same magnetic heading)
 *   152°/332°  (RWY 15 / RWY 33)
 */
let wrResizing = false;   // drawWindrose's second sizing pass is running
function drawWindrose() {
  const canvas  = document.getElementById('ws-windrose-canvas');
  const readout = document.getElementById('ws-windrose-readout');
  if (!canvas || !windroseEnabled) return;
  sizeWindroseCanvas();
  if (wrIsChart()) {
    drawCondChart();
    // The size above was worked out with the read-out as it was before this draw —
    // after a view switch the previous view's, and at half width the new text may
    // wrap onto more lines.  Size again with this read-out and redraw once if the
    // chart changed (from 30 Oct 2026; before, the panel stayed too tall or too low
    // until the next refresh and seemed to change size by itself).
    if (!wrResizing) {
      const h0 = canvas.height, w0 = canvas.width;
      wrResizing = true;
      try { sizeWindroseCanvas(); if (canvas.height !== h0 || canvas.width !== w0) drawCondChart(); }
      finally { wrResizing = false; }
    }
    return;
  }

  const ctx = canvas.getContext('2d');
  const W   = canvas.width;
  const H   = canvas.height;
  const cx  = W / 2;
  const cy  = H / 2;
  const R   = Math.min(cx, cy) - 22;  // auto-scales with canvas size; 22 px for labels
  const LR  = R + 14;                 // label radius
  const MAX_SPD = 40;                  // kt → full radius
  const CT  = wsCanvasTheme();
  const nowMs = Date.now();            // used by hist buckets and MODE-S age calc

  // ── Background ──────────────────────────────────────────────────────────────
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = CT.roseBg;
  ctx.fillRect(0, 0, W, H);

  // ── Speed reference rings (10 / 20 / 30 kt) ────────────────────────────────
  ctx.lineWidth = 0.5;
  for (const spd of [10, 20, 30]) {
    ctx.beginPath();
    ctx.arc(cx, cy, R * spd / MAX_SPD, 0, Math.PI * 2);
    ctx.strokeStyle = CT.roseOuter;
    ctx.stroke();
  }

  // ── Compass ring ────────────────────────────────────────────────────────────
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.strokeStyle = CT.roseRing;
  ctx.lineWidth   = 1.5;
  ctx.stroke();

  // ── Tick marks ──────────────────────────────────────────────────────────────
  for (let deg = 0; deg < 360; deg += 10) {
    const rad  = deg * Math.PI / 180;
    const maj  = deg % 90  === 0;
    const semi = deg % 45  === 0;
    const len  = maj ? 7 : semi ? 5 : 3;
    ctx.beginPath();
    ctx.moveTo(cx + R * Math.sin(rad),       cy - R * Math.cos(rad));
    ctx.lineTo(cx + (R - len) * Math.sin(rad), cy - (R - len) * Math.cos(rad));
    ctx.strokeStyle = maj ? CT.roseSpeed : CT.roseRing;
    ctx.lineWidth   = maj ? 1.5 : 0.75;
    ctx.stroke();
  }

  // ── Compass labels ──────────────────────────────────────────────────────────
  const COMPASS_LABELS = {
    0: 'N', 45: 'NE', 90: 'E', 135: 'SE',
    180: 'S', 225: 'SW', 270: 'W', 315: 'NW',
  };
  ctx.textAlign    = 'center';
  ctx.textBaseline = 'middle';
  for (const [d, lbl] of Object.entries(COMPASS_LABELS)) {
    const rad = Number(d) * Math.PI / 180;
    ctx.font      = Number(d) % 90 === 0 ? 'bold 12px "Courier New",monospace' : '10px "Courier New",monospace';
    ctx.fillStyle = CT.roseLabel;
    ctx.fillText(lbl, cx + LR * Math.sin(rad), cy - LR * Math.cos(rad));
  }

  // ── Runway lines (plain crossing lines, no arrows) ──────────────────────────
  // EFHK: 047°/227° covers all 04/22 runways; 152°/332° covers RWY 15/33.
  // Label convention: each end is labelled with the runway whose approach
  // flies TOWARD that compass direction (= headwind side for that runway).
  // e.g. wind FROM NE (047°) = headwind for RWY 22 → '22' at the NE/047° end.
  const RUNWAY_LINES = [
    { hdg: 47,  ends: ['22', '04'] },   // 047° end = RWY 22 headwind side
    { hdg: 152, ends: ['33', '15'] },   // 152° end = RWY 33 headwind side
  ];
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 1.5;
  for (const rl of RUNWAY_LINES) {
    const r1 = rl.hdg * Math.PI / 180;
    const r2 = (rl.hdg + 180) * Math.PI / 180;
    const rLen = R * 0.93;
    ctx.beginPath();
    ctx.moveTo(cx + rLen * Math.sin(r1), cy - rLen * Math.cos(r1));
    ctx.lineTo(cx + rLen * Math.sin(r2), cy - rLen * Math.cos(r2));
    ctx.strokeStyle = CT.roseSpeed;
    ctx.stroke();
    // End labels just inside the ring
    ctx.font      = '11px "Courier New",monospace';
    ctx.fillStyle = CT.roseInner;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const inset = R * 0.78;
    ctx.fillText(rl.ends[0], cx + inset * Math.sin(r1), cy - inset * Math.cos(r1));
    ctx.fillText(rl.ends[1], cx + inset * Math.sin(r2), cy - inset * Math.cos(r2));
  }
  ctx.setLineDash([]);

  // ── Center dot ──────────────────────────────────────────────────────────────
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fillStyle = CT.roseSpeed;
  ctx.fill();

  // ── Wind arrow helper ────────────────────────────────────────────────────────
  // Arrow points in the DOWNWIND direction (where the wind is blowing TO).
  // This means the arrowhead points toward the runway label that receives a
  // headwind — e.g. wind FROM 050° blows toward 230°/SW, arrow points to the
  // "04" end, showing RWY 04 has the headwind.
  function drawArrow(dir, spd, color) {
    if (dir == null || spd == null) return;
    const len  = R * Math.min(spd, MAX_SPD) / MAX_SPD;
    if (len < 2) {
      // Calm / near-calm — open circle at origin
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.strokeStyle = color; ctx.lineWidth = 1.5;
      ctx.stroke();
      return;
    }
    // Downwind direction = dir + 180°
    const rad = (dir + 180) * Math.PI / 180;
    const tx  = cx + len * Math.sin(rad);
    const ty  = cy - len * Math.cos(rad);

    // Shaft
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(tx, ty);
    ctx.strokeStyle = color;
    ctx.lineWidth   = 2;
    ctx.stroke();

    // Arrowhead
    const hLen = 7, hAng = 0.38;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - hLen * Math.sin(rad - hAng), ty + hLen * Math.cos(rad - hAng));
    ctx.lineTo(tx - hLen * Math.sin(rad + hAng), ty + hLen * Math.cos(rad + hAng));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  // ── Historical direction dots on compass ring (Hist mode) ───────────────────
  // Each hour bucket: one dot on the ring edge at that hour's avg wind direction.
  // Dot radius scales with speed.  Consecutive dots joined by a faint drift arc.
  // Center of compass stays clear so live METAR/MODE-S arrows are unobstructed.
  // Dot positions are saved to wrHistDots for canvas mouseover tooltip.
  wrHistDots = [];   // reset on every redraw
  if (wrHistMode > 0) {
    const histHours = wrHistMode === 1 ? 3 : 6;
    const HIST_BUCKETS = [
      { color: '#f59e0b', alpha: 0.80 },  // 0–1 h  amber
      { color: '#f97316', alpha: 0.70 },  // 1–2 h  orange
      { color: '#fb7185', alpha: 0.60 },  // 2–3 h  rose
      { color: '#a78bfa', alpha: 0.55 },  // 3–4 h  purple
      { color: '#818cf8', alpha: 0.50 },  // 4–5 h  violet
      { color: '#94a3b8', alpha: 0.45 },  // 5–6 h  slate
    ].slice(0, histHours);
    const HIST_LABELS = ['0–1h','1–2h','2–3h','3–4h','4–5h','5–6h'];

    // Compute avg per bucket; store positions for arc and tooltip
    const dotPts = [];   // { x, y, color, alpha, dotR, label } or null if no data
    for (let i = 0; i < histHours; i++) {
      const toMs   = nowMs - i * 3_600_000;
      const fromMs = nowMs - (i + 1) * 3_600_000;
      const bucket = recentLandingWinds.filter(o => o.ts >= fromMs && o.ts < toMs);
      if (bucket.length === 0) { dotPts.push(null); continue; }
      const avg = vectorAvgWind(bucket);
      if (!avg || avg.spd < 1) { dotPts.push(null); continue; }

      const { color, alpha } = HIST_BUCKETS[i];
      const rad   = avg.dir * Math.PI / 180;          // direction FROM = dot position on ring
      const dotR  = Math.max(3.5, Math.min(7, 3.5 + avg.spd / MAX_SPD * 7)); // 3.5–7 px
      const dotX  = cx + R * Math.sin(rad);
      const dotY  = cy - R * Math.cos(rad);
      const label = `${HIST_LABELS[i]}: ${String(avg.dir).padStart(3,'0')}°/${avg.spd}kt`;
      dotPts.push({ x: dotX, y: dotY, color, alpha, dotR, label });
    }

    // Draw connecting arcs between consecutive present dots (faint)
    let prevPt = null;
    for (const pt of dotPts) {
      if (pt && prevPt) {
        ctx.globalAlpha = 0.25;
        ctx.beginPath();
        ctx.moveTo(prevPt.x, prevPt.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.strokeStyle = pt.color;
        ctx.lineWidth   = 1;
        ctx.stroke();
      }
      prevPt = pt || prevPt;  // keep last known for arc continuity
    }

    // Draw dots on top of arcs; save to wrHistDots for hover tooltip
    for (const pt of dotPts) {
      if (!pt) continue;
      ctx.globalAlpha = pt.alpha;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.dotR, 0, Math.PI * 2);
      ctx.fillStyle = pt.color;
      ctx.fill();
      wrHistDots.push({ x: pt.x, y: pt.y, dotR: pt.dotR, label: pt.label, color: pt.color });
    }

    ctx.globalAlpha = 1;
  }

  // ── METAR wind arrow (cyan) ──────────────────────────────────────────────────
  const METAR_COL = '#38bdf8';
  const MODES_COL = '#10b981';

  if (metarWind) {
    if (metarWind.variable) {
      // VRB — draw a dotted ring at the speed radius
      const r = R * Math.min(metarWind.spd || 5, MAX_SPD) / MAX_SPD;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = METAR_COL; ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      drawArrow(metarWind.dir, metarWind.spd, METAR_COL);
    }
  }

  // ── MODE-S averaged wind arrow (green) ──────────────────────────────────────
  const recent = recentLandingWinds.filter(o => (nowMs - o.ts) <= WINDROSE_MAX_AGE_MS);
  const modesW = vectorAvgWind(recent);
  if (modesW && modesW.spd > 0) {
    drawArrow(modesW.dir, modesW.spd, MODES_COL);
  }

  // ── Top-left legend dots + top-right timestamps (UTC HH:MM) ────────────────
  const fmtUtcHHMM = ms => {
    if (ms == null) return '--:--';
    const d = new Date(ms);
    return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  };
  const latestModesMs = recent.length > 0 ? Math.max(...recent.map(o => o.ts)) : null;

  ctx.font = '10px "Courier New",monospace';
  ctx.textBaseline = 'top';

  // Left: coloured dot + source label
  ctx.textAlign = 'left';
  ctx.fillStyle = METAR_COL;
  ctx.fillText('● METAR', 5, 4);
  ctx.fillStyle = modesW ? MODES_COL : CT.roseSpeed;
  ctx.fillText('● MODE-S', 5, 14);

  // Right: UTC issue / observation time
  ctx.textAlign = 'right';
  ctx.fillStyle = METAR_COL;
  ctx.fillText(fmtUtcHHMM(metarIssuedMs), W - 5, 4);
  ctx.fillStyle = modesW ? MODES_COL : CT.roseSpeed;
  ctx.fillText(fmtUtcHHMM(latestModesMs), W - 5, 14);

  // ── Text readout below canvas ────────────────────────────────────────────────
  if (!readout) return;

  let metarLine = '<span style="color:#38bdf8">MET —</span>';
  if (metarWind) {
    const dStr = metarWind.variable
      ? 'VRB'
      : String(metarWind.dir).padStart(3, '0') + '°';
    metarLine = `<span style="color:#38bdf8">MET ${dStr} / ${metarWind.spd} kt</span>`;
  }

  const waitCol = document.documentElement.dataset.theme === 'light' ? '#64748b' : '#334155';
  let modesLine = `<span style="color:${waitCol}">M-S  waiting for data…</span>`;
  if (modesW) {
    const ageMin  = recent.length > 0
      ? Math.round((nowMs - Math.max(...recent.map(o => o.ts))) / 60_000)
      : null;
    const ageStr  = ageMin != null ? ` · ${ageMin}min ago` : '';
    modesLine = `<span style="color:#10b981">M-S ${String(modesW.dir).padStart(3,'0')}° / ${modesW.spd} kt  (${modesW.count}obs${ageStr})</span>`;
  }

  readout.innerHTML = `${metarLine}<br>${modesLine}`;
}

// ── Approach-conditions chart (Windrose panel, Cond view) ─────────────────────
const COND_CLASS_COLORS_DARK  = { N: '#e2e8f0', R: '#a78bfa', T: '#22d3ee', W: '#fbbf24', B: '#f472b6', '?': '#94a3b8' };
const COND_CLASS_COLORS_LIGHT = { N: '#334155', R: '#7c3aed', T: '#0891b2', W: '#b45309', B: '#db2777', '?': '#64748b' };

/**
 * Canvas size of the Windrose panel: 265 × 265 for the wind rose; in the chart
 * views the panel has the width the map controls bar above it had while the bar
 * held all the buttons (until 2026-12-29 the width was read from the bar): WR_FULL_W
 * by the window's width, the steps at which that bar was tightened.  With the
 * Approach History open the full-width chart stops right of it.
 */
const WR_ROSE_SIZE = 265;
const WR_CHART_MIN = 180;    // chart views: not lower than this on a low map
const WR_BOTTOM_GAP = 22;    // chart views end this far above the map's bottom edge — the Approach History panel's bottom (style.css)
const WR_RO_MIN = 59, WR_RO_MIN_HALF = 76;   // chart views: the read-out's room, 3 / 4 lines (from 2026-11-03)
const WR_REST = 12 + 25 + WR_RO_MIN;          // padding + border, one button row, read-out: the panel's least height above WR_CHART_MIN
const WR_REST_HALF = 12 + 50 + WR_RO_MIN_HALF; // half width: two button rows
const WR_CHART_FLOOR = 120;                   // the chart never lower than this (a very long read-out on a low map)
const WR_FULL_W = [[1540, 1073], [1440, 978], [1320, 890], [0, 838]];   // window wider than → the chart's full width, px
const WR_APH_GAP = 8;                         // between the Approach History and the full-width chart
function wrFullWidth() { const vw = window.innerWidth || 1920; for (const [min, w] of WR_FULL_W) if (vw > min) return w; return WR_FULL_W[WR_FULL_W.length - 1][1]; }
function sizeWindroseCanvas() {
  const canvas = document.getElementById('ws-windrose-canvas');
  if (!canvas) return;
  const chart = wrIsChart();
  const ro  = document.getElementById('ws-windrose-readout');
  const row = canvas.parentElement && canvas.parentElement.querySelector('.ws-windrose-hist-row');
  // One size for every chart view (from 2026-11-03).  The width first: the button row
  // and the read-out are kept within the chart's width (they wrap), so a view with
  // more buttons (BL: the field and Mast buttons, whose text changes Wind → T → HW →
  // ΔHW → Shear) no longer makes the whole panel wider.  The read-out always has room
  // for 3 lines (half width: 4), so a view with a shorter read-out (WS, ST) does not
  // give the chart more height than the others.
  let w = WR_ROSE_SIZE;
  if (chart) {
    // The width is a rule of its own (from 2026-12-29).  Until then it was read from the map controls
    // bar above the panel (bar − 12 px; half of that at half width); the bar is short now, so the
    // widths it gave are kept as numbers (wrFullWidth).  Half width: half of it, as before.
    const full = wrFullWidth(), half = Math.round(full / 2);
    w = wrHalf ? half : full;
    const panel = canvas.parentElement, box = panel && panel.offsetParent;
    if (!wrHalf && box) {
      // panel = canvas + 2 × 5 px padding + 2 × 1 px border, 8 px from the map's right edge
      w = Math.min(w, box.clientWidth - 16 - 12);                  // not wider than the map
      // with the Approach History open the full-width chart ends WR_APH_GAP right of it instead of
      // lying over its right side; never narrower than the half-width chart (a very wide history —
      // Hi mode — or a narrow window: the two then overlap as before)
      const ah = document.getElementById('ws-aphist-panel');
      if (ah && !ah.classList.contains('ws-aphist-hidden') && ah.offsetWidth)
        w = Math.min(w, box.clientWidth - 8 - 12 - (ah.offsetLeft + ah.offsetWidth + WR_APH_GAP));
      w = Math.max(half, w);
    }
    w = Math.max(WR_ROSE_SIZE, w);
    if (canvas.width !== w) canvas.width = w;
  } else if (canvas.width !== w) canvas.width = w;
  if (ro)  { ro.style.maxWidth  = chart ? canvas.width + 'px' : ''; ro.style.minHeight = chart ? (wrHalf ? WR_RO_MIN_HALF : WR_RO_MIN) + 'px' : ''; }
  if (row) row.style.maxWidth = chart ? canvas.width + 'px' : '';
  let h = WR_ROSE_SIZE;
  if (chart) {
    // The panel ends WR_BOTTOM_GAP px above the map's bottom edge, level with the
    // Approach History (from 1 Nov 2026), whatever the view.  On a low map it gets a
    // fixed least height instead (from 2026-11-03; before the chart stopped at
    // WR_CHART_MIN and the panel's height then followed each view's read-out and
    // button rows): the chart may then get a little lower than WR_CHART_MIN in a view
    // with a longer read-out, but the panel keeps its size.
    const panel = canvas.parentElement, box = panel && panel.offsetParent;
    if (box) {
      const pr = panel.getBoundingClientRect(), br = box.getBoundingClientRect();
      const rest  = pr.height - canvas.getBoundingClientRect().height;   // buttons + readout + padding + border
      const least = WR_CHART_MIN + (wrHalf ? WR_REST_HALF : WR_REST);     // the panel's least height
      const total = Math.max(least, br.bottom - (box.clientTop || 0) - WR_BOTTOM_GAP - pr.top);
      h = Math.max(WR_CHART_FLOOR, Math.round(total - rest));
    }
  }
  if (canvas.height !== h) canvas.height = h;
}
window.addEventListener('resize', () => { if (windroseEnabled) drawWindrose(); });

const wrRangeLabel = h => (h === 24 ? '1d' : `${h}h`);

let wrCondReq = 0;
async function fetchCondData() {
  if (wrView === 'st') return fetchSpaceTime();
  const req = ++wrCondReq, dayQ = wrDate ? `&end=${wrDayEnd()}` : '';
  if (wrView === 'bl') {
    try {
      // the hourly layer and the flights (one hour more: the reference of the first ones);
      // a chosen day: the 24 hours before its end (from 2026-11-03)
      const H = wrHours();
      const [r, rf, rm] = await Promise.all([fetch(`/api/boundary?hours=${H}${dayQ}`),
        fetch(`/api/boundary/flights?hours=${H + 1}${dayQ}`).catch(() => null),
        wrBlMast ? fetch(`/api/mast/hourly?hours=${H + 1}${dayQ}`).catch(() => null) : Promise.resolve(null)]);
      if (!r.ok || req !== wrCondReq) return;
      wrBl = await r.json();
      if (rf && rf.ok) { const fl = await rf.json(); wrBlFl = Array.isArray(fl) ? fl : []; }
      if (rm && rm.ok) { const m = await rm.json(); wrMast = m.hours || []; if (m.station && m.station.elev != null) wrMastElev = m.station.elev; }
      wrCondFetchedMs = Date.now();
      if (windroseEnabled && wrView === 'bl') drawWindrose();
    } catch (_) { /* silent */ }
    return;
  }
  try {
    const win = wrCondHours * 3600;
    // a chosen day (from 2026-11-03): the day's landings, departures, reports and go-arounds
    const sel = wrDate ? `date=${wrDate}` : `window=${win}`;
    const [r, rd, rw, rg] = await Promise.all([
      fetch(`/api/windshear/approach-history?${sel}`),
      // departures: the WS strip and the EDR rings (the ACI view has EDR from 2026-10-30)
      wrView === 'ws' || wrView === 'edr' || wrView === 'cond' ? fetch(`/api/windshear/departures?${sel}`) : Promise.resolve(null),
      wrView === 'ws' || wrView === 'edr' ? fetch(wrDate ? `/api/wx/reports?date=${wrDate}&ws=1&near=1` : `/api/wx/reports?hours=${wrCondHours + 1}&ws=1&near=1`).catch(() => null) : Promise.resolve(null),
      wrDate ? fetch(`/api/windshear/go-arounds?date=${wrDate}`).catch(() => null) : Promise.resolve(null)]);
    if (!r.ok || req !== wrCondReq) return;
    const rows = await r.json();
    if (wrDate) wrDateGa = rg && rg.ok ? await rg.json() : [];
    wrAphEntries    = rows;
    wrCondEntries   = rows.filter(e => e.cond && e.cond.idx != null);
    if (rd && rd.ok) wrDepEntries = await rd.json();
    if (rw && rw.ok) wrWxRep = await rw.json();
    wrCondFetchedMs = Date.now();
    if (windroseEnabled && wrIsChart()) drawWindrose();
  } catch (_) { /* silent */ }
}

/**
 * Cond / ACI + WS view of the Windrose panel — drawn by WsCondChart
 * (static/js/ws_cond_chart.js, shared with the mobile view /app from
 * 2026-10-26); the dots it returns feed the hover tooltip.
 */
// ST view (from 27 Oct 2026): the space–time diagram of the band changes
async function fetchSpaceTime() {
  try {
    const req = ++wrCondReq;
    const r = await fetch(`/api/windshear/spacetime?hours=${wrHours()}${wrDate ? `&end=${wrDayEnd()}` : ''}`);
    if (!r.ok || req !== wrCondReq) return;
    wrStData = await r.json();
    wrCondFetchedMs = Date.now();
    if (windroseEnabled && wrView === 'st') drawWindrose();
  } catch (_) { /* silent */ }
}

// The parts of the chart views (from 2026-10-30): ACI = ACI + EDR, WS = windshear only, EDR = EDR + windshear
const WR_PARTS = { cond: ['aci', 'edr'], ws: ['ws'], edr: ['edr', 'ws'] };
// the » / « half-width button sits at the panel's top right (from 2026-11-01, as the Approach
// History's at its top left): the charts keep their range label clear of it
var WR_HALF_ROOM = 24;      // var: drawn before this line may run
// a chosen day: the time axis ends at its 24 UTC and the label at the top right gives the day
function wrDayOpts() { return wrDate ? { nowMs: wrDayEnd() * 1000, rangeLabel: wrDayLabel() } : {}; }
function drawCondChart() {
  const canvas  = document.getElementById('ws-windrose-canvas');
  const readout = document.getElementById('ws-windrose-readout');
  if (wrView === 'bl') {
    wrHistDots = WsCondChart.drawBoundaryLayer(canvas.getContext('2d'), canvas.width, canvas.height, readout, {
      bl: wrBl, fl: wrBlFl, hours: wrHours(), field: wrBlField, fetchedMs: wrBl ? wrCondFetchedMs : 0, labelR: WR_HALF_ROOM,
      mast: wrBlMast ? wrMast : null, mastElev: wrMastElev, ...wrDayOpts() });
    return;
  }
  if (wrView === 'st') {
    wrHistDots = WsCondChart.drawSpaceTime(canvas.getContext('2d'), canvas.width, canvas.height, readout, {
      st: wrStData, hours: wrHours(), fetchedMs: wrStData ? wrCondFetchedMs : 0, labelR: WR_HALF_ROOM, ...wrDayOpts() });
    return;
  }
  wrHistDots = WsCondChart.draw(canvas.getContext('2d'), canvas.width, canvas.height, readout, {
    // App: no departures; Dep: no landings — and no go-arounds, which belong to the approaches
    aph: wrPhase === 'dep' ? [] : wrAphEntries, cond: wrPhase === 'dep' ? [] : wrCondEntries,
    dep: wrPhase === 'app' ? [] : wrDepEntries, ga: wrPhase === 'dep' ? [] : (wrDate ? wrDateGa : wrGaEvents),
    met: wrWxRep ? wrWxRep.metars : [], rep: wrWxRep ? wrWxRep.reports : [],
    // the views (from 2026-10-30): ACI = ACI + EDR, WS = windshear only, EDR = EDR + windshear
    hours: wrHours(), parts: WR_PARTS[wrView] || ['aci'], fetchedMs: wrCondFetchedMs, labelR: WR_HALF_ROOM, ...wrDayOpts() });
}

function _syncWrViewBtns() {
  document.querySelectorAll('.ws-wr-view-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.view === wrView));
  const histBtn  = document.getElementById('ws-windrose-hist-btn');
  const histBdg  = document.getElementById('ws-windrose-hist-badge');
  const rangeBtn = document.getElementById('ws-wr-range-btn');
  const chart = wrIsChart();
  if (histBtn)  histBtn.style.display  = chart ? 'none' : '';
  if (histBdg)  histBdg.style.display  = chart ? 'none' : '';
  if (rangeBtn) {
    rangeBtn.style.display = chart && !wrDate ? '' : 'none';
    rangeBtn.textContent   = wrRangeLabel(wrCondHours);
  }
  // All / App / Dep (from 2026-12-19): in the views that draw single flights (ACI, WS, EDR)
  const phBtn = document.getElementById('ws-wr-phase-btn');
  if (phBtn) {
    phBtn.style.display = wrView === 'cond' || wrView === 'ws' || wrView === 'edr' ? '' : 'none';
    phBtn.textContent   = WR_PHASE_TXT[wrPhase];
    phBtn.classList.toggle('active', wrPhase !== 'all');
  }
  // the date controls (from 2026-11-03): in the chart views; Live only with a day chosen
  const dWrap = document.getElementById('ws-wr-date-wrap'), liveBtn = document.getElementById('ws-wr-live-btn');
  if (dWrap) dWrap.style.display = chart ? '' : 'none';
  if (liveBtn) { liveBtn.style.display = chart && wrDate ? '' : 'none'; }
  const dIn = document.getElementById('ws-wr-date');
  if (dIn) dIn.classList.toggle('ws-wr-date-on', !!wrDate);
  const halfBtn = document.getElementById('ws-wr-half-btn');
  if (halfBtn) {
    halfBtn.style.display = chart ? '' : 'none';
    halfBtn.classList.toggle('active', wrHalf);
    // an icon (from 2026-11-01, was ½), as the Approach History's: the panel is at the
    // right, so » narrows it towards the right edge and « widens it again
    halfBtn.innerHTML = wrHalf ? '&laquo;' : '&raquo;';
    halfBtn.title = wrHalf ? 'Full width — the chart over the whole panel width again. Remembered in the browser.'
                           : 'Half width — the chart half as wide, so more of the map is free; click again for the full width. Remembered in the browser.';
    halfBtn.setAttribute('aria-label', wrHalf ? 'Full width' : 'Half width');
  }
  const blBtn = document.getElementById('ws-bl-field-btn');
  if (blBtn) {
    blBtn.style.display = wrView === 'bl' ? '' : 'none';
    blBtn.textContent   = WR_BL_LABEL[wrBlField] || 'Wind';
    blBtn.title         = WR_BL_TITLE[wrBlField] || '';
    blBtn.classList.toggle('active', ['blh', 'bld', 'bls'].includes(wrBlField));
  }
  const mastBtn = document.getElementById('ws-bl-mast-btn');
  if (mastBtn) {
    mastBtn.style.display = wrView === 'bl' ? '' : 'none';
    mastBtn.classList.toggle('active', wrBlMast);
    mastBtn.style.opacity = ['wind', 'temp'].includes(wrBlField) ? '' : '0.5';   // drawn on Wind and T only
  }
}
document.querySelectorAll('.ws-wr-view-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    wrView = btn.dataset.view;
    localStorage.setItem('ms_ws_wr_view', wrView);
    _syncWrViewBtns();
    if (wrIsChart()) fetchCondData();
    drawWindrose();
  });
});
// BL view: wind speed ↔ temperature against the surface (from 2026-10-29);
// from 2026-10-31 on to the flights: Wind → T → HW → ΔHW → Shear → Wind
const _blFieldBtn = document.getElementById('ws-bl-field-btn');
if (_blFieldBtn) {
  _blFieldBtn.addEventListener('click', () => {
    wrBlField = WR_BL_FIELDS[(WR_BL_FIELDS.indexOf(wrBlField) + 1) % WR_BL_FIELDS.length];
    try { localStorage.setItem('ms_ws_bl_field', wrBlField); } catch (_) {}
    _syncWrViewBtns();
    drawWindrose();
  });
}
const _blMastBtn = document.getElementById('ws-bl-mast-btn');
if (_blMastBtn) {
  _blMastBtn.addEventListener('click', () => {
    wrBlMast = !wrBlMast;
    try { localStorage.setItem('ms_ws_bl_mast', wrBlMast ? '1' : '0'); } catch (_) {}
    _syncWrViewBtns();
    if (wrBlMast) fetchCondData(); else drawWindrose();
  });
}
const _wrRangeBtn = document.getElementById('ws-wr-range-btn');
if (_wrRangeBtn) {
  _wrRangeBtn.addEventListener('click', () => {
    const R = wrRanges();
    wrCondHours = R[(R.indexOf(wrCondHours) + 1) % R.length];
    localStorage.setItem('ms_ws_wr_cond_h', String(wrCondHours));
    _syncWrViewBtns();
    drawWindrose();
    fetchCondData();          // the request window follows the range
  });
}
const _wrPhaseBtn = document.getElementById('ws-wr-phase-btn');
if (_wrPhaseBtn) {
  _wrPhaseBtn.addEventListener('click', () => {
    wrPhase = WR_PHASES[(WR_PHASES.indexOf(wrPhase) + 1) % WR_PHASES.length];
    try { localStorage.setItem('ms_ws_wr_phase', wrPhase); } catch (_) { /* private mode */ }
    _syncWrViewBtns();
    drawWindrose();           // the data are the same — only what is drawn changes
  });
}
// » (½ until 2026-11-01): the chart views half as wide; « again: full width
const _wrHalfBtn = document.getElementById('ws-wr-half-btn');
if (_wrHalfBtn) {
  _wrHalfBtn.addEventListener('click', () => {
    wrHalf = !wrHalf;
    try { localStorage.setItem('ms_ws_wr_half', wrHalf ? '1' : '0'); } catch (_) { /* private mode */ }
    _syncWrViewBtns();                 // the range stays as chosen (1 d too, from 2026-12-28)
    drawWindrose();
    if (typeof wsCanvas !== 'undefined') wsCanvas.redraw();   // the ATC labels keep clear of the panel
  });
}
// ── A chosen day in the chart views (from 2026-11-03) ─────────────────────────
// The same controls as the Approach History's date: dd.mm.yyyy typed (fetched when all
// eight digits are in) or the calendar; Live goes back to the rolling range.  No day in
// the future; the live 1-min refresh is off while a day is shown.
function wrSetDate(iso) {
  const today = new Date().toISOString().slice(0, 10);
  if (iso && iso > today) iso = today;
  wrDate = iso || '';
  const dIn = document.getElementById('ws-wr-date'), dPk = document.getElementById('ws-wr-date-picker');
  if (dIn) dIn.value = wrDate ? wrDate.split('-').reverse().join('.') : '';
  if (dPk) dPk.value = wrDate;
  wrAphEntries = []; wrCondEntries = []; wrDepEntries = []; wrWxRep = null; wrBl = null; wrBlFl = []; wrStData = null;
  wrCondFetchedMs = 0;
  _syncWrViewBtns();
  drawWindrose();
  if (wrIsChart()) fetchCondData();
}
(function wireWrDate() {
  const dIn = document.getElementById('ws-wr-date'), dPk = document.getElementById('ws-wr-date-picker');
  if (!dIn) return;
  const pk = document.getElementById('ws-wr-date-picker');
  if (pk) pk.max = new Date().toISOString().slice(0, 10);
  document.getElementById('ws-wr-cal-btn').addEventListener('click', () => {
    try { pk.max = new Date().toISOString().slice(0, 10); pk.showPicker(); } catch (_) {}
  });
  dPk.addEventListener('change', e => { if (e.target.value) wrSetDate(e.target.value); });
  dIn.addEventListener('input', e => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 8);
    let f = digits.slice(0, 2);
    if (digits.length > 2) f += '.' + digits.slice(2, 4);
    if (digits.length > 4) f += '.' + digits.slice(4, 8);
    e.target.value = f;
    if (digits.length < 8) return;
    const iso = `${digits.slice(4, 8)}-${digits.slice(2, 4)}-${digits.slice(0, 2)}`;
    if (isNaN(Date.parse(iso + 'T00:00:00Z'))) return;
    wrSetDate(iso);
  });
  dIn.addEventListener('keydown', e => { if (e.key === 'Escape') { e.target.blur(); if (wrDate) wrSetDate(''); } });
  document.getElementById('ws-wr-live-btn').addEventListener('click', () => wrSetDate(''));
})();
_syncWrViewBtns();

// ── Main poll loop ────────────────────────────────────────────────────────────
let lastAircraft = [];

// ── Landed aircraft (from 29 Oct 2026) ───────────────────────────────────────
// After touchdown an aircraft stayed in the list for about 1.5 min: the
// receiver's aircraft list and its ground replies keep it "heard", so the
// server's 30-s timeout starts late (about 95 s after the last position, at
// about 0.6 NM / 385 ft, in 600 landings of Oct 2026).  Its position no longer
// changes, so on the approach (≤ 2 NM, below 1000 ft) the time since its
// position last changed decides: from 15 s it is shown faded as landed
// (ac.landed = seconds: grey square, "landed" label, dimmed strip, grey dot
// on the profile), from 30 s it is not shown.  The age comes from the
// aircraft's own history (server time; the newest last_seen of the list as
// "now").  Display only — the server and the recording of the landings are
// unchanged.  The same rule is in static/js/ils_profile.js (landedFilter, /app).
const WS_LANDED_NM = 2, WS_LANDED_FT = 1000, WS_LANDED_FADE_S = 15, WS_LANDED_GONE_S = 30;
function wsLandedFilter(list) {
  const srvNow = Math.max(0, ...list.map(a => a.last_seen || 0));
  const nowS = Date.now() / 1000;
  return list.filter(a => {
    a.landed = 0;
    const h = a.history;
    if (!(a.in_corridor && a.dist_thr_nm != null && a.dist_thr_nm <= WS_LANDED_NM && a.altitude != null
          && a.altitude < WS_LANDED_FT && Array.isArray(h) && h.length)) return true;
    const last = h[h.length - 1];
    let t = last.ts;                                   // the start of the unchanged tail
    for (let i = h.length - 2; i >= 0 && h[i].altitude === last.altitude && h[i].dist_thr === last.dist_thr; i--) t = h[i].ts;
    const age = srvNow - t;
    if (age >= WS_LANDED_GONE_S) return false;
    if (age >= WS_LANDED_FADE_S) { a.landed = Math.round(age); a.last_seen = nowS - age; }   // the profile greys it
    return true;
  });
}

async function fetchApproachState() {
  try {
    const r = await fetch('/api/windshear/state' + (WS_MAP_NM[wsMapMode] ? `?near=1&nm=${WS_MAP_NM[wsMapMode]}&alt=all` : wsMapMode === 'dep' ? '?near=1' : ''));
    if (!r.ok) return;
    const data     = await r.json();
    wsNear = wsMapMode !== 'ils' && data && Array.isArray(data.near) ? data.near : [];
    // API returns {aircraft, ga_events}; fall back to plain list for compat
    const aircraft = wsLandedFilter(Array.isArray(data) ? data : (data.aircraft || []));
    const gaEvents = Array.isArray(data) ? [] : (data.ga_events  || []);
    wrGaEvents     = gaEvents;
    lastAircraft   = aircraft;

    const corridor = aircraft.filter(ac => ac.in_corridor);

    // ── Wind history: remove data for aircraft no longer tracked ──────────
    const liveIcaos = new Set(aircraft.map(a => a.icao));

    // ── Windrose: save low-altitude wind from aircraft that just left ─────
    // Do this BEFORE deleting wsWindHistory so we can still read the data.
    const nowMs = Date.now();
    for (const icao of prevLiveIcaos) {
      if (!liveIcaos.has(icao)) {
        const hist = wsWindHistory[icao] || [];
        const below2k = hist.filter(o => o.alt_ft <= WINDROSE_ALT_MAX && o.wind_spd != null);
        for (const obs of below2k) {
          recentLandingWinds.push({
            dir: obs.wind_dir,
            spd: obs.wind_spd,
            alt: obs.alt_ft,
            ts:  nowMs,
          });
        }
      }
    }
    prevLiveIcaos = liveIcaos;

    // Prune observations older than the 6-hour hist buffer
    const windroseCutoff = nowMs - WINDROSE_HIST_MAX_AGE_MS;
    while (recentLandingWinds.length > 0 && recentLandingWinds[0].ts < windroseCutoff) {
      recentLandingWinds.shift();
    }

    for (const icao of Object.keys(wsWindHistory)) {
      if (!liveIcaos.has(icao)) {
        delete wsWindHistory[icao];
        delete wsWindHiHistory[icao];
        if (barbSelectedIcao === icao) barbSelectedIcao = null;
      }
    }
    // wsNoneHistory has its own cleanup loop so that:
    // (a) aircraft that were NONE for their entire approach (never got a wsWindHistory
    //     entry) are still pruned when they leave the display, and
    // (b) wsNoneHistory entries survive brief reception gaps that happen to coincide
    //     with the aircraft's transition from NONE to valid state — previously the
    //     shared loop would see the first wsWindHistory entry, find the aircraft
    //     momentarily absent from liveIcaos, and delete wsNoneHistory prematurely.
    // Update last-seen timestamps for all currently tracked aircraft so the
    // stale-timeout cleanup below has accurate timing data.
    for (const icao of liveIcaos) wsNoneHistLastSeen[icao] = nowMs;

    // Prune NONE circle history only after the aircraft has been absent for
    // WS_NONE_HIST_STALE_MS (45 s), matching the server stale-out window.
    // A brief 1-poll absence (GPS-jamming reception gap) no longer wipes the
    // history — circles correctly persist alongside the returning valid barbs.
    for (const icao of Object.keys(wsNoneHistory)) {
      const lastSeen = wsNoneHistLastSeen[icao] || 0;
      if ((nowMs - lastSeen) > WS_NONE_HIST_STALE_MS) {
        delete wsNoneHistory[icao];
        delete wsNoneHistLastSeen[icao];
        // Clear selection if this was a NONE-only aircraft.
        if (barbSelectedIcao === icao) barbSelectedIcao = null;
      }
    }
    for (const icao of Object.keys(wsPreCorridorHistory)) {
      const lastSeen = wsNoneHistLastSeen[icao] || 0;
      if ((nowMs - lastSeen) > WS_NONE_HIST_STALE_MS) {
        delete wsPreCorridorHistory[icao];
      }
    }

    // ── Barbs and NONE markers from the server (from 2026-10-24) ───────────
    // The tracker collects them with the same gates as below for every
    // aircraft, also while no page is open, so a newly opened page shows the
    // whole approach so far.  The local accumulation below is kept only as a
    // fallback for a server without these fields.
    let serverBarbs = false;
    for (const ac of aircraft) {
      if (!Array.isArray(ac.barbs)) continue;
      serverBarbs = true;
      const conv = r => ({ dist_nm: r[0], alt_ft: r[1], wind_spd: r[2], wind_dir: r[3], src: r[4] });
      if (ac.barbs.length)              wsWindHistory[ac.icao]   = ac.barbs.map(conv);
      if ((ac.barbs_hi  || []).length)  wsWindHiHistory[ac.icao] = ac.barbs_hi.map(conv);
      if ((ac.none_hist || []).length)  wsNoneHistory[ac.icao]   =
        ac.none_hist.map(r => ({ dist_nm: r[0], alt_ft: r[1], reason: r[2], ts: r[3] * 1000 }));
      if ((ac.pre_hist  || []).length)  wsPreCorridorHistory[ac.icao] =
        ac.pre_hist.map(r => ({ dist_nm: r[0], alt_ft: r[1], reason: 'qc', ts: r[2] * 1000 }));
    }

    if (!serverBarbs) {
    // ── Pre-corridor NONE history: accumulate for non-corridor aircraft ───
    // Captures positions where meteo_source is NONE but the aircraft is NOT
    // in the ILS corridor — the typical wide localizer intercept turn.
    // Uses dist_nearest_thr_nm (server-computed) for the X-axis position.
    // Only 'qc' reason is accumulated (quality rejection from bank angle = turn)
    // to avoid showing GPS-jamming events outside the corridor.
    // Drawn on the ILS canvas as smaller amber circles when the aircraft
    // is selected, clearly distinct from full-size corridor circles.
    //
    // Time-based fallback: a level-altitude turn barely changes dist_nearest_thr_nm
    // or altitude, so the standard alt/dist gates would store only the first
    // observation for the entire duration of the turn.  The 15-second fallback
    // ensures at least one new circle per 15 s regardless of movement, giving
    // 3–5 circles across a typical 45–60 s localizer intercept.
    for (const ac of aircraft) {
      if (ac.in_corridor) continue;                        // corridor handled by wsNoneHistory
      if (ac.meteo_source !== 'NONE') continue;
      if (ac.none_reason !== 'qc') continue;               // only turn-related NONE
      if (ac.dist_nearest_thr_nm == null) continue;        // need valid X-position
      if (ac.altitude == null) continue;
      if (ac.dist_nearest_thr_nm > PROFILE_MAX_NM) continue; // outside canvas range
      if (!wsPreCorridorHistory[ac.icao]) wsPreCorridorHistory[ac.icao] = [];
      const pcHist = wsPreCorridorHistory[ac.icao];
      const pcLast = pcHist[pcHist.length - 1];
      const pcAltMoved  = !pcLast || Math.abs(pcLast.alt_ft  - ac.altitude)            >= WS_WIND_MIN_ALT_GAP;
      const pcDistMoved = !pcLast || Math.abs(pcLast.dist_nm - ac.dist_nearest_thr_nm) >= WS_WIND_MIN_DIST_GAP;
      const pcTimeMoved = !pcLast || (nowMs - (pcLast.ts || 0)) >= 15_000;
      if (pcAltMoved || pcDistMoved || pcTimeMoved) {
        pcHist.push({ dist_nm: ac.dist_nearest_thr_nm, alt_ft: ac.altitude, reason: 'qc', ts: nowMs });
        if (pcHist.length > WS_WIND_HIST_MAX) pcHist.shift();
      }
    }
    // ── Wind history (Lo): accumulate for corridor aircraft with wind data ─
    for (const ac of corridor) {
      if (ac.dist_thr_nm == null || ac.best_wind_spd == null || ac.best_wind_dir == null) continue;
      if (ac.meteo_source === 'NONE') continue;   // skip stale values from grey aircraft
      if (ac.wind_stale) continue;                // wind from older radar replies — measured higher up
      if (ac.pos_frozen) continue;                // skip GPS-frozen position — barb would stack vertically
      if (!wsWindHistory[ac.icao]) wsWindHistory[ac.icao] = [];
      const hist = wsWindHistory[ac.icao];
      const last = hist[hist.length - 1];
      const altMoved  = !last || Math.abs(last.alt_ft  - ac.altitude)     >= WS_WIND_MIN_ALT_GAP;
      const distMoved = !last || Math.abs(last.dist_nm - ac.dist_thr_nm)  >= WS_WIND_MIN_DIST_GAP;
      if (altMoved || distMoved) {
        hist.push({
          dist_nm:  ac.dist_thr_nm,
          alt_ft:   ac.altitude,
          wind_spd: ac.best_wind_spd,
          wind_dir: ac.best_wind_dir,
          src:      ac.meteo_source,  // quality tag — used for per-barb colouring
        });
        if (hist.length > WS_WIND_HIST_MAX) hist.shift();
      }
    }

    // ── Wind history (Hi): parallel high-resolution buffer — display only ──
    // Tighter thresholds (150 ft / 0.2 NM), larger cap (100 obs).
    // Never read by any detection algorithm — safe to accumulate independently.
    for (const ac of corridor) {
      if (ac.dist_thr_nm == null || ac.best_wind_spd == null || ac.best_wind_dir == null) continue;
      if (ac.meteo_source === 'NONE') continue;   // skip stale values from grey aircraft
      if (ac.wind_stale) continue;                // wind from older radar replies — measured higher up
      if (ac.pos_frozen) continue;                // skip GPS-frozen position — barb would stack vertically
      if (!wsWindHiHistory[ac.icao]) wsWindHiHistory[ac.icao] = [];
      const hiHist = wsWindHiHistory[ac.icao];
      const hiLast = hiHist[hiHist.length - 1];
      const hiAltMoved  = !hiLast || Math.abs(hiLast.alt_ft  - ac.altitude)    >= WS_WIND_HI_MIN_ALT_GAP;
      const hiDistMoved = !hiLast || Math.abs(hiLast.dist_nm - ac.dist_thr_nm) >= WS_WIND_HI_MIN_DIST_GAP;
      if (hiAltMoved || hiDistMoved) {
        hiHist.push({
          dist_nm:  ac.dist_thr_nm,
          alt_ft:   ac.altitude,
          wind_spd: ac.best_wind_spd,
          wind_dir: ac.best_wind_dir,
          src:      ac.meteo_source,  // quality tag — used for per-barb colouring
        });
        if (hiHist.length > WS_WIND_HI_HIST_MAX) hiHist.shift();
      }
    }

    // ── Position history (NONE): track corridor aircraft whose wind computation
    //    has failed (meteo_source === 'NONE') so their positions can be drawn as
    //    grey open circles on the ILS profile.  Useful for detecting GPS-jamming
    //    periods: a hollow-circle trail shows the aircraft was receiving position
    //    data normally even while wind decoding was suspended.
    //
    //    Time-based fallback: same rationale as wsPreCorridorHistory above —
    //    a level-altitude turn within the corridor (e.g. late ILS capture)
    //    barely moves along-track or altitude, so only the first observation
    //    would be stored without the 15-second time gate.
    for (const ac of corridor) {
      if (ac.meteo_source !== 'NONE') continue;
      if (ac.dist_thr_nm == null || ac.altitude == null) continue;
      if (!wsNoneHistory[ac.icao]) wsNoneHistory[ac.icao] = [];
      const noneHist = wsNoneHistory[ac.icao];
      const noneLast = noneHist[noneHist.length - 1];
      const noneAltMoved  = !noneLast || Math.abs(noneLast.alt_ft  - ac.altitude)    >= WS_WIND_MIN_ALT_GAP;
      const noneDistMoved = !noneLast || Math.abs(noneLast.dist_nm - ac.dist_thr_nm) >= WS_WIND_MIN_DIST_GAP;
      const noneTimeMoved = !noneLast || (nowMs - (noneLast.ts || 0)) >= 15_000;
      if (noneAltMoved || noneDistMoved || noneTimeMoved) {
        noneHist.push({
          dist_nm: ac.dist_thr_nm,
          alt_ft:  ac.altitude,
          reason:  ac.none_reason || 'qc',   // 'qc' | 'freeze' | 'gap'
          ts:      nowMs,
        });
        if (noneHist.length > WS_WIND_HIST_MAX) noneHist.shift();
      }
    }
    }   // end of the local fallback accumulation

    // Windshear alerts of the server's detection (collector/shear.py)
    lastShearEvents = Array.isArray(data) ? [] : (data.ws_events || []).map(mapWsEvent);
    wsServerLog     = Array.isArray(data) ? [] : (data.ws_log || []);
    renderEngineStatus(Array.isArray(data) ? null : data.ws_engine);

    // Auto-barb: update selection before rendering so strips + canvas are in sync
    runAutoBarbSelection(corridor, aircraft);

    renderStrips(aircraft, lastShearEvents);
    updateMapMarkers(wsMapAircraft());
    drawIlsProfile(corridor, lastShearEvents);
    updateAlertBanner(lastShearEvents);
    updateSqkAlarm(aircraft);
    addGaToWsLog(gaEvents);
    renderWsLog();
    drawWindrose();

    // Summary: count corridor aircraft per runway
    const rwyCounts = {};
    corridor.forEach(ac => {
      if (ac.approach_runway) rwyCounts[ac.approach_runway] = (rwyCounts[ac.approach_runway] || 0) + 1;
    });
    const rwySummary = Object.entries(rwyCounts)
      .map(([rwy, c]) => `${c}×${rwy}`)
      .join('  ');
    const nCorridor = corridor.length;
    const nTotal    = aircraft.length;

    document.getElementById('ws-ac-summary').textContent =
      nCorridor === 0 ? 'No aircraft inside ILS corridor'
                      : `${nCorridor} on ILS${rwySummary ? '  ·  ' + rwySummary : ''}${nTotal > nCorridor ? `  (${nTotal - nCorridor} other)` : ''}`;
    const nDepMap = wsNear.filter(a => a.dep).length;
    const mcEl = document.getElementById('ws-map-count');
    mcEl.textContent =
      wsMapMode === 'ils' ? `${nCorridor} ILS corridor`
        : wsMapMode === 'dep' ? `${nCorridor} on ILS  ·  ${nDepMap} departing`
        : `${nCorridor + wsNear.length} within ${WS_MAP_NM[wsMapMode] || 30} NM  ·  ${nCorridor} on ILS`;
    mcEl.title = mcEl.textContent;       // the whole text when it is cut short on a narrow window (CSS)

  } catch (e) {
    console.warn('Windshear state fetch error:', e);
  }
}

// Runway selector triggers profile redraw + strip filter
document.getElementById('ws-ils-rwy').addEventListener('change', () => {
  drawIlsProfile(lastAircraft.filter(ac => ac.in_corridor), lastShearEvents);
  renderStrips(lastAircraft, lastShearEvents);
});

// ── Auto-barb selection ───────────────────────────────────────────────────────
/**
 * Called on every poll when barbAutoActive is true.
 *
 * Holds the current target as long as it is still alive in the corridor.
 * When the target goes stale (pruned by the server), picks the new lowest
 * aircraft (smallest dist_thr_nm).  Assigns barbSelectedIcao so the
 * existing barb-draw path works without any other changes.
 *
 * allAircraft (optional) — the full tracked aircraft list (corridor + non-corridor).
 * Used to keep the current target alive when it briefly exits the corridor
 * geometry (e.g. wide localizer intercept turn) without switching to another
 * aircraft prematurely.
 */
function runAutoBarbSelection(corridor, allAircraft = []) {
  if (!barbLayerActive || !barbAutoActive) return;

  // Keep existing target if it is still inside the corridor.
  // (a landed aircraft — faded, from 29 Oct 2026 — is left for the next one)
  if (barbAutoTarget && corridor.some(ac => ac.icao === barbAutoTarget && !ac.landed)) {
    barbSelectedIcao = barbAutoTarget;
    return;
  }

  // Keep existing target if it is still tracked AND not climbing away
  // (brief corridor gap — e.g. wide localizer intercept that momentarily
  // crosses the corridor boundary while transitioning from NONE to valid
  // meteo data).  The vert_rate guard (<+400 fpm) prevents a departing or
  // go-around aircraft from being held as the target after it leaves the
  // corridor on a climb-out; those will have strongly positive vert_rate
  // and fall through so the selection switches to the next corridor aircraft.
  if (barbAutoTarget && allAircraft.some(
        ac => ac.icao === barbAutoTarget && !ac.landed && (ac.vert_rate ?? 0) < 400)) {
    barbSelectedIcao = barbAutoTarget;
    return;
  }

  // Target truly gone (pruned by server) — pick lowest corridor aircraft.
  const candidates = corridor.filter(ac => ac.dist_thr_nm != null && !ac.landed);
  if (candidates.length === 0) {
    barbAutoTarget   = null;
    barbSelectedIcao = null;
    return;
  }
  candidates.sort((a, b) => a.dist_thr_nm - b.dist_thr_nm);
  barbAutoTarget   = candidates[0].icao;
  barbSelectedIcao = barbAutoTarget;
}

// ── Wind barb toggle ──────────────────────────────────────────────────────────────
document.getElementById('ws-barb-btn').addEventListener('click', () => {
  barbLayerActive = !barbLayerActive;
  document.getElementById('ws-barb-btn').classList.toggle('active', barbLayerActive);
  if (!barbLayerActive) {
    // Turning barbs off — also cancel auto mode, HW/XW annotation and Hi-res mode
    barbSelectedIcao = null;
    barbAutoActive   = false;
    barbAutoTarget   = null;
    barbHwMode       = 'off';
    barbHiResActive  = false;
    barbDclActive    = false;
    document.getElementById('ws-barb-auto-btn').classList.remove('active');
    const _hwBtn = document.getElementById('ws-barb-hw-btn');
    _hwBtn.classList.remove('active', 'ws-hw-xw-mode');
    _hwBtn.textContent = 'HW';
    _hwBtn.classList.add('ws-barb-hw-off');
    document.getElementById('ws-barb-hi-btn').classList.remove('active');
    document.getElementById('ws-barb-hi-btn').classList.add('ws-barb-hi-off');
    document.getElementById('ws-barb-dcl-btn').classList.remove('active');
    document.getElementById('ws-barb-dcl-btn').classList.add('ws-barb-dcl-off');
    // Val keeps its remembered state — just greyed out while barbs are off
    document.getElementById('ws-barb-val-btn').classList.add('ws-barb-val-off');
  } else {
    document.getElementById('ws-barb-hw-btn').classList.remove('ws-barb-hw-off');
    document.getElementById('ws-barb-hi-btn').classList.remove('ws-barb-hi-off');
    document.getElementById('ws-barb-val-btn').classList.remove('ws-barb-val-off');
    // Dcl stays greyed until HW/XW mode is active (and Val is on)
  }
  saveBarbPrefs();
  drawIlsProfile(lastAircraft.filter(ac => ac.in_corridor), lastShearEvents);
  renderStrips(lastAircraft, lastShearEvents);
});

// ── HW/XW component annotation — cycling toggle ──────────────────────────────
// Cycles: off → HW (headwind/tailwind) → XW (crosswind) → off.
// Button label and colour update to reflect the active mode.
// Dcl becomes available as soon as any component mode is active.
document.getElementById('ws-barb-hw-btn').addEventListener('click', () => {
  if (!barbLayerActive) return;   // button is visually disabled when barbs are off
  // Advance cycle
  if      (barbHwMode === 'off') barbHwMode = 'hw';
  else if (barbHwMode === 'hw')  barbHwMode = 'xw';
  else                           barbHwMode = 'off';

  const btn = document.getElementById('ws-barb-hw-btn');
  btn.textContent = barbHwMode === 'xw' ? 'XW' : 'HW';
  btn.classList.toggle('active',        barbHwMode !== 'off');
  btn.classList.toggle('ws-hw-xw-mode', barbHwMode === 'xw');   // orange tint for XW

  // Dcl available when any component mode is active
  if (barbHwMode === 'off') barbDclActive = false;
  updateDclButton();
  saveBarbPrefs();
  drawIlsProfile(lastAircraft.filter(ac => ac.in_corridor), lastShearEvents);
});

// ── Dcl (declutter) label placement toggle ────────────────────────────────────
// Splits component value and raw wind labels to opposite sides of each barb.
// Works for both HW and XW modes. Only active when a component mode is on.
document.getElementById('ws-barb-dcl-btn').addEventListener('click', () => {
  if (!barbLayerActive || barbHwMode === 'off' || !barbValActive) return;
  barbDclActive = !barbDclActive;
  document.getElementById('ws-barb-dcl-btn').classList.toggle('active', barbDclActive);
  saveBarbPrefs();
  drawIlsProfile(lastAircraft.filter(ac => ac.in_corridor), lastShearEvents);
});

// Dcl is only meaningful when a component mode is on AND value labels are shown
// (with values off there is only one label per barb — nothing to split).
function updateDclButton() {
  const dclBtn = document.getElementById('ws-barb-dcl-btn');
  const avail  = barbLayerActive && barbHwMode !== 'off' && barbValActive;
  dclBtn.classList.toggle('ws-barb-dcl-off', !avail);
  dclBtn.classList.toggle('active', avail && barbDclActive);
}

// ── Val (value labels) toggle ────────────────────────────────────────────────
// Shows or hides the dir/spd labels next to each barb. With HW/XW active and
// Val off, only the component value is drawn. Persisted to localStorage.
document.getElementById('ws-barb-val-btn').addEventListener('click', () => {
  if (!barbLayerActive) return;   // button is visually disabled when barbs are off
  barbValActive = !barbValActive;
  localStorage.setItem('ms_ws_barb_val', barbValActive);
  document.getElementById('ws-barb-val-btn').classList.toggle('active', barbValActive);
  updateDclButton();
  drawIlsProfile(lastAircraft.filter(ac => ac.in_corridor), lastShearEvents);
});
// Restore saved Val state on page load (greyed until Barbs is switched on)
document.getElementById('ws-barb-val-btn').classList.toggle('active', barbValActive);

// ── Trail toggle ─────────────────────────────────────────────────────────────
// Shows or hides the position history trail on the ILS glideslope canvas.
// State is persisted to localStorage so the preference survives page reloads.
document.getElementById('ws-trk-btn').addEventListener('click', () => {
  trkActive = !trkActive;
  localStorage.setItem('ms_ws_trk', trkActive);
  document.getElementById('ws-trk-btn').classList.toggle('active', trkActive);
  drawIlsProfile(lastAircraft.filter(ac => ac.in_corridor), lastShearEvents);
});

// Restore saved trail state on page load
document.getElementById('ws-trk-btn').classList.toggle('active', trkActive);

// ── ILS profile zoom toggle ───────────────────────────────────────────────────
// Halves the horizontal range from 15 NM to 7.5 NM, giving roughly double
// the horizontal pixel density for wind barbs — useful with Hi-res mode active.
document.getElementById('ws-zoom-btn').addEventListener('click', () => {
  profileZoomActive = !profileZoomActive;
  document.getElementById('ws-zoom-btn').classList.toggle('active', profileZoomActive);
  drawIlsProfile(lastAircraft.filter(ac => ac.in_corridor), lastShearEvents);
});

// ── Hi-resolution barb mode toggle ───────────────────────────────────────────
// Switches the canvas from the Lo buffer (wsWindHistory, 400 ft / 0.5 NM / 40 obs)
// to the Hi buffer (wsWindHiHistory, 150 ft / 0.2 NM / 100 obs).
// The Hi buffer is accumulated every poll regardless of this toggle — switching
// modes shows the denser data that has already built up since page load.
document.getElementById('ws-barb-hi-btn').addEventListener('click', () => {
  if (!barbLayerActive) return;   // button is visually disabled when barbs are off
  barbHiResActive = !barbHiResActive;
  document.getElementById('ws-barb-hi-btn').classList.toggle('active', barbHiResActive);
  saveBarbPrefs();
  drawIlsProfile(lastAircraft.filter(ac => ac.in_corridor), lastShearEvents);
});

// Auto segment click: if barbs are off, turn them on then enable auto;
// if barbs are already on, simply toggle auto.
document.getElementById('ws-barb-auto-btn').addEventListener('click', () => {
  if (!barbLayerActive) {
    barbLayerActive = true;
    document.getElementById('ws-barb-btn').classList.add('active');
    // Enabling barbs via Auto must also un-grey the dependent segments
    document.getElementById('ws-barb-hw-btn').classList.remove('ws-barb-hw-off');
    document.getElementById('ws-barb-hi-btn').classList.remove('ws-barb-hi-off');
    document.getElementById('ws-barb-val-btn').classList.remove('ws-barb-val-off');
  }
  barbAutoActive = !barbAutoActive;
  document.getElementById('ws-barb-auto-btn').classList.toggle('active', barbAutoActive);
  if (!barbAutoActive) {
    barbAutoTarget = null;
    // Leave barbSelectedIcao as-is so the last barb stays visible after turning off auto
  } else {
    // Run a selection immediately so barbs appear without waiting for the next poll
    runAutoBarbSelection(lastAircraft.filter(ac => ac.in_corridor), lastAircraft);
  }
  saveBarbPrefs();
  drawIlsProfile(lastAircraft.filter(ac => ac.in_corridor), lastShearEvents);
  renderStrips(lastAircraft, lastShearEvents);
});

// ── Strip click — select aircraft for barb display ────────────────────────────────────────────
// Event delegation on the scroll container so clicks work after each re-render.
document.getElementById('ws-strips').addEventListener('click', e => {
  const strip = e.target.closest('[data-icao]');
  if (!strip) return;
  wsSelectAircraft(strip.dataset.icao);
});
// A click on an aircraft's square on the map does the same as a click on its strip (from
// 18 Dec 2026): only for the aircraft that have a strip — those on an approach.
function wsSelectFromMap(icao) {
  if (!lastAircraft.some(a => a.icao === icao && a.in_corridor)) return;
  wsSelectAircraft(icao);
  const st = document.querySelector(`#ws-strips [data-icao="${icao}"]`);
  if (st && st.scrollIntoView) st.scrollIntoView({ block: 'nearest' });
}
function wsSelectAircraft(icao) {
  if (!barbLayerActive || !icao) return;

  // Manual selection cancels auto mode so the chosen aircraft stays pinned
  if (barbAutoActive) {
    barbAutoActive = false;
    barbAutoTarget = null;
    document.getElementById('ws-barb-auto-btn').classList.remove('active');
    saveBarbPrefs();
  }

  // Toggle: clicking the same strip again deselects
  barbSelectedIcao = (barbSelectedIcao === icao) ? null : icao;
  drawIlsProfile(lastAircraft.filter(ac => ac.in_corridor), lastShearEvents);
  renderStrips(lastAircraft, lastShearEvents);
  wsSelExtSync();                       // (the extended label of the clicked aircraft: off from 2026-12-18, WS_SEL_EXT)
}


// ── Barb settings remembered per browser (from 27 Oct 2026) ──────────────────
// Barbs / Hi / Auto / HW-XW / Dcl are saved whenever they change; on the first
// visit (nothing saved) the profile opens with Barbs, Hi, Auto and HW on.
const BARB_PREFS_KEY = 'ms_ws_barb_prefs';
const BARB_PREFS_DEFAULT = { on: true, hi: true, auto: true, hw: 'hw', dcl: false };
function saveBarbPrefs() {
  try {
    localStorage.setItem(BARB_PREFS_KEY, JSON.stringify({
      on: barbLayerActive, hi: barbHiResActive, auto: barbAutoActive,
      hw: barbHwMode, dcl: barbDclActive }));
  } catch (_) {}
}
function loadBarbPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(BARB_PREFS_KEY) || 'null');
    if (p && typeof p === 'object') return { ...BARB_PREFS_DEFAULT, ...p };
  } catch (_) {}
  return { ...BARB_PREFS_DEFAULT };
}
/** Buttons of the barb row from the state variables. */
function applyBarbButtons() {
  const on = barbLayerActive, el = id => document.getElementById(id);
  el('ws-barb-btn').classList.toggle('active', on);
  el('ws-barb-auto-btn').classList.toggle('active', on && barbAutoActive);
  el('ws-barb-hi-btn').classList.toggle('active', on && barbHiResActive);
  el('ws-barb-hi-btn').classList.toggle('ws-barb-hi-off', !on);
  const hw = el('ws-barb-hw-btn');
  hw.textContent = barbHwMode === 'xw' ? 'XW' : 'HW';
  hw.classList.toggle('active', on && barbHwMode !== 'off');
  hw.classList.toggle('ws-hw-xw-mode', on && barbHwMode === 'xw');
  hw.classList.toggle('ws-barb-hw-off', !on);
  el('ws-barb-val-btn').classList.toggle('ws-barb-val-off', !on);
  el('ws-barb-val-btn').classList.toggle('active', barbValActive);
  updateDclButton();
}
(function restoreBarbPrefs() {
  const p = loadBarbPrefs();
  barbLayerActive = !!p.on;
  barbHiResActive = barbLayerActive && !!p.hi;
  barbAutoActive  = barbLayerActive && !!p.auto;
  barbHwMode      = barbLayerActive && ['hw', 'xw'].includes(p.hw) ? p.hw : 'off';
  barbDclActive   = barbHwMode !== 'off' && !!p.dcl;
  applyBarbButtons();     // the auto selection runs with the first poll
})();

// ── Approach History panel ────────────────────────────────────────────────────
// Open or closed as last left (remembered per browser); open on the first visit (from 27 Oct 2026).
let approachHistoryEnabled = (() => {
  try { return localStorage.getItem('ms_ws_aphist_open') !== 'false'; } catch (_) { return true; }
})();
let approachHistoryMode    = 'hw';    // 'wind' | 'hw' | 'xw' | 'hwxw' | 'cond' | 'ws' | 'edr'
// EDR view filter (from 2026-10-29): show only flights with an average EDR ≥ this (0 = all)
let aphEdrMin              = (() => { try { const v = parseFloat(localStorage.getItem('ms_ws_aphist_edrmin'));
                                            return v === 0.1 || v === 0.2 ? v : 0; } catch (_) { return 0; } })();
let aphHistHiMode          = false;   // false = Lo (7 bands), true = Hi (15 bands)
// Landings or departures (from 27 Oct 2026; remembered per browser)
// … or the stored METARs and pilot reports (kind 'rep', from 2026-10-29)
let aphKind                = (() => { try { const k = localStorage.getItem('ms_ws_aphist_kind');
                                            return k === 'dep' || k === 'rep' ? k : 'arr'; }
                                      catch (_) { return 'arr'; } })();
// Reports filter: 'all' · 'ws' (METARs with a windshear group, pilot reports near
// the airport) · 'arch' (the same over the whole archive)
let aphRepFilter           = (() => { try { const v = localStorage.getItem('ms_ws_aphist_rep');
                                            return v === 'ws' || v === 'arch' ? v : 'all'; }
                                      catch (_) { return 'all'; } })();
let aphHistWindow          = 3 * 3600; // active time window in seconds (default 3 h)
let aphHistDateMode        = false;   // true when a specific date is selected
let aphHistDate            = '';      // YYYY-MM-DD selected by the user

// Lo: every 500 ft from 1000–3000;  Hi: every 200 ft from 200–3000
const APHIST_BANDS_LO = [600, 800, 1000, 1400, 1800, 2200, 2600, 3000];
const APHIST_BANDS_HI = [
   600,  800, 1000,
  1200, 1400, 1600, 1800, 2000,
  2200, 2400, 2600, 2800, 3000,
];

/** Return the active band list based on Hi/Lo mode. */
function aphBands() { return aphHistHiMode ? APHIST_BANDS_HI : APHIST_BANDS_LO; }

/** Total column count: 5 fixed cols (UTC/CS/Reg/Type/Rwy) + band cols
 *  (or the 9 approach-conditions columns in 'cond' mode, 7 windshear-report
 *  columns in 'ws' mode). */
function aphColspan() {
  if (aphKind === 'rep') return 3;
  return 5 + (approachHistoryMode === 'cond' ? 9 : approachHistoryMode === 'ws' ? 7 : approachHistoryMode === 'edr' ? 7 : aphBands().length);
}
/** Views with their own fixed column set (no Lo / Hi bands). */
const aphFixedMode = () => approachHistoryMode === 'cond' || approachHistoryMode === 'ws' || approachHistoryMode === 'edr';

/** Rebuild the <thead> row to match the current Lo/Hi band selection. */
function renderApproachHistoryHeader() {
  const thead = document.getElementById('ws-aphist-thead');
  if (!thead) return;
  if (aphKind === 'rep') {
    thead.innerHTML = `<tr><th class="ws-aphist-th">UTC</th>
      <th class="ws-aphist-th" title="METAR (AUTO = automatic, no windshear groups) · ARS special air-report · WXREP pilot report below the ARS criteria · SIGMET">Kind</th>
      <th class="ws-aphist-th ws-rep-th" title="The message as published; the windshear group of a METAR and the phenomena of a pilot report highlighted">Message</th></tr>`;
    return;
  }
  const bandThs = approachHistoryMode === 'cond'
    ? [
        ['Index', 'Approach-conditions index 0–10 (provisional) and level'],
        ['Hi',    'Segment index 3000–1000 ft MSL'],
        ['Lo',    'Segment index 1000–200 ft MSL'],
        ['Bank°', 'Bank-angle fluctuation (°), hi / lo segment'],
        ['IAS',   'IAS fluctuation (kt), hi / lo segment'],
        ['VS',    'Vertical-rate fluctuation (ft/min), hi / lo segment'],
        ['Crab°', 'Crab-angle (crosswind) variation (°), hi / lo segment'],
        ['Crab',  'Mean crab angle (°): + nose right of track = wind from the right'],
        ['METAR', 'METAR surface wind at landing time'],
      ].map(([t, tip]) => `<th class="ws-aphist-th" title="${tip}">${t}</th>`).join('')
    : approachHistoryMode === 'ws'
    ? [
        ['Level', 'Windshear report of the landing: ADV advisory ≥ 10 kt · WSA windshear alert ≥ 15 kt · MBA microburst alert ≥ 30 kt loss (1-km equivalent, below 1600 ft or within 5 NM)'],
        ['Loss',  'Strongest headwind loss along the path: kt over km (hover for the 1-km equivalent and heights)'],
        ['Gain',  'Strongest headwind gain along the path: kt over km'],
        ['F 1km', 'Horizontal F-factor over 1 km (headwind loss rate / g; the downdraft part cannot be seen)'],
        ['Band Δ','Largest change of the headwind in a 200-ft band (400–1800 ft) against all landings and departures of the previous 45 min (their wind vectors, any runway)'],
        ['Low',   'Lowest height (ft MSL) the receiver followed the aircraft'],
        ['n',     'Headwind values used and their noise (kt) — from 31 Oct 2026 (detection v8) the BDS 5,0 and BDS 6,0 replies against the ADS-B ground speed; before, and for a flight without ADS-B ground speed, the BDS 5,0 replies (v7)'],
      ].map(([t, tip]) => `<th class="ws-aphist-th" title="${tip}">${t}</th>`).join('')
    : approachHistoryMode === 'edr'
    ? [
        ['EDR',   'Turbulence of the flight: EDR (eddy dissipation rate ε^⅓, m^⅔ s⁻¹) averaged over its straight 2-km pieces 200–3000 ft above the threshold (departures from 29 Oct 2026: 200–5000 ft), from the headwind TAS − GS of its Mode S replies (research). Colour: the ICAO Annex 3 classes of a medium aircraft — smooth < 0.10 ≤ light < 0.20 ≤ moderate < 0.45 ≤ severe'],
        ['Lo',    'EDR 200–1000 ft above the threshold'],
        ['Hi',    'EDR 1000–3000 ft above the threshold (departures from 29 Oct 2026: 1000–5000 ft)'],
        ['Peak',  'EDR of the roughest 2-km piece'],
        ['n',     'Straight 2-km pieces used (turns are left out)'],
        ['ACI',   'Approach conditions index 0–10 of the landing, for comparison'],
        ['METAR', 'METAR surface wind at the time'],
      ].map(([t, tip]) => `<th class="ws-aphist-th" title="${tip}">${t}</th>`).join('')
    : aphBands()
    .map(b => `<th class="ws-aphist-th">${b}</th>`)
    .join('');
  thead.innerHTML = `<tr>
    <th class="ws-aphist-th">UTC</th>
    <th class="ws-aphist-th">Callsign</th>
    <th class="ws-aphist-th">Reg</th>
    <th class="ws-aphist-th">Type</th>
    <th class="ws-aphist-th">Rwy</th>
    ${bandThs}
  </tr>`;
}

// Build header on load
renderApproachHistoryHeader();

document.getElementById('ws-aphist-btn').addEventListener('click', () => {
  approachHistoryEnabled = !approachHistoryEnabled;
  try { localStorage.setItem('ms_ws_aphist_open', String(approachHistoryEnabled)); } catch (_) {}
  document.getElementById('ws-aphist-btn').classList.toggle('active', approachHistoryEnabled);
  document.getElementById('ws-aphist-panel').classList.toggle('ws-aphist-hidden', !approachHistoryEnabled);
  if (approachHistoryEnabled) fetchApproachHistory();
  if (windroseEnabled) drawWindrose();       // the full-width chart ends right of the open history (from 2026-12-29)
});
// … and follows the history's width (its table filling, « / », Lo / Hi, the reports list)
if (window.ResizeObserver) {
  let aphW = -1, aphRaf = 0;
  new ResizeObserver(() => {
    const el = document.getElementById('ws-aphist-panel'), w = el ? el.offsetWidth : 0;
    if (w === aphW) return;
    aphW = w;
    if (aphRaf) return;
    aphRaf = requestAnimationFrame(() => { aphRaf = 0; if (windroseEnabled && wrIsChart() && !wrHalf) drawWindrose(); });
  }).observe(document.getElementById('ws-aphist-panel'));
}
// Restore the panel on page load
document.getElementById('ws-aphist-btn').classList.toggle('active', approachHistoryEnabled);
document.getElementById('ws-aphist-panel').classList.toggle('ws-aphist-hidden', !approachHistoryEnabled);

// Landings / Departures (from 27 Oct 2026): the departures with their band winds
// and windshear report — band comparison, and the trial ramps along the climb
function _syncAphKindBtns() {
  document.querySelectorAll('.ws-aphist-kind-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.kind === aphKind));
  // Reports: their own filter instead of the column mode and Lo / Hi
  const rep = aphKind === 'rep';
  const modeSel = document.getElementById('ws-aphist-mode-sel');
  const repSel  = document.getElementById('ws-aphist-rep-sel');
  const hiBtn   = document.getElementById('ws-aphist-hi-btn');
  if (modeSel) modeSel.style.display = rep ? 'none' : '';
  const edrSel = document.getElementById('ws-aphist-edr-sel');
  if (edrSel) { edrSel.style.display = !rep && approachHistoryMode === 'edr' ? '' : 'none'; edrSel.value = String(aphEdrMin); }
  if (repSel)  { repSel.style.display = rep ? '' : 'none'; repSel.value = aphRepFilter; }
  if (hiBtn)   { hiBtn.style.display = rep ? 'none' : ''; hiBtn.disabled = aphFixedMode(); }
  const title = document.querySelector('.ws-aphist-title');
  if (title) title.textContent = rep ? 'METAR & pilot reports' : 'Approach History';
  const inp = document.getElementById('ws-aphist-reg-filter');
  if (inp) inp.title = rep
    ? 'Search the message text, e.g. WS, R22L, TURB, WXREP or a callsign (case and spaces ignored). Esc clears.'
    : 'Search the callsign, registration, aircraft type or ICAO address anywhere, e.g. FIN7, OH-LX or AT75 (case and hyphen ignored). Esc clears.';
  const panel = document.getElementById('ws-aphist-panel');
  panel.classList.toggle('ws-aphist-hi', !rep && (aphHistHiMode || aphFixedMode()));
  panel.classList.toggle('ws-aphist-rep', rep);
  renderApproachHistoryHeader();
}
document.querySelectorAll('.ws-aphist-kind-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (aphKind === btn.dataset.kind) return;
    aphKind = btn.dataset.kind;
    try { localStorage.setItem('ms_ws_aphist_kind', aphKind); } catch (_) {}
    _syncAphKindBtns();
    _aphLastEntries = null;
    _aphRepFetched  = 0;
    const tbody = document.getElementById('ws-aphist-table-body');
    if (tbody) tbody.innerHTML = `<tr><td colspan="${aphColspan()}" class="ws-aphist-empty">Loading…</td></tr>`;
    if (approachHistoryEnabled) fetchApproachHistory();
  });
});
_syncAphKindBtns();
// Minimize (from 2026-11-01; ms_ws_aphist_min): only time, callsign, registration, type
// and runway in a narrow panel (style.css .ws-aphist-min) — for the Reports list no change
(function () {
  const btn = document.getElementById('ws-aphist-min-btn'), panel = document.getElementById('ws-aphist-panel');
  if (!btn || !panel) return;
  let on = false;
  try { on = localStorage.getItem('ms_ws_aphist_min') === '1'; } catch (_) {}
  // an icon instead of a word (2026-11-01): « narrows the panel, » widens it again
  const show = () => {
    btn.classList.toggle('active', on); panel.classList.toggle('ws-aphist-min', on);
    btn.innerHTML = on ? '&raquo;' : '&laquo;';
    btn.title = on ? 'Full table: all the columns of the chosen view again. Remembered in the browser.'
                   : 'Minimize: only the time, callsign, registration, type and runway of each landing (or departure) in a narrow panel — more room for the map, e.g. beside a full-size boundary-layer chart. Remembered in the browser.';
    btn.setAttribute('aria-label', on ? 'Show the full Approach History' : 'Minimize the Approach History');
  };
  show();
  btn.addEventListener('click', () => {
    on = !on;
    try { localStorage.setItem('ms_ws_aphist_min', on ? '1' : '0'); } catch (_) {}
    show();
  });
})();
document.getElementById('ws-aphist-rep-sel').addEventListener('change', e => {
  aphRepFilter = e.target.value;
  try { localStorage.setItem('ms_ws_aphist_rep', aphRepFilter); } catch (_) {}
  _aphRepFetched = 0;
  if (approachHistoryEnabled) fetchApproachHistory();
});

document.getElementById('ws-aphist-mode-sel').addEventListener('change', e => {
  approachHistoryMode = e.target.value;
  // Lo/Hi only selects wind-band columns — not used by the Cond view
  const hiBtn = document.getElementById('ws-aphist-hi-btn');
  if (hiBtn) hiBtn.disabled = aphFixedMode();
  // Cond / WS views have their own fixed column set — let the panel size to it (as Hi does)
  document.getElementById('ws-aphist-panel')
    .classList.toggle('ws-aphist-hi', aphHistHiMode || aphFixedMode());
  const edrSel = document.getElementById('ws-aphist-edr-sel');
  if (edrSel) edrSel.style.display = approachHistoryMode === 'edr' ? '' : 'none';
  renderApproachHistoryHeader();
  if (approachHistoryEnabled) fetchApproachHistory();
});
document.getElementById('ws-aphist-edr-sel').addEventListener('change', e => {
  aphEdrMin = parseFloat(e.target.value) || 0;
  try { localStorage.setItem('ms_ws_aphist_edrmin', String(aphEdrMin)); } catch (_) {}
  if (_aphLastEntries) renderApproachHistory(_aphLastEntries);
});

document.getElementById('ws-aphist-hi-btn').addEventListener('click', () => {
  aphHistHiMode = !aphHistHiMode;
  const btn   = document.getElementById('ws-aphist-hi-btn');
  const panel = document.getElementById('ws-aphist-panel');
  btn.textContent = aphHistHiMode ? 'Hi' : 'Lo';
  btn.classList.toggle('active', aphHistHiMode);
  panel.classList.toggle('ws-aphist-hi', aphHistHiMode || aphFixedMode());
  renderApproachHistoryHeader();
  if (approachHistoryEnabled) fetchApproachHistory();
});

// Time window selector — delegate clicks on the timerow div
document.querySelector('.ws-aphist-timerow').addEventListener('click', e => {
  const btn = e.target.closest('.ws-aphist-time-btn');
  if (!btn) return;
  aphHistWindow = parseInt(btn.dataset.window, 10);
  // Exit date mode when a time-window button is clicked
  aphHistDateMode = false;
  aphHistDate     = '';
  document.getElementById('ws-aphist-date').value        = '';
  document.getElementById('ws-aphist-date-picker').value = '';
  _aphHistSyncDateModeUI();
  // Update active highlight
  document.querySelectorAll('.ws-aphist-time-btn').forEach(b =>
    b.classList.toggle('ws-aphist-time-active', b === btn)
  );
  if (approachHistoryEnabled) fetchApproachHistory();
});

/** Sync dimmed / active state of time buttons and Live button to current mode. */
function _aphHistSyncDateModeUI() {
  const inDate = aphHistDateMode;
  document.querySelectorAll('.ws-aphist-time-btn').forEach(b =>
    b.classList.toggle('ws-aphist-time-dimmed', inDate)
  );
  document.getElementById('ws-aphist-live-btn').classList.toggle('ws-aphist-live-active', !inDate);
}

// Calendar button — opens the hidden native date picker
document.getElementById('ws-aphist-cal-btn').addEventListener('click', () => {
  try { document.getElementById('ws-aphist-date-picker').showPicker(); } catch (_) {}
});

// Hidden date picker — when user picks a date via calendar, fill the text field
document.getElementById('ws-aphist-date-picker').addEventListener('change', e => {
  const val = e.target.value; // YYYY-MM-DD
  if (!val) return;
  const [yyyy, mm, dd] = val.split('-');
  document.getElementById('ws-aphist-date').value = `${dd}.${mm}.${yyyy}`;
  aphHistDate     = val;
  aphHistDateMode = true;
  document.querySelectorAll('.ws-aphist-time-btn').forEach(b =>
    b.classList.remove('ws-aphist-time-active')
  );
  _aphHistSyncDateModeUI();
  if (approachHistoryEnabled) fetchApproachHistory();
});

// Date text input — dd.mm.yyyy text mask; auto-queries when a full valid date is typed
document.getElementById('ws-aphist-date').addEventListener('input', e => {
  // Strip everything that isn't a digit, keep up to 8 digits
  const digits = e.target.value.replace(/\D/g, '').slice(0, 8);
  // Rebuild dd.mm.yyyy progressively
  let formatted = digits.slice(0, 2);
  if (digits.length > 2) formatted += '.' + digits.slice(2, 4);
  if (digits.length > 4) formatted += '.' + digits.slice(4, 8);
  e.target.value = formatted;

  // Fire query only when all 8 digits are present
  if (digits.length < 8) return;
  const dd = digits.slice(0, 2), mm = digits.slice(2, 4), yyyy = digits.slice(4, 8);
  // Basic validity check via Date object
  const d = new Date(`${yyyy}-${mm}-${dd}`);
  if (isNaN(d.getTime())) return; // invalid date — wait for user to correct
  aphHistDate     = `${yyyy}-${mm}-${dd}`;
  aphHistDateMode = true;
  document.querySelectorAll('.ws-aphist-time-btn').forEach(b =>
    b.classList.remove('ws-aphist-time-active')
  );
  _aphHistSyncDateModeUI();
  if (approachHistoryEnabled) fetchApproachHistory();
});

// Live button — revert to rolling window
document.getElementById('ws-aphist-live-btn').addEventListener('click', () => {
  aphHistDateMode = false;
  aphHistDate     = '';
  document.getElementById('ws-aphist-date').value        = '';
  document.getElementById('ws-aphist-date-picker').value = '';
  _aphHistSyncDateModeUI();
  // Re-activate the time button that matches the current window
  document.querySelectorAll('.ws-aphist-time-btn').forEach(b =>
    b.classList.toggle('ws-aphist-time-active',
      parseInt(b.dataset.window, 10) === aphHistWindow)
  );
  if (approachHistoryEnabled) fetchApproachHistory();
});

/**
 * Format one altitude-band cell.
 *   'wind'  — "270°/15"   raw wind (direction / speed kt)
 *   'hw'    — "+12"/"-5"  headwind component, colour-coded green/red/amber
 *   'xw'    — "+8"/"-3"  crosswind component, colour-coded; + = from right, - = from left
 *   'hwxw'  — two-line: HW on top, XW below
 *
 * Sign convention (both components):
 *   HW positive = headwind, negative = tailwind
 *   XW positive = wind from right of centreline, negative = from left
 */
function _hwVal(band, rwyHdg) {
  if (band == null || rwyHdg == null) return null;
  return Math.round(band.spd * Math.cos((band.dir - rwyHdg) * Math.PI / 180));
}
function _xwVal(band, rwyHdg) {
  if (band == null || rwyHdg == null) return null;
  return Math.round(band.spd * Math.sin((band.dir - rwyHdg) * Math.PI / 180));
}
function _hwHtml(hw) {
  const cls = hw >=  5 ? 'ws-aphist-hw-pos'
            : hw <= -5 ? 'ws-aphist-hw-neg'
            :             'ws-aphist-hw-zero';
  return `<span class="${cls}">${hw > 0 ? '+' : ''}${hw}</span>`;
}
function _xwHtml(xw) {
  const abs = Math.abs(xw);
  const cls = abs >= 10 ? 'ws-aphist-xw-strong'
            : abs >=  5 ? 'ws-aphist-xw-mod'
            :              'ws-aphist-xw-light';
  // Same sign format as the ILS profile XW labels: + from right, - from left
  return `<span class="${cls}">${xw > 0 ? '+' : ''}${xw}</span>`;
}

function formatBandCell(band, rwyHdg) {
  if (!band) return '<td class="ws-aphist-cell ws-aphist-nil">—</td>';

  if (approachHistoryMode === 'hw') {
    const hw = _hwVal(band, rwyHdg);
    if (hw == null) return '<td class="ws-aphist-cell ws-aphist-nil">—</td>';
    return `<td class="ws-aphist-cell">${_hwHtml(hw)}</td>`;
  }

  if (approachHistoryMode === 'xw') {
    const xw = _xwVal(band, rwyHdg);
    if (xw == null) return '<td class="ws-aphist-cell ws-aphist-nil">—</td>';
    return `<td class="ws-aphist-cell">${_xwHtml(xw)}</td>`;
  }

  if (approachHistoryMode === 'hwxw') {
    const hw = _hwVal(band, rwyHdg);
    const xw = _xwVal(band, rwyHdg);
    if (hw == null || xw == null) return '<td class="ws-aphist-cell ws-aphist-nil">—</td>';
    return `<td class="ws-aphist-cell">` +
      `<div class="ws-aphist-hwxw">${_hwHtml(hw)}<span class="ws-aphist-hwxw-sep"></span>${_xwHtml(xw)}</div>` +
      `</td>`;
  }

  // 'wind' mode: dir°/spd
  return `<td class="ws-aphist-cell">${band.dir}°/${band.spd}</td>`;
}

// ── Approach conditions (provisional index, server: collector/approach_cond.py) ──
const COND_LVL_COLORS = ['#34d399', '#a3e635', '#facc15', '#fb923c', '#f87171'];
const COND_LVL_TEXT_LIGHT = ['#047857', '#4d7c0f', '#a16207', '#c2410c', '#b91c1c'];  // text on light theme
const COND_CLASS_NAME = { T: 'turboprop', B: 'business jet', R: 'regional jet',
                          N: 'narrowbody', W: 'widebody', '?': 'unknown type' };

function _condLvl(idx) {
  return idx == null ? null : idx < 2 ? 0 : idx < 4 ? 1 : idx < 6 ? 2 : idx < 8 ? 3 : 4;
}
function _condColor(idx) {
  const l = _condLvl(idx);
  return l == null ? null : COND_LVL_COLORS[l];
}
/** Text colour for an index value (darker shades on the light theme). */
function _condTextColor(idx) {
  const l = _condLvl(idx);
  if (l == null) return null;
  return document.documentElement.dataset.theme === 'light' ? COND_LVL_TEXT_LIGHT[l] : COND_LVL_COLORS[l];
}
function _condIdxHtml(idx) {
  if (idx == null) return '<span class="ws-aphist-nil">—</span>';
  return `<span style="color:${_condTextColor(idx)};font-weight:600">${idx.toFixed(1)}</span>`;
}
/** "hi / lo" pair of one component value. */
function _condPair(c, key, dec) {
  const f = seg => (c[seg] && c[seg][key] != null) ? Number(c[seg][key]).toFixed(dec) : '–';
  if (!c.hi && !c.lo) return '—';
  return `${f('hi')}<span class="ws-aphist-nil"> / </span>${f('lo')}`;
}
/** Multi-line tooltip for one landing's conditions. */
function _condTitle(c, rough) {
  if (!c || c.idx == null) return '';
  const seg = (name, lbl) => {
    const s = c[name];
    if (!s) return `${lbl}: no data`;
    const p = [];
    if (s.roll != null) p.push(`bank ${s.roll}°`);
    if (s.ias  != null) p.push(`IAS ${s.ias} kt`);
    if (s.vr   != null) p.push(`VS ${s.vr} fpm`);
    if (s.crab != null) p.push(`crab sd ${s.crab}°`);
    const r = rough && rough[name] ? rough[name] : {};
    const extra = r.r5 ? `, ${r.r5}× bank > 5°` : '';
    return `${lbl}: ${s.idx.toFixed(1)}  (${p.join(', ')}; ${s.n} replies${extra})`;
  };
  return [
    `Approach conditions ${c.idx.toFixed(1)} – ${c.lbl}  (${COND_CLASS_NAME[c.cls] || c.cls}` +
      (c.raw != null && c.raw !== c.idx ? `, before class factor ${c.raw.toFixed(1)}` : '') + ')',
    seg('hi', '3000–1000 ft'),
    seg('lo', '1000–200 ft'),
    c.metar ? `METAR ${c.metar}` : '',
    'Provisional index — scale will be re-tuned',
  ].filter(Boolean).join('\n');
}
function formatCondCells(e) {
  const c = e.cond;
  if (!c || c.idx == null) {
    const met = c && c.metar ? c.metar : '—';
    return '<td class="ws-aphist-cell ws-aphist-nil">—</td>'.repeat(8) +
           `<td class="ws-aphist-cell ws-aphist-nil">${met}</td>`;
  }
  const crabMean = seg => (e.rough && e.rough[seg] && e.rough[seg].cm != null)
    ? (e.rough[seg].cm > 0 ? '+' : '') + Math.round(e.rough[seg].cm) : '–';
  return `<td class="ws-aphist-cell ws-cond-idxcell"><span class="ws-cond-badge" style="background:${_condColor(c.idx)}">${c.idx.toFixed(1)}</span>` +
           `<span class="ws-cond-lbl" style="color:${_condTextColor(c.idx)}">${c.lbl === 'Very rough' ? 'V.rough' : c.lbl}</span></td>` +
    `<td class="ws-aphist-cell">${_condIdxHtml(c.hi ? c.hi.idx : null)}</td>` +
    `<td class="ws-aphist-cell">${_condIdxHtml(c.lo ? c.lo.idx : null)}</td>` +
    `<td class="ws-aphist-cell">${_condPair(c, 'roll', 1)}</td>` +
    `<td class="ws-aphist-cell">${_condPair(c, 'ias', 1)}</td>` +
    `<td class="ws-aphist-cell">${_condPair(c, 'vr', 0)}</td>` +
    `<td class="ws-aphist-cell">${_condPair(c, 'crab', 1)}</td>` +
    `<td class="ws-aphist-cell">${crabMean('hi')}<span class="ws-aphist-nil"> / </span>${crabMean('lo')}</td>` +
    `<td class="ws-aphist-cell ws-aphist-type">${c.metar || '—'}</td>`;
}

// ── Windshear report columns ('ws' mode) ─────────────────────────────────────
const WS_LV_COLOR = { adv: '#3b82f6', wsa: '#d97706', mba: '#ef4444' };
// v7 (28 Oct 2026): a WSA / MBA from a ramp also needs a headwind change of ≥ 14 kt;
// from 15 Nov 2026 an advisory one of ≥ 10 kt (collector/shear.py level_of)
function _wsLvOfSc(sc, loss, dv) {
  if (sc == null || sc < 10) return null;
  if (dv != null && Math.abs(dv) < 10) return null;
  if (sc >= 15 && dv != null && Math.abs(dv) < 14) return 'adv';
  if (loss && sc >= 30) return 'mba';
  return sc >= 15 ? 'wsa' : 'adv';
}
function _wsCell(html, lvl) {
  const c = lvl ? ` style="color:${WS_LV_COLOR[lvl]};font-weight:600"` : '';
  return `<td class="ws-aphist-cell"${c}>${html}</td>`;
}
function _wsRamp(r, loss) {
  if (!r) return _wsCell('<span class="ws-aphist-nil">—</span>');
  return _wsCell(`${Math.abs(r.dv).toFixed(0)}<span class="ws-aphist-nil"> kt/</span>${(r.L / 1000).toFixed(1)}`,
                 r.zone ? _wsLvOfSc(r.sc, loss, r.dv) : null);
}
// ── Approach History: turbulence (EDR) view (from 2026-10-29; RESEARCH) ────
// collector/edr.py per landing / departure; colours: the ICAO Annex 3 peak-EDR
// classes of a medium aircraft (as the ACI + EDR + WS chart)
const EDR_CLS_NAME = ['smooth', 'light', 'moderate', 'severe'];
const _edrCls = v => v >= 0.45 ? 3 : v >= 0.20 ? 2 : v >= 0.10 ? 1 : 0;
function _edrColor(v, text) {
  const light = document.documentElement.dataset.theme === 'light';
  const c = _edrCls(v);
  if (!text || !light) return ['#34d399', '#facc15', '#fb923c', '#ef4444'][c];
  return ['#047857', '#a16207', '#c2410c', '#b91c1c'][c];
}
const _edrFmt = v => v < 0.01 ? '<0.01' : v.toFixed(2);   // 0: below the noise floor
function _edrVal(v) {
  if (v == null) return '<span class="ws-aphist-nil">—</span>';
  return `<span style="color:${_edrColor(v, true)};font-weight:600">${_edrFmt(v)}</span>`;
}
function formatEdrCells(e) {
  const d = e.edr, c = e.cond;
  const met = (c && c.metar) || (e.metar_wind) || '—';
  const aci = c && c.idx != null ? _condIdxHtml(c.idx) : '<span class="ws-aphist-nil">—</span>';
  if (!d || d.m == null) {
    return '<td class="ws-aphist-cell ws-aphist-nil" title="No EDR: too few straight 2-km pieces at 200–3000 ft, departures 200–5000 ft (turning, or too few replies)">—</td>' +
      '<td class="ws-aphist-cell ws-aphist-nil">—</td>'.repeat(4) +
      `<td class="ws-aphist-cell">${aci}</td><td class="ws-aphist-cell ws-aphist-type">${met}</td>`;
  }
  return `<td class="ws-aphist-cell ws-cond-idxcell"><span class="ws-cond-badge" style="background:${_edrColor(d.m)}">${_edrFmt(d.m)}</span>` +
    ` <span class="ws-edr-cls">${EDR_CLS_NAME[_edrCls(d.m)]}</span></td>` +
    `<td class="ws-aphist-cell">${_edrVal(d.lo)}</td>` +
    `<td class="ws-aphist-cell">${_edrVal(d.hi)}</td>` +
    `<td class="ws-aphist-cell">${_edrVal(d.pk)}</td>` +
    `<td class="ws-aphist-cell">${d.n ?? '—'}</td>` +
    `<td class="ws-aphist-cell">${aci}</td>` +
    `<td class="ws-aphist-cell ws-aphist-type">${met}</td>`;
}
function _edrTitle(e) {
  const d = e.edr;
  if (!d || d.m == null) return `No EDR for this flight: too few straight 2-km pieces between 200 and ${aphKind === 'dep' ? '5000' : '3000'} ft above the threshold`;
  const f = v => v == null ? '–' : _edrFmt(v);
  return [`Turbulence (EDR) ${f(d.m)} m⅔ s⁻¹ – ${EDR_CLS_NAME[_edrCls(d.m)]}  (research estimate)`,
    `200–1000 ft: ${f(d.lo)}  ·  1000–${d.top || 3000} ft: ${f(d.hi)}  ·  roughest 2-km piece: ${f(d.pk)}  ·  ${d.n} pieces`,
    'ICAO Annex 3 (peak EDR, medium aircraft): light ≥ 0.10, moderate ≥ 0.20, severe ≥ 0.45 —',
    'here an average over the approach from replies about 2 s apart, not the 1-min peak',
    d.w ? 'From reply pairs 200–400 m apart (calibrated to the usual 100–200 m): the two radars\' sweeps arrived together on this flight' : '',
    blAtLine(e.ts, '')].filter(Boolean).join('\n');
}

// ── The boundary layer at the time of a windshear report (from 2026-10-29) ──
// The hours of /api/boundary (collector/boundary.py) of the last 2 days, fetched
// at most every 10 minutes when the alert log or the Approach History needs them.
const _bl = { map: new Map(), keys: new Map(), busy: false };
/** Fetch the boundary-layer hours of the last 2 days (endTs null) or of the
 *  day ending at endTs; resolves true when new rows came (then re-render). */
async function loadBlAt(endTs) {
  const key = endTs ? String(endTs) : 'now';
  const t = _bl.keys.get(key);
  if (_bl.busy || (t && (endTs || Date.now() - t < 600_000))) return false;
  _bl.busy = true;
  try {
    const r = await fetch(endTs ? `/api/boundary?hours=24&end=${endTs}` : '/api/boundary?hours=48');
    for (const x of (r.ok ? await r.json() : [])) if (!x.partial) _bl.map.set(x.ts, x);
  } catch (_) { /* keep what we have */ }
  _bl.keys.set(key, Date.now()); _bl.busy = false;
  return true;
}
function blAtRow(ts) {
  return ts == null ? null : _bl.map.get(Math.floor(ts / 3600) * 3600) || null;
}
/** One line "Boundary layer then: …" for the hour of ts ('' when not known). */
function blAtLine(ts, pre) {
  const r = blAtRow(ts);
  if (!r) return '';
  const p = [];
  if (r.llj) p.push(`low-level jet ${r.llj.ft} ft ${r.llj.kt} kt from ${String(r.llj.dir).padStart(3, '0')}°`);
  if (r.inv) p.push(`surface inversion +${r.inv.dT.toFixed(1)} K${r.inv.top ? ` up to ${r.inv.top} ft` : ''}`);
  if (!p.length) p.push((r.w || []).length ? 'no low-level jet, no surface inversion' : 'no flights in that hour');
  return `${pre}Boundary layer then: ${p.join(' · ')}`;
}
/** Short tag for the compact alert-log line: ' LLJ' / ' INV' / ' LLJ+INV'. */
function blAtTag(ts) {
  const r = blAtRow(ts);
  if (!r || (!r.llj && !r.inv)) return '';
  return ` <span class="ws-bl-tag" title="${blAtLine(ts, '').replace(/"/g, '&quot;')}">${[r.llj ? 'LLJ' : '', r.inv ? 'INV' : ''].filter(Boolean).join('+')}</span>`;
}

function formatWsCells(e) {
  if (aphKind === 'dep') return formatDepWsCells(e);
  const w = e.shear;
  if (!w) return '<td class="ws-aphist-cell ws-aphist-nil">—</td>'.repeat(7);
  const lv = w.lvl && w.lvl !== 'none' ? w.lvl : null;
  const lvHtml = lv
    ? `<span class="ws-cond-badge" style="background:${WS_LV_COLOR[lv]}">${WS_LEVEL[lv].short}</span>` +
      (w.cf ? `<span class="ws-aphist-nil">${wsCfTag(w.cf)}</span>` : '')
    : wsUnvBadge(w) || '<span class="ws-aphist-nil">—</span>';
  const b = w.band;
  const bHtml = b ? `${b.a > 0 ? '+' : ''}${Math.round(b.a)}<span class="ws-aphist-nil"> @${b.b}</span>` : '<span class="ws-aphist-nil">—</span>';
  return `<td class="ws-aphist-cell">${lvHtml}${lv ? blAtTag(e.ts) : ''}</td>` +
    _wsRamp(w.loss, true) + _wsRamp(w.gain, false) +
    `<td class="ws-aphist-cell">${w.fh != null ? w.fh.toFixed(2) : '—'}</td>` +
    _wsCell(bHtml, b && b.lvl !== 'none' ? b.lvl : null) +
    `<td class="ws-aphist-cell">${w.a && w.a[1] != null ? w.a[1] : '—'}</td>` +
    `<td class="ws-aphist-cell">${w.n}${w.noise != null ? `<span class="ws-aphist-nil"> ±${w.noise.toFixed(1)}</span>` : ''}</td>`;
}
/** WS columns of a departure (from 27 Oct 2026): the level of the band
 *  comparison, the TRIAL ramps along the climb (italic; their colour is the
 *  level they would have — no alert is raised), F, band change, lowest height
 *  followed and the replies of the trial analysis. */
function formatDepWsCells(e) {
  const w = e.shear;
  if (!w) return '<td class="ws-aphist-cell ws-aphist-nil">—</td>'.repeat(7);
  const lv = w.lvl && w.lvl !== 'none' ? w.lvl : null;
  const t = w.trial || null;
  const tl = t && t.lvl && t.lvl !== 'none' ? t.lvl : null;
  const lvHtml = (lv ? `<span class="ws-cond-badge" style="background:${WS_LV_COLOR[lv]}">${WS_LEVEL[lv].short}</span>`
                     : wsUnvBadge(w) || '<span class="ws-aphist-nil">—</span>') +
                 (tl ? ` <span class="ws-aphist-trial" style="color:${WS_LV_COLOR[tl]}">(${WS_LEVEL[tl].short} trial)</span>` : '');
  const ramp = (r, loss) => !r ? _wsCell('<span class="ws-aphist-nil">—</span>')
    : `<td class="ws-aphist-cell ws-aphist-trial"${r.zone && _wsLvOfSc(r.sc, loss, r.dv) ? ` style="color:${WS_LV_COLOR[_wsLvOfSc(r.sc, loss, r.dv)]}"` : ''}>` +
      `${Math.abs(r.dv).toFixed(0)}<span class="ws-aphist-nil"> kt/</span>${(r.L / 1000).toFixed(1)}</td>`;
  const b = w.band;
  const bHtml = b ? `${b.a > 0 ? '+' : ''}${Math.round(b.a)}<span class="ws-aphist-nil"> @${b.b}</span>` : '<span class="ws-aphist-nil">—</span>';
  return `<td class="ws-aphist-cell">${lvHtml}${lv ? blAtTag(e.ts) : ''}</td>` +
    ramp(t && t.loss, true) + ramp(t && t.gain, false) +
    `<td class="ws-aphist-cell ws-aphist-trial">${t && t.fh != null ? t.fh.toFixed(2) : '—'}</td>` +
    _wsCell(bHtml, b && b.lvl !== 'none' ? b.lvl : null) +
    `<td class="ws-aphist-cell">${t && t.a && t.a[1] != null ? t.a[1] : '—'}</td>` +
    `<td class="ws-aphist-cell">${t ? `${t.n}${t.noise != null ? `<span class="ws-aphist-nil"> ±${t.noise.toFixed(1)}</span>` : ''}` : '—'}</td>`;
}
/** Lines of a second analysis stored beside a report: the departures' v8 trial
 *  ramps (trial8, from 30 Oct 2026) and, from 31 Oct 2026, a landing's v7 shadow
 *  (BDS 5,0 TAS − GS alone, no alert); 30–31 Oct a landing's v8 shadow. */
function _wsV8Lines(v, ind = '') {
  if (!v) return [];
  const best = ['loss', 'gain'].map(k => v[k] ? { k, ...v[k] } : null).filter(Boolean)
    .sort((a, b) => b.sc - a.sc)[0];
  const v7 = v.v === 7;
  return [
    (v7 ? `${ind}v7 (shadow, no alert — headwind TAS − GS of the BDS 5,0 replies alone): `
        : `${ind}v8 (${ind ? 'trial' : 'shadow'}, no alert — headwind from BDS 5,0 and BDS 6,0 against the ADS-B ground speed): `) +
      `ramps ${v.rlvl && v.rlvl !== 'none' ? WS_LEVEL[v.rlvl].short : 'no level'}` +
      (best ? ` · strongest ${best.k} ${Math.abs(best.dv).toFixed(0)} kt over ${(best.L / 1000).toFixed(1)} km = ${best.sc} kt per 1 km` : '') +
      (v.lvl && v.lvl !== (v.rlvl || 'none') ? ` · with the band change ${WS_LEVEL[v.lvl].short}` : ''),
    v7 ? `${ind}  ${v.n} replies, noise ±${v.noise != null ? v.noise : '?'} kt`
       : `${ind}  ${v.n} values used (of ${v.n50} BDS 5,0 + ${v.n60} BDS 6,0), noise ±${v.noise != null ? v.noise : '?'} kt` +
      (v.dT != null ? ` · ISA ${v.dT > 0 ? '+' : ''}${v.dT} K${v.dTsrc === 'near' ? ' (of the flights nearby)' : ''}` : ''),
  ];
}

/** GNSS gate (from 2026-11-04): a report whose band comparison or ramps were
 *  kept from an alert because the flight's GNSS was degraded at those heights
 *  ("unv": "gnss", the level it would have had "ulvl") — a dashed grey badge
 *  "WSA?" and a tooltip line. */
const WS_UNV_TXT = 'GNSS degraded at these heights (NACp ≤ 6 without ADS-B velocity, or a frozen position) — the ground speed, and so the wind, cannot be trusted';
function wsUnvBadge(w) {
  if (!w || !w.unv || !w.ulvl || !WS_LEVEL[w.ulvl]) return '';
  return `<span class="ws-cond-badge ws-unv" title="Unverified ${WS_LEVEL[w.ulvl].short} — not raised: ${WS_UNV_TXT}">${WS_LEVEL[w.ulvl].short}?</span>`;
}
function wsUnvLine(w) {
  return w && w.unv && w.ulvl && WS_LEVEL[w.ulvl]
    ? `Unverified ${WS_LEVEL[w.ulvl].short} (not raised): ${WS_UNV_TXT}` +
      (w.gq && w.gq.length ? ` · degraded bands ${w.gq[0]}–${w.gq[w.gq.length - 1]} ft` : '')
    : '';
}

/** Multi-line tooltip for one departure's windshear report. */
function _wsDepTitle(e) {
  const w = e.shear;
  if (!w) return 'No windshear report (climb-out not on a runway direction, or too few wind pairs)';
  const t = w.trial || null;
  const ramp = (r, lbl) => r
    ? `${lbl}: ${Math.abs(r.dv).toFixed(0)} kt over ${(r.L / 1000).toFixed(1)} km, ${r.a1}→${r.a2} ft` +
      (r.d1 != null && r.d2 != null ? ` (${r.d1.toFixed(1)}→${r.d2.toFixed(1)} NM from the airport)` : '') +
      ` = ${r.sc} kt per 1 km${r.zone ? '' : ' (outside the low-level zone)'}`
    : `${lbl}: none above the noise`;
  const b = w.band;
  return [
    `Departure windshear report — ${w.lvl && w.lvl !== 'none' ? WS_LEVEL[w.lvl].name : 'no alert'} (band comparison)`,
    wsUnvLine(w),
    b ? `Band ${b.b} ft: ${b.a > 0 ? '+' : ''}${b.a} kt against ${b.ref} kt in the last 45 min (${wsRefWho(b.ph, true, b.n)})` +
        (b.thr ? `\nTurboprop climb-out: limits ${b.thr} / ${+(b.thr * 1.5).toFixed(1)} kt` : '')
      : 'Band change: no reference flights',
    w.tb && w.tb.length ? `Bands from ${w.tb[0]} ft: flown after the first turn — not compared (ATR 42 / 72-500, from 13 Nov 2026)` : '',
    t ? `TRIAL — headwind ramps along the climb (no alert yet${t.lvl && t.lvl !== 'none' ? `; would be ${WS_LEVEL[t.lvl].short}` : ''}):` : 'Trial ramps: no climb-out series (departures before 27 Oct 2026, or too few replies)',
    t ? '  ' + ramp(t.loss, 'Strongest loss') : '',
    t ? '  ' + ramp(t.gain, 'Strongest gain') : '',
    t && t.fh != null ? `  Horizontal F-factor over 1 km: ${t.fh.toFixed(3)}${t.fh_a != null ? ` (at ${t.fh_a} ft)` : ''}` : '',
    t && t.a ? `  Followed ${t.a[1]}→${t.a[0]} ft · ${t.n} replies, noise ±${t.noise != null ? t.noise : '?'} kt` : '',
    ..._wsV8Lines(w.trial8, '  '),
    e.ga ? 'Climb-out of a go-around' : '',
  ].filter(Boolean).join('\n');
}

/** Multi-line tooltip for one landing's windshear report. */
function _wsTitle(w) {
  if (!w) return 'No windshear report (too few replies on final, or landed before 24 Oct 2026 without stored replies)';
  const ramp = (r, lbl) => r
    ? `${lbl}: ${Math.abs(r.dv).toFixed(0)} kt over ${(r.L / 1000).toFixed(1)} km, ${r.a1}→${r.a2} ft` +
      (r.d1 != null && r.d2 != null ? ` (${r.d1.toFixed(1)}→${r.d2.toFixed(1)} NM)` : '') +
      ` = ${r.sc} kt per 1 km${r.zone ? '' : ' (outside the low-level zone)'}`
    : `${lbl}: none above the noise`;
  const b = w.band;
  return [
    `Windshear report — ${w.lvl && w.lvl !== 'none' ? WS_LEVEL[w.lvl].name : 'no alert'}`,
    wsUnvLine(w),
    ramp(w.loss, 'Strongest loss'),
    ramp(w.gain, 'Strongest gain'),
    w.fh != null ? `Horizontal F-factor over 1 km: ${w.fh.toFixed(3)}${w.fh_a != null ? ` (at ${w.fh_a} ft)` : ''}` : '',
    b ? `Band ${b.b} ft: ${b.a > 0 ? '+' : ''}${b.a} kt against ${b.ref} kt in the last 45 min (${wsRefWho(b.ph, false, b.n)})` : 'Band change: no reference flights',
    w.cf ? `${wsCfText(w.cf)} (${WS_CF_RULE})` : '',
    w.a ? `Followed ${w.a[0]}→${w.a[1]} ft, ${w.d && w.d[0] != null ? w.d[0].toFixed(1) : '?'}→${w.d && w.d[1] != null ? w.d[1].toFixed(1) : '?'} NM · ` +
      (w.src === 'v8' ? `${w.n} values (of ${w.n50} BDS 5,0 + ${w.n60} BDS 6,0)` : `${w.n} replies`) +
      `, noise ±${w.noise != null ? w.noise : '?'} kt` +
      (w.src === 'v8' && w.dT != null ? ` · ISA ${w.dT > 0 ? '+' : ''}${w.dT} K${w.dTsrc === 'near' ? ' (of the flights nearby)' : ''}` : '') : '',
    (w.src === 'v8'
      ? 'Ramps (detection v8): headwind = TAS of the BDS 5,0 and BDS 6,0 replies − the ADS-B ground speed'
      : 'Ramps: headwind = TAS − GS of each BDS 5,0 reply' + ((w.v || 0) >= 8 ? ' (v7: no ADS-B ground speed stored)' : '')) +
      ' · band change: the heading-calibrated band winds against all flights of the last 45 min',
    ..._wsV8Lines(w.v7 || w.v8),
  ].filter(Boolean).join('\n');
}

// Search (from 2026-10-28: callsign, registration, type or ICAO address,
// anywhere in the text — before only a registration prefix; case and hyphen /
// space ignored, as in the mobile view's History).  The last fetched list is
// kept so typing re-filters at once without a new request.
let _aphLastEntries = null;
let _aphRegFilter   = '';
const _aphNormReg = s => (s || '').toUpperCase().replace(/[\s-]/g, '');

(function initAphRegFilter() {
  const inp = document.getElementById('ws-aphist-reg-filter');
  if (!inp) return;
  const apply = () => {
    _aphRegFilter = _aphNormReg(inp.value);
    inp.classList.toggle('ws-aphist-reg-active', !!_aphRegFilter);
    if (_aphLastEntries) renderApproachHistory(_aphLastEntries);
  };
  inp.addEventListener('input', apply);
  inp.addEventListener('keydown', e => {
    if (e.key === 'Escape') { inp.value = ''; apply(); inp.blur(); }
  });
})();

function renderApproachHistory(entries) {
  if (aphKind === 'rep') return renderReports(entries);
  const tbody = document.getElementById('ws-aphist-table-body');
  if (!tbody) return;
  _aphLastEntries = entries || [];
  const total = _aphLastEntries.length;
  if (_aphRegFilter) {
    entries = _aphLastEntries.filter(e => [e.callsign, e.registration, e.aircraft_type, e.icao]
      .some(x => _aphNormReg(x).includes(_aphRegFilter)));
  }
  const edrFilt = approachHistoryMode === 'edr' && aphEdrMin > 0;
  if (edrFilt) entries = entries.filter(e => e.edr && e.edr.m != null && e.edr.m >= aphEdrMin);

  // Landing count for the selected window/date on the panel title line
  const countEl = document.getElementById('ws-aphist-count');
  const what = aphKind === 'dep' ? 'departure' : 'landing';
  if (countEl) {
    const n = entries ? entries.length : 0;
    countEl.textContent = _aphRegFilter || edrFilt
      ? `–  ${n} of ${total} ${what}${total === 1 ? '' : 's'}`
      : `–  ${n} ${what}${n === 1 ? '' : 's'}`;
  }
  if (aphKind === 'dep' && approachHistoryMode === 'cond') {
    tbody.innerHTML = `<tr><td colspan="${aphColspan()}" class="ws-aphist-empty">` +
      'The approach conditions index (ACI) is computed for landings only — choose Wind, HW, XW or WS for the departures</td></tr>';
    return;
  }
  if (!entries || entries.length === 0) {
    const msg = (edrFilt && total > 0) ? `No ${what}s with EDR ≥ ${aphEdrMin.toFixed(2)} in this range`
      : (_aphRegFilter && total > 0)
      ? `No ${what}s match the search`
      : aphKind === 'dep' ? 'No departures stored in this range' : 'No approaches logged yet';
    tbody.innerHTML =
      `<tr><td colspan="${aphColspan()}" class="ws-aphist-empty">${msg}</td></tr>`;
    return;
  }

  // Midnight UTC of today — entries from a previous date get a D.M prefix on the time
  const todayMidnightUtc = Date.UTC(
    new Date().getUTCFullYear(),
    new Date().getUTCMonth(),
    new Date().getUTCDate(),
  );

  const bands = aphBands();
  if (approachHistoryMode === 'ws' || approachHistoryMode === 'edr') {      // the boundary layer for the row hover
    const endTs = aphHistDateMode && aphHistDate ? Date.parse(aphHistDate + 'T00:00:00Z') / 1000 + 86400 : null;
    loadBlAt(endTs).then(ch => { if (ch && _aphLastEntries) renderApproachHistory(_aphLastEntries); });
  }

  tbody.innerHTML = entries.map(e => {
    const tsMs    = (e.ts || 0) * 1000;
    const isToday = tsMs >= todayMidnightUtc;
    const timeStr = isToday
      ? (e.time_utc || '—')
      : (() => {
          const d = new Date(tsMs);
          return `${d.getUTCDate()}.${d.getUTCMonth() + 1} ${e.time_utc || ''}`;
        })();

    const rwyHdg   = e.rwy_heading ?? null;
    const condMode = approachHistoryMode === 'cond';
    const wsMode   = approachHistoryMode === 'ws';
    const edrMode  = approachHistoryMode === 'edr';
    const bandCells = condMode
      ? formatCondCells(e)
      : wsMode ? formatWsCells(e)
      : edrMode ? formatEdrCells(e)
      : bands
      .map(b => formatBandCell(e.bands ? e.bands[String(b)] : null, rwyHdg))
      .join('');
    const hwpOk = (wsMode || edrMode) && e.icao && e.shear;
    const rowTitle = ((condMode ? _condTitle(e.cond, e.rough)
                      : wsMode ? (aphKind === 'dep' ? _wsDepTitle(e) : _wsTitle(e.shear)) + blAtLine(e.ts, '\n')
                      : edrMode ? _edrTitle(e) : '') +
                      (hwpOk ? '\nClick: the headwind profile of this flight against the flights before it' : '')).replace(/"/g, '&quot;');

    return `<tr${rowTitle ? ` title="${rowTitle}"` : ''}${hwpOk ? ` class="ws-aphist-hwp" data-hwp="${aphKind === 'dep' ? 'd' : 'a'}|${e.ts}|${e.icao}"` : ''}>
  <td class="ws-aphist-cell ws-aphist-time">${timeStr}</td>
  <td class="ws-aphist-cell ws-aphist-cs${e.go_arounds > 0 || e.ga ? ' ws-aphist-cs-ga' : ''}"${e.go_arounds > 0 ? ` title="${e.go_arounds}× go-around${(e.ga_ev || []).map(g => `, RWY ${g.rwy || '?'} ${_hm(g.ts)}`).join('')}"` : e.ga ? ' title="Climb-out of a go-around"' : ''}>${e.callsign || '—'}</td>
  <td class="ws-aphist-cell ws-aphist-reg">${e.registration  || '—'}</td>
  <td class="ws-aphist-cell ws-aphist-type">${e.aircraft_type || '—'}</td>
  <td class="ws-aphist-cell ws-aphist-rwy${e.np ? ' ws-aphist-np' : ''}"${e.np ? ` title="${_npTitle(e.np)}"` : ''}>${e.runway       || '—'}${e.np ? (e.np.rs === 'assumed' ? '?' : '') + '<span class="ws-np-tag">no pos</span>' : ''}</td>
  ${bandCells}
</tr>`;
  }).join('');
  _npChip(aphKind === 'dep' ? null : _aphLastEntries);
}

// ── Landings found without a position (from 2026-11-19) ─────────────────────
// An arrival that lost GNSS before the final has no position: the server finds
// it from its altitude and BDS 5,0 track (collector/blind_approach.py) and
// stores it with "np".  The row gets a "no pos" tag (the runway with "?" when
// its side is assumed); the chip in the header counts them and opens the daily
// check of the method (/api/windshear/nopos).
function _npTitle(np) {
  const side = np.rs === 'td' ? 'Runway side from the time difference of two GPS-timed receivers'
    : np.rs === 'assumed' ? 'Runway side assumed: the side used by the recent landings with a position'
    : 'Runway from the track';
  return ('No position (GNSS lost): found from the altitude and the BDS 5,0 track. ' + side + '. ' +
    `On final for ${np.s} s, lowest height heard ${np.hmin} ft above the threshold. ` +
    'Distances are from the altitude on the 3° path. No windshear alert is raised from such a landing.').replace(/"/g, '&quot;');
}
let _npOpen = false;
function _npChip(entries) {
  const chip = document.getElementById('ws-nopos-chip');
  if (!chip) return;
  if (!entries) { chip.hidden = true; _npBox(false); return; }
  const n = entries.filter(e => e.np).length;
  chip.hidden = false;
  chip.textContent = `no position: ${n}`;
  chip.classList.toggle('ws-nopos-some', n > 0);
}
const _npEsc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
async function _npBox(open) {
  const box = document.getElementById('ws-nopos-box');
  if (!box) return;
  _npOpen = open;
  box.hidden = !open;
  if (!open) return;
  box.innerHTML = '<div class="ws-nopos-dim">Loading…</div>';
  let d = null;
  try { d = await (await fetch('/api/windshear/nopos?days=7', { cache: 'no-store' })).json(); } catch (_) { /* below */ }
  if (!_npOpen) return;
  if (!d) { box.innerHTML = '<div class="ws-nopos-dim">Not available</div>'; return; }
  const pc = (a, b) => b ? Math.round(100 * a / b) + ' %' : '—';
  const hm = ts => { const t = new Date(ts * 1000); return `${t.getUTCDate()}.${t.getUTCMonth() + 1} ${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`; };
  let h = '<div class="ws-nopos-h">Landings without a position</div>' +
    '<div class="ws-nopos-p">An arrival that has lost GNSS before the final sends no position, so it is found from what it still sends: ' +
    'the runway direction from its BDS 5,0 track, the distance from its altitude on the 3° path, the landing from the descent down to the runway. ' +
    (d.td ? 'On parallel runways the side comes from the time difference of two GPS-timed receivers where they both hear the aircraft; otherwise it is assumed from the other landings (runway shown with “?”). '
          : 'On parallel runways the side is assumed from the other landings (runway shown with “?”). ') +
    'Such a landing raises no windshear alert and is not drawn on the maps.</div>';
  if (!d.on) h += '<div class="ws-nopos-dim">Switched off on this server.</div>';
  else if (!d.qnh) h += '<div class="ws-nopos-dim">Waiting for the first METAR (the QNH is needed).</div>';
  if (d.live && d.live.length) {
    h += '<div class="ws-nopos-sub">Followed without a position now</div>' + d.live.map(a =>
      `<div class="ws-nopos-row"><b>${_npEsc(a.callsign || a.icao)}</b> ${_npEsc(a.aircraft_type || '')} · RWY ${_npEsc(a.runway || '?')} · ` +
      `${a.dist != null ? a.dist.toFixed(1) + ' NM' : '—'} · ${a.hat != null ? a.hat + ' ft above the threshold' : ''}</div>`).join('');
  }
  h += '<div class="ws-nopos-sub">The daily check: the same method on the landings that have a position</div>';
  if (d.days && d.days.length) {
    h += '<table class="ws-nopos-tbl"><thead><tr><th>Day</th><th title="Landings recorded without a position">Recorded</th>' +
      '<th title="Candidates not recorded: the runway direction was not in use">Not rec.</th>' +
      '<th title="Landings with a position that the method was checked on">Checked</th><th title="… of which the method found the landing">Found</th>' +
      '<th title="Runway direction right, of those found">Direction</th><th title="Runway side from the time difference: right / tried">Side (time)</th>' +
      '<th title="Runway side assumed from the other landings: right / tried">Side (assumed)</th>' +
      '<th title="Median of distance from the altitude − distance from the position, NM">Distance</th>' +
      '<th title="Median difference of the landing time, s">Time</th>' +
      '<th title="Found by the method where no landing was recorded from the position">Extra</th></tr></thead><tbody>' +
      d.days.map(a => `<tr><td>${a.day.slice(5)}</td><td>${a.rec}</td><td>${a.unconf}</td><td>${a.chk}</td><td>${pc(a.found, a.chk)}</td>` +
        `<td>${pc(a.fam_ok, a.found)}</td><td>${a.td_n ? a.td_ok + ' / ' + a.td_n : '—'}</td><td>${a.as_n ? a.as_ok + ' / ' + a.as_n : '—'}</td>` +
        `<td>${a.d_med != null ? (a.d_med > 0 ? '+' : '') + a.d_med.toFixed(2) + ' NM' : '—'}</td><td>${a.dt_med != null ? Math.round(a.dt_med) + ' s' : '—'}</td><td>${a.extra}</td></tr>`).join('') +
      '</tbody></table>';
  } else h += '<div class="ws-nopos-dim">No landings checked yet.</div>';
  const RES = { record: 'recorded', unconfirmed: 'not recorded', missed: 'check: not found', extra: 'check: found, no landing recorded' };
  if (d.last && d.last.length) {
    h += '<div class="ws-nopos-sub">Latest</div><div class="ws-nopos-last">' + d.last.slice(0, 25).map(r =>
      `<div class="ws-nopos-row${r.kind === 'blind' ? ' ws-nopos-rec' : ''}">${hm(r.ts)} <b>${_npEsc(r.callsign || r.icao)}</b> ${_npEsc(r.aircraft_type || '')} · ` +
      `${RES[r.result] || r.result}${r.runway ? ' · RWY ' + _npEsc(r.runway) + ((r.np || {}).rs === 'assumed' ? '?' : '') : ''}` +
      `${r.true_rwy && r.result !== 'record' ? ' (landed ' + _npEsc(r.true_rwy) + ')' : ''}${r.why || (r.result === 'unconfirmed' && r.chow) ? ' — ' + _npEsc(r.why || r.chow) : ''}</div>`).join('') + '</div>';
  }
  box.innerHTML = h;
}
document.getElementById('ws-nopos-chip')?.addEventListener('click', () => _npBox(!_npOpen));



// A click on a landing or departure in the WS and EDR views opens its fine
// headwind profile against the flights before it (from 2026-10-31, hw_profile.js)
document.getElementById('ws-aphist-table-body')?.addEventListener('click', ev => {
  const tr = ev.target.closest('tr[data-hwp]');
  if (!tr || !window.HwProfile) return;
  const [k, ts, icao] = tr.dataset.hwp.split('|');
  HwProfile.popup(ev, k, +ts, icao);
});

// ── METAR & pilot reports in the Approach History panel (from 2026-10-29) ────
// The stored METARs (metar_reports: the live ones every 30 min and the loaded
// history) and the pilot reports of ilmailusaa.fi (ARS, WXREP, SIGMET) of the
// chosen range or date, newest first, in one list.  Filter: all · windshear
// (the METARs with a WS group and the pilot reports near the airport) · the
// same over the whole archive.  The search matches the text.
const _REP_KIND_CLS = { METAR: 'ws-rep-k-met', ARS: 'ws-rep-k-ars', WXREP: 'ws-rep-k-wxrep', SIGMET: 'ws-rep-k-sig', AIRMET: 'ws-rep-k-sig' };
const _repEsc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function _repHighlight(raw, isMetar) {
  let h = _repEsc(raw);
  if (isMetar) return h.replace(/\bWS\s+(ALL\s+RWY|(?:R(?:WY)?\s?\d{2}[LRC]?\s*)+)/g, m => `<span class="ws-rep-ws">${m.trim()}</span> `);
  return h.replace(/\b((?:FBL|LGT|MOD|SEV|HVY)\s+)?(TURB|ICE|ICG|MTW|LLWS|WS|INVERSION|INV|TSGR|TS|VA|CB)\b/g, m => `<span class="ws-rep-ph">${m}</span>`);
}
// The messages of a /api/wx/reports answer as one list, newest first, and one row of
// it (shared by the Reports list and, from 2026-11-01, the METAR box below the profile)
function _repItems(d) {
  const items = [];
  for (const m of (d && d.metars) || []) items.push({ ts: m.ts, met: true, kind: 'METAR', sub: m.auto ? 'AUTO' : m.cor ? 'COR' : '', raw: m.raw, ws: m.ws });
  for (const r of (d && d.reports) || []) items.push({ ts: r.obs_ts || r.ts, met: false, kind: r.kind, raw: r.raw, near: r.near, r });
  return items.sort((a, b) => b.ts - a.ts);
}
function _repRowHtml(i) {
  const todayMid = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
  const thisYear = new Date().getUTCFullYear();
  const dt = new Date(i.ts * 1000), hm = dt.toISOString().slice(11, 16);
  const tm = i.ts * 1000 >= todayMid ? hm
    : `${dt.getUTCDate()}.${dt.getUTCMonth() + 1}${dt.getUTCFullYear() !== thisYear ? '.' + String(dt.getUTCFullYear()).slice(2) : ''} ${hm}`;
  const r = i.r;
  const tip = i.met
    ? (i.ws ? `Windshear reported (${i.ws === 'ALL' ? 'all runways' : i.ws}) — manual METAR: windshear met during a landing or take-off between the surface and 1600 ft` : '')
    : [r.ident ? (r.kind === 'ARS' ? 'Aircraft ' : 'Reported by ') + r.ident : '',
       r.phen ? 'Phenomena: ' + r.phen : '',
       r.lo_ft != null ? `Height: ${r.lo_ft === r.hi_ft ? r.lo_ft + ' ft' : r.lo_ft + '–' + r.hi_ft + ' ft'}` : '',
       r.lat != null ? `Position ${r.lat.toFixed(2)}N ${r.lon.toFixed(2)}E` : '',
       r.obs_ts && r.obs_ts !== r.ts ? `Message ${new Date(r.ts * 1000).toISOString().slice(11, 16)} UTC` : '',
       r.near ? 'Near the airport (within the set distance, at or below 10 000 ft)' : ''].filter(Boolean).join('\n');
  return `<tr${tip ? ` title="${tip.replace(/"/g, '&quot;')}"` : ''}${i.ws || i.near ? ' class="ws-rep-hit"' : ''}>
  <td class="ws-aphist-cell ws-aphist-time">${tm}</td>
  <td class="ws-aphist-cell ws-rep-kind ${_REP_KIND_CLS[i.kind] || ''}">${i.kind}${i.sub ? ` <span class="ws-rep-sub">${i.sub}</span>` : ''}${i.near ? ' <span class="ws-rep-near">●</span>' : ''}</td>
  <td class="ws-aphist-cell ws-rep-txt">${_repHighlight(i.raw, i.met)}</td>
</tr>`;
}
let _aphRepFetched = 0;
function renderReports(d) {
  const tbody = document.getElementById('ws-aphist-table-body');
  if (!tbody) return;
  _aphLastEntries = d || {};
  const items = _repItems(d);
  const list = _aphRegFilter ? items.filter(i => _aphNormReg(i.raw).includes(_aphRegFilter)) : items;
  const nMet = list.filter(i => i.met).length, nRep = list.length - nMet, nWs = list.filter(i => i.ws).length;
  const countEl = document.getElementById('ws-aphist-count');
  if (countEl) {
    countEl.textContent = `–  ${nMet} METAR${nMet === 1 ? '' : 's'}${nWs ? ` (${nWs} with WS)` : ''} · ${nRep} report${nRep === 1 ? '' : 's'}` +
      (_aphRegFilter ? ` (search: ${list.length} of ${items.length})` : '');
    const a = d && d.archive, p = d && d.poll;
    const fmtD = t => { const x = new Date(t * 1000); return `${x.getUTCDate()}.${x.getUTCMonth() + 1}.${x.getUTCFullYear()}`; };
    countEl.title = (a && a.n ? `METAR archive: ${a.n} METARs ${fmtD(a.first)}–${fmtD(a.last)}, ${a.ws} with a windshear group` : 'METAR archive: empty so far') +
      (p ? `\nPilot reports (ilmailusaa.fi): ${!p.enabled ? 'fetching off' : p.last_ok ? 'last fetch ' + new Date(p.last_ok * 1000).toISOString().slice(11, 16) + ' UTC' : 'not fetched yet'}` +
           (p.err ? ` — last attempt failed: ${p.err}` : '') : '');
  }
  if (!list.length) {
    const msg = _aphRegFilter && items.length ? 'No messages match the search'
      : aphRepFilter === 'arch' ? 'No METAR windshear groups or pilot reports near the airport stored yet'
      : aphRepFilter === 'ws' ? 'No METAR windshear groups or pilot reports near the airport in this range'
      : 'No METARs or pilot reports stored in this range';
    tbody.innerHTML = `<tr><td colspan="3" class="ws-aphist-empty">${msg}</td></tr>`;
    return;
  }
  tbody.innerHTML = list.slice(0, 1500).map(_repRowHtml).join('');
}

// ── Windrose server buffer fetch ─────────────────────────────────────────────
async function fetchWindroseObs() {
  try {
    const r = await fetch('/api/windshear/windrose-obs');
    if (!r.ok) return;
    const obs = await r.json();
    const nowMs  = Date.now();
    let   newObs = 0;
    for (const o of obs) {
      const tsMs = o.ts * 1000;              // server sends Unix seconds; JS uses ms
      if (nowMs - tsMs > WINDROSE_HIST_MAX_AGE_MS) continue;
      if (windroseServerTsSeen.has(tsMs))            continue;  // already ingested this cycle
      windroseServerTsSeen.add(tsMs);
      recentLandingWinds.push({ dir: o.dir, spd: o.spd, alt: o.alt, ts: tsMs });
      newObs++;
    }
    // Prune seen-set: drop entries older than the hist buffer window
    const cutoff = nowMs - WINDROSE_HIST_MAX_AGE_MS;
    for (const ts of windroseServerTsSeen) {
      if (ts < cutoff) windroseServerTsSeen.delete(ts);
    }
    if (newObs > 0) drawWindrose();
  } catch (_) { /* silent */ }
}

// ── Approach history fetch ────────────────────────────────────────────────────
async function fetchApproachHistory(auto) {
  if (!approachHistoryEnabled) return;
  if (aphKind === 'rep') {
    // the reports change at most every few minutes: the 15-s refresh asks at most once a minute
    if (auto === true && Date.now() - _aphRepFetched < 55_000) return;
    try {
      const q = aphRepFilter === 'arch' ? 'hours=0&ws=1&near=1&limit=5000'
        : (aphHistDateMode ? `date=${aphHistDate}` : `hours=${aphHistWindow / 3600}`) + (aphRepFilter === 'ws' ? '&ws=1&near=1' : '');
      const r = await fetch(`/api/wx/reports?${q}`);
      if (!r.ok) return;
      const d = await r.json();
      if (aphKind !== 'rep') return;
      _aphRepFetched = Date.now();
      renderReports(d);
    } catch (_) {}
    return;
  }
  try {
    const base = aphKind === 'dep' ? '/api/windshear/departures?full=1&' : '/api/windshear/approach-history?';
    const url = aphHistDateMode ? `${base}date=${aphHistDate}` : `${base}window=${aphHistWindow}`;
    const r = await fetch(url);
    if (!r.ok) return;
    renderApproachHistory(await r.json());
  } catch (_) {}
}

// ── Stats time range button handlers ─────────────────────────────────────────
document.querySelectorAll('.ws-stats-time-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    // Clicking a range button always clears any active date selection
    wsStatsDateMode = false;
    wsStatsDate     = '';
    document.getElementById('ws-stats-date-picker').value = '';
    wsStatsRange = btn.dataset.statsRange;
    localStorage.setItem('ms_ws_stats_range', wsStatsRange);
    _syncStatsButtons();
    fetchTodayStats();
  });
});

// ── Stats calendar picker handlers ───────────────────────────────────────────
const _statsCalBtn    = document.getElementById('ws-stats-cal-btn');
const _statsDateInput = document.getElementById('ws-stats-date-picker');
const _statsDateBadge = document.getElementById('ws-stats-date-badge');

if (_statsCalBtn) {
  _statsCalBtn.addEventListener('click', () => {
    try { _statsDateInput && _statsDateInput.showPicker(); } catch (_) {}
  });
}

if (_statsDateInput) {
  _statsDateInput.addEventListener('change', e => {
    const val = e.target.value;   // YYYY-MM-DD
    if (!val) return;
    wsStatsDate     = val;
    wsStatsDateMode = true;
    _syncStatsButtons();
    fetchTodayStats();
  });
}

// Clear button inside the date badge — returns to the active range mode
if (_statsDateBadge) {
  _statsDateBadge.addEventListener('click', e => {
    if (!e.target.classList.contains('ws-stats-date-clear')) return;
    wsStatsDateMode = false;
    wsStatsDate     = '';
    if (_statsDateInput) _statsDateInput.value = '';
    _syncStatsButtons();
    fetchTodayStats();
  });
}

// Restore saved range on page load
_syncStatsButtons();

// ── Windrose Hist button ──────────────────────────────────────────────────────
const _wrHistBtn   = document.getElementById('ws-windrose-hist-btn');
const _wrHistBadge = document.getElementById('ws-windrose-hist-badge');

function _syncWrHistBtn() {
  if (!_wrHistBtn) return;
  const labels = ['', '3h', '6h'];
  _wrHistBtn.classList.toggle('active', wrHistMode > 0);
  if (_wrHistBadge) _wrHistBadge.textContent = labels[wrHistMode] || '';
}

if (_wrHistBtn) {
  _wrHistBtn.addEventListener('click', () => {
    wrHistMode = (wrHistMode + 1) % 3;
    _syncWrHistBtn();
    drawWindrose();
  });
}

// ── Windrose hist dot hover tooltip ──────────────────────────────────────────
const _wrCanvas  = document.getElementById('ws-windrose-canvas');
const _wrHistTip = document.getElementById('ws-windrose-hist-tip');

if (_wrCanvas && _wrHistTip) {
  _wrCanvas.addEventListener('mousemove', e => {
    if (wrHistDots.length === 0) { _wrHistTip.style.display = 'none'; return; }
    const rect = _wrCanvas.getBoundingClientRect();
    const mx   = e.clientX - rect.left;
    const my   = e.clientY - rect.top;
    let hit = null, best = Infinity;          // the nearest dot within its radius
    for (const dot of wrHistDots) {
      const dx = mx - dot.x, dy = my - dot.y, dd = Math.sqrt(dx*dx + dy*dy);
      if (dd <= dot.dotR + 6 && dd < best) { hit = dot; best = dd; }
    }
    if (hit) {
      _wrHistTip.textContent  = hit.label;
      _wrHistTip.style.color  = hit.color;
      _wrHistTip.style.display = 'block';
      // Position tooltip (position: fixed → viewport coordinates): right of the
      // cursor, or left of it when it would run past the right screen edge —
      // the panel sits at the right edge of the map
      const tipW = _wrHistTip.offsetWidth;
      let tipX = e.clientX + 12;
      if (tipX + tipW > window.innerWidth - 6) tipX = Math.max(6, e.clientX - 12 - tipW);
      const tipY = Math.max(4, e.clientY - 8);
      _wrHistTip.style.left = tipX + 'px';
      _wrHistTip.style.top  = tipY + 'px';
    } else {
      _wrHistTip.style.display = 'none';
    }
  });
  _wrCanvas.addEventListener('mouseleave', () => {
    _wrHistTip.style.display = 'none';
  });
}

// ── Startup ────────────────────────────────────────────────────────────────────────────────
fetchApproachState();
fetchApproachHistory();
fetchWindroseObs();
fetchTodayStats();
setInterval(fetchApproachState,   3_000);
setInterval(() => fetchApproachHistory(true), 15_000);
setInterval(fetchWindroseObs,     60_000);  // re-sync server windrose buffer every 60 s
// Approach-conditions chart data (only while the Cond view is shown)
fetchCondData();
setInterval(() => { if (windroseEnabled && wrIsChart() && !wrDate) fetchCondData(); }, 60_000);   // a chosen day: no refresh
setInterval(fetchTodayStats,       5 * 60_000);  // today's stats refresh every 5 min

// ── Page Light / Dark theme (navbar button) ─────────────────────────────────
// Called by base.html right after the theme switch: the map style follows
// (Dark ↔ Grey, Black ↔ ATC, overlay level kept), and the ILS profile and the
// wind rose / conditions chart are redrawn at once instead of on their next
// data refresh.
window.onThemeChange = function () {
  const light = pageIsLight();
  const want = currentTheme === 'atc' ? 'atc'           // the ATC style: its colours follow the theme
             : light ? 'grey' : 'dark';
  applyTheme(want);
  drawIlsProfile(lastAircraft.filter(ac => ac.in_corridor), lastShearEvents);
  drawWindrose();
};

// The ATC style: the default from 2026-11-01 (before only when chosen last time, ms_ws_style);
// Dark / Grey when that was the last choice ('meteo')
try { if (localStorage.getItem('ms_ws_style') !== 'meteo') applyTheme('atc'); } catch (_) { applyTheme('atc'); }
