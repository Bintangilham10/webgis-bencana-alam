# Kinerja perhitungan Medan pada 21 Desember 2026

## Temuan

Median waktu menghitung empat kota secara serentak di laptop turun dari **1.121 ms menjadi 445 ms** ketika kompilasi kueri PostgreSQL (JIT) dimatikan khusus untuk koneksi pembacaan sel. Kedua versi memberi hasil JSON identik untuk banjir dan longsor di sepuluh wilayah yang diperiksa. Pengukuran memakai ubin elevasi sintetis tanpa jaringan. Efek di Azure belum diukur.

## Mengapa tahap ini diperiksa

Pada 21 Desember sekitar 14.14 WIB, klien produksi memerlukan 39,22–43,50 detik untuk masing-masing dari empat kota yang diminta serentak. Di sisi server, rentang pengambilan ubin hanya 1,00–5,56 detik per kota. Sisa 29,21–41,80 detik mencakup basis data, dua antrean, dan pengolahan. Pengulangan dari memori memerlukan 50–57 ms. Log pengukuran lokal dari rilis `ad8038a91` berada di `e2e/hasil/rilis-audio-2026-12-21/pascadeploy-ad8038a91/medan-tambahan.json` dan `medan-cache.json`. Keduanya artefak lokal di luar pelacakan Git.

Kueri `SEL` di [medan-kelas.js](../server/src/risk/medan-kelas.js) memakai dua pemanggilan `generate_series` untuk membentuk pusat sel. Pada salinan data Cimahi, PostgreSQL memperkirakan 1.000 × 1.000 pasangan. Kenyataannya ada 17 × 25 calon titik dan 142 titik dalam batas wilayah. Satu pemeriksaan lokal dengan `EXPLAIN (ANALYZE, BUFFERS)` merekam kompilasi 229,052 ms dari total eksekusi 306,673 ms. Dengan JIT nonaktif, eksekusi memerlukan 47,971 ms. Kueri ini selalu membuka koneksi tersendiri dan menutupnya setelah selesai.

Perubahan hanya mengatur `SET jit = off` pada koneksi tersebut. Koneksi bersama tetap melaporkan `jit = on`. Aturan pengambilan sampel, rumus lereng dan elevasi, antrean untuk membatasi memori, serta batas waktu kueri tetap sama. Saat versi ini dirilis, sidik berkas metode berubah. Permintaan pertama tiap wilayah akan menghitung ulang hasil sekali meski sebelumnya sudah tersimpan di basis data.

## Metode dan hasil pengukuran lokal

Uji berjalan di Node.js 24.22.1 dan kontainer PostgreSQL 18.6 dengan PostGIS 3.6.4 yang dibatasi satu CPU dan RAM 512 MiB. Salinan lokal hanya memuat 552 baris `wilayah` dan 513 petak `bahaya_raster` dari cadangan 13 Desember 2026 pukul 06.10.39 UTC. Kedua tabel dianalisis dengan `ANALYZE` sebelum pengukuran. Versi awal memakai commit `ad8038a91`. Versi kedua memuat pengaturan JIT dan catatan waktu baru.

Setiap kelompok melalui satu putaran pemanasan, kemudian lima pengulangan. Satu angka mewakili waktu sejak semua permintaan kelompok dimulai sampai jawaban terakhir selesai. Urutan pengukuran adalah versi awal lalu versi kedua. Skrip memanggil layanan secara langsung, melewati cache hasil dan tabel simpanan. PNG sintetis 256 × 256 yang sama disiapkan sebelum pengukuran. Waktu mencakup pembacaan peta, antrean, penguraian PNG dan peringkasan. Waktu HTTP, penyedia elevasi, penulisan cache, serta pemuatan halaman berada di luar pengukuran.

| Kelompok | Versi awal, ms | Versi kedua, ms | Median awal → kedua | Penurunan median |
|---|---|---|---|---|
| Empat kota | 1121, 1083, 1122, 1085, 1129 | 507, 480, 377, 422, 445 | 1121 → 445 ms | 60,3% |
| Enam wilayah pembanding | 2715, 2738, 2685, 2697, 2727 | 1727, 1680, 1651, 1526, 1572 | 2715 → 1651 ms | 39,2% |

| Kelompok | Kode wilayah sesuai urutan JSON | Sel yang dianalisis per wilayah |
|---|---|---|
| Empat kota | 11.71, 32.77, 34.71, 35.73 | 191, 142, 108, 359 |
| Enam wilayah pembanding | 12.73, 13.71, 32.17, 81.01, 93.01, 31.01 | 40, 2268, 4215, 2986, 5885, 29 |

Sidik SHA-256 jawaban gabungan sama pada kedua versi dan seluruh pengulangan.

- Empat kota `7173a140018c06f5ffdd32024747ae93152af026c40f986fbb148d0f0aa544b8`
- Enam wilayah `b2f2e91b497e37e5d01ae3d1aef807d545ad8108c0971ee87d24de8e3b4bf240`

Untuk mengulang, siapkan salinan PostGIS terpisah dengan skema SIGAP, isi dua tabel tadi, lalu arahkan variabel berikut ke salinan itu. Jalankan [skrip yang sama](../server/scripts/ukur-medan.js) pada kedua versi dengan dependensi server terpasang. Skrip dapat disalin ke direktori `server/scripts/` pada salinan commit awal. Skrip memerlukan URL lokal tersendiri dan tidak menggunakan kredensial bawaan aplikasi.

```powershell
$env:MEDAN_BENCH_DATABASE_URL = 'postgres://pengguna:sandi@127.0.0.1:56734/salinan_medan'
node server/scripts/ukur-medan.js
```

Rangkaian tes server lulus 434 dari 434 pada basis data uji terpisah. Uji integrasi memeriksa kesesuaian waktu, permintaan serentak ketika satu wilayah tanpa sel, serta pembacaan ulang dari memori dan basis data.

## Menafsirkan pengukuran setelah rilis

Pada hasil baru dengan `medan;desc="hitung"`, header `Server-Timing` dan log API merinci waktu dalam milidetik. Hubungannya adalah `medan = ubin + lain` dan `lain = profil + koneksi + sel + antre + olah`.

| Nama | Cakupan waktu |
|---|---|
| `profil` | Baca simpanan dan profil wilayah |
| `koneksi` | Tunggu giliran kueri geometri, buka koneksi dan atur batas waktu |
| `sel` | Atur JIT, baca sel raster dan tutup koneksi |
| `antre` | Tunggu giliran pengambilan dan pengolahan ubin |
| `ubin` | Rentang dari permintaan ubin pertama hingga unduhan terakhir selesai, termasuk pekerjaan yang bertumpang tindih dalam rentang ini |
| `olah` | Sisa pengolahan di luar rentang unduhan, termasuk penentuan ubin dan peringkasan |

Dalam uji diagnostik tambahan, setiap ubin sengaja ditunda satu detik. Empat kota selesai dalam 4.225 ms. Waktu `antre` pada urutan selesai masing-masing 0, 941, 1.889 dan 2.826 ms. Ini memperlihatkan bahwa pengukuran baru dapat memisahkan antrean dari unduhan.

Lima putaran pada satu mesin dengan ubin sintetis hanya memberi perbandingan lokal deskriptif. Penyebab kelambatan 39–44 detik di produksi tetap terbuka. Saat pengukuran diulang setelah rilis, gunakan permintaan yang menghasilkan `hitung`, catat waktu klien dan header mentah, lalu cocokkan dengan beban CPU, memori dan waktu tunggu PostgreSQL pada menit yang sama. Pengambilan nomor revisi peta sebelum layanan mulai serta penulisan simpanan sesudah hitungan berada di luar `medan`. Respons dari cache hanya mengukur biaya membaca hasil.
