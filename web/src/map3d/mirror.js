import L from 'leaflet';

// Cermin isi peta Leaflet untuk tampilan medan 3D (map3d/scene.js).
//
// Peta Leaflet tetap menjadi satu-satunya sumber keadaan: lapisan mana yang
// menyala, penanda apa yang tampil, popup apa yang terbuka. Tampilan 3D tidak
// punya daftar lapisan sendiri; modul ini membaca apa pun yang sedang ada di peta
// Leaflet dan menerjemahkannya menjadi bahan yang bisa digambar MapLibre:
//   - lapisan ubin XYZ biasa (peta dasar, label, hujan satelit) -> sumber raster;
//   - raster lain yang membawa options.terrain3d (InaRISK, ZKGT, kanvas faktor);
//   - garis, bidang, dan titik (L.Path) -> satu kumpulan GeoJSON bergaya;
//   - penanda (L.Marker) dan label tetap (tooltip permanen) -> elemen HTML.
// Lapisan baru yang didaftarkan di main.js dengan jenis di atas ikut tampil di 3D
// tanpa kode tambahan. Yang tidak bisa dicerminkan dilewati (lihat supports()).
// Bidang dengan options.shaded3d (kelas bahaya analisis wilayah) digambar di
// permukaan medan, di bawah bayangan relief, tanpa dipudarkan (lihat scene.js).

const DEFAULT_PANE_Z = 400;
const CIRCLE_STEPS = 48;

const stamp = (layer) => L.stamp(layer);

// z-index pane Leaflet menentukan urutan tumpukan, sama seperti di peta 2D.
// Ribuan bentuk berbagi beberapa pane saja, jadi hasilnya diingat per pane dan
// dikosongkan tiap potret (snapshot).
let paneZCache = new Map();
function paneZ(layer) {
  let pane = null;
  try {
    pane = layer.getPane();
  } catch {
    // Lapisan sedang dilepas dari peta.
  }
  if (!pane) return DEFAULT_PANE_Z;
  if (!paneZCache.has(pane)) {
    const z = Number.parseInt(getComputedStyle(pane).zIndex, 10);
    paneZCache.set(pane, Number.isFinite(z) ? z : DEFAULT_PANE_Z);
  }
  return paneZCache.get(pane);
}

// ---------- Raster ----------

// Lapisan ubin yang menggambar sendiri (mis. awan Himawari-9 di kanvas) atau
// menyusun URL sendiri tidak bisa diwakili daftar URL ubin.
const isPlainTileLayer = (layer) =>
  layer instanceof L.TileLayer &&
  !layer.wmsParams &&
  layer.createTile === L.TileLayer.prototype.createTile &&
  layer.getTileUrl === L.TileLayer.prototype.getTileUrl &&
  !layer.options.tms &&
  !layer.options.zoomOffset;

function tileRecord(layer) {
  const options = layer.options;
  // {z}/{x}/{y} dipertahankan untuk MapLibre; variabel lain (waktu citra, nama
  // layanan) diisi dari options seperti yang dilakukan Leaflet.
  const fill = (s) => L.Util.template(layer._url, { ...options, s, r: '', z: '{z}', x: '{x}', y: '{y}' });
  const subdomains = typeof options.subdomains === 'string' ? options.subdomains.split('') : options.subdomains;
  let tiles;
  try {
    tiles = /\{s\}/.test(layer._url) ? subdomains.map(fill) : [fill('')];
  } catch {
    return null;
  }
  const size = typeof options.tileSize === 'number' ? options.tileSize : 256;
  return {
    id: `ubin-${stamp(layer)}`,
    tiles,
    tileSize: size,
    minzoom: Math.max(0, options.minNativeZoom ?? 0),
    maxzoom: options.maxNativeZoom ?? options.maxZoom ?? 19,
    opacity: options.opacity ?? 1,
    resampling: 'linear',
    z: paneZ(layer),
    // Peta dasar polos yang boleh diwarnai menurut elevasi (options.relief3d).
    tint: options.relief3d === true,
  };
}

function hintedRecord(layer) {
  const hint = layer.options.terrain3d;
  if (hint.canvas) {
    const bounds = layer.getBounds();
    // MapLibre membaca sudut mulai dari kiri atas, searah jarum jam.
    const coordinates = [bounds.getNorthWest(), bounds.getNorthEast(), bounds.getSouthEast(), bounds.getSouthWest()].map(({ lng, lat }) => [lng, lat]);
    return {
      id: `kanvas-${stamp(layer)}`,
      canvas: hint.canvas,
      coordinates,
      opacity: layer.options.opacity ?? 1,
      resampling: 'nearest',
      z: paneZ(layer),
    };
  }
  return {
    id: `raster-${stamp(layer)}`,
    tiles: hint.tiles,
    tileSize: hint.tileSize ?? 256,
    minzoom: hint.minzoom ?? 0,
    maxzoom: hint.maxzoom ?? 12,
    opacity: layer.options.opacity ?? 1,
    resampling: hint.resampling ?? 'linear',
    z: paneZ(layer),
  };
}

// ---------- Garis, bidang, titik ----------

// Warna Leaflet bisa berupa nama, hex, atau var(--…); MapLibre butuh nilai jadi.
// Elemen uji berada di dalam peta supaya variabel CSS mengikuti nada peta dasar.
function createColorResolver(container) {
  const probe = document.createElement('span');
  probe.style.display = 'none';
  container.append(probe);
  let cache = new Map();
  return {
    resolve(value) {
      if (!value) return null;
      if (cache.has(value)) return cache.get(value);
      probe.style.color = '';
      probe.style.color = value;
      const color = probe.style.color ? getComputedStyle(probe).color : null;
      cache.set(value, color);
      return color;
    },
    reset() {
      cache = new Map();
    },
    remove: () => probe.remove(),
  };
}

const dashKind = (dash) => {
  if (!dash || dash === 'none') return 0;
  const first = Number.parseFloat(Array.isArray(dash) ? dash[0] : String(dash));
  // Titik-titik (mis. "2 9" pada rute tercepat) dibedakan dari garis putus-putus.
  return first <= 3 ? 2 : 1;
};

// Gaya jadi sebuah L.Path. Garis SVG bisa diwarnai lewat kelas CSS (sesar,
// lempeng), jadi dibaca dari elemennya; bentuk di kanvas dibaca dari options.
function pathStyle(layer, colors) {
  const o = layer.options;
  const el = layer._path;
  if (el instanceof SVGElement) {
    const cs = getComputedStyle(el);
    const stroke = cs.stroke !== 'none' && o.stroke !== false;
    const fill = cs.fill !== 'none' && o.fill !== false;
    // Isi berpola (arsiran peringatan cuaca) diganti warna polos lapisannya.
    const fillColor = fill ? (cs.fill.startsWith('url') ? colors.resolve(o.fillColor || o.color) : cs.fill) : null;
    return {
      c: stroke ? cs.stroke : null,
      o: stroke ? Number.parseFloat(cs.strokeOpacity) : 0,
      w: stroke ? Number.parseFloat(cs.strokeWidth) : 0,
      d: dashKind(cs.strokeDasharray),
      fc: fillColor,
      fo: fillColor ? Number.parseFloat(cs.fillOpacity) : 0,
    };
  }
  const stroke = o.stroke !== false && o.weight > 0;
  const fillColor = o.fill ? colors.resolve(o.fillColor || o.color) : null;
  return {
    c: stroke ? colors.resolve(o.color) : null,
    o: stroke ? (o.opacity ?? 1) : 0,
    w: stroke ? o.weight : 0,
    d: dashKind(o.dashArray),
    fc: fillColor,
    fo: fillColor ? (o.fillOpacity ?? 0.2) : 0,
  };
}

// L.Circle berjari-jari meter (mis. lingkaran akurasi lokasi) menjadi poligon.
function circlePolygon(center, radiusM) {
  const ring = [];
  const lat = (center.lat * Math.PI) / 180;
  for (let i = 0; i <= CIRCLE_STEPS; i++) {
    const a = (i / CIRCLE_STEPS) * 2 * Math.PI;
    ring.push([
      center.lng + ((radiusM * Math.cos(a)) / (111_320 * Math.cos(lat))),
      center.lat + (radiusM * Math.sin(a)) / 110_574,
    ]);
  }
  return { type: 'Polygon', coordinates: [ring] };
}

// Geometri dihitung sekali per bentuk dan dihitung ulang hanya bila koordinatnya
// diganti (setLatLngs/setLatLng membuat objek baru).
const geometries = new WeakMap();
function pathGeometry(layer) {
  const point = layer instanceof L.CircleMarker;
  const ref = point ? layer.getLatLng() : layer.getLatLngs();
  const radius = layer instanceof L.Circle ? layer.getRadius() : 0;
  const cached = geometries.get(layer);
  if (cached && cached.ref === ref && cached.radius === radius) return cached;
  let geometry;
  if (layer instanceof L.Circle) geometry = circlePolygon(ref, radius);
  else if (point) geometry = { type: 'Point', coordinates: [ref.lng, ref.lat] };
  else geometry = layer.toGeoJSON(6).geometry;
  const entry = { ref, radius, geometry, version: (cached?.version ?? 0) + 1 };
  geometries.set(layer, entry);
  return entry;
}

function pathFeature(layer, colors) {
  const { geometry, version } = pathGeometry(layer);
  const style = pathStyle(layer, colors);
  if (!(style.w > 0 && style.o > 0) && !(style.fo > 0)) return null;
  const id = stamp(layer);
  const point = geometry.type === 'Point';
  const properties = {
    id,
    // Jenis geometri: p = titik, a = bidang, l = garis.
    g: point ? 'p' : geometry.type.endsWith('Polygon') ? 'a' : 'l',
    z: paneZ(layer),
    // 1 = bidang yang dicat di permukaan medan (options.shaded3d).
    s: layer.options.shaded3d === true ? 1 : 0,
    ...style,
    // Warna kosong tidak boleh sampai ke MapLibre sebagai null.
    c: style.c ?? 'rgba(0,0,0,0)',
    fc: style.fc ?? 'rgba(0,0,0,0)',
    i: layer.options.interactive === false ? 0 : 1,
  };
  if (point) {
    properties.r = layer.getRadius();
    properties.shape = layer.options.shape ?? 'circle';
  }
  const signature = `${id}:${version}:${Object.values(properties).join(',')}`;
  return { feature: { type: 'Feature', geometry, properties }, signature };
}

// ---------- Baca peta ----------

// Bisa atau tidaknya sebuah lapisan (yang didaftarkan di panel Lapisan) tampil
// di 3D. Grup dianggap bisa: isinya penanda dan bentuk.
export function supports(layer) {
  if (layer.options?.only2d) return false;
  if (layer.options?.terrain3d) return true;
  if (layer instanceof L.TileLayer) return isPlainTileLayer(layer);
  if (layer instanceof L.GridLayer || layer instanceof L.ImageOverlay) return false;
  // Raster esri-leaflet tanpa petunjuk ubin (punya setOpacity tetapi bukan grup).
  if (typeof layer.setOpacity === 'function' && !(layer instanceof L.LayerGroup) && !(layer instanceof L.Marker)) return false;
  return true;
}

export function createMirror(map) {
  const colors = createColorResolver(map.getContainer());

  return {
    // Nilai CSS berubah saat tema atau nada peta dasar berganti.
    resetColors: () => colors.reset(),
    remove: () => colors.remove(),

    // Potret isi peta saat ini. byId memetakan id fitur kembali ke lapisan
    // Leaflet, untuk meneruskan klik di 3D ke lapisan aslinya.
    snapshot() {
      paneZCache = new Map();
      const rasters = [];
      const markers = [];
      const labels = [];
      const features = [];
      const signatures = [];
      const byId = new Map();
      map.eachLayer((layer) => {
        if (layer instanceof L.Marker) markers.push(layer);
        else if (layer instanceof L.Path) {
          const entry = pathFeature(layer, colors);
          if (!entry) return;
          features.push(entry.feature);
          signatures.push(entry.signature);
          byId.set(entry.feature.properties.id, layer);
        } else if (layer instanceof L.Tooltip) {
          if (layer.options.permanent) labels.push(layer);
        } else if (layer.options?.terrain3d) rasters.push(hintedRecord(layer));
        else if (isPlainTileLayer(layer)) {
          const record = tileRecord(layer);
          if (record) rasters.push(record);
        }
      });
      rasters.sort((a, b) => a.z - b.z);
      return { rasters, markers, labels, features, signature: signatures.join('|'), byId };
    },
  };
}
