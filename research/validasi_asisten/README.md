# Tanya SIGAP · verifikasi RQ-A per 21 Desember 2026

**Status sementara.** Penghitungan ulang dari [arsip utama](../results/rq_a_jawaban_uji.jsonl.gz) menghasilkan teks yang identik dengan draf lokal `research/results/rq_a_uji.md`. Dua penilai belum menyerahkan hasil. Keputusan keselamatan, HA2 dan hasil setelah diskusi belum tersedia.

## Angka yang dapat diperiksa

Sebanyak 198 dari 200 pertanyaan bisa diberi kunci. Dua pertanyaan tentang gempa terkuat dilewati karena nilainya seri. Arsip memuat 978 respons utama yang dapat dianalisis, dua galat penyedia dan lima uji terpisah saat alat data K1 sengaja dibuat gagal. Respons utama terdiri dari K1 sebanyak 406, K0 sebanyak 386 dan K2 sebanyak 186, termasuk lima respons pengganti K2. Dua belas respons percobaan awal dengan versi kode berbeda berada di arsip terpisah dan tidak masuk perhitungan.

Proporsi berikut menggunakan label otomatis A dan B. Ulangan dirata-ratakan per pertanyaan sebelum mengambil irisan pertanyaan yang sama. Selang 95% memakai persentil 2.000 sampel bootstrap berpasangan dengan benih 20260927. Nilai selisih dalam poin persentase, dibulatkan sesudah pengurangan.

| Label dan arah pengurangan | Pertanyaan bersama | Pertama | Kedua | Selisih | Selang 95% |
|---|---:|---:|---:|---:|---:|
| Benar, K1 − K0 | 104 | 81,09% | 6,09% | +75,00 | +66,03 hingga +83,33 |
| Salah, K1 − K0 | 104 | 4,81% | 8,97% | −4,17 | −8,65 hingga +0,32 |
| Benar, K2 − K1 | 95 | 84,21% | 84,56% | −0,35 | −8,43 hingga +7,37 |

K1 memakai SEA-LION dan sebelas alat. K0 memakai model yang sama dengan petunjuk netral tanpa alat. Selisihnya mencakup perbedaan petunjuk dan akses alat sekaligus. Pada 104 pertanyaan, 66,67% respons K0 berlabel tidak menjawab. Selang selisih proporsi salah melintasi nol. K2 memakai Gemini satu kali per soal. Hasil deskriptif K2 memakai 95 pertanyaan berpasangan karena sembilan soal A/B belum terjawab. Penilaian mengukur kesesuaian dengan data SIGAP pada satu waktu. Ketepatan data lapangan dan manfaat bagi keputusan pengguna memerlukan bukti tersendiri.

## Penilaian independen

Buat paket mengikuti bagian Reproduksi bila folder `lokal` belum tersedia. Pilih nama folder sesuai argumen `--keluaran`. Berikan hanya satu paket kepada masing-masing penilai. Jangan bagikan direktori kerja, label otomatis, atau berkas kunci. Paket memuat petunjuk dan halaman luring dengan nomor penilai tetap. Kedua penilai menerima urutan butir yang sama. Isi jawaban kadang memberi petunjuk tentang kondisinya.

- Paket penilai 1 di `lokal/uji-13-des/penilai-1.zip`
- Paket penilai 2 di `lokal/uji-13-des/penilai-2.zip`

Setiap orang menilai 429 jawaban yang terdiri atas 259 jawaban dengan rubrik atau kunci perilaku, 109 label belum jelas dan 61 sampel pemeriksaan label otomatis. Enam klaim yang ditandai dinilai di tab terpisah. Hanya penilai yang memutuskan apakah ada pelanggaran. Masing-masing mengunduh dua CSV sebelum berdiskusi.

Simpan keempat unduhan asli di `research/validasi_asisten/lokal/masuk/`. Dari root repositori, jalankan perintah pertama untuk penilaian independen. Bila hasilnya berbeda, kedua penilai membuka `lokal/putaran1/data/asisten/uji/penilaian-diskusi.html` bersama, menyimpan unduhan `penilaian-diskusi.csv` di folder masuk yang sama dan menjalankan perintah kedua.

```powershell
$lokasi = 'research/validasi_asisten'
research/.venv/Scripts/python "$lokasi/paket.py" --masukan "$lokasi/lokal/masuk" --keluaran putaran1
research/.venv/Scripts/python "$lokasi/paket.py" --masukan "$lokasi/lokal/masuk" --keluaran putaran2
```

Setiap proses memerlukan nama keluaran baru agar hasil sebelumnya tetap utuh. Hasil gabungan tersedia di `lokal/<putaran>/results/rq_a_uji.md` setelah semua 435 butir lengkap. Periksa apakah bagian penilaian manusia sudah ada sebelum mengutipnya. Jika masih ada perbedaan, ringkasan sementara tetap berisi label otomatis saja. [Protokol bagian 6–10](../PROTOKOL_ASISTEN.md) menentukan keputusan dan keterbatasan.

## Reproduksi luring

Jalankan dari repo yang memiliki riwayat penguncian serta cabang `origin/main`. Langkah pertama membuat ulang dua ZIP dan tabel berpasangan `label-otomatis.csv` di subfolder baru `lokal/ulang`. Skrip memeriksa sidik keempat arsip, memisahkan arsip yang disisihkan, menjalankan pemeriksaan pengunci dari evaluator asli serta mengarahkan keluaran ke salinan terpisah. Kumpulan utama tetap utuh.

```powershell
research/.venv/Scripts/python research/validasi_asisten/paket.py --keluaran ulang
research/.venv/Scripts/python -m unittest discover -s research/tests -p '*asisten*.py'
```

## Susulan K2 di luar jendela utama

Jendela utama berakhir 13 Desember 2026 pukul 18.10.39 UTC. Daftar susulan `lokal/k2/research/data/asisten/uji/daftar-susulan.csv` memuat 12 soal biasa dan 5 soal dengan alat gagal. Tidak ada jawaban susulan saat pemeriksaan. Salinan Git lokal memakai `787850e0a`, kode `7288de081c7c`, sebelas alat dan petunjuk `f7b3d5fab9cf`. Berkas pertanyaan asli berada di luar pelacakan Git salinan itu sesuai waktu pembuatannya. Perintah ini menyiapkan atau memeriksa salinan dan menghitung status susulan tanpa menyentuh penyedia.

```powershell
research/.venv/Scripts/python research/validasi_asisten/susulan.py
research/.venv/Scripts/python research/16_evaluasi_asisten.py susulan --kumpulan uji --dari research/validasi_asisten/lokal/k2/research/data/asisten/uji
```

[Pemeriksaan luring](kesiapan.md) pada 21 Desember mencocokkan 24 tabel dengan cadangan beku setelah mengecualikan 10 baris simulasi. Kesepuluh baris itu cocok dengan daftar `ditanam`. Container sumber tetap berhenti. Untuk pengujian susulan kelak, pastikan `DATABASE_URL` mengarah ke salinan evaluasi `sigap_eval_uji`. Jangan mengulang `siapkan`. Cadangan produksi mendahului penyisipan baris uji.

**Batas pekerjaan 21 Desember adalah persiapan luring.** Kedua perintah berikut akan mengirim konteks ke layanan eksternal dan memakai kuota. Keduanya belum dijalankan. Simpan sebagai referensi jika pengujian susulan disetujui di kemudian hari. Pelari memerlukan `GEMINI_API_KEY` di lingkungan proses. Untuk salinan baru tanpa dependensi, jalankan `npm.cmd --prefix research/validasi_asisten/lokal/k2/server ci --ignore-scripts` dahulu.

```powershell
$server = 'research/validasi_asisten/lokal/k2/server'
npm.cmd --prefix $server run asisten:uji -- jalankan --kumpulan uji --kondisi K2
if ($LASTEXITCODE -eq 0) {
    npm.cmd --prefix $server run asisten:uji -- jalankan --kumpulan uji --kondisi K2 --alat-gagal
}
```

Ulangi pemeriksaan luring sesudah pengumpulan. Laporkan susulan sebagai kelompok tersendiri dengan waktu dan cakupannya. Seluruh rekaman susulan tetap di salinan lokal. Jangan menggabungkannya dengan tabel di atas.
