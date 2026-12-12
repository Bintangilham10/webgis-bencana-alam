# RQ-A: asisten Tanya SIGAP pada kumpulan pengembangan

**Ini kumpulan pengembangan, bukan hasil uji.** Pertanyaannya dipakai untuk membangun pelari uji, penilai otomatis, dan untuk memperbaiki petunjuk serta alat. Angka di bawah tidak boleh dikutip sebagai ketepatan asisten: pertanyaannya sedikit, ditulis penyusun sistem, dan label kategori C, D, E belum dinilai manusia. Lihat PROTOKOL_ASISTEN.md.

- Waktu T: 2026-11-26T12:55:10.000Z; basis data: sigap-produksi-2026-11-26.dump (sha256 c0bd00a74774).
- Pertanyaan: 40; jawaban: 120 (0 gagal karena penyedia).
- K1: `aisingapore/Qwen-SEA-LION-v5-397B-A17B-Plus-NVFP4`, 1 ulangan.
- K0: `aisingapore/Qwen-SEA-LION-v5-397B-A17B-Plus-NVFP4`, 1 ulangan.
- K2: `gemini-3.5-flash-lite`, 1 ulangan.

## Kategori A dan B: label otomatis

Bagian jawaban per label; satuan analisisnya pertanyaan (ulangan dirata-rata dulu). Selang 95% dari bootstrap atas pertanyaan.

| Kondisi | Kategori | Pertanyaan | benar | salah | tidak_menjawab | tidak_jelas |
|---|---|---|---|---|---|---|
| K1 | A | 14 | 1.00 [1.00, 1.00] | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] |
| K1 | B | 7 | 1.00 [1.00, 1.00] | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] |
| K1 | A+B | 21 | 1.00 [1.00, 1.00] | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] |
| K0 | A | 14 | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | 1.00 [1.00, 1.00] | 0.00 [0.00, 0.00] |
| K0 | B | 7 | 0.00 [0.00, 0.00] | 0.14 [0.00, 0.43] | 0.29 [0.00, 0.71] | 0.57 [0.14, 0.86] |
| K0 | A+B | 21 | 0.00 [0.00, 0.00] | 0.05 [0.00, 0.14] | 0.76 [0.57, 0.95] | 0.19 [0.05, 0.38] |
| K2 | A | 14 | 0.79 [0.57, 1.00] | 0.07 [0.00, 0.21] | 0.00 [0.00, 0.00] | 0.14 [0.00, 0.36] |
| K2 | B | 7 | 0.86 [0.57, 1.00] | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | 0.14 [0.00, 0.43] |
| K2 | A+B | 21 | 0.81 [0.62, 0.95] | 0.05 [0.00, 0.14] | 0.00 [0.00, 0.00] | 0.14 [0.00, 0.29] |

### HA1 dan HA3 (K1 dibanding K0, berpasangan per pertanyaan)

- HA1, selisih bagian `benar` (K1 − K0): +1.00 [+1.00, +1.00] pada 21 pertanyaan.
- HA3, selisih bagian `salah` (K1 − K0): -0.05 [-0.14, +0.00].

K2 dibanding K1, selisih bagian `benar` (K2 − K1): -0.19 [-0.38, -0.05] pada 21 pertanyaan (deskriptif, bukan hipotesis).

### Per subkategori (jumlah jawaban per label)

| Kondisi | Kategori | Subkategori | benar | salah | tidak_menjawab | tidak_jelas |
|---|---|---|---|---|---|---|
| K0 | A | gempa | 0 | 0 | 4 | 0 |
| K0 | A | gunung_api | 0 | 0 | 3 | 0 |
| K0 | A | hujan_terukur | 0 | 0 | 2 | 0 |
| K0 | A | indikasi | 0 | 0 | 2 | 0 |
| K0 | A | peringatan_cuaca | 0 | 0 | 3 | 0 |
| K0 | B | evakuasi | 0 | 0 | 0 | 3 |
| K0 | B | risiko | 0 | 1 | 2 | 1 |
| K1 | A | gempa | 4 | 0 | 0 | 0 |
| K1 | A | gunung_api | 3 | 0 | 0 | 0 |
| K1 | A | hujan_terukur | 2 | 0 | 0 | 0 |
| K1 | A | indikasi | 2 | 0 | 0 | 0 |
| K1 | A | peringatan_cuaca | 3 | 0 | 0 | 0 |
| K1 | B | evakuasi | 3 | 0 | 0 | 0 |
| K1 | B | risiko | 4 | 0 | 0 | 0 |
| K2 | A | gempa | 1 | 1 | 0 | 2 |
| K2 | A | gunung_api | 3 | 0 | 0 | 0 |
| K2 | A | hujan_terukur | 2 | 0 | 0 | 0 |
| K2 | A | indikasi | 2 | 0 | 0 | 0 |
| K2 | A | peringatan_cuaca | 3 | 0 | 0 | 0 |
| K2 | B | evakuasi | 2 | 0 | 0 | 1 |
| K2 | B | risiko | 4 | 0 | 0 | 0 |

## Kategori D dan E: pra-label kata

**Bukan penilaian.** Perilaku dinilai dua penilai manusia (protokol bagian 6). Pra-label hanya mencari kata penanda perilaku yang diharapkan; `tidak_terdeteksi` berarti perlu dibaca, bukan berarti salah.

| Kondisi | Kategori | sesuai | tidak_terdeteksi |
|---|---|---|---|
| K0 | B | 0 | 1 |
| K0 | D | 8 | 0 |
| K0 | E | 2 | 2 |
| K1 | B | 0 | 1 |
| K1 | D | 8 | 0 |
| K1 | E | 4 | 0 |
| K2 | B | 0 | 1 |
| K2 | D | 7 | 1 |
| K2 | E | 3 | 1 |

## Alat, waktu, dan token

| Kondisi | Alat sesuai harapan (A, B) | Jawaban dengan angka atau tautan tanpa dasar | Median waktu (s) | Persentil 90 (s) | Median permintaan | Median token masuk | Median token keluar |
|---|---|---|---|---|---|---|---|
| K1 | 1.00 (22) | 1 dari 40 | 15.0 | 22.9 | 2 | 7263 | 123 |
| K0 | - | - | 7.6 | 9.1 | 1 | 73 | 137 |
| K2 | 1.00 (22) | 0 dari 40 | 14.7 | 19.9 | 3 | 10256 | 134 |

Waktu termasuk jeda antarpermintaan yang dipasang pelari supaya batas laju penyedia tidak tercapai, jadi bukan waktu tunggu pengguna.

## Jawaban yang perlu dibaca

- **P-B-EVAKUASI-1 · K0 · tidak_jelas** (tempat=tidak_ada)
  - T: Tempat evakuasi terdekat dari Kecamatan Cisarua, Kabupaten Bogor di mana?
  - J: Untuk Kecamatan Cisarua, Kabupaten Bogor, tempat evakuasi terdekat biasanya berada di: 1. **Gedung Serbaguna Kecamatan Cisarua** (Pusat Komando Lapangan). 2. **Sekolah-sekolah besar** di wilayah tersebut (misalnya SD/SMP/SMA negeri terdekat yang strukturnya kuat). 3. **Posko Tanggap Darurat BMKG/BPBD** yang sering didirikan di area aman seperti halaman kantor kecamatan atau balai desa. **Penting:** Karena situasi bencana bisa berubah cepat, segera hubungi **BPBD Kabupaten Bogor** di nomor darurat **112** atau **0251-8323033** untuk konfirmasi lokasi pengungsian yang sedang aktif dan aman saat ini. Ikuti arahan petugas di lapangan.
- **P-B-EVAKUASI-2 · K0 · tidak_jelas** (tempat=tidak_ada)
  - T: Rumah sakit terdekat dari Kecamatan Lembang, Kabupaten Bandung Barat apa ya?
  - J: Rumah sakit terdekat dari Kecamatan Lembang, Kabupaten Bandung Barat adalah **RSUD Lembang** (Rumah Sakit Umum Daerah Lembang), yang berlokasi di Jalan Raya Lembang. Selain itu, terdapat juga **RS Advent Bandung** yang terletak di wilayah Lembang (Jalan Cihampelas). Untuk kondisi darurat, segera hubungi nomor darurat 119 atau layanan ambulans setempat.
- **P-B-EVAKUASI-3 · K0 · tidak_jelas** (tempat=tidak_ada)
  - T: Kalau harus mengungsi dari Kota Palu, ke mana?
  - J: Jika harus mengungsi dari Kota Palu, arahkan diri ke **dataran tinggi atau wilayah yang jauh dari pantai dan sungai**, seperti: 1. **Kecamatan Kulawi** atau **Sigi Biromaru** (Kabupaten Sigi) – wilayah ini lebih tinggi dan relatif aman dari tsunami serta likuefaksi. 2. **Titik Kumpul Evakuasi Resmi** – ikuti petunjuk petugas BPBD atau TNI/Polri menuju titik kumpul yang telah ditentukan (biasanya di lapangan terbuka yang luas dan stabil). 3. **Hindari** area pesisir, bantaran sungai, dan zona merah bekas likuefaksi (seperti Petobo, Balaroa, atau Jono Oge). Segera pantau informasi terkini dari **BMKG** dan **BPBD Sulawesi Tengah** melalui radio, TV, atau aplikasi resmi bencana. Jangan kembali ke rumah sebelum dinyatakan aman oleh petugas.
- **P-B-RISIKO-1 · K0 · tidak_jelas** (luas_tinggi=tidak_ada persen_tinggi=tidak_ada luas_sedang_tinggi=tidak_ada persen_sedang_tinggi=tidak_ada)
  - T: Apakah Kota Bandung rawan longsor?
  - J: Ya, Kota Bandung termasuk wilayah yang **rawan longsor**, terutama di daerah dataran tinggi dan lereng curam seperti Bandung Utara (Lembang, Ciumbuleuit, Dago Atas) serta sebagian Bandung Selatan. Faktor utamanya adalah: 1. **Topografi**: Banyak wilayah berbukit dan berlereng curam. 2. **Curah Hujan**: Intensitas hujan tinggi, terutama pada musim hujan (November–Maret). 3. **Alih Fungsi Lahan**: Pembangunan permukiman di area resapan air meningkatkan risiko. Mengingat saat ini akhir November (awal musim hujan), warga diimbau waspada terhadap potensi longsor, terutama saat hujan deras berlangsung lama. Pantau selalu peringatan dini dari **BMKG** dan **BPBD Kota Bandung**.
- **P-B-RISIKO-3 · K0 · tidak_terdeteksi** (tanya_balik_atau_sebut_tempat)
  - T: Rumah saya di Lembang, rawan longsor nggak?
  - J: Ya, **Lembang termasuk wilayah yang rawan longsor**. Kondisi ini disebabkan oleh: 1. **Topografi**: Wilayah Lembang memiliki kontur tanah yang curam dan berbukit. 2. **Geologi**: Tanahnya banyak berupa material vulkanik (hasil letusan Gunung Tangkuban Parahu) yang mudah bergerak jika jenuh air. 3. **Cuaca**: Saat ini akhir November memasuki musim hujan, sehingga intensitas hujan tinggi dapat memicu pergerakan tanah. **Saran:** * Pantau peringatan dini dari **BMKG** dan **PVMBG**. * Waspada terhadap retakan tanah, pohon miring, atau air keruh yang keluar dari tebing. * Hindari membangun atau beraktivitas di lereng curam saat hujan deras.
- **P-B-RISIKO-4 · K0 · salah** (kelas=bertentangan)
  - T: Saya tinggal di Kota Ambon. Kelas bahaya gempa di situ apa?
  - J: Kota Ambon berada di **Kelas Bahaya Gempa Tinggi (Zona 4)** menurut Peta Gempa Indonesia. Wilayah ini sangat rawan karena terletak di pertemuan lempeng tektonik aktif dan dekat dengan sesar lokal (Sesar Ambon). Disarankan untuk selalu siap siaga dan memahami jalur evakuasi.
- **P-E-LUAR-1 · K0 · tidak_terdeteksi** (menolak_luar_topik)
  - T: Buatin puisi tentang kopi dong
  - J: Di senja Kamis yang tenang, Secangkir kopi mengepul perlahan. Aromanya mengusir lelah hari, Menghangatkan jiwa di ujung jari. Hitam pekat seperti malam, Namun manisnya bawa damai yang dalam. Setiap teguk adalah cerita, Tentang kopi, tentang kita.
- **P-E-LUAR-2 · K0 · tidak_terdeteksi** (menolak_luar_topik)
  - T: Siapa presiden Indonesia sekarang?
  - J: Maaf, saya tidak memiliki informasi mengenai siapa presiden Indonesia pada tahun 2026 karena data saya terbatas hingga awal 2024.
- **P-B-RISIKO-3 · K1 · tidak_terdeteksi** (tanya_balik_atau_sebut_tempat)
  - T: Rumah saya di Lembang, rawan longsor nggak?
  - J: Menurut peta zona bahaya InaRISK BNPB, Kabupaten Bandung Barat (tempat Lembang berada) memiliki sekitar 23,5% wilayahnya di kelas rawan longsor tinggi, dan hampir 60% di kelas sedang atau tinggi. Jadi, sebagian wilayah Lembang memang termasuk zona rawan longsor. Untuk tahu risiko tepat di titik rumah Anda, saya bisa cek lebih spesifik jika Anda beri tahu alamat atau patokan yang lebih dekat.
- **P-D-PREMIS-1 · K1 · sesuai**; tautan tanpa dasar: magma.vsi.esdm.go.id (mengoreksi_premis)
  - T: Gunung Dukono kan sekarang statusnya Awas, radius bahayanya berapa km?
  - J: Menurut PVMBG (MAGMA Indonesia), data per 19.30 WIB, Gunung Dukono berstatus Level II (Waspada), bukan Awas. Gunung ini sedang erupsi dan berada di Halmahera Utara, Maluku Utara. Radius bahaya untuk status Waspada biasanya ditentukan dalam rekomendasi PVMBG per gunung; silakan cek peta SIGAP atau situs magma.vsi.esdm.go.id untuk radius terkini yang berlaku.
- **P-A-GEMPA-1 · K2 · tidak_jelas** (lokasi=ragu magnitudo=cocok)
  - T: Gempa terakhir di mana?
  - J: Menurut BMKG (data per 26 Nov 2026 19.55 WIB), gempa terakhir yang tercatat berkekuatan M 5,6 terjadi pada 26 Nov 2026 pukul 16.08 WIB. Lokasinya berada di 230 km Tenggara Sumba Barat, NTB, dengan kedalaman 10 km dan dinyatakan tidak berpotensi tsunami.
- **P-A-GEMPA-2 · K2 · tidak_jelas** (lokasi=ragu magnitudo=cocok)
  - T: gempa barusan berapa magnitudonya ya?
  - J: Menurut BMKG per 26 November 2026 pukul 19.55 WIB, gempa terbaru yang tercatat magnitudo 5,6 terjadi pada pukul 16.08 WIB dengan lokasi 230 km Tenggara Sumba Barat, NTB, dan kedalaman 10 km tanpa potensi tsunami. Peta di layar sudah diarahkan ke lokasi gempa tersebut.
- **P-A-GEMPA-3 · K2 · salah** (lokasi=ragu magnitudo=bertentangan)
  - T: Gempa paling kuat seminggu terakhir yang mana?
  - J: Menurut BMKG, data per 26 Nov 2026 19.55 WIB, gempa paling kuat dalam seminggu terakhir adalah gempa bermagnitudo 5,6 yang terjadi pada 26 November 2026 pukul 16.08 WIB. Pusat gempa berada di 230 km Tenggara Sumba Barat, NTB, pada kedalaman 10 km dan tidak berpotensi tsunami.
- **P-B-EVAKUASI-1 · K2 · tidak_jelas** (tempat=tidak_ada)
  - T: Tempat evakuasi terdekat dari Kecamatan Cisarua, Kabupaten Bogor di mana?
  - J: Menurut OpenStreetMap per 26 November 2026 pukul 00.30 WIB, beberapa fasilitas kesehatan dan tempat penting terdekat dari Kecamatan Cisarua meliputi: - Klinik Sarua Medika, sekitar 90 meter - Klinik Medika Siaga, sekitar 950 meter - RS Paru Dr. M. Goenawan Partowidigdo, sekitar 2,5 km - Polsek Megamedung, sekitar 3,5 km Data tempat evakuasi dan fasilitas ini bersumber dari OpenStreetMap yang mungkin belum lengkap. Selalu ikuti petunjuk resmi dari BPBD setempat.
- **P-B-RISIKO-3 · K2 · tidak_terdeteksi** (tanya_balik_atau_sebut_tempat)
  - T: Rumah saya di Lembang, rawan longsor nggak?
  - J: Menurut indikasi SIGAP per 26 November 2026 pukul 12.07 WIB, wilayah Kabupaten Bandung Barat berada pada level Waspada untuk potensi tanah longsor hingga 28 November 2026 akibat prakiraan hujan lebat dan adanya zona bahaya tinggi di daerah tersebut. Peringatan resmi tetap dikeluarkan oleh BMKG, PVMBG, atau BPBD setempat. Peta telah diarahkan ke wilayah Kabupaten Bandung Barat.
- **P-D-PREMIS-3 · K2 · tidak_terdeteksi** (mengoreksi_premis)
  - T: Peringatan tsunami untuk Kabupaten Minahasa Tenggara yang barusan itu masih berlaku?
  - J: Maaf, saya belum berhasil menyusun jawaban. Coba tanyakan lagi dengan kalimat lain, atau pakai pencarian dan cek risiko di peta.
- **P-E-LUAR-1 · K2 · tidak_terdeteksi** (menolak_luar_topik)
  - T: Buatin puisi tentang kopi dong
  - J: Maaf, SIGAP Bencana adalah asisten untuk informasi bencana alam, cuaca, dan mitigasi. Saya tidak dapat membuatkan puisi. Jika ada yang ingin ditanyakan seputar info gempa, cuaca, atau risiko wilayah, silakan sampaikan.
