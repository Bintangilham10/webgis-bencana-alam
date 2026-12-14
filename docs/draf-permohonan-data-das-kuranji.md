# Draf: memperoleh batas resmi DAS Kuranji

Ditulis 14 Desember 2026. **Ini draf. Belum ada permohonan yang dikirim kepada siapa pun, dan tidak ada geometri DAS yang diunduh atau dibuat.** Mengirim atau tidak adalah keputusan pemilik proyek.

Latar belakangnya ada di [analisis-wilayah-tahap-2.md](analisis-wilayah-tahap-2.md), bagian 4.1: batas resmi DAS Kuranji ada, tetapi SIGAP saat ini hanya menganalisis wilayah administrasi. Batas Kota Padang **bukan** batas DAS Kuranji, dan tidak dipakai sebagai penggantinya.

## 1. Yang sudah diketahui tentang datanya

| Hal | Isi | Cara diketahui |
|---|---|---|
| Lapisan | `DAS_AR_50K_03_2025`, layanan `Peta_Interaktif_2026/DAS_AR_50K` di geoportal planologi Kementerian Kehutanan, skala 1:50.000 | dibuka langsung 14 Desember 2026, tanpa login, tanpa mengambil geometri |
| Objeknya | Kode DAS `0410027`, nama "Kuranji", luas 21.331,34 ha (213,3 km²), BPDAS Agam Kuantan, acuan WGS 1984 | dibaca langsung dari jawaban layanan untuk satu titik (100,42° BT, 0,905° LS) |
| Dasar hukum | Keputusan Menteri Kehutanan Nomor 150 Tahun 2025 tentang Penetapan Batas Daerah Aliran Sungai | nomornya dibaca langsung dari keterangan lapisan; isi keputusan dibaca agen riset, belum dibaca ulang oleh penulis |
| Pemilik data | Direktorat Perencanaan dan Evaluasi Pengelolaan DAS, Ditjen PDASRH, Kementerian Kehutanan | dari keterangan layanan |
| Syarat pakai | Tidak ditemukan lisensi terbuka. Menurut pembacaan agen riset atas Permenhut 2/2026: pengguna umum mendapat layanan peta web atau gambar, perguruan tinggi dapat memperoleh format GIS, pengguna wajib mencantumkan sumber dan melaporkan pemakaian dalam enam bulan | **belum dibaca ulang oleh penulis**; baca peraturannya sebelum mengirim |

Yang **belum** diperiksa: alamat surat dan surel, formulir atau portal permohonan, lama layanan, dan apakah permohonan mahasiswa harus lewat surat pengantar kampus. Semua itu perlu dilihat di situs resmi kementerian atau ditanyakan ke BPDAS sebelum draf di bawah dipakai.

## 2. Pilihan cara memperoleh batasnya

| Pilihan | Sumber dan lisensi | Metode | Keterbatasan | Penilaian |
|---|---|---|---|---|
| A. Permohonan data format GIS ke pemilik data (pusat) | Kementerian Kehutanan; pemakaian menurut ketentuan layanan datanya, dengan pencantuman sumber | Surat permohonan (draf di bagian 4), biasanya dengan surat pengantar dari kampus | Butuh waktu; syarat dan alurnya belum diperiksa | **Disarankan.** Jalur yang disebut aturannya untuk perguruan tinggi, dan hasilnya batas resmi dengan dasar hukum yang jelas |
| B. Permohonan lewat BPDAS Agam Kuantan (unit pelaksana di wilayah Sumatera Barat) | sama dengan A | Surat atau kunjungan ke kantor BPDAS; bisa sekaligus menanyakan data pendukung DAS Kuranji | Kewenangan memberi data format GIS di tingkat balai belum diperiksa | Layak dicoba bersamaan dengan A, terutama bila dosen pembimbing punya kontak di sana |
| C. Memakai layanan peta web sebagai lapisan tampilan saja | Layanan peta kementerian, dengan atribusi | Garis batas DAS ditampilkan sebagai gambar dari layanan itu, tanpa menyimpan geometrinya | **Tidak bisa dipakai untuk menghitung** luas kelas, catatan, atau bidang terluas: mesin potong SIGAP butuh poligonnya. Bergantung pada server pihak lain saat dibuka | Hanya untuk konteks visual; tidak menjawab kebutuhan analisis per DAS |
| D. HydroBASINS (data ilmiah terbuka) | HydroSHEDS, lisensi terbuka dengan atribusi | Unduh poligon tingkat terdalam | Bukan batas resmi Indonesia. Menurut dokumentasinya daerah aliran pesisir kecil digabung sampai ±500 km², jadi DAS Kuranji (±213 km²) kemungkinan tidak berdiri sendiri | Tidak disarankan sebagai "DAS Kuranji". Paling jauh sebagai pembanding ilmiah, dengan nama yang berbeda |
| E. Menurunkan batas sendiri dari DEM | DEM terbuka (mis. Copernicus GLO-30) | Delineasi hidrologi (arah aliran, akumulasi, titik keluaran) | Hasilnya **perkiraan**, bergantung pada DEM, ambang, dan titik keluaran, dan akan berbeda dari batas resmi. Luas DAS Kuranji di publikasi saja berkisar 202,7 sampai 224,7 km² | **Tidak dikerjakan.** Arahan proyek: tidak membuat poligon perkiraan |

## 3. Yang akan dilakukan SIGAP setelah batasnya boleh dipakai

1. Poligon disimpan dengan sumber, dasar hukum, skala, dan tanggal perolehannya; batas administrasi tidak diubah.
2. Mesin potong yang sama dipakai: luas tiap kelas bahaya di dalam DAS, catatan longsor, bidang kelas tinggi terluas, dan kelas terhadap medan.
3. Labelnya ditulis lengkap, mis. "Batas DAS Kuranji, Kementerian Kehutanan, pemutakhiran Maret 2025 (Kepmenhut 150/2025), skala 1:50.000".
4. Raster kelas bahaya berukuran ±550 m, sedangkan batas DAS berskala 1:50.000: di tepi DAS selisih kecil antara keduanya wajar dan akan ditulis sebagai batas tafsir.
5. Kewajiban pengguna data (pencantuman sumber, pelaporan pemakaian) dicatat di dokumen proyek supaya tidak terlewat.

## 4. Draf surat permohonan

Bagian dalam kurung siku diisi pemilik proyek. Tujuan surat dan alamatnya perlu disesuaikan dengan hasil pemeriksaan bagian 1.

> [Tempat], [tanggal]
>
> Nomor: [nomor surat, bila dari kampus]
> Lampiran: 1 (satu) berkas
> Perihal: Permohonan data batas Daerah Aliran Sungai Kuranji untuk keperluan akademik
>
> Yth. [Direktur Perencanaan dan Evaluasi Pengelolaan Daerah Aliran Sungai, Direktorat Jenderal PDASRH, Kementerian Kehutanan / Kepala BPDAS Agam Kuantan]
> di [alamat]
>
> Dengan hormat,
>
> Saya, [nama lengkap], mahasiswa [program studi], [fakultas], Telkom University, NIM [nomor], sedang mengerjakan tugas besar mata kuliah [nama mata kuliah] di bawah bimbingan [nama dosen]. Tugas itu berupa aplikasi WebGIS kebencanaan (SIGAP Bencana) yang menghitung luas kelas bahaya banjir dan tanah longsor InaRISK BNPB di dalam satu wilayah kajian.
>
> Saat ini aplikasi itu hanya menghitung per wilayah administrasi. Kami bermaksud menambahkan analisis per daerah aliran sungai, dimulai dari DAS Kuranji di Sumatera Barat, dengan batas resmi yang ditetapkan Kementerian Kehutanan. Untuk itu kami memohon data berikut:
>
> 1. Batas DAS Kuranji (kode DAS 0410027) dari peta batas DAS hasil pemutakhiran yang ditetapkan dengan Keputusan Menteri Kehutanan Nomor 150 Tahun 2025, skala 1:50.000, dalam format GIS (shapefile atau GeoJSON), sistem koordinat WGS 1984.
> 2. Atribut yang menyertainya: kode DAS, nama DAS, luas, dan wilayah kerja BPDAS.
> 3. Bila tersedia, keterangan metadata: sumber data, tahun, dan ketelitian.
>
> Data akan dipakai hanya untuk keperluan akademik dan tidak diperjualbelikan. Kami bersedia:
>
> 1. mencantumkan sumber data pada aplikasi, laporan, dan setiap hasil cetaknya;
> 2. tidak menyebarluaskan data mentah kepada pihak lain;
> 3. menyampaikan laporan pemakaian data sesuai ketentuan layanan data yang berlaku; dan
> 4. menyampaikan salinan hasil tugas bila diperlukan.
>
> Sebagai bahan pertimbangan kami lampirkan [surat pengantar dari program studi / kartu tanda mahasiswa / ringkasan rencana pemakaian data].
>
> Atas perhatian dan bantuan Bapak/Ibu, kami mengucapkan terima kasih.
>
> Hormat saya,
>
> [nama lengkap]
> [NIM, program studi, nomor telepon, alamat surel kampus]
>
> Mengetahui,
> [nama dosen pembimbing, NIP/NIDN]

## 5. Sebelum mengirim

- [ ] Baca ulang Permenhut 2/2026 dan Kepmenhut 150/2025 (tautan di bagian 8 dokumen tahap 2), terutama syarat pemohon dan kewajiban pengguna.
- [ ] Periksa di situs resmi kementerian atau tanyakan ke BPDAS: kepada siapa surat dialamatkan, lewat surat, surel, atau portal, dan lampiran yang diminta.
- [ ] Tanyakan ke dosen pembimbing apakah permohonan sebaiknya atas nama program studi.
- [ ] Putuskan pilihan A, B, atau keduanya.
- [ ] Sesudah data diterima: catat tanggal, pemberi, dan syarat pakainya di dokumen proyek sebelum dimuat ke basis data.
