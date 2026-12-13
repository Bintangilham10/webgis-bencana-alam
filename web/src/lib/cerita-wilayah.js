// Adegan Cerita Peta disusun dari data analisis yang sedang tampil: tiap kalimat
// memakai angka dari ringkasan yang sama dengan panel, dan adegan yang datanya tidak
// ada diganti kalimat yang jujur atau dilewati. Tidak ada arah mata angin, nama
// kecamatan, sebab, atau korban, karena analisis ini tidak mengukurnya.
//
// Narasi ditulis untuk dibaca dan dibacakan: satuan ditulis lengkap ("kilometer
// persegi"), supaya sintesis suara tidak mengeja simbol.
import { classRows, hazardNoun, highClass, indicationPeriod, indicationPeriodSpoken } from './analisis-wilayah.js';
import { formatDecimal, formatNumber } from './format.js';

// Angka dalam narasi ditulis seperti diucapkan: tanpa nol di belakang koma ("12
// persen", bukan "12,0 persen"). Pembulatannya sama dengan di panel.
const km2 = (value) => formatDecimal(value, value !== 0 && Math.abs(value) < 10 ? 2 : 1);
const pct = (value) => (value > 0 && value < 0.05 ? 'kurang dari 0,1' : formatDecimal(value, 1));

const longDay = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const dayName = (isoDate) => longDay.format(new Date(`${isoDate}T00:00:00Z`));
const mm = (value) => formatNumber(Math.round(value * 10) / 10);

// Lama satu adegan bila suara mati: waktu baca teksnya (±16 huruf per detik).
const MIN_SCENE_MS = 7_000;
const MAX_SCENE_MS = 24_000;
export const sceneDuration = (text) => Math.min(MAX_SCENE_MS, Math.max(MIN_SCENE_MS, text.length * 62));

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

// Catatan yang dibuka di adegan riwayat: yang terbaru, bertanggal harian, dan punya
// kelas raster; bila tidak ada, catatan terbaru saja.
export function featuredRecord(records) {
  if (!records?.length) return null;
  const byDate = [...records].sort((a, b) => String(b.tanggal ?? '').localeCompare(String(a.tanggal ?? '')));
  return byDate.find((r) => r.presisi === 'hari' && r.kelas) ?? byDate[0];
}

// snapshot: { summary, compare (ringkasan wilayah pembanding atau null), records
// (properti catatan dari data peta), terrain (adegan medan 3D disertakan) }.
export function buildScenes({ summary, compare = null, records = [], terrain = false }) {
  const { wilayah, bahaya, riwayat, indikasi } = summary;
  const nama = wilayah.nama;
  const noun = hazardNoun(bahaya.id);
  const rows = classRows(bahaya);
  const high = highClass(bahaya);
  const scenes = [];

  // 1. Pembuka: satu angka.
  let opening;
  if (!rows) opening = `Kelas bahaya ${noun} belum dimuat ke basis data ini, jadi cerita ini hanya memuat bagian yang datanya tersedia.`;
  else if (bahaya.status === 'tanpa_kelas') opening = `Raster kelas bahaya ${noun} tidak memuat sel berkelas di ${nama}. Itu berarti indeks nol atau tanpa nilai pada data ini, dan tidak berarti aman.`;
  else if (!high.luas_km2) opening = `Tidak ada bagian ${nama} yang masuk kelas bahaya ${noun} tinggi pada peta InaRISK BNPB yang diolah SIGAP. ${pct(bahaya.berkelas_persen)} persen wilayahnya berkelas rendah atau sedang.`;
  else opening = `${pct(high.persen_wilayah)} persen luas ${nama}, atau ${km2(high.luas_km2)} kilometer persegi, masuk kelas bahaya ${noun} tinggi menurut peta InaRISK BNPB yang diolah SIGAP.`;
  scenes.push({
    id: 'pembuka',
    title: 'Temuan utama',
    text: opening,
    figure: high?.luas_km2 ? { value: `${pct(high.persen_wilayah)}%`, label: `kelas ${noun} tinggi` } : null,
    camera: 'masuk',
    stage: { classIds: high?.luas_km2 ? ['tinggi'] : null, showRecords: false, showPoints: false },
  });

  // 2. Sebaran kelas.
  if (rows && bahaya.status === 'ada') {
    const by = Object.fromEntries(rows.map((row) => [row.id, row]));
    const none = by.tanpa_kelas.pct > 0 ? ` ${pct(by.tanpa_kelas.pct)} persen wilayah tidak berkelas pada data ini: indeksnya nol atau tanpa nilai, dan itu tidak berarti aman.` : '';
    scenes.push({
      id: 'sebaran',
      title: 'Sebaran kelas',
      text: `Kelas sedang mencakup ${km2(by.sedang.km2)} kilometer persegi atau ${pct(by.sedang.pct)} persen, dan kelas rendah ${km2(by.rendah.km2)} kilometer persegi atau ${pct(by.rendah.pct)} persen.${none} Di bagian mana kelas tinggi paling banyak terlihat?`,
      figure: null,
      camera: 'wilayah',
      stage: { classIds: null, showRecords: false, showPoints: false },
    });
  }

  // 3. Medan 3D (bila didukung dan dipilih).
  if (terrain && rows && bahaya.status === 'ada') {
    scenes.push({
      id: 'medan',
      title: 'Bentuk medan',
      text: 'Di medan tiga dimensi, sebaran kelas bisa dibandingkan dengan bentuk permukaan bumi. Relief di layar diperbesar supaya terbaca, jadi kemiringan yang terlihat bukan kemiringan sebenarnya. Area abu-abu tidak punya kelas pada data ini.',
      figure: null,
      camera: 'medan',
      stage: { classIds: null, showRecords: false, showPoints: false },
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
    const span = first === last ? `semuanya pada ${first}` : `dari ${first} sampai ${last}`;
    scenes.push({
      id: 'catatan',
      title: 'Catatan longsor',
      text: `Arsip PVMBG yang tersedia memuat ${formatNumber(riwayat.jumlah)} catatan gerakan tanah di dalam ${nama}, ${span}: ${recordSplit(riwayat.per_kelas)}. Arsip ini hanya memuat kejadian yang dilaporkan dan diperiksa, jadi jumlahnya bukan seluruh longsor yang pernah terjadi.`,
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
      outlook = `Sekarang dari sebaran bahaya ke hujan yang diprakirakan. Untuk ${period}, indikasi SIGAP ${noun} di ${nama} Normal: prakiraan hujan di titik pantau tidak mencapai ambang pemicu. Ini indikasi sistem, bukan peringatan resmi.`;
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
    const b = compare.wilayah.nama;
    const wider = high.luas_km2 === other.luas_km2 ? null : high.luas_km2 > other.luas_km2 ? nama : b;
    const larger = high.persen_wilayah === other.persen_wilayah ? null : high.persen_wilayah > other.persen_wilayah ? nama : b;
    let reading = 'Kedua wilayah sama pada salah satu ukuran.';
    if (wider && larger && wider !== larger) reading = `Kelas tinggi lebih luas di ${wider}, tetapi bagiannya terhadap seluruh wilayah lebih besar di ${larger}. Ukuran wilayah ikut menentukan perbandingan ini.`;
    else if (wider && larger) reading = `${wider} lebih besar di kedua ukuran.`;
    scenes.push({
      id: 'banding',
      title: 'Dua ukuran, dua urutan',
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

  return scenes.map((scene) => ({ ...scene, duration: sceneDuration(scene.text) }));
}
