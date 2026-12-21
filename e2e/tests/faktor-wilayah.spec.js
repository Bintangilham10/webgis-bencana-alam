import { expect, test } from '@playwright/test';
import { km2, pct } from '../../web/src/lib/analisis-wilayah.js';
import { factorOf, legendRows } from '../../web/src/lib/faktor-wilayah.js';
import { watchErrors } from './helpers.js';

// Faktor kerawanan longsor: lima parameter fisik satu kab/kota pada satu grid analisis
// yang dipotong di batas wilayah (server/scripts/build-faktor.js).
//
// Angka di panel dibandingkan dengan berkas faktor yang sama yang dimuat halaman
// (/data/faktor/<kode>.json), bukan dengan angka yang ditulis di sini. Kebenaran isi
// berkas itu sendiri (luas, persen, tabulasi silang) diperiksa tanpa browser di
// scripts/faktor-wilayah.test.mjs.

const KAB_BANDUNG = '32.04';
const KOTA_BANDUNG = '32.73';
const PADANG = '13.71';
const TANPA_FAKTOR = '13.06';

const factors = async (page, kode) => (await page.request.get(`/data/faktor/${kode}.json`)).json();
const section = (page) => page.locator('[data-section="faktor"]');
const tab = (page, id) => section(page).locator(`.fk-tabs [data-fk-layer="${id}"]`);
const raster = (page) => page.locator('.leaflet-analysis-factor-pane img.fk-raster');
const visibleClassPaths = (page) =>
  page.locator('.leaflet-analysis-fill-pane path').evaluateAll((paths) => paths.filter((path) => Number(getComputedStyle(path).fillOpacity) > 0 && getComputedStyle(path).display !== 'none').length);
const open = async (page, kode, hazard = 'longsor') => {
  await page.goto(`/?analisis=${kode}&bahaya=${hazard}`);
  await expect(page.locator('#analysis-view .aw-finding')).toBeVisible({ timeout: 60_000 });
};
const ready = (page) => expect(section(page).locator('.fk-tabs')).toBeVisible({ timeout: 30_000 });
// Tanpa galat aplikasi. CEWS BMKG yang menolak akses otomatis dicatat browser sebagai
// "Failed to load resource" dan sudah dipisah oleh watchErrors.
const noErrors = (errors) => expect(errors, errors.join('\n')).toEqual([]);

test.describe('Faktor kerawanan longsor', () => {
  test('tiga wilayah prioritas memuat lima parameter, dengan angka legenda dari berkasnya', async ({ page }) => {
    const errors = watchErrors(page);
    for (const kode of [KOTA_BANDUNG, KAB_BANDUNG, PADANG]) {
      const data = await factors(page, kode);
      await open(page, kode);
      await ready(page);
      await expect(page.locator('#analysis-view .detail-title')).toHaveText(data.nama);
      await expect(section(page).locator('.aw-lead')).toContainText(`5 dari 5 parameter untuk ${data.nama}`);
      await expect(section(page).locator('.fk-overview tbody tr')).toHaveCount(5);
      for (const id of ['hujan', 'lahan', 'geologi', 'tanah', 'lereng']) {
        await tab(page, id).click();
        await expect(tab(page, id)).toHaveAttribute('aria-pressed', 'true');
        await expect(raster(page)).toHaveCount(1);
        const rows = legendRows(factorOf(data, id));
        const shown = section(page).locator('.fk-legend .fk-row');
        await expect(shown).toHaveCount(rows.length);
        // Baris pertama dan terakhir: label, luas, dan bagian wilayahnya.
        for (const n of [0, rows.length - 1]) {
          await expect(shown.nth(n).locator('.fk-row__label')).toContainText(rows[n].label);
          await expect(shown.nth(n).locator('.fk-row__num')).toHaveText(`${km2(rows[n].km2)} km²`);
          await expect(shown.nth(n).locator('.fk-row__pct')).toHaveText(`${pct(rows[n].pct)}%`);
        }
        // Legenda peta memuat baris yang sama, dan kelas bahaya tidak ikut tergambar.
        await expect(page.locator('.fk-maplegend li')).toHaveCount(rows.length);
        expect(await visibleClassPaths(page)).toBe(0);
      }
    }
    noErrors(errors);
  });

  test('lereng dikelaskan dalam persen dengan lima kelas rujukan, dan sumbernya tertulis', async ({ page }) => {
    await open(page, KAB_BANDUNG);
    await ready(page);
    await tab(page, 'lereng').click();
    await expect(section(page).locator('.fk-legend .fk-row__label')).toHaveText(['< 8%', '8 – < 15%', '15 – < 30%', '30 – 45%', '> 45%']);
    await expect(section(page)).toContainText('SRTM');
    await expect(section(page)).toContainText('taksiran grid');
    // Hujan tidak pernah disebut hujan tahunan: layanan sumbernya tidak mencantumkan
    // periode. (Tabel skor rujukan memang menulis mm/tahun; itu transkripsi contohnya.)
    await tab(page, 'hujan').click();
    await expect(section(page)).toContainText('periode tidak tercantum');
    for (const part of ['.fk-legend', '.fk-lines', '.fk-readout', '.aw-lead']) await expect(section(page).locator(part).first()).not.toContainText(/tahunan|per tahun|mm\/tahun/);
    await expect(page.locator('.fk-maplegend')).not.toContainText(/tahunan|per tahun|mm\/tahun/);
  });

  test('menyorot satu kelas menulis irisannya dengan kelas bahaya tinggi, dengan kedua penyebutnya', async ({ page }) => {
    const data = await factors(page, PADANG);
    await open(page, PADANG);
    await ready(page);
    await tab(page, 'lereng').click();
    const rows = legendRows(factorOf(data, 'lereng'));
    const row = rows[3];
    const high = data.bahaya.kelas.longsor.find((k) => k.id === 'tinggi');
    await section(page).locator(`[data-fk-row="${row.key}"]`).click();
    await expect(section(page).locator(`[data-fk-row="${row.key}"]`)).toHaveAttribute('aria-pressed', 'true');
    const readout = section(page).locator('.fk-readout.is-on');
    await expect(readout).toContainText(`${row.label}: ${km2(row.km2)} km² atau ${pct(row.pct)}% wilayah`);
    await expect(readout).toContainText(`${km2(row.cross[0])} km², yaitu ${pct((100 * row.cross[0]) / row.km2)}% dari luas kelas ini dan ${pct((100 * row.cross[0]) / high.km2)}% dari luas kelas tinggi`);
    // Tabulasi silang: satu baris per baris legenda, lima kolom angka.
    await section(page).locator('summary', { hasText: 'Tabulasi silang' }).click();
    await expect(section(page).locator('.fk-cross tbody tr')).toHaveCount(rows.length);
    await expect(section(page).locator('.fk-cross tbody tr').nth(3).locator('td')).toHaveText([...row.cross.map((v) => km2(v)), `${pct((100 * row.cross[0]) / high.km2)}%`]);
    // Garis kelas tinggi menggambar ulang lapisannya.
    const before = await raster(page).getAttribute('src');
    await section(page).locator('[data-fk="outline"]').check();
    await expect.poll(() => raster(page).getAttribute('src')).not.toBe(before);
  });

  test('klik di peta menulis nilai kelima parameter dan kelas bahayanya di titik itu', async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, KOTA_BANDUNG);
    await ready(page);
    await tab(page, 'geologi').click();
    await expect(raster(page)).toHaveCount(1);
    // Titik di tengah gambar lapisan faktor berada di dalam wilayah Kota Bandung.
    const box = await raster(page).boundingBox();
    await page.mouse.click(box.x + box.width * 0.45, box.y + box.height * 0.6);
    const popup = page.locator('.fk-popup');
    await expect(popup).toBeVisible();
    await expect(popup.locator('th')).toHaveText(['Hujan', 'Penutup lahan', 'Geologi', 'Tanah', 'Lereng', 'Bahaya longsor InaRISK']);
    await expect(popup.locator('td').nth(4)).toContainText('%');
    noErrors(errors);
  });

  test('perbandingan Kabupaten dan Kota Bandung: dua peta, luas, dan selisih poin persentase', async ({ page }) => {
    const [a, b] = [await factors(page, KAB_BANDUNG), await factors(page, KOTA_BANDUNG)];
    await open(page, KAB_BANDUNG);
    await ready(page);
    await section(page).locator(`[data-fk-compare="${KOTA_BANDUNG}"]`).click();
    await expect(section(page).locator('.fk-thumbs canvas')).toHaveCount(2, { timeout: 30_000 });
    await expect(section(page).locator('.fk-thumb figcaption')).toHaveText([new RegExp(`^${a.nama}`), new RegExp(`^${b.nama}`)]);
    const [ha, hb] = [a, b].map((d) => d.bahaya.kelas.longsor.find((k) => k.id === 'tinggi'));
    await expect(section(page)).toContainText(`${km2(ha.km2)} km² (${pct(ha.persen)}% wilayah) di ${a.nama} dan ${km2(hb.km2)} km² (${pct(hb.persen)}%) di ${b.nama}`);
    await expect(section(page)).toContainText('poin persentase');
    // Baris kelas tinggi di tabel: bagian tiap wilayah dan selisihnya.
    const first = section(page).locator('.fk-cmp').first().locator('tbody tr').first();
    await expect(first.locator('td').nth(0)).toContainText(`${pct(ha.persen)}%`);
    await expect(first.locator('td').nth(1)).toContainText(`${pct(hb.persen)}%`);
    // Pilihan yang sama tampil di bagian "Bandingkan" panel, dan bukan Bandung Barat.
    await expect(page.locator('[data-action="aw-compare"]')).toHaveValue(KOTA_BANDUNG);
    await expect(section(page)).not.toContainText('Bandung Barat');
  });

  test('tautan faktor yang terlambat tidak menimpa peta banjir untuk wilayah yang sama', async ({ page }) => {
    const pending = Promise.withResolvers();
    const url = `**/data/faktor/${KAB_BANDUNG}.json`;
    await page.route(url, (route) => pending.resolve(route));
    await page.goto(`/?analisis=${KAB_BANDUNG}&faktor=lereng`);
    const request = await pending.promise;
    await page.locator('#analysis-view [data-hazard="banjir"]').click();
    await expect(page.locator('#analysis-view .aw-finding')).toBeVisible();
    await expect.poll(() => visibleClassPaths(page)).toBeGreaterThan(0);

    // Respons datang sewaktu tab Banjir terbuka. Kembali ke Longsor juga
    // menunggu dekompresi berkas yang sama, tanpa mengaktifkan tautan awal.
    const response = page.waitForResponse(url);
    await request.continue();
    await (await response).finished();
    await expect(page.locator('#map')).not.toHaveClass(/is-factor/);
    await page.locator('#analysis-view [data-hazard="longsor"]').click();
    await ready(page);
    await expect(tab(page, '')).toHaveAttribute('aria-pressed', 'true');
    await expect(raster(page)).toHaveCount(0);
    await expect.poll(() => visibleClassPaths(page)).toBeGreaterThan(0);
  });

  test('tautan faktor yang terlambat mengikuti pilihan cerita yang sudah diputar', async ({ page }) => {
    const pending = Promise.withResolvers();
    await page.route(`**/data/faktor/${KAB_BANDUNG}.json`, (route) => pending.resolve(route));
    await page.goto(`/?analisis=${KAB_BANDUNG}&faktor=lereng`);
    const request = await pending.promise;
    await expect.poll(() => visibleClassPaths(page)).toBeGreaterThan(0);
    await page.locator('[data-action="aw-story"]').click();
    await page.locator('.aw-story__steps button[title="Sebaran kelas"]').click();
    await request.continue();
    // Panel berada di balik pemutar. Adanya tab menandai grid selesai diurai.
    await expect(tab(page, '')).toBeAttached();
    await expect(page.locator('#map')).not.toHaveClass(/is-factor/);
    await expect(raster(page)).toHaveCount(0);
  });

  test('medan 3D memakai grid faktor, termasuk garis kelas tinggi dan adegan cerita', async ({ page }) => {
    const errors = watchErrors(page);
    const { lebar, tinggi } = (await factors(page, KOTA_BANDUNG)).grid;
    // Periksa unggahan kanvas ke tekstur WebGL. Gambar Leaflet juga ada di
    // DOM saat tersembunyi, jadi menghitung elemennya saja bisa lolos keliru.
    await page.addInitScript(({ lebar, tinggi }) => {
      window.unggahanFaktor = [];
      const gl = WebGL2RenderingContext.prototype;
      const upload = gl.texSubImage2D;
      gl.texSubImage2D = function (...args) {
        const src = args.at(-1);
        if (src instanceof HTMLCanvasElement && this.canvas.closest('.map3d') && src.width / lebar === src.height / tinggi) {
          window.unggahanFaktor.push(src.width / lebar);
        }
        return upload.apply(this, args);
      };
    }, { lebar, tinggi });
    const lastScale = () => page.evaluate(() => window.unggahanFaktor.at(-1));
    await open(page, KOTA_BANDUNG);
    await ready(page);
    await tab(page, 'lereng').click();
    await page.locator('[data-tool="terrain"]').click();
    await expect(page.locator('#map')).toHaveClass(/is-3d/);
    await expect.poll(lastScale).toBe(1);
    await section(page).locator('[data-fk="outline"]').check();
    await expect.poll(lastScale).toBe(3);
    await page.locator('[data-action="aw-story"]').click();
    await page.locator('.aw-story__steps button[title="Curah hujan"]').click();
    await expect.poll(lastScale).toBe(1);
    await expect(page.locator('#map')).toHaveClass(/is-3d/);
    noErrors(errors);
  });

  test('ganti bahaya dan tutup analisis tidak meninggalkan lapisan faktor', async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, PADANG);
    await ready(page);
    await tab(page, 'tanah').click();
    await expect(raster(page)).toHaveCount(1);
    await page.locator('#analysis-view [data-hazard="banjir"]').click();
    await expect(page.locator('#analysis-view .aw-finding')).toBeVisible({ timeout: 60_000 });
    await expect(raster(page)).toHaveCount(0);
    await expect(section(page)).toHaveCount(0);
    await page.locator('#analysis-view [data-hazard="longsor"]').click();
    await ready(page);
    await expect(tab(page, '')).toHaveAttribute('aria-pressed', 'true');
    await expect(raster(page)).toHaveCount(0);
    expect(await visibleClassPaths(page)).toBeGreaterThan(0);
    await tab(page, 'hujan').click();
    await expect(raster(page)).toHaveCount(1);
    await page.locator('#analysis-view [data-action="aw-close"]').click();
    await expect(raster(page)).toHaveCount(0);
    await expect(page.locator('#map')).not.toHaveClass(/is-factor/);
    noErrors(errors);
  });

  test('wilayah yang faktornya belum diolah, dan berkas yang gagal dimuat, ditulis apa adanya', async ({ page }) => {
    await open(page, TANPA_FAKTOR);
    await expect(section(page).locator('.aw-state__title')).toHaveText('Faktor untuk wilayah ini belum diolah');
    await expect(section(page).locator('.fk-tabs')).toHaveCount(0);

    // Jawaban gagal buatan untuk berkas faktor satu wilayah; bagian lain tetap tampil.
    await page.route(`**/data/faktor/${KOTA_BANDUNG}.json`, (route) => route.fulfill({ status: 500, body: 'gagal' }));
    await open(page, KOTA_BANDUNG);
    await expect(section(page).locator('.aw-state__title')).toHaveText('Bagian ini belum tersedia');
    await expect(page.locator('[data-section="kelas"]')).toBeVisible();
    await page.unroute(`**/data/faktor/${KOTA_BANDUNG}.json`);
    await section(page).locator('[data-fk="retry"]').click();
    await ready(page);
  });

  test('alur pengolahan dan tabel skor menulis yang dikerjakan dan yang belum', async ({ page }) => {
    await open(page, KOTA_BANDUNG);
    await ready(page);
    await section(page).locator('summary', { hasText: 'Alur pengolahan' }).click();
    const steps = section(page).locator('.fk-flow__step');
    await expect(steps).toHaveCount(8);
    // Pembobotan dan overlay berbobot tidak ditulis selesai.
    await expect(steps.nth(5)).toHaveAttribute('data-state', 'sebagian');
    await expect(steps.nth(5)).toContainText('belum dikerjakan');
    await section(page).locator('summary', { hasText: 'Skor dan bobot rujukan' }).click();
    await expect(section(page).locator('.fk-score tbody tr')).toHaveCount(5);
    await expect(section(page).locator('.fk-score [data-status="cocok"]')).toHaveCount(1);
    await expect(section(page)).toContainText('Indeks berbobot belum dihitung');
    await expect(section(page)).toContainText('bukan metode SIGAP');
  });

  test('bagian faktor muat di layar HP tanpa gulir mendatar @hp', async ({ page }) => {
    await open(page, KOTA_BANDUNG);
    await ready(page);
    await tab(page, 'lahan').tap();
    await expect(raster(page)).toHaveCount(1);
    await section(page).locator('summary', { hasText: 'Tabulasi silang' }).tap();
    const overflow = await page.evaluate(() => {
      const panel = document.querySelector('#analysis-view .aw-body');
      return { page: document.documentElement.scrollWidth - window.innerWidth, panel: panel.scrollWidth - panel.clientWidth };
    });
    expect(overflow.page).toBeLessThanOrEqual(0);
    expect(overflow.panel).toBeLessThanOrEqual(0);
    const height = await tab(page, 'lahan').evaluate((el) => el.getBoundingClientRect().height);
    expect(height).toBeGreaterThanOrEqual(44);
  });
});
