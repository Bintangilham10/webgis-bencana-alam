# Hubungan intensitas pada laporan USGS (DYFI)

Dibuat oleh `12_evaluasi_gempa.py dyfi` sesudah `gempa_model.json` dibekukan (PROTOKOL_GEMPA.md bagian 7). Data DYFI tidak dipakai untuk kalibrasi.

Galat dihitung pada 1342 kotak dari 284 gempa: sedikitnya 3 respons, tidak ditandai meragukan, jarak episenter paling jauh 1000 km.

## Galat intensitas

| Hubungan | Laporan | Gempa | Bias (CI 95%) | Galat mutlak rata-rata (CI 95%) | RMSE |
|---|---|---|---|---|---|
| Rujukan (Firdaus dkk., 2026) | 1342 | 284 | -2,87 (-3,32 s.d. -2,46) | 2,98 (2,59 s.d. 3,42) | 4,11 |
| IPE pustaka (Allen dkk., 2012) | 1342 | 284 | -0,06 (-0,17 s.d. 0,05) | 0,68 (0,62 s.d. 0,73) | 0,88 |
| IPE-ID | 1342 | 284 | -0,88 (-1,08 s.d. -0,71) | 1,01 (0,86 s.d. 1,19) | 1,39 |
| Tebakan konstan (rata-rata data pengembangan) | 1342 | 284 | -1,15 (-1,42 s.d. -0,93) | 1,27 (1,06 s.d. 1,52) | 1,77 |
| IPE-ID, magnitudo USGS + 0,3 | 1342 | 284 | -0,75 (-0,95 s.d. -0,59) | 0,93 (0,79 s.d. 1,11) | 1,31 |
| IPE-ID, magnitudo USGS + 0,5 | 1342 | 284 | -0,67 (-0,87 s.d. -0,51) | 0,89 (0,75 s.d. 1,06) | 1,27 |

## Per kelas magnitudo

**Rujukan (Firdaus dkk., 2026)**

| Kelas | Laporan | Gempa | Bias (CI 95%) | Galat mutlak rata-rata (CI 95%) | RMSE |
|---|---|---|---|---|---|
| 5–5,9 | 514 | 163 | -1,96 (-2,34 s.d. -1,62) | 2,13 (1,84 s.d. 2,47) | 3,04 |
| 6–6,9 | 626 | 98 | -2,88 (-3,57 s.d. -2,32) | 2,98 (2,45 s.d. 3,63) | 4,08 |
| ≥ 7 | 202 | 23 | -5,13 (-6,92 s.d. -3,61) | 5,13 (3,62 s.d. 6,92) | 6,09 |

**IPE pustaka (Allen dkk., 2012)**

| Kelas | Laporan | Gempa | Bias (CI 95%) | Galat mutlak rata-rata (CI 95%) | RMSE |
|---|---|---|---|---|---|
| 5–5,9 | 514 | 163 | -0,25 (-0,38 s.d. -0,11) | 0,69 (0,62 s.d. 0,76) | 0,90 |
| 6–6,9 | 626 | 98 | 0,10 (-0,09 s.d. 0,27) | 0,68 (0,59 s.d. 0,77) | 0,87 |
| ≥ 7 | 202 | 23 | -0,07 (-0,22 s.d. 0,16) | 0,64 (0,51 s.d. 0,78) | 0,84 |

**IPE-ID**

| Kelas | Laporan | Gempa | Bias (CI 95%) | Galat mutlak rata-rata (CI 95%) | RMSE |
|---|---|---|---|---|---|
| 5–5,9 | 514 | 163 | -0,60 (-0,70 s.d. -0,50) | 0,75 (0,67 s.d. 0,84) | 1,01 |
| 6–6,9 | 626 | 98 | -0,89 (-1,10 s.d. -0,68) | 1,03 (0,85 s.d. 1,21) | 1,36 |
| ≥ 7 | 202 | 23 | -1,55 (-2,18 s.d. -0,89) | 1,62 (1,00 s.d. 2,23) | 2,11 |

**Tebakan konstan (rata-rata data pengembangan)**

| Kelas | Laporan | Gempa | Bias (CI 95%) | Galat mutlak rata-rata (CI 95%) | RMSE |
|---|---|---|---|---|---|
| 5–5,9 | 514 | 163 | -0,70 (-0,81 s.d. -0,58) | 0,86 (0,76 s.d. 0,96) | 1,17 |
| 6–6,9 | 626 | 98 | -1,23 (-1,51 s.d. -0,96) | 1,33 (1,09 s.d. 1,59) | 1,77 |
| ≥ 7 | 202 | 23 | -2,07 (-2,94 s.d. -1,17) | 2,11 (1,24 s.d. 2,97) | 2,75 |

**IPE-ID, magnitudo USGS + 0,3**

| Kelas | Laporan | Gempa | Bias (CI 95%) | Galat mutlak rata-rata (CI 95%) | RMSE |
|---|---|---|---|---|---|
| 5–5,9 | 514 | 163 | -0,48 (-0,57 s.d. -0,38) | 0,69 (0,61 s.d. 0,77) | 0,95 |
| 6–6,9 | 626 | 98 | -0,77 (-0,98 s.d. -0,56) | 0,95 (0,78 s.d. 1,12) | 1,29 |
| ≥ 7 | 202 | 23 | -1,42 (-2,06 s.d. -0,76) | 1,52 (0,91 s.d. 2,12) | 2,02 |

**IPE-ID, magnitudo USGS + 0,5**

| Kelas | Laporan | Gempa | Bias (CI 95%) | Galat mutlak rata-rata (CI 95%) | RMSE |
|---|---|---|---|---|---|
| 5–5,9 | 514 | 163 | -0,39 (-0,49 s.d. -0,30) | 0,65 (0,58 s.d. 0,73) | 0,91 |
| 6–6,9 | 626 | 98 | -0,69 (-0,90 s.d. -0,48) | 0,90 (0,74 s.d. 1,07) | 1,24 |
| ≥ 7 | 202 | 23 | -1,34 (-1,97 s.d. -0,68) | 1,46 (0,86 s.d. 2,05) | 1,96 |

## Per pita jarak episenter

**Rujukan (Firdaus dkk., 2026)**

| Kelas | Laporan | Gempa | Bias (CI 95%) | Galat mutlak rata-rata (CI 95%) | RMSE |
|---|---|---|---|---|---|
| 0–50 km | 131 | 60 | -0,73 (-1,09 s.d. -0,33) | 1,26 (1,03 s.d. 1,49) | 1,52 |
| 50–100 km | 281 | 93 | -0,89 (-1,13 s.d. -0,66) | 1,12 (0,94 s.d. 1,30) | 1,38 |
| 100–200 km | 443 | 139 | -1,61 (-1,86 s.d. -1,38) | 1,65 (1,45 s.d. 1,88) | 1,97 |
| 200–500 km | 353 | 110 | -4,51 (-5,23 s.d. -3,88) | 4,51 (3,88 s.d. 5,23) | 5,06 |
| 500–1000 km | 134 | 55 | -8,92 (-9,35 s.d. -8,44) | 8,92 (8,44 s.d. 9,35) | 9,09 |

**IPE pustaka (Allen dkk., 2012)**

| Kelas | Laporan | Gempa | Bias (CI 95%) | Galat mutlak rata-rata (CI 95%) | RMSE |
|---|---|---|---|---|---|
| 0–50 km | 131 | 60 | -0,29 (-0,58 s.d. 0,01) | 0,95 (0,80 s.d. 1,13) | 1,21 |
| 50–100 km | 281 | 93 | -0,11 (-0,27 s.d. 0,06) | 0,69 (0,61 s.d. 0,78) | 0,86 |
| 100–200 km | 443 | 139 | 0,14 (-0,04 s.d. 0,33) | 0,64 (0,54 s.d. 0,76) | 0,82 |
| 200–500 km | 353 | 110 | -0,07 (-0,26 s.d. 0,10) | 0,65 (0,57 s.d. 0,75) | 0,85 |
| 500–1000 km | 134 | 55 | -0,35 (-0,53 s.d. -0,19) | 0,58 (0,48 s.d. 0,70) | 0,78 |

**IPE-ID**

| Kelas | Laporan | Gempa | Bias (CI 95%) | Galat mutlak rata-rata (CI 95%) | RMSE |
|---|---|---|---|---|---|
| 0–50 km | 131 | 60 | -1,94 (-2,44 s.d. -1,49) | 2,01 (1,57 s.d. 2,50) | 2,51 |
| 50–100 km | 281 | 93 | -1,27 (-1,60 s.d. -0,98) | 1,35 (1,08 s.d. 1,66) | 1,74 |
| 100–200 km | 443 | 139 | -0,75 (-0,97 s.d. -0,57) | 0,90 (0,74 s.d. 1,09) | 1,15 |
| 200–500 km | 353 | 110 | -0,47 (-0,60 s.d. -0,34) | 0,66 (0,58 s.d. 0,76) | 0,85 |
| 500–1000 km | 134 | 55 | -0,51 (-0,67 s.d. -0,34) | 0,60 (0,46 s.d. 0,74) | 0,74 |

**Tebakan konstan (rata-rata data pengembangan)**

| Kelas | Laporan | Gempa | Bias (CI 95%) | Galat mutlak rata-rata (CI 95%) | RMSE |
|---|---|---|---|---|---|
| 0–50 km | 131 | 60 | -2,62 (-3,25 s.d. -2,06) | 2,64 (2,07 s.d. 3,26) | 3,23 |
| 50–100 km | 281 | 93 | -1,72 (-2,15 s.d. -1,35) | 1,76 (1,40 s.d. 2,18) | 2,26 |
| 100–200 km | 443 | 139 | -1,06 (-1,32 s.d. -0,83) | 1,17 (0,96 s.d. 1,42) | 1,48 |
| 200–500 km | 353 | 110 | -0,54 (-0,71 s.d. -0,36) | 0,75 (0,62 s.d. 0,88) | 0,98 |
| 500–1000 km | 134 | 55 | -0,44 (-0,68 s.d. -0,21) | 0,60 (0,41 s.d. 0,79) | 0,77 |

**IPE-ID, magnitudo USGS + 0,3**

| Kelas | Laporan | Gempa | Bias (CI 95%) | Galat mutlak rata-rata (CI 95%) | RMSE |
|---|---|---|---|---|---|
| 0–50 km | 131 | 60 | -1,82 (-2,31 s.d. -1,37) | 1,91 (1,48 s.d. 2,40) | 2,41 |
| 50–100 km | 281 | 93 | -1,14 (-1,47 s.d. -0,86) | 1,26 (0,99 s.d. 1,57) | 1,65 |
| 100–200 km | 443 | 139 | -0,63 (-0,84 s.d. -0,44) | 0,83 (0,68 s.d. 1,01) | 1,07 |
| 200–500 km | 353 | 110 | -0,35 (-0,48 s.d. -0,22) | 0,60 (0,53 s.d. 0,69) | 0,79 |
| 500–1000 km | 134 | 55 | -0,38 (-0,55 s.d. -0,22) | 0,52 (0,40 s.d. 0,65) | 0,66 |

**IPE-ID, magnitudo USGS + 0,5**

| Kelas | Laporan | Gempa | Bias (CI 95%) | Galat mutlak rata-rata (CI 95%) | RMSE |
|---|---|---|---|---|---|
| 0–50 km | 131 | 60 | -1,73 (-2,23 s.d. -1,29) | 1,85 (1,42 s.d. 2,33) | 2,35 |
| 50–100 km | 281 | 93 | -1,06 (-1,39 s.d. -0,77) | 1,20 (0,94 s.d. 1,51) | 1,60 |
| 100–200 km | 443 | 139 | -0,55 (-0,76 s.d. -0,36) | 0,79 (0,65 s.d. 0,96) | 1,03 |
| 200–500 km | 353 | 110 | -0,27 (-0,40 s.d. -0,14) | 0,57 (0,50 s.d. 0,65) | 0,76 |
| 500–1000 km | 134 | 55 | -0,30 (-0,47 s.d. -0,14) | 0,48 (0,36 s.d. 0,60) | 0,61 |

## Kotak yang merasakan dan tidak merasakan di dalam zona

Semua kotak dalam 1000 km, berapa pun jumlah responsnya; "merasakan" berarti CDI ≥ 2. Aturan rujukan tidak dihitung di sini karena memerlukan intensitas tertinggi laporan BMKG.

| Aturan | Kotak merasakan | di dalam zona (CI 95%) | Kotak tidak merasakan | ikut di dalam zona (CI 95%) | Kab/kota per gempa |
|---|---|---|---|---|---|
| Tetap-150 | 5552 | 44,1% (39,5% s.d. 49,0%) | 188 | 14,4% (9,1% s.d. 20,1%) | 7,3 |
| IPE pustaka (Allen dkk., 2012) | 5552 | 95,1% (93,3% s.d. 96,6%) | 188 | 78,7% (70,6% s.d. 85,6%) | 88,3 |
| IPE-ID | 5552 | 93,1% (90,9% s.d. 94,9%) | 188 | 72,3% (63,7% s.d. 79,9%) | 67,4 |
| IPE-ID, magnitudo USGS + 0,3 | 5552 | 96,4% (94,8% s.d. 97,6%) | 188 | 84,0% (77,4% s.d. 89,6%) | 97,2 |
| IPE-ID, magnitudo USGS + 0,5 | 5552 | 98,1% (97,1% s.d. 98,9%) | 188 | 91,0% (85,8% s.d. 95,2%) | 120,2 |

Ambang: IPE pustaka (Allen dkk., 2012) 1,8, IPE-ID 2,4.
