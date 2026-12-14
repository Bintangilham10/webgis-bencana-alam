// Pemeriksaan narasi Analisis Wilayah terhadap data sungguhan. Untuk tiap kab/kota dan
// tiap bahaya, kalimat yang disusun aplikasi (temuan "Yang terbaca dari data", cerita
// peta, kalimat halaman bidang terluas di infografis, dan persen di baris kelas)
// dibangun dari jawaban API server yang sedang berjalan, lalu tiap klaimnya dicocokkan
// dengan angka yang mendasarinya di jawaban itu.
//
// Mengapa ada: uji unit (analisis-wilayah.test.mjs) memakai angka buatan, jadi hanya
// menguji keadaan yang terpikir penulisnya. Pada 14 Des 2026 kalimat "kelas tinggi
// berupa satu bidang" ternyata salah di empat kabupaten yang kelas tingginya terdiri
// dari 2 sampai 14 bidang, karena bidang terluasnya mencakup lebih dari 99,5%; uji
// unitnya lulus. Aturan di bawah memeriksa hal seperti itu di semua wilayah.
//
// Hanya membaca (GET); tidak ada yang ditulis ke server. Tiap wilayah memicu hitungan
// geometri di server (0,2 sampai 7 detik) dan hasilnya tersimpan di cache server seperti
// permintaan pengguna. Untuk server kecil pakai --batas atau --kode, jangan semua wilayah.
//
// Pemakaian (di e2e/):
//   npm run narasi                                  semua kab/kota pada API lokal (±6 menit)
//   npm run narasi -- --kode 11.12,13.71            wilayah tertentu
//   npm run narasi -- --batas 40                    40 wilayah pertama menurut abjad
//   npm run narasi -- --medan                       ikut memeriksa temuan medan (server mengambil elevasi dari luar)
//   npm run narasi -- --api https://alamat-server --kode 13.71,32.17
// Keluar dengan kode 1 bila ada pelanggaran. Laporan: hasil/cek-narasi-<server>[-medan].json
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classRows, headline, km2, rowPct, summaryText } from '../../web/src/lib/analisis-wilayah.js';
import { buildScenes } from '../../web/src/lib/cerita-wilayah.js';
import { terrainReading } from '../../web/src/lib/medan-kelas.js';
import { buildFindings, MIN_RECORDS_FOR_READING, normalKind } from '../../web/src/lib/temuan-wilayah.js';
import { readingHtml } from '../../web/src/ui/analisis-wilayah.js';
import { patchHeadline } from '../../web/src/ui/infografis-wilayah.js';

const args = process.argv.slice(2);
const option = (name, fallback = null) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && args[at + 1] && !args[at + 1].startsWith('--') ? args[at + 1] : fallback;
};
const API = option('api', process.env.SIGAP_API ?? 'http://localhost:3000').replace(/\/$/, '');
const WITH_TERRAIN = args.includes('--medan');
const RESULTS = join(dirname(fileURLToPath(import.meta.url)), '..', 'hasil');
const HAZARDS = ['longsor', 'banjir'];
// Selisih yang dianggap sangat kecil untuk catatan (bukan pelanggaran) tentang urutan
// nilai tengah medan: lereng 0,2° dan ketinggian 2 m.
const TINY = { slope: 0.2, elev: 2 };

async function get(path) {
  // Hitungan berat dijawab 503 dengan Retry-After bila melewati batas waktu server.
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}${path}`, { signal: AbortSignal.timeout(180_000) });
    if (res.ok) return res.json();
    if (res.status === 503 && attempt < 2) {
      await new Promise((resolve) => setTimeout(resolve, 20_000));
      continue;
    }
    throw new Error(`${path}: HTTP ${res.status}`);
  }
}

// ---------- aturan ----------
const violations = [];
const notes = new Map();
let sentences = 0;
let where = null;
const fail = (rule, detail) => violations.push({ aturan: rule, ...where, ...detail });
const note = (name, detail) => {
  if (!notes.has(name)) notes.set(name, []);
  notes.get(name).push({ ...where, ...detail });
};
const number = (text) => Number(text.replace(/\./g, '').replace(',', '.'));
const HUNDRED = /(^|[^\d.,])100(,0)?(%| persen)/;
const ZERO_SHARE = /(^|[^\d.,])0(,0)?(%| persen)/;
const ZERO_AREA = /(^|[^\d.,])0(,0+)?( km²| kilometer persegi)/;
// Selang kepercayaan memuat batas 0 dan 100 yang memang angka hitungannya.
const withoutInterval = (text) => text.replace(/\(selang 95[^)]*\)/g, '');

function checkRegion(summary, overlap, terrain) {
  const { bahaya, riwayat, indikasi, fasilitas, wilayah } = summary;
  const high = bahaya.kelas?.find((k) => k.id === 'tinggi') ?? null;
  const highArea = high?.luas_km2 ?? 0;
  const patch = bahaya.petak_tinggi;
  const input = { summary, overlap, terrain };
  const screen = buildFindings(input);
  const spoken = buildFindings(input, { spoken: true });
  const scenes = buildScenes({ summary, records: [], medan: terrain });
  const beats = scenes.flatMap((scene) => scene.beats.map((beat) => ({ id: `cerita:${scene.id}`, text: beat.text })));
  const sheet = patch && highArea > 0 ? [{ id: 'lembar:petak', text: patchHeadline(patch, wilayah.nama) }] : [];
  const all = [...screen.map((f) => ({ id: `temuan:${f.id}`, text: f.text })), ...spoken.map((f) => ({ id: `lisan:${f.id}`, text: f.text })), ...beats, ...sheet];
  sentences += all.length;
  const textOf = (id) => all.filter((item) => item.id === id).map((item) => item.text).join(' ');

  // ----- semua kalimat -----
  for (const { id, text } of all) {
    if (/NaN|undefined|null|Infinity|\[object/.test(text)) fail('kalimat memuat nilai kosong', { id, text });
    if (!/^[A-ZÀ-Ý0-9]/.test(text)) fail('kalimat tidak diawali huruf besar atau angka', { id, text });
    if (ZERO_AREA.test(text)) fail('luas ditulis nol di dalam kalimat', { id, text });
    const plain = withoutInterval(text);
    // "0% catatan" hanya benar bila memang tidak ada catatan di kelas tinggi.
    const zero = ZERO_SHARE.exec(plain);
    if (zero) {
      const records = /^ catatan/.test(plain.slice(zero.index + zero[0].length));
      const none = riwayat.banding_luas?.find((row) => row.kelas === 'tinggi')?.catatan === 0;
      if (!(records && none)) fail('bagian ditulis 0% padahal tidak diketahui nol', { id, text });
    }
    // "100%" hanya untuk yang memang seluruhnya.
    if (HUNDRED.test(plain)) {
      const whole =
        (patch?.jumlah_bagian === 1 && /bidang|kelas tinggi/.test(text)) ||
        (classRows(bahaya) ?? []).some((row) => row.km2 > 0 && !row.partial) ||
        (riwayat.banding_luas?.find((row) => row.kelas === 'tinggi')?.catatan === riwayat.jumlah && /catatan/.test(text));
      if (!whole) fail('bagian ditulis 100% padahal belum seluruhnya', { id, text });
    }
  }

  // ----- sebaran kelas -----
  if (bahaya.kelas) {
    const sum = bahaya.kelas.reduce((total, k) => total + k.luas_km2, 0) + bahaya.tanpa_kelas_km2;
    if (Math.abs(sum - wilayah.luas_km2) > 0.006) fail('empat bagian tidak berjumlah seluas wilayah', { jumlah: sum, luas: wilayah.luas_km2 });
    for (const row of classRows(bahaya)) {
      const shown = `${km2(row.km2)} km² ${rowPct(row)}%`;
      if (row.pct > 100.0005) fail('bagian kelas di atas 100%', { kelas: row.id, persen: row.pct });
      if (row.km2 > 0 && /^0,00? km²| 0,0%$/.test(shown)) fail('baris kelas: bagian yang ada tampil nol', { kelas: row.id, shown });
      if (row.partial && / 100,0%$/.test(shown)) fail('baris kelas: bagian yang belum seluruhnya tampil 100,0%', { kelas: row.id, shown });
    }
    const shownSum = classRows(bahaya).reduce((total, row) => total + (/^</.test(km2(row.km2)) ? 0 : number(km2(row.km2))), 0);
    const difference = Math.round((shownSum - number(km2(wilayah.luas_km2))) * 100) / 100;
    if (Math.abs(difference) >= 0.05) note('jumlah baris yang tampil berselisih dari luas wilayah yang tampil (pembulatan)', { selisih: difference });
    if (Math.abs(difference) > 0.25) fail('jumlah baris yang tampil berselisih lebih dari 0,2 km²', { selisih: difference });
    const h = headline(summary);
    if (highArea > 0 && /^(0,0|100,0)%$/.test(h.value ?? '') && classRows(bahaya).find((row) => row.id === 'tinggi').partial) fail('angka temuan utama membulat ke 0 atau 100', { value: h.value });
    if (!summaryText(summary, overlap, terrain).includes(wilayah.nama)) fail('teks salinan tanpa nama wilayah', {});
  }

  // ----- bidang kelas tinggi terluas -----
  if (highArea > 0 && !patch) fail('ada kelas tinggi tetapi bidang terluasnya tidak dihitung', { luas: highArea });
  if (patch) {
    if (!(patch.jumlah_bagian >= 1)) fail('jumlah bidang tidak sah', { jumlah: patch.jumlah_bagian });
    if ((patch.jumlah_bagian === 1) !== (patch.persen_kelas === 100)) fail('satu bidang tetapi bagiannya bukan 100% (atau sebaliknya)', { jumlah: patch.jumlah_bagian, persen: patch.persen_kelas });
    if (patch.terluas_km2 > highArea + 0.001) fail('bidang terluas lebih luas dari kelas tinggi', { bidang: patch.terluas_km2, kelas: highArea });
    for (const id of ['temuan:petak', 'lisan:petak', 'cerita:petak', 'lembar:petak']) {
      const text = textOf(id);
      if (/berupa satu bidang/.test(text) !== (patch.jumlah_bagian === 1)) fail('"satu bidang" tidak sama dengan jumlah bidang di geometri', { id, jumlah: patch.jumlah_bagian, persen: patch.persen_kelas, text });
      const stated = /(?:terdiri dari|Dari) ([\d.]+) bidang/.exec(text);
      if (stated && number(stated[1]) !== patch.jumlah_bagian) fail('jumlah bidang di kalimat berbeda dari geometri', { id, kalimat: stated[1], jumlah: patch.jumlah_bagian });
      if (patch.jumlah_bagian > 1 && patch.persen_kelas >= 99.5 && !stated) fail('bidang terluas hampir seluruhnya, tetapi jumlah bidangnya tidak disebut', { id, text });
    }
    if (patch.jumlah_bagian > 1 && patch.persen_kelas >= 99.5) note('kelas tinggi beberapa bidang dengan bidang terluas ≥ 99,5%', { jumlah: patch.jumlah_bagian, persen: patch.persen_kelas });
  }

  // ----- luas gabungan -----
  if (overlap) {
    const [flood, slide, both] = [overlap.banjir_tinggi.luas_km2, overlap.longsor_tinggi.luas_km2, overlap.irisan.luas_km2];
    const text = textOf('temuan:gabungan');
    const own = bahaya.id === 'banjir' ? flood : slide;
    if (Math.abs(own - highArea) > 0.001) fail('kelas tinggi di ringkasan berbeda dari di luas gabungan', { ringkasan: highArea, gabungan: own });
    if (both > Math.min(flood, slide) + 0.001) fail('irisan lebih luas dari kelas tinggi yang lebih sempit', { flood, slide, both });
    // Tanpa sel berkelas untuk bahaya yang dibuka, temuan peta bahayanya hanya satu kalimat
    // (tidak ada sel berkelas), jadi kalimat luas gabungan tidak dibuat.
    let expected = null;
    if (bahaya.status !== 'ada') expected = null;
    else if (flood > 0 && slide > 0) {
      if (both === 0) expected = /tidak bertumpang tindih pada data ini/;
      else if (both < 0.01 * Math.min(flood, slide)) expected = /hampir tidak bertumpang tindih \(/;
      else expected = / bertumpang tindih di /;
    } else if (flood > 0 || slide > 0) expected = new RegExp(`hanya ${flood > 0 ? 'banjir' : 'longsor'} yang punya kelas tinggi`);
    if (expected ? !expected.test(text) : text) fail('kalimat luas gabungan tidak sesuai irisannya', { flood, slide, both, text });
    if (/hampir tidak bertumpang/.test(text) && both === 0) fail('"hampir tidak bertumpang" untuk irisan yang persis nol', { text });
  }

  // ----- catatan kejadian -----
  if (riwayat.status === 'ada') {
    const text = textOf('temuan:catatan');
    const row = riwayat.banding_luas?.find((r) => r.kelas === 'tinggi');
    const perClass = Object.values(riwayat.per_kelas).reduce((total, n) => total + n, 0);
    if (perClass !== riwayat.jumlah) fail('jumlah catatan per kelas berbeda dari jumlah catatan', { perClass, jumlah: riwayat.jumlah });
    if (!riwayat.rentang?.awal) fail('ada catatan tetapi rentang tahunnya kosong', {});
    if (/\d{1,2} (Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des)\w* \d{4}/.test(`${text} ${textOf('cerita:catatan')}`)) fail('rentang catatan ditulis setepat hari', { text });
    if (riwayat.jumlah < MIN_RECORDS_FOR_READING) {
      if (!/terlalu sedikit untuk dibandingkan/.test(text)) fail('catatan di bawah batas tetapi tetap ditafsirkan', { text });
    } else if (!row) {
      if (!/raster kelas bahaya belum dimuat/.test(text)) fail('tanpa luas kelas tetapi tidak dikatakan', { text });
    } else if (!(highArea > 0)) {
      if (!/kelas itu tidak ada di wilayah ini/.test(text) || /selang 95/.test(text)) fail('catatan dibandingkan dengan kelas tinggi yang tidak ada', { text });
      if (!/kelas itu tidak ada di wilayah ini/.test(readingHtml(summary))) fail('bacaan catatan di panel membandingkan dengan kelas yang tidak ada', {});
    } else {
      const [lo, hi] = row.selang95_persen;
      let verdict = /Selang itu memuat bagian luasnya/;
      if (lo > row.persen_luas) verdict = /Catatan lebih rapat di kelas tinggi/;
      else if (hi < row.persen_luas) verdict = /Catatan lebih jarang di kelas tinggi/;
      if (!verdict.test(text)) fail('kesimpulan catatan tidak sesuai selangnya', { lo, hi, luas: row.persen_luas, text });
    }
  }

  // ----- fasilitas -----
  if (fasilitas.status === 'ada') {
    const text = textOf('temuan:fasilitas');
    const counted = /^([\d.]+) dari ([\d.]+) fasilitas/.exec(text);
    if (highArea > 0) {
      if (!counted || number(counted[1]) !== fasilitas.di_kelas_tinggi || number(counted[2]) !== fasilitas.jumlah) fail('hitungan fasilitas di kalimat berbeda dari data', { text });
    } else if (counted || !/tidak punya sel kelas .* tinggi|belum bisa dibaca/.test(text)) fail('fasilitas dihitung di kelas tinggi yang tidak ada', { text });
    if (fasilitas.di_kelas_tinggi > fasilitas.jumlah) fail('fasilitas di kelas tinggi melebihi jumlahnya', {});
  }

  // ----- indikasi tiga hari -----
  if (indikasi.status === 'ada') {
    const texts = [textOf('temuan:indikasi'), textOf('cerita:indikasi')];
    const days = indikasi.hari ?? [];
    if (indikasi.level === 0) {
      // Alasan yang tersimpan di run (teks dari aturan indikasi) adalah acuannya; uraian
      // angka per hari hanya turunannya.
      const reached = days.filter((d) => /pemicu hujan tingkat [123]/.test(d.alasan ?? ''));
      const noZone = /tidak ada zona bahaya/.test(indikasi.alasan ?? '');
      const allBelow = days.length > 0 && days.every((d) => /di bawah ambang pemicu/.test(d.alasan ?? ''));
      for (const text of texts) {
        if (/tidak mencapai ambang pemicu/.test(text)) fail('Normal dijelaskan dengan alasan yang tidak tersimpan', { text });
        if (noZone !== /tidak punya titik pantau/.test(text)) fail('Normal tanpa titik pantau tidak ditulis demikian (atau sebaliknya)', { alasan: indikasi.alasan, text });
        if (reached.length > 0 !== /Pemicu hujan tingkat \d tercapai/.test(text)) fail('Normal dengan pemicu tercapai tidak ditulis demikian (atau sebaliknya)', { hari: reached.map((d) => d.alasan), text });
        if (/di bawah ambang pertama/.test(text) && !allBelow) fail('"di bawah ambang pertama" padahal tidak semua hari demikian', { hari: days.map((d) => d.alasan), text });
      }
      const { kind } = normalKind(indikasi);
      note(`indikasi Normal: ${kind ?? 'alasan tidak terurai'}`, {});
      if (noZone !== (summary.titik_pantau.jumlah === 0)) fail('alasan "tidak ada zona" tidak sejalan dengan jumlah titik pantau', { jumlah: summary.titik_pantau.jumlah });
      if (noZone && bahaya.berkelas_km2 >= 1) note('tanpa titik pantau padahal luas berkelas ≥ 1 km²', { berkelas_km2: bahaya.berkelas_km2 });
    } else {
      const peak = days.find((d) => d.tanggal === indikasi.puncak);
      if (!peak) fail('hari puncak tidak ada di daftar hari', { puncak: indikasi.puncak });
      else {
        if (peak.level !== indikasi.level) fail('level hari puncak berbeda dari level wilayah', { puncak: peak.level, wilayah: indikasi.level });
        const rain = /prakiraan hujan ([\d.,]+) mm/.exec(texts[0]);
        if (peak.hujan_mm != null && (!rain || Math.abs(number(rain[1]) - peak.hujan_mm) > 0.051)) fail('hujan hari puncak di kalimat berbeda dari data', { hujan: peak.hujan_mm, text: texts[0] });
      }
      if (!texts[0].includes(`: ${indikasi.label}.`)) fail('level di kalimat berbeda dari data', { label: indikasi.label, text: texts[0] });
    }
  }
  const trail = (summary.jejak_indikasi?.hari ?? []).filter((d) => d.level != null);
  const trailText = /^Dari ([\d.]+) hari .*?, ([\d.]+) hari berlevel/.exec(textOf('temuan:jejak'));
  if (trailText && (number(trailText[1]) !== trail.length || number(trailText[2]) !== trail.filter((d) => d.level > 0).length)) fail('hitungan jejak harian berbeda dari data', { text: textOf('temuan:jejak') });

  // ----- cerita -----
  const spread = scenes.find((scene) => scene.id === 'sebaran');
  const asks = /Di bagian mana kelas tinggi/.test(spread?.text ?? '');
  if (asks !== Boolean(scenes.find((scene) => scene.id === 'petak'))) fail('pertanyaan tentang kelas tinggi tanpa adegan jawabannya (atau sebaliknya)', {});
  for (const scene of scenes) if (scene.text !== scene.beats.map((beat) => beat.text).join(' ')) fail('teks adegan berbeda dari gabungan ketukannya', { adegan: scene.id });

  // ----- medan -----
  if (terrain?.status === 'ada') {
    const reading = terrainReading(terrain, bahaya.id);
    const key = reading.lead === 'slope' ? 'slope' : 'elev';
    for (const k of [...terrain.kelas, terrain.seluruh]) {
      for (const q of [k.lereng_derajat, k.elevasi_m]) if (q && !(q.q1 <= q.median && q.median <= q.q3)) fail('kuartil medan tidak berurutan', { q });
    }
    if (reading.focus) {
      const ranked = ['rendah', 'sedang', 'tinggi'].map((id) => reading.rows.find((row) => row.id === id && row.slope && row.elev)).filter(Boolean);
      const others = ranked.filter((row) => row !== reading.focus);
      const range = textOf('temuan:medan-tumpang');
      if (others.length) {
        const span = (row) => row[key];
        const best = Math.max(...others.map((row) => Math.min(span(reading.focus).q3, span(row).q3) - Math.max(span(reading.focus).q1, span(row).q1)));
        let expected = /tidak bertumpang dengan rentang tengah/;
        if (best === 0) expected = /bertemu tepat di/;
        else if (best > 0) expected = /bertumpang tindih, jadi/;
        if (!expected.test(range)) fail('kalimat rentang tengah tidak sesuai angkanya', { tumpang: best, text: range });
        if (best > 0 && best <= TINY[key]) note('medan: rentang tengah bertumpang sangat tipis', { tumpang: Math.round(best * 10) / 10 });
      }
      const order = textOf('temuan:medan-urutan');
      if (reading.reversal) {
        const gap = Math.abs(reading.reversal.lower[key].median - reading.reversal.higher[key].median);
        if (!/tidak searah/.test(order)) fail('urutan berlawanan tidak ditulis', { text: order });
        note('medan: urutan berlawanan disebut', {});
        if (gap <= TINY[key]) note('medan: urutan berlawanan dengan selisih nilai tengah sangat kecil', { selisih: Math.round(gap * 10) / 10, satuan: key === 'slope' ? '°' : 'm' });
      } else if (order) {
        const steps = ranked.slice(1).map((row, i) => Math.abs(row[key].median - ranked[i][key].median));
        note('medan: urutan searah disebut', {});
        if (Math.min(...steps) <= TINY[key]) note('medan: urutan searah dengan langkah nilai tengah sangat kecil', { langkah: steps.map((step) => Math.round(step * 10) / 10) });
      }
    }
  }
}

// ---------- jalankan ----------
console.log(`Narasi analisis wilayah diperiksa terhadap ${API}${WITH_TERRAIN ? ' (dengan medan)' : ''}`);
let regions = (await get('/api/analisis-wilayah')).wilayah.map((region) => region.kode);
if (option('kode')) regions = option('kode').split(',').map((kode) => kode.trim()).filter(Boolean);
if (option('batas')) regions = regions.slice(0, Number(option('batas')));

const started = Date.now();
let analyses = 0;
const failed = [];
for (const [index, kode] of regions.entries()) {
  try {
    const overlap = await get(`/api/analisis-wilayah/${kode}/tumpang-tindih`);
    for (const hazard of HAZARDS) {
      const summary = await get(`/api/analisis-wilayah/${kode}?bahaya=${hazard}`);
      const terrain = WITH_TERRAIN ? await get(`/api/analisis-wilayah/${kode}/medan?bahaya=${hazard}`) : null;
      where = { kode, bahaya: hazard, nama: summary.wilayah.nama };
      checkRegion(summary, overlap, terrain);
      analyses++;
    }
  } catch (err) {
    failed.push({ kode, galat: err.message });
  }
  if ((index + 1) % 50 === 0) console.log(`  ${index + 1} dari ${regions.length} wilayah, ${Math.round((Date.now() - started) / 1000)} detik, ${violations.length} pelanggaran`);
}

const byRule = new Map();
for (const violation of violations) byRule.set(violation.aturan, [...(byRule.get(violation.aturan) ?? []), violation]);
console.log(`\n${analyses} analisis (${regions.length} wilayah × ${HAZARDS.length} bahaya), ${sentences} kalimat, ${Math.round((Date.now() - started) / 1000)} detik`);
if (failed.length) console.log(`  ${failed.length} wilayah gagal dimuat: ${failed.slice(0, 5).map((f) => `${f.kode} (${f.galat})`).join('; ')}`);
console.log(violations.length ? `\nPELANGGARAN: ${violations.length} pada ${byRule.size} aturan` : '\nTidak ada kalimat yang berlawanan dengan angkanya.');
for (const [rule, list] of byRule) {
  console.log(`  ✗ ${rule}: ${list.length}`);
  for (const item of list.slice(0, 3)) console.log(`      ${item.kode} ${item.bahaya} ${item.nama}: ${item.text ?? JSON.stringify(item)}`);
}
console.log('\nCatatan (bukan pelanggaran):');
for (const [name, list] of [...notes].sort()) console.log(`  · ${name}: ${list.length}`);

const report = {
  api: API,
  diperiksa_pada: new Date().toISOString(),
  dengan_medan: WITH_TERRAIN,
  wilayah: regions.length,
  analisis: analyses,
  kalimat: sentences,
  gagal_dimuat: failed,
  pelanggaran: violations,
  catatan: Object.fromEntries([...notes].sort().map(([name, list]) => [name, { jumlah: list.length, contoh: list.slice(0, 20) }])),
};
await mkdir(RESULTS, { recursive: true });
// Nama berkas memuat port, supaya dua server lokal tidak saling menimpa laporannya.
const file = join(RESULTS, `cek-narasi-${new URL(API).host.replace(/[^a-z0-9.-]/gi, '_')}${WITH_TERRAIN ? '-medan' : ''}.json`);
await writeFile(file, `${JSON.stringify(report, null, 2)}\n`);
console.log(`\nLaporan: ${file}`);
process.exit(violations.length || failed.length ? 1 : 0);
