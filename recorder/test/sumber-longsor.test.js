import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { SOURCES, runOnce } from '../src/record.js';
import { HttpError } from '../src/lib/http.js';
import { createArchive } from '../src/lib/store.js';
import { dasarianOf, nextDasarian, wibDate } from '../src/lib/time.js';
import { createGazetteer, loadWilayah, nameKey } from '../src/lib/wilayah.js';
import { classify, parseRss, recordBeritaLongsor } from '../src/sources/berita-longsor.js';
import { AREA_URL, LEVELS, parseAreaCoverage, recordBmkgCews } from '../src/sources/bmkg-cews.js';
import { QUERY_URL, extractEvents, recordBnpbMingguan } from '../src/sources/bnpb-mingguan.js';
import { recordOpenMeteoEns, summarizeLocation } from '../src/sources/open-meteo-ens.js';
import { REPORTS_URL, diffReports, flattenReports, recordPvmbgLaporan } from '../src/sources/pvmbg-laporan.js';
import { containsPoint } from '../src/lib/geo.js';
import { PARSER_VERSION, WMS_URL, featureInfoUrl, parseFeatureInfo, recordPvmbgPrakiraan } from '../src/sources/pvmbg-prakiraan.js';
import { DIR_URL as SYNOP_DIR } from '../src/sources/synop.js';

// Fixture = respons asli sumber (diambil 27 Sep 2026; geometri PVMBG dan jumlah
// berita dipangkas supaya kecil).
const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const CEWS = JSON.parse(fixture('cews-2026-09-3.json'));
const ENSEMBLE = JSON.parse(fixture('open-meteo-ens.json'));

// Gazeter memakai daftar 514 kab/kota asli; sumber berbasis titik memakai dua titik saja.
const WILAYAH = loadWilayah();
const GAZETTEER = createGazetteer(WILAYAH);
const POINTS = [
  { kode: '32.05', nama: 'Kabupaten Garut', tingkat: 'kabupaten', provinsi: 'Jawa Barat', lat: -7.2297, lon: 107.9322 },
  { kode: '13.06', nama: 'Kabupaten Agam', tingkat: 'kabupaten', provinsi: 'Sumatera Barat', lat: -0.3199, lon: 100.306 },
];
const DATA = { wilayah: POINTS, gazetteer: GAZETTEER, cewsBackfillFrom: null };
const noPause = async () => {};

// Rute GET berupa pasangan [pencocok, respons]; pencocok bisa string atau fungsi,
// respons bisa teks, fungsi, atau Error yang dilempar.
function fakeHttp({ get = [], post } = {}) {
  const calls = [];
  const fetchText = async (url) => {
    calls.push(url);
    for (const [match, respond] of get) {
      if (typeof match === 'string' ? url === match : match(url)) {
        const value = typeof respond === 'function' ? respond(url) : respond;
        if (value instanceof Error) throw value;
        return value;
      }
    }
    throw new Error(`URL tidak terduga: ${url}`);
  };
  const postForm = async (url, fields) => {
    calls.push(`POST ${url} ${new URLSearchParams(fields)}`);
    if (!post) throw new Error(`POST tidak terduga: ${url}`);
    return post(url, fields);
  };
  return { calls, fetchText, fetchJson: async (url, options) => JSON.parse(await fetchText(url, options)), postForm };
}

// CEWS: fixture untuk Dasarian III September 2026, kosong untuk dasarian lain.
const cewsPost = (url, fields) => {
  assert.equal(url, AREA_URL);
  const published = fields.date1 === '2026-09-01' && fields.num1 === '3';
  return JSON.stringify(published ? CEWS[fields.legendindex] : []);
};

const isPvmbg = (month) => (url) => url.startsWith(WMS_URL) && url.includes(`prakiraan_${month}&`);
const notFound = (url) => new HttpError(url, 404);
const ensembleFor = (url) => {
  const count = new URL(url).searchParams.get('latitude').split(',').length;
  return JSON.stringify(Array.from({ length: count }, (_, i) => ENSEMBLE[i % ENSEMBLE.length]));
};

async function listFiles(dir) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries.filter((e) => e.isFile()).map((e) => path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join('/'));
}

let tmpDir;
let archive;
beforeEach(async () => {
  tmpDir = await mkdtemp(path.join(os.tmpdir(), 'sigap-arsip-'));
  archive = createArchive(tmpDir);
});
afterEach(() => rm(tmpDir, { recursive: true, force: true }));

describe('waktu WIB dan dasarian', () => {
  test('tanggal WIB bisa berbeda dari tanggal UTC', () => {
    assert.equal(wibDate('2026-09-25T18:05:00.000Z'), '2026-09-26');
    assert.deepEqual(dasarianOf('2026-09-26'), { year: 2026, month: 9, num: 3 });
    assert.deepEqual(dasarianOf('2026-09-10'), { year: 2026, month: 9, num: 1 });
  });

  test('dasarian berikutnya melewati batas bulan dan tahun', () => {
    assert.deepEqual(nextDasarian({ year: 2026, month: 9, num: 3 }), { year: 2026, month: 10, num: 1 });
    assert.deepEqual(nextDasarian({ year: 2026, month: 12, num: 3 }), { year: 2027, month: 1, num: 1 });
  });
});

describe('gazeter wilayah', () => {
  test('nama dengan ejaan berbeda dianggap sama', () => {
    assert.equal(nameKey('GUNUNG KIDUL'), nameKey('Kabupaten Gunungkidul'));
    assert.equal(nameKey('SIAU TAGULANDANG BIARO'), nameKey('Kabupaten Kep. Siau Tagulandang Biaro'));
    assert.equal(nameKey('KOTA JAKARTA BARAT'), nameKey('Kota Administrasi Jakarta Barat'));
    assert.equal(nameKey('TOBA SAMOSIR'), nameKey('Kabupaten Toba'));
    assert.notEqual(nameKey('BOGOR'), nameKey('KOTA BOGOR'));
  });

  test('semua kab/kota CEWS cocok ke kode, kecuali "KOTA TUBUH AIR" yang bukan kab/kota', () => {
    const entries = LEVELS.flatMap((_, i) => parseAreaCoverage(CEWS[i]));
    const unmatched = entries.filter((e) => !GAZETTEER.match(e.kab_kota, e.provinsi));
    assert.deepEqual(unmatched.map((e) => e.kab_kota), ['KOTA TUBUH AIR']);
    assert.equal(GAZETTEER.match('KOTAMOBAGU', 'SULAWESI UTARA').kode, '71.74');
    // Arsip CEWS 2022 memakai ejaan dan nama lama.
    assert.equal(GAZETTEER.match('SIDOARDJO', 'Jawa Timur').kode, '35.15');
    assert.equal(GAZETTEER.match('MAMUJU UTARA', 'Sulawesi Barat').kode, '76.01');
    assert.equal(GAZETTEER.match('Kota Padang Sidempuan', 'Sumatera Utara').kode, '12.77');
    assert.equal(GAZETTEER.match('KEPULAUAN SERIBU (Administratif)', 'Daerah Khusus Ibukota Jakarta Raya').kode, '31.01');
    assert.equal(GAZETTEER.match('DANAU', 'GORONTALO'), null);
    assert.equal(GAZETTEER.match('KOTA SOLOK', 'SUMATERA BARAT').kode, '13.72');
    assert.equal(GAZETTEER.match('SOLOK', 'SUMATERA BARAT').kode, '13.02');
  });

  test('nama di teks: nama terpanjang menang, awalan menaikkan keyakinan', () => {
    const names = (text) => GAZETTEER.findInText(text).kabKota.map((k) => `${k.kode}:${k.keyakinan}`);
    assert.deepEqual(names('Longsor di Kabupaten Bandung Barat'), ['32.17:tinggi']);
    assert.deepEqual(names('Bupati Solok tinjau lokasi'), ['13.02:tinggi']);
    assert.deepEqual(names('Longsor Salawu Tasikmalaya').sort(), ['32.06:rendah', '32.78:rendah']);
    assert.deepEqual(names('Batu besar menutup jalan'), []);
    assert.deepEqual(names('Longsor di Kota Batu'), ['35.79:tinggi']);
  });
});

describe('BMKG CEWS', () => {
  test('daftar wilayah per level tersimpan dengan kode Kepmendagri', async () => {
    const http = fakeHttp({ post: cewsPost });
    const result = await recordBmkgCews({ archive, http, now: '2026-09-25T18:05:00.000Z', data: DATA, pause: noPause });
    // Dasarian berjalan tersimpan; dasarian berikutnya belum terbit.
    assert.deepEqual(result, { items: 1, new: 1, errors: [] });

    const [file] = (await listFiles(tmpDir)).filter((f) => f.startsWith('bmkg-cews/2026/09/'));
    assert.match(file, /^bmkg-cews\/2026\/09\/dasarian-3__[0-9a-f]{12}\.json$/);
    const record = JSON.parse(await archive.readText(file));
    assert.deepEqual(record.dasarian, { year: 2026, month: 9, num: 3 });
    assert.equal(record.counts.waspada, 10);
    assert.equal(record.counts.siaga + record.counts.awas, 0);
    assert.ok(record.levels.waspada.some((e) => e.kab_kota === 'AGAM' && e.kode === '13.06'));
  });

  test('selama dasarian berikutnya belum terbit, diperiksa tiap jam', async () => {
    await recordBmkgCews({ archive, http: fakeHttp({ post: cewsPost }), now: '2026-09-25T18:05:00.000Z', data: DATA, pause: noPause });
    const soon = fakeHttp({ post: cewsPost });
    await recordBmkgCews({ archive, http: soon, now: '2026-09-25T18:50:00.000Z', data: DATA, pause: noPause });
    assert.equal(soon.calls.length, 0);
    const later = fakeHttp({ post: cewsPost });
    await recordBmkgCews({ archive, http: later, now: '2026-09-25T19:10:00.000Z', data: DATA, pause: noPause });
    assert.equal(later.calls.length, 8, 'dua dasarian × empat level');
    const status = await archive.readJson('bmkg-cews/status.json');
    assert.deepEqual(Object.keys(status.seen), ['2026-09-3']);
    assert.equal(status.seen['2026-09-3'], '2026-09-25T18:05:00.000Z');
  });

  test('setelah dasarian berjalan dan berikutnya terbit, diperiksa tiap 3 jam', async () => {
    const both = (url, fields) => JSON.stringify(CEWS[fields.legendindex]);
    await recordBmkgCews({ archive, http: fakeHttp({ post: both }), now: '2026-09-25T18:05:00.000Z', data: DATA, pause: noPause });
    const http = fakeHttp({ post: both });
    await recordBmkgCews({ archive, http, now: '2026-09-25T20:05:00.000Z', data: DATA, pause: noPause });
    assert.equal(http.calls.length, 0);
    await recordBmkgCews({ archive, http, now: '2026-09-25T21:10:00.000Z', data: DATA, pause: noPause });
    assert.equal(http.calls.length, 8);
  });

  test('run yang belum waktunya memeriksa tidak menghubungi BMKG dan ditandai dilewati', async () => {
    await recordBmkgCews({ archive, http: fakeHttp({ post: cewsPost }), now: '2026-09-25T18:05:00.000Z', data: DATA, pause: noPause });
    const soon = fakeHttp({ post: cewsPost });
    const result = await recordBmkgCews({ archive, http: soon, now: '2026-09-25T18:50:00.000Z', data: DATA, pause: noPause });
    assert.equal(soon.calls.length, 0);
    assert.deepEqual(result, { items: 0, new: 0, errors: [], skipped: 'belum 1 jam' });
  });

  // Sejak 7 Des 2026 situs CEWS menjawab perekam dengan HTTP 403 (halaman pemeriksaan anti-bot).
  const refusedPost = (url) => {
    throw new HttpError(url, 403);
  };

  test('pembacaan yang berhasil mencatat last_ok_at', async () => {
    await recordBmkgCews({ archive, http: fakeHttp({ post: cewsPost }), now: '2026-09-25T18:05:00.000Z', data: DATA, pause: noPause });
    const status = await archive.readJson('bmkg-cews/status.json');
    assert.equal(status.checked_at, '2026-09-25T18:05:00.000Z');
    assert.equal(status.last_ok_at, '2026-09-25T18:05:00.000Z');
    assert.equal('refused_at' in status, false);
  });

  test('penolakan BMKG tidak memajukan last_ok_at dan hanya memakai satu permintaan', async () => {
    await recordBmkgCews({ archive, http: fakeHttp({ post: cewsPost }), now: '2026-09-25T18:05:00.000Z', data: DATA, pause: noPause });
    const http = fakeHttp({ post: refusedPost });
    await assert.rejects(
      recordBmkgCews({ archive, http, now: '2026-09-25T19:10:00.000Z', data: DATA, pause: noPause }),
      /^Error: 2026-09 dasarian 3: HTTP 403 dari /,
    );
    assert.equal(http.calls.length, 1, 'dasarian berikutnya tidak ditanyakan setelah ditolak');
    const status = await archive.readJson('bmkg-cews/status.json');
    assert.equal(status.checked_at, '2026-09-25T19:10:00.000Z');
    assert.equal(status.refused_at, '2026-09-25T19:10:00.000Z');
    assert.equal(status.last_ok_at, '2026-09-25T18:05:00.000Z');
  });

  test('selama ditolak, BMKG baru dicoba lagi setelah 6 jam; run di antaranya ditandai dilewati', async () => {
    await assert.rejects(
      recordBmkgCews({ archive, http: fakeHttp({ post: refusedPost }), now: '2026-09-25T19:10:00.000Z', data: DATA, pause: noPause }),
      /HTTP 403/,
    );
    const soon = fakeHttp({ post: refusedPost });
    const waiting = await recordBmkgCews({ archive, http: soon, now: '2026-09-25T22:10:00.000Z', data: DATA, pause: noPause });
    assert.equal(soon.calls.length, 0);
    assert.deepEqual(waiting, {
      items: 0,
      new: 0,
      errors: [],
      skipped: 'BMKG menolak (HTTP 403) pada 2026-09-25T19:10:00.000Z; dicoba lagi tiap 6 jam',
    });

    // Enam jam kemudian BMKG melayani lagi: tanda penolakan hilang dan jadwal kembali biasa.
    const later = fakeHttp({ post: cewsPost });
    const back = await recordBmkgCews({ archive, http: later, now: '2026-09-26T01:10:00.000Z', data: DATA, pause: noPause });
    assert.equal(later.calls.length, 8);
    assert.deepEqual(back, { items: 1, new: 1, errors: [] });
    const status = await archive.readJson('bmkg-cews/status.json');
    assert.equal('refused_at' in status, false);
    assert.equal(status.last_ok_at, '2026-09-26T01:10:00.000Z');
  });

  test('galat selain penolakan tetap dicoba lagi sejam kemudian', async () => {
    const down = (url) => {
      throw new Error(`Gagal mengambil ${url}: timeout`);
    };
    const http = fakeHttp({ post: down });
    await assert.rejects(recordBmkgCews({ archive, http, now: '2026-09-25T18:05:00.000Z', data: DATA, pause: noPause }), /timeout/);
    assert.equal(http.calls.length, 2, 'kedua dasarian dicoba');
    const status = await archive.readJson('bmkg-cews/status.json');
    assert.equal('refused_at' in status, false);
    assert.equal('last_ok_at' in status, false);

    const again = fakeHttp({ post: cewsPost });
    await recordBmkgCews({ archive, http: again, now: '2026-09-25T19:10:00.000Z', data: DATA, pause: noPause });
    assert.equal(again.calls.length, 8);
  });

  test('backfill ditunda selama BMKG menolak', async () => {
    const data = { ...DATA, cewsBackfillFrom: { year: 2026, month: 9, num: 1 } };
    const http = fakeHttp({ post: refusedPost });
    await assert.rejects(recordBmkgCews({ archive, http, now: '2026-09-25T18:05:00.000Z', data, pause: noPause }), /HTTP 403/);
    assert.equal(http.calls.length, 1);
    const status = await archive.readJson('bmkg-cews/status.json');
    assert.deepEqual(status.backfill_next, { year: 2026, month: 9, num: 1 });
  });

  test('backfill berjalan bertahap sampai dasarian berjalan lalu berhenti', async () => {
    const data = { ...DATA, cewsBackfillFrom: { year: 2026, month: 9, num: 1 } };
    const post = (url, fields) => JSON.stringify(CEWS[fields.legendindex]);
    await recordBmkgCews({ archive, http: fakeHttp({ post }), now: '2026-09-25T18:05:00.000Z', data, pause: noPause });

    const files = (await listFiles(tmpDir)).filter((f) => f.startsWith('bmkg-cews/2026/'));
    assert.deepEqual(files.map((f) => f.replace(/__.*/, '')).sort(), [
      'bmkg-cews/2026/09/dasarian-1',
      'bmkg-cews/2026/09/dasarian-2',
      'bmkg-cews/2026/09/dasarian-3',
      'bmkg-cews/2026/10/dasarian-1',
    ]);
    const status = await archive.readJson('bmkg-cews/status.json');
    assert.equal(status.backfill_next, null);
    assert.ok(status.backfill_done_at);
  });
});

describe('PVMBG prakiraan bulanan', () => {
  // Atribut asli titik acuan Banjarnegara (1 Okt 2026, layer 2026_10): dua poligon
  // kembali, dan yang pertama bukan yang memuat titik. Geometrinya diganti dua
  // kotak bersebelahan supaya fixture kecil.
  const BATAS = JSON.parse(fixture('pvmbg-prakiraan-batas.json'));
  const BANJARNEGARA = { lat: -7.353, lon: 109.655 };

  test('GetFeatureInfo dibaca tanpa geometri', () => {
    assert.deepEqual(parseFeatureInfo(JSON.parse(fixture('pvmbg-prakiraan-garut.json')), { lat: -7.2297, lon: 107.9322 }), {
      potensi: 'Menengah',
      zkgt: 'Menengah',
      zona: '003',
      tahun_zkgt: 2016,
      wilayah_zkgt: 'Jawa Barat',
      n_poligon: 1,
    });
    assert.equal(parseFeatureInfo({ features: [] }, BANJARNEGARA), null);
  });

  test('di dekat batas zona dipakai poligon yang memuat titik, bukan poligon pertama', () => {
    assert.equal(BATAS.features[0].properties.unsur, 'Sangat Rendah');
    const info = parseFeatureInfo(BATAS, BANJARNEGARA);
    assert.equal(info.zkgt, 'Rendah');
    assert.equal(info.zona, '002');
    assert.equal(info.n_poligon, 2);
    // Tanpa titik (atau tanpa geometri) kembali ke poligon pertama.
    assert.equal(parseFeatureInfo(BATAS).zkgt, 'Sangat Rendah');
  });

  test('titik di dalam poligon: lubang dan multipoligon', () => {
    const ring = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
    const donut = { type: 'Polygon', coordinates: [ring(0, 0, 10, 10), ring(4, 4, 6, 6)] };
    assert.equal(containsPoint(donut, { lat: 2, lon: 2 }), true);
    assert.equal(containsPoint(donut, { lat: 5, lon: 5 }), false);
    assert.equal(containsPoint(donut, { lat: 5, lon: 11 }), false);
    const islands = { type: 'MultiPolygon', coordinates: [[ring(0, 0, 1, 1)], [ring(5, 5, 6, 6)]] };
    assert.equal(containsPoint(islands, { lat: 5.5, lon: 5.5 }), true);
    assert.equal(containsPoint(islands, { lat: 3, lon: 3 }), false);
    assert.equal(containsPoint(null, { lat: 0, lon: 0 }), false);
  });

  test('potensi bulan berjalan direkam per titik; bulan depan yang belum terbit dilewati', async () => {
    const http = fakeHttp({ get: [[isPvmbg('2026_9'), fixture('pvmbg-prakiraan-garut.json')], [isPvmbg('2026_10'), notFound]] });
    const result = await recordPvmbgPrakiraan({ archive, http, now: '2026-09-25T18:05:00.000Z', data: DATA, pause: noPause });
    assert.deepEqual(result, { items: 2, new: 2, errors: [] });

    const lines = (await archive.readText('pvmbg-prakiraan/2026/09.jsonl')).trim().split('\n').map(JSON.parse);
    assert.deepEqual(lines.map((l) => [l.kode, l.potensi, l.pembaca]), [['32.05', 'Menengah', PARSER_VERSION], ['13.06', 'Menengah', PARSER_VERSION]]);
    const status = await archive.readJson('pvmbg-prakiraan/status.json');
    assert.ok(status.months['2026-09'].completed_at);
    assert.equal(status.months['2026-09'].pembaca, PARSER_VERSION);
    assert.equal(status.months['2026-10'], undefined);
  });

  test('bulan yang direkam dengan pembaca lama direkam ulang tanpa menghapus baris lama', async () => {
    await archive.writeJson('pvmbg-prakiraan/status.json', {
      months: { '2026-09': { layer: 'pmbgi:prakiraan_2026_9', total: 2, done: 2, completed_at: '2026-09-27T14:15:23.791Z' } },
    });
    for (const point of POINTS) await archive.appendLine('pvmbg-prakiraan/2026/09.jsonl', { kode: point.kode, potensi: 'Tinggi' });
    const http = fakeHttp({
      get: [[isPvmbg('2026_9'), fixture('pvmbg-prakiraan-garut.json')], [isPvmbg('2026_10'), notFound], [isPvmbg('2026_11'), notFound]],
    });
    const result = await recordPvmbgPrakiraan({ archive, http, now: '2026-10-01T01:00:00.000Z', data: DATA, pause: noPause });
    assert.equal(result.new, 2);

    const lines = (await archive.readText('pvmbg-prakiraan/2026/09.jsonl')).trim().split('\n').map(JSON.parse);
    assert.deepEqual(lines.map((l) => [l.kode, l.potensi, l.pembaca ?? 1]), [
      ['32.05', 'Tinggi', 1],
      ['13.06', 'Tinggi', 1],
      ['32.05', 'Menengah', PARSER_VERSION],
      ['13.06', 'Menengah', PARSER_VERSION],
    ]);
    const status = await archive.readJson('pvmbg-prakiraan/status.json');
    assert.equal(status.months['2026-09'].pembaca, PARSER_VERSION);
    assert.equal(status.months['2026-09'].completed_at, '2026-10-01T01:00:00.000Z');

    // Run berikutnya tidak merekam bulan itu lagi.
    const again = await recordPvmbgPrakiraan({ archive, http, now: '2026-10-01T01:15:00.000Z', data: DATA, pause: noPause });
    assert.equal(again.new, 0);
  });

  test('rekam ulang bulan lama yang terpotong jatah run dilanjutkan di run berikutnya', async () => {
    // Keadaan arsip 1–7 Okt 2026: run pertama rekam ulang September menandai bulan
    // itu dengan pembaca baru tanpa completed_at, lalu bulan itu tidak pernah disentuh lagi.
    await archive.writeJson('pvmbg-prakiraan/status.json', {
      months: {
        '2026-09': { layer: 'pmbgi:prakiraan_2026_9', total: 2, done: 1, pembaca: PARSER_VERSION },
        '2026-10': { layer: 'pmbgi:prakiraan_2026_10', total: 2, done: 2, pembaca: PARSER_VERSION, completed_at: '2026-10-01T05:00:35.448Z' },
      },
    });
    await archive.appendLine('pvmbg-prakiraan/2026/09.jsonl', { kode: '32.05', potensi: 'Menengah', pembaca: PARSER_VERSION });
    const http = fakeHttp({ get: [[isPvmbg('2026_9'), fixture('pvmbg-prakiraan-garut.json')], [isPvmbg('2026_11'), notFound]] });
    const result = await recordPvmbgPrakiraan({ archive, http, now: '2026-10-07T04:00:00.000Z', data: DATA, pause: noPause });
    assert.equal(result.new, 1);
    const status = await archive.readJson('pvmbg-prakiraan/status.json');
    assert.equal(status.months['2026-09'].done, 2);
    assert.equal(status.months['2026-09'].completed_at, '2026-10-07T04:00:00.000Z');
    assert.ok(!http.calls.some((u) => u.includes('prakiraan_2026_10&')), 'bulan yang sudah lengkap tidak diminta lagi');
  });

  test('melanjutkan dari titik yang belum direkam', async () => {
    await archive.appendLine('pvmbg-prakiraan/2026/09.jsonl', { kode: '32.05', potensi: 'Menengah', pembaca: PARSER_VERSION });
    const http = fakeHttp({ get: [[isPvmbg('2026_9'), fixture('pvmbg-prakiraan-garut.json')], [isPvmbg('2026_10'), notFound]] });
    await recordPvmbgPrakiraan({ archive, http, now: '2026-09-25T18:05:00.000Z', data: DATA, pause: noPause });
    const pointCalls = http.calls.filter((u) => u.includes('prakiraan_2026_9&') && u !== featureInfoUrl('pmbgi:prakiraan_2026_9', { lat: -7.275, lon: 109.67 }));
    assert.equal(pointCalls.length, 1);
    assert.equal(pointCalls[0], featureInfoUrl('pmbgi:prakiraan_2026_9', POINTS[1]));
  });

  // Sejak akhir November 2026 gerbang PVMBG menjawab 403 untuk layer yang belum ada.
  const rejected = (url) => new HttpError(url, 403);

  test('bulan depan yang ditolak gerbang (403) dianggap belum terbit dan baru ditanyakan lagi sesudah 6 jam', async () => {
    await archive.writeJson('pvmbg-prakiraan/status.json', {
      months: { '2026-12': { layer: 'pmbgi:prakiraan_2026_12', total: 2, done: 2, pembaca: PARSER_VERSION, completed_at: '2026-12-01T05:00:00.000Z' } },
    });
    let terbit = false;
    const http = fakeHttp({ get: [[isPvmbg('2027_1'), (url) => (terbit ? fixture('pvmbg-prakiraan-garut.json') : rejected(url))]] });
    const run = (now) => recordPvmbgPrakiraan({ archive, http, now, data: DATA, pause: noPause });

    assert.deepEqual(await run('2026-12-07T15:00:00.000Z'), { items: 0, new: 0, errors: [] });
    assert.equal(http.calls.length, 1);
    assert.equal((await archive.readJson('pvmbg-prakiraan/status.json')).unpublished['2027-01'], '2026-12-07T15:00:00.000Z');

    // Run 15 menit dan 5 jam 45 menit kemudian tidak bertanya lagi; sesudah 6 jam baru bertanya.
    await run('2026-12-07T15:15:00.000Z');
    await run('2026-12-07T20:45:00.000Z');
    assert.equal(http.calls.length, 1);
    assert.deepEqual(await run('2026-12-07T21:00:00.000Z'), { items: 0, new: 0, errors: [] });
    assert.equal(http.calls.length, 2);

    // Begitu layernya terbit, bulan itu direkam dan catatan "belum terbit"-nya dihapus.
    terbit = true;
    const result = await run('2026-12-31T04:00:00.000Z');
    assert.equal(result.new, 2);
    const status = await archive.readJson('pvmbg-prakiraan/status.json');
    assert.ok(status.months['2027-01'].completed_at);
    assert.deepEqual(status.unpublished, {});
  });

  test('bulan berjalan yang belum bisa diambil sesudah tanggal 5 tercatat sebagai galat di tiap run', async () => {
    const http = fakeHttp({ get: [[isPvmbg('2027_1'), rejected], [isPvmbg('2027_2'), rejected]] });
    const run = (now) => recordPvmbgPrakiraan({ archive, http, now, data: DATA, pause: noPause });
    // 3 Januari (WIB): belum terbit, belum dianggap terlambat.
    assert.deepEqual(await run('2027-01-03T03:00:00.000Z'), { items: 0, new: 0, errors: [] });
    // 6 Januari: bulan berjalan belum juga bisa diambil.
    const late = /2027-01: prakiraan bulan berjalan belum terbit atau ditolak sampai tanggal 6/;
    await assert.rejects(run('2027-01-06T03:00:00.000Z'), late);
    // Run berikutnya tidak bertanya ke server, tetapi tetap tercatat gagal.
    const before = http.calls.length;
    await assert.rejects(run('2027-01-06T03:15:00.000Z'), late);
    assert.equal(http.calls.length, before);
  });

  test('403 untuk bulan lama yang sedang direkam ulang tetap galat', async () => {
    await archive.writeJson('pvmbg-prakiraan/status.json', {
      months: {
        '2026-09': { layer: 'pmbgi:prakiraan_2026_9', total: 2, done: 1, pembaca: PARSER_VERSION },
        '2026-10': { layer: 'pmbgi:prakiraan_2026_10', total: 2, done: 2, pembaca: PARSER_VERSION, completed_at: '2026-10-01T05:00:35.448Z' },
      },
    });
    const http = fakeHttp({ get: [[isPvmbg('2026_9'), rejected], [isPvmbg('2026_11'), notFound]] });
    await assert.rejects(recordPvmbgPrakiraan({ archive, http, now: '2026-10-07T04:00:00.000Z', data: DATA, pause: noPause }), /2026-09: HTTP 403/);
    assert.equal((await archive.readJson('pvmbg-prakiraan/status.json')).unpublished['2026-09'], undefined);
  });
});

describe('PVMBG laporan lapangan', () => {
  const reports = fixture('pvmbg-laporan.json');

  test('laporan per tahun diratakan', () => {
    const flat = flattenReports(JSON.parse(reports));
    assert.equal(flat.length, 6);
    assert.deepEqual([...new Set(flat.map((r) => r.group))], ['2022', '2023', '2024']);
  });

  test('snapshot pertama, lalu hanya perubahan yang dicatat', async () => {
    const first = await recordPvmbgLaporan({ archive, http: fakeHttp({ get: [[REPORTS_URL, `﻿${reports}`]] }), now: '2026-09-27T01:00:00.000Z' });
    assert.deepEqual(first, { items: 6, new: 6 });
    assert.ok(await archive.exists('pvmbg-laporan/snapshot/2026-09-27.json'));

    const skipped = await recordPvmbgLaporan({ archive, http: fakeHttp(), now: '2026-09-30T01:00:00.000Z' });
    assert.equal(skipped.skipped, 'sudah diperiksa minggu ini');

    const json = JSON.parse(reports);
    json['2024'][0].landslide_type = 'Longsoran';
    json['2024'].push({ ...json['2024'][1], id: 99999 });
    json['2022'].shift();
    const later = await recordPvmbgLaporan({ archive, http: fakeHttp({ get: [[REPORTS_URL, JSON.stringify(json)]] }), now: '2026-10-05T01:00:00.000Z' });
    assert.equal(later.new, 1);

    const changes = (await archive.readText('pvmbg-laporan/perubahan.jsonl')).trim().split('\n').map(JSON.parse);
    assert.deepEqual(changes.map((c) => c.jenis).sort(), ['baru', 'berubah', 'hilang']);
  });

  test('diffReports membandingkan hash per id', () => {
    assert.deepEqual(diffReports({}, [{ id: 1 }]).map((c) => c.jenis), ['baru']);
    assert.deepEqual(diffReports({ 2: 'x' }, []).map((c) => c.jenis), ['hilang']);
  });
});

describe('Open-Meteo ensemble', () => {
  test('ringkasan harian dari 51 anggota ensemble', () => {
    const days = summarizeLocation(ENSEMBLE[0]);
    assert.equal(days.length, 3);
    for (const d of days) {
      assert.equal(d.n, 51);
      assert.ok(d.median <= d.p90 && d.p90 <= d.max);
      for (const key of ['p20', 'p50', 'p100']) assert.ok(d[key] >= 0 && d[key] <= 1);
      assert.ok(d.p20 >= d.p50 && d.p50 >= d.p100);
    }
  });

  test('menunggu run pagi, merekam sekali sehari', async () => {
    const early = await recordOpenMeteoEns({ archive, http: fakeHttp(), now: '2026-09-27T03:00:00.000Z', data: DATA, pause: noPause });
    assert.match(early.skipped, /menunggu/);

    const http = fakeHttp({ get: [[(u) => u.startsWith('https://ensemble-api.open-meteo.com/'), ensembleFor]] });
    const result = await recordOpenMeteoEns({ archive, http, now: '2026-09-27T09:00:00.000Z', data: DATA, pause: noPause });
    assert.deepEqual(result, { items: 2, new: 2, errors: [] });
    const lines = (await archive.readText('open-meteo-ens/2026/09/27.jsonl')).trim().split('\n').map(JSON.parse);
    assert.deepEqual(lines.map((l) => l.kode), ['32.05', '13.06']);
    assert.equal(lines[0].days.length, 3);

    const again = await recordOpenMeteoEns({ archive, http: fakeHttp(), now: '2026-09-27T12:00:00.000Z', data: DATA, pause: noPause });
    assert.equal(again.skipped, 'sudah direkam hari ini');
  });

  test('semua titik diambil dalam satu run, dengan jeda antar-request untuk batas per menit', async () => {
    const many = Array.from({ length: 150 }, (_, i) => ({ kode: `99.${String(i).padStart(3, '0')}`, lat: -7 - i / 1000, lon: 110 }));
    const data = { ...DATA, wilayah: many };
    const http = fakeHttp({ get: [[(u) => u.startsWith('https://ensemble-api.open-meteo.com/'), ensembleFor]] });
    const pauses = [];
    const result = await recordOpenMeteoEns({ archive, http, now: '2026-09-27T09:00:00.000Z', data, pause: async (ms) => pauses.push(ms) });

    assert.equal(result.new, 150);
    assert.equal(http.calls.length, 3);
    assert.deepEqual(pauses, [25_000, 25_000]);
    assert.ok((await archive.readJson('open-meteo-ens/status.json')).completed_at);
  });

  test('kuota habis (429): titik yang sudah terekam disimpan, sisanya lanjut run berikutnya', async () => {
    const http = fakeHttp({ get: [[(u) => u.startsWith('https://ensemble-api.open-meteo.com/'), (url) => new HttpError(url, 429)]] });
    await assert.rejects(recordOpenMeteoEns({ archive, http, now: '2026-09-27T09:00:00.000Z', data: DATA, pause: noPause }), /429/);
    const status = await archive.readJson('open-meteo-ens/status.json');
    assert.equal(status.done, 0);
    assert.equal(status.completed_at, undefined);
  });
});

describe('BNPB kejadian mingguan', () => {
  test('setiap kejadian tersimpan sekali; diperiksa harian', async () => {
    assert.equal(extractEvents(JSON.parse(fixture('bnpb-mingguan.json'))).length, 6);
    const first = await recordBnpbMingguan({ archive, http: fakeHttp({ get: [[QUERY_URL, fixture('bnpb-mingguan.json')]] }), now: '2026-09-27T01:00:00.000Z' });
    assert.deepEqual(first, { items: 6, new: 6 });
    const files = (await listFiles(tmpDir)).filter((f) => f.startsWith('bnpb-mingguan/2026/0'));
    assert.equal(files.length, 6);

    const second = await recordBnpbMingguan({ archive, http: fakeHttp(), now: '2026-09-27T10:00:00.000Z' });
    assert.equal(second.skipped, 'sudah diperiksa hari ini');
  });

  test('error ArcGIS tidak dianggap data kosong', () => {
    assert.throws(() => extractEvents({ error: { code: 500, message: '' } }), /ArcGIS error 500/);
  });
});

describe('berita longsor', () => {
  const items = parseRss(fixture('berita-longsor.xml'));

  test('RSS dibaca: judul, sumber, waktu UTC', () => {
    assert.equal(items.length, 9);
    const agam = items.find((i) => i.title.includes('Kelok 44 Agam'));
    assert.equal(agam.source, 'detikcom');
    assert.equal(agam.published_at, '2026-09-25T12:19:05.000Z');
  });

  test('berita luar negeri, kejadian, dan imbauan dibedakan', () => {
    const byTitle = (text) => classify(items.find((i) => i.title.includes(text)), GAZETTEER);
    assert.equal(byTitle('Thailand').luar_negeri, true);
    assert.deepEqual(byTitle('Kelok 44 Agam'), {
      luar_negeri: false,
      indonesia: true,
      jenis: 'kejadian',
      kab_kota: [{ kode: '13.06', nama: 'Kabupaten Agam', keyakinan: 'rendah' }],
      provinsi: [],
    });
    assert.equal(byTitle('BPBD Cianjur').jenis, 'imbauan');
    assert.deepEqual(byTitle('Bupati Solok').kab_kota.map((k) => k.kode), ['13.02']);
  });

  test('dua kueri digabung tanpa duplikat; berita tanpa kata longsor dilewati', async () => {
    const http = fakeHttp({ get: [[(u) => u.startsWith('https://news.google.com/rss/search'), fixture('berita-longsor.xml')]] });
    const result = await recordBeritaLongsor({ archive, http, now: '2026-09-27T01:00:00.000Z', data: DATA, pause: noPause });
    assert.deepEqual(result, { items: 8, new: 8, errors: [] });
    const again = await recordBeritaLongsor({ archive, http, now: '2026-09-27T03:00:00.000Z', data: DATA, pause: noPause });
    assert.equal(again.skipped, 'belum 3 jam');
  });
});

describe('runOnce dengan semua sumber', () => {
  test('semua sumber berjalan dan tercatat di log run', async () => {
    const CORE_ROUTES = {
      'https://www.bmkg.go.id/alerts/nowcast/id': '<rss><channel></channel></rss>',
      'https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json': fixture('autogempa.json'),
      'https://data.bmkg.go.id/DataMKG/TEWS/gempaterkini.json': fixture('gempaterkini.json'),
      'https://data.bmkg.go.id/DataMKG/TEWS/gempadirasakan.json': fixture('gempadirasakan.json'),
      'https://magma.esdm.go.id/v1/gunung-api/tingkat-aktivitas': fixture('magma.html'),
      'https://api.petabencana.id/reports?geoformat=geojson&timeperiod=604800': fixture('petabencana.json'),
    };
    const http = fakeHttp({
      post: cewsPost,
      get: [
        ...Object.entries(CORE_ROUTES),
        [isPvmbg('2026_9'), fixture('pvmbg-prakiraan-garut.json')],
        [isPvmbg('2026_10'), notFound],
        [REPORTS_URL, fixture('pvmbg-laporan.json')],
        [(u) => u.startsWith('https://ensemble-api.open-meteo.com/'), ensembleFor],
        [QUERY_URL, fixture('bnpb-mingguan.json')],
        [(u) => u.startsWith('https://news.google.com/rss/search'), fixture('berita-longsor.xml')],
        [SYNOP_DIR, fixture('synop-daftar.html')],
        [(u) => u.startsWith(`${SYNOP_DIR}sn.`), (u) => fixture(`synop-${u.slice(SYNOP_DIR.length)}`)],
      ],
    });
    const results = await runOnce({ archive, http, now: '2026-09-27T09:00:00.000Z', data: DATA, pause: noPause });

    assert.deepEqual(Object.keys(results), Object.keys(SOURCES));
    for (const [name, r] of Object.entries(results)) assert.ok(r.ok, `${name}: ${r.error}`);
    assert.equal(results['bmkg-cews'].new, 1);
    assert.equal(results['pvmbg-prakiraan'].new, 2);
    assert.equal(results['open-meteo-ens'].new, 2);
    assert.equal(results['berita-longsor'].new, 8);
    assert.equal(results.synop.new, 11);
  });
});
