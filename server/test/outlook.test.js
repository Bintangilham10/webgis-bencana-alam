import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  hazardClassByValue, heavyRainIndication, landslideLevel, landslideTrigger, outlookIndications, rainHazardIndications, RULES_VERSION,
} from '../src/lib/warning-rules.js';
import { rainPoint, regionDailyOutlook, regionOutlook, summarizeDays } from '../src/risk/outlook.js';
import { fetchRainPoints, rainBatchUrl } from '../src/sources/open-meteo.js';

const DATES = ['2026-09-29', '2026-09-30', '2026-10-01'];
const PAST_DATES = ['2026-09-26', '2026-09-27', '2026-09-28'];
const series = (values, dates = DATES) => values.map((precipitationMm, i) => ({ date: dates[i], precipitationMm }));
const rain = (forecast, past = [0, 0, 0]) => ({ days: series(forecast), pastDays: series(past, PAST_DATES) });

describe('aturan v1.1: hujan lebat, dan pemicu hujan untuk banjir dan longsor', () => {
  test('pemicu SIGAP-L: skor, tingkat, dan level per kelas bahaya', () => {
    assert.equal(RULES_VERSION, 'v1.1');
    // Koefisien dan ambang dari model yang dibekukan (research/results/longsor_model.json).
    assert.equal(landslideTrigger(0, 0).level, 0);
    assert.equal(landslideTrigger(30, 30).level, 1);
    assert.equal(landslideTrigger(40, 50).level, 2);
    assert.equal(landslideTrigger(120, 70).level, 3);
    assert.ok(Math.abs(landslideTrigger(40, 50).score - 3.21) < 0.001);
    // Skor naik bila hujan hari itu atau hujan dua hari sebelumnya naik.
    assert.ok(landslideTrigger(41, 50).score > landslideTrigger(40, 50).score);
    assert.ok(landslideTrigger(40, 51).score > landslideTrigger(40, 50).score);
    // Skor menjumlahkan logaritma: hujan ekstrem sesudah dua hari yang benar-benar kering
    // tetap di bawah ambang (hari itu tetap muncul sebagai indikasi hujan lebat).
    assert.equal(landslideTrigger(150, 0).level, 0);
    assert.equal(landslideTrigger(150, 3).level, 1);

    // Tingkat pemicu × kelas bahaya, kolom rendah, sedang, tinggi.
    const perKelas = (tingkat) => ['rendah', 'sedang', 'tinggi'].map((kelas) => landslideLevel(tingkat, kelas));
    assert.deepEqual(perKelas(0), [0, 0, 0]);
    assert.deepEqual(perKelas(1), [0, 1, 1]);
    assert.deepEqual(perKelas(2), [1, 1, 2]);
    assert.deepEqual(perKelas(3), [1, 2, 3]);
    assert.equal(landslideLevel(3, undefined), 0);
  });

  test('indikasi hujan lebat dari kategori hujan harian tertinggi', () => {
    const lebat = heavyRainIndication(series([12, 72, 3]));
    assert.equal(lebat.level, 1);
    assert.equal(lebat.label, 'Waspada');
    assert.equal(lebat.peakDate, '2026-09-30');
    assert.equal(lebat.reason, 'hujan tertinggi 72 mm/hari (hujan lebat)');
    assert.equal(heavyRainIndication(series([45, 0, 0])).level, 0);
    assert.equal(heavyRainIndication(series([100, 0, 0])).level, 2);
    assert.equal(heavyRainIndication(series([0, 160, 0])).label, 'Awas');
    assert.equal(heavyRainIndication(series([null, null, null])), null);
  });

  test('pemicu ikut menghitung hujan dua hari terakhir, untuk banjir dan longsor', () => {
    const hazards = { banjir: { class: hazardClassByValue(2) }, longsor: { class: hazardClassByValue(3) } };
    // Hari pertama prakiraan: 45 mm sesudah 40 + 20 mm dalam dua hari terakhir = tingkat 2:
    // di zona longsor tinggi = Siaga, di zona banjir sedang = Waspada.
    const wet = rainHazardIndications(hazards, series([45, 5, 0]), series([50, 40, 20], PAST_DATES));
    const byHazard = Object.fromEntries(wet.map((i) => [i.hazard, i]));
    assert.equal(byHazard.longsor.level, 2);
    assert.equal(byHazard.longsor.label, 'Siaga');
    assert.equal(byHazard.longsor.peakDate, '2026-09-29');
    assert.equal(byHazard.longsor.rainMm, 45);
    assert.equal(
      byHazard.longsor.reason,
      'pemicu tertinggi: hujan 45 mm pada hari itu dan 60 mm dalam dua hari sebelumnya (pemicu hujan tingkat 2 dari 3); zona bahaya tinggi (InaRISK)',
    );
    assert.deepEqual([byHazard.banjir.level, byHazard.banjir.label, byHazard.banjir.peakDate, byHazard.banjir.rainMm], [1, 'Waspada', '2026-09-29', 45]);
    assert.equal(
      byHazard.banjir.reason,
      'pemicu tertinggi: hujan 45 mm pada hari itu dan 60 mm dalam dua hari sebelumnya (pemicu hujan tingkat 2 dari 3); zona bahaya sedang (InaRISK)',
    );

    // Hujan yang sama tanpa hujan sebelumnya: di bawah ambang pemicu, untuk keduanya.
    const dry = rainHazardIndications(hazards, series([45, 5, 0]));
    assert.deepEqual(dry.map((i) => [i.hazard, i.level]), [['banjir', 0], ['longsor', 0]]);
    assert.ok(dry.every((i) => /\(di bawah ambang pemicu\)/.test(i.reason)));
  });

  test('hujan ekstrem sehari sesudah dua hari kering: banjir Normal, hujan lebat tetap Awas', () => {
    // Skor pemicu menjumlahkan logaritma, jadi 150 mm sesudah 0 mm masih di bawah ambang.
    // Sampai v1.0 hari seperti ini memberi banjir Awas di zona tinggi (kategori hujan × kelas bahaya).
    const hazards = { banjir: { class: hazardClassByValue(3) }, longsor: { class: hazardClassByValue(3) } };
    const kering = outlookIndications(hazards, series([150], ['2026-09-29']));
    assert.deepEqual(kering.map((i) => [i.hazard, i.level]), [['hujan', 3], ['banjir', 0], ['longsor', 0]]);
    // Dengan 3 mm dalam dua hari sebelumnya ambang pertama tercapai.
    const basah = outlookIndications(hazards, series([150], ['2026-09-29']), series([0, 3, 0], PAST_DATES));
    assert.deepEqual(basah.map((i) => [i.hazard, i.level]), [['hujan', 3], ['banjir', 1], ['longsor', 1]]);
  });

  test('hujan hari sebelumnya yang tidak ada datanya dihitung 0 mm', () => {
    const hazards = { longsor: { class: hazardClassByValue(3) } };
    const longsor = (past) => rainHazardIndications(hazards, series([45], ['2026-09-29']), series(past, PAST_DATES)).find((i) => i.hazard === 'longsor');
    assert.equal(longsor([50, 40, 20]).level, 2);
    assert.match(longsor([50, null, 20]).reason, /^hujan 45 mm pada hari itu dan 20 mm dalam dua hari sebelumnya/);
    assert.equal(longsor([50, null, null]).level, 0);
  });

  test('kelas dari raster (1–3) dan di luar zona (0)', () => {
    assert.equal(hazardClassByValue(1).id, 'rendah');
    assert.equal(hazardClassByValue(3).id, 'tinggi');
    assert.equal(hazardClassByValue(0), null);
  });

  test('cek risiko titik memakai tiga indikasi yang sama', () => {
    const indications = outlookIndications({ banjir: { index: 0.8 }, longsor: { index: null } }, series([10, 120, 0]));
    assert.deepEqual(
      indications.map((i) => [i.hazard, i.level]),
      [['hujan', 2], ['banjir', 2], ['longsor', 0]],
    );
  });
});

describe('indikasi per kab/kota', () => {
  test('hujan diminta di koordinat 3 desimal, sama dengan cek risiko', () => {
    assert.deepEqual(rainPoint(-6.9, 107.1), { key: '-6.900,107.100', lat: -6.9, lon: 107.1 });
    assert.deepEqual(rainPoint(-7.382549, 106.65251), { key: '-7.383,106.653', lat: -7.383, lon: 106.653 });
  });

  // Titik acuan, satu titik zona banjir tinggi, dan dua titik zona longsor.
  const points = [
    { hazard: 'acuan', kelas: 0, lat: -7.0, lon: 107.0, rain: rain([10, 5, 0]) },
    { hazard: 'banjir', kelas: 3, lat: -6.9, lon: 107.1, rain: rain([20, 120, 0]) },
    { hazard: 'longsor', kelas: 2, lat: -7.2, lon: 107.3, rain: rain([60, 10, 0], [0, 20, 20]) },
    { hazard: 'longsor', kelas: 3, lat: -7.4, lon: 107.2, rain: rain([30, 10, 0]) },
  ];
  const rainAt = (point) => point.rain;
  const byHazard = (outlook) => Object.fromEntries(outlook.map((o) => [o.hazard, o]));

  test('level kab/kota = level tertinggi dari titik-titiknya, beserta titik dan tanggalnya', () => {
    const outlook = byHazard(regionOutlook(points, rainAt));
    assert.equal(outlook.hujan.level, 2);
    assert.deepEqual([outlook.hujan.lat, outlook.hujan.lon], [-6.9, 107.1]);
    assert.equal(outlook.banjir.level, 2);
    assert.equal(outlook.banjir.peakDate, '2026-09-30');
    // Pemicu tingkat 2 di zona sedang (Waspada) mengalahkan hujan di bawah ambang pemicu di zona tinggi (Normal).
    assert.equal(outlook.longsor.level, 1);
    assert.equal(outlook.longsor.peakDate, '2026-09-29');
    assert.deepEqual([outlook.longsor.lat, outlook.longsor.lon], [-7.2, 107.3]);
    assert.match(outlook.longsor.reason, /zona bahaya sedang \(InaRISK\)/);
  });

  test('level sama: titik dengan hujan tertinggi yang dipilih', () => {
    // Keduanya Waspada: tingkat 2 di zona sedang (60 mm) dan tingkat 1 di zona tinggi (90 mm).
    const tie = [
      { hazard: 'longsor', kelas: 2, lat: -7.2, lon: 107.3, rain: rain([60, 0, 0], [0, 20, 20]) },
      { hazard: 'longsor', kelas: 3, lat: -7.4, lon: 107.2, rain: rain([0, 90, 0], [0, 0, 10]) },
    ];
    const outlook = byHazard(regionOutlook(tie, rainAt));
    assert.equal(outlook.longsor.level, 1);
    assert.equal(outlook.longsor.lat, -7.4);
  });

  test('tanpa zona bahaya: Normal dengan alasan; tanpa hujan: tidak ada data', () => {
    const [acuan] = points;
    const onlyReference = byHazard(regionOutlook([acuan], rainAt));
    assert.equal(onlyReference.hujan.level, 0);
    assert.equal(onlyReference.banjir.level, 0);
    assert.match(onlyReference.banjir.reason, /tidak ada zona bahaya banjir InaRISK/);
    assert.match(onlyReference.longsor.reason, /tanah longsor/);

    const noRain = regionOutlook(points, () => null);
    assert.ok(noRain.every((o) => o.level === null && /gagal dimuat/.test(o.reason)));
  });

  test('level per hari: hari yang sudah lewat tidak ikut menentukan jendela berikutnya', () => {
    const daily = regionDailyOutlook(points, rainAt, DATES);
    assert.equal(daily.length, DATES.length * 3);
    const on = (date, hazard) => daily.find((d) => d.date === date && d.hazard === hazard);
    assert.equal(on('2026-09-29', 'longsor').level, 1);
    assert.equal(on('2026-09-30', 'banjir').level, 2);
    assert.equal(on('2026-09-30', 'banjir').rainMm, 120);
    // 30 Sep di titik banjir: 120 mm sesudah 20 mm = tingkat 2, di zona tinggi = Siaga.
    assert.equal(
      on('2026-09-30', 'banjir').reason,
      'hujan 120 mm pada hari itu dan 20 mm dalam dua hari sebelumnya (pemicu hujan tingkat 2 dari 3); zona bahaya tinggi (InaRISK)',
    );
    assert.equal(on('2026-10-01', 'hujan').level, 0);

    // Jendela 29 Sep–1 Okt: puncak banjir 30 Sep. Jendela mulai 1 Okt: Normal.
    const all = Object.fromEntries(summarizeDays(daily, DATES).map((s) => [s.hazard, s]));
    assert.deepEqual([all.banjir.level, all.banjir.peakDate], [2, '2026-09-30']);
    const later = Object.fromEntries(summarizeDays(daily, ['2026-10-01']).map((s) => [s.hazard, s]));
    assert.deepEqual([later.hujan.level, later.banjir.level, later.longsor.level], [0, 0, 0]);
    assert.equal(later.banjir.peakDate, null);
  });

  test('pemicu per hari memakai hujan dua hari sebelumnya', () => {
    const wet = [{ hazard: 'longsor', kelas: 3, lat: -7.4, lon: 107.2, rain: rain([30, 40, 0], [0, 10, 20]) }];
    const longsor = (daily, date) => daily.find((d) => d.date === date && d.hazard === 'longsor');
    const daily = regionDailyOutlook(wet, rainAt, DATES);
    // 29 Sep: 30 mm sesudah 10 + 20 mm = tingkat 1. 30 Sep: 40 mm sesudah 20 + 30 mm = tingkat 2.
    // 1 Okt: kering sesudah 30 + 40 mm = di bawah ambang. Zona tinggi: Waspada, Siaga, Normal.
    assert.deepEqual(DATES.map((date) => longsor(daily, date).level), [1, 2, 0]);
    assert.equal(
      longsor(daily, '2026-09-30').reason,
      'hujan 40 mm pada hari itu dan 50 mm dalam dua hari sebelumnya (pemicu hujan tingkat 2 dari 3); zona bahaya tinggi (InaRISK)',
    );
    assert.match(longsor(daily, '2026-10-01').reason, /^hujan 0 mm pada hari itu dan 70 mm dalam dua hari sebelumnya \(di bawah ambang pemicu\)/);

    // Prakiraan yang sama sesudah tiga hari kering: 29 Sep di bawah ambang, 30 Sep tinggal tingkat 1.
    const dry = regionDailyOutlook([{ ...wet[0], rain: rain([30, 40, 0]) }], rainAt, DATES);
    assert.deepEqual(DATES.map((date) => longsor(dry, date).level), [0, 1, 0]);

    // Titik zona banjir dengan hujan yang sama mendapat tingkat pemicu yang sama, dikalikan kelas bahayanya (sedang).
    const banjir = regionDailyOutlook([{ ...wet[0], hazard: 'banjir', kelas: 2 }], rainAt, DATES);
    assert.deepEqual(DATES.map((date) => banjir.find((d) => d.date === date && d.hazard === 'banjir').level), [1, 1, 0]);
  });
});

describe('hujan untuk banyak lokasi (Open-Meteo)', () => {
  const cells = Array.from({ length: 5 }, (_, i) => ({ key: `c${i}`, lat: -7 + i * 0.25, lon: 107 }));
  // Balasan Open-Meteo: satu objek per lokasi, urutannya sama dengan permintaan.
  const reply = (url) => {
    const count = new URL(url).searchParams.get('latitude').split(',').length;
    const location = { elevation: 10, daily: { time: [...PAST_DATES, ...DATES], precipitation_sum: [1, 2, 3, 40, 50, 60] } };
    return count === 1 ? location : Array.from({ length: count }, () => location);
  };

  test('URL memuat semua lokasi, 3 hari lalu, dan 4 hari prakiraan', () => {
    const url = new URL(rainBatchUrl(cells.slice(0, 2)));
    assert.equal(url.searchParams.get('latitude'), '-7,-6.75');
    assert.equal(url.searchParams.get('past_days'), '3');
    assert.equal(url.searchParams.get('forecast_days'), '4');
    assert.equal(url.searchParams.get('timezone'), 'Asia/Jakarta');
  });

  test('lokasi dikirim per batch dengan jeda', async () => {
    const pauses = [];
    const { rain: result, failed } = await fetchRainPoints(cells, {
      batchSize: 2,
      pauseMs: 12_000,
      sleep: async (ms) => pauses.push(ms),
      clock: () => 0,
      getJson: async (url) => reply(url),
    });
    assert.equal(failed, 0);
    assert.equal(result.size, 5);
    assert.deepEqual(pauses, [12_000, 12_000]);
    assert.deepEqual(result.get('c4').pastDays.map((d) => d.precipitationMm), [1, 2, 3]);
    assert.deepEqual(result.get('c4').days.map((d) => d.precipitationMm), [40, 50, 60]);
  });

  test('kuota per menit habis: tunggu satu menit lalu coba lagi', async () => {
    const pauses = [];
    let calls = 0;
    const { rain: result, failed } = await fetchRainPoints(cells.slice(0, 2), {
      sleep: async (ms) => pauses.push(ms),
      getJson: async (url) => {
        if (calls++ === 0) throw Object.assign(new Error('HTTP 429'), { status: 429 });
        return reply(url);
      },
    });
    assert.equal(failed, 0);
    assert.equal(result.size, 2);
    assert.deepEqual(pauses, [65_000]);
  });

  test('batch gagal dihitung; tiga kegagalan berturut-turut menghentikan permintaan', async () => {
    let calls = 0;
    const { rain: result, failed, error } = await fetchRainPoints(cells, {
      batchSize: 1,
      sleep: async () => {},
      getJson: async () => {
        calls++;
        throw new Error('HTTP 502');
      },
    });
    assert.equal(calls, 3);
    assert.equal(failed, 5);
    assert.equal(result.size, 0);
    assert.equal(error, 'HTTP 502');
  });

  test('balasan yang sudah lambat tidak ditambah jeda; tenggat menghentikan batch baru', async () => {
    let now = 0;
    const pauses = [];
    const { rain: result, notStarted } = await fetchRainPoints(cells, {
      batchSize: 2,
      pauseMs: 12_000,
      deadline: 30_000,
      clock: () => now,
      sleep: async (ms) => {
        pauses.push(ms);
        now += ms;
      },
      // Tiap balasan butuh 20 detik.
      getJson: async (url) => {
        now += 20_000;
        return reply(url);
      },
    });
    assert.deepEqual(pauses, []);
    assert.equal(result.size, 4);
    assert.equal(notStarted, 1);
  });

  test('jumlah lokasi di balasan harus sama dengan yang diminta', async () => {
    const { failed, error } = await fetchRainPoints(cells.slice(0, 3), { sleep: async () => {}, getJson: async () => [reply('https://x/?latitude=1')] });
    assert.equal(failed, 3);
    assert.match(error, /mengirim 1 lokasi, diminta 3/);
  });
});
