// Ikon garis 24×24 yang mengikuti warna teks (currentColor). Dibuat sendiri
// supaya tidak menambah dependensi pustaka ikon.
const icon = (paths) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;

export const icons = {
  activity: icon('<path d="M3 12h4l3-8 4 16 3-8h4"/>'),
  alert: icon('<path d="M10.3 4 2.6 17.5a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4"/><path d="M12 17h.01"/>'),
  arrowLeft: icon('<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/>'),
  bell: icon('<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 21a2.2 2.2 0 0 0 4 0"/>'),
  close: icon('<path d="M6 6l12 12"/><path d="M18 6 6 18"/>'),
  // Bendera titik kumpul evakuasi.
  flag: icon('<path d="M6 21.5V3.5"/><path d="M6 4h11.5l-2.5 4 2.5 4H6"/>'),
  fire: icon('<path d="M12 21.5c-3.6 0-6.3-2.5-6.3-5.9 0-3.5 2.6-5.4 3.7-8.6 1.4 1.3 2 2.8 2 4.4 1.6-.9 2.5-2.8 2.5-5.4 2.8 2 4.4 5.6 4.4 9.6 0 3.4-2.7 5.9-6.3 5.9z"/>'),
  hospital: icon('<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><path d="M12 8v8M8 12h8"/>'),
  // Panah navigasi (pantau posisi).
  navigate: icon('<path d="M12 2.5 19.5 21 12 16.8 4.5 21z"/>'),
  police: icon('<path d="M12 2.8 4.5 6v5.2c0 4.6 3.1 8.2 7.5 10 4.4-1.8 7.5-5.4 7.5-10V6z"/><path d="m9 12 2 2 4-4"/>'),
  // Dua titik dihubungkan jalan berkelok (rute).
  route: icon('<circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="5" r="2.2"/><path d="M8.2 19h7.3a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7h6.3"/>'),
  // Rumah dengan panah naik (tempat evakuasi).
  shelter: icon('<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 9.8V20h13V9.8"/><path d="M12 17.5v-6"/><path d="m9.5 14 2.5-2.5 2.5 2.5"/>'),
  building: icon('<path d="M5 21V4.5L12 2l7 2.5V21"/><path d="M3 21h18"/><path d="M9 8h.01M15 8h.01M9 12h.01M15 12h.01M9 16h.01M15 16h.01"/>'),
  // Gelembung percakapan dengan tiga titik (Tanya SIGAP).
  chat: icon('<path d="M5.5 4.5h13A2.5 2.5 0 0 1 21 7v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4h-1A2.5 2.5 0 0 1 3 14V7a2.5 2.5 0 0 1 2.5-2.5z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01"/>'),
  check: icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  chevronDown: icon('<path d="m6 9 6 6 6-6"/>'),
  external: icon('<path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>'),
  extent: icon('<path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/>'),
  fault: icon('<path d="M13 2 9.5 8.5l4 3-3.5 5 2 5.5"/>'),
  filter: icon('<path d="M21 4H3l7 8.2V19l4 2v-8.8z"/>'),
  // Speedometer (status wilayah).
  gauge: icon('<path d="M3.5 17a9 9 0 1 1 17 0"/><path d="m12 13 4-5"/><circle cx="12" cy="13" r="1.6"/>'),
  info: icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><path d="M12 7.5h.01"/>'),
  // Lereng dengan runtuhan di kakinya (riwayat longsor).
  landslide: icon('<path d="M3 20h18"/><path d="M4 20 11 6l3 5"/><circle cx="16" cy="15" r="1.4"/><circle cx="19" cy="18.2" r="1.1"/><circle cx="14.2" cy="18.4" r="0.9"/>'),
  layers: icon('<path d="m12 3 9 5-9 5-9-5 9-5z"/><path d="m3 13 9 5 9-5"/>'),
  list: icon('<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>'),
  locate: icon('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22"/>'),
  map: icon('<path d="m9 4.5-6 2v13l6-2 6 2 6-2v-13l-6 2-6-2z"/><path d="M9 4.5v13M15 6.5v13"/>'),
  minus: icon('<path d="M5 12h14"/>'),
  moon: icon('<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/>'),
  mountain: icon('<path d="m2.5 20 7-12.5 3.5 6 2.5-3.5 6 10z"/>'),
  phone: icon('<path d="M5 3.5h3.5l2 5-2.5 1.6a11 11 0 0 0 5.9 5.9l1.6-2.5 5 2V19a2 2 0 0 1-2 2A17 17 0 0 1 3 5.5a2 2 0 0 1 2-2z"/>'),
  pin: icon('<path d="M12 21.5s-7-6.3-7-12a7 7 0 0 1 14 0c0 5.7-7 12-7 12z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  plus: icon('<path d="M12 5v14M5 12h14"/>'),
  // Awan dengan tetes hujan.
  rain: icon('<path d="M7 15.5a4.5 4.5 0 1 1 1.2-8.8A5.5 5.5 0 0 1 18.5 9a3.3 3.3 0 0 1-.5 6.5z"/><path d="M8 19l-1 2M12 19l-1 2M16 19l-1 2"/>'),
  // Gelombang air bertumpuk (banjir).
  flood: icon('<path d="M3 9c1.5 0 1.5-1 3-1s1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1"/><path d="M3 14c1.5 0 1.5-1 3-1s1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1"/><path d="M3 19c1.5 0 1.5-1 3-1s1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1"/>'),
  quake: icon('<path d="M2 12h3.5l2-4.5 3 10 3-13 3 12 2-4.5H22"/>'),
  refresh: icon('<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/>'),
  search: icon('<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.3-4.3"/>'),
  // Bidang miring dengan busur sudut kemiringan.
  slope: icon('<path d="M3 20h18"/><path d="M3 20 17 6"/><path d="M11 20a8 8 0 0 0-2.3-5.7"/>'),
  // Papan duga di atas permukaan air (alat pasang surut).
  tide: icon('<path d="M12 3v11.5"/><path d="M12 5.5h3.5M12 8.5h2.5M12 11.5h3.5"/><path d="M3 18.5c1.5 0 1.5-1.2 3-1.2s1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2"/>'),
  sun: icon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  // ---------- Analisis wilayah dan cerita peta ----------
  // Bidang wilayah dengan satu titik di dalamnya.
  region: icon('<path d="M5 6.5 13 4l6 4.5-2 9.5-9 2-4-6z"/><path d="M11.5 12h.01"/>'),
  play: icon('<path d="M7.5 4.5v15l12-7.5z"/>'),
  pause: icon('<path d="M8 5v14M16 5v14"/>'),
  chevronLeft: icon('<path d="m15 6-6 6 6 6"/>'),
  chevronRight: icon('<path d="m9 6 6 6-6 6"/>'),
  volume: icon('<path d="M4 9.5v5h3.5l5 4v-13l-5 4z"/><path d="M16 9a4.5 4.5 0 0 1 0 6"/><path d="M18.5 6.5a8 8 0 0 1 0 11"/>'),
  volumeOff: icon('<path d="M4 9.5v5h3.5l5 4v-13l-5 4z"/><path d="m16.5 9.5 5 5M21.5 9.5l-5 5"/>'),
  printer: icon('<path d="M7 8V3.5h10V8"/><rect x="3.5" y="8" width="17" height="8.5" rx="2"/><path d="M7 13.5h10v7H7z"/>'),
  download: icon('<path d="M12 3.5v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M4.5 19.5h15"/>'),
  copy: icon('<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>'),
  // Tiga penggeser: alat peta yang dilipat di balik satu tombol.
  tools: icon('<path d="M4 7h8M17 7h3M4 12h3M12 12h8M4 17h10M19 17h1"/><circle cx="14.5" cy="7" r="2.2"/><circle cx="9.5" cy="12" r="2.2"/><circle cx="16.5" cy="17" r="2.2"/>'),
  // Empat panah keluar dan masuk: layar penuh.
  fullscreen: icon('<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/><path d="m4 4 5.5 5.5M20 4l-5.5 5.5M4 20l5.5-5.5M20 20l-5.5-5.5"/>'),
};
