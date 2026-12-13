// Sebelas alat yang boleh dipanggil model asisten. Semuanya hanya membaca data yang sudah
// dipakai peta (tabel sendiri dan fungsi yang sama dengan rute /api), jadi isi
// jawaban asisten sama dengan yang tampil di aplikasi. Model tidak pernah
// mendapat akses tulis; satu-satunya "aksi" adalah memindahkan peta di browser.
//
// Tiap alat mengembalikan:
//   data   objek ringkas untuk model (bukan GeoJSON mentah, supaya hemat token)
//   refs   baris rujukan yang digambar browser langsung dari data (judul, waktu,
//          tombol "Lihat"), jadi angka di baris itu tidak lewat model
//   source nama sumber, waktu datanya, dan staleAfterMs: umur data yang masih
//          wajar untuk sumber itu. Data yang lebih tua ditandai usang oleh
//          jawab.js, supaya model tidak menyebutnya keadaan saat ini.
//   action perintah peta untuk browser (hanya tampilkan_di_peta)
//
// Waktu "sekarang" datang dari pemanggil (ctx.now), bukan now() di SQL, supaya
// evaluasi bisa dijalankan pada salinan basis data yang dibekukan.
import { query } from '../db.js';
import { memoize } from '../lib/cache.js';
import { VOLCANO_LEVELS } from '../lib/classify.js';
import { wibDate } from '../lib/recorder.js';
import { localClock, zoneName } from '../lib/time.js';
import { placeAt } from '../risk/nearby.js';
import { BY_HAZARD } from '../risk/recommendations.js';
import { nearestFacilities } from '../routes/facilities.js';
import { matchesWordStart } from '../routes/geocode.js';
import { buildOutlook } from '../routes/outlook.js';
import { inRegion } from '../routes/risk.js';
import { measuredRain } from '../routes/weather.js';
import { searchNominatim } from '../sources/nominatim.js';
import { lastSuccessfulSync } from '../sync-logs.js';

// Masukan dari model yang tidak bisa dipakai. Pesannya dikirim balik ke model
// supaya ia memperbaiki panggilannya atau bertanya ke pengguna.
export class ToolInputError extends Error {}

const ONE_DAY_MS = 24 * 60 * 60_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const ROMAN = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };
const LEVEL_NAMES = ['Normal', 'Waspada', 'Siaga', 'Awas'];
const HAZARD_NAMES = { hujan: 'hujan lebat', banjir: 'banjir', longsor: 'tanah longsor' };
const FACILITY_NAMES = {
  evakuasi: 'tempat evakuasi',
  titik_kumpul: 'titik kumpul',
  rumah_sakit: 'rumah sakit',
  klinik: 'klinik',
  polisi: 'kantor polisi',
  pemadam: 'pemadam kebakaran',
};
const EMERGENCY_NUMBERS = { 112: 'panggilan darurat terpadu', 117: 'BNPB', 115: 'Basarnas', 119: 'ambulans', 113: 'pemadam kebakaran', 110: 'polisi' };
const OFFICIAL_LINKS = { BMKG: 'https://www.bmkg.go.id/', 'PVMBG (MAGMA Indonesia)': 'https://magma.esdm.go.id/', BNPB: 'https://bnpb.go.id/' };

// ---------- Format ----------
const round = (value, digits = 1) => (value == null ? null : Math.round(Number(value) * 10 ** digits) / 10 ** digits);
const comma = (value, digits = 1) => Number(value).toFixed(digits).replace('.', ',');
const capitalize = (text) => (text ? text[0].toUpperCase() + text.slice(1) : text);
// Teks dari pihak lain (nama tempat OSM, uraian BMKG) dipotong: cukup untuk
// dibaca, tidak cukup untuk menyelipkan perintah panjang ke model.
const clip = (text, max) => {
  if (text == null) return null;
  const clean = String(text).replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

// "12 Des 2026 14.03 WIB"; offset dalam menit dari UTC (WIB 420, WITA 480, WIT 540).
export function localStamp(value, offsetMinutes = 420) {
  const shifted = new Date(new Date(value).getTime() + offsetMinutes * 60_000);
  return `${shifted.getUTCDate()} ${MONTHS[shifted.getUTCMonth()]} ${shifted.getUTCFullYear()} ${localClock(value, offsetMinutes)} ${zoneName(offsetMinutes)}`;
}

// Selang waktu dihitung di sini karena model sering salah mengurangkan jam.
export function ago(value, now) {
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(value).getTime()) / 60_000));
  if (minutes < 1) return 'baru saja';
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return minutes % 60 >= 10 && hours < 6 ? `${hours} jam ${minutes % 60} menit lalu` : `${hours} jam lalu`;
  return `${Math.floor(hours / 24)} hari lalu`;
}

const shortRegion = (text) => capitalize(String(text ?? '').replace(/^pusat gempa berada di\s+/i, '').trim()) || 'lokasi tidak disebut';
const distanceText = (meters) => (meters < 1000 ? `${Math.round(meters / 10) * 10} m` : `${comma(meters / 1000)} km`);

// Nama tanpa spasi dan tanda baca, huruf besar: "Sumbawa Barat" → "SUMBAWABARAT".
const squeeze = (text) => String(text).toUpperCase().replace(/[^A-Z]/g, '');
// Nama dan singkatan provinsi yang ditulis BMKG di akhir lokasi gempa.
const PROVINCE_TOKENS = new Set([
  'ACEH', 'SUMUT', 'SUMBAR', 'RIAU', 'KEPRI', 'JAMBI', 'SUMSEL', 'BABEL', 'BENGKULU', 'LAMPUNG', 'BANTEN', 'DKI', 'JABAR', 'JATENG',
  'DIY', 'JATIM', 'BALI', 'NTB', 'NTT', 'KALBAR', 'KALTENG', 'KALSEL', 'KALTIM', 'KALTARA', 'SULUT', 'GORONTALO', 'SULTENG', 'SULBAR',
  'SULSEL', 'SULTRA', 'MALUKU', 'MALUT', 'PAPUA', 'PAPUABRT', 'PAPUABARAT', 'PAPUABRTDY', 'PAPUABARATDAYA', 'PAPUATENGAH', 'PAPUAPGNGN',
  'PAPUAPEGUNUNGAN', 'PAPUASELATAN',
]);

// BMKG menulis lokasi gempa M 5 ke atas tanpa spasi dan dengan singkatan provinsi
// ("230 km Tenggara SUMBAWABARAT-NTB"), dan model bisa salah memenggalnya ("Sumba
// Barat"). Bila tepat satu bagiannya persis sama dengan nama satu kab/kota, baris
// kab/kota itu dikembalikan. Nama kota kecil, pulau, dan singkatan yang tidak
// dikenal dibiarkan: menebaknya lebih berbahaya daripada tulisan aslinya.
// names: Map nama tanpa spasi → [{ nama, tingkat, provinsi }].
export function regionInQuakeText(wilayah, names) {
  const glued = /^\d+(?:[.,]\d+)?\s*km\s+[A-Za-z]+\s+([A-Z0-9.]+(?:-[A-Z0-9.]+)*)$/.exec(String(wilayah ?? '').trim())?.[1];
  if (!glued) return null;
  const tokens = glued.split('-');
  if (tokens.length > 1 && PROVINCE_TOKENS.has(squeeze(tokens.at(-1)))) tokens.pop();
  const found = [];
  for (const [i, token] of tokens.entries()) {
    // "KAB-MALANG" dan "KOTA-MALANG": kata pertama hanya membedakan keduanya.
    if (token === 'KAB' || token === 'KOTA') continue;
    const kind = { KAB: 'kabupaten', KOTA: 'kota' }[tokens[i - 1]] ?? null;
    const keys = new Set([squeeze(token), squeeze(token.replace(/^KEP\.?/, 'KEPULAUAN')), `KEPULAUAN${squeeze(token)}`]);
    for (const key of keys) {
      const matches = (names.get(key) ?? []).filter((row) => !kind || row.tingkat === kind);
      if (matches.length === 1) {
        found.push(matches[0]);
        break;
      }
    }
  }
  return found.length === 1 ? found[0] : null;
}

function distanceKm(a, b) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

// ---------- Membaca argumen ----------
// Model kadang mengirim angka sebagai teks ("-6.9"); keduanya diterima.
function number(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function bounded(value, { min, max, fallback, integer = false }) {
  const n = number(value);
  if (n === null) return fallback;
  const clamped = Math.min(Math.max(n, min), max);
  return integer ? Math.round(clamped) : clamped;
}

function text(value, name, { min = 1, max = 100 } = {}) {
  const clean = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (clean.length < min) throw new ToolInputError(`Parameter ${name} harus diisi.`);
  return clean.slice(0, max);
}

const optionalText = (value, max = 100) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null);

// Titik (lat, lon) di kawasan Indonesia; null bila tidak diberikan dan tidak wajib.
function point(args, { required = false } = {}) {
  const lat = number(args.lat);
  const lon = number(args.lon);
  if (lat === null && lon === null) {
    if (required) throw new ToolInputError('Parameter lat dan lon harus diisi. Cari dulu tempatnya dengan cari_lokasi.');
    return null;
  }
  if (lat === null || lon === null) throw new ToolInputError('lat dan lon harus diisi berpasangan.');
  if (!inRegion(lat, lon)) throw new ToolInputError('Titik itu di luar kawasan Indonesia (lat -12 sampai 7, lon 94 sampai 142). SIGAP hanya mencakup Indonesia.');
  return { lat, lon };
}

const REGION_CODE = /^\d{2}(\.\d{2})?$/;
function regionCode(value) {
  const code = optionalText(value, 8);
  if (code === null) return null;
  if (!REGION_CODE.test(code)) throw new ToolInputError('kode_wilayah harus berupa kode provinsi (mis. "32") atau kabupaten/kota (mis. "32.17") dari cari_lokasi.');
  return code;
}

const likePattern = (q) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

// ---------- Deklarasi (yang dibaca model) ----------
const LAT = { type: 'number', description: 'Lintang dalam derajat desimal (negatif = selatan), dari hasil cari_lokasi.' };
const LON = { type: 'number', description: 'Bujur dalam derajat desimal, dari hasil cari_lokasi.' };
const KODE = { type: 'string', description: 'Kode kabupaten/kota (mis. "32.17") atau provinsi (mis. "32") dari hasil cari_lokasi.' };

export const DECLARATIONS = [
  {
    name: 'cari_lokasi',
    description:
      'Mencari tempat di Indonesia menurut namanya: provinsi, kabupaten/kota, kecamatan, desa, atau tempat terkenal. Mengembalikan beberapa kandidat dengan koordinat dan kode wilayah kabupaten/kotanya. Panggil ini lebih dulu setiap kali pertanyaan menyebut nama tempat, lalu pakai koordinat atau kode dari hasilnya untuk alat lain.',
    parameters: {
      type: 'object',
      properties: {
        nama: { type: 'string', description: 'Nama tempat seperti yang ditulis pengguna, mis. "Lembang" atau "Kota Palu". Sertakan nama kabupaten atau provinsinya bila pengguna menyebutnya.' },
      },
      required: ['nama'],
    },
  },
  {
    name: 'gempa_terbaru',
    description:
      'Gempa bumi terbaru menurut BMKG, urut dari yang paling baru. Datanya hanya gempa yang dirasakan dan gempa M 5 ke atas; gempa kecil yang tidak dirasakan tidak tercatat di sini. Bisa dibatasi ke sekitar satu titik. Hasilnya juga memuat jumlah gempa dalam rentang itu dan gempa terkuatnya (terkuat_dalam_rentang), termasuk bila gempa itu tidak ada di antara yang ditampilkan. Bila BMKG menulis lokasinya tanpa spasi (mis. "SUMBAWABARAT-NTB"), wilayah_acuan memuat nama kabupaten/kota itu dengan ejaan resminya.',
    parameters: {
      type: 'object',
      properties: {
        hari: { type: 'integer', description: 'Rentang waktu ke belakang dalam hari, 1 sampai 30. Bawaan 7.' },
        magnitudo_min: { type: 'number', description: 'Hanya gempa dengan magnitudo ini atau lebih.' },
        lat: { ...LAT, description: `${LAT.description} Bila diisi bersama lon, hanya gempa di sekitar titik ini.` },
        lon: LON,
        radius_km: { type: 'number', description: 'Jarak dari titik dalam km, 10 sampai 1000. Bawaan 300.' },
        jumlah: { type: 'integer', description: 'Banyaknya gempa yang dikembalikan, 1 sampai 10. Bawaan 5.' },
      },
    },
  },
  {
    name: 'status_gunung_api',
    description:
      'Tingkat aktivitas gunung api menurut PVMBG (MAGMA Indonesia): Level I Normal, II Waspada, III Siaga, IV Awas. Tanpa parameter: gunung api berstatus Waspada ke atas dan jumlah per level. Bisa mencari satu gunung menurut nama, atau gunung api terdekat dari satu titik.',
    parameters: {
      type: 'object',
      properties: {
        nama: { type: 'string', description: 'Nama gunung api, mis. "Semeru" atau "Merapi".' },
        lat: { ...LAT, description: `${LAT.description} Bila diisi bersama lon, mengembalikan tiga gunung api terdekat.` },
        lon: LON,
        level_min: { type: 'integer', description: 'Hanya gunung api dengan level ini atau lebih, 1 sampai 4. Bawaan 2.' },
      },
    },
  },
  {
    name: 'peringatan_cuaca',
    description:
      'Peringatan dini cuaca BMKG yang sedang berlaku (hujan lebat, petir, angin kencang; biasanya berlaku beberapa jam). Tanpa parameter: jumlah se-Indonesia dan beberapa yang terbaru. Dengan titik atau kode wilayah: peringatan yang berlaku di sana.',
    parameters: { type: 'object', properties: { lat: LAT, lon: LON, kode_wilayah: KODE } },
  },
  {
    name: 'indikasi_3_hari',
    description:
      'Indikasi SIGAP untuk hujan lebat, banjir, dan tanah longsor per kabupaten/kota, hari ini sampai lusa, dengan level Normal, Waspada, Siaga, atau Awas. Ini hitungan sistem SIGAP dari prakiraan hujan dan zona bahaya InaRISK, bukan peringatan resmi. Tanpa kode wilayah: ringkasan se-Indonesia dan wilayah dengan level tertinggi.',
    parameters: {
      type: 'object',
      properties: {
        kode_wilayah: KODE,
        bahaya: { type: 'string', enum: ['hujan', 'banjir', 'longsor'], description: 'Batasi ke satu jenis: hujan (hujan lebat), banjir, atau longsor.' },
        level_min: { type: 'integer', description: 'Hanya wilayah dengan level ini atau lebih: 1 Waspada, 2 Siaga, 3 Awas. Bawaan 1.' },
      },
    },
  },
  {
    name: 'cek_risiko',
    description:
      'Profil risiko SATU TITIK (bukan seluruh kabupaten/kota), sama dengan kartu "Cek risiko lokasi" di peta: kelas bahaya InaRISK (gempa, banjir, tanah longsor, cuaca ekstrem, gunung api), prakiraan hujan dan indikasi 3 hari di titik itu, peringatan BMKG yang berlaku, sesar aktif dan gunung api terdekat, gempa sekitar dalam 7 hari, dan saran kesiapsiagaan. Butuh koordinat dari cari_lokasi. Bisa memakan waktu sampai 15 detik.',
    parameters: { type: 'object', properties: { lat: LAT, lon: LON }, required: ['lat', 'lon'] },
  },
  {
    name: 'zona_bahaya_wilayah',
    description:
      'Luas zona rawan banjir dan tanah longsor (kelas rendah, sedang, tinggi menurut InaRISK BNPB) di satu kabupaten/kota, beserta luas wilayahnya. Pakai ini untuk pertanyaan tentang satu kabupaten/kota secara keseluruhan, mis. "apakah Kota Bandung rawan longsor?". Untuk satu alamat atau titik, pakai cek_risiko.',
    parameters: {
      type: 'object',
      properties: { kode_wilayah: { type: 'string', description: 'Kode kabupaten/kota (mis. "32.73") dari hasil cari_lokasi.' } },
      required: ['kode_wilayah'],
    },
  },
  {
    name: 'tempat_evakuasi',
    description:
      'Tempat evakuasi, titik kumpul, rumah sakit, klinik, kantor polisi, dan pemadam kebakaran terdekat dari satu titik menurut OpenStreetMap. Tempat evakuasi yang berada di zona banjir atau longsor tinggi diberi tanda. Datanya belum lengkap di banyak daerah.',
    parameters: { type: 'object', properties: { lat: LAT, lon: LON }, required: ['lat', 'lon'] },
  },
  {
    name: 'hujan_terukur',
    description:
      'Curah hujan 24 jam terakhir yang ditakar di stasiun cuaca BMKG (sekitar 55 stasiun, kebanyakan di bandara). Dengan titik: tiga stasiun terdekat. Tanpa titik: stasiun dengan hujan terbanyak.',
    parameters: { type: 'object', properties: { lat: LAT, lon: LON } },
  },
  {
    name: 'panduan',
    description: 'Saran kesiapsiagaan umum untuk satu jenis bahaya seperti yang ditampilkan SIGAP, nomor darurat, dan tautan lembaga resminya.',
    parameters: {
      type: 'object',
      properties: {
        bahaya: { type: 'string', enum: ['gempa', 'tsunami', 'banjir', 'longsor', 'gunungapi', 'cuaca'], description: 'Jenis bahaya yang ditanyakan.' },
      },
      required: ['bahaya'],
    },
  },
  {
    name: 'tampilkan_di_peta',
    description:
      'Memindahkan peta di layar pengguna ke satu objek dan menyorotnya. Panggil saat pengguna minta ditunjukkan sesuatu di peta, atau saat jawabanmu tentang satu objek tertentu. Isi id dari hasil alat lain: id gempa, kode gunung api, id peringatan cuaca, atau kode wilayah. Untuk titik bebas, isi lat dan lon.',
    parameters: {
      type: 'object',
      properties: {
        jenis: { type: 'string', enum: ['gempa', 'gunung_api', 'peringatan_cuaca', 'wilayah', 'titik'], description: 'Jenis objek yang ditampilkan.' },
        id: { type: 'string', description: 'Id objek dari hasil alat lain. Tidak dipakai untuk jenis "titik".' },
        lat: LAT,
        lon: LON,
        label: { type: 'string', description: 'Nama singkat untuk titik bebas, mis. "Lembang".' },
      },
      required: ['jenis'],
    },
  },
];

// Teks status yang tampil di panel selama alat bekerja.
const STATUS = {
  cari_lokasi: 'Mencari lokasi…',
  gempa_terbaru: 'Membaca data gempa BMKG…',
  status_gunung_api: 'Membaca status gunung api PVMBG…',
  peringatan_cuaca: 'Membaca peringatan dini cuaca BMKG…',
  indikasi_3_hari: 'Membaca indikasi SIGAP 3 hari…',
  cek_risiko: 'Mengecek risiko di titik itu (bisa sampai 15 detik)…',
  zona_bahaya_wilayah: 'Membaca luas zona rawan di wilayah itu…',
  tempat_evakuasi: 'Mencari tempat evakuasi terdekat…',
  hujan_terukur: 'Membaca hujan terukur di stasiun…',
  panduan: 'Membuka saran kesiapsiagaan…',
  tampilkan_di_peta: 'Menampilkan di peta…',
};

// ---------- Kueri ----------
const POINT = (lat, lon) => `ST_SetSRID(ST_MakePoint(${lon}::float8, ${lat}::float8), 4326)`;

// $1 waktu sekarang, $2 rentang hari, $3 magnitudo minimum, $4 dan $5 titik (lat, lon), $6 radius (m).
const QUAKE_COLUMNS = `
         e.id, e.magnitude, e.depth_km, e.occurred_at, e.props->>'wilayah' AS wilayah,
         e.props->>'dirasakan' AS dirasakan, e.props->>'potensi' AS potensi,
         ST_Y(e.geom) AS lat, ST_X(e.geom) AS lon,
         CASE WHEN $4::float8 IS NULL THEN NULL ELSE ST_Distance(e.geom::geography, ${POINT('$4', '$5')}::geography) END AS distance_m`;
const QUAKE_FILTER = `
  FROM events e
  WHERE e.hazard = 'gempa' AND e.source = 'bmkg'
    AND e.occurred_at > $1::timestamptz - make_interval(days => $2::int) AND e.occurred_at <= $1::timestamptz
    AND ($3::float8 IS NULL OR e.magnitude >= $3::float8)
    AND ($4::float8 IS NULL OR ST_DWithin(e.geom::geography, ${POINT('$4', '$5')}::geography, $6::float8))`;
const QUAKES = `
  SELECT ${QUAKE_COLUMNS},
         (count(*) OVER ())::int AS total
  ${QUAKE_FILTER}
  ORDER BY e.occurred_at DESC
  LIMIT $7::int`;
// Gempa terkuat dalam rentang dan saringan yang sama. Daftar di atas dibatasi 10
// gempa terbaru, jadi tanpa ini "gempa terkuat bulan ini" tidak bisa dijawab bila
// gempanya lebih banyak dari itu. Bila ada yang sama kuat, yang terbaru.
const STRONGEST_QUAKE = `
  SELECT ${QUAKE_COLUMNS},
         (count(*) OVER (PARTITION BY e.magnitude))::int AS sama_kuat
  ${QUAKE_FILTER}
  ORDER BY e.magnitude DESC, e.occurred_at DESC
  LIMIT 1`;

const REGION_NAMES = `
  SELECT k.nama, k.tingkat, p.nama AS provinsi
  FROM wilayah k JOIN wilayah p ON p.kode = k.induk_kode
  WHERE k.tingkat <> 'provinsi'`;

const VOLCANO_COLUMNS = 'kode, nama, kabupaten, provinsi, level, erupsi, checked_at, level_changed_at, ST_Y(geom) AS lat, ST_X(geom) AS lon';

const CAP_ALERTS = `
  SELECT a.identifier, a.event, a.severity, a.headline, a.expires, a.utc_offset,
         coalesce(json_agg(w.nama ORDER BY w.nama) FILTER (WHERE w.kode IS NOT NULL), '[]') AS wilayah
  FROM cap_alerts a
  LEFT JOIN cap_alert_wilayah aw USING (identifier)
  LEFT JOIN wilayah w ON w.kode = aw.kode
  WHERE a.expires > $1::timestamptz AND a.sent <= $1::timestamptz AND a.superseded_at IS NULL
    AND ($2::float8 IS NULL OR ST_Intersects(a.geom, ${POINT('$2', '$3')}))
    AND ($4::text IS NULL OR EXISTS (
          SELECT 1 FROM cap_alert_wilayah x
          WHERE x.identifier = a.identifier AND (x.kode = $4 OR x.kode LIKE $4 || '.%')))
  GROUP BY a.identifier
  ORDER BY a.sent DESC
  LIMIT 6`;

// Luas zona per kelas dihitung saat peta bahaya dimuat (scripts/seed-bahaya.js).
const REGION_ZONES = `
  SELECT w.kode, w.nama, w.tingkat, p.nama AS provinsi, ST_Area(w.geom::geography) / 1e6 AS luas_km2,
         ST_YMin(w.geom) AS s, ST_XMin(w.geom) AS w, ST_YMax(w.geom) AS n, ST_XMax(w.geom) AS e,
         coalesce(json_agg(json_build_object('hazard', b.hazard, 'rendah', b.rendah_km2, 'sedang', b.sedang_km2, 'tinggi', b.tinggi_km2)
                           ORDER BY b.hazard) FILTER (WHERE b.kode IS NOT NULL), '[]') AS zona
  FROM wilayah w
  LEFT JOIN wilayah p ON p.kode = w.induk_kode
  LEFT JOIN wilayah_bahaya b ON b.kode = w.kode
  WHERE w.kode = $1
  GROUP BY w.kode, p.nama`;

const WILAYAH_BY_NAME = `
  SELECT w.kode, w.nama, w.tingkat, p.nama AS provinsi, ST_Y(w.titik) AS lat, ST_X(w.titik) AS lon
  FROM wilayah w LEFT JOIN wilayah p ON p.kode = w.induk_kode
  WHERE w.nama ILIKE $1
  ORDER BY position(lower($2) IN lower(w.nama)), length(w.nama)
  LIMIT 8`;

// loadRisk = pemuat profil risiko yang sama dengan rute /api/risk (app.js);
// searchPlaces = pencarian tempat OSM, dapat diganti saat test.
export function createTools({ loadRisk, searchPlaces = searchNominatim } = {}) {
  const searchPlacesCached = memoize(searchPlaces, ONE_DAY_MS, { maxEntries: 500 });
  // Satu run indikasi tidak berubah; jendela harinya bergeser tiap tengah malam WIB.
  const loadOutlook = memoize((key) => {
    const [runId, day] = key.split('|');
    return buildOutlook(Number(runId), day);
  }, ONE_DAY_MS, { maxEntries: 4 });

  // Nama kab/kota tanpa spasi, untuk lokasi gempa yang ditulis BMKG tanpa spasi.
  const loadRegionNames = memoize(async () => {
    const { rows } = await query(REGION_NAMES);
    const names = new Map();
    for (const row of rows) {
      const key = squeeze(row.nama.replace(/^(?:kabupaten|kota)\s+(?:administrasi\s+)?/i, ''));
      names.set(key, [...(names.get(key) ?? []), row]);
    }
    return names;
  }, ONE_DAY_MS);

  const handlers = {
    async cari_lokasi(args) {
      const q = text(args.nama, 'nama', { min: 2 });
      const [{ rows }, places] = await Promise.all([
        query(WILAYAH_BY_NAME, [likePattern(q), q]),
        searchPlacesCached(q.toLowerCase()).catch(() => null),
      ]);
      // Urutan sama dengan kotak pencarian: nama wilayah yang cocok di awal kata,
      // lalu tempat OSM, lalu wilayah yang hanya cocok di tengah kata ("Lembang"
      // tidak boleh menjawab Kota Palembang lebih dulu).
      const wilayah = rows.map((r) => ({
        nama: r.nama,
        jenis: r.tingkat,
        kode_wilayah: r.kode,
        provinsi: r.provinsi ?? null,
        lat: round(r.lat, 4),
        lon: round(r.lon, 4),
      }));
      const known = new Set(wilayah.map((w) => w.nama.toLowerCase()));
      // Tempat OSM dilengkapi kab/kotanya, supaya alat yang butuh kode wilayah
      // (peringatan cuaca, indikasi) bisa langsung dipakai.
      const osm = await Promise.all(
        (places ?? [])
          .filter((p) => !known.has(p.name.toLowerCase()))
          .slice(0, 4)
          .map(async (place) => {
            const region = inRegion(place.lat, place.lon) ? await placeAt(place.lat, place.lon) : null;
            return {
              nama: clip(place.name, 60),
              jenis: clip(place.type, 30) ?? 'tempat',
              keterangan: clip(place.label, 120),
              kab_kota: region?.nama ?? null,
              kode_wilayah: region?.kode ?? null,
              provinsi: region?.provinsi ?? null,
              lat: round(place.lat, 4),
              lon: round(place.lon, 4),
            };
          }),
      );
      const atWordStart = wilayah.filter((w) => matchesWordStart(w.nama, q));
      const inWord = wilayah.filter((w) => !matchesWordStart(w.nama, q));
      const kandidat = [...atWordStart, ...osm, ...inWord].slice(0, 6);
      return {
        data: {
          kandidat,
          ...(places === null && { catatan: 'Pencarian tempat OpenStreetMap sedang tidak tersedia; hanya nama provinsi dan kabupaten/kota yang dicari.' }),
          ...(kandidat.length === 0 && { petunjuk: 'Tidak ada tempat yang cocok. Minta pengguna menyebut nama kabupaten/kota atau provinsinya.' }),
        },
      };
    },

    async gempa_terbaru(args, { now }) {
      const days = bounded(args.hari, { min: 1, max: 30, fallback: 7, integer: true });
      const limit = bounded(args.jumlah, { min: 1, max: 10, fallback: 5, integer: true });
      const minMagnitude = number(args.magnitudo_min);
      const near = point(args);
      const radiusKm = bounded(args.radius_km, { min: 10, max: 1000, fallback: 300 });
      const filter = [now, days, minMagnitude, near?.lat ?? null, near?.lon ?? null, radiusKm * 1000];
      const [{ rows }, { rows: strongest }, names] = await Promise.all([query(QUAKES, [...filter, limit]), query(STRONGEST_QUAKE, filter), loadRegionNames()]);
      const describe = (r) => {
        const region = regionInQuakeText(r.wilayah, names);
        return {
          id: r.id,
          magnitudo: round(r.magnitude, 1),
          kedalaman_km: round(r.depth_km, 0),
          waktu: localStamp(r.occurred_at),
          berapa_lama: ago(r.occurred_at, now),
          lokasi: shortRegion(r.wilayah),
          ...(region && { wilayah_acuan: `${region.nama}, ${region.provinsi}` }),
          dirasakan: clip(r.dirasakan, 220),
          keterangan_bmkg: clip(r.potensi, 160),
          lat: round(r.lat, 3),
          lon: round(r.lon, 3),
          ...(r.distance_m != null && { jarak_km: round(r.distance_m / 1000, 0) }),
        };
      };
      const toRef = (r) => ({
        jenis: 'gempa',
        id: r.id,
        judul: `M ${comma(r.magnitude)} · ${shortRegion(r.wilayah)}`,
        rincian: `${localStamp(r.occurred_at)} · kedalaman ${Math.round(r.depth_km)} km`,
        lat: round(r.lat, 4),
        lon: round(r.lon, 4),
      });
      const gempa = rows.map(describe);
      const total = rows[0]?.total ?? 0;
      // Tidak diulang bila hanya ada satu gempa: gempa itu sendiri yang terkuat.
      const top = total > 1 ? strongest[0] : null;
      const shown = rows.slice(0, 4);
      return {
        data: {
          rentang_hari: days,
          ...(near && { radius_km: radiusKm }),
          jumlah_dalam_rentang: total,
          gempa,
          ...(total > gempa.length && { terpotong: `Hanya ${gempa.length} gempa terbaru dari ${total} gempa dalam rentang ini yang ditampilkan.` }),
          ...(top && {
            terkuat_dalam_rentang: {
              ...describe(top),
              ...(top.sama_kuat > 1 && { catatan: `Ada ${top.sama_kuat} gempa dengan magnitudo ini dalam rentang ini; ini yang terbaru.` }),
            },
          }),
          catatan: 'Hanya gempa yang dirasakan dan gempa M 5 ke atas (feed publik BMKG). Tidak adanya gempa di daftar ini tidak berarti tidak ada gempa kecil.',
        },
        // Gempa terkuat ikut menjadi baris rujukan bila tidak termasuk yang terbaru.
        refs: [...shown, ...(top && !shown.some((r) => r.id === top.id) ? [top] : [])].map(toRef),
        // Disinkronkan tiap menit.
        source: { name: 'BMKG', at: await lastSuccessfulSync('bmkg-gempa'), staleAfterMs: 15 * 60_000 },
      };
    },

    async status_gunung_api(args) {
      const name = optionalText(args.nama, 60)?.replace(/^(gunung|gn\.?|g\.)\s+/i, '') ?? null;
      const near = point(args);
      const minLevel = bounded(args.level_min, { min: 1, max: 4, fallback: 2, integer: true });
      let rows;
      if (name) {
        ({ rows } = await query(`SELECT ${VOLCANO_COLUMNS} FROM volcanoes WHERE nama ILIKE $1 ORDER BY length(nama) LIMIT 5`, [likePattern(name)]));
      } else if (near) {
        ({ rows } = await query(
          `SELECT ${VOLCANO_COLUMNS}, ST_Distance(geom::geography, ${POINT('$1', '$2')}::geography) AS distance_m
           FROM (SELECT * FROM volcanoes ORDER BY geom <-> ${POINT('$1', '$2')} LIMIT 8) v
           ORDER BY distance_m LIMIT 3`,
          [near.lat, near.lon],
        ));
      } else {
        ({ rows } = await query(`SELECT ${VOLCANO_COLUMNS} FROM volcanoes WHERE level >= $1 ORDER BY level DESC, nama LIMIT 25`, [minLevel]));
      }
      const { rows: counts } = await query('SELECT level, count(*)::int AS n FROM volcanoes GROUP BY level');
      const status = (level) => `Level ${ROMAN[level]} (${VOLCANO_LEVELS[level]})`;
      return {
        data: {
          gunung_api: rows.map((v) => ({
            kode: v.kode,
            nama: v.nama,
            status: status(v.level),
            sedang_erupsi: v.erupsi === true,
            kabupaten: v.kabupaten,
            provinsi: v.provinsi,
            level_berubah: v.level_changed_at ? localStamp(v.level_changed_at) : null,
            lat: round(v.lat, 3),
            lon: round(v.lon, 3),
            ...(v.distance_m != null && { jarak_km: round(v.distance_m / 1000, 0) }),
          })),
          jumlah_per_level: Object.fromEntries([4, 3, 2, 1].map((level) => [VOLCANO_LEVELS[level], counts.find((c) => c.level === level)?.n ?? 0])),
          ...(name && rows.length === 0 && { petunjuk: `Tidak ada gunung api bernama "${name}" di daftar PVMBG yang dipantau SIGAP.` }),
        },
        refs: rows.slice(0, 4).map((v) => ({
          jenis: 'gunung_api',
          id: v.kode,
          judul: `${v.nama} · ${VOLCANO_LEVELS[v.level]}`,
          rincian: [v.kabupaten, v.provinsi].filter(Boolean).join(', '),
          lat: round(v.lat, 4),
          lon: round(v.lon, 4),
        })),
        // Disinkronkan tiap 30 menit.
        source: { name: 'PVMBG (MAGMA Indonesia)', at: await lastSuccessfulSync('magma'), staleAfterMs: 3 * 3_600_000 },
      };
    },

    async peringatan_cuaca(args, { now }) {
      const near = point(args);
      const code = regionCode(args.kode_wilayah);
      const [{ rows }, { rows: total }] = await Promise.all([
        query(CAP_ALERTS, [now, near?.lat ?? null, near?.lon ?? null, code]),
        query('SELECT count(*)::int AS n FROM cap_alerts WHERE expires > $1::timestamptz AND sent <= $1::timestamptz AND superseded_at IS NULL', [now]),
      ]);
      const expiry = (a) => `${localClock(a.expires, a.utc_offset ?? 420)} ${zoneName(a.utc_offset ?? 420)}`;
      let scope = 'se-Indonesia (enam terbaru)';
      if (near) scope = 'titik yang ditanyakan';
      else if (code) scope = `wilayah ${code}`;
      return {
        data: {
          cakupan: scope,
          jumlah_berlaku_se_indonesia: total[0].n,
          peringatan: rows.map((a) => ({
            id: a.identifier,
            kejadian: clip(a.event, 80),
            tingkat: a.severity,
            judul: clip(a.headline, 140),
            berlaku_sampai: localStamp(a.expires, a.utc_offset ?? 420),
            kab_kota: a.wilayah.slice(0, 6),
            jumlah_kab_kota: a.wilayah.length,
          })),
          ...(rows.length === 0 && { catatan: 'Tidak ada peringatan dini cuaca BMKG yang berlaku untuk cakupan ini saat data diambil. Itu bukan jaminan cuaca aman.' }),
        },
        refs: rows.slice(0, 4).map((a) => ({
          jenis: 'peringatan_cuaca',
          id: a.identifier,
          judul: `${clip(a.event, 60)} · ${a.wilayah[0] ?? 'wilayah tidak disebut'}${a.wilayah.length > 1 ? ` dan ${a.wilayah.length - 1} lainnya` : ''}`,
          rincian: `Berlaku sampai ${expiry(a)}`,
        })),
        // Disinkronkan tiap 5 menit.
        source: { name: 'BMKG', at: await lastSuccessfulSync('bmkg-cap'), staleAfterMs: 30 * 60_000 },
      };
    },

    async indikasi_3_hari(args, { now }) {
      const code = regionCode(args.kode_wilayah);
      const hazard = ['hujan', 'banjir', 'longsor'].includes(args.bahaya) ? args.bahaya : null;
      const minLevel = bounded(args.level_min, { min: 1, max: 3, fallback: 1, integer: true });
      const { rows: runs } = await query('SELECT max(id) AS id FROM indikasi_run WHERE finished_at <= $1::timestamptz', [now]);
      if (runs[0].id === null) return { data: { error: 'Indikasi SIGAP belum tersedia: perhitungan pertama belum selesai.' } };
      const outlook = await loadOutlook(`${runs[0].id}|${wibDate(now)}`);
      if (outlook.window.expired) {
        return { data: { error: 'Prakiraan pada perhitungan terakhir sudah lewat; indikasi baru menunggu perhitungan berikutnya.' } };
      }
      const levelOf = (region) => (hazard ? region.hazards[hazard]?.level ?? null : region.level);
      const describe = (region) => ({
        kode_wilayah: region.kode,
        nama: region.nama,
        provinsi: region.provinsi,
        ...Object.fromEntries(
          (hazard ? [hazard] : ['hujan', 'banjir', 'longsor']).map((h) => [
            HAZARD_NAMES[h].replace(' ', '_'),
            region.hazards[h]?.level == null
              ? 'tidak diketahui'
              : { level: region.hazards[h].label, ...(region.hazards[h].level > 0 && { alasan: clip(region.hazards[h].reason, 200), puncak: region.hazards[h].peak_date }) },
          ]),
        ),
      });
      const toRef = (region) => ({
        jenis: 'wilayah',
        id: region.kode,
        judul: `${region.nama} · ${LEVEL_NAMES[levelOf(region)] ?? 'tidak diketahui'}`,
        rincian: `Indikasi SIGAP ${hazard ? HAZARD_NAMES[hazard] : '3 hari'} · ${region.provinsi}`,
        batas: region.bounds,
      });
      const base = {
        periode: `${outlook.window.from} sampai ${outlook.window.to}`,
        dihitung: localStamp(outlook.run.finished_at),
        catatan: 'Indikasi sistem SIGAP dari prakiraan hujan dan zona bahaya InaRISK. Bukan peringatan resmi; peringatan resmi dari BMKG dan BPBD.',
      };
      // Dihitung ulang tiap 12 jam.
      const source = { name: 'SIGAP (prakiraan hujan ECMWF × InaRISK BNPB)', at: outlook.run.finished_at, staleAfterMs: 26 * 3_600_000 };

      const exact = code && outlook.regions.find((r) => r.kode === code);
      if (exact) return { data: { ...base, wilayah: describe(exact) }, refs: [toRef(exact)], source };

      const pool = code ? outlook.regions.filter((r) => r.kode.startsWith(`${code}.`)) : outlook.regions;
      if (code && pool.length === 0) throw new ToolInputError(`Kode wilayah ${code} tidak ada di data indikasi. Pakai kode dari cari_lokasi.`);
      const flagged = pool
        .filter((r) => (levelOf(r) ?? 0) >= minLevel)
        .toSorted((a, b) => levelOf(b) - levelOf(a) || a.nama.localeCompare(b.nama));
      const counts = code ? null : outlook.counts[hazard ?? 'tertinggi'];
      return {
        data: {
          ...base,
          cakupan: code ? `provinsi ${code}` : 'se-Indonesia',
          ...(counts && { jumlah_kab_kota: { Awas: counts.awas, Siaga: counts.siaga, Waspada: counts.waspada, Normal: counts.normal, 'tanpa data': counts.tanpa_data } }),
          jumlah_cocok: flagged.length,
          wilayah: flagged.slice(0, 12).map(describe),
          ...(flagged.length > 12 && { terpotong: `Hanya 12 dari ${flagged.length} wilayah ditampilkan, urut dari level tertinggi.` }),
        },
        refs: flagged.slice(0, 4).map(toRef),
        source,
      };
    },

    async cek_risiko(args) {
      const { lat, lon } = point(args, { required: true });
      const profile = await loadRisk(lat, lon);
      const where = profile.location.wilayah ?? profile.location.wilayah_terdekat;
      const high = profile.hazards.filter((h) => h.class?.id === 'tinggi').map((h) => h.label.toLowerCase());
      // Peta InaRISK yang gagal dimuat tidak boleh terbaca sebagai "tidak ada bahaya".
      const failed = profile.hazards.filter((h) => h.error).length;
      let classSummary = high.length ? `Kelas bahaya tinggi: ${high.join(', ')}` : 'Tidak ada kelas bahaya tinggi';
      if (failed === profile.hazards.length) classSummary = 'Kelas bahaya belum dapat dimuat';
      else if (failed) classSummary += '; sebagian peta belum dapat dimuat';
      const landslide = profile.landslide;
      const flagged = profile.indications.filter((i) => i.level === null || i.level > 0);
      return {
        data: {
          cakupan: 'Hasil ini untuk satu titik saja, bukan untuk seluruh kabupaten/kota. Kelas bahaya bisa berbeda di bagian lain wilayah yang sama.',
          lokasi: {
            kab_kota: where?.nama ?? null,
            provinsi: where?.provinsi ?? null,
            status: profile.location.status,
            elevasi_m: round(profile.location.elevation_m, 0),
          },
          kelas_bahaya_inarisk: profile.hazards.map((h) => ({
            bahaya: h.label,
            kelas: h.error ? 'tidak diketahui (peta InaRISK gagal dimuat)' : h.class?.label ?? 'di luar zona bahaya',
          })),
          prakiraan_hujan: profile.rain.error
            ? 'gagal dimuat'
            : profile.rain.days.map((d) => ({ tanggal: d.date, mm: d.precipitation_mm, peluang_persen: d.probability_pct, kategori: d.category?.label ?? 'tidak hujan atau sangat ringan' })),
          ringkasan_indikasi_sigap: flagged.length
            ? `Di atas Normal: ${flagged.map((i) => `${HAZARD_NAMES[i.hazard] ?? i.hazard} ${i.level === null ? 'tidak diketahui' : i.label}`).join(', ')}.`
            : 'Semua indikasi SIGAP 3 hari di titik ini Normal.',
          indikasi_3_hari: profile.indications.map((i) => ({
            bahaya: HAZARD_NAMES[i.hazard] ?? i.hazard,
            level: i.level === null ? 'tidak diketahui' : i.label,
            alasan: clip(i.reason, 220),
          })),
          peringatan_cuaca_bmkg_berlaku: profile.cap_alerts.map((a) => ({ kejadian: clip(a.event, 80), berlaku_sampai: localStamp(a.expires, a.utc_offset ?? 420) })),
          potensi_gerakan_tanah_bulan_ini_pvmbg: landslide?.potential?.error ? 'gagal dimuat' : landslide?.potential?.potensi ?? null,
          peringatan_hujan_tinggi_bmkg: landslide?.rain_warning?.error ? 'gagal dimuat' : landslide?.rain_warning?.label ?? null,
          sesar_aktif_terdekat: profile.nearest_fault ? { nama: profile.nearest_fault.nama, jarak_km: profile.nearest_fault.distance_km } : null,
          gunung_api_terdekat: profile.nearest_volcanoes.map((v) => ({ nama: v.nama, status: `Level ${ROMAN[v.level]} (${v.level_label})`, jarak_km: v.distance_km })),
          gempa_7_hari_radius_100_km: {
            jumlah: profile.recent_quakes.count,
            terkuat: profile.recent_quakes.strongest
              ? { magnitudo: round(profile.recent_quakes.strongest.magnitude, 1), lokasi: shortRegion(profile.recent_quakes.strongest.wilayah), waktu: localStamp(profile.recent_quakes.strongest.occurred_at) }
              : null,
          },
          saran: profile.recommendations.map((tip) => clip(tip, 260)),
          catatan: 'Indikasi 3 hari adalah hitungan SIGAP, bukan peringatan resmi. Kelas bahaya dari InaRISK BNPB.',
        },
        refs: [
          {
            jenis: 'titik',
            id: `${lat.toFixed(4)},${lon.toFixed(4)}`,
            judul: where ? `${where.nama}, ${where.provinsi}` : 'Titik yang dicek',
            rincian: classSummary,
            lat: round(lat, 4),
            lon: round(lon, 4),
          },
        ],
        source: { name: 'InaRISK BNPB, Open-Meteo (ECMWF), BMKG, PVMBG', at: profile.generated_at },
      };
    },

    async zona_bahaya_wilayah(args) {
      const code = regionCode(args.kode_wilayah);
      if (!code?.includes('.')) throw new ToolInputError('kode_wilayah harus kode kabupaten/kota (mis. "32.73") dari cari_lokasi; luas zona tidak dihitung per provinsi.');
      const { rows } = await query(REGION_ZONES, [code]);
      const region = rows[0];
      if (!region) throw new ToolInputError(`Wilayah dengan kode ${code} tidak ditemukan. Pakai kode dari cari_lokasi.`);
      const share = (km2) => round((km2 / region.luas_km2) * 100, 1);
      const zones = region.zona.map((z) => ({
        bahaya: HAZARD_NAMES[z.hazard] ?? z.hazard,
        tinggi_km2: round(z.tinggi, 1),
        sedang_km2: round(z.sedang, 1),
        rendah_km2: round(z.rendah, 1),
        persen_wilayah_kelas_tinggi: share(z.tinggi),
        persen_wilayah_kelas_sedang_atau_tinggi: share(z.tinggi + z.sedang),
      }));
      return {
        data: {
          wilayah: { kode_wilayah: region.kode, nama: region.nama, provinsi: region.provinsi, luas_km2: round(region.luas_km2, 0) },
          zona_rawan: zones,
          catatan:
            'Luas dari peta kelas bahaya InaRISK BNPB beresolusi ±550 m, jadi angkanya perkiraan. Zona rawan menunjukkan tempat yang rentan, bukan kejadian yang sedang berlangsung. Hanya banjir dan tanah longsor yang dihitung per kabupaten/kota; bahaya lain dicek per titik dengan cek_risiko.',
          ...(zones.length === 0 && { petunjuk: 'Luas zona untuk wilayah ini belum dihitung.' }),
        },
        refs: [
          {
            jenis: 'wilayah',
            id: region.kode,
            judul: region.nama,
            rincian: zones.length ? `Zona kelas tinggi: ${zones.map((z) => `${z.bahaya} ${comma(z.tinggi_km2)} km²`).join(' · ')}` : 'Luas zona belum dihitung',
            batas: [[round(region.s, 3), round(region.w, 3)], [round(region.n, 3), round(region.e, 3)]],
          },
        ],
        source: { name: 'InaRISK BNPB', at: null },
      };
    },

    async tempat_evakuasi(args) {
      const { lat, lon } = point(args, { required: true });
      const found = await nearestFacilities(lat, lon);
      const describe = (f) => ({
        nama: clip(f.name, 80) ?? 'tanpa nama',
        jenis: FACILITY_NAMES[f.category] ?? f.category,
        jarak: distanceText(f.distance_m),
        ...(f.zona_tinggi?.length && { berada_di_zona_tinggi: f.zona_tinggi }),
      });
      return {
        data: {
          tempat_evakuasi: found.evacuation.map(describe),
          fasilitas_penting: found.facilities.map(describe),
          catatan:
            'Dari OpenStreetMap, dipetakan sukarelawan: bisa tidak lengkap dan tidak dinilai keamanannya. Tempat yang ditandai berada di zona banjir atau longsor tinggi sebaiknya tidak dipilih untuk bahaya itu. Ikuti arahan BPBD setempat.',
          ...(found.evacuation.length === 0 && { petunjuk: 'Tidak ada tempat evakuasi yang terpetakan dalam 30 km dari titik ini.' }),
        },
        refs: found.evacuation.slice(0, 4).map((f) => ({
          jenis: 'tempat',
          id: f.id,
          judul: clip(f.name, 80) ?? 'Tempat evakuasi tanpa nama',
          rincian: `${capitalize(FACILITY_NAMES[f.category] ?? f.category)} · ${distanceText(f.distance_m)}${f.zona_tinggi?.length ? ` · di zona ${f.zona_tinggi.join(' dan ')} tinggi` : ''}`,
          lat: round(f.lat, 5),
          lon: round(f.lon, 5),
        })),
        source: { name: 'OpenStreetMap', at: found.synced_at },
      };
    },

    async hujan_terukur(args, { now }) {
      const near = point(args);
      const { until, stations } = await measuredRain(now);
      if (!until) return { data: { error: 'Belum ada laporan hujan 24 jam yang lengkap dari stasiun.' } };
      const withDistance = stations.map((s) => ({ ...s, distance_km: near ? distanceKm(near, s) : null }));
      const picked = near
        ? withDistance.toSorted((a, b) => a.distance_km - b.distance_km).slice(0, 3)
        : withDistance.filter((s) => s.mm > 0).toSorted((a, b) => b.mm - a.mm).slice(0, 5);
      const label = `24 jam sampai ${localStamp(until)}`;
      return {
        data: {
          periode: label,
          stasiun_melapor: stations.length,
          stasiun: picked.map((s) => ({
            nama: s.nama,
            hujan_mm: round(s.mm, 1),
            kategori: s.category_label ?? 'tidak hujan atau sangat ringan',
            ...(s.distance_km != null && { jarak_km: round(s.distance_km, 0) }),
          })),
          ...(!near && picked.length === 0 && { catatan: 'Tidak ada stasiun yang mencatat hujan dalam periode ini.' }),
          ...(near && { catatan: 'Hujan sangat bervariasi antartempat; stasiun yang jauh tidak mewakili titik yang ditanyakan.' }),
        },
        refs: picked.slice(0, 4).map((s) => ({
          jenis: 'stasiun',
          id: s.wmo,
          judul: `${s.nama} · ${comma(s.mm)} mm`,
          rincian: capitalize(label),
          lat: round(s.lat, 4),
          lon: round(s.lon, 4),
        })),
        // Laporan jam utama tiap 6 jam, tiba ±15–25 menit kemudian.
        source: { name: 'Stasiun cuaca BMKG (lewat NOAA/NWS)', at: until, staleAfterMs: 12 * 3_600_000 },
      };
    },

    async panduan(args) {
      const hazard = ['gempa', 'tsunami', 'banjir', 'longsor', 'gunungapi', 'cuaca'].includes(args.bahaya) ? args.bahaya : null;
      if (!hazard) throw new ToolInputError('bahaya harus salah satu dari: gempa, tsunami, banjir, longsor, gunungapi, cuaca.');
      return {
        data: {
          saran_sigap: BY_HAZARD[hazard] ?? null,
          ...(!BY_HAZARD[hazard] && { catatan: 'SIGAP belum punya teks saran untuk bahaya ini. Arahkan pengguna ke BMKG dan BPBD setempat.' }),
          nomor_darurat: EMERGENCY_NUMBERS,
          lembaga_resmi: OFFICIAL_LINKS,
          batas: 'Saran umum, bukan pengganti arahan resmi BMKG, PVMBG, BNPB, atau BPBD setempat.',
        },
      };
    },

    async tampilkan_di_peta(args) {
      const kind = args.jenis;
      const id = optionalText(args.id, 80);
      if (kind === 'titik') {
        const { lat, lon } = point(args, { required: true });
        const label = clip(optionalText(args.label, 60), 60) ?? 'Titik yang ditanyakan';
        return { data: { ditampilkan: label }, action: { jenis: 'titik', lat: round(lat, 5), lon: round(lon, 5), label } };
      }
      if (!id) throw new ToolInputError('id harus diisi dari hasil alat lain.');
      if (kind === 'gempa') {
        const { rows } = await query("SELECT magnitude, props->>'wilayah' AS wilayah, ST_Y(geom) AS lat, ST_X(geom) AS lon FROM events WHERE id = $1 AND hazard = 'gempa'", [id]);
        if (!rows[0]) throw new ToolInputError(`Gempa dengan id ${id} tidak ditemukan. Pakai id dari gempa_terbaru.`);
        const label = `Gempa M ${comma(rows[0].magnitude)} · ${shortRegion(rows[0].wilayah)}`;
        return { data: { ditampilkan: label }, action: { jenis: 'gempa', id, lat: round(rows[0].lat, 4), lon: round(rows[0].lon, 4), label } };
      }
      if (kind === 'gunung_api') {
        const { rows } = await query('SELECT nama, ST_Y(geom) AS lat, ST_X(geom) AS lon FROM volcanoes WHERE kode = $1', [id]);
        if (!rows[0]) throw new ToolInputError(`Gunung api dengan kode ${id} tidak ditemukan. Pakai kode dari status_gunung_api.`);
        return { data: { ditampilkan: `Gunung ${rows[0].nama}` }, action: { jenis: 'gunung_api', id, lat: round(rows[0].lat, 4), lon: round(rows[0].lon, 4), label: `Gunung ${rows[0].nama}` } };
      }
      if (kind === 'peringatan_cuaca') {
        const { rows } = await query(
          'SELECT event, ST_YMin(geom) AS s, ST_XMin(geom) AS w, ST_YMax(geom) AS n, ST_XMax(geom) AS e FROM cap_alerts WHERE identifier = $1',
          [id],
        );
        if (!rows[0]) throw new ToolInputError(`Peringatan dengan id ${id} tidak ditemukan. Pakai id dari peringatan_cuaca.`);
        const label = `Peringatan dini ${clip(rows[0].event, 60).toLowerCase()}`;
        return { data: { ditampilkan: label }, action: { jenis: 'peringatan_cuaca', id, label, batas: [[round(rows[0].s, 3), round(rows[0].w, 3)], [round(rows[0].n, 3), round(rows[0].e, 3)]] } };
      }
      if (kind === 'wilayah') {
        const code = regionCode(id);
        const { rows } = await query(
          'SELECT nama, tingkat, ST_YMin(geom) AS s, ST_XMin(geom) AS w, ST_YMax(geom) AS n, ST_XMax(geom) AS e FROM wilayah WHERE kode = $1',
          [code],
        );
        if (!rows[0]) throw new ToolInputError(`Wilayah dengan kode ${code} tidak ditemukan. Pakai kode dari cari_lokasi.`);
        return {
          data: { ditampilkan: rows[0].nama },
          action: { jenis: 'wilayah', id: code, tingkat: rows[0].tingkat, label: rows[0].nama, batas: [[round(rows[0].s, 3), round(rows[0].w, 3)], [round(rows[0].n, 3), round(rows[0].e, 3)]] },
        };
      }
      throw new ToolInputError('jenis harus salah satu dari: gempa, gunung_api, peringatan_cuaca, wilayah, titik.');
    },
  };

  return {
    declarations: DECLARATIONS,
    statusText: (name) => STATUS[name] ?? 'Mengambil data…',
    has: (name) => Object.hasOwn(handlers, name),
    // ctx = { now: Date }. Melempar ToolInputError untuk masukan yang salah; galat
    // lain (basis data, layanan luar) diteruskan ke pemanggil.
    run: (name, args, ctx) => handlers[name](args && typeof args === 'object' ? args : {}, ctx),
  };
}
