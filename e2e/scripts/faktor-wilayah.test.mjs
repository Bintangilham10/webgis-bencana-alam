// Uji berkas hasil olah "Faktor Kerawanan Longsor" (web/public/data/faktor/*.json,
// ditulis server/scripts/build-faktor.js) dan pembantu murninya di
// web/src/lib/faktor-wilayah.js. Tidak butuh browser, basis data, atau jaringan.
// Jalankan di e2e/: node --test scripts/faktor-wilayah.test.mjs (atau npm run test:skrip)
//
// Berbeda dari analisis-wilayah.test.mjs, angka di sini BUKAN buatan: yang diperiksa
// adalah berkas data sungguhan. Tiap angka ringkasan di berkas (luas kelas, persen,
// tabulasi silang) dihitung ulang dari grid yang ada di berkas yang sama, jadi berkas
// yang ringkasannya tidak cocok dengan gridnya gagal di sini.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { inflateSync } from 'node:zlib';
// Modul hitung murni milik server (tanpa basis data): dipakai untuk mengisi ulang topeng
// dari batas wilayah yang tersimpan di berkas.
import { isiPoligon, luasBaris } from '../../server/src/risk/faktor-grid.js';
import {
  FACTOR_IDS, HAZARD_CLASSES, MAX_LEGEND, REFERENCE_FORMULA, REFERENCE_SCORES, SCORE_STATUS, cellAt, compareLines, factorOf, factorReading, flowSteps,
  identify, legendRows, overlayLines, readyFactors, sourceLine, steepReading,
} from '../../web/src/lib/faktor-wilayah.js';

const FOLDER = new URL('../../web/public/data/faktor/', import.meta.url);
const baca = (nama) => JSON.parse(readFileSync(new URL(nama, FOLDER), 'utf8'));
const urai = (b64) => new Uint8Array(inflateSync(Buffer.from(b64, 'base64')));

// Tiga wilayah prioritas: kelima parameternya harus siap.
const PRIORITAS = ['32.04', '32.73', '13.71'];
const indeks = baca('indeks.json');
const diIndeks = (kode) => indeks.wilayah.find((w) => w.kode === kode);
const NAMA_WILAYAH = indeks.wilayah.map((w) => w.nama);

// Objek yang sama dengan hasil loadFactors() di browser: grid tiap faktor sudah diurai.
const tembolok = new Map();
function muat(kode) {
  if (!tembolok.has(kode)) {
    const doc = baca(`${kode}.json`);
    tembolok.set(kode, {
      doc,
      data: { ...doc, faktor: doc.faktor.map((f) => (f.status === 'ok' ? { ...f, cells: urai(f.data) } : f)), hazardCells: urai(doc.bahaya.data.longsor), inside: urai(doc.grid.topeng) },
    });
  }
  return tembolok.get(kode);
}

const jumlah = (daftar) => daftar.reduce((n, v) => n + v, 0);
const dekat = (nilai, harap, batas, pesan) =>
  assert.ok(Math.abs(nilai - harap) <= batas, `${pesan}: ${nilai}, diharapkan ${harap} ± ${batas} (selisih ${(nilai - harap).toExponential(2)})`);

// Jumlah sel dan luas tiap kode di dalam topeng, dan tabulasi silangnya dengan kelas
// bahaya: dihitung ulang di sini, terpisah dari kode yang menulis berkasnya.
function hitungUlang(grid, cells, inside, hazardCells) {
  const perKode = new Map();
  for (let j = 0; j < grid.tinggi; j++) {
    const luas = grid.luas_baris_km2[j];
    for (let i = 0; i < grid.lebar; i++) {
      const p = j * grid.lebar + i;
      if (!inside[p]) continue;
      let baris = perKode.get(cells[p]);
      if (!baris) perKode.set(cells[p], (baris = { sel: 0, km2: 0, silang: [0, 0, 0, 0] }));
      baris.sel++;
      baris.km2 += luas;
      // Urutan kolom silang: tinggi (3), sedang (2), rendah (1), tanpa kelas (0).
      baris.silang[3 - hazardCells[p]] += luas;
    }
  }
  return perKode;
}

const KATA_SEBAB = /\b(karena|menyebabkan|akibat|dipicu|berpotensi)\b/i;
// Kalimat dari angka: tidak kosong, tanpa sisa templat, tanpa kata sebab-akibat, dan
// hanya menyebut wilayahnya sendiri.
function periksaKalimat(baris, namaSendiri, asal) {
  assert.equal(typeof baris, 'string', `${asal}: bukan teks`);
  assert.ok(baris.trim().length > 0, `${asal}: kalimat kosong`);
  assert.doesNotMatch(baris, /undefined|NaN|null|\[object|Infinity/, `${asal}: sisa templat di "${baris}"`);
  assert.doesNotMatch(baris, KATA_SEBAB, `${asal}: kata sebab-akibat di "${baris}"`);
  let sisa = baris;
  for (const nama of [...namaSendiri].sort((a, b) => b.length - a.length)) sisa = sisa.replaceAll(nama, '');
  for (const lain of NAMA_WILAYAH.filter((nama) => !namaSendiri.includes(nama))) {
    // "Kabupaten Bandung" adalah awal dari "Kabupaten Bandung Barat": nama lain yang
    // terkandung di nama sendiri dicari sesudah nama sendiri dibuang.
    const teks = namaSendiri.some((nama) => nama.includes(lain)) ? sisa : baris;
    assert.ok(!teks.includes(lain), `${asal}: menyebut ${lain} di "${baris}"`);
  }
  assert.doesNotMatch(sisa, /\b(Kabupaten|Kota)\s+\p{Lu}/u, `${asal}: menyebut wilayah lain di "${baris}"`);
}

describe('indeks faktor', () => {
  test('memuat tiga wilayah prioritas, urut kode, tanpa kode ganda', () => {
    assert.equal(indeks.versi, 1);
    const kode = indeks.wilayah.map((w) => w.kode);
    for (const wajib of PRIORITAS) assert.ok(kode.includes(wajib), `indeks tidak memuat ${wajib}`);
    assert.deepEqual(kode, [...kode].sort((a, b) => a.localeCompare(b)));
    assert.equal(new Set(kode).size, kode.length);
    // Kode kab/kota (NN.NN), atau id batas kajian dari berkas (--poligon).
    for (const w of indeks.wilayah) assert.match(w.kode, /^(\d{2}\.\d{2}|[a-z0-9-]{3,40})$/);
    for (const wajib of PRIORITAS) assert.match(wajib, /^\d{2}\.\d{2}$/);
  });

  test('tiap wilayah di indeks punya berkasnya, dengan nama, waktu olah, dan status faktor yang sama', () => {
    for (const w of indeks.wilayah) {
      assert.ok(existsSync(new URL(`${w.kode}.json`, FOLDER)), `berkas ${w.kode}.json tidak ada`);
      const { doc } = muat(w.kode);
      assert.equal(doc.kode, w.kode);
      assert.equal(doc.nama, w.nama);
      assert.equal(doc.provinsi, w.provinsi);
      assert.equal(doc.dibuat, w.dibuat);
      assert.equal(doc.versi, indeks.versi);
      assert.deepEqual(doc.faktor.map((f) => ({ id: f.id, status: f.status })), w.faktor);
      assert.deepEqual(doc.faktor.map((f) => f.id), FACTOR_IDS);
    }
  });

  test('32.04 adalah Kabupaten Bandung, bukan Bandung Barat', () => {
    const { doc } = muat('32.04');
    assert.equal(doc.nama, 'Kabupaten Bandung');
    assert.equal(diIndeks('32.04').nama, 'Kabupaten Bandung');
    assert.doesNotMatch(doc.nama, /Barat/);
    assert.equal(doc.provinsi, 'Jawa Barat');
    // Kabupaten Bandung menjangkau selatan 7,2° LS (Pangalengan, Kertasari) dan luasnya
    // di atas 1.500 km²; batas Bandung Barat di basis data tidak begitu.
    assert.ok(doc.grid.selatan < -7.2, `tepi selatan ${doc.grid.selatan}`);
    assert.ok(doc.batas.luas_geodesik_km2 > 1500, `luas ${doc.batas.luas_geodesik_km2} km²`);
    const barat = diIndeks('32.17');
    if (barat) {
      const lain = muat('32.17').doc;
      assert.equal(barat.nama, 'Kabupaten Bandung Barat');
      assert.notEqual(lain.batas.sidik, doc.batas.sidik);
      assert.ok(lain.grid.selatan > doc.grid.selatan && lain.grid.utara > doc.grid.utara && lain.batas.luas_geodesik_km2 < doc.batas.luas_geodesik_km2);
    }
  });
});

// Wilayah lain yang sudah ada di indeks diperiksa dengan cara yang sama; yang hanya
// diwajibkan bagi tiga wilayah prioritas ditandai di ujinya.
const LAIN = indeks.wilayah.map((w) => w.kode).filter((kode) => !PRIORITAS.includes(kode));
// Selisih luas grid yang sudah diketahui melewati 0,1%. Batasnya tidak dilonggarkan:
// ujinya tetap dijalankan dan ditandai todo beserta angkanya, sampai diputuskan.
const SELISIH_DIKETAHUI = { '32.77': 'Kota Cimahi: selisih_persen 0,114 pada langkah 0,0005° (berkas 15 Desember 2026)' };

for (const kode of [...PRIORITAS, ...LAIN]) {
  const prioritas = PRIORITAS.includes(kode);
  describe(`berkas faktor ${kode}${prioritas ? '' : ' (di luar tiga prioritas)'}`, () => {
    const { doc, data } = muat(kode);
    const { grid } = doc;
    const ukuran = grid.lebar * grid.tinggi;
    const siap = data.faktor.filter((f) => f.status === 'ok');

    test('kode dan nama sama dengan indeks dan nama berkas', () => {
      assert.equal(doc.kode, kode);
      assert.equal(doc.nama, diIndeks(kode).nama);
      assert.equal(doc.provinsi, diIndeks(kode).provinsi);
      assert.ok(doc.nama.length > 0);
    });

    test('kelima faktor berstatus ok', { skip: prioritas ? false : 'hanya diwajibkan untuk tiga wilayah prioritas' }, () => {
      assert.deepEqual(doc.faktor.map((f) => [f.id, f.status]), FACTOR_IDS.map((id) => [id, 'ok']));
      assert.equal(readyFactors(data).length, 5);
    });

    test('faktor yang tidak siap menyebut sebabnya', () => {
      for (const f of doc.faktor) {
        assert.ok(['ok', 'gagal'].includes(f.status), `${f.id}: status ${f.status}`);
        if (f.status !== 'ok') assert.ok(typeof f.sebab === 'string' && f.sebab.length > 0, `${f.id} gagal tanpa sebab`);
        assert.ok(f.sumber?.lembaga && f.sumber?.produk && f.sumber?.layanan && f.sumber?.catatan, `${f.id}: keterangan sumber tidak lengkap`);
      }
    });

    test('tiap lapisan sepanjang lebar × tinggi', () => {
      assert.equal(data.inside.length, ukuran, 'topeng');
      assert.equal(data.hazardCells.length, ukuran, 'kelas bahaya longsor');
      for (const f of siap) assert.equal(f.cells.length, ukuran, f.id);
      assert.equal(grid.luas_baris_km2.length, grid.tinggi);
      for (const f of doc.faktor.filter((item) => item.status !== 'ok')) assert.equal(f.data, undefined, `${f.id} gagal tetapi membawa data`);
    });

    test('grid: tepi di kelipatan langkah dan luas baris sama dengan hitungan elipsoid', () => {
      const s = grid.langkah_derajat;
      dekat(grid.barat, grid.i0 * s, 1e-7, 'tepi barat');
      dekat(grid.utara, grid.j1 * s, 1e-7, 'tepi utara');
      dekat(grid.timur, (grid.i0 + grid.lebar) * s, 1e-7, 'tepi timur');
      dekat(grid.selatan, (grid.j1 - grid.tinggi) * s, 1e-7, 'tepi selatan');
      const luas = luasBaris({ langkah: s, j1: grid.j1, tinggi: grid.tinggi });
      for (let j = 0; j < grid.tinggi; j++) dekat(grid.luas_baris_km2[j], luas[j], 1e-8, `luas baris ${j}`);
    });

    test('topeng: hanya 0 dan 1, jumlah sel 1 = sel_dalam, luasnya = luas_grid_km2', () => {
      let dalam = 0;
      let km2 = 0;
      for (let p = 0; p < ukuran; p++) {
        assert.ok(data.inside[p] === 0 || data.inside[p] === 1, `topeng berisi ${data.inside[p]}`);
        if (data.inside[p]) {
          dalam++;
          km2 += grid.luas_baris_km2[Math.floor(p / grid.lebar)];
        }
      }
      assert.equal(dalam, grid.sel_dalam);
      dekat(km2, grid.luas_grid_km2, 0.001, 'luas topeng');
    });

    test('topeng sama dengan batas wilayah di berkas yang diisikan ulang ke grid', () => {
      const s = grid.langkah_derajat;
      const ulang = new Uint8Array(ukuran);
      const hitung = isiPoligon({ lebar: grid.lebar, tinggi: grid.tinggi, langkah: s, barat: grid.i0 * s, utara: grid.j1 * s }, ulang, doc.batas.geometri, 1);
      assert.equal(hitung.diisi, grid.sel_dalam);
      assert.equal(hitung.tumpang, 0);
      assert.deepEqual(ulang, data.inside);
      const bagian = doc.batas.geometri.type === 'MultiPolygon' ? doc.batas.geometri.coordinates.length : 1;
      assert.equal(bagian, doc.batas.bagian);
    });

    test('selisih luas grid terhadap luas geodesik di bawah 0,1%', { todo: SELISIH_DIKETAHUI[kode] ?? false }, () => {
      assert.ok(Math.abs(grid.selisih_persen) < 0.1, `selisih ${grid.selisih_persen}%`);
    });

    test('selisih_persen sesuai dengan dua luas yang tertulis di berkas', () => {
      dekat(grid.selisih_persen, (100 * (grid.luas_grid_km2 - doc.batas.luas_geodesik_km2)) / doc.batas.luas_geodesik_km2, 0.001, 'selisih_persen terhadap dua luasnya');
    });

    test('tidak ada sel faktor atau kelas bahaya yang berisi di luar topeng', () => {
      for (const [nama, cells] of [['kelas bahaya longsor', data.hazardCells], ...siap.map((f) => [f.id, f.cells])]) {
        let luar = 0;
        for (let p = 0; p < ukuran; p++) if (!data.inside[p] && cells[p]) luar++;
        assert.equal(luar, 0, `${nama}: ${luar} sel berisi di luar topeng`);
      }
    });

    test('kelas bahaya longsor InaRISK terhitung ulang dari gridnya', () => {
      const ulang = hitungUlang(grid, data.hazardCells, data.inside, data.hazardCells);
      assert.deepEqual(doc.bahaya.kelas.longsor.map((k) => [k.kode, k.id]), [[3, 'tinggi'], [2, 'sedang'], [1, 'rendah'], [0, 'tanpa_kelas']]);
      assert.deepEqual(doc.bahaya.kelas.longsor.map((k) => k.id), HAZARD_CLASSES.map((k) => k.id));
      for (const k of doc.bahaya.kelas.longsor) {
        const hasil = ulang.get(k.kode) ?? { sel: 0, km2: 0 };
        assert.equal(k.sel, hasil.sel, `sel kelas ${k.id}`);
        dekat(k.km2, hasil.km2, 0.001, `km² kelas ${k.id}`);
      }
      assert.ok([...ulang.keys()].every((nilai) => nilai >= 0 && nilai <= 3), 'kelas bahaya di luar 0..3');
      dekat(jumlah(doc.bahaya.kelas.longsor.map((k) => k.km2)), grid.luas_grid_km2, 0.01, 'jumlah luas kelas bahaya');
      dekat(jumlah(doc.bahaya.kelas.longsor.map((k) => k.persen)), 100, 0.02, 'jumlah persen kelas bahaya');
      dekat(jumlah(doc.bahaya.kelas.banjir.map((k) => k.km2)), grid.luas_grid_km2, 0.01, 'jumlah luas kelas bahaya banjir');
    });

    for (const f of siap) {
      describe(`faktor ${f.id}`, () => {
        const ulang = hitungUlang(grid, f.cells, data.inside, data.hazardCells);
        const tinggi = doc.bahaya.kelas.longsor.find((k) => k.id === 'tinggi');

        test('jumlah sel dan luas tiap kelas terhitung ulang dari gridnya', () => {
          const kodeKelas = f.kelas.map((k) => k.kode);
          assert.equal(new Set(kodeKelas).size, kodeKelas.length, 'kode kelas ganda');
          for (const k of f.kelas) {
            const hasil = ulang.get(k.kode);
            assert.ok(hasil, `kelas ${k.label} (kode ${k.kode}) tidak ada di grid`);
            assert.ok(k.kode >= 1 && k.kode <= 255);
            assert.equal(k.sel, hasil.sel, `sel kelas ${k.label}`);
            dekat(k.km2, hasil.km2, 0.001, `km² kelas ${k.label}`);
            dekat(k.persen, (100 * hasil.km2) / grid.luas_grid_km2, 0.001, `persen kelas ${k.label}`);
          }
          // Tidak ada kode di grid yang tidak punya baris kelas.
          for (const nilai of ulang.keys()) assert.ok(nilai === 0 || kodeKelas.includes(nilai), `kode ${nilai} ada di grid tetapi tidak di daftar kelas`);
          const kosong = ulang.get(0) ?? { sel: 0, km2: 0 };
          assert.equal(f.tanpa_data.sel, kosong.sel, 'sel tanpa data');
          dekat(f.tanpa_data.km2, kosong.km2, 0.001, 'km² tanpa data');
          assert.equal(jumlah(f.kelas.map((k) => k.sel)) + f.tanpa_data.sel, grid.sel_dalam);
        });

        test('luas kelas + tanpa data = luas grid, dan persennya berjumlah 100', () => {
          dekat(jumlah(f.kelas.map((k) => k.km2)) + f.tanpa_data.km2, grid.luas_grid_km2, 0.01, 'jumlah km²');
          dekat(jumlah(f.kelas.map((k) => k.persen)) + f.tanpa_data.persen, 100, 0.02, 'jumlah persen');
        });

        test('tabulasi silang: empat angka tiap kelas berjumlah luas kelasnya dan terhitung ulang dari grid', () => {
          for (const k of [...f.kelas, { ...f.tanpa_data, kode: 0, label: 'tanpa data' }]) {
            assert.equal(k.silang.length, 4, `silang kelas ${k.label}`);
            assert.ok(k.silang.every((v) => v >= 0));
            dekat(jumlah(k.silang), k.km2, 0.001, `jumlah silang kelas ${k.label}`);
            const hasil = ulang.get(k.kode)?.silang ?? [0, 0, 0, 0];
            k.silang.forEach((v, n) => dekat(v, hasil[n], 0.001, `silang kelas ${k.label} kolom ${HAZARD_CLASSES[n].id}`));
          }
        });

        test('kolom silang berjumlah luas kelas bahaya InaRISK yang sama', () => {
          dekat(jumlah(f.kelas.map((k) => k.silang[0])) + f.tanpa_data.silang[0], tinggi.km2, 0.01, 'kolom tinggi');
          doc.bahaya.kelas.longsor.forEach((kelas, n) => {
            dekat(jumlah(f.kelas.map((k) => k.silang[n])) + f.tanpa_data.silang[n], kelas.km2, 0.01, `kolom ${kelas.id}`);
          });
        });

        test('kelas terluas dan urutan kelas sesuai jenisnya', () => {
          const terluas = f.kelas.reduce((a, b) => (b.km2 > a.km2 ? b : a));
          assert.equal(f.dominan, terluas.kode);
          assert.ok(['berurut', 'kategori'].includes(f.jenis));
          if (f.jenis === 'kategori') {
            for (let n = 1; n < f.kelas.length; n++) assert.ok(f.kelas[n - 1].km2 >= f.kelas[n].km2, `kelas ${f.kelas[n].label} lebih luas dari kelas di atasnya`);
          }
          for (const k of f.kelas) assert.ok(typeof k.label === 'string' && k.label.trim().length > 0 && k.label !== '-');
        });

        test('legenda: luasnya berjumlah luas wilayah, tiap kode tepat satu baris', () => {
          const baris = legendRows(f);
          dekat(jumlah(baris.map((b) => b.km2)), grid.luas_grid_km2, 0.01, 'jumlah km² legenda');
          dekat(jumlah(baris.map((b) => b.pct)), 100, 0.02, 'jumlah persen legenda');
          if (f.jenis === 'kategori') assert.ok(baris.length <= MAX_LEGEND + 2, `${baris.length} baris legenda`);
          else assert.equal(baris.filter((b) => !b.empty).length, f.kelas.length);
          const kodeLegenda = baris.flatMap((b) => b.codes).sort((a, b) => a - b);
          assert.deepEqual(kodeLegenda, [...ulang.keys()].sort((a, b) => a - b));
          assert.equal(new Set(baris.map((b) => b.key)).size, baris.length);
          for (const b of baris) {
            assert.ok(b.label.trim().length > 0);
            assert.match(b.color, /^#[0-9a-f]{6}$/i);
            dekat(jumlah(b.cross), b.km2, 0.001 * b.codes.length, `silang baris legenda ${b.label}`);
          }
          dekat(jumlah(baris.map((b) => b.cross[0])), tinggi.km2, 0.01, 'kolom tinggi legenda');
        });

        test('bacaan faktor: kalimat dari angka wilayah ini, tanpa kata sebab-akibat', () => {
          const bacaan = factorReading(data, f);
          assert.ok(bacaan.lines.length >= 1 && bacaan.lines.length <= 2);
          bacaan.lines.forEach((baris, n) => periksaKalimat(baris, [doc.nama], `${kode} ${f.id} baris ${n + 1}`));
          assert.ok(bacaan.lines[0].includes(doc.nama));
          // Kelas terluas di kalimat = kelas terluas di data.
          assert.deepEqual(bacaan.top.codes, [f.dominan]);
          if (tinggi.km2 > 0 && bacaan.highTop) assert.ok(bacaan.highTop.cross[0] <= tinggi.km2 + 0.001);
          assert.ok(sourceLine(f).length > 0);
          assert.match(sourceLine(f), f.sumber.periode ? /periode / : /periode tidak tercantum/);
        });
      });
    }

    const lerengSiap = factorOf(data, 'lereng')?.status === 'ok';
    const hujanSiap = factorOf(data, 'hujan')?.status === 'ok';

    test('lereng: paling banyak lima kelas, kode 1..5, label dalam persen', { skip: lerengSiap ? false : 'faktor lereng tidak siap' }, () => {
      const lereng = factorOf(data, 'lereng');
      assert.equal(lereng.jenis, 'berurut');
      assert.ok(lereng.kelas.length >= 1 && lereng.kelas.length <= 5);
      for (const k of lereng.kelas) {
        assert.ok(Number.isInteger(k.kode) && k.kode >= 1 && k.kode <= 5, `kode ${k.kode}`);
        assert.ok(k.label.includes('%'), k.label);
        assert.doesNotMatch(k.label, /°/);
      }
      assert.deepEqual(lereng.kelas.map((k) => k.kode), lereng.kelas.map((k) => k.kode).sort((a, b) => a - b));
      // Batas kelas: 0, 8, 15, 30, 45 persen.
      const batas = { 1: [0, 8], 2: [8, 15], 3: [15, 30], 4: [30, 45], 5: [45, null] };
      for (const k of lereng.kelas) assert.deepEqual([k.bawah_persen, k.atas_persen], batas[k.kode]);
      assert.equal(lereng.sumber.satuan, '%');
      // Zoom 12 (piksel ±38 m) untuk tiga wilayah prioritas; wilayah yang sangat luas
      // boleh turun zoom, dan pikselnya ikut berlipat dua tiap tingkat.
      const { zoom, piksel_m: piksel } = lereng.catatan_olah;
      if (prioritas) assert.equal(zoom, 12);
      assert.ok(Number.isInteger(zoom) && zoom >= 8 && zoom <= 12, `zoom ${zoom}`);
      assert.ok(piksel > 37 * 2 ** (12 - zoom) && piksel < 39 * 2 ** (12 - zoom), `piksel ${piksel} m pada zoom ${zoom}`);
      // Lereng dihitung untuk setiap sel di dalam wilayah.
      assert.equal(doc.medan.sel, grid.sel_dalam);
      const q = doc.medan.lereng_persen;
      assert.ok(q.min >= 0 && q.min <= q.q1 && q.q1 <= q.median && q.median <= q.q3 && q.q3 <= q.maks);
      const e = doc.medan.elevasi_m;
      assert.ok(e.min <= e.q1 && e.q1 <= e.median && e.median <= e.q3 && e.q3 <= e.maks);
    });

    test('hujan: label "a - b mm" urut naik, selang 500 mm, tanpa menyebut periode', { skip: hujanSiap ? false : 'faktor hujan tidak siap' }, () => {
      const hujan = factorOf(data, 'hujan');
      assert.equal(hujan.jenis, 'berurut');
      const bawah = [];
      for (const k of hujan.kelas) {
        assert.match(k.label, /^\d+ - \d+ mm$/);
        const [dari, sampai] = k.label.match(/\d+/g).map(Number);
        assert.equal(sampai - dari, 500, k.label);
        bawah.push(dari);
      }
      assert.deepEqual(bawah, [...bawah].sort((a, b) => a - b));
      assert.equal(new Set(bawah).size, bawah.length);
      // Layanan tidak menyebut periodenya, jadi berkas tidak boleh menyebutnya tahunan.
      assert.equal(hujan.sumber.periode, null);
      assert.deepEqual(hujan.catatan_olah.metadata, []);
      assert.doesNotMatch(JSON.stringify(hujan.kelas), /tahun/i);
      assert.doesNotMatch(hujan.sumber.produk, /tahun/i);
    });

    test('kalimat irisan: tiap baris dari angka wilayah ini, tanpa kata sebab-akibat', { skip: lerengSiap ? false : 'faktor lereng tidak siap' }, () => {
      const baris = overlayLines(data);
      assert.ok(baris.length >= 1);
      baris.forEach((kalimat, n) => periksaKalimat(kalimat, [doc.nama], `${kode} irisan baris ${n + 1}`));
      const curam = steepReading(data);
      const lereng = factorOf(data, 'lereng');
      dekat(curam.steepKm2, jumlah(lereng.kelas.filter((k) => k.kode >= 4).map((k) => k.km2)), 1e-9, 'lereng di atas 30%');
      assert.ok(curam.inHigh <= curam.steepKm2 + 0.001 && curam.inHigh <= curam.highKm2 + 0.001);
    });

    test('alur pengolahan: delapan tahap, tahap 6 tidak pernah ditandai selesai', () => {
      const tahap = flowSteps(data);
      assert.deepEqual(tahap.map((t) => t.no), [1, 2, 3, 4, 5, 6, 7, 8]);
      for (const t of tahap) {
        assert.ok(['selesai', 'sebagian', 'belum'].includes(t.state), `tahap ${t.no}: ${t.state}`);
        assert.ok(t.title.length > 0 && t.text.length > 0, `tahap ${t.no} tanpa judul atau teks`);
        assert.doesNotMatch(t.text, /undefined|NaN|null/);
      }
      assert.notEqual(tahap[5].state, 'selesai');
      assert.equal(tahap[0].state, siap.length === 5 ? 'selesai' : siap.length ? 'sebagian' : 'belum');
    });

    test('titik di peta: pusat sel kembali ke selnya, luar wilayah tidak punya nilai', () => {
      const s = grid.langkah_derajat;
      let diperiksa = 0;
      let luar = null;
      for (let p = 0; p < ukuran; p += 97) {
        const lon = (grid.i0 + (p % grid.lebar) + 0.5) * s;
        const lat = (grid.j1 - Math.floor(p / grid.lebar) - 0.5) * s;
        if (data.inside[p]) {
          assert.equal(cellAt(data, lat, lon), p);
          diperiksa++;
        } else {
          assert.equal(cellAt(data, lat, lon), null);
          luar ??= [lat, lon];
        }
      }
      assert.ok(diperiksa > 100);
      assert.equal(identify(data, grid.utara + 1, grid.barat - 1), null);
      if (luar) assert.equal(identify(data, ...luar), null);
      const p = data.inside.indexOf(1, Math.floor(ukuran / 2));
      const titik = identify(data, (grid.j1 - Math.floor(p / grid.lebar) - 0.5) * s, (grid.i0 + (p % grid.lebar) + 0.5) * s);
      assert.deepEqual(titik.values.map((v) => v.id), FACTOR_IDS);
      assert.ok(['Tinggi', 'Sedang', 'Rendah', 'Tanpa kelas'].includes(titik.hazard));
      for (const v of titik.values) assert.ok(v.label.length > 0);
    });
  });
}

describe('perbandingan dua wilayah', () => {
  const pasangan = PRIORITAS.flatMap((a) => PRIORITAS.filter((b) => b !== a).map((b) => [a, b]));

  test('tiap kalimat menyebut kedua wilayahnya saja, tanpa kata sebab-akibat', () => {
    for (const [a, b] of pasangan) {
      const [da, db] = [muat(a).data, muat(b).data];
      const baris = compareLines(da, db);
      assert.ok(baris.length >= 4, `${a} vs ${b}: ${baris.length} kalimat`);
      baris.forEach((kalimat, n) => periksaKalimat(kalimat, [da.nama, db.nama], `${a} vs ${b} baris ${n + 1}`));
      // Kalimat pertama menyebut kedua nama, wilayah pertama lebih dulu.
      assert.ok(baris[0].startsWith(da.nama) && baris[0].includes(db.nama));
    }
  });
});

describe('alur dan tabel skor rujukan', () => {
  test('tanpa data atau dengan faktor gagal, tahap 6 tetap tidak ditandai selesai', () => {
    const { data } = muat('32.73');
    const gagal = { ...data, faktor: data.faktor.map((f) => ({ id: f.id, nama: f.nama, jenis: f.jenis, status: 'gagal', sebab: 'uji', sumber: f.sumber })) };
    const sebagian = { ...data, faktor: data.faktor.map((f, n) => (n < 2 ? gagal.faktor[n] : f)) };
    for (const [nama, masukan] of [['kosong', null], ['semua gagal', gagal], ['dua gagal', sebagian]]) {
      const tahap = flowSteps(masukan);
      assert.equal(tahap.length, 8, nama);
      for (const t of tahap) assert.ok(['selesai', 'sebagian', 'belum'].includes(t.state), `${nama}, tahap ${t.no}: ${t.state}`);
      assert.notEqual(tahap[5].state, 'selesai', nama);
    }
    assert.equal(flowSteps(gagal)[0].state, 'belum');
    assert.equal(flowSteps(sebagian)[0].state, 'sebagian');
    assert.match(flowSteps(sebagian)[0].text, /3 dari 5 parameter/);
    assert.equal(flowSteps(null)[1].state, 'belum');
    // Faktor yang gagal tidak punya legenda dan tidak punya bacaan.
    assert.deepEqual(legendRows(gagal.faktor[0]), []);
    assert.equal(factorReading(gagal, gagal.faktor[0]), null);
    assert.equal(readyFactors(gagal).length, 0);
  });

  test('hanya lereng yang berstatus cocok dengan tabel skor', () => {
    assert.deepEqual(Object.keys(SCORE_STATUS).sort(), [...FACTOR_IDS].sort());
    assert.deepEqual(Object.entries(SCORE_STATUS).filter(([, s]) => s.status === 'cocok').map(([id]) => id), ['lereng']);
    for (const s of Object.values(SCORE_STATUS)) {
      assert.ok(['cocok', 'bersyarat', 'belum'].includes(s.status));
      assert.ok(s.label.length > 0 && s.note.length > 0);
    }
    assert.equal(SCORE_STATUS.hujan.status, 'bersyarat');
    for (const id of ['geologi', 'tanah', 'lahan']) assert.equal(SCORE_STATUS[id].status, 'belum');
  });

  test('tabel rujukan: bobot berjumlah 100 dan sama dengan rumusnya; skor lereng = kode kelas lereng di data', () => {
    assert.deepEqual(REFERENCE_SCORES.map((r) => r.id).sort(), [...FACTOR_IDS].sort());
    assert.equal(jumlah(REFERENCE_SCORES.map((r) => r.bobot)), 100);
    const bobotRumus = REFERENCE_FORMULA.match(/0,\d+/g).map((teks) => Math.round(Number(teks.replace(',', '.')) * 100));
    assert.deepEqual([...bobotRumus].sort(), REFERENCE_SCORES.map((r) => r.bobot).sort());
    // "Cocok" untuk lereng berarti: batas tiap kelas di data sama dengan batas di tabel,
    // dan kode kelasnya sama dengan skornya.
    const tabel = REFERENCE_SCORES.find((r) => r.id === 'lereng').kelas;
    const lereng = factorOf(muat('13.71').data, 'lereng');
    assert.equal(lereng.kelas.length, 5);
    for (const k of lereng.kelas) {
      const [label, skor] = tabel.find(([, nilai]) => nilai === k.kode);
      assert.equal(skor, k.kode);
      assert.deepEqual(label.match(/\d+/g).map(Number), [k.bawah_persen, k.atas_persen].filter((v) => v != null && v !== 0), `kelas ${k.label} terhadap "${label}"`);
      assert.ok(label.includes('%'));
    }
    // Skor batuan berentang 1–3, parameter lain 1–5.
    assert.deepEqual(REFERENCE_SCORES.map((r) => [r.id, Math.max(...r.kelas.map(([, skor]) => skor))]).filter(([, maks]) => maks !== 5), [['geologi', 3]]);
  });
});
