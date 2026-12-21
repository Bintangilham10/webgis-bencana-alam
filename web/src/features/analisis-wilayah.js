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
import { createFactorSection } from './faktor-wilayah.js';

const PATTERN_KEY = 'sigap-analisis-pola';
const REGION_MAX_ZOOM = 13;
// Adegan pembuka mulai dari pandangan yang lebih luas daripada wilayahnya.
const WIDE_PAD = 1.6;
const MOVE_SETTLE_MS = 2_500;
// Ruang di sekeliling bagian wilayah yang disorot sebuah adegan (bagian dari ukurannya).
const FOCUS_PAD = 0.3;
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
// memberi tahu main.js; onStoryChange(berjalan) dipanggil saat cerita dimulai dan
// selesai. openInfographic(state, { onRetryTerrain }) membuka pratinjau infografis dan
// menjanjikan pegangannya ({ update(state), close() }).
export function createRegionAnalysis({ map, view, sidebar, viewPadding, terrain, layersToHide, setLegend, onCheckPoint, onOpenChange, onStoryChange, onError, openInfographic }) {
  view.innerHTML = '<div class="aw-panel"></div><div class="aw-story" hidden></div>';
  const panelEl = view.querySelector('.aw-panel');
  const storyEl = view.querySelector('.aw-story');
  const root = document.documentElement;

  let seq = 0;
  let controller = null;
  let state = null;
  let story = null;
  let storyRequest = 0;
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
  // true selama adegan medan 3D sedang tampil dan medannya dibuka oleh cerita (bukan
  // oleh pengguna sebelum cerita dimulai).
  let terrainByStory = false;
  let orbitTimer = 0;
  // Pegangan pratinjau infografis yang sedang terbuka (atau null). Lembarnya dibuat dari
  // satu potret; pengendali hanya memberi tahu bila bagian yang dihitung terpisah
  // berubah keadaan, supaya dialognya bisa menawarkan "Perbarui".
  let sheet = null;
  let sheetSeq = 0;

  const layer = createRegionAnalysisLayer({
    map,
    // Selama cerita diputar, kelas mengikuti narasinya; saat dijeda bisa disorot sendiri.
    onClassClick: (id) => (!story?.isOpen || !story.playing) && setHighlight(layer.highlighted === id ? null : id),
  });

  // Lima parameter fisik (bagian "Faktor kerawanan longsor"). Selama salah satunya
  // digambar di peta, kelas bahaya disembunyikan supaya warnanya tidak bercampur; selama
  // cerita diputar, adegannya yang mengatur apa yang tampil.
  const faktor = createFactorSection({
    map,
    onLayerChange() {
      stageForFactor();
      renderLegend();
    },
    onData({ status, data, other = null }) {
      if (!state) return;
      state.faktor = data;
      state.faktorState = status;
      state.faktorBanding = other;
      notifySheet();
    },
    onCompare: (kode) => loadCompare(kode),
  });
  function stageForFactor() {
    if (story?.isOpen || root.classList.contains('is-story')) return;
    layer.setStage(faktor.active ? { classIds: [], showRecords: true, showPoints: false } : {});
  }

  const panel = createRegionPanel(panelEl, {
    onMounted: (el) => faktor.mount(el.querySelector('[data-faktor-slot]')),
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
    onPrint: () => openSheet(),
    onCheckPoint() {
      const point = state?.summary?.indikasi?.titik;
      if (point) onCheckPoint?.({ ...point, label: `Titik penentu indikasi ${state.summary.wilayah.nama}` });
    },
    onCompare: (kode) => loadCompare(kode),
    onRetry: () => state && open(state.kode, { hazard: state.hazardId, keepCompare: true }),
    onRefresh: () => state && open(state.kode, { hazard: state.hazardId, keepCompare: true }),
    onTerrainRetry: () => retryTerrain(),
    onCopy: () =>
      navigator.clipboard && state?.summary
        ? navigator.clipboard.writeText(summaryText(state.summary, state.overlap, state.terrainState === 'siap' ? state.terrain : null))
        : Promise.reject(new Error('clipboard')),
  });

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
    const padding = story?.isOpen ? viewPadding() : viewPadding({ detail: true });
    moveByApp(() => flyToBounds(map, wide ? bounds.pad(WIDE_PAD) : bounds, { maxZoom: REGION_MAX_ZOOM, ...padding }));
  };
  // Pengguna menggerakkan peta: pandangan awal tidak dipulihkan saat ditutup, dan
  // cerita yang sedang diputar dijeda supaya kamera tidak berebut dengan pengguna.
  const onUserMove = () => {
    userMoved = true;
    if (story?.isOpen && story.playing) story.pauseToExplore();
  };
  const onDrag = () => onUserMove();
  const onZoom = () => {
    if (!appMoving) onUserMove();
  };

  function renderLegend() {
    if (!state?.summary) {
      setLegend(null);
      return;
    }
    const summary = state.compare?.mapData && layer.shown === state.compare.mapData ? state.compare.summary : state.summary;
    // Lapisan faktor yang sedang digambar membawa legendanya sendiri.
    const factorBlock = faktor.legendBlock();
    if (factorBlock) {
      setLegend(factorBlock);
      return;
    }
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
    stageForFactor();
    panel.setStatus('');
  }

  function setHighlight(id) {
    if (!state) return;
    state.highlighted = id;
    layer.highlight(id);
    panel.setHighlight(id);
  }

  // ---------- Infografis ----------
  function closeSheet() {
    sheetSeq++;
    sheet?.close();
    sheet = null;
  }
  const notifySheet = () => sheet?.update(state);

  // Peta adalah isi utama lembar, jadi lembar baru dibuka setelah poligonnya tiba (atau
  // jelas gagal); medan dan luas gabungan boleh menyusul dan ditawarkan di dialognya.
  function openSheet() {
    if (!state?.summary || !openInfographic) return;
    if (state.mapState === 'memuat') {
      panel.setStatus('Poligon kelas masih dimuat. Coba lagi sebentar.');
      return;
    }
    closeSheet();
    const mine = sheetSeq;
    Promise.resolve(openInfographic(state, { onRetryTerrain: () => retryTerrain() })).then((handle) => {
      // Selama modulnya diunduh, analisisnya bisa sudah berganti atau ditutup.
      if (mine !== sheetSeq) {
        handle?.close();
        return;
      }
      sheet = handle ?? null;
    });
  }

  // ---------- Muat ----------
  // Data tambahan tiba: panel disusun ulang di tempat. Selama cerita diputar panelnya
  // tersembunyi, jadi penyusunan ulang ditunda sampai cerita selesai (lihat endStory).
  function refreshPanel() {
    if (!state?.summary) return;
    if (story?.isOpen) {
      state.stale = true;
      return;
    }
    panel.render(state, { keepScroll: true });
  }

  function loadRegions() {
    regionsPromise ??= getJson('/api/analisis-wilayah')
      .then((data) => {
        regions = data.wilayah;
        // Daftar bisa tiba sebelum atau sesudah ringkasan. Bila sebelum, ringkasan
        // yang datang kemudian memakainya (lihat open); bila sesudah, panel disusun ulang.
        if (state) state.regions = regions;
        refreshPanel();
      })
      .catch(() => {
        regionsPromise = null;
      });
    return regionsPromise;
  }

  function loadCompare(kode) {
    if (!state?.summary) return;
    storyRequest++;
    faktor.setCompare(kode || null);
    if (!kode) {
      state.compare = null;
      panel.render(state, { keepScroll: true });
      return;
    }
    const mine = seq;
    const comparison = { kode, loading: true };
    const same = () => mine === seq && state?.compare === comparison;
    state.compare = comparison;
    panel.render(state, { keepScroll: true });
    comparison.ready = getJson(`/api/analisis-wilayah/${encodeURIComponent(kode)}?bahaya=${state.hazardId}`, { signal: controller.signal })
      .then((summary) => {
        if (!same()) return;
        if (summary.wilayah?.kode !== kode || summary.bahaya?.id !== state.hazardId) throw new Error('Data pembanding tidak cocok.');
        Object.assign(comparison, { loading: false, summary });
        refreshPanel();
      })
      .catch((err) => {
        if (err.name === 'AbortError' || !same()) return;
        Object.assign(comparison, { loading: false, error: err.message });
        refreshPanel();
      });
  }

  // Ketinggian dan lereng tiap kelas. Server mengambil elevasinya dari luar, jadi
  // bagian ini bisa lebih lambat daripada yang lain atau tidak tersedia; ia dimuat
  // sendiri dan bisa dicoba lagi tanpa memuat ulang seluruh panel.
  function loadTerrain() {
    const mine = seq;
    const current = () => mine === seq;
    state.terrain = null;
    state.terrainState = 'memuat';
    state.terrainReason = null;
    state.terrainReady = getJson(`/api/analisis-wilayah/${encodeURIComponent(state.kode)}/medan?bahaya=${state.hazardId}`, { signal: controller.signal })
      .then((terrain) => {
        if (!current()) return;
        // Jawaban untuk wilayah atau bahaya lain tidak pernah ditampilkan di sini.
        if (terrain.kode !== state.kode || terrain.bahaya !== state.hazardId) {
          state.terrainState = 'gagal';
          state.terrainReason = 'tidak_cocok';
        } else {
          state.terrain = terrain;
          state.terrainState = 'siap';
        }
        refreshPanel();
        notifySheet();
      })
      .catch((err) => {
        if (err.name === 'AbortError' || !current()) return;
        state.terrainState = 'gagal';
        state.terrainReason = err.reason ?? null;
        refreshPanel();
        notifySheet();
      });
  }

  function retryTerrain() {
    if (!state?.summary) return;
    loadTerrain();
    refreshPanel();
    notifySheet();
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
  // compare = kode wilayah pembanding yang langsung dimuat; factor = parameter faktor
  // longsor yang langsung digambar begitu berkasnya tiba (keduanya dari tautan langsung).
  function open(kode, { hazard = state?.hazardId ?? lastHazard, nama, provinsi, keepCompare = false, compare = null, factor = null } = {}) {
    if (story?.isOpen) story.exit();
    // Pratinjau infografis milik analisis sebelumnya tidak boleh tertinggal terbuka.
    closeSheet();
    const mine = ++seq;
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    const compareKode = compare && compare !== kode ? compare : keepCompare && state?.kode === kode ? (state.compare?.kode ?? null) : null;
    const known = regions?.find((r) => r.kode === kode) ?? (state?.kode === kode ? { nama: state.summary?.wilayah.nama, provinsi: state.summary?.wilayah.provinsi?.nama } : null);
    attach();
    state = {
      kode,
      hazardId: hazard,
      summary: null,
      overlap: null,
      overlapState: 'memuat',
      terrain: null,
      terrainState: 'memuat',
      terrainReason: null,
      mapData: null,
      mapState: 'memuat',
      compare: null,
      regions,
      highlighted: null,
      patterns,
      newRun: null,
      stale: false,
      faktor: null,
      faktorState: 'memuat',
      faktorBanding: null,
    };
    lastHazard = hazard;
    layer.clear();
    // Wilayah yang sama pada bahaya lain memakai berkas faktor yang sudah dimuat.
    faktor.setRegion(kode, { hazard, layer: factor });
    state.faktor = faktor.data;
    state.faktorState = faktor.status;
    state.faktorBanding = faktor.compareData;
    renderLegend();
    panel.showLoading({ nama: nama ?? known?.nama, provinsi: provinsi ?? known?.provinsi ?? '', hazardId: hazard });

    const current = () => mine === seq;
    const base = `/api/analisis-wilayah/${encodeURIComponent(kode)}`;
    const aborted = (err) => err.name === 'AbortError' || !current();

    getJson(`${base}?bahaya=${hazard}`, { signal })
      .then((summary) => {
        if (!current()) return;
        // Ringkasan menentukan identitas seluruh analisis; yang bukan untuk permintaan
        // ini ditolak, bukan ditampilkan di bawah judul wilayah lain.
        if (summary.wilayah?.kode !== kode || summary.bahaya?.id !== hazard) throw new Error('Jawaban server bukan untuk wilayah dan bahaya yang diminta.');
        state.summary = summary;
        state.regions = regions;
        panel.render(state);
        // Pemutar cerita diunduh selagi panel dibaca, supaya "Putar cerita" langsung
        // terbuka dan tombol papan ketiknya (P, K, panah) tidak hilang karena menunggu
        // unduhan. Gagal di sini tidak apa-apa: startStory mencobanya lagi.
        import('./cerita-wilayah.js').catch(() => {});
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
        if (data.kode !== kode || data.bahaya !== hazard) throw new Error('Data peta bukan untuk wilayah dan bahaya yang diminta.');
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
        if (overlap.kode !== kode) throw new Error('Luas gabungan bukan untuk wilayah yang diminta.');
        if (overlap.status === 'belum_dimuat') {
          state.overlap = null;
          state.overlapState = 'belum_dimuat';
        } else {
          if (!overlap.gabungan || !overlap.irisan || !overlap.banjir_tinggi || !overlap.longsor_tinggi) throw new Error('Data luas gabungan tidak lengkap.');
          state.overlap = overlap;
          state.overlapState = 'siap';
        }
        refreshPanel();
        notifySheet();
      })
      .catch((err) => {
        if (aborted(err)) return;
        state.overlapState = 'gagal';
        refreshPanel();
        notifySheet();
      });

    loadTerrain();
    loadRegions();
  }

  function close() {
    if (!attached) return;
    seq++;
    controller?.abort();
    if (story?.isOpen) story.exit();
    closeSheet();
    attached = false;
    faktor.clear();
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

  // Hanya cerita perbandingan yang membutuhkan poligon kedua.
  async function loadStoryMap(comparison) {
    if (!comparison || comparison.mapData) return;
    const { kode } = comparison;
    const { hazardId } = state;
    try {
      const data = await getJson(`/api/analisis-wilayah/${encodeURIComponent(kode)}/peta?bahaya=${hazardId}`, { signal: controller.signal });
      if (state?.compare === comparison && data.kode === kode && data.bahaya === hazardId && data.batas?.geometry && data.kelas?.features) {
        comparison.mapData = data;
      }
    } catch {
      // Angka tetap dapat dibandingkan tanpa mewarnai wilayah yang keliru.
    }
  }

  // Saat modul atau poligon masih dimuat, simpan pintasan navigasi yang
  // ditekan tepat sesudah tombol Putar. Jangan teruskan ke peta di belakang.
  async function startStory() {
    if (!state?.mapData) return prepareStory();
    const keys = [];
    const remember = (event) => {
      if (story?.isOpen || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (event.target?.closest?.('input, textarea, select, [contenteditable]')) return;
      if (!['p', 'P', 'k', 'K', 'ArrowRight', 'ArrowLeft', 'Home'].includes(event.key)) return;
      keys.push(event.key);
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener('keydown', remember, true);
    try {
      const started = await prepareStory();
      if (started && story?.isOpen) keys.forEach((key) => story.shortcut(key));
    } finally {
      document.removeEventListener('keydown', remember, true);
    }
  }

  async function prepareStory() {
    if (!state?.summary) return;
    if (!state.mapData) {
      panel.setStatus(state.mapState === 'gagal' ? 'Poligon kelas gagal dimuat, jadi cerita belum bisa diputar.' : 'Poligon kelas masih dimuat. Coba lagi sebentar.');
      return;
    }
    const request = ++storyRequest;
    const selected = state;
    const sheetAtClick = sheetSeq;
    const comparison = selected.compare;
    const currentRequest = () => selected === state && request === storyRequest && sheetAtClick === sheetSeq && !story?.isOpen;
    // Beri waktu untuk data yang hampir siap, tanpa mengunci pemutar bila sumber elevasi lambat.
    const bandung = selected.kode === '32.04' || selected.kode === '32.73';
    if (comparison || (bandung && selected.terrainState === 'memuat')) {
      panel.setStatus(comparison ? 'Menyiapkan peta kedua wilayah…' : 'Menyiapkan data medan…');
      let timeout;
      await Promise.race([
        Promise.all([selected.terrainReady, comparison?.ready, loadStoryMap(comparison)]),
        new Promise((resolve) => { timeout = setTimeout(resolve, 3200); }),
      ]);
      clearTimeout(timeout);
      if (!currentRequest()) return;
      if (comparison?.loading) {
        panel.setStatus('Data perbandingan masih dimuat. Tekan Putar cerita lagi setelah data siap.');
        return;
      }
      panel.setStatus('');
    }
    // Pemutar dan katalog audio hanya diperlukan saat cerita benar-benar dibuka.
    // Periksa lagi wilayah dan infografis setelah unduhan agar klik lama tidak
    // mengambil alih panel lain ketika jaringan lambat.
    if (!story) {
      const current = state;
      const sheetAtStart = sheetSeq;
      panel.setStatus('Menyiapkan cerita…');
      try {
        const { createStoryPlayer } = await import('./cerita-wilayah.js');
        if (!currentRequest() || story) return;
        panel.setStatus('');
        if (sheetAtStart !== sheetSeq) return;
        story = createStoryPlayer({ container: storyEl, onScene: applyScene, onBeat: applyBeat, onAction: storyAction, onExit: endStory });
      } catch {
        if (current === state && !story) panel.setStatus('Pemutar belum bisa dimuat. Tekan Putar cerita untuk mencoba lagi.');
        return;
      }
    }
    // Satu potret data dipakai sepanjang cerita, walau run berganti di tengahnya.
    const scenes = buildScenes({
      summary: state.summary,
      compare: state.compare?.summary ?? null,
      records: state.mapData.catatan.features.map((f) => f.properties),
      terrain: storyTerrain(),
      medan: state.terrainState === 'siap' ? state.terrain : null,
      faktor: state.faktorState === 'siap' ? state.faktor : null,
      faktorBanding: state.faktorBanding ?? null,
    });
    for (const scene of scenes) {
      if (scene.id === 'banding') {
        scene.mainName = state.summary.wilayah.nama;
        scene.otherName = comparison.summary.wilayah.nama;
        scene.otherKeys = classRows(comparison.summary.bahaya)?.filter((row) => row.km2 > 0).map((row) => row.id) ?? [];
      }
    }
    faktor.show(null);
    setHighlight(null);
    panelEl.hidden = true;
    root.classList.add('is-story');
    onStoryChange?.(true);
    // Di HP lembar bawah dikecilkan dan tetap kecil walau kendali cerita difokus:
    // kendalinya muat di bagian yang terlihat, dan petanya yang perlu ruang.
    sidebar.setPeekInteractive(true);
    sidebar.collapse();
    story.start(scenes, { name: state.summary.wilayah.nama, code: state.kode, hazard: state.summary.bahaya.id });
    return true;
  }

  function closeStoryTerrain() {
    clearTimeout(orbitTimer);
    if (!terrainByStory) return;
    terrainByStory = false;
    terrain.close();
  }

  // Pandangan seluruh provinsi untuk ketukan pembuka: garis besar provinsinya tampil
  // dan wilayahnya terlihat sebagai bagian yang tidak diredupkan.
  function flyToProvince() {
    const box = state?.mapData?.provinsi?.properties?.bbox;
    if (!box) {
      flyToRegion({ wide: true });
      return;
    }
    layer.setContext(true);
    moveByApp(() => flyToBounds(map, L.latLngBounds([box[1], box[0]], [box[3], box[2]]), { ...viewPadding() }));
  }

  // Kalimat pertama perbandingan membahas wilayah kedua. Ganti poligon,
  // tooltip dan legenda bersama-sama, lalu pulihkan peta utama saat keluar.
  function selectStoryMap(other) {
    const comparison = state.compare;
    const target = other && comparison?.mapData ? comparison.mapData : state.mapData;
    if (layer.shown === target) return false;
    if (target === state.mapData) draw();
    else {
      layer.show(target, { rows: classRows(comparison.summary.bahaya) ?? [] });
      layer.setPatterns(patterns);
    }
    renderLegend();
    return true;
  }

  // Keadaan utuh sebuah adegan: yang tampil saat adegan dibuka, dilangkahi, atau dijeda.
  function applyScene(scene, _index, { paused = false, keepBeat = false, from = -1 } = {}) {
    if (keepBeat) {
      clearTimeout(orbitTimer);
      if (terrainByStory) terrain.setOrbit(false);
      return;
    }
    map.closePopup();
    const other = scene.id === 'banding' && from === 0;
    selectStoryMap(other);
    layer.setStage(other && !state.compare?.mapData ? { ...scene.stage, classIds: [] } : scene.stage);
    layer.highlight(null);
    // Adegan faktor menggambar satu parameter di peta; adegan lain kembali ke kelas bahaya.
    faktor.show(scene.faktor ?? null, { outline: Boolean(scene.garisTinggi) });
    // Dijeda: peta dibiarkan di tempat pengguna meninggalkannya.
    if (paused) return;
    layer.setContext(false);
    if (scene.camera === 'medan') {
      flyToRegion();
      const startOrbit = () => {
        clearTimeout(orbitTimer);
        orbitTimer = setTimeout(() => {
          if (terrainByStory && story.isOpen && story.playing && terrain.isOpen) terrain.setOrbit(true);
        }, ORBIT_AFTER_TILT_MS);
      };
      if (!terrain.isOpen) {
        terrainByStory = true;
        terrain.open().then(() => {
          // Membuka medan butuh waktu (kodenya diunduh dulu). Bila adegannya sudah
          // berganti atau cerita sudah ditutup, saat itu medan belum terbuka sehingga
          // belum bisa ditutup: ditutup sekarang.
          if (!terrainByStory || !story.isOpen) {
            terrainByStory = false;
            terrain.close();
            return;
          }
          startOrbit();
        });
      } else if (terrainByStory) {
        terrain.refit();
        if (story.playing) startOrbit();
      }
      return;
    }
    closeStoryTerrain();
    // Bila kalimat tujuan mengatur kameranya sendiri, applyBeat akan langsung
    // menempatkannya. Kalimat lain pada pembuka tetap menampilkan wilayah.
    if (scene.camera === 'masuk' && scene.beats[from]?.view) return;
    // Adegan yang menyorot satu bagian wilayah (bidang kelas tinggi terluas) mendekat
    // ke kotak batas bagian itu, dengan sedikit ruang di sekelilingnya.
    if (scene.focus) {
      const [west, south, east, north] = scene.focus;
      const padding = viewPadding();
      moveByApp(() => flyToBounds(map, L.latLngBounds([south, west], [north, east]).pad(FOCUS_PAD), { maxZoom: REGION_MAX_ZOOM, ...padding }));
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

  // Satu ketukan narasi selama cerita diputar: peta mengikuti kalimatnya.
  function applyBeat(scene, i) {
    const beat = scene.beats[i];
    if (scene.id === 'banding') {
      const other = i === 0;
      const changed = selectStoryMap(other);
      scene.noComparisonMap = other && !state.compare?.mapData;
      layer.setStage(scene.noComparisonMap ? { ...scene.stage, classIds: [] } : scene.stage);
      if (changed) flyToRegion();
    }
    if (beat.stage) layer.setStage(beat.stage);
    layer.highlight(beat.highlight ?? null);
    if (scene.faktor) faktor.highlight(beat.faktorSorot ?? null);
    if (beat.view === 'provinsi') flyToProvince();
    else if (beat.view === 'wilayah') {
      layer.setContext(false);
      flyToRegion();
    }
  }

  function storyAction(name) {
    if (name !== 'print' || !state?.summary) return;
    story.exit();
    openSheet();
  }

  function endStory() {
    closeStoryTerrain();
    map.closePopup();
    faktor.show(null, { outline: false });
    selectStoryMap(false);
    layer.setStage({});
    layer.highlight(null);
    layer.setContext(false);
    root.classList.remove('is-story');
    onStoryChange?.(false);
    sidebar.setPeekInteractive(false);
    panelEl.hidden = false;
    if (!attached) return;
    sidebar.expand();
    flyToRegion();
    // Data yang tiba selama cerita (medan, luas gabungan, run baru) ditampilkan sekarang.
    if (state?.summary && (state.newRun || state.stale)) {
      state.stale = false;
      panel.render(state, { keepScroll: true });
    }
    panelEl.querySelector('[data-action="aw-story"]')?.focus({ preventScroll: true });
  }

  view.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && story?.isOpen) {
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
      refreshPanel();
      notifySheet();
    },
  };
}
