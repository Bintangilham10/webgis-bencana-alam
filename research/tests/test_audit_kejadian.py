"""Berkas dan kejadian sintetik untuk jalur audit. Tidak menyentuh lembar kerja."""
import csv
import io
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from audit_kejadian import audit


def csv_bytes(rows):
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=list(rows[0]))
    writer.writeheader()
    writer.writerows(rows)
    return out.getvalue().encode("utf-8-sig")


def kosong(nomor):
    return dict(no=str(nomor), id=f"uji-{nomor}", nama="Uji", awal="2026-11-02", judul="Tes",
                tautan="", banjir_baru="", tanggal_banjir="", kab_kota_benar="", catatan="")


class AuditKejadian(unittest.TestCase):
    def setUp(self):
        self.asli = [kosong(n) for n in range(1, 62)]
        self.rows = [dict(x, banjir_baru="ya", kab_kota_benar="ya", tanggal_banjir="2026-11-01")
                     for x in self.asli]
        self.addCleanup(audit.v.pilih_kajian, "longsor")

    def tes(self):
        return audit.validasi(csv_bytes(self.rows), self.asli, "banjir")

    def test_nomor_pertama_tidak_dapat_diganti(self):
        with patch.object(audit, "acuan", return_value=self.asli), patch("builtins.print"):
            self.rows[0] = kosong(1)
            self.assertFalse(audit.periksa("banjir", csv_bytes(self.rows)))
            self.rows[0]["banjir_baru"] = "tidak"
            self.rows[-1] = kosong(61)
            self.assertTrue(audit.periksa("banjir", csv_bytes(self.rows)))
            self.rows[-1]["catatan"] = "perlu diperiksa"
            self.assertFalse(audit.periksa("banjir", csv_bytes(self.rows)))

    def test_bentuk_dan_identitas(self):
        for key in ["id", "nama", "awal", "judul", "tautan", "no"]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                self.rows[3][key] += "x"
                self.tes()
            self.rows[3][key] = self.asli[3][key]
        self.rows[2] = self.rows[1]
        with self.assertRaises(ValueError):
            self.tes()
        self.rows.pop()
        with self.assertRaises(ValueError):
            self.tes()

    def test_tanggal_opsional_dan_lokasi_parsial(self):
        self.rows[0]["tanggal_banjir"] = ""
        self.rows[1]["kab_kota_benar"] = ""
        self.assertEqual(self.tes(), ([2], [1], [2]))
        for hari in ["2026-11-03", "2026-02-30", "20261101", "01/11/2026"]:
            self.rows[0]["tanggal_banjir"] = hari
            with self.subTest(hari=hari), self.assertRaises(ValueError):
                self.tes()
        self.rows[0]["tanggal_banjir"] = ""
        self.rows[0]["banjir_baru"] = "ragu"
        with self.assertRaises(ValueError):
            self.tes()

    def test_sensitivitas_jendela_dan_rujukan(self):
        self.rows[1]["kab_kota_benar"] = "tidak"
        self.rows[2]["tanggal_banjir"] = "2026-10-31"
        self.rows[3]["tanggal_banjir"] = ""
        self.rows[4]["tanggal_banjir"] = "2026-11-02"
        data = pd.DataFrame([
            dict(kasus_id=r["id"], jenis=jenis, **dict.fromkeys(audit.v.SKOR_SENSITIVITAS, nilai))
            for r in self.rows[:4] for jenis, nilai in [("kasus", 1), ("rujukan", 0)]
        ])
        klaster = pd.Series({r["id"]: r["awal"] for r in self.rows})
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / "contoh.csv"
            file.write_bytes(csv_bytes(self.rows[:5]))
            hasil = audit.sensitivitas("banjir", file, data, klaster)
        self.assertEqual(len(hasil), 6)
        self.assertEqual(hasil[0]["n_kasus"], 4)
        self.assertEqual(hasil[-1]["lolos"], 2)
        self.assertEqual(hasil[-1]["n_kasus"], 1)
        self.assertEqual(hasil[-1]["nilai"], 1)
