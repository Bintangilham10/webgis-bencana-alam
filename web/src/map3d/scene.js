import 'maplibre-gl/dist/maplibre-gl.css';
import { Map as GlMap, Marker, Popup, setWorkerUrl } from 'maplibre-gl';
// MapLibre 6 mencari berkas worker lewat import.meta.url, yang tidak cocok dengan
// hasil bundel Vite; alamatnya diberikan langsung.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { reliefColorExpression } from './relief-colors.js';

setWorkerUrl(workerUrl);

// Tampilan medan 3D: MapLibre menggambar ulang isi peta Leaflet (dari
// map3d/mirror.js) di atas model elevasi. Modul ini dimuat hanya saat tombol 3D
// ditekan (±290 kB terkompresi ditambah worker), jadi tidak membebani halaman awal.
//
// Elevasi: Terrain Tiles di AWS (format Terrarium). Di Indonesia sumbernya SRTM
// ±30 m, jadi ubin di atas zoom 13 tidak menambah rincian.
const DEM_SOURCE = {
  type: 'raster-dem',
  tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
  encoding: 'terrarium',
  tileSize: 256,
  maxzoom: 13,
};

// Urutan raster mengikuti pane Leaflet, dalam tiga kelompok: peta dasar (tilePane),
// lalu warna elevasi, lalu raster tematik (peta rawan, hujan) yang ikut berbayang,
// lalu bayangan relief, dan label peta dasar di atasnya.
const BASE_MAX_Z = 200;
const SHADED_MAX_Z = 400;
// Kanvas faktor di pane 405 termasuk raster tematik agar ikut berbayang
// dan tidak pudar seperti label.
const groupOf = ({ z, canvas }) => (z <= BASE_MAX_Z ? 0 : canvas || z <= SHADED_MAX_Z ? 1 : 2);
const MAX_PITCH = 75;
const ORBIT_DEG_PER_MS = 0.006;
const HIT_TOLERANCE_PX = 4;
const TRIANGLE_PREFIX = 'segitiga|';

// Langit dan kabut jarak mengikuti nada peta dasar; warnanya polos dan dekat
// dengan latar peta 2D supaya tepi jauh medan menyatu dengan latar.
const TONES = {
  dark: { background: '#141518', sky: '#101114', horizon: '#1d2025', fog: '#17191d', shadow: '#000000', highlight: 'rgba(214, 224, 238, 0.6)' },
  light: { background: '#e4e6e9', sky: '#d3dae3', horizon: '#eceef1', fog: '#e4e6e9', shadow: 'rgba(43, 52, 64, 0.85)', highlight: '#ffffff' },
};

const skyOf = (tone) => ({
  'sky-color': tone.sky,
  'horizon-color': tone.horizon,
  'fog-color': tone.fog,
  'sky-horizon-blend': 0.7,
  'horizon-fog-blend': 0.8,
  'fog-ground-blend': 0.75,
  'atmosphere-blend': 0,
});

// Bayangan relief lebih kuat dari jauh (bentuk pulau dan palung), lebih halus dari dekat.
const hillshadeOf = (tone) => ({
  'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 8, 0.55, 12, 0.45],
  'hillshade-shadow-color': tone.shadow,
  'hillshade-highlight-color': tone.highlight,
  'hillshade-accent-color': tone.shadow,
  'hillshade-illumination-direction': 315,
  'hillshade-illumination-anchor': 'map',
});

// Warna elevasi untuk peta dasar kanvas (lihat tint di map3d/mirror.js); warnanya
// ada di map3d/relief-colors.js, bersama legendanya. Dari dekat warna elevasi
// menipis supaya jalan dan permukiman di peta dasar terbaca.
const RELIEF_OPACITY = ['interpolate', ['linear'], ['zoom'], 7, 0.9, 11, 0.6, 13, 0.4];

// Isian bidang tematik (indikasi per kab/kota, peringatan, batas) menutupi relief
// saat didekati, jadi dipudarkan menurut zoom; garis tepinya tetap. Bidang hasil
// analisis (pane di atas 400, mis. radius cek risiko) tidak dipudarkan.
const THEMATIC_FILL_OPACITY = ['interpolate', ['linear'], ['zoom'], 5, ['get', 'fo'], 8, ['*', ['get', 'fo'], 0.7], 10, ['*', ['get', 'fo'], 0.45], 12, ['*', ['get', 'fo'], 0.22]];
// Label peta dasar ikut tertarik mengikuti lereng. Dari jauh, saat relief diperbesar
// banyak, tulisannya tidak terbaca lagi, jadi disembunyikan sampai zoom wilayah.
const labelOpacity = (opacity) => ['interpolate', ['linear'], ['zoom'], 6.4, 0, 7.4, opacity];

// Semua garis, bidang, dan titik dari peta Leaflet ada di satu sumber GeoJSON;
// gayanya dibawa tiap fitur (c/o/w = warna, opasitas, tebal garis; fc/fo = isi;
// d = jenis garis; g = jenis geometri; z = urutan pane Leaflet; s = 1 untuk bidang
// yang dicat di permukaan medan).
const kind = (g) => ['==', ['get', 'g'], g];
const onSurface = ['==', ['get', 's'], 1];
const fillFilter = (...when) => ['all', kind('a'), ['>', ['get', 'fo'], 0], ...when];
const linePaint = { 'line-color': ['get', 'c'], 'line-opacity': ['get', 'o'], 'line-width': ['get', 'w'] };
const lineLayer = (id, dash, extra = {}) => ({
  id,
  type: 'line',
  source: 'cermin',
  filter: ['all', ['!', kind('p')], ['>', ['get', 'w'], 0], ['==', ['get', 'd'], dash]],
  layout: { 'line-join': 'round', 'line-cap': extra.cap ?? 'round', 'line-sort-key': ['get', 'z'] },
  paint: { ...linePaint, ...(extra.dasharray ? { 'line-dasharray': extra.dasharray } : {}) },
});

// Isian tematik digambar di bawah bayangan relief, jadi warnanya ikut berbayang
// seperti dicat di permukaan medan.
const THEMATIC_FILL = {
  id: 'cermin-bidang-dasar',
  type: 'fill',
  source: 'cermin',
  filter: fillFilter(['<=', ['get', 'z'], SHADED_MAX_Z], ['!', onSurface]),
  layout: { 'fill-sort-key': ['get', 'z'] },
  paint: { 'fill-color': ['get', 'fc'], 'fill-opacity': THEMATIC_FILL_OPACITY, 'fill-antialias': false },
};

// Bidang yang menjadi pokok tampilan (kelas bahaya analisis wilayah, ditandai
// options.shaded3d pada lapisan Leaflet-nya) juga di bawah bayangan relief, supaya
// bentuk medan terbaca di dalam warnanya. Bedanya dengan isian tematik: tidak
// dipudarkan menurut zoom, karena warnanya yang sedang dibaca.
const SURFACE_FILL = {
  id: 'cermin-bidang-permukaan',
  type: 'fill',
  source: 'cermin',
  filter: fillFilter(onSurface),
  layout: { 'fill-sort-key': ['get', 'z'] },
  paint: { 'fill-color': ['get', 'fc'], 'fill-opacity': ['get', 'fo'], 'fill-antialias': false },
};

const MIRROR_LAYERS = [
  {
    id: 'cermin-bidang',
    type: 'fill',
    source: 'cermin',
    filter: fillFilter(['>', ['get', 'z'], SHADED_MAX_Z], ['!', onSurface]),
    layout: { 'fill-sort-key': ['get', 'z'] },
    paint: { 'fill-color': ['get', 'fc'], 'fill-opacity': ['get', 'fo'], 'fill-antialias': false },
  },
  lineLayer('cermin-garis', 0),
  lineLayer('cermin-putus', 1, { cap: 'butt', dasharray: [2.4, 2.4] }),
  lineLayer('cermin-titik-titik', 2, { dasharray: [0.1, 2.2] }),
  {
    id: 'cermin-titik',
    type: 'circle',
    source: 'cermin',
    filter: ['all', kind('p'), ['!=', ['get', 'shape'], 'triangle']],
    layout: { 'circle-sort-key': ['get', 'z'] },
    paint: {
      'circle-radius': ['get', 'r'],
      'circle-color': ['get', 'fc'],
      'circle-opacity': ['get', 'fo'],
      'circle-stroke-color': ['get', 'c'],
      'circle-stroke-width': ['get', 'w'],
      'circle-stroke-opacity': ['get', 'o'],
    },
  },
  {
    id: 'cermin-segitiga',
    type: 'symbol',
    source: 'cermin',
    filter: ['all', kind('p'), ['==', ['get', 'shape'], 'triangle']],
    layout: {
      // Gambar segitiga dibuat saat diminta (styleimagemissing) dari warna di namanya.
      'icon-image': ['concat', TRIANGLE_PREFIX, ['get', 'fc'], '|', ['get', 'c']],
      'icon-size': ['/', ['get', 'r'], 6],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
  },
];
const HIT_LAYERS = [THEMATIC_FILL, SURFACE_FILL, ...MIRROR_LAYERS].map((layer) => layer.id);

function triangleImage(fill, stroke) {
  const ratio = 2;
  const size = 16 * ratio;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  ctx.beginPath();
  ctx.moveTo(8, 2.5);
  ctx.lineTo(14, 13);
  ctx.lineTo(2, 13);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = stroke;
  ctx.stroke();
  return { image: ctx.getImageData(0, 0, size, size), options: { pixelRatio: ratio } };
}

// Kelas dan gaya yang dipasang Leaflet untuk menempatkan elemen di petanya.
const LEAFLET_ONLY = ['leaflet-zoom-animated', 'leaflet-zoom-hide'];
function cloneForScene(source) {
  const copy = source.cloneNode(true);
  copy.classList.remove(...LEAFLET_ONLY);
  copy.style.transform = '';
  copy.style.zIndex = '';
  copy.removeAttribute('id');
  return copy;
}

const markerState = (el) => `${el.className}|${el.firstElementChild?.className ?? ''}|${el.firstElementChild?.style.cssText ?? ''}|${el.style.opacity}`;

function plainText(content) {
  if (typeof content !== 'string') return '';
  const box = document.createElement('div');
  box.innerHTML = content;
  return box.textContent.trim();
}

// Geseran label tetap terhadap titiknya, menurut arah tooltip Leaflet.
const LABEL_SHIFT = {
  top: 'translate(-50%, -100%)',
  bottom: 'translate(-50%, 0)',
  left: 'translate(-100%, -50%)',
  right: 'translate(0, -50%)',
  center: 'translate(-50%, -50%)',
};

export function createScene({ container, view, tone: toneName, exaggeration, events = {} }) {
  let tone = TONES[toneName] ?? TONES.dark;
  let toneKey = toneName in TONES ? toneName : 'dark';
  let relief = exaggeration;

  const map = new GlMap({
    container,
    style: {
      version: 8,
      sources: {
        dem: DEM_SOURCE,
        // Sumber terpisah untuk bayangan: memakai sumber yang sama dengan medan
        // membuat MapLibre memuat ubin elevasi pada zoom yang kurang rinci.
        'dem-bayangan': DEM_SOURCE,
        cermin: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      },
      layers: [
        { id: 'latar', type: 'background', paint: { 'background-color': tone.background } },
        {
          id: 'warna-elevasi',
          type: 'color-relief',
          source: 'dem-bayangan',
          layout: { visibility: 'none' },
          paint: { 'color-relief-color': reliefColorExpression(toneKey), 'color-relief-opacity': RELIEF_OPACITY },
        },
        THEMATIC_FILL,
        SURFACE_FILL,
        { id: 'bayangan', type: 'hillshade', source: 'dem-bayangan', paint: hillshadeOf(tone) },
        ...MIRROR_LAYERS,
      ],
      terrain: { source: 'dem', exaggeration: relief },
      sky: skyOf(tone),
    },
    center: view.center,
    zoom: view.zoom,
    pitch: 0,
    bearing: 0,
    minZoom: 2,
    maxZoom: 17,
    maxPitch: MAX_PITCH,
    attributionControl: false,
    canvasContextAttributes: { antialias: true },
  });
  map.setPadding(view.padding);

  const ready = new Promise((resolve, reject) => {
    map.once('load', resolve);
    map.once('style.load', resolve);
    map.once('error', (event) => {
      if (!map.isStyleLoaded()) reject(event.error ?? new Error('Gaya peta 3D gagal dimuat'));
    });
  });

  // Keadaan muat di atribut data-state wadahnya ("memuat" atau "siap"), supaya uji
  // otomatis tahu kapan semua ubin di tampilan selesai digambar.
  const setState = (state) => {
    container.dataset.state = state;
  };
  setState('memuat');
  map.on('idle', () => setState('siap'));
  map.on('dataloading', () => setState('memuat'));
  map.on('movestart', () => setState('memuat'));

  map.on('styleimagemissing', ({ id }) => {
    if (!id.startsWith(TRIANGLE_PREFIX) || map.hasImage(id)) return;
    const [, fill, stroke] = id.split('|');
    const { image, options } = triangleImage(fill, stroke);
    map.addImage(id, image, options);
  });

  // Ubin yang gagal (server peta rawan BNPB kadang tidak menjawab) dilaporkan per
  // sumber; galat lain cukup dicatat.
  map.on('error', (event) => {
    if (event.sourceId) events.onTileError?.(event.sourceId);
    else console.warn('Medan 3D:', event.error?.message ?? event);
  });

  // ---------- Raster ----------
  const rasters = new Map();
  // Jangkar tiap kelompok raster: lapisan yang tepat di atas kelompok itu.
  const RASTER_ANCHORS = ['warna-elevasi', THEMATIC_FILL.id, MIRROR_LAYERS[0].id];
  const rasterOpacity = (record) => (groupOf(record) === 2 ? labelOpacity(record.opacity) : record.opacity);
  let tintShown = false;
  // Setiap gambar baru (termasuk sorotan dalam cerita) punya kanvas sendiri.
  const rasterKey = (r) => r.canvas ?? `${r.tiles.join(' ')}|${r.tileSize}|${r.minzoom}|${r.maxzoom}|${r.resampling}|${r.z}`;
  const dropRaster = (id) => {
    if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(id)) map.removeSource(id);
    rasters.delete(id);
  };

  function syncRasters(records) {
    const wanted = new Map(records.map((record) => [record.id, record]));
    for (const [id, old] of rasters) {
      if (!wanted.has(id) || old.key !== rasterKey(wanted.get(id))) dropRaster(id);
    }
    records.forEach((record, index) => {
      const old = rasters.get(record.id);
      if (old) {
        if (old.opacity !== record.opacity) {
          map.setPaintProperty(record.id, 'raster-opacity', rasterOpacity(record));
          old.opacity = record.opacity;
        }
        return;
      }
      const group = groupOf(record);
      // Disisipkan di bawah raster berikutnya (urutan pane) yang sudah terpasang
      // dalam kelompok yang sama; kalau tidak ada, di bawah jangkar kelompoknya.
      const above = records.slice(index + 1).find((next) => rasters.has(next.id) && groupOf(next) === group);
      map.addSource(record.id, record.canvas ? {
        type: 'canvas',
        canvas: record.canvas,
        coordinates: record.coordinates,
        animate: false,
      } : {
        type: 'raster',
        tiles: record.tiles,
        tileSize: record.tileSize,
        minzoom: record.minzoom,
        maxzoom: record.maxzoom,
      });
      map.addLayer(
        {
          id: record.id,
          type: 'raster',
          source: record.id,
          paint: { 'raster-opacity': rasterOpacity(record), 'raster-resampling': record.resampling, 'raster-fade-duration': 200 },
        },
        above?.id ?? RASTER_ANCHORS[group],
      );
      rasters.set(record.id, { key: rasterKey(record), opacity: record.opacity });
    });
    // Warna elevasi hanya untuk peta dasar polos yang mengizinkannya.
    const tinted = records.some((record) => record.tint);
    if (tinted !== tintShown) {
      tintShown = tinted;
      map.setLayoutProperty('warna-elevasi', 'visibility', tinted ? 'visible' : 'none');
    }
  }

  // ---------- Garis, bidang, titik ----------
  let vectorSignature = '';
  function syncVectors(features, signature) {
    if (signature === vectorSignature) return;
    vectorSignature = signature;
    map.getSource('cermin').setData({ type: 'FeatureCollection', features });
  }

  // ---------- Penanda ----------
  // Elemen penanda Leaflet disalin apa adanya, jadi simbolnya (cakram gempa,
  // kerucut gunung api, pin fasilitas) sama persis dengan peta 2D.
  const markers = new Map();

  function addMarker(layer) {
    const source = layer.getElement();
    if (!source) return;
    const icon = cloneForScene(source);
    const tooltip = layer.getTooltip?.();
    if (tooltip && !tooltip.options.permanent && !icon.title) icon.title = plainText(tooltip.getContent());
    icon.addEventListener('click', (event) => {
      event.stopPropagation();
      events.onMarkerClick?.(layer, event);
    });
    icon.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') events.onMarkerKey?.(layer, event);
    });
    const wrap = document.createElement('div');
    wrap.className = 'map3d-marker';
    wrap.style.zIndex = String(Math.round((layer.options.zIndexOffset ?? 0) / 10));
    wrap.append(icon);
    const position = layer.getLatLng();
    const marker = new Marker({ element: wrap, anchor: 'top-left' }).setLngLat([position.lng, position.lat]).addTo(map);
    // Yang bisa difokus adalah salinan ikonnya (sudah bertabindex), bukan pembungkusnya.
    wrap.removeAttribute('tabindex');
    wrap.removeAttribute('aria-label');
    wrap.setAttribute('role', 'presentation');
    const onMove = ({ latlng }) => marker.setLngLat([latlng.lng, latlng.lat]);
    layer.on('move', onMove);
    markers.set(layer, { marker, icon, source, state: markerState(source), off: () => layer.off('move', onMove) });
  }

  function dropMarker(layer) {
    const entry = markers.get(layer);
    entry.off();
    entry.marker.remove();
    markers.delete(layer);
  }

  function syncMarkers(layers) {
    const wanted = new Set(layers);
    for (const layer of [...markers.keys()]) {
      // Leaflet membuat elemen baru saat ikon diganti (setIcon); salinannya dibuat ulang.
      if (!wanted.has(layer) || markers.get(layer).source !== layer.getElement()) dropMarker(layer);
    }
    for (const layer of layers) {
      const entry = markers.get(layer);
      if (!entry) {
        addMarker(layer);
        continue;
      }
      // Status yang berubah di peta 2D (sedang dimuat, diredupkan, disorot, memudar).
      const state = markerState(entry.source);
      if (state === entry.state) continue;
      entry.state = state;
      entry.icon.className = entry.source.className;
      entry.icon.classList.remove(...LEAFLET_ONLY);
      entry.icon.style.opacity = entry.source.style.opacity;
      const inner = entry.source.firstElementChild;
      if (inner && entry.icon.firstElementChild) {
        entry.icon.firstElementChild.className = inner.className;
        entry.icon.firstElementChild.style.cssText = inner.style.cssText;
      }
    }
  }

  // ---------- Label tetap (tooltip permanen) ----------
  const labels = new Map();

  function syncLabels(tooltips) {
    const wanted = new Set(tooltips);
    for (const [tooltip, marker] of labels) {
      if (wanted.has(tooltip)) continue;
      marker.remove();
      labels.delete(tooltip);
    }
    for (const tooltip of tooltips) {
      const source = tooltip.getElement();
      const position = tooltip.getLatLng();
      if (labels.has(tooltip) || !source || !position) continue;
      const label = cloneForScene(source);
      // offset Leaflet bisa berupa L.Point atau pasangan [x, y].
      const offset = tooltip.options.offset;
      const dx = offset?.x ?? offset?.[0] ?? 0;
      const dy = offset?.y ?? offset?.[1] ?? 0;
      label.style.transform = `${LABEL_SHIFT[tooltip.options.direction] ?? LABEL_SHIFT.center} translate(${dx}px, ${dy}px)`;
      label.style.opacity = '1';
      const wrap = document.createElement('div');
      wrap.className = 'map3d-marker map3d-label';
      wrap.append(label);
      labels.set(tooltip, new Marker({ element: wrap, anchor: 'top-left' }).setLngLat([position.lng, position.lat]).addTo(map));
      wrap.removeAttribute('tabindex');
      wrap.setAttribute('aria-hidden', 'true');
    }
  }

  // ---------- Klik, kursor, elevasi ----------
  const hitBox = ({ x, y }) => [
    [x - HIT_TOLERANCE_PX, y - HIT_TOLERANCE_PX],
    [x + HIT_TOLERANCE_PX, y + HIT_TOLERANCE_PX],
  ];
  const hitAt = (point) => map.queryRenderedFeatures(hitBox(point), { layers: HIT_LAYERS }).find((f) => f.properties.i === 1);

  map.on('click', (event) => {
    const feature = events.isPicking?.() ? null : hitAt(event.point);
    if (feature) events.onFeatureClick?.(feature.properties.id, event.lngLat, event.originalEvent);
    else events.onClick?.(event.lngLat, event.originalEvent);
  });
  map.on('contextmenu', (event) => events.onContextMenu?.(event.lngLat, event.originalEvent));

  // Elevasi yang dilaporkan MapLibre sudah dikalikan pembesaran relief.
  const elevationAt = (lngLat) => {
    const value = map.queryTerrainElevation(lngLat);
    return value == null ? null : value / relief;
  };

  let pointerFrame = 0;
  map.on('mousemove', (event) => {
    if (pointerFrame) return;
    pointerFrame = requestAnimationFrame(() => {
      pointerFrame = 0;
      map.getCanvas().style.cursor = !events.isPicking?.() && hitAt(event.point) ? 'pointer' : '';
      events.onPointer?.({ elevation: elevationAt(event.lngLat), lngLat: event.lngLat });
    });
  });
  // Tanpa kursor (layar sentuh): elevasi di tengah tampilan.
  const reportCamera = () =>
    events.onCamera?.({ bearing: map.getBearing(), pitch: map.getPitch(), zoom: map.getZoom(), centerElevation: elevationAt(map.getCenter()) });
  map.on('move', reportCamera);
  map.on('idle', reportCamera);

  // ---------- Putar keliling ----------
  let orbitFrame = 0;
  let orbitLast = 0;
  function orbitStep(now) {
    map.setBearing(map.getBearing() + (now - orbitLast) * ORBIT_DEG_PER_MS);
    orbitLast = now;
    orbitFrame = requestAnimationFrame(orbitStep);
  }
  function setOrbit(active) {
    cancelAnimationFrame(orbitFrame);
    orbitFrame = 0;
    if (active) {
      orbitLast = performance.now();
      orbitFrame = requestAnimationFrame(orbitStep);
    }
    events.onOrbit?.(active);
  }
  // Begitu pengguna memegang peta, putaran otomatis berhenti.
  for (const type of ['mousedown', 'touchstart', 'wheel']) {
    map.on(type, () => {
      if (orbitFrame) setOrbit(false);
    });
  }

  // ---------- Popup ----------
  let popup = null;

  return {
    ready,
    sync({ rasters: records, markers: markerLayers, labels: tooltips, features, signature }) {
      syncRasters(records);
      syncVectors(features, signature);
      syncMarkers(markerLayers);
      syncLabels(tooltips);
    },
    view: () => ({ center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() }),
    // Gerakan tidak wajib: MapLibre langsung melompat bila pengguna meminta gerakan dikurangi.
    flyTo: ({ center, zoom, pitch = map.getPitch() }) => map.flyTo({ center, zoom, pitch, speed: 1.3, maxDuration: 2600, essential: false }),
    tilt: (pitch, duration = 1100) => map.easeTo({ pitch, duration, essential: false }),
    zoomBy: (delta) => map.easeTo({ zoom: map.getZoom() + delta, duration: 250 }),
    faceNorth: () => map.easeTo({ bearing: 0, duration: 500 }),
    // Tanpa perubahan tidak ada yang dilakukan, jadi aman dipanggil tiap perpindahan.
    setPadding(padding) {
      const current = map.getPadding();
      if (['left', 'top', 'right', 'bottom'].some((side) => current[side] !== padding[side])) map.setPadding(padding);
    },
    setRelief(value) {
      relief = value;
      map.setTerrain({ source: 'dem', exaggeration: value });
    },
    setTone(name) {
      tone = TONES[name] ?? TONES.dark;
      toneKey = name in TONES ? name : 'dark';
      map.setPaintProperty('latar', 'background-color', tone.background);
      map.setPaintProperty('warna-elevasi', 'color-relief-color', reliefColorExpression(toneKey));
      for (const [key, value] of Object.entries(hillshadeOf(tone))) map.setPaintProperty('bayangan', key, value);
      map.setSky(skyOf(tone));
    },
    setOrbit,
    get orbiting() {
      return orbitFrame !== 0;
    },
    // Isi popup Leaflet (elemen aslinya) ditampilkan di titik yang sama.
    showPopup(lngLat, node, onClose) {
      popup?.remove();
      popup = new Popup({ closeButton: true, closeOnClick: false, maxWidth: 'none', offset: 14, className: 'map3d-popup', focusAfterOpen: false })
        .setLngLat(lngLat)
        .setDOMContent(node)
        .addTo(map);
      const current = popup;
      current.on('close', () => {
        if (popup === current) popup = null;
        onClose();
      });
    },
    hidePopup() {
      const current = popup;
      popup = null;
      current?.remove();
    },
    destroy() {
      setOrbit(false);
      cancelAnimationFrame(pointerFrame);
      for (const layer of [...markers.keys()]) dropMarker(layer);
      for (const marker of labels.values()) marker.remove();
      labels.clear();
      popup?.remove();
      map.remove();
    },
  };
}
