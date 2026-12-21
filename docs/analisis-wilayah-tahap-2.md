# Analisis Wilayah tahap 2: audit, pekerjaan, riset, dan peta jalan

Ditulis 14 Desember 2026. Dokumen ini melanjutkan [analisis-wilayah.md](analisis-wilayah.md). Isinya: apa yang ditemukan saat fitur diperiksa ulang, apa yang sudah diubah dan diuji, hasil riset untuk tiga hal yang belum dibangun (suara narasi, DAS Kuranji dan model lima parameter, infografis berseri), penilaian kritis, dan urutan kerja berikutnya.

Butir peta jalan 3a (ketinggian dan lereng tiap kelas sebagai fitur) dan 3b (infografis berseri) dikerjakan langsung sesudahnya pada hari yang sama dan dicatat di bagian 2.6 sampai 2.9. Siangnya seluruh pekerjaan itu diperiksa pihak independen; perbaikan dan penyempurnaan sesudah pemeriksaan itu ada di bagian 2.11, rencana verifikasi sesudah deploy di 2.12, jalur suara narasi di 3.1, dan draf permohonan batas DAS di [dokumen tersendiri](draf-permohonan-data-das-kuranji.md).

Sorenya narasi diperiksa terhadap data semua kab/kota (2.13), lalu dua keputusan tentang kalimat medan dan persen di tab Sintesis dikerjakan (2.14, dengan langkah verifikasi produksi di 2.14.5).

Pekerjaan sampai bagian 2.13 sudah ada di repositori sejak 14 Desember 2026. Dokumen ini tidak mencatat apakah sebuah putaran sudah tayang di produksi; cara memeriksanya ada di 2.12 dan 2.14.5.

## 1. Audit

Dua sumber dipakai: pemeriksaan independen terhadap produksi (`e2e/hasil/cek-produksi-20261213-234352/`, 13 Desember 23.43 WIB, 15 tangkapan layar) dan pemeriksaan ulang oleh penulis dokumen ini.

| Temuan | Bukti | Tindakan |
|---|---|---|
| Di HP, tombol peta menutupi wilayah yang sedang dibaca | Pemeriksaan independen, layar 320 × 640 saat cerita: 435 dari 601 titik contoh poligon tertutup; layar 390 × 844: 137 dari 1.204. Di 320 px bilah alat membentuk kisi 3 × 3 tepat di atas wilayah | Diperbaiki (bagian 2.1) |
| Gulir mendatar di layar 320 px | Panel selebar 334 px di layar 320 px. Penyebabnya dua tabel, bukan satu: tabel pembanding nasional (335 px) dan tabel fasilitas (312 px) | Diperbaiki |
| Di HP, narasi cerita jatuh di bawah lipatan | Pada 320 × 640 kartu cerita hanya memuat kepala, kendali, dan judul; teks narasinya tidak terlihat tanpa menggulir | Diperbaiki |
| Cerita bertanya tetapi tidak menjawab | Adegan "Sebaran kelas" berakhir dengan "Di bagian mana kelas tinggi paling banyak terlihat?" dan cerita langsung pindah topik | Dijawab dengan hitungan (bagian 2.3) |
| Gambar tidak mengikuti kalimat | Seluruh narasi satu adegan tampil sekaligus dan petanya diam | Narasi dan peta berjalan per kalimat (bagian 2.2) |
| Adegan yang berganti cepat meninggalkan peta setengah berganti zoom | Pada mode "kurangi gerakan", perpindahan kamera masih memakai animasi zoom singkat Leaflet (±250 ms). Perpindahan berikutnya yang datang selama animasi itu diabaikan atau ditimpa saat animasi selesai. Terlihat sebagai ubin lama yang diperbesar 11 kali dan garis batas yang terpotong | Diperbaiki (bagian 2.4) |
| Medan 3D tertinggal terbuka | Bila adegan "Bentuk medan" ditinggalkan sebelum medannya selesai dibuka, medan tetap terbuka di adegan berikutnya | Diperbaiki |
| Kamera medan 3D tertinggal jauh atau kurang miring | Ditemukan saat adegan medan dilihat ulang untuk butir 3a. Bila adegan itu dituju selagi peta 2D masih berpindah (dari pandangan provinsi, atau dari adegan "Bagian terluas"), medan dibuat dari posisi sesaat peta 2D. Perpindahan yang selesai sebelum medan siap tidak pernah disusul: satu kota tampil sekecil titik di tengah satu pulau. Perpindahan yang selesai sesudahnya memotong gerakan miring: kamera berhenti di 52°, bukan 60° | Diperbaiki (bagian 2.7) |
| Daftar "Metode", langkah hitung indikasi, dan "Batas tafsir" di panel tampil tanpa nomor, butir, dan indentasi | Ditemukan saat komponen itu dipakai ulang di infografis berseri. Aturan dasar situs (`ul[class], ol[class]` di `base.css`) lebih spesifik daripada satu kelas, jadi gaya daftar yang sudah ditulis sejak tahap 1 tidak pernah berlaku, juga di produksi | Diperbaiki (bagian 2.9) |
| Suara narasi tidak konsisten antarperangkat | Laptop pengembangan tanpa suara Indonesia terpasang | Pemutar kini memakai rekaman pria SIGAP dan tetap menyediakan suara browser bila ada (bagian 3.2) |
| CEWS BMKG menjawab 502 | BMKG menolak akses otomatis; antarmuka sudah menuliskannya | Tidak berubah; menunggu jawaban BMKG |
| Lingkup masih wilayah administrasi | DAS Kuranji dan lima parameter belum ada | Diteliti (bagian 4) |

Angka "titik tertutup" milik pemeriksaan independen dan ukuran "garis batas terlihat" di bawah memakai cara ukur yang berbeda, jadi keduanya tidak untuk dikurangkan satu sama lain.

## 2. Yang dikerjakan

### 2.1 Tata letak HP

- **Alat peta dilipat.** Selama analisis wilayah di HP (dan selama cerita di semua layar), seluruh grup alat disembunyikan di balik satu tombol. Tidak ada alat yang hilang: tombol itu membukanya lagi.
- **Ruang kamera diukur, bukan ditebak.** Di HP, jarak aman di kanan peta dihitung dari kontrol yang benar-benar tampil saat itu.
- **Selama cerita di HP** bilah atas dan tombol legenda disembunyikan, lembar bawah setinggi kartu cerita (292 px), kendali putar sebaris di dasar kartu, dan narasi terlihat di atasnya. Kalimat yang sedang dibaca digulir ke dalam pandangan.
- **Tabel tidak pernah melebarkan panel.** Di layar di bawah 360 px selang kepercayaan turun ke baris kedua di selnya; bila tetap tidak muat, gulirnya ada di tabel sendiri.

Diukur di Chrome dengan tiruan layar HP, Kota Padang. Ukurannya: 240 titik contoh di sepanjang garis batas wilayah; sebuah titik terlihat bila berada di layar dan elemen teratas di sana adalah peta, bukan kontrol atau panel.

| Layar | Garis batas terlihat saat analisis | Saat cerita | Lebar isi panel |
|---|---:|---:|---|
| 320 × 640 | 100% | 100% | 320 dari 320 px, juga setelah tabel pembanding nasional dibuka (sebelumnya 334) |
| 390 × 844 | 100% | 100% | 390 dari 390 px |
| 1.440 × 900 | 100% | 100% | tidak berlaku |

### 2.2 Cerita sebagai panggung

Selama cerita, petanya yang menjadi panggung. Panel samping mengecil menjadi kartu cerita di kiri bawah, legenda dan alat peta dilipat, kolom cari disembunyikan. Kunci warna kelas pindah ke kartu cerita.

- **Dari gambaran luas ke wilayahnya.** Adegan pertama dibuka dari pandangan provinsi dengan garis besar provinsinya, lalu kamera masuk ke wilayah saat kalimat temuannya dibaca.
- **Peta mengikuti kalimat.** Tiap adegan terdiri dari beberapa ketukan (kalimat). Kalimat yang sedang dibaca ditandai di teks, dan petanya berubah bersamanya: di adegan "Sebaran kelas" kelas rendah dan sedang muncul dulu, lalu bagian tanpa kelas, lalu kelas tinggi disorot. Dengan suara menyala, pergantian ketukan mengikuti mulainya tiap kalimat yang dibacakan.
- **Angka yang mudah dibayangkan.** Persen temuan utama diulang sebagai frekuensi alami: 38,8% menjadi "sekitar 4 dari setiap 10 kilometer persegi", 4,7% menjadi "sekitar 1 dari setiap 20". Pembulatannya kasar dan selalu disertai "sekitar"; angka persisnya ada di kalimat sebelumnya.
- **Bisa dihentikan untuk dijelajahi.** Menggeser atau memperbesar peta saat cerita diputar menjedanya, dengan keterangan. Saat dijeda, kelas bisa disorot dengan klik. Lanjut mengembalikan pandangan adegan itu.
- **Bab.** Tiap adegan bisa dituju langsung dari garis bab, yang namanya terbaca pembaca layar.
- **Papan ketik.** Spasi atau K untuk putar dan jeda, panah kiri dan kanan untuk pindah adegan, Home ke awal, M untuk suara, F untuk layar penuh, Escape untuk selesai.
- **Penutup yang bisa ditindaklanjuti.** Adegan terakhir menawarkan infografis.

Identitas visualnya tetap: panel grafit polos, satu aksen biru, warna mencolok hanya untuk data. Tidak ada gradien.

### 2.3 "Bagian terluas": cerita menjawab pertanyaannya sendiri

Server kini menghitung bidang kelas tinggi terluas yang bersambung, dan cerita mendapat adegan "Bagian terluas" yang mendekat ke bidang itu.

Cara hitungnya: poligon kelas tinggi yang sudah dipotong di batas wilayah dipecah menjadi bagian-bagiannya (`ST_Dump`), tiap bagian diukur luas geodesiknya, dan yang terluas diambil. "Bersambung" berarti sel raster yang bersisian. Dua sel yang hanya bertemu di sudut dihitung sebagai dua bidang, karena begitulah penyatuan persegi bekerja; ini diuji dengan raster buatan (24, 6, dan 1 sel). Tepi bidang mengikuti sel ±550 m, bukan bentuk lereng di lapangan, dan narasinya mengatakan begitu.

Dari basis data lokal, 14 Desember 2026:

| Wilayah, bahaya | Kelas tinggi | Bidang terluas | Bagian dari kelas tinggi | Jumlah bagian |
|---|---:|---:|---:|---:|
| Kota Padang, longsor | 271,1 km² | 151,4 km² | 55,8% | 38 |
| Kab. Bandung Barat, longsor | 298,9 km² | 44,3 km² | 14,8% | 163 |
| Kota Padang, banjir | 32,5 km² | 3,1 km² | 9,5% | 42 |
| Kab. Raja Ampat, longsor | 1.763,8 km² | 291,0 km² | 16,5% | 612 |
| Kab. Merauke, banjir | 20.762,6 km² | 5.440,7 km² | 26,2% | 5.771 |

Jumlah bagian memuat juga potongan kecil di garis batas, jadi tidak dipakai dalam narasi. Waktu permintaan pertama tidak berubah berarti (Merauke 3,65 s, sebelumnya 3,76 s di laptop yang sama); puncak memori belum diukur ulang.

### 2.4 Gerak kamera

- Pada mode "kurangi gerakan" kamera kini benar-benar langsung berpindah, tanpa animasi zoom singkat. Ini berlaku untuk seluruh aplikasi, bukan hanya cerita.
- Membuka medan 3D butuh waktu karena kodenya baru diunduh saat itu. Bila adegannya sudah berganti ketika medan selesai dibuka, medan itu sekarang ditutup lagi.

### 2.5 Pengujian tahap 2 (sebelum butir 3a)

| Jenis | Hasil | Catatan |
|---|---|---|
| Server, basis data uji `sigap_test` | 315 dari 315 | 1 baru: bidang terluas pada satu jalur utuh dan pada tiga bidang terpisah |
| Browser, Chrome desktop | 18 dari 18 | 2 baru: cerita sebagai panggung (pembuka provinsi, kalimat ditandai, bab, papan ketik, jeda saat peta digeser, adegan bagian terluas, perpindahan adegan cepat, penutup ke infografis); medan 3D yang ditinggalkan sebelum siap |
| Browser, Edge desktop | 18 dari 18 | Edge terpasang, konfigurasi sementara |
| Browser, tiruan layar HP | 3 dari 3 | 2 baru: wilayah terlihat utuh dan tanpa gulir mendatar di 390 × 844 dan di 320 × 640 |
| Test medan 3D umum, Chrome | 5 dari 5 | |
| Test HP baru terhadap produksi (kode lama) | 2 dari 2 gagal | seperti seharusnya: di sana alat belum terlipat |
| Seluruh test browser di Chrome (51 test) | 50 lulus, 1 gagal | Yang gagal P1 lapisan, karena lima lapisan sumber luar melewati batas 3 detik (GDACS 5,0 s; ZKGT dan zona rawan cuaca ekstrem 30 s; hujan terukur 4,8 s; hujan satelit 4,6 s). Bukan dari perubahan ini |

Angka sesudah butir 3a ada di bagian 2.8.

### 2.6 Kelas terhadap medan (butir 3a)

Panel mendapat bagian **Kelas terhadap medan**: ketinggian dan lereng sel tiap kelas bahaya, sebagai deskripsi letak kelas. Tidak ada bobot, ambang, atau kelas baru, dan tidak ada kalimat sebab-akibat.

Cara hitungnya (`server/src/risk/medan-kelas.js`, rute `GET /api/analisis-wilayah/:kode/medan?bahaya=`):

1. **Sel.** Pusat tiap sel raster kelas (0,005°) yang berada di dalam wilayah, dengan kelas kedua bahaya di titik itu. Titiknya dibangkitkan dari batas wilayah, bukan dari petak raster: petak raster yang seluruhnya tanpa kelas dibuang saat data dimuat, jadi sel "tanpa kelas" di petak itu tidak akan terhitung bila dibaca dari rasternya. Di Kabupaten Merauke 5.883 dari 5.885 sel contoh longsor adalah tanpa kelas; versi pertama hitungan ini (dibaca dari petak raster) akan kehilangan hampir semuanya.
2. **Contoh untuk wilayah besar.** Anggarannya 6.000 sel. Wilayah yang lebih besar diambil tiap sel ke-k ke timur dan ke utara (Merauke k = 5, Raja Ampat k = 2), dan k ditulis di panel.
3. **Elevasi.** Terrain Tiles (sumber yang sama dengan tampilan 3D; di Indonesia dari SRTM), pada **zoom 10 untuk semua wilayah**, piksel ±153 m. Satu zoom dipakai karena lereng bergantung pada resolusi dan angka antarwilayah harus sebanding. Piksel laut (elevasi negatif) dihitung 0 m. Server tidak punya pustaka gambar, jadi ubin PNG diurai dengan pengurai kecil di atas zlib bawaan Node.
4. **Lereng.** Metode Horn pada jendela 3 × 3 piksel, dalam derajat.
5. **Ringkasan.** Tiap sel mendapat rata-rata elevasi dan lereng dari piksel yang pusatnya di dalam tapaknya (±13 piksel); tiap kelas diringkas dengan nilai tengah dan kuartil dari nilai per sel. Kelas dengan kurang dari 30 sel hanya dilaporkan jumlahnya.
6. **Sekali untuk dua bahaya.** Longsor dan banjir memakai elevasi yang sama, dengan kelas masing-masing di tiap sel. API menyimpan hasil per kabupaten atau kota di memori hingga 24 jam dan di tabel `medan_kelas` (migrasi 015). Setiap permintaan memeriksa revisi peta di `versi_peta` (migrasi 017). Perubahan raster atau batas wilayah membatalkan cache memori setelah transaksi selesai. Di luar cache memori, server memeriksa versi raster kelas, batas wilayah, dan metode perhitungan sebelum memakai tabel. Jika ketiganya masih cocok, hasil tersimpan bisa dipakai tanpa mengunduh ulang ubin. Jika tabel belum tersedia, API tetap bisa menghitung dan menyimpan hasil di memori.

Di panel, tiap kelas digambar sebagai satu baris pada sumbu yang sama: batang dari kuartil pertama sampai ketiga, garis tegak di nilai tengah, dan nilai tengahnya ditulis di kanan. Lereng disebut lebih dulu untuk longsor, ketinggian lebih dulu untuk banjir. Ada tampilan tabel dan tautan ke data JSON-nya, dan Terrain Tiles masuk daftar sumber data panel bila bagian ini memang memuat angka (bagian 2.11.1). Warna batang adalah warna kelas di peta, bukan palet baru. Pemeriksa palet meluluskan keterbedaannya untuk buta warna (selisih terkecil antarwarna bersebelahan 14,0) dan kontrasnya terhadap panel gelap, tetapi menandai kuning sebagai terlalu terang untuk palet kategorikal (kontras 1,55 terhadap latar putih) dan abu-abu "tanpa kelas" sebagai tak berwarna, yang memang disengaja. Karena itu tiap baris tetap berlabel teks, batangnya bergaris tepi, dan tabelnya tersedia.

Dari basis data lokal, 14 Desember 2026 (nilai tengah; rentang kuartil ada di panel):

| Wilayah, bahaya | Sel (langkah) | Kelas tinggi | Kelas sedang | Kelas rendah | Tanpa kelas |
|---|---:|---|---|---|---|
| Kota Padang, longsor | 2.268 (1) | 17,7° · 566 m | 12,9° · 309 m | 15,2° · 827 m | 0,8° · 13 m |
| Kota Padang, banjir | 2.268 (1) | 0,5° · 6 m | 0,6° · 10 m | 0,6° · 10 m | 15,3° · 506 m |
| Kab. Bandung Barat, longsor | 4.215 (1) | 11,6° · 897 m | 7,4° · 903 m | 5,9° · 789 m | 2,1° · 653 m |
| Kab. Raja Ampat, longsor | 5.982 (2) | 11,7° · 202 m | 8,4° · 156 m | 9,2° · 114 m | 1,8° · 37 m |
| Kab. Malinau, longsor | 5.071 (5) | 16,1° · 771 m | 10,3° · 829 m | 12,3° · 769 m | 2,3° · 198 m |
| Kab. Maluku Tengah, longsor | 2.986 (3) | 17,3° · 692 m | 10,6° · 410 m | 8,1° · 168 m | 1,5° · 34 m |
| Kab. Pangkajene dan Kepulauan, longsor | 2.856 (1) | 14,7° · 265 m | 9,6° · 376 m | 10,0° · 204 m | 0,5° · 6 m |
| Kab. Merauke, banjir | 5.885 (5) | 0,4° · 9 m | 0,7° · 16 m | 0,7° · 18 m | 0,9° · 35 m |
| Kab. Merauke, longsor | 5.885 (5) | tidak ada | tidak ada | 2 sel, tidak diringkas | 0,6° · 15 m |

Yang terbaca, sebagai deskripsi:

- Untuk longsor, pada keenam wilayah berkelas di atas sel kelas tinggi berada di lereng paling curam dan sel tanpa kelas di medan paling landai.
- Urutannya tidak selalu searah: di empat dari enam wilayah itu (Kota Padang, Raja Ampat, Malinau, Pangkajene dan Kepulauan) nilai tengah lereng kelas rendah lebih besar daripada kelas sedang. Panel menuliskan pasangan angka itu bila terjadi, tanpa menerangkan sebabnya; sebabnya tidak bisa ditentukan dari data ini.
- Untuk banjir, pada dua wilayah di atas sel kelas tinggi berada di ketinggian terendah dan hampir datar.
- Enam wilayah ini dipilih karena ukurannya atau karena sudah dipakai sebagai contoh, bukan diambil acak; pola di atas tidak untuk digeneralisasi ke 514 kab/kota.

Cerita ikut memakai angkanya. Adegan **Bentuk medan** kini punya ketukan dari data: kelas tertinggi yang terukur, pembandingnya, pasangan yang berlawanan urutan bila ada, lalu batas tafsirnya, dan tiap ketukan menyorot kelas yang sedang disebut. Adegan itu sekarang ada juga di HP dan pada mode "kurangi gerakan" (di peta 2D); di desktop dengan gerakan biasa ia tetap membuka medan 3D.

Sumber elevasi berada di luar, jadi bagian ini bisa lebih lambat daripada yang lain atau tidak tersedia:

| Keadaan | Yang terjadi |
|---|---|
| Permintaan pertama untuk satu wilayah, di laptop pengembangan | Kota Padang 2,6 s (4 ubin), Kab. Merauke 8,0 s (52 ubin); bahaya kedua 3–4 ms |
| Sambungan ke sumber putus sesaat | Terukur dua kali berturut-turut dalam satu detik pada satu ubin. Tiap ubin dicoba sampai empat kali dengan jeda 1, 2, dan 4 detik |
| Sumber tidak bisa dihubungi | Jawaban 503 `elevasi_tidak_tersedia`; panel menulis "Bagian ini belum tersedia" dengan tombol **Coba lagi**, bagian lain tetap tampil. Selama 30 detik berikutnya permintaan dijawab langsung tanpa mencoba sumbernya, supaya permintaan tidak mengantre menunggu batas waktu yang sama. Kegagalan tidak disimpan |
| Memori | Hitungan berjalan satu wilayah sekali. Tambahan memori terukur ±25 MB untuk Merauke di laptop. Diukur ulang pada proses API yang baru dinyalakan: 63 MB saat mulai, puncak 111 MB selama enam wilayah contoh dihitung berturut-turut, 96 MB sesudahnya (bagian 2.12). Di server produksi belum diukur |

Halaman medan di infografis dikerjakan sesudahnya (bagian 2.9) dan ditata ulang sesudah tinjauan (bagian 2.11.2). Yang tidak dikerjakan: pembatas laju khusus untuk rute ini (hitungannya berurutan dan hasilnya disimpan, sama seperti rute analisis lain).

Dua hal di panel ikut dirapikan karena bagian ini tiba belakangan:

- **Bagian yang sedang dibaca tidak tergeser.** Panel disusun ulang di tempat setiap kali hitungan tambahan tiba (medan, luas gabungan, wilayah pembanding). Dulu letak gulirnya saja yang dipertahankan, jadi bagian di bawah bagian yang bertambah tinggi ikut terdorong: terukur 537 px untuk bagian medan. Sekarang bagian pertama yang terlihat dijadikan jangkar dan tetap di tempatnya.
- **Fokus papan ketik tidak hilang.** Bila kendali yang sedang difokus lenyap saat panel disusun ulang (tombol **Coba lagi** sesudah ditekan), fokus pindah ke judul bagiannya, bukan ke awal halaman. Rincian yang sedang dibuka dikenali dari bagian dan judulnya, bukan dari urutannya.

### 2.7 Kamera medan 3D menyusul peta 2D

Medan 3D mengambil posisi kameranya dari peta 2D saat adegannya dibuat. Bila peta 2D masih berpindah pada saat itu, ada dua akibat, bergantung mana yang selesai lebih dulu (lihat tabel audit). Sekarang, begitu medan siap, pandangan peta 2D dibandingkan dengan pandangan saat adegan dibuat; bila berbeda, kamera 3D langsung menuju pandangan yang sekarang sambil dimiringkan. Selama kamera masih bergerak ke kemiringan otomatis, kemiringan sesaatnya tidak lagi dibaca sebagai "pengguna mengatur kemiringan sendiri". Perbaikan ini ada di `web/src/features/terrain.js`, jadi berlaku untuk tampilan 3D di seluruh aplikasi, bukan hanya cerita.

### 2.8 Pengujian sesudah butir 3a

Angka di tabel ini diambil sebelum butir 3b. Angka akhir, sesudah 3b, ada di bagian 2.10.

| Jenis | Hasil | Catatan |
|---|---|---|
| Server, basis data uji `sigap_test` | 331 dari 331 | 16 baru. Unit (10): pengurai PNG terhadap pengurai rujukan, semua jenis saringan PNG, berkas yang ditolak, elevasi Terrarium, piksel Web Mercator, ubin yang dibutuhkan, kuartil, lereng bidang miring ke tiga arah, laut 0 m, batas 30 sel. Integrasi (6): kelas, elevasi, dan lereng pada wilayah dan bidang miring buatan yang jawabannya diketahui; sel di luar petak raster; contoh sistematis; wilayah lebih kecil dari satu sel; sumber gagal, jeda, lalu pulih; raster satu bahaya belum dimuat |
| Pengurai PNG terhadap rujukan independen | sama byte demi byte | Empat ubin elevasi asli (10/797/514, 10/797/515, 10/798/514, 10/903/535) diurai dengan pengurai SIGAP dan dengan Pillow 13: sidik SHA-256 seluruh piksel, elevasi terendah, tertinggi, dan jumlahnya sama. Potongan 64 × 64 piksel dari ubin pertama disimpan sebagai berkas uji tetap |
| Perubahan yang sengaja merusak kode | 25 dari 25 tertangkap | 7 pada hitungan (pembagi dan bobot Horn, batas 0 m laut, dua saringan PNG, piksel sekeliling, tapak sel); 12 pada pemuat, dalam dua putaran karena pemuatnya diubah di tengah jalan menjadi sekali hitung untuk dua bahaya (jeda, langkah contoh, sel tanpa petak raster, pusat sel, kegagalan yang tersimpan, kelas dua bahaya tertukar, raster belum dimuat, urutan sel); 6 pada web (ujung batang, sumbu, panel sesudah cerita, sorotan ketukan, jangkar gulir, fokus sesudah coba lagi). Tiap perubahan membuat sedikitnya satu test gagal |
| Browser, Chrome desktop (`analisis-wilayah.spec.js`) | 23 dari 23 | 5 baru: angka panel, grafik, dan tabel terhadap API (termasuk letak batang pada sumbunya); sumber gagal, coba lagi dari papan ketik, data yang tiba saat cerita diputar, dan adegan ceritanya; bagian yang tiba belakangan tidak menggeser bagian yang sedang dibaca; wilayah tanpa sel dan sel terlalu sedikit; kamera 3D saat melompat dari pandangan provinsi |
| Test kamera 3D pada kode lama | gagal, seperti seharusnya | "Relief diperbesar 3× (otomatis) · miring 52°", bukan 60° |
| Browser, Edge desktop | 23 dari 23 | konfigurasi sementara |
| Browser, tiruan layar HP | 5 dari 5 | 2 baru: bagian medan muat di 390 × 844 dan 320 × 640 (nama baris tidak terpotong, lintasan grafik paling sempit 124 px, tanpa gulir mendatar), dan cerita memuat adegan medan tanpa 3D |
| Test medan 3D umum, Chrome | 5 dari 5 | |
| Seluruh test browser di Chrome (56 test, sebelum test jangkar gulir ditambahkan) | 54 lulus, 1 gagal, 1 dilewati | Yang gagal P1 lapisan lagi: tiga lapisan sumber luar melewati batas 3 detik (ZKGT dan zona rawan cuaca ekstrem 30 s, hujan satelit 3,8 s). Yang dilewati adalah test peringatan CAP BMKG, yang melewati dirinya bila tidak ada peringatan yang sedang berlaku. Bukan dari perubahan ini |

Build yang diuji: `main-mAm1sQd0.js`, `main-CwHx8_QC.css`, `analisis-wilayah-B5mkO0xG.js`, `infografis-wilayah-BXluInsZ.js`; `scene-CFb_Gbwi.js` tidak berubah.

Yang belum diuji: HP sungguhan, Firefox, Safari, pembaca layar, layar penuh di proyektor, bunyi suara narasi, dan bagian medan di server produksi (sambungan dari sana ke sumber elevasi, waktu, dan memori).

### 2.9 Infografis berseri (butir 3b)

Dialog **Infografis** kini punya dua bentuk dari potret data yang sama: **1 halaman** (lembar ringkas yang lama, tetap bawaan dan tidak berubah) dan **Seri N halaman**, satu pokok per halaman A4. Halaman hanya dibuat bila datanya ada, jadi jumlahnya mengikuti wilayah dan bahayanya.

Tabel di bawah menggambarkan isi halaman sesudah ditata ulang pada putaran tinjauan (bagian 2.11.2). Keadaan bagian yang belum tiba, gagal, atau tidak ada, beserta tombol **Perbarui seri**, ada di bagian 2.11.1.

| Halaman | Isi | Dibuat bila |
|---|---|---|
| Temuan utama | Angka temuan, kalimatnya, frekuensi alaminya, peta kelas selebar halaman dengan inset provinsi, sebaran kelas, dan **Yang terbaca dari data**: satu atau dua kalimat per jenis bukti dengan nomor halaman rinciannya (luas gabungan dan fasilitas kini di kalimat itu) | selalu |
| Bagian terluas | Peta didekatkan ke bidang kelas tinggi terluas yang bersambung; bidang itu ditegaskan dengan garis tebal, kelas lain dipudarkan, dan peta kecil menunjukkan letaknya di dalam wilayah. Empat angka dan cara membacanya | ada kelas tinggi |
| Kelas terhadap medan | Angka besar (nilai tengah ukuran utama kelas tertinggi, dibanding seluruh wilayah), peta letak kelas, temuan medan, dua grafik rentang (lereng, ketinggian), tabel per kelas, cara hitung dan batasnya | medan sudah terhitung dan ada kelas yang selnya cukup (bagian 2.6) |
| Catatan longsor | Peta catatan menurut umur, tabel catatan terhadap luas kelas dengan selang Wilson (hanya hitungan bila di bawah 10 catatan), bacaannya, catatan per tahun dan per bulan, kecamatan terbanyak | ada catatan PVMBG di dalam wilayah |
| Indikasi SIGAP 3 hari | Level, alasan, bagan tiga hari (hujan, skor pemicu terhadap tiga ambangnya, level), langkah hitung dengan angka hari puncak di samping peta titik penentu, matriks level, hasil uji aturan, jejak 30 hari. Bila indikasi tidak tersedia, halaman ini menuliskannya | selalu |
| Metode, batas tafsir, dan sumber | Lima langkah metode ditambah cara hitung bagian terluas, medan, catatan, dan kalimat temuan; satu hitungan untuk diperiksa; dua cara hitung luas; seluruh catatan batas tafsir; daftar sumber yang dipakai seri itu dengan alamatnya; pokok yang tidak dimuat beserta sebabnya; waktu lembar dan indikasi | selalu |

Dari basis data lokal, 14 Desember 2026: Kota Padang longsor 6 halaman, Kabupaten Bandung Barat longsor 6, Kabupaten Merauke banjir 5, Kabupaten Raja Ampat longsor 5, Kota Padang banjir 5, Kepulauan Seribu banjir 3 (tanpa sel berkelas dan tanpa catatan). PDF hasil cetak browser berisi halaman sebanyak itu, masing-masing A4 (595 × 842 pt).

Yang dijaga:

- **Angka dan kalimat sama dengan panel.** Grafik medan, tabel catatan, bacaannya, langkah hitung indikasi, matriks, hasil uji, dan langkah metode dibuat oleh pembangun yang sama dengan panel; halaman seri hanya menatanya.
- **Bidang terluas digambar dari geometri, bukan dari kotaknya.** API hanya memberi kotak pembatas bidang itu. Browser memilih poligon terluas dari geometri kelas tinggi yang sudah dipakai peta; test memeriksa bahwa poligon itu jatuh tepat di kotak dari API (selisih pusat di bawah 2 px, memenuhi kotak pada sisi yang membatasi).
- **Halaman yang kepanjangan tidak menimpa kakinya.** Isi tiap halaman diukur sebelum ditampilkan. Sejak putaran tinjauan urutannya: peta lebar halaman itu dipendekkan sebesar kelebihannya, lalu huruf dirapatkan satu tingkat (dari 11,5 ke 10,5 px), lalu halaman penutup yang tetap tidak muat dipecah menjadi dua (metode; batas tafsir dan sumber), dan jumlah halaman pada tombolnya mengikuti. Dengan data sungguhan yang dirender belum ada halaman yang dirapatkan atau dipecah; server paling banyak mengirim dua catatan batas tafsir lebih banyak daripada untuk Kota Padang. Jalurnya diuji dengan masukan buatan: nama wilayah yang sangat panjang memendekkan peta halaman pertama, tiga catatan panjang merapatkan halaman penutup, empat belas memecahnya.
- **HP.** Bilah dialog menjadi dua baris di layar sempit. Sebelumnya, dengan pilihan bentuk sebaris, tombol tutup terpotong 13 px di layar 320 px.

Tiga hal yang ditemukan dan diperbaiki sambil membangunnya:

1. **Nomor dan butir daftar di panel** (lihat tabel audit). Pemilihnya kini memakai nama elemen (`ol.aw-method`, `ol.aw-steps`, `ul.aw-notes`). Ini mengubah tampilan panel yang sudah tayang: daftar "Metode" dan langkah "Cara level ini dihitung" bernomor, "Batas tafsir" berbutir, semuanya menjorok 18 px.
2. **Ukuran yang dibaca terlalu cepat pada mode "kurangi gerakan".** Aturan aplikasi untuk mode itu memberi semua elemen transisi 0,01 ms. Akibatnya nilai terhitung tertunda satu bingkai sesudah kelas berubah, dan halaman yang baru dirapatkan terukur seolah belum berubah, lalu dipecah tanpa perlu. Lembar infografis sekarang tanpa transisi sama sekali.
3. **Titik ganda** pada kalimat rincian halaman temuan untuk wilayah tanpa sel berkelas.

Yang tidak dikerjakan: potret 4:5 dan ekspor PNG (perlu merender lembar ke kanvas dan menyematkan font), ekspor CSV catatan longsor, dan halaman lima parameter (bagian 4.2 dan 4.3).

### 2.10 Pengujian akhir (sesudah 3a dan 3b)

| Jenis | Hasil | Catatan |
|---|---|---|
| Server, basis data uji `sigap_test` | 331 dari 331 | tidak berubah oleh 3b |
| Browser, Chrome desktop (`analisis-wilayah.spec.js`) | 26 dari 26 | 3 baru untuk 3b: seri (halaman mengikuti data, angka tiap halaman terhadap API, poligon bidang terluas terhadap kotak API, isi tiap halaman berakhir di atas kakinya, PDF sebanyak halamannya, kembali ke satu halaman); halaman penutup yang dirapatkan lalu dipecah; daftar bernomor dan berbutir di panel. Test infografis satu halaman yang lama tetap lulus tanpa diubah |
| Browser, Edge desktop | 26 dari 26 | konfigurasi sementara |
| Browser, tiruan layar HP | 7 dari 7 | 2 baru: dialog infografis dan pilihan bentuknya muat di 390 × 844 dan 320 × 640 |
| Test medan 3D umum, Chrome | 5 dari 5 | |
| Perubahan yang sengaja merusak kode 3b | 7 dari 7 tertangkap | poligon terkecil yang ditegaskan, salinan cetak yang tidak ikut berganti, halaman medan yang dilewati, penanda daftar yang kembali kalah dari aturan dasar, transisi di dalam lembar, halaman yang tidak pernah dirapatkan, halaman penutup yang tidak pernah dipecah |

Seluruh test browser Chrome (semua berkas) terakhir dijalankan sebelum 3b: 54 lulus, 1 gagal, 1 dilewati (bagian 2.8). Sesudah 3b yang dijalankan ulang adalah berkas analisis wilayah dan medan 3D di atas.

Build yang diuji: `main-kCahnhvG.js`, `main-DQz-PkG9.css`, `analisis-wilayah-BDL4NXYM.js`, `infografis-wilayah-CrXIrG8E.js`; `scene-CFb_Gbwi.js` tidak berubah. Bundel utama menjadi 469 kB dan bagian analisis wilayah 63 kB, karena penyusun narasi cerita kini dipakai bersama oleh infografis dan pindah ke bagian itu; jumlah yang dimuat saat peta dibuka tidak berubah berarti.

Yang belum diuji: lihat akhir bagian 2.8, ditambah cetakan seri di printer fisik dan PDF dari Firefox atau Safari.

Angka di bagian ini diambil sebelum putaran tinjauan. Angka akhirnya ada di bagian 2.11.5.

### 2.11 Putaran sesudah tinjauan independen (14 Desember siang)

Seluruh pekerjaan 3a dan 3b diperiksa pihak independen pada 14 Desember pukul 10.24 WIB (`e2e/hasil/cek-tahap-2-20261214-102432/`). Arah keduanya diterima; ditemukan satu cacat konsistensi pada infografis, dan diminta empat hal lagi: halaman seri yang lebih terbaca, data yang lebih berbicara, kesiapan produksi untuk bagian medan, dan keputusan peta jalan. Bagian ini mencatat yang dikerjakan untuk itu. Semuanya, seperti sebelumnya, masih di folder kerja.

#### 2.11.1 Infografis: satu potret, dengan keadaan yang tertulis

**Cacatnya.** Pratinjau dibuka selagi bagian medan masih dihitung: seri berisi 5 halaman. Sesudah medan tiba, pratinjau tetap 5 halaman tanpa keterangan apa pun, dan baru menjadi 6 setelah ditutup dan dibuka lagi. Halaman penutupnya juga mencantumkan sumber elevasi walau tidak ada halaman medan.

**Yang dipertahankan.** Lembar tetap dibuat dari satu potret analisis dan tidak pernah berubah sendiri. Yang ditambahkan: dialog menuliskan keadaan bagian yang dihitung terpisah, dan menawarkan pembaruan bila bagian itu sudah tiba.

| Keadaan saat pratinjau terbuka | Yang ditulis dialog | Tombol | Yang tercetak |
|---|---|---|---|
| Medan masih dihitung | "Ketinggian dan lereng tiap kelas masih dihitung, jadi seri ini belum memuat halaman medan. Lembar yang tampil tetap bisa dicetak." | tidak ada | Seri tanpa halaman medan. Halaman penutup: "Halaman kelas terhadap medan: ketinggian dan lereng tiap kelas belum selesai dihitung saat seri ini dibuat." |
| Medan tiba sesudah pratinjau dibuka | "…selesai dihitung sesudah pratinjau ini dibuka. Halaman medan bisa ditambahkan ke seri." | **Perbarui seri** | Tidak berubah sampai tombol ditekan. Sesudahnya halaman medan masuk di tempatnya; nomor halaman, rujukan "hal. N" di halaman pertama, daftar sumber, dan salinan cetak ikut. Bentuk yang sedang dipilih dan halaman yang sedang dilihat dipertahankan, dan dialog menulis "Diperbarui: seri kini 6 halaman, memuat halaman medan." |
| Sumber elevasi gagal | Sebabnya, lalu "Seri ini tanpa halaman medan; halaman lain tetap berlaku dan bisa dicetak." | **Coba lagi** | Seri tanpa halaman medan; halaman penutup menulis bahwa data elevasi tidak berhasil diambil saat seri dibuat. Tidak ada rincian teknis kegagalan di lembar |
| Medan memang tidak ada (wilayah lebih kecil dari satu sel, sel tiap kelas terlalu sedikit, atau raster kelasnya belum dimuat) | "Seri ini tanpa halaman medan." dan sebabnya | tidak ada | Sebabnya di halaman penutup |
| Jawaban medan ternyata untuk wilayah atau bahaya lain | Diperlakukan sebagai gagal: "Jawaban server untuk bagian ini bukan untuk wilayah dan bahaya yang sedang dibuka, jadi tidak dipakai." | **Coba lagi** | Angkanya tidak pernah tampil, di panel maupun di lembar |
| Luas gabungan banjir dan longsor masih dihitung, atau gagal | "…masih dihitung, jadi lembar ini belum memuatnya." atau "…gagal dimuat, jadi lembar ini tanpa angka itu." | **Perbarui lembar** bila sudah tiba | Lembar menulis "Luas gabungan belum selesai dihitung saat lembar ini dibuat." atau "…gagal dimuat" (dulu selalu "tidak tersedia") |
| Poligon kelas untuk peta belum tiba | Pratinjau belum dibuka; status panel: "Poligon kelas masih dimuat. Coba lagi sebentar." | | Peta adalah isi utama lembar, jadi lembar tidak dibuat tanpa peta yang masih di jalan. Bila poligonnya gagal dimuat, lembar tetap dibuat dan menuliskannya, seperti sebelumnya |
| Run indikasi baru selesai selagi pratinjau terbuka | "Indikasi baru sudah dihitung (run N). Lembar ini tetap memakai run M; untuk memakai run baru, tutup pratinjau ini lalu tekan Perbarui di panel." | tidak ada | Tetap run M |

**Wilayah, bahaya, dan run tidak tercampur.** Penjaganya berlapis:

1. Pengendali panel menolak jawaban yang isinya bukan untuk permintaan itu. Ringkasan, data peta, luas gabungan, dan medan masing-masing membawa `kode` (dan `bahaya`); yang tidak cocok dicatat gagal, bukan ditampilkan. Sebelumnya hanya urutan permintaan yang dijaga.
2. Potret untuk lembar (`snapshotOf` di `web/src/ui/infografis-wilayah.js`) membuang bagian yang bukan milik ringkasannya.
3. "Perbarui" hanya mengambil bagian dari keadaan yang ringkasannya objek yang sama, jadi wilayah, bahaya, dan run indikasi lembar tidak pernah berganti. Run baru berarti ringkasan baru, dan itu hanya dicatat.
4. Pratinjau ditutup bila analisis di belakangnya berganti atau ditutup.

**Daftar sumber mengikuti isi.** Ada dua perubahan:

- Server kini hanya mencantumkan sumber yang datanya ikut di ringkasan (`sumberDipakai` di `server/src/risk/analisis-wilayah.js`): analisis banjir tanpa PVMBG; tanpa indikasi dan tanpa jejak harian berarti tanpa Open-Meteo; bahaya yang rasternya belum dimuat tanpa InaRISK. Sumber elevasi tidak lagi di ringkasan; ia ikut di jawaban `/medan`. Jadi `sumber` di jawaban API sekarang memuat tiga sampai lima entri, bukan selalu lima.
- Tiap halaman seri menyatakan sumber yang datanya tampil di halaman itu. Baris "Sumber" di kaki halaman dan daftar "Sumber data yang dipakai seri ini" disusun dari pernyataan itu. Lembar satu halaman tidak memuat bagian medan, jadi tidak mencantumkan sumber elevasi.

Halaman penutup juga mendapat bagian **Yang tidak dimuat di seri ini**: tiap pokok yang tidak punya halaman (bagian terluas, medan, catatan kejadian, luas gabungan) ditulis beserta sebabnya. Tanpa itu pembaca cetakan tidak bisa membedakan "tidak ada medan" dari "medan belum selesai".

#### 2.11.2 Halaman seri: huruf lebih besar, ruang terpakai

| Hal | Sebelum | Sesudah |
|---|---|---|
| Huruf isi halaman seri | 10,5 px pada lembar 794 px (±7,9 pt di kertas A4) | 11,5 px (±8,6 pt); keterangan 10 px (±7,5 pt); kaki halaman 9,5 px |
| Bila isi tidak muat | huruf dirapatkan ke 9,6 px; halaman penutup dipecah | berurutan: peta lebar halaman itu dipendekkan sebesar kelebihannya (gambarnya diperkecil utuh, jadi skala batangnya tetap benar), lalu huruf dirapatkan ke ukuran lama (10,5 dan 9,5 px), lalu halaman penutup dipecah. Tidak ada isi yang dipotong diam-diam: dulu kotak peta ikut menyusut tanpa terukur |
| Halaman pertama | tiga kotak di bawah peta: sebaran kelas, luas gabungan, fasilitas | sebaran kelas di kiri dan **Yang terbaca dari data** di kanan: satu atau dua kalimat per jenis bukti, masing-masing dengan nomor halaman rinciannya. Angka luas gabungan dan fasilitas ada di kalimatnya |
| Halaman medan | kalimat pembuka, dua grafik, tabel, catatan cara hitung; sekitar sepertiga halaman kosong | angka besar (nilai tengah ukuran utama kelas tertinggi, dibanding seluruh wilayah), peta letak kelas dengan skala dan panah utara, temuan medan di sampingnya, dua grafik rentang, tabel, cara hitung |
| Halaman indikasi | tabel tiga hari, matriks, langkah hitung, hasil uji, jejak; sekitar sepertiga halaman kosong | tabel tiga hari dan skor digabung menjadi satu bagan (hujan, skor pemicu terhadap tiga ambangnya, level tiap hari); langkah hitung hari puncak di samping peta titik penentu; matriks level di samping hasil uji aturan; jejak 30 hari |
| Halaman penutup | satu kolom, hampir penuh pada 10,5 px | dua baris dua kolom (metode dan angka untuk diperiksa; batas tafsir dan sumber), lalu yang tidak dimuat. Bila dipecah, halaman keduanya selebar halaman |
| Tabel catatan longsor | baris urut rendah, sedang, tinggi | urut tinggi dulu, sama dengan tabel kelas lain; arti "rasio" dan angka dalam kurung ditulis di bawahnya |

Sisa ruang di bawah isi tiap halaman, Kota Padang longsor, sesudah perubahan (lembar 1.123 px): temuan 28 px, bagian terluas 79 px, medan 31 px, catatan 82 px, indikasi 74 px, penutup 79 px. Pada tujuh analisis yang dirender (Kota Padang longsor dan banjir, Kabupaten Bandung Barat, Maluku Tengah, Merauke banjir, Kepulauan Seribu banjir, dan Kepulauan Siau Tagulandang Biaro) tidak ada halaman yang perlu dirapatkan selama semua bagiannya sudah tiba (bila pratinjau Maluku Tengah dibuka selagi luas gabungan masih dihitung, keterangan tambahannya membuat halaman penutup lewat 4 px, lalu dirapatkan); peta dipendekkan pada beberapa halaman pertama dan pada halaman catatan Bandung Barat (330 menjadi 292 px).

Skor pemicu juga digambar di panel, di dalam "Cara level ini dihitung": satu baris per hari pada sumbu yang sama, garis putus untuk ketiga ambang, titik untuk skor hari itu. Titiknya netral, tanpa warna level, karena level tiap hari sudah tertulis di daftar hari di atasnya.

#### 2.11.3 Yang terbaca dari data

Arahan dosen yang dikutip pemeriksa: hasil data dan pekerjaannya harus bisa berbicara. Contohnya dari data sendiri: di Kota Padang nilai tengah lereng kelas tinggi 17,7°, sedang 12,9°, rendah 15,2°, jadi kelas rendah lebih curam daripada kelas sedang. Sebelumnya hal seperti ini hanya muncul sebagai satu kotak di bagian medan.

Sekarang ada satu modul, `web/src/lib/temuan-wilayah.js`, yang menyusun kalimat temuan dari angka wilayah itu sendiri, dan tiga tempat memakainya: panel (bagian baru **Yang terbaca dari data**, tepat di bawah angka temuan, dengan tautan "Lihat rinciannya" ke bagiannya), Cerita Peta (ketukan adegan medan dan adegan catatan, dalam bentuk yang dibacakan), dan infografis (halaman pertama dan halaman medan).

| Temuan | Dibuat bila | Kata-katanya mengikuti |
|---|---|---|
| Luas kelas tinggi | selalu (di panel sudah menjadi angka besar, jadi tidak diulang) | ada atau tidaknya kelas tinggi; raster tanpa sel berkelas; raster belum dimuat. Bagian yang ada tidak ditulis 0% ("kurang dari 0,1%") |
| Bagian tanpa kelas | lebih dari 50% wilayah | "lebih dari separuh" atau, dari 95%, "hampir seluruh"; selalu "bukan aman". Selagi masih ada sel berkelas, persennya tidak ditulis 100% ("lebih dari 99,9%") |
| Bidang terluas | ada kelas tinggi | "satu bidang" hanya bila `jumlah_bagian` = 1 (dibaca dari geometri, bukan dari persennya); beberapa bidang dengan yang terluas ≥ 99,5%: jumlah bidang, luas yang terluas, dan bagiannya ("lebih dari 99,9%" bila membulat ke 100%); selebihnya "lebih dari separuh" (> 50%), "tidak terkumpul di satu tempat" (< 25%), atau netral |
| Luas gabungan dua bahaya | luas gabungan sudah terhitung | bertumpang; "hampir tidak bertumpang" bila irisan di atas nol tetapi di bawah 1% dari kelas tinggi yang lebih sempit; "tidak bertumpang" bila irisannya persis nol; hanya satu bahaya yang punya kelas tinggi |
| Medan: kelas tertinggi terhadap seluruh wilayah | medan terhitung dan ada kelas yang selnya cukup | lereng untuk longsor, ketinggian untuk banjir |
| Medan: nilai tengah tiap kelas | paling sedikit dua kelas yang selnya cukup | nilai tengah tiap kelas disebut berdampingan, dari kelas terendah. Urutannya tidak ditafsirkan: tidak ada "lebih curam", "naik bersama kelasnya", atau "tidak searah" (keputusan di 2.14) |
| Medan: rentang tengah | ada kelas lain yang terukur | rentang kuartil kelas tertinggi dan kelas terdekat, lalu letaknya pada ketelitian angka yang tampil: "beririsan", "bertemu di" ujung yang sama, atau "terpisah" dari semuanya. Tidak ada kesimpulan dari letak itu (2.14) |
| Catatan longsor | ada inventaris | di bawah 10 catatan tidak ditafsirkan; bila wilayahnya tidak punya kelas tinggi, tidak dibandingkan ("kelas itu tidak ada di wilayah ini"); selebihnya selang 95% dibandingkan dengan bagian luasnya: lebih rapat, lebih jarang, atau "belum menunjukkan" |
| Fasilitas | selalu | hitungan di sel kelas tinggi; jumlahnya saja bila wilayahnya tidak punya kelas tinggi; "keterbatasan peta" bila tidak ada yang terpetakan |
| Indikasi tiga hari | selalu | level dan hujan hari puncak; Normal dengan alasannya sejauh tersimpan di run (skor di titik penentu di bawah ambang pertama, pemicu tercapai di titik berkelas rendah, atau tanpa titik pantau); atau alasan tidak tersedia |
| Jejak harian | paling sedikit 7 hari berlevel tersimpan | jumlah hari berlevel Waspada ke atas; hari yang tersimpan tanpa level tidak dihitung |

Ambang di kolom ketiga hanya memilih kata. Tidak ada bobot, ambang ilmiah, kelas, atau metode yang diubah atau ditambahkan. Baris tabel ini diperbarui pada putaran 2.13 (hitungan dibaca dari hitungannya sendiri, bukan dari persentase yang sudah dibulatkan) dan 2.14 (dua baris medan: angkanya saja).

Dari basis data lokal, 14 Desember 2026 (kalimat medan dalam bentuk sesudah 2.14):

- Kota Padang, longsor: "Lebih dari separuh kelas tinggi (55,8%) berada di satu bidang yang bersambung seluas 151,4 km²." "Nilai tengah lereng sel kelas rendah 15,2°, kelas sedang 12,9°, dan kelas tinggi 17,7°." "Separuh sel kelas tinggi berlereng 14,0–21,4°, dan separuh sel kelas rendah 11,3–18,7°: pada ketelitian angka ini kedua rentang itu beririsan." "3 catatan gerakan tanah PVMBG jatuh di dalam Kota Padang: terlalu sedikit untuk dibandingkan dengan luas kelas."
- Kabupaten Bandung Barat, longsor: "Kelas tinggi tidak terkumpul di satu tempat: bidang terluasnya yang bersambung (44,3 km²) hanya 14,8% dari seluruh kelas tinggi." "Nilai tengah lereng sel kelas rendah 5,9°, kelas sedang 7,4°, dan kelas tinggi 11,6°." "Dari 50 catatan gerakan tanah PVMBG, 26,0% catatan (selang 95% 15,9–39,6%) jatuh di kelas tinggi, yang luasnya 23,2% wilayah. Selang itu memuat bagian luasnya, jadi data ini belum menunjukkan catatan lebih rapat di kelas tinggi."
- Kabupaten Merauke, banjir: "Nilai tengah ketinggian sel kelas rendah 18 m, kelas sedang 16 m, dan kelas tinggi 9 m." "Dari dua bahaya yang dipetakan, hanya banjir yang punya kelas tinggi di wilayah ini (20.762,6 km²); kelas tinggi longsor tidak ada pada data ini."

Batas yang dijaga, dan diuji otomatis:

- **Tidak ada sebab-akibat.** Kalimatnya menyebut apa yang terukur dan seberapa besar. Uji unit menolak kosakata sebab-akibat (karena, menyebabkan, akibat, sehingga, dipicu, berpotensi) di semua temuan, pada empat macam masukan dan dua bentuk (layar dan dibacakan).
- **Lima hal tidak disamakan.** Tiap temuan membawa jenis buktinya: peta bahaya, medan, kejadian tercatat, fasilitas, atau indikasi. Panel mengelompokkannya dan menulis batas tafsir tiap kelompok ("peta, bukan catatan kejadian dan bukan prakiraan"; "bukan penjelasan sebab dan bukan model kerawanan"; "hanya kejadian yang dilaporkan dan diperiksa PVMBG"; "bukan jumlah penduduk terpapar"; "bukan peringatan resmi dan bukan kepastian kejadian"). Temuan di luar jenis indikasi tidak boleh memuat kata risiko, kerawanan, prediksi, prakiraan, atau peringatan.
- **Tidak ada angka atau nama yang ditulis tetap.** Uji unit menyusun temuan untuk dua wilayah buatan dan memeriksa bahwa masing-masing hanya memuat nama dan angkanya sendiri.
- **Temuan menunggu datanya.** Selama medan atau luas gabungan dihitung, panel menulis "Temuan dari medan menyusul begitu hitungannya selesai" dan tidak menulis apa pun tentangnya.

Satu cacat lama ikut ditemukan lewat pekerjaan ini. Nama satu kab/kota di basis data memuat singkatan bertitik: "Kabupaten Kep. Siau Tagulandang Biaro". Pemecah kalimat narasi menganggap titik itu akhir kalimat, sehingga adegan penutup ceritanya terpotong menjadi "…bagian Kabupaten Kep." dan "Siau Tagulandang Biaro yang perlu dikaji…", dan sintesis suara akan membaca "Kep". Narasi sekarang menulis namanya lengkap ("Kepulauan"); tampilan di layar tetap memakai nama seperti di basis data.

#### 2.11.4 Kegagalan uji lapisan sumber luar: tiga sebab yang berbeda

Uji "setiap lapisan tampil ≤ 3 detik dan legenda ikut berubah" (`e2e/tests/p1-lapisan.spec.js`) gagal pada putaran sebelumnya dengan tiga lapisan: zona rawan cuaca ekstrem 30 detik, kerentanan gerakan tanah 30 detik, hujan satelit 3,8 detik. Sampai kemarin ketiganya dicatat sebagai "sumber luar lambat". Diselidiki satu per satu, sebabnya tiga dan tidak sama. Batas 3 detik tidak diubah.

| Lapisan | Yang terukur | Sebab | Tindakan |
|---|---|---|---|
| Hujan terkini dari satelit | 229 permintaan pada tampilan nasional (1 ke server SIGAP, 228 petak NASA GIBS zoom 6), 2,2 sampai 3,8 detik | **Di aplikasi.** Lapisan ini digambar ulang dari petak sumber NASA. Sumbernya selalu diambil di zoom 6, juga ketika petak tampilannya zoom 5 (tampilan nasional): empat kali lebih banyak petak daripada yang diperlukan | **Diperbaiki.** Sumber diambil di zoom tampilan bila itu zoom 5 (satu sel data ±2,3 piksel, jadi titik tengah tiap sel jatuh di piksel sel itu sendiri). Permintaan menjadi 61, dan gambar yang dihasilkan sama piksel demi piksel: 0 dari 3.538.944 piksel berbeda pada 54 petak, untuk waktu data yang sama. Waktunya 1,45 detik saat diukur berdampingan dengan yang lama (2,2 detik), lalu 2,95 dan 3,28 detik pada dua putaran uji siang itu. **Bebannya turun menjadi seperempat, tetapi batas 3 detik belum terjamin**: sisanya adalah waktu server NASA dan sambungan untuk 60 petak, dan pada putaran pukul 14.00 batas itu terlampaui 0,28 detik |
| Zona rawan cuaca ekstrem; kerentanan gerakan tanah (ZKGT) | permintaan gambarnya tidak selesai dalam 30 detik | **Di sumber.** Dua layanan gambar di server peta BNPB (`INDEKS_BAHAYA_CUACAEKSTRIM/ImageServer/exportImage` dan `Peta_ZKGT_ESDM/MapServer/export`) tidak menjawab dalam 60 detik, juga ke `curl` biasa dan juga untuk kotak kecil di sekitar Padang (40 detik tanpa jawaban). Keterangan layanannya dijawab dalam 0,2 sampai 0,4 detik, dan layanan indeks banjir menjawab gambar yang sama dalam 8,8 detik | Tidak bisa diperbaiki dari sini. Uji tetap gagal untuk keduanya, sekarang dengan nama layanan dan sebabnya tertulis |
| Semua lapisan dari sumber luar | sumber yang menolak dengan cepat tercatat "tampil" dalam sepersekian detik; sumber yang menggantung tercatat 30 detik tanpa keterangan | **Di ujinya.** Yang diukur hanya "semua permintaan selesai". Permintaan yang dijawab galat, diputus, atau dijawab halaman HTML untuk sebuah gambar juga "selesai" | **Diperbaiki, menjadi lebih ketat.** Permintaan ke luar yang tidak menghasilkan isi (gagal di jaringan, HTTP 4xx atau 5xx, atau tidak selesai) dicatat per lapisan dan menggagalkan lapisan itu dengan nama sumber dan sebabnya. Untuk lapisan dari server peta BNPB, bagian yang dikerjakan SIGAP diukur sekali lagi dengan gambar yang dijawab di dalam uji: 27 sampai 41 ms |

Dua hal lain yang terlihat saat menyelidiki:

- Server peta BNPB menolak browser tanpa kepala yang memperkenalkan diri apa adanya (semua permintaan gagal dalam ±0,1 detik), tetapi melayani profil "Desktop Chrome" yang dipakai rangkaian uji ini. Identitas browser tidak disamarkan untuk penyelidikan ini.
- Ikon peringatan GDACS kadang dijawab sebuah halaman HTML 244 byte, bukan gambar; browser menolaknya (`ERR_BLOCKED_BY_ORB`). Dulu itu terhitung "tampil".

Dua putaran sesudah perbaikan, keduanya 14 Desember:

| Putaran | Tampil ≤ 3 detik dengan sumber aslinya | Yang gagal, dengan sebab yang tertulis di hasil uji |
|---|---|---|
| 13.24 WIB | 20 dari 28 (terlama 2,95 detik, hujan satelit) | lima lapisan BNPB (cuaca ekstrem dan ZKGT menggantung 30 detik, gunung api ditolak di jaringan, gempa bumi 8,6 detik, tanah longsor 10,4 detik), GDACS (ikon dijawab bukan gambar, 18 detik), hujan terukur 24 jam (6,4 detik: satu permintaan ke server SIGAP, yang mengambilnya dari NOAA saat diminta), citra awan Himawari (3,35 detik, 55 petak) |
| 14.00 WIB (dalam putaran seluruh uji Chrome) | 23 dari 28 (terlama 1,47 detik) | cuaca ekstrem dan ZKGT (menggantung 30 detik; bagian SIGAP 82 dan 89 ms), GDACS (ikon dijawab bukan gambar), hujan satelit (3,28 detik, 61 permintaan), citra awan Himawari (3,63 detik, 55 petak) |

Uji ini memang tetap merah selama sumber luarnya begitu: itu keadaan sebenarnya, dan sekarang terbaca sebabnya. Dua puluh tiga lapisan lain pada putaran kedua tampil dalam 0,06 sampai 1,5 detik.

Catatan atas laporan lama: di [pengujian/README.md](pengujian/README.md) dan di bagian 2.8 beberapa putaran menulis lapisan InaRISK "tidak selesai dalam 30 detik karena layanannya mati" atau "lambat". Untuk putaran-putaran itu sebabnya tidak diperiksa sedalam ini, jadi tulisan itu sebaiknya dibaca sebagai "tidak menghasilkan gambar di browser uji", bukan sebagai ukuran layanannya.

Yang belum dikerjakan dan patut jadi pekerjaan tersendiri: di aplikasi, lapisan gambar dari server BNPB yang tidak kunjung tiba tidak memberi keterangan apa pun kepada pengguna (petanya hanya tidak berubah). Lapisan lain sudah punya keadaan "tidak tersedia" yang tenang.

#### 2.11.5 Pengujian putaran ini

| Jenis | Hasil | Catatan |
|---|---|---|
| Server, basis data uji `sigap_test` | 332 dari 332 | 1 baru (daftar sumber menurut data yang ikut: longsor, banjir, wilayah di luar run), dan pemeriksaan tambahan pada 2 uji medan (sumber elevasi di jawaban `/medan`; raster yang belum dimuat tanpa InaRISK) |
| Uji unit tanpa browser (`e2e/scripts/analisis-wilayah.test.mjs`, `npm run test:skrip`) | 29 dari 29 (53 dari 53 bersama uji skrip yang lama) | **Baru.** 19 untuk kalimat temuan (tiap jenis temuan dan ambang katanya, dua wilayah buatan yang tidak saling bocor, batas tafsir tiap jenis bukti, larangan sebab-akibat dan pencampuran istilah, bentuk yang dibacakan), 2 untuk nama bersingkatan, 6 untuk potret infografis (wilayah, bahaya, dan keadaan bagian), 2 untuk cerita. Angka di dalamnya buatan dan ditulis begitu |
| Browser, Chrome desktop (`analisis-wilayah.spec.js`) | 34 dari 34 | 8 baru: medan lambat lalu "Perbarui seri"; sumber elevasi gagal lalu "Coba lagi" dari dialog; medan yang memang tidak ada dan jawaban untuk bahaya atau wilayah lain; peta ditunggu, luas gabungan terlambat, dan sumber banjir tanpa PVMBG; run indikasi baru selagi pratinjau terbuka; temuan panel terhadap angka API; skala skor terhadap ambangnya; halaman yang memendekkan petanya. Uji seri, cerita medan, halaman penutup, dan "bagian yang tiba belakangan" diperluas |
| Uji medan 3D umum, Chrome | 5 dari 5 | |
| Browser, Edge desktop | 34 dari 34 | konfigurasi sementara |
| Browser, tiruan layar HP | 7 dari 7 | uji dialog infografis kini juga memeriksa keterangan dan tombol "Perbarui seri" di 390 × 844 dan 320 × 640 (tombol setinggi 44 px, di dalam layar) |
| Uji lapisan P1 (`p1-lapisan.spec.js`) | 4 dari 5 | 1 baru: hujan satelit meminta petak sumber di zoom tampilannya (54 petak tampil, 60 petak sumber, zoom 5). Yang gagal: uji batas waktu tiap lapisan, karena sumber luar dan, pada satu putaran, hujan satelit 0,28 detik di atas batas (2.11.4) |
| Seluruh uji browser di Chrome (69 uji, 11,7 menit) | 67 lulus, 1 gagal, 1 dilewati | Yang gagal: uji batas waktu tiap lapisan (2.11.4). Yang dilewati: uji peringatan CAP BMKG, yang melewati dirinya bila tidak ada peringatan yang sedang berlaku |
| Perubahan yang sengaja merusak kode | 29 dari 29 tertangkap | 2 di server (PVMBG atau Open-Meteo selalu dicantumkan), 11 pada uji unit (ambang kata, selang diganti persen, urutan sama dianggap naik, penjaga wilayah medan dan luas gabungan, sumber elevasi tanpa angka, sorotan ketukan, kalimat sebab-akibat, bacaan catatan di bawah 10, nama bersingkatan di cerita dan di temuan), 16 di browser (pembaruan yang tidak mengambil medan, keterangan "masih dihitung" yang hilang, lembar yang berubah sendiri, sumber yang tidak disaring per halaman, "Coba lagi" yang tidak tersambung, peta yang tidak ditunggu, penjaga wilayah di pengendali, temuan kelas tinggi yang terulang, fokus tautan rincian, letak titik skor, zoom sumber hujan satelit, sebab gagal di halaman penutup, kalimat luas gabungan, peta yang tidak dipendekkan, keadaan "tidak ada", kredit sumber lembar ringkas). Tiap perubahan membuat sedikitnya satu uji gagal, lalu berkasnya dikembalikan |
| Kesamaan gambar hujan satelit sebelum dan sesudah | 0 dari 3.538.944 piksel berbeda | 54 petak kanvas pada tampilan 1440 × 900, waktu data sama (2026-12-13T22:30Z) |

Build yang diuji: `main-DSypr4F_.js`, `main-C7SnazZT.css`, `analisis-wilayah-prNvQS9r.js`, `infografis-wilayah-qUbmizqg.js`; `scene-CFb_Gbwi.js` tidak berubah. Bundel utama 470 kB (157 kB terkompresi), bagian analisis wilayah 76 kB (24 kB), infografis 40 kB (13 kB).

Yang belum diuji, selain daftar di akhir bagian 2.8 dan 2.10: bagian medan di server produksi (2.12); pratinjau dengan run indikasi baru yang sungguhan (yang diuji memakai jam halaman yang dikendalikan dan jawaban indikasi yang nomornya dinaikkan); cetakan seri di printer fisik dengan ukuran huruf baru.

### 2.12 Rencana verifikasi sesudah deploy: bagian medan

Bagian medan adalah satu-satunya bagian analisis wilayah yang bergantung pada sumber luar saat diminta, dan server produksi hanya punya RAM 1 GB (2 vCPU, 2 GB swap). Yang sudah diketahui dari laptop pengembangan tidak otomatis berlaku di sana.

**Yang diukur di laptop, 14 Desember 2026** (proses API baru dinyalakan; `npm run medan`):

| Hal | Hasil |
|---|---|
| Hitungan pertama | Kota Sibolga 1,9 detik (4 ubin, termasuk pemanasan basis data), Kota Padang 1,1 detik (4 ubin), Kabupaten Bandung Barat 1,6 detik (5 ubin), Kabupaten Maluku Tengah 4,7 detik (27 ubin, langkah contoh 3), Kabupaten Merauke 4,4 detik (52 ubin, langkah contoh 5), Kepulauan Seribu 0,7 detik (29 sel, terlalu sedikit untuk diringkas) |
| Permintaan yang sama lagi, dan bahaya kedua | 1 sampai 6 ms: dari hasil tersimpan, tanpa mengambil elevasi lagi |
| Empat wilayah baru diminta sekaligus | selesai dalam 4,5 detik (dihitung satu per satu oleh antrean); `/api/health` selama itu 12 sampai 17 ms pada 17 permintaan, tidak ada yang gagal |
| Memori proses API | 63 MB saat mulai, puncak 111 MB selama enam wilayah di atas dihitung berturut-turut, 96 MB sesudahnya |
| CPU | 1,8 detik waktu prosesor untuk seluruh putaran itu |

**Sesudah deploy**, berurutan:

1. **Build yang benar.** Nama bundel di halaman produksi sama dengan build yang diuji (2.11.5).
2. **Server menjangkau sumber elevasi, dan waktunya.** Di `e2e/`: `npm run medan -- --api https://sigap-bencana.malaysiawest.cloudapp.azure.com`. Skrip ini hanya membaca. Ia meminta enam wilayah (kota kecil, kota sedang di pesisir, kabupaten berbukit, kabupaten kepulauan, kabupaten terluas, pulau-pulau kecil), masing-masing tiga kali (pertama, sama lagi, bahaya kedua), lalu empat wilayah baru sekaligus sambil memanggil `/api/health` tiap 250 ms, dan mengukur empat rute lain sebelum dan sesudahnya. Hasil lengkapnya disimpan di `e2e/hasil/cek-medan-<server>.json`.
3. **Yang diharapkan.** Semua jawaban 200 dengan `kode` dan `bahaya` yang diminta dan `sumber.id = terrain-tiles`; hitungan pertama di bawah 20 detik (di atas itu dicatat lambat); permintaan kedua dan bahaya kedua dijawab dari hasil tersimpan; tidak ada `/api/health` yang gagal selama hitungan serentak; rute lain tidak melambat berarti.
4. **Bila jawabannya 503 `elevasi_tidak_tersedia`.** Server tidak berhasil mengambil ubin elevasi. Skrip berhenti di wilayah itu, karena server menahan permintaan berikutnya 30 detik. Di aplikasi bagian medan menulis "Bagian ini belum tersedia" dengan tombol Coba lagi, bagian lain tetap tampil, dan infografis tetap bisa dicetak (2.11.1). Periksa dari server apakah `s3.amazonaws.com` terjangkau sebelum mencoba lagi.
5. **Memori dan CPU.** Tidak bisa dibaca lewat HTTPS. Jalankan `free -m` dan `docker stats --no-stream` di server sebelum langkah 2, sekali selagi langkah 2 berjalan, dan sesudahnya (cara masuk ke server ada di `deploy/README.md`). Yang dicari: memori kontainer API tidak naik lebih dari kira-kira 100 MB di atas keadaan diamnya, swap tidak membengkak, dan kontainer tidak dinyalakan ulang.
6. **Di browser.** Buka Kota Padang dan Kabupaten Merauke di produksi: bagian medan tampil dengan grafiknya; buka Infografis selagi bagian medan Merauke masih dihitung dan periksa keterangan serta "Perbarui seri". Uji browser bisa dijalankan terhadap produksi: `$env:SIGAP_URL` diisi alamat situs, lalu `npm run test:chrome -- tests/analisis-wilayah.spec.js tests/medan-3d.spec.js`.
7. **Fitur lain.** Muat peta utama, cek risiko satu titik, dan Tanya SIGAP sekali masing-masing sesudah langkah 2, untuk memastikan tidak ada yang terganggu.

Yang tidak bisa diuji di produksi: kegagalan sumber elevasi (tidak bisa dipicu dari luar; jalurnya diuji otomatis di server dan di browser dengan jawaban tiruan) dan batas waktu ubin (8 detik per percobaan, empat percobaan).

### 2.13 Narasi diperiksa terhadap data semua kab/kota (14 Desember sore)

Tinjauan independen berikutnya menemukan satu kalimat yang salah: Kabupaten Aceh Barat Daya (longsor) ditulis "Kelas tinggi berupa satu bidang yang bersambung" di panel, cerita, dan halaman 2 infografis, sementara tabel di halaman yang sama mencatat sembilan bidang. Sebabnya satu baris yang ditulis tiga kali: jumlah bidang disimpulkan dari persentase (`persen_kelas ≥ 99,5`), padahal jumlahnya sendiri ada di jawaban API (`jumlah_bagian`). Bidang terluas di sana mencakup 99,622% kelas tinggi; delapan bidang lainnya 4,6 km². Uji unitnya lulus karena angkanya buatan: ia menegaskan "100% dengan sembilan bidang = satu bidang".

Usul perbaikannya (`jumlah_bagian = 1` untuk "satu bidang"; jumlah bidang disebut bila yang terluas mendominasi; "lebih dari 99,9%" bila persennya membulat ke 100% selagi bidangnya masih beberapa) diperiksa dan dipakai. Lalu pertanyaannya diperluas: di mana lagi kalimat mengatakan lebih daripada angkanya? Untuk menjawabnya semua penyusun narasi dijalankan atas jawaban API **514 kab/kota × 2 bahaya** (1.028 analisis, ±33.000 kalimat) dari salinan basis data produksi 13 Desember, dan tiap klaim dicocokkan dengan angka yang mendasarinya. Bagian medan dihitung untuk semua wilayah juga.

| Yang ditemukan pada kode sebelum putaran ini | Analisis yang terkena | Sekarang |
|---|---|---|
| "Kelas tinggi berupa satu bidang" padahal bidangnya 2 sampai 14 | 4 dari 12 yang ditulis demikian (Aceh Barat Daya 9 bidang, Asmat 2, Puncak Jaya 14, Tapin 2) | "Kelas tinggi terdiri dari 9 bidang. Bidang terluas mencakup 1.213,7 km² atau 99,6% dari total luas kelas tinggi." Tapin: "lebih dari 99,9%" |
| Level Normal dijelaskan "prakiraan hujan di titik pantau tidak mencapai ambang pemicu" | 66 dari 571 analisis berlevel Normal: 58 tidak punya titik pantau untuk bahaya itu, dan di 8 pemicu tingkat 1 tercapai di titik berkelas rendah (pada matriks level, pasangan itu Normal) | alasan dibaca dari yang tersimpan di run: tanpa titik pantau; pemicu tercapai di titik berkelas rendah, dengan tanggalnya; atau skor di titik penentu tiap hari di bawah ambang pertama. Bila tidak terurai, hanya "Normal" |
| "Hampir tidak bertumpang tindih (0,0 km²)" untuk irisan yang persis nol | 123 dari 411 wilayah yang punya kelas tinggi banjir dan longsor (Kota Padang termasuk) | "tidak bertumpang tindih pada data ini" |
| Bagian yang belum seluruhnya ditulis 100%: "Hampir seluruh wilayah (100,0%) tidak berkelas", "100 persen wilayah tidak berkelas", baris tabel "100,0%" | 10 analisis (mis. Merauke longsor: tanpa kelas 99,986%, kelas rendah 6,1 km²) | "lebih dari 99,9%" di kalimat, "> 99,9%" di tabel dan legenda |
| Luas atau bagian yang ada ditulis nol: "0,00 km²", "0,0%" | 3 (irisan 0,0026 km² di Majalengka; kelas rendah 0,0016 km² di Banjarbaru dan 0,0002 km² di Kota Sukabumi) | "kurang dari 0,01 km²" di kalimat, "< 0,01" dan "< 0,1%" di tabel |
| Kalimat diawali huruf kecil ("kurang dari 0,1% luas …") | 5 | huruf besar |
| Catatan longsor dibandingkan dengan kelas tinggi yang tidak ada: "0,0% catatan … jatuh di kelas tinggi, yang luasnya 0,0% wilayah … belum menunjukkan catatan lebih rapat" | 2 dari 44 wilayah yang catatannya cukup (Kota Bogor, Kota Samarinda) | "tidak ada catatan yang jatuh di kelas tinggi; kelas itu tidak ada di wilayah ini pada data ini. Perbandingan dengan luas kelas tinggi tidak dibuat." |
| Rentang catatan ditulis setepat hari ("1 Jan 2019 sampai …") padahal catatan di ujungnya hanya setepat tahun atau bulan | 13 dari 284 wilayah yang punya catatan (162 dari 1.884 catatan di inventaris memakai tanggal pengganti) | rentang setepat tahun di panel dan lembar ("2019 sampai 2024", "pada 2021"), seperti di cerita |
| "0 dari N fasilitas berada di sel kelas tinggi" di wilayah yang tidak punya kelas tinggi | 100 dari 958 | "N fasilitas … berada di dalam wilayah; wilayah ini tidak punya sel kelas … tinggi pada data ini, jadi tidak ada yang dihitung di kelas itu." Bagian Fasilitas di panel dan kotak fasilitas di lembar satu halaman mengikuti keputusan yang sama (satu fungsi, `facilityReading`) |
| Cerita membacakan kelas yang tidak ada sebagai "0 kilometer persegi atau 0 persen" | 53 | "Kelas sedang tidak ada di wilayah ini pada data ini." |
| Cerita bertanya "Di bagian mana kelas tinggi paling banyak terlihat?" di wilayah tanpa kelas tinggi | 53 | pertanyaan itu hanya diajukan bila adegan jawabannya ada |
| Rentang tengah medan ditulis "tidak bertumpang" padahal ujungnya sama pada angka yang tampil ("5–6 m" dan "6–8 m") | 7 | "kedua rentang itu bertemu tepat di 6 m" |
| Catatan di bawah tabel kelas: "keempat baris berjumlah tepat seluas wilayah" | pada angka yang tampil, 399 dari 1.028 berselisih 0,05 sampai 0,2 km² (Kota Padang: 698,1 terhadap 698,2) | "berjumlah seluas wilayah …; pada angka yang sudah dibulatkan jumlahnya bisa berselisih 0,1 sampai 0,2 km²". Pada empat desimal jumlahnya tetap sama persis di semua wilayah |

Empat hal dari pembacaan kode, tanpa kasus di data hari ini, ikut dibetulkan: judul adegan perbandingan "Dua ukuran, dua urutan" kini hanya dipakai bila kedua urutannya memang berlawanan; "sama pada salah satu ukuran" dibedakan dari "sama pada kedua ukuran", dan perbandingannya memakai angka yang tampil; catatan yang cukup tetapi tanpa raster kelas tidak lagi disebut "terlalu sedikit"; hari yang tersimpan tanpa level tidak dihitung sebagai hari yang levelnya tersimpan.

Aturannya, yang sekarang tertulis di kepala `web/src/lib/temuan-wilayah.js`: **hitungan dibaca dari hitungannya sendiri** (jumlah bidang, irisan nol, ada atau tidaknya kelas), bukan dari persentase yang sudah dibulatkan; **bagian yang ada tidak ditulis nol, dan bagian yang belum seluruhnya tidak ditulis 100%**; **alasan sebuah level hanya ditulis bila tersimpan di run-nya**. Penjaga pembulatannya satu untuk tabel, kalimat, dan narasi (`shareKind` dan `areaKind` di `web/src/lib/analisis-wilayah.js`). Server membulatkan persen ke tiga desimal, jadi pemanggil yang tahu keadaannya dari angka lain (luas, jumlah bidang) menyebutkannya.

**Yang tidak diubah, karena itu keputusan metode dan perlu dibahas dulu:**

- **Urutan nilai tengah medan dengan selisih sangat kecil** (diputuskan dan dikerjakan sesudahnya, lihat 2.14). Dari 328 kalimat "kelas X lebih curam (atau terletak lebih rendah) daripada kelas Y … urutan kelas tidak searah", 82 bertumpu pada selisih nilai tengah paling banyak 0,2° atau 2 m (mis. "19 m, dibanding 20 m"). Dari 479 kalimat "naik (atau turun) bersama kelasnya", 96 memuat langkah sekecil itu. Pada elevasi berpiksel ±153 m selisih seperti itu belum tentu berarti. Kalimatnya menyebut kedua angkanya dan tidak salah secara harfiah, tetapi menentukan selisih terkecil yang layak disebut berarti menambah sebuah ambang. Hal yang sama berlaku untuk 24 kalimat "rentang itu bertumpang tindih, jadi … tidak membedakan kedua kelas" yang tumpangnya hanya 0,1 sampai 0,2° atau 1 sampai 2 m.
- **Kelas yang dibaca di bagian medan.** Di 62 analisis kelas tinggi ada (menurut luas) tetapi sel contohnya kurang dari 30, jadi kalimat medan membaca kelas di bawahnya. Kelasnya disebut dengan namanya, jadi tidak ada klaim yang salah; ambang 30 sel tidak disentuh.
- **Jumlah bidang memuat potongan kecil di garis batas.** Di Asmat dan Tapin bidang keduanya di bawah 0,01 km². Hitungannya tetap dari geometri yang dipotong di batas, dan halaman bidang terluas menuliskannya di "Cara membaca".
- **Teks alasan dari aturan indikasi** ("tidak ada zona bahaya … seluas ≥ 1 km² di kab/kota ini") berasal dari perekam dan tidak diubah. Ia sejalan dengan data: tidak ada wilayah tanpa titik pantau yang luas berkelasnya 1 km² atau lebih.
- **Tab Sintesis (fitur lain)** (dikerjakan sesudahnya, lihat 2.14). Kartu "Kerentanan dasar" menulis "tanah longsor 0%" untuk 4 kabupaten yang kelas tingginya ada tetapi di bawah 0,05% wilayah (hitung sel utuh; persennya dibulatkan server ke satu desimal, jadi browser tidak bisa membedakannya dari nol). Memperbaikinya berarti mengubah jawaban API tab itu dan ujinya, jadi tidak ikut putaran ini.

**Supaya tidak terulang.** Uji unit dengan angka buatan hanya menguji keadaan yang terpikir oleh penulisnya, dan keadaan Aceh Barat Daya tidak terpikir. Pemeriksaan atas data sungguhan itu sekarang menjadi skrip tetap, `e2e/scripts/cek-narasi.mjs` (`npm run narasi` di `e2e/`): ia mengambil ringkasan, luas gabungan, dan (dengan `--medan`) bagian medan tiap kab/kota dari server yang berjalan, menyusun kalimatnya dengan modul yang sama dengan aplikasi, lalu memeriksa tiap klaim terhadap angkanya: "satu bidang" terhadap jumlah poligon, jumlah bidang yang disebut, 0% dan 100% terhadap luas yang sebenarnya, kalimat luas gabungan terhadap irisannya, kesimpulan catatan terhadap selangnya, alasan Normal terhadap teks alasan yang tersimpan per hari, hujan hari puncak, hitungan fasilitas dan jejak, dan kalimat rentang medan terhadap kuartilnya. Hanya membaca; untuk server kecil pakai `--batas` atau `--kode`.

Hasil sesudah perbaikan, 14 Desember 2026:

| Pemeriksaan | Hasil |
|---|---|
| `npm run narasi -- --medan` pada salinan basis data produksi 13 Desember (run indikasi 78), 514 kab/kota × 2 bahaya, dengan bagian medan | 1.028 analisis, 42.870 kalimat, tidak ada yang berlawanan dengan angkanya |
| `npm run narasi` pada basis data lokal (run 15), 514 kab/kota × 2 bahaya | 1.028 analisis, 31.174 kalimat, tidak ada yang berlawanan dengan angkanya |
| Uji unit (`npm run test:skrip`) | 67 dari 67; bagian analisis wilayah 43 (sebelumnya 29, tiga di antaranya mengunci perilaku lama) |
| Uji browser analisis wilayah dan medan 3D, Chrome | 41 dari 41 (36 dan 5) |
| Uji browser analisis wilayah, Edge desktop dan emulasi HP (konfigurasi sementara) | 36 dari 36 dan 7 dari 7 |
| Uji mutasi: tiap perbaikan dibatalkan satu per satu | 35 dari 35 tertangkap (uji unit dan pemeriksa data untuk modul kalimat, uji browser untuk tempat pemanggilannya di panel, legenda, dan lembar) |
| Uji lapisan P1 (di luar perubahan ini) | 4 lulus, 1 gagal seperti sebelumnya: "setiap lapisan tampil ≤ 3 detik" gagal pada lima lapisan dari sumber luar (ikon GDACS ditolak browser; dua layanan gambar BNPB tidak selesai dalam 30 detik; hujan terukur 9,8 detik; hujan satelit 3,07 detik). Tiga yang pertama adalah penolakan atau diamnya sumber. Dua angka waktu terakhir diukur selagi sapuan data lain berjalan di laptop yang sama dan server uji dijalankan tanpa penjadwal sinkronisasi, jadi tidak sebanding dengan putaran sebelumnya |

Dua uji browser baru memakai data aktual: Aceh Barat Daya (kalimat panel, adegan "Bagian terluas", halaman 2 seri, salinan cetak, dan jumlah poligon kelas tinggi di data peta = `jumlah_bagian`) dan Kota Banjarbaru (baris kelas "< 0,01 km²", "< 0,1%", "> 99,9%"; fasilitas tanpa kelas tinggi; Normal tanpa titik pantau; cerita tanpa pertanyaan tentang kelas tinggi). Keduanya melewatkan diri dengan keterangan bila data dasarnya berubah. Tangkapan layar dan PDF seri Aceh Barat Daya sesudah perbaikan ada di `e2e/hasil/perbaikan-narasi-20261214/` (tidak ikut repositori).

### 2.14 Dua keputusan sesudah tinjauan ketiga: kalimat medan dan persen di Sintesis (14 Desember, sore)

Tinjauan independen atas commit `1da852045` lulus (uji unit 67 dari 67, uji browser 28 dari 28, 24 analisis dengan 898 kalimat tanpa pelanggaran) dan mengangkat lagi dua hal yang di 2.13 dicatat "tidak diubah, perlu dibahas dulu". Keduanya diputuskan pemilik proyek pada hari yang sama:

1. **Perbandingan medan.** Narasinya deskriptif dan menyebut nilai aktual. Tidak ada ambang ilmiah baru, dan tidak ada kesimpulan tentang berartinya selisih yang kecil.
2. **Tab Sintesis.** Pembulatan persennya diperbaiki di API dan di tampilan, tanpa memutus pemakai API yang lama, dan tiga keadaan dibedakan secara konsisten: nol terukur, nilai positif yang sangat kecil, dan data yang tidak tersedia.

Tidak ada bobot, ambang, kelas bahaya, aturan level, atau cara hitung yang berubah. Bagian riset (`research/`) tidak disentuh.

#### 2.14.1 Kalimat medan: angkanya saja

| Sebelum | Sesudah |
|---|---|
| "Kelas rendah lebih curam daripada kelas sedang: nilai tengah lerengnya 15,2°, dibanding 12,9°. Urutan kelas tidak searah dengan lereng pada data ini." (Kota Padang, longsor) | "Nilai tengah lereng sel kelas rendah 15,2°, kelas sedang 12,9°, dan kelas tinggi 17,7°." |
| "Kelas sedang terletak lebih rendah daripada kelas tinggi: nilai tengah ketinggiannya 19 m, dibanding 20 m. Urutan kelas tidak searah dengan ketinggian pada data ini." (Kabupaten Aceh Barat, banjir) | "Nilai tengah ketinggian sel kelas rendah 20 m, kelas sedang 19 m, dan kelas tinggi 20 m." |
| "Nilai tengah lereng naik bersama kelasnya: rendah 5,9°, sedang 7,4°, dan tinggi 11,6°." (Kabupaten Bandung Barat) | "Nilai tengah lereng sel kelas rendah 5,9°, kelas sedang 7,4°, dan kelas tinggi 11,6°." |
| Nilai tengah yang sama: tidak ada kalimat | kalimat yang sama, dengan angka yang sama itu |
| "…: kedua rentang itu bertumpang tindih, jadi pada data ini lereng saja tidak membedakan kedua kelas." | "…: pada ketelitian angka ini kedua rentang itu beririsan." |
| "…: kedua rentang itu bertemu tepat di 6 m." | "…: pada ketelitian angka ini kedua rentang itu bertemu di 6 m." |
| "…; rentang itu tidak bertumpang dengan rentang tengah kelas rendah (…) dan sedang (…)." | "…; pada ketelitian angka ini rentang itu terpisah dari rentang tengah kelas rendah (…) dan sedang (…)." |
| Kotak di bagian "Kelas terhadap medan": "Di wilayah ini nilai tengah lereng sel kelas rendah (15,2°) lebih besar daripada sel kelas sedang (12,9°). Urutan kelas tidak selalu searah dengan lereng pada data ini." | dihapus; angkanya terbaca di grafik, di tabel, dan di "Yang terbaca dari data" |

Yang tetap: kalimat kelas tertinggi di samping seluruh wilayah ("Nilai tengah lereng sel kelas tinggi 17,7°, dibanding 13,1° untuk seluruh sel wilayah."), kedua grafik rentang, tabelnya, dan catatan cara hitung. Panel, cerita (bentuk yang dibacakan), dan infografis memakai kalimat yang sama dari `web/src/lib/temuan-wilayah.js`.

**Mengapa tanpa kata "lebih" sama sekali, juga untuk selisih yang besar.** Supaya "lebih curam" hanya ditulis untuk selisih yang berarti, harus ada batas selisih terkecil yang layak disebut. Batas seperti itu adalah ambang baru, dan dasarnya belum ada: elevasinya berpiksel ±153 m, dan yang dibandingkan adalah nilai tengah per kelas, bukan hasil uji. Tanpa batas itu, kalimat urutan akan tetap ditulis untuk 19 m terhadap 20 m. Jadi pilihannya dua: semua selisih disebut urutannya, atau tidak ada yang disebut. Yang dipilih yang kedua. Angkanya berdampingan, dan pembaca membandingkannya sendiri.

**"Pada ketelitian angka ini".** Server membulatkan kuartil ke ketelitian tampilannya (lereng 0,1°, ketinggian 1 m). Letak dua rentang dibaca pada ketelitian itu (`rangeRelation` di `web/src/lib/medan-kelas.js`), tidak lebih halus: dua ujung yang sama-sama tampil 14,0° ditulis bertemu. Kalimatnya mengatakan itu, supaya "beririsan" setipis 1 m tidak dibaca sebagai temuan.

Pada salinan basis data produksi 13 Desember (514 kab/kota × 2 bahaya, bagian medan dihitung untuk semuanya):

| Hal | Jumlah analisis |
|---|---|
| Kalimat nilai tengah tiap kelas (paling sedikit dua kelas terukur) | 858 |
| di antaranya dua kelas bersebelahan bernilai tengah sama pada angka yang tampil | 72 |
| di antaranya selisih terkecil dua kelas bersebelahan paling banyak 0,2° atau 2 m | 181 |
| Rentang tengah: beririsan | 682 (27 di antaranya irisannya paling banyak 0,2° atau 2 m) |
| Rentang tengah: bertemu di satu ujung | 7 |
| Rentang tengah: terpisah | 169 |

Sebelum putaran ini 807 analisis mendapat kalimat urutan (328 "tidak searah", 479 "naik atau turun bersama kelasnya"), 178 di antaranya dari selisih paling banyak 0,2° atau 2 m. Sekarang tidak ada kalimat urutan, dan 51 analisis yang dulu tidak mendapat kalimat (nilai tengahnya ada yang sama) mendapat kalimat angkanya.

Penjaganya: uji unit menolak kata lebih, kurang, naik, turun, searah, urutan, membedakan, berbeda, curam, landai, jadi, maka, dan berarti di semua temuan medan, untuk empat set angka medan, dua bahaya, dan dua bentuk. Pemeriksa data (`npm run narasi -- --medan`) menolak frasa kesimpulan lama di kalimat mana pun, mencocokkan nilai tengah di kalimat dengan jawaban `/medan` menurut urutan kelasnya, dan membaca ulang letak rentang dari angka yang tertulis di kalimat itu sendiri.

#### 2.14.2 Sintesis: nol, sangat sempit, dan belum tersedia

Kartu "Kerentanan dasar" menulis bagian luas kab/kota yang berkelas tinggi, dari tabel `wilayah_bahaya` (hitung sel utuh). Server membulatkan persennya ke satu desimal sebelum mengirim, dan tampilan mengganti nilai kosong dengan nol. Akibatnya tiga keadaan yang berbeda sama-sama tampil "0%". Pemeriksa membuktikannya di situs produksi untuk empat kabupaten:

| Kode | Kabupaten | Kelas tinggi longsor (sel utuh) | Luas wilayah | Bagian | Dulu | Sekarang |
|---|---|---:|---:|---:|---|---|
| 15.04 | Batanghari | 1,9 km² | 5.447,5 km² | 0,0349% | 0% | < 0,1% |
| 32.12 | Indramayu | 0,6 km² | 2.074,1 km² | 0,0289% | 0% | < 0,1% |
| 33.21 | Demak | 0,3 km² | 981,4 km² | 0,0306% | 0% | < 0,1% |
| 93.04 | Asmat | 0,6 km² | 24.710,9 km² | 0,0024% | 0% | < 0,1% |

**Jawaban API.** `GET /api/sintesis`, `regions[].kerentanan`, mendapat dua isian baru; dua isian lama tidak berubah nama, bentuk, maupun nilainya:

```json
"kerentanan": {
  "banjir_tinggi_pct": 24.8,
  "longsor_tinggi_pct": 0,
  "banjir_tinggi_km2": 1350,
  "longsor_tinggi_km2": 1.9
}
```

`*_tinggi_km2` adalah luas kelas tinggi yang tersimpan (hitung sel utuh), tidak dibulatkan lagi, jadi luas yang ada tidak pernah menjadi 0. Persennya dihitung dengan urutan hitung yang sama dengan sebelumnya: pada kedua basis data (lokal dan salinan produksi) 514 dari 514 kab/kota memberi persen yang sama dengan rumus lama. Pemakai API yang hanya membaca `*_pct` tidak melihat perubahan.

| Keadaan | Di jawaban API | Ditulis |
|---|---|---|
| Data belum ada: tidak ada baris untuk bahaya itu | `pct` dan `km2` keduanya `null`; `kerentanan` `null` bila kab/kota itu tidak punya baris sama sekali | "belum tersedia" |
| Nol terukur: barisnya ada, tidak ada sel berkelas tinggi | `pct` 0, `km2` 0 | "0%" |
| Ada tetapi di bawah 0,05% luas wilayah | `pct` 0, `km2` di atas 0 | "< 0,1%" |
| Selebihnya | `pct` 0,1 ke atas | angkanya, satu desimal seperti sebelumnya (paling besar 100%) |
| Jawaban server lama (tanpa `km2`) dengan `pct` 0 | tidak terbaca nol atau sangat sempit | "< 0,1%", yang benar untuk keduanya |

Pada data 13 Desember: banjir 510 kab/kota berangka dan 4 nol terukur; longsor 409 berangka, 4 sangat sempit, 101 nol terukur. Tidak ada yang tanpa data. Nilai terbesar 73,4%, jadi batas 100% tidak terpakai pada data ini.

**Tampilan.** Bacaan tiap keadaan ada di satu modul, `web/src/lib/kerentanan.js`, dipakai kartu tiap kab/kota dan daftar peringkat:

- Kartu: "Zona bahaya tinggi InaRISK: banjir 24,8% dan tanah longsor < 0,1% dari luas wilayah (raster ±550 m, hitung sel utuh)." Bila hanya satu bahaya yang datanya ada: "… banjir 24,8% dari luas wilayah (…). Data tanah longsor belum tersedia.", tanpa catatan "dua angka ini tidak boleh dijumlahkan". Bila tidak ada data sama sekali, kartunya tetap tampil dan mengatakannya (dulu kartunya hilang).
- Peringkat lima teratas tiap bahaya tetap diurutkan menurut persen dari server, jadi isinya tidak berubah. Kab/kota yang kelas tingginya sangat sempit hanya bisa muncul bila yang persennya di atas nol kurang dari lima, dan ditulis "< 0,1% luas".
- Persen gempa yang terverifikasi katalog luar dihitung dari dua hitungan; sekarang bagian yang ada tidak bisa tampil 0% dan yang belum semuanya tidak bisa tampil 100% (`countPercent` di `web/src/lib/format.js`).

**Dua cara hitung tidak dicampur.** Sintesis memakai hitung sel utuh untuk 514 wilayah; Analisis Wilayah memotong sel di garis batas. Angka di kartu Sintesis dibandingkan dengan `ringkasan_tersimpan` (hitung sel utuh) di jawaban Analisis Wilayah, bukan dengan luas yang dipotong. Karena itu satu wilayah bisa tertulis berbeda di dua tempat dan keduanya benar menurut caranya: pada data ini Kabupaten Bangli (banjir) tidak punya sel utuh berkelas tinggi, jadi "0%" di Sintesis, sedangkan potongan sel di garis batasnya 0,047 km², jadi "< 0,1%" di Analisis Wilayah. Itu satu-satunya dari 1.028 analisis yang berbeda seperti itu. Kartu Sintesis menyebut caranya ("hitung sel utuh") dan menunjuk ke Analisis Wilayah untuk luas yang dipotong.

**Yang serupa tetapi tidak diubah.** Alat asisten `zona_bahaya_wilayah` (`server/src/asisten/alat.js`) juga membulatkan persen kelas tinggi ke satu desimal. Di sana luasnya sudah ikut dikirim ke model ("0,6 km²" di samping "0"), tetapi model tetap bisa menjawab "0%". Alat itu bagian dari sistem yang sedang dinilai di evaluasi asisten, jadi tidak diubah di putaran ini.

#### 2.14.3 Menguji selagi port 3000 dipakai program lain

Di laptop pengembangan `127.0.0.1:3000` dipakai proyek lain. Server uji SIGAP dijalankan di port lain (`PORT=3100`), dan tujuan `/api` untuk `npm run dev` serta `npm run preview` di `web/` sekarang bisa diarahkan lewat `SIGAP_API` (bawaannya tetap `http://localhost:3000`). Skrip di `e2e/scripts/` sudah membaca variabel yang sama. Caranya ada di `e2e/README.md`. Tidak ada yang dijalankan atau dihentikan di port 3000 selama putaran ini.

Satu hal perlu dicatat. Uji "L3 tanpa HTTPS" (`tests/l-posisi.spec.js`) menyajikan build sendiri dan meneruskan `/api` ke `SIGAP_API`, dengan bawaan port 3000. Pada putaran seluruh uji Chrome variabel itu belum diisi, jadi permintaan baca halaman itu (GET, sekali muat) sampai ke program di port 3000, dijawab 404, dan ujinya gagal. Tidak ada yang ditulis ke sana. Uji itu diulang dengan `SIGAP_API` terisi dan lulus, dan `e2e/README.md` sekarang menyebut variabel itu untuk putaran seluruh uji.

#### 2.14.4 Pengujian putaran ini

| Pemeriksaan | Hasil |
|---|---|
| Server, basis data uji `sigap_test` (`npm test`) | 344 dari 344 (12 baru: 6 untuk hitungan kerentanan, 6 untuk jawaban `/api/sintesis` dengan baris buatan: sangat sempit, nol, satu bahaya tanpa baris, tanpa baris, sekitar batas pembulatan, dan luas yang tidak pernah menjadi nol) |
| Uji unit tanpa browser (`npm run test:skrip`) | 88 dari 88: analisis wilayah 44, kerentanan Sintesis 20 (baru), latensi 24 |
| `npm run narasi -- --medan` pada salinan basis data produksi 13 Desember, 514 kab/kota × 2 bahaya | 1.028 analisis, 43.023 kalimat, tidak ada yang berlawanan dengan angkanya |
| `npm run narasi` pada basis data lokal | 1.028 analisis, 31.174 kalimat, tidak ada yang berlawanan dengan angkanya |
| `npm run sintesis` pada salinan produksi dan pada basis data lokal | 514 kab/kota, tidak ada tulisan yang berlawanan dengan angkanya; empat kabupaten di atas terbaca sangat sempit dan luasnya sama dengan ringkasan hitung sel utuh |
| Persen di jawaban baru terhadap rumus lama | 514 dari 514 sama, pada kedua basis data |
| Uji browser Chrome: analisis wilayah, medan 3D, Sintesis | 47 dari 47 (36, 5, dan 6 baru) |
| Uji browser Edge desktop, konfigurasi sementara | 47 dari 47 (analisis wilayah, medan 3D, Sintesis) |
| Emulasi HP 390 × 844 dan 320 × 640, konfigurasi sementara | 9 dari 9 (7 analisis wilayah, 2 baru untuk kartu Sintesis) |
| Uji mutasi: tiap perbaikan dibatalkan satu per satu | 35 dari 35 tertangkap: 28 di modul (11 kalimat medan, 6 server, 11 bacaan kerentanan) oleh uji unit, uji API, dan kedua pemeriksa data; 7 di tempat pemanggilan (kartu, peringkat, kartu tanpa data, kotak medan di panel, halaman pertama lembar seri) oleh uji browser sesudah build ulang |
| Seluruh uji browser di Chrome (77 uji, 10,9 menit) | 74 lulus, 2 gagal, 1 dilewati. Yang gagal: uji batas waktu tiap lapisan (di luar perubahan ini, lihat bawah) dan uji "L3 tanpa HTTPS", yang pada putaran itu dijalankan tanpa `SIGAP_API` (2.14.3); diulang dengan alamat yang benar, kelima uji posisi lulus. Yang dilewati: uji peringatan CAP BMKG, yang melewati dirinya bila tidak ada peringatan yang sedang berlaku |
| Uji lapisan P1 (di luar perubahan ini) | 4 lulus, 1 gagal seperti sebelumnya: "setiap lapisan tampil ≤ 3 detik" gagal pada empat lapisan dari sumber luar (ikon GDACS ditolak browser; dua layanan gambar BNPB, cuaca ekstrem dan ZKGT, tidak selesai dalam 30 detik; hujan satelit 4,1 detik untuk 61 permintaan ke NASA) |

Build yang diuji: `main-CjEJKPxt.js`, `analisis-wilayah-CUVu6A2Y.js`, `infografis-wilayah-CCBZugxh.js`, `format-Dv3ZKsIy.js`; `main-C7SnazZT.css` dan `scene-RXkdQSS_.js`. Sesudah uji mutasi, build ulang dari sumber yang utuh memberi nama bundel yang sama.

Uji browser Sintesis pada data aktual membuka keempat kabupaten di atas, satu kab/kota yang kelas tinggi longsornya nol terukur, satu yang persennya tepat 0,1%, dan mencocokkan lima teratas tiap bahaya dengan jawaban API. Keadaan yang tidak ada di data (bahaya tanpa baris, kab/kota tanpa baris, jawaban server lama, hitung sel utuh di atas 100%) diuji dengan jawaban `/api/sintesis` yang diubah di dalam uji. Tangkapan layarnya ada di `e2e/hasil/medan-sintesis-20261214/` (tidak ikut repositori).

Yang tidak diuji: Firefox, WebKit, dan HP sungguhan; server produksi (lihat 2.14.5).

#### 2.14.5 Verifikasi di produksi sesudah deploy

Berurutan, semuanya hanya membaca. Tidak ada sapuan nasional di server produksi (RAM 1 GB). Push ke GitHub belum mengubah server: deploy adalah langkah tersendiri di server (`deploy/README.md`), dan langkah di bawah baru berarti sesudah itu.

1. **Build yang benar, sebagai gerbang.** Di `e2e/`: `npm run rilis -- --api https://sigap-bencana.malaysiawest.cloudapp.azure.com`. Skrip ini membandingkan nama berkas di halaman depan server dengan `web/dist` lokal (nama itu memuat hash isinya; untuk putaran ini `main-CjEJKPxt.js` dan `analisis-wilayah-CUVu6A2Y.js`) dan memeriksa bahwa rute medan dan luas kelas tinggi di `/api/sintesis` sudah ada. **Bila hasilnya "BELUM", berhenti di sini**: server belum menjalankan build ini, dan semua langkah berikutnya akan gagal dengan sebab yang sama. Deploy dulu, atau ulangi deploy dan periksa keluaran `git pull`-nya ("Already up to date" berarti tidak ada yang ditarik).
2. **Jawaban API Sintesis.** Di `e2e/`: `npm run sintesis -- --api https://sigap-bencana.malaysiawest.cloudapp.azure.com`. Lima permintaan (satu `/api/sintesis`, empat ringkasan pembanding). Yang diharapkan: 514 kab/kota, semuanya membawa luas kelas tinggi, empat kabupaten di 2.14.2 terbaca "< 0,1%" dengan luas yang sama dengan ringkasan hitung sel utuhnya, tidak ada pelanggaran. Bila skrip melaporkan "server belum mengirim luas kelas tinggi", API yang tayang masih yang lama.
3. **Empat kartu Sintesis di browser.** Buka tab Sintesis, cari Batanghari, Indramayu, Demak, dan Asmat: kartu "Kerentanan dasar" menulis "tanah longsor < 0,1%". Satu kontrol: Kota Banda Aceh menulis "tanah longsor 0%". Atau jalankan ujinya terhadap produksi: `$env:SIGAP_URL` diisi alamat situs, lalu `npm run test:chrome -- tests/sintesis.spec.js` (6 uji; yang memakai jawaban yang diubah tetap berjalan di browser saja).
4. **Bagian medan.** `npm run medan -- --api https://sigap-bencana.malaysiawest.cloudapp.azure.com` (rincian dan angka pembanding di 2.12): Kota Padang dijawab 200 untuk kedua bahaya, hitungan pertama di bawah 20 detik, permintaan kedua dari hasil tersimpan, `/api/health` tidak gagal selama hitungan serentak. Sebelum putaran-putaran ini tayang, `/api/analisis-wilayah/13.71/medan` di produksi menjawab 404.
5. **Kalimat medan di browser.** Buka Analisis Wilayah Kota Padang (longsor): "Yang terbaca dari data" memuat "Nilai tengah lereng sel kelas rendah …, kelas sedang …, dan kelas tinggi …" dan tidak memuat "lebih curam" atau "tidak searah"; bagian "Kelas terhadap medan" tidak punya kotak kesimpulan. Ganti ke banjir dan periksa hal yang sama. Buka Infografis selagi bagian medan masih dihitung (wilayah besar, misalnya Kabupaten Merauke): keterangan "masih dihitung" tampil, lalu "Perbarui seri" menambah halaman medan.
6. **Kalimat pada beberapa wilayah, bukan semua.** `npm run narasi -- --api https://sigap-bencana.malaysiawest.cloudapp.azure.com --kode 11.12,13.71,63.72,15.04,11.05 --medan`: lima wilayah, sepuluh analisis.
7. **Memori dan CPU.** Seperti 2.12 langkah 5: `free -m` dan `docker stats --no-stream` di server sebelum langkah 4, selagi langkah 4 berjalan, dan sesudahnya. Perubahan putaran ini sendiri tidak menambah hitungan di server (dua angka per kab/kota di jawaban yang sudah ada).
8. **Fitur lain.** Peta utama, cek risiko satu titik, dan Tanya SIGAP sekali masing-masing.

Catatan 14 Desember, 18.50 WIB. Langkah 2 sampai 6 sempat dijalankan sesudah push tetapi sebelum deploy. Semuanya gagal, dan sebabnya satu: server masih menjalankan build 14 Desember 00.15 WIB (`main-o7LRBkdG.js`, rute medan 404, `/api/sintesis` tanpa luas). Dua skrip waktu itu menulis hal yang menyesatkan: `npm run narasi` menutup dengan "tidak ada kalimat yang berlawanan dengan angkanya" padahal tidak satu pun analisis termuat, dan `npm run medan` menyebut wilayah yang dijawab 404 "sudah tersimpan di server". Keduanya dibetulkan: hasil tanpa analisis ditulis "tidak ada yang diperiksa" (dan laporan JSON-nya membawa `lengkap: false`), hanya jawaban 200 yang dihitung sebagai hasil tersimpan, pemeriksaan medan berhenti di 404 pertama, dan ketiga skrip pemeriksa menulis di baris kedua build mana yang tayang dan apakah sama dengan `web/dist` lokal. Langkah 1 di atas dijadikan perintah tersendiri (`npm run rilis`) supaya keadaan "belum di-deploy" terbaca dari satu perintah.

#### 2.14.6 Hasil verifikasi di produksi (14 Desember, 19.35 sampai 20.00 WIB)

Deploy mendarat pukul 19.35 WIB (halaman bertanggal 19.34 WIB), membawa 53 commit sekaligus (dari `7bfef8a92` ke `86e76aba9`: tahap 2, bagian medan, infografis berseri, putaran tinjauan, dan dua putaran narasi). Semua pemeriksaan di bawah hanya membaca.

| Langkah | Hasil |
|---|---|
| `npm run rilis` | sepuluh berkas di halaman depan bernama sama dengan `web/dist` yang diuji (`main-CjEJKPxt.js`); rute medan, luas kelas tinggi di `/api/sintesis`, dan `/api/health` ada |
| `npm run medan` | hitungan pertama: Kota Sibolga 5,0 detik, Kabupaten Bandung Barat 6,8 detik, Maluku Tengah 5,1 detik (27 ubin), Merauke 5,2 detik (52 ubin), Kepulauan Seribu 1,6 detik; permintaan kedua dan bahaya kedua 26 sampai 127 ms dari hasil tersimpan; empat wilayah sekaligus selesai dalam 7,5 detik, dan `/api/health` selama itu dijawab 11 dari 11 kali (nilai tengah 0,2 detik, terlama 1,9 detik). Di laptop angka pertamanya 0,6 sampai 5,2 detik |
| `npm run sintesis` | 514 kab/kota membawa luas kelas tinggi; Batanghari, Indramayu, Demak, dan Asmat terbaca "< 0,1%" dengan luas yang sama dengan ringkasan hitung sel utuhnya; tidak ada pelanggaran |
| `npm run narasi -- --kode 11.12,13.71,63.72,15.04,11.05 --medan` | 10 analisis, 418 kalimat, tidak ada yang berlawanan dengan angkanya |
| Uji browser Chrome terhadap produksi (Sintesis, medan 3D, analisis wilayah) | 46 dari 47 pada putaran pertama; satu uji suara gagal di pemeriksaan "tanpa galat konsol" (lihat bawah) dan lulus saat diulang (3 dari 3) |
| Emulasi HP 390 × 844 dan 320 × 640 terhadap produksi | 9 dari 9 |
| Dilihat di halaman produksi | kartu Kerentanan dasar keempat kabupaten menulis "tanah longsor < 0,1%", Kota Banda Aceh "tanah longsor 0%"; temuan medan Kota Padang, Aceh Barat (banjir), dan Puncak Jaya memakai kalimat nilai tengah tiap kelas |

**Satu kejadian yang saat itu belum terjelaskan.** Pukul 19.41.30 WIB, pada satu muatan halaman di tengah putaran uji browser, lima permintaan (`/api/asisten`, `/api/earthquakes`, `/api/volcanoes`, `/api/cap`, `/api/rain-warnings/summary`) dijawab HTTP 502 oleh Caddy dalam ±80 ms. Lima permintaan lain yang dikirim pada 10 ms yang sama dijawab 200, dan permintaan 0,2 detik sesudahnya juga. Proses API tidak dinyalakan ulang: hasil medan yang dihitung pukul 19.36 masih dijawab dari memori pukul 19.44. Jadi ini bukan server mati dan bukan isi jawaban yang salah, melainkan Caddy yang sesaat gagal meneruskan sebagian permintaan ke API. Berkas `deploy/` dan cara API mendengarkan tidak berubah pada putaran-putaran ini, tetapi sebabnya belum diketahui saat bagian ini ditulis; log kontainer `web` kemudian menjawabnya (2.14.7). Bagi pengguna, kejadian seperti ini tampak sebagai daftar gempa atau gunung api yang "gagal dimuat" sampai halaman dimuat ulang.

Yang tidak terlihat dari luar: memori dan CPU server selama hitungan medan (langkah 7 di 2.14.5). Hal lain yang teramati: permintaan `/api/sintesis` pertama sesudah deploy memakan 12,1 detik. Itu hampir sama dengan batas tunggu CEWS di server (12 detik), dan BMKG memang sedang menolak akses otomatis, jadi kemungkinan itulah sebabnya; tidak diperiksa lebih jauh. Permintaan berikutnya dijawab dari simpanan dalam hitungan milidetik.

#### 2.14.7 Sebab jawaban 502 itu, dan perbaikannya (14 Desember, malam)

Log kontainer `web` menjawab yang di 2.14.6 dicatat belum terjelaskan. Lima baris pada pukul 19.41.31 WIB berbunyi sama, masing-masing untuk satu sambungan:

```
"msg":"read tcp 172.18.0.4:58670->172.18.0.3:3000: read: connection reset by peer" ... "uri":"/api/earthquakes?days=7" ... "status":502
```

Caddy (172.18.0.4) meneruskan permintaan lewat lima sambungan lama ke API (172.18.0.3:3000), dan kelimanya diputus dari sisi API pada saat yang sama. Sebabnya dua bawaan yang tidak cocok. Caddy menyimpan sambungan yang selesai dipakai dan memakainya ulang sampai 2 menit. Node menutup sambungan menganggur jauh lebih cepat: batasnya 5 detik, dan pada Node 24 sambungan itu ditutup pada detik ke-6. Permintaan yang tiba di sambungan itu tepat saat ditutup tidak sampai ke aplikasi; Caddy menjawabnya 502. Kelima permintaan tadi berasal dari satu muatan halaman, enam detik sesudah muatan halaman sebelumnya: uji browser yang mendahuluinya berlangsung 6,0 detik.

Diulang di laptop dengan soket mentah (lima sambungan, satu permintaan, menganggur, lalu permintaan kedua di sambungan yang sama), pada Node 24.22.1:

| Menganggur | Kode lama (bawaan Node) | Kode baru |
|---|---|---|
| 2 sampai 5,95 detik | 5 dari 5 dijawab | 5 dari 5 dijawab |
| 6,00 detik | **5 dari 5 diputus (`ECONNRESET`)** | 5 dari 5 dijawab |
| 6,05 dan 7 detik | sudah ditutup server (pada 6,0 detik) | 5 dari 5 dijawab |
| 30, 65, 119, dan 125 detik | sudah ditutup server | 5 dari 5 dijawab |
| 133 detik | sudah ditutup server | ditutup server pada 131,0 detik, sesudah batas Caddy (120 detik) |

Jadi ini bukan kejadian langka yang kebetulan tertangkap uji, melainkan sesuatu yang bisa menimpa pengguna mana pun yang berbuat sesuatu enam detik sesudah permintaan sebelumnya, dan sudah ada sejak API ditaruh di belakang Caddy. Bukan akibat perubahan putaran-putaran ini.

**Perbaikannya** satu aturan: pihak yang memakai ulang sambungan harus melepasnya lebih dulu daripada pihak yang menerimanya. API sekarang menahan sambungan menganggur 130 detik, di atas batas 2 menit milik Caddy (`server/src/lib/keep-alive.js`, dipasang di `server/src/index.js`). `deploy/Caddyfile` tidak diubah, jadi Caddy tidak perlu dinyalakan ulang. Tidak ada jawaban, data, atau rute yang berubah.

Yang menjaganya: uji baru `server/test/keep-alive.test.js` (5 uji, memakai soket mentah) memeriksa bahwa batas API di atas batas yang berlaku di `Caddyfile` (berkas itu dibaca; bila suatu saat `keepalive` ditulis lebih panjang di sana, ujinya gagal), bahwa sambungan yang menganggur lebih lama dari batas server memang mati sedangkan yang di bawahnya dijawab, dan bahwa server yang benar-benar dijalankan `src/index.js` memakai batas itu. Skrip `server/scripts/cek-sambungan.js` (`npm run sambungan`) memeriksa hal yang sama pada server yang berjalan, juga dari dalam kontainer di produksi. Uji server sesudahnya 349 dari 349.

Dua baris 502 lain di log yang sama (19.38.21 dan 19.42.48 WIB, `"msg":"NO_ERROR (remote)"`) adalah hal lain: browser uji membatalkan permintaannya sendiri (berpindah wilayah atau menutup halaman sebelum jawaban tiba), dan Caddy mencatatnya sebagai 502 walau tidak ada yang menerimanya.

Yang juga terbaca dari server pada kesempatan itu (pukul 20.40 WIB, sejam sesudah deploy dan sesudah semua pemeriksaan di 2.14.6): kontainer `api` 71 MB, `db` 80 MB, `web` 30 MB; memori tersedia 467 MB dari 887 MB, swap terpakai 392 MB; kontainer `api` tidak pernah dinyalakan ulang sejak deploy. Puncak memori selama hitungan medan tidak terekam.

**Sesudah perbaikan ini di-deploy:** `docker compose -f deploy/compose.yaml exec -T api node scripts/cek-sambungan.js` di server harus menulis "Keep-Alive: timeout=130" dan "5 dari 5 dijawab" (pada kode lama: "timeout=5" dan "0 dari 5"). Sesudah beberapa hari, log `web` tidak lagi memuat `connection reset by peer`.

**Hasilnya di produksi (deploy 14 Desember, sekitar 21.25 WIB).** Pemeriksaan dari dalam kontainer menulis "Keep-Alive: timeout=130" dan "5 dari 5 dijawab". Build web tidak berubah (`npm run rilis` tetap hijau). Uji browser diulang terhadap produksi: Chrome 47 dari 47 dan emulasi HP 9 dari 9, tanpa satu pun jawaban 502. Lalu 23 rentetan enam permintaan ringan dikirim lewat proxy dengan jarak 5,90 sampai 6,10 detik, pola yang pada kode lama memutus sambungan: 138 dari 138 dijawab 200. Rentetan itu tidak sempat dicoba pada kode lama di produksi, jadi ia hanya menunjukkan bahwa gejalanya tidak muncul; buktinya yang langsung adalah pemeriksaan dari dalam kontainer dan ukuran di laptop di atas.

### 2.15 Persentase di Tanya SIGAP dan ketersediaan CEWS (14 Desember, pengujian lokal)

**Tanya SIGAP.** Untuk aplikasi web, `server/src/lib/alat-asisten-web.js` menyiapkan persentase kelas tinggi dan gabungan kelas sedang dan tinggi sebagai teks. Jika persentasenya membulat ke nol tetapi luasnya positif, model menerima `< 0,1%`. Luas nol tetap ditulis `0%`. Jika data tidak ada, alat memberi keterangan bahwa luas belum tersedia. Kartu rujukan menyertakan luas dan persentase kelas tinggi.

Pada data lokal, bacaan kelas tinggi cocok dengan Sintesis pada 1.028 pasangan wilayah dan bahaya (514 kabupaten/kota, masing-masing banjir dan longsor). Untuk tanah longsor, luas kelas tinggi di Batanghari (1,9 km²), Indramayu (0,6 km²), Demak (0,3 km²) dan Asmat (0,6 km²) semuanya terbaca `< 0,1%`. Di Kota Banjarbaru luasnya nol dan terbaca `0%`. Kelima kasus diperiksa juga lewat `/api/asisten` dengan model simulasi. Uji ini memeriksa data yang diterima model dan rujukan yang dikirim ke browser. Pilihan kata model sebenarnya belum diuji.

Pelari evaluasi RQ-A v1.0 tetap menggunakan `createTools` di `server/src/asisten/alat.js` dengan keluaran angka semula. Deklarasi alat web berbeda sehingga `promptVersion` di log membedakan keduanya. Hasil evaluasi v1.0 hanya berlaku untuk versi yang diuji.

**Peringatan hujan BMKG.** Aplikasi meminta `/api/rain-warnings/summary?status=1` dan `/api/rain-warnings?status=1`. Statusnya dapat berupa `terbit`, `belum_terbit`, atau `tidak_tersedia`. Jika BMKG menolak akses otomatis dan tidak ada arsip yang dapat dipakai untuk dasarian yang diminta, HTTP 200 membawa status `tidak_tersedia` dan alasan `sumber_menolak`, tanpa jumlah, level atau poligon. Permintaan lama tanpa `status=1` tetap menerima HTTP 502 untuk kasus ini. Jika sumber mengalami gangguan lain seperti waktu tunggu habis dan arsip tidak dapat dipakai, kedua bentuk permintaan tetap menerima HTTP 502. Masalah akses ke sumber ini terpisah dari masalah sambungan ke proksi di bagian 2.14.7.

Arsip harus sesuai tahun, bulan dan nomor dasarian yang diminta. Aplikasi menandai data arsip dan memakai waktu pemeriksaan terakhir yang berhasil. Saat pembaruan ringkasan gagal, angka dan waktu di beranda, daftar pada Ikhtisar dan poligon lama di peta dihapus. Ikhtisar menyediakan tautan ke [daftar peringatan dasarian BMKG](https://www.bmkg.go.id/peringatan-dini/curah-hujan/dasarian). Saat pengujian, arsip Desember baru memuat tanggal 1–10. Uji hilangnya data dan pemulihannya di browser menggunakan simulasi.

### 2.16 Menyajikan satu wilayah dan menyiapkan rekaman (14 Desember 2026)

**Presentasi.** Buka Analisis Wilayah, pilih bahaya, lalu buka Cerita Peta. Pilih **Presentasi** atau tekan `P`. Di layar lebar, teks muncul di bawah peta. Di HP, kendali tetap berada di lembar bawah. Panel biasa tetap tersedia dan menampilkan seluruh narasi adegan.

| Tindakan | Hasil dalam presentasi |
|---|---|
| Tekan `K` atau pilih Jeda | Kalimat dan sorotan peta tetap terlihat. Putaran otomatis medan 3D berhenti. Lanjut mengulang kalimat yang sama |
| Gunakan panah kiri atau kanan | Berpindah satu bagian narasi. Di pembuka Padang, misalnya, peta berpindah dari letak kota di provinsi ke poligon kelas tinggi di dalam kota |
| Pilih salah satu garis penanda adegan | Langsung menuju topik tersebut |
| Pilih 0,8×, 1×, atau 1,2× | Mengubah waktu baca teks serta laju yang diminta ke mesin suara. Kembali ke panel mengembalikan tempo ke 1× |
| Tekan `M` | Menyalakan atau mematikan suara bila suara bahasa Indonesia tersedia. Keterangan di kartu menjelaskan sumber suara |
| Tekan `F` | Mengubah tampilan layar penuh pada browser yang mendukungnya |
| Pilih Panel atau tekan `P` | Kembali ke cerita per adegan |

**Takarir untuk rekaman.** Pilih **Unduh takarir SRT** di adegan penutup untuk menyimpan teks seluruh cerita. Saat rekaman SIGAP aktif, waktu mengikuti durasi klip dan tempo yang dipilih. Dalam mode lain, aplikasi memperkirakan waktu baca dari panjang teks. Suara browser, waktu pemuatan, jeda manual, dan perubahan tempo bisa membuat waktunya berbeda dari rekaman layar. Sesuaikan di penyunting video bila perlu. Takarir menyimpan teks peta pada saat cerita dibuka, termasuk periode indikasinya.

**Poster.** Buka **Infografis → Poster 4:5 → Unduh PNG**. Poster 1.080 × 1.350 piksel dibuat di browser dari batas dan poligon yang sudah dimuat. Proyeksi serta skala batang pada lintang tengah sama dengan versi A4. Poster memuat kelas InaRISK, batas wilayah, luas, persentase, arah utara, sumber dan tanggal pengolahan. Peta kecil menunjukkan letak di provinsi bila batas provinsi tersedia. Perhitungan medan dan indikasi tiga hari tidak ikut dalam poster, sehingga unduhan tidak perlu menunggu keduanya.

Contoh dari basis data lokal untuk bahaya tanah longsor memperlihatkan mengapa luas kelas dan cakupan data perlu dibaca bersama.

| Wilayah | Yang terlihat di poster |
|---|---|
| Kota Padang | Kelas tinggi 38,8% atau 271,1 km² dari luas wilayah 698,2 km² |
| Kabupaten Batanghari | Kelas tinggi kurang dari 0,1% dengan luas 1,92 km² |
| Kota Banjarbaru | Kelas tinggi 0,0 km². Luas kelas rendah positif dan kurang dari 0,01 km² |
| Kabupaten Administrasi Kepulauan Seribu | Temuan utama menampilkan 100,0% tanpa kelas. Indeks nol atau nilai kosong pada raster tidak menjamin keamanan lokasi |

**Waktu pemuatan medan.** Pemeriksaan ketersediaan raster dan luas wilayah memakai satu kueri. Server memproses hingga enam ubin berbeda sekaligus. Setiap ubin yang selesai langsung memberi tempat untuk ubin berikutnya. Jika respons belum tiba setelah 2,5 detik, server dapat memulai permintaan cadangan untuk ubin yang sama. Batasnya empat percobaan dan 15 detik per ubin. Jika satu ubin gagal diperoleh, server berhenti mengambil ubin baru dan menunggu pekerjaan yang masih berjalan sebelum memproses wilayah berikutnya.

Dalam satu uji ulang di laptop, kedua cara memakai 52 berkas PNG Merauke dan rekaman jeda respons yang sama. Pengambilan dan penguraian ubin berlangsung 14,47 detik dengan kelompok tetap dan 8,57 detik dengan antrean baru. Hasil elevasi setiap ubin identik. Pemeriksaan terpisah atas ringkasan banjir dan longsor di Padang, Kepulauan Seribu, dan Merauke juga memberi hasil yang sama sebelum dan sesudah perubahan. Angka waktu ini hanya mencakup tahap ubin dalam simulasi lokal. Waktu permintaan pertama di server produksi masih perlu diukur. Untuk itu tiap jawaban rute medan membawa header `Server-Timing` yang menyebut asalnya (dihitung, dari tabel `medan_kelas`, atau dari memori) dan lama tiap tahapnya. Cara membacanya ada di [deploy/README.md](../deploy/README.md), dan `npm run medan` di `e2e/` menuliskannya per wilayah.

**Cakupan pengujian lokal, 14–15 Desember.** Seluruh 356 tes server dan 96 tes skrip lulus. Tes server berjalan dengan basis data uji terpisah. Untuk Analisis Wilayah, 39 skenario Chrome desktop, 9 skenario emulasi HP Android di Chrome dan 2 skenario Edge lulus. Uji Edge mencakup presentasi dengan suara tiruan dan unduhan poster. Browser memakai API lokal dengan akses baca ke data wilayah dan salinan ubin elevasi. Setelah keterangan elevasi dipindahkan ke kiri atas agar tidak tertutup kartu, 11 skenario terkait dijalankan ulang dan lulus. Pengujian ini belum mencakup HP fisik atau pengukuran kinerja rilis baru di produksi.

## 3. Evaluasi suara narasi

Di Cerita Peta, tekan **Suara** atau tombol `M` untuk mendengar narasi. Pada browser yang mendukung MP3, pemutar memakai rekaman, dan menu narator menamainya **Pria · SIGAP** untuk semua wilayah. Kota Padang (13.71) punya rekamannya sendiri. Wilayah lain memakai rekaman umum, yang di kode dan di bagian 3.2 bernama Akrab. Keterangan di kartu membedakan keduanya: "Suara pria untuk Kota Padang" atau "Suara pria SIGAP". Wilayah utama menentukan rekaman yang dipakai, termasuk saat membandingkan dua wilayah. Jika ada suara Indonesia dari browser, gunakan menu **Pilih narator** untuk beralih saat memutar atau menjeda cerita. Suara perangkat dapat membacakan seluruh teks yang berubah mengikuti data. Bila hanya tersedia suara daring, pilihan itu menyebutkan bahwa teks dikirim ke layanan suara browser. Jika audio gagal, teks tetap berjalan.

Pilihan yang ditelusuri. Kolom-kolomnya dibaca dari sumber di bagian 8 oleh agen riset pada 14 Desember 2026; tidak ada yang dijalankan atau didengarkan.

| Pilihan | Sintesis berjalan di | Teks keluar dari perangkat atau server? | Konsisten antarperangkat | Ukuran atau jeda | Biaya | Risiko utama |
|---|---|---|---|---|---|---|
| 1. Berkas suara dibuat lebih dulu dengan Piper (`id_ID-news_tts-medium`) | laptop atau CI | tidak | sama di semua perangkat | ±39 kB per kalimat 200 huruf (Opus 24 kbps) | gratis | data latihnya CC BY-NC-SA 4.0 (non-komersial, perlu atribusi); harus dibuat ulang saat teks berubah |
| 2. Piper di browser (ONNX Runtime Web) | perangkat pengguna | tidak | sama, bila berhasil dimuat | unduhan 93–103 MB | gratis | memori di iPhone; pemroses fonemnya berlisensi GPL; pembungkus tidak dirawat sejak 2024 |
| 3. MMS-TTS Indonesia di browser | perangkat pengguna | tidak | sama, bila berhasil dimuat | unduhan 114 MB, 16 kHz | gratis | lisensi CC BY-NC 4.0; ukuran unduhan |
| 4. Piper di server sendiri saat diminta | server | tidak keluar dari server | sama | pendengar pertama menunggu beberapa detik per kalimat | gratis | RAM server hanya 1 GB |
| 5. Layanan suara awan (Google, Azure, ElevenLabs, OpenAI) | penyedia | ya | sama | tidak ada jeda bila dibuat lebih dulu | US$4 sampai 80 per sejuta huruf | butuh izin pemilik proyek; teks dikirim ke pihak ketiga |
| 6. Sintesis suara browser (sekarang) | sistem operasi atau awan pembuat browser | ya, pada suara daring | tidak | tidak ada | gratis | berbeda di tiap perangkat; suara daring Chrome dilaporkan putus di atas ±14 detik per ucapan |

Model lain yang diperiksa dan tidak mendukung bahasa Indonesia: Kokoro, XTTS-v2, Amazon Polly.

**Rekomendasi.** Pilihan 1, dengan urutan putar: berkas suara, lalu suara Indonesia yang terpasang di perangkat, lalu suara daring hanya setelah pengguna setuju, lalu teks saja. Narasi SIGAP berpola dan dipecah per kalimat, jadi tiap kalimat bisa disimpan dengan nama dari sidik teksnya dan dipakai ulang.

Dua hal yang menentukan dan belum terjawab:

1. **Mutu suaranya belum didengar siapa pun dalam proyek ini.** Sebelum dipakai perlu uji dengar pada ±20 kalimat sungguhan, terutama angka seperti "1.286,1 kilometer persegi" dan "38,8 persen".
2. **Narasi indikasi berubah tiap hari.** Adegan kelas, bidang terluas, dan cara membaca hanya berubah saat data dasar dimuat ulang, jadi cocok dibuat sekali. Adegan indikasi tiga hari mengikuti prakiraan; berkasnya harus dibuat tiap hari (mis. oleh alur kerja perekam yang sudah berjalan terjadwal) atau adegan itu tetap memakai suara perangkat.

Lisensi data latih Piper Indonesia (INDspeech_NEWS_TTS) adalah non-komersial dengan atribusi. Tafsiran bahwa itu boleh dipakai di situs kuliah yang tidak berbayar adalah tafsiran, bukan nasihat hukum; apakah lisensi data latih menjangkau suara hasil sintesis disebut "belum pasti" oleh dokumentasi Piper sendiri.

### 3.1 Evaluasi awal pada 14 Desember dan perangkat uji dengar

Ditambahkan 14 Desember siang, atas permintaan mengevaluasi jalur narasi untuk presentasi dan untuk pemakaian publik. Tidak ada layanan berbayar yang dipakai dan tidak ada teks yang dikirim ke layanan suara mana pun untuk evaluasi ini.

| Keperluan | Jalur yang disarankan | Mengapa | Yang perlu dilakukan |
|---|---|---|---|
| Presentasi dari satu laptop | Suara bahasa Indonesia yang **terpasang** di laptop itu, lewat sintesis suara browser yang sudah dipakai sekarang | Tidak ada kode yang berubah; teks tidak keluar dari laptop; hasilnya bisa didengar dan dinilai sebelum hari presentasi | Pasang suara Indonesia Windows (rujukan di bagian 8), lalu uji dengar di bawah. Bila tidak terpasang, browser hanya menawarkan suara daring, dan aplikasi menuliskannya |
| Pemakaian publik | Tetap seperti sekarang: suara perangkat bila ada, suara daring hanya dengan keterangan, dan teks narasi selalu lengkap | Perangkat pengunjung tidak bisa dikendalikan. Teks adalah satu-satunya jalur yang pasti sama di semua perangkat | Tidak ada. Teks narasi sudah berjalan kalimat demi kalimat tanpa suara |
| Suara yang sama di semua perangkat | Berkas suara yang dibuat lebih dulu (pilihan 1 di tabel atas) | Satu-satunya cara agar semua pendengar mendengar hal yang sama tanpa mengirim teks ke pihak ketiga | Baru layak dibangun sesudah uji dengar lulus dan lisensi non-komersial suaranya diterima pemilik proyek. Adegan indikasi berubah tiap hari, jadi tetap memakai suara perangkat atau teks |

**Perangkat uji dengar.** `npm run uji-dengar` (di `e2e/`) menyusun 30 kalimat narasi sungguhan dengan penyusun cerita aplikasi dari jawaban API enam analisis, dipilih supaya memuat angka ribuan ("44.994,8 kilometer persegi"), desimal, persen, satuan (kilometer persegi, derajat, meter, milimeter), nama wilayah pendek dan panjang, tanggal dan tahun, serta istilah dan singkatan (InaRISK, BNPB, PVMBG, BMKG, BPBD, Waspada, Siaga). Keluarannya di `e2e/hasil/uji-dengar/`:

- `uji-dengar.html`: halaman berdiri sendiri. Dibuka langsung dari berkasnya di Chrome atau Edge, ia mendaftar suara bahasa Indonesia yang ada di browser itu, menulis mana yang terpasang di perangkat dan mana yang daring, memutar tiap kalimat, dan menyediakan nilai (benar, kurang jelas, salah) serta catatan per kalimat yang bisa diunduh sebagai CSV. Diperiksa di browser otomatis pada lebar 390 px: 30 kalimat tampil, tanpa gulir mendatar, tombol setinggi 44 px, unduhan CSV berjalan.
- `kalimat.txt`: satu kalimat per baris, sebagai masukan mesin suara luring.

Untuk membandingkan dengan Piper (mesin suara luring, pilihan 1), perintahnya menurut dokumentasi resminya yang dibaca langsung pada 14 Desember 2026:

```
python -m pip install piper-tts
python -m piper_tts.download_voices id_ID-news_tts-medium --data-dir suara
python -m piper_tts -m id_ID-news_tts-medium --data-dir suara --input-file kalimat.txt --output-dir wav
```

Berkas WAV yang dihasilkan lalu dipilih di halaman uji dengar (dipasangkan dengan kalimat menurut urutan namanya) dan dinilai berdampingan dengan suara browser. Modelnya ±63 MB. **Perintah ini belum pernah dijalankan dalam proyek ini**: pemasangan paket dan pengunduhan model dari sesi kerja ini ditolak oleh pengaman sesi, dan tidak diakali. Dokumentasinya juga tidak menyebut Windows, jadi bila pemasangan gagal di Windows, langkah ini dilewati atau dicoba di WSL.

Yang perlu didengarkan, dan belum pernah didengar siapa pun dalam proyek ini:

1. angka ribuan dengan titik dan koma desimal ("44.994,8", "20.762,6");
2. angka di awal kalimat ("38,8 persen luas Kota Padang…");
3. satuan sesudah angka ("17,7 derajat dan 566 meter", "25,9 milimeter");
4. nama wilayah panjang dan nama berakhiran konsonan rangkap;
5. singkatan yang dieja (BNPB, PVMBG, BMKG, BPBD) dan yang dibaca sebagai kata (InaRISK, SIGAP);
6. rentang ("14 sampai 16 Desember", "dari 2008 sampai 2024").

Yang sudah ditemukan tanpa mendengar: nama bersingkatan "Kep." memotong kalimat narasi dan akan dibaca "Kep". Itu sudah diperbaiki (bagian 2.11.3).

### 3.2 Narator pria SIGAP dan pilihan suara browser (15 Desember 2026)

Narator **Pria · Akrab** menggunakan suara sintetis berbahasa Indonesia. Tim membuat klip di laptop dengan [VoxCPM2](https://huggingface.co/openbmb/VoxCPM2/tree/7936080b41163874f38610f46f438e2c0757f9fd) dan paket Python `voxcpm` versi 2.0.3. Rekaman acuan berasal dari sampel sintetis yang sama dengan pembuka kuis Padang. Model tetap di perangkat pembuat rekaman. Aplikasi hanya menyajikan berkas media, dan naskah rekaman diproses secara lokal.

Untuk Kota Padang, `web/src/audio/narasi-padang/` dan `web/src/lib/rekaman-padang.json` memuat 41 rekaman asli **Pria · SIGAP** dan durasi masing-masing (sekitar 2,44 MB). Klip dibuat secara lokal dengan suara M4 dari [Supertonic 3](https://huggingface.co/Supertone/supertonic-3/tree/3cadd1ee6394adea1bd021217a0e650ede09a323). Cerita longsor dan banjir, panduan, serta takarir memakai katalog wilayah yang sama. Video kuis terpisah tetap memakai Akrab.

- `web/src/audio/narasi/` berisi 26 klip kalimat lengkap dan 15 panduan singkat, total sekitar 2,67 MB. Browser mengambil satu klip saat diperlukan setelah suara aktif. Klip tersedia dari asal situs yang sama.
- `web/src/lib/rekaman-cerita.json` mencatat teks dan durasi dalam milidetik. Untuk menambah kalimat, simpan berkas `cerita-*.mp3` beserta entri bernama sama tanpa ekstensi. Dengarkan angka desimal, satuan dan singkatan lalu cocokkan dengan teks.
- `web/src/lib/rekaman-cerita.js` mencocokkan seluruh teks kalimat dengan katalog. Perubahan satu angka, nama atau tanggal menggugurkan kecocokan. Untuk kalimat yang belum direkam, panduan umum mengarahkan pembaca ke layar. Jika panduan yang sesuai tidak ada, bagian tersebut hanya memakai teks.
- Akhir klip menentukan saat sorotan berpindah. Jeda, pergantian narator atau adegan, perubahan tempo, dan keluar dari cerita menghentikan audio sebelumnya. Bila suara browser gagal, tombol suara dapat ditekan lagi untuk mencoba MP3.

**Contoh Padang.** Video memakai potret data 14–16 Desember 2026 dari contoh semula. Semua 24 bagian narasinya memiliki klip yang cocok. Pada presentasi berdurasi 2 menit 38 detik, pergantian tampilan peta dan 41 takarir mengikuti durasi 24 klip Akrab. Ketika periode di aplikasi bergeser ke 15–16 Desember, dua kalimat berubah. Keduanya direkam tersendiri. Situs tetap menyusun kalimat dari data yang sedang ditampilkan.

**Pemeriksaan.** Setelah penggantian suara, 99 tes skrip dan enam skenario browser terkait narator dan pemutaran audio atau video lulus. Pengujian mencakup pemutaran MP3 asli di Chrome, Edge, dan emulasi Android, pergantian narator dan kalimat, tempo, jeda, kegagalan unduhan, dan pemulihan. Pelafalan diperiksa dengan mendengarkan semua 41 klip. Seluruh 24 bagian suara dalam video Padang dicocokkan kembali dengan rekaman dan teks pada layar. Suara bawaan HP fisik belum diuji.

### 3.3 Video kuis Kiri atau kanan? (15 Desember 2026)

Di **Temuan utama** untuk tanah longsor Kota Padang, tautan **Kiri atau kanan?** membuka video vertikal 34 detik di tab baru. Video menggunakan suara pria sintetis, musik orisinal dan hitung mundur. Narator Akrab membacakan pertanyaan, jawaban, perbandingan luas, arti warna merah dan pertanyaan penutup. Waktu sorotan peta dan takarir mengikuti ucapan. Satu jeda hitung mundur memberi penonton waktu untuk memilih. Berkas `web/src/video/kuis-padang.mp4` berukuran 720 × 1280 piksel dan sekitar 3,52 MB. Browser mengambilnya setelah pengguna membuka tautan. Pemutar cerita panjang tetap terpisah dan tanpa musik.

Kuis memakai potret data tanggal 14 Desember 2026. Garis bujur 100,434758° BT membagi wilayah Kota Padang, termasuk pulau-pulaunya, menjadi dua bagian yang masing-masing seluas sekitar 349,08 km². Garis pembanding ini dibuat khusus untuk kuis. Perhitungan memakai irisan poligon kelas tinggi dari API peta dengan setiap bagian dan mengukur luas dalam proyeksi setara luas EPSG 6933.

Dari sekitar 271,13 km² zona merah, 95,37 km² berada di barat dan 175,76 km² di timur. Jadi 64,8% dari **seluruh zona merah** berada di timur. Narator menyebutnya “hampir dua pertiga”. Nilai 38,8% dalam presentasi lengkap memakai **seluruh luas Kota Padang** sebagai penyebut. Angka dalam video menjelaskan sebaran kelas bahaya dan tidak menunjukkan kapan akan terjadi longsor.

Tautan hanya muncul jika kode wilayah, jenis bahaya, luas wilayah dan luas kelas tinggi masih cocok dengan contoh. Bila sumber atau geometri berganti tanpa perubahan luas, penanggung jawab data perlu meninjau kembali video karena pemeriksaan itu tidak membandingkan geometri.

## 4. DAS Kuranji dan analisis multiparameter

### 4.1 Batas resmi DAS Kuranji ada dan terbuka dibaca

Ini berubah dari catatan 13 Desember, yang belum menemukannya.

- **Dasar hukum.** Keputusan Menteri Kehutanan Nomor 150 Tahun 2025 tentang Penetapan Batas Daerah Aliran Sungai. Keputusan ini disebut sebagai dasar dalam keterangan lapisan petanya sendiri, dan berkasnya ada di JDIH Kementerian Kehutanan (keduanya diperiksa langsung). Menurut pembacaan agen riset atas berkas itu, keputusan bertanggal 27 Maret 2025, mencabut SK.304/MENLHK/PDASHL/DAS.0/7/2018, dan menetapkan peta hasil pemutakhiran 2024.
- **Layanan peta.** `geoportal.planologi.kehutanan.go.id`, layanan `Peta_Interaktif_2026/DAS_AR_50K`, lapisan 0 bernama `DAS_AR_50K_03_2025`, skala 1:50.000. Diperiksa langsung pada 14 Desember 2026 tanpa login, tanpa mengambil geometrinya: di titik 100,42° BT, 0,905° LS layanan itu menjawab kode DAS `0410027`, nama "Kuranji", luas 21.331,34 ha (213,3 km²), BPDAS Agam Kuantan, acuan WGS 1984.
- **Pemilik data.** Direktorat Perencanaan dan Evaluasi Pengelolaan DAS, Ditjen PDASRH, Kementerian Kehutanan.
- **Syarat pakai.** Tidak ada lisensi terbuka yang ditemukan. Menurut Permenhut 2/2026 (dibaca agen riset), pengguna umum mendapat layanan peta web atau JPEG/PDF, perguruan tinggi dapat memperoleh format GIS, dan pengguna wajib mencantumkan sumber serta melaporkan pemakaian dalam enam bulan.
- **Pembanding.** Luas DAS Kuranji di publikasi: 202,7 km², 205,6 km², 208,3 km², 224,7 km². Angka resmi 213,3 km² berada di tengah rentang itu.

Geometrinya secara teknis bisa dibaca dari layanan itu, tetapi jalur yang disebut aturannya untuk data format GIS adalah permohonan perguruan tinggi. Karena itu geometri **belum diambil**; itu keputusan pemilik proyek. Mesin potong SIGAP tidak bergantung pada jenis poligon, jadi begitu batasnya boleh dipakai, luas kelas, catatan longsor, dan bidang terluas untuk DAS Kuranji bisa dihitung dengan cara yang sama, dengan label "Batas DAS Kuranji, Kementerian Kehutanan, pemutakhiran Maret 2025 (Kepmenhut 150/2025), skala 1:50.000".

Lima cara memperoleh batas itu (permohonan ke pemilik data, lewat BPDAS, layanan peta sebagai tampilan saja, HydroBASINS, dan menurunkannya sendiri dari DEM), masing-masing dengan sumber, lisensi, metode, dan keterbatasannya, beserta draf surat permohonan, ada di [draf-permohonan-data-das-kuranji.md](draf-permohonan-data-das-kuranji.md). Draf itu belum dikirim kepada siapa pun. Poligon perkiraan tidak dibuat, dan batas Kota Padang tidak dipakai sebagai pengganti batas DAS.

### 4.2 Bobot lima parameter: tabel dosen tidak cocok dengan versi mana pun yang terbuka

| Rujukan | Hujan | Batuan | Tanah | Lereng | Lahan | Lainnya |
|---|---:|---:|---:|---:|---:|---|
| Tabel pada gambar dosen (transkripsi) | 20 | 20 | 15 | 30 | 15 | |
| "Puslittanak 2004" menurut Rahmad dkk. 2018 dan Muhardi & Perdhana 2024 | 30 | 20 | 10 | 20 | 20 | |
| "Puslittanak 2004" menurut Rinaldo dkk. 2022 | 20 | 20 | 10 | 30 | 20 | |
| "DVMBG 2004" menurut Rahman dkk. | 30 | 20 | 20 | 15 | 15 | |
| Permen PU 22/PRT/M/2007, aspek fisik alami | 15 | 20 | 15 | 30 | 10 (vegetasi) | tata air lereng 7, kegempaan 3 |

- Dokumen asli Puslittanak (2004), laporan pengkajian potensi bencana di Satuan Wilayah Sungai Citarum-Ciliwung, tidak tersedia daring. Publikasi yang mengutipnya memberi bobot yang berbeda-beda.
- Skor kelas pada gambar dosen untuk lereng, hujan, batuan, dan lahan sama dengan tabel Rahmad dkk. (2018). Tabel tanahnya berbeda.
- Permen PU 22/2007 adalah satu-satunya rujukan resmi berbobot yang terbuka. Bobotnya berlaku per tipologi zona (A di atas 40%, B 21–40%, C 0–20%) dengan kelas akhir 1,00–1,69 rendah, 1,70–2,39 sedang, 2,40–3,00 tinggi.
- Studi yang paling dekat dengan infografis rujukan: Andriani dkk. (2023), E3S Web of Conferences 464, 02010, tentang potensi longsor DAS Kuranji. Metode dan bobotnya belum bisa dibaca (penerbit menolak pengambilan otomatis).

Kesimpulannya tidak berubah dari tahap 1, tetapi kini lebih tajam: memakai bobot 20/20/15/30/15 berarti memakai angka yang sumbernya belum teridentifikasi. Sebuah indeks eksperimental hanya layak dibangun bila menyebut versi bobot yang dipakai dan sumbernya.

### 4.3 Data terbuka per parameter

| Parameter | Sumber yang bisa diakses tanpa login | Resolusi | Lisensi | Catatan |
|---|---|---|---|---|
| Lereng | Copernicus DEM GLO-30 (AWS), atau Terrain Tiles yang sudah dipakai tampilan 3D | 30 m | bebas pakai dengan baris kredit tetap | DEMNAS butuh akun |
| Hujan tahunan | CHIRPS v2.0 (domain publik) atau v3 (CC BY 4.0), 1981 dan seterusnya | 0,05° | terbuka | hanya ±12 sel untuk DAS Kuranji; Satu Peta punya lapisan hujan berkelas 500 mm |
| Tutupan lahan | ESA WorldCover 2021 (AWS) | 10 m | CC BY 4.0 | tutupan, bukan penggunaan lahan; Satu Peta punya kelas RBI 1:50.000 |
| Geologi | Satu Peta, lapisan geologi 1:100.000 (2018) | 1:100.000 | akses masyarakat | tujuh satuan di kotak Kuranji; GLiM terlalu kasar |
| Jenis tanah | SoilGrids 250 m (kelas WRB) | 250 m | CC BY 4.0 | **tidak ditemukan padanan resmi** dari kelas WRB ke nama tanah Indonesia di tabel skor |

Parameter tanah adalah penghalang yang sesungguhnya: tanpa tabel padanan yang terdokumentasi, skor tanah tidak bisa diisi tanpa menebak.

### 4.4 Eksplorasi: kelas bahaya terhadap ketinggian dan lereng

Ini bagian multiparameter yang bisa dikerjakan tanpa bobot apa pun, dengan data terbuka yang sudah dipakai aplikasi. Hitungan di bawah **eksploratif**: dibuat dengan skrip di luar repositori pada zoom 12, sebelum menjadi fitur. Fiturnya (bagian 2.6) memakai zoom 10 untuk semua wilayah dan sudah diuji otomatis; tabel ini dipertahankan karena menunjukkan seberapa besar pengaruh resolusi.

Cara: pusat tiap sel raster kelas longsor (0,005°) di dalam Kota Padang dibaca dari basis data (2.268 sel; jumlah sel tiap kelas dikalikan luas sel cocok dengan luas dari API dalam 1%). Elevasi dari Terrain Tiles (Mapzen/AWS, di Indonesia bersumber SRTM ±30 m) pada zoom 12, piksel 38,2 m. Lereng dihitung dengan metode Horn pada grid itu. Tiap sel mendapat rata-rata elevasi dan lereng dari ±212 piksel di dalam tapaknya; tiap kelas diringkas dengan median dan kuartil.

| Kelas longsor InaRISK | Sel | Elevasi: Q1 / median / Q3 (m) | Lereng: Q1 / median / Q3 (°) | Sel berlereng rata-rata ≥ 15° |
|---|---:|---|---|---:|
| Tinggi | 883 | 293 / 577 / 939 | 18,3 / 22,3 / 25,8 | 88,1% |
| Sedang | 271 | 163 / 313 / 714 | 12,8 / 16,1 / 19,7 | 60,5% |
| Rendah | 457 | 416 / 820 / 1.152 | 14,8 / 19,1 / 23,1 | 73,5% |
| Tanpa kelas | 657 | 6 / 13 / 46 | 2,2 / 2,7 / 3,4 | 0,6% |
| Seluruh kota | 2.268 | 50 / 343 / 837 | 4,2 / 16,9 / 22,7 | |

Yang terbaca, sebagai deskripsi:

- Bagian **tanpa kelas** adalah dataran pantai: median 13 m di atas laut dan hampir datar.
- Kelas **tinggi** berada di medan curam: hampir sembilan dari sepuluh selnya berlereng rata-rata 15° atau lebih.
- Kelas **rendah** justru berada paling tinggi (median 820 m) dan hampir securam kelas tinggi. Jadi pada data ini urutan kelas tidak searah dengan lereng saja. Sebabnya tidak bisa ditentukan dari data ini.

Keterbatasannya:

- **Lereng bergantung pada resolusi.** Hitungan yang sama pada zoom 10 (piksel 153 m) memberi median lereng kelas tinggi 17,7°, bukan 22,3°. Angka lereng hanya boleh dibandingkan pada resolusi yang sama.
- SRTM adalah model permukaan: bangunan dan tajuk pohon ikut terukur, sehingga dataran kota tampak sedikit bergelombang (median 2,7°).
- Ini satu kota. Tidak ada kesimpulan sebab-akibat yang ditarik.

Sebagai fitur (bagian 2.6) angka ini sudah masuk panel dan adegan "Bentuk medan". Untuk DAS Kuranji hitungan yang sama akan memberi halaman lereng dari seri infografis rujukan, tanpa bobot, begitu batasnya boleh dipakai.

## 5. Infografis: format lain dan seri

Dialog Infografis menyediakan satu lembar A4, seri A4, dan poster PNG. Untuk tanah longsor di wilayah yang punya berkas faktor, dialog juga menawarkan seri faktor. Satu lembar A4 tetap menjadi pilihan awal.

| Usulan | Bisa dengan yang ada? | Catatan |
|---|---|---|
| Potret 4:5 (1.080 × 1.350 px) untuk media sosial | **Sudah dibangun** (bagian 2.16) | Digambar di kanvas setelah font siap. Pratinjau dan unduhan memakai berkas PNG yang sama |
| Salindia 16:9 | Ya | Untuk presentasi: satu angka, satu peta |
| Seri beberapa halaman dari data yang ada | **Sudah dibangun** (bagian 2.9, ditata ulang di 2.11.2) | Tiga sampai enam halaman, bergantung data: temuan, peta kelas, dan yang terbaca dari data; bidang terluas; kelas terhadap medan; catatan longsor terhadap kelas; indikasi tiga hari dan cara hitungnya; metode, batas tafsir, sumber yang dipakai, dan yang tidak dimuat |
| Halaman medan (lereng dan ketinggian per kelas) | **Sudah dibangun**, sebagai halaman seri | |
| Seri sepuluh halaman dengan lima parameter | **Sudah dibangun tanpa indeks berbobot** (15 Desember, [faktor-kerawanan-longsor.md](faktor-kerawanan-longsor.md)) | Sampai sepuluh halaman: alur pengolahan, tabel skor rujukan, satu peta per parameter, tabulasi silang dengan kelas InaRISK, dan penutup. Halaman hanya dibuat bila datanya ada. Skor dan bobot tidak dijumlahkan menjadi indeks (4.2) |
| Ekspor CSV catatan longsor | Ya | Kelas, tahun, dan sumber tiap catatan |

Seri memuat metode dan sumber secara terperinci. Poster merangkum sebaran kelas satu wilayah dalam satu gambar.

## 6. Penilaian kritis

**Akademis.**

- Kalimat temuan otomatis (2.11.3) adalah deskripsi berbasis aturan, bukan analisis baru: ia mengulang angka yang sudah ada dengan kata yang dipilih oleh ambang kata. Risikonya ada pada kata, bukan pada angka. Contohnya nyata: kalimat medan dulu menulis "tidak membedakan kedua kelas" dari rentang kuartil yang bertumpang, dan "lebih curam" dari selisih nilai tengah berapa pun, bukan dari uji statistik. Kalimat-kalimat itu dihapus di 2.14; yang tersisa menyebut angkanya saja. Ambang kata (50%, 25%, 1%, 7 hari, 10 catatan) adalah pilihan penyajian.
- Yang kuat: luas kelas dipotong di batas dengan uji berjawaban pasti; perbandingan catatan dengan luas kelas memakai selang kepercayaan; hasil uji pemicu dikutip dengan n, periode, dan selang; bagian yang tidak ada datanya ditulis tidak ada.
- Yang lemah: seluruh analisis kelas bersandar pada satu produk (InaRISK) yang metodenya tidak dibuka di sini, pada resolusi ±550 m. Inventaris longsor condong ke daerah berpenduduk. Kota Padang hanya punya 3 catatan.
- Yang baru di tahap ini dan perlu dijaga: "bidang terluas" adalah sifat raster, bukan sifat lapangan; frekuensi alami adalah pembulatan.
- Kelas terhadap medan (2.6) adalah statistik deskriptif. Ia tidak menguji peta kelas dan tidak menerangkan sebab. Lerengnya dihitung pada piksel ±153 m: pada zoom 12 nilai tengah lereng kelas tinggi Kota Padang 22,3°, pada zoom 10 menjadi 17,7°. Angkanya hanya untuk membandingkan kelas dan wilayah pada resolusi yang sama, dan panel menuliskannya begitu. Batas 30 sel untuk meringkas satu kelas adalah pilihan penyajian, bukan uji statistik.

**UI/UX.**

- Perbaikan HP sudah terukur, tetapi hanya di tiruan layar. Jangkauan ibu jari, tinggi bilah alamat browser, dan area aman iPhone baru terlihat di perangkat sungguhan.
- Kartu cerita di desktop 440 px. Di proyektor beresolusi rendah teks 17 px mungkin masih kecil; layar penuh (F) membantu.
- Halaman seri infografis ditata untuk dicetak A4. Sejak putaran tinjauan huruf isinya 11,5 px pada lembar 794 px (±8,6 pt di kertas) dan 10,5 px bila halamannya dirapatkan: terbaca di kertas, kecil di pratinjau HP. Halaman medan dan indikasi kini terisi; sisa ruangnya ada di bagian 2.11.2. Lembar satu halaman tetap 10,5 px karena harus memuat semuanya di satu lembar.
- "Yang terbaca dari data" menambah panjang bagian atas panel (lima kelompok, sampai sebelas kalimat). Itu pilihan penyajian yang belum dikomentari pemilik proyek: temuan diletakkan sebelum tabel karena itulah yang paling ingin diketahui pembaca, dengan akibat tabel sebaran kelas bergeser ke bawah.
- Tata letak desktop membuat wilayah lebar tampil satu langkah zoom lebih kecil saat legenda terbuka (keputusan tahap 1 yang belum dikomentari pemilik proyek). Selama cerita hal ini tidak berlaku karena legenda dilipat.

**Performa.**

- Server produksi hanya punya RAM 1 GB. Hitungan berat sudah berurutan di koneksi tersendiri; dua hitungan berat sesudah penguatan tidak memicu jeda 502.
- Bundel utama web 470 kB (157 kB terkompresi); bagian analisis wilayah 76 kB (24 kB terkompresi) dan infografis 40 kB (13 kB), keduanya dimuat hanya saat dibuka. Medan 3D (±306 kB terkompresi) juga tetap dimuat hanya saat dibuka.
- Lapisan hujan satelit kini meminta 61 permintaan pada tampilan nasional, dari 229 (bagian 2.11.4).
- Bagian medan menambah satu ketergantungan pada sumber luar saat diminta pertama kali (2.6). Ia dimuat terpisah, jadi panel lain tidak menunggunya.
- Belum diukur: waktu muat di HP kelas menengah dengan jaringan seluler, dan bagian medan di server produksi (rencananya di bagian 2.12).

**GIS.**

- Luas dihitung geodesik; peta digambar dari poligon yang sama dengan angkanya.
- Kontiguitas memakai sisi sel (bukan sudut), dan itu ditulis.
- Lereng dari DEM bergantung resolusi (4.4). Fiturnya memakai satu zoom untuk semua wilayah dan menulis ukuran pikselnya di samping angka.
- SRTM adalah model permukaan dari tahun 2000: tajuk pohon dan bangunan ikut terukur, dan perubahan medan sesudahnya tidak ada di dalamnya.
- Wilayah besar diringkas dari contoh sistematis, bukan seluruh sel; langkah contohnya ditulis. Selang ketidakpastian contoh itu tidak dihitung.
- Pandangan pembuka memakai garis besar provinsi yang disederhanakan ±2 km: cukup untuk konteks, bukan untuk diukur.

**Kesiapan demo.**

- Siap: analisis, cerita, medan 3D, infografis A4, di Chrome dan Edge desktop.
- Risiko saat demo: suara (coba pemutar dan periksa keluaran audio sebelum presentasi), jaringan (ubin peta dasar dan elevasi datang dari luar; bagian medan menulis "belum tersedia" bila elevasinya gagal diambil), dan wilayah sangat besar (Merauke ±7 detik pada permintaan pertama di produksi, ditambah bagian medannya).
- Saran: buka wilayah contoh sekali sebelum presentasi supaya jawabannya sudah tersimpan, dan pakai layar penuh.

## 7. Peta jalan

| Tahap | Isi | Prasyarat |
|---|---|---|
| 2 | Tata letak HP, cerita, bidang terluas dan gerak kamera tersedia. Mode presentasi dijelaskan di bagian 2.16 | Uji di HP sungguhan |
| 3a | Ketinggian dan lereng tiap kelas tersedia di panel dan di adegan “Bentuk medan” (bagian 2.6), kamera 3D di bagian 2.7 | Ukur ulang waktu dan memori di produksi setelah perubahan antrean pada bagian 2.16 |
| 3b | Infografis berseri tiga sampai enam halaman (bagian 2.9) dan poster PNG (bagian 2.16) | Ekspor CSV catatan longsor masih berupa usulan |
| Putaran tinjauan | Pembaruan seri, sumber, temuan otomatis dan hujan satelit (bagian 2.11) | Hasil pemeriksaan produksi tercatat di bagian 2.14.6 dan 2.14.7 |
| 3c | Pengaturan tempo dan takarir SRT tersedia. Uji dengar dijelaskan di bagian 3.1 | Mutu pelafalan dan pilihan sumber suara untuk publik masih perlu dinilai |
| 4a | Analisis per DAS dengan batas resmi, dimulai dari DAS Kuranji | Keputusan cara memperoleh geometri (4.1); drafnya sudah ada, belum dikirim |
| 4b | Indeks kerawanan eksperimental | Sumber bobot yang bisa dibaca dan padanan jenis tanah (4.2, 4.3); tanpa itu tidak dibangun |
| 5 | Uji di HP sungguhan, Firefox, Safari, pembaca layar; uji pemakaian (SUS) | Milik pemilik proyek |

Usulan lain yang punya dasar dan muat di infrastruktur sekarang:

- **Tautan per adegan.** `/?analisis=13.71&cerita=3` membuka cerita di adegan tertentu, supaya satu temuan bisa dibagikan.
- **Jejak indikasi sebagai adegan.** Tiga puluh hari level harian sudah ada di panel; di cerita ia bisa diputar sebagai garis waktu.
- **Pembanding yang dipilih data.** Menawarkan wilayah pembanding yang mirip luasnya atau satu provinsi, alih-alih daftar 514 nama.

## 8. Sumber

Bertanda (L) dibuka langsung oleh penulis dokumen ini pada 14 Desember 2026. Sisanya dibuka oleh dua agen riset pada hari yang sama dan perlu dibaca ulang sebelum angkanya dipakai sebagai parameter hitung.

Batas DAS dan dasar hukum

- (L) Layanan batas DAS Kementerian Kehutanan, lapisan `DAS_AR_50K_03_2025`: <https://geoportal.planologi.kehutanan.go.id/server/rest/services/Peta_Interaktif_2026/DAS_AR_50K/MapServer/0>
- Keputusan Menteri Kehutanan 150/2025 (keberadaan berkas diperiksa langsung; isinya dibaca agen riset): <https://jdih.kehutanan.go.id/new2/uploads/files/SK%20MENHUT_150_2025.pdf>
- Permenhut 2/2026 (layanan data dan kewajiban pengguna): <https://www.peraturan.go.id/files/permenhut-no-2-tahun-2026.pdf>
- HydroBASINS (pembanding ilmiah; daerah aliran pesisir digabung sampai 500 km²): <https://www.hydrosheds.org/products/hydrobasins>
- Luas DAS Kuranji di publikasi: Utama 2022 <https://jurnal.umsb.ac.id/index.php/RANGTEKNIKJOURNAL/article/download/2844/2363>; Andriani dkk. 2022 <https://www.envirobiotechjournals.com/EEC/v28febsuppli2022/EEC-16.pdf>; Hidayatullah dkk. 2023 <https://cived.ppj.unp.ac.id/index.php/CIVED/article/download/368/50/6414>; Putra dkk. 2021 <http://eprints.umsb.ac.id/1420/>

Bobot dan skor

- Rahmad, Suib & Nurman 2018, Majalah Geografi Indonesia 32(1): <https://journal.ugm.ac.id/mgi/article/download/31882/20689>
- Rinaldo dkk. 2022, Jurnal Geomatika dan Ilmu Alam 1(2): <https://jgia.itp.ac.id/index.php/jgia/article/download/18/18/41>
- Rahman, Suharnoto & Putra, J-Sil 5(2): <https://journal.ipb.ac.id/jsil/article/download/29643/21325>
- Permen PU 22/PRT/M/2007 (salinan yang dihos sebuah badan daerah): <https://bpbd.sukabumikota.go.id/wp-content/uploads/2021/10/PERATURAN-MENTERI-PEKERJAAN-UMUM-NOMOR-22-TAHUN-2007.pdf>
- Andriani dkk. 2023, E3S Web of Conferences 464, 02010 (hanya metadata): <https://api.crossref.org/works/10.1051/e3sconf/202346402010>

Data per parameter

- Copernicus DEM GLO-30: <https://registry.opendata.aws/copernicus-dem/>
- Terrain Tiles: <https://registry.opendata.aws/terrain-tiles/>
- (L) Ubin elevasi Terrain Tiles yang dipakai fitur medan, mis. <https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10/797/514.png>: empat ubin diunduh dan diurai (bagian 2.8)
- CHIRPS: <https://www.chc.ucsb.edu/data/chirps>
- ESA WorldCover: <https://registry.opendata.aws/esa-worldcover-vito/>
- Satu Peta, layanan publik sumber daya alam dan lingkungan: <https://kspservices.big.go.id/satupeta/rest/services/PUBLIK/SUMBER_DAYA_ALAM_DAN_LINGKUNGAN/MapServer?f=json>
- SoilGrids: <https://www.isric.org/explore/soilgrids>

Lapisan sumber luar (bagian 2.11.4)

- (L) Server peta BNPB, diukur 14 Desember 2026 dengan `curl`: keterangan layanan `inarisk/INDEKS_BAHAYA_CUACAEKSTRIM/ImageServer`, `thematic/Peta_ZKGT_ESDM/MapServer`, dan `inarisk/INDEKS_BAHAYA_BANJIR/ImageServer` di <https://gis.bnpb.go.id/server/rest/services/> dijawab dalam 0,14 sampai 0,42 detik; gambar dari dua layanan pertama tidak dijawab dalam 60 detik
- (L) Ikon peringatan GDACS, mis. <https://www.gdacs.org/images/gdacs_icons/maps/Green/FL.png>: dijawab sekali sebagai halaman HTML 244 byte dan sekali sebagai gambar pada hari yang sama

Suara narasi

- (L) Perintah Piper (pasang, unduh suara, satu berkas WAV per baris): <https://raw.githubusercontent.com/OHF-Voice/piper1-gpl/main/docs/CLI.md>
- Suara Piper bahasa Indonesia: <https://huggingface.co/rhasspy/piper-voices/tree/main/id/id_ID/news_tts/medium>
- Lisensi mesin dan suara Piper: <https://raw.githubusercontent.com/OHF-Voice/piper1-gpl/main/docs/LICENSING.md>
- Data latih INDspeech_NEWS_TTS (CC BY-NC-SA 4.0): <https://github.com/s-sakti/data_indsp_news_tts>
- MMS-TTS Indonesia (CC BY-NC 4.0): <https://huggingface.co/facebook/mms-tts-ind>
- Catatan suara per platform dan batas ±14 detik pada suara daring Chrome: <https://github.com/readium/speech>
- Suara "Online" Edge mengirim teks ke Microsoft: <https://learn.microsoft.com/en-us/legal/microsoft-edge/privacy>
- Suara Windows bahasa Indonesia ("Andika", lewat "Add voices"): <https://support.microsoft.com/en-us/windows/appendix-a-supported-languages-and-voices-4486e345-7730-53da-fcfe-55cc64300f01>
- Harga suara awan: <https://cloud.google.com/text-to-speech/pricing>

Animasi zoom Leaflet yang mengabaikan perpindahan berikutnya dibaca dari kode Leaflet 1.9.4 yang terpasang: `_tryAnimatedZoom` langsung kembali bila `_animatingZoom` masih benar, dan `Renderer._update` tidak berjalan selama animasi itu.
