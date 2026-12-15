// Font Plus Jakarta Sans (Tokotype, Indonesia); browser hanya mengunduh subset
// huruf yang dipakai halaman (±27 KB untuk Latin).
import "@fontsource-variable/plus-jakarta-sans";
import "leaflet/dist/leaflet.css";
import "./styles/base.css";
import "./styles/motion.css";
import "./styles/layout.css";
import "./styles/components.css";
import "./styles/sintesis.css";
import "./styles/map.css";
import "./styles/terrain.css";
import "./styles/detail.css";
import "./styles/assistant.css";
import "./styles/analisis-wilayah.css";
import "./styles/faktor-wilayah.css";
import "./styles/landing.css";

import L from "leaflet";
import {
  createEvacuation,
  createEvacuationSitesLayer,
  evacuationSitesLegend,
  facilityName,
} from "./features/evacuation.js";
import { createRegionAnalysis } from "./features/analisis-wilayah.js";
import { createAssistant } from "./features/assistant.js";
import { createNotifications } from "./features/notifications.js";
import { createRiskCheck } from "./features/risk-check.js";
import { createSafeRoute } from "./features/safe-route.js";
import { createTerrain } from "./features/terrain.js";
import { createTracking } from "./features/tracking.js";
import { capLegend, createCapLayer } from "./layers/cap.js";
import {
  createEarthquakeLayer,
  earthquakeLegend,
} from "./layers/earthquakes.js";
import {
  createHazardLayer,
  createZkgtLayer,
  HAZARDS,
  hazardLegend,
  zkgtLegend,
} from "./layers/hazards.js";
import {
  cloudLegend,
  createCloudLayer,
  createImergLayer,
  createLandslideHistoryLayer,
  createRainWarningLayer,
  imergLegend,
  landslideLegend,
  landslideSymbol,
  rainWarningLegend,
} from "./layers/landslide.js";
import {
  createOutlookLayer,
  HAZARD_NAMES,
  OUTLOOK_VIEWS,
  outlookLegend,
} from "./layers/outlook.js";
import {
  boundaryLegend,
  createBoundaryLayer,
  createFaultLayer,
  createPlateLayer,
  faultLegend,
  plateLegend,
} from "./layers/reference.js";
import { createSeaLevelLayer, seaLevelLegend } from "./layers/sea-level.js";
import { createUsgsLayer, usgsLegend } from "./layers/usgs.js";
import {
  createWeatherStationLayer,
  weatherStationLegend,
} from "./layers/weather-stations.js";
import { createEmscLayer, emscLegend } from "./layers/emsc.js";
import { createGdacsLayer, gdacsIconUrl, gdacsLegend } from "./layers/gdacs.js";
import {
  createGfzLayer,
  createSeismicStationLayer,
  gfzLegend,
  SEISMO_SYMBOL,
  seismicStationLegend,
} from "./layers/gfz.js";
import {
  createVolcanoLayer,
  volcanoLegend,
  volcanoSwatch,
} from "./layers/volcanoes.js";
import { getJson } from "./lib/api.js";
import { beachballUrl } from "./lib/beachball.js";
import { CEWS_REFUSED, cewsPeriod, isCewsRefused, loadCews } from "./lib/cews.js";
import { escapeHtml } from "./lib/format.js";
import { icons } from "./lib/icons.js";
import { flyToBounds } from "./lib/motion.js";
import {
  CEWS_LEVELS,
  DEPTH_CLASSES,
  HAZARD_CLASSES,
  INK,
  TIDE_GAUGE,
} from "./lib/symbology.js";
import { RAIN_CLASSES, rainCss } from "./lib/rain.js";
import { cloudSwatchStyle } from "./lib/clouds.js";
import { cssVar, currentTheme, onThemeChange, setTheme } from "./lib/theme.js";
import { createMap, INDONESIA_BOUNDS } from "./map/create-map.js";
import { LegendControl } from "./map/legend-control.js";
import { reliefLegend, setReliefFactor } from "./map3d/relief-colors.js";
import { ReadoutControl } from "./map/readouts.js";
import { MapToolbar } from "./map/toolbar.js";
import { createFreshness } from "./ui/freshness.js";
import { createLanding } from "./ui/landing.js";
import { createLayerPanel } from "./ui/layer-panel.js";
import { createMarkerFilter } from "./ui/marker-filter.js";
import { createOverview } from "./ui/overview.js";
import { createRiskDetail } from "./ui/risk-detail.js";
import { createSearch } from "./ui/search.js";
import { createSidebar } from "./ui/sidebar.js";
import { createSintesis } from "./ui/sintesis.js";
import { hideSplashWhen } from "./ui/splash.js";
import { createTabs } from "./ui/tabs.js";

const $ = (selector) => document.querySelector(selector);
const px = (name) => parseFloat(cssVar(name)) || 0;

const EARTHQUAKE_REFRESH_MS = 60_000;
const VOLCANO_REFRESH_MS = 10 * 60_000;
// Peringatan dini cuaca BMKG disinkronkan server tiap 5 menit; notifikasi SSE
// memicu pemuatan lebih awal saat ada peringatan baru.
const CAP_REFRESH_MS = 5 * 60_000;
// Produk CEWS dasarian di-cache server 3 jam; daftar di Ikhtisar cukup dicek tiap 30 menit.
const RAIN_WARNING_REFRESH_MS = 30 * 60_000;
// Indikasi SIGAP dihitung server tiap 12 jam; hasil run baru terlihat paling lambat 10 menit kemudian.
const OUTLOOK_REFRESH_MS = 10 * 60_000;
const HAZARD_OPACITY = 0.65;
const PLACE_ZOOM = 13;

// Ikon untuk elemen statis di index.html (atribut data-icon).
for (const el of document.querySelectorAll("[data-icon]"))
  el.insertAdjacentHTML("afterbegin", icons[el.dataset.icon]);

// ---------- Panel samping (di HP menjadi lembar bawah) ----------
const sidebar = createSidebar({
  element: $("#sidebar"),
  handle: $("#sheet-handle"),
  mainView: $("#main-view"),
  detailView: $("#detail-view"),
  chatView: $("#chat-view"),
  analysisView: $("#analysis-view"),
});
// Tab yang sedang terbuka: analisis wilayah menyembunyikan peta status Sintesis
// selama terbuka dan memulihkannya bila tab itu masih yang aktif.
let activeTab = "tab-ikhtisar";
createTabs($(".tabs"), {
  onChange(id) {
    activeTab = id;
    $("#main-scroll").scrollTop = 0;
    sidebar.expand();
    // Tab Sintesis memakai panel lebar (di desktop) dan peta status kab/kota.
    const wide = id === "tab-sintesis";
    document.documentElement.classList.toggle("panel-wide", wide);
    if (wide) sintesis.show();
    else sintesis.hide();
    // Lebar panel berubah: pusat pandang medan 3D ikut bergeser.
    terrain.refit();
  },
});

// Popup yang digeser otomatis ke dalam layar tidak boleh tertutup bilah atas,
// panel samping/lembar bawah, atau bilah alat kanan.
L.Popup.mergeOptions(
  sidebar.isMobile()
    ? {
        autoPanPaddingTopLeft: L.point(12, px("--topbar-h") + 32),
        autoPanPaddingBottomRight: L.point(64, px("--sheet-peek") + 16),
      }
    : {
        autoPanPaddingTopLeft: L.point(
          px("--sidebar-w") + 48,
          px("--topbar-h") + 48,
        ),
        autoPanPaddingBottomRight: L.point(80, 32),
      },
);

// ---------- Peta dan kontrolnya ----------
const { map, basemaps } = createMap($("#map"), { theme: currentTheme() });

// Selama analisis wilayah terbuka, legenda peta ikut terbuka di kiri bawah (kunci
// warna kelas ada di sana) dan wilayah dibidik di sebelah kanannya, supaya tidak ada
// bagian wilayah yang tertutup. Di jendela yang terlalu sempit untuk keduanya,
// legenda tetap terlipat. Benderanya diatur bagian Analisis wilayah di bawah.
const TOOLBAR_PAD_PX = 84;
const LEGEND_GAP_PX = 24;
const MIN_MAP_BESIDE_LEGEND_PX = 440;
let legendBesideRegion = false;
// Tepi kiri area peta di sebelah kanan legenda (px dari tepi peta), atau null bila
// sisa lebarnya tidak cukup untuk membidik sebuah wilayah.
function leftBesideLegend() {
  const mapBox = map.getContainer().getBoundingClientRect();
  const left = legend.getContainer().getBoundingClientRect().right - mapBox.left + LEGEND_GAP_PX;
  return mapBox.width - TOOLBAR_PAD_PX - left >= MIN_MAP_BESIDE_LEGEND_PX ? left : null;
}

// Lebar kolom kontrol di kanan atas peta (panah utara, bilah alat) yang sedang tampil,
// dihitung dari tepi kanan peta.
function rightControlsWidth() {
  const mapBox = map.getContainer().getBoundingClientRect();
  let width = 0;
  for (const control of map.getContainer().querySelectorAll(".leaflet-top.leaflet-right .leaflet-control")) {
    const box = control.getBoundingClientRect();
    if (box.width > 0 && box.height > 0) width = Math.max(width, mapBox.right - box.left);
  }
  return width;
}

// Peta memenuhi layar dan sebagian tertutup panel melayang. viewPadding()
// menghitung ruang itu supaya hasil yang dibidik tidak tersembunyi. `detail` =
// hasil akan dibuka di panel detail (lembar bawah diperluas di HP).
function viewPadding({ detail = false } = {}) {
  if (document.documentElement.classList.contains("is-presenting") && !sidebar.isMobile()) {
    // Dalam presentasi, takarir menutup tepi bawah. Gunakan seluruh lebar
    // di atasnya untuk poligon, dengan ruang bagi alat peta di sebelah kanan.
    const height = $(".aw-story").offsetHeight;
    return { paddingTopLeft: [42, 36], paddingBottomRight: [TOOLBAR_PAD_PX, height + px("--gap") + 24] };
  }
  const forResult = detail || sidebar.isDetailOpen();
  // Label jarak menjulur ±30 px di atas titik ujung garis; beri ruang ekstra.
  const top = px("--gap") + px("--topbar-h") + (forResult ? 48 : 16);
  if (sidebar.isMobile()) {
    const covered = sidebar.coveredHeight(forResult ? { expanded: true } : {});
    // Saat menampilkan seluruh Indonesia, bilah alat boleh menutupi tepi peta
    // supaya peta tidak mengecil di layar sempit. Selama analisis wilayah terbuka,
    // wilayahnya yang harus terlihat utuh: ruang di kanan diukur dari kontrol yang
    // benar-benar tampil (panah utara dan alat yang sedang terlipat atau terbuka).
    const analysisOpen = document.documentElement.classList.contains("is-analysis");
    const right = analysisOpen ? rightControlsWidth() + 12 : forResult ? 68 : 8;
    return {
      paddingTopLeft: [8, top],
      paddingBottomRight: [right, covered + 8],
    };
  }
  const left = px("--gap") + px("--sidebar-w") + 32;
  // Legenda yang dibuka analisis wilayah ikut dihitung sebagai ruang tertutup.
  const besideLegend = legendBesideRegion && legend.getContainer().classList.contains("is-open") ? leftBesideLegend() : null;
  return {
    paddingTopLeft: [Math.max(left, besideLegend ?? 0), top + 8],
    paddingBottomRight: [TOOLBAR_PAD_PX, 40],
  };
}

map.fitBounds(INDONESIA_BOUNDS, viewPadding());
const legend = new LegendControl().addTo(map);
new ReadoutControl().addTo(map);

// ---------- Halaman depan ----------
// Profil situs di atas aplikasi yang sudah berjalan; "Buka peta" membuka
// aplikasi di belakangnya dalam tampilan biasa.
const landing = createLanding({
  element: $("#landing"),
  app: [$(".topbar"), $("#sidebar"), $("#map"), $("#toasts"), $("#track-chip")],
  // Di HP fokus ke pegangan lembar bawah: fokus di dalam lembar akan
  // membukanya dan menutupi peta.
  focusAfter: () => (sidebar.isMobile() ? $("#sheet-handle") : $("#sidebar")),
  // Pencarian dari halaman depan diteruskan ke kotak pencarian aplikasi.
  onSearch(q) {
    const input = $("#search input");
    input.value = q;
    input.focus();
    input.form.requestSubmit();
  },
  onLocate: () => locateUser(),
});

// ---------- Cek risiko: pencarian, lokasi saya, dan pilih titik ----------
const riskDetail = createRiskDetail($("#detail-view"), {
  sidebar,
  onClose: () => risk.clear(),
  onFit: () => risk.fitToResult(),
  // Medan 3D di sekitar titik yang dicek; di HP lembar bawah dikecilkan dulu.
  onTerrain() {
    sidebar.collapse();
    terrain.open({ focus: risk.point });
  },
  onRetry: () => risk.retry(),
  // Rute aman ke titik evakuasi/fasilitas di daftar kartu cek risiko.
  onRoute: (id) => {
    const facility = evacuation.get(id);
    if (facility) requestRoute(facility);
  },
  onRouteMode: (mode) => route && requestRoute(route.facility, mode),
  onClearRoute: clearRoute,
  onTrack: toggleTracking,
  // Dari satu titik ke kab/kotanya: kartu cek risiko ditutup dulu supaya penanda
  // dan cincin jaraknya tidak tertinggal di peta analisis.
  onAnalyze(region) {
    risk.clear();
    openAnalysis(region.kode, region);
  },
});
const toolbar = new MapToolbar({
  basemaps,
  onHome: () => flyToBounds(map, INDONESIA_BOUNDS, viewPadding()),
  onLocate: locateUser,
  onPick: togglePicking,
  onTrack: toggleTracking,
  onAsk: () => assistant.toggle(),
  // Selama medan 3D terbuka tombol zoom menggerakkan adegan 3D, bukan peta 2D
  // yang sedang tersembunyi.
  onZoom(delta) {
    if (terrain.isOpen) terrain.zoomBy(delta);
    else if (delta > 0) map.zoomIn();
    else map.zoomOut();
  },
  onTerrain: () => terrain.toggle(),
  onRelief: () => terrain.cycleRelief(),
  onOrbit: () => terrain.toggleOrbit(),
}).addTo(map);

// ---------- Tampilan medan 3D ----------
// Mode kedua peta (MapLibre): isi peta 2D digambar ulang di atas relief. Lapisan,
// popup, dan cek risiko tetap diatur peta Leaflet; lihat features/terrain.js.
// Keterangan warna elevasi masuk ke legenda selama 3D terbuka di peta dasar kanvas.
// Keadaan 3D berubah tiap kali pembesaran relief berganti: angkanya diperbarui di
// tempat, dan legenda hanya disusun ulang bila keterangannya memang berubah.
let reliefLegendKey = "";
// Keterangan yang bukan lapisan (warna elevasi medan 3D, analisis wilayah) berbagi
// satu daftar di legenda; tiap pemilik hanya mengganti bagiannya sendiri.
const extraLegend = { analysis: [], relief: [] };
function setExtraLegend(owner, blocks) {
  extraLegend[owner] = blocks;
  legend.setExtraBlocks([...extraLegend.analysis, ...extraLegend.relief]);
}
const terrain = createTerrain({
  map,
  viewPadding,
  onChange(state) {
    toolbar.setTerrain(state);
    layerPanel.setTerrainMode(state.open);
    setReliefFactor(state.relief);
    const key = state.tint ? state.tone : "";
    if (key === reliefLegendKey) return;
    reliefLegendKey = key;
    setExtraLegend(
      "relief",
      state.tint
        ? [
            {
              title: "Warna elevasi (medan 3D)",
              html: () => reliefLegend(state.tone),
            },
          ]
        : [],
    );
  },
});
const ctaPick = $('[data-action="pick"]');
const risk = createRiskCheck({
  map,
  card: riskDetail,
  viewPadding,
  onPickingChange(active) {
    toolbar.setPicking(active);
    ctaPick.setAttribute("aria-pressed", String(active));
  },
  // Setelah profil tampil: titik evakuasi terdekat, wilayah notifikasi bila titik
  // ini lokasi pengguna, dan rute yang menunggu titik asal.
  onResult({ profile, latlng, label, signal }) {
    evacuation.load(latlng, signal).then(() => {
      if (!pendingRoute) return;
      const facility = pendingRoute;
      pendingRoute = null;
      requestRoute(facility);
    });
    if (label === "Lokasi Anda" || label === "Posisi Anda") {
      const wilayah = profile.location.wilayah;
      notifications.setArea({ lat: latlng.lat, lon: latlng.lng, kode: wilayah?.kode ?? null, nama: wilayah?.nama ?? label, provinsi: wilayah?.provinsi ?? null });
    }
  },
  onClear() {
    evacuation.clear();
    clearRoute();
  },
});

// ---------- Titik evakuasi, rute aman, dan pantau posisi ----------
const evacuation = createEvacuation({ map, card: riskDetail, onRoute: routeTo });
const safeRoute = createSafeRoute({ map, viewPadding });
const tracking = createTracking({
  map,
  chip: $("#track-chip"),
  viewPadding: markerPadding,
  progress: (latlng) => safeRoute.progress(latlng),
  onPosition({ latlng, first }) {
    // Posisi pertama menjadi wilayah notifikasi. Kab/kotanya belum diketahui,
    // jadi peringatan cuaca dicocokkan dengan jarak (lihat features/notifications.js).
    if (first) notifications.setArea({ lat: latlng.lat, lon: latlng.lng, kode: null, nama: "Posisi yang dipantau", provinsi: null });
  },
  onStop() {
    toolbar.setTracking(false);
    if (route?.data) riskDetail.renderRoute(route.data, { name: facilityName(route.facility), mode: route.mode, tracking: false });
  },
});

let route = null; // { facility, mode, data }
let pendingRoute = null;

// Dari popup penanda (juga lapisan titik evakuasi nasional): bila kartu cek risiko
// belum terbuka, titik asal ditentukan dulu (posisi dipantau atau "Lokasi saya").
function routeTo(facility) {
  if (sidebar.isDetailOpen() && risk.point) {
    requestRoute(facility);
    return;
  }
  pendingRoute = facility;
  if (tracking.position) risk.check(tracking.position, { label: "Posisi Anda" });
  else locateUser();
}

async function requestRoute(facility, mode = route?.mode ?? "jalan_kaki") {
  const origin = tracking.position ?? risk.point;
  if (!origin) return;
  const name = facilityName(facility);
  route = { facility, mode, data: null };
  riskDetail.routeLoading(name, mode);
  evacuation.highlight(facility.id);
  try {
    const data = await safeRoute.request({
      from: { lat: origin.lat, lon: origin.lng },
      to: { lat: facility.lat, lon: facility.lon },
      mode,
    });
    route.data = data;
    riskDetail.renderRoute(data, { name, mode, tracking: tracking.active });
    tracking.refresh();
  } catch (err) {
    if (err.name !== "AbortError") riskDetail.routeError(err.message, name, mode);
  }
}

function clearRoute() {
  route = null;
  safeRoute.clear();
  riskDetail.clearRoute();
  evacuation.highlight(null);
  tracking.refresh();
}

function toggleTracking() {
  const active = tracking.toggle();
  toolbar.setTracking(active);
  if (route?.data) riskDetail.renderRoute(route.data, { name: facilityName(route.facility), mode: route.mode, tracking: active });
}

// Di HP lembar bawah dikecilkan dulu supaya peta terlihat saat memilih titik.
function togglePicking() {
  sidebar.collapse();
  risk.togglePicking();
}

createSearch($("#search"), {
  onSelect(place) {
    const target = L.latLng(place.lat, place.lon);
    flyToBounds(map, place.bounds ?? target.toBounds(2_000), {
      maxZoom: PLACE_ZOOM,
      ...viewPadding({ detail: true }),
    });
    risk.check(target, { label: place.name });
  },
  // Tombol "Analisis" pada hasil kab/kota: langsung ke analisis wilayahnya.
  onAnalyze(place) {
    risk.clear();
    openAnalysis(place.kode, { nama: place.name });
  },
});

$("#panel-ikhtisar").addEventListener("click", (event) => {
  const action = event.target.closest("[data-action]")?.dataset.action;
  if (action === "locate") locateUser();
  else if (action === "pick") togglePicking();
});

function locateUser() {
  if (!navigator.geolocation) {
    riskDetail.showMessage(
      "Browser ini tidak mendukung penentuan lokasi. Cari lokasi secara manual.",
    );
    return;
  }
  // Browser menolak penentuan lokasi di situs http:// (kecuali localhost).
  if (!window.isSecureContext) {
    riskDetail.showMessage(
      "Penentuan lokasi butuh koneksi aman (HTTPS). Buka situs lewat https://, atau cari lokasi secara manual.",
    );
    return;
  }
  riskDetail.showMessage("Mencari lokasi Anda…");
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      const here = L.latLng(coords.latitude, coords.longitude);
      const area = here.toBounds(Math.max(coords.accuracy * 2, 1_500));
      flyToBounds(map, area, {
        maxZoom: PLACE_ZOOM,
        ...viewPadding({ detail: true }),
      });
      risk.check(here, { label: "Lokasi Anda", accuracyM: coords.accuracy });
    },
    (err) =>
      riskDetail.showMessage(
        err.code === err.PERMISSION_DENIED
          ? "Izin lokasi ditolak. Izinkan akses lokasi di browser, atau cari lokasi secara manual."
          : "Lokasi tidak dapat ditentukan. Coba lagi atau cari lokasi secara manual.",
      ),
    { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
  );
}

// ---------- Tema gelap/terang ----------
// Tema hanya mengubah antarmuka; peta dasar dipilih sendiri di bilah alat.
const themeToggle = $("#theme-toggle");
function labelThemeToggle(theme) {
  const next = theme === "dark" ? "terang" : "gelap";
  if (themeToggle) {
    themeToggle.setAttribute("aria-label", `Ganti ke mode ${next}`);
    themeToggle.title = `Ganti ke mode ${next}`;
  }
  document.querySelectorAll('[data-action="toggle-theme"]').forEach((btn) => {
    btn.setAttribute("aria-label", `Ganti ke mode ${next}`);
    btn.title = `Ganti ke mode ${next}`;
  });
}
labelThemeToggle(currentTheme());
if (themeToggle) {
  themeToggle.addEventListener("click", () =>
    setTheme(currentTheme() === "dark" ? "light" : "dark"),
  );
}
document.querySelectorAll('[data-action="toggle-theme"]').forEach((btn) => {
  btn.addEventListener("click", () =>
    setTheme(currentTheme() === "dark" ? "light" : "dark"),
  );
});
onThemeChange(labelThemeToggle);

// ---------- Lapisan ----------
const freshness = createFreshness($("#freshness"));
// Klik titik gempa/gunung api: peta terbang mendekat ke area yang tidak tertutup
// panel. Di HP, sisi kanan juga dikosongkan untuk bilah alat supaya popup di
// atas titik tidak menabraknya.
function markerPadding() {
  const padding = viewPadding();
  if (sidebar.isMobile())
    padding.paddingBottomRight = [68, padding.paddingBottomRight[1]];
  return padding;
}
const earthquakes = createEarthquakeLayer(map, { viewPadding: markerPadding });
const volcanoes = createVolcanoLayer(map, { viewPadding: markerPadding });
const reportLoadError = (name) => (err) => freshness.fail(name, err);
// CEWS yang ditolak BMKG bukan galat pemuatan: dicatat sebagai sumber tidak tersedia,
// tanpa galat di konsol dan tanpa status "Sebagian data gagal dimuat" (lib/cews.js).
const reportRainWarningError = (err) =>
  isCewsRefused(err)
    ? freshness.unavailable("Peringatan hujan", CEWS_REFUSED.why)
    : freshness.fail("Peringatan hujan", err);
const rainWarnings = createRainWarningLayer({
  onError: (err) => {
    if (isCewsRefused(err)) showRainUnavailable(err);
    else reportRainWarningError(err);
  },
});
// Waktu IMERG yang gagal dibaca tidak fatal: petanya jatuh ke data terbaru GIBS.
const rainNow = createImergLayer({
  onError: (err) => console.warn("Waktu IMERG tidak terbaca", err),
});
const landslideHistory = createLandslideHistoryLayer({
  onError: reportLoadError("Riwayat longsor"),
});
// Data luar negeri sebagai pembanding, mati bawaan: katalog gempa USGS (Amerika
// Serikat) dan citra awan Himawari-9 (JMA, Jepang). Data BMKG tetap yang utama.
const usgsQuakes = createUsgsLayer(map, {
  viewPadding: markerPadding,
  onLoad: (collection) => freshness.ok("Gempa USGS", collection.meta.synced_at),
  onError: reportLoadError("Gempa USGS"),
});
// Pembanding dari Eropa, juga mati bawaan: katalog gempa EMSC (sebagian besar
// katalog lengkap BMKG, termasuk gempa kecil) dan peringatan bencana GDACS.
const emscQuakes = createEmscLayer(map, {
  viewPadding: markerPadding,
  onLoad: (collection) => freshness.ok("Gempa EMSC", collection.meta.synced_at),
  onError: reportLoadError("Gempa EMSC"),
});
// Katalog gempa GFZ (Jerman) dengan mekanisme sumber, dihitung dari jaringan
// seismograf GEOFON yang 21 stasiunnya ada di Indonesia; juga mati bawaan.
const gfzQuakes = createGfzLayer(map, {
  viewPadding: markerPadding,
  onLoad: (collection) => freshness.ok("Gempa GFZ", collection.meta.synced_at),
  onError: reportLoadError("Gempa GFZ"),
});
const seismicStations = createSeismicStationLayer({
  onError: reportLoadError("Stasiun seismograf"),
});
// Muka laut dari alat pasang surut di pelabuhan Indonesia (lewat IOC–UNESCO),
// mati bawaan: pengamatan langsung pasang surut, rob, dan tsunami bila ada.
const seaLevel = createSeaLevelLayer(map, {
  viewPadding: markerPadding,
  onLoad: (collection) => freshness.ok("Muka laut", collection.meta.fetched_at),
  onError: reportLoadError("Muka laut"),
});
const gdacsAlerts = createGdacsLayer(map, {
  viewPadding: markerPadding,
  onLoad: (collection) => freshness.ok("Peringatan GDACS", collection.meta.fetched_at),
  onError: reportLoadError("Peringatan GDACS"),
});
// Hujan terukur di stasiun cuaca BMKG (laporan lewat jaringan WMO, diambil dari
// NOAA), mati bawaan: hasil ukur alat di lapangan, bukan prakiraan atau satelit.
const weatherStations = createWeatherStationLayer(map, {
  viewPadding: markerPadding,
  onLoad: (collection) => freshness.ok("Hujan terukur", collection.meta.synced_at),
  onError: reportLoadError("Hujan terukur"),
});
// Peringatan dini cuaca BMKG (CAP): datanya dimuat refreshCap() untuk peta dan Ikhtisar.
const cap = createCapLayer(map, { viewPadding: markerPadding });
// Semua titik evakuasi OSM se-Indonesia, mati bawaan; titik terdekat dari cek
// risiko digambar terpisah (features/evacuation.js).
const evacuationSites = createEvacuationSitesLayer({
  onLoad: (collection) => freshness.ok("Titik evakuasi", collection.meta.synced_at),
  onError: reportLoadError("Titik evakuasi"),
  onRoute: routeTo,
});
// Seperti IMERG, waktu citra yang gagal dibaca tidak fatal.
const clouds = createCloudLayer({
  onError: (err) => console.warn("Waktu citra Himawari-9 tidak terbaca", err),
});
// Indikasi SIGAP 3 hari per kab/kota. Popup membandingkannya dengan peringatan
// resmi CEWS BMKG dan bisa membuka cek risiko di titik pantau terparah.
const outlook = createOutlookLayer({
  onError: reportLoadError("Indikasi SIGAP"),
  officialRain(kode) {
    if (!rainSummary?.published) return null;
    return {
      level: rainSummary.regions.find((r) => r.kode === kode)?.level ?? 0,
      period: cewsPeriod(rainSummary, { short: true }),
    };
  },
  onCheckPoint({ lat, lon, hazard }) {
    const target = L.latLng(lat, lon);
    flyToBounds(map, target.toBounds(3_000), {
      maxZoom: PLACE_ZOOM,
      ...viewPadding({ detail: true }),
    });
    risk.check(target, {
      label: `Titik pantau ${HAZARD_NAMES[hazard].toLowerCase()}`,
    });
  },
  onAnalyze: ({ kode, nama, provinsi, hazard }) => openAnalysis(kode, { nama, provinsi, hazard }),
});

const symbol = {
  cap: `<span class="sym cap-swatch" style="--c:${CEWS_LEVELS[1].color}"></span>`,
  evacuation: '<span class="sym facility-dot" style="--c:#2e7d32"></span>',
  quake: `<span class="sym quake-swatch" style="--c:${DEPTH_CLASSES[0].color}"></span>`,
  usgs: `<span class="sym usgs-swatch" style="--c:${DEPTH_CLASSES[0].color}"></span>`,
  emsc: `<span class="sym emsc-swatch" style="--c:${DEPTH_CLASSES[0].color}"></span>`,
  // Bola fokus sesar naik sebagai contoh simbol gempa GFZ.
  gfz: `<img class="sym" src="${beachballUrl({ strike: 300, dip: 30, rake: 90 }, { size: 16, fill: DEPTH_CLASSES[0].color, outline: INK })}" width="16" height="16" alt="" />`,
  seismo: `<span class="sym">${SEISMO_SYMBOL}</span>`,
  tide: `<span class="sym facility-pin tide-pin tide-pin--legend" style="--c:${TIDE_GAUGE.active.color}">${icons.tide}</span>`,
  gdacs: `<img class="gdacs-legend-icon" src="${gdacsIconUrl("FL", "orange")}" width="15" height="19" alt="" />`,
  volcano: volcanoSwatch(3),
  fault: '<span class="sym sym-line" style="--sym:var(--fault-color)"></span>',
  plate:
    '<span class="sym sym-line sym-line--thick" style="--sym:var(--plate-color)"></span>',
  boundary:
    '<span class="sym sym-line sym-line--thin" style="--sym:var(--boundary-color)"></span>',
  rain: `<span class="sym rain-swatch" style="--c:${CEWS_LEVELS[1].color}"></span>`,
  station: '<span class="sym rain-pill"></span>',
  imerg: `<span class="sym ramp-swatch">${[1, 2, 4].map((i) => `<span style="background:${rainCss(RAIN_CLASSES[i].mm)}"></span>`).join("")}</span>`,
  clouds: `<span class="sym ramp-swatch">${[-30, -50, -65, -85].map((c) => `<span class="cloud-swatch" style="${cloudSwatchStyle(c)}"></span>`).join("")}</span>`,
  landslide: landslideSymbol(),
  rawan: `<span class="sym ramp-swatch">${HAZARD_CLASSES.map((c) => `<span style="background:${c.color}"></span>`).join("")}</span>`,
};

// Peta rawan InaRISK dibagikan ke fitur masing-masing, tetapi tetap hanya satu
// yang tampil sekaligus (`rawan: true`) supaya warnanya tidak saling menutupi.
// Semua raster rawan dicatat: analisis wilayah menyembunyikannya selama terbuka.
const rawanLayers = [];
const rawan = (id, name) => {
  const hazard = HAZARDS.find((h) => h.id === id);
  const layer = createHazardLayer(hazard, HAZARD_OPACITY);
  rawanLayers.push(layer);
  return {
    label: `Zona rawan ${name}`,
    description: "InaRISK BNPB · satu peta rawan tampil sekaligus",
    legendTitle: `Indeks bahaya ${hazard.label.toLowerCase()}`,
    symbol: symbol.rawan,
    layer,
    legend: hazardLegend,
    rawan: true,
  };
};
const zkgtLayer = createZkgtLayer(HAZARD_OPACITY);
rawanLayers.push(zkgtLayer);

// Muka laut berguna untuk tsunami (fitur gempa) dan rob (fitur banjir), jadi
// muncul di keduanya.
const seaLevelItem = {
  label: "Muka laut (alat pasang surut)",
  description: "UNESCO/IOC · ±12 pelabuhan · data tiap menit · grafik 12 jam",
  legendTitle: "Muka laut (alat pasang surut)",
  symbol: symbol.tide,
  layer: seaLevel.layer,
  legend: seaLevelLegend,
};

// GDACS mencakup beberapa jenis bencana, jadi muncul di fitur gunung api dan banjir.
const gdacsItem = {
  label: "Peringatan GDACS (Uni Eropa–PBB)",
  description: "Banjir, gempa, gunung api, siklon, kebakaran hutan · Oranye/Merah 12 bulan, Hijau 7 hari",
  legendTitle: "Peringatan GDACS",
  symbol: symbol.gdacs,
  layer: gdacsAlerts.layer,
  legend: gdacsLegend,
};

// ---------- Sintesis: status tiap kab/kota ----------
// Lapisan kab/kota lain disembunyikan selama tab Sintesis terbuka supaya
// warnanya tidak bercampur dengan peta status.
const sintesis = createSintesis({
  container: $("#sintesis"),
  map,
  flyTo(bounds) {
    // Di HP lembar bawah diturunkan dulu supaya wilayahnya tidak tertutup.
    if (sidebar.isMobile()) sidebar.collapse();
    flyToBounds(map, L.latLngBounds(bounds), { maxZoom: 10, ...viewPadding() });
  },
  hideWhileShown: [...Object.values(outlook.views), rainWarnings, cap.layer],
  onError: reportLoadError("Status wilayah"),
  onAnalyze: (region) => openAnalysis(region.kode, region),
});

const layerPanel = createLayerPanel({
  map,
  container: $("#layer-controls"),
  legend,
  rawanOpacity: HAZARD_OPACITY,
  supports3d: terrain.supports,
  // Dikelompokkan per fitur SIGAP. "Utama" = lembaga Indonesia,
  // "Pembanding" = data luar negeri.
  features: [
    {
      id: "gempa",
      title: "Gempa",
      heading: "Gempa bumi",
      icon: icons.quake,
      sections: [
        {
          title: "Utama",
          note: "BMKG · InaRISK",
          items: [
            {
              label: "Gempa BMKG",
              description: "M ≥ 5 dan gempa dirasakan · 7 hari · tiap menit",
              legendTitle: "Gempa BMKG (7 hari)",
              symbol: symbol.quake,
              layer: earthquakes.layer,
              legend: earthquakeLegend,
              on: true,
            },
            rawan("gempa", "gempa bumi"),
          ],
        },
        {
          title: "Pembanding",
          note: "Amerika · Eropa",
          items: [
            {
              label: "Gempa USGS",
              description: "Amerika Serikat · mulai ±M4 · 7 hari · tiap menit · dampak PAGER dan longsor akibat gempa",
              legendTitle: "Gempa USGS (7 hari)",
              symbol: symbol.usgs,
              layer: usgsQuakes.layer,
              legend: usgsLegend,
            },
            {
              label: "Gempa EMSC (katalog lengkap)",
              description: "Eropa · sebagian besar katalog BMKG · mulai ±M1 · 7 hari · tiap 2 menit",
              legendTitle: "Gempa EMSC (7 hari)",
              symbol: symbol.emsc,
              layer: emscQuakes.layer,
              legend: emscLegend,
            },
            {
              label: "Gempa GFZ (mekanisme sumber)",
              description: "Jerman · mulai ±M4,3 · 7 hari · jenis sesar untuk ±Mw 5 ke atas",
              legendTitle: "Gempa GFZ (7 hari)",
              symbol: symbol.gfz,
              layer: gfzQuakes.layer,
              legend: gfzLegend,
            },
          ],
        },
        {
          title: "Terukur di lapangan",
          note: "GFZ–BMKG · UNESCO/IOC",
          items: [
            {
              label: "Stasiun seismograf GEOFON",
              description: "21 stasiun GFZ–BMKG dan 1 stasiun jaringan global AS di Indonesia",
              legendTitle: "Stasiun seismograf internasional",
              symbol: symbol.seismo,
              layer: seismicStations,
              legend: seismicStationLegend,
            },
            seaLevelItem,
          ],
        },
      ],
    },
    {
      id: "gunungapi",
      title: "Gunung api",
      icon: icons.mountain,
      sections: [
        {
          title: "Utama",
          note: "PVMBG · InaRISK",
          items: [
            {
              label: "Status gunung api",
              description: "PVMBG — MAGMA · 69 gunung api · tiap 30 menit",
              legendTitle: "Status gunung api (PVMBG)",
              symbol: symbol.volcano,
              layer: volcanoes.layer,
              legend: volcanoLegend,
              on: true,
            },
            rawan("gunungapi", "gunung api"),
          ],
        },
        { title: "Pembanding", note: "Eropa–PBB", items: [gdacsItem] },
      ],
    },
    {
      id: "hujan",
      title: "Hujan & cuaca",
      heading: "Hujan dan cuaca",
      icon: icons.rain,
      sections: [
        {
          title: "Utama",
          note: "BMKG · InaRISK",
          items: [
            {
              label: "Peringatan dini cuaca BMKG",
              description: "Kecamatan yang diperingatkan · berlaku ±2 jam · tiap 5 menit",
              legendTitle: "Peringatan dini cuaca (BMKG)",
              symbol: symbol.cap,
              layer: cap.layer,
              legend: capLegend,
              on: true,
            },
            {
              label: "Peringatan hujan tinggi BMKG",
              description: "Per dasarian · kab/kota Waspada ke atas",
              legendTitle: "Peringatan hujan tinggi (BMKG)",
              symbol: symbol.rain,
              layer: rainWarnings,
              legend: rainWarningLegend,
            },
            rawan("cuaca", "cuaca ekstrem"),
          ],
        },
        {
          title: "Terukur di lapangan",
          note: "BMKG · lewat NOAA",
          items: [
            {
              label: "Hujan terukur 24 jam",
              description: "Penakar hujan ±55 stasiun cuaca BMKG · tiap 6 jam · plus cuaca bandara",
              legendTitle: "Hujan terukur di stasiun (24 jam)",
              symbol: symbol.station,
              layer: weatherStations.layer,
              legend: weatherStationLegend,
            },
          ],
        },
        {
          title: "Pembanding",
          note: "NASA · JMA",
          items: [
            {
              label: "Hujan terkini dari satelit",
              description: "NASA IMERG · rata-rata 30 menit, terlambat ±4–6 jam",
              legendTitle: "Hujan satelit (NASA IMERG)",
              symbol: symbol.imerg,
              layer: rainNow,
              legend: imergLegend,
            },
            {
              label: "Citra awan Himawari-9",
              description: "JMA Jepang · inframerah tiap 10 menit, terlambat ±1 jam",
              legendTitle: "Awan dari satelit (Himawari-9, JMA)",
              symbol: symbol.clouds,
              layer: clouds,
              legend: cloudLegend,
            },
          ],
        },
      ],
    },
    {
      id: "indikasi",
      title: "Indikasi 3 hari",
      heading: "Indikasi SIGAP · 3 hari",
      icon: icons.alert,
      note: "Per kab/kota",
      description:
        "Olahan SIGAP: prakiraan hujan ECMWF (Open-Meteo) × zona bahaya InaRISK, dihitung ulang tiap 12 jam. Indikasi sistem, bukan peringatan resmi; popupnya membandingkan dengan peringatan CEWS BMKG.",
      sections: [
        {
          id: "indikasi",
          label: "Indikasi SIGAP 3 hari",
          exclusive: true,
          items: OUTLOOK_VIEWS.map((view) => ({
            label: view.label,
            legendTitle: `Indikasi SIGAP 3 hari · ${view.label.toLowerCase()}`,
            layer: outlook.views[view.id],
            legend: outlookLegend(view.id),
            on: view.id === "tertinggi",
          })),
        },
      ],
    },
    {
      id: "banjir",
      title: "Banjir",
      icon: icons.flood,
      sections: [
        { title: "Utama", note: "InaRISK BNPB", items: [rawan("banjir", "banjir")] },
        {
          title: "Terukur di lapangan",
          note: "UNESCO/IOC",
          items: [seaLevelItem],
          description: "Muka laut di pelabuhan: pasang tinggi dan rob terbaca di grafiknya.",
        },
        {
          title: "Pembanding",
          note: "Eropa–PBB",
          items: [gdacsItem],
          description: "Prakiraan debit sungai 7 hari GloFAS (Copernicus) tampil di hasil cek risiko lokasi.",
        },
      ],
    },
    {
      id: "longsor",
      title: "Longsor",
      heading: "Tanah longsor",
      icon: icons.landslide,
      sections: [
        {
          title: "Utama",
          note: "PVMBG · InaRISK",
          items: [
            {
              label: "Riwayat longsor",
              description: "PVMBG dan MAGMA · kejadian sejak 2008",
              legendTitle: "Riwayat longsor (PVMBG)",
              symbol: symbol.landslide,
              layer: landslideHistory,
              legend: landslideLegend,
            },
            {
              label: "Kerentanan gerakan tanah",
              description: "PVMBG (ZKGT) · satu peta rawan tampil sekaligus",
              legendTitle: "Zona kerentanan gerakan tanah (PVMBG)",
              symbol: symbol.rawan,
              layer: zkgtLayer,
              legend: zkgtLegend,
              rawan: true,
            },
            rawan("longsor", "tanah longsor"),
          ],
        },
        {
          title: "Pembanding",
          note: "Amerika",
          items: [],
          description:
            "Perkiraan longsor dan likuefaksi akibat gempa (USGS Ground Failure) tampil di popup gempa USGS. Nyalakan Gempa USGS di fitur Gempa.",
        },
      ],
    },
    {
      id: "evakuasi",
      title: "Evakuasi",
      icon: icons.shelter,
      note: "OpenStreetMap",
      sections: [
        {
          items: [
            {
              label: "Titik evakuasi",
              description: "Tempat evakuasi dan titik kumpul yang terpetakan · ±1.600 titik",
              legendTitle: "Titik evakuasi (OpenStreetMap)",
              symbol: symbol.evacuation,
              layer: evacuationSites,
              legend: evacuationSitesLegend,
            },
          ],
          description: "Rute aman ke titik evakuasi terdekat dibuat dari hasil cek risiko lokasi.",
        },
      ],
    },
    {
      id: "referensi",
      title: "Referensi",
      heading: "Geologi & wilayah",
      icon: icons.map,
      sections: [
        {
          items: [
            {
              label: "Sesar aktif",
              description: "PuSGeN 2024 · 401 segmen",
              symbol: symbol.fault,
              layer: createFaultLayer(reportLoadError("Sesar")),
              legend: faultLegend,
              on: true,
            },
            {
              label: "Batas lempeng tektonik",
              description: "Bird (2003)",
              symbol: symbol.plate,
              layer: createPlateLayer(reportLoadError("Lempeng")),
              legend: plateLegend,
              on: true,
            },
            {
              label: "Batas kabupaten/kota",
              description: "Kepmendagri 2025 · 514 wilayah",
              symbol: symbol.boundary,
              layer: createBoundaryLayer(reportLoadError("Batas wilayah")),
              legend: boundaryLegend,
            },
          ],
        },
      ],
    },
  ],
});

// ---------- Analisis wilayah ----------
// Satu kab/kota: sebaran kelas bahaya yang dipotong di batas wilayah, riwayat,
// indikasi 3 hari, cerita peta, dan infografis (features/analisis-wilayah.js).
// Lapisan berwarna lain disembunyikan selama analisis terbuka supaya warna kelas
// tidak bercampur dengan indikasi, status Sintesis, atau peta rawan.
let legendOpenBefore = false;
let legendOpenInAnalysis = false;
const analysis = createRegionAnalysis({
  map,
  view: $("#analysis-view"),
  sidebar,
  viewPadding,
  terrain,
  layersToHide: () => [...Object.values(outlook.views), rainWarnings, cap.layer, landslideHistory, ...rawanLayers],
  // Legenda dibuka selama analisis (kuncinya ada di sana) bila peta cukup lebar
  // untuk menampilkan wilayah di sebelahnya (lihat leftBesideLegend), dan
  // dikembalikan ke keadaan semula saat analisis ditutup.
  setLegend(block) {
    const wasShown = extraLegend.analysis.length > 0;
    if (block && !wasShown) {
      legendOpenBefore = legend.getContainer().classList.contains("is-open");
      legendBesideRegion = !sidebar.isMobile() && leftBesideLegend() !== null;
      legend.setExpanded(legendBesideRegion);
    }
    setExtraLegend("analysis", block ? [block] : []);
    if (!block && wasShown) {
      legendBesideRegion = false;
      legend.setExpanded(legendOpenBefore);
    }
    // Ruang peta berubah bersama legenda; medan 3D yang sedang terbuka mengikutinya.
    terrain.refit();
  },
  onCheckPoint({ lat, lon, label }) {
    const target = L.latLng(lat, lon);
    flyToBounds(map, target.toBounds(3_000), { maxZoom: PLACE_ZOOM, ...viewPadding({ detail: true }) });
    risk.check(target, { label });
  },
  onOpenChange(open) {
    // Peta status Sintesis dan panel lebarnya hanya berlaku di tab Sintesis.
    const onSintesis = activeTab === "tab-sintesis";
    document.documentElement.classList.toggle("panel-wide", !open && onSintesis);
    if (onSintesis) {
      if (open) sintesis.hide();
      else sintesis.show();
    }
    // Alat peta mulai terlipat tiap kali analisis dibuka atau ditutup (lihat setFolded).
    toolbar.setFolded(true);
    terrain.refit();
  },
  // Selama cerita, kunci warna ada di kartu ceritanya sendiri: legenda dilipat supaya
  // peta lega, alat peta dilipat, lalu keduanya dikembalikan saat cerita selesai.
  onStoryChange(open) {
    if (open) legendOpenInAnalysis = legend.getContainer().classList.contains("is-open");
    legend.setExpanded(open ? false : legendOpenInAnalysis);
    toolbar.setFolded(true);
    terrain.refit();
  },
  onError: (err) => console.warn("Analisis wilayah gagal dimuat", err),
  // Lembar infografis baru dimuat saat diminta.
  openInfographic: (state, options) => import("./ui/infografis-wilayah.js").then((module) => module.openInfographic(state, options)),
});

function openAnalysis(kode, { nama, provinsi, hazard, compare, factor } = {}) {
  if (!kode) return;
  map.closePopup();
  analysis.open(kode, { nama, provinsi, ...(hazard ? { hazard } : {}), ...(compare ? { compare } : {}), ...(factor ? { factor } : {}) });
}

// ---------- Filter penanda (menu di bilah alat) ----------
createMarkerFilter({
  map,
  container: toolbar.filterMenu,
  earthquakes,
  volcanoes,
  onChange: (filtered) => toolbar.setFiltered(filtered),
});

// ---------- Ikhtisar & pembaruan data berkala ----------
const overview = createOverview({
  stats: {
    quakes24h: $("#stat-quakes-24h"),
    quakes24hSub: $("#stat-quakes-24h-sub"),
    quakesM5: $("#stat-quakes-m5"),
    volcanoes: $("#stat-volcanoes"),
    volcanoesSub: $("#stat-volcanoes-sub"),
  },
  quakeList: $("#quake-list"),
  volcanoList: $("#volcano-alerts"),
  capList: $("#cap-alerts"),
  capMeta: $("#cap-meta"),
  rainList: $("#rain-warnings"),
  rainMeta: $("#rain-warning-meta"),
  outlook: {
    counts: $("#outlook-counts"),
    list: $("#outlook-list"),
    meta: $("#outlook-meta"),
  },
  onSelectQuake(id) {
    sidebar.collapse();
    earthquakes.focus(id);
  },
  onSelectVolcano(kode) {
    sidebar.collapse();
    volcanoes.focus(kode);
  },
  // Kab/kota dari daftar peringatan hujan: layer CEWS dinyalakan, peta terbang
  // ke wilayahnya, lalu rincian peringatannya dibuka.
  onSelectCapAlert(identifier) {
    sidebar.collapse();
    cap.focus(identifier);
  },
  onSelectRainWarning(kode) {
    const region = rainSummary?.regions.find((r) => r.kode === kode);
    if (!region) return;
    sidebar.collapse();
    if (!map.hasLayer(rainWarnings)) map.addLayer(rainWarnings);
    map.once("moveend", () => {
      rainWarnings.eachLayer((feature) => {
        if (feature.feature.properties.kode === kode) feature.openPopup();
      });
    });
    flyToBounds(map, region.bounds, { maxZoom: 10, ...markerPadding() });
  },
  // Kab/kota dari daftar indikasi SIGAP.
  onSelectOutlook(kode) {
    if (!outlookData?.regions.some((r) => r.kode === kode)) return;
    sidebar.collapse();
    showOutlookRegion(kode);
  },
});

// Kab/kota pada lapisan indikasi SIGAP: tampilan "Tertinggi" dinyalakan bila
// belum ada tampilan indikasi, lalu popup dibuka setelah peta dan batas siap.
// false bila wilayahnya tidak ada di data indikasi.
function showOutlookRegion(kode) {
  const region = outlookData?.regions.find((r) => r.kode === kode);
  if (!region) return false;
  if (!outlook.activeView) map.addLayer(outlook.views.tertinggi);
  const arrived = new Promise((resolve) => map.once("moveend", resolve));
  flyToBounds(map, region.bounds, { maxZoom: 9, ...markerPadding() });
  Promise.all([arrived, outlook.whenLoaded()]).then(() => outlook.openPopup(kode));
  return true;
}

let rainSummary = null;
let rainRequest = 0;
function showRainUnavailable(err) {
  // Abaikan ringkasan lama bila lapisan lebih dahulu melaporkan penolakan.
  rainRequest++;
  rainSummary = null;
  const refused = isCewsRefused(err);
  overview.showRainUnavailable(refused);
  landing.showUnavailable(
    "rain",
    refused ? `${CEWS_REFUSED.value.toLowerCase()}: ${CEWS_REFUSED.why}` : "gagal dimuat",
  );
  reportRainWarningError(err);
}

async function refreshRainWarnings() {
  const request = ++rainRequest;
  try {
    const summary = await loadCews("/api/rain-warnings/summary");
    if (request !== rainRequest) return;
    rainSummary = summary;
    overview.renderRainWarnings(rainSummary, cewsPeriod(rainSummary, { short: true }));
    landing.renderRainWarnings(rainSummary);
    freshness.ok("Peringatan hujan", rainSummary.fetched_at);
    rainWarnings.refresh();
  } catch (err) {
    if (request !== rainRequest) return;
    rainWarnings.unavailable(err);
    showRainUnavailable(err);
  }
}

let outlookData = null;
async function refreshOutlook() {
  try {
    outlookData = await outlook.refresh();
    analysis.notifyRun(outlookData.run.id);
    overview.renderOutlook(outlookData);
    landing.renderOutlook(outlookData);
    freshness.ok("Indikasi SIGAP", outlookData.run.finished_at);
  } catch (err) {
    // 404 = server belum menyelesaikan run pertama (±10 menit setelah seed).
    if (err.status === 404) {
      landing.showUnavailable("outlook", "indikasi pertama sedang dihitung");
      overview.showOutlookMessage(
        "Indikasi pertama sedang dihitung server (±10 menit). Dicoba lagi otomatis.",
      );
      return;
    }
    overview.showOutlookMessage(
      "Indikasi SIGAP gagal dimuat. Dicoba lagi otomatis.",
    );
    landing.showUnavailable("outlook");
    freshness.fail("Indikasi SIGAP", err);
  }
}

async function refreshEarthquakes() {
  try {
    const collection = await earthquakes.load();
    overview.renderQuakes(collection);
    landing.renderQuakes(collection);
    freshness.ok("Gempa", collection.meta.synced_at);
  } catch (err) {
    overview.showError(
      $("#quake-list"),
      "Data gempa gagal dimuat. Dicoba lagi otomatis tiap menit.",
    );
    landing.showUnavailable("quakes");
    freshness.fail("Gempa", err);
  }
}

async function refreshVolcanoes() {
  try {
    const collection = await volcanoes.load();
    overview.renderVolcanoes(collection);
    landing.renderVolcanoes(collection);
    freshness.ok("Gunung api", collection.meta.synced_at);
  } catch (err) {
    overview.showError($("#volcano-alerts"), "Status gunung api gagal dimuat.");
    landing.showUnavailable("volcanoes");
    freshness.fail("Gunung api", err);
  }
}

async function refreshCap() {
  try {
    const collection = await getJson("/api/cap");
    cap.setData(collection);
    overview.renderCapAlerts(collection);
    freshness.ok("Peringatan cuaca", collection.meta.synced_at);
  } catch (err) {
    overview.showError(
      $("#cap-alerts"),
      "Peringatan dini cuaca BMKG gagal dimuat. Dicoba lagi otomatis.",
    );
    freshness.fail("Peringatan cuaca", err);
  }
}

// ---------- Notifikasi langsung (SSE) ----------
const notifications = createNotifications({
  button: $("#notif-toggle"),
  panel: $("#notif-panel"),
  toasts: $("#toasts"),
  // "Lihat": penanda/poligon kejadiannya dibuka; bila tidak ada (mis. simulasi),
  // peta menuju koordinatnya.
  onShow(n) {
    if (!n) return;
    sidebar.collapse();
    if (!n.simulated) {
      if (n.kind === "gempa" && earthquakes.focus(n.ref)) return;
      if (n.kind === "gunung_api" && volcanoes.focus(n.ref.split(":")[0])) return;
      if (n.kind === "cuaca" && cap.focus(n.ref)) return;
    }
    if (Number.isFinite(n.lat)) {
      const radius = n.kind === "cuaca" ? 40_000 : 25_000;
      flyToBounds(map, L.latLng(n.lat, n.lon).toBounds(radius), { maxZoom: 11, ...markerPadding() });
    }
  },
  // Data kejadiannya dimuat ulang saat notifikasi masuk, tanpa menunggu jadwal.
  onLive(n) {
    if (n.kind === "gempa") refreshEarthquakes();
    else if (n.kind === "gunung_api") refreshVolcanoes();
    else if (n.kind === "cuaca") refreshCap();
  },
});

// ---------- Tanya SIGAP (asisten) ----------
// Penanda sementara untuk titik yang ditunjuk asisten (tempat evakuasi, stasiun
// hujan, titik bebas); diganti tiap kali asisten menunjuk titik lain.
const assistantPin = L.layerGroup().addTo(map);
function pinFromAssistant({ lat, lon, label }) {
  const target = L.latLng(lat, lon);
  assistantPin.clearLayers();
  L.circleMarker(target, {
    pane: "analysis",
    radius: 7,
    color: "#fff",
    weight: 2,
    fillColor: cssVar("--primary-fill"),
    fillOpacity: 1,
    interactive: false,
  })
    .bindTooltip(`<span class="distance-label__inner">${escapeHtml(label)}</span>`, {
      permanent: true,
      direction: "top",
      offset: [0, -8],
      className: "distance-label",
    })
    .addTo(assistantPin);
  flyToBounds(map, target.toBounds(3_000), { maxZoom: PLACE_ZOOM, ...markerPadding() });
}

// Objek yang ditunjuk asisten. fromList = baris rujukan yang diklik pengguna: di
// HP lembar bawah dikecilkan supaya petanya terlihat. Perintah dari model sendiri
// (fromList false) tidak mengecilkannya, karena jawabannya sedang dibaca.
function showFromAssistant(target, { fromList }) {
  const { jenis, id, lat, lon } = target;
  const label = target.label ?? target.judul;
  // Titik hasil cek risiko yang diklik di daftar: kartu risikonya dibuka.
  if (jenis === "titik" && fromList) {
    const point = L.latLng(lat, lon);
    flyToBounds(map, point.toBounds(2_000), { maxZoom: PLACE_ZOOM, ...viewPadding({ detail: true }) });
    risk.check(point, { label });
    return;
  }
  if (fromList) sidebar.collapse();
  if (jenis === "gempa" && earthquakes.focus(id)) return;
  if (jenis === "gunung_api" && volcanoes.focus(id)) return;
  if (jenis === "peringatan_cuaca" && cap.focus(id)) return;
  if (jenis === "wilayah" && showOutlookRegion(id)) return;
  // Objek yang tidak ada di lapisan yang sedang dimuat (mis. gempa lebih dari 7
  // hari lalu, provinsi): peta menuju titik atau batasnya.
  if (Number.isFinite(lat) && Number.isFinite(lon)) pinFromAssistant({ lat, lon, label });
  else if (target.batas) flyToBounds(map, L.latLngBounds(target.batas), { maxZoom: 10, ...markerPadding() });
}

// Dua pintu masuk: kolom tanya di Ikhtisar dan tombol di bilah alat peta, yang
// selalu terlihat di tab mana pun dan di HP.
const assistant = createAssistant({
  view: $("#chat-view"),
  entry: $("#ask-entry"),
  sidebar,
  onShow: showFromAssistant,
  onActive: () => toolbar.setAskVisible(true),
  onOpenChange: (open) => toolbar.setAsking(open),
});

// Layar pembuka hilang setelah data gempa dan gunung api pertama selesai dimuat;
// halaman depan memulai intronya saat layar pembuka memudar.
// Aplikasi yang dibuka dari klik notifikasi push (public/sw.js) melewati halaman
// depan dan langsung membuka kejadiannya.
const startParams = new URLSearchParams(location.search);
const fromNotification = startParams.get("notifikasi");
// Tautan langsung ke analisis satu kab/kota: ?analisis=13.71 (opsional &bahaya=banjir,
// &banding=32.73 untuk wilayah pembanding, &faktor=lereng untuk langsung menggambar satu
// parameter faktor longsor). Kode yang salah bentuk diabaikan; kode yang tidak dikenal
// dijawab panelnya sendiri.
const linkedRegion = /^\d{2}\.\d{2}$/.test(startParams.get("analisis") ?? "") ? startParams.get("analisis") : null;
const linkedHazard = ["longsor", "banjir"].includes(startParams.get("bahaya")) ? startParams.get("bahaya") : undefined;
const linkedCompare = /^\d{2}\.\d{2}$/.test(startParams.get("banding") ?? "") ? startParams.get("banding") : undefined;
const linkedFactor = ["hujan", "lahan", "geologi", "tanah", "lereng"].includes(startParams.get("faktor")) ? startParams.get("faktor") : undefined;
hideSplashWhen(
  $("#splash"),
  Promise.allSettled([refreshEarthquakes(), refreshVolcanoes()]),
).then(() => {
  if (linkedRegion) return landing.enter(() => openAnalysis(linkedRegion, { hazard: linkedHazard, compare: linkedCompare, factor: linkedFactor }));
  if (!fromNotification) return landing.play();
  history.replaceState(null, "", location.pathname);
  landing.enter(() => notifications.show(fromNotification));
});
setInterval(refreshEarthquakes, EARTHQUAKE_REFRESH_MS);
setInterval(refreshVolcanoes, VOLCANO_REFRESH_MS);
refreshCap();
setInterval(refreshCap, CAP_REFRESH_MS);
refreshRainWarnings();
setInterval(refreshRainWarnings, RAIN_WARNING_REFRESH_MS);
refreshOutlook();
setInterval(refreshOutlook, OUTLOOK_REFRESH_MS);
