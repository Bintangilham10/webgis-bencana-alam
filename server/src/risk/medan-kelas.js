// Ketinggian dan lereng tiap kelas bahaya di satu kab/kota: "kelas ini berada di medan
// seperti apa". Ini deskripsi, bukan model: tidak ada bobot, ambang, atau kelas baru.
//
// Satuan    sel raster kelas (0,005°) yang pusatnya di dalam wilayah. Titik pusatnya
//           dibangkitkan dari batas wilayah, bukan dari petak raster, karena petak yang
//           seluruhnya tanpa kelas dibuang saat seed: sel "tanpa kelas" di petak itu
//           tetap harus terhitung. Wilayah besar diambil contoh sistematis (tiap sel
//           ke-k ke timur dan ke utara) supaya jumlah sel dan ubin elevasinya kecil.
// Elevasi   Terrain Tiles (Mapzen/AWS), format Terrarium, sumber yang sama dengan
//           tampilan 3D. Satu zoom untuk semua wilayah, karena lereng bergantung pada
//           resolusi dan angka antarwilayah harus sebanding. Di Indonesia sumbernya
//           SRTM (model permukaan ±30 m); pada zoom 10 satu piksel ±153 m. Piksel laut
//           (elevasi negatif) dihitung 0 m.
// Lereng    metode Horn (jendela 3 × 3 piksel), dalam derajat. Pada piksel ±150 m
//           lereng ini lebih landai daripada lereng di lapangan.
// Ringkasan tiap sel mendapat rata-rata elevasi dan lereng piksel yang pusatnya di dalam
//           tapaknya; tiap kelas diringkas dengan median dan kuartil nilai per sel.
import { inflateSync } from 'node:zlib';
import { query } from '../db.js';
import { BAHAYA, denganKoneksi, galatTerlaluBerat, SEL_DERAJAT } from './analisis-wilayah.js';
import { buatPengambilUbin } from './medan-ubin.js';

export const ZOOM_MEDAN = 10;
// 256 = 2^8: indeks ubin dan piksel di dalam ubin diambil dengan geser dan topeng bit.
const UKURAN_UBIN = 256;
const UBIN_PER_SISI = 2 ** ZOOM_MEDAN;
const DUNIA_PX = UKURAN_UBIN * UBIN_PER_SISI;
// Anggaran sel contoh per wilayah, dan luas satu sel di khatulistiwa untuk menaksir
// jumlah sel dari luas wilayah (di lintang lain selnya sedikit lebih kecil).
const MAKS_SEL = 6_000;
const LUAS_SEL_KM2 = 0.3077;
// Di atas jumlah ubin ini hitungan ditolak: tiap ubin memakai ±260 KB saat dihitung.
// Wilayah terbesar (Kabupaten Merauke, langkah contoh 5) membutuhkan 52 ubin.
const MAKS_UBIN = 96;
// Kelas dengan sel lebih sedikit dari ini tidak diringkas: kuartil dari segelintir sel
// tidak menggambarkan apa-apa.
export const MIN_SEL_KELAS = 30;
const SERENTAK = 6;
// Setelah sumber elevasi gagal, permintaan berikutnya langsung dijawab "tidak tersedia"
// selama jeda ini, supaya permintaan tidak mengantre menunggu batas waktu yang sama.
const JEDA_SETELAH_GAGAL_MS = 30_000;
const NAMA_KELAS = { 3: 'tinggi', 2: 'sedang', 1: 'rendah', 0: 'tanpa_kelas' };
// Sumber elevasi, dalam bentuk yang sama dengan daftar sumber ringkasan wilayah. Ikut
// di jawaban rute ini saja: ringkasan wilayah tidak memakai elevasi, jadi tidak
// mencantumkannya, dan panel atau infografis menambahkannya hanya bila bagian medan
// memang tampil.
const SUMBER_ELEVASI = {
  id: 'terrain-tiles',
  lembaga: 'Terrain Tiles (Mapzen, AWS Open Data)',
  produk: 'Elevasi untuk bagian Kelas terhadap medan; di Indonesia dari SRTM (NASA, USGS)',
  tautan: 'https://registry.opendata.aws/terrain-tiles/',
  atribusi: 'Cantumkan Terrain Tiles (Mapzen/AWS) dan SRTM (NASA, USGS)',
};

const bulat = (x, digit = 0) => Math.round(x * 10 ** digit) / 10 ** digit;

// ---------- PNG 8-bit tanpa jalinan (RGB atau RGBA) ----------
// Server tidak punya pustaka gambar. Ubin Terrarium selalu berbentuk ini, jadi cukup
// pengurai kecil di atas zlib bawaan Node.
export function bacaPng(buf) {
  if (buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47 || buf.readUInt32BE(4) !== 0x0d0a1a0a) throw new Error('bukan berkas PNG');
  let pos = 8;
  let lebar = 0;
  let tinggi = 0;
  let kanal = 0;
  const data = [];
  while (pos + 8 <= buf.length) {
    const panjang = buf.readUInt32BE(pos);
    const jenis = buf.toString('latin1', pos + 4, pos + 8);
    const isi = buf.subarray(pos + 8, pos + 8 + panjang);
    if (jenis === 'IHDR') {
      lebar = isi.readUInt32BE(0);
      tinggi = isi.readUInt32BE(4);
      const [kedalaman, warna, jalinan] = [isi[8], isi[9], isi[12]];
      if (kedalaman !== 8 || jalinan !== 0 || (warna !== 2 && warna !== 6)) throw new Error(`PNG tidak didukung (kedalaman ${kedalaman}, warna ${warna}, jalinan ${jalinan})`);
      kanal = warna === 2 ? 3 : 4;
    } else if (jenis === 'IDAT') data.push(isi);
    else if (jenis === 'IEND') break;
    pos += 12 + panjang;
  }
  if (!kanal) throw new Error('PNG tanpa kepala IHDR');
  const langkah = lebar * kanal;
  const mentah = inflateSync(Buffer.concat(data));
  if (mentah.length < (langkah + 1) * tinggi) throw new Error('data PNG terpotong');
  const piksel = Buffer.alloc(langkah * tinggi);
  for (let y = 0; y < tinggi; y++) {
    const saring = mentah[y * (langkah + 1)];
    const awal = y * (langkah + 1) + 1;
    const baris = y * langkah;
    for (let x = 0; x < langkah; x++) {
      const kiri = x >= kanal ? piksel[baris + x - kanal] : 0;
      const atas = y > 0 ? piksel[baris - langkah + x] : 0;
      const kiriAtas = x >= kanal && y > 0 ? piksel[baris - langkah + x - kanal] : 0;
      let tebak = 0;
      if (saring === 1) tebak = kiri;
      else if (saring === 2) tebak = atas;
      else if (saring === 3) tebak = (kiri + atas) >> 1;
      else if (saring === 4) {
        // Penduga Paeth: tetangga yang paling dekat dengan kiri + atas − kiriAtas.
        const p = kiri + atas - kiriAtas;
        const [pa, pb, pc] = [Math.abs(p - kiri), Math.abs(p - atas), Math.abs(p - kiriAtas)];
        if (pa <= pb && pa <= pc) tebak = kiri;
        else tebak = pb <= pc ? atas : kiriAtas;
      } else if (saring !== 0) throw new Error(`saringan PNG tidak dikenal: ${saring}`);
      piksel[baris + x] = (mentah[awal + x] + tebak) & 255;
    }
  }
  return { lebar, tinggi, kanal, piksel };
}

// Terrarium: elevasi (m) = R × 256 + G + B / 256 − 32768. Piksel laut dihitung 0 m.
export function elevasiUbin(buf) {
  const { lebar, tinggi, kanal, piksel } = bacaPng(buf);
  if (lebar !== UKURAN_UBIN || tinggi !== UKURAN_UBIN) throw new Error(`ubin elevasi berukuran ${lebar} × ${tinggi}`);
  const elevasi = new Float32Array(UKURAN_UBIN * UKURAN_UBIN);
  for (let i = 0; i < elevasi.length; i++) {
    const p = i * kanal;
    elevasi[i] = Math.max(0, piksel[p] * 256 + piksel[p + 1] + piksel[p + 2] / 256 - 32768);
  }
  return elevasi;
}

// ---------- Web Mercator pada zoom medan ----------
export const xPiksel = (lon) => ((lon + 180) / 360) * DUNIA_PX;
export const yPiksel = (lat) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * DUNIA_PX;
};
export const meterPerPiksel = (lat) => (156543.03392804097 * Math.cos((lat * Math.PI) / 180)) / UBIN_PER_SISI;

// Piksel yang pusatnya di dalam tapak satu sel raster kelas (paling sedikit satu piksel).
function tapakSel({ lon, lat }) {
  const xa = Math.round(xPiksel(lon - SEL_DERAJAT / 2));
  const ya = Math.round(yPiksel(lat + SEL_DERAJAT / 2));
  return { xa, ya, xb: Math.max(xa + 1, Math.round(xPiksel(lon + SEL_DERAJAT / 2))), yb: Math.max(ya + 1, Math.round(yPiksel(lat - SEL_DERAJAT / 2))) };
}

const kunciUbin = (tx, ty) => ty * UBIN_PER_SISI + tx;
export const alamatUbin = (kunci) => ({ x: kunci % UBIN_PER_SISI, y: Math.floor(kunci / UBIN_PER_SISI) });

// Ubin yang dibutuhkan sekumpulan sel, termasuk satu piksel di sekeliling tapaknya
// untuk jendela lereng.
export function ubinDibutuhkan(sel) {
  const kunci = new Set();
  for (const s of sel) {
    const { xa, ya, xb, yb } = tapakSel(s);
    for (let ty = (ya - 1) >> 8; ty <= yb >> 8; ty++) {
      for (let tx = (xa - 1) >> 8; tx <= xb >> 8; tx++) kunci.add(kunciUbin(tx, ty));
    }
  }
  return kunci;
}

// Kuartil dengan interpolasi linear di antara dua nilai terdekat.
export function kuartil(nilai) {
  const urut = Float64Array.from(nilai).sort();
  const pada = (q) => {
    const pos = (urut.length - 1) * q;
    const bawah = Math.floor(pos);
    return urut[bawah] + (urut[Math.min(urut.length - 1, bawah + 1)] - urut[bawah]) * (pos - bawah);
  };
  return { q1: pada(0.25), median: pada(0.5), q3: pada(0.75) };
}

const ringkas = ({ elevasi, lereng }) => {
  if (elevasi.length < MIN_SEL_KELAS) return { sel: elevasi.length, elevasi_m: null, lereng_derajat: null };
  const [e, l] = [kuartil(elevasi), kuartil(lereng)];
  return {
    sel: elevasi.length,
    elevasi_m: { q1: bulat(e.q1), median: bulat(e.median), q3: bulat(e.q3) },
    lereng_derajat: { q1: bulat(l.q1, 1), median: bulat(l.median, 1), q3: bulat(l.q3, 1) },
  };
};

// Inti hitungan, tanpa jaringan dan tanpa basis data.
// Rata-rata elevasi dan lereng tiap sel, urutannya sama dengan sel. sel = [{ lon, lat }],
// ubin = Map kunci ubin → Float32Array elevasi 256 × 256.
export function medanSel(sel, ubin) {
  const tinggi = (px, py) => ubin.get(kunciUbin(px >> 8, py >> 8))[(py & 255) * UKURAN_UBIN + (px & 255)];
  const elevasi = new Float32Array(sel.length);
  const lereng = new Float32Array(sel.length);
  sel.forEach((s, nomor) => {
    const { xa, ya, xb, yb } = tapakSel(s);
    const pembagi = 8 * meterPerPiksel(s.lat);
    let jumlahElevasi = 0;
    let jumlahLereng = 0;
    for (let y = ya; y < yb; y++) {
      for (let x = xa; x < xb; x++) {
        // Jendela 3 × 3 di sekitar piksel: a b c / d · f / g h i, baris pertama di utara.
        const [a, b, c] = [tinggi(x - 1, y - 1), tinggi(x, y - 1), tinggi(x + 1, y - 1)];
        const [d, f] = [tinggi(x - 1, y), tinggi(x + 1, y)];
        const [g, h, i] = [tinggi(x - 1, y + 1), tinggi(x, y + 1), tinggi(x + 1, y + 1)];
        const keTimur = (c + 2 * f + i - (a + 2 * d + g)) / pembagi;
        const keSelatan = (g + 2 * h + i - (a + 2 * b + c)) / pembagi;
        jumlahElevasi += tinggi(x, y);
        jumlahLereng += (Math.atan(Math.hypot(keTimur, keSelatan)) * 180) / Math.PI;
      }
    }
    const n = (xb - xa) * (yb - ya);
    elevasi[nomor] = jumlahElevasi / n;
    lereng[nomor] = jumlahLereng / n;
  });
  return { elevasi, lereng };
}

// Ringkasan per kelas dari nilai per sel. kelas[i] = nilai kelas sel ke-i (0 = tanpa kelas).
export function ringkasKelas(kelas, { elevasi, lereng }) {
  const perKelas = new Map();
  kelas.forEach((nilai, nomor) => {
    if (!perKelas.has(nilai)) perKelas.set(nilai, { elevasi: [], lereng: [] });
    perKelas.get(nilai).elevasi.push(elevasi[nomor]);
    perKelas.get(nilai).lereng.push(lereng[nomor]);
  });
  return {
    kelas: [3, 2, 1, 0].filter((nilai) => perKelas.has(nilai)).map((nilai) => ({ id: NAMA_KELAS[nilai], ...ringkas(perKelas.get(nilai)) })),
    seluruh: ringkas({ elevasi, lereng }),
  };
}

// sel = [{ lon, lat, kelas }].
export const ringkasMedan = (sel, ubin) => ringkasKelas(sel.map((s) => s.kelas), medanSel(sel, ubin));

// ---------- sumber: sel raster dan ubin elevasi ----------
const ID_BAHAYA = Object.keys(BAHAYA);
// Cukup satu petak per bahaya untuk memastikan raster telah dimuat. Pemeriksaan
// ini ikut permintaan profil, tanpa membaca seluruh daftar petak setiap kali.
const PROFIL = `
  SELECT ST_Area(geom::geography) / 1e6 AS luas_km2,
    ARRAY(SELECT id FROM unnest($2::text[]) AS b(id)
          WHERE EXISTS (SELECT 1 FROM bahaya_raster r WHERE r.hazard = b.id)) AS termuat
  FROM wilayah WHERE kode = $1 AND tingkat <> 'provinsi'`;
// Pusat sel raster di dalam wilayah beserta kelasnya untuk tiap bahaya (0 = tanpa
// kelas). Grid raster berimpit dengan kelipatan 0,005° (scripts/seed-bahaya.js), jadi
// pusat sel ke-n ada di (n + 0,5) × 0,005°. $2 = langkah contoh: hanya sel yang nomor
// kolom dan barisnya kelipatan langkah itu. Calon titik diambil satu langkah lebih
// lebar dari kotak pembatas wilayah (pembulatan pecahan tidak boleh membuang kolom
// tepi); yang menentukan tetap ST_Contains. Kedua raster memakai grid yang sama, jadi
// satu kali baca memberi kelas kedua bahaya di titik yang sama.
const SEL = `
  WITH w AS MATERIALIZED (
    SELECT geom,
           floor(ST_XMin(geom) / ${SEL_DERAJAT} / $2)::int - 1 AS i0, ceil(ST_XMax(geom) / ${SEL_DERAJAT} / $2)::int + 1 AS i1,
           floor(ST_YMin(geom) / ${SEL_DERAJAT} / $2)::int - 1 AS j0, ceil(ST_YMax(geom) / ${SEL_DERAJAT} / $2)::int + 1 AS j1
    FROM wilayah WHERE kode = $1
  ),
  titik AS (
    SELECT p.g
    FROM w
    CROSS JOIN LATERAL generate_series(w.i0, w.i1) AS i
    CROSS JOIN LATERAL generate_series(w.j0, w.j1) AS j
    CROSS JOIN LATERAL (SELECT ST_SetSRID(ST_MakePoint((i * $2 + 0.5) * ${SEL_DERAJAT}, (j * $2 + 0.5) * ${SEL_DERAJAT}), 4326) AS g) AS p
    WHERE ST_Contains(w.geom, p.g)
  )
  SELECT ST_X(t.g) AS lon, ST_Y(t.g) AS lat, k.*
  FROM titik t
  CROSS JOIN LATERAL (
    SELECT ${ID_BAHAYA.map((id) => `COALESCE(max(ST_Value(r.rast, t.g)) FILTER (WHERE r.hazard = '${id}'), 0)::int AS ${id}`).join(', ')}
    FROM bahaya_raster r WHERE ST_Intersects(ST_ConvexHull(r.rast), t.g)
  ) AS k`;

// Galat yang dikirim ke pengguna bila elevasi tidak bisa diambil (HTTP 503).
const galatElevasi = (cause) =>
  Object.assign(new Error('Data elevasi sedang tidak bisa diambil. Coba lagi beberapa saat lagi.', { cause }), { status: 503, reason: 'elevasi_tidak_tersedia' });

// Ubin yang cepat selesai langsung memberi tempat bagi ubin berikutnya.
// Saat satu gagal, tunggu unduhan yang telanjur berjalan sebelum melepas antrean.
export async function muatUbin(kunci, ambilUbin) {
  const ubin = new Map();
  let berikut = 0;
  let gagal = false;
  async function ambilBerikutnya() {
    while (!gagal && berikut < kunci.length) {
      const k = kunci[berikut++];
      const { x, y } = alamatUbin(k);
      try {
        const png = await ambilUbin(ZOOM_MEDAN, x, y);
        if (!gagal) ubin.set(k, elevasiUbin(png));
      } catch (err) {
        gagal = true;
        throw err;
      }
    }
  }
  const hasil = await Promise.allSettled(Array.from({ length: Math.min(SERENTAK, kunci.length) }, ambilBerikutnya));
  const galat = hasil.find((item) => item.status === 'rejected');
  if (galat) throw galat.reason;
  return ubin;
}

// Pemuat medan per kelas. muat(kode) → { longsor: ringkasan, banjir: ringkasan }, atau
// null bila kab/kotanya tidak ada. Elevasi satu wilayah diambil sekali untuk kedua
// bahaya: yang berbeda antarbahaya hanya kelas di tiap sel. Melempar galat berstatus
// 503 bila ubin elevasi tidak bisa diambil. ambilUbin(z, x, y) → Buffer PNG dan
// sekarang() bisa diganti untuk pengujian.
export function buatPemuatMedan({ ambilUbin = buatPengambilUbin(), sekarang = Date.now } = {}) {
  let jedaSampai = 0;
  // Ubin satu wilayah besar memakai puluhan megabita, jadi dihitung satu wilayah sekali.
  let antrean = Promise.resolve();
  const bergiliran = (kerja) => {
    const hasil = antrean.then(kerja, kerja);
    antrean = hasil.catch(() => {});
    return hasil;
  };

  // tandai menutup satu tahap pengukuran per permintaan (medan-layanan.js).
  return async function muat(kode, tandai = () => {}) {
    const { rows: profil } = await query(PROFIL, [kode, ID_BAHAYA]);
    tandai('profil');
    if (!profil.length) return null;
    const dasar = {
      kode,
      sumber_kelas: 'InaRISK BNPB',
      sumber_elevasi: 'Terrain Tiles (Mapzen/AWS); di Indonesia dari SRTM (NASA, USGS)',
      sumber: SUMBER_ELEVASI,
      zoom: ZOOM_MEDAN,
      min_sel_kelas: MIN_SEL_KELAS,
    };
    // Bentuk jawaban: satu ringkasan per bahaya. Bahaya yang rasternya belum dimuat
    // tidak punya kelas untuk dibandingkan, jadi tidak diringkas.
    const termuat = new Set(profil[0].termuat);
    const perBahaya = (susun) => Object.fromEntries(ID_BAHAYA.map((id) => [id, { ...dasar, bahaya: id, ...(termuat.has(id) ? susun(id) : { status: 'belum_dimuat', kelas: [], seluruh: null }) }]));
    if (!termuat.size) return perBahaya();
    if (sekarang() < jedaSampai) throw galatElevasi();

    const langkah = Math.max(1, Math.ceil(Math.sqrt(profil[0].luas_km2 / LUAS_SEL_KM2 / MAKS_SEL)));
    const sel = await denganKoneksi(async (tanya) => {
      tandai('koneksi');
      // Dua generate_series ditaksir menghasilkan sejuta calon sel. PostgreSQL
      // mengompilasi kueri tiap kali, bahkan untuk kota dengan ratusan calon.
      // Pengaturan ini hanya berlaku pada koneksi tersendiri yang akan ditutup.
      await tanya('SET jit = off');
      return (await tanya(SEL, [kode, langkah])).rows;
    });
    tandai('sel');
    if (!sel.length) return perBahaya(() => ({ status: 'tanpa_sel', langkah_contoh: langkah, kelas: [], seluruh: null }));

    return bergiliran(async () => {
      tandai('antre');
      if (sekarang() < jedaSampai) throw galatElevasi();
      const kunci = [...ubinDibutuhkan(sel)];
      // Bukan gangguan sumber, jadi tidak memulai jeda untuk wilayah lain.
      if (kunci.length > MAKS_UBIN) throw galatTerlaluBerat();
      let ubin;
      try {
        ubin = await muatUbin(kunci, ambilUbin);
      } catch (err) {
        jedaSampai = sekarang() + JEDA_SETELAH_GAGAL_MS;
        console.error(`Elevasi untuk medan ${kode} gagal diambil`, err);
        throw galatElevasi(err);
      }
      const nilai = medanSel(sel, ubin);
      const lintangTengah = sel.reduce((jumlah, s) => jumlah + s.lat, 0) / sel.length;
      const bersama = { status: 'ada', langkah_contoh: langkah, piksel_m: bulat(meterPerPiksel(lintangTengah)), ubin: kunci.length };
      return perBahaya((id) => ({ ...bersama, ...ringkasKelas(sel.map((s) => s[id]), nilai) }));
    });
  };
}
