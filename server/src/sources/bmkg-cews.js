import { query } from '../db.js';
import { memoize } from '../lib/cache.js';
import { fetchJson, HttpError, postForm } from '../lib/http.js';
import { CEWS_LEVELS, createGazetteer, dasarianOf, fetchDasarian, pad2, wibDate } from '../lib/recorder.js';

// Peringatan Dini Curah Hujan Tinggi BMKG (CEWS): level per kab/kota untuk satu
// dasarian (tanggal 1–10, 11–20, 21–akhir bulan). Daftar per level dicocokkan ke
// kode Kepmendagri dengan gazeter yang sama dengan perekam arsip.
export const LEVEL_LABELS = ['Aman', 'Waspada', 'Siaga', 'Awas'];
export const ATTRIBUTION = 'Peringatan dini curah hujan tinggi: BMKG (CEWS)';
export const PAGE_URL = 'https://cews.bmkg.go.id/';

// Produk dasarian jarang berubah; 3 jam cukup untuk menangkap revisi. Selama
// produk dasarian berjalan belum terbit (mis. 1 Okt 2026 pagi), BMKG diperiksa
// lagi tiap 30 menit supaya peringatan yang baru terbit tidak tertahan cache.
const CACHE_TTL_MS = 3 * 60 * 60 * 1000;
const UNPUBLISHED_TTL_MS = 30 * 60 * 1000;
// Data dari arsip perekam (lihat fetchArchivedLevels) disimpan 1 jam, lalu dibaca ulang.
const ARCHIVE_TTL_MS = 60 * 60 * 1000;
// Sesudah gagal (BMKG dan arsip), sumber baru dihubungi lagi setelah jeda ini.
// Tanpa jeda, tiap cek risiko dan tiap pemuatan peta mengirim permintaan baru ke BMKG.
export const RETRY_AFTER_FAILURE_MS = 10 * 60 * 1000;
// BMKG yang menolak (HTTP 403) tidak ditanya lagi selama ini; arsip tetap dibaca tiap
// jeda di atas. Sejak 7 Des 2026 cews.bmkg.go.id menolak server ini, dan pada 13 Des
// 2026 jawabannya kepada program apa pun berupa halaman pemeriksaan anti-bot ("Just a
// moment..."), jadi bertanya tiap 10 menit hanya menambah permintaan yang pasti gagal.
// Sama dengan jeda perekam (CHECK_REFUSED_HOURS); pemeriksaan itu tidak diakali.
export const REFUSAL_PAUSE_MS = 6 * 60 * 60 * 1000;
// Tanda di jawaban API bila CEWS tidak tersedia karena BMKG menolak dan arsip perekam
// tidak punya dasarian itu. Klien menampilkannya sebagai "tidak tersedia", bukan galat.
export const REASON_REFUSED = 'sumber_menolak';
const REFUSED_MESSAGE = 'BMKG menolak akses otomatis (HTTP 403)';
export const isRefusal = (err) => err?.status === 403;

// Kegagalan CEWS dalam bentuk yang dipakai jawaban API: { error } atau { error, reason }.
export function failureOf(err) {
  if (!isRefusal(err)) return { error: err.message };
  const archive = err.archiveFailed ? 'arsip perekam tidak dapat diperiksa' : 'arsip perekam belum memuat dasarian ini';
  return { error: `${REFUSED_MESSAGE} dan ${archive}`, reason: REASON_REFUSED };
}
const PAUSE_MS = 300;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Arsip perekam SIGAP (cabang arsip-data di repo ini) menyimpan produk CEWS yang sama,
// direkam dari GitHub Actions tiap beberapa jam. Dipakai sebagai cadangan bila BMKG
// menolak server ini: pada 7 Des 2026 cews.bmkg.go.id mulai menjawab 403 untuk server
// produksi, dan beberapa jam kemudian juga untuk perekam. Arsip karena itu hanya
// memuat dasarian yang terekam sebelum penolakan (atau yang dimasukkan manual).
export const ARCHIVE_REPO = process.env.SIGAP_ARCHIVE_REPO ?? 'Bintangilham10/webgis-bencana-alam';
const ARCHIVE_BRANCH = 'arsip-data';
export const archiveListUrl = ({ year, month }) =>
  `https://api.github.com/repos/${ARCHIVE_REPO}/contents/bmkg-cews/${year}/${pad2(month)}?ref=${ARCHIVE_BRANCH}`;
export const ARCHIVE_STATUS_URL = `https://raw.githubusercontent.com/${ARCHIVE_REPO}/${ARCHIVE_BRANCH}/bmkg-cews/status.json`;

function validRegion(entry) {
  return typeof entry?.provinsi === 'string' && entry.provinsi.trim() !== ''
    && typeof entry.kab_kota === 'string' && entry.kab_kota.trim() !== '';
}

// Level satu dasarian dari arsip perekam: { levels, recorded_at, checked_at }, atau
// null bila arsip belum punya dasarian itu. Tiap revisi produk disimpan sebagai berkas
// `dasarian-{num}__{hash}.json`; yang dipakai revisi yang terakhir terlihat.
// `checked_at` = kapan level ini terakhir dicocokkan dengan BMKG: pembacaan terakhir
// perekam yang BERHASIL (`last_ok_at` di status.json), atau saat revisi ini pertama
// terekam bila itu lebih baru atau `last_ok_at` belum ada. `checked_at` di status.json
// tidak dipakai: waktu itu ikut maju saat BMKG menolak perekam, sehingga pada 8-10 Des
// 2026 level yang terakhir dicocokkan 7 Des tampil seolah baru diperiksa.
export async function fetchArchivedLevels(dasarian, fetch = fetchJson) {
  const options = { timeoutMs: 15_000, retries: 0 };
  let files;
  try {
    files = await fetch(archiveListUrl(dasarian), options);
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) return null;
    throw err;
  }
  if (!Array.isArray(files)) throw new Error('Daftar arsip CEWS tidak valid');
  const prefix = `dasarian-${dasarian.num}__`;
  const matches = files.filter((file) => file.name?.startsWith(prefix) && file.download_url);
  const records = await Promise.all(matches.map((file) => fetch(file.download_url, options)));
  if (!records.length) return null;
  for (const record of records) {
    // Periksa juga isi berkas, bukan hanya nama pada daftar arsip.
    const period = record?.dasarian;
    if (!period || period.year !== dasarian.year || period.month !== dasarian.month || period.num !== dasarian.num) {
      throw new Error('Periode arsip CEWS tidak sesuai');
    }
    const complete = CEWS_LEVELS.every((name) => {
      const rows = record.levels?.[name];
      return Array.isArray(rows) && rows.every(validRegion);
    });
    if (!complete || typeof record.first_seen_at !== 'string' || !Number.isFinite(Date.parse(record.first_seen_at))) {
      throw new Error('Arsip CEWS tidak lengkap');
    }
  }
  const latest = records.sort((a, b) => Date.parse(a.first_seen_at) - Date.parse(b.first_seen_at)).at(-1);
  if (!CEWS_LEVELS.some((name) => latest.levels[name].length)) throw new Error('Arsip CEWS tanpa data wilayah');
  const status = await fetch(ARCHIVE_STATUS_URL, options).catch(() => null);
  const recordedAt = latest.first_seen_at;
  const checkedAt = Date.parse(status?.last_ok_at) > Date.parse(recordedAt) ? status.last_ok_at : recordedAt;
  return { levels: latest.levels, recorded_at: recordedAt, checked_at: checkedAt };
}

export function dasarianRange({ year, month, num }) {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const [first, last] = [[1, 10], [11, 20], [21, lastDay]][num - 1];
  const day = (d) => `${year}-${pad2(month)}-${pad2(d)}`;
  return { start: day(first), end: day(last) };
}

// { aman: [{ provinsi, kab_kota }], waspada: [...], ... } → level tertinggi per kode.
export function codeLevels(levels, gazetteer) {
  const byCode = {};
  const unmatched = [];
  CEWS_LEVELS.forEach((name, level) => {
    for (const entry of levels[name] ?? []) {
      const wilayah = gazetteer.match(entry.kab_kota, entry.provinsi);
      if (!wilayah) {
        unmatched.push(`${entry.kab_kota} (${entry.provinsi})`);
        continue;
      }
      byCode[wilayah.kode] = Math.max(byCode[wilayah.kode] ?? 0, level);
    }
  });
  return { byCode, unmatched };
}

export async function loadGazetteer() {
  const { rows } = await query(
    `SELECT k.kode, k.nama, k.tingkat, p.nama AS provinsi
     FROM wilayah k JOIN wilayah p ON p.kode = k.induk_kode
     WHERE k.tingkat <> 'provinsi'`,
  );
  return createGazetteer(rows);
}

// Empat POST berurutan (satu per level); jeda perekam 1 detik dipersingkat
// karena di sini ada pengguna yang menunggu, dan hasilnya di-cache 3 jam.
const fetchLevels = (dasarian) =>
  fetchDasarian({ postForm: (url, fields) => postForm(url, fields, { timeoutMs: 20_000 }) }, dasarian, () => sleep(PAUSE_MS));

const ttlOf = (warnings) => {
  if (warnings.source === 'arsip') return ARCHIVE_TTL_MS;
  return warnings.published ? CACHE_TTL_MS : UNPUBLISHED_TTL_MS;
};

// Layanan bersama untuk cek risiko dan layer peta. fetch, gazetteer, archive, dan
// clock bisa diganti saat test supaya tidak memanggil BMKG atau GitHub.
// Bila BMKG tidak bisa dihubungi, level dibaca dari arsip perekam dan hasilnya
// ditandai `source: 'arsip'` dengan `recorded_at`. Bila arsip juga tidak punya
// dasarian itu, galat BMKG yang dilaporkan, dan selama RETRY_AFTER_FAILURE_MS
// berikutnya galat yang sama dikembalikan tanpa menghubungi sumber lagi.
// Setelah BMKG menolak (HTTP 403), BMKG tidak ditanya selama REFUSAL_PAUSE_MS:
// arsip langsung dibaca, dan galat penolakan itu yang dilaporkan bila arsip kosong.
export function createRainWarnings({ fetch = fetchLevels, gazetteer = loadGazetteer, archive = fetchArchivedLevels, clock = Date.now } = {}) {
  const getGazetteer = memoize(gazetteer, 24 * 60 * 60 * 1000);
  let refusal = null;
  const fetchUnlessRefused = async (dasarian) => {
    if (refusal && refusal.until > clock()) throw refusal.error;
    try {
      const levels = await fetch(dasarian);
      refusal = null;
      return levels;
    } catch (err) {
      if (isRefusal(err)) refusal = { error: err, until: clock() + REFUSAL_PAUSE_MS };
      throw err;
    }
  };
  const load = memoize(async (key) => {
    const [year, month, num] = key.split('-').map(Number);
    const dasarian = { year, month, num };
    let levels;
    let archived = null;
    try {
      levels = await fetchUnlessRefused(dasarian);
    } catch (err) {
      try {
        archived = await archive(dasarian);
      } catch {
        // Pisahkan arsip yang tidak bisa diperiksa dari arsip yang belum ada.
        // Error penolakan disimpan untuk percobaan berikutnya, jangan diubah.
        if (isRefusal(err)) throw Object.assign(new Error(err.message, { cause: err }), { status: 403, archiveFailed: true });
        throw err;
      }
      if (!archived) throw err;
      levels = archived.levels;
    }
    const { byCode, unmatched } = codeLevels(levels, await getGazetteer());
    const counts = Object.fromEntries(CEWS_LEVELS.map((name) => [name, levels[name]?.length ?? 0]));
    return {
      dasarian: { ...dasarian, ...dasarianRange(dasarian) },
      // Sebelum BMKG menerbitkan produk dasarian ini, semua daftar kosong.
      published: Object.values(counts).some((n) => n > 0),
      counts,
      by_code: byCode,
      unmatched,
      // Dari arsip: saat level ini terakhir dicocokkan dengan BMKG (lihat fetchArchivedLevels),
      // bukan saat server membaca arsip.
      fetched_at: archived ? archived.checked_at : new Date().toISOString(),
      ...(archived ? { source: 'arsip', recorded_at: archived.recorded_at } : {}),
    };
  }, CACHE_TTL_MS, { ttlFor: ttlOf });

  const failures = new Map();
  return (now = new Date()) => {
    const { year, month, num } = dasarianOf(wibDate(now));
    const key = `${year}-${month}-${num}`;
    const failed = failures.get(key);
    if (failed && failed.until > clock()) return Promise.reject(failed.error);
    return load(key).catch((err) => {
      failures.set(key, { error: err, until: clock() + RETRY_AFTER_FAILURE_MS });
      throw err;
    });
  };
}

// Level untuk satu kab/kota: null bila produk belum terbit atau kode tidak ada;
// kab/kota yang tidak tercantum di daftar mana pun dianggap Aman.
export function levelFor(warnings, kode) {
  if (!warnings?.published || !kode) return null;
  return warnings.by_code[kode] ?? 0;
}
