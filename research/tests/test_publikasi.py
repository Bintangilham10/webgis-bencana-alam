"""Small offline checks of the publication-only diagnostics."""
import sys
from datetime import timedelta
from pathlib import Path
import unittest

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from publikasi.desember import BEKU_G, pertama
from publikasi.pasangan import paired
from publikasi.verifikasi import influence


class PublicationTests(unittest.TestCase):
    def test_cases_equal_weight_and_ties_half(self):
        sample = pd.DataFrame([
            ("a", "X", 1, "case", 2), ("a", "X", 2, "ref", 1),
            ("a", "X", 3, "ref", 2), ("b", "Y", 3, "case", 1),
            ("b", "Y", 2, "ref", 3), ("c", "Z", 4, "case", 4),
        ], columns=["kasus_id", "satuan", "akhir", "jenis", "score"])
        result = influence(sample, "case", "ref", "score")
        self.assertEqual((result["n"], result["n_reference_windows"]), (2, 3))
        self.assertEqual(result["auc"], 0.375)
        self.assertEqual(result["unit"], {"clusters": 2, "min": 0, "max": .75})
        bad = pd.concat([sample, sample.iloc[[1]]])
        with self.assertRaises(ValueError):
            influence(bad, "case", "ref", "score")

    def test_join_matches_ids_and_excludes_unmatched(self):
        base = [{"id": k, "nama": k, "awal": "2026-11-01", "level_v1": level,
                 "skor_pemicu": "3", "konkordansi": c, "n_kontrol": "2" if c else ""}
                for k, level, c in [("x","1","0"), ("y","0","0.5"), ("z","1","")]]
        other = [dict(k, hujan_3hari=value) for k, value in zip(base, ("56.1","12","70"))]
        self.assertEqual(paired(base, other[::-1], 56.1), {(1, 1): 1, (0, 0): 1, (0, 1): 0, (1, 0): 0})
        for bad in (other[:-1], other + [other[0]], [dict(other[0], hujan_3hari="nan"), *other[1:]]):
            with self.assertRaises(ValueError):
                paired(base, bad, 56.1)

    def test_commit_requires_proof_of_boundary(self):
        stamp = int(BEKU_G.timestamp())
        rows = [f"{stamp + 1} later", f"{stamp} first", f"{stamp - 1} earlier"]
        self.assertEqual(pertama(rows, BEKU_G), "first")
        self.assertIsNone(pertama(rows[:2], BEKU_G))
        self.assertIsNone(pertama(rows, BEKU_G + timedelta(hours=1)))
