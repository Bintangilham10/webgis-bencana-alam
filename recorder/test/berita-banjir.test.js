import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { datedQuery, parseRss } from '../src/lib/berita.js';
import { createArchive } from '../src/lib/store.js';
import { createGazetteer, loadWilayah } from '../src/lib/wilayah.js';
import { PHRASES, QUERIES, classify, recordBeritaBanjir } from '../src/sources/berita-banjir.js';
import { daysBetween, fillDays, hasExactTime, nextDay } from '../scripts/berita-mundur.js';

// Fixture = respons asli Google News untuk "banjir after:2026-11-16 before:2026-11-17"
// (diambil 7 Des 2026, dipangkas menjadi 10 berita). Sembilan beritanya hanya
// bertanggal (pubDate tepat tengah malam Pasifik), satu berjam persis.
const FIXTURE = readFileSync(new URL('./fixtures/berita-banjir.xml', import.meta.url), 'utf8');
const GAZETTEER = createGazetteer(loadWilayah());
const DATA = { gazetteer: GAZETTEER };
const noPause = async () => {};

function fakeHttp(respond) {
  const calls = [];
  return {
    calls,
    fetchText: async (url) => {
      calls.push(decodeURIComponent(new URL(url).searchParams.get('q')));
      const value = respond(calls.at(-1));
      if (value instanceof Error) throw value;
      return value;
    },
  };
}

let dir;
let archive;
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'sigap-banjir-'));
  archive = createArchive(dir);
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const stored = async () => (await readdir(path.join(dir, 'berita-banjir'), { recursive: true })).filter((name) => /[0-9a-f]{12}\.json$/.test(name));
const read = async (name) => JSON.parse(readFileSync(path.join(dir, 'berita-banjir', name), 'utf8'));

describe('berita banjir', () => {
  const items = parseRss(FIXTURE);
  const byTitle = (text) => classify(items.find((i) => i.title.includes(text)), GAZETTEER);

  test('kejadian, imbauan, dan berita tanpa tempat di Indonesia dibedakan', () => {
    assert.equal(items.length, 10);
    assert.deepEqual(byTitle('ACEH TAMIANG'), {
      luar_negeri: false,
      indonesia: true,
      jenis: 'kejadian',
      kab_kota: [{ kode: '11.16', nama: 'Kabupaten Aceh Tamiang', keyakinan: 'rendah' }],
      // Nama provinsi "Aceh" ikut terbaca dari "Aceh Tamiang"; gazeter memang mencatat keduanya.
      provinsi: ['Aceh'],
    });
    assert.equal(byTitle('Dua Kelurahan di Mataram Terendam').jenis, 'kejadian');
    assert.equal(byTitle('Banjir Bandang Terjang Melawi').jenis, 'kejadian');
    assert.equal(byTitle('mengimbau warga waspada').jenis, 'imbauan');
    assert.equal(byTitle('Percepat Pengendalian Banjir').jenis, 'lainnya');
    // Ekuador dan Gaza tidak ada di daftar tempat: bukan berita Indonesia.
    assert.equal(byTitle('Ekuador').indonesia, false);
    assert.equal(byTitle('Gaza').indonesia, false);
  });

  test('empat kueri digabung tanpa duplikat; judul tanpa kata banjir dilewati', async () => {
    const http = fakeHttp(() => FIXTURE);
    const result = await recordBeritaBanjir({ archive, http, now: '2026-12-07T01:00:00.000Z', data: DATA, pause: noPause });
    assert.deepEqual(http.calls, QUERIES);
    assert.deepEqual(QUERIES, ['banjir when:1d', '"banjir bandang" when:1d', 'banjir rendam when:1d', 'banjir terendam when:1d']);
    assert.deepEqual(result, { items: 9, new: 9, errors: [] });
    const files = await stored();
    assert.equal(files.length, 9);
    assert.ok(files.every((name) => name.replaceAll('\\', '/').startsWith('2026/11/')));
    const record = await read(files[0]);
    assert.equal(record.first_seen_at, '2026-12-07T01:00:00.000Z');
    assert.equal(record.query, 'banjir when:1d');
    assert.equal(record.isi_mundur, undefined);

    const again = await recordBeritaBanjir({ archive, http, now: '2026-12-07T03:00:00.000Z', data: DATA, pause: noPause });
    assert.equal(again.skipped, 'belum 3 jam');
    const later = await recordBeritaBanjir({ archive, http, now: '2026-12-07T04:30:00.000Z', data: DATA, pause: noPause });
    assert.deepEqual(later, { items: 9, new: 0, errors: [] });
  });

  test('satu kueri gagal dicatat, semua gagal melempar galat', async () => {
    const flaky = fakeHttp((query) => (query.startsWith('banjir rendam') ? new Error('HTTP 503') : FIXTURE));
    const result = await recordBeritaBanjir({ archive, http: flaky, now: '2026-12-07T01:00:00.000Z', data: DATA, pause: noPause });
    assert.equal(result.new, 9);
    assert.deepEqual(result.errors, ['banjir rendam when:1d: HTTP 503']);
    const down = fakeHttp(() => new Error('HTTP 503'));
    await assert.rejects(recordBeritaBanjir({ archive, http: down, now: '2026-12-07T05:00:00.000Z', data: DATA, pause: noPause }), /HTTP 503/);
  });
});

describe('isi mundur berita banjir', () => {
  test('hari dan jam terbit', () => {
    assert.equal(nextDay('2026-10-31'), '2026-11-01');
    assert.deepEqual(daysBetween('2026-11-29', '2026-12-01'), ['2026-11-29', '2026-11-30', '2026-12-01']);
    assert.equal(datedQuery('"banjir bandang"', '2026-11-16', '2026-11-17'), '"banjir bandang" after:2026-11-16 before:2026-11-17');
    // Tengah malam Pasifik: 07.00 UTC pada waktu musim panas, 08.00 UTC sesudahnya.
    assert.equal(hasExactTime('2026-10-20T07:00:00.000Z'), false);
    assert.equal(hasExactTime('2026-11-17T08:00:00.000Z'), false);
    assert.equal(hasExactTime('2026-11-17T03:37:54.000Z'), true);
  });

  test('tiap hari diambil sekali dan ditandai selesai', async () => {
    const http = fakeHttp(() => FIXTURE);
    const stamps = ['2026-12-07T05:00:00.000Z', '2026-12-07T05:01:00.000Z'];
    const options = { archive, http, gazetteer: GAZETTEER, pause: noPause, now: () => stamps.shift() ?? '2026-12-07T06:00:00.000Z' };
    const summary = await fillDays({ ...options, days: ['2026-11-16', '2026-11-17'] });
    assert.deepEqual(summary, { days: 2, items: 18, new: 9, failed: [] });
    assert.deepEqual(http.calls.slice(0, 4), PHRASES.map((phrase) => `${phrase} after:2026-11-16 before:2026-11-17`));
    assert.equal(http.calls.length, 8);

    const records = await Promise.all((await stored()).map(read));
    assert.equal(records.length, 9);
    assert.ok(records.every((r) => r.isi_mundur === true && r.hari_kueri === '2026-11-16' && r.first_seen_at === '2026-12-07T05:00:00.000Z'));
    assert.equal(records.filter((r) => r.jam_terbit_persis).length, 1);
    assert.equal(records.find((r) => r.jam_terbit_persis).published_at, '2026-11-17T03:37:54.000Z');

    const status = await archive.readJson('berita-banjir/status-mundur.json');
    assert.deepEqual(Object.keys(status.selesai), ['2026-11-16', '2026-11-17']);
    const again = await fillDays({ ...options, days: ['2026-11-16', '2026-11-17'] });
    assert.deepEqual(again, { days: 0, items: 0, new: 0, failed: [] });
    assert.equal(http.calls.length, 8);
  });

  test('hari yang kuerinya gagal tidak ditandai selesai', async () => {
    const http = fakeHttp((query) => (query.includes('after:2026-11-17') && query.startsWith('banjir terendam') ? new Error('HTTP 429') : FIXTURE));
    const summary = await fillDays({ archive, http, gazetteer: GAZETTEER, pause: noPause, days: ['2026-11-16', '2026-11-17'] });
    assert.deepEqual(summary.failed, ['2026-11-17']);
    const status = await archive.readJson('berita-banjir/status-mundur.json');
    assert.deepEqual(Object.keys(status.selesai), ['2026-11-16']);
  });
});
