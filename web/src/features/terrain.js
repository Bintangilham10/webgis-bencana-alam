import L from 'leaflet';
import { formatNumber } from '../lib/format.js';
import { setInstantMoves } from '../lib/motion.js';
import { onThemeChange } from '../lib/theme.js';
import { createMirror, supports } from '../map3d/mirror.js';

// Tampilan medan 3D (MapLibre GL JS) sebagai mode kedua peta. Gunanya membaca
// bahaya terhadap bentuk muka bumi: zona rawan longsor di lereng, zona banjir di
// dasar lembah, kawasan rawan gunung api yang mengikuti alur sungai, sesar di
// kaki gawir, dan rute evakuasi yang naik atau turun.
//
// Peta Leaflet tetap menjadi otak aplikasi. Selama 3D terbuka peta 2D disembunyikan
// tetapi tetap hidup: lapisan dinyalakan dan dimatikan di sana, popup dibuka di
// sana, cek risiko berjalan di sana. Pengendali ini hanya
//   1. mencerminkan isinya ke adegan 3D (map3d/mirror.js -> map3d/scene.js),
//   2. meneruskan klik di 3D ke lapisan Leaflet aslinya,
//   3. menampilkan isi popup Leaflet di atas medan, dan
//   4. mengikuti perpindahan peta yang diminta aplikasi (cari lokasi, pilih gempa).
// Jadi fitur yang sudah ada berlaku di 3D tanpa ditulis ulang. Kode MapLibre
// (±290 kB terkompresi) baru diunduh saat mode ini pertama dibuka.

// Pembesaran relief. Dari dekat 1,5× membuat lereng terbaca di layar tanpa terlalu
// menyimpang. Dari jauh pembesaran sekecil itu tidak terlihat (gunung 3 km di peta
// selebar 5.000 km), jadi pada mode otomatis (bawaan) nilainya membesar menurut
// jarak pandang, seperti pada peta timbul skala kecil. Nilai yang dipakai selalu
// ditampilkan supaya tidak dikira kemiringan asli. Pilihan tetap: 1×, 1,5×, 2×.
const RELIEF_MODES = ['auto', 1, 1.5, 2];
const DEFAULT_RELIEF = 1.5;
const AUTO_RELIEF_STEPS = [1.5, 2, 3, 4, 6, 8, 10, 15, 20];
// zoom = zoom MapLibre. 1,5× mulai zoom 11,5; tiap dua tingkat zoom menjauh, dua kali
// lipat, sampai 20× untuk seluruh Indonesia. Nilainya bertingkat supaya mudah dibaca.
// `current` = nilai yang sedang dipakai: baru diganti bila tingkat lain jelas lebih
// dekat, supaya zoom yang bergetar di batas dua tingkat tidak bolak-balik.
function autoRelief(zoom, current = null) {
  const raw = DEFAULT_RELIEF * 2 ** (Math.max(0, 11.5 - zoom) * 0.5);
  const distance = (step) => Math.abs(Math.log(step / raw));
  const nearest = AUTO_RELIEF_STEPS.reduce((best, step) => (distance(step) < distance(best) ? step : best));
  return current !== null && distance(nearest) + 0.06 >= distance(current) ? current : nearest;
}
// Kemiringan saat dibuka: makin dekat makin miring. Dari jauh kemiringannya lebih
// kecil supaya seluruh Indonesia tetap muat di layar.
const openPitch = (zoom) => (zoom < 6 ? 40 : zoom < 8.5 ? 50 : 60);
// Dibuka dari hasil cek risiko: lereng di sekitar titik terlihat (zoom Leaflet).
const FOCUS_ZOOM = 13.5;
// Pemeriksaan berkala menangkap perubahan yang tidak memicu kejadian peta
// (transparansi peta rawan, garis yang sedang digambar, status penanda).
const RESYNC_MS = 1_500;
const HINT_MS = 7_000;
// Lama terpanjang gerakan kamera otomatis di map3d/scene.js: terbang dan miring.
const AUTO_FLY_MS = 2_600;
const AUTO_TILT_MS = 1_100;
const TILE_ERROR_LIMIT = 6;
const HANDLERS = ['dragging', 'scrollWheelZoom', 'doubleClickZoom', 'touchZoom', 'boxZoom', 'keyboard'];
const TERRAIN_ATTRIBUTION =
  'Elevasi: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Terrain Tiles</a> (Mapzen/AWS, SRTM NASA–USGS)';

const formatRelief = (value) => `${formatNumber(value)}×`;

export function createTerrain({ map, viewPadding, onChange = () => {} }) {
  const container = map.getContainer();
  const mirror = createMirror(map);
  let scene = null;
  let opening = null;
  let reliefMode = 'auto';
  let relief = DEFAULT_RELIEF;
  let tinted = false;
  let host = null;
  let readout = null;
  let hint = null;
  let hintTimer = 0;
  let resyncTimer = 0;
  let frame = 0;
  let byId = new Map();
  let shownPopup = null;
  let disabledHandlers = [];
  let tileErrors = new Map();
  let pointerElevation = null;
  let camera = { bearing: 0, pitch: 0, centerElevation: null };
  // Kemiringan yang terakhir dipasang otomatis (lihat followLeaflet), dan sampai kapan
  // kamera masih bergerak menuju kemiringan itu.
  let autoPitch = null;
  let autoPitchUntil = 0;
  // Pandangan peta 2D saat adegan 3D mulai disiapkan (lihat open).
  let openedFrom = null;

  const state = () => ({
    open: scene !== null,
    busy: opening !== null && scene === null,
    relief: formatRelief(relief),
    reliefAuto: reliefMode === 'auto',
    orbit: scene?.orbiting ?? false,
    // Warna elevasi sedang tampil (peta dasar kanvas), dan nada peta dasarnya:
    // dipakai legenda peta untuk menampilkan keterangan warnanya.
    tint: scene !== null && tinted,
    tone: container.dataset.tone,
  });
  const notify = () => onChange(state());

  // ---------- Padanan tampilan 2D dan 3D ----------
  // Peta sebagian tertutup panel; pusat pandang 3D diletakkan di tengah area yang
  // terlihat (padding MapLibre), bukan di tengah layar.
  function padding() {
    const { paddingTopLeft: [left, top] = [0, 0], paddingBottomRight: [right, bottom] = [0, 0] } = viewPadding();
    return { left, top, right, bottom };
  }
  const offsetOf = ({ left, top, right, bottom }) => L.point((left - right) / 2, (top - bottom) / 2);

  // MapLibre menghitung zoom untuk ubin 512 px, Leaflet untuk 256 px: selisih 1.
  function sceneView() {
    const pad = padding();
    const center = map.containerPointToLatLng(map.getSize().divideBy(2).add(offsetOf(pad)));
    return { center: [center.lng, center.lat], zoom: map.getZoom() - 1, padding: pad };
  }

  function restoreLeafletView() {
    const { center, zoom } = scene.view();
    const target = Math.min(map.getMaxZoom(), Math.max(map.getMinZoom(), Math.round((zoom + 1) * 2) / 2));
    const point = map.project([center.lat, center.lng], target).subtract(offsetOf(padding()));
    map.setView(map.unproject(point, target), target, { animate: false });
  }

  // ---------- Elemen di atas adegan ----------
  function buildHost() {
    host = L.DomUtil.create('div', 'map3d', container);
    host.setAttribute('aria-label', 'Tampilan medan 3D');
    // Seperti kontrol Leaflet: gerakan di atas adegan 3D tidak diteruskan ke peta 2D.
    L.DomEvent.disableClickPropagation(host);
    L.DomEvent.disableScrollPropagation(host);
    L.DomEvent.on(host, 'mousemove mouseover mouseout pointermove', L.DomEvent.stopPropagation);

    readout = L.DomUtil.create('div', 'map3d-readout glass', container);
    readout.setAttribute('role', 'status');
    hint = L.DomUtil.create('div', 'map-hint map3d-hint', container);
    hint.hidden = true;
  }

  function showHint(text, { sticky = false } = {}) {
    clearTimeout(hintTimer);
    hint.textContent = text;
    hint.hidden = false;
    if (!sticky) hintTimer = setTimeout(() => (hint.hidden = true), HINT_MS);
  }

  function renderReadout() {
    const elevation = pointerElevation ?? camera.centerElevation;
    const height = elevation == null ? 'memuat…' : `${formatNumber(Math.round(elevation))} m dpl`;
    // Di layar sempit baris kedua disembunyikan dan pembesaran relief disebut
    // singkat di baris pertama (styles/terrain.css): nilainya harus selalu terlihat.
    readout.innerHTML =
      `<span><span class="map3d-readout__long">Elevasi ${pointerElevation == null ? 'tengah' : 'kursor'} </span><b>${height}</b>` +
      `<span class="map3d-readout__short"> · relief ${formatRelief(relief)}</span></span>` +
      `<span class="map3d-readout__long">Relief diperbesar ${formatRelief(relief)}${reliefMode === 'auto' ? ' (otomatis)' : ''} · miring ${Math.round(camera.pitch)}°</span>`;
  }

  // Panah utara ikut berputar; di 3D menjadi tombol untuk meluruskan arah.
  const northArrow = () => container.querySelector('.north-arrow');
  const faceNorth = () => scene?.faceNorth();
  const northKey = (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      faceNorth();
    }
  };
  function setNorthArrow(active) {
    const arrow = northArrow();
    if (!arrow) return;
    arrow.classList.toggle('is-button', active);
    arrow.style.setProperty('--bearing', '0');
    if (active) {
      arrow.dataset.title = arrow.title;
      arrow.title = 'Arah utara · klik untuk meluruskan';
      arrow.setAttribute('role', 'button');
      arrow.tabIndex = 0;
      arrow.addEventListener('click', faceNorth);
      arrow.addEventListener('keydown', northKey);
    } else {
      arrow.title = arrow.dataset.title ?? arrow.title;
      arrow.removeAttribute('role');
      arrow.removeAttribute('tabindex');
      arrow.removeEventListener('click', faceNorth);
      arrow.removeEventListener('keydown', northKey);
    }
  }

  // ---------- Cermin ----------
  function sync() {
    frame = 0;
    if (!scene) return;
    const snapshot = mirror.snapshot();
    byId = snapshot.byId;
    scene.sync(snapshot);
    const nextTinted = snapshot.rasters.some((record) => record.tint);
    if (nextTinted !== tinted) {
      tinted = nextTinted;
      notify();
    }
  }
  // Satu lapisan kab/kota memicu ratusan kejadian; cukup dicerminkan sekali per bingkai.
  const scheduleSync = () => {
    if (scene && !frame) frame = requestAnimationFrame(sync);
  };

  function onTone() {
    mirror.resetColors();
    scene?.setTone(container.dataset.tone);
    scheduleSync();
    notify();
  }

  // Aplikasi memindahkan peta 2D (cari lokasi, pilih gempa dari daftar, seluruh
  // Indonesia): adegan 3D terbang ke tempat yang sama. Selama 3D terbuka peta 2D
  // tidak bisa digeser pengguna, jadi setiap perpindahannya berasal dari aplikasi.
  // Kemiringannya ikut menyesuaikan jarak pandang, kecuali pengguna sudah
  // mengatur kemiringan sendiri.
  function followLeaflet() {
    if (!scene) return;
    const target = sceneView();
    // Ruang peta bisa berubah di antara dua perpindahan (legenda dibuka atau dilipat).
    scene.setPadding(target.padding);
    const current = scene.view().pitch;
    // Selama kamera masih bergerak ke kemiringan otomatis, kemiringan sesaatnya belum
    // sama dengan tujuannya; itu bukan tanda pengguna mengaturnya sendiri.
    const settling = performance.now() < autoPitchUntil;
    const userSet = !settling && (autoPitch === null || Math.abs(current - autoPitch) > 1);
    if (!userSet) {
      autoPitch = openPitch(target.zoom);
      autoPitchUntil = performance.now() + AUTO_FLY_MS;
    }
    scene.flyTo({ ...target, pitch: userSet ? current : autoPitch });
  }

  // Kejadian sintetis untuk lapisan Leaflet; bentuknya seperti kejadian mouse Leaflet.
  const leafletEvent = (lngLat, originalEvent) => {
    const latlng = L.latLng(lngLat.lat, lngLat.lng);
    return { latlng, layerPoint: map.latLngToLayerPoint(latlng), containerPoint: map.latLngToContainerPoint(latlng), originalEvent };
  };

  // ---------- Popup ----------
  // Elemen isi popup Leaflet dipindahkan ke popup 3D (bukan disalin), supaya
  // tombol di dalamnya dan pembaruan isinya tetap bekerja; dikembalikan saat ditutup.
  function showPopup(popup) {
    const node = popup.getElement()?.querySelector('.leaflet-popup-content');
    const position = popup.getLatLng();
    if (!scene || !node || !position) return;
    releasePopup();
    shownPopup = { popup, node, home: node.parentElement };
    scene.showPopup([position.lng, position.lat], node, () => {
      // Ditutup dari sisi 3D (tombol ×): popup Leaflet ikut ditutup.
      if (shownPopup?.popup !== popup) return;
      releasePopup();
      map.closePopup(popup);
    });
  }

  function releasePopup() {
    if (!shownPopup) return;
    const { node, home } = shownPopup;
    shownPopup = null;
    scene?.hidePopup();
    home.append(node);
  }

  const onPopupOpen = ({ popup }) => showPopup(popup);
  const onPopupClose = ({ popup }) => {
    if (shownPopup?.popup === popup) releasePopup();
  };

  function applyRelief(value) {
    if (value === relief) return;
    relief = value;
    scene?.setRelief(value);
    notify();
  }

  // ---------- Buka dan tutup ----------
  const sceneEvents = {
    isPicking: () => container.classList.contains('is-picking'),
    // Klik di medan kosong = klik di peta 2D (pilih titik cek risiko, tutup popup).
    onClick(lngLat, originalEvent) {
      const event = leafletEvent(lngLat, originalEvent);
      map.fire('preclick', event);
      map.fire('click', event);
    },
    onContextMenu: (lngLat, originalEvent) => map.fire('contextmenu', leafletEvent(lngLat, originalEvent)),
    onFeatureClick: (id, lngLat, originalEvent) => byId.get(id)?.fire('click', leafletEvent(lngLat, originalEvent), true),
    onMarkerClick: (layer, originalEvent) => layer.fire('click', { latlng: layer.getLatLng(), originalEvent }, true),
    onMarkerKey: (layer, originalEvent) => layer.fire('keypress', { latlng: layer.getLatLng(), originalEvent }, true),
    onPointer({ elevation }) {
      pointerElevation = elevation;
      renderReadout();
    },
    onCamera(next) {
      camera = next;
      northArrow()?.style.setProperty('--bearing', String(next.bearing));
      // Relief otomatis mengikuti zoom setingkat demi setingkat, juga selama kamera
      // bergerak: mengganti pembesaran hanya menggambar ulang ubin yang tampil.
      if (reliefMode === 'auto') applyRelief(autoRelief(next.zoom, relief));
      renderReadout();
    },
    onOrbit: notify,
    // Server peta rawan BNPB kadang tidak menjawab; cukup diberi tahu sekali per sumber.
    onTileError(sourceId) {
      const count = (tileErrors.get(sourceId) ?? 0) + 1;
      tileErrors.set(sourceId, count);
      if (count === TILE_ERROR_LIMIT && sourceId.startsWith('raster-')) showHint('Sebagian peta rawan gagal dimuat dari server BNPB.');
    },
  };

  async function open({ focus } = {}) {
    // Sudah terbuka: cukup terbang ke titik yang diminta.
    if (scene && focus) scene.flyTo({ center: [focus.lng, focus.lat], zoom: Math.max(scene.view().zoom, FOCUS_ZOOM - 1) });
    if (scene || opening) return;
    if (!host) buildHost();
    showHint('Menyiapkan medan 3D…', { sticky: true });
    opening = (async () => {
      const { createScene } = await import('../map3d/scene.js');
      const view = sceneView();
      openedFrom = { center: [...view.center], zoom: view.zoom };
      if (focus) {
        view.center = [focus.lng, focus.lat];
        view.zoom = Math.max(view.zoom, FOCUS_ZOOM - 1);
      }
      if (reliefMode === 'auto') relief = autoRelief(view.zoom);
      host.hidden = false;
      const created = createScene({ container: host, view, tone: container.dataset.tone, exaggeration: relief, events: sceneEvents });
      try {
        await created.ready;
      } catch (err) {
        created.destroy();
        throw err;
      }
      return created;
    })();
    notify();
    try {
      scene = await opening;
    } catch (err) {
      console.warn('Medan 3D gagal dibuka', err);
      host.hidden = true;
      opening = null;
      notify();
      showHint('Tampilan 3D tidak bisa dibuka di perangkat atau browser ini.');
      return;
    }
    opening = null;

    container.classList.add('is-3d');
    document.documentElement.classList.add('is-3d');
    // Peta 2D berhenti menanggapi pengguna; popupnya tidak menggeser peta sendiri.
    disabledHandlers = HANDLERS.filter((name) => map[name]?.enabled());
    disabledHandlers.forEach((name) => map[name].disable());
    L.Popup.prototype.options.autoPan = false;
    setInstantMoves(true);
    map.attributionControl?.addAttribution(TERRAIN_ATTRIBUTION);
    map.on('layeradd layerremove rasterchange', scheduleSync);
    map.on('basemapchange', onTone);
    map.on('moveend', followLeaflet);
    map.on('popupopen', onPopupOpen);
    map.on('popupclose', onPopupClose);
    resyncTimer = setInterval(scheduleSync, RESYNC_MS);
    setNorthArrow(true);
    tileErrors = new Map();
    pointerElevation = null;

    sync();
    if (map._popup?.isOpen()) showPopup(map._popup);
    // Peta 2D bisa berpindah selama adegan disiapkan (cerita terbang ke wilayahnya
    // sambil membuka medan), dan perpindahan yang selesai sebelum 'moveend' didengar
    // di atas tidak akan pernah disusul. Bila pandangannya sudah berbeda dari saat
    // adegan dibuat, kamera 3D langsung menuju pandangan peta 2D yang sekarang.
    const target = sceneView();
    const moved = Math.abs(target.zoom - openedFrom.zoom) > 0.01 || Math.hypot(target.center[0] - openedFrom.center[0], target.center[1] - openedFrom.center[1]) > 1e-4;
    if (moved) {
      autoPitch = openPitch(target.zoom);
      autoPitchUntil = performance.now() + AUTO_FLY_MS;
      scene.setPadding(target.padding);
      scene.flyTo({ ...target, pitch: autoPitch });
    } else {
      autoPitch = openPitch(scene.view().zoom);
      autoPitchUntil = performance.now() + AUTO_TILT_MS;
      scene.tilt(autoPitch);
    }
    renderReadout();
    showHint(
      window.matchMedia('(pointer: coarse)').matches
        ? 'Dua jari: geser untuk memiringkan, putar untuk memutar'
        : 'Klik kanan + seret (atau Ctrl + seret) untuk memutar dan memiringkan',
    );
    notify();
  }

  function close() {
    if (!scene) return;
    releasePopup();
    cancelAnimationFrame(frame);
    frame = 0;
    clearInterval(resyncTimer);
    clearTimeout(hintTimer);
    hint.hidden = true;
    map.off('layeradd layerremove rasterchange', scheduleSync);
    map.off('basemapchange', onTone);
    map.off('moveend', followLeaflet);
    map.off('popupopen', onPopupOpen);
    map.off('popupclose', onPopupClose);
    map.attributionControl?.removeAttribution(TERRAIN_ATTRIBUTION);
    setInstantMoves(false);
    L.Popup.prototype.options.autoPan = true;
    disabledHandlers.forEach((name) => map[name].enable());
    setNorthArrow(false);
    restoreLeafletView();
    scene.destroy();
    scene = null;
    tinted = false;
    host.hidden = true;
    container.classList.remove('is-3d');
    document.documentElement.classList.remove('is-3d');
    notify();
  }

  onThemeChange(() => scene && onTone());

  return {
    get isOpen() {
      return scene !== null;
    },
    open,
    close,
    toggle: () => (scene ? close() : open()),
    zoomBy: (delta) => scene?.zoomBy(delta),
    // Bergantian otomatis -> 1× -> 1,5× -> 2× -> otomatis.
    cycleRelief() {
      reliefMode = RELIEF_MODES[(RELIEF_MODES.indexOf(reliefMode) + 1) % RELIEF_MODES.length];
      const next = reliefMode === 'auto' ? autoRelief(scene?.view().zoom ?? 11.5) : reliefMode;
      if (next === relief) notify();
      else applyRelief(next);
      renderReadout();
    },
    toggleOrbit: () => scene?.setOrbit(!scene.orbiting),
    setOrbit: (active) => scene?.setOrbit(active),
    // Panel berubah lebar (tab Sintesis) atau lembar bawah bergeser.
    refit: () => scene?.setPadding(padding()),
    supports,
  };
}
