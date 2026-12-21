# Kapan data Desember 2026 boleh dianalisis?

Jalankan dari akar repo. Pemeriksaan ini hanya memakai metadata Git lokal dan tanggal kueri pada catatan isi mundur. Tidak ada unduhan, pembacaan isi rekaman gempa, penilaian kejadian, atau penghitungan skor.

~~~powershell
$py = 'research/.venv/Scripts/python.exe'
& $py research/publikasi/desember.py
~~~

Opsi `--wajib-waktu` mengembalikan kode 2 jika jadwal atau commit beku untuk salah satu studi masih tertunda. Kode 0 hanya menandakan waktu dan referensi Git memenuhi syarat. Setiap tahap perhitungan tetap memakai pemeriksaan asli dalam skrip penelitian.

## Pemeriksaan awal, 21 Desember 2026

Pada arsip lokal `abb1c18d520083c3acee063007ff0baf5d58b774` pukul 00.31 WIB tercatat 39 dari 62 pasangan berkas siklus dengan tanggal inisialisasi Desember, 19 dari 31 berkas harian SYNOP untuk 2 Desember–1 Januari dan 20 dari 31 berkas harian prakiraan ensemble Desember. Ini hitungan nama berkas saat bulan masih berjalan. Setiap hari hujan memakai laporan SYNOP pukul 00 UTC hari berikutnya. Kelengkapan stasiun, cakupan titik, siklus lintas bulan dan isi setiap berkas diperiksa pada tahap analisis. Arsip CEWS hanya mencakup dasarian I. Periode yang hilang harus tetap ditandai tanpa data.

Nama berkas berita tersedia untuk kedua bahaya. Status pertama sumber berita banjir (`37a86acca`) bertanggal 7 Desember pukul 21.46 WIB. [Protokol banjir, bagian 9](../PROTOKOL_BANJIR.md) memerlukan isi mundur sampai sehari sebelum hari pertama rekaman penuh. Kueri untuk 3–6 Desember sudah selesai sebelumnya. Pada 21 Desember pukul 15.13 WIB, perintah di bawah melengkapi tanggal 7. Pemeriksaan ulang menemukan tanda selesai untuk kelima tanggal. Informasi waktu tersimpan di `research/data/arsip-mundur/berita-banjir/status-mundur.json`. Rekaman langsung tetap didahulukan bila berita muncul di dua sumber. Berita tambahan disimpan secara lokal sampai inventaris bagian B dibekukan.

~~~powershell
node recorder/scripts/berita-mundur.js --dari 2026-12-07 --sampai 2026-12-07 --keluar research/data/arsip-mundur
~~~

## Longsor, banjir dan hujan mulai 3 Januari 2027 pukul 00.00 WIB

[Protokol longsor §8](../PROTOKOL_LONGSOR_PROSPEKTIF.md), [banjir](../PROTOKOL_BANJIR.md) dan [hujan §10](../PROTOKOL_HUJAN.md) menetapkan masa tunggu. Sesudah batas tersebut perbarui referensi arsip di salinan kerja riset, periksa waktu commit, lalu buat inventaris. Tahap inventaris dan amatan mengambil arsip dari jaringan. Setiap JSON inventaris mencatat hash yang digunakan. Hentikan bila ada kesalahan dan amankan hasil yang telah dikunci sebelum menjalankan ulang.

~~~powershell
git fetch origin arsip-data
& $py research/publikasi/desember.py
$periode = @('--bagian','b','--akhir','2026-12-31')
& $py research/08_verifikasi_prakiraan.py inventaris --bahaya longsor @periode
& $py research/08_verifikasi_prakiraan.py inventaris --bahaya banjir @periode
& $py research/14_verifikasi_hujan.py amatan @periode
~~~

Tinjau dan kunci ke `origin/main` daftar kejadian dan metadata kedua bahaya (`rq_l4_b_kejadian.csv`, `rq_l4_b_inventaris.json`, `rq_f_b_kejadian.csv`, `rq_f_b_inventaris.json`), arsip tambahan banjir `rq_f_b_berita.jsonl.gz`, serta `rq_h_b_amatan.csv` dan `rq_h_b_inventaris.json` di `research/results/`. Pertahankan ambang dalam `rq_h_ambang.json`. Berikan hanya lembar audit tanpa skor kepada penilai. Jalankan pemeriksaan siklus lebih dulu dan telaah celah arsip serta ketidaksesuaian aturan sebelum tahap uji.

~~~powershell
& $py research/08_verifikasi_prakiraan.py siklus --bahaya longsor @periode
& $py research/08_verifikasi_prakiraan.py siklus --bahaya banjir @periode
& $py research/14_verifikasi_hujan.py siklus @periode
~~~

~~~powershell
& $py research/08_verifikasi_prakiraan.py uji --bahaya longsor @periode
& $py research/08_verifikasi_prakiraan.py uji --bahaya banjir @periode
& $py research/14_verifikasi_hujan.py uji @periode
~~~

Bagian B sudah mencakup pembanding tambahan. Pisahkan versi aturan yang dijalankan pada setiap siklus dari hasil hitung ulang.

## Gempa mulai 3 Januari 2027 pukul 07.00 WIB

[Protokol gempa §2](../PROTOKOL_GEMPA.md) membatasi periode awal pada 1 Desember 2026 pukul 00.00 UTC hingga sebelum 1 Januari 2027 pukul 00.00 UTC. Gunakan commit pertama di `arsip-data` pada atau setelah 3 Januari pukul 00.00 UTC, setelah jeda 48 jam. Pemeriksa mencari perpindahan batas waktu pada riwayat induk utama, maksimal 12.000 commit. Bila riwayat dangkal tidak mencapai waktu sebelum batas, lengkapi riwayat sebelum memilih hash. Simpan keluaran kalibrasi di salinan terpisah karena skrip 10 menulis ulang berkas kerja dan ringkasan. Tanpa hash terverifikasi, jangan lanjutkan.

~~~powershell
$cek = & $py research/publikasi/desember.py --wajib-waktu
if ($LASTEXITCODE -ne 0) { throw 'Waktu atau arsip beku belum terpenuhi' }
$baris = $cek | Where-Object { $_ -match '^RQ-G: [0-9a-f]{40}$' }
if (-not $baris) { throw 'Hash beku belum ditemukan' }
$hash = $baris.Substring(6)
& $py research/10_gempa_dirasakan.py --sampai 2027-01-01 --commit $hash
if ($LASTEXITCODE -ne 0) { throw 'Penyusunan data gempa gagal' }
& $py research/12_evaluasi_gempa.py uji
~~~

Bila ada kurang dari 60 gempa dengan laporan berkoordinat atau kurang dari delapan gempa M ≥ 5 di antaranya, perpanjang tujuh hari demi tujuh hari sesuai skrip 12. Untuk setiap perpanjangan gunakan kembali jeda 48 jam dan commit pertama yang memenuhi batas baru. Pemeriksa ini menghitung batas untuk periode awal saja. Pertahankan model beku tanpa kalibrasi ulang.
