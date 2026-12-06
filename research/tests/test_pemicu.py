"""Uji besaran pemicu longsor dan aturan pembanding (BILEWS, SIGAP v0.2).

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import json
import sys
import unittest
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

RESEARCH = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RESEARCH))

from sigap_riset import pemicu  # noqa: E402
from sigap_riset.pemicu import Deret  # noqa: E402

MULAI = date(2022, 1, 1)


def deret(n: int = 60) -> Deret:
    """Deret yang nilainya berbeda tiap hari, supaya isi tiap jendela bisa dikenali."""
    hujan = np.arange(n, dtype=float)          # hari ke-i hujannya i mm
    lengas = 0.2 + np.arange(n) / 1000         # hari ke-i kelembapannya 0,2 + i/1000
    return Deret(MULAI, hujan, lengas)


class BesaranTest(unittest.TestCase):
    def test_jendela_tidak_tumpang_dan_menjumlah_ke_33_hari(self):
        d = MULAI + timedelta(days=40)
        b = pemicu.besaran(deret(), d)
        self.assertEqual(b['p0'], 40)
        self.assertEqual(b['p12'], 39 + 38)
        self.assertEqual(b['p39'], sum(range(31, 38)))      # D-9..D-3 = hari 31..37
        self.assertEqual(b['p1032'], sum(range(8, 31)))     # D-32..D-10 = hari 8..30
        self.assertEqual(b['p0'] + b['p12'] + b['p39'] + b['p1032'], sum(range(8, 41)))
        self.assertAlmostEqual(b['sm3'], 0.2 + 37 / 1000)
        self.assertEqual(b['r3'], 40 + 39 + 38)
        self.assertAlmostEqual(b['ar3'], 40 + 0.9 * 39 + 0.81 * 38)

    def test_none_bila_deret_tidak_menjangkau(self):
        self.assertIsNone(pemicu.besaran(deret(), MULAI + timedelta(days=31)))    # butuh hari -1
        self.assertIsNotNone(pemicu.besaran(deret(), MULAI + timedelta(days=32)))
        self.assertIsNone(pemicu.besaran(deret(60), MULAI + timedelta(days=60)))   # di luar ujung deret
        self.assertIsNotNone(pemicu.besaran(deret(60), MULAI + timedelta(days=59)))

    def test_none_bila_ada_hujan_kosong_di_jendela(self):
        d = deret()
        d.hujan[20] = np.nan
        self.assertIsNone(pemicu.besaran(d, MULAI + timedelta(days=40)))   # hari 20 ada di D-32..D
        self.assertIsNotNone(pemicu.besaran(d, MULAI + timedelta(days=53)))  # hari 20 sudah di luar jendela

    def test_kelembapan_kosong_tidak_menggugurkan_hujan(self):
        d = deret()
        d.lengas[37] = np.nan
        b = pemicu.besaran(d, MULAI + timedelta(days=40))
        self.assertTrue(np.isnan(b['sm3']))
        self.assertEqual(b['p0'], 40)
        tanpa = pemicu.besaran(Deret(MULAI, np.arange(60, dtype=float)), MULAI + timedelta(days=40))
        self.assertTrue(np.isnan(tanpa['sm3']))

    def test_fitur_model(self):
        table = pemicu.tambah_fitur(pd.DataFrame([{'p0': 0.0, 'p12': 9.0, 'p39': 99.0, 'p1032': 0.5, 'sm3': 0.42}]))
        self.assertEqual(table['l0'][0], 0)
        self.assertAlmostEqual(table['l12'][0], np.log(10))
        self.assertAlmostEqual(table['l39'][0], np.log(100))
        self.assertAlmostEqual(table['l1032'][0], np.log(1.5))
        self.assertAlmostEqual(table['sm'][0], 4.2)

    def test_kandidat_memakai_kolom_yang_ada(self):
        for fitur in pemicu.KANDIDAT.values():
            self.assertLessEqual(set(fitur), set(pemicu.KOLOM_FITUR))
        self.assertTrue(all('sm' not in pemicu.KANDIDAT[k] for k in pemicu.HUJAN_SAJA))
        self.assertTrue(all('sm' in pemicu.KANDIDAT[k] for k in pemicu.DENGAN_LENGAS))


class BilewsTest(unittest.TestCase):
    def test_pulau_dari_kode_provinsi(self):
        self.assertEqual(pemicu.pulau('32'), 'jawa')
        self.assertEqual(pemicu.pulau('12'), 'sumatra')
        self.assertEqual(pemicu.pulau('64'), 'kalimantan')
        self.assertEqual(pemicu.pulau('73'), 'sulawesi')
        self.assertEqual(pemicu.pulau('95'), 'papua')
        self.assertEqual(pemicu.pulau('53'), 'bali_nusa_tenggara')
        self.assertEqual(pemicu.pulau('81'), 'maluku')
        self.assertIsNone(pemicu.pulau(None))
        self.assertIsNone(pemicu.pulau('00'))

    def test_ambang_per_pulau(self):
        self.assertEqual(pemicu.ambang_bilews('jawa'), (30.0, 64.0))
        self.assertEqual(pemicu.ambang_bilews('sumatra'), (32.86, 91.29))
        self.assertEqual(pemicu.ambang_bilews('kalimantan'), (33.47, 113.87))
        # Sulawesi dan Papua memakai ambang Jawa; pulau di luar tabel juga.
        self.assertEqual(pemicu.ambang_bilews('papua'), (30.0, 64.0))
        self.assertEqual(pemicu.ambang_bilews('maluku'), (30.0, 64.0))
        self.assertEqual(pemicu.ambang_bilews(None), (30.0, 64.0))

    def test_skor_nol_satu_dua(self):
        self.assertEqual(pemicu.skor_bilews(29.9, 63.9, 'jawa'), 0)
        self.assertEqual(pemicu.skor_bilews(30.0, 63.9, 'jawa'), 1)
        self.assertEqual(pemicu.skor_bilews(10.0, 64.0, 'jawa'), 1)
        self.assertEqual(pemicu.skor_bilews(30.0, 64.0, 'jawa'), 2)
        # Hujan yang sama tidak melampaui ambang 3 hari Sumatra yang lebih tinggi.
        self.assertEqual(pemicu.skor_bilews(33.0, 70.0, 'sumatra'), 1)


class AturanV02Test(unittest.TestCase):
    def test_kelas_bahaya_sepertiga(self):
        self.assertEqual(pemicu.kelas_bahaya(None), 0)
        self.assertEqual(pemicu.kelas_bahaya(float('nan')), 0)
        self.assertEqual(pemicu.kelas_bahaya(0), 0)
        self.assertEqual(pemicu.kelas_bahaya(0.333333), 1)
        self.assertEqual(pemicu.kelas_bahaya(0.666667), 2)   # 2/3 = sedang, bukan tinggi
        self.assertEqual(pemicu.kelas_bahaya(1.0), 3)

    def test_matriks_hujan_kali_kelas(self):
        self.assertEqual([pemicu.level_v02(60, 60, k) for k in (0, 1, 2, 3)], [0, 0, 1, 1])
        self.assertEqual([pemicu.level_v02(120, 120, k) for k in (0, 1, 2, 3)], [0, 1, 1, 2])
        self.assertEqual([pemicu.level_v02(150, 150, k) for k in (0, 1, 2, 3)], [0, 1, 2, 3])
        self.assertEqual(pemicu.level_v02(49.9, 49.9, 3), 0)

    def test_akumulasi_tiga_hari_dihitung_lebat(self):
        self.assertEqual(pemicu.level_v02(10, 100, 3), 1)
        self.assertEqual(pemicu.level_v02(10, 99.9, 3), 0)
        self.assertEqual(pemicu.level_v02(10, 500, 1), 0)     # lebat × kelas rendah = Normal
        # Akumulasi tidak menurunkan kategori hujan harian yang sudah lebih tinggi.
        self.assertEqual(pemicu.level_v02(120, 300, 3), 2)

    def test_aturan_v1_memakai_matriks_yang_sama_dengan_level_pemicu(self):
        self.assertEqual([pemicu.level_v1(1, k) for k in (0, 1, 2, 3)], [0, 0, 1, 1])
        self.assertEqual([pemicu.level_v1(2, k) for k in (0, 1, 2, 3)], [0, 1, 1, 2])
        self.assertEqual([pemicu.level_v1(3, k) for k in (0, 1, 2, 3)], [0, 1, 2, 3])
        self.assertEqual([pemicu.level_v1(0, k) for k in (0, 1, 2, 3)], [0, 0, 0, 0])
        # Baris v1 = baris v0.2 dengan kategori hujan diganti level pemicu.
        for level, (name, minimum) in enumerate(pemicu.V02_HUJAN, start=1):
            for kelas in (1, 2, 3):
                self.assertEqual(pemicu.level_v1(level, kelas), pemicu.level_v02(minimum, minimum, kelas))

    def test_aturan_aplikasi_memakai_model_beku(self):
        """rules.json (aturan yang berjalan di aplikasi) harus memuat koefisien, ambang, dan
        matriks yang sama dengan model beku dan dengan aturan v1 yang dinilai di 05."""
        rules = json.loads((RESEARCH.parent / 'recorder' / 'src' / 'lib' / 'rules.json').read_text(encoding='utf-8'))
        frozen = RESEARCH / 'results' / 'longsor_model.json'
        if 'landslideTrigger' not in rules or not frozen.exists():
            self.skipTest('aturan aplikasi belum memakai pemicu SIGAP-L, atau model beku belum ada')
        model = json.loads(frozen.read_text(encoding='utf-8'))
        source = model['sumber'][model['sumber_utama']]
        chosen = source['kandidat'][source['terpilih']]
        trigger = rules['landslideTrigger']
        self.assertEqual(trigger['modelFingerprint'], model['sidik'])
        self.assertEqual(chosen['fitur'], ['l0', 'l12'])
        self.assertAlmostEqual(trigger['coefficients']['day'], chosen['beta'][0], places=6)
        self.assertAlmostEqual(trigger['coefficients']['previousTwoDays'], chosen['beta'][1], places=6)
        np.testing.assert_allclose(trigger['thresholds'], source['ambang_level']['nilai'], atol=1e-6)
        self.assertEqual(tuple(tuple(row) for row in trigger['levels']), pemicu.V1_MATRIKS)

    def test_sama_dengan_rules_json_selama_masih_v02(self):
        rules = json.loads((RESEARCH.parent / 'recorder' / 'src' / 'lib' / 'rules.json').read_text(encoding='utf-8'))
        if rules['version'] != 'v0.2':
            self.skipTest('rules.json sudah bukan v0.2; salinan di pemicu.py sengaja tetap')
        self.assertEqual(tuple(c['below'] for c in rules['hazardClasses'][:2]), pemicu.V02_BATAS_KELAS)
        minimum = {c['id']: c['min'] for c in rules['rainCategories']}
        self.assertEqual({name: minimum[name] for name, _ in pemicu.V02_HUJAN}, dict(pemicu.V02_HUJAN))
        self.assertEqual({k: tuple(v) for k, v in rules['rainHazardMatrix']['levels'].items()}, pemicu.V02_MATRIKS)
        self.assertEqual(rules['landslideAntecedentRain']['days'], pemicu.V02_AKUMULASI_HARI)
        self.assertEqual(rules['landslideAntecedentRain']['minTotalMm'], pemicu.V02_AKUMULASI_MM)


if __name__ == '__main__':
    unittest.main()
