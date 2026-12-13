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

test.describe('peringatan hujan BMKG (CEWS) tidak tersedia', () => {
  test('BMKG menolak akses otomatis: keterangan tenang di Ikhtisar, kesegaran data, dan legenda', async ({ page }) => {
    const errors = watchErrors(page);
    await page.route('**/api/rain-warnings**', (route) => route.fulfill(REFUSED));
    await openMap(page);

    const list = page.locator('#rain-warnings');
    await expect(list).toContainText('BMKG sedang menolak akses otomatis ke CEWS');
    await expect(list.locator('a')).toHaveAttribute('href', 'https://cews.bmkg.go.id/');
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
});
