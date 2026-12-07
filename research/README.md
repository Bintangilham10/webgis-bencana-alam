# Riset SIGAP-L — peringatan dini longsor berbasis data terbuka

Folder ini berisi skrip analisis untuk paper. Rancangan lengkapnya ada di rencana proyek (SIGAP-L v2). Protokol yang dikunci sebelum hasil dihitung ada di [`PROTOKOL.md`](PROTOKOL.md) (RQ-L1), [`PROTOKOL_LONGSOR.md`](PROTOKOL_LONGSOR.md) (RQ-L2 dan RQ-L3), [`PROTOKOL_LONGSOR_PROSPEKTIF.md`](PROTOKOL_LONGSOR_PROSPEKTIF.md) (RQ-L4), [`PROTOKOL_BANJIR.md`](PROTOKOL_BANJIR.md) (RQ-F), dan [`PROTOKOL_GEMPA.md`](PROTOKOL_GEMPA.md) (RQ-G).

| Pertanyaan | Isi | Status |
|---|---|---|
| RQ-L1 | Skill prakiraan bulanan potensi gerakan tanah PVMBG dan peringatan curah hujan tinggi BMKG (CEWS), 2022–2025 | Hasil di [`results/rq_l1_ringkasan.md`](results/rq_l1_ringkasan.md) dan EDuMaP CEWS di [`results/rq_l1_edumap_cews.md`](results/rq_l1_edumap_cews.md) |
| RQ-L2 | Apakah kelembapan tanah sebelum hujan pemicu menambah kemampuan membedakan hari kejadian longsor dari hari lain, di atas hujan saja | **Tidak terdukung.** Pada kejadian 2022–2025, model dengan kelembapan tanah tidak lebih baik dari model hujan saja: selisih AUC 0,000 [−0,002; 0,001]. Protokol di [`PROTOKOL_LONGSOR.md`](PROTOKOL_LONGSOR.md), hasil di [`results/rq_l23_ringkasan.md`](results/rq_l23_ringkasan.md) |
| RQ-L3 | Apakah model harian SIGAP-L, yang dibangun dari kejadian 2017–2021 lalu dibekukan, lebih baik membedakan kapan longsor terjadi pada 2022–2025 daripada prakiraan bulanan PVMBG dan peringatan hujan BMKG, termasuk dengan prakiraan hujan 1 dan 2 hari sebelumnya | **Terdukung** (uji tahap temporal, 7 Des 2026). AUC terhadap bulan lain 0,724, dibanding 0,562 untuk prakiraan PVMBG dan 0,575 untuk peringatan BMKG; di dalam bulan yang sama 0,716 [0,660; 0,763]; dengan prakiraan ECMWF 1 dan 2 hari sebelumnya 0,77 dan 0,80. Analisis spasial menyusul. Hasil di [`results/rq_l23_ringkasan.md`](results/rq_l23_ringkasan.md) |
| RQ-L4 | Kalau pemicu SIGAP-L digerakkan prakiraan hujan yang direkam saat itu juga, apakah ia membedakan hari-hari longsor dari hari lain di kab/kota yang sama pada musim hujan 2026, dan apakah aturan aplikasi v1.0 membedakannya lebih baik daripada v0.2 | **Terdukung** untuk Oktober–November 2026 (7 Des 2026). Pada 101 longsor yang diberitakan, AUC pemicu 0,721 [0,620; 0,802] dengan prakiraan yang tersedia 10 jam sebelum jendela kejadian; level v1.0 lebih baik daripada level v0.2 sebesar 0,101 [0,036; 0,158]. Daftar kejadian belum diaudit tangan; bulan-bulan sejak Desember menyusul. Protokol di [`PROTOKOL_LONGSOR_PROSPEKTIF.md`](PROTOKOL_LONGSOR_PROSPEKTIF.md), hasil di [`results/rq_l4_ringkasan.md`](results/rq_l4_ringkasan.md) |
| RQ-F | Kalau dihitung dari prakiraan hujan yang direkam saat itu juga, apakah pemicu SIGAP-L (tanpa dilatih ulang) membedakan hari-hari banjir dari hari lain di kab/kota yang sama, dan apakah calon aturan banjir yang memakai pemicu itu lebih baik daripada aturan banjir yang berjalan | **Protokol dan daftar kejadian dikunci 7 Des 2026**; uji belum dijalankan. 115 episode banjir Oktober–November 2026 dari judul berita, di 73 satuan wilayah. Protokol di [`PROTOKOL_BANJIR.md`](PROTOKOL_BANJIR.md) |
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
research/.venv/Scripts/python research/08_verifikasi_prakiraan.py inventaris --bahaya banjir # RQ-F: daftar kejadian banjir dari berkas berita beku (atau membekukannya dari data/arsip-mundur/)
research/.venv/Scripts/python research/08_verifikasi_prakiraan.py siklus --bahaya banjir # hitung ulang level banjir dari hujan terarsip, cocokkan dengan level terarsip
research/.venv/Scripts/python research/08_verifikasi_prakiraan.py uji --bahaya banjir --acak-label # kendali negatif kajian banjir
research/.venv/Scripts/python research/08_verifikasi_prakiraan.py uji --bahaya banjir # uji pada banjir Oktober-November 2026 (butuh protokol, daftar kejadian, dan berkas berita terkunci)
research/.venv/Scripts/python research/09_kinerja_sistem.py # ketersediaan dan latensi dari database SIGAP (RQ2)
research/.venv/Scripts/python research/10_gempa_dirasakan.py # ±30 detik; pertama kali mengunduh GeoNames Indonesia (10 MB)
research/.venv/Scripts/python research/11_usgs_dyfi.py --sampai 2026-11-24 # ±12 menit pertama kali (±650 permintaan, satu per detik)
research/.venv/Scripts/python research/10_gempa_dirasakan.py --sampai 2026-12-01 # RQ-G: himpunan pengembangan beku (gempa sebelum 1 Des 2026)
research/.venv/Scripts/python research/12_evaluasi_gempa.py kalibrasi # bekukan IPE-ID dan ambang di results/gempa_model.json
research/.venv/Scripts/python research/12_evaluasi_gempa.py dyfi # hubungan yang dibekukan pada laporan USGS
research/.venv/Scripts/python research/13_peta_longsor.py # peta sebaran kejadian longsor (butuh database pada jalan pertama)
research/.venv/Scripts/python -m unittest discover -s research/tests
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

**Hasil RQ-L2 dan RQ-L3 (tahap temporal, 7 Des 2026).** Model dibekukan dari 1.345 kejadian 2017–2021 ([`results/longsor_pengembangan.md`](results/longsor_pengembangan.md)), lalu diuji satu kali pada 294 kejadian 2022–2025 yang tanggalnya pasti ([`results/rq_l23_ringkasan.md`](results/rq_l23_ringkasan.md)). Selang dihitung dengan bootstrap klaster: 294 kasus itu hanya 185 kelompok hari × kab/kota.

- **Model yang terpilih adalah yang paling sederhana:** hujan hari kejadian dan hujan dua hari sebelumnya. Hujan 3–32 hari sebelumnya dan kelembapan tanah tidak menambah apa-apa, baik di validasi silang maupun di data uji.
- **Lebih baik dari produk resmi dalam soal "kapan".** Terhadap tanggal yang sama di bulan lain, AUC SIGAP-L 0,724, potensi bulanan PVMBG 0,562, dan peringatan hujan BMKG 0,575. Selisihnya 0,162 [0,097; 0,224] dan 0,150 [0,005; 0,278] (selang 97,5%). Selisih terhadap BMKG lolos tipis dengan bootstrap klaster; dengan bobot yang sama per klaster selangnya [0,147; 0,266].
- **Bisa membedakan hari di dalam bulan yang sama:** AUC 0,716 [0,660; 0,763]. Produk bulanan tidak bisa melakukan ini menurut rancangannya, dan peringatan dasarian BMKG mendapat 0,525.
- **Bertahan sebagai prakiraan.** Untuk 110 kejadian sejak Februari 2024, AUC di dalam bulan 0,788 dengan arsip, 0,769 dengan prakiraan ECMWF sehari sebelumnya, dan 0,803 dua hari sebelumnya. Dengan GFS 0,714 dan 0,756, dengan JMA 0,734 dan 0,728.
- **Tidak lebih baik dari hujan sehari saja.** Selisih terhadap skor "hujan hari itu" −0,011 [−0,048; 0,028]. Jadi nilainya datang dari pembaruan harian dengan data hujan terbuka, bukan dari kerumitan modelnya.
- **Dengan hujan satelit IMERG hasilnya lebih tinggi:** 0,745 di dalam bulan dan 0,792 terhadap bulan lain. Ambang operasional BILEWS pada data yang sama: POD 0,45 dengan POFD 0,09; level pemicu SIGAP-L ≥ 1: POD 0,55 dengan POFD 0,12.
- **Aturan aplikasi.** Aturan v0.2 hanya memberi indikasi pada 3% hari kejadian. Aturan v1 (level pemicu SIGAP-L × kelas bahaya) memberi indikasi pada 22% hari kejadian dan 8–9% hari rujukan.
- **Yang belum:** analisis spasial dengan data IFS (unduhan titik kontrol belum selesai), dan verifikasi arsip prakiraan sejak Oktober 2026.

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

**Verifikasi indikasi banjir pada prakiraan yang terekam (RQ-F).** Indikasi banjir di aplikasi masih aturan awal: kategori hujan harian BMKG (≥ 50, 100, 150 mm) × kelas bahaya banjir InaRISK. RQ-F memakai rancangan dan kode RQ-L4 untuk menguji dua hal pada banjir Oktober–November 2026: apakah pemicu SIGAP-L, tanpa dilatih ulang, membedakan hari banjir dari hari lain di kab/kota yang sama (HFa), dan apakah calon aturan banjir yang memakai pemicu itu lebih baik daripada aturan yang berjalan (HFb). Rencananya dikunci di [`PROTOKOL_BANJIR.md`](PROTOKOL_BANJIR.md); uji belum dijalankan.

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
| `08_verifikasi_prakiraan.py` | RQ-L4 menurut `PROTOKOL_LONGSOR_PROSPEKTIF.md`, tiga langkah: `inventaris` (kejadian 2026 dari arsip berita, lembar audit), `siklus` (hitung ulang indikasi dari hujan terarsip), dan `uji` (AUC berpasangan terhadap hari lain di kab/kota yang sama, per waktu terbit, dengan kendali negatif). Dengan `--bahaya banjir` langkah yang sama menjalankan RQ-F menurut `PROTOKOL_BANJIR.md`: berita banjir dari berkas beku, skor di titik pantau banjir, dan pembanding ensemble |
| `09_kinerja_sistem.py` | Ketersediaan sinkronisasi per sumber (gagal jaringan klien dipisah dari gagal sumber) dan latensi gempa BMKG |
| `10_gempa_dirasakan.py` | Gempa dirasakan BMKG dari arsip perekam: satu baris per gempa dan per lokasi laporan, dengan koordinat |
| `11_usgs_dyfi.py` | Laporan guncangan USGS (DYFI) per kotak 10 km untuk gempa M ≥ 5 sejak 2010 |
| `12_evaluasi_gempa.py` | RQ-G menurut `PROTOKOL_GEMPA.md`, tiga langkah: `kalibrasi` (IPE-ID dan ambang dari data pengembangan), `dyfi` (hubungan yang dibekukan pada laporan USGS), dan `uji` (uji konfirmatori). Tiap langkah menolak berjalan sebelum waktunya; `kalibrasi --sementara` mencoba pada data yang sudah ada tanpa membekukan apa pun |
| `13_peta_longsor.py` | Peta sebaran kejadian longsor yang dipakai RQ-L2, RQ-L3, dan RQ-L4: tiga peta bersusun dengan cakupan yang sama (Indonesia, Inggris, dan latar gelap) |
| `lokasi_manual.csv` | Koreksi tangan untuk koordinat lokasi laporan BMKG (dikomit; boleh kosong) |
| `sigap_riset/` | Modul bersama: klien HTTP ber-cache, query PostGIS, metrik, arsip perekam (CEWS, gempa dirasakan), pencocokan nama lokasi, pembaca USGS, EDuMaP (Calvello & Piciullo 2016), hubungan intensitas–jarak gempa, dan zona notifikasinya. Untuk RQ-L2/L3: rancangan kasus–rujukan (`rancangan.py`), besaran pemicu dan aturan pembanding (`pemicu.py`), regresi logistik bersyarat (`clogit.py`), pembaca sumber cuaca (`cuaca.py`), dan bagian bersama skrip 03–05 termasuk kunci protokol (`longsor.py`). Untuk RQ-L4 dan RQ-F: inventaris kejadian dari judul berita, dengan aturan baca judul per jenis bahaya (`berita.py`), hitung ulang indikasi longsor dan banjir dari arsip siklus (`indikasi.py`), ringkasan ensemble hujan per kab/kota (`ensemble.py`), dan formulir audit daftar kejadian (`formulir_audit.py`). Warna dan huruf gambar ada di `gambar.py` |
| `tests/` | Uji metrik dengan data buatan, uji klien HTTP, uji EDuMaP dengan contoh di makalah aslinya, uji pengurai gempa dirasakan, pencocokan lokasi, serta pembaca USGS dengan potongan data asli, dan uji hubungan intensitas serta zona notifikasi gempa dengan data buatan. Untuk RQ-L2/L3: regresi logistik bersyarat pada data yang koefisiennya diketahui, hari rujukan dan rentang cuaca, besaran pemicu, pembaca sumber cuaca dengan balasan buatan, dan skrip 04–05 dari ujung ke ujung dengan data buatan. Untuk RQ-L4: saringan judul dan penetapan kab/kota, hitung ulang level v0.2 dan v1.0 pada siklus buatan, skrip 08 dari ujung ke ujung, dan formulir audit (susunan halaman serta fungsi CSV-nya, yang dijalankan dengan Node bila terpasang). Untuk RQ-F: aturan baca judul banjir (berita lanjutan, nama perairan, singkatan kabupaten) dengan daftar wilayah yang sebenarnya, berkas berita beku, hitung ulang level banjir, pembaca ensemble, dan skrip 08 untuk kajian banjir dari ujung ke ujung. Gambar hasil dan peta kejadian diuji dengan tabel dan titik buatan, tanpa database |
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
- Ambang hujan operasional BILEWS: dikutip dari Faqi, Yuniawan & Sutanto (pracetak Research Square rs-9938553), yang merujuk Hidayat dkk. (2019) dan Yuniawan dkk. (2022).

Endpoint Portal MBG dan CEWS adalah API internal situs, bukan layanan yang didokumentasikan. Skrip memakai User-Agent yang jelas, jeda minimal 1–2 detik per request, dan cache supaya tiap data cukup diambil sekali. Data pribadi petugas (nama, NIP) tidak disimpan.
