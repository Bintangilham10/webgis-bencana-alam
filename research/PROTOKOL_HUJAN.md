# Protokol Analisis RQ-H — Indikasi hujan lebat SIGAP terhadap hujan terukur di stasiun BMKG, musim hujan 2026

**Versi 1.0, 7 Desember 2026.** Dikunci sebelum prakiraan hujan pada hari hujan lebat dibandingkan dengan hari lain. Commit git yang memuat file ini menjadi cap waktunya. Langkah `uji` di `14_verifikasi_hujan.py` menolak berjalan sebelum file ini dan tabel pengamatan (`results/rq_h_amatan.csv`, `results/rq_h_inventaris.json`) dikomit tanpa perubahan dan commit itu ada di `origin/main`. Perubahan setelah hasil terlihat hanya boleh dibuat sebagai versi baru, disertai alasan dan catatan apa yang berubah.

Protokol ini melengkapi [`PROTOKOL_LONGSOR_PROSPEKTIF.md`](PROTOKOL_LONGSOR_PROSPEKTIF.md) (RQ-L4) dan [`PROTOKOL_BANJIR.md`](PROTOKOL_BANJIR.md) (RQ-F). Arsip prakiraannya sama; yang berbeda adalah kebenaran lapangannya: di sini hujan yang diukur penakar di stasiun, bukan berita. Apa saja yang sudah diketahui ketika protokol ini ditulis ada di bagian 12.

## 1. Pertanyaan

Aplikasi menampilkan indikasi hujan lebat per kab/kota: kategori hujan harian BMKG (lebat ≥ 50 mm, sangat lebat ≥ 100 mm, ekstrem ≥ 150 mm) dari prakiraan hujan tertinggi di titik-titik pantau kab/kota itu. Ambang itu disusun untuk hujan yang diukur penakar, sedangkan prakiraannya rata-rata sel model 9 km, dan aturannya belum pernah dibandingkan dengan pengamatan.

- **RQ-H.** Apakah prakiraan hujan yang direkam saat itu membedakan hari ketika stasiun BMKG di kab/kota itu mengukur hujan lebat dari hari lain di stasiun yang sama? Seberapa sering indikasinya menyala dibanding hujan lebat yang terukur? Dan apakah ambang prakiraan yang disetarakan dengan frekuensi hujan lebat terukur memberi indikasi yang lebih baik daripada ambang 50 mm?

Analisisnya dua bagian. **Bagian A** (hari hujan 10–30 November 2026, sejak laporan stasiun mulai direkam) dijalankan sekarang: menilai indikasi yang berjalan dan menaksir satu ambang calon. **Bagian B** (mulai Desember 2026) menguji ambang calon itu pada data yang belum ada ketika ambangnya dibekukan (bagian 10).

## 2. Data

| Komponen | Sumber | Cara akses |
|---|---|---|
| Hujan terukur | Laporan sinoptik (SYNOP, sandi WMO FM 12) stasiun meteorologi BMKG yang dipertukarkan lewat jaringan WMO, diambil perekam dari gerbang NOAA/NWS tiap ±15 menit sejak 10 Nov 2026 (`recorder/src/sources/synop.js`). Laporan jam 00 UTC memuat hujan penakar 24 jam | branch `arsip-data`, folder `synop/` |
| Stasiun | Nama, koordinat, dan kab/kota 110 stasiun dari registri WMO OSCAR/Surface; 56 di antaranya laporannya sampai ke gerbang itu, masing-masing di kab/kota yang berbeda (17 di Sumatra, 9 di Sulawesi, 8 di Papua, 6 di Kalimantan, 6 di Bali dan Nusa Tenggara, 5 di Jawa, 5 di Maluku) | `server/data/stasiun-cuaca.json` |
| Prakiraan hujan dan level indikasi | Sama dengan RQ-L4: tiap siklus ECMWF IFS 00Z dan 12Z sejak 1 Okt 2026, hujan harian di 3.218 lokasi titik pantau dan level indikasi per kab/kota yang waktu itu dihitung, termasuk level hujan lebat | branch `arsip-data`, folder `sigap-indikasi/` |
| Ensemble hujan | Sama dengan RQ-F: ringkasan 51 anggota ECMWF IFS 0,25° di satu titik tiap kab/kota, direkam sekitar pukul 15.00 WIB | branch `arsip-data`, folder `open-meteo-ens/` |
| Peringatan hujan BMKG (CEWS) | Sama dengan RQ-L4 | branch `arsip-data`, folder `bmkg-cews/` |

Bagian A memakai arsip pada commit `5b0aef1066327b3b3f10d2aa533683b75d41df9d` (6 Des 2026 18.45 UTC), commit yang sama dengan RQ-L4 dan RQ-F.

## 3. Pengamatan dan kejadian

Semua aturan di bagian ini ada di `sigap_riset/synop.py` dan hanya membaca laporan stasiun.

- **Hujan 24 jam.** Dari laporan jam 00 UTC tiap stasiun: kelompok `6RRRtR` di seksi 1 dengan tR = 4 (24 jam); bila tidak ada, kelompok `7R24R24R24R24` di seksi 3; bila stasiun menyatakan tidak ada hujan (iR = 3), 0 mm. Laporan dengan hujan tidak diukur (iR = 4) atau tanpa kelompok hujan 24 jam tidak dipakai. Hujan tak terukur (RRR = 990) dihitung 0 mm. Laporan koreksi untuk stasiun dan jam yang sama menggantikan laporan sebelumnya. Urutan bacanya sama dengan pembaca perekam (`recorder/src/lib/synop.js`).
- **Hari hujan.** Laporan 00 UTC pada tanggal X memuat hujan dari pukul 07.00 WIB tanggal X−1 sampai 07.00 WIB tanggal X. Hari hujannya adalah D = X−1, tanggal WIB yang memuat 17 dari 24 jam itu.
- **Kejadian** = hari-stasiun dengan hujan terukur ≥ 50 mm, yaitu batas "hujan lebat" BMKG dan ambang terendah indikasi. Ambang 20 mm dan 100 mm dipakai sebagai sensitivitas.
- Tiap stasiun mewakili kab/kotanya sendiri menurut registri; tidak ada kab/kota dengan dua stasiun.

Untuk bagian A: 1.175 hari-stasiun dari 56 stasiun pada 21 hari hujan (satu stasiun kehilangan satu hari). Hujan lebat terukur pada **46 hari-stasiun** (3,9%), di 26 stasiun pada 20 hari; hujan ≥ 20 mm pada 159 hari-stasiun dan ≥ 100 mm pada 9. Tabelnya dikomit bersama protokol ini (`results/rq_h_amatan.csv`) dan tidak diubah lagi.

## 4. Skor dari arsip prakiraan

Dihitung dari hujan terarsip (`sigap_riset/indikasi.py` untuk membaca siklus, `14_verifikasi_hujan.py` untuk skornya), per kab/kota stasiun dan per hari hujan D.

| Skor | Isi |
|---|---|
| `hujan_maks` | Prakiraan hujan harian tertinggi (mm) untuk tanggal D di antara semua titik pantau kab/kota itu (titik acuan, titik zona banjir, titik zona longsor). Ini besaran yang menentukan indikasi hujan lebat di aplikasi |
| `level` | Level indikasi hujan lebat (0–3): kategori `hujan_maks` (≥ 50, ≥ 100, ≥ 150 mm). Inilah yang waktu itu ditampilkan |
| `hujan_dekat` | Prakiraan hujan untuk tanggal D di titik pantau kab/kota itu yang paling dekat dengan stasiun |
| `ens_p90` | Persentil ke-90 hujan harian antaranggota ensemble untuk tanggal D di titik kab/kota itu (mm), dari rekaman sehari sebelum D |
| `ens_peluang50` | Bagian anggota ensemble yang hujannya ≥ 50 mm pada tanggal D, dari rekaman yang sama |
| `cews` | Level CEWS (0–3) kab/kota itu pada dasarian yang memuat D; dasarian tanpa produk terarsip = kosong |

Hitung ulang `level` dicocokkan dengan level hujan lebat yang tersimpan di tiap siklus, dan uji tidak berjalan bila ada yang berbeda.

**Terbitan.** Seperti di RQ-L4, tiap siklus dikenali dari jam inisialisasi dan tanggal prakiraan pertamanya. **Terbitan utama** = siklus 00Z yang tanggal prakiraan pertamanya sehari sebelum D (`00Z+1`): tersedia sekitar pukul 13.40 WIB, 17 jam sebelum periode pengamatan mulai. Terbitan lain dilaporkan sebagai pelengkap: `12Z+0` (5 jam sebelum periode pengamatan), `12Z+1` (29 jam), `00Z+2` (41 jam), dan `12Z+2` (53 jam).

## 5. Ukuran

- **AUC di dalam stasiun (utama).** Untuk tiap kejadian: peluang skornya lebih tinggi daripada skor hari-hari lain di stasiun yang sama pada bagian yang sama yang hujannya di bawah ambang kejadian, seri dihitung setengah; lalu dirata-rata antarkejadian. Pembandingnya stasiun yang sama, jadi perbedaan iklim antarstasiun tidak ikut menentukan hasil.
- **AUC gabungan.** Semua kejadian terhadap semua hari-stasiun lain. Ukuran ini ikut menghitung kemampuan membedakan stasiun basah dari stasiun kering, jadi dilaporkan sebagai pelengkap.
- **Indikasi sebagai ya/tidak.** Indikasi menyala bila `hujan_maks` mencapai ambangnya. Dari tabel kontingensi terhadap kejadian: POD (bagian kejadian yang didahului indikasi), FAR (bagian indikasi yang tidak diikuti kejadian), POFD, CSI, bias frekuensi (jumlah indikasi dibagi jumlah kejadian), dan PSS = POD − POFD.
- **Ambang setara.** Ambang pada `hujan_maks` yang membuat indikasi menyala sesering kejadian terukur: nilai prakiraan terbesar ke-n di antara hari-stasiun yang punya prakiraan, dengan n = jumlah kejadian.
- **Selang kepercayaan.** Bootstrap klaster 2.000 kali, seed 20260927, persentil, 95%. Tiap ukuran dihitung ulang dari awal pada tiap sampel ulang. Dua cara klaster: (a) semua stasiun pada hari hujan yang sama diambil ulang bersama, karena hujan lebat pada hari yang sama sering berasal dari sistem cuaca yang sama; (b) semua hari satu stasiun diambil ulang bersama, karena kejadian di stasiun yang sama berbagi hari pembanding.

## 6. Hipotesis

- **HHa (utama; bagian A dan tiap bagian berikutnya).** AUC di dalam stasiun `hujan_maks` pada terbitan utama lebih dari 0,5.
- **HHb (hanya bagian B dan seterusnya).** Pada terbitan utama, PSS indikasi dengan ambang calon (bagian 7) lebih tinggi daripada PSS indikasi dengan ambang 50 mm.

Sebuah hipotesis dinyatakan terdukung hanya bila batas bawah selang 95%-nya memenuhi syarat (di atas 0,5 untuk HHa, selisih di atas 0 untuk HHb) pada **kedua** cara klaster. Angkanya dilaporkan apa pun hasilnya. Di bagian A, ukuran untuk ambang calon dihitung dari data yang juga dipakai menaksirnya; angka itu dilaporkan dengan keterangan demikian dan bukan uji HHb.

## 7. Ambang calon

Bagian A menaksir satu ambang calon: ambang setara (bagian 5) pada terbitan utama untuk kejadian ≥ 50 mm, dibulatkan ke 0,1 mm. Angka itu ditulis ke `results/rq_h_ambang.json` oleh langkah `uji` bagian A, dikomit, dan tidak diubah lagi; bagian B membacanya dari berkas yang terkunci itu.

Hanya ambang level Waspada yang ditaksir. Hujan terukur ≥ 100 mm terlalu jarang di bagian A (9 hari-stasiun) untuk menaksir ambang Siaga dan Awas, jadi keduanya tidak disentuh.

## 8. Analisis pelengkap dan sensitivitas

Semuanya dilaporkan apa pun hasilnya dan tidak mengubah putusan.

- AUC di dalam stasiun dan AUC gabungan untuk semua skor di bagian 4 pada terbitan utama.
- Ukuran ya/tidak untuk ambang 50 mm (aturan yang berjalan) dan untuk ambang calon, dan ambang setara beserta selangnya.
- Bagian dari semua kab/kota × hari di periode itu (514 kab/kota, ada stasiun atau tidak) yang berlevel Waspada ke atas dan Siaga ke atas.
- AUC di dalam stasiun `hujan_maks` dan `level` di kelima terbitan.
- Sensitivitas, masing-masing AUC di dalam stasiun untuk `hujan_maks` dan `level`:
  - kejadian = hujan terukur ≥ 20 mm, dan ≥ 100 mm (hanya `hujan_maks`);
  - prakiraan untuk tanggal D+1, dan nilai tertinggi dari tanggal D dan D+1, karena tujuh jam terakhir periode pengamatan jatuh pada tanggal D+1;
  - per pulau bila kejadiannya sekurangnya 10;
  - hanya stasiun yang titik pantau terdekatnya paling jauh 10 km;
  - tiap hari hujan diberi bobot yang sama, dan tiap stasiun diberi bobot yang sama (hanya `hujan_maks`).
- **Kendali negatif**: hujan terukur diacak antarhari di dalam tiap stasiun, 200 kali (seed 20261207). AUC di dalam stasiun `hujan_maks` yang diharapkan 0,5.

## 9. Keputusan untuk aplikasi

- Bagian A tidak mengubah apa pun di aplikasi.
- Bila pada bagian B **HHa dan HHb keduanya terdukung**, ambang level Waspada indikasi hujan lebat di aplikasi diganti dengan ambang calon, dengan keterangan bahwa ambang itu disetarakan dengan hujan lebat terukur di stasiun BMKG pada November 2026 dan diuji pada bulan berikutnya. Ambang Siaga dan Awas, kategori hujan BMKG yang ditampilkan sebagai keterangan, dan aturan banjir tidak diubah oleh protokol ini.
- Bila tidak, ambang di aplikasi tidak diubah, dan hasilnya dilaporkan apa adanya.

## 10. Bagian B: bulan-bulan berikutnya

- Hari hujan sejak 1 Desember 2026. Analisis pertama memuat Desember 2026 dan dijalankan pada atau setelah 3 Januari 2027; tiap analisis berikutnya menambah bulan kalender yang sudah lengkap.
- Sebelum `uji --bagian b` dijalankan, tabel pengamatan bagian B (`results/rq_h_b_amatan.csv`, `rq_h_b_inventaris.json`, yang mencatat commit arsipnya) dikomit dan di-push; skrip menolak berjalan tanpa itu, dan tanpa `results/rq_h_ambang.json` yang terkunci.
- Skor, ukuran, hipotesis, dan aturan putusan sama dengan bagian A; pembanding di dalam stasiun diambil dari hari-hari bagian B sendiri.
- Bila aturan hujan lebat di aplikasi berubah, level terarsip sesudahnya tidak lagi sama dengan hitung ulang di sini dan skrip berhenti di pencocokan itu; kelanjutannya butuh versi baru protokol ini.

## 11. Keterbatasan yang sudah diketahui

- Penakar hujan mengukur satu titik; prakiraannya rata-rata sel model 9 km di titik pantau yang berjarak beberapa kilometer sampai puluhan kilometer dari stasiun (median 6 km, paling jauh 85 km; 39 dari 56 stasiun punya titik pantau dalam 10 km). Hujan lebat setempat bisa terukur di stasiun tanpa terjadi di titik pantau, dan sebaliknya. Ketidakcocokan itu menurunkan semua ukuran, dan ikut menentukan ambang setara.
- Periode pengamatan 07.00–07.00 WIB tidak sama dengan hari kalender prakiraan. Sensitivitas dengan tanggal D+1 menunjukkan seberapa besar pengaruhnya.
- Hanya 56 dari 514 kab/kota yang punya stasiun dengan laporan terarsip, kebanyakan stasiun bandara di dataran rendah. Hasilnya berlaku untuk tempat-tempat itu.
- Bagian A hanya 21 hari dengan 46 kejadian: selang AUC akan selebar kira-kira ±0,10, dan ambang setara ditaksir dari ekor sebaran yang tipis. Karena itu ambang calon diuji dulu pada bagian B sebelum dipakai.
- Ambang setara menyamakan frekuensi, bukan memaksimalkan ketepatan; ambang lain bisa memberi PSS atau CSI yang lebih tinggi. Pilihan itu dibuat supaya ambangnya tidak disetel pada hubungan dengan kejadian.
- Hujan sangat lebat dan ekstrem terlalu jarang untuk dinilai; protokol ini tidak mengatakan apa pun tentang level Siaga dan Awas.
- Laporan stasiun yang salah sandi tidak dikoreksi di sini selain lewat laporan koreksi dari stasiunnya sendiri.

## 12. Yang sudah diketahui ketika protokol ini dikunci

- Hasil RQ-L1 sampai RQ-L4 dan, bila sudah dijalankan, RQ-F, pada arsip prakiraan yang sama.
- Dari laporan stasiun saja: jumlah di bagian 3; hujan terukur tiap hari-stasiun sampai hari hujan 5 Desember 2026 (55 hari-stasiun ≥ 50 mm, jadi 9 di antaranya sudah termasuk bagian B); daftar nilai terbesar; sebaran stasiun dan kejadian per pulau. Pembaca hujan di `synop.py` memberi hasil yang sama dengan pembaca perekam pada semua 1.455 hari-stasiun di arsip.
- Dari prakiraan saja: hitung ulang level hujan lebat sama dengan level terarsip di semua 273.448 sel kab/kota × hari dari 133 siklus; pada hari prakiraan pertama rata-rata 1,7% kab/kota berlevel Waspada ke atas dan 0,17% Siaga ke atas.
- Kendali negatif (bagian 8) sudah dijalankan sekali: AUC di dalam stasiun rata-rata 0,497 dari 200 pengacakan, simpangan baku 0,046, rentang 0,386–0,634.
- Seluruh langkah `uji` dijalankan sekali pada data asli dengan hari pengamatan diacak di dalam tiap stasiun (satu pengacakan), untuk memastikan alurnya berjalan sampai selesai. Hasilnya seperti yang diharapkan dari data tanpa hubungan: AUC di dalam stasiun 0,49 [0,39; 0,59], HHa tidak terdukung. Pengacakan di dalam stasiun tidak mengubah jumlah kejadian maupun sebaran prakiraan, jadi dari keluaran itu **sudah terlihat** angka yang tidak bergantung pada hubungan keduanya: bias frekuensi aturan yang berjalan 0,33 [0,17; 0,52] (indikasi menyala kira-kira sepertiga sesering hujan lebat terukur), ambang setara 37,5 mm [34,4; 42,9], dan 2,6% dari semua kab/kota × hari berlevel Waspada ke atas (0,1% Siaga ke atas). Juga terlihat AUC gabungan 0,58 pada data teracak, yang menunjukkan bahwa ukuran itu ikut menangkap perbedaan antarstasiun; itu sebabnya AUC di dalam stasiun yang dijadikan ukuran utama, dan ini ditetapkan sebelum uji alur itu dijalankan.
- Kode diuji dengan data buatan (`research/tests/`).
- Belum pernah dihitung: skor apa pun pada hari hujan lebat yang sebenarnya, POD atau FAR yang sebenarnya, dan perbandingan apa pun antara hari kejadian dan hari lain.

## 13. Reprodusibilitas

- Urutan: `14_verifikasi_hujan.py amatan` → `siklus` → `uji`. Langkah `amatan` hanya membaca laporan stasiun; `siklus` hanya membaca prakiraan; `uji` menggabungkannya.
- `uji` menyusun ulang tabel pengamatan dari arsip pada commit yang tercatat dan berhenti bila hasilnya tidak sama dengan tabel yang dikomit; ia juga menolak menimpa hasil lama bila ada angka yang berubah.
- Seed tetap: bootstrap 20260927; kendali negatif 20261207.
- Keluaran: `results/rq_h_ringkasan.md` dan `.csv` (semua angka), `results/rq_h_hari_stasiun.csv` (hujan terukur dan skor tiap hari-stasiun pada terbitan utama), dan `results/rq_h_ambang.json` (ambang calon yang dibekukan). Keluaran mencatat commit protokol, commit tabel pengamatan, dan commit arsip.

## 14. Riwayat versi

- **1.0 (7 Des 2026)**: versi awal.
