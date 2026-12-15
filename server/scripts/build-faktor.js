// Olah "Faktor Kerawanan Longsor" untuk satu atau beberapa kab/kota dan tulis hasilnya
// sebagai berkas statis untuk frontend (web/public/data/faktor/<kode>.json).
//
//   node scripts/build-faktor.js 32.04 32.73 13.71
//   node scripts/build-faktor.js 32.73 --langkah 0.001      (paksa langkah sel)
//   node scripts/build-faktor.js --poligon das.geojson --id das-kuranji --nama "DAS Kuranji" --sumber "…"
//
// Bentuk terakhir memakai batas kajian dari berkas GeoJSON (satu Polygon atau
// MultiPolygon, WGS84), mis. batas DAS resmi, sebagai ganti batas kab/kota. Cara
// hitungnya sama persis; --sumber wajib diisi asal dan izin pakai batas itu.
//
// Dijalankan di laptop pengembang, bukan di server produksi: lima parameter diambil
// dari sumbernya, dipotong di batas wilayah yang sama dengan Analisis Wilayah (tabel
// `wilayah`), dan diringkas pada satu grid analisis. Server produksi hanya menyajikan
// berkas jadinya. Basis data hanya dibaca.
//
//   hujan    BIG Satu Peta, lapisan 17 (poligon kelas curah hujan)
//   lahan    BIG Satu Peta, lapisan 0  (penutup lahan RBI)
//   geologi  BIG Satu Peta, lapisan 8  (peta geologi 1:100.000, 2018)
//   tanah    ISRIC SoilGrids, kelompok tanah WRB paling mungkin (WCS, ±250 m)
//   lereng   Terrain Tiles (SRTM), metode Horn, kelas dalam persen
//
// Cara hitung dan batas tafsirnya: docs/faktor-kerawanan-longsor.md.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';
import { pool, query } from '../src/db.js';
import { fetchBuffer, fetchJson } from '../src/lib/http.js';
import { elevasiUbin } from '../src/risk/medan-kelas.js';
import { buatPengambilUbin } from '../src/risk/medan-ubin.js';
import {
  KELAS_LERENG, bacaTiff16, buatGrid, bulatkan, isiPoligon, kelasLereng, kuartil, latSel, lerengHorn, lonSel, luasBaris,
  luasPerKode, meterPerPiksel, pikselX, pikselY, silang,
} from '../src/risk/faktor-grid.js';

export const VERSI_FAKTOR = 1;
const KELUARAN_BAWAAN = new URL('../../web/public/data/faktor/', import.meta.url);
const KSP = 'https://kspservices.big.go.id/satupeta/rest/services/PUBLIK/SUMBER_DAYA_ALAM_DAN_LINGKUNGAN/MapServer';
const WRB = 'https://maps.isric.org/mapserv?map=/map/wrb.map';
// Grid asli lapisan WRB (DescribeCoverage, 15 Desember 2026): pojok barat laut dan langkah.
const WRB_ASAL = { lon: -180, lat: 83.999167206, langkah: 0.00208333300000087 };
const WRB_NAMA = 'Acrisols Albeluvisols Alisols Andosols Arenosols Calcisols Cambisols Chernozems Cryosols Durisols Ferralsols Fluvisols Gleysols Gypsisols Histosols Kastanozems Leptosols Lixisols Luvisols Nitisols Phaeozems Planosols Plinthosols Podzols Regosols Solonchaks Solonetz Stagnosols Umbrisols Vertisols'.split(' ');
// Raster kelas InaRISK di basis data (scripts/seed-bahaya.js).
const RASTER = { barat: 94.9, utara: 6.1, sel: 0.005 };
const ZOOM_LERENG = 12;
const MAKS_UBIN = 140;
const KELAS_BAHAYA = [
  { kode: 3, id: 'tinggi' },
  { kode: 2, id: 'sedang' },
  { kode: 1, id: 'rendah' },
  { kode: 0, id: 'tanpa_kelas' },
];

const tulis = (...isi) => console.log(new Date().toISOString().slice(11, 19), ...isi);
const jeda = (ms) => new Promise((selesai) => setTimeout(selesai, ms));

async function serentak(daftar, batas, kerja) {
  const hasil = new Array(daftar.length);
  let berikut = 0;
  await Promise.all(Array.from({ length: Math.min(batas, daftar.length) }, async () => {
    while (berikut < daftar.length) {
      const n = berikut++;
      hasil[n] = await kerja(daftar[n], n);
    }
  }));
  return hasil;
}

async function ulangi(kerja, kali = 4) {
  for (let n = 1; ; n++) {
    try {
      return await kerja();
    } catch (err) {
      if (n >= kali) throw err;
      await jeda(1500 * n);
    }
  }
}

// ---------- Wilayah dan kelas InaRISK ----------
async function muatWilayah(kode) {
  const { rows } = await query(
    `SELECT w.kode, w.nama, w.tingkat, p.nama AS provinsi, ST_AsGeoJSON(w.geom, 7) AS geo,
            ST_Area(w.geom::geography) / 1e6 AS luas_km2, ST_NPoints(w.geom) AS titik, ST_NumGeometries(w.geom) AS bagian,
            md5(ST_AsBinary(w.geom)) AS sidik,
            ST_XMin(w.geom) AS barat, ST_YMin(w.geom) AS selatan, ST_XMax(w.geom) AS timur, ST_YMax(w.geom) AS utara
     FROM wilayah w LEFT JOIN wilayah p ON p.kode = w.induk_kode
     WHERE w.kode = $1 AND w.tingkat <> 'provinsi'`,
    [kode],
  );
  if (!rows.length) throw new Error(`wilayah ${kode} tidak ada di basis data`);
  const w = rows[0];
  return { ...w, luas_km2: Number(w.luas_km2), geometri: JSON.parse(w.geo), kotak: [w.barat, w.selatan, w.timur, w.utara].map(Number) };
}

// Batas kajian dari berkas GeoJSON. Luas geodesik, jumlah titik, dan sidiknya dihitung
// PostGIS dari geometri yang sama, supaya sebanding dengan batas dari tabel wilayah.
async function muatPoligon({ berkas, id, nama, sumber }) {
  const doc = JSON.parse(await readFile(berkas, 'utf8'));
  const geometri = doc.type === 'FeatureCollection' ? doc.features?.[0]?.geometry : doc.type === 'Feature' ? doc.geometry : doc;
  if (!['Polygon', 'MultiPolygon'].includes(geometri?.type)) throw new Error('berkas poligon harus berisi satu Polygon atau MultiPolygon');
  const { rows } = await query(
    `SELECT ST_IsValid(g) AS sah, ST_Area(g::geography) / 1e6 AS luas_km2, ST_NPoints(g) AS titik, ST_NumGeometries(g) AS bagian, md5(ST_AsBinary(g)) AS sidik,
            ST_XMin(g) AS barat, ST_YMin(g) AS selatan, ST_XMax(g) AS timur, ST_YMax(g) AS utara
     FROM (SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) AS g) AS t`,
    [JSON.stringify(geometri)],
  );
  const w = rows[0];
  if (!w.sah) throw new Error('geometri poligon tidak sah (ST_IsValid)');
  return { ...w, kode: id, nama, tingkat: 'kajian', provinsi: null, sumber_batas: sumber, luas_km2: Number(w.luas_km2), geometri, kotak: [w.barat, w.selatan, w.timur, w.utara].map(Number) };
}

// Kelas InaRISK (longsor, banjir) tiap sel analisis: nilai sel raster 0,005° yang
// memuat pusat sel analisis (tetangga terdekat; kelas tidak pernah dirata-ratakan).
async function muatKelasBahaya(grid) {
  const { rows } = await query(
    `SELECT r.hazard, (pc).val::int AS v, ST_X((pc).geom) AS x, ST_Y((pc).geom) AS y
     FROM bahaya_raster r CROSS JOIN LATERAL ST_PixelAsCentroids(r.rast, 1) AS pc
     WHERE ST_Intersects(ST_ConvexHull(r.rast), ST_MakeEnvelope($1, $2, $3, $4, 4326))
       AND ST_X((pc).geom) BETWEEN $1 AND $3 AND ST_Y((pc).geom) BETWEEN $2 AND $4`,
    [grid.barat - RASTER.sel, grid.selatan - RASTER.sel, grid.timur + RASTER.sel, grid.utara + RASTER.sel],
  );
  const peta = { longsor: new Map(), banjir: new Map() };
  for (const baris of rows) {
    const kolom = Math.round((Number(baris.x) - RASTER.barat) / RASTER.sel - 0.5);
    const lajur = Math.round((RASTER.utara - Number(baris.y)) / RASTER.sel - 0.5);
    peta[baris.hazard]?.set(lajur * 100000 + kolom, baris.v);
  }
  const hasil = {};
  for (const id of Object.keys(peta)) {
    const sel = new Uint8Array(grid.lebar * grid.tinggi);
    for (let j = 0; j < grid.tinggi; j++) {
      const lajur = Math.floor((RASTER.utara - latSel(grid, j)) / RASTER.sel + 1e-9);
      for (let i = 0; i < grid.lebar; i++) {
        const kolom = Math.floor((lonSel(grid, i) - RASTER.barat) / RASTER.sel + 1e-9);
        sel[j * grid.lebar + i] = peta[id].get(lajur * 100000 + kolom) ?? 0;
      }
    }
    hasil[id] = sel;
  }
  return hasil;
}

// ---------- Satu Peta (poligon) ----------
// Halaman diambil menurut nomor objek (bukan offset): kueri spasial ArcGIS bisa
// mengulang baris di tepi halaman. Kotak besar dipecah supaya bisa diambil serentak;
// objek yang muncul di dua kotak hanya disimpan sekali (nomor objeknya sama).
async function ambilFitur(lapis, kotak, { oid, kolom, pecah = 1, offset }) {
  const [barat, selatan, timur, utara] = kotak;
  const kotakKecil = [];
  for (let a = 0; a < pecah; a++) {
    for (let b = 0; b < pecah; b++) {
      kotakKecil.push([
        barat + ((timur - barat) * a) / pecah, selatan + ((utara - selatan) * b) / pecah,
        barat + ((timur - barat) * (a + 1)) / pecah, selatan + ((utara - selatan) * (b + 1)) / pecah,
      ]);
    }
  }
  const terlihat = new Set();
  const fitur = [];
  let halaman = 0;
  let berulang = 0;
  await serentak(kotakKecil, 4, async (kecil) => {
    let terakhir = -1;
    for (;;) {
      const url = `${KSP}/${lapis}/query?${new URLSearchParams({
        f: 'geojson', where: `${oid} > ${terakhir}`, geometry: kecil.join(','), inSR: '4326', geometryType: 'esriGeometryEnvelope',
        spatialRel: 'esriSpatialRelIntersects', outSR: '4326', outFields: [oid, ...kolom].join(','), returnGeometry: 'true',
        orderByFields: `${oid} ASC`, resultRecordCount: '1000', geometryPrecision: '6', maxAllowableOffset: String(offset),
      })}`;
      const doc = await ulangi(() => fetchJson(url, { timeoutMs: 90_000 }));
      if (doc.error || !Array.isArray(doc.features)) throw new Error(`Satu Peta lapisan ${lapis}: jawaban tidak terbaca (${JSON.stringify(doc.error ?? {}).slice(0, 120)})`);
      halaman++;
      if (!doc.features.length) break;
      for (const f of doc.features) {
        const id = f.properties?.[oid] ?? f.id;
        if (!Number.isSafeInteger(id)) throw new Error(`Satu Peta lapisan ${lapis}: objek tanpa nomor`);
        if (id > terakhir) terakhir = id;
        if (terlihat.has(id)) berulang++;
        else {
          terlihat.add(id);
          fitur.push(f);
        }
      }
    }
  });
  return { fitur, halaman, berulang };
}

// Penutup lahan: kelompok tampilan dari nama kategori sumber (kata kunci, urutan
// menentukan). Ini alat baca legenda, bukan klasifikasi ulang: tabel tetap memuat
// kategori sumber apa adanya.
const KELOMPOK_LAHAN = [
  ['hutan', /hutan/i],
  ['terbuka', /tanah kosong|gundul|pasir|lahan terbuka|tambang|galian|cadas|hamparan|beting|gosong/i],
  ['air', /danau|situ\b|sungai|waduk|empang|tambak|rawa|kolam|perairan|laut|telaga|embung|bendungan|penggaraman|saluran|irigasi|drainase|kanal|air /i],
  ['semak', /semak|belukar|padang rumput|alang|vegetasi non|savana|herba|rumput/i],
  ['pertanian', /sawah|ladang|tegalan|kebun|perkebunan|tanaman|pertanian/i],
  ['terbangun', /permukiman|pemukiman|bangunan|gedung|industri|perdagangan|pendidikan|peribadatan|perkantoran|bandar|pelabuhan|terminal|stasiun|pasar|rumah|kesehatan|makam|olahraga|lapangan|jalan|kantor|pariwisata|rekreasi|militer|listrik|energi|sosial|fasilitas|pabrik|gudang|transportasi|parkir|niaga|hotel|wisata|pertahanan|telekomunikasi|pemerintahan|kegiatan|taman|menara|tugu|landas|dermaga|kilang|peternakan|tempat|masjid|gereja|pura\b|vihara|klenteng|taxiway|apron|puskesmas|arena|golf|sekolah|kampus|stadion|spbu|pembangkit|gardu/i],
];
const kelompokLahan = (nama) => KELOMPOK_LAHAN.find(([, pola]) => pola.test(nama))?.[0] ?? 'lainnya';

const bersih = (v) => {
  const s = String(v ?? '').trim();
  return s && s !== '-' ? s : '';
};

const LAPIS_VEKTOR = {
  hujan: {
    lapis: 17, oid: 'objectid', kolom: ['crhhjn', 'metadata'],
    label: (p) => bersih(p.crhhjn).replace(/\s+/g, ' '),
    atribut: () => null,
  },
  lahan: {
    lapis: 0, oid: 'OBJECTID', kolom: ['REMARK', 'METADATA'], pecah: 3,
    label: (p) => bersih(p.REMARK),
    atribut: (p) => ({ kelompok: kelompokLahan(bersih(p.REMARK)) }),
  },
  geologi: {
    lapis: 8, oid: 'objectid_1', kolom: ['simobj', 'namobj', 'umurobj', 'remark', 'metadata'],
    label: (p) => [bersih(p.simobj), bersih(p.remark) || bersih(p.namobj)].filter(Boolean).join(' · '),
    atribut: (p) => ({ simbol: bersih(p.simobj) || null, nama: bersih(p.remark) || null, nama_en: bersih(p.namobj) || null, umur: bersih(p.umurobj) || null }),
  },
};

async function olahVektor(id, grid, topeng) {
  const atur = LAPIS_VEKTOR[id];
  const mulai = Date.now();
  const { fitur, halaman, berulang } = await ambilFitur(atur.lapis, [grid.barat, grid.selatan, grid.timur, grid.utara], {
    oid: atur.oid, kolom: atur.kolom, pecah: atur.pecah ?? 1, offset: grid.langkah / 4,
  });
  // Urutan tetap (nomor objek), supaya dua kali olah memberi hasil yang sama bila ada
  // poligon sumber yang bertumpang tindih.
  fitur.sort((a, b) => (a.properties[atur.oid] ?? a.id) - (b.properties[atur.oid] ?? b.id));
  const sel = new Uint8Array(grid.lebar * grid.tinggi);
  const kode = new Map();
  const kelas = [];
  const metadata = new Map();
  const hitung = { diisi: 0, tumpang: 0 };
  let tanpaLabel = 0;
  for (const f of fitur) {
    const p = f.properties ?? {};
    const label = atur.label(p);
    if (!label) {
      tanpaLabel++;
      continue;
    }
    if (!kode.has(label)) {
      if (kelas.length >= 255) throw new Error(`${id}: lebih dari 255 kategori`);
      kelas.push({ kode: kelas.length + 1, label, ...(atur.atribut(p) ?? {}) });
      kode.set(label, kelas.length);
    }
    const meta = bersih(p.metadata ?? p.METADATA);
    if (meta) metadata.set(meta, (metadata.get(meta) ?? 0) + 1);
    isiPoligon(grid, sel, f.geometry, kode.get(label), hitung);
  }
  for (let p = 0; p < sel.length; p++) if (!topeng[p]) sel[p] = 0;
  tulis(`  ${id}: ${fitur.length} objek, ${halaman} halaman, ${berulang} berulang, ${kelas.length} kategori, ${((Date.now() - mulai) / 1000).toFixed(1)} s`);
  return {
    sel, kelas,
    catatan: {
      objek: fitur.length, halaman, objek_berulang_dibuang: berulang, objek_tanpa_label: tanpaLabel, sel_ditimpa: hitung.tumpang,
      metadata: [...metadata].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([nama, jumlah]) => ({ nama, objek: jumlah })),
    },
  };
}

// ---------- SoilGrids WRB (raster kategori) ----------
// Diminta tepat pada grid asli layanannya (tanpa resampling di server), lalu tiap sel
// analisis mengambil nilai sel sumber yang memuat pusatnya.
async function olahTanah(grid, topeng) {
  const d = WRB_ASAL.langkah;
  const k0 = Math.floor((grid.barat - WRB_ASAL.lon) / d) - 1;
  const k1 = Math.ceil((grid.timur - WRB_ASAL.lon) / d) + 1;
  const b0 = Math.floor((WRB_ASAL.lat - grid.utara) / d) - 1;
  const b1 = Math.ceil((WRB_ASAL.lat - grid.selatan) / d) + 1;
  const kotak = [WRB_ASAL.lon + k0 * d, WRB_ASAL.lat - b1 * d, WRB_ASAL.lon + k1 * d, WRB_ASAL.lat - b0 * d];
  const url = `${WRB}&${new URLSearchParams({
    SERVICE: 'WCS', VERSION: '1.0.0', REQUEST: 'GetCoverage', COVERAGE: 'MostProbable', CRS: 'EPSG:4326',
    BBOX: kotak.join(','), WIDTH: String(k1 - k0), HEIGHT: String(b1 - b0), FORMAT: 'GEOTIFF_INT16',
  })}`;
  const tiff = bacaTiff16(await ulangi(() => fetchBuffer(url, { timeoutMs: 90_000 })));
  if (tiff.lebar !== k1 - k0 || tiff.tinggi !== b1 - b0) throw new Error(`tanah: ukuran jawaban ${tiff.lebar} × ${tiff.tinggi}, diminta ${k1 - k0} × ${b1 - b0}`);
  const sel = new Uint8Array(grid.lebar * grid.tinggi);
  for (let j = 0; j < grid.tinggi; j++) {
    const baris = Math.floor((kotak[3] - latSel(grid, j)) / d);
    for (let i = 0; i < grid.lebar; i++) {
      const p = j * grid.lebar + i;
      if (!topeng[p]) continue;
      const kolom = Math.floor((lonSel(grid, i) - kotak[0]) / d);
      const v = tiff.data[baris * tiff.lebar + kolom];
      sel[p] = v >= 0 && v < WRB_NAMA.length ? v + 1 : 0;
    }
  }
  tulis(`  tanah: ${tiff.lebar} × ${tiff.tinggi} sel sumber`);
  return { sel, kelas: WRB_NAMA.map((label, n) => ({ kode: n + 1, label })), catatan: { sel_sumber: [tiff.lebar, tiff.tinggi], langkah_sumber_derajat: d } };
}

// ---------- Lereng (DEM) ----------
async function olahLereng(grid, topeng) {
  let zoom = ZOOM_LERENG;
  let x0, x1, y0, y1;
  for (; zoom >= 8; zoom--) {
    x0 = Math.floor(pikselX(grid.barat, zoom) / 256 - 0.01);
    x1 = Math.floor(pikselX(grid.timur, zoom) / 256 + 0.01);
    y0 = Math.floor(pikselY(grid.utara, zoom) / 256 - 0.01);
    y1 = Math.floor(pikselY(grid.selatan, zoom) / 256 + 0.01);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) <= MAKS_UBIN) break;
  }
  const kolom = x1 - x0 + 1;
  const baris = y1 - y0 + 1;
  const lebar = kolom * 256;
  const tinggi = baris * 256;
  const elevasi = new Float32Array(lebar * tinggi);
  const ambil = buatPengambilUbin();
  const alamat = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) alamat.push([x, y]);
  await serentak(alamat, 6, async ([x, y]) => {
    const ubin = elevasiUbin(await ulangi(() => ambil(zoom, x, y)));
    for (let r = 0; r < 256; r++) elevasi.set(ubin.subarray(r * 256, r * 256 + 256), ((y - y0) * 256 + r) * lebar + (x - x0) * 256);
  });
  const sel = new Uint8Array(grid.lebar * grid.tinggi);
  const persen = [];
  const tinggiDalam = [];
  const z = new Float64Array(9);
  for (let j = 0; j < grid.tinggi; j++) {
    const lat = latSel(grid, j);
    const jarak = meterPerPiksel(lat, zoom);
    const py = Math.floor(pikselY(lat, zoom)) - y0 * 256;
    for (let i = 0; i < grid.lebar; i++) {
      const p = j * grid.lebar + i;
      if (!topeng[p]) continue;
      const px = Math.floor(pikselX(lonSel(grid, i), zoom)) - x0 * 256;
      if (px < 1 || py < 1 || px >= lebar - 1 || py >= tinggi - 1) continue;
      for (let dy = -1, n = 0; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) z[n++] = elevasi[(py + dy) * lebar + px + dx];
      const s = lerengHorn(z, jarak);
      sel[p] = kelasLereng(s);
      persen.push(s);
      tinggiDalam.push(z[4]);
    }
  }
  const tengah = (grid.utara + grid.selatan) / 2;
  tulis(`  lereng: zoom ${zoom}, ${alamat.length} ubin, piksel ±${Math.round(meterPerPiksel(tengah, zoom))} m`);
  return {
    sel,
    kelas: KELAS_LERENG.map(({ kode, label, bawah, atas }) => ({ kode, label, bawah_persen: bawah, atas_persen: atas })),
    catatan: { zoom, ubin: alamat.length, piksel_m: bulatkan(meterPerPiksel(tengah, zoom), 1) },
    medan: { lereng_persen: ringkas(kuartil(persen), 1), elevasi_m: ringkas(kuartil(tinggiDalam), 0), sel: persen.length },
  };
}

const ringkas = (q, digit) => (q ? Object.fromEntries(Object.entries(q).map(([k, v]) => [k, bulatkan(v, digit)])) : null);

// ---------- Susun satu wilayah ----------
const SUMBER = {
  hujan: {
    lembaga: 'Badan Informasi Geospasial, Satu Peta (Sekretariat Kebijakan Satu Peta)', produk: 'Peta Curah Hujan (poligon kelas, selang 500 mm)',
    layanan: `${KSP}/17`, satuan: 'mm', periode: null, skala: null,
    catatan: 'Layanan tidak mencantumkan periode pengamatan, sumber, maupun skala (kolom metadata berisi "-"). Kelasnya ditampilkan apa adanya dan tidak disebut hujan tahunan.',
  },
  lahan: {
    lembaga: 'Badan Informasi Geospasial, Satu Peta', produk: 'Peta Penutup Lahan (Rupabumi Indonesia)', layanan: `${KSP}/0`, satuan: null, periode: null, skala: null,
    catatan: 'Kategori penutup lahan RBI apa adanya. Penutup lahan adalah apa yang menutupi permukaan; itu bukan peta penggunaan lahan, dan tahun pengamatannya tidak tercantum di layanan.',
  },
  geologi: {
    lembaga: 'Badan Geologi (Kementerian ESDM) melalui Satu Peta', produk: 'Peta Geologi Indonesia skala 1:100.000', layanan: `${KSP}/8`, satuan: null, periode: '2018', skala: '1:100.000',
    catatan: 'Satuan geologi ditampilkan dengan simbol dan namanya di peta sumber. Satuan tidak disederhanakan menjadi tipe batuan atau skor.',
  },
  tanah: {
    lembaga: 'ISRIC – World Soil Information', produk: 'SoilGrids 2.0, kelompok tanah WRB paling mungkin (MostProbable)', layanan: 'https://maps.isric.org/mapserv?map=/map/wrb.map', satuan: null,
    periode: null, skala: 'sel 0,00208° (±230 m)', lisensi: 'CC BY 4.0',
    catatan: 'Hasil pemodelan global dari profil tanah dan kovariat lingkungan, bukan peta tanah hasil survei setempat. Kelompok WRB tidak dipadankan dengan nama tanah Indonesia.',
  },
  lereng: {
    lembaga: 'Terrain Tiles (Mapzen, AWS Open Data); di Indonesia dari SRTM (NASA, USGS)', produk: 'Elevasi Terrarium', layanan: 'https://registry.opendata.aws/terrain-tiles/', satuan: '%',
    periode: 'SRTM, Februari 2000', skala: null,
    catatan: 'Lereng dihitung SIGAP dengan metode Horn (jendela 3 × 3 piksel) dan dinyatakan dalam persen (100 × beda tinggi ÷ jarak mendatar). SRTM adalah model permukaan: bangunan dan tajuk pohon ikut terukur.',
  },
};
const NAMA = { hujan: 'Curah hujan', lahan: 'Penutup lahan', geologi: 'Geologi', tanah: 'Kelompok tanah', lereng: 'Kemiringan lereng' };
const URUT = { hujan: 'berurut', lahan: 'kategori', geologi: 'kategori', tanah: 'kategori', lereng: 'berurut' };
const angkaAwal = (label) => Number(String(label).replace(/\./g, '').match(/\d+/)?.[0] ?? Infinity);

function susunFaktor(id, hasil, grid, topeng, luas, bahaya) {
  const { hasil: perKode, dalamKm2 } = luasPerKode(grid, hasil.sel, topeng, luas);
  const tabel = silang(grid, hasil.sel, bahaya, topeng, luas);
  let kelas = hasil.kelas
    .filter((k) => perKode.has(k.kode))
    .map((k) => {
      const { sel, km2 } = perKode.get(k.kode);
      return {
        ...k, sel, km2: bulatkan(km2, 4), persen: bulatkan((100 * km2) / dalamKm2, 3),
        // Luas kelas ini di tiap kelas bahaya longsor InaRISK (tinggi, sedang, rendah, tanpa kelas).
        silang: KELAS_BAHAYA.map((b) => bulatkan(tabel.get(k.kode * 256 + b.kode) ?? 0, 4)),
      };
    });
  if (URUT[id] === 'berurut') kelas.sort((a, b) => (id === 'hujan' ? angkaAwal(a.label) - angkaAwal(b.label) : a.kode - b.kode));
  else kelas.sort((a, b) => b.km2 - a.km2);
  const kosong = perKode.get(0) ?? { sel: 0, km2: 0 };
  const dominan = kelas.reduce((a, b) => (b.km2 > (a?.km2 ?? -1) ? b : a), null);
  return {
    id, nama: NAMA[id], jenis: URUT[id], status: 'ok', sumber: SUMBER[id], catatan_olah: hasil.catatan,
    kelas,
    tanpa_data: { sel: kosong.sel, km2: bulatkan(kosong.km2, 4), persen: bulatkan((100 * kosong.km2) / dalamKm2, 3), silang: KELAS_BAHAYA.map((b) => bulatkan(tabel.get(b.kode) ?? 0, 4)) },
    dominan: dominan?.kode ?? null,
    data: deflateSync(Buffer.from(hasil.sel.buffer, hasil.sel.byteOffset, hasil.sel.byteLength), { level: 9 }).toString('base64'),
  };
}

async function olah(kode, langkah, { poligon = null, keluaran = KELUARAN_BAWAAN } = {}) {
  const mulai = Date.now();
  const w = poligon ? await muatPoligon(poligon) : await muatWilayah(kode);
  const grid = buatGrid(w.kotak, langkah);
  tulis(`${kode} ${w.nama}: grid ${grid.lebar} × ${grid.tinggi}, sel ${grid.langkah}°`);
  const luas = luasBaris(grid);
  const topeng = new Uint8Array(grid.lebar * grid.tinggi);
  isiPoligon(grid, topeng, w.geometri, 1);
  const { dalam, dalamKm2 } = luasPerKode(grid, topeng, topeng, luas);
  if (!dalam) throw new Error(`${kode}: tidak ada sel analisis di dalam batas`);
  const bahaya = await muatKelasBahaya(grid);
  for (const sel of Object.values(bahaya)) for (let p = 0; p < sel.length; p++) if (!topeng[p]) sel[p] = 0;

  const faktor = [];
  const medan = {};
  for (const id of ['hujan', 'lahan', 'geologi', 'tanah', 'lereng']) {
    try {
      const hasil = id === 'tanah' ? await olahTanah(grid, topeng) : id === 'lereng' ? await olahLereng(grid, topeng) : await olahVektor(id, grid, topeng);
      if (hasil.medan) Object.assign(medan, hasil.medan);
      faktor.push(susunFaktor(id, hasil, grid, topeng, luas, bahaya.longsor));
    } catch (err) {
      // Satu sumber yang gagal tidak menggagalkan wilayahnya: parameter itu ditulis
      // "gagal" beserta sebabnya, dan antarmuka menampilkannya begitu.
      tulis(`  ${id}: GAGAL (${err.message})`);
      faktor.push({ id, nama: NAMA[id], jenis: URUT[id], status: 'gagal', sebab: String(err.message).slice(0, 200), sumber: SUMBER[id] });
    }
  }

  const ringkasBahaya = (sel) => {
    const { hasil } = luasPerKode(grid, sel, topeng, luas);
    return KELAS_BAHAYA.map((b) => ({ ...b, sel: hasil.get(b.kode)?.sel ?? 0, km2: bulatkan(hasil.get(b.kode)?.km2 ?? 0, 4), persen: bulatkan((100 * (hasil.get(b.kode)?.km2 ?? 0)) / dalamKm2, 3) }));
  };
  const tengah = (grid.utara + grid.selatan) / 2;
  const hasilTulis = {
    versi: VERSI_FAKTOR,
    kode: w.kode, nama: w.nama, provinsi: w.provinsi, dibuat: new Date().toISOString(),
    batas: {
      sumber: w.sumber_batas ?? 'Batas kab/kota di basis data SIGAP (sama dengan Analisis Wilayah)', jenis: w.tingkat === 'kajian' ? 'kajian' : 'administrasi', luas_geodesik_km2: bulatkan(w.luas_km2, 4), titik: w.titik, bagian: w.bagian, sidik: w.sidik,
      geometri: w.geometri,
    },
    grid: {
      langkah_derajat: grid.langkah, i0: grid.i0, j1: grid.j1, lebar: grid.lebar, tinggi: grid.tinggi,
      barat: bulatkan(grid.barat, 7), selatan: bulatkan(grid.selatan, 7), timur: bulatkan(grid.timur, 7), utara: bulatkan(grid.utara, 7),
      sel_m: [bulatkan(grid.langkah * 111320 * Math.cos((tengah * Math.PI) / 180), 1), bulatkan(grid.langkah * 110574, 1)],
      sel_dalam: dalam, luas_grid_km2: bulatkan(dalamKm2, 4), selisih_persen: bulatkan((100 * (dalamKm2 - w.luas_km2)) / w.luas_km2, 3),
      // Topeng wilayah: 1 = pusat sel di dalam batas kajian.
      topeng: deflateSync(Buffer.from(topeng), { level: 9 }).toString('base64'),
      luas_baris_km2: Array.from(luas, (v) => bulatkan(v, 8)),
    },
    bahaya: {
      sumber: 'Kelas bahaya InaRISK (BNPB) pada raster ±550 m di basis data SIGAP; tiap sel analisis mengambil kelas sel raster yang memuat pusatnya',
      kelas: { longsor: ringkasBahaya(bahaya.longsor), banjir: ringkasBahaya(bahaya.banjir) },
      data: { longsor: deflateSync(Buffer.from(bahaya.longsor), { level: 9 }).toString('base64') },
    },
    medan,
    faktor,
  };
  await mkdir(keluaran, { recursive: true });
  const berkas = new URL(`${kode}.json`, keluaran);
  const teks = `${JSON.stringify(hasilTulis)}\n`;
  await writeFile(berkas, teks);
  tulis(`${kode}: ${(teks.length / 1024).toFixed(0)} kB, sel dalam ${dalam}, luas grid ${dalamKm2.toFixed(2)} km² (geodesik ${w.luas_km2.toFixed(2)}), ${((Date.now() - mulai) / 1000).toFixed(1)} s`);
  return {
    kode: w.kode, nama: w.nama, provinsi: w.provinsi, jenis: w.tingkat === 'kajian' ? 'kajian' : 'administrasi', dibuat: hasilTulis.dibuat, kB: Math.round(teks.length / 1024),
    faktor: faktor.map((f) => ({ id: f.id, status: f.status })),
  };
}

async function tulisIndeks(baru, keluaran = KELUARAN_BAWAAN) {
  const berkas = new URL('indeks.json', keluaran);
  let lama = [];
  try {
    lama = JSON.parse(await readFile(berkas, 'utf8')).wilayah ?? [];
  } catch { /* indeks belum ada */ }
  const peta = new Map(lama.map((w) => [w.kode, w]));
  for (const w of baru) peta.set(w.kode, w);
  const wilayah = [...peta.values()].sort((a, b) => a.kode.localeCompare(b.kode));
  await writeFile(berkas, `${JSON.stringify({ versi: VERSI_FAKTOR, wilayah }, null, 1)}\n`);
}

const argumen = process.argv.slice(2);
const pilihan = (nama) => {
  const pada = argumen.indexOf(nama);
  return pada >= 0 ? argumen[pada + 1] : undefined;
};
const BERNILAI = ['--langkah', '--poligon', '--id', '--nama', '--sumber', '--keluaran'];
const langkah = pilihan('--langkah') ? Number(pilihan('--langkah')) : undefined;
const kodeDiminta = argumen.filter((a, n) => /^\d{2}\.\d{2}$/.test(a) && !BERNILAI.includes(argumen[n - 1]));
// --keluaran <folder>: tulis ke folder lain (uji coba), bukan ke web/public/data/faktor.
const keluaran = pilihan('--keluaran') ? pathToFileURL(`${path.resolve(pilihan('--keluaran'))}${path.sep}`) : KELUARAN_BAWAAN;
const poligon = pilihan('--poligon') ? { berkas: pilihan('--poligon'), id: pilihan('--id'), nama: pilihan('--nama'), sumber: pilihan('--sumber') } : null;
if (poligon && !(/^[a-z0-9-]{3,40}$/.test(poligon.id ?? '') && poligon.nama && poligon.sumber)) {
  console.error('Batas kajian dari berkas butuh --id (huruf kecil, angka, tanda hubung), --nama, dan --sumber (asal dan izin pakai batasnya).');
  process.exitCode = 1;
} else if (!kodeDiminta.length && !poligon) {
  console.error('Pakai: node scripts/build-faktor.js <kode> [<kode> ...] [--langkah 0.001]\n   atau: node scripts/build-faktor.js --poligon <berkas.geojson> --id <id> --nama "<nama>" --sumber "<asal batas>"');
  process.exitCode = 1;
} else {
  const selesai = [];
  try {
    for (const kode of kodeDiminta) selesai.push(await olah(kode, langkah, { keluaran }));
    if (poligon) selesai.push(await olah(poligon.id, langkah, { poligon, keluaran }));
    await tulisIndeks(selesai, keluaran);
  } finally {
    await pool.end();
  }
}
