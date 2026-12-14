import L from 'leaflet';
import { classMeta, classSwatch, ensurePatterns, hazardNoun, km2, patternId, rowPct } from '../lib/analisis-wilayah.js';
import { escapeHtml, formatEventDate } from '../lib/format.js';
import { landslideAgeColor, LANDSLIDE_AGES } from '../lib/symbology.js';
import { cssVar } from '../lib/theme.js';
import { SOURCE_LABELS, triangle, TriangleMarker } from './landslide.js';

// Lapisan peta fitur Analisis Wilayah: daerah di luar wilayah diredupkan, kelas
// bahaya digambar sebagai poligon yang sudah dipotong server tepat di batas wilayah
// (geometri yang sama dengan angka luas di panel), lalu batas, catatan longsor, dan
// titik pantau. Semuanya L.Path, jadi ikut tampil di medan 3D (map3d/mirror.js).

// Di atas batas kab/kota (350) dan lapisan tematik lain, di bawah label peta dasar
// (420). Di medan 3D isi kelas ditandai shaded3d: dicat di permukaan medan, di bawah
// bayangan relief, supaya bentuk medan terbaca di dalam warnanya, dan tidak memudar
// saat didekati (map3d/scene.js).
const PANES = { 'analysis-mask': 395, 'analysis-fill': 410, 'analysis-line': 412 };
// Peredup menutup seluruh kawasan yang bisa digeser di peta, dilubangi wilayahnya.
const OUTER_RING = [[-35, 60], [-35, 175], [30, 175], [30, 60]];
const MASK_OPACITY = 0.62;
const FILL_OPACITY = 0.8;
const NO_CLASS_OPACITY = 0.9;
const DIMMED_OPACITY = 0.1;
const POINT_INK = '#111c2a';

const ringsOf = (geometry) =>
  (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates).flatMap((polygon) =>
    polygon.map((ring) => ring.map(([lon, lat]) => [lat, lon])),
  );

const placeName = (text) => (text && text.trim().length >= 3 ? text.trim() : null);

function recordPopup(p, hazardId) {
  const cls = p.kelas ? classMeta(p.kelas) : null;
  const where = [placeName(p.desa) && `Desa ${placeName(p.desa)}`, placeName(p.kecamatan) && `Kec. ${placeName(p.kecamatan)}`].filter(Boolean).map(escapeHtml).join(', ');
  return `
    <div class="popup">
      <h3>Gerakan tanah · ${escapeHtml(p.tanggal ? formatEventDate(p.tanggal, p.presisi) : 'tanggal tidak dicatat')}</h3>
      ${where ? `<p class="popup-sub">${where}</p>` : ''}
      <dl class="popup-facts">
        <dt>Kelas di titik ini</dt><dd>${cls ? escapeHtml(cls.label) : '<span class="muted">Tanpa nilai raster</span>'}</dd>
        <dt>Tipe</dt><dd>${p.tipe ? escapeHtml(p.tipe) : '<span class="muted">Tidak dicatat</span>'}</dd>
        <dt>Sumber</dt><dd>${escapeHtml(SOURCE_LABELS[p.sumber] ?? p.sumber ?? 'PVMBG')}</dd>
      </dl>
      <p class="popup-source">Catatan PVMBG, Badan Geologi. Kelas dibaca dari raster ${escapeHtml(hazardNoun(hazardId))} ±550 m yang sama dengan peta ini; lokasi sebagian catatan hanya setepat desa.</p>
    </div>`;
}

// onClassClick(classId) dipanggil saat poligon kelas diklik (menyorot kelas itu).
export function createRegionAnalysisLayer({ map, onClassClick }) {
  for (const [name, zIndex] of Object.entries(PANES)) {
    if (!map.getPane(name)) map.createPane(name).style.zIndex = String(zIndex);
  }
  map.getPane('analysis-mask').style.pointerEvents = 'none';
  const maskRenderer = L.svg({ pane: 'analysis-mask', padding: 0.5 });
  const fillRenderer = L.svg({ pane: 'analysis-fill', padding: 0.5 });
  const lineRenderer = L.svg({ pane: 'analysis-line', padding: 0.5 });
  // Di pane titik analisis (460): di atas gempa, sama dengan titik cek risiko.
  const pointRenderer = L.canvas({ pane: 'analysis', padding: 0.3 });

  const base = L.layerGroup();
  const classes = L.layerGroup();
  const records = L.layerGroup();
  const points = L.layerGroup();
  const mark = L.layerGroup();
  const group = L.layerGroup([base, classes, records, points, mark]);
  const classLayers = new Map();
  const recordLayers = new Map();
  let mask = null;
  let province = null;
  let shown = null;
  let highlighted = null;
  let visibleClasses = null;
  let patterns = false;

  const container = () => map.getContainer();
  const maskColor = () => cssVar('--map-bg', container()) || '#141518';

  function classStyle(id) {
    const hidden = visibleClasses && !visibleClasses.includes(id);
    const dimmed = highlighted && highlighted !== id;
    const full = id === 'tanpa_kelas' ? NO_CLASS_OPACITY : FILL_OPACITY;
    const { color } = classMeta(id);
    return {
      stroke: !hidden && !dimmed,
      color,
      weight: 0.6,
      opacity: id === 'tanpa_kelas' ? 0 : 0.8,
      fillColor: color,
      fillOpacity: hidden ? 0 : dimmed ? DIMMED_OPACITY : full,
    };
  }
  const restyle = () => classLayers.forEach((layer, id) => layer.setStyle(classStyle(id)));

  // Pola diterapkan sebagai gaya sebaris pada elemen <path>: warna polosnya tetap di
  // options.fillColor, yang dibaca cermin 3D untuk menggambar ulang bidangnya. Bagian
  // tanpa kelas selalu berarsir; pola ketiga kelas hanya bila diminta (setPatterns).
  const applyPattern = (layer, id) => {
    if (layer._path) layer._path.style.fill = id === 'tanpa_kelas' || patterns ? `url(#${patternId(id)})` : '';
  };

  function onTone() {
    mask?.setStyle({ fillColor: maskColor() });
  }

  function clear() {
    for (const part of [base, classes, records, points, mark]) part.clearLayers();
    classLayers.clear();
    recordLayers.clear();
    mask = null;
    province = null;
    shown = null;
    highlighted = null;
    visibleClasses = null;
  }

  return {
    group,

    // data = jawaban /api/analisis-wilayah/:kode/peta; rows = baris kelas dari ringkasan
    // (luas dan persen untuk tooltip); decidingPoint = titik penentu indikasi (boleh null).
    show(data, { rows = [], decidingPoint = null, decidingLabel = 'Titik penentu indikasi' } = {}) {
      ensurePatterns();
      clear();
      shown = data;
      const rowOf = new Map(rows.map((row) => [row.id, row]));
      const regionRings = ringsOf(data.batas.geometry);

      mask = L.polygon([OUTER_RING, ...regionRings], {
        renderer: maskRenderer,
        pane: 'analysis-mask',
        stroke: false,
        fillColor: maskColor(),
        fillOpacity: MASK_OPACITY,
        fillRule: 'evenodd',
        interactive: false,
      }).addTo(base);

      for (const feature of data.kelas.features) {
        const id = feature.properties.kelas;
        const layer = L.GeoJSON.geometryToLayer(feature, { renderer: fillRenderer, pane: 'analysis-fill', shaded3d: true, ...classStyle(id), bubblingMouseEvents: false });
        if (!layer) continue;
        layer.on('add', () => applyPattern(layer, id));
        layer.bindTooltip(
          () => {
            const row = rowOf.get(id);
            const size = row ? ` · ${km2(row.km2)} km² (${rowPct(row)}%)` : '';
            return `${escapeHtml(id === 'tanpa_kelas' ? 'Tanpa kelas' : `Kelas ${classMeta(id).label.toLowerCase()}`)}${size}`;
          },
          { sticky: true, className: 'boundary-tooltip' },
        );
        layer.on('click', () => onClassClick?.(id));
        classLayers.set(id, layer);
        classes.addLayer(layer);
      }

      // Garis besar provinsi induk (disederhanakan di server), hanya untuk pandangan
      // pembuka cerita: dibuat di sini, ditampilkan lewat setContext.
      province = data.provinsi
        ? L.GeoJSON.geometryToLayer(data.provinsi, { renderer: lineRenderer, pane: 'analysis-line', fill: false, interactive: false, color: '#ffffff', opacity: 0.6, weight: 1.2, dashArray: '5 5' })
        : null;

      // Garis batas putih berselubung gelap: terbaca di peta dasar apa pun dan di atas warna kelas.
      const outline = { renderer: lineRenderer, pane: 'analysis-line', fill: false, interactive: false, lineJoin: 'round' };
      L.polygon(regionRings, { ...outline, color: 'rgb(15,16,18)', opacity: 0.85, weight: 4 }).addTo(base);
      L.polygon(regionRings, { ...outline, color: '#ffffff', opacity: 1, weight: 1.6 }).addTo(base);

      for (const feature of data.catatan.features) {
        const p = feature.properties;
        const [lon, lat] = feature.geometry.coordinates;
        const marker = new TriangleMarker([lat, lon], {
          renderer: pointRenderer,
          pane: 'analysis',
          shape: 'triangle',
          radius: 7,
          weight: 1.2,
          color: '#ffffff',
          opacity: 1,
          fillColor: landslideAgeColor(Number(p.tanggal?.slice(0, 4) ?? 0)),
          fillOpacity: 1,
        }).bindPopup(() => recordPopup(p, data.bahaya), { maxWidth: 300 });
        recordLayers.set(p.id, marker);
        records.addLayer(marker);
      }

      for (const feature of data.titik_pantau.features) {
        const p = feature.properties;
        const [lon, lat] = feature.geometry.coordinates;
        const label = p.hazard === 'acuan' ? 'Titik acuan wilayah' : `Titik pantau ${hazardNoun(p.hazard)}${p.kelas ? ` · kelas ${classMeta(p.kelas).label.toLowerCase()}` : ''}`;
        L.circleMarker([lat, lon], { renderer: pointRenderer, pane: 'analysis', radius: 5, color: '#ffffff', weight: 2, fillColor: POINT_INK, fillOpacity: 1 })
          .bindTooltip(escapeHtml(label), { className: 'boundary-tooltip' })
          .addTo(points);
      }

      if (decidingPoint) {
        L.circleMarker([decidingPoint.lat, decidingPoint.lon], {
          renderer: pointRenderer,
          pane: 'analysis',
          radius: 8,
          color: '#ffffff',
          weight: 2.5,
          fillColor: cssVar('--primary-fill') || '#2a64dc',
          fillOpacity: 1,
        })
          .bindTooltip(escapeHtml(decidingLabel), { className: 'boundary-tooltip' })
          .addTo(mark);
      }
    },

    clear,
    get shown() {
      return shown;
    },

    attach() {
      if (!map.hasLayer(group)) group.addTo(map);
      map.on('basemapchange', onTone);
    },
    detach() {
      map.off('basemapchange', onTone);
      map.removeLayer(group);
      clear();
    },

    bounds() {
      if (!shown) return null;
      return L.latLngBounds(ringsOf(shown.batas.geometry).flat());
    },

    // Sorot satu kelas (null = semua kelas tampil penuh).
    highlight(id) {
      highlighted = id;
      restyle();
    },
    get highlighted() {
      return highlighted;
    },

    // Pola di atas warna kelas (bantuan bagi yang sulit membedakan hijau dan merah).
    setPatterns(on) {
      patterns = on;
      classLayers.forEach(applyPattern);
    },

    // Garis besar provinsi sebagai konteks letak (pandangan pembuka cerita).
    setContext(on) {
      if (!province) return;
      if (on && !base.hasLayer(province)) base.addLayer(province);
      else if (!on && base.hasLayer(province)) base.removeLayer(province);
    },

    // Untuk adegan cerita: kelas mana yang tampil (null = semua) dan kelompok titik.
    setStage({ classIds = null, showRecords = true, showPoints = true } = {}) {
      visibleClasses = classIds;
      restyle();
      for (const [part, on] of [[records, showRecords], [points, showPoints], [mark, showPoints]]) {
        if (on && !group.hasLayer(part)) group.addLayer(part);
        else if (!on && group.hasLayer(part)) group.removeLayer(part);
      }
    },

    record: (id) => recordLayers.get(id) ?? null,
  };
}

// Blok legenda peta: kelas dengan pola dan luasnya (angka yang sama dengan panel),
// simbol catatan longsor, dan titik pantau.
export function analysisLegend({ rows, hazardId, hasRecords, hasPoints }) {
  const classRows = (rows ?? [])
    .map((row) => `<div class="legend-row aw-legend-row">${classSwatch(row.id)}<span>${escapeHtml(row.label)}</span><span class="aw-legend-num">${km2(row.km2)} km² · ${rowPct(row)}%</span></div>`)
    .join('');
  const recordRows = hasRecords ? LANDSLIDE_AGES.map((age) => `<div class="legend-row">${triangle(age.color)}Catatan longsor ${age.label}</div>`).join('') : '';
  const pointRows = hasPoints
    ? `<div class="legend-row"><span class="aw-dot"></span>Titik pantau indikasi</div>
       <div class="legend-row"><span class="aw-dot aw-dot--deciding"></span>Titik penentu indikasi</div>`
    : '';
  return `
    ${classRows || '<p class="legend-note">Kelas bahaya belum tersedia untuk wilayah ini.</p>'}
    ${recordRows}${pointRows}
    <p class="legend-note">Kelas bahaya ${escapeHtml(hazardNoun(hazardId))} InaRISK BNPB pada raster ±550 m, dipotong di batas wilayah. Tanpa kelas = indeks nol atau tanpa nilai, tidak berarti aman.</p>`;
}
