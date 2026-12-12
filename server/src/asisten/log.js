import { query } from '../db.js';

// Catatan pemakaian asisten (tabel asisten_log, migrasi 014). Isi pertanyaan dan
// jawaban tidak disimpan; lihat keterangan di berkas migrasinya.

// Pertanyaan yang sudah dijawab hari ini (hari UTC), untuk batas harian.
export async function countToday(now = new Date()) {
  const { rows } = await query(
    `SELECT count(*)::int AS n FROM asisten_log
     WHERE created_at >= date_trunc('day', $1::timestamptz AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
    [now],
  );
  return rows[0].n;
}

export async function record({ model, promptVersion, status, rounds, tools, usage, msTotal, timing }) {
  await query(
    `INSERT INTO asisten_log (model, prompt_versi, status, putaran, alat, token_masuk, token_keluar, token_pikir, ms_total, ms_model, ms_alat)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [model, promptVersion, status, rounds, tools, usage?.input ?? null, usage?.output ?? null, usage?.thinking ?? null, msTotal, timing?.model ?? null, timing?.tools ?? null],
  );
}
