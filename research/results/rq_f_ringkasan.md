# Hasil RQ-F — indikasi banjir pada prakiraan yang terekam, bagian A (2026-10-03 s.d. 2026-11-30)

Dihitung 2026-12-07 14:34 UTC. Protokol `research/PROTOKOL_BANJIR.md` commit `516562b00` (2026-12-07T21:30:15+07:00); daftar kejadian `results/rq_f_kejadian.csv` commit `516562b00`. Arsip perekam (branch `arsip-data`) commit `5b0aef106` (2026-12-06T18:45:44Z).

**Kejadian.** 6960 judul berita banjir diambil mundur dari Google News dan dibekukan di `results/rq_f_berita.jsonl.gz`; 2723 berlabel kejadian di Indonesia, 1909 lolos saringan (tanpa kata imbauan, berita lanjutan, dan banjir rob, banjir lahar, tambang yang terendam, dan kata banjir sebagai kiasan). Dari 575 sel satuan wilayah × tanggal terbit, 253 diberitakan sekurangnya 2 penerbit berbeda; itu membentuk **115 episode** yang berawal di periode ini, di 73 satuan wilayah, pada 45 tanggal berbeda. 111 episode punya sekurangnya satu jendela rujukan yang bersih dari berita. Berita isi-mundur kebanyakan hanya bertanggal; pada 367 di antaranya yang juga terekam langsung dengan jam terbitnya, cap tanggalnya sama dengan tanggal terbit WIB pada 355 (96.7%).

**Prakiraan.** 133 siklus ECMWF IFS 00Z dan 12Z terarsip; level banjir yang dihitung ulang dari hujan terarsip sama dengan level yang waktu itu ditampilkan di 273448 dari 273448 sel kab/kota × hari. Siklus yang tidak ada: tidak ada. Selama periode ini aplikasi menjalankan aturan v0.2 (133 siklus); aturan banjir sama di kedua versi, jadi level yang berjalan adalah yang waktu itu ditampilkan; skor pemicu dan level calon aturan dihitung dari hujan yang sama.

**Cara baca.** Jendela kasus = tanggal terbit berita pertama dan sehari sebelumnya. Jendela rujukan = hari yang sama dalam pekan, bulan yang sama, kab/kota yang sama, tanpa berita banjir. Terbitan utama = siklus 00Z yang tersedia sekitar 13.40 WIB sehari sebelum jendela mulai (`00Z+1`). AUC berpasangan 0,5 = tidak membedakan. Selang 95% dari bootstrap klaster 2000 kali; klaster = semua kasus bertanggal awal sama.

## Hipotesis yang ditetapkan sebelumnya

| Hipotesis | Ukuran | n kasus (klaster) | Klaster tanggal | Klaster provinsi × bulan | Syarat (di kedua cara) | Putusan |
|---|---|---|---|---|---|---|
| HFa | AUC pemicu SIGAP-L di titik banjir | 111 (44) | 0.674 [0.565, 0.765] | 0.674 [0.579, 0.792] | batas bawah > 0,5 | terdukung |
| HFb | AUC level calon aturan − AUC level aturan yang berjalan (0.596 − 0.523) | 111 (44) | 0.074 [0.015, 0.130] | 0.074 [0.031, 0.119] | batas bawah > 0 | terdukung |

## AUC berpasangan per skor (terbitan utama)

| Skor | AUC [selang 95%] | n kasus (klaster) |
|---|---|---|
| Pemicu SIGAP-L di titik banjir (skor) | 0.674 [0.565, 0.765] | 111 (44) |
| Hujan 1 hari (prakiraan) | 0.699 [0.605, 0.784] | 111 (44) |
| Level calon aturan banjir | 0.596 [0.531, 0.660] | 111 (44) |
| Level aturan banjir yang berjalan | 0.523 [0.500, 0.548] | 111 (44) |
| Peringatan hujan BMKG (CEWS) | 0.495 [0.441, 0.549] | 82 (35) |
| Ensemble ECMWF: persentil ke-90 hujan 1 hari | 0.649 [0.551, 0.735] | 111 (44) |

Level 0–3 hanya punya empat nilai, jadi banyak pasangan seri (dihitung setengah) dan AUC-nya lebih dekat ke 0,5 daripada skor kontinu. CEWS berlaku per dasarian; baris pada dasarian tanpa produk terarsip tidak ikut. Ensemble = persentil ke-90 hujan harian dari 51 anggota ECMWF IFS 0,25° di satu titik per kab/kota, direkam sekitar pukul 15.00 WIB sehari sebelum jendela mulai (waktu yang sama dengan terbitan utama).

### Selisih AUC pada kasus yang sama

| Skor − pembanding | Selisih [selang 95%] | n kasus (klaster) |
|---|---|---|
| Pemicu SIGAP-L di titik banjir (skor) − Hujan 1 hari (prakiraan) (0.674 − 0.699) | -0.025 [-0.082, 0.034] | 111 (44) |
| Level calon aturan banjir − Level aturan banjir yang berjalan (0.596 − 0.523) | 0.074 [0.015, 0.130] | 111 (44) |
| Pemicu SIGAP-L di titik banjir (skor) − Peringatan hujan BMKG (CEWS) (0.689 − 0.496) | 0.193 [0.070, 0.314] | 82 (35) |
| Pemicu SIGAP-L di titik banjir (skor) − Level calon aturan banjir (0.674 − 0.596) | 0.078 [0.016, 0.137] | 111 (44) |
| Pemicu SIGAP-L di titik banjir (skor) − Ensemble ECMWF: persentil ke-90 hujan 1 hari (0.674 − 0.658) | 0.016 [-0.056, 0.100] | 111 (44) |

## Menurut waktu terbit

Kolom kedua: jarak dari saat siklus tersedia sampai jendela mulai (negatif = jendela sudah berjalan).

| Terbitan | Tersedia sebelum jendela | Pemicu SIGAP-L di titik banjir (skor) | Hujan 1 hari (prakiraan) | Level calon aturan banjir | Level aturan banjir yang berjalan | n kasus |
|---|---|---|---|---|---|---|
| 12Z+0 | -1.7 jam | 0.694 [0.593, 0.782] | 0.700 [0.610, 0.781] | 0.601 [0.523, 0.676] | 0.532 [0.505, 0.562] | 111 |
| 00Z+1 (utama) | +10.3 jam | 0.674 [0.565, 0.765] | 0.699 [0.605, 0.784] | 0.596 [0.531, 0.660] | 0.523 [0.500, 0.548] | 111 |
| 12Z+1 | +22.3 jam | 0.657 [0.543, 0.755] | 0.648 [0.547, 0.733] | 0.559 [0.478, 0.637] | 0.517 [0.497, 0.539] | 108 |
| 00Z+2 | +34.3 jam | 0.687 [0.589, 0.770] | 0.681 [0.589, 0.760] | 0.595 [0.524, 0.671] | 0.517 [0.502, 0.535] | 108 |
| 12Z+2 | +46.3 jam | 0.688 [0.590, 0.771] | 0.620 [0.518, 0.713] | 0.551 [0.482, 0.612] | 0.504 [0.492, 0.521] | 108 |

## Seberapa sering indikasinya menyala

Jendela kasus dan rujukan dari terbitan utama; "semua jendela" = semua satuan wilayah pada semua hari di periode ini, ada berita atau tidak.

| Aturan | Ambang | Jendela kasus | Jendela rujukan | Selisih [selang 95%] | Semua jendela | n kasus |
|---|---|---|---|---|---|---|
| Level calon aturan banjir | level >= 1 | 53.2% | 38.7% | 0.145 [0.026, 0.261] | 16.8% (n=28851) | 111 |
| Level calon aturan banjir | level >= 2 | 18.9% | 8.7% | 0.102 [0.025, 0.185] | 3.6% (n=28851) | 111 |
| Level aturan banjir yang berjalan | level >= 1 | 5.4% | 0.9% | 0.045 [0.000, 0.097] | 0.7% (n=28851) | 111 |
| Level aturan banjir yang berjalan | level >= 2 | 0.9% | 0.0% | 0.009 [0.000, 0.029] | 0.0% (n=28851) | 111 |

## Sensitivitas (terbitan utama)

| Analisis | Pemicu SIGAP-L di titik banjir (skor) | Level calon aturan banjir | Level aturan banjir yang berjalan | n kasus (klaster) |
|---|---|---|---|---|
| penerbit >= 1 | 0.660 [0.578, 0.731] | 0.578 [0.518, 0.633] | 0.515 [0.500, 0.531] | 237 (53) |
| penerbit >= 3 | 0.693 [0.559, 0.808] | 0.619 [0.547, 0.687] | 0.535 [0.506, 0.575] | 72 (36) |
| jeda episode 7 hari | 0.702 [0.613, 0.772] | 0.624 [0.563, 0.680] | 0.526 [0.502, 0.556] | 98 (42) |
| jendela 1 hari | 0.688 [0.592, 0.779] | 0.590 [0.521, 0.660] | 0.509 [0.495, 0.527] | 112 (44) |
| jendela 3 hari | 0.672 [0.582, 0.754] | 0.602 [0.528, 0.676] | 0.515 [0.496, 0.535] | 101 (42) |
| tanpa satuan kabupaten+kota | 0.649 [0.534, 0.753] | 0.597 [0.525, 0.671] | 0.521 [0.497, 0.549] | 97 (43) |
| bulan 2026-10 | 0.750 [0.586, 0.872] | 0.554 [0.448, 0.658] | 0.539 [0.489, 0.603] | 34 (18) |
| bulan 2026-11 | 0.641 [0.507, 0.755] | 0.615 [0.536, 0.693] | 0.515 [0.496, 0.541] | 77 (26) |
| pulau Sumatra | 0.583 [0.439, 0.723] | 0.579 [0.483, 0.672] | 0.522 [0.491, 0.562] | 68 (38) |
| pulau Jawa | 0.917 [0.810, 0.980] | 0.659 [0.565, 0.758] | 0.534 [0.500, 0.589] | 29 (18) |
| banjir bandang | 0.671 [0.449, 0.856] | 0.530 [0.392, 0.657] | 0.556 [0.500, 0.632] | 18 (16) |
| bukan banjir bandang | 0.675 [0.559, 0.776] | 0.609 [0.535, 0.679] | 0.516 [0.495, 0.545] | 93 (42) |
| bertepatan dengan episode longsor | 0.873 [0.737, 0.970] | 0.681 [0.571, 0.790] | 0.543 [0.500, 0.607] | 23 (19) |
| tanpa yang bertepatan dengan longsor | 0.622 [0.493, 0.733] | 0.574 [0.492, 0.643] | 0.517 [0.493, 0.548] | 88 (40) |
| bobot sama per tanggal | 0.672 [0.575, 0.762] | – | – | 111 (44) |

## Kendali negatif

Akhir jendela tiap kasus diganti hari acak tanpa berita di bulan dan satuan yang sama, 200 kali: AUC pemicu rata-rata 0.500 (simpangan baku 0.039, rentang 0.411–0.628). Yang diharapkan 0,5: sesuai.

## Audit manual daftar kejadian

Belum diisi. Lembar `results/rq_f_audit.csv` memuat semua episode dalam urutan acak dengan judul dan tautan beritanya; setelah diisi, jalankan ulang langkah `uji` untuk menambahkan ketepatan daftar kejadian dan analisis pada episode yang lolos audit.

## Batasan

- Tanggal kejadian didekati dari tanggal terbit berita pertama; jendela 2 hari menampung berita yang terbit sehari setelah banjirnya, tidak lebih.
- Kab/kota diambil dari judul berita. Salah lokasi dan berita lanjutan yang lolos saringan membuat kasus tertukar dengan hari biasa, jadi mendorong AUC ke arah 0,5.
- Liputan berita tidak merata antarwilayah. Karena itu pembandingnya hari lain di kab/kota yang sama, dan tidak ada perbandingan antarwilayah di sini.
- "Semua jendela" menghitung seberapa sering indikasi menyala, bukan alarm palsu: banjir yang tidak diberitakan tidak terlihat di data ini.
- Berita bagian A diambil mundur (paling banyak 100 judul per kueri per hari, kebanyakan hanya bertanggal), jadi daftar kejadiannya lebih jarang daripada rekaman langsung. Calon aturan banjir belum pernah berjalan di aplikasi.
- Hujan dinilai di titik pantau banjir kab/kota itu sendiri. Banjir kiriman dari hujan di hulu, di kab/kota lain, tidak terwakili.
