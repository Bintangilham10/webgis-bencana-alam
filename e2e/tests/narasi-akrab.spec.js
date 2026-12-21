import { expect, test } from '@playwright/test';

test('Akrab daerah hanya meminta MP3 ketika suara menyala dan mengikuti wilayah @lintas-browser', async ({ page }) => {
  const audio = [];
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (url.pathname.endsWith('.mp3')) audio.push(url);
  });
  await page.goto('/?analisis=13.75&bahaya=banjir');
  await expect(page.locator('#analysis-view .aw-finding').first()).toBeVisible();
  await expect(page.locator('#analysis-view .detail-status')).toHaveText('');
  await page.locator('[data-action="aw-story"]').click();
  const voice = page.locator('[data-story="voice"]');
  await expect(voice).toHaveAttribute('aria-pressed', 'false');
  expect(audio).toHaveLength(0);
  const first = page.waitForResponse((r) => r.url().includes('panduan-awal-13-75') && r.ok());
  await voice.click();
  await first;
  expect(audio.every((url) => url.origin === new URL(page.url()).origin && url.pathname.includes('panduan-awal-13-75'))).toBe(true);
  await expect(page.locator('.aw-story__text .is-now')).toHaveAttribute('data-beat', '1', { timeout: 15000 });
  await expect.poll(() => audio.some((url) => url.pathname.includes('panduan-banjir'))).toBe(true);
  await voice.click();
  await expect(voice).toHaveAttribute('aria-pressed', 'false');
  await page.locator('[data-story="exit"]').click();
  expect(audio.some((url) => url.pathname.includes('panduan-longsor') || url.pathname.includes('cerita-01'))).toBe(false);
});

test('unduhan MP3 yang masih berjalan diberi tambahan waktu terbatas sebelum kembali ke teks', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    window.Audio = class extends Audio {
      constructor() {
        super();
        window.clipUji = this;
      }
    };
  });
  // Tahan jawaban agar waktu mulai dan kemajuan unduhan dikendalikan uji.
  const hold = Promise.withResolvers();
  await page.route('**/*.mp3', async (route) => {
    await hold.promise;
    await route.abort();
  });
  try {
    await page.goto('/?analisis=13.75&bahaya=banjir', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#analysis-view .aw-finding').first()).toBeVisible();
    await expect(page.locator('#analysis-view .detail-status')).toHaveText('');
    await page.locator('[data-action="aw-story"]').click();
    const voice = page.locator('[data-story="voice"]');
    const progress = () => page.evaluate(() => window.clipUji.dispatchEvent(new Event('progress')));
    await Promise.all([page.waitForRequest('**/*.mp3'), voice.click()]);
    await page.clock.fastForward(4000);
    await progress();
    await page.clock.fastForward(3000);
    await expect(voice).toHaveAttribute('aria-pressed', 'true', { timeout: 1500 });
    await progress();
    await page.clock.fastForward(3000);
    await progress();
    // Kemajuan terus-menerus tanpa pemutaran tidak boleh menahan cerita selamanya.
    await page.clock.fastForward(2500);
    await expect(voice).toHaveAttribute('aria-pressed', 'false', { timeout: 1500 });
    await expect(page.locator('.aw-story__note')).toContainText('Rekaman gagal diputar');
    // Tanpa satu pun kemajuan, batas awal enam detik tetap berlaku.
    await Promise.all([page.waitForRequest('**/*.mp3'), voice.click()]);
    await page.clock.fastForward(6200);
    await expect(voice).toHaveAttribute('aria-pressed', 'false', { timeout: 1500 });
  } finally {
    hold.resolve();
  }
});
