"""Uji rancangan kasus–rujukan RQ-L2/L3: hari rujukan, bulan kontrol, dan rentang cuaca.

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import sys
import unittest
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sigap_riset import rancangan  # noqa: E402
from sigap_riset.waktu import month_index  # noqa: E402


class RujukanSebulanTest(unittest.TestCase):
    def test_kelipatan_tujuh_hari_dalam_bulan_yang_sama(self):
        self.assertEqual(rancangan.rujukan_sebulan(date(2022, 3, 15)), [date(2022, 3, 1), date(2022, 3, 8), date(2022, 3, 22), date(2022, 3, 29)])

    def test_awal_dan_akhir_bulan(self):
        self.assertEqual(rancangan.rujukan_sebulan(date(2024, 2, 1)), [date(2024, 2, 8), date(2024, 2, 15), date(2024, 2, 22), date(2024, 2, 29)])
        self.assertEqual(rancangan.rujukan_sebulan(date(2023, 2, 28)), [date(2023, 2, 7), date(2023, 2, 14), date(2023, 2, 21)])
        self.assertEqual(rancangan.rujukan_sebulan(date(2022, 1, 31)), [date(2022, 1, 3), date(2022, 1, 10), date(2022, 1, 17), date(2022, 1, 24)])

    def test_selalu_ada_tiga_atau_empat_rujukan_dan_tidak_memuat_hari_kejadian(self):
        d = date(2020, 1, 1)
        while d <= date(2021, 12, 31):
            days = rancangan.rujukan_sebulan(d)
            self.assertIn(len(days), (3, 4))
            self.assertNotIn(d, days)
            self.assertTrue(all((x - d).days % 7 == 0 and x.month == d.month for x in days))
            d += timedelta(days=1)


class BulanLainTest(unittest.TestCase):
    def test_tanggal_dipotong_ke_akhir_bulan(self):
        self.assertEqual(rancangan.tanggal_di_bulan(2023, 2, 31), date(2023, 2, 28))
        self.assertEqual(rancangan.tanggal_di_bulan(2024, 2, 30), date(2024, 2, 29))
        self.assertEqual(rancangan.tanggal_di_bulan(2022, 4, 15), date(2022, 4, 15))

    def test_bulan_berjarak_lebih_dari_satu_dan_di_dalam_rentang(self):
        d = date(2019, 6, 20)
        months = rancangan.bulan_lain(d, date(2017, 3, 1), date(2021, 12, 31), 3, 'kasus-1')
        self.assertEqual(len(months), 3)
        self.assertEqual(len(set(months)), 3)
        for year, month in months:
            self.assertGreater(abs(month_index(year, month) - month_index(2019, 6)), 1)
            self.assertTrue(date(2017, 3, 1) <= date(year, month, 1) <= date(2021, 12, 31))

    def test_seed_tetap_memberi_hasil_tetap(self):
        args = (date(2020, 1, 5), date(2017, 3, 1), date(2021, 12, 31), 3)
        self.assertEqual(rancangan.bulan_lain(*args, 'a'), rancangan.bulan_lain(*args, 'a'))
        self.assertNotEqual(rancangan.bulan_lain(*args, 'a'), rancangan.bulan_lain(*args, 'b'))


class HimpunanTest(unittest.TestCase):
    def setUp(self):
        self.cases = pd.DataFrame([
            {'id': 'k1', 'lat': -7.0, 'lon': 110.0, 'tanggal': date(2022, 3, 15)},
            {'id': 'k2', 'lat': -6.5, 'lon': 107.0, 'tanggal': date(2023, 1, 31)},
        ])
        self.sampel = pd.DataFrame([
            {'kasus_id': 'k1', 'jenis': 'kasus', 'lat': -7.0, 'lon': 110.0, 'tahun': 2022, 'bulan': 3},
            {'kasus_id': 'k1', 'jenis': 'kontrol_waktu', 'lat': -7.0, 'lon': 110.0, 'tahun': 2023, 'bulan': 2},
            {'kasus_id': 'k1', 'jenis': 'kontrol_waktu', 'lat': -7.0, 'lon': 110.0, 'tahun': 2024, 'bulan': 7},
            {'kasus_id': 'k1', 'jenis': 'kontrol_prov', 'lat': -7.4, 'lon': 109.2, 'tahun': 2022, 'bulan': 3},
            {'kasus_id': 'k1', 'jenis': 'kontrol_kab', 'lat': -7.05, 'lon': 110.1, 'tahun': 2022, 'bulan': 3},
            {'kasus_id': 'lain', 'jenis': 'kontrol_prov', 'lat': 0.0, 'lon': 100.0, 'tahun': 2022, 'bulan': 3},
        ])

    def test_bulan_kontrol_dari_sampel_rq_l1(self):
        self.assertEqual(rancangan.bulan_kontrol_rq_l1(self.sampel), {'k1': [(2023, 2), (2024, 7)]})

    def test_himpunan_waktu(self):
        sets = rancangan.himpunan_waktu(self.cases, rancangan.bulan_kontrol_rq_l1(self.sampel))
        k1 = sets[sets['kasus_id'] == 'k1']
        self.assertEqual(k1['jenis'].value_counts().to_dict(), {'kontrol_bulan': 4, 'kontrol_waktu': 2, 'kasus': 1})
        self.assertEqual(sorted(k1.loc[k1['jenis'] == 'kontrol_waktu', 'tanggal']), [date(2023, 2, 15), date(2024, 7, 15)])
        # Kasus tanpa kontrol temporal RQ-L1 tetap punya rujukan sebulan.
        k2 = sets[sets['kasus_id'] == 'k2']
        self.assertEqual(k2['jenis'].value_counts().to_dict(), {'kontrol_bulan': 4, 'kasus': 1})
        self.assertTrue((k1['lat'] == -7.0).all())

    def test_himpunan_ruang_memakai_tanggal_kasus(self):
        spatial = rancangan.himpunan_ruang(self.cases, self.sampel)
        self.assertEqual(len(spatial), 2)
        self.assertEqual(set(spatial['jenis']), {'kontrol_prov', 'kontrol_kab'})
        self.assertTrue((spatial['tanggal'] == date(2022, 3, 15)).all())
        self.assertEqual(spatial.loc[spatial['jenis'] == 'kontrol_prov', 'lat'].iloc[0], -7.4)

    def test_jendela(self):
        case = date(2022, 3, 15)
        # Kasus dan rujukan sebulan: seluruh bulan kejadian, 33 hari sebelum tanggal 1 sampai sehari sesudah akhir bulan.
        self.assertEqual(rancangan.jendela('kasus', case, case), (date(2022, 1, 27), date(2022, 4, 1)))
        self.assertEqual(rancangan.jendela('kontrol_bulan', date(2022, 3, 1), case), (date(2022, 1, 27), date(2022, 4, 1)))
        # Baris lain: 33 hari sebelum tanggalnya sendiri sampai sehari sesudahnya.
        self.assertEqual(rancangan.jendela('kontrol_waktu', date(2023, 2, 15), case), (date(2023, 1, 13), date(2023, 2, 16)))
        self.assertEqual(rancangan.jendela('kontrol_prov', case, case), (date(2022, 2, 10), date(2022, 3, 16)))

    def test_rentang_cukup_untuk_fitur_dan_geser_sehari(self):
        sets = rancangan.dengan_jendela(pd.concat([
            rancangan.himpunan_waktu(self.cases, rancangan.bulan_kontrol_rq_l1(self.sampel)),
            rancangan.himpunan_ruang(self.cases, self.sampel),
        ], ignore_index=True))
        reach = timedelta(days=rancangan.ANTESEDEN_HARI + 1)
        for row in sets.itertuples():
            self.assertLessEqual(row.mulai, row.tanggal - reach)
            self.assertGreaterEqual(row.selesai, row.tanggal + timedelta(days=1))
            # Paling lama 70 hari, supaya satu rentang dengan dua variabel berbobot 1 di kuota Open-Meteo.
            self.assertLessEqual((row.selesai - row.mulai).days + 1, 70)
        within = sets[(sets['kasus_id'] == 'k1') & sets['jenis'].isin(['kasus', 'kontrol_bulan'])]
        self.assertEqual(within[['mulai', 'selesai']].drop_duplicates().shape[0], 1)


if __name__ == '__main__':
    unittest.main()
