"""Uji pembaca sumber cuaca RQ-L2/L3 dengan balasan buatan (tanpa jaringan).

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import sys
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sigap_riset import cuaca  # noqa: E402


def jendela(lat, lon, mulai, n_hari):
    return {'lat': lat, 'lon': lon, 'mulai': mulai, 'selesai': mulai + timedelta(days=n_hari - 1)}


def balasan_lokasi(w, hujan=1.5, lengas=0.4):
    n = (w['selesai'] - w['mulai']).days + 1
    days = [(w['mulai'] + timedelta(days=i)).isoformat() for i in range(n)]
    return {
        'latitude': w['lat'] + 0.01, 'longitude': w['lon'] - 0.01, 'elevation': 500.0, 'timezone': 'Asia/Jakarta',
        'daily': {'time': days, 'precipitation_sum': [hujan] * n, 'soil_moisture_0_to_100cm_mean': [lengas] * (n - 1) + [None]},
    }


class Balasan:
    def __init__(self, status_code, payload=None, text=''):
        self.status_code, self._payload, self.text = status_code, payload, text

    def json(self):
        return self._payload


class BiayaDanKunciTest(unittest.TestCase):
    def test_bobot_kuota(self):
        # Nilai yang diukur dari header X-RateLimit-Cost pada 6 Des 2026.
        self.assertEqual(cuaca.biaya(11, 6), 1.0)
        self.assertAlmostEqual(cuaca.biaya(365, 2), 5.214286, places=5)
        self.assertAlmostEqual(cuaca.biaya(2922, 2), 41.742857, places=5)
        self.assertEqual(cuaca.biaya(70, 2), 1.0)
        self.assertGreater(cuaca.biaya(71, 2), 1.0)

    def test_kunci_membulatkan_koordinat(self):
        self.assertEqual(cuaca.kunci(-7.27501, 109.67004, date(2022, 1, 1), date(2022, 2, 3)), '-7.2750,109.6700,2022-01-01,2022-02-03')


class ArsipTest(unittest.TestCase):
    def setUp(self):
        self.windows = [jendela(-7.275, 109.67, date(2021, 11, 1), 33), jendela(-2.52, 140.71, date(2022, 3, 5), 10)]

    def test_url_memuat_rentang_tiap_lokasi(self):
        url = cuaca.url_arsip(self.windows)
        self.assertIn('latitude=-7.275,-2.52', url)
        self.assertIn('longitude=109.67,140.71', url)
        self.assertIn('start_date=2021-11-01,2022-03-05', url)
        self.assertIn('end_date=2021-12-03,2022-03-14', url)
        self.assertIn('models=ecmwf_ifs', url)
        self.assertIn('timezone=auto', url)
        self.assertIn('daily=precipitation_sum,soil_moisture_0_to_100cm_mean', url)

    def test_baca_banyak_lokasi_dan_satu_lokasi(self):
        records = cuaca.baca_arsip([balasan_lokasi(w) for w in self.windows], self.windows, '2026-12-07T00:00:00+00:00')
        self.assertEqual([r['k'] for r in records], [cuaca.kunci(w['lat'], w['lon'], w['mulai'], w['selesai']) for w in self.windows])
        self.assertEqual(len(records[0]['p']), 33)
        self.assertEqual(records[1]['zona'], 'Asia/Jakarta')
        single = cuaca.baca_arsip(balasan_lokasi(self.windows[0]), self.windows[:1], 't')
        self.assertEqual(len(single), 1)

    def test_menolak_balasan_yang_tidak_cocok(self):
        with self.assertRaises(ValueError):
            cuaca.baca_arsip([balasan_lokasi(self.windows[0])], self.windows, 't')          # jumlah lokasi beda
        shifted = balasan_lokasi(jendela(-2.52, 140.71, date(2022, 3, 6), 10))
        with self.assertRaises(ValueError):
            cuaca.baca_arsip([balasan_lokasi(self.windows[0]), shifted], self.windows, 't')  # tanggal beda

    def test_gudang_menyimpan_dan_memuat_ulang(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'sub' / 'ifs.jsonl'
            gudang = cuaca.Gudang(path)
            self.assertEqual(len(gudang), 0)
            gudang.tambah(cuaca.baca_arsip([balasan_lokasi(w) for w in self.windows], self.windows, 't'))
            key = cuaca.kunci(-7.275, 109.67, date(2021, 11, 1), date(2021, 12, 3))
            self.assertIn(key, gudang)
            reloaded = cuaca.Gudang(path)
            self.assertEqual(len(reloaded), 2)
            series = reloaded.deret(key)
            self.assertEqual(series.mulai, date(2021, 11, 1))
            self.assertEqual(series.hujan[0], 1.5)
            self.assertTrue(np.isnan(series.lengas[-1]))      # None menjadi nan
            self.assertIsNone(reloaded.deret('tidak-ada'))

    def test_alasan_429(self):
        self.assertEqual(cuaca.alasan_429('{"reason":"Minutely API request limit exceeded. Please try again in one minute."}'), 'menit')
        self.assertEqual(cuaca.alasan_429('{"reason":"Hourly API request limit exceeded. Please try again in the next hour."}'), 'jam')
        self.assertEqual(cuaca.alasan_429('{"reason":"Daily API request limit exceeded. Please try again tomorrow."}'), 'hari')


class UnduhArsipTest(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.gudang = cuaca.Gudang(Path(self.folder.name) / 'ifs.jsonl')
        self.windows = [jendela(-7.0 - i / 100, 110.0, date(2020, 1, 1), 33) for i in range(10)]
        self.tidur = []

    def tearDown(self):
        self.folder.cleanup()

    def ambil_sukses(self, url):
        n = url.split('latitude=')[1].split('&')[0].count(',') + 1
        lats = url.split('latitude=')[1].split('&')[0].split(',')
        batch = [w for w in self.windows if str(round(w['lat'], 4)) in lats][:n]
        return Balasan(200, [balasan_lokasi(w) for w in batch])

    def unduh(self, ambil, anggaran=100):
        return cuaca.unduh_arsip(self.windows, self.gudang, anggaran, per_permintaan=4, log=lambda _: None, ambil=ambil, tidur=self.tidur.append)

    def test_semua_tersimpan_dan_tidak_diambil_ulang(self):
        stat = self.unduh(self.ambil_sukses)
        self.assertEqual((stat['perlu'], stat['tersimpan'], stat['berhenti']), (10, 10, 'selesai'))
        self.assertEqual(stat['biaya'], 10)
        self.assertEqual(len(self.gudang), 10)
        # Laju dijaga: tiap permintaan diikuti jeda sebanding dengan bobotnya.
        self.assertAlmostEqual(sum(self.tidur), 10 / 450 * 60)
        again = self.unduh(lambda url: self.fail('tidak boleh ada permintaan lagi'))
        self.assertEqual((again['perlu'], again['tersimpan']), (0, 0))

    def test_berhenti_saat_anggaran_habis(self):
        stat = self.unduh(self.ambil_sukses, anggaran=9)
        self.assertEqual(stat['berhenti'], 'anggaran')
        self.assertEqual(stat['tersimpan'], 8)      # dua permintaan berisi 4; yang ketiga akan melewati 9
        self.assertEqual(len(self.gudang), 8)

    def test_batas_jam_menghentikan_dengan_rapi(self):
        calls = []

        def ambil(url):
            calls.append(url)
            if len(calls) == 2:
                return Balasan(429, text='{"error":true,"reason":"Hourly API request limit exceeded."}')
            return self.ambil_sukses(url)

        stat = self.unduh(ambil)
        self.assertEqual(stat['berhenti'], 'batas kuota per jam')
        self.assertEqual(len(self.gudang), 4)

    def test_batas_menit_ditunggu_lalu_dilanjutkan(self):
        calls = []

        def ambil(url):
            calls.append(url)
            if len(calls) == 1:
                return Balasan(429, text='{"error":true,"reason":"Minutely API request limit exceeded."}')
            return self.ambil_sukses(url)

        stat = self.unduh(ambil)
        self.assertEqual(stat['berhenti'], 'selesai')
        self.assertIn(65, self.tidur)
        self.assertEqual(len(self.gudang), 10)

    def test_rentang_kembar_diminta_sekali(self):
        self.windows = self.windows[:2] * 3
        stat = self.unduh(self.ambil_sukses)
        self.assertEqual(stat['perlu'], 2)


class PowerTest(unittest.TestCase):
    def test_sel_imerg(self):
        self.assertEqual(cuaca.sel_imerg(-7.275, 109.67), (-7.25, 109.65))
        self.assertEqual(cuaca.sel_imerg(-7.299, 109.601), (-7.25, 109.65))
        self.assertEqual(cuaca.sel_imerg(-7.299, 109.599), (-7.25, 109.55))
        self.assertEqual(cuaca.sel_imerg(0.04, 100.0), (0.05, 100.05))
        self.assertEqual(cuaca.sel_imerg(-0.04, 99.99), (-0.05, 99.95))
        self.assertEqual(cuaca.sel_imerg(-7.3, 109.6), (-7.25, 109.65))      # tepat di batas sel

    def test_url(self):
        url = cuaca.url_power(-7.25, 109.65)
        self.assertIn('parameters=IMERG_PRECTOT,GWETROOT', url)
        self.assertIn('longitude=109.65&latitude=-7.25', url)
        self.assertIn('start=20161101&end=20251231', url)
        self.assertIn('time-standard=UTC', url)

    def test_baca_dan_simpan(self):
        payload = {'properties': {'parameter': {
            'IMERG_PRECTOT': {'20161101': 3.5, '20161102': -999.0, '20251231': 7.25, '20260101': 99.0},
            'GWETROOT': {'20161101': 0.81, '20161102': 0.8},
        }}}
        series = cuaca.baca_power(payload)
        n = (cuaca.POWER_SELESAI - cuaca.POWER_MULAI).days + 1
        self.assertEqual(len(series['IMERG_PRECTOT']), n)
        self.assertAlmostEqual(float(series['IMERG_PRECTOT'][0]), 3.5)
        self.assertTrue(np.isnan(series['IMERG_PRECTOT'][1]))        # −999 = kosong
        self.assertAlmostEqual(float(series['IMERG_PRECTOT'][-1]), 7.25)
        self.assertTrue(np.isnan(series['GWETROOT'][2]))             # hari yang tidak dibalas
        with tempfile.TemporaryDirectory() as folder:
            gudang = cuaca.GudangPower(Path(folder) / 'power')
            self.assertFalse(gudang.ada(-7.25, 109.65))
            self.assertIsNone(gudang.deret(-7.25, 109.65))
            gudang.simpan(-7.25, 109.65, series)
            self.assertTrue(gudang.ada(-7.25, 109.65))
            deret = gudang.deret(-7.25, 109.65)
            self.assertEqual(deret.mulai, cuaca.POWER_MULAI)
            self.assertAlmostEqual(deret.hujan[0], 3.5)
            self.assertAlmostEqual(deret.lengas[0], 0.81, places=5)


class PrakiraanTest(unittest.TestCase):
    def test_url(self):
        url = cuaca.url_prakiraan(-7.275, 109.67, date(2024, 3, 1), date(2024, 3, 3))
        self.assertIn('hourly=precipitation_previous_day1,precipitation_previous_day2', url)
        self.assertIn('models=ecmwf_ifs025,gfs_seamless,jma_seamless', url)
        self.assertIn('start_date=2024-03-01&end_date=2024-03-03', url)

    def test_jumlah_per_hari_lokal(self):
        mulai, selesai = date(2024, 3, 1), date(2024, 3, 3)
        times = [f'2024-03-0{d}T{h:02d}:00' for d in (1, 2, 3) for h in range(24)]
        day1 = [0.5] * 24 + [1.0] * 24 + [0.0] * 23 + [None]      # hari ketiga tidak lengkap
        payload = {'hourly': {'time': times, 'precipitation_previous_day1_ecmwf_ifs025': day1, 'precipitation_previous_day2_ecmwf_ifs025': [0.25] * 72}}
        record = cuaca.baca_prakiraan(payload, -7.275, 109.67, mulai, selesai, 't')
        self.assertEqual(record['ecmwf_ifs025|1'], [12.0, 24.0, None])
        self.assertEqual(record['ecmwf_ifs025|2'], [6.0, 6.0, 6.0])
        self.assertEqual(record['gfs_seamless|1'], [None, None, None])   # model yang tidak dibalas
        deret = cuaca.deret_prakiraan(record, 'ecmwf_ifs025', 1)
        self.assertEqual(deret.hujan[1], 24.0)
        self.assertTrue(np.isnan(deret.hujan[2]))
        self.assertEqual(deret.indeks(date(2024, 3, 2)), 1)


if __name__ == '__main__':
    unittest.main()
