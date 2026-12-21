"""Uji pembaca hujan 24 jam dari laporan sinoptik (sigap_riset/synop.py) dengan laporan
asli dari arsip dan laporan buatan, dan terhadap pembaca perekam (dijalankan dengan Node
bila ada).

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

RESEARCH = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RESEARCH))

from sigap_riset import synop  # noqa: E402

# Laporan asli 20 Nov 2026 pukul 00 UTC (arsip perekam).
MEULABOH = '96145 11557 71801 10252 20244 30131 40133 53013 60044 70262 82671 333 20242 50240 55027 56400 58007 82720 86460'
TARAKAN = '97014 01460 61701 10272 20248 30041 40154 51017 60314 70362 82241 333 20237 50040 55009 55508 50022 56000 57803 58008 60167 82819 84360 80859'
# Laporan 6 jam (tR = 1) dari uji perekam: bukan hujan 24 jam.
BENGKULU_6_JAM = '96253 01444 80403 10231 20221 30082 40101 51022 60721 79196 82972 333 10328 56000 57900 57800 58004 60727 81915 81820 83460'
BUATAN = {
    'tidak ada hujan (iR = 3)': ('96009 32560 40903 10272 20239 30102 40123 333 20240', 0.0),
    'hujan tidak diukur (iR = 4)': ('96009 42560 40903 10272 20239', None),
    'hujan tak terukur (RRR = 990)': ('96009 11560 40903 10272 69904', 0.0),
    'persepuluh mm (RRR = 995)': ('96009 11560 40903 10272 69954', 0.5),
    'kelompok 7R24 di seksi 3': ('96009 21560 40903 10272 20239 333 70455', 45.5),
    'kelompok 7R24 tak terukur': ('96009 21560 40903 10272 333 79999', 0.0),
    'angin kencang menambah satu kelompok': ('96009 11560 40099 00105 10272 60124', 12.0),
    'kelompok sesudah penanda radiasi dilewati': ('96009 11560 40903 10272 333 55407 70455', None),
    'kelompok hujan dengan garis miring': ('96009 11560 40903 10272 6///4', None),
    'seksi laut tidak dibaca': ('96009 11560 40903 10272 22200 60124 333 20240', None),
}


class KelompokTest(unittest.TestCase):
    def test_kelompok_hujan(self):
        self.assertEqual(synop.kelompok_hujan('60044'), (4.0, 24))
        self.assertEqual(synop.kelompok_hujan('60721'), (72.0, 6))
        self.assertEqual(synop.kelompok_hujan('69904'), (0.0, 24))
        self.assertEqual(synop.kelompok_hujan('69914'), (0.1, 24))
        self.assertEqual(synop.kelompok_hujan('69894'), (989.0, 24))
        self.assertIsNone(synop.kelompok_hujan('6///4'))
        self.assertIsNone(synop.kelompok_hujan('60040'))       # tR = 0 tidak dikenal

    def test_hujan_24_jam_dari_laporan_asli(self):
        self.assertEqual(synop.hujan_24_jam(MEULABOH), 4.0)
        # Kelompok 60167 di seksi 3 (hujan 3 jam) dan kelompok radiasi tidak ikut terbaca.
        self.assertEqual(synop.hujan_24_jam(TARAKAN), 31.0)
        self.assertIsNone(synop.hujan_24_jam(BENGKULU_6_JAM))

    def test_hujan_24_jam_dari_laporan_buatan(self):
        for nama, (raw, expected) in BUATAN.items():
            self.assertEqual(synop.hujan_24_jam(raw), expected, nama)
        for rusak in ('', '9600 11560', '96009', '96009 1156'):
            self.assertIsNone(synop.hujan_24_jam(rusak), rusak)

    def test_hari_hujan_sehari_sebelum_tanggal_amat(self):
        self.assertEqual(synop.hari_hujan(date(2026, 12, 1)), date(2026, 11, 30))


class ArsipTest(unittest.TestCase):
    STASIUN = {
        '96145': {'wmo': '96145', 'nama': 'Cut Nyak Dhien', 'lat': 4.05, 'lon': 96.25, 'kode': '11.07'},
        '97014': {'wmo': '97014', 'nama': 'Juwata', 'lat': 3.33, 'lon': 117.57, 'kode': '65.71'},
    }

    def tulis(self, folder: Path, day: str, rows: list[dict]) -> None:
        target = folder / day[:4] / day[5:7]
        target.mkdir(parents=True, exist_ok=True)
        with (target / f'{day[8:]}.jsonl').open('a', encoding='utf-8') as out:
            for row in rows:
                out.write(json.dumps(row) + '\n')

    def test_satu_baris_per_stasiun_per_hari_hujan(self):
        def laporan(wmo: str, when: str, raw: str) -> dict:
            return {'wmo': wmo, 'observed_at': when, 'bulletin': 'SMID01 WIIX', 'raw': raw, 'first_seen_at': when}

        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            self.tulis(folder, '2026-11-20', [
                laporan('97014', '2026-11-20T00:00:00.000Z', TARAKAN),
                laporan('96145', '2026-11-20T00:00:00.000Z', MEULABOH.replace('60044', '60994')),      # laporan pertama: salah sandi
                laporan('96145', '2026-11-20T06:00:00.000Z', MEULABOH.replace('60044', '60121')),      # jam 06: hujan 6 jam, tidak dipakai
                laporan('99999', '2026-11-20T00:00:00.000Z', MEULABOH.replace('96145', '99999')),      # stasiun di luar registri
                laporan('96145', '2026-11-20T00:00:00.000Z', MEULABOH),                                # koreksi: baris terakhir dipakai
            ])
            self.tulis(folder, '2026-11-21', [laporan('96145', '2026-11-21T00:00:00.000Z', BUATAN['hujan tidak diukur (iR = 4)'][0].replace('96009', '96145'))])
            (folder / 'status.json').write_text('{}', encoding='utf-8')
            table = synop.muat_hujan_harian(folder, self.STASIUN)
        self.assertEqual(list(table.columns), synop.KOLOM)
        self.assertEqual(table[['wmo', 'kode', 'mm']].values.tolist(), [['96145', '11.07', 4.0], ['97014', '65.71', 31.0]])
        self.assertEqual(set(table['tanggal_amat']), {date(2026, 11, 20)})
        self.assertEqual(set(table['hari']), {date(2026, 11, 19)})

    def test_unduhan_ulang_berkas_lama_tidak_membatalkan_koreksi(self):
        def laporan(menit: int, mm: int):
            return {'wmo': '96145', 'observed_at': '2026-11-20T00:00:00.000Z',
                    'file_modified_at': f'2026-11-20T00:{menit:02d}:00.000Z',
                    'raw': MEULABOH.replace('60044', f'6{mm:03d}4')}

        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            self.tulis(folder, '2026-11-20', [laporan(12, 50), laporan(12, 60), laporan(5, 1)])
            table = synop.muat_hujan_harian(folder, self.STASIUN)
        self.assertEqual(table['mm'].tolist(), [60.0])

    def test_registri_stasiun(self):
        stasiun = synop.muat_stasiun()
        self.assertGreaterEqual(len(stasiun), 100)
        self.assertTrue(all({'nama', 'lat', 'lon', 'kode'} <= set(s) for s in stasiun.values()))
        self.assertEqual(stasiun['96145']['wmo'], '96145')


@unittest.skipUnless(shutil.which('node'), 'Node tidak terpasang')
class PerekamTest(unittest.TestCase):
    """Pembaca ini harus memberi hujan 24 jam yang sama dengan pembaca perekam
    (recorder/src/lib/synop.js) pada berkas contoh gerbang NOAA di uji perekam."""

    SKRIP = """
import { readFileSync } from 'node:fs';
import { decodeReport, isIndonesianSynop, splitBulletins, splitReports } from './src/lib/synop.js';
const out = [];
for (const name of ['synop-sn.0083.txt', 'synop-sn.0240.txt', 'synop-sn.0253.txt']) {
  for (const bulletin of splitBulletins(readFileSync(`test/fixtures/${name}`, 'latin1')).filter(isIndonesianSynop)) {
    for (const { raw } of splitReports(bulletin.body)) {
      const report = decodeReport(raw);
      if (!report) continue;
      let mm = null;
      if (report.rain && report.rain.hours === 24) mm = report.rain.mm;
      else if (report.rain24Mm != null) mm = report.rain24Mm;
      else if (report.precipIndicator === 3) mm = 0;
      out.push({ raw, mm });
    }
  }
}
console.log(JSON.stringify(out));
"""

    def test_sama_dengan_pembaca_perekam(self):
        recorder = RESEARCH.parent / 'recorder'
        with tempfile.NamedTemporaryFile('w', suffix='.mjs', dir=recorder, delete=False, encoding='utf-8') as file:
            file.write(self.SKRIP)
        try:
            out = subprocess.run(['node', file.name], cwd=recorder, capture_output=True, text=True, encoding='utf-8', timeout=120)
        finally:
            Path(file.name).unlink()
        self.assertEqual(out.returncode, 0, out.stderr)
        reports = json.loads(out.stdout)
        self.assertGreaterEqual(len(reports), 10)
        self.assertTrue(any(r['mm'] is not None for r in reports))
        for report in reports:
            self.assertEqual(synop.hujan_24_jam(report['raw']), report['mm'], report['raw'])


if __name__ == '__main__':
    unittest.main()
