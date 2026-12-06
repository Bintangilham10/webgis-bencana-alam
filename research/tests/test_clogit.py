"""Uji regresi logistik bersyarat dengan data buatan yang koefisiennya diketahui.

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sigap_riset import clogit  # noqa: E402


def buatan(n_himpunan: int, n_anggota: int, beta, seed: int = 1):
    """Tiap himpunan: n_anggota baris fitur acak; kasusnya dipilih dengan peluang ∝ exp(x·β)."""
    rng = np.random.default_rng(seed)
    beta = np.asarray(beta, float)
    X = rng.normal(size=(n_himpunan * n_anggota, len(beta)))
    grup = np.repeat(np.arange(n_himpunan), n_anggota)
    kasus = np.zeros(len(X), bool)
    for g in range(n_himpunan):
        rows = np.flatnonzero(grup == g)
        weights = np.exp(X[rows] @ beta)
        kasus[rng.choice(rows, p=weights / weights.sum())] = True
    return X, grup, kasus


class FitTest(unittest.TestCase):
    def test_menemukan_koefisien_asal(self):
        X, grup, kasus = buatan(3000, 5, [1.0, -0.5, 0.0])
        hasil = clogit.fit(X, grup, kasus)
        self.assertTrue(hasil.konvergen)
        self.assertEqual(hasil.n_himpunan, 3000)
        np.testing.assert_allclose(hasil.beta, [1.0, -0.5, 0.0], atol=0.08)
        # Galat baku harus sebanding dengan sebaran taksiran: koefisien asal ada dalam ±4 galat baku.
        self.assertTrue(np.all(np.abs(hasil.beta - [1.0, -0.5, 0.0]) < 4 * hasil.galat_baku))

    def test_taksiran_adalah_puncak_kemungkinan(self):
        X, grup, kasus = buatan(400, 4, [0.8, 0.3], seed=2)
        hasil = clogit.fit(X, grup, kasus)
        puncak = clogit.loglik(hasil.beta, X, grup, kasus)
        self.assertAlmostEqual(puncak, hasil.loglik, places=8)
        for geser in ([0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]):
            self.assertLess(clogit.loglik(hasil.beta + np.array(geser), X, grup, kasus), puncak)

    def test_loglik_sama_dengan_hitungan_langsung(self):
        X, grup, kasus = buatan(30, 3, [0.5], seed=3)
        beta = np.array([0.7])
        langsung = 0.0
        for g in np.unique(grup):
            rows = grup == g
            eta = X[rows] @ beta
            langsung += float(eta[kasus[rows]][0] - np.log(np.exp(eta).sum()))
        self.assertAlmostEqual(clogit.loglik(beta, X, grup, kasus), langsung, places=10)

    def test_urutan_baris_tidak_berpengaruh(self):
        X, grup, kasus = buatan(200, 4, [1.2, -0.4], seed=4)
        acak = np.random.default_rng(0).permutation(len(X))
        a = clogit.fit(X, grup, kasus)
        b = clogit.fit(X[acak], grup[acak], kasus[acak])
        np.testing.assert_allclose(a.beta, b.beta, atol=1e-8)

    def test_himpunan_tanpa_kasus_atau_rujukan_dibuang(self):
        X, grup, kasus = buatan(100, 4, [1.0], seed=5)
        kasus[grup == 0] = False                      # himpunan tanpa kasus
        X[(grup == 1) & ~kasus] = np.nan               # semua rujukan himpunan 1 kosong
        X[(grup == 2) & kasus] = np.nan                # kasus himpunan 2 kosong
        hasil = clogit.fit(X, grup, kasus)
        self.assertEqual(hasil.n_himpunan, 97)
        self.assertTrue(np.isfinite(hasil.beta).all())

    def test_penanda_himpunan_boleh_teks(self):
        X, grup, kasus = buatan(150, 3, [0.9], seed=6)
        nama = np.array([f'kasus-{g}' for g in grup])
        np.testing.assert_allclose(clogit.fit(X, nama, kasus).beta, clogit.fit(X, grup, kasus).beta, atol=1e-10)

    def test_tanpa_data_mengembalikan_nan(self):
        hasil = clogit.fit(np.empty((0, 2)), np.array([]), np.array([], bool))
        self.assertEqual(hasil.n_himpunan, 0)
        self.assertTrue(np.isnan(hasil.beta).all())
        self.assertFalse(hasil.konvergen)

    def test_fitur_tanpa_informasi_tidak_meledak(self):
        # Fitur kedua sama untuk semua anggota himpunan: tidak teridentifikasi, harus tetap berhingga.
        X, grup, kasus = buatan(300, 4, [1.0, 0.0], seed=7)
        X[:, 1] = np.repeat(np.arange(300), 4)
        hasil = clogit.fit(X, grup, kasus)
        self.assertTrue(np.isfinite(hasil.beta).all())
        self.assertAlmostEqual(hasil.beta[0], 1.0, delta=0.25)


if __name__ == '__main__':
    unittest.main()
