# Hasil RQ-L4 — indikasi longsor pada prakiraan yang terekam, bagian A (2026-10-03 s.d. 2026-11-30)

Dihitung 2026-12-06 20:07 UTC. Protokol `research/PROTOKOL_LONGSOR_PROSPEKTIF.md` commit `03f8b25b7` (2026-12-07T03:03:54+07:00); daftar kejadian `results/rq_l4_kejadian.csv` commit `03f8b25b7`. Arsip perekam (branch `arsip-data`) commit `5b0aef106` (2026-12-06T18:45:44Z).

**Kejadian.** 9982 judul berita longsor terarsip; 3111 berlabel kejadian di Indonesia, 2133 lolos saringan (tanpa kata imbauan, berita lanjutan, dan longsoran galian). Dari 525 sel satuan wilayah × tanggal terbit, 228 diberitakan sekurangnya 2 penerbit berbeda; itu membentuk **109 episode** yang berawal di periode ini, di 64 satuan wilayah, pada 46 tanggal berbeda. 101 episode punya sekurangnya satu jendela rujukan yang bersih dari berita.

**Prakiraan.** 133 siklus ECMWF IFS 00Z dan 12Z terarsip; level longsor yang dihitung ulang dari hujan terarsip sama dengan level yang waktu itu ditampilkan di 273448 dari 273448 sel kab/kota × hari. Siklus yang tidak ada: tidak ada. Selama periode ini aplikasi menjalankan aturan v0.2 (133 siklus); skor pemicu dan level v1.0 dihitung ulang dari hujan yang sama.

**Cara baca.** Jendela kasus = tanggal terbit berita pertama dan sehari sebelumnya. Jendela rujukan = hari yang sama dalam pekan, bulan yang sama, kab/kota yang sama, tanpa berita longsor. Terbitan utama = siklus 00Z yang tersedia sekitar 13.40 WIB sehari sebelum jendela mulai (`00Z+1`). AUC berpasangan 0,5 = tidak membedakan. Selang 95% dari bootstrap klaster 2000 kali; klaster = semua kasus bertanggal awal sama.

## Hipotesis yang ditetapkan sebelumnya

| Hipotesis | Ukuran | n kasus (klaster) | Klaster tanggal | Klaster provinsi × bulan | Syarat (di kedua cara) | Putusan |
|---|---|---|---|---|---|---|
| H4a | AUC pemicu SIGAP-L | 101 (45) | 0.721 [0.620, 0.802] | 0.721 [0.651, 0.798] | batas bawah > 0,5 | terdukung |
| H4b | AUC level v1.0 − AUC level v0.2 (0.634 − 0.533) | 101 (45) | 0.101 [0.036, 0.158] | 0.101 [0.054, 0.148] | batas bawah > 0 | terdukung |

## AUC berpasangan per skor (terbitan utama)

| Skor | AUC [selang 95%] | n kasus (klaster) |
|---|---|---|
| Pemicu SIGAP-L (skor) | 0.721 [0.620, 0.802] | 101 (45) |
| Hujan 1 hari (prakiraan) | 0.659 [0.566, 0.744] | 101 (45) |
| Level aturan v1.0 | 0.634 [0.562, 0.696] | 101 (45) |
| Level aturan v0.2 | 0.533 [0.498, 0.572] | 101 (45) |
| Peringatan hujan BMKG (CEWS) | 0.472 [0.417, 0.523] | 74 (35) |

Level 0–3 hanya punya empat nilai, jadi banyak pasangan seri (dihitung setengah) dan AUC-nya lebih dekat ke 0,5 daripada skor kontinu. CEWS berlaku per dasarian; baris pada dasarian tanpa produk terarsip tidak ikut.

### Selisih AUC pada kasus yang sama

| Skor − pembanding | Selisih [selang 95%] | n kasus (klaster) |
|---|---|---|
| Pemicu SIGAP-L (skor) − Hujan 1 hari (prakiraan) (0.721 − 0.659) | 0.062 [0.006, 0.116] | 101 (45) |
| Level aturan v1.0 − Level aturan v0.2 (0.634 − 0.533) | 0.101 [0.036, 0.158] | 101 (45) |
| Pemicu SIGAP-L (skor) − Peringatan hujan BMKG (CEWS) (0.696 − 0.472) | 0.224 [0.108, 0.316] | 74 (35) |
| Pemicu SIGAP-L (skor) − Level aturan v1.0 (0.721 − 0.634) | 0.087 [0.034, 0.135] | 101 (45) |

## Menurut waktu terbit

Kolom kedua: jarak dari saat siklus tersedia sampai jendela mulai (negatif = jendela sudah berjalan).

| Terbitan | Tersedia sebelum jendela | Pemicu SIGAP-L (skor) | Hujan 1 hari (prakiraan) | Level aturan v1.0 | Level aturan v0.2 | n kasus |
|---|---|---|---|---|---|---|
| 12Z+0 | -1.7 jam | 0.709 [0.620, 0.782] | 0.705 [0.609, 0.788] | 0.639 [0.581, 0.692] | 0.517 [0.480, 0.554] | 101 |
| 00Z+1 (utama) | +10.3 jam | 0.721 [0.620, 0.802] | 0.659 [0.566, 0.744] | 0.634 [0.562, 0.696] | 0.533 [0.498, 0.572] | 101 |
| 12Z+1 | +22.3 jam | 0.678 [0.579, 0.765] | 0.664 [0.565, 0.755] | 0.629 [0.554, 0.700] | 0.507 [0.474, 0.541] | 99 |
| 00Z+2 | +34.3 jam | 0.684 [0.571, 0.781] | 0.645 [0.535, 0.745] | 0.586 [0.506, 0.665] | 0.548 [0.505, 0.593] | 99 |
| 12Z+2 | +46.3 jam | 0.689 [0.583, 0.779] | 0.663 [0.565, 0.748] | 0.633 [0.552, 0.707] | 0.560 [0.517, 0.604] | 99 |

## Seberapa sering indikasinya menyala

Jendela kasus dan rujukan dari terbitan utama; "semua jendela" = semua satuan wilayah pada semua hari di periode ini, ada berita atau tidak.

| Aturan | Ambang | Jendela kasus | Jendela rujukan | Selisih [selang 95%] | Semua jendela | n kasus |
|---|---|---|---|---|---|---|
| Level aturan v1.0 | level >= 1 | 45.5% | 25.8% | 0.197 [0.065, 0.312] | 20.9% (n=28851) | 101 |
| Level aturan v1.0 | level >= 2 | 19.8% | 8.7% | 0.111 [0.026, 0.207] | 6.5% (n=28851) | 101 |
| Level aturan v0.2 | level >= 1 | 11.9% | 5.2% | 0.067 [-0.004, 0.144] | 3.7% (n=28851) | 101 |
| Level aturan v0.2 | level >= 2 | 1.0% | 0.0% | 0.010 [0.000, 0.033] | 0.1% (n=28851) | 101 |

## Sensitivitas (terbitan utama)

| Analisis | Pemicu SIGAP-L (skor) | Level aturan v1.0 | Level aturan v0.2 | n kasus (klaster) |
|---|---|---|---|---|
| penerbit >= 1 | 0.659 [0.580, 0.734] | 0.589 [0.533, 0.639] | 0.529 [0.505, 0.555] | 210 (54) |
| penerbit >= 3 | 0.695 [0.565, 0.796] | 0.636 [0.543, 0.708] | 0.509 [0.471, 0.551] | 71 (35) |
| jeda episode 7 hari | 0.738 [0.641, 0.823] | 0.646 [0.572, 0.710] | 0.528 [0.495, 0.565] | 93 (43) |
| jendela 1 hari | 0.649 [0.537, 0.739] | 0.586 [0.511, 0.648] | 0.529 [0.493, 0.569] | 104 (45) |
| jendela 3 hari | 0.682 [0.574, 0.773] | 0.623 [0.535, 0.701] | 0.565 [0.508, 0.622] | 96 (44) |
| tanpa satuan kabupaten+kota | 0.717 [0.620, 0.802] | 0.631 [0.557, 0.693] | 0.537 [0.502, 0.575] | 89 (42) |
| bulan 2026-10 | 0.787 [0.604, 0.907] | 0.642 [0.508, 0.738] | 0.546 [0.500, 0.606] | 40 (20) |
| bulan 2026-11 | 0.678 [0.571, 0.771] | 0.630 [0.552, 0.705] | 0.525 [0.478, 0.577] | 61 (25) |
| pulau Jawa | 0.779 [0.643, 0.880] | 0.670 [0.562, 0.751] | 0.530 [0.479, 0.582] | 55 (32) |
| pulau Sumatra | 0.687 [0.544, 0.840] | 0.637 [0.512, 0.768] | 0.570 [0.491, 0.670] | 25 (21) |
| pulau Bali dan Nusa Tenggara | 0.625 [0.458, 0.778] | 0.536 [0.467, 0.625] | 0.500 [0.500, 0.500] | 16 (12) |
| bobot sama per tanggal | 0.677 [0.583, 0.763] | – | – | 101 (45) |

## Kendali negatif

Akhir jendela tiap kasus diganti hari acak tanpa berita di bulan dan satuan yang sama, 200 kali: AUC pemicu rata-rata 0.498 (simpangan baku 0.044, rentang 0.389–0.615). Yang diharapkan 0,5: sesuai.

## Audit manual daftar kejadian

Belum diisi. Lembar `results/rq_l4_audit.csv` memuat semua episode dalam urutan acak dengan judul dan tautan beritanya; setelah diisi, jalankan ulang langkah `uji` untuk menambahkan ketepatan daftar kejadian dan analisis pada episode yang lolos audit.

## Batasan

- Tanggal kejadian didekati dari tanggal terbit berita pertama; jendela 2 hari menampung berita yang terbit sehari setelah longsornya, tidak lebih.
- Kab/kota diambil dari judul berita. Salah lokasi dan berita lanjutan yang lolos saringan membuat kasus tertukar dengan hari biasa, jadi mendorong AUC ke arah 0,5.
- Liputan berita tidak merata antarwilayah. Karena itu pembandingnya hari lain di kab/kota yang sama, dan tidak ada perbandingan antarwilayah di sini.
- "Semua jendela" menghitung seberapa sering indikasi menyala, bukan alarm palsu: longsor yang tidak diberitakan tidak terlihat di data ini.
- Aturan v1.0 baru berjalan di aplikasi sejak 7 Des 2026; untuk bagian A levelnya dihitung ulang dari prakiraan hujan yang terekam saat itu.
