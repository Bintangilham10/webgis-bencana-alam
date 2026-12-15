// "Faktor Kerawanan Longsor": lima parameter fisik satu kab/kota pada satu grid
// analisis yang dipotong di batas wilayah (server/scripts/build-faktor.js). Modul ini
// memuat berkas hasil olahnya, mewarnainya, dan menyusun angka serta kalimat yang
// dipakai bersama oleh panel, cerita, dan infografis. Tidak ada DOM di sini selain
// kanvas untuk menggambar grid.
//
// Aturan kalimat (sama dengan lib/temuan-wilayah.js): yang ditulis adalah apa yang
// terukur dan penyebutnya; tidak ada kata sebab-akibat, dan dua bagian disebut
// berdampingan tanpa ditarik kesimpulan dari selisihnya.
import { km2, pct } from './analisis-wilayah.js';
import { getJson } from './api.js';
import { formatDecimal, formatNumber } from './format.js';

export const FACTOR_IDS = ['hujan', 'lahan', 'geologi', 'tanah', 'lereng'];
// Urutan kolom `silang` di tiap kelas faktor.
export const HAZARD_CLASSES = [
  { id: 'tinggi', label: 'Tinggi' },
  { id: 'sedang', label: 'Sedang' },
  { id: 'rendah', label: 'Rendah' },
  { id: 'tanpa_kelas', label: 'Tanpa kelas' },
];
export const NO_DATA_COLOR = '#8d939c';
export const OTHER_COLOR = '#a7acb4';
// Paling banyak sekian kelas berwarna sendiri di peta dan legenda; sisanya satu warna
// netral berlabel "kategori lain", supaya legenda dan peta selalu cocok.
export const MAX_LEGEND = 8;

const SHORT = { hujan: 'Hujan', lahan: 'Penutup lahan', geologi: 'Geologi', tanah: 'Tanah', lereng: 'Lereng' };
export const factorShort = (id) => SHORT[id] ?? id;

// ---------- Muat ----------
let indexPromise = null;
// Daftar wilayah yang faktornya sudah diolah. Gagal dimuat = daftar kosong (bagian
// faktor lalu menulis "belum tersedia"), dan dicoba lagi pada permintaan berikutnya.
export function loadFactorIndex() {
  indexPromise ??= getJson('/data/faktor/indeks.json')
    .then((doc) => doc.wilayah ?? [])
    .catch(() => {
      indexPromise = null;
      return [];
    });
  return indexPromise;
}

async function inflate(base64, size) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  const cells = new Uint8Array(await new Response(stream).arrayBuffer());
  if (cells.length !== size) throw new Error('Ukuran grid faktor tidak cocok dengan kepalanya.');
  return cells;
}

const cache = new Map();
// Berkas faktor satu wilayah, dengan grid tiap parameter sudah diurai (factor.cells)
// dan kelas bahaya longsor InaRISK pada grid yang sama (data.hazardCells).
export function loadFactors(kode, { signal } = {}) {
  if (cache.has(kode)) return cache.get(kode);
  const job = getJson(`/data/faktor/${encodeURIComponent(kode)}.json`, { signal }).then(async (doc) => {
    if (doc.kode !== kode) throw new Error('Berkas faktor bukan untuk wilayah yang diminta.');
    const size = doc.grid.lebar * doc.grid.tinggi;
    const faktor = await Promise.all(doc.faktor.map(async (f) => (f.status === 'ok' ? { ...f, cells: await inflate(f.data, size), data: undefined } : f)));
    const [hazardCells, inside] = await Promise.all([inflate(doc.bahaya.data.longsor, size), inflate(doc.grid.topeng, size)]);
    return { ...doc, faktor, hazardCells, inside };
  });
  cache.set(kode, job);
  job.catch(() => cache.delete(kode));
  return job;
}

export const factorOf = (data, id) => data?.faktor.find((f) => f.id === id) ?? null;
export const readyFactors = (data) => (data?.faktor ?? []).filter((f) => f.status === 'ok' && f.kelas?.length);

// ---------- Warna ----------
const RAIN_RAMP = ['#dcecf6', '#b5d6ee', '#84b9e3', '#4f96d3', '#2a6fb8', '#184a8c', '#0e2d5e'];
const SLOPE_RAMP = ['#f3e9d8', '#e3c79c', '#cf9c5c', '#a9672f', '#6f3b18'];
const GROUP_COLORS = { hutan: '#2f7d4f', semak: '#9cc77c', pertanian: '#d9c65a', terbangun: '#cf93a1', terbuka: '#d8bb9c', air: '#4f93c8', lainnya: OTHER_COLOR };
const LAND_COLORS = [
  [/bakau|mangrove/i, '#3f9488'],
  [/hutan/i, '#2f7d4f'],
  [/semak|belukar/i, '#9cc77c'],
  [/rumput|vegetasi non/i, '#c9dfa0'],
  [/perkebunan|kebun/i, '#7fa23f'],
  [/sawah tadah/i, '#b7dccf'],
  [/sawah/i, '#74c0ab'],
  [/tegalan|ladang/i, '#e6cc5a'],
  [/tanaman campuran/i, '#b8c45a'],
  [/permukiman|pemukiman/i, '#b0586c'],
  [/gedung|bangunan/i, '#8d3f55'],
  [/jalan|landas pacu|taxiway|apron/i, '#6d7380'],
  [/tanah kosong|gundul/i, '#d8bb9c'],
  [/pasir/i, '#ecdfc0'],
];
const SOIL_COLORS = {
  Acrisols: '#e39a4c', Alisols: '#ecd58a', Andosols: '#6f4d80', Arenosols: '#efe2b8', Cambisols: '#d6b468', Ferralsols: '#c2613b',
  Fluvisols: '#5fa8c9', Gleysols: '#7f9fc2', Histosols: '#5d6a62', Leptosols: '#9a9a8a', Lixisols: '#e4ad88', Luvisols: '#d58e6b',
  Nitisols: '#ad5d7b', Phaeozems: '#8a6f4d', Planosols: '#c6a78f', Plinthosols: '#a5503b', Podzols: '#b8b0c8', Regosols: '#e3d3a4',
  Stagnosols: '#8fa7b3', Umbrisols: '#6f7f4f', Vertisols: '#7a6a5a',
};
const UNIT_COLORS = ['#c9785c', '#e0b35a', '#7fae8c', '#5f8fb5', '#a678a6', '#d99a8c', '#8c9a5b', '#4f7f7a', '#b98a5a', '#7f7fb0', '#c7a2c0', '#93b0a0'];

const firstNumber = (label) => Number(String(label).replace(/\./g, '').match(/\d+/)?.[0] ?? NaN);

function classColor(factor, k, rank) {
  if (factor.id === 'hujan') {
    const low = firstNumber(k.label);
    const step = Number.isFinite(low) ? Math.max(0, Math.min(RAIN_RAMP.length - 1, Math.floor(low / 500) - 2)) : rank;
    return RAIN_RAMP[step];
  }
  if (factor.id === 'lereng') return SLOPE_RAMP[k.kode - 1] ?? OTHER_COLOR;
  if (factor.id === 'lahan') return LAND_COLORS.find(([pattern]) => pattern.test(k.label))?.[1] ?? GROUP_COLORS[k.kelompok] ?? OTHER_COLOR;
  if (factor.id === 'tanah') return SOIL_COLORS[k.label] ?? UNIT_COLORS[rank % UNIT_COLORS.length];
  return UNIT_COLORS[rank % UNIT_COLORS.length];
}

// Label kelas untuk layar: hujan ditulis dengan pemisah ribuan Indonesia, geologi
// dengan simbol satuannya lebih dulu (nama mengikuti atribut sumber).
export function classLabel(factor, k) {
  if (factor.id === 'hujan') {
    const [low, high] = String(k.label).match(/\d+/g)?.map(Number) ?? [];
    return Number.isFinite(low) && Number.isFinite(high) ? `${formatNumber(low)}–${formatNumber(high)} mm` : k.label;
  }
  if (factor.id === 'geologi') return k.simbol ? `${k.simbol} · ${k.nama ?? k.nama_en ?? ''}`.replace(/ · $/, '') : k.label;
  return k.label;
}

// Baris legenda sebuah faktor: kelas berwarna sendiri (semua kelas untuk parameter
// berurut; MAX_LEGEND terluas untuk parameter kategori), lalu "kategori lain" dan
// "tanpa data" bila ada. Tiap baris: { key, codes, label, color, km2, pct, cross }.
export function legendRows(factor, { max = MAX_LEGEND } = {}) {
  if (factor?.status !== 'ok') return [];
  const ordered = factor.jenis === 'berurut';
  const own = ordered ? factor.kelas : factor.kelas.slice(0, max);
  const rest = ordered ? [] : factor.kelas.slice(max);
  const rows = own.map((k, rank) => ({
    key: `k${k.kode}`, codes: [k.kode], label: classLabel(factor, k), color: classColor(factor, k, rank), km2: k.km2, pct: k.persen, cross: k.silang, source: k,
  }));
  if (rest.length) {
    rows.push({
      key: 'lain', codes: rest.map((k) => k.kode), label: `${formatNumber(rest.length)} kategori lain`, color: OTHER_COLOR, other: true,
      km2: rest.reduce((sum, k) => sum + k.km2, 0), pct: rest.reduce((sum, k) => sum + k.persen, 0),
      cross: HAZARD_CLASSES.map((_, n) => rest.reduce((sum, k) => sum + k.silang[n], 0)),
    });
  }
  if (factor.tanpa_data?.km2 > 0) {
    rows.push({ key: 'kosong', codes: [0], label: 'Tanpa data', color: NO_DATA_COLOR, empty: true, km2: factor.tanpa_data.km2, pct: factor.tanpa_data.persen, cross: factor.tanpa_data.silang });
  }
  return rows;
}

const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

// Menggambar satu faktor ke kanvas, satu sel = scale × scale piksel. Sel di luar
// wilayah transparan. highlight = himpunan kunci baris legenda yang ditonjolkan (yang
// lain dipudarkan). outline = garis di tepi sel berkelas bahaya longsor tinggi InaRISK.
export function paintFactor(data, factor, { scale = 1, highlight = null, outline = false, rows = legendRows(factor) } = {}) {
  const { lebar, tinggi } = data.grid;
  const canvas = document.createElement('canvas');
  canvas.width = lebar * scale;
  canvas.height = tinggi * scale;
  const context = canvas.getContext('2d');
  const image = context.createImageData(canvas.width, canvas.height);
  const lut = new Map();
  for (const row of rows) {
    const [r, g, b] = rgb(row.color);
    const dim = highlight && !highlight.has(row.key);
    const alpha = row.empty ? (dim ? 40 : 120) : dim ? 56 : 255;
    for (const code of row.codes) lut.set(code, [r, g, b, alpha]);
  }
  const { cells } = factor;
  const { inside, hazardCells } = data;
  const px = image.data;
  for (let j = 0; j < tinggi; j++) {
    for (let i = 0; i < lebar; i++) {
      const p = j * lebar + i;
      if (!inside[p]) continue;
      const color = lut.get(cells[p]);
      if (!color) continue;
      // Sisi sel yang bersebelahan dengan sel bukan kelas tinggi digaris gelap setebal
      // satu piksel kanvas (sepertiga sel pada scale 3), supaya isi selnya tetap terbaca.
      const high = outline && hazardCells[p] === 3;
      const left = high && (i === 0 || hazardCells[p - 1] !== 3);
      const right = high && (i === lebar - 1 || hazardCells[p + 1] !== 3);
      const top = high && (j === 0 || hazardCells[p - lebar] !== 3);
      const bottom = high && (j === tinggi - 1 || hazardCells[p + lebar] !== 3);
      for (let y = 0; y < scale; y++) {
        let o = ((j * scale + y) * canvas.width + i * scale) * 4;
        for (let x = 0; x < scale; x++) {
          const line = (left && x === 0) || (right && x === scale - 1) || (top && y === 0) || (bottom && y === scale - 1);
          px[o++] = line ? 18 : color[0];
          px[o++] = line ? 20 : color[1];
          px[o++] = line ? 24 : color[2];
          px[o++] = line ? 255 : color[3];
        }
      }
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

// Sel grid di sebuah titik, atau null bila di luar grid atau di luar wilayah.
export function cellAt(data, lat, lon) {
  const { langkah_derajat: step, i0, j1, lebar, tinggi } = data.grid;
  const i = Math.floor(lon / step) - i0;
  const j = j1 - 1 - Math.floor(lat / step);
  if (i < 0 || j < 0 || i >= lebar || j >= tinggi) return null;
  const p = j * lebar + i;
  return data.inside[p] ? p : null;
}

// Nilai semua parameter dan kelas bahaya di satu titik (untuk klik di peta).
export function identify(data, lat, lon) {
  const p = cellAt(data, lat, lon);
  if (p == null) return null;
  const hazard = { 3: 'Tinggi', 2: 'Sedang', 1: 'Rendah' }[data.hazardCells[p]] ?? 'Tanpa kelas';
  return {
    hazard,
    values: readyFactors(data).map((factor) => {
      const k = factor.kelas.find((item) => item.kode === factor.cells[p]);
      return { id: factor.id, nama: factor.nama, label: k ? classLabel(factor, k) : 'Tanpa data' };
    }),
  };
}

// ---------- Angka dan kalimat ----------
export const gridNote = (data) => {
  const [dx, dy] = data.grid.sel_m;
  return `sel ±${formatNumber(Math.round((dx + dy) / 2))} m`;
};
export const hazardHigh = (data) => data.bahaya.kelas.longsor.find((k) => k.id === 'tinggi');

const share = (part, whole) => (whole > 0 ? (100 * part) / whole : null);

// Bacaan satu faktor: kelas terluas, lalu letaknya terhadap kelas bahaya longsor tinggi
// InaRISK. Tiap persen membawa penyebutnya. null bila faktornya tidak siap.
export function factorReading(data, factor) {
  if (factor?.status !== 'ok' || !factor.kelas.length) return null;
  const rows = legendRows(factor, { max: 99 }).filter((row) => !row.empty);
  const top = rows.reduce((a, b) => (b.km2 > a.km2 ? b : a));
  const high = hazardHigh(data);
  const lines = [`${capital(factor.nama)} terluas di ${data.nama}: ${top.label}, ${km2(top.km2)} km² atau ${pct(top.pct)}% wilayah.`];
  let highTop = null;
  if (high?.km2 > 0) {
    highTop = rows.reduce((a, b) => (b.cross[0] > a.cross[0] ? b : a));
    if (highTop.cross[0] > 0) {
      lines.push(
        `Di kelas bahaya longsor tinggi InaRISK (${km2(high.km2)} km²), yang terluas ${highTop.label}: ${km2(highTop.cross[0])} km² atau ${pct(share(highTop.cross[0], high.km2))}% dari kelas tinggi itu; di seluruh wilayah bagiannya ${pct(highTop.pct)}%.`,
      );
    }
  }
  return { top, highTop, lines };
}

// Lereng di atas 30% (dua kelas tercuram) terhadap kelas bahaya tinggi: dua arah, dua penyebut.
export function steepReading(data) {
  const factor = factorOf(data, 'lereng');
  const high = hazardHigh(data);
  if (factor?.status !== 'ok') return null;
  const steep = factor.kelas.filter((k) => k.kode >= 4);
  const steepKm2 = steep.reduce((sum, k) => sum + k.km2, 0);
  const steepPct = steep.reduce((sum, k) => sum + k.persen, 0);
  const inHigh = steep.reduce((sum, k) => sum + k.silang[0], 0);
  return {
    steepKm2, steepPct, inHigh,
    ofHigh: high?.km2 > 0 ? share(inHigh, high.km2) : null,
    ofSteep: steepKm2 > 0 ? share(inHigh, steepKm2) : null,
    highKm2: high?.km2 ?? 0,
  };
}

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// Kalimat irisan untuk panel dan cerita. Selalu deskripsi letak, bukan sebab.
export function overlayLines(data) {
  const lines = [];
  const steep = steepReading(data);
  if (steep && steep.highKm2 > 0 && steep.ofHigh != null) {
    lines.push(`Dari ${km2(steep.highKm2)} km² kelas bahaya longsor tinggi InaRISK, ${km2(steep.inHigh)} km² (${pct(steep.ofHigh)}%) berada pada lereng di atas 30%.`);
    if (steep.ofSteep != null) lines.push(`Sebaliknya, dari ${km2(steep.steepKm2)} km² lereng di atas 30%, ${pct(steep.ofSteep)}% masuk kelas tinggi itu.`);
  } else if (steep) {
    lines.push(`Lereng di atas 30% mencakup ${km2(steep.steepKm2)} km² (${pct(steep.steepPct)}% wilayah).`);
  }
  for (const id of ['lahan', 'geologi', 'tanah', 'hujan']) {
    const reading = factorReading(data, factorOf(data, id));
    if (reading?.lines[1]) lines.push(reading.lines[1].replace(/^Di kelas bahaya longsor tinggi InaRISK \([^)]*\), yang terluas/, `${TOP_LABEL[id]} terluas di kelas tinggi:`));
  }
  return lines;
}

// Sebutan kelas terluas tiap parameter. Hujan disebut kelasnya (bukan hujan tahunan), dan
// nama satuan geologi selalu disertai asalnya.
const TOP_LABEL = { lahan: 'Penutup lahan', geologi: 'Satuan geologi (nama menurut atribut layanan)', tanah: 'Kelompok tanah', hujan: 'Kelas curah hujan', lereng: 'Kelas lereng' };

export const OVERLAY_CAVEAT = 'Irisan ini menunjukkan letak yang sama pada dua peta. Ia tidak membuktikan bahwa satu parameter menyebabkan kelas bahayanya.';

// Mengapa tiap parameter dipelajari: pengetahuan umum tentang kestabilan lereng, bukan
// temuan tentang wilayah ini.
export const WHY = {
  hujan: 'Air hujan yang meresap mengisi pori tanah. Tanah yang jenuh lebih berat dan tekanan air porinya naik, sehingga kuat gesernya turun. Karena itu jumlah hujan dipelajari bersama lereng dan jenis material.',
  lahan: 'Akar tumbuhan mengikat tanah dan tajuknya menahan sebagian hujan; lahan terbuka, sawah, dan permukiman mengubah cara air meresap dan mengalir. Penutup lahan menggambarkan apa yang menutupi permukaan, bukan untuk apa lahan dipakai.',
  geologi: 'Jenis batuan, tingkat pelapukannya, dan bidang lemah seperti rekahan atau perlapisan menentukan bahan apa yang ada di lereng dan seberapa mudah ia bergerak.',
  tanah: 'Tekstur dan ketebalan tanah menentukan seberapa cepat air meresap dan seberapa banyak yang tertahan. Tanah tebal hasil pelapukan di lereng curam lebih mudah jenuh daripada tanah tipis di atas batuan.',
  lereng: 'Makin miring lereng, makin besar bagian gaya berat yang menarik material ke bawah. Lereng juga dipakai sebagai parameter berbobot terbesar pada tabel rujukan.',
};

// ---------- Tabel skor rujukan dan status padanannya ----------
// Transkripsi contoh infografis dari dosen. Ini bukan metode SIGAP dan sumber ilmiah
// bobotnya belum teridentifikasi (docs/analisis-wilayah-tahap-2.md bagian 4.2).
export const REFERENCE_SCORES = [
  { id: 'hujan', nama: 'Curah hujan', bobot: 20, kelas: [['> 3.000 mm/tahun', 5], ['2.501–3.000', 4], ['2.001–2.500', 3], ['1.500–2.000', 2], ['< 1.500', 1]] },
  { id: 'geologi', nama: 'Tipe batuan', bobot: 20, kelas: [['Batu vulkanik', 3], ['Batu sedimen', 2], ['Batu aluvial', 1]] },
  { id: 'tanah', nama: 'Jenis tanah', bobot: 15, kelas: [['Regosol, litosol, organosol', 5], ['Andosol, laterit, grumosol, podsolik', 4], ['Brown forest soil, mediteran', 3], ['Latosol', 2], ['Aluvial, planosol, hidromorf', 1]] },
  { id: 'lereng', nama: 'Kemiringan lereng', bobot: 30, kelas: [['> 45%', 5], ['30–45%', 4], ['15–30%', 3], ['8–15%', 2], ['< 8%', 1]] },
  { id: 'lahan', nama: 'Penggunaan lahan', bobot: 15, kelas: [['Tegalan, sawah', 5], ['Semak belukar', 4], ['Hutan dan perkebunan', 3], ['Kota, permukiman, bandara', 2], ['Tambak, waduk, perairan', 1]] },
];
export const REFERENCE_FORMULA = 'I = 0,20 × SH + 0,20 × SG + 0,15 × ST + 0,30 × SL + 0,15 × SPL';
// status: 'cocok' = kelas data sama dengan kelas tabel; 'bersyarat' = cocok bila satu
// hal yang belum terverifikasi benar; 'belum' = tidak ada padanan terdokumentasi.
export const SCORE_STATUS = {
  lereng: { status: 'cocok', label: 'Kelas sama', note: 'Batas kelas lereng SIGAP sama dengan tabel (dalam persen), jadi skor 1–5 terbaca langsung dari kelasnya.' },
  hujan: { status: 'bersyarat', label: 'Bersyarat', note: 'Kelas Satu Peta berselang 500 mm dan batasnya sama dengan tabel, tetapi layanan tidak menyebut periodenya. Belum bisa dipastikan bahwa angkanya mm per tahun.' },
  geologi: { status: 'belum', label: 'Belum ada padanan', note: 'Tabel memakai tiga tipe batuan. Satuan pada peta geologi belum punya padanan terdokumentasi ke tiga tipe itu, dan nama satuan pada atribut layanan tidak selalu sesuai simbolnya.' },
  tanah: { status: 'belum', label: 'Belum ada padanan', note: 'Tabel memakai nama tanah Indonesia; SoilGrids memakai kelompok WRB. Padanan resmi keduanya tidak ditemukan, jadi skor tidak diisi dengan tebakan.' },
  lahan: { status: 'belum', label: 'Belum ada padanan', note: 'Tabel menilai penggunaan lahan; data yang tersedia adalah penutup lahan RBI. Sebagian kategori sepadan namanya, tetapi padanan seluruh kategori belum terdokumentasi.' },
};
export const INDEX_STATUS = 'Indeks berbobot belum dihitung. Tiga dari lima parameter belum punya padanan skor yang terdokumentasi, sumber ilmiah bobot 20/20/15/30/15 belum teridentifikasi (publikasi yang mengutip tabel serupa memakai bobot berbeda-beda), dan ambang kelas akhirnya tidak diketahui. Skor batuan juga berentang 1–3, sedangkan parameter lain 1–5.';

// ---------- Alur pengolahan ----------
// Tiap tahap membawa keadaannya dari data: 'selesai', 'sebagian', atau 'belum'.
export function flowSteps(data) {
  const ready = readyFactors(data);
  const failed = (data?.faktor ?? []).filter((f) => f.status !== 'ok');
  const n = ready.length;
  const cell = data ? gridNote(data) : '';
  return [
    { no: 1, title: 'Kumpulkan data sekunder', state: n === 5 ? 'selesai' : n ? 'sebagian' : 'belum', text: `${n} dari 5 parameter diambil dari sumbernya${failed.length ? `; gagal: ${failed.map((f) => f.nama.toLowerCase()).join(', ')}` : ''}. Kelas bahaya longsor dari InaRISK (BNPB).` },
    { no: 2, title: 'Tetapkan batas kajian', state: data ? 'selesai' : 'belum', text: data ? `Satu poligon untuk semua peta: batas ${data.nama}, ${km2(data.batas.luas_geodesik_km2)} km² (luas geodesik).` : '' },
    { no: 3, title: 'Potong tiap parameter', state: n ? 'selesai' : 'belum', text: 'Poligon dan raster sumber dipotong di batas itu, termasuk pulau terpisah dan lubang. Kotak pembatas hanya dipakai untuk mengambil data.' },
    { no: 4, title: 'Samakan grid', state: n ? 'selesai' : 'belum', text: data ? `Semua parameter dibawa ke satu grid analisis (${cell}, WGS84). Data kategori diambil dengan tetangga terdekat, tidak dirata-ratakan.` : '' },
    { no: 5, title: 'Klasifikasi dan skor', state: 'sebagian', text: 'Kelas tiap parameter mengikuti sumbernya; lereng dikelaskan dalam persen. Skor rujukan baru cocok untuk lereng, jadi skor tidak diisi untuk parameter lain.' },
    { no: 6, title: 'Bobot dan overlay', state: 'sebagian', text: 'Overlay deskriptif dikerjakan: tiap parameter ditabulasi silang dengan kelas bahaya InaRISK. Overlay berbobot belum dikerjakan (lihat tabel skor).' },
    { no: 7, title: 'Hitung luas', state: n ? 'selesai' : 'belum', text: data ? `Luas tiap kelas = jumlah luas sel di elipsoid WGS84. Jumlah seluruh sel berselisih ${formatDecimal(Math.abs(data.grid.selisih_persen), 3)}% dari luas geodesik batasnya.` : '' },
    { no: 8, title: 'Tafsir dan batasnya', state: n ? 'selesai' : 'belum', text: 'Kalimat disusun dari angka wilayah ini, dengan penyebut tiap persen. Irisan dibaca sebagai letak, bukan sebab-akibat.' },
  ];
}
export const FLOW_STATE_LABEL = { selesai: 'Dikerjakan', sebagian: 'Sebagian', belum: 'Belum' };

// ---------- Catatan mutu sumber ----------
// Hal yang terlihat di data dan perlu diketahui pembaca sebelum menafsirkan.
export function qualityNotes(data, factor) {
  const notes = [];
  if (!factor || factor.status !== 'ok') return notes;
  if (factor.sumber?.catatan) notes.push(factor.sumber.catatan);
  if (factor.id === 'geologi') {
    notes.push('Nama satuan diambil dari atribut layanan dan tidak selalu sesuai dengan geologi setempat; simbol satuannya lebih bisa dipegang. Periksa lembar peta geologi aslinya sebelum menafsirkan satu satuan.');
    const reef = factor.kelas.find((k) => k.simbol === 'Ql' && /terumbu/i.test(k.nama ?? ''));
    if (reef && data.provinsi === 'Jawa Barat') {
      notes.push(`Contoh di wilayah ini: satuan bersimbol Ql (${pct(reef.persen)}% wilayah) diberi nama "Batugamping Terumbu" oleh layanan. Nama itu janggal untuk daerah gunung api di pedalaman, dan simbol yang sama bisa berarti satuan lain di lembar peta yang berbeda. SIGAP menampilkan atribut itu apa adanya dan belum mencocokkannya dengan lembar aslinya.`);
    }
  }
  if (factor.catatan_olah?.sel_ditimpa > 0) notes.push(`Sebagian poligon sumber bertumpang tindih (${formatNumber(factor.catatan_olah.sel_ditimpa)} sel analisis). Tiap sel dihitung sekali, memakai objek bernomor terbesar.`);
  if (factor.tanpa_data?.persen > 0) notes.push(`${pct(factor.tanpa_data.persen)}% wilayah tidak punya nilai pada sumber ini dan ditulis "tanpa data", bukan dimasukkan ke kelas lain.`);
  return notes;
}

// Satu baris sumber untuk kaki peta dan daftar sumber.
export function sourceLine(factor) {
  const s = factor.sumber ?? {};
  const meta = factor.catatan_olah?.metadata?.[0]?.nama;
  const parts = [s.produk, s.lembaga];
  if (s.skala) parts.push(s.skala);
  if (factor.id === 'lahan' && meta) parts.push(/25K/i.test(meta) ? 'RBI 1:25.000' : /50000|50K/i.test(meta) ? 'RBI 1:50.000' : meta);
  if (factor.id === 'lereng' && factor.catatan_olah?.piksel_m) parts.push(`piksel ±${Math.round(factor.catatan_olah.piksel_m)} m`);
  parts.push(s.periode ? `periode ${s.periode}` : 'periode tidak tercantum');
  if (s.lisensi) parts.push(s.lisensi);
  return parts.filter(Boolean).join(' · ');
}

// ---------- Perbandingan dua wilayah ----------
// Baris perbandingan satu faktor: kelas yang ada di salah satu wilayah, dengan bagian
// wilayahnya (persen) dan luasnya di masing-masing, serta selisihnya dalam poin persen.
export function compareFactor(a, b, id, { max = 6 } = {}) {
  const fa = factorOf(a, id);
  const fb = factorOf(b, id);
  if (fa?.status !== 'ok' || fb?.status !== 'ok') return null;
  const key = (factor, k) => classLabel(factor, k);
  const map = new Map();
  for (const k of fa.kelas) map.set(key(fa, k), { label: key(fa, k), color: classColor(fa, k, map.size), order: fa.jenis === 'berurut' ? (id === 'hujan' ? firstNumber(k.label) : k.kode) : null, a: k, b: null });
  for (const k of fb.kelas) {
    const label = key(fb, k);
    if (map.has(label)) map.get(label).b = k;
    else map.set(label, { label, color: classColor(fb, k, map.size), order: fb.jenis === 'berurut' ? (id === 'hujan' ? firstNumber(k.label) : k.kode) : null, a: null, b: k });
  }
  let rows = [...map.values()].map((row) => ({
    ...row, pctA: row.a?.persen ?? 0, pctB: row.b?.persen ?? 0, km2A: row.a?.km2 ?? 0, km2B: row.b?.km2 ?? 0,
    diff: (row.a?.persen ?? 0) - (row.b?.persen ?? 0),
  }));
  if (fa.jenis === 'berurut') rows.sort((x, y) => x.order - y.order);
  else rows = rows.sort((x, y) => Math.max(y.pctA, y.pctB) - Math.max(x.pctA, x.pctB)).slice(0, max);
  return { id, nama: fa.nama, rows };
}

// Kalimat perbandingan dari angka kedua wilayah. Luas dan bagian selalu disebut berdua,
// karena wilayah yang lebih luas hampir selalu unggul dalam km².
export function compareLines(a, b) {
  const lines = [];
  const ha = hazardHigh(a);
  const hb = hazardHigh(b);
  lines.push(`${a.nama} seluas ${km2(a.batas.luas_geodesik_km2)} km² dan ${b.nama} ${km2(b.batas.luas_geodesik_km2)} km².`);
  if (ha && hb) {
    lines.push(
      `Kelas bahaya longsor tinggi InaRISK: ${km2(ha.km2)} km² (${pct(ha.persen)}% wilayah) di ${a.nama} dan ${km2(hb.km2)} km² (${pct(hb.persen)}%) di ${b.nama}; selisihnya ${km2(Math.abs(ha.km2 - hb.km2))} km² dan ${formatDecimal(Math.abs(ha.persen - hb.persen), 1)} poin persentase.`,
    );
  }
  const sa = steepReading(a);
  const sb = steepReading(b);
  if (sa && sb) lines.push(`Lereng di atas 30%: ${pct(sa.steepPct)}% wilayah ${a.nama} (${km2(sa.steepKm2)} km²) dan ${pct(sb.steepPct)}% wilayah ${b.nama} (${km2(sb.steepKm2)} km²).`);
  const ea = a.medan?.elevasi_m;
  const eb = b.medan?.elevasi_m;
  if (ea && eb) lines.push(`Nilai tengah ketinggian ${formatNumber(ea.median)} m di ${a.nama} dan ${formatNumber(eb.median)} m di ${b.nama}; nilai tengah lereng ${formatDecimal(a.medan.lereng_persen.median, 1)}% dan ${formatDecimal(b.medan.lereng_persen.median, 1)}%.`);
  for (const id of ['lahan', 'hujan']) {
    const ra = factorReading(a, factorOf(a, id));
    const rb = factorReading(b, factorOf(b, id));
    if (ra && rb) lines.push(`${TOP_LABEL[id]} terluas: ${ra.top.label} (${pct(ra.top.pct)}%) di ${a.nama}, ${rb.top.label} (${pct(rb.top.pct)}%) di ${b.nama}.`);
  }
  return lines;
}

// Ringkasan medan satu wilayah untuk kartu perbandingan.
export function terrainFacts(data) {
  const m = data.medan;
  if (!m?.elevasi_m) return null;
  return {
    elevation: `${formatNumber(m.elevasi_m.q1)}–${formatNumber(m.elevasi_m.q3)} m`, elevationMedian: `${formatNumber(m.elevasi_m.median)} m`,
    slope: `${formatDecimal(m.lereng_persen.q1, 1)}–${formatDecimal(m.lereng_persen.q3, 1)}%`, slopeMedian: `${formatDecimal(m.lereng_persen.median, 1)}%`,
  };
}
