import { expect, test } from '@playwright/test';
import { openMap, openTab, saveResult, watchErrors } from './helpers.js';

// Tab Sintesis, kartu "Kerentanan dasar": bagian luas kab/kota yang berkelas tinggi di
// peta bahaya InaRISK. Persen dari server dibulatkan satu desimal, jadi tiga keadaan
// yang berbeda dulu sama-sama tampil "0%": kelas tinggi yang ada tetapi sangat sempit,
// nol terukur, dan data yang belum ada. Sekarang ketiganya dibedakan dari luas kelas
// tinggi yang ikut dikirim server.
//
// Angka yang diharapkan dibaca dari jawaban /api/sintesis yang sama, bukan ditulis di
// sini. Empat kabupaten di bawah adalah yang ditemukan pemeriksa pada 14 Des 2026; bila
// data dasar dimuat ulang dan keadaannya berubah, bagiannya dilewati dengan keterangan.

const SANGAT_SEMPIT = ['15.04', '32.12', '33.21', '93.04'];
const decimal = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
const percent = (value) => `${decimal.format(Math.min(100, value))}%`;
const HAZARDS = [
  ['banjir', 'banjir'],
  ['longsor', 'tanah longsor'],
];

// Tulisan yang diharapkan untuk satu bahaya, dari jawaban API (dengan luas).
function expectedShare(kerentanan, hazard) {
  const pct = kerentanan?.[`${hazard}_tinggi_pct`];
  const km2 = kerentanan?.[`${hazard}_tinggi_km2`];
  if (pct == null) return null;
  if (km2 === 0) return '0%';
  if (Math.round(pct * 10) === 0) return '< 0,1%';
  return percent(pct);
}

function expectedSentence(kerentanan) {
  const parts = HAZARDS.map(([id, label]) => [label, expectedShare(kerentanan, id)]);
  const known = parts.filter(([, share]) => share !== null);
  const missing = parts.filter(([, share]) => share === null).map(([label]) => label);
  if (!known.length) return `Zona bahaya tinggi InaRISK: data ${missing.join(' dan ')} untuk kab/kota ini belum tersedia.`;
  const text = `Zona bahaya tinggi InaRISK: ${known.map(([label, share]) => `${label} ${share}`).join(' dan ')} dari luas wilayah (raster ±550 m, hitung sel utuh).`;
  return missing.length ? `${text} Data ${missing.join(' dan ')} belum tersedia.` : text;
}

const sintesis = async (page) => (await page.request.get('/api/sintesis')).json();
const detail = (page) => page.locator('#sintesis .sx-detail');
const exposureCard = (page) => detail(page).locator('[data-card="kerentanan"]');
const rankingCard = (page) => page.locator('#sintesis .sx-grid .sx-card', { hasText: 'Kerentanan dasar' });

async function openSintesis(page) {
  await openMap(page);
  await openTab(page, 'Sintesis');
  await expect(page.locator('#sintesis .sx-head')).toBeVisible({ timeout: 60_000 });
}

// Buka "cara hitung" satu kab/kota lewat kotak cari (nama dari jawaban API).
async function openRegion(page, region) {
  const search = page.locator('#sintesis [data-action="sx-search"]');
  await search.fill(region.nama);
  await page.locator(`#sintesis .sx-row[data-region="${region.kode}"]`).click();
  await expect(detail(page).locator('.sx-detail__title')).toHaveText(region.nama.replace(/^Kabupaten /, 'Kab. '));
}

// Jawaban /api/sintesis yang diubah sebelum sampai ke halaman (untuk keadaan yang tidak
// ada di data: bahaya tanpa baris, kab/kota tanpa baris, jawaban server lama).
async function routeSintesis(page, change) {
  const original = await sintesis(page);
  const changed = structuredClone(original);
  change(changed.regions);
  await page.route('**/api/sintesis', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(changed) }));
  return changed;
}

test.describe('sintesis: kerentanan dasar', () => {
  test('jawaban API membawa luas kelas tinggi di samping persen lama, untuk semua kab/kota', async ({ page }) => {
    const data = await sintesis(page);
    expect(data.regions.length).toBeGreaterThan(500);
    const counts = { tanpa_data: 0, nol: 0, sangat_sempit: 0, ada: 0 };
    for (const region of data.regions) {
      const k = region.kerentanan;
      if (k === null) {
        counts.tanpa_data += 2;
        continue;
      }
      expect(Object.keys(k), region.kode).toEqual(['banjir_tinggi_pct', 'longsor_tinggi_pct', 'banjir_tinggi_km2', 'longsor_tinggi_km2']);
      for (const [hazard] of HAZARDS) {
        const [pct, km2] = [k[`${hazard}_tinggi_pct`], k[`${hazard}_tinggi_km2`]];
        // Persen dan luas ada bersama atau tidak ada bersama; nol terukur berarti keduanya nol.
        expect(pct === null, `${region.kode} ${hazard}`).toBe(km2 === null);
        if (km2 === null) counts.tanpa_data++;
        else if (km2 === 0) {
          expect(pct, `${region.kode} ${hazard}`).toBe(0);
          counts.nol++;
        } else {
          expect(km2, `${region.kode} ${hazard}`).toBeGreaterThan(0);
          // Persen tetap satu desimal seperti sebelumnya.
          expect(Math.abs(pct * 10 - Math.round(pct * 10)), `${region.kode} ${hazard}`).toBeLessThan(1e-9);
          if (pct === 0) counts.sangat_sempit++;
          else counts.ada++;
        }
      }
    }
    saveResult('sintesis-kerentanan', { wilayah: data.regions.length, keadaan: counts, sangat_sempit: data.regions.filter((r) => HAZARDS.some(([h]) => r.kerentanan?.[`${h}_tinggi_km2`] > 0 && r.kerentanan[`${h}_tinggi_pct`] === 0)).map((r) => r.kode) });
  });

  test('empat kabupaten yang kelas tinggi longsornya sangat sempit: "< 0,1%", bukan "0%" (data aktual)', async ({ page }) => {
    const errors = watchErrors(page);
    const data = await sintesis(page);
    const byKode = new Map(data.regions.map((r) => [r.kode, r]));
    await openSintesis(page);
    let checked = 0;
    for (const kode of SANGAT_SEMPIT) {
      const region = byKode.get(kode);
      const k = region?.kerentanan;
      if (!(k?.longsor_tinggi_km2 > 0 && k.longsor_tinggi_pct === 0)) {
        test.info().annotations.push({ type: 'data berubah', description: `${kode}: kelas tinggi longsornya tidak lagi di bawah 0,05% luas wilayah` });
        continue;
      }
      // Angka yang sama dengan ringkasan hitung sel utuh di Analisis Wilayah (bukan angka
      // yang dipotong di batas), dan bagiannya memang di bawah 0,05%.
      const analisis = await (await page.request.get(`/api/analisis-wilayah/${kode}?bahaya=longsor`)).json();
      const tersimpan = analisis.bahaya.ringkasan_tersimpan;
      expect(tersimpan.metode, kode).toBe('hitung_sel_utuh');
      expect(tersimpan.tinggi_km2, kode).toBe(Math.round(k.longsor_tinggi_km2 * 10) / 10);
      const share = (100 * k.longsor_tinggi_km2) / analisis.wilayah.luas_km2;
      expect(share, kode).toBeGreaterThan(0);
      expect(share, kode).toBeLessThan(0.05);

      await openRegion(page, region);
      const card = exposureCard(page);
      await expect(card.locator('.sx-card__text')).toHaveText(expectedSentence(k));
      await expect(card).toContainText('tanah longsor < 0,1% dari luas wilayah');
      await expect(card).not.toContainText('tanah longsor 0%');
      checked++;
    }
    test.skip(checked === 0, 'Tidak ada lagi kabupaten contoh yang kelas tinggi longsornya di bawah 0,05% luas wilayah.');
    expect(errors).toEqual([]);
  });

  test('nol terukur tetap "0%", dan angka lain tetap satu desimal seperti di jawaban API (data aktual)', async ({ page }) => {
    const data = await sintesis(page);
    const zero = data.regions.find((r) => r.kerentanan?.longsor_tinggi_km2 === 0 && r.kerentanan.banjir_tinggi_pct > 0);
    const both = data.regions.find((r) => r.kerentanan?.longsor_tinggi_pct > 0 && r.kerentanan.banjir_tinggi_pct > 0);
    const near = data.regions
      .filter((r) => r.kerentanan?.longsor_tinggi_pct === 0.1)
      .sort((a, b) => a.kerentanan.longsor_tinggi_km2 - b.kerentanan.longsor_tinggi_km2)[0];
    test.skip(!zero || !both, 'Data dasar tidak memuat kab/kota kontrol.');
    await openSintesis(page);

    await openRegion(page, zero);
    await expect(exposureCard(page).locator('.sx-card__text')).toHaveText(expectedSentence(zero.kerentanan));
    await expect(exposureCard(page)).toContainText('tanah longsor 0% dari luas wilayah');
    await expect(exposureCard(page)).not.toContainText('< 0,1%');

    await openRegion(page, both);
    await expect(exposureCard(page).locator('.sx-card__text')).toHaveText(expectedSentence(both.kerentanan));
    await expect(exposureCard(page).locator('.sx-card__meta')).toContainText('Dua angka ini tidak boleh dijumlahkan');

    // Tepat di atas batas pembulatan: 0,1% tetap ditulis 0,1%, bukan "< 0,1%".
    if (near) {
      await openRegion(page, near);
      await expect(exposureCard(page)).toContainText('tanah longsor 0,1% dari luas wilayah');
      await expect(exposureCard(page)).not.toContainText('< 0,1%');
    }

    // Peringkat: lima teratas tiap bahaya, urutannya menurut persen dari jawaban API.
    for (const [hazard, , title] of [['banjir', '', 'Banjir'], ['longsor', '', 'Tanah longsor']]) {
      const key = `${hazard}_tinggi_pct`;
      const top = data.regions
        .filter((r) => r.kerentanan?.[key] > 0)
        .sort((a, b) => b.kerentanan[key] - a.kerentanan[key])
        .slice(0, 5);
      const shown = await rankingCard(page).evaluate((card, label) => {
        const rows = [];
        let inside = false;
        for (const el of card.children) {
          if (el.classList.contains('sx-label')) inside = el.textContent === label;
          else if (inside && el.classList.contains('sx-kv')) rows.push([el.querySelector('[data-region]').dataset.region, el.querySelector('strong').textContent]);
        }
        return rows;
      }, title);
      expect(shown, title).toEqual(top.map((r) => [r.kode, `${percent(r.kerentanan[key])} luas`]));
    }
  });

  test('data yang belum ada, batas pembulatan, dan jawaban server lama: tiap keadaan ditulis berbeda', async ({ page }) => {
    const errors = watchErrors(page);
    await openMap(page);
    const changed = await routeSintesis(page, (regions) => {
      // Enam kab/kota pertama diberi keadaan yang tidak (atau belum tentu) ada di data.
      regions[0].kerentanan = { banjir_tinggi_pct: 24.8, longsor_tinggi_pct: null, banjir_tinggi_km2: 310.5, longsor_tinggi_km2: null };
      regions[1].kerentanan = null;
      regions[2].kerentanan = { banjir_tinggi_pct: 0, longsor_tinggi_pct: 0.1, banjir_tinggi_km2: 0.9, longsor_tinggi_km2: 1 };
      regions[3].kerentanan = { banjir_tinggi_pct: 12.3, longsor_tinggi_pct: 0 };
      regions[4].kerentanan = { banjir_tinggi_pct: 104.3, longsor_tinggi_pct: 0, banjir_tinggi_km2: 128, longsor_tinggi_km2: 0 };
      regions[5].kerentanan = { banjir_tinggi_pct: null, longsor_tinggi_pct: null, banjir_tinggi_km2: null, longsor_tinggi_km2: null };
    });
    await openTab(page, 'Sintesis');
    await expect(page.locator('#sintesis .sx-head')).toBeVisible({ timeout: 60_000 });
    const text = () => exposureCard(page).locator('.sx-card__text');
    const note = () => exposureCard(page).locator('.sx-card__meta');
    const [satuBahaya, tanpaBaris, batas, lama, lebih, kosong] = changed.regions;

    // Hanya satu bahaya yang datanya ada: yang lain "belum tersedia", bukan 0%.
    await openRegion(page, satuBahaya);
    await expect(text()).toHaveText('Zona bahaya tinggi InaRISK: banjir 24,8% dari luas wilayah (raster ±550 m, hitung sel utuh). Data tanah longsor belum tersedia.');
    await expect(note()).toHaveText('Luas yang dipotong tepat di batas wilayah ada di Analisis wilayah.');
    await expect(exposureCard(page)).not.toContainText('tanah longsor 0%');

    // Kab/kota tanpa baris sama sekali: kartunya tetap ada dan mengatakannya.
    for (const region of [tanpaBaris, kosong]) {
      await openRegion(page, region);
      await expect(text()).toHaveText('Zona bahaya tinggi InaRISK: data banjir dan tanah longsor untuk kab/kota ini belum tersedia.');
      await expect(note()).toHaveCount(0);
    }

    // Di sekitar batas pembulatan: di bawah 0,05% "< 0,1%", dari 0,05% "0,1%".
    await openRegion(page, batas);
    await expect(text()).toHaveText('Zona bahaya tinggi InaRISK: banjir < 0,1% dan tanah longsor 0,1% dari luas wilayah (raster ±550 m, hitung sel utuh).');

    // Jawaban server lama (tanpa luas): 0 tidak bisa dibedakan dari sangat sempit.
    await openRegion(page, lama);
    await expect(text()).toHaveText('Zona bahaya tinggi InaRISK: banjir 12,3% dan tanah longsor < 0,1% dari luas wilayah (raster ±550 m, hitung sel utuh).');

    // Hitung sel utuh di atas 100% ditulis paling besar 100%; nol terukur tetap 0%.
    await openRegion(page, lebih);
    await expect(text()).toHaveText('Zona bahaya tinggi InaRISK: banjir 100% dan tanah longsor 0% dari luas wilayah (raster ±550 m, hitung sel utuh).');

    // Tanda "<" tampil sebagai teks, tidak terbaca sebagai markah.
    await openRegion(page, batas);
    expect(await text().evaluate((el) => el.children.length)).toBe(0);
    expect(errors).toEqual([]);
  });

  test('peringkat: kelas tinggi yang sangat sempit ikut di urutan bawah, nol dan tanpa data tidak ikut', async ({ page }) => {
    await openMap(page);
    const changed = await routeSintesis(page, (regions) => {
      for (const region of regions) region.kerentanan = { banjir_tinggi_pct: 0, longsor_tinggi_pct: 0, banjir_tinggi_km2: 0, longsor_tinggi_km2: 0 };
      regions[0].kerentanan = { banjir_tinggi_pct: 40, longsor_tinggi_pct: 0, banjir_tinggi_km2: 400, longsor_tinggi_km2: 0.3 };
      regions[1].kerentanan = { banjir_tinggi_pct: 0, longsor_tinggi_pct: null, banjir_tinggi_km2: 0.6, longsor_tinggi_km2: null };
      regions[2].kerentanan = { banjir_tinggi_pct: 55.5, longsor_tinggi_pct: 12, banjir_tinggi_km2: 555, longsor_tinggi_km2: 120 };
      regions[3].kerentanan = null;
    });
    await openTab(page, 'Sintesis');
    const card = rankingCard(page);
    await expect(card).toBeVisible({ timeout: 60_000 });
    const rows = await card.locator('.sx-kv').evaluateAll((all) => all.map((row) => [row.querySelector('[data-region]').dataset.region, row.querySelector('strong').textContent]));
    const [a, b, c] = changed.regions;
    expect(rows).toEqual([
      [c.kode, '55,5% luas'],
      [a.kode, '40% luas'],
      [b.kode, '< 0,1% luas'],
      [c.kode, '12% luas'],
      [a.kode, '< 0,1% luas'],
    ]);
  });

  test('basis data tanpa data zona bahaya: kartu peringkat dan kartu kab/kota sama-sama mengatakan belum tersedia', async ({ page }) => {
    await openMap(page);
    const changed = await routeSintesis(page, (regions) => {
      for (const region of regions) region.kerentanan = null;
    });
    await openTab(page, 'Sintesis');
    await expect(rankingCard(page)).toContainText('Belum tersedia: data zona bahaya InaRISK belum dimuat', { timeout: 60_000 });
    await expect(rankingCard(page).locator('.sx-kv')).toHaveCount(0);
    await openRegion(page, changed.regions[0]);
    await expect(exposureCard(page)).toContainText('data banjir dan tanah longsor untuk kab/kota ini belum tersedia');
    await expect(page.locator('#sintesis')).not.toContainText('0% dari luas wilayah');
  });
});

// Kartu yang sama di lembar bawah HP: kalimatnya muat, tanpa gulir mendatar.
async function checkPhoneCard(page) {
  const errors = watchErrors(page);
  const data = await sintesis(page);
  const region = data.regions.find((r) => r.kerentanan?.longsor_tinggi_km2 > 0 && r.kerentanan.longsor_tinggi_pct === 0) ?? data.regions.find((r) => r.kerentanan);
  test.skip(!region, 'Data zona bahaya belum dimuat.');
  await openSintesis(page);
  await openRegion(page, region);
  const view = page.viewportSize();
  const card = exposureCard(page);
  await card.scrollIntoViewIfNeeded();
  await expect(card.locator('.sx-card__text')).toHaveText(expectedSentence(region.kerentanan));
  const box = await card.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width);
  // Kalimatnya tidak terpotong di dalam kartu, dan halaman tidak melebar.
  expect(await card.locator('.sx-card__text').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(view.width);
  // Daftar peringkat di bawahnya juga muat selebar layar.
  const ranking = rankingCard(page);
  await ranking.scrollIntoViewIfNeeded();
  for (const row of await ranking.locator('.sx-kv').all()) {
    const rowBox = await row.boundingBox();
    expect(rowBox.x).toBeGreaterThanOrEqual(0);
    expect(rowBox.x + rowBox.width).toBeLessThanOrEqual(view.width);
  }
  expect(errors).toEqual([]);
}

test.describe('sintesis di layar HP', () => {
  test('kartu kerentanan dasar muat di layar HP @hp', async ({ page }) => {
    await checkPhoneCard(page);
  });

  test.describe('layar 320 × 640', () => {
    test.use({ viewport: { width: 320, height: 640 } });

    test('kartu kerentanan dasar muat di layar tersempit @hp', async ({ page }) => {
      expect(page.viewportSize().width).toBe(320);
      await checkPhoneCard(page);
    });
  });
});
