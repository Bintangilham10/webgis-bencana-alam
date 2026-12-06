"""Uji peta sebaran kejadian (13_peta_longsor.py) dengan titik dan batas buatan, tanpa
database.

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import matplotlib
import numpy as np
import pandas as pd

RESEARCH = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RESEARCH))
matplotlib.use('Agg')

from sigap_riset import longsor  # noqa: E402

# Nama skrip diawali angka, jadi dimuat lewat importlib.
_spec = importlib.util.spec_from_file_location('peta_longsor', RESEARCH / '13_peta_longsor.py')
peta_longsor = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(peta_longsor)

BATAS = [np.array([[105.0, -6.0], [115.0, -6.0], [115.0, -8.5], [105.0, -8.5], [105.0, -6.0]]),
         np.array([[95.0, 5.0], [98.0, 5.0], [98.0, 2.0], [95.0, 5.0]])]


def titik() -> dict:
    return {
        'pengembangan': pd.DataFrame({'lon': np.linspace(106, 114, 1345), 'lat': -7.0, 'n': 1}),
        'uji': pd.DataFrame({'lon': [107.0, 108.0, 110.5], 'lat': [-7.1, -7.2, -7.6], 'n': 1}),
        'berita': pd.DataFrame({'lon': [107.0, 96.8], 'lat': [-6.9, 4.5], 'n': [5, 1]}),
    }


class PetaTest(unittest.TestCase):
    def tearDown(self):
        matplotlib.pyplot.close('all')

    def titik_di(self, ax):
        """Kumpulan titik data di sebuah panel (yang terbanyak titiknya)."""
        return max((c for c in ax.collections if isinstance(c, matplotlib.collections.PathCollection)), key=lambda c: len(c.get_offsets()))

    def test_tiga_peta_dengan_cakupan_sama(self):
        fig = peta_longsor.peta(titik(), BATAS, 'id')
        self.assertEqual(len(fig.axes), 3)
        for ax in fig.axes:
            self.assertEqual(ax.get_xlim(), peta_longsor.BUJUR)
            self.assertEqual(ax.get_ylim(), peta_longsor.LINTANG)
            self.assertEqual(ax.get_aspect(), 1.0)
        self.assertEqual([len(self.titik_di(ax).get_offsets()) for ax in fig.axes], [1345, 3, 2])
        self.assertEqual(fig.axes[0].get_title(loc='left'), 'Menaksir model: 1.345 kejadian, Februari 2017–2021')
        self.assertEqual(fig.axes[1].get_title(loc='left'), 'Menguji model: 3 kejadian, 2022–2025')
        self.assertEqual(fig.axes[2].get_title(loc='left'), 'Memeriksa prakiraan: 6 episode berita di 2 kab/kota, Oktober–November 2026')
        # Label bujur hanya di peta terbawah; label lintang di semuanya.
        bujur = [[t.get_text() for t in ax.get_xticklabels()] for ax in fig.axes]
        self.assertEqual(bujur, [[''] * 5, [''] * 5, ['100° BT', '110° BT', '120° BT', '130° BT', '140° BT']])
        self.assertEqual([t.get_text() for t in fig.axes[0].get_yticklabels()], ['5° LU', '0°', '5° LS', '10° LS'])

    def test_ukuran_titik_legenda_dan_skala(self):
        for tema in ('terang', 'gelap'):
            warna = peta_longsor.TEMA[tema]
            fig = peta_longsor.peta(titik(), BATAS, 'en', tema)
            atas, _, bawah = fig.axes
            self.assertEqual(matplotlib.colors.to_hex(fig.get_facecolor()), warna['latar'])
            self.assertEqual(matplotlib.colors.to_hex(self.titik_di(atas).get_facecolor()[0]), warna['aksen'])
        # Peta ketiga: luas titik sebanding dengan jumlah episode.
        self.assertEqual(list(self.titik_di(bawah).get_sizes()), [5 * peta_longsor.LUAS_EPISODE, 1 * peta_longsor.LUAS_EPISODE])
        self.assertEqual(set(self.titik_di(atas).get_sizes()), {peta_longsor.LUAS_TITIK})
        labels = [t.get_text() for t in bawah.texts]
        self.assertEqual(labels, ['1', '3', '5', 'episodes', '500 km'])
        self.assertEqual([t.get_text() for t in atas.texts], [])
        self.assertEqual(fig.axes[0].get_title(loc='left'), 'Building the model: 1,345 landslides, February 2017–2021')
        # Batang skala: 500 km di khatulistiwa.
        bar = bawah.lines[0].get_xdata()
        self.assertAlmostEqual(bar[1] - bar[0], 500 / 111.32, places=6)

    def test_label_derajat(self):
        en, indo = peta_longsor.TEKS['en'], peta_longsor.TEKS['id']
        self.assertEqual([peta_longsor.label_derajat(v, 'lintang', en) for v in (5, 0, -10)], ['5°N', '0°', '10°S'])
        self.assertEqual(peta_longsor.label_derajat(120, 'bujur', en), '120°E')
        self.assertEqual(peta_longsor.label_derajat(-5, 'lintang', indo), '5° LS')


class BatasTest(unittest.TestCase):
    def test_cincin_luar_saja(self):
        polygon = {'type': 'Polygon', 'coordinates': [[[0, 0], [1, 0], [1, 1], [0, 0]], [[0.2, 0.1], [0.3, 0.1], [0.3, 0.2], [0.2, 0.1]]]}
        multi = {'type': 'MultiPolygon', 'coordinates': [polygon['coordinates'], [[[5, 5], [6, 5], [6, 6], [5, 5]]]]}
        self.assertEqual(peta_longsor._cincin(polygon), [polygon['coordinates'][0]])
        self.assertEqual(peta_longsor._cincin(multi), [polygon['coordinates'][0], [[5, 5], [6, 5], [6, 6], [5, 5]]])
        self.assertEqual(peta_longsor._cincin({'type': 'Point', 'coordinates': [0, 0]}), [])

    def test_cache_dipakai_dan_database_hanya_bila_perlu(self):
        with tempfile.TemporaryDirectory() as tmp:
            cache = Path(tmp) / 'peta' / 'provinsi.json'
            rows = [(json.dumps({'type': 'Polygon', 'coordinates': [[[0, 0], [1, 0], [1, 1], [0, 0]]]}),),
                    (json.dumps({'type': 'MultiPolygon', 'coordinates': [[[[5, 5], [6, 5], [5, 5]]], [[[7, 7], [8, 7], [8, 8], [7, 7]]]]}),)]
            conn = mock.MagicMock()
            conn.__enter__.return_value.execute.return_value.fetchall.return_value = rows
            with mock.patch('sigap_riset.db.connect', return_value=conn) as connect:
                first = peta_longsor.garis_provinsi(cache)
                second = peta_longsor.garis_provinsi(cache)
            self.assertEqual(connect.call_count, 1)                      # jalan kedua membaca cache
            self.assertEqual([len(ring) for ring in first], [4, 4])       # cincin bertitik kurang dari 4 dibuang
            self.assertTrue(all(np.array_equal(a, b) for a, b in zip(first, second)))
            self.assertTrue(cache.exists())


class TitikTest(unittest.TestCase):
    def test_titik_tiap_panel(self):
        sets = pd.DataFrame({
            'kasus_id': ['a', 'a', 'b', 'c', 'd', 'e'],
            'jenis': ['kasus', 'kontrol_bulan', 'kasus', 'kasus', 'kasus', 'kasus'],
            'himpunan': ['pengembangan', 'pengembangan', 'pengembangan', 'uji', 'uji', 'uji'],
            'lon': [107.0, 107.0, 108.0, 109.0, 110.0, 111.0], 'lat': [-7.0, -7.0, -7.1, -7.2, -7.3, -7.4],
        })
        cases = pd.DataFrame({'id': ['a', 'b', 'c', 'd', 'e'], 'presisi_tanggal': ['hari', 'hari', 'hari', 'bulan', 'hari']})
        wilayah = [{'kode': '32.01', 'lon': 106.8, 'lat': -6.6}, {'kode': '32.71', 'lon': 106.79, 'lat': -6.59}, {'kode': '13.06', 'lon': 100.1, 'lat': -0.25}]
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            (folder / 'gempa.csv').write_text('kasus_id\nb\n', encoding='utf-8')
            (folder / 'rq_l4_kejadian.csv').write_text('id,satuan\nx,32.01+32.71\ny,32.01+32.71\nz,13.06\n', encoding='utf-8')
            with mock.patch.object(longsor, 'muat_himpunan', return_value=sets), mock.patch.object(longsor, 'muat_kasus', return_value=cases), \
                    mock.patch.object(longsor, 'KASUS_GEMPA', folder / 'gempa.csv'), mock.patch.object(peta_longsor, 'RESULTS', folder), \
                    mock.patch.object(peta_longsor.berita, 'muat_wilayah', return_value=wilayah):
                points = peta_longsor.titik_kejadian()
        self.assertEqual(points['pengembangan'][['lon', 'lat', 'n']].values.tolist(), [[107.0, -7.0, 1]])        # b bertanda gempa
        self.assertEqual(points['uji']['lon'].tolist(), [109.0, 111.0])                                          # d berpresisi bulan
        berita = points['berita'].sort_values('lon').reset_index(drop=True)
        self.assertEqual(berita.values.tolist(), [[100.1, -0.25, 1], [106.8, -6.6, 2]])                          # satuan gabungan di titik kabupatennya


if __name__ == '__main__':
    unittest.main()
