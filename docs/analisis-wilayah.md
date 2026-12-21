# Analisis Wilayah dan Cerita Peta

Fitur ini menjawab satu pertanyaan untuk satu kabupaten/kota: **seberapa luas wilayah ini berada di tiap kelas bahaya, apa yang pernah tercatat di sana, dan apa yang diindikasikan tiga hari ke depan**. Hasilnya bisa dijelajahi sendiri di panel, diputar sebagai cerita peta bernarasi, atau dicetak sebagai infografis A4: satu halaman ringkas, atau seri satu pokok per halaman.

Dokumen ini mencatat apa yang dibangun pada 13 Desember 2026, cara hitungnya, bukti ujinya, dan apa yang belum ada. Semua angka di bawah diambil dari basis data lokal pada tanggal itu.

Lanjutannya ada di [analisis-wilayah-tahap-2.md](analisis-wilayah-tahap-2.md) (14 Desember 2026): tata letak HP, cerita sebagai panggung, bidang kelas tinggi terluas, evaluasi suara narasi, riset batas resmi DAS Kuranji dan bobot lima parameter, serta peta jalan.

## Cara membuka

- Popup kab/kota pada lapisan Indikasi SIGAP: tombol **Analisis wilayah**.
- Tab Sintesis, kartu "Cara hitung" sebuah kab/kota: tombol **Analisis wilayah**.
- Kotak pencarian: hasil kab/kota punya tombol **Analisis**. Ini tetap bekerja saat prakiraan kosong.
- Kartu cek risiko sebuah titik, bagian "Sekitar lokasi": **Analisis wilayah** untuk kab/kota titik itu.
- Tautan langsung: `/?analisis=13.71` atau `/?analisis=32.17&bahaya=banjir`.

## Arahan penyajian dan apa yang tersedia

| Kemampuan | Yang dibangun | Status |
|---|---|---|
| Analisis spasial | Luas tiap kelas bahaya dihitung dari sel raster yang dipotong tepat di garis batas wilayah (PostGIS), bukan dari hitungan sel utuh | Tersedia |
| Analisis poligon dan wilayah | Satu kab/kota sebagai satuan kajian: batas, luas geodesik, jumlah bagian (pulau), provinsi | Tersedia untuk 514 kab/kota |
| Tumpang susun banyak parameter | Kelas tinggi banjir × kelas tinggi longsor sebagai luas gabungan yang unik; kelas × catatan longsor; kelas × fasilitas | Tersedia. Model lima parameter belum (lihat "Yang belum ada") |
| Analisis temporal | Catatan longsor per tahun dan per bulan kalender; indikasi harian tiga hari; jejak level harian 30 hari dari run yang tersimpan | Tersedia |
| Penceritaan data geospasial dan peta cerita interaktif | Cerita Peta 4 sampai 8 adegan dari data wilayah itu (Kota Padang 7; wilayah tanpa sel berkelas 4), dengan mulai, jeda, lanjut, mundur, ulangi, selesai | Tersedia |
| Visualisasi 3D sinematik | Adegan "Bentuk medan" membuka medan 3D yang sudah ada dan memutarnya pelan | Tersedia di desktop dengan gerakan biasa; dilewati di HP dan saat "kurangi gerakan" |
| Narasi dari data | Kalimat narasi disusun dari angka ringkasan yang sama dengan panel; adegan tanpa data diganti kalimat jujur | Tersedia. Suara memakai suara Indonesia yang terpasang di perangkat, atau suara daring browser bila tidak ada (lihat Cerita Peta) |
| Infografis otomatis | Lembar A4 potret dengan peta SVG mandiri, legenda berpola, skala, panah utara, inset provinsi, tabel, grafik, metode, sumber, waktu. Sejak butir 3b juga sebagai seri 3 sampai 6 halaman, satu pokok per halaman | Tersedia; hasil cetak diperiksa (PDF 1 halaman, 595 × 842 pt; seri Kota Padang 6 halaman) |
| Validasi ilmiah | Catatan per kelas dibandingkan dengan luas kelas, dengan selang Wilson 95%; pembanding nasional; hasil uji pemicu hujan dikutip dengan n, periode, selang, dan berkasnya | Tersedia sebagai deskripsi, bukan klaim akurasi peta |
| Analisis risiko yang bisa dijelaskan | Level indikasi diurai langkah demi langkah: hujan, skor, ambang, tingkat pemicu, kelas zona, tabel level; skor tiap hari digambar pada satu sumbu dengan ketiga ambangnya | Tersedia untuk run beraturan v1.1 |
| Data yang berbicara | Bagian "Yang terbaca dari data": kalimat temuan yang disusun otomatis dari angka wilayah itu (bidang terluas, nilai tengah lereng atau ketinggian tiap kelas, letak rentang tengahnya, catatan terhadap luas kelas, dan lainnya), dikelompokkan menurut jenis bukti dengan batas tafsirnya; dipakai juga oleh cerita dan infografis | Tersedia. Deskriptif: tidak ada kalimat sebab-akibat, tidak ada kesimpulan dari selisih dua angka medan, dan tidak ada bobot atau metode yang diubah (rincian di [dokumen tahap 2](analisis-wilayah-tahap-2.md), bagian 2.11.3 dan 2.14) |
| Mitigasi berbasis bukti | Fasilitas (OSM) per kelas, kecamatan dengan catatan terbanyak, tautan ke cek risiko titik penentu, ajakan mengikuti peringatan resmi | Sebagian. Tidak ada rekomendasi yang tidak didukung data |

## Yang diubah dari rancangan awal, dan alasannya

Rancangan di `docs/PROMPT-CLAUDE-ANALISIS-WILAYAH-SIGAP.md` meminta statistik dari tabel `wilayah_bahaya`. Tabel itu menghitung sel yang pusatnya di dalam wilayah sebagai sel penuh, dengan luas sel pada satu lintang. Cara itu cepat untuk 514 wilayah, tetapi di enam wilayah jumlah tiga kelasnya melebihi luas wilayahnya sendiri, dan peta yang dipotong di batas tidak akan cocok dengan angkanya.

Yang dipakai fitur ini: sel yang menyentuh wilayah dijadikan poligon per kelas, dipotong di garis batas, lalu diukur sebagai luas geodesik. Sisa wilayah menjadi "tanpa kelas". Akibatnya:

1. keempat baris (tinggi, sedang, rendah, tanpa kelas) selalu berjumlah seluas wilayah (pada empat desimal yang dikirim API; di layar tiap baris dibulatkan sendiri, jadi jumlah angka yang tampil bisa berselisih 0,1 sampai 0,2 km²);
2. peta digambar dari poligon yang sama dengan angkanya, jadi keduanya tidak bisa berbeda;
3. tidak ada wilayah yang kelasnya melebihi 100%.

Tabel `wilayah_bahaya` tidak diubah. Angkanya ditampilkan berdampingan di bagian Metode sebagai pembanding, dan wilayah yang ringkasannya berlebih diberi keterangan.

Perubahan lain:

- **Skor pemicu tidak dihitung dari tiga baris harian.** Tiap hari diurai dari alasan yang tersimpan untuk hari itu (hujan hari itu dan dua hari sebelumnya di titik yang sama). Skor dihitung ulang dengan fungsi aturan bersama dan dibandingkan dengan tingkat yang tersimpan; bila tidak cocok, hitungannya tidak ditampilkan.
- **Tabel catatan menyesuaikan jumlahnya.** Di bawah 10 catatan hanya hitungannya yang tampil. Dua dari tiga catatan di kelas tinggi bukan akurasi 66,7%.
- **Pola di atas warna kelas bisa dinyalakan, tidak menyala bawaan** di layar, karena arsiran rapat pada bidang luas mengganggu saat peta digeser. Pola menyala sendiri pada cetakan dan saat sistem meminta kontras lebih. Bagian tanpa kelas selalu berarsir.
- **Tidak ada tab kelima.** Analisis dibuka sebagai tampilan panel sendiri, seperti kartu cek risiko, supaya tab yang ada tidak berubah.

## Metode hitung

```text
1. Sel raster kelas (0,005°, ±550 m) yang disentuh wilayah diambil dengan indeks
   spasial dan ST_Clip (touched = true), termasuk sel yang hanya terpotong tepinya.
2. Sel dijadikan poligon per kelas (ST_DumpAsPolygons, ST_Union).
3. Tiap poligon kelas dipotong di batas wilayah (ST_Intersection).
4. Luas kelas = ST_Area(poligon::geography).
5. Tanpa kelas = luas wilayah − jumlah tiga kelas. Poligon sisanya (ST_Difference)
   hanya dipakai untuk menggambar arsiran di peta.
6. Persen = luas ÷ luas seluruh wilayah × 100.
```

Tanpa kelas dihitung sebagai sisa, bukan dari luas poligon sisanya, karena dua alasan. Pertama, itu memang artinya: bagian wilayah yang tidak masuk kelas mana pun. Kedua, batas yang terpotong di tepi sel mendapat titik sudut baru, dan PostGIS menghitung sisi di antara dua titik sebagai busur geodesik, jadi jumlah luas potongan bisa bergeser sedikit dari luas wilayah utuh. Di Merauke, yang garis batas lurusnya panjang, geserannya 1,5 km² dari 44.995 km² (0,003%); di wilayah lain di bawah 0,001 km².

Kode: `server/src/risk/analisis-wilayah.js`. Rute: `server/src/routes/analisis-wilayah.js`.

### Dua cara hitung dibandingkan

Luas dalam km², dari basis data lokal 13 Desember 2026. "Potong" = cara fitur ini. "Sel utuh" = tabel `wilayah_bahaya`.

| Wilayah | Bahaya | Luas wilayah | Tinggi, potong | Tinggi, sel utuh | Jumlah berkelas, potong | Jumlah berkelas, sel utuh | Sel utuh melebihi wilayah |
|---|---|---:|---:|---:|---:|---:|---|
| Kota Padang 13.71 | Longsor | 698,2 | 271,1 | 273,5 | 496,7 | 499,0 | tidak |
| Kota Padang 13.71 | Banjir | 698,2 | 32,5 | 32,8 | 140,4 | 142,1 | tidak |
| Kab. Bandung 32.04 | Longsor | 1.735,8 | 339,6 | 342,8 | 1.166,1 | 1.172,3 | tidak |
| Kab. Bandung Barat 32.17 | Longsor | 1.286,1 | 298,9 | 301,7 | 973,8 | 982,3 | tidak |
| Kab. Mamasa 76.03 | Longsor | 3.015,2 | 1.457,7 | 1.468,9 | 2.997,0 | 3.019,8 | ya |
| Jakarta Pusat 31.71 | Banjir | 48,8 | 10,3 | 10,8 | 48,8 | 50,2 | ya |
| Kab. Merauke 93.01 | Banjir | 44.994,8 | 20.762,6 | 20.902,7 | 37.236,9 | 37.497,4 | tidak |
| Kab. Raja Ampat 96.03 | Longsor | 7.365,0 | 1.763,8 | 1.777,9 | 5.490,3 | 5.553,0 | tidak |

Satu hitungan untuk diperiksa tangan, Kota Padang, longsor: `271,125 ÷ 698,1546 × 100 = 38,8%`.

### Uji terhadap jawaban yang diketahui

Blok uji `analisis wilayah` di `server/test/api.test.js` membuat wilayah persegi 0,1° dan raster yang digeser setengah sel, sehingga sel di tepi terpotong batas. Lebar jalur tiap kelas diketahui, jadi jawabannya pasti:

| Ukuran | Harapan | Hasil |
|---|---:|---|
| Longsor tinggi | 47,5% | lulus (toleransi 0,05) |
| Longsor sedang | 20,0% | lulus |
| Tanpa kelas | 32,5% | lulus |
| Jumlah luas kelas dan tanpa kelas | = luas wilayah | lulus (selisih < 0,001 km²) |
| Banjir tinggi, irisan, gabungan | 35% / 25% / 57,5% | lulus |
| Tepi barat poligon kelas tinggi | bujur 120 (batas), bukan 119,9975 (tepi sel) | lulus |

## Catatan longsor terhadap kelas bahaya

Untuk tiap wilayah, catatan PVMBG yang jatuh di dalam batas dibaca kelasnya dari raster yang sama, lalu bagian catatan tiap kelas dibandingkan dengan bagian luas kelas itu. Selang Wilson 95% menunjukkan lebar ketidakpastiannya. Contoh Kabupaten Bandung Barat (50 catatan): 26,0% catatan di kelas tinggi (selang 15,9 sampai 39,6%), sedangkan kelas tinggi mencakup 23,2% wilayah. Selang itu memuat 23,2%, jadi data ini belum menunjukkan catatan lebih rapat di kelas tinggi.

Pembanding se-Indonesia (1.884 catatan; luas kelas dari ringkasan sel utuh):

| Kelas di titik catatan | Catatan | % catatan (selang 95%) | % luas | Rasio |
|---|---:|---:|---:|---:|
| Rendah | 345 | 18,3 (16,6–20,1) | 18,6 | 0,99 |
| Sedang | 589 | 31,3 (29,2–33,4) | 14,1 | 2,21 |
| Tinggi | 414 | 22,0 (20,2–23,9) | 15,2 | 1,45 |
| Tanpa kelas | 536 | 28,5 (26,5–30,5) | 52,1 | 0,55 |

Catatan paling rapat di kelas sedang, lalu tinggi; di luar kelas kira-kira setengah dari sebaran merata. Ini **deskripsi spasial**, bukan ukuran ketepatan peta bahaya: inventaris hanya memuat kejadian yang dilaporkan dan diperiksa (condong ke daerah berpenduduk dan berjalan), lokasi sebagian catatan hanya setepat desa, sel ±550 m bisa melewatkan lereng sempit, dan kejadian lama mungkin ikut membentuk peta sumbernya.

## Indikasi dan penjelasannya

Panel memakai run dan jendela hari yang sama dengan `/api/outlook`. Untuk run beraturan v1.1:

```text
skor = 0,46149 × ln(1 + R0) + 0,380544 × ln(1 + R2)
R0 = hujan hari itu (mm), R2 = jumlah hujan dua hari sebelumnya di titik yang sama (mm)
ambang pemicu = 2,691682 / 3,044819 / 3,46699
level = tabel [tingkat pemicu][kelas zona di titik pantau]
```

Koefisien, ambang, dan tabel dibaca dari `recorder/src/lib/rules.json`, tidak ditulis ulang di web.

Hasil uji pemicu yang dikutip di panel (dari `research/results`, 7 Desember 2026):

| Keluaran yang diuji | Kejadian | Periode | AUC (selang 95%) | Berkas |
|---|---|---|---|---|
| Pemicu longsor, uji konfirmatori | 294 kasus (185 klaster) | 2022–2025 | 0,716 (0,660–0,763) | `rq_l23_ringkasan.md` |
| Pemicu longsor, prakiraan terekam | 101 kasus (45 klaster) | Okt–Nov 2026 | 0,721 (0,620–0,802) | `rq_l4_ringkasan.md` |
| Pemicu yang sama di titik banjir | 111 kasus (44 klaster) | Okt–Nov 2026 | 0,674 (0,565–0,765) | `rq_f_ringkasan.md` |

AUC ini mengukur pemicu hujan (kapan), bukan ketepatan peta kelas (di mana), dan bukan peluang kejadian. Model beku dan hasil ujinya tidak disentuh oleh fitur ini.

## Peta, legenda, dan medan 3D

Dua hal di tampilan peta diperbaiki pada malam yang sama, sesudah build pertama dilihat lagi di layar.

**Legenda di samping wilayah.** Selama analisis terbuka, legenda peta ikut terbuka di kiri bawah, karena kunci warna kelas, simbol catatan, dan titik pantau ada di sana. Build pertama membidik wilayah tanpa menghitung legenda itu, jadi sisi barat wilayah tertutup. Sekarang legenda dihitung sebagai ruang tertutup dan wilayah dibidik di sebelah kanannya, juga di medan 3D. Bila sisa lebar peta di samping legenda kurang dari 440 px (jendela di bawah kira-kira 1.215 px), legenda tidak dibuka sendiri dan wilayah dibidik seperti biasa; legenda tetap bisa dibuka dari tombolnya.

Diukur di Chrome dari kotak elemen di halaman (tepi kanan legenda terhadap tepi kiri garis batas wilayah):

| Wilayah, lebar jendela | Sebelum: lebar wilayah di bawah legenda | Sesudah: jarak legenda ke wilayah | Lebar wilayah di layar |
|---|---:|---:|---|
| Kab. Bandung Barat, 1.440 px | 183 px | 67 px | 821 px menjadi 580 px |
| Kota Padang, 1.440 px | 84 px | 45 px | 623 px, tetap |
| Kab. Merauke, 1.440 px | 207 px | 50 px | 870 px menjadi 615 px |
| Kab. Bandung Barat, 1.280 px | 142 px | 72 px | 580 px menjadi 410 px |
| Kab. Bandung Barat, 1.100 px | 232 px | legenda terlipat | 580 px, tetap |

Harganya terlihat di kolom terakhir: wilayah yang lebar tampil satu langkah zoom lebih kecil (peta memakai langkah zoom setengah tingkat), sebagai ganti seluruh wilayahnya terlihat. Di produksi ukurannya sama untuk Bandung Barat: jarak 67 px pada 1.440 px, 72 px pada 1.280 px, dan legenda terlipat pada 1.100 px.

**Kelas bahaya di medan 3D.** Build pertama menggambar isi kelas di atas bayangan relief dengan kepekatan 80%, jadi bentuk medan di dalam wilayah tidak terbaca, padahal adegan "Bentuk medan" mengajak membandingkan keduanya. Sekarang isi kelas dicat di permukaan medan, di bawah bayangan relief, seperti peta rawan InaRISK, dan tidak ikut dipudarkan saat didekati seperti isian tematik lain.

Klik pada bidang kelas di medan tetap menyorot kelasnya di panel. Segitiga catatan longsor dan titik pantau berada di atas bidang itu dan menangkap klik lebih dulu, sama seperti di peta 2D. Uji kisi klik pada build lama dan baru memberi pola yang sama, jadi perubahan ini tidak mengurangi yang bisa diklik.

## Cerita Peta

Adegan disusun `web/src/lib/cerita-wilayah.js` dari satu potret data: temuan utama, sebaran kelas, bagian terluas (sejak tahap 2), bentuk medan (bila ketinggian dan lereng tiap kelas sudah terhitung, atau medan 3D didukung), catatan longsor, indikasi tiga hari, perbandingan (bila pembanding dipilih), dan cara membaca hasil. Sejak tahap 2 tiap adegan berjalan kalimat demi kalimat dan petanya mengikuti, dan sejak butir 3a adegan bentuk medan menyebut nilai tengah lereng dan ketinggian tiap kelas; rinciannya di [dokumen tahap 2](analisis-wilayah-tahap-2.md). Aturan narasinya:

- angka sama dengan panel, satuan ditulis lengkap supaya enak dibacakan;
- tidak menyebut arah mata angin, nama kecamatan, penyebab, atau korban, karena tidak diukur;
- banjir tidak meminjam arsip longsor; wilayah tanpa catatan tidak disebut "tidak pernah longsor";
- indikasi yang kedaluwarsa atau gagal ditulis apa adanya, bukan "Normal".

Cerita hanya berjalan setelah tombol **Putar cerita** ditekan. Suara mati bawaan dan dibacakan lewat `speechSynthesis` browser, kalimat demi kalimat. Menyalakan suara langsung membacakan adegan yang tampil, juga saat cerita sedang dijeda. Escape atau **Selesai** menghentikan kamera, timer, dan suara.

Dari mana suaranya, dan ke mana teksnya pergi:

- Bila perangkat punya suara bahasa Indonesia terpasang, suara itu yang dipakai dan teks narasi tidak keluar dari perangkat.
- Bila tidak, browser bisa menawarkan suara daring miliknya sendiri. Dengan suara itu, selama suara menyala browser mengirim teks narasi ke layanan suara pembuat browser. Catatan di bawah kendali cerita menulis hal ini sebelum suara dinyalakan.
- Bila browser tidak punya suara bahasa Indonesia sama sekali, tombol suara mati dan teks tetap lengkap.

SIGAP sendiri tidak mengirim narasi ke layanan mana pun; yang mengirim adalah browser, dan hanya pada keadaan kedua. Versi pertama dokumen ini dan catatan di aplikasi menulis "narasi tidak dikirim ke layanan mana pun" dan "suara perangkat ini" untuk semua keadaan. Itu keliru untuk suara daring dan sudah dibetulkan pada 14 Desember 2026. Laptop pengembangan termasuk keadaan kedua: Windows-nya hanya punya suara bahasa Inggris (David, Mark, Zira; dibaca dari daftar suara Windows), dan Chrome serta Edge mendaftar ketiganya sebagai suara terpasang.

Dua cacat pada versi pertama, ditemukan saat suara dicoba di browser sungguhan: menyalakan suara ketika cerita dijeda tidak membacakan apa pun (tombol suara menyala, tetapi aplikasi tidak pernah meminta browser berbicara), dan seluruh narasi satu adegan dikirim sebagai satu ucapan, padahal adegan terpanjang 24 detik dan suara daring bisa memotong ucapan panjang. Sekarang bila suara tidak mulai dalam 6 detik, tombol suara mati sendiri, catatannya mengatakan begitu, dan cerita berlanjut sebagai teks.

## Infografis

Tombol **Infografis** membuka pratinjau lembar A4; **Cetak atau simpan PDF** memakai dialog cetak browser. Di bilah pratinjau ada dua bentuk: **1 halaman** (bawaan) dan **Seri N halaman**, yang memberi satu pokok per halaman (temuan, bagian terluas, kelas terhadap medan, catatan longsor, indikasi, metode dan sumber) dan hanya membuat halaman yang datanya ada; rinciannya di [dokumen tahap 2](analisis-wilayah-tahap-2.md), bagian 2.9. Lembar dibuat dari satu potret analisis dan tidak berubah sendiri: bila bagian medan atau luas gabungan masih dihitung, gagal, atau memang tidak ada, pratinjau menuliskannya, lembar yang tampil tetap bisa dicetak, dan begitu bagian itu tiba tersedia tombol **Perbarui seri** (bagian 2.11.1 dokumen yang sama). Daftar sumber di lembar hanya memuat sumber yang datanya dipakai lembar itu. Petanya digambar sebagai SVG dari poligon kelas yang sama (proyeksi Web Mercator), jadi tidak bergantung pada ubin peta dasar pihak lain. Lembar memisahkan tiga waktu: waktu lembar dibuat, waktu indikasi dihitung dan berlaku, dan keterangan bahwa tanggal pengambilan data dasar tidak tercatat di basis data.

## API

API aplikasi (bukan API pengembang `/api/v1`).

| Rute | Isi |
|---|---|
| `GET /api/analisis-wilayah` | Daftar 514 kab/kota: kode, nama, tingkat, provinsi |
| `GET /api/analisis-wilayah/:kode?bahaya=longsor\|banjir` | Ringkasan: wilayah, bahaya (termasuk `petak_tinggi`: bidang kelas tinggi terluas yang bersambung, sejak tahap 2), riwayat, fasilitas, indikasi, jejak indikasi, sumber (hanya yang datanya ikut di ringkasan itu: analisis banjir tanpa PVMBG, dan tanpa indikasi maupun jejak harian tanpa Open-Meteo), kualitas |
| `GET /api/analisis-wilayah/:kode/peta?bahaya=` | Batas, poligon kelas, catatan, titik pantau, garis besar provinsi |
| `GET /api/analisis-wilayah/:kode/tumpang-tindih` | Kelas tinggi banjir, longsor, irisan dan gabungan unik. Bila salah satu raster belum dimuat, `status` bernilai `belum_dimuat`, daftar `belum_dimuat` menyebut raster yang kurang dan keempat hasil bernilai `null`. Nol hanya diberikan untuk luas terukur. |
| `GET /api/analisis-wilayah/:kode/medan?bahaya=longsor\|banjir` | Ketinggian dan lereng sel tiap kelas (sejak butir 3a): jumlah sel, nilai tengah dan kuartil elevasi (m) dan lereng (°) per kelas dan untuk seluruh wilayah, ukuran piksel elevasi, langkah contoh, dan keterangan sumber elevasinya (`sumber`). Menjawab 503 `elevasi_tidak_tersedia` bila sumber elevasinya tidak bisa dihubungi |

Kode salah bentuk dan bahaya tak dikenal dijawab 400; kab/kota yang tidak ada 404. Bila indikasi gagal dimuat, statistik wilayah tetap dikirim dengan `indikasi.status = "gagal"`.

Contoh potongan jawaban ringkasan (`/api/analisis-wilayah/13.71?bahaya=longsor`, 13 Desember 2026):

```json
{
  "wilayah": { "kode": "13.71", "nama": "Kota Padang", "tingkat": "kota",
               "provinsi": { "kode": "13", "nama": "Sumatera Barat" },
               "luas_km2": 698.1546, "bagian": 21 },
  "bahaya": { "id": "longsor", "sumber": "InaRISK BNPB", "resolusi_m": 550,
              "status": "ada", "metode": "potong_sel_di_batas",
              "kelas": [
                { "id": "rendah", "luas_km2": 142.0429, "persen_wilayah": 20.345 },
                { "id": "sedang", "luas_km2": 83.5122, "persen_wilayah": 11.962 },
                { "id": "tinggi", "luas_km2": 271.125, "persen_wilayah": 38.835 } ],
              "tanpa_kelas_km2": 201.4743, "tanpa_kelas_persen": 28.858,
              "ringkasan_tersimpan": { "metode": "hitung_sel_utuh", "tinggi_km2": 273.5,
                                       "berkelas_km2": 499, "melebihi_wilayah": false } },
  "riwayat": { "status": "ada", "jumlah": 3,
               "per_kelas": { "rendah": 0, "sedang": 0, "tinggi": 2, "tanpa_nilai": 1 } },
  "indikasi": { "status": "ada", "level": 1, "label": "Waspada", "puncak": "2026-12-14",
                "run": { "id": 15, "rules_version": "v1.1" },
                "periode": { "dari": "2026-12-13", "sampai": "2026-12-15" } }
}
```

## Kinerja terukur

Laptop pengembangan, basis data lokal, 13 Desember 2026, sesudah perbaikan memori di bawah. "Pertama" = belum ada di cache server; sesudah itu hasilnya disimpan satu jam (paling banyak 48 wilayah dan 32 MB teks geometri), dan data peta memakai hitungan yang sama dengan ringkasan.

| Wilayah | Ringkasan, pertama | Ringkasan, berikutnya | Data peta mentah | Data peta gzip | Puncak memori satu koneksi basis data |
|---|---:|---:|---:|---:|---:|
| Kota Padang, longsor (21 bagian) | 0,34 s | 3 ms | 73 KB | 14 KB | 77 MB |
| Kab. Bandung Barat, longsor | 0,09 s | 3 ms | 123 KB | 19 KB | 78 MB |
| Kab. Raja Ampat, longsor (2.843 bagian) | 0,55 s | 3 ms | 1,32 MB | 277 KB | 102 MB |
| Kab. Merauke, banjir (terluas) | 3,76 s | 3 ms | 3,48 MB | 457 KB | 143 MB |

Angka Padang memuat rujukan nasional yang dihitung sekali sehari. Puncak memori diukur dari `VmHWM` proses basis data yang menjalankan semua langkah berurutan; ±77 MB di antaranya adalah dasar proses itu sendiri.

### Kejadian di produksi dan perbaikannya (13 Desember 2026)

Build pertama fitur ini hidup di produksi pukul 21.33 WIB. Pemeriksaan sesudahnya lewat HTTPS:

| Wilayah | Ringkasan, permintaan pertama di produksi |
|---|---|
| Kota Padang, longsor | 3,5 s (termasuk rujukan nasional) |
| Kab. Bandung Barat, longsor | 0,55 s |
| Kab. Merauke, banjir | 13,3 s |
| Kab. Raja Ampat, longsor | **gagal: HTTP 500 setelah 32,8 s**; dua permintaan sesudahnya juga gagal cepat, lalu layanan pulih sendiri |

VM produksi hanya punya RAM 1 GB. Penyebab yang paling mungkin adalah memori, dan itu belum dipastikan dari log server: versi pertama memakai `ST_Buffer` atas seluruh wilayah (untuk Raja Ampat, 2.843 pulau, langkah itu saja memuncak di 168 MB dan seluruh kuerinya 216 MB di laptop) dan menjalankan delapan kueri sekaligus di delapan koneksi. Perbaikannya:

- penyangga dibuang; `ST_Clip` dengan `touched = true` mengambil sel yang sama, dengan luas yang identik sampai empat desimal dan puncak memori Raja Ampat 102 MB;
- semua kueri satu wilayah berjalan berurutan di satu koneksi, dan hanya satu hitungan berat yang berjalan pada satu waktu di seluruh server;
- tiap kueri dibatasi 40 detik; bila terlewati, jawabannya HTTP 503 dengan pesan untuk pengguna dan hasilnya tidak disimpan;
- geometri disimpan dan dikirim sebagai teks GeoJSON dari PostGIS tanpa diurai di server, dan cache dibatasi total 32 MB.

Perbaikan itu hidup di produksi pukul 22.00 WIB. Permintaan pertama sesudahnya, satu per satu:

| Wilayah | Sebelum perbaikan | Sesudah perbaikan |
|---|---|---|
| Kota Padang, longsor | 3,5 s | 1,1 s |
| Kab. Kepulauan Aru, longsor (1.109 bagian) | tidak diminta | 0,35 s |
| Kab. Raja Ampat, longsor | HTTP 500 setelah 32,8 s | **200 dalam 3,5 s** |
| Kab. Merauke, banjir | 13,3 s | 6,6 s |

Data peta Raja Ampat (277 KB terkompresi) dan Merauke (457 KB) terkirim utuh, dan `/api/health` tetap normal sesudahnya.

Test browser fitur ini terhadap produksi: putaran pertama 10 dari 11. Satu test gagal karena enam rute API biasa (`/api/cap`, `/api/earthquakes`, dan lainnya) dijawab HTTP 502 selama beberapa detik, kira-kira 30 detik setelah hitungan Merauke. Proses API tidak mati: jawaban yang tersimpan sebelum jeda itu masih dijawab dari simpanan sesudahnya. Putaran kedua, tanpa hitungan berat sebelumnya, 11 dari 11, dan tiruan layar HP 1 dari 1.

Penyebab jeda itu belum terbukti. Satu hal yang terukur di lokal dan diperbaiki sesudahnya: proses basis data di balik sebuah koneksi tetap menahan memori yang pernah dipakainya selama koneksinya terbuka (34 MB sesudah Raja Ampat, 77 MB sesudah Merauke, di luar pustaka yang dipetakan). Hitungan berat sekarang memakai koneksi tersendiri yang ditutup begitu selesai, jadi memori itu langsung kembali ke sistem. Pool koneksi juga diberi pendengar galat, supaya koneksi menganggur yang terputus tidak menghentikan proses API.

Penguatan kedua itu hidup di produksi antara pukul 22.21 dan 22.26 WIB: pada 22.21 ringkasan Raja Ampat masih dijawab dari simpanan, pada 22.26 dihitung ulang (5,2 s), tanda proses API sudah berganti. Sesudahnya jeda 502 dicari dengan sengaja. Satu hitungan berat diminta, lalu enam rute biasa (`/api/time`, `/api/health`, `/api/earthquakes`, `/api/volcanoes`, `/api/cap`, dan halaman utama) diminta tiap 1,5 detik selama 150 detik:

| Hitungan berat yang diminta | Lama hitung | Data peta | Rute biasa selama pantauan |
|---|---:|---:|---|
| Kab. Merauke, banjir | 7,8 s | 3,57 MB | 600 dari 600 dijawab 200; paling lambat 1,3 s |
| Kab. Asmat, banjir | 4,2 s | 2,34 MB | 600 dari 600 dijawab 200; paling lambat 0,3 s |

Pantauan ketiga (678 permintaan, semuanya 200) berjalan bersamaan dengan test browser fitur ini terhadap produksi, yang lulus 11 dari 11; hitungan yang diminta di pantauan itu ternyata ringan (Merauke, longsor, 2,0 s). Ringkasan Raja Ampat yang tersimpan sebelum ketiga pantauan masih dijawab dari simpanan sesudahnya, jadi proses API tidak dimulai ulang. Jeda 502 tidak muncul lagi. Buktinya dua hitungan berat tanpa jeda, sesudah satu jeda pada kode sebelumnya; penyebab jeda yang pertama tetap belum dibuktikan dari log server.

Di browser (Chrome, build produksi) Merauke tampil lengkap tanpa galat; dari membuka tautan langsung sampai poligon tergambar ±5,6 detik, termasuk memuat aplikasinya. Lapisan analisis terdiri dari tujuh bentuk vektor (peredup, empat kelas, dua garis batas) ditambah titik catatan dan titik pantau.

## Pengujian

| Jenis | Hasil | Catatan |
|---|---|---|
| Server (`node --test`), basis data uji `sigap_test` | 314 dari 314 lulus | 23 baru: 12 fungsi murni, 11 integrasi (termasuk batas waktu dengan kueri yang sengaja lambat, urutan antrean, dan koneksi yang ditutup sesudah hitungan berat) |
| Browser, Chrome, terhadap produksi | 13 dari 13 sesudah perbaikan legenda dan medan 3D hidup di sana (terlihat pukul 23.43 WIB); sebelumnya 11 dari 11 pada putaran kedua dan sesudah penguatan kedua | putaran pertama 10 dari 11, lihat "Kejadian di produksi". Pada putaran terakhir test medan 3D umum (`tests/medan-3d.spec.js`) 5 dari 5 dan tiruan layar HP 1 dari 1 juga dijalankan terhadap produksi, dan empat bundle yang disajikan produksi sama byte demi byte dengan build yang diuji di laptop |
| Browser, Chrome desktop (`tests/analisis-wilayah.spec.js`) | 16 dari 16 lulus | termasuk PDF satu halaman A4, satu test dengan gerakan biasa, dua test tata letak peta (legenda di samping wilayah, klik bidang kelas di medan 3D), dan tiga test suara narasi dengan mesin suara tiruan. Sebelum test suara ditambahkan: 13 dari 13, diulang dua kali 26 dari 26 |
| Browser, Edge desktop | 16 dari 16 lulus | Edge terpasang (`channel: msedge`), build produksi lokal |
| Browser, layar HP 390 × 844 | 1 dari 1 lulus | Chrome sistem meniru HP; profil HP bawaan Playwright butuh Chromium yang belum terpasang |
| Seluruh test browser di Chrome, sore (44 test) | 41 lulus, 3 gagal | ketiganya batas waktu sumber luar, bukan logika: GDACS tidak terhubung dan ZKGT lambat (P1 lapisan), OpenTopoMap 5,3 s (P1 peta dasar), profil Makassar 5,007 s dari batas 5 s (L4) |
| Seluruh test browser di Chrome, malam (46 test) | 44 lulus, 2 gagal | P1 lapisan lagi (lima lapisan sumber luar melewati batas 3 s), dan test luas gabungan: satu permintaan ke server pratinjau lokal ditolak di tingkat jaringan (`ERR_CONNECTION_REFUSED`); test itu lulus 5 dari 5 saat diulang |

Tabel di atas adalah keadaan 13 Desember. Angka sesudah tahap 2, bagian medan, infografis berseri, dan putaran tinjauan 14 Desember (server 332 dari 332, uji unit tanpa browser 29 dari 29, Chrome 34 dari 34, Edge 34 dari 34, tiruan layar HP 7 dari 7) ada di [dokumen tahap 2](analisis-wilayah-tahap-2.md), bagian 2.11.5.

Yang **belum** diuji: Firefox dan Safari (WebKit), karena browser Playwright-nya belum terpasang di laptop ini; HP sungguhan; bunyi suara narasi (yang diuji adalah apa yang diminta aplikasi kepada mesin suara, dengan mesin suara tiruan; browser yang dijalankan otomatis di laptop ini tidak punya suara Indonesia, jadi bunyinya belum pernah didengar dalam pengujian); pembaca layar; hasil cetak di printer fisik.

## Naskah demo 90 detik

1. Buka `/?analisis=13.71`. "Ini Kota Padang. 38,8% luasnya masuk kelas bahaya longsor tinggi menurut InaRISK BNPB."
2. Ketuk baris **Tinggi**. "Kelas ini yang tersorot di peta. Empat baris ini berjumlah seluas wilayahnya, karena sel raster dipotong di garis batas." (Angka yang tampil berjumlah 698,1 dan luas wilayahnya 698,2 km²: selisih pembulatan tiap baris, dan catatan di bawah tabel mengatakannya.)
3. Buka **Cara level ini dihitung**. "Level Waspada untuk 14 Desember berasal dari hujan 25,9 mm dan 29,2 mm dua hari sebelumnya, skor 2,82, melewati ambang pertama, di zona kelas tinggi."
4. Gulir ke catatan longsor. "Tiga catatan PVMBG, terlalu sedikit untuk disimpulkan, dan kami menulisnya begitu."
5. Pilih pembanding **Kabupaten Bandung Barat**. "Kelas tingginya lebih luas, 298,9 km², tetapi bagiannya lebih kecil, 23,2%."
6. **Putar cerita**, biarkan sampai adegan medan 3D. **Selesai**.
7. **Infografis**, lalu **Cetak atau simpan PDF**.

Pertanyaan yang mungkin muncul:

- *Dari mana kelas bahayanya?* Indeks bahaya InaRISK BNPB, disimpan sebagai raster kelas ±550 m. SIGAP tidak membuat peta bahaya sendiri.
- *Mengapa angkanya beda dengan tab Sintesis?* Sintesis memakai hitungan sel utuh untuk 514 wilayah; di sini sel dipotong di batas. Tabel di bagian Metode menunjukkan keduanya. Di kedua tempat kelas tinggi yang ada tetapi sangat sempit ditulis "< 0,1%", tidak "0%". Karena cara hitungnya berbeda, satu wilayah bisa "0%" di Sintesis (tidak ada sel utuh berkelas tinggi) dan "< 0,1%" di sini (ada potongan sel di garis batas); pada data 13 Desember itu terjadi di satu kabupaten ([dokumen tahap 2](analisis-wilayah-tahap-2.md), bagian 2.14.2).
- *Apakah ini akurat?* Yang teruji adalah pemicu hujannya (AUC 0,716 pada 294 longsor 2022–2025). Peta kelasnya milik BNPB; perbandingan dengan catatan di sini deskriptif.
- *Mengapa banjir tidak punya riwayat?* SIGAP belum punya inventaris banjir bertitik, dan arsip longsor tidak dipakai sebagai pengganti.
- *Apa arti "tanpa kelas"?* Indeks nol atau tanpa nilai di raster. Keduanya tidak bisa dibedakan dan tidak berarti aman.

## Yang belum ada

- **Analisis per DAS (mis. DAS Kuranji).** Belum ada poligon DAS di basis data. Batas resminya sudah ditemukan pada 14 Desember 2026 di layanan peta Kementerian Kehutanan (kode DAS 0410027, 213,3 km², Kepmenhut 150/2025), tetapi geometrinya belum diambil: jalur yang disebut aturannya untuk data format GIS adalah permohonan, dan itu keputusan pemilik proyek. Pilihan cara memperolehnya dan draf suratnya ada di [draf-permohonan-data-das-kuranji.md](draf-permohonan-data-das-kuranji.md); draf itu belum dikirim. Sampai batasnya ada dan sumbernya tercatat, hasil tidak boleh diberi nama "DAS Kuranji", dan batas Kota Padang tidak dipakai sebagai penggantinya. Mesin potongnya tidak bergantung pada jenis poligon, jadi batas DAS bisa dipakai begitu tersedia.
- **Peta kerawanan lima parameter (hujan, batuan, tanah, lereng, penggunaan lahan).** Tidak dibangun, dan alasannya terukur: bobot yang disebut berasal dari "Puslittanak 2004" ternyata berbeda antarpublikasi. Gambar rujukan memuat hujan 20%, batuan 20%, tanah 15%, lereng 30%, lahan 15%. Satu jurnal (JGIA) memuat lereng 30%, hujan 20%, batuan 20%, penutupan lahan 20%, tanah 10%. Jurnal lain (Unpad) mengutip hujan 30%, batuan 20%, tanah 10%. Dokumen aslinya tidak ditemukan dalam pencarian ini. Selama sumber primernya belum dibaca, memilih salah satu berarti menetapkan bobot tanpa dasar. Lima data mentahnya (hujan tahunan, litologi, tanah, DEM, penggunaan lahan) juga belum ada di SIGAP. Bila nanti dibangun, hasilnya harus berlabel "kerawanan eksperimental", terpisah dari kelas bahaya InaRISK dan dari indikasi SIGAP, dan diuji terhadap inventaris yang tidak dipakai menyusunnya.
- **Penduduk terpapar dan dampak ekonomi.** Tidak ada data penduduk bergrid di SIGAP; tidak diperkirakan dari persen luas.
- **Inventaris banjir bertitik.**
- **Video.** Cerita Peta bisa direkam layar, tetapi ekspor video tidak dibuat.

## Tahap berikutnya

1. Muat batas DAS dari sumber resmi (KLHK/BPDAS) dengan catatan sumber dan tanggal, lalu buka analisis per DAS dengan mesin yang sama.
2. Verifikasi metode dan data lima parameter; bila lolos, bangun satu area percontohan berlabel eksperimental dan uji terhadap inventaris.
3. Uji di Firefox, WebKit, dan HP sungguhan; dengarkan suara narasi di browser sungguhan, dengan suara terpasang dan dengan suara daring. Perangkat uji dengarnya sudah ada (`npm run uji-dengar` di `e2e/`; dokumen tahap 2, bagian 3.1).
4. Infografis potret 4:5 untuk media sosial dan ekspor CSV catatan.

## Rujukan yang diperiksa untuk bagian "Yang belum ada"

Dibuka lewat pencarian web pada 13 Desember 2026. Ini sumber sekunder; tidak satu pun dipakai sebagai parameter hitung.

- Jurnal yang mengutip model Puslittanak dengan bobot lereng 30%: <https://jgia.itp.ac.id/index.php/jgia/article/download/18/18/41>
- Jurnal yang mengutip bobot hujan 30%: <https://journals.unpad.ac.id/geoscience/article/download/57217/23551>
- Katalog Satu Data, contoh batas DAS tingkat daerah (DAS Citarum, 1:250.000): <https://katalog.satudata.go.id/fa_IR/dataset/peta-batas-das-citarum-skala-1-2500001>
- Pedoman Geoportal Kebijakan Satu Peta: <https://onemap.big.go.id/Buku_Pedoman_Geoportal%20KSP_v2.pdf>
