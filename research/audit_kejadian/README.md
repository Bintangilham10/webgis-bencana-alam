# Audit kejadian longsor dan banjir Oktober–November 2026

**Status 21 Desember 2026.** Penilaian manusia belum masuk untuk 109 episode longsor dan 115 episode banjir. Bagian 3.4 [protokol longsor](../PROTOKOL_LONGSOR_PROSPEKTIF.md) dan [protokol banjir](../PROTOKOL_BANJIR.md) menetapkan minimal **nomor 1–60 pada setiap formulir**, total 120 episode. Usahakan menuntaskan seluruh 224 episode. Analisis sensitivitas tidak mengubah keputusan hipotesis utama.

## Untuk penilai

Gunakan paket lokal `penilai.zip` saja. Jika belum tersedia, buat dengan perintah pada bagian Reproduksi. Ekstrak dan buka `BACA_DULU.txt`. Kedua formulir HTML dapat dibuka langsung. Arsip tidak menyertakan skor, hasil analisis per kasus atau catatan peneliti. Setelah penilaian selesai, peneliti memeriksa salinan kedua CSV yang diunduh. Pertahankan berkas asli dan catat tanggal penerimaan serta versi isian.

## Untuk peneliti

[Catatan penelusuran sumber](catatan_sumber.md) memuat konteks waktu dan lokasi bagi delapan nomor pertama pada setiap daftar. Pisahkan berkas itu dari penilai. Sumber tambahan belum menjadi label manusia. Periksa juga kemungkinan liputan penanganan, bencana yang dipicu gempa dan tanggal foto yang berbeda dari tanggal kejadian.

Semua perintah berikut dijalankan di PowerShell dari akar repo, dengan lingkungan Python riset. Perintah tanpa argumen memeriksa kedua lembar di `research/results`. Untuk unduhan penilai gunakan jalur salinannya. Sesuaikan jalur jika nama unduhan berubah.

```powershell
$py = 'research/.venv/Scripts/python.exe'
$audit = 'research/audit_kejadian/audit.py'
& $py $audit
$l = "$HOME/Downloads/rq_l4_audit.csv"
$f = "$HOME/Downloads/rq_f_audit.csv"
& $py $audit --longsor $l --banjir $f
```

Pemeriksa membandingkan enam kolom pertama dengan versi awal dari Git, termasuk nomor, ID, judul dan tautan. Isian tanggal memakai YYYY-MM-DD dan boleh kosong jika sumber tidak menyebutkannya. Kejadian baru tanpa tanggal tetap masuk penyebut audit, tetapi tidak memenuhi syarat jendela waktu. Tinjau nomor yang ditandai parsial sebelum menjalankan analisis. Jika satu bahaya sudah siap, gunakan argumen bahaya tersebut saja.

```powershell
& $py $audit --longsor $l --banjir $f --analisis research/data/prospektif/sensitivitas-audit-A.csv
```

Perintah ini menulis satu berkas baru dan menolak menimpa berkas yang sudah ada. Ia memanggil pembaca audit, penilaian prakiraan dan perhitungan AUC milik [skrip 08](../08_verifikasi_prakiraan.py). Ia memeriksa daftar, kelengkapan siklus, level arsip dan tiga AUC utama beserta batas selang serta ukuran sampelnya sebelum mengeluarkan hasil sensitivitas. CSV memuat sidik SHA-256 lembar, commit arsip, hitungan audit dan dua kelompok untuk masing-masing skor pemicu, level baru dan level lama.

- Untuk **ketepatan daftar**, laporkan jumlah kejadian baru, lokasi benar di antara kejadian baru, tanggal yang diketahui, tanggal dalam jendela dan jumlah yang memenuhi ketiga kriteria. Gunakan `lolos / n` untuk proporsi gabungan. Nilai ini berulang di tiap baris bahaya yang sama.
- Untuk **sensitivitas**, bandingkan kelompok yang lolos dengan semua episode yang diaudit. Syarat lolos ialah kejadian baru, kabupaten/kota sesuai dan tanggal pada hari berita atau sehari sebelumnya. Hitung hanya kasus dengan rujukan berskor. `n_kasus` bisa lebih kecil dari jumlah episode yang lolos. Selang 95% memakai bootstrap 2.000 kali dengan klaster tanggal awal episode dan seed 20260927, mengikuti bagian sensitivitas skrip 08. Selang kosong jika klaster tidak memadai. Jangan mengubah angka kosong menjadi nol.

## Reproduksi

Gunakan klon dengan riwayat `main`, `origin/main` dan objek arsip `5b0aef1066327b3b3f10d2aa533683b75d41df9d`. Analisis membaca daftar terkunci `03f8b25b7` dan `516562b00`. Arsip diekstrak ke direktori sementara. Verifikasi mandiri tidak membutuhkan isian manusia.

```powershell
& $py $audit --verifikasi
& $py $audit --paket research/audit_kejadian/penilai.zip
& $py -m unittest research.tests.test_audit_kejadian
```

Pemeriksaan 21 Desember mengulang 133 siklus untuk masing-masing bahaya. Keenam AUC utama untuk tiga skor sensitivitas, batas interval 95%, jumlah kasus dan jumlah klaster tanggal cocok dengan tabel tersimpan hingga toleransi absolut 10⁻¹². Dua formulir dari arsip menghasilkan ulang urutan asli serta 585 tautan longsor dan 541 tautan banjir. Jumlah tautan tidak menyatakan bahwa semua situs masih dapat dibuka. Ekspor kosong dari kedua skrip formulir cocok dengan kolom dan urutan asli. Empat uji unit menggunakan data buatan. Analisis sensitivitas dengan isian manusia masih menunggu lembar penilai.
