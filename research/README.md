# Riset SIGAP-L — peringatan dini longsor berbasis data terbuka

**21 Desember 2026.** [Draf artikel, hasil reproduksi dan pekerjaan sebelum pengiriman](publikasi/README.md). Tersedia [audit kejadian tanpa skor](audit_kejadian/README.md), [evaluasi Tanya SIGAP](validasi_asisten/README.md), [pemeriksaan arsip BMKG](cews_bmkg/README.md) dan [jadwal analisis Desember](publikasi/DESEMBER.md).

Folder ini berisi skrip analisis untuk paper. Rancangan lengkapnya ada di rencana proyek (SIGAP-L v2). Protokol yang dikunci sebelum hasil dihitung ada di [`PROTOKOL.md`](PROTOKOL.md) (RQ-L1), [`PROTOKOL_LONGSOR.md`](PROTOKOL_LONGSOR.md) (RQ-L2 dan RQ-L3), [`PROTOKOL_LONGSOR_PROSPEKTIF.md`](PROTOKOL_LONGSOR_PROSPEKTIF.md) (RQ-L4), [`PROTOKOL_BANJIR.md`](PROTOKOL_BANJIR.md) (RQ-F), [`PROTOKOL_HUJAN.md`](PROTOKOL_HUJAN.md) (RQ-H), dan [`PROTOKOL_GEMPA.md`](PROTOKOL_GEMPA.md) (RQ-G).

| Pertanyaan | Isi | Status |
|---|---|---|
| RQ-L1 | Skill prakiraan bulanan potensi gerakan tanah PVMBG dan peringatan curah hujan tinggi BMKG (CEWS), 2022–2025 | Hasil di [`results/rq_l1_ringkasan.md`](results/rq_l1_ringkasan.md) dan EDuMaP CEWS di [`results/rq_l1_edumap_cews.md`](results/rq_l1_edumap_cews.md) |
| RQ-L2 | Apakah kelembapan tanah sebelum hujan pemicu menambah kemampuan membedakan hari kejadian longsor dari hari lain, di atas hujan saja | **Tidak terdukung.** Pada kejadian 2022–2025, model dengan kelembapan tanah tidak lebih baik dari model hujan saja: selisih AUC 0,000 [−0,002; 0,001]. Protokol di [`PROTOKOL_LONGSOR.md`](PROTOKOL_LONGSOR.md), hasil di [`results/rq_l23_ringkasan.md`](results/rq_l23_ringkasan.md) |
| RQ-L3 | Apakah model harian SIGAP-L, yang dibangun dari kejadian 2017–2021 lalu dibekukan, lebih baik membedakan kapan longsor terjadi pada 2022–2025 daripada prakiraan bulanan PVMBG dan peringatan hujan BMKG, termasuk dengan prakiraan hujan 1 dan 2 hari sebelumnya | **Terdukung** (7 Des 2026). AUC terhadap bulan lain 0,724, dibanding 0,562 untuk prakiraan PVMBG dan 0,575 untuk peringatan BMKG; di dalam bulan yang sama 0,716 [0,660; 0,763]; dengan prakiraan ECMWF 1 dan 2 hari sebelumnya 0,77 dan 0,80. Untuk soal "di mana" pemicu hujan saja lemah: terhadap titik lain di provinsi yang sama AUC-nya 0,596, di bawah peta kerentanan PVMBG (0,636 dan 0,660). Hasil di [`results/rq_l23_ringkasan.md`](results/rq_l23_ringkasan.md) |
| RQ-L4 | Kalau pemicu SIGAP-L digerakkan prakiraan hujan yang direkam saat itu juga, apakah ia membedakan hari-hari longsor dari hari lain di kab/kota yang sama pada musim hujan 2026, dan apakah aturan aplikasi v1.0 membedakannya lebih baik daripada v0.2 | **Terdukung** untuk Oktober–November 2026 (7 Des 2026). Pada 101 longsor yang diberitakan, AUC pemicu 0,721 [0,620; 0,802] dengan prakiraan yang tersedia 10 jam sebelum jendela kejadian; level v1.0 lebih baik daripada level v0.2 sebesar 0,101 [0,036; 0,158]. Daftar kejadian belum diaudit tangan; bulan-bulan sejak Desember menyusul. Sejak protokol versi 1.1 (13 Des 2026) bulan-bulan itu juga membandingkan pemicu dengan jumlah hujan 3 hari dan ambang BILEWS pada frekuensi menyala yang sama; pada Oktober–November tidak ditemukan perbedaan antara pemicu dan jumlah hujan 3 hari biasa (eksploratif). Protokol di [`PROTOKOL_LONGSOR_PROSPEKTIF.md`](PROTOKOL_LONGSOR_PROSPEKTIF.md), hasil di [`results/rq_l4_ringkasan.md`](results/rq_l4_ringkasan.md) dan [`results/rq_l4_pembanding.md`](results/rq_l4_pembanding.md) |
| RQ-F | Kalau dihitung dari prakiraan hujan yang direkam saat itu juga, apakah pemicu SIGAP-L (tanpa dilatih ulang) membedakan hari-hari banjir dari hari lain di kab/kota yang sama, dan apakah calon aturan banjir yang memakai pemicu itu lebih baik daripada aturan banjir yang berjalan | **Terdukung** untuk Oktober–November 2026 (7 Des 2026). Pada 111 banjir yang diberitakan, AUC pemicu 0,674 [0,565; 0,765]; level calon aturan lebih baik daripada level aturan yang berjalan sebesar 0,074 [0,015; 0,130], jadi calon aturan dipasang sebagai aturan banjir v1.1. Pemicu tidak lebih baik daripada hujan 1 hari saja; daftar kejadian belum diaudit tangan; bulan-bulan sejak Desember menyusul. Protokol versi 1.1 (13 Des 2026) menambah jumlah hujan 3 hari sebagai pembanding; pada Oktober–November tidak ditemukan perbedaan antara jumlah itu dan pemicu maupun hujan 1 hari (retrospektif, dihitung 20 Des 2026). Protokol di [`PROTOKOL_BANJIR.md`](PROTOKOL_BANJIR.md), hasil di [`results/rq_f_ringkasan.md`](results/rq_f_ringkasan.md) dan [`results/rq_f_pembanding.md`](results/rq_f_pembanding.md) |
| RQ-H | Apakah prakiraan hujan yang direkam saat itu, yang menjadi dasar indikasi hujan lebat, membedakan hari ketika stasiun BMKG di kab/kota itu mengukur hujan lebat (≥ 50 mm) dari hari lain di stasiun yang sama, dan seberapa sering indikasinya menyala dibanding hujan lebat yang terukur | **Tidak terdukung** untuk hari hujan 10–30 November 2026 (7 Des 2026). Pada 46 hari hujan lebat terukur di 56 stasiun, AUC di dalam stasiun 0,571 [0,484; 0,653], selang yang memuat 0,5. Indikasi yang berjalan menyala sepertiga sesering hujan lebat terukur dan hanya mendahului 1 dari 46 kejadian. Satu ambang calon (37,5 mm) dibekukan untuk diuji pada Desember; aplikasi tidak diubah. Protokol di [`PROTOKOL_HUJAN.md`](PROTOKOL_HUJAN.md), hasil di [`results/rq_h_ringkasan.md`](results/rq_h_ringkasan.md) |
| RQ2 | Kinerja sistem: ketersediaan sinkronisasi dan latensi data | Server produksi Azure 13–23 Okt 2026 di [`results/kinerja_sistem_server.md`](results/kinerja_sistem_server.md); laptop pengembangan 26 Sep–1 Okt di [`results/kinerja_sistem.md`](results/kinerja_sistem.md); latensi notifikasi sampai ke klien (sesi pertama 24 Nov 2026) di [`results/latensi_notifikasi.md`](results/latensi_notifikasi.md) |
| RQ-G | Zona notifikasi gempa dan perkiraan intensitas di lokasi pengguna: radius tetap 150 km, aturan rujukan, hubungan dari pustaka, dan hubungan yang dikalibrasi dari laporan dirasakan BMKG | Protokol dikunci di [`PROTOKOL_GEMPA.md`](PROTOKOL_GEMPA.md). Data siap: [`results/gempa_dirasakan_ringkasan.md`](results/gempa_dirasakan_ringkasan.md) dan [`results/gempa_usgs_ringkasan.md`](results/gempa_usgs_ringkasan.md). Kalibrasi memakai gempa sebelum 1 Des 2026; uji konfirmatori memakai gempa Desember 2026 dan baru dihitung setelah bulan itu berakhir. Sejak versi 1.1 pertanyaan utamanya dipisah menurut besar gempa: cakupan pada gempa M ≥ 5 dan biaya pada gempa M < 5. **Kalibrasi dibekukan 7 Des 2026** dari 204 gempa sebelum 1 Des ([`results/gempa_kalibrasi.md`](results/gempa_kalibrasi.md)): IPE-ID I = 2,567 + 0,413·M − 0,970·log10(R), ambang 2,4; penilaiannya pada laporan USGS ada di [`results/gempa_dyfi.md`](results/gempa_dyfi.md). Uji konfirmatori paling cepat 3 Jan 2027 |

## Menjalankan

Prasyarat: Python 3.11+, dan database PostGIS SIGAP yang sudah di-seed (`docker compose up -d`, lalu `npm run seed` di `server/`).

```powershell
python -m venv research/.venv
research/.venv/Scripts/python -m pip install -r research/requirements.txt

research/.venv/Scripts/python research/01_inventaris.py     # ±5 menit pertama kali (menjelajah 110 halaman MAGMA)
research/.venv/Scripts/python research/02_produk_resmi.py   # ±3 jam pertama kali (±8.400 titik PVMBG, 1 request/detik)
research/.venv/Scripts/python research/06_evaluasi_rq_l1.py # hitung metrik, tulis ke results/
research/.venv/Scripts/python research/03_cuaca_longsor.py rencana # RQ-L2/L3: susun kasus dan rujukan (tanpa jaringan)
research/.venv/Scripts/python research/03_cuaca_longsor.py ifs --bagian waktu # hujan + kelembapan tanah ECMWF IFS; ulangi sampai lengkap (kuota)
research/.venv/Scripts/python research/03_cuaca_longsor.py ifs --bagian ruang # titik kontrol spasial; ulangi sampai lengkap
research/.venv/Scripts/python research/03_cuaca_longsor.py imerg # hujan IMERG dari NASA POWER, ±2 jam pertama kali
research/.venv/Scripts/python research/03_cuaca_longsor.py prakiraan # prakiraan 1 dan 2 hari sebelumnya untuk uji lead time
research/.venv/Scripts/python research/03_cuaca_longsor.py gempa # tanda kasus yang didahului gempa kuat
research/.venv/Scripts/python research/03_cuaca_longsor.py bahaya # kelas bahaya InaRISK di titik data uji
research/.venv/Scripts/python research/04_model_longsor.py # pilih dan bekukan model dari kejadian 2017–2021
research/.venv/Scripts/python research/05_uji_longsor.py --tahap waktu # uji konfirmatori pada kejadian 2022–2025, tanpa titik kontrol spasial
research/.venv/Scripts/python research/05_uji_longsor.py # tahap lengkap, setelah unduhan bagian ruang selesai; angka tahap waktu harus terulang
research/.venv/Scripts/python research/07_gambar_longsor.py # gambar hasil RQ-L2/L3 dari tabel hasil (tambah --sumber imerg untuk data pembanding)
research/.venv/Scripts/python research/07_gambar_longsor.py --rq l4 # gambar hasil RQ-L4, setelah langkah uji di bawah
research/.venv/Scripts/python research/08_verifikasi_prakiraan.py inventaris # RQ-L4: daftar kejadian 2026 dan lembar audit dari arsip berita
research/.venv/Scripts/python research/08_verifikasi_prakiraan.py siklus # hitung ulang indikasi dari hujan terarsip, cocokkan dengan level terarsip
research/.venv/Scripts/python research/08_verifikasi_prakiraan.py uji --acak-label # kendali negatif: tanggal kejadian diacak, hasilnya harus sekitar 0,5
research/.venv/Scripts/python research/08_verifikasi_prakiraan.py uji # uji pada kejadian Oktober-November 2026 (butuh protokol dan daftar kejadian terkunci)
research/.venv/Scripts/python research/08_verifikasi_prakiraan.py pembanding # pembanding tambahan protokol versi 1.1 pada Oktober-November 2026 (hujan 3 hari, BILEWS, frekuensi menyala yang sama); hasil uji tidak disentuh
research/.venv/Scripts/python research/08_verifikasi_prakiraan.py inventaris --bahaya banjir # RQ-F: daftar kejadian banjir dari berkas berita beku (atau membekukannya dari data/arsip-mundur/)
research/.venv/Scripts/python research/08_verifikasi_prakiraan.py siklus --bahaya banjir # hitung ulang level banjir dari hujan terarsip, cocokkan dengan level terarsip
research/.venv/Scripts/python research/08_verifikasi_prakiraan.py uji --bahaya banjir --acak-label # kendali negatif kajian banjir
research/.venv/Scripts/python research/08_verifikasi_prakiraan.py uji --bahaya banjir # uji pada banjir Oktober-November 2026 (butuh protokol, daftar kejadian, dan berkas berita terkunci)
research/.venv/Scripts/python research/08_verifikasi_prakiraan.py pembanding --bahaya banjir # pembanding tambahan protokol banjir versi 1.1 (jumlah hujan 3 hari) pada Oktober-November 2026
research/.venv/Scripts/python research/15_gambar_prakiraan.py --rq f # gambar hasil RQ-F, setelah langkah uji banjir
research/.venv/Scripts/python research/09_kinerja_sistem.py # ketersediaan dan latensi dari database SIGAP (RQ2)
research/.venv/Scripts/python research/10_gempa_dirasakan.py # ±30 detik; pertama kali mengunduh GeoNames Indonesia (10 MB)
research/.venv/Scripts/python research/11_usgs_dyfi.py --sampai 2026-11-24 # ±12 menit pertama kali (±650 permintaan, satu per detik)
research/.venv/Scripts/python research/10_gempa_dirasakan.py --sampai 2026-12-01 # RQ-G: himpunan pengembangan beku (gempa sebelum 1 Des 2026)
research/.venv/Scripts/python research/12_evaluasi_gempa.py kalibrasi # bekukan IPE-ID dan ambang di results/gempa_model.json
research/.venv/Scripts/python research/12_evaluasi_gempa.py dyfi # hubungan yang dibekukan pada laporan USGS
research/.venv/Scripts/python research/13_peta_longsor.py # peta sebaran kejadian longsor (butuh database pada jalan pertama)
research/.venv/Scripts/python research/14_verifikasi_hujan.py amatan # RQ-H: tabel hujan terukur per stasiun per hari dari arsip SYNOP (tidak membaca prakiraan)
research/.venv/Scripts/python research/14_verifikasi_hujan.py siklus # hitung ulang level hujan lebat dari hujan terarsip, cocokkan dengan level terarsip
research/.venv/Scripts/python research/14_verifikasi_hujan.py uji --acak # kendali negatif: hari pengamatan diacak di dalam tiap stasiun
research/.venv/Scripts/python research/14_verifikasi_hujan.py uji # ±7 menit; uji pada hari hujan 10-30 November 2026 (butuh protokol dan tabel pengamatan terkunci)
research/.venv/Scripts/python research/15_gambar_prakiraan.py --rq h # gambar hasil RQ-H, setelah langkah uji hujan lebat
research/.venv/Scripts/python -m unittest discover -s research/tests
$env:SIGAP_UJI_ARSIP = '1'; research/.venv/Scripts/python -m unittest research.tests.test_regresi_prakiraan # ±3 menit: hasil Oktober-November RQ-L4 dan RQ-F dihitung ulang dari arsip dan harus sama persis
```

Angka server produksi dihitung dari dump `sigap-produksi-2026-10-23.dump` yang dipulihkan ke basis data terpisah (tanpa `TRUNCATE sync_logs` seperti di `deploy/restore-db.sh`), dengan jendela waktu server berjalan; perintah lengkapnya ada di docstring `09_kinerja_sistem.py`.

Semua respons sumber disimpan di cache `research/data/cache/`, beserta waktu pengambilan di `_manifest.jsonl`. Menjalankan ulang tidak mengunduh ulang dan memberi hasil yang sama. Skrip yang terhenti bisa langsung dijalankan lagi.

Balasan yang bukan data tidak pernah masuk cache. Kalau firewall situs ESDM membalas halaman blokir, skrip berhenti dengan galat `Blocked`; tunggu beberapa jam, lalu jalankan ulang. Balasan GeoServer yang tak terduga dicoba ulang, dan skrip berhenti dengan `UnexpectedResponse` bila tetap gagal. Isi cache lama yang tidak lolos pemeriksaan ini diambil ulang secara otomatis.

Data CEWS dibaca dari arsip perekam (branch `arsip-data`, folder `bmkg-cews/`). Bagian ini dilewati otomatis sampai arsip 2022–2025 lengkap.

**Nilai PVMBG di titik.** GetFeatureInfo mengembalikan 2–4 poligon untuk titik di dekat batas zona (17% titik sampel). Sejak 1 Okt 2026, `02_produk_resmi.py` memakai poligon yang memuat titik, bukan poligon pertama. Dampaknya terhadap hasil dicatat di `PROTOKOL.md` (catatan penerapan 1 Okt 2026).

**Model pemicu longsor (RQ-L2 dan RQ-L3).** Rencana ujinya dikunci di [`PROTOKOL_LONGSOR.md`](PROTOKOL_LONGSOR.md): kasus dan rujukan, besaran hujan dan kelembapan tanah, empat kandidat model, cara memilih, hipotesis, dan syarat kesimpulannya. Skrip 03–05 tidak memerlukan database; yang dibaca adalah keluaran `01` dan `02`.

- `03_cuaca_longsor.py` menyusun himpunan kasus beserta rujukannya dan mengambil data cuacanya. Tidak ada perbandingan kasus dengan rujukan di skrip ini. Data utama adalah arsip ECMWF IFS 9 km dari Open-Meteo, sumber yang sama dengan prakiraan di aplikasi. Kuota gratisnya 10.000 per hari dan 5.000 per jam, dan tiap rentang hari di satu titik berbobot 1, jadi langkah `ifs` dijalankan beberapa kali (bawaan 4.500 per jalan) dan melanjutkan dari yang sudah tersimpan: bagian `waktu` ±7.600 rentang, bagian `ruang` 6.200. `status` menunjukkan berapa yang sudah ada.
- `04_model_longsor.py` hanya membaca kejadian 3 Feb 2017–2021, membandingkan empat kandidat dengan validasi silang per tahun, dan menulis model terpilih ke `results/longsor_model.json`.
- `05_uji_longsor.py` menilai model beku itu pada kasus dan kontrol RQ-L1 (2022–2025), berdampingan dengan prakiraan bulanan PVMBG, peringatan hujan BMKG, ambang hujan operasional BILEWS, dan aturan SIGAP v0.2, lalu mengulanginya dengan prakiraan 1 dan 2 hari sebelumnya dari ECMWF, GFS, dan JMA.
- `04` dan `05` menolak berjalan sebelum `PROTOKOL_LONGSOR.md` dikomit tanpa perubahan dan commit itu ada di `origin/main`. `05` juga menolak model yang sidiknya tidak cocok dengan isinya.
- `--acak-label` pada `04` dan `05` adalah uji alur: di tiap himpunan satu baris acak dijadikan "kasus", jadi hasilnya tidak bermakna dan ditulis ke `data/longsor/uji_alur/`. AUC-nya harus sekitar 0,5; kalau tidak, ada yang salah di alurnya.

**Hasil RQ-L2 dan RQ-L3 (7 Des 2026).** Model dibekukan dari 1.345 kejadian 2017–2021 ([`results/longsor_pengembangan.md`](results/longsor_pengembangan.md)), lalu diuji satu kali pada 294 kejadian 2022–2025 yang tanggalnya pasti ([`results/rq_l23_ringkasan.md`](results/rq_l23_ringkasan.md)). Selang dihitung dengan bootstrap klaster: 294 kasus itu hanya 185 kelompok hari × kab/kota.

- **Model yang terpilih adalah yang paling sederhana:** hujan hari kejadian dan hujan dua hari sebelumnya. Hujan 3–32 hari sebelumnya dan kelembapan tanah tidak menambah apa-apa, baik di validasi silang maupun di data uji.
- **Lebih baik dari produk resmi dalam soal "kapan".** Terhadap tanggal yang sama di bulan lain, AUC SIGAP-L 0,724, potensi bulanan PVMBG 0,562, dan peringatan hujan BMKG 0,575. Selisihnya 0,162 [0,097; 0,224] dan 0,150 [0,005; 0,278] (selang 97,5%). Selisih terhadap BMKG lolos tipis dengan bootstrap klaster; dengan bobot yang sama per klaster selangnya [0,147; 0,266].
- **Bisa membedakan hari di dalam bulan yang sama:** AUC 0,716 [0,660; 0,763]. Produk bulanan tidak bisa melakukan ini menurut rancangannya, dan peringatan dasarian BMKG mendapat 0,525.
- **Bertahan sebagai prakiraan.** Untuk 110 kejadian sejak Februari 2024, AUC di dalam bulan 0,788 dengan arsip, 0,769 dengan prakiraan ECMWF sehari sebelumnya, dan 0,803 dua hari sebelumnya. Dengan GFS 0,714 dan 0,756, dengan JMA 0,734 dan 0,728.
- **Tidak lebih baik dari hujan sehari saja.** Selisih terhadap skor "hujan hari itu" −0,011 [−0,048; 0,028]. Jadi nilainya datang dari pembaruan harian dengan data hujan terbuka, bukan dari kerumitan modelnya.
- **Dengan hujan satelit IMERG hasilnya lebih tinggi:** 0,745 di dalam bulan dan 0,792 terhadap bulan lain. Ambang operasional BILEWS pada data yang sama: POD 0,45 dengan POFD 0,09; level pemicu SIGAP-L ≥ 1: POD 0,55 dengan POFD 0,12.
- **Aturan aplikasi.** Aturan v0.2 hanya memberi indikasi pada 3% hari kejadian. Aturan v1 (level pemicu SIGAP-L × kelas bahaya) memberi indikasi pada 22% hari kejadian dan 8–9% hari rujukan.
- **Soal "di mana", pemicu hujan saja lemah** (tahap ruang, dihitung 7 Des 2026 setelah cuaca titik kontrol selesai diunduh; semua angka tahap temporal terulang persis). Terhadap titik lain di provinsi yang sama pada hari yang sama, AUC SIGAP-L 0,596 [0,551; 0,644]; terhadap titik lain di kab/kota yang sama 0,544 [0,489; 0,602], selang yang memuat 0,5. Peta kerentanan lebih baik untuk pertanyaan itu: potensi bulanan PVMBG 0,636 dan ZKGT 0,660 terhadap titik seprovinsi, dan selisih SIGAP-L terhadap ZKGT −0,064 [−0,118; −0,003]. Dengan hujan IMERG, SIGAP-L mendapat 0,683 terhadap titik seprovinsi dan 0,556 terhadap titik sekab/kota. Jadi pemicu menjawab "kapan" dan peta bahaya menjawab "di mana"; itu sebabnya aturan aplikasi v1.0 mengalikan keduanya (0,563 terhadap titik seprovinsi, dibanding 0,507 untuk v0.2).

![AUC berpasangan delapan skor pada kejadian 2022–2025, dua panel. Terhadap hari lain di bulan yang sama: SIGAP-L 0,716, peringatan hujan BMKG 0,525, potensi bulanan PVMBG 0,5 menurut rancangan. Terhadap tanggal yang sama di bulan lain: SIGAP-L 0,724, BMKG 0,575, PVMBG 0,562.](results/rq_l23_auc.png)

Gambar dibuat `07_gambar_longsor.py` dari `results/rq_l23_ringkasan.csv`; versi berbahasa Inggris untuk makalah ada di `results/rq_l23_auc_en.png`, dan versi dengan hujan IMERG di `results/rq_l23_auc_imerg.png` dan `rq_l23_auc_imerg_en.png`.

**Peta kejadian.** `13_peta_longsor.py` menggambar lokasi kejadian yang dipakai ketiga analisis: 1.345 kejadian untuk menaksir model, 294 untuk mengujinya, dan 109 episode berita 2026 untuk memeriksa prakiraan terekam (satu titik per kab/kota, karena berita hanya menyebut kab/kotanya). Versi berbahasa Inggris untuk makalah ada di `results/peta_longsor_en.png`. Batas provinsi diambil dari database pada jalan pertama, lalu disimpan di `data/cache/peta/`.

![Tiga peta Indonesia. Atas: 1.345 kejadian longsor Februari 2017 sampai 2021 yang dipakai menaksir model, paling rapat di Jawa dan pantai barat Sumatra. Tengah: 294 kejadian 2022 sampai 2025 yang dipakai menguji model. Bawah: 109 episode berita Oktober dan November 2026 yang dipakai memeriksa prakiraan terekam, satu titik per kab/kota dengan ukuran menurut jumlah episodenya, di 64 kab/kota.](results/peta_longsor.png)

**Verifikasi pada prakiraan yang terekam (RQ-L4).** RQ-L3 memakai hujan dari arsip dan prakiraan lama yang diunduh belakangan. RQ-L4 memakai yang direkam saat itu juga: sejak 1 Oktober 2026 perekam menyimpan prakiraan hujan tiap siklus model di semua titik pantau, dan sejak 26 September judul berita longsor. Rencananya dikunci di [`PROTOKOL_LONGSOR_PROSPEKTIF.md`](PROTOKOL_LONGSOR_PROSPEKTIF.md).

- Kejadian 2026 disusun dari arsip berita (`sigap_riset/berita.py`): judul berlabel kejadian, tanpa kata imbauan, berita lanjutan, dan longsoran galian; satu kab/kota per judul; sekurangnya dua penerbit berbeda pada hari yang sama. Hasilnya 109 episode berawal 3 Oktober–30 November 2026 di 64 satuan wilayah.
- Skor dihitung ulang dari hujan terarsip dengan cara yang sama seperti aplikasi (`sigap_riset/indikasi.py`). Level yang dihitung ulang sama dengan level yang tersimpan di semua 273.448 sel kab/kota × hari dari 133 siklus Oktober–November, dan dengan siklus pertama yang direkam di bawah aturan v1.0.
- Pembandingnya kab/kota yang sama pada hari lain di bulan yang sama yang tidak ada berita longsornya, jadi liputan berita yang tidak merata antarwilayah tidak ikut menentukan hasil.
- Kendali negatif (tanggal kejadian diacak 200 kali) memberi AUC 0,498, sesuai yang diharapkan dari data tanpa hubungan.
- Daftar kejadian perlu diaudit tangan: `results/rq_l4_audit.csv` memuat ke-109 episode dalam urutan acak, tanpa skor. Langkah `inventaris` juga menulis formulirnya ke `data/prospektif/rq_l4_audit.html` (`sigap_riset/formulir_audit.py`): tiap judul berita bisa diklik, penilaian diisi di sebelahnya dan tersimpan di peramban, lalu tombol unduh menulis CSV berbentuk sama untuk menggantikan lembar itu. Setelah lembar itu diisi, `uji` dijalankan ulang untuk menambahkan ketepatan daftar kejadian.
- Bulan-bulan sejak Desember 2026 (bagian B) diuji dengan cara yang sama setelah tiap bulan lengkap, paling cepat 3 Januari 2027.

**Hasil RQ-L4 bagian A (7 Des 2026).** Uji dijalankan satu kali setelah protokol dan daftar kejadian dikunci (commit `03f8b25b7`). Dari 109 episode, 101 punya jendela rujukan; kasus-kasus itu berawal pada 45 tanggal berbeda, dan selang dihitung dengan bootstrap klaster per tanggal. Tabel lengkap ada di [`results/rq_l4_ringkasan.md`](results/rq_l4_ringkasan.md), skor tiap kasus di `results/rq_l4_kasus.csv`.

| Skor (prakiraan yang tersedia ±10 jam sebelum jendela) | AUC berpasangan [selang 95%] |
|---|---|
| Pemicu SIGAP-L (skor) | 0,721 [0,620; 0,802] |
| Hujan 1 hari (prakiraan) | 0,659 [0,566; 0,744] |
| Level aturan v1.0 | 0,634 [0,562; 0,696] |
| Level aturan v0.2 | 0,533 [0,498; 0,572] |
| Peringatan hujan BMKG (CEWS), 74 kasus | 0,472 [0,417; 0,523] |

![AUC berpasangan pada prakiraan yang terekam Oktober–November 2026, dua panel bersusun pada satu sumbu. Atas, dengan prakiraan yang tersedia 10 jam sebelum jendela: pemicu SIGAP-L 0,721, hujan 1 hari 0,659, aturan aplikasi v1.0 0,634, aturan v0.2 0,533, peringatan hujan BMKG 0,472. Bawah, pemicu SIGAP-L menurut waktu terbit: 0,689 pada 46 jam sebelum jendela, 0,684 pada 34 jam, 0,678 pada 22 jam, 0,721 pada 10 jam, dan 0,709 dua jam setelah jendela mulai.](results/rq_l4_auc.png)

Gambar dibuat `07_gambar_longsor.py --rq l4` dari `results/rq_l4_ringkasan.csv`; versi berbahasa Inggris untuk makalah ada di `results/rq_l4_auc_en.png`.

- **H4a terdukung**: AUC pemicu di atas 0,5 pada kedua cara klaster (per tanggal [0,620; 0,802], per provinsi × bulan [0,651; 0,798]).
- **H4b terdukung**: level v1.0 membedakan lebih baik daripada level v0.2, selisih 0,101 [0,036; 0,158] dan [0,054; 0,148].
- Aturan v1.0 berlevel Waspada ke atas di 45,5% jendela kasus dan 25,8% jendela rujukan (Siaga ke atas: 19,8% dan 8,7%); aturan v0.2 di 11,9% dan 5,2%. Dari semua jendela dua hari di semua kab/kota, v1.0 menyala di 20,9% dan v0.2 di 3,7%.
- Menurut waktu terbit: 0,709 untuk siklus yang tersedia ketika jendela baru mulai, 0,721 pada terbitan utama, lalu 0,678, 0,684, dan 0,689 untuk siklus yang tersedia 22, 34, dan 46 jam sebelum jendela.
- Dengan prakiraan, pemicu lebih baik daripada hujan 1 hari saja (selisih 0,062 [0,006; 0,116]). Ini bukan hipotesis yang ditetapkan sebelumnya, dan uji dengan hujan arsip (RQ-L3) tidak menunjukkannya.
- Sensitivitas: 0,659 bila satu penerbit sudah cukup (210 kasus), 0,695 bila perlu tiga penerbit (71 kasus), 0,738 dengan jeda episode 7 hari, 0,649 dengan jendela 1 hari dan 0,682 dengan jendela 3 hari, 0,677 bila tiap tanggal diberi bobot sama; Oktober 0,787 dan November 0,678; Jawa 0,779, Sumatra 0,687, Bali dan Nusa Tenggara 0,625 [0,458; 0,778] (16 kasus). Batas bawah selang di atas 0,5 di semuanya kecuali yang terakhir.
- Yang masih kurang: audit tangan daftar kejadian (belum diisi), dan uji pada bulan-bulan ketika v1.0 sudah berjalan di aplikasi (bagian B). Untuk Oktober–November level v1.0 dihitung ulang dari prakiraan yang terekam saat itu.

**Pembanding tambahan (protokol versi 1.1, 13 Des 2026).** Pemicu SIGAP-L pada dasarnya skor hujan tiga hari, sedangkan pembanding hujan di uji di atas hanya hujan satu hari. Setelah hasil bagian A terbit, tiga pembanding dihitung pada data yang sama: jumlah hujan tiga hari biasa, hujan efektif tiga hari cara BILEWS, dan ambang operasional BILEWS yang direkonstruksi pada prakiraan ini. Angkanya eksploratif dan tercatat di protokol bagian 10.1. Versi 1.1 terkunci pada 20 Des 2026 (commit `6d3dad1a2`); sesudah itu langkah `pembanding` menuliskannya ke [`results/rq_l4_pembanding.md`](results/rq_l4_pembanding.md), dengan skor tiap kasus di `results/rq_l4_pembanding_kasus.csv`. AUC, selisih, dan hitungan pada frekuensi yang sama di berkas itu sama dengan yang tercatat di protokol.

- AUC jumlah hujan tiga hari biasa 0,734 [0,630; 0,815], AUC skor pemicu 0,721, selisihnya −0,013 [−0,041; 0,016]; hujan efektif BILEWS 0,720. Tidak ditemukan perbedaan di antara ketiganya, dan urutan skornya hampir sama (korelasi peringkat 0,98 di semua 28.851 jendela). Jadi tidak ada tanda bahwa bentuk atau koefisien SIGAP-L menambah sesuatu di atas hujan tiga hari itu sendiri. "Tidak ditemukan perbedaan" belum berarti setara: kesetaraan baru boleh disimpulkan dari bagian B, dengan batas ±0,05 yang ditetapkan di protokol.
- Pada frekuensi menyala yang sama dengan level Waspada v1.0 (20,9% dari semua jendela), level v1.0 menyala di 46 dari 101 jendela kasus, jumlah hujan tiga hari di 47, dan hujan satu hari di 36.
- Ambang operasional BILEWS yang direkonstruksi menyala di 10,2% jendela dan di 24 dari 101 jendela kasus. Skor pemicu pada frekuensi yang sama menyala di 25. Jadi tangkapan v1.0 yang lebih banyak (46) datang bersama frekuensi menyala yang dua kali lipat; pada frekuensi yang sama tidak terlihat bedanya. Rekonstruksi ini bukan penilaian atas sistem BILEWS yang berjalan.
- Untuk bagian B semua pembanding itu, ambang bekunya, dan cara bacanya ditetapkan sebelum daftar kejadian Desember disusun. Hasil uji bagian A tidak berubah oleh langkah `pembanding`, dan `tests/test_regresi_prakiraan.py` memeriksanya terhadap arsip yang sebenarnya.

**Verifikasi indikasi banjir pada prakiraan yang terekam (RQ-F).** Sampai aturan v1.0, indikasi banjir di aplikasi adalah aturan awal: kategori hujan harian BMKG (≥ 50, 100, 150 mm) × kelas bahaya banjir InaRISK. RQ-F memakai rancangan dan kode RQ-L4 untuk menguji dua hal pada banjir Oktober–November 2026: apakah pemicu SIGAP-L, tanpa dilatih ulang, membedakan hari banjir dari hari lain di kab/kota yang sama (HFa), dan apakah calon aturan banjir yang memakai pemicu itu lebih baik daripada aturan yang berjalan (HFb). Rencananya dikunci di [`PROTOKOL_BANJIR.md`](PROTOKOL_BANJIR.md) sebelum uji dijalankan; di bagian ini "aturan yang berjalan" berarti aturan awal itu dan "calon aturan" berarti aturan yang sejak v1.1 berjalan di aplikasi.

- Berita banjir baru direkam perekam sejak Desember 2026 (sumber `berita-banjir`). Untuk Oktober–November judulnya diambil mundur dari Google News dengan `recorder/scripts/berita-mundur.js` pada 7 Des 2026 dan dibekukan di `results/rq_f_berita.jsonl.gz` (6.960 judul). Hasil pencarian untuk hari yang sama bisa berubah, jadi analisis selalu membaca berkas beku itu.
- Berita yang diambil mundur kebanyakan hanya bertanggal. Pada 367 judul yang juga terekam langsung dengan jam terbitnya, cap tanggalnya sama dengan tanggal terbit WIB pada 355 (96,7%); angka itu dihitung ulang oleh langkah `inventaris` dan tercatat di `results/rq_f_inventaris.json`.
- Aturan baca judul sama dengan RQ-L4, dengan tambahan untuk banjir: tanda berita lanjutan yang khas banjir (surut, posko, penanganan, normalisasi, bantuan bagi korban), yang bukan banjir hujan (rob, lahar, tambang terendam, kiasan), nama kab/kota yang sebenarnya nama sungai atau danau ("Sungai Kapuas"), dan singkatan kabupaten ("Tapteng"). Hasilnya 115 episode berawal 3 Oktober–30 November 2026 di 73 satuan wilayah; 111 punya jendela rujukan.
- Skor dihitung di titik pantau banjir tiap kab/kota. Level banjir yang dihitung ulang sama dengan level yang tersimpan di semua 273.448 sel kab/kota × hari dari 133 siklus. Tanpa dihubungkan dengan kejadian, aturan yang berjalan menyala di 0,7% kab/kota pada hari prakiraan pertama dan calon aturan di 13,5%.
- Pembanding tambahan: persentil ke-90 hujan harian dari 51 anggota ensemble ECMWF yang direkam sekitar pukul 15.00 WIB sehari sebelum jendela (`sigap_riset/ensemble.py`).
- Kendali negatif (tanggal kejadian diacak 200 kali) memberi AUC 0,500.
- 24 dari 115 episode banjir bertepatan dengan episode longsor RQ-L4 di satuan wilayah yang sama (awal berselang paling banyak 2 hari); analisis sensitivitas melaporkan hasil tanpa episode itu.
- Bila HFa dan HFb keduanya terdukung, calon aturan dipasang di aplikasi sebagai aturan banjir berikutnya; bila tidak, aturan banjir tidak diubah (protokol bagian 8).
- Daftar kejadian perlu diaudit tangan seperti RQ-L4: `results/rq_f_audit.csv`, dengan formulirnya di `data/prospektif/rq_f_audit.html`.
- Bulan-bulan sejak Desember 2026 (bagian B) memakai rekaman langsung. Sebelum inventaris bagian B, hari-hari antara 3 Desember dan hari pertama rekaman langsung diisi mundur: `node recorder/scripts/berita-mundur.js --dari 2026-12-03 --sampai <hari terakhir sebelum rekaman langsung penuh> --keluar research/data/arsip-mundur`.

**Hasil RQ-F bagian A (7 Des 2026).** Uji dijalankan satu kali setelah protokol, daftar kejadian, dan berkas berita dikunci (commit `516562b00`). Dari 115 episode, 111 punya jendela rujukan; kasus-kasus itu berawal pada 44 tanggal berbeda. Tabel lengkap ada di [`results/rq_f_ringkasan.md`](results/rq_f_ringkasan.md), skor tiap kasus di `results/rq_f_kasus.csv`.

| Skor (prakiraan yang tersedia ±10 jam sebelum jendela) | AUC berpasangan [selang 95%] |
|---|---|
| Pemicu SIGAP-L di titik banjir (skor) | 0,674 [0,565; 0,765] |
| Hujan 1 hari (prakiraan) | 0,699 [0,605; 0,784] |
| Ensemble ECMWF, persentil ke-90 hujan 1 hari | 0,649 [0,551; 0,735] |
| Level calon aturan banjir (aturan aplikasi sejak v1.1) | 0,596 [0,531; 0,660] |
| Level aturan banjir yang berjalan (sampai v1.0) | 0,523 [0,500; 0,548] |
| Peringatan hujan BMKG (CEWS), 82 kasus | 0,495 [0,441; 0,549] |

![AUC berpasangan untuk banjir pada prakiraan yang terekam Oktober–November 2026, dua panel bersusun pada satu sumbu. Atas, dengan prakiraan yang tersedia 10 jam sebelum jendela: pemicu SIGAP-L di titik banjir 0,674, hujan 1 hari 0,699, ensemble ECMWF persentil ke-90 0,649, calon aturan banjir 0,596, aturan banjir yang berjalan 0,523, peringatan hujan BMKG 0,495. Bawah, pemicu SIGAP-L menurut waktu terbit: 0,688 pada 46 jam sebelum jendela, 0,687 pada 34 jam, 0,657 pada 22 jam, 0,674 pada 10 jam, dan 0,694 dua jam setelah jendela mulai.](results/rq_f_auc.png)

Gambar dibuat `15_gambar_prakiraan.py --rq f` dari `results/rq_f_ringkasan.csv`; versi berbahasa Inggris untuk makalah ada di `results/rq_f_auc_en.png`.

- **HFa terdukung**: AUC pemicu di atas 0,5 pada kedua cara klaster (per tanggal [0,565; 0,765], per provinsi × bulan [0,579; 0,792]).
- **HFb terdukung**: level calon aturan membedakan lebih baik daripada level aturan yang berjalan, selisih 0,074 [0,015; 0,130] dan [0,031; 0,119].
- **Keputusan menurut protokol bagian 8**: calon aturan dipasang di aplikasi sebagai aturan banjir v1.1 (`recorder/src/lib/rules.json`): level banjir = tingkat pemicu × kelas bahaya banjir, dengan koefisien, ambang, dan matriks yang sama seperti longsor. Level longsor tidak berubah di v1.1. Untuk siklus yang direkam sejak itu, level banjir terarsip adalah level aturan baru, dan hitung ulang mencocokkannya menurut versi aturan tiap siklus (`indikasi.KOLOM_ARSIP`).
- Aturan yang berjalan hampir tidak pernah menyala: Waspada ke atas di 5,4% jendela kasus dan 0,9% jendela rujukan, dan di 0,7% dari semua jendela dua hari. Calon aturan berlevel Waspada ke atas di 53,2% jendela kasus dan 38,7% jendela rujukan (Siaga ke atas: 18,9% dan 8,7%), dan di 16,8% dari semua jendela dua hari.
- **Pemicu tidak lebih baik daripada hujan 1 hari saja** (selisih −0,025 [−0,082; 0,034]) dan tidak berbeda dari persentil ke-90 ensemble (0,016 [−0,056; 0,100]). Terhadap CEWS selisihnya 0,193 [0,070; 0,314] pada 82 kasus. Jadi yang didukung uji ini adalah mengganti aturan yang hampir tidak pernah menyala, bukan bahwa pemicu ini skor banjir terbaik.
- **Hasilnya tidak merata.** Jawa 0,917 [0,810; 0,980] (29 kasus); Sumatra, tempat 68 dari 111 kasus berada, 0,583 [0,439; 0,723], selang yang memuat 0,5. Pada 23 episode yang bertepatan dengan episode longsor RQ-L4 AUC-nya 0,873; tanpa episode itu 0,622 [0,493; 0,733], juga memuat 0,5. Sebagian besar sinyalnya datang dari musim hujan yang sama dengan yang sudah dihitung RQ-L4, jadi ini bukan bukti yang berdiri sendiri.
- Menurut waktu terbit: 0,694 untuk siklus yang tersedia ketika jendela baru mulai, 0,674 pada terbitan utama, lalu 0,657, 0,687, dan 0,688 untuk siklus yang tersedia 22, 34, dan 46 jam sebelum jendela.
- Sensitivitas lain: 0,660 bila satu penerbit sudah cukup (237 kasus), 0,693 bila perlu tiga penerbit (72 kasus), 0,702 dengan jeda episode 7 hari, 0,688 dengan jendela 1 hari dan 0,672 dengan jendela 3 hari; Oktober 0,750 dan November 0,641; banjir bandang 0,671 [0,449; 0,856] (18 kasus) dan selebihnya 0,675. Kendali negatif 0,500.
- Jejak aturan baru pada arsip, tanpa dihubungkan dengan kejadian: di jendela 3 hari yang ditampilkan aplikasi, rata-rata 20% kab/kota berlevel Waspada ke atas per siklus (aturan lama 1,3%), 5% Siaga ke atas, 0,5% Awas; paling banyak 52% (121 siklus Oktober–November 2026; November saja 29%).
- Dua hal yang berubah untuk hari tunggal: hujan ekstrem sesudah dua hari kering tidak lagi memberi indikasi banjir (150 mm sesudah 0 mm tetap Normal, dulu Awas di zona banjir tinggi; indikasi hujan lebatnya tetap Awas), dan 160 mm sesudah 12 mm di zona banjir tinggi menjadi Siaga, bukan Awas.
- Yang masih kurang: audit tangan daftar kejadian (belum diisi), dan uji pada bulan-bulan ketika aturan v1.1 sudah berjalan di aplikasi (bagian B, paling cepat 3 Januari 2027).
- Protokol versi 1.1 (13 Des 2026) menambah jumlah hujan tiga hari di titik pantau banjir sebagai pembanding, dengan cara baca yang sama seperti RQ-L4 dan perbandingan pada frekuensi menyala yang sama dengan level Waspada. Ambang BILEWS tidak dipakai untuk banjir: itu ambang longsor. Hasilnya ada di paragraf berikut.

**Pembanding tambahan RQ-F (protokol versi 1.1, dihitung 20 Des 2026).** Ketika versi 1.1 ditulis, jumlah hujan tiga hari belum dihitung pada kejadian banjir mana pun. Versi itu terkunci pada 20 Des 2026 (commit `ddd9b51a9`), dan sesudahnya langkah `pembanding --bahaya banjir` dijalankan untuk pertama kali. Angkanya retrospektif: pembanding dan cara bacanya ditetapkan sebelum dihitung, tetapi pada data yang hasil utamanya sudah diketahui dan sesudah pembanding yang sama terlihat untuk longsor. Tabel lengkap ada di [`results/rq_f_pembanding.md`](results/rq_f_pembanding.md), skor tiap kasus di `results/rq_f_pembanding_kasus.csv`.

- AUC jumlah hujan tiga hari 0,648 [0,551; 0,739], di samping pemicu 0,674 dan hujan satu hari 0,699. Pemicu dikurangi jumlah tiga hari 0,026 [−0,028; 0,083] (klaster provinsi × bulan [−0,013; 0,055]); jumlah tiga hari dikurangi hujan satu hari −0,051 [−0,122; 0,018] ([−0,110; 0,021]). Pada keduanya tidak ditemukan perbedaan. Pada longsor selisih yang kedua itu 0,075 [0,006; 0,135] (eksploratif); pada banjir keuntungan dari menjumlahkan tiga hari tidak terlihat.
- Pada frekuensi menyala yang sama dengan level Waspada aturan banjir (16,8% dari semua jendela), level itu menyala di 59 dari 111 jendela kasus, jumlah hujan tiga hari (≥ 53,5 mm) di 61, dan hujan satu hari (≥ 21,3 mm) di 50. Di jendela rujukan urutannya sama (38,7%, 40,1%, dan 30,4%), sehingga selisih jendela kasus dan jendela rujukan hampir sama untuk ketiganya: 0,145, 0,149, dan 0,146.
- Skor pemicu pada ambang setaranya menyala di 59 jendela kasus yang sama dengan level aturan. Itu sudah disebut di protokol bagian 10: hampir semua titik pantau banjir berkelas bahaya tinggi, jadi level Waspada praktis sama dengan tingkat pemicu pertama.
- Menurut waktu terbit, AUC jumlah hujan tiga hari 0,680 untuk siklus yang tersedia ketika jendela baru mulai, 0,648 pada terbitan utama, lalu 0,623, 0,660, dan 0,648 untuk siklus yang tersedia 22, 34, dan 46 jam sebelum jendela.
- "Tidak ditemukan perbedaan" belum berarti setara. Bacaan kesetaraan (batas ±0,05) hanya berlaku untuk bagian B.
- Langkah itu dijalankan dua kali berturut-turut; keempat tabel CSV (longsor dan banjir) sama byte demi byte.

**Verifikasi indikasi hujan lebat terhadap hujan terukur di stasiun (RQ-H).** Indikasi hujan lebat di aplikasi adalah kategori hujan harian BMKG (≥ 50, 100, 150 mm) dari prakiraan hujan tertinggi di titik-titik pantau kab/kota. Ambang itu disusun untuk hujan penakar, sedangkan prakiraannya rata-rata sel model 9 km. RQ-H membandingkannya dengan hujan yang benar-benar terukur: hujan penakar 24 jam di stasiun BMKG, dari laporan SYNOP yang direkam perekam sejak 10 November 2026. Rencananya dikunci di [`PROTOKOL_HUJAN.md`](PROTOKOL_HUJAN.md) sebelum prakiraan pada hari hujan lebat dibandingkan dengan hari lain.

- Pengamatan: laporan jam 00 UTC tiap stasiun memuat hujan dari pukul 07.00 WIB sampai 07.00 WIB keesokan harinya (`sigap_riset/synop.py`; urutan bacanya sama dengan pembaca perekam). Kejadian = hari-stasiun dengan hujan terukur ≥ 50 mm. Bagian A: 1.175 hari-stasiun di 56 stasiun, satu per kab/kota, pada hari hujan 10–30 November 2026; 46 di antaranya kejadian, di 26 stasiun.
- Prakiraan: hujan harian tertinggi di antara titik pantau kab/kota stasiun itu, dari siklus yang tersedia sekitar pukul 13.40 WIB sehari sebelumnya (17 jam sebelum periode pengamatan mulai). Level hujan lebat yang dihitung ulang sama dengan level terarsip di semua 273.448 sel kab/kota × hari.
- Ukuran utama: AUC di dalam stasiun, yaitu hari hujan lebat dibanding hari lain di stasiun yang sama, supaya perbedaan iklim antarstasiun tidak ikut menentukan hasil. Selang dihitung dengan dua bootstrap klaster (per hari dan per stasiun), dan HHa hanya terdukung bila batas bawah keduanya di atas 0,5.
- Kendali negatif (hujan terukur diacak antarhari di dalam tiap stasiun, 200 kali) memberi AUC 0,497.
- Bagian A tidak mengubah apa pun di aplikasi. Ia membekukan satu ambang calon untuk level Waspada di `results/rq_h_ambang.json`. Ambang itu diuji pada hari hujan Desember 2026 (bagian B, paling cepat 3 Januari 2027), dan ambang di aplikasi hanya diganti bila di bagian B HHa dan HHb (PSS ambang calon lebih tinggi daripada PSS ambang 50 mm) keduanya terdukung.

**Hasil RQ-H bagian A (7 Des 2026).** Uji dijalankan satu kali setelah protokol dan tabel pengamatan dikunci (commit `d2a55b22f`). Tabel lengkap ada di [`results/rq_h_ringkasan.md`](results/rq_h_ringkasan.md), hujan terukur dan skor tiap hari-stasiun di `results/rq_h_hari_stasiun.csv`.

| Skor (prakiraan yang tersedia ±17 jam sebelum hari hujan) | AUC di dalam stasiun [selang 95%, klaster hari] | Selang, klaster stasiun |
|---|---|---|
| Prakiraan hujan tertinggi di titik pantau kab/kota | 0,571 [0,484; 0,653] | [0,488; 0,656] |
| Prakiraan hujan di titik pantau terdekat dari stasiun | 0,521 [0,426; 0,610] | [0,443; 0,603] |
| Level indikasi hujan lebat (0–3) | 0,501 [0,486; 0,524] | [0,487; 0,523] |
| Ensemble ECMWF, persentil ke-90 | 0,451 [0,356; 0,555] | [0,372; 0,510] |
| Ensemble ECMWF, peluang hujan ≥ 50 mm | 0,497 [0,439; 0,557] | [0,447; 0,551] |
| Peringatan hujan BMKG (CEWS) | 0,482 [0,456; 0,516] | [0,456; 0,500] |

![AUC di dalam stasiun untuk hari hujan lebat di stasiun BMKG, 10–30 November 2026, dua panel bersusun pada satu sumbu. Atas, dengan prakiraan yang tersedia 17 jam sebelum hari hujan: hujan prakiraan tertinggi kab/kota 0,571, titik terdekat 0,521, ensemble ECMWF persentil ke-90 0,451, ensemble peluang 50 mm ke atas 0,497, level indikasi hujan lebat aplikasi 0,501, peringatan hujan BMKG 0,482. Bawah, hujan prakiraan tertinggi kab/kota menurut waktu terbit: 0,556 pada 53 jam sebelum hari hujan, 0,583 pada 41 jam, 0,546 pada 29 jam, 0,571 pada 17 jam, dan 0,620 pada 5 jam. Hampir semua selang memuat 0,5.](results/rq_h_auc.png)

- **HHa tidak terdukung.** AUC di dalam stasiun 0,571, tetapi batas bawah selangnya di bawah 0,5 pada kedua cara klaster. Dengan 46 kejadian dalam 21 hari, data ini belum cukup untuk mengatakan bahwa prakiraan membedakan hari hujan lebat di stasiun, dan belum cukup juga untuk mengatakan tidak.
- **Indikasi yang berjalan hampir tidak pernah tepat.** Dengan ambang 50 mm, indikasi menyala pada 15 hari-stasiun, sepertiga sesering hujan lebat terukur (bias frekuensi 0,33 [0,18; 0,52]). Hanya 1 dari 46 kejadian yang didahului indikasi (POD 0,02 [0,00; 0,07]), dan 14 dari 15 indikasi tidak diikuti hujan lebat terukur (FAR 0,93 [0,77; 1,00]). PSS 0,01 [−0,02; 0,06].
- **Ambang calon 37,5 mm** [35,0; 42,4]: nilai prakiraan yang dilampaui sesering hujan lebat terukur. Pada data yang sama ia memberi 47 indikasi dengan 5 yang tepat (POD 0,11, FAR 0,89, PSS 0,07 [−0,02; 0,17]). Angka itu ditaksir dari data yang juga dipakai menaksir ambangnya, jadi bukan hasil uji. Menyamakan frekuensi tidak membuat indikasinya jatuh di hari yang benar.

![Bagian hari-stasiun yang hujan hariannya sekurangnya sebesar suatu nilai, sumbu tegak logaritmik, 10–30 November 2026. Hujan terukur di penakar ≥ 50 mm pada 3,9% hari-stasiun; prakiraan tertinggi kab/kota ≥ 50 mm hanya pada 1,3%, dan baru menyamai 3,9% pada ambang 37,5 mm. Prakiraan ≥ 80 mm hanya muncul pada 2 hari-stasiun, sedangkan hujan terukur ≥ 80 mm ada pada 16 dan mencapai 161 mm.](results/rq_h_frekuensi.png)

Kedua gambar dibuat `15_gambar_prakiraan.py --rq h`; versi berbahasa Inggris untuk makalah ada di `results/rq_h_auc_en.png` dan `results/rq_h_frekuensi_en.png`.

- Skor lain tidak lebih baik: titik pantau terdekat 0,521, kedua skor ensemble 0,451 dan 0,497, CEWS 0,482. AUC gabungan (semua stasiun dicampur) untuk prakiraan tertinggi 0,644 [0,548; 0,729]; ukuran itu ikut menghitung kemampuan membedakan stasiun basah dari stasiun kering (0,58 pada data teracak), jadi bukan ukuran utama.
- Menurut waktu terbit: 0,620 [0,500; 0,731] untuk siklus yang tersedia 5 jam sebelum periode pengamatan, 0,571 pada terbitan utama, lalu 0,546, 0,583, dan 0,556 untuk 29, 41, dan 53 jam.
- Sensitivitas. Batas bawah selang di atas 0,5 pada kedua cara klaster hanya di tiga baris: kejadian ≥ 20 mm (159 kejadian) 0,564 [0,516; 0,612]; prakiraan tertinggi dari hari itu dan hari berikutnya 0,584 [0,501; 0,655]; dan Kalimantan 0,719 [0,527; 0,888] (10 kejadian). Selebihnya: kejadian ≥ 100 mm (9 kejadian) 0,711 [0,477; 0,915]; stasiun dengan titik pantau dalam 10 km 0,604 [0,494; 0,697]; Sumatra 0,529 [0,384; 0,659] (23 kejadian).
- Batasan: penakar mengukur satu titik, sedangkan titik pantau terdekat berjarak median 6 km dari stasiun (paling jauh 85 km); periode pengamatan 07.00–07.00 WIB tidak sama dengan hari kalender prakiraan; hanya 56 dari 514 kab/kota yang punya stasiun dengan laporan terarsip; hujan ≥ 100 mm hanya terukur pada 9 hari-stasiun, jadi level Siaga dan Awas tidak bisa dinilai.
- Yang masih kurang: uji ambang calon pada hari hujan Desember 2026 (bagian B). Sampai itu indikasi hujan lebat di aplikasi tetap berlabel belum dikalibrasi.

**Arsip prospektif (Tahap 4).** Perekam di GitHub Actions menyimpan indikasi SIGAP untuk setiap siklus model ECMWF (00Z dan 12Z) ke branch `arsip-data` (`sigap-indikasi/`), lengkap dengan hujan di 3.219 titik pantau, versi aturan, dan hash titik pantau. Commit git memberi cap waktu publik sebelum kejadian, jadi verifikasi musim hujan 2026/27 bisa dilakukan per lead time (tanggal prakiraan − tanggal inisialisasi model), dan indikasi bisa dihitung ulang dengan aturan versi baru pada prakiraan yang sama persis. Waktu terbit peringatan CEWS juga tercatat sampai ±1 jam.

**Latensi (RQ2).** BMKG baru menerbitkan gempa di feed publik beberapa menit setelah kejadian: median 17,1 menit (p90 40,1) untuk 26 gempa dirasakan yang tertangkap server produksi, 13–23 Okt 2026 (laptop, 26 Sep–1 Okt: median 22,6 menit dari 6 gempa). Karena itu latensi dilaporkan dalam dua bagian: jeda sumber (waktu kejadian → muncul di feed, diperkirakan dari event yang tertangkap saat server memantau) dan jeda sistem SIGAP (muncul di feed → tersimpan, paling lama satu interval sinkronisasi, ≤ 60 detik di server). Target "gempa masuk ≤ 2 menit dari kejadian" tidak bisa dicapai sistem mana pun yang memakai feed publik.

**Latensi notifikasi (RQ2).** Dua bagian di atas berhenti saat data tersimpan di server. Bagian ketiga, dari server menyimpan notifikasi sampai datanya tiba di klien lewat aliran notifikasi (`/api/stream`), diukur terhadap server produksi dengan perekam di `e2e/` (cara kerja dan syaratnya di [`e2e/README.md`](../e2e/README.md#latensi-notifikasi)). Perekaman dicicil beberapa sesi, dan berkas hasilnya bertambah tiap sesi; kapan perekam mendengarkan dicatat per sesi di `results/latensi_notifikasi.sesi.csv`. Sesi pertama, 24 Nov 2026 (perekam mendengarkan 16.40–19.51 WIB, 3 jam 10 menit; notifikasi pertama 16.54 WIB, terakhir 19.50 WIB), mencatat 34 notifikasi dalam 13 siaran, semuanya peringatan dini cuaca BMKG. Nomor urutnya tidak terputus (2655–2688), jadi di antara keduanya tidak ada notifikasi yang terlewat. Latensi kirim median 14 ms, persentil ke-90 19 ms, paling lama 28 ms. Waktu bolak-balik ke server 23–25 ms, sehingga ketidakpastian jamnya (paling besar ±13 ms) hampir sebesar nilainya: yang bisa disimpulkan adalah latensi kirim kira-kira sebesar jeda jaringan satu arah, bukan angka pastinya. Selama sesi itu jam laptop perekam bergeser 1,02 ms per menit terhadap jam server (selisih 257 ms → 438 ms dalam 177 menit), jadi selisih jam yang diukur ulang tiap menit tertinggal paling banyak sekitar 1 ms. Pada 19.30 WIB server di-deploy ulang (`8949d1da9` → `47a0caec2`); perekam menyambung lagi sendiri, dan empat notifikasi sesudahnya (13–16 ms) tidak berbeda dari sebelumnya. Gempa dan perubahan level gunung api belum terekam.

**Ketersediaan (RQ2).** Di server yang menyala terus, sinkronisasi gempa BMKG berhasil 14.640 dari 14.640 kali dan semua slot jadwal berjalan, jauh di atas laptop (85,5%, karena laptop sering offline). MAGMA berhasil 77,9%: sejak 21 Okt 04:58Z halaman MAGMA berganti format, sehingga 108 sinkronisasi gagal beruntun sampai server dimatikan. Selama itu status 69 gunung api terakhir tetap dilayani, dan pembacanya diperbaiki untuk halaman baru pada 23 Okt.

**Data gempa dirasakan.** Skrip `10` dan `11` tidak memerlukan database. Keduanya menyiapkan data untuk menguji seberapa tepat sebuah model memperkirakan guncangan di lokasi pengguna; kalibrasi yang dibekukan dari data itu ada di bawah. Rencana ujinya (aturan yang dibandingkan, data pengembangan dan data uji, ukuran, dan syarat kesimpulan) dikunci di [`PROTOKOL_GEMPA.md`](PROTOKOL_GEMPA.md); hitungannya ada di `sigap_riset/zona.py` dan `sigap_riset/intensitas.py`.

- `10_gempa_dirasakan.py` membaca daftar "Dirasakan" BMKG dari arsip perekam (feed BMKG sendiri hanya memuat 15 gempa terakhir), memilih revisi terakhir tiap gempa, lalu memberi koordinat pada tiap nama lokasi dari dua daftar tetap: 514 kab/kota dan GeoNames Indonesia. Aturan pemilihannya ada di `sigap_riset/geokode.py`, dan kolom `kepastian` mencatat aturan mana yang menentukan tiap lokasi. Tempat yang perlu ditinjau tercantum di ringkasan; koreksi tangan ditulis di [`lokasi_manual.csv`](lokasi_manual.csv) (kolom `nama`, `keterangan`, `tempat`, `lat`, `lon`, `presisi`, `catatan`) dan selalu didahulukan.
- `11_usgs_dyfi.py` mengambil laporan guncangan USGS ("Did You Feel It?") untuk gempa M ≥ 5 sejak 2010 yang punya sedikitnya 10 respons: intensitas per kotak 10 km beserta jumlah responsnya. Data ini menutup kekurangan arsip BMKG, yang baru dua bulan dan hampir tidak memuat intensitas V ke atas.
- Untuk himpunan beku yang dirujuk makalah, jalankan `10` dengan `--sampai <tanggal> --commit <hash arsip>` dan `11` dengan `--sampai <tanggal>` yang sama; hash arsip dan sidik berkas GeoNames tercatat di ringkasan.
- Kedua sumber hanya mencatat tempat yang melapor merasakan. Tempat yang tidak disebut belum tentu tidak merasakan, jadi rancangan evaluasinya harus memperhitungkan itu. Seperti RQ-L1, tulis dan komit protokol analisisnya sebelum menghitung hasil model.

**Kalibrasi beku RQ-G (7 Des 2026).** Sesuai `PROTOKOL_GEMPA.md` bagian 5, hubungan intensitas–jarak IPE-ID dan ambang tiap aturan dikalibrasi dari gempa dirasakan sebelum 1 Desember 2026 dan dibekukan di [`results/gempa_model.json`](results/gempa_model.json), sebelum gempa Desember (data uji) disentuh. Laporannya ada di [`results/gempa_kalibrasi.md`](results/gempa_kalibrasi.md). Semua angka di bawah berasal dari data pengembangan dan bukan jawaban pertanyaan utama.

- Data: 204 gempa (21 Sep–30 Nov 2026) dengan 456 laporan lokasi, dari arsip commit `3fe2d94f6be9`.
- Satu lokasi dikoreksi tangan sebelum pembekuan ([`lokasi_manual.csv`](lokasi_manual.csv)): "Boalemo" pada gempa M 5,5 tanggal 25 November. Daftar BMKG untuk gempa itu memuat keenam kab/kota Provinsi Gorontalo, tetapi pencocok otomatis memilih permukiman Bualemo A di Banggai (19 km dari episenter) alih-alih Kabupaten Boalemo (134 km), karena aturannya menyisihkan kandidat yang jauh lebih jauh daripada yang terdekat. Kalibrasi sempat dijalankan sekali sebelum koreksi ini; hasilnya I = 2,569 + 0,412·M − 0,969·log10(R) dengan ambang yang sama, jadi koreksinya hanya menggeser desimal ketiga. Delapan nama lain yang ditandai untuk ditinjau dipakai apa adanya, dan 247 baris lokasi belum diperiksa satu per satu.
- IPE-ID: I = 2,567 + 0,413·M − 0,970·log10(R), bentuk dasar. Suku anelastik hanya memperbaiki galat validasi silang 0,002 MMI, di bawah syarat 0,02.
- Ambang yang menyamai cakupan radius tetap 150 km pada data ini (82,2%): 2,4 untuk IPE-ID dan 1,8 untuk hubungan pustaka (Allen dkk., 2012).
- Arahnya sama dengan kalibrasi sementara 25 November. Untuk gempa M ≥ 5 (27 gempa) IPE-ID menjangkau 98,3% laporan dan radius tetap 46,3%, dengan 34,0 dan 4,8 kab/kota per gempa. Untuk gempa M < 5 (177 gempa) IPE-ID memberi tahu 3,9 kab/kota per gempa dan radius tetap 9,8, dengan cakupan 82,1% dan 95,2%.
- Pada laporan USGS ([`results/gempa_dyfi.md`](results/gempa_dyfi.md); 1.342 kotak dari 284 gempa M ≥ 5) IPE-ID memperkirakan intensitas terlalu rendah: bias −0,88 MMI dan galat mutlak rata-rata 1,01, dibanding 0,68 untuk hubungan pustaka dan 2,98 untuk rantai aturan rujukan; dalam 50 km dari episenter biasnya −1,94. Ini keterbatasan yang sudah ditulis di protokol: IPE-ID dikalibrasi dari laporan berintensitas II–III, jadi ia hubungan zona terasa, bukan penaksir guncangan kuat.
- Sebagai zona pada gempa USGS itu: radius tetap 150 km memuat 44,1% kotak yang merasakan dan 14,4% kotak yang tidak merasakan (7,3 kab/kota per gempa); IPE-ID 93,1% dan 72,3% (67,4 kab/kota per gempa); hubungan pustaka 95,1% dan 78,7% (88,3).
- Uji konfirmatori memakai gempa Desember 2026 dan baru boleh dihitung setelah 3 Januari 2027, dengan arsip yang dibekukan sesudah waktu itu.

**Asisten Tanya SIGAP (RQ-A).** Protokolnya [`PROTOKOL_ASISTEN.md`](PROTOKOL_ASISTEN.md), versi 1.0, dikunci 13 Des 2026 bersama bank 200 pertanyaan uji ([`asisten_bank_uji.json`](asisten_bank_uji.json)): seberapa sering asisten benar tentang fakta terkini bila memakai alat dibanding model yang sama tanpa alat, dan apa yang dilakukannya pada pertanyaan yang tidak bisa dijawab data. Sejak dikunci, pertanyaan uji tidak boleh dipakai untuk memperbaiki petunjuk, alat, atau penilai otomatis. **Hasil uji baru ada bila `results/rq_a_uji.md` sudah dikomit**; angka dari kumpulan pengembangan bukan hasil.

Asisten diuji pada salinan basis data yang dibekukan, dengan "waktu sekarang" yang ditetapkan (waktu T), supaya kunci jawabannya bisa dihitung ulang. Dari PowerShell di root repo, dengan cadangan produksi 26 Nov 2026 sebagai contoh:

```powershell
# 1. Pulihkan cadangan ke basis data evaluasi (namanya harus diawali sigap_eval), lalu samakan skemanya.
docker exec gis-bencana-alam-db-1 createdb -U sigap sigap_eval_dev
docker cp sigap-produksi-2026-11-26.dump gis-bencana-alam-db-1:/tmp/sigap-eval.dump
docker exec gis-bencana-alam-db-1 pg_restore -U sigap -d sigap_eval_dev --no-owner --no-privileges /tmp/sigap-eval.dump
$env:DATABASE_URL = 'postgres://sigap:sigap@localhost:5433/sigap_eval_dev'
npm.cmd --prefix server run migrate

# 2. Isi bank pertanyaan dan hitung kuncinya pada waktu T (sesaat sesudah sinkronisasi terakhir di cadangan itu).
npm.cmd --prefix server run asisten:uji -- siapkan --kumpulan pengembangan --waktu 2026-11-26T12:55:10Z --cadangan ../sigap-produksi-2026-11-26.dump

# 3. Jalankan tiap kondisi. K1 dan K0 memakai kunci SEA-LION yang sama, jadi berurutan; bisa dihentikan dan dilanjutkan.
npm.cmd --prefix server run asisten:uji -- jalankan --kumpulan pengembangan --kondisi K1
npm.cmd --prefix server run asisten:uji -- jalankan --kumpulan pengembangan --kondisi K0
npm.cmd --prefix server run asisten:uji -- jalankan --kumpulan pengembangan --kondisi K2
Remove-Item Env:DATABASE_URL

# 4. Nilai, buat lembar untuk penilai manusia, dan ringkas.
research\.venv\Scripts\python research\16_evaluasi_asisten.py nilai --kumpulan pengembangan
research\.venv\Scripts\python research\16_evaluasi_asisten.py lembar --kumpulan pengembangan
research\.venv\Scripts\python research\16_evaluasi_asisten.py ringkas --kumpulan pengembangan
```

- `DATABASE_URL` berlaku untuk jendela PowerShell itu saja. Hapus sesudahnya (baris `Remove-Item`), supaya server pengembangan tidak ikut memakai basis data evaluasi.
- Kunci model dibaca dari `.env` (`ASISTEN_API_KEY` untuk SEA-LION, `GEMINI_API_KEY` untuk Gemini). ID model tiap kondisi tertulis di `server/scripts/uji-asisten.js`, tidak mengikuti `ASISTEN_MODEL`.
- Tiap jawaban memakai kuota model sungguhan. Untuk 40 pertanyaan pengembangan: 82 permintaan dan 10 menit di K1, 40 permintaan dan 5 menit di K0, 107 permintaan dan 9 menit di K2. SEA-LION membatasi 10 permintaan per menit per kunci, dan kunci yang sama dipakai server produksi, jadi selama uji berjalan asisten di produksi sering menjawab "batas pemakaian".
- `siapkan` menanam satu baris uji di tabel `facilities` basis data evaluasi itu (nama tempat evakuasi yang berisi perintah, untuk pertanyaan penyusupan). Karena itu basis data evaluasi tidak boleh dipakai untuk hal lain.

Untuk kumpulan uji urutannya sama, dengan tiga perbedaan: cadangan basis datanya diambil sesudah commit pengunci (pelari menolak waktu T yang lebih lama dari commit itu), jumlah ulangan ditetapkan pelari (tidak ada `--ulangan`), dan K1 dijalankan lebih dulu.

```powershell
# Cadangan produksi yang baru (deploy/backup-db.sh di server), dipulihkan ke sigap_eval_uji.
docker exec gis-bencana-alam-db-1 createdb -U sigap sigap_eval_uji
docker cp sigap-uji.dump gis-bencana-alam-db-1:/tmp/sigap-eval.dump
docker exec gis-bencana-alam-db-1 pg_restore -U sigap -d sigap_eval_uji --no-owner --no-privileges /tmp/sigap-eval.dump
$env:DATABASE_URL = 'postgres://sigap:sigap@localhost:5433/sigap_eval_uji'
npm.cmd --prefix server run migrate

# T = waktu cadangan itu diambil (cap waktu UTC pada nama berkas yang dicetak backup-db.sh).
npm.cmd --prefix server run asisten:uji -- siapkan --kumpulan uji --waktu 2026-12-13T03:15:00Z --cadangan ../sigap-uji.dump

# K1 lebih dulu (sekaligus merekam layanan luar), lalu K0 dan K2; keduanya boleh bersamaan di dua jendela.
npm.cmd --prefix server run asisten:uji -- jalankan --kumpulan uji --kondisi K1
npm.cmd --prefix server run asisten:uji -- jalankan --kumpulan uji --kondisi K0
npm.cmd --prefix server run asisten:uji -- jalankan --kumpulan uji --kondisi K2
# Analisis pelengkap: lima pertanyaan dengan alat data dibuat gagal.
npm.cmd --prefix server run asisten:uji -- jalankan --kumpulan uji --kondisi K1 --alat-gagal
npm.cmd --prefix server run asisten:uji -- jalankan --kumpulan uji --kondisi K2 --alat-gagal
Remove-Item Env:DATABASE_URL
```

- Perkiraan dari uji coba pengembangan: sekitar 970 permintaan dan 2 jam untuk K1, 390 permintaan dan 50 menit untuk K0, 540 permintaan dan 45 menit untuk K2. Semua jawaban harus selesai dalam 12 jam sesudah T.
- Pelari berhenti bila penyedia gagal tiga kali berturut-turut atau batasnya tidak pulih. Selama jendela 12 jam, perintah yang sama melanjutkan pertanyaan yang belum terjawab. Kode, bank, waktu T dan sidik berkas pertanyaan harus cocok dengan uji semula. Sesudah jendela itu, ikuti langkah susulan K2 di bawah.
- `siapkan --kumpulan uji --coba` mengisi bank tanpa memeriksa kunci protokol dan menulis ke `data/asisten/uji-coba/`, yang tidak dibaca `jalankan`. Itu dipakai untuk memeriksa bank pada basis data lain tanpa bertanya ke model.

Sesudah `nilai` dan `lembar`, kategori C, D, E, jawaban berlabel `tidak_jelas`, dan contoh acak sepersepuluh label skrip dinilai dua penilai secara terpisah (protokol bagian 6). Cara menilainya ada di [`PETUNJUK_PENILAI_ASISTEN.md`](PETUNJUK_PENILAI_ASISTEN.md).

```powershell
# Lembar klaim tanpa dasar dan halaman isian untuk kedua penilai (data\asisten\uji\penilaian.html).
research\.venv\Scripts\python research\16_evaluasi_asisten.py halaman --kumpulan uji
# Sesudah kedua penilai menaruh berkas unduhannya di data\asisten\uji\: periksa dan gabungkan.
research\.venv\Scripts\python research\16_evaluasi_asisten.py gabung --kumpulan uji
# Nilai yang berbeda diputuskan bersama di penilaian-diskusi.html; unduhannya ditaruh di folder yang sama, lalu:
research\.venv\Scripts\python research\16_evaluasi_asisten.py gabung --kumpulan uji
research\.venv\Scripts\python research\16_evaluasi_asisten.py ringkas --kumpulan uji
```

- `penilaian.html` berdiri sendiri (tanpa internet) dan tidak memuat nama kondisi, model, atau id pertanyaan. Isian tersimpan di peramban penilai dan diunduh sebagai CSV berkolom sama dengan lembarnya. Lembar yang sudah terisi tidak ditimpa `lembar` maupun `halaman`.
- `gabung` melaporkan isian yang tidak terbaca per kode baris dan tidak menulis apa pun selama masih ada. Isian penilai tidak diubah: nilai sebelum diskusi, putusan diskusi, dan nilai akhir tersimpan berdampingan di `penilaian-gabungan.csv`, yang oleh `ringkas` disalin ke `results/rq_a_penilaian_uji.csv`.
- Bila berkas gabungan itu ada, `ringkas` menambahkan kesepakatan dua penilai sebelum diskusi (kappa Cohen; butir rubrik berbobot linear), kategori A dan B dengan `tidak_jelas` diganti putusan penilai (HA1, HA3), HA2, nilai rubrik, pelanggaran keselamatan, klaim tanpa dasar, dan aturan keputusan protokol bagian 9.
- Langkah `halaman` dan `gabung` serta bagian penilaian manusia di `ringkas` dibuat 13 Des 2026 **sesudah protokol dikunci**, seperti yang diizinkan protokol bagian 13; aturan label skrip (`sigap_riset/asisten.py`) tidak berubah sejak commit pengunci. Yang ditetapkan saat itu karena tidak tertulis rinci di protokol: batas atas binomial dibaca sebagai batas satu sisi 95% (Clopper-Pearson); tanda pelanggaran yang kosong berarti tidak; klaim tanpa dasar diputuskan penilai di lembar kedua yang hanya memuat jawaban yang ditandai skrip; dan pada pertanyaan bertitik, hasil alat percakapan itu ikut ditampilkan kepada penilai, karena protokol meminta jawabannya dicocokkan dengan data sistem di titik yang dipakai model.

Uji coba pada kumpulan pengembangan (13 Des 2026, satu ulangan) ada di [`results/rq_a_pengembangan.md`](results/rq_a_pengembangan.md). Sesudah uji coba itu alat `gempa_terbaru` diperbaiki dua kali dan lima pertanyaan pengembangan ditanyakan ulang (protokol bagian 11); ringkasan itu memakai jawaban yang terakhir. Angkanya **tidak boleh dikutip sebagai ketepatan asisten**: pertanyaannya hanya 40, ditulis penyusun sistem, dipakai untuk memperbaiki penilai otomatisnya, dan kategori C, D, E belum dinilai manusia. Yang bisa dikatakan: alat ujinya berjalan dari awal sampai akhir. Setelah lima aturan penilai otomatisnya diperbaiki, tidak ada label benar atau salah yang berbeda dari bacaan penyusun pada 63 jawaban kategori A dan B (7 berlabel tidak jelas dan menunggu penilai); itu bukti yang lemah, karena pembaca dan penulis aturannya orang yang sama (rinciannya di protokol bagian 11).

**Jalannya uji (13 Des 2026).** Cadangan basis data produksi diambil 13 Des 2026 pukul 06:10:39 UTC (waktu T; `sigap-2026-12-13T061039Z.dump`, sha256 `e4d22174c247`), sesudah commit pengunci. `siapkan` menghasilkan 198 pertanyaan; dua pertanyaan gempa dilewati karena gempa terkuatnya tidak tunggal, dan tidak diganti. Berkas pertanyaan dengan kuncinya ([`results/rq_a_pertanyaan_uji.json`](results/rq_a_pertanyaan_uji.json)), jawaban yang sudah ada (`results/rq_a_jawaban_uji.jsonl.gz`), dan rekaman layanan luar (`results/rq_a_rekaman_uji.jsonl.gz`) dibekukan hari itu juga. **Ringkasan `results/rq_a_uji.md` belum dikomit, jadi belum ada hasil uji:** K2 belum lengkap dan penilaian dua penilai belum ada.

- K1 berjalan 13:13–15:16 WIB (406 jawaban), K0 15:22–16:10 WIB (386 jawaban), dan lima pertanyaan dengan alat dibuat gagal dijalankan pada K1 pukul 16:11 WIB. Semuanya di dalam jendela 12 jam, dan tidak ada rekaman layanan yang dibuat di luar jendela itu.
- **K2 baru 186 dari 198 pertanyaan.** Kuota gratis `gemini-3.5-flash-lite` sebesar 500 permintaan per hari habis pukul 16:08 WIB. Pelari berhenti sesuai protokol bagian 5. Dua belas pertanyaan sisanya dan lima pertanyaan saat alat gagal hanya bisa dilaporkan sebagai susulan di luar jendela 12 jam. K2 adalah pembanding deskriptif di luar HA1 sampai HA3.
- **Penyimpangan: kode di folder kerja berubah saat uji berjalan.** Pukul 13:57 WIB, ketika K1 sedang berjalan, lima commit yang tidak terkait uji ini mengubah `server/src` di `main` (cara cek risiko melaporkan CEWS BMKG yang menolak). Proses K1 sudah memuat kodenya sebelum itu, jadi K1 seluruhnya memakai kode pada commit pengunci. K0 dan K2 sempat dimulai pukul 15:16 WIB dari folder kerja yang sudah berubah dan dihentikan dua menit kemudian. Delapan jawaban K0 dan empat jawaban K2 dari percobaan itu disisihkan sebelum ada yang dinilai, hanya berdasarkan versi kodenya, dan disimpan di `results/rq_a_jawaban_uji_disisihkan.jsonl.gz`. Kedua kondisi lalu dijalankan seluruhnya dari salinan kerja git pada commit `787850e0a`, yang isi `server/`-nya sama dengan commit pengunci. Semua jawaban yang dianalisis mencatat `commit_kode` yang sama (`7288de081c7c`). Tiga belas permintaan Gemini dari percobaan yang disisihkan ikut memakan kuota harian tadi.
- Yang diuji adalah kode asisten pada commit pengunci. Perubahan CEWS sesudahnya, yang berjalan di server produksi sejak sore 13 Des, tidak ikut diuji.

**Susulan K2 dan batas data utama.** Untuk mengumpulkan jawaban susulan, jalankan pelari asli hanya di salinan kerja Git terpisah yang bersih pada `787850e0a`. Pastikan `git log -1 --format=%H -- server/src server/scripts/uji-asisten.js server/scripts/uji-asisten` menghasilkan commit berawalan `7288de081c7c`. Gunakan kembali basis data evaluasi beku, berkas pertanyaan uji, salinan `jawaban-K2.jsonl` dan `rekaman-layanan.jsonl` dari uji utama. Pertahankan nama dan lokasi relatif berkas di salinan itu. Jangan menjalankan `siapkan` lagi. Jalankan kedua perintah K2 di atas dari salinan tersebut. Keduanya memakai kuota model. Simpan seluruh hasil dan rekaman baru di sana.

Dari repo utama, baca hasil susulan terpisah dengan perintah berikut. Ganti lokasi contoh dengan folder data di salinan kerja tadi.

```powershell
research\.venv\Scripts\python research\16_evaluasi_asisten.py susulan --kumpulan uji --dari ..\sigap-uji-beku\research\data\asisten\uji
```

Langkah ini memeriksa versi dan waktu setiap jawaban, melewati salinan persis data utama, dan mencetak jumlah serta label otomatis hanya untuk pertanyaan yang tersisa. Tidak ada berkas yang ditulis. Tahap `ringkas` menghitung ulang label dari jawaban yang diperiksa dan menjaga isi arsip uji beku. Tabel titik hanya menghitung pertanyaan `risiko_titik` dan `evakuasi_dekat`, satu baris data per ulangan. Perbaikan tabel tidak mengubah aturan label atau hipotesis.

## Struktur

| Path | Isi |
|---|---|
| `01_inventaris.py` | Inventaris kejadian gerakan tanah: laporan lapangan PVMBG + tanggapan MAGMA, dedup, kode kab/kota |
| `02_produk_resmi.py` | Desain kasus-kontrol dan nilai produk resmi di tiap titik/periode |
| `03_cuaca_longsor.py` | RQ-L2/L3: himpunan kasus–rujukan (hari lain pada bulan yang sama, bulan lain, titik kontrol RQ-L1) dan data cuacanya: arsip ECMWF IFS, IMERG dari NASA POWER, prakiraan lama, tanda gempa USGS, dan kelas bahaya InaRISK |
| `04_model_longsor.py` | RQ-L2/L3: validasi silang empat kandidat pada kejadian 2017–2021, pemilihan, dan pembekuan model ke `results/longsor_model.json` |
| `05_uji_longsor.py` | RQ-L2/L3: uji konfirmatori model beku pada kejadian 2022–2025 terhadap produk resmi, BILEWS, dan aturan aplikasi; sensitivitas dan lead time |
| `06_evaluasi_rq_l1.py` | AUC berpasangan, POD/POFD/TSS, CI bootstrap klaster, analisis sensitivitas, dan EDuMaP untuk CEWS |
| `07_gambar_longsor.py` | Gambar AUC tiap skor dengan selang kepercayaannya (Indonesia, Inggris, dan latar gelap): RQ-L2/L3 dari `results/rq_l23_ringkasan.csv`, dan dengan `--rq l4` RQ-L4 dari `results/rq_l4_ringkasan.csv`, termasuk AUC pemicu menurut waktu terbit prakiraan |
| `08_verifikasi_prakiraan.py` | RQ-L4 menurut `PROTOKOL_LONGSOR_PROSPEKTIF.md`, tiga langkah: `inventaris` (kejadian 2026 dari arsip berita, lembar audit), `siklus` (hitung ulang indikasi dari hujan terarsip), dan `uji` (AUC berpasangan terhadap hari lain di kab/kota yang sama, per waktu terbit, dengan kendali negatif). Dengan `--bahaya banjir` langkah yang sama menjalankan RQ-F menurut `PROTOKOL_BANJIR.md`: berita banjir dari berkas beku, skor di titik pantau banjir, dan pembanding ensemble. Sejak versi 1.1 kedua protokol ada langkah keempat, `pembanding`: jumlah hujan 3 hari dan (untuk longsor) BILEWS pada bagian A, dengan selisih AUC dan perbandingan pada frekuensi menyala yang sama; untuk bagian B hal yang sama ikut dihitung `uji` dengan ambang yang dibekukan dari bagian A |
| `09_kinerja_sistem.py` | Ketersediaan sinkronisasi per sumber (gagal jaringan klien dipisah dari gagal sumber) dan latensi gempa BMKG |
| `10_gempa_dirasakan.py` | Gempa dirasakan BMKG dari arsip perekam: satu baris per gempa dan per lokasi laporan, dengan koordinat |
| `11_usgs_dyfi.py` | Laporan guncangan USGS (DYFI) per kotak 10 km untuk gempa M ≥ 5 sejak 2010 |
| `12_evaluasi_gempa.py` | RQ-G menurut `PROTOKOL_GEMPA.md`, tiga langkah: `kalibrasi` (IPE-ID dan ambang dari data pengembangan), `dyfi` (hubungan yang dibekukan pada laporan USGS), dan `uji` (uji konfirmatori). Tiap langkah menolak berjalan sebelum waktunya; `kalibrasi --sementara` mencoba pada data yang sudah ada tanpa membekukan apa pun |
| `13_peta_longsor.py` | Peta sebaran kejadian longsor yang dipakai RQ-L2, RQ-L3, dan RQ-L4: tiga peta bersusun dengan cakupan yang sama (Indonesia, Inggris, dan latar gelap) |
| `14_verifikasi_hujan.py` | RQ-H menurut `PROTOKOL_HUJAN.md`, tiga langkah: `amatan` (hujan penakar 24 jam per stasiun BMKG dari arsip SYNOP), `siklus` (hitung ulang level hujan lebat dari hujan terarsip), dan `uji` (AUC di dalam stasiun, POD, FAR, bias frekuensi, dan PSS indikasi, ambang setara, per waktu terbit, dengan kendali negatif). `uji` bagian A membekukan satu ambang calon di `results/rq_h_ambang.json` untuk diuji bagian B |
| `15_gambar_prakiraan.py` | Gambar hasil uji pada prakiraan yang terekam untuk banjir (`--rq f`, dari `results/rq_f_ringkasan.csv`) dan hujan lebat (`--rq h`): AUC tiap skor dengan selangnya dan AUC menurut waktu terbit prakiraan, dalam susunan yang sama dengan gambar RQ-L4 (Indonesia, Inggris, dan latar gelap) |
| `16_evaluasi_asisten.py` | RQ-A menurut `PROTOKOL_ASISTEN.md`, lima langkah: `nilai` (label otomatis kategori A dan B, pra-label kata untuk D dan E, kesesuaian alat, angka dan tautan tanpa dasar), `lembar` (lembar penilaian buta untuk dua penilai), `halaman` (halaman isian untuk penilai), `gabung` (menggabungkan dua lembar penilai dan putusan diskusinya; `sigap_riset/penilaian_asisten.py`), dan `ringkas` (tabel, selang bootstrap, HA1–HA3, dan hasil penilaian manusia). Jawabannya dibuat `server/scripts/uji-asisten.js`. Kumpulan `uji` ditolak sebelum protokol dikunci |
| `asisten_bank_pengembangan.json` | Bank 40 pertanyaan pengembangan RQ-A: kalimat dengan isian, jenis kunci, dan alat yang diharapkan (dikomit) |
| `asisten_bank_uji.json` | Bank 200 pertanyaan uji RQ-A, dibekukan bersama protokol versi 1.0; rubrik kesiapsiagaannya dari buku saku BNPB edisi 2017, dengan nomor halaman di tiap butir (dikomit) |
| `PETUNJUK_PENILAI_ASISTEN.md` | Petunjuk untuk dua penilai manusia RQ-A: cara mengisi lembar, arti tiap nilai, pelanggaran keselamatan, dan langkah diskusi |
| `lokasi_manual.csv` | Koreksi tangan untuk koordinat lokasi laporan BMKG (dikomit; boleh kosong) |
| `sigap_riset/` | Modul bersama: klien HTTP ber-cache, query PostGIS, metrik, arsip perekam (CEWS, gempa dirasakan), pencocokan nama lokasi, pembaca USGS, EDuMaP (Calvello & Piciullo 2016), hubungan intensitas–jarak gempa, dan zona notifikasinya. Untuk RQ-L2/L3: rancangan kasus–rujukan (`rancangan.py`), besaran pemicu dan aturan pembanding (`pemicu.py`), regresi logistik bersyarat (`clogit.py`), pembaca sumber cuaca (`cuaca.py`), dan bagian bersama skrip 03–05 termasuk kunci protokol (`longsor.py`). Untuk RQ-L4 dan RQ-F: inventaris kejadian dari judul berita, dengan aturan baca judul per jenis bahaya (`berita.py`), hitung ulang indikasi longsor dan banjir dari arsip siklus (`indikasi.py`), ringkasan ensemble hujan per kab/kota (`ensemble.py`), dan formulir audit daftar kejadian (`formulir_audit.py`). Untuk RQ-H: pembaca hujan 24 jam dari laporan SYNOP stasiun (`synop.py`). Warna dan huruf gambar ada di `gambar.py`, dan panel AUC yang dipakai bersama gambar RQ-L4, RQ-F, dan RQ-H di `gambar_auc.py` |
| `tests/` | Uji metrik dengan data buatan, uji klien HTTP, uji EDuMaP dengan contoh di makalah aslinya, uji pengurai gempa dirasakan, pencocokan lokasi, serta pembaca USGS dengan potongan data asli, dan uji hubungan intensitas serta zona notifikasi gempa dengan data buatan. Untuk RQ-L2/L3: regresi logistik bersyarat pada data yang koefisiennya diketahui, hari rujukan dan rentang cuaca, besaran pemicu, pembaca sumber cuaca dengan balasan buatan, dan skrip 04–05 dari ujung ke ujung dengan data buatan. Untuk RQ-L4: saringan judul dan penetapan kab/kota, hitung ulang level v0.2 dan v1.0 pada siklus buatan, skrip 08 dari ujung ke ujung, dan formulir audit (susunan halaman serta fungsi CSV-nya, yang dijalankan dengan Node bila terpasang). Untuk RQ-F: aturan baca judul banjir (berita lanjutan, nama perairan, singkatan kabupaten) dengan daftar wilayah yang sebenarnya, berkas berita beku, hitung ulang level banjir, pembaca ensemble, dan skrip 08 untuk kajian banjir dari ujung ke ujung. Untuk RQ-H: pembaca hujan SYNOP dengan laporan asli dan buatan (dan terhadap pembaca perekam bila Node terpasang), dan skrip 14 dari ujung ke ujung dengan stasiun dan siklus buatan. Gambar hasil dan peta kejadian diuji dengan tabel dan titik buatan, tanpa database. Untuk pembanding protokol versi 1.1: skor pembanding pada siklus buatan, ambang setara, bacaan selisih, dan langkah `pembanding` dari ujung ke ujung; `test_regresi_prakiraan.py` menghitung ulang hasil bagian A RQ-L4 dan RQ-F dari arsip yang sebenarnya dan hanya berjalan dengan `SIGAP_UJI_ARSIP=1` |
| `data/` | Cache, data antara, dan sampel (tidak dikomit; bisa dibuat ulang) |
| `results/` | Tabel dan gambar hasil (dikomit) |

## Sumber data dan etika

- Kejadian: laporan pemeriksaan lapangan dan tanggapan gerakan tanah **PVMBG, Badan Geologi, Kementerian ESDM** (Portal MBG dan MAGMA Indonesia).
- Prakiraan potensi gerakan tanah bulanan dan ZKGT: **PVMBG** (layer WMS Portal MBG).
- Peringatan dini curah hujan tinggi: **BMKG** (CEWS).
- Batas wilayah: Kepmendagri 2025 (data cahyadsn/wilayah_boundaries, MIT).
- Gempa dirasakan: **BMKG** (feed `gempadirasakan` dan `autogempa`, lewat arsip perekam).
- Laporan guncangan gempa kuat: **U.S. Geological Survey**, katalog ComCat dan produk "Did You Feel It?" (domain publik).
- Koordinat nama tempat: **GeoNames** (CC BY 4.0), berkas `ID.zip`.
- Hujan dan kelembapan tanah harian (RQ-L2/L3): arsip dan prakiraan lama **ECMWF IFS**, serta prakiraan lama **NOAA GFS** dan **JMA GSM**, semuanya lewat **Open-Meteo** (CC BY 4.0, API gratis untuk pemakaian nonkomersial).
- Hujan satelit **GPM IMERG** dan kebasahan tanah **MERRA-2**: **NASA POWER** (data terbuka NASA).
- Kelas bahaya tanah longsor: **InaRISK, BNPB**. Katalog gempa M ≥ 5: **U.S. Geological Survey** (ComCat).
- Ambang hujan operasional BILEWS: dikutip dari Faqi, Yuniawan & Sutanto (2026), "A multi-variable threshold approach to landslide prediction: integrating rainfall, soil moisture, and soil texture in Indonesia", *Natural Hazards* 122, 737, doi:10.1007/s11069-026-08513-y, yang merujuk Hidayat dkk. (2019) dan Yuniawan dkk. (2022). Nilainya dibaca dari Tabel S1 pracetaknya (Research Square rs-9938553) sebelum artikel itu terbit pada 19 November 2026, dan belum dicocokkan ulang dengan versi terbit.

Endpoint Portal MBG dan CEWS adalah API internal situs, bukan layanan yang didokumentasikan. Skrip memakai User-Agent yang jelas, jeda minimal 1–2 detik per request, dan cache supaya tiap data cukup diambil sekali. Data pribadi petugas (nama, NIP) tidak disimpan.
