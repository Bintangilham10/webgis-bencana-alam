// Pembantu bersama fitur Analisis Wilayah: urutan dan warna kelas, format angka,
// dan kalimat yang disusun dari data. Dipakai panel, legenda peta, cerita peta, dan
// infografis, supaya angka dan kata-katanya sama di keempat tempat itu.
import { formatNumber } from './format.js';
import { HAZARD_CLASSES, WARNING_LEVEL_STYLES } from './symbology.js';

export const HAZARD_OPTIONS = [
  { id: 'longsor', label: 'Tanah longsor', noun: 'tanah longsor' },
  { id: 'banjir', label: 'Banjir', noun: 'banjir' },
];
export const hazardNoun = (id) => HAZARD_OPTIONS.find((h) => h.id === id)?.noun ?? id;

// Nama wilayah seperti diucapkan: singkatan bertitik di basis data ("Kabupaten Kep. Siau
// Tagulandang Biaro") ditulis lengkap. Tanpa ini sintesis suara membaca "Kep", dan
// pemecah kalimat narasi menganggap titiknya akhir kalimat.
export const spokenName = (name) => name.replace(/\bKep\.\s*/g, 'Kepulauan ');

// Bagian wilayah yang tidak berkelas di raster: abu-abu berarsir, bukan warna kelas.
export const NO_CLASS = { id: 'tanpa_kelas', label: 'Tanpa kelas', color: '#8b919b', rgb: [139, 145, 155] };
// Urutan baca: kelas tinggi dulu, bagian tanpa kelas terakhir.
export const CLASS_ORDER = ['tinggi', 'sedang', 'rendah', 'tanpa_kelas'];
export const classMeta = (id) => HAZARD_CLASSES.find((c) => c.id === id) ?? NO_CLASS;

// Pola di atas warna kelas, supaya kelas tetap terbedakan tanpa mengandalkan warna
// (buta warna, cetak hitam-putih): tinggi bergaris miring, sedang bertitik, rendah
// polos, tanpa kelas berarsir jarang. Satu definisi untuk peta, legenda, dan infografis.
export const patternId = (classId) => `aw-pola-${classId}`;
const INK = '17,28,42';
function patternMarkup(classId) {
  const { color } = classMeta(classId);
  if (classId === 'tinggi') {
    return `<pattern id="${patternId(classId)}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="6" height="6" fill="${color}"/><line x1="0" y1="0" x2="0" y2="6" stroke="rgba(${INK},0.42)" stroke-width="1.6"/></pattern>`;
  }
  if (classId === 'sedang') {
    return `<pattern id="${patternId(classId)}" width="6" height="6" patternUnits="userSpaceOnUse">
      <rect width="6" height="6" fill="${color}"/><circle cx="3" cy="3" r="1" fill="rgba(${INK},0.5)"/></pattern>`;
  }
  if (classId === 'tanpa_kelas') {
    return `<pattern id="${patternId(classId)}" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
      <rect width="8" height="8" fill="${color}" fill-opacity="0.22"/><line x1="0" y1="0" x2="0" y2="8" stroke="${color}" stroke-width="1.4"/></pattern>`;
  }
  return `<pattern id="${patternId(classId)}" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="${color}"/></pattern>`;
}

// Definisi pola dipasang sekali di dokumen (SVG berukuran nol, bukan display:none
// karena pola di dalam SVG tersembunyi tidak digambar sebagian browser).
export function ensurePatterns() {
  if (document.getElementById('aw-pola')) return;
  document.body.insertAdjacentHTML(
    'beforeend',
    `<svg id="aw-pola" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute"><defs>${CLASS_ORDER.map(patternMarkup).join('')}</defs></svg>`,
  );
}

// Contoh pola berukuran kecil untuk legenda dan baris kelas.
export const classSwatch = (classId, size = 16) =>
  `<svg class="aw-swatch" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><rect x="0.5" y="0.5" width="15" height="15" rx="3" fill="url(#${patternId(classId)})" stroke="rgba(${INK},0.35)"/></svg>`;

// ---------- Angka ----------
// Jumlah desimal tetap, supaya angka dalam satu kolom sejajar ("142,0", bukan "142").
const fixedFormats = new Map();
function fixed(value, digits) {
  if (!fixedFormats.has(digits)) fixedFormats.set(digits, new Intl.NumberFormat('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
  return fixedFormats.get(digits).format(value);
}
// Luas: satu desimal; di bawah 10 km² dua desimal supaya kelas sempit tidak tampil 0,0.
export const km2 = (value) => (value == null ? '–' : fixed(value, value !== 0 && Math.abs(value) < 10 ? 2 : 1));
export function pct(value) {
  if (value == null) return '–';
  if (value > 0 && value < 0.05) return '< 0,1';
  return fixed(value, 1);
}
export const count = (value) => (value == null ? '–' : formatNumber(value));
export const plural = (n, noun) => `${count(n)} ${noun}`;

// ---------- Baris kelas ----------
// Empat baris (tinggi, sedang, rendah, tanpa kelas) dengan luas dan bagian wilayahnya.
// null bila raster kelas belum dimuat.
export function classRows(bahaya) {
  if (!bahaya?.kelas) return null;
  const byId = new Map(bahaya.kelas.map((k) => [k.id, k]));
  return CLASS_ORDER.map((id) => {
    const meta = classMeta(id);
    if (id === 'tanpa_kelas') return { id, label: meta.label, color: meta.color, km2: bahaya.tanpa_kelas_km2 ?? 0, pct: bahaya.tanpa_kelas_persen ?? 0 };
    const k = byId.get(id);
    return { id, label: meta.label, color: meta.color, km2: k?.luas_km2 ?? 0, pct: k?.persen_wilayah ?? 0 };
  });
}

export const highClass = (bahaya) => bahaya?.kelas?.find((k) => k.id === 'tinggi') ?? null;

// ---------- Kalimat dari data ----------
// Temuan utama: satu angka dan satu kalimat. Tidak ada kalimat bila datanya tidak ada.
export function headline(summary) {
  const { wilayah, bahaya } = summary;
  const noun = hazardNoun(bahaya.id);
  if (bahaya.status === 'belum_dimuat') {
    return { value: null, text: `Kelas bahaya ${noun} belum dimuat ke basis data ini, jadi sebarannya belum bisa dihitung.`, detail: '' };
  }
  const tinggi = highClass(bahaya);
  if (bahaya.status === 'tanpa_kelas') {
    return {
      value: null,
      text: `Raster kelas bahaya ${noun} tidak memuat sel berkelas di ${wilayah.nama}.`,
      detail: 'Itu berarti indeks nol atau tanpa nilai di data ini, bukan jaminan aman.',
    };
  }
  if (!tinggi.luas_km2) {
    return {
      value: '0%',
      text: `luas ${wilayah.nama} berada di kelas bahaya ${noun} tinggi.`,
      detail: `${pct(bahaya.berkelas_persen)}% wilayah berkelas rendah atau sedang.`,
    };
  }
  return {
    value: `${pct(tinggi.persen_wilayah)}%`,
    text: `luas ${wilayah.nama} berada di kelas bahaya ${noun} tinggi.`,
    detail: `${km2(tinggi.luas_km2)} dari ${km2(wilayah.luas_km2)} km²`,
  };
}

// ---------- Sumber ----------
// Sebutan tiap sumber menurut id-nya di daftar sumber (ringkasan wilayah dan jawaban
// bagian medan): `short` untuk teks salinan, `line` untuk kaki lembar infografis.
export const SOURCE_CREDITS = {
  inarisk: { short: 'InaRISK BNPB', line: 'Kelas bahaya: InaRISK BNPB' },
  batas: { short: 'batas Kepmendagri 2025', line: 'Batas: Kepmendagri No 300.2.2-2430 Tahun 2025' },
  pvmbg: { short: 'PVMBG', line: 'Catatan longsor: PVMBG, Badan Geologi' },
  'open-meteo': { short: 'Open-Meteo (ECMWF)', line: 'Prakiraan hujan: Open-Meteo (ECMWF IFS, CC BY 4.0)' },
  osm: { short: 'OpenStreetMap', line: 'Fasilitas: © kontributor OpenStreetMap (ODbL)' },
  'terrain-tiles': { short: 'Terrain Tiles (SRTM)', line: 'Elevasi: Terrain Tiles (Mapzen/AWS), di Indonesia dari SRTM (NASA, USGS)' },
};
// "Kelas bahaya: InaRISK BNPB. Batas: …" dari id sumber, dalam urutan yang diberikan.
export const creditLine = (ids) =>
  ids
    .map((id) => SOURCE_CREDITS[id]?.line)
    .filter(Boolean)
    .map((line) => `${line}.`)
    .join(' ');

export const levelStyle = (level) => (level == null ? { label: 'Tanpa data', color: '#98a2b3', text: '#111c2a' } : WARNING_LEVEL_STYLES[level]);

// Tanggal "2026-12-14" → "14 Des"; periode indikasi → "13–15 Des" atau satu tanggal.
const dayMonth = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const shortDate = (isoDate) => dayMonth.format(new Date(`${isoDate}T00:00:00Z`));
const dayOnly = new Intl.DateTimeFormat('id-ID', { day: 'numeric', timeZone: 'UTC' });
const dayMonthLong = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const asDate = (isoDate) => new Date(`${isoDate}T00:00:00Z`);
// "13–15 Des" bila sebulan, "30 Nov–2 Des" bila lintas bulan, satu tanggal bila sehari.
export function indicationPeriod(indikasi) {
  const p = indikasi?.periode;
  if (!p) return null;
  if (p.dari === p.sampai) return shortDate(p.dari);
  if (p.dari.slice(0, 7) === p.sampai.slice(0, 7)) return `${dayOnly.format(asDate(p.dari))}–${shortDate(p.sampai)}`;
  return `${shortDate(p.dari)}–${shortDate(p.sampai)}`;
}
// Bentuk yang enak dibacakan: "13 sampai 15 Desember".
export function indicationPeriodSpoken(indikasi) {
  const p = indikasi?.periode;
  if (!p) return null;
  if (p.dari === p.sampai) return dayMonthLong.format(asDate(p.dari));
  const from = p.dari.slice(0, 7) === p.sampai.slice(0, 7) ? dayOnly.format(asDate(p.dari)) : dayMonthLong.format(asDate(p.dari));
  return `${from} sampai ${dayMonthLong.format(asDate(p.sampai))}`;
}

// Ringkasan teks untuk disalin (teks biasa, tanpa markah). medan = jawaban
// /medan (ketinggian dan lereng tiap kelas) bila sudah terhitung.
export function summaryText(summary, overlap, medan = null) {
  const { wilayah, bahaya, riwayat, indikasi } = summary;
  const noun = hazardNoun(bahaya.id);
  const lines = [
    `Analisis wilayah SIGAP: ${wilayah.nama}${wilayah.provinsi ? `, ${wilayah.provinsi.nama}` : ''} (kode ${wilayah.kode})`,
    `Luas wilayah: ${km2(wilayah.luas_km2)} km² (geometri batas, luas geodesik)`,
  ];
  const rows = classRows(bahaya);
  if (rows) {
    lines.push(`Kelas bahaya ${noun} InaRISK BNPB (raster ±${bahaya.resolusi_m} m, dipotong di batas wilayah):`);
    for (const row of rows) lines.push(`- ${row.label}: ${km2(row.km2)} km² (${pct(row.pct)}%)`);
  } else lines.push(`Kelas bahaya ${noun}: ${bahaya.alasan ?? 'belum tersedia'}`);
  if (riwayat.status === 'ada' || riwayat.status === 'kosong') {
    const k = riwayat.per_kelas;
    lines.push(
      riwayat.jumlah
        ? `Catatan longsor PVMBG di dalam wilayah: ${riwayat.jumlah} (${riwayat.rentang.awal.slice(0, 4)}–${riwayat.rentang.akhir.slice(0, 4)}); kelas tinggi ${k.tinggi}, sedang ${k.sedang}, rendah ${k.rendah}, tanpa nilai ${k.tanpa_nilai}`
        : 'Catatan longsor PVMBG di dalam wilayah: tidak ada di arsip yang tersedia (arsip hanya memuat kejadian yang dilaporkan)',
    );
  }
  if (indikasi.status === 'ada') {
    lines.push(`Indikasi SIGAP ${noun} ${indicationPeriod(indikasi)}: ${indikasi.label} (aturan ${indikasi.run.rules_version}; indikasi sistem, bukan peringatan resmi)`);
  } else lines.push(`Indikasi SIGAP ${noun}: ${indikasi.alasan}`);
  if (overlap) {
    lines.push(
      `Kelas tinggi banjir ${km2(overlap.banjir_tinggi.luas_km2)} km², longsor ${km2(overlap.longsor_tinggi.luas_km2)} km², beririsan ${km2(overlap.irisan.luas_km2)} km²; gabungan unik ${km2(overlap.gabungan.luas_km2)} km² (${pct(overlap.gabungan.persen_wilayah)}% wilayah)`,
    );
  }
  let withTerrain = false;
  if (medan?.status === 'ada') {
    const whole = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
    const one = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const parts = medan.kelas
      .filter((k) => k.lereng_derajat)
      .map((k) => `${classMeta(k.id).label.toLowerCase()} ${one.format(k.lereng_derajat.median)}° dan ${whole.format(k.elevasi_m.median)} m`);
    if (parts.length) {
      lines.push(`Nilai tengah lereng dan ketinggian sel tiap kelas (elevasi berpiksel ±${medan.piksel_m} m, untuk membandingkan kelas): ${parts.join('; ')}`);
      withTerrain = true;
    }
  }
  // Hanya sumber yang datanya ikut di teks ini: daftar dari ringkasan (server sudah
  // menyaringnya), dan sumber elevasi bila baris medan di atas memang tertulis.
  const sources = [...summary.sumber.map((s) => s.id), ...(withTerrain ? ['terrain-tiles'] : [])];
  lines.push(`Sumber: ${sources.map((id) => SOURCE_CREDITS[id]?.short ?? id).join('; ')}. Diolah SIGAP.`);
  lines.push(`Dibuat ${new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(summary.dibuat_pada))} WIB`);
  return lines.join('\n');
}

// Tabel kelas sebagai CSV (titik koma, desimal koma: terbaca langsung di Excel Indonesia).
export function classCsv(summary) {
  const rows = classRows(summary.bahaya) ?? [];
  const num = (value) => String(value).replace('.', ',');
  return [
    'kode;wilayah;bahaya;kelas;luas_km2;persen_wilayah',
    ...rows.map((row) => [summary.wilayah.kode, summary.wilayah.nama, summary.bahaya.id, row.id, num(row.km2), num(row.pct)].join(';')),
    [summary.wilayah.kode, summary.wilayah.nama, summary.bahaya.id, 'luas_wilayah', num(summary.wilayah.luas_km2), '100'].join(';'),
  ].join('\r\n');
}
