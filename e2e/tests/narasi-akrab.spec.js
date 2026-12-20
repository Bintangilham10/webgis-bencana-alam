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
