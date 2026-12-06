# Pengembangan model SIGAP-L (RQ-L2/L3)

Dihitung 2026-12-06 18:10 UTC. Protokol: `research/PROTOKOL_LONGSOR.md`, commit `3dd741756` (2026-12-07T00:48:41+07:00). Hanya data pengembangan yang dipakai; data uji 2022–2025 belum dibaca oleh skrip ini.

AUC berpasangan dari validasi silang tinggalkan-satu-tahun: model ditaksir tanpa kasus satu tahun, lalu dinilai pada tahun itu. "Sebulan" = rujukan pada bulan kalender yang sama; "bulan lain" = tanggal yang sama pada tiga bulan lain.

## Arsip ECMWF IFS 9 km (Open-Meteo): hujan harian dan kelembapan tanah 0–100 cm (data utama)

1345 kasus, 4545 rujukan sebulan, 4035 rujukan bulan lain; tahun 2017–2021.

| Kandidat | Fitur | AUC semua rujukan [CI 95%] | AUC sebulan | AUC bulan lain | Koefisien (galat baku) |
|---|---|---|---|---|---|
| A | l0, l12 | 0.701 [0.683, 0.721] | 0.667 | 0.738 | l0 +0.461 (0.035), l12 +0.381 (0.037) |
| B | l0, l12, l39, l1032 | 0.696 [0.678, 0.716] | 0.668 | 0.727 | l0 +0.449 (0.035), l12 +0.350 (0.039), l39 +0.082 (0.046), l1032 +0.036 (0.056) |
| C | l0, l12, sm | 0.697 [0.679, 0.717] | 0.669 | 0.728 | l0 +0.461 (0.035), l12 +0.379 (0.038), sm +0.012 (0.063) |
| D | l0, l12, l39, l1032, sm | 0.693 [0.675, 0.713] | 0.668 | 0.721 | l0 +0.449 (0.035), l12 +0.352 (0.039), l39 +0.124 (0.051), l1032 +0.109 (0.068), sm -0.175 (0.091) |

Terpilih sebagai SIGAP-L: **A**. Terbaik hujan saja: A; terbaik dengan kelembapan tanah: C (aturan hemat: kandidat berfitur paling sedikit yang AUC-nya tidak lebih dari 0.005 di bawah yang terbaik).
Ambang level (kuantil skor pada rujukan bulan lain): 90.0% → 2.692, 97.0% → 3.045, 99.5% → 3.467.
Pemeriksaan alur: batas bawah CI AUC bulan lain kandidat A = 0.719 (lulus).

## NASA POWER: hujan GPM IMERG 0,1° dan kebasahan zona akar MERRA-2 (pembanding)

1345 kasus, 4547 rujukan sebulan, 4035 rujukan bulan lain; tahun 2017–2021.

| Kandidat | Fitur | AUC semua rujukan [CI 95%] | AUC sebulan | AUC bulan lain | Koefisien (galat baku) |
|---|---|---|---|---|---|
| A | l0, l12 | 0.729 [0.710, 0.748] | 0.705 | 0.756 | l0 +0.406 (0.028), l12 +0.397 (0.029) |
| B | l0, l12, l39, l1032 | 0.725 [0.705, 0.744] | 0.708 | 0.745 | l0 +0.414 (0.028), l12 +0.411 (0.030), l39 -0.029 (0.033), l1032 -0.036 (0.041) |
| C | l0, l12, sm | 0.721 [0.701, 0.740] | 0.703 | 0.740 | l0 +0.409 (0.028), l12 +0.401 (0.029), sm -0.024 (0.033) |
| D | l0, l12, l39, l1032, sm | 0.720 [0.700, 0.739] | 0.706 | 0.737 | l0 +0.414 (0.028), l12 +0.411 (0.030), l39 -0.031 (0.033), l1032 -0.044 (0.050), sm +0.013 (0.043) |

Terpilih sebagai SIGAP-L: **A**. Terbaik hujan saja: A; terbaik dengan kelembapan tanah: C (aturan hemat: kandidat berfitur paling sedikit yang AUC-nya tidak lebih dari 0.005 di bawah yang terbaik).
Ambang level (kuantil skor pada rujukan bulan lain): 90.0% → 2.538, 97.0% → 2.875, 99.5% → 3.200.
Pemeriksaan alur: batas bawah CI AUC bulan lain kandidat A = 0.736 (lulus).

Sidik model beku: `e66aed1f6163b25d170d1715bc4a896d4eecbff7ff0b0c164dda4b73a227162e`.
