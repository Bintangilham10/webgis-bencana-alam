import rules from './rules.json' with { type: 'json' };

// Logika peringatan dini berbasis aturan (plan §8). Semua ambang ada di
// rules.json (folder ini) supaya bisa diganti tanpa mengubah kode. Sejak v1.0
// indikasi tanah longsor memakai pemicu SIGAP-L hasil riset (RQ-L2/L3); indikasi
// hujan lebat dan banjir masih aturan awal yang belum dikalibrasi.
// Fungsi di sini dipakai bersama oleh cek risiko titik dan indikasi kab/kota di
// server (server/src/lib/warning-rules.js mengekspor ulang) serta arsip indikasi
// di perekam (sources/sigap-indikasi.js), jadi semuanya memakai aturan yang sama.
// File ini sengaja tinggal di recorder/: perekam berjalan sendiri di GitHub Actions,
// dan impor hanya boleh satu arah (server → recorder).
export const RULES_VERSION = rules.version;
export const WARNING_LEVELS = rules.warningLevels;

const CLASS_IDS = rules.hazardClasses.map((c) => c.id);

// Kelas BNPB dari indeks 0–1, sepertiga dengan batas atas inklusif: rendah ≤ 1/3,
// sedang ≤ 2/3, tinggi > 2/3. Batas di rules.json (0,3334 dan 0,6667) sedikit di
// atas 1/3 dan 2/3 karena indeks tanah longsor InaRISK menyandikan zona kerentanan
// PVMBG tepat sebagai 1/3, 2/3, dan 1, yang dibaca dari server sebagai 0,333333 dan
// 0,666667. Batasnya sama dengan Remap peta (web/src/layers/hazards.js) dan raster
// server/scripts/seed-bahaya.js. NoData/0 berarti di luar zona bahaya (null).
export function hazardClass(index) {
  if (!Number.isFinite(index) || index <= 0) return null;
  return rules.hazardClasses.find((c) => c.below === undefined || index < c.below);
}

// Kelas BNPB dari nilai raster kelas (1 rendah, 2 sedang, 3 tinggi; 0 di luar zona),
// dan sebaliknya nilai kelas dari indeks 0–1.
export const hazardClassByValue = (value) => rules.hazardClasses[value - 1] ?? null;
export const hazardClassValue = (index) => rules.hazardClasses.indexOf(hazardClass(index)) + 1;

// Kategori hujan harian BMKG; di bawah 0,5 mm dianggap tidak hujan (null).
export function rainCategory(mm) {
  if (!Number.isFinite(mm)) return null;
  return rules.rainCategories.findLast((c) => mm >= c.min) ?? null;
}

// Kelas lereng Van Zuidam dari derajat kemiringan.
export function slopeClass(degrees) {
  if (!Number.isFinite(degrees)) return null;
  return rules.slopeClasses.classes.findLast((c) => degrees >= c.min) ?? null;
}

export function warningLevel(rainCategoryId, hazardClassId) {
  const row = rules.rainHazardMatrix.levels[rainCategoryId];
  const column = CLASS_IDS.indexOf(hazardClassId);
  return row && column !== -1 ? row[column] : 0;
}

// Pemicu longsor SIGAP-L untuk satu hari: skor dari hujan hari itu dan jumlah hujan
// dua hari sebelumnya (mm), dan tingkat pemicu 0–3 = banyaknya ambang yang tercapai.
// Koefisien dan ambang ada di rules.landslideTrigger, disalin dari model yang
// dibekukan di research/results/longsor_model.json.
export function landslideTrigger(dayMm, previousTwoDaysMm) {
  const { coefficients, thresholds } = rules.landslideTrigger;
  const score = coefficients.day * Math.log1p(dayMm) + coefficients.previousTwoDays * Math.log1p(previousTwoDaysMm);
  return { score, level: thresholds.filter((threshold) => score >= threshold).length };
}

// Level indikasi longsor dari tingkat pemicu (1–3) dan kelas bahaya; tingkat 0,
// kelas tak dikenal, atau di luar zona bahaya = Normal.
export function landslideLevel(triggerLevel, hazardClassId) {
  const row = rules.landslideTrigger.levels[triggerLevel - 1];
  const column = CLASS_IDS.indexOf(hazardClassId);
  return row && column !== -1 ? row[column] : 0;
}

const formatMm = (mm) => `${Math.round(mm * 10) / 10} mm`.replace('.', ',');
// 3 desimal cukup untuk membedakan kelas di sekitar batasnya (mis. 0,6664 tidak
// tampil "0,67"); 2/3 tampil 0,667 dan berkelas sedang (lihat hazardClass).
const indexFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 });
const formatIndex = (index) => indexFormat.format(index);

const known = (days) => days.filter((d) => Number.isFinite(d.precipitationMm));
const peakDay = (days) => days.reduce((max, d) => (d.precipitationMm > max.precipitationMm ? d : max));

// Hari prakiraan dengan skor pemicu longsor tertinggi. Hujan dua hari sebelumnya
// diambil dari hari prakiraan yang lebih awal dan dari hujan beberapa hari terakhir
// (pastDays). Hari sebelumnya yang datanya tidak ada dihitung 0 mm, jadi skornya
// batas bawah; hari prakiraan yang hujannya tidak ada dilewati.
function strongestTrigger(pastDays, days) {
  const series = [...pastDays, ...days];
  let best = null;
  days.forEach((day, k) => {
    if (!Number.isFinite(day.precipitationMm)) return;
    const i = pastDays.length + k;
    const beforeMm = known([series[i - 1], series[i - 2]].filter(Boolean)).reduce((sum, d) => sum + d.precipitationMm, 0);
    const trigger = landslideTrigger(day.precipitationMm, beforeMm);
    if (!best || trigger.score > best.score) best = { ...trigger, date: day.date, rainMm: day.precipitationMm, beforeMm };
  });
  return best;
}

const TRIGGER_TEXT = ['di bawah ambang pemicu longsor', 'pemicu longsor tingkat 1 dari 3', 'pemicu longsor tingkat 2 dari 3', 'pemicu longsor tingkat 3 dari 3'];

// "hujan 40 mm pada hari itu dan 50 mm dalam dua hari sebelumnya (pemicu longsor tingkat 2 dari 3)".
const triggerText = (rainy, trigger) =>
  `${rainy.length > 1 ? 'pemicu tertinggi: ' : ''}hujan ${formatMm(trigger.rainMm)} pada hari itu dan ${formatMm(trigger.beforeMm)} dalam dua hari sebelumnya (${TRIGGER_TEXT[trigger.level]})`;

// "hujan tertinggi 72 mm/hari" untuk beberapa hari, "hujan 72 mm/hari" untuk satu hari.
const rainText = (rainy, peak) =>
  `hujan ${rainy.length > 1 ? 'tertinggi ' : ''}${formatMm(peak.precipitationMm)}/hari (${rainCategory(peak.precipitationMm)?.label.toLowerCase() ?? 'tidak hujan'})`;

// Indikasi hujan lebat: kategori hujan harian tertinggi dalam prakiraan → level.
export function heavyRainIndication(days) {
  const rainy = known(days);
  if (!rainy.length) return null;
  const peak = peakDay(rainy);
  const rain = rainCategory(peak.precipitationMm);
  const level = rules.rainLevels.levels[rain?.id] ?? 0;
  return {
    hazard: 'hujan',
    level,
    label: WARNING_LEVELS[level],
    reason: rainText(rainy, peak),
    peakDate: peak.date,
    rainMm: peak.precipitationMm,
  };
}

// Indikasi banjir dan longsor per titik.
// - Banjir: kategori hujan harian tertinggi × kelas bahaya.
// - Longsor (sejak v1.0): tingkat pemicu SIGAP-L tertinggi × kelas bahaya. Pemicunya
//   dihitung dari hujan hari itu dan dua hari sebelumnya, jadi hujan yang sudah
//   turun (pastDays) ikut menentukan.
// hazards: { banjir: { index } | { class } | { error }, longsor: ... } — index dari
// identify InaRISK (cek risiko) atau class dari raster kelas (indikasi kab/kota).
// error = identify gagal: kelasnya tidak diketahui, bukan "di luar zona bahaya".
// Bila hujannya cukup untuk memicu indikasi di salah satu kelas, levelnya null.
// days: prakiraan [{ date, precipitationMm }]; pastDays: hujan hari-hari terakhir.
export const UNKNOWN_LEVEL_LABEL = 'Tidak diketahui';

export function rainHazardIndications(hazards, days, pastDays = []) {
  const rainy = known(days);
  if (!rainy.length) return [];
  const peak = peakDay(rainy);
  const rain = rainCategory(peak.precipitationMm);
  const trigger = strongestTrigger(pastDays, days);

  return rules.rainHazardMatrix.hazards.map((hazard) => {
    const index = hazards[hazard]?.index ?? null;
    const cls = hazards[hazard]?.class ?? hazardClass(index);
    const landslide = hazard === 'longsor';
    const why = landslide ? triggerText(rainy, trigger) : rainText(rainy, peak);
    const peakDate = landslide ? trigger.date : peak.date;
    const rainMm = landslide ? trigger.rainMm : peak.precipitationMm;
    const levelIn = (classId) => (landslide ? landslideLevel(trigger.level, classId) : warningLevel(rain?.id, classId));

    const level = cls ? levelIn(cls.id) : 0;
    let hazardText = 'lokasi di luar zona bahaya InaRISK';
    if (cls) hazardText = index == null ? `zona bahaya ${cls.label.toLowerCase()} (InaRISK)` : `indeks bahaya ${cls.label.toLowerCase()} (${formatIndex(index)})`;
    else if (hazards[hazard]?.error) {
      hazardText = 'kelas bahaya InaRISK tidak tersedia saat ini';
      if (CLASS_IDS.some((classId) => levelIn(classId) > 0)) {
        return { hazard, level: null, label: UNKNOWN_LEVEL_LABEL, reason: `${why}; ${hazardText}`, peakDate, rainMm };
      }
    }
    return { hazard, level, label: WARNING_LEVELS[level], reason: `${why}; ${hazardText}`, peakDate, rainMm };
  });
}

// Ketiga indikasi 3 hari (hujan lebat, banjir, tanah longsor) untuk satu titik.
export function outlookIndications(hazards, days, pastDays = []) {
  const rain = heavyRainIndication(days);
  return rain ? [rain, ...rainHazardIndications(hazards, days, pastDays)] : [];
}
