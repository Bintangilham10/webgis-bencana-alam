# Hasil RQ-H — indikasi hujan lebat terhadap hujan terukur di stasiun BMKG, bagian A (hari hujan 2026-11-10 s.d. 2026-11-30)

Dihitung 2026-12-07 15:18 UTC. Protokol `research/PROTOKOL_HUJAN.md` commit `d2a55b22f` (2026-12-07T21:31:35+07:00); tabel pengamatan `results/rq_h_amatan.csv` commit `d2a55b22f`. Arsip perekam (branch `arsip-data`) commit `5b0aef106` (2026-12-06T18:45:44Z).

**Pengamatan.** Hujan penakar 24 jam dari laporan sinoptik jam 00 UTC (07.00 WIB hari itu sampai 07.00 WIB keesokan harinya) di 56 stasiun BMKG, masing-masing di kab/kota yang berbeda: 1175 hari-stasiun pada 21 hari. Hujan lebat (≥ 50 mm) terukur pada **46 hari-stasiun** (3.9%), di 26 stasiun pada 20 hari; ≥ 20 mm pada 159, ≥ 100 mm pada 9.

**Prakiraan.** 133 siklus ECMWF IFS 00Z dan 12Z terarsip; level hujan lebat yang dihitung ulang dari hujan terarsip sama dengan level yang waktu itu ditampilkan di 273448 dari 273448 sel kab/kota × hari. Siklus yang tidak ada: tidak ada. Jarak stasiun ke titik pantau terdekat di kab/kotanya: median 6.4 km, paling jauh 85.0 km.

**Cara baca.** Hari hujan = tanggal WIB yang memuat 17 dari 24 jam pengamatan. Prakiraannya untuk tanggal itu, dari siklus 00Z yang tersedia sekitar 13.40 WIB sehari sebelumnya (`00Z+1`, 17 jam sebelum periode pengamatan mulai). AUC di dalam stasiun = peluang skor pada hari hujan lebat lebih tinggi daripada skor pada hari lain di stasiun yang sama; 0,5 = tidak membedakan. Selang 95% dari bootstrap klaster 2000 kali; klaster = semua stasiun pada hari yang sama (kolom pertama) atau semua hari satu stasiun (kolom kedua).

## Hipotesis yang ditetapkan sebelumnya

| Hipotesis | Ukuran | n kejadian (hari-stasiun) | Nilai [selang, klaster hari] | Selang, klaster stasiun | Syarat (di kedua cara) | Putusan |
|---|---|---|---|---|---|---|
| HHa | AUC di dalam stasiun, prakiraan hujan tertinggi kab/kota | 46 (1175) | 0.571 [0.484, 0.653] | [0.488, 0.656] | batas bawah > 0,5 | tidak terdukung |

## Kemampuan membedakan per skor (terbitan utama)

| Skor | AUC di dalam stasiun [selang, klaster hari] | Selang, klaster stasiun | AUC gabungan [selang, klaster hari] |
|---|---|---|---|
| Prakiraan hujan tertinggi di titik pantau kab/kota (mm) | 0.571 [0.484, 0.653] | [0.488, 0.656] | 0.644 [0.548, 0.729] |
| Prakiraan hujan di titik pantau terdekat dari stasiun (mm) | 0.521 [0.426, 0.610] | [0.443, 0.603] | 0.660 [0.557, 0.752] |
| Level indikasi hujan lebat (0–3) | 0.501 [0.486, 0.524] | [0.487, 0.523] | 0.505 [0.491, 0.528] |
| Ensemble ECMWF: persentil ke-90 (mm) | 0.451 [0.356, 0.555] | [0.372, 0.510] | 0.600 [0.508, 0.687] |
| Ensemble ECMWF: peluang hujan ≥ 50 mm | 0.497 [0.439, 0.557] | [0.447, 0.551] | 0.545 [0.480, 0.614] |
| Peringatan hujan BMKG (CEWS) | 0.482 [0.456, 0.516] | [0.456, 0.500] | 0.511 [0.461, 0.570] |

AUC gabungan membandingkan semua hari hujan lebat dengan semua hari lain di semua stasiun, jadi ikut menghitung kemampuan membedakan stasiun basah dari stasiun kering. Level 0–3 hampir selalu 0, jadi banyak pasangan seri (dihitung setengah). CEWS berlaku per dasarian; ensemble adalah ringkasan 51 anggota ECMWF IFS 0,25° di satu titik per kab/kota, direkam sekitar pukul 15.00 WIB sehari sebelum hari hujan.

## Indikasi sebagai ya/tidak

Kejadian = hujan terukur ≥ 50 mm. Indikasi menyala bila prakiraan hujan tertinggi kab/kota mencapai ambangnya. POD = bagian kejadian yang didahului indikasi; FAR = bagian indikasi yang tidak diikuti kejadian; bias frekuensi = jumlah indikasi dibagi jumlah kejadian (1 = sama sering); PSS = POD − POFD.

| Ambang prakiraan | POD | FAR | POFD | CSI | bias frekuensi | PSS |
|---|---|---|---|---|---|---|
| 50 mm (aturan yang berjalan, level ≥ Waspada) | 0.02 [0.00, 0.07] | 0.93 [0.77, 1.00] | 0.01 [0.01, 0.02] | 0.02 [0.00, 0.05] | 0.33 [0.18, 0.52] | 0.01 [-0.02, 0.06] |
| 37.5 mm (ambang calon, ditaksir dari data yang sama) | 0.11 [0.02, 0.21] | 0.89 [0.78, 0.98] | 0.04 [0.03, 0.05] | 0.06 [0.01, 0.12] | 1.02 [0.72, 1.47] | 0.07 [-0.02, 0.17] |

Ambang prakiraan yang membuat indikasi menyala sesering hujan lebat terukur di periode ini: **37.5 mm** [35.0, 42.4] (klaster stasiun [33.3, 43.6]). Angka inilah yang dibekukan sebagai ambang calon untuk bulan-bulan berikutnya; ukuran ambang calon di tabel di atas ditaksir dari data yang sama, jadi terlalu optimistis dan bukan hasil uji.

Di semua 10794 kab/kota × hari periode ini (ada stasiun atau tidak), indikasi berlevel Waspada ke atas pada 2.6% dan Siaga ke atas pada 0.1%.

## Menurut waktu terbit

| Terbitan | Tersedia sebelum periode pengamatan | AUC di dalam stasiun, prakiraan hujan tertinggi | Selang, klaster stasiun | AUC di dalam stasiun, level | n kejadian |
|---|---|---|---|---|---|
| 12Z+0 | +5.3 jam | 0.620 [0.500, 0.731] | [0.528, 0.712] | 0.518 [0.491, 0.546] | 46 |
| 00Z+1 (utama) | +17.3 jam | 0.571 [0.484, 0.653] | [0.488, 0.656] | 0.501 [0.486, 0.524] | 46 |
| 12Z+1 | +29.3 jam | 0.546 [0.421, 0.661] | [0.460, 0.630] | 0.527 [0.495, 0.576] | 46 |
| 00Z+2 | +41.3 jam | 0.583 [0.482, 0.673] | [0.520, 0.639] | 0.493 [0.485, 0.499] | 46 |
| 12Z+2 | +53.3 jam | 0.556 [0.456, 0.645] | [0.476, 0.654] | 0.493 [0.484, 0.499] | 46 |

## Sensitivitas (terbitan utama)

| Analisis | AUC di dalam stasiun, prakiraan hujan tertinggi | Selang, klaster stasiun | AUC di dalam stasiun, level | n kejadian (hari-stasiun) |
|---|---|---|---|---|
| kejadian = hujan terukur ≥ 20 mm | 0.564 [0.516, 0.612] | [0.509, 0.621] | – | 159 (1175) |
| kejadian = hujan terukur ≥ 100 mm | 0.711 [0.477, 0.915] | [0.483, 0.870] | – | 9 (1175) |
| prakiraan untuk hari berikutnya | 0.564 [0.468, 0.654] | [0.491, 0.634] | 0.493 [0.486, 0.499] | 46 (1175) |
| prakiraan tertinggi dari hari itu dan hari berikutnya | 0.584 [0.501, 0.655] | [0.521, 0.651] | 0.496 [0.480, 0.518] | 46 (1175) |
| pulau Kalimantan | 0.719 [0.527, 0.888] | [0.580, 0.873] | 0.500 [0.500, 0.500] | 10 (126) |
| pulau Sumatra | 0.529 [0.384, 0.659] | [0.412, 0.664] | 0.508 [0.479, 0.545] | 23 (356) |
| stasiun dengan titik pantau dalam 10 km | 0.604 [0.494, 0.697] | [0.501, 0.692] | 0.508 [0.482, 0.541] | 26 (818) |
| bobot sama per hari (20 hari) | 0.546 [0.473, 0.620] | – | – | 46 |
| bobot sama per stasiun (26 stasiun) | 0.575 [0.488, 0.666] | – | – | 46 |

## Kendali negatif

Hujan terukur diacak antarhari di dalam tiap stasiun, 200 kali: AUC di dalam stasiun rata-rata 0.497 (rentang 0.386–0.634). Yang diharapkan 0,5: sesuai.

## Batasan

- Penakar hujan mengukur satu titik, sedangkan prakiraannya rata-rata sel model 9 km di titik pantau yang berjarak beberapa kilometer sampai puluhan kilometer dari stasiun. Hujan lebat setempat bisa terjadi di stasiun tanpa terjadi di titik pantau, dan sebaliknya; itu menurunkan semua ukuran di sini.
- Periode pengamatan 07.00–07.00 WIB tidak sama dengan hari kalender prakiraan (00.00–24.00 WIB); tujuh jam terakhirnya jatuh pada hari berikutnya. Baris sensitivitas memakai prakiraan hari berikutnya dan nilai tertinggi dari kedua hari.
- Hanya 56 stasiun yang laporannya sampai ke gerbang pertukaran data internasional, satu per kab/kota; hasilnya berlaku untuk kab/kota berstasiun itu.
- Hujan sangat lebat (≥ 100 mm) terlalu jarang di periode ini untuk menilai level Siaga dan Awas.
