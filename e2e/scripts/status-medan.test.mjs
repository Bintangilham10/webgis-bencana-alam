import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cekRilisIrisan, cekRilisMedan, statusElevasi } from './status-medan.mjs';

test('elevasi hanya teruji jika ada percobaan pengambilan ubin', () => {
  const hit = (asal, ubin) => ({ http: 200, status: 'ada', server: { asal, ubin } });
  const cache = [hit('memori'), hit('simpanan'), hit('hitung', '0 ubin 0 percobaan'), { http: 200, status: 'ada' }];
  assert.equal(statusElevasi(cache), null);
  const real = hit('hitung', '3 ubin 4 percobaan 1 dibatalkan');
  assert.equal(statusElevasi([...cache, real]), true);
  assert.equal(statusElevasi([real, { http: 503, alasan: 'elevasi_tidak_tersedia' }]), false);
});

test('cek rilis memerlukan luas tumpang tindih Padang dan menerima luas nol', () => {
  const nol = { luas_km2: 0 };
  const data = { kode: '13.71', status: 'ada', banjir_tinggi: nol, longsor_tinggi: nol, irisan: nol, gabungan: nol };
  assert.equal(cekRilisIrisan(200, data), '');
  assert.equal(cekRilisIrisan(503, data), 'HTTP 503');
  for (const salah of [null, {}, { ...data, kode: '32.77' }, { ...data, status: 'belum_dimuat' }]) {
    assert.ok(cekRilisIrisan(200, salah));
  }
  for (const irisan of [null, {}, { luas_km2: '0' }, { luas_km2: -1 }]) {
    assert.ok(cekRilisIrisan(200, { ...data, irisan }));
  }
});

test('cek rilis menolak galat HTTP, data parsial dan API tanpa sumber jawaban medan', () => {
  const body = { kode: '13.71', bahaya: 'longsor', status: 'ada', kelas: [{}], seluruh: { sel: 10 } };
  const timing = 'medan;desc="simpanan";dur=4';
  for (const status of [404, 500, 503]) assert.match(cekRilisMedan(status, body, timing), new RegExp(String(status)));
  for (const bad of [null, {}, { ...body, kode: '32.04' }, { ...body, kelas: [] }]) assert.ok(cekRilisMedan(200, bad, timing));
  assert.ok(cekRilisMedan(200, body, null));
  for (const header of [timing, 'medan;desc="memori"', 'medan;desc="hitung";dur=22, ubin;dur=12']) {
    assert.equal(cekRilisMedan(200, body, header), '');
  }
});
