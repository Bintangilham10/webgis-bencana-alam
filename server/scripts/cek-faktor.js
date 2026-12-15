// Pemeriksaan silang berkas faktor: luas kelas dari grid analisis (taksiran) terhadap
// luas irisan poligon yang dihitung tepat oleh PostGIS (ukuran geometri).
//
//   node scripts/cek-faktor.js 32.04 32.73 13.71
//
// Untuk dua parameter berpoligon yang objeknya sedikit (curah hujan dan geologi),
// poligon sumber diambil lagi tanpa penyederhanaan, dipotong dengan batas wilayah
// (ST_Intersection), dan luas geodesiknya dijumlah per kelas. Angka itu lalu
// dibandingkan dengan luas kelas yang sama di web/public/data/faktor/<kode>.json.
// Basis data hanya dibaca (tidak ada tabel yang dibuat); berkas faktor tidak diubah.
//
// Dua cara itu tidak akan persis sama: grid mewakili tiap sel dengan titik pusatnya,
// dan bila poligon sumber bertumpang tindih, grid menghitung tiap sel sekali sedangkan
// irisan poligon menghitung tumpang tindihnya dua kali. Selisih yang besar tanpa sebab
// itu berarti ada yang salah di pemotongan atau di hitungan luas.
import { readFile } from 'node:fs/promises';
import { pool, query } from '../src/db.js';
import { fetchJson } from '../src/lib/http.js';

const KSP = 'https://kspservices.big.go.id/satupeta/rest/services/PUBLIK/SUMBER_DAYA_ALAM_DAN_LINGKUNGAN/MapServer';
const LAPIS = {
  hujan: { lapis: 17, oid: 'objectid', kolom: ['crhhjn'], label: (p) => String(p.crhhjn ?? '').trim().replace(/\s+/g, ' ') },
  geologi: {
    lapis: 8, oid: 'objectid_1', kolom: ['simobj', 'namobj', 'remark'],
    label: (p) => {
      const bersih = (v) => (String(v ?? '').trim() === '-' ? '' : String(v ?? '').trim());
      return [bersih(p.simobj), bersih(p.remark) || bersih(p.namobj)].filter(Boolean).join(' · ');
    },
  },
};

async function ambilFitur({ lapis, oid, kolom }, kotak) {
  const fitur = [];
  let terakhir = -1;
  for (;;) {
    const url = `${KSP}/${lapis}/query?${new URLSearchParams({
      f: 'geojson', where: `${oid} > ${terakhir}`, geometry: kotak.join(','), inSR: '4326', geometryType: 'esriGeometryEnvelope',
      spatialRel: 'esriSpatialRelIntersects', outSR: '4326', outFields: [oid, ...kolom].join(','), returnGeometry: 'true',
      orderByFields: `${oid} ASC`, resultRecordCount: '500', geometryPrecision: '7',
    })}`;
    const doc = await fetchJson(url, { timeoutMs: 120_000, retries: 3 });
    if (!Array.isArray(doc.features)) throw new Error(`lapisan ${lapis}: jawaban tidak terbaca`);
    if (!doc.features.length) return fitur;
    for (const f of doc.features) {
      terakhir = Math.max(terakhir, f.properties[oid]);
      fitur.push(f);
    }
  }
}

async function periksa(kode) {
  const berkas = JSON.parse(await readFile(new URL(`../../web/public/data/faktor/${kode}.json`, import.meta.url), 'utf8'));
  const { rows: [w] } = await query('SELECT ST_XMin(geom) AS barat, ST_YMin(geom) AS selatan, ST_XMax(geom) AS timur, ST_YMax(geom) AS utara FROM wilayah WHERE kode = $1', [kode]);
  console.log(`\n${kode} ${berkas.nama} (grid ${berkas.grid.langkah_derajat}°, luas geodesik ${berkas.batas.luas_geodesik_km2} km²)`);
  let terbesar = 0;
  for (const [id, atur] of Object.entries(LAPIS)) {
    const faktor = berkas.faktor.find((f) => f.id === id);
    if (faktor?.status !== 'ok') continue;
    const fitur = await ambilFitur(atur, [w.barat, w.selatan, w.timur, w.utara]);
    const { rows } = await query(
      `SELECT f.label, sum(ST_Area(ST_Intersection(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(f.g), 4326)), w.geom)::geography)) / 1e6 AS km2
       FROM unnest($1::text[], $2::text[]) AS f(g, label) CROSS JOIN (SELECT geom FROM wilayah WHERE kode = $3) AS w
       GROUP BY f.label`,
      [fitur.map((f) => JSON.stringify(f.geometry)), fitur.map((f) => atur.label(f.properties)), kode],
    );
    const tepat = new Map(rows.map((r) => [r.label, Number(r.km2)]));
    const jumlahTepat = [...tepat.values()].reduce((a, b) => a + b, 0);
    console.log(`  ${faktor.nama}: ${fitur.length} objek, jumlah irisan ${jumlahTepat.toFixed(2)} km² (tumpang tindih sumber ikut terhitung), sel grid yang ditimpa ${faktor.catatan_olah?.sel_ditimpa ?? 0}`);
    for (const k of faktor.kelas.slice(0, 8)) {
      const a = tepat.get(k.label) ?? 0;
      const selisih = k.km2 - a;
      terbesar = Math.max(terbesar, Math.abs((100 * selisih) / berkas.batas.luas_geodesik_km2));
      console.log(`    ${k.label.padEnd(46)} grid ${k.km2.toFixed(2).padStart(9)} km²   irisan ${a.toFixed(2).padStart(9)} km²   selisih ${selisih.toFixed(2).padStart(7)} km² (${((100 * selisih) / berkas.batas.luas_geodesik_km2).toFixed(3)}% wilayah)`);
    }
  }
  console.log(`  selisih terbesar: ${terbesar.toFixed(3)}% luas wilayah`);
  return terbesar;
}

const kode = process.argv.slice(2).filter((a) => /^\d{2}\.\d{2}$/.test(a));
if (!kode.length) {
  console.error('Pakai: node scripts/cek-faktor.js <kode> [<kode> ...]');
  process.exitCode = 1;
} else {
  try {
    for (const k of kode) await periksa(k);
  } finally {
    await pool.end();
  }
}
