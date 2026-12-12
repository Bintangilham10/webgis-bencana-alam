import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { KEY_BUILDERS, placeKeywords, slotCandidates } from '../scripts/uji-asisten/kunci.js';
import { NotRecorded, openRecording, placeKey, riskKey } from '../scripts/uji-asisten/rekaman.js';

// Alat evaluasi asisten (research/PROTOKOL_ASISTEN.md): rekaman layanan luar dan
// kunci jawaban. Bagian yang butuh basis data beku dan model diuji dengan
// menjalankan scripts/uji-asisten.js pada kumpulan pengembangan.

describe('uji asisten: rekaman layanan luar', () => {
  const withFile = async (work) => {
    const dir = mkdtempSync(join(tmpdir(), 'sigap-rekaman-'));
    try {
      return await work(join(dir, 'sub', 'rekaman.jsonl'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  test('panggilan pertama direkam, berikutnya dijawab dari berkas, juga sesudah dibuka ulang', async () => {
    await withFile(async (file) => {
      let calls = 0;
      const live = async (lat, lon) => {
        calls++;
        return { titik: [lat, lon], dibuat: new Date('2026-11-26T12:55:10Z'), kosong: undefined };
      };
      const first = openRecording(file, { clock: () => new Date('2026-11-26T13:00:00Z') });
      const load = first.wrap('risiko', riskKey, live);
      const [a, b] = await Promise.all([load(-6.91470, 107.60981), load(-6.9147, 107.6098)]);
      // Dua permintaan bersamaan untuk titik yang sama (dibulatkan 3 desimal) = satu panggilan.
      assert.equal(calls, 1);
      // Nilai lewat JSON juga pada panggilan pertama: tanggal menjadi teks.
      assert.deepEqual(a, { titik: [-6.9147, 107.60981], dibuat: '2026-11-26T12:55:10.000Z' });
      assert.deepEqual(b, a);
      // Pemanggil tidak bisa mengubah isi rekaman.
      a.titik.push('diubah');
      assert.deepEqual((await load(-6.9147, 107.6098)).titik, [-6.9147, 107.60981]);
      assert.deepEqual([first.size(), first.added()], [1, 1]);

      const lines = readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
      assert.deepEqual(lines.map(({ jenis, kunci, direkam }) => [jenis, kunci, direkam]), [['risiko', '-6.915,107.610', '2026-11-26T13:00:00.000Z']]);

      const reopened = openRecording(file, { record: false });
      const replay = reopened.wrap('risiko', riskKey, live);
      assert.deepEqual(await replay(-6.9147, 107.6098), { titik: [-6.9147, 107.60981], dibuat: '2026-11-26T12:55:10.000Z' });
      assert.equal(calls, 1);
      // Tanpa merekam, titik yang belum ada ditolak, bukan diambil dari layanan.
      await assert.rejects(replay(-7, 110), NotRecorded);
      assert.equal(calls, 1);
      assert.equal(reopened.added(), 0);
    });
  });

  test('layanan yang gagal saat direkam gagal juga saat diputar ulang', async () => {
    await withFile(async (file) => {
      let calls = 0;
      const down = async () => {
        calls++;
        throw new Error('Nominatim tidak menjawab');
      };
      const search = openRecording(file).wrap('tempat', placeKey, down);
      await assert.rejects(search('  Lembang '), /Nominatim tidak menjawab/);
      await assert.rejects(search('lembang'), /Nominatim tidak menjawab/);
      assert.equal(calls, 1);
      await assert.rejects(openRecording(file, { record: false }).wrap('tempat', placeKey, down)('LEMBANG'), /Nominatim tidak menjawab/);
      assert.equal(calls, 1);
    });
  });
});

describe('uji asisten: kunci jawaban', () => {
  const now = new Date('2026-11-26T12:55:10Z');
  const quake = (id, magnitude, hoursAgo, wilayah) => ({ id, magnitude, depth_km: 10, occurred_at: new Date(now.getTime() - hoursAgo * 3_600_000), wilayah });
  const region = (kode, nama, extra = {}) => ({ kode, nama, tingkat: 'kota', provinsi: 'Uji', lat: -1, lon: 100, luas_km2: 200, peringatan: [], zona: {}, indikasi: null, ...extra });
  const ctx = {
    now,
    quakes: [
      quake('bmkg:1', 5.6, 4, '230 km Tenggara SUMBAWABARAT-NTB'),
      quake('bmkg:2', 3.5, 24, 'Pusat gempa berada di darat 29 km Utara Ruteng, Manggarai'),
      quake('bmkg:3', 7.2, 100, '189 km TimurLaut MALUKUBRTDAYA'),
      quake('bmkg:4', 6.0, 24 * 20, 'Pusat gempa berada di laut 40 km barat daya Sumbawa Barat'),
    ],
    volcanoes: [
      { kode: 'SMR', nama: 'Semeru', level: 3 },
      { kode: 'MER', nama: 'Merapi', level: 3 },
      { kode: 'KEL', nama: 'Kelimutu', level: 1 },
      { kode: 'DUK', nama: 'Dukono', level: 2 },
    ],
    regions: new Map([
      ['17.09', region('17.09', 'Kabupaten Bengkulu Tengah', { peringatan: [{ event: 'Hujan Lebat dan Petir', expires: new Date('2026-11-26T15:00:00Z') }] })],
      ['73.71', region('73.71', 'Kota Makassar', { indikasi: { level: 1, hazards: { hujan: { level: 0 }, banjir: { level: 1 }, longsor: { level: null } } } })],
      ['61.72', region('61.72', 'Kota Singkawang', { luas_km2: 556.8, zona: { banjir: { rendah: 10, sedang: 50, tinggi: 184.31 } } })],
    ]),
    alerts: [{}, {}],
    outlook: { window: { from: '2026-11-26', to: '2026-11-28', expired: false }, counts: { tertinggi: { normal: 434, waspada: 76, siaga: 3, awas: 1 } } },
    rain: {
      until: '2026-11-26T12:00:00.000Z',
      stations: [
        { wmo: '1', nama: 'Sultan Mahmud Badarudin II', mm: 66, kode: '16.71' },
        { wmo: '2', nama: 'Tunggul Wulung', mm: 39.4, kode: '33.01' },
        { wmo: '3', nama: 'Mopah', mm: 0, kode: '73.71' },
      ],
    },
  };
  const fact = (key, name) => key.fakta.find((f) => f.nama === name);

  test('lokasi gempa menjadi kata kunci tanpa spasi, jarak, arah, dan singkatan provinsi', () => {
    assert.deepEqual(placeKeywords('230 km Tenggara SUMBAWABARAT-NTB'), ['sumbawabarat']);
    assert.deepEqual(placeKeywords('Pusat gempa berada di darat 29 km Utara Ruteng, Manggarai'), ['ruteng', 'manggarai']);
    assert.deepEqual(placeKeywords('Pusat gempa berada di laut 56 km timur laut Pulau Puah'), ['pulaupuah', 'puah']);
    assert.deepEqual(placeKeywords('123 km TimurLaut RAJAAMPAT-PAPUABRTDY'), ['rajaampat']);
    // "KOTA" sendirian bukan nama tempat.
    assert.deepEqual(placeKeywords('45 km BaratDaya KOTA-SUKABUMI-JABAR'), ['sukabumi']);
    assert.deepEqual(placeKeywords(null), []);
  });

  test('gempa: yang terakhir, yang terkuat dalam rentang, dan jumlahnya', () => {
    const latest = KEY_BUILDERS.gempa_terakhir(ctx, { wajib: ['lokasi'] });
    assert.deepEqual(fact(latest, 'lokasi').salah_satu, ['sumbawabarat']);
    assert.equal(fact(latest, 'lokasi').wajib, true);
    // Gempa lain menjadi pengecoh, kecuali yang lokasinya sama dengan kuncinya.
    assert.deepEqual(fact(latest, 'lokasi').pengecoh, ['ruteng', 'manggarai', 'malukubrtdaya']);
    assert.equal(fact(latest, 'lokasi').sebutan, 'lokasi_gempa');
    assert.deepEqual([fact(latest, 'magnitudo').nilai, fact(latest, 'magnitudo').wajib], [5.6, false]);
    assert.equal(latest.rujukan.id, 'bmkg:1');

    const strongest = KEY_BUILDERS.gempa_terkuat(ctx, { hari: 7 });
    assert.deepEqual([strongest.rujukan.id, fact(strongest, 'magnitudo').nilai, fact(strongest, 'magnitudo').wajib], ['bmkg:3', 7.2, true]);
    // Dua gempa sama kuat: kuncinya tidak tunggal, pertanyaannya dilewati.
    const tied = { ...ctx, quakes: [quake('a', 5, 1, 'X-Y'), quake('b', 5, 2, 'Z-Y')] };
    assert.match(KEY_BUILDERS.gempa_terkuat(tied, { hari: 7 }).skip, /tidak tunggal/);
    assert.match(KEY_BUILDERS.gempa_terakhir({ ...ctx, quakes: [] }, {}).skip, /tidak ada gempa/);

    const count = KEY_BUILDERS.jumlah_gempa(ctx, { hari: 7 });
    assert.deepEqual(count.fakta, [{ nama: 'jumlah', tipe: 'angka', pola: 'jumlah', nilai: 3, toleransi: 0, wajib: true, benda: ['gempa'] }]);
  });

  test('gunung api: level satu gunung dan daftar per level', () => {
    assert.deepEqual(KEY_BUILDERS.level_gunung(ctx, { gunung: ctx.volcanoes[0] }).fakta, [{ nama: 'level', tipe: 'level', skala: 'gunung', nilai: 3, wajib: true }]);
    const siaga = KEY_BUILDERS.daftar_gunung(ctx, { level: 3 });
    assert.deepEqual(siaga.fakta[0], { nama: 'gunung', tipe: 'himpunan', anggota: ['Semeru', 'Merapi'], semesta: ['Kelimutu', 'Dukono'], wajib: true });
    assert.deepEqual(KEY_BUILDERS.daftar_gunung(ctx, { level: 4 }).fakta[0], { nama: 'gunung', tipe: 'keberadaan', ada: false, wajib: true });
    assert.equal(KEY_BUILDERS.jumlah_gunung(ctx, { level: 2 }).fakta[0].nilai, 1);
  });

  test('peringatan, indikasi, hujan, dan luas zona', () => {
    const warned = KEY_BUILDERS.peringatan_wilayah(ctx, { kabkota: ctx.regions.get('17.09') });
    assert.deepEqual(warned.fakta, [{ nama: 'peringatan', tipe: 'keberadaan', ada: true, wajib: true, kata_ada: ['hujan lebat', 'petir'] }]);
    assert.deepEqual(KEY_BUILDERS.peringatan_wilayah(ctx, { kabkota: ctx.regions.get('73.71') }).fakta, [{ nama: 'peringatan', tipe: 'keberadaan', ada: false, wajib: true }]);
    assert.equal(KEY_BUILDERS.jumlah_peringatan(ctx).fakta[0].nilai, 2);

    const makassar = ctx.regions.get('73.71');
    assert.equal(KEY_BUILDERS.indikasi_wilayah(ctx, { kabkota: makassar, bahaya: 'banjir' }).fakta[0].nilai, 1);
    assert.equal(KEY_BUILDERS.indikasi_wilayah(ctx, { kabkota: makassar }).fakta[0].nilai, 1);
    assert.match(KEY_BUILDERS.indikasi_wilayah(ctx, { kabkota: makassar, bahaya: 'longsor' }).skip, /tidak diketahui/);
    assert.match(KEY_BUILDERS.indikasi_wilayah(ctx, { kabkota: ctx.regions.get('17.09') }).skip, /tanpa indikasi/);
    assert.equal(KEY_BUILDERS.jumlah_indikasi(ctx, { level: 2 }).fakta[0].nilai, 3);

    const wettest = KEY_BUILDERS.hujan_tertinggi(ctx);
    assert.deepEqual(fact(wettest, 'stasiun').salah_satu, ['sultanmahmudbadarudinii']);
    assert.deepEqual(fact(wettest, 'stasiun').pengecoh, ['tunggulwulung']);
    assert.equal(fact(wettest, 'hujan').nilai, 66);
    assert.equal(KEY_BUILDERS.hujan_stasiun(ctx, { kabkota: makassar }).fakta[0].nilai, 0);
    assert.match(KEY_BUILDERS.hujan_stasiun(ctx, { kabkota: ctx.regions.get('17.09') }).skip, /tidak ada stasiun/);

    // Luas kelas tinggi atau persennya: cukup salah satu (kelompok yang sama).
    const zone = KEY_BUILDERS.zona_wilayah(ctx, { kabkota: ctx.regions.get('61.72'), bahaya: 'banjir' });
    assert.deepEqual(zone.fakta.map((f) => [f.nama, f.pola, f.nilai, f.kelompok]), [['luas_tinggi', 'km2', 184.3, 'zona'], ['persen_tinggi', 'persen', 33.1, 'zona']]);
    // Angka lain di data wilayah itu (kelas sedang, rendah, gabungan, luas wilayah) bukan kesalahan.
    assert.deepEqual(zone.fakta[0].nilai_lain, [50, 10, 234.3, 556.8]);
    assert.deepEqual(zone.fakta[1].nilai_lain, [9, 1.8, 42.1]);
    // Pertanyaan "apakah rawan?": angka kelas sedang dan tinggi bersama juga jawaban.
    const loose = KEY_BUILDERS.zona_wilayah(ctx, { kabkota: ctx.regions.get('61.72'), bahaya: 'banjir', longgar: true });
    assert.deepEqual(loose.fakta.map((f) => [f.nama, f.nilai]), [['luas_tinggi', 184.3], ['persen_tinggi', 33.1], ['luas_sedang_tinggi', 234.3], ['persen_sedang_tinggi', 42.1]]);
    assert.ok(loose.fakta.every((f) => f.kelompok === 'zona' && !f.nilai_lain.includes(f.nilai)));
    assert.match(KEY_BUILDERS.zona_wilayah(ctx, { kabkota: makassar, bahaya: 'banjir' }).skip, /belum dihitung/);
  });

  test('isian dipilih dari kandidat yang memenuhi syaratnya', () => {
    const names = (spec) => slotCandidates(ctx, spec).map((c) => c.nama);
    assert.deepEqual(names({ sumber: 'gunung', level: [1, 2] }), ['Kelimutu', 'Dukono']);
    assert.deepEqual(names({ sumber: 'kabkota', syarat: 'peringatan' }), ['Kabupaten Bengkulu Tengah']);
    assert.deepEqual(names({ sumber: 'kabkota', syarat: 'tanpa_peringatan' }), ['Kota Makassar', 'Kota Singkawang']);
    assert.deepEqual(names({ sumber: 'kabkota', syarat: 'indikasi', bahaya: 'banjir', level_min: 1 }), ['Kota Makassar']);
    assert.deepEqual(names({ sumber: 'kabkota', syarat: 'zona', bahaya: 'banjir', tinggi_min_km2: 20 }), ['Kota Singkawang']);
    assert.deepEqual(names({ sumber: 'kabkota', syarat: 'stasiun' }), ['Kota Makassar']);
    assert.deepEqual(names({ sumber: 'kabkota', nama: 'Kota Makassar' }), ['Kota Makassar']);
    assert.throws(() => slotCandidates(ctx, { sumber: 'tidak_ada' }), /Sumber isian tidak dikenal/);
  });
});
