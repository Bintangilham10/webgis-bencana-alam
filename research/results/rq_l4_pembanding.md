# Pembanding tambahan RQ-L4 — indikasi longsor pada prakiraan yang terekam, bagian A (2026-10-03 s.d. 2026-11-30)

Dihitung 2026-12-20 06:38 UTC. Protokol `research/PROTOKOL_LONGSOR_PROSPEKTIF.md` commit `6d3dad1a2` (2026-12-20T13:34:16+07:00); daftar kejadian `results/rq_l4_kejadian.csv` commit `03f8b25b7`. Arsip perekam (branch `arsip-data`) commit `5b0aef106` (2026-12-06T18:45:44Z). Kasus, jendela, rujukan, terbitan utama, dan cara hitung selangnya sama dengan `results/rq_l4_ringkasan.md`; berkas itu tidak diubah oleh langkah ini.

## Pembanding tambahan (protokol versi 1.1)

**Eksploratif.** Pembanding ini ditambahkan protokol versi 1.1 pada 13 Des 2026, sesudah hasil bagian A terlihat, dan angka hujan 3 hari serta BILEWS pada data ini sudah dihitung sebelum versi itu dikunci (protokol bagian 10.1). Hipotesis H4a dan H4b serta angkanya di `results/rq_l4_ringkasan.md` tidak berubah. Uji yang ditetapkan sebelumnya untuk pembanding ini adalah bagian B.

### AUC berpasangan (terbitan utama)

| Skor | AUC [selang 95%] | n kasus (klaster) |
|---|---|---|
| Pemicu SIGAP-L (skor) | 0.721 [0.620, 0.802] | 101 (45) |
| Hujan 1 hari (prakiraan) | 0.659 [0.566, 0.744] | 101 (45) |
| Level aturan v1.0 | 0.634 [0.562, 0.696] | 101 (45) |
| Hujan 3 hari (jumlah, prakiraan) | 0.734 [0.630, 0.815] | 101 (45) |
| Hujan efektif 3 hari cara BILEWS | 0.720 [0.614, 0.803] | 101 (45) |
| Ambang operasional BILEWS, direkonstruksi (0/1/2) | 0.560 [0.513, 0.608] | 101 (45) |

Ambang operasional BILEWS di sini direkonstruksi: ambang hujan 1 hari dan hujan efektif 3 hari per pulau, dikenakan pada prakiraan ECMWF IFS di titik pantau aplikasi. Ini bukan penilaian atas sistem BILEWS yang berjalan, yang memakai data hujan dan kisinya sendiri. Skornya hanya bernilai 0, 1, atau 2, jadi banyak pasangan seri dan AUC-nya lebih dekat ke 0,5 daripada skor kontinu; perbandingan yang setimpal untuk aturan berambang ada di tabel frekuensi di bawah.

### Selisih AUC pada kasus yang sama

Selang 90% dicantumkan supaya bisa dibandingkan dengan bagian B. Bacaan kesetaraan (batas ±0,05) hanya berlaku untuk bagian B, karena batas itu ditetapkan sesudah selang bagian A untuk longsor terlihat; di sini bacaannya hanya "berbeda" atau "tidak ditemukan perbedaan".

| Skor − pembanding | Klaster tanggal: selisih [selang 95%] | Klaster provinsi × bulan [selang 95%] | Selang 90% (tanggal; provinsi × bulan) | n kasus | Bacaan |
|---|---|---|---|---|---|
| Pemicu SIGAP-L (skor) − Hujan 3 hari (jumlah, prakiraan) (0.721 − 0.734) | -0.013 [-0.041, 0.016] | [-0.040, 0.014] | [-0.036, 0.011]; [-0.035, 0.009] | 101 | tidak ditemukan perbedaan |
| Pemicu SIGAP-L (skor) − Hujan efektif 3 hari cara BILEWS (0.721 − 0.720) | 0.001 [-0.027, 0.029] | [-0.020, 0.025] | [-0.021, 0.024]; [-0.017, 0.021] | 101 | tidak ditemukan perbedaan |
| Pemicu SIGAP-L (skor) − Ambang operasional BILEWS, direkonstruksi (0/1/2) (0.721 − 0.560) | 0.161 [0.090, 0.222] | [0.111, 0.222] | [0.100, 0.213]; [0.119, 0.213] | 101 | berbeda |
| Level aturan v1.0 − Ambang operasional BILEWS, direkonstruksi (0/1/2) (0.634 − 0.560) | 0.074 [0.026, 0.118] | [0.035, 0.123] | [0.034, 0.110]; [0.042, 0.115] | 101 | berbeda |
| Hujan 3 hari (jumlah, prakiraan) − Hujan 1 hari (prakiraan) (0.734 − 0.659) | 0.075 [0.006, 0.135] | [0.019, 0.130] | [0.019, 0.126]; [0.028, 0.120] | 101 | berbeda |

### Pembanding menurut waktu terbit

| Terbitan | Tersedia sebelum jendela | Hujan 3 hari (jumlah, prakiraan) | Hujan efektif 3 hari cara BILEWS | Ambang operasional BILEWS, direkonstruksi (0/1/2) | n kasus |
|---|---|---|---|---|---|
| 12Z+0 | -1.7 jam | 0.714 [0.615, 0.796] | 0.720 [0.621, 0.803] | 0.577 [0.522, 0.629] | 101 |
| 00Z+1 (utama) | +10.3 jam | 0.734 [0.630, 0.815] | 0.720 [0.614, 0.803] | 0.560 [0.513, 0.608] | 101 |
| 12Z+1 | +22.3 jam | 0.700 [0.603, 0.782] | 0.705 [0.609, 0.787] | 0.566 [0.520, 0.611] | 99 |
| 00Z+2 | +34.3 jam | 0.687 [0.578, 0.776] | 0.690 [0.585, 0.777] | 0.577 [0.518, 0.641] | 99 |
| 12Z+2 | +46.3 jam | 0.678 [0.570, 0.768] | 0.691 [0.584, 0.779] | 0.580 [0.510, 0.648] | 99 |

### Pada frekuensi menyala yang sama

Tiap skor kontinu diberi ambang yang membuatnya menyala sesering aturan acuan di semua jendela, tanpa melihat kejadian. "Ambang beku" ditetapkan dari semua jendela bagian A (3 Okt–30 Nov 2026) dan tidak diubah; kolom "Semua jendela" menunjukkan seberapa sering aturan itu sebenarnya menyala di periode ini. "Ambang periode ini" disetarakan pada jendela periode ini sendiri. Kolom terakhir: bagian jendela kasus yang menyala, dikurangi angka yang sama untuk aturan acuan.

**Acuan: Level aturan v1.0, level Waspada ke atas; ambang beku.**

| Aturan | Ambang | Semua jendela | Jendela kasus | Jendela rujukan | Kasus − rujukan [selang 95%] | Kasus: aturan − acuan [selang 95%] | n kasus |
|---|---|---|---|---|---|---|---|
| Level aturan v1.0 | ≥ 1 | 20.9% (n=28851) | 45.5% | 25.8% | 0.197 [0.065, 0.312] | acuan | 101 |
| Pemicu SIGAP-L (skor) | ≥ 2.737 | 20.9% (n=28851) | 39.6% | 23.5% | 0.161 [0.035, 0.272] | -0.059 [-0.107, -0.019] | 101 |
| Hujan 3 hari (jumlah, prakiraan) | ≥ 56.1 mm | 20.9% (n=28851) | 46.5% | 23.6% | 0.229 [0.096, 0.350] | 0.010 [-0.046, 0.060] | 101 |
| Hujan efektif 3 hari cara BILEWS | ≥ 50.77 mm | 20.9% (n=28851) | 44.6% | 23.1% | 0.215 [0.079, 0.344] | -0.010 [-0.066, 0.041] | 101 |
| Hujan 1 hari (prakiraan) | ≥ 22.7 mm | 21.0% (n=28851) | 35.6% | 24.8% | 0.108 [0.004, 0.201] | -0.099 [-0.196, -0.010] | 101 |

**Acuan: Ambang operasional BILEWS, direkonstruksi (0/1/2), sekurangnya satu ambang operasional BILEWS terlampaui; ambang beku.**

| Aturan | Ambang | Semua jendela | Jendela kasus | Jendela rujukan | Kasus − rujukan [selang 95%] | Kasus: aturan − acuan [selang 95%] | n kasus |
|---|---|---|---|---|---|---|---|
| Ambang operasional BILEWS, direkonstruksi (0/1/2) | ≥ 1 | 10.2% (n=28851) | 23.8% | 11.7% | 0.120 [0.028, 0.215] | acuan | 101 |
| Pemicu SIGAP-L (skor) | ≥ 2.952 | 10.2% (n=28851) | 24.8% | 11.7% | 0.130 [0.039, 0.228] | 0.010 [-0.048, 0.080] | 101 |
| Hujan 3 hari (jumlah, prakiraan) | ≥ 73.3 mm | 10.3% (n=28851) | 23.8% | 12.4% | 0.114 [0.021, 0.211] | 0.000 [-0.043, 0.055] | 101 |
| Hujan efektif 3 hari cara BILEWS | ≥ 66.198 mm | 10.2% (n=28851) | 22.8% | 12.0% | 0.107 [0.013, 0.203] | -0.010 [-0.060, 0.047] | 101 |
| Hujan 1 hari (prakiraan) | ≥ 29.9 mm | 10.2% (n=28851) | 18.8% | 13.9% | 0.049 [-0.035, 0.144] | -0.050 [-0.095, -0.010] | 101 |

Aturan yang lebih sering menyala menangkap lebih banyak kejadian dengan sendirinya; karena itu perbandingan antaraturan dibaca pada frekuensi yang sama, dan "semua jendela" tetap bukan ukuran alarm palsu (longsor yang tidak diberitakan tidak terlihat).
