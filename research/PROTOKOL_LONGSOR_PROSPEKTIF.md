# Protokol Analisis RQ-L4 — Indikasi longsor SIGAP pada prakiraan yang terekam, musim hujan 2026

**Versi 1.0, 7 Desember 2026.** Dikunci sebelum skor atau level indikasi di hari kejadian 2026 dibandingkan dengan hari lain. Commit git yang memuat file ini menjadi cap waktunya. Langkah `uji` di `08_verifikasi_prakiraan.py` menolak berjalan sebelum file ini dan daftar kejadian (`results/rq_l4_kejadian.csv`, `results/rq_l4_inventaris.json`) dikomit tanpa perubahan dan commit itu ada di `origin/main`. Perubahan setelah hasil terlihat hanya boleh dibuat sebagai versi baru, disertai alasan dan catatan apa yang berubah.

Protokol ini melanjutkan [`PROTOKOL_LONGSOR.md`](PROTOKOL_LONGSOR.md) (RQ-L2/L3). Model SIGAP-L, cara menghitung AUC berpasangan, dan bootstrap klaster di sana tetap berlaku kecuali disebut lain di sini. Apa saja yang sudah diketahui ketika protokol ini ditulis ada di bagian 10.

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

## 8. Bagian B: bulan-bulan berikutnya

- Kasus: episode yang berawal sejak 1 Desember 2026, disusun dengan kode yang sama.
- Analisis pertama memuat Desember 2026 dan dijalankan pada atau setelah 3 Januari 2027. Tiap analisis berikutnya menambah bulan kalender yang sudah lengkap dan dijalankan pada atau setelah tanggal 3 bulan sesudahnya, supaya berita untuk hari-hari terakhir sudah terekam. Hasilnya dilaporkan gabungan dan per bulan.
- Sebelum `uji --bagian b` dijalankan, daftar kejadian bagian B (`results/rq_l4_b_kejadian.csv` dan `rq_l4_b_inventaris.json`, yang mencatat commit arsipnya) dikomit dan di-push; skrip menolak berjalan tanpa itu. Lembar auditnya dibuat dengan cara yang sama.
- Skor, jendela, rujukan, hipotesis, dan aturan putusan sama dengan bagian A. Sejak 7 Desember 2026 pukul 01.38 WIB aplikasi menjalankan aturan v1.0, jadi untuk siklus yang direkam sesudah itu level yang terarsip adalah level v1.0 yang benar-benar dihitung saat itu, dan hitung ulang dicocokkan dengannya.
- Bila aturan aplikasi berganti versi lagi, skrip berhenti di pencocokan itu, dan kelanjutannya butuh versi baru protokol ini.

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

## 11. Reprodusibilitas

- Urutan: `08_verifikasi_prakiraan.py inventaris` → `siklus` → `uji`. Langkah `inventaris` hanya membaca berita; `siklus` hanya membaca prakiraan; `uji` menggabungkannya.
- `uji` menyusun ulang daftar kejadian dari arsip pada commit yang tercatat dan berhenti bila hasilnya tidak sama dengan daftar yang dikomit.
- `uji` membandingkan hasilnya dengan berkas hasil yang sudah ada dan menolak menimpanya bila ada angka lama yang berubah. Baris baru boleh bertambah, misalnya setelah lembar audit diisi.
- Seed tetap: bootstrap 20260927; urutan lembar audit dan kendali negatif 20261207.
- Keluaran: `results/rq_l4_ringkasan.md` dan `.csv` (semua angka), `results/rq_l4_kasus.csv` (skor per kasus pada terbitan utama). Keluaran mencatat commit protokol, commit daftar kejadian, dan commit arsip.

## 12. Riwayat versi

- **1.0 (7 Des 2026)**: versi awal.
