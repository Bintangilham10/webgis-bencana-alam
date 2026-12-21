# Faktor Kerawanan Longsor: sumber, cara hitung, hasil, dan batas tafsir

Ditulis 15 Desember 2026. Dokumen ini menjelaskan fitur "Faktor Kerawanan Longsor": apa yang dihitung, dari data apa, dengan cara apa, dan apa yang tidak boleh disimpulkan darinya. Semua angka di bagian 4 dan 6 dibaca dari berkas hasil olah di `web/public/data/faktor/` (dibuat 15 Desember 2026 pukul 04.16 sampai 04.17 UTC) dan bisa dihitung ulang dari berkas yang sama.

Kode yang dirujuk:

- `server/scripts/build-faktor.js`: jalur olah (mengambil sumber, memotong, meringkas, menulis berkas).
- `server/src/risk/faktor-grid.js`: hitungan murni (grid, luas sel, pengisian poligon, lereng, pembaca GeoTIFF, tabulasi silang).
- `web/src/lib/faktor-wilayah.js`: pemuat berkas, warna, legenda, dan kalimat di antarmuka.
- Uji: `server/test/faktor-grid.test.js` dan `e2e/scripts/faktor-wilayah.test.mjs`.

Latar belakangnya (DAS Kuranji, bobot yang berbeda antarpublikasi, data terbuka per parameter) ada di [analisis-wilayah-tahap-2.md](analisis-wilayah-tahap-2.md) bagian 4.1 sampai 4.3.

## 1. Apa fitur ini, dan apa yang bukan

Fitur ini menyiapkan lima parameter fisik untuk satu kabupaten atau kota pada satu grid analisis yang dipotong di batas wilayahnya: kelas curah hujan, penutup lahan, geologi, kelompok tanah, dan kemiringan lereng. Untuk tiap parameter dihitung luas tiap kelas di dalam wilayah, lalu tiap kelas ditabulasi silang dengan kelas bahaya longsor InaRISK (tinggi, sedang, rendah, tanpa kelas). Hasilnya berkas statis per wilayah yang disajikan apa adanya oleh server.

Yang dikerjakan:

- Deskripsi tiap parameter: kelas apa saja yang ada, berapa km², berapa persen wilayah.
- Irisan deskriptif: dari luas tiap kelas, berapa km² yang jatuh di tiap kelas bahaya longsor InaRISK.
- Bagian tanpa data ditulis sebagai golongannya sendiri, dengan luasnya.

Yang tidak dikerjakan:

- **Tidak ada indeks berbobot.** Skor dan bobot tidak dijumlahkan menjadi kelas kerawanan baru. Alasannya ada di bagian 5.
- **Tidak ada pernyataan sebab-akibat.** Irisan menunjukkan dua peta yang berkelas tertentu di tempat yang sama. Ia tidak membuktikan bahwa satu parameter menyebabkan kelas bahayanya.
- **Bukan peta kerawanan baru.** Kelas bahaya tetap kelas InaRISK (BNPB). SIGAP tidak mengubah, menghaluskan, atau menggantinya.

Dua pesan dosen tentang hal ini, termasuk contoh infografis yang memuat tabel skor lima parameter, dibaca sebagai contoh cara menyajikan, bukan metode yang ditetapkan. Tabel skornya ditranskripsi di bagian 5 supaya terlihat bagian mana yang sudah bisa diisi dari data terbuka dan bagian mana yang belum.

## 2. Sumber data

Isi tabel ini diambil dari tabel `SUMBER` di `build-faktor.js` dan dari catatan olah di berkas hasil. "Tidak tercantum" berarti layanan sumbernya tidak menyebutkannya; "tidak dicatat" berarti kode SIGAP tidak mencatatnya.

| Parameter | Lembaga | Produk | Layanan | Skala atau resolusi | Periode | Lisensi | Catatan |
|---|---|---|---|---|---|---|---|
| Curah hujan | Badan Informasi Geospasial, Satu Peta (Sekretariat Kebijakan Satu Peta) | Peta Curah Hujan, poligon kelas berselang 500 mm | `https://kspservices.big.go.id/satupeta/rest/services/PUBLIK/SUMBER_DAYA_ALAM_DAN_LINGKUNGAN/MapServer/17` | tidak tercantum | tidak tercantum | tidak dicatat | Kolom metadata layanan berisi "-". Karena periodenya tidak diketahui, kelasnya tidak disebut hujan tahunan. |
| Penutup lahan | Badan Informasi Geospasial, Satu Peta | Peta Penutup Lahan (Rupabumi Indonesia) | `.../MapServer/0` | RBI 1:25.000 (Jawa Barat) dan 1:50.000 (Sumatera Barat), menurut kolom metadata | tidak tercantum | tidak dicatat | Penutup lahan, bukan penggunaan lahan. Kategori sumber dipakai apa adanya. |
| Geologi | Badan Geologi (Kementerian ESDM) melalui Satu Peta | Peta Geologi Indonesia skala 1:100.000 | `.../MapServer/8` | 1:100.000 | 2018 | tidak dicatat | Satuan ditampilkan dengan simbol dan nama dari atribut layanan. Tidak disederhanakan menjadi tipe batuan. Lihat bagian 6. |
| Kelompok tanah | ISRIC, World Soil Information | SoilGrids 2.0, kelompok tanah WRB paling mungkin (`MostProbable`) | `https://maps.isric.org/mapserv?map=/map/wrb.map` (WCS 1.0.0, format `GEOTIFF_INT16`) | sel 0,00208° (±230 m) | tidak dicatat | CC BY 4.0 | Hasil pemodelan global, bukan peta tanah hasil survei setempat. Kelompok WRB tidak dipadankan dengan nama tanah Indonesia. |
| Kemiringan lereng | Terrain Tiles (Mapzen, AWS Open Data); di Indonesia dari SRTM (NASA, USGS) | Elevasi Terrarium | `https://registry.opendata.aws/terrain-tiles/` | zoom 12, piksel ±38 m | SRTM, Februari 2000 | tidak dicatat | Lereng dihitung SIGAP (metode Horn) dan dinyatakan dalam persen. SRTM adalah model permukaan. |
| Kelas bahaya (pembanding, bukan parameter) | BNPB, InaRISK | Kelas bahaya tanah longsor | raster di basis data SIGAP (tabel `bahaya_raster`) | sel 0,005° (±550 m) | tidak dicatat di berkas faktor | tidak dicatat | Sama dengan yang dipakai Analisis Wilayah. |

Yang diperiksa pada 15 Desember 2026:

- **Satu Peta lapisan 17.** Kolom `crhhjn` berisi kelas seperti "1500 - 2000 mm". Kolom `metadata` berisi "-", jadi tidak ada periode, sumber, atau skala yang bisa dikutip. Di berkas hasil, daftar metadata faktor hujan kosong untuk ketiga wilayah.
- **Satu Peta lapisan 8.** Kolom `metadata` berisi `GEOLOGIINDONESIA_AR_100K_2018.xml` pada semua objek yang terambil (296, 23, dan 48 objek).
- **Satu Peta lapisan 0.** Kolom `METADATA` berisi `RBI25KPROVINSIJABAR` untuk Kabupaten Bandung dan Kota Bandung, dan `RBI50000PROVINSISUMATERABARAT` untuk Kota Padang. Jadi skala penutup lahan kedua provinsi itu tidak sama.
- **ISRIC WCS.** Grid asli lapisan WRB berlangkah 0,00208333° dengan pojok barat laut di 180° BB, 83,999167206° LU (`DescribeCoverage`); nilai kosongnya 255.
- **Terrain Tiles.** Zoom 12 memberi piksel 37,9 m di lintang Bandung dan 38,2 m di lintang Padang (tercatat di berkas hasil).

## 3. Cara hitung

### 3.1 Satu batas untuk semua lapisan

Batas wilayah diambil dari tabel `wilayah` di basis data SIGAP, yaitu batas yang sama dengan Analisis Wilayah. Semua parameter dan kelas InaRISK dipotong dengan poligon yang satu itu. Kotak pembatas hanya dipakai untuk mengambil data dari layanan, tidak untuk menghitung luas. Geometri batas (tujuh desimal), luas geodesiknya menurut PostGIS (`ST_Area` pada tipe `geography`), jumlah titik, jumlah bagian, dan sidik MD5-nya ikut ditulis ke berkas hasil, jadi berkas itu memuat sendiri batas yang dipakainya.

### 3.2 Grid analisis

- Sel berbentuk persegi dalam derajat (WGS84). Tepi grid selalu kelipatan bulat dari langkahnya, dan kotak pembatas wilayah dibulatkan keluar ke kelipatan itu. Akibatnya dua kali olah atas wilayah yang sama memberi grid yang sama.
- Langkah dipilih dari 0,0005°; 0,001°; 0,002°; 0,004°; 0,008°: yang terhalus dengan jumlah sel kotak pembatas tidak lebih dari 420.000. Batas ini menjaga ukuran berkas dan waktu olah. Bila tidak ada yang memenuhi, langkah terkasar dipakai. Bila selisih luas absolut mencapai 0,1%, pengolah mencoba sekali lagi dengan setengah langkah. Grid baru dipakai hanya bila selisih mengecil dan jumlah sel tetap paling banyak 420.000. Opsi `--langkah` mempertahankan pilihan pengguna.
- Kota Bandung mendapat langkah 0,0005° (sel ±55 m); Kabupaten Bandung dan Kota Padang 0,001° (sel ±111 m).

### 3.3 Aturan pusat sel

Tiap sel diwakili titik pusatnya. Sebuah sel masuk ke sebuah poligon bila pusatnya di dalam poligon itu.

- Pengisian memakai aturan genap-ganjil per poligon. Lubang tetap lubang, dan bagian yang terpisah (pulau) tetap terhitung. Kota Padang, misalnya, terdiri atas 21 bagian.
- Aturannya setengah terbuka: sebuah sisi dihitung untuk baris yang lintang pusatnya di selang (ymin, ymax], dan dalam satu baris sel terisi dari perpotongan kiri (termasuk) sampai perpotongan kanan (tidak termasuk). Pusat sel yang tepat di sisi bersama dua poligon bertetangga masuk ke tepat satu di antaranya.
- Topeng wilayah (sel yang pusatnya di dalam batas) dibuat sekali dan dipakai untuk semua parameter.

### 3.4 Luas

Luas tiap sel dihitung di elipsoid WGS84 dengan rumus luas pita lintang yang tepat, bukan pendekatan kosinus lintang. Luas sel hanya bergantung pada barisnya. Luas sebuah kelas adalah jumlah luas sel-selnya.

Luas dari grid adalah taksiran. Karena itu jumlah luas semua sel di dalam topeng dibandingkan dengan luas geodesik batasnya, dan selisihnya ditulis di berkas (`grid.selisih_persen`). Persen tiap kelas memakai luas grid sebagai penyebut, jadi kelas ditambah bagian tanpa data selalu berjumlah 100%.

### 3.5 Data kategori: tetangga terdekat

Kelas tidak pernah dirata-ratakan.

- **Poligon Satu Peta** (hujan, penutup lahan, geologi): tiap sel mengambil kategori poligon yang memuat pusatnya.
- **SoilGrids**: diminta tepat pada grid asli layanannya, tanpa resampling di server sumber. Tiap sel analisis mengambil nilai sel sumber yang memuat pusatnya. Nilai di luar 30 kelompok WRB (termasuk nilai kosong) menjadi tanpa data.
- **Kelas InaRISK**: tiap sel analisis mengambil kelas sel raster 0,005° yang memuat pusatnya. Karena sel analisis (55 sampai 111 m) jauh lebih halus daripada raster itu (±550 m), batas kelas bahaya di grid analisis tetap berundak mengikuti rasternya.

### 3.6 Lereng

- Elevasi diambil dari Terrain Tiles pada zoom 12. Bila sebuah wilayah membutuhkan lebih dari 140 ubin, zoom diturunkan (paling rendah 8). Ketiga wilayah di dokumen ini memakai zoom 12 (63, 9, dan 30 ubin).
- Lereng dihitung dengan metode Horn pada jendela 3 × 3 piksel, dengan ukuran piksel di tanah menurut lintangnya.
- Tiap sel analisis mengambil lereng di piksel yang memuat pusat selnya. Itu satu contoh per sel, bukan rata-rata seluruh sel. Pada sel 111 m kira-kira satu dari delapan sampai sembilan piksel yang terbaca; pada sel 55 m kira-kira satu dari dua.
- Satuan lereng adalah **persen**: 100 × beda tinggi ÷ jarak mendatar. Hubungannya dengan sudut: `slope_percent = 100 × tan(derajat)`. Lereng 45° adalah 100%, dan 8° adalah 14,05%, bukan 8%. Angka derajat tidak boleh dibaca sebagai persen.

Batas kelas, diputuskan secara eksplisit:

| Kelas | Batas (s = lereng dalam persen) | Label |
|---:|---|---|
| 1 | s < 8 | < 8% |
| 2 | 8 ≤ s < 15 | 8 – < 15% |
| 3 | 15 ≤ s < 30 | 15 – < 30% |
| 4 | 30 ≤ s ≤ 45 | 30 – 45% |
| 5 | s > 45 | > 45% |

Alasannya: tabel rujukan menulis "< 8" dan "> 45", jadi 8% masuk kelas kedua dan 45% masuk kelas keempat. Rujukan tidak memutuskan nilai yang tepat 15% dan 30% (kelasnya ditulis "8–15", "15–30", "30–45"). Di sini keduanya dimasukkan ke kelas yang lebih curam. Nilai yang bukan angka atau negatif menjadi tanpa data, bukan kelas 1.

Ringkasan medan (`medan` di berkas) adalah kuartil lereng dan elevasi dari sel-sel yang sama.

### 3.7 Mengambil poligon dari Satu Peta

- **Halaman menurut nomor objek, bukan offset.** Tiap halaman meminta objek bernomor lebih besar dari yang terakhir diterima, terurut naik, 1.000 objek per halaman. Kueri spasial berbasis offset bisa mengulang baris di tepi halaman.
- **Kotak besar dipecah.** Penutup lahan diambil dalam 3 × 3 kotak kecil, empat permintaan sekaligus. Objek yang muncul di dua kotak hanya disimpan sekali karena nomor objeknya sama. Jumlah yang dibuang dicatat (`objek_berulang_dibuang`: 412, 221, dan 111 untuk penutup lahan).
- **Geometri disederhanakan oleh layanan** sampai seperempat langkah sel (`maxAllowableOffset`), enam desimal.
- Tiap permintaan dicoba sampai empat kali. Sumber yang tetap gagal tidak menggagalkan wilayahnya: parameter itu ditulis berstatus `gagal` beserta sebabnya, dan antarmuka menampilkannya begitu.

### 3.8 Poligon sumber yang bertumpang tindih

Objek diisikan ke grid menurut nomor objeknya, dari yang terkecil. Bila dua objek berbeda kategori menutupi sel yang sama, objek bernomor terbesar yang tinggal. Urutan tetap ini membuat hasil dua kali olah sama. Tiap penimpaan dihitung di `sel_ditimpa`. Hitungan itu mencakup seluruh kotak grid (termasuk sel di luar batas wilayah) dan tidak menghitung tumpang tindih dua objek berkategori sama. Tidak diperiksa apakah tumpang tindih itu sudah ada di data sumber atau muncul dari penyederhanaan geometri di atas.

### 3.9 Tanpa data

Kode 0 berarti tanpa data. Ia dilaporkan sebagai golongannya sendiri (`tanpa_data`) dengan jumlah sel, luas, persen, dan tabulasi silangnya. Ia tidak pernah dimasukkan ke kelas lain dan tidak pernah diperlakukan sebagai skor nol. Hal yang sama berlaku untuk "tanpa kelas" pada InaRISK.

### 3.10 Tabulasi silang

Untuk tiap kelas parameter ditulis empat angka (`silang`): luasnya di kelas bahaya longsor InaRISK tinggi, sedang, rendah, dan tanpa kelas. Keempatnya berjumlah luas kelas itu, dan jumlah satu kolom atas semua kelas (ditambah tanpa data) sama dengan luas kelas bahaya itu di wilayah.

## 4. Hasil tiga wilayah

Dibaca dari `32.04.json`, `32.73.json`, dan `13.71.json`. Luas dalam km²; persen terhadap luas grid wilayah kecuali disebut lain.

| | Kabupaten Bandung (32.04) | Kota Bandung (32.73) | Kota Padang (13.71) |
|---|---:|---:|---:|
| Luas batas (geodesik) | 1.735,83 | 165,16 | 698,15 |
| Titik batas / bagian | 113 / 1 | 26 / 1 | 152 / 21 |
| Langkah sel | 0,001° (±111 m) | 0,0005° (±55 m) | 0,001° (±111 m) |
| Grid (kolom × baris) | 688 × 498 | 386 × 265 | 429 × 412 |
| Sel di dalam batas | 142.082 | 54.050 | 56.716 |
| Luas dari grid | 1.735,85 | 165,15 | 698,04 |
| Selisih grid terhadap geodesik | +0,001% | −0,005% | −0,017% |
| InaRISK longsor tinggi | 339,56 (19,56%) | 0,97 (0,59%) | 271,17 (38,85%) |
| InaRISK longsor sedang | 573,86 (33,06%) | 9,82 (5,95%) | 83,46 (11,96%) |
| InaRISK longsor rendah | 252,65 (14,56%) | 2,97 (1,80%) | 142,06 (20,35%) |
| InaRISK tanpa kelas | 569,78 (32,83%) | 151,39 (91,67%) | 201,35 (28,85%) |
| Kelas hujan terluas | 2000 - 2500 mm: 826,41 (47,61%) | 1500 - 2000 mm: 156,69 (94,88%) | 2500 - 3000 mm: 265,12 (37,98%) |
| Penutup lahan terluas | Perkebunan/Kebun: 439,59 (25,32%) | Permukiman dan Tempat Kegiatan: 124,92 (75,64%) | Hutan Rimba: 362,94 (51,99%) |
| Satuan geologi terluas (nama menurut atribut layanan) | Ql "Batugamping Terumbu": 565,52 (32,58%) | Qyt "Tuff Berbatuapung": 71,93 (43,56%) | QTau "Aliran Yang Tak Teruraikan": 207,05 (29,66%) |
| Kelompok tanah terluas | Cambisols: 768,10 (44,25%) | Cambisols: 148,28 (89,79%) | Cambisols: 566,22 (81,12%) |
| Kelas lereng terluas | < 8%: 508,80 (29,31%) | < 8%: 139,04 (84,19%) | < 8%: 190,08 (27,23%) |
| Lereng di atas 30% (kelas 4 dan 5) | 455,65 (26,25%) | 0,93 (0,56%) | 306,39 (43,89%) |
| Nilai tengah elevasi | 1.195 m | 693 m | 342 m |
| Nilai tengah lereng (Q1 sampai Q3) | 16,9% (6,3 sampai 30,9) | 3,3% (1,9 sampai 5,7) | 25,6% (7,0 sampai 44,1) |
| Jumlah kategori: hujan / lahan / geologi / tanah / lereng | 5 / 20 / 34 / 4 / 5 | 2 / 17 / 6 / 3 / 5 | 5 / 21 / 16 / 6 / 5 |
| Tanpa data: hujan / lahan / geologi / tanah / lereng | 0 / 0,69 / 0,02 / 3,48 / 0 % | 0 / 0,25 / 0,01 / 3,63 / 0 % | 0,67 / 1,15 / 0,73 / 0,80 / 0 % |
| Objek Satu Peta: hujan / lahan / geologi | 12 / 22.875 / 296 | 3 / 5.989 / 23 | 40 / 2.084 / 48 |
| Sel ditimpa: lahan / geologi | 3.676 / 133 | 5.814 / 8 | 311 / 27 |

Irisan dengan kelas bahaya longsor tinggi InaRISK. Persen di tabel ini memakai luas kelas tinggi wilayah itu sebagai penyebut, kecuali baris terakhir.

| | Kabupaten Bandung | Kota Bandung | Kota Padang |
|---|---:|---:|---:|
| Luas kelas tinggi | 339,56 | 0,97 | 271,17 |
| Kelas tinggi pada lereng di atas 30% | 218,35 (64,3%) | 0,05 (5,3%) | 187,20 (69,0%) |
| Kelas hujan terluas di kelas tinggi | 2000 - 2500 mm: 166,34 (49,0%) | 1500 - 2000 mm: 0,87 (89,3%) | 2500 - 3000 mm: 120,45 (44,4%) |
| Penutup lahan terluas di kelas tinggi | Hutan Rimba: 134,07 (39,5%) | Perkebunan/Kebun: 0,52 (53,0%) | Hutan Rimba: 196,87 (72,6%) |
| Satuan geologi terluas di kelas tinggi | Ql: 78,37 (23,1%) | Qvu: 0,51 (52,3%) | QTau: 76,31 (28,1%) |
| Kelompok tanah terluas di kelas tinggi | Andosols: 203,92 (60,1%) | Cambisols: 0,86 (87,8%) | Cambisols: 227,71 (84,0%) |
| Kelas lereng terluas di kelas tinggi | > 45%: 122,82 (36,2%) | 15 – < 30%: 0,54 (55,5%) | > 45%: 112,50 (41,5%) |
| Arah sebaliknya: bagian lereng di atas 30% yang masuk kelas tinggi | 47,9% | 5,6% | 61,1% |

Cara membacanya:

- Tiap persen punya penyebutnya sendiri. "64,3% kelas tinggi berada pada lereng di atas 30%" dan "47,9% lereng di atas 30% masuk kelas tinggi" adalah dua pernyataan berbeda tentang Kabupaten Bandung, dan keduanya benar.
- Kelas tinggi Kota Bandung hanya 0,97 km², setara kira-kira tiga sel raster InaRISK. Persen di kolom itu berdiri di atas sangat sedikit data.
- Luas di tabel adalah luas poligon batas di basis data SIGAP, bukan luas resmi wilayah administrasinya. Batas itu poligon yang disederhanakan (113, 26, dan 152 titik).
- Ini letak yang sama pada dua peta. Tidak ada kesimpulan sebab-akibat yang ditarik.

## 5. Skor dan bobot

Tabel di bawah adalah transkripsi contoh infografis dari dosen (konstanta `REFERENCE_SCORES` di `faktor-wilayah.js`). Ini bukan metode SIGAP.

| Parameter | Bobot | Kelas dan skor menurut tabel rujukan | Padanan dengan data SIGAP |
|---|---:|---|---|
| Curah hujan | 20 | > 3.000 mm/tahun = 5; 2.501–3.000 = 4; 2.001–2.500 = 3; 1.500–2.000 = 2; < 1.500 = 1 | Bersyarat. Kelas Satu Peta berselang 500 mm dengan batas yang sama, tetapi periodenya tidak tercantum. |
| Tipe batuan | 20 | Batu vulkanik = 3; batu sedimen = 2; batu aluvial = 1 | Belum ada. Satuan peta geologi belum punya padanan terdokumentasi ke tiga tipe itu. |
| Jenis tanah | 15 | Regosol, litosol, organosol = 5; andosol, laterit, grumosol, podsolik = 4; brown forest soil, mediteran = 3; latosol = 2; aluvial, planosol, hidromorf = 1 | Belum ada. Tabel memakai nama tanah Indonesia, SoilGrids memakai kelompok WRB. |
| Kemiringan lereng | 30 | > 45% = 5; 30–45% = 4; 15–30% = 3; 8–15% = 2; < 8% = 1 | Cocok. Batas kelas lereng SIGAP sama dengan tabel, jadi skor 1 sampai 5 terbaca dari kelasnya. |
| Penggunaan lahan | 15 | Tegalan, sawah = 5; semak belukar = 4; hutan dan perkebunan = 3; kota, permukiman, bandara = 2; tambak, waduk, perairan = 1 | Belum ada. Tabel menilai penggunaan lahan, data yang ada penutup lahan. |

Rumus pada rujukan: `I = 0,20 × SH + 0,20 × SG + 0,15 × ST + 0,30 × SL + 0,15 × SPL`.

Indeks itu **tidak dihitung**, karena:

1. **Padanan tanah tidak ada.** Tidak ditemukan tabel resmi yang memadankan kelompok WRB dengan nama tanah Indonesia di tabel skor. Mengisi skor tanah berarti menebak.
2. **Periode hujan tidak terverifikasi.** Tabel memakai mm per tahun. Layanan Satu Peta tidak menyebut periode kelasnya, jadi belum bisa dipastikan bahwa angkanya mm per tahun.
3. **Nama satuan geologi tidak bisa dipegang.** Nama pada atribut layanan tidak selalu sesuai dengan geologi setempat (bagian 6), dan tidak ada padanan terdokumentasi dari satuan ke tiga tipe batuan.
4. **Sumber ilmiah bobotnya belum teridentifikasi.** Publikasi yang mengutip tabel serupa memakai bobot yang berbeda-beda (tahap 2, bagian 4.2).
5. **Rentang skor tidak seragam.** Skor batuan berentang 1 sampai 3, parameter lain 1 sampai 5.
6. **Ambang kelas akhir tidak diketahui.** Tanpa ambang, nilai indeks tidak bisa diubah menjadi rendah, sedang, atau tinggi.

Dari lima parameter, hanya lereng yang berstatus cocok (`SCORE_STATUS`). Antarmuka menampilkan status ini per parameter dan tidak mengisi skor untuk yang lain.

## 6. Pengamatan mutu data

**Nama satuan geologi berasal dari atribut layanan, dan sebagian tidak sesuai dengan geologi setempat.** Contoh yang terlihat: satuan bersimbol Ql diberi nama "Batugamping Terumbu" (`namobj`: "Reef Limestone", umur Kuarter) di wilayah Bandung.

- Di Kota Bandung Ql seluas 55,31 km² (33,49% kota). Dari sel-selnya, 96,4% berlereng di bawah 8%, 57,8% berpenutup Permukiman dan Tempat Kegiatan, dan 20,1% Sawah. Sel-sel itu ada di bagian kota yang datar dan terbangun, yaitu dasar cekungan Bandung, dan nama "batugamping terumbu" tidak sesuai dengan letak itu.
- Di Kabupaten Bandung Ql adalah satuan terluas: 565,52 km² (32,58% kabupaten). Dari sel-selnya 55,5% berlereng di bawah 8%, tetapi 18,7% berlereng di atas 30% dan 22,8% berpenutup Hutan Rimba; 78,37 km² di antaranya masuk kelas bahaya tinggi. Jadi poligon bersimbol Ql di kabupaten itu tidak hanya berada di dasar cekungan. Sebabnya tidak bisa ditentukan dari data ini.

SIGAP menampilkan atribut itu apa adanya dan **belum mencocokkannya dengan lembar peta geologi aslinya**. Nama satuan lain juga belum diperiksa satu per satu. Simbol satuan lebih bisa dipegang daripada namanya, tetapi contoh Kabupaten Bandung menunjukkan simbol pun perlu diperiksa sebelum ditafsirkan.

**Penutup lahan bukan penggunaan lahan.** Kategori RBI menyebut apa yang menutupi permukaan. Skala sumbernya berbeda antarprovinsi (1:25.000 di Jawa Barat, 1:50.000 di Sumatera Barat) dan tahun pengamatannya tidak tercantum, jadi jumlah kategori dan kehalusan poligon dua wilayah dari provinsi berbeda tidak sebanding begitu saja.

**SoilGrids adalah model global, dengan bagian tanpa data.** Tanpa data tanah mencakup 3,48% Kabupaten Bandung, 3,63% Kota Bandung, dan 0,80% Kota Padang. Letaknya menurut penutup lahan RBI:

| Wilayah | Sel tanah tanpa data | Penutup lahan pada sel-sel itu |
|---|---:|---|
| Kabupaten Bandung | 4.947 | Sawah 69,3%; Permukiman dan Tempat Kegiatan 14,8%; Empang 7,2%; Danau/Situ 3,9% |
| Kota Bandung | 1.960 | Permukiman dan Tempat Kegiatan 52,3%; Tanah Kosong/Gundul 26,0%; Sawah 19,9% |
| Kota Padang | 452 | tanpa data penutup lahan juga 52,4%; Semak Belukar 13,1%; Tegalan/Ladang 8,2% |

Jadi bagian kosong itu banyak jatuh di kawasan terbangun di Kota Bandung, tetapi di Kabupaten Bandung sebagian besarnya sawah. Sebab SoilGrids mengosongkan sel-sel itu tidak diperiksa.

**SRTM adalah model permukaan.** Bangunan dan tajuk pohon ikut terukur, dan datanya dari Februari 2000. Di Kota Bandung, yang 84,19% wilayahnya berkelas lereng < 8%, nilai tengah lereng 3,3% dan nilai terbesarnya 49,2% dari satu piksel.

**Kelas hujan kasar.** Poligon kelasnya besar: 12 objek menutupi kotak Kabupaten Bandung, 3 objek Kota Bandung, 40 objek Kota Padang. Selang kelasnya 500 mm dan periodenya tidak tercantum.

**Poligon penutup lahan bertumpang tindih di sebagian tempat.** Sel yang ditimpa objek berkategori lain: 3.676 (Kabupaten Bandung), 5.814 (Kota Bandung), 311 (Kota Padang). Lihat 3.8 untuk cara menghitungnya.

## 7. DAS Kuranji

DAS Kuranji **belum dianalisis**. Alasannya tidak berubah dari tahap 2 (bagian 4.1): belum ada batas DAS yang izin pakainya jelas.

- Batas resminya ada di layanan peta Kementerian Kehutanan, tetapi geometrinya tidak diunduh. Lisensi terbuka untuk batas itu tidak ditemukan.
- Layanan publik Satu Peta mencantumkan lapisan daerah aliran sungai (lapisan 7), tetapi pada 15 Desember 2026 titik kuerinya menjawab HTTP 400 "Failed to execute query". Tidak ada geometri yang terambil dari sana.
- Poligon perkiraan tidak dibuat.

Jalur olahnya tidak bergantung pada jenis poligon. `build-faktor.js` menerima batas kajian dari berkas GeoJSON (satu Polygon atau MultiPolygon, WGS84) dengan pilihan `--poligon`, `--id`, `--nama`, dan `--sumber`; `--sumber` wajib diisi asal dan izin pakai batas itu. Cara hitungnya sama persis dengan batas kabupaten atau kota. Begitu batas DAS Kuranji boleh dipakai, kelima parameter dan tabulasi silangnya bisa dihitung untuk DAS itu tanpa mengubah kode.

**Kota Padang tidak disajikan sebagai DAS Kuranji.** Angka Kota Padang di bagian 4 adalah angka wilayah administrasi kota itu (698,15 km² pada batas di basis data SIGAP). Luas resmi DAS Kuranji 213,3 km² (tahap 2, bagian 4.1). Keduanya batas yang berbeda, dan angka yang satu tidak mewakili yang lain.

## 8. Mengolah ulang

```
cd server
node scripts/build-faktor.js 32.04 32.73 13.71
```

Yang dibutuhkan:

- Basis data lokal SIGAP yang hidup (tabel `wilayah` dan `bahaya_raster`). Skrip hanya membaca.
- Internet, untuk Satu Peta, ISRIC, dan Terrain Tiles.
- Dijalankan di laptop pengembang, bukan di server produksi. Server produksi hanya menyajikan berkas jadinya.

Keluarannya `web/public/data/faktor/<kode>.json` dan `indeks.json`. Indeks digabung dengan isi lamanya, jadi mengolah satu wilayah tidak menghapus wilayah lain. Ukuran berkas pada olah 15 Desember 2026: 151.596 bait (Kabupaten Bandung), 37.940 bait (Kota Bandung), 70.828 bait (Kota Padang). Grid tiap parameter disimpan sebagai satu bait per sel, dimampatkan (deflate) dan ditulis dalam base64.

Lama olah tidak dicatat di berkas. Cap waktu `dibuat` berkas Kota Bandung 22 detik sesudah Kabupaten Bandung, dan Kota Padang 24 detik sesudah Kota Bandung. Bila ketiganya diolah berurutan dalam satu perintah, itulah lama olah dua wilayah terakhir; lama olah Kabupaten Bandung tidak bisa dibaca dari berkas.

Pilihan lain:

- `--langkah 0.001` memaksa langkah sel.
- `--poligon <berkas.geojson> --id <id> --nama "<nama>" --sumber "<asal dan izin batas>"` memakai batas kajian dari berkas (bagian 7).
- `--keluaran <folder>` menulis ke folder lain untuk uji coba.

Menambah kabupaten atau kota lain:

1. Jalankan skrip dengan kodenya (bentuk `NN.NN`; harus ada di tabel `wilayah` dan bukan provinsi).
2. Periksa keluaran di terminal: jumlah objek, kategori, dan baris `GAGAL` bila ada sumber yang tidak menjawab.
3. Jalankan uji: `cd server && node --test test/faktor-grid.test.js`, lalu `cd e2e && node --test scripts/faktor-wilayah.test.mjs`. Uji kedua memeriksa setiap wilayah yang ada di indeks: tiap angka ringkasan dihitung ulang dari grid di berkas yang sama. Kelima parameter hanya diwajibkan siap untuk tiga wilayah prioritas.
4. Lihat `grid.selisih_persen`. Uji menuntut di bawah 0,1%. Untuk Kota Cimahi (32.77), grid 0,0005° berselisih +0,114%. Pengolahan ulang 21 Desember 2026 memakai `npm run build:faktor -- 32.77 --langkah 0.00025` dari `server/` dan menghasilkan selisih −0,037%. Langkah yang lebih rapat memperhalus aproksimasi batas. Resolusi asli sumber tetap sama.

## 9. Batas

- **Luas adalah taksiran dari grid.** Selisihnya terhadap luas geodesik 0,001% sampai 0,017% untuk tiga wilayah di sini, tetapi bisa lebih besar untuk wilayah kecil (Kota Cimahi 0,114% sebelum grid diperhalus). Aturan pusat sel bisa meleset sampai setengah sel di sepanjang sisi lurus yang sejajar grid; pada batas yang berliku galat itu sebagian besar saling meniadakan. Contoh terburuknya ada di `faktor-grid.test.js`: segitiga siku separuh persegi 0,1° pada langkah 0,0005° terhitung 19.900 sel, 0,5% di bawah luas geometrinya (20.000 sel).
- **Batas wilayah di basis data disederhanakan.** Luas di sini bukan luas resmi, dan sel di dekat batas bisa masuk atau keluar secara berbeda dari batas yang lebih rinci.
- **Lereng bergantung pada resolusi.** Angka di sini berlaku untuk piksel ±38 m. Hitungan yang sama pada resolusi lain memberi angka lain (tahap 2, bagian 4.4), jadi lereng hanya boleh dibandingkan pada resolusi yang sama. Tiap sel analisis membaca satu piksel, bukan rata-rata selnya.
- **Resolusi lapisan tidak sama.** Grid analisis 55 sampai 111 m, sedangkan kelas InaRISK ±550 m, tanah ±230 m, geologi 1:100.000, dan poligon hujan jauh lebih kasar. Menyamakan grid tidak menambah kerincian lapisan yang kasar. Tabulasi silang dibatasi oleh lapisan yang paling kasar di antara keduanya.
- **Geometri Satu Peta disederhanakan** sampai seperempat sel saat diambil.
- **Kelas hujan tidak punya periode**, jadi tidak boleh disebut hujan tahunan dan tidak bisa diberi skor dengan pasti.
- **Nama satuan geologi belum dicocokkan** dengan lembar aslinya.
- **Kelompok tanah adalah hasil model global**, tanpa padanan ke nama tanah Indonesia.
- **Bagian tanpa kelas InaRISK besar**: 32,83% Kabupaten Bandung, 91,67% Kota Bandung, 28,85% Kota Padang. Irisan dengan kelas tinggi hanya menjelaskan bagian yang berkelas.
- **Irisan bukan sebab.** Dua peta yang berkelas tertentu di tempat yang sama tidak membuktikan hubungan sebab-akibat. Tidak ada validasi lapangan dan tidak ada data kejadian longsor yang dipakai di fitur ini.
- **Tidak ada indeks berbobot** (bagian 5), dan DAS Kuranji belum dianalisis (bagian 7).
- Tabel hasil di dokumen ini mencakup tiga wilayah. Indeks pada 15 Desember 2026 juga memuat Kabupaten Bandung Barat (32.17) dan Kota Cimahi (32.77), yang diolah dengan cara yang sama tetapi tidak dibahas di sini.
