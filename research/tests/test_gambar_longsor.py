"""Uji gambar hasil RQ-L2/L3: dibangun dari tabel hasil buatan, tanpa menghitung apa pun.

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import importlib.util
import sys
import unittest
from pathlib import Path

import matplotlib
import pandas as pd

RESEARCH = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RESEARCH))
matplotlib.use('Agg')

# Nama skrip diawali angka, jadi dimuat lewat importlib.
_spec = importlib.util.spec_from_file_location('gambar_longsor', RESEARCH / '07_gambar_longsor.py')
gambar_longsor = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gambar_longsor)


def tabel(sumber: str = 'ifs') -> pd.DataFrame:
    rows = []
    for kontrol, n in (('sebulan', 294), ('bulan lain', 280)):
        for i, skor in enumerate(gambar_longsor.BARIS):
            nilai = 0.5 if (skor == 'skor_potensi' and kontrol == 'sebulan') else 0.72 - i * 0.02
            lebar = 0 if nilai == 0.5 else 0.04
            rows.append({'bagian': 'auc', 'sumber': sumber, 'analisis': 'utama', 'skor': skor, 'kontrol': kontrol,
                         'n_kasus': n, 'nilai': nilai, 'bawah': nilai - lebar, 'atas': nilai + lebar})
    # Baris yang tidak boleh ikut digambar: bagian lain dan sumber lain.
    rows.append({'bagian': 'selisih', 'sumber': sumber, 'analisis': 'utama', 'skor': 'skor_sigap', 'kontrol': 'sebulan', 'n_kasus': 1, 'nilai': 9, 'bawah': 9, 'atas': 9})
    rows.append({'bagian': 'auc', 'sumber': 'lain', 'analisis': 'utama', 'skor': 'skor_sigap', 'kontrol': 'sebulan', 'n_kasus': 1, 'nilai': 9, 'bawah': 9, 'atas': 9})
    return pd.DataFrame(rows)


class GambarTest(unittest.TestCase):
    def tearDown(self):
        matplotlib.pyplot.close('all')

    def test_dua_panel_dengan_semua_baris(self):
        fig = gambar_longsor.gambar(tabel(), 'id')
        left, right = fig.axes
        self.assertEqual([t.get_text() for t in left.get_yticklabels()], [gambar_longsor.TEKS['id']['baris'][s] for s in gambar_longsor.BARIS])
        self.assertIn('n = 294 kasus', left.get_title(loc='left'))
        self.assertIn('n = 280 kasus', right.get_title(loc='left'))
        # Satu titik per baris di tiap panel; potensi PVMBG di panel kiri tanpa garis selang.
        self.assertEqual(len(left.lines) - 1, len(gambar_longsor.BARIS))       # dikurangi garis acuan 0,5
        self.assertEqual(sum(len(c.get_segments()) for c in left.collections), len(gambar_longsor.BARIS) - 1)
        self.assertEqual(sum(len(c.get_segments()) for c in right.collections), len(gambar_longsor.BARIS))
        self.assertLessEqual(max(line.get_xdata()[0] for line in left.lines), 0.9)   # nilai 9 dari baris lain tidak ikut

    def test_angka_hanya_pada_baris_hipotesis_dan_memakai_koma(self):
        fig = gambar_longsor.gambar(tabel(), 'id')
        labels = [t.get_text() for t in fig.axes[0].texts]
        self.assertEqual(len(labels), len(gambar_longsor.BERANGKA))
        self.assertIn('0,720', labels)
        self.assertIn('0,500', labels)
        english = [t.get_text() for t in gambar_longsor.gambar(tabel(), 'en').axes[0].texts]
        self.assertIn('0.720', english)

    def test_warna_aksen_hanya_untuk_sigap_dan_tema_gelap_memakai_latarnya(self):
        for tema in ('terang', 'gelap'):
            warna = gambar_longsor.TEMA[tema]
            fig = gambar_longsor.gambar(tabel(), 'en', tema=tema)
            dots = [line for line in fig.axes[0].lines if line.get_marker() == 'o']
            self.assertEqual([d.get_color() for d in dots], [warna['aksen']] + [warna['abu']] * (len(gambar_longsor.BARIS) - 1))
            self.assertEqual(matplotlib.colors.to_hex(fig.get_facecolor()), warna['latar'])

    def test_sumber_hujan_disebut_di_keterangan(self):
        fig = gambar_longsor.gambar(tabel('imerg'), 'en', sumber='imerg')
        self.assertTrue(any('GPM IMERG' in t.get_text() for t in fig.texts))
        fig = gambar_longsor.gambar(tabel(), 'id')
        self.assertTrue(any('arsip ECMWF IFS' in t.get_text() for t in fig.texts))


if __name__ == '__main__':
    unittest.main()
