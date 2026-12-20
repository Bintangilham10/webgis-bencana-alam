import { expect, test } from '@playwright/test';
import { openMap, openTab, watchErrors } from './helpers.js';

// Peringatan hujan BMKG (CEWS) yang tidak tersedia. Sejak 7 Des 2026 situs CEWS
// menolak server dan perekam (HTTP 403, halaman pemeriksaan anti-bot), dan server
// menandai jawabannya dengan reason "sumber_menolak" (server/src/sources/bmkg-cews.js).
// Aplikasi harus menampilkannya sebagai keadaan yang tenang, bukan sebagai galat pemuatan.
//
// Kedua rute peringatan hujan dijawab di sini, jadi hasil uji tidak bergantung pada
// apakah BMKG sedang menolak server yang diuji.

const answer = (body) => ({ status: 502, contentType: 'application/json', body: JSON.stringify(body) });
const REFUSED = answer({
  error: 'CEWS BMKG tidak tersedia: BMKG menolak akses otomatis (HTTP 403) dan arsip perekam belum memuat dasarian ini',
  reason: 'sumber_menolak',
});
const DOWN = answer({ error: 'CEWS BMKG tidak dapat dihubungi: timeout' });
const region = { kode: '99.01', nama: 'Kabupaten Uji', provinsi: 'Provinsi Uji', level: 1, level_label: 'Waspada' };
const header = {
  status: 'terbit', published: true, counts: { aman: 0, waspada: 1, siaga: 0, awas: 0 },
  dasarian: { start: '2026-12-11', end: '2026-12-20', num: 2 },
  fetched_at: '2026-12-12T00:00:00Z', source: 'arsip',
};

test.describe('peringatan hujan BMKG (CEWS) tidak tersedia', () => {
  test('BMKG menolak akses otomatis: keterangan tenang di Ikhtisar, kesegaran data, dan legenda', async ({ page }) => {
    const errors = watchErrors(page);
    await page.route('**/api/rain-warnings**', (route) => route.fulfill(REFUSED));
    await openMap(page);

    const list = page.locator('#rain-warnings');
    await expect(list).toContainText('BMKG sedang menolak akses otomatis ke CEWS');
    await expect(list.getByRole('link', { name: 'cews.bmkg.go.id' })).toHaveAttribute('href', 'https://cews.bmkg.go.id/');
    await expect(list.getByRole('link', { name: /Daftar peringatan/ })).toHaveAttribute('href', 'https://www.bmkg.go.id/peringatan-dini/curah-hujan/dasarian');
    await expect(page.locator('#rain-warning-meta')).toHaveText('BMKG · tidak tersedia');

    // Tercatat di rincian kesegaran data, tetapi bilahnya tidak berstatus galat.
    const freshness = page.locator('#freshness');
    await expect(freshness).toHaveAttribute('title', /Peringatan hujan: tidak tersedia \(BMKG menolak akses otomatis\)/);
    await expect(freshness).not.toHaveAttribute('data-state', 'error');
    await expect(freshness).not.toContainText('gagal dimuat');

    // Lapisannya dinyalakan: legenda menyebut alasannya, dan bilahnya tetap bukan galat.
    await openTab(page, 'Lapisan');
    await page.locator('#feature-tab-hujan').click();
    await page.locator('#feature-panel-hujan .switch-row', { hasText: 'Peringatan hujan tinggi BMKG' }).click();
    await expect(page.locator('[data-legend-live="cews"]').first()).toHaveText('Tidak tersedia: BMKG menolak akses otomatis');
    await expect(freshness).not.toHaveAttribute('data-state', 'error');

    expect(errors).toEqual([]);
  });

  test('galat lain pada rute yang sama tetap dilaporkan sebagai gagal dimuat', async ({ page }) => {
    await page.route('**/api/rain-warnings**', (route) => route.fulfill(DOWN));
    await openMap(page);

    await expect(page.locator('#rain-warnings')).toContainText('Peringatan hujan BMKG gagal dimuat');
    const freshness = page.locator('#freshness');
    await expect(freshness).toHaveAttribute('data-state', 'error');
    expect(await freshness.getAttribute('title')).toContain('Peringatan hujan: gagal dimuat');
  });

  test('beranda menghapus angka dan jam lama saat pembaruan gagal @lintas-browser', async ({ page }) => {
    await page.clock.install();
    let failed = false;
    await page.route('**/api/rain-warnings/summary**', (route) => {
      if (failed) return route.fulfill(DOWN);
      return route.fulfill({ json: { ...header, regions: [region] } });
    });
    await page.goto('/');
    const stat = page.locator('[data-stat="rain"]');
    const sync = page.locator('[data-sync="rain"]');
    await expect(stat).toHaveText('1');
    await expect(sync).toContainText('terakhir');
    await expect(page.locator('[data-live="rain"]')).toContainText('arsip SIGAP');
    failed = true;
    await page.clock.fastForward(30 * 60_000 + 100);
    await expect(sync).toHaveText('data belum tersedia');
    await expect(stat).toHaveText('–');
    await expect(page.locator('[data-live="rain"]')).toHaveText('Gagal dimuat');
    await expect(page.locator('#rain-warnings')).not.toContainText(region.nama);
  });

  test('saat akses ditolak, ikhtisar dan peta membuang data lama lalu pulih bersama', async ({ page }) => {
    const errors = watchErrors(page);
    await page.clock.install();
    let refused = false;
    const feature = { type: 'Feature', properties: region, geometry: { type: 'Polygon', coordinates: [[[108, -4], [109, -4], [109, -5], [108, -4]]] } };
    await page.route('**/api/rain-warnings**', (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.get('status') !== '1') return route.fulfill(DOWN);
      if (refused) return route.fulfill({ json: { status: 'tidak_tersedia', reason: 'sumber_menolak' } });
      const payload = url.pathname.endsWith('/summary') ? { regions: [region] } : { type: 'FeatureCollection', features: [feature] };
      return route.fulfill({ json: { ...header, ...payload } });
    });
    await openMap(page);
    const list = page.locator('#rain-warnings');
    await expect(list).toContainText(region.nama);
    await expect(page.locator('#rain-warning-meta')).toContainText('arsip SIGAP');
    await openTab(page, 'Lapisan');
    await page.locator('#feature-tab-hujan').click();
    await page.locator('#feature-panel-hujan .switch-row', { hasText: 'Peringatan hujan tinggi BMKG' }).click();
    // Pane ini dipakai bersama poligon peringatan dini cuaca (CAP) yang menyala sejak
    // awal dan selalu berarsir, jadi yang dihitung hanya poligon tanpa arsiran itu.
    const areas = page.locator('.leaflet-warnings-pane path:not([fill^="url(#cap-hatch"])');
    const legend = page.locator('[data-legend-live="cews"]').first();
    await expect(areas).toHaveCount(1);
    await expect(legend).toContainText('arsip SIGAP');
    refused = true;
    await page.clock.fastForward(30 * 60_000 + 100);
    await expect(legend).toContainText('Tidak tersedia');
    await expect(list).not.toContainText(region.nama);
    await expect(list).toContainText('BMKG sedang menolak');
    await expect(areas).toHaveCount(0);
    refused = false;
    await page.clock.fastForward(30 * 60_000 + 100);
    await expect(list).toContainText(region.nama);
    await expect(areas).toHaveCount(1);
    await expect(legend).toContainText('arsip SIGAP');
    expect(errors).toEqual([]);
  });
});
