import { Router } from 'express';
import { query } from '../db.js';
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
  ukuranGeometri,
} from '../risk/analisis-wilayah.js';
import { buatLayananMedan, waktuMedan } from '../risk/medan-layanan.js';
import { createOutlookLoader } from './outlook.js';

const SATU_JAM_MS = 60 * 60 * 1000;
const SATU_HARI_MS = 24 * SATU_JAM_MS;
// Geometri kelas untuk kabupaten terbesar beberapa megabita (Merauke 3,5 MB), dan
// server produksi hanya punya RAM 1 GB. Hasil yang disimpan dibatasi jumlahnya dan
// total teks geometrinya; yang tertua dibuang lebih dulu.
const MAKS_WILAYAH_TERSIMPAN = 48;
const MAKS_GEOMETRI_TERSIMPAN = 32 * 1024 * 1024;
const MAKS_MEDAN_TERSIMPAN = 256;

// Seperti memoize (lib/cache.js), tetapi dengan batas total ukuran: hasil yang baru
// dihitung selalu disimpan, lalu yang tertua dibuang sampai totalnya muat.
export function simpanTerbatas(muat, { ttlMs, maksEntri, maksUkuran, ukuran }) {
  const entri = new Map();
  let total = 0;
  const buang = (kunci) => {
    const lama = entri.get(kunci);
    if (!lama) return;
    total -= lama.ukuran;
    entri.delete(kunci);
  };
  const ambil = (kunci) => {
    const ada = entri.get(kunci);
    if (ada && ada.kedaluwarsa > Date.now()) return ada.nilai;
    buang(kunci);
    const baru = { nilai: Promise.resolve().then(() => muat(kunci)), kedaluwarsa: Date.now() + ttlMs, ukuran: 0 };
    entri.set(kunci, baru);
    baru.nilai.then(
      (hasil) => {
        if (entri.get(kunci) !== baru) return;
        baru.ukuran = ukuran(hasil);
        total += baru.ukuran;
        for (const [lain, isi] of entri) {
          if (entri.size <= maksEntri && total <= maksUkuran) break;
          if (isi !== baru) buang(lain);
        }
      },
      // Hasil yang gagal tidak disimpan, supaya permintaan berikutnya mencoba lagi.
      () => entri.get(kunci) === baru && buang(kunci),
    );
    return baru.nilai;
  };
  ambil.ukuranTotal = () => total;
  ambil.jumlah = () => entri.size;
  return ambil;
}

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
// ambilUbin(z, x, y) → Buffer PNG ubin elevasi, simpananMedan (tempat hasil medan
// disimpan; null = tidak disimpan), dan catatMedan (penerima baris catatan waktu)
// hanya diganti untuk pengujian.
export function createAnalisisWilayahRouter({ loadOutlook = createOutlookLoader(), now = () => new Date(), ambilUbin, simpananMedan, catatMedan } = {}) {
  const router = Router();

  // Bagian yang hanya berubah saat seed ulang disimpan terpisah dari indikasi, yang
  // mengikuti run dan hari WIB lewat pemuat indikasi.
  // Nomor revisi membedakan semua hasil sebelum dan sesudah seed, juga
  // saat permintaan lama masih menghitung. Cache tetap dibatasi ukuran/umur.
  const revisi = async () => (await query('SELECT revisi FROM versi_peta')).rows[0].revisi;
  const dasar = simpanTerbatas(
    (key) => {
      const [kode, bahaya] = key.split('|');
      return muatDasar(kode, bahaya);
    },
    { ttlMs: SATU_JAM_MS, maksEntri: MAKS_WILAYAH_TERSIMPAN, maksUkuran: MAKS_GEOMETRI_TERSIMPAN, ukuran: ukuranGeometri },
  );
  const tumpang = memoize((key) => tumpangTindih(key.split('|')[0]), SATU_JAM_MS, { maxEntries: MAKS_WILAYAH_TERSIMPAN });
  const daftar = memoize(() => daftarWilayah(), SATU_JAM_MS, { maxEntries: 2 });
  // Hanya berubah saat seed ulang, dan menghitungnya butuh beberapa detik di server kecil.
  const nasional = memoize(() => muatRujukanNasional(), SATU_HARI_MS, { maxEntries: 2 });
  // Medan tidak berubah dan kelas hanya berubah saat seed ulang; hasilnya kecil (±2 KB
  // per wilayah, untuk kedua bahaya sekaligus). Di balik simpanan memori ini hasilnya
  // juga disimpan di basis data (risk/medan-layanan.js), jadi tiap wilayah dihitung
  // sekali saja walau API dimulai ulang.
  const muatMedan = buatLayananMedan({ ambilUbin, sekarang: () => now().getTime(), simpanan: simpananMedan, tulis: catatMedan });
  const medan = memoize(
    (key) => muatMedan(key.split('|')[0]),
    SATU_HARI_MS,
    { maxEntries: MAKS_MEDAN_TERSIMPAN },
  );

  // Hitungan yang melewati batas waktu dijawab 503 dengan pesan yang bisa ditampilkan;
  // galat lain diteruskan ke penangan galat aplikasi (500 tanpa rincian).
  const atau503 = (res, janji) =>
    janji.catch((err) => {
      if (err.status !== 503) throw err;
      res.status(503).set('Retry-After', '60').json({ error: err.message, reason: err.reason });
      return undefined;
    });

  // Bagian tambahan boleh gagal sendiri: statistik wilayah tetap dikirim tanpa bagian itu.
  const atauNull = (janji, nama) =>
    janji.catch((err) => {
      console.error(`${nama} untuk analisis wilayah gagal dimuat`, err);
      return null;
    });

  // Daftar kab/kota untuk pemilih wilayah di panel (tanpa geometri).
  router.get('/analisis-wilayah', async (req, res) => {
    res.set('Cache-Control', 'public, no-cache').json({ wilayah: await daftar(await revisi()) });
  });

  // Ringkasan: profil, luas per kelas, riwayat, fasilitas, indikasi, sumber, dan catatan
  // kualitas. Bagian indikasi boleh gagal sendiri tanpa menggagalkan statistik lokal.
  router.get('/analisis-wilayah/:kode', async (req, res) => {
    const minta = bacaPermintaan(req, res);
    if (!minta) return;
    const versi = await revisi();
    const hasil = await atau503(res, dasar(`${minta.kode}|${minta.bahaya}|${versi}`));
    if (hasil === undefined) return;
    if (!hasil) return res.status(404).json(TIDAK_ADA);
    const sekarang = now();
    const [indikasi, rujukan, jejak] = await Promise.all([
      loadOutlook()
        .then((outlook) => muatIndikasi(minta.kode, minta.bahaya, outlook))
        .catch((err) => {
          console.error('Indikasi untuk analisis wilayah gagal dimuat', err);
          return { status: 'gagal', alasan: 'Indikasi 3 hari gagal dimuat; statistik wilayah tetap berlaku.' };
        }),
      BAHAYA[minta.bahaya].inventaris ? atauNull(nasional(versi), 'Rujukan nasional') : null,
      atauNull(muatJejak(minta.kode, minta.bahaya, wibDate(sekarang)), 'Jejak indikasi'),
    ]);
    res.set('Cache-Control', 'public, no-cache').json(susunRingkasan(hasil, indikasi, sekarang, { nasional: rujukan, jejak }));
  });

  // Geometri untuk peta, dari hitungan yang sama dengan ringkasan.
  router.get('/analisis-wilayah/:kode/peta', async (req, res) => {
    const minta = bacaPermintaan(req, res);
    if (!minta) return;
    const versi = await revisi();
    const hasil = await atau503(res, dasar(`${minta.kode}|${minta.bahaya}|${versi}`));
    if (hasil === undefined) return;
    if (!hasil) return res.status(404).json(TIDAK_ADA);
    // susunPeta mengembalikan teks JSON jadi (geometri tidak diurai di server).
    res.set('Cache-Control', 'public, no-cache').type('application/json').send(susunPeta(hasil));
  });

  // Luas kelas tinggi banjir dan longsor beserta gabungannya yang unik.
  router.get('/analisis-wilayah/:kode/tumpang-tindih', async (req, res) => {
    const minta = bacaPermintaan(req, res, { butuhBahaya: false });
    if (!minta) return;
    const hasil = await atau503(res, tumpang(`${minta.kode}|${await revisi()}`));
    if (hasil === undefined) return;
    if (!hasil) return res.status(404).json(TIDAK_ADA);
    res.set('Cache-Control', 'public, no-cache').json(hasil);
  });

  // Ketinggian dan lereng tiap kelas (deskriptif). Elevasinya diambil dari luar, jadi
  // bagian ini bisa "tidak tersedia" (503) sementara bagian lain tetap berjalan.
  router.get('/analisis-wilayah/:kode/medan', async (req, res) => {
    const minta = bacaPermintaan(req, res);
    if (!minta) return;
    const hasil = await atau503(res, medan(`${minta.kode}|${await revisi()}`));
    if (hasil === undefined) return;
    if (!hasil) return res.status(404).json(TIDAK_ADA);
    // Dari mana jawaban ini dan berapa lama tiap tahapnya (lihat waktuMedan).
    const waktu = waktuMedan(hasil);
    if (waktu) res.set('Server-Timing', waktu);
    res.set('Cache-Control', 'public, no-cache').json(hasil[minta.bahaya]);
  });

  return router;
}
