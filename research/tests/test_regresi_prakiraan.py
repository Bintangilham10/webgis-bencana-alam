"""Uji regresi skrip 08 dengan arsip yang sebenarnya: seluruh analisis bagian A RQ-L4 dan
RQ-F dihitung ulang dari arsip perekam pada commit yang dipakai waktu itu, lalu
dibandingkan dengan hasil yang sudah dikomit di results/. Yang dijaga: perubahan kode
(misalnya pembanding tambahan protokol versi 1.1) tidak menggeser satu angka pun dari
hasil Oktober-November 2026, tidak menambah baris, dan tidak mengubah tabel per kasus.

Butuh beberapa menit dan objek git branch `arsip-data`, jadi hanya berjalan bila diminta:

    $env:SIGAP_UJI_ARSIP = '1'
    research/.venv/Scripts/python -m unittest research.tests.test_regresi_prakiraan

Arsip disalin ke folder sementara; research/data/arsip/ dan results/ tidak disentuh.
"""

import importlib.util
import io
import os
import subprocess
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np
import pandas as pd

RESEARCH = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RESEARCH))

from sigap_riset import berita, cews, ensemble  # noqa: E402

_spec = importlib.util.spec_from_file_location('verifikasi_prakiraan', RESEARCH / '08_verifikasi_prakiraan.py')
v = sys.modules.get('verifikasi_prakiraan')
if v is None:
    v = importlib.util.module_from_spec(_spec)
    sys.modules['verifikasi_prakiraan'] = v
    _spec.loader.exec_module(v)

FOLDER = ('sigap-indikasi', 'bmkg-cews', 'berita-longsor', 'open-meteo-ens')


def _git(*args: str, text: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(['git', *args], cwd=RESEARCH.parent, capture_output=True, text=text)


@unittest.skipUnless(os.environ.get('SIGAP_UJI_ARSIP') == '1', 'uji regresi dengan arsip asli: setel SIGAP_UJI_ARSIP=1 (beberapa menit)')
class RegresiBagianATest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        commit = v.BAGIAN_A.arsip
        if _git('cat-file', '-e', f'{commit}^{{commit}}').returncode != 0:
            raise unittest.SkipTest(f'commit arsip {commit[:9]} tidak ada di repo ini (git fetch origin arsip-data)')
        cls._tmp = tempfile.TemporaryDirectory()
        cls.arsip = Path(cls._tmp.name)
        for folder in FOLDER:
            packed = _git('archive', commit, folder, text=False)
            if packed.returncode != 0:
                raise unittest.SkipTest(f'folder {folder} tidak bisa disalin dari commit arsip {commit[:9]}')
            with tarfile.open(fileobj=io.BytesIO(packed.stdout)) as tar:
                tar.extractall(cls.arsip, filter='data')
        cls.wilayah = berita.muat_wilayah()

    @classmethod
    def tearDownClass(cls):
        tmp = getattr(cls, '_tmp', None)
        if tmp is not None:
            tmp.cleanup()

    def hitung(self, kajian: str):
        """(baris hasil, tabel per kasus) bagian A kajian itu, dihitung ulang dari salinan arsip."""
        v.pilih_kajian(kajian)
        self.addCleanup(v.pilih_kajian, 'longsor')
        bagian = v.bagian_dari('a', None)
        peta = berita.peta_satuan(self.wilayah)
        if kajian == 'banjir':
            items = berita.muat_berita_beku(v.berkas_berita_beku())
            ens = ensemble.muat(self.arsip / 'open-meteo-ens')
            daftar_longsor = pd.read_csv(v.RESULTS / 'rq_l4_kejadian.csv', dtype=str, keep_default_na=False)
        else:
            items, ens, daftar_longsor = berita.muat_berita(self.arsip / 'berita-longsor'), None, None
        table = v.tabel_inventaris(items, self.wilayah, bagian)
        committed = pd.read_csv(bagian.berkas(v.BERKAS_KEJADIAN), dtype=str, keep_default_na=False)
        self.assertEqual((list(table['id']), list(table['rujukan'])), (list(committed['id']), list(committed['rujukan'])), 'daftar kejadian')
        scores, cycles = v.skor_semua_siklus(self.arsip / 'sigap-indikasi', peta)
        v.pastikan_cocok(cycles)
        with mock.patch.object(cews, 'ARCHIVE_DIR', self.arsip):
            levels = cews.load_levels()
        results, _, per_kasus = v.analisis(bagian, items, self.wilayah, scores, levels, v.baca_audit(bagian.berkas(v.BERKAS_AUDIT)), ens, daftar_longsor)
        return bagian, results, per_kasus

    def periksa(self, kajian: str):
        bagian, results, per_kasus = self.hitung(kajian)
        lama = pd.read_csv(bagian.berkas('ringkasan.csv'))
        self.assertEqual(v.beda_dari_hasil_lama(lama, results), [], 'angka yang sudah dilaporkan berubah')
        self.assertEqual(len(results), len(lama), 'jumlah baris hasil')
        self.assertEqual(list(results.columns), list(lama.columns), 'kolom hasil')
        self.assertFalse(results['bagian'].str.startswith('pembanding').any(), 'bagian A tidak memuat baris pembanding')
        kasus_lama = pd.read_csv(bagian.berkas('kasus.csv'))
        self.assertEqual(list(per_kasus.columns), list(kasus_lama.columns), 'kolom tabel per kasus')
        self.assertEqual(list(per_kasus['id']), list(kasus_lama['id']))
        for column in kasus_lama.columns:
            if pd.api.types.is_numeric_dtype(kasus_lama[column]):
                a, b = kasus_lama[column].to_numpy(float), per_kasus[column].to_numpy(float)
                self.assertTrue(np.allclose(a, b, rtol=0, atol=1e-12, equal_nan=True), f'tabel per kasus: {column}')
            else:
                self.assertEqual(list(kasus_lama[column].astype(str)), list(per_kasus[column].astype(str)), f'tabel per kasus: {column}')

    def test_rq_l4_bagian_a_terulang_persis(self):
        self.periksa('longsor')

    def test_rq_f_bagian_a_terulang_persis(self):
        self.periksa('banjir')


if __name__ == '__main__':
    unittest.main()
