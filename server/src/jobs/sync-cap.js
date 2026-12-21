import { query, withTransaction } from '../db.js';
import { fetchCapAlert, fetchCapFeed, isOperationalCap } from '../sources/bmkg-cap.js';
import { notifyCapAlerts } from './notify.js';

// Peringatan yang sudah lewat masa berlakunya dihapus setelah 30 hari; XML aslinya
// tetap ada di arsip perekam (cabang arsip-data).
const KEEP_DAYS = 30;

// Poligon tiap kecamatan diperbaiki (ST_MakeValid) lalu digabung. Kab/kota yang
// terkena = kab/kota yang memuat titik di dalam poligon tiap kecamatan, supaya
// kecamatan yang hanya bersinggungan dengan batas kab/kota lain tidak ikut.
const INSERT_ALERT = `
  WITH parts AS (
    SELECT ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(p), 4326)) AS g
    FROM jsonb_array_elements($15::jsonb) AS p
  ),
  merged AS (
    SELECT ST_Multi(ST_CollectionExtract(ST_Union(g), 3)) AS g FROM parts
  ),
  inserted AS (
    INSERT INTO cap_alerts (identifier, event, severity, urgency, certainty, headline, description, area_desc,
                            web, url, sent, effective, expires, utc_offset, superseded_at, geom)
    SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
           (SELECT min(sent) FROM cap_revisions WHERE $1 = ANY(replaces)), merged.g
    FROM merged WHERE NOT ST_IsEmpty(merged.g)
    ON CONFLICT DO NOTHING
    RETURNING identifier
  )
  INSERT INTO cap_alert_wilayah (identifier, kode)
  SELECT DISTINCT inserted.identifier, w.kode
  FROM inserted CROSS JOIN parts
  JOIN wilayah w ON w.tingkat <> 'provinsi' AND ST_Intersects(w.geom, ST_PointOnSurface(parts.g))
  ON CONFLICT DO NOTHING`;

// Batalkan yang sudah ada sekarang. Yang baru tiba di kemudian hari membaca
// rujukan ini saat INSERT, termasuk bila RSS mengurutkan pesan terbaru dulu.
const SAVE_REVISION = `
  INSERT INTO cap_revisions (identifier, url, msg_type, sent, replaces)
  VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`;
const SUPERSEDE = `
  UPDATE cap_alerts SET superseded_at = $2
  WHERE identifier = ANY($1) AND (superseded_at IS NULL OR superseded_at > $2)`;

async function saveAlert(client, cap, url) {
  if (cap.msg_type !== 'Alert') {
    if (!cap.references?.length) throw new Error(`CAP ${cap.identifier} tanpa rujukan`);
    const revision = await client.query(SAVE_REVISION, [cap.identifier, url, cap.msg_type, cap.sent, cap.references]);
    if (!revision.rowCount) return;
    await client.query(SUPERSEDE, [cap.references, cap.sent]);
    if (cap.msg_type === 'Cancel' || !cap.expires || !cap.polygons?.length) return;
  }
  const polygons = cap.polygons.map((ring) => ({ type: 'Polygon', coordinates: [ring] }));
  if (!polygons.length) throw new Error(`CAP ${cap.identifier} tanpa poligon`);
  await client.query(INSERT_ALERT, [
    cap.identifier, cap.event ?? 'Peringatan cuaca', cap.severity, cap.urgency, cap.certainty, cap.headline, cap.description,
    cap.area_desc, cap.web, url, cap.sent, cap.effective, cap.expires, cap.utc_offset, JSON.stringify(polygons),
  ]);
}

// fetchFeed dan fetchAlert dapat diganti saat test supaya tidak memanggil BMKG.
export async function syncCapAlerts({ fetchFeed = fetchCapFeed, fetchAlert = fetchCapAlert } = {}) {
  const items = await fetchFeed();
  // Berkas yang sama diterbitkan ulang BMKG dengan identifier baru: yang URL-nya
  // sudah tersimpan tidak diunduh, disimpan, dan diberitahukan lagi.
  const { rows } = await query(`
    SELECT identifier, url FROM cap_alerts WHERE identifier = ANY($1) OR url = ANY($2)
    UNION ALL
    SELECT identifier, url FROM cap_revisions WHERE identifier = ANY($1) OR url = ANY($2)`, [
    items.map((i) => i.identifier),
    items.map((i) => i.url),
  ]);
  const known = new Set(rows.flatMap((r) => [r.identifier, r.url]));

  const saved = [];
  const errors = [];
  for (const item of items) {
    if (known.has(item.identifier) || known.has(item.url)) continue;
    try {
      const cap = await fetchAlert(item.url);
      if (!isOperationalCap(cap) || known.has(cap.identifier)) continue;
      await withTransaction((client) => saveAlert(client, cap, item.url));
      known.add(cap.identifier);
      known.add(item.url);
      saved.push(cap.identifier);
    } catch (err) {
      errors.push(`${item.identifier}: ${err.message}`);
    }
  }
  await query(`DELETE FROM cap_alerts WHERE expires < now() - make_interval(days => $1)`, [KEEP_DAYS]);
  await query(`DELETE FROM cap_revisions WHERE first_seen_at < now() - make_interval(days => $1)`, [KEEP_DAYS]);

  // Notifikasi gagal tidak menggagalkan sinkronisasi; dicoba lagi tidak perlu,
  // karena peringatan ini hanya berlaku ±2 jam.
  try {
    await notifyCapAlerts(saved);
  } catch (err) {
    errors.push(`notifikasi: ${err.message}`);
  }
  return { items: items.length, message: errors.length ? errors.join('; ') : null, saved };
}
