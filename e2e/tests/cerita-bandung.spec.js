import { expect, test } from '@playwright/test';

const story = (page, action) => page.locator('[data-story="' + action + '"]');

async function start(page, query) {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      if (this instanceof HTMLAudioElement) window.__playingClip = this;
      return play.apply(this, args);
    };
  });
  await page.goto('/?bahaya=longsor&analisis=' + query, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#analysis-view .aw-finding').first()).toBeVisible();
  await expect(page.locator('#analysis-view .detail-status')).toHaveText('');
  await page.locator('[data-action="aw-story"]').click();
  await expect(story(page, 'voice')).toBeVisible();
}

const position = (page) => page.evaluate(() => window.__playingClip?.currentTime ?? 0);
const file = (page) => page.evaluate(() => window.__playingClip?.currentSrc ?? '');

test('Bandung mempertahankan posisi MP3 saat jeda, termasuk di adegan terakhir', async ({ page }) => {
  await start(page, '32.04');
  await story(page, 'voice').click();
  await expect.poll(() => file(page), { timeout: 18000 }).toContain('panduan-kelas-utama');
  for (const last of [false, true]) {
    if (last) await story(page, 'goto').last().click();
    await expect.poll(() => position(page)).toBeGreaterThan(0.7);
    const before = await position(page);
    const src = await file(page);
    await story(page, 'toggle').click();
    await expect(story(page, 'toggle')).toHaveText('Lanjut');
    await story(page, 'toggle').click();
    await expect.poll(() => page.evaluate(() => !window.__playingClip.paused && window.__playingClip.currentTime > 0)).toBe(true);
    expect(await file(page)).toBe(src);
    expect(await position(page)).toBeGreaterThanOrEqual(before - 0.1);
  }
  await story(page, 'exit').click();
  expect(await page.evaluate(() => window.__playingClip.paused)).toBe(true);
});

test('Bandung melanjutkan suara pada kalimat berikutnya jika satu MP3 gagal', async ({ page }) => {
  const broken = /\/panduan-kelas-utama[^/]*\.mp3$/;
  await page.route(broken, (route) => route.abort());
  await start(page, '32.73');
  await story(page, 'present').click();
  // Jika pembuka lambat, klip pertama yang bersuara bisa sudah kalimat ketiga.
  // Biarkan cerita maju sendiri sampai permintaan yang sengaja digagalkan.
  await Promise.all([
    page.waitForEvent('requestfailed', { predicate: (req) => broken.test(req.url()), timeout: 20_000 }),
    story(page, 'voice').click(),
  ]);
  await expect(page.locator('.aw-story__text .is-now')).toHaveAttribute('data-beat', '1');
  await expect(page.locator('.aw-story__note')).toContainText('Klip ini gagal dimuat');
  await expect(story(page, 'voice')).toHaveAttribute('aria-pressed', 'true');
  // Kalimat ketiga pembuka punya rekaman utuh untuk setiap nilainya (cerita-porsi-*),
  // jadi suara berlanjut dengan rekaman kalimat itu, bukan dengan panduan umum.
  await expect.poll(() => page.evaluate(() => {
    const clip = window.__playingClip;
    return clip?.currentSrc.includes('cerita-porsi-') && !clip.paused ? clip.currentTime : 0;
  }), { timeout: 16_000 }).toBeGreaterThan(0.2);
  await story(page, 'exit').click();
});

test('Bandung menunggu data pembanding, menukar poligon sesuai kalimat, lalu memulihkan wilayah utama', async ({ page }) => {
  await page.route('**/api/analisis-wilayah/32.73?bahaya=longsor', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 950));
    await route.continue();
  });
  await start(page, '32.04&banding=32.73');
  await story(page, 'present').click();
  await story(page, 'toggle').click();
  const compare = story(page, 'goto');
  const names = await compare.evaluateAll((els) => els.map((el) => el.title));
  const n = names.findIndex((name) => name.startsWith('Dua wilayah, dua ukuran') || name === 'Dua ukuran, dua urutan');
  expect(n).toBeGreaterThan(0);
  const label = page.locator('.aw-story__head .detail-eyebrow');
  const outline = () => page.locator('.leaflet-analysis-line-pane path').last().getAttribute('d');
  await compare.nth(n).click();
  await expect(label).toHaveText('Peta · Kota Bandung');
  await expect(page.locator('.aw-story__text .is-now')).toContainText('Kota Bandung');
  const city = await outline();
  expect(city?.length).toBeGreaterThan(20);
  await story(page, 'next').click();
  await expect(label).toHaveText('Peta · Kabupaten Bandung');
  await expect(page.locator('.aw-story__text .is-now')).toContainText('Kabupaten Bandung');
  await expect.poll(outline).not.toBe(city);
  await story(page, 'prev').click();
  await expect(label).toHaveText('Peta · Kota Bandung');
  await story(page, 'exit').click();
  await expect(page.locator('#analysis-view .detail-title')).toHaveText('Kabupaten Bandung');
  await expect.poll(outline).not.toBe(city);
});
