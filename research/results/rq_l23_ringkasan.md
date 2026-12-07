# Hasil RQ-L2/L3 — uji konfirmatori model SIGAP-L pada kejadian 2022–2025

Dihitung 2026-12-07 14:36 UTC. Protokol `research/PROTOKOL_LONGSOR.md` commit `4ac3dda80` (2026-12-07T01:17:20+07:00). Model dibekukan di bawah versi protokol sebelumnya, commit `3dd741756`. Model beku `results/longsor_model.json`, sidik `e66aed1f6163b25d…`, dibuat 2026-12-06 18:10 UTC.

Selang dari bootstrap klaster 2000 kali: kasus pada hari dan kab/kota yang sama diambil ulang bersama. Kasus uji berpresisi tanggal harian: 294 dari 326 kasus 2022–2025.

## Hipotesis yang ditetapkan sebelumnya (data utama: ifs)

| Hipotesis | Ukuran | n kasus (klaster) | Nilai [selang] | Syarat | Putusan |
|---|---|---|---|---|---|
| H1a | AUC SIGAP-L − AUC potensi bulanan PVMBG, rujukan bulan lain (0.724 − 0.562) | 280 (171) | 0.162 [0.097, 0.224] (97,5%) | batas bawah > 0 | terdukung |
| H1b | AUC SIGAP-L − AUC peringatan hujan BMKG, rujukan bulan lain (0.725 − 0.575) | 211 (137) | 0.150 [0.005, 0.278] (97,5%) | batas bawah > 0 | terdukung |
| H2 | AUC SIGAP-L, rujukan sebulan | 294 (185) | 0.716 [0.660, 0.763] (95%) | batas bawah > 0,5 | terdukung |
| H3 (RQ-L2) | AUC model dengan kelembapan tanah − AUC model hujan saja, semua rujukan waktu (0.722 − 0.722) | 294 (185) | -0.000 [-0.002, 0.001] (95%) | batas bawah > 0 | tidak terdukung |

### Ukuran yang sama dengan cara hitung lain

Putusan di atas memakai bootstrap klaster. Dua baris pembanding per hipotesis: kasus diambil ulang satu per satu (cara RQ-L1), dan tiap klaster hari × kab/kota diberi bobot yang sama.

| Ukuran | n kasus (klaster) | Nilai [selang] |
|---|---|---|
| H1a, bootstrap per kasus | 280 (171) | 0.162 [0.118, 0.209] (97.5%) |
| H1b, bootstrap per kasus | 211 (137) | 0.150 [0.093, 0.204] (97.5%) |
| H2, bootstrap per kasus | 294 (185) | 0.716 [0.682, 0.750] (95%) |
| H3, bootstrap per kasus | 294 (185) | -0.000 [-0.002, 0.001] (95%) |
| H1a, bobot sama per klaster | 280 (171) | 0.175 [0.113, 0.229] (97.5%) |
| H1b, bobot sama per klaster | 211 (137) | 0.206 [0.147, 0.266] (97.5%) |
| H2, bobot sama per klaster | 294 (185) | 0.671 [0.623, 0.716] (95%) |
| H3, bobot sama per klaster | 294 (185) | 0.000 [-0.000, 0.002] (95%) |

## AUC berpasangan per skor — Arsip ECMWF IFS 9 km (Open-Meteo): hujan harian dan kelembapan tanah 0–100 cm

Model: kandidat A (l0, l12); hujan saja A, dengan kelembapan tanah C. Kasus berpresisi tanggal harian.

| Skor | sebulan | bulan lain | semua rujukan waktu | spasial (provinsi) | spasial (kab/kota) |
|---|---|---|---|---|---|
| SIGAP-L (model beku) | 0.716 [0.660, 0.763] (n=294) | 0.724 [0.678, 0.771] (n=280) | 0.722 [0.682, 0.760] (n=294) | 0.596 [0.551, 0.644] (n=280) | 0.544 [0.489, 0.602] (n=280) |
| Model hujan saja terbaik | 0.716 [0.660, 0.763] (n=294) | 0.724 [0.678, 0.771] (n=280) | 0.722 [0.682, 0.760] (n=294) | 0.596 [0.551, 0.644] (n=280) | 0.544 [0.489, 0.602] (n=280) |
| Model dengan kelembapan tanah terbaik | 0.716 [0.660, 0.763] (n=294) | 0.724 [0.678, 0.770] (n=280) | 0.722 [0.681, 0.760] (n=294) | 0.596 [0.550, 0.645] (n=280) | 0.545 [0.490, 0.603] (n=280) |
| Hujan 1 hari | 0.726 [0.658, 0.787] (n=294) | 0.729 [0.679, 0.776] (n=280) | 0.729 [0.681, 0.770] (n=294) | 0.576 [0.528, 0.633] (n=280) | 0.511 [0.457, 0.574] (n=280) |
| Hujan anteseden efektif 3 hari (BILEWS) | 0.680 [0.632, 0.723] (n=294) | 0.707 [0.659, 0.756] (n=280) | 0.699 [0.658, 0.739] (n=294) | 0.589 [0.543, 0.638] (n=280) | 0.537 [0.482, 0.596] (n=280) |
| Ambang operasional BILEWS (0/1/2) | 0.556 [0.526, 0.591] (n=294) | 0.563 [0.531, 0.601] (n=280) | 0.562 [0.531, 0.598] (n=294) | 0.545 [0.515, 0.578] (n=280) | 0.515 [0.488, 0.546] (n=280) |
| Aturan SIGAP v0.2 | 0.509 [0.495, 0.526] (n=268) | 0.508 [0.494, 0.527] (n=256) | 0.510 [0.497, 0.527] (n=268) | 0.507 [0.496, 0.523] (n=256) | 0.504 [0.494, 0.518] (n=256) |
| Aturan SIGAP v1 (level SIGAP-L × kelas bahaya) | 0.565 [0.538, 0.596] (n=268) | 0.566 [0.530, 0.608] (n=256) | 0.567 [0.537, 0.602] (n=268) | 0.563 [0.532, 0.599] (n=256) | 0.536 [0.509, 0.567] (n=256) |
| Potensi bulanan PVMBG | 0.500 [0.500, 0.500] (n=280) | 0.562 [0.519, 0.604] (n=280) | 0.541 [0.514, 0.566] (n=280) | 0.636 [0.595, 0.673] (n=280) | 0.573 [0.535, 0.606] (n=280) |
| ZKGT (dalam layer bulanan) | 0.500 [0.500, 0.500] (n=280) | 0.501 [0.487, 0.514] (n=280) | 0.501 [0.493, 0.509] (n=280) | 0.660 [0.620, 0.695] (n=280) | 0.592 [0.552, 0.629] (n=280) |
| Peringatan hujan BMKG (CEWS) | 0.525 [0.488, 0.560] (n=219) | 0.575 [0.495, 0.667] (n=211) | 0.558 [0.503, 0.620] (n=225) | – | – |

Rujukan sebulan berada pada bulan kejadian di lokasi yang sama, jadi skor PVMBG-nya sama dengan kasusnya dan AUC-nya 0,5 menurut rancangan.

### Keempat kandidat pada data uji — ifs (pelengkap; tidak dipakai untuk memilih)

| Kandidat | sebulan | bulan lain | semua rujukan waktu |
|---|---|---|---|
| kandidat A | 0.716 [0.660, 0.763] | 0.724 [0.678, 0.771] | 0.722 [0.682, 0.760] |
| kandidat B | 0.713 [0.657, 0.760] | 0.729 [0.682, 0.777] | 0.723 [0.682, 0.760] |
| kandidat C | 0.716 [0.660, 0.763] | 0.724 [0.678, 0.770] | 0.722 [0.681, 0.760] |
| kandidat D | 0.709 [0.653, 0.757] | 0.731 [0.684, 0.778] | 0.723 [0.682, 0.760] |

### Selisih AUC pada kasus dan rujukan yang sama — ifs

| Skor | dikurangi | Rujukan | n kasus | Selisih [CI 95%] | AUC keduanya |
|---|---|---|---|---|---|
| SIGAP-L (model beku) | Peringatan hujan BMKG (CEWS) | sebulan | 219 | 0.182 [0.121, 0.239] | 0.707 / 0.525 |
| SIGAP-L (model beku) | Peringatan hujan BMKG (CEWS) | bulan lain | 211 | 0.150 [0.024, 0.264] | 0.725 / 0.575 |
| SIGAP-L (model beku) | Ambang operasional BILEWS (0/1/2) | sebulan | 294 | 0.159 [0.106, 0.208] | 0.716 / 0.556 |
| SIGAP-L (model beku) | Ambang operasional BILEWS (0/1/2) | bulan lain | 280 | 0.162 [0.121, 0.200] | 0.724 / 0.563 |
| SIGAP-L (model beku) | Ambang operasional BILEWS (0/1/2) | spasial (provinsi) | 280 | 0.050 [0.012, 0.092] | 0.596 / 0.545 |
| SIGAP-L (model beku) | Hujan 1 hari | sebulan | 294 | -0.011 [-0.048, 0.028] | 0.716 / 0.726 |
| SIGAP-L (model beku) | Hujan 1 hari | bulan lain | 280 | -0.004 [-0.027, 0.018] | 0.724 / 0.729 |
| SIGAP-L (model beku) | Hujan 1 hari | spasial (provinsi) | 280 | 0.020 [-0.011, 0.047] | 0.596 / 0.576 |
| SIGAP-L (model beku) | Hujan anteseden efektif 3 hari (BILEWS) | sebulan | 294 | 0.036 [0.008, 0.063] | 0.716 / 0.680 |
| SIGAP-L (model beku) | Hujan anteseden efektif 3 hari (BILEWS) | bulan lain | 280 | 0.018 [0.002, 0.033] | 0.724 / 0.707 |
| SIGAP-L (model beku) | Hujan anteseden efektif 3 hari (BILEWS) | spasial (provinsi) | 280 | 0.007 [-0.011, 0.023] | 0.596 / 0.589 |
| SIGAP-L (model beku) | Aturan SIGAP v0.2 | sebulan | 268 | 0.201 [0.147, 0.247] | 0.710 / 0.509 |
| SIGAP-L (model beku) | Aturan SIGAP v0.2 | bulan lain | 256 | 0.211 [0.166, 0.256] | 0.719 / 0.508 |
| SIGAP-L (model beku) | Aturan SIGAP v0.2 | spasial (provinsi) | 256 | 0.087 [0.046, 0.131] | 0.594 / 0.507 |
| SIGAP-L (model beku) | Potensi bulanan PVMBG | sebulan | 280 | 0.217 [0.161, 0.263] | 0.717 / 0.500 |
| SIGAP-L (model beku) | Potensi bulanan PVMBG | bulan lain | 280 | 0.162 [0.106, 0.218] | 0.724 / 0.562 |
| SIGAP-L (model beku) | Potensi bulanan PVMBG | spasial (provinsi) | 280 | -0.041 [-0.092, 0.018] | 0.596 / 0.636 |
| SIGAP-L (model beku) | ZKGT (dalam layer bulanan) | sebulan | 280 | 0.217 [0.161, 0.263] | 0.717 / 0.500 |
| SIGAP-L (model beku) | ZKGT (dalam layer bulanan) | bulan lain | 280 | 0.223 [0.172, 0.276] | 0.724 / 0.501 |
| SIGAP-L (model beku) | ZKGT (dalam layer bulanan) | spasial (provinsi) | 280 | -0.064 [-0.118, -0.003] | 0.596 / 0.660 |
| Model dengan kelembapan tanah terbaik | Model hujan saja terbaik | sebulan | 294 | 0.000 [0.000, 0.000] | 0.716 / 0.716 |
| Model dengan kelembapan tanah terbaik | Model hujan saja terbaik | bulan lain | 280 | -0.001 [-0.003, 0.001] | 0.724 / 0.724 |
| Aturan SIGAP v1 (level SIGAP-L × kelas bahaya) | Aturan SIGAP v0.2 | sebulan | 268 | 0.056 [0.030, 0.083] | 0.565 / 0.509 |
| Aturan SIGAP v1 (level SIGAP-L × kelas bahaya) | Aturan SIGAP v0.2 | bulan lain | 256 | 0.059 [0.029, 0.094] | 0.566 / 0.508 |
| Aturan SIGAP v1 (level SIGAP-L × kelas bahaya) | Aturan SIGAP v0.2 | spasial (provinsi) | 256 | 0.056 [0.030, 0.087] | 0.563 / 0.507 |

### POD dan POFD pada ambang yang ditetapkan sebelumnya — ifs

| Skor | Ambang | Rujukan | POD | POFD | TSS |
|---|---|---|---|---|---|
| SIGAP-L (level pemicu) | ≥ 1 | sebulan | 0.32 | 0.14 | 0.19 |
| SIGAP-L (level pemicu) | ≥ 2 | sebulan | 0.13 | 0.03 | 0.10 |
| SIGAP-L (level pemicu) | ≥ 3 | sebulan | 0.02 | 0.00 | 0.02 |
| SIGAP-L (level pemicu) | ≥ 1 | bulan lain | 0.33 | 0.12 | 0.21 |
| SIGAP-L (level pemicu) | ≥ 2 | bulan lain | 0.13 | 0.04 | 0.09 |
| SIGAP-L (level pemicu) | ≥ 3 | bulan lain | 0.01 | 0.01 | 0.01 |
| Aturan SIGAP v1 (level SIGAP-L × kelas bahaya) | ≥ 1 | sebulan | 0.22 | 0.08 | 0.13 |
| Aturan SIGAP v1 (level SIGAP-L × kelas bahaya) | ≥ 2 | sebulan | 0.03 | 0.01 | 0.02 |
| Aturan SIGAP v1 (level SIGAP-L × kelas bahaya) | ≥ 1 | bulan lain | 0.22 | 0.09 | 0.13 |
| Aturan SIGAP v1 (level SIGAP-L × kelas bahaya) | ≥ 2 | bulan lain | 0.02 | 0.01 | 0.01 |
| Aturan SIGAP v0.2 | ≥ 1 | sebulan | 0.03 | 0.01 | 0.02 |
| Aturan SIGAP v0.2 | ≥ 2 | sebulan | 0.00 | 0.00 | 0.00 |
| Aturan SIGAP v0.2 | ≥ 1 | bulan lain | 0.03 | 0.02 | 0.02 |
| Aturan SIGAP v0.2 | ≥ 2 | bulan lain | 0.00 | 0.00 | -0.00 |
| Peringatan hujan BMKG (CEWS) | ≥ 1 | sebulan | 0.30 | 0.29 | 0.00 |
| Peringatan hujan BMKG (CEWS) | ≥ 2 | sebulan | 0.16 | 0.13 | 0.03 |
| Peringatan hujan BMKG (CEWS) | ≥ 1 | bulan lain | 0.33 | 0.19 | 0.14 |
| Peringatan hujan BMKG (CEWS) | ≥ 2 | bulan lain | 0.19 | 0.07 | 0.12 |
| Potensi bulanan PVMBG | ≥ 2 | sebulan | 0.79 | 0.79 | -0.01 |
| Potensi bulanan PVMBG | ≥ 3 | sebulan | 0.40 | 0.39 | 0.00 |
| Potensi bulanan PVMBG | ≥ 2 | bulan lain | 0.79 | 0.73 | 0.05 |
| Potensi bulanan PVMBG | ≥ 3 | bulan lain | 0.40 | 0.33 | 0.07 |
| Ambang operasional BILEWS (0/1/2) | ≥ 1 | sebulan | 0.21 | 0.11 | 0.10 |
| Ambang operasional BILEWS (0/1/2) | ≥ 2 | sebulan | 0.12 | 0.03 | 0.10 |
| Ambang operasional BILEWS (0/1/2) | ≥ 1 | bulan lain | 0.21 | 0.08 | 0.12 |
| Ambang operasional BILEWS (0/1/2) | ≥ 2 | bulan lain | 0.12 | 0.03 | 0.09 |

## AUC berpasangan per skor — NASA POWER: hujan GPM IMERG 0,1° dan kebasahan zona akar MERRA-2

Model: kandidat A (l0, l12); hujan saja A, dengan kelembapan tanah C. Kasus berpresisi tanggal harian.

| Skor | sebulan | bulan lain | semua rujukan waktu | spasial (provinsi) | spasial (kab/kota) |
|---|---|---|---|---|---|
| SIGAP-L (model beku) | 0.745 [0.674, 0.809] (n=294) | 0.792 [0.737, 0.839] (n=280) | 0.769 [0.707, 0.825] (n=294) | 0.683 [0.624, 0.733] (n=280) | 0.556 [0.509, 0.603] (n=280) |
| Model hujan saja terbaik | 0.745 [0.674, 0.809] (n=294) | 0.792 [0.737, 0.839] (n=280) | 0.769 [0.707, 0.825] (n=294) | 0.683 [0.624, 0.733] (n=280) | 0.556 [0.509, 0.603] (n=280) |
| Model dengan kelembapan tanah terbaik | 0.745 [0.675, 0.810] (n=294) | 0.790 [0.734, 0.838] (n=280) | 0.769 [0.708, 0.825] (n=294) | 0.679 [0.621, 0.730] (n=280) | 0.552 [0.503, 0.600] (n=280) |
| Hujan 1 hari | 0.715 [0.640, 0.780] (n=294) | 0.754 [0.694, 0.803] (n=280) | 0.737 [0.675, 0.793] (n=294) | 0.636 [0.593, 0.682] (n=280) | 0.543 [0.493, 0.595] (n=280) |
| Hujan anteseden efektif 3 hari (BILEWS) | 0.736 [0.663, 0.800] (n=294) | 0.790 [0.733, 0.838] (n=280) | 0.766 [0.706, 0.823] (n=294) | 0.679 [0.617, 0.734] (n=280) | 0.559 [0.506, 0.610] (n=280) |
| Ambang operasional BILEWS (0/1/2) | 0.683 [0.616, 0.744] (n=294) | 0.689 [0.626, 0.746] (n=280) | 0.684 [0.622, 0.743] (n=294) | 0.599 [0.560, 0.636] (n=280) | 0.506 [0.473, 0.541] (n=280) |
| Aturan SIGAP v0.2 | 0.557 [0.514, 0.608] (n=268) | 0.554 [0.510, 0.608] (n=256) | 0.555 [0.512, 0.606] (n=268) | 0.544 [0.504, 0.591] (n=256) | 0.519 [0.484, 0.554] (n=256) |
| Aturan SIGAP v1 (level SIGAP-L × kelas bahaya) | 0.647 [0.587, 0.706] (n=268) | 0.664 [0.605, 0.719] (n=256) | 0.655 [0.597, 0.712] (n=268) | 0.629 [0.577, 0.677] (n=256) | 0.559 [0.522, 0.597] (n=256) |
| Potensi bulanan PVMBG | 0.500 [0.500, 0.500] (n=280) | 0.562 [0.519, 0.604] (n=280) | 0.541 [0.514, 0.566] (n=280) | 0.636 [0.595, 0.673] (n=280) | 0.573 [0.535, 0.606] (n=280) |
| ZKGT (dalam layer bulanan) | 0.500 [0.500, 0.500] (n=280) | 0.501 [0.487, 0.514] (n=280) | 0.501 [0.493, 0.509] (n=280) | 0.660 [0.620, 0.695] (n=280) | 0.592 [0.552, 0.629] (n=280) |
| Peringatan hujan BMKG (CEWS) | 0.525 [0.488, 0.560] (n=219) | 0.575 [0.495, 0.667] (n=211) | 0.558 [0.503, 0.620] (n=225) | – | – |

Rujukan sebulan berada pada bulan kejadian di lokasi yang sama, jadi skor PVMBG-nya sama dengan kasusnya dan AUC-nya 0,5 menurut rancangan.

### Keempat kandidat pada data uji — imerg (pelengkap; tidak dipakai untuk memilih)

| Kandidat | sebulan | bulan lain | semua rujukan waktu |
|---|---|---|---|
| kandidat A | 0.745 [0.674, 0.809] | 0.792 [0.737, 0.839] | 0.769 [0.707, 0.825] |
| kandidat B | 0.741 [0.670, 0.806] | 0.786 [0.728, 0.833] | 0.764 [0.701, 0.820] |
| kandidat C | 0.745 [0.675, 0.810] | 0.790 [0.734, 0.838] | 0.769 [0.708, 0.825] |
| kandidat D | 0.743 [0.672, 0.807] | 0.785 [0.727, 0.833] | 0.764 [0.700, 0.820] |

### Selisih AUC pada kasus dan rujukan yang sama — imerg

| Skor | dikurangi | Rujukan | n kasus | Selisih [CI 95%] | AUC keduanya |
|---|---|---|---|---|---|
| SIGAP-L (model beku) | Peringatan hujan BMKG (CEWS) | sebulan | 219 | 0.198 [0.115, 0.269] | 0.723 / 0.525 |
| SIGAP-L (model beku) | Peringatan hujan BMKG (CEWS) | bulan lain | 211 | 0.201 [0.127, 0.278] | 0.776 / 0.575 |
| SIGAP-L (model beku) | Ambang operasional BILEWS (0/1/2) | sebulan | 294 | 0.062 [0.024, 0.102] | 0.745 / 0.683 |
| SIGAP-L (model beku) | Ambang operasional BILEWS (0/1/2) | bulan lain | 280 | 0.103 [0.065, 0.141] | 0.792 / 0.689 |
| SIGAP-L (model beku) | Ambang operasional BILEWS (0/1/2) | spasial (provinsi) | 280 | 0.084 [0.039, 0.124] | 0.683 / 0.599 |
| SIGAP-L (model beku) | Hujan 1 hari | sebulan | 294 | 0.030 [0.003, 0.060] | 0.745 / 0.715 |
| SIGAP-L (model beku) | Hujan 1 hari | bulan lain | 280 | 0.038 [0.014, 0.062] | 0.792 / 0.754 |
| SIGAP-L (model beku) | Hujan 1 hari | spasial (provinsi) | 280 | 0.047 [0.001, 0.094] | 0.683 / 0.636 |
| SIGAP-L (model beku) | Hujan anteseden efektif 3 hari (BILEWS) | sebulan | 294 | 0.009 [-0.009, 0.027] | 0.745 / 0.736 |
| SIGAP-L (model beku) | Hujan anteseden efektif 3 hari (BILEWS) | bulan lain | 280 | 0.002 [-0.010, 0.014] | 0.792 / 0.790 |
| SIGAP-L (model beku) | Hujan anteseden efektif 3 hari (BILEWS) | spasial (provinsi) | 280 | 0.004 [-0.014, 0.022] | 0.683 / 0.679 |
| SIGAP-L (model beku) | Aturan SIGAP v0.2 | sebulan | 268 | 0.179 [0.122, 0.236] | 0.736 / 0.557 |
| SIGAP-L (model beku) | Aturan SIGAP v0.2 | bulan lain | 256 | 0.241 [0.194, 0.288] | 0.795 / 0.554 |
| SIGAP-L (model beku) | Aturan SIGAP v0.2 | spasial (provinsi) | 256 | 0.136 [0.087, 0.187] | 0.680 / 0.544 |
| SIGAP-L (model beku) | Potensi bulanan PVMBG | sebulan | 280 | 0.254 [0.183, 0.311] | 0.754 / 0.500 |
| SIGAP-L (model beku) | Potensi bulanan PVMBG | bulan lain | 280 | 0.229 [0.166, 0.283] | 0.792 / 0.562 |
| SIGAP-L (model beku) | Potensi bulanan PVMBG | spasial (provinsi) | 280 | 0.046 [-0.017, 0.104] | 0.683 / 0.636 |
| SIGAP-L (model beku) | ZKGT (dalam layer bulanan) | sebulan | 280 | 0.254 [0.183, 0.311] | 0.754 / 0.500 |
| SIGAP-L (model beku) | ZKGT (dalam layer bulanan) | bulan lain | 280 | 0.291 [0.235, 0.339] | 0.792 / 0.501 |
| SIGAP-L (model beku) | ZKGT (dalam layer bulanan) | spasial (provinsi) | 280 | 0.023 [-0.038, 0.078] | 0.683 / 0.660 |
| Model dengan kelembapan tanah terbaik | Model hujan saja terbaik | sebulan | 294 | 0.001 [-0.004, 0.005] | 0.745 / 0.745 |
| Model dengan kelembapan tanah terbaik | Model hujan saja terbaik | bulan lain | 280 | -0.002 [-0.006, 0.002] | 0.790 / 0.792 |
| Aturan SIGAP v1 (level SIGAP-L × kelas bahaya) | Aturan SIGAP v0.2 | sebulan | 268 | 0.090 [0.053, 0.131] | 0.647 / 0.557 |
| Aturan SIGAP v1 (level SIGAP-L × kelas bahaya) | Aturan SIGAP v0.2 | bulan lain | 256 | 0.110 [0.073, 0.150] | 0.664 / 0.554 |
| Aturan SIGAP v1 (level SIGAP-L × kelas bahaya) | Aturan SIGAP v0.2 | spasial (provinsi) | 256 | 0.085 [0.052, 0.123] | 0.629 / 0.544 |

### POD dan POFD pada ambang yang ditetapkan sebelumnya — imerg

| Skor | Ambang | Rujukan | POD | POFD | TSS |
|---|---|---|---|---|---|
| SIGAP-L (level pemicu) | ≥ 1 | sebulan | 0.55 | 0.12 | 0.42 |
| SIGAP-L (level pemicu) | ≥ 2 | sebulan | 0.30 | 0.03 | 0.27 |
| SIGAP-L (level pemicu) | ≥ 3 | sebulan | 0.08 | 0.00 | 0.08 |
| SIGAP-L (level pemicu) | ≥ 1 | bulan lain | 0.56 | 0.11 | 0.45 |
| SIGAP-L (level pemicu) | ≥ 2 | bulan lain | 0.31 | 0.03 | 0.28 |
| SIGAP-L (level pemicu) | ≥ 3 | bulan lain | 0.09 | 0.01 | 0.08 |
| Aturan SIGAP v1 (level SIGAP-L × kelas bahaya) | ≥ 1 | sebulan | 0.38 | 0.08 | 0.30 |
| Aturan SIGAP v1 (level SIGAP-L × kelas bahaya) | ≥ 2 | sebulan | 0.10 | 0.01 | 0.09 |
| Aturan SIGAP v1 (level SIGAP-L × kelas bahaya) | ≥ 1 | bulan lain | 0.39 | 0.07 | 0.32 |
| Aturan SIGAP v1 (level SIGAP-L × kelas bahaya) | ≥ 2 | bulan lain | 0.10 | 0.01 | 0.09 |
| Aturan SIGAP v0.2 | ≥ 1 | sebulan | 0.12 | 0.01 | 0.11 |
| Aturan SIGAP v0.2 | ≥ 2 | sebulan | 0.01 | 0.00 | 0.01 |
| Aturan SIGAP v0.2 | ≥ 1 | bulan lain | 0.12 | 0.02 | 0.11 |
| Aturan SIGAP v0.2 | ≥ 2 | bulan lain | 0.00 | 0.00 | 0.00 |
| Peringatan hujan BMKG (CEWS) | ≥ 1 | sebulan | 0.30 | 0.29 | 0.00 |
| Peringatan hujan BMKG (CEWS) | ≥ 2 | sebulan | 0.16 | 0.13 | 0.03 |
| Peringatan hujan BMKG (CEWS) | ≥ 1 | bulan lain | 0.33 | 0.19 | 0.14 |
| Peringatan hujan BMKG (CEWS) | ≥ 2 | bulan lain | 0.19 | 0.07 | 0.12 |
| Potensi bulanan PVMBG | ≥ 2 | sebulan | 0.79 | 0.79 | -0.01 |
| Potensi bulanan PVMBG | ≥ 3 | sebulan | 0.40 | 0.39 | 0.00 |
| Potensi bulanan PVMBG | ≥ 2 | bulan lain | 0.79 | 0.73 | 0.05 |
| Potensi bulanan PVMBG | ≥ 3 | bulan lain | 0.40 | 0.33 | 0.07 |
| Ambang operasional BILEWS (0/1/2) | ≥ 1 | sebulan | 0.45 | 0.09 | 0.36 |
| Ambang operasional BILEWS (0/1/2) | ≥ 2 | sebulan | 0.20 | 0.02 | 0.18 |
| Ambang operasional BILEWS (0/1/2) | ≥ 1 | bulan lain | 0.46 | 0.09 | 0.37 |
| Ambang operasional BILEWS (0/1/2) | ≥ 2 | bulan lain | 0.21 | 0.03 | 0.18 |

## Sensitivitas (data utama, SIGAP-L)

| Analisis | Rujukan | n kasus | AUC [CI 95%] |
|---|---|---|---|
| semua presisi tanggal | sebulan | 326 | 0.701 [0.649, 0.749] |
| semua presisi tanggal | bulan lain | 310 | 0.730 [0.685, 0.773] |
| tahun 2022 | sebulan | 133 | 0.669 [0.602, 0.732] |
| tahun 2022 | bulan lain | 133 | 0.766 [0.708, 0.818] |
| tahun 2023 | sebulan | 34 | 0.691 [0.581, 0.798] |
| tahun 2023 | bulan lain | 22 | 0.780 [0.644, 0.879] |
| tahun 2024 | sebulan | 126 | 0.772 [0.687, 0.840] |
| tahun 2024 | bulan lain | 124 | 0.668 [0.596, 0.749] |
| tahun 2025 | sebulan | 1 | 0.750 [–, –] |
| tahun 2025 | bulan lain | 1 | 1.000 [–, –] |
| sumber magma-tanggapan | sebulan | 36 | 0.620 [0.528, 0.711] |
| sumber magma-tanggapan | bulan lain | 27 | 0.765 [0.685, 0.846] |
| sumber magma-tanggapan+pvmbg-lapangan | sebulan | 3 | 0.722 [0.500, 1.000] |
| sumber magma-tanggapan+pvmbg-lapangan | bulan lain | 3 | 0.778 [0.500, 1.000] |
| sumber pvmbg-lapangan | sebulan | 255 | 0.729 [0.668, 0.780] |
| sumber pvmbg-lapangan | bulan lain | 250 | 0.719 [0.671, 0.773] |
| Jawa | sebulan | 198 | 0.700 [0.637, 0.754] |
| Jawa | bulan lain | 191 | 0.728 [0.672, 0.784] |
| luar Jawa | sebulan | 96 | 0.747 [0.637, 0.818] |
| luar Jawa | bulan lain | 89 | 0.717 [0.644, 0.819] |
| tipe diketahui | sebulan | 124 | 0.673 [0.594, 0.739] |
| tipe diketahui | bulan lain | 124 | 0.766 [0.699, 0.822] |
| tanpa kasus yang didahului gempa kuat | sebulan | 291 | 0.723 [0.672, 0.768] |
| tanpa kasus yang didahului gempa kuat | bulan lain | 277 | 0.731 [0.684, 0.780] |
| skor tertinggi D-1 sampai D+1 | sebulan | 294 | 0.678 [0.618, 0.727] |
| skor tertinggi D-1 sampai D+1 | bulan lain | 280 | 0.699 [0.649, 0.751] |

## Lead time (rujukan sebulan; kasus sejak Februari 2024)

Hujan hari rujukan dan sehari sebelumnya diganti prakiraan yang terbit 1 atau 2 hari lebih awal; besaran lain dari arsip. Tiap model dinilai pada baris yang prakiraannya lengkap untuk kedua lead.

| Model prakiraan | Analisis | n kasus | AUC atau selisih [CI 95%] |
|---|---|---|---|
| ecmwf_ifs025 | lead 0 (arsip) | 110 | 0.788 [0.689, 0.858] |
| ecmwf_ifs025 | lead 1 hari | 110 | 0.769 [0.661, 0.847] |
| ecmwf_ifs025 | lead 2 hari | 110 | 0.803 [0.700, 0.878] |
| ecmwf_ifs025 | lead 1 hari − lead 0 | 110 | -0.019 [-0.079, 0.032] |
| ecmwf_ifs025 | lead 2 hari − lead 0 | 110 | 0.015 [-0.026, 0.053] |
| gfs_seamless | lead 0 (arsip) | 112 | 0.791 [0.702, 0.861] |
| gfs_seamless | lead 1 hari | 112 | 0.714 [0.595, 0.800] |
| gfs_seamless | lead 2 hari | 112 | 0.756 [0.623, 0.854] |
| gfs_seamless | lead 1 hari − lead 0 | 112 | -0.077 [-0.153, -0.008] |
| gfs_seamless | lead 2 hari − lead 0 | 112 | -0.035 [-0.140, 0.054] |
| jma_seamless | lead 0 (arsip) | 112 | 0.791 [0.702, 0.861] |
| jma_seamless | lead 1 hari | 112 | 0.734 [0.601, 0.845] |
| jma_seamless | lead 2 hari | 112 | 0.728 [0.588, 0.835] |
| jma_seamless | lead 1 hari − lead 0 | 112 | -0.057 [-0.184, 0.049] |
| jma_seamless | lead 2 hari − lead 0 | 112 | -0.062 [-0.169, 0.024] |

Catatan: label "terdukung" mengikuti syarat di PROTOKOL_LONGSOR.md bagian 7 dan hanya berlaku untuk data utama. Analisis dengan IMERG memeriksa apakah hasilnya bertahan dengan sumber hujan lain; itu bukan uji tersendiri.
