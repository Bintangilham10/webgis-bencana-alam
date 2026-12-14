// Uji unit pembanding build (scripts/build-tayang.mjs): nama berkas dibaca dari halaman
// depan, dan dua build dianggap sama hanya bila semua namanya sama. Jalankan di e2e/:
// npm run test:skrip. Nama berkas di sini buatan.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { assetKey, assetNames, compareAssets, datedPage, wibTime } from './build-tayang.mjs';

const halaman = (names) => `<!doctype html><html><head>${names.map((name) => (name.endsWith('.css') ? `<link rel="stylesheet" href="/assets/${name}">` : `<script type="module" src="/assets/${name}"></script>`)).join('')}</head></html>`;
const LAMA = ['main-AAAAAAAA.js', 'main-BBBBBBBB.css', 'analisis-wilayah-CCCCCCCC.js', 'relief-colors-DDDD_D-D.js'];
const BARU = ['main-EEEEEEEE.js', 'main-BBBBBBBB.css', 'analisis-wilayah-FFFFFFFF.js', 'relief-colors-DDDD_D-D.js'];

describe('build yang tayang dibandingkan dengan build lokal', () => {
  test('nama berkas JS dan CSS dibaca dari halaman, terurut dan tanpa ulangan', () => {
    const html = `${halaman(LAMA)}<link rel="modulepreload" href="/assets/main-AAAAAAAA.js"><img src="/images/foto.webp"><link href="/assets/huruf-GGGGGGGG.woff2">`;
    assert.deepEqual(assetNames(html), ['analisis-wilayah-CCCCCCCC.js', 'main-AAAAAAAA.js', 'main-BBBBBBBB.css', 'relief-colors-DDDD_D-D.js']);
    assert.deepEqual(assetNames(''), []);
    assert.deepEqual(assetNames(null), []);
  });

  test('bagian nama tanpa hash dipakai untuk memasangkan berkas yang sama', () => {
    assert.equal(assetKey('main-CjEJKPxt.js'), 'main.js');
    assert.equal(assetKey('main-C7SnazZT.css'), 'main.css');
    assert.equal(assetKey('analisis-wilayah-CUVu6A2Y.js'), 'analisis-wilayah.js');
    assert.equal(assetKey('relief-colors-DDDD_D-D.js'), 'relief-colors.js');
  });

  test('build yang sama: semua nama sama; satu hash berbeda saja sudah berarti build lain', () => {
    assert.deepEqual(compareAssets(LAMA, [...LAMA].reverse()), { same: true, differing: [], total: 4 });
    const beda = compareAssets(LAMA, BARU);
    assert.equal(beda.same, false);
    assert.deepEqual(beda.differing, [
      { berkas: 'analisis-wilayah.js', tayang: 'analisis-wilayah-CCCCCCCC.js', lokal: 'analisis-wilayah-FFFFFFFF.js' },
      { berkas: 'main.js', tayang: 'main-AAAAAAAA.js', lokal: 'main-EEEEEEEE.js' },
    ]);
  });

  test('berkas yang hanya ada di satu sisi juga berarti build lain; dua daftar kosong bukan "sama"', () => {
    const kurang = compareAssets(LAMA.slice(0, 3), LAMA);
    assert.equal(kurang.same, false);
    assert.deepEqual(kurang.differing, [{ berkas: 'relief-colors.js', tayang: null, lokal: 'relief-colors-DDDD_D-D.js' }]);
    assert.equal(compareAssets([], []).same, false);
  });

  test('waktu build ditulis dalam WIB', () => {
    assert.equal(wibTime('2026-12-13T17:15:16.000Z'), '14 Des, 00.15 WIB');
    assert.equal(wibTime(null), 'waktu tidak diketahui');
    // Server yang tidak menyebut waktu halamannya: keterangannya dilewati, bukan ditulis "tidak diketahui".
    assert.equal(datedPage('2026-12-13T17:15:16.000Z'), ', halaman bertanggal 14 Des, 00.15 WIB');
    assert.equal(datedPage(null), '');
  });
});
