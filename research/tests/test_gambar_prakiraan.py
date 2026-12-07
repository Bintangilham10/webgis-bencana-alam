"""Uji gambar hasil RQ-F dan RQ-H dan kode gambar bersamanya: dibangun dari tabel hasil
buatan, tanpa menghitung apa pun.

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import importlib.util
import json
import math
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

from sigap_riset import gambar_auc  # noqa: E402
from sigap_riset.gambar import TEMA  # noqa: E402

# Nama skrip diawali angka, jadi dimuat lewat importlib.
_spec = importlib.util.spec_from_file_location('gambar_prakiraan', RESEARCH / '15_gambar_prakiraan.py')
gambar_prakiraan = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gambar_prakiraan)

TERBITAN = (('12Z+2', '+46.3 jam'), ('00Z+2', '+34.3 jam'), ('12Z+1', '+22.3 jam'), ('00Z+1', '+10.3 jam'), ('12Z+0', '-1.7 jam'))
TERBITAN_H = (('12Z+2', '+53.3 jam'), ('00Z+2', '+41.3 jam'), ('12Z+1', '+29.3 jam'), ('00Z+1', '+17.3 jam'), ('12Z+0', '+5.3 jam'))


def titik(ax) -> list:
    return [line for line in ax.lines if line.get_marker() == 'o']


def selang(ax) -> list[tuple[float, float]]:
    """Ujung kiri dan kanan tiap garis selang di satu panel, dari baris teratas."""
    return [(float(seg[0][0]), float(seg[1][0])) for c in ax.collections for seg in c.get_segments()]


class GambarAucTest(unittest.TestCase):
    def test_jarak_terbit_dari_tabel(self):
        self.assertEqual(gambar_auc.jam_terbitan('+10.3 jam'), 10)
        self.assertEqual(gambar_auc.jam_terbitan('-1.7 jam'), -2)

    def test_nama_terbitan(self):
        teks = {'sebelum': '{jam} jam sebelum', 'sesudah': '{jam} jam setelah', 'utama': ' (utama)'}
        self.assertEqual(gambar_auc.label_terbitan('12Z+1', 22, teks), '22 jam sebelum')
        self.assertEqual(gambar_auc.label_terbitan('00Z+1', 10, teks), '10 jam sebelum (utama)')
        self.assertEqual(gambar_auc.label_terbitan('12Z+0', -2, teks), '2 jam setelah')
        self.assertEqual(gambar_auc.label_terbitan('12Z+1', 22, teks, utama='12Z+1'), '22 jam sebelum (utama)')

    def test_angka_sumbu_bawaan_tidak_berubah(self):
        # Batas yang dipakai gambar RQ-L2/L3 dan RQ-L4: tetap 0,5 sampai 0,8.
        for xlim in ((0.44, 0.90), (0.38, 0.90)):
            self.assertEqual(gambar_auc.sumbu_x(xlim), [0.5, 0.6, 0.7, 0.8])
        self.assertEqual(gambar_auc.sumbu_x((0.32, 0.90)), [0.4, 0.5, 0.6, 0.7, 0.8])
        self.assertEqual(gambar_auc.sumbu_x((0.38, 0.99)), [0.5, 0.6, 0.7, 0.8, 0.9])

    def test_batas_sumbu_memuat_semua_selang(self):
        bawaan = (0.38, 0.90)
        frame = pd.DataFrame({'bawah': [0.45, 0.55], 'atas': [0.60, 0.70]})
        self.assertEqual(gambar_auc.batas_x([frame], bawaan), bawaan)
        self.assertEqual(gambar_auc.batas_x([frame.iloc[0:0]], bawaan), bawaan)
        low, high = gambar_auc.batas_x([frame, pd.DataFrame({'bawah': [0.30], 'atas': [0.88]})], bawaan)
        self.assertAlmostEqual(low, 0.28)
        self.assertAlmostEqual(high, 0.96)


def tabel_f() -> pd.DataFrame:
    """Tabel hasil RQ-F buatan: enam skor pada terbitan utama dan lima waktu terbit."""
    rows = []
    for i, skor in enumerate(gambar_prakiraan.SUSUNAN_F.baris):
        nilai = 0.72 - i * 0.04
        rows.append({'bagian': 'auc', 'analisis': 'utama', 'terbitan': '00Z+1', 'skor': skor, 'nilai': nilai, 'bawah': nilai - 0.05, 'atas': nilai + 0.05,
                     'n_kasus': 69 if skor == 'cews' else 99})
    for name, jarak in TERBITAN:
        # Hanya pemicu yang digambar di panel waktu terbit; skor lain di tabel tidak ikut.
        for skor, nilai in ((gambar_prakiraan.PEMICU, 0.70), ('hujan_1hari', 9.0)):
            rows.append({'bagian': 'terbitan', 'analisis': jarak, 'terbitan': name, 'skor': skor, 'nilai': nilai, 'bawah': nilai - 0.08, 'atas': nilai + 0.08, 'n_kasus': 99})
    rows.append({'bagian': 'sensitivitas', 'analisis': 'jendela 1 hari', 'terbitan': '00Z+1', 'skor': gambar_prakiraan.PEMICU, 'nilai': 9, 'bawah': 9, 'atas': 9, 'n_kasus': 1})
    return pd.DataFrame(rows)


class GambarFTest(unittest.TestCase):
    def tearDown(self):
        matplotlib.pyplot.close('all')

    def test_dua_panel_bersusun(self):
        fig = gambar_prakiraan.gambar_f(tabel_f(), 'id')
        atas, bawah = fig.axes
        teks = gambar_prakiraan.TEKS_F['id']
        self.assertEqual([t.get_text() for t in atas.get_yticklabels()], [teks['baris'][s] for s in gambar_prakiraan.SUSUNAN_F.baris])
        self.assertEqual([t.get_text() for t in bawah.get_yticklabels()],
                         ['46 jam sebelum jendela', '34 jam sebelum jendela', '22 jam sebelum jendela', '10 jam sebelum jendela (utama)', '2 jam setelah jendela mulai'])
        self.assertEqual(atas.get_title(loc='left'), 'Prakiraan yang tersedia 10 jam sebelum jendela (n = 99 kasus)')
        self.assertEqual(atas.get_xlim(), bawah.get_xlim())
        # Satu titik per baris; nilai 9 dari skor lain dan dari bagian lain tidak ikut digambar.
        self.assertEqual((len(titik(atas)), len(titik(bawah))), (6, 5))
        self.assertLessEqual(max(dot.get_xdata()[0] for ax in (atas, bawah) for dot in titik(ax)), 0.9)
        self.assertTrue(any('69 kasus' in t.get_text() for t in fig.texts))
        self.assertTrue(any('tidak dilatih ulang' in t.get_text() for t in fig.texts))

    def test_warna_dan_angka(self):
        for tema in ('terang', 'gelap'):
            warna = TEMA[tema]
            fig = gambar_prakiraan.gambar_f(tabel_f(), 'en', tema)
            atas, bawah = fig.axes
            # Atas: hanya pemicu yang beraksen. Bawah: semua barisnya pemicu.
            self.assertEqual([d.get_color() for d in titik(atas)], [warna['aksen']] + [warna['abu']] * 5)
            self.assertEqual([d.get_color() for d in titik(bawah)], [warna['aksen']] * 5)
            self.assertEqual(matplotlib.colors.to_hex(fig.get_facecolor()), warna['latar'])
        # Angka hanya pada pemicu, calon aturan, dan aturan yang berjalan.
        self.assertEqual([t.get_text() for t in atas.texts], ['0.720', '0.600', '0.560'])
        self.assertEqual([t.get_text() for t in bawah.texts], ['0.700'] * 3)
        self.assertEqual([t.get_text() for t in bawah.get_yticklabels()][-2:], ['10 hours before the window (main)', '2 hours into the window'])
        self.assertIn('0,720', [t.get_text() for t in gambar_prakiraan.gambar_f(tabel_f(), 'id').axes[0].texts])

    def test_sumbu_melebar_bila_selang_keluar(self):
        table = tabel_f()
        self.assertEqual(gambar_prakiraan.gambar_f(table, 'id').axes[0].get_xlim(), (0.38, 0.90))
        table.loc[(table['bagian'] == 'auc') & (table['skor'] == 'cews'), 'bawah'] = 0.30
        low, high = gambar_prakiraan.gambar_f(table, 'id').axes[0].get_xlim()
        self.assertAlmostEqual(low, 0.28)
        self.assertEqual(high, 0.90)

    def test_tabel_tanpa_baris_tetap_tergambar(self):
        fig = gambar_prakiraan.gambar_f(tabel_f().iloc[0:0], 'id')
        self.assertEqual([len(titik(ax)) for ax in fig.axes], [0, 0])


def baris_buatan(bagian: str, analisis: str, terbitan: str, ukuran: str, skor: str, nilai: float, hari: float = 0.05, stasiun: float = 0.08, n_hari: int = 1175) -> dict:
    return {'bagian': bagian, 'analisis': analisis, 'terbitan': terbitan, 'ukuran': ukuran, 'skor': skor, 'nilai': nilai,
            'bawah_hari': nilai - hari, 'atas_hari': nilai + hari, 'bawah_stasiun': nilai - stasiun, 'atas_stasiun': nilai + stasiun / 2,
            'n_kejadian': 46, 'n_hari_stasiun': n_hari}


def tabel_h() -> pd.DataFrame:
    """Tabel hasil RQ-H buatan: enam skor pada terbitan utama, lima waktu terbit, dan
    baris ukuran lain yang tidak boleh ikut digambar."""
    rows = []
    for i, skor in enumerate(gambar_prakiraan.SUSUNAN_H.baris):
        rows.append(baris_buatan('utama', 'utama', '00Z+1', 'auc_stasiun', skor, 0.72 - i * 0.04, n_hari=1119 if skor == 'cews' else 1175))
        rows.append(baris_buatan('utama', 'utama', '00Z+1', 'auc_gabungan', skor, 9.0))
    rows.append(baris_buatan('utama', 'utama', '00Z+1', 'auc_stasiun@20', gambar_prakiraan.HUJAN, 9.0))
    rows.append(baris_buatan('utama', 'utama', '00Z+1', 'pod', 'berjalan', 9.0))
    for name, jarak in TERBITAN_H:
        rows.append(baris_buatan('terbitan', jarak, name, 'auc_stasiun', gambar_prakiraan.HUJAN, 0.70))
        rows.append(baris_buatan('terbitan', jarak, name, 'auc_stasiun', 'level', 9.0))
    rows.append(baris_buatan('sensitivitas', 'pulau Sumatra', '00Z+1', 'auc_stasiun', gambar_prakiraan.HUJAN, 9.0))
    return pd.DataFrame(rows)


class GambarHTest(unittest.TestCase):
    def tearDown(self):
        matplotlib.pyplot.close('all')

    def test_dua_panel_bersusun(self):
        fig = gambar_prakiraan.gambar_h(tabel_h(), 'id')
        atas, bawah = fig.axes
        teks = gambar_prakiraan.TEKS_H['id']
        self.assertEqual([t.get_text() for t in atas.get_yticklabels()], [teks['baris'][s] for s in gambar_prakiraan.SUSUNAN_H.baris])
        self.assertEqual([t.get_text() for t in bawah.get_yticklabels()],
                         ['53 jam sebelum hari hujan', '41 jam sebelum hari hujan', '29 jam sebelum hari hujan', '17 jam sebelum hari hujan (utama)', '5 jam sebelum hari hujan'])
        self.assertEqual(atas.get_title(loc='left'), 'Prakiraan yang tersedia 17 jam sebelum hari hujan (n = 46 kejadian)')
        # Hanya AUC di dalam stasiun: nilai 9 dari ukuran lain, skor lain, dan bagian lain tidak ikut.
        self.assertEqual((len(titik(atas)), len(titik(bawah))), (6, 5))
        self.assertLessEqual(max(dot.get_xdata()[0] for ax in (atas, bawah) for dot in titik(ax)), 0.9)
        note = [t.get_text() for t in fig.texts][-1]
        self.assertIn('1.175 hari-stasiun', note)
        self.assertIn('1.119 hari-stasiun', note)

    def test_garis_adalah_gabungan_kedua_selang(self):
        fig = gambar_prakiraan.gambar_h(tabel_h(), 'id')
        left, right = selang(fig.axes[0])[0]
        # Batas bawah dari bootstrap per stasiun (lebih rendah), batas atas dari bootstrap per hari (lebih tinggi).
        self.assertAlmostEqual(left, 0.72 - 0.08)
        self.assertAlmostEqual(right, 0.72 + 0.05)
        skor, terbitan = gambar_prakiraan.baris_h(tabel_h())
        self.assertEqual(sorted(skor.index), sorted(gambar_prakiraan.SUSUNAN_H.baris))
        self.assertEqual(list(terbitan.index), [name for name, _ in TERBITAN_H])

    def test_warna_angka_dan_bahasa(self):
        for tema in ('terang', 'gelap'):
            warna = TEMA[tema]
            fig = gambar_prakiraan.gambar_h(tabel_h(), 'en', tema)
            atas, bawah = fig.axes
            self.assertEqual([d.get_color() for d in titik(atas)], [warna['aksen']] + [warna['abu']] * 5)
            self.assertEqual([d.get_color() for d in titik(bawah)], [warna['aksen']] * 5)
            self.assertEqual(matplotlib.colors.to_hex(fig.get_facecolor()), warna['latar'])
        # Angka pada prakiraan hujan tertinggi, indikasi aplikasi, dan peringatan BMKG.
        self.assertEqual([t.get_text() for t in atas.texts], ['0.720', '0.560', '0.520'])
        self.assertEqual(atas.get_title(loc='left'), 'Forecast available 17 hours before the rain day (n = 46 events)')
        self.assertIn('1,175 station-days', [t.get_text() for t in fig.texts][-1])

    def test_tabel_tanpa_baris_tetap_tergambar(self):
        fig = gambar_prakiraan.gambar_h(tabel_h().iloc[0:0], 'id')
        self.assertEqual([len(titik(ax)) for ax in fig.axes], [0, 0])


def sampel_h() -> pd.DataFrame:
    """Hari-stasiun buatan, 198 di antaranya punya prakiraan: hujan terukur >= 50 mm pada 10
    (5,1%), prakiraan >= 50 mm pada 4 (2,0%), dan prakiraan >= 45 mm pada 10 (5,1%)."""
    mm = [60.0] * 10 + [10.0] * 190
    prakiraan = [55.0] * 4 + [45.0] * 6 + [5.0] * 188 + [math.nan] * 2
    return pd.DataFrame({'wmo': [f'9600{i % 4}' for i in range(200)], 'kode': '11.01', 'mm': mm, 'hujan_maks': prakiraan})


class GambarFrekuensiTest(unittest.TestCase):
    def tearDown(self):
        matplotlib.pyplot.close('all')

    def test_bagian_yang_sekurangnya_sebesar_tiap_nilai(self):
        share = gambar_prakiraan.frekuensi([0, 10, 20, 30], np.array([0, 10, 25, 40]))
        np.testing.assert_allclose(share[:3], [1.0, 0.75, 0.25])
        self.assertTrue(math.isnan(share[3]))        # tidak ada nilai sebesar itu: garisnya berhenti

    def test_dua_garis_dan_tiga_titik_berangka(self):
        fig = gambar_prakiraan.gambar_h_frekuensi(sampel_h(), 45.0, 'id')
        ax = fig.axes[0]
        teks = gambar_prakiraan.TEKS_FREKUENSI['id']
        self.assertEqual([t.get_text() for t in ax.get_legend().get_texts()], [teks['garis']['mm'], teks['garis'][gambar_prakiraan.HUJAN]])
        self.assertEqual([t.get_text() for t in ax.texts], ['Terukur ≥ 50 mm: 5,1%', 'Prakiraan ≥ 50 mm: 2,0%', 'Prakiraan ≥ 45 mm: 5,1%'])
        dots = titik(ax)
        self.assertEqual([(float(d.get_xdata()[0]), round(float(d.get_ydata()[0]), 4)) for d in dots], [(50.0, 0.0505), (50.0, 0.0202), (45.0, 0.0505)])
        self.assertEqual(ax.get_yscale(), 'log')
        self.assertEqual([t.get_text() for t in ax.get_yticklabels()], ['0,1%', '1%', '10%', '100%'])
        texts = [t.get_text() for t in fig.texts]
        self.assertTrue(any('198 hari-stasiun di 4 stasiun' in t for t in texts))     # baris tanpa prakiraan tidak dihitung
        self.assertIn('Ambang setara 45,0 mm', texts[-1])

    def test_warna_dan_bahasa(self):
        for tema in ('terang', 'gelap'):
            warna = TEMA[tema]
            fig = gambar_prakiraan.gambar_h_frekuensi(sampel_h(), 37.5, 'en', tema)
            ax = fig.axes[0]
            # Terukur abu-abu, prakiraan beraksen; titik mengikuti garisnya.
            self.assertEqual([d.get_color() for d in titik(ax)], [warna['abu'], warna['aksen'], warna['aksen']])
            self.assertEqual(matplotlib.colors.to_hex(fig.get_facecolor()), warna['latar'])
        self.assertEqual([t.get_text() for t in ax.texts], ['Measured ≥ 50 mm: 5.1%', 'Forecast ≥ 50 mm: 2.0%', 'Forecast ≥ 37.5 mm: 5.1%'])
        self.assertIn('Matched threshold 37.5 mm', [t.get_text() for t in fig.texts][-1])

    def test_tanpa_data_tetap_tergambar(self):
        fig = gambar_prakiraan.gambar_h_frekuensi(sampel_h().iloc[0:0], 37.5, 'id')
        self.assertEqual(len(titik(fig.axes[0])), 0)


class MainTest(unittest.TestCase):
    def tearDown(self):
        matplotlib.pyplot.close('all')

    def jalankan(self, folder: Path, rq: str) -> None:
        with mock.patch.object(gambar_prakiraan, 'RESULTS', folder), mock.patch.object(gambar_auc, 'RESULTS', folder), \
                mock.patch.object(sys, 'argv', ['15_gambar_prakiraan.py', '--rq', rq]), mock.patch('builtins.print'):
            gambar_prakiraan.main()

    def test_tiga_berkas_per_gambar(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            tabel_f().to_csv(folder / 'rq_f_ringkasan.csv', index=False)
            tabel_h().to_csv(folder / 'rq_h_ringkasan.csv', index=False)
            sampel_h().to_csv(folder / 'rq_h_hari_stasiun.csv', index=False)
            (folder / 'rq_h_ambang.json').write_text(json.dumps({'ambang_mm': 45.0}), encoding='utf-8')
            self.jalankan(folder, 'f')
            self.jalankan(folder, 'h')
            names = sorted(path.name for path in folder.glob('*.png'))
        self.assertEqual(names, [
            'rq_f_auc.png', 'rq_f_auc_en.png', 'rq_f_auc_en_gelap.png', 'rq_h_auc.png', 'rq_h_auc_en.png', 'rq_h_auc_en_gelap.png',
            'rq_h_frekuensi.png', 'rq_h_frekuensi_en.png', 'rq_h_frekuensi_en_gelap.png',
        ])

    def test_berhenti_bila_hasil_belum_ada(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(SystemExit) as stop:
                self.jalankan(Path(tmp), 'f')
        self.assertIn('rq_f_ringkasan.csv belum ada', str(stop.exception))


if __name__ == '__main__':
    unittest.main()
