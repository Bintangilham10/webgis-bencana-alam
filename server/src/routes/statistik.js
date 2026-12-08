import { Router } from 'express';
import { query } from '../db.js';
import { memoize } from '../lib/cache.js';

// Halaman Statistik (web/statistik.html): hitungan harian kejadian dan kinerja
// sistem dari data yang sudah disimpan SIGAP. Tidak memanggil layanan luar.
// Hari dihitung dalam WIB. Data hanya ada sejak sumbernya disimpan di server ini,
// jadi tiap bagian menyebut tanggal data pertamanya.

export const PERIODS = [7, 30, 90];
const TZ = 'Asia/Jakarta';

// Daftar tanggal WIB (YYYY-MM-DD) dari `days` hari terakhir sampai hari ini.
export function dayList(days, now = new Date()) {
  const today = new Date(now.getTime() + 7 * 3_600_000);
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    out.push(new Date(today.getTime() - i * 86_400_000).toISOString().slice(0, 10));
  }
  return out;
}

// Baris { hari, kunci, n } menjadi deret per kunci yang sejajar dengan `days`
// (hari tanpa baris = 0).
export function series(rows, days, keys) {
  const index = new Map(days.map((d, i) => [d, i]));
  const out = Object.fromEntries(keys.map((k) => [k, days.map(() => 0)]));
  for (const r of rows) {
    const i = index.get(r.hari);
    if (i !== undefined && out[r.kunci]) out[r.kunci][i] += Number(r.n);
  }
  return out;
}

const day = (col) => `to_char(${col} AT TIME ZONE '${TZ}', 'YYYY-MM-DD')`;

const QUAKES = `
  SELECT ${day('occurred_at')} AS hari,
         CASE WHEN magnitude >= 5 THEN 'm5' WHEN magnitude >= 4 THEN 'm4' ELSE 'm3' END AS kunci,
         count(*) AS n
  FROM events
  WHERE source = 'bmkg' AND hazard = 'gempa' AND occurred_at >= $1
  GROUP BY 1, 2`;

const QUAKE_TOP = `
  SELECT magnitude, depth_km, occurred_at, props->>'wilayah' AS wilayah
  FROM events
  WHERE source = 'bmkg' AND hazard = 'gempa' AND occurred_at >= $1
  ORDER BY magnitude DESC NULLS LAST, occurred_at DESC
  LIMIT 5`;

// Gempa BMKG M >= 5 yang juga ada di katalog luar (selisih <= 60 detik, <= 100 km).
const QUAKE_MATCH = `
  SELECT count(*) AS n,
         count(*) FILTER (WHERE EXISTS (
           SELECT 1 FROM events o
           WHERE o.hazard = 'gempa' AND o.source IN ('usgs', 'emsc', 'gfz')
             AND o.occurred_at BETWEEN e.occurred_at - interval '60 seconds' AND e.occurred_at + interval '60 seconds'
             AND ST_DWithin(o.geom::geography, e.geom::geography, 100000))) AS cocok
  FROM events e
  WHERE e.source = 'bmkg' AND e.hazard = 'gempa' AND e.magnitude >= 5
    AND e.occurred_at >= $1 AND e.occurred_at < now() - interval '2 days'`;

const CAP = `
  SELECT ${day('sent')} AS hari, severity AS kunci, count(*) AS n
  FROM cap_alerts WHERE sent >= $1 GROUP BY 1, 2`;

const CAP_PROVINCES = `
  SELECT coalesce(nullif(area_desc, ''), 'Tanpa nama wilayah') AS provinsi, count(*) AS n
  FROM cap_alerts WHERE sent >= $1
  GROUP BY 1 ORDER BY n DESC, provinsi LIMIT 10`;

const CAP_EVENTS = `
  SELECT event AS jenis, count(*) AS n
  FROM cap_alerts WHERE sent >= $1
  GROUP BY 1 ORDER BY n DESC LIMIT 6`;

const VOLCANO_LEVELS = `SELECT level, count(*) AS n FROM volcanoes GROUP BY level`;

const NOTIFICATIONS = `
  SELECT ${day('created_at')} AS hari, kind AS kunci, count(*) AS n
  FROM notifications WHERE created_at >= $1 GROUP BY 1, 2`;

// Jeda dari waktu sumber sampai notifikasi disimpan (menit). Gunung api tidak
// punya waktu penetapan level dari MAGMA, jadi tidak dihitung.
const NOTIFICATION_DELAY = `
  SELECT kind,
         count(*) AS n,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM created_at - source_time) / 60) AS median_menit,
         percentile_cont(0.9) WITHIN GROUP (ORDER BY extract(epoch FROM created_at - source_time) / 60) AS p90_menit
  FROM notifications
  WHERE created_at >= $1 AND source_time IS NOT NULL AND kind <> 'gunung_api' AND created_at >= source_time
  GROUP BY kind`;

// Indikasi SIGAP: run terakhir tiap hari, kab/kota berlevel Waspada ke atas pada
// hari pertama prakiraannya, per bahaya.
const OUTLOOK = `
  WITH runs AS (
    SELECT DISTINCT ON (${day('finished_at')}) id, ${day('finished_at')} AS hari
    FROM indikasi_run WHERE finished_at >= $1
    ORDER BY ${day('finished_at')}, finished_at DESC
  )
  SELECT r.hari, h.hazard AS kunci, count(DISTINCT h.kode) AS n
  FROM runs r
  JOIN indikasi_run ir ON ir.id = r.id
  JOIN indikasi_hari h ON h.run_id = r.id AND h.tanggal = ir.forecast_from AND h.level >= 1
  GROUP BY 1, 2`;

const SYNC = `
  SELECT source, count(*) AS runs, count(*) FILTER (WHERE ok) AS ok,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms) AS median_ms
  FROM sync_logs WHERE started_at >= $1
  GROUP BY source ORDER BY source`;

const FIRST = `
  SELECT
    (SELECT min(occurred_at) FROM events WHERE source = 'bmkg' AND hazard = 'gempa') AS gempa,
    (SELECT min(sent) FROM cap_alerts) AS cuaca,
    (SELECT min(created_at) FROM notifications) AS notifikasi,
    (SELECT min(finished_at) FROM indikasi_run) AS indikasi,
    (SELECT min(started_at) FROM sync_logs) AS sistem`;

const num = (x, digits = 1) => (x == null ? null : Math.round(Number(x) * 10 ** digits) / 10 ** digits);

export async function buildStatistik(hari, now = new Date()) {
  const days = dayList(hari, now);
  const since = new Date(`${days[0]}T00:00:00+07:00`);
  const p = [since];
  const [quakes, top, match, cap, capProv, capEvents, volc, notif, delay, outlook, sync, first] = await Promise.all(
    [QUAKES, QUAKE_TOP, QUAKE_MATCH, CAP, CAP_PROVINCES, CAP_EVENTS, VOLCANO_LEVELS, NOTIFICATIONS, NOTIFICATION_DELAY, OUTLOOK, SYNC, FIRST].map((sql) =>
      query(sql, sql === VOLCANO_LEVELS || sql === FIRST ? [] : p).then((r) => r.rows),
    ),
  );
  const sum = (arr) => arr.reduce((a, b) => a + b, 0);
  const gempa = series(quakes, days, ['m3', 'm4', 'm5']);
  const cuaca = series(cap, days, ['Minor', 'Moderate', 'Severe', 'Extreme', 'Unknown']);
  const notifikasi = series(notif, days, ['gempa', 'gunung_api', 'cuaca']);
  const indikasi = series(outlook, days, ['hujan', 'banjir', 'longsor']);
  const levels = Object.fromEntries([1, 2, 3, 4].map((l) => [l, Number(volc.find((v) => v.level === l)?.n ?? 0)]));
  return {
    hari,
    dari: days[0],
    sampai: days.at(-1),
    days,
    data_sejak: Object.fromEntries(Object.entries(first[0]).map(([k, v]) => [k, v ? new Date(v).toISOString() : null])),
    gempa: {
      deret: gempa,
      total: sum(gempa.m3) + sum(gempa.m4) + sum(gempa.m5),
      m5: sum(gempa.m5),
      terbesar: top.map((q) => ({ magnitude: num(q.magnitude), kedalaman_km: num(q.depth_km, 0), waktu: q.occurred_at, wilayah: q.wilayah })),
      verifikasi: { m5_lebih_dari_2_hari: Number(match[0].n), cocok_katalog_luar: Number(match[0].cocok) },
    },
    cuaca: {
      deret: cuaca,
      total: Object.values(cuaca).reduce((a, s) => a + sum(s), 0),
      provinsi: capProv.map((r) => ({ nama: r.provinsi, n: Number(r.n) })),
      jenis: capEvents.map((r) => ({ nama: r.jenis, n: Number(r.n) })),
    },
    gunung_api: { level: levels, dipantau: sum(Object.values(levels)), perubahan: sum(notifikasi.gunung_api) },
    notifikasi: {
      deret: notifikasi,
      total: Object.values(notifikasi).reduce((a, s) => a + sum(s), 0),
      jeda: delay.map((r) => ({ jenis: r.kind, n: Number(r.n), median_menit: num(r.median_menit), p90_menit: num(r.p90_menit) })),
    },
    indikasi: { deret: indikasi },
    sistem: sync.map((r) => ({
      sumber: r.source,
      jalan: Number(r.runs),
      berhasil: Number(r.ok),
      persen: num((100 * Number(r.ok)) / Number(r.runs)),
      median_ms: num(r.median_ms, 0),
    })),
    computed_at: now.toISOString(),
  };
}

export function createStatistikRouter() {
  const router = Router();
  const load = memoize((hari) => buildStatistik(hari), 5 * 60_000, { maxEntries: PERIODS.length });
  router.get('/statistik', async (req, res) => {
    const hari = Number(req.query.hari ?? 30);
    if (!PERIODS.includes(hari)) return res.status(400).json({ error: `hari harus salah satu dari ${PERIODS.join(', ')}` });
    res.set('Cache-Control', 'public, max-age=300').json(await load(hari));
  });
  return router;
}
