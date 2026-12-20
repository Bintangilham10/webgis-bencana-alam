import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, test } from 'node:test';
import { fetchBuffer, HttpError } from '../src/lib/http.js';
import { ambilDenganCadangan, buatPengambilUbin, sebabGalat, SUMBER_UBIN } from '../src/risk/medan-ubin.js';

// Pengambil ubin elevasi: percobaan cadangan untuk ubin yang tersangkut. Tanpa jaringan
// luar dan tanpa basis data; "sumber" di sini fungsi yang lamanya diatur per percobaan.

// Jadwal yang dipercepat: cadangan setelah 40 ms, ulang setelah 5 ms.
const CEPAT = { jedaCadanganMs: 40, jedaUlangMs: 5, batasTotalMs: 1_000, maksPercobaan: 4 };
const jaringan = (code) => Object.assign(new Error('Gagal mengambil ubin', { cause: Object.assign(new TypeError('fetch failed'), { cause: { code } }) }));

// Sumber tiruan: aturan[i] menentukan percobaan ke-(i + 1): { ms, hasil } selesai
// setelah ms, { ms, galat } gagal setelah ms, { gantung: true } tidak pernah dijawab.
function sumber(aturan) {
  const percobaan = [];
  const sekali = (signal, nomor) => {
    const catatan = { nomor, mulai: performance.now(), dibatalkan: false };
    percobaan.push(catatan);
    const { ms = 0, hasil, galat, gantung } = aturan[nomor - 1] ?? { galat: new Error('percobaan tak terduga') };
    return new Promise((resolve, reject) => {
      const timer = gantung ? null : setTimeout(() => (galat ? reject(galat) : resolve(hasil)), ms);
      signal.addEventListener('abort', () => {
        clearTimeout(timer);
        catatan.dibatalkan = true;
        reject(new Error('dibatalkan'));
      });
    });
  };
  return { sekali, percobaan };
}

describe('ubin elevasi: percobaan cadangan', () => {
  test('ubin yang langsung dijawab hanya diminta sekali', async () => {
    const { sekali, percobaan } = sumber([{ ms: 5, hasil: 'ubin' }]);
    const tercatat = [];
    assert.equal(await ambilDenganCadangan(sekali, { ...CEPAT, catat: (p) => tercatat.push(p) }), 'ubin');
    // Tidak ada cadangan yang menyusul setelah hasilnya diputuskan.
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.equal(percobaan.length, 1);
    assert.deepEqual(tercatat.map((p) => [p.nomor, p.ok]), [[1, true]]);
    assert.equal(typeof tercatat[0].ms, 'number');
  });

  test('ubin yang tersangkut tidak ditunggu: cadangan menyusul dan yang lebih dulu berhasil dipakai', async () => {
    const { sekali, percobaan } = sumber([{ gantung: true }, { ms: 10, hasil: 'dari cadangan' }]);
    const tercatat = [];
    const awal = performance.now();
    assert.equal(await ambilDenganCadangan(sekali, { ...CEPAT, catat: (p) => tercatat.push(p) }), 'dari cadangan');
    const lama = performance.now() - awal;
    assert.ok(lama >= 40 && lama < 400, `selesai dalam ${Math.round(lama)} ms`);
    assert.equal(percobaan.length, 2);
    assert.ok(percobaan[1].mulai - percobaan[0].mulai >= 35, 'cadangan baru dimulai setelah jedanya');
    assert.equal(percobaan[0].dibatalkan, true, 'percobaan yang kalah dibatalkan');
    // Yang dicatat hanya percobaan yang selesai sebelum hasil diputuskan.
    assert.deepEqual(tercatat.map((p) => [p.nomor, p.ok]), [[2, true]]);
  });

  test('percobaan pertama yang lambat tetap dipakai bila selesai lebih dulu daripada cadangannya', async () => {
    const { sekali, percobaan } = sumber([{ ms: 70, hasil: 'dari yang pertama' }, { gantung: true }]);
    assert.equal(await ambilDenganCadangan(sekali, CEPAT), 'dari yang pertama');
    assert.equal(percobaan.length, 2);
    assert.equal(percobaan[1].dibatalkan, true);
  });

  test('sambungan yang diputus langsung dicoba lagi, tanpa menunggu jeda cadangan', async () => {
    const { sekali, percobaan } = sumber([{ ms: 2, galat: jaringan('ECONNRESET') }, { ms: 2, hasil: 'ubin' }]);
    const tercatat = [];
    const awal = performance.now();
    assert.equal(await ambilDenganCadangan(sekali, { ...CEPAT, jedaCadanganMs: 500, catat: (p) => tercatat.push(p) }), 'ubin');
    assert.ok(performance.now() - awal < 300);
    assert.equal(percobaan.length, 2);
    assert.deepEqual(tercatat.map((p) => [p.nomor, p.ok, p.sebab]), [[1, false, 'ECONNRESET'], [2, true, undefined]]);
  });

  test('galat yang tidak layak diulang (HTTP 404) langsung menggagalkan, tanpa percobaan lain', async () => {
    const tidakAda = new HttpError('https://contoh.invalid/ubin.png', 404);
    const { sekali, percobaan } = sumber([{ ms: 2, galat: tidakAda }, { ms: 2, hasil: 'tidak boleh sampai sini' }]);
    await assert.rejects(ambilDenganCadangan(sekali, CEPAT), (err) => err === tidakAda);
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.equal(percobaan.length, 1);
  });

  test('sumber yang terus gagal: berhenti setelah jumlah percobaan maksimum, dengan galat terakhir', async () => {
    const galat = [1, 2, 3].map((n) => jaringan(`E${n}`));
    const { sekali, percobaan } = sumber(galat.map((err) => ({ ms: 2, galat: err })));
    const tercatat = [];
    const awal = performance.now();
    await assert.rejects(ambilDenganCadangan(sekali, { ...CEPAT, maksPercobaan: 3, catat: (p) => tercatat.push(p) }), (err) => err === galat[2]);
    // Begitu percobaan terakhir gagal, tidak menunggu batas total (1 detik di sini).
    assert.ok(performance.now() - awal < 500);
    assert.equal(percobaan.length, 3);
    assert.deepEqual(tercatat.map((p) => p.sebab), ['E1', 'E2', 'E3']);
  });

  test('sumber yang tidak pernah menjawab: gagal pada batas total, dan semua percobaan dibatalkan', async () => {
    const { sekali, percobaan } = sumber([{ gantung: true }, { gantung: true }, { gantung: true }, { gantung: true }]);
    const awal = performance.now();
    await assert.rejects(ambilDenganCadangan(sekali, { ...CEPAT, batasTotalMs: 150, maksPercobaan: 3 }), /tidak dijawab dalam 150 ms/);
    const lama = performance.now() - awal;
    assert.ok(lama >= 140 && lama < 600, `gagal setelah ${Math.round(lama)} ms`);
    // Percobaan 1, lalu cadangan pada 40 dan 80 ms; tidak lebih dari batasnya.
    assert.equal(percobaan.length, 3);
    assert.ok(percobaan.every((p) => p.dibatalkan));
  });

  test('gagal saat percobaan lain masih berjalan: menunggu yang berjalan, bukan memulai yang baru', async () => {
    // Cadangan dimulai pada 100 ms dan selesai pada 160 ms. Percobaan 1 gagal pada
    // 130 ms: percobaan pengganti (5 ms kemudian) tidak boleh dimulai, karena cadangannya
    // masih berjalan. Cadangan berikutnya baru jatuh tempo pada 200 ms.
    const { sekali, percobaan } = sumber([{ ms: 130, galat: jaringan('ECONNRESET') }, { ms: 60, hasil: 'dari cadangan' }]);
    assert.equal(await ambilDenganCadangan(sekali, { ...CEPAT, jedaCadanganMs: 100 }), 'dari cadangan');
    assert.equal(percobaan.length, 2);
  });

  test('sebab kegagalan ditulis singkat', () => {
    assert.equal(sebabGalat(new HttpError('https://contoh.invalid/a.png', 503)), 'HTTP 503');
    assert.equal(sebabGalat(jaringan('UND_ERR_SOCKET')), 'UND_ERR_SOCKET');
    assert.equal(sebabGalat(new Error('Gagal mengambil', { cause: new DOMException('The operation timed out', 'TimeoutError') })), 'TimeoutError');
    assert.equal(sebabGalat(new Error('tanpa keterangan')), 'Error');
  });

  test('pengambil ubin meminta alamat ubinnya dengan satu percobaan per permintaan, dan mencatat ubinnya', async () => {
    const diminta = [];
    const tercatat = [];
    const ambilUbin = buatPengambilUbin({
      ...CEPAT,
      batasPercobaanMs: 1_234,
      ambil: async (url, opsi) => {
        diminta.push({ url, ...opsi });
        if (diminta.length === 1) throw jaringan('ECONNRESET');
        return Buffer.from('png');
      },
      catat: (p) => tercatat.push(p),
    });
    assert.deepEqual(await ambilUbin(10, 826, 520), Buffer.from('png'));
    assert.equal(diminta.length, 2);
    for (const permintaan of diminta) {
      assert.equal(permintaan.url, `${SUMBER_UBIN}/10/826/520.png`);
      // Pengulangan diatur di sini, bukan oleh pembantu HTTP.
      assert.deepEqual([permintaan.timeoutMs, permintaan.retries], [1_234, 0]);
      assert.ok(permintaan.signal instanceof AbortSignal);
    }
    assert.deepEqual(tercatat.map((p) => [p.ubin, p.nomor, p.ok, p.sebab]), [['10/826/520', 1, false, 'ECONNRESET'], ['10/826/520', 2, true, undefined]]);
  });
});

describe('pembantu HTTP: pembatalan dari pemanggil', () => {
  test('permintaan yang dibatalkan berhenti saat itu juga dan tidak dicoba lagi', async () => {
    let diterima = 0;
    const server = http.createServer(() => {
      // Tidak pernah dijawab: seperti sambungan yang tersangkut.
      diterima++;
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const kendali = new AbortController();
      const awal = performance.now();
      const janji = fetchBuffer(`http://127.0.0.1:${server.address().port}/ubin.png`, { timeoutMs: 5_000, retries: 3, signal: kendali.signal });
      setTimeout(() => kendali.abort(), 60);
      await assert.rejects(janji, /Gagal mengambil/);
      const lama = performance.now() - awal;
      assert.ok(lama < 1_000, `berhenti setelah ${Math.round(lama)} ms, jauh sebelum batas 5 detik`);
      // Jeda ulang pertama 1 detik: tunggu lebih lama dari itu untuk memastikan tidak ada percobaan kedua.
      await new Promise((resolve) => setTimeout(resolve, 1_300));
      assert.equal(diterima, 1);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  test('tanpa pembatalan, batas waktunya tetap berlaku', async () => {
    const server = http.createServer(() => {});
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const awal = performance.now();
      await assert.rejects(fetchBuffer(`http://127.0.0.1:${server.address().port}/ubin.png`, { timeoutMs: 120, retries: 0 }), /Gagal mengambil/);
      const lama = performance.now() - awal;
      assert.ok(lama >= 100 && lama < 1_500, `gagal setelah ${Math.round(lama)} ms`);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});
