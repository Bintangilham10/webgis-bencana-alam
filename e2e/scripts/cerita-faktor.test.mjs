// Uji unit adegan Cerita Peta untuk Faktor Kerawanan Longsor
// (web/src/lib/cerita-faktor.js). Jalankan di e2e/: npm run test:skrip
//
// Angka faktor di sini SUNGGUHAN: dibaca dari berkas hasil olah di
// web/public/data/faktor/ (server/scripts/build-faktor.js), dan tiap angka di kalimat
// dihitung ulang di uji ini langsung dari berkas itu, tidak lewat pustaka yang diuji.
// Ringkasan wilayah yang membungkusnya BUATAN: luas kelas bahaya diambil dari berkas
// yang sama, sedangkan bidang terluas, riwayat, dan indikasi diisi seadanya, karena
// yang diuji adalah adegan faktornya, bukan adegan lain.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { OUTLINE_KEY, STORY_KEY_MAX, factorScenes, insertFactorScenes, storyLegend } from '../../web/src/lib/cerita-faktor.js';
import { buildScenes, storySubtitles } from '../../web/src/lib/cerita-wilayah.js';
import { factorOf, legendRows } from '../../web/src/lib/faktor-wilayah.js';
import { recordedScenes, recordingFor } from '../../web/src/lib/rekaman-cerita.js';
import recordings from '../../web/src/lib/rekaman-cerita.json' with { type: 'json' };

const FOLDER = new URL('../../web/public/data/faktor/', import.meta.url);
const WILAYAH = ['32.04', '32.73', '13.71'];
const PARAMETER = ['faktor-hujan', 'faktor-lahan', 'faktor-geologi', 'faktor-tanah', 'faktor-lereng'];
const BARU = [...PARAMETER, 'faktor-irisan', 'faktor-tanya', 'faktor-banding'];
const SEBAB = /\b(karena|menyebabkan|disebabkan|akibat|sehingga|dipicu|memicu|berpotensi)\b/i;

const buka = (b64) => new Uint8Array(inflateSync(Buffer.from(b64, 'base64')));
// Bentuk yang sama dengan hasil loadFactors() di browser.
function muat(kode) {
  const doc = JSON.parse(readFileSync(new URL(`${kode}.json`, FOLDER), 'utf8'));
  return {
    ...doc,
    faktor: doc.faktor.map((f) => (f.status === 'ok' ? { ...f, cells: buka(f.data), data: undefined } : f)),
    hazardCells: buka(doc.bahaya.data.longsor),
    inside: buka(doc.grid.topeng),
  };
}
const mentah = (kode) => JSON.parse(readFileSync(new URL(`${kode}.json`, FOLDER), 'utf8'));

// Ringkasan buatan di sekeliling angka kelas bahaya dari berkas faktor (lihat kepala berkas).
function ringkasan(data, ubah = {}) {
  const k = Object.fromEntries(data.bahaya.kelas.longsor.map((item) => [item.id, item]));
  const { grid } = data;
  const kotak = [grid.barat, grid.selatan, grid.timur, grid.utara];
  return {
    wilayah: { kode: data.kode, nama: data.nama, provinsi: { kode: data.kode.slice(0, 2), nama: data.provinsi }, luas_km2: data.batas.luas_geodesik_km2, bagian: data.batas.bagian, bbox: kotak },
    bahaya: {
      id: 'longsor',
      status: 'ada',
      resolusi_m: 550,
      resolusi_derajat: 0.005,
      kelas: ['rendah', 'sedang', 'tinggi'].map((id) => ({ id, luas_km2: k[id].km2, persen_wilayah: k[id].persen })),
      berkelas_km2: k.rendah.km2 + k.sedang.km2 + k.tinggi.km2,
      berkelas_persen: 100 - k.tanpa_kelas.persen,
      tanpa_kelas_km2: k.tanpa_kelas.km2,
      tanpa_kelas_persen: k.tanpa_kelas.persen,
      petak_tinggi: k.tinggi.km2 > 0 ? { terluas_km2: k.tinggi.km2 / 2, persen_kelas: 50, jumlah_bagian: 7, bbox: kotak } : null,
    },
    riwayat: { status: 'kosong', jumlah: 0 },
    titik_pantau: { jumlah: 0 },
    indikasi: { status: 'tidak_tersedia', alasan: 'Run belum ada pada data uji ini.' },
    ...ubah,
  };
}

const id1 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
const id2 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
// Angka seperti dibacakan, dihitung ulang di sini: persen satu desimal; luas satu
// desimal, dua desimal di bawah 10 km².
const persen = (v, sebagian = true) => (v > 0 && v < 0.05 ? 'kurang dari 0,1' : sebagian && v >= 99.95 ? 'lebih dari 99,9' : id1.format(v));
const luas = (v) => (v > 0 && v < 0.005 ? 'kurang dari 0,01' : (v !== 0 && Math.abs(v) < 10 ? id2 : id1).format(v));
const terluas = (kelas, ukur = (k) => k.km2) => kelas.reduce((a, b) => (ukur(b) > ukur(a) ? b : a));
const adegan = (scenes, id) => scenes.find((scene) => scene.id === id);
const cerita = (kode, ubah = {}) => {
  const data = muat(kode);
  return buildScenes({ summary: ringkasan(data), records: [], terrain: true, medan: null, faktor: data, ...ubah });
};

const tersedia = WILAYAH.filter((kode) => existsSync(new URL(`${kode}.json`, FOLDER)));
const lewati = tersedia.length < WILAYAH.length ? `berkas faktor belum diolah untuk ${WILAYAH.filter((kode) => !tersedia.includes(kode)).join(', ')}` : false;

describe('adegan faktor: urutan cerita', { skip: lewati }, () => {
  test('lima parameter sesudah bagian terluas, irisan sesudah medan, sisanya tetap', () => {
    for (const kode of WILAYAH) {
      assert.deepEqual(
        cerita(kode).map((scene) => scene.id),
        ['pembuka', 'sebaran', 'petak', ...PARAMETER, 'medan', 'faktor-irisan', 'catatan', 'indikasi', 'penutup'],
        kode,
      );
    }
  });

  test('tanpa adegan medan, irisan langsung sesudah parameter terakhir', () => {
    assert.deepEqual(
      cerita('13.71', { terrain: false }).map((scene) => scene.id),
      ['pembuka', 'sebaran', 'petak', ...PARAMETER, 'faktor-irisan', 'catatan', 'indikasi', 'penutup'],
    );
  });

  test('dengan pembanding yang faktornya ada: pertanyaan pembuka, perbandingan sebelum indikasi, lalu perbandingan faktor', () => {
    const [a, b] = [muat('32.04'), muat('32.73')];
    const scenes = buildScenes({ summary: ringkasan(a), compare: ringkasan(b), records: [], terrain: true, faktor: a, faktorBanding: b });
    assert.deepEqual(
      scenes.map((scene) => scene.id),
      ['faktor-tanya', 'pembuka', 'sebaran', 'petak', ...PARAMETER, 'medan', 'faktor-irisan', 'catatan', 'banding', 'faktor-banding', 'indikasi', 'penutup'],
    );
    // Pembanding tanpa berkas faktor: tidak ada pertanyaan dan perbandingan faktor, tetapi urutan cerita faktor tetap dipakai.
    const tanpa = buildScenes({ summary: ringkasan(a), compare: ringkasan(b), records: [], terrain: true, faktor: a });
    assert.deepEqual(
      tanpa.map((scene) => scene.id),
      ['pembuka', 'sebaran', 'petak', ...PARAMETER, 'medan', 'faktor-irisan', 'catatan', 'banding', 'indikasi', 'penutup'],
    );
    // Berkas pembanding milik wilayah lain tidak pernah dipakai.
    const salah = buildScenes({ summary: ringkasan(a), compare: ringkasan(b), records: [], terrain: true, faktor: a, faktorBanding: muat('13.71') });
    assert.equal(adegan(salah, 'faktor-tanya'), undefined);
    assert.equal(adegan(salah, 'faktor-banding'), undefined);
  });

  test('tanpa berkas faktor cerita persis seperti sebelumnya, juga urutan indikasi dan perbandingan', () => {
    const [a, b] = [muat('32.04'), muat('32.73')];
    const lama = ['pembuka', 'sebaran', 'petak', 'medan', 'catatan', 'indikasi', 'banding', 'penutup'];
    const tanpa = buildScenes({ summary: ringkasan(a), compare: ringkasan(b), records: [], terrain: true });
    assert.deepEqual(tanpa.map((scene) => scene.id), lama);
    assert.deepEqual(buildScenes({ summary: ringkasan(a), compare: ringkasan(b), records: [], terrain: true, faktor: null, faktorBanding: null }), tanpa);
    // Berkas untuk wilayah lain diperlakukan seperti tidak ada, dan tidak ada adegan yang membawa kunci faktor.
    const salah = buildScenes({ summary: ringkasan(a), compare: ringkasan(b), records: [], terrain: true, faktor: muat('13.71') });
    assert.deepEqual(salah.map((scene) => scene.id), lama);
    assert.ok(tanpa.every((scene) => scene.legend === undefined && scene.faktor === undefined));
    // Kalimat adegan lama tidak berubah oleh hadirnya berkas faktor, kecuali satu kalimat sumber di penutup.
    const dengan = buildScenes({ summary: ringkasan(a), records: [], terrain: true, faktor: a });
    const polos = buildScenes({ summary: ringkasan(a), records: [], terrain: true });
    for (const scene of polos) {
      const kini = adegan(dengan, scene.id).beats.map((beat) => beat.text);
      const dulu = scene.beats.map((beat) => beat.text);
      assert.deepEqual(scene.id === 'penutup' ? kini.slice(0, -1) : kini, dulu, scene.id);
    }
    assert.match(adegan(dengan, 'penutup').beats.at(-1).text, /^Lima faktor fisik dalam cerita ini diolah SIGAP dari Satu Peta BIG, SoilGrids ISRIC, dan elevasi SRTM pada batas wilayah yang sama\.$/);
  });

  test('cerita banjir tidak memuat adegan faktor longsor', () => {
    const data = muat('13.71');
    const banjir = ringkasan(data);
    banjir.bahaya.id = 'banjir';
    banjir.riwayat = { status: 'tanpa_inventaris' };
    const scenes = buildScenes({ summary: banjir, records: [], terrain: false, faktor: data });
    assert.equal(scenes.some((scene) => scene.id.startsWith('faktor-')), false);
    assert.deepEqual(factorScenes(data, { summary: banjir }), []);
  });

  test('parameter yang gagal diolah tidak punya adegan; tanpa lereng tidak ada irisan', () => {
    const data = muat('32.73');
    const gagal = (ids) => ({ ...data, faktor: data.faktor.map((f) => (ids.includes(f.id) ? { id: f.id, nama: f.nama, jenis: f.jenis, status: 'gagal', sebab: 'uji', sumber: f.sumber } : f)) });
    const tanpaLahan = factorScenes(gagal(['lahan']), { summary: ringkasan(data) }).map((scene) => scene.id);
    assert.deepEqual(tanpaLahan, ['faktor-hujan', 'faktor-geologi', 'faktor-tanah', 'faktor-lereng', 'faktor-irisan']);
    const scenes = buildScenes({ summary: ringkasan(data), records: [], faktor: gagal(['lereng', 'hujan']) });
    assert.deepEqual(scenes.map((scene) => scene.id).filter((id) => id.startsWith('faktor-')), ['faktor-lahan', 'faktor-geologi', 'faktor-tanah']);
    assert.match(adegan(scenes, 'faktor-lahan').beats[0].text, /^Berikutnya, tiga faktor fisik /);
    assert.match(adegan(scenes, 'penutup').beats.at(-1).text, /^Tiga faktor fisik dalam cerita ini diolah SIGAP dari Satu Peta BIG dan SoilGrids ISRIC /);
    // Semua parameter gagal: cerita seperti tanpa berkas faktor.
    const kosong = buildScenes({ summary: ringkasan(data), records: [], faktor: gagal(['hujan', 'lahan', 'geologi', 'tanah', 'lereng']) });
    assert.deepEqual(kosong, buildScenes({ summary: ringkasan(data), records: [] }));
  });

  test('penyisip tidak bergantung pada adegan yang kebetulan ada', () => {
    const dasar = [{ id: 'pembuka' }, { id: 'indikasi' }, { id: 'banding' }, { id: 'penutup', text: 'Akhir.' }];
    const hasil = insertFactorScenes(dasar, { parameter: [{ id: 'p1' }, { id: 'p2' }], overlay: { id: 'faktor-irisan' }, closing: 'Sumber.' });
    assert.deepEqual(hasil.map((scene) => scene.id), ['pembuka', 'p1', 'p2', 'faktor-irisan', 'banding', 'indikasi', 'penutup']);
    assert.equal(hasil.at(-1).text, 'Akhir. Sumber.');
    assert.equal(insertFactorScenes(dasar, {}), dasar);
  });
});

describe('adegan faktor: angka di kalimat sama dengan berkasnya', { skip: lewati }, () => {
  const AWAL = /([\d.,]+) kilometer persegi atau ((?:lebih dari |kurang dari )?[\d.,]+) persen wilayah/;
  const SILANG = /: ((?:lebih dari |kurang dari )?[\d.,]+) persen dari kelas tinggi itu, sedangkan di seluruh wilayah bagiannya ((?:lebih dari |kurang dari )?[\d.,]+) persen\.$/;

  for (const kode of WILAYAH) {
    test(`kelas terluas dan bagiannya di kelas bahaya tinggi (${kode})`, () => {
      const doc = mentah(kode);
      const tinggi = doc.bahaya.kelas.longsor.find((k) => k.id === 'tinggi');
      const scenes = cerita(kode);
      for (const f of doc.faktor) {
        const scene = adegan(scenes, `faktor-${f.id}`);
        const beats = scene.beats.map((beat) => beat.text);
        // Kalimat pembuka faktor hanya ada di adegan parameter pertama.
        const awal = beats.find((text) => / persen wilayah/.test(text) && !text.startsWith('Lereng di atas'));
        const top = terluas(f.kelas);
        const [, km, bagian] = AWAL.exec(awal);
        assert.equal(km, luas(top.km2), `${kode} ${f.id}: luas kelas terluas`);
        assert.equal(bagian, persen(top.persen, f.kelas.length > 1 || f.tanpa_data.km2 > 0), `${kode} ${f.id}: bagian kelas terluas`);
        if (f.id === 'lereng') continue;
        const silang = beats.find((text) => SILANG.test(text));
        if (!(tinggi.km2 > 0)) {
          assert.equal(silang, undefined);
          continue;
        }
        const diTinggi = terluas(f.kelas, (k) => k.silang[0]);
        const [, dariTinggi, dariWilayah] = SILANG.exec(silang);
        assert.equal(dariTinggi, persen((100 * diTinggi.silang[0]) / tinggi.km2), `${kode} ${f.id}: bagian dari kelas tinggi`);
        assert.equal(dariWilayah, persen(diTinggi.persen), `${kode} ${f.id}: bagian dari wilayah`);
        assert.match(silang, diTinggi.kode === top.kode ? /yang terluas juga / : /yang terluas adalah /);
      }
    });

    test(`lereng di atas 30% dan irisannya dengan kelas bahaya tinggi (${kode})`, () => {
      const doc = mentah(kode);
      const tinggi = doc.bahaya.kelas.longsor.find((k) => k.id === 'tinggi');
      const curam = doc.faktor.find((f) => f.id === 'lereng').kelas.filter((k) => k.kode >= 4);
      const [km, bagian, diTinggi] = [curam.reduce((n, k) => n + k.km2, 0), curam.reduce((n, k) => n + k.persen, 0), curam.reduce((n, k) => n + k.silang[0], 0)];
      const scenes = cerita(kode);
      assert.equal(adegan(scenes, 'faktor-lereng').beats[1].text, `Lereng di atas 30 persen mencakup ${luas(km)} kilometer persegi atau ${persen(bagian)} persen wilayah.`);
      const irisan = adegan(scenes, 'faktor-irisan');
      assert.equal(
        irisan.beats[1].text,
        `${persen((100 * diTinggi) / tinggi.km2)} persen dari kelas tinggi itu, atau ${luas(diTinggi)} kilometer persegi, berada pada lereng di atas 30 persen. Sebaliknya, dari seluruh lereng di atas 30 persen, ${persen((100 * diTinggi) / km)} persen masuk kelas tinggi.`,
      );
      assert.equal(irisan.figure.value, `${persen((100 * diTinggi) / tinggi.km2)}%`);
      assert.equal(irisan.faktor, 'lereng');
      assert.equal(irisan.garisTinggi, true);
      assert.match(irisan.beats.at(-1).text, new RegExp(`grid analisis bersel sekitar ${Math.round((doc.grid.sel_m[0] + doc.grid.sel_m[1]) / 2)} meter, bukan bukti`));
    });
  }

  test('kelas hujan dibacakan dalam milimeter tanpa menyebut tahunan; lereng dalam persen', () => {
    const scenes = cerita('32.04');
    const hujan = adegan(scenes, 'faktor-hujan').text;
    assert.match(hujan, /Yang terluas, 2\.000 sampai 2\.500 milimeter, mencakup /);
    assert.match(hujan, /tidak disebut hujan tahunan/);
    assert.doesNotMatch(hujan.replace('tidak disebut hujan tahunan', ''), /tahun/i);
    const lereng = adegan(scenes, 'faktor-lereng').text;
    assert.match(lereng, /adalah lereng di bawah 8 persen, /);
    assert.match(lereng, /lereng 100 persen sama dengan 45 derajat/);
    assert.match(lereng, /berpiksel sekitar 38 meter/);
  });

  test('geologi: simbol satuan lebih dulu, nama disebut sebagai atribut layanan, dan catatan mutu Ql hanya bila satuan itu disebut', () => {
    const bandung = adegan(cerita('32.04'), 'faktor-geologi');
    assert.match(bandung.beats[0].text, /adalah satuan Ql, .* persen wilayah, yang oleh atribut layanan dinamai Batugamping Terumbu\.$/);
    assert.match(bandung.text, /Nama satuan mengikuti atribut layanan/);
    assert.match(bandung.beats.at(-1).text, /^Contohnya satuan Ql: layanan menamainya Batugamping Terumbu, .* SIGAP belum mencocokkannya dengan lembar peta aslinya\.$/);
    // Kota Bandung: satuan terluas bukan Ql, jadi contoh itu tidak dibacakan.
    assert.doesNotMatch(adegan(cerita('32.73'), 'faktor-geologi').text, /Contohnya satuan Ql/);
    assert.doesNotMatch(adegan(cerita('13.71'), 'faktor-geologi').text, /cekungan Bandung/);
  });

  test('pertanyaan pembuka dan perbandingan faktor memakai angka kedua wilayah', () => {
    const [a, b] = [muat('32.04'), muat('32.73')];
    const [ra, rb] = [ringkasan(a), ringkasan(b)];
    const scenes = buildScenes({ summary: ra, compare: rb, records: [], faktor: a, faktorBanding: b });
    const tanya = adegan(scenes, 'faktor-tanya');
    const tinggi = (r) => r.bahaya.kelas.find((k) => k.id === 'tinggi').persen_wilayah;
    assert.equal(tanya.title, 'Dua wilayah bertetangga');
    assert.match(tanya.beats[0].text, /^Kalau kita melihat Bandung dari atas, wilayah yang berdekatan ternyata bisa punya karakter bahaya longsor yang berbeda\.$/);
    assert.equal(tanya.beats[1].text, 'Seberapa besar bedanya antara Kabupaten Bandung dan Kota Bandung?');
    assert.equal(tanya.beats[2].text, `Menurut peta InaRISK BNPB yang diolah SIGAP, kelas bahaya longsor tinggi mencakup ${persen(tinggi(ra))} persen Kabupaten Bandung dan ${persen(tinggi(rb))} persen Kota Bandung.`);
    assert.ok(tanya.beats.every((beat) => beat.view === 'provinsi'));
    // Angka yang sama dibacakan lagi di adegan pembuka dan perbandingan.
    assert.match(adegan(scenes, 'pembuka').text, new RegExp(`^.*${persen(tinggi(ra)).replace('.', '\\.')} persen luas Kabupaten Bandung`));
    assert.match(adegan(scenes, 'banding').text, new RegExp(`atau ${persen(tinggi(rb)).replace('.', '\\.')} persen wilayahnya`));

    const curam = (doc) => doc.faktor.find((f) => f.id === 'lereng').kelas.filter((k) => k.kode >= 4).reduce((n, k) => n + k.persen, 0);
    const [da, db] = [mentah('32.04'), mentah('32.73')];
    const banding = adegan(scenes, 'faktor-banding').beats.map((beat) => beat.text);
    assert.equal(banding[1], `Lereng di atas 30 persen mencakup ${persen(curam(da))} persen Kabupaten Bandung dan ${persen(curam(db))} persen Kota Bandung.`);
    assert.equal(banding[2], `Nilai tengah ketinggian Kabupaten Bandung ${new Intl.NumberFormat('id-ID').format(da.medan.elevasi_m.median)} meter, dan Kota Bandung ${new Intl.NumberFormat('id-ID').format(db.medan.elevasi_m.median)} meter di atas permukaan laut.`);
    const lahan = (doc) => terluas(doc.faktor.find((f) => f.id === 'lahan').kelas);
    assert.ok(banding[3].includes(`${persen(lahan(da).persen)} persen wilayahnya; di Kota Bandung, `) && banding[3].endsWith(`${persen(lahan(db).persen)} persen.`), banding[3]);

    // Pasangan di luar Bandung Raya tidak disebut berdekatan dan tidak menyebut Bandung dari atas.
    const p = muat('13.71');
    const jauh = adegan(buildScenes({ summary: ringkasan(p), compare: ra, records: [], faktor: p, faktorBanding: a }), 'faktor-tanya');
    assert.equal(jauh.title, 'Dua wilayah, satu pertanyaan');
    assert.equal(jauh.beats[0].text, 'Dua wilayah bisa punya karakter bahaya longsor yang berbeda.');
    assert.doesNotMatch(jauh.text, /berdekatan|dari atas/);
  });
});

describe('adegan faktor: batas tafsir, kunci warna, dan rekaman', { skip: lewati }, () => {
  test('tidak ada kata sebab-akibat, dan nama wilayah lain tidak pernah muncul', () => {
    const nama = Object.fromEntries(WILAYAH.map((kode) => [kode, mentah(kode).nama]));
    for (const kode of WILAYAH) {
      const baru = cerita(kode).filter((scene) => scene.id.startsWith('faktor-'));
      assert.equal(baru.length, 6);
      for (const scene of baru) {
        for (const beat of scene.beats) {
          assert.doesNotMatch(beat.text, SEBAB, `${kode} ${scene.id}: ${beat.text}`);
          for (const [lain, sebutan] of Object.entries(nama)) {
            if (lain !== kode) assert.equal(beat.text.includes(sebutan), false, `${kode} ${scene.id} menyebut ${sebutan}: ${beat.text}`);
          }
          // Satu ketukan muat untuk satu ucapan suara browser (±15 detik).
          assert.ok(beat.text.length <= 240, `${scene.id}: ${beat.text.length} huruf`);
        }
        // Tiap adegan punya narasi yang cukup untuk dibaca sendiri.
        assert.ok(scene.text.length > 60, scene.id);
        assert.ok(scene.beats.length >= 3 && scene.beats.length <= 5, `${scene.id}: ${scene.beats.length} ketukan`);
      }
    }
    // Kalimat dua wilayah juga tanpa sebab-akibat.
    const [a, b] = [muat('32.04'), muat('32.73')];
    for (const scene of buildScenes({ summary: ringkasan(a), compare: ringkasan(b), records: [], faktor: a, faktorBanding: b }).filter((item) => BARU.includes(item.id))) {
      for (const beat of scene.beats) assert.doesNotMatch(beat.text, SEBAB, beat.text);
    }
  });

  test('adegan faktor menyembunyikan kelas bahaya, menunjuk faktornya, dan membawa kunci warnanya sendiri', () => {
    for (const kode of WILAYAH) {
      const data = muat(kode);
      for (const scene of cerita(kode).filter((item) => item.id.startsWith('faktor-'))) {
        assert.deepEqual(scene.stage, { classIds: [], showRecords: false, showPoints: false }, scene.id);
        assert.equal(scene.camera, 'wilayah');
        const factor = factorOf(data, scene.faktor);
        assert.equal(factor.status, 'ok');
        assert.equal(scene.id === 'faktor-irisan' ? 'lereng' : scene.id.replace('faktor-', ''), scene.faktor);
        // Kunci: warna yang sama dengan peta, paling banyak enam baris.
        const peta = new Map(legendRows(factor).map((row) => [row.label, row.color]));
        assert.ok(scene.legend.length >= 1 && scene.legend.length <= STORY_KEY_MAX, `${kode} ${scene.id}: ${scene.legend.length} baris`);
        for (const item of scene.legend) {
          assert.match(item.color, /^#[0-9a-f]{6}$/i);
          if (item !== scene.legend.at(-1) || scene.id !== 'faktor-irisan') assert.equal(peta.get(item.label), item.color, `${scene.id}: ${item.label}`);
        }
        if (scene.id === 'faktor-irisan') assert.deepEqual(scene.legend.at(-1), OUTLINE_KEY);
        else assert.equal(scene.garisTinggi, undefined);
        // Sorotan hanya menunjuk baris yang memang digambar peta.
        const kunci = new Set(legendRows(factor).map((row) => row.key));
        for (const beat of scene.beats) if (beat.faktorSorot !== undefined) assert.ok(kunci.has(beat.faktorSorot), `${scene.id}: ${beat.faktorSorot}`);
        assert.ok(scene.id === 'faktor-irisan' || scene.beats.some((beat) => beat.faktorSorot), `${scene.id} tanpa sorotan`);
      }
    }
    // "Tanpa data" masuk kunci hanya bila lebih dari 1% wilayah.
    const padang = muat('13.71');
    assert.ok(factorOf(padang, 'lahan').tanpa_data.persen > 1);
    assert.equal(storyLegend(factorOf(padang, 'lahan')).at(-1).label, 'Tanpa data');
    assert.ok(factorOf(padang, 'geologi').tanpa_data.persen < 1);
    assert.equal(storyLegend(factorOf(padang, 'geologi')).some((item) => item.label === 'Tanpa data'), false);
    assert.equal(storyLegend(factorOf(padang, 'lahan'), [OUTLINE_KEY]).length, STORY_KEY_MAX);
    assert.equal(STORY_KEY_MAX, 6);
  });

  test('kelas di luar legenda peta tidak disorot', () => {
    // Satuan geologi tersempit dijadikan yang terluas di kelas bahaya tinggi (angka buatan
    // untuk uji ini saja): ia tidak punya warna sendiri di peta, jadi tidak ada yang disorot.
    const data = muat('32.04');
    const geologi = factorOf(data, 'geologi');
    assert.ok(geologi.kelas.length > 8);
    const kecil = geologi.kelas.at(-1);
    const ubah = { ...data, faktor: data.faktor.map((f) => (f.id === 'geologi' ? { ...f, kelas: f.kelas.map((k) => (k === kecil ? { ...k, silang: [9999, 0, 0, 0] } : k)) } : f)) };
    const silang = factorScenes(ubah, { summary: ringkasan(data) }).find((scene) => scene.id === 'faktor-geologi').beats.find((beat) => beat.text.startsWith('Di kelas bahaya longsor tinggi'));
    assert.ok(silang.text.includes(`satuan ${kecil.simbol}`), silang.text);
    assert.equal(silang.faktorSorot, undefined);
    assert.equal(legendRows(geologi).some((row) => row.key === `k${kecil.kode}`), false);
  });

  test('adegan baru tidak pernah mendapat rekaman tentang hal lain', () => {
    const panduan = new Set(Object.keys(recordings).filter((nama) => nama.startsWith('panduan-')).map((nama) => nama.replace('panduan-', '')));
    for (const id of BARU) assert.equal(panduan.has(id), false, `id adegan ${id} sama dengan kunci panduan`);
    const [a, b] = [muat('32.04'), muat('32.73')];
    const daftar = [...WILAYAH.map((kode) => cerita(kode)), buildScenes({ summary: ringkasan(a), compare: ringkasan(b), records: [], terrain: true, faktor: a, faktorBanding: b })];
    for (const scenes of daftar) {
      for (const scene of scenes.filter((item) => BARU.includes(item.id))) {
        scene.beats.forEach((beat, i) => assert.equal(recordingFor(scene, i), null, `${scene.id} ketukan ${i}: ${beat.text}`));
      }
      // Kalimat sumber di penutup juga tanpa rekaman; kalimat penutup yang lama tetap mendapat rekamannya.
      const penutup = adegan(scenes, 'penutup');
      assert.equal(recordingFor(penutup, penutup.beats.length - 1), null);
      assert.equal(recordingFor(penutup, 2).text, 'Untuk keadaan terkini, ikuti peringatan resmi BMKG, PVMBG, dan BPBD setempat.');
      // Waktu takarir dan waktu rekaman tetap bisa disusun untuk seluruh cerita.
      const waktu = recordedScenes(scenes);
      assert.equal(waktu.length, scenes.length);
      assert.ok(storySubtitles(waktu).includes('faktor fisik'));
    }
    // Adegan lama di cerita yang sama tetap mendapat panduannya (urutan baru tidak menggesernya).
    const scenes = cerita('32.04');
    assert.equal(recordingFor(adegan(scenes, 'petak'), 0).text, recordings['panduan-petak'].text);
    assert.equal(recordingFor(adegan(scenes, 'catatan'), 0).text, recordings['panduan-catatan'].text);
    assert.equal(recordingFor(adegan(scenes, 'indikasi'), 0).text, recordings['cerita-indikasi-kosong'].text);
  });
});
