"""Uji skrip 14 (RQ-H) dengan pengamatan dan siklus buatan: level hujan lebat, sampel
hari-stasiun, ukuran, bootstrap, kendali negatif, seluruh analisis, kunci protokol, dan
tulisan hasilnya.

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import contextlib
import importlib.util
import io
import json
import math
import sys
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest import mock

import numpy as np
import pandas as pd

RESEARCH = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RESEARCH))

from sigap_riset import indikasi, longsor  # noqa: E402

# Nama skrip diawali angka, jadi dimuat lewat importlib.
_spec = importlib.util.spec_from_file_location('verifikasi_hujan', RESEARCH / '14_verifikasi_hujan.py')
h = importlib.util.module_from_spec(_spec)
sys.modules['verifikasi_hujan'] = h
_spec.loader.exec_module(h)

NAN = float('nan')
BAGIAN = h.Bagian('uji', date(2026, 11, 10), date(2026, 11, 30), None, 'rq_h_uji')
# Delapan stasiun buatan, masing-masing di kab/kota sendiri; empat di Sumatra, empat di Jawa.
STASIUN = [(f'9{no:04d}', kode) for no, kode in enumerate(('11.01', '12.02', '13.03', '16.04', '32.05', '33.06', '34.07', '35.08'), start=1)]
HARI = [BAGIAN.awal + timedelta(days=j) for j in range(21)]


def lebat(wmo: str, hari: date) -> bool:
    """Hari hujan lebat buatan: tiap stasiun kena pada dua atau tiga hari yang berbeda."""
    no = int(wmo[-1])
    return (hari.day + 3 * no) % 9 == 0


def amatan_buatan() -> pd.DataFrame:
    rows = [{'wmo': wmo, 'kode': kode, 'stasiun': f'Stasiun {wmo}', 'lat': 0.0, 'lon': 100.0, 'tanggal_amat': (hari + timedelta(days=1)).isoformat(), 'hari': hari,
             'mm': 80.0 if lebat(wmo, hari) else 3.0} for wmo, kode in STASIUN for hari in HARI]
    return pd.DataFrame(rows)


def skor_buatan(tinggi=lambda kode, hari: False, nilai: float = 70.0, awal: date = date(2026, 11, 5), akhir: date = date(2026, 12, 3)) -> tuple[dict, dict]:
    """Prakiraan per siklus: `nilai` mm pada (kode, tanggal) yang diminta, 5 mm di hari lain.
    Titik terdekat stasiun diberi nilai yang sama dengan kab/kotanya."""
    kode_wmo = {kode: wmo for wmo, kode in STASIUN}
    scores, near = {}, {}
    for j in range((akhir - awal).days + 1):
        first = awal + timedelta(days=j)
        for jam in (0, 12):
            cycle, dekat = {}, {}
            for kode, wmo in kode_wmo.items():
                for k in range(4):
                    day = first + timedelta(days=k)
                    mm = nilai if tinggi(kode, day) else 5.0
                    cycle[(kode, day)] = (mm, h.level_hujan(mm))
                    dekat[(wmo, day)] = mm
            scores[(jam, first)], near[(jam, first)] = cycle, dekat
    return scores, near


def prakiraan_tepat(kode: str, hari: date) -> bool:
    wmo = {kode: wmo for wmo, kode in STASIUN}[kode]
    return lebat(wmo, hari)


class DasarTest(unittest.TestCase):
    def test_terbitan_dan_bagian(self):
        self.assertEqual(h.UTAMA.nama, '00Z+1')
        self.assertAlmostEqual(h.UTAMA.jam_sebelum_amatan, 24 + 7 - (13 + 40 / 60))
        self.assertAlmostEqual(h.Terbitan(12, 0).jam_sebelum_amatan, 7 - (1 + 40 / 60))
        leads = [t.jam_sebelum_amatan for t in h.TERBITAN]
        self.assertEqual(leads, sorted(leads))
        self.assertIs(h.bagian_dari('a', None), h.BAGIAN_A)
        b = h.bagian_dari('b', '2026-12-31')
        self.assertEqual((b.nama, b.awal, b.stem, b.berkas(h.BERKAS_AMATAN).name), ('B', date(2026, 12, 1), 'rq_h_b', 'rq_h_b_amatan.csv'))
        for salah in (None, '2026-12-30', '2026-11-30'):
            with self.assertRaises(SystemExit):
                h.bagian_dari('b', salah)

    def test_level_hujan_mengikuti_kategori_bmkg(self):
        self.assertEqual([h.level_hujan(mm) for mm in (0, 49.9, 50, 99.9, 100, 150, 400)], [0, 0, 1, 1, 2, 3, 3])
        self.assertTrue(math.isnan(h.level_hujan(NAN)))
        rules = json.loads((RESEARCH.parent / 'recorder' / 'src' / 'lib' / 'rules.json').read_text(encoding='utf-8'))
        batas = {c['id']: c['min'] for c in rules['rainCategories']}
        self.assertEqual(h.BATAS_LEVEL, tuple(float(batas[name]) for name, _ in sorted(rules['rainLevels']['levels'].items(), key=lambda kv: kv[1])))

    def test_titik_terdekat_di_kab_kota_stasiun(self):
        by_code = indikasi.titik_per_kode([
            {'kode': 'A', 'hazard': 'acuan', 'kelas': 0, 'lat': 1.0, 'lon': 100.0}, {'kode': 'A', 'hazard': 'banjir', 'kelas': 3, 'lat': 1.5, 'lon': 100.0},
            {'kode': 'B', 'hazard': 'acuan', 'kelas': 0, 'lat': 1.41, 'lon': 100.0},
        ])
        stasiun = {'1': {'kode': 'A', 'lat': 1.4, 'lon': 100.0}, '2': {'kode': 'Z', 'lat': 0.0, 'lon': 0.0}}
        dekat = h.titik_terdekat(stasiun, by_code)
        self.assertEqual(list(dekat), ['1'])                           # kab/kota Z tidak punya titik pantau
        self.assertEqual(dekat['1'][0], '1.500,100.000')               # titik kab/kota B lebih dekat, tetapi bukan kab/kotanya
        self.assertAlmostEqual(dekat['1'][1], 11.1, places=0)

    def test_tabel_amatan_hanya_periode_bagian(self):
        table = pd.DataFrame({'wmo': ['1', '1', '1'], 'kode': ['A'] * 3, 'stasiun': ['S'] * 3, 'lat': [0.0] * 3, 'lon': [0.0] * 3,
                              'tanggal_amat': [date(2026, 11, 10), date(2026, 11, 11), date(2026, 12, 2)],
                              'hari': [date(2026, 11, 9), date(2026, 11, 10), date(2026, 12, 1)], 'mm': [60.0, 5.0, 70.0]})
        with mock.patch.object(h.synop, 'muat_hujan_harian', return_value=table):
            got = h.tabel_amatan(Path('tidak-dipakai'), BAGIAN)
        self.assertEqual(got[['hari', 'tanggal_amat', 'mm']].values.tolist(), [['2026-11-10', '2026-11-11', 5.0]])
        meta = h.ringkas_amatan(h.tabel_amatan.__wrapped__(table) if hasattr(h.tabel_amatan, '__wrapped__') else got.assign(mm=[55.0]), BAGIAN, h.arsip.Arsip('c' * 40, 'w'))
        self.assertEqual((meta['stasiun'], meta['hari_stasiun'], meta['kejadian']), (1, 1, {'20': 1, '50': 1, '100': 0}))


class SiklusTest(unittest.TestCase):
    TITIK = [
        {'kode': 'A', 'hazard': 'acuan', 'urutan': 1, 'kelas': 0, 'lat': 1.0, 'lon': 100.0},
        {'kode': 'A', 'hazard': 'longsor', 'urutan': 1, 'kelas': 3, 'lat': 1.1, 'lon': 100.1},
        {'kode': 'B', 'hazard': 'banjir', 'urutan': 1, 'kelas': 2, 'lat': 2.1, 'lon': 101.1},
        {'kode': 'C', 'hazard': 'acuan', 'urutan': 1, 'kelas': 0, 'lat': 3.0, 'lon': 102.0},
    ]

    def tulis(self, folder: Path, jam: str, first: date, hujan_a: list, arsip_a: list) -> None:
        target = folder / '2026' / '11' / '10'
        target.mkdir(parents=True, exist_ok=True)
        dates = [first + timedelta(days=k) for k in range(4)]
        past = [first - timedelta(days=k) for k in (3, 2, 1)]
        rows = [[1.0, 100.0, 0, 0, 0, 10, 20, 30, 40], [1.1, 100.1, 0, 0, 0, *hujan_a], [2.1, 101.1, 0, 0, 0, 120, 0, None, 0], [3.0, 102.0, None, None, None, None, None, None, None]]
        (target / f'{jam}-hujan.jsonl').write_text('\n'.join(json.dumps(row) for row in rows) + '\n', encoding='utf-8')
        meta = {
            'model_init': f'2026-11-10T{jam[:2]}:00:00.000Z', 'rules_version': 'v0.2', 'titik_pantau': {'sha256': indikasi.sidik_titik(self.TITIK)}, 'locations_missing': 0,
            'past_dates': [d.isoformat() for d in past], 'dates': [d.isoformat() for d in dates], 'hujan_file': f'{jam}-hujan.jsonl',
            'wilayah': [{'kode': 'A', 'hujan': arsip_a, 'banjir': [0] * 4, 'longsor': [0] * 4}, {'kode': 'B', 'hujan': [2, 0, None, 0], 'banjir': [1, 0, None, 0], 'longsor': [0] * 4},
                        {'kode': 'C', 'hujan': [None] * 4, 'banjir': [None] * 4, 'longsor': [None] * 4}],
        }
        (target / f'{jam}.json').write_text(json.dumps(meta), encoding='utf-8')

    def test_level_dari_hujan_tertinggi_di_semua_titik(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            self.tulis(folder, '00Z', date(2026, 11, 10), [55, 5, 160, 99.9], [1, 0, 3, 1])
            self.tulis(folder, '12Z', date(2026, 11, 11), [0, 0, 0, 0], [1, 0, 0, 0])            # level terarsip hari pertama sengaja salah
            self.tulis(folder, '06Z', date(2026, 11, 10), [999, 999, 999, 999], [3, 3, 3, 3])    # siklus 06Z tidak dipakai
            dekat = {'s1': ('1.100,100.100', 4.2), 's2': ('9.900,99.900', 1.0)}
            with mock.patch.object(indikasi, 'muat_titik', return_value=self.TITIK):
                scores, near, cycles = h.skor_semua_siklus(folder, dekat)
        self.assertEqual(sorted(scores), [(0, date(2026, 11, 10)), (12, date(2026, 11, 11))])
        first = scores[(0, date(2026, 11, 10))]
        # A: tertinggi dari titik acuan (10, 20, 30, 40) dan titik longsor (55, 5, 160, 99.9).
        self.assertEqual([first[('A', date(2026, 11, 10) + timedelta(days=k))] for k in range(4)], [(55.0, 1.0), (20.0, 0.0), (160.0, 3.0), (99.9, 1.0)])
        self.assertEqual(first[('B', date(2026, 11, 10))], (120.0, 2.0))
        self.assertTrue(all(math.isnan(v) for v in first[('B', date(2026, 11, 12))]))            # hujan hari itu kosong
        self.assertTrue(all(math.isnan(v) for v in first[('C', date(2026, 11, 10))]))            # tidak ada titik yang berhujan
        self.assertEqual(near[(0, date(2026, 11, 10))], {('s1', date(2026, 11, 10) + timedelta(days=k)): mm for k, mm in enumerate((55.0, 5.0, 160.0, 99.9))})
        by_key = cycles.set_index('jam')
        self.assertEqual((by_key.loc[0, 'beda'], by_key.loc[12, 'beda'], by_key.loc[0, 'sel']), (0, 1, 12))
        self.assertAlmostEqual(by_key.loc[0, 'waspada'], 2 / 3)
        h.pastikan_cocok(cycles[cycles['jam'] == 0])
        with self.assertRaises(SystemExit):
            h.pastikan_cocok(cycles)

    def test_siklus_hilang(self):
        have = [(jam, date(2026, 11, 5) + timedelta(days=j)) for j in range(30) for jam in (0, 12)]
        have.remove((0, date(2026, 11, 14)))
        table = pd.DataFrame(have, columns=['jam', 'tanggal_pertama'])
        self.assertEqual(h.siklus_hilang(table, BAGIAN), ['00Z 2026-11-14'])


class SampelTest(unittest.TestCase):
    def test_nilai_dari_siklus_menurut_terbitan_dan_hari_prakiraan(self):
        hari = date(2026, 11, 12)
        obs = pd.DataFrame([{'wmo': 's1', 'kode': 'A', 'hari': hari, 'mm': 60.0}])

        def siklus(first: date, values: dict) -> dict:
            return {('A', first + timedelta(days=k)): values.get(k, (5.0, 0.0)) for k in range(4)}

        scores = {(0, date(2026, 11, 11)): siklus(date(2026, 11, 11), {1: (70.0, 1.0), 2: (120.0, 2.0)}),
                  (12, date(2026, 11, 12)): siklus(date(2026, 11, 12), {0: (40.0, 0.0)}),
                  (0, date(2026, 11, 10)): siklus(date(2026, 11, 10), {2: (NAN, NAN)})}
        near = {(0, date(2026, 11, 11)): {('s1', hari): 33.0, ('s1', hari + timedelta(days=1)): 44.0}}
        ens = {'p90': {('A', date(2026, 11, 11)): {hari: 25.0, hari + timedelta(days=1): 60.0}}, 'p50': {('A', date(2026, 11, 11)): {hari: 0.1, hari + timedelta(days=1): 0.4}}}
        cews_data = ({('A', 2026, 11, 2): 2}, {(2026, 11, 2)})
        row = h.susun_sampel(obs, scores, near, h.UTAMA, ens, cews_data).iloc[0]
        self.assertEqual((row['hujan_maks'], row['level'], row['hujan_dekat'], row['ens_p90'], row['ens_peluang50'], row['cews']), (70.0, 1.0, 33.0, 25.0, 0.1, 2.0))
        besok = h.susun_sampel(obs, scores, near, h.UTAMA, ens, cews_data, geser=(1,)).iloc[0]
        self.assertEqual((besok['hujan_maks'], besok['hujan_dekat'], besok['ens_p90']), (120.0, 44.0, 60.0))
        keduanya = h.susun_sampel(obs, scores, near, h.UTAMA, ens, cews_data, geser=(0, 1)).iloc[0]
        self.assertEqual((keduanya['hujan_maks'], keduanya['level'], keduanya['ens_peluang50']), (120.0, 2.0, 0.4))
        self.assertEqual(h.susun_sampel(obs, scores, near, h.Terbitan(12, 0)).iloc[0]['hujan_maks'], 40.0)
        kosong = h.susun_sampel(obs, scores, near, h.Terbitan(0, 2)).iloc[0]                # nilai siklus itu kosong
        self.assertTrue(math.isnan(kosong['hujan_maks']) and math.isnan(kosong['hujan_dekat']) and math.isnan(kosong['ens_p90']))
        self.assertTrue(math.isnan(h.susun_sampel(obs, scores, near, h.Terbitan(12, 1)).iloc[0]['hujan_maks']))       # siklusnya tidak ada
        self.assertTrue(math.isnan(h.cews_hari(cews_data, 'A', date(2026, 11, 21))))      # dasarian III tanpa produk
        self.assertEqual(h.cews_hari(cews_data, 'B', hari), 0.0)                           # tidak tercantum = aman


class UkuranTest(unittest.TestCase):
    SAMPEL = pd.DataFrame({
        'wmo': ['a'] * 4 + ['b'] * 4, 'hari': [date(2026, 11, d) for d in (10, 11, 12, 13)] * 2,
        #     stasiun a: kejadian 10 dan 12 Nov            stasiun b: kejadian 13 Nov
        'mm': [60.0, 0.0, 90.0, 10.0, 0.0, 30.0, 5.0, 120.0],
        'x': [40.0, 10.0, 80.0, 40.0, 70.0, 60.0, NAN, 55.0],
    })

    def test_auc_di_dalam_stasiun_dan_gabungan(self):
        per = h.konkordansi_stasiun(self.SAMPEL, 'x')
        # a: 40 vs (10, 40) = 0,75; 80 vs (10, 40) = 1. b: 55 vs (70, 60) = 0 (hari tanpa skor tidak ikut).
        self.assertEqual(per.to_dict(), {0: 0.75, 2: 1.0, 7: 0.0})
        self.assertAlmostEqual(h.auc_stasiun(self.SAMPEL, 'x'), (0.75 + 1 + 0) / 3)
        # Gabungan: tiap kejadian dibandingkan dengan semua hari lain di kedua stasiun (10, 40, 70, 60).
        self.assertAlmostEqual(h.auc_gabungan(self.SAMPEL, 'x'), (1.5 / 4 + 4 / 4 + 2 / 4) / 3)
        # Dengan ambang 20 mm, hari 30 mm di stasiun b ikut jadi kejadian dan rujukannya tinggal satu hari (skor 70).
        self.assertEqual(h.konkordansi_stasiun(self.SAMPEL, 'x', 20.0).to_dict(), {0: 0.75, 2: 1.0, 5: 0.0, 7: 0.0})
        self.assertTrue(math.isnan(h.auc_stasiun(self.SAMPEL, 'x', 500.0)))
        self.assertTrue(math.isnan(h.auc_gabungan(self.SAMPEL, 'x', 500.0)))

    def test_kontingensi(self):
        got = h.kontingensi(self.SAMPEL, 'x', 50.0)
        # Menyala (x >= 50): a 12 Nov (kena), b 10 dan 11 Nov (alarm palsu), b 13 Nov (kena). Luput: a 10 Nov.
        self.assertEqual((got['a'], got['b'], got['c'], got['d']), (2, 2, 1, 2))
        self.assertAlmostEqual(got['pod'], 2 / 3)
        self.assertAlmostEqual(got['far'], 0.5)
        self.assertAlmostEqual(got['pofd'], 0.5)
        self.assertAlmostEqual(got['csi'], 0.4)
        self.assertAlmostEqual(got['bias'], 4 / 3)
        self.assertAlmostEqual(got['pss'], 2 / 3 - 0.5)
        tidak_pernah = h.kontingensi(self.SAMPEL, 'x', 500.0)
        self.assertEqual((tidak_pernah['pod'], tidak_pernah['bias']), (0.0, 0.0))
        self.assertTrue(math.isnan(tidak_pernah['far']))

    def test_ambang_setara_membuat_indikasi_sesering_kejadian(self):
        # Tiga kejadian di antara tujuh hari berskor: ambangnya nilai terbesar ketiga.
        self.assertEqual(h.ambang_setara(self.SAMPEL, 'x'), 60.0)
        self.assertEqual(h.kontingensi(self.SAMPEL, 'x', 60.0)['bias'], 1.0)
        self.assertTrue(math.isnan(h.ambang_setara(self.SAMPEL, 'x', 500.0)))

    def test_statistik_dan_bootstrap(self):
        sample = h.susun_sampel(amatan_buatan(), *skor_buatan(prakiraan_tepat), h.UTAMA)
        values = h.statistik(sample, calon=60.0)
        self.assertEqual(values[f'auc_stasiun|{h.SKOR_UTAMA}'], 1.0)
        self.assertEqual((values['pod|berjalan'], values['far|berjalan'], values['bias|berjalan'], values['pss|calon'], values['selisih_pss']), (1.0, 0.0, 1.0, 1.0, 0.0))
        self.assertEqual(values['ambang_setara'], 70.0)
        self.assertNotIn('pod|calon', h.statistik(sample))
        self.assertTrue(math.isnan(values['auc_stasiun|cews']))                 # tanpa data CEWS
        a = h.bootstrap(sample, lambda s: {'n': float(len(s)), 'auc': h.auc_stasiun(s, h.SKOR_UTAMA)}, 'hari', n=50)
        b = h.bootstrap(sample, lambda s: {'n': float(len(s)), 'auc': h.auc_stasiun(s, h.SKOR_UTAMA)}, 'hari', n=50)
        self.assertEqual(a, b)                                                   # seed tetap
        self.assertEqual(a['n'], (float(len(sample)), float(len(sample))))      # tiap hari membawa semua stasiunnya
        self.assertEqual(a['auc'], (1.0, 1.0))
        per_stasiun = h.bootstrap(sample, lambda s: {'stasiun': float(s['wmo'].nunique())}, 'wmo', n=50)
        self.assertLess(per_stasiun['stasiun'][0], len(STASIUN))                 # stasiun diambil ulang dengan pengembalian

    def test_kendali_negatif_sekitar_setengah(self):
        sample = h.susun_sampel(amatan_buatan(), *skor_buatan(prakiraan_tepat), h.UTAMA)
        result = h.kendali_negatif(sample, n=60)
        self.assertEqual(result['n'], 60)
        self.assertLess(abs(result['rata'] - 0.5), 0.08)
        self.assertLess(result['min'], 0.5)
        self.assertGreater(result['maks'], 0.5)


class AnalisisTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.obs = amatan_buatan()
        cls.scores, cls.near = skor_buatan(prakiraan_tepat)
        cls.dekat = {wmo: ('k', 3.0 if no % 2 else 30.0) for no, (wmo, _) in enumerate(STASIUN)}
        with mock.patch.object(h, 'N_ACAK', 10):
            cls.table, cls.keputusan, cls.main = h.analisis(BAGIAN, cls.obs, cls.scores, cls.near, cls.dekat, None, None, 70.0, False, n=30)

    def baris(self, bagian: str, **kwargs) -> pd.Series:
        part = self.table[self.table['bagian'] == bagian]
        for column, value in kwargs.items():
            part = part[part[column] == value]
        self.assertEqual(len(part), 1, f'{bagian} {kwargs}')
        return part.iloc[0]

    def test_prakiraan_yang_tepat_memberi_auc_satu(self):
        self.assertEqual(self.keputusan, {'HHa': True})                          # HHb hanya diuji bila ambang calon sudah dibekukan
        row = self.baris('utama', ukuran='auc_stasiun', skor=h.SKOR_UTAMA)
        n_kejadian = int((self.obs['mm'] >= 50).sum())
        self.assertEqual((row['nilai'], row['bawah_hari'], row['bawah_stasiun'], row['n_kejadian'], row['n_hari_stasiun']), (1.0, 1.0, 1.0, n_kejadian, len(self.obs)))
        self.assertEqual(self.baris('utama', ukuran='pod', skor='berjalan')['nilai'], 1.0)
        self.assertEqual(self.baris('utama', ukuran='ambang_setara')['nilai'], 70.0)
        self.assertEqual(self.baris('utama', ukuran='auc_stasiun', skor='cews')['n_kejadian'], 0)
        self.assertEqual(list(self.table.columns), h.KOLOM_HASIL)
        self.assertEqual(len(self.main), len(self.obs))

    def test_terbitan_sensitivitas_laju_dan_kendali_negatif(self):
        for terbitan in h.TERBITAN:
            self.assertEqual(self.baris('terbitan', terbitan=terbitan.nama, skor=h.SKOR_UTAMA)['nilai'], 1.0)
        names = set(self.table.loc[self.table['bagian'] == 'sensitivitas', 'analisis'])
        self.assertLessEqual({'prakiraan untuk hari berikutnya', 'prakiraan tertinggi dari hari itu dan hari berikutnya', 'stasiun dengan titik pantau dalam 10 km'}, names)
        self.assertTrue(any(name.startswith('bobot sama per hari (') for name in names) and any(name.startswith('bobot sama per stasiun (') for name in names))
        # Prakiraan untuk hari berikutnya tidak mengenai hari hujannya; nilai tertinggi dari kedua hari masih mengenainya.
        self.assertLess(self.baris('sensitivitas', analisis='prakiraan untuk hari berikutnya', skor=h.SKOR_UTAMA)['nilai'], 0.75)
        self.assertGreater(self.baris('sensitivitas', analisis='prakiraan tertinggi dari hari itu dan hari berikutnya', skor=h.SKOR_UTAMA)['nilai'], 0.8)
        dekat = self.baris('sensitivitas', analisis='stasiun dengan titik pantau dalam 10 km', skor=h.SKOR_UTAMA)
        self.assertEqual(dekat['n_hari_stasiun'], len(self.obs) / 2)
        laju = self.baris('laju', ukuran='laju_waspada')
        self.assertEqual(laju['n_hari_stasiun'], len(STASIUN) * 21)
        self.assertAlmostEqual(laju['nilai'], (self.obs['mm'] >= 50).mean())
        self.assertLess(abs(self.baris('kendali_negatif')['nilai'] - 0.5), 0.15)

    def test_hhb_hanya_dengan_ambang_yang_dibekukan(self):
        # Prakiraan pada hari hujan lebat hanya 30 mm: ambang 50 mm tidak pernah menyala, ambang calon 25 mm selalu kena.
        scores, near = skor_buatan(prakiraan_tepat, nilai=30.0)
        with mock.patch.object(h, 'N_ACAK', 5):
            table, keputusan, _ = h.analisis(BAGIAN, self.obs, scores, near, self.dekat, None, None, 25.0, True, n=30)
        self.assertEqual(keputusan, {'HHa': True, 'HHb': True})
        d = table[(table['bagian'] == 'utama') & (table['ukuran'] == 'selisih_pss')].iloc[0]
        self.assertEqual((d['nilai'], d['bawah_hari'], d['bawah_stasiun']), (1.0, 1.0, 1.0))
        pod = table[(table['bagian'] == 'utama') & (table['ukuran'] == 'pod')].set_index('skor')['nilai']
        self.assertEqual((pod['berjalan'], pod['calon']), (0.0, 1.0))

    def test_prakiraan_tanpa_hubungan_tidak_terdukung(self):
        rng = np.random.default_rng(4)
        noise = {}
        scores, near = skor_buatan(lambda kode, hari: noise.setdefault((kode, hari), bool(rng.integers(2))))
        with mock.patch.object(h, 'N_ACAK', 5):
            _, keputusan, _ = h.analisis(BAGIAN, self.obs, scores, near, self.dekat, None, None, 70.0, False, n=30)
        self.assertFalse(keputusan['HHa'])

    def test_tulisan_hasil(self):
        meta = {
            'bagian': BAGIAN, 'dihitung': '2026-12-07 00:00 UTC', 'ambang': 70.0, 'calon_beku': False, 'n_siklus': 133, 'sel': 100, 'sel_cocok': 100, 'siklus_hilang': '',
            'jarak': {'median': 6.5, 'maks': 41.2}, 'negatif_lulus': True,
            'kunci': {name: {'commit': 'a' * 40, 'waktu': '2026-12-07T08:00:00+07:00'} for name in ('protokol', 'amatan', 'inventaris')},
            'inventaris': {'arsip': {'commit': 'b' * 40, 'waktu': '2026-12-06T18:45:44Z'}, 'stasiun': 8, 'hari': 21, 'hari_stasiun': 168,
                           'kejadian': {'20': 19, '50': 19, '100': 0}, 'stasiun_dengan_kejadian': 8, 'hari_dengan_kejadian': 12},
        }
        text = h.markdown(self.table, self.keputusan, meta)
        self.assertNotRegex(text, r'\bnan\b')
        self.assertIn('# Hasil RQ-H — indikasi hujan lebat terhadap hujan terukur di stasiun BMKG, bagian uji', text)
        self.assertIn('| HHa | AUC di dalam stasiun, prakiraan hujan tertinggi kab/kota |', text)
        self.assertIn('| 1.000 [1.000, 1.000] | [1.000, 1.000] | batas bawah > 0,5 | terdukung |', text)
        self.assertNotIn('| HHb |', text)
        self.assertIn('| 50 mm (aturan yang berjalan, level ≥ Waspada) | 1.00 [1.00, 1.00] |', text)
        self.assertIn('70.0 mm (ambang calon, ditaksir dari data yang sama)', text)
        self.assertIn('Angka inilah yang dibekukan sebagai ambang calon', text)
        self.assertIn('| 00Z+1 (utama) | +17.3 jam |', text)
        self.assertIn('| kejadian = hujan terukur ≥ 20 mm |', text)
        beku = h.markdown(self.table.assign(), {'HHa': True, 'HHb': False}, {**meta, 'calon_beku': True}) if 'selisih_pss' in set(self.table['ukuran']) else ''
        self.assertIn('| HHb | PSS ambang calon 70.0 mm − PSS ambang 50 mm |', beku)
        self.assertNotIn('Angka inilah yang dibekukan', beku)

    def test_hasil_lama_tidak_boleh_berubah(self):
        self.assertEqual(h.beda_dari_hasil_lama(self.table, self.table.copy()), [])
        berubah = self.table.copy()
        berubah.loc[(berubah['bagian'] == 'utama') & (berubah['ukuran'] == 'pod') & (berubah['skor'] == 'berjalan'), 'nilai'] = 0.9
        self.assertEqual(h.beda_dari_hasil_lama(self.table, berubah), [f'utama | utama | {h.UTAMA.nama} | pod | berjalan'])


class KunciTest(unittest.TestCase):
    def test_uji_menolak_sebelum_protokol_dikunci(self):
        with mock.patch.object(longsor, 'kunci_berkas', side_effect=longsor.ProtokolBelumDikunci('belum dikomit')), \
                mock.patch.object(h, 'salin_arsip', side_effect=AssertionError('tidak boleh membaca arsip')), self.assertRaises(SystemExit) as raised:
            h.langkah_uji(h.BAGIAN_A, acak=False, timpa=False)
        self.assertIn('belum dikomit', str(raised.exception))

    def test_bagian_b_ikut_mengunci_ambang_calon(self):
        seen = []

        def kunci(file):
            seen.append(Path(file).name)
            return {'commit': 'a' * 40, 'waktu': 'w'}

        with mock.patch.object(longsor, 'kunci_berkas', side_effect=kunci):
            h.kunci_uji(h.BAGIAN_A)
            self.assertEqual(seen, ['PROTOKOL_HUJAN.md', 'rq_h_amatan.csv', 'rq_h_inventaris.json'])
            seen.clear()
            h.kunci_uji(h.bagian_dari('b', '2026-12-31'))
            self.assertEqual(seen, ['PROTOKOL_HUJAN.md', 'rq_h_b_amatan.csv', 'rq_h_b_inventaris.json', 'rq_h_ambang.json'])

    def test_amatan_bagian_b_menunggu_laporan_lengkap(self):
        bagian = h.bagian_dari('b', '2026-12-31')
        with mock.patch.object(h, 'sekarang', return_value=pd.Timestamp('2027-01-02T10:00:00Z').to_pydatetime()), \
                mock.patch.object(h, 'salin_arsip', side_effect=AssertionError('tidak boleh mengambil arsip')), self.assertRaises(SystemExit):
            h.langkah_amatan(bagian)

    def test_tabel_amatan_yang_berubah_menghentikan_uji(self):
        obs = amatan_buatan()
        again = obs.assign(hari=obs['hari'].astype(str))
        h.pastikan_amatan_sama(obs, again, 'c' * 40)
        for berubah in (again.assign(mm=again['mm'] + 1), again.iloc[1:]):
            with self.assertRaises(SystemExit):
                h.pastikan_amatan_sama(obs, berubah, 'c' * 40)


class LangkahUjiTest(unittest.TestCase):
    """Langkah uji dari ujung ke ujung dengan arsip buatan: berkas hasil, ambang calon yang
    dibekukan, bagian B yang memakainya, dan penolakan menimpa angka lama."""

    def jalankan(self, tmp: Path, bagian, scores, near, acak: bool = False, timpa: bool = False):
        obs = amatan_buatan()
        if bagian.nama == 'B':
            obs = obs.assign(hari=[d + timedelta(days=21) for d in obs['hari']])
            scores = {(jam, first + timedelta(days=21)): {(kode, day + timedelta(days=21)): v for (kode, day), v in cycle.items()} for (jam, first), cycle in scores.items()}
            near = {(jam, first + timedelta(days=21)): {(wmo, day + timedelta(days=21)): v for (wmo, day), v in cycle.items()} for (jam, first), cycle in near.items()}
        tersimpan = obs.assign(hari=obs['hari'].astype(str))
        tersimpan.to_csv(tmp / f'{bagian.stem}_amatan.csv', index=False)
        (tmp / f'{bagian.stem}_inventaris.json').write_text(json.dumps({
            'arsip': {'commit': 'b' * 40, 'waktu': '2026-12-06T18:45:44Z'}, 'stasiun': 8, 'hari': 21, 'hari_stasiun': len(obs),
            'kejadian': {'20': 19, '50': int((obs['mm'] >= 50).sum()), '100': 0}, 'stasiun_dengan_kejadian': 8, 'hari_dengan_kejadian': 12}), encoding='utf-8')
        cycles = pd.DataFrame({'jam': [0], 'tanggal_pertama': [date(2026, 11, 9)], 'aturan': ['v0.2'], 'titik_hilang': [0], 'sel': [32], 'beda': [0], 'sidik_titik_sama': [True]})
        kunci = {name: {'commit': 'a' * 40, 'waktu': 'w'} for name in ('protokol', 'amatan', 'inventaris', 'ambang')}
        dekat = {wmo: ('k', 5.0) for wmo, _ in STASIUN}
        with mock.patch.object(h, 'RESULTS', tmp), mock.patch.object(h, 'FOLDER', tmp / 'prospektif'), mock.patch.object(h, 'kunci_uji', return_value=kunci), \
                mock.patch.object(h, 'salin_arsip'), mock.patch.object(h, 'tabel_amatan', return_value=tersimpan), mock.patch.object(h, 'titik_terdekat', return_value=dekat), \
                mock.patch.object(h, 'skor_semua_siklus', return_value=(scores, near, cycles)), mock.patch.object(h, 'muat_ensemble', return_value=None), \
                mock.patch.object(h.cews, 'load_levels', return_value=({}, set())), mock.patch.object(h.metrik, 'BOOTSTRAP_N', 20), mock.patch.object(h, 'N_ACAK', 5), \
                mock.patch.object(h, 'BAGIAN_A', h.Bagian('A', BAGIAN.awal, BAGIAN.akhir, 'b' * 40, 'rq_h')), contextlib.redirect_stdout(io.StringIO()):
            h.langkah_uji(h.BAGIAN_A if bagian.nama == 'A' else bagian, acak, timpa)

    def test_bagian_a_membekukan_ambang_lalu_bagian_b_memakainya(self):
        scores, near = skor_buatan(prakiraan_tepat, nilai=30.0)        # prakiraan 30 mm pada hari hujan lebat, 5 mm pada hari lain
        a = h.Bagian('A', BAGIAN.awal, BAGIAN.akhir, 'b' * 40, 'rq_h')
        with tempfile.TemporaryDirectory() as raw:
            tmp = Path(raw)
            self.jalankan(tmp, a, scores, near, acak=True)
            self.assertTrue((tmp / 'prospektif' / 'uji_alur' / 'rq_h_kendali_negatif.json').exists())
            self.assertFalse((tmp / 'rq_h_ringkasan.csv').exists())           # kendali negatif saja tidak menulis hasil

            self.jalankan(tmp, a, scores, near)
            frozen = json.loads((tmp / 'rq_h_ambang.json').read_text(encoding='utf-8'))
            self.assertEqual((frozen['ambang_mm'], frozen['skor'], frozen['terbitan'], frozen['kejadian_mm'], frozen['bagian']), (30.0, 'hujan_maks', '00Z+1', 50.0, 'A'))
            table = pd.read_csv(tmp / 'rq_h_ringkasan.csv')
            self.assertEqual(table.loc[(table['ukuran'] == 'pod') & (table['skor'] == 'berjalan'), 'nilai'].item(), 0.0)      # 30 mm tidak mencapai 50 mm
            self.assertEqual(table.loc[(table['ukuran'] == 'pod') & (table['skor'] == 'calon'), 'nilai'].item(), 1.0)
            text = (tmp / 'rq_h_ringkasan.md').read_text(encoding='utf-8')
            self.assertIn('| HHa |', text)
            self.assertNotIn('| HHb |', text)
            self.assertIn('ditaksir dari data yang sama', text)
            self.assertEqual(len(pd.read_csv(tmp / 'rq_h_hari_stasiun.csv')), len(amatan_buatan()))
            self.jalankan(tmp, a, scores, near)                                  # jalan ulang dengan angka yang sama tidak ditolak

            # Angka lama tidak boleh berubah diam-diam.
            lain, lain_dekat = skor_buatan(prakiraan_tepat, nilai=80.0)
            with self.assertRaises(SystemExit):
                self.jalankan(tmp, a, lain, lain_dekat)
            self.assertEqual(json.loads((tmp / 'rq_h_ambang.json').read_text(encoding='utf-8'))['ambang_mm'], 30.0)

            # Bagian B memakai ambang yang dibekukan dan menguji HHb.
            b = h.Bagian('B', date(2026, 12, 1), date(2026, 12, 21), None, 'rq_h_b')
            self.jalankan(tmp, b, scores, near)
            text_b = (tmp / 'rq_h_b_ringkasan.md').read_text(encoding='utf-8')
            self.assertIn('| HHb | PSS ambang calon 30.0 mm − PSS ambang 50 mm |', text_b)
            self.assertIn('| batas bawah > 0 | terdukung |', text_b)
            self.assertNotIn('ditaksir dari data yang sama', text_b)
            self.assertFalse((tmp / 'rq_h_b_ambang.json').exists())             # bagian B tidak membekukan ambang baru


if __name__ == '__main__':
    unittest.main()
