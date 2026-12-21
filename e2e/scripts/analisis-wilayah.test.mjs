// Uji unit bagian Analisis Wilayah yang tidak butuh browser: kalimat temuan yang
// disusun otomatis dari angka wilayah (web/src/lib/temuan-wilayah.js), potret untuk
// infografis (penjaga wilayah, bahaya, dan keadaan bagian yang dihitung terpisah), dan
// ketukan cerita yang memakai kalimat yang sama. Jalankan di e2e/: npm run test:skrip
//
// Semua angka di berkas ini buatan untuk pengujian, bukan data wilayah sungguhan.
// Kalimat yang sama diperiksa terhadap data semua kab/kota oleh scripts/cek-narasi.mjs
// (npm run narasi): angka buatan hanya menguji keadaan yang terpikir oleh penulis ujinya.
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { describe, test } from 'node:test';
import { classRows, compareHigh, facilityReading, headline, km2, pct, recordYears, rowPct, shareKind, summaryText } from '../../web/src/lib/analisis-wilayah.js';
import { buildScenes, naturalShare, storySubtitles } from '../../web/src/lib/cerita-wilayah.js';
import { rangeRelation, terrainReading, usedSources } from '../../web/src/lib/medan-kelas.js';
import { narratorFor, recordedDuration, recordedScenes, recordingFor } from '../../web/src/lib/rekaman-cerita.js';
import recordings from '../../web/src/lib/rekaman-cerita.json' with { type: 'json' };
import { buildFindings, EVIDENCE, groupFindings, normalKind, patchReading, recordsReading } from '../../web/src/lib/temuan-wilayah.js';
import { readingHtml } from '../../web/src/ui/analisis-wilayah.js';
import { patchHeadline, snapshotOf, terrainPart } from '../../web/src/ui/infografis-wilayah.js';

const SUMBER = ['inarisk', 'batas', 'pvmbg', 'open-meteo', 'osm'].map((id) => ({ id, lembaga: id, produk: `produk ${id}`, tautan: `https://contoh.test/${id}`, atribusi: id }));
const kelas = (rendah, sedang, tinggi) => [
  { id: 'rendah', luas_km2: rendah * 10, persen_wilayah: rendah },
  { id: 'sedang', luas_km2: sedang * 10, persen_wilayah: sedang },
  { id: 'tinggi', luas_km2: tinggi * 10, persen_wilayah: tinggi },
];
// Baris "catatan terhadap luas kelas": bagian catatan di kelas tinggi dengan selangnya.
const banding = (persenCatatan, selang, persenLuas) => [
  { kelas: 'rendah', catatan: 5, persen_catatan: 10, selang95_persen: [4, 22], persen_luas: 20, rasio: 0.5 },
  { kelas: 'sedang', catatan: 10, persen_catatan: 20, selang95_persen: [11, 34], persen_luas: 30, rasio: 0.67 },
  { kelas: 'tinggi', catatan: 30, persen_catatan: persenCatatan, selang95_persen: selang, persen_luas: persenLuas, rasio: 1.5 },
  { kelas: 'tanpa_kelas', catatan: 5, persen_catatan: 10, selang95_persen: [4, 22], persen_luas: 10, rasio: 1 },
];

// Ringkasan wilayah buatan seluas 1.000 km² (1% = 10 km²). ubah menimpa bagiannya.
function ringkasan(ubah = {}) {
  const dasar = {
    dibuat_pada: '2026-12-14T03:00:00.000Z',
    wilayah: { kode: '99.01', nama: 'Kabupaten Uji Satu', provinsi: { kode: '99', nama: 'Provinsi Uji' }, luas_km2: 1000, bagian: 1, bbox: [100, -1, 101, 0] },
    bahaya: {
      id: 'longsor',
      status: 'ada',
      resolusi_m: 550,
      resolusi_derajat: 0.005,
      kelas: kelas(20, 30, 40),
      berkelas_km2: 900,
      berkelas_persen: 90,
      tanpa_kelas_km2: 100,
      tanpa_kelas_persen: 10,
      petak_tinggi: { terluas_km2: 250, persen_kelas: 62.5, jumlah_bagian: 12, bbox: [100.1, -0.9, 100.6, -0.2] },
    },
    riwayat: { status: 'ada', jumlah: 50, rentang: { awal: '2010-01-01', akhir: '2024-05-01' }, per_kelas: { rendah: 5, sedang: 10, tinggi: 30, tanpa_nilai: 5 }, banding_luas: banding(60, [46.2, 72.4], 40) },
    fasilitas: { status: 'ada', jumlah: 50, di_kelas_tinggi: 7, per_kategori: [] },
    titik_pantau: { jumlah: 3 },
    indikasi: {
      status: 'ada',
      level: 1,
      label: 'Waspada',
      puncak: '2026-12-15',
      periode: { dari: '2026-12-14', sampai: '2026-12-16' },
      hari: [
        { tanggal: '2026-12-14', level: 0, hujan_mm: 4 },
        { tanggal: '2026-12-15', level: 1, hujan_mm: 31.4 },
        { tanggal: '2026-12-16', level: 0, hujan_mm: 9.5 },
      ],
      run: { id: 7, rules_version: 'v1.1', finished_at: '2026-12-14T00:12:00.000Z' },
      alasan: 'hujan 31,4 mm pada hari itu',
      titik: { lat: -0.5, lon: 100.5 },
      aturan: null,
    },
    jejak_indikasi: { sampai: '2026-12-14', jumlah_hari: 30, hari: [] },
    sumber: SUMBER,
    kualitas: [],
  };
  return { ...dasar, ...ubah, wilayah: { ...dasar.wilayah, ...ubah.wilayah }, bahaya: { ...dasar.bahaya, ...ubah.bahaya } };
}

const q = (q1, median, q3) => ({ q1, median, q3 });
// Jawaban bagian medan buatan. Tiap kelas: [sel, lereng {q1, median, q3}, ketinggian].
function medan(perKelas, ubah = {}) {
  const baris = (id, [sel, lereng, elevasi]) => ({ id, sel, lereng_derajat: sel >= 30 ? lereng : null, elevasi_m: sel >= 30 ? elevasi : null });
  return {
    kode: '99.01',
    bahaya: 'longsor',
    status: 'ada',
    min_sel_kelas: 30,
    langkah_contoh: 1,
    piksel_m: 153,
    sumber: { id: 'terrain-tiles', lembaga: 'Terrain Tiles', produk: 'Elevasi', tautan: 'https://contoh.test/elevasi', atribusi: 'uji' },
    kelas: Object.entries(perKelas).map(([id, isi]) => baris(id, isi)),
    seluruh: { sel: 2000, lereng_derajat: q(3, 9, 15), elevasi_m: q(40, 300, 700) },
    ...ubah,
  };
}
const MEDAN_SEARAH = { tinggi: [800, q(14, 18, 22), q(300, 600, 900)], sedang: [500, q(9, 12, 13), q(150, 320, 500)], rendah: [400, q(2, 5, 8), q(20, 90, 140)], tanpa_kelas: [300, q(0.2, 0.8, 1.4), q(3, 10, 30)] };
const MEDAN_BERLAWANAN = { ...MEDAN_SEARAH, rendah: [400, q(11, 15, 19), q(400, 800, 1100)] };

const temuan = (masukan, pilihan) => buildFindings(masukan, pilihan);
const satu = (daftar, id) => daftar.find((t) => t.id === id) ?? null;
const teks = (daftar, id) => satu(daftar, id)?.text ?? null;
const GABUNGAN = { kode: '99.01', luas_wilayah_km2: 1000, banjir_tinggi: { luas_km2: 120, persen_wilayah: 12 }, longsor_tinggi: { luas_km2: 400, persen_wilayah: 40 }, irisan: { luas_km2: 30, persen_wilayah: 3 }, gabungan: { luas_km2: 490, persen_wilayah: 49 } };

describe('temuan wilayah: kalimat disusun dari angka wilayah itu sendiri', () => {
  test('dua wilayah berbeda menghasilkan kalimat dengan nama dan angkanya masing-masing', () => {
    const a = temuan({ summary: ringkasan(), overlap: GABUNGAN, terrain: medan(MEDAN_BERLAWANAN) });
    const lain = ringkasan({
      wilayah: { kode: '98.02', nama: 'Kota Uji Dua', luas_km2: 2000 },
      bahaya: { kelas: [{ id: 'rendah', luas_km2: 100, persen_wilayah: 5 }, { id: 'sedang', luas_km2: 200, persen_wilayah: 10 }, { id: 'tinggi', luas_km2: 150, persen_wilayah: 7.5 }], petak_tinggi: { terluas_km2: 22, persen_kelas: 14.7, jumlah_bagian: 40, bbox: [1, 1, 2, 2] } },
    });
    const b = temuan({ summary: lain });
    assert.equal(teks(a, 'kelas'), '40,0% luas Kabupaten Uji Satu (400,0 km²) berada di kelas bahaya tanah longsor tinggi.');
    assert.equal(teks(b, 'kelas'), '7,5% luas Kota Uji Dua (150,0 km²) berada di kelas bahaya tanah longsor tinggi.');
    const semuaA = a.map((t) => t.text).join(' ');
    const semuaB = b.map((t) => t.text).join(' ');
    assert.doesNotMatch(semuaA, /Kota Uji Dua|150,0 km²|14,7%/);
    assert.doesNotMatch(semuaB, /Kabupaten Uji Satu|400,0 km²|62,5%/);
    // Tidak ada nama wilayah atau angka sungguhan yang tertulis tetap di modulnya.
    assert.doesNotMatch(`${semuaA} ${semuaB}`, /Padang|Bandung|Merauke|17,7|38,8/);
  });

  test('tiap temuan membawa jenis bukti dan bagian rinciannya; pengelompokan mengikuti urutan jenis bukti', () => {
    const daftar = temuan({ summary: ringkasan(), overlap: GABUNGAN, terrain: medan(MEDAN_SEARAH) });
    for (const t of daftar) {
      assert.ok(EVIDENCE.some((e) => e.id === t.evidence), `${t.id}: jenis bukti ${t.evidence}`);
      assert.ok(t.section && t.text.endsWith('.'), t.id);
    }
    assert.deepEqual(groupFindings(daftar).map((g) => g.id), ['bahaya', 'medan', 'kejadian', 'fasilitas', 'indikasi']);
    // Tanpa medan dan tanpa luas gabungan, temuannya tidak dibuat; kelompok kosong dilewati.
    const tanpa = temuan({ summary: ringkasan() });
    assert.equal(satu(tanpa, 'gabungan'), null);
    assert.deepEqual(groupFindings(tanpa).map((g) => g.id), ['bahaya', 'kejadian', 'fasilitas', 'indikasi']);
    assert.deepEqual(groupFindings([]), []);
  });

  test('batas tafsir tiap jenis bukti memisahkan bahaya, medan, kejadian, fasilitas, dan indikasi', () => {
    const batas = Object.fromEntries(EVIDENCE.map((e) => [e.id, e.limit]));
    assert.match(batas.bahaya, /bukan catatan kejadian dan bukan prakiraan/);
    assert.match(batas.medan, /bukan penjelasan sebab dan bukan model kerawanan/);
    assert.match(batas.kejadian, /dilaporkan dan diperiksa PVMBG/);
    assert.match(batas.fasilitas, /bukan jumlah penduduk terpapar/);
    assert.match(batas.indikasi, /bukan peringatan resmi dan bukan kepastian kejadian/);
  });
});

describe('temuan wilayah: peta bahaya', () => {
  test('bagian tanpa kelas disebut hanya bila lebih dari separuh, dan tidak pernah disebut aman', () => {
    const dengan = (persen) => teks(temuan({ summary: ringkasan({ bahaya: { tanpa_kelas_persen: persen, tanpa_kelas_km2: persen * 10 } }) }), 'tanpa-kelas');
    assert.equal(dengan(40), null);
    assert.equal(dengan(50), null);
    assert.equal(dengan(60), 'Lebih dari separuh wilayah (60,0%) tidak berkelas pada data ini; itu berarti indeks nol atau tanpa nilai, bukan aman.');
    assert.match(dengan(96), /^Hampir seluruh wilayah \(96,0%\)/);
  });

  test('tanpa kelas tinggi, raster tanpa sel berkelas, dan raster yang belum dimuat ditulis apa adanya', () => {
    const nol = temuan({ summary: ringkasan({ bahaya: { kelas: kelas(40, 50, 0), petak_tinggi: null } }) });
    assert.equal(teks(nol, 'kelas'), 'Tidak ada bagian Kabupaten Uji Satu yang masuk kelas bahaya tanah longsor tinggi; 90,0% wilayahnya berkelas rendah atau sedang.');
    assert.equal(satu(nol, 'petak'), null);
    const kosong = temuan({ summary: ringkasan({ bahaya: { status: 'tanpa_kelas' } }) });
    assert.match(teks(kosong, 'kelas'), /tidak memuat sel berkelas di Kabupaten Uji Satu.*tidak berarti aman\.$/);
    assert.deepEqual(kosong.filter((t) => t.evidence === 'bahaya').map((t) => t.id), ['kelas']);
    assert.match(teks(temuan({ summary: ringkasan({ bahaya: { status: 'belum_dimuat' } }) }), 'kelas'), /belum dimuat ke basis data ini/);
  });

  const petak = (persen, jumlah) => ({ terluas_km2: persen * 4, persen_kelas: persen, jumlah_bagian: jumlah, bbox: [0, 0, 1, 1] });

  test('bidang terluas: kata-katanya mengikuti bagiannya terhadap seluruh kelas tinggi', () => {
    const dengan = (persen, jumlah = 9) => teks(temuan({ summary: ringkasan({ bahaya: { petak_tinggi: petak(persen, jumlah) } }) }), 'petak');
    assert.equal(dengan(100, 1), 'Kelas tinggi berupa satu bidang yang bersambung seluas 400,0 km².');
    assert.equal(dengan(62.5), 'Lebih dari separuh kelas tinggi (62,5%) berada di satu bidang yang bersambung seluas 250,0 km².');
    assert.equal(dengan(40), 'Bidang kelas tinggi terluas yang bersambung seluas 160,0 km², 40,0% dari seluruh kelas tinggi.');
    assert.equal(dengan(20), 'Kelas tinggi tidak terkumpul di satu tempat: bidang terluasnya yang bersambung (80,0 km²) hanya 20,0% dari seluruh kelas tinggi.');
    // Di bawah 99,5% jumlah bidangnya tidak disebut, dan kalimatnya tetap benar untuk berapa pun bidangnya.
    assert.equal(dengan(99.4, 3), 'Lebih dari separuh kelas tinggi (99,4%) berada di satu bidang yang bersambung seluas 397,6 km².');
  });

  // Keadaan ini ditemukan pada data sungguhan (14 Des 2026): sembilan bidang, yang
  // terluas 99,622% kelas tinggi, ditulis "satu bidang" karena persennya ≥ 99,5.
  test('jumlah bidang dibaca dari geometrinya: persentase bidang terluas tidak pernah menjadikannya "satu bidang"', () => {
    for (const persen of [99.5, 99.622, 99.95, 99.999, 100]) {
      const summary = ringkasan({ bahaya: { petak_tinggi: petak(persen, 9) } });
      const panel = teks(temuan({ summary }), 'petak');
      const lisan = teks(temuan({ summary }, { spoken: true }), 'petak');
      const cerita = buildScenes({ summary, records: [] }).find((scene) => scene.id === 'petak').beats[0].text;
      const lembar = patchHeadline(petak(persen, 9), 'Kabupaten Uji Satu');
      for (const text of [panel, lisan, cerita, lembar]) {
        assert.match(text, /9 bidang/, text);
        assert.doesNotMatch(text, /berupa satu bidang|(^|[^\d.,])100(,0)?(%| persen)/, text);
      }
      // Bagian yang membulat ke 100% selagi bidangnya masih beberapa ditulis "lebih dari 99,9%".
      for (const text of [panel, lembar]) assert.equal(/lebih dari 99,9%/.test(text), persen >= 99.95, text);
      for (const text of [lisan, cerita]) assert.equal(/lebih dari 99,9 persen/.test(text), persen >= 99.95, text);
    }
    const summary = ringkasan({ bahaya: { petak_tinggi: petak(99.622, 9) } });
    assert.equal(teks(temuan({ summary }), 'petak'), 'Kelas tinggi terdiri dari 9 bidang. Bidang terluas mencakup 398,5 km² atau 99,6% dari total luas kelas tinggi.');
    assert.equal(
      buildScenes({ summary, records: [] }).find((scene) => scene.id === 'petak').beats[0].text,
      'Kelas tinggi di Kabupaten Uji Satu terdiri dari 9 bidang. Bidang terluas mencakup 398,5 kilometer persegi atau 99,6 persen dari total luas kelas tinggi.',
    );
    assert.equal(patchHeadline(petak(99.622, 9), 'Kabupaten Uji Satu'), 'Dari 9 bidang kelas tinggi di Kabupaten Uji Satu, yang terluas mencakup 99,6% dari total luas kelas tinggi.');
    assert.equal(patchHeadline(petak(99.999, 2), 'Kabupaten Uji Satu'), 'Dari 2 bidang kelas tinggi di Kabupaten Uji Satu, yang terluas mencakup lebih dari 99,9% dari total luas kelas tinggi.');
  });

  test('"satu bidang" hanya untuk kelas tinggi yang memang satu bidang, di panel, cerita, dan lembar', () => {
    const satu = ringkasan({ bahaya: { petak_tinggi: petak(100, 1) } });
    assert.equal(buildScenes({ summary: satu, records: [] }).find((scene) => scene.id === 'petak').beats[0].text, 'Kelas tinggi di Kabupaten Uji Satu berupa satu bidang yang bersambung, seluas 400 kilometer persegi.');
    assert.equal(patchHeadline(petak(100, 1), 'Kabupaten Uji Satu'), 'Kelas tinggi di Kabupaten Uji Satu berupa satu bidang yang bersambung.');
    assert.deepEqual([patchReading(petak(100, 1)).single, patchReading(petak(100, 2)).single, patchReading(petak(99.7, 1)).dominant], [true, false, false]);
    // Dua bidang pun bukan satu bidang, walau yang kedua hanya serpihan di garis batas.
    assert.equal(teks(temuan({ summary: ringkasan({ bahaya: { petak_tinggi: petak(99.997, 2) } }) }), 'petak'), 'Kelas tinggi terdiri dari 2 bidang. Bidang terluas mencakup 400,0 km² atau lebih dari 99,9% dari total luas kelas tinggi.');
    // Halaman bidang terluas untuk bagian yang lain: bagiannya dulu, lalu letaknya.
    assert.equal(patchHeadline(petak(55.8, 38), 'Kabupaten Uji Satu'), '55,8% dari seluruh kelas tinggi di Kabupaten Uji Satu berada di satu bidang yang bersambung.');
  });

  test('luas gabungan: bertumpang, hampir tidak bertumpang, atau hanya satu bahaya yang punya kelas tinggi', () => {
    const dengan = (ubah) => teks(temuan({ summary: ringkasan(), overlap: { ...GABUNGAN, ...ubah } }), 'gabungan');
    assert.equal(dengan({}), 'Kelas tinggi banjir (120,0 km²) dan kelas tinggi longsor (400,0 km²) bertumpang tindih di 30,0 km²; gabungan uniknya 49,0% wilayah, bukan jumlah dua persentasenya.');
    // Irisan di bawah 1% dari kelas tinggi yang lebih sempit.
    assert.equal(dengan({ irisan: { luas_km2: 0.4, persen_wilayah: 0.04 }, gabungan: { luas_km2: 519.6, persen_wilayah: 52 } }), 'Kelas tinggi banjir (120,0 km²) dan kelas tinggi longsor (400,0 km²) hampir tidak bertumpang tindih (0,40 km²); gabungan uniknya 52,0% wilayah.');
    // Irisan yang persis nol bukan "hampir tidak": tidak ada sel yang berkelas tinggi di keduanya.
    assert.equal(dengan({ irisan: { luas_km2: 0, persen_wilayah: 0 }, gabungan: { luas_km2: 520, persen_wilayah: 52 } }), 'Kelas tinggi banjir (120,0 km²) dan kelas tinggi longsor (400,0 km²) tidak bertumpang tindih pada data ini; gabungan uniknya 52,0% wilayah.');
    // Irisan yang ada tetapi sangat sempit tidak ditulis 0,00 km².
    assert.equal(dengan({ irisan: { luas_km2: 0.0026, persen_wilayah: 0 }, gabungan: { luas_km2: 520, persen_wilayah: 52 } }), 'Kelas tinggi banjir (120,0 km²) dan kelas tinggi longsor (400,0 km²) hampir tidak bertumpang tindih (kurang dari 0,01 km²); gabungan uniknya 52,0% wilayah.');
    assert.equal(dengan({ banjir_tinggi: { luas_km2: 0, persen_wilayah: 0 }, irisan: { luas_km2: 0, persen_wilayah: 0 } }), 'Dari dua bahaya yang dipetakan, hanya longsor yang punya kelas tinggi di wilayah ini (400,0 km²); kelas tinggi banjir tidak ada pada data ini.');
    assert.equal(dengan({ banjir_tinggi: { luas_km2: 0, persen_wilayah: 0 }, longsor_tinggi: { luas_km2: 0, persen_wilayah: 0 } }), null);
  });
});

describe('temuan wilayah: medan', () => {
  const banjir = () => ringkasan({ bahaya: { id: 'banjir' }, riwayat: { status: 'tanpa_inventaris', alasan: 'uji', jumlah: null } });

  test('longsor: nilai tengah lereng tiap kelas disebut berdampingan, dari kelas terendah, tanpa menyebut urutannya', () => {
    const berlawanan = temuan({ summary: ringkasan(), terrain: medan(MEDAN_BERLAWANAN) });
    assert.equal(teks(berlawanan, 'medan-fokus'), 'Nilai tengah lereng sel kelas tinggi 18,0°, dibanding 9,0° untuk seluruh sel wilayah.');
    // Rendah 15,0° di atas sedang 12,0°: angkanya ditulis, kesimpulannya tidak.
    assert.equal(teks(berlawanan, 'medan-kelas'), 'Nilai tengah lereng sel kelas rendah 15,0°, kelas sedang 12,0°, dan kelas tinggi 18,0°.');
    assert.equal(satu(berlawanan, 'medan-kelas').about, null);
    const searah = temuan({ summary: ringkasan(), terrain: medan(MEDAN_SEARAH) });
    assert.equal(teks(searah, 'medan-kelas'), 'Nilai tengah lereng sel kelas rendah 5,0°, kelas sedang 12,0°, dan kelas tinggi 18,0°.');
    // Nilai tengah yang sama pun disebut apa adanya (dulu kalimatnya hilang).
    const sama = medan({ ...MEDAN_SEARAH, sedang: [500, q(14, 18, 22), q(150, 320, 500)] });
    assert.equal(teks(temuan({ summary: ringkasan(), terrain: sama }), 'medan-kelas'), 'Nilai tengah lereng sel kelas rendah 5,0°, kelas sedang 18,0°, dan kelas tinggi 18,0°.');
  });

  test('banjir dibaca dari ketinggian, dan selisih satu meter tidak menjadi kalimat urutan', () => {
    const lembah = medan({ tinggi: [900, q(0.2, 0.6, 1.1), q(3, 8, 20)], sedang: [400, q(1, 2, 4), q(15, 40, 80)], rendah: [300, q(3, 6, 9), q(60, 150, 300)] }, { bahaya: 'banjir' });
    const daftar = temuan({ summary: banjir(), terrain: lembah });
    assert.equal(teks(daftar, 'medan-fokus'), 'Nilai tengah ketinggian sel kelas tinggi 8 m, dibanding 300 m untuk seluruh sel wilayah.');
    assert.equal(teks(daftar, 'medan-kelas'), 'Nilai tengah ketinggian sel kelas rendah 150 m, kelas sedang 40 m, dan kelas tinggi 8 m.');
    // Keadaan dari data sungguhan (14 Des 2026): sedang 19 m dan tinggi 20 m pernah
    // ditulis "kelas sedang terletak lebih rendah ... urutan kelas tidak searah".
    const tipis = medan({ tinggi: [900, q(0.2, 0.6, 1.1), q(12, 20, 31)], sedang: [400, q(1, 2, 4), q(11, 19, 30)] }, { bahaya: 'banjir' });
    assert.equal(teks(temuan({ summary: banjir(), terrain: tipis }), 'medan-kelas'), 'Nilai tengah ketinggian sel kelas sedang 19 m dan kelas tinggi 20 m.');
    assert.equal(teks(temuan({ summary: banjir(), terrain: tipis }, { spoken: true }), 'medan-kelas'), 'Nilai tengah ketinggian sel kelas sedang 19 meter dan kelas tinggi 20 meter.');
  });

  test('kalimat medan tidak menyimpulkan: tanpa "lebih", "naik", "searah", atau "membedakan", berapa pun selisihnya', () => {
    const jauh = medan({ tinggi: [800, q(30, 40, 50), q(900, 1500, 2100)], rendah: [400, q(1, 2, 3), q(5, 10, 20)] });
    const dekat = medan({ tinggi: [800, q(14, 18.1, 22), q(300, 600, 900)], sedang: [500, q(13.9, 18, 22.1), q(299, 601, 900)] });
    for (const terrain of [medan(MEDAN_SEARAH), medan(MEDAN_BERLAWANAN), jauh, dekat]) {
      for (const summary of [ringkasan(), banjir()]) {
        for (const pilihan of [{}, { spoken: true }]) {
          const kalimat = temuan({ summary, terrain: { ...terrain, bahaya: summary.bahaya.id } }, pilihan).filter((t) => t.evidence === 'medan');
          assert.ok(kalimat.length >= 2, 'ada temuan medan');
          for (const t of kalimat) assert.doesNotMatch(t.text, /\b(lebih|kurang|naik|turun|searah|urutan|membedakan|berbeda|curam|landai|jadi|maka|berarti)\b/i, t.text);
        }
      }
    }
  });

  test('rentang tengah kelas tertinggi: beririsan dengan kelas terdekat, atau terpisah dari semuanya', () => {
    // Tinggi 14–22° dan sedang 9–13°: terpisah; rendah 2–8° juga.
    assert.equal(
      teks(temuan({ summary: ringkasan(), terrain: medan(MEDAN_SEARAH) }), 'medan-rentang'),
      'Separuh sel kelas tinggi berlereng 14,0–22,0°; pada ketelitian angka ini rentang itu terpisah dari rentang tengah kelas rendah (2,0–8,0°) dan sedang (9,0–13,0°).',
    );
    // Rendah 11–19° beririsan paling panjang dengan tinggi 14–22°.
    assert.equal(
      teks(temuan({ summary: ringkasan(), terrain: medan(MEDAN_BERLAWANAN) }), 'medan-rentang'),
      'Separuh sel kelas tinggi berlereng 14,0–22,0°, dan separuh sel kelas rendah 11,0–19,0°: pada ketelitian angka ini kedua rentang itu beririsan.',
    );
    assert.equal(satu(temuan({ summary: ringkasan(), terrain: medan(MEDAN_BERLAWANAN) }), 'medan-rentang').about, 'tinggi');
    // Irisan setipis satu satuan tampilan tetap hanya "beririsan": tidak ada kesimpulan darinya.
    const tipis = medan({ tinggi: [900, q(0.1, 0.2, 0.4), q(5, 6, 7)], rendah: [300, q(0.2, 0.3, 0.5), q(6, 7, 8)] }, { bahaya: 'banjir' });
    assert.equal(teks(temuan({ summary: banjir(), terrain: tipis }), 'medan-rentang'), 'Separuh sel kelas tinggi berada di ketinggian 5–7 m, dan separuh sel kelas rendah 6–8 m: pada ketelitian angka ini kedua rentang itu beririsan.');
  });

  test('rentang tengah yang ujungnya sama pada angka yang tampil ditulis bertemu di ujung itu', () => {
    // Tinggi 14,0–22,0° dan sedang 9,0–14,0°: keduanya memuat 14,0°.
    const sentuh = medan({ ...MEDAN_SEARAH, sedang: [500, q(9, 12, 14), q(150, 320, 500)] });
    assert.equal(teks(temuan({ summary: ringkasan(), terrain: sentuh }), 'medan-rentang'), 'Separuh sel kelas tinggi berlereng 14,0–22,0°, dan separuh sel kelas sedang 9,0–14,0°: pada ketelitian angka ini kedua rentang itu bertemu di 14,0°.');
    assert.equal(
      teks(temuan({ summary: ringkasan(), terrain: sentuh }, { spoken: true }), 'medan-rentang'),
      'Separuh sel kelas tinggi berlereng 14 sampai 22 derajat, dan separuh sel kelas sedang 9 sampai 14 derajat: pada ketelitian angka ini kedua rentang itu bertemu di 14 derajat.',
    );
    // Banjir, ketinggian dalam meter bulat: 5–6 m dan 6–8 m.
    const dataran = medan({ tinggi: [900, q(0.1, 0.2, 0.4), q(5, 6, 6)], rendah: [300, q(0.2, 0.3, 0.5), q(6, 7, 8)] }, { bahaya: 'banjir' });
    assert.equal(teks(temuan({ summary: banjir(), terrain: dataran }), 'medan-rentang'), 'Separuh sel kelas tinggi berada di ketinggian 5–6 m, dan separuh sel kelas rendah 6–8 m: pada ketelitian angka ini kedua rentang itu bertemu di 6 m.');
  });

  test('letak dua rentang dibaca pada angka yang tampil, bukan pada desimal di belakangnya', () => {
    // 13,96 dan 14,04 sama-sama tampil 14,0°: bertemu, bukan terpisah 0,08°.
    assert.deepEqual(rangeRelation(q(14.04, 18, 22), q(9, 12, 13.96), 1), { overlap: 0, relation: 'bertemu', meet: 14 });
    assert.deepEqual(rangeRelation(q(5.4, 6, 6.4), q(6.4, 7, 8), 0), { overlap: 0, relation: 'bertemu', meet: 6 });
    assert.equal(rangeRelation(q(14, 18, 22), q(9, 12, 13.9), 1).relation, 'terpisah');
    assert.equal(rangeRelation(q(14, 18, 22), q(9, 12, 14.1), 1).relation, 'beririsan');
    assert.equal(rangeRelation(q(14, 18, 22), q(9, 12, 14.1), 1).overlap, 0.1);
    // Urutan argumennya tidak mengubah hasil.
    assert.deepEqual(rangeRelation(q(6, 7, 8), q(5, 6, 6), 0), rangeRelation(q(5, 6, 6), q(6, 7, 8), 0));
    // Kelas yang semua selnya di ketinggian yang sama: rentangnya satu titik.
    assert.deepEqual(rangeRelation(q(0, 0, 0), q(0, 2, 5), 0), { overlap: 0, relation: 'bertemu', meet: 0 });
    assert.equal(rangeRelation(q(0, 0, 0), q(1, 2, 5), 0).relation, 'terpisah');
  });

  test('tanpa angka medan tidak ada temuan medan: belum dihitung, wilayah terlalu kecil, atau sel tiap kelas terlalu sedikit', () => {
    const idMedan = (terrain) => temuan({ summary: ringkasan(), terrain }).filter((t) => t.evidence === 'medan').map((t) => t.id);
    assert.deepEqual(idMedan(null), []);
    assert.deepEqual(idMedan({ ...medan(MEDAN_SEARAH), status: 'tanpa_sel', kelas: [], seluruh: null }), []);
    assert.deepEqual(idMedan(medan({ tinggi: [12, null, null], tanpa_kelas: [400, q(0, 1, 2), q(1, 5, 9)] })), []);
    // Satu kelas yang terukur: angkanya ada, tetapi tidak ada kelas lain untuk disebut di sampingnya.
    assert.deepEqual(idMedan(medan({ tinggi: [800, q(14, 18, 22), q(300, 600, 900)], rendah: [10, null, null] })), ['medan-fokus']);
    assert.deepEqual(idMedan(medan(MEDAN_SEARAH)), ['medan-fokus', 'medan-kelas', 'medan-rentang']);
  });
});

describe('temuan wilayah: kejadian tercatat, fasilitas, dan indikasi', () => {
  test('catatan longsor dibandingkan dengan luas kelas lewat selangnya, bukan lewat persennya saja', () => {
    const dengan = (jumlah, baris) => teks(temuan({ summary: ringkasan({ riwayat: { status: 'ada', jumlah, banding_luas: baris } }) }), 'catatan');
    assert.equal(
      dengan(50, banding(60, [46.2, 72.4], 40)),
      'Dari 50 catatan gerakan tanah PVMBG, 60,0% catatan (selang 95% 46,2–72,4%) jatuh di kelas tinggi, yang luasnya 40,0% wilayah. Catatan lebih rapat di kelas tinggi daripada bila tersebar merata menurut luas.',
    );
    // Persen catatan lebih besar daripada persen luas, tetapi selangnya memuat persen luas.
    assert.match(dengan(50, banding(52, [38.5, 65.2], 40)), /Selang itu memuat bagian luasnya, jadi data ini belum menunjukkan catatan lebih rapat di kelas tinggi\.$/);
    assert.match(dengan(50, banding(20, [11.2, 33], 40)), /Catatan lebih jarang di kelas tinggi daripada bila tersebar merata menurut luas\.$/);
    // Di bawah sepuluh catatan tidak ada tafsiran.
    assert.equal(dengan(9, banding(60, [30, 85], 40)), '9 catatan gerakan tanah PVMBG jatuh di dalam Kabupaten Uji Satu: terlalu sedikit untuk dibandingkan dengan luas kelas.');
    // Catatannya cukup, tetapi tidak ada luas kelas untuk dibandingkan: alasannya bukan "terlalu sedikit".
    assert.equal(dengan(25, null), '25 catatan gerakan tanah PVMBG jatuh di dalam Kabupaten Uji Satu; raster kelas bahaya belum dimuat, jadi belum bisa dibandingkan dengan luas kelas.');
  });

  test('wilayah tanpa kelas tinggi: catatan tidak dibandingkan dengan kelas yang luasnya nol', () => {
    const barisNol = banding(0, [0, 24.2], 0).map((row) => (row.kelas === 'tinggi' ? { ...row, catatan: 0, rasio: null } : row));
    const tanpaTinggi = ringkasan({ bahaya: { kelas: kelas(40, 50, 0), petak_tinggi: null }, riwayat: { status: 'ada', jumlah: 12, rentang: { awal: '2017-01-01', akhir: '2024-05-01' }, per_kelas: { rendah: 5, sedang: 7, tinggi: 0, tanpa_nilai: 0 }, banding_luas: barisNol } });
    const kalimat = teks(temuan({ summary: tanpaTinggi }), 'catatan');
    assert.equal(kalimat, 'Dari 12 catatan gerakan tanah PVMBG, tidak ada catatan yang jatuh di kelas tinggi; kelas itu tidak ada di wilayah ini pada data ini. Perbandingan dengan luas kelas tinggi tidak dibuat.');
    assert.doesNotMatch(kalimat, /0,0%|selang|belum menunjukkan/);
    // Panel (di bawah tabel) dan cerita memakai bacaan yang sama.
    assert.match(readingHtml(tanpaTinggi), /Tidak ada catatan yang jatuh di kelas tinggi; kelas itu tidak ada di wilayah ini pada data ini\. Perbandingan dengan luas kelas tinggi tidak dibuat\./);
    const cerita = buildScenes({ summary: tanpaTinggi, records: [] }).find((scene) => scene.id === 'catatan').text;
    assert.match(cerita, /Tidak ada catatan yang jatuh di kelas tinggi; kelas itu tidak ada/);
    assert.doesNotMatch(cerita, /selang 95 persen/);
    // Kelas tinggi yang ada tetapi sempit: luasnya (dibulatkan server ke 0,0) tidak ditulis 0,0%.
    const sempit = ringkasan({ bahaya: { kelas: [{ id: 'rendah', luas_km2: 400, persen_wilayah: 40 }, { id: 'sedang', luas_km2: 499.7, persen_wilayah: 49.97 }, { id: 'tinggi', luas_km2: 0.3, persen_wilayah: 0.03 }] }, riwayat: { status: 'ada', jumlah: 12, banding_luas: barisNol } });
    assert.match(teks(temuan({ summary: sempit }), 'catatan'), /jatuh di kelas tinggi, yang luasnya kurang dari 0,1% wilayah\./);
  });

  test('arsip kosong tidak berarti tidak pernah longsor; banjir tidak meminjam arsip longsor', () => {
    assert.match(teks(temuan({ summary: ringkasan({ riwayat: { status: 'kosong', jumlah: 0 } }) }), 'catatan'), /tidak memuat catatan gerakan tanah di dalam Kabupaten Uji Satu; itu tidak berarti tidak pernah terjadi longsor\.$/);
    assert.match(teks(temuan({ summary: ringkasan({ riwayat: { status: 'tanpa_inventaris', jumlah: null } }) }), 'catatan'), /belum punya inventaris kejadian banjir bertitik/);
  });

  test('bacaan catatan untuk tabel panel dan untuk cerita memakai angka yang sama dengan satuan yang berbeda', () => {
    const dengan = (jumlah, baris) => ringkasan({ riwayat: { status: 'ada', jumlah, banding_luas: baris } });
    const baris = banding(60, [46.2, 72.4], 40);
    assert.equal(recordsReading(dengan(50, baris)).share, '60,0% catatan (selang 95% 46,2–72,4%) jatuh di kelas tinggi, yang luasnya 40,0% wilayah');
    assert.equal(recordsReading(dengan(50, baris), { spoken: true }).share, '60 persen catatan (selang 95 persen 46,2 sampai 72,4) jatuh di kelas tinggi, yang luasnya 40 persen wilayah');
    assert.equal(recordsReading(dengan(9, baris)).share, null);
    assert.equal(recordsReading(dengan(50, null)), null);
    // Semua catatan di kelas tinggi: 100% yang memang seluruhnya tetap ditulis 100.
    const semua = banding(100, [92.9, 100], 40).map((row) => (row.kelas === 'tinggi' ? { ...row, catatan: 50 } : { ...row, catatan: 0 }));
    assert.equal(recordsReading(dengan(50, semua)).share, '100,0% catatan (selang 95% 92,9–100,0%) jatuh di kelas tinggi, yang luasnya 40,0% wilayah');
  });

  test('fasilitas: hitungan bila ada, dan keterbatasan peta bila tidak ada yang terpetakan', () => {
    assert.equal(teks(temuan({ summary: ringkasan() }), 'fasilitas'), '7 dari 50 fasilitas yang terpetakan di OpenStreetMap berada di sel kelas tanah longsor tinggi.');
    assert.match(teks(temuan({ summary: ringkasan({ fasilitas: { status: 'kosong', jumlah: 0, di_kelas_tinggi: 0, per_kategori: [] } }) }), 'fasilitas'), /keterbatasan peta, bukan bukti fasilitasnya tidak ada\.$/);
    // Tanpa kelas tinggi di wilayahnya, "0 dari N di kelas tinggi" tidak ditulis sebagai temuan.
    const fasilitas = { status: 'ada', jumlah: 19, di_kelas_tinggi: 0, per_kategori: [] };
    const harap = '19 fasilitas yang terpetakan di OpenStreetMap berada di dalam Kabupaten Uji Satu; wilayah ini tidak punya sel kelas tanah longsor tinggi pada data ini, jadi tidak ada yang dihitung di kelas itu.';
    assert.equal(teks(temuan({ summary: ringkasan({ fasilitas, bahaya: { kelas: kelas(40, 50, 0), petak_tinggi: null } }) }), 'fasilitas'), harap);
    assert.equal(teks(temuan({ summary: ringkasan({ fasilitas, bahaya: { status: 'tanpa_kelas', kelas: kelas(0, 0, 0), petak_tinggi: null } }) }), 'fasilitas'), harap);
    assert.equal(
      teks(temuan({ summary: ringkasan({ fasilitas, bahaya: { status: 'belum_dimuat', kelas: null, petak_tinggi: null } }) }), 'fasilitas'),
      '19 fasilitas yang terpetakan di OpenStreetMap berada di dalam Kabupaten Uji Satu; kelas di titiknya belum bisa dibaca selama raster kelas bahaya tanah longsor belum dimuat.',
    );
    // Keputusannya satu untuk kalimat temuan, bagian Fasilitas di panel, dan lembar.
    assert.deepEqual(facilityReading(ringkasan()), { counted: true, why: null, short: null });
    const tanpaTinggi = facilityReading(ringkasan({ bahaya: { kelas: kelas(40, 50, 0), petak_tinggi: null } }));
    assert.deepEqual([tanpaTinggi.counted, tanpaTinggi.short], [false, 'tidak ada kelas tanah longsor tinggi di wilayah ini']);
    assert.match(tanpaTinggi.why, /^wilayah ini tidak punya sel kelas tanah longsor tinggi pada data ini/);
    const banjir = facilityReading(ringkasan({ bahaya: { id: 'banjir', status: 'belum_dimuat', kelas: null, petak_tinggi: null } }));
    assert.deepEqual([banjir.counted, banjir.short], [false, 'raster kelas banjir belum dimuat']);
  });

  test('indikasi: level dan hujan hari puncak, Normal, atau alasan tidak tersedia; jejak hanya bila cukup hari', () => {
    assert.equal(teks(temuan({ summary: ringkasan() }), 'indikasi'), 'Indikasi SIGAP tanah longsor 14–16 Des: Waspada. Puncaknya 15 Des, dengan prakiraan hujan 31,4 mm di titik penentu.');
    // Normal tanpa uraian per hari (run beraturan lama): levelnya saja, tanpa alasan.
    const normal = ringkasan();
    normal.indikasi = { ...normal.indikasi, level: 0, label: 'Normal' };
    assert.equal(teks(temuan({ summary: normal }), 'indikasi'), 'Indikasi SIGAP tanah longsor 14–16 Des: Normal.');
    const lewat = ringkasan({ indikasi: { status: 'kedaluwarsa', alasan: 'Prakiraan run terakhir sudah lewat.' } });
    assert.equal(teks(temuan({ summary: lewat }), 'indikasi'), 'Indikasi tiga hari tidak tersedia saat ini: Prakiraan run terakhir sudah lewat.');
    // Jejak harian: enam hari belum disebut, tujuh hari disebut.
    const hari = (n) => Array.from({ length: n }, (_, i) => ({ tanggal: `2026-12-${String(i + 1).padStart(2, '0')}`, level: i % 3 === 0 ? 1 : 0, hujan_mm: 5, rules_version: 'v1.1' }));
    const jejak = (n) => teks(temuan({ summary: ringkasan({ jejak_indikasi: { sampai: '2026-12-14', jumlah_hari: 30, hari: hari(n) } }) }), 'jejak');
    assert.equal(jejak(6), null);
    assert.equal(jejak(7), 'Dari 7 hari yang levelnya tersimpan dalam 30 hari terakhir, 3 hari berlevel Waspada ke atas.');
    // Hari yang tersimpan tanpa level (prakiraan hujannya gagal dimuat) bukan hari yang levelnya tersimpan.
    const denganKosong = [...hari(7), { tanggal: '2026-12-08', level: null, hujan_mm: null, rules_version: 'v1.1' }, { tanggal: '2026-12-09', level: null, hujan_mm: null, rules_version: 'v1.1' }];
    assert.equal(teks(temuan({ summary: ringkasan({ jejak_indikasi: { sampai: '2026-12-14', jumlah_hari: 30, hari: denganKosong } }) }), 'jejak'), 'Dari 7 hari yang levelnya tersimpan dalam 30 hari terakhir, 3 hari berlevel Waspada ke atas.');
    assert.equal(teks(temuan({ summary: ringkasan({ jejak_indikasi: { sampai: '2026-12-14', jumlah_hari: 30, hari: denganKosong.slice(1) } }) }), 'jejak'), null);
  });

  // Level Normal punya tiga sebab yang berbeda di aturan indikasi; kalimatnya hanya
  // menyebut yang tersimpan di run itu. Ketiganya ada di data produksi 13 Des 2026.
  test('indikasi Normal: alasannya dibaca dari yang tersimpan, bukan diandaikan "hujan di bawah ambang"', () => {
    const uraian = (tingkat, zona) => ({ hujan_hari_mm: 20, hujan_dua_hari_mm: 30, skor: 2.5, tingkat_pemicu: tingkat, kelas_zona: zona, cocok: true });
    const normal = (hari, ubah = {}) => {
      const dasar = ringkasan();
      return { ...dasar, indikasi: { ...dasar.indikasi, level: 0, label: 'Normal', puncak: null, hari: hari.map((u, i) => ({ tanggal: `2026-12-1${4 + i}`, level: 0, hujan_mm: 20, uraian: u })), ...ubah } };
    };
    const kalimat = (summary, pilihan) => teks(temuan({ summary }, pilihan), 'indikasi');
    const cerita = (summary) => buildScenes({ summary, records: [] }).find((scene) => scene.id === 'indikasi').text;

    // 1. Skor di titik penentu tiap hari di bawah ambang pertama.
    const bawah = normal([uraian(0, 'tinggi'), uraian(0, 'tinggi'), uraian(0, 'sedang')]);
    assert.equal(normalKind(bawah.indikasi).kind, 'di_bawah');
    assert.equal(kalimat(bawah), 'Indikasi SIGAP tanah longsor 14–16 Des: Normal. Skor pemicu hujan di titik penentu tiap hari berada di bawah ambang pertama.');

    // 2. Pemicu tingkat 1 tercapai, tetapi di titik berkelas rendah: pada matriks level itu Normal.
    const rendah = normal([uraian(0, 'rendah'), uraian(1, 'rendah'), uraian(1, 'rendah')]);
    assert.equal(normalKind(rendah.indikasi).kind, 'pemicu');
    assert.equal(kalimat(rendah), 'Indikasi SIGAP tanah longsor 14–16 Des: Normal. Pemicu hujan tingkat 1 tercapai pada 15 Des dan 16 Des di titik penentu yang berkelas rendah; pada aturan SIGAP pasangan itu berlevel Normal.');
    assert.match(kalimat(rendah, { spoken: true }), /tercapai pada 15 Desember dan 16 Desember di titik penentu yang berkelas rendah/);
    assert.match(cerita(rendah), /adalah Normal\. Pemicu hujan tingkat 1 tercapai pada 15 Desember dan 16 Desember di titik penentu yang berkelas rendah; pada aturan SIGAP pasangan itu berlevel Normal\. Ini indikasi sistem, bukan peringatan resmi\.$/);

    // 3. Tidak ada titik pantau untuk bahaya ini: Normal tanpa hitungan hujan.
    const tanpaTitik = normal([null, null, null], { titik: null, alasan: 'tidak ada zona bahaya tanah longsor InaRISK seluas ≥ 1 km² di kab/kota ini' });
    assert.equal(normalKind(tanpaTitik.indikasi).kind, 'tanpa_titik');
    assert.equal(kalimat(tanpaTitik), 'Indikasi SIGAP tanah longsor 14–16 Des: Normal. Wilayah ini tidak punya titik pantau tanah longsor pada indikasi ini, jadi level itu tidak dihitung dari prakiraan hujan.');
    assert.match(cerita(tanpaTitik), /adalah Normal\. Wilayah ini tidak punya titik pantau tanah longsor pada indikasi ini, jadi level itu tidak dihitung dari prakiraan hujan\. Ini indikasi sistem/);

    // 4. Ada hari yang alasannya tidak terurai (aturan lama, atau hari tanpa data): tanpa alasan.
    const sebagian = normal([uraian(0, 'tinggi'), null, uraian(0, 'tinggi')]);
    assert.equal(normalKind(sebagian.indikasi).kind, null);
    assert.equal(kalimat(sebagian), 'Indikasi SIGAP tanah longsor 14–16 Des: Normal.');
    assert.match(cerita(sebagian), /adalah Normal\. Ini indikasi sistem, bukan peringatan resmi\.$/);

    // Tingkat pemicu dibaca dari alasan tersimpan, jadi tetap dipakai bila hitung ulang skornya tidak cocok.
    const takCocok = normal([uraian(0, 'rendah'), { ...uraian(1, 'rendah'), cocok: false }, uraian(0, 'rendah')]);
    assert.match(kalimat(takCocok), /Normal\. Pemicu hujan tingkat 1 tercapai pada 15 Des di titik penentu yang berkelas rendah;/);

    // Tidak satu pun menyebut semua titik pantau di bawah ambang: yang tersimpan hanya titik penentu.
    for (const summary of [bawah, rendah, tanpaTitik, sebagian]) assert.doesNotMatch(`${kalimat(summary)} ${cerita(summary)}`, /di titik pantau tidak mencapai ambang/);
  });
});

describe('temuan wilayah: batas bahasa', () => {
  const masukan = [
    { summary: ringkasan(), overlap: GABUNGAN, terrain: medan(MEDAN_SEARAH) },
    { summary: ringkasan(), overlap: { ...GABUNGAN, irisan: { luas_km2: 0, persen_wilayah: 0 } }, terrain: medan(MEDAN_BERLAWANAN) },
    { summary: ringkasan({ bahaya: { status: 'tanpa_kelas' }, riwayat: { status: 'kosong', jumlah: 0 }, fasilitas: { status: 'kosong', jumlah: 0, di_kelas_tinggi: 0, per_kategori: [] } }) },
    { summary: ringkasan({ bahaya: { id: 'banjir', tanpa_kelas_persen: 70 }, riwayat: { status: 'tanpa_inventaris', jumlah: null } }) },
  ];

  test('tidak ada kalimat sebab-akibat, dan kelas bahaya tidak disebut risiko, kerawanan, atau prediksi', () => {
    for (const isi of masukan) {
      for (const pilihan of [{}, { spoken: true }]) {
        for (const t of temuan(isi, pilihan)) {
          assert.doesNotMatch(t.text, /\b(karena|menyebabkan|penyebab|akibat|mengakibatkan|sehingga|dipicu|berpotensi|akan terjadi)\b/i, t.text);
          if (t.evidence !== 'indikasi') assert.doesNotMatch(t.text, /\b(risiko|kerawanan|prediksi|prakiraan|peringatan)\b/i, t.text);
          // Yang disebut indikasi hanya keluaran sistem; kelas InaRISK disebut kelas bahaya.
          if (t.evidence === 'bahaya' || t.evidence === 'medan') assert.doesNotMatch(t.text, /indikasi/i, t.text);
        }
      }
    }
  });

  test('bentuk yang dibacakan menulis satuannya lengkap, tanpa simbol', () => {
    const lisan = temuan(masukan[1], { spoken: true });
    for (const t of lisan) assert.doesNotMatch(t.text, /%|°|km²| mm\b|\d m\b/, t.text);
    assert.equal(teks(lisan, 'kelas'), '40 persen luas Kabupaten Uji Satu (400 kilometer persegi) berada di kelas bahaya tanah longsor tinggi.');
    assert.equal(teks(lisan, 'medan-kelas'), 'Nilai tengah lereng sel kelas rendah 15 derajat, kelas sedang 12 derajat, dan kelas tinggi 18 derajat.');
    assert.equal(teks(lisan, 'medan-rentang'), 'Separuh sel kelas tinggi berlereng 14 sampai 22 derajat, dan separuh sel kelas rendah 11 sampai 19 derajat: pada ketelitian angka ini kedua rentang itu beririsan.');
  });
});

describe('nama wilayah bersingkatan pada narasi', () => {
  // Di basis data hanya satu kab/kota yang namanya memuat titik ("Kabupaten Kep. Siau
  // Tagulandang Biaro"); titik itu dulu memotong narasi penutup cerita menjadi dua.
  const pulau = () => ringkasan({ wilayah: { nama: 'Kabupaten Kep. Uji Satu' }, riwayat: { status: 'kosong', jumlah: 0 } });

  test('narasi cerita menulis namanya lengkap, dan tidak ada kalimat yang terpotong di singkatannya', () => {
    const scenes = buildScenes({ summary: pulau(), records: [] });
    const ketukan = scenes.flatMap((scene) => scene.beats.map((beat) => beat.text));
    for (const kalimat of ketukan) {
      assert.doesNotMatch(kalimat, /Kep\./, kalimat);
      assert.doesNotMatch(kalimat, /^Uji Satu/, kalimat);
    }
    const penutup = scenes.find((scene) => scene.id === 'penutup').beats.map((beat) => beat.text);
    assert.equal(penutup[0], 'Peta ini menunjukkan bagian Kabupaten Kepulauan Uji Satu yang perlu dikaji lebih lanjut, bukan lokasi yang pasti terdampak.');
    assert.equal(penutup.length, 3);
    assert.match(scenes.find((scene) => scene.id === 'catatan').text, /di dalam Kabupaten Kepulauan Uji Satu\. Itu tidak berarti/);
  });

  test('temuan untuk dibaca di layar memakai nama seperti di basis data; bentuk yang dibacakan menulisnya lengkap', () => {
    assert.match(teks(temuan({ summary: pulau() }), 'kelas'), /luas Kabupaten Kep\. Uji Satu \(400,0 km²\)/);
    const lisan = temuan({ summary: pulau() }, { spoken: true });
    assert.match(teks(lisan, 'kelas'), /luas Kabupaten Kepulauan Uji Satu \(400 kilometer persegi\)/);
    assert.match(teks(lisan, 'catatan'), /di dalam Kabupaten Kepulauan Uji Satu;/);
    for (const t of lisan) assert.doesNotMatch(t.text, /Kep\./, t.text);
  });
});

describe('pembulatan tidak mengubah arti angkanya', () => {
  // 1.000 km²: kelas tinggi dan rendah masing-masing 0,1 km², sisanya tanpa kelas.
  const hampirKosong = () =>
    ringkasan({
      bahaya: {
        kelas: [{ id: 'rendah', luas_km2: 0.1, persen_wilayah: 0.01 }, { id: 'sedang', luas_km2: 0, persen_wilayah: 0 }, { id: 'tinggi', luas_km2: 0.1, persen_wilayah: 0.01 }],
        berkelas_km2: 0.2,
        berkelas_persen: 0.02,
        tanpa_kelas_km2: 999.8,
        tanpa_kelas_persen: 99.98,
        petak_tinggi: { terluas_km2: 0.1, persen_kelas: 100, jumlah_bagian: 1, bbox: [0, 0, 1, 1] },
      },
    });

  test('bagian yang ada tidak ditulis nol, dan bagian yang belum seluruhnya tidak ditulis 100', () => {
    assert.deepEqual([pct(0), pct(0.04), pct(0.05), pct(50), pct(99.94), pct(99.95), pct(99.999), pct(100), pct(null)], ['0,0', '< 0,1', '0,1', '50,0', '99,9', '> 99,9', '> 99,9', '100,0', '–']);
    // Server membulatkan persen ke tiga desimal, jadi keadaannya bisa disebut pemanggil.
    assert.deepEqual([pct(0, { some: true }), pct(100, { partial: true }), pct(100, { partial: false }), pct(0, { some: false })], ['< 0,1', '> 99,9', '100,0', '0,0']);
    assert.deepEqual([shareKind(0), shareKind(0.01), shareKind(50), shareKind(99.97), shareKind(100)], ['biasa', 'kecil', 'biasa', 'hampir', 'biasa']);
    assert.deepEqual([km2(0), km2(0.0002), km2(0.005), km2(0.52), km2(12.34), km2(null)], ['0,0', '< 0,01', '0,01', '0,52', '12,3', '–']);
  });

  test('baris kelas: bagian tanpa kelas 99,98% tidak tampil 100,0% selagi kelas lain masih ada', () => {
    const { bahaya } = hampirKosong();
    assert.deepEqual(Object.fromEntries(classRows(bahaya).map((row) => [row.id, rowPct(row)])), { tinggi: '< 0,1', sedang: '0,0', rendah: '< 0,1', tanpa_kelas: '> 99,9' });
    assert.equal(headline(hampirKosong()).value, '< 0,1%');
    assert.match(summaryText(hampirKosong(), null), /- Tanpa kelas: 999,8 km² \(> 99,9%\)/);
    // Persen yang dibulatkan server menjadi persis 0 atau 100 dibaca dari luasnya.
    const dibulatkan = { ...bahaya, kelas: [{ id: 'rendah', luas_km2: 0.0002, persen_wilayah: 0 }, ...bahaya.kelas.slice(1)], tanpa_kelas_km2: 999.8998, tanpa_kelas_persen: 100 };
    const baris = Object.fromEntries(classRows(dibulatkan).map((row) => [row.id, `${km2(row.km2)} km² ${rowPct(row)}%`]));
    assert.deepEqual([baris.rendah, baris.tanpa_kelas], ['< 0,01 km² < 0,1%', '999,9 km² > 99,9%']);
    // Wilayah yang seluruhnya satu kelas tetap 100,0%.
    const penuh = { ...bahaya, kelas: [{ id: 'rendah', luas_km2: 0, persen_wilayah: 0 }, { id: 'sedang', luas_km2: 0, persen_wilayah: 0 }, { id: 'tinggi', luas_km2: 1000, persen_wilayah: 100 }], tanpa_kelas_km2: 0, tanpa_kelas_persen: 0 };
    assert.equal(rowPct(classRows(penuh).find((row) => row.id === 'tinggi')), '100,0');
    assert.equal(headline(ringkasan({ bahaya: penuh })).value, '100,0%');
  });

  test('temuan: "hampir seluruh" tidak diikuti 100%, bagian kecil tidak ditulis 0, dan kalimat diawali huruf besar', () => {
    for (const pilihan of [{}, { spoken: true }]) {
      const daftar = temuan({ summary: hampirKosong() }, pilihan);
      for (const t of daftar) {
        assert.match(t.text, /^[A-Z0-9]/, t.text);
        assert.doesNotMatch(t.text, /(^|[^\d.,])100(,0)?(%| persen)/, t.text);
      }
    }
    const layar = temuan({ summary: hampirKosong() });
    assert.equal(teks(layar, 'kelas'), 'Kurang dari 0,1% luas Kabupaten Uji Satu (0,10 km²) berada di kelas bahaya tanah longsor tinggi.');
    assert.equal(teks(layar, 'tanpa-kelas'), 'Hampir seluruh wilayah (lebih dari 99,9%) tidak berkelas pada data ini; itu berarti indeks nol atau tanpa nilai, bukan aman.');
    assert.equal(teks(temuan({ summary: hampirKosong() }, { spoken: true }), 'tanpa-kelas'), 'Hampir seluruh wilayah (lebih dari 99,9 persen) tidak berkelas pada data ini; itu berarti indeks nol atau tanpa nilai, bukan aman.');
    // Tanpa kelas tinggi: bagian berkelas yang kecil juga tidak ditulis 0,0%.
    const tanpaTinggi = ringkasan({ bahaya: { kelas: [{ id: 'rendah', luas_km2: 0.3, persen_wilayah: 0.03 }, { id: 'sedang', luas_km2: 0, persen_wilayah: 0 }, { id: 'tinggi', luas_km2: 0, persen_wilayah: 0 }], berkelas_km2: 0.3, berkelas_persen: 0.03, tanpa_kelas_km2: 999.7, tanpa_kelas_persen: 99.97, petak_tinggi: null } });
    assert.equal(teks(temuan({ summary: tanpaTinggi }), 'kelas'), 'Tidak ada bagian Kabupaten Uji Satu yang masuk kelas bahaya tanah longsor tinggi; kurang dari 0,1% wilayahnya berkelas rendah atau sedang.');
  });

  test('cerita: angka yang sama dibacakan dengan penjaga yang sama, dan tiap ketukan diawali huruf besar', () => {
    const adegan = buildScenes({ summary: hampirKosong(), records: [] });
    const ketukan = (id) => adegan.find((scene) => scene.id === id).beats.map((beat) => beat.text);
    for (const scene of adegan) for (const beat of scene.beats) assert.match(beat.text, /^[A-Z0-9]/, beat.text);
    assert.equal(ketukan('pembuka')[1], 'Kurang dari 0,1 persen luas Kabupaten Uji Satu, atau 0,1 kilometer persegi, masuk kelas bahaya tanah longsor tinggi menurut peta InaRISK BNPB yang diolah SIGAP.');
    assert.equal(ketukan('pembuka')[2], 'Itu kurang dari 1 dari setiap 100 kilometer persegi wilayahnya.');
    assert.deepEqual(ketukan('sebaran').slice(0, 2), [
      'Kelas rendah mencakup 0,1 kilometer persegi atau kurang dari 0,1 persen. Kelas sedang tidak ada di wilayah ini pada data ini.',
      'Lebih dari 99,9 persen wilayah tidak berkelas pada data ini: indeksnya nol atau tanpa nilai, dan itu tidak berarti aman.',
    ]);
    assert.doesNotMatch(adegan.map((scene) => scene.text).join(' '), /(^|[^\d.,])(100|0) persen|(^|[^\d.,])0 kilometer persegi/);
  });

  test('frekuensi alami: "seluruh" hanya untuk yang memang seluruhnya', () => {
    assert.deepEqual([naturalShare(0), naturalShare(0.5), naturalShare(4.7), naturalShare(38.8), naturalShare(96)], [null, 'kurang dari 1 dari setiap 100', 'sekitar 1 dari setiap 20', 'sekitar 4 dari setiap 10', 'hampir seluruh']);
    assert.deepEqual([naturalShare(99.97), naturalShare(100), naturalShare(100, { partial: true })], ['hampir seluruh', 'seluruh', 'hampir seluruh']);
  });
});

describe('rekaman suara Cerita Peta', () => {
  test('semua rekaman ada, punya durasi, dan kalimat yang sama hanya terdaftar sekali', () => {
    const texts = new Set();
    for (const [id, clip] of Object.entries(recordings)) {
      assert.ok(statSync(new URL(`../../web/src/audio/narasi/${id}.mp3`, import.meta.url)).size > 0);
      assert.ok(clip.duration > 0);
      assert.ok(!texts.has(clip.text));
      texts.add(clip.text);
    }
  });

  test('Kota Padang memakai rekaman SIGAP asli beserta durasinya, wilayah lain tetap memakai Akrab', () => {
    const padang = narratorFor('13.71');
    assert.equal(padang.name, 'SIGAP');
    for (const [id, clip] of padang.clips) {
      assert.equal(clip.text, recordings[id].text);
      assert.ok(statSync(new URL(clip.url)).size > 0);
    }
    const beats = ['cerita-01', 'cerita-02'].map((key) => ({ text: recordings[key].text, duration: 5000 }));
    const scene = { id: 'pembuka', beats };
    assert.deepEqual(recordedScenes([scene], padang)[0].beats.map((beat) => beat.duration), [6408, 12420]);
    const changed = { id: 'indikasi', beats: [{}, { text: 'Untuk periode lain.' }] };
    const guide = recordingFor(changed, 1, padang);
    assert.ok(guide && !guide.exact);
    assert.match(guide.url, /narasi-padang\/panduan-perkiraan/);
    for (const code of ['13.01', '13.72', '32.04', '32.73', undefined]) {
      const other = narratorFor(code);
      assert.equal(other.name, 'Akrab');
      assert.match(recordingFor(changed, 1, other).url, /narasi\/panduan-perkiraan/);
      assert.equal(recordingFor(scene, 0, other).duration, recordings['cerita-01'].duration);
    }
  });

  test('penggantian tanggal, wilayah, tingkat, atau satu angka membatalkan kecocokan', () => {
    const original = recordings['cerita-19'].text;
    const select = (text) => recordingFor({ id: 'indikasi', beats: [{}, { text }] }, 1);
    assert.equal(select(original).exact, true);
    for (const change of [['14', '15'], ['Padang', 'Bogor'], ['Waspada', 'Normal']]) {
      const clip = select(original.replace(...change));
      assert.equal(clip.exact, false);
      assert.doesNotMatch(clip.text, /Padang|Waspada|Desember/);
    }
    const text = recordings['cerita-02'].text.replace('38,8', '38,7');
    assert.equal(recordingFor({ id: 'pembuka', beats: [{}, { text }] }, 1).exact, false);
  });

  test('pembuka daerah memerlukan kode, nama dan provinsi yang cocok', () => {
    const opening = (wilayah) => buildScenes({ summary: ringkasan({ wilayah }) })[0];
    const region = { kode: '13.75', nama: 'Kota Bukittinggi', provinsi: { nama: 'Sumatera Barat' } };
    assert.match(recordingFor(opening(region), 0).text, /Kota Bukittinggi/);
    for (const change of [{ kode: '13.72' }, { nama: 'Kota Solok' }, { provinsi: { nama: 'Provinsi Uji' } }, { provinsi: null }]) {
      assert.equal(recordingFor(opening({ ...region, ...change }), 0).text, recordings['panduan-awal'].text);
    }
    for (const [key, clip] of Object.entries(recordings)) {
      if (!key.startsWith('panduan-awal-')) continue;
      const kode = key.slice('panduan-awal-'.length).replace('-', '.');
      const scene = opening({ kode, nama: clip.nama, provinsi: { nama: clip.provinsi } });
      assert.equal(recordingFor(scene, 0).text, clip.text);
      assert.ok(clip.text.includes(clip.nama) && clip.text.includes(clip.provinsi));
    }
  });

  test('panduan kelas tinggi mengikuti bahaya, data kosong tetap netral', () => {
    for (const id of ['banjir', 'longsor']) {
      const opening = (bahaya = {}) => buildScenes({ summary: ringkasan({ bahaya: { id, ...bahaya } }) })[0];
      assert.equal(recordingFor(opening(), 1).text, recordings['panduan-' + id].text);
      for (const absent of [{ kelas: kelas(60, 30, 0) }, { status: 'tanpa_kelas', kelas: kelas(0, 0, 0) }, { status: 'belum_ada', kelas: null }]) {
        assert.equal(recordingFor(opening(absent), 1).text, recordings['panduan-kelas'].text);
      }
    }
  });

  test('seluruh variasi proporsi memiliki rekaman persis sesuai kalimat di layar', () => {
    const shares = new Set();
    for (let i = 1; i <= 10000; i++) shares.add(naturalShare(i / 100));
    for (const share of shares) {
      const unit = share.endsWith('seluruh') ? '' : ' kilometer persegi';
      const text = `Itu ${share}${unit} wilayahnya.`;
      const clip = recordingFor({ id: 'pembuka', beats: [{}, {}, { text }] }, 2);
      assert.equal(clip.exact, true, text);
      assert.equal(clip.text, text);
    }
  });

  test('panduan rentang dan ukuran piksel mengikuti isi adegan medan, termasuk dalam tampilan 2D', () => {
    for (const id of ['banjir', 'longsor']) {
      for (const terrain of [true, false]) {
        const summary = ringkasan({ bahaya: { id } });
        // Gunakan ukuran selain 153 m agar tidak cocok dengan rekaman utuh Padang.
        const scene = satu(buildScenes({ summary, terrain, medan: medan(MEDAN_SEARAH, { bahaya: id, piksel_m: 187 }) }), 'medan');
        const range = scene.beats.findIndex((b) => b.text.startsWith('Separuh sel'));
        const pixels = scene.beats.findIndex((b) => b.text.includes('berpiksel'));
        assert.ok(range >= 0 && pixels > range);
        assert.equal(recordingFor(scene, range).text, recordings[id === 'banjir' ? 'panduan-ketinggian' : 'panduan-lereng'].text);
        assert.equal(recordingFor(scene, pixels).text, recordings['panduan-piksel'].text);
      }
    }
  });

  test('jeda panduan dibatasi tanpa memotong klip atau mempersingkat teks yang tidak bersuara', () => {
    const longText = { duration: 12524 };
    const guide = { exact: false, duration: 5131 };
    assert.equal(recordedDuration(longText, guide), 5631);
    assert.equal(recordedDuration({ duration: 5300 }, guide), 5300);
    assert.equal(recordedDuration({ duration: 3000 }, guide), 5131);
    assert.equal(recordedDuration(longText, null), 12524);
    assert.equal(recordedDuration(longText, { ...guide, exact: true }), 5131);
  });

  test('takarir rekaman mengikuti durasi klip dan jeda panduan', () => {
    const clip = recordings['cerita-01'];
    const scene = { id: 'pembuka', beats: [{ text: clip.text, duration: 5000 }, { text: 'Keterangan baru.', duration: 11000 }] };
    const [timed] = recordedScenes([scene]);
    assert.equal(timed.beats[0].duration, clip.duration);
    const guide = recordingFor(scene, 1);
    assert.equal(timed.beats[1].duration, guide.duration + 500);
    assert.equal(scene.beats[1].duration, 11000);
    assert.equal(scene.beats[0].duration, 5000);
  });
});

describe('takarir SRT dari narasi', () => {
  test('pertahankan angka dan urutan kata, paling banyak dua baris per takarir', () => {
    const scenes = buildScenes({ summary: ringkasan(), records: [] });
    const cues = storySubtitles(scenes).trim().split('\r\n\r\n');
    let previous = '00:00:00,000';
    const captions = cues.map((cue, index) => {
      const [number, time, ...lines] = cue.split('\r\n');
      assert.equal(Number(number), index + 1);
      const [start, end] = time.split(' --> ');
      assert.equal(start, previous);
      assert.ok(end > start);
      previous = end;
      assert.ok(lines.length >= 1 && lines.length <= 2);
      assert.ok(lines.every((line) => line.length <= 42));
      return lines.join(' ');
    });
    assert.equal(captions.join(' '), scenes.map((s) => s.text).join(' '));
  });

  test('tempo mengikuti waktu baca sejak awal cerita, juga saat melewati batas menit', () => {
    const scenes = [{ beats: [{ text: 'Pertama.', duration: 47_600 }] }, { beats: [{ text: 'Kedua.', duration: 2_400 }] }];
    assert.match(storySubtitles(scenes, 0.8), /00:00:59,500 --> 00:01:02,500/);
    assert.match(storySubtitles(scenes, 1.2), /00:00:39,667 --> 00:00:41,667/);
  });

  test('angka dan satuan masuk baris yang sama', () => {
    const text = 'Nilai tengah lereng dan ketinggian sel kelas tinggi adalah 17,7 derajat dan 566 meter. Luas wilayah ini 44.994,8 kilometer persegi.';
    const srt = storySubtitles([{ beats: [{ text, duration: 8_000 }] }]);
    for (const phrase of ['17,7 derajat', '566 meter', '44.994,8 kilometer persegi']) assert.ok(srt.includes(phrase));
  });
});

describe('cerita peta: adegan mengikuti data yang ada', () => {
  const adegan = (masukan, id) => buildScenes({ records: [], ...masukan }).find((scene) => scene.id === id);

  test('kelas yang luasnya nol disebut tidak ada, bukan "0 kilometer persegi"', () => {
    const hanyaTinggi = ringkasan({ bahaya: { kelas: kelas(0, 0, 40), berkelas_km2: 400, berkelas_persen: 40, tanpa_kelas_km2: 600, tanpa_kelas_persen: 60 } });
    assert.equal(adegan({ summary: hanyaTinggi }, 'sebaran').beats[0].text, 'Kelas sedang dan kelas rendah tidak ada di wilayah ini pada data ini.');
    const tanpaRendah = ringkasan({ bahaya: { kelas: kelas(0, 30, 40) } });
    assert.equal(adegan({ summary: tanpaRendah }, 'sebaran').beats[0].text, 'Kelas sedang mencakup 300 kilometer persegi atau 30 persen. Kelas rendah tidak ada di wilayah ini pada data ini.');
    assert.equal(adegan({ summary: ringkasan() }, 'sebaran').beats[0].text, 'Kelas sedang mencakup 300 kilometer persegi atau 30 persen, dan kelas rendah 200 kilometer persegi atau 20 persen.');
  });

  test('pertanyaan "di bagian mana kelas tinggi" hanya diajukan bila kelas tinggi ada dan adegan jawabannya menyusul', () => {
    const tanya = /Di bagian mana kelas tinggi paling banyak terlihat\?/;
    const ada = buildScenes({ summary: ringkasan(), records: [] });
    assert.match(ada.find((scene) => scene.id === 'sebaran').text, tanya);
    assert.equal(ada[ada.findIndex((scene) => scene.id === 'sebaran') + 1].id, 'petak');
    const tanpa = buildScenes({ summary: ringkasan({ bahaya: { kelas: kelas(40, 50, 0), petak_tinggi: null } }), records: [] });
    assert.doesNotMatch(tanpa.find((scene) => scene.id === 'sebaran').text, tanya);
    assert.equal(tanpa.find((scene) => scene.id === 'petak'), undefined);
    assert.doesNotMatch(tanpa.map((scene) => scene.text).join(' '), /kelas tinggi paling banyak/);
  });

  test('rentang catatan ditulis setepat tahun, karena sebagian laporan hanya mencatat tahun atau bulan', () => {
    assert.deepEqual(
      [recordYears({ rentang: { awal: '2019-01-01', akhir: '2019-01-10' } }), recordYears({ rentang: { awal: '2016-03-20', akhir: '2024-02-01' } }), recordYears({ rentang: null }), recordYears({ rentang: { awal: undefined, akhir: undefined } })],
      ['pada 2019', '2016 sampai 2024', null, null],
    );
    const satu = ringkasan({ riwayat: { status: 'ada', jumlah: 1, rentang: { awal: '2021-01-01', akhir: '2021-01-01' }, per_kelas: { rendah: 1, sedang: 0, tinggi: 0, tanpa_nilai: 0 }, banding_luas: banding(0, [0, 79.3], 40) } });
    assert.match(adegan({ summary: satu }, 'catatan').text, /memuat 1 catatan gerakan tanah di dalam Kabupaten Uji Satu, pada 2021: 1 di kelas rendah\./);
    assert.match(adegan({ summary: ringkasan() }, 'catatan').text, /memuat 50 catatan gerakan tanah di dalam Kabupaten Uji Satu, dari 2010 sampai 2024:/);
  });

  test('perbandingan dua wilayah: judul dan kalimatnya mengikuti urutan pada angka yang dibacakan', () => {
    const lain = (tinggiKm2, persen, luas = 2000) => ringkasan({ wilayah: { kode: '98.02', nama: 'Kota Uji Dua', luas_km2: luas }, bahaya: { kelas: [{ id: 'rendah', luas_km2: 100, persen_wilayah: 5 }, { id: 'sedang', luas_km2: 200, persen_wilayah: 10 }, { id: 'tinggi', luas_km2: tinggiKm2, persen_wilayah: persen }] } });
    const banding2 = (compare) => adegan({ summary: ringkasan(), compare }, 'banding');
    // Lebih luas di satu wilayah, bagiannya lebih besar di wilayah lain.
    const silang = banding2(lain(500, 25));
    assert.equal(silang.title, 'Dua ukuran, dua urutan');
    assert.match(silang.text, /Kelas tinggi lebih luas di Kota Uji Dua, tetapi bagiannya terhadap seluruh wilayah lebih besar di Kabupaten Uji Satu\. Ukuran wilayah ikut menentukan perbandingan ini\.$/);
    // Satu wilayah lebih besar di kedua ukuran: judulnya tidak menyebut dua urutan.
    const searah = banding2(lain(100, 5));
    assert.equal(searah.title, 'Dua wilayah, dua ukuran');
    assert.match(searah.text, /Kabupaten Uji Satu lebih besar di kedua ukuran\.$/);
    // Angka yang dibacakan sama (400 dan 40) tidak disebut "lebih besar".
    assert.match(banding2(lain(400.04, 40.04, 999)).text, /Kedua wilayah sama pada kedua ukuran\.$/);
    assert.match(banding2(lain(400.04, 20)).text, /Kedua wilayah sama pada salah satu ukuran\.$/);
    assert.deepEqual(compareHigh({ luas_km2: 12.34, persen_wilayah: 5.04 }, { luas_km2: 12.31, persen_wilayah: 5.01 }), { wider: null, larger: null });
    assert.deepEqual(compareHigh({ luas_km2: 12.34, persen_wilayah: 5.04 }, { luas_km2: 80, persen_wilayah: 2 }), { wider: 'b', larger: 'a' });
  });
});

describe('potret infografis: wilayah, bahaya, dan run tidak pernah tercampur', () => {
  const peta = (kode = '99.01', bahaya = 'longsor') => ({ kode, bahaya, kelas: { features: [] }, batas: {}, catatan: { features: [] } });
  const keadaan = (ubah = {}) => ({
    summary: ringkasan(),
    mapData: peta(),
    mapState: 'siap',
    overlap: GABUNGAN,
    overlapState: 'siap',
    terrain: medan(MEDAN_SEARAH),
    terrainState: 'siap',
    terrainReason: null,
    ...ubah,
  });

  test('bagian yang selesai dan milik ringkasan yang sama ikut di potret; ringkasannya objek yang sama', () => {
    const awal = keadaan();
    const potret = snapshotOf(awal);
    assert.equal(potret.summary, awal.summary);
    assert.deepEqual([potret.terrainState, potret.overlapState, potret.terrain === awal.terrain, potret.overlap === awal.overlap, potret.mapData === awal.mapData], ['siap', 'siap', true, true, true]);
    assert.equal(terrainPart(potret).state, 'ada');
  });

  test('medan untuk wilayah atau bahaya lain dibuang dan dicatat sebagai gagal karena tidak cocok', () => {
    for (const salah of [medan(MEDAN_SEARAH, { kode: '98.02' }), medan(MEDAN_SEARAH, { bahaya: 'banjir' })]) {
      const potret = snapshotOf(keadaan({ terrain: salah }));
      assert.deepEqual([potret.terrain, potret.terrainState, potret.terrainReason], [null, 'gagal', 'tidak_cocok']);
      const bagian = terrainPart(potret);
      assert.equal(bagian.state, 'gagal');
      assert.match(bagian.text, /bukan untuk wilayah dan bahaya yang sedang dibuka/);
    }
  });

  test('peta belum lengkap: tanpa angka gabungan dan tanpa simpulan bahwa kelas tinggi tidak ada', () => {
    const potret = snapshotOf(keadaan({ overlap: null, overlapState: 'belum_dimuat' }));
    assert.equal(potret.overlap, null);
    assert.equal(potret.overlapState, 'belum_dimuat');
    assert.ok(!temuan(potret).some((t) => t.id === 'gabungan'));
  });

  test('luas gabungan dan data peta wilayah lain tidak ikut', () => {
    const potret = snapshotOf(keadaan({ overlap: { ...GABUNGAN, kode: '98.02' }, mapData: peta('98.02') }));
    assert.deepEqual([potret.overlap, potret.overlapState, potret.mapData], [null, 'gagal', null]);
    assert.equal(snapshotOf(keadaan({ mapData: peta('99.01', 'banjir') })).mapData, null);
  });

  test('bagian yang masih dihitung atau gagal tetap membawa keadaannya', () => {
    const memuat = snapshotOf(keadaan({ terrain: null, terrainState: 'memuat', overlap: null, overlapState: 'memuat' }));
    assert.deepEqual([memuat.terrainState, memuat.overlapState, terrainPart(memuat).state], ['memuat', 'memuat', 'memuat']);
    const gagal = snapshotOf(keadaan({ terrain: null, terrainState: 'gagal', terrainReason: 'elevasi_tidak_tersedia', overlap: null, overlapState: 'gagal' }));
    assert.deepEqual([gagal.terrainState, gagal.terrainReason, gagal.overlapState], ['gagal', 'elevasi_tidak_tersedia', 'gagal']);
    assert.match(terrainPart(gagal).text, /Server belum berhasil mengambil data elevasi/);
  });

  test('medan yang selesai dihitung tetapi tidak punya angka dibedakan dari yang gagal dan yang masih dimuat', () => {
    const kecil = terrainPart(snapshotOf(keadaan({ terrain: { ...medan(MEDAN_SEARAH), status: 'tanpa_sel', kelas: [], seluruh: null } })));
    assert.deepEqual([kecil.state, /lebih kecil dari satu sel raster kelas/.test(kecil.text)], ['tidak_ada', true]);
    const belum = terrainPart(snapshotOf(keadaan({ terrain: { ...medan(MEDAN_SEARAH), status: 'belum_dimuat', kelas: [], seluruh: null } })));
    assert.deepEqual([belum.state, /Raster kelas bahaya ini belum dimuat/.test(belum.text)], ['tidak_ada', true]);
    const sedikit = terrainPart(snapshotOf(keadaan({ terrain: medan({ tanpa_kelas: [29, null, null] }, { seluruh: { sel: 29, lereng_derajat: null, elevasi_m: null } }) })));
    assert.deepEqual([sedikit.state, /hanya punya 29 sel raster kelas, terlalu sedikit untuk diringkas \(paling sedikit 30 sel\)/.test(sedikit.text)], ['tidak_ada', true]);
  });

  test('daftar sumber mengikuti isi: sumber elevasi hanya bila bagian medan memuat angka', () => {
    const id = (terrain) => usedSources(ringkasan(), terrain).map((s) => s.id);
    assert.deepEqual(id(null), ['inarisk', 'batas', 'pvmbg', 'open-meteo', 'osm']);
    assert.deepEqual(id(medan(MEDAN_SEARAH)), ['inarisk', 'batas', 'pvmbg', 'open-meteo', 'osm', 'terrain-tiles']);
    assert.deepEqual(id({ ...medan(MEDAN_SEARAH), status: 'tanpa_sel', kelas: [], seluruh: null }), ['inarisk', 'batas', 'pvmbg', 'open-meteo', 'osm']);
    // Daftar dari ringkasan dipakai apa adanya: server yang menyaringnya menurut isi.
    const banjir = ringkasan({ sumber: SUMBER.filter((s) => s.id !== 'pvmbg') });
    assert.deepEqual(usedSources(banjir, null).map((s) => s.id), ['inarisk', 'batas', 'open-meteo', 'osm']);
  });
});

describe('cerita peta memakai kalimat temuan yang sama', () => {
  const adegan = (masukan, id) => buildScenes({ records: [], ...masukan }).find((scene) => scene.id === id);

  test('adegan medan membacakan nilai tengah tiap kelas dan letak rentang tengahnya, sambil menyorot kelasnya', () => {
    const summary = ringkasan();
    const terrain = medan(MEDAN_BERLAWANAN);
    const lisan = buildFindings({ summary, terrain }, { spoken: true });
    const medanAdegan = adegan({ summary, medan: terrain }, 'medan');
    const ketukan = medanAdegan.beats.map((beat) => beat.text);
    assert.equal(ketukan[0], 'Nilai tengah lereng dan ketinggian sel kelas tinggi adalah 18 derajat dan 600 meter.');
    assert.equal(ketukan[2], lisan.find((t) => t.id === 'medan-kelas').text);
    assert.equal(ketukan[3], lisan.find((t) => t.id === 'medan-rentang').text);
    assert.match(ketukan.at(-1), /berpiksel sekitar 153 meter/);
    // Kalimat yang menyebut semua kelas tidak menyorot satu kelas pun.
    assert.deepEqual(medanAdegan.beats.map((beat) => beat.highlight ?? null), ['tinggi', 'tanpa_kelas', null, 'tinggi', null]);
    // Seluruh adegan: tidak ada kalimat yang menyimpulkan dari selisih angkanya.
    assert.doesNotMatch(medanAdegan.text, /lebih curam|terletak lebih|bersama kelasnya|tidak searah|tidak membedakan/);
    // Tanpa angka medan dan tanpa medan 3D, adegannya tidak ada.
    assert.equal(adegan({ summary, medan: null }, 'medan'), undefined);
  });

  test('adegan catatan memuat perbandingan dengan luas kelas hanya bila catatannya cukup banyak', () => {
    const banyak = adegan({ summary: ringkasan() }, 'catatan').text;
    assert.match(banyak, /60 persen catatan \(selang 95 persen 46,2 sampai 72,4\) jatuh di kelas tinggi, yang luasnya 40 persen wilayah\. Catatan lebih rapat di kelas tinggi/);
    assert.match(banyak, /Arsip ini hanya memuat kejadian yang dilaporkan dan diperiksa/);
    const sedikit = adegan({ summary: ringkasan({ riwayat: { status: 'ada', jumlah: 9, rentang: { awal: '2019-01-01', akhir: '2024-01-01' }, per_kelas: { rendah: 1, sedang: 2, tinggi: 5, tanpa_nilai: 1 }, banding_luas: banding(55, [26, 81], 40) } }) }, 'catatan').text;
    assert.doesNotMatch(sedikit, /selang 95 persen/);
    assert.match(sedikit, /memuat 9 catatan gerakan tanah/);
  });
});
