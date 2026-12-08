import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import express from 'express';
import { createStatistikRouter, dayList, series } from '../src/routes/statistik.js';

describe('statistik harian', () => {
  test('hari dihitung dalam WIB, berakhir hari ini', () => {
    // 8 Des 2026 18.00 UTC = 9 Des 01.00 WIB.
    const days = dayList(3, new Date('2026-12-08T18:00:00Z'));
    assert.deepEqual(days, ['2026-12-07', '2026-12-08', '2026-12-09']);
  });

  test('hari tanpa baris bernilai 0 dan kunci lain diabaikan', () => {
    const days = ['2026-12-07', '2026-12-08'];
    const out = series(
      [
        { hari: '2026-12-08', kunci: 'm5', n: '2' },
        { hari: '2026-12-08', kunci: 'm3', n: 5 },
        { hari: '2026-12-01', kunci: 'm5', n: 9 },
        { hari: '2026-12-07', kunci: 'lain', n: 1 },
      ],
      days,
      ['m3', 'm5'],
    );
    assert.deepEqual(out, { m3: [0, 5], m5: [0, 2] });
  });

  test('periode selain 7, 30, atau 90 hari ditolak', async () => {
    const app = express().use('/api', createStatistikRouter());
    const server = app.listen(0);
    try {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/api/statistik?hari=5`);
      assert.equal(res.status, 400);
    } finally {
      server.close();
    }
  });
});
