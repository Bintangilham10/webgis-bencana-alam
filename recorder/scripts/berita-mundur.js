// Mengisi mundur berita banjir untuk hari-hari sebelum sumber berita-banjir direkam.
//
// Google News menerima pembatas tanggal (after:/before:) dan mengembalikan paling
// banyak 100 judul per kueri. Hari pada pembatas itu dihitung menurut waktu Pasifik AS.
// Hampir semua judul lama hanya bertanggal: pubDate-nya tepat tengah malam Pasifik pada
// tanggal terbit setempat. Pada pemeriksaan 7 Des 2026 terhadap arsip berita-longsor
// (yang berjam persis), tanggal itu sama dengan tanggal terbit WIB untuk 355 dari 367
// judul yang ada di keduanya (research/results/rq_f_inventaris.json, `cap_tanggal`).
// Jadi jam terbitnya hilang tetapi tanggalnya hampir selalu benar; tiap berkas mencatat
// `jam_terbit_persis` dan hari kuerinya (`hari_kueri`). Kiriman media sosial lebih
// sering meleset sehari.
//
// Pakai (dari folder recorder):
//   node scripts/berita-mundur.js --dari 2026-09-25 --sampai 2026-12-02 --keluar ../research/data/arsip-mundur
// Hasilnya <keluar>/berita-banjir/YYYY/MM/<hash>.json, berbentuk sama dengan arsip
// perekam. Bisa dihentikan dan dijalankan lagi: hari yang sudah selesai dilewati.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { datedQuery, headline, parseRss, rssUrl } from '../src/lib/berita.js';
import { contentHash } from '../src/lib/hash.js';
import { http as liveHttp } from '../src/lib/http.js';
import { createArchive } from '../src/lib/store.js';
import { pad2 } from '../src/lib/time.js';
import { createGazetteer, loadWilayah } from '../src/lib/wilayah.js';
import { PHRASES, RELEVANT, classify } from '../src/sources/berita-banjir.js';

const FOLDER = 'berita-banjir';
const DAY_MS = 86_400_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const nextDay = (day) => new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);

// Hari dari `from` sampai `to` (keduanya ikut), "YYYY-MM-DD".
export function daysBetween(from, to) {
  const days = [];
  for (let day = from; day <= to; day = nextDay(day)) days.push(day);
  return days;
}

// Tengah malam Pasifik = 07.00 UTC (waktu musim panas) atau 08.00 UTC.
export const hasExactTime = (publishedAt) => !/T0[78]:00:00\.000Z$/.test(publishedAt ?? '');

// Satu hari kueri: semua ungkapan digabung tanpa duplikat. Hari itu baru ditandai
// selesai bila semua ungkapan berhasil diambil; kalau tidak, ia dicoba lagi di jalan
// berikutnya.
export async function fillDay({ archive, http, day, now, gazetteer, phrases = PHRASES, pause = sleep, pauseMs = 2_000 }) {
  const items = new Map();
  const errors = [];
  for (const phrase of phrases) {
    const query = datedQuery(phrase, day, nextDay(day));
    try {
      for (const item of parseRss(await http.fetchText(rssUrl(query)))) {
        if (!items.has(item.guid) && RELEVANT.test(headline(item))) items.set(item.guid, { ...item, query });
      }
    } catch (err) {
      errors.push(`${query}: ${err.message}`);
    }
    await pause(pauseMs);
  }

  let saved = 0;
  for (const item of items.values()) {
    const date = new Date(item.published_at ?? `${day}T00:00:00Z`);
    const relPath = `${FOLDER}/${date.getUTCFullYear()}/${pad2(date.getUTCMonth() + 1)}/${contentHash(item.guid)}.json`;
    const record = {
      ...item,
      first_seen_at: now,
      isi_mundur: true,
      hari_kueri: day,
      jam_terbit_persis: hasExactTime(item.published_at),
      ...classify(item, gazetteer),
    };
    if (await archive.writeOnce(relPath, `${JSON.stringify(record, null, 2)}\n`)) saved++;
  }
  return { items: items.size, new: saved, errors };
}

export async function fillDays({ archive, http, days, now = () => new Date().toISOString(), gazetteer, log = () => {}, ...options }) {
  const status = (await archive.readJson(`${FOLDER}/status-mundur.json`)) ?? { selesai: {} };
  const summary = { days: 0, items: 0, new: 0, failed: [] };
  for (const day of days) {
    if (status.selesai[day]) continue;
    const stamp = now();
    const result = await fillDay({ archive, http, day, now: stamp, gazetteer, ...options });
    summary.days++;
    summary.items += result.items;
    summary.new += result.new;
    if (result.errors.length) {
      summary.failed.push(day);
      log(`${day}: ${result.items} judul, ${result.new} baru, GAGAL sebagian: ${result.errors.join('; ')}`);
      continue;
    }
    status.selesai[day] = { items: result.items, new: result.new, fetched_at: stamp };
    await archive.writeJson(`${FOLDER}/status-mundur.json`, status);
    log(`${day}: ${result.items} judul, ${result.new} baru`);
  }
  return summary;
}

function option(argv, flag) {
  const i = argv.indexOf(flag);
  return i === -1 ? null : argv[i + 1];
}

async function main() {
  const argv = process.argv.slice(2);
  const [from, to, out] = [option(argv, '--dari'), option(argv, '--sampai'), option(argv, '--keluar')];
  if (!from || !to || !out) {
    console.error('Pakai: node scripts/berita-mundur.js --dari YYYY-MM-DD --sampai YYYY-MM-DD --keluar <folder>');
    process.exit(2);
  }
  const archive = createArchive(path.resolve(out));
  const summary = await fillDays({
    archive,
    http: liveHttp,
    days: daysBetween(from, to),
    gazetteer: createGazetteer(loadWilayah()),
    log: (line) => console.log(line),
  });
  console.log(`Selesai: ${summary.days} hari diambil, ${summary.items} judul, ${summary.new} berkas baru di ${archive.rootDir}`);
  if (summary.failed.length) {
    console.log(`Belum lengkap: ${summary.failed.join(', ')}. Jalankan lagi untuk mengulang hari-hari itu.`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
