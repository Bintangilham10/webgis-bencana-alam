// Pengendali fitur Analisis Wilayah: memuat data satu kab/kota, menata peta, panel,
// legenda, cerita, dan infografis dari satu keadaan, lalu mengembalikan peta seperti
// semula saat ditutup. Permintaan lama dibatalkan dan jawabannya diabaikan bila
// pengguna sudah pindah wilayah, supaya data wilayah sebelumnya tidak pernah tampil
// di bawah judul wilayah yang baru.
import L from 'leaflet';
import { analysisLegend, createRegionAnalysisLayer } from '../layers/analisis-wilayah.js';
import { classRows, summaryText } from '../lib/analisis-wilayah.js';
import { getJson } from '../lib/api.js';
import { buildScenes } from '../lib/cerita-wilayah.js';
import { formatDay } from '../lib/format.js';
import { flyToBounds, prefersReducedMotion } from '../lib/motion.js';
import { createRegionPanel } from '../ui/analisis-wilayah.js';
import { createStoryPlayer } from './cerita-wilayah.js';

const PATTERN_KEY = 'sigap-analisis-pola';
const REGION_MAX_ZOOM = 13;
// Adegan pembuka mulai dari pandangan yang lebih luas daripada wilayahnya.
const WIDE_PAD = 1.6;
const MOVE_SETTLE_MS = 2_500;
// Medan 3D dimiringkan dulu saat dibuka; putaran pelan baru dimulai sesudahnya,
// supaya tidak memotong gerakan miring itu.
const ORBIT_AFTER_TILT_MS = 2_000;

const hasWebGl = () => {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
};

function storedPatterns() {
  try {
    const saved = localStorage.getItem(PATTERN_KEY);
    if (saved) return saved === 'on';
  } catch {
    // Penyimpanan diblokir: pakai bawaan.
  }
  // Bawaan: pola menyala bila sistem meminta kontras lebih atau warna paksa.
  return window.matchMedia('(forced-colors: active), (prefers-contrast: more)').matches;
}

// view = elemen #analysis-view. layersToHide() = lapisan tematik lain yang tidak boleh
// bercampur dengan warna kelas. setLegend(blok | null) memasang keterangan di legenda
// peta. onCheckPoint({ lat, lon, label }) membuka cek risiko. onOpenChange(terbuka)
// memberi tahu main.js. openInfographic(state) membuka pratinjau infografis.
export function createRegionAnalysis({ map, view, sidebar, viewPadding, terrain, layersToHide, setLegend, onCheckPoint, onOpenChange, onError, openInfographic }) {
  view.innerHTML = '<div class="aw-panel"></div><div class="aw-story" hidden></div>';
  const panelEl = view.querySelector('.aw-panel');
  const storyEl = view.querySelector('.aw-story');
  const root = document.documentElement;

  let seq = 0;
  let controller = null;
  let state = null;
  let attached = false;
  let hidden = [];
  let before = null;
  let userMoved = false;
  let appMoving = false;
  let moveTimer = 0;
  let regions = null;
  let regionsPromise = null;
  let lastHazard = 'longsor';
  let patterns = storedPatterns();
  let terrainByStory = false;
  let orbitTimer = 0;

  const layer = createRegionAnalysisLayer({
    map,
    onClassClick: (id) => !story.isOpen && setHighlight(layer.highlighted === id ? null : id),
  });

  const panel = createRegionPanel(panelEl, {
    onClose: () => close(),
    onHazard: (id) => state && open(state.kode, { hazard: id, keepCompare: true }),
    onHighlight: (id) => setHighlight(id),
    onPatterns(on) {
      patterns = on;
      if (state) state.patterns = on;
      layer.setPatterns(on);
      try {
        localStorage.setItem(PATTERN_KEY, on ? 'on' : 'off');
      } catch {
        // Penyimpanan diblokir: pilihan berlaku untuk sesi ini saja.
      }
    },
    onStory: () => startStory(),
    onPrint: () => state?.summary && openInfographic?.({ ...state }),
    onCheckPoint() {
      const point = state?.summary?.indikasi?.titik;
      if (point) onCheckPoint?.({ ...point, label: `Titik penentu indikasi ${state.summary.wilayah.nama}` });
    },
    onCompare: (kode) => loadCompare(kode),
    onRetry: () => state && open(state.kode, { hazard: state.hazardId, keepCompare: true }),
    onRefresh: () => state && open(state.kode, { hazard: state.hazardId, keepCompare: true }),
    onCopy: () =>
      navigator.clipboard && state?.summary ? navigator.clipboard.writeText(summaryText(state.summary, state.overlap)) : Promise.reject(new Error('clipboard')),
  });

  const story = createStoryPlayer({ container: storyEl, onScene: applyScene, onExit: endStory });

  // ---------- Peta ----------
  const regionBounds = () => {
    if (layer.shown) return layer.bounds();
    const box = state?.summary?.wilayah.bbox;
    return box ? L.latLngBounds([box[1], box[0]], [box[3], box[2]]) : null;
  };

  // Perpindahan peta oleh aplikasi dibedakan dari gerakan pengguna, supaya saat
  // ditutup pandangan awal hanya dipulihkan bila pengguna tidak menggesernya sendiri.
  function moveByApp(run) {
    appMoving = true;
    clearTimeout(moveTimer);
    const settle = () => {
      clearTimeout(moveTimer);
      map.off('moveend', settle);
      appMoving = false;
    };
    map.once('moveend', settle);
    moveTimer = setTimeout(settle, MOVE_SETTLE_MS);
    run();
  }
  const flyToRegion = ({ wide = false } = {}) => {
    const bounds = regionBounds();
    if (!bounds) return;
    // Di cerita lembar bawah dikecilkan, jadi ruang peta dihitung dari keadaannya sekarang.
    const padding = story.isOpen ? viewPadding() : viewPadding({ detail: true });
    moveByApp(() => flyToBounds(map, wide ? bounds.pad(WIDE_PAD) : bounds, { maxZoom: REGION_MAX_ZOOM, ...padding }));
  };
  const onDrag = () => (userMoved = true);
  const onZoom = () => {
    if (!appMoving) userMoved = true;
  };

  function renderLegend() {
    if (!state?.summary) {
      setLegend(null);
      return;
    }
    const { summary } = state;
    setLegend({
      title: `Analisis wilayah · ${summary.wilayah.nama}`,
      lead: true,
      html: () =>
        analysisLegend({
          rows: classRows(summary.bahaya),
          hazardId: summary.bahaya.id,
          hasRecords: summary.riwayat.jumlah > 0,
          hasPoints: summary.titik_pantau.jumlah > 0,
        }),
    });
  }

  function draw() {
    if (!state?.summary || !state.mapData) return;
    const { summary } = state;
    const peak = summary.indikasi.status === 'ada' && summary.indikasi.puncak ? ` (${formatDay(summary.indikasi.puncak)})` : '';
    layer.show(state.mapData, {
      rows: classRows(summary.bahaya) ?? [],
      decidingPoint: summary.indikasi.status === 'ada' ? summary.indikasi.titik : null,
      decidingLabel: `Titik penentu indikasi${peak}`,
    });
    layer.setPatterns(patterns);
    layer.highlight(state.highlighted);
    panel.setStatus('');
  }

  function setHighlight(id) {
    if (!state) return;
    state.highlighted = id;
    layer.highlight(id);
    panel.setHighlight(id);
  }

  // ---------- Muat ----------
  function loadRegions() {
    regionsPromise ??= getJson('/api/analisis-wilayah')
      .then((data) => {
        regions = data.wilayah;
        // Daftar bisa tiba sebelum atau sesudah ringkasan. Bila sebelum, ringkasan
        // yang datang kemudian memakainya (lihat open); bila sesudah, panel disusun ulang.
        if (state) state.regions = regions;
        if (state?.summary && !story.isOpen) panel.render(state, { keepScroll: true });
      })
      .catch(() => {
        regionsPromise = null;
      });
    return regionsPromise;
  }

  function loadCompare(kode) {
    if (!state?.summary) return;
    if (!kode) {
      state.compare = null;
      panel.render(state, { keepScroll: true });
      return;
    }
    const mine = seq;
    const same = () => mine === seq && state?.compare?.kode === kode;
    state.compare = { kode, loading: true };
    panel.render(state, { keepScroll: true });
    getJson(`/api/analisis-wilayah/${encodeURIComponent(kode)}?bahaya=${state.hazardId}`, { signal: controller.signal })
      .then((summary) => {
        if (!same()) return;
        state.compare = { kode, summary };
        panel.render(state, { keepScroll: true });
      })
      .catch((err) => {
        if (err.name === 'AbortError' || !same()) return;
        state.compare = { kode, error: err.message };
        panel.render(state, { keepScroll: true });
      });
  }

  function attach() {
    if (attached) return;
    attached = true;
    before = { center: map.getCenter(), zoom: map.getZoom(), opener: document.activeElement };
    userMoved = false;
    onOpenChange?.(true);
    hidden = layersToHide().filter((other) => map.hasLayer(other));
    hidden.forEach((other) => map.removeLayer(other));
    map.closePopup();
    layer.attach();
    map.on('dragstart', onDrag);
    map.on('zoomstart', onZoom);
    root.classList.add('is-analysis');
    sidebar.showAnalysis();
  }

  // nama dan provinsi (bila pemanggil sudah tahu) langsung tampil sebagai judul.
  function open(kode, { hazard = state?.hazardId ?? lastHazard, nama, provinsi, keepCompare = false } = {}) {
    if (story.isOpen) story.exit();
    const mine = ++seq;
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    const compareKode = keepCompare && state?.kode === kode ? (state.compare?.kode ?? null) : null;
    const known = regions?.find((r) => r.kode === kode) ?? (state?.kode === kode ? { nama: state.summary?.wilayah.nama, provinsi: state.summary?.wilayah.provinsi?.nama } : null);
    attach();
    state = { kode, hazardId: hazard, summary: null, overlap: null, overlapState: 'memuat', mapData: null, mapState: 'memuat', compare: null, regions, highlighted: null, patterns, newRun: null };
    lastHazard = hazard;
    layer.clear();
    renderLegend();
    panel.showLoading({ nama: nama ?? known?.nama, provinsi: provinsi ?? known?.provinsi ?? '', hazardId: hazard });

    const current = () => mine === seq;
    const base = `/api/analisis-wilayah/${encodeURIComponent(kode)}`;
    const aborted = (err) => err.name === 'AbortError' || !current();

    getJson(`${base}?bahaya=${hazard}`, { signal })
      .then((summary) => {
        if (!current()) return;
        state.summary = summary;
        state.regions = regions;
        panel.render(state);
        renderLegend();
        flyToRegion();
        draw();
        if (compareKode) loadCompare(compareKode);
      })
      .catch((err) => {
        if (aborted(err)) return;
        panel.showError({ nama: nama ?? known?.nama, hazardId: hazard, message: err.message });
        onError?.(err);
      });

    getJson(`${base}/peta?bahaya=${hazard}`, { signal })
      .then((data) => {
        if (!current()) return;
        state.mapData = data;
        state.mapState = 'siap';
        draw();
      })
      .catch((err) => {
        if (aborted(err)) return;
        state.mapState = 'gagal';
        if (state.summary) panel.render(state, { keepScroll: true });
        onError?.(err);
      });

    getJson(`${base}/tumpang-tindih`, { signal })
      .then((overlap) => {
        if (!current()) return;
        state.overlap = overlap;
        state.overlapState = 'siap';
        if (state.summary && !story.isOpen) panel.render(state, { keepScroll: true });
      })
      .catch((err) => {
        if (aborted(err)) return;
        state.overlapState = 'gagal';
        if (state.summary && !story.isOpen) panel.render(state, { keepScroll: true });
      });

    loadRegions();
  }

  function close() {
    if (!attached) return;
    seq++;
    controller?.abort();
    if (story.isOpen) story.exit();
    attached = false;
    layer.detach();
    setLegend(null);
    map.off('dragstart', onDrag);
    map.off('zoomstart', onZoom);
    clearTimeout(moveTimer);
    appMoving = false;
    hidden.forEach((other) => map.addLayer(other));
    hidden = [];
    root.classList.remove('is-analysis');
    sidebar.hideAnalysis();
    onOpenChange?.(false);
    // Pandangan awal dipulihkan hanya bila pengguna tidak menggeser peta sendiri.
    if (before && !userMoved) map.setView(before.center, before.zoom, { animate: !prefersReducedMotion() });
    if (before?.opener?.isConnected) before.opener.focus?.({ preventScroll: true });
    before = null;
    state = null;
  }

  // ---------- Cerita ----------
  const storyTerrain = () => Boolean(terrain) && !sidebar.isMobile() && !prefersReducedMotion() && hasWebGl();

  function startStory() {
    if (!state?.summary) return;
    if (!state.mapData) {
      panel.setStatus(state.mapState === 'gagal' ? 'Poligon kelas gagal dimuat, jadi cerita belum bisa diputar.' : 'Poligon kelas masih dimuat. Coba lagi sebentar.');
      return;
    }
    // Satu potret data dipakai sepanjang cerita, walau run berganti di tengahnya.
    const scenes = buildScenes({
      summary: state.summary,
      compare: state.compare?.summary ?? null,
      records: state.mapData.catatan.features.map((f) => f.properties),
      terrain: storyTerrain(),
    });
    setHighlight(null);
    panelEl.hidden = true;
    root.classList.add('is-story');
    // Di HP lembar bawah dikecilkan dan tetap kecil walau kendali cerita difokus:
    // kendalinya muat di bagian yang terlihat, dan petanya yang perlu ruang.
    sidebar.setPeekInteractive(true);
    sidebar.collapse();
    story.start(scenes, { name: state.summary.wilayah.nama });
  }

  function closeStoryTerrain() {
    clearTimeout(orbitTimer);
    if (!terrainByStory) return;
    terrainByStory = false;
    terrain.close();
  }

  function applyScene(scene, _index, { first }) {
    map.closePopup();
    layer.setStage(scene.stage);
    if (scene.camera === 'medan') {
      flyToRegion();
      if (!terrain.isOpen) {
        terrainByStory = true;
        terrain.open().then(() => {
          // Sudah pindah adegan sebelum medan siap: tutup lagi.
          if (!terrainByStory) return;
          if (!story.isOpen) closeStoryTerrain();
          else orbitTimer = setTimeout(() => terrainByStory && story.isOpen && terrain.isOpen && terrain.toggleOrbit(), ORBIT_AFTER_TILT_MS);
        });
      }
      return;
    }
    closeStoryTerrain();
    if (scene.camera === 'masuk' && first && !prefersReducedMotion()) {
      // Mulai dari pandangan yang lebih luas, lalu mendekat ke batas wilayah.
      const bounds = regionBounds();
      if (bounds) moveByApp(() => map.fitBounds(bounds.pad(WIDE_PAD), { animate: false, ...viewPadding() }));
      setTimeout(() => story.isOpen && flyToRegion(), 60);
      return;
    }
    flyToRegion();
    // Di HP popup catatan akan tertutup bilah alat peta dan lembar bawah; narasinya
    // sudah memuat isinya, jadi popup hanya dibuka di layar lebar.
    if (scene.camera === 'catatan' && scene.record != null && !sidebar.isMobile()) {
      const marker = layer.record(scene.record);
      const mine = seq;
      // Catatan dibuka setelah peta tiba, dan hanya bila adegannya masih sama.
      setTimeout(() => mine === seq && story.isOpen && marker && map.hasLayer(marker) && marker.openPopup(), prefersReducedMotion() ? 200 : 1_400);
    }
  }

  function endStory() {
    closeStoryTerrain();
    map.closePopup();
    layer.setStage({});
    root.classList.remove('is-story');
    sidebar.setPeekInteractive(false);
    panelEl.hidden = false;
    if (!attached) return;
    sidebar.expand();
    flyToRegion();
    panelEl.querySelector('[data-action="aw-story"]')?.focus({ preventScroll: true });
    if (state?.newRun && state.summary) panel.render(state, { keepScroll: true });
  }

  view.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && story.isOpen) {
      event.stopPropagation();
      story.exit();
    }
  });

  return {
    open,
    close,
    get isOpen() {
      return attached;
    },
    get kode() {
      return state?.kode ?? null;
    },
    // Run indikasi baru selesai saat panel terbuka: ditawarkan, tidak diganti diam-diam.
    notifyRun(runId) {
      const shown = state?.summary?.indikasi?.run?.id;
      if (!attached || shown == null || runId == null || runId <= shown || state.newRun === runId) return;
      state.newRun = runId;
      if (!story.isOpen) panel.render(state, { keepScroll: true });
    },
  };
}
