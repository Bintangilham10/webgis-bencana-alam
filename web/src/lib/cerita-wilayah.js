// Adegan Cerita Peta disusun dari data analisis yang sedang tampil: tiap kalimat
// memakai angka dari ringkasan yang sama dengan panel, dan adegan yang datanya tidak
// ada diganti kalimat yang jujur atau dilewati. Tidak ada arah mata angin, nama
// kecamatan, sebab, atau korban, karena analisis ini tidak mengukurnya.
//
// Narasi ditulis untuk dibaca dan dibacakan: satuan ditulis lengkap ("kilometer
// persegi"), supaya sintesis suara tidak mengeja simbol.
import { areaKind, classRows, compareHigh, count, hazardNoun, highClass, highHints, indicationPeriod, indicationPeriodSpoken, rowHints, shareKind, spokenName } from './analisis-wilayah.js';
import { factorStory, insertFactorScenes } from './cerita-faktor.js';
import { capitalize, formatDecimal, formatNumber } from './format.js';
import { elevationText, slopeText, terrainReading, WHOLE_REGION } from './medan-kelas.js';
import { buildFindings, MIN_RECORDS_FOR_READING, normalReading, patchReading, recordsReading } from './temuan-wilayah.js';

// Angka dalam narasi ditulis seperti diucapkan: tanpa nol di belakang koma ("12
// persen", bukan "12,0 persen"). Pembulatannya sama dengan di panel, termasuk dua
// penjaganya: bagian yang ada tidak dibacakan nol, dan bagian yang belum seluruhnya
// tidak dibacakan 100 (shareKind dan areaKind di lib/analisis-wilayah.js).
const km2 = (value) => (areaKind(value) === 'kecil' ? 'kurang dari 0,01' : formatDecimal(value, value !== 0 && Math.abs(value) < 10 ? 2 : 1));
const SHARE_WORDS = { kecil: 'kurang dari 0,1', hampir: 'lebih dari 99,9' };
const pct = (value, hints) => SHARE_WORDS[shareKind(value, hints)] ?? formatDecimal(value, 1);

const longDay = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const dayName = (isoDate) => longDay.format(new Date(`${isoDate}T00:00:00Z`));
const mm = (value) => formatNumber(Math.round(value * 10) / 10);

// Lama satu adegan bila suara mati: waktu baca teksnya (±16 huruf per detik).
const MIN_SCENE_MS = 7_000;
const MAX_SCENE_MS = 24_000;
export const sceneDuration = (text) => Math.min(MAX_SCENE_MS, Math.max(MIN_SCENE_MS, text.length * 62));
// Satu adegan terdiri dari beberapa ketukan (satu kalimat atau lebih). Tiap ketukan
// boleh mengubah yang tampil di peta, jadi gambar mengikuti kalimat yang sedang
// dibaca atau dibacakan. Lama satu ketukan bila suara mati = waktu baca kalimatnya.
const MIN_BEAT_MS = 2_400;
export const beatDuration = (text) => Math.max(MIN_BEAT_MS, text.length * 62);

// Satukan angka dengan satuannya. Cari pemenggalan yang meratakan panjang
// baris (maksimum 42 karakter) agar kata terakhir tidak tampil sendirian.
function subtitleLines(text) {
  const words = text.match(/\d[\d.,]* (?:kilometer persegi|milimeter|meter|persen|derajat)\b\S*|\S+/gu);
  const best = [];
  best[words.length] = { cost: 0 };
  for (let i = words.length - 1; i >= 0; i--) {
    let line = '';
    for (let j = i; j < words.length; j++) {
      line = line ? `${line} ${words[j]}` : words[j];
      if (line.length > 42 && j > i) break;
      const cost = (42 - line.length) ** 2 + best[j + 1].cost;
      if (!best[i] || cost < best[i].cost) best[i] = { line, cost, next: j + 1 };
    }
  }
  const lines = [];
  for (let i = 0; i < words.length; i = best[i].next) lines.push(best[i].line);
  return lines;
}

// Waktu teks tanpa jeda manual atau suara otomatis. Bagi durasi menurut
// panjang takarir tanpa menggeser awal ketukan berikutnya.
export function storySubtitles(scenes, pace = 1) {
  const stamp = (ms) => new Date(Math.round(ms / pace)).toISOString().slice(11, 23).replace('.', ',');
  const cues = [];
  let start = 0;
  for (const { beats } of scenes) {
    for (const { text, duration } of beats) {
      const lines = subtitleLines(text);
      const length = lines.join(' ').length;
      let used = 0;
      for (let i = 0; i < lines.length;) {
        const take = lines.length - i === 3 && lines[i].length > lines[i + 2].length ? 1 : 2;
        const block = lines.slice(i, i + take);
        const begin = stamp(start + (duration * used) / length);
        i += block.length;
        used += block.join(' ').length + (i < lines.length ? 1 : 0);
        const end = stamp(start + (duration * used) / length);
        cues.push(`${cues.length + 1}\r\n${begin} --> ${end}\r\n${block.join('\r\n')}`);
      }
      start += duration;
    }
  }
  return cues.join('\r\n\r\n') + '\r\n';
}

// "Sekitar 4 dari setiap 10 kilometer persegi": persen ditulis sebagai frekuensi
// alami, yang lebih mudah dibayangkan daripada persen. Pembulatannya kasar dan
// selalu disertai kata "sekitar"; angka persisnya ada di kalimat sebelumnya.
const NICE_DENOMINATORS = [7, 8, 10, 12, 15, 20, 25, 30, 40, 50, 70, 100];
// partial = masih ada bagian wilayah di luarnya: "seluruh" hanya untuk yang memang
// seluruhnya, bukan untuk persen yang membulat ke 100.
export function naturalShare(percent, { partial = percent < 100 } = {}) {
  if (!(percent > 0)) return null;
  if (percent < 0.95) return 'kurang dari 1 dari setiap 100';
  if (percent >= 95) return partial ? 'hampir seluruh' : 'seluruh';
  if (percent >= 15) return `sekitar ${Math.min(9, Math.round(percent / 10))} dari setiap 10`;
  // Penyebut bulat yang paling dekat dengan 100 ÷ persen.
  const exact = 100 / percent;
  const nice = NICE_DENOMINATORS.reduce((best, n) => (Math.abs(n - exact) < Math.abs(best - exact) ? n : best));
  return `sekitar 1 dari setiap ${nice}`;
}

// Narasi dipecah per kalimat untuk dibacakan: satu ucapan panjang (di atas ±15
// detik) bisa terpotong pada suara daring bawaan browser. Kalimat berakhir pada
// titik, tanda seru, atau tanda tanya yang diikuti spasi dan huruf besar atau angka;
// titik ribuan ("1.286,1") tidak diikuti spasi, jadi angkanya tetap utuh.
export function sentences(text) {
  const parts = [];
  const boundary = /[.!?]\s+(?=[A-Z0-9"“(])/g;
  let start = 0;
  for (let match = boundary.exec(text); match; match = boundary.exec(text)) {
    parts.push(text.slice(start, match.index + 1).trim());
    start = match.index + match[0].length;
  }
  parts.push(text.slice(start).trim());
  return parts.filter(Boolean);
}

// "2 di kelas tinggi, 1 di kelas sedang, dan 1 tanpa nilai raster" (hanya yang ada).
function recordSplit(perKelas) {
  const parts = [
    perKelas.tinggi && `${formatNumber(perKelas.tinggi)} di kelas tinggi`,
    perKelas.sedang && `${formatNumber(perKelas.sedang)} di kelas sedang`,
    perKelas.rendah && `${formatNumber(perKelas.rendah)} di kelas rendah`,
    perKelas.tanpa_nilai && `${formatNumber(perKelas.tanpa_nilai)} tanpa nilai raster`,
  ].filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')}${parts.length > 2 ? ',' : ''} dan ${parts.at(-1)}`;
}

// Ketukan adegan medan dari angka ketinggian dan lereng tiap kelas: kelas tertinggi
// yang terukur, pembandingnya, lalu nilai tengah tiap kelas dan letak rentang tengahnya
// (kalimat yang sama dengan panel dan infografis, lib/temuan-wilayah.js, dalam bentuk
// yang dibacakan). Tiap ketukan menyorot kelas yang sedang disebut. Kosong bila medan
// belum terhitung atau tidak ada kelas yang selnya cukup.
const SPOKEN_TERRAIN_FINDINGS = new Set(['medan-kelas', 'medan-rentang']);
function terrainBeats(medan, summary) {
  const reading = terrainReading(medan, summary.bahaya.id);
  if (!reading?.focus) return { beats: [], figure: null };
  const { focus, contrast, lead } = reading;
  const who = (row) => (row.id === WHOLE_REGION ? 'seluruh sel wilayah' : row.id === 'tanpa_kelas' ? 'sel tanpa kelas' : `sel kelas ${row.label.toLowerCase()}`);
  const degrees = (row) => `${formatDecimal(row.slope.median, 1)} derajat`;
  const metres = (row) => `${formatNumber(row.elev.median)} meter`;
  const pair = (row) => (lead === 'elev' ? `${metres(row)} dan ${degrees(row)}` : `${degrees(row)} dan ${metres(row)}`);
  const measures = lead === 'elev' ? 'ketinggian dan lereng' : 'lereng dan ketinggian';
  const mark = (row) => (row.id === WHOLE_REGION ? null : row.id);
  const beats = [
    { text: `Nilai tengah ${measures} ${who(focus)} adalah ${pair(focus)}.`, highlight: mark(focus) },
    { text: `Untuk ${who(contrast)}, ${pair(contrast)}.`, highlight: mark(contrast) },
  ];
  for (const finding of buildFindings({ summary, terrain: medan }, { spoken: true })) {
    if (!SPOKEN_TERRAIN_FINDINGS.has(finding.id)) continue;
    const guide = finding.id === 'medan-kelas' ? 'nilai' : lead === 'slope' ? 'lereng' : 'ketinggian';
    beats.push({ text: finding.text, highlight: finding.about ?? null, guide });
  }
  beats.push({
    text: `Angka ini dihitung dari data elevasi berpiksel sekitar ${formatNumber(medan.piksel_m)} meter, jadi lerengnya lebih landai daripada di lapangan dan dipakai untuk membandingkan kelas saja.`,
    guide: 'piksel',
  });
  const figure =
    lead === 'elev'
      ? { value: elevationText(focus.elev.median), label: `nilai tengah ketinggian ${who(focus)}` }
      : { value: slopeText(focus.slope.median), label: `nilai tengah lereng ${who(focus)}` };
  return { beats, figure };
}

// Catatan yang dibuka di adegan riwayat: yang terbaru, bertanggal harian, dan punya
// kelas raster; bila tidak ada, catatan terbaru saja.
export function featuredRecord(records) {
  if (!records?.length) return null;
  const byDate = [...records].sort((a, b) => String(b.tanggal ?? '').localeCompare(String(a.tanggal ?? '')));
  return byDate.find((r) => r.presisi === 'hari' && r.kelas) ?? byDate[0];
}

// snapshot: { summary, compare (ringkasan wilayah pembanding atau null), records
// (properti catatan dari data peta), terrain (medan 3D dipakai di adegan medan),
// medan (ketinggian dan lereng tiap kelas dari API, atau null bila belum terhitung),
// faktor (berkas faktor kerawanan longsor wilayah ini dari lib/faktor-wilayah.js, atau
// null: cerita lalu persis seperti tanpa fitur itu), faktorBanding (berkas yang sama
// untuk wilayah pembanding, atau null) }.
export function buildScenes({ summary, compare = null, records = [], terrain = false, medan = null, faktor = null, faktorBanding = null }) {
  const { wilayah, bahaya, riwayat, indikasi } = summary;
  // Narasi dibaca dan dibacakan, jadi nama ditulis seperti diucapkan.
  const nama = spokenName(wilayah.nama);
  const noun = hazardNoun(bahaya.id);
  const rows = classRows(bahaya);
  const high = highClass(bahaya);
  const scenes = [];

  // 1. Pembuka: satu angka.
  let opening;
  if (!rows) opening = `Kelas bahaya ${noun} belum dimuat ke basis data ini, jadi cerita ini hanya memuat bagian yang datanya tersedia.`;
  else if (bahaya.status === 'tanpa_kelas') opening = `Raster kelas bahaya ${noun} tidak memuat sel berkelas di ${nama}. Itu berarti indeks nol atau tanpa nilai pada data ini, dan tidak berarti aman.`;
  else if (!high.luas_km2) {
    const classed = pct(bahaya.berkelas_persen, { some: true, partial: bahaya.tanpa_kelas_km2 > 0 });
    opening = `Tidak ada bagian ${nama} yang masuk kelas bahaya ${noun} tinggi pada peta InaRISK BNPB yang diolah SIGAP. ${capitalize(classed)} persen wilayahnya berkelas rendah atau sedang.`;
  } else opening = `${pct(high.persen_wilayah, highHints(bahaya))} persen luas ${nama}, atau ${km2(high.luas_km2)} kilometer persegi, masuk kelas bahaya ${noun} tinggi menurut peta InaRISK BNPB yang diolah SIGAP.`;
  const highStage = { classIds: high?.luas_km2 ? ['tinggi'] : null, showRecords: false, showPoints: false };
  // Dari gambaran luas ke wilayahnya: letak dan luas dulu, baru temuannya.
  const where = wilayah.provinsi?.nama
    ? `${nama} berada di ${spokenName(wilayah.provinsi.nama)}, dengan luas ${km2(wilayah.luas_km2)} kilometer persegi.`
    : `${nama} punya luas ${km2(wilayah.luas_km2)} kilometer persegi.`;
  const share = high?.luas_km2 ? naturalShare(high.persen_wilayah, highHints(bahaya)) : null;
  scenes.push({
    id: 'pembuka',
    kode: wilayah.kode,
    title: 'Temuan utama',
    figure: high?.luas_km2 ? { value: `${pct(high.persen_wilayah, highHints(bahaya))}%`, label: `kelas ${noun} tinggi` } : null,
    camera: 'masuk',
    stage: highStage,
    beats: [
      { text: where, stage: { classIds: [], showRecords: false, showPoints: false }, view: 'provinsi' },
      { text: opening, stage: highStage, view: 'wilayah', guide: bahaya.status === 'ada' && high?.luas_km2 ? bahaya.id : 'kelas' },
      share && { text: share.endsWith('seluruh') ? `Itu ${share} wilayahnya.` : `Itu ${share} kilometer persegi wilayahnya.`, stage: highStage },
    ],
  });

  // 2. Sebaran kelas.
  if (rows && bahaya.status === 'ada') {
    const by = Object.fromEntries(rows.map((row) => [row.id, row]));
    const none = by.tanpa_kelas.km2 > 0 ? `${pct(by.tanpa_kelas.pct, rowHints(by.tanpa_kelas))} persen wilayah tidak berkelas pada data ini: indeksnya nol atau tanpa nilai, dan itu tidak berarti aman.` : '';
    // Kelas yang luasnya nol tidak dibacakan "0 kilometer persegi": disebut tidak ada.
    const cover = (row) => `${km2(row.km2)} kilometer persegi atau ${pct(row.pct, rowHints(row))} persen`;
    const [present, absent] = [['sedang', 'rendah'].filter((id) => by[id].km2 > 0), ['sedang', 'rendah'].filter((id) => !(by[id].km2 > 0))];
    let spread = 'Kelas sedang dan kelas rendah tidak ada di wilayah ini pada data ini.';
    if (present.length === 2) spread = `Kelas sedang mencakup ${cover(by.sedang)}, dan kelas rendah ${cover(by.rendah)}.`;
    else if (present.length === 1) spread = `Kelas ${present[0]} mencakup ${cover(by[present[0]])}. Kelas ${absent[0]} tidak ada di wilayah ini pada data ini.`;
    const reveal = (classIds) => ({ classIds, showRecords: false, showPoints: false });
    scenes.push({
      id: 'sebaran',
      title: 'Sebaran kelas',
      figure: null,
      camera: 'wilayah',
      stage: reveal(null),
      beats: [
        { text: spread, stage: reveal(['rendah', 'sedang']) },
        none && { text: none, stage: reveal(['rendah', 'sedang', 'tanpa_kelas']) },
        // Pertanyaan ini dijawab adegan berikutnya; tanpa kelas tinggi tidak ada yang ditanyakan.
        bahaya.petak_tinggi && high?.luas_km2 ? { text: 'Di bagian mana kelas tinggi paling banyak terlihat?', stage: reveal(null), highlight: 'tinggi' } : null,
      ],
    });
  }

  // Jawaban terukur atas pertanyaan di adegan sebelumnya: bidang kelas tinggi terluas
  // yang bersambung, dihitung server dari sel yang bersisian (bukan kesan dari peta).
  const patch = bahaya.petak_tinggi;
  if (patch && high?.luas_km2 && bahaya.status === 'ada') {
    // Jumlah bidang dari geometrinya, bukan dari persentasenya (lib/temuan-wilayah.js).
    const { single, dominant, patches, share, area } = patchReading(patch, { spoken: true });
    let largest = `Bidang kelas tinggi terluas yang bersambung mencakup ${area}, ${share} dari seluruh kelas tinggi di ${nama}.`;
    if (single) largest = `Kelas tinggi di ${nama} berupa satu bidang yang bersambung, seluas ${area}.`;
    else if (dominant) largest = `Kelas tinggi di ${nama} terdiri dari ${count(patches)} bidang. Bidang terluas mencakup ${area} atau ${share} dari total luas kelas tinggi.`;
    scenes.push({
      id: 'petak',
      title: 'Bagian terluas',
      figure: { value: `${km2(patch.terluas_km2)} km²`, label: `bidang kelas ${noun} tinggi terluas` },
      camera: 'petak',
      focus: patch.bbox,
      stage: { classIds: ['tinggi'], showRecords: false, showPoints: false },
      beats: [
        { text: largest },
        { text: `Bersambung di sini berarti sel raster yang bersisian. Tepinya mengikuti sel berukuran sekitar ${formatNumber(bahaya.resolusi_m)} meter, bukan bentuk lereng di lapangan.` },
      ],
    });
  }

  // 3. Medan: ketinggian dan lereng tiap kelas (bila sudah terhitung), di medan 3D
  // bila didukung. Tanpa angka dan tanpa 3D, adegan ini dilewati.
  const measured = rows && bahaya.status === 'ada' ? terrainBeats(medan, summary) : { beats: [], figure: null };
  if (rows && bahaya.status === 'ada' && (terrain || measured.beats.length)) {
    const relief = 'Relief di layar diperbesar supaya terbaca, jadi kemiringan yang terlihat bukan kemiringan sebenarnya.';
    let beats;
    if (!measured.beats.length) {
      beats = [
        { text: 'Di medan tiga dimensi, sebaran kelas bisa dibandingkan dengan bentuk permukaan bumi.' },
        { text: relief },
        { text: 'Area abu-abu tidak punya kelas pada data ini.' },
      ];
    } else if (terrain) {
      beats = [{ text: 'Di medan tiga dimensi, sebaran kelas bisa dibandingkan dengan bentuk permukaan bumi.' }, ...measured.beats, { text: relief }];
    } else beats = measured.beats;
    scenes.push({
      id: 'medan',
      title: 'Bentuk medan',
      figure: measured.figure,
      camera: terrain ? 'medan' : 'wilayah',
      stage: { classIds: null, showRecords: false, showPoints: false },
      beats,
    });
  }

  // 4. Catatan kejadian.
  if (riwayat.status === 'tanpa_inventaris') {
    scenes.push({
      id: 'catatan',
      title: 'Riwayat kejadian',
      text: 'SIGAP belum punya inventaris kejadian banjir bertitik. Karena itu sebaran kelas ini belum bisa dibandingkan dengan kejadian yang tercatat, dan arsip longsor tidak dipakai sebagai penggantinya.',
      figure: null,
      camera: 'wilayah',
      stage: { classIds: null, showRecords: false, showPoints: false },
    });
  } else if (riwayat.status === 'ada') {
    const first = riwayat.rentang.awal.slice(0, 4);
    const last = riwayat.rentang.akhir.slice(0, 4);
    let span = `dari ${first} sampai ${last}`;
    if (first === last) span = riwayat.jumlah === 1 ? `pada ${first}` : `semuanya pada ${first}`;
    // Bila catatannya cukup banyak, bagian catatan di kelas tinggi dibandingkan dengan
    // bagian luasnya: kalimat yang sama dengan panel, dalam bentuk yang dibacakan.
    const reading = riwayat.jumlah >= MIN_RECORDS_FOR_READING ? recordsReading(summary, { spoken: true }) : null;
    const compared = reading?.share ? ` ${reading.share.charAt(0).toUpperCase()}${reading.share.slice(1)}. ${reading.verdict}` : '';
    scenes.push({
      id: 'catatan',
      title: 'Catatan longsor',
      text: `Arsip PVMBG yang tersedia memuat ${formatNumber(riwayat.jumlah)} catatan gerakan tanah di dalam ${nama}, ${span}: ${recordSplit(riwayat.per_kelas)}.${compared} Arsip ini hanya memuat kejadian yang dilaporkan dan diperiksa, jadi jumlahnya bukan seluruh longsor yang pernah terjadi.`,
      figure: { value: formatNumber(riwayat.jumlah), label: 'catatan PVMBG' },
      camera: 'catatan',
      record: featuredRecord(records)?.id ?? null,
      stage: { classIds: null, showRecords: true, showPoints: false },
    });
  } else if (riwayat.status === 'kosong') {
    scenes.push({
      id: 'catatan',
      title: 'Catatan longsor',
      text: `Arsip PVMBG yang tersedia tidak memuat catatan gerakan tanah di dalam ${nama}. Itu tidak berarti tidak pernah terjadi longsor: arsip hanya memuat kejadian yang dilaporkan dan diperiksa.`,
      figure: null,
      camera: 'wilayah',
      stage: { classIds: null, showRecords: false, showPoints: false },
    });
  }

  // 5. Indikasi tiga hari.
  let outlook;
  if (indikasi.status === 'ada') {
    const period = indicationPeriodSpoken(indikasi);
    if (indikasi.level > 0) {
      const peak = indikasi.hari.find((d) => d.tanggal === indikasi.puncak);
      const rain = peak?.hujan_mm == null ? '' : ` Puncaknya ${dayName(indikasi.puncak)}: prakiraan hujan ${mm(peak.hujan_mm)} milimeter di titik penentu.`;
      outlook = `Sekarang dari sebaran bahaya ke hujan yang diprakirakan. Untuk ${period}, indikasi SIGAP ${noun} di ${nama} adalah ${indikasi.label}.${rain} Ini indikasi sistem, bukan peringatan resmi.`;
    } else {
      // Mengapa Normal hanya disebut sejauh tersimpan di run itu (lib/temuan-wilayah.js).
      outlook = `Sekarang dari sebaran bahaya ke hujan yang diprakirakan. Untuk ${period}, indikasi SIGAP ${noun} di ${nama} adalah Normal. ${normalReading(indikasi, bahaya.id, { spoken: true })} Ini indikasi sistem, bukan peringatan resmi.`;
    }
  } else {
    outlook = `Indikasi tiga hari untuk wilayah ini tidak tersedia saat ini. ${indikasi.alasan ?? ''} Sebaran kelas bahaya tidak bergantung pada bagian ini.`;
  }
  scenes.push({
    id: 'indikasi',
    title: 'Indikasi tiga hari',
    text: outlook.replace(/\s+/g, ' ').trim(),
    figure: indikasi.status === 'ada' ? { value: indikasi.label, label: `indikasi ${indicationPeriod(indikasi)}`, level: indikasi.level } : null,
    camera: 'wilayah',
    stage: { classIds: null, showRecords: false, showPoints: true },
  });

  // 6. Perbandingan dua wilayah (bila pengguna sudah memilih pembanding).
  const other = compare && highClass(compare.bahaya);
  if (high && other) {
    const b = spokenName(compare.wilayah.nama);
    // Dibandingkan pada angka yang dibacakan: dua angka yang terdengar sama tidak disebut "lebih besar".
    const order = compareHigh(high, other);
    const [wider, larger] = [order.wider, order.larger].map((side) => (side ? { a: nama, b }[side] : null));
    // Judulnya mengikuti datanya: "dua urutan" hanya bila kedua ukuran memang berlawanan.
    let title = 'Dua wilayah, dua ukuran';
    let reading = 'Kedua wilayah sama pada salah satu ukuran.';
    if (wider && larger && wider !== larger) {
      title = 'Dua ukuran, dua urutan';
      reading = `Kelas tinggi lebih luas di ${wider}, tetapi bagiannya terhadap seluruh wilayah lebih besar di ${larger}. Ukuran wilayah ikut menentukan perbandingan ini.`;
    } else if (wider && larger) reading = `${wider} lebih besar di kedua ukuran.`;
    else if (!wider && !larger) reading = 'Kedua wilayah sama pada kedua ukuran.';
    scenes.push({
      id: 'banding',
      title,
      text: `Di ${b}, kelas ${noun} tinggi mencakup ${km2(other.luas_km2)} kilometer persegi atau ${pct(other.persen_wilayah)} persen wilayahnya. Di ${nama}, ${km2(high.luas_km2)} kilometer persegi atau ${pct(high.persen_wilayah)} persen. ${reading}`,
      figure: null,
      camera: 'wilayah',
      stage: { classIds: ['tinggi'], showRecords: false, showPoints: false },
    });
  }

  // 7. Penutup.
  scenes.push({
    id: 'penutup',
    title: 'Cara membaca hasil ini',
    text: `Peta ini menunjukkan bagian ${nama} yang perlu dikaji lebih lanjut, bukan lokasi yang pasti terdampak. Kelasnya berasal dari raster berukuran sekitar ${formatNumber(bahaya.resolusi_m)} meter, jadi satu titik bisa berbeda saat dicek lebih rinci. Untuk keadaan terkini, ikuti peringatan resmi BMKG, PVMBG, dan BPBD setempat.`,
    figure: null,
    camera: 'wilayah',
    stage: { classIds: null, showRecords: true, showPoints: true },
  });

  // Adegan yang hanya punya teks dipecah per kalimat tanpa mengubah peta. Teks utuh
  // sebuah adegan selalu sama dengan gabungan ketukannya.
  // Kunci warna di kartu cerita: kelas yang benar-benar ada di wilayah ini.
  const keys = rows && bahaya.status === 'ada' ? rows.filter((row) => row.km2 > 0).map((row) => row.id) : [];
  // Adegan faktor fisik (lib/cerita-faktor.js) disisipkan bila berkas faktornya ada untuk
  // wilayah ini. Adegan itu membawa kunci warnanya sendiri (legend) karena petanya bukan
  // kelas bahaya. Tanpa berkas faktor, urutan dan isi cerita tidak berubah.
  const ordered = faktor ? insertFactorScenes(scenes, factorStory(faktor, { summary, compare, faktorBanding })) : scenes;
  return ordered.map((scene) => {
    // Ketukan yang diawali angka kecil ("kurang dari 0,1 persen …") tetap berhuruf besar.
    const beats = (scene.beats ?? sentences(scene.text).map((text) => ({ text })))
      .filter(Boolean)
      .map((beat) => ({ ...beat, text: capitalize(beat.text) }))
      .map((beat) => ({ ...beat, duration: beatDuration(beat.text) }));
    // Adegan tidak lebih singkat dari lama minimumnya: sisanya ditambahkan ke ketukan terakhir.
    const total = beats.reduce((sum, beat) => sum + beat.duration, 0);
    if (total < MIN_SCENE_MS) beats[beats.length - 1].duration += MIN_SCENE_MS - total;
    return { ...scene, beats, keys, text: beats.map((beat) => beat.text).join(' '), duration: Math.max(MIN_SCENE_MS, total) };
  });
}
