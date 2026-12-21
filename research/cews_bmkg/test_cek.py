"""Uji struktur dengan data buatan di memori. Tidak menghasilkan produk BMKG."""

import csv
import unittest
from pathlib import Path

import cek


class UjiCews(unittest.TestCase):
    def setUp(self):
        self.periode = "2026-12-D2"
        self.rows = [dict(periode=self.periode, kode=k, nama=v, level="Aman")
                     for k, v in cek.WILAYAH.items()]

    def test_templat_kosong_bukan_hasil(self):
        for n in (1, 2, 3):
            path = Path(__file__).with_name(f"desember_D{n}_kosong.csv")
            with path.open(encoding="utf-8-sig", newline="") as f:
                reader = csv.DictReader(f)
                self.assertEqual(reader.fieldnames, cek.KOLOM)
                rows = list(reader)
            self.assertEqual(len(rows), 514)
            self.assertEqual({r["kode"]: r["nama"] for r in rows}, cek.WILAYAH)
            with self.assertRaisesRegex(ValueError, "514 level kosong"):
                cek.periksa(rows, f"2026-12-D{n}")

    def test_transkripsi_lengkap(self):
        self.rows[0]["level"] = " SIAGA "
        totals = cek.periksa(self.rows, self.periode)
        self.assertEqual(totals, {"aman": 513, "waspada": 0, "siaga": 1, "awas": 0})

    def test_transkripsi_cacat(self):
        for k, v in (("periode", "2026-12-D1"), ("kode", "11.1"), ("level", "0"),
                     ("nama", "nama salah"), ("level", None)):
            with self.subTest(k=k, v=v), self.assertRaises(ValueError):
                cek.periksa([dict(self.rows[0], **{k: v}), *self.rows[1:]], self.periode)
        for rows in (self.rows[:-1], self.rows + self.rows[:1]):
            with self.assertRaises(ValueError):
                cek.periksa(rows, self.periode)

    def test_integritas_produk(self):
        records = {k: [] for k in cek.LEVEL}
        records["aman"] = [{"kode": r["kode"]} for r in self.rows]
        records["siaga"] = [{"kode": None, "kab_kota": "baris uji"}]
        data = {"layer": "pcht_das", "dasarian": {"year": 2026, "month": 12, "num": 2},
                "levels": records, "counts": {k: len(v) for k, v in records.items()},
                "first_seen_at": "2026-12-15T07:00:00+07:00"}
        waktu, hitung, tambahan = cek.periksa_produk(data, 2)
        self.assertEqual(waktu, "2026-12-15T00:00:00+00:00")
        self.assertEqual(hitung["siaga"], 0)
        self.assertEqual(tambahan, ["baris uji"])
        for bad in ({"counts": {}}, {"layer": "salah"}, {"levels": {}},
                    {"first_seen_at": "2026-12-15T07:00:00"}):
            with self.assertRaises(ValueError):
                cek.periksa_produk(dict(data, **bad), 2)


if __name__ == "__main__":
    unittest.main()
