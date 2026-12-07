# Arsip Data Bencana — SIGAP Bencana

Branch ini diisi otomatis oleh perekam `recorder/` (workflow GitHub Actions `rekam-data.yml`) kira-kira tiap 15 menit. Tujuannya menyimpan data yang tidak diarsipkan publik oleh sumbernya, untuk riset peringatan dini.

Arsip bersifat **append-only**: file yang sudah ada tidak pernah ditimpa. Data yang berubah disimpan sebagai file baru.

## Struktur

| Path | Sumber | Isi |
|---|---|---|
| `bmkg-cap/YYYY/MM/DD/<identifier>.xml` | BMKG — peringatan dini cuaca (nowcast, CAP 1.2) | XML asli tiap peringatan, termasuk poligon area. Tanggal = waktu terbit (UTC) |
| `bmkg-cap/indeks/YYYY/MM.jsonl` | | Ringkasan tiap peringatan (jenis, severity, masa berlaku, area) + `first_seen_at` |
| `bmkg-gempa/<feed>/YYYY/MM/<waktu>__<hash>.json` | BMKG — `autogempa`, `gempaterkini`, `gempadirasakan` | Data asli per gempa. Hash berbeda untuk waktu yang sama = revisi parameter oleh BMKG |
| `magma/terkini.json` | PVMBG — MAGMA Indonesia | Status level semua gunung api saat ini |
| `magma/snapshot/YYYY/MM/DD/<waktu>.json` | | Salinan lengkap setiap kali ada perubahan level |
| `magma/perubahan.jsonl` | | Riwayat perubahan level: `from` → `to` per gunung api |
| `petabencana/YYYY/MM/<pkey>__<hash>.json` | PetaBencana.id | Laporan warga (GeoJSON Feature) |
| `bmkg-cews/YYYY/MM/dasarian-N__<hash>.json` | BMKG — Peringatan Dini Curah Hujan Tinggi (CEWS) | Daftar kab/kota per level (aman, waspada, siaga, awas) untuk satu dasarian, beserta kode Kepmendagri (`kode` null bila nama tidak dikenali, mis. "DANAU"). Hash berbeda = peringatan direvisi. Diperiksa tiap jam selama dasarian berjalan atau berikutnya belum terbit (jadi `first_seen_at` = waktu terbit ±1 jam), lalu tiap 3 jam; `bmkg-cews/status.json` (`seen`) mencatat kapan produk tiap dasarian pertama terlihat. Arsip sejak Jan 2022 diisi bertahap |
| `pvmbg-prakiraan/YYYY/MM.jsonl` | PVMBG — Prakiraan Wilayah Potensi Terjadi Gerakan Tanah (bulanan) | Potensi gerakan tanah (`potensi`) dan zona kerentanan (`zkgt`) di satu titik tiap kab/kota, dari GetFeatureInfo layer `pmbgi:prakiraan_{tahun}_{bulan}`. `n_poligon` = jumlah poligon yang dikembalikan. **Pakai baris terakhir per `kode` dengan `pembaca: 2`.** Baris tanpa `pembaca` (versi 1, sampai 1 Okt 2026) memakai poligon pertama, yang di dekat batas zona bisa salah zona; bulan-bulan itu direkam ulang. Layer bulan depan dicari sejak bulan berjalan lengkap; selama belum terbit (404, atau 403 dari gerbang situs ESDM sejak akhir Nov 2026), waktunya dicatat di `status.json` (`unpublished`) dan layer itu baru ditanyakan lagi sesudah 6 jam |
| `pvmbg-laporan/snapshot/YYYY-MM-DD.json` | PVMBG — laporan pemeriksaan lapangan gerakan tanah (Portal MBG) | Salinan utuh saat pertama direkam dan setiap kali ada perubahan |
| `pvmbg-laporan/perubahan.jsonl` | | Laporan `baru`, `berubah`, atau `hilang` dibanding pemeriksaan sebelumnya (mingguan) |
| `open-meteo-ens/YYYY/MM/DD.jsonl` | Open-Meteo — ensemble ECMWF IFS 0,25° (51 anggota) | Ringkasan curah hujan harian 3 hari di satu titik tiap kab/kota: median, p90, maksimum, dan peluang ≥ 20/50/100 mm. Direkam sekali sehari pada run pertama setelah 15.00 WIB (semua titik dalam satu run, ±4 menit) |
| `bnpb-mingguan/YYYY/MM/<id>__<hash>.json` | BNPB — Kejadian Bencana Mingguan (ArcGIS) | Kejadian per kab/kota beserta korban dan kronologi; diperiksa harian |
| `sigap-indikasi/YYYY/MM/DD/<HH>Z.json` | SIGAP — indikasi hujan lebat, banjir, dan tanah longsor per kab/kota per hari | Satu file per siklus model ECMWF IFS 00Z dan 12Z (tanggal dan jam = inisialisasi model, UTC). Siklus 06Z dan 18Z yang ikut terekam 1–7 Okt 2026 isinya sah, tetapi tidak direkam lagi karena empat siklus sehari (±12.900 panggilan) melewati kuota gratis Open-Meteo. Hujan diambil mulai 45 menit setelah siklus tersedia di Open-Meteo, karena sesaat setelah terbit `meta.json` kadang masih menyebut siklus sebelumnya, dengan jatah ±8 menit per run; sisanya dicicil lewat `sigap-indikasi/pending.json` (file kerja), jadi satu siklus bisa butuh beberapa run (`runs`, `first_fetched_at`, `completed_at`). Berisi `model_init`, `model_available`, `rules_version` + `rules_sha256`, hash daftar titik pantau, tanggal prakiraan (`dates`, 4 hari, WIB), jumlah kab/kota per level per hari (`counts`), dan level 0–3 per kab/kota untuk `hujan`, `banjir`, `longsor` per tanggal (`null` = hujan tidak tersedia). `locations_missing` > 0 berarti siklus disimpan sebelum semua titik terambil (setelah 6 run atau karena siklus berikutnya sudah terbit); hujan satu siklus tidak pernah dicampur dengan siklus lain. `2026/10/05/12Z.json` tersimpan dengan 100 titik tanpa hujan karena `meta.json` sesaat menyebut siklus lama dan perekam saat itu menganggapnya siklus baru; sejak 7 Okt 2026 meta yang mundur diabaikan. File pertama (`2026/10/01/00Z.json`) ditulis versi awal perekam dan memakai `fetched_at`, `attempts`, dan `locations_failed` sebagai ganti `first_fetched_at`/`completed_at`, `runs`, dan `locations_missing`; isinya lengkap (3.218 titik, 0 gagal). Aturan dan titik pantau sama dengan server SIGAP (`recorder/src/lib/rules.json`, `recorder/data/titik-pantau.json`). Sejak aturan v1.0 (7 Des 2026) level `longsor` dihitung dari pemicu SIGAP-L (hujan hari itu dan dua hari sebelumnya), bukan lagi dari kategori hujan harian dan akumulasi 3 hari. Sejak aturan v1.1 (7 Des 2026) level `banjir` dihitung dari tingkat pemicu yang sama × kelas bahaya banjir, bukan lagi dari kategori hujan harian; `rules_version` di tiap berkas menunjukkan aturan yang dipakai, dan berkas hujannya cukup untuk menghitung ulang siklus lama dengan aturan baru |
| `sigap-indikasi/YYYY/MM/DD/<HH>Z-hujan.jsonl` | Open-Meteo — ECMWF IFS 9 km | Hujan harian di tiap titik pantau yang dipakai indikasi di atas: satu baris `[lat, lon, …]` dengan urutan kolom di `hujan_kolom` (3 hari lalu + 4 hari prakiraan, mm). Cukup untuk menghitung ulang indikasi persis atau dengan aturan versi baru |
| `synop/YYYY/MM/DD.jsonl` | Stasiun cuaca BMKG — laporan sinoptik (SYNOP, sandi WMO FM 12) lewat gerbang telekomunikasi NOAA/NWS | Satu baris per laporan stasiun per jam pengamatan (tanggal dan `observed_at` = jam pengamatan, UTC): nomor stasiun WMO (`wmo`), kepala buletin (`bulletin`, mis. `SMID02 WIIX 110000`), laporan asli (`raw`), berkas gerbang yang memuatnya (`file`, `file_modified_at`), dan `first_seen_at`. Laporan jam utama memuat hujan terukur: 24 jam pada 00 UTC (07.00 WIB kemarin–07.00 WIB), 6 jam pada 06, 12, dan 18 UTC; laporan jam lain hanya suhu dan cuaca. Laporan koreksi untuk stasiun dan jam yang sama ditambahkan sebagai baris baru, jadi **pakai baris terakhir per `wmo` + `observed_at`**. Sandi dibaca dengan `recorder/src/lib/synop.js`; nama, koordinat, dan kab/kota stasiun ada di `server/data/stasiun-cuaca.json` di branch `main` (registri WMO OSCAR/Surface). Gerbang NOAA hanya menyimpan ±25 jam (301 berkas 5 menitan) dan arsip publik NOAA (ISD) tidak lagi memuat stasiun Indonesia sejak Agustus 2025, jadi celah perekaman lebih dari sehari tidak bisa diisi ulang dari sumber ini |
| `berita-longsor/YYYY/MM/<hash>.json` | Google News (RSS, bahasa Indonesia) | Judul, sumber, waktu, dan tautan berita longsor, plus kab/kota yang disebut (`kab_kota`, dengan `keyakinan`), tanda `luar_negeri`, dan `jenis` (kejadian/imbauan/lainnya, heuristik kata kunci) |
| `berita-banjir/YYYY/MM/<hash>.json` | Google News (RSS, bahasa Indonesia) | Sama seperti `berita-longsor/`, untuk berita banjir: empat ungkapan pencarian (`banjir`, `"banjir bandang"`, `banjir rendam`, `banjir terendam`) dengan `when:1d`, diperiksa tiap ±3 jam, karena satu kueri hanya mengembalikan 100 judul. Direkam sejak Desember 2026. Berita banjir Oktober–November 2026 tidak ada di branch ini: judulnya diambil mundur dengan `recorder/scripts/berita-mundur.js` dan disimpan beku di `research/results/rq_f_berita.jsonl.gz` di branch `main`; berita seperti itu kebanyakan hanya bertanggal (tanpa jam terbit) dan ditandai `isi_mundur` |
| `<sumber>/status.json`, `pvmbg-laporan/terkini.json` | | File status perekam (waktu periksa terakhir, kemajuan backfill); bukan data arsip |
| `_runs/YYYY/MM/DD.jsonl` | | Log tiap run: berhasil/gagal, jumlah item, dan durasi per sumber. Sejak 1 Okt 2026 satu run menulis dua baris (sumber utama, lalu `sigap-indikasi`) yang dikaitkan oleh `run_id` (nomor run GitHub Actions) |

## Catatan waktu

- Semua timestamp ISO 8601 UTC. Partisi folder memakai tanggal UTC.
- `first_seen_at` dan `detected_at` adalah waktu run perekam, **bukan** waktu kejadian atau terbit. Jadwalnya tiap 15 menit, tetapi GitHub Actions sering menunda jadwal: 25–27 Sep 2026 run terjadwal rata-rata hanya tiap ±3,7 jam (±6 kali sehari), sehingga peringatan CAP yang berumur pendek bisa terlewat di antara dua run. Sejak 27 Sep 2026 13:45 UTC, run juga dipicu dari luar tiap 15 menit (cron-job.org → `workflow_dispatch`). Karena itu, bandingkan kelengkapan data sebelum dan sesudah waktu ini secara terpisah.
- Run yang hilang terlihat dari celah di `_runs/`. Hitung ketersediaan sumber dari file ini.
- Tanggal harian, bulan, dan dasarian pada `bmkg-cews/`, `pvmbg-prakiraan/`, `open-meteo-ens/`, dan tanggal prakiraan di `sigap-indikasi/` memakai WIB, karena produknya disusun per tanggal lokal. Folder `sigap-indikasi/` dipartisi menurut waktu inisialisasi model (UTC), jadi lead time = tanggal prakiraan − tanggal inisialisasi.
- Titik kab/kota diambil dari `recorder/data/wilayah.json` (satu titik di dalam tiap wilayah, Kepmendagri 2025).

## Lisensi & atribusi

- Data gempa dan peringatan dini cuaca: **BMKG** (sumber wajib dicantumkan).
- Tingkat aktivitas gunung api: **PVMBG — MAGMA Indonesia, Kementerian ESDM**.
- Laporan warga: **PetaBencana.id**, CC BY-NC 4.0.
- Peringatan dini curah hujan tinggi: **BMKG** (sumber wajib dicantumkan).
- Prakiraan potensi dan laporan pemeriksaan gerakan tanah: **PVMBG, Badan Geologi, Kementerian ESDM**.
- Ensemble curah hujan dan hujan di titik pantau: **Open-Meteo** (CC BY 4.0), data model **ECMWF**.
- Indikasi SIGAP: turunan sistem SIGAP dari data Open-Meteo dan kelas bahaya **InaRISK BNPB**; bukan peringatan resmi.
- Kejadian bencana mingguan: **BNPB**.
- Laporan stasiun cuaca (SYNOP): hasil pengamatan **BMKG**, dipertukarkan lewat jaringan **WMO** dan diambil dari server publik **NOAA/NWS**.
- Berita: hak cipta pada penerbit masing-masing; arsip hanya menyimpan judul dan tautan untuk riset.

Arsip ini untuk riset nonkomersial. Ikuti lisensi masing-masing sumber saat memakai ulang data.
