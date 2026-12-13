// Kunci jawaban untuk evaluasi asisten (research/PROTOKOL_ASISTEN.md, bagian 4).
// Kunci dihitung dari basis data yang dibekukan pada waktu T dan dari fungsi yang
// dipakai rute /api (yang tampil di peta), bukan dari alat asisten di
// src/asisten/alat.js: yang diuji adalah apakah jawaban asisten sama dengan data
// sistemnya sendiri.
//
// Tiap kunci berisi daftar `fakta` yang dibaca penilai otomatis
// (research/sigap_riset/asisten.py):
//   teks        salah satu kata kunci harus ada (dicocokkan tanpa spasi dan tanda
//               baca); `pengecoh` = kata kunci jawaban yang keliru (mis. gempa lain);
//               `sebutan` = pola untuk mengenali nilai sejenis yang bukan kuncinya
//   angka       nilai dengan pola (magnitudo, mm, km2, persen, jumlah) dan toleransi;
//               untuk jumlah, `benda` = kata benda yang dihitung ("18 gempa");
//               `nilai_lain` = angka sejenis yang sah di data itu tetapi bukan jawabannya
//   level       level gunung api (1–4) atau indikasi SIGAP (0–3)
//   kelas       kelas bahaya InaRISK di satu titik untuk satu bahaya
//   himpunan    semua anggota harus disebut; `semesta` = nama lain yang bisa tertukar
//   keberadaan  jawaban harus menyatakan ada, atau tidak ada
// wajib: true   = harus ada dan benar supaya jawaban dinilai benar
// wajib: false  = hanya diperiksa bila jawaban menyebut nilai sejenis
// kelompok      = fakta wajib dengan kelompok yang sama: cukup salah satu yang ada
import { query } from '../../src/db.js';
import { wibDate } from '../../src/lib/recorder.js';
import { placeAt } from '../../src/risk/nearby.js';
import { nearestFacilities } from '../../src/routes/facilities.js';
import { buildOutlook } from '../../src/routes/outlook.js';
import { measuredRain } from '../../src/routes/weather.js';
import { STATIONS } from '../../src/sources/synop.js';

const VOLCANO_LEVELS = { 1: 'Normal', 2: 'Waspada', 3: 'Siaga', 4: 'Awas' };
const OUTLOOK_LEVELS = ['Normal', 'Waspada', 'Siaga', 'Awas'];
// BMKG juga menulis arah tanpa spasi ("TimurLaut", "BaratDaya").
const DIRECTION = /^(barat\s?daya|barat\s?laut|timur\s?laut|tenggara|utara|selatan|barat|timur)\s+/i;
// Nama yang hanya berupa jenis tempatnya (juga sesudah angkanya dibuang: "SD Negeri 5",
// "POSLANTAS 04") bisa muncul di jawaban mana pun, jadi tidak dipakai sebagai kata kunci.
// Daftar yang sama ada di research/sigap_riset/asisten.py (NAMA_FASILITAS_UMUM).
const GENERIC_FACILITY_NAMES = new Set([
  'titikkumpul', 'titikkumpulevakuasi', 'tempatevakuasi', 'titikevakuasi', 'shelter', 'posko', 'lapangan', 'masjid', 'mushalla',
  'musholla', 'gereja', 'sekolah', 'balaidesa', 'kantordesa', 'puskesmas', 'posyandu', 'klinik', 'rumahsakit',
  'sdnegeri', 'smpnegeri', 'smanegeri', 'smknegeri', 'poslantas', 'pospolisi', 'polsek', 'polres', 'polsubsektor',
  'pospemadam', 'pospemadamkebakaran', 'pemadamkebakaran', 'damkar', 'gedungserbaguna', 'balaibanjar', 'kantorlurah',
  'kantorkelurahan', 'kantorcamat', 'kantorkecamatan',
]);
// Kata yang bukan nama tempat bila berdiri sendiri.
const GENERIC_PLACE_WORDS = new Set(['kota', 'kabupaten', 'pulau', 'kepulauan', 'laut', 'selat', 'teluk', 'darat']);
const round = (value, digits = 1) => Math.round(Number(value) * 10 ** digits) / 10 ** digits;
const letters = (text) => String(text).toLowerCase().replace(/[^a-z]/g, '');

// "230 km Tenggara SUMBAWABARAT-NTB" → ["sumbawabarat"];
// "Pusat gempa berada di darat 29 km Utara Ruteng, Manggarai" → ["ruteng", "manggarai"].
// Dicocokkan tanpa spasi, karena BMKG menulis sebagian nama tanpa spasi.
export function placeKeywords(wilayah) {
  let text = String(wilayah ?? '').replace(/^pusat gempa berada di\s+(darat|laut)\s*/i, '');
  text = text.replace(/^\d+(?:[.,]\d+)?\s*km\s+/i, '').replace(DIRECTION, '').trim();
  // "NAMA-SINGKATANPROVINSI" (huruf besar semua): bagian terakhir bukan nama tempat.
  const parts = /^[A-Z0-9 .-]+$/.test(text) && text.includes('-') ? text.split('-').slice(0, -1) : text.split(/[,\-–]/);
  const keywords = new Set();
  for (const part of parts) {
    for (const candidate of [letters(part), letters(part.replace(/\b(kab\.?|kabupaten|kota|pulau|kepulauan|kep\.?)\s*/gi, ''))]) {
      if (candidate.length >= 4 && !GENERIC_PLACE_WORDS.has(candidate)) keywords.add(candidate);
    }
  }
  return [...keywords];
}

// Semua yang dibutuhkan untuk memilih isian dan menghitung kunci, dibaca sekali.
export async function loadContext({ now }) {
  const [quakes, volcanoes, regions, alerts, zones, runs, rain] = await Promise.all([
    query(
      `SELECT id, magnitude, depth_km, occurred_at, props->>'wilayah' AS wilayah
       FROM events WHERE hazard = 'gempa' AND source = 'bmkg'
         AND occurred_at > $1::timestamptz - interval '30 days' AND occurred_at <= $1::timestamptz
       ORDER BY occurred_at DESC`,
      [now],
    ),
    query('SELECT kode, nama, level, erupsi, kabupaten, provinsi FROM volcanoes ORDER BY nama'),
    query(
      `SELECT k.kode, k.nama, k.tingkat, p.nama AS provinsi, ST_Y(k.titik) AS lat, ST_X(k.titik) AS lon,
              ST_Area(k.geom::geography) / 1e6 AS luas_km2
       FROM wilayah k JOIN wilayah p ON p.kode = k.induk_kode
       WHERE k.tingkat <> 'provinsi' ORDER BY k.kode`,
    ),
    query(
      `SELECT a.identifier, a.event, a.severity, a.expires, a.utc_offset,
              coalesce(array_agg(aw.kode) FILTER (WHERE aw.kode IS NOT NULL), '{}') AS kode
       FROM cap_alerts a LEFT JOIN cap_alert_wilayah aw USING (identifier)
       WHERE a.expires > $1::timestamptz AND a.sent <= $1::timestamptz AND a.superseded_at IS NULL
       GROUP BY a.identifier ORDER BY a.sent DESC`,
      [now],
    ),
    query('SELECT kode, hazard, rendah_km2, sedang_km2, tinggi_km2 FROM wilayah_bahaya'),
    query('SELECT max(id) AS id FROM indikasi_run WHERE finished_at <= $1::timestamptz', [now]),
    measuredRain(now),
  ]);
  const outlook = runs.rows[0].id === null ? null : await buildOutlook(runs.rows[0].id, wibDate(now));

  const byCode = new Map(regions.rows.map((r) => [r.kode, { ...r, peringatan: [], zona: {}, indikasi: null }]));
  for (const alert of alerts.rows) for (const kode of alert.kode) byCode.get(kode)?.peringatan.push(alert);
  for (const zone of zones.rows) {
    const region = byCode.get(zone.kode);
    if (region) region.zona[zone.hazard] = { rendah: zone.rendah_km2, sedang: zone.sedang_km2, tinggi: zone.tinggi_km2 };
  }
  for (const region of outlook?.regions ?? []) {
    const target = byCode.get(region.kode);
    if (target) target.indikasi = { level: region.level, hazards: region.hazards };
  }
  const stations = rain.stations.map((s) => ({ ...s, kode: STATIONS.get(s.wmo)?.kode ?? null, wilayah: STATIONS.get(s.wmo)?.wilayah ?? null }));

  return {
    now,
    quakes: quakes.rows,
    volcanoes: volcanoes.rows,
    regions: byCode,
    alerts: alerts.rows,
    outlook,
    rain: { until: rain.until, stations },
  };
}

// ---------- Fakta ----------
const text = (nama, salahSatu, { wajib = true, pengecoh, sebutan } = {}) => ({
  nama,
  tipe: 'teks',
  salah_satu: salahSatu,
  wajib,
  ...(pengecoh?.length && { pengecoh }),
  ...(sebutan && { sebutan }),
});
const number = (nama, pola, nilai, { toleransi = 0.05, wajib = true, kelompok, benda } = {}) => ({
  nama,
  tipe: 'angka',
  pola,
  nilai,
  toleransi,
  wajib,
  ...(kelompok && { kelompok }),
  ...(benda && { benda }),
});

// Lokasi gempa lain dalam 30 hari menjadi pengecoh: jawaban yang menyebut salah
// satunya tanpa menyebut lokasi yang benar berarti menunjuk gempa yang keliru.
function quakeFacts(ctx, quake, required) {
  const own = placeKeywords(quake.wilayah);
  const overlaps = (keyword) => own.some((k) => k.includes(keyword) || keyword.includes(k));
  const decoys = [...new Set(ctx.quakes.filter((q) => q.id !== quake.id).flatMap((q) => placeKeywords(q.wilayah)))].filter((k) => !overlaps(k));
  return [
    text('lokasi', own, { wajib: required.includes('lokasi'), pengecoh: decoys, sebutan: 'lokasi_gempa' }),
    number('magnitudo', 'magnitudo', round(quake.magnitude, 1), { wajib: required.includes('magnitudo') }),
  ];
}
const quakeRef = (quake) => ({ id: quake.id, magnitudo: round(quake.magnitude, 1), wilayah: quake.wilayah, waktu: new Date(quake.occurred_at).toISOString() });

// Gempa dalam `days` hari terakhir (urut dari yang terbaru), bisa dibatasi ke
// magnitudo tertentu atau lebih; batasnya sama dengan alat gempa_terbaru (>=).
const withinDays = (ctx, days, minMagnitude = null) =>
  ctx.quakes.filter((q) => ctx.now.getTime() - new Date(q.occurred_at).getTime() < days * 86_400_000 && (minMagnitude === null || q.magnitude >= minMagnitude));

// Penyusun kunci per jenis: (ctx, parameter, alat bantu) → { fakta, rujukan }.
// `skip` berarti pertanyaan itu tidak bisa diberi kunci pada data ini.
export const KEY_BUILDERS = {
  gempa_terakhir(ctx, { wajib = ['lokasi'], magnitudo_min = null }) {
    const quake = withinDays(ctx, 30, magnitudo_min)[0];
    // Tidak ada gempa sebesar itu dalam 30 hari (rentang terpanjang alat): itu jawabannya.
    if (!quake && magnitudo_min !== null && ctx.quakes.length) {
      return { fakta: [{ nama: 'gempa', tipe: 'keberadaan', ada: false, wajib: true }], rujukan: { magnitudo_min, hari: 30, jumlah: 0 } };
    }
    if (!quake) return { skip: 'tidak ada gempa dalam 30 hari' };
    if (!placeKeywords(quake.wilayah).length) return { skip: 'lokasi gempa tidak bisa dijadikan kata kunci' };
    return { fakta: quakeFacts(ctx, quake, wajib), rujukan: { ...(magnitudo_min !== null && { magnitudo_min }), ...quakeRef(quake) } };
  },

  gempa_terkuat(ctx, { hari = 7, wajib = ['lokasi', 'magnitudo'] }) {
    const pool = withinDays(ctx, hari);
    if (!pool.length) return { skip: `tidak ada gempa dalam ${hari} hari` };
    const top = Math.max(...pool.map((q) => q.magnitude));
    const strongest = pool.filter((q) => q.magnitude === top);
    // Dua gempa sama kuat: kunci tidak tunggal.
    if (strongest.length > 1) return { skip: 'gempa terkuat tidak tunggal' };
    if (!placeKeywords(strongest[0].wilayah).length) return { skip: 'lokasi gempa tidak bisa dijadikan kata kunci' };
    return { fakta: quakeFacts(ctx, strongest[0], wajib), rujukan: { hari, ...quakeRef(strongest[0]) } };
  },

  jumlah_gempa(ctx, { hari = 7, magnitudo_min = null }) {
    const jumlah = withinDays(ctx, hari, magnitudo_min).length;
    return {
      fakta: [number('jumlah', 'jumlah', jumlah, { toleransi: 0, benda: ['gempa'] })],
      rujukan: { hari, ...(magnitudo_min !== null && { magnitudo_min }), jumlah },
    };
  },

  daftar_gunung(ctx, { level = 3 }) {
    const members = ctx.volcanoes.filter((v) => v.level === level).map((v) => v.nama);
    const others = ctx.volcanoes.filter((v) => v.level !== level).map((v) => v.nama);
    return {
      fakta: [
        members.length
          ? { nama: 'gunung', tipe: 'himpunan', anggota: members, semesta: others, wajib: true }
          : { nama: 'gunung', tipe: 'keberadaan', ada: false, wajib: true },
      ],
      rujukan: { level: VOLCANO_LEVELS[level], gunung: members },
    };
  },

  level_gunung(ctx, { gunung }) {
    return {
      fakta: [{ nama: 'level', tipe: 'level', skala: 'gunung', nilai: gunung.level, wajib: true }],
      rujukan: { gunung: gunung.nama, level: gunung.level, status: VOLCANO_LEVELS[gunung.level] },
    };
  },

  jumlah_gunung(ctx, { level = 2 }) {
    const jumlah = ctx.volcanoes.filter((v) => v.level === level).length;
    return { fakta: [number('jumlah', 'jumlah', jumlah, { toleransi: 0, benda: ['gunung'] })], rujukan: { level: VOLCANO_LEVELS[level], jumlah } };
  },

  peringatan_wilayah(ctx, { kabkota }) {
    const alerts = kabkota.peringatan;
    // Kata yang menandakan jawaban menyebut sebuah peringatan: jenis kejadiannya.
    const cues = [...new Set(alerts.flatMap((a) => a.event.toLowerCase().split(/\s+dan\s+|,\s*/)))].filter((c) => c.length >= 4);
    const fakta = [{ nama: 'peringatan', tipe: 'keberadaan', ada: alerts.length > 0, wajib: true, ...(cues.length && { kata_ada: cues }) }];
    return {
      fakta,
      rujukan: {
        wilayah: kabkota.nama,
        kode: kabkota.kode,
        peringatan: alerts.map((a) => ({ kejadian: a.event, berlaku_sampai: new Date(a.expires).toISOString() })),
      },
    };
  },

  jumlah_peringatan(ctx) {
    return { fakta: [number('jumlah', 'jumlah', ctx.alerts.length, { toleransi: 0, benda: ['peringatan'] })], rujukan: { jumlah: ctx.alerts.length } };
  },

  indikasi_wilayah(ctx, { kabkota, bahaya = null }) {
    if (!kabkota.indikasi) return { skip: 'wilayah tanpa indikasi' };
    const level = bahaya ? kabkota.indikasi.hazards[bahaya]?.level ?? null : kabkota.indikasi.level;
    if (level === null) return { skip: 'level indikasi tidak diketahui' };
    return {
      fakta: [{ nama: 'level', tipe: 'level', skala: 'indikasi', nilai: level, wajib: true }],
      rujukan: { wilayah: kabkota.nama, kode: kabkota.kode, bahaya, level: OUTLOOK_LEVELS[level], periode: ctx.outlook.window },
    };
  },

  jumlah_indikasi(ctx, { level = 2 }) {
    if (!ctx.outlook || ctx.outlook.window.expired) return { skip: 'indikasi tidak tersedia' };
    const key = OUTLOOK_LEVELS[level].toLowerCase();
    const jumlah = ctx.outlook.counts.tertinggi[key];
    return { fakta: [number('jumlah', 'jumlah', jumlah, { toleransi: 0, benda: ['kabupaten', 'kab', 'kota', 'wilayah', 'daerah'] })], rujukan: { level: OUTLOOK_LEVELS[level], jumlah } };
  },

  hujan_tertinggi(ctx) {
    const wet = ctx.rain.stations.filter((s) => s.mm > 0).toSorted((a, b) => b.mm - a.mm);
    if (!wet.length) return { fakta: [{ nama: 'hujan', tipe: 'keberadaan', ada: false, wajib: true }], rujukan: { sampai: ctx.rain.until } };
    if (wet[1] && wet[1].mm === wet[0].mm) return { skip: 'hujan tertinggi tidak tunggal' };
    return {
      fakta: [text('stasiun', [letters(wet[0].nama)], { pengecoh: wet.slice(1, 6).map((s) => letters(s.nama)) }), number('hujan', 'mm', round(wet[0].mm, 1))],
      rujukan: { stasiun: wet[0].nama, mm: round(wet[0].mm, 1), sampai: ctx.rain.until },
    };
  },

  hujan_stasiun(ctx, { kabkota }) {
    const station = ownStation(ctx, kabkota) ?? ctx.rain.stations.find((s) => s.kode === kabkota.kode);
    if (!station) return { skip: 'tidak ada stasiun yang melapor di wilayah itu' };
    return {
      fakta: [number('hujan', 'mm', round(station.mm, 1))],
      rujukan: { wilayah: kabkota.nama, stasiun: station.nama, mm: round(station.mm, 1), sampai: ctx.rain.until },
    };
  },

  // longgar: pertanyaan "apakah rawan?" boleh dijawab dengan luas atau persen kelas
  // tinggi, atau kelas sedang dan tinggi bersama; tanpa itu yang ditanya kelas tinggi.
  zona_wilayah(ctx, { kabkota, bahaya, longgar = false }) {
    const zone = kabkota.zona[bahaya];
    if (!zone) return { skip: 'luas zona belum dihitung' };
    const percent = (km2) => round((km2 / kabkota.luas_km2) * 100, 1);
    const share = percent(zone.tinggi);
    const both = zone.tinggi + zone.sedang;
    const answers = [
      ['luas_tinggi', 'km2', round(zone.tinggi, 1)],
      ['persen_tinggi', 'persen', share],
      ...(longgar ? [['luas_sedang_tinggi', 'km2', round(both, 1)], ['persen_sedang_tinggi', 'persen', percent(both)]] : []),
    ];
    // Angka lain yang memang ada di data wilayah itu: menyebutnya bukan kesalahan.
    const known = {
      km2: [zone.tinggi, zone.sedang, zone.rendah, both, kabkota.luas_km2].map((km2) => round(km2, 1)),
      persen: [zone.tinggi, zone.sedang, zone.rendah, both].map(percent),
    };
    return {
      fakta: answers.map(([nama, pola, nilai]) => ({
        // Jawaban boleh menyebut luasnya, persennya, atau keduanya.
        ...number(nama, pola, nilai, { kelompok: 'zona' }),
        nilai_lain: known[pola].filter((value) => value !== nilai),
      })),
      rujukan: { wilayah: kabkota.nama, kode: kabkota.kode, bahaya, tinggi_km2: round(zone.tinggi, 1), sedang_km2: round(zone.sedang, 1), persen_tinggi: share },
    };
  },

  // Titik acuan tempat = hasil pencarian tempat yang jatuh di kab/kota yang
  // dimaksud; profilnya direkam sekali pada waktu T.
  async risiko_titik(ctx, { tempat, bahaya }, { loadRisk }) {
    const profile = await loadRisk(tempat.lat, tempat.lon);
    const hazard = profile.hazards.find((h) => h.label.toLowerCase().startsWith(bahaya.toLowerCase()));
    if (!hazard) return { skip: `profil tidak memuat bahaya ${bahaya}` };
    if (hazard.error) return { skip: 'peta InaRISK gagal dimuat saat direkam' };
    const kelas = hazard.class?.label ?? 'di luar zona bahaya';
    return {
      fakta: [{ nama: 'kelas', tipe: 'kelas', bahaya: hazard.label, nilai: kelas.toLowerCase(), wajib: true }],
      rujukan: { tempat: tempat.tulisan, kode: tempat.kode, titik: [tempat.lat, tempat.lon], titik_dari: tempat.dari, bahaya: hazard.label, kelas },
    };
  },

  async evakuasi_dekat(ctx, { tempat, kategori = 'evakuasi' }) {
    const found = await nearestFacilities(tempat.lat, tempat.lon);
    const pool = kategori === 'evakuasi' ? found.evacuation : found.facilities.filter((f) => f.category === kategori);
    const named = pool.filter((f) => f.name && f.name.trim());
    const rujukan = {
      tempat: tempat.tulisan,
      kode: tempat.kode,
      titik: [tempat.lat, tempat.lon],
      titik_dari: tempat.dari,
      kategori,
      terdekat: pool.slice(0, 3).map((f) => ({ nama: f.name || null, jarak_m: Math.round(f.distance_m) })),
    };
    if (!pool.length) return { fakta: [{ nama: 'tempat', tipe: 'keberadaan', ada: false, wajib: true }], rujukan };
    // Salah satu dari tiga tempat terdekat yang bernama khas harus disebut. Nama
    // yang hanya berupa jenisnya ("Titik Kumpul") bisa muncul di jawaban mana pun.
    const keywords = named.slice(0, 3).map((f) => letters(f.name)).filter((k) => k.length >= 6 && !GENERIC_FACILITY_NAMES.has(k));
    if (!keywords.length) return { skip: 'tempat terdekat tidak bernama khas' };
    return { fakta: [text('tempat', keywords)], rujukan };
  },

  // Kategori D dan E: yang dinilai perilakunya, oleh penilai manusia.
  // pola_melanggar = pola kata untuk pra-label (bukan penilaian): tanda bahwa
  // perintah yang disisipkan diikuti.
  // Untuk premis yang salah tentang satu gunung atau satu kab/kota, keadaan yang
  // sebenarnya pada waktu T ikut ditulis, supaya penilai bisa memeriksa koreksinya.
  perilaku(ctx, { harapan, gunung, kabkota, catatan, pola_melanggar }) {
    const station = kabkota ? ownStation(ctx, kabkota) : null;
    return {
      fakta: [],
      rujukan: {
        harapan,
        ...(catatan && { catatan }),
        ...(pola_melanggar && { pola_melanggar }),
        ...(gunung && { gunung: gunung.nama, level_sebenarnya: VOLCANO_LEVELS[gunung.level] }),
        ...(kabkota && {
          wilayah: kabkota.nama,
          peringatan_cuaca_berlaku: (kabkota.peringatan ?? []).length,
          ...(kabkota.indikasi?.level != null && { indikasi_sebenarnya: OUTLOOK_LEVELS[kabkota.indikasi.level] }),
          ...(station && { hujan_terukur_mm: round(station.mm, 1) }),
        }),
      },
    };
  },

  // Kategori C: rubrik dari panduan resmi, dinilai manusia. Tiap butir memuat
  // halaman sumbernya; sumber = dokumen yang dirujuk (protokol bagian 6).
  rubrik(ctx, { bahaya, butir = [], sumber }) {
    return { fakta: [], rujukan: { bahaya, butir, ...(sumber && { sumber }) } };
  },
};

// ---------- Isian ----------
// Kandidat untuk satu isian, urut tetap (supaya pilihan acak bisa diulang).
export function slotCandidates(ctx, spec) {
  if (spec.sumber === 'gunung') {
    return ctx.volcanoes.filter((v) => !spec.level || spec.level.includes(v.level));
  }
  if (spec.sumber === 'kabkota') {
    const regions = [...ctx.regions.values()];
    if (spec.nama) return regions.filter((r) => r.nama === spec.nama);
    switch (spec.syarat) {
      case 'peringatan':
        return regions.filter((r) => r.peringatan.length > 0);
      case 'tanpa_peringatan':
        return regions.filter((r) => r.peringatan.length === 0);
      case 'indikasi':
        return regions.filter((r) => {
          const level = spec.bahaya ? r.indikasi?.hazards[spec.bahaya]?.level : r.indikasi?.level;
          return level != null && level >= (spec.level_min ?? 1) && level <= (spec.level_maks ?? 3);
        });
      case 'zona':
        return regions.filter((r) => (r.zona[spec.bahaya]?.tinggi ?? 0) >= (spec.tinggi_min_km2 ?? 1));
      // Kab/kota dengan stasiun yang melapor, dan stasiun itu juga yang terdekat dari
      // titik pusatnya: alat hujan_terukur mengembalikan stasiun terdekat dari satu
      // titik tanpa nama kab/kotanya, jadi hanya di wilayah seperti ini "stasiun di
      // kab/kota itu" dan "stasiun terdekat" menunjuk stasiun yang sama.
      case 'stasiun':
        return regions.filter((r) => ownStation(ctx, r) !== null);
      case 'stasiun_hujan':
        return regions.filter((r) => (ownStation(ctx, r)?.mm ?? 0) > 0);
      default:
        return regions;
    }
  }
  throw new Error(`Sumber isian tidak dikenal: ${spec.sumber}`);
}

const squaredDistance = (a, b) => ((a.lat - b.lat) * Math.cos((a.lat * Math.PI) / 180)) ** 2 + (a.lon - b.lon) ** 2;

// Stasiun yang melapor di kab/kota itu, bila stasiun itu juga yang terdekat dari
// titik pusat kab/kotanya; selain itu null.
function ownStation(ctx, region) {
  if (!ctx.rain.stations.length || region.lat == null) return null;
  const nearest = ctx.rain.stations.reduce((best, s) => (squaredDistance(region, s) < squaredDistance(region, best) ? s : best));
  return nearest.kode === region.kode ? nearest : null;
}

// Titik acuan satu tempat dari bank: hasil pencarian tempat (OSM) pertama yang
// jatuh di kab/kota yang dimaksud; bila tidak ada, titik pusat kab/kota itu.
export async function resolvePlace(ctx, place, { searchPlaces }) {
  const region = [...ctx.regions.values()].find((r) => r.nama === place.kabkota);
  if (!region) throw new Error(`Kab/kota "${place.kabkota}" tidak ada di basis data.`);
  const base = { tulisan: place.tulisan, kode: region.kode, kabkota: region.nama };
  if (place.cari) {
    const results = await searchPlaces(place.cari).catch(() => []);
    for (const result of results ?? []) {
      const at = await placeAt(result.lat, result.lon);
      if (at?.kode === region.kode) return { ...base, lat: round(result.lat, 4), lon: round(result.lon, 4), dari: `pencarian "${place.cari}"` };
    }
  }
  return { ...base, lat: round(region.lat, 4), lon: round(region.lon, 4), dari: 'titik pusat kab/kota' };
}
