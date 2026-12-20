# Protokol Analisis RQ-F — Indikasi banjir SIGAP pada prakiraan yang terekam, musim hujan 2026

**Versi 1.1, 13 Desember 2026.** Versi 1.0 dikunci pada 7 Desember 2026 (commit `516562b00`), sebelum skor atau level indikasi di hari banjir 2026 dibandingkan dengan hari lain; hipotesis dan hasil bagian A (Oktober–November 2026) dihitung di bawah versi itu dan tidak berubah, begitu juga keputusan untuk aplikasi (bagian 8). Versi 1.1 menambah satu pembanding dan cara bacanya (bagian 4.4, 6.1, dan 9). Versi ini ditulis sesudah hasil bagian A terlihat, sebelum pembanding itu dihitung pada kejadian banjir mana pun, dan sebelum daftar kejadian bagian B disusun (bagian 11.1). Commit git yang memuat file ini menjadi cap waktunya. Langkah `uji --bahaya banjir` dan `pembanding --bahaya banjir` di `08_verifikasi_prakiraan.py` menolak berjalan sebelum file ini, daftar kejadian (`results/rq_f_kejadian.csv`, `results/rq_f_inventaris.json`), dan berkas berita yang dibekukan (`results/rq_f_berita.jsonl.gz`) dikomit tanpa perubahan dan commit itu ada di `origin/main`. Perubahan setelah hasil terlihat hanya boleh dibuat sebagai versi baru, disertai alasan dan catatan apa yang berubah.

Protokol ini memakai rancangan, kode, dan ukuran yang sama dengan [`PROTOKOL_LONGSOR_PROSPEKTIF.md`](PROTOKOL_LONGSOR_PROSPEKTIF.md) (RQ-L4). Yang berbeda disebut di bagian 1; selebihnya aturan RQ-L4 berlaku apa adanya. Apa saja yang sudah diketahui ketika protokol ini ditulis ada di bagian 11; untuk versi 1.1, di bagian 11.1.

## 1. Pertanyaan

Aplikasi menampilkan indikasi banjir per kab/kota dari aturan yang belum pernah dikalibrasi: kategori hujan harian BMKG (lebat ≥ 50 mm, sangat lebat ≥ 100 mm, ekstrem ≥ 150 mm) dikalikan kelas bahaya banjir InaRISK. Untuk longsor, aturan serupa sudah diganti pemicu SIGAP-L (hujan hari itu dan dua hari sebelumnya), yang pada RQ-L4 membedakan hari longsor dari hari lain bila digerakkan prakiraan yang terekam.

- **RQ-F.** Kalau dihitung dari prakiraan hujan yang direkam saat itu juga, apakah pemicu SIGAP-L, tanpa dilatih ulang untuk banjir, membedakan hari-hari banjir dari hari lain di kab/kota yang sama pada musim hujan 2026? Dan apakah calon aturan banjir yang memakai pemicu itu membedakannya lebih baik daripada aturan banjir yang sekarang berjalan?

Analisisnya dua bagian, seperti RQ-L4. **Bagian A** (Oktober–November 2026) dijalankan sekarang. **Bagian B** (mulai Desember 2026) memakai cara yang sama pada bulan-bulan berikutnya (bagian 9).

Yang berbeda dari RQ-L4:

1. Kejadiannya banjir, dari berita banjir. Berita banjir baru direkam perekam sejak Desember 2026, jadi untuk bagian A judul beritanya diambil mundur dari Google News dan dibekukan di repo (bagian 2).
2. Skor dihitung di titik pantau banjir tiap kab/kota, dengan kelas bahaya banjirnya (bagian 4).
3. "Level baru" di sini adalah **calon aturan** yang belum pernah berjalan di aplikasi; "level lama" adalah **aturan yang berjalan**, yaitu level banjir yang waktu itu benar-benar ditampilkan.
4. Ada satu pembanding tambahan: ensemble ECMWF yang direkam pada waktu yang sama (bagian 4.2).
5. Aturan baca judul berita punya tambahan untuk banjir (bagian 3).
6. Hasil bagian A menentukan apakah calon aturan dipasang di aplikasi (bagian 8).

## 2. Data

| Komponen | Sumber | Cara akses |
|---|---|---|
| Kejadian banjir Okt–Nov 2026 | Judul berita banjir dari Google News (bahasa Indonesia), diambil mundur pada 7 Des 2026 pukul 05.17–05.28 WIB dengan `recorder/scripts/berita-mundur.js`: empat ungkapan (`banjir`, `"banjir bandang"`, `banjir rendam`, `banjir terendam`), satu kueri per ungkapan per hari untuk 69 hari kueri (25 Sep–2 Des 2026), paling banyak 100 judul per kueri. Kab/kota yang disebut dan label jenis berita diberikan kode yang sama dengan perekam (`recorder/src/sources/berita-banjir.js`) | `results/rq_f_berita.jsonl.gz` (6.960 judul, sha256 `46ec7103…857e`) |
| Kejadian banjir sejak Des 2026 | Sumber perekam `berita-banjir`: ungkapan yang sama dengan `when:1d`, tiap ±3 jam | branch `arsip-data`, folder `berita-banjir/` |
| Prakiraan hujan dan level indikasi | Sama dengan RQ-L4: tiap siklus ECMWF IFS 00Z dan 12Z sejak 1 Okt 2026, hujan harian di 3.218 lokasi titik pantau dan level indikasi per kab/kota yang waktu itu dihitung, termasuk level banjir | branch `arsip-data`, folder `sigap-indikasi/` |
| Titik pantau banjir dan kelas bahaya | 1.401 titik di zona bahaya banjir InaRISK di 510 kab/kota (tiga titik di 422 kab/kota, dua di 47, satu di 41), dengan kelas bahayanya (1.375 tinggi, 26 sedang); daftar yang sama dengan yang dipakai aplikasi | `recorder/data/titik-pantau.json` |
| Peringatan hujan BMKG (CEWS) | Sama dengan RQ-L4 | branch `arsip-data`, folder `bmkg-cews/` |
| Ensemble hujan | Ringkasan 51 anggota ensemble ECMWF IFS 0,25° di satu titik tiap kab/kota, direkam sekali sehari pada run pertama setelah 15.00 WIB sejak 27 Sep 2026: untuk hari itu dan dua hari berikutnya, median, persentil ke-90, dan maksimum hujan harian (`recorder/src/sources/open-meteo-ens.js`). Lengkap untuk semua hari sampai 6 Des 2026 (514 kab/kota per hari) | branch `arsip-data`, folder `open-meteo-ens/` |

Bagian A memakai arsip pada commit `5b0aef1066327b3b3f10d2aa533683b75d41df9d` (6 Des 2026 18.45 UTC), commit yang sama dengan RQ-L4.

**Cap tanggal berita yang diambil mundur.** Google News mengembalikan berita lama kebanyakan hanya bertanggal: dari 6.960 judul, 1.515 punya jam terbit dan 5.445 bercap tepat tengah malam waktu Pasifik. Cap itu diperiksa pada 367 judul bertanggal-saja yang juga ada di arsip `berita-longsor/` (direkam langsung, berjam persis): cap tanggalnya sama dengan tanggal terbit WIB pada 355 judul (96,7%); 9 bercap sehari lebih awal, 1 dua hari lebih awal, dan 2 lebih lambat (3 dan 15 hari). Hasil pemeriksaan ini dihitung ulang oleh langkah `inventaris` dan tercatat di `results/rq_f_inventaris.json` (`cap_tanggal`). Jadi tanggal terbit dipakai seperti di RQ-L4, dengan jendela dua hari yang sama.

## 3. Kejadian dari berita

Kode dan urutannya sama dengan RQ-L4 bagian 3 (`sigap_riset/berita.py`): berita → sel (satuan wilayah × tanggal terbit WIB) → episode. Semua aturan di bawah ini ditetapkan dengan membaca judul, tanpa melihat data prakiraan atau indikasi (bagian 11).

### 3.1 Berita yang dihitung

Sebuah berita dihitung sebagai **laporan kejadian baru** bila:

1. berlabel `kejadian` (judulnya memuat kata kejadian banjir: rendam, genang, meluap, terjang, landa, kepung, hanyut, jebol, mengungsi, evakuasi, terdampak, dan sejenisnya; daftar lengkapnya `EVENT_WORDS` di `berita-banjir.js`), ditandai di Indonesia, dan tanggal terbitnya tercatat;
2. judulnya, setelah ekor nama situs dibuang seperti di RQ-L4, tidak memuat:
   - kata imbauan atau kesiapsiagaan (daftar yang sama dengan RQ-L4);
   - tanda berita lanjutan: daftar RQ-L4, ditambah tanda yang khas berita banjir, yaitu keadaan sesudahnya (surut, pascabanjir, posko, dapur umum, sanitasi, air bersih), bantuan ("bagi/untuk/kepada korban, warga, penyintas, pengungsi"), penanganan dan kebijakan (tangani, penanganan, atasi, pengendalian, cegah, solusi, penyebab, evaluasi, kajian, normalisasi, pengerukan, penyedotan, pompa, pembersihan, pembangunan, sodetan, kolam retensi, sumur resapan, janji, minta, desak, soroti, kritik, usul, target, koordinasi, rapat, bahas, prioritas, status, tetapkan, update, rekap), dan kilas balik (mengenang, refleksi). Daftar lengkapnya `LANJUTAN_BANJIR` di kode. Kata benda prasarana yang juga muncul sebagai sebab kejadian (drainase, waduk, bendungan) sengaja tidak dimasukkan;
   - tanda bahwa itu bukan banjir yang dimaksud indikasi ini: banjir rob, banjir lahar, nama "Banjir Kanal", tambang yang terendam, dan kata banjir sebagai kiasan ("banjir kritik", "banjir pesanan", dan sejenisnya; `BUKAN_BANJIR` di kode).

### 3.2 Satuan wilayah

Satuan wilayah (489 satuan dari 514 kab/kota) dan aturan penetapannya sama dengan RQ-L4 bagian 3.2, dengan dua tambahan untuk banjir:

- **Nama perairan.** Nama kab/kota yang langsung didahului kata sungai, kali, krueng, batang, bengawan, DAS, danau, waduk, atau bendungan tidak dihitung sebagai sebutan tempat. Sungai besar melewati beberapa kab/kota, dan "Sungai Kapuas meluap" di Kalimantan Barat bukan banjir di Kabupaten Kapuas, Kalimantan Tengah.
- **Singkatan kabupaten.** Selain singkatan kota di Jakarta, 68 singkatan nama kab/kota yang lazim di judul berita daerah ikut dihitung sebagai sebutan tempat (Tapteng, Pessel, Abdya, Rohil, Muratara, dan lain-lain; `SINGKATAN_KABUPATEN` di kode). Tanpa ini, judul "Tebing Samosir Longsor, Banjir Rendam Tapteng" terbaca sebagai banjir di Samosir. Singkatan yang juga kata biasa atau nama tempat lain tidak dimasukkan (loteng, palas, mitra, benteng, tala, bolmong, oku).

### 3.3 Sel dan episode

Sama dengan RQ-L4 bagian 3.3: sel dihitung bila laporan kejadian barunya datang dari sekurangnya **2 penerbit berbeda**; episode = rangkaian sel di satuan yang sama yang berselang paling banyak 3 hari; awal episode = tanggal sel pertamanya; satu episode adalah satu kasus. Periode bagian A: episode yang berawal 3 Oktober–30 November 2026.

Dengan aturan ini, dari 6.960 judul: 2.723 berlabel kejadian di Indonesia; 1.909 lolos saringan 3.1; terbentuk 575 sel, 253 di antaranya dari sekurangnya 2 penerbit; dan **115 episode** berawal di periode bagian A (36 Oktober, 79 November), di 73 satuan wilayah, pada 45 tanggal berbeda. Daftarnya dikomit bersama protokol ini (`results/rq_f_kejadian.csv`) dan tidak diubah lagi.

### 3.4 Audit manual

`results/rq_f_audit.csv` memuat ke-115 episode dalam urutan acak (seed 20261207) dengan judul dan tautan berita hari pertamanya; formulir isiannya dibuat di `research/data/prospektif/rq_f_audit.html`. Penilai manusia membuka beritanya dan mengisi: apakah itu banjir baru (`ya`/`tidak`), tanggal banjirnya mulai, dan apakah kab/kotanya benar. Lembar itu tidak memuat skor atau level. Sekurangnya 60 baris pertama dinilai; semuanya bila waktunya ada.

Seperti di RQ-L4, audit dipakai untuk melaporkan ketepatan daftar kejadian dan untuk satu analisis sensitivitas pada episode yang lolos ketiganya. Putusan hipotesis tidak menunggu audit dan tidak diubah olehnya.

## 4. Skor dari arsip prakiraan

### 4.1 Siklus dan tanggal

Sama dengan RQ-L4 bagian 4.1: 133 siklus 00Z dan 12Z untuk periode bagian A, tidak ada yang hilang.

### 4.2 Skor per kab/kota per hari

Dihitung dari hujan terarsip di `sigap_riset/indikasi.py` dengan cara yang sama seperti aplikasi. Untuk tiap **titik pantau banjir** pada hari prakiraan ke-k: P0 = hujan hari itu, P12 = jumlah hujan dua hari sebelumnya.

| Skor | Isi |
|---|---|
| `skor_pemicu` | 0,46149·ln(1+P0) + 0,380544·ln(1+P12): skor pemicu SIGAP-L dengan koefisien yang dibekukan untuk longsor, tidak diubah; nilai tertinggi di antara titik pantau banjir kab/kota itu |
| `level_v1` | **Calon aturan banjir**: tingkat pemicu (ambang 2,691682; 3,044819; 3,46699, juga tidak diubah) × kelas bahaya banjir titik itu, dengan matriks level yang sama dengan aturan longsor v1.0; level tertinggi di antara titik-titiknya (0–3) |
| `level_v02` | **Aturan banjir yang berjalan**: kategori hujan hari itu (≥ 50, ≥ 100, ≥ 150 mm) × kelas bahaya banjir; level tertinggi di antara titik-titiknya. Aturan ini sama di versi v0.2 dan v1.0 aplikasi, dan tidak memakai akumulasi 3 hari |
| `hujan_1hari` | P0 tertinggi di antara titik yang sama (mm) |
| `cews` | Level CEWS (0–3) kab/kota itu pada dasarian yang memuat hari itu, seperti di RQ-L4 |
| `ens_p90` | Persentil ke-90 hujan harian (mm) antaranggota ensemble di titik kab/kota itu, dari rekaman yang dibuat sekitar pukul 15.00 WIB sehari sebelum jendela mulai |

Empat kab/kota tanpa titik pantau banjir (Kepulauan Seribu, Bangli, Kepulauan Siau Tagulandang Biaro, Kota Ternate) selalu berlevel 0 di aplikasi dan begitu juga di sini; `skor_pemicu` dan `hujan_1hari`-nya dihitung dari titik pantau lainnya. Skor satuan gabungan = nilai tertinggi dari kedua anggotanya.

Hitung ulang `level_v02` dicocokkan dengan level banjir yang tersimpan di tiap siklus, dan uji tidak berjalan bila ada yang berbeda.

### 4.3 Jendela dan terbitan

Sama dengan RQ-L4 bagian 4.3: jendela kasus dua hari (tanggal awal episode dan sehari sebelumnya), skor jendela = nilai tertinggi dari kedua hari itu dari satu siklus yang sama, terbitan utama `00Z+1` (tersedia sekitar 13.40 WIB, 10 jam sebelum jendela mulai), dan empat terbitan lain sebagai pelengkap.

Skor ensemble memakai rekaman sehari sebelum jendela mulai, yang memuat kedua hari jendela; itu waktu keputusan yang sama dengan terbitan utama. Rekaman itu tidak menjangkau hari ketiga, jadi skor ensemble hanya dilaporkan untuk jendela dua hari.

### 4.4 Pembanding tambahan (versi 1.1)

Di versi 1.0 pembanding hujannya hujan satu hari dan persentil ke-90 ensemble satu hari, sedangkan pemicu yang diuji memakai hujan tiga hari. Supaya terlihat apakah yang bekerja adalah akumulasi tiga hari itu sendiri atau bentuk dan koefisien pemicunya, versi 1.1 menambah satu pembanding:

| Skor | Isi |
|---|---|
| `hujan_3hari` | P0 + P1 + P2 (mm) di titik pantau banjir: jumlah hujan hari itu dan dua hari sebelumnya (hari yang kosong dihitung 0), tanpa bobot dan tanpa logaritma; nilai tertinggi di antara titik pantau banjir kab/kota itu, dibulatkan ke 0,001 mm |

- Akumulasi beberapa hari adalah pembanding yang wajar untuk banjir: ia menggambarkan tanah dan sungai yang sudah terisi sebelum hujan hari itu.
- Ambang operasional BILEWS dan hujan efektifnya, yang ditambahkan untuk longsor di PROTOKOL_LONGSOR_PROSPEKTIF.md bagian 4.4, **tidak dipakai di sini**. Itu ambang longsor, bukan standar operasional banjir, dan belum ada dasar untuk memindahkannya ke banjir.
- Pembanding ini tidak dipakai aplikasi, dan aturan aplikasi tidak diubah oleh versi ini.

## 5. Rujukan

Sama dengan RQ-L4 bagian 5: jendela dua hari di satuan yang sama yang berakhir pada hari yang sama dalam pekan, di bulan kalender yang sama; dibuang bila ada berita banjir berlabel `kejadian` (tanpa saringan 3.1) yang menyebut satuan itu pada salah satu hari jendela atau sehari sesudahnya. Dari 115 episode, 111 punya sekurangnya satu jendela rujukan (26 punya satu, 28 dua, 36 tiga, 21 empat). Daftar rujukan tiap kasus ikut dikomit di `results/rq_f_kejadian.csv`.

## 6. Ukuran dan hipotesis

AUC berpasangan dan selang kepercayaannya sama dengan RQ-L4 bagian 6: bootstrap klaster 2.000 kali, seed 20260927, dengan dua cara klaster (tanggal awal; provinsi × bulan).

**Hipotesis**, keduanya pada terbitan utama dan jendela dua hari:

- **HFa (utama).** AUC `skor_pemicu` di titik pantau banjir lebih dari 0,5.
- **HFb.** AUC `level_v1` (calon aturan) lebih tinggi daripada AUC `level_v02` (aturan yang berjalan) pada kasus yang sama.

Sebuah hipotesis dinyatakan terdukung hanya bila batas bawah selang 95%-nya memenuhi syarat (di atas 0,5 untuk HFa, di atas 0 untuk HFb) pada **kedua** cara klaster. Angkanya dilaporkan apa pun hasilnya.

### 6.1 Pelengkap yang ditetapkan sebelumnya (versi 1.1)

Bukan hipotesis utama: putusan HFa dan HFb, dan keputusan di bagian 8, tidak bergantung padanya. Cara hitung dan cara bacanya sama dengan PROTOKOL_LONGSOR_PROSPEKTIF.md bagian 6.1; yang berlaku untuk banjir:

- **Selisih AUC** dengan selang 95% pada kedua cara klaster: pemicu − `hujan_3hari`, dan `hujan_3hari` − `hujan_1hari`. "Berbeda" hanya bila selang 95%-nya tidak memuat 0 pada kedua cara klaster, dengan arah yang sama; selain itu "tidak ditemukan perbedaan".
- **Kesetaraan** untuk pemicu − `hujan_3hari`: setara dalam batas ±0,05 bila selang 90% selisihnya seluruhnya di dalam (−0,05; +0,05) pada kedua cara klaster. Batas itu diambil dari RQ-L4 tanpa diubah, dan bacaan kesetaraan hanya berlaku untuk bagian B.
- **Perbandingan pada frekuensi menyala yang sama**, dengan satu aturan acuan: `level_v1` ≥ 1, yaitu Waspada ke atas menurut aturan banjir yang berjalan di aplikasi sejak v1.1. Skor yang diberi ambang setara: `skor_pemicu`, `hujan_3hari`, dan `hujan_1hari`. Ambang beku diturunkan dari semua jendela bagian A (nilainya di bagian 9); ambang periode ini dari jendela periode yang dianalisis.
- AUC `hujan_3hari` di kelima terbitan.

Untuk bagian B semuanya dihitung langkah `uji --bahaya banjir`. Untuk bagian A ditulis langkah `pembanding --bahaya banjir` ke berkas tersendiri (`results/rq_f_pembanding.md` dan `.csv`), supaya hasil bagian A yang sudah dilaporkan tidak berubah. Angka bagian A itu retrospektif: pembanding dan cara bacanya ditetapkan sebelum dihitung, tetapi pada data yang hasil utamanya sudah diketahui (bagian 11.1).

## 7. Analisis pelengkap dan sensitivitas

Semuanya dilaporkan apa pun hasilnya dan tidak mengubah putusan.

- AUC semua skor di 4.2 pada terbitan utama, dan selisih AUC pada kasus yang sama: pemicu − hujan 1 hari, pemicu − CEWS, pemicu − level calon aturan, pemicu − ensemble.
- AUC `skor_pemicu`, `hujan_1hari`, `level_v1`, dan `level_v02` di kelima terbitan.
- Seberapa sering indikasi menyala, untuk `level_v1` dan `level_v02` pada ambang ≥ 1 (Waspada) dan ≥ 2 (Siaga): di jendela kasus, di jendela rujukan, selisihnya, dan di semua jendela (489 satuan × semua hari di periode itu).
- Sensitivitas, masing-masing untuk `skor_pemicu`, `level_v1`, dan `level_v02`:
  - yang sama dengan RQ-L4: sel dari sekurangnya 1 dan 3 penerbit; jeda episode 7 hari; jendela 1 hari dan 3 hari; tanpa satuan gabungan kabupaten + kota; per bulan; per pulau bila kasusnya sekurangnya 10; bobot sama per tanggal awal (hanya `skor_pemicu`); episode yang lolos audit manual;
  - **banjir bandang**: episode yang salah satu judul hari pertamanya menyebut "banjir bandang" atau "galodo", dan episode selebihnya, masing-masing bila kasusnya sekurangnya 10;
  - **bertepatan dengan longsor**: episode yang di satuan wilayah yang sama punya episode longsor RQ-L4 (`results/rq_l4_kejadian.csv`) yang awalnya berselang paling banyak 2 hari, dan episode selebihnya, masing-masing bila kasusnya sekurangnya 10. Dari 115 episode banjir, 24 bertepatan seperti itu.
- **Kendali negatif** seperti di RQ-L4: akhir jendela tiap kasus diganti hari acak di bulan dan satuan yang sama yang jendelanya bersih dari berita, 200 kali (seed 20261207). AUC `skor_pemicu` yang diharapkan 0,5.

## 8. Keputusan untuk aplikasi

- Bila **HFa dan HFb keduanya terdukung** pada bagian A, calon aturan dipasang di aplikasi sebagai aturan banjir versi berikutnya: level indikasi banjir = tingkat pemicu × kelas bahaya banjir, dengan koefisien, ambang, dan matriks yang sama seperti di 4.2. Keterangan aturannya menyebut bahwa pemicu itu dibekukan dari kejadian longsor dan untuk banjir baru diverifikasi pada kejadian Oktober–November 2026, bukan dikalibrasi.
- Bila salah satunya tidak terdukung, aturan banjir di aplikasi tidak diubah, dan hasilnya dilaporkan apa adanya.
- Indikasi hujan lebat tidak disentuh protokol ini.

## 9. Bagian B: bulan-bulan berikutnya

- Kasus: episode yang berawal sejak 1 Desember 2026, disusun dengan kode yang sama.
- Berita: rekaman langsung sumber `berita-banjir` sejak run pertamanya (jam terbitnya tercatat), ditambah berkas beku bagian A, ditambah pengisian mundur untuk hari-hari antara 3 Desember 2026 dan hari pertama rekaman langsung yang penuh. Pengisian itu dibuat dengan skrip yang sama dan dibekukan di `results/rq_f_b_berita.jsonl.gz` ketika inventaris bagian B disusun. Berita yang ada di rekaman langsung dan di berkas beku dipakai dari rekaman langsung.
- Analisis pertama memuat Desember 2026 dan dijalankan pada atau setelah 3 Januari 2027; tiap analisis berikutnya menambah bulan kalender yang sudah lengkap, seperti di RQ-L4 bagian 8.
- Sebelum `uji --bahaya banjir --bagian b` dijalankan, daftar kejadian bagian B (`results/rq_f_b_kejadian.csv`, `rq_f_b_inventaris.json`) dan berkas beku tambahannya dikomit dan di-push; skrip menolak berjalan tanpa itu.
- Skor, jendela, rujukan, hipotesis, dan aturan putusan sama dengan bagian A. Rekaman langsung memuat lebih banyak judul per hari daripada pengisian mundur, jadi jumlah episode per bulan di bagian B tidak bisa dibandingkan langsung dengan bagian A.
- Bila calon aturan dipasang (bagian 8), level banjir yang terarsip sesudah itu adalah level calon aturan yang benar-benar dihitung saat itu, dan hitung ulang dicocokkan dengannya menurut versi aturan tiap siklus. Bila skrip bertemu versi aturan yang belum dikenalnya, ia berhenti di pencocokan itu.
- Sejak versi 1.1, pembanding `hujan_3hari` (4.4) dan pelengkap di 6.1 ikut dihitung untuk bagian B, untuk gabungan bulan yang sudah lengkap. Ambang beku, dari semua 28.851 jendela bagian A pada terbitan utama, tanpa data kejadian:

  | Aturan acuan | Jendela bagian A yang menyala | `skor_pemicu` | `hujan_3hari` | `hujan_1hari` |
  |---|---|---|---|---|
  | `level_v1` ≥ 1 | 4.856 (16,83%) | ≥ 2,692068 | ≥ 53,517 mm | ≥ 21,3 mm |

  Nilai ini tertulis juga di `08_verifikasi_prakiraan.py` (`AMBANG_BEKU`). Langkah `pembanding --bahaya banjir` menghitungnya ulang dari arsip bagian A dan berhenti bila hasilnya berbeda.

## 10. Keterbatasan yang sudah diketahui

- Semua keterbatasan RQ-L4 bagian 9 tentang tanggal terbit, lokasi dari judul, liputan yang tidak merata, dan arti "semua jendela yang menyala" berlaku juga di sini.
- Berita bagian A diambil mundur, paling banyak 100 judul per kueri per hari. Pada hari yang beritanya didominasi satu banjir besar (10 Oktober: 56 judul tentang Kota Padang), banjir yang lebih kecil di tempat lain bisa tidak ikut terambil. Yang hilang adalah kasus, dan hari rujukan bisa memuat banjir yang tidak terlihat; keduanya mendorong AUC ke arah 0,5.
- Cap tanggal berita yang diambil mundur meleset pada sekitar 3% judul (bagian 2), kebanyakan sehari lebih awal. Kiriman media sosial yang ikut terindeks (43 judul) lebih sering meleset; aturan penerbit tidak dibedakan untuk mereka, supaya definisi kejadian tetap sama dengan RQ-L4.
- Banjir tidak selalu disebabkan hujan di tempat itu. Banjir kiriman dari hujan di hulu (kab/kota lain), pasang laut yang tidak disebut "rob" di judul, tanggul jebol, dan saluran yang tersumbat ikut terhitung sebagai kejadian, padahal skor hanya melihat hujan di titik pantau banjir kab/kota itu sendiri.
- Liputan: 72 dari 115 episode di Sumatra (38 di Aceh, 14 di Sumatera Utara, 11 di Sumatera Barat), 29 di Jawa, 9 di Kalimantan, 4 di Bali dan Nusa Tenggara, 1 di Papua, tidak ada dari Sulawesi dan Maluku. Hasilnya berlaku untuk banjir yang diberitakan, dan terutama untuk Sumatra bagian utara dan barat.
- Koefisien dan ambang pemicu dibekukan dari kejadian longsor. Aturan yang dikalibrasi khusus untuk banjir mungkin lebih baik; protokol ini hanya menguji apakah pemicu yang sudah ada bisa dipakai apa adanya.
- Hampir semua titik pantau banjir berkelas bahaya tinggi (1.375 dari 1.401), jadi pada tingkat kab/kota level banjir praktis ditentukan hujannya saja; kelas bahaya tidak ikut membedakan.
- Skor ensemble diambil di satu titik per kab/kota pada grid 0,25°, bukan di titik pantau banjir; perbandingannya dengan pemicu mencampur perbedaan model dan perbedaan titik.
- Periode dan arsip prakiraannya sama dengan RQ-L4, dan 24 dari 115 episode banjir bertepatan dengan episode longsor RQ-L4. Hasil di sini bukan bukti yang berdiri sendiri dari RQ-L4; analisis sensitivitas tanpa episode yang bertepatan menunjukkan seberapa jauh hasilnya bergantung pada kejadian yang sama.
- Bagian A bukan uji prospektif untuk calon aturan: prakiraan hujannya terekam sebelum kejadian, tetapi level calon aturan dihitung belakangan.
- Dengan sekitar 100 kasus, selang 95% untuk AUC skor kontinu selebar kira-kira ±0,10.

Ditambahkan pada versi 1.1:

- Hampir semua titik pantau banjir berkelas bahaya tinggi, jadi `level_v1` ≥ 1 praktis sama dengan tingkat pemicu ≥ 1. Ambang setara `skor_pemicu` di bagian 9 (2,692068) hampir sama dengan ambang tingkat pemicu pertama (2,691682). Perbandingan aturan acuan dengan `skor_pemicu` pada ambang setaranya karena itu hampir tidak memberi informasi baru; yang informatif adalah perbandingannya dengan `hujan_3hari` dan `hujan_1hari`.
- `hujan_3hari` dihitung di titik pantau banjir kab/kota itu sendiri, seperti skor lainnya. Banjir kiriman dari hujan di hulu tetap tidak terwakili.
- Menyamakan frekuensi menyala berarti menyamakan beban peringatan, bukan ketepatan. "Semua jendela yang menyala" tetap bukan alarm palsu.
- Angka pembanding bagian A retrospektif, dan periodenya sama dengan RQ-L4, yang pembanding serupanya sudah terlihat (bagian 11.1).

## 11. Yang sudah diketahui ketika protokol ini dikunci

- Semua hasil RQ-L1 sampai RQ-L4, termasuk hasil RQ-L4 bagian A pada arsip prakiraan dan periode yang sama (AUC pemicu untuk longsor 0,721; level v1.0 lebih baik daripada v0.2).
- Jejak kedua aturan banjir pada arsip ini tanpa dihubungkan dengan kejadian: pada hari prakiraan pertama, rata-rata 13,5% kab/kota berlevel Waspada ke atas menurut calon aturan dan 0,7% menurut aturan yang berjalan.
- Hitung ulang level banjir dari hujan terarsip sama dengan level banjir terarsip di semua 273.448 sel kab/kota × hari dari 133 siklus.
- Dari berita: jumlah di bagian 3.3; jumlah episode untuk enam gabungan definisi (penerbit ≥ 1, 2, 3 × jeda 3 dan 7 hari: 248, 194, 115, 102, 75, 70); sebaran per bulan, per satuan, dan per pulau; jumlah jendela rujukan per episode; jumlah episode yang bertepatan dengan episode longsor; dan hasil pemeriksaan cap tanggal. Ambang 2 penerbit, jeda 3 hari, jendela 2 hari, dan terbitan utama diambil dari RQ-L4 tanpa diubah.
- Aturan baca judul di bagian 3 disusun dalam dua putaran. Putaran pertama memakai daftar kata awal: semua judul hari pertama dari 116 episode yang terbentuk dibaca (sekitar 530 judul), ditambah sekitar 60 judul contoh yang tersaring. Dari situ dibuat empat perbaikan: nama perairan, singkatan kabupaten, tambang yang terendam dan berita bantuan, dan kata benda prasarana dikeluarkan dari tanda berita lanjutan. Putaran kedua membaca sekitar 40 judul contoh dan episode yang berubah (6 hilang, 5 baru). Selama itu tidak ada data prakiraan atau indikasi yang dilihat bersama kejadian.
- Pemeriksaan sepintas pada judul yang menuliskan tanggal kejadiannya: dari 20 kiriman media sosial seperti itu, 5 bercap sehari lebih awal daripada tanggal di judulnya.
- Kendali negatif (bagian 7) sudah dijalankan sekali: AUC rata-rata 0,500 dari 200 pengacakan, simpangan baku 0,039, rentang 0,411–0,628. Ini memakai skor di hari acak tanpa berita, bukan di hari kejadian.
- Seluruh langkah `uji` dijalankan sekali pada data asli dengan tanggal kejadian diacak (satu pengacakan), untuk memastikan alurnya berjalan sampai selesai. Hasilnya seperti yang diharapkan dari data tanpa hubungan: AUC pemicu 0,52 [0,42; 0,61], skor lain 0,46–0,50, tidak ada hipotesis yang terdukung. Dari keluaran itu ikut terlihat angka yang tidak bergantung pada kejadian: 16,8% dari semua jendela dua hari berlevel Waspada ke atas menurut calon aturan (3,6% Siaga ke atas) dan 0,7% menurut aturan yang berjalan (0,0%); CEWS punya skor untuk sekitar 70 dari 100 kasus, ensemble untuk semuanya.
- Kode diuji dengan data buatan (`research/tests/`), dan setelah kode bersama diperluas untuk banjir, hasil RQ-L4 bagian A dihitung ulang dan sama persis di semua 72 baris.
- Belum pernah dihitung: skor atau level apa pun di jendela kasus banjir yang sebenarnya, dan perbandingan apa pun antara jendela kasus dan jendela rujukan.

### 11.1 Yang sudah diketahui ketika versi 1.1 ditulis (13 Des 2026)

- Semua hasil bagian A RQ-F di `results/rq_f_ringkasan.md`, termasuk bahwa pemicu tidak lebih baik daripada hujan satu hari (selisih −0,025 [−0,082; 0,034]) dan bahwa calon aturan sudah dipasang sebagai aturan banjir v1.1.
- Semua yang tertulis di PROTOKOL_LONGSOR_PROSPEKTIF.md bagian 10.1. Pada longsor, di periode dan arsip prakiraan yang sama, tidak ditemukan perbedaan antara pemicu dan jumlah hujan tiga hari (AUC 0,721 dan 0,734). 24 dari 115 episode banjir bertepatan dengan episode longsor itu.
- Ambang beku di bagian 9, dihitung dari semua jendela bagian A tanpa data kejadian banjir.
- **Belum pernah dihitung**: `hujan_3hari` di jendela kasus banjir mana pun, dan perbandingan apa pun yang melibatkannya pada kejadian banjir, di bagian A maupun bagian B.
- Dari Desember 2026 yang sudah terlihat hanya hal yang tidak dihubungkan dengan kejadian: level banjir yang direkam dan ditampilkan aplikasi sejak aturan v1.1 berjalan, dan berapa kab/kota yang berlevel Waspada ke atas per siklus. Judul berita banjir Desember direkam perekam sejak 7 Des 2026 dan diisi mundur untuk 3–6 Des 2026; belum disusun menjadi daftar kejadian.

## 12. Reprodusibilitas

- Berita bagian A: `node recorder/scripts/berita-mundur.js --dari 2026-09-25 --sampai 2026-12-02 --keluar research/data/arsip-mundur` (dari root repo; butuh `npm ci` di `recorder/`). Hasil pencarian Google News untuk hari yang sama bisa berubah dari waktu ke waktu, jadi yang dipakai analisis adalah berkas beku yang dikomit, bukan hasil pengambilan ulang.
- Urutan: `08_verifikasi_prakiraan.py inventaris --bahaya banjir` → `siklus --bahaya banjir` → `uji --bahaya banjir`. Langkah `inventaris` hanya membaca berita (dan membekukannya bila berita yang diambil mundur ada di komputer itu); `siklus` hanya membaca prakiraan; `uji` menggabungkannya.
- `uji` menyusun ulang daftar kejadian dari berkas beku dan berhenti bila hasilnya tidak sama dengan daftar yang dikomit; ia juga menolak menimpa hasil lama bila ada angka yang berubah.
- Seed tetap: bootstrap 20260927; urutan lembar audit dan kendali negatif 20261207.
- Keluaran: `results/rq_f_ringkasan.md` dan `.csv` (semua angka), `results/rq_f_kasus.csv` (skor per kasus pada terbitan utama). Keluaran mencatat commit protokol, commit daftar kejadian, dan commit arsip.
- Sejak versi 1.1, bagian A: `08_verifikasi_prakiraan.py pembanding --bahaya banjir` menulis `results/rq_f_pembanding.md`, `.csv`, dan `rq_f_pembanding_kasus.csv`. Langkah itu butuh kunci yang sama dengan `uji`, tidak menyentuh berkas hasil `uji`, dan menolak menimpa hasilnya sendiri bila ada angka yang berubah. Untuk bagian B pembanding ikut ditulis `uji --bahaya banjir --bagian b`.
- `research/tests/test_regresi_prakiraan.py` menghitung ulang seluruh analisis bagian A dari arsip pada commit yang tercatat dan membandingkannya dengan hasil yang dikomit (dijalankan dengan `SIGAP_UJI_ARSIP=1`).

## 13. Riwayat versi

- **1.0 (7 Des 2026)**: versi awal. Dikunci di commit `516562b00`; hasil bagian A dihitung di bawah versi ini.
- **1.1 (13 Des 2026)**: menambah pembanding jumlah hujan tiga hari (4.4), pelengkap yang ditetapkan sebelumnya termasuk batas kesetaraan dan perbandingan pada frekuensi menyala yang sama (6.1), ambang beku (9), keterbatasan terkait (10), catatan apa yang sudah diketahui (11.1), dan langkah `pembanding` (12). Alasannya: PROTOKOL_LONGSOR_PROSPEKTIF.md versi 1.1 menambah pembanding tiga hari untuk longsor, dan aturan banjir memakai pemicu yang sama; tanpa pembanding itu tidak terlihat apakah yang bekerja adalah akumulasi tiga harinya atau bentuk pemicunya. Ambang operasional BILEWS tidak ditambahkan untuk banjir. Tidak berubah: pertanyaan, data, berkas berita beku, daftar kejadian bagian A, jendela, rujukan, hipotesis HFa dan HFb, aturan putusannya, keputusan untuk aplikasi, dan semua angka bagian A yang sudah dilaporkan. Aturan aplikasi tidak diubah.
