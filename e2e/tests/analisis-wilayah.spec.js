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
    await expect(page.locator('.aw-finding__value')).toHaveText(`${id.format(summary.bahaya.kelas.find((k) => k.id === 'tinggi').persen_wilayah)}%`);

    // Peta digambar dari poligon yang sama: satu jalur per kelas yang ada di data peta.
    const peta = await api(page, `${PADANG}/peta?bahaya=longsor`);
    await expect(classPaths(page)).toHaveCount(peta.kelas.features.length);
    await expect(page.locator('.map-legend')).toContainText(`Analisis wilayah · ${summary.wilayah.nama}`);
    await expect(page.locator('.map-legend .aw-legend-row').first()).toContainText('km²');

    // Catatan longsor dan indikasi mengikuti API yang sama.
    await expect(page.locator('[data-section="riwayat"]')).toContainText(`${summary.riwayat.jumlah} catatan`);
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

  test('gabungan kelas tinggi banjir dan longsor adalah luas unik', async ({ page }) => {
    await openLinked(page, BANDUNG_BARAT);
    const overlap = await api(page, `${BANDUNG_BARAT}/tumpang-tindih`);
    expect(Math.abs(overlap.gabungan.luas_km2 - (overlap.banjir_tinggi.luas_km2 + overlap.longsor_tinggi.luas_km2 - overlap.irisan.luas_km2))).toBeLessThan(0.01);
    const section = page.locator('[data-section="gabungan"]');
    await expect(section).toContainText(`${id.format(overlap.gabungan.persen_wilayah)}%`);
    await expect(section).toContainText('Menjumlahkan dua persentase saja akan menghitung irisan dua kali');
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
    // Tidak ada persen di atas 100 pada peringkat.
    const values = await card.locator('.sx-kv strong').allInnerTexts();
    for (const value of values) expect(Number(value.replace('% luas', '').replace(',', '.'))).toBeLessThanOrEqual(100);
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
    for (let i = 0; i < 8; i++) {
      titles.push(await page.locator('.aw-story__title').innerText());
      if (titles.at(-1) === 'Bentuk medan') break;
      await page.locator('[data-story="next"]').click();
    }
    expect(titles).toContain('Bentuk medan');
    await expect(page.locator('html')).toHaveClass(/is-3d/, { timeout: 60_000 });
    await expect(page.locator('.aw-story__text')).toContainText('bukan kemiringan sebenarnya');
    await page.locator('[data-story="next"]').click();
    await expect(page.locator('html')).not.toHaveClass(/is-3d/, { timeout: 30_000 });
    await page.locator('[data-story="exit"]').click();
    await expect(page.locator('.aw-finding')).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe('analisis wilayah di layar HP', () => {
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
