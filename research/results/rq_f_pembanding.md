# Pembanding tambahan RQ-F — indikasi banjir pada prakiraan yang terekam, bagian A (2026-10-03 s.d. 2026-11-30)

Dihitung 2026-12-20 06:39 UTC. Protokol `research/PROTOKOL_BANJIR.md` commit `ddd9b51a9` (2026-12-20T13:34:17+07:00); daftar kejadian `results/rq_f_kejadian.csv` commit `516562b00`. Arsip perekam (branch `arsip-data`) commit `5b0aef106` (2026-12-06T18:45:44Z). Kasus, jendela, rujukan, terbitan utama, dan cara hitung selangnya sama dengan `results/rq_f_ringkasan.md`; berkas itu tidak diubah oleh langkah ini.

## Pembanding tambahan (protokol versi 1.1)

**Retrospektif.** Pembanding ini dan cara bacanya ditetapkan protokol versi 1.1 pada 13 Des 2026, sebelum angka di bawah ini dihitung, tetapi pada data yang hasil utamanya (HFa, HFb) sudah diketahui dan sesudah pembanding yang sama dihitung untuk longsor pada periode yang sama (protokol bagian 11.1). Hipotesis HFa dan HFb serta angkanya di `results/rq_f_ringkasan.md` tidak berubah. Uji yang ditetapkan sebelumnya untuk pembanding ini adalah bagian B.

### AUC berpasangan (terbitan utama)

| Skor | AUC [selang 95%] | n kasus (klaster) |
|---|---|---|
| Pemicu SIGAP-L di titik banjir (skor) | 0.674 [0.565, 0.765] | 111 (44) |
| Hujan 1 hari (prakiraan) | 0.699 [0.605, 0.784] | 111 (44) |
| Level calon aturan banjir | 0.596 [0.531, 0.660] | 111 (44) |
| Hujan 3 hari (jumlah, prakiraan) | 0.648 [0.551, 0.739] | 111 (44) |

### Selisih AUC pada kasus yang sama

Selang 90% dicantumkan supaya bisa dibandingkan dengan bagian B. Bacaan kesetaraan (batas ±0,05) hanya berlaku untuk bagian B, karena batas itu ditetapkan sesudah selang bagian A untuk longsor terlihat; di sini bacaannya hanya "berbeda" atau "tidak ditemukan perbedaan".

| Skor − pembanding | Klaster tanggal: selisih [selang 95%] | Klaster provinsi × bulan [selang 95%] | Selang 90% (tanggal; provinsi × bulan) | n kasus | Bacaan |
|---|---|---|---|---|---|
| Pemicu SIGAP-L di titik banjir (skor) − Hujan 3 hari (jumlah, prakiraan) (0.674 − 0.648) | 0.026 [-0.028, 0.083] | [-0.013, 0.055] | [-0.019, 0.075]; [-0.004, 0.051] | 111 | tidak ditemukan perbedaan |
| Hujan 3 hari (jumlah, prakiraan) − Hujan 1 hari (prakiraan) (0.648 − 0.699) | -0.051 [-0.122, 0.018] | [-0.110, 0.021] | [-0.110, 0.006]; [-0.102, 0.009] | 111 | tidak ditemukan perbedaan |

### Pembanding menurut waktu terbit

| Terbitan | Tersedia sebelum jendela | Hujan 3 hari (jumlah, prakiraan) | n kasus |
|---|---|---|---|
| 12Z+0 | -1.7 jam | 0.680 [0.593, 0.760] | 111 |
| 00Z+1 (utama) | +10.3 jam | 0.648 [0.551, 0.739] | 111 |
| 12Z+1 | +22.3 jam | 0.623 [0.503, 0.729] | 108 |
| 00Z+2 | +34.3 jam | 0.660 [0.571, 0.738] | 108 |
| 12Z+2 | +46.3 jam | 0.648 [0.537, 0.743] | 108 |

### Pada frekuensi menyala yang sama

Tiap skor kontinu diberi ambang yang membuatnya menyala sesering aturan acuan di semua jendela, tanpa melihat kejadian. "Ambang beku" ditetapkan dari semua jendela bagian A (3 Okt–30 Nov 2026) dan tidak diubah; kolom "Semua jendela" menunjukkan seberapa sering aturan itu sebenarnya menyala di periode ini. "Ambang periode ini" disetarakan pada jendela periode ini sendiri. Kolom terakhir: bagian jendela kasus yang menyala, dikurangi angka yang sama untuk aturan acuan.

**Acuan: Level calon aturan banjir, level Waspada ke atas; ambang beku.**

| Aturan | Ambang | Semua jendela | Jendela kasus | Jendela rujukan | Kasus − rujukan [selang 95%] | Kasus: aturan − acuan [selang 95%] | n kasus |
|---|---|---|---|---|---|---|---|
| Level calon aturan banjir | ≥ 1 | 16.8% (n=28851) | 53.2% | 38.7% | 0.145 [0.026, 0.261] | acuan | 111 |
| Pemicu SIGAP-L di titik banjir (skor) | ≥ 2.692 | 16.8% (n=28851) | 53.2% | 38.4% | 0.147 [0.029, 0.262] | 0.000 [0.000, 0.000] | 111 |
| Hujan 3 hari (jumlah, prakiraan) | ≥ 53.517 mm | 16.8% (n=28851) | 55.0% | 40.1% | 0.149 [0.044, 0.255] | 0.018 [-0.056, 0.093] | 111 |
| Hujan 1 hari (prakiraan) | ≥ 21.3 mm | 16.9% (n=28851) | 45.0% | 30.4% | 0.146 [0.036, 0.251] | -0.081 [-0.163, 0.000] | 111 |

Aturan yang lebih sering menyala menangkap lebih banyak kejadian dengan sendirinya; karena itu perbandingan antaraturan dibaca pada frekuensi yang sama, dan "semua jendela" tetap bukan ukuran alarm palsu (banjir yang tidak diberitakan tidak terlihat).
