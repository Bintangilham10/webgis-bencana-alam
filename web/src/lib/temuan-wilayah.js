// "Yang terbaca dari data": temuan satu wilayah yang disusun otomatis dari angka
// analisisnya sendiri (ringkasan, luas gabungan, medan). Dipakai panel, cerita peta,
// dan infografis, supaya ketiganya mengatakan hal yang sama.
//
// Aturannya:
//   - Tiap kalimat memuat angka wilayah itu, dan hanya dibuat bila datanya ada dan
//     syaratnya terpenuhi. Tidak ada angka atau nama wilayah yang ditulis tetap di sini.
//   - Kalimatnya deskriptif: apa yang terukur dan seberapa besar. Tidak ada kalimat
//     sebab-akibat, dan tidak ada bobot, ambang ilmiah, atau kelas baru. Ambang yang
//     dipakai hanya untuk memilih kata ("lebih dari separuh" bila di atas 50%).
//   - Tiap temuan membawa jenis buktinya (peta bahaya, medan, kejadian tercatat,
//     fasilitas, indikasi), karena kelimanya berbeda sifat dan tidak boleh dibaca
//     sebagai satu hal: peta kelas bukan catatan kejadian, dan indikasi tiga hari
//     bukan peta kelas.
import { classMeta, count, hazardNoun, indicationPeriod, indicationPeriodSpoken, km2 as km2Text, pct as pctText, shortDate, spokenName } from './analisis-wilayah.js';
import { formatDecimal, formatNumber } from './format.js';
import { elevationNumber, slopeNumber, terrainReading, WHOLE_REGION } from './medan-kelas.js';

// Jenis bukti, dalam urutan tampil, dengan batas tafsir masing-masing.
export const EVIDENCE = [
  { id: 'bahaya', label: 'Peta bahaya', limit: 'Kelas bahaya InaRISK BNPB: peta, bukan catatan kejadian dan bukan prakiraan.' },
  { id: 'medan', label: 'Medan', limit: 'Deskripsi letak kelas pada data elevasi; bukan penjelasan sebab dan bukan model kerawanan.' },
  { id: 'kejadian', label: 'Kejadian tercatat', limit: 'Hanya kejadian yang dilaporkan dan diperiksa PVMBG.' },
  { id: 'fasilitas', label: 'Fasilitas', limit: 'OpenStreetMap tidak lengkap di semua daerah; bukan jumlah penduduk terpapar.' },
  { id: 'indikasi', label: 'Indikasi 3 hari', limit: 'Indikasi sistem dari prakiraan hujan; bukan peringatan resmi dan bukan kepastian kejadian.' },
];

// Di bawah jumlah ini perbandingan catatan dengan luas kelas tidak ditafsirkan.
export const MIN_RECORDS_FOR_READING = 10;
// Bagian irisan terhadap kelas tinggi yang lebih sempit; di bawahnya disebut "hampir tidak".
const NEGLIGIBLE_OVERLAP = 0.01;
// Jejak level harian baru disebut bila yang tersimpan paling sedikit sekian hari.
const MIN_TRAIL_DAYS = 7;

// Satuan untuk dibaca di layar (simbol) atau dibacakan (ditulis lengkap, tanpa nol di
// belakang koma, seperti narasi cerita).
const spokenNumber = (value, digits = 1) => formatDecimal(value, digits);
const UNITS = {
  layar: {
    pct: (v) => (v > 0 && v < 0.05 ? 'kurang dari 0,1%' : `${pctText(v)}%`),
    km2: (v) => `${km2Text(v)} km²`,
    deg: (v) => `${slopeNumber(v)}°`,
    m: (v) => `${elevationNumber(v)} m`,
    mm: (v) => `${formatDecimal(v, 1)} mm`,
    degRange: (q) => `${slopeNumber(q.q1)}–${slopeNumber(q.q3)}°`,
    mRange: (q) => `${elevationNumber(q.q1)}–${elevationNumber(q.q3)} m`,
    interval: (lo, hi) => `selang 95% ${pctText(lo)}–${pctText(hi)}%`,
    period: (indikasi) => indicationPeriod(indikasi),
    name: (name) => name,
  },
  suara: {
    pct: (v) => `${v > 0 && v < 0.05 ? 'kurang dari 0,1' : spokenNumber(v)} persen`,
    km2: (v) => `${spokenNumber(v, v !== 0 && Math.abs(v) < 10 ? 2 : 1)} kilometer persegi`,
    deg: (v) => `${spokenNumber(v)} derajat`,
    m: (v) => `${formatNumber(v)} meter`,
    mm: (v) => `${spokenNumber(v)} milimeter`,
    degRange: (q) => `${spokenNumber(q.q1)} sampai ${spokenNumber(q.q3)} derajat`,
    mRange: (q) => `${formatNumber(q.q1)} sampai ${formatNumber(q.q3)} meter`,
    interval: (lo, hi) => `selang 95 persen ${spokenNumber(lo)} sampai ${spokenNumber(hi)}`,
    period: (indikasi) => indicationPeriodSpoken(indikasi),
    name: spokenName,
  },
};

const className = (id) => classMeta(id).label.toLowerCase();
// "rendah 5,9°, sedang 7,4°, tinggi 11,6°"
const listing = (parts) => (parts.length <= 2 ? parts.join(' dan ') : `${parts.slice(0, -1).join(', ')}, dan ${parts.at(-1)}`);

// ---------- Peta bahaya ----------
function hazardFindings(summary, overlap, u) {
  const { bahaya, wilayah } = summary;
  const noun = hazardNoun(bahaya.id);
  const nama = u.name(wilayah.nama);
  const make = (id, text, section = 'kelas') => ({ id, evidence: 'bahaya', text, section });
  if (bahaya.status === 'belum_dimuat') return [make('kelas', `Kelas bahaya ${noun} belum dimuat ke basis data ini, jadi sebarannya belum bisa dibaca.`)];
  if (bahaya.status === 'tanpa_kelas') {
    return [make('kelas', `Raster kelas bahaya ${noun} tidak memuat sel berkelas di ${nama}: indeksnya nol atau tanpa nilai pada data ini, dan itu tidak berarti aman.`)];
  }
  const out = [];
  const high = bahaya.kelas.find((k) => k.id === 'tinggi');
  if (high.luas_km2 > 0) out.push(make('kelas', `${u.pct(high.persen_wilayah)} luas ${nama} (${u.km2(high.luas_km2)}) berada di kelas bahaya ${noun} tinggi.`));
  else out.push(make('kelas', `Tidak ada bagian ${nama} yang masuk kelas bahaya ${noun} tinggi; ${u.pct(bahaya.berkelas_persen)} wilayahnya berkelas rendah atau sedang.`));
  if (bahaya.tanpa_kelas_persen > 50) {
    const much = bahaya.tanpa_kelas_persen >= 95 ? 'Hampir seluruh wilayah' : 'Lebih dari separuh wilayah';
    out.push(make('tanpa-kelas', `${much} (${u.pct(bahaya.tanpa_kelas_persen)}) tidak berkelas pada data ini; itu berarti indeks nol atau tanpa nilai, bukan aman.`));
  }

  const patch = bahaya.petak_tinggi;
  if (patch && high.luas_km2 > 0) {
    const area = u.km2(patch.terluas_km2);
    const share = u.pct(patch.persen_kelas);
    let text;
    if (patch.persen_kelas >= 99.5) text = `Kelas tinggi berupa satu bidang yang bersambung seluas ${area}.`;
    else if (patch.persen_kelas > 50) text = `Lebih dari separuh kelas tinggi (${share}) berada di satu bidang yang bersambung seluas ${area}.`;
    else if (patch.persen_kelas < 25) text = `Kelas tinggi tidak terkumpul di satu tempat: bidang terluasnya yang bersambung (${area}) hanya ${share} dari seluruh kelas tinggi.`;
    else text = `Bidang kelas tinggi terluas yang bersambung seluas ${area}, ${share} dari seluruh kelas tinggi.`;
    out.push(make('petak', text));
  }

  // Dua bahaya: irisan kelas tinggi banjir dan longsor (grid yang sama).
  if (overlap) {
    const [flood, slide, both] = [overlap.banjir_tinggi.luas_km2, overlap.longsor_tinggi.luas_km2, overlap.irisan.luas_km2];
    const union = u.pct(overlap.gabungan.persen_wilayah);
    if (flood > 0 && slide > 0) {
      const text =
        both < NEGLIGIBLE_OVERLAP * Math.min(flood, slide)
          ? `Kelas tinggi banjir (${u.km2(flood)}) dan kelas tinggi longsor (${u.km2(slide)}) hampir tidak bertumpang tindih (${u.km2(both)}); gabungan uniknya ${union} wilayah.`
          : `Kelas tinggi banjir (${u.km2(flood)}) dan kelas tinggi longsor (${u.km2(slide)}) bertumpang tindih di ${u.km2(both)}; gabungan uniknya ${union} wilayah, bukan jumlah dua persentasenya.`;
      out.push(make('gabungan', text, 'gabungan'));
    } else if (flood > 0 || slide > 0) {
      const [present, absent, area] = flood > 0 ? ['banjir', 'longsor', flood] : ['longsor', 'banjir', slide];
      out.push(make('gabungan', `Dari dua bahaya yang dipetakan, hanya ${present} yang punya kelas tinggi di wilayah ini (${u.km2(area)}); kelas tinggi ${absent} tidak ada pada data ini.`, 'gabungan'));
    }
  }
  return out;
}

// ---------- Medan ----------
function terrainFindings(summary, terrain, u) {
  const reading = terrainReading(terrain, summary.bahaya.id);
  if (!reading?.focus) return [];
  const { rows, focus, reversal, lead } = reading;
  // about = kelas yang sedang dibicarakan kalimat itu (untuk disorot di peta cerita).
  const make = (id, text, about = null) => ({ id, evidence: 'medan', text, section: 'medan', about });
  const slope = lead === 'slope';
  const value = (row) => (slope ? u.deg(row.slope.median) : u.m(row.elev.median));
  const range = (row) => (slope ? u.degRange(row.slope) : u.mRange(row.elev));
  const span = (row) => (slope ? row.slope : row.elev);
  const measure = slope ? 'lereng' : 'ketinggian';
  const out = [];

  const all = rows.find((row) => row.id === WHOLE_REGION && row.slope && row.elev);
  if (all) out.push(make('medan-fokus', `Nilai tengah ${measure} sel kelas ${className(focus.id)} ${value(focus)}, dibanding ${value(all)} untuk seluruh sel wilayah.`, focus.id));

  // Urutan nilai tengah terhadap urutan kelas (hanya kelas yang selnya cukup).
  const ranked = ['rendah', 'sedang', 'tinggi'].map((id) => rows.find((row) => row.id === id && row.slope && row.elev)).filter(Boolean);
  if (reversal) {
    const { lower, higher } = reversal;
    out.push(
      make(
        'medan-urutan',
        slope
          ? `Kelas ${className(lower.id)} lebih curam daripada kelas ${className(higher.id)}: nilai tengah lerengnya ${value(lower)}, dibanding ${value(higher)}. Urutan kelas tidak searah dengan lereng pada data ini.`
          : `Kelas ${className(lower.id)} terletak lebih rendah daripada kelas ${className(higher.id)}: nilai tengah ketinggiannya ${value(lower)}, dibanding ${value(higher)}. Urutan kelas tidak searah dengan ketinggian pada data ini.`,
        lower.id,
      ),
    );
  } else if (ranked.length >= 2) {
    const strict = ranked.every((row, i) => i === 0 || (slope ? row.slope.median > ranked[i - 1].slope.median : row.elev.median < ranked[i - 1].elev.median));
    if (strict) {
      const parts = listing(ranked.map((row) => `${className(row.id)} ${value(row)}`));
      out.push(make('medan-urutan', slope ? `Nilai tengah lereng naik bersama kelasnya: ${parts}.` : `Nilai tengah ketinggian turun bersama kelasnya: ${parts}.`));
    }
  }

  // Rentang tengah (kuartil pertama sampai ketiga) kelas tertinggi terhadap kelas lain:
  // bila bertumpang, ukuran itu saja tidak membedakan kedua kelas pada data ini.
  const others = ranked.filter((row) => row !== focus);
  if (others.length) {
    const overlapOf = (row) => Math.min(span(focus).q3, span(row).q3) - Math.max(span(focus).q1, span(row).q1);
    const closest = others.reduce((best, row) => (overlapOf(row) > overlapOf(best) ? row : best));
    const where = slope ? 'berlereng' : 'berada di ketinggian';
    if (overlapOf(closest) > 0) {
      out.push(
        make(
          'medan-tumpang',
          `Separuh sel kelas ${className(focus.id)} ${where} ${range(focus)}, dan separuh sel kelas ${className(closest.id)} ${range(closest)}: kedua rentang itu bertumpang tindih, jadi pada data ini ${measure} saja tidak membedakan kedua kelas.`,
          focus.id,
        ),
      );
    } else {
      out.push(
        make('medan-tumpang', `Separuh sel kelas ${className(focus.id)} ${where} ${range(focus)}; rentang itu tidak bertumpang dengan rentang tengah kelas ${listing(others.map((row) => `${className(row.id)} (${range(row)})`))}.`, focus.id),
      );
    }
  }
  return out;
}

// ---------- Kejadian tercatat ----------
// Bacaan catatan longsor terhadap luas kelas tinggi: bagian catatan dengan selang
// Wilson 95%, lalu apakah selang itu memuat bagian luasnya. null bila tidak ada baris.
function readRecords(rows, total, u) {
  if (!rows) return null;
  if (total < MIN_RECORDS_FOR_READING) {
    return { share: null, verdict: `Dengan ${count(total)} catatan, sebarannya terlalu sedikit untuk dibandingkan dengan luas kelas. Angka di tabel hanya menggambarkan catatan yang ada.` };
  }
  const high = rows.find((row) => row.kelas === 'tinggi');
  const [lo, hi] = high.selang95_persen;
  const share = `${u.pct(high.persen_catatan)} catatan (${u.interval(lo, hi)}) jatuh di kelas tinggi, yang luasnya ${u.pct(high.persen_luas)} wilayah`;
  let verdict;
  if (lo > high.persen_luas) verdict = 'Catatan lebih rapat di kelas tinggi daripada bila tersebar merata menurut luas.';
  else if (hi < high.persen_luas) verdict = 'Catatan lebih jarang di kelas tinggi daripada bila tersebar merata menurut luas.';
  else verdict = 'Selang itu memuat bagian luasnya, jadi data ini belum menunjukkan catatan lebih rapat di kelas tinggi.';
  return { share, verdict };
}

// spoken = satuan ditulis lengkap untuk dibacakan (cerita peta).
export const recordsReading = (rows, total, { spoken = false } = {}) => readRecords(rows, total, spoken ? UNITS.suara : UNITS.layar);

function recordFindings(summary, u) {
  const { riwayat, wilayah } = summary;
  const make = (text) => [{ id: 'catatan', evidence: 'kejadian', text, section: 'riwayat' }];
  if (riwayat.status === 'tanpa_inventaris') return make('SIGAP belum punya inventaris kejadian banjir bertitik, jadi sebaran kelas ini belum bisa dibandingkan dengan kejadian yang tercatat.');
  if (riwayat.status === 'kosong') return make(`Arsip PVMBG yang tersedia tidak memuat catatan gerakan tanah di dalam ${u.name(wilayah.nama)}; itu tidak berarti tidak pernah terjadi longsor.`);
  if (riwayat.status !== 'ada') return [];
  if (riwayat.jumlah < MIN_RECORDS_FOR_READING || !riwayat.banding_luas) {
    return make(`${count(riwayat.jumlah)} catatan gerakan tanah PVMBG jatuh di dalam ${u.name(wilayah.nama)}: terlalu sedikit untuk dibandingkan dengan luas kelas.`);
  }
  const reading = readRecords(riwayat.banding_luas, riwayat.jumlah, u);
  return make(`Dari ${count(riwayat.jumlah)} catatan gerakan tanah PVMBG, ${reading.share}. ${reading.verdict}`);
}

// ---------- Fasilitas dan indikasi ----------
function facilityFindings(summary, u) {
  const { fasilitas, bahaya, wilayah } = summary;
  const make = (text) => [{ id: 'fasilitas', evidence: 'fasilitas', text, section: 'fasilitas' }];
  // Tidak ada yang terpetakan: itu keterangan tentang petanya, bukan tentang wilayahnya.
  if (fasilitas.status !== 'ada') {
    return make(`Tidak ada tempat evakuasi atau fasilitas penting yang terpetakan di OpenStreetMap di dalam ${u.name(wilayah.nama)}; itu keterbatasan peta, bukan bukti fasilitasnya tidak ada.`);
  }
  return make(`${count(fasilitas.di_kelas_tinggi)} dari ${count(fasilitas.jumlah)} fasilitas yang terpetakan di OpenStreetMap berada di sel kelas ${hazardNoun(bahaya.id)} tinggi.`);
}

function indicationFindings(summary, u) {
  const { indikasi, bahaya, jejak_indikasi: trail } = summary;
  const noun = hazardNoun(bahaya.id);
  const make = (id, text) => ({ id, evidence: 'indikasi', text, section: 'indikasi' });
  const out = [];
  if (indikasi.status === 'ada') {
    const period = u.period(indikasi);
    if (indikasi.level > 0) {
      const peak = indikasi.hari.find((d) => d.tanggal === indikasi.puncak);
      const rain = peak?.hujan_mm == null ? '' : ` Puncaknya ${shortDate(indikasi.puncak)}, dengan prakiraan hujan ${u.mm(peak.hujan_mm)} di titik penentu.`;
      out.push(make('indikasi', `Indikasi SIGAP ${noun} ${period}: ${indikasi.label}.${rain}`));
    } else out.push(make('indikasi', `Indikasi SIGAP ${noun} ${period}: Normal; prakiraan hujan di titik pantau tidak mencapai ambang pemicu.`));
  } else if (indikasi.alasan) out.push(make('indikasi', `Indikasi tiga hari tidak tersedia saat ini: ${indikasi.alasan}`));
  const stored = trail?.hari?.length ?? 0;
  if (stored >= MIN_TRAIL_DAYS) {
    const raised = trail.hari.filter((d) => d.level > 0).length;
    out.push(make('jejak', `Dari ${count(stored)} hari yang levelnya tersimpan dalam ${count(trail.jumlah_hari)} hari terakhir, ${count(raised)} hari berlevel Waspada ke atas.`));
  }
  return out;
}

// Seluruh temuan satu wilayah, berurutan menurut jenis buktinya. overlap dan terrain
// boleh null (belum tiba atau gagal): temuan yang bergantung padanya tidak dibuat.
// spoken = satuan ditulis lengkap untuk dibacakan.
export function buildFindings({ summary, overlap = null, terrain = null }, { spoken = false } = {}) {
  const u = spoken ? UNITS.suara : UNITS.layar;
  return [
    ...hazardFindings(summary, overlap, u),
    ...terrainFindings(summary, terrain?.status === 'ada' ? terrain : null, u),
    ...recordFindings(summary, u),
    ...facilityFindings(summary, u),
    ...indicationFindings(summary, u),
  ];
}

// Temuan dikelompokkan per jenis bukti, dalam urutan EVIDENCE; jenis tanpa temuan dilewati.
export function groupFindings(findings) {
  return EVIDENCE.map((evidence) => ({ ...evidence, items: findings.filter((finding) => finding.evidence === evidence.id) })).filter((group) => group.items.length);
}
