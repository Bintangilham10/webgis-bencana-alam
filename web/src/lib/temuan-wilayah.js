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
//   - Kalimat tidak mengatakan lebih daripada angkanya. Hitungan (jumlah bidang, irisan
//     yang persis nol, ada atau tidaknya kelas) dibaca dari hitungannya sendiri, bukan
//     disimpulkan dari persentase yang sudah dibulatkan; bagian yang ada tidak ditulis
//     nol, dan bagian yang belum seluruhnya tidak ditulis 100%. Alasan sebuah level
//     hanya ditulis bila tersimpan di run-nya. Kalimat ini diperiksa terhadap data
//     semua kab/kota dengan e2e/scripts/cek-narasi.mjs.
import {
  areaKind,
  classMeta,
  count,
  facilityReading,
  hazardNoun,
  highHints,
  indicationPeriod,
  indicationPeriodSpoken,
  km2 as km2Text,
  oneDecimal,
  pct as pctText,
  shareKind,
  shortDate,
  spokenName,
} from './analisis-wilayah.js';
import { capitalize, formatDecimal, formatNumber } from './format.js';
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
// Dari bagian ini (%), bidang terluas disebut bersama jumlah seluruh bidangnya.
const DOMINANT_PATCH_PERCENT = 99.5;
// Jejak level harian baru disebut bila yang tersimpan paling sedikit sekian hari.
const MIN_TRAIL_DAYS = 7;

// Satuan untuk dibaca di layar (simbol) atau dibacakan (ditulis lengkap, tanpa nol di
// belakang koma, seperti narasi cerita).
// Persen dan luas mengikuti shareKind dan areaKind (lib/analisis-wilayah.js): bagian
// yang ada tidak ditulis nol, dan bagian yang belum seluruhnya tidak ditulis 100.
// hints = { some, partial } bila keadaannya diketahui dari angka lain.
const spokenNumber = (value, digits = 1) => formatDecimal(value, digits);
const SHARE_WORDS = { kecil: 'kurang dari 0,1', hampir: 'lebih dari 99,9' };
const SMALL_AREA = 'kurang dari 0,01';
const UNITS = {
  layar: {
    pct: (v, hints) => `${SHARE_WORDS[shareKind(v, hints)] ?? pctText(v, hints)}%`,
    km2: (v) => `${areaKind(v) === 'kecil' ? SMALL_AREA : km2Text(v)} km²`,
    deg: (v) => `${slopeNumber(v)}°`,
    m: (v) => `${elevationNumber(v)} m`,
    mm: (v) => `${formatDecimal(v, 1)} mm`,
    degRange: (q) => `${slopeNumber(q.q1)}–${slopeNumber(q.q3)}°`,
    mRange: (q) => `${elevationNumber(q.q1)}–${elevationNumber(q.q3)} m`,
    interval: (lo, hi) => `selang 95% ${oneDecimal(lo)}–${oneDecimal(hi)}%`,
    period: (indikasi) => indicationPeriod(indikasi),
    day: (isoDate) => shortDate(isoDate),
    name: (name) => name,
  },
  suara: {
    pct: (v, hints) => `${SHARE_WORDS[shareKind(v, hints)] ?? spokenNumber(v)} persen`,
    km2: (v) => `${areaKind(v) === 'kecil' ? SMALL_AREA : spokenNumber(v, v !== 0 && Math.abs(v) < 10 ? 2 : 1)} kilometer persegi`,
    deg: (v) => `${spokenNumber(v)} derajat`,
    m: (v) => `${formatNumber(v)} meter`,
    mm: (v) => `${spokenNumber(v)} milimeter`,
    degRange: (q) => `${spokenNumber(q.q1)} sampai ${spokenNumber(q.q3)} derajat`,
    mRange: (q) => `${formatNumber(q.q1)} sampai ${formatNumber(q.q3)} meter`,
    interval: (lo, hi) => `selang 95 persen ${spokenNumber(lo)} sampai ${spokenNumber(hi)}`,
    period: (indikasi) => indicationPeriodSpoken(indikasi),
    day: (isoDate) => longDate(isoDate),
    name: spokenName,
  },
};

const dayMonthLong = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const longDate = (isoDate) => dayMonthLong.format(new Date(`${isoDate}T00:00:00Z`));
const className = (id) => classMeta(id).label.toLowerCase();
// "rendah 5,9°, sedang 7,4°, tinggi 11,6°"
const listing = (parts) => (parts.length <= 2 ? parts.join(' dan ') : `${parts.slice(0, -1).join(', ')}, dan ${parts.at(-1)}`);

// ---------- Bidang kelas tinggi terluas ----------
// Yang terbaca dari bidang terluas (bahaya.petak_tinggi). Jumlah bidang dibaca dari
// geometrinya (jumlah_bagian), bukan dari persentasenya: bidang terluas bisa mencakup
// 99,6% kelas tinggi sementara masih ada delapan bidang kecil lain, dan persennya bisa
// membulat ke 100% selagi bidangnya masih beberapa.
//   single    seluruh kelas tinggi satu bidang (jumlah_bagian = 1);
//   dominant  beberapa bidang, dan yang terluas dari 99,5% ke atas: jumlahnya disebut;
//   share     bagian bidang terluas terhadap seluruh kelas tinggi, sebagai kalimat;
//   area      luas bidang terluas.
function readPatch(patch, u) {
  const single = patch.jumlah_bagian === 1;
  return {
    single,
    dominant: patch.jumlah_bagian > 1 && patch.persen_kelas >= DOMINANT_PATCH_PERCENT,
    patches: patch.jumlah_bagian,
    share: u.pct(patch.persen_kelas, { some: true, partial: !single }),
    area: u.km2(patch.terluas_km2),
  };
}
// spoken = satuan ditulis lengkap untuk dibacakan (cerita peta).
export const patchReading = (patch, { spoken = false } = {}) => readPatch(patch, spoken ? UNITS.suara : UNITS.layar);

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
  if (high.luas_km2 > 0) out.push(make('kelas', `${u.pct(high.persen_wilayah, highHints(bahaya))} luas ${nama} (${u.km2(high.luas_km2)}) berada di kelas bahaya ${noun} tinggi.`));
  else {
    // status 'ada' = ada sel berkelas; tanpa kelas tinggi, semuanya rendah atau sedang.
    const classed = u.pct(bahaya.berkelas_persen, { some: true, partial: bahaya.tanpa_kelas_km2 > 0 });
    out.push(make('kelas', `Tidak ada bagian ${nama} yang masuk kelas bahaya ${noun} tinggi; ${classed} wilayahnya berkelas rendah atau sedang.`));
  }
  if (bahaya.tanpa_kelas_persen > 50) {
    const much = bahaya.tanpa_kelas_persen >= 95 ? 'Hampir seluruh wilayah' : 'Lebih dari separuh wilayah';
    // Di cabang ini selalu ada sel berkelas, jadi bagian tanpa kelas belum seluruh wilayah.
    out.push(make('tanpa-kelas', `${much} (${u.pct(bahaya.tanpa_kelas_persen, { some: true, partial: true })}) tidak berkelas pada data ini; itu berarti indeks nol atau tanpa nilai, bukan aman.`));
  }

  const patch = bahaya.petak_tinggi;
  if (patch && high.luas_km2 > 0) {
    const { single, dominant, patches, share, area } = readPatch(patch, u);
    let text;
    if (single) text = `Kelas tinggi berupa satu bidang yang bersambung seluas ${area}.`;
    else if (dominant) text = `Kelas tinggi terdiri dari ${count(patches)} bidang. Bidang terluas mencakup ${area} atau ${share} dari total luas kelas tinggi.`;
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
      const classes = `Kelas tinggi banjir (${u.km2(flood)}) dan kelas tinggi longsor (${u.km2(slide)})`;
      let text;
      // Kedua raster memakai grid yang sama, jadi irisan nol berarti tidak ada sel yang
      // berkelas tinggi di keduanya: itu "tidak", bukan "hampir tidak".
      if (!(both > 0)) text = `${classes} tidak bertumpang tindih pada data ini; gabungan uniknya ${union} wilayah.`;
      else if (both < NEGLIGIBLE_OVERLAP * Math.min(flood, slide)) text = `${classes} hampir tidak bertumpang tindih (${u.km2(both)}); gabungan uniknya ${union} wilayah.`;
      else text = `${classes} bertumpang tindih di ${u.km2(both)}; gabungan uniknya ${union} wilayah, bukan jumlah dua persentasenya.`;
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
  // bila bertumpang, ukuran itu saja tidak membedakan kedua kelas pada data ini. Dua
  // rentang yang ujungnya sama pada angka yang tampil ("5–6 m" dan "6–8 m") ditulis
  // bertemu di ujung itu: menyebutnya "tidak bertumpang" berlawanan dengan angkanya.
  const others = ranked.filter((row) => row !== focus);
  if (others.length) {
    const overlapOf = (row) => Math.min(span(focus).q3, span(row).q3) - Math.max(span(focus).q1, span(row).q1);
    const closest = others.reduce((best, row) => (overlapOf(row) > overlapOf(best) ? row : best));
    const where = slope ? 'berlereng' : 'berada di ketinggian';
    if (overlapOf(closest) === 0) {
      const meet = Math.max(span(focus).q1, span(closest).q1);
      out.push(
        make(
          'medan-tumpang',
          `Separuh sel kelas ${className(focus.id)} ${where} ${range(focus)}, dan separuh sel kelas ${className(closest.id)} ${range(closest)}: kedua rentang itu bertemu tepat di ${slope ? u.deg(meet) : u.m(meet)}.`,
          focus.id,
        ),
      );
    } else if (overlapOf(closest) > 0) {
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
// Wilson 95%, lalu apakah selang itu memuat bagian luasnya. null bila tidak ada baris
// (raster kelas belum dimuat, atau tidak ada catatan).
function readRecords(summary, u) {
  const { riwayat, bahaya } = summary;
  const rows = riwayat.banding_luas;
  const total = riwayat.jumlah;
  if (!rows) return null;
  if (total < MIN_RECORDS_FOR_READING) {
    return { share: null, verdict: `Dengan ${count(total)} catatan, sebarannya terlalu sedikit untuk dibandingkan dengan luas kelas. Angka di tabel hanya menggambarkan catatan yang ada.` };
  }
  const high = rows.find((row) => row.kelas === 'tinggi');
  // Wilayah tanpa kelas tinggi: tidak ada luas untuk dibandingkan, dan "0% catatan di
  // kelas yang luasnya 0%" bukan sebuah temuan.
  const highArea = bahaya.kelas?.find((k) => k.id === 'tinggi')?.luas_km2 ?? 0;
  if (!(highArea > 0)) {
    return {
      share: 'tidak ada catatan yang jatuh di kelas tinggi; kelas itu tidak ada di wilayah ini pada data ini',
      verdict: 'Perbandingan dengan luas kelas tinggi tidak dibuat.',
    };
  }
  const [lo, hi] = high.selang95_persen;
  // persen_luas dibulatkan server ke satu desimal: kelas tinggi yang ada tetapi sempit
  // tidak ditulis 0,0%.
  const share = `${u.pct(high.persen_catatan, { some: high.catatan > 0, partial: high.catatan < total })} catatan (${u.interval(lo, hi)}) jatuh di kelas tinggi, yang luasnya ${u.pct(high.persen_luas, { some: true, partial: true })} wilayah`;
  let verdict;
  if (lo > high.persen_luas) verdict = 'Catatan lebih rapat di kelas tinggi daripada bila tersebar merata menurut luas.';
  else if (hi < high.persen_luas) verdict = 'Catatan lebih jarang di kelas tinggi daripada bila tersebar merata menurut luas.';
  else verdict = 'Selang itu memuat bagian luasnya, jadi data ini belum menunjukkan catatan lebih rapat di kelas tinggi.';
  return { share, verdict };
}

// spoken = satuan ditulis lengkap untuk dibacakan (cerita peta).
export const recordsReading = (summary, { spoken = false } = {}) => readRecords(summary, spoken ? UNITS.suara : UNITS.layar);

function recordFindings(summary, u) {
  const { riwayat, wilayah } = summary;
  const make = (text) => [{ id: 'catatan', evidence: 'kejadian', text, section: 'riwayat' }];
  if (riwayat.status === 'tanpa_inventaris') return make('SIGAP belum punya inventaris kejadian banjir bertitik, jadi sebaran kelas ini belum bisa dibandingkan dengan kejadian yang tercatat.');
  if (riwayat.status === 'kosong') return make(`Arsip PVMBG yang tersedia tidak memuat catatan gerakan tanah di dalam ${u.name(wilayah.nama)}; itu tidak berarti tidak pernah terjadi longsor.`);
  if (riwayat.status !== 'ada') return [];
  const inside = `${count(riwayat.jumlah)} catatan gerakan tanah PVMBG jatuh di dalam ${u.name(wilayah.nama)}`;
  if (riwayat.jumlah < MIN_RECORDS_FOR_READING) return make(`${inside}: terlalu sedikit untuk dibandingkan dengan luas kelas.`);
  // Catatannya cukup, tetapi tidak ada luas kelas untuk dibandingkan.
  if (!riwayat.banding_luas) return make(`${inside}; raster kelas bahaya belum dimuat, jadi belum bisa dibandingkan dengan luas kelas.`);
  const reading = readRecords(summary, u);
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
  // Tanpa kelas tinggi di wilayah ini fasilitas tidak dihitung "0 dari N di kelas tinggi"
  // (facilityReading di lib/analisis-wilayah.js, dipakai juga panel dan lembar).
  const reading = facilityReading(summary);
  if (!reading.counted) return make(`${count(fasilitas.jumlah)} fasilitas yang terpetakan di OpenStreetMap berada di dalam ${u.name(wilayah.nama)}; ${reading.why}.`);
  return make(`${count(fasilitas.di_kelas_tinggi)} dari ${count(fasilitas.jumlah)} fasilitas yang terpetakan di OpenStreetMap berada di sel kelas ${hazardNoun(bahaya.id)} tinggi.`);
}

// Mengapa level tiga harinya Normal, sejauh yang tersimpan di run itu. Level Normal
// tidak selalu berarti hujannya di bawah ambang: pada matriks level, pemicu tingkat 1
// di titik berkelas rendah tetap Normal, dan wilayah tanpa titik pantau untuk bahaya
// itu selalu Normal tanpa hitungan hujan. Yang tersimpan per hari hanya titik penentunya
// (titik dengan level tertinggi, lalu hujan terbanyak), jadi kalimatnya tentang titik
// itu, bukan tentang semua titik pantau.
//   tanpa_titik  indikasi itu tidak punya titik pantau bahaya ini di wilayah itu;
//   pemicu       pemicu hujan tercapai di titik penentu, tetapi pasangannya dengan
//                kelas di titik itu berlevel Normal (days = harinya);
//   di_bawah     skor di titik penentu tiap hari di bawah ambang pertama;
//   null         alasannya tidak terurai (aturan lama, atau ada hari tanpa data).
// Tingkat pemicu dan kelas zona di uraian dibaca server dari alasan yang tersimpan,
// jadi dipakai juga bila skor yang dihitung ulang dari hujan bulat tidak cocok (cocok = false).
export function normalKind(indikasi) {
  if (!indikasi.titik) return { kind: 'tanpa_titik' };
  const days = indikasi.hari ?? [];
  const parsed = days.map((d) => d.uraian ?? null);
  const reached = days.filter((d, i) => parsed[i]?.tingkat_pemicu >= 1);
  if (reached.length) return { kind: 'pemicu', days: reached };
  if (days.length && parsed.every(Boolean)) return { kind: 'di_bawah' };
  return { kind: null };
}
function readNormal(indikasi, hazardId, u) {
  const { kind, days } = normalKind(indikasi);
  const noun = hazardNoun(hazardId);
  if (kind === 'tanpa_titik') return `Wilayah ini tidak punya titik pantau ${noun} pada indikasi ini, jadi level itu tidak dihitung dari prakiraan hujan.`;
  if (kind === 'pemicu') {
    const tier = Math.max(...days.map((d) => d.uraian.tingkat_pemicu));
    const zones = [...new Set(days.map((d) => (d.uraian.kelas_zona ? `berkelas ${d.uraian.kelas_zona}` : 'berada di luar zona bahaya')))];
    return `Pemicu hujan tingkat ${tier} tercapai pada ${listing(days.map((d) => u.day(d.tanggal)))} di titik penentu yang ${zones.join(' atau ')}; pada aturan SIGAP pasangan itu berlevel Normal.`;
  }
  if (kind === 'di_bawah') return 'Skor pemicu hujan di titik penentu tiap hari berada di bawah ambang pertama.';
  return '';
}
// Kalimat penjelas level Normal ('' bila alasannya tidak terurai). spoken = untuk dibacakan.
export const normalReading = (indikasi, hazardId, { spoken = false } = {}) => readNormal(indikasi, hazardId, spoken ? UNITS.suara : UNITS.layar);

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
    } else {
      const why = readNormal(indikasi, bahaya.id, u);
      out.push(make('indikasi', `Indikasi SIGAP ${noun} ${period}: Normal.${why ? ` ${why}` : ''}`));
    }
  } else if (indikasi.alasan) out.push(make('indikasi', `Indikasi tiga hari tidak tersedia saat ini: ${indikasi.alasan}`));
  // Hari yang tersimpan tanpa level (prakiraan hujannya gagal dimuat) tidak ikut dihitung.
  const stored = (trail?.hari ?? []).filter((d) => d.level != null);
  if (stored.length >= MIN_TRAIL_DAYS) {
    const raised = stored.filter((d) => d.level > 0).length;
    out.push(make('jejak', `Dari ${count(stored.length)} hari yang levelnya tersimpan dalam ${count(trail.jumlah_hari)} hari terakhir, ${count(raised)} hari berlevel Waspada ke atas.`));
  }
  return out;
}

// Seluruh temuan satu wilayah, berurutan menurut jenis buktinya. overlap dan terrain
// boleh null (belum tiba atau gagal): temuan yang bergantung padanya tidak dibuat.
// spoken = satuan ditulis lengkap untuk dibacakan.
export function buildFindings({ summary, overlap = null, terrain = null }, { spoken = false } = {}) {
  const u = spoken ? UNITS.suara : UNITS.layar;
  const findings = [
    ...hazardFindings(summary, overlap, u),
    ...terrainFindings(summary, terrain?.status === 'ada' ? terrain : null, u),
    ...recordFindings(summary, u),
    ...facilityFindings(summary, u),
    ...indicationFindings(summary, u),
  ];
  // Kalimat yang diawali angka kecil ("kurang dari 0,1% luas …") tetap berhuruf besar.
  return findings.map((finding) => ({ ...finding, text: capitalize(finding.text) }));
}

// Temuan dikelompokkan per jenis bukti, dalam urutan EVIDENCE; jenis tanpa temuan dilewati.
export function groupFindings(findings) {
  return EVIDENCE.map((evidence) => ({ ...evidence, items: findings.filter((finding) => finding.evidence === evidence.id) })).filter((group) => group.items.length);
}
