import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { SEL_DERAJAT } from '../src/risk/analisis-wilayah.js';
import { alamatUbin, bacaPng, elevasiUbin, kuartil, meterPerPiksel, MIN_SEL_KELAS, muatUbin, ringkasMedan, ubinDibutuhkan, xPiksel, yPiksel, ZOOM_MEDAN } from '../src/risk/medan-kelas.js';
import { buatPng, ubinTerrarium } from './fixtures/ubin-terrarium.js';

// Bagian medan per kelas yang tidak membutuhkan basis data atau jaringan. Kueri sel,
// rute, dan sumber elevasi yang gagal diuji di api.test.js (blok "analisis wilayah").

const DUNIA_PX = 256 * 2 ** ZOOM_MEDAN;
const bujurDari = (px) => (px / DUNIA_PX) * 360 - 180;
const lintangDari = (py) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * py) / DUNIA_PX))) * 180) / Math.PI;
// Ubin 859/520 pada zoom 10 memuat (122,0° BT; 3,0° LS); piksel pertamanya:
const [UBIN_X, UBIN_Y] = [859, 520];
const [PX0, PY0] = [UBIN_X * 256, UBIN_Y * 256];

// Bilangan acak berbenih, supaya uji bolak-balik selalu memakai data yang sama.
function acak(benih) {
  let s = benih;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s >>> 24;
  };
}

// Sel berjarak satu sel raster, kolom ke timur dan baris ke selatan dari sudut barat laut.
const kisiSel = (lonBarat, latUtara, kolom, baris, kelas) =>
  Array.from({ length: kolom * baris }, (_, i) => ({
    lon: lonBarat + ((i % kolom) + 0.5) * SEL_DERAJAT,
    lat: latUtara - (Math.floor(i / kolom) + 0.5) * SEL_DERAJAT,
    kelas,
  }));

const ubinUntuk = (sel, elevasi) =>
  new Map(
    [...ubinDibutuhkan(sel)].map((kunci) => {
      const { x, y } = alamatUbin(kunci);
      return [kunci, elevasiUbin(ubinTerrarium(x, y, elevasi))];
    }),
  );

describe('antrean ubin elevasi', () => {
  const keys = Array.from({ length: 13 }, (_, i) => i);
  const png = ubinTerrarium(0, 0, () => 123);

  test('tetap enam unduhan paling banyak dan tidak menunggu satu ubin lambat', async () => {
    const first = Promise.withResolvers();
    const calls = [];
    let active = 0;
    let maximum = 0;
    const result = muatUbin(keys, async (z, x, y) => {
      calls.push(x);
      maximum = Math.max(maximum, ++active);
      await (x === 0 ? first.promise : Promise.resolve());
      active--;
      return png;
    });
    await new Promise((done) => setImmediate(done));
    first.resolve();
    assert.deepEqual(calls, keys);
    assert.equal(maximum, 6);
    const tiles = await result;
    assert.equal(tiles.size, keys.length);
    assert.equal(tiles.get(0)[0], 123);
  });

  test('hentikan pengambilan baru setelah gagal dan tunggu sisa unduhan', async () => {
    const gate = Promise.withResolvers();
    let calls = 0;
    let done = false;
    const result = muatUbin(keys, async () => {
      if (++calls === 1) throw new Error('gagal mengambil PNG');
      await gate.promise;
      return png;
    });
    const checked = assert.rejects(result, /gagal mengambil PNG/).then(() => { done = true; });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(done, false);
    gate.resolve();
    await checked;
    assert.equal(calls, 6);
  });
});

describe('medan per kelas: fungsi murni', () => {
  test('pengurai PNG sama dengan pengurai rujukan pada potongan ubin asli', () => {
    // Potongan 64 × 64 piksel dari ubin Terrain Tiles 10/797/514 (pesisir Kota Padang;
    // Mapzen/AWS, sumber SRTM), ditulis ulang dengan Pillow 13. Sidik dan nilai titik di
    // bawah dihitung Pillow, bukan kode ini. Barisnya memakai saringan Sub, Up, dan Paeth.
    const { lebar, tinggi, kanal, piksel } = bacaPng(readFileSync(new URL('./fixtures/terrarium-potongan-64.png', import.meta.url)));
    assert.deepEqual([lebar, tinggi, kanal], [64, 64, 3]);
    assert.equal(createHash('sha256').update(piksel).digest('hex'), 'fbe9c2596b38639c09581de73da22c7781bded8f157f22c096ef4f7a1580c314');
    const rgb = (x, y) => [...piksel.subarray((y * 64 + x) * 3, (y * 64 + x) * 3 + 3)];
    assert.deepEqual([rgb(0, 0), rgb(63, 0), rgb(10, 40), rgb(63, 63), rgb(31, 17)], [[128, 4, 0], [129, 90, 0], [128, 0, 130], [128, 60, 0], [128, 14, 0]]);
  });

  test('semua jenis saringan PNG, RGB dan RGBA, kembali ke piksel semula', () => {
    for (const kanal of [3, 4]) {
      const berikut = acak(20261214 + kanal);
      const [lebar, tinggi] = [37, 23];
      const piksel = Buffer.from(Array.from({ length: lebar * tinggi * kanal }, berikut));
      for (const [nama, saringan] of [...[0, 1, 2, 3, 4].map((jenis) => [`saringan ${jenis}`, () => jenis]), ['campuran', (y) => (y * 3 + 1) % 5]]) {
        const hasil = bacaPng(buatPng(lebar, tinggi, kanal, piksel, { saringan }));
        assert.deepEqual([hasil.lebar, hasil.tinggi, hasil.kanal], [lebar, tinggi, kanal], nama);
        assert.ok(hasil.piksel.equals(piksel), `${nama}, ${kanal} kanal`);
      }
    }
  });

  test('berkas yang bukan PNG 8-bit RGB/RGBA tanpa jalinan ditolak', () => {
    const piksel = Buffer.alloc(4 * 4 * 3, 7);
    assert.throws(() => bacaPng(Buffer.from('<html>Request Rejected</html>')), /bukan berkas PNG/);
    assert.throws(() => bacaPng(Buffer.alloc(3)), /bukan berkas PNG/);
    assert.throws(() => bacaPng(buatPng(4, 4, 3, piksel, { kepala: { kedalaman: 16 } })), /tidak didukung/);
    assert.throws(() => bacaPng(buatPng(4, 4, 3, piksel, { kepala: { warna: 3 } })), /tidak didukung/);
    assert.throws(() => bacaPng(buatPng(4, 4, 3, piksel, { kepala: { jalinan: 1 } })), /tidak didukung/);
    assert.throws(() => bacaPng(buatPng(4, 4, 3, piksel, { saringan: () => 7 })), /saringan PNG tidak dikenal/);
    // Tinggi di kepala lebih besar dari data yang ada.
    const pendek = buatPng(4, 4, 3, piksel);
    pendek.writeUInt32BE(9, 20);
    assert.throws(() => bacaPng(pendek), /terpotong/);
    // Ubin elevasi harus 256 × 256.
    assert.throws(() => elevasiUbin(buatPng(4, 4, 3, piksel)), /berukuran 4 × 4/);
  });

  test('elevasi Terrarium: pecahan 1/256 m, puncak tinggi, dan laut dihitung 0 m', () => {
    const nilai = new Map([
      [`${PX0},${PY0}`, 0],
      [`${PX0 + 1},${PY0}`, 12.5],
      [`${PX0 + 2},${PY0}`, 4884],
      [`${PX0 + 3},${PY0}`, -35.25],
      [`${PX0 + 255},${PY0 + 255}`, 1847 + 3 / 256],
    ]);
    for (const kanal of [3, 4]) {
      const elevasi = elevasiUbin(ubinTerrarium(UBIN_X, UBIN_Y, (px, py) => nilai.get(`${px},${py}`) ?? 100, { kanal }));
      assert.equal(elevasi.length, 256 * 256);
      assert.deepEqual([elevasi[0], elevasi[1], elevasi[2], elevasi[3], elevasi[4], elevasi[256 * 256 - 1]], [0, 12.5, 4884, 0, 100, 1847 + 3 / 256]);
    }
  });

  test('piksel Web Mercator pada zoom medan', () => {
    assert.equal(ZOOM_MEDAN, 10);
    assert.deepEqual([xPiksel(-180), xPiksel(0), xPiksel(180)], [0, DUNIA_PX / 2, DUNIA_PX]);
    assert.equal(yPiksel(0), DUNIA_PX / 2);
    // Batas lintang peta Web Mercator jatuh di tepi atas dan bawah dunia.
    assert.ok(Math.abs(yPiksel(85.0511287798)) < 1e-3);
    assert.ok(Math.abs(yPiksel(-85.0511287798) - DUNIA_PX) < 1e-3);
    // Kota Padang (100,4° BT; 0,9° LS) ada di ubin 10/797/514, ubin asal potongan uji.
    assert.deepEqual([Math.floor(xPiksel(100.4) / 256), Math.floor(yPiksel(-0.9) / 256)], [797, 514]);
    // Fungsi balik di berkas ini cocok dengan fungsi yang diuji.
    assert.ok(Math.abs(xPiksel(bujurDari(PX0 + 17.25)) - (PX0 + 17.25)) < 1e-6);
    assert.ok(Math.abs(yPiksel(lintangDari(PY0 + 201.5)) - (PY0 + 201.5)) < 1e-6);
    // Keliling khatulistiwa 40.075,017 km dibagi 262.144 piksel.
    assert.ok(Math.abs(meterPerPiksel(0) - 152.874) < 1e-3);
    assert.ok(Math.abs(meterPerPiksel(-60) - 152.874 / 2) < 1e-3);
    // Satu sel raster kelas (0,005°) lebarnya ±3,6 piksel pada zoom ini.
    assert.ok(Math.abs(xPiksel(100.005) - xPiksel(100) - 3.641) < 1e-3);
  });

  test('ubin yang dibutuhkan memuat satu piksel di sekeliling tapak sel', () => {
    const alamat = (sel) => [...ubinDibutuhkan(sel)].map((kunci) => `${alamatUbin(kunci).x}/${alamatUbin(kunci).y}`).sort();
    const selDi = (px, py) => ({ lon: bujurDari(px), lat: lintangDari(py), kelas: 3 });
    // Di tengah ubin: satu ubin.
    assert.deepEqual(alamat([selDi(PX0 + 128, PY0 + 128)]), ['859/520']);
    // Tapaknya mulai tepat di kolom pertama ubin: jendela lereng butuh ubin di baratnya.
    const setengahSel = (xPiksel(SEL_DERAJAT) - xPiksel(0)) / 2;
    assert.deepEqual(alamat([selDi(PX0 + setengahSel, PY0 + 128)]), ['858/520', '859/520']);
    // Di sudut ubin: empat ubin.
    assert.deepEqual(alamat([selDi(PX0, PY0)]), ['858/519', '858/520', '859/519', '859/520']);
    // Beberapa sel: gabungan tanpa pengulangan.
    assert.deepEqual(alamat([selDi(PX0 + 128, PY0 + 128), selDi(PX0 + 130, PY0 + 60), selDi(PX0 + 256 + 128, PY0 + 128)]), ['859/520', '860/520']);
  });

  test('kuartil dengan interpolasi linear', () => {
    assert.deepEqual(kuartil([4, 1, 3, 2]), { q1: 1.75, median: 2.5, q3: 3.25 });
    assert.deepEqual(kuartil([7]), { q1: 7, median: 7, q3: 7 });
    assert.deepEqual(kuartil([10, 20, 30, 40, 50]), { q1: 20, median: 30, q3: 40 });
    // Urutan masukan tidak berpengaruh, dan masukannya tidak diubah.
    const masukan = [5, 1, 9];
    assert.equal(kuartil(masukan).median, 5);
    assert.deepEqual(masukan, [5, 1, 9]);
  });

  test('lereng bidang miring sama dengan kemiringan bidangnya, ke arah mana pun', () => {
    // 36 sel di sekitar (122,02° BT; 3,02° LS). Kenaikan per piksel dipilih supaya
    // kemiringannya tepat 10° pada ukuran piksel di lintang itu.
    const sel = kisiSel(122.0, -3.0, 6, 6, 3);
    const naik = Math.tan((10 * Math.PI) / 180) * meterPerPiksel(-3.015);
    const [px, py] = [Math.floor(xPiksel(122.0)), Math.floor(yPiksel(-3.0))];
    const bidang = {
      'ke timur': (x) => 500 + naik * (x - px),
      'ke selatan': (_x, y) => 500 + naik * (y - py),
      'ke barat laut': (x, y) => 2000 - naik * Math.cos(Math.PI / 6) * (x - px) - naik * Math.sin(Math.PI / 6) * (y - py),
    };
    for (const [arah, elevasi] of Object.entries(bidang)) {
      const { kelas, seluruh } = ringkasMedan(sel, ubinUntuk(sel, elevasi));
      assert.deepEqual(kelas.map((k) => [k.id, k.sel]), [['tinggi', 36]], arah);
      assert.deepEqual(kelas[0].lereng_derajat, { q1: 10, median: 10, q3: 10 }, arah);
      assert.deepEqual(seluruh.lereng_derajat, { q1: 10, median: 10, q3: 10 }, arah);
    }
    // Bidang datar: lereng nol dan elevasi sama di semua sel.
    const datar = ringkasMedan(sel, ubinUntuk(sel, () => 250.25));
    assert.deepEqual([datar.kelas[0].lereng_derajat, datar.kelas[0].elevasi_m], [{ q1: 0, median: 0, q3: 0 }, { q1: 250, median: 250, q3: 250 }]);
    // Elevasi sel = rata-rata piksel di tapaknya: di bidang ke timur, median 36 sel
    // jatuh di tengah kisi (antara kolom 3 dan 4), paling jauh setengah piksel darinya.
    const timur = ringkasMedan(sel, ubinUntuk(sel, bidang['ke timur'])).kelas[0].elevasi_m;
    const tengah = 500 + naik * (xPiksel(122.015) - 0.5 - px);
    assert.ok(Math.abs(timur.median - tengah) <= naik / 2 + 1, `median ${timur.median}, harapan ${tengah.toFixed(1)}`);
    assert.ok(timur.q1 < timur.median && timur.median < timur.q3);
  });

  test('laut dihitung 0 m sebelum lereng dihitung; tiap kelas diringkas sendiri', () => {
    // Garis pantai di bujur 122,05°: di baratnya dasar laut miring (elevasi negatif),
    // di timurnya daratan miring 10°.
    const naik = Math.tan((10 * Math.PI) / 180) * meterPerPiksel(-3.015);
    const pantai = Math.round(xPiksel(122.05));
    const elevasi = (x) => naik * (x - pantai);
    const laut = kisiSel(122.0, -3.0, 6, 6, 0);
    const darat = kisiSel(122.06, -3.0, 6, 6, 3);
    const sedikit = kisiSel(122.06, -3.03, 5, 1, 1);
    const sel = [...darat, ...sedikit, ...laut];
    const { kelas, seluruh } = ringkasMedan(sel, ubinUntuk(sel, elevasi));
    // Urutan kelas tetap: tinggi, sedang, rendah, tanpa kelas; yang tidak ada dilewati.
    assert.deepEqual(kelas.map((k) => [k.id, k.sel]), [['tinggi', 36], ['rendah', 5], ['tanpa_kelas', 36]]);
    const [tinggi, rendah, tanpa] = kelas;
    assert.deepEqual([tanpa.elevasi_m, tanpa.lereng_derajat], [{ q1: 0, median: 0, q3: 0 }, { q1: 0, median: 0, q3: 0 }]);
    assert.deepEqual(tinggi.lereng_derajat, { q1: 10, median: 10, q3: 10 });
    assert.ok(tinggi.elevasi_m.q1 > 0);
    // Lima sel tidak cukup untuk kuartil: jumlahnya dilaporkan, ringkasannya tidak.
    assert.deepEqual(rendah, { id: 'rendah', sel: 5, elevasi_m: null, lereng_derajat: null });
    assert.equal(seluruh.sel, 77);
    assert.ok(seluruh.lereng_derajat.q1 === 0 && seluruh.lereng_derajat.q3 === 10);
  });

  test('batas jumlah sel untuk meringkas satu kelas', () => {
    assert.equal(MIN_SEL_KELAS, 30);
    const tiga = kisiSel(122.0, -3.0, 6, 5, 2);
    const ubin = ubinUntuk(tiga, () => 80);
    assert.deepEqual(ringkasMedan(tiga, ubin).kelas[0], { id: 'sedang', sel: 30, elevasi_m: { q1: 80, median: 80, q3: 80 }, lereng_derajat: { q1: 0, median: 0, q3: 0 } });
    assert.deepEqual(ringkasMedan(tiga.slice(1), ubin).kelas[0], { id: 'sedang', sel: 29, elevasi_m: null, lereng_derajat: null });
  });
});
