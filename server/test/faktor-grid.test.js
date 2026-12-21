import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { deflateSync } from 'node:zlib';
import {
  KELAS_LERENG, LANGKAH_SEL, MAKS_SEL_KOTAK, bacaTiff16, buatGrid, bulatkan, gridWilayah, isiPoligon, kelasLereng, kuartil, latSel, lerengHorn, lonSel,
  luasBaris, luasPerKode, luasPersegi, meterPerPiksel, persenDariDerajat, pikselX, pikselY, silang,
} from '../src/risk/faktor-grid.js';

// Hitungan murni "Faktor Kerawanan Longsor" (src/risk/faktor-grid.js). Tiap uji memakai
// masukan yang jawabannya diketahui lebih dulu: dihitung dengan tangan, dari rumus
// tertutup, atau dari angka acuan elipsoid WGS84. Tidak ada basis data dan tidak ada
// jaringan. Jalur olahnya (scripts/build-faktor.js) diperiksa lewat berkas hasilnya
// oleh e2e/scripts/faktor-wilayah.test.mjs.

const dekat = (nilai, harap, batas, pesan) =>
  assert.ok(Math.abs(nilai - harap) <= batas, `${pesan ?? 'nilai'}: ${nilai}, diharapkan ${harap} ± ${batas}`);
const jumlahSel = (grid) => grid.lebar * grid.tinggi;
const terisi = (sel) => sel.reduce((n, v) => n + (v ? 1 : 0), 0);
// Cincin persegi tertutup (titik pertama diulang), berlawanan arah jarum jam.
const persegi = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];

// Grid 8 × 8 berlangkah 1°: semua pusat sel (…,5) tepat terwakili di bilangan biner,
// jadi "pusat tepat di sisi" bisa diuji tanpa galat pembulatan. Sel (i, j) berpusat di
// bujur i + 0,5 dan lintang 7,5 − j.
const G8 = buatGrid([0, 0, 8, 8], 1);
const diPusat = (sel, lon, lat) => sel[(7.5 - lat) * G8.lebar + (lon - 0.5)];
// Jumlah sel terisi tiap baris, dari utara.
const perBaris = (sel) => Array.from({ length: G8.tinggi }, (_, j) => terisi(sel.subarray(j * G8.lebar, (j + 1) * G8.lebar)));

describe('grid analisis', () => {
  test('selisih luas wilayah kecil memicu satu kali penghalusan kecuali langkah dipaksa', () => {
    const kotak = [0, 0, 0.01024, 0.01];
    const geometri = { type: 'Polygon', coordinates: [persegi(...kotak)] };
    const w = { kotak, geometri, luas_km2: luasPersegi(0, 0.01, 0.01024) };
    const paksa = gridWilayah(w, 0.0005);
    const otomatis = gridWilayah(w);
    assert.equal(paksa.grid.langkah, 0.0005);
    assert.equal(otomatis.grid.langkah, 0.00025);
    assert.ok(Math.abs(otomatis.dalamKm2 - w.luas_km2) < Math.abs(paksa.dalamKm2 - w.luas_km2));
    assert.equal(gridWilayah({ ...w, luas_km2: paksa.dalamKm2 }).grid.langkah, 0.0005);
  });

  test('kotak pembatas dibulatkan keluar ke kelipatan langkah', () => {
    const kotak = [107.2512, -7.3094, 107.9388, -6.8123];
    const g = buatGrid(kotak, 0.001);
    assert.deepEqual([g.langkah, g.i0, g.j1, g.lebar, g.tinggi], [0.001, 107251, -6812, 688, 498]);
    // Tiap tepi grid di luar kotak, paling jauh satu langkah darinya.
    assert.ok(g.barat <= kotak[0] && kotak[0] - g.barat < 0.001);
    assert.ok(g.selatan <= kotak[1] && kotak[1] - g.selatan < 0.001);
    assert.ok(g.timur >= kotak[2] && g.timur - kotak[2] < 0.001);
    assert.ok(g.utara >= kotak[3] && g.utara - kotak[3] < 0.001);
    dekat(g.barat, 107.251, 1e-9, 'tepi barat');
    dekat(g.selatan, -7.31, 1e-9, 'tepi selatan');
    dekat(g.timur, 107.939, 1e-9, 'tepi timur');
    dekat(g.utara, -6.812, 1e-9, 'tepi utara');
  });

  test('kotak yang sudah tepat di kelipatan langkah tidak melebar', () => {
    assert.deepEqual(buatGrid([10, -2, 12, 1], 0.5), { langkah: 0.5, i0: 20, j1: 2, lebar: 4, tinggi: 6, barat: 10, utara: 1, timur: 12, selatan: -2 });
  });

  test('kotak yang melintasi nol dibulatkan menjauhi nol di kedua sisi', () => {
    assert.deepEqual(buatGrid([-0.3, -0.3, 0.3, 0.3], 0.25), { langkah: 0.25, i0: -2, j1: 2, lebar: 4, tinggi: 4, barat: -0.5, utara: 0.5, timur: 0.5, selatan: -0.5 });
  });

  test('langkah yang dipilih adalah yang terhalus dengan jumlah sel kotak di bawah batas', () => {
    const contoh = [
      [[107.5455, -6.9695, 107.7385, -6.837], 0.0005], // 0,193° × 0,1325°
      [[107.251, -7.31, 107.939, -6.812], 0.001], // 0,688° × 0,498°
      [[100, -2, 101.2, -0.9], 0.002], // 1,2° × 1,1°
      [[110, -8, 112.5, -6], 0.004], // 2,5° × 2°
      [[115, -4, 119.5, 0.5], 0.008], // 4,5° × 4,5°
    ];
    for (const [kotak, harap] of contoh) {
      const g = buatGrid(kotak);
      assert.equal(g.langkah, harap, `langkah untuk kotak ${kotak}`);
      assert.ok(LANGKAH_SEL.includes(g.langkah));
      assert.ok(jumlahSel(g) <= MAKS_SEL_KOTAK, `kotak ${kotak}: ${jumlahSel(g)} sel`);
      // Langkah yang setingkat lebih halus sudah melewati batas.
      const lebihHalus = LANGKAH_SEL[LANGKAH_SEL.indexOf(harap) - 1];
      if (lebihHalus) assert.ok(jumlahSel(buatGrid(kotak, lebihHalus)) > MAKS_SEL_KOTAK, `kotak ${kotak} masih muat pada ${lebihHalus}`);
    }
  });

  test('kotak yang terlalu besar untuk semua langkah memakai langkah terkasar', () => {
    // Seluruh Indonesia: tidak ada langkah yang memenuhi batas, jadi batas itu tidak
    // dijamin di sini. Tidak ada kab/kota sebesar ini; uji ini mencatat perilakunya.
    const g = buatGrid([95, -11, 141, 6]);
    assert.equal(g.langkah, LANGKAH_SEL.at(-1));
    assert.ok(jumlahSel(g) > MAKS_SEL_KOTAK);
  });

  test('kotak yang sama dua kali memberi grid yang sama, dan langkah paksaan dipakai apa adanya', () => {
    const kotak = [100.1371, -1.1377, 100.5659, -0.7264];
    assert.deepEqual(buatGrid(kotak), buatGrid(kotak));
    assert.deepEqual(buatGrid(kotak, 0.004), buatGrid(kotak, 0.004));
    assert.equal(buatGrid(kotak, 0.004).langkah, 0.004);
    assert.equal(buatGrid(kotak).langkah, 0.001);
  });

  test('kotak tanpa luas atau terbalik ditolak', () => {
    assert.throws(() => buatGrid([1, 0, 1, 1]), /tidak sah/);
    assert.throws(() => buatGrid([0, 1, 1, 1]), /tidak sah/);
    assert.throws(() => buatGrid([2, 0, 1, 1]), /tidak sah/);
    assert.throws(() => buatGrid([0, 0, NaN, 1]), /tidak sah/);
  });

  test('pusat sel: kolom ke timur dari tepi barat, baris ke selatan dari tepi utara', () => {
    const g = buatGrid([10, -2, 12, 1], 0.5);
    assert.equal(lonSel(g, 0), 10.25);
    assert.equal(lonSel(g, 3), 11.75);
    assert.equal(latSel(g, 0), 0.75);
    assert.equal(latSel(g, 5), -1.75);
  });
});

describe('luas di elipsoid WGS84', () => {
  test('sel 1° × 1° di khatulistiwa seluas ±12.308,8 km²', () => {
    dekat(luasPersegi(0, 1, 1), 12308.8, 5);
    dekat(luasPersegi(-1, 0, 1), 12308.8, 5);
  });

  test('seluruh elipsoid seluas ±510.065.622 km²', () => {
    dekat(luasPersegi(-90, 90, 360), 510065622, 50);
  });

  test('luas pita bisa dijumlah, sebanding dengan lebar bujur, dan simetris utara-selatan', () => {
    const utuh = luasPersegi(-7, -6, 1);
    dekat(luasPersegi(-7, -6.5, 1) + luasPersegi(-6.5, -6, 1), utuh, utuh * 1e-12, 'dua pita');
    dekat(luasPersegi(-7, -6, 2), 2 * utuh, utuh * 1e-12, 'lebar ganda');
    dekat(luasPersegi(6, 7, 1), utuh, utuh * 1e-12, 'belahan utara');
    assert.ok(luasPersegi(0, 1, 1) > luasPersegi(45, 46, 1) && luasPersegi(45, 46, 1) > luasPersegi(89, 90, 1));
  });

  test('luas tiap baris grid mengikuti lintangnya, baris 0 di utara', () => {
    const g = buatGrid([107, -7.5, 107.5, -7], 0.25);
    const luas = luasBaris(g);
    assert.equal(luas.length, 2);
    assert.equal(luas[0], luasPersegi(-7.25, -7, 0.25));
    assert.equal(luas[1], luasPersegi(-7.5, -7.25, 0.25));
    // Di belahan selatan baris utara lebih dekat ke khatulistiwa, jadi selnya lebih luas.
    assert.ok(luas[0] > luas[1]);
  });
});

describe('poligon ke grid', () => {
  test('persegi berlubang: sel di lubang tetap kosong', () => {
    const sel = new Uint8Array(jumlahSel(G8));
    const hitung = isiPoligon(G8, sel, { type: 'Polygon', coordinates: [persegi(1, 1, 7, 7), persegi(3, 3, 5, 5)] }, 1);
    assert.deepEqual(hitung, { diisi: 32, tumpang: 0 });
    assert.equal(terisi(sel), 32);
    for (const [lon, lat] of [[3.5, 3.5], [4.5, 3.5], [3.5, 4.5], [4.5, 4.5]]) assert.equal(diPusat(sel, lon, lat), 0, `lubang di ${lon}, ${lat}`);
    for (const [lon, lat] of [[1.5, 1.5], [6.5, 6.5], [2.5, 4.5], [5.5, 3.5], [4.5, 5.5]]) assert.equal(diPusat(sel, lon, lat), 1, `badan di ${lon}, ${lat}`);
    for (const [lon, lat] of [[0.5, 0.5], [7.5, 7.5], [0.5, 4.5], [4.5, 7.5]]) assert.equal(diPusat(sel, lon, lat), 0, `luar di ${lon}, ${lat}`);
    assert.deepEqual(perBaris(sel), [0, 6, 6, 4, 4, 6, 6, 0]);
  });

  test('arah putar cincin dan titik penutup tidak mengubah isinya', () => {
    const acuan = new Uint8Array(jumlahSel(G8));
    isiPoligon(G8, acuan, { type: 'Polygon', coordinates: [persegi(1, 1, 7, 7), persegi(3, 3, 5, 5)] }, 1);
    const searah = new Uint8Array(jumlahSel(G8));
    isiPoligon(G8, searah, { type: 'Polygon', coordinates: [persegi(1, 1, 7, 7).reverse(), persegi(3, 3, 5, 5).reverse()] }, 1);
    assert.deepEqual(searah, acuan);
    const terbuka = new Uint8Array(jumlahSel(G8));
    isiPoligon(G8, terbuka, { type: 'Polygon', coordinates: [persegi(1, 1, 7, 7).slice(0, 4), persegi(3, 3, 5, 5).slice(0, 4)] }, 1);
    assert.deepEqual(terbuka, acuan);
  });

  test('MultiPolygon dengan dua bagian terpisah: keduanya terisi, celahnya tidak', () => {
    const sel = new Uint8Array(jumlahSel(G8));
    const hitung = isiPoligon(G8, sel, { type: 'MultiPolygon', coordinates: [[persegi(1, 1, 3, 3)], [persegi(5, 4, 7, 7)]] }, 4);
    assert.deepEqual(hitung, { diisi: 10, tumpang: 0 });
    assert.equal(diPusat(sel, 1.5, 1.5), 4);
    assert.equal(diPusat(sel, 2.5, 2.5), 4);
    assert.equal(diPusat(sel, 5.5, 4.5), 4);
    assert.equal(diPusat(sel, 6.5, 6.5), 4);
    assert.equal(diPusat(sel, 3.5, 3.5), 0);
    assert.equal(diPusat(sel, 4.5, 4.5), 0);
    assert.equal(diPusat(sel, 5.5, 3.5), 0);
    assert.deepEqual(perBaris(sel), [0, 2, 2, 2, 0, 2, 2, 0]);
  });

  test('pulau di dalam lubang poligon lain ikut terisi (genap-ganjil per poligon)', () => {
    const sel = new Uint8Array(jumlahSel(G8));
    const hitung = isiPoligon(G8, sel, { type: 'MultiPolygon', coordinates: [[persegi(0, 0, 8, 8), persegi(2, 2, 6, 6)], [persegi(3, 3, 5, 5)]] }, 1);
    assert.deepEqual(hitung, { diisi: 64 - 16 + 4, tumpang: 0 });
    assert.equal(diPusat(sel, 2.5, 2.5), 0);
    assert.equal(diPusat(sel, 3.5, 3.5), 1);
    assert.equal(diPusat(sel, 0.5, 7.5), 1);
  });

  test('pusat sel tepat di sisi bersama dua persegi dihitung sekali', () => {
    // Sisi bersama di bujur 4,5 melewati pusat sel kolom ke-5; sisi bawah dan atas di
    // lintang 1,5 dan 4,5 juga melewati pusat sel.
    const sel = new Uint8Array(jumlahSel(G8));
    const hitung = { diisi: 0, tumpang: 0 };
    isiPoligon(G8, sel, { type: 'Polygon', coordinates: [persegi(1.5, 1.5, 4.5, 4.5)] }, 1, hitung);
    assert.equal(hitung.diisi, 9);
    isiPoligon(G8, sel, { type: 'Polygon', coordinates: [persegi(4.5, 1.5, 7.5, 4.5)] }, 2, hitung);
    assert.deepEqual(hitung, { diisi: 18, tumpang: 0 });
    // Gabungannya sebagai satu poligon mengisi sel yang sama.
    const gabung = new Uint8Array(jumlahSel(G8));
    assert.deepEqual(isiPoligon(G8, gabung, { type: 'Polygon', coordinates: [persegi(1.5, 1.5, 7.5, 4.5)] }, 9), { diisi: 18, tumpang: 0 });
    assert.deepEqual(Array.from(sel, Boolean), Array.from(gabung, Boolean));
    // Aturannya setengah terbuka: pusat di sisi barat dan sisi utara masuk, di sisi timur dan selatan tidak.
    assert.equal(diPusat(sel, 1.5, 4.5), 1);
    assert.equal(diPusat(sel, 4.5, 4.5), 2);
    assert.equal(diPusat(sel, 4.5, 2.5), 2);
    assert.equal(diPusat(sel, 7.5, 2.5), 0);
    assert.equal(diPusat(sel, 2.5, 1.5), 0);
  });

  test('pusat sel tepat di sisi bersama yang mendatar dan yang miring juga dihitung sekali', () => {
    const tumpuk = new Uint8Array(jumlahSel(G8));
    const hitung = { diisi: 0, tumpang: 0 };
    isiPoligon(G8, tumpuk, { type: 'Polygon', coordinates: [persegi(1.5, 1.5, 4.5, 4.5)] }, 1, hitung);
    isiPoligon(G8, tumpuk, { type: 'Polygon', coordinates: [persegi(1.5, 4.5, 4.5, 7.5)] }, 2, hitung);
    assert.deepEqual(hitung, { diisi: 18, tumpang: 0 });
    assert.deepEqual(perBaris(tumpuk), [3, 3, 3, 3, 3, 3, 0, 0]);

    // Persegi [1, 5]² dibelah diagonalnya, yang melewati empat pusat sel.
    const belah = new Uint8Array(jumlahSel(G8));
    const hitungBelah = { diisi: 0, tumpang: 0 };
    isiPoligon(G8, belah, { type: 'Polygon', coordinates: [[[1, 1], [5, 1], [5, 5], [1, 1]]] }, 1, hitungBelah);
    isiPoligon(G8, belah, { type: 'Polygon', coordinates: [[[1, 1], [5, 5], [1, 5], [1, 1]]] }, 2, hitungBelah);
    assert.deepEqual(hitungBelah, { diisi: 16, tumpang: 0 });
    assert.deepEqual(perBaris(belah), [0, 0, 0, 4, 4, 4, 4, 0]);
  });

  test('pusat sel tepat di simpul tidak dihitung dua kali dan tidak membuat baris bocor', () => {
    // Belah ketupat dengan keempat simpul di pusat sel; luasnya 18 satuan sel.
    const sel = new Uint8Array(jumlahSel(G8));
    const hitung = isiPoligon(G8, sel, { type: 'Polygon', coordinates: [[[4.5, 7.5], [7.5, 4.5], [4.5, 1.5], [1.5, 4.5], [4.5, 7.5]]] }, 1);
    assert.deepEqual(perBaris(sel), [0, 2, 4, 6, 4, 2, 0, 0]);
    assert.deepEqual(hitung, { diisi: 18, tumpang: 0 });
    assert.equal(diPusat(sel, 1.5, 4.5), 1);
    assert.equal(diPusat(sel, 7.5, 4.5), 0);
    assert.equal(diPusat(sel, 4.5, 7.5), 0);
    assert.equal(diPusat(sel, 4.5, 1.5), 0);
  });

  test('sel yang ditimpa kode lain dihitung di tumpang; kode yang sama tidak', () => {
    const sel = new Uint8Array(jumlahSel(G8));
    const hitung = { diisi: 0, tumpang: 0 };
    isiPoligon(G8, sel, { type: 'Polygon', coordinates: [persegi(1, 1, 5, 5)] }, 1, hitung);
    assert.deepEqual(hitung, { diisi: 16, tumpang: 0 });
    isiPoligon(G8, sel, { type: 'Polygon', coordinates: [persegi(3, 3, 7, 7)] }, 2, hitung);
    assert.deepEqual(hitung, { diisi: 28, tumpang: 4 });
    // Yang terakhir diisikan yang tinggal.
    for (const [lon, lat] of [[3.5, 3.5], [4.5, 3.5], [3.5, 4.5], [4.5, 4.5]]) assert.equal(diPusat(sel, lon, lat), 2);
    assert.equal(diPusat(sel, 2.5, 2.5), 1);
    assert.equal(terisi(sel), 28);
    // Poligon yang sama dengan kode yang sama: tidak ada yang berubah, tidak ada yang dihitung.
    isiPoligon(G8, sel, { type: 'Polygon', coordinates: [persegi(3, 3, 7, 7)] }, 2, hitung);
    assert.deepEqual(hitung, { diisi: 28, tumpang: 4 });
  });

  test('poligon yang melewati tepi grid dipotong di tepi itu, tanpa melompat ke baris lain', () => {
    const sel = new Uint8Array(jumlahSel(G8));
    const hitung = isiPoligon(G8, sel, { type: 'Polygon', coordinates: [persegi(-5, 2, 13, 4)] }, 1);
    assert.deepEqual(perBaris(sel), [0, 0, 0, 0, 8, 8, 0, 0]);
    assert.deepEqual(hitung, { diisi: 16, tumpang: 0 });
    const tinggi = new Uint8Array(jumlahSel(G8));
    isiPoligon(G8, tinggi, { type: 'Polygon', coordinates: [persegi(6, -9, 20, 30)] }, 1);
    assert.deepEqual(perBaris(tinggi), [2, 2, 2, 2, 2, 2, 2, 2]);
    assert.equal(diPusat(tinggi, 5.5, 4.5), 0);
    const luar = new Uint8Array(jumlahSel(G8));
    assert.deepEqual(isiPoligon(G8, luar, { type: 'Polygon', coordinates: [persegi(20, 20, 30, 30)] }, 1), { diisi: 0, tumpang: 0 });
    assert.equal(terisi(luar), 0);
  });

  test('geometri kosong, bukan poligon, atau cincin kurang dari tiga titik tidak mengisi apa pun', () => {
    const sel = new Uint8Array(jumlahSel(G8));
    for (const geometri of [null, undefined, { type: 'Point', coordinates: [4.5, 4.5] }, { type: 'Polygon', coordinates: [[[1, 1], [5, 5]]] }]) {
      assert.deepEqual(isiPoligon(G8, sel, geometri, 1), { diisi: 0, tumpang: 0 });
    }
    assert.equal(terisi(sel), 0);
  });

  test('luas persegi 0,1° × 0,1° dari grid dalam 0,5% dari luas elipsoidnya', () => {
    // Tepi persegi sengaja tidak di kelipatan langkah.
    const [barat, selatan] = [107.60013, -6.95021];
    const grid = buatGrid([107.59, -6.96, 107.71, -6.84]);
    assert.equal(grid.langkah, 0.0005);
    const luas = luasBaris(grid);
    const sel = new Uint8Array(jumlahSel(grid));
    const hitung = isiPoligon(grid, sel, { type: 'Polygon', coordinates: [persegi(barat, selatan, barat + 0.1, selatan + 0.1)] }, 1);
    let km2 = 0;
    for (let j = 0; j < grid.tinggi; j++) for (let i = 0; i < grid.lebar; i++) if (sel[j * grid.lebar + i]) km2 += luas[j];
    const harap = luasPersegi(selatan, selatan + 0.1, 0.1);
    dekat(km2 / harap, 1, 0.005, 'nisbah luas grid terhadap luas elipsoid');
    // Sisi persegi tepat 200 langkah, jadi 200 × 200 pusat sel ada di dalamnya.
    assert.equal(hitung.diisi, 200 * 200);
    // ±122,2 km²: persegi 0,1° di lintang Bandung.
    dekat(harap, 122.2, 0.5, 'luas elipsoid persegi');
  });

  test('segitiga bersisi miring: luas dari grid dalam 0,5% dari luas rumusnya', () => {
    const titik = [[107.6113, -6.9471], [107.6987, -6.9202], [107.6391, -6.8529]];
    const grid = buatGrid([107.59, -6.96, 107.71, -6.84]);
    const luas = luasBaris(grid);
    const sel = new Uint8Array(jumlahSel(grid));
    isiPoligon(grid, sel, { type: 'Polygon', coordinates: [[...titik, titik[0]]] }, 1);
    let km2 = 0;
    for (let j = 0; j < grid.tinggi; j++) for (let i = 0; i < grid.lebar; i++) if (sel[j * grid.lebar + i]) km2 += luas[j];
    // Luas segitiga dalam derajat persegi (rumus tali sepatu) × luas satu derajat persegi
    // di lintang titik beratnya. Untuk segitiga sekecil ini selisih keduanya terhadap
    // luas elipsoid yang tepat jauh di bawah batas uji.
    const [[ax, ay], [bx, by], [cx, cy]] = titik;
    const derajat2 = Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2;
    const tengah = (ay + by + cy) / 3;
    const harap = (derajat2 * luasPersegi(tengah - 0.0005, tengah + 0.0005, 0.001)) / 1e-6;
    dekat(km2 / harap, 1, 0.005, 'nisbah luas segitiga');
    dekat(harap, 45.7, 0.5, 'luas segitiga');
  });

  test('segitiga siku separuh persegi: jumlah selnya menurut aturan pusat sel, 0,5% di bawah luas geometrinya', () => {
    // Luas dari grid adalah taksiran. Di sini alas segitiga 0,42 sel di bawah garis grid
    // dan tepi baratnya 0,26 sel di timur garis grid, jadi pusat baris ke-k dari selatan
    // berada 0,92 + k sel di atas alas. Segitiga di lintang itu selebar 199,08 − k sel
    // dan memuat 199 − k pusat sel (k = 0 … 199). Jumlahnya 199 × 200 ÷ 2 = 19.900 sel,
    // sedangkan luas geometrinya 20.000 sel: sisi 45° sejajar diagonal grid membuat
    // galat tiap baris searah. Batas wilayah yang berliku tidak berperilaku begini
    // (selisih terukurnya dilaporkan di berkas hasil, grid.selisih_persen).
    const [barat, selatan] = [107.60013, -6.95021];
    const grid = buatGrid([107.59, -6.96, 107.71, -6.84]);
    const luas = luasBaris(grid);
    const sel = new Uint8Array(jumlahSel(grid));
    const hitung = isiPoligon(grid, sel, { type: 'Polygon', coordinates: [[[barat, selatan], [barat + 0.1, selatan], [barat, selatan + 0.1], [barat, selatan]]] }, 1);
    assert.equal(hitung.diisi, (199 * 200) / 2);
    let km2 = 0;
    for (let j = 0; j < grid.tinggi; j++) for (let i = 0; i < grid.lebar; i++) if (sel[j * grid.lebar + i]) km2 += luas[j];
    dekat(km2 / (luasPersegi(selatan, selatan + 0.1, 0.1) / 2), 0.995, 0.0005, 'nisbah luas segitiga siku');
  });
});

describe('kelas lereng dalam persen', () => {
  test('batas kelas: 8 masuk kelas 2, 15 dan 30 masuk kelas yang lebih curam, 45 masih kelas 4', () => {
    assert.deepEqual([0, 7.999, 8, 14.999, 15, 29.999, 30, 45, 45.001].map(kelasLereng), [1, 1, 2, 2, 3, 3, 4, 4, 5]);
    assert.equal(kelasLereng(1000), 5);
  });

  test('bukan angka dan nilai negatif = tanpa data (0), bukan kelas 1', () => {
    for (const nilai of [NaN, -0.001, -5, undefined, null, Infinity, -Infinity, '12']) assert.equal(kelasLereng(nilai), 0, `masukan ${String(nilai)}`);
  });

  test('tabel kelas sejalan dengan fungsinya dan labelnya menyebut persen', () => {
    assert.deepEqual(KELAS_LERENG.map((k) => k.kode), [1, 2, 3, 4, 5]);
    for (const k of KELAS_LERENG) {
      assert.ok(k.label.includes('%'), k.label);
      const tengah = (k.bawah + (k.atas ?? k.bawah + 30)) / 2;
      assert.equal(kelasLereng(tengah), k.kode, `tengah kelas ${k.label}`);
      // Batas bawah termasuk kelasnya, kecuali 45% yang oleh rujukan disebut "> 45".
      assert.equal(kelasLereng(k.bawah), k.kode === 5 ? 4 : k.kode, `batas bawah ${k.label}`);
    }
    for (let n = 1; n < KELAS_LERENG.length; n++) assert.equal(KELAS_LERENG[n].bawah, KELAS_LERENG[n - 1].atas);
    assert.equal(KELAS_LERENG.at(-1).atas, null);
  });

  test('derajat bukan persen: 45° = 100%, 8° ≈ 14,05%', () => {
    dekat(persenDariDerajat(45), 100, 1e-9);
    dekat(persenDariDerajat(8), 14.054, 0.001);
    assert.ok(Math.abs(persenDariDerajat(8) - 8) > 6);
    assert.equal(persenDariDerajat(0), 0);
    // Lereng 25° adalah 46,6%: kelas 5, bukan kelas 3 seperti bila 25 dibaca sebagai persen.
    assert.equal(kelasLereng(persenDariDerajat(25)), 5);
    assert.equal(kelasLereng(25), 3);
    // 8% setara ±4,57°.
    dekat(persenDariDerajat(4.574), 8, 0.001);
  });
});

describe('lereng metode Horn', () => {
  // Jendela 3 × 3 dari bidang z = a·x + b·y, x ke timur dan y ke selatan (meter).
  const bidang = (a, b, jarak, dasar = 0) => Array.from({ length: 9 }, (_, n) => dasar + a * (n % 3) * jarak + b * Math.floor(n / 3) * jarak);

  test('bidang yang naik 10 m tiap 100 m ke timur berlereng 10%', () => {
    dekat(lerengHorn([0, 10, 20, 0, 10, 20, 0, 10, 20], 100), 10, 1e-9);
    dekat(lerengHorn(bidang(0.1, 0, 30), 30), 10, 1e-9);
    // Arah turun tidak mengubah besarnya.
    dekat(lerengHorn(bidang(-0.1, 0, 30), 30), 10, 1e-9);
    dekat(lerengHorn(bidang(0, 0.1, 30), 30), 10, 1e-9);
  });

  test('bidang yang miring di dua sumbu memberi besar vektornya', () => {
    dekat(lerengHorn(bidang(0.03, 0.04, 100), 100), 5, 1e-9);
    dekat(lerengHorn(bidang(0.3, -0.4, 38.2), 38.2), 50, 1e-9);
    dekat(lerengHorn(bidang(1, 1, 10), 10), 100 * Math.SQRT2, 1e-9);
  });

  test('jendela datar berlereng 0, pada ketinggian berapa pun', () => {
    assert.equal(lerengHorn(new Array(9).fill(0), 38), 0);
    assert.equal(lerengHorn(new Array(9).fill(1234), 38), 0);
  });

  test('lereng tidak bergantung pada ketinggian dasar dan berbanding terbalik dengan ukuran piksel', () => {
    dekat(lerengHorn(bidang(0.1, 0.05, 30, 2500), 30), lerengHorn(bidang(0.1, 0.05, 30), 30), 1e-9);
    const z = [3, 7, 12, 4, 9, 15, 2, 8, 11];
    dekat(lerengHorn(z, 76), lerengHorn(z, 38) / 2, 1e-9);
    // Hitungan tangan: dx = ((12 + 30 + 11) − (3 + 8 + 2)) / 8 = 5; dy = ((2 + 16 + 11) − (3 + 14 + 12)) / 8 = 0.
    dekat(lerengHorn(z, 100), 5, 1e-9);
  });
});

describe('piksel Web Mercator', () => {
  test('letak piksel dunia dan ukuran piksel di tanah', () => {
    assert.equal(pikselX(-180, 0), 0);
    assert.equal(pikselX(0, 0), 128);
    assert.equal(pikselX(180, 3), 2048);
    dekat(pikselY(0, 0), 128, 1e-9);
    dekat(pikselY(85.0511287798066, 0), 0, 1e-6);
    dekat(pikselY(-85.0511287798066, 0), 256, 1e-6);
    // Rumus ubin yang lazim (asinh(tan φ)) sebagai pembanding yang ditulis terpisah.
    for (const lat of [-6.9, -0.93, 5.5, -10.2]) {
      const baku = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 256 * 2 ** 12;
      dekat(pikselY(lat, 12), baku, 1e-6, `lintang ${lat}`);
    }
    // Bandung (107,6° BT; 6,9° LS) pada zoom 12 ada di ubin 3272/2126.
    assert.equal(Math.floor(pikselX(107.6, 12) / 256), 3272);
    assert.equal(Math.floor(pikselY(-6.9, 12) / 256), 2126);
    dekat(meterPerPiksel(0, 0), 156543.034, 0.001);
    // Zoom 12: ±38 m di lintang Bandung dan Padang.
    dekat(meterPerPiksel(-6.9, 12), 37.94, 0.01);
    dekat(meterPerPiksel(-0.93, 12), 38.21, 0.01);
  });
});

// ---------- GeoTIFF ----------
// Penyusun TIFF kecil untuk uji: satu IFD berisi entri [tag, jenis, nilai] (jenis 3 =
// SHORT, 4 = LONG, 12 = DOUBLE), disusul nilai yang tidak muat di entrinya, lalu
// potongan datanya (jalur atau petak). Alamat dan panjang potongan diisi di sini.
const LEBAR_JENIS = { 3: 2, 4: 4, 12: 8 };
function susunTiff(entri, potongan, { petak = false, be = false, sihir = 42 } = {}) {
  const daftar = [...entri, [petak ? 324 : 273, 4, potongan.map(() => 0)], [petak ? 325 : 279, 4, potongan.map((p) => p.length)]].sort((a, b) => a[0] - b[0]);
  const ifd = 8;
  let bebas = ifd + 2 + daftar.length * 12 + 4;
  const letak = daftar.map(([, jenis, nilai]) => {
    const besar = LEBAR_JENIS[jenis] * nilai.length;
    if (besar <= 4) return null;
    const o = bebas;
    bebas += besar;
    return o;
  });
  const awalData = potongan.map((p) => {
    const o = bebas;
    bebas += p.length;
    return o;
  });
  const buf = Buffer.alloc(bebas);
  const w16 = (v, o) => (be ? buf.writeUInt16BE(v, o) : buf.writeUInt16LE(v, o));
  const w32 = (v, o) => (be ? buf.writeUInt32BE(v, o) : buf.writeUInt32LE(v, o));
  buf.write(be ? 'MM' : 'II', 0, 'latin1');
  w16(sihir, 2);
  w32(ifd, 4);
  w16(daftar.length, ifd);
  daftar.forEach(([tag, jenis, asal], n) => {
    const nilai = tag === 273 || tag === 324 ? awalData : asal;
    const o = ifd + 2 + n * 12;
    w16(tag, o);
    w16(jenis, o + 2);
    w32(nilai.length, o + 4);
    const di = letak[n] ?? o + 8;
    if (letak[n] != null) w32(letak[n], o + 8);
    nilai.forEach((v, m) => {
      if (jenis === 3) w16(v, di + m * 2);
      else if (jenis === 4) w32(v, di + m * 4);
      else if (be) buf.writeDoubleBE(v, di + m * 8);
      else buf.writeDoubleLE(v, di + m * 8);
    });
  });
  potongan.forEach((p, n) => p.copy(buf, awalData[n]));
  return buf;
}
const bait16 = (nilai, be = false) => {
  const buf = Buffer.alloc(nilai.length * 2);
  nilai.forEach((v, n) => (be ? buf.writeInt16BE(v, n * 2) : buf.writeInt16LE(v, n * 2)));
  return buf;
};
// Entri dasar citra satu kanal 16-bit bertanda; ubah menimpa atau menambah tag.
const kepala = (lebar, tinggi, ubah = {}) =>
  Object.entries({ 256: lebar, 257: tinggi, 258: 16, 259: 1, 262: 1, 277: 1, 339: 2, ...ubah }).map(([tag, nilai]) => [Number(tag), 3, [nilai]]);

// Citra 6 × 5 dengan kedua ujung rentang 16-bit, nilai negatif, dan lompatan yang
// selisihnya melingkar di 16 bit.
const [LEBAR, TINGGI] = [6, 5];
const SUMBER = Int16Array.from({ length: LEBAR * TINGGI }, (_, n) => ((n * 7919) % 65536) - 32768);
SUMBER.set([-32768, 32767, -1, 0, 255, -256], 0);
SUMBER.set([12, 12, 12, 30, -30, 29], 12);

describe('pembaca GeoTIFF 16-bit', () => {
  test('satu jalur tanpa kompresi terbaca sama dengan sumbernya', () => {
    const hasil = bacaTiff16(susunTiff([...kepala(LEBAR, TINGGI, { 278: TINGGI }), [33550, 12, [0.00208333, 0.00208333, 0]]], [bait16(SUMBER)]));
    assert.equal(hasil.lebar, LEBAR);
    assert.equal(hasil.tinggi, TINGGI);
    assert.ok(hasil.data instanceof Int16Array);
    assert.deepEqual(hasil.data, SUMBER);
    assert.ok(hasil.data.includes(-32768) && hasil.data.includes(32767) && hasil.data.includes(-1));
  });

  test('petak 4 × 4 berkompresi deflate dengan penduga mendatar terbaca sama dengan sumbernya', () => {
    const PETAK = 4;
    const petak = [];
    for (let ty = 0; ty < 2; ty++) {
      for (let tx = 0; tx < 2; tx++) {
        const mentah = Buffer.alloc(PETAK * PETAK * 2);
        for (let y = 0; y < PETAK; y++) {
          let sebelum = 0;
          for (let x = 0; x < PETAK; x++) {
            const [gx, gy] = [tx * PETAK + x, ty * PETAK + y];
            // Di luar citra petak tetap penuh; isinya tidak boleh sampai ke hasil.
            const v = gx < LEBAR && gy < TINGGI ? SUMBER[gy * LEBAR + gx] : -12345;
            mentah.writeUInt16LE((v - sebelum) & 0xffff, (y * PETAK + x) * 2);
            sebelum = v;
          }
        }
        petak.push(deflateSync(mentah));
      }
    }
    const entri = [...kepala(LEBAR, TINGGI, { 259: 8, 317: 2, 322: PETAK, 323: PETAK }), [33550, 12, [0.00208333, 0.00208333, 0]]];
    const hasil = bacaTiff16(susunTiff(entri, petak, { petak: true }));
    assert.equal(hasil.lebar, LEBAR);
    assert.equal(hasil.tinggi, TINGGI);
    assert.deepEqual(hasil.data, SUMBER);
    assert.ok(!hasil.data.includes(-12345));
    // Kode deflate lama (32946) dibaca dengan cara yang sama.
    assert.deepEqual(bacaTiff16(susunTiff(entri.map((e) => (e[0] === 259 ? [259, 3, [32946]] : e)), petak, { petak: true })).data, SUMBER);
  });

  test('beberapa jalur (dua baris per jalur, jalur terakhir satu baris) tersambung berurutan', () => {
    const jalur = [0, 2, 4].map((baris) => bait16(SUMBER.subarray(baris * LEBAR, Math.min(TINGGI, baris + 2) * LEBAR)));
    assert.deepEqual(bacaTiff16(susunTiff(kepala(LEBAR, TINGGI, { 278: 2 }), jalur)).data, SUMBER);
    // Sama, tetapi tiap jalur dikompresi dan memakai penduga mendatar.
    const duga = [0, 2, 4].map((baris) => {
      const potong = SUMBER.subarray(baris * LEBAR, Math.min(TINGGI, baris + 2) * LEBAR);
      const mentah = Buffer.alloc(potong.length * 2);
      potong.forEach((v, n) => mentah.writeUInt16LE((v - (n % LEBAR ? potong[n - 1] : 0)) & 0xffff, n * 2));
      return deflateSync(mentah);
    });
    assert.deepEqual(bacaTiff16(susunTiff(kepala(LEBAR, TINGGI, { 259: 8, 278: 2, 317: 2 }), duga)).data, SUMBER);
  });

  test('urutan bait besar (MM) terbaca sama', () => {
    assert.deepEqual(bacaTiff16(susunTiff(kepala(LEBAR, TINGGI, { 278: TINGGI }), [bait16(SUMBER, true)], { be: true })).data, SUMBER);
  });

  test('kompresi atau penduga yang tidak didukung ditolak dengan sebabnya', () => {
    assert.throws(() => bacaTiff16(susunTiff(kepala(LEBAR, TINGGI, { 259: 5 }), [bait16(SUMBER)])), /kompresi TIFF 5 tidak didukung/);
    assert.throws(() => bacaTiff16(susunTiff(kepala(LEBAR, TINGGI, { 259: 7 }), [bait16(SUMBER)])), /kompresi TIFF 7 tidak didukung/);
    assert.throws(() => bacaTiff16(susunTiff(kepala(LEBAR, TINGGI, { 317: 3 }), [bait16(SUMBER)])), /penduga TIFF 3 tidak didukung/);
  });

  test('bukan TIFF, BigTIFF, dan citra bukan satu kanal 16-bit ditolak', () => {
    assert.throws(() => bacaTiff16(Buffer.from('<ServiceExceptionReport>msWCSGetCoverage()</ServiceExceptionReport>')), /bukan berkas TIFF/);
    assert.throws(() => bacaTiff16(susunTiff(kepala(LEBAR, TINGGI), [bait16(SUMBER)], { sihir: 43 })), /BigTIFF/);
    assert.throws(() => bacaTiff16(susunTiff(kepala(LEBAR, TINGGI, { 258: 8 }), [bait16(SUMBER)])), /bukan satu kanal 16-bit/);
    assert.throws(() => bacaTiff16(susunTiff(kepala(LEBAR, TINGGI, { 277: 3 }), [bait16(SUMBER)])), /bukan satu kanal 16-bit/);
  });
});

describe('ringkasan luas dan tabulasi silang', () => {
  // Grid 4 × 3; luas sel per baris dibuat 10, 20, 30 supaya jumlahnya terhitung tangan.
  const grid = buatGrid([0, 0, 4, 3], 1);
  const luas = Float64Array.of(10, 20, 30);
  const topeng = Uint8Array.of(
    1, 1, 1, 0,
    1, 1, 1, 1,
    0, 1, 1, 0,
  );
  // Kode 7 dan 9, dan kode 2 di pojok timur laut, ada di luar topeng.
  const a = Uint8Array.of(
    1, 1, 0, 2,
    2, 2, 0, 1,
    7, 1, 2, 9,
  );
  const b = Uint8Array.of(
    3, 0, 3, 3,
    2, 2, 0, 1,
    3, 3, 1, 0,
  );

  test('grid uji berukuran 4 × 3', () => {
    assert.deepEqual([grid.lebar, grid.tinggi], [4, 3]);
  });

  test('luas per kode: kode 0 golongan sendiri, jumlahnya luas di dalam topeng', () => {
    const { hasil, dalam, dalamKm2 } = luasPerKode(grid, a, topeng, luas);
    assert.equal(dalam, 9);
    assert.equal(dalamKm2, 170);
    assert.deepEqual([...hasil.keys()].sort(), [0, 1, 2]);
    assert.deepEqual(hasil.get(1), { sel: 4, km2: 70 });
    assert.deepEqual(hasil.get(2), { sel: 3, km2: 70 });
    assert.deepEqual(hasil.get(0), { sel: 2, km2: 30 });
    assert.equal([...hasil.values()].reduce((n, k) => n + k.km2, 0), dalamKm2);
    assert.equal([...hasil.values()].reduce((n, k) => n + k.sel, 0), dalam);
  });

  test('topeng terhadap dirinya sendiri memberi luas wilayah', () => {
    const { hasil, dalam, dalamKm2 } = luasPerKode(grid, topeng, topeng, luas);
    assert.deepEqual([...hasil], [[1, { sel: 9, km2: 170 }]]);
    assert.deepEqual([dalam, dalamKm2], [9, 170]);
  });

  test('tanpa luas baris yang diberikan, luas sel dihitung dari grid', () => {
    const baris = luasBaris(grid);
    const { dalamKm2, hasil } = luasPerKode(grid, a, topeng);
    const harap = 3 * baris[0] + 4 * baris[1] + 2 * baris[2];
    dekat(dalamKm2, harap, harap * 1e-12);
    dekat(hasil.get(0).km2, baris[0] + baris[1], harap * 1e-12);
    // Sel 1° di dekat khatulistiwa: ±12.300 km² per sel.
    dekat(dalamKm2 / 9, 12300, 30);
  });

  test('tabulasi silang: jumlah tiap baris = luas kodenya, jumlah tiap kolom = luas kelas pasangannya', () => {
    const tabel = silang(grid, a, b, topeng, luas);
    assert.deepEqual(
      new Map([...tabel].sort((x, y) => x[0] - y[0])),
      new Map([[0, 20], [3, 10], [256, 10], [257, 20], [259, 40], [513, 30], [514, 40]]),
    );
    const perA = luasPerKode(grid, a, topeng, luas).hasil;
    const perB = luasPerKode(grid, b, topeng, luas).hasil;
    for (const [kode, { km2 }] of perA) {
      const baris = [...tabel].filter(([kunci]) => Math.floor(kunci / 256) === kode).reduce((n, [, v]) => n + v, 0);
      assert.equal(baris, km2, `baris kode ${kode}`);
    }
    for (const [kode, { km2 }] of perB) {
      const kolom = [...tabel].filter(([kunci]) => kunci % 256 === kode).reduce((n, [, v]) => n + v, 0);
      assert.equal(kolom, km2, `kolom kelas ${kode}`);
    }
    assert.equal([...tabel.values()].reduce((n, v) => n + v, 0), 170);
    // Tanpa data (0) terhadap tanpa kelas (0) punya selnya sendiri: kunci 0.
    assert.equal(tabel.get(0), 20);
    assert.ok(![...tabel.keys()].some((kunci) => [7, 9].includes(Math.floor(kunci / 256))));
  });
});

describe('kuartil', () => {
  test('lima nilai berurutan', () => {
    assert.deepEqual(kuartil([1, 2, 3, 4, 5]), { min: 1, q1: 2, median: 3, q3: 4, maks: 5, rerata: 3 });
  });

  test('jumlah genap: kuartil diinterpolasi lurus', () => {
    assert.deepEqual(kuartil([1, 2, 3, 4]), { min: 1, q1: 1.75, median: 2.5, q3: 3.25, maks: 4, rerata: 2.5 });
    assert.deepEqual(kuartil([0, 10]), { min: 0, q1: 2.5, median: 5, q3: 7.5, maks: 10, rerata: 5 });
  });

  test('masukan tidak perlu terurut, diurutkan sebagai angka, dan tidak diubah', () => {
    const nilai = [10, 9, 100, 1, -2];
    assert.deepEqual(kuartil(nilai), { min: -2, q1: 1, median: 9, q3: 10, maks: 100, rerata: 23.6 });
    assert.deepEqual(nilai, [10, 9, 100, 1, -2]);
    assert.deepEqual(kuartil(Float32Array.of(5, 1, 4, 2, 3)), kuartil([1, 2, 3, 4, 5]));
  });

  test('satu nilai dan daftar kosong', () => {
    assert.deepEqual(kuartil([7]), { min: 7, q1: 7, median: 7, q3: 7, maks: 7, rerata: 7 });
    assert.equal(kuartil([]), null);
    assert.equal(kuartil(new Float64Array(0)), null);
  });
});

describe('pembulatan', () => {
  test('bulatkan ke jumlah digit yang diminta', () => {
    assert.equal(bulatkan(12.3456, 2), 12.35);
    assert.equal(bulatkan(12.3456), 12);
    assert.equal(bulatkan(2.5), 3);
    assert.equal(bulatkan(0.00208333, 5), 0.00208);
  });
});
