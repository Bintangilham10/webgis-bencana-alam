import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { openMap, openTab, saveResult, watchErrors } from './helpers.js';

// Analisis Wilayah: satu kab/kota dengan kelas bahaya InaRISK yang dipotong di batas
// wilayah, riwayat, indikasi 3 hari, cerita peta, dan infografis A4.
//
// Angka di panel dibandingkan dengan jawaban API yang sama (bukan angka yang ditulis
// di sini), jadi test ini tetap berlaku saat data dasar dimuat ulang. Wilayah contoh:
// Kota Padang (13.71) dan Kabupaten Bandung Barat (32.17).

const PADANG = '13.71';
const BANDUNG_BARAT = '32.17';
const id = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const api = async (page, path) => (await page.request.get(`/api/analisis-wilayah/${path}`)).json();
const ready = (page) =>
  expect
    .poll(() => page.evaluate(() => Boolean(document.querySelector('#analysis-view .aw-finding')) && document.querySelector('#analysis-view .detail-status')?.textContent === ''), { timeout: 60_000 })
    .toBe(true);
const openLinked = async (page, kode, hazard = 'longsor') => {
  await page.goto(`/?analisis=${kode}&bahaya=${hazard}`);
  await ready(page);
};
const title = (page) => page.locator('#analysis-view .detail-title');
const classPaths = (page) => page.locator('.leaflet-analysis-fill-pane path');
// Bagian "Kelas terhadap medan". Elevasinya diambil server dari luar saat pertama
// diminta untuk satu wilayah, jadi diberi waktu lebih lama daripada bagian lain.
const terrain = (page) => page.locator('[data-section="medan"]');
const terrainReady = (page) => expect(terrain(page).locator('.aw-range')).toHaveCount(2, { timeout: 120_000 });
const whole = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const CLASS_LABELS = { tinggi: 'Tinggi', sedang: 'Sedang', rendah: 'Rendah', tanpa_kelas: 'Tanpa kelas' };
// Jawaban /medan buatan (bukan angka sungguhan), hanya untuk menguji keadaan tampilan
// yang tidak bisa dipicu dari data: sumber gagal, data yang tiba terlambat, dan kelas
// yang selnya terlalu sedikit.
const TERRAIN_SAMPLE = {
  kode: PADANG,
  bahaya: 'longsor',
  sumber_kelas: 'InaRISK BNPB',
  sumber_elevasi: 'Terrain Tiles (Mapzen/AWS); di Indonesia dari SRTM (NASA, USGS)',
  zoom: 10,
  min_sel_kelas: 30,
  sumber: { id: 'terrain-tiles', lembaga: 'Terrain Tiles (Mapzen, AWS Open Data)', produk: 'Elevasi untuk bagian Kelas terhadap medan; di Indonesia dari SRTM (NASA, USGS)', tautan: 'https://registry.opendata.aws/terrain-tiles/', atribusi: 'Cantumkan Terrain Tiles (Mapzen/AWS) dan SRTM (NASA, USGS)' },
  status: 'ada',
  langkah_contoh: 1,
  piksel_m: 153,
  ubin: 4,
  kelas: [
    { id: 'tinggi', sel: 880, elevasi_m: { q1: 280, median: 560, q3: 930 }, lereng_derajat: { q1: 14, median: 17.5, q3: 21.5 } },
    { id: 'sedang', sel: 270, elevasi_m: { q1: 160, median: 310, q3: 720 }, lereng_derajat: { q1: 10, median: 13, q3: 16 } },
    { id: 'rendah', sel: 20, elevasi_m: null, lereng_derajat: null },
    { id: 'tanpa_kelas', sel: 660, elevasi_m: { q1: 6, median: 12, q3: 45 }, lereng_derajat: { q1: 0.5, median: 0.9, q3: 1.5 } },
  ],
  seluruh: { sel: 1830, elevasi_m: { q1: 50, median: 330, q3: 830 }, lereng_derajat: { q1: 2.5, median: 13.2, q3: 18 } },
};
const fulfillJson = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
// Pratinjau infografis yang sedang terbuka: halaman seri yang tampil, sumber di halaman
// penutupnya, dan jumlah halaman PDF yang akan tercetak.
const sheetDialog = (page) => page.locator('dialog.aw-dialog[open]');
const seriesKeys = (page) => sheetDialog(page).locator('.aw-dialog__scaler .aw-sheet').evaluateAll((all) => all.map((sheet) => sheet.dataset.page));
const printedKeys = (page) => page.locator('#aw-print .aw-sheet').evaluateAll((all) => all.map((sheet) => sheet.dataset.page));
const listedSources = (page) => sheetDialog(page).locator('.aw-dialog__scaler .aw-page__sources li').evaluateAll((all) => all.map((li) => li.dataset.source));
const pdfPages = async (page) => ((await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
// Halaman seri yang diharapkan dari jawaban API; medan = halaman medan ikut atau tidak.
const expectedSeries = (summary, { medan }) => ['temuan', ...(summary.bahaya.petak_tinggi ? ['petak'] : []), ...(medan ? ['medan'] : []), ...(summary.riwayat.status === 'ada' ? ['catatan'] : []), 'indikasi', 'metode'];
// Jawaban /medan yang ditahan sampai dilepas, atau gagal dulu (mode = 'gagal').
async function holdTerrain(page, kode, answer = TERRAIN_SAMPLE) {
  const hold = { mode: 'tahan', release: null, answer };
  await page.route(`**/api/analisis-wilayah/${kode}/medan**`, async (route) => {
    if (hold.mode === 'gagal') return fulfillJson(route, { error: 'Data elevasi sedang tidak bisa diambil. Coba lagi beberapa saat lagi.', reason: 'elevasi_tidak_tersedia' }, 503);
    await new Promise((resolve) => (hold.release = resolve));
    return fulfillJson(route, hold.answer);
  });
  hold.arrive = async () => {
    await expect.poll(() => typeof hold.release).toBe('function');
    const arrived = page.waitForResponse((response) => response.url().includes(`/api/analisis-wilayah/${kode}/medan`) && response.status() === 200);
    hold.release();
    hold.release = null;
    await arrived;
  };
  return hold;
}
// Bagian garis batas wilayah yang benar-benar terlihat (0 sampai 1): 240 titik contoh
// di sepanjang garis; sebuah titik terlihat bila berada di layar dan elemen teratas di
// sana adalah peta, bukan kontrol peta, panel, atau bilah atas.
const outlineVisibleShare = (page) =>
  page.evaluate(() => {
    const path = [...document.querySelectorAll('.leaflet-analysis-line-pane path')].at(-1);
    if (!path) return 0;
    const total = path.getTotalLength();
    const matrix = path.getScreenCTM();
    const samples = 240;
    let visible = 0;
    for (let i = 0; i < samples; i++) {
      const p = path.getPointAtLength((total * i) / samples).matrixTransform(matrix);
      if (p.x < 0 || p.y < 0 || p.x > window.innerWidth || p.y > window.innerHeight) continue;
      if (!document.elementFromPoint(p.x, p.y)?.closest('.leaflet-control, .sidebar, .topbar, .map-hint')) visible += 1;
    }
    return visible / samples;
  });
const visibleToolGroups = (page) =>
  page.locator('.map-toolbar .tool-group').evaluateAll((groups) => groups.filter((group) => group.offsetParent).map((group) => group.dataset.group ?? group.querySelector('[data-tool]')?.dataset.tool));

test.describe('analisis wilayah', () => {
  test('panel, peta, dan API menampilkan angka yang sama; jumlah kelas = luas wilayah', async ({ page }) => {
    const errors = watchErrors(page);
    await openLinked(page, PADANG);
    const summary = await api(page, `${PADANG}?bahaya=longsor`);
    await expect(title(page)).toHaveText(summary.wilayah.nama);
    await expect(page.locator('#analysis-view .detail-place')).toContainText(summary.wilayah.provinsi.nama);

    // Tiap baris kelas memuat luas dan persen dari API, dibulatkan satu desimal.
    for (const kelas of summary.bahaya.kelas) {
      const row = page.locator(`.aw-class[data-class="${kelas.id}"]`);
      await expect(row).toContainText(id.format(kelas.luas_km2));
      await expect(row).toContainText(`${id.format(kelas.persen_wilayah)}%`);
    }
    await expect(page.locator('.aw-class[data-class="tanpa_kelas"]')).toContainText(id.format(summary.bahaya.tanpa_kelas_km2));
    const total = summary.bahaya.kelas.reduce((sum, k) => sum + k.luas_km2, 0) + summary.bahaya.tanpa_kelas_km2;
    expect(Math.abs(total - summary.wilayah.luas_km2)).toBeLessThan(0.01);
    // Pada angka yang tampil (sudah dibulatkan) jumlahnya bisa berselisih 0,1 sampai 0,2 km²
    // dari luas wilayah yang tampil, dan catatan di bawah tabel mengatakannya.
    const shown = (text) => Number(text.replace(/[^\d,]/g, '').replace(',', '.'));
    const rows = await page.locator('.aw-class .aw-class__km').allInnerTexts();
    const shownTotal = shown(await page.locator('.aw-total span').nth(1).innerText());
    expect(Math.abs(rows.reduce((sum, text) => sum + shown(text), 0) - shownTotal)).toBeLessThan(0.25);
    await expect(page.locator('[data-section="kelas"] .section-note').last()).toContainText('pada angka yang sudah dibulatkan jumlahnya bisa berselisih 0,1 sampai 0,2 km²');
    await expect(page.locator('.aw-finding__value')).toHaveText(`${id.format(summary.bahaya.kelas.find((k) => k.id === 'tinggi').persen_wilayah)}%`);

    // Peta digambar dari poligon yang sama: satu jalur per kelas yang ada di data peta.
    const peta = await api(page, `${PADANG}/peta?bahaya=longsor`);
    await expect(classPaths(page)).toHaveCount(peta.kelas.features.length);
    await expect(page.locator('.map-legend')).toContainText(`Analisis wilayah · ${summary.wilayah.nama}`);
    await expect(page.locator('.map-legend .aw-legend-row').first()).toContainText('km²');

    // Catatan longsor dan indikasi mengikuti API yang sama.
    await expect(page.locator('[data-section="riwayat"]')).toContainText(`${summary.riwayat.jumlah} catatan`);
    if (summary.riwayat.status === 'ada') {
      // Rentangnya setepat tahun: sebagian laporan hanya mencatat tahun atau bulan.
      const [first, last] = [summary.riwayat.rentang.awal.slice(0, 4), summary.riwayat.rentang.akhir.slice(0, 4)];
      await expect(page.locator('[data-section="riwayat"] .aw-lead')).toHaveText(`${summary.riwayat.jumlah} catatan gerakan tanah berada di dalam batas ${summary.wilayah.nama}, ${first === last ? `pada ${first}` : `${first} sampai ${last}`}.`);
    }
    if (summary.indikasi.status === 'ada') await expect(page.locator('[data-section="indikasi"] .aw-ind .level-pill')).toHaveText(summary.indikasi.label);
    await expect(page.locator('[data-section="indikasi"]')).toContainText(/bukan peringatan resmi|Sebaran kelas di atas tidak bergantung/);
    expect(errors).toEqual([]);
  });

  test('ganti bahaya, sorot kelas, dan pola kelas', async ({ page }) => {
    const errors = watchErrors(page);
    await openLinked(page, PADANG);
    await page.locator('#analysis-view [data-hazard="banjir"]').click();
    await ready(page);
    const banjir = await api(page, `${PADANG}?bahaya=banjir`);
    await expect(page.locator('.aw-finding__text')).toContainText('banjir');
    await expect(page.locator('.aw-class[data-class="tinggi"]')).toContainText(id.format(banjir.bahaya.kelas.find((k) => k.id === 'tinggi').luas_km2));
    // Banjir tidak meminjam arsip longsor.
    await expect(page.locator('[data-section="riwayat"]')).toContainText('Belum ada inventaris banjir bertitik');

    await page.locator('#analysis-view [data-hazard="longsor"]').click();
    await ready(page);
    const high = page.locator('.aw-class[data-class="tinggi"]');
    await high.click();
    await expect(high).toHaveAttribute('aria-pressed', 'true');
    const opacities = () => classPaths(page).evaluateAll((paths) => paths.map((p) => Number(p.getAttribute('fill-opacity'))).sort());
    // Satu kelas tampil penuh, yang lain diredupkan.
    await expect.poll(opacities).toEqual([0.1, 0.1, 0.1, 0.8]);
    await high.click();
    await expect(high).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(async () => Math.min(...(await opacities()))).toBeGreaterThan(0.5);

    // Pola di atas warna kelas (bantuan selain warna) bisa dinyalakan.
    const patterned = () => classPaths(page).evaluateAll((paths) => paths.filter((p) => p.style.fill.includes('aw-pola')).length);
    expect(await patterned()).toBe(1);
    await page.locator('[data-action="aw-patterns"]').check();
    await expect.poll(patterned).toBe(4);
    await page.locator('[data-action="aw-patterns"]').uncheck();
    expect(errors).toEqual([]);
  });

  test('pintu masuk dari pencarian dan popup indikasi; pindah wilayah cepat tidak meninggalkan data lama', async ({ page }) => {
    const errors = watchErrors(page);
    await openMap(page);
    const search = page.locator('#search input');
    await search.fill('Padang');
    await search.press('Enter');
    const row = page.locator('.search-row', { hasText: 'Kota Padang' }).first();
    await expect(row.locator('.search-analyze')).toHaveAccessibleName('Analisis wilayah Kota Padang');
    await row.locator('.search-analyze').click();
    await expect(title(page)).toHaveText('Kota Padang');

    // Sebelum Padang selesai dimuat, pengguna sudah membuka Bandung Barat.
    await search.fill('Bandung Barat');
    await search.press('Enter');
    await page.locator('.search-row', { hasText: 'Kabupaten Bandung Barat' }).first().locator('.search-analyze').click();
    await ready(page);
    await expect(title(page)).toHaveText('Kabupaten Bandung Barat');
    await expect(page.locator('.aw-finding__text')).toContainText('Kabupaten Bandung Barat');
    const peta = await api(page, `${BANDUNG_BARAT}/peta?bahaya=longsor`);
    await expect(classPaths(page)).toHaveCount(peta.kelas.features.length);
    await page.locator('[data-action="aw-close"]').click();
    await expect(page.locator('#main-view')).toBeVisible();

    // Popup indikasi kab/kota dari daftar Ikhtisar.
    const first = page.locator('#outlook-list .list-row').first();
    if (await first.count()) {
      await first.click();
      const button = page.locator('.leaflet-popup [data-action="outlook-analyze"]');
      await expect(button).toBeVisible({ timeout: 30_000 });
      const name = await page.locator('.leaflet-popup h3').innerText();
      await button.click();
      await ready(page);
      await expect(title(page)).toHaveText(name);
    }
    expect(errors).toEqual([]);
  });

  test('menutup analisis memulihkan lapisan, legenda, dan tampilan utama', async ({ page }) => {
    await openMap(page);
    await expect(page.locator('#outlook-list .list-row, #outlook-list .empty-note').first()).toBeAttached({ timeout: 60_000 });
    const before = await page.locator('.map-legend__count').innerText();
    const search = page.locator('#search input');
    await search.fill('Padang');
    await search.press('Enter');
    await page.locator('.search-row', { hasText: 'Kota Padang' }).first().locator('.search-analyze').click();
    await ready(page);
    // Lapisan berwarna lain disembunyikan selama analisis terbuka.
    expect(await page.locator('.map-legend__count').innerText()).not.toBe(before);
    await expect(page.locator('html')).toHaveClass(/is-analysis/);

    await page.locator('[data-action="aw-close"]').click();
    await expect(page.locator('#analysis-view')).toBeHidden();
    await expect(page.locator('#main-view')).toBeVisible();
    await expect(page.locator('.map-legend__count')).toHaveText(before);
    await expect(page.locator('.leaflet-analysis-fill-pane path, .leaflet-analysis-mask-pane path, .leaflet-analysis-line-pane path')).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveClass(/is-analysis|is-story/);
    await expect(page.locator('.map-legend')).not.toContainText('Analisis wilayah');
  });

  test('legenda terbuka di samping wilayah, tidak di atasnya; di jendela sempit tetap terlipat', async ({ page }) => {
    const errors = watchErrors(page);
    // Jarak mendatar dari tepi kanan legenda ke tepi kiri garis batas wilayah.
    // Negatif = sebagian wilayah berada di bawah legenda.
    const gap = () =>
      page.evaluate(() => {
        const outline = [...document.querySelectorAll('.leaflet-analysis-line-pane path')].map((path) => path.getBoundingClientRect());
        if (!outline.length) return Number.NEGATIVE_INFINITY;
        return Math.min(...outline.map((box) => box.left)) - document.querySelector('.map-legend').getBoundingClientRect().right;
      });
    const legend = page.locator('.map-legend');

    // Wilayah yang lebar (Bandung Barat) dan yang tinggi (Padang), di layar lebar.
    for (const kode of [BANDUNG_BARAT, PADANG]) {
      await openLinked(page, kode);
      await expect(legend).toHaveClass(/is-open/);
      await expect.poll(gap, { message: `wilayah ${kode} di kanan legenda` }).toBeGreaterThanOrEqual(0);
    }

    // Jendela yang terlalu sempit untuk legenda dan wilayah berdampingan: legenda
    // tidak dibuka, dan kembali seperti semula saat analisis ditutup.
    await page.setViewportSize({ width: 1100, height: 720 });
    await openLinked(page, BANDUNG_BARAT);
    await expect(page.locator('.leaflet-analysis-line-pane path').first()).toBeAttached();
    await expect(legend).not.toHaveClass(/is-open/);
    await expect(legend).toContainText('Analisis wilayah');
    await page.locator('[data-action="aw-close"]').click();
    await expect(legend).not.toHaveClass(/is-open/);
    expect(errors).toEqual([]);
  });

  test('di medan 3D kelas bahaya tetap bisa diklik untuk disorot', async ({ page }) => {
    const errors = watchErrors(page);
    // Banjir: tanpa segitiga catatan longsor, yang di medan 3D ikut menangkap klik.
    await openLinked(page, BANDUNG_BARAT, 'banjir');
    await page.locator('[data-tool="terrain"]').click();
    await expect(page.locator('#map')).toHaveClass(/is-3d/, { timeout: 60_000 });
    await expect(page.locator('.map3d[data-state="siap"]')).toBeVisible({ timeout: 60_000 });

    // Tujuh titik sebaris di bagian utara wilayah, di area peta yang bebas (kanan
    // legenda, kiri bilah alat). Di sana bidang "tanpa kelas" luas, jadi sebagian besar
    // titik jauh dari garis tepi kelas mana pun: yang menangkap kliknya adalah bidangnya
    // sendiri, bukan garis tepinya (garis ikut diuji-kena dalam jarak 4 px).
    const legend = await page.locator('.map-legend').boundingBox();
    const view = page.viewportSize();
    const centerX = (legend.x + legend.width + view.width - 84) / 2;
    const rowY = view.height / 2 - 40;
    const pressed = page.locator('.aw-class[aria-pressed="true"]');
    await expect(pressed).toHaveCount(0);
    const selected = [];
    for (const dx of [-100, -60, -20, 20, 60, 100, 140]) {
      await page.mouse.click(centerX + dx, rowY);
      await page.waitForTimeout(150);
      const id = (await pressed.count()) ? await pressed.getAttribute('data-class') : null;
      selected.push(id);
      if (!id) continue;
      // Sorotan dimatikan lewat panel; klik kedua pada kelas yang sama juga mematikannya.
      await pressed.click();
      await expect(pressed).toHaveCount(0);
      await page.waitForTimeout(250);
      await expect(page.locator('.map3d[data-state="siap"]')).toBeVisible({ timeout: 30_000 });
    }
    expect(selected.filter(Boolean).length, `kelas tersorot per klik: ${selected.map((id) => id ?? '-').join(', ')}`).toBeGreaterThanOrEqual(5);

    // Baris yang tersorot di panel adalah kelas yang diklik di medan; menutup 3D
    // tidak mengubahnya.
    const index = selected.findIndex(Boolean);
    await page.mouse.click(centerX + [-100, -60, -20, 20, 60, 100, 140][index], rowY);
    await expect(pressed).toHaveAttribute('data-class', selected[index]);
    await page.locator('[data-tool="terrain"]').click();
    await expect(page.locator('#map')).not.toHaveClass(/is-3d/);
    await expect(pressed).toHaveAttribute('data-class', selected[index]);
    expect(errors).toEqual([]);
  });

  test('bandingkan dua wilayah: luas dan bagian ditampilkan bersama', async ({ page }) => {
    await openLinked(page, PADANG);
    const [a, b] = await Promise.all([api(page, `${PADANG}?bahaya=longsor`), api(page, `${BANDUNG_BARAT}?bahaya=longsor`)]);
    await page.locator('[data-action="aw-compare"]').selectOption(BANDUNG_BARAT);
    const rows = page.locator('.aw-cmp__row');
    await expect(rows).toHaveCount(2);
    const high = (s) => s.bahaya.kelas.find((k) => k.id === 'tinggi');
    await expect(rows.nth(0)).toContainText(id.format(high(a).luas_km2));
    await expect(rows.nth(0)).toContainText(`${id.format(high(a).persen_wilayah)}%`);
    await expect(rows.nth(1)).toContainText(id.format(high(b).luas_km2));
    await expect(rows.nth(1)).toContainText(`${id.format(high(b).persen_wilayah)}%`);
    // Urutan menurut luas dan menurut bagian berbeda untuk pasangan ini: kalimatnya harus menyebutnya.
    if (high(b).luas_km2 > high(a).luas_km2 && high(b).persen_wilayah < high(a).persen_wilayah) {
      await expect(page.locator('[data-section="banding"] .aw-reading')).toContainText('Ukuran wilayah ikut menentukan');
    }
    // Pilihan pembanding bertahan saat bahaya diganti.
    await page.locator('#analysis-view [data-hazard="banjir"]').click();
    await ready(page);
    await expect(page.locator('.aw-cmp__row')).toHaveCount(2);
  });

  test('raster belum lengkap tidak menghasilkan angka gabungan di panel atau infografis', async ({ page }) => {
    await page.route(`**/api/analisis-wilayah/${PADANG}/tumpang-tindih**`, (route) =>
      fulfillJson(route, { kode: PADANG, status: 'belum_dimuat', belum_dimuat: ['banjir'], gabungan: null, irisan: null, banjir_tinggi: null, longsor_tinggi: null }));
    await openLinked(page, PADANG);
    const section = page.locator('[data-section="gabungan"]');
    await expect(section).toContainText('peta kelas banjir dan longsor belum lengkap');
    await expect(section).not.toContainText('km²');
    await page.locator('[data-action="aw-print"]').click();
    const part = sheetDialog(page).locator('.aw-dialog__scaler [data-part="gabungan"]');
    await expect(part).toHaveAttribute('data-state', 'belum_dimuat');
    await expect(part).toContainText('peta kelas banjir dan longsor belum lengkap');
  });

  test('gabungan kelas tinggi banjir dan longsor adalah luas unik', async ({ page }) => {
    await openLinked(page, BANDUNG_BARAT);
    const overlap = await api(page, `${BANDUNG_BARAT}/tumpang-tindih`);
    expect(Math.abs(overlap.gabungan.luas_km2 - (overlap.banjir_tinggi.luas_km2 + overlap.longsor_tinggi.luas_km2 - overlap.irisan.luas_km2))).toBeLessThan(0.01);
    const section = page.locator('[data-section="gabungan"]');
    await expect(section).toContainText(`${id.format(overlap.gabungan.persen_wilayah)}%`);
    await expect(section).toContainText('Menjumlahkan dua persentase saja akan menghitung irisan dua kali');
  });

  test('kelas terhadap medan: kalimat, grafik rentang, dan tabel memakai angka API; bahaya kedua tanpa menghitung ulang', async ({ page }) => {
    const errors = watchErrors(page);
    await openLinked(page, PADANG);
    await terrainReady(page);
    const medan = await api(page, `${PADANG}/medan?bahaya=longsor`);
    expect(medan.status).toBe('ada');
    // Tiap sel masuk tepat satu kelas.
    expect(medan.kelas.reduce((sum, k) => sum + k.sel, 0)).toBe(medan.seluruh.sel);
    const section = terrain(page);
    // Letaknya sesudah catatan kejadian, sebelum luas gabungan.
    const order = await page.locator('.aw-body [data-section]').evaluateAll((els) => els.map((el) => el.dataset.section));
    expect(order.indexOf('medan')).toBe(order.indexOf('riwayat') + 1);
    expect(order.indexOf('gabungan')).toBe(order.indexOf('medan') + 1);

    // Longsor: lereng disebut dan digambar lebih dulu. Angka di kanan tiap baris = nilai tengah dari API.
    const charts = section.locator('.aw-range');
    await expect(section.locator('.detail-subhead').first()).toContainText('Lereng');
    const measured = medan.kelas.filter((k) => k.lereng_derajat);
    expect(measured.length).toBeGreaterThan(0);
    for (const k of measured) {
      await expect(charts.nth(0).locator('.aw-range__row', { hasText: CLASS_LABELS[k.id] }).locator('.aw-range__value')).toHaveText(`${id.format(k.lereng_derajat.median)}°`);
      await expect(charts.nth(1).locator('.aw-range__row', { hasText: CLASS_LABELS[k.id] }).locator('.aw-range__value')).toHaveText(`${whole.format(k.elevasi_m.median)} m`);
    }
    await expect(charts.nth(0).locator('.aw-range__row.is-whole .aw-range__value')).toHaveText(`${id.format(medan.seluruh.lereng_derajat.median)}°`);
    await expect(charts.nth(0).locator('.aw-range__row')).toHaveCount(medan.kelas.length + 1);
    // Kalimat pembuka menyebut kelas tertinggi yang terukur (API mengurutkan dari kelas tinggi).
    const top = measured.find((k) => k.id !== 'tanpa_kelas') ?? measured[0];
    await expect(section.locator('.aw-lead')).toContainText(`${id.format(top.lereng_derajat.median)}° dan ${whole.format(top.elevasi_m.median)} m`);

    // Batang digambar pada sumbu yang tertulis: ujung kiri, ujung kanan, dan garis nilai
    // tengah baris itu jatuh di kuartil pertama, kuartil ketiga, dan nilai tengahnya.
    const drawn = await charts.nth(0).locator('.aw-range__row', { hasText: CLASS_LABELS[top.id] }).evaluate((row) => {
      const box = (selector) => row.querySelector(selector).getBoundingClientRect();
      const [track, bar, mid] = [box('.aw-range__track'), box('.aw-range__bar'), box('.aw-range__mid')];
      const max = Number(row.closest('.aw-range').querySelector('.aw-range__ticks span:last-child').textContent.replace('.', '').replace(',', '.'));
      const at = (x) => ((x - track.left) / track.width) * max;
      return { q1: at(bar.left), q3: at(bar.right), median: at(mid.left + mid.width / 2), max };
    });
    const q = top.lereng_derajat;
    expect(drawn.max).toBeGreaterThanOrEqual(q.q3);
    for (const key of ['q1', 'median', 'q3']) expect(Math.abs(drawn[key] - q[key]), `${key} pada sumbu 0–${drawn.max}`).toBeLessThan(drawn.max * 0.02);

    // Bagian ini menyebut nilainya saja. Kelas yang nilai tengahnya lebih besar daripada
    // kelas di atasnya (di data ini ada) tidak lagi diberi kotak "urutan kelas tidak
    // selalu searah": angkanya terbaca di grafik dan tabel, kesimpulannya tidak ditulis.
    await expect(section.locator('.aw-reading')).toHaveCount(0);
    await expect(section).not.toContainText(/lebih (besar|kecil) daripada|searah/);
    await expect(section).toContainText('bukan penjelasan sebab dan bukan model kerawanan');
    await expect(section).toContainText('lebih landai daripada di lapangan');

    // Tabel memuat angka yang sama, dan tetap terbuka saat panel disusun ulang (di sini
    // karena wilayah pembanding dipilih); rincian lain tidak ikut terbuka.
    const details = section.locator('details.aw-tableview');
    await details.locator('summary').click();
    const row = details.locator('tbody tr', { hasText: CLASS_LABELS[top.id] });
    await expect(row).toContainText(new Intl.NumberFormat('id-ID').format(top.sel));
    await expect(row).toContainText(`${whole.format(top.elevasi_m.median)} (${whole.format(top.elevasi_m.q1)}–${whole.format(top.elevasi_m.q3)})`);
    await expect(row).toContainText(`${id.format(q.median)} (${id.format(q.q1)}–${id.format(q.q3)})`);
    await page.locator('[data-action="aw-compare"]').selectOption(BANDUNG_BARAT);
    await expect(page.locator('.aw-cmp__row')).toHaveCount(2);
    expect(await terrain(page).locator('details.aw-tableview').evaluate((d) => d.open)).toBe(true);
    expect(await page.locator('.aw-body details').evaluateAll((all) => all.filter((d) => d.open).length)).toBe(1);

    // Bahaya kedua memakai sel dan elevasi yang sama; ketinggian disebut lebih dulu.
    await page.locator('#analysis-view [data-hazard="banjir"]').click();
    await ready(page);
    await terrainReady(page);
    const banjir = await api(page, `${PADANG}/medan?bahaya=banjir`);
    expect(banjir.seluruh).toEqual(medan.seluruh);
    await expect(terrain(page).locator('.detail-subhead').first()).toContainText('Ketinggian');
    const wet = banjir.kelas.find((k) => k.elevasi_m && k.id !== 'tanpa_kelas') ?? banjir.kelas.find((k) => k.elevasi_m);
    await expect(terrain(page).locator('.aw-lead')).toContainText(`${whole.format(wet.elevasi_m.median)} m dan ${id.format(wet.lereng_derajat.median)}°`);
    saveResult('analisis-wilayah-medan', { wilayah: PADANG, piksel_m: medan.piksel_m, sel: medan.seluruh.sel, longsor: medan.kelas, banjir: banjir.kelas });
    expect(errors).toEqual([]);
  });

  test('kelas terhadap medan: sumber elevasi gagal, coba lagi, data yang tiba saat cerita diputar, dan adegan ceritanya', async ({ page }) => {
    const errors = watchErrors(page);
    let mode = 'gagal';
    let release = null;
    await page.route(`**/api/analisis-wilayah/${PADANG}/medan**`, async (route) => {
      if (mode === 'gagal') return fulfillJson(route, { error: 'Data elevasi sedang tidak bisa diambil. Coba lagi beberapa saat lagi.', reason: 'elevasi_tidak_tersedia' }, 503);
      await new Promise((resolve) => (release = resolve));
      return fulfillJson(route, TERRAIN_SAMPLE);
    });
    await openLinked(page, PADANG);
    const section = terrain(page);
    await expect(section.locator('.aw-state')).toContainText('Bagian ini belum tersedia');
    await expect(section.locator('.aw-state')).toContainText('Server belum berhasil mengambil data elevasi');
    await expect(section.locator('.aw-state')).toContainText('Bagian lain di panel ini tetap berlaku');
    // Bagian lain memang tetap ada.
    await expect(page.locator('.aw-finding__value')).toBeVisible();
    await expect(page.locator('[data-section="gabungan"] .aw-sets')).toBeVisible({ timeout: 30_000 });

    // Coba lagi (dari papan ketik) memuat bagian ini saja; panel lain tidak dimuat ulang.
    // Tombolnya hilang saat bagian dimuat, jadi fokus pindah ke judul bagian itu.
    mode = 'tahan';
    await section.locator('[data-action="aw-terrain-retry"]').focus();
    await page.keyboard.press('Enter');
    await expect(section).toContainText('Menghitung ketinggian dan lereng tiap kelas');
    await expect(section.locator('h2')).toBeFocused();
    await expect(page.locator('.aw-finding__value')).toBeVisible();
    await expect.poll(() => typeof release).toBe('function');

    // Cerita dimulai selagi medan masih dihitung: tanpa angkanya dan tanpa medan 3D
    // (gerakan dikurangi), adegan medan tidak ada.
    const chapterTitles = () => page.locator('.aw-story__steps button').evaluateAll((buttons) => buttons.map((button) => button.title));
    await page.locator('[data-action="aw-story"]').click();
    await expect(page.locator('.aw-story__title')).toHaveText('Temuan utama');
    expect(await chapterTitles()).not.toContain('Bentuk medan');
    // Datanya tiba saat cerita diputar. Panelnya tersembunyi, jadi baru disusun ulang
    // begitu cerita selesai.
    const arrived = page.waitForResponse((response) => response.url().includes(`/api/analisis-wilayah/${PADANG}/medan`) && response.status() === 200);
    release();
    await arrived;
    await page.locator('[data-story="exit"]').click();
    await expect(section.locator('.aw-range')).toHaveCount(2);
    await expect(section.locator('.aw-lead')).toContainText('17,5° dan 560 m');
    await expect(section.locator('.aw-lead')).toContainText('sel tanpa kelas: 0,9° dan 12 m');
    // Kelas dengan 20 sel: jumlahnya ditulis, ringkasannya tidak.
    await expect(section.locator('.aw-range').first().locator('.aw-range__row.is-short')).toContainText('20 sel, terlalu sedikit untuk diringkas');
    await expect(section.locator('.aw-reading')).toHaveCount(0);

    // Cerita berikutnya memuat adegan medan di peta 2D, dengan angka yang sama.
    await page.locator('[data-action="aw-story"]').click();
    const titles = await chapterTitles();
    expect(titles).toContain('Bentuk medan');
    await page.locator('.aw-story__steps button').nth(titles.indexOf('Bentuk medan')).click();
    await expect(page.locator('.aw-story__title')).toHaveText('Bentuk medan');
    await expect(page.locator('html')).not.toHaveClass(/is-3d/);
    await expect(page.locator('.aw-story__figure strong')).toHaveText('17,5°');
    const beats = page.locator('.aw-story__text [data-beat]');
    await expect(beats).toHaveCount(5);
    await expect(beats.nth(0)).toHaveText('Nilai tengah lereng dan ketinggian sel kelas tinggi adalah 17,5 derajat dan 560 meter.');
    await expect(beats.nth(1)).toHaveText('Untuk sel tanpa kelas, 0,9 derajat dan 12 meter.');
    // Angkanya saja, dengan kalimat yang sama dengan panel (bentuk dibacakan): nilai tengah
    // tiap kelas berdampingan, lalu letak rentang tengahnya. Tidak ada "naik bersama
    // kelasnya" dan tidak ada "tidak membedakan kedua kelas".
    await expect(beats.nth(2)).toHaveText('Nilai tengah lereng sel kelas sedang 13 derajat dan kelas tinggi 17,5 derajat.');
    await expect(beats.nth(3)).toHaveText(
      'Separuh sel kelas tinggi berlereng 14 sampai 21,5 derajat, dan separuh sel kelas sedang 10 sampai 16 derajat: pada ketelitian angka ini kedua rentang itu beririsan.',
    );
    await expect(beats.nth(4)).toContainText('berpiksel sekitar 153 meter');
    // Tiap ketukan menyorot kelas yang sedang disebut: kelas tinggi, lalu bagian tanpa kelas.
    const opacities = () => classPaths(page).evaluateAll((paths) => paths.map((p) => Number(p.getAttribute('fill-opacity'))).sort());
    await expect(beats.nth(0)).toHaveClass(/is-now/);
    await expect.poll(opacities).toEqual([0.1, 0.1, 0.1, 0.8]);
    await expect(beats.nth(1)).toHaveClass(/is-now/, { timeout: 20_000 });
    await expect.poll(opacities).toEqual([0.1, 0.1, 0.1, 0.9]);
    await page.locator('[data-story="exit"]').click();
    await expect(page.locator('.aw-finding')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('bagian yang tiba belakangan tidak menggeser bagian yang sedang dibaca', async ({ page }) => {
    let release = null;
    await page.route(`**/api/analisis-wilayah/${PADANG}/medan**`, async (route) => {
      await new Promise((resolve) => (release = resolve));
      return fulfillJson(route, TERRAIN_SAMPLE);
    });
    await openLinked(page, PADANG);
    await expect(terrain(page)).toContainText('Menghitung ketinggian dan lereng tiap kelas');
    await expect(page.locator('[data-section="gabungan"] .aw-sets')).toBeVisible({ timeout: 30_000 });
    // Selama medan dihitung: temuannya ditulis "menyusul", dan sumber elevasi belum dicantumkan.
    const findings = page.locator('[data-section="temuan"]');
    await expect(findings).toContainText('Temuan dari medan menyusul begitu hitungannya selesai');
    await expect(findings.locator('[data-evidence="medan"]')).toHaveCount(0);
    await expect(page.locator('[data-section="sumber"]')).not.toContainText('Terrain Tiles');
    // Pengguna sedang membaca bagian fasilitas, di bawah bagian medan yang masih dihitung.
    const facilities = page.locator('[data-section="fasilitas"]');
    await facilities.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    const top = () => facilities.evaluate((el) => el.getBoundingClientRect().top);
    const height = () => terrain(page).evaluate((el) => el.getBoundingClientRect().height);
    const [before, loadingHeight] = [await top(), await height()];
    await expect.poll(() => typeof release).toBe('function');
    release();
    await terrainReady(page);
    // Bagian medan menjadi jauh lebih tinggi, tetapi bagian yang sedang dibaca tetap di tempatnya.
    expect((await height()) - loadingHeight).toBeGreaterThan(150);
    expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(2);
    // Temuan medan dan sumber elevasinya kini ada (bagian di atas yang sedang dibaca).
    await expect(findings.locator('[data-evidence="medan"] li')).toHaveCount(3);
    await expect(findings).not.toContainText('menyusul');
    await expect(page.locator('[data-section="sumber"]')).toContainText('Terrain Tiles');
  });

  test('kelas terhadap medan: wilayah tanpa sel dan sel yang terlalu sedikit ditulis apa adanya', async ({ page }) => {
    let answer = { ...TERRAIN_SAMPLE, status: 'tanpa_sel', kelas: [], seluruh: null };
    await page.route(`**/api/analisis-wilayah/${PADANG}/medan**`, (route) => fulfillJson(route, answer));
    await openLinked(page, PADANG);
    await expect(terrain(page)).toContainText('lebih kecil dari satu sel raster kelas');
    await expect(terrain(page).locator('.aw-range')).toHaveCount(0);

    const few = { sel: 29, elevasi_m: null, lereng_derajat: null };
    answer = { ...TERRAIN_SAMPLE, kelas: [{ id: 'tanpa_kelas', ...few }], seluruh: few };
    await page.goto(`/?analisis=${PADANG}`);
    await ready(page);
    await expect(terrain(page)).toContainText('hanya punya 29 sel raster kelas, terlalu sedikit untuk diringkas (paling sedikit 30 sel)');
    await expect(terrain(page).locator('.aw-range')).toHaveCount(0);
  });

  test('cerita peta: mulai dari tombol, jeda, lanjut, langkah, dan keluar', async ({ page }) => {
    const errors = watchErrors(page);
    await openLinked(page, PADANG);
    // Cerita tidak berjalan sendiri.
    await expect(page.locator('.aw-story')).toBeHidden();
    await page.locator('[data-action="aw-story"]').click();
    const storyTitle = page.locator('.aw-story__title');
    await expect(storyTitle).toHaveText('Temuan utama');
    await expect(page.locator('html')).toHaveClass(/is-story/);
    const summary = await api(page, `${PADANG}?bahaya=longsor`);
    // Narasi adegan pertama memuat angka dari data yang sama dengan panel.
    await expect(page.locator('.aw-story__text')).toContainText(summary.wilayah.nama);
    await expect(page.locator('.aw-story__text')).toContainText('InaRISK BNPB');

    // Jeda menghentikan perpindahan adegan.
    await page.locator('[data-story="toggle"]').click();
    await expect(page.locator('[data-story="toggle"]')).toContainText('Lanjut');
    const count = await page.locator('.aw-story__count').innerText();
    const total = Number(count.match(/dari (\d+)/)[1]);
    await page.waitForTimeout(1_500);
    await expect(page.locator('.aw-story__count')).toHaveText(count);

    // Melangkah sampai akhir: tiap adegan punya narasi, dan tidak ada adegan kosong.
    const scenes = [await storyTitle.innerText()];
    for (let i = 1; i < total; i++) {
      await page.locator('[data-story="next"]').click();
      await expect(page.locator('.aw-story__count')).toHaveText(`Adegan ${i + 1} dari ${total}`);
      expect((await page.locator('.aw-story__text').innerText()).length).toBeGreaterThan(60);
      scenes.push(await storyTitle.innerText());
    }
    expect(scenes.at(-1)).toBe('Cara membaca hasil ini');
    await expect(page.locator('.aw-story__text')).toContainText('peringatan resmi BMKG, PVMBG, dan BPBD');
    await expect(page.locator('[data-story="next"]')).toBeDisabled();
    await page.locator('[data-story="prev"]').click();
    await expect(page.locator('.aw-story__count')).toHaveText(`Adegan ${total - 1} dari ${total}`);

    // Suara: bila perangkat tidak punya suara Indonesia, tombolnya mati dan teks tetap lengkap.
    const voice = page.locator('[data-story="voice"]');
    if (await voice.isDisabled()) await expect(page.locator('.aw-story__note')).toContainText('Narasi tampil sebagai teks');

    await page.keyboard.press('Escape');
    await expect(page.locator('.aw-story')).toBeHidden();
    await expect(page.locator('.aw-finding')).toBeVisible();
    await expect(page.locator('html')).not.toHaveClass(/is-story/);
    saveResult('analisis-wilayah-cerita', { wilayah: summary.wilayah.nama, adegan: scenes });
    expect(errors).toEqual([]);
  });

  test('cerita sebagai panggung: pembuka dari provinsi, kalimat ditandai, bab, papan ketik, jeda saat peta digeser', async ({ page }) => {
    const errors = watchErrors(page);
    await openLinked(page, PADANG);
    const legend = page.locator('.map-legend');
    await expect(legend).toHaveClass(/is-open/);
    await page.locator('[data-action="aw-story"]').click();
    const toggle = page.locator('[data-story="toggle"]');
    const count = page.locator('.aw-story__count');
    const beats = page.locator('.aw-story__text [data-beat]');
    await expect(toggle).toContainText('Jeda');

    // Petanya menjadi panggung: legenda dan alat peta dilipat, kolom cari disembunyikan,
    // dan kunci warna kelas pindah ke kartu cerita.
    await expect(legend).not.toHaveClass(/is-open/);
    expect(await visibleToolGroups(page)).toEqual(['fold']);
    await expect(page.locator('#search')).toBeHidden();
    await expect(page.locator('.aw-story__key li')).toHaveCount((await api(page, `${PADANG}?bahaya=longsor`)).bahaya.kelas.filter((k) => k.luas_km2 > 0).length + 1);

    // Ketukan pertama: pandangan provinsi. Garis besar provinsinya tampil, kelas belum,
    // dan kalimat pertama yang ditandai.
    await expect(beats.nth(0)).toHaveClass(/is-now/);
    await expect(beats.nth(0)).toContainText('berada di Sumatera Barat');
    await expect(page.locator('.leaflet-analysis-line-pane path')).toHaveCount(3);
    expect(await classPaths(page).evaluateAll((paths) => paths.every((path) => path.getAttribute('fill-opacity') === '0'))).toBe(true);
    // Ketukan kedua: kamera ke wilayahnya, kelas tinggi muncul, garis provinsi hilang.
    await expect(beats.nth(1)).toHaveClass(/is-now/, { timeout: 15_000 });
    await expect(beats.nth(0)).not.toHaveClass(/is-now/);
    await expect(page.locator('.leaflet-analysis-line-pane path')).toHaveCount(2);
    expect(await classPaths(page).evaluateAll((paths) => paths.filter((path) => Number(path.getAttribute('fill-opacity')) > 0).length)).toBe(1);
    await expect.poll(() => outlineVisibleShare(page)).toBeGreaterThan(0.98);

    // Papan ketik: K menjeda (adegan tampil utuh, tanpa kalimat yang ditandai), panah
    // berpindah adegan, Home kembali ke awal.
    await page.keyboard.press('k');
    await expect(toggle).toContainText('Lanjut');
    await expect(page.locator('.aw-story__text .is-now')).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    await expect(count).toContainText('Adegan 2 dari');
    await page.keyboard.press('ArrowLeft');
    await expect(count).toContainText('Adegan 1 dari');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Home');
    await expect(count).toContainText('Adegan 1 dari');

    // Bab: tiap adegan bisa dituju langsung, dan namanya terbaca pembaca layar.
    const chapters = page.locator('.aw-story__steps button');
    await expect(chapters.nth(1)).toHaveAttribute('aria-label', 'Adegan 2: Sebaran kelas');
    await chapters.nth(1).click();
    await expect(count).toContainText('Adegan 2 dari');
    await expect(chapters.nth(1)).toHaveAttribute('aria-current', 'step');
    // Saat dijeda peta bebas dijelajahi: kelas bisa disorot dengan klik.
    await expect.poll(() => outlineVisibleShare(page)).toBeGreaterThan(0.98);

    // Adegan "Bagian terluas" menjawab pertanyaan adegan sebelumnya dengan angka dari
    // API: bidang kelas tinggi terluas yang bersambung, dan kamera mendekat ke sana.
    const patch = (await api(page, `${PADANG}?bahaya=longsor`)).bahaya.petak_tinggi;
    expect(patch.terluas_km2).toBeGreaterThan(0);
    await expect(chapters.nth(2)).toHaveAttribute('aria-label', 'Adegan 3: Bagian terluas');
    await chapters.nth(2).click();
    await expect(page.locator('.aw-story__figure strong')).toHaveText(`${id.format(patch.terluas_km2)} km²`);
    await expect(page.locator('.aw-story__text')).toContainText(`${id.format(patch.persen_kelas)} persen dari seluruh kelas tinggi`);
    expect(await classPaths(page).evaluateAll((paths) => paths.filter((path) => Number(path.getAttribute('fill-opacity')) > 0).length)).toBe(1);

    // Berpindah adegan secepat mungkin (provinsi, wilayah, bagian wilayah) tidak boleh
    // meninggalkan lapisan peta pada zoom yang lama: tidak ada ubin lama yang tersisa
    // dalam keadaan diperbesar.
    for (const i of [0, 2, 1, 0, 1]) await chapters.nth(i).click();
    await expect(count).toContainText('Adegan 2 dari');
    await expect
      .poll(() => page.locator('.leaflet-tile-container').evaluateAll((levels) => Math.max(...levels.map((level) => Number(level.style.transform.match(/scale\(([^)]+)\)/)?.[1] ?? 1)))))
      .toBeLessThan(2);
    await expect.poll(() => outlineVisibleShare(page)).toBeGreaterThan(0.98);

    // Menggeser peta saat cerita diputar menjedanya, dengan keterangan.
    await toggle.click();
    await expect(toggle).toContainText('Jeda');
    const map = await page.locator('#map').boundingBox();
    const from = { x: map.x + map.width * 0.75, y: map.y + map.height * 0.3 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 90, from.y + 40, { steps: 6 });
    await page.mouse.up();
    await expect(toggle).toContainText('Lanjut');
    await expect(page.locator('.aw-story__note')).toContainText('Cerita dijeda karena peta digerakkan');
    // Lanjut mengembalikan pandangan adegan itu.
    await toggle.click();
    await expect(toggle).toContainText('Jeda');
    await expect.poll(() => outlineVisibleShare(page)).toBeGreaterThan(0.98);

    // Adegan penutup menawarkan infografis; cerita ditutup dan legenda kembali terbuka.
    await page.keyboard.press('k');
    await chapters.last().click();
    await page.locator('[data-story="print"]').click();
    await expect(page.locator('dialog.aw-dialog[open] .aw-sheet h1')).toHaveText('Kota Padang');
    await expect(page.locator('.aw-story')).toBeHidden();
    await expect(page.locator('html')).not.toHaveClass(/is-story/);
    await page.keyboard.press('Escape');
    await expect(legend).toHaveClass(/is-open/);
    await expect(page.locator('#search')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('infografis: pratinjau, lembar siap cetak, dan PDF satu halaman A4', async ({ page, browserName }) => {
    const errors = watchErrors(page);
    await openLinked(page, BANDUNG_BARAT);
    await expect(page.locator('[data-section="gabungan"] .aw-sets')).toBeVisible({ timeout: 30_000 });
    await page.locator('[data-action="aw-print"]').click();
    const dialog = page.locator('dialog.aw-dialog[open]');
    await expect(dialog.locator('.aw-sheet h1')).toHaveText('Kabupaten Bandung Barat');
    // Peta lembar digambar dari poligon kelas (bukan ubin luar), jadi tidak pernah kosong.
    expect(await dialog.locator('.aw-sheet__map path').count()).toBeGreaterThan(4);
    await expect(dialog.locator('.aw-sheet__map')).toContainText('km');
    await expect(dialog.locator('.aw-sheet__foot')).toContainText('InaRISK BNPB');
    await expect(dialog.locator('.aw-sheet__foot')).toContainText('bukan lokasi yang pasti terdampak');
    await expect(page.locator('#aw-print .aw-sheet')).toBeAttached();
    // Tidak ada isi yang melewati tepi bawah lembar.
    const overflow = await dialog.locator('.aw-sheet').evaluate((sheet) => {
      const bottom = sheet.getBoundingClientRect().bottom;
      return [...sheet.querySelectorAll('*')].filter((el) => el.getBoundingClientRect().bottom > bottom + 0.5).length;
    });
    expect(overflow).toBe(0);

    if (browserName === 'chromium') {
      const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
      expect((pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length).toBe(1);
      const [, , width, height] = /\/MediaBox\s*\[([^\]]+)\]/.exec(pdf)[1].trim().split(/\s+/).map(Number);
      // A4 = 595 × 842 pt.
      expect(Math.round(width)).toBe(595);
      expect(Math.round(height)).toBe(842);
    }

    await page.keyboard.press('Escape');
    await expect(page.locator('dialog.aw-dialog')).toHaveCount(0);
    await expect(page.locator('#aw-print')).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveClass(/has-sheet/);
    expect(errors).toEqual([]);
  });

  test('infografis berseri: satu pokok per halaman dengan angka API, PDF sebanyak halamannya, lalu kembali ke satu halaman', async ({ page, browserName }) => {
    const errors = watchErrors(page);
    await openLinked(page, PADANG);
    await terrainReady(page);
    await expect(page.locator('[data-section="gabungan"] .aw-sets')).toBeVisible({ timeout: 30_000 });
    const [summary, medan] = await Promise.all([api(page, `${PADANG}?bahaya=longsor`), api(page, `${PADANG}/medan?bahaya=longsor`)]);
    await page.locator('[data-action="aw-print"]').click();
    const dialog = page.locator('dialog.aw-dialog[open]');
    const sheets = dialog.locator('.aw-dialog__scaler .aw-sheet');
    // Bawaan tetap satu halaman ringkas.
    await expect(sheets).toHaveCount(1);
    await expect(dialog.locator('[data-mode="ringkas"]')).toHaveAttribute('aria-pressed', 'true');

    // Halaman seri mengikuti data: pokok yang datanya tidak ada tidak dibuatkan halaman.
    const expected = ['temuan'];
    if (summary.bahaya.petak_tinggi) expected.push('petak');
    if (medan.status === 'ada') expected.push('medan');
    if (summary.riwayat.status === 'ada') expected.push('catatan');
    expected.push('indikasi', 'metode');
    const series = dialog.locator('[data-mode="seri"]');
    await expect(series).toHaveText(`Seri ${expected.length} halaman`);
    await series.click();
    await expect(series).toHaveAttribute('aria-pressed', 'true');
    await expect(sheets).toHaveCount(expected.length);
    expect(await sheets.evaluateAll((all) => all.map((sheet) => sheet.dataset.page))).toEqual(expected);
    // Salinan yang dicetak memuat halaman yang sama dengan pratinjau.
    expect(await page.locator('#aw-print .aw-sheet').evaluateAll((all) => all.map((sheet) => sheet.dataset.page))).toEqual(expected);

    // Tiap halaman bernomor, dan isinya berakhir di atas kaki halaman.
    const pages = await sheets.evaluateAll((all) =>
      all.map((sheet) => {
        const body = sheet.querySelector('.aw-page__body');
        const foot = sheet.querySelector('.aw-sheet__foot').getBoundingClientRect();
        const end = Math.max(...[...body.children].map((el) => el.getBoundingClientRect().bottom));
        return {
          no: sheet.querySelector('.aw-page__no').textContent,
          folio: sheet.querySelector('.aw-page__folio span:last-child').textContent,
          fits: end <= foot.top + 0.5 && body.scrollHeight <= body.clientHeight + 1,
          footInside: foot.bottom <= sheet.getBoundingClientRect().bottom + 0.5,
        };
      }),
    );
    pages.forEach((p, i) => {
      expect(p.no).toBe(String(i + 1));
      expect(p.folio).toBe(`Halaman ${i + 1} dari ${expected.length}`);
      expect(p.fits, `isi halaman ${i + 1} muat`).toBe(true);
      expect(p.footInside, `kaki halaman ${i + 1} di dalam lembar`).toBe(true);
    });

    // Angka tiap halaman berasal dari jawaban API yang sama dengan panel.
    const sheet = (key) => dialog.locator(`.aw-dialog__scaler .aw-sheet[data-page="${key}"]`);
    const high = summary.bahaya.kelas.find((k) => k.id === 'tinggi');
    await expect(sheet('temuan').locator('.aw-page__title h1')).toHaveText(summary.wilayah.nama);
    await expect(sheet('temuan').locator('.aw-sheet__value')).toHaveText(`${id.format(high.persen_wilayah)}%`);
    expect(await sheet('temuan').locator('.aw-sheet__map path').count()).toBeGreaterThan(4);
    if (summary.bahaya.petak_tinggi) {
      const patch = summary.bahaya.petak_tinggi;
      await expect(sheet('petak').locator('.aw-sheet__value')).toHaveText(`${id.format(patch.terluas_km2)} km²`);
      await expect(sheet('petak')).toContainText(`${id.format(patch.persen_kelas)}%`);
      // Peta halaman ini dimuat ke kotak bidang terluas dari API. Poligon yang ditegaskan
      // (dipilih di browser dari geometri kelas tinggi) harus bidang yang sama: ia
      // berada di tengah gambar dan memenuhi kotak itu pada sisi yang membatasi.
      const emphasis = await sheet('petak')
        .locator('.aw-page__map > svg path[stroke-width="2.2"]')
        .evaluate((path) => {
          const box = path.getBBox();
          const view = path.ownerSVGElement.viewBox.baseVal;
          return { dx: box.x + box.width / 2 - view.width / 2, dy: box.y + box.height / 2 - view.height / 2, fillX: box.width / ((view.width - 36) / 1.36), fillY: box.height / ((view.height - 36) / 1.36) };
        });
      expect(Math.abs(emphasis.dx)).toBeLessThan(2);
      expect(Math.abs(emphasis.dy)).toBeLessThan(2);
      expect(Math.max(emphasis.fillX, emphasis.fillY)).toBeGreaterThan(0.98);
      expect(Math.max(emphasis.fillX, emphasis.fillY)).toBeLessThan(1.02);
      await expect(sheet('petak').locator('.aw-page__locator rect[stroke-dasharray]')).toHaveCount(1);
    }
    if (medan.status === 'ada') {
      const top = medan.kelas.find((k) => k.lereng_derajat && k.id !== 'tanpa_kelas') ?? medan.kelas.find((k) => k.lereng_derajat);
      // Angka besar halaman = nilai tengah lereng kelas tertinggi yang terukur; ketinggiannya di kalimat di bawahnya.
      await expect(sheet('medan').locator('.aw-sheet__value')).toHaveText(`${id.format(top.lereng_derajat.median)}°`);
      await expect(sheet('medan').locator('.aw-sheet__hero')).toContainText(`${whole.format(top.elevasi_m.median)} m`);
      await expect(sheet('medan').locator('.aw-sheet__hero')).toContainText(`${id.format(medan.seluruh.lereng_derajat.median)}° untuk seluruh sel wilayah`);
      await expect(sheet('medan').locator('.aw-range')).toHaveCount(2);
      // Peta letak kelas ada di halaman itu, dengan skala batangnya.
      expect(await sheet('medan').locator('.aw-page__fig .aw-sheet__map path').count()).toBeGreaterThan(4);
      await expect(sheet('medan').locator('.aw-page__fig .aw-sheet__map')).toContainText('km');
      await expect(sheet('medan')).toContainText('bukan penjelasan sebab dan bukan model kerawanan');
      // Temuan medan selain angka besarnya: kalimat yang sama dengan panel.
      const inPanel = await page.locator('[data-section="temuan"] [data-evidence="medan"] li:not([data-finding="medan-fokus"])').allInnerTexts();
      expect(inPanel.length).toBeGreaterThan(0);
      expect(await sheet('medan').locator('.aw-page__read li').allInnerTexts()).toEqual(inPanel);
    }
    if (summary.riwayat.status === 'ada') {
      await expect(sheet('catatan').locator('.aw-sheet__value')).toHaveText(new Intl.NumberFormat('id-ID').format(summary.riwayat.jumlah));
      await expect(sheet('catatan')).toContainText('bukan frekuensi longsor sebenarnya');
    }
    if (summary.indikasi.status === 'ada') {
      await expect(sheet('indikasi').locator('.aw-page__level .level-pill')).toHaveText(summary.indikasi.label);
      if (summary.indikasi.aturan) {
        // Tiga hari dalam satu bagan: hujan, skor terhadap ambang, dan level tiap hari.
        const rows = sheet('indikasi').locator('.aw-score--full .aw-score__row:not(.aw-score__head):not(.aw-score__axis)');
        await expect(rows).toHaveCount(summary.indikasi.hari.length);
        for (const [i, day] of summary.indikasi.hari.entries()) {
          await expect(rows.nth(i).locator('.aw-score__num')).toHaveText(new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(day.hujan_mm));
          await expect(rows.nth(i).locator('.level-pill')).toHaveText(day.label);
          if (day.uraian?.cocok) await expect(rows.nth(i).locator('.aw-score__value')).toHaveText(new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(day.uraian.skor));
        }
        // Titik penentu digambar di peta kecil halaman itu.
        if (summary.indikasi.titik) await expect(sheet('indikasi').locator('.aw-page__fig .aw-sheet__map circle')).toHaveCount(1);
      }
    }
    await expect(sheet('indikasi')).toContainText('bukan peringatan resmi');
    await expect(sheet('metode').locator('ol.aw-method > li')).toHaveCount(5);
    // Daftar sumber = sumber yang dipakai seri ini: yang di ringkasan, dan sumber elevasi
    // karena halaman medan ada. Tidak ada yang "tidak dimuat" pada seri lengkap ini.
    expect(await listedSources(page)).toEqual([...summary.sumber.map((s) => s.id), ...(medan.status === 'ada' ? ['terrain-tiles'] : [])]);
    if (expected.length === 6) await expect(sheet('metode').locator('[data-part="tidak-dimuat"]')).toHaveCount(0);

    // Halaman pertama: yang terbaca dari data, dengan nomor halaman rinciannya.
    const read = sheet('temuan').locator('.aw-page__read');
    if (summary.bahaya.petak_tinggi) {
      await expect(read.locator('[data-finding="petak"]')).toContainText(`${id.format(summary.bahaya.petak_tinggi.terluas_km2)} km²`);
      await expect(read.locator('[data-finding="petak"] .aw-page__ref')).toHaveText(`hal. ${expected.indexOf('petak') + 1}`);
    }
    if (medan.status === 'ada') {
      // Satu kalimat medan saja di halaman pertama: nilai tengah tiap kelas bila paling
      // sedikit dua kelas terukur; letak rentang tengahnya ada di halaman medan.
      const measuredClasses = medan.kelas.filter((k) => k.lereng_derajat && k.id !== 'tanpa_kelas').length;
      await expect(read.locator('[data-finding^="medan"]')).toHaveCount(1);
      await expect(read.locator(`[data-finding="${measuredClasses >= 2 ? 'medan-kelas' : 'medan-fokus'}"] .aw-page__ref`)).toHaveText(`hal. ${expected.indexOf('medan') + 1}`);
      await expect(read).not.toContainText('rentang');
    }
    await expect(read.locator('[data-finding="indikasi"] .aw-page__ref')).toHaveText(`hal. ${expected.indexOf('indikasi') + 1}`);
    await expect(read.locator('[data-finding="kelas"]')).toHaveCount(0);
    // Tidak ada halaman yang perlu dirapatkan pada wilayah ini.
    expect(await sheets.evaluateAll((all) => all.filter((s) => s.classList.contains('aw-sheet--compact')).length)).toBe(0);

    if (browserName === 'chromium') {
      const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
      expect((pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length).toBe(expected.length);
      const [, , width, height] = /\/MediaBox\s*\[([^\]]+)\]/.exec(pdf)[1].trim().split(/\s+/).map(Number);
      expect([Math.round(width), Math.round(height)]).toEqual([595, 842]);
    }

    // Kembali ke satu halaman: pratinjau dan salinan cetak ikut berganti.
    await dialog.locator('[data-mode="ringkas"]').click();
    await expect(sheets).toHaveCount(1);
    await expect(page.locator('#aw-print .aw-sheet')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog.aw-dialog')).toHaveCount(0);
    saveResult('analisis-wilayah-infografis-seri', { wilayah: summary.wilayah.nama, halaman: expected });
    expect(errors).toEqual([]);
  });

  test('infografis saat medan masih dihitung: seri diberi keterangan, tetap bisa dicetak, dan "Perbarui seri" menambahkan halaman medan tanpa menutup dialog', async ({ page, browserName }) => {
    const errors = watchErrors(page);
    const hold = await holdTerrain(page, PADANG);
    await openLinked(page, PADANG);
    await expect(page.locator('[data-section="gabungan"] .aw-sets')).toBeVisible({ timeout: 30_000 });
    await expect(terrain(page)).toContainText('Menghitung ketinggian dan lereng tiap kelas');
    const summary = await api(page, `${PADANG}?bahaya=longsor`);
    const without = expectedSeries(summary, { medan: false });
    const withTerrain = expectedSeries(summary, { medan: true });

    await page.locator('[data-action="aw-print"]').click();
    const dialog = sheetDialog(page);
    const note = dialog.locator('.aw-dialog__notes');
    const series = dialog.locator('[data-mode="seri"]');
    // Keterangan: seri belum memuat halaman medan. Belum ada yang bisa diperbarui.
    await expect(note.locator('[data-note="medan"]')).toHaveAttribute('data-kind', 'memuat');
    await expect(note).toContainText('masih dihitung, jadi seri ini belum memuat halaman medan');
    await expect(dialog.locator('[data-action="refresh"]')).toHaveCount(0);
    await expect(series).toHaveText(`Seri ${without.length} halaman`);
    await series.click();
    expect(await seriesKeys(page)).toEqual(without);
    // Halaman penutup menuliskan apa yang tidak dimuat dan mengapa; sumber elevasi tidak
    // dicantumkan karena tidak ada datanya di seri ini.
    const absent = dialog.locator('.aw-dialog__scaler [data-absent="medan"]');
    await expect(absent).toHaveAttribute('data-state', 'memuat');
    await expect(absent).toContainText('belum selesai dihitung saat seri ini dibuat');
    expect(await listedSources(page)).toEqual(summary.sumber.map((s) => s.id));
    await expect(dialog.locator('.aw-dialog__stage')).not.toContainText('Terrain Tiles');
    // Versi yang tersedia tetap bisa dicetak.
    await expect(dialog.locator('[data-action="print"]')).toBeEnabled();
    if (browserName === 'chromium') expect(await pdfPages(page)).toBe(without.length);

    // Hitungannya selesai selagi pratinjau terbuka: lembar tidak berubah sendiri; yang
    // berubah keterangannya, dengan tawaran "Perbarui seri".
    await hold.arrive();
    await expect(note.locator('[data-note="medan"]')).toHaveAttribute('data-kind', 'tiba');
    await expect(note).toContainText('Halaman medan bisa ditambahkan ke seri');
    expect(await seriesKeys(page)).toEqual(without);
    await expect(series).toHaveText(`Seri ${without.length} halaman`);
    await expect(absent).toHaveCount(1);
    const stamp = () => dialog.locator('.aw-dialog__scaler .aw-page__folio span:first-child').first().innerText();
    const madeAt = await stamp();

    // "Perbarui seri" dari papan ketik: halaman medan masuk di tempatnya, bentuk tetap
    // seri, salinan cetak ikut, dan dialog tidak ditutup.
    const refresh = dialog.locator('[data-action="refresh"]');
    await expect(refresh).toHaveText('Perbarui seri');
    await refresh.focus();
    await page.keyboard.press('Enter');
    expect(await seriesKeys(page)).toEqual(withTerrain);
    expect(await printedKeys(page)).toEqual(withTerrain);
    await expect(series).toHaveText(`Seri ${withTerrain.length} halaman`);
    await expect(series).toHaveAttribute('aria-pressed', 'true');
    await expect(note).toContainText(`Diperbarui: seri kini ${withTerrain.length} halaman, memuat halaman medan.`);
    await expect(refresh).toHaveCount(0);
    await expect(note.locator('[data-note="medan"]')).toHaveCount(0);
    await expect(dialog.locator('.aw-dialog__stage')).toBeFocused();
    // Halaman medan memuat angka jawaban itu; halaman penutup dan nomor halaman ikut benar.
    const terrainPage = dialog.locator('.aw-dialog__scaler .aw-sheet[data-page="medan"]');
    await expect(terrainPage.locator('.aw-sheet__value')).toHaveText('17,5°');
    await expect(terrainPage.locator('.aw-page__folio span:last-child')).toHaveText(`Halaman ${withTerrain.indexOf('medan') + 1} dari ${withTerrain.length}`);
    await expect(absent).toHaveCount(0);
    expect(await listedSources(page)).toEqual([...summary.sumber.map((s) => s.id), 'terrain-tiles']);
    await expect(dialog.locator('.aw-dialog__scaler .aw-sheet[data-page="temuan"] [data-finding^="medan"] .aw-page__ref')).toHaveText(`hal. ${withTerrain.indexOf('medan') + 1}`);
    // Ringkasannya tetap potret semula: waktu pembuatan lembar tidak berubah.
    expect(await stamp()).toBe(madeAt);
    if (browserName === 'chromium') expect(await pdfPages(page)).toBe(withTerrain.length);
    // Bentuk satu halaman tidak memuat bagian medan, jadi tetap tanpa sumber elevasi.
    await dialog.locator('[data-mode="ringkas"]').click();
    await expect(dialog.locator('.aw-sheet__credits')).not.toContainText('Terrain Tiles');
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog.aw-dialog')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('infografis saat sumber elevasi gagal: versi yang tersedia tetap tercetak, "Coba lagi" dari dialog, lalu "Perbarui seri"', async ({ page, browserName }) => {
    const errors = watchErrors(page);
    const hold = await holdTerrain(page, PADANG);
    hold.mode = 'gagal';
    await openLinked(page, PADANG);
    await expect(terrain(page).locator('.aw-state')).toContainText('Bagian ini belum tersedia');
    const summary = await api(page, `${PADANG}?bahaya=longsor`);
    const without = expectedSeries(summary, { medan: false });

    await page.locator('[data-action="aw-print"]').click();
    const dialog = sheetDialog(page);
    const note = dialog.locator('.aw-dialog__notes');
    await expect(note.locator('[data-note="medan"]')).toHaveAttribute('data-kind', 'gagal');
    await expect(note).toContainText('Server belum berhasil mengambil data elevasi');
    await expect(note).toContainText('Seri ini tanpa halaman medan; halaman lain tetap berlaku dan bisa dicetak');
    await expect(dialog.locator('[data-action="refresh"]')).toHaveCount(0);
    await dialog.locator('[data-mode="seri"]').click();
    expect(await seriesKeys(page)).toEqual(without);
    const absent = dialog.locator('.aw-dialog__scaler [data-absent="medan"]');
    await expect(absent).toHaveAttribute('data-state', 'gagal');
    await expect(absent).toContainText('data elevasi tidak berhasil diambil saat seri ini dibuat');
    expect(await listedSources(page)).toEqual(summary.sumber.map((s) => s.id));
    // Tidak ada rincian teknis kegagalan di lembar atau di keterangannya.
    await expect(dialog).not.toContainText(/503|stack|amazonaws/i);
    await expect(dialog.locator('[data-action="print"]')).toBeEnabled();
    if (browserName === 'chromium') expect(await pdfPages(page)).toBe(without.length);

    // "Coba lagi" dari dialog (papan ketik): bagian medan dimuat ulang, panel di
    // belakangnya ikut, dan fokus pindah ke pratinjau karena tombolnya hilang.
    hold.mode = 'tahan';
    const retry = dialog.locator('[data-action="retry-terrain"]');
    await retry.focus();
    await page.keyboard.press('Enter');
    await expect(note.locator('[data-note="medan"]')).toHaveAttribute('data-kind', 'memuat');
    await expect(retry).toHaveCount(0);
    await expect(dialog.locator('.aw-dialog__stage')).toBeFocused();
    await expect(terrain(page)).toContainText('Menghitung ketinggian dan lereng tiap kelas');
    expect(await seriesKeys(page)).toEqual(without);

    await hold.arrive();
    await expect(note.locator('[data-note="medan"]')).toHaveAttribute('data-kind', 'tiba');
    await dialog.locator('[data-action="refresh"]').click();
    expect(await seriesKeys(page)).toEqual(expectedSeries(summary, { medan: true }));
    await expect(absent).toHaveCount(0);
    await page.keyboard.press('Escape');
    // Panel di belakangnya juga sudah memuat bagian medan.
    await expect(terrain(page).locator('.aw-range')).toHaveCount(2);
    expect(errors).toEqual([]);
  });

  test('infografis: medan yang memang tidak ada ditulis sebabnya; jawaban untuk bahaya atau wilayah lain tidak pernah dipakai', async ({ page }) => {
    let answer = { ...TERRAIN_SAMPLE, status: 'tanpa_sel', kelas: [], seluruh: null };
    await page.route(`**/api/analisis-wilayah/${PADANG}/medan**`, (route) => fulfillJson(route, answer));
    await openLinked(page, PADANG);
    await expect(terrain(page)).toContainText('lebih kecil dari satu sel raster kelas');
    const summary = await api(page, `${PADANG}?bahaya=longsor`);
    const without = expectedSeries(summary, { medan: false });
    await page.locator('[data-action="aw-print"]').click();
    const dialog = sheetDialog(page);
    const note = dialog.locator('.aw-dialog__notes');
    // Bukan "masih dimuat" dan bukan "gagal": tidak ada tombol untuk hal yang memang tidak ada.
    await expect(note.locator('[data-note="medan"]')).toHaveAttribute('data-kind', 'tidak-ada');
    await expect(note).toContainText('Seri ini tanpa halaman medan. Wilayah ini lebih kecil dari satu sel raster kelas');
    await expect(dialog.locator('[data-action="refresh"], [data-action="retry-terrain"]')).toHaveCount(0);
    await dialog.locator('[data-mode="seri"]').click();
    expect(await seriesKeys(page)).toEqual(without);
    const absent = dialog.locator('.aw-dialog__scaler [data-absent="medan"]');
    await expect(absent).toHaveAttribute('data-state', 'tidak_ada');
    await expect(absent).toContainText('wilayah ini lebih kecil dari satu sel raster kelas');
    expect(await listedSources(page)).toEqual(summary.sumber.map((s) => s.id));
    await page.keyboard.press('Escape');

    // Jawaban yang isinya untuk bahaya lain, lalu untuk wilayah lain: angkanya tidak
    // tampil di panel, di temuan, maupun di lembar.
    for (const wrong of [{ ...TERRAIN_SAMPLE, bahaya: 'banjir' }, { ...TERRAIN_SAMPLE, kode: BANDUNG_BARAT }]) {
      answer = wrong;
      await page.goto(`/?analisis=${PADANG}`);
      await ready(page);
      await expect(terrain(page).locator('.aw-state')).toContainText('bukan untuk wilayah dan bahaya yang sedang dibuka');
      await expect(terrain(page).locator('.aw-range')).toHaveCount(0);
      await expect(page.locator('[data-section="temuan"] [data-evidence="medan"]')).toHaveCount(0);
      await expect(page.locator('[data-section="sumber"]')).not.toContainText('Terrain Tiles');
      await page.locator('[data-action="aw-print"]').click();
      await expect(note.locator('[data-note="medan"]')).toHaveAttribute('data-kind', 'gagal');
      await dialog.locator('[data-mode="seri"]').click();
      expect(await seriesKeys(page)).toEqual(without);
      await expect(dialog).not.toContainText('17,5°');
      await expect(dialog.locator('.aw-dialog__stage')).not.toContainText('Terrain Tiles');
      await page.keyboard.press('Escape');
    }
  });

  test('infografis: poligon peta ditunggu, luas gabungan yang terlambat ditawarkan lewat "Perbarui lembar", dan sumber banjir tanpa arsip longsor', async ({ page }) => {
    const errors = watchErrors(page);
    const held = { peta: null, gabungan: null };
    await page.route(`**/api/analisis-wilayah/${PADANG}/peta**`, async (route) => {
      await new Promise((resolve) => (held.peta = resolve));
      return route.continue();
    });
    await page.route(`**/api/analisis-wilayah/${PADANG}/tumpang-tindih**`, async (route) => {
      await new Promise((resolve) => (held.gabungan = resolve));
      return route.continue();
    });
    // Medan dijawab langsung, supaya yang terlambat di sini hanya peta dan luas gabungan.
    await page.route(`**/api/analisis-wilayah/${PADANG}/medan**`, (route) => fulfillJson(route, { ...TERRAIN_SAMPLE, bahaya: 'banjir' }));
    await page.goto(`/?analisis=${PADANG}&bahaya=banjir`);
    await expect(page.locator('.aw-finding')).toBeVisible({ timeout: 60_000 });
    await expect(terrain(page).locator('.aw-range')).toHaveCount(2);

    // Poligon kelas belum tiba: pratinjau belum dibuka, dan statusnya menjelaskan.
    await page.locator('[data-action="aw-print"]').click();
    await expect(page.locator('#analysis-view .detail-status')).toHaveText('Poligon kelas masih dimuat. Coba lagi sebentar.');
    await expect(page.locator('dialog.aw-dialog')).toHaveCount(0);
    await expect.poll(() => typeof held.peta).toBe('function');
    held.peta();
    await ready(page);

    const [summary, overlap] = await Promise.all([api(page, `${PADANG}?bahaya=banjir`), api(page, `${PADANG}/tumpang-tindih`)]);
    await page.locator('[data-action="aw-print"]').click();
    const dialog = sheetDialog(page);
    const note = dialog.locator('.aw-dialog__notes');
    // Lembar ringkas menuliskan bahwa luas gabungan belum selesai, bukan "tidak tersedia".
    const part = dialog.locator('.aw-dialog__scaler [data-part="gabungan"]');
    await expect(part).toHaveAttribute('data-state', 'memuat');
    await expect(part).toHaveText('Luas gabungan belum selesai dihitung saat lembar ini dibuat.');
    await expect(note.locator('[data-note="gabungan"]')).toHaveAttribute('data-kind', 'memuat');
    expect(await dialog.locator('.aw-sheet__map path').count()).toBeGreaterThan(4);
    // Analisis banjir tidak memakai arsip PVMBG: tidak ada di ringkasan, kaki lembar, maupun daftar sumber seri.
    expect(summary.sumber.map((s) => s.id)).not.toContain('pvmbg');
    await expect(dialog.locator('.aw-sheet__credits')).not.toContainText('PVMBG');
    await expect(dialog.locator('.aw-sheet__credits')).toContainText('InaRISK BNPB');

    await expect.poll(() => typeof held.gabungan).toBe('function');
    held.gabungan();
    await expect(note.locator('[data-note="gabungan"]')).toHaveAttribute('data-kind', 'tiba');
    await expect(part).toHaveCount(1);
    const refresh = dialog.locator('[data-action="refresh"]');
    await expect(refresh).toHaveText('Perbarui lembar');
    await refresh.click();
    await expect(part).toHaveCount(0);
    await expect(dialog.locator('.aw-dialog__scaler .aw-sheet')).toContainText(`${id.format(overlap.gabungan.persen_wilayah)}% wilayah di kelas tinggi banjir, longsor, atau keduanya`);
    await expect(note).toContainText('memuat luas gabungan banjir dan longsor');
    await expect(note.locator('[data-note="gabungan"]')).toHaveCount(0);

    await dialog.locator('[data-mode="seri"]').click();
    expect(await listedSources(page)).toEqual([...summary.sumber.map((s) => s.id), 'terrain-tiles']);
    for (const credit of await dialog.locator('.aw-dialog__scaler .aw-sheet__credits').allInnerTexts()) expect(credit).not.toContain('PVMBG');
    // Halaman catatan tidak ada, dan sebabnya tertulis.
    await expect(dialog.locator('.aw-dialog__scaler [data-absent="catatan"]')).toContainText('belum punya inventaris kejadian banjir bertitik');
    await page.keyboard.press('Escape');
    // Panel: daftar sumbernya juga tanpa PVMBG.
    await expect(page.locator('[data-section="sumber"]')).not.toContainText('PVMBG');
    expect(errors).toEqual([]);
  });

  test('run indikasi baru saat pratinjau terbuka hanya dicatat; lembar tetap memakai run potretnya', async ({ page }) => {
    // Jam halaman dikendalikan, supaya penyegaran indikasi sepuluh menitan bisa dipicu;
    // jawaban /api/outlook yang berikutnya diberi nomor run lebih tinggi satu.
    await page.clock.install();
    let bump = 0;
    await page.route('**/api/outlook', async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      if (bump && body.run) body.run = { ...body.run, id: body.run.id + bump };
      return route.fulfill({ response, json: body });
    });
    await openLinked(page, PADANG);
    await terrainReady(page);
    await expect(page.locator('[data-section="gabungan"] .aw-sets')).toBeVisible({ timeout: 30_000 });
    const summary = await api(page, `${PADANG}?bahaya=longsor`);
    test.skip(!summary.indikasi.run, 'belum ada run indikasi di basis data ini');
    const shown = summary.indikasi.run.id;
    await page.locator('[data-action="aw-print"]').click();
    const dialog = sheetDialog(page);
    const note = dialog.locator('.aw-dialog__notes');
    await expect(dialog.locator('.aw-dialog__note')).toBeHidden();
    await expect(dialog.locator('.aw-sheet__foot')).toContainText(`Indikasi dari run ${shown},`);

    bump = 1;
    await page.clock.fastForward('10:30');
    // Dialog mencatat run baru itu, tanpa tombol: run baru berarti ringkasan baru, dan
    // itu tidak pernah digabungkan ke lembar yang sedang terbuka.
    await expect(note.locator('[data-note="run"]')).toHaveText(`Indikasi baru sudah dihitung (run ${shown + 1}). Lembar ini tetap memakai run ${shown}; untuk memakai run baru, tutup pratinjau ini lalu tekan Perbarui di panel.`);
    await expect(dialog.locator('[data-action="refresh"], [data-action="retry-terrain"]')).toHaveCount(0);
    await expect(dialog.locator('.aw-sheet__foot')).toContainText(`Indikasi dari run ${shown},`);
    await dialog.locator('[data-mode="seri"]').click();
    for (const text of await dialog.locator('.aw-dialog__scaler .aw-sheet').allInnerTexts()) expect(text).not.toContain(`run ${shown + 1}`);
    await page.keyboard.press('Escape');
    // Panel di belakangnya menawarkan pembaruan, seperti sebelum ada pratinjau.
    await expect(page.locator('#analysis-view .notice')).toContainText(`Indikasi baru sudah dihitung (run ${shown + 1})`);
  });

  test('yang terbaca dari data: kalimat dari angka API, dikelompokkan menurut jenis bukti, dengan tautan ke rinciannya', async ({ page }) => {
    const errors = watchErrors(page);
    await openLinked(page, PADANG);
    await terrainReady(page);
    await expect(page.locator('[data-section="gabungan"] .aw-sets')).toBeVisible({ timeout: 30_000 });
    const [summary, medan, overlap] = await Promise.all([api(page, `${PADANG}?bahaya=longsor`), api(page, `${PADANG}/medan?bahaya=longsor`), api(page, `${PADANG}/tumpang-tindih`)]);
    const section = page.locator('[data-section="temuan"]');
    // Letaknya langsung di bawah temuan utama, sebelum sebaran kelas.
    expect((await page.locator('.aw-body [data-section]').evaluateAll((els) => els.map((el) => el.dataset.section))).slice(0, 2)).toEqual(['temuan', 'kelas']);
    expect(await section.locator('.aw-read__group').evaluateAll((all) => all.map((group) => group.dataset.evidence))).toEqual(['bahaya', 'medan', 'kejadian', 'fasilitas', 'indikasi']);
    // Luas kelas tinggi sudah menjadi angka besar di atasnya, jadi tidak diulang.
    await expect(section.locator('[data-finding="kelas"]')).toHaveCount(0);

    // Bidang terluas: angkanya dari API, kata-katanya mengikuti bagiannya.
    const patch = summary.bahaya.petak_tinggi;
    const patchText = section.locator('[data-finding="petak"]');
    await expect(patchText).toContainText(`${id.format(patch.terluas_km2)} km²`);
    if (patch.persen_kelas > 50 && patch.persen_kelas < 99.5) await expect(patchText).toHaveText(`Lebih dari separuh kelas tinggi (${id.format(patch.persen_kelas)}%) berada di satu bidang yang bersambung seluas ${id.format(patch.terluas_km2)} km².`);
    // Luas gabungan: keempat angkanya ada di kalimatnya.
    const union = section.locator('[data-finding="gabungan"]');
    for (const value of [overlap.banjir_tinggi.luas_km2, overlap.longsor_tinggi.luas_km2]) await expect(union).toContainText(`${id.format(value)} km²`);
    await expect(union).toContainText(`${id.format(overlap.gabungan.persen_wilayah)}% wilayah`);
    // Irisan yang persis nol ditulis "tidak bertumpang", bukan "hampir tidak".
    if (overlap.banjir_tinggi.luas_km2 > 0 && overlap.longsor_tinggi.luas_km2 > 0) {
      if (overlap.irisan.luas_km2 === 0) await expect(union).toContainText('tidak bertumpang tindih pada data ini');
      else await expect(union).not.toContainText('tidak bertumpang tindih pada data ini');
      await expect(union).not.toContainText('(0,0 km²)');
    }

    // Medan: nilai tengah tiap kelas yang terukur disebut berdampingan, dari kelas terendah,
    // apa pun urutannya di data. Tidak ada kalimat yang menyimpulkan dari selisihnya.
    const measured = medan.kelas.filter((k) => k.lereng_derajat);
    const ranked = ['rendah', 'sedang', 'tinggi'].map((kelas) => measured.find((k) => k.id === kelas)).filter(Boolean);
    const perClass = ranked.map((k) => `kelas ${k.id} ${id.format(k.lereng_derajat.median)}°`);
    const listed = perClass.length > 2 ? `${perClass.slice(0, -1).join(', ')}, dan ${perClass.at(-1)}` : perClass.join(' dan ');
    if (ranked.length >= 2) await expect(section.locator('[data-finding="medan-kelas"]')).toHaveText(`Nilai tengah lereng sel ${listed}.`);
    else await expect(section.locator('[data-finding="medan-kelas"]')).toHaveCount(0);
    const top = ranked.at(-1);
    await expect(section.locator('[data-finding="medan-fokus"]')).toHaveText(`Nilai tengah lereng sel kelas ${top.id} ${id.format(top.lereng_derajat.median)}°, dibanding ${id.format(medan.seluruh.lereng_derajat.median)}° untuk seluruh sel wilayah.`);
    // Letak rentang tengah: dihitung di sini dari kuartil API, pada angka yang tampil.
    const range = section.locator('[data-finding="medan-rentang"]');
    if (ranked.length >= 2) {
      await expect(range).toContainText(`${id.format(top.lereng_derajat.q1)}–${id.format(top.lereng_derajat.q3)}°`);
      const tenths = (value) => Math.round(value * 10);
      const widest = Math.max(...ranked.slice(0, -1).map((k) => Math.min(tenths(top.lereng_derajat.q3), tenths(k.lereng_derajat.q3)) - Math.max(tenths(top.lereng_derajat.q1), tenths(k.lereng_derajat.q1))));
      let relation = 'rentang itu terpisah dari rentang tengah kelas';
      if (widest > 0) relation = 'kedua rentang itu beririsan.';
      else if (widest === 0) relation = 'kedua rentang itu bertemu di';
      await expect(range).toContainText(`pada ketelitian angka ini ${relation}`);
    }
    const terrainTexts = (await section.locator('[data-evidence="medan"] .aw-read__list').allInnerTexts()).join(' ');
    expect(terrainTexts).not.toMatch(/lebih curam|terletak lebih|bersama kelasnya|searah|membedakan|\bjadi\b/);
    // Bagian "Kelas terhadap medan" juga tidak lagi memuat kotak "urutan kelas tidak selalu searah".
    await expect(page.locator('[data-section="medan"] .aw-reading')).toHaveCount(0);
    await expect(page.locator('[data-section="medan"]')).not.toContainText('searah');

    await expect(section.locator('[data-finding="catatan"]')).toContainText(`${summary.riwayat.jumlah} catatan gerakan tanah PVMBG`);
    await expect(section.locator('[data-finding="fasilitas"]')).toHaveText(`${summary.fasilitas.di_kelas_tinggi} dari ${summary.fasilitas.jumlah} fasilitas yang terpetakan di OpenStreetMap berada di sel kelas tanah longsor tinggi.`);
    await expect(page.locator('[data-section="fasilitas"] .aw-lead')).toHaveText(`${summary.fasilitas.di_kelas_tinggi} dari ${summary.fasilitas.jumlah} fasilitas yang terpetakan berada di sel kelas tanah longsor tinggi.`);
    if (summary.indikasi.status === 'ada') await expect(section.locator('[data-finding="indikasi"]')).toContainText(`: ${summary.indikasi.label}`);
    // Level Normal tidak dijelaskan dengan alasan yang tidak tersimpan di run-nya.
    await expect(section.locator('[data-finding="indikasi"]')).not.toContainText('tidak mencapai ambang pemicu');

    // Tiap jenis bukti membawa batas tafsirnya sendiri: kelima hal itu tidak disamakan.
    await expect(section.locator('[data-evidence="bahaya"] .aw-read__limit')).toContainText('bukan catatan kejadian dan bukan prakiraan');
    await expect(section.locator('[data-evidence="medan"] .aw-read__limit')).toContainText('bukan penjelasan sebab dan bukan model kerawanan');
    await expect(section.locator('[data-evidence="kejadian"] .aw-read__limit')).toContainText('Hanya kejadian yang dilaporkan dan diperiksa PVMBG');
    await expect(section.locator('[data-evidence="indikasi"] .aw-read__limit')).toContainText('bukan peringatan resmi');
    // Tidak ada kalimat sebab-akibat.
    expect((await section.locator('.aw-read__list').allInnerTexts()).join(' ')).not.toMatch(/\b(karena|menyebabkan|penyebab|akibat|mengakibatkan|sehingga|dipicu)\b/i);
    await expect(section).toContainText('disusun otomatis dari angka wilayah ini');

    // "Lihat rinciannya" (papan ketik) membawa fokus ke judul bagiannya, yang lalu terlihat.
    await section.locator('[data-evidence="medan"] [data-jump]').focus();
    await page.keyboard.press('Enter');
    await expect(terrain(page).locator('h2')).toBeFocused();
    await expect(terrain(page).locator('h2')).toBeInViewport();
    await expect(page.locator('[data-section="sumber"]')).toContainText('Terrain Tiles');

    // Banjir: jenis buktinya tetap terpisah, dan kejadiannya ditulis tidak punya inventaris.
    await page.locator('#analysis-view [data-hazard="banjir"]').click();
    await ready(page);
    await expect(page.locator('[data-section="temuan"] [data-finding="catatan"]')).toContainText('belum punya inventaris kejadian banjir bertitik');
    await expect(page.locator('[data-section="temuan"] [data-finding="fasilitas"]')).toContainText('sel kelas banjir tinggi');
    expect(errors).toEqual([]);
  });

  // Kabupaten Aceh Barat Daya (longsor): kelas tinggi terdiri dari sembilan bidang dan
  // yang terluas mencakup 99,6%. Sampai 14 Des 2026 panel, cerita, dan lembar menulisnya
  // "satu bidang" (ambang 99,5%), sementara tabel di lembar yang sama mencatat sembilan.
  test('jumlah bidang kelas tinggi mengikuti geometri di panel, cerita, dan lembar (Aceh Barat Daya)', async ({ page, browserName }) => {
    const errors = watchErrors(page);
    const KODE = '11.12';
    await openLinked(page, KODE);
    const [summary, peta] = await Promise.all([api(page, `${KODE}?bahaya=longsor`), api(page, `${KODE}/peta?bahaya=longsor`)]);
    const patch = summary.bahaya.petak_tinggi;
    test.skip(!(patch?.jumlah_bagian > 1 && patch.persen_kelas >= 99.5), 'data dasar berubah: wilayah ini tidak lagi punya beberapa bidang dengan satu bidang ≥ 99,5%');
    // Jumlah bidang di ringkasan = jumlah poligon kelas tinggi yang digambar di peta.
    const geometry = peta.kelas.features.find((f) => f.properties.kelas === 'tinggi').geometry;
    expect(geometry.type === 'Polygon' ? 1 : geometry.coordinates.length).toBe(patch.jumlah_bagian);
    const n = patch.jumlah_bagian;
    const name = summary.wilayah.nama;
    const area = id.format(patch.terluas_km2);
    const rounds = patch.persen_kelas >= 99.95;
    const said = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });

    // Panel.
    const finding = page.locator('[data-section="temuan"] [data-finding="petak"]');
    await expect(finding).toHaveText(`Kelas tinggi terdiri dari ${n} bidang. Bidang terluas mencakup ${area} km² atau ${rounds ? 'lebih dari 99,9' : id.format(patch.persen_kelas)}% dari total luas kelas tinggi.`);
    await expect(page.locator('[data-section="temuan"]')).not.toContainText('berupa satu bidang');

    // Cerita: adegan "Bagian terluas".
    await page.locator('[data-action="aw-story"]').click();
    await expect(page.locator('[data-story="toggle"]')).toContainText('Jeda');
    await page.keyboard.press('k');
    await page.locator('.aw-story__steps button[aria-label$=": Bagian terluas"]').click();
    const story = page.locator('.aw-story__text');
    await expect(story).toContainText(
      `Kelas tinggi di ${name} terdiri dari ${n} bidang. Bidang terluas mencakup ${said.format(patch.terluas_km2)} kilometer persegi atau ${rounds ? 'lebih dari 99,9' : said.format(patch.persen_kelas)} persen dari total luas kelas tinggi.`,
    );
    await expect(story).not.toContainText('berupa satu bidang');
    await expect(page.locator('.aw-story__figure strong')).toHaveText(`${area} km²`);
    await page.locator('[data-story="exit"]').click();
    await expect(page.locator('.aw-story')).toBeHidden();

    // Lembar: halaman bidang terluas, halaman pertama, dan salinan yang dicetak.
    await page.locator('[data-action="aw-print"]').click();
    const dialog = sheetDialog(page);
    await dialog.locator('[data-mode="seri"]').click();
    const sheet = (key) => dialog.locator(`.aw-dialog__scaler .aw-sheet[data-page="${key}"]`);
    const headline = `Dari ${n} bidang kelas tinggi di ${name}, yang terluas mencakup ${rounds ? 'lebih dari 99,9' : id.format(patch.persen_kelas)}% dari total luas kelas tinggi.`;
    await expect(sheet('petak').locator('.aw-sheet__finding')).toHaveText(headline);
    await expect(sheet('petak').locator('.aw-sheet__value')).toHaveText(`${area} km²`);
    const figures = sheet('petak').locator('table.aw-table tr');
    await expect(figures.filter({ hasText: 'Jumlah bidang kelas tinggi' }).locator('td')).toHaveText(String(n));
    await expect(figures.filter({ hasText: 'Bagian dari kelas tinggi' }).locator('td')).toHaveText(rounds ? '> 99,9%' : `${id.format(patch.persen_kelas)}%`);
    await expect(sheet('petak')).not.toContainText('berupa satu bidang');
    await expect(sheet('temuan').locator('[data-finding="petak"]')).toContainText(`Kelas tinggi terdiri dari ${n} bidang.`);
    await expect(page.locator('#aw-print .aw-sheet[data-page="petak"] .aw-sheet__finding')).toHaveText(headline);
    expect(await page.locator('#aw-print').innerText()).not.toContain('berupa satu bidang');
    if (browserName === 'chromium') expect(await pdfPages(page)).toBe((await seriesKeys(page)).length);
    await page.keyboard.press('Escape');
    expect(errors).toEqual([]);
  });

  // Kota Banjarbaru (longsor): hampir seluruhnya tanpa kelas, kelas rendahnya di bawah
  // 0,005 km², tanpa kelas tinggi, dan tanpa titik pantau longsor. Pembulatan tidak boleh
  // menjadikannya 0 atau 100, dan kalimatnya tidak boleh menyimpulkan lebih dari datanya.
  test('wilayah hampir tanpa kelas: angka tidak membulat ke 0 atau 100, dan kalimat mengikuti datanya (Kota Banjarbaru)', async ({ page }) => {
    const errors = watchErrors(page);
    const KODE = '63.72';
    await openLinked(page, KODE);
    const summary = await api(page, `${KODE}?bahaya=longsor`);
    const { bahaya, fasilitas, riwayat, indikasi, wilayah } = summary;
    const low = bahaya.kelas?.find((k) => k.id === 'rendah');
    const high = bahaya.kelas?.find((k) => k.id === 'tinggi');
    test.skip(!(bahaya.status === 'ada' && high.luas_km2 === 0 && low.luas_km2 > 0 && low.luas_km2 < 0.005 && bahaya.tanpa_kelas_persen >= 99.95), 'data dasar berubah: wilayah ini tidak lagi hampir tanpa kelas');

    // Baris kelas dan legenda: bagian yang ada tidak tampil nol, yang belum seluruhnya tidak tampil 100.
    await expect(page.locator('.aw-class[data-class="rendah"] .aw-class__km')).toHaveText('< 0,01 km²');
    await expect(page.locator('.aw-class[data-class="rendah"] .aw-class__pct')).toHaveText('< 0,1%');
    await expect(page.locator('.aw-class[data-class="tanpa_kelas"] .aw-class__pct')).toHaveText('> 99,9%');
    await expect(page.locator('.map-legend .aw-legend-row').filter({ hasText: 'Tanpa kelas' })).toContainText('> 99,9%');

    const section = page.locator('[data-section="temuan"]');
    await expect(section.locator('[data-finding="tanpa-kelas"]')).toHaveText('Hampir seluruh wilayah (lebih dari 99,9%) tidak berkelas pada data ini; itu berarti indeks nol atau tanpa nilai, bukan aman.');
    await expect(section).not.toContainText('100,0%');
    // Tanpa kelas tinggi, fasilitas tidak dihitung "0 dari N di kelas tinggi": di kalimat
    // temuan dan di bagian Fasilitas panel.
    if (fasilitas.status === 'ada') {
      await expect(section.locator('[data-finding="fasilitas"]')).toHaveText(
        `${fasilitas.jumlah} fasilitas yang terpetakan di OpenStreetMap berada di dalam ${wilayah.nama}; wilayah ini tidak punya sel kelas tanah longsor tinggi pada data ini, jadi tidak ada yang dihitung di kelas itu.`,
      );
      await expect(page.locator('[data-section="fasilitas"] .aw-lead')).toHaveText(
        `${fasilitas.jumlah} fasilitas terpetakan di dalam wilayah ini; wilayah ini tidak punya sel kelas tanah longsor tinggi pada data ini, jadi tidak ada yang dihitung di kelas itu.`,
      );
    }
    // Normal tanpa titik pantau bukan "hujan di bawah ambang".
    if (indikasi.status === 'ada' && indikasi.level === 0 && /tidak ada zona bahaya/.test(indikasi.alasan)) {
      await expect(section.locator('[data-finding="indikasi"]')).toContainText('Normal. Wilayah ini tidak punya titik pantau tanah longsor pada indikasi ini, jadi level itu tidak dihitung dari prakiraan hujan.');
    }
    await expect(section.locator('[data-finding="indikasi"]')).not.toContainText('tidak mencapai ambang pemicu');
    if (riwayat.status === 'ada') {
      const [first, last] = [riwayat.rentang.awal.slice(0, 4), riwayat.rentang.akhir.slice(0, 4)];
      await expect(page.locator('[data-section="riwayat"] .aw-lead')).toHaveText(`${riwayat.jumlah} catatan gerakan tanah berada di dalam batas ${wilayah.nama}, ${first === last ? `pada ${first}` : `${first} sampai ${last}`}.`);
    }

    // Cerita: kelas yang tidak ada tidak dibacakan "0 kilometer persegi", dan tanpa kelas
    // tinggi tidak ada pertanyaan tentang kelas tinggi maupun adegan "Bagian terluas".
    await page.locator('[data-action="aw-story"]').click();
    await expect(page.locator('[data-story="toggle"]')).toContainText('Jeda');
    await page.keyboard.press('k');
    const chapters = page.locator('.aw-story__steps button');
    expect((await chapters.evaluateAll((all) => all.map((button) => button.getAttribute('aria-label')))).some((label) => label.endsWith(': Bagian terluas'))).toBe(false);
    await page.locator('.aw-story__steps button[aria-label$=": Sebaran kelas"]').click();
    const story = page.locator('.aw-story__text');
    await expect(story).toContainText('Kelas rendah mencakup kurang dari 0,01 kilometer persegi atau kurang dari 0,1 persen. Kelas sedang tidak ada di wilayah ini pada data ini.');
    await expect(story).toContainText('Lebih dari 99,9 persen wilayah tidak berkelas pada data ini');
    await expect(story).not.toContainText('Di bagian mana kelas tinggi');
    await page.locator('[data-story="exit"]').click();

    // Server membulatkan persen ke tiga desimal, jadi bagian sekecil ini bisa tiba sebagai
    // persis 0 dan sisanya sebagai persis 100. Tampilannya tetap dibaca dari luasnya, di
    // panel, legenda, dan tabel kelas di lembar.
    const rounded = structuredClone(summary);
    rounded.bahaya.kelas.find((k) => k.id === 'rendah').persen_wilayah = 0;
    rounded.bahaya.tanpa_kelas_persen = 100;
    await page.route(`**/api/analisis-wilayah/${KODE}?**`, (route) => fulfillJson(route, rounded));
    await openLinked(page, KODE);
    await expect(page.locator('.aw-class[data-class="rendah"] .aw-class__pct')).toHaveText('< 0,1%');
    await expect(page.locator('.aw-class[data-class="tanpa_kelas"] .aw-class__pct')).toHaveText('> 99,9%');
    await expect(page.locator('.map-legend .aw-legend-row').filter({ hasText: 'Tanpa kelas' })).toContainText('> 99,9%');
    await expect(page.locator('.map-legend .aw-legend-row').filter({ hasText: 'Rendah' })).toContainText('< 0,01 km² · < 0,1%');
    await page.locator('[data-action="aw-print"]').click();
    const classTable = sheetDialog(page).locator('.aw-sheet table.aw-table').first();
    await expect(classTable.locator('tr').filter({ hasText: 'Tanpa kelas' }).locator('td').last()).toHaveText('> 99,9');
    await expect(classTable.locator('tr').filter({ hasText: 'Rendah' }).locator('td').last()).toHaveText('< 0,1');
    // Kotak fasilitas di lembar satu halaman mengikuti keputusan yang sama, dan lembarnya tetap muat.
    if (fasilitas.status === 'ada') {
      await expect(sheetDialog(page).locator('.aw-sheet__stat').filter({ hasText: 'fasilitas' })).toHaveText(`${fasilitas.jumlah} fasilitas terpetakan; tidak ada kelas tanah longsor tinggi di wilayah ini`);
    }
    const overflow = await sheetDialog(page)
      .locator('.aw-sheet')
      .first()
      .evaluate((sheet) => {
        const bottom = sheet.getBoundingClientRect().bottom;
        return [...sheet.querySelectorAll('*')].filter((el) => el.getBoundingClientRect().bottom > bottom + 0.5).length;
      });
    expect(overflow).toBe(0);
    await page.keyboard.press('Escape');
    expect(errors).toEqual([]);
  });

  test('skor pemicu tiap hari digambar pada satu sumbu dengan tiga ambangnya', async ({ page }) => {
    await openLinked(page, PADANG);
    const summary = await api(page, `${PADANG}?bahaya=longsor`);
    test.skip(summary.indikasi.status !== 'ada' || !summary.indikasi.aturan, 'indikasi tidak tersedia atau run beraturan lama: skala skor tidak digambar');
    const section = page.locator('[data-section="indikasi"]');
    await section.locator('details.aw-explain summary').click();
    const chart = section.locator('.aw-score');
    await expect(chart).toHaveCount(1);
    const drawn = await chart.evaluate((el) => {
      const number = (text) => Number(text.replace(/\./g, '').replace(',', '.'));
      const max = number(el.querySelector('.aw-score__axis .aw-range__ticks span:last-child').textContent);
      const rows = [...el.querySelectorAll('.aw-score__row:not(.aw-score__head):not(.aw-score__axis)')];
      return {
        max,
        rows: rows.map((row) => {
          const track = row.querySelector('.aw-score__track').getBoundingClientRect();
          const at = (x) => ((x - track.left) / track.width) * max;
          const dot = row.querySelector('.aw-score__dot')?.getBoundingClientRect();
          return { value: row.querySelector('.aw-score__value').textContent, peak: row.classList.contains('is-peak'), dot: dot ? at(dot.left + dot.width / 2) : null, ticks: [...row.querySelectorAll('.aw-score__tick')].map((tick) => at(tick.getBoundingClientRect().left)) };
        }),
        labels: [...el.querySelectorAll('.aw-score__head .aw-score__tick b')].map((b) => b.textContent),
      };
    });
    const { hari, aturan, puncak, level } = summary.indikasi;
    expect(drawn.labels).toEqual(['1', '2', '3']);
    expect(drawn.max).toBeGreaterThanOrEqual(aturan.ambang[2]);
    expect(drawn.rows).toHaveLength(hari.length);
    const near = (a, b) => Math.abs(a - b) < drawn.max * 0.02;
    hari.forEach((day, i) => {
      const row = drawn.rows[i];
      // Garis ambang jatuh di nilai ambangnya, pada tiap baris.
      row.ticks.forEach((tick, j) => expect(near(tick, aturan.ambang[j]), `ambang ${j + 1} hari ${day.tanggal}`).toBe(true));
      if (day.uraian?.cocok) {
        expect(near(row.dot, day.uraian.skor), `titik skor hari ${day.tanggal}`).toBe(true);
        expect(row.value).toBe(new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(day.uraian.skor));
        // Letak titik terhadap ambang sama dengan tingkat pemicu yang tersimpan.
        expect(aturan.ambang.filter((threshold) => day.uraian.skor >= threshold).length).toBe(day.uraian.tingkat_pemicu);
      } else expect(row.dot).toBeNull();
      expect(row.peak).toBe(day.tanggal === puncak && level > 0);
    });
    await expect(section).toContainText('Skor adalah ukuran pemicu hujan, bukan peluang kejadian');
  });

  test('halaman penutup seri yang kepanjangan dirapatkan, dan bila tetap tidak muat dipecah menjadi dua halaman', async ({ page }) => {
    // Catatan batas tafsir buatan ditambahkan ke ringkasan asli: tiga yang panjang, lalu
    // empat belas (server paling banyak mengirim dua lebih banyak daripada untuk Kota Padang).
    const longNotes = (n) => Array.from({ length: n }, (_, i) => ({ bagian: 'uji', jenis: `uji_${i}`, pesan: `Catatan uji ke-${i + 1}: ${'kalimat tambahan supaya halaman penutup melewati tinggi lembar. '.repeat(3)}`.trim() }));
    const real = await api(page, `${PADANG}?bahaya=longsor`);
    let extraNotes = [];
    await page.route(`**/api/analisis-wilayah/${PADANG}?**`, (route) => fulfillJson(route, { ...real, kualitas: [...real.kualitas, ...extraNotes] }));
    const openSeries = async () => {
      await page.goto(`/?analisis=${PADANG}`);
      await ready(page);
      await page.locator('[data-action="aw-print"]').click();
      const dialog = page.locator('dialog.aw-dialog[open]');
      const label = await dialog.locator('[data-mode="seri"]').innerText();
      await dialog.locator('[data-mode="seri"]').click();
      const pages = await dialog.locator('.aw-dialog__scaler .aw-sheet').evaluateAll((all) =>
        all.map((sheet) => {
          const body = sheet.querySelector('.aw-page__body');
          const foot = sheet.querySelector('.aw-sheet__foot').getBoundingClientRect();
          const end = Math.max(...[...body.children].map((child) => child.getBoundingClientRect().bottom));
          return { key: sheet.dataset.page, compact: sheet.classList.contains('aw-sheet--compact'), fits: end <= foot.top + 0.5 && foot.bottom <= sheet.getBoundingClientRect().bottom + 0.5 };
        }),
      );
      const printed = await page.locator('#aw-print .aw-sheet').evaluateAll((all) => all.map((sheet) => ({ key: sheet.dataset.page, compact: sheet.classList.contains('aw-sheet--compact') })));
      return { label, pages, printed };
    };
    const samePrint = ({ pages, printed }) => expect(printed).toEqual(pages.map(({ key, compact }) => ({ key, compact })));

    // Tanpa tambahan: satu halaman penutup, tidak dirapatkan.
    const plain = await openSeries();
    expect(plain.pages.at(-1)).toEqual({ key: 'metode', compact: false, fits: true });

    // Tiga catatan panjang: halaman penutup dirapatkan dan tetap satu halaman.
    extraNotes = longNotes(3);
    const tight = await openSeries();
    expect(tight.pages.map((p) => p.key).at(-1)).toBe('metode');
    expect(tight.pages.length).toBe(plain.pages.length);
    expect(tight.pages.at(-1)).toEqual({ key: 'metode', compact: true, fits: true });
    // Halaman lain yang isinya muat tidak ikut dirapatkan.
    expect(tight.pages.slice(0, -1).some((p) => p.compact)).toBe(false);
    samePrint(tight);

    // Empat belas catatan panjang: tidak muat walau dirapatkan, jadi dipecah menjadi dua
    // halaman, dan jumlah halaman pada tombolnya ikut bertambah.
    extraNotes = longNotes(14);
    const split = await openSeries();
    expect(split.pages.map((p) => p.key).slice(-2)).toEqual(['metode', 'sumber']);
    expect(split.pages.length).toBe(plain.pages.length + 1);
    expect(split.label).toBe(`Seri ${plain.pages.length + 1} halaman`);
    for (const p of split.pages) expect(p.fits, `halaman ${p.key} muat`).toBe(true);
    samePrint(split);
    await expect(page.locator('dialog.aw-dialog[open] .aw-sheet[data-page="sumber"] ul.aw-notes').first().locator('li')).toHaveCount(real.kualitas.length + 14);
  });

  test('halaman seri yang isinya kepanjangan memendekkan petanya lebih dulu; tidak ada isi yang terpotong', async ({ page }) => {
    // Nama wilayah buatan yang sangat panjang (ringkasan lainnya asli) membuat kalimat
    // temuan dan judul halaman pertama melipat ke lebih banyak baris.
    const real = await api(page, `${PADANG}?bahaya=longsor`);
    const longName = 'Kabupaten Uji Dengan Nama Yang Sengaja Dibuat Sangat Panjang Supaya Kalimat Temuannya Melipat';
    await page.route(`**/api/analisis-wilayah/${PADANG}?**`, (route) => fulfillJson(route, { ...real, wilayah: { ...real.wilayah, nama: longName } }));
    await openLinked(page, PADANG);
    await terrainReady(page);
    await expect(page.locator('[data-section="gabungan"] .aw-sets')).toBeVisible({ timeout: 30_000 });
    await page.locator('[data-action="aw-print"]').click();
    const dialog = sheetDialog(page);
    await dialog.locator('[data-mode="seri"]').click();
    const first = dialog.locator('.aw-dialog__scaler .aw-sheet[data-page="temuan"]');
    await expect(first.locator('.aw-page__title h1')).toHaveText(longName);
    const measured = await first.evaluate((sheet) => {
      const body = sheet.querySelector('.aw-page__body');
      const foot = sheet.querySelector('.aw-sheet__foot').getBoundingClientRect();
      const scale = sheet.getBoundingClientRect().height / sheet.offsetHeight;
      const map = sheet.querySelector('.aw-page__map > .aw-sheet__map');
      const box = sheet.querySelector('.aw-page__map').getBoundingClientRect();
      return {
        mapHeight: Number.parseFloat(sheet.style.getPropertyValue('--map-h')),
        drawnHeight: map.getBoundingClientRect().height / scale,
        boxHeight: box.height / scale,
        compact: sheet.classList.contains('aw-sheet--compact'),
        fits: body.scrollHeight <= body.clientHeight + 1 && Math.max(...[...body.children].map((el) => el.getBoundingClientRect().bottom)) <= foot.top + 0.5,
        findings: sheet.querySelectorAll('.aw-page__read li').length,
      };
    });
    // Petanya lebih pendek daripada tinggi bawaannya (430 px), tetapi tidak di bawah batas
    // terpendeknya (300 px), dan gambarnya memang setinggi itu di dalam kotaknya.
    expect(measured.mapHeight).toBeLessThan(430);
    expect(measured.mapHeight).toBeGreaterThanOrEqual(300);
    expect(Math.abs(measured.drawnHeight - measured.mapHeight)).toBeLessThan(1.5);
    expect(measured.boxHeight).toBeLessThan(measured.mapHeight + 4);
    expect(measured.fits, 'isi halaman pertama muat di atas kakinya').toBe(true);
    expect(measured.findings).toBeGreaterThanOrEqual(5);
    // Halaman lain tidak ikut berubah bentuk.
    expect(await dialog.locator('.aw-dialog__scaler .aw-sheet[data-page="indikasi"]').evaluate((sheet) => sheet.style.getPropertyValue('--map-h'))).toBe('');
    // Salinan cetak membawa tinggi peta yang sama.
    expect(Number.parseFloat(await page.locator('#aw-print .aw-sheet[data-page="temuan"]').evaluate((sheet) => sheet.style.getPropertyValue('--map-h')))).toBe(measured.mapHeight);
  });

  test('daftar metode dan langkah hitung di panel bernomor; batas tafsir berbutir', async ({ page }) => {
    await openLinked(page, PADANG);
    // Reset dasar situs (ul[class], ol[class]) dulu menghapus nomor dan indentasinya.
    const style = (selector) => page.locator(selector).first().evaluate((el) => [getComputedStyle(el).listStyleType, getComputedStyle(el).paddingLeft]);
    expect(await style('.aw-body ol.aw-method')).toEqual(['decimal', '18px']);
    expect(await style('.aw-body ul.aw-notes')).toEqual(['disc', '18px']);
    const summary = await api(page, `${PADANG}?bahaya=longsor`);
    if (summary.indikasi.status === 'ada' && summary.indikasi.aturan) expect(await style('.aw-body ol.aw-steps')).toEqual(['decimal', '18px']);
  });

  test('keadaan gagal dibedakan: kode tak dikenal, API gagal, peta gagal, indikasi kedaluwarsa', async ({ page }) => {
    // Kab/kota yang tidak ada: panel menjelaskan dan menawarkan coba lagi.
    await page.goto('/?analisis=00.00');
    await expect(page.locator('#analysis-view .state-card')).toContainText('tidak ditemukan');
    await expect(page.locator('[data-action="aw-retry"]')).toBeVisible();
    await expect(page.locator('[data-action="aw-story"]')).toBeDisabled();

    // Geometri peta gagal: angka tetap tampil, dengan keterangan dan tombol muat ulang.
    await page.route(`**/api/analisis-wilayah/${PADANG}/peta**`, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"Terjadi kesalahan pada server"}' }));
    await page.goto(`/?analisis=${PADANG}`);
    await expect(page.locator('.aw-finding__value')).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('#analysis-view .notice')).toContainText('Poligon kelas untuk peta gagal dimuat');
    await expect(page.locator('.aw-class[data-class="tinggi"]')).toBeVisible();
    await page.unroute(`**/api/analisis-wilayah/${PADANG}/peta**`);

    // Indikasi kedaluwarsa bukan Normal: ditulis apa adanya, statistik tetap ada.
    const summary = await api(page, `${PADANG}?bahaya=longsor`);
    const expired = { ...summary, indikasi: { status: 'kedaluwarsa', alasan: 'Prakiraan run terakhir sudah lewat; indikasi baru dihitung pada run berikutnya.', run: summary.indikasi.run ?? null, periode: null } };
    await page.route(`**/api/analisis-wilayah/${PADANG}?**`, (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(expired) }));
    await page.goto(`/?analisis=${PADANG}`);
    await ready(page);
    const section = page.locator('[data-section="indikasi"]');
    await expect(section).toContainText('Indikasi terakhir sudah lewat');
    await expect(section.locator('.level-pill')).toHaveCount(0);
    await expect(page.locator('.aw-finding__value')).toBeVisible();
  });

  test('keterangan aturan di legenda indikasi mengikuti versi run, dan peringkat Sintesis tidak menjumlahkan dua persen', async ({ page }) => {
    await openMap(page);
    await openTab(page, 'Lapisan');
    await page.locator('#feature-tab-indikasi').click();
    await page.locator('#feature-panel-indikasi .choice', { hasText: 'Tanah longsor' }).click();
    const note = page.locator('.map-legend [data-legend-note="longsor"]');
    const outlook = await (await page.request.get('/api/outlook')).json();
    if (/^v(1\.[0-9]+|[2-9])/.test(outlook.run?.rules_version ?? '')) {
      await expect(note).toContainText('Pemicu hujan (hujan hari itu dan dua hari sebelumnya)');
      await expect(note).not.toContainText('100 mm');
    } else if (outlook.run) await expect(note).toContainText(`Aturan ${outlook.run.rules_version}`);

    await openTab(page, 'Sintesis');
    const card = page.locator('#sintesis .sx-card', { hasText: 'Kerentanan dasar' }).last();
    await expect(card).toBeVisible({ timeout: 60_000 });
    await expect(card).toContainText('tiap bahaya diperingkat sendiri');
    await expect(card).not.toContainText('banjir + tanah longsor');
    // Tidak ada persen di atas 100 pada peringkat, dan tidak ada yang ditulis 0%: kelas
    // tinggi yang sangat sempit ditulis "< 0,1%" (rinciannya di sintesis.spec.js).
    const values = await card.locator('.sx-kv strong').allInnerTexts();
    expect(values.length).toBeGreaterThan(0);
    for (const value of values) {
      expect(value).toMatch(/^(< 0,1|\d{1,3}(,\d)?)% luas$/);
      expect(value).not.toBe('0% luas');
      expect(Number(value.replace('< ', '').replace('% luas', '').replace(',', '.'))).toBeLessThanOrEqual(100);
    }
  });
});

test.describe('analisis wilayah dengan gerakan biasa', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('cerita memuat adegan medan 3D di desktop dan menutupnya lagi saat pindah adegan', async ({ page }) => {
    const errors = watchErrors(page);
    await openLinked(page, PADANG);
    await page.locator('[data-action="aw-story"]').click();
    await expect(page.locator('.aw-story__title')).toHaveText('Temuan utama');
    await page.locator('[data-story="toggle"]').click();
    const titles = [];
    // Dengan adegan faktor longsor, 'Bentuk medan' bisa menjadi adegan kesembilan.
    for (let i = 0; i < 12; i++) {
      titles.push(await page.locator('.aw-story__title').innerText());
      if (titles.at(-1) === 'Bentuk medan') break;
      await page.locator('[data-story="next"]').click();
    }
    expect(titles).toContain('Bentuk medan');
    await expect(page.locator('html')).toHaveClass(/is-3d/, { timeout: 60_000 });
    await expect(page.locator('.aw-story__text')).toContainText('bukan kemiringan sebenarnya');
    await page.locator('[data-story="present"]').click();
    const readout = page.locator('.map3d-readout');
    await expect(readout).toBeVisible();
    const elevation = await readout.boundingBox();
    expect(elevation.y + elevation.height).toBeLessThanOrEqual((await page.locator('.aw-story').boundingBox()).y);
    await page.locator('[data-story="present"]').click();
    await page.locator('[data-story="next"]').click();
    await expect(page.locator('html')).not.toHaveClass(/is-3d/, { timeout: 30_000 });
    await page.locator('[data-story="exit"]').click();
    await expect(page.locator('.aw-finding')).toBeVisible();
    expect(errors).toEqual([]);
  });
});

// Chrome tanpa kepala tidak punya suara bahasa Indonesia, dan bunyi tidak bisa didengar
// test. Mesin suara browser diganti tiruan yang mencatat panggilannya, jadi yang diuji
// adalah apa yang diminta aplikasi kepada mesin suara dan kapan; bunyi yang sungguh
// keluar tetap harus didengar sendiri di perangkat.
function installFakeSpeech({ voices, mute = false, utteranceMs = 150 }) {
  const calls = [];
  let queue = [];
  let current = null;
  let timer = 0;
  const next = () => {
    if (current || !queue.length) return;
    current = queue.shift();
    const mine = current;
    timer = setTimeout(() => {
      mine.onstart?.({});
      timer = setTimeout(() => {
        current = null;
        mine.onend?.({});
        next();
      }, utteranceMs);
    }, 20);
  };
  const engine = {
    paused: false,
    get speaking() {
      return current !== null;
    },
    get pending() {
      return queue.length > 0;
    },
    getVoices: () => voices,
    speak(utterance) {
      calls.push({ type: 'speak', text: utterance.text, voice: utterance.voice?.name ?? null, lang: utterance.lang, rate: utterance.rate });
      if (mute) return;
      queue.push(utterance);
      next();
    },
    cancel() {
      calls.push({ type: 'cancel' });
      clearTimeout(timer);
      queue = [];
      current = null;
    },
    resume() {},
    pause() {},
    addEventListener() {},
    removeEventListener() {},
  };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => engine });
  window.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
      this.voice = null;
      this.lang = '';
      this.rate = 1;
    }
  };
  window.__speechCalls = calls;
}
const LOCAL_VOICE = { name: 'Uji Lokal', lang: 'id-ID', localService: true };
const ONLINE_VOICE = { name: 'Uji Daring', lang: 'id-ID', localService: false };
const speechCalls = (page) => page.evaluate(() => window.__speechCalls);
const spokenTexts = async (page) => (await speechCalls(page)).filter((call) => call.type === 'speak').map((call) => call.text);

test('presentasi mempertahankan kalimat, sorotan peta dan tempo saat dijeda @lintas-browser', async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript(installFakeSpeech, { voices: [LOCAL_VOICE], utteranceMs: 30_000 });
  await openLinked(page, PADANG);
  await page.locator('[data-action="aw-story"]').evaluate((el) => el.click());
  const control = (name) => page.locator(`[data-story="${name}"]`);
  const caption = page.locator('.aw-story__text [data-beat]:visible');
  const visibleClasses = () => classPaths(page).evaluateAll((paths) => paths.filter((path) => Number(path.getAttribute('fill-opacity')) > 0).length);
  await control('toggle').click();
  await control('present').click();
  await expect(control('present')).toHaveAttribute('aria-pressed', 'true');
  await expect(caption).toHaveCount(1);
  await expect(caption).toHaveAttribute('data-beat', '0');
  await expect(control('prev')).toBeDisabled();
  await expect(control('source')).toBeInViewport({ ratio: 1 });
  await expect.poll(visibleClasses).toBe(0);
  await control('next').click();
  await expect(caption).toHaveAttribute('data-beat', '1');
  await expect.poll(visibleClasses).toBe(1);
  const text = await caption.innerText();
  await control('tempo').selectOption('0.8');
  await expect(control('source')).toHaveValue('sigap');
  await control('source').selectOption('browser');
  await expect(caption).toHaveText(text);
  await control('voice').click();
  await expect.poll(async () => (await speechCalls(page)).find((c) => c.type === 'speak')).toMatchObject({ text, rate: 0.8, lang: 'id-ID' });
  await control('toggle').click();
  await expect(caption).toHaveText(text);
  await expect(control('toggle')).toContainText('Lanjut');
  await expect(control('tempo')).toHaveValue('0.8');
  expect((await speechCalls(page)).at(-1).type).toBe('cancel');
  expect(await visibleClasses()).toBe(1);
  await page.keyboard.press('ArrowLeft');
  await expect(caption).toHaveAttribute('data-beat', '0');
  await expect.poll(visibleClasses).toBe(0);
  await page.keyboard.press('ArrowRight');
  await expect(caption).toHaveText(text);
  await control('goto').last().click();
  const [file] = await Promise.all([page.waitForEvent('download'), control('subtitles').click()]);
  expect(file.suggestedFilename()).toMatch(/^SIGAP-13\.71-.*longsor\.srt$/);
  const srt = await readFile(await file.path(), 'utf8');
  expect(srt).toMatch(/^1\r\n00:00:00,000 --> /);
  expect(srt).toContain('Kota Padang');
  expect(srt).toContain('BPBD setempat.');
  await control('exit').click();
  await expect(page.locator('html')).not.toHaveClass(/is-presenting/);
  expect(errors).toEqual([]);
});

test('kuis video Padang hanya dimuat atas permintaan dan mengikuti data longsor', async ({ page }) => {
  const videos = [];
  page.context().on('request', (req) => {
    if (/kuis-padang.*\.mp4/.test(req.url())) videos.push(req.url());
  });
  const quiz = page.getByRole('link', { name: /Kuis video Kiri atau kanan/ });
  await openLinked(page, PADANG);
  await expect(quiz).toBeVisible();
  expect(videos).toHaveLength(0);
  const [pop] = await Promise.all([page.waitForEvent('popup'), quiz.click()]);
  const movie = pop.locator('video');
  await expect.poll(() => movie.evaluate((el) => el.readyState)).toBeGreaterThan(0);
  const info = await movie.evaluate((el) => [el.videoWidth, el.videoHeight, Math.round(el.duration)]);
  expect(info).toEqual([720, 1280, 34]);
  expect(videos.length).toBeGreaterThan(0);
  await pop.close();
  await openLinked(page, PADANG, 'banjir');
  await expect(quiz).toHaveCount(0);
  await openLinked(page, BANDUNG_BARAT);
  await expect(quiz).toHaveCount(0);
});

test('rekaman Indonesia diputar tanpa suara bawaan, mengikuti tempo, dan berhenti saat dijeda @lintas-browser', async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript(installFakeSpeech, { voices: [] });
  await page.addInitScript(() => {
    // Simpan elemen pemutar. Pemutaran, penguraian MP3 dan jam medianya tetap asli.
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      if (this instanceof HTMLAudioElement) window.__storyAudio = this;
      return play.apply(this, args);
    };
  });
  const requests = [];
  page.on('request', (request) => {
    if (request.url().endsWith('.mp3')) requests.push(new URL(request.url()));
  });
  await openLinked(page, PADANG);
  await page.locator('[data-action="aw-story"]').evaluate((el) => el.click());
  const control = (name) => page.locator(`[data-story="${name}"]`);
  await control('toggle').click();
  await control('present').click();
  await expect(control('voice')).toBeEnabled();
  await expect(page.locator('.aw-story__note')).toContainText('Narasi sintetis SIGAP · Suara pria');
  await expect(control('source')).toHaveCount(0);
  expect(requests).toHaveLength(0);
  await control('tempo').selectOption('1.2');
  await control('voice').click();
  const played = () => page.evaluate(() => window.__storyAudio?.currentTime ?? 0);
  await expect.poll(played).toBeGreaterThan(0.15);
  await expect(control('voice')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.__storyAudio.playbackRate)).toBeCloseTo(1.2);
  expect(requests[0].pathname).toContain('cerita-01');
  await expect(page.locator('.aw-story__text .is-now')).toHaveAttribute('data-beat', '1', { timeout: 15_000 });
  await expect.poll(played).toBeGreaterThan(0.15);
  expect(requests.some((r) => r.pathname.includes('cerita-02'))).toBe(true);
  expect(requests.every((r) => r.origin === new URL(page.url()).origin)).toBe(true);
  await control('toggle').click();
  expect(await page.evaluate(() => window.__storyAudio.paused)).toBe(true);
  await control('prev').click();
  await control('toggle').click();
  await expect.poll(played).toBeGreaterThan(0.1);
  await control('exit').click();
  expect(await page.evaluate(() => window.__storyAudio.paused && !window.__storyAudio.src)).toBe(true);
  expect(await spokenTexts(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('kegagalan MP3 mengembalikan teks dan tombol suara bisa dicoba lagi', async ({ page }) => {
  await page.addInitScript(installFakeSpeech, { voices: [] });
  await page.route('**/*.mp3', (route) => route.abort());
  await openLinked(page, BANDUNG_BARAT);
  await page.locator('[data-action="aw-story"]').click();
  const voice = page.locator('[data-story="voice"]');
  await voice.click();
  await expect(page.locator('.aw-story__note')).toContainText('Rekaman gagal diputar');
  await expect(voice).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.aw-story__text .is-now')).toContainText('Bandung Barat');
  await page.unroute('**/*.mp3');
  const [response] = await Promise.all([page.waitForResponse('**/*.mp3'), voice.click()]);
  expect(response.ok()).toBe(true);
  expect(response.url()).toContain('panduan-awal');
  await expect(page.locator('.aw-story__note')).toContainText('Panduan suara sintetis');
  await expect(voice).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-story="exit"]').click();
});

test('presentasi tanpa suara tetap terbaca di lebar 768 dan 320 piksel', async ({ page }) => {
  await page.addInitScript(installFakeSpeech, { voices: [] });
  // Perangkat ini juga tidak bisa mendekode MP3.
  await page.addInitScript(() => { HTMLMediaElement.prototype.canPlayType = () => ''; });
  for (const [width, height] of [[768, 720], [320, 640]]) {
    await page.setViewportSize({ width, height });
    await openLinked(page, PADANG);
    await page.locator('[data-action="aw-story"]').evaluate((el) => el.click());
    // Pemutar dimuat saat diminta: tombol papan ketik baru berlaku setelah kartunya tampil.
    await expect(page.locator('.aw-story__title')).toBeVisible();
    await page.keyboard.press('p');
    await page.keyboard.press('k');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-story="voice"]')).toBeDisabled();
    await expect(page.locator('.aw-story__note')).toContainText('Narasi tampil sebagai teks');
    await expect(page.locator('.aw-story__text [data-beat]:visible')).toHaveAttribute('data-beat', '1');
    for (const selector of ['.aw-story', '.aw-story__count', '.aw-story__controls']) {
      expect(await page.locator(selector).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
    await expect.poll(() => page.evaluate(() => {
      const scale = document.querySelector('.leaflet-control-scale').getBoundingClientRect();
      const card = document.querySelector('.aw-story').getBoundingClientRect();
      return scale.bottom <= card.top;
    })).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('html')).not.toHaveClass(/is-presenting/);
  }
});

test('poster 4:5 mengunduh PNG wilayah dan bisa kembali ke seri serta lembar tunggal @lintas-browser', async ({ page }) => {
  const errors = watchErrors(page);
  await openLinked(page, PADANG);
  const { wilayah, bahaya } = await api(page, `${PADANG}?bahaya=longsor`);
  await page.locator('[data-action="aw-print"]').evaluate((el) => el.click());
  const dialog = sheetDialog(page);
  const mode = (name) => dialog.locator(`[data-mode="${name}"]`);
  await expect(mode('ringkas')).toHaveAttribute('aria-pressed', 'true');
  await mode('poster').click();
  const image = dialog.locator('img.aw-poster');
  await expect(image).toBeVisible();
  const alt = await image.getAttribute('alt');
  expect(alt).toContain(wilayah.nama);
  expect(alt).toContain(`Tinggi ${id.format(bahaya.kelas.find((k) => k.id === 'tinggi').persen_wilayah)}%`);
  expect(await dialog.locator('.aw-dialog__bar').evaluate((bar) => bar.scrollWidth - bar.clientWidth)).toBeLessThanOrEqual(1);
  const [file] = await Promise.all([page.waitForEvent('download'), dialog.locator('[data-action="download"]').click()]);
  expect(file.suggestedFilename()).toBe(`SIGAP-${PADANG}-longsor-1080x1350.png`);
  const bytes = await readFile(await file.path());
  expect(bytes.subarray(1, 4).toString()).toBe('PNG');
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, 1350]);
  await mode('seri').click();
  await expect(page.locator('#aw-print .aw-poster')).toHaveCount(0);
  await expect(dialog.locator('[data-action="download"]')).toBeHidden();
  expect((await printedKeys(page)).length).toBeGreaterThan(1);
  await mode('ringkas').click();
  await expect(page.locator('#aw-print .aw-sheet')).toHaveCount(1);
  await dialog.locator('[data-action="close"]').click();
  await expect(page.locator('#aw-print')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test.describe('suara narasi cerita (mesin suara tiruan)', () => {
  const startStory = async (page) => {
    await openLinked(page, PADANG);
    await page.locator('[data-action="aw-story"]').click();
    await expect(page.locator('.aw-story__title')).toHaveText('Temuan utama');
  };
  const toggle = (page) => page.locator('[data-story="toggle"]');
  const voice = (page) => page.locator('[data-story="voice"]');
  const note = (page) => page.locator('.aw-story__note');
  const source = (page) => page.locator('[data-story="source"]');

  test('narator pria SIGAP untuk Kota Padang dan pergantian sumber menghentikan suara lama', async ({ page }) => {
    const errors = watchErrors(page);
    await page.addInitScript(installFakeSpeech, { voices: [LOCAL_VOICE], utteranceMs: 30_000 });
    await startStory(page);
    await expect(source(page)).toHaveValue('sigap');
    await expect(source(page).locator('option:checked')).toHaveText('Pria · SIGAP');
    await expect(note(page)).toContainText('Suara pria untuk Kota Padang');
    const [clip] = await Promise.all([page.waitForResponse('**/*.mp3'), voice(page).click()]);
    expect(clip.url()).toContain('cerita-01');
    expect(await spokenTexts(page)).toEqual([]);
    const line = page.locator('.aw-story__text .is-now');
    const first = await line.innerText();
    await source(page).selectOption('browser');
    await expect.poll(async () => (await spokenTexts(page))[0]).toBe(first);
    await source(page).selectOption('sigap');
    await expect(line).toHaveText(first);
    await expect(note(page)).toContainText('Suara pria');
    expect((await speechCalls(page)).at(-1).type).toBe('cancel');
    await page.locator('[data-story="exit"]').click();
    expect(errors).toEqual([]);
  });

  test('Kabupaten Bandung tetap memakai suara Akrab saat Kota Padang dipilih sebagai pembanding', async ({ page }) => {
    await page.addInitScript(installFakeSpeech, { voices: [LOCAL_VOICE] });
    await page.goto('/?analisis=32.04&bahaya=longsor&banding=13.71');
    await ready(page);
    // Cerita perbandingan baru terbuka setelah ringkasan wilayah pembanding tiba.
    await expect(page.locator('.aw-cmp__row')).toHaveCount(2);
    await page.locator('[data-action="aw-story"]').click();
    // Menu narator menulis "Pria · SIGAP" untuk semua wilayah. Rekaman Akrab dikenali
    // dari keterangannya, yang berbeda dari keterangan rekaman Kota Padang.
    await expect(source(page).locator('option:checked')).toHaveText('Pria · SIGAP');
    await expect(note(page)).toContainText('Suara pria SIGAP');
    await page.locator('[data-story="exit"]').click();
  });

  test('menyalakan suara saat cerita dijeda langsung membacakan adegan itu, kalimat demi kalimat', async ({ page }) => {
    const errors = watchErrors(page);
    // Suara daring ada lebih dulu di daftar; yang terpasang di perangkat tetap dipilih.
    await page.addInitScript(installFakeSpeech, { voices: [ONLINE_VOICE, LOCAL_VOICE] });
    await startStory(page);
    await source(page).selectOption('browser');
    // Suara mati bawaan: belum ada yang diminta dari mesin suara.
    await expect(voice(page)).toHaveAttribute('aria-pressed', 'false');
    expect(await spokenTexts(page)).toEqual([]);
    await expect(note(page)).toContainText('terpasang di perangkat ini');

    await toggle(page).click();
    await expect(toggle(page)).toContainText('Lanjut');
    await voice(page).click();
    // Cerita berjalan lagi dan adegan yang tampil dibacakan dari awal.
    await expect(voice(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(toggle(page)).toContainText('Jeda');
    const text = await page.locator('.aw-story__text').innerText();
    await expect.poll(async () => (await spokenTexts(page)).join(' ')).toBe(text);
    await toggle(page).click();
    await expect(toggle(page)).toContainText('Lanjut');

    const spoken = (await speechCalls(page)).filter((call) => call.type === 'speak');
    for (const call of spoken) {
      expect(call.text).toMatch(/[.!?]$/);
      expect(call.voice).toBe(LOCAL_VOICE.name);
      expect(call.lang).toBe('id-ID');
    }
    // Jeda menghentikan suara dan tidak ada yang dibacakan sesudahnya.
    const afterPause = await speechCalls(page);
    expect(afterPause.at(-1).type).toBe('cancel');
    await page.waitForTimeout(1_200);
    expect(await speechCalls(page)).toHaveLength(afterPause.length);
    expect(errors).toEqual([]);
  });

  test('pindah adegan menghentikan ucapan lama sebelum membacakan adegan baru', async ({ page }) => {
    const errors = watchErrors(page);
    // Pilihan suara tersimpan dari kunjungan sebelumnya; ucapan dibuat lama supaya
    // perpindahan terjadi saat adegan pertama masih dibacakan.
    await page.addInitScript(() => localStorage.setItem('sigap-cerita-suara', 'on'));
    await page.addInitScript(installFakeSpeech, { voices: [LOCAL_VOICE], utteranceMs: 30_000 });
    await startStory(page);
    await expect(voice(page)).toHaveAttribute('aria-pressed', 'true');
    await source(page).selectOption('browser');
    const first = await page.locator('.aw-story__text').innerText();
    await expect.poll(async () => (await spokenTexts(page)).join(' ')).toBe(first);

    await page.locator('[data-story="next"]').click();
    await expect(page.locator('.aw-story__count')).toContainText('Adegan 2');
    const second = await page.locator('.aw-story__text').innerText();
    await expect.poll(async () => (await spokenTexts(page)).join(' ')).toBe(`${first} ${second}`);
    const calls = await speechCalls(page);
    const firstOfSecond = calls.findIndex((call) => call.type === 'speak' && second.startsWith(call.text));
    const lastOfFirst = calls.findLastIndex((call, i) => i < firstOfSecond && call.type === 'speak');
    // Di antara ucapan terakhir adegan pertama dan ucapan pertama adegan kedua ada penghentian.
    expect(calls.slice(lastOfFirst + 1, firstOfSecond).some((call) => call.type === 'cancel')).toBe(true);
    await page.locator('[data-story="exit"]').click();
    expect((await speechCalls(page)).at(-1).type).toBe('cancel');
    expect(errors).toEqual([]);
  });

  test('suara daring ditulis terus terang, dan suara yang tidak pernah mulai tidak dibiarkan menyala', async ({ page }) => {
    const errors = watchErrors(page);
    await page.addInitScript(installFakeSpeech, { voices: [ONLINE_VOICE], mute: true });
    await startStory(page);
    await expect(source(page).locator('option[value="browser"]')).toContainText('kirim teks');
    await source(page).selectOption('browser');
    // Hanya ada suara daring: catatannya mengatakan teks narasi dikirim ke layanan suara browser.
    await expect(note(page)).toContainText('layanan suara daring browser ini');
    await expect(note(page)).toContainText('teks narasi dikirim ke layanan itu');
    await voice(page).click();
    await expect(voice(page)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await spokenTexts(page)).length).toBeGreaterThan(0);
    expect((await speechCalls(page)).find((call) => call.type === 'speak').voice).toBe(ONLINE_VOICE.name);
    // Mesin suara tiruan ini tidak pernah mulai berbunyi: tombol suara mati sendiri,
    // alasannya ditulis, dan cerita tetap berjalan sebagai teks.
    await expect(voice(page)).toHaveAttribute('aria-pressed', 'false', { timeout: 15_000 });
    await expect(note(page)).toContainText('Suara tidak keluar di browser ini');
    await expect(toggle(page)).toContainText('Jeda');
    expect(errors).toEqual([]);
  });
});

// Di HP peta analisis hanya setinggi beberapa ratus piksel. Yang diperiksa bukan hanya
// letak tombol, tetapi berapa bagian wilayah yang benar-benar terlihat.
async function checkPhoneLayout(page) {
  const errors = watchErrors(page);
  await openLinked(page, PADANG);
  const view = page.viewportSize();
  const noHorizontalScroll = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(view.width);
    expect(await page.locator('.aw-body').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  };

  // Analisis: alat peta terlipat di balik satu tombol, wilayah terlihat utuh.
  expect(await visibleToolGroups(page)).toEqual(['fold']);
  await expect.poll(() => outlineVisibleShare(page)).toBeGreaterThan(0.98);
  await noHorizontalScroll();
  // Tabel pembanding nasional (yang dulu melebarkan panel di 320 px) dibuka.
  const national = page.locator('.aw-tableview summary', { hasText: 'Pembanding: seluruh Indonesia' });
  if (await national.count()) {
    await national.first().evaluate((el) => el.click());
    await noHorizontalScroll();
  }
  // Alat tidak hilang, hanya terlipat: tombolnya membuka dan melipatnya lagi.
  const fold = page.locator('[data-tool="fold"]');
  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-tool="terrain"]')).toBeVisible();
  await fold.click();
  expect(await visibleToolGroups(page)).toEqual(['fold']);

  // Cerita: bilah atas dan legenda tersembunyi, alat tetap terlipat, kendali sebaris di
  // dasar kartu, narasi terlihat di atasnya, dan wilayah tetap terlihat utuh.
  await page.locator('[data-action="aw-story"]').evaluate((el) => el.click());
  await expect(page.locator('.aw-story__title')).toBeVisible();
  await page.locator('[data-story="toggle"]').click();
  await page.locator('.aw-story__steps button').nth(1).click();
  await expect(page.locator('.aw-story__count')).toContainText('Adegan 2 dari');
  await expect(page.locator('.topbar')).toBeHidden();
  await expect(page.locator('.map-legend')).toBeHidden();
  expect(await visibleToolGroups(page)).toEqual(['fold']);
  await expect.poll(() => outlineVisibleShare(page)).toBeGreaterThan(0.98);
  const controls = await page.locator('.aw-story__controls [data-story]').evaluateAll((els) => els.filter((el) => el.offsetParent).map((el) => el.getBoundingClientRect().toJSON()));
  expect(controls.length).toBeGreaterThanOrEqual(4);
  for (const box of controls) {
    expect(box.top).toBeCloseTo(controls[0].top, 0);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.bottom).toBeLessThanOrEqual(view.height);
    expect(box.right).toBeLessThanOrEqual(view.width);
  }
  const text = await page.locator('.aw-story__text').boundingBox();
  expect(text.y).toBeGreaterThan(view.height * 0.5);
  expect(text.y + 40).toBeLessThan(controls[0].top);
  await page.locator('[data-story="exit"]').click();
  await expect(page.locator('.topbar')).toBeVisible();
  await expect(page.locator('.aw-finding')).toBeVisible();
  expect(errors).toEqual([]);
}

test.describe('cerita dengan gerakan biasa: medan 3D yang belum selesai dibuka', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('meninggalkan adegan medan sebelum medannya siap menutup medan itu; kembali membukanya lagi', async ({ page }) => {
    const errors = watchErrors(page);
    await openLinked(page, PADANG);
    await page.locator('[data-action="aw-story"]').click();
    await page.locator('[data-story="toggle"]').click();
    const chapters = page.locator('.aw-story__steps button');
    const titles = await chapters.evaluateAll((buttons) => buttons.map((button) => button.title));
    const terrain = titles.indexOf('Bentuk medan');
    expect(terrain).toBeGreaterThan(0);
    // Masuk adegan medan lalu langsung pergi: kode medan 3D baru diunduh saat itu,
    // jadi medannya selesai dibuka setelah adegannya sudah berganti.
    await chapters.nth(terrain).click();
    await chapters.nth(terrain - 1).click();
    await expect(page.locator('.aw-story__count')).toContainText(`Adegan ${terrain} dari`);
    await page.waitForTimeout(6_000);
    await expect(page.locator('html')).not.toHaveClass(/is-3d/);
    // Kembali ke adegan medan: terbuka; keluar dari cerita: tertutup lagi.
    await chapters.nth(terrain).click();
    await expect(page.locator('html')).toHaveClass(/is-3d/, { timeout: 60_000 });
    await page.locator('[data-story="exit"]').click();
    await expect(page.locator('html')).not.toHaveClass(/is-3d/, { timeout: 30_000 });
    expect(errors).toEqual([]);
  });

  test('melompat ke adegan medan saat peta masih di pandangan provinsi: kamera 3D tetap membingkai wilayahnya', async ({ page }) => {
    const errors = watchErrors(page);
    await openLinked(page, PADANG);
    await page.locator('[data-action="aw-story"]').click();
    // Cerita sedang diputar; ketukan pertamanya menampilkan seluruh provinsi.
    await expect(page.locator('.aw-story__text [data-beat]').first()).toHaveClass(/is-now/);
    const chapters = page.locator('.aw-story__steps button');
    const titles = await chapters.evaluateAll((buttons) => buttons.map((button) => button.title));
    await chapters.nth(titles.indexOf('Bentuk medan')).click();
    // Dijeda supaya adegannya tidak berganti selagi medan disiapkan.
    await page.keyboard.press('k');
    await expect(page.locator('html')).toHaveClass(/is-3d/, { timeout: 60_000 });
    // Pembesaran relief otomatis mengikuti jarak pandang: 1,5× sampai 4× untuk satu kota,
    // 8× ke atas untuk satu provinsi. Kemiringannya pun sampai ke nilai untuk jarak itu.
    const readout = page.locator('.map3d-readout');
    await expect(readout).toContainText(/Relief diperbesar (1,5|2|3|4)× \(otomatis\) · miring 60°/, { timeout: 30_000 });
    await page.waitForTimeout(3_000);
    await expect(readout).toContainText(/Relief diperbesar (1,5|2|3|4)× \(otomatis\) · miring 60°/);
    await page.locator('[data-story="exit"]').click();
    await expect(page.locator('html')).not.toHaveClass(/is-3d/, { timeout: 30_000 });
    expect(errors).toEqual([]);
  });
});

// Bagian medan di HP: grafik dan tabelnya muat di lembar, dan ceritanya memuat adegan
// medan di peta 2D (medan 3D tidak dipakai di HP).
async function checkPhoneTerrain(page) {
  const errors = watchErrors(page);
  await openLinked(page, PADANG);
  await terrainReady(page);
  const view = page.viewportSize();
  const section = terrain(page);
  await section.locator('details.aw-tableview summary').evaluate((el) => el.click());
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(view.width);
  expect(await page.locator('.aw-body').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  // Nama baris tidak terpotong, dan tiap baris punya lintasan yang cukup lebar untuk dibaca.
  const rows = await section.locator('.aw-range__row').evaluateAll((all) =>
    all.map((row) => {
      const label = row.querySelector('.aw-range__label');
      const box = row.getBoundingClientRect();
      return { clipped: label.scrollWidth > label.clientWidth + 1, left: box.left, right: box.right, track: row.querySelector('.aw-range__track')?.getBoundingClientRect().width ?? null };
    }),
  );
  expect(rows.length).toBeGreaterThan(3);
  for (const row of rows) {
    expect(row.clipped).toBe(false);
    expect(row.left).toBeGreaterThanOrEqual(0);
    expect(row.right).toBeLessThanOrEqual(view.width);
    if (row.track !== null) expect(row.track).toBeGreaterThanOrEqual(100);
  }

  await page.locator('[data-action="aw-story"]').evaluate((el) => el.click());
  await expect(page.locator('.aw-story__title')).toBeVisible();
  await page.locator('[data-story="toggle"]').click();
  const chapters = page.locator('.aw-story__steps button');
  const titles = await chapters.evaluateAll((buttons) => buttons.map((button) => button.title));
  expect(titles).toContain('Bentuk medan');
  await chapters.nth(titles.indexOf('Bentuk medan')).click();
  await expect(page.locator('.aw-story__title')).toHaveText('Bentuk medan');
  await expect(page.locator('html')).not.toHaveClass(/is-3d/);
  await expect(page.locator('.aw-story__text')).toContainText('derajat');
  await expect.poll(() => outlineVisibleShare(page)).toBeGreaterThan(0.98);
  for (const selector of ['[data-story="toggle"]', '[data-story="next"]', '[data-story="exit"]']) {
    const box = await page.locator(selector).boundingBox();
    expect(box.y + box.height, selector).toBeLessThanOrEqual(view.height);
  }
  await page.locator('[data-story="exit"]').click();
  await expect(page.locator('.aw-finding')).toBeVisible();
  expect(errors).toEqual([]);
}

// Dialog infografis di HP: bilahnya dua baris, tidak ada yang terpotong, dan pilihan
// bentuk setinggi jari; lembar seri diperkecil selebar layar.
async function checkPhoneInfographic(page) {
  const errors = watchErrors(page);
  // Medan ditahan dulu, supaya keterangan dan tombol "Perbarui seri" ikut diperiksa.
  const hold = await holdTerrain(page, PADANG);
  await openLinked(page, PADANG);
  const view = page.viewportSize();
  await page.locator('[data-action="aw-print"]').evaluate((el) => el.click());
  const dialog = page.locator('dialog.aw-dialog[open]');
  await expect(dialog.locator('.aw-dialog__scaler .aw-sheet')).toHaveCount(1);
  // Keterangan muat selebar layar dan tidak terpotong.
  const note = dialog.locator('.aw-dialog__note');
  await expect(note).toContainText('belum memuat halaman medan');
  const noteBox = await note.boundingBox();
  expect(noteBox.x).toBeGreaterThanOrEqual(0);
  expect(noteBox.x + noteBox.width).toBeLessThanOrEqual(view.width);
  expect(await note.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await dialog.locator('[data-mode="seri"]').click();
  const before = await dialog.locator('.aw-dialog__scaler .aw-sheet').count();
  expect(before).toBeGreaterThanOrEqual(3);
  // Tombol "Perbarui seri" setinggi jari dan di dalam layar; menekannya menambah halaman medan.
  await hold.arrive();
  const refresh = dialog.locator('[data-action="refresh"]');
  await expect(refresh).toHaveText('Perbarui seri');
  const refreshBox = await refresh.boundingBox();
  expect(refreshBox.height).toBeGreaterThanOrEqual(44);
  expect(refreshBox.x).toBeGreaterThanOrEqual(0);
  expect(refreshBox.x + refreshBox.width).toBeLessThanOrEqual(view.width);
  await refresh.click();
  await expect(dialog.locator('.aw-dialog__scaler .aw-sheet')).toHaveCount(before + 1);
  // Lembar tetap terlihat di bawah keterangan (paling sedikit sepertiga tinggi layar).
  expect((await dialog.locator('.aw-dialog__stage').boundingBox()).height).toBeGreaterThan(view.height / 3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(view.width);
  expect(await dialog.locator('.aw-dialog__bar').evaluate((bar) => bar.scrollWidth - bar.clientWidth)).toBeLessThanOrEqual(1);
  for (const selector of ['[data-mode="ringkas"]', '[data-mode="seri"]', '[data-action="print"]', '[data-action="close"]']) {
    const box = await dialog.locator(selector).boundingBox();
    expect(box.x, selector).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, selector).toBeLessThanOrEqual(view.width);
    expect(Math.min(box.width, box.height), selector).toBeGreaterThanOrEqual(42);
  }
  // Judul tetap terbaca (tidak terjepit sampai habis oleh tombol di sampingnya).
  expect((await dialog.locator('.aw-dialog__bar h2').boundingBox()).width).toBeGreaterThan(120);
  // Lembar diperkecil sampai muat selebar layar.
  const sheet = await dialog.locator('.aw-dialog__scaler').first().boundingBox();
  expect(sheet.x).toBeGreaterThanOrEqual(0);
  expect(sheet.x + sheet.width).toBeLessThanOrEqual(view.width);
  await dialog.locator('[data-action="close"]').click();
  await expect(page.locator('dialog.aw-dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
}

test.describe('analisis wilayah di layar HP', () => {
  test('wilayah terlihat utuh saat analisis dan saat cerita; alat peta terlipat @hp', async ({ page }) => {
    await checkPhoneLayout(page);
  });

  test('dialog infografis dan pilihan bentuknya muat di layar HP @hp', async ({ page }) => {
    await checkPhoneInfographic(page);
  });

  test('kelas terhadap medan muat di lembar, dan cerita memuat adegan medan tanpa 3D @hp', async ({ page }) => {
    await checkPhoneTerrain(page);
  });

  test.describe('layar 320 × 640', () => {
    test.use({ viewport: { width: 320, height: 640 } });

    test('wilayah terlihat utuh dan tidak ada gulir mendatar di layar tersempit @hp', async ({ page }) => {
      expect(page.viewportSize().width).toBe(320);
      await checkPhoneLayout(page);
    });

    test('kelas terhadap medan muat di layar tersempit @hp', async ({ page }) => {
      await checkPhoneTerrain(page);
    });

    test('dialog infografis dan pilihan bentuknya muat di layar tersempit @hp', async ({ page }) => {
      await checkPhoneInfographic(page);
    });
  });

  test('lembar bawah, tanpa gulir mendatar, dan cerita yang kendalinya tetap terlihat @hp', async ({ page }) => {
    const errors = watchErrors(page);
    await openLinked(page, PADANG);
    const view = page.viewportSize();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(view.width);
    await expect(page.locator('#sidebar')).toHaveClass(/is-expanded/);
    // Tombol utama cukup besar untuk jari.
    for (const selector of ['[data-action="aw-story"]', '[data-action="aw-print"]', '.aw-class[data-class="tinggi"]', '[data-action="aw-close"]', '#analysis-view [data-hazard="banjir"]']) {
      const box = await page.locator(selector).boundingBox();
      expect(Math.min(box.width, box.height), selector).toBeGreaterThanOrEqual(44);
    }
    // Isi panel tidak melebar melewati lembar.
    expect(await page.locator('.aw-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);

    await page.locator('[data-action="aw-story"]').click();
    await expect(page.locator('.aw-story__title')).toBeVisible();
    // Lembar dikecilkan supaya peta terlihat, dan tetap kecil saat kendalinya ditekan.
    await expect(page.locator('#sidebar')).not.toHaveClass(/is-expanded/);
    await page.locator('[data-story="next"]').click();
    await expect(page.locator('#sidebar')).not.toHaveClass(/is-expanded/);
    for (const selector of ['[data-story="toggle"]', '[data-story="next"]', '[data-story="exit"]']) {
      const box = await page.locator(selector).boundingBox();
      expect(box.y + box.height, selector).toBeLessThanOrEqual(view.height);
      expect(box.height, selector).toBeGreaterThanOrEqual(44);
    }
    await page.locator('[data-story="exit"]').click();
    await expect(page.locator('.aw-finding')).toBeVisible();
    expect(errors).toEqual([]);
  });
});
