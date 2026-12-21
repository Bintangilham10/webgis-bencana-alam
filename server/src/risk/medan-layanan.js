// Jawaban "Kelas terhadap medan" untuk rute /api/analisis-wilayah/:kode/medan: hasil
// hitungan risk/medan-kelas.js yang disimpan di basis data, dengan catatan waktunya.
//
// Mengapa disimpan. Hasilnya hanya bergantung pada batas wilayah, raster kelas, ubin
// elevasi, dan cara hitungnya, yang semuanya tetap di antara dua seed. Menghitungnya
// berarti mengambil ubin dari luar negeri (±1 detik per ubin bila lancar, puluhan detik
// bila sumbernya tersendat), sedangkan simpanan di memori hilang tiap kali API dimulai
// ulang. Dengan tabel medan_kelas tiap kab/kota dihitung sekali; sesudah itu jawabannya
// dibaca dari basis data dalam beberapa milidetik, juga setelah deploy.
//
// Kapan dihitung lagi. Tiap baris membawa sidik (versi) dari cara hitung, raster kelas,
// dan batas wilayahnya. Bila salah satunya berubah sidiknya ikut berubah, dan baris
// lama diabaikan lalu ditimpa. Tidak ada yang perlu dihapus dengan tangan.
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { query } from '../db.js';
import { BAHAYA, SEL_DERAJAT } from './analisis-wilayah.js';
import { buatPemuatMedan, MIN_SEL_KELAS, ZOOM_MEDAN } from './medan-kelas.js';
import { buatPengambilUbin } from './medan-ubin.js';

// Sidik isi (bukan untuk keamanan): dua masukan yang sama selalu memberi sidik yang sama.
const sidik = (teks) => createHash('sha256').update(teks).digest('hex');

// Sidik cara hitung: isi medan-kelas.js sendiri (akhiran baris disamakan, supaya
// checkout Windows dan Linux memberi sidik yang sama) dan tetapan yang dipakainya dari
// berkas lain. Mengubah berkas itu, termasuk komentarnya, menghitung ulang semua
// wilayah sekali; itu lebih murah daripada menyajikan angka dari cara hitung lama.
export const SIDIK_METODE = sidik(
  [readFileSync(new URL('./medan-kelas.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n'), SEL_DERAJAT, Object.keys(BAHAYA).join(','), ZOOM_MEDAN, MIN_SEL_KELAS].join('|'),
);

// Satu kali baca: sidik batas wilayah, sidik raster kelas, dan baris tersimpannya.
// Raster dikenali dari jumlah petak dan nomor petak terakhir tiap bahaya: seed ulang
// menghapus lalu mengisi lagi, jadi nomornya selalu naik (scripts/seed-bahaya.js).
const BACA = `
  SELECT md5(ST_AsEWKB(w.geom)) AS batas, (SELECT raster FROM versi_peta) AS revisi_raster,
         (SELECT COALESCE(string_agg(r.hazard || ':' || r.petak || ':' || r.akhir, ',' ORDER BY r.hazard), '-')
          FROM (SELECT hazard, count(*) AS petak, max(rid) AS akhir FROM bahaya_raster GROUP BY hazard) r) AS raster,
         m.versi, m.hasil
  FROM wilayah w
  LEFT JOIN medan_kelas m ON m.kode = w.kode
  WHERE w.kode = $1 AND w.tingkat <> 'provinsi'`;
const SIMPAN = `
  INSERT INTO medan_kelas (kode, versi, hasil, lama_ms) VALUES ($1, $2, $3::json, $4)
  ON CONFLICT (kode) DO UPDATE SET versi = EXCLUDED.versi, hasil = EXCLUDED.hasil, lama_ms = EXCLUDED.lama_ms, dihitung_at = now()`;

// Simpanan di basis data. baca(kode) → { versi, hasil } (hasil null bila belum ada atau
// sidiknya sudah lain), atau null bila kab/kotanya tidak ada.
export const simpananBasisData = {
  async baca(kode) {
    const { rows } = await query(BACA, [kode]);
    if (!rows.length) return null;
    const versi = sidik(`${SIDIK_METODE}|${rows[0].raster}|${rows[0].batas}|${rows[0].revisi_raster}`);
    return { versi, hasil: rows[0].versi === versi ? rows[0].hasil : null };
  },
  simpan: (kode, versi, hasil, lamaMs) => query(SIMPAN, [kode, versi, JSON.stringify(hasil), Math.round(lamaMs)]),
};

// Catatan waktu sebuah jawaban, dipegang di samping objek hasilnya (tidak ikut terkirim
// sebagai JSON).
const rincian = new WeakMap();
const bulat = (ms) => Math.max(0, Math.round(ms));

// Isi header Server-Timing untuk sebuah jawaban, supaya lama tiap tahap bisa dilihat
// dari luar server (mis. `curl -sD - -o NUL <alamat>/api/analisis-wilayah/13.71/medan`):
//   medan;desc="hitung";dur=…   dihitung saat itu; ubin = mengambil elevasi, lain =
//                               profil + koneksi + sel + antre + olah (lihat di bawah)
//   medan;desc="simpanan";dur=… dibaca dari tabel medan_kelas
//   medan;desc="memori"         sudah ada di memori proses ini
// Rincian diberikan sekali, kepada permintaan pertama yang menerimanya. Keterangannya
// ditulis tanpa koma dan titik koma, supaya pembaca header yang sederhana (memecah di
// koma) tidak salah memotongnya.
export function waktuMedan(hasil) {
  const catatan = hasil && rincian.get(hasil);
  if (!catatan) return null;
  if (catatan.terkirim) return 'medan;desc="memori"';
  catatan.terkirim = true;
  if (catatan.asal === 'simpanan') return `medan;desc="simpanan";dur=${catatan.total}`;
  const batal = catatan.batal ? ` ${catatan.batal} dibatalkan` : '';
  const gagal = catatan.gagal ? ` ${catatan.gagal} gagal` : '';
  const tahap = Object.entries(catatan.tahap).map(([nama, ms]) => `${nama};dur=${ms}`).join(', ');
  return `medan;desc="hitung";dur=${catatan.total}, ubin;desc="${catatan.ubin} ubin ${catatan.percobaan} percobaan${gagal}${batal}";dur=${catatan.ubinMs}, lain;dur=${catatan.total - catatan.ubinMs}, ${tahap}`;
}

// muat(kode) → { longsor, banjir } seperti buatPemuatMedan, atau null bila kab/kotanya
// tidak ada. ambilUbin dan sekarang diteruskan ke pemuat itu (pengujian menggantinya);
// simpanan = { baca, simpan } atau null untuk tidak menyimpan; tulis(baris) menerima
// satu baris catatan per hitungan.
export function buatLayananMedan({ ambilUbin, sekarang, simpanan = simpananBasisData, tulis = (baris) => console.info(baris) } = {}) {
  // Tiap hitungan punya catatannya sendiri, juga saat dua wilayah diproses bersamaan.
  const hitungan = new AsyncLocalStorage();
  const sumber = ambilUbin ?? buatPengambilUbin({ catat: (percobaan) => hitungan.getStore()?.percobaan.push(percobaan) });
  const ambilTerukur = async (z, x, y) => {
    const catatan = hitungan.getStore();
    if (!catatan) return sumber(z, x, y);
    catatan.mulaiUbin ??= performance.now();
    catatan.ubin += 1;
    try {
      return await sumber(z, x, y);
    } finally {
      catatan.selesaiUbin = performance.now();
    }
  };
  const hitung = buatPemuatMedan({ ambilUbin: ambilTerukur, sekarang });

  // Simpanan yang bermasalah (tabel belum ada, basis data hanya-baca) tidak boleh
  // menggagalkan jawaban: hitungannya tetap dikirim, dan masalahnya dicatat sekali.
  let sudahDikeluhkan = false;
  const keluhkan = (apa, err) => {
    if (sudahDikeluhkan) return;
    sudahDikeluhkan = true;
    console.error(`Simpanan medan tidak bisa ${apa}; hasil tetap dihitung tanpa disimpan`, err);
  };

  return async function muat(kode) {
    const awal = performance.now();
    let tersimpan = null;
    if (simpanan) {
      try {
        tersimpan = await simpanan.baca(kode);
        if (!tersimpan) return null;
      } catch (err) {
        keluhkan('dibaca', err);
      }
    }
    if (tersimpan?.hasil) {
      rincian.set(tersimpan.hasil, { asal: 'simpanan', total: bulat(performance.now() - awal) });
      return tersimpan.hasil;
    }

    const catatan = { mulaiUbin: null, selesaiUbin: null, ubin: 0, percobaan: [] };
    // profil mencakup baca simpanan, koneksi mencakup antrean geometri dan
    // membuka koneksi, sel termasuk menutup koneksi, antre menunggu giliran
    // mengambil ubin. Tahap yang dilewati (mis. tanpa sel) tetap nol.
    const tahap = { profil: 0, koneksi: 0, sel: 0, antre: 0 };
    let akhir = 0;
    const tandai = (nama) => {
      const kini = bulat(performance.now() - awal);
      tahap[nama] = kini - akhir;
      akhir = kini;
    };
    const hasil = await hitungan.run(catatan, () => hitung(kode, tandai));
    if (!hasil) return null;
    const total = bulat(performance.now() - awal);
    // Selisih waktu kumulatif yang dibulatkan agar semua tahap berjumlah total.
    const ubinMs = catatan.mulaiUbin === null ? 0 : bulat(catatan.selesaiUbin - awal) - bulat(catatan.mulaiUbin - awal);
    tahap.olah = total - akhir - ubinMs;
    // Tanpa catatan per percobaan (pengambil ubin dari luar), satu ubin = satu percobaan.
    const batal = catatan.percobaan.filter((p) => p.dibatalkan).length;
    const gagal = catatan.percobaan.filter((p) => !p.ok && !p.dibatalkan);
    const percobaan = catatan.percobaan.length || catatan.ubin;
    rincian.set(hasil, { asal: 'hitung', total, ubinMs, ubin: catatan.ubin, percobaan, batal, gagal: gagal.length, tahap });
    const sebab = gagal.length ? `, ${gagal.length} gagal (${[...new Set(gagal.map((p) => p.sebab))].join(', ')})` : '';
    const rincianLain = Object.entries(tahap).map(([nama, ms]) => `${nama} ${ms}`).join(', ');
    tulis(`Medan ${kode} dihitung ${total} ms: ubin ${ubinMs} ms (${catatan.ubin} ubin, ${percobaan} percobaan${sebab}${batal ? `, ${batal} dibatalkan` : ''}), lain ${total - ubinMs} ms (${rincianLain})`);
    if (tersimpan) {
      try {
        await simpanan.simpan(kode, tersimpan.versi, hasil, total);
      } catch (err) {
        keluhkan('ditulis', err);
      }
    }
    return hasil;
  };
}
