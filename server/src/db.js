import pg from 'pg';
import { config } from './config.js';

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });

// Koneksi menganggur yang terputus (mis. basis data dimulai ulang) memancarkan 'error'
// pada pool. Tanpa pendengar, kejadian itu menghentikan seluruh proses API; dengan
// pendengar ini koneksinya cukup dibuang dan permintaan berikutnya membuka yang baru.
pool.on('error', (err) => console.error('Koneksi basis data yang menganggur terputus:', err.message));

export const query = (text, params) => pool.query(text, params);

export async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Satu koneksi tersendiri yang ditutup begitu work(client) selesai. Untuk hitungan
// berat: proses basis data di balik sebuah koneksi tetap menahan memori yang pernah
// dipakainya selama koneksi itu terbuka (terukur 34-77 MB sesudah kueri geometri
// besar), dan koneksi pool bisa terbuka lama. Menutup koneksinya mengembalikan memori
// itu ke sistem, yang penting di server ber-RAM 1 GB.
export async function withDedicatedConnection(work) {
  const client = new pg.Client({ connectionString: config.databaseUrl });
  // Galat koneksi sampai ke pemanggil lewat kueri yang sedang berjalan.
  client.on('error', () => {});
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end().catch(() => {});
  }
}
