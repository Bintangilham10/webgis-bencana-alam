// Uji unit kerentanan dasar di tab Sintesis (web/src/lib/kerentanan.js): tulisan persen
// kelas tinggi tiap bahaya harus membedakan nol terukur, kelas tinggi yang sangat
// sempit, dan data yang belum ada. Jalankan di e2e/: npm run test:skrip
//
// Semua angka di berkas ini buatan untuk pengujian. Jawaban server sungguhan diperiksa
// oleh scripts/cek-sintesis.mjs (npm run sintesis) dan tests/sintesis.spec.js.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { countPercent } from '../../web/src/lib/format.js';
import { BELOW_TENTH, EXPOSURE_HAZARDS, exposureReading, exposureSentence, NOT_AVAILABLE, topExposed } from '../../web/src/lib/kerentanan.js';

// Objek kerentanan seperti dari server: persen satu desimal dan luas kelas tinggi.
const k = (banjir, longsor) => ({
  banjir_tinggi_pct: banjir?.[0] ?? null,
  longsor_tinggi_pct: longsor?.[0] ?? null,
  banjir_tinggi_km2: banjir?.[1] ?? null,
  longsor_tinggi_km2: longsor?.[1] ?? null,
});
// Jawaban server lama: hanya persen.
const lama = (banjir, longsor) => ({ banjir_tinggi_pct: banjir, longsor_tinggi_pct: longsor });
const baca = (kerentanan, bahaya = 'longsor') => exposureReading(kerentanan, bahaya);

describe('kerentanan dasar: tiga keadaan yang dulu sama-sama ditulis 0%', () => {
  test('kelas tinggi yang ada tetapi persennya membulat ke 0 ditulis "< 0,1%"', () => {
    // 0,6 km² di wilayah yang sangat luas: persen dari server 0, luasnya 0,6.
    const r = baca(k([29.2, 7215.6], [0, 0.6]));
    assert.deepEqual(r, { state: 'kecil', text: '< 0,1%', pct: 0, present: true });
    assert.equal(BELOW_TENTH, '< 0,1%');
  });

  test('nol terukur ditulis "0%"', () => {
    assert.deepEqual(baca(k([24.8, 1351], [0, 0])), { state: 'nol', text: '0%', pct: 0, present: false });
  });

  test('data yang belum ada ditulis "belum tersedia", bukan 0%', () => {
    const tanpa = { state: 'tidak_tersedia', text: 'belum tersedia', pct: null, present: null };
    // Satu bahaya tanpa baris, kab/kota tanpa baris sama sekali, dan jawaban yang kosong.
    assert.deepEqual(baca(k([24.8, 1351], null)), tanpa);
    assert.deepEqual(baca(null), tanpa);
    assert.deepEqual(baca(undefined), tanpa);
    assert.deepEqual(baca({}), tanpa);
    // Luas wilayah tidak diketahui: luas kelasnya ada, persennya tidak.
    assert.deepEqual(baca({ longsor_tinggi_pct: null, longsor_tinggi_km2: 12 }), tanpa);
    // Nilai yang bukan angka tidak pernah menjadi "NaN%".
    assert.deepEqual(baca({ longsor_tinggi_pct: Number.NaN, longsor_tinggi_km2: 3 }), tanpa);
    assert.deepEqual(baca({ longsor_tinggi_pct: '12.5', longsor_tinggi_km2: 3 }), tanpa);
    assert.equal(NOT_AVAILABLE, 'belum tersedia');
  });

  test('angka positif lain ditulis dengan ketelitian yang berlaku (satu desimal, tanpa nol di belakang koma)', () => {
    assert.equal(baca(k(null, [0.1, 1.5])).text, '0,1%');
    assert.equal(baca(k(null, [24.8, 300])).text, '24,8%');
    assert.equal(baca(k(null, [60, 589])).text, '60%');
    assert.equal(baca(k(null, [73.4, 3468.6])).state, 'ada');
    // Hitung sel utuh bisa sedikit melebihi luas wilayah: yang ditulis paling besar 100%.
    assert.equal(baca(k(null, [104.3, 128])).text, '100%');
    assert.equal(baca(k(null, [100, 123])).text, '100%');
  });

  test('di sekitar batas pembulatan: di bawah 0,05% "< 0,1%", dari 0,05% ke atas angkanya', () => {
    // Server membulatkan ke satu desimal: 0,049 → 0 dan 0,05 → 0,1.
    assert.equal(baca(k(null, [0, 0.9])).text, '< 0,1%');
    assert.equal(baca(k(null, [0.1, 1])).text, '0,1%');
    // Persen yang lebih teliti (bila suatu saat dikirim) dibaca dengan aturan yang sama.
    assert.equal(baca(k(null, [0.049, 0.9])).text, '< 0,1%');
    assert.equal(baca(k(null, [0.05, 1])).text, '0,1%');
    assert.equal(baca(k(null, [0.0024, 0.6])).state, 'kecil');
  });
});

describe('kerentanan dasar: jawaban server lama (hanya persen)', () => {
  test('persen di atas nol dibaca seperti biasa', () => {
    assert.deepEqual(baca(lama(24.8, 13.2)), { state: 'ada', text: '13,2%', pct: 13.2, present: true });
  });

  test('persen 0 tanpa luas: tidak diketahui nol atau sangat sempit, jadi ditulis yang benar untuk keduanya', () => {
    assert.deepEqual(baca(lama(24.8, 0)), { state: 'di_bawah', text: '< 0,1%', pct: 0, present: null });
    // Tidak pernah "0%": itu klaim yang tidak bisa dibuat dari persen yang sudah dibulatkan.
    assert.notEqual(baca(lama(24.8, 0)).text, '0%');
  });

  test('null tetap berarti belum tersedia', () => {
    assert.equal(baca(lama(24.8, null)).state, 'tidak_tersedia');
    assert.equal(baca(lama(null, 3), 'banjir').state, 'tidak_tersedia');
  });
});

describe('kartu kerentanan dasar satu kab/kota', () => {
  const NOTE_TWO = /^Dua angka ini tidak boleh dijumlahkan/;

  test('dua angka: kalimat lama, dengan catatan bahwa keduanya tidak dijumlahkan', () => {
    const { text, note } = exposureSentence(k([24.8, 1351], [13.2, 719]));
    assert.equal(text, 'Zona bahaya tinggi InaRISK: banjir 24,8% dan tanah longsor 13,2% dari luas wilayah (raster ±550 m, hitung sel utuh).');
    assert.match(note, NOTE_TWO);
  });

  test('kelas tinggi yang sangat sempit dan nol terukur tertulis berbeda di kalimat yang sama', () => {
    assert.equal(exposureSentence(k([24.8, 1351], [0, 1.9])).text, 'Zona bahaya tinggi InaRISK: banjir 24,8% dan tanah longsor < 0,1% dari luas wilayah (raster ±550 m, hitung sel utuh).');
    assert.equal(exposureSentence(k([24.8, 1351], [0, 0])).text, 'Zona bahaya tinggi InaRISK: banjir 24,8% dan tanah longsor 0% dari luas wilayah (raster ±550 m, hitung sel utuh).');
    assert.equal(exposureSentence(k([0, 0], [0, 0.3])).text, 'Zona bahaya tinggi InaRISK: banjir 0% dan tanah longsor < 0,1% dari luas wilayah (raster ±550 m, hitung sel utuh).');
  });

  test('hanya satu bahaya yang datanya ada: yang lain disebut belum tersedia, tanpa catatan dua angka', () => {
    const longsorKosong = exposureSentence(k([24.8, 1351], null));
    assert.equal(longsorKosong.text, 'Zona bahaya tinggi InaRISK: banjir 24,8% dari luas wilayah (raster ±550 m, hitung sel utuh). Data tanah longsor belum tersedia.');
    assert.doesNotMatch(longsorKosong.note, NOTE_TWO);
    assert.match(longsorKosong.note, /Analisis wilayah/);
    const banjirKosong = exposureSentence(k(null, [0, 0.6]));
    assert.equal(banjirKosong.text, 'Zona bahaya tinggi InaRISK: tanah longsor < 0,1% dari luas wilayah (raster ±550 m, hitung sel utuh). Data banjir belum tersedia.');
    assert.doesNotMatch(`${longsorKosong.text} ${banjirKosong.text}`, /(^|[^\d,])0%/);
  });

  test('tanpa data sama sekali: kartunya tetap ada dan mengatakannya', () => {
    for (const kosong of [null, undefined, {}, k(null, null)]) {
      assert.deepEqual(exposureSentence(kosong), { text: 'Zona bahaya tinggi InaRISK: data banjir dan tanah longsor untuk kab/kota ini belum tersedia.', note: '' });
    }
  });

  test('jawaban server lama: 0 ditulis "< 0,1%", null "belum tersedia"', () => {
    assert.equal(exposureSentence(lama(24.8, 0)).text, 'Zona bahaya tinggi InaRISK: banjir 24,8% dan tanah longsor < 0,1% dari luas wilayah (raster ±550 m, hitung sel utuh).');
    assert.equal(exposureSentence(lama(24.8, null)).text, 'Zona bahaya tinggi InaRISK: banjir 24,8% dari luas wilayah (raster ±550 m, hitung sel utuh). Data tanah longsor belum tersedia.');
  });

  test('tidak ada keadaan yang menghasilkan teks kosong, NaN, atau null', () => {
    const nilai = [undefined, null, [0, 0], [0, 0.3], [0.1, 1], [50, 500], [100, 1000], [120, 1200]];
    for (const banjir of nilai) {
      for (const longsor of nilai) {
        for (const kerentanan of [k(banjir, longsor), lama(banjir?.[0] ?? null, longsor?.[0] ?? null)]) {
          const { text } = exposureSentence(kerentanan);
          assert.match(text, /^Zona bahaya tinggi InaRISK: .+\.$/);
          assert.doesNotMatch(text, /NaN|undefined|null|Infinity/);
        }
      }
    }
  });
});

describe('peringkat kab/kota menurut bagian kelas tinggi', () => {
  const wilayah = (kode, kerentanan) => ({ kode, nama: `Kabupaten ${kode}`, kerentanan });
  const daftar = [
    wilayah('01', k([10, 100], [0, 0])),
    wilayah('02', k([73.4, 734], [0, 0.6])),
    wilayah('03', k([0, 0.4], [40, 400])),
    wilayah('04', k([10, 100], null)),
    wilayah('05', null),
    wilayah('06', k([55.5, 555], [40, 800])),
  ];
  const kode = (hasil) => hasil.map(({ region }) => region.kode);

  test('urutan menurut persen dari server, yang sama tetap pada urutan asalnya', () => {
    assert.deepEqual(kode(topExposed(daftar, 'banjir')), ['02', '06', '01', '04', '03']);
    assert.deepEqual(kode(topExposed(daftar, 'longsor')), ['03', '06', '02']);
  });

  test('kelas tinggi yang sangat sempit ikut di urutan bawah; nol dan tanpa data tidak ikut', () => {
    const banjir = topExposed(daftar, 'banjir');
    assert.deepEqual(banjir.at(-1).reading, { state: 'kecil', text: '< 0,1%', pct: 0, present: true });
    const longsor = topExposed(daftar, 'longsor');
    assert.equal(longsor.at(-1).reading.text, '< 0,1%');
    assert.ok(!kode(longsor).includes('01') && !kode(longsor).includes('04') && !kode(longsor).includes('05'));
  });

  test('batas jumlah dipakai sesudah diurutkan, jadi lima teratas tidak berubah oleh wilayah yang sangat sempit', () => {
    assert.deepEqual(kode(topExposed(daftar, 'banjir', 2)), ['02', '06']);
    const banyak = Array.from({ length: 8 }, (_, i) => wilayah(`1${i}`, k([i + 1, 10 * (i + 1)], null)));
    const dengan = [wilayah('00', k([0, 0.3], null)), ...banyak];
    assert.deepEqual(kode(topExposed(dengan, 'banjir')), ['17', '16', '15', '14', '13']);
  });

  test('jawaban server lama: hanya persen di atas nol yang ikut, seperti sebelumnya', () => {
    const tua = [wilayah('01', lama(10, 0)), wilayah('02', lama(0, 5)), wilayah('03', lama(null, null))];
    assert.deepEqual(kode(topExposed(tua, 'banjir')), ['01']);
    assert.deepEqual(kode(topExposed(tua, 'longsor')), ['02']);
  });

  test('dua bahaya yang dibaca: banjir dan tanah longsor', () => {
    assert.deepEqual(EXPOSURE_HAZARDS.map((h) => [h.id, h.label, h.title]), [['banjir', 'banjir', 'Banjir'], ['longsor', 'tanah longsor', 'Tanah longsor']]);
  });
});

describe('persen dari dua hitungan', () => {
  test('bagian yang ada tidak ditulis 0, dan yang belum semuanya tidak ditulis 100', () => {
    assert.equal(countPercent(0, 12), '0');
    assert.equal(countPercent(12, 12), '100');
    assert.equal(countPercent(3, 12), '25');
    assert.equal(countPercent(1, 3), '33');
    assert.equal(countPercent(1, 300), '< 1');
    assert.equal(countPercent(299, 300), '> 99');
    assert.equal(countPercent(1, 200), '1');
    assert.equal(countPercent(199, 200), '> 99');
    assert.equal(countPercent(0, 0), null);
  });
});
