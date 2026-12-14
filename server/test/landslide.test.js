import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import express from 'express';
import { occurredAt } from '../scripts/seed-landslides.js';
import { memoize } from '../src/lib/cache.js';
import { createGazetteer, fetchDasarian } from '../src/lib/recorder.js';
import { slopeClass } from '../src/lib/warning-rules.js';
import { buildRiskProfile } from '../src/risk/profile.js';
import { createLandslideRouter } from '../src/routes/landslides.js';
import {
  ARCHIVE_STATUS_URL,
  REASON_REFUSED,
  REFUSAL_PAUSE_MS,
  RETRY_AFTER_FAILURE_MS,
  archiveListUrl,
  codeLevels,
  createRainWarnings,
  dasarianRange,
  failureOf,
  fetchArchivedLevels,
  levelFor,
} from '../src/sources/bmkg-cews.js';
import { parseForecast, slopeDegrees, slopeStencil } from '../src/sources/open-meteo.js';
import { fetchLatestHimawari, HIMAWARI, latestTime, recentTimes, tileUrl } from '../src/sources/gibs.js';
import { HttpError } from '../src/lib/http.js';
import { fetchLandslidePotential, monthOf, parseFeatureInfoText } from '../src/sources/pvmbg.js';

// Fixture = respons asli sumber, sama dengan fixture perekam (diambil 27 Sep 2026).
const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const wilayah = JSON.parse(readFileSync(new URL('../../recorder/data/wilayah.json', import.meta.url), 'utf8'));

describe('PVMBG prakiraan gerakan tanah', () => {
  test('potensi bulan ini dan ZKGT dari GetFeatureInfo', () => {
    assert.deepEqual(
      parseFeatureInfoText(fixture('pvmbg-prakiraan-garut.json'), { lat: -7.2297, lon: 107.9322 }),
      { potensi: 'Menengah', zkgt: 'Menengah', zona: '003', tahun_zkgt: 2016, wilayah_zkgt: 'Jawa Barat', n_poligon: 1 },
    );
    assert.equal(parseFeatureInfoText('{"type":"FeatureCollection","features":[]}', { lat: -7.2, lon: 107.9 }), null);
  });

  test('titik di dekat batas zona memakai poligon yang memuatnya', () => {
    // Balasan asli titik acuan Banjarnegara (1 Okt 2026), geometri disederhanakan:
    // poligon pertama (ZKGT Sangat Rendah) tidak memuat titik.
    const info = parseFeatureInfoText(fixture('pvmbg-prakiraan-batas.json'), { lat: -7.353, lon: 109.655 });
    assert.equal(info.zkgt, 'Rendah');
    assert.equal(info.n_poligon, 2);
  });

  test('halaman blokir firewall dan layer rusak tidak terbaca sebagai data', () => {
    assert.throws(() => parseFeatureInfoText('<html><head><title>Request Rejected</title></head></html>'), /firewall/);
    assert.throws(() => parseFeatureInfoText('<?xml version="1.0"?><ServiceExceptionReport/>'), /rusak/);
  });

  test('bulan prakiraan mengikuti tanggal WIB', () => {
    assert.deepEqual(monthOf('2026-09-30T16:59:00Z'), { year: 2026, month: 9 });
    assert.deepEqual(monthOf('2026-09-30T17:00:00Z'), { year: 2026, month: 10 });
  });

  test('layer bulan ini yang belum terbit (404, atau 403 dari gerbang situs) memakai bulan lalu', async () => {
    const garut = fixture('pvmbg-prakiraan-garut.json');
    for (const status of [404, 403]) {
      const calls = [];
      const fetch = async (url) => {
        calls.push(url);
        if (url.includes('prakiraan_2027_1&')) throw new HttpError(url, status);
        return garut;
      };
      const potential = await fetchLandslidePotential(-7.2297, 107.9322, '2027-01-02T03:00:00Z', fetch);
      assert.deepEqual(potential, { month: '2026-12', current: false, potensi: 'Menengah', zkgt: 'Menengah' });
      assert.equal(calls.length, 2);
    }
    // Layer bulan lalu pasti ada, jadi 403 di sana berarti diblokir dan tidak ditelan.
    const blocked = async (url) => {
      throw new HttpError(url, 403);
    };
    await assert.rejects(fetchLandslidePotential(-7.2297, 107.9322, '2027-01-02T03:00:00Z', blocked), /HTTP 403/);
  });
});

describe('BMKG CEWS', () => {
  // Fixture = balasan asli per indeks legenda (0 Aman … 3 Awas), dasarian III Sep 2026.
  const responses = JSON.parse(fixture('cews-2026-09-3.json'));
  const fakeHttp = { postForm: async (url, fields) => JSON.stringify(responses[fields.legendindex]) };

  test('nama kab/kota tiap level dicocokkan ke kode Kepmendagri', async () => {
    const levels = await fetchDasarian(fakeHttp, { year: 2026, month: 9, num: 3 }, async () => {});
    const { byCode, unmatched } = codeLevels(levels, createGazetteer(wilayah));
    assert.equal(byCode['13.06'], 1); // Agam: Waspada
    assert.equal(byCode['13.71'], 1); // Kota Padang: Waspada
    assert.equal(byCode['32.05'], 0); // Garut: Aman
    assert.equal(Object.values(byCode).filter((l) => l === 1).length, 10);
    assert.ok(unmatched.every((name) => !/AGAM|PADANG/.test(name)));
  });

  test('rentang tanggal dasarian, termasuk akhir Februari kabisat', () => {
    assert.deepEqual(dasarianRange({ year: 2026, month: 9, num: 3 }), { start: '2026-09-21', end: '2026-09-30' });
    assert.deepEqual(dasarianRange({ year: 2024, month: 2, num: 3 }), { start: '2024-02-21', end: '2024-02-29' });
    assert.deepEqual(dasarianRange({ year: 2026, month: 10, num: 2 }), { start: '2026-10-11', end: '2026-10-20' });
  });

  test('kab/kota tak tercantum = Aman; produk belum terbit = tidak diketahui', () => {
    const warnings = { published: true, by_code: { '13.06': 1 } };
    assert.equal(levelFor(warnings, '13.06'), 1);
    assert.equal(levelFor(warnings, '32.05'), 0);
    assert.equal(levelFor({ published: false, by_code: {} }, '13.06'), null);
    assert.equal(levelFor(warnings, null), null);
  });

  // Layanan peringatan dengan sumber buatan: BMKG, gazeter, arsip perekam, dan jam.
  const AGAM = { aman: [], waspada: [{ provinsi: 'SUMATERA BARAT', kab_kota: 'AGAM' }], siaga: [], awas: [] };
  const gazetteer = async () => createGazetteer(wilayah);
  const at = new Date('2026-12-07T10:00:00Z'); // dasarian I Desember 2026
  const rejected = new HttpError('https://cews.bmkg.go.id/areacoverage.php?req=getareacoverage', 403);

  test('BMKG bisa dihubungi: arsip perekam tidak disentuh', async () => {
    let archived = 0;
    const rainWarnings = createRainWarnings({
      fetch: async () => AGAM,
      gazetteer,
      archive: async () => {
        archived++;
        return null;
      },
    });
    const warnings = await rainWarnings(at);
    assert.equal(warnings.by_code['13.06'], 1);
    assert.equal(warnings.source, undefined);
    assert.equal(archived, 0);
  });

  test('BMKG menolak server: level dibaca dari arsip perekam dan ditandai', async () => {
    let asked = 0;
    const rainWarnings = createRainWarnings({
      fetch: async () => {
        asked++;
        throw rejected;
      },
      gazetteer,
      archive: async (dasarian) => {
        assert.deepEqual(dasarian, { year: 2026, month: 12, num: 1 });
        return { levels: AGAM, recorded_at: '2026-12-04T06:45:43.747Z', checked_at: '2026-12-07T09:00:00.000Z' };
      },
    });
    const warnings = await rainWarnings(at);
    assert.equal(warnings.published, true);
    assert.equal(warnings.by_code['13.06'], 1);
    // fetched_at = saat level itu terakhir dicocokkan dengan BMKG, bukan saat server membaca arsip.
    assert.deepEqual([warnings.source, warnings.recorded_at, warnings.fetched_at], ['arsip', '2026-12-04T06:45:43.747Z', '2026-12-07T09:00:00.000Z']);
    // Hasil dari arsip di-cache, jadi permintaan berikutnya tidak bertanya ke BMKG lagi.
    await rainWarnings(at);
    assert.equal(asked, 1);
  });

  test('BMKG menolak dan arsip kosong: arsip dicoba lagi tiap 10 menit, BMKG baru setelah 6 jam', async () => {
    let asked = 0;
    let archived = 0;
    let now = 1_000_000;
    const rainWarnings = createRainWarnings({
      fetch: async () => {
        asked++;
        throw rejected;
      },
      gazetteer,
      archive: async () => {
        archived++;
        return null;
      },
      clock: () => now,
    });
    await assert.rejects(rainWarnings(at), /HTTP 403/);
    await assert.rejects(rainWarnings(at), /HTTP 403/);
    assert.deepEqual([asked, archived], [1, 1]);
    now += RETRY_AFTER_FAILURE_MS + 1;
    await assert.rejects(rainWarnings(at), /HTTP 403/);
    assert.deepEqual([asked, archived], [1, 2], 'arsip dibaca lagi, BMKG belum ditanya');
    now += REFUSAL_PAUSE_MS;
    await assert.rejects(rainWarnings(at), /HTTP 403/);
    assert.deepEqual([asked, archived], [2, 3]);
  });

  test('galat BMKG selain penolakan: BMKG ditanya lagi setelah 10 menit', async () => {
    let asked = 0;
    let now = 1_000_000;
    const rainWarnings = createRainWarnings({
      fetch: async () => {
        asked++;
        throw new Error('Gagal mengambil https://cews.bmkg.go.id/areacoverage.php: timeout');
      },
      gazetteer,
      archive: async () => null,
      clock: () => now,
    });
    await assert.rejects(rainWarnings(at), /timeout/);
    now += RETRY_AFTER_FAILURE_MS + 1;
    await assert.rejects(rainWarnings(at), /timeout/);
    assert.equal(asked, 2);
  });

  test('setelah jeda penolakan lewat, BMKG yang sudah melayani lagi langsung dipakai', async () => {
    let asked = 0;
    let now = 1_000_000;
    const rainWarnings = createRainWarnings({
      fetch: async () => {
        asked++;
        if (asked === 1) throw rejected;
        return AGAM;
      },
      gazetteer,
      archive: async () => null,
      clock: () => now,
    });
    await assert.rejects(rainWarnings(at), /HTTP 403/);
    now += REFUSAL_PAUSE_MS + 1;
    const warnings = await rainWarnings(at);
    assert.equal(warnings.by_code['13.06'], 1);
    assert.equal(warnings.source, undefined);
    assert.equal(asked, 2);
  });

  test('kegagalan untuk jawaban API: penolakan BMKG diberi reason, galat lain tidak', () => {
    assert.deepEqual(failureOf(rejected), {
      error: 'BMKG menolak akses otomatis (HTTP 403) dan arsip perekam belum memuat dasarian ini',
      reason: REASON_REFUSED,
    });
    assert.equal(REASON_REFUSED, 'sumber_menolak');
    assert.deepEqual(failureOf(new Error('CEWS BMKG belum termuat')), { error: 'CEWS BMKG belum termuat' });
  });

  test('arsip perekam: revisi terakhir dasarian itu yang dipakai', async () => {
    const dasarian = { year: 2026, month: 12, num: 1 };
    const raw = (name) => `https://raw.githubusercontent.com/x/y/arsip-data/bmkg-cews/2026/12/${name}`;
    const files = {
      [archiveListUrl(dasarian)]: [
        { name: 'dasarian-1__aaa.json', download_url: raw('dasarian-1__aaa.json') },
        { name: 'dasarian-1__bbb.json', download_url: raw('dasarian-1__bbb.json') },
        { name: 'dasarian-2__ccc.json', download_url: raw('dasarian-2__ccc.json') },
      ],
      [raw('dasarian-1__aaa.json')]: { dasarian, first_seen_at: '2026-12-04T06:45:43.747Z', levels: { ...AGAM, siaga: [{ provinsi: 'ACEH', kab_kota: 'ACEH BARAT' }] } },
      [raw('dasarian-1__bbb.json')]: { dasarian, first_seen_at: '2026-12-02T03:00:00.000Z', levels: AGAM },
      // Keadaan nyata 7 Des 2026: pembacaan terakhir yang berhasil 14.45 UTC, lalu
      // percobaan 16.00 UTC ditolak BMKG tetapi tetap tercatat sebagai checked_at.
      [ARCHIVE_STATUS_URL]: { checked_at: '2026-12-07T16:00:49.752Z', last_ok_at: '2026-12-07T14:45:48.395Z' },
    };
    const calls = [];
    const fetch = async (url) => {
      calls.push(url);
      if (!(url in files)) throw new HttpError(url, 404);
      return files[url];
    };
    const archived = await fetchArchivedLevels(dasarian, fetch);
    assert.equal(archived.recorded_at, '2026-12-04T06:45:43.747Z');
    assert.equal(archived.checked_at, '2026-12-07T14:45:48.395Z', 'pembacaan terakhir yang berhasil, bukan percobaan yang ditolak');
    assert.equal(archived.levels.siaga.length, 1);
    assert.ok(!calls.includes(raw('dasarian-2__ccc.json')), 'dasarian lain tidak diunduh');
    // Arsip lama tanpa last_ok_at, atau last_ok_at yang lebih tua dari revisinya:
    // yang pasti hanyalah saat revisi itu pertama terekam.
    files[ARCHIVE_STATUS_URL] = { checked_at: '2026-12-13T04:15:32.818Z' };
    assert.equal((await fetchArchivedLevels(dasarian, fetch)).checked_at, '2026-12-04T06:45:43.747Z');
    files[ARCHIVE_STATUS_URL] = { checked_at: '2026-12-13T04:15:32.818Z', last_ok_at: '2026-12-01T00:00:00.000Z' };
    assert.equal((await fetchArchivedLevels(dasarian, fetch)).checked_at, '2026-12-04T06:45:43.747Z');
    // Dasarian yang belum ada di arsip, dan bulan yang foldernya belum ada (404).
    assert.equal(await fetchArchivedLevels({ year: 2026, month: 12, num: 3 }, fetch), null);
    assert.equal(await fetchArchivedLevels({ year: 2027, month: 1, num: 1 }, fetch), null);
  });

  test('arsip dengan periode berbeda, daftar terpotong, atau semua level kosong tidak dijadikan peringatan', async () => {
    const dasarian = { year: 2026, month: 12, num: 2 };
    const record = { dasarian, first_seen_at: at.toISOString(), levels: AGAM };
    for (const bad of [
      { ...record, dasarian: { ...dasarian, num: 1 } },
      { ...record, levels: { waspada: AGAM.waspada } },
      { ...record, levels: { ...AGAM, waspada: [] } },
      { ...record, levels: { ...AGAM, waspada: [{ provinsi: 'ACEH', kab_kota: '  ' }] } },
      { ...record, first_seen_at: 'tidak tercatat' },
    ]) {
      const fetch = async (url) => url === archiveListUrl(dasarian) ? [{ name: 'dasarian-2__x.json', download_url: 'record' }] : bad;
      await assert.rejects(fetchArchivedLevels(dasarian, fetch), /arsip CEWS|Arsip CEWS/);
    }
  });

  test('arsip gagal diperiksa lalu pulih tanpa menghubungi BMKG lagi selama jeda', async () => {
    let now = 0;
    let asked = 0;
    const rainWarnings = createRainWarnings({
      clock: () => now,
      gazetteer,
      fetch: async () => { asked++; throw rejected; },
      archive: async () => {
        if (!now) throw new Error('timeout');
        return { levels: AGAM, recorded_at: at.toISOString(), checked_at: at.toISOString() };
      },
    });
    await assert.rejects(rainWarnings(at), (err) => {
      assert.equal(failureOf(err).reason, REASON_REFUSED);
      assert.match(failureOf(err).error, /tidak dapat diperiksa/);
      assert.match(failureOf(rejected).error, /belum memuat/);
      return true;
    });
    now = RETRY_AFTER_FAILURE_MS + 1;
    assert.equal((await rainWarnings(at)).by_code['13.06'], 1);
    assert.equal(asked, 1);
  });
});

describe('rute peringatan hujan saat CEWS gagal', () => {
  // Rute dipasang di aplikasi Express kecil; jalur gagal tidak menyentuh database.
  async function withRoutes(rainWarnings, work) {
    const app = express();
    app.use('/api', createLandslideRouter({ rainWarnings, rainNow: async () => ({}), cloudsNow: async () => ({}) }));
    const server = app.listen(0);
    await once(server, 'listening');
    const get = async (path) => {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`);
      return { status: res.status, body: await res.json(), cache: res.headers.get('cache-control') };
    };
    try {
      await work(get);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }

  test('BMKG menolak dan arsip kosong: 502 dengan reason, supaya klien menampilkan "tidak tersedia"', async () => {
    const refused = async () => {
      throw new HttpError('https://cews.bmkg.go.id/areacoverage.php?req=getareacoverage', 403);
    };
    await withRoutes(refused, async (get) => {
      for (const path of ['/rain-warnings', '/rain-warnings/summary']) {
        const { status, body } = await get(path);
        assert.equal(status, 502);
        assert.deepEqual(body, {
          error: 'CEWS BMKG tidak tersedia: BMKG menolak akses otomatis (HTTP 403) dan arsip perekam belum memuat dasarian ini',
          reason: 'sumber_menolak',
        });
      }
    });
  });

  test('galat lain tetap 502 tanpa reason', async () => {
    const down = async () => {
      throw new Error('timeout');
    };
    await withRoutes(down, async (get) => {
      const { status, body } = await get('/rain-warnings/summary');
      assert.equal(status, 502);
      assert.deepEqual(body, { error: 'CEWS BMKG tidak dapat dihubungi: timeout' });
      assert.equal((await get('/rain-warnings/summary?status=1')).status, 502);
    });
  });

  test('status CEWS mengikuti terbit, ditolak, belum terbit, lalu pulih tanpa menampilkan data lama', async () => {
    let state = 'terbit';
    const rainWarnings = async () => {
      if (state === 'ditolak') throw new HttpError('https://cews.bmkg.go.id/', 403);
      return { dasarian: { year: 2026, month: 12, num: 2 }, by_code: {}, published: state === 'terbit', counts: { waspada: 0 } };
    };
    await withRoutes(rainWarnings, async (get) => {
      for (state of ['terbit', 'ditolak', 'belum_terbit', 'terbit']) {
        for (const path of ['/rain-warnings', '/rain-warnings/summary']) {
          const { status, body, cache } = await get(path + '?status=1');
          assert.equal(status, 200);
          if (state === 'ditolak') {
            assert.equal(cache, 'no-store');
            assert.equal(body.reason, REASON_REFUSED);
            assert.equal(body.status, 'tidak_tersedia');
            assert.ok(body.dasarian.start && body.dasarian.end);
            for (const key of ['regions', 'features', 'published', 'counts']) assert.ok(!(key in body));
          } else {
            assert.equal(body.status, state);
            assert.equal(body.published, state === 'terbit');
            assert.deepEqual(body.regions ?? body.features, []);
          }
        }
      }
    });
  });
});

describe('Open-Meteo: hujan anteseden dan lereng', () => {
  test('hari lalu dipisah dari hari prakiraan', () => {
    const forecast = parseForecast(
      {
        elevation: 709,
        daily: {
          time: ['2026-09-24', '2026-09-25', '2026-09-26', '2026-09-27'],
          precipitation_sum: [0, 4.1, 3, 4.9],
          precipitation_probability_max: [null, null, null, 100],
        },
      },
      3,
    );
    assert.deepEqual(forecast.pastDays.map((d) => d.precipitationMm), [0, 4.1, 3]);
    assert.deepEqual(forecast.days, [{ date: '2026-09-27', precipitationMm: 4.9, probabilityPct: 100 }]);
  });

  test('kemiringan dari elevasi utara, selatan, timur, barat', () => {
    // Naik 180 m sejauh 180 m ke utara = 45°.
    assert.ok(Math.abs(slopeDegrees([190, 10, 100, 100]) - 45) < 1e-9);
    assert.equal(slopeDegrees([50, 50, 50, 50]), 0);
    assert.throws(() => slopeDegrees([50, null, 50, 50]), /tidak lengkap/);
  });

  test('titik stensil berjarak ±90 m, bujur dikoreksi lintang', () => {
    const [north, , east] = slopeStencil(-7, 110);
    assert.ok(Math.abs((north.lat + 7) * 111_320 - 90) < 1e-6);
    assert.ok(east.lon - 110 > 90 / 111_320);
  });

  test('kelas lereng Van Zuidam', () => {
    assert.equal(slopeClass(1.9).id, 'datar');
    assert.equal(slopeClass(16).id, 'curam');
    assert.equal(slopeClass(60).id, 'terjal');
    assert.equal(slopeClass(null), null);
  });
});

describe('profil risiko: bagian tanah longsor', () => {
  const base = {
    lat: -7.275,
    lon: 109.67,
    place: { kode: '33.04', nama: 'Kabupaten Banjarnegara', provinsi: 'Jawa Tengah' },
    hazardIndices: {},
    forecast: {
      elevationM: 900,
      pastDays: [{ date: '2026-09-24', precipitationMm: 40 }, { date: '2026-09-25', precipitationMm: 12.5 }, { date: '2026-09-26', precipitationMm: null }],
      days: [],
    },
    fault: null,
    volcanoes: [],
    quakes: { count: 0 },
  };
  const history = { radius_km: 5, count: 3, nearest: { tanggal: '2021-02-10', distance_km: 1.2 }, latest: { tanggal: '2023-01-05', distance_km: 4 } };

  test('produk resmi, hujan anteseden, ensemble, lereng, dan riwayat digabung', () => {
    const profile = buildRiskProfile({
      ...base,
      landslide: {
        potential: { month: '2026-09', current: true, potensi: 'Tinggi', zkgt: 'Tinggi' },
        rainWarning: { dasarian: { year: 2026, month: 9, num: 3, start: '2026-09-21', end: '2026-09-30' }, published: true, level: 2 },
        ensemble: { model: 'ecmwf_ifs025', days: [{ date: '2026-09-27', n: 51, median: 30, p90: 80, p50: 0.25, p100: 0.02 }] },
        slope: { degrees: 18.4, stepM: 90 },
        history,
      },
    });
    const { landslide } = profile;
    assert.equal(landslide.potential.potensi, 'Tinggi');
    assert.equal(landslide.rain_warning.label, 'Siaga');
    assert.equal(landslide.antecedent_rain.total_mm, 52.5);
    assert.deepEqual(landslide.ensemble.days[0], { date: '2026-09-27', members: 51, median_mm: 30, p90_mm: 80, prob_50mm: 0.25, prob_100mm: 0.02 });
    assert.equal(landslide.slope.class.id, 'curam');
    assert.equal(landslide.history.count, 3);
    assert.ok(profile.recommendations.some((t) => t.startsWith('Prakiraan PVMBG September 2026: potensi gerakan tanah tinggi')));
    assert.ok(profile.recommendations.some((t) => t.includes('level siaga untuk Kabupaten Banjarnegara (2026-09-21 s.d. 2026-09-30)')));
  });

  test('sumber yang gagal hanya mengisi error pada bagiannya', () => {
    const profile = buildRiskProfile({
      ...base,
      landslide: {
        potential: { error: 'permintaan diblokir firewall situs ESDM' },
        rainWarning: { error: 'HTTP 503' },
        ensemble: { error: 'timeout' },
        slope: { error: 'timeout' },
        history: { radius_km: 5, count: 0, nearest: null, latest: null },
      },
    });
    assert.deepEqual(profile.landslide.potential, { error: 'permintaan diblokir firewall situs ESDM' });
    assert.deepEqual(profile.landslide.rain_warning, { error: 'HTTP 503' });
    assert.equal(profile.landslide.antecedent_rain.total_mm, 52.5);
    assert.ok(!profile.recommendations.some((t) => t.startsWith('Prakiraan PVMBG') || t.startsWith('BMKG:')));
  });

  test('CEWS yang ditolak BMKG membawa reason ke profil', () => {
    const refused = { error: 'BMKG menolak akses otomatis (HTTP 403) dan arsip perekam belum memuat dasarian ini', reason: 'sumber_menolak' };
    const profile = buildRiskProfile({
      ...base,
      landslide: {
        potential: { month: '2026-09', current: true, potensi: 'Tinggi', zkgt: 'Tinggi' },
        rainWarning: refused,
        ensemble: { error: 'timeout' },
        slope: { error: 'timeout' },
        history,
      },
    });
    assert.deepEqual(profile.landslide.rain_warning, refused);
    assert.ok(!profile.recommendations.some((t) => t.startsWith('BMKG:')));
  });
});

describe('cache', () => {
  test('permintaan serentak untuk kunci yang sama memanggil sumber sekali', async () => {
    let calls = 0;
    const load = memoize(async () => {
      calls++;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return calls;
    }, 60_000);
    const results = await Promise.all([load('a'), load('a'), load('a')]);
    assert.deepEqual(results, [1, 1, 1]);
    assert.equal(calls, 1);
  });

  test('ttlFor memperpendek umur cache untuk hasil tertentu', async () => {
    let calls = 0;
    const load = memoize(async () => ({ published: ++calls > 1 }), 60_000, { ttlFor: (r) => (r.published ? 60_000 : 0) });
    assert.equal((await load('das')).published, false);
    await new Promise((resolve) => setTimeout(resolve, 5));
    // Hasil "belum terbit" kedaluwarsa segera, jadi sumber diminta lagi.
    assert.equal((await load('das')).published, true);
    assert.equal((await load('das')).published, true);
    assert.equal(calls, 2);
  });

  test('hasil gagal tidak disimpan', async () => {
    let calls = 0;
    const load = memoize(async () => {
      calls++;
      if (calls === 1) throw new Error('gagal');
      return 'ok';
    }, 60_000);
    await assert.rejects(load('a'), /gagal/);
    assert.equal(await load('a'), 'ok');
  });
});

describe('seed riwayat longsor', () => {
  test('laporan tanpa jam dicatat 00.00 WIB', () => {
    assert.equal(occurredAt({ tanggal: '2021-02-10', waktu_utc: null }), '2021-02-10T00:00:00+07:00');
    assert.equal(occurredAt({ tanggal: '2023-02-23', waktu_utc: '2023-02-23T16:00:00+00:00' }), '2023-02-23T16:00:00+00:00');
  });
});

describe('NASA GIBS', () => {
  test('waktu IMERG terbaru = akhir rentang terakhir di domain waktu', () => {
    const xml = (domain) => `<Domains><DimensionDomain><ows:Identifier>time</ows:Identifier><Domain>${domain}</Domain></DimensionDomain></Domains>`;
    assert.equal(latestTime(xml('2026-09-27/2026-09-27T11:30:00Z/PT30M')), '2026-09-27T11:30:00Z');
    assert.equal(latestTime(xml('2026-09-25T00:00:00Z/2026-09-25T06:00:00Z/PT30M,2026-09-26T10:00:00Z/2026-09-26T23:30:00Z/PT30M')), '2026-09-26T23:30:00Z');
    assert.throws(() => latestTime('<Domains></Domains>'), /tidak dikenal/);
  });

  test('citra Himawari-9: waktu terbaru melewati jeda citra harian, petak memakai waktu itu', () => {
    // Domain asli 18 Okt 2026: Himawari tidak memotret pukul 02.40 dan 14.40 UTC.
    const domain = '2026-10-17T17:10:00Z/2026-10-18T02:30:00Z/PT10M,2026-10-18T02:50:00Z/2026-10-18T14:30:00Z/PT10M,2026-10-18T14:50:00Z/2026-10-18T16:30:00Z/PT10M';
    const time = latestTime(`<Domains><DimensionDomain><Domain>${domain}</Domain></DimensionDomain></Domains>`);
    assert.equal(time, '2026-10-18T16:30:00Z');
    assert.equal(
      tileUrl(HIMAWARI, time),
      'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Himawari_AHI_Band13_Clean_Infrared/default/2026-10-18T16:30:00Z/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png',
    );
  });

  const himawariDomain = (domain) => `<Domains><DimensionDomain><Domain>${domain}</Domain></DimensionDomain></Domains>`;
  const DOMAIN = '2026-10-18T02:00:00Z/2026-10-18T02:30:00Z/PT10M,2026-10-18T02:50:00Z/2026-10-18T03:20:00Z/PT10M';

  test('waktu-waktu terbaru di domain, dari yang paling baru, melewati jeda citra', () => {
    assert.deepEqual(recentTimes(himawariDomain(DOMAIN), 6), [
      '2026-10-18T03:20:00Z', '2026-10-18T03:10:00Z', '2026-10-18T03:00:00Z',
      '2026-10-18T02:50:00Z', '2026-10-18T02:30:00Z', '2026-10-18T02:20:00Z',
    ]);
    assert.deepEqual(recentTimes(himawariDomain('2026-10-18T03:20:00Z'), 3), ['2026-10-18T03:20:00Z']);
  });

  test('petak waktu terbaru yang belum terbit dilewati; waktu sebelumnya jadi cadangan per petak', async () => {
    const probed = new Set();
    const ready = (missing) => async (url) => {
      probed.add(url.match(/default\/([^/]+)\//)[1]);
      return !missing.some((time) => url.includes(time));
    };
    const getText = async () => himawariDomain(DOMAIN);

    // 03.20 baru sebagian petaknya ada (petak uji di Papua belum terbit).
    const partial = async (url) => !(url.includes('03:20') && url.endsWith('/5/16/28.png'));
    const latest = await fetchLatestHimawari(new Date('2026-10-18T04:00:00Z'), { getText, tileExists: partial });
    assert.equal(latest.time, '2026-10-18T03:10:00Z');
    assert.equal(latest.tile_url, tileUrl(HIMAWARI, '2026-10-18T03:10:00Z'));
    assert.deepEqual(latest.fallback_urls, ['03:00', '02:50', '02:30'].map((t) => tileUrl(HIMAWARI, `2026-10-18T${t}:00Z`)));

    // Semua petak ada: waktu terbaru langsung dipakai.
    assert.equal((await fetchLatestHimawari(new Date(), { getText, tileExists: ready([]) })).time, '2026-10-18T03:20:00Z');

    // Tiga waktu terbaru belum lengkap: yang ketiga tetap dipakai (cadangan per petak
    // di browser), dan waktu yang lebih lama tidak ikut diperiksa.
    probed.clear();
    const stale = await fetchLatestHimawari(new Date(), { getText, tileExists: ready(['03:20', '03:10', '03:00']) });
    assert.equal(stale.time, '2026-10-18T03:00:00Z');
    assert.deepEqual([...probed].sort(), ['2026-10-18T03:10:00Z', '2026-10-18T03:20:00Z']);
  });
});
