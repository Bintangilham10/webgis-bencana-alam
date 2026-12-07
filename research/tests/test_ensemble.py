"""Uji pembaca ringkasan ensemble (sigap_riset/ensemble.py) dengan berkas buatan.

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import json
import math
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

RESEARCH = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RESEARCH))

from sigap_riset import ensemble  # noqa: E402


def baris(kode: str, first: date, p90: list, median: float = 1.0) -> dict:
    """Satu baris arsip: tiga hari mulai `first`; p90 None = hari tanpa anggota ensemble."""
    days = []
    for k, value in enumerate(p90):
        day = {'date': date.fromordinal(first.toordinal() + k).isoformat(), 'n': 0 if value is None else 51}
        if value is not None:
            day.update(median=median, p90=value, max=value * 2, p20=0.1, p50=0, p100=0)
        days.append(day)
    return {'kode': kode, 'lat': 1.0, 'lon': 100.0, 'model': 'ecmwf_ifs025', 'fetched_at': f'{first.isoformat()}T08:00:43.000Z', 'days': days}


def tulis(folder: Path, day: date, rows: list[dict]) -> None:
    target = folder / f'{day.year}' / f'{day.month:02d}'
    target.mkdir(parents=True, exist_ok=True)
    (target / f'{day.day:02d}.jsonl').write_text('\n'.join(json.dumps(row) for row in rows) + '\n\n', encoding='utf-8')


class EnsembleTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rekam = date(2026, 11, 10)
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            tulis(folder, cls.rekam, [
                baris('32.01', cls.rekam, [3.0, 12.5, 40.0]),
                baris('32.71', cls.rekam, [1.0, 30.0, 8.0]),
                baris('32.05', cls.rekam, [5.0, None, 9.0]),
                # Baris kedua untuk kab/kota yang sama pada hari itu: yang terakhir dipakai.
                baris('13.06', cls.rekam, [0.0, 0.0, 0.0]),
                baris('13.06', cls.rekam, [2.0, 7.0, 6.0]),
            ])
            tulis(folder, date(2026, 11, 30), [baris('32.01', date(2026, 11, 30), [1.0, 2.0, 3.0])])
            (folder / 'status.json').write_text('{"date": "2026-11-30"}', encoding='utf-8')
            cls.data = ensemble.muat(folder)
            cls.median = ensemble.muat(folder, 'median')

    def test_muat_per_kab_kota_dan_tanggal_rekam(self):
        self.assertEqual(len(self.data), 5)
        self.assertEqual(self.data[('32.01', self.rekam)], {date(2026, 11, 10): 3.0, date(2026, 11, 11): 12.5, date(2026, 11, 12): 40.0})
        self.assertEqual(sorted(self.data[('32.05', self.rekam)]), [date(2026, 11, 10), date(2026, 11, 12)])       # hari tanpa anggota tidak dimuat
        self.assertEqual(self.data[('13.06', self.rekam)][date(2026, 11, 11)], 7.0)
        # Rekaman 30 Nov menjangkau 1 dan 2 Des: tanggal rekam dari nama berkas, tanggal prakiraan dari isinya.
        self.assertEqual(sorted(self.data[('32.01', date(2026, 11, 30))]), [date(2026, 11, 30), date(2026, 12, 1), date(2026, 12, 2)])
        self.assertEqual(self.median[('32.01', self.rekam)][date(2026, 11, 11)], 1.0)

    def test_nilai_jendela(self):
        window = [date(2026, 11, 11), date(2026, 11, 12)]
        self.assertEqual(ensemble.nilai_jendela(self.data, '32.01', window, self.rekam), 40.0)
        self.assertEqual(ensemble.nilai_jendela(self.data, '32.01', window[:1], self.rekam), 12.5)
        # Satuan gabungan: nilai tertinggi dari kedua anggotanya.
        self.assertEqual(ensemble.nilai_jendela(self.data, '32.01+32.71', window[:1], self.rekam), 30.0)
        self.assertEqual(ensemble.nilai_jendela(self.data, '32.01+32.71', window, self.rekam), 40.0)
        # Anggota yang rekamannya tidak memuat seluruh jendela dilewati; yang lain tetap dipakai.
        self.assertEqual(ensemble.nilai_jendela(self.data, '32.05+13.06', window, self.rekam), 7.0)

    def test_kosong_bila_rekaman_tidak_menjangkau_jendela(self):
        window = [date(2026, 11, 11), date(2026, 11, 12)]
        for kosong in (
            ensemble.nilai_jendela(self.data, '32.05', window, self.rekam),                         # satu hari tanpa anggota ensemble
            ensemble.nilai_jendela(self.data, '32.01', window, date(2026, 11, 9)),                  # tidak ada rekaman hari itu
            ensemble.nilai_jendela(self.data, '99.99', window, self.rekam),                         # kab/kota tidak ada
            ensemble.nilai_jendela(self.data, '32.01', window + [date(2026, 11, 13)], self.rekam),  # hari keempat di luar rekaman
        ):
            self.assertTrue(math.isnan(kosong))


if __name__ == '__main__':
    unittest.main()
