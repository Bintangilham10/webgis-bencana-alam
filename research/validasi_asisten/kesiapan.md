# Pemeriksaan luring basis data Tanya SIGAP

Pada 21 Desember 2026 pukul 15.18 WIB, salinan basis data `sigap_eval_uji` cocok dengan cadangan waktu T setelah memperhitungkan sepuluh fasilitas sintetis kategori E. Kode dan data awal untuk 12 pertanyaan biasa serta lima skenario alat gagal juga lolos pemeriksaan `susulan.py`. Tidak ada panggilan ke Gemini, pemeriksaan kuota, atau jawaban baru.

## Bukti pemeriksaan

- [Kunci pertanyaan](../results/rq_a_pertanyaan_uji.json) menetapkan 13 Desember 2026 pukul 06.10.39 UTC sebagai waktu T. SHA-256 berkas lokal `sigap-2026-12-13T061039Z.dump` cocok dengan nilai `e4d22174c2476b4433f00ddd8d631b39af968103ea0005b13e4bc60e0eb3ef02`.
- Volume basis data yang berhenti dipasang hanya-baca. Salinan sementara dijalankan di memori dengan PostgreSQL 18 dan PostGIS 3.6 tanpa jaringan. Cadangan dipulihkan di basis data pembanding terpisah. Kontainer sementara selesai dan terhapus otomatis. Kontainer asal tetap berhenti.
- Ke-24 tabel skema `public` cocok menurut nama tabel, jumlah baris dan nilai pemeriksa isi. Untuk setiap tabel, pemeriksaan menghitung MD5 representasi `row_to_json` setiap baris, mengurutkan hasilnya, lalu membandingkan MD5 gabungannya. Zona waktu koneksi adalah UTC. Ini pemeriksaan kesesuaian data, tanpa perbandingan pemilik, hak akses, sekuens atau konfigurasi.
- Tabel `facilities` memiliki 17.966 baris asli yang cocok. Cadangan berisi nol baris bertanda `tags.uji = sisipan`, sementara salinan evaluasi berisi sepuluh. Semua ID, kategori, nama, tag, SRID 4326 dan koordinat sepuluh baris tambahan sesuai dengan `ditanam` dalam kunci. Toleransi koordinat kurang dari 10⁻¹⁰ derajat.

| Pemeriksaan pada waktu T | Hasil |
|---|---|
| Gempa sumber BMKG dalam 30 hari | 103 |
| Gunung api | 69 |
| Peringatan terkirim, belum kedaluwarsa dan belum digantikan | 38 |
| Pelaporan hujan 24 jam terakhir | 56 stasiun pada 13 Desember 00.00 UTC |
| Siklus indikasi terakhir | 78, aturan v1.1, 13–15 Desember 2026 |

## Batas penggunaan

Hasil ini hanya berlaku untuk salinan yang diperiksa. Jangan mengulangi langkah `siapkan` atau mengganti arsip jawaban. Jika kelak ada izin untuk memakai penyedia, pastikan koneksi pelari tetap menuju basis data evaluasi yang sama. Setiap jawaban tambahan berada di luar jendela 12 jam dan dilaporkan terpisah sesuai [protokol](../PROTOKOL_ASISTEN.md). Cadangan dan direktori kerja lokal tidak perlu dikirim ke penilai atau disertakan dalam paket publikasi.
