// Analisis wilayah per kab/kota: sebaran kelas bahaya InaRISK di dalam batas wilayah,
// catatan longsor yang jatuh di dalamnya, fasilitas, titik pantau, dan indikasi 3 hari.
// Semuanya dibaca dari basis data lokal, jadi tetap tersedia saat layanan luar tidak
// bisa dihubungi.
//
// Luas kelas dihitung dengan memotong sel raster tepat di garis batas wilayah (operasi
// vektor di PostGIS), lalu diukur sebagai luas geodesik. Itu berbeda dari ringkasan
// nasional di tabel wilayah_bahaya (scripts/seed-bahaya.js), yang menghitung sel utuh
// yang pusatnya di dalam wilayah dikali luas sel pada satu lintang. Hitungan sel utuh
// cepat untuk 514 kab/kota, tetapi di tepi wilayah ia bisa melebihi luas wilayahnya
// sendiri. Keduanya disajikan berdampingan supaya selisihnya terlihat; tabel
// wilayah_bahaya tidak diubah dari sini.
import { query, withDedicatedConnection } from '../db.js';
import { hazardClassByValue, landslideTrigger, RULES_VERSION } from '../lib/warning-rules.js';
import rules from '../../../recorder/src/lib/rules.json' with { type: 'json' };

// Bahaya yang punya raster kelas di bahaya_raster. Hanya longsor yang punya inventaris
// kejadian (events.hazard = 'longsor'); arsip itu tidak dipakai untuk banjir.
export const BAHAYA = {
  longsor: { id: 'longsor', nama: 'Tanah longsor', inventaris: true },
  banjir: { id: 'banjir', nama: 'Banjir', inventaris: false },
};
export const POLA_KODE = /^\d{2}\.\d{2}$/;
// Ukuran sel raster kelas (scripts/seed-bahaya.js), ±550 m di khatulistiwa.
export const SEL_DERAJAT = 0.005;
const SEL_METER = 550;
// Server produksi kecil (RAM 1 GB). Hitungan geometri besar dijalankan satu per satu
// di satu koneksi basis data tersendiri yang ditutup sesudahnya, dan dibatasi waktunya,
// supaya dua wilayah besar yang diminta bersamaan tidak menghabiskan memori basis data
// dan memori yang terpakai segera kembali ke sistem.
const BATAS_WAKTU_KUERI = '40s';
// Kode PostgreSQL untuk kueri yang dibatalkan karena melewati batas waktu.
const KUERI_DIBATALKAN = '57014';
// Di bawah luas ini (km²) sisa wilayah dianggap nol: hanya selisih pembulatan.
const SISA_BERARTI_KM2 = 0.005;
const NILAI_KELAS = [1, 2, 3];
// Urutan baris saat catatan longsor dibandingkan dengan luas kelas.
const KELAS_BANDING = ['rendah', 'sedang', 'tinggi', 'tanpa_kelas'];
// Jejak indikasi yang tersimpan: sekian hari ke belakang sampai hari ini (WIB).
const JEJAK_HARI = 30;
const KATEGORI_FASILITAS = ['evakuasi', 'titik_kumpul', 'rumah_sakit', 'klinik', 'polisi', 'pemadam'];

const bulat = (x, digit = 4) => (x == null ? null : Math.round(x * 10 ** digit) / 10 ** digit);
// Nama tempat di laporan lapangan kadang terpotong (mis. "B"); yang terlalu pendek dilewati.
const namaTempat = (teks) => (teks && teks.trim().length >= 3 ? teks.trim() : null);

// Selang kepercayaan Wilson 95% untuk proporsi k dari n (Wilson 1927). Dipakai untuk
// menunjukkan seberapa lebar ketidakpastian bagian catatan longsor di tiap kelas.
export function selangWilson(k, n, z = 1.959964) {
  if (!n) return null;
  const p = k / n;
  const z2 = z * z;
  const tengah = (p + z2 / (2 * n)) / (1 + z2 / n);
  const lebar = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
  return [Math.max(0, tengah - lebar), Math.min(1, tengah + lebar)];
}
const persen = (bagian, seluruh) => (seluruh > 0 ? bulat((100 * bagian) / seluruh, 3) : null);
const idKelas = (nilai) => hazardClassByValue(nilai)?.id ?? null;

const PROFIL = `
  SELECT w.kode, w.nama, w.tingkat, w.induk_kode, p.nama AS provinsi,
         ST_Area(w.geom::geography) / 1e6 AS luas_km2,
         ST_XMin(w.geom) AS barat, ST_YMin(w.geom) AS selatan, ST_XMax(w.geom) AS timur, ST_YMax(w.geom) AS utara,
         ST_X(w.titik) AS lon, ST_Y(w.titik) AS lat,
         ST_NumGeometries(w.geom) AS bagian,
         ST_AsGeoJSON(w.geom, 5) AS geometry
  FROM wilayah w LEFT JOIN wilayah p ON p.kode = w.induk_kode
  WHERE w.kode = $1 AND w.tingkat <> 'provinsi'`;

// Sel raster yang tersentuh wilayah dijadikan poligon per kelas, lalu dipotong tepat
// di batas wilayah. ST_Clip dengan touched = true mengambil setiap sel yang disentuh
// wilayah, termasuk sel yang hanya terpotong tepinya dan pulau yang lebih kecil dari
// satu sel. (Versi pertama memakai ST_Buffer seluruh wilayah untuk tujuan yang sama;
// untuk wilayah berpulau ribuan, penyangga itu saja memakan ±170 MB.) Baris kelas 0 =
// bagian wilayah yang tidak tertutup kelas mana pun, hanya untuk digambar di peta.
// Geometri dikembalikan sebagai teks GeoJSON supaya server tidak mengurainya.
//
// Kolom petak_*: bidang kelas tinggi terluas yang bersambung. "Bersambung" = sel yang
// bersisian; dua sel yang hanya bertemu di sudut menjadi dua bidang (begitulah
// ST_Union menyatukan persegi). Dengan ini "di bagian mana kelas tinggi paling
// banyak" bisa dijawab dengan luas terukur, bukan kesan dari peta.
const ZONA = `
  WITH w AS MATERIALIZED (SELECT geom FROM wilayah WHERE kode = $1),
  sel AS (
    SELECT d.val, d.geom
    FROM bahaya_raster r
    CROSS JOIN w
    CROSS JOIN LATERAL ST_DumpAsPolygons(ST_Clip(r.rast, 1, w.geom, 0, true, true)) AS d
    WHERE r.hazard = $2 AND ST_Intersects(ST_ConvexHull(r.rast), w.geom)
  ),
  per AS (SELECT val::int AS kelas, ST_Union(geom) AS g FROM sel WHERE val BETWEEN 1 AND 3 GROUP BY 1),
  potong AS MATERIALIZED (
    SELECT per.kelas, ST_CollectionExtract(ST_Intersection(per.g, w.geom), 3) AS g FROM per CROSS JOIN w
  ),
  semua AS (
    SELECT kelas, g FROM potong
    UNION ALL
    SELECT 0, ST_CollectionExtract(
      ST_Difference(w.geom, COALESCE((SELECT ST_Union(g) FROM potong), ST_SetSRID('GEOMETRYCOLLECTION EMPTY'::geometry, 4326))), 3)
    FROM w
  ),
  petak AS (
    SELECT d.geom AS p, ST_Area(d.geom::geography) / 1e6 AS luas
    FROM potong CROSS JOIN LATERAL ST_Dump(potong.g) AS d
    WHERE potong.kelas = 3
  ),
  terluas AS (SELECT p, luas FROM petak ORDER BY luas DESC LIMIT 1),
  ringkas AS (
    SELECT (SELECT count(*)::int FROM petak) AS petak_jumlah, t.luas AS petak_km2,
           ST_XMin(t.p) AS petak_barat, ST_YMin(t.p) AS petak_selatan, ST_XMax(t.p) AS petak_timur, ST_YMax(t.p) AS petak_utara
    FROM (SELECT 1) AS satu LEFT JOIN terluas t ON true
  )
  SELECT s.kelas, ST_Area(s.g::geography) / 1e6 AS luas_km2, ST_AsGeoJSON(s.g, 5) AS geometry, r.*
  FROM semua s CROSS JOIN ringkas r WHERE NOT ST_IsEmpty(s.g) ORDER BY s.kelas`;

// Garis besar provinsi induk untuk inset letak wilayah: disederhanakan ±2 km, hanya
// untuk digambar kecil. Pengukuran tetap memakai geometri penuh.
const INDUK = `
  SELECT p.kode, p.nama,
         ST_AsGeoJSON(ST_SimplifyPreserveTopology(p.geom, 0.02), 3) AS geometry,
         ST_XMin(p.geom) AS barat, ST_YMin(p.geom) AS selatan, ST_XMax(p.geom) AS timur, ST_YMax(p.geom) AS utara
  FROM wilayah w JOIN wilayah p ON p.kode = w.induk_kode
  WHERE w.kode = $1`;

const ADA_RASTER = 'SELECT EXISTS (SELECT 1 FROM bahaya_raster WHERE hazard = $1) AS ada';
const TERSIMPAN = 'SELECT rendah_km2, sedang_km2, tinggi_km2 FROM wilayah_bahaya WHERE kode = $1 AND hazard = $2';

// Nilai raster di sebuah titik. Petak raster tidak tumpang tindih, jadi max() hanya
// menyatukan hasil dua petak untuk titik yang tepat di garis sambungnya.
const kelasDi = (hazard, titik) =>
  `(SELECT max(ST_Value(r.rast, ${titik})) FROM bahaya_raster r WHERE r.hazard = ${hazard} AND ST_Intersects(ST_ConvexHull(r.rast), ${titik}))::int`;

// ST_Covers: titik tepat di garis batas ikut terhitung. Satu ID hanya muncul sekali.
const RIWAYAT = `
  SELECT e.id, e.props->>'tanggal' AS tanggal, e.props->>'presisi_tanggal' AS presisi,
         e.props->>'kecamatan' AS kecamatan, e.props->>'desa' AS desa, e.props->>'tipe' AS tipe, e.props->>'sumber' AS sumber,
         ST_X(e.geom) AS lon, ST_Y(e.geom) AS lat,
         ${kelasDi("'longsor'", 'e.geom')} AS kelas
  FROM events e JOIN wilayah w ON w.kode = $1 AND ST_Covers(w.geom, e.geom)
  WHERE e.hazard = 'longsor'
  ORDER BY e.props->>'tanggal' DESC NULLS LAST, e.id`;

const INVENTARIS = `
  SELECT count(*)::int AS jumlah, min(props->>'tanggal') AS awal, max(props->>'tanggal') AS akhir
  FROM events WHERE hazard = 'longsor'`;

const TITIK_PANTAU = `
  SELECT hazard, urutan, kelas, piksel, ST_X(geom) AS lon, ST_Y(geom) AS lat
  FROM titik_pantau WHERE kode = $1 AND hazard = ANY($2) ORDER BY hazard, urutan`;

const FASILITAS = `
  SELECT f.category AS kategori, ${kelasDi('$2', 'f.geom')} AS kelas, count(*)::int AS jumlah
  FROM facilities f JOIN wilayah w ON w.kode = $1 AND ST_Covers(w.geom, f.geom)
  GROUP BY 1, 2`;

// Catatan longsor seluruh inventaris menurut kelas raster di titiknya, dan luas tiap
// kelas se-Indonesia dari ringkasan tersimpan (hitung sel utuh; di skala nasional
// selisih tepi antarwilayah saling menutup).
const NASIONAL_CATATAN = `
  SELECT ${kelasDi("'longsor'", 'e.geom')} AS kelas, count(*)::int AS jumlah
  FROM events e WHERE e.hazard = 'longsor' GROUP BY 1`;
const NASIONAL_LUAS = `
  SELECT (SELECT sum(ST_Area(geom::geography)) / 1e6 FROM wilayah WHERE tingkat <> 'provinsi') AS luas_km2,
         sum(rendah_km2) AS rendah, sum(sedang_km2) AS sedang, sum(tinggi_km2) AS tinggi
  FROM wilayah_bahaya WHERE hazard = 'longsor'`;

const DAFTAR = `
  SELECT w.kode, w.nama, w.tingkat, p.nama AS provinsi
  FROM wilayah w LEFT JOIN wilayah p ON p.kode = w.induk_kode
  WHERE w.tingkat <> 'provinsi' ORDER BY w.nama, w.kode`;

// Level harian yang pernah dihitung untuk wilayah ini: untuk tiap tanggal diambil run
// terakhir yang memuatnya, jadi angkanya prakiraan terdekat yang tersimpan.
const JEJAK = `
  SELECT DISTINCT ON (h.tanggal) h.tanggal::text AS tanggal, h.level, h.hujan_mm, r.rules_version
  FROM indikasi_hari h JOIN indikasi_run r ON r.id = h.run_id
  WHERE h.kode = $1 AND h.hazard = $2 AND h.tanggal BETWEEN $3::date - ${JEJAK_HARI - 1} AND $3::date
  ORDER BY h.tanggal, h.run_id DESC`;

const HARI = `
  SELECT tanggal::text AS tanggal, level, hujan_mm, reason, ST_Y(titik) AS lat, ST_X(titik) AS lon
  FROM indikasi_hari
  WHERE run_id = $1 AND kode = $2 AND hazard = $3 AND tanggal BETWEEN $4 AND $5
  ORDER BY tanggal`;

// Luas kelas tinggi banjir, kelas tinggi longsor, dan irisannya. Gridnya sama, jadi
// irisan dua poligon kelas adalah sel yang berkelas tinggi di kedua peta.
const TUMPANG_TINDIH = `
  WITH w AS MATERIALIZED (SELECT geom FROM wilayah WHERE kode = $1),
  tinggi AS (
    SELECT r.hazard, ST_Union(d.geom) AS g
    FROM bahaya_raster r
    CROSS JOIN w
    CROSS JOIN LATERAL ST_DumpAsPolygons(ST_Clip(r.rast, 1, w.geom, 0, true, true)) AS d
    WHERE r.hazard IN ('banjir', 'longsor') AND ST_Intersects(ST_ConvexHull(r.rast), w.geom) AND d.val = 3
    GROUP BY r.hazard
  ),
  potong AS MATERIALIZED (
    SELECT t.hazard, ST_CollectionExtract(ST_Intersection(t.g, w.geom), 3) AS g FROM tinggi t CROSS JOIN w
  )
  SELECT
    EXISTS (SELECT 1 FROM bahaya_raster WHERE hazard = 'banjir') AS ada_banjir,
    EXISTS (SELECT 1 FROM bahaya_raster WHERE hazard = 'longsor') AS ada_longsor,
    COALESCE((SELECT ST_Area(g::geography) FROM potong WHERE hazard = 'banjir'), 0) / 1e6 AS banjir_km2,
    COALESCE((SELECT ST_Area(g::geography) FROM potong WHERE hazard = 'longsor'), 0) / 1e6 AS longsor_km2,
    COALESCE((SELECT ST_Area(ST_Intersection(b.g, l.g)::geography) FROM potong b, potong l
              WHERE b.hazard = 'banjir' AND l.hazard = 'longsor'), 0) / 1e6 AS irisan_km2`;

// ---------- satu hitungan berat pada satu waktu ----------

let antrean = Promise.resolve();
// kerja() baru dimulai setelah hitungan berat sebelumnya selesai (berhasil atau gagal).
function bergiliran(kerja) {
  const hasil = antrean.then(kerja, kerja);
  antrean = hasil.catch(() => {});
  return hasil;
}

// Galat yang dikirim ke pengguna bila hitungan melewati batas waktu (HTTP 503).
export function galatTerlaluBerat() {
  return Object.assign(new Error('Wilayah ini terlalu berat dihitung server saat ini. Coba lagi beberapa saat lagi.'), { status: 503, reason: 'terlalu_berat' });
}

// Menjalankan kerja(tanya) di satu koneksi tersendiri, bergiliran dengan hitungan berat
// lain dan dengan batas waktu per kueri. tanya(sql, nilai) = kueri di koneksi itu.
// Diekspor supaya batas waktunya bisa diuji dengan kueri yang sengaja lambat.
export async function denganKoneksi(kerja, batasWaktu = BATAS_WAKTU_KUERI) {
  // Hanya angka dan satuan: nilainya disisipkan ke perintah SET, yang tidak menerima parameter.
  if (!/^\d+(ms|s)$/.test(batasWaktu)) throw new Error('batas waktu tidak sah');
  try {
    return await bergiliran(() =>
      withDedicatedConnection(async (klien) => {
        await klien.query(`SET statement_timeout = '${batasWaktu}'`);
        return kerja((sql, nilai) => klien.query(sql, nilai));
      }),
    );
  } catch (err) {
    if (err.code === KUERI_DIBATALKAN) throw galatTerlaluBerat();
    throw err;
  }
}

// ---------- bagian yang tidak bergantung waktu (di-cache per kode dan bahaya) ----------

function susunBahaya(bahaya, luasWilayah, adaRaster, zona, tersimpan) {
  const dasar = {
    id: bahaya.id,
    nama: bahaya.nama,
    sumber: 'InaRISK BNPB',
    resolusi_derajat: SEL_DERAJAT,
    resolusi_m: SEL_METER,
  };
  if (!adaRaster) {
    return {
      ...dasar,
      status: 'belum_dimuat',
      alasan: 'Raster kelas bahaya ini belum dimuat ke basis data (npm run seed -- bahaya).',
      kelas: null,
      berkelas_km2: null,
      tanpa_kelas_km2: null,
      tanpa_kelas_persen: null,
      ringkasan_tersimpan: null,
    };
  }
  const luas = new Map(zona.map((z) => [z.kelas, z.luas_km2]));
  const kelas = NILAI_KELAS.map((nilai) => {
    const km2 = luas.get(nilai) ?? 0;
    return { nilai, id: idKelas(nilai), label: hazardClassByValue(nilai).label, luas_km2: bulat(km2), persen_wilayah: persen(km2, luasWilayah) };
  });
  const berkelas = NILAI_KELAS.reduce((jumlah, nilai) => jumlah + (luas.get(nilai) ?? 0), 0);
  // Tanpa kelas = sisa wilayah: luas wilayah dikurangi ketiga kelas, jadi keempat bagian
  // selalu berjumlah seluas wilayah. Luas poligon sisanya sendiri tidak dipakai, karena
  // batas yang terpotong di tepi sel mendapat titik sudut baru dan luas geodesiknya
  // bergeser sedikit dari luas wilayah utuh (Merauke, yang garis batas lurusnya
  // panjang: +1,5 km² dari 44.995 km²). Sisa yang lebih kecil dari pembulatan dianggap nol.
  const sisa = luasWilayah - berkelas;
  const tanpaKelas = sisa > SISA_BERARTI_KM2 ? sisa : 0;
  let ringkasan = null;
  if (tersimpan) {
    const jumlah = tersimpan.rendah_km2 + tersimpan.sedang_km2 + tersimpan.tinggi_km2;
    ringkasan = {
      metode: 'hitung_sel_utuh',
      rendah_km2: bulat(tersimpan.rendah_km2, 1),
      sedang_km2: bulat(tersimpan.sedang_km2, 1),
      tinggi_km2: bulat(tersimpan.tinggi_km2, 1),
      berkelas_km2: bulat(jumlah, 1),
      // Bertanda: negatif berarti hitungan sel utuh melebihi luas geometri wilayah.
      selisih_wilayah_km2: bulat(luasWilayah - jumlah, 1),
      melebihi_wilayah: jumlah > luasWilayah,
    };
  }
  // Bidang kelas tinggi terluas yang bersambung (kolom petak_* sama di tiap baris zona).
  const p = zona[0];
  const petak =
    p?.petak_km2 > 0
      ? {
          terluas_km2: bulat(p.petak_km2),
          persen_kelas: persen(p.petak_km2, luas.get(3)),
          jumlah_bagian: p.petak_jumlah,
          bbox: [bulat(p.petak_barat, 4), bulat(p.petak_selatan, 4), bulat(p.petak_timur, 4), bulat(p.petak_utara, 4)],
          sambungan: 'sel_bersisian',
        }
      : null;
  return {
    ...dasar,
    status: berkelas > 0 ? 'ada' : 'tanpa_kelas',
    metode: 'potong_sel_di_batas',
    kelas,
    petak_tinggi: petak,
    berkelas_km2: bulat(berkelas),
    berkelas_persen: persen(berkelas, luasWilayah),
    tanpa_kelas_km2: bulat(tanpaKelas),
    tanpa_kelas_persen: persen(tanpaKelas, luasWilayah),
    ringkasan_tersimpan: ringkasan,
  };
}

// Bagian catatan di tiap kelas dibandingkan dengan bagian luas kelas itu. rasio > 1
// berarti catatan lebih rapat daripada bila tersebar merata menurut luas.
function bandingLuas(perKelas, persenLuas) {
  const n = Object.values(perKelas).reduce((jumlah, k) => jumlah + k, 0);
  return KELAS_BANDING.map((kelas) => {
    const k = perKelas[kelas === 'tanpa_kelas' ? 'tanpa_nilai' : kelas] ?? 0;
    const selang = selangWilson(k, n);
    const luas = persenLuas[kelas] ?? null;
    const bagian = n ? (100 * k) / n : null;
    return {
      kelas,
      catatan: k,
      persen_catatan: bulat(bagian, 1),
      selang95_persen: selang ? [bulat(100 * selang[0], 1), bulat(100 * selang[1], 1)] : null,
      persen_luas: bulat(luas, 1),
      rasio: n && luas > 0 ? bulat(bagian / luas, 2) : null,
    };
  });
}

// Nama yang ditulis huruf besar semua di laporan ("LEMBANG") ditampilkan "Lembang".
const rapikanNama = (nama) => (nama === nama.toUpperCase() ? nama.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, sela, huruf) => sela + huruf.toUpperCase()) : nama);

// Lima kecamatan dengan catatan terbanyak. Ejaan di laporan tidak seragam, jadi
// huruf besar-kecil disamakan saat mengelompokkan.
function perKecamatan(catatan) {
  const per = new Map();
  for (const c of catatan) {
    const nama = namaTempat(c.kecamatan);
    if (!nama) continue;
    const kunci = nama.toLowerCase();
    const isi = per.get(kunci) ?? { nama: rapikanNama(nama), jumlah: 0 };
    isi.jumlah++;
    per.set(kunci, isi);
  }
  return [...per.values()].sort((a, b) => b.jumlah - a.jumlah || a.nama.localeCompare(b.nama, 'id')).slice(0, 5);
}

function susunRiwayat(bahaya, catatan, inventaris, hasilBahaya) {
  if (!bahaya.inventaris) {
    return {
      status: 'tanpa_inventaris',
      alasan: 'SIGAP belum punya inventaris kejadian banjir bertitik. Arsip longsor tidak dipakai untuk banjir.',
      jumlah: null,
    };
  }
  const perKelas = { rendah: 0, sedang: 0, tinggi: 0, tanpa_nilai: 0 };
  const perTahun = new Map();
  // Bulan hanya dihitung bila laporannya mencatat bulan; laporan yang hanya mencatat
  // tahun memakai tanggal pengganti dan tidak boleh ikut pola musiman.
  const perBulan = Array(12).fill(0);
  let tanpaBulan = 0;
  for (const c of catatan) {
    perKelas[idKelas(c.kelas) ?? 'tanpa_nilai']++;
    const tahun = c.tanggal?.slice(0, 4);
    if (tahun) perTahun.set(tahun, (perTahun.get(tahun) ?? 0) + 1);
    if (c.tanggal && c.presisi !== 'tahun') perBulan[Number(c.tanggal.slice(5, 7)) - 1]++;
    else tanpaBulan++;
  }
  const tanggal = catatan.map((c) => c.tanggal).filter(Boolean).sort();
  const persenLuas = hasilBahaya.kelas
    ? { ...Object.fromEntries(hasilBahaya.kelas.map((k) => [k.id, k.persen_wilayah])), tanpa_kelas: hasilBahaya.tanpa_kelas_persen }
    : null;
  return {
    status: catatan.length ? 'ada' : 'kosong',
    sumber: 'Laporan pemeriksaan lapangan dan tanggapan gerakan tanah PVMBG (Badan Geologi), disusun ulang SIGAP',
    jumlah: catatan.length,
    rentang: catatan.length ? { awal: tanggal[0], akhir: tanggal.at(-1) } : null,
    per_kelas: perKelas,
    per_tahun: [...perTahun].sort().map(([tahun, jumlah]) => ({ tahun: Number(tahun), jumlah })),
    per_bulan: perBulan,
    tanpa_bulan: tanpaBulan,
    per_kecamatan: perKecamatan(catatan),
    // null bila raster kelasnya belum dimuat: tidak ada luas untuk dibandingkan.
    banding_luas: persenLuas && catatan.length ? bandingLuas(perKelas, persenLuas) : null,
    // Cakupan seluruh inventaris, supaya "tidak ada catatan" tidak terbaca "tidak pernah longsor".
    inventaris: inventaris ? { jumlah: inventaris.jumlah, awal: inventaris.awal, akhir: inventaris.akhir } : null,
  };
}

function susunFasilitas(baris) {
  const kosong = () => ({ jumlah: 0, rendah: 0, sedang: 0, tinggi: 0, tanpa_kelas: 0 });
  const per = new Map(KATEGORI_FASILITAS.map((kategori) => [kategori, kosong()]));
  for (const { kategori, kelas, jumlah } of baris) {
    if (!per.has(kategori)) per.set(kategori, kosong());
    const isi = per.get(kategori);
    isi.jumlah += jumlah;
    isi[idKelas(kelas) ?? 'tanpa_kelas'] += jumlah;
  }
  const daftar = [...per].map(([kategori, isi]) => ({ kategori, ...isi })).filter((k) => k.jumlah > 0);
  const total = daftar.reduce((jumlah, k) => jumlah + k.jumlah, 0);
  return {
    status: total ? 'ada' : 'kosong',
    sumber: 'OpenStreetMap (© kontributor OpenStreetMap, ODbL)',
    jumlah: total,
    di_kelas_tinggi: daftar.reduce((jumlah, k) => jumlah + k.tinggi, 0),
    per_kategori: daftar,
  };
}

// Semua yang hanya berubah saat seed ulang: profil, sebaran kelas beserta geometrinya,
// catatan longsor, fasilitas, dan titik pantau. null bila kodenya bukan kab/kota yang ada.
export async function muatDasar(kode, idBahaya, { batasWaktu } = {}) {
  const bahaya = BAHAYA[idBahaya];
  const { rows: profil } = await query(PROFIL, [kode]);
  if (!profil.length) return null;
  const p = profil[0];

  // Berurutan di satu koneksi: memori basis data yang terpakai paling banyak sebesar
  // satu kueri, bukan delapan kueri sekaligus.
  const [ada, zona, tersimpan, catatan, inventaris, titik, fasilitas, induk] = await denganKoneksi(async (tanya) => {
    const hasil = [];
    for (const [sql, nilai] of [
      [ADA_RASTER, [idBahaya]],
      [ZONA, [kode, idBahaya]],
      [TERSIMPAN, [kode, idBahaya]],
      bahaya.inventaris ? [RIWAYAT, [kode]] : [null, []],
      bahaya.inventaris ? [INVENTARIS, []] : [null, []],
      [TITIK_PANTAU, [kode, [idBahaya, 'acuan']]],
      [FASILITAS, [kode, idBahaya]],
      [INDUK, [kode]],
    ]) {
      hasil.push(sql ? (await tanya(sql, nilai)).rows : []);
    }
    return hasil;
  }, batasWaktu);

  const hasilBahaya = susunBahaya(bahaya, p.luas_km2, ada[0].ada, zona, tersimpan[0] ?? null);
  // Angka luas bagian tanpa kelas di data peta sama dengan yang di ringkasan (sisa wilayah).
  const luasZona = (z) => (z.kelas === 0 ? hasilBahaya.tanpa_kelas_km2 : bulat(z.luas_km2));
  return {
    kode,
    idBahaya,
    wilayah: {
      kode: p.kode,
      nama: p.nama,
      tingkat: p.tingkat,
      provinsi: p.induk_kode ? { kode: p.induk_kode, nama: p.provinsi } : null,
      luas_km2: bulat(p.luas_km2),
      bagian: p.bagian,
      bbox: [bulat(p.barat, 5), bulat(p.selatan, 5), bulat(p.timur, 5), bulat(p.utara, 5)],
      titik: p.lon == null ? null : { lat: bulat(p.lat, 5), lon: bulat(p.lon, 5) },
      sumber_batas: 'Kepmendagri No 300.2.2-2430 Tahun 2025, data cahyadsn/wilayah_boundaries (MIT)',
    },
    batas: p.geometry,
    induk: induk[0]
      ? {
          kode: induk[0].kode,
          nama: induk[0].nama,
          bbox: [bulat(induk[0].barat, 3), bulat(induk[0].selatan, 3), bulat(induk[0].timur, 3), bulat(induk[0].utara, 3)],
          geometry: induk[0].geometry,
        }
      : null,
    bahaya: hasilBahaya,
    // geometry = teks GeoJSON; disisipkan apa adanya ke jawaban peta (susunPeta).
    zona: zona.map((z) => ({ kelas: z.kelas, luas_km2: luasZona(z), geometry: z.geometry })),
    riwayat: susunRiwayat(bahaya, catatan.map((c) => ({ ...c, presisi: c.presisi ?? 'hari' })), inventaris[0] ?? null, hasilBahaya),
    catatan: catatan.map((c) => ({
      id: c.id,
      tanggal: c.tanggal,
      presisi: c.presisi ?? 'hari',
      kecamatan: c.kecamatan,
      desa: c.desa,
      tipe: c.tipe,
      sumber: c.sumber,
      kelas: idKelas(c.kelas),
      lat: bulat(c.lat, 5),
      lon: bulat(c.lon, 5),
    })),
    fasilitas: susunFasilitas(fasilitas),
    titik_pantau: titik.map((t) => ({ hazard: t.hazard, urutan: t.urutan, kelas: idKelas(t.kelas), piksel: t.piksel, lat: bulat(t.lat, 5), lon: bulat(t.lon, 5) })),
  };
}

// Pembanding se-Indonesia untuk bagian riwayat: sebaran seluruh catatan longsor menurut
// kelas, terhadap luas kelas nasional. Hanya berubah saat seed ulang.
export async function muatRujukanNasional() {
  const [catatan, luas] = await denganKoneksi(async (tanya) => [(await tanya(NASIONAL_CATATAN)).rows, (await tanya(NASIONAL_LUAS)).rows]);
  const { luas_km2: seluruh, rendah, sedang, tinggi } = luas[0] ?? {};
  if (!seluruh || rendah == null) return null;
  const perKelas = { rendah: 0, sedang: 0, tinggi: 0, tanpa_nilai: 0 };
  for (const c of catatan) perKelas[idKelas(c.kelas) ?? 'tanpa_nilai'] += c.jumlah;
  const jumlah = Object.values(perKelas).reduce((a, b) => a + b, 0);
  if (!jumlah) return null;
  const persenLuas = {
    rendah: (100 * rendah) / seluruh,
    sedang: (100 * sedang) / seluruh,
    tinggi: (100 * tinggi) / seluruh,
    tanpa_kelas: (100 * Math.max(0, seluruh - rendah - sedang - tinggi)) / seluruh,
  };
  return {
    jumlah,
    luas_km2: bulat(seluruh, 0),
    metode_luas: 'hitung_sel_utuh',
    banding_luas: bandingLuas(perKelas, persenLuas),
  };
}

// Daftar kab/kota untuk pemilih wilayah (tanpa geometri).
export async function daftarWilayah() {
  const { rows } = await query(DAFTAR);
  return rows;
}

// ---------- indikasi 3 hari (bergantung run dan hari WIB) ----------

// Alasan tersimpan ("hujan 25,9 mm pada hari itu dan 29,2 mm dalam dua hari sebelumnya
// (pemicu hujan tingkat 1 dari 3); zona bahaya tinggi (InaRISK)") diurai kembali menjadi
// angka, supaya hitungan pemicunya bisa ditunjukkan langkah demi langkah. Tingkat pemicu
// dan kelas zona dibaca dari teks tersimpan; skornya dihitung ulang dari hujan yang sudah
// dibulatkan 0,1 mm, jadi di dekat ambang bisa berbeda tipis dari skor aslinya (cocok = false).
const POLA_ALASAN = /hujan ([\d.,]+) mm pada hari itu dan ([\d.,]+) mm dalam dua hari sebelumnya \(([^)]*)\); (.*)$/;
const angkaTeks = (teks) => Number(teks.replace(',', '.'));
export function uraiAlasan(alasan) {
  const cocok = POLA_ALASAN.exec(alasan ?? '');
  if (!cocok) return null;
  const hariItu = angkaTeks(cocok[1]);
  const duaHari = angkaTeks(cocok[2]);
  if (!Number.isFinite(hariItu) || !Number.isFinite(duaHari)) return null;
  const tingkat = Number(/tingkat (\d) dari 3/.exec(cocok[3])?.[1] ?? 0);
  const { score, level } = landslideTrigger(hariItu, duaHari);
  return {
    hujan_hari_mm: hariItu,
    hujan_dua_hari_mm: duaHari,
    skor: bulat(score, 3),
    tingkat_pemicu: tingkat,
    kelas_zona: /zona bahaya (rendah|sedang|tinggi)/.exec(cocok[4])?.[1] ?? null,
    cocok: level === tingkat,
  };
}

// Jejak level harian yang tersimpan, 30 hari sampai hari ini. Hari tanpa run tidak ada
// barisnya; web menggambarnya sebagai celah, bukan sebagai Normal.
export async function muatJejak(kode, idBahaya, hariIni) {
  const { rows } = await query(JEJAK, [kode, idBahaya, hariIni]);
  return {
    sampai: hariIni,
    jumlah_hari: JEJAK_HARI,
    hari: rows.map((r) => ({ tanggal: r.tanggal, level: r.level, hujan_mm: bulat(r.hujan_mm, 1), rules_version: r.rules_version })),
  };
}

// Rumus pemicu yang berlaku, langsung dari aturan bersama (recorder/src/lib/rules.json).
// Hanya disertakan bila run dihitung dengan versi aturan yang sama dan bahayanya memakai
// pemicu itu; untuk run lama cukup alasan yang tersimpan.
function aturanPemicu(run, idBahaya) {
  const pemicu = rules.landslideTrigger;
  if (run.rules_version !== RULES_VERSION || !pemicu.hazards.includes(idBahaya)) return null;
  return {
    versi: RULES_VERSION,
    koefisien: { hari_itu: pemicu.coefficients.day, dua_hari_sebelumnya: pemicu.coefficients.previousTwoDays },
    ambang: pemicu.thresholds,
    // Baris = tingkat pemicu 1–3, kolom = kelas zona rendah, sedang, tinggi.
    level: pemicu.levels,
    label_level: rules.warningLevels,
  };
}

// `outlook` = hasil buildOutlook untuk run terakhir (atau null bila belum ada run).
// Run dan jendela harinya sama dengan /api/outlook, jadi angka di panel dan di peta
// indikasi tidak bisa berbeda.
export async function muatIndikasi(kode, idBahaya, outlook) {
  if (!outlook) return { status: 'belum_ada', alasan: 'Indikasi SIGAP belum tersedia: run pertama belum selesai.' };
  const { run, window } = outlook;
  const dasar = {
    run: { id: run.id, rules_version: run.rules_version, finished_at: run.finished_at, forecast_from: run.forecast_from, forecast_to: run.forecast_to },
    periode: window.expired ? null : { dari: window.from, sampai: window.to },
  };
  const wilayah = outlook.regions.find((r) => r.kode === kode);
  if (!wilayah) return { ...dasar, status: 'tidak_tercakup', alasan: 'Kab/kota ini tidak ada di run indikasi terakhir.' };
  if (window.expired) {
    return { ...dasar, status: 'kedaluwarsa', alasan: 'Prakiraan run terakhir sudah lewat; indikasi baru dihitung pada run berikutnya.' };
  }
  const h = wilayah.hazards[idBahaya];
  if (!h || h.level == null) {
    return { ...dasar, status: 'tanpa_data', alasan: 'Prakiraan hujan di titik pantau wilayah ini gagal dimuat pada run terakhir.' };
  }
  const { rows } = await query(HARI, [run.id, kode, idBahaya, window.from, window.to]);
  const aturan = aturanPemicu(run, idBahaya);
  return {
    ...dasar,
    status: 'ada',
    level: h.level,
    label: h.label,
    alasan: h.reason,
    puncak: h.peak_date,
    titik: h.lat == null ? null : { lat: h.lat, lon: h.lon },
    // hujan_mm = prakiraan di titik penentu hari itu; titiknya bisa berbeda antarhari.
    hari: rows.map((r) => ({
      tanggal: r.tanggal,
      level: r.level,
      label: r.level == null ? null : rules.warningLevels[r.level],
      hujan_mm: bulat(r.hujan_mm, 1),
      alasan: r.reason,
      titik: r.lat == null ? null : { lat: bulat(r.lat, 5), lon: bulat(r.lon, 5) },
      // Hanya untuk aturan yang sedang berlaku: rumus versi lama tidak disimpan di sini.
      uraian: aturan ? uraiAlasan(r.reason) : null,
    })),
    aturan,
  };
}

// ---------- keluaran ----------

const SUMBER = [
  { id: 'inarisk', lembaga: 'BNPB', produk: 'InaRISK: indeks bahaya, diambil sebagai raster kelas ±550 m', tautan: 'https://inarisk.bnpb.go.id/', atribusi: 'Cantumkan BNPB' },
  { id: 'batas', lembaga: 'Kementerian Dalam Negeri', produk: 'Batas wilayah Kepmendagri No 300.2.2-2430 Tahun 2025 (salinan cahyadsn/wilayah_boundaries)', tautan: 'https://github.com/cahyadsn/wilayah_boundaries', atribusi: 'MIT' },
  { id: 'pvmbg', lembaga: 'PVMBG, Badan Geologi, Kementerian ESDM', produk: 'Laporan pemeriksaan lapangan dan tanggapan gerakan tanah', tautan: 'https://vsi.esdm.go.id/portalmbg/', atribusi: 'Cantumkan PVMBG' },
  { id: 'open-meteo', lembaga: 'Open-Meteo', produk: 'Prakiraan hujan harian (ECMWF IFS) di titik pantau', tautan: 'https://open-meteo.com/', atribusi: 'CC BY 4.0' },
  { id: 'osm', lembaga: 'OpenStreetMap', produk: 'Tempat evakuasi dan fasilitas penting', tautan: 'https://www.openstreetmap.org/copyright', atribusi: '© kontributor OpenStreetMap, ODbL' },
];

// Sumber yang datanya benar-benar ikut di ringkasan ini; yang tidak dipakai tidak
// dicantumkan. Analisis banjir tidak memakai arsip PVMBG, dan tanpa indikasi maupun
// jejak harian tidak ada angka prakiraan hujan di dalamnya. Batas wilayah dan
// OpenStreetMap selalu dipakai: "tidak ada fasilitas terpetakan" pun dibaca dari sana.
// Sumber elevasi tidak di sini: ia ikut di jawaban bagian medan (risk/medan-kelas.js).
function sumberDipakai(dasar, indikasi, jejak) {
  const dipakai = {
    inarisk: dasar.bahaya.status !== 'belum_dimuat',
    batas: true,
    pvmbg: dasar.riwayat.status === 'ada' || dasar.riwayat.status === 'kosong',
    'open-meteo': indikasi.status === 'ada' || (jejak?.hari?.length ?? 0) > 0,
    osm: true,
  };
  return SUMBER.filter((sumber) => dipakai[sumber.id]);
}

// Catatan yang harus ikut dibaca bersama angkanya. Hanya yang berlaku untuk wilayah ini.
function catatanKualitas(dasar, indikasi) {
  const { bahaya, riwayat, wilayah } = dasar;
  const catatan = [];
  if (bahaya.status === 'belum_dimuat') catatan.push({ bagian: 'bahaya', jenis: 'tidak_tersedia', pesan: bahaya.alasan });
  if (bahaya.tanpa_kelas_km2 > SISA_BERARTI_KM2) {
    catatan.push({
      bagian: 'bahaya',
      jenis: 'tanpa_kelas',
      pesan: 'Bagian wilayah tanpa kelas berarti indeks nol atau tanpa nilai di raster; keduanya tidak bisa dibedakan dan tidak berarti aman.',
    });
  }
  if (bahaya.ringkasan_tersimpan?.melebihi_wilayah) {
    catatan.push({
      bagian: 'bahaya',
      jenis: 'ringkasan_melebihi',
      pesan: 'Ringkasan nasional (hitung sel utuh) untuk wilayah ini melebihi luas geometrinya, karena sel di tepi dihitung penuh dan luas sel memakai satu lintang.',
    });
  }
  catatan.push({
    bagian: 'bahaya',
    jenis: 'resolusi',
    pesan: `Raster kelas berukuran ±${SEL_METER} m. Cek risiko di satu titik memakai nilai asli InaRISK yang lebih halus, jadi kelas di titik itu bisa berbeda.`,
  });
  if (wilayah.bagian > 1) {
    catatan.push({ bagian: 'wilayah', jenis: 'kepulauan', pesan: `Wilayah ini terdiri dari ${wilayah.bagian} bagian (pulau atau enklave); semuanya ikut dihitung.` });
  }
  if (riwayat.status === 'ada' || riwayat.status === 'kosong') {
    catatan.push({
      bagian: 'riwayat',
      jenis: 'kelengkapan',
      pesan: 'Inventaris hanya memuat kejadian yang dilaporkan dan diperiksa PVMBG; longsor yang tidak dilaporkan tidak tercatat, dan lokasi sebagian catatan hanya setepat desa.',
    });
  }
  if (riwayat.per_kelas?.tanpa_nilai > 0) {
    catatan.push({
      bagian: 'riwayat',
      jenis: 'tanpa_nilai',
      pesan: 'Catatan tanpa nilai jatuh di sel raster yang tidak berkelas. Itu bukan kesalahan lokasi dengan sendirinya: raster ±550 m bisa melewatkan lereng sempit.',
    });
  }
  if (indikasi.status !== 'ada') catatan.push({ bagian: 'indikasi', jenis: indikasi.status, pesan: indikasi.alasan });
  return catatan;
}

// nasional = hasil muatRujukanNasional (atau null); jejak = hasil muatJejak (atau null).
export function susunRingkasan(dasar, indikasi, sekarang = new Date(), { nasional = null, jejak = null } = {}) {
  return {
    dibuat_pada: sekarang.toISOString(),
    wilayah: dasar.wilayah,
    bahaya: dasar.bahaya,
    riwayat: dasar.riwayat.status === 'tanpa_inventaris' ? dasar.riwayat : { ...dasar.riwayat, nasional },
    fasilitas: dasar.fasilitas,
    titik_pantau: { jumlah: dasar.titik_pantau.filter((t) => t.hazard === dasar.idBahaya).length },
    indikasi,
    jejak_indikasi: jejak,
    sumber: sumberDipakai(dasar, indikasi, jejak),
    kualitas: catatanKualitas(dasar, indikasi),
  };
}

const titikFitur = ({ lat, lon, ...properties }) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties });
// Fitur GeoJSON sebagai teks: geometrinya sudah berupa teks dari PostGIS.
const fiturTeks = (geometryTeks, properties) => `{"type":"Feature","geometry":${geometryTeks ?? 'null'},"properties":${JSON.stringify(properties)}}`;

// Geometri untuk peta sebagai teks JSON: batas, poligon tiap kelas (sudah terpotong di
// batas), bagian tanpa kelas, catatan longsor, dan titik pantau. Sumber dan resolusinya
// sama dengan angka di ringkasan, karena keduanya berasal dari satu hitungan. Disusun
// dengan menyambung teks: geometri wilayah terbesar beberapa megabita, dan mengurainya
// menjadi objek lalu menuliskannya lagi memboroskan memori server.
export function susunPeta(dasar) {
  const kelas = dasar.zona
    .map((z) => fiturTeks(z.geometry, z.kelas === 0 ? { kelas: 'tanpa_kelas', nilai: 0, luas_km2: z.luas_km2 } : { kelas: idKelas(z.kelas), nilai: z.kelas, luas_km2: z.luas_km2 }))
    .join(',');
  const titik = (daftar) => JSON.stringify({ type: 'FeatureCollection', features: daftar.map(titikFitur) });
  return (
    `{"kode":${JSON.stringify(dasar.kode)},"bahaya":${JSON.stringify(dasar.idBahaya)},"resolusi_derajat":${SEL_DERAJAT},` +
    `"batas":${fiturTeks(dasar.batas, { kode: dasar.wilayah.kode, nama: dasar.wilayah.nama })},` +
    // Garis besar provinsi (disederhanakan) untuk inset letak; null bila tanpa induk.
    `"provinsi":${dasar.induk ? fiturTeks(dasar.induk.geometry, { kode: dasar.induk.kode, nama: dasar.induk.nama, bbox: dasar.induk.bbox }) : 'null'},` +
    `"kelas":{"type":"FeatureCollection","features":[${kelas}]},` +
    `"catatan":${titik(dasar.catatan)},"titik_pantau":${titik(dasar.titik_pantau)}}`
  );
}

// Banyaknya teks geometri yang disimpan untuk satu wilayah (byte), untuk membatasi cache.
export const ukuranGeometri = (dasar) => (dasar ? dasar.batas.length + (dasar.induk?.geometry.length ?? 0) + dasar.zona.reduce((jumlah, z) => jumlah + z.geometry.length, 0) : 0);

// Luas kelas tinggi dua bahaya dan gabungannya yang unik (bukan jumlah dua persentase).
export async function tumpangTindih(kode) {
  const { rows: profil } = await query('SELECT ST_Area(geom::geography) / 1e6 AS luas_km2 FROM wilayah WHERE kode = $1 AND tingkat <> $2', [kode, 'provinsi']);
  if (!profil.length) return null;
  const luas = profil[0].luas_km2;
  const rows = await denganKoneksi(async (tanya) => (await tanya(TUMPANG_TINDIH, [kode])).rows);
  const belum = ['banjir', 'longsor'].filter((id) => !rows[0][`ada_${id}`]);
  if (belum.length) {
    return {
      kode, status: 'belum_dimuat', belum_dimuat: belum, luas_wilayah_km2: bulat(luas),
      banjir_tinggi: null, longsor_tinggi: null, irisan: null, gabungan: null,
    };
  }
  const { banjir_km2: banjir, longsor_km2: longsor, irisan_km2: irisan } = rows[0];
  const gabungan = banjir + longsor - irisan;
  const bagian = (km2) => ({ luas_km2: bulat(km2), persen_wilayah: persen(km2, luas) });
  return {
    kode,
    luas_wilayah_km2: bulat(luas),
    status: 'ada',
    banjir_tinggi: bagian(banjir),
    longsor_tinggi: bagian(longsor),
    irisan: bagian(irisan),
    gabungan: bagian(gabungan),
    metode: 'Poligon kelas tinggi kedua raster (grid yang sama, ±550 m) dipotong di batas wilayah; gabungan = banjir + longsor − irisan.',
  };
}
