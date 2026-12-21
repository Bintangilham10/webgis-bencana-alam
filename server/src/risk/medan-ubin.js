// Pengambil ubin elevasi untuk "Kelas terhadap medan" (risk/medan-kelas.js).
//
// Ubin ada di penyimpanan di Amerika Serikat, ±250 ms sekali jalan dari Indonesia, dan
// tiap ubin memakai sambungan baru: ±1 detik per ubin bila lancar. Terukur 15 Des 2026:
//   - dari laptop, ±7% sambungan baru diputus saat jabat tangan (galat dalam 0,5 detik);
//   - di server produksi, wilayah dengan 3–4 ubin pernah butuh 20 dan 34 detik, pas
//     dengan dua dan tiga kali menunggu batas 8 detik ditambah jeda 1, 2, dan 4 detik
//     dari jadwal lama (coba, tunggu sampai batas, jeda, coba lagi).
// Karena itu ubin yang belum dijawab tidak ditunggu sampai batasnya: setelah jeda
// singkat percobaan cadangan dijalankan bersamaan, dan yang lebih dulu berhasil dipakai.
import { fetchBuffer, HttpError, isRetryable } from '../lib/http.js';

export const SUMBER_UBIN = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';

// Ubin yang lancar selesai dalam ±1,3 detik; yang belum dijawab setelah dua kali itu
// kemungkinan besar tersangkut.
const JEDA_CADANGAN_MS = 2_500;
// Jeda setelah percobaan yang gagal, supaya sumber yang sedang menolak tidak diberondong.
const JEDA_ULANG_MS = 250;
const BATAS_PERCOBAAN_MS = 6_000;
const BATAS_TOTAL_MS = 15_000;
const MAKS_PERCOBAAN = 4;

// Sebab kegagalan dalam satu kata untuk catatan: kode HTTP, kode galat jaringan
// (ECONNRESET, UND_ERR_SOCKET, …), atau nama galatnya (TimeoutError).
export function sebabGalat(err) {
  if (err instanceof HttpError) return `HTTP ${err.status}`;
  for (let e = err; e; e = e.cause) {
    if (typeof e.code === 'string') return e.code;
    if (e.name && e.name !== 'Error' && e.name !== 'TypeError') return e.name;
  }
  return err?.name ?? 'galat';
}

// Menjalankan sekali(signal, nomor) → hasil sampai salah satu percobaan berhasil:
//   - percobaan yang belum selesai setelah jedaCadanganMs ditemani percobaan baru;
//   - percobaan yang gagal diganti percobaan baru (setelah jedaUlangMs) bila tidak ada
//     percobaan lain yang masih berjalan;
//   - paling banyak maksPercobaan percobaan dan batasTotalMs seluruhnya;
//   - galat yang menurut bisaDiulang tidak layak diulang (mis. HTTP 404) langsung
//     menggagalkan semuanya.
// Percobaan yang kalah dibatalkan lewat signal-nya. catat({ nomor, ms, ok, sebab })
// dipanggil sekali per percobaan, termasuk yang dibatalkan saat hasil diputuskan.
export function ambilDenganCadangan(sekali, { jedaCadanganMs = JEDA_CADANGAN_MS, jedaUlangMs = JEDA_ULANG_MS, batasTotalMs = BATAS_TOTAL_MS, maksPercobaan = MAKS_PERCOBAAN, bisaDiulang = isRetryable, catat = () => {} } = {}) {
  return new Promise((resolve, reject) => {
    const berjalan = new Map();
    let dimulai = 0;
    let putus = false;
    let galatTerakhir = null;
    let cadangan = null;
    let ulang = null;

    const putuskan = (galat, hasil) => {
      if (putus) return;
      putus = true;
      clearTimeout(cadangan);
      clearTimeout(ulang);
      clearTimeout(batas);
      for (const [kendali, { nomor, awal }] of berjalan) {
        catat({ nomor, ms: Math.round(performance.now() - awal), ok: false, dibatalkan: true });
        kendali.abort();
      }
      if (galat) reject(galat);
      else resolve(hasil);
    };
    const batas = setTimeout(() => putuskan(galatTerakhir ?? new Error(`tidak dijawab dalam ${batasTotalMs} ms`)), batasTotalMs);

    function mulai() {
      if (putus || dimulai >= maksPercobaan) return;
      const nomor = ++dimulai;
      const kendali = new AbortController();
      const awal = performance.now();
      berjalan.set(kendali, { nomor, awal });
      clearTimeout(cadangan);
      if (dimulai < maksPercobaan) cadangan = setTimeout(mulai, jedaCadanganMs);
      const selesai = (ok, sebab) => {
        berjalan.delete(kendali);
        if (putus) return false;
        catat({ nomor, ms: Math.round(performance.now() - awal), ok, ...(sebab && { sebab }) });
        return true;
      };
      Promise.resolve()
        .then(() => sekali(kendali.signal, nomor))
        .then(
          (hasil) => selesai(true) && putuskan(null, hasil),
          (err) => {
            if (!selesai(false, sebabGalat(err))) return;
            galatTerakhir = err;
            if (!bisaDiulang(err)) return putuskan(err);
            if (berjalan.size) return;
            if (dimulai >= maksPercobaan) return putuskan(err);
            clearTimeout(cadangan);
            ulang = setTimeout(mulai, jedaUlangMs);
          },
        );
    }
    mulai();
  });
}

// ambilUbin(z, x, y) → Buffer PNG untuk risk/medan-kelas.js. catat(percobaan) menerima
// tiap percobaan beserta alamat ubinnya (untuk catatan waktu hitungan); ambil dan
// pengaturan waktunya hanya diganti saat pengujian.
export function buatPengambilUbin({ ambil = fetchBuffer, catat = () => {}, batasPercobaanMs = BATAS_PERCOBAAN_MS, ...jadwal } = {}) {
  return (z, x, y) => {
    const ubin = `${z}/${x}/${y}`;
    return ambilDenganCadangan((signal) => ambil(`${SUMBER_UBIN}/${ubin}.png`, { timeoutMs: batasPercobaanMs, retries: 0, signal }), {
      ...jadwal,
      catat: (percobaan) => catat({ ubin, ...percobaan }),
    });
  };
}
