// Pengukuran lokal pemuat medan tanpa menghubungi penyedia elevasi atau menulis
// ke medan_kelas. Jalankan di atas salinan wilayah dan bahaya_raster, lihat
// docs/kinerja-medan-2026-12-21.md. Abaikan DATABASE_URL milik aplikasi.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ubinTerrarium } from '../test/fixtures/ubin-terrarium.js';

const alamat = new URL(process.env.MEDAN_BENCH_DATABASE_URL ?? 'about:blank');
if (!['postgres:', 'postgresql:'].includes(alamat.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(alamat.hostname) || alamat.search) {
  throw new Error('Isi MEDAN_BENCH_DATABASE_URL dengan URL basis data salinan lokal tanpa parameter');
}
process.env.DATABASE_URL = alamat.href;
const { pool } = await import('../src/db.js');
const { buatLayananMedan } = await import('../src/risk/medan-layanan.js');

// Ubin sengaja sama dan dibuat sebelum jam dimulai. Bukan pengukuran jaringan
// atau pengujian akurasi geografi. Kedua bahaya masuk ke pembanding isi JSON.
const png = ubinTerrarium(0, 0, (x, y) => x + y / 2);
const kelompok = [
  ['11.71', '32.77', '34.71', '35.73'],
  ['12.73', '13.71', '32.17', '81.01', '93.01', '31.01'],
];

async function ukur(kode) {
  const muat = buatLayananMedan({ ambilUbin: async () => png, simpanan: null, tulis: () => {} });
  const awal = performance.now();
  const jawaban = await Promise.all(kode.map((id) => muat(id)));
  const ms = Math.round(performance.now() - awal);
  const sel = jawaban.map((hasil, i) => {
    for (const bahaya of ['longsor', 'banjir']) {
      assert.equal(hasil?.[bahaya]?.status, 'ada', `Periksa data ${kode[i]} ${bahaya}`);
    }
    return hasil.longsor.seluruh.sel;
  });
  return { ms, sel, sha256: createHash('sha256').update(JSON.stringify(jawaban)).digest('hex') };
}

try {
  const { rows } = await pool.query(`
    SELECT version() AS postgres, postgis_lib_version() AS postgis,
           current_setting('jit') AS jit_default,
           (SELECT count(*) FROM wilayah) AS wilayah,
           (SELECT count(*) FROM bahaya_raster) AS raster`);
  console.log(JSON.stringify({ node: process.version, ...rows[0] }));
  for (const kode of kelompok) {
    const { sel, sha256 } = await ukur(kode); // Pemanasan terpisah.
    const ms = [];
    for (let i = 0; i < 5; i++) {
      const hasil = await ukur(kode);
      assert.equal(hasil.sha256, sha256, 'Jawaban berubah antarputaran');
      ms.push(hasil.ms);
    }
    console.log(JSON.stringify({ kode, sel, sha256, ms, median_ms: ms.toSorted((a, b) => a - b)[2] }));
  }
} finally {
  await pool.end();
}
