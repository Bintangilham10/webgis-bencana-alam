import { Router } from 'express';
import { memoize } from '../lib/cache.js';
import { wibDate } from '../lib/recorder.js';
import {
  BAHAYA,
  daftarWilayah,
  muatDasar,
  muatIndikasi,
  muatJejak,
  muatRujukanNasional,
  POLA_KODE,
  susunPeta,
  susunRingkasan,
  tumpangTindih,
} from '../risk/analisis-wilayah.js';
import { createOutlookLoader } from './outlook.js';

const SATU_JAM_MS = 60 * 60 * 1000;
// Geometri kelas untuk kabupaten terbesar bisa beberapa megabita, jadi jumlah hasil
// yang disimpan dibatasi; yang tertua dibuang lebih dulu.
const MAKS_WILAYAH_TERSIMPAN = 48;

// Kode salah bentuk dan jenis bahaya yang tidak dikenal adalah kesalahan pengirim (400);
// kode yang sah tetapi bukan kab/kota yang ada dijawab 404.
function bacaPermintaan(req, res, { butuhBahaya = true } = {}) {
  const { kode } = req.params;
  if (!POLA_KODE.test(kode)) {
    res.status(400).json({ error: 'Kode wilayah harus berbentuk dua angka, titik, dua angka (mis. 13.71)' });
    return null;
  }
  const bahaya = req.query.bahaya ?? 'longsor';
  if (butuhBahaya && !Object.hasOwn(BAHAYA, bahaya)) {
    res.status(400).json({ error: `bahaya harus salah satu dari: ${Object.keys(BAHAYA).join(', ')}` });
    return null;
  }
  return { kode, bahaya };
}

const TIDAK_ADA = { error: 'Kab/kota dengan kode itu tidak ditemukan' };

// loadOutlook() → indikasi run terakhir atau null; di aplikasi ini pemuat yang sama
// dengan /api/outlook (app.js), supaya run dan jendela harinya selalu sama.
export function createAnalisisWilayahRouter({ loadOutlook = createOutlookLoader(), now = () => new Date() } = {}) {
  const router = Router();

  // Bagian yang hanya berubah saat seed ulang disimpan terpisah dari indikasi, yang
  // mengikuti run dan hari WIB lewat pemuat indikasi.
  const dasar = memoize((key) => {
    const [kode, bahaya] = key.split('|');
    return muatDasar(kode, bahaya);
  }, SATU_JAM_MS, { maxEntries: MAKS_WILAYAH_TERSIMPAN });
  const tumpang = memoize((kode) => tumpangTindih(kode), SATU_JAM_MS, { maxEntries: MAKS_WILAYAH_TERSIMPAN });
  const daftar = memoize(() => daftarWilayah(), SATU_JAM_MS);
  const nasional = memoize(() => muatRujukanNasional(), SATU_JAM_MS);

  // Bagian tambahan boleh gagal sendiri: statistik wilayah tetap dikirim tanpa bagian itu.
  const atauNull = (janji, nama) =>
    janji.catch((err) => {
      console.error(`${nama} untuk analisis wilayah gagal dimuat`, err);
      return null;
    });

  // Daftar kab/kota untuk pemilih wilayah di panel (tanpa geometri).
  router.get('/analisis-wilayah', async (req, res) => {
    res.set('Cache-Control', 'public, max-age=3600').json({ wilayah: await daftar('semua') });
  });

  // Ringkasan: profil, luas per kelas, riwayat, fasilitas, indikasi, sumber, dan catatan
  // kualitas. Bagian indikasi boleh gagal sendiri tanpa menggagalkan statistik lokal.
  router.get('/analisis-wilayah/:kode', async (req, res) => {
    const minta = bacaPermintaan(req, res);
    if (!minta) return;
    const hasil = await dasar(`${minta.kode}|${minta.bahaya}`);
    if (!hasil) return res.status(404).json(TIDAK_ADA);
    const sekarang = now();
    const [indikasi, rujukan, jejak] = await Promise.all([
      loadOutlook()
        .then((outlook) => muatIndikasi(minta.kode, minta.bahaya, outlook))
        .catch((err) => {
          console.error('Indikasi untuk analisis wilayah gagal dimuat', err);
          return { status: 'gagal', alasan: 'Indikasi 3 hari gagal dimuat; statistik wilayah tetap berlaku.' };
        }),
      BAHAYA[minta.bahaya].inventaris ? atauNull(nasional('longsor'), 'Rujukan nasional') : null,
      atauNull(muatJejak(minta.kode, minta.bahaya, wibDate(sekarang)), 'Jejak indikasi'),
    ]);
    res.set('Cache-Control', 'public, max-age=300').json(susunRingkasan(hasil, indikasi, sekarang, { nasional: rujukan, jejak }));
  });

  // Geometri untuk peta, dari hitungan yang sama dengan ringkasan.
  router.get('/analisis-wilayah/:kode/peta', async (req, res) => {
    const minta = bacaPermintaan(req, res);
    if (!minta) return;
    const hasil = await dasar(`${minta.kode}|${minta.bahaya}`);
    if (!hasil) return res.status(404).json(TIDAK_ADA);
    res.set('Cache-Control', 'public, max-age=3600').json(susunPeta(hasil));
  });

  // Luas kelas tinggi banjir dan longsor beserta gabungannya yang unik.
  router.get('/analisis-wilayah/:kode/tumpang-tindih', async (req, res) => {
    const minta = bacaPermintaan(req, res, { butuhBahaya: false });
    if (!minta) return;
    const hasil = await tumpang(minta.kode);
    if (!hasil) return res.status(404).json(TIDAK_ADA);
    res.set('Cache-Control', 'public, max-age=3600').json(hasil);
  });

  return router;
}
