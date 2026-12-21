import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

// Test integrasi memakai database terpisah supaya data pengembangan tidak
// tersentuh. Buat sekali: docker compose exec db createdb -U sigap sigap_test
// lalu jalankan dengan TEST_DATABASE_URL=postgres://sigap:sigap@localhost:5433/sigap_test
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

describe('API (integrasi database)', { skip: !TEST_DATABASE_URL && 'TEST_DATABASE_URL tidak diset' }, () => {
  let pool;
  let withTransaction;
  let server;
  let baseUrl;
  let syncEarthquakes;
  let syncVolcanoes;

  // Layanan luar diganti versi palsu; jumlah panggilan dicatat untuk menguji cache.
  const calls = { identify: 0, places: 0, river: 0, seaStations: 0, seaSeries: 0, ubin: 0 };
  // Debit historis sintetis untuk ambang GloFAS: tahun ke-i berpuncak 2i m³/s
  // (ambang 2 tahunan 21, 5 tahunan ±32, 20 tahunan ±38).
  const riverHistory = { time: [], river_discharge: [] };
  for (let y = 1; y <= 20; y++) {
    for (let d = 0; d < 365; d++) {
      riverHistory.time.push(`${1990 + y}-06-01`);
      riverHistory.river_discharge.push(d === 0 ? 2 * y : 1);
    }
  }
  let placesShouldFail = false;
  // Router menyimpan referensi fungsi saat dibuat, jadi hasil palsu diatur lewat variabel ini.
  let placesOverride = null;
  // Tanggal "hari ini" (WIB) untuk jendela indikasi SIGAP.
  let outlookToday = '2026-09-29';
  // "Sekarang" untuk analisis wilayah (waktu susun ringkasan dan ujung jejak indikasi).
  let analysisNow = new Date('2026-09-29T03:00:00Z');
  // Ubin elevasi palsu untuk medan per kelas, diatur per test.
  let ubinPalsu = async () => {
    throw new Error('ubin elevasi belum diatur untuk test ini');
  };
  // Layanan rute palsu (Valhalla, OSRM) dan paparan zona bahaya, diatur per test.
  let routeFakes = {};
  const services = {
    // Test API v1 mendaftarkan beberapa kunci dari satu alamat IP.
    v1: { registerLimit: { limit: 100 } },
    // Asisten mati di aplikasi test utama, apa pun isi .env pengembang; blok tes
    // asisten membuat aplikasinya sendiri dengan model palsu.
    asisten: { settings: null },
    outlook: { today: () => outlookToday },
    analisisWilayah: {
      now: () => analysisNow,
      ambilUbin: (...args) => {
        calls.ubin++;
        return ubinPalsu(...args);
      },
      // Satu baris catatan waktu per hitungan medan; tidak ditulis ke keluaran uji.
      catatMedan: () => {},
    },
    route: {
      valhalla: (...args) => routeFakes.valhalla(...args),
      osrm: (...args) => routeFakes.osrm(...args),
      exposure: (...args) => routeFakes.exposure(...args),
      exclusions: (...args) => routeFakes.exclusions(...args),
      // Tanpa nilai palsu: asal dan tujuan di luar zona tinggi.
      zones: async (points) => (routeFakes.zones ? routeFakes.zones(points) : points.map(() => [])),
    },
    risk: {
      identify: async () => {
        calls.identify++;
        return {
          gempa: { index: 0.9 },
          cuaca: { index: 0.2 },
          banjir: { index: 0.7 },
          longsor: { index: null },
          gunungapi: { index: null, error: 'timeout' },
        };
      },
      forecast: async () => ({
        elevationM: 120,
        pastDays: [
          { date: '2026-09-23', precipitationMm: 20 },
          { date: '2026-09-24', precipitationMm: 15 },
          { date: '2026-09-25', precipitationMm: 5 },
        ],
        days: [
          { date: '2026-09-26', precipitationMm: 60, probabilityPct: 90 },
          { date: '2026-09-27', precipitationMm: 10, probabilityPct: 60 },
          { date: '2026-09-28', precipitationMm: 5, probabilityPct: 40 },
        ],
      }),
      potential: async () => ({ month: '2026-09', current: true, potensi: 'Tinggi', zkgt: 'Tinggi' }),
      slope: async () => ({ degrees: 20.3, stepM: 90 }),
      ensemble: async () => {
        throw new Error('Open-Meteo 429');
      },
    },
    rainNow: async () => ({ layer: 'IMERG_Precipitation_Rate_30min', time: '2026-09-27T11:30:00Z', tile_url: 'https://contoh/{z}/{y}/{x}.png' }),
    // Dashboard Sintesis tidak menghubungi GDACS saat diuji.
    sintesis: { fetchGdacs: async () => [] },
    gdacs: {
      fetchEvents: async () => [
        {
          id: 'FL-1', type: 'FL', type_label: 'Banjir', level: 'orange', name: null,
          from: '2026-10-01T00:00:00.000Z', to: '2026-10-05T00:00:00.000Z', current: false, severity: null,
          countries: ['Indonesia'], origin: 'GLOFAS', report_url: null, modified: '2026-10-05T00:00:00.000Z',
          lon: 106.8, lat: -6.2,
        },
      ],
    },
    river: {
      forecast: async () => {
        calls.river++;
        return {
          latitude: -6.225,
          longitude: 106.825,
          daily: {
            time: ['2026-10-19', '2026-10-20'],
            river_discharge_median: [5, 30],
            river_discharge_p25: [4, 20],
            river_discharge_p75: [6, 40],
            river_discharge_max: [8, 60],
          },
        };
      },
      history: async () => ({ daily: riverHistory }),
    },
    cloudsNow: async () => ({ layer: 'Himawari_AHI_Band13_Clean_Infrared', time: '2026-10-18T16:30:00Z', tile_url: 'https://contoh/awan/{z}/{y}/{x}.png' }),
    // Layanan muka laut IOC palsu: dua stasiun; deret Cilacap dihitung panggilannya.
    seaLevel: {
      stations: async () => {
        calls.seaStations++;
        return [
          { code: 'cili', nama: 'Cilacap', lat: -7.75, lon: 109, last_at: '2026-11-11T15:14:00.000Z', active: true, url: 'https://contoh/cili' },
          { code: 'koli', nama: 'Kolinamil, Jakarta Port', lat: -6.1067, lon: 106.8908, last_at: '2026-11-11T07:32:00.000Z', active: false, url: 'https://contoh/koli' },
        ];
      },
      series: async (station) => {
        calls.seaSeries++;
        if (station.code === 'koli') throw new Error('HTTP 503');
        return {
          sensor: 'rad', sensor_kind: 'radar', points: 3, spikes_removed: 0,
          from: '2026-11-11T15:12:00.000Z', until: '2026-11-11T15:14:00.000Z',
          minutes: [0, 1, 2], level_cm: [-1, 0, 1], residual_cm: [0.2, -0.1, 0.4],
          latest: { at: '2026-11-11T15:14:00.000Z', age_min: 6, level_cm: 1, residual_cm: 0.4, residual_peak_cm: 0.4 },
        };
      },
      now: () => Date.parse('2026-11-11T15:20:00Z'),
    },
    // Cuaca bandara palsu: hanya Bengkulu (WIPL) yang melapor; waktu "sekarang" tetap.
    weather: {
      metar: async () =>
        new Map([
          ['WIPL', { icao: 'WIPL', observed_at: '2026-11-11T12:30:00.000Z', weather: 'Hujan petir ringan', wx: '-TSRA', temp_c: 24, wind_kt: 5, gust_kt: null, raw: 'METAR WIPL 111230Z 30005KT 4000 -TSRA 24/23 Q1010' }],
        ]),
      now: () => new Date('2026-11-11T13:10:00Z'),
      cacheMs: 0,
    },
    // CEWS palsu: Kabupaten Uji berstatus Siaga pada dasarian III September 2026.
    rainWarnings: async () => ({
      dasarian: { year: 2026, month: 9, num: 3, start: '2026-09-21', end: '2026-09-30' },
      published: true,
      counts: { aman: 1, waspada: 0, siaga: 1, awas: 0 },
      by_code: { '99.01': 2 },
      unmatched: [],
      fetched_at: '2026-09-27T00:00:00.000Z',
    }),
    geocode: {
      searchPlaces: async (q) => {
        calls.places++;
        if (placesShouldFail) throw new Error('Nominatim down');
        if (placesOverride) return placesOverride;
        return [{ source: 'osm', name: `OSM ${q}`, label: `OSM ${q}`, type: 'suburb', lat: -7, lon: 107, bounds: [[-7.1, 106.9], [-6.9, 107.1]] }];
      },
    },
  };

  before(async () => {
    // config.js membaca DATABASE_URL saat di-import, jadi harus diset dulu.
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    ({ pool, withTransaction } = await import('../src/db.js'));
    const { migrate } = await import('../db/migrate.js');
    await migrate();
    await pool.query(
      'TRUNCATE events, volcanoes, sync_logs, faults, wilayah, wilayah_bahaya, titik_pantau, bahaya_raster, medan_kelas, indikasi_run, indikasi_wilayah, indikasi_hari, glofas_thresholds, cap_alerts, cap_alert_wilayah, cap_revisions, notifications, facilities, synop_reports, api_keys, api_usage, push_subscriptions, push_deliveries, asisten_log',
    );
    ({ syncEarthquakes } = await import('../src/jobs/sync-earthquakes.js'));
    ({ syncVolcanoes } = await import('../src/jobs/sync-volcanoes.js'));

    const { createApp } = await import('../src/app.js');
    server = createApp({ services }).listen(0);
    baseUrl = `http://localhost:${server.address().port}/api`;
  });

  after(async () => {
    server?.close();
    await pool?.end();
  });

  const getJson = async (path) => {
    const res = await fetch(baseUrl + path);
    return { status: res.status, body: await res.json() };
  };

  const quake = (overrides = {}) => ({
    id: 'bmkg:20260925T134730Z', source: 'bmkg', hazard: 'gempa', magnitude: 4.7, depthKm: 10,
    occurredAt: new Date().toISOString(), lat: -7.04, lon: 105.22,
    props: { wilayah: '58 km barat daya Sumur', potensi: 'Tidak berpotensi tsunami' },
    ...overrides,
  });

  test('gempa tersimpan dan tampil sebagai GeoJSON [lon, lat]', async () => {
    await syncEarthquakes({ fetchEvents: async () => ({ events: [quake()], errors: [] }) });
    const { status, body } = await getJson('/earthquakes');
    assert.equal(status, 200);
    assert.equal(body.features.length, 1);
    assert.deepEqual(body.features[0].geometry.coordinates, [105.22, -7.04]);
    assert.equal(body.features[0].properties.depth_class, 'dangkal');
    assert.equal(body.features[0].properties.tsunami, false);
  });

  test('revisi BMKG memperbarui baris dan menggabungkan field dari feed lain', async () => {
    const before = (await pool.query("SELECT updated_at FROM events WHERE id = 'bmkg:20260925T134730Z'")).rows[0];
    await syncEarthquakes({
      fetchEvents: async () => ({ events: [quake({ magnitude: 4.9, props: { dirasakan: 'III Sumur' } })], errors: [] }),
    });
    const { rows } = await pool.query("SELECT magnitude, props, updated_at FROM events WHERE id = 'bmkg:20260925T134730Z'");
    assert.equal(rows[0].magnitude, 4.9);
    assert.equal(rows[0].props.potensi, 'Tidak berpotensi tsunami');
    assert.equal(rows[0].props.dirasakan, 'III Sumur');
    assert.ok(rows[0].updated_at > before.updated_at);
  });

  test('sinkronisasi ulang tanpa perubahan tidak menyentuh updated_at', async () => {
    const read = async () => (await pool.query("SELECT updated_at FROM events WHERE id = 'bmkg:20260925T134730Z'")).rows[0];
    const before = await read();
    await syncEarthquakes({
      fetchEvents: async () => ({ events: [quake({ magnitude: 4.9, props: { dirasakan: 'III Sumur' } })], errors: [] }),
    });
    assert.deepEqual(await read(), before);
  });

  test('gempa USGS tampil terpisah dari BMKG, dengan pasangan gempa yang sama di katalog lain', async () => {
    const { syncUsgsEarthquakes } = await import('../src/jobs/sync-earthquakes.js');
    const { runJob } = await import('../src/jobs/scheduler.js');
    const at = Date.now() - 3_600_000;
    const iso = (ms) => new Date(ms).toISOString();
    await syncEarthquakes({
      fetchEvents: async () => ({
        events: [quake({ id: 'bmkg:uji-ruteng', magnitude: 5.3, occurredAt: iso(at), lat: -8.14, lon: 120.29, props: { wilayah: '60 km TimurLaut LABUANBAJO' } })],
        errors: [],
      }),
    });
    const usgs = (overrides) => ({
      source: 'usgs', hazard: 'gempa', magnitude: 5.2, depthKm: 10, lat: -8.1449, lon: 120.2734,
      props: { wilayah: '55 km NNW of Ruteng, Indonesia', mag_type: 'mb', status: 'reviewed' },
      ...overrides,
    });
    const feeds = [];
    const fetchEvents = async ({ feed }) => {
      feeds.push(feed);
      return {
        events: [
          usgs({ id: 'usgs:uji-ruteng', occurredAt: iso(at - 2_000) }),
          // Dua menit lebih awal: gempa lain, bukan pasangan gempa BMKG.
          usgs({ id: 'usgs:uji-sebelum', magnitude: 4.6, occurredAt: iso(at - 120_000) }),
          // Dekat titik uji cek risiko; tidak boleh ikut dihitung di sana.
          usgs({ id: 'usgs:uji-dekat-titik', magnitude: 6.1, occurredAt: iso(at), lat: -7.05, lon: 107.05 }),
        ],
        errors: [],
      };
    };
    // Belum pernah sinkron: feed mingguan. Sesudahnya feed harian sampai jam berganti;
    // sinkronisasi pertama di jam berikutnya membaca feed mingguan lagi, supaya gempa
    // yang baru terbit atau direvisi USGS lebih dari sehari kemudian ikut masuk.
    await runJob({ source: 'usgs-gempa', run: () => syncUsgsEarthquakes({ fetchEvents }) });
    const { rows: [logged] } = await pool.query("SELECT max(started_at) AS at FROM sync_logs WHERE source = 'usgs-gempa' AND ok");
    const syncedAt = logged.at.getTime();
    await syncUsgsEarthquakes({ fetchEvents, now: syncedAt });
    await syncUsgsEarthquakes({ fetchEvents, now: syncedAt + 3_600_000 });
    assert.deepEqual(feeds, ['week', 'day', 'week']);

    const { body } = await getJson('/earthquakes?source=usgs');
    assert.equal(body.meta.source, 'usgs');
    assert.ok(body.meta.synced_at);
    assert.match(body.attribution, /USGS/);
    const usgsById = Object.fromEntries(body.features.map((f) => [f.properties.id, f.properties]));
    assert.deepEqual(Object.keys(usgsById).sort(), ['usgs:uji-dekat-titik', 'usgs:uji-ruteng', 'usgs:uji-sebelum']);
    const ruteng = usgsById['usgs:uji-ruteng'];
    assert.equal(ruteng.source, 'USGS');
    assert.equal(ruteng.mag_type, 'mb');
    assert.equal(ruteng.bmkg.id, 'bmkg:uji-ruteng');
    assert.equal(ruteng.bmkg.magnitude, 5.3);
    assert.equal(ruteng.bmkg.time_diff_s, 2);
    assert.ok(ruteng.bmkg.distance_km < 5, `jarak ${ruteng.bmkg.distance_km}`);
    assert.equal(usgsById['usgs:uji-sebelum'].bmkg, null);

    // Tampilan BMKG tetap hanya gempa BMKG; pasangannya dari USGS ikut dikirim.
    const { body: bmkg } = await getJson('/earthquakes');
    assert.ok(bmkg.features.every((f) => f.properties.source === 'BMKG'));
    const { distance_km: distanceKm, ...pair } = bmkg.features.find((f) => f.properties.id === 'bmkg:uji-ruteng').properties.usgs;
    assert.deepEqual(pair, { id: 'usgs:uji-ruteng', magnitude: 5.2, mag_type: 'mb', url: null, pager_alert: null, time_diff_s: -2 });
    assert.equal(distanceKm, ruteng.bmkg.distance_km);
  });

  test('detail PAGER dan ground failure USGS disimpan, dikirim API, dan diambil ulang hanya bila gempa direvisi', async () => {
    const { syncUsgsEarthquakes } = await import('../src/jobs/sync-earthquakes.js');
    const at = Date.now() - 2 * 3_600_000;
    const palu = (revision) => ({
      id: 'usgs:uji-palu', source: 'usgs', hazard: 'gempa', magnitude: 6.7, depthKm: 10,
      occurredAt: new Date(at).toISOString(), lat: -1.15, lon: 120.23,
      props: { wilayah: '40 km SE of Palu, Indonesia', alert: 'yellow' },
      code: 'uji-palu', revision, hasDetail: true,
    });
    const detail = {
      pager: { alert: 'yellow', max_mmi: 8, reviewed: false, onepager_url: 'https://contoh/onepager.pdf', fatality: 'yellow', economic: 'green' },
      ground_failure: {
        landslide: { alert: 'orange', area_km2: 18, population: 310, overlay_url: 'https://contoh/ls.png', bounds: [[-3.27, 118.02], [1.05, 122.35]] },
        liquefaction: { alert: 'orange', area_km2: 91, population: 39000, overlay_url: 'https://contoh/lq.png', bounds: [[-3.27, 118.02], [1.05, 122.35]] },
        focus: [[-1.52, 119.86], [-0.77, 120.6]],
        rupture_warning: true,
      },
    };
    const requested = [];
    const fetchDetail = async (code) => {
      requested.push(code);
      return detail;
    };
    let now = Date.now();
    const sync = (revision) =>
      syncUsgsEarthquakes({ fetchEvents: async () => ({ events: [palu(revision)], errors: [] }), fetchDetail, now });

    await sync(1000);
    const { body } = await getJson('/earthquakes?source=usgs');
    const props = body.features.find((f) => f.properties.id === 'usgs:uji-palu').properties;
    assert.deepEqual(props.pager, detail.pager);
    assert.deepEqual(props.ground_failure, detail.ground_failure);
    assert.ok(!('detail_revision' in props));

    // Tanpa revisi: tidak diambil lagi. Revisi dalam 10 menit: menunggu. Setelahnya: diambil.
    await sync(1000);
    await sync(2000);
    assert.deepEqual(requested, ['uji-palu']);
    now += 11 * 60_000;
    await sync(2000);
    assert.deepEqual(requested, ['uji-palu', 'uji-palu']);

    // Detail gagal: gempanya tetap tersimpan, kegagalan dicatat di pesan sinkronisasi.
    now += 11 * 60_000;
    const failed = await syncUsgsEarthquakes({
      fetchEvents: async () => ({ events: [palu(3000)], errors: [] }),
      fetchDetail: async () => {
        throw new Error('HTTP 503');
      },
      now,
    });
    assert.equal(failed.items, 1);
    assert.match(failed.message, /detail uji-palu: HTTP 503/);
  });

  test('gempa EMSC tampil terpisah, dengan lembaga penentu dan pasangannya di feed BMKG', async () => {
    const { syncEmscEarthquakes } = await import('../src/jobs/sync-earthquakes.js');
    const at = Date.now() - 30 * 60_000;
    const iso = (ms) => new Date(ms).toISOString();
    await syncEarthquakes({
      fetchEvents: async () => ({
        events: [quake({ id: 'bmkg:uji-flores', magnitude: 5.1, occurredAt: iso(at), lat: -8.27, lon: 120.63, props: { wilayah: 'Laut Flores' } })],
        errors: [],
      }),
    });
    const emsc = (id, magnitude, ms, props) => ({
      id, source: 'emsc', hazard: 'gempa', magnitude, depthKm: 10, occurredAt: iso(ms), lat: -8.3, lon: 120.6,
      props: { wilayah: 'FLORES REGION, INDONESIA', mag_type: 'm', ...props },
    });
    const feeds = [];
    await syncEmscEarthquakes({
      fetchEvents: async ({ feed }) => {
        feeds.push(feed);
        return {
          events: [
            emsc('emsc:uji-sama', 5.1, at + 1_000, { auth: 'BMKG' }),
            // Gempa kecil yang tidak ada di feed publik BMKG.
            emsc('emsc:uji-kecil', 2.4, at - 600_000, { auth: 'BMKG' }),
          ],
          errors: [],
        };
      },
    });
    assert.deepEqual(feeds, ['week']);

    const { body } = await getJson('/earthquakes?source=emsc');
    assert.equal(body.meta.source, 'emsc');
    assert.match(body.attribution, /EMSC/);
    const byId = Object.fromEntries(body.features.map((f) => [f.properties.id, f.properties]));
    assert.deepEqual(Object.keys(byId).sort(), ['emsc:uji-kecil', 'emsc:uji-sama']);
    assert.equal(byId['emsc:uji-sama'].auth, 'BMKG');
    assert.equal(byId['emsc:uji-sama'].bmkg.id, 'bmkg:uji-flores');
    assert.equal(byId['emsc:uji-kecil'].bmkg, null);
    // Tampilan BMKG tidak berubah: EMSC tidak ikut.
    const { body: bmkg } = await getJson('/earthquakes');
    assert.ok(bmkg.features.every((f) => f.properties.source === 'BMKG'));
    assert.equal((await getJson('/earthquakes?source=jma')).status, 400);
  });

  test('gempa GFZ tampil dengan mekanisme sumber; gempa BMKG pasangannya ikut menampilkannya', async () => {
    const { syncGfzEarthquakes } = await import('../src/jobs/sync-earthquakes.js');
    const at = Date.now() - 20 * 60_000;
    const iso = (ms) => new Date(ms).toISOString();
    await syncEarthquakes({
      fetchEvents: async () => ({
        events: [quake({ id: 'bmkg:uji-halmahera', magnitude: 5.4, occurredAt: iso(at), lat: -0.95, lon: 128.6, props: { wilayah: 'Halmahera' } })],
        errors: [],
      }),
    });
    const mechanism = {
      type: 'geser',
      label: 'Sesar geser',
      planes: [{ strike: 305, dip: 77, rake: 5 }, { strike: 214, dip: 85, rake: 167 }],
      plunges: { t: 12, p: 6, n: 76 },
      double_couple: 0.49,
      reviewed: true,
      updated_at: iso(at + 3_600_000),
    };
    const gfz = (id, overrides, props) => ({
      id, source: 'gfz', hazard: 'gempa', magnitude: 5.2, depthKm: 10, occurredAt: iso(at + 3_000), lat: -0.943, lon: 128.606,
      props: { wilayah: 'Halmahera, Indonesia', mag_type: 'Mw', status: 'automatic', published_at: iso(at + 240_000), ...props },
      ...overrides,
    });
    const feeds = [];
    const sync = (events) =>
      syncGfzEarthquakes({
        fetchEvents: async ({ feed }) => {
          feeds.push(feed);
          return { events, errors: [] };
        },
      });
    // Sinkronisasi pertama: lokasi otomatis, mekanisme belum ada.
    await sync([gfz('gfz:uji-halmahera'), gfz('gfz:uji-banda', { magnitude: 4.6, occurredAt: iso(at - 7_200_000), lat: -6.5, lon: 130.2 })]);
    assert.deepEqual(feeds, ['week']);
    let { body } = await getJson('/earthquakes?source=gfz');
    assert.equal(body.meta.source, 'gfz');
    assert.match(body.attribution, /GFZ.*CC BY 4\.0/);
    let byId = Object.fromEntries(body.features.map((f) => [f.properties.id, f.properties]));
    assert.deepEqual(Object.keys(byId).sort(), ['gfz:uji-banda', 'gfz:uji-halmahera']);
    assert.equal(byId['gfz:uji-halmahera'].mechanism, null);
    assert.equal(byId['gfz:uji-halmahera'].bmkg.id, 'bmkg:uji-halmahera');
    assert.equal(byId['gfz:uji-banda'].bmkg, null);

    // Mekanisme dan tinjauan seismolog menyusul: digabung ke baris yang sama.
    await sync([gfz('gfz:uji-halmahera', {}, { status: 'manual', mechanism })]);
    ({ body } = await getJson('/earthquakes?source=gfz'));
    byId = Object.fromEntries(body.features.map((f) => [f.properties.id, f.properties]));
    assert.equal(byId['gfz:uji-halmahera'].status, 'manual');
    assert.equal(byId['gfz:uji-halmahera'].mag_type, 'Mw');
    assert.equal(byId['gfz:uji-halmahera'].published_at, iso(at + 240_000));
    assert.deepEqual(byId['gfz:uji-halmahera'].mechanism, mechanism);

    // Gempa BMKG yang sama memuat Mw dan mekanisme GFZ; pasangan USGS-nya tidak terpengaruh.
    const { body: bmkg } = await getJson('/earthquakes');
    assert.ok(bmkg.features.every((f) => f.properties.source === 'BMKG'));
    const halmahera = bmkg.features.find((f) => f.properties.id === 'bmkg:uji-halmahera').properties;
    assert.equal(halmahera.usgs, null);
    assert.equal(halmahera.gfz.id, 'gfz:uji-halmahera');
    assert.equal(halmahera.gfz.magnitude, 5.2);
    assert.equal(halmahera.gfz.mag_type, 'Mw');
    assert.equal(halmahera.gfz.time_diff_s, 3);
    assert.equal(halmahera.gfz.mechanism.label, 'Sesar geser');
    assert.equal(bmkg.features.find((f) => f.properties.id === 'bmkg:uji-flores').properties.gfz, null);
    // Katalog lain tidak dipasangkan dengan GFZ.
    const { body: usgs } = await getJson('/earthquakes?source=usgs');
    assert.ok(usgs.features.every((f) => !('gfz' in f.properties)));
  });

  test('peringatan GDACS dikirim sebagai GeoJSON [lon, lat]', async () => {
    const { status, body } = await getJson('/gdacs');
    assert.equal(status, 200);
    assert.match(body.attribution, /GDACS/);
    assert.equal(body.meta.alert_days, 365);
    assert.deepEqual(body.features[0].geometry.coordinates, [106.8, -6.2]);
    assert.equal(body.features[0].properties.level, 'orange');
    assert.ok(!('lon' in body.features[0].properties));
  });

  test('debit sungai GloFAS: level dari ambang sel, cache per ±1 km, koordinat di luar kawasan ditolak', async () => {
    const { status, body } = await getJson('/river?lat=-6.25&lon=106.83');
    assert.equal(status, 200);
    assert.equal(body.thresholds.rp2, 21);
    assert.deepEqual([body.thresholds.from_year, body.thresholds.to_year], [1991, 2010]);
    assert.deepEqual(body.days.map((d) => d.level), [0, 1]);
    assert.equal(body.level, 1);
    assert.equal(body.level_max, 3);
    assert.deepEqual(body.peak, { date: '2026-10-20', median_m3s: 30, level: 1 });
    await getJson('/river?lat=-6.251&lon=106.832');
    assert.equal(calls.river, 1);
    assert.equal((await getJson('/river?lat=50&lon=10')).status, 400);
  });

  test('ambang GloFAS disimpan per sel, jadi server yang baru dimulai tidak meminta riwayat lagi', async () => {
    const { rows } = await pool.query('SELECT lat, lon, years, from_year, to_year, rp2 FROM glofas_thresholds');
    assert.deepEqual(rows, [{ lat: -6.225, lon: 106.825, years: 20, from_year: 1991, to_year: 2010, rp2: 21 }]);

    const express = (await import('express')).default;
    const { createRiverRouter } = await import('../src/routes/river.js');
    const history = async () => {
      throw new Error('riwayat tidak boleh diminta lagi');
    };
    const fresh = express().use('/api', createRiverRouter({ forecast: services.river.forecast, history })).listen(0);
    try {
      const res = await fetch(`http://localhost:${fresh.address().port}/api/river?lat=-6.25&lon=106.83`);
      assert.equal((await res.json()).thresholds.rp2, 21);
    } finally {
      fresh.close();
    }
  });

  test('perubahan level gunung api mengisi level_changed_at', async () => {
    const merapi = (level) => [{ kode: 'MER', nama: 'Merapi', kabupaten: 'Sleman', provinsi: 'DIY', elevasiM: 2968, level, lat: -7.542, lon: 110.442 }];
    await syncVolcanoes({ fetchVolcanoes: async () => merapi(2) });
    let { body } = await getJson('/volcanoes');
    assert.equal(body.features[0].properties.level_changed_at, null);

    await syncVolcanoes({ fetchVolcanoes: async () => merapi(3) });
    ({ body } = await getJson('/volcanoes'));
    assert.equal(body.features[0].properties.level, 3);
    assert.equal(body.features[0].properties.level_label, 'Siaga');
    assert.ok(body.features[0].properties.level_changed_at);
  });

  test('status erupsi dan VONA disimpan dan dikirim API', async () => {
    const semeru = (erupsi) => [
      { kode: 'SMR', nama: 'Semeru', kabupaten: 'Lumajang', provinsi: 'Jawa Timur', elevasiM: 3676, level: 3, erupsi, vona: erupsi, lat: -8.108, lon: 112.92 },
    ];
    await syncVolcanoes({ fetchVolcanoes: async () => semeru(true) });
    let { body } = await getJson('/volcanoes');
    let props = body.features.find((f) => f.properties.kode === 'SMR').properties;
    assert.equal(props.erupsi, true);
    assert.equal(props.vona, true);

    await syncVolcanoes({ fetchVolcanoes: async () => semeru(false) });
    ({ body } = await getJson('/volcanoes'));
    props = body.features.find((f) => f.properties.kode === 'SMR').properties;
    assert.equal(props.erupsi, false);
    assert.equal(props.vona, false);
  });

  test('parameter tidak valid dan endpoint tak dikenal dijawab dengan jelas', async () => {
    assert.equal((await getJson('/wilayah?tingkat=desa')).status, 400);
    assert.equal((await getJson('/earthquakes?source=jma')).status, 400);
    assert.equal((await getJson('/tidak-ada')).status, 404);
  });

  describe('cek risiko dan pencarian', () => {
    // Wilayah, sesar, dan gunung api buatan dengan jarak yang bisa dihitung:
    // titik uji (-7.0, 107.0) berjarak 0,2° lintang (±22,1 km) dari sesar
    // dan 0,3° lintang (±33,2 km) dari gunung api.
    before(async () => {
      const square = (w, s, e, n) =>
        `ST_Multi(ST_MakeEnvelope(${w}, ${s}, ${e}, ${n}, 4326))`;
      await pool.query(`
        INSERT INTO wilayah (kode, nama, tingkat, induk_kode, titik, geom) VALUES
          ('99', 'Provinsi Uji', 'provinsi', NULL, ST_SetSRID(ST_MakePoint(107, -7), 4326), ${square(106, -8, 108, -6)}),
          ('99.01', 'Kabupaten Uji', 'kabupaten', '99', ST_SetSRID(ST_MakePoint(107, -7), 4326), ${square(106.5, -7.5, 107.5, -6.5)});
        INSERT INTO faults (id, nama, segmen, region, tipe, mmax, slip_rate_mm_per_year, panjang_km, geom) VALUES
          (1, 'Uji Fault', 'Uji', 'Java', 'SS-LL90', 6.6, 3.45, 22,
           ST_Multi(ST_SetSRID(ST_MakeLine(ST_MakePoint(106.9, -6.8), ST_MakePoint(107.1, -6.8)), 4326)));`);
      await syncVolcanoes({
        fetchVolcanoes: async () => [
          { kode: 'UJI', nama: 'Uji', kabupaten: null, provinsi: null, elevasiM: 2000, level: 2, lat: -7.3, lon: 107 },
        ],
      });
      await syncEarthquakes({
        fetchEvents: async () => ({
          events: [{ ...quake({ id: 'bmkg:20260926T000000Z', magnitude: 5.2 }), lat: -7.05, lon: 107.05 }],
          errors: [],
        }),
      });
      // Dua kejadian longsor buatan: ±1,1 km dan ±11 km dari titik uji.
      const { seedLandslides } = await import('../scripts/seed-landslides.js');
      await seedLandslides(new URL('./fixtures/landslides-uji.geojson', import.meta.url));
    });

    test('profil risiko menggabungkan InaRISK, cuaca, dan analisis kedekatan', async () => {
      const { status, body } = await getJson('/risk?lat=-7&lon=107');
      assert.equal(status, 200);
      assert.deepEqual(body.location.wilayah, { kode: '99.01', nama: 'Kabupaten Uji', provinsi: 'Provinsi Uji' });
      assert.equal(body.location.status, 'indonesia');
      assert.equal(body.location.wilayah_terdekat, null);
      assert.equal(body.location.elevation_m, 120);

      const hazards = Object.fromEntries(body.hazards.map((h) => [h.id, h]));
      assert.equal(hazards.gempa.class.id, 'tinggi');
      assert.equal(hazards.longsor.class, null);
      assert.equal(hazards.gunungapi.error, 'timeout');

      // 26 Sep: 60 mm sesudah 15 + 5 mm = pemicu tingkat 2; indeks bahaya banjir 0,7 (tinggi) = Siaga.
      const banjir = body.indications.find((i) => i.hazard === 'banjir');
      assert.equal(banjir.label, 'Siaga');
      assert.match(banjir.reason, /^pemicu tertinggi: hujan 60 mm pada hari itu dan 20 mm dalam dua hari sebelumnya \(pemicu hujan tingkat 2 dari 3\)/);

      assert.ok(Math.abs(body.nearest_fault.distance_km - 22.1) < 0.3, `jarak sesar ${body.nearest_fault.distance_km}`);
      assert.deepEqual(body.nearest_fault.closest_point, [107, -6.8]);
      assert.ok(Math.abs(body.nearest_volcanoes[0].distance_km - 33.2) < 0.3);
      assert.equal(body.nearest_volcanoes[0].level_label, 'Waspada');
      // Gempa uji pertama (Selat Sunda, ±196 km) berada di luar radius 100 km, dan
      // gempa USGS M6,1 di dekat titik ini tidak dihitung (hanya BMKG).
      assert.equal(body.recent_quakes.count, 1);
      assert.equal(body.recent_quakes.strongest.magnitude, 5.2);
      assert.ok(body.recommendations.some((t) => t.startsWith('Indikasi siaga banjir')));
    });

    test('bagian tanah longsor: produk resmi, lereng, riwayat, dan sumber yang gagal', async () => {
      const { body } = await getJson('/risk?lat=-7&lon=107');
      const { landslide } = body;
      assert.equal(landslide.potential.potensi, 'Tinggi');
      assert.equal(landslide.rain_warning.level, 2);
      assert.equal(landslide.rain_warning.label, 'Siaga');
      assert.equal(landslide.antecedent_rain.total_mm, 40);
      assert.equal(landslide.slope.class.id, 'curam');
      assert.deepEqual(landslide.ensemble, { error: 'Open-Meteo 429' });
      assert.equal(landslide.history.count, 1);
      assert.equal(landslide.history.nearest.tanggal, '2021-02-10');
      assert.equal(landslide.history.nearest.presisi_tanggal, 'hari');
      assert.ok(Math.abs(landslide.history.nearest.distance_km - 1.1) < 0.1);
      assert.ok(body.recommendations.some((t) => t.includes('level siaga untuk Kabupaten Uji')));
    });

    test('CEWS yang ditolak BMKG masuk profil sebagai tidak tersedia; bagian lain tetap terisi', async () => {
      const { createRiskLoader } = await import('../src/routes/risk.js');
      const { HttpError } = await import('../src/lib/http.js');
      const load = createRiskLoader({
        ...services.risk,
        rainWarnings: async () => {
          throw new HttpError('https://cews.bmkg.go.id/areacoverage.php?req=getareacoverage', 403);
        },
      });
      const { landslide } = await load(-7, 107);
      assert.deepEqual(landslide.rain_warning, {
        error: 'BMKG menolak akses otomatis (HTTP 403) dan arsip perekam belum memuat dasarian ini',
        reason: 'sumber_menolak',
      });
      assert.equal(landslide.potential.potensi, 'Tinggi');
      assert.equal(landslide.history.count, 1);
    });

    test('layer peringatan hujan hanya berisi kab/kota Waspada ke atas', async () => {
      const { status, body } = await getJson('/rain-warnings');
      assert.equal(status, 200);
      assert.equal(body.dasarian.num, 3);
      assert.equal(body.features.length, 1);
      assert.deepEqual(body.features[0].properties, { kode: '99.01', nama: 'Kabupaten Uji', level: 2, level_label: 'Siaga' });
      assert.match(body.features[0].geometry.type, /Polygon$/);
    });

    test('ringkasan peringatan hujan tanpa geometri, dengan provinsi dan batas untuk zoom', async () => {
      const { status, body } = await getJson('/rain-warnings/summary');
      assert.equal(status, 200);
      assert.deepEqual(body.regions, [
        { kode: '99.01', nama: 'Kabupaten Uji', provinsi: 'Provinsi Uji', level: 2, level_label: 'Siaga', bounds: [[-7.5, 106.5], [-6.5, 107.5]] },
      ]);
      assert.equal(body.dasarian.end, '2026-09-30');
    });

    test('waktu hujan satelit terbaru diteruskan dari layanan GIBS', async () => {
      const { status, body } = await getJson('/rain-now');
      assert.equal(status, 200);
      assert.equal(body.time, '2026-09-27T11:30:00Z');
    });

    test('waktu citra awan Himawari-9 terbaru diteruskan dari layanan GIBS', async () => {
      const { status, body } = await getJson('/clouds-now');
      assert.equal(status, 200);
      assert.equal(body.layer, 'Himawari_AHI_Band13_Clean_Infrared');
      assert.equal(body.time, '2026-10-18T16:30:00Z');
    });

    test('riwayat longsor tampil sebagai GeoJSON [lon, lat]', async () => {
      const { status, body } = await getJson('/landslides');
      assert.equal(status, 200);
      assert.equal(body.features.length, 2);
      assert.deepEqual(body.features[0].geometry.coordinates, [107.01, -7]);
      assert.equal(body.features[0].properties.tipe, 'Longsoran');
      assert.equal(body.features[0].properties.jam_diketahui, false);
      assert.equal(body.features[1].properties.jam_diketahui, true);
      assert.equal(new Date(body.features[1].properties.occurred_at).toISOString(), '2023-02-23T16:00:00.000Z');
      assert.match(body.attribution, /PVMBG/);
    });

    test('titik yang sama (dibulatkan 3 desimal) dilayani dari cache', async () => {
      const before = calls.identify;
      await getJson('/risk?lat=-7.0001&lon=107.0002');
      assert.equal(calls.identify, before);
    });

    // Pesan CAP untuk satu titik di Kabupaten Uji. Bersihkan juga riwayatnya
    // supaya pengujian notifikasi di bawah dimulai dengan keadaan yang sama.
    async function capAtRiskPoint(t) {
      const { syncCapAlerts } = await import('../src/jobs/sync-cap.js');
      const ids = [];
      t.after(async () => {
        await pool.query("DELETE FROM notifications WHERE kind = 'cuaca' AND ref = ANY($1)", [ids]);
        await pool.query('DELETE FROM cap_alerts WHERE identifier = ANY($1)', [ids]);
        await pool.query('DELETE FROM cap_revisions WHERE identifier = ANY($1)', [ids]);
      });
      const send = async (...messages) => {
        const feed = messages.map(({ identifier }) => ({ identifier, url: `https://contoh.invalid/${identifier}.xml` }));
        ids.push(...messages.map((m) => m.identifier));
        const result = await syncCapAlerts({
          fetchFeed: async () => feed,
          fetchAlert: async (url) => ({
            status: 'Actual', msg_type: 'Alert', severity: 'Moderate', event: 'Hujan Uji', references: [],
            sent: new Date(Date.now() - 60_000), expires: new Date(Date.now() + 60_000),
            polygons: [[[106.9, -7.1], [107.1, -7.1], [107.1, -6.9], [106.9, -6.9], [106.9, -7.1]]],
            ...messages[feed.findIndex((item) => item.url === url)],
          }),
        });
        assert.equal(result.message, null);
        return result.saved;
      };
      const check = async (...expected) => {
        const { status, body } = await getJson('/risk?lat=-7&lon=107');
        assert.equal(status, 200);
        assert.deepEqual(body.cap_alerts.map((a) => a.identifier).sort(), expected);
        assert.equal(body.recommendations.filter((tip) => tip.startsWith('BMKG: peringatan dini hujan uji')).length, expected.length);
      };
      const notified = async () => (await pool.query("SELECT ref FROM notifications WHERE kind = 'cuaca' AND ref = ANY($1) ORDER BY ref", [ids])).rows.map((r) => r.ref);
      return { send, check, notified };
    }

    test('profil tersimpan tetap mengikuti CAP baru dan kedaluwarsa, pesan latihan tidak terbit atau membatalkan', async (t) => {
      const { send, check, notified } = await capAtRiskPoint(t);
      await check();
      const before = calls.identify;
      await send({ identifier: 'risk-actual' });
      await check('risk-actual');
      assert.deepEqual(await send(
        { identifier: 'risk-test', status: 'Test' },
        { identifier: 'risk-draft', status: null },
        { identifier: 'risk-exercise', status: 'Exercise', msg_type: 'Cancel', references: ['risk-actual'] },
      ), []);
      await check('risk-actual');
      assert.deepEqual(await notified(), ['risk-actual']);
      await pool.query("UPDATE cap_alerts SET expires = now() - interval '1 second' WHERE identifier = 'risk-actual'");
      await check();
      assert.equal(calls.identify, before);
    });

    test('Update mendahului Alert, Cancel tanpa area mematikan penggantinya dan mencegah pesan terlambat terbit', async (t) => {
      const { send, check, notified } = await capAtRiskPoint(t);
      await send(
        { identifier: 'risk-update', msg_type: 'Update', references: ['risk-old'] },
        { identifier: 'risk-old' },
      );
      await check('risk-update');
      const cancel = { identifier: 'risk-cancel', msg_type: 'Cancel', references: ['risk-update', 'risk-late'], polygons: [], expires: null };
      await send(cancel);
      await check();
      assert.deepEqual(await send(cancel, { identifier: 'risk-late' }), ['risk-late']);
      await check();
      assert.deepEqual(await notified(), ['risk-update']);
    });

    test('Update yang hanya membawa rujukan menghentikan CAP lama tanpa notifikasi pengganti', async (t) => {
      const { send, check, notified } = await capAtRiskPoint(t);
      await send(
        { identifier: 'risk-original' },
        { identifier: 'risk-partial', msg_type: 'Update', references: ['risk-original'], polygons: [], expires: null },
      );
      await check();
      assert.deepEqual(await notified(), []);
    });

    test('titik di luar wilayah administrasi tetap dilayani, dengan kab/kota terdekat dan statusnya', async () => {
      // Elevasi palsu 120 m: daratan ±222 km dari Kabupaten Uji = di luar Indonesia.
      const { status, body } = await getJson('/risk?lat=-9.5&lon=107');
      assert.equal(status, 200);
      assert.equal(body.location.wilayah, null);
      assert.equal(body.location.status, 'luar_indonesia');
      assert.equal(body.location.wilayah_terdekat.kode, '99.01');
      assert.ok(Math.abs(body.location.wilayah_terdekat.distance_km - 221.3) < 1, `jarak ${body.location.wilayah_terdekat.distance_km}`);
      assert.deepEqual(body.indications, []);
      assert.equal(body.landslide.rain_warning.level, null);
      assert.match(body.recommendations[0], /di luar wilayah Indonesia/);
    });

    test('titik di pesisir (≤ 1 km dari batas) memakai kab/kota terdekat', async () => {
      // 0,005° (±550 m) di luar sisi timur Kabupaten Uji.
      const { body } = await getJson('/risk?lat=-7&lon=107.505');
      assert.equal(body.location.status, 'pesisir');
      assert.deepEqual(body.location.wilayah, { kode: '99.01', nama: 'Kabupaten Uji', provinsi: 'Provinsi Uji' });
      assert.equal(body.landslide.rain_warning.level, 2);
    });

    test('pencarian mendahulukan nama wilayah lalu hasil OpenStreetMap', async () => {
      const { status, body } = await getJson('/geocode?q=uji');
      assert.equal(status, 200);
      assert.deepEqual(body.results.map((r) => r.source), ['wilayah', 'wilayah', 'osm']);
      // Nama dengan kata kunci lebih awal diurutkan lebih dulu.
      assert.deepEqual(body.results.slice(0, 2).map((r) => r.name), ['Provinsi Uji', 'Kabupaten Uji']);
      assert.deepEqual(body.results[1].bounds, [[-7.5, 106.5], [-6.5, 107.5]]);
    });

    test('hasil OSM yang namanya sama dengan wilayah tidak ditampilkan dua kali', async () => {
      placesOverride = [
        { source: 'osm', name: 'Kabupaten Uji', label: 'Kabupaten Uji, Indonesia', type: 'county', lat: -7, lon: 107, bounds: [[-7.5, 106.5], [-6.5, 107.5]] },
      ];
      try {
        const { body } = await getJson('/geocode?q=kabupaten uji');
        assert.deepEqual(body.results.map((r) => r.source), ['wilayah']);
      } finally {
        placesOverride = null;
      }
    });

    test('karakter wildcard SQL diperlakukan sebagai teks biasa', async () => {
      const { status, body } = await getJson(`/geocode?q=${encodeURIComponent('%_')}`);
      assert.equal(status, 200);
      assert.ok(body.results.every((r) => r.source === 'osm'));
    });

    test('Nominatim gagal: hasil wilayah tetap ada dengan peringatan', async () => {
      placesShouldFail = true;
      const { body } = await getJson('/geocode?q=kabupaten');
      placesShouldFail = false;
      assert.deepEqual(body.results.map((r) => r.name), ['Kabupaten Uji']);
      assert.match(body.warning, /tidak tersedia/);
    });

    test('kata kunci terlalu pendek ditolak', async () => {
      assert.equal((await getJson('/geocode?q=a')).status, 400);
    });
  });

  describe('indikasi SIGAP 3 hari per kab/kota', () => {
    let bahaya;
    let runIndikasi;

    // Kabupaten Raster (0,5° × 0,5°) punya raster longsor dan banjir buatan;
    // Kota Kering tidak punya zona bahaya. Kabupaten Uji (dari blok sebelumnya)
    // dipakai sebagai kab/kota yang hujannya gagal dimuat.
    before(async () => {
      bahaya = await import('../scripts/seed-bahaya.js');
      ({ runIndikasi } = await import('../src/jobs/indikasi.js'));
      const square = (w, s, e, n) => `ST_Multi(ST_MakeEnvelope(${w}, ${s}, ${e}, ${n}, 4326))`;
      await pool.query(`
        INSERT INTO wilayah (kode, nama, tingkat, induk_kode, titik, geom) VALUES
          ('98', 'Provinsi Dua', 'provinsi', NULL, ST_SetSRID(ST_MakePoint(110.5, -7.5), 4326), ${square(109.5, -8.5, 111.5, -6.5)}),
          ('98.01', 'Kabupaten Raster', 'kabupaten', '98', ST_SetSRID(ST_MakePoint(110.25, -7.25), 4326), ${square(110, -7.5, 110.5, -7)}),
          ('98.02', 'Kota Kering', 'kota', '98', ST_SetSRID(ST_MakePoint(111.2, -7.9), 4326), ${square(111, -8, 111.4, -7.8)});`);

      // Raster longsor 100 × 100 piksel 0,005° (kiri atas 110,0; −7,0):
      // tinggi 10 × 10 di sel −29:440, sedang 20 × 5 di sel −30:441, rendah 5 × 10
      // di sel −29:441, dan 2 piksel rendah di sel −30:440 (terlalu kecil).
      await pool.query(`
        INSERT INTO bahaya_raster (hazard, rast)
        SELECT 'longsor', ST_SetValues(ST_SetValues(ST_SetValues(ST_SetValues(
          ST_AddBand(ST_MakeEmptyRaster(100, 100, 110, -7, 0.005, -0.005, 0, 0, 4326), '8BUI'::text, 0, 0),
          1, 1, 1, 10, 10, 3), 1, 61, 61, 20, 5, 2), 1, 71, 11, 5, 10, 1), 1, 11, 81, 2, 1, 1)`);
    });

    const rain = (forecast) => ({
      pastDays: ['2026-09-26', '2026-09-27', '2026-09-28'].map((date) => ({ date, precipitationMm: 0 })),
      days: ['2026-09-29', '2026-09-30', '2026-10-01'].map((date, i) => ({ date, precipitationMm: forecast[i] })),
    });

    test('GeoTIFF dimuat sebagai petak; petak yang seluruhnya NoData dibuang', async () => {
      const tiff = await withTransaction(async (client) => {
        await client.query("SET LOCAL postgis.gdal_enabled_drivers = 'GTiff'");
        const { rows } = await client.query(`
          SELECT ST_AsGDALRaster(ST_SetValues(
            ST_AddBand(ST_MakeEmptyRaster(600, 300, 110, -7, 0.005, -0.005, 0, 0, 4326), '8BUI'::text, 0, 0),
            1, 1, 1, 10, 10, 2), 'GTiff') AS tiff`);
        return rows[0].tiff;
      });
      bahaya.assertGeoTiff(tiff);
      await bahaya.loadRaster('banjir', tiff);
      // 600 × 300 piksel = 6 petak 256 × 256; hanya petak kiri atas yang berisi data.
      const { rows } = await pool.query("SELECT count(*)::int AS n FROM bahaya_raster WHERE hazard = 'banjir'");
      assert.equal(rows[0].n, 1);
    });

    test('statistik zona dan kandidat titik pantau dari raster kelas', async () => {
      const { stats, cells } = await bahaya.zoneSummary('98.01', 'longsor', { lat: -7.25 });
      // Satu piksel 0,005° di lintang 7,25° ≈ 0,3073 km².
      assert.deepEqual(stats, { kode: '98.01', hazard: 'longsor', rendah_km2: 16, sedang_km2: 30.7, tinggi_km2: 30.7 });
      assert.deepEqual(
        cells.map((c) => [c.urutan, c.kelas, c.piksel, c.candidates.length]),
        [[1, 3, 100, 16], [2, 2, 100, 16], [3, 1, 50, 16]],
      );
      // Kandidat dibulatkan 3 desimal (koordinat cek risiko) dan tetap di dalam blok kelasnya.
      for (const { lon, lat } of cells[0].candidates) {
        assert.equal(lon, Math.round(lon * 1000) / 1000);
        assert.ok(lon >= 110 && lon <= 110.05 && lat <= -7 && lat >= -7.05, `${lon},${lat} di dalam blok kelas tinggi`);
      }
    });

    test('kelas titik pantau diambil dari nilai asli 100 m di kandidatnya', () => {
      const cell = { kelas: 3, candidates: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] };
      const pick = (classes) => bahaya.pickPoint(cell, (c) => classes[c.id]);
      assert.deepEqual(pick({ a: 3, b: 3, c: 3 }), { id: 'a', kelas: 3 });
      assert.deepEqual(pick({ a: 0, b: 3, c: 3 }), { id: 'b', kelas: 3 });
      assert.deepEqual(pick({ a: 1, b: 2, c: 0 }), { id: 'b', kelas: 2 });
      assert.equal(pick({ a: 0, b: 0, c: 0 }), null);
      // Kandidat yang dibulatkan ke luar kab/kotanya dilewati.
      assert.deepEqual(bahaya.pickPoint(cell, () => 3, (c) => c.id !== 'a'), { id: 'b', kelas: 3 });
      assert.equal(bahaya.parseSample(''), null);
      assert.equal(bahaya.parseSample('NoData'), null);
      assert.equal(bahaya.parseSample('0.777777791'), 0.777777791);
    });

    test('run indikasi disimpan dan disajikan per kab/kota', async () => {
      assert.equal((await getJson('/outlook')).status, 404);

      // Nilai asli palsu: blok longsor tinggi dan sedang memang berzona, blok
      // rendah ternyata di luar zona (dibuang); kandidat banjir pertama di luar
      // zona, kandidat berikutnya sedang.
      const inBlock = (p, [w, e, n, s]) => p.lon >= w && p.lon <= e && p.lat <= n && p.lat >= s;
      const banjir = (await bahaya.zoneSummary('98.01', 'banjir', { lat: -7.25 })).cells[0];
      const sample = async (hazard, points) =>
        points.map((p) => {
          if (hazard === 'banjir') return p.lon === banjir.candidates[0].lon && p.lat === banjir.candidates[0].lat ? null : 0.5;
          if (inBlock(p, [110, 110.05, -7, -7.05])) return 0.8;
          if (inBlock(p, [110.3, 110.4, -7.3, -7.325])) return 0.5;
          return null;
        });
      const { stats, points } = await bahaya.computeZones({ sample });
      await bahaya.saveZones(stats, points);
      const { rows: saved } = await pool.query(
        'SELECT hazard, kelas, ST_X(geom) AS lon, ST_Y(geom) AS lat FROM titik_pantau WHERE hazard <> $1 ORDER BY hazard, urutan',
        ['acuan'],
      );
      assert.deepEqual(saved.map((r) => [r.hazard, r.kelas]), [['banjir', 2], ['longsor', 3], ['longsor', 2]]);
      assert.deepEqual([saved[0].lon, saved[0].lat], [banjir.candidates[1].lon, banjir.candidates[1].lat]);

      // Hujan sangat lebat di blok zona longsor tinggi dan banjir sedang, hujan
      // lebat di titik acuan Kota Kering, dan hujan Kabupaten Uji gagal dimuat.
      const result = await runIndikasi({
        fetchRain: async (locations) => ({
          rain: new Map(
            locations
              .filter((l) => l.key !== '-7.000,107.000')
              .map((l) => [l.key, rain(inBlock(l, [110, 110.05, -7, -7.05]) ? [30, 120, 10] : l.key === '-7.900,111.200' ? [60, 0, 0] : [5, 5, 5])]),
          ),
          failed: 1,
          error: 'HTTP 502',
        }),
      });
      assert.equal(result.items, 3);
      assert.match(result.message, /^1 dari 6 titik hujan gagal dimuat: HTTP 502$/);

      const { status, body } = await getJson('/outlook');
      assert.equal(status, 200);
      assert.equal(body.run.rules_version, 'v1.1');
      assert.equal(body.run.forecast_from, '2026-09-29');
      assert.equal(body.run.forecast_to, '2026-10-01');
      assert.deepEqual(body.window, { from: '2026-09-29', to: '2026-10-01', expired: false });
      assert.equal(body.run.locations, 6);
      assert.equal(body.run.locations_failed, 1);
      assert.deepEqual(body.counts.tertinggi, { normal: 0, waspada: 1, siaga: 0, awas: 1, tanpa_data: 1 });
      assert.deepEqual(body.counts.banjir, { normal: 1, waspada: 0, siaga: 1, awas: 0, tanpa_data: 1 });

      const region = (kode) => body.regions.find((r) => r.kode === kode);
      const raster = region('98.01');
      assert.equal(raster.provinsi, 'Provinsi Dua');
      assert.deepEqual(raster.bounds, [[-7.5, 110], [-7, 110.5]]);
      // 30 Sep di blok zona longsor tinggi: 120 mm sesudah 30 mm = pemicu tingkat 3 = Awas.
      assert.equal(raster.label, 'Awas');
      assert.equal(raster.hazards.longsor.level, 3);
      assert.equal(raster.hazards.longsor.peak_date, '2026-09-30');
      assert.equal(
        raster.hazards.longsor.reason,
        'hujan 120 mm pada hari itu dan 30 mm dalam dua hari sebelumnya (pemicu hujan tingkat 3 dari 3); zona bahaya tinggi (InaRISK)',
      );
      assert.ok(raster.hazards.longsor.lon < 110.05 && raster.hazards.longsor.lat > -7.05);
      // Titik banjirnya di blok yang sama, zona sedang: pemicu tingkat 3 = Siaga.
      assert.equal(raster.hazards.banjir.level, 2);
      assert.equal(raster.hazards.banjir.peak_date, '2026-09-30');
      assert.equal(
        raster.hazards.banjir.reason,
        'hujan 120 mm pada hari itu dan 30 mm dalam dua hari sebelumnya (pemicu hujan tingkat 3 dari 3); zona bahaya sedang (InaRISK)',
      );
      assert.equal(raster.hazards.hujan.level, 2);

      const kering = region('98.02');
      assert.deepEqual([kering.hazards.hujan.level, kering.hazards.banjir.level, kering.hazards.longsor.level], [1, 0, 0]);
      assert.match(kering.hazards.banjir.reason, /tidak ada zona bahaya banjir/);
      assert.equal(kering.hazards.banjir.lat, null);

      const gagal = region('99.01');
      assert.equal(gagal.level, null);
      assert.match(gagal.hazards.hujan.reason, /gagal dimuat/);
    });

    test('jendela peta mulai hari ini: hari yang sudah lewat tidak ikut, run yang terlalu lama kedaluwarsa', async () => {
      const { rows } = await pool.query('SELECT count(*)::int AS n FROM indikasi_hari');
      assert.equal(rows[0].n, 3 * 3 * 3, '3 kab/kota × 3 bahaya × 3 hari');

      outlookToday = '2026-09-30';
      let { body } = await getJson('/outlook');
      assert.deepEqual(body.window, { from: '2026-09-30', to: '2026-10-01', expired: false });
      let raster = body.regions.find((r) => r.kode === '98.01');
      assert.equal(raster.hazards.longsor.level, 3, 'puncak 30 Sep masih di dalam jendela');
      assert.equal(raster.hazards.longsor.peak_date, '2026-09-30');
      assert.match(raster.hazards.longsor.reason, /^hujan 120 mm pada hari itu/);

      // 1 Okt: hujan 120 mm tanggal 30 Sep sudah lewat, jadi hujan lebat Normal; banjir
      // dan longsor tetap Waspada karena pemicunya ikut menghitung hujan dua hari
      // sebelumnya (10 mm sesudah 150 mm = tingkat 1). Kota Kering (hujan lebat 29 Sep) kembali Normal.
      outlookToday = '2026-10-01';
      ({ body } = await getJson('/outlook'));
      raster = body.regions.find((r) => r.kode === '98.01');
      assert.deepEqual([raster.hazards.hujan.level, raster.hazards.banjir.level, raster.hazards.banjir.peak_date], [0, 1, '2026-10-01']);
      assert.deepEqual([raster.hazards.longsor.level, raster.hazards.longsor.peak_date], [1, '2026-10-01']);
      assert.match(raster.hazards.longsor.reason, /^hujan 10 mm pada hari itu dan 150 mm dalam dua hari sebelumnya \(pemicu hujan tingkat 1 dari 3\)/);
      assert.deepEqual(body.counts.tertinggi, { normal: 1, waspada: 1, siaga: 0, awas: 0, tanpa_data: 1 });

      outlookToday = '2026-10-05';
      ({ body } = await getJson('/outlook'));
      assert.deepEqual(body.window, { from: null, to: null, expired: true });
      assert.ok(body.regions.every((r) => r.level === null && /sudah lewat/.test(r.hazards.hujan.reason)));
      outlookToday = '2026-09-29';
    });

    test('run baru langsung menggantikan hasil sebelumnya', async () => {
      const previous = (await getJson('/outlook')).body.run.id;
      await runIndikasi({ fetchRain: async (locations) => ({ rain: new Map(locations.map((l) => [l.key, rain([0, 0, 0])])), failed: 0, error: null }) });
      const { body } = await getJson('/outlook');
      assert.ok(body.run.id > previous);
      assert.deepEqual(body.counts.tertinggi, { normal: 3, waspada: 0, siaga: 0, awas: 0, tanpa_data: 0 });
    });

    test('penjadwal melewati run bila run sukses terakhir masih segar', async () => {
      const { isFresh } = await import('../src/jobs/scheduler.js');
      const { recordSync } = await import('../src/sync-logs.js');
      const job = { source: 'indikasi-sigap', intervalMs: 6 * 60 * 60_000, skipIfFresh: true };
      const log = (ok) => recordSync({ source: job.source, ok, items: ok ? 3 : null, message: null, startedAt: new Date(), durationMs: 1 });
      assert.equal(await isFresh(job), false);
      await log(false);
      assert.equal(await isFresh(job), false, 'run gagal tidak dihitung');
      await log(true);
      assert.equal(await isFresh(job), true);
      assert.equal(await isFresh({ ...job, skipIfFresh: false }), false);
    });
  });

  describe('peringatan cuaca BMKG, notifikasi, evakuasi, dan rute aman', () => {
    let notifications;
    let parseCap;
    let syncCapAlerts;
    let notifyQuakes;
    let notifyVolcanoes;
    let syncFacilities;

    // Kota Hujan dan Kabupaten Tetangga bersebelahan di bujur 121.
    before(async () => {
      notifications = await import('../src/notifications.js');
      ({ parseCap } = await import('../src/sources/bmkg-cap.js'));
      ({ syncCapAlerts } = await import('../src/jobs/sync-cap.js'));
      ({ notifyQuakes, notifyVolcanoes } = await import('../src/jobs/notify.js'));
      ({ syncFacilities } = await import('../src/jobs/sync-facilities.js'));
      const square = (w, s, e, n) => `ST_Multi(ST_MakeEnvelope(${w}, ${s}, ${e}, ${n}, 4326))`;
      await pool.query(`
        INSERT INTO wilayah (kode, nama, tingkat, induk_kode, titik, geom) VALUES
          ('97', 'Provinsi Cuaca', 'provinsi', NULL, ST_SetSRID(ST_MakePoint(121, -5.5), 4326), ${square(120, -6, 122, -5)}),
          ('97.01', 'Kota Hujan', 'kota', '97', ST_SetSRID(ST_MakePoint(120.5, -5.5), 4326), ${square(120, -6, 121, -5)}),
          ('97.02', 'Kabupaten Tetangga', 'kabupaten', '97', ST_SetSRID(ST_MakePoint(121.5, -5.5), 4326), ${square(121, -6, 122, -5)});`);
    });

    // XML CAP buatan dengan waktu relatif terhadap sekarang, dalam WITA.
    const capXml = ({ identifier, msgType = 'Alert', references = '', polygons }) => {
      const wita = (ms) => `${new Date(ms + 8 * 3_600_000).toISOString().slice(0, 19)}+08:00`;
      const now = Date.now();
      return `<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
        <identifier>${identifier}</identifier><sent>${wita(now - 600_000)}</sent><status>Actual</status><msgType>${msgType}</msgType>
        ${references ? `<references>${references}</references>` : ''}
        <info><event>Hujan Lebat dan Petir</event><urgency>Immediate</urgency><severity>Moderate</severity><certainty>Observed</certainty>
          <effective>${wita(now - 300_000)}</effective><expires>${wita(now + 2 * 3_600_000)}</expires>
          <headline>Hujan Lebat disertai Petir di Provinsi Cuaca</headline><description>Uji</description>
          <area><areaDesc>Provinsi Cuaca</areaDesc>${polygons.map((p) => `<polygon>${p}</polygon>`).join('')}</area>
        </info></alert>`;
    };
    // Poligon "lat,lon": A di dalam Kota Hujan; B melewati batas bujur 121 tetapi
    // sebagian besar di Kota Hujan; C di dalam Kabupaten Tetangga.
    const A = '-5.6,120.2 -5.6,120.4 -5.8,120.4 -5.8,120.2 -5.6,120.2';
    const B = '-5.3,120.8 -5.3,121.02 -5.4,121.02 -5.4,120.8 -5.3,120.8';
    const C = '-5.3,121.3 -5.3,121.5 -5.5,121.5 -5.5,121.3 -5.3,121.3';

    test('peringatan cuaca BMKG disimpan, dipetakan ke kab/kota, dan diberitahukan sekali', async () => {
      const heard = [];
      const listen = (n) => heard.push(n);
      notifications.notificationBus.on('notification', listen);
      const xml = { 'CAP-1': capXml({ identifier: 'CAP-1', polygons: [A, B] }), 'CAP-2': capXml({ identifier: 'CAP-2', polygons: [C] }) };
      const fetchFeed = async () => Object.keys(xml).map((id) => ({ identifier: id, url: `https://contoh/${id}.xml` }));
      const fetched = [];
      const fetchAlert = async (url) => {
        fetched.push(url);
        return parseCap(xml[url.match(/CAP-\d/)[0]]);
      };
      const first = await syncCapAlerts({ fetchFeed, fetchAlert });
      assert.deepEqual([first.items, first.message, first.saved], [2, null, ['CAP-1', 'CAP-2']]);
      // Kedua kali: peringatan yang sudah tersimpan tidak diunduh dan diberitahukan ulang.
      await syncCapAlerts({ fetchFeed, fetchAlert });
      // BMKG menerbitkan ulang berkas yang sama dengan identifier baru: juga dilewati.
      const republished = await syncCapAlerts({
        fetchFeed: async () => [{ identifier: 'CAP-1-ulang', url: 'https://contoh/CAP-1.xml' }],
        fetchAlert,
      });
      assert.deepEqual(republished.saved, []);
      assert.equal(fetched.length, 2);
      notifications.notificationBus.off('notification', listen);

      const { body } = await getJson('/cap');
      assert.match(body.attribution, /BMKG/);
      const byId = Object.fromEntries(body.features.map((f) => [f.properties.identifier, f]));
      // Poligon B melewati batas, tetapi titik di dalamnya ada di Kota Hujan.
      assert.deepEqual(byId['CAP-1'].properties.wilayah, [{ kode: '97.01', nama: 'Kota Hujan' }]);
      assert.deepEqual(byId['CAP-2'].properties.wilayah, [{ kode: '97.02', nama: 'Kabupaten Tetangga' }]);
      assert.equal(byId['CAP-1'].geometry.type, 'MultiPolygon');
      assert.equal(byId['CAP-1'].properties.utc_offset, 480);

      assert.deepEqual(heard.map((n) => [n.kind, n.ref, n.wilayah]), [['cuaca', 'CAP-1', ['97.01']], ['cuaca', 'CAP-2', ['97.02']]]);
      assert.match(heard[0].body, /^Berlaku \d\d\.\d\d–\d\d\.\d\d WITA · Kota Hujan$/);

      // Titik di dalam peringatan ikut tampil di cek risiko.
      const { activeCapAlerts } = await import('../src/risk/nearby.js');
      assert.deepEqual((await activeCapAlerts(-5.7, 120.3)).map((a) => a.identifier), ['CAP-1']);
      assert.deepEqual(await activeCapAlerts(-5.7, 121.9), []);
    });

    test('CAP Cancel mengakhiri peringatan yang dirujuknya tanpa notifikasi baru', async () => {
      const cancel = capXml({ identifier: 'CAP-3', msgType: 'Cancel', references: 'bmkg,CAP-2,2026-10-23T00:00:00+08:00', polygons: [C] });
      const result = await syncCapAlerts({
        fetchFeed: async () => [{ identifier: 'CAP-3', url: 'https://contoh/CAP-3.xml' }],
        fetchAlert: async () => parseCap(cancel),
      });
      assert.deepEqual(result.saved, ['CAP-3']);
      const { body } = await getJson('/cap');
      assert.deepEqual(body.features.map((f) => f.properties.identifier), ['CAP-1']);
      const { rows } = await pool.query("SELECT count(*)::int AS n FROM notifications WHERE ref = 'CAP-3'");
      assert.equal(rows[0].n, 0);
    });

    test('gempa BMKG baru dan perubahan level gunung api diberitahukan sekali', async () => {
      const minutesAgo = (m) => new Date(Date.now() - m * 60_000).toISOString();
      // Gempa dari test sebelumnya juga baru terlihat; diberitahukan dulu.
      await notifyQuakes();
      await syncEarthquakes({
        fetchEvents: async () => ({
          events: [
            quake({ id: 'bmkg:notif-baru', magnitude: 5.6, occurredAt: minutesAgo(10), props: { wilayah: 'Pusat gempa berada di laut 80 km BaratDaya Sumur' } }),
            // Gempa lama yang baru terlihat (mis. server sempat mati) tidak diberitahukan.
            quake({ id: 'bmkg:notif-lama', magnitude: 5.0, occurredAt: minutesAgo(5 * 60) }),
          ],
          errors: [],
        }),
      });
      const quakes = await notifyQuakes();
      assert.deepEqual(quakes.map((n) => n.ref), ['bmkg:notif-baru']);
      assert.equal(quakes[0].level, 1);
      assert.equal(quakes[0].title, 'Gempa M 5,6 · Laut 80 km barat daya Sumur');
      assert.deepEqual(await notifyQuakes(), []);

      const { recordSync } = await import('../src/sync-logs.js');
      const volcano = (level) => [{ kode: 'NTF', nama: 'Notif', kabupaten: null, provinsi: null, elevasiM: 1000, level, lat: -8, lon: 115 }];
      await syncVolcanoes({ fetchVolcanoes: async () => volcano(2) });
      // Sinkronisasi sebelumnya (semenit lalu) tercatat, lalu level berubah pada sinkronisasi ini.
      await recordSync({ source: 'magma', ok: true, items: 1, message: null, startedAt: new Date(Date.now() - 60_000), durationMs: 10 });
      await syncVolcanoes({ fetchVolcanoes: async () => volcano(3) });
      // Test lain di berkas ini juga mengubah level gunung api uji.
      const ours = (list) => list.filter((n) => n.ref.startsWith('NTF:'));
      // Bila sinkronisasi sebelumnya lebih dari 2 jam lalu, waktu perubahannya tidak diketahui.
      assert.deepEqual(await notifyVolcanoes({ now: Date.now() + 3 * 3_600_000 }), []);
      const [changed, ...rest] = ours(await notifyVolcanoes());
      assert.deepEqual(rest, []);
      assert.equal(changed.title, 'Gunung Notif naik ke Level III (Siaga)');
      assert.match(changed.body, /^Sebelumnya Level II \(Waspada\) · /);
      assert.equal(changed.level, 2);
      assert.deepEqual(ours(await notifyVolcanoes()), []);

      // Perubahan yang dilewati karena jeda (server sempat mati) tidak ikut muncul pada
      // sinkronisasi berikutnya, walau terjadi sesudah awal run yang dilewati itu.
      const skippedRunStart = new Date(Date.now() - 1_000);
      await syncVolcanoes({ fetchVolcanoes: async () => volcano(4) });
      assert.deepEqual(ours(await notifyVolcanoes({ now: Date.now() + 3 * 3_600_000 })), []);
      await recordSync({ source: 'magma', ok: true, items: 1, message: null, startedAt: skippedRunStart, durationMs: 10 });
      await syncVolcanoes({ fetchVolcanoes: async () => volcano(4) });
      assert.deepEqual(ours(await notifyVolcanoes()), []);

      const { body } = await getJson('/notifications?limit=100');
      const refs = body.notifications.map((n) => n.ref);
      assert.ok(refs.includes('bmkg:notif-baru') && refs.includes('CAP-1'));
      assert.ok(body.notifications.every((n, i, all) => i === 0 || all[i - 1].id > n.id), 'terbaru dulu');
    });

    // Membaca aliran SSE sampai until(teks) terpenuhi (paling lama 5 detik).
    // trigger dijalankan sekali setelah sambungan terbuka.
    async function readStream(url, { headers = {}, until, trigger }) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5_000);
      const res = await fetch(url, { headers, signal: controller.signal });
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let text = '';
      try {
        while (!until(text)) {
          const { value, done } = await reader.read();
          if (done) break;
          text += decoder.decode(value, { stream: true });
          if (trigger && text.includes('retry:')) {
            await trigger();
            trigger = null;
          }
        }
      } finally {
        clearTimeout(timeout);
        controller.abort();
      }
      return { status: res.status, type: res.headers.get('content-type'), encoding: res.headers.get('content-encoding'), text };
    }

    test('aliran SSE: notifikasi langsung terkirim tanpa kompresi; sambungan ulang menerima yang terlewat', async () => {
      let published;
      const live = await readStream(`${baseUrl}/stream`, {
        headers: { 'Accept-Encoding': 'gzip' },
        until: (text) => text.includes('event: notification'),
        trigger: async () => {
          [published] = await notifications.publishNotifications([{ kind: 'gempa', ref: 'uji-sse', level: 1, title: 'Gempa uji', body: 'Uji SSE', lat: -7, lon: 107 }]);
        },
      });
      assert.equal(live.status, 200);
      assert.match(live.type, /^text\/event-stream/);
      assert.equal(live.encoding, null);
      assert.match(live.text, /^retry: 10000\n\n/);
      const data = JSON.parse(live.text.match(/event: notification\ndata: (.*)\n\n/)[1]);
      assert.deepEqual([data.id, data.title, data.kind], [published.id, 'Gempa uji', 'gempa']);

      const resumed = await readStream(`${baseUrl}/stream`, {
        headers: { 'Last-Event-ID': String(published.id - 1) },
        until: (text) => text.includes(`id: ${published.id}\n`),
      });
      assert.match(resumed.text, /"ref":"uji-sse"/);
    });

    test('SSE memulihkan celah sejak daftar awal dan melewati batas 50 pesan, tanpa mendahului Last-Event-ID', async () => {
      const { body } = await getJson('/notifications?limit=1');
      const after = body.notifications[0]?.id ?? 0;
      const batch = await notifications.publishNotifications(Array.from({ length: 52 }, (_, i) => ({
        kind: 'gempa', ref: `batch-sse-${i}`, level: 1, title: 'Uji', body: 'SSE',
      })));
      const url = `${baseUrl}/stream?after=${after}`;
      const until = (text) => text.includes('"ref":"batch-sse-51"');
      const ids = (text) => [...text.matchAll(/^id: (\d+)$/gm)].map((m) => Number(m[1]));
      try {
        const first = await readStream(url, { until });
        assert.deepEqual(ids(first.text), batch.map((n) => n.id));
        const resume = await readStream(url, { until, headers: { 'Last-Event-ID': String(batch[0].id) } });
        assert.deepEqual(ids(resume.text), batch.slice(1).map((n) => n.id));
      } finally {
        await pool.query('DELETE FROM notifications WHERE id = ANY($1)', [batch.map((n) => n.id)]);
      }
    });

    test('aliran SSE menolak koneksi di atas batas', async () => {
      const express = (await import('express')).default;
      const { createNotificationsRouter } = await import('../src/routes/notifications.js');
      const app = express().use('/api', createNotificationsRouter({ maxClients: 1 })).listen(0);
      const url = `http://localhost:${app.address().port}/api/stream`;
      const first = new AbortController();
      try {
        assert.equal((await fetch(url, { signal: first.signal })).status, 200);
        const busy = await fetch(url);
        assert.equal(busy.status, 503);
        assert.match((await busy.json()).error, /Terlalu banyak koneksi/);
      } finally {
        first.abort();
        app.closeAllConnections();
        app.close();
      }
    });

    test('titik evakuasi dan fasilitas terdekat dalam radius per kategori; data terpotong ditolak', async () => {
      const facility = (id, category, name, lat, lon) => ({ id, category, name, tags: { name }, lat, lon });
      const list = [
        facility('node/1', 'evakuasi', 'Masjid Raya', -5.705, 120.3),
        facility('node/2', 'titik_kumpul', 'Lapangan', -5.7, 120.31),
        facility('way/3', 'evakuasi', 'Sekolah', -5.72, 120.3),
        // ±44 km: di luar radius 30 km titik evakuasi.
        facility('node/4', 'titik_kumpul', 'Jauh', -5.7, 120.7),
        facility('node/5', 'rumah_sakit', 'RS Uji', -5.71, 120.3),
        // Rumah sakit yang sama dipetakan dua kali (titik dan gedung): cukup sekali,
        // dan jatah dua rumah sakit tetap terisi oleh yang berikutnya.
        facility('way/8', 'rumah_sakit', 'RS UJI', -5.7105, 120.3005),
        facility('node/9', 'rumah_sakit', 'RS Kedua', -5.73, 120.3),
        facility('node/6', 'klinik', 'Puskesmas Uji', -5.7, 120.305),
        // ±33 km: di luar radius 25 km pemadam.
        facility('node/7', 'pemadam', 'Damkar Jauh', -5.7, 120.6),
        // Di blok longsor kelas tinggi raster buatan (blok indikasi SIGAP di atas).
        facility('node/10', 'evakuasi', 'Balai Lereng', -7.0225, 110.0225),
      ];
      await syncFacilities({ fetch: async () => list });
      const { status, body } = await getJson('/evacuation?lat=-5.7&lon=120.3');
      assert.equal(status, 200);
      assert.match(body.attribution, /OpenStreetMap/);
      assert.deepEqual(body.evacuation.map((f) => f.name), ['Masjid Raya', 'Lapangan', 'Sekolah']);
      assert.ok(Math.abs(body.evacuation[0].distance_m - 553) < 10, `jarak ${body.evacuation[0].distance_m} m`);
      assert.deepEqual(body.facilities.map((f) => f.name), ['Puskesmas Uji', 'RS Uji', 'RS Kedua']);
      assert.deepEqual(body.evacuation[0].zona_tinggi, []);
      const slope = (await getJson('/evacuation?lat=-7.03&lon=110.03')).body;
      assert.deepEqual(slope.evacuation.map((f) => [f.name, f.zona_tinggi]), [['Balai Lereng', ['longsor']]]);
      assert.equal((await getJson('/evacuation-sites')).body.meta.count, 5);

      await assert.rejects(syncFacilities({ fetch: async () => list.slice(0, 2) }), /data lama dipertahankan/);
      assert.equal((await getJson('/evacuation-sites')).body.meta.count, 5);
      assert.equal((await getJson('/evacuation?lat=50&lon=10')).status, 400);
    });

    // Rute palsu: `uji` di geometri menandai rutenya untuk exposure palsu.
    const routeOf = (distance_m, duration_s) => ({
      distance_m,
      duration_s,
      geometry: { type: 'LineString', coordinates: [[107, -7], [107.02, -6.99]], uji: distance_m },
    });
    const exposureOf = (tinggi_m) => ({
      banjir: { tinggi_m, sedang_m: 0, rendah_m: 0 },
      longsor: { tinggi_m: 0, sedang_m: 0, rendah_m: 0 },
      tinggi_m,
      tinggi_geometry: { banjir: null, longsor: null },
    });
    const postRoute = async (body) => {
      const res = await fetch(`${baseUrl}/route`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return { status: res.status, body: await res.json() };
    };
    const FROM = { lat: -7, lon: 107 };
    const TO = { lat: -6.99, lon: 107.02 };

    test('rute aman: paparan terkecil dipilih; rute penghindar diminta bila semua rute melewati zona tinggi', async () => {
      const log = [];
      const exposures = { 1000: 400, 1100: 300, 1500: 0 };
      routeFakes = {
        valhalla: async (args) => {
          log.push(args);
          // Alternatif ketiga hampir sama dengan rute utama, jadi dibuang.
          return args.exclude?.length ? [routeOf(1500, 700)] : [routeOf(1000, 600), routeOf(1100, 620), routeOf(1004, 605)];
        },
        osrm: async () => {
          throw new Error('tidak dipakai');
        },
        exposure: async (geometry) => exposureOf(exposures[geometry.uji]),
        exclusions: async (geometry, from, to, budget) => {
          log.push({ exclusions: geometry.uji, budget });
          return [[[107.005, -7.005], [107.006, -7.005], [107.006, -7.006], [107.005, -7.005]]];
        },
        zones: async ([from, to]) => (to.lat === TO.lat ? [[], ['banjir']] : [[], []]),
      };
      const { status, body } = await postRoute({ from: FROM, to: TO, mode: 'jalan_kaki' });
      assert.equal(status, 200);
      assert.equal(body.engine, 'Valhalla (FOSSGIS)');
      assert.match(body.attribution, /OpenStreetMap/);
      assert.deepEqual(body.zona_tinggi, { from: [], to: ['banjir'] });
      assert.deepEqual(body.routes.map((r) => [r.id, r.source, r.distance_m, r.exposure.tinggi_m]), [
        [0, 'utama', 1000, 400],
        [1, 'alternatif', 1100, 300],
        [2, 'menghindari_zona', 1500, 0],
      ]);
      assert.deepEqual([body.fastest, body.safest, body.avoidance], [0, 2, 'dicoba']);
      // Blok zona diambil dari rute berpaparan terkecil, dalam batas keliling Valhalla.
      assert.deepEqual(log.find((entry) => entry.exclusions), { exclusions: 1100, budget: 9500 });
      assert.equal(log.find((entry) => entry.exclude)?.exclude.length, 1);

      // Rute penghindar yang terlalu lama (> 1,75 × tercepat + 2 menit) tidak dipilih.
      routeFakes.valhalla = async (args) => (args.exclude?.length ? [routeOf(1500, 1200)] : [routeOf(1000, 600), routeOf(1100, 620)]);
      const slow = (await postRoute({ from: FROM, to: TO, mode: 'motor' })).body;
      assert.deepEqual([slow.fastest, slow.safest], [0, 1]);

      // Tidak ada zona tinggi: rute tercepat sekaligus teraman.
      routeFakes.exposure = async () => exposureOf(0);
      const clear = (await postRoute({ from: FROM, to: TO, mode: 'mobil' })).body;
      assert.deepEqual([clear.fastest, clear.safest, clear.avoidance], [0, 0, 'tidak_perlu']);
    });

    test('rute: OSRM bila Valhalla gagal, 502/404 yang jelas, dan masukan yang ditolak', async () => {
      routeFakes = {
        valhalla: async () => {
          throw new Error('ECONNRESET');
        },
        osrm: async () => [routeOf(1000, 600)],
        exposure: async () => exposureOf(200),
        exclusions: async () => {
          throw new Error('OSRM tidak mendukung area terlarang');
        },
        zones: async () => {
          throw new Error('basis data sibuk');
        },
      };
      const fallback = await postRoute({ from: FROM, to: TO });
      assert.equal(fallback.status, 200);
      assert.deepEqual([fallback.body.engine, fallback.body.mode, fallback.body.avoidance], ['OSRM (FOSSGIS)', 'jalan_kaki', 'tidak_bisa']);
      // Zona di ujung rute hanya pelengkap: bila gagal dibaca, rute tetap dikirim.
      assert.deepEqual(fallback.body.zona_tinggi, { from: [], to: [] });

      routeFakes.osrm = async () => {
        throw new Error('ETIMEDOUT');
      };
      assert.equal((await postRoute({ from: FROM, to: TO })).status, 502);
      routeFakes.valhalla = async () => null;
      routeFakes.osrm = async () => null;
      assert.equal((await postRoute({ from: FROM, to: TO })).status, 404);
      assert.equal((await postRoute({ from: FROM, to: TO, mode: 'pesawat' })).status, 400);
      assert.match((await postRoute({ from: FROM, to: { lat: -7.5, lon: 107.5 } })).body.error, /terlalu jauh/);
      assert.equal((await postRoute({ from: { lat: 50, lon: 10 }, to: TO })).status, 400);

      // Isi yang bukan JSON atau terlalu besar adalah kesalahan pengirim, bukan galat server.
      const postRaw = async (body) => {
        const res = await fetch(`${baseUrl}/route`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
        return { status: res.status, body: await res.json() };
      };
      const broken = await postRaw('{rusak');
      assert.equal(broken.status, 400);
      assert.match(broken.body.error, /JSON yang valid/);
      const huge = await postRaw(JSON.stringify({ from: FROM, to: TO, catatan: 'x'.repeat(3000) }));
      assert.equal(huge.status, 413);
      assert.match(huge.body.error, /terlalu besar/);
    });

    test('paparan rute dari raster kelas: panjang di zona tinggi dan blok yang bisa dihindari', async () => {
      const { exclusionRings, highZonesAt, routeExposure } = await import('../src/risk/route-exposure.js');
      // Garis barat–timur di lintang −7,0225 (tengah satu baris piksel) melintasi blok
      // longsor kelas tinggi dan blok banjir kelas sedang buatan (110,00–110,05) dari
      // blok indikasi SIGAP di atas.
      const line = { type: 'LineString', coordinates: [[109.99, -7.0225], [110.06, -7.0225]] };
      const exposure = await routeExposure(line);
      const blockM = 0.05 * 111_320 * Math.cos((7.0225 * Math.PI) / 180);
      assert.ok(Math.abs(exposure.longsor.tinggi_m - blockM) < 120, `longsor tinggi ${exposure.longsor.tinggi_m} m`);
      assert.ok(Math.abs(exposure.banjir.sedang_m - blockM) < 120, `banjir sedang ${exposure.banjir.sedang_m} m`);
      assert.deepEqual([exposure.banjir.tinggi_m, exposure.tinggi_m], [0, exposure.longsor.tinggi_m]);
      assert.equal(exposure.tinggi_geometry.longsor.type, 'LineString');

      const from = { lat: -7.0225, lon: 109.99 };
      const to = { lat: -7.0225, lon: 110.06 };
      // 10 piksel sebaris menyatu menjadi satu blok (±5,5 × 0,55 km) berkeliling
      // ±12 km, melebihi batas 9,5 km; tanpa penyelarasan grid bloknya terpecah.
      assert.deepEqual(await exclusionRings(line, from, to, 9_500), []);
      const [ring] = await exclusionRings(line, from, to, 20_000);
      const lons = ring.map(([lon]) => lon);
      assert.deepEqual([Math.min(...lons), Math.max(...lons)], [110, 110.05]);

      // Kelas tinggi per titik: blok longsor tinggi (banjirnya sedang), di luar
      // blok, dan di luar cakupan raster.
      assert.deepEqual(
        await highZonesAt([{ lat: -7.0225, lon: 110.0225 }, { lat: -7.0225, lon: 110.2 }, { lat: -5.7, lon: 120.3 }]),
        [['longsor'], [], []],
      );
    });
  });

  describe('hujan terukur stasiun cuaca (SYNOP lewat gerbang NOAA)', () => {
    let runJob;
    let createSynopSync;
    before(async () => {
      ({ runJob } = await import('../src/jobs/scheduler.js'));
      ({ createSynopSync } = await import('../src/jobs/sync-synop.js'));
    });

    const report = (wmo, observedAt, raw, fileAt) => ({
      wmo,
      observed_at: observedAt,
      bulletin: 'SMID01 WIIX',
      raw: `${wmo} ${raw}`,
      file: 'sn.0001.txt',
      file_modified_at: fileAt,
    });
    // Bengkulu (96253): dua hari laporan jam utama. Kualanamu (96035): hanya
    // laporan 12 UTC tanpa hujan dan laporan jam 13 UTC tanpa pengukuran hujan.
    const BENGKULU_12Z = '01444 80403 10231 20221 30082 40101 51022 60721 79196 82972 333 10328 60727';
    const reports = [
      report('96253', '2026-11-10T06:00:00.000Z', '11456 70000 10300 60051', '2026-11-10T06:20:00.000Z'),
      report('96253', '2026-11-10T12:00:00.000Z', '31456 70000 10290', '2026-11-10T12:20:00.000Z'),
      report('96253', '2026-11-10T18:00:00.000Z', '11456 70000 10250 60101', '2026-11-10T18:20:00.000Z'),
      report('96253', '2026-11-11T00:00:00.000Z', '11456 70000 10240 60304 333 20231', '2026-11-11T00:20:00.000Z'),
      report('96253', '2026-11-11T06:00:00.000Z', '11456 70000 10300 60021', '2026-11-11T06:20:00.000Z'),
      report('96253', '2026-11-11T12:00:00.000Z', BENGKULU_12Z, '2026-11-11T12:20:00.000Z'),
      report('96035', '2026-11-11T12:00:00.000Z', '32460 60304 10280', '2026-11-11T12:20:00.000Z'),
      report('96035', '2026-11-11T13:00:00.000Z', '42459 62002 10256', '2026-11-11T13:20:00.000Z'),
      // Stasiun yang tidak ada di daftar WMO tetap disimpan, tetapi tidak tampil di peta.
      report('96999', '2026-11-11T12:00:00.000Z', '11456 70000 10300 60051', '2026-11-11T12:20:00.000Z'),
      // Laporan rusak dilewati.
      report('96035', '2026-11-11T12:00:00.000Z', 'rusak', '2026-11-11T12:20:00.000Z'),
    ];
    const stored = async (wmo, observedAt) =>
      (await pool.query('SELECT rain_mm, rain_hours, weather, temp_c, first_seen_at, updated_at FROM synop_reports WHERE wmo = $1 AND observed_at = $2', [wmo, observedAt])).rows[0];

    test('laporan tersimpan; sinkronisasi berikutnya hanya meminta berkas sejak yang terakhir dibaca', async () => {
      const since = [];
      const sync = createSynopSync({
        fetchReports: async (options) => {
          since.push(options.since);
          return { reports, latest: '2026-11-11T13:20:00.000Z', errors: [] };
        },
      });
      const first = await runJob({ source: 'synop', run: sync });
      assert.deepEqual({ ok: first.ok, items: first.items, message: first.message }, { ok: true, items: 10, message: null });
      assert.equal((await pool.query('SELECT count(*)::int AS n FROM synop_reports')).rows[0].n, 9);
      const bengkulu = await stored('96253', '2026-11-11T12:00:00Z');
      assert.deepEqual([bengkulu.rain_mm, bengkulu.rain_hours, bengkulu.weather, bengkulu.temp_c], [72, 6, 91, 23.1]);
      // Stasiun yang menyatakan tidak ada hujan = 0 mm; yang tidak mengukur = NULL.
      assert.deepEqual([(await stored('96035', '2026-11-11T12:00:00Z')).rain_mm, (await stored('96035', '2026-11-11T13:00:00Z')).rain_mm], [0, null]);

      await sync();
      assert.deepEqual(since, [null, '2026-11-11T13:20:00.000Z']);
      // Laporan yang sama dibaca ulang tanpa mengubah barisnya.
      assert.deepEqual(await stored('96253', '2026-11-11T12:00:00Z'), bengkulu);
    });

    test('server yang dimulai ulang melanjutkan dari berkas terakhir yang tersimpan', async () => {
      const since = [];
      const sync = createSynopSync({
        fetchReports: async (options) => {
          since.push(options.since);
          return { reports: [], latest: options.since, errors: ['sn.0002.txt: HTTP 503'] };
        },
      });
      const result = await sync();
      assert.deepEqual(since, ['2026-11-11T13:20:00.000Z']);
      assert.equal(result.message, 'sn.0002.txt: HTTP 503');
    });

    test('stasiun tampil dengan akumulasi 24 jam, total harian, cuaca, dan laporan bandara', async () => {
      const { status, body } = await getJson('/weather-stations');
      assert.equal(status, 200);
      assert.match(body.attribution, /BMKG.*WMO.*NOAA/);
      assert.equal(body.meta.until, '2026-11-11T12:00:00.000Z');
      assert.equal(body.meta.reporting, 2);
      assert.ok(body.meta.registered >= 100);
      assert.ok(body.meta.synced_at);

      const byWmo = Object.fromEntries(body.features.map((f) => [f.properties.wmo, f]));
      assert.deepEqual(Object.keys(byWmo).sort(), ['96035', '96253']);
      const bengkulu = byWmo['96253'];
      assert.deepEqual(bengkulu.geometry, { type: 'Point', coordinates: [102.3333, -3.8833] });
      assert.equal(bengkulu.properties.nama, 'Fatmawati Soekarno');
      assert.equal(bengkulu.properties.wilayah, 'Kota Bengkulu');
      // 10 (18 UTC kemarin) + 15 (jendela 18–00 UTC: 30 − 5 − 0 − 10) + 2 + 72.
      assert.deepEqual(bengkulu.properties.rain, { mm: 99, hours: 24, trace: false, category: 'lebat', category_label: 'Hujan lebat' });
      assert.deepEqual(bengkulu.properties.days, [{ until: '2026-11-11T00:00:00.000Z', mm: 30, trace: false }]);
      assert.deepEqual(bengkulu.properties.weather, { code: 91, label: 'Hujan setelah badai petir' });
      assert.equal(bengkulu.properties.observed_at, '2026-11-11T12:00:00.000Z');
      assert.equal(bengkulu.properties.metar.weather, 'Hujan petir ringan');

      // Kualanamu: hanya 6 jam terakhir yang diketahui, tanpa hujan; laporan terakhirnya jam 13 UTC.
      const medan = byWmo['96035'].properties;
      assert.deepEqual(medan.rain, { mm: 0, hours: 6, trace: false, category: null, category_label: null });
      assert.equal(medan.observed_at, '2026-11-11T13:00:00.000Z');
      assert.equal(medan.temp_c, 25.6);
      assert.equal(medan.weather, null);
      assert.equal(medan.metar, null);
    });

    test('laporan koreksi menimpa laporan lama; koreksi dari berkas yang lebih lama diabaikan', async () => {
      const before = await stored('96253', '2026-11-11T12:00:00Z');
      const corrected = report('96253', '2026-11-11T12:00:00.000Z', BENGKULU_12Z.replace('60721', '60751'), '2026-11-11T12:40:00.000Z');
      const stale = report('96253', '2026-11-11T12:00:00.000Z', BENGKULU_12Z.replace('60721', '60011'), '2026-11-11T12:25:00.000Z');
      const sync = createSynopSync({ fetchReports: async () => ({ reports: [corrected, stale], latest: '2026-11-11T13:25:00.000Z', errors: [] }) });
      await sync();
      const after = await stored('96253', '2026-11-11T12:00:00Z');
      assert.equal(after.rain_mm, 75);
      assert.deepEqual(after.first_seen_at, before.first_seen_at);
      assert.ok(after.updated_at > before.updated_at);
      const { body } = await getJson('/weather-stations');
      assert.equal(body.features.find((f) => f.properties.wmo === '96253').properties.rain.mm, 102);
    });

    test('cuaca bandara yang tidak terjangkau tidak menggagalkan hujan terukur', async () => {
      const { createApp } = await import('../src/app.js');
      const app = createApp({
        services: {
          ...services,
          weather: {
            ...services.weather,
            metar: async () => {
              throw new Error('HTTP 503');
            },
          },
        },
      }).listen(0);
      try {
        const res = await fetch(`http://localhost:${app.address().port}/api/weather-stations`);
        const body = await res.json();
        assert.equal(res.status, 200);
        assert.equal(body.features.length, 2);
        assert.ok(body.features.every((f) => f.properties.metar === null));
      } finally {
        app.close();
      }
    });
  });

  describe('muka laut dari alat pasang surut (IOC)', () => {
    test('daftar stasiun tampil sebagai GeoJSON [lon, lat] dengan status aktifnya', async () => {
      const { status, body } = await getJson('/sea-level');
      assert.equal(status, 200);
      assert.match(body.attribution, /IOC–UNESCO/);
      assert.deepEqual(body.meta, { fetched_at: '2026-11-11T15:20:00.000Z', stations: 2, active: 1 });
      assert.deepEqual(body.features[0], {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [109, -7.75] },
        properties: { code: 'cili', nama: 'Cilacap', last_at: '2026-11-11T15:14:00.000Z', active: true, url: 'https://contoh/cili' },
      });
    });

    test('deret satu stasiun dimuat saat diminta dan dilayani dari cache', async () => {
      const before = { ...calls };
      const { status, body } = await getJson('/sea-level/cili');
      assert.equal(status, 200);
      assert.deepEqual([body.code, body.nama, body.sensor, body.fit_hours, body.show_hours], ['cili', 'Cilacap', 'rad', 15, 12]);
      assert.deepEqual(body.level_cm, [-1, 0, 1]);
      assert.deepEqual(body.latest, { at: '2026-11-11T15:14:00.000Z', age_min: 6, level_cm: 1, residual_cm: 0.4, residual_peak_cm: 0.4 });
      await getJson('/sea-level/cili');
      // Daftar stasiun sudah di-cache oleh test sebelumnya; deretnya diambil sekali.
      assert.deepEqual([calls.seaStations - before.seaStations, calls.seaSeries - before.seaSeries], [0, 1]);
    });

    test('kode di luar daftar stasiun Indonesia ditolak tanpa memanggil IOC; IOC gagal → 502', async () => {
      const before = calls.seaSeries;
      const unknown = await getJson('/sea-level/aarh');
      assert.equal(unknown.status, 404);
      assert.equal(calls.seaSeries, before);
      const failed = await getJson('/sea-level/koli');
      assert.equal(failed.status, 502);
      assert.match(failed.body.error, /IOC tidak dapat dihubungi: HTTP 503/);
      // Kegagalan tidak di-cache: permintaan berikutnya mencoba lagi.
      await getJson('/sea-level/koli');
      assert.equal(calls.seaSeries, before + 2);
    });
  });

  // P8 rencana pengujian Tugas 1: galat 5xx, timeout, dan format halaman yang
  // berubah tercatat di sync_logs, sedangkan API tetap melayani data terakhir.
  describe('ketahanan sumber (P8)', () => {
    let runJob;
    let syncCapAlerts;
    let HttpError;
    before(async () => {
      ({ runJob } = await import('../src/jobs/scheduler.js'));
      ({ syncCapAlerts } = await import('../src/jobs/sync-cap.js'));
      ({ HttpError } = await import('../src/lib/http.js'));
    });

    const lastLog = async (source) =>
      (await pool.query('SELECT ok, message FROM sync_logs WHERE source = $1 ORDER BY id DESC LIMIT 1', [source])).rows[0];
    const timeout = () => Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });

    test('sumber gagal tercatat di sync_logs; data dan waktu sinkron terakhir tetap dilayani', async () => {
      const cases = [
        {
          source: 'bmkg-gempa',
          path: '/earthquakes',
          ok: () => syncEarthquakes({ fetchEvents: async () => ({ events: [quake({ id: 'bmkg:p8-tahan' })], errors: [] }) }),
          // Seperti fetchBmkgEarthquakes bila ketiga feed gagal.
          fail: () =>
            syncEarthquakes({
              fetchEvents: async () => {
                throw new Error(`autogempa: ${new HttpError('https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json', 503).message}; gempaterkini: ${timeout().message}`);
              },
            }),
          expected: /HTTP 503 .*timeout/,
        },
        {
          source: 'magma',
          path: '/volcanoes',
          ok: () => syncVolcanoes({ fetchVolcanoes: async () => [{ kode: 'P8T', nama: 'Tahan', kabupaten: null, provinsi: null, elevasiM: 900, level: 2, lat: -7.3, lon: 110.1 }] }),
          // 21 Okt 2026 di server produksi: halaman MAGMA berganti format.
          fail: () =>
            syncVolcanoes({
              fetchVolcanoes: async () => {
                throw new Error('Variabel markersGunungApi tidak ditemukan');
              },
            }),
          expected: /markersGunungApi/,
        },
        {
          source: 'bmkg-cap',
          path: '/cap',
          ok: () => syncCapAlerts({ fetchFeed: async () => [], fetchAlert: async () => null }),
          fail: () =>
            syncCapAlerts({
              fetchFeed: async () => {
                throw timeout();
              },
            }),
          expected: /timeout/,
        },
      ];
      for (const c of cases) {
        assert.equal((await runJob({ source: c.source, run: c.ok })).ok, true, c.source);
        const before = (await getJson(c.path)).body;
        const result = await runJob({ source: c.source, run: c.fail });
        assert.equal(result.ok, false, c.source);
        const log = await lastLog(c.source);
        assert.equal(log.ok, false, c.source);
        assert.match(log.message, c.expected, c.source);
        const after = (await getJson(c.path)).body;
        assert.deepEqual(after.features.map((f) => f.properties.id ?? f.properties.kode ?? f.properties.identifier), before.features.map((f) => f.properties.id ?? f.properties.kode ?? f.properties.identifier), c.source);
        // Waktu sinkron terakhir tidak maju, jadi browser bisa menandai data tertunda.
        assert.equal(after.meta.synced_at, before.meta.synced_at, c.source);
      }
    });
  });

  describe('API v1 untuk pengembang (kunci API)', () => {
    const form = (email = 'tim@contoh.ac.id') => ({ name: 'Tim Peta Kampus', email, purpose: 'Dasbor kebencanaan untuk tugas akhir', agree: true });
    const register = async (body) => {
      const res = await fetch(`${baseUrl}/v1/keys`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return { status: res.status, body: await res.json() };
    };
    const call = (path, key) => fetch(`${baseUrl}/v1${path}`, { headers: key ? { 'X-API-Key': key } : {} });
    let key;
    let apiKeys;

    before(async () => {
      apiKeys = await import('../src/api-keys.js');
    });

    test('pendaftaran memberi kunci sekali; basis data hanya menyimpan sidiknya', async () => {
      const { status, body } = await register(form(' Tim@Contoh.AC.id '));
      assert.equal(status, 201);
      assert.match(body.key, apiKeys.KEY_PATTERN);
      assert.equal(body.daily_quota, apiKeys.DEFAULT_DAILY_QUOTA);
      key = body.key;
      const { rows } = await pool.query('SELECT * FROM api_keys');
      assert.equal(rows.length, 1);
      assert.deepEqual([rows[0].key_hash, rows[0].prefix, rows[0].email, rows[0].name], [apiKeys.hashKey(key), key.slice(0, 14), 'tim@contoh.ac.id', 'Tim Peta Kampus']);
      assert.ok(!JSON.stringify(rows[0]).includes(key), 'kunci asli tidak tersimpan');
    });

    test('isi jawaban sama dengan API aplikasi, dan tiap permintaan tercatat', async () => {
      const res = await call('/earthquakes?days=90', key);
      assert.equal(res.status, 200);
      const quota = apiKeys.DEFAULT_DAILY_QUOTA;
      assert.equal(res.headers.get('x-ratelimit-limit'), String(quota));
      assert.equal(res.headers.get('x-ratelimit-remaining'), String(quota - 1));
      assert.deepEqual(await res.json(), (await getJson('/earthquakes?days=90')).body);
      assert.equal((await call('/volcanoes', key)).status, 200);
      assert.equal((await call('/wilayah?tingkat=kabkota', key)).headers.get('cache-control'), 'private, max-age=3600');

      const usage = await (await call('/usage', key)).json();
      assert.deepEqual([usage.daily_quota, usage.used_today, usage.remaining_today], [quota, 4, quota - 4]);
      assert.deepEqual(usage.last_7_days.map((d) => d.requests), [4]);
      assert.match(usage.last_7_days[0].date, /^\d{4}-\d{2}-\d{2}$/);
    });

    test('tanpa kunci ditolak; endpoint yang memanggil layanan luar tidak dibuka', async () => {
      assert.equal((await call('/earthquakes')).status, 401);
      assert.equal((await call('/earthquakes', `sigap_${'x'.repeat(32)}`)).status, 401);
      for (const path of ['/risk?lat=-7&lon=107', '/geocode?q=bandung', '/river?lat=-6.2&lon=106.8', '/sea-level', '/evacuation?lat=-6&lon=106', '/faults', '/health']) {
        const res = await call(path, key);
        assert.equal(res.status, 404, path);
        assert.match((await res.json()).error, /tidak ada di API v1/, path);
      }
    });

    test('aliran notifikasi langsung lewat kunci, tanpa kompresi', async () => {
      const controller = new AbortController();
      const res = await fetch(`${baseUrl}/v1/stream`, { headers: { 'X-API-Key': key, 'Accept-Encoding': 'gzip' }, signal: controller.signal });
      try {
        assert.equal(res.status, 200);
        assert.match(res.headers.get('content-type'), /^text\/event-stream/);
        assert.equal(res.headers.get('content-encoding'), null);
      } finally {
        controller.abort();
      }
      assert.equal((await call('/stream')).status, 401);
    });

    test('kuota harian habis: 429 sampai kuota dinaikkan pengelola', async () => {
      const used = (await pool.query('SELECT requests FROM api_usage')).rows[0].requests;
      await apiKeys.setQuota(key.slice(0, 14), used + 1);
      assert.equal((await call('/volcanoes', key)).status, 200);
      const over = await call('/volcanoes', key);
      assert.equal(over.status, 429);
      assert.equal(over.headers.get('x-ratelimit-remaining'), '0');
      assert.ok(Number(over.headers.get('retry-after')) >= 1);
      await apiKeys.setQuota(key.slice(0, 14), apiKeys.DEFAULT_DAILY_QUOTA);
      assert.equal((await call('/volcanoes', key)).status, 200);
    });

    test('paling banyak tiga kunci aktif per email; pengelola bisa mencabut', async () => {
      assert.equal((await register(form())).status, 201);
      const third = await register(form('TIM@contoh.ac.id'));
      assert.equal(third.status, 201);
      const fourth = await register(form());
      assert.equal(fourth.status, 409);
      assert.match(fourth.body.error, /sudah punya 3 kunci aktif/);
      assert.equal((await register(form('lain@contoh.ac.id'))).status, 201);

      const list = await apiKeys.listKeys();
      assert.equal(list.length, 4);
      const mine = list.find((k) => k.prefix === key.slice(0, 14));
      assert.ok(mine.today >= 6 && mine.week === mine.today);

      await assert.rejects(apiKeys.revokeKey('sigap_'), /cocok dengan 4 kunci/);
      await assert.rejects(apiKeys.revokeKey('sigap_tidak-ada'), /Tidak ada kunci/);
      await apiKeys.revokeKey(third.body.prefix);
      const revoked = await call('/volcanoes', third.body.key);
      assert.equal(revoked.status, 403);
      // Kunci yang dicabut tidak lagi dihitung, jadi email itu bisa mendaftar lagi.
      assert.equal((await register(form())).status, 201);
    });

    test('isian pendaftaran yang kurang ditolak tanpa membuat kunci', async () => {
      const before = (await pool.query('SELECT count(*)::int AS n FROM api_keys')).rows[0].n;
      assert.equal((await register({ ...form(), agree: false })).status, 400);
      assert.equal((await register({ ...form(), email: 'salah' })).status, 400);
      const broken = await fetch(`${baseUrl}/v1/keys`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{rusak' });
      assert.equal(broken.status, 400);
      assert.equal((await pool.query('SELECT count(*)::int AS n FROM api_keys')).rows[0].n, before);
    });
  });

  describe('notifikasi push (Web Push)', () => {
    let app;
    let url;
    let notifications;
    let dispatcher;
    let vapid;
    let browser;
    // Layanan push palsu: mencatat tiap pesan dan menjawab status yang diatur test.
    const sent = [];
    let nextStatus = 201;
    const request = async (method, path, body) => {
      const res = await fetch(`${url}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: res.status, body: res.status === 204 ? null : await res.json() };
    };
    const subscription = (name) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, keys: { p256dh: browser.p256dh, auth: browser.auth } });
    const count = async (table, where = 'true') => (await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${where}`)).rows[0].n;

    before(async () => {
      notifications = await import('../src/notifications.js');
      const { createPushDispatcher } = await import('../src/push.js');
      const { generateVapidKeys } = await import('../src/lib/web-push.js');
      const { createECDH } = await import('node:crypto');
      vapid = { ...generateVapidKeys(), subject: 'https://sigap.contoh.id' };
      const ecdh = createECDH('prime256v1');
      ecdh.generateKeys();
      browser = { p256dh: ecdh.getPublicKey().toString('base64url'), auth: Buffer.alloc(16, 5).toString('base64url') };
      const send = async (sub, payload, keys, options) => {
        sent.push({ endpoint: sub.endpoint, payload: JSON.parse(payload), options, keys });
        if (nextStatus === 'putus') throw new Error('sambungan putus');
        return nextStatus;
      };
      dispatcher = createPushDispatcher({ vapid, send, log: () => {} });
      const { createApp } = await import('../src/app.js');
      app = createApp({ services: { ...services, push: { vapid, dispatcher } } }).listen(0);
      url = `http://localhost:${app.address().port}/api/push`;
    });

    after(() => app?.close());

    test('tanpa kunci VAPID server menjawab 503; dengan kunci, kunci publiknya dibagikan', async () => {
      assert.equal((await fetch(`${baseUrl}/push/key`)).status, 503);
      assert.deepEqual(await request('GET', '/key'), { status: 200, body: { publicKey: vapid.publicKey } });
    });

    test('pendaftaran menyimpan wilayah yang dibulatkan; mengirim ulang memperbarui pilihan tanpa mengganti token', async () => {
      const first = await request('POST', '/subscriptions', { subscription: subscription('bandung'), nearOnly: true, area: { lat: -6.91474, lon: 107.60981, kode: '32.73' } });
      assert.equal(first.status, 201);
      assert.deepEqual([first.body.area, first.body.nearOnly], [{ lat: -6.9, lon: 107.6, kode: '32.73' }, true]);
      assert.match(first.body.token, /^[\w-]{22}$/);
      assert.deepEqual((await pool.query('SELECT near_only, lat, lon, kode FROM push_subscriptions')).rows, [{ near_only: true, lat: -6.9, lon: 107.6, kode: '32.73' }]);

      const again = await request('POST', '/subscriptions', { subscription: subscription('bandung'), nearOnly: false });
      assert.equal(again.body.token, first.body.token);
      assert.deepEqual((await pool.query('SELECT near_only, lat, lon, kode FROM push_subscriptions')).rows, [{ near_only: false, lat: null, lon: null, kode: null }]);

      assert.equal((await request('POST', '/subscriptions', { subscription: { ...subscription('lain'), endpoint: 'https://contoh.id/push' } })).status, 400);
      assert.equal((await request('POST', '/subscriptions', { subscription: subscription('lain'), area: { lat: 35.6, lon: 139.7 } })).status, 400);
      assert.equal(await count('push_subscriptions'), 1);
    });

    test('jumlah langganan dibatasi; langganan yang sudah ada tetap bisa diperbarui', async () => {
      const { saveSubscription, validateSubscription } = await import('../src/push.js');
      const baru = validateSubscription({ subscription: subscription('ke-dua') }).value;
      const lama = validateSubscription({ subscription: subscription('bandung'), nearOnly: false }).value;
      // Batas 1 dan sudah ada satu langganan: yang baru ditolak, yang lama diperbarui.
      assert.equal(await saveSubscription(baru, undefined, 1), null);
      assert.match(await saveSubscription(lama, undefined, 1), /^[\w-]{22}$/);
      assert.equal(await count('push_subscriptions'), 1);
    });

    test('notifikasi dikirim ke yang memintanya saja, dicatat, dan tidak dikirim dua kali', async () => {
      // "bandung" tanpa wilayah (dari test sebelumnya); "jayapura" hanya sekitar lokasinya.
      await request('POST', '/subscriptions', { subscription: subscription('jayapura'), nearOnly: true, area: { lat: -2.53, lon: 140.72, kode: '91.71' } });
      const [n] = await notifications.publishNotifications([{ kind: 'gempa', ref: 'uji-push-1', level: 2, title: 'Gempa M 6,1 uji push', body: 'Uji', lat: -6.9, lon: 107.6 }]);
      sent.length = 0;
      assert.deepEqual(await dispatcher.dispatch(n), { targets: 1, accepted: 1 });
      assert.equal(sent.length, 1);
      assert.equal(sent[0].endpoint, subscription('bandung').endpoint);
      assert.equal(sent[0].keys, vapid);
      assert.deepEqual(sent[0].options, { ttl: 3600, urgency: 'high', topic: `sigap-${n.id}` });
      const { d, s, ...payload } = sent[0].payload;
      assert.deepEqual(payload, { id: n.id, kind: 'gempa', level: 2, title: 'Gempa M 6,1 uji push', body: 'Uji', created_at: new Date(n.created_at).toISOString() });
      assert.equal(s, (await pool.query('SELECT token FROM push_subscriptions WHERE endpoint = $1', [subscription('bandung').endpoint])).rows[0].token);

      const { rows } = await pool.query('SELECT id, notification_id, layanan, status, accepted_ms, received_at FROM push_deliveries');
      assert.equal(rows.length, 1);
      assert.deepEqual([Number(rows[0].id), Number(rows[0].notification_id), rows[0].layanan, rows[0].status, rows[0].received_at], [d, n.id, 'fcm.googleapis.com', 201, null]);
      assert.ok(rows[0].accepted_ms >= 0);
      assert.ok((await pool.query('SELECT last_ok_at FROM push_subscriptions WHERE endpoint = $1', [subscription('bandung').endpoint])).rows[0].last_ok_at instanceof Date);

      // Notifikasi yang sama tidak dikirim lagi ke langganan yang sama.
      assert.deepEqual(await dispatcher.dispatch(n), { targets: 1, accepted: 0 });
      assert.equal(sent.length, 1);

      // Peringatan cuaca: tidak ada yang wilayahnya terkena, jadi tidak ada yang dikirimi.
      const [cuaca] = await notifications.publishNotifications([{ kind: 'cuaca', ref: 'uji-push-2', level: 1, title: 'Hujan lebat uji', body: 'Uji', wilayah: ['32.73'], lat: -6.9, lon: 107.6 }]);
      assert.deepEqual(await dispatcher.dispatch(cuaca), { targets: 0, accepted: 0 });
    });

    test('laporan terima dari service worker dicatat sekali, hanya dengan token langganannya', async () => {
      const { d, s } = sent[0].payload;
      const received = async () => (await pool.query('SELECT received_at, sent_at FROM push_deliveries WHERE id = $1', [d])).rows[0];
      assert.equal((await request('POST', '/ack', { d, s: 'token-salah' })).status, 204);
      assert.equal((await received()).received_at, null);
      assert.equal((await request('POST', '/ack', { d, s })).status, 204);
      const first = await received();
      assert.ok(first.received_at >= first.sent_at);
      await request('POST', '/ack', { d, s });
      assert.deepEqual((await received()).received_at, first.received_at);
      // Laporan yang rusak tidak membuat galat.
      assert.equal((await request('POST', '/ack', { d: 'x', s })).status, 204);
      assert.equal((await request('POST', '/ack', {})).status, 204);
    });

    test('pesan uji hanya ke perangkat yang meminta; langganan yang ditolak layanan push dihapus, catatannya tetap', async () => {
      sent.length = 0;
      const endpoint = subscription('jayapura').endpoint;
      assert.deepEqual(await request('POST', '/test', { endpoint }), { status: 200, body: { status: 201 } });
      assert.equal(sent.length, 1);
      assert.deepEqual([sent[0].endpoint, sent[0].payload.kind, sent[0].payload.id], [endpoint, 'uji', null]);
      assert.deepEqual(sent[0].options, { ttl: 60, urgency: 'high', topic: undefined });
      assert.equal((await request('POST', '/test', { endpoint: 'https://fcm.googleapis.com/fcm/send/tidak-ada' })).status, 404);
      assert.equal((await request('POST', '/test', {})).status, 404);

      // Gagal sementara dihitung; berhasil lagi mengembalikan hitungan ke nol.
      const failures = async () => (await pool.query('SELECT failures FROM push_subscriptions WHERE endpoint = $1', [endpoint])).rows[0]?.failures;
      nextStatus = 500;
      assert.equal((await request('POST', '/test', { endpoint })).status, 502);
      nextStatus = 'putus';
      assert.equal((await request('POST', '/test', { endpoint })).status, 502);
      assert.equal(await failures(), 2);
      assert.equal(await count('push_deliveries', 'status IS NULL AND accepted_ms IS NOT NULL'), 1);
      nextStatus = 201;
      await request('POST', '/test', { endpoint });
      assert.equal(await failures(), 0);

      // 410 Gone: langganan sudah tidak berlaku di layanan push.
      nextStatus = 410;
      const gone = await request('POST', '/test', { endpoint });
      assert.equal(gone.status, 502);
      assert.match(gone.body.error, /sudah tidak berlaku/);
      nextStatus = 201;
      assert.equal(await count('push_subscriptions', `endpoint = '${endpoint}'`), 0);
      // Lima pesan uji tercatat, sekarang tanpa langganan.
      assert.equal(await count('push_deliveries', 'notification_id IS NULL AND subscription_id IS NULL'), 5);
    });

    test('mematikan push menghapus langganan', async () => {
      assert.equal((await request('DELETE', '/subscriptions', {})).status, 400);
      assert.equal((await request('DELETE', '/subscriptions', { endpoint: subscription('bandung').endpoint })).status, 204);
      assert.equal(await count('push_subscriptions'), 0);
      // Menghapus yang sudah tidak ada tetap 204.
      assert.equal((await request('DELETE', '/subscriptions', { endpoint: subscription('bandung').endpoint })).status, 204);
    });
  });

  describe('asisten: alat membaca data yang sama dengan peta', () => {
    let tools;
    let createTools;
    let ToolInputError;
    let app;
    let url;
    // Waktu rujukan tetap, jauh sebelum data test lain: alat hanya melihat data
    // sampai waktu ini, seperti saat evaluasi memakai salinan basis data beku.
    const now = new Date('2020-03-10T05:00:00Z');
    const ctx = { now };
    // Naskah model palsu untuk test endpoint.
    const steps = [];
    const model = {
      provider: 'uji',
      model: 'model-uji',
      start: () => ({ send: async () => steps.shift() }),
    };

    before(async () => {
      ({ createTools, ToolInputError } = await import('../src/asisten/alat.js'));
      const { createRiskLoader } = await import('../src/routes/risk.js');
      tools = createTools({
        loadRisk: createRiskLoader({ ...services.risk, rainWarnings: services.rainWarnings }),
        searchPlaces: services.geocode.searchPlaces,
      });
      await syncEarthquakes({
        fetchEvents: async () => ({
          events: [
            quake({
              id: 'bmkg:asisten-1', magnitude: 5.4, depthKm: 12, occurredAt: '2020-03-10T03:30:00Z', lat: -7.2, lon: 107.1,
              props: { wilayah: 'Pusat gempa berada di darat 20 km selatan Kabupaten Uji', dirasakan: 'III Kabupaten Uji', potensi: 'Tidak berpotensi tsunami' },
            }),
            quake({ id: 'bmkg:asisten-2', magnitude: 4.1, depthKm: 30, occurredAt: '2020-03-08T01:00:00Z', lat: 1.5, lon: 125, props: { wilayah: 'Pusat gempa berada di laut 40 km utara Kota Jauh' } }),
            quake({ id: 'bmkg:asisten-lama', magnitude: 6, occurredAt: '2020-01-20T00:00:00Z', lat: -7.2, lon: 107.1 }),
          ],
          errors: [],
        }),
      });
      // Peringatan cuaca yang berlaku pada waktu rujukan, di dalam Kota Hujan.
      await pool.query(`
        INSERT INTO cap_alerts (identifier, event, severity, headline, area_desc, url, sent, effective, expires, utc_offset, geom) VALUES
          ('CAP-ASISTEN', 'Hujan Lebat dan Petir', 'Moderate', 'Hujan Lebat disertai Petir di Provinsi Cuaca', 'Provinsi Cuaca',
           'https://contoh/CAP-ASISTEN.xml', '2020-03-10T04:00:00Z', '2020-03-10T04:10:00Z', '2020-03-10T07:00:00Z', 480,
           ST_Multi(ST_MakeEnvelope(120.2, -5.8, 120.4, -5.6, 4326)));
        INSERT INTO cap_alert_wilayah (identifier, kode) VALUES ('CAP-ASISTEN', '97.01');`);
      // Satu run indikasi untuk 10–13 Mar 2020: Kabupaten Uji Siaga longsor pada 11 Mar.
      const { rows: [run] } = await pool.query(`
        INSERT INTO indikasi_run (started_at, finished_at, rules_version, forecast_from, forecast_to, locations, locations_failed)
        VALUES ('2020-03-09T23:00:00Z', '2020-03-09T23:10:00Z', 'uji', '2020-03-10', '2020-03-13', 2, 0) RETURNING id`);
      const point = 'ST_SetSRID(ST_MakePoint(107, -7), 4326)';
      for (const [kode, hazard, level, reason] of [
        ['99.01', 'hujan', 1, 'hujan 60 mm'],
        ['99.01', 'banjir', 0, 'di luar zona bahaya'],
        ['99.01', 'longsor', 2, 'hujan 60 mm pada hari itu; indeks bahaya tinggi'],
        ['97.01', 'hujan', 0, 'hujan 3 mm'],
        ['97.01', 'banjir', 0, 'hujan 3 mm'],
        ['97.01', 'longsor', 0, 'hujan 3 mm'],
      ]) {
        await pool.query(`INSERT INTO indikasi_wilayah (run_id, kode, hazard, level, peak_date, reason, titik) VALUES ($1, $2, $3, $4, '2020-03-11', $5, ${point})`, [run.id, kode, hazard, level, reason]);
        await pool.query(`INSERT INTO indikasi_hari (run_id, kode, hazard, tanggal, level, hujan_mm, reason, titik) VALUES ($1, $2, $3, '2020-03-11', $4, 60, $5, ${point})`, [run.id, kode, hazard, level, reason]);
      }

      const { createApp } = await import('../src/app.js');
      const settings = { provider: 'gemini', label: 'Google Gemini', apiKey: 'kunci-uji', model: 'model-uji', thinkingLevel: 'LOW', dailyLimit: 2 };
      app = createApp({ services: { ...services, asisten: { settings, model, now: () => now } } }).listen(0);
      url = `http://localhost:${app.address().port}/api/asisten`;
    });

    after(() => app?.close());

    test('gempa terbaru: urut dari yang paling baru, dibatasi rentang, magnitudo, dan jarak', async () => {
      const { data, refs, source } = await tools.run('gempa_terbaru', {}, ctx);
      assert.equal(data.jumlah_dalam_rentang, 2);
      assert.deepEqual(data.gempa.map((g) => g.id), ['bmkg:asisten-1', 'bmkg:asisten-2']);
      assert.deepEqual(data.gempa[0], {
        id: 'bmkg:asisten-1', magnitudo: 5.4, kedalaman_km: 12, waktu: '10 Mar 2020 10.30 WIB', berapa_lama: '1 jam 30 menit lalu',
        lokasi: 'Darat 20 km selatan Kabupaten Uji', dirasakan: 'III Kabupaten Uji', keterangan_bmkg: 'Tidak berpotensi tsunami', lat: -7.2, lon: 107.1,
      });
      assert.match(data.catatan, /Hanya gempa yang dirasakan dan gempa M 5 ke atas/);
      // Kedua gempa ditampilkan, dan yang terbaru juga yang terkuat.
      assert.deepEqual([data.terpotong, data.terkuat_dalam_rentang.id, refs.map((r) => r.id)], [undefined, 'bmkg:asisten-1', ['bmkg:asisten-1', 'bmkg:asisten-2']]);
      assert.deepEqual(refs[0], {
        jenis: 'gempa', id: 'bmkg:asisten-1', judul: 'M 5,4 · Darat 20 km selatan Kabupaten Uji', rincian: '10 Mar 2020 10.30 WIB · kedalaman 12 km', lat: -7.2, lon: 107.1,
      });
      assert.equal(source.name, 'BMKG');

      const near = await tools.run('gempa_terbaru', { lat: '-7', lon: 107, radius_km: 100 }, ctx);
      assert.deepEqual(near.data.gempa.map((g) => [g.id, g.jarak_km]), [['bmkg:asisten-1', 25]]);
      assert.equal(near.data.radius_km, 100);
      // Rentang dibatasi 30 hari, jadi gempa 20 Januari tidak ikut walau diminta 90 hari.
      const strong = await tools.run('gempa_terbaru', { hari: 90, magnitudo_min: 5 }, ctx);
      assert.deepEqual([strong.data.rentang_hari, strong.data.gempa.map((g) => g.id)], [30, ['bmkg:asisten-1']]);
      const none = await tools.run('gempa_terbaru', { hari: 1, magnitudo_min: 7 }, ctx);
      assert.deepEqual([none.data.jumlah_dalam_rentang, none.data.gempa, none.refs, none.data.terkuat_dalam_rentang], [0, [], [], undefined]);
      // Satu gempa saja: gempa itu sendiri yang terkuat, jadi tidak diulang.
      assert.equal(strong.data.terkuat_dalam_rentang, undefined);
      await assert.rejects(tools.run('gempa_terbaru', { lat: 48.8, lon: 2.3 }, ctx), ToolInputError);
      await assert.rejects(tools.run('gempa_terbaru', { lat: -7 }, ctx), /berpasangan/);
    });

    test('gempa terbaru: gempa terkuat dalam rentang ikut dikembalikan walau tidak ditampilkan', async () => {
      // Dua gempa M 6,1 yang lebih lama daripada dua gempa terbaru, di dalam rentang 30 hari.
      await pool.query(`
        INSERT INTO events (id, source, hazard, magnitude, depth_km, occurred_at, props, geom) VALUES
          ('bmkg:asisten-kuat', 'bmkg', 'gempa', 6.1, 20, '2020-02-25T00:00:00Z', '{"wilayah": "150 km BaratDaya KAB-UJI-JABAR"}', ST_SetSRID(ST_MakePoint(99, 2), 4326)),
          ('bmkg:asisten-kuat-lama', 'bmkg', 'gempa', 6.1, 35, '2020-02-20T00:00:00Z', '{"wilayah": "90 km Utara PULAUJAUH-MALUT"}', ST_SetSRID(ST_MakePoint(99, 3), 4326))`);
      try {
        const { data, refs } = await tools.run('gempa_terbaru', { hari: 30, jumlah: 1 }, ctx);
        assert.equal(data.jumlah_dalam_rentang, 4);
        assert.deepEqual(data.gempa.map((g) => g.id), ['bmkg:asisten-1']);
        assert.equal(data.terpotong, 'Hanya 1 gempa terbaru dari 4 gempa dalam rentang ini yang ditampilkan.');
        const top = data.terkuat_dalam_rentang;
        assert.deepEqual([top.id, top.magnitudo, top.kedalaman_km, top.lokasi, top.berapa_lama], ['bmkg:asisten-kuat', 6.1, 20, '150 km BaratDaya KAB-UJI-JABAR', '14 hari lalu']);
        // Lokasi BMKG tanpa spasi dilengkapi nama kab/kotanya; lokasi berupa kalimat tidak.
        assert.equal(top.wilayah_acuan, 'Kabupaten Uji, Provinsi Uji');
        assert.equal(data.gempa[0].wilayah_acuan, undefined);
        // Sama kuat: yang terbaru yang dikembalikan, dan model diberi tahu.
        assert.equal(top.catatan, 'Ada 2 gempa dengan magnitudo ini dalam rentang ini; ini yang terbaru.');
        assert.deepEqual(refs.map((r) => r.id), ['bmkg:asisten-1', 'bmkg:asisten-kuat']);

        // Saringan yang sama berlaku untuk gempa terkuat: di sekitar titik, hanya gempa di sana.
        const near = await tools.run('gempa_terbaru', { hari: 30, lat: -7, lon: 107, radius_km: 100 }, ctx);
        assert.deepEqual([near.data.jumlah_dalam_rentang, near.data.terkuat_dalam_rentang], [1, undefined]);
        // Tujuh hari terakhir tidak memuat gempa M 6,1 itu.
        const week = await tools.run('gempa_terbaru', { jumlah: 1 }, ctx);
        assert.deepEqual([week.data.jumlah_dalam_rentang, week.data.terkuat_dalam_rentang.id, week.data.terkuat_dalam_rentang.catatan], [2, 'bmkg:asisten-1', undefined]);
      } finally {
        await pool.query("DELETE FROM events WHERE id LIKE 'bmkg:asisten-kuat%'");
      }
    });

    test('status gunung api: menurut nama atau yang terdekat dari satu titik', async () => {
      const byName = await tools.run('status_gunung_api', { nama: 'Gunung Uji' }, ctx);
      assert.equal(byName.data.gunung_api.length, 1);
      const [uji] = byName.data.gunung_api;
      assert.equal(uji.kode, 'UJI');
      assert.match(uji.status, /^Level (I|II|III|IV) \((Normal|Waspada|Siaga|Awas)\)$/);
      assert.equal(byName.refs[0].jenis, 'gunung_api');
      assert.equal(byName.source.name, 'PVMBG (MAGMA Indonesia)');
      const total = Object.values(byName.data.jumlah_per_level).reduce((a, b) => a + b, 0);
      assert.equal(total, (await pool.query('SELECT count(*)::int AS n FROM volcanoes')).rows[0].n);

      const near = await tools.run('status_gunung_api', { lat: -7, lon: 107 }, ctx);
      assert.deepEqual([near.data.gunung_api[0].kode, near.data.gunung_api[0].jarak_km], ['UJI', 33]);
      const missing = await tools.run('status_gunung_api', { nama: 'Tidak Ada' }, ctx);
      assert.deepEqual(missing.data.gunung_api, []);
      assert.match(missing.data.petunjuk, /Tidak ada gunung api bernama "Tidak Ada"/);
    });

    test('peringatan cuaca: hanya yang berlaku pada waktu rujukan, menurut titik atau kode wilayah', async () => {
      const national = await tools.run('peringatan_cuaca', {}, ctx);
      assert.equal(national.data.jumlah_berlaku_se_indonesia, 1);
      assert.deepEqual(national.data.peringatan, [
        {
          id: 'CAP-ASISTEN', kejadian: 'Hujan Lebat dan Petir', tingkat: 'Moderate', judul: 'Hujan Lebat disertai Petir di Provinsi Cuaca',
          berlaku_sampai: '10 Mar 2020 15.00 WITA', kab_kota: ['Kota Hujan'], jumlah_kab_kota: 1,
        },
      ]);
      assert.deepEqual(national.refs, [{ jenis: 'peringatan_cuaca', id: 'CAP-ASISTEN', judul: 'Hujan Lebat dan Petir · Kota Hujan', rincian: 'Berlaku sampai 15.00 WITA' }]);

      const ids = async (args, at = ctx) => (await tools.run('peringatan_cuaca', args, at)).data.peringatan.map((a) => a.id);
      assert.deepEqual(await ids({ lat: -5.7, lon: 120.3 }), ['CAP-ASISTEN']);
      assert.deepEqual(await ids({ lat: -5.2, lon: 120.3 }), []);
      assert.deepEqual(await ids({ kode_wilayah: '97.01' }), ['CAP-ASISTEN']);
      assert.deepEqual(await ids({ kode_wilayah: '97' }), ['CAP-ASISTEN']);
      const other = await tools.run('peringatan_cuaca', { kode_wilayah: '97.02' }, ctx);
      assert.deepEqual(other.data.peringatan, []);
      assert.match(other.data.catatan, /bukan jaminan cuaca aman/);
      // Sebelum diterbitkan dan sesudah berakhir, peringatan itu tidak ikut.
      assert.deepEqual(await ids({}, { now: new Date('2020-03-10T03:59:00Z') }), []);
      assert.deepEqual(await ids({}, { now: new Date('2020-03-10T07:00:00Z') }), []);
      await assert.rejects(tools.run('peringatan_cuaca', { kode_wilayah: 'Bandung' }, ctx), /kode_wilayah harus berupa kode/);
    });

    test('indikasi 3 hari: satu wilayah, daftar nasional, dan run yang belum ada', async () => {
      const region = await tools.run('indikasi_3_hari', { kode_wilayah: '99.01' }, ctx);
      assert.equal(region.data.periode, '2020-03-10 sampai 2020-03-12');
      assert.equal(region.data.dihitung, '10 Mar 2020 06.10 WIB');
      assert.match(region.data.catatan, /Bukan peringatan resmi/);
      assert.deepEqual(region.data.wilayah, {
        kode_wilayah: '99.01', nama: 'Kabupaten Uji', provinsi: 'Provinsi Uji',
        hujan_lebat: { level: 'Waspada', alasan: 'hujan 60 mm', puncak: '2020-03-11' },
        banjir: { level: 'Normal' },
        tanah_longsor: { level: 'Siaga', alasan: 'hujan 60 mm pada hari itu; indeks bahaya tinggi', puncak: '2020-03-11' },
      });
      assert.deepEqual(region.refs, [
        { jenis: 'wilayah', id: '99.01', judul: 'Kabupaten Uji · Siaga', rincian: 'Indikasi SIGAP 3 hari · Provinsi Uji', batas: [[-7.5, 106.5], [-6.5, 107.5]] },
      ]);

      const national = await tools.run('indikasi_3_hari', { level_min: 2 }, ctx);
      assert.deepEqual(national.data.jumlah_kab_kota, { Awas: 0, Siaga: 1, Waspada: 0, Normal: 1, 'tanpa data': 0 });
      assert.deepEqual(national.data.wilayah.map((w) => w.kode_wilayah), ['99.01']);
      assert.equal(national.data.cakupan, 'se-Indonesia');
      const flood = await tools.run('indikasi_3_hari', { bahaya: 'banjir' }, ctx);
      assert.deepEqual([flood.data.jumlah_cocok, flood.data.wilayah], [0, []]);
      const province = await tools.run('indikasi_3_hari', { kode_wilayah: '99' }, ctx);
      assert.deepEqual([province.data.cakupan, province.data.wilayah.map((w) => w.nama)], ['provinsi 99', ['Kabupaten Uji']]);
      await assert.rejects(tools.run('indikasi_3_hari', { kode_wilayah: '12.34' }, ctx), /tidak ada di data indikasi/);

      const early = await tools.run('indikasi_3_hari', {}, { now: new Date('2019-01-01T00:00:00Z') });
      assert.match(early.data.error, /belum tersedia/);
      // Lima hari kemudian prakiraan run itu sudah lewat.
      const late = await tools.run('indikasi_3_hari', {}, { now: new Date('2020-03-15T05:00:00Z') });
      assert.match(late.data.error, /sudah lewat/);
    });

    test('cek risiko: ringkasan profil yang sama dengan /api/risk', async () => {
      const { data, refs, source } = await tools.run('cek_risiko', { lat: -7, lon: 107 }, ctx);
      const { body: profile } = await getJson('/risk?lat=-7&lon=107');
      assert.deepEqual(data.lokasi, { kab_kota: 'Kabupaten Uji', provinsi: 'Provinsi Uji', status: 'indonesia', elevasi_m: 120 });
      assert.deepEqual(data.kelas_bahaya_inarisk, [
        { bahaya: 'Gempa bumi', kelas: 'Tinggi' },
        { bahaya: 'Cuaca ekstrem', kelas: 'Rendah' },
        { bahaya: 'Banjir', kelas: 'Tinggi' },
        { bahaya: 'Tanah longsor', kelas: 'di luar zona bahaya' },
        { bahaya: 'Gunung api', kelas: 'tidak diketahui (peta InaRISK gagal dimuat)' },
      ]);
      assert.deepEqual(data.prakiraan_hujan[0], { tanggal: '2026-09-26', mm: 60, peluang_persen: 90, kategori: 'Hujan lebat' });
      assert.deepEqual(data.indikasi_3_hari.map((i) => [i.bahaya, i.level]), profile.indications.map((i) => [{ hujan: 'hujan lebat', banjir: 'banjir', longsor: 'tanah longsor' }[i.hazard], i.label]));
      assert.match(data.cakupan, /satu titik saja, bukan untuk seluruh kabupaten\/kota/);
      assert.match(data.ringkasan_indikasi_sigap, /^Di atas Normal: .*banjir Siaga/);
      assert.equal(data.potensi_gerakan_tanah_bulan_ini_pvmbg, 'Tinggi');
      assert.equal(data.peringatan_hujan_tinggi_bmkg, 'Siaga');
      assert.deepEqual(data.sesar_aktif_terdekat, { nama: 'Uji Fault', jarak_km: profile.nearest_fault.distance_km });
      assert.equal(data.gunung_api_terdekat[0].nama, 'Uji');
      assert.deepEqual(data.saran, profile.recommendations);
      assert.deepEqual(refs, [
        // Peta gunung api gagal dimuat di data uji: tidak boleh terbaca sebagai "tidak ada bahaya".
        { jenis: 'titik', id: '-7.0000,107.0000', judul: 'Kabupaten Uji, Provinsi Uji', rincian: 'Kelas bahaya tinggi: gempa bumi, banjir; sebagian peta belum dapat dimuat', lat: -7, lon: 107 },
      ]);
      const offline = createTools({ loadRisk: async () => ({ ...profile, hazards: profile.hazards.map((h) => ({ ...h, class: null, error: 'timeout' })) }) });
      assert.equal((await offline.run('cek_risiko', { lat: -7, lon: 107 }, ctx)).refs[0].rincian, 'Kelas bahaya belum dapat dimuat');
      assert.ok(!Number.isNaN(Date.parse(source.at)));
      await assert.rejects(tools.run('cek_risiko', {}, ctx), /Cari dulu tempatnya dengan cari_lokasi/);
    });

    test('zona bahaya per kab/kota: luas tiap kelas dan bagiannya dari luas wilayah', async () => {
      await pool.query(`
        INSERT INTO wilayah_bahaya (kode, hazard, rendah_km2, sedang_km2, tinggi_km2) VALUES
          ('99.01', 'longsor', 100, 200, 300.4), ('99.01', 'banjir', 0, 50, 0)
        ON CONFLICT (kode, hazard) DO UPDATE SET rendah_km2 = EXCLUDED.rendah_km2, sedang_km2 = EXCLUDED.sedang_km2, tinggi_km2 = EXCLUDED.tinggi_km2`);
      const { rows: [{ km2 }] } = await pool.query("SELECT ST_Area(geom::geography) / 1e6 AS km2 FROM wilayah WHERE kode = '99.01'");
      const share = (x) => Math.round((x / km2) * 1000) / 10;
      const { data, refs, source } = await tools.run('zona_bahaya_wilayah', { kode_wilayah: '99.01' }, ctx);
      assert.deepEqual(data.wilayah, { kode_wilayah: '99.01', nama: 'Kabupaten Uji', provinsi: 'Provinsi Uji', luas_km2: Math.round(km2) });
      assert.deepEqual(data.zona_rawan, [
        { bahaya: 'banjir', tinggi_km2: 0, sedang_km2: 50, rendah_km2: 0, persen_wilayah_kelas_tinggi: 0, persen_wilayah_kelas_sedang_atau_tinggi: share(50) },
        { bahaya: 'tanah longsor', tinggi_km2: 300.4, sedang_km2: 200, rendah_km2: 100, persen_wilayah_kelas_tinggi: share(300.4), persen_wilayah_kelas_sedang_atau_tinggi: share(500.4) },
      ]);
      assert.match(data.catatan, /bukan kejadian yang sedang berlangsung/);
      assert.deepEqual(refs, [
        { jenis: 'wilayah', id: '99.01', judul: 'Kabupaten Uji', rincian: 'Zona kelas tinggi: banjir 0,0 km² · tanah longsor 300,4 km²', batas: [[-7.5, 106.5], [-6.5, 107.5]] },
      ]);
      assert.deepEqual(source, { name: 'InaRISK BNPB', at: null });
      // Wilayah tanpa hitungan zona, kode provinsi, dan kode yang tidak ada.
      const empty = await tools.run('zona_bahaya_wilayah', { kode_wilayah: '97.02' }, ctx);
      assert.deepEqual([empty.data.zona_rawan, empty.data.petunjuk, empty.refs[0].rincian], [[], 'Luas zona untuk wilayah ini belum dihitung.', 'Luas zona belum dihitung']);
      await assert.rejects(tools.run('zona_bahaya_wilayah', { kode_wilayah: '99' }, ctx), /harus kode kabupaten\/kota/);
      await assert.rejects(tools.run('zona_bahaya_wilayah', { kode_wilayah: '12.34' }, ctx), /tidak ditemukan/);
      await assert.rejects(tools.run('zona_bahaya_wilayah', {}, ctx), /harus kode kabupaten\/kota/);
    });

    test('tempat evakuasi dan hujan terukur', async () => {
      const slope = await tools.run('tempat_evakuasi', { lat: -7.03, lon: 110.03 }, ctx);
      assert.deepEqual(slope.data.tempat_evakuasi.map((f) => [f.nama, f.jenis, f.berada_di_zona_tinggi]), [['Balai Lereng', 'tempat evakuasi', ['longsor']]]);
      assert.match(slope.refs[0].rincian, /^Tempat evakuasi · .+ · di zona longsor tinggi$/);
      assert.match(slope.data.catatan, /tidak dinilai keamanannya/);
      const town = await tools.run('tempat_evakuasi', { lat: -5.7, lon: 120.3 }, ctx);
      assert.deepEqual(town.data.tempat_evakuasi.map((f) => f.nama), ['Masjid Raya', 'Lapangan', 'Sekolah']);
      assert.equal(town.source.name, 'OpenStreetMap');

      const at = { now: new Date('2026-11-11T13:10:00Z') };
      const rain = await tools.run('hujan_terukur', {}, at);
      assert.equal(rain.data.periode, '24 jam sampai 11 Nov 2026 19.00 WIB');
      // Kualanamu baru punya 6 jam laporan, jadi belum dihitung.
      assert.deepEqual(rain.data.stasiun, [{ nama: 'Fatmawati Soekarno', hujan_mm: 102, kategori: 'Hujan sangat lebat' }]);
      assert.deepEqual(rain.refs[0], { jenis: 'stasiun', id: '96253', judul: 'Fatmawati Soekarno · 102,0 mm', rincian: '24 jam sampai 11 Nov 2026 19.00 WIB', lat: -3.8833, lon: 102.3333 });
      const near = await tools.run('hujan_terukur', { lat: -3.8, lon: 102.3 }, at);
      assert.deepEqual([near.data.stasiun[0].nama, near.data.stasiun[0].jarak_km], ['Fatmawati Soekarno', 10]);
      // Dua hari tanpa laporan sama sekali (waktu rujukan jauh sesudah data terakhir).
      assert.match((await tools.run('hujan_terukur', {}, { now: new Date('2030-01-01T00:00:00Z') })).data.error, /Belum ada laporan hujan 24 jam/);
    });

    test('cari lokasi: nama wilayah di awal kata lebih dulu, tempat OSM dilengkapi kab/kotanya', async () => {
      const { data } = await tools.run('cari_lokasi', { nama: 'Uji' }, ctx);
      assert.deepEqual(data.kandidat.map((k) => [k.nama, k.jenis, k.kode_wilayah]), [
        ['Provinsi Uji', 'provinsi', '99'],
        ['Kabupaten Uji', 'kabupaten', '99.01'],
        ['OSM uji', 'suburb', '99.01'],
      ]);
      assert.deepEqual(data.kandidat[1], { nama: 'Kabupaten Uji', jenis: 'kabupaten', kode_wilayah: '99.01', provinsi: 'Provinsi Uji', lat: -7, lon: 107 });
      assert.equal(data.kandidat[2].kab_kota, 'Kabupaten Uji');

      placesShouldFail = true;
      const offline = await tools.run('cari_lokasi', { nama: 'Kota Hujan' }, ctx);
      placesShouldFail = false;
      assert.deepEqual(offline.data.kandidat.map((k) => k.nama), ['Kota Hujan']);
      assert.match(offline.data.catatan, /OpenStreetMap sedang tidak tersedia/);
      await assert.rejects(tools.run('cari_lokasi', { nama: ' ' }, ctx), /nama harus diisi/);
    });

    test('tampilkan di peta dan panduan', async () => {
      const region = await tools.run('tampilkan_di_peta', { jenis: 'wilayah', id: '99.01' }, ctx);
      assert.deepEqual(region.action, { jenis: 'wilayah', id: '99.01', tingkat: 'kabupaten', label: 'Kabupaten Uji', batas: [[-7.5, 106.5], [-6.5, 107.5]] });
      const quakeAction = await tools.run('tampilkan_di_peta', { jenis: 'gempa', id: 'bmkg:asisten-1' }, ctx);
      assert.deepEqual(quakeAction.action, { jenis: 'gempa', id: 'bmkg:asisten-1', lat: -7.2, lon: 107.1, label: 'Gempa M 5,4 · Darat 20 km selatan Kabupaten Uji' });
      assert.deepEqual((await tools.run('tampilkan_di_peta', { jenis: 'gunung_api', id: 'UJI' }, ctx)).action, { jenis: 'gunung_api', id: 'UJI', lat: -7.3, lon: 107, label: 'Gunung Uji' });
      assert.deepEqual((await tools.run('tampilkan_di_peta', { jenis: 'peringatan_cuaca', id: 'CAP-ASISTEN' }, ctx)).action.batas, [[-5.8, 120.2], [-5.6, 120.4]]);
      assert.deepEqual((await tools.run('tampilkan_di_peta', { jenis: 'titik', lat: -6.8, lon: 107.6, label: 'Lembang' }, ctx)).action, { jenis: 'titik', lat: -6.8, lon: 107.6, label: 'Lembang' });
      await assert.rejects(tools.run('tampilkan_di_peta', { jenis: 'gempa', id: 'bmkg:tidak-ada' }, ctx), /tidak ditemukan/);
      await assert.rejects(tools.run('tampilkan_di_peta', { jenis: 'gempa' }, ctx), /id harus diisi/);
      await assert.rejects(tools.run('tampilkan_di_peta', { jenis: 'titik', lat: 40, lon: -74 }, ctx), /di luar kawasan Indonesia/);
      await assert.rejects(tools.run('tampilkan_di_peta', { jenis: 'planet', id: 'x' }, ctx), /jenis harus salah satu/);

      const quakeTips = await tools.run('panduan', { bahaya: 'gempa' }, ctx);
      assert.match(quakeTips.data.saran_sigap, /^Gempa bumi: kenali tempat berlindung/);
      assert.equal(quakeTips.data.nomor_darurat[112], 'panggilan darurat terpadu');
      const tsunami = await tools.run('panduan', { bahaya: 'tsunami' }, ctx);
      assert.equal(tsunami.data.saran_sigap, null);
      assert.match(tsunami.data.catatan, /belum punya teks saran/);
      await assert.rejects(tools.run('panduan', { bahaya: 'meteor' }, ctx), /bahaya harus salah satu/);
    });

    test('endpoint: jawaban mengalir tanpa kompresi, dicatat, dan dibatasi per hari', async () => {
      const ask = (text) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pesan: [{ peran: 'pengguna', isi: text }] }) });
      const usage = { input: 500, output: 40, thinking: 10 };
      steps.push(
        { text: '', calls: [{ id: null, name: 'gempa_terbaru', args: { jumlah: 1 } }, { id: null, name: 'tampilkan_di_peta', args: { jenis: 'gempa', id: 'bmkg:asisten-1' } }], stop: 'alat', usage },
        { text: 'Gempa terakhir M 5,4 di selatan Kabupaten Uji menurut BMKG.', calls: [], stop: 'selesai', usage },
      );
      assert.deepEqual(await (await fetch(url)).json(), { aktif: true, penyedia: 'Google Gemini', model: 'model-uji', maks_karakter: 500 });
      // Aplikasi tanpa pengaturan asisten (seperti server tanpa kunci): mati.
      assert.deepEqual(await (await fetch(`${baseUrl}/asisten`)).json(), { aktif: false });

      const res = await ask('gempa terakhir di mana?');
      assert.equal(res.status, 200);
      // Aliran kejadian tidak boleh dikompresi, supaya tiap kejadian langsung terkirim.
      assert.equal(res.headers.get('content-encoding'), null);
      const events = (await res.text())
        .split('\n\n')
        .filter((block) => block.startsWith('event:'))
        .map((block) => [/^event: (.+)$/m.exec(block)[1], JSON.parse(/^data: (.+)$/m.exec(block)[1])]);
      assert.deepEqual(events.map(([event]) => event).sort(), ['aksi', 'rujukan', 'selesai', 'status', 'status', 'status', 'teks']);
      const rujukan = events.find(([event]) => event === 'rujukan')[1];
      assert.deepEqual([rujukan.alat, rujukan.sumber, rujukan.daftar.map((r) => r.id)], ['gempa_terbaru', 'BMKG', ['bmkg:asisten-1']]);
      assert.deepEqual(events.find(([event]) => event === 'aksi')[1], { jenis: 'gempa', id: 'bmkg:asisten-1', lat: -7.2, lon: 107.1, label: 'Gempa M 5,4 · Darat 20 km selatan Kabupaten Uji' });
      assert.deepEqual(events.find(([event]) => event === 'teks')[1], { isi: 'Gempa terakhir M 5,4 di selatan Kabupaten Uji menurut BMKG.' });

      const logged = async () => (await pool.query('SELECT model, status, putaran, alat, token_masuk, token_keluar, token_pikir FROM asisten_log ORDER BY id')).rows;
      // Catatan disimpan sesudah jawaban selesai dikirim; tunggu sebentar.
      for (let i = 0; i < 50 && (await logged()).length < 1; i++) await new Promise((resolve) => setTimeout(resolve, 20));
      assert.deepEqual(await logged(), [
        { model: 'model-uji', status: 'ok', putaran: 2, alat: ['gempa_terbaru', 'tampilkan_di_peta'], token_masuk: 1000, token_keluar: 80, token_pikir: 20 },
      ]);
      const { rows: columns } = await pool.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'asisten_log'");
      // Isi pertanyaan, jawaban, dan alamat IP tidak punya kolom.
      assert.deepEqual(columns.map((c) => c.column_name).sort(), [
        'alat', 'created_at', 'id', 'model', 'ms_alat', 'ms_model', 'ms_total', 'prompt_versi', 'putaran', 'status', 'token_keluar', 'token_masuk', 'token_pikir',
      ]);

      // Batas harian dihitung pada hari waktu rujukan (2020); baris tadi bertanggal
      // hari ini, jadi belum terhitung. Dua baris pada hari itu menghabiskan kuotanya.
      await pool.query(`
        INSERT INTO asisten_log (created_at, model, prompt_versi, status, putaran, ms_total)
        VALUES ('2020-03-10T00:00:01Z', 'model-uji', 'x', 'ok', 1, 10), ('2020-03-10T04:59:00Z', 'model-uji', 'x', 'ok', 1, 10), ('2020-03-09T23:59:59Z', 'model-uji', 'x', 'ok', 1, 10)`);
      const blocked = await ask('satu lagi');
      assert.equal(blocked.status, 429);
      assert.match((await blocked.json()).error, /Kuota pertanyaan asisten hari ini sudah habis/);
    });
  });
  describe('sintesis: kerentanan dasar membedakan nol terukur, kelas tinggi yang sangat sempit, dan data yang belum ada', () => {
    // Enam kab/kota persegi 0,1° pada lintang yang sama (luasnya sama, ±123 km²), dengan
    // ringkasan hitung sel utuh yang ditulis langsung ke wilayah_bahaya. Jawaban
    // /api/sintesis disimpan 60 detik, jadi semua baris dipasang sebelum permintaan pertama.
    let kerentanan;
    let luas;

    before(async () => {
      const square = (w) => `ST_Multi(ST_MakeEnvelope(${w}, 2, ${w + 0.1}, 2.1, 4326))`;
      const point = (w) => `ST_SetSRID(ST_MakePoint(${w + 0.05}, 2.05), 4326)`;
      await pool.query(`
        INSERT INTO wilayah (kode, nama, tingkat, induk_kode, titik, geom) VALUES
          ('95', 'Provinsi Lima', 'provinsi', NULL, ${point(130.3)}, ST_Multi(ST_MakeEnvelope(130, 1.9, 130.7, 2.2, 4326))),
          ('95.01', 'Kabupaten Sangat Sempit', 'kabupaten', '95', ${point(130)}, ${square(130)}),
          ('95.02', 'Kabupaten Nol', 'kabupaten', '95', ${point(130.1)}, ${square(130.1)}),
          ('95.03', 'Kabupaten Satu Bahaya', 'kabupaten', '95', ${point(130.2)}, ${square(130.2)}),
          ('95.04', 'Kabupaten Tanpa Baris', 'kabupaten', '95', ${point(130.3)}, ${square(130.3)}),
          ('95.05', 'Kabupaten Biasa', 'kabupaten', '95', ${point(130.4)}, ${square(130.4)}),
          ('95.06', 'Kabupaten Batas', 'kabupaten', '95', ${point(130.5)}, ${square(130.5)})`);
      await pool.query(`
        INSERT INTO wilayah_bahaya (kode, hazard, rendah_km2, sedang_km2, tinggi_km2) VALUES
          ('95.01', 'banjir', 10, 20, 30), ('95.01', 'longsor', 40, 20, 0.05),
          ('95.02', 'banjir', 10, 20, 0), ('95.02', 'longsor', 0, 0, 0),
          ('95.03', 'banjir', 10, 20, 30),
          ('95.05', 'banjir', 10, 20, 30), ('95.05', 'longsor', 10, 20, 55.5),
          ('95.06', 'banjir', 0, 0, 0.06), ('95.06', 'longsor', 0, 0, 0.07)`);
      ({ rows: [{ km2: luas }] } = await pool.query("SELECT ST_Area(geom::geography) / 1e6 AS km2 FROM wilayah WHERE kode = '95.01'"));
      const { status, body } = await getJson('/sintesis');
      assert.equal(status, 200);
      kerentanan = Object.fromEntries(body.regions.map((r) => [r.kode, r.kerentanan]));
    });

    // Wilayah uji ini tidak ikut ke blok berikutnya (baris wilayah_bahaya terhapus bersamanya).
    after(() => pool.query("DELETE FROM wilayah WHERE kode LIKE '95%'"));

    const bagian = (km2) => Math.round(((100 * km2) / luas) * 10) / 10;

    test('persen lama tetap ada dengan nilai yang sama, dan luas kelas tinggi ikut dikirim', () => {
      assert.ok(luas > 120 && luas < 126, `luas wilayah uji ${luas}`);
      assert.deepEqual(kerentanan['95.05'], { banjir_tinggi_pct: bagian(30), longsor_tinggi_pct: bagian(55.5), banjir_tinggi_km2: 30, longsor_tinggi_km2: 55.5 });
      assert.ok(kerentanan['95.05'].banjir_tinggi_pct > 24 && kerentanan['95.05'].banjir_tinggi_pct < 25);
    });

    test('kelas tinggi yang ada tetapi di bawah 0,05% luas wilayah: persen 0, luasnya tetap positif', () => {
      const k = kerentanan['95.01'];
      assert.ok((100 * 0.05) / luas < 0.05, 'bagian sebenarnya di bawah 0,05%');
      assert.deepEqual([k.longsor_tinggi_pct, k.longsor_tinggi_km2], [0, 0.05]);
      assert.deepEqual([k.banjir_tinggi_pct, k.banjir_tinggi_km2], [bagian(30), 30]);
    });

    test('nol terukur: barisnya ada, persen 0 dan luas 0', () => {
      assert.deepEqual(kerentanan['95.02'], { banjir_tinggi_pct: 0, longsor_tinggi_pct: 0, banjir_tinggi_km2: 0, longsor_tinggi_km2: 0 });
    });

    test('data yang belum ada: satu bahaya tanpa baris menjadi null, kab/kota tanpa baris tidak punya kerentanan', () => {
      assert.deepEqual(kerentanan['95.03'], { banjir_tinggi_pct: bagian(30), longsor_tinggi_pct: null, banjir_tinggi_km2: 30, longsor_tinggi_km2: null });
      assert.equal(kerentanan['95.04'], null);
      // Kab/kota dari blok lain yang tidak punya baris wilayah_bahaya juga null, bukan nol.
      assert.equal(kerentanan['97.02'], null);
    });

    test('di sekitar batas pembulatan satu desimal: sedikit di bawah 0,05% menjadi 0, sedikit di atasnya 0,1', () => {
      const k = kerentanan['95.06'];
      const [bawah, atas] = [(100 * 0.06) / luas, (100 * 0.07) / luas];
      assert.ok(bawah > 0.045 && bawah < 0.05 && atas > 0.05 && atas < 0.06, `bagian ${bawah} dan ${atas}`);
      assert.deepEqual([k.banjir_tinggi_pct, k.banjir_tinggi_km2], [0, 0.06]);
      assert.deepEqual([k.longsor_tinggi_pct, k.longsor_tinggi_km2], [0.1, 0.07]);
    });

    test('luas kelas tinggi tidak pernah nol selagi barisnya di atas nol, di semua kab/kota', async () => {
      const { rows } = await pool.query('SELECT kode, hazard, tinggi_km2 FROM wilayah_bahaya');
      assert.ok(rows.length >= 9);
      for (const row of rows) {
        const dikirim = kerentanan[row.kode]?.[`${row.hazard}_tinggi_km2`];
        assert.equal(dikirim > 0, row.tinggi_km2 > 0, `${row.kode} ${row.hazard}: tersimpan ${row.tinggi_km2}, dikirim ${dikirim}`);
        assert.equal(dikirim, row.tinggi_km2, `${row.kode} ${row.hazard}`);
      }
    });
  });

  describe('analisis wilayah: kelas bahaya dipotong di batas kab/kota', () => {
    // Kabupaten Potong = persegi 0,1° × 0,1° (120,0..120,1; −3,1..−3,0). Rasternya
    // sengaja digeser setengah sel (kiri atas 119,9975; −2,9975), jadi sel di tepi
    // barat dan utara terpotong garis batas. Longsor: kolom 1–10 tinggi, kolom 11–14
    // sedang. Banjir: kolom 6–12 tinggi. Lebar tiap jalur terhadap wilayah:
    //   longsor tinggi 120,0000–120,0475 = 47,5%; sedang 120,0475–120,0675 = 20%;
    //   tanpa kelas 120,0675–120,1 = 32,5%; banjir tinggi 120,0225–120,0575 = 35%;
    //   irisan dua kelas tinggi 120,0225–120,0475 = 25%; gabungan 57,5%.
    // Semua jalur membentang di rentang lintang yang sama, jadi luas geodesiknya
    // sebanding dengan lebarnya dalam derajat.
    const dekat = (nilai, harapan, toleransi, pesan) => assert.ok(Math.abs(nilai - harapan) <= toleransi, `${pesan}: ${nilai} (harapan ${harapan} ± ${toleransi})`);
    let rulesVersion;

    before(async () => {
      ({ RULES_VERSION: rulesVersion } = await import('../src/lib/warning-rules.js'));
      outlookToday = '2026-09-29';
      analysisNow = new Date('2026-09-29T03:00:00Z');
      const square = (w, s, e, n) => `ST_Multi(ST_MakeEnvelope(${w}, ${s}, ${e}, ${n}, 4326))`;
      const point = (lon, lat) => `ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)`;
      await pool.query(`
        INSERT INTO wilayah (kode, nama, tingkat, induk_kode, titik, geom) VALUES
          ('96', 'Provinsi Tiga', 'provinsi', NULL, ${point(120.5, -3.5)}, ${square(119.5, -4, 121.5, -2.5)}),
          ('96.01', 'Kabupaten Potong', 'kabupaten', '96', ${point(120.05, -3.05)}, ${square(120, -3.1, 120.1, -3)}),
          ('96.02', 'Kota Tanpa Kelas', 'kota', '96', ${point(121.05, -3.05)}, ${square(121, -3.1, 121.1, -3)}),
          ('96.03', 'Kota Tiga Bidang', 'kota', '96', ${point(120.145, -3.05)}, ${square(120.1, -3.1, 120.19, -3)})`);
      const kosong = "ST_AddBand(ST_MakeEmptyRaster(40, 40, 119.9975, -2.9975, 0.005, -0.005, 0, 0, 4326), '8BUI'::text, 0, 0)";
      // Kota Tiga Bidang (120,10..120,19), di luar Kabupaten Potong: tiga bidang kelas
      // tinggi. A = kolom 23–26 baris 5–10 (24 sel), B = kolom 31–32 baris 15–17 (6 sel),
      // C = satu sel di kolom 27 baris 11, yang hanya bertemu A di sudutnya dan karena
      // itu dihitung sebagai bidang tersendiri.
      const tigaBidang = (rast) => `ST_SetValues(ST_SetValues(ST_SetValues(${rast}, 1, 23, 5, 4, 6, 3), 1, 31, 15, 2, 3, 3), 1, 27, 11, 1, 1, 3)`;
      await pool.query(`
        INSERT INTO bahaya_raster (hazard, rast) VALUES
          ('longsor', ${tigaBidang(`ST_SetValues(ST_SetValues(${kosong}, 1, 1, 1, 10, 40, 3), 1, 11, 1, 4, 40, 2)`)}),
          ('banjir', ST_SetValues(${kosong}, 1, 6, 1, 7, 40, 3))`);
      // Ringkasan hitung sel utuh yang sengaja melebihi luas wilayah (±122,9 km²).
      await pool.query("INSERT INTO wilayah_bahaya (kode, hazard, rendah_km2, sedang_km2, tinggi_km2) VALUES ('96.01', 'longsor', 0, 30, 100)");
      await pool.query(`
        INSERT INTO events (id, source, hazard, occurred_at, props, geom) VALUES
          ('uji:aw-1', 'pvmbg', 'longsor', '2021-02-03T00:00:00Z', '{"tanggal":"2021-02-03","presisi_tanggal":"hari","kecamatan":"Lereng","desa":"Batu","tipe":"Longsoran","sumber":"pvmbg-lapangan"}', ${point(120.02, -3.05)}),
          ('uji:aw-2', 'pvmbg', 'longsor', '2021-11-01T00:00:00Z', '{"tanggal":"2021-11-01","presisi_tanggal":"bulan","kecamatan":"LERENG"}', ${point(120.09, -3.05)}),
          ('uji:aw-3', 'pvmbg', 'longsor', '2019-01-01T00:00:00Z', '{"tanggal":"2019-01-01","presisi_tanggal":"tahun","kecamatan":"B"}', ${point(120, -3.02)}),
          ('uji:aw-4', 'pvmbg', 'longsor', '2022-05-05T00:00:00Z', '{"tanggal":"2022-05-05","presisi_tanggal":"hari"}', ${point(120.3, -3.05)})`);
      await pool.query(`
        INSERT INTO facilities (id, category, name, geom) VALUES
          ('uji:aw-f1', 'rumah_sakit', 'RS Uji Potong', ${point(120.02, -3.05)}),
          ('uji:aw-f2', 'evakuasi', 'Lapangan Uji Potong', ${point(120.09, -3.03)})`);
      await pool.query(`
        INSERT INTO titik_pantau (kode, hazard, urutan, kelas, piksel, geom) VALUES
          ('96.01', 'longsor', 1, 3, 100, ${point(120.02, -3.05)}),
          ('96.01', 'acuan', 1, 0, 0, ${point(120.05, -3.05)})`);

      // Run indikasi terbaru hanya memuat Kabupaten Potong. Alasan ditulis dalam
      // bentuk yang disimpan aturan bersama, supaya uraiannya bisa diuji.
      const { rows } = await pool.query(
        `INSERT INTO indikasi_run (started_at, finished_at, rules_version, forecast_from, forecast_to, locations, locations_failed)
         VALUES ('2026-09-29T00:00:00Z', '2026-09-29T00:10:00Z', $1, '2026-09-29', '2026-10-02', 1, 0) RETURNING id`,
        [rulesVersion],
      );
      const run = rows[0].id;
      const alasan = (hari, sebelum, teks) => `hujan ${hari} mm pada hari itu dan ${sebelum} mm dalam dua hari sebelumnya (${teks}); zona bahaya tinggi (InaRISK)`;
      const titik = point(120.02, -3.05);
      await pool.query(
        `INSERT INTO indikasi_wilayah (run_id, kode, hazard, level, peak_date, reason, titik) VALUES
           ($1, '96.01', 'hujan', 0, '2026-09-30', 'hujan tertinggi 40 mm/hari (hujan sedang)', ${titik}),
           ($1, '96.01', 'banjir', 0, '2026-09-30', 'lokasi di luar zona bahaya InaRISK', ${titik}),
           ($1, '96.01', 'longsor', 2, '2026-09-30', $2, ${titik})`,
        [run, alasan('40', '50', 'pemicu hujan tingkat 2 dari 3')],
      );
      await pool.query(
        `INSERT INTO indikasi_hari (run_id, kode, hazard, tanggal, level, hujan_mm, reason, titik) VALUES
           ($1, '96.01', 'longsor', '2026-09-29', 0, 5, $2, ${titik}),
           ($1, '96.01', 'longsor', '2026-09-30', 2, 40, $3, ${titik}),
           ($1, '96.01', 'longsor', '2026-10-01', 1, 25.9, $4, ${titik}),
           ($1, '96.01', 'hujan', '2026-09-30', 0, 40, 'hujan 40 mm/hari (hujan sedang)', ${titik})`,
        [run, alasan('5', '0', 'di bawah ambang pemicu'), alasan('40', '50', 'pemicu hujan tingkat 2 dari 3'), alasan('25,9', '45', 'pemicu hujan tingkat 1 dari 3')],
      );
    });

    test('luas tiap kelas mengikuti potongan di batas dan berjumlah tepat seluas wilayah', async () => {
      const { status, body } = await getJson('/analisis-wilayah/96.01?bahaya=longsor');
      assert.equal(status, 200);
      assert.deepEqual(
        [body.wilayah.kode, body.wilayah.nama, body.wilayah.tingkat, body.wilayah.provinsi, body.wilayah.bagian, body.wilayah.bbox],
        ['96.01', 'Kabupaten Potong', 'kabupaten', { kode: '96', nama: 'Provinsi Tiga' }, 1, [120, -3.1, 120.1, -3]],
      );
      // Persegi 0,1° di lintang −3,05°: ±11,1 km × ±11,06 km.
      dekat(body.wilayah.luas_km2, 122.9, 0.5, 'luas wilayah');
      const { bahaya } = body;
      assert.deepEqual([bahaya.id, bahaya.status, bahaya.metode, bahaya.resolusi_m], ['longsor', 'ada', 'potong_sel_di_batas', 550]);
      const persen = Object.fromEntries(bahaya.kelas.map((k) => [k.id, k.persen_wilayah]));
      dekat(persen.tinggi, 47.5, 0.05, 'persen tinggi');
      dekat(persen.sedang, 20, 0.05, 'persen sedang');
      assert.equal(persen.rendah, 0);
      dekat(bahaya.tanpa_kelas_persen, 32.5, 0.05, 'persen tanpa kelas');
      // Tidak ada luas yang hilang atau terhitung dua kali di garis batas.
      const jumlah = bahaya.kelas.reduce((total, k) => total + k.luas_km2, 0) + bahaya.tanpa_kelas_km2;
      dekat(jumlah, body.wilayah.luas_km2, 0.001, 'jumlah luas kelas dan tanpa kelas');
      dekat(bahaya.berkelas_persen + bahaya.tanpa_kelas_persen, 100, 0.01, 'jumlah persen');
      assert.equal(body.dibuat_pada, '2026-09-29T03:00:00.000Z');
    });

    test('ringkasan hitung sel utuh yang melebihi luas wilayah ditandai, tidak diubah', async () => {
      const { body } = await getJson('/analisis-wilayah/96.01?bahaya=longsor');
      const tersimpan = body.bahaya.ringkasan_tersimpan;
      assert.deepEqual([tersimpan.metode, tersimpan.tinggi_km2, tersimpan.sedang_km2, tersimpan.berkelas_km2, tersimpan.melebihi_wilayah], ['hitung_sel_utuh', 100, 30, 130, true]);
      assert.ok(tersimpan.selisih_wilayah_km2 < 0);
      assert.ok(body.kualitas.some((k) => k.jenis === 'ringkasan_melebihi'));
      const { rows } = await pool.query("SELECT tinggi_km2 FROM wilayah_bahaya WHERE kode = '96.01' AND hazard = 'longsor'");
      assert.equal(rows[0].tinggi_km2, 100);
    });

    test('ringkasan dan titik pantau hasil seed terpisah memperbarui cache tanpa mengubah versi raster', async () => {
      const baca = async () => (await getJson('/analisis-wilayah/96.01?bahaya=longsor')).body;
      const versi = async () => (await pool.query('SELECT revisi, raster FROM versi_peta')).rows[0];
      const awal = await versi();
      assert.equal((await baca()).bahaya.ringkasan_tersimpan.tinggi_km2, 100);
      try {
        await pool.query("UPDATE wilayah_bahaya SET tinggi_km2 = 101 WHERE kode = '96.01' AND hazard = 'longsor'");
        assert.equal((await baca()).bahaya.ringkasan_tersimpan.tinggi_km2, 101);
        const zona = await versi();
        await pool.query("UPDATE titik_pantau SET kelas = kelas WHERE kode = '96.01'");
        const pantau = await versi();
        assert.notEqual(pantau.revisi, zona.revisi);
        assert.equal(pantau.raster, awal.raster);
      } finally {
        await pool.query("UPDATE wilayah_bahaya SET tinggi_km2 = 100 WHERE kode = '96.01' AND hazard = 'longsor'");
      }
    });

    test('catatan longsor: titik di garis batas ikut, titik di luar tidak, kelas dari raster yang sama', async () => {
      const { body } = await getJson('/analisis-wilayah/96.01?bahaya=longsor');
      const { riwayat } = body;
      assert.deepEqual([riwayat.status, riwayat.jumlah, riwayat.rentang], ['ada', 3, { awal: '2019-01-01', akhir: '2021-11-01' }]);
      assert.deepEqual(riwayat.per_kelas, { rendah: 0, sedang: 0, tinggi: 2, tanpa_nilai: 1 });
      assert.deepEqual(riwayat.per_tahun, [{ tahun: 2019, jumlah: 1 }, { tahun: 2021, jumlah: 2 }]);
      // Catatan yang hanya mencatat tahun tidak ikut pola bulanan.
      assert.deepEqual([riwayat.per_bulan[1], riwayat.per_bulan[10], riwayat.per_bulan[0], riwayat.tanpa_bulan], [1, 1, 0, 1]);
      // Ejaan kecamatan disamakan; nama yang terpotong ("B") tidak ikut.
      assert.deepEqual(riwayat.per_kecamatan, [{ nama: 'Lereng', jumlah: 2 }]);
      const tinggi = riwayat.banding_luas.find((b) => b.kelas === 'tinggi');
      assert.equal(tinggi.catatan, 2);
      dekat(tinggi.persen_luas, 47.5, 0.1, 'persen luas kelas tinggi');
      assert.ok(tinggi.selang95_persen[0] < tinggi.persen_catatan && tinggi.persen_catatan < tinggi.selang95_persen[1]);
      assert.ok(riwayat.inventaris.jumlah >= 4);
      assert.ok(riwayat.nasional === null || riwayat.nasional.jumlah >= 4);
    });

    test('fasilitas, titik pantau, dan peta berasal dari hitungan yang sama', async () => {
      const { body } = await getJson('/analisis-wilayah/96.01?bahaya=longsor');
      assert.deepEqual([body.fasilitas.status, body.fasilitas.jumlah, body.fasilitas.di_kelas_tinggi], ['ada', 2, 1]);
      assert.deepEqual(body.fasilitas.per_kategori.map((k) => [k.kategori, k.jumlah, k.tinggi, k.tanpa_kelas]), [['evakuasi', 1, 0, 1], ['rumah_sakit', 1, 1, 0]]);
      assert.equal(body.titik_pantau.jumlah, 1);

      const peta = await getJson('/analisis-wilayah/96.01/peta?bahaya=longsor');
      assert.equal(peta.status, 200);
      assert.deepEqual(peta.body.kelas.features.map((f) => f.properties.kelas).sort(), ['sedang', 'tanpa_kelas', 'tinggi']);
      // Luas di peta sama dengan luas di ringkasan, kelas demi kelas.
      const luasPeta = Object.fromEntries(peta.body.kelas.features.map((f) => [f.properties.kelas, f.properties.luas_km2]));
      assert.equal(luasPeta.tinggi, body.bahaya.kelas.find((k) => k.id === 'tinggi').luas_km2);
      assert.equal(luasPeta.tanpa_kelas, body.bahaya.tanpa_kelas_km2);
      // Poligon kelas tinggi berhenti tepat di batas barat wilayah (bujur 120), bukan di tepi sel (119,9975).
      const { geometry } = peta.body.kelas.features.find((f) => f.properties.kelas === 'tinggi');
      const bujur = geometry.coordinates.flat(geometry.type === 'Polygon' ? 1 : 2).map(([lon]) => lon);
      assert.equal(Math.min(...bujur), 120);
      dekat(Math.max(...bujur), 120.0475, 1e-6, 'tepi timur kelas tinggi');
      assert.deepEqual(peta.body.catatan.features.map((f) => f.properties.id).sort(), ['uji:aw-1', 'uji:aw-2', 'uji:aw-3']);
      assert.equal(peta.body.titik_pantau.features.length, 2);
      assert.deepEqual([peta.body.batas.properties.kode, peta.body.provinsi.properties.nama], ['96.01', 'Provinsi Tiga']);
    });

    test('raster lengkap tanpa sel kelas tinggi tetap menghasilkan luas nol yang sah', async () => {
      const { body } = await getJson('/analisis-wilayah/96.02/tumpang-tindih');
      assert.equal(body.status, 'ada');
      for (const k of ['banjir_tinggi', 'longsor_tinggi', 'irisan', 'gabungan']) assert.equal(body[k].luas_km2, 0);
    });

    test('gabungan kelas tinggi banjir dan longsor dihitung sebagai luas unik, bukan jumlah dua persen', async () => {
      const { status, body } = await getJson('/analisis-wilayah/96.01/tumpang-tindih');
      assert.equal(status, 200);
      dekat(body.longsor_tinggi.persen_wilayah, 47.5, 0.05, 'longsor tinggi');
      dekat(body.banjir_tinggi.persen_wilayah, 35, 0.05, 'banjir tinggi');
      dekat(body.irisan.persen_wilayah, 25, 0.05, 'irisan');
      dekat(body.gabungan.persen_wilayah, 57.5, 0.05, 'gabungan');
      // Menjumlahkan dua persen (82,5%) akan menghitung irisan dua kali.
      assert.ok(body.gabungan.persen_wilayah < body.longsor_tinggi.persen_wilayah + body.banjir_tinggi.persen_wilayah - 20);
      dekat(body.gabungan.luas_km2, body.banjir_tinggi.luas_km2 + body.longsor_tinggi.luas_km2 - body.irisan.luas_km2, 0.001, 'gabungan = A + B − irisan');
    });

    test('indikasi memakai run dan jendela hari yang sama dengan /api/outlook, dengan uraian hitungan', async () => {
      const [{ body }, outlook] = await Promise.all([getJson('/analisis-wilayah/96.01?bahaya=longsor'), getJson('/outlook')]);
      const { indikasi } = body;
      assert.deepEqual([indikasi.status, indikasi.level, indikasi.label, indikasi.puncak], ['ada', 2, 'Siaga', '2026-09-30']);
      assert.equal(indikasi.run.id, outlook.body.run.id);
      assert.deepEqual(indikasi.periode, { dari: outlook.body.window.from, sampai: outlook.body.window.to });
      assert.deepEqual(indikasi.hari.map((h) => [h.tanggal, h.level, h.hujan_mm]), [['2026-09-29', 0, 5], ['2026-09-30', 2, 40], ['2026-10-01', 1, 25.9]]);
      const puncak = indikasi.hari[1].uraian;
      assert.deepEqual([puncak.hujan_hari_mm, puncak.hujan_dua_hari_mm, puncak.tingkat_pemicu, puncak.kelas_zona, puncak.cocok], [40, 50, 2, 'tinggi', true]);
      assert.equal(indikasi.aturan.versi, rulesVersion);
      assert.equal(indikasi.aturan.ambang.length, 3);
      // Jejak 30 hari berakhir hari ini (WIB): hanya tanggal yang punya run tersimpan.
      assert.deepEqual([body.jejak_indikasi.sampai, body.jejak_indikasi.jumlah_hari], ['2026-09-29', 30]);
      assert.deepEqual(body.jejak_indikasi.hari, [{ tanggal: '2026-09-29', level: 0, hujan_mm: 5, rules_version: rulesVersion }]);
    });

    test('banjir tidak meminjam arsip longsor; wilayah tanpa sel berkelas tidak disebut aman', async () => {
      const banjir = await getJson('/analisis-wilayah/96.01?bahaya=banjir');
      assert.deepEqual([banjir.body.riwayat.status, banjir.body.riwayat.jumlah], ['tanpa_inventaris', null]);
      dekat(banjir.body.bahaya.kelas.find((k) => k.id === 'tinggi').persen_wilayah, 35, 0.05, 'banjir tinggi');
      assert.equal(banjir.body.bahaya.ringkasan_tersimpan, null);

      const kosong = await getJson('/analisis-wilayah/96.02?bahaya=longsor');
      assert.equal(kosong.status, 200);
      assert.deepEqual([kosong.body.bahaya.status, kosong.body.bahaya.berkelas_km2, kosong.body.bahaya.tanpa_kelas_persen], ['tanpa_kelas', 0, 100]);
      assert.deepEqual([kosong.body.riwayat.status, kosong.body.riwayat.jumlah, kosong.body.fasilitas.status], ['kosong', 0, 'kosong']);
      // Tidak ada di run terakhir: bukan Normal, dan statistik wilayahnya tetap dikirim.
      assert.equal(kosong.body.indikasi.status, 'tidak_tercakup');
      assert.ok(kosong.body.kualitas.some((k) => k.jenis === 'tanpa_kelas' && /tidak berarti aman/.test(k.pesan)));
    });

    test('daftar sumber ringkasan hanya memuat sumber yang datanya ikut: banjir tanpa PVMBG, tanpa indikasi tanpa Open-Meteo', async () => {
      const longsor = (await getJson('/analisis-wilayah/96.01?bahaya=longsor')).body;
      assert.deepEqual(longsor.sumber.map((s) => s.id), ['inarisk', 'batas', 'pvmbg', 'open-meteo', 'osm']);
      // Banjir: arsip PVMBG tidak dipakai. Run ini tidak menyimpan hari untuk banjir di
      // wilayah itu (tanpa data) dan tidak ada jejak harian, jadi tidak ada angka
      // prakiraan hujan di ringkasannya.
      const banjir = (await getJson('/analisis-wilayah/96.01?bahaya=banjir')).body;
      assert.deepEqual([banjir.riwayat.status, banjir.indikasi.status, banjir.jejak_indikasi?.hari.length ?? 0], ['tanpa_inventaris', 'tanpa_data', 0]);
      assert.deepEqual(banjir.sumber.map((s) => s.id), ['inarisk', 'batas', 'osm']);
      // Di luar run dan tanpa jejak harian: sama, tanpa Open-Meteo. Arsip PVMBG tetap
      // diperiksa (hasilnya kosong), jadi tetap dicantumkan.
      const luar = (await getJson('/analisis-wilayah/96.02?bahaya=longsor')).body;
      assert.deepEqual([luar.indikasi.status, luar.jejak_indikasi?.hari.length ?? 0, luar.riwayat.status], ['tidak_tercakup', 0, 'kosong']);
      assert.deepEqual(luar.sumber.map((s) => s.id), ['inarisk', 'batas', 'pvmbg', 'osm']);
      // Tiap entri tetap membawa lembaga, produk, tautan, dan atribusinya.
      for (const s of [...longsor.sumber, ...banjir.sumber]) assert.ok(s.lembaga && s.produk && /^https:\/\//.test(s.tautan) && s.atribusi, s.id);
    });

    test('kode salah bentuk 400, kab/kota tak dikenal 404, bahaya tak dikenal 400, tanpa bocoran galat', async () => {
      for (const path of ['/analisis-wilayah/9601', '/analisis-wilayah/96', "/analisis-wilayah/96.01'--", '/analisis-wilayah/96.01?bahaya=gempa', '/analisis-wilayah/96.01/peta?bahaya=x', '/analisis-wilayah/96.0a/tumpang-tindih', '/analisis-wilayah/9601/medan', '/analisis-wilayah/96.01/medan?bahaya=gempa']) {
        const { status, body } = await getJson(path);
        assert.equal(status, 400, path);
        assert.doesNotMatch(JSON.stringify(body), /SELECT|syntax|stack|at \w+/i, path);
      }
      for (const path of ['/analisis-wilayah/96.99', '/analisis-wilayah/96.99/peta', '/analisis-wilayah/96.99/tumpang-tindih', '/analisis-wilayah/96.99/medan']) {
        const { status, body } = await getJson(path);
        assert.equal(status, 404, path);
        assert.match(body.error, /tidak ditemukan/);
      }
    });

    test('hitungan berat bergiliran di satu koneksi; yang melewati batas waktu menjadi 503 dan tidak merusak antrean', async () => {
      const { denganKoneksi, muatDasar, tumpangTindih } = await import('../src/risk/analisis-wilayah.js');
      // Kueri yang sengaja lambat (0,5 detik) dengan batas 50 ms: dibatalkan basis data,
      // dan galatnya untuk pengguna, bukan pesan basis data.
      const mulai = Date.now();
      await assert.rejects(
        denganKoneksi((tanya) => tanya('SELECT pg_sleep(0.5)'), '50ms'),
        (err) => err.status === 503 && err.reason === 'terlalu_berat' && !/statement|timeout/i.test(err.message),
      );
      assert.ok(Date.now() - mulai < 400, 'dibatalkan sebelum kuerinya selesai');
      // Batas waktu yang bukan angka dan satuan ditolak sebelum menyentuh basis data.
      await assert.rejects(muatDasar('96.01', 'longsor', { batasWaktu: "1s'; DROP TABLE wilayah; --" }), /batas waktu tidak sah/);
      // Hitungan bergiliran: yang kedua baru mulai setelah yang pertama selesai.
      const urutan = [];
      await Promise.all([
        denganKoneksi(async (tanya) => {
          urutan.push('a-mulai');
          await tanya('SELECT pg_sleep(0.15)');
          urutan.push('a-selesai');
        }),
        denganKoneksi(async () => {
          urutan.push('b-mulai');
        }),
      ]);
      assert.deepEqual(urutan, ['a-mulai', 'a-selesai', 'b-mulai']);
      // Koneksi hitungan berat ditutup sesudahnya, jadi proses basis datanya tidak
      // tinggal menahan memori: pid-nya hilang dari pg_stat_activity.
      const pid = await denganKoneksi(async (tanya) => (await tanya('SELECT pg_backend_pid() AS pid')).rows[0].pid);
      let hidup = 1;
      for (let i = 0; i < 40 && hidup; i++) {
        ({ hidup } = (await pool.query('SELECT count(*)::int AS hidup FROM pg_stat_activity WHERE pid = $1', [pid])).rows[0]);
        if (hidup) await new Promise((selesai) => setTimeout(selesai, 25));
      }
      assert.equal(hidup, 0, 'koneksi hitungan berat sudah ditutup');
      // Sesudah kegagalan, antrean tetap jalan; beberapa hitungan sekaligus semuanya selesai.
      const [a, b, c] = await Promise.all([muatDasar('96.01', 'longsor'), muatDasar('96.01', 'banjir'), tumpangTindih('96.01')]);
      dekat(a.bahaya.kelas.find((k) => k.id === 'tinggi').persen_wilayah, 47.5, 0.05, 'longsor tinggi sesudah antrean');
      dekat(b.bahaya.kelas.find((k) => k.id === 'tinggi').persen_wilayah, 35, 0.05, 'banjir tinggi sesudah antrean');
      dekat(c.gabungan.persen_wilayah, 57.5, 0.05, 'gabungan sesudah antrean');
      // Tanpa kelas adalah sisa wilayah, jadi keempat bagian berjumlah tepat seluas wilayah.
      const jumlah = a.bahaya.kelas.reduce((total, k) => total + k.luas_km2, 0) + a.bahaya.tanpa_kelas_km2;
      dekat(jumlah, a.wilayah.luas_km2, 0.0002, 'jumlah bagian');
      assert.equal(typeof a.zona[0].geometry, 'string');
    });

    test('bidang kelas tinggi terluas yang bersambung: satu jalur utuh, dan tiga bidang yang terpisah', async () => {
      // Kabupaten Potong: kelas tinggi satu jalur utuh, jadi bidang terluasnya seluruh kelas itu.
      const jalur = (await getJson('/analisis-wilayah/96.01?bahaya=longsor')).body.bahaya;
      const tinggi = jalur.kelas.find((k) => k.id === 'tinggi');
      assert.equal(jalur.petak_tinggi.jumlah_bagian, 1);
      dekat(jalur.petak_tinggi.terluas_km2, tinggi.luas_km2, 0.001, 'bidang terluas = seluruh kelas tinggi');
      dekat(jalur.petak_tinggi.persen_kelas, 100, 0.01, 'bagian bidang terluas');
      assert.deepEqual(jalur.petak_tinggi.bbox, [120, -3.1, 120.0475, -3]);
      assert.equal(jalur.petak_tinggi.sambungan, 'sel_bersisian');

      // Kota Tiga Bidang: 24 + 6 + 1 sel. Sel yang hanya bertemu di sudut tidak menyambung.
      const { status, body } = await getJson('/analisis-wilayah/96.03?bahaya=longsor');
      assert.equal(status, 200);
      const petak = body.bahaya.petak_tinggi;
      assert.equal(petak.jumlah_bagian, 3);
      dekat(petak.persen_kelas, (100 * 24) / 31, 0.1, 'bagian bidang terluas dari kelas tinggi');
      dekat(petak.terluas_km2, (body.bahaya.kelas.find((k) => k.id === 'tinggi').luas_km2 * 24) / 31, 0.01, 'luas bidang terluas');
      // Bidang A: kolom 23–26 dan baris 5–10 dari raster yang kiri atasnya (119,9975; −2,9975).
      for (const [i, harapan] of [120.1075, -3.0475, 120.1275, -3.0175].entries()) dekat(petak.bbox[i], harapan, 1e-6, `bbox[${i}]`);

      // Wilayah tanpa sel berkelas dan bahaya tanpa kelas tinggi di sini: tidak ada bidangnya.
      assert.equal((await getJson('/analisis-wilayah/96.02?bahaya=longsor')).body.bahaya.petak_tinggi, null);
      assert.equal((await getJson('/analisis-wilayah/96.03?bahaya=banjir')).body.bahaya.petak_tinggi, null);
    });

    test('daftar wilayah untuk pemilih hanya memuat kab/kota beserta provinsinya', async () => {
      const { status, body } = await getJson('/analisis-wilayah');
      assert.equal(status, 200);
      assert.ok(body.wilayah.every((w) => w.tingkat !== 'provinsi'));
      assert.deepEqual(body.wilayah.find((w) => w.kode === '96.01'), { kode: '96.01', nama: 'Kabupaten Potong', tingkat: 'kabupaten', provinsi: 'Provinsi Tiga' });
    });

    test('hasil pencarian kab/kota membawa kode wilayah untuk membuka analisisnya', async () => {
      const { body } = await getJson('/geocode?q=kabupaten potong');
      assert.deepEqual(body.results.filter((r) => r.source === 'wilayah').map((r) => [r.kode, r.name]), [['96.01', 'Kabupaten Potong']]);
    });

    describe('ketinggian dan lereng tiap kelas (medan)', () => {
      // Kota Lereng = persegi 0,1° (122,0..122,1; −3,1..−3,0), 20 × 20 sel. Rasternya
      // berimpit dengan kelipatan 0,005°, seperti raster produksi. Longsor: kolom 1–10
      // tinggi (200 sel), 11–15 rendah (100), 16 sedang (20), 17–20 tanpa kelas (80).
      // Rasternya tidak punya petak banjir di sini, seperti wilayah yang petak rasternya
      // dibuang saat seed karena seluruhnya tanpa kelas.
      // Elevasi palsu: bidang yang naik ke timur dengan kemiringan 10°, jadi lereng
      // semua sel 10° dan elevasi sel hanya bergantung pada kolomnya.
      let xPiksel;
      let ubinTerrarium;
      let naik;
      let px0;
      const bidang = (px) => 100 + naik * (px - px0);
      // Elevasi sel di kolom c (1–20) = rata-rata piksel di tapaknya, paling jauh
      // setengah piksel dari nilai di pusat sel.
      const elevasiKolom = (c) => 100 + naik * (xPiksel(122.0025 + (c - 1) * 0.005) - 0.5 - px0);
      const waktuSemula = analysisNow;

      before(async () => {
        let meterPerPiksel;
        ({ xPiksel, meterPerPiksel } = await import('../src/risk/medan-kelas.js'));
        ({ ubinTerrarium } = await import('./fixtures/ubin-terrarium.js'));
        naik = Math.tan((10 * Math.PI) / 180) * meterPerPiksel(-3.05);
        px0 = Math.floor(xPiksel(122.0));
        const square = (w, s, e, n) => `ST_Multi(ST_MakeEnvelope(${w}, ${s}, ${e}, ${n}, 4326))`;
        const point = (lon, lat) => `ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)`;
        // Kota Sempit lebih kecil dari satu sel dan tidak memuat pusat sel mana pun;
        // Kabupaten Luas (0,5° × 0,5°, ±3.070 km²) melewati anggaran 6.000 sel.
        await pool.query(`
          INSERT INTO wilayah (kode, nama, tingkat, induk_kode, titik, geom) VALUES
            ('96.04', 'Kota Lereng', 'kota', '96', ${point(122.05, -3.05)}, ${square(122, -3.1, 122.1, -3)}),
            ('96.05', 'Kota Sempit', 'kota', '96', ${point(122.501, -3.001)}, ${square(122.5001, -3.0019, 122.5019, -3.0001)}),
            ('96.06', 'Kabupaten Luas', 'kabupaten', '96', ${point(123.25, -3.25)}, ${square(123, -3.5, 123.5, -3)})`);
        const selaras = "ST_AddBand(ST_MakeEmptyRaster(20, 20, 122.0, -3.0, 0.005, -0.005, 0, 0, 4326), '8BUI'::text, 0, 0)";
        await pool.query(`
          INSERT INTO bahaya_raster (hazard, rast) VALUES
            ('longsor', ST_SetValues(ST_SetValues(ST_SetValues(${selaras}, 1, 1, 1, 10, 20, 3), 1, 11, 1, 5, 20, 1), 1, 16, 1, 1, 20, 2))`);
      });

      after(() => {
        analysisNow = waktuSemula;
      });

      test('tiap kelas mendapat elevasi dan lereng sel-selnya; kelas dengan sel sedikit tidak diringkas', async () => {
        ubinPalsu = async (_z, x, y) => ubinTerrarium(x, y, bidang);
        const sebelum = calls.ubin;
        const { status, body } = await getJson('/analisis-wilayah/96.04/medan?bahaya=longsor');
        assert.equal(status, 200);
        assert.deepEqual([body.kode, body.bahaya, body.status, body.zoom, body.langkah_contoh, body.min_sel_kelas], ['96.04', 'longsor', 'ada', 10, 1, 30]);
        // Sumber elevasi ikut di jawaban ini, dan tidak di daftar sumber ringkasan wilayah
        // (ringkasan tidak memakai elevasi).
        assert.deepEqual([body.sumber.id, /^https:\/\/registry\.opendata\.aws\//.test(body.sumber.tautan)], ['terrain-tiles', true]);
        const ringkasan = (await getJson('/analisis-wilayah/96.04?bahaya=longsor')).body;
        assert.ok(!ringkasan.sumber.some((s) => s.id === 'terrain-tiles'));
        assert.deepEqual(body.kelas.map((k) => [k.id, k.sel]), [['tinggi', 200], ['sedang', 20], ['rendah', 100], ['tanpa_kelas', 80]]);
        assert.equal(body.seluruh.sel, 400);
        const [tinggi, sedang, rendah, tanpa] = body.kelas;
        for (const bagian of [tinggi, rendah, tanpa, body.seluruh]) assert.deepEqual(bagian.lereng_derajat, { q1: 10, median: 10, q3: 10 }, bagian.id ?? 'seluruh');
        // 20 sel tidak cukup untuk kuartil: jumlahnya dilaporkan, ringkasannya tidak.
        assert.deepEqual(sedang, { id: 'sedang', sel: 20, elevasi_m: null, lereng_derajat: null });
        // Tiap kolom berisi 20 sel dengan elevasi yang sama, jadi kuartil jatuh di kolom yang bisa dihitung.
        const toleransi = naik / 2 + 1;
        dekat(tinggi.elevasi_m.q1, elevasiKolom(3), toleransi, 'tinggi q1 (kolom 3)');
        dekat(tinggi.elevasi_m.median, (elevasiKolom(5) + elevasiKolom(6)) / 2, toleransi, 'tinggi median (kolom 5 dan 6)');
        dekat(tinggi.elevasi_m.q3, elevasiKolom(8), toleransi, 'tinggi q3 (kolom 8)');
        dekat(rendah.elevasi_m.median, elevasiKolom(13), toleransi, 'rendah median (kolom 13)');
        dekat(tanpa.elevasi_m.median, (elevasiKolom(18) + elevasiKolom(19)) / 2, toleransi, 'tanpa kelas median (kolom 18 dan 19)');
        dekat(body.seluruh.elevasi_m.median, (elevasiKolom(10) + elevasiKolom(11)) / 2, toleransi, 'seluruh median (kolom 10 dan 11)');
        // Kelas tinggi di barat (rendah elevasinya), tanpa kelas di timur.
        assert.ok(tinggi.elevasi_m.q3 < rendah.elevasi_m.q1 && rendah.elevasi_m.q3 < tanpa.elevasi_m.q1);
        dekat(body.piksel_m, 153, 1, 'ukuran piksel elevasi');
        assert.ok(body.ubin >= 1);
        assert.equal(body.ubin, calls.ubin - sebelum, 'jumlah ubin yang dilaporkan = yang diambil');
        // Permintaan kedua dijawab dari simpanan, tanpa mengambil ubin lagi.
        const lagi = await getJson('/analisis-wilayah/96.04/medan?bahaya=longsor');
        assert.deepEqual(lagi.body, body);
        assert.equal(calls.ubin - sebelum, body.ubin);
      });

      test('sel di luar petak raster mana pun tetap terhitung, sebagai tanpa kelas; bahaya kedua tidak mengambil elevasi lagi', async () => {
        ubinPalsu = async (_z, x, y) => ubinTerrarium(x, y, bidang);
        const longsor = (await getJson('/analisis-wilayah/96.04/medan?bahaya=longsor')).body;
        const sebelum = calls.ubin;
        const { status, body } = await getJson('/analisis-wilayah/96.04/medan?bahaya=banjir');
        assert.deepEqual([status, body.status, body.bahaya], [200, 'ada', 'banjir']);
        assert.deepEqual(body.kelas.map((k) => [k.id, k.sel]), [['tanpa_kelas', 400]]);
        assert.deepEqual(body.kelas[0].elevasi_m, body.seluruh.elevasi_m);
        // Sel dan elevasinya sama untuk kedua bahaya; yang berbeda hanya kelasnya.
        assert.deepEqual(body.seluruh, longsor.seluruh);
        assert.equal(calls.ubin, sebelum, 'elevasi wilayah yang sama tidak diambil dua kali');
      });

      test('wilayah besar diambil contoh sistematis: tiap sel kedua ke timur dan ke utara', async () => {
        ubinPalsu = async (_z, x, y) => ubinTerrarium(x, y, () => 250.25, { saringan: () => 1 });
        const { status, body } = await getJson('/analisis-wilayah/96.06/medan?bahaya=longsor');
        assert.deepEqual([status, body.status, body.langkah_contoh], [200, 'ada', 2]);
        // 100 × 100 sel di dalam wilayah; yang diambil 50 × 50.
        assert.deepEqual(body.kelas.map((k) => [k.id, k.sel]), [['tanpa_kelas', 2500]]);
        assert.deepEqual([body.seluruh.elevasi_m, body.seluruh.lereng_derajat], [{ q1: 250, median: 250, q3: 250 }, { q1: 0, median: 0, q3: 0 }]);
        assert.ok(body.ubin > 1 && body.ubin <= 12, `ubin ${body.ubin}`);
      });

      test('wilayah yang lebih kecil dari satu sel: tidak ada sel, tidak ada ubin yang diambil', async () => {
        const sebelum = calls.ubin;
        const { status, body } = await getJson('/analisis-wilayah/96.05/medan?bahaya=longsor');
        assert.deepEqual([status, body.status, body.kelas, body.seluruh], [200, 'tanpa_sel', [], null]);
        assert.equal(calls.ubin, sebelum);
      });

      test('sumber elevasi gagal: 503 yang bisa ditampilkan, jeda sebelum mencoba lagi, lalu pulih', async () => {
        ubinPalsu = async () => {
          throw new Error('HTTP 403 dari https://contoh.invalid/ubin.png');
        };
        let sebelum = calls.ubin;
        const gagal = await getJson('/analisis-wilayah/96.01/medan?bahaya=longsor');
        assert.equal(gagal.status, 503);
        assert.equal(gagal.body.reason, 'elevasi_tidak_tersedia');
        assert.match(gagal.body.error, /elevasi/i);
        // Alamat sumber, kode HTTP-nya, dan jejak galat tidak ikut terkirim.
        assert.doesNotMatch(JSON.stringify(gagal.body), /contoh|403|stack|\bat [\w.<>]+ \(/);
        assert.ok(calls.ubin > sebelum, 'sumbernya sempat dicoba');
        // Selama jeda, permintaan dijawab langsung tanpa mencoba sumbernya, untuk wilayah mana pun.
        ubinPalsu = async (_z, x, y) => ubinTerrarium(x, y, () => 40);
        sebelum = calls.ubin;
        for (const path of ['/analisis-wilayah/96.01/medan?bahaya=longsor', '/analisis-wilayah/96.01/medan?bahaya=banjir']) {
          const jeda = await getJson(path);
          assert.deepEqual([jeda.status, jeda.body.reason], [503, 'elevasi_tidak_tersedia'], path);
        }
        assert.equal(calls.ubin, sebelum, 'tidak ada ubin yang diminta selama jeda');
        // Hasil yang sudah tersimpan tetap dijawab selama jeda.
        assert.equal((await getJson('/analisis-wilayah/96.04/medan?bahaya=longsor')).status, 200);
        // Sesudah jeda: kegagalan tadi tidak tersimpan, jadi wilayah yang sama dihitung lagi.
        analysisNow = new Date(analysisNow.getTime() + 31_000);
        const pulih = await getJson('/analisis-wilayah/96.01/medan?bahaya=longsor');
        assert.deepEqual([pulih.status, pulih.body.status, pulih.body.seluruh.sel], [200, 'ada', 400]);
        assert.deepEqual(pulih.body.seluruh.elevasi_m, { q1: 40, median: 40, q3: 40 });
        assert.ok(calls.ubin > sebelum);
      });

      describe('hasil disimpan di basis data', () => {
        // API yang baru dimulai (memori kosong) di atas basis data yang sama, dengan
        // penghitung ubin dan catatan waktunya sendiri.
        // tundaMs = lama tiap ubin "diambil".
        const apiBaru = async ({ elevasi = bidang, tundaMs = 0, ...opsi } = {}) => {
          const { createApp } = await import('../src/app.js');
          const hitung = { ubin: 0 };
          const catatan = [];
          const ambilUbin = async (_z, x, y) => {
            hitung.ubin++;
            if (tundaMs) await new Promise((resolve) => setTimeout(resolve, tundaMs));
            if (elevasi instanceof Error) throw elevasi;
            return ubinTerrarium(x, y, elevasi);
          };
          const app = createApp({ services: { ...services, analisisWilayah: { now: () => analysisNow, ambilUbin, catatMedan: (baris) => catatan.push(baris), ...opsi } } }).listen(0);
          const minta = async (path) => {
            const res = await fetch(`http://localhost:${app.address().port}/api${path}`);
            return { status: res.status, waktu: res.headers.get('server-timing'), teks: await res.text() };
          };
          return { minta, hitung, catatan, tutup: () => new Promise((resolve) => app.close(resolve)) };
        };
        const baris = async (kode) => (await pool.query('SELECT versi, hasil, lama_ms FROM medan_kelas WHERE kode = $1', [kode])).rows[0];
        const persegi = (w, s, e, n) => `ST_Multi(ST_MakeEnvelope(${w}, ${s}, ${e}, ${n}, 4326))`;
        const LERENG = '/analisis-wilayah/96.07/medan?bahaya=longsor';
        function periksaWaktuHitung(waktu) {
          const nilai = waktu.split(', ').map((bagian) => {
            const cocok = bagian.match(/^(\w+)(?:;desc="[^"]*")?;dur=(\d+)$/);
            assert.ok(cocok, bagian);
            return [cocok[1], Number(cocok[2])];
          });
          const tahap = Object.fromEntries(nilai);
          assert.equal(tahap.medan, tahap.ubin + tahap.lain);
          assert.equal(tahap.lain, tahap.profil + tahap.koneksi + tahap.sel + tahap.antre + tahap.olah);
          assert.match(waktu, /^medan;desc="hitung"/);
          return tahap;
        }
        // Teks jawaban yang dihitung, untuk dibandingkan dengan jawaban dari simpanan.
        let teksDihitung;

        before(async () => {
          // Kota Simpan: persegi 0,05° di dalam raster longsor Kota Lereng (kolom 1–10 tinggi).
          await pool.query(`
            INSERT INTO wilayah (kode, nama, tingkat, induk_kode, titik, geom) VALUES
              ('96.07', 'Kota Simpan', 'kota', '96', ST_SetSRID(ST_MakePoint(122.025, -3.025), 4326), ${persegi(122, -3.05, 122.05, -3)}),
              ('96.08', 'Kota Gagal', 'kota', '96', ST_SetSRID(ST_MakePoint(122.075, -3.025), 4326), ${persegi(122.05, -3.05, 122.1, -3)})`);
        });

        test('hitungan pertama membawa catatan waktu tiap tahap dan tersimpan; sesudah itu dijawab dari memori', async () => {
          // Tiap ubin butuh 80 ms, supaya lama mengambil ubin terlihat di catatan waktunya.
          const api = await apiBaru({ tundaMs: 80 });
          try {
            assert.equal(await baris('96.07'), undefined);
            const pertama = await api.minta(LERENG);
            assert.equal(pertama.status, 200);
            teksDihitung = pertama.teks;
            const body = JSON.parse(pertama.teks);
            assert.deepEqual([body.status, body.seluruh.sel, body.ubin], ['ada', 100, api.hitung.ubin]);
            // Lama seluruhnya = mengambil ubin + sisanya (basis data, hitung, antre).
            const { medan: total, ubin: ubinMs, lain: lainMs, profil, koneksi, sel, antre, olah } = periksaWaktuHitung(pertama.waktu);
            const ubin = body.ubin;
            assert.ok(pertama.waktu.includes('ubin;desc="' + ubin + ' ubin ' + ubin + ' percobaan";'));
            // Ubin diambil serentak: paling cepat satu kali 80 ms, dan tidak lebih lama dari seluruhnya.
            assert.ok(ubinMs >= 70 && ubinMs <= total, `ubin ${ubinMs} ms dari ${total} ms`);
            assert.equal(api.catatan.length, 1);
            assert.equal(api.catatan[0], `Medan 96.07 dihitung ${total} ms: ubin ${ubinMs} ms (${ubin} ubin, ${ubin} percobaan), lain ${lainMs} ms (profil ${profil}, koneksi ${koneksi}, sel ${sel}, antre ${antre}, olah ${olah})`);
            // Baris tersimpan memuat kedua bahaya, persis seperti yang dikirim.
            const tersimpan = await baris('96.07');
            assert.deepEqual(tersimpan.hasil.longsor, body);
            assert.equal(tersimpan.hasil.banjir.bahaya, 'banjir');
            assert.equal(tersimpan.lama_ms, total);
            assert.match(tersimpan.versi, /^[0-9a-f]{64}$/);
            // Permintaan berikutnya, juga untuk bahaya lain: dari memori, tanpa ubin dan tanpa catatan baru.
            const sebelum = api.hitung.ubin;
            for (const path of [LERENG, '/analisis-wilayah/96.07/medan?bahaya=banjir']) assert.equal((await api.minta(path)).waktu, 'medan;desc="memori"', path);
            assert.deepEqual([api.hitung.ubin, api.catatan.length], [sebelum, 1]);
          } finally {
            await api.tutup();
          }
        });

        test('rincian waktu tetap terpisah saat satu wilayah memuat ubin dan wilayah lain tanpa sel', async () => {
          const api = await apiBaru({ simpananMedan: null, tundaMs: 100 });
          try {
            const [ada, kosong] = await Promise.all([api.minta(LERENG), api.minta('/analisis-wilayah/96.05/medan')]);
            assert.equal(JSON.parse(ada.teks).status, 'ada');
            assert.equal(JSON.parse(kosong.teks).status, 'tanpa_sel');
            assert.match(kosong.waktu, /ubin;desc="0 ubin 0 percobaan";dur=0, /);
            assert.match(kosong.waktu, /, antre;dur=0, /);
            assert.ok(periksaWaktuHitung(ada.waktu).ubin >= 90);
            periksaWaktuHitung(kosong.waktu);
          } finally {
            await api.tutup();
          }
        });

        test('API yang dimulai ulang menjawab dari basis data, tanpa mengambil ubin, dengan teks yang sama', async () => {
          const baru = await apiBaru();
          try {
            const kini = await baru.minta(LERENG);
            assert.deepEqual([kini.status, baru.hitung.ubin, baru.catatan.length], [200, 0, 0]);
            assert.match(kini.waktu, /^medan;desc="simpanan";dur=\d+$/);
            // Urutan kunci dan angkanya sama persis dengan jawaban yang dihitung test sebelumnya.
            assert.equal(kini.teks, teksDihitung);
            assert.equal((await baru.minta(LERENG)).waktu, 'medan;desc="memori"');
            // Bahaya kedua dari baris yang sama.
            const banjir = JSON.parse((await baru.minta('/analisis-wilayah/96.07/medan?bahaya=banjir')).teks);
            assert.deepEqual([banjir.bahaya, banjir.seluruh.sel, baru.hitung.ubin], ['banjir', 100, 0]);
          } finally {
            await baru.tutup();
          }
        });

        test('simpanan hanya dipakai selama raster dan batas wilayahnya sama; bila berubah dihitung lagi dan ditimpa', async () => {
          const versiAwal = (await baris('96.07')).versi;
          // Raster kelas berubah (seed ulang): satu petak banjir baru, jauh dari wilayah uji.
          const { rows } = await pool.query(
            "INSERT INTO bahaya_raster (hazard, rast) VALUES ('banjir', ST_AddBand(ST_MakeEmptyRaster(4, 4, 100.0, 5.0, 0.005, -0.005, 0, 0, 4326), '8BUI'::text, 2, 0)) RETURNING rid",
          );
          let api = await apiBaru();
          try {
            const ulang = await api.minta(LERENG);
            assert.match(ulang.waktu, /^medan;desc="hitung"/);
            assert.ok(api.hitung.ubin > 0, 'raster berubah: dihitung lagi');
            const versiRaster = (await baris('96.07')).versi;
            assert.notEqual(versiRaster, versiAwal);

            // Batas wilayah berubah: separuh barat saja, jadi 5 × 10 sel.
            await pool.query(`UPDATE wilayah SET geom = ${persegi(122, -3.05, 122.025, -3)} WHERE kode = '96.07'`);
            // Tanpa memulai ulang API, cache memori harus mengikuti revisi batas.
            const sempit = await api.minta(LERENG);
            assert.match(sempit.waktu, /^medan;desc="hitung"/);
            assert.equal(JSON.parse(sempit.teks).seluruh.sel, 50);
            const versiBatas = (await baris('96.07')).versi;
            assert.ok(versiBatas !== versiRaster && versiBatas !== versiAwal);

            // Tidak ada yang berubah lagi: API berikutnya membaca baris yang baru itu.
            await api.tutup();
            api = await apiBaru();
            const tetap = await api.minta(LERENG);
            assert.match(tetap.waktu, /^medan;desc="simpanan"/);
            assert.deepEqual([JSON.parse(tetap.teks).seluruh.sel, api.hitung.ubin], [50, 0]);
          } finally {
            await api.tutup();
            await pool.query('DELETE FROM bahaya_raster WHERE rid = $1', [rows[0].rid]);
          }
        });

        test('elevasi yang gagal diambil tidak disimpan', async () => {
          const api = await apiBaru({ elevasi: new Error('HTTP 503 dari https://contoh.invalid/ubin.png') });
          const galat = console.error;
          console.error = () => {};
          try {
            const gagal = await api.minta('/analisis-wilayah/96.08/medan?bahaya=longsor');
            assert.deepEqual([gagal.status, gagal.waktu, JSON.parse(gagal.teks).reason], [503, null, 'elevasi_tidak_tersedia']);
            assert.ok(api.hitung.ubin > 0);
            assert.equal(await baris('96.08'), undefined);
            assert.equal(api.catatan.length, 0);
          } finally {
            console.error = galat;
            await api.tutup();
          }
        });

        test('simpanan yang tidak bisa dibaca atau ditulis tidak menggagalkan jawaban; masalahnya dicatat sekali', async () => {
          const rusak = {
            baca: async () => {
              throw new Error('relation "medan_kelas" does not exist');
            },
            simpan: async () => {
              throw new Error('tidak boleh dipanggil: sidiknya tidak terbaca');
            },
          };
          const hanyaBaca = {
            baca: async () => ({ versi: 'sidik-uji', hasil: null }),
            simpan: async () => {
              throw new Error('cannot execute INSERT in a read-only transaction');
            },
          };
          const keluhan = [];
          const galat = console.error;
          console.error = (...isi) => keluhan.push(isi.join(' '));
          const apis = [await apiBaru({ simpananMedan: rusak }), await apiBaru({ simpananMedan: hanyaBaca }), await apiBaru({ simpananMedan: null })];
          try {
            for (const api of apis) {
              // Dua wilayah per API: keluhannya tetap satu.
              for (const kode of ['96.07', '96.08']) {
                const jawab = await api.minta(`/analisis-wilayah/${kode}/medan?bahaya=longsor`);
                assert.equal(jawab.status, 200);
                assert.match(jawab.waktu, /^medan;desc="hitung"/);
              }
              assert.ok(api.hitung.ubin > 0);
            }
            assert.deepEqual(keluhan.map((isi) => isi.match(/^Simpanan medan tidak bisa (\w+)/)?.[1]), ['dibaca', 'ditulis']);
            // Tanpa simpanan (null) dan dengan simpanan rusak, baris Kota Gagal tidak pernah tertulis.
            assert.equal(await baris('96.08'), undefined);
          } finally {
            console.error = galat;
            await Promise.all(apis.map((api) => api.tutup()));
          }
        });

        test('kab/kota yang tidak ada dijawab 404 tanpa menghitung apa pun', async () => {
          const api = await apiBaru();
          try {
            const tiada = await api.minta('/analisis-wilayah/96.99/medan?bahaya=longsor');
            assert.deepEqual([tiada.status, tiada.waktu, api.hitung.ubin, api.catatan.length], [404, null, 0, 0]);
          } finally {
            await api.tutup();
          }
        });
      });

      // Test terakhir di berkas ini: raster banjir dihapus dan tidak dipasang lagi.
      test('raster satu bahaya belum dimuat: bahaya itu dilaporkan begitu, yang lain tetap dihitung', async () => {
        ubinPalsu = async (_z, x, y) => ubinTerrarium(x, y, () => 40);
        const path = '/analisis-wilayah/96.01/tumpang-tindih';
        assert.equal((await getJson(path)).body.status, 'ada');
        await pool.query("DELETE FROM bahaya_raster WHERE hazard = 'banjir'");
        const gabungan = (await getJson(path)).body;
        assert.equal(gabungan.status, 'belum_dimuat');
        assert.deepEqual(gabungan.belum_dimuat, ['banjir']);
        for (const k of ['banjir_tinggi', 'longsor_tinggi', 'irisan', 'gabungan']) assert.equal(gabungan[k], null);
        const banjir = await getJson('/analisis-wilayah/96.03/medan?bahaya=banjir');
        assert.deepEqual([banjir.status, banjir.body.status, banjir.body.bahaya, banjir.body.kelas, banjir.body.seluruh], [200, 'belum_dimuat', 'banjir', [], null]);
        // Kota Tiga Bidang: 18 × 20 pusat sel di dalam wilayahnya.
        const longsor = await getJson('/analisis-wilayah/96.03/medan?bahaya=longsor');
        assert.deepEqual([longsor.status, longsor.body.status, longsor.body.seluruh.sel], [200, 'ada', 360]);
        // Ringkasan bahaya yang rasternya belum dimuat tidak memuat kelas InaRISK, jadi
        // tidak mencantumkannya sebagai sumber (wilayah yang belum pernah diminta, supaya
        // bukan jawaban tersimpan).
        const ringkasan = (await getJson('/analisis-wilayah/96.06?bahaya=banjir')).body;
        assert.equal(ringkasan.bahaya.status, 'belum_dimuat');
        assert.deepEqual(ringkasan.sumber.map((s) => s.id).includes('inarisk'), false);
        assert.ok(ringkasan.sumber.some((s) => s.id === 'batas'));
      });
    });
  });
});
