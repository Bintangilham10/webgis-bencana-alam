# Artikel SIGAP-L untuk tinjauan penulis

**21 Desember 2026.** Naskah lengkap disimpan terpisah dari repositori publik selama tinjauan penulis. Berkas lokal `SIGAP-L.docx` dan `SIGAP-L.pdf` berisi tujuh halaman berbahasa Inggris. Teks sumber `artikel.md`, [peta](figure-1.png) dan [grafik perbandingan](figure-2.png) dapat diperiksa terpisah. Gunakan naskah ini untuk diskusi dengan pembimbing. Identitas dan kontribusi penulis belum diisi. Belum ada pengiriman ke jurnal.

Paket pembimbing tersedia secara lokal di `research/data/publikasi/SIGAP-L-tinjauan.zip`. Jalankan `research/.venv/Scripts/python research/publikasi/bundel.py` setelah memperbarui DOCX dan PDF. Skrip memeriksa tabel, teks utama, tautan, tabulasi silang dan isi ZIP. Paket tidak memuat salinan database, kunci API, berita mentah, jawaban model atau formulir penilai.

## Kesimpulan yang dapat diperiksa

SIGAP-L membedakan hari dengan laporan gerakan tanah dari hari pembanding di lokasi yang sama. Pada 294 kasus 2022–2025, AUC berpasangan terhadap hari lain di bulan yang sama sebesar 0,716 (IK 95% 0,660–0,763). Skor harian ini dapat memakai hujan yang turun setelah kejadian. Angka tersebut mengukur pemeringkatan hari, bukan persentase longsor yang berhasil diprediksi lebih awal.

Pada simulasi ulang Oktober–November 2026, 101 episode berita menghasilkan 251 pasangan kasus dan pembanding. Lima jendela dipakai dua kali sehingga ada 246 jendela pembanding unik. Pemicu mencapai AUC 0,721 (0,620–0,802). Aturan baru menandai 46 episode dan aturan lama 12. Frekuensi indikasi di seluruh jendela juga naik dari 3,7% menjadi 20,9%.

Pada frekuensi sekitar 20,9%, jumlah hujan tiga hari menandai 47 episode. Dalam [tabulasi tambahan](paired-windows.csv), kedua pendekatan menandai 43 episode yang sama. Tiga episode hanya ditandai aturan baru, empat hanya ditandai jumlah hujan, dan 51 tidak ditandai keduanya. Selisih AUC pemicu terhadap jumlah hujan adalah −0,013 (−0,041 hingga +0,016). Belum ada bukti keunggulan atau kesetaraan. Pembanding tiga hari, tabulasi silang dan analisis mengeluarkan satu klaster bergiliran bersifat eksploratif untuk periode ini.

## Angka dan batas bukti

| Pertanyaan | Bukti | Hal yang belum terjawab |
|---|---|---|
| Kapan longsor terjadi | [Hasil historis](../results/rq_l23_ringkasan.md) dan [protokol](../PROTOKOL_LONGSOR.md) | Kinerja di lereng spesifik dan peluang kejadian absolut |
| Kapan terbit berita longsor | [Hasil prakiraan](../results/rq_l4_ringkasan.md) dan [pembanding](../results/rq_l4_pembanding.md) | Tanggal serta lokasi peristiwa setelah audit manusia dan validasi bulan lain |
| Transfer ke banjir | [111 episode berpasangan](../results/rq_f_ringkasan.md), AUC 0,674 (0,565–0,765) | [Perbandingan tiga hari](../results/rq_f_pembanding.md), audit manual dan pengujian periode baru |
| Hujan lebat | [46 hari-stasiun dari 1.175](../results/rq_h_ringkasan.md), AUC 0,571 (0,484–0,653) | Interval mencakup 0,5. Ambang calon 37,5 mm tetap menunggu pengujian terpisah |
| Gempa | [Kalibrasi beku](../results/gempa_kalibrasi.md) | Uji konfirmatori sesudah jendela waktu dan jumlah minimum terpenuhi |
| Tanya SIGAP | [Evaluasi luring dan perbandingan pada soal yang sama](../validasi_asisten/README.md) | Dua penilai manusia. Susulan Gemini hanya dipersiapkan, tanpa panggilan API |
| Kinerja Medan | [Eksperimen lokal terisolasi](../../docs/kinerja-medan-2026-12-21.md) | Masih perlu verifikasi setelah rilis untuk menarik kesimpulan tentang Azure |

Banjir, hujan, gempa, AI dan kinerja disimpan sebagai kajian terpisah. Unit ukur, sumber label dan waktu pengujian berbeda. Tidak ada skor gabungan lintas kajian.

## Pekerjaan yang menentukan kesiapan pengiriman

1. **Penilaian kejadian.** Gunakan hanya [paket audit tanpa skor](../audit_kejadian/README.md#reproduksi) untuk penilai kejadian. Jangan berikan naskah, skor individual atau catatan peneliti. Protokol meminta minimal nomor 1–60 per bahaya dalam urutan asli. Saat ini 0 dari 109 longsor dan 0 dari 115 banjir sudah dinilai. Gunakan [alat audit](../audit_kejadian/README.md) untuk menilai kelengkapan serta menghitung ketepatan lokasi, tanggal, status kejadian dan analisis sensitivitas. Laporkan juga berita yang tidak dapat diverifikasi.
2. **Validasi waktu berikutnya.** Ikuti [jadwal Desember](DESEMBER.md). Arsip berita 7 Desember telah dilengkapi. Jangan memilih ambang lagi berdasarkan data yang hendak diuji. Simpan periode tanpa [produk CEWS](../cews_bmkg/README.md) sebagai data tidak tersedia. Draf permohonan data masih lokal.
3. **Penulis dan pembimbing.** Konfirmasikan urutan nama, afiliasi, korespondensi, kontribusi, pendanaan, konflik kepentingan dan izin penggunaan sumber. Periksa penafsiran, penyebutan produk resmi, hak distribusi peta, kutipan dan bagian penggunaan AI. Pastikan istilah yang dipakai untuk laporan gerakan tanah sesuai dengan inventaris. Tambahkan hasil audit dan tinjau kesimpulan sebelum menandatangani naskah.
4. **Jurnal tujuan.** Format kerja mengacu pada [panduan terperinci International Journal of Geoinformatics](https://ijg.e-geoinfo.com/index.php/journal/libraryFiles/downloadPublic/57), dengan ukuran A4, abstrak 200–300 kata, lima kata kunci dan sitasi bernomor. Panduan terperinci mencontohkan isi 10 pt sedangkan [daftar periksa pengiriman](https://ijg.e-geoinfo.com/index.php/journal/about/submissions) mencantumkan 12 pt. Draf mengikuti panduan terperinci. Konfirmasikan format akhir dan indeks untuk tahun dan kategori sasaran. Status Q2 belum dikonfirmasi.
5. **Transparansi.** [Ketentuan AI jurnal](https://ijg.e-geoinfo.com/index.php/journal/libraryFiles/downloadPublic/55) meminta nama alat, lingkup pemakaian, tingkat pengawasan manusia dan tanggung jawab penulis. Bantuan mencakup pemrograman, pengolahan data, pencarian sumber, penyajian angka dan penyiapan teks. Penulis perlu menulis serta memeriksa sendiri interpretasi ilmiah dan memastikan lingkup pemakaian diperbolehkan sebelum pengiriman. Jangan menyatakan pemeriksaan manusia selesai sampai benar-benar dilakukan.

## Reproduksi hasil

[Catatan verifikasi](verifikasi.json) memuat sembilan tabel dengan total 1.974 baris. Tabel tersebut mencakup ringkasan dan observasi, sehingga total baris tidak menyatakan ukuran sampel penelitian. Setiap nilai numerik dibandingkan dengan toleransi absolut 10⁻¹² dan relatif nol. Hash SHA-256 memakai akhir baris LF. Tabel yang sudah dilacak Git tetap utuh.

Gunakan akar repositori dan lingkungan Python sesuai [panduan riset](../README.md). Pengulangan historis memerlukan cache cuaca, inventaris, sampel PVMBG dan berkas terkait di `research/data`. Peta memerlukan cache batas provinsi atau basis data sesuai skrip 13. Pengulangan prakiraan memakai objek Git `5b0aef1066327b3b3f10d2aa533683b75d41df9d`, tabel beku dan riwayat penguncian di `origin/main`. Perintah berikut tidak menjalankan uji Desember.

~~~powershell
$py = 'research/.venv/Scripts/python.exe'
& $py research/publikasi/verifikasi.py
if ($LASTEXITCODE -ne 0) { throw 'Tabel belum terverifikasi' }
& $py research/publikasi/pasangan.py
& $py research/publikasi/gambar.py
& $py -m unittest discover -s research/tests
& $py -m unittest discover -s research/cews_bmkg
~~~

Untuk pengulangan sebagian, gunakan misalnya `verifikasi.py --studi historis longsor`. Opsi itu mencetak hasil tanpa mengganti laporan lengkap. Pemrosesan hujan memerlukan waktu lebih panjang karena 2.000 pengambilan ulang per pengelompokan. Penghitungan historis memeriksa model yang sudah dibekukan dan tidak menaksir ulang koefisiennya.

Langkah berikut memerlukan naskah dari penulis. Sunting salinan lokal `artikel.md` lalu jalankan `word.py` menggunakan Python dengan `python-docx` dan `Pillow` untuk membuat ulang DOCX. Ekspor PDF dari Word dan periksa tampilan seluruh halaman sesudahnya. Skrip menulis ulang hasil yang memakai nama sama. Simpan hasil penyuntingan langsung di Word dengan nama baru. PDF dan ZIP pembimbing diabaikan oleh Git proyek. Simpan salinan lokal untuk pembimbing.

## Catatan pengujian lokal

Pada 21 Desember, rangkaian utama menjalankan 436 tes riset. Sebanyak 433 lulus dan tiga dilewati. Dua uji regresi yang membutuhkan arsip kemudian lulus secara terpisah dengan `SIGAP_UJI_ARSIP=1`. Satu uji lama khusus konfigurasi v0.2 tidak berlaku. Keempat uji pemeriksa CEWS lulus. Tidak ada pengisian penilaian manusia secara otomatis.
