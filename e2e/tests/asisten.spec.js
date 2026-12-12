import { expect, test } from '@playwright/test';
import { openMap, saveResult } from './helpers.js';

// Tanya SIGAP (asisten): kolom tanya di Ikhtisar, percakapan di panel samping,
// baris rujukan, dan peta yang berpindah ke objek yang ditunjuk.
// Jawaban server (/api/asisten) diganti jawaban buatan di sini, jadi test ini
// menguji tampilan dan sambungannya ke peta, tidak memanggil model AI dan tidak
// memakai kuotanya. Alat dan endpoint-nya diuji di server/test.

const sse = (events) => events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join('');

// reply(body, nomor) → daftar kejadian, atau { status, json } untuk jawaban galat,
// atau { tunda } (ms) sebelum menjawab. Mengembalikan daftar isi permintaan.
async function stubAssistant(page, { aktif = true, penyedia = 'Google Gemini', reply = () => [] } = {}) {
  const asked = [];
  await page.route('**/api/asisten', async (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      return route.fulfill({ json: aktif ? { aktif: true, penyedia, model: 'model-uji', maks_karakter: 500 } : { aktif: false } });
    }
    asked.push(request.postDataJSON());
    const answer = await reply(asked.at(-1), asked.length);
    if (answer.tunda) await new Promise((resolve) => setTimeout(resolve, answer.tunda));
    // Permintaan yang sudah dibatalkan browser tidak bisa dijawab lagi.
    if (answer.json) return route.fulfill({ status: answer.status, json: answer.json }).catch(() => {});
    return route.fulfill({ status: 200, contentType: 'text/event-stream; charset=utf-8', body: sse(answer.events ?? answer) }).catch(() => {});
  });
  return asked;
}

const pageErrors = (page) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
};

const ask = async (page, text) => {
  const composer = page.locator('.chat-composer textarea');
  await composer.fill(text);
  await composer.press('Enter');
};
const lastReply = (page) => page.locator('.chat-msg--bot').last();
const decimal = (value) => String(Math.round(value * 10) / 10).replace('.', ',');

// Rujukan gempa seperti yang dikirim alat gempa_terbaru, dari gempa sungguhan di API.
const quakeRef = (feature) => ({
  jenis: 'gempa',
  id: feature.properties.id,
  judul: `M ${Number(feature.properties.magnitude).toFixed(1).replace('.', ',')} · ${feature.properties.wilayah}`,
  rincian: 'rincian uji',
  lat: feature.geometry.coordinates[1],
  lon: feature.geometry.coordinates[0],
});

test.describe('Tanya SIGAP (asisten)', () => {
  test('tanpa asisten di server, kolom tanya tidak tampil', async ({ page }) => {
    const errors = pageErrors(page);
    await stubAssistant(page, { aktif: false });
    await openMap(page);
    await expect(page.locator('#panel-ikhtisar .cta')).toBeVisible();
    await expect(page.locator('#ask-entry')).toBeHidden();
    await expect(page.locator('[data-tool="ask"]')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('tombol di bilah alat peta membuka dan menutup percakapan @hp', async ({ page }) => {
    const errors = pageErrors(page);
    await stubAssistant(page);
    await openMap(page);
    const button = page.locator('[data-tool="ask"]');
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    // Tombolnya tidak tertutup kontrol lain, juga saat percakapan terbuka.
    const reachable = async () => {
      const box = await button.boundingBox();
      return page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-tool]')?.dataset.tool ?? null, [box.x + box.width / 2, box.y + box.height / 2]);
    };
    expect(await reachable()).toBe('ask');

    await button.click();
    await expect(page.locator('#chat-view')).toBeVisible();
    await expect(page.locator('.chat-intro')).toBeVisible();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(await reachable()).toBe('ask');

    await button.click();
    await expect(page.locator('#chat-view')).toBeHidden();
    await expect(page.locator('#main-view')).toBeVisible();
    await expect(button).toHaveAttribute('aria-pressed', 'false');

    // Tombol kembali di panel juga melepas tanda aktifnya.
    await button.click();
    await page.locator('#chat-view [data-action="close"]').click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
  });

  test('pertanyaan dijawab dengan rujukan data, dan peta menuju gempa yang ditunjuk @lintas-browser', async ({ page, request }) => {
    const errors = pageErrors(page);
    const quakes = (await (await request.get('/api/earthquakes')).json()).features;
    test.skip(quakes.length < 2, 'Butuh dua gempa BMKG dalam 7 hari terakhir');
    const [first, second] = quakes;
    const per = '2026-12-12T07:32:00.000Z';
    const asked = await stubAssistant(page, {
      reply: (body, n) =>
        n === 1
          ? [
              ['status', { teks: 'Membaca data gempa BMKG…' }],
              ['rujukan', { alat: 'gempa_terbaru', sumber: 'BMKG', per, daftar: [quakeRef(first), quakeRef(second)] }],
              ['aksi', { jenis: 'gempa', id: first.properties.id, lat: first.geometry.coordinates[1], lon: first.geometry.coordinates[0], label: 'Gempa uji' }],
              ['teks', { isi: 'Gempa terakhir tercatat **menurut BMKG**.\n\n- butir satu\n- butir dua\n<img src=x onerror="window.__disusupi = true">\nSumber resmi: https://www.bmkg.go.id/ dan https://bukan-resmi.example/halaman.' }],
              ['selesai', { model: 'model-uji', putaran: 2, ms: 12 }],
            ]
          : [['teks', { isi: 'Jawaban kedua.' }]],
    });
    await openMap(page);

    const entry = page.locator('#ask-entry');
    await expect(entry).toBeVisible();
    await entry.locator('input').fill('Gempa terakhir di mana?');
    await entry.locator('input').press('Enter');

    // Panel berganti ke percakapan; pertanyaan dan jawabannya tampil.
    await expect(page.locator('#chat-view')).toBeVisible();
    await expect(page.locator('#main-view')).toBeHidden();
    await expect(page.locator('.chat-msg--user')).toHaveText('Gempa terakhir di mana?');
    const reply = lastReply(page);
    await expect(reply.locator('.chat-answer')).toContainText('Gempa terakhir tercatat menurut BMKG.');
    await expect(page.locator('.chat-send')).toHaveText('Kirim');
    expect(asked[0]).toEqual({ pesan: [{ peran: 'pengguna', isi: 'Gempa terakhir di mana?' }] });

    // Teks model ditampilkan sebagai teks: tebal dan daftar dikenali, HTML tidak dijalankan,
    // dan hanya alamat lembaga resmi yang menjadi tautan.
    await expect(reply.locator('.chat-answer strong')).toHaveText('menurut BMKG');
    await expect(reply.locator('.chat-answer li')).toHaveText(['butir satu', 'butir dua']);
    await expect(reply.locator('.chat-answer img')).toHaveCount(0);
    expect(await page.evaluate(() => window.__disusupi)).toBeUndefined();
    await expect(reply.locator('.chat-answer a')).toHaveCount(1);
    await expect(reply.locator('.chat-answer a')).toHaveAttribute('href', 'https://www.bmkg.go.id/');

    // Baris rujukan digambar dari data server, dengan sumber dan waktunya.
    await expect(reply.locator('.chat-ref strong')).toHaveText([quakeRef(first).judul, quakeRef(second).judul]);
    await expect(reply.locator('.chat-sources')).toHaveText('Sumber: BMKG (data per 12 Des, 14.32 WIB)');

    // Perintah peta dari model: popup gempa pertama terbuka.
    const popup = page.locator('.leaflet-popup-content').last();
    await expect(popup.locator('h3')).toHaveText(`Gempa M ${decimal(first.properties.magnitude)}`);
    // Klik rujukan kedua: peta pindah ke gempa itu.
    await reply.locator('.chat-ref').nth(1).click();
    await expect(page.locator('.leaflet-popup-content').last().locator('h3')).toHaveText(`Gempa M ${decimal(second.properties.magnitude)}`);
    await expect(page.locator('.leaflet-popup-content').last()).toContainText(second.properties.wilayah);

    // Pertanyaan berikutnya membawa percakapan sebelumnya.
    await ask(page, 'Lalu yang kedua?');
    await expect(lastReply(page).locator('.chat-answer')).toHaveText('Jawaban kedua.');
    expect(asked[1].pesan.map((m) => m.peran)).toEqual(['pengguna', 'asisten', 'pengguna']);
    expect(asked[1].pesan[2].isi).toBe('Lalu yang kedua?');

    // "Mulai baru" mengosongkan percakapan; tombol kembali membuka Ikhtisar lagi.
    await page.locator('[data-action="reset"]').click();
    await expect(page.locator('.chat-intro')).toBeVisible();
    await expect(page.locator('.chat-msg')).toHaveCount(0);
    await page.locator('#chat-view [data-action="close"]').click();
    await expect(page.locator('#main-view')).toBeVisible();
    await expect(page.locator('#chat-view')).toBeHidden();

    saveResult('asisten-tampilan', { gempa: [quakeRef(first).judul, quakeRef(second).judul], galat: errors });
    expect(errors).toEqual([]);
  });

  test('galat server, galat model, dan pembatalan ditampilkan dengan jelas', async ({ page }) => {
    const errors = pageErrors(page);
    const asked = await stubAssistant(page, {
      penyedia: 'SEA-LION (AI Singapore)',
      reply: (body, n) => {
        if (n === 1) return { status: 429, json: { error: 'Kuota pertanyaan asisten hari ini sudah habis. Coba lagi besok, atau pakai pencarian dan cek risiko di peta.' } };
        if (n === 2) return [['status', { teks: 'Membaca data gempa BMKG…' }], ['galat', { pesan: 'Layanan AI sedang tidak menjawab. Coba lagi sebentar lagi.' }]];
        if (n === 3) return { tunda: 4_000, events: [['teks', { isi: 'terlambat' }]] };
        // Data yang sinkronisasinya terhenti: sumber diberi keterangan walau tanpa baris rujukan.
        return [['rujukan', { alat: 'gempa_terbaru', sumber: 'BMKG', per: '2026-11-11T16:47:28.000Z', usang: true, daftar: [] }], ['teks', { isi: 'Sudah normal lagi.' }]];
      },
    });
    await openMap(page);
    // Kolom kosong: percakapan dibuka dengan contoh pertanyaan dan catatan privasi,
    // yang menyebut penyedia model menurut server.
    await page.locator('#ask-entry .ask-send').click();
    await expect(page.locator('.chat-intro .notice')).toContainText('dikirim ke layanan AI SEA-LION (AI Singapore) untuk disusun jawabannya');
    await expect(page.locator('.chat-examples button')).toHaveCount(4);

    await page.locator('.chat-examples button').first().click();
    await expect(lastReply(page).locator('.chat-error')).toHaveText(/Kuota pertanyaan asisten hari ini sudah habis/);

    await ask(page, 'coba lagi');
    await expect(lastReply(page).locator('.chat-error')).toHaveText('Layanan AI sedang tidak menjawab. Coba lagi sebentar lagi.');

    // Selama menunggu, tombol kirim menjadi "Batal".
    await ask(page, 'pertanyaan yang lama dijawab');
    await expect(lastReply(page).locator('.chat-status')).toBeVisible();
    await expect(page.locator('.chat-send')).toHaveText('Batal');
    await page.locator('.chat-send').click();
    await expect(lastReply(page).locator('.chat-error')).toHaveText('Pertanyaan dibatalkan.');
    await expect(page.locator('.chat-send')).toHaveText('Kirim');

    // Jawaban yang gagal tidak ikut dikirim sebagai riwayat.
    await ask(page, 'sekarang?');
    await expect(lastReply(page).locator('.chat-answer')).toHaveText('Sudah normal lagi.');
    await expect(lastReply(page).locator('.chat-sources')).toHaveText('Sumber: BMKG (data per 11 Nov, 23.47 WIB, mungkin tidak mutakhir)');
    await expect(lastReply(page).locator('.chat-ref')).toHaveCount(0);
    expect(asked[3].pesan.every((m) => m.peran === 'pengguna')).toBe(true);
    expect(asked[3].pesan.at(-1).isi).toBe('sekarang?');
    expect(errors).toEqual([]);
  });

  test('kartu cek risiko yang dibuka dari rujukan kembali ke percakapan saat ditutup', async ({ page }) => {
    const errors = pageErrors(page);
    // Titik di luar kawasan Indonesia: kartu hanya menampilkan pesan, tanpa memanggil layanan luar.
    const titik = { jenis: 'titik', id: '20.0000,100.0000', judul: 'Titik uji', rincian: 'di luar kawasan', lat: 20, lon: 100 };
    await stubAssistant(page, {
      reply: () => [['rujukan', { alat: 'cek_risiko', sumber: 'InaRISK BNPB', per: null, daftar: [titik] }], ['teks', { isi: 'Profil risiko titik uji.' }]],
    });
    await openMap(page);
    await page.locator('#ask-entry input').fill('risiko di titik uji?');
    await page.locator('#ask-entry .ask-send').click();
    await expect(lastReply(page).locator('.chat-sources')).toHaveText('Sumber: InaRISK BNPB');
    await lastReply(page).locator('.chat-ref').click();

    await expect(page.locator('#detail-view')).toBeVisible();
    await expect(page.locator('#detail-view')).toContainText('di luar wilayah Indonesia');
    await expect(page.locator('#chat-view')).toBeHidden();
    await page.locator('#detail-view [data-action="close"]').click();
    await expect(page.locator('#chat-view')).toBeVisible();
    await expect(page.locator('#main-view')).toBeHidden();
    await expect(page.locator('.chat-msg--user')).toHaveText('risiko di titik uji?');
    expect(errors).toEqual([]);
  });

  test('di layar HP: percakapan di lembar bawah, tanpa gulir menyamping @hp', async ({ page, request }) => {
    const errors = pageErrors(page);
    const [quake] = (await (await request.get('/api/earthquakes')).json()).features;
    test.skip(!quake, 'Butuh satu gempa BMKG dalam 7 hari terakhir');
    await stubAssistant(page, {
      reply: () => [
        ['rujukan', { alat: 'gempa_terbaru', sumber: 'BMKG', per: null, daftar: [quakeRef(quake)] }],
        ['teks', { isi: 'Jawaban yang cukup panjang untuk memastikan teks membungkus di layar sempit dan tidak membuat halaman bergulir menyamping.' }],
      ],
    });
    await openMap(page);
    await page.locator('#sheet-handle').click();
    await page.locator('#ask-entry input').fill('Gempa terakhir di mana?');
    await page.locator('#ask-entry .ask-send').click();
    await expect(lastReply(page).locator('.chat-answer')).toBeVisible();
    await expect(page.locator('#sidebar')).toHaveClass(/is-expanded/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    // Kolom tulis dan tombol kirim berada di dalam layar.
    const composer = await page.locator('.chat-composer').boundingBox();
    const view = page.viewportSize();
    expect(composer.x).toBeGreaterThanOrEqual(0);
    expect(composer.x + composer.width).toBeLessThanOrEqual(view.width);
    expect(composer.y + composer.height).toBeLessThanOrEqual(view.height);

    // Klik rujukan: lembar bawah mengecil supaya peta dan popupnya terlihat.
    await lastReply(page).locator('.chat-ref').click();
    await expect(page.locator('#sidebar')).not.toHaveClass(/is-expanded/);
    await expect(page.locator('.leaflet-popup-content').last().locator('h3')).toHaveText(`Gempa M ${decimal(quake.properties.magnitude)}`);
    expect(errors).toEqual([]);
  });
});
