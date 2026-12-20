# Protokol Analisis RQ-L4 — Indikasi longsor SIGAP pada prakiraan yang terekam, musim hujan 2026

**Versi 1.1, 13 Desember 2026.** Versi 1.0 dikunci pada 7 Desember 2026 (commit `03f8b25b7`), sebelum skor atau level indikasi di hari kejadian 2026 dibandingkan dengan hari lain; hipotesis dan hasil bagian A (Oktober–November 2026) dihitung di bawah versi itu dan tidak berubah. Versi 1.1 menambah pembanding dan cara bacanya untuk bagian B (bagian 4.4, 6.1, dan 8). Versi ini ditulis sesudah hasil bagian A terlihat, dan sebelum daftar kejadian bagian B disusun atau skor apa pun di hari kejadian Desember 2026 dihitung (bagian 10.1). Commit git yang memuat file ini menjadi cap waktunya. Langkah `uji` dan `pembanding` di `08_verifikasi_prakiraan.py` menolak berjalan sebelum file ini dan daftar kejadian (`results/rq_l4_kejadian.csv`, `results/rq_l4_inventaris.json`) dikomit tanpa perubahan dan commit itu ada di `origin/main`. Perubahan setelah hasil terlihat hanya boleh dibuat sebagai versi baru, disertai alasan dan catatan apa yang berubah.

Protokol ini melanjutkan [`PROTOKOL_LONGSOR.md`](PROTOKOL_LONGSOR.md) (RQ-L2/L3). Model SIGAP-L, cara menghitung AUC berpasangan, dan bootstrap klaster di sana tetap berlaku kecuali disebut lain di sini. Apa saja yang sudah diketahui ketika protokol ini ditulis ada di bagian 10; untuk versi 1.1, di bagian 10.1.

## 1. Pertanyaan

RQ-L3 menguji SIGAP-L pada kejadian 2022–2025 dengan hujan dari arsip, dan pada sebagian kejadian 2024–2025 dengan prakiraan lama yang diunduh belakangan. Sejak 1 Oktober 2026 perekam SIGAP menyimpan, untuk tiap siklus model, prakiraan hujan di semua titik pantau aplikasi dan level indikasi yang saat itu ditampilkan. Arsip itu dibuat sebelum kejadiannya, dan commit git di branch `arsip-data` menjadi cap waktunya.

- **RQ-L4.** Kalau pemicu SIGAP-L digerakkan prakiraan hujan yang direkam saat itu juga, apakah ia membedakan hari-hari longsor dari hari lain di kab/kota yang sama pada musim hujan 2026? Dan apakah aturan aplikasi v1.0, yang memakai pemicu itu, membedakannya lebih baik daripada aturan v0.2 yang digantikannya?

Analisisnya dua bagian. **Bagian A** (Oktober–November 2026) dijalankan sekarang: prakiraannya terekam saat itu, tetapi aplikasi waktu itu masih menjalankan aturan v0.2, jadi skor pemicu dan level v1.0 dihitung ulang dari hujan yang terekam. **Bagian B** (mulai Desember 2026) memakai cara yang sama pada bulan-bulan berikutnya, ketika v1.0 sudah berjalan di aplikasi (bagian 8).

## 2. Data

| Komponen | Sumber | Cara akses |
|---|---|---|
| Kejadian longsor 2026 | Judul berita longsor dari Google News (bahasa Indonesia), direkam tiap ±3 jam sejak 26 Sep 2026 beserta kab/kota yang disebut di judul dan label jenis berita (`recorder/src/sources/berita-longsor.js`) | branch `arsip-data`, folder `berita-longsor/` |
| Prakiraan hujan dan level indikasi | Tiap siklus ECMWF IFS 00Z dan 12Z sejak 1 Okt 2026: hujan harian (3 hari lalu + 4 hari prakiraan, tanggal WIB) di 3.218 lokasi titik pantau, dan level indikasi per kab/kota yang waktu itu dihitung (`recorder/src/sources/sigap-indikasi.js`) | branch `arsip-data`, folder `sigap-indikasi/` |
| Titik pantau dan kelas bahaya | Sampai tiga titik di zona bahaya longsor InaRISK per kab/kota, dengan kelas bahayanya; daftar yang sama dengan yang dipakai aplikasi | `recorder/data/titik-pantau.json` |
| Peringatan hujan BMKG (CEWS) | Daftar kab/kota per level per dasarian, direkam perekam | branch `arsip-data`, folder `bmkg-cews/` |

Bagian A memakai arsip pada commit `5b0aef1066327b3b3f10d2aa533683b75d41df9d` (6 Des 2026 18.45 UTC). Perekam hanya menambah berkas, jadi isi arsip untuk Oktober–November sama di commit yang lebih baru.

## 3. Kejadian dari arsip berita

Belum ada inventaris resmi untuk kejadian 2026 (laporan PVMBG terbit jauh belakangan), jadi kejadian disusun dari berita. Yang tersedia hanya judul, penerbit, dan waktu terbit. Semua aturan di bawah ini ada di `sigap_riset/berita.py` dan ditetapkan dengan membaca contoh judul, tanpa melihat data prakiraan atau indikasi (bagian 10).

### 3.1 Berita yang dihitung

Sebuah berita dihitung sebagai **laporan kejadian baru** bila:

1. perekam melabelinya `kejadian`, menandainya di Indonesia, dan waktu terbitnya tercatat;
2. judulnya, setelah ekor nama situs dibuang (" - Ayo Bandung", " | KOMPAS SIANG"; paling banyak empat kata, paling banyak dua kali), tidak memuat:
   - kata imbauan atau kesiapsiagaan (imbau, waspada, rawan, potensi, siaga, antisipasi, peringatan, ingatkan, mitigasi, relokasi, rencana, kesiapsiagaan, mengintai, ancam, beserta bentuk berimbuhannya). Berita imbauan terbit ketika hujan lebat diprakirakan; kalau ikut terhitung, ia akan tampak "terdeteksi" oleh prakiraan hujan;
   - tanda berita lanjutan (bantuan, sembako, santunan, pencarian, ditemukan, pengungsi, hunian, kunjungan, perbaikan, pemulihan, "kembali dibuka", anggaran, penyelidikan, dan sejenisnya; daftar lengkapnya `LANJUTAN` di kode). Tanggal terbitnya bisa jauh dari tanggal longsornya;
   - tanda longsoran galian atau pekerjaan bangunan, bukan lereng alami (tambang, galian, proyek, pekerja, pondasi, timbunan sampah).

### 3.2 Satuan wilayah

Satuan analisisnya kab/kota. Kabupaten dan kota yang bernama sama di provinsi yang sama (Bogor, Sukabumi, Malang, dan 22 pasangan lain) digabung menjadi satu satuan, karena judul yang menulis "Bogor" tidak membedakan keduanya. Jadinya 489 satuan dari 514 kab/kota.

Sebuah berita ditetapkan ke satu satuan dengan aturan berikut.

- Tanda kab/kota dari perekam dipakai hanya bila namanya muncul di judul bersih sebagai tempat: bukan dari nama situs di ekor judul, bukan ujung nama ruas jalan ("Jalur Bukittinggi-Maninjau"), dan bukan tujuan perjalanan ("jalur ke Medan"). Singkatan kota di Jakarta (Jaksel, Jakbar, Jaktim, Jakut, Jakpus) ikut dihitung sebagai tanda.
- Bila tepat satu satuan disebut dengan awalan ("Kabupaten …", "Kota …", "Bupati …", "Wali Kota …"), berita itu milik satuan tersebut. Kalau tidak, berita itu milik satu-satunya satuan yang disebut. Bila lebih dari satu satuan disebut, berita itu tidak dipakai.
- Untuk Kota Jambi, Kota Bengkulu, Gorontalo, Kota Yogyakarta, dan Kabupaten Batang, sebutan tanpa awalan tidak dipakai: di judul berita nama itu biasanya berarti provinsinya, atau kata "batang" pada nama sungai di Sumatra.

### 3.3 Sel dan episode

- **Sel** = satu satuan wilayah pada satu tanggal terbit (WIB). Sel dihitung bila laporan kejadian barunya datang dari sekurangnya **2 penerbit berbeda**. Penerbit dikenali dari domain terdaftarnya, jadi edisi daerah satu jaringan media (mis. `jabar.tribunnews.com` dan `jateng.tribunnews.com`) dihitung satu.
- **Episode** = rangkaian sel di satuan yang sama yang berselang paling banyak 3 hari satu sama lain. **Awal episode** adalah tanggal sel pertamanya. Satu episode adalah satu kasus.
- Periode bagian A: episode yang berawal 3 Oktober–30 November 2026. Dua bulan kalender penuh dipakai supaya semua hari rujukan (bagian 5) sudah lewat; 3 Oktober adalah hari pertama yang jendelanya punya prakiraan dari sehari sebelumnya.

Dengan aturan ini arsip memuat 9.982 judul; 3.111 berlabel kejadian di Indonesia; 2.133 lolos saringan 3.1; terbentuk 525 sel, 228 di antaranya dari sekurangnya 2 penerbit; dan **109 episode** berawal di periode bagian A (42 Oktober, 67 November), di 64 satuan wilayah, pada 46 tanggal berbeda. Daftarnya dikomit bersama protokol ini (`results/rq_l4_kejadian.csv`) dan tidak diubah lagi.

### 3.4 Audit manual

`results/rq_l4_audit.csv` memuat ke-109 episode dalam urutan acak (seed 20261207) dengan judul dan tautan berita hari pertamanya. Penilai manusia membuka beritanya dan mengisi: apakah itu longsor baru (`ya`/`tidak`), tanggal longsornya, dan apakah kab/kotanya benar. Lembar itu tidak memuat skor atau level, dan penilai tidak melihat hasil per kejadian. Sekurangnya 60 baris pertama dinilai; semuanya bila waktunya ada.

Audit dipakai untuk dua hal: melaporkan ketepatan daftar kejadian (berapa persen longsor baru, di kab/kota yang benar, dengan tanggal di dalam jendela), dan satu analisis sensitivitas pada episode yang lolos ketiganya (bagian 7). Putusan hipotesis tidak menunggu audit dan tidak diubah olehnya.

## 4. Skor dari arsip prakiraan

### 4.1 Siklus dan tanggal

Tiap berkas siklus memuat tiga tanggal yang sudah lewat dan empat tanggal prakiraan (WIB). Tanggal prakiraan pertama (k = 0) adalah hari ketika siklus itu tersedia: siklus 00Z tersedia di Open-Meteo sekitar pukul 13.40 WIB hari itu, siklus 12Z sekitar 01.40 WIB hari berikutnya (median 6,6–6,7 jam setelah inisialisasi, paling lama 8,9 jam; perekam selesai mengambilnya median 7,8 jam setelah inisialisasi, paling lama 10,0 jam). Hanya siklus 00Z dan 12Z yang dipakai. Untuk periode bagian A ada 133 siklus dan tidak ada yang hilang; satu siklus (12Z 5 Okt) tersimpan dengan 100 titik tanpa hujan.

### 4.2 Skor per kab/kota per hari

Dihitung dari hujan terarsip dengan cara yang sama seperti aplikasi (`recorder/src/lib/outlook.js`, `warning-rules.js`), di `sigap_riset/indikasi.py`. Untuk tiap titik pantau longsor pada hari prakiraan ke-k: P0 = hujan hari itu, P12 = jumlah hujan dua hari sebelumnya (hari prakiraan yang lebih awal atau hari yang sudah lewat di berkas yang sama; hari yang kosong dihitung 0).

| Skor | Isi |
|---|---|
| `skor_pemicu` | 0,46149·ln(1+P0) + 0,380544·ln(1+P12): skor pemicu SIGAP-L dengan koefisien yang berjalan di aplikasi sejak v1.0 (model beku dibulatkan 6 desimal); nilai tertinggi di antara titik pantau longsor kab/kota itu |
| `level_v1` | Level indikasi aturan v1.0: tingkat pemicu (ambang 2,691682; 3,044819; 3,46699) × kelas bahaya InaRISK titik itu; level tertinggi di antara titik-titiknya (0–3) |
| `level_v02` | Level indikasi aturan v0.2: kategori hujan hari itu (≥ 50, ≥ 100, ≥ 150 mm), atau akumulasi 3 hari ≥ 100 mm dihitung "lebat", × kelas bahaya; level tertinggi di antara titik-titiknya |
| `hujan_1hari` | P0 tertinggi di antara titik yang sama (mm) |
| `cews` | Level CEWS (0–3) kab/kota itu pada dasarian yang memuat hari itu; kab/kota yang tidak tercantum = 0; dasarian tanpa produk terarsip = kosong |

Kab/kota tanpa titik pantau longsor (54 dari 514, kebanyakan kota) selalu berlevel 0 di aplikasi dan begitu juga di sini; `skor_pemicu` dan `hujan_1hari`-nya dihitung dari titik pantau lainnya supaya tetap punya skor. Skor satuan gabungan (3.2) = nilai tertinggi dari kedua anggotanya.

Hitung ulang ini dicocokkan dengan level yang tersimpan di tiap siklus menurut versi aturan siklus itu, dan uji tidak berjalan bila ada yang berbeda.

### 4.3 Jendela dan terbitan

- **Jendela kasus** = dua hari: tanggal awal episode dan sehari sebelumnya. Berita pertama biasanya terbit pada hari longsor atau keesokan harinya.
- **Skor jendela** = nilai tertinggi dari kedua hari itu, keduanya dari satu siklus yang sama. Bila siklus itu tidak ada atau salah satu harinya kosong, skor jendela kosong.
- **Terbitan utama** = siklus 00Z yang tanggal prakiraan pertamanya sehari sebelum jendela mulai (ditulis `00Z+1`). Siklus itu tersedia sekitar pukul 13.40 WIB, 10 jam sebelum jendela mulai, jadi seluruh jendela masih prakiraan.
- Terbitan lain dilaporkan sebagai pelengkap: `12Z+0` (tersedia sekitar 01.40 WIB pada hari pertama jendela, jadi jendela sudah berjalan 1–2 jam), `12Z+1` (22 jam sebelum jendela), `00Z+2` (34 jam), dan `12Z+2` (46 jam).

### 4.4 Pembanding tambahan (versi 1.1)

Pemicu SIGAP-L pada dasarnya skor hujan tiga hari: hujan hari itu dan jumlah hujan dua hari sebelumnya. Pembanding hujan di versi 1.0 hanya hujan satu hari. Sistem peringatan dini longsor yang sudah ada di Indonesia juga memakai hujan satu hari dan hujan tiga hari (Hidayat dkk. 2019; Yuniawan dkk. 2022). Tanpa pembanding tiga hari tidak bisa dikatakan apakah bentuk dan koefisien SIGAP-L menambah sesuatu di atas jumlah hujan tiga hari biasa.

Ketiga skor di bawah ini dihitung dari hujan terarsip yang sama dan di titik pantau longsor yang sama dengan skor di 4.2, lalu diambil nilai tertingginya per kab/kota dan per satuan wilayah dengan cara yang sama. P1 dan P2 = hujan sehari dan dua hari sebelumnya; hari yang kosong dihitung 0.

| Skor | Isi |
|---|---|
| `hujan_3hari` | P0 + P1 + P2 (mm): jumlah hujan tiga hari, tanpa bobot dan tanpa logaritma |
| `ar3_bilews` | P0 + 0,9·P1 + 0,81·P2 (mm): hujan anteseden efektif tiga hari cara BILEWS (k = 0,9), besaran yang sama dengan pembanding di PROTOKOL_LONGSOR.md bagian 9 |
| `bilews_op` | Ambang operasional BILEWS yang **direkonstruksi**: 0 = tidak ada ambang terlampaui, 1 = salah satu, 2 = keduanya, yaitu P0 ≥ ambang 1 hari dan `ar3_bilews` ≥ ambang 3 hari. Ambang (mm): Sumatra 32,86 dan 91,29; Jawa 30,00 dan 64,00; Kalimantan 33,47 dan 113,87; Sulawesi dan Papua memakai ambang Jawa. Bali, Nusa Tenggara, dan Maluku tidak ada di sumbernya dan di sini diberi ambang Jawa |

- Hujan terarsip berketelitian 0,1 mm. `hujan_3hari` dan `ar3_bilews` dibulatkan ke 0,001 mm, supaya nilai yang sama tidak terpisah oleh pembulatan biner ketika dibandingkan dengan ambang.
- Sumber ambang: Tabel S1 dan bagian 2.3 Faqi, Yuniawan & Sutanto, dibaca dari pracetaknya (Research Square rs-9938553), yang merujuk Hidayat dkk. (2019) dan Yuniawan dkk. (2022). Artikelnya sudah terbit: Faqi, Yuniawan & Sutanto (2026), *Natural Hazards* 122, 737, doi:10.1007/s11069-026-08513-y (daring 19 November 2026). Nilai ambang di versi terbit belum dicocokkan ulang dengan pracetaknya.
- `bilews_op` **bukan penilaian atas sistem BILEWS yang berjalan**. Sistem itu memakai data hujan dan kisinya sendiri; di sini ambangnya dikenakan pada prakiraan ECMWF IFS di titik pantau aplikasi. Yang diukur adalah apa yang terjadi bila ambang itu dipakai apa adanya pada hujan prakiraan ini.
- Tidak ada pembanding ini yang dipakai aplikasi, dan aturan aplikasi tidak diubah oleh versi ini.

## 5. Rujukan

Rancangannya kasus-silang berstrata waktu, sama seperti rujukan sebulan di PROTOKOL_LONGSOR.md bagian 4. Untuk tiap kasus, **jendela rujukan** adalah jendela dua hari di satuan wilayah yang sama yang berakhir pada hari yang sama dalam pekan, di bulan kalender yang sama (selang 7, 14, 21, atau 28 hari sebelum atau sesudah awal episode). Skornya dihitung persis seperti jendela kasus, dari siklus dengan jarak terbit yang sama.

Jendela rujukan dibuang bila ada berita berlabel `kejadian` (label perekam, tanpa saringan 3.1) yang menyebut satuan itu dan terbit pada salah satu hari jendela atau sehari sesudahnya. Saringannya sengaja luas: hari yang mungkin ada longsornya tidak dijadikan pembanding. Dari 109 episode, 101 punya sekurangnya satu jendela rujukan (10 punya satu, 35 dua, 43 tiga, 13 empat). Daftar rujukan tiap kasus ikut dikomit di `results/rq_l4_kejadian.csv`.

Karena pembandingnya kab/kota yang sama pada hari lain, perbedaan liputan berita antarwilayah dan perbedaan kerentanan antarwilayah tidak ikut menentukan hasil.

## 6. Ukuran dan hipotesis

**AUC berpasangan.** Untuk tiap kasus: peluang skor jendela kasus lebih tinggi daripada skor jendela rujukannya sendiri, seri dihitung setengah; lalu dirata-rata antarkasus. Kasus tanpa skor atau tanpa rujukan berskor tidak ikut.

**Selang kepercayaan.** Bootstrap klaster 2.000 kali, seed 20260927, persentil, 95%. Dua cara klaster dihitung: (a) semua kasus bertanggal awal sama diambil ulang bersama, karena longsor pada hari yang sama biasanya berasal dari sistem hujan yang sama dan memakai tanggal rujukan yang sama; (b) semua kasus di provinsi dan bulan yang sama diambil ulang bersama, karena kasus di kab/kota yang sama pada bulan yang sama berbagi jendela rujukan.

**Hipotesis**, keduanya pada terbitan utama dan jendela dua hari:

- **H4a (utama).** AUC `skor_pemicu` lebih dari 0,5.
- **H4b.** AUC `level_v1` lebih tinggi daripada AUC `level_v02` pada kasus yang sama.

Sebuah hipotesis dinyatakan terdukung hanya bila batas bawah selang 95%-nya memenuhi syarat (di atas 0,5 untuk H4a, di atas 0 untuk H4b) pada **kedua** cara klaster. Angkanya dilaporkan apa pun hasilnya.

### 6.1 Pelengkap yang ditetapkan sebelumnya untuk bagian B (versi 1.1)

Bukan hipotesis utama: putusan H4a dan H4b tidak bergantung padanya. Semuanya pada terbitan utama dan jendela dua hari, pada kasus yang sama dengan hipotesis, dan dilaporkan apa pun hasilnya.

**Selisih AUC** pada kasus yang sama, dengan selang 95% pada kedua cara klaster: pemicu − `hujan_3hari`, pemicu − `ar3_bilews`, pemicu − `bilews_op`, `level_v1` − `bilews_op`, dan `hujan_3hari` − `hujan_1hari`. Sebuah selisih disebut "berbeda" hanya bila selang 95%-nya tidak memuat 0 pada kedua cara klaster, dengan arah yang sama. Selain itu yang ditulis adalah "tidak ditemukan perbedaan"; itu bukan bukti bahwa kedua skor sama baiknya.

**Kesetaraan**, untuk pemicu − `hujan_3hari` dan pemicu − `ar3_bilews`. Kedua skor disebut setara dalam batas ±0,05 bila selang 90% selisih AUC-nya seluruhnya berada di dalam (−0,05; +0,05) pada kedua cara klaster (dua uji satu sisi, masing-masing pada taraf 5%). Bila tidak, kesetaraan tidak disimpulkan.

- Batas 0,05 dipilih sebagai selisih terkecil yang masih berarti di sini: setengah dari lebar ±0,10 yang diharapkan untuk selang satu AUC dengan sekitar 100 kasus (bagian 9), setengah dari selisih H4b di bagian A (0,101), dan sedikit di bawah selisih pemicu terhadap hujan satu hari di bagian A (0,062).
- Bacaan kesetaraan hanya berlaku untuk bagian B. Batas itu ditetapkan sesudah selang bagian A terlihat (bagian 10.1), jadi untuk bagian A selang 90%-nya dilaporkan tanpa bacaan kesetaraan.

**Perbandingan pada frekuensi menyala yang sama.** Aturan yang lebih sering menyala menangkap lebih banyak kejadian dengan sendirinya, jadi aturan berambang dibandingkan pada frekuensi yang sama.

- Aturan acuannya dua: `level_v1` ≥ 1 (Waspada ke atas, aturan aplikasi) dan `bilews_op` ≥ 1 (sekurangnya satu ambang BILEWS terlampaui).
- Untuk tiap acuan, tiap skor kontinu (`skor_pemicu`, `hujan_3hari`, `ar3_bilews`, `hujan_1hari`) diberi **ambang setara**: kuantil ke-(1 − f) dari skor jendela itu di semua jendela (489 satuan × semua hari periode, terbitan utama), dengan f = bagian jendela yang menyalakan aturan acuan. Kuantilnya dihitung dengan interpolasi linear (`numpy.quantile`) dan dibulatkan 6 desimal untuk skor pemicu dan ke 0,001 mm untuk hujan. Ambang ini tidak memakai data kejadian.
- **Ambang beku** = ambang setara dari semua jendela bagian A, dipakai apa adanya di bagian B (nilainya di bagian 8). Di bagian B aturan-aturan itu tidak lagi menyala sama sering; frekuensi yang sebenarnya dilaporkan di sampingnya.
- **Ambang periode ini** = ambang setara yang diturunkan dari jendela periode yang dianalisis itu sendiri, supaya perbandingannya tetap pada frekuensi yang sama. Di bagian A keduanya sama.
- Yang dilaporkan untuk tiap aturan: bagian jendela kasus yang menyala, bagian jendela rujukan yang menyala (dirata-rata per kasus), selisihnya dengan selang 95%, bagian semua jendela yang menyala, dan selisih bagian jendela kasus yang menyala terhadap aturan acuan pada kasus yang sama, dengan selang 95% (klaster tanggal).

**Menurut waktu terbit.** AUC `hujan_3hari`, `ar3_bilews`, dan `bilews_op` di kelima terbitan (4.3).

## 7. Analisis pelengkap dan sensitivitas

Semuanya dilaporkan apa pun hasilnya dan tidak mengubah putusan.

- AUC semua skor di 4.2 pada terbitan utama, dan selisih AUC pada kasus yang sama: pemicu − hujan 1 hari, pemicu − CEWS, pemicu − level v1.0.
- AUC `skor_pemicu`, `hujan_1hari`, `level_v1`, dan `level_v02` di kelima terbitan (4.3).
- Seberapa sering indikasi menyala, untuk `level_v1` dan `level_v02` pada ambang ≥ 1 (Waspada) dan ≥ 2 (Siaga): bagian jendela kasus yang menyala, bagian jendela rujukan yang menyala (dirata-rata per kasus), selisihnya, dan bagian dari semua jendela (489 satuan × semua hari di periode itu) yang menyala.
- Sensitivitas, masing-masing untuk `skor_pemicu`, `level_v1`, dan `level_v02`:
  - sel dari sekurangnya 1 penerbit, dan dari sekurangnya 3 penerbit;
  - jeda episode 7 hari;
  - jendela 1 hari (hanya tanggal awal) dan 3 hari (tanggal awal dan dua hari sebelumnya), dengan terbitan utama yang didefinisikan sama;
  - tanpa satuan gabungan kabupaten + kota;
  - per bulan, dan per pulau bila kasusnya sekurangnya 10;
  - tiap tanggal awal diberi bobot yang sama (hanya `skor_pemicu`);
  - episode yang lolos audit manual (3.4), setelah lembarnya diisi.
- **Kendali negatif**: akhir jendela tiap kasus diganti hari acak di bulan dan satuan yang sama yang jendelanya bersih dari berita, 200 kali (seed 20261207). AUC `skor_pemicu` yang diharapkan 0,5.
- Sejak versi 1.1: pembanding tambahan (4.4) dengan pelengkap di 6.1. Untuk bagian B dihitung langkah `uji`. Untuk bagian A ditulis langkah `pembanding` ke berkas tersendiri (`results/rq_l4_pembanding.md` dan `.csv`), supaya hasil bagian A yang sudah dilaporkan tidak berubah; angka itu eksploratif (bagian 10.1).

## 8. Bagian B: bulan-bulan berikutnya

- Kasus: episode yang berawal sejak 1 Desember 2026, disusun dengan kode yang sama.
- Analisis pertama memuat Desember 2026 dan dijalankan pada atau setelah 3 Januari 2027. Tiap analisis berikutnya menambah bulan kalender yang sudah lengkap dan dijalankan pada atau setelah tanggal 3 bulan sesudahnya, supaya berita untuk hari-hari terakhir sudah terekam. Hasilnya dilaporkan gabungan dan per bulan.
- Sebelum `uji --bagian b` dijalankan, daftar kejadian bagian B (`results/rq_l4_b_kejadian.csv` dan `rq_l4_b_inventaris.json`, yang mencatat commit arsipnya) dikomit dan di-push; skrip menolak berjalan tanpa itu. Lembar auditnya dibuat dengan cara yang sama.
- Skor, jendela, rujukan, hipotesis, dan aturan putusan sama dengan bagian A. Sejak 7 Desember 2026 pukul 01.38 WIB aplikasi menjalankan aturan v1.0, jadi untuk siklus yang direkam sesudah itu level yang terarsip adalah level v1.0 yang benar-benar dihitung saat itu, dan hitung ulang dicocokkan dengannya.
- Bila aturan aplikasi berganti versi lagi, skrip berhenti di pencocokan itu, dan kelanjutannya butuh versi baru protokol ini.
- Sejak versi 1.1, skor pembanding (4.4) dan pelengkap di 6.1 ikut dihitung untuk bagian B, untuk gabungan bulan yang sudah lengkap. Ambang beku, dari semua 28.851 jendela bagian A pada terbitan utama:

  | Aturan acuan | Jendela bagian A yang menyala | `skor_pemicu` | `hujan_3hari` | `ar3_bilews` | `hujan_1hari` |
  |---|---|---|---|---|---|
  | `level_v1` ≥ 1 | 6.026 (20,89%) | ≥ 2,737238 | ≥ 56,1 mm | ≥ 50,77 mm | ≥ 22,7 mm |
  | `bilews_op` ≥ 1 | 2.951 (10,23%) | ≥ 2,952391 | ≥ 73,3 mm | ≥ 66,198 mm | ≥ 29,9 mm |

  Nilai ini tertulis juga di `08_verifikasi_prakiraan.py` (`AMBANG_BEKU`). Langkah `pembanding` menghitungnya ulang dari arsip bagian A dan berhenti bila hasilnya berbeda.

## 9. Keterbatasan yang sudah diketahui

- Tanggal kejadian didekati dari tanggal terbit berita pertama. Jendela dua hari menampung berita yang terbit sehari setelah longsornya, tidak lebih. Audit manual mengukur seberapa sering itu meleset.
- Kab/kota diambil dari judul. Yang masih bisa salah: nama kecamatan atau kelurahan yang sama dengan nama kab/kota lain, judul yang menyebut banjir di satu tempat dan longsor di tempat lain, dan berita tanggapan atau lanjutan yang lolos saringan. Kesalahan seperti itu menukar kasus dengan hari biasa, jadi mendorong AUC ke arah 0,5.
- Sebagian berita kejadian menyebut hujan deras di judulnya. Longsor yang terjadi saat hujan deras lebih mungkin diberitakan sebagai kejadian baru daripada longsor kecil di hari kering; ini sifat inventaris berbasis berita mana pun.
- Liputan berita tidak merata: 59 dari 109 episode di Jawa, 29 di Sumatra, 16 di Bali dan Nusa Tenggara, 4 di Kalimantan, 1 di Papua, tidak ada dari Sulawesi dan Maluku. Hasilnya berlaku untuk longsor yang diberitakan.
- "Semua jendela yang menyala" mengukur seberapa sering indikasi muncul, bukan alarm palsu, karena longsor yang tidak diberitakan tidak terlihat.
- Tidak ada perbandingan antarwilayah (kab/kota mana yang kena pada hari yang sama); liputan yang tidak merata membuat perbandingan itu tidak bisa dipercaya.
- Bagian A bukan uji prospektif penuh untuk aturan v1.0: prakiraan hujannya terekam sebelum kejadian, tetapi level v1.0 dihitung belakangan. Model dan ambangnya dibekukan dari kejadian 2017–2021 sebelum data 2026 ini disentuh, dan protokol ini dikunci sebelum perbandingannya dihitung.
- Hujan "hari yang sudah lewat" di tiap berkas siklus berasal dari prakiraan jangka pendek model yang sama, bukan pengamatan.
- CEWS berlaku per dasarian dan produk dasarian I November 2026 tidak terarsip; perbandingan dengan CEWS hanya memakai baris yang produknya ada.
- Dengan sekitar 100 kasus, selang 95% untuk AUC skor kontinu selebar kira-kira ±0,10 (terlihat pada uji alur bertanggal acak, bagian 10). AUC di bawah kira-kira 0,60 tidak akan terbedakan dari 0,5, dan selisih antarskor yang lebih kecil dari itu tidak akan terlihat.

Ditambahkan pada versi 1.1:

- `bilews_op` adalah rekonstruksi ambang pada prakiraan ECMWF IFS, bukan keluaran sistem BILEWS (4.4). Ambang itu disusun untuk hujan satelit GPM. Hujan prakiraan model punya sebaran yang lain, jadi frekuensi menyala dan tangkapannya di sini tidak menggambarkan kinerja BILEWS yang berjalan.
- CEWS adalah peringatan curah hujan tinggi per dasarian untuk keperluan yang lebih luas, bukan produk longsor harian. Pembandingnya di sini hari lain di bulan yang sama, sering di dasarian yang sama. AUC CEWS yang dekat 0,5 menunjukkan bahwa produk sepuluh harian tidak dirancang untuk memilih hari, bukan bahwa produknya keliru.
- Skor pemicu, `hujan_3hari`, dan `ar3_bilews` dihitung dari tiga hari hujan yang sama dan urutannya hampir sama (korelasi peringkat 0,98 sampai 1,00 di semua jendela bagian A). Selisih kecil di antara ketiganya ditentukan oleh segelintir kasus.
- Menyamakan frekuensi menyala berarti menyamakan beban peringatan, bukan ketepatan. "Semua jendela yang menyala" tetap bukan alarm palsu.
- Untuk bagian A semua angka pembanding eksploratif (bagian 10.1).

## 10. Yang sudah diketahui ketika protokol ini dikunci

- Hasil RQ-L1 dan hasil tahap 1 RQ-L2/L3, termasuk AUC SIGAP-L pada kejadian 2022–2025 dan pada prakiraan lama 2024–2025.
- Jejak aturan v1.0 dan v0.2 pada arsip ini tanpa dihubungkan dengan kejadian: berapa kab/kota yang menyala per siklus (dihitung 7 Des 2026 sebelum v1.0 dipasang; rata-rata hari pertama 16,3% untuk v1.0 dan 2,8% untuk v0.2).
- Hitung ulang level v0.2 dari hujan terarsip sama dengan level terarsip di semua 273.448 sel kab/kota × hari dari 133 siklus. Hitung ulang level v1.0 juga sama dengan siklus pertama yang direkam di bawah aturan v1.0 (12Z 6 Des 2026, di luar periode bagian A): 2.056 sel, tidak ada yang berbeda.
- Dari arsip berita: jumlah di bagian 3.3, jumlah episode untuk enam gabungan definisi (penerbit ≥ 1, 2, 3 × jeda 3 dan 7 hari; 221, 187, 109, 99, 78, 72), sebaran per bulan, per satuan, dan per pulau, serta jumlah jendela rujukan per episode. Ambang 2 penerbit dan jeda 3 hari ditetapkan sebagai definisi utama sebelum jumlah episode itu dihitung; jumlah sel untuk ambang 1, 2, dan 3 sumber sudah terlihat lebih dulu.
- Sekitar 350 judul contoh dibaca untuk menyusun saringan 3.1 dan aturan lokasi 3.2, dalam empat putaran: label perekam, lalu tiga perbaikan (kata imbauan; berita lanjutan dan galian serta ekor nama situs dan ruas jalan; tujuan perjalanan, nama provinsi, dan singkatan Jakarta). Selama itu tidak ada data prakiraan atau indikasi yang dilihat bersama kejadian. Dari contoh terakhir diperkirakan beberapa dari tiap 30 episode masih salah lokasi atau merupakan berita tanggapan; audit 3.4 yang mengukurnya.
- Kendali negatif (bagian 7) sudah dijalankan sekali: AUC rata-rata 0,498 dari 200 pengacakan, simpangan baku 0,044, rentang 0,389–0,615. Ini memakai skor di hari acak tanpa berita, bukan di hari kejadian.
- Kode diuji dengan data buatan (`research/tests/`).
- Seluruh langkah `uji` juga dijalankan sekali pada data asli dengan tanggal kejadian diacak (cara yang sama dengan kendali negatif, satu pengacakan), untuk memastikan alurnya berjalan sampai selesai. Hasilnya seperti yang diharapkan dari data tanpa hubungan: AUC pemicu 0,49 [0,39; 0,60], skor lain 0,47–0,50, tidak ada hipotesis yang terdukung. Dari keluaran itu ikut terlihat angka yang tidak bergantung pada kejadian: 20,9% dari semua jendela dua hari berlevel Waspada ke atas menurut aturan v1.0 (6,5% Siaga ke atas) dan 3,7% menurut v0.2 (0,1%), serta bahwa CEWS hanya punya skor untuk sekitar 70 dari 101 kasus.
- Belum pernah dihitung: skor atau level apa pun di jendela kasus yang sebenarnya, dan perbandingan apa pun antara jendela kasus dan jendela rujukan.

### 10.1 Yang sudah diketahui ketika versi 1.1 ditulis (13 Des 2026)

- Semua hasil bagian A di `results/rq_l4_ringkasan.md`, dan hasil bagian A RQ-F dan RQ-H.
- Pembanding di 4.4 **sudah dihitung pada data bagian A** pada 13 Des 2026, di luar langkah `uji`, setelah hasil bagian A terbit. Pemeriksaan itu eksploratif dan mengikuti telaah pihak luar atas repositori ini. Yang terlihat, semuanya pada terbitan utama dan 101 kasus:
  - AUC: `hujan_3hari` 0,734 [0,630; 0,815], `ar3_bilews` 0,720 [0,614; 0,803], `bilews_op` 0,560 [0,513; 0,608]; di samping pemicu 0,721 dan hujan 1 hari 0,659.
  - Selisih AUC, klaster tanggal lalu klaster provinsi × bulan: pemicu − `hujan_3hari` −0,013 [−0,041; 0,016] dan [−0,040; 0,014], dengan selang 90% [−0,036; 0,011] dan [−0,035; 0,009]; pemicu − `ar3_bilews` 0,001 [−0,027; 0,029] dan [−0,020; 0,025]; pemicu − `bilews_op` 0,161 [0,090; 0,222] dan [0,111; 0,222]; `level_v1` − `bilews_op` 0,074 [0,026; 0,118] dan [0,035; 0,123]; `hujan_3hari` − `hujan_1hari` 0,075 [0,006; 0,135] dan [0,019; 0,130].
  - Pada frekuensi `level_v1` ≥ 1 (20,89% dari semua jendela), jendela kasus yang menyala dari 101: `level_v1` 46, `hujan_3hari` 47, `ar3_bilews` 45, `skor_pemicu` 40, `hujan_1hari` 36. Pada frekuensi `bilews_op` ≥ 1 (10,23%): `bilews_op` 24, `skor_pemicu` 25, `hujan_3hari` 24, `ar3_bilews` 23, `hujan_1hari` 19.
  - Korelasi peringkat di semua 28.851 jendela: pemicu dengan `hujan_3hari` 0,983 dan dengan `ar3_bilews` 0,987. Pemicu dan `hujan_3hari` memberi konkordansi yang sama pada 87 dari 101 kasus.
  - AUC di kelima terbitan, dari `12Z+0` sampai `12Z+2`: `hujan_3hari` 0,714; 0,734; 0,700; 0,687; 0,678. `ar3_bilews` 0,720; 0,720; 0,705; 0,690; 0,691. `bilews_op` 0,577; 0,560; 0,566; 0,577; 0,580.
- Pembanding, pasangan selisih, batas kesetaraan ±0,05, dan kedua aturan acuan ditetapkan sesudah angka-angka itu terlihat. Karena itu untuk bagian A semuanya eksploratif, dan bacaan kesetaraan hanya berlaku untuk bagian B.
- Ambang beku di bagian 8 dihitung dari semua jendela bagian A, tanpa data kejadian.
- Dari Desember 2026 yang sudah terlihat hanya hal yang tidak dihubungkan dengan kejadian: level yang direkam dan ditampilkan aplikasi sejak aturan v1.0 berjalan, dan berapa kab/kota yang berlevel Waspada ke atas per siklus. Berita longsor Desember direkam perekam seperti biasa.
- Belum pernah dilakukan: menyusun daftar kejadian bagian B, dan menghitung skor atau level apa pun di jendela kasus bagian B.

## 11. Reprodusibilitas

- Urutan: `08_verifikasi_prakiraan.py inventaris` → `siklus` → `uji`. Langkah `inventaris` hanya membaca berita; `siklus` hanya membaca prakiraan; `uji` menggabungkannya.
- `uji` menyusun ulang daftar kejadian dari arsip pada commit yang tercatat dan berhenti bila hasilnya tidak sama dengan daftar yang dikomit.
- `uji` membandingkan hasilnya dengan berkas hasil yang sudah ada dan menolak menimpanya bila ada angka lama yang berubah. Baris baru boleh bertambah, misalnya setelah lembar audit diisi.
- Seed tetap: bootstrap 20260927; urutan lembar audit dan kendali negatif 20261207.
- Keluaran: `results/rq_l4_ringkasan.md` dan `.csv` (semua angka), `results/rq_l4_kasus.csv` (skor per kasus pada terbitan utama). Keluaran mencatat commit protokol, commit daftar kejadian, dan commit arsip.
- Sejak versi 1.1, bagian A: `08_verifikasi_prakiraan.py pembanding` menulis `results/rq_l4_pembanding.md`, `.csv`, dan `rq_l4_pembanding_kasus.csv` (skor pembanding tiap kasus pada terbitan utama). Langkah itu butuh kunci yang sama dengan `uji`, tidak menyentuh berkas hasil `uji`, dan menolak menimpa hasilnya sendiri bila ada angka yang berubah.
- Sejak versi 1.1, bagian B: pembanding ikut ditulis `uji --bagian b` ke ringkasan dan tabel per kasus bagian B.
- `research/tests/test_regresi_prakiraan.py` menghitung ulang seluruh analisis bagian A dari arsip pada commit yang tercatat dan membandingkannya dengan hasil yang dikomit: tidak ada angka yang berubah dan tidak ada baris yang bertambah. Uji itu dijalankan dengan `SIGAP_UJI_ARSIP=1`.

## 12. Riwayat versi

- **1.0 (7 Des 2026)**: versi awal. Dikunci di commit `03f8b25b7`; hasil bagian A dihitung di bawah versi ini.
- **1.1 (13 Des 2026)**: menambah pembanding hujan tiga hari dan BILEWS (4.4), pelengkap yang ditetapkan sebelumnya untuk bagian B termasuk batas kesetaraan dan perbandingan pada frekuensi menyala yang sama (6.1), ambang beku (8), keterbatasan terkait (9), catatan apa yang sudah diketahui (10.1), dan langkah `pembanding` (11). Alasannya: setelah hasil bagian A terbit, pemeriksaan eksploratif tidak menemukan perbedaan antara skor pemicu dan jumlah hujan tiga hari biasa pada data itu, dan versi 1.0 tidak punya pembanding tiga hari. Tidak berubah: pertanyaan, data, daftar kejadian bagian A, jendela, rujukan, hipotesis H4a dan H4b, aturan putusannya, dan semua angka bagian A yang sudah dilaporkan. Aturan aplikasi tidak diubah.
