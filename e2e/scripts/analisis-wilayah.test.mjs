// Uji unit bagian Analisis Wilayah yang tidak butuh browser: kalimat temuan yang
// disusun otomatis dari angka wilayah (web/src/lib/temuan-wilayah.js), potret untuk
// infografis (penjaga wilayah, bahaya, dan keadaan bagian yang dihitung terpisah), dan
// ketukan cerita yang memakai kalimat yang sama. Jalankan di e2e/: npm run test:skrip
//
// Semua angka di berkas ini buatan untuk pengujian, bukan data wilayah sungguhan.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { buildScenes } from '../../web/src/lib/cerita-wilayah.js';
import { usedSources } from '../../web/src/lib/medan-kelas.js';
import { buildFindings, EVIDENCE, groupFindings, recordsReading } from '../../web/src/lib/temuan-wilayah.js';
import { snapshotOf, terrainPart } from '../../web/src/ui/infografis-wilayah.js';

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

  test('bidang terluas: kata-katanya mengikuti bagiannya terhadap seluruh kelas tinggi', () => {
    const dengan = (persen) => teks(temuan({ summary: ringkasan({ bahaya: { petak_tinggi: { terluas_km2: persen * 4, persen_kelas: persen, jumlah_bagian: 9, bbox: [0, 0, 1, 1] } } }) }), 'petak');
    assert.equal(dengan(100), 'Kelas tinggi berupa satu bidang yang bersambung seluas 400,0 km².');
    assert.equal(dengan(62.5), 'Lebih dari separuh kelas tinggi (62,5%) berada di satu bidang yang bersambung seluas 250,0 km².');
    assert.equal(dengan(40), 'Bidang kelas tinggi terluas yang bersambung seluas 160,0 km², 40,0% dari seluruh kelas tinggi.');
    assert.equal(dengan(20), 'Kelas tinggi tidak terkumpul di satu tempat: bidang terluasnya yang bersambung (80,0 km²) hanya 20,0% dari seluruh kelas tinggi.');
  });

  test('luas gabungan: bertumpang, hampir tidak bertumpang, atau hanya satu bahaya yang punya kelas tinggi', () => {
    const dengan = (ubah) => teks(temuan({ summary: ringkasan(), overlap: { ...GABUNGAN, ...ubah } }), 'gabungan');
    assert.equal(dengan({}), 'Kelas tinggi banjir (120,0 km²) dan kelas tinggi longsor (400,0 km²) bertumpang tindih di 30,0 km²; gabungan uniknya 49,0% wilayah, bukan jumlah dua persentasenya.');
    // Irisan di bawah 1% dari kelas tinggi yang lebih sempit.
    assert.equal(dengan({ irisan: { luas_km2: 0.4, persen_wilayah: 0.04 }, gabungan: { luas_km2: 519.6, persen_wilayah: 52 } }), 'Kelas tinggi banjir (120,0 km²) dan kelas tinggi longsor (400,0 km²) hampir tidak bertumpang tindih (0,40 km²); gabungan uniknya 52,0% wilayah.');
    assert.equal(dengan({ banjir_tinggi: { luas_km2: 0, persen_wilayah: 0 }, irisan: { luas_km2: 0, persen_wilayah: 0 } }), 'Dari dua bahaya yang dipetakan, hanya longsor yang punya kelas tinggi di wilayah ini (400,0 km²); kelas tinggi banjir tidak ada pada data ini.');
    assert.equal(dengan({ banjir_tinggi: { luas_km2: 0, persen_wilayah: 0 }, longsor_tinggi: { luas_km2: 0, persen_wilayah: 0 } }), null);
  });
});

describe('temuan wilayah: medan', () => {
  test('longsor: urutan lereng yang berlawanan dengan urutan kelas disebut beserta kedua angkanya', () => {
    const daftar = temuan({ summary: ringkasan(), terrain: medan(MEDAN_BERLAWANAN) });
    assert.equal(teks(daftar, 'medan-fokus'), 'Nilai tengah lereng sel kelas tinggi 18,0°, dibanding 9,0° untuk seluruh sel wilayah.');
    assert.equal(teks(daftar, 'medan-urutan'), 'Kelas rendah lebih curam daripada kelas sedang: nilai tengah lerengnya 15,0°, dibanding 12,0°. Urutan kelas tidak searah dengan lereng pada data ini.');
    assert.equal(satu(daftar, 'medan-urutan').about, 'rendah');
  });

  test('longsor: lereng yang naik bersama kelasnya ditulis sebagai urutan, dengan tiga angkanya', () => {
    const daftar = temuan({ summary: ringkasan(), terrain: medan(MEDAN_SEARAH) });
    assert.equal(teks(daftar, 'medan-urutan'), 'Nilai tengah lereng naik bersama kelasnya: rendah 5,0°, sedang 12,0°, dan tinggi 18,0°.');
    // Nilai tengah yang sama bukan "naik" dan bukan "berlawanan": tidak ada kalimat urutan.
    const sama = medan({ ...MEDAN_SEARAH, sedang: [500, q(14, 18, 22), q(150, 320, 500)] });
    assert.equal(satu(temuan({ summary: ringkasan(), terrain: sama }), 'medan-urutan'), null);
  });

  test('rentang tengah kelas tertinggi: bertumpang dengan kelas terdekat, atau terpisah dari semuanya', () => {
    // Tinggi 14–22° dan sedang 9–13°: tidak bertumpang; rendah 2–8° juga tidak.
    assert.equal(
      teks(temuan({ summary: ringkasan(), terrain: medan(MEDAN_SEARAH) }), 'medan-tumpang'),
      'Separuh sel kelas tinggi berlereng 14,0–22,0°; rentang itu tidak bertumpang dengan rentang tengah kelas rendah (2,0–8,0°) dan sedang (9,0–13,0°).',
    );
    // Rendah 11–19° bertumpang paling lebar dengan tinggi 14–22°.
    assert.equal(
      teks(temuan({ summary: ringkasan(), terrain: medan(MEDAN_BERLAWANAN) }), 'medan-tumpang'),
      'Separuh sel kelas tinggi berlereng 14,0–22,0°, dan separuh sel kelas rendah 11,0–19,0°: kedua rentang itu bertumpang tindih, jadi pada data ini lereng saja tidak membedakan kedua kelas.',
    );
  });

  test('banjir dibaca dari ketinggian: kelas lebih rendah yang letaknya lebih rendah adalah urutan yang berlawanan', () => {
    const banjir = ringkasan({ bahaya: { id: 'banjir' }, riwayat: { status: 'tanpa_inventaris', alasan: 'uji', jumlah: null } });
    const lembah = medan({ tinggi: [900, q(0.2, 0.6, 1.1), q(3, 8, 20)], sedang: [400, q(1, 2, 4), q(15, 40, 80)], rendah: [300, q(3, 6, 9), q(60, 150, 300)] }, { bahaya: 'banjir' });
    const daftar = temuan({ summary: banjir, terrain: lembah });
    assert.equal(teks(daftar, 'medan-fokus'), 'Nilai tengah ketinggian sel kelas tinggi 8 m, dibanding 300 m untuk seluruh sel wilayah.');
    assert.equal(teks(daftar, 'medan-urutan'), 'Nilai tengah ketinggian turun bersama kelasnya: rendah 150 m, sedang 40 m, dan tinggi 8 m.');
    const terbalik = medan({ tinggi: [900, q(0.2, 0.6, 1.1), q(30, 90, 200)], sedang: [400, q(1, 2, 4), q(15, 40, 80)] }, { bahaya: 'banjir' });
    assert.match(teks(temuan({ summary: banjir, terrain: terbalik }), 'medan-urutan'), /^Kelas sedang terletak lebih rendah daripada kelas tinggi: nilai tengah ketinggiannya 40 m, dibanding 90 m\./);
  });

  test('tanpa angka medan tidak ada temuan medan: belum dihitung, wilayah terlalu kecil, atau sel tiap kelas terlalu sedikit', () => {
    const idMedan = (terrain) => temuan({ summary: ringkasan(), terrain }).filter((t) => t.evidence === 'medan').map((t) => t.id);
    assert.deepEqual(idMedan(null), []);
    assert.deepEqual(idMedan({ ...medan(MEDAN_SEARAH), status: 'tanpa_sel', kelas: [], seluruh: null }), []);
    assert.deepEqual(idMedan(medan({ tinggi: [12, null, null], tanpa_kelas: [400, q(0, 1, 2), q(1, 5, 9)] })), []);
    // Satu kelas yang terukur: angkanya ada, tetapi tidak ada urutan atau rentang untuk dibandingkan.
    assert.deepEqual(idMedan(medan({ tinggi: [800, q(14, 18, 22), q(300, 600, 900)], rendah: [10, null, null] })), ['medan-fokus']);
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
  });

  test('arsip kosong tidak berarti tidak pernah longsor; banjir tidak meminjam arsip longsor', () => {
    assert.match(teks(temuan({ summary: ringkasan({ riwayat: { status: 'kosong', jumlah: 0 } }) }), 'catatan'), /tidak memuat catatan gerakan tanah di dalam Kabupaten Uji Satu; itu tidak berarti tidak pernah terjadi longsor\.$/);
    assert.match(teks(temuan({ summary: ringkasan({ riwayat: { status: 'tanpa_inventaris', jumlah: null } }) }), 'catatan'), /belum punya inventaris kejadian banjir bertitik/);
  });

  test('bacaan catatan untuk tabel panel dan untuk cerita memakai angka yang sama dengan satuan yang berbeda', () => {
    const baris = banding(60, [46.2, 72.4], 40);
    assert.equal(recordsReading(baris, 50).share, '60,0% catatan (selang 95% 46,2–72,4%) jatuh di kelas tinggi, yang luasnya 40,0% wilayah');
    assert.equal(recordsReading(baris, 50, { spoken: true }).share, '60 persen catatan (selang 95 persen 46,2 sampai 72,4) jatuh di kelas tinggi, yang luasnya 40 persen wilayah');
    assert.equal(recordsReading(baris, 9).share, null);
    assert.equal(recordsReading(null, 50), null);
  });

  test('fasilitas: hitungan bila ada, dan keterbatasan peta bila tidak ada yang terpetakan', () => {
    assert.equal(teks(temuan({ summary: ringkasan() }), 'fasilitas'), '7 dari 50 fasilitas yang terpetakan di OpenStreetMap berada di sel kelas tanah longsor tinggi.');
    assert.match(teks(temuan({ summary: ringkasan({ fasilitas: { status: 'kosong', jumlah: 0, di_kelas_tinggi: 0, per_kategori: [] } }) }), 'fasilitas'), /keterbatasan peta, bukan bukti fasilitasnya tidak ada\.$/);
  });

  test('indikasi: level dan hujan hari puncak, Normal, atau alasan tidak tersedia; jejak hanya bila cukup hari', () => {
    assert.equal(teks(temuan({ summary: ringkasan() }), 'indikasi'), 'Indikasi SIGAP tanah longsor 14–16 Des: Waspada. Puncaknya 15 Des, dengan prakiraan hujan 31,4 mm di titik penentu.');
    const normal = ringkasan();
    normal.indikasi = { ...normal.indikasi, level: 0, label: 'Normal' };
    assert.equal(teks(temuan({ summary: normal }), 'indikasi'), 'Indikasi SIGAP tanah longsor 14–16 Des: Normal; prakiraan hujan di titik pantau tidak mencapai ambang pemicu.');
    const lewat = ringkasan({ indikasi: { status: 'kedaluwarsa', alasan: 'Prakiraan run terakhir sudah lewat.' } });
    assert.equal(teks(temuan({ summary: lewat }), 'indikasi'), 'Indikasi tiga hari tidak tersedia saat ini: Prakiraan run terakhir sudah lewat.');
    // Jejak harian: enam hari belum disebut, tujuh hari disebut.
    const hari = (n) => Array.from({ length: n }, (_, i) => ({ tanggal: `2026-12-${String(i + 1).padStart(2, '0')}`, level: i % 3 === 0 ? 1 : 0, hujan_mm: 5, rules_version: 'v1.1' }));
    const jejak = (n) => teks(temuan({ summary: ringkasan({ jejak_indikasi: { sampai: '2026-12-14', jumlah_hari: 30, hari: hari(n) } }) }), 'jejak');
    assert.equal(jejak(6), null);
    assert.equal(jejak(7), 'Dari 7 hari yang levelnya tersimpan dalam 30 hari terakhir, 3 hari berlevel Waspada ke atas.');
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
    assert.equal(teks(lisan, 'medan-urutan'), 'Kelas rendah lebih curam daripada kelas sedang: nilai tengah lerengnya 15 derajat, dibanding 12 derajat. Urutan kelas tidak searah dengan lereng pada data ini.');
    assert.match(teks(lisan, 'medan-tumpang'), /berlereng 14 sampai 22 derajat, dan separuh sel kelas rendah 11 sampai 19 derajat/);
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

  test('adegan medan membacakan urutan kelas dan rentang yang bertumpang, sambil menyorot kelasnya', () => {
    const summary = ringkasan();
    const terrain = medan(MEDAN_BERLAWANAN);
    const lisan = buildFindings({ summary, terrain }, { spoken: true });
    const medanAdegan = adegan({ summary, medan: terrain }, 'medan');
    const ketukan = medanAdegan.beats.map((beat) => beat.text);
    assert.equal(ketukan[0], 'Nilai tengah lereng dan ketinggian sel kelas tinggi adalah 18 derajat dan 600 meter.');
    assert.equal(ketukan[2], lisan.find((t) => t.id === 'medan-urutan').text);
    assert.equal(ketukan[3], lisan.find((t) => t.id === 'medan-tumpang').text);
    assert.match(ketukan.at(-1), /berpiksel sekitar 153 meter/);
    assert.deepEqual(medanAdegan.beats.map((beat) => beat.highlight ?? null), ['tinggi', 'tanpa_kelas', 'rendah', 'tinggi', null]);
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
