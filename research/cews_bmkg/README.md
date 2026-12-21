# Kelengkapan data CEWS BMKG untuk Desember 2026

Pemeriksaan pada 21 Desember 2026 menemukan satu dari tiga produk dasarian di [arsip SIGAP pada commit 81fbe819b](https://github.com/Bintangilham10/webgis-bencana-alam/tree/81fbe819b7b1b170dc31234a074a4b34e6e57a42/bmkg-cews/2026/12). [Status perekam pada commit yang sama](https://github.com/Bintangilham10/webgis-bencana-alam/blob/81fbe819b7b1b170dc31234a074a4b34e6e57a42/bmkg-cews/status.json) mencatat penolakan akses terakhir pada 21 Desember pukul 13.31 WIB. Informasi ini hanya menyangkut rekaman SIGAP. BMKG tetap menayangkan [produk dasarian III di laman resminya](https://www.bmkg.go.id/peringatan-dini/curah-hujan/dasarian). Laman tersebut berubah mengikuti periode terbit.

| Masa berlaku | Rekaman lokal | Bukti untuk penelitian |
|---|---|---|
| 1–10 Desember | [Produk I](https://github.com/Bintangilham10/webgis-bencana-alam/blob/81fbe819b7b1b170dc31234a074a4b34e6e57a42/bmkg-cews/2026/12/dasarian-1__6e2b6e6c45a1.json) pertama terekam pada 4 Desember pukul 13.45 WIB | 398 aman, 99 waspada, 10 siaga, 7 awas untuk 514 kode. Satu entri tambahan tanpa kode, KOTA TUBUH AIR, dikeluarkan dari hitungan. Waktu terbit awal belum diketahui. |
| 11–20 Desember | Tidak terarsip | Perlu salinan resmi dan riwayat terbit. Nilai pembanding kosong. |
| 21–31 Desember | Tidak terarsip saat diperiksa | Periode masih berjalan. Nilai pembanding kosong. |

Waktu `first_seen_at` hanya membuktikan kapan perekam pertama kali memperoleh versi tersebut. Rekaman 4 Desember belum membuktikan ketersediaan pada 1 Desember. Arsip lokal dan berkas Git untuk periode I memuat JSON yang sama. Perbedaan akhir baris Windows dapat membuat SHA-256 berkas lokal berbeda dari berkas yang diunduh.

## Mendapatkan salinan resmi

[Draf permohonan](permohonan.md) belum dikirim. Lengkapi identitas di luar repositori dan gunakan [tata cara permohonan informasi BMKG](https://ppid.bmkg.go.id/tata-cara-permohonan-informasi-publik). [Daftar informasi publik BMKG](https://ppid.bmkg.go.id/daftar-informasi-publik) mencantumkan PDCHT di bagian Peringatan Dini Iklim, termasuk format PNG dan SHP. Ketersediaan arsip historis dan izin penggunaannya perlu dikonfirmasi kepada BMKG.

Simpan salinan asli, bukti tanggal terbit, kanal perolehan, waktu unduh beserta zona waktu, versi, dan ketentuan atribusi dalam direktori lokal terpisah, misalnya `research/data/cews-manual/`. Untuk satu paket SHP, simpan ZIP asli. Pertahankan gambar dan logo BMKG secara utuh. Catat SHA-256 tiap berkas asli serta transkripsinya. Jangan menyimpan identitas pemohon atau kunci layanan dalam Git.

## Memeriksa transkripsi

1. Salin templat untuk [periode I](desember_D1_kosong.csv), [periode II](desember_D2_kosong.csv), atau [periode III](desember_D3_kosong.csv) ke direktori lokal tadi. Pertahankan kolom kode sebagai teks, misalnya `11.10`. Simpan CSV UTF-8 dengan pemisah koma.
2. Isi kolom `level` hanya berdasarkan informasi resmi yang dapat dicocokkan pada tingkat kabupaten/kota. Pilih `aman`, `waspada`, `siaga`, atau `awas`. Untuk data per kecamatan saja, minta penjelasan agregasi dari BMKG. Tunda pengisian jika definisi wilayah atau tingkat belum jelas. Kolom kosong memicu kegagalan pemeriksaan kelengkapan.
3. Jalankan dari akar repositori. Contoh terakhir memerlukan dua berkas lokal yang benar-benar diterima dan disiapkan.

```powershell
research/.venv/Scripts/python research/cews_bmkg/cek.py
research/.venv/Scripts/python research/cews_bmkg/test_cek.py
research/.venv/Scripts/python research/cews_bmkg/cek.py 2 --asli research/data/cews-manual/D2.zip --csv research/data/cews-manual/D2.csv
```

Alat ini bekerja luring. Pemeriksaan pertama membaca `research/data/arsip/bmkg-cews/2026/12` yang tersedia saat dijalankan. Pemeriksaan ketiga memvalidasi periode, 514 pasangan kode dan nama, keunikan, kelengkapan level, serta mencetak sidik kedua berkas. Alat tidak menafsirkan peta asli, mengesahkan keaslian dokumen, atau membuktikan ketepatan waktu. Mintalah pemeriksa kedua mencocokkan tiap baris dengan produk resmi.

## Batas pemakaian dalam analisis

Pisahkan rekaman saat prakiraan, arsip yang diterima belakangan dengan cap waktu terbit resmi, dan transkripsi manual tanpa cap waktu. Jangan menimpa arsip perekam, mengarang waktu terbit, atau menggabungkan salinan susulan ke dalam hasil beku. Laporkan cakupan dan keterbatasan berdasarkan versi. Perbandingan tambahan dengan salinan susulan perlu dilaporkan terpisah.

[RQ-L4 bagian 4.2](../PROTOKOL_LONGSOR_PROSPEKTIF.md), [RQ-F bagian 4](../PROTOKOL_BANJIR.md), dan [RQ-H](../PROTOKOL_HUJAN.md) mempertahankan nilai CEWS kosong bila produk tidak tersedia. Aturan kode nol untuk wilayah yang tidak tercantum hanya berlaku bila produk dasariannya tersedia sesuai protokol. Ketiadaan CEWS mengurangi cakupan pembanding itu. Pengujian utama yang tidak membutuhkan CEWS dapat berjalan menurut jadwal masing-masing.
