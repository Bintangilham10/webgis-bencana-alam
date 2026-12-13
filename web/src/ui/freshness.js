import { timeAgo } from '../lib/format.js';

// Kesegaran data per sumber, ditampilkan di bilah atas sebagai titik status +
// teks singkat; rincian per sumber ada di tooltip. Gempa dianggap tertunda bila
// sinkronisasi terakhir lebih dari 5 menit lalu (penjadwal server tiap 60 detik);
// peringatan hujan BMKG di-cache server 3 jam, jadi baru tertunda setelah 6 jam;
// indikasi SIGAP dihitung tiap 12 jam (±8 menit per run), jadi tertunda setelah 13 jam.
const STALE_AFTER_MS = {
  Gempa: 5 * 60_000,
  'Gunung api': 90 * 60_000,
  // Peringatan dini cuaca BMKG (CAP) disinkronkan tiap 5 menit.
  'Peringatan cuaca': 20 * 60_000,
  'Peringatan hujan': 6 * 60 * 60_000,
  'Indikasi SIGAP': 13 * 60 * 60_000,
  // Laporan stasiun cuaca (SYNOP) disinkronkan tiap 10 menit.
  'Hujan terukur': 40 * 60_000,
  // Titik evakuasi OSM diambil seminggu sekali.
  'Titik evakuasi': 8 * 24 * 60 * 60_000,
};
const REFRESH_TEXT_MS = 30_000;

export function createFreshness(element) {
  element.innerHTML = '<span class="freshness-dot" aria-hidden="true"></span><span class="freshness-text">Memuat data…</span>';
  const text = element.querySelector('.freshness-text');
  const sources = new Map();

  function render() {
    const now = Date.now();
    let state = sources.size ? 'ok' : 'loading';
    const details = [];
    for (const [name, { syncedAt, error, unavailable }] of sources) {
      if (unavailable) {
        // Sumber yang menolak akses otomatis (lihat unavailable()): dicatat di rincian
        // tanpa mengubah status bilah, karena bukan galat dan bukan data yang tertunda.
        details.push(`${name}: tidak tersedia (${unavailable})`);
      } else if (error) {
        state = 'error';
        details.push(`${name}: gagal dimuat`);
      } else if (!syncedAt) {
        if (state === 'ok') state = 'stale';
        details.push(`${name}: belum pernah tersinkron`);
      } else {
        if (state === 'ok' && now - new Date(syncedAt) > STALE_AFTER_MS[name]) state = 'stale';
        details.push(`${name}: ${timeAgo(syncedAt, now)}`);
      }
    }
    const quakeSync = sources.get('Gempa')?.syncedAt;
    text.textContent = {
      loading: 'Memuat data…',
      error: 'Sebagian data gagal dimuat',
      stale: 'Data tertunda',
      ok: quakeSync ? `Diperbarui ${timeAgo(quakeSync, now)}` : 'Data terkini',
    }[state];
    element.dataset.state = state;
    element.title = details.length ? `Kesegaran data\n${details.join('\n')}` : '';
  }

  render();
  setInterval(render, REFRESH_TEXT_MS);
  return {
    ok(name, syncedAt) {
      sources.set(name, { syncedAt });
      render();
    },
    fail(name, error) {
      console.error(error);
      sources.set(name, { error });
      render();
    },
    // Keadaan yang sudah dikenal dan bisa lama (mis. BMKG menolak akses otomatis ke
    // CEWS): tanpa galat di konsol dan tanpa status "gagal dimuat".
    unavailable(name, note) {
      sources.set(name, { unavailable: note });
      render();
    },
  };
}
