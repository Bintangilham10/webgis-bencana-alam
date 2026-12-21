<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
  <img src="docs/images/logo-light.svg" width="80" height="80" alt="Logo SIGAP Bencana: huruf S dari tiga garis kontur di sekitar titik puncak amber">
</picture>

# SIGAP Bencana

*English version: [README.md](README.md)*

Sistem web pemetaan **peringatan dini dan mitigasi bencana alam Indonesia** berbasis data spasial terbuka.
Tugas Besar mata kuliah Teknologi Pemetaan Berbasis Web (ACK4LBB3), Telkom University.

**Situs: [sigap-bencana.malaysiawest.cloudapp.azure.com](https://sigap-bencana.malaysiawest.cloudapp.azure.com)**

> **Bukan sumber peringatan resmi.** Untuk keputusan keselamatan, ikuti BMKG, PVMBG/MAGMA, dan BNPB/BPBD setempat.

## Fitur saat ini

- **Antarmuka gelap kaca + mode terang:**
  - peta memenuhi layar;
  - pencarian, panel bertab (Ikhtisar, Lapisan, Info), bilah alat, dan legenda melayang sebagai panel kaca buram;
  - warna polos tanpa gradien: panel abu netral, satu aksen biru untuk tombol utama dan pilihan aktif, sedangkan warna mencolok hanya dipakai untuk data bahaya;
  - tombol matahari/bulan mengganti tema antarmuka (tersimpan di browser); peta dasar tidak ikut berganti;
  - di HP panel menjadi lembar bawah (*bottom sheet*) yang bisa digeser;
  - tab Info memuat nomor darurat (112, 117, 115, 119, 113, 110).
  
  Tanpa framework CSS; font Plus Jakarta Sans dimuat mandiri (±27 KB). Efek kaca otomatis diganti panel pekat bila sistem meminta transparansi dikurangi.
- **Halaman depan:** tur produk sebelum peta dibuka. Isinya:
  - tangkapan layar aplikasi asli dalam mockup tablet, laptop, dan HP (`web/public/images/landing/`, versi gelap dan terang mengikuti tema); tablet di hero tegak mengikuti gulir;
  - empat angka langsung dari data yang sama dengan Ikhtisar;
  - tur fitur: mockup laptop menempel di layar dan tangkapannya bergeser ke fitur yang sedang dibaca (Ikhtisar, indikasi 3 hari, peringatan hujan BMKG, cek risiko);
  - bagian Di HP, Cara kerja, dan Sumber data;
  - pencarian yang langsung diteruskan ke cek risiko, tombol "Pakai lokasi saya", dan "Buka peta" yang membuka aplikasi lewat lingkaran yang membesar.

  Gerak berhenti total bila sistem meminta gerakan dikurangi.
- **Animasi:**
  - layar pembuka dengan logo tergambar dan gelombang seismik;
  - penanda tab meluncur; isi panel dan detail cek risiko bergeser masuk;
  - angka statistik menghitung naik; daftar muncul berurutan; batang bahaya/hujan terisi bertahap;
  - gempa < 24 jam memancarkan gelombang (gempa terbaru bergelombang merah); gunung api yang sedang erupsi mengepulkan abu dan percikan lava, Siaga/Awas bercincin;
  - garis jarak tergambar pelan; peta "terbang" ke lokasi; tombol memantul saat ditekan;
  - klik gempa atau gunung api (di peta maupun di daftar) menerbangkan peta mendekat ke titik itu (zoom 10 untuk gempa, 12 untuk gunung api) di area yang tidak tertutup panel, lalu popup terbuka dan titiknya disorot cincin biru.
  
  Semua animasi mati otomatis bila pengguna mengaktifkan "kurangi gerakan".
- **Peta dasar:** kanvas abu-abu terang dan gelap (Esri), kemanusiaan (HOT), OpenStreetMap, relief (OpenTopoMap), dan citra satelit (Esri), dipilih lewat menu bergambar. Peta dasar awal menyesuaikan tema saat halaman dibuka. Warna garis sesar, lempeng, batas wilayah, dan tepi simbol mengikuti terang-gelapnya peta dasar supaya tetap kontras.
- **Elemen kartografi:** legenda dinamis yang bisa dilipat, skala batang, arah utara, angka skala 1:n beserta klasifikasinya, dan koordinat kursor dalam WGS84, UTM, dan EPSG:3857.
- **Gempa BMKG:** disinkronkan tiap 60 detik. Feed publik BMKG hanya memuat gempa M ≥ 5 dan gempa dirasakan, jadi gempa kecil yang tidak dirasakan tidak tampil dan tidak ikut dihitung. Simbolnya cakram berlapis seukuran magnitudo, berwarna kelas kedalaman, dan makin pudar seiring umur (sampai 7 hari). Popup memuat penanda potensi tsunami, tautan shakemap, dan magnitudo USGS bila gempanya juga tercatat USGS.
- **Gempa USGS sebagai pembanding** (mati bawaan): katalog U.S. Geological Survey untuk kawasan yang sama, disinkronkan tiap menit. USGS mencatat gempa tidak dirasakan mulai ±M4 yang tidak ada di feed publik BMKG; sebaliknya gempa kecil yang dirasakan hanya ada di BMKG. Simbolnya cincin kosong seukuran magnitudo. Gempa yang tercatat di kedua katalog (waktu berselisih ≤ 60 detik dan pusatnya ≤ 100 km) tampak sebagai cakram BMKG bercincin, dan popup masing-masing menyebut pasangannya. Gempa USGS tidak ikut dihitung di Ikhtisar maupun cek risiko.
  - Untuk gempa yang cukup besar (±120 gempa per tahun di kawasan Indonesia), popup juga memuat **perkiraan dampak PAGER**: level hijau, kuning, oranye, atau merah untuk korban jiwa dan kerugian ekonomi, beserta ringkasan PDF dari USGS. Level ini juga tampil di popup gempa BMKG yang punya pasangan USGS.
  - Untuk ±55 gempa per tahun, popup memuat **perkiraan longsor dan likuefaksi akibat gempa** (USGS Ground Failure): level, luas area terdampak (km²), dan penduduk terpapar. Tombol "Peta longsor" atau "Peta likuefaksi" menggambar perkiraan proporsi area terdampak di peta, dengan warna legenda resmi USGS.
  - Kedua produk ini terbit ±20–60 menit setelah gempa. Server mengambil detailnya hanya bila gempa direvisi USGS, paling sering tiap 10 menit per gempa.
  - USGS sering baru menerbitkan atau merevisi gempa kawasan ini lebih dari sehari kemudian: 72 dari 106 gempanya pada 13 Okt–9 Nov 2026 terakhir diperbarui lebih dari 24 jam setelah kejadian. Feed harian tidak lagi memuat gempa seperti itu, jadi sekali tiap jam server membaca ulang seminggu terakhir dari USGS, EMSC, dan GFZ.
- **Gempa EMSC sebagai pembanding** (mati bawaan): katalog European-Mediterranean Seismological Centre untuk kawasan yang sama, disinkronkan tiap 2 menit. Di Indonesia sebagian besar gempanya berasal dari katalog lengkap BMKG (1.160 dari 1.344 gempa, 19 Sep–19 Okt 2026), termasuk gempa kecil mulai ±M1 yang tidak dimuat feed publik BMKG; sisanya dari EMSC, USGS, MetMalaysia, GFZ, dan lainnya. Simbolnya titik kecil berwarna kelas kedalaman, dan popup menyebut lembaga penentunya. Tidak ikut dihitung di Ikhtisar maupun cek risiko.
- **Gempa GFZ dengan mekanisme sumber** (mati bawaan): katalog GEOFON milik GFZ Potsdam (Jerman) untuk kawasan yang sama, disinkronkan tiap 3 menit. GFZ mengoperasikan jaringan seismograf GEOFON bersama BMKG, dengan 21 stasiun di Indonesia, dan menghitung sendiri magnitudo momen serta mekanisme sumber gempa, yang tidak dimuat feed publik BMKG. Gempa yang sudah bermekanisme (±Mw 5 ke atas, beberapa jam setelah gempa) digambar sebagai bola fokus dan diberi jenis sesar naik, turun, geser, atau oblik menurut Frohlich (1992); gempa lain (mulai ±M4,3) berupa belah ketupat. Popup memuat dua bidang nodal dan berapa menit setelah gempa GFZ pertama menerbitkannya; popup gempa BMKG pasangannya ikut menampilkan Mw dan mekanisme itu. Lapisan terpisah menampilkan **22 stasiun seismograf jaringan internasional di Indonesia** (21 GEOFON, 1 Global Seismographic Network).
- **Peringatan GDACS** (mati bawaan): peringatan bencana Global Disaster Alert and Coordination System (Komisi Eropa JRC dan PBB OCHA) untuk Indonesia, yaitu banjir, gempa, gunung api, siklon tropis, kekeringan, dan kebakaran hutan. Ditampilkan level Oranye dan Merah 12 bulan terakhir serta Hijau 7 hari terakhir (gempa Hijau tidak, karena sudah ada di lapisan gempa), dengan ikon peta resmi GDACS berwarna sesuai levelnya. Kejadian lintas negara yang titik GDACS-nya di luar kawasan Indonesia tidak ditampilkan. Level GDACS adalah perkiraan dampak kemanusiaan, bukan level peringatan nasional.
- **Status gunung api:** 69 gunung api dari MAGMA/PVMBG, disinkronkan tiap 30 menit. Simbolnya kerucut berfaset berwarna level PVMBG (gaya terinspirasi ikon peta MAGMA, digambar sendiri); Siaga/Awas lebih besar. Status sedang erupsi dan VONA (peringatan abu vulkanik untuk penerbangan) ikut diambil dari MAGMA.
- **Filter penanda:** tombol corong di bilah alat kanan menyalakan atau mematikan penanda gempa dan gunung api, serta menyaring gempa menurut kedalaman, magnitudo minimum, dan waktu (24 jam, 3 hari, 7 hari), dan gunung api menurut tingkat aktivitas. Menu menunjukkan jumlah titik yang tampil; titik biru di tombol menandakan ada penanda yang disembunyikan. Gempa atau gunung api yang dipilih dari daftar tetap ditampilkan walau tersaring.
- **Peta rawan InaRISK BNPB:** gempa bumi, cuaca ekstrem, banjir, tanah longsor, dan gunung api, masing-masing dalam 3 kelas bahaya. Ditambah zona kerentanan gerakan tanah (ZKGT) PVMBG dengan warna kelas yang sama.
- **Indikasi SIGAP 3 hari per kab/kota:** 514 kab/kota dinilai ulang tiap 12 jam untuk hujan lebat, banjir, dan tanah longsor. Nyala bawaan di peta, dengan pilihan tampilan Tertinggi, Hujan lebat, Banjir, dan Tanah longsor. Cara kerjanya:
  - kelas bahaya banjir dan longsor InaRISK seluruh Indonesia (±550 m) dimuat ke raster PostGIS, lalu di-clip per kab/kota; luas tiap kelas per kab/kota ikut dicatat. Indeks 0–1 dibagi sepertiga dengan batas atas inklusif (rendah ≤ 1/3, sedang ≤ 2/3, tinggi > 2/3), karena indeks longsor InaRISK menyimpan zona kerentanan PVMBG tepat sebagai 1/3, 2/3, dan 1;
  - tiap kab/kota punya sampai 3 titik pantau per bahaya di sel 0,25° berkelas tertinggi, ditambah 1 titik acuan. Kelas tiap titik dicek ke nilai asli InaRISK 100 m (`getSamples`), karena ekspor 550 m dihaluskan server, dan tiap titik dipastikan berada di dalam kab/kotanya. Hasilnya, cek risiko di titik itu menunjukkan kelas yang sama;
  - hujan harian Open-Meteo 3 hari lalu dan 4 hari ke depan diambil tepat di tiap titik pantau, pada koordinat yang sama dengan cek risiko. Di Indonesia Open-Meteo memakai ECMWF IFS 9 km, jauh lebih rapat dari sel 0,25°, jadi hujan tidak dirata-rata per sel. Satu run ±3.200 panggilan (100 titik per permintaan dengan jeda), karena itu dijalankan tiap 12 jam supaya tetap di dalam kuota gratis;
  - aturan v1.1 (`recorder/src/lib/rules.json`), dihitung per hari prakiraan: hujan lebat mengikuti kategori BMKG (lebat Waspada, sangat lebat Siaga, ekstrem Awas); banjir dan longsor memakai pemicu SIGAP-L, yaitu skor dari hujan hari itu dan hujan dua hari sebelumnya (termasuk hujan yang sudah turun) yang menjadi tingkat pemicu 1–3, lalu digabung dengan kelas bahaya di titik itu (kelas bahaya banjir untuk banjir, kelas bahaya longsor untuk longsor). Level kab/kota = level tertinggi dari titik-titiknya. Peta dan API menampilkan hari terburuk dari hari ini sampai dua hari ke depan, jadi puncak yang sudah lewat tidak lagi mewarnai peta;
  - popup kab/kota memuat ketiga bahaya beserta alasan dan hari puncaknya, level CEWS BMKG sebagai pembanding, dan tombol cek risiko di titik pantau terparah. Ikhtisar menampilkan jumlah kab/kota per level dan daftar yang Waspada ke atas;
  - setiap run disimpan (`indikasi_run`, `indikasi_wilayah`, dan level per hari di `indikasi_hari`), termasuk kab/kota yang Normal, untuk uji prospektif per lead time. Aturan longsor adalah model yang dibekukan dari longsor 2017–2021 dan diuji pada longsor 2022–2025 (`research/results/rq_l23_ringkasan.md`), lalu pada prakiraan yang terekam Oktober–November 2026 dengan 101 longsor yang diberitakan (`research/results/rq_l4_ringkasan.md`; AUC pemicu 0,72 terhadap hari lain di kab/kota yang sama, dan level v1.0 membedakan lebih baik daripada v0.2): tingkat pemicu 1 ke atas muncul pada kira-kira 10% hari biasa di lokasi yang pernah longsor. Karena skornya menjumlahkan logaritma, hujan ekstrem sesudah dua hari yang benar-benar kering bisa tetap di bawah ambang pemicu; hari seperti itu tetap muncul sebagai indikasi hujan lebat. Aturan ini memberi indikasi pada jauh lebih banyak kab/kota daripada aturan sebelumnya: dihitung ulang pada 113 siklus prakiraan yang diarsipkan (1 Okt–26 Nov 2026), indikasi longsor Waspada ke atas muncul di jendela 3 hari pada rata-rata 23% kab/kota (4% dengan v0.2), Siaga ke atas 8%, dan Awas 1%; pada hari terbasah 56%. Itu harga untuk menangkap 22% hari longsor, bukan 3%. Sejak v1.1 (7 Des 2026) aturan banjir memakai pemicu yang sama dengan kelas bahaya banjir, menggantikan kategori hujan harian. Pemicu itu dibekukan dari kejadian longsor; untuk banjir ia tidak dikalibrasi, hanya diperiksa pada 111 banjir yang diberitakan Oktober–November 2026 dengan prakiraan yang terekam (`research/results/rq_f_ringkasan.md`): AUC pemicu 0,67 terhadap hari lain di kab/kota yang sama, dan level aturan baru membedakan lebih baik daripada level aturan lama (selisih 0,074 [0,015; 0,130]). Aturan banjir baru juga jauh lebih sering menyala: pada 121 siklus yang diarsipkan Oktober–November 2026, indikasi banjir Waspada ke atas muncul di jendela 3 hari pada rata-rata 20% kab/kota (1% dengan aturan lama), Siaga ke atas 5%, dan Awas 0,5%; pada hari terbasah 52%. Hujan ekstrem sehari sesudah dua hari kering tidak lagi memberi indikasi banjir (150 mm sesudah 0 mm tetap Normal; aturan lama memberi Awas di zona banjir tinggi), tetapi tetap muncul sebagai indikasi hujan lebat. Aturan hujan lebat masih aturan awal yang belum dikalibrasi: dibandingkan dengan hujan penakar di 56 stasiun BMKG pada 10–30 November 2026, indikasinya hanya mendahului 1 dari 46 hari hujan lebat terukur, dan prakiraan hujannya belum terbukti membedakan hari hujan lebat di stasiun (`research/results/rq_h_ringkasan.md`). Semuanya diberi label indikasi sistem, bukan peringatan resmi.
- **Hujan dan longsor:**
  - peringatan dini curah hujan tinggi BMKG (CEWS) dasarian berjalan, digambar di batas kab/kota (Waspada, Siaga, Awas) dan didaftar di Ikhtisar; klik untuk menuju wilayahnya. Bila BMKG menolak permintaan server, produk yang sama dibaca dari arsip perekam di GitHub (direkam tiap beberapa jam) dan jawaban API menandainya (`source: "arsip"`). Sejak 7 Desember 2026 situs CEWS menolak server dan perekam dengan HTTP 403 (pada 13 Desember jawabannya kepada program apa pun berupa halaman pemeriksaan anti-bot), jadi dasarian yang tidak ada di arsip dilaporkan sebagai tidak tersedia: API menjawab 502 dengan `reason: "sumber_menolak"` dan aplikasi menulis "tidak tersedia" di tempat peringatannya, tanpa status galat. Pemeriksaan itu tidak diakali;
  - peringatan dini cuaca BMKG (CAP 1.2, *nowcast*), disinkronkan tiap 5 menit: poligon kecamatan berarsir yang menurut BMKG akan dilanda hujan lebat dan petir dalam ±2 jam, dipetakan ke kab/kota dan didaftar di Ikhtisar. BMKG menerbitkan ulang berkas peringatan yang sama dengan identifier baru, jadi SIGAP memakai URL berkas sebagai kunci; hasilnya ±80 peringatan per hari;
  - hujan terkini dari satelit NASA GPM IMERG (rata-rata 30 menit, terlambat ±4–6 jam; waktu datanya tertulis di legenda);
  - citra awan satelit Himawari-9 milik JMA Jepang (mati bawaan): suhu puncak awan dari kanal inframerah tiap 10 menit, terlambat ±30–75 menit, lewat NASA GIBS. Browser membuat permukaan tanpa awan transparan supaya peta dasar tetap terlihat; puncak awan konvektif yang dingin tetap berwarna. GIBS mendaftarkan citra baru sebelum semua petaknya terbit, jadi server memilih waktu terbaru yang petak ujinya di atas Indonesia sudah ada, dan petak yang masih belum ada memakai citra 10–30 menit sebelumnya;
  - **hujan terukur di stasiun cuaca** (mati bawaan): hujan 24 jam dari penakar hujan ±55 stasiun sinoptik BMKG, berwarna kategori hujan harian BMKG, beserta cuaca dan suhu laporan terakhir serta grafik total harian 7 hari. BMKG tidak membuka data mentah stasiunnya, tetapi stasiun melapor tiap 6 jam ke jaringan pertukaran WMO; SIGAP membaca laporan SYNOP itu dari gerbang telekomunikasi NOAA/NWS ±20 menit kemudian dan membaca sandinya sendiri. Stasiun di bandara juga memuat cuaca saat ini dari METAR (NOAA Aviation Weather Center). Ini satu-satunya hujan di SIGAP yang diukur di darat, bukan hasil model atau satelit;
  - **muka laut dari alat pasang surut** (mati bawaan, juga di fitur Gempa dan Banjir): muka laut tiap menit dari ±12 alat pasang surut di pelabuhan Indonesia lewat IOC–UNESCO Sea Level Station Monitoring Facility. Popup menggambar 12 jam terakhir dan, di bawahnya, sisanya setelah pasang surut dipisahkan (pencocokan kuadrat terkecil komponen M2, K1, dan M4 pada 15 jam data): gelombang pelabuhan, pengaruh cuaca, atau tsunami bila ada. Pada tiga hari data normal enam alat, sisa itu di bawah 10 cm selama 99% waktu. Ini pengamatan, bukan peringatan tsunami; peringatan resmi hanya dari BMKG;
  - riwayat 1.884 kejadian longsor PVMBG dan MAGMA, segitiga ungu yang makin gelap makin baru.
- **Logo Kontur:** huruf S dari tiga garis kontur di sekitar titik puncak amber. Di layar pembuka, titik muncul lebih dulu, garis kontur tergambar bergantian, lalu sinyal memancar dari titik itu.
- **Data geologi dan wilayah:** sesar aktif PuSGeN 2024, batas lempeng tektonik, dan batas 514 kabupaten/kota (Kepmendagri 2025).
- **Pencarian lokasi:** nama kab/kota dicari di database sendiri, tempat lain lewat Nominatim OpenStreetMap. Pencarian berjalan saat Enter ditekan, sesuai kebijakan Nominatim.
- **Cek risiko lokasi:** pilih titik dengan pencarian, tombol "lokasi saya", mode pilih titik, atau klik kanan/tekan lama di peta. Profil tampil di panel samping (peta tidak tertutup) dan dibuka dengan satu status 3 hari ke depan (Normal/Waspada/Siaga/Awas). Isinya:
  - peringatan dini cuaca BMKG yang sedang berlaku di titik itu, sebagai banner di atas profil dan saran pertama;
  - indeks lima bahaya InaRISK dengan kelas BNPB;
  - indikasi 3 hari untuk hujan lebat, banjir, dan tanah longsor (hujan × kelas bahaya, aturan v1.1 di `recorder/src/lib/rules.json`, sama dengan indikasi per kab/kota; untuk banjir dan longsor, hujan hari itu dan dua hari sebelumnya). Titik di luar batas kab/kota diberi status: pesisir (≤ 1 km, memakai kab/kota terdekat), perairan, atau di luar wilayah Indonesia (indikasi tidak dihitung);
  - prakiraan hujan dan elevasi;
  - prakiraan debit sungai 7 hari dari GloFAS (Copernicus) sebagai pembanding indikasi banjir: median dan rentang ensemble di sel ±5 km terdekat, dinilai terhadap ambang debit banjir 2, 5, dan 20 tahunan yang dihitung SIGAP dari debit maksimum tahunan 1997–2024 di sel yang sama (disimpan per sel, jadi riwayat panjangnya cukup diminta sekali). Bagian ini dimuat terpisah (`/api/river`), jadi tidak memperlambat cek risiko;
  - jarak ke sesar aktif dan gunung api terdekat, digambar sebagai garis di peta;
  - gempa di sekitar lokasi dan saran kesiapsiagaan;
  - tanah longsor dan hujan: potensi gerakan tanah bulanan PVMBG dan ZKGT, peringatan hujan tinggi BMKG untuk kab/kota itu, hujan 3 hari terakhir, peluang hujan ≥ 50 mm dari 51 anggota ensemble ECMWF, kemiringan lereng, dan riwayat longsor dalam 5 km;
  - evakuasi dan rute aman: tempat evakuasi dan titik kumpul terdekat yang terpetakan di OpenStreetMap, ditambah rumah sakit, puskesmas/klinik, polisi, dan pemadam kebakaran. OSM tidak menilai keamanan tempat, jadi tempat yang berada di zona banjir atau longsor kelas tinggi InaRISK diberi tanda. Tiap tempat bisa dicarikan rute jalan kaki, motor, atau mobil (Valhalla, cadangan OSRM). Setiap kandidat rute dinilai panjangnya di zona banjir dan longsor tinggi; bila semuanya melewati zona, SIGAP meminta rute lagi ke Valhalla dengan blok zona itu sebagai area terlarang. Rute yang disarankan adalah yang paparannya terkecil dengan waktu tempuh paling lama 1,75 × rute tercepat + 2 menit; ruas merah menandai bagian yang tidak bisa dihindari, mis. tujuan yang berada di dalam zona.
- **Notifikasi langsung (SSE):** gempa BMKG baru, perubahan level gunung api, dan peringatan dini cuaca BMKG dikirim server lewat Server-Sent Events: lonceng dengan badge, toast, serta bunyi dan notifikasi browser (opsional). Bisa dibatasi ke sekitar lokasi pengguna (gempa ≤ 150 km, gunung api ≤ 100 km, peringatan cuaca di kab/kota yang sama atau ≤ 30 km). Browser yang tersambung ulang menerima notifikasi yang terlewat dalam 24 jam terakhir. Tombol simulasi menunjukkan alurnya tanpa menyentuh server.
- **Notifikasi saat SIGAP ditutup (Web Push):** pilihan di panel notifikasi yang membuat gempa, perubahan level gunung api, dan peringatan cuaca di wilayah pengguna tetap muncul walau tab atau browsernya ditutup. Server mengenkripsi tiap pesan untuk browser penerimanya dan mengirimkannya lewat layanan push milik browser itu (Google, Mozilla, Microsoft), tanpa pustaka luar: enkripsi RFC 8291 dan tanda pengenal server RFC 8292 ditulis dengan `node:crypto` dan diuji terhadap contoh di RFC. Aturan siapa yang dikirimi sama dengan aturan kotak notifikasi di halaman. Posisi pengguna tidak pernah dikirim ke server, kecuali bila pilihan ini dinyalakan saat pengguna punya wilayah: server lalu menyimpan wilayah itu dibulatkan ke 0,1° (±11 km) untuk memilih notifikasinya, dan menghapusnya saat pilihan dimatikan. Tanpa wilayah yang dikirim hanya gempa dan gunung api. Tombol "Kirim notifikasi uji ke perangkat ini" memeriksa jalurnya. Tiap pesan dicatat bersama waktu service worker melapor sudah menerimanya, jadi latensi push terukur dengan satu jam (jam server). Belum tersedia di iPhone, yang mensyaratkan aplikasi dipasang ke Layar Utama.
- **Pantau posisi** (`watchPosition`): peta mengikuti posisi pengguna. Saat ada rute aman, chip status menunjukkan sisa jarak dan memperingatkan bila pengguna keluar rute lebih dari 60 m atau berada di ruas merah. Posisi tetap di browser kecuali pengguna meminta cek risiko atau rute.
- **Tampilan medan 3D:** tombol **3D** di bilah alat peta menggambar ulang peta di atas model medan dengan MapLibre GL JS. Semua peta dasar, peta rawan InaRISK dan ZKGT, sesar, batas wilayah, penanda, hasil cek risiko, dan rute aman tampil di atas relief, jadi zona rawan longsor bisa dibaca terhadap lerengnya dan kawasan rawan gunung api terhadap lembahnya. Peta Leaflet tetap mengatur lapisan, popup, dan cek risiko, dan adegan 3D mencerminkannya, sehingga fitur yang ada berlaku di kedua tampilan tanpa ditulis dua kali. Elevasi dari Terrain Tiles di AWS (SRTM, ±30 m di Indonesia). Pembesaran relief mengikuti jarak pandang: 1,5× dari dekat, naik bertingkat sampai 20× untuk seluruh Indonesia, karena dari jauh pembesaran kecil tidak terlihat. Nilai tetap (1×, 1,5×, 2×) bisa dipilih, dan angka yang dipakai selalu ditampilkan. Di peta dasar kanvas, medan diwarnai menurut ketinggian dan kedalaman laut dalam satu rona netral yang diterangkan di legenda peta selama tampilan ini terbuka; isian wilayah tematik digambar di bawah bayangan relief dan memudar saat didekati (kelas bahaya pada analisis wilayah juga berbayang, tetapi tidak memudar), dan label peta dasar disembunyikan dari jauh. Lapisan hujan satelit dan awan digambar di kanvas 2D dan hanya tampil di peta 2D. Kode MapLibre (±306 kB terkompresi) baru diunduh saat tampilan ini pertama dibuka.
- **Tanya SIGAP (asisten):** panel percakapan, dibuka dari tombol paling atas di bilah alat peta atau dari kolom tanya di tab Ikhtisar, yang menjawab pertanyaan tentang gempa terkini, level gunung api, peringatan cuaca, indikasi 3 hari, risiko di suatu tempat, hujan terukur, dan tempat evakuasi terdekat. Model bahasanya (Google Gemini, atau layanan lain berformat OpenAI seperti SEA-LION) membaca fakta terkini hanya lewat sebelas alat baca-saja yang memanggil fungsi yang sama dengan peta, dan di bawah tiap jawaban aplikasi sendiri menampilkan baris data yang dikembalikan alat itu, lengkap dengan sumber dan waktu datanya. Model juga bisa memindahkan peta ke gempa, gunung api, kab/kota, atau titik yang ditanyakan. Batasnya ada di kode server, bukan hanya di petunjuk untuk model: jumlah putaran alat per pertanyaan, batas pertanyaan per hari, dan batas per jaringan. Server tidak menyimpan isi pertanyaan maupun jawaban. Asisten mati kecuali server punya kunci penyedia model (`GEMINI_API_KEY`, atau `ASISTEN_API_URL` beserta kunci dan modelnya untuk penyedia lain); mutu jawabannya belum diukur.
- **Analisis wilayah dan Cerita Peta:** satu kabupaten/kota dibuka dari popup indikasi, tab Sintesis, hasil pencarian, kartu cek risiko, atau tautan `/?analisis=13.71`. Luas tiap kelas bahaya InaRISK (longsor atau banjir) dihitung dari sel raster yang dipotong tepat di garis batas wilayah, jadi keempat baris (tinggi, sedang, rendah, tanpa kelas) berjumlah tepat seluas wilayah dan peta digambar dari poligon yang sama dengan angkanya. Panel juga memuat catatan longsor PVMBG di wilayah itu terhadap luas kelasnya (dengan selang Wilson 95%), pola per tahun dan per bulan, indikasi tiga hari dengan uraian hitungan pemicunya, jejak level 30 hari, ketinggian dan lereng sel tiap kelas (nilai tengah dan kuartil dari elevasi Terrain Tiles berpiksel ±153 m, sebagai deskripsi letak kelas, bukan penjelasan sebab), luas gabungan unik kelas tinggi banjir dan longsor, fasilitas OpenStreetMap per kelas, dan perbandingan dengan wilayah kedua dalam km² dan persen. Di bawah angka temuan, bagian **Yang terbaca dari data** menuliskan apa yang terbaca dari angka wilayah itu sendiri (mis. bidang kelas tinggi terluas, kelas mana yang lebih curam, apakah catatan longsor lebih rapat di kelas tinggi), dikelompokkan menurut jenis buktinya dengan batas tafsir masing-masing; kalimatnya deskriptif, tanpa sebab-akibat. **Putar cerita** menjalankan 4 sampai 8 adegan bernarasi dari data yang sama (bergantung data yang ada untuk wilayah itu), kalimat demi kalimat dengan peta yang mengikuti: dibuka dari pandangan provinsi, kelas muncul bertahap, bidang kelas tinggi terluas yang bersambung dihitung dan didekati, dan adegan bentuk medan menyebut lereng dan ketinggian tiap kelas sambil menyorotnya (di desktop di atas medan 3D). Cerita bisa dijeda untuk dijelajahi, dilompati per bab, dan dijalankan dari papan ketik; dengan suara dari sintesis suara browser bila ada suara Indonesia (yang terpasang di perangkat didahulukan; dengan suara daring browser, teks narasi dikirim browser ke layanan suaranya, dan aplikasi menuliskannya). **Infografis** menyusun lembar A4 dengan peta SVG mandiri, legenda berpola, skala, panah utara, dan inset provinsi untuk dicetak atau disimpan sebagai PDF: satu halaman ringkas, atau seri 3 sampai 6 halaman dengan satu pokok per halaman (temuan, bidang terluas, kelas terhadap medan, catatan longsor, indikasi, metode dan sumber), yang hanya membuat halaman yang datanya ada. Lembar dibuat dari satu potret: bagian yang masih dihitung, gagal, atau tidak ada ditulis di pratinjau dan di halaman penutup, lembar yang tampil tetap bisa dicetak, dan **Perbarui seri** menambahkan bagian yang tiba belakangan tanpa menutup pratinjau. Daftar sumber mengikuti data yang dipakai. Ringkasan nasional hitung sel utuh (`wilayah_bahaya`) tidak diubah dan ditampilkan sebagai pembanding. Analisis per DAS belum ada karena batas DAS dengan izin pakai yang jelas belum diperoleh. Rincian metode, bukti uji, dan naskah demo: [docs/analisis-wilayah.md](docs/analisis-wilayah.md).
- **Faktor kerawanan longsor (lima parameter, satu batas):** untuk wilayah yang sudah diolah (Kabupaten Bandung, Kota Bandung, Kota Padang, serta Kabupaten Bandung Barat dan Kota Cimahi sebagai pembanding), panel Analisis Wilayah memuat lima peta tematik yang dipotong di batas wilayah yang sama dan dibawa ke satu grid analisis: kelas curah hujan dan penutup lahan (BIG Satu Peta), geologi 1:100.000 (Satu Peta), kelompok tanah WRB (ISRIC SoilGrids), dan kemiringan lereng dalam persen dari SRTM (kelas < 8, 8 sampai < 15, 15 sampai < 30, 30 sampai 45, > 45). Tiap peta punya legenda dengan luas dan bagian wilayahnya, kepekatan yang bisa diatur, garis tepi kelas bahaya tinggi InaRISK, dan klik di peta yang menulis nilai kelima parameter di titik itu. Tiap parameter ditabulasi silang dengan kelas bahaya longsor InaRISK, dan tiap persen ditulis dengan penyebutnya; irisan itu dibaca sebagai letak, bukan sebab. Dua wilayah bisa dibandingkan berdampingan dengan warna yang sama, dalam km² dan poin persentase (`/?analisis=32.04&banding=32.73&faktor=lereng`). Panel juga memuat alur pengolahan delapan tahap dengan keadaan tiap tahap dan tabel skor serta bobot rujukan beserta status padanannya; indeks berbobot **tidak** dihitung karena padanan skor tanah, geologi, dan penutup lahan belum terdokumentasi dan sumber ilmiah bobotnya belum teridentifikasi. Cerita Peta mendapat adegan tiap parameter, dan Infografis mendapat seri faktor sampai sepuluh halaman. Datanya diolah lebih dulu di laptop pengembang (`npm run build:faktor -- 32.04` di `server/`, juga untuk poligon kajian dari berkas GeoJSON) dan disajikan sebagai berkas statis, jadi server produksi tidak mengolah raster. Sumber, cara hitung, hasil, dan batasnya: [docs/faktor-kerawanan-longsor.md](docs/faktor-kerawanan-longsor.md).
- **API untuk pengembang** (`/api/v1`): aplikasi lain bisa membaca data yang disimpan SIGAP (gempa, level gunung api, peringatan dini cuaca, indikasi 3 hari, hujan terukur, riwayat longsor, batas wilayah, dan aliran notifikasi langsung) dengan kunci API gratis. Halaman dokumentasi dan formulir kuncinya ada di `/pengembang.html`. Tiap kunci punya kuota harian, dan yang disimpan server hanya sidik kuncinya.
- **Perekam arsip data riset** (`recorder/`): GitHub Actions merekam tiap 15 menit ke branch `arsip-data`. Yang direkam:
  - peringatan dini cuaca dan gempa BMKG, status gunung api MAGMA, dan laporan PetaBencana;
  - untuk riset longsor dan hujan: peringatan dini curah hujan tinggi BMKG (CEWS, per dasarian, termasuk arsip sejak 2022), prakiraan bulanan potensi gerakan tanah PVMBG di titik tiap kab/kota, laporan pemeriksaan lapangan PVMBG (baru/berubah), ringkasan ensemble hujan ECMWF 3 hari, kejadian mingguan BNPB, serta berita longsor dan (sejak Desember 2026) berita banjir yang dicocokkan ke kab/kota;
  - indikasi SIGAP 3 hari untuk tiap siklus model ECMWF (00Z dan 12Z), beserta hujan di 3.219 titik pantau, supaya setiap indikasi bercap waktu sebelum kejadian dan bisa dihitung ulang persis untuk uji prospektif. Waktu terbit peringatan CEWS dicatat sampai ±1 jam.

  Titik kab/kota dan titik pantau untuk perekam dibuat dengan `npm run export:recorder` di folder `server/` (hasilnya `recorder/data/wilayah.json` dan `recorder/data/titik-pantau.json`, ikut dikomit). Jalankan ulang setelah `npm run seed -- bahaya`.

  Jadwal `schedule` GitHub Actions sering molor (kenyataannya ±6 run per hari), jadi run juga dipicu dari luar tiap 15 menit oleh layanan cron gratis cron-job.org yang memanggil API `workflow_dispatch`. Cara memasangnya:
  1. Di GitHub (Settings → Developer settings → Fine-grained tokens), buat token yang hanya bisa mengakses repo ini, dengan izin **Actions: Read and write**. Beri masa berlaku sampai setelah musim hujan.
  2. Di cron-job.org, buat job tiap 15 menit berisi `POST https://api.github.com/repos/Bintangilham10/webgis-bencana-alam/actions/workflows/rekam-data.yml/dispatches` dengan header `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`, dan `X-GitHub-Api-Version: 2022-11-28`, serta body `{"ref":"main"}`. Kalau benar, balasannya HTTP 204.

  Token ini hanya bisa memicu, membatalkan, atau menonaktifkan run workflow. Token tidak bisa mengubah kode maupun isi arsip. Cabut token di GitHub kalau sudah tidak dipakai.

## Struktur

| Folder | Isi |
|---|---|
| `server/` | API Express + PostGIS, penjadwal sinkronisasi, migrasi, dan seed data |
| `web/` | Frontend Vite + Leaflet |
| `recorder/` | Perekam arsip data (berjalan di GitHub Actions) |
| `e2e/` | Pengujian end-to-end Playwright serta skrip akurasi dan kinerja untuk rencana pengujian Tugas 1; hasilnya di `docs/pengujian/` |
| `deploy/` | Server produksi: Docker Compose berisi PostGIS, API, dan Caddy (HTTPS) di satu VM Azure |
| `docker-compose.yml` | Database PostgreSQL 18 + PostGIS 3.6 untuk pengembangan |

## Menjalankan secara lokal

Gunakan Node.js 22.12 atau lebih baru dan Docker Desktop.

```bash
docker compose up -d        # database di localhost:5433

cd server
npm install
npm run migrate             # membuat tabel
npm run seed                # batas wilayah, gunung api, sesar, riwayat longsor, zona bahaya (±5 menit pertama kali)
npm run dev                 # API di http://localhost:3000/api; indikasi 3 hari pertama siap ±10 menit kemudian
```

Di terminal lain:

```bash
cd web
npm install
npm run dev                 # buka http://localhost:5173
```

Buka alamat itu di browser biasa (Chrome, Edge, Brave, atau Firefox). Di browser bawaan VS Code peta dasar Kemanusiaan (HOT) tampil kosong, karena server OSM Prancis menolak User-Agent VS Code (HTTP 403).

Server menghitung indikasi 3 hari tiap 12 jam dan tidak mengulanginya saat dimulai ulang bila run terakhir masih segar. Untuk memperbarui kapan saja (mis. sebelum demo), jalankan `npm run indikasi` di folder `server/`. Satu run memakai ±sepertiga kuota harian gratis Open-Meteo.

Konfigurasi bawaan sudah cocok dengan `docker-compose.yml`. Salin `.env.example` menjadi `.env` hanya bila perlu mengubahnya.

Situs publik menjalankan kode yang sama di satu VM Azure kecil dengan Docker Compose: PostGIS, API beserta penjadwalnya, dan Caddy untuk hasil build web dan HTTPS. Cara membangun, memperbarui, dan biayanya ada di [`deploy/README.md`](deploy/README.md).

### Test

```bash
cd server && npm test       # unit test
cd recorder && npm test
```

Test integrasi server memakai database terpisah supaya data pengembangan tidak tersentuh:

```bash
docker compose exec db createdb -U sigap sigap_test     # sekali saja
cd server
TEST_DATABASE_URL=postgres://sigap:sigap@localhost:5433/sigap_test npm test
```

Di PowerShell: `$env:TEST_DATABASE_URL="postgres://sigap:sigap@localhost:5433/sigap_test"; npm test`

Pengujian end-to-end di [`e2e/`](e2e) menjalankan rencana pengujian Tugas 1 (skenario P1–P8 dan L1–L6) dengan Playwright terhadap aplikasi yang sedang berjalan, di Chrome, Edge, Firefox, WebKit, dan dua profil HP 390 px, ditambah skrip akurasi data (BMKG, MAGMA, InaRISK) dan kinerja (waktu API dan Lighthouse). Hasil dan cacat yang ditemukannya ada di [`docs/pengujian/README.md`](docs/pengujian/README.md).

```bash
cd e2e && npm install && npx playwright install firefox webkit
npm test && npm run akurasi && npm run kinerja   # saat API dan `npm run preview` (web/) berjalan
```

Latensi notifikasi diukur dengan perekam yang mendengarkan aliran notifikasi seperti browser. Untuk tiap notifikasi dicatat waktu dari server membuatnya sampai tiba di klien, sesudah selisih jam keduanya dikoreksi (`GET /api/time`), dan secara terpisah jeda sejak waktu yang dicantumkan sumbernya. Notifikasi yang dikirim ulang setelah sambungan putus tetap dicatat tetapi tidak masuk ringkasan.

```bash
cd e2e
npm run latensi:server -- --menit 1440   # server produksi, 24 jam; hasil di research/results/latensi_notifikasi.csv dan .md
npm run latensi:server -- --ringkas      # ringkasan semua yang sudah terekam
npm run test:skrip                       # test perekamnya sendiri
```

Rinciannya ada di [`e2e/README.md`](e2e/README.md#latensi-notifikasi).

## API

| Endpoint | Isi |
|---|---|
| `GET /api/health` | Status database dan sinkronisasi tiap sumber |
| `GET /api/earthquakes?days=7` | Gempa BMKG dalam 1–90 hari terakhir (GeoJSON); tambahkan `&source=usgs` untuk katalog USGS. Tiap gempa membawa pasangannya di katalog lain (`usgs` atau `bmkg`), atau `null`. Gempa USGS juga membawa `pager` (perkiraan dampak) dan `ground_failure` (perkiraan longsor dan likuefaksi beserta URL gambar dan batasnya), atau `null` |
| `GET /api/earthquakes?source=emsc` | Gempa katalog EMSC (sebagian besar katalog lengkap BMKG) dengan lembaga penentunya (`auth`) dan pasangannya di feed BMKG |
| `GET /api/earthquakes?source=gfz` | Gempa katalog GFZ GEOFON dengan `status`, waktu terbit pertama GFZ (`published_at`), pasangannya di feed BMKG, dan `mechanism` (jenis sesar, dua bidang nodal, kemiringan sumbu) bila sudah dihitung. Gempa BMKG memuat mekanisme yang sama di `gfz` |
| `GET /api/weather-stations` | Stasiun sinoptik BMKG yang melapor 8 hari terakhir: hujan 24 jam sampai jam utama terakhir (`meta.until`) dengan kategori hujan harian BMKG, cuaca dan suhu terakhir, total harian 7 hari, dan METAR bandaranya bila ada (GeoJSON) |
| `GET /api/sea-level` | Alat pasang surut Indonesia di IOC yang mengirim data 7 hari terakhir, dengan `active` bila sampel terakhirnya kurang dari 30 menit (GeoJSON) |
| `GET /api/sea-level/cili` | 12 jam terakhir satu alat: menit, muka laut (cm terhadap rata-rata 12 jam), sisa setelah pasang surut dipisahkan (cm), dan sisa terbesar 2 jam terakhir |
| `GET /api/gdacs` | Peringatan GDACS untuk Indonesia: Oranye/Merah 12 bulan, Hijau 7 hari (GeoJSON) |
| `GET /api/river?lat=-6.25&lon=106.83` | Prakiraan debit sungai GloFAS 7 hari di sel terdekat, ambang 2/5/20 tahunan, dan levelnya |
| `GET /api/volcanoes` | Gunung api beserta status level, erupsi, dan VONA |
| `GET /api/faults` | Segmen sesar aktif PuSGeN 2024 |
| `GET /api/wilayah?tingkat=provinsi` atau `kabkota` | Batas wilayah, disederhanakan untuk tampilan |
| `GET /api/risk?lat=-6.2&lon=106.85` | Profil risiko satu titik (cache 10 menit per sel ±100 m), termasuk bagian `landslide`: potensi gerakan tanah bulanan PVMBG, peringatan hujan tinggi BMKG, hujan 3 hari terakhir, peluang ensemble, kemiringan lereng, dan riwayat longsor dalam 5 km |
| `GET /api/rain-warnings` | Kab/kota berstatus Waspada, Siaga, atau Awas pada peringatan dini curah hujan tinggi BMKG dasarian ini (GeoJSON); 502 dengan `reason: "sumber_menolak"` selama BMKG menolak akses otomatis dan arsip tidak punya salinannya |
| `GET /api/landslides` | Riwayat kejadian gerakan tanah PVMBG dan MAGMA (GeoJSON) |
| `GET /api/rain-warnings/summary` | Peringatan hujan BMKG tanpa geometri, dengan provinsi dan batas wilayah, untuk daftar |
| `GET /api/rain-now` | Waktu dan URL petak peta hujan satelit NASA IMERG terbaru |
| `GET /api/clouds-now` | Waktu dan URL petak citra awan inframerah Himawari-9 terbaru yang petaknya sudah terbit, plus URL petak cadangan dari citra sebelumnya |
| `GET /api/outlook` | Indikasi SIGAP 3 hari terbaru: level hujan lebat, banjir, dan tanah longsor per kab/kota beserta alasan, hari puncak, dan titik pantau terparah, plus jumlah kab/kota per level |
| `GET /api/cap` | Peringatan dini cuaca BMKG yang sedang berlaku: poligon kecamatan beserta jenis, tingkat, masa berlaku (waktu setempat), dan kab/kota (GeoJSON) |
| `GET /api/notifications?limit=30` | Notifikasi 24 jam terakhir (gempa, perubahan level gunung api, peringatan cuaca), terbaru dulu, dan jumlah pendengar yang tersambung |
| `GET /api/stream` | Aliran Server-Sent Events. Gunakan `?after=<id>` dengan ID terbaru dari daftar awal (0 bila kosong). Saat tersambung kembali, `Last-Event-ID` diutamakan. Semua pesan yang terlewat dalam 24 jam terakhir dikirim per 50 pesan. |
| `GET /api/push/key` | Kunci publik Web Push server; 503 bila server tidak mengaktifkan push |
| `POST /api/push/subscriptions` | Mendaftarkan atau memperbarui langganan push browser: alamat layanan push dan kuncinya, pilihan "hanya sekitar lokasi saya", dan wilayah (dibulatkan server ke 0,1°). Hanya alamat layanan push yang dikenal yang diterima. `DELETE` dengan `endpoint` menghapusnya |
| `POST /api/push/test` | Mengirim satu pesan uji ke langganan yang memintanya |
| `POST /api/push/ack` | Laporan terima dari service worker, untuk mengukur latensi push |
| `GET /api/asisten` | Apakah asisten aktif di server ini, beserta nama penyedia, nama model, dan batas panjang pertanyaan |
| `POST /api/asisten` | Bertanya ke asisten: `{"pesan": [{"peran": "pengguna", "isi": "..."}]}` berisi beberapa pesan terakhir percakapan. Jawabannya aliran Server-Sent Events dalam permintaan yang sama: `status`, `rujukan` (baris data dengan sumber dan waktunya), `aksi` (memindahkan peta), `teks` (jawaban), lalu `selesai` atau `galat`. 503 tanpa kunci; 429 saat batas harian atau batas per jaringan tercapai |
| `GET /api/evacuation?lat=-6.22&lon=106.87` | Tempat evakuasi dan titik kumpul OpenStreetMap terdekat (maks. 6), rumah sakit, puskesmas/klinik, polisi, dan pemadam, masing-masing dengan kelas bahaya tinggi di lokasinya (`zona_tinggi`) |
| `GET /api/evacuation-sites` | Semua tempat evakuasi dan titik kumpul OpenStreetMap di Indonesia (±1.600, GeoJSON) |
| `POST /api/route` | Rute aman untuk `{"from": {"lat", "lon"}, "to": {"lat", "lon"}, "mode"}` dengan mode `jalan_kaki`, `motor`, atau `mobil`: kandidat rute beserta panjangnya per kelas bahaya, rute tercepat dan yang disarankan, serta zona tinggi di titik asal atau tujuan. Maksimal 30 permintaan per 10 menit dari satu alamat IP |
| `GET /api/geocode?q=bandung` | Pencarian kab/kota (database) dan tempat lain (Nominatim) |
| `GET /api/time` | Jam server dalam UTC sampai milidetik, dipakai untuk mengukur latensi notifikasi |

### API untuk pengembang dengan kunci API (`/api/v1`)

Pengembang lain bisa membaca data yang disimpan SIGAP lewat `/api/v1`. Halaman dokumentasi beserta formulir kuncinya ada di `/pengembang.html`, dan `GET /api/v1` mengembalikan daftar endpoint yang sama dalam JSON.

- **Kunci.** `POST /api/v1/keys` dengan `name`, `email`, `purpose`, dan `agree: true` mengembalikan kunci satu kali. Basis data hanya menyimpan sidik SHA-256-nya. Satu email bisa punya paling banyak tiga kunci aktif. Email tidak diverifikasi.
- **Pemakaian.** Kirim kunci di header `X-API-Key` (atau `Authorization: Bearer`). Tiap kunci punya kuota harian, bawaannya 5.000 permintaan, yang kembali penuh pukul 00.00 UTC (07.00 WIB). Sisa kuota ada di header `X-RateLimit-Remaining`, dan `GET /api/v1/usage` menampilkan pemakaian kunci itu sendiri.
- **Endpoint.** `earthquakes`, `volcanoes`, `cap`, `outlook`, `weather-stations`, `landslides`, `wilayah`, `notifications`, dan `stream` (aliran Server-Sent Events yang sama, paling banyak tiga sambungan per kunci). Isinya persis yang dipakai peta. Endpoint yang memanggil layanan luar per permintaan (cek risiko, rute, debit sungai, pencarian tempat, muka laut) tidak dibuka, supaya pemakaian lewat kunci tidak menghabiskan kuota layanan gratis yang dipakai aplikasi.
- **Mengelola kunci.** Di `server/`: `npm run kunci -- daftar`, `npm run kunci -- cabut <awalan>`, `npm run kunci -- kuota <awalan> <per hari>`.

## Sumber data dan atribusi

| Data | Sumber | Ketentuan |
|---|---|---|
| Gempa bumi | [BMKG](https://data.bmkg.go.id/) | Wajib mencantumkan BMKG sebagai sumber |
| Gempa bumi (pembanding) | Feed GeoJSON waktu nyata [USGS](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php) | Public domain; cantumkan USGS |
| Perkiraan dampak gempa, longsor, dan likuefaksi | [USGS PAGER](https://earthquake.usgs.gov/data/pager/) dan [USGS Ground Failure](https://earthquake.usgs.gov/data/ground-failure/), lewat API detail gempa USGS | Public domain; cantumkan USGS |
| Indeks bahaya (cek titik, sampel, dan raster kelas ±550 m untuk indikasi 3 hari), sesar aktif | [InaRISK BNPB](https://inarisk.bnpb.go.id/); model sesar PuSGeN 2024 | Cantumkan BNPB dan PuSGeN |
| Status gunung api | [MAGMA Indonesia](https://magma.esdm.go.id/), PVMBG Kementerian ESDM | Cantumkan PVMBG |
| Prakiraan potensi gerakan tanah bulanan, ZKGT, dan riwayat kejadian longsor | PVMBG, Badan Geologi, Kementerian ESDM ([Portal MBG](https://vsi.esdm.go.id/portalmbg/) dan MAGMA Indonesia) | Cantumkan PVMBG. Riwayat disusun ulang oleh `research/01_inventaris.py` tanpa data pribadi |
| Peringatan dini curah hujan tinggi | [BMKG CEWS](https://cews.bmkg.go.id/) | Wajib mencantumkan BMKG sebagai sumber |
| Peringatan dini cuaca (*nowcast*) | Feed CAP 1.2 [BMKG](https://www.bmkg.go.id/) (`/alerts/nowcast/id`) | Wajib mencantumkan BMKG sebagai sumber |
| Batas lempeng | Bird (2003) PB2002, konversi H. Ahlenius/Nordpil | ODC-By |
| Batas wilayah | Kepmendagri No 300.2.2-2430 Tahun 2025, [cahyadsn/wilayah_boundaries](https://github.com/cahyadsn/wilayah_boundaries) | MIT |
| Laporan warga (arsip riset) | [PetaBencana.id](https://petabencana.id/) | CC BY-NC 4.0 |
| Prakiraan hujan (juga untuk indikasi 3 hari) dan elevasi | [Open-Meteo](https://open-meteo.com/) (elevasi dari Copernicus DEM 90 m) | CC BY 4.0, gratis untuk nonkomersial |
| Hujan satelit | [NASA GPM IMERG](https://gpm.nasa.gov/data/imerg) Early Run, lewat NASA GIBS | Data terbuka NASA; cantumkan NASA |
| Citra awan satelit | Himawari-9 kanal 13 (inframerah), [Japan Meteorological Agency](https://www.jma.go.jp/), lewat NASA GIBS | Cantumkan JMA dan NASA |
| Gempa bumi (pembanding, termasuk katalog lengkap BMKG) | [EMSC](https://www.emsc-csem.org/), API FDSN [seismicportal.eu](https://www.seismicportal.eu/) | Cantumkan EMSC dan lembaga penentunya |
| Gempa bumi dengan mekanisme sumber (pembanding) | Layanan FDSN event [GFZ GEOFON](https://geofon.gfz.de/) (QuakeML); daftar stasiun dari layanan FDSN station GEOFON dan EarthScope | CC BY 4.0; cantumkan GFZ |
| Hujan terukur dan cuaca stasiun | Stasiun sinoptik BMKG, laporan SYNOP yang dipertukarkan lewat WMO, dibaca dari [gerbang telekomunikasi NOAA/NWS](https://tgftp.nws.noaa.gov/SL.us008001/DF.an/DC.sflnd/DS.synop/); daftar stasiun [WMO OSCAR/Surface](https://oscar.wmo.int/surface/) | Data pertukaran WMO di server publik NOAA; cantumkan BMKG, WMO, dan NOAA |
| Cuaca bandara | METAR lewat Data API [NOAA Aviation Weather Center](https://aviationweather.gov/) | Public domain; cantumkan NOAA |
| Muka laut | Alat pasang surut Indonesia lewat [IOC–UNESCO Sea Level Station Monitoring Facility](https://www.ioc-sealevelmonitoring.org/) (VLIZ) | Data mentah tanpa koreksi mutu, untuk pemantauan; cantumkan IOC/VLIZ dan pengelola alat |
| Peringatan bencana internasional | [GDACS](https://www.gdacs.org/) (Komisi Eropa JRC dan PBB OCHA) | Cantumkan GDACS |
| Prakiraan debit sungai | [GloFAS](https://global-flood.emergency.copernicus.eu/), Copernicus Emergency Management Service, lewat [Open-Meteo Flood API](https://open-meteo.com/en/docs/flood-api) | CC BY 4.0; cantumkan Copernicus dan Open-Meteo |
| Pencarian tempat | [Nominatim](https://nominatim.org/) © OpenStreetMap contributors | ODbL; maksimal 1 request/detik, tanpa autocomplete |
| Tempat evakuasi dan fasilitas penting | © OpenStreetMap contributors, satu query nasional [Overpass API](https://overpass-api.de/) per minggu | ODbL |
| Rute aman | [Valhalla](https://valhalla1.openstreetmap.de/) dan [OSRM](https://routing.openstreetmap.de/) di server FOSSGIS, dengan data OpenStreetMap | Data ODbL; pemakaian wajar FOSSGIS (beban ringan, nonkomersial) |
| Peta dasar | Esri; © OpenStreetMap contributors (ODbL); Humanitarian OpenStreetMap Team; OpenTopoMap | CC-BY-SA untuk OpenTopoMap |
