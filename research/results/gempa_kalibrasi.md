# Kalibrasi IPE-ID dan ambang aturan (data pengembangan)

Dibuat oleh `12_evaluasi_gempa.py kalibrasi`. Semua angka di sini berasal dari data pengembangan dan **bukan** uji konfirmatori (PROTOKOL_GEMPA.md bagian 5).

| Hal | Nilai |
|---|---|
| Protokol | PROTOKOL_GEMPA.md v1.1 |
| Arsip perekam | commit `3fe2d94f6be9` (2026-12-06T20:45:53Z) |
| Batas himpunan (`--sampai`) | 2026-12-01 |
| Gempa | 204, dari 2026-09-21 05:59 sampai 2026-11-30 22:18 UTC |
| Laporan berkoordinat | 456 |
| Sidik berkas | kejadian `48b870783b25`, laporan `45acb44b4904` |

## IPE-ID

Bentuk terpilih: **dasar**. I = 2,567 + 0,413·M + (-0,970)·log10(R), R jarak hiposenter dalam km.

| Bentuk | c0 | c1 | c2 | c3 | Fisis | Galat mutlak rata-rata, validasi silang per gempa |
|---|---|---|---|---|---|---|
| dasar | 2,567 | 0,413 | -0,970 | 0,00000 | ya | 0,409 |
| anelastik | 2,178 | 0,452 | -0,787 | -0,00119 | ya | 0,407 |

Tebakan konstan untuk G3 (rata-rata intensitas teramati di data ini): 2,67.

## Ambang

Cakupan Tetap-150 pada data pengembangan, yang menjadi sasaran: **82,2%**.

| Aturan | Ambang intensitas | Sasaran tercapai |
|---|---|---|
| IPE pustaka (Allen dkk., 2012) | 1,8 | ya |
| IPE-ID | 2,4 | ya |

## Aturan pada data pengembangan

| Aturan | Cakupan (CI 95%) | Kab/kota per gempa (CI 95%) | Radius median | Gempa beradius nol |
|---|---|---|---|---|
| Tetap-150 | 82,2% (74,0% s.d. 90,4%) | 9,1 (8,3 s.d. 10,1) | 150 km | 0 |
| Rujukan (Firdaus dkk., 2026) | 21,9% (17,2% s.d. 27,5%) | 0,6 (0,5 s.d. 0,7) | 36 km | 20 |
| IPE pustaka (Allen dkk., 2012) | 85,7% (79,0% s.d. 91,3%) | 9,6 (6,3 s.d. 13,9) | 91 km | 6 |
| IPE-ID | 86,4% (79,6% s.d. 92,0%) | 7,9 (5,4 s.d. 11,2) | 91 km | 6 |

## IPE-ID dibanding Tetap-150 pada data pengembangan

Ambang ditetapkan pada data yang sama, jadi angka ini bukan jawaban G1a, G1b, atau G1 gabungan; ketiganya dijawab dari data uji saja.

**Gempa M ≥ 5**

27 gempa, 121 laporan. Cakupan IPE-ID 98,3%, Tetap-150 46,3%; kab/kota per gempa 34,0 dan 4,8.

- Selisih cakupan: 52,1 poin (CI 97,5% 30,7 poin s.d. 68,6 poin).
- Nisbah jumlah kab/kota yang diberi tahu: 7,06 (CI 97,5% 3,08 s.d. 15,52); selisih rata-rata per gempa 29,2 (CI 97,5% 11,3 s.d. 55,8).

**Gempa M < 5**

177 gempa, 335 laporan. Cakupan IPE-ID 82,1%, Tetap-150 95,2%; kab/kota per gempa 3,9 dan 9,8.

- Selisih cakupan: -13,1 poin (CI 97,5% -23,6 poin s.d. -4,9 poin).
- Nisbah jumlah kab/kota yang diberi tahu: 0,40 (CI 97,5% 0,33 s.d. 0,47); selisih rata-rata per gempa -5,9 (CI 97,5% -7,2 s.d. -4,8).

**Semua gempa**

- Selisih cakupan: 4,2 poin (CI 95% -7,2 poin s.d. 14,8 poin; batas bawah satu sisi 95% -5,3 poin).
- Nisbah jumlah kab/kota yang diberi tahu: 0,86 (CI 95% 0,57 s.d. 1,26); selisih rata-rata per gempa -1,3 (CI 95% -4,1 s.d. 2,3).

## Galat intensitas pada data pengembangan

IPE-ID dinilai pada data yang juga dipakai mengalibrasinya, jadi galatnya di sini lebih kecil daripada pada data baru.

| Hubungan | Laporan | Gempa | Bias (CI 95%) | Galat mutlak rata-rata (CI 95%) | RMSE |
|---|---|---|---|---|---|
| Rujukan (Firdaus dkk., 2026) | 456 | 204 | -0,87 (-1,19 s.d. -0,55) | 1,37 (1,13 s.d. 1,62) | 1,88 |
| IPE pustaka (Allen dkk., 2012) | 456 | 204 | 0,04 (-0,11 s.d. 0,19) | 0,66 (0,58 s.d. 0,74) | 0,83 |
| IPE-ID | 456 | 204 | 0,00 (-0,08 s.d. 0,08) | 0,40 (0,36 s.d. 0,44) | 0,51 |
| Tebakan konstan (rata-rata data pengembangan) | 456 | 204 | 0,00 (-0,09 s.d. 0,09) | 0,47 (0,43 s.d. 0,51) | 0,58 |
