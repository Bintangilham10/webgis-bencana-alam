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


def tabel_l4() -> pd.DataFrame:
    """Tabel hasil RQ-L4 buatan: lima skor pada terbitan utama dan lima waktu terbit."""
    rows = []
    for i, skor in enumerate(gambar_longsor.BARIS_L4):
        nilai = 0.72 - i * 0.06
        rows.append({'bagian': 'auc', 'analisis': 'utama', 'terbitan': '00Z+1', 'skor': skor, 'nilai': nilai, 'bawah': nilai - 0.05, 'atas': nilai + 0.05,
                     'n_kasus': 74 if skor == 'cews' else 101})
    for name, jarak in (('12Z+2', '+46.3 jam'), ('00Z+2', '+34.3 jam'), ('12Z+1', '+22.3 jam'), ('00Z+1', '+10.3 jam'), ('12Z+0', '-1.7 jam')):
        # Hanya pemicu yang digambar di panel waktu terbit; skor lain di tabel tidak ikut.
        for skor, nilai in ((gambar_longsor.PEMICU_L4, 0.70), ('hujan_1hari', 9.0)):
            rows.append({'bagian': 'terbitan', 'analisis': jarak, 'terbitan': name, 'skor': skor, 'nilai': nilai, 'bawah': nilai - 0.08, 'atas': nilai + 0.08, 'n_kasus': 101})
    rows.append({'bagian': 'sensitivitas', 'analisis': 'jendela 1 hari', 'terbitan': '00Z+1', 'skor': gambar_longsor.PEMICU_L4, 'nilai': 9, 'bawah': 9, 'atas': 9, 'n_kasus': 1})
    return pd.DataFrame(rows)


class GambarL4Test(unittest.TestCase):
    def tearDown(self):
        matplotlib.pyplot.close('all')

    def titik(self, ax) -> list:
        return [line for line in ax.lines if line.get_marker() == 'o']

    def test_dua_panel_bersusun_pada_sumbu_yang_sama(self):
        fig = gambar_longsor.gambar_l4(tabel_l4(), 'id')
        atas, bawah = fig.axes
        teks = gambar_longsor.TEKS_L4['id']
        self.assertEqual([t.get_text() for t in atas.get_yticklabels()], [teks['baris'][s] for s in gambar_longsor.BARIS_L4])
        self.assertEqual([t.get_text() for t in bawah.get_yticklabels()],
                         ['46 jam sebelum jendela', '34 jam sebelum jendela', '22 jam sebelum jendela', '10 jam sebelum jendela (utama)', '2 jam setelah jendela mulai'])
        self.assertEqual(atas.get_title(loc='left'), 'Prakiraan yang tersedia 10 jam sebelum jendela (n = 101 kasus)')
        self.assertEqual(atas.get_xlim(), bawah.get_xlim())
        self.assertEqual(atas.get_xlabel(), '')
        self.assertEqual(bawah.get_xlabel(), 'AUC')
        # Satu titik per baris; nilai 9 dari skor lain dan dari bagian lain tidak ikut digambar.
        self.assertEqual((len(self.titik(atas)), len(self.titik(bawah))), (5, 5))
        self.assertLessEqual(max(dot.get_xdata()[0] for ax in (atas, bawah) for dot in self.titik(ax)), 0.9)
        self.assertTrue(any('74 kasus' in t.get_text() for t in fig.texts))

    def test_warna_dan_angka(self):
        for tema in ('terang', 'gelap'):
            warna = gambar_longsor.TEMA[tema]
            fig = gambar_longsor.gambar_l4(tabel_l4(), 'en', tema)
            atas, bawah = fig.axes
            # Atas: hanya pemicu SIGAP-L yang beraksen. Bawah: semua barisnya pemicu.
            self.assertEqual([d.get_color() for d in self.titik(atas)], [warna['aksen']] + [warna['abu']] * 4)
            self.assertEqual([d.get_color() for d in self.titik(bawah)], [warna['aksen']] * 5)
            self.assertEqual(matplotlib.colors.to_hex(fig.get_facecolor()), warna['latar'])
        self.assertEqual([t.get_text() for t in atas.texts], ['0.720', '0.600', '0.540'])           # pemicu, v1.0, v0.2; hujan 1 hari dan CEWS tanpa angka
        self.assertEqual([t.get_text() for t in bawah.texts], ['0.700'] * 3)                        # paling awal, utama, paling akhir
        self.assertEqual([t.get_text() for t in bawah.get_yticklabels()][-2:], ['10 hours before the window (main)', '2 hours into the window'])
        indonesia = gambar_longsor.gambar_l4(tabel_l4(), 'id').axes[0]
        self.assertIn('0,720', [t.get_text() for t in indonesia.texts])

    def test_jarak_terbit_dari_tabel(self):
        self.assertEqual(gambar_longsor.jam_terbitan('+10.3 jam'), 10)
        self.assertEqual(gambar_longsor.jam_terbitan('-1.7 jam'), -2)
        self.assertEqual(gambar_longsor.label_terbitan('12Z+1', 22, gambar_longsor.TEKS_L4['en']), '22 hours before the window')

    def test_tabel_tanpa_baris_tetap_tergambar(self):
        fig = gambar_longsor.gambar_l4(tabel_l4().iloc[0:0], 'id')
        self.assertEqual([len(self.titik(ax)) for ax in fig.axes], [0, 0])


if __name__ == '__main__':
    unittest.main()
