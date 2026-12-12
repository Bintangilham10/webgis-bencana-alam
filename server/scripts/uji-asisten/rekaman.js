// Rekaman layanan luar untuk evaluasi asisten (research/PROTOKOL_ASISTEN.md, bagian 3).
// cek_risiko dan cari_lokasi membaca layanan yang isinya berubah dari jam ke jam
// (InaRISK, Open-Meteo, PVMBG, BMKG, Nominatim). Supaya tiap ulangan dan tiap
// kondisi melihat data yang sama, jawaban layanan itu disimpan saat pertama kali
// diminta, lalu dijawab dari berkasnya.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

// Dilempar saat merekam dimatikan dan kuncinya tidak ada di berkas.
export class NotRecorded extends Error {}

// Berkas berisi satu baris JSON per rekaman: { jenis, kunci, direkam, nilai } atau
// { jenis, kunci, direkam, galat }. Galat ikut direkam: layanan yang gagal saat
// itu harus gagal juga di ulangan berikutnya.
export function openRecording(file, { record = true, clock = () => new Date() } = {}) {
  const entries = new Map();
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      const entry = JSON.parse(line);
      entries.set(`${entry.jenis}|${entry.kunci}`, entry);
    }
  } else {
    mkdirSync(dirname(file), { recursive: true });
  }
  const pending = new Map();
  let added = 0;

  const replay = (entry) => {
    if (entry.galat) throw new Error(entry.galat);
    // Salinan baru tiap kali, supaya pemanggil tidak bisa mengubah isi rekaman.
    return structuredClone(entry.nilai);
  };

  // wrap(jenis, keyOf, fn) → fungsi bertanda tangan sama dengan fn. Nilai selalu
  // dikembalikan sesudah lewat JSON (tanggal menjadi teks), juga pada panggilan
  // pertama, supaya panggilan pertama dan pemutaran ulang tidak berbeda.
  function wrap(jenis, keyOf, fn) {
    return async (...args) => {
      const kunci = keyOf(...args);
      const id = `${jenis}|${kunci}`;
      if (entries.has(id)) return replay(entries.get(id));
      if (!record) throw new NotRecorded(`Tidak ada rekaman ${jenis} untuk "${kunci}".`);
      // Permintaan bersamaan untuk kunci yang sama menunggu satu panggilan.
      if (!pending.has(id)) {
        pending.set(
          id,
          (async () => {
            const entry = { jenis, kunci, direkam: clock().toISOString() };
            try {
              entry.nilai = JSON.parse(JSON.stringify((await fn(...args)) ?? null));
            } catch (err) {
              entry.galat = err.message;
            }
            entries.set(id, entry);
            appendFileSync(file, `${JSON.stringify(entry)}\n`);
            added++;
            pending.delete(id);
            return entry;
          })(),
        );
      }
      return replay(await pending.get(id));
    };
  }

  return {
    wrap,
    get: (jenis, kunci) => entries.get(`${jenis}|${kunci}`) ?? null,
    size: () => entries.size,
    added: () => added,
  };
}

// Kunci rekaman yang dipakai pelari uji dan penyusun kunci jawaban.
export const riskKey = (lat, lon) => `${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}`;
export const placeKey = (q) => String(q).trim().toLowerCase();
