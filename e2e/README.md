# Pengujian e2e SIGAP Bencana

Menjalankan rencana pengujian di slide Tugas 1 (lapis 3 fungsional peta dan lapis 4 non-fungsional) terhadap aplikasi yang sedang berjalan. Hasil terakhir dan analisisnya ada di [`docs/pengujian/README.md`](../docs/pengujian/README.md).

## Menjalankan

Aplikasi harus berjalan lebih dulu: API (`npm run dev` di `server/`, basis data berisi data) dan build produksi web (`npm run build && npm run preview` di `web/`, port 4173).

```bash
cd e2e
npm install
npx playwright install firefox webkit   # Chrome dan Edge memakai browser terpasang

npm test                 # semua skenario di 6 profil browser (Chrome, Edge, Firefox, WebKit, Android 390 px, iPhone 390 px)
npm run test:chrome      # hanya Chrome
npm run akurasi          # P3: gempa vs BMKG, gunung api vs MAGMA, kelas InaRISK di 50 titik
npm run kinerja          # P6: waktu respons API, cek risiko, rute aman, Lighthouse HP dan desktop
npm run laporan          # laporan HTML Playwright

npm run gps -- pengukuran.csv   # L1: galat "Lokasi saya" terhadap titik acuan (tanpa aplikasi berjalan)
npm run sus -- jawaban.csv      # lapis 5: skor SUS dan keberhasilan tugas dari CSV Google Form

npm run latensi:server -- --menit 1440   # latensi notifikasi langsung dari server produksi (lihat di bawah)
npm run test:skrip              # test hitungan skrip di scripts/ dan kalimat temuan analisis wilayah (tanpa aplikasi berjalan)

npm run medan                   # bagian "Kelas terhadap medan" pada API lokal: waktu, hasil tersimpan, permintaan serentak
npm run medan -- --api https://alamat-server   # hal yang sama pada server lain, mis. sesudah deploy (hanya membaca)
npm run uji-dengar              # 30 kalimat narasi sungguhan + halaman untuk mendengar dan menilainya (e2e/hasil/uji-dengar/)
npm run narasi                  # kalimat analisis wilayah untuk semua kab/kota dicocokkan dengan angka API lokal (±6 menit; --kode, --batas, --medan, --api)
npm run sintesis                # kerentanan dasar di tab Sintesis: nol, sangat sempit, dan belum tersedia dicocokkan dengan jawaban API (ringan; --api, --kode, --batas)
npm run rilis -- --api https://alamat-server   # sesudah deploy, sebelum yang lain: apakah server menjalankan build yang ada di web/dist lokal?
```

`SIGAP_URL` (bawaan `http://localhost:4173`) dan `SIGAP_API` (bawaan `http://localhost:3000`) bisa diarahkan ke server lain. Hasil ukur tiap skenario ditulis ke `hasil/` (tidak dikomit).

**Bila port 3000 dipakai program lain** (di laptop pengembangan: proyek lain memakai `127.0.0.1:3000`), jalankan SIGAP di port lain dan sebut alamatnya dengan jelas; program di port 3000 tidak perlu dihentikan. Contoh di PowerShell, tiga terminal:

```powershell
# 1. API di port 3100 (di server/)
$env:PORT = '3100'; npm.cmd run dev
# 2. Web hasil build di port 4173, /api diteruskan ke port 3100 (di web/)
$env:SIGAP_API = 'http://localhost:3100'; npm.cmd run build; npm.cmd run preview
# 3. Uji dan skrip (di e2e/); skrip membaca SIGAP_API yang sama
$env:SIGAP_API = 'http://localhost:3100'; npm.cmd run test:chrome -- tests/sintesis.spec.js; npm.cmd run sintesis
```

`SIGAP_API` dibaca `web/vite.config.js` (tujuan `/api` untuk `npm run dev` dan `npm run preview`), skrip di `scripts/`, dan satu uji browser: "L3 tanpa HTTPS" di `tests/l-posisi.spec.js`, yang menyajikan build sendiri dan meneruskan `/api` ke alamat itu. Uji lain hanya memakai `SIGAP_URL`. Jadi isi `SIGAP_API` juga saat menjalankan seluruh uji; tanpa itu uji L3 mengirim permintaannya ke port 3000 dan gagal.

## Latensi notifikasi

Perekam ini mendengarkan aliran notifikasi (`/api/stream`) seperti browser dan mencatat tiap notifikasi sungguhan yang tiba: gempa BMKG, perubahan level gunung api, dan peringatan dini cuaca BMKG. Server yang diukur harus sudah punya `GET /api/time`.

```bash
# Data riset: server produksi, hasilnya di research/results/ (ikut dikomit)
npm run latensi:server -- --menit 1440       # 24 jam
npm run latensi:server -- --ringkas          # hitung ulang ringkasan tanpa merekam

# Coba-coba: server lain, hasilnya di hasil/ (tidak dikomit)
npm run latensi -- --api http://localhost:3000 --menit 10
npm run latensi -- --ringkas
```

`latensi:server` menulis ke `research/results/latensi_notifikasi.csv`, ringkasannya ke `research/results/latensi_notifikasi.md`, dan catatan sesinya ke `research/results/latensi_notifikasi.sesi.csv`. Rekaman kejadian nyata tidak bisa diulang, jadi ketiga berkas itu dikomit. `latensi` biasa menulis ke `hasil/latensi-notifikasi.csv`; `--csv <berkas>` mengganti tempatnya. Tiap jalan menambah baris ke berkas yang sama, jadi perekaman boleh dicicil beberapa sesi (`--menit` paling banyak 30.240, yaitu 21 hari). Ringkasan ditulis saat perekaman selesai atau dihentikan dengan Ctrl+C.

Dari baris notifikasi saja tidak terlihat kapan perekam tidak berjalan, jadi tiap sesi mencatat tiga kejadian di berkas `.sesi.csv`: `mulai` (perekam mulai mendengarkan), `terhenti` (laptop sempat tidur; kolom `detik` berisi lamanya), dan `selesai`. Kolom `sesi` berisi waktu mulai sesi itu dan sama di semua barisnya. Ringkasan memakainya untuk menyebut tiap sesi dan lama mendengarkannya, bukan satu rentang dari notifikasi pertama sampai terakhir. Sesi tanpa baris `selesai` berarti perekam dimatikan sebelum sempat menulisnya (jendela terminal ditutup, laptop dimatikan); lamanya tidak dihitung. Jadi hentikan perekam dengan Ctrl+C.

Yang diukur untuk tiap notifikasi:

| Kolom | Arti |
|---|---|
| `latensi_ms` | Latensi kirim: dari server menyimpan notifikasi (`created_at`) sampai datanya tiba di perekam. Jam perekam dan server tidak persis sama, jadi selisihnya diukur ke `/api/time` (tujuh kali bolak-balik, dipakai yang tercepat) di awal, tiap menit, dan tiap menyambung lagi. Ketidakpastiannya paling besar setengah `rtt_ms`, ditambah geser jam perekam sejak pengukuran terakhir |
| `jeda_sumber_s` | Jeda sejak waktu sumber: dari waktu yang dicantumkan sumber (waktu gempa terjadi, waktu BMKG menerbitkan peringatan) sampai server menyimpan notifikasinya. Di dalamnya ada jeda sumber menerbitkan datanya dan selang SIGAP memeriksa sumber (gempa tiap 1 menit, peringatan cuaca tiap 5 menit). Untuk gunung api kolom ini tidak diringkas, karena MAGMA tidak mencantumkan waktu penetapan level |
| `langsung` | `true` bila notifikasi dibuat selagi perekam mendengarkan. Yang `false` tetap dicatat tetapi tidak masuk ringkasan: kiriman ulang setelah sambungan putus, dan notifikasi yang dibuat selagi perekam terhenti |

Supaya angkanya bisa dipertanggungjawabkan:

- Rekam dari jaringan yang mewakili pengguna (internet rumah atau kampus), bukan dari server itu sendiri.
- Atur laptop supaya tidak tidur selama merekam. Bila laptop tetap tidur, perekam mengenalinya dari jam sistem yang melompat, menulis "Perekam terhenti", dan tidak menghitung notifikasi yang dibuat selama itu.
- Gempa hanya beberapa kali sehari, sedangkan peringatan cuaca datang berombongan tiap sinkronisasi. Ringkasan menulis jumlah notifikasi dan jumlah siaran; laporkan keduanya, beserta rentang waktu perekaman dan jaringan yang dipakai.
- Yang diukur adalah tibanya data di klien. Waktu browser menggambar notifikasi di layar tidak termasuk.
- Jam laptop bergeser terhadap jam server: pada laptop perekam terukur sekitar 1 ms per menit (24 Nov 2026, selisih diukur tiap 30 detik selama 6 menit). Karena itu selisih jam diukur ulang tiap menit, sehingga geser ini membuat latensi terhitung kurang paling banyak sekitar 1 ms.
- Waktu tiba dicatat begitu data terbaca; barisnya ditulis ke berkas sesudahnya. Berkas CSV boleh dibuka selagi merekam. Bila program lain menguncinya (misalnya Excel), perekam menulis "Rekaman belum bisa ditulis", menyimpan barisnya, dan menulisnya begitu berkas itu ditutup.

## Isi

| Berkas | Skenario |
|---|---|
| `tests/p1-lapisan.spec.js` | P1 lapisan dan peta dasar: waktu tampil tiap lapisan dan 6 peta dasar, legenda ikut berubah, lapisan satelit digambar ulang di zoom bulat saat peta dasar diganti, dan hujan satelit meminta petak sumber di zoom tampilannya. Lapisan dihitung tampil hanya bila sumber luarnya mengirim isinya: permintaan ke luar yang gagal, dijawab HTTP 4xx atau 5xx, atau tidak selesai menggagalkan lapisan itu dengan nama sumber dan sebabnya (batas 3 detik tidak berubah). Untuk lapisan dari server peta BNPB, bagian yang dikerjakan SIGAP diukur lagi dengan gambar yang dijawab di dalam uji |
| `tests/p2-popup.spec.js` | P2 popup gempa, gunung api, dan kab/kota dari daftar dan dari peta |
| `tests/p4-cek-risiko.spec.js` | P4 cek risiko 10 lokasi, dan titik pantau terparah dibandingkan indikasi kab/kota |
| `tests/p5-kartografi.spec.js` | P5 koordinat kursor WGS84/UTM/EPSG:3857 dibandingkan hitungan sendiri, skala batang, arah utara |
| `tests/p7-lintas-browser.spec.js` | P7 tata letak di 6 profil browser, tangkapan layar di `hasil/p7/` |
| `tests/p8-ketahanan.spec.js` | P8 sisi browser: API gagal, peta rawan InaRISK yang gagal dimuat |
| `tests/l-posisi.spec.js` | L2 izin ditolak, L3 tanpa Geolocation/HTTPS, L4 waktu di jaringan seluler, L6 laut dan luar Indonesia |
| `tests/fitur-baru.spec.js` | Peringatan CAP BMKG, notifikasi SSE, evakuasi, rute aman, pantau posisi |
| `tests/asisten.spec.js` | Tanya SIGAP: tombol di bilah alat dan kolom tanya, jawaban dengan baris rujukan dan sumbernya, peta menuju objek yang ditunjuk, galat dan pembatalan, tata letak di HP. Jawaban server ditiru di browser, jadi model AI tidak dipanggil dan kuotanya tidak terpakai |
| `tests/cews-tidak-tersedia.spec.js` | Peringatan hujan BMKG (CEWS) yang ditolak sumbernya: keterangan "tidak tersedia" di Ikhtisar, rincian kesegaran data, dan legenda, tanpa status galat dan tanpa galat konsol; galat lain pada rute yang sama tetap tampil sebagai gagal dimuat. Kedua rute dijawab di browser, jadi BMKG tidak dihubungi |
| `tests/medan-3d.spec.js` | Tampilan medan 3D: buka dan tutup dengan penanda yang sama (juga di Edge dan layar HP), keterangan warna elevasi di legenda, pembesaran relief otomatis dan nilai tetapnya, bentuk permintaan ubin peta rawan (dijawab gambar buatan, tanpa menghubungi server BNPB), baris lapisan yang hanya 2D, popup di atas medan, pilih titik cek risiko |
| `tests/analisis-wilayah.spec.js` | Analisis wilayah: angka panel dibandingkan dengan jawaban API yang sama dan jumlah kelas = luas wilayah, ganti bahaya, sorot dan pola kelas, pintu masuk dari pencarian dan popup indikasi, pindah wilayah cepat, pemulihan lapisan dan legenda saat ditutup, legenda di samping wilayah (terlipat di jendela sempit), klik bidang kelas di medan 3D, perbandingan dua wilayah, luas gabungan unik, cerita peta (mulai, jeda, langkah, keluar, adegan medan 3D dengan gerakan biasa; panggung cerita: pembuka dari provinsi, kalimat yang ditandai, bab, papan ketik, jeda saat peta digeser, adegan bagian terluas, perpindahan adegan cepat, medan 3D yang ditinggalkan sebelum siap, kamera medan 3D saat adegannya dituju dari pandangan provinsi), kelas terhadap medan (kalimat, grafik rentang, dan tabel terhadap jawaban API; sumber elevasi gagal dan coba lagi; data yang tiba saat cerita diputar; adegan cerita dengan sorotan per kalimat; bagian yang tiba belakangan tidak menggeser bagian yang sedang dibaca; wilayah tanpa sel), suara narasi dengan mesin suara tiruan (dibacakan per kalimat, juga saat dinyalakan ketika dijeda; suara daring ditulis terus terang; suara yang tidak mulai mematikan tombolnya), infografis dengan PDF satu halaman A4, infografis berseri (halaman mengikuti data, angka terhadap API, PDF sebanyak halamannya, halaman penutup yang dirapatkan lalu dipecah, halaman yang memendekkan petanya), poster 4:5 (unduhan PNG 1.080 × 1.350 piksel, lalu kembali ke seri dan lembar tunggal), keadaan pratinjau infografis (medan lambat lalu "Perbarui seri", sumber elevasi gagal lalu "Coba lagi", medan yang memang tidak ada, jawaban untuk bahaya atau wilayah lain, luas gabungan terlambat, poligon peta ditunggu, run indikasi baru, sumber menurut isi), temuan "Yang terbaca dari data" terhadap angka API, skala skor pemicu terhadap ambangnya, daftar bernomor di panel, keadaan gagal (kode tak dikenal, peta gagal, indikasi kedaluwarsa), keterangan aturan indikasi per versi run, dan tata letak HP di 390 dan 320 px: wilayah terlihat utuh, alat peta terlipat, tanpa gulir mendatar, bagian medan muat di lembar, dialog infografis muat (`@hp`); dan dua uji pada data aktual: jumlah bidang kelas tinggi terhadap geometri di panel, cerita, dan lembar seri (Kabupaten Aceh Barat Daya), serta wilayah hampir tanpa kelas yang angkanya tidak boleh membulat ke 0 atau 100 dan kalimatnya tidak boleh menyimpulkan lebih dari datanya (Kota Banjarbaru) |
| `tests/narasi-akrab.spec.js` | Rekaman narasi untuk wilayah selain Kota Padang: MP3 baru diminta setelah suara dinyalakan, diambil dari situs yang sama, dan mengikuti wilayah serta bahayanya (pembuka Kota Bukittinggi, panduan kelas banjir), tanpa klip wilayah atau bahaya lain |
| `tests/cerita-bandung.spec.js` | Cerita Kabupaten dan Kota Bandung dengan rekaman: jeda lalu lanjut mempertahankan berkas dan posisi MP3 (juga di adegan terakhir), satu MP3 yang gagal dimuat tidak mematikan suara dan kalimat berikutnya tetap dibacakan, dan cerita perbandingan menunggu data pembanding, menukar poligon dan label peta mengikuti kalimat, lalu memulihkan wilayah utama saat keluar |
| `scripts/akurasi.mjs` | P3 akurasi data |
| `scripts/kinerja.mjs` | P6 kinerja |
| `scripts/galat-gps.mjs` | L1 galat posisi per titik dan per perangkat, dari pengukuran di lapangan |
| `scripts/sus.mjs` | Lapis 5 skor SUS, keberhasilan tugas, dan profil responden, dari jawaban Google Form |
| `scripts/latensi-notifikasi.mjs` | Latensi notifikasi langsung: latensi kirim dan jeda sejak waktu sumber, dari notifikasi sungguhan |
| `scripts/latensi-notifikasi.test.mjs` | Test hitungan perekam latensi (`npm run test:skrip`) |
| `tests/sintesis.spec.js` | Tab Sintesis, kartu "Kerentanan dasar": jawaban API membawa luas kelas tinggi di samping persen lama; empat kabupaten yang kelas tinggi longsornya sangat sempit tampil "< 0,1%" (data aktual, dibandingkan dengan ringkasan hitung sel utuh di Analisis Wilayah); nol terukur tetap "0%"; bahaya atau kab/kota tanpa data ditulis "belum tersedia"; nilai di sekitar batas pembulatan; jawaban server lama tanpa luas; peringkat lima teratas tidak berubah; dan kartu muat di 390 dan 320 px (`@hp`) |
| `scripts/sintesis.test.mjs` | Test tanpa browser untuk kerentanan dasar Sintesis (`npm run test:skrip`): bacaan tiap keadaan (nol, sangat sempit, belum tersedia, angka biasa, di atas 100%), jawaban server lama, kalimat kartu untuk tiap gabungan keadaan, peringkat, dan persen dari dua hitungan. Angkanya buatan; pasangannya pada data sungguhan adalah `cek-sintesis.mjs` |
| `scripts/cek-sintesis.mjs` | Pemeriksaan kerentanan dasar Sintesis terhadap server yang berjalan (`npm run sintesis`): bentuk jawaban `/api/sintesis` (persen lama, luas kelas tinggi), tulisan tiap kab/kota terhadap angkanya, peringkat terhadap urutan menurut persen, dan pembanding dengan ringkasan hitung sel utuh di Analisis Wilayah untuk kab/kota yang kelas tingginya sangat sempit. Ringan dan hanya membaca (satu permintaan, ditambah satu per kab/kota pembanding), jadi boleh dijalankan ke produksi; hasil di `hasil/cek-sintesis-<server>.json` |
| `scripts/cek-rilis.mjs` | Gerbang sesudah deploy (`npm run rilis -- --api <server>`): nama berkas di halaman depan server dibandingkan dengan `web/dist` lokal (nama memuat hash isi, jadi nama yang sama berarti build yang sama), lalu periksa data medan Padang beserta `Server-Timing`, luas tumpang tindih di Padang, luas kerentanan di Sintesis dan kesehatan basis data. Lima permintaan GET menghasilkan kode keluar 1 dan tulisan "BELUM" bila build berbeda atau salah satu pemeriksaan gagal. Pembacanya (`scripts/build-tayang.mjs`) dipakai juga oleh `cek-medan`, `cek-narasi`, dan `cek-sintesis` untuk menulis build yang tayang di awal keluarannya; uji unitnya `scripts/rilis.test.mjs` |
| `tests/faktor-wilayah.spec.js` | Faktor kerawanan longsor: tiga wilayah prioritas memuat lima parameter dengan angka legenda dari berkas faktornya, lereng dalam lima kelas persen, hujan tidak disebut tahunan, sorotan satu kelas dan irisannya dengan kelas bahaya tinggi (dua penyebut), tabulasi silang, garis kelas tinggi, klik peta yang menulis nilai kelima parameter, perbandingan Kabupaten dan Kota Bandung, ganti bahaya dan tutup tanpa lapisan tertinggal, wilayah yang belum diolah dan berkas yang gagal dimuat, alur pengolahan dan tabel skor, dan tata letak HP (`@hp`) |
| `tests/faktor-cerita-seri.spec.js` | Faktor longsor di Cerita Peta dan Infografis: adegan tiap parameter dengan peta dan kunci warnanya sendiri, lapisan faktor yang tidak tertinggal saat pindah adegan atau keluar, adegan faktor yang tidak memutar rekaman tentang hal lain, cerita wilayah tanpa berkas faktor yang tidak berubah, seri faktor sepuluh halaman (kunci halaman, isi yang muat, PDF sebanyak halamannya), dan seri faktor yang tidak ditawarkan untuk banjir atau wilayah yang belum diolah |
| `scripts/cerita-faktor.test.mjs` | Test tanpa browser untuk adegan cerita faktor dari berkas faktor yang sungguhan: urutan adegan, angka tiap kalimat terhadap datanya, tanpa kata sebab-akibat, tanpa nama wilayah lain, dan tanpa rekaman yang dibuat untuk kalimat lain |
| `scripts/faktor-wilayah.test.mjs` | Test tanpa browser atas berkas faktor yang sungguhan (`npm run test:skrip`): luas tiap kelas dihitung ulang dari gridnya, jumlah kelas dan tanpa data = luas wilayah, tabulasi silang berjumlah ke luas kelasnya dan ke luas kelas bahaya tinggi, selisih grid terhadap luas geodesik, dan kalimat bacaan tanpa kata sebab-akibat |
| `scripts/analisis-wilayah.test.mjs` | Test tanpa browser untuk analisis wilayah (`npm run test:skrip`): kalimat temuan otomatis (termasuk jumlah bidang dari geometri, irisan yang persis nol, catatan tanpa kelas tinggi, alasan level Normal, dan kalimat medan yang hanya menyebut nilai tiap kelas dan letak rentangnya), pembulatan (bagian yang ada tidak ditulis nol, yang belum seluruhnya tidak ditulis 100), potret infografis (penjaga wilayah, bahaya, dan keadaan bagian), dan ketukan cerita. Angkanya buatan; pasangannya pada data sungguhan adalah `cek-narasi.mjs` |
| `scripts/cek-medan.mjs` | Verifikasi bagian "Kelas terhadap medan" pada server yang berjalan (`npm run medan`): enam wilayah contoh tiga kali, empat wilayah serentak sambil memanggil `/api/health`, rute lain sebelum dan sesudahnya. Hasil tersimpan di `hasil/cek-medan-<server>.json`. Nilai `elevasi_terjangkau` adalah `true` bila ada unduhan terkonfirmasi, `false` jika sumber gagal, dan `null` bila belum diuji, misalnya seluruhnya dari cache. |
| `scripts/uji-dengar.mjs` | Perangkat uji dengar narasi (`npm run uji-dengar`): kalimat dari penyusun cerita aplikasi dan jawaban API, ditulis ke `hasil/uji-dengar/` sebagai `kalimat.txt` dan halaman `uji-dengar.html` |
| `scripts/cek-narasi.mjs` | Pemeriksaan narasi analisis wilayah terhadap data sungguhan (`npm run narasi`): untuk tiap kab/kota dan tiap bahaya, kalimat temuan, cerita, dan halaman bidang terluas disusun dari jawaban API lalu tiap klaimnya dicocokkan dengan angkanya ("satu bidang" terhadap jumlah poligon, 0% dan 100% terhadap luasnya, irisan nol, kesimpulan catatan terhadap selangnya, alasan level Normal terhadap alasan tersimpan; untuk medan: nilai tengah tiap kelas terhadap jawaban `/medan`, letak rentang yang ditulis terhadap angka di kalimat itu sendiri, dan tidak adanya kata yang menyimpulkan dari selisih dua angka). Hanya membaca; keluar dengan kode 1 bila ada pelanggaran; hasil di `hasil/cek-narasi-<server>.json` |
| `scripts/csv.mjs` | Pembaca CSV untuk skrip `gps`, `sus`, dan `latensi` |

P8 sisi server (sync_logs, data terakhir tetap dilayani) ada di `server/test/api.test.js`. L1, L5, dan uji pengguna (SUS) butuh perangkat dan responden nyata; langkah dan formulirnya ada di [`docs/pengujian/`](../docs/pengujian/), dan `gps` serta `sus` menghitung hasilnya.
