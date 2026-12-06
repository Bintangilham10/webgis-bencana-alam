# Protokol Analisis RQ-L2 dan RQ-L3 — Model pemicu longsor harian SIGAP-L

**Versi 1.1, 7 Desember 2026.** Versi 1.1 ditulis setelah model dibekukan dan sebelum uji dijalankan; yang berubah hanya cara menjalankan uji (bagian 13), dan alasannya ada di bagian 14. Versi 1.0 dikunci sebelum model ditaksir dan sebelum hujan di hari kejadian dibandingkan dengan hujan di hari rujukan. Commit git yang memuat file ini menjadi cap waktunya. Skrip `04_model_longsor.py` dan `05_uji_longsor.py` menolak berjalan sebelum file ini dikomit tanpa perubahan dan commit itu ada di `origin/main`. Perubahan setelah hasil terlihat hanya boleh dibuat sebagai versi baru, disertai alasan dan catatan apa yang berubah.

Protokol ini melanjutkan [`PROTOKOL.md`](PROTOKOL.md) (RQ-L1). Definisi kejadian, inventaris, presisi tanggal, dan cara menghitung AUC berpasangan di sana tetap berlaku kecuali disebut lain di sini. Apa saja yang sudah diketahui ketika protokol ini ditulis ada di bagian 12.

## 1. Pertanyaan

RQ-L1 menunjukkan bahwa dua produk resmi lemah dalam soal "kapan": di lokasi yang sama, prakiraan bulanan PVMBG membedakan bulan kejadian dari bulan lain dengan AUC 0,565, dan peringatan hujan dasarian BMKG (CEWS) dengan AUC 0,571. Keduanya terbit sebulan atau sepuluh hari sekali. SIGAP-L adalah indikasi harian yang dihitung dari hujan beberapa hari terakhir dan kelembapan tanah sebelumnya.

- **RQ-L2.** Apakah kelembapan tanah sebelum hujan pemicu menambah kemampuan membedakan hari kejadian longsor dari hari lain, di atas hujan saja?
- **RQ-L3.** Apakah SIGAP-L, yang dibangun dari kejadian 2017–2021 dan dibekukan, lebih baik membedakan kapan longsor terjadi pada kejadian 2022–2025 daripada kedua produk resmi, dan apakah kemampuan itu bertahan bila hujannya diganti prakiraan 1 dan 2 hari sebelumnya?

## 2. Data

| Komponen | Sumber | Cara akses |
|---|---|---|
| Kejadian longsor | Inventaris RQ-L1: laporan lapangan PVMBG dan tanggapan gerakan tanah MAGMA (`01_inventaris.py`) | `data/inventaris.parquet` |
| Hujan dan kelembapan tanah, **data utama** | Arsip ECMWF IFS 9 km lewat Open-Meteo (`archive-api`, model `ecmwf_ifs`): `precipitation_sum` dan `soil_moisture_0_to_100cm_mean` per hari lokal (`timezone=auto`). Arsip mulai 2 Januari 2017 | `03_cuaca_longsor.py ifs` |
| Hujan dan kebasahan tanah, **data pembanding** | NASA POWER (API harian per titik): `IMERG_PRECTOT` (hujan satelit GPM IMERG 0,1°) dan `GWETROOT` (kebasahan zona akar MERRA-2, 0–1), hari menurut UTC, diambil di titik tengah sel IMERG yang memuat titik | `03_cuaca_longsor.py imerg` |
| Prakiraan hujan untuk uji lead time | Open-Meteo `previous-runs-api`: `precipitation_previous_day1` dan `_day2` per jam untuk ECMWF IFS 0,25° (`ecmwf_ifs025`), NOAA GFS (`gfs_seamless`), dan JMA GSM (`jma_seamless`), dijumlahkan per hari lokal. Tersedia untuk ketiga model sejak awal Februari 2024 | `03_cuaca_longsor.py prakiraan` |
| Produk resmi | Skor potensi bulanan PVMBG, ZKGT, dan level CEWS dari RQ-L1 | `data/sampel_pvmbg.parquet`, arsip perekam `bmkg-cews/` |
| Kelas bahaya tanah longsor | InaRISK BNPB, nilai asli 100 m lewat `getSamples` | `03_cuaca_longsor.py bahaya` |
| Gempa | Katalog USGS ComCat, M ≥ 5, 25 Des 2016–5 Jan 2026, kotak wilayah yang sama dengan `sigap_riset/usgs.py` | `03_cuaca_longsor.py gempa` |

Alasan memilih arsip IFS sebagai data utama: aplikasi SIGAP memakai prakiraan ECMWF IFS dari layanan yang sama, sehingga model yang diuji di sini sama dengan yang nanti berjalan, tanpa pergeseran antara sumber data latih dan sumber data operasional. Arsip itu adalah sambungan prakiraan jangka sangat pendek dari tiap run IFS, bukan pengamatan. IMERG dipakai untuk memeriksa apakah kesimpulan bertahan dengan hujan dari pengamatan satelit, dan karena ambang operasional BILEWS (bagian 9) dibangun dari data GPM.

Tidak dipakai: CHIRPS dan GSMaP (butuh akun atau berkas global berukuran besar), serta hujan ERA5-Land (Open-Meteo tidak menyediakan hujan dari ERA5-Land, hanya dari ERA5 0,25°).

## 3. Kasus

- **Definisi kasus** sama dengan PROTOKOL.md bagian 3: satu kejadian gerakan tanah di dalam poligon kab/kota Indonesia.
- **Data pengembangan.** Kejadian bertanggal lokal 3 Februari 2017–31 Desember 2021 dengan presisi tanggal `hari`: 1.381 kasus. Tanggal mulainya mengikuti arsip IFS, yang baru ada sejak 2 Januari 2017, ditambah 32 hari hujan sebelumnya yang dibutuhkan (bagian 5). Kasus yang bertanda gempa (bagian 8) tidak dipakai untuk menaksir model.
- **Data uji.** Kejadian 1 Januari 2022–31 Desember 2025: 326 kasus, 294 di antaranya berpresisi `hari`. Ini himpunan kandidat kasus RQ-L1. Analisis utama memakai presisi `hari` saja, karena model ini harian; 280 kasus berpresisi `hari` punya kontrol temporal RQ-L1.
- Data uji tidak dibaca oleh `04_model_longsor.py`. Model dibekukan dari data pengembangan saja.

## 4. Rujukan

Tiap kasus dibandingkan dengan hari atau tempat lain yang tidak tercatat longsor. Nama jenisnya dipakai di kode dan di tabel hasil.

| Jenis | Isi | Dipakai di | Yang diuji |
|---|---|---|---|
| `kontrol_bulan` ("sebulan") | Hari lain pada bulan kalender yang sama di lokasi yang sama, berselang 7, 14, 21, atau 28 hari dari hari kejadian (3–4 hari per kasus). Ini rancangan case-crossover berstrata waktu | pengembangan, uji | Hari yang mana di dalam bulan itu. Musim dan lokasi sama |
| `kontrol_waktu` ("bulan lain") | Tanggal yang sama pada bulan lain di lokasi yang sama (dipotong ke hari terakhir bila bulannya lebih pendek). **Uji:** 6 bulan kontrol temporal RQ-L1 (`sampel_pvmbg.parquet`). **Pengembangan:** 3 bulan acak antara Maret 2017 dan Desember 2021 yang berjarak lebih dari 1 bulan dari bulan kejadian, seed CRC32 dari `"{id kasus}|bulan-lain"` | pengembangan, uji | Kapan, termasuk musimnya. Bisa dibandingkan langsung dengan AUC temporal RQ-L1 |
| `kontrol_prov`, `kontrol_kab` | 10 titik kontrol spasial RQ-L1 di provinsi yang sama dan 10 di kab/kota yang sama, pada hari kejadian | uji | Di mana, pada hari itu (analisis sekunder) |

Jumlah baris: pengembangan 4.659 rujukan sebulan dan 4.143 bulan lain; uji 1.147 rujukan sebulan, 1.860 bulan lain (310 kasus yang punya kontrol temporal RQ-L1), 3.100 kontrol provinsi, dan 3.100 kontrol kab/kota.

Rujukan temporal tidak terpengaruh bias lokasi pelaporan, karena lokasinya sama dengan kasusnya. Hari rujukan tidak diperiksa terhadap kejadian lain di dekatnya; longsor yang tidak tercatat pada hari rujukan membuat AUC terlihat lebih rendah, bukan lebih tinggi.

## 5. Besaran pemicu

Hari ke-0 adalah hari rujukan D (tanggal lokal). Jendela hujan tidak saling tumpang dan bersama-sama mencakup 33 hari:

| Nama | Isi | Fitur model |
|---|---|---|
| `p0` | hujan hari D (mm) | `l0` = ln(1 + p0) |
| `p12` | hujan D−1 dan D−2 | `l12` = ln(1 + p12) |
| `p39` | hujan D−3 sampai D−9 (7 hari) | `l39` = ln(1 + p39) |
| `p1032` | hujan D−10 sampai D−32 (23 hari) | `l1032` = ln(1 + p1032) |
| `sm3` | kelembapan tanah 0–100 cm (m³/m³) rata-rata hari D−3, yaitu sehari sebelum jendela pemicu tiga hari D−2..D | `sm` = 10 × sm3 |

- Baris hanya dipakai bila hujan D−32..D lengkap. Untuk menaksir model, `sm3` juga harus ada, supaya keempat kandidat ditaksir pada baris yang sama.
- Pada data pembanding, hari IMERG adalah hari UTC: tanggal lokal D dipasangkan dengan hari UTC D (bergeser 7–9 jam). `sm3` diganti `GWETROOT` pada D−3.
- Hujan hari D mencakup hujan sesudah longsor terjadi pada hari itu. Lead 0 karena itu adalah batas atas dari apa yang bisa diketahui pada hari D; lead 1 dan 2 (bagian 10) memakai prakiraan yang sungguh terbit sebelumnya.

## 6. Model

### 6.1 Bentuk

Regresi logistik bersyarat pada himpunan kasus beserta rujukan temporalnya (`kontrol_bulan` dan `kontrol_waktu`): peluang bahwa, di antara anggota himpunan, kasuslah yang terjadi sama dengan exp(x·β) dibagi jumlah exp(x·β) semua anggota. Tiap lokasi punya peluang dasarnya sendiri yang tidak ditaksir. Skor SIGAP-L adalah S = x·β. Taksiran memakai Newton–Raphson di `sigap_riset/clogit.py`.

### 6.2 Kandidat

| Kandidat | Fitur | Kelompok |
|---|---|---|
| A | `l0`, `l12` | hujan saja |
| B | `l0`, `l12`, `l39`, `l1032` | hujan saja |
| C | `l0`, `l12`, `sm` | dengan kelembapan tanah |
| D | `l0`, `l12`, `l39`, `l1032`, `sm` | dengan kelembapan tanah |

Tidak ada kandidat lain, tidak ada interaksi, dan tidak ada penyetelan hiperparameter.

### 6.3 Pemilihan dan pembekuan

- **Validasi silang** tinggalkan-satu-tahun pada data pengembangan (2017, 2018, 2019, 2020, 2021): model ditaksir tanpa kasus satu tahun, lalu tiap kasus tahun itu diberi konkordansi terhadap semua rujukan temporalnya. Ukurannya rata-rata konkordansi semua kasus (AUC berpasangan), dengan selang dari bootstrap klaster yang sama dengan bagian 7.
- **Aturan hemat.** Di antara kandidat yang AUC validasi silangnya tidak lebih dari 0,005 di bawah yang terbaik, dipilih yang fiturnya paling sedikit; bila jumlah fiturnya sama, yang AUC-nya lebih tinggi.
- **SIGAP-L** adalah kandidat yang terpilih dari keempatnya. Untuk RQ-L2, aturan yang sama dipakai di dalam tiap kelompok: terbaik hujan saja (A atau B) dan terbaik dengan kelembapan tanah (C atau D).
- Kandidat terpilih ditaksir ulang pada seluruh data pengembangan. Koefisien, galat baku, dan hasil validasi silang semua kandidat ditulis ke `results/longsor_model.json` beserta sidik SHA-256 isinya. `05_uji_longsor.py` hanya membaca berkas itu, memeriksa sidiknya, dan tidak menaksir apa pun.
- **Level pemicu.** Tiga ambang skor = kuantil 0,90, 0,97, dan 0,995 skor SIGAP-L pada baris `kontrol_waktu` data pengembangan. Level 1, 2, 3 berarti skor mencapai ambang pertama, kedua, ketiga. Pada hari biasa di lokasi yang pernah longsor, level 1 ke atas muncul kira-kira 10% hari, level 2 ke atas 3%, dan level 3 sebanyak 0,5%.

Langkah yang sama dijalankan terpisah untuk data pembanding (IMERG), dengan kandidat dan aturan yang sama.

### 6.4 Pemeriksaan alur sebelum uji

Bila tanggal atau lokasi salah pasang, hujan hari kejadian tidak akan berbeda dari hujan bulan lain. Karena itu uji hanya dijalankan bila, pada data pengembangan, batas bawah CI 95% AUC validasi silang kandidat A terhadap `kontrol_waktu` lebih dari 0,5. Syarat ini berlaku untuk tiap sumber data (utama dan pembanding). Bila tidak terpenuhi, datanya diperiksa dulu, dan perbaikannya dicatat sebagai catatan penerapan sebelum uji dijalankan.

## 7. Uji konfirmatori

**Ukuran.** AUC berpasangan seperti PROTOKOL.md bagian 5: tiap kasus hanya dibandingkan dengan rujukannya sendiri, c = rata-rata [1(skor kasus > skor rujukan) + 0,5 × 1(sama)], lalu c dirata-rata di semua kasus. Selisih dua skor dihitung pada kasus dan baris rujukan yang sama (baris yang kedua skornya ada), sebagai rata-rata selisih c per kasus.

**Selang kepercayaan.** Bootstrap klaster, 2.000 resampel, seed 20260927, persentil. Satu klaster adalah semua kasus pada tanggal dan kab/kota yang sama: longsor seperti itu biasanya berasal dari hujan yang sama, jadi tidak saling bebas, dan diambil ulang bersama. Dari 294 kasus uji berpresisi `hari` terbentuk 185 klaster; 152 kasus ada di klaster berisi lebih dari satu kasus, dan yang terbesar berisi 22. Di data pengembangan 1.381 kasus membentuk 1.128 klaster. RQ-L1 memakai bootstrap per kasus; selang untuk produk resmi dihitung ulang di sini dengan bootstrap klaster.

**Hipotesis** (data utama, kasus uji berpresisi `hari`):

| | Pernyataan | Rujukan | Syarat terdukung |
|---|---|---|---|
| **H1a** | AUC SIGAP-L lebih besar dari AUC potensi bulanan PVMBG | bulan lain | batas bawah selang 97,5% selisihnya > 0 |
| **H1b** | AUC SIGAP-L lebih besar dari AUC peringatan hujan BMKG (CEWS) | bulan lain | batas bawah selang 97,5% selisihnya > 0 |
| **H2** | SIGAP-L membedakan hari kejadian dari hari lain pada bulan yang sama | sebulan | batas bawah CI 95% AUC > 0,5 |
| **H3** (RQ-L2) | Model terbaik dengan kelembapan tanah lebih baik dari model terbaik hujan saja | semua rujukan temporal | batas bawah CI 95% selisihnya > 0 |

- H1a dan H1b adalah satu keluarga (dua perbandingan dengan produk resmi), jadi masing-masing memakai selang 97,5%. H2 dan H3 menjawab pertanyaan lain dan memakai 95%.
- RQ-L3 dijawab "ya" bila H1a, H1b, dan H2 terdukung. RQ-L2 dijawab "ya" bila H3 terdukung.
- Hasil yang tidak terdukung dilaporkan sama lengkapnya. Bila kandidat terpilih adalah model hujan saja, itu dilaporkan sebagai jawaban RQ-L2.

**Skor produk resmi pada baris rujukan.**
- Potensi bulanan PVMBG dan ZKGT: untuk `kontrol_waktu`, nilai RQ-L1 pada bulan itu. Untuk `kontrol_bulan`, nilainya sama dengan kasusnya, karena bulan dan lokasinya sama; AUC-nya 0,5 menurut rancangan dan dilaporkan begitu.
- CEWS: level pada dasarian yang memuat tanggal baris itu, di kab/kota kasus. Kab/kota yang tidak tercantum dianggap Aman. Baris pada 7 dasarian tanpa produk (PROTOKOL.md, catatan penerapan 27 Sep 2026) tidak ikut perbandingan dengan CEWS. Karena hari rujukannya berbeda dari kontrol dasarian RQ-L1, AUC CEWS di sini dihitung ulang dan bisa sedikit berbeda dari 0,571.

**Yang juga dilaporkan** (sekunder, CI 95%, tanpa koreksi perbandingan ganda):
- Keempat ukuran hipotesis dengan dua cara hitung lain: bootstrap per kasus (cara RQ-L1), dan bobot yang sama untuk tiap klaster (konkordansi dirata-rata di dalam klaster dulu, lalu antarklaster). Putusan tetap mengikuti cara di atas.
- AUC keempat kandidat pada data uji, sebagai pelengkap. Angka ini tidak dipakai untuk memilih model.
- AUC semua skor di bagian 9 terhadap tiap jenis rujukan, dan selisih SIGAP-L terhadap masing-masing.
- POD, POFD, dan TSS pada ambang yang sudah ada: level pemicu SIGAP-L ≥ 1, 2, 3; aturan v1 dan v0.2 ≥ 1, 2; CEWS ≥ 1 (Waspada), 2 (Siaga); potensi PVMBG ≥ 2 (Menengah), 3 (Tinggi); BILEWS ≥ 1, 2. POFD pada `kontrol_waktu` adalah perkiraan seberapa sering peringatan muncul pada hari biasa.
- Analisis spasial (`kontrol_prov`, `kontrol_kab`). SIGAP-L tidak memuat kerentanan lereng, jadi tidak dirancang untuk menjawab "di mana"; hasilnya dilaporkan apa adanya.
- Semua hal di atas untuk data pembanding (IMERG). Label "terdukung" hanya diberikan pada data utama.

## 8. Analisis sensitivitas

Semuanya untuk SIGAP-L pada data utama, terhadap rujukan sebulan dan bulan lain, dan dilaporkan apa pun hasilnya:
1. Semua kasus tanpa memandang presisi tanggal.
2. Per tahun kejadian.
3. Per sumber inventaris.
4. Jawa dan luar Jawa.
5. Hanya kasus bertipe diketahui.
6. Tanpa kasus yang didahului gempa kuat: gempa M ≥ 5,5 dalam 100 km atau M ≥ 5,0 dalam 50 km, pada hari kejadian atau dua hari sebelumnya (tanggal setempat diperkirakan dari bujur). Menurut aturan ini 39 kejadian bertanda: 36 di data pengembangan (tidak dipakai menaksir model) dan 3 di data uji (tetap di analisis utama supaya himpunan kasusnya sama dengan RQ-L1).
7. Galat tanggal: skor tiap baris diganti nilai terbesar pada D−1, D, dan D+1.

## 9. Pembanding

| Skor | Definisi |
|---|---|
| Potensi bulanan PVMBG, ZKGT | Skor 0–3 dari RQ-L1 |
| Peringatan hujan BMKG (CEWS) | Level 0–3, lihat bagian 7 |
| Hujan 1 hari | `p0` |
| Hujan anteseden efektif 3 hari | AR3 = R0 + k·R1 + k²·R2 dengan k = 0,9 (cara BILEWS) |
| Ambang operasional BILEWS | 0 = tidak ada ambang terlampaui, 1 = salah satu (kuning), 2 = keduanya (merah): `p0` ≥ ambang 1 hari dan AR3 ≥ ambang 3 hari. Ambang (mm): Sumatra 32,86 dan 91,29; Jawa 30,00 dan 64,00; Kalimantan 33,47 dan 113,87; Sulawesi dan Papua memakai ambang Jawa. Sumber: Tabel S1 dan bagian 2.3 Faqi, Yuniawan & Sutanto, pracetak Research Square rs-9938553, yang merujuk Hidayat dkk. (2019) dan Yuniawan dkk. (2022). Bali, Nusa Tenggara, dan Maluku tidak ada di tabel itu dan di sini diberi ambang Jawa |
| Aturan SIGAP v0.2 | Aturan yang berjalan di aplikasi sebelum model ini (`recorder/src/lib/rules.json` v0.2), untuk satu hari: kategori hujan `p0` (lebat ≥ 50, sangat lebat ≥ 100, ekstrem ≥ 150 mm; hujan 3 hari ≥ 100 mm dihitung minimal lebat) × kelas bahaya InaRISK, dengan matriks level lebat [0, 1, 1], sangat lebat [1, 1, 2], ekstrem [1, 2, 3] untuk kelas rendah, sedang, tinggi. Di luar zona bahaya: 0 |
| Aturan SIGAP v1 | Calon pengganti v0.2: matriks yang sama, tetapi barisnya level pemicu SIGAP-L 1, 2, 3, bukan kategori hujan. Selisih v1 − v0.2 dilaporkan sebagai perbandingan aturan aplikasi sebelum dan sesudah |

Ambang BILEWS dibangun dari hujan GPM. Pada data utama ambang itu dikenakan pada hujan IFS, yang sifatnya berbeda; penilaian yang lebih adil untuk BILEWS adalah yang memakai IMERG, dan keduanya dilaporkan. Rumus AR3 untuk "3 hari" dibaca sebagai hari kejadian dan dua hari sebelumnya.

## 10. Lead time

- **Kasus:** kasus uji berpresisi `hari` sejak 1 Februari 2024 (112 kasus), dengan rujukan sebulannya. Rujukan bulan lain tidak dipakai, karena kebanyakan jatuh sebelum prakiraan lama tersedia.
- **Cara:** untuk peringatan yang terbit L hari sebelum hari rujukan, hujan hari D memakai prakiraan lead L, hujan D−1 memakai prakiraan lead L−1, dan hari yang sudah lewat saat peringatan terbit memakai arsip. Jadi pada L = 1 hanya `p0` yang dari prakiraan; pada L = 2, `p0` dan hujan D−1. Besaran lain (`p39`, `p1032`, `sm3`) dari arsip. Koefisien model tidak diubah.
- **Model prakiraan:** ECMWF IFS 0,25°, NOAA GFS, dan JMA GSM, masing-masing dinilai pada baris yang prakiraannya lengkap untuk kedua lead.
- **Yang dilaporkan:** AUC rujukan sebulan pada lead 0 (arsip), 1, dan 2 pada baris yang sama, dan selisih terhadap lead 0, CI 95%. Indikasi dianggap masih berguna pada suatu lead bila batas bawah CI AUC-nya > 0,5. Ini analisis sekunder: sampelnya kecil dan hanya mencakup satu tahun.

## 11. Keterbatasan yang sudah diketahui

- Semua keterbatasan inventaris di PROTOKOL.md bagian 7 berlaku: tidak lengkap, bias ke kejadian yang ditanggapi PVMBG, koordinat bisa berupa titik pemeriksaan, dan tanda presisi tanggal bersifat heuristik.
- Sumber inventaris data pengembangan (kebanyakan tanggapan MAGMA, yang mencatat jam) berbeda dari data uji (kebanyakan laporan lapangan PVMBG). Perbedaan ini membuat uji lebih berat, bukan lebih ringan.
- Regresi logistik bersyarat memperlakukan tiap himpunan sebagai bebas, padahal sebagian kasus berkelompok pada hari dan kab/kota yang sama. Galat baku koefisien karena itu terlalu kecil. Galat baku itu hanya dilaporkan dan tidak dipakai untuk keputusan apa pun; semua selang untuk keputusan berasal dari bootstrap klaster.
- Arsip IFS adalah keluaran model cuaca yang versinya berganti selama 2017–2025, pada grid 9 km; hujan konvektif setempat sering tidak tertangkap. IMERG adalah taksiran satelit, dengan hari UTC. Kebasahan tanah MERRA-2 berkisi sekitar 50 km.
- Produk resmi terbit jauh sebelum hari kejadian (sebulan atau sepuluh hari), sedangkan SIGAP-L pada lead 0 memakai hujan sampai hari itu. Perbandingan H1 mengukur apa yang ditambahkan oleh pembaruan harian, bukan kemampuan memprakirakan sebulan ke depan. Kemampuan dengan prakiraan sungguhan diukur terpisah di bagian 10.
- Uji lead time memakai prakiraan ECMWF 0,25°, sedangkan model ditaksir dari arsip 9 km. Hujan sebelum hari terbit dan kelembapan tanah pada D−3 diambil dari arsip; dalam operasi nilainya dibaca dari layanan prakiraan (hari-hari yang sudah lewat), yang bisa sedikit berbeda dari arsip.
- Bulan kontrol data uji hanya berasal dari bulan yang layer PVMBG-nya ada. Di data pengembangan hanya 3 bulan lain per kasus (kuota pengambilan data).
- Skor CEWS untuk titik kontrol spasial tidak dihitung ulang; hasil spasial CEWS ada di RQ-L1.
- Beban peringatan per kab/kota per hari untuk seluruh Indonesia (EDuMaP) belum dihitung, karena butuh hujan di semua titik pantau selama empat tahun. POFD pada rujukan bulan lain dipakai sebagai gantinya.
- Arsip prakiraan SIGAP sejak 1 Oktober 2026 belum bisa diverifikasi: belum ada data kejadian 2026 yang siap pakai.

## 12. Yang sudah diketahui ketika protokol ini dikunci

Daftar ini berlaku untuk versi 1.0. Yang diketahui saat versi 1.1 ditulis ada di bagian 14.

- Hasil RQ-L1, termasuk skor produk resmi di tiap kasus dan kontrol data uji.
- Angka dari pustaka: Faqi, Yuniawan & Sutanto (pracetak) melaporkan indeks Youden 0,13–0,74 untuk ambang hujan dan gabungan hujan–kelembapan tanah per pulau, dengan kelembapan tanah ERA5-Land dan hujan GPM.
- Jumlah kasus dan rujukan di bagian 3–4, jumlah klaster hari × kab/kota di bagian 7, jumlah kasus bertanda gempa, dan sebaran kelas bahaya InaRISK di titik data uji (tanpa dihubungkan dengan kasus atau kontrol). Aturan bootstrap klaster ditetapkan setelah jumlah klaster itu dilihat, sebelum ada skor apa pun.
- Untuk memeriksa layanan data pada 6–7 Des 2026, hujan dan kelembapan tanah beberapa titik contoh dilihat (Banjarnegara dan beberapa titik lain, bukan lokasi kejadian yang dipilih karena kejadiannya), dan besaran pemicu 12 baris pertama data pengembangan dicetak: 8 baris kosong (dua kasus Januari 2017 beserta rujukan sebulannya, sebelum arsip ada) dan 4 baris `kontrol_waktu`. Tidak ada baris kasus yang bernilai di antaranya.
- Kode diuji dengan data buatan (`research/tests/`). Sebelum commit ini, `04` dan `05` juga dijalankan pada data asli dengan label kasus diacak di dalam tiap himpunan (`--acak-label`): di tiap himpunan satu baris temporal acak dijadikan "kasus", sehingga hubungan dengan kejadian sungguhan hilang. Keluarannya ditulis ke `data/longsor/uji_alur/`, bukan ke `results/`. Saat itu IMERG untuk semua baris temporal sudah terunduh, sedangkan arsip IFS baru sebagian (data pengembangan sekitar 1.070 kasus, data uji belum); `05` karena itu diuji alurnya dengan IMERG.
- Uji dengan label teracak itu sekaligus kontrol negatif. Pada 12 pengacakan data pengembangan IFS yang sudah terunduh, AUC validasi silang kandidat A rata-rata 0,498 (simpangan baku 0,014). Dengan IMERG (1.345 kasus pengembangan) AUC validasi silang keempat kandidat 0,49–0,51, dan di data uji AUC model teracak itu terhadap rujukan sebulan 0,53 [0,48; 0,57] dan terhadap bulan lain 0,50 [0,46; 0,54]. Jadi prosedurnya tidak menghasilkan AUC di atas 0,5 dari data tanpa hubungan.
- Pemeriksaan ini menemukan satu kekeliruan di kode uji alur, yang diperbaiki sebelum protokol dikunci: lipatan validasi silang sempat mengikuti tahun kasus acak, bukan tahun kejadian asli, dan itu menurunkan AUC label teracak ke 0,45. Dengan label asli kedua cara itu sama.
- Yang ikut terlihat dari uji alur `05` dan bukan kontrol negatif: baris kontrol spasial dan skor produk resmi tetap terikat pada tanggal dan bulan kejadian asli. Hujan IMERG di titik kontrol provinsi pada hari kejadian tampak lebih tinggi daripada hujan pada hari acak di lokasi kasus (AUC "hujan 1 hari" 0,39 pada label teracak), dan potensi bulanan PVMBG tetap di atas 0,5 (0,56) terhadap bulan lain. Keduanya petunjuk bahwa hari kejadian adalah hari hujan di provinsinya dan bahwa sinyal musim tidak hilang oleh pengacakan di dalam himpunan. Tidak ada keputusan rancangan yang diubah setelah melihatnya.
- Belum pernah dihitung: perbandingan apa pun antara baris kasus dan baris rujukan dengan label asli, taksiran koefisien pada data asli, dan skor model di data uji.

## 13. Reprodusibilitas

- Urutan: `01_inventaris.py` → `02_produk_resmi.py` → `03_cuaca_longsor.py` (`rencana`, `ifs`, `imerg`, `prakiraan`, `gempa`, `bahaya`) → `04_model_longsor.py` → `05_uji_longsor.py`.
- Data cuaca yang diambil disimpan di `research/data/longsor/` beserta waktu pengambilannya dan tidak diambil ulang. Arsip IFS dan IMERG bisa diambil lagi dari layanannya dengan skrip yang sama.
- `04` dan `05` juga menolak berjalan bila unduhan data cuaca untuk himpunannya belum lengkap, supaya hasil tidak dihitung dari data yang baru sebagian.
- **Uji dua tahap (sejak v1.1).**
  - Tahap 1, `05_uji_longsor.py --tahap waktu`: semua analisis yang hanya memakai rujukan temporal, yaitu keempat hipotesis, selisih terhadap pembanding, POD dan POFD, sensitivitas, dan lead time. Putusan hipotesis ditetapkan oleh tahap ini.
  - Tahap 2, `05_uji_longsor.py` tanpa pilihan itu, dijalankan setelah cuaca titik kontrol spasial selesai diunduh: semuanya dihitung ulang dan analisis spasial ditambahkan.
  - Tiap kali menulis ulang, skrip membandingkan hasilnya dengan berkas hasil yang sudah ada dan menolak menimpanya bila ada angka lama yang tidak terulang persis.
- Seed tetap: bootstrap 20260927; bulan rujukan dari CRC32 id kasus.
- Keluaran `04` dan `05` mencatat commit dan waktu commit protokol serta sidik model beku. Model beku dikomit tersendiri pada 7 Des 2026 pukul 01.12 WIB (commit `0e6cfe8df`), sebelum uji dijalankan. `05` tidak menaksir apa pun, menolak model yang sidiknya tidak cocok, dan hanya menerima model yang dibekukan di bawah protokol ini atau versi sebelumnya yang sudah dikomit.

## 14. Riwayat versi

- **1.0 (7 Des 2026, 00.48 WIB)**: versi awal, commit `3dd741756`.
- **1.1 (7 Des 2026)**: uji dijalankan dua tahap (bagian 13).
  - **Alasan.** Kuota harian layanan Open-Meteo (10.000 per hari) habis setelah semua rentang temporal dan 1.600 dari 6.200 rentang titik kontrol spasial terunduh. Keempat hipotesis, sensitivitas, dan lead time hanya memakai rujukan temporal, yang datanya sudah lengkap. Yang tertunda hanya analisis spasial, yang sejak v1.0 berstatus sekunder.
  - **Yang tidak berubah.** Kasus, rujukan, besaran pemicu, kandidat, aturan pemilihan, model beku, hipotesis, syarat putusan, cara menghitung selang, pembanding, sensitivitas, dan lead time.
  - **Yang sudah diketahui saat perubahan ini dibuat.** Hasil pengembangan di `results/longsor_pengembangan.md`: kandidat A terpilih, AUC validasi silang 0,701 dengan arsip IFS dan 0,729 dengan IMERG, dan kandidat dengan kelembapan tanah tidak lebih baik. Juga keluaran uji alur berlabel acak pada data uji (AUC sekitar 0,5). Belum ada skor model berlabel asli di data uji yang dihitung atau dilihat.
  - **Perubahan lain.** Model beku dikomit tersendiri sebelum uji; v1.0 hanya menjanjikan commit bersama hasil uji. `05` menerima model yang dibekukan di bawah versi protokol sebelumnya, karena bagian 3–6 tidak berubah.
