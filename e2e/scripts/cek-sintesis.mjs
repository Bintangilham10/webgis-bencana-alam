// Pemeriksaan "Kerentanan dasar" di tab Sintesis terhadap data sungguhan, pada server
// yang sedang berjalan (lokal atau produksi): apakah jawaban /api/sintesis membawa luas
// kelas tinggi di samping persennya, dan apakah tulisan yang disusun aplikasi dari
// jawaban itu membedakan nol terukur, kelas tinggi yang sangat sempit, dan data yang
// belum ada.
//
// Mengapa ada: pada 14 Des 2026 empat kabupaten yang kelas tinggi longsornya 0,3 sampai
// 1,9 km² tampil "tanah longsor 0%", karena persennya dibulatkan satu desimal sebelum
// dikirim. Uji unit memakai angka buatan; skrip ini memeriksa keadaan itu di semua
// kab/kota pada data yang sedang tayang.
//
// Ringan dan hanya membaca (GET): satu permintaan /api/sintesis, lalu satu ringkasan
// Analisis Wilayah untuk tiap kab/kota yang kelas tingginya sangat sempit (paling banyak
// --batas, bawaan 8), sebagai pembanding hitung sel utuhnya. Aman dijalankan ke server
// produksi; ini bukan sapuan nasional.
//
// Pemakaian (di e2e/):
//   npm run sintesis                                  API lokal (http://localhost:3000)
//   npm run sintesis -- --api http://localhost:3100   API lokal di port lain
//   npm run sintesis -- --api https://alamat-server
//   npm run sintesis -- --kode 15.04,32.12            ikut membandingkan kab/kota ini
// Keluar dengan kode 1 bila ada pelanggaran. Laporan: hasil/cek-sintesis-<server>.json
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXPOSURE_HAZARDS, exposureReading, exposureSentence, topExposed } from '../../web/src/lib/kerentanan.js';
import { describeLiveBuild } from './build-tayang.mjs';

const args = process.argv.slice(2);
const option = (name, fallback = null) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && args[at + 1] && !args[at + 1].startsWith('--') ? args[at + 1] : fallback;
};
const API = option('api', process.env.SIGAP_API ?? 'http://localhost:3000').replace(/\/$/, '');
const LIMIT = Number(option('batas', 8));
const EXTRA = (option('kode', '') ?? '').split(',').map((kode) => kode.trim()).filter(Boolean);
const RESULTS = join(dirname(fileURLToPath(import.meta.url)), '..', 'hasil');
const KEYS = ['banjir_tinggi_pct', 'longsor_tinggi_pct', 'banjir_tinggi_km2', 'longsor_tinggi_km2'];

async function get(path) {
  const started = performance.now();
  const res = await fetch(`${API}${path}`, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return { body: await res.json(), ms: Math.round(performance.now() - started) };
}

const violations = [];
const fail = (rule, detail) => violations.push({ aturan: rule, ...detail });
const oneDecimal = (value) => Math.round(value * 10) / 10;

console.log(`Kerentanan dasar Sintesis diperiksa terhadap ${API}`);
const liveBuild = await describeLiveBuild(API);
if (liveBuild) console.log(liveBuild);
const { body: data, ms } = await get('/api/sintesis');
const regions = data.regions;
console.log(`  /api/sintesis: ${regions.length} kab/kota, ${ms} ms, aturan ${data.rules_version}`);

// ---------- kontrak jawaban ----------
const withData = regions.filter((region) => region.kerentanan);
const carriesArea = withData.filter((region) => 'banjir_tinggi_km2' in region.kerentanan && 'longsor_tinggi_km2' in region.kerentanan).length;
if (withData.length && carriesArea === 0) {
  fail('server belum mengirim luas kelas tinggi (jawaban lama: hanya persen)', { catatan: 'kode server ini belum memuat perbaikannya; tampilan menulis "< 0,1%" untuk semua persen 0' });
} else if (carriesArea !== withData.length) fail('sebagian kab/kota tanpa luas kelas tinggi', { dengan_luas: carriesArea, dengan_data: withData.length });

const counts = Object.fromEntries(EXPOSURE_HAZARDS.map((hazard) => [hazard.id, { tidak_tersedia: 0, nol: 0, kecil: 0, ada: 0, di_bawah: 0 }]));
const narrow = [];
for (const region of regions) {
  const k = region.kerentanan;
  if (k) for (const key of KEYS.slice(0, 2)) if (!(key in k)) fail('persen lama hilang dari jawaban', { kode: region.kode, kunci: key });
  for (const hazard of EXPOSURE_HAZARDS) {
    const pct = k?.[`${hazard.id}_tinggi_pct`] ?? null;
    const km2 = k?.[`${hazard.id}_tinggi_km2`];
    const where = { kode: region.kode, nama: region.nama, bahaya: hazard.id, persen: pct, luas_km2: km2 ?? null };
    const reading = exposureReading(k, hazard.id);
    counts[hazard.id][reading.state]++;

    // Jawaban dengan luas: persen dan luas ada bersama, nol berarti keduanya nol, dan
    // persennya tetap satu desimal seperti sebelum luas ikut dikirim.
    if (km2 !== undefined) {
      if ((pct === null) !== (km2 === null)) fail('persen dan luas tidak ada bersama', where);
      if (km2 === 0 && pct !== 0) fail('luas nol tetapi persennya bukan nol', where);
      if (km2 !== null && km2 < 0) fail('luas kelas tinggi negatif', where);
      if (pct !== null && Math.abs(pct - oneDecimal(pct)) > 1e-9) fail('persen tidak lagi satu desimal', where);
      if (km2 > 0 && pct === 0) narrow.push(where);
    }

    // Tulisan terhadap angkanya.
    if (reading.text === '0%' && !(km2 === 0)) fail('"0%" ditulis padahal luas kelas tingginya bukan nol terukur', { ...where, tulisan: reading.text });
    if (km2 > 0 && /^0(,0)?%$/.test(reading.text)) fail('kelas tinggi yang ada ditulis 0%', { ...where, tulisan: reading.text });
    if (pct === null && reading.text !== 'belum tersedia') fail('data yang tidak ada tidak ditulis "belum tersedia"', { ...where, tulisan: reading.text });
    if (pct !== null && reading.text === 'belum tersedia') fail('data yang ada ditulis "belum tersedia"', { ...where });
    if (reading.text === '< 0,1%' && pct !== null && Math.round(pct * 10) !== 0) fail('"< 0,1%" ditulis untuk persen yang tidak membulat ke 0', { ...where });
    if (pct > 0 && Math.round(pct * 10) > 0 && reading.text !== `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(Math.min(100, pct))}%`) fail('angka positif tidak ditulis dengan satu desimalnya', { ...where, tulisan: reading.text });
  }
  const { text } = exposureSentence(k);
  if (/NaN|undefined|null|Infinity/.test(text) || !/^Zona bahaya tinggi InaRISK: .+\.$/.test(text)) fail('kalimat kartu tidak utuh', { kode: region.kode, text });
}

// ---------- peringkat ----------
// Lima teratas tiap bahaya harus sama dengan urutan menurut persen (aturan lama), selama
// ada paling sedikit lima kab/kota yang persennya di atas nol.
const ranking = {};
for (const hazard of EXPOSURE_HAZARDS) {
  const key = `${hazard.id}_tinggi_pct`;
  const byPercent = regions.filter((region) => region.kerentanan?.[key] > 0).sort((a, b) => b.kerentanan[key] - a.kerentanan[key]).slice(0, 5);
  const shown = topExposed(regions, hazard.id);
  ranking[hazard.id] = shown.map(({ region, reading }) => ({ kode: region.kode, nama: region.nama, tulisan: reading.text }));
  if (byPercent.length === 5 && shown.map(({ region }) => region.kode).join() !== byPercent.map((region) => region.kode).join()) {
    fail('lima teratas berubah dari urutan menurut persen', { bahaya: hazard.id, menurut_persen: byPercent.map((r) => r.kode), tampil: shown.map(({ region }) => region.kode) });
  }
  for (const { reading } of shown) if (reading.text === '0%') fail('peringkat memuat kab/kota yang ditulis 0%', { bahaya: hazard.id });
}

// ---------- pembanding: ringkasan hitung sel utuh di Analisis Wilayah ----------
// Hanya untuk kab/kota yang kelas tingginya sangat sempit (dan yang diminta lewat --kode):
// luasnya harus sama dengan ringkasan tersimpan, dan bagiannya memang di bawah 0,05%.
const compared = [];
const targets = [...narrow.slice(0, LIMIT), ...EXTRA.flatMap((kode) => EXPOSURE_HAZARDS.map((hazard) => ({ kode, bahaya: hazard.id, diminta: true })))];
const seen = new Set();
for (const target of targets) {
  const id = `${target.kode}:${target.bahaya}`;
  if (seen.has(id)) continue;
  seen.add(id);
  const region = regions.find((r) => r.kode === target.kode);
  if (!region) {
    fail('kode tidak ada di jawaban sintesis', { kode: target.kode });
    continue;
  }
  const km2 = region.kerentanan?.[`${target.bahaya}_tinggi_km2`] ?? null;
  const pct = region.kerentanan?.[`${target.bahaya}_tinggi_pct`] ?? null;
  try {
    const { body: summary, ms: took } = await get(`/api/analisis-wilayah/${target.kode}?bahaya=${target.bahaya}`);
    const stored = summary.bahaya.ringkasan_tersimpan;
    const area = summary.wilayah.luas_km2;
    const row = { kode: target.kode, nama: region.nama, bahaya: target.bahaya, sintesis_km2: km2, sintesis_persen: pct, tersimpan_km2: stored?.tinggi_km2 ?? null, metode: stored?.metode ?? null, luas_wilayah_km2: area, ms: took };
    if (km2 !== null && stored) {
      row.bagian_persen = Number(((100 * km2) / area).toPrecision(4));
      row.tulisan = exposureReading(region.kerentanan, target.bahaya).text;
      if (stored.metode !== 'hitung_sel_utuh') fail('pembanding bukan hitung sel utuh', row);
      if (oneDecimal(km2) !== stored.tinggi_km2) fail('luas kelas tinggi berbeda dari ringkasan hitung sel utuh', row);
      if (oneDecimal((100 * km2) / area) !== pct) fail('persen berbeda dari luas dibagi luas wilayah', row);
      if (!target.diminta && !(row.bagian_persen > 0 && row.bagian_persen < 0.05)) fail('ditulis sangat sempit, tetapi bagiannya bukan di bawah 0,05%', row);
    }
    compared.push(row);
  } catch (err) {
    fail('ringkasan pembanding gagal dimuat', { kode: target.kode, bahaya: target.bahaya, galat: err.message });
  }
}

// ---------- laporan ----------
console.log('\nKeadaan tiap bahaya (jumlah kab/kota):');
for (const hazard of EXPOSURE_HAZARDS) {
  const c = counts[hazard.id];
  console.log(`  ${hazard.label.padEnd(14)} angka ${c.ada}, sangat sempit "< 0,1%" ${c.kecil}, nol terukur "0%" ${c.nol}, belum tersedia ${c.tidak_tersedia}${c.di_bawah ? `, tanpa luas "< 0,1%" ${c.di_bawah}` : ''}`);
}
if (compared.length) {
  console.log('\nDibandingkan dengan ringkasan hitung sel utuh di Analisis Wilayah:');
  for (const row of compared) console.log(`  ${row.kode} ${row.nama} (${row.bahaya}): ${row.sintesis_km2} km² dari ${row.luas_wilayah_km2} km² = ${row.bagian_persen ?? '-'}%, tertulis "${row.tulisan ?? '-'}"; tersimpan ${row.tersimpan_km2} km² (${row.ms} ms)`);
}
if (narrow.length > compared.filter((row) => row.tulisan === '< 0,1%').length) console.log(`  (${narrow.length} kab/kota sangat sempit; yang dibandingkan dibatasi --batas ${LIMIT})`);
console.log(violations.length ? `\nPELANGGARAN: ${violations.length}` : '\nTidak ada tulisan yang berlawanan dengan angkanya.');
const byRule = new Map();
for (const violation of violations) byRule.set(violation.aturan, [...(byRule.get(violation.aturan) ?? []), violation]);
for (const [rule, list] of byRule) {
  console.log(`  ✗ ${rule}: ${list.length}`);
  for (const item of list.slice(0, 3)) console.log(`      ${JSON.stringify(item)}`);
}

const report = {
  api: API,
  diperiksa_pada: new Date().toISOString(),
  aturan: data.rules_version,
  wilayah: regions.length,
  membawa_luas: carriesArea,
  keadaan: counts,
  sangat_sempit: narrow,
  dibandingkan: compared,
  peringkat: ranking,
  pelanggaran: violations,
};
await mkdir(RESULTS, { recursive: true });
const file = join(RESULTS, `cek-sintesis-${new URL(API).host.replace(/[^a-z0-9.-]/gi, '_')}.json`);
await writeFile(file, `${JSON.stringify(report, null, 2)}\n`);
console.log(`\nLaporan: ${file}`);
process.exit(violations.length ? 1 : 0);
