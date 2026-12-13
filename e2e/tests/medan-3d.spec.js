import { expect, test } from '@playwright/test';
import { openMap, openTab, saveResult } from './helpers.js';

// Tampilan medan 3D (web/src/features/terrain.js dan web/src/map3d/): mode kedua
// peta yang menggambar ulang isi peta 2D di atas relief dengan MapLibre.
//
// Ubin peta rawan InaRISK dijawab di sini dengan gambar buatan, jadi uji ini tidak
// bergantung pada server BNPB dan tidak membebaninya. Yang diperiksa adalah bentuk
// permintaan ubinnya dan bahwa adegan selesai memuat, bukan isi peta rawannya.

const READY = '.map3d[data-state="siap"]';
const SLOW = { timeout: 60_000 };
// PNG 1×1 piksel transparan.
const BLANK_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

// Galat JavaScript yang tidak tertangkap. Galat sumber data luar (mis. CEWS BMKG
// menolak) dicatat aplikasi di konsol dan bukan urusan uji ini.
function watchCrashes(page) {
  const crashes = [];
  page.on('pageerror', (error) => crashes.push(error.message));
  return crashes;
}

async function open3d(page) {
  await page.locator('[data-tool="terrain"]').click();
  await expect(page.locator('#map')).toHaveClass(/is-3d/, SLOW);
  await expect(page.locator(READY)).toBeVisible(SLOW);
}

test.describe('tampilan medan 3D', () => {
  // Bertanda lintas-browser: dijalankan juga di Edge, Firefox, WebKit, dan layar HP.
  test('tombol 3D membuka medan dengan penanda yang sama, lalu kembali ke peta 2D @lintas-browser', async ({ page }) => {
    const crashes = watchCrashes(page);
    await openMap(page);
    const volcanoes = await page.locator('.leaflet-marker-pane .volcano-icon').count();
    expect(volcanoes).toBeGreaterThan(0);
    const legendCount = await page.locator('.map-legend__count').textContent();
    const reliefLegend = page.locator('.map-legend .legend-block', { hasText: 'Warna elevasi (medan 3D)' });
    await expect(reliefLegend).toHaveCount(0);

    const started = Date.now();
    await open3d(page);
    const openMs = Date.now() - started;
    await expect(page.locator('.map3d canvas')).toBeVisible();
    await expect(page.locator('[data-tool="terrain"]')).toHaveAttribute('aria-pressed', 'true');
    // Setiap penanda gunung api di peta 2D punya salinannya di medan.
    await expect(page.locator('.map3d-marker .volcano-icon')).toHaveCount(volcanoes);
    // Elevasi terbaca dari model medan; skala batang peta 2D tidak berlaku di sini.
    const readout = page.locator('.map3d-readout');
    await expect(readout).toContainText('m dpl', SLOW);
    await expect(page.locator('.leaflet-control-scale')).toBeHidden();
    // Dari jauh (seluruh Indonesia) relief diperbesar otomatis jauh di atas 1,5×,
    // dan angkanya selalu tertulis.
    await expect(readout).toContainText(/relief (diperbesar )?(10|15|20)×/i);
    // Peta dasar kanvas diwarnai menurut elevasi; legenda menerangkannya dengan dua
    // skala (darat dan laut) tanpa menambah hitungan lapisan.
    await expect(reliefLegend).toHaveCount(1);
    await expect(reliefLegend.locator('.legend-ramp')).toHaveCount(2);
    await expect(reliefLegend).toContainText('bukan tingkat bahaya');
    await expect(reliefLegend.locator('[data-legend-live="relief"]')).toHaveText(/^(10|15|20)×$/);
    await expect(page.locator('.map-legend__count')).toHaveText(legendCount);

    await page.locator('[data-tool="terrain"]').click();
    await expect(page.locator('#map')).not.toHaveClass(/is-3d/);
    await expect(page.locator('.map3d canvas')).toHaveCount(0);
    await expect(page.locator('.leaflet-control-scale')).toBeVisible();
    await expect(reliefLegend).toHaveCount(0);
    await expect(page.locator('.leaflet-marker-pane .volcano-icon')).toHaveCount(volcanoes);

    saveResult(`medan-3d-${test.info().project.name}`, { gunung_api: volcanoes, buka_ms: openMs, galat: crashes });
    expect(crashes).toEqual([]);
  });

  test('peta rawan diminta sebagai ubin 512 px, dan lapisan satelit ditandai hanya 2D', async ({ page }) => {
    const crashes = watchCrashes(page);
    const requests = [];
    await page.route(/gis\.bnpb\.go\.id/, (route) => {
      const url = route.request().url();
      requests.push(url);
      const headers = { 'access-control-allow-origin': '*' };
      if (/f=image/.test(url)) return route.fulfill({ status: 200, contentType: 'image/png', headers, body: BLANK_PNG });
      return route.fulfill({ status: 200, contentType: 'application/json', headers, body: '{}' });
    });
    await openMap(page);
    await openTab(page, 'Lapisan');
    await page.locator('#feature-tab-longsor').click();
    await page.locator('#feature-panel-longsor .switch-row', { hasText: 'Zona rawan tanah longsor' }).click();
    await open3d(page);

    // Ubin: kotak batas Web Mercator empat angka, 512 px, dengan aturan warna kelas bahaya.
    const tile = /INDEKS_BAHAYA_TANAHLONGSOR\/ImageServer\/exportImage\?bbox=(-?[\d.]+,){3}-?[\d.]+&bboxSR=3857&imageSR=3857&size=512,512&format=png32&f=image&renderingRule=/;
    await expect.poll(() => requests.filter((url) => tile.test(url)).length, SLOW).toBeGreaterThan(0);

    // Hujan satelit dan awan digambar di kanvas peta 2D; barisnya diredupkan selama 3D.
    await page.locator('#feature-tab-hujan').click();
    const flat = page.locator('#feature-panel-hujan .switch-list li.is-2d-only .switch-label');
    await expect(flat).toHaveText(['Hujan terkini dari satelit', 'Citra awan Himawari-9']);
    await expect(page.locator('.panel-note--3d')).toBeVisible();

    await page.locator('[data-tool="terrain"]').click();
    await expect(page.locator('.switch-list li.is-2d-only')).toHaveCount(0);
    await expect(page.locator('.panel-note--3d')).toBeHidden();
    expect(crashes).toEqual([]);
  });

  test('pembesaran relief: otomatis menurut jarak pandang, atau nilai tetap dari tombolnya', async ({ page }) => {
    const crashes = watchCrashes(page);
    await openMap(page);
    await open3d(page);
    const readout = page.locator('.map3d-readout');
    const button = page.locator('[data-tool="relief"]');
    await expect(readout).toContainText('(otomatis)');
    await expect(button).toHaveAttribute('title', /otomatis menurut jarak pandang/);

    // Tombolnya bergantian: otomatis, 1×, 1,5×, 2×, lalu kembali otomatis.
    for (const fixed of ['1×', '1,5×', '2×']) {
      await button.click();
      await expect(button).toHaveText(fixed);
      await expect(readout).toContainText(`Relief diperbesar ${fixed} ·`);
      await expect(readout).not.toContainText('(otomatis)');
    }
    await button.click();
    await expect(readout).toContainText('(otomatis)');

    // Mendekat ke satu tempat: pembesaran otomatis turun ke 1,5×, juga di legenda.
    await page.locator('#search input').fill('Kaliurang Sleman');
    await page.locator('#search input').press('Enter');
    await page.locator('.search-result').first().click();
    await expect(readout).toContainText('Relief diperbesar 1,5× (otomatis)', SLOW);
    await expect(page.locator('.map-legend [data-legend-live="relief"]')).toHaveText('1,5×');
    expect(crashes).toEqual([]);
  });

  test('popup gempa dari daftar tampil di atas medan dan ditutup dari sana', async ({ page }) => {
    const crashes = watchCrashes(page);
    await openMap(page);
    const rows = page.locator('#quake-list .list-row');
    test.skip((await rows.count()) === 0, 'Tidak ada gempa dalam 7 hari terakhir saat uji');
    await open3d(page);

    await rows.first().click();
    const popup = page.locator('.map3d-popup');
    await expect(popup.locator('.popup h3')).toContainText('Gempa M', SLOW);
    // Isi popup Leaflet dipindahkan ke popup medan, bukan disalin.
    await expect(page.locator('.leaflet-popup .leaflet-popup-content')).toHaveCount(0);

    await popup.locator('.maplibregl-popup-close-button').click();
    await expect(popup).toHaveCount(0);
    await expect(page.locator('.leaflet-popup')).toHaveCount(0);
    expect(crashes).toEqual([]);
  });

  test('pilih titik cek risiko bekerja di atas medan', async ({ page }) => {
    const crashes = watchCrashes(page);
    await openMap(page);
    await open3d(page);
    await page.locator('[data-tool="pick"]').click();
    await expect(page.locator('.map-hint:not(.map3d-hint)')).toBeVisible();
    const box = await page.locator('.map3d canvas').boundingBox();
    // Sedikit di kanan tengah, di luar panel samping.
    await page.mouse.click(box.x + box.width * 0.65, box.y + box.height * 0.5);
    await expect(page.locator('#detail-view')).toBeVisible();
    await expect(page.locator('#map')).toHaveClass(/is-3d/);
    expect(crashes).toEqual([]);
  });
});
