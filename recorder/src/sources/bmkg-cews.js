import { contentHash } from '../lib/hash.js';
import { compareDasarian, dasarianOf, hoursSince, nextDasarian, pad2, wibDate } from '../lib/time.js';

// Peringatan Dini Curah Hujan Tinggi BMKG (Climate Early Warning System), per
// dasarian dan per kab/kota. Halaman CEWS memuat daftar wilayah lewat endpoint ini.
export const AREA_URL = 'https://cews.bmkg.go.id/areacoverage.php?req=getareacoverage';
export const LAYER = 'pcht_das';
// Urutan legenda CEWS (dicek dari peta, 27 Sep 2026).
export const LEVELS = ['aman', 'waspada', 'siaga', 'awas'];
// Arsip CEWS di server BMKG dimulai Januari 2022.
export const BACKFILL_FROM = { year: 2022, month: 1, num: 1 };

// Peringatan terbit menjelang dasariannya, dan waktu terbit itu menentukan lead
// time peringatan. Selama dasarian berjalan atau berikutnya belum terbit, BMKG
// diperiksa tiap jam (pemicu luar menjalankan perekam tiap 15 menit), jadi
// first_seen_at tepat sampai ±1 jam. Setelah keduanya terbit, tiap 3 jam untuk
// menangkap revisi.
const CHECK_EVERY_HOURS = 3;
const CHECK_UNPUBLISHED_HOURS = 1;
// Sejak 7 Des 2026 16.00 UTC cews.bmkg.go.id menolak perekam ini dengan HTTP 403; pada
// 13 Des 2026 jawabannya kepada program apa pun berupa halaman pemeriksaan anti-bot
// ("Just a moment..."). Selama ditolak, mencoba tiap jam hanya menambah permintaan
// yang pasti gagal, jadi BMKG dicoba lagi tiap 6 jam dengan satu permintaan.
// Pemeriksaan itu tidak diakali.
export const CHECK_REFUSED_HOURS = 6;
const isRefusal = (err) => err?.status === 403;
const dasarianKey = ({ year, month, num }) => `${year}-${pad2(month)}-${num}`;
const BACKFILL_PER_RUN = 12;
const PAUSE_MS = 1_000;

export const dasarianLabel = ({ year, month, num }) => `${year}-${pad2(month)} dasarian ${num}`;

export async function fetchDasarian(http, { year, month, num }, pause) {
  const levels = {};
  for (const [index, level] of LEVELS.entries()) {
    const text = await http.postForm(AREA_URL, {
      layername: LAYER,
      legendindex: String(index),
      date1: `${year}-${pad2(month)}-01`,
      date2: '',
      num1: String(num),
    });
    levels[level] = parseAreaCoverage(JSON.parse(text));
    await pause(PAUSE_MS);
  }
  return levels;
}

// [{ prov, kabkot: [...] }] → [{ provinsi, kab_kota }]
export function parseAreaCoverage(json) {
  if (!Array.isArray(json)) throw new Error('format CEWS tidak dikenal: bukan array');
  return json.flatMap((p) => {
    if (typeof p.prov !== 'string' || !Array.isArray(p.kabkot)) throw new Error('format CEWS tidak dikenal: prov/kabkot');
    return p.kabkot.map((kab) => ({ provinsi: p.prov, kab_kota: kab }));
  });
}

// Nama kab/kota CEWS dicocokkan ke kode Kepmendagri supaya bisa digabung dengan
// data lain; yang tidak cocok (mis. "KOTA TUBUH AIR") tetap disimpan dengan kode null.
export function withCodes(levels, gazetteer) {
  return Object.fromEntries(
    Object.entries(levels).map(([level, entries]) => [
      level,
      entries.map((e) => ({ ...e, kode: gazetteer?.match(e.kab_kota, e.provinsi)?.kode ?? null })),
    ]),
  );
}

async function saveDasarian({ archive, gazetteer, now }, dasarian, levels) {
  if (Object.values(levels).every((entries) => entries.length === 0)) return null;
  const coded = withCodes(levels, gazetteer);
  const counts = Object.fromEntries(Object.entries(coded).map(([level, entries]) => [level, entries.length]));
  const body = { dasarian, levels: coded };
  const hash = contentHash(body);
  const relPath = `bmkg-cews/${dasarian.year}/${pad2(dasarian.month)}/dasarian-${dasarian.num}__${hash}.json`;
  const record = { source_url: AREA_URL, layer: LAYER, first_seen_at: now, counts, ...body };
  return (await archive.writeOnce(relPath, `${JSON.stringify(record, null, 2)}\n`)) ? relPath : false;
}

// status.json mencatat tiga waktu yang artinya berbeda:
// - checked_at  = percobaan terakhir ke BMKG, berhasil atau tidak (dasar jadwal);
// - last_ok_at  = pemeriksaan terakhir yang semua dasariannya terbaca. Hanya ini yang
//                 boleh disebut "data terakhir dicocokkan dengan BMKG": server SIGAP
//                 memakainya sebagai umur data arsip;
// - refused_at  = penolakan terakhir, ada hanya selama BMKG menolak.
export async function recordBmkgCews({ archive, http, now, data = {}, pause = async () => {} }) {
  const status = (await archive.readJson('bmkg-cews/status.json')) ?? {};
  const gazetteer = data.gazetteer;
  const context = { archive, gazetteer, now };
  const current = dasarianOf(wibDate(now));
  let items = 0;
  let saved = 0;
  // Apakah run ini menghubungi BMKG; bila tidak, hasilnya ditandai `skipped`.
  let asked = false;
  const errors = [];

  // Dasarian berjalan dan berikutnya (peringatan terbit sebelum dasarian dimulai).
  // seen = kapan produk tiap dasarian pertama kali terlihat (hanya beberapa terakhir).
  const watched = [current, nextDasarian(current)];
  const seen = Object.fromEntries(Object.entries(status.seen ?? {}).filter(([key]) => key >= dasarianKey(current)));
  const waiting = watched.some((d) => !seen[dasarianKey(d)]);
  let every = waiting ? CHECK_UNPUBLISHED_HOURS : CHECK_EVERY_HOURS;
  if (status.refused_at) every = CHECK_REFUSED_HOURS;
  if (hoursSince(status.checked_at, now) >= every) {
    asked = true;
    let refused = false;
    for (const dasarian of watched) {
      try {
        const result = await saveDasarian(context, dasarian, await fetchDasarian(http, dasarian, pause));
        if (result !== null) {
          items++;
          seen[dasarianKey(dasarian)] ??= now;
        }
        if (result) saved++;
      } catch (err) {
        errors.push(`${dasarianLabel(dasarian)}: ${err.message}`);
        // Penolakan berlaku untuk seluruh endpoint: dasarian berikutnya tidak ditanyakan.
        if (isRefusal(err)) {
          refused = true;
          break;
        }
      }
    }
    status.checked_at = now;
    if (!errors.length) status.last_ok_at = now;
    if (refused) status.refused_at = now;
    else delete status.refused_at;
  }
  status.seen = seen;

  // Backfill arsip lama, dicicil beberapa dasarian per run supaya tidak membebani server.
  // Ditunda selama BMKG menolak.
  const backfillFrom = data.cewsBackfillFrom === undefined ? BACKFILL_FROM : data.cewsBackfillFrom;
  let next = status.backfill_next ?? (status.backfill_done_at ? null : backfillFrom);
  for (let i = 0; !status.refused_at && next && i < BACKFILL_PER_RUN && compareDasarian(next, current) < 0; i++) {
    asked = true;
    try {
      const result = await saveDasarian(context, next, await fetchDasarian(http, next, pause));
      if (result !== null) items++;
      if (result) saved++;
      next = nextDasarian(next);
    } catch (err) {
      errors.push(`backfill ${dasarianLabel(next)}: ${err.message}`);
      break;
    }
  }
  if (next && compareDasarian(next, current) >= 0) {
    status.backfill_done_at = now;
    next = null;
  }
  status.backfill_next = next;

  await archive.writeJson('bmkg-cews/status.json', status);
  if (errors.length && items === 0) throw new Error(errors.join('; '));
  // Run tanpa permintaan ke BMKG bukan keberhasilan membaca sumber: alasannya dicatat
  // supaya log _runs/ tetap bisa dipakai menghitung ketersediaan sumber.
  if (!asked) {
    const skipped = status.refused_at
      ? `BMKG menolak (HTTP 403) pada ${status.refused_at}; dicoba lagi tiap ${CHECK_REFUSED_HOURS} jam`
      : `belum ${every} jam`;
    return { items, new: saved, errors, skipped };
  }
  return { items, new: saved, errors };
}
