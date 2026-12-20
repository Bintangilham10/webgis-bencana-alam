// Adegan Cerita Peta untuk "Faktor Kerawanan Longsor" (lib/faktor-wilayah.js): lima
// parameter fisik satu per satu, irisan lereng dengan kelas bahaya longsor tinggi
// InaRISK, dan, bila wilayah pembanding juga punya data faktor, pertanyaan pembuka
// serta perbandingan faktornya. lib/cerita-wilayah.js menyisipkannya ke urutan cerita;
// tanpa data faktor cerita tidak berubah.
//
// Aturan kalimatnya sama dengan adegan lain: angka diambil dari data wilayah itu, tiap
// persen disebut bersama penyebutnya, tidak ada sebab-akibat tentang wilayah ini
// (kalimat "secara umum" adalah pengetahuan umum tentang lereng, bukan temuan), kelas
// hujan tidak disebut hujan tahunan, dan nama satuan geologi disebut sebagai atribut
// layanan. Satuan ditulis lengkap karena narasi juga dibacakan.
//
// Adegan ini tidak punya rekaman suara di katalog umum. Id-nya sengaja tidak sama dengan
// kunci panduan mana pun di lib/rekaman-cerita.json, jadi rekaman tentang hal lain tidak
// pernah diputar di atasnya; pemutar menuliskan bahwa kalimatnya belum direkam. Hanya
// Kabupaten dan Kota Bandung yang punya panduan untuk adegan ini (lib/panduan-bandung.js).
import { areaKind, highClass, highHints, shareKind, spokenName } from './analisis-wilayah.js';
import { formatDecimal, formatNumber } from './format.js';
import { factorOf, factorReading, gridNote, hazardHigh, legendRows, readyFactors, steepReading } from './faktor-wilayah.js';

// Angka seperti diucapkan, dengan penjaga pembulatan yang sama dengan lib/cerita-wilayah.js.
const km2 = (value) => (areaKind(value) === 'kecil' ? 'kurang dari 0,01' : formatDecimal(value, value !== 0 && Math.abs(value) < 10 ? 2 : 1));
const SHARE_WORDS = { kecil: 'kurang dari 0,1', hampir: 'lebih dari 99,9' };
const pct = (value, hints) => SHARE_WORDS[shareKind(value, hints)] ?? formatDecimal(value, 1);

const COUNT_WORDS = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan'];
const counted = (n, noun) => `${COUNT_WORDS[n] ?? formatNumber(n)} ${noun}`;

// Selama adegan faktor, kelas bahaya tidak digambar: petanya milik faktor itu.
const NO_CLASSES = { classIds: [], showRecords: false, showPoints: false };
// Kunci warna di kartu cerita paling banyak sekian baris.
export const STORY_KEY_MAX = 6;
export const OUTLINE_KEY = { label: 'Garis: kelas bahaya tinggi InaRISK', color: '#121418' };
// Kab/kota Bandung Raya yang saling berbatasan: hanya untuk pasangan di daftar ini
// pembuka boleh menyebut "Bandung dari atas" dan "wilayah yang berdekatan".
const BANDUNG_RAYA = new Set(['32.04', '32.73', '32.17', '32.77']);

// ---------- Nama kelas seperti diucapkan ----------
function rainSpoken(row) {
  const raw = String(row.source?.label ?? row.label);
  const numbers = raw.replace(/\./g, '').match(/\d+/g)?.map(Number) ?? [];
  if (numbers.length >= 2) return `${formatNumber(numbers[0])} sampai ${formatNumber(numbers[1])} milimeter`;
  if (numbers.length === 1) return `${raw.includes('<') ? 'di bawah' : 'di atas'} ${formatNumber(numbers[0])} milimeter`;
  return raw;
}
function slopeSpoken(row) {
  const { bawah_persen: low, atas_persen: high, label } = row.source ?? {};
  if (low == null && high == null) return String(row.label);
  if (!low) return `di bawah ${high} persen`;
  if (high == null) return `di atas ${low} persen`;
  return String(label).includes('<') ? `${low} sampai di bawah ${high} persen` : `${low} sampai ${high} persen`;
}
const landSpoken = (row) => String(row.label).replace(/\s*\/\s*/g, ' atau ').toLowerCase();
const unitSymbol = (row) => row.source?.simbol ?? String(row.label).split(' · ')[0];
const unitName = (row) => row.source?.nama ?? row.source?.nama_en ?? null;

// Baris kelas (tanpa "tanpa data"), kelas terluas, dan kelas terluas di kelas bahaya tinggi.
function readingOf(data, factor) {
  const reading = factorReading(data, factor);
  if (!reading) return null;
  const high = hazardHigh(data);
  const inHigh = high?.km2 > 0 && reading.highTop?.cross[0] > 0 ? reading.highTop : null;
  return { top: reading.top, inHigh, high, classes: factor.kelas.length };
}

// Hanya baris yang benar-benar digambar peta (legenda bawaan) yang bisa disorot.
const spot = (factor, row) => (row && legendRows(factor).some((item) => item.key === row.key) ? row.key : undefined);

// Kunci warna adegan: baris legenda faktor itu (paling banyak STORY_KEY_MAX bersama
// tambahannya), "tanpa data" hanya bila lebih dari 1% wilayah. Untuk parameter
// berurut urutan kelasnya dipertahankan; yang dibuang bila tak muat adalah yang tersempit.
export function storyLegend(factor, extra = []) {
  const rows = legendRows(factor);
  const empty = rows.find((row) => row.empty && row.pct > 1);
  const classes = rows.filter((row) => !row.empty);
  const room = Math.max(1, STORY_KEY_MAX - extra.length - (empty ? 1 : 0));
  const keep = new Set([...classes].sort((a, b) => b.km2 - a.km2).slice(0, room).map((row) => row.key));
  return [...classes.filter((row) => keep.has(row.key)), ...(empty ? [empty] : [])].map(({ label, color }) => ({ label, color })).concat(extra);
}

// "Di kelas bahaya longsor tinggi InaRISK, … yang terluas …": bagian dari kelas tinggi
// dan bagian dari seluruh wilayah disebut berdampingan, tanpa kesimpulan dari selisihnya.
function crossBeat(factor, reading, what, phrase) {
  const { top, inHigh, high } = reading;
  if (!inHigh) return null;
  const same = inHigh.key === top.key;
  const ofHigh = (100 * inHigh.cross[0]) / high.km2;
  return {
    text: `Di kelas bahaya longsor tinggi InaRISK, ${what} yang terluas ${same ? 'juga' : 'adalah'} ${phrase(inHigh, same)}: ${pct(ofHigh, { some: true, partial: high.km2 - inHigh.cross[0] > 1e-6 })} persen dari kelas tinggi itu, sedangkan di seluruh wilayah bagiannya ${pct(inHigh.pct, { some: true, partial: inHigh.pct < 100 })} persen.`,
    faktorSorot: spot(factor, inHigh),
  };
}

const topShare = (reading, factor) => pct(reading.top.pct, { some: true, partial: reading.classes > 1 || factor.tanpa_data?.km2 > 0 });
const cover = (reading, factor) => `${km2(reading.top.km2)} kilometer persegi atau ${topShare(reading, factor)} persen wilayah`;

function scene(id, factor, { title, figure, beats, legend = storyLegend(factor), outline = false }) {
  return { id, title, figure, camera: 'wilayah', stage: NO_CLASSES, faktor: factor.id, ...(outline ? { garisTinggi: true } : {}), legend, beats: beats.filter(Boolean) };
}

// ---------- Lima parameter ----------
function rainScene(data, factor, nama) {
  const reading = readingOf(data, factor);
  if (!reading) return null;
  const { top, classes } = reading;
  const first = classes === 1
    ? `Peta curah hujan Satu Peta hanya mencatat satu kelas di ${nama}, yaitu ${rainSpoken(top)}, yang mencakup ${cover(reading, factor)}.`
    : `Peta curah hujan Satu Peta membagi ${nama} menjadi ${counted(classes, 'kelas')}. Yang terluas, ${rainSpoken(top)}, mencakup ${cover(reading, factor)}.`;
  return scene('faktor-hujan', factor, {
    title: 'Curah hujan',
    figure: { value: `${topShare(reading, factor)}%`, label: `wilayah di kelas hujan ${top.label}` },
    beats: [
      { text: first, faktorSorot: spot(factor, top) },
      crossBeat(factor, reading, 'kelas hujan', (row) => rainSpoken(row)),
      { text: 'Secara umum, tanah yang jenuh air lebih mudah bergerak di lereng. Sumbernya tidak mencantumkan periode pengukuran, jadi kelas ini tidak disebut hujan tahunan.' },
    ],
  });
}

function landScene(data, factor, nama) {
  const reading = readingOf(data, factor);
  if (!reading) return null;
  const { top, classes } = reading;
  return scene('faktor-lahan', factor, {
    title: 'Penutup lahan',
    figure: { value: `${topShare(reading, factor)}%`, label: `wilayah: ${top.label}` },
    beats: [
      { text: `Peta penutup lahan Rupabumi mencatat ${counted(classes, 'kategori')} di ${nama}. Yang terluas adalah ${landSpoken(top)}, ${cover(reading, factor)}.`, faktorSorot: spot(factor, top) },
      crossBeat(factor, reading, 'penutup lahan', (row) => landSpoken(row)),
      { text: 'Secara umum, akar tumbuhan mengikat tanah dan tajuknya menahan sebagian hujan. Ini peta penutup lahan, yaitu apa yang menutupi permukaan, bukan peta penggunaan lahan.' },
    ],
  });
}

function geologyScene(data, factor, nama) {
  const reading = readingOf(data, factor);
  if (!reading) return null;
  const { top, inHigh, classes } = reading;
  const named = unitName(top) ? `, yang oleh atribut layanan dinamai ${unitName(top)}` : '';
  const scale = factor.sumber?.skala === '1:100.000' ? ' skala satu banding seratus ribu' : '';
  // Catatan mutu yang sama dengan panel (qualityNotes): hanya bila satuan itu memang disebut di adegan ini.
  const lake = [top, inHigh].find((row) => row && unitSymbol(row) === 'Ql' && /terumbu/i.test(unitName(row) ?? ''));
  return scene('faktor-geologi', factor, {
    title: 'Geologi',
    figure: { value: `${topShare(reading, factor)}%`, label: `wilayah: satuan ${unitSymbol(top)}` },
    beats: [
      { text: `Peta geologi${scale} mencatat ${counted(classes, 'satuan batuan')} di ${nama}. Yang terluas adalah satuan ${unitSymbol(top)}, ${cover(reading, factor)}${named}.`, faktorSorot: spot(factor, top) },
      crossBeat(factor, reading, 'satuan batuan', (row, same) => (same || !unitName(row) ? `satuan ${unitSymbol(row)}` : `satuan ${unitSymbol(row)}, yang dinamai ${unitName(row)}`)),
      { text: 'Secara umum, jenis batuan dan tingkat pelapukannya menentukan bahan yang ada di lereng. Nama satuan mengikuti atribut layanan, jadi simbolnya yang lebih bisa dipegang.' },
      lake && data.provinsi === 'Jawa Barat'
        ? { text: 'Contohnya satuan Ql: layanan menamainya Batugamping Terumbu, padahal di sini letaknya di dasar cekungan Bandung. SIGAP belum mencocokkannya dengan lembar peta aslinya.', faktorSorot: spot(factor, lake) }
        : null,
    ],
  });
}

function soilScene(data, factor, nama) {
  const reading = readingOf(data, factor);
  if (!reading) return null;
  const { top, classes } = reading;
  const step = factor.catatan_olah?.langkah_sumber_derajat;
  const cell = step ? ` bersel sekitar ${formatNumber(Math.round((step * 111_320) / 10) * 10)} meter` : '';
  const empty = factor.tanpa_data?.km2 > 0 ? ` ${capital(pct(factor.tanpa_data.persen, { some: true, partial: true }))} persen wilayah tidak punya nilai pada sumber ini.` : '';
  return scene('faktor-tanah', factor, {
    title: 'Kelompok tanah',
    figure: { value: `${topShare(reading, factor)}%`, label: `wilayah: ${top.label}` },
    beats: [
      { text: `SoilGrids memodelkan ${counted(classes, 'kelompok tanah')} di ${nama}. Yang terluas adalah kelompok ${top.label}, ${cover(reading, factor)}.`, faktorSorot: spot(factor, top) },
      crossBeat(factor, reading, 'kelompok tanah', (row) => `kelompok ${row.label}`),
      { text: `Secara umum, tekstur dan ketebalan tanah menentukan seberapa cepat air meresap. Ini hasil pemodelan global${cell}, bukan survei tanah setempat.${empty}` },
    ],
  });
}

function slopeScene(data, factor, nama) {
  const reading = readingOf(data, factor);
  const steep = steepReading(data);
  if (!reading || !steep) return null;
  const { top } = reading;
  const pixel = factor.catatan_olah?.piksel_m ? `, di sini berpiksel sekitar ${formatNumber(Math.round(factor.catatan_olah.piksel_m))} meter` : '';
  return scene('faktor-lereng', factor, {
    title: 'Kemiringan lereng',
    figure: { value: `${pct(steep.steepPct, { some: steep.steepKm2 > 0, partial: true })}%`, label: 'wilayah berlereng di atas 30%' },
    beats: [
      { text: `Lereng dihitung dari data elevasi dan dikelaskan dalam persen. Kelas terluas di ${nama} adalah lereng ${slopeSpoken(top)}, ${cover(reading, factor)}.`, faktorSorot: spot(factor, top) },
      steep.steepKm2 > 0
        ? { text: `Lereng di atas 30 persen mencakup ${km2(steep.steepKm2)} kilometer persegi atau ${pct(steep.steepPct, { some: true, partial: true })} persen wilayah.` }
        : { text: `Tidak ada sel berlereng di atas 30 persen di ${nama} pada data ini.` },
      { text: `Secara umum, makin miring lereng, makin besar gaya berat yang menarik tanah ke bawah. Persen berbeda dari derajat: lereng 100 persen sama dengan 45 derajat.` },
      { text: `Angka lereng bergantung pada kerincian data elevasinya${pixel}, jadi hanya dibandingkan dengan angka pada kerincian yang sama.` },
    ],
  });
}

// Lereng ditumpangkan dengan kelas bahaya tinggi: dua arah, dua penyebut.
function overlayScene(data, factor, nama) {
  const steep = steepReading(data);
  if (!steep) return null;
  const caveat = `Ini tumpang tindih letak pada dua peta, dihitung pada grid analisis ber${gridNote(data).replace('±', 'sekitar ').replace(/ m$/, ' meter')}, bukan bukti bahwa lereng menentukan kelas bahayanya.`;
  if (!(steep.highKm2 > 0) || steep.ofHigh == null) {
    return scene('faktor-irisan', factor, {
      title: 'Lereng dan kelas bahaya',
      figure: null,
      beats: [
        { text: `Di ${nama} tidak ada sel berkelas bahaya longsor tinggi InaRISK pada grid analisis ini, jadi lereng tidak ditumpangkan dengan kelas itu.` },
        { text: 'Itu tidak berarti aman: kelas bahaya dan lereng tetap dibaca masing-masing pada petanya sendiri.' },
      ],
    });
  }
  const share = { some: steep.inHigh > 0, partial: steep.highKm2 - steep.inHigh > 1e-6 };
  const back = steep.ofSteep == null ? '' : ` Sebaliknya, dari seluruh lereng di atas 30 persen, ${pct(steep.ofSteep, { some: steep.inHigh > 0, partial: steep.steepKm2 - steep.inHigh > 1e-6 })} persen masuk kelas tinggi.`;
  return scene('faktor-irisan', factor, {
    title: 'Lereng dan kelas bahaya',
    figure: { value: `${pct(steep.ofHigh, share)}%`, label: 'kelas tinggi di lereng > 30%' },
    outline: true,
    legend: storyLegend(factor, [OUTLINE_KEY]),
    beats: [
      { text: 'Sekarang peta lereng ditumpangkan dengan kelas bahaya longsor tinggi InaRISK, yang digambar sebagai garis.' },
      { text: `${capital(pct(steep.ofHigh, share))} persen dari kelas tinggi itu, atau ${km2(steep.inHigh)} kilometer persegi, berada pada lereng di atas 30 persen.${back}` },
      { text: caveat },
    ],
  });
}

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const BUILDERS = { hujan: rainScene, lahan: landScene, geologi: geologyScene, tanah: soilScene, lereng: slopeScene };
const INTRO = {
  5: 'Berikutnya, lima faktor fisik yang biasa dipelajari bersama longsor, semuanya dipotong pada batas wilayah yang sama.',
  other: (n) => `Berikutnya, ${counted(n, 'faktor fisik')} yang biasa dipelajari bersama longsor, semuanya dipotong pada batas wilayah yang sama.`,
};

// Sumber faktor yang datanya memang tampil, untuk kalimat penutup.
function sourceSentence(ready) {
  const ids = new Set(ready.map((factor) => factor.id));
  const names = [
    ['hujan', 'lahan', 'geologi'].some((id) => ids.has(id)) && 'Satu Peta BIG',
    ids.has('tanah') && 'SoilGrids ISRIC',
    ids.has('lereng') && 'elevasi SRTM',
  ].filter(Boolean);
  if (!names.length) return '';
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')}${names.length > 2 ? ',' : ''} dan ${names.at(-1)}`;
  return `${capital(counted(ready.length, 'faktor fisik'))} dalam cerita ini diolah SIGAP dari ${list} pada batas wilayah yang sama.`;
}

// ---------- Dua wilayah ----------
// Pertanyaan pembuka: hanya bila ada wilayah pembanding yang faktornya juga diolah.
// Angka kelas tinggi diambil dari ringkasan (sama dengan adegan pembuka dan perbandingan).
function questionScene(summary, compare) {
  const high = highClass(summary.bahaya);
  const other = highClass(compare.bahaya);
  if (!high || !other || summary.bahaya.status !== 'ada') return null;
  const a = spokenName(summary.wilayah.nama);
  const b = spokenName(compare.wilayah.nama);
  const near = BANDUNG_RAYA.has(summary.wilayah.kode) && BANDUNG_RAYA.has(compare.wilayah.kode);
  const shareA = pct(high.persen_wilayah, highHints(summary.bahaya));
  const shareB = pct(other.persen_wilayah, highHints(compare.bahaya));
  let figures = `Menurut peta InaRISK BNPB yang diolah SIGAP, kelas bahaya longsor tinggi mencakup ${shareA} persen ${a} dan ${shareB} persen ${b}.`;
  if (!high.luas_km2 && !other.luas_km2) figures = `Menurut peta InaRISK BNPB yang diolah SIGAP, kelas bahaya longsor tinggi tidak ada di ${a} maupun di ${b} pada data ini.`;
  else if (!other.luas_km2) figures = `Menurut peta InaRISK BNPB yang diolah SIGAP, kelas bahaya longsor tinggi mencakup ${shareA} persen ${a}, sedangkan di ${b} kelas itu tidak ada pada data ini.`;
  else if (!high.luas_km2) figures = `Menurut peta InaRISK BNPB yang diolah SIGAP, kelas bahaya longsor tinggi tidak ada di ${a} pada data ini, sedangkan di ${b} mencakup ${shareB} persen wilayahnya.`;
  // Selisih dari angka yang dibacakan (satu desimal), supaya cocok dengan kalimatnya.
  const diff = Math.abs(Math.round(high.persen_wilayah * 10) - Math.round(other.persen_wilayah * 10)) / 10;
  const wide = { ...NO_CLASSES };
  return {
    id: 'faktor-tanya',
    title: near ? 'Dua wilayah bertetangga' : 'Dua wilayah, satu pertanyaan',
    figure: { value: `${formatDecimal(diff, 1)} poin`, label: 'selisih bagian kelas tinggi kedua wilayah' },
    camera: 'masuk',
    stage: wide,
    beats: [
      {
        text: near
          ? 'Kalau kita melihat Bandung dari atas, wilayah yang berdekatan ternyata bisa punya karakter bahaya longsor yang berbeda.'
          : 'Dua wilayah bisa punya karakter bahaya longsor yang berbeda.',
        stage: wide,
        view: 'provinsi',
      },
      { text: `Seberapa besar bedanya antara ${a} dan ${b}?`, stage: wide, view: 'provinsi' },
      { text: figures, stage: wide, view: 'provinsi' },
      { text: `Kita lihat ${a} lebih dulu, lalu kembali ke perbandingan ini.`, stage: wide, view: 'provinsi' },
    ],
  };
}

// Perbandingan faktor: bagian wilayah (persen) disebut untuk keduanya, karena wilayah
// yang lebih luas hampir selalu unggul dalam kilometer persegi.
function comparisonScene(data, other) {
  const a = spokenName(data.nama);
  const b = spokenName(other.nama);
  const slope = factorOf(data, 'lereng');
  const [sa, sb] = [steepReading(data), steepReading(other)];
  const beats = [{ text: `Faktor fisik ${a} dan ${b} dihitung dengan cara yang sama, jadi bagian wilayahnya bisa disandingkan.` }];
  if (sa && sb) {
    beats.push({
      text: `Lereng di atas 30 persen mencakup ${pct(sa.steepPct, { some: sa.steepKm2 > 0, partial: true })} persen ${a} dan ${pct(sb.steepPct, { some: sb.steepKm2 > 0, partial: true })} persen ${b}.`,
    });
  }
  const [ea, eb] = [data.medan?.elevasi_m, other.medan?.elevasi_m];
  if (ea && eb) beats.push({ text: `Nilai tengah ketinggian ${a} ${formatNumber(ea.median)} meter, dan ${b} ${formatNumber(eb.median)} meter di atas permukaan laut.` });
  const [la, lb] = [readingOf(data, factorOf(data, 'lahan')), readingOf(other, factorOf(other, 'lahan'))];
  if (la && lb) {
    beats.push({
      text: `Penutup lahan terluas di ${a} adalah ${landSpoken(la.top)}, ${pct(la.top.pct, { some: true, partial: la.classes > 1 })} persen wilayahnya; di ${b}, ${landSpoken(lb.top)}, ${pct(lb.top.pct, { some: true, partial: lb.classes > 1 })} persen.`,
    });
  }
  if (beats.length < 2) return null;
  return {
    id: 'faktor-banding',
    title: 'Faktor fisik dua wilayah',
    figure: null,
    camera: 'wilayah',
    stage: NO_CLASSES,
    ...(slope?.status === 'ok' ? { faktor: 'lereng', legend: storyLegend(slope) } : {}),
    beats,
  };
}

// Bahan cerita faktor untuk satu wilayah. data = hasil loadFactors(kode). Hanya untuk
// cerita longsor: irisan di berkas faktor dihitung terhadap kelas bahaya longsor.
// Mengembalikan { parameter, overlay, question, comparison, closing }; semuanya kosong
// bila berkasnya bukan untuk wilayah ringkasan itu.
export function factorStory(data, { summary, compare = null, faktorBanding = null } = {}) {
  const nothing = { parameter: [], overlay: null, question: null, comparison: null, closing: '' };
  if (!data || !summary || summary.bahaya?.id !== 'longsor' || data.kode !== summary.wilayah?.kode) return nothing;
  const ready = readyFactors(data);
  if (!ready.length) return nothing;
  const nama = spokenName(data.nama);
  const parameter = ready.map((factor) => BUILDERS[factor.id]?.(data, factor, nama)).filter(Boolean);
  if (parameter.length) parameter[0] = { ...parameter[0], beats: [{ text: INTRO[parameter.length] ?? INTRO.other(parameter.length) }, ...parameter[0].beats] };
  const slope = factorOf(data, 'lereng');
  const overlay = slope?.status === 'ok' ? overlayScene(data, slope, nama) : null;
  // Pembanding dipakai hanya bila berkas faktornya memang milik wilayah pembanding itu.
  const paired = compare && faktorBanding && faktorBanding.kode === compare.wilayah?.kode && compare.bahaya?.id === 'longsor';
  return {
    parameter,
    overlay,
    question: paired ? questionScene(summary, compare) : null,
    comparison: paired ? comparisonScene(data, faktorBanding) : null,
    closing: sourceSentence(ready.filter((factor) => parameter.some((item) => item.faktor === factor.id))),
  };
}

// Adegan lima parameter dan irisannya saja (faktor-hujan … faktor-lereng, faktor-irisan).
export function factorScenes(data, context) {
  const { parameter, overlay } = factorStory(data, context);
  return overlay ? [...parameter, overlay] : parameter;
}

// Menyisipkan adegan faktor ke urutan cerita: lima parameter sesudah "Bagian terluas"
// (atau sesudah adegan sebelumnya yang ada), irisan sesudah "Bentuk medan", perbandingan
// sebelum indikasi dengan perbandingan faktor di belakangnya, pertanyaan pembuka paling
// depan, dan satu kalimat sumber di akhir penutup. Adegan yang sudah ada tidak diubah
// isinya selain kalimat penutup itu.
export function insertFactorScenes(scenes, { parameter = [], overlay = null, question = null, comparison = null, closing = '' } = {}) {
  if (!parameter.length && !overlay && !question && !comparison) return scenes;
  const out = [...scenes];
  const at = (id) => out.findIndex((item) => item.id === id);
  const anchor = Math.max(at('petak'), at('sebaran'), at('pembuka'));
  out.splice(anchor + 1, 0, ...parameter);
  if (overlay) {
    const after = at('medan') >= 0 ? at('medan') : anchor + parameter.length;
    out.splice(after + 1, 0, overlay);
  }
  const [compareAt, outlookAt] = [at('banding'), at('indikasi')];
  if (compareAt >= 0 && outlookAt >= 0 && compareAt > outlookAt) {
    const [moved] = out.splice(compareAt, 1);
    out.splice(outlookAt, 0, moved);
  }
  if (comparison && at('banding') >= 0) out.splice(at('banding') + 1, 0, comparison);
  if (question) out.unshift(question);
  const end = at('penutup');
  if (closing && end >= 0 && out[end].text) out[end] = { ...out[end], text: `${out[end].text} ${closing}` };
  return out;
}
