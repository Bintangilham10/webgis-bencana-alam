-- Hasil "Kelas terhadap medan" per kab/kota (risk/medan-layanan.js, rute
-- /api/analisis-wilayah/:kode/medan): ketinggian dan lereng tiap kelas bahaya.
--
-- Menghitungnya berarti mengambil ubin elevasi dari luar negeri (beberapa detik, kadang
-- puluhan detik), sedangkan hasilnya tetap selama batas wilayah, raster kelas, dan cara
-- hitungnya tidak berubah. Karena itu tiap wilayah dihitung sekali dan disimpan di
-- sini; simpanan di memori API hilang tiap kali API dimulai ulang.
--
-- versi = sidik cara hitung + raster kelas + batas wilayah. Baris yang sidiknya tidak
-- lagi cocok diabaikan dan ditimpa saat wilayah itu diminta, jadi tabel ini boleh
-- dikosongkan kapan saja (TRUNCATE medan_kelas) tanpa akibat selain hitung ulang.
CREATE TABLE medan_kelas (
  kode         text PRIMARY KEY REFERENCES wilayah (kode) ON DELETE CASCADE,
  versi        text NOT NULL,
  hasil        json NOT NULL,                      -- { longsor: {...}, banjir: {...} } seperti jawaban rute
  dihitung_at  timestamptz NOT NULL DEFAULT now(),
  lama_ms      integer NOT NULL                    -- lama hitungan saat itu, termasuk mengambil ubin
);
