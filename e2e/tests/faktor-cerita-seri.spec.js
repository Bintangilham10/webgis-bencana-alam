import { expect, test } from '@playwright/test';
import { pct } from '../../web/src/lib/analisis-wilayah.js';
import { factorOf, legendRows } from '../../web/src/lib/faktor-wilayah.js';
import { watchErrors } from './helpers.js';

// Faktor kerawanan longsor di Cerita Peta dan di Infografis: adegan tiap parameter
// dengan peta dan kunci warnanya sendiri, keterangan yang jujur bila kalimatnya belum
// punya rekaman suara, dan seri faktor (satu halaman per pokok) yang ikut jalur cetak.
// Isi tiap kalimat diperiksa tanpa browser di scripts/cerita-faktor.test.mjs.

const KAB_BANDUNG = '32.04';
const PADANG = '13.71';
const TANPA_FAKTOR = '13.06';
const SERI = ['temuan', 'alur', 'skor', 'faktor-hujan', 'faktor-lahan', 'faktor-geologi', 'faktor-tanah', 'faktor-lereng', 'irisan', 'simpulan'];

const factors = async (page, kode) => (await page.request.get(`/data/faktor/${kode}.json`)).json();
const open = async (page, kode, query = '') => {
  await page.goto(`/?analisis=${kode}&bahaya=longsor${query}`);
  await expect(page.locator('#analysis-view .aw-finding')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-section="faktor"] .fk-tabs, [data-section="faktor"] .aw-state')).toBeVisible({ timeout: 30_000 });
};
const raster = (page) => page.locator('.leaflet-analysis-factor-pane img.fk-raster');
const chapterTitles = (page) => page.locator('.aw-story__steps button').evaluateAll((buttons) => buttons.map((button) => button.title));
const goTo = async (page, title) => {
  const titles = await chapterTitles(page);
  expect(titles, `adegan "${title}" ada di cerita`).toContain(title);
  await page.locator('.aw-story__steps button').nth(titles.indexOf(title)).click();
  await expect(page.locator('.aw-story__title')).toHaveText(title);
};
const dialog = (page) => page.locator('dialog.aw-dialog[open]');
const shownKeys = (page) => dialog(page).locator('.aw-dialog__scaler .aw-sheet').evaluateAll((all) => all.map((sheet) => sheet.dataset.page));
const printedKeys = (page) => page.locator('#aw-print .aw-sheet').evaluateAll((all) => all.map((sheet) => sheet.dataset.page));
const pdfPages = async (page) => ((await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;

test.describe('Faktor longsor di cerita dan infografis', () => {
  test('cerita memuat adegan tiap parameter: petanya berganti, kunci warnanya milik parameter itu', async ({ page }) => {
    const errors = watchErrors(page);
    const data = await factors(page, PADANG);
    await open(page, PADANG);
    await page.locator('[data-action="aw-story"]').click();
    await expect(page.locator('.aw-story__title')).toBeVisible();
    const titles = await chapterTitles(page);
    // Urutan: kelas bahaya dulu, lalu lima parameter, medan, irisan, baru catatan dan penutup.
    const order = ['Curah hujan', 'Penutup lahan', 'Geologi', 'Kelompok tanah', 'Kemiringan lereng', 'Lereng dan kelas bahaya'].map((title) => titles.indexOf(title));
    expect(order.every((at) => at > 0), `adegan faktor ada: ${titles.join(' | ')}`).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(titles.at(-1)).toBe('Cara membaca hasil ini');

    await goTo(page, 'Kemiringan lereng');
    await expect(raster(page)).toHaveCount(1);
    const rows = legendRows(factorOf(data, 'lereng'));
    await expect(page.locator('.aw-story__key li')).toHaveText(rows.slice(0, 6).filter((row) => !row.empty).map((row) => new RegExp(row.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))));
    // Angka di narasi adalah angka berkasnya (bagian kelas terluas dari luas wilayah).
    const top = rows.filter((row) => !row.empty).reduce((a, b) => (b.km2 > a.km2 ? b : a));
    await expect(page.locator('.aw-story__text')).toContainText(pct(top.pct));

    // Adegan lain kembali ke kelas bahaya: lapisan faktor tidak tertinggal.
    await goTo(page, 'Sebaran kelas');
    await expect(raster(page)).toHaveCount(0);
    await goTo(page, 'Lereng dan kelas bahaya');
    await expect(raster(page)).toHaveCount(1);
    await page.locator('[data-story="exit"]').click();
    await expect(raster(page)).toHaveCount(0);
    await expect(page.locator('[data-section="faktor"] .fk-tabs [aria-pressed="true"]')).toHaveText('Kelas bahaya');
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('adegan faktor tidak memutar rekaman tentang hal lain: kalimatnya ditulis belum punya rekaman', async ({ page }) => {
    const audio = [];
    page.on('request', (request) => /\.mp3(\?|$)/.test(request.url()) && audio.push(request.url().split('/').pop()));
    await open(page, PADANG);
    await page.locator('[data-action="aw-story"]').click();
    await expect(page.locator('.aw-story__title')).toBeVisible();
    await goTo(page, 'Geologi');
    const before = audio.length;
    const voice = page.locator('[data-story="voice"]');
    if ((await voice.isEnabled()) && (await voice.getAttribute('aria-pressed')) !== 'true') await voice.click();
    await page.waitForTimeout(1500);
    // Bila perangkat uji bisa memutar rekaman, adegan ini tidak meminta satu pun MP3.
    if ((await voice.isEnabled()) && (await voice.getAttribute('aria-pressed')) === 'true') {
      expect(audio.slice(before)).toEqual([]);
      await expect(page.locator('.aw-story__note')).toContainText(/belum punya rekaman suara|Narasi tampil sebagai teks|Suara/);
    }
    await expect(page.locator('.aw-story__text')).toContainText('atribut layanan');
  });

  test('cerita wilayah tanpa berkas faktor tidak berubah', async ({ page }) => {
    await open(page, TANPA_FAKTOR);
    await page.locator('[data-action="aw-story"]').click();
    await expect(page.locator('.aw-story__title')).toBeVisible();
    const titles = await chapterTitles(page);
    for (const title of ['Curah hujan', 'Penutup lahan', 'Geologi', 'Kelompok tanah', 'Kemiringan lereng', 'Lereng dan kelas bahaya']) expect(titles).not.toContain(title);
  });

  test('infografis: seri faktor sepuluh halaman, tiap halaman muat, dan tercetak sebanyak itu', async ({ page }) => {
    const errors = watchErrors(page);
    for (const kode of [PADANG, KAB_BANDUNG]) {
      const data = await factors(page, kode);
      await open(page, kode);
      await page.locator('[data-action="aw-print"]').click();
      const mode = dialog(page).locator('[data-mode="faktor"]');
      await expect(mode).toBeVisible({ timeout: 30_000 });
      await expect(mode).toHaveAttribute('aria-label', `Seri faktor ${SERI.length} halaman`);
      await mode.click();
      await expect(mode).toHaveAttribute('aria-pressed', 'true');
      expect(await shownKeys(page)).toEqual(SERI);
      expect(await printedKeys(page)).toEqual(SERI);
      // Isi tiap halaman berakhir di atas kakinya.
      const overflow = await dialog(page)
        .locator('.aw-dialog__scaler .aw-sheet .aw-page__body')
        .evaluateAll((bodies) => bodies.map((body) => body.scrollHeight - body.clientHeight));
      expect(Math.max(...overflow), `luapan per halaman: ${overflow.join(', ')}`).toBeLessThanOrEqual(1);
      // Halaman peta: gambar parameter, batas wilayah, skala, dan angka dari berkasnya.
      const slope = dialog(page).locator('.aw-sheet[data-page="faktor-lereng"]');
      await expect(slope.locator('svg image')).toHaveCount(1);
      const rows = legendRows(factorOf(data, 'lereng'));
      await expect(slope).toContainText(rows[0].label);
      await expect(slope).toContainText(data.nama);
      await expect(slope).toContainText('SRTM');
      // Tabel skor rujukan tidak diaku sebagai metode SIGAP, dan indeksnya tidak dihitung.
      const score = dialog(page).locator('.aw-sheet[data-page="skor"]');
      await expect(score).toContainText('bukan metode SIGAP');
      await expect(score).toContainText('Indeks berbobot belum dihitung');
      // Halaman irisan memisahkan peta InaRISK dari parameter.
      await expect(dialog(page).locator('.aw-sheet[data-page="irisan"]')).toContainText('InaRISK');
      expect(await pdfPages(page)).toBe(SERI.length);
      // Kembali ke lembar ringkas: salinan cetak ikut berganti.
      await dialog(page).locator('[data-mode="ringkas"]').click();
      await expect(page.locator('#aw-print .aw-sheet')).toHaveCount(1);
      await dialog(page).locator('[data-action="close"]').click();
    }
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('seri faktor tidak ditawarkan untuk banjir dan untuk wilayah tanpa berkas faktor', async ({ page }) => {
    await page.goto(`/?analisis=${PADANG}&bahaya=banjir`);
    await expect(page.locator('#analysis-view .aw-finding')).toBeVisible({ timeout: 60_000 });
    await page.locator('[data-action="aw-print"]').click();
    await expect(dialog(page).locator('[data-mode="seri"]')).toBeVisible();
    await expect(dialog(page).locator('[data-mode="faktor"]')).toBeHidden();
    await dialog(page).locator('[data-action="close"]').click();
    await open(page, TANPA_FAKTOR);
    await page.locator('[data-action="aw-print"]').click();
    await expect(dialog(page).locator('[data-mode="seri"]')).toBeVisible();
    await expect(dialog(page).locator('[data-mode="faktor"]')).toBeHidden();
  });
});
