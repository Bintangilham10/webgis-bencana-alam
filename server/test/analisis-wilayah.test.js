import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { landslideTrigger, RULES_VERSION } from '../src/lib/warning-rules.js';
import { BAHAYA, galatTerlaluBerat, POLA_KODE, selangWilson, susunPeta, susunRingkasan, ukuranGeometri, uraiAlasan } from '../src/risk/analisis-wilayah.js';
import { pool } from '../src/db.js';
import { simpanTerbatas } from '../src/routes/analisis-wilayah.js';

// Bagian analisis wilayah yang tidak membutuhkan basis data. Hitungan luas kelas dan
// kueri spasialnya diuji di api.test.js (blok "analisis wilayah").

describe('analisis wilayah: fungsi murni', () => {
  test('pola kode hanya menerima kab/kota (dua angka, titik, dua angka)', () => {
    for (const kode of ['13.71', '32.17', '00.00']) assert.ok(POLA_KODE.test(kode), kode);
    for (const kode of ['13', '1371', '13.7', '13.711', 'ab.cd', '13.71 ', "13.71'; DROP TABLE wilayah", '']) assert.ok(!POLA_KODE.test(kode), kode);
  });

  test('hanya tanah longsor yang punya inventaris kejadian', () => {
    assert.deepEqual(Object.keys(BAHAYA).sort(), ['banjir', 'longsor']);
    assert.equal(BAHAYA.longsor.inventaris, true);
    assert.equal(BAHAYA.banjir.inventaris, false);
  });

  test('selang Wilson 95%: nilai rujukan dan batasnya', () => {
    assert.equal(selangWilson(0, 0), null);
    // 13 dari 50 (26%): 0,159–0,396 (rumus Wilson tanpa koreksi kontinuitas).
    const [lo, hi] = selangWilson(13, 50);
    assert.ok(Math.abs(lo - 0.1587) < 5e-4, String(lo));
    assert.ok(Math.abs(hi - 0.3955) < 5e-4, String(hi));
    // Proporsi 0 dan 1 tetap punya selang yang lebarnya wajar dan tidak keluar dari 0–1.
    const [zeroLo, zeroHi] = selangWilson(0, 3);
    assert.equal(zeroLo, 0);
    assert.ok(zeroHi > 0.5 && zeroHi < 0.6, String(zeroHi));
    const [oneLo, oneHi] = selangWilson(3, 3);
    assert.equal(oneHi, 1);
    assert.ok(Math.abs(oneLo - (1 - zeroHi)) < 1e-12);
    // Makin banyak catatan, makin sempit selangnya.
    const narrow = selangWilson(260, 1000);
    assert.ok(narrow[1] - narrow[0] < hi - lo);
  });

  test('alasan tersimpan diurai menjadi angka dan skornya dihitung dengan fungsi aturan yang sama', () => {
    const u = uraiAlasan('hujan 25,9 mm pada hari itu dan 29,2 mm dalam dua hari sebelumnya (pemicu hujan tingkat 1 dari 3); zona bahaya tinggi (InaRISK)');
    assert.deepEqual(
      { ...u, skor: undefined },
      { hujan_hari_mm: 25.9, hujan_dua_hari_mm: 29.2, skor: undefined, tingkat_pemicu: 1, kelas_zona: 'tinggi', cocok: true },
    );
    assert.equal(u.skor, Math.round(landslideTrigger(25.9, 29.2).score * 1000) / 1000);

    // Awalan "pemicu tertinggi:" pada ringkasan beberapa hari dan angka tanpa desimal.
    const multi = uraiAlasan('pemicu tertinggi: hujan 40 mm pada hari itu dan 50 mm dalam dua hari sebelumnya (pemicu hujan tingkat 2 dari 3); zona bahaya sedang (InaRISK)');
    assert.deepEqual([multi.hujan_hari_mm, multi.hujan_dua_hari_mm, multi.tingkat_pemicu, multi.kelas_zona, multi.cocok], [40, 50, 2, 'sedang', true]);

    // Di bawah ambang dan di luar zona bahaya.
    const below = uraiAlasan('hujan 9,2 mm pada hari itu dan 43,8 mm dalam dua hari sebelumnya (di bawah ambang pemicu); lokasi di luar zona bahaya InaRISK');
    assert.deepEqual([below.tingkat_pemicu, below.kelas_zona, below.cocok], [0, null, true]);
  });

  test('skor yang dihitung ulang tidak dipaksakan cocok dengan tingkat tersimpan', () => {
    // Tingkat tersimpan 3, padahal hujan sekecil ini di bawah ambang: ditandai tidak cocok,
    // supaya web tidak menampilkan hitungan yang bertentangan dengan level tersimpan.
    const u = uraiAlasan('hujan 1 mm pada hari itu dan 1 mm dalam dua hari sebelumnya (pemicu hujan tingkat 3 dari 3); zona bahaya tinggi (InaRISK)');
    assert.equal(u.tingkat_pemicu, 3);
    assert.equal(u.cocok, false);
  });

  test('alasan berbentuk lain (aturan lama, hujan lebat, kosong) tidak diurai', () => {
    assert.equal(uraiAlasan('hujan tertinggi 72 mm/hari (hujan lebat)'), null);
    assert.equal(uraiAlasan('akumulasi 3 hari 120 mm; zona bahaya tinggi (InaRISK)'), null);
    assert.equal(uraiAlasan(''), null);
    assert.equal(uraiAlasan(null), null);
  });

  const dasar = () => ({
    kode: '99.01',
    idBahaya: 'longsor',
    wilayah: { kode: '99.01', nama: 'Kabupaten Contoh', tingkat: 'kabupaten', provinsi: { kode: '99', nama: 'Provinsi Contoh' }, luas_km2: 100, bagian: 2, bbox: [110, -7.1, 110.1, -7], titik: { lat: -7.05, lon: 110.05 }, sumber_batas: 'uji' },
    // Geometri disimpan sebagai teks GeoJSON, seperti yang dikembalikan PostGIS.
    batas: '{"type":"MultiPolygon","coordinates":[]}',
    induk: { kode: '99', nama: 'Provinsi Contoh', bbox: [109, -8, 111, -6], geometry: '{"type":"MultiPolygon","coordinates":[]}' },
    bahaya: {
      id: 'longsor', nama: 'Tanah longsor', sumber: 'InaRISK BNPB', resolusi_derajat: 0.005, resolusi_m: 550, status: 'ada', metode: 'potong_sel_di_batas',
      kelas: [{ nilai: 1, id: 'rendah', label: 'Rendah', luas_km2: 10, persen_wilayah: 10 }, { nilai: 2, id: 'sedang', label: 'Sedang', luas_km2: 20, persen_wilayah: 20 }, { nilai: 3, id: 'tinggi', label: 'Tinggi', luas_km2: 30, persen_wilayah: 30 }],
      berkelas_km2: 60, berkelas_persen: 60, tanpa_kelas_km2: 40, tanpa_kelas_persen: 40,
      ringkasan_tersimpan: { metode: 'hitung_sel_utuh', rendah_km2: 12, sedang_km2: 40, tinggi_km2: 55, berkelas_km2: 107, selisih_wilayah_km2: -7, melebihi_wilayah: true },
    },
    zona: [{ kelas: 0, luas_km2: 40, geometry: '{"type":"MultiPolygon","coordinates":[]}' }, { kelas: 3, luas_km2: 30, geometry: '{"type":"Polygon","coordinates":[[[110,-7],[110.1,-7],[110.1,-7.1],[110,-7]]]}' }],
    riwayat: { status: 'ada', jumlah: 2, per_kelas: { rendah: 0, sedang: 0, tinggi: 1, tanpa_nilai: 1 } },
    catatan: [{ id: 'a', tanggal: '2020-01-02', presisi: 'hari', kelas: 'tinggi', lat: -7.05, lon: 110.05 }],
    fasilitas: { status: 'kosong', jumlah: 0, di_kelas_tinggi: 0, per_kategori: [] },
    titik_pantau: [{ hazard: 'longsor', urutan: 1, kelas: 'tinggi', piksel: 9, lat: -7.05, lon: 110.05 }, { hazard: 'acuan', urutan: 1, kelas: null, piksel: 0, lat: -7.04, lon: 110.04 }],
  });

  test('ringkasan memuat catatan kualitas yang berlaku saja, dan status indikasi yang gagal tidak menghapus statistik', () => {
    const ringkasan = susunRingkasan(dasar(), { status: 'gagal', alasan: 'Indikasi 3 hari gagal dimuat; statistik wilayah tetap berlaku.' }, new Date('2026-12-13T00:00:00Z'), { nasional: { jumlah: 9 } });
    assert.equal(ringkasan.dibuat_pada, '2026-12-13T00:00:00.000Z');
    assert.equal(ringkasan.bahaya.kelas.length, 3);
    assert.equal(ringkasan.riwayat.nasional.jumlah, 9);
    assert.equal(ringkasan.titik_pantau.jumlah, 1);
    assert.deepEqual(
      ringkasan.kualitas.map((k) => k.jenis),
      ['tanpa_kelas', 'ringkasan_melebihi', 'resolusi', 'kepulauan', 'kelengkapan', 'tanpa_nilai', 'gagal'],
    );
    // Pesan untuk pengguna tidak memuat istilah teknis basis data.
    for (const { pesan } of ringkasan.kualitas) assert.doesNotMatch(pesan, /SELECT|ST_|undefined|null/);
  });

  test('peta disusun sebagai teks JSON yang sah: kelas 0 menjadi tanpa_kelas, geometri tidak berubah', () => {
    const teks = susunPeta(dasar());
    assert.equal(typeof teks, 'string');
    const peta = JSON.parse(teks);
    assert.deepEqual(peta.kelas.features[1].geometry.coordinates[0][1], [110.1, -7]);
    assert.deepEqual([peta.kode, peta.bahaya, peta.resolusi_derajat, peta.batas.properties], ['99.01', 'longsor', 0.005, { kode: '99.01', nama: 'Kabupaten Contoh' }]);
    // Wilayah tanpa provinsi induk: kunci provinsi tetap ada dan bernilai null.
    assert.equal(JSON.parse(susunPeta({ ...dasar(), induk: null })).provinsi, null);
    assert.deepEqual(peta.kelas.features.map((f) => [f.properties.kelas, f.properties.nilai, f.properties.luas_km2]), [['tanpa_kelas', 0, 40], ['tinggi', 3, 30]]);
    assert.deepEqual(peta.catatan.features[0].geometry, { type: 'Point', coordinates: [110.05, -7.05] });
    assert.equal(peta.provinsi.properties.nama, 'Provinsi Contoh');
    assert.equal(peta.titik_pantau.features.length, 2);
    assert.equal(RULES_VERSION.startsWith('v'), true);
  });

  test('ukuran geometri = panjang teks batas, provinsi, dan semua kelas', () => {
    const d = dasar();
    assert.equal(ukuranGeometri(d), d.batas.length + d.induk.geometry.length + d.zona[0].geometry.length + d.zona[1].geometry.length);
    assert.equal(ukuranGeometri(null), 0);
  });

  test('hitungan yang melewati batas waktu menjadi galat 503 dengan pesan untuk pengguna', () => {
    const err = galatTerlaluBerat();
    assert.deepEqual([err.status, err.reason], [503, 'terlalu_berat']);
    assert.match(err.message, /terlalu berat/);
    assert.doesNotMatch(err.message, /statement|timeout|SQL/i);
  });

  test('koneksi menganggur yang terputus tidak menghentikan proses API', () => {
    // Tanpa pendengar, kejadian 'error' pada pool dilempar sebagai galat tak tertangani.
    assert.ok(pool.listenerCount('error') >= 1);
    assert.doesNotThrow(() => pool.emit('error', new Error('uji: koneksi terputus')));
  });

  test('cache berbatas ukuran: yang tertua dibuang, yang baru dihitung tetap disimpan, yang gagal tidak disimpan', async () => {
    let panggilan = 0;
    const ambil = simpanTerbatas(
      async (kunci) => {
        panggilan++;
        if (kunci === 'gagal') throw new Error('gagal');
        return { besar: Number(kunci) };
      },
      { ttlMs: 60_000, maksEntri: 3, maksUkuran: 100, ukuran: (hasil) => hasil.besar },
    );
    await ambil('40');
    await ambil('40');
    assert.equal(panggilan, 1, 'permintaan kedua dijawab dari simpanan');
    await ambil('50');
    assert.deepEqual([ambil.jumlah(), ambil.ukuranTotal()], [2, 90]);
    // 40 + 50 + 30 = 120 > 100: yang tertua (40) dibuang.
    await ambil('30');
    await new Promise((selesai) => setImmediate(selesai));
    assert.deepEqual([ambil.jumlah(), ambil.ukuranTotal()], [2, 80]);
    await ambil('40');
    assert.equal(panggilan, 4, 'yang sudah dibuang dihitung lagi');
    // Satu hasil yang lebih besar dari seluruh anggaran tetap dijawab dan disimpan sendirian.
    await ambil('500');
    await new Promise((selesai) => setImmediate(selesai));
    assert.deepEqual([ambil.jumlah(), ambil.ukuranTotal()], [1, 500]);
    await assert.rejects(ambil('gagal'), /gagal/);
    await new Promise((selesai) => setImmediate(selesai));
    assert.equal(ambil.jumlah(), 1);
  });
});
