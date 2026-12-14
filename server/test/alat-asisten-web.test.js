import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTools } from '../src/asisten/alat.js';
import { answer } from '../src/asisten/jawab.js';
import { promptVersion } from '../src/asisten/prompt.js';
import { webAssistantTools } from '../src/lib/alat-asisten-web.js';

const name = 'zona_bahaya_wilayah';
const zone = (tinggi, sedang, pct, combined) => ({
  bahaya: 'tanah longsor',
  tinggi_km2: tinggi,
  sedang_km2: sedang,
  persen_wilayah_kelas_tinggi: pct,
  persen_wilayah_kelas_sedang_atau_tinggi: combined,
});
const fake = (zones) => ({
  ...createTools(),
  run: async () => ({ data: { zona_rawan: zones }, refs: [{ jenis: 'wilayah', rincian: 'zona' }] }),
});

test('Tanya SIGAP membedakan luas positif kecil, nol, batas pembulatan, dan data kosong', async () => {
  for (const [row, high, combined] of [
    [zone(0.6, 0, 0, 0), '< 0,1%', '< 0,1%'],
    [zone(0, 0.3, 0, 0), '0%', '< 0,1%'],
    [zone(0, 0, 0, 0), '0%', '0%'],
    [zone(0.5, 10, 0.1, 1.1), '0,1%', '1,1%'],
    [zone(100, 0, 100.1, 100.1), '100%', '100%'],
    [zone(null, 50, 0, 30), 'belum tersedia', 'belum tersedia'],
    [zone(1, null, 2, null), '2%', 'belum tersedia'],
  ]) {
    const original = fake([row]);
    const { data } = await webAssistantTools(original).run(name);
    assert.equal(data.zona_rawan[0].persen_wilayah_kelas_tinggi, high);
    assert.equal(data.zona_rawan[0].persen_wilayah_kelas_sedang_atau_tinggi, combined);
    assert.match(data.petunjuk, /banjir belum tersedia/);
    assert.equal((await original.run(name)).data.zona_rawan[0], row);
  }
  const empty = fake([]);
  assert.deepEqual(await webAssistantTools(empty).run(name), await empty.run(name));
});

test('angka kecil sampai ke model dan rujukan tanpa mengubah alat penelitian', async () => {
  const original = fake([{ ...zone(0, 3, 0, 0.3), bahaya: 'banjir' }, zone(0.6, 20, 0, 1.8)]);
  const version = promptVersion(original.declarations);
  const tools = webAssistantTools(original);
  assert.notEqual(promptVersion(tools.declarations), version);
  assert.equal(promptVersion(createTools().declarations), version);
  assert.deepEqual(await tools.run('gempa_terbaru'), await original.run('gempa_terbaru'));
  const references = [];
  let sent;
  const model = { start: () => ({
    async send(results) {
      if (!results) return { stop: 'alat', calls: [{ name, args: { kode_wilayah: '99.01' } }] };
      sent = results[0].response;
      return { stop: 'selesai', text: 'selesai' };
    },
  }) };
  await answer({
    tools, model, history: [{ role: 'user', text: 'Luas zona di kabupaten contoh?' }],
    emit: (event, payload) => { if (event === 'rujukan') references.push(...payload.daftar); },
  });
  assert.equal(sent.zona_rawan[1].persen_wilayah_kelas_tinggi, '< 0,1%');
  assert.equal(sent.zona_rawan[1].persen_wilayah_kelas_sedang_atau_tinggi, '1,8%');
  assert.match(references[0].rincian, /banjir 0,0 km² \(0%\).*tanah longsor 0,6 km² \(< 0,1%\)/);
  assert.equal((await original.run(name)).data.zona_rawan[1].persen_wilayah_kelas_tinggi, 0);
});
