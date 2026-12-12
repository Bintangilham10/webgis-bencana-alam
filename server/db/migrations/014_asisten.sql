-- Asisten tanya-jawab (routes/asisten.js): satu baris per pertanyaan yang dijawab.
-- Dipakai untuk batas pertanyaan per hari, dan untuk mengukur waktu jawab serta
-- pemakaian token di layanan yang berjalan.
--
-- Yang sengaja TIDAK disimpan: isi pertanyaan, isi jawaban, alamat IP, dan lokasi
-- pengguna. Pertanyaan bisa memuat alamat atau keadaan pribadi seseorang, dan
-- evaluasi asisten memakai kumpulan pertanyaan sendiri, bukan percakapan pengguna.
CREATE TABLE asisten_log (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at    timestamptz NOT NULL DEFAULT now(),
  model         text NOT NULL,              -- mis. gemini-3.8-flash
  prompt_versi  text NOT NULL,              -- hash petunjuk + daftar alat (asisten/prompt.js)
  status        text NOT NULL,              -- ok, terpotong, kosong, diblokir, batal, atau galat_<jenis>
  putaran       smallint NOT NULL,          -- jumlah panggilan ke model
  alat          text[] NOT NULL DEFAULT '{}', -- nama alat yang dipanggil, berurutan
  token_masuk   integer,
  token_keluar  integer,
  token_pikir   integer,
  ms_total      integer NOT NULL,           -- dari permintaan diterima sampai jawaban selesai
  ms_model      integer,
  ms_alat       integer
);
CREATE INDEX asisten_log_created_idx ON asisten_log (created_at DESC);
