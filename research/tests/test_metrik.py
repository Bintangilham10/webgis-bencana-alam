"""Uji metrik dengan data buatan yang jawabannya diketahui.

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover research/tests
"""

import sys
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sigap_riset.metrik import (  # noqa: E402
    bootstrap_ci, concordance, konkordansi_kasus, per_case, pod_pofd, pooled_auc, rank_average, rata_ci, rata_klaster, summarize,
)


def sample(case_scores: list[int], controls: list[list[int]]) -> pd.DataFrame:
    rows = []
    for i, (s, cs) in enumerate(zip(case_scores, controls)):
        rows.append({'kasus_id': f'k{i}', 'jenis': 'kasus', 'skor': s})
        rows += [{'kasus_id': f'k{i}', 'jenis': 'kontrol_prov', 'skor': c} for c in cs]
    return pd.DataFrame(rows)


class TestMetrik(unittest.TestCase):
    def test_konkordansi_menghitung_seri_setengah(self):
        self.assertEqual(concordance(2, np.array([1, 2, 3])), (1 + 0.5 + 0) / 3)

    def test_peringkat_rata_rata_untuk_seri(self):
        np.testing.assert_array_equal(rank_average(np.array([3, 1, 3, 2])), [3.5, 1, 3.5, 2])

    def test_auc_gabungan(self):
        self.assertEqual(pooled_auc([3, 3], [1, 2]), 1.0)
        self.assertEqual(pooled_auc([2, 2], [2, 2]), 0.5)
        self.assertEqual(pooled_auc([1], [2]), 0.0)

    def test_ringkasan_berpasangan(self):
        s = sample([3, 2, 0], [[1, 1, 3], [2, 0, 0], [0, 1, 2]])
        summary = summarize(per_case(s, 'skor', 'kontrol_prov'))
        # konkordansi: k0 = (1+1+0.5)/3, k1 = (0.5+1+1)/3, k2 = (0.5+0+0)/3
        self.assertAlmostEqual(summary['auc'], (2.5 / 3 + 2.5 / 3 + 0.5 / 3) / 3)
        self.assertAlmostEqual(summary['pod_2'], 2 / 3)
        self.assertAlmostEqual(summary['pofd_2'], 3 / 9)
        self.assertAlmostEqual(summary['tss_2'], 2 / 3 - 3 / 9)
        self.assertAlmostEqual(summary['pod_3'], 1 / 3)
        self.assertAlmostEqual(summary['pofd_3'], 1 / 9)

    def test_bootstrap_ci_mengapit_nilai_dan_stabil(self):
        rng = np.random.default_rng(1)
        cases = [int(v) for v in rng.integers(1, 4, 200)]
        controls = [[int(v) for v in rng.integers(0, 3, 10)] for _ in cases]
        table = per_case(sample(cases, controls), 'skor', 'kontrol_prov')
        stat = lambda t: t['konkordansi'].mean()  # noqa: E731
        lo, hi = bootstrap_ci(table, stat, n=300)
        self.assertLess(lo, stat(table))
        self.assertGreater(hi, stat(table))
        self.assertEqual((lo, hi), bootstrap_ci(table, stat, n=300))


class SkorKontinuTest(unittest.TestCase):
    """Fungsi untuk RQ-L2/L3: skor kontinu, beberapa jenis kontrol, dan klaster."""

    def setUp(self):
        self.table = pd.DataFrame([
            {'kasus_id': 'a', 'jenis': 'kasus', 'skor': 2.5},
            {'kasus_id': 'a', 'jenis': 'kontrol_bulan', 'skor': 1.0},
            {'kasus_id': 'a', 'jenis': 'kontrol_bulan', 'skor': 2.5},
            {'kasus_id': 'a', 'jenis': 'kontrol_waktu', 'skor': 3.0},
            {'kasus_id': 'b', 'jenis': 'kasus', 'skor': 0.2},
            {'kasus_id': 'b', 'jenis': 'kontrol_bulan', 'skor': np.nan},
            {'kasus_id': 'b', 'jenis': 'kontrol_waktu', 'skor': 0.1},
            {'kasus_id': 'c', 'jenis': 'kasus', 'skor': np.nan},
            {'kasus_id': 'c', 'jenis': 'kontrol_waktu', 'skor': 0.5},
        ])

    def test_konkordansi_per_kasus(self):
        both = konkordansi_kasus(self.table, 'skor', ('kontrol_bulan', 'kontrol_waktu'))
        # a: menang 1, seri 1, kalah 1 dari 3 kontrol; b: kontrol kosong dibuang, menang 1 dari 1; c: kasusnya kosong.
        self.assertEqual(both.loc['a'].tolist(), [0.5, 3])
        self.assertEqual(both.loc['b'].tolist(), [1.0, 1])
        self.assertNotIn('c', both.index)
        month = konkordansi_kasus(self.table, 'skor', ('kontrol_bulan',))
        self.assertEqual(month.index.tolist(), ['a'])        # b tidak punya kontrol sebulan yang bernilai
        self.assertEqual(month.loc['a', 'konkordansi'], 0.75)

    def test_pod_pofd(self):
        result = pod_pofd(self.table, 'skor', ('kontrol_bulan', 'kontrol_waktu'), 2.5)
        self.assertEqual(result['pod'], 0.5)                 # kasus a dari dua kasus bernilai
        self.assertEqual(result['pofd'], 0.5)                # 2 dari 4 kontrol bernilai mencapai 2,5
        self.assertEqual(result['tss'], 0.0)

    def test_selang_makin_lebar_pada_tingkat_lebih_tinggi(self):
        values = np.random.default_rng(1).normal(0.6, 0.2, 200)
        mean, lo, hi = rata_ci(values)
        _, lo2, hi2 = rata_ci(values, 0.975)
        self.assertAlmostEqual(mean, values.mean())
        self.assertLess(lo2, lo)
        self.assertGreater(hi2, hi)
        self.assertEqual(rata_ci(values), (mean, lo, hi))    # seed tetap

    def test_klaster_satu_kasus_sama_dengan_per_kasus(self):
        values = np.random.default_rng(2).normal(0.6, 0.2, 80)
        # Penanda berurutan seperti kasusnya, supaya pengambilan ulangnya memilih kasus yang sama.
        self.assertEqual(rata_ci(values, klaster=[f'k{i:03d}' for i in range(80)]), rata_ci(values))

    def test_kasus_kembar_dalam_klaster_tidak_mempersempit_selang(self):
        """Dua puluh klaster, masing-masing lima kasus bernilai sama: informasinya 20 nilai,
        bukan 100. Bootstrap per kasus memberi selang yang terlalu sempit."""
        centre = np.random.default_rng(3).normal(0.6, 0.2, 20)
        values = np.repeat(centre, 5)
        labels = np.repeat([f'k{i}' for i in range(20)], 5)
        _, lo_case, hi_case = rata_ci(values)
        mean, lo, hi = rata_ci(values, klaster=labels)
        _, lo_true, hi_true = rata_ci(centre)
        self.assertAlmostEqual(mean, values.mean())
        self.assertGreater(hi - lo, 1.8 * (hi_case - lo_case))
        self.assertAlmostEqual(hi - lo, hi_true - lo_true, delta=0.02)

    def test_nilai_kosong_dibuang_bersama_penandanya(self):
        mean, lo, hi = rata_ci([0.2, np.nan, 0.8, 0.6], klaster=['x', 'x', 'y', 'z'])
        self.assertAlmostEqual(mean, (0.2 + 0.8 + 0.6) / 3)
        self.assertTrue(lo <= mean <= hi)
        self.assertTrue(np.isnan(rata_ci([0.4, 0.6], klaster=['x', 'x'])[1]))     # satu klaster: tidak ada selang

    def test_rata_per_klaster(self):
        means, labels = rata_klaster([1.0, 0.0, 0.5, np.nan], ['x', 'x', 'y', 'y'])
        self.assertEqual(labels.tolist(), ['x', 'y'])
        self.assertEqual(means.tolist(), [0.5, 0.5])


if __name__ == '__main__':
    unittest.main()
