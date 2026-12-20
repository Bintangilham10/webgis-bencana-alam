"""Uji hitung ulang indikasi dari arsip siklus (sigap_riset/indikasi.py) dengan siklus buatan.

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import json
import math
import sys
import tempfile
import unittest
from datetime import date, datetime, timezone
from pathlib import Path

import numpy as np

RESEARCH = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RESEARCH))

from sigap_riset import indikasi, pemicu  # noqa: E402

NAN = float('nan')
TITIK = [
    # A: dua titik longsor (kelas tinggi dan rendah) dan satu titik acuan.
    {'kode': 'A', 'hazard': 'acuan', 'urutan': 1, 'kelas': 0, 'lat': 1.0, 'lon': 100.0},
    {'kode': 'A', 'hazard': 'longsor', 'urutan': 1, 'kelas': 3, 'lat': 1.1, 'lon': 100.1},
    {'kode': 'A', 'hazard': 'longsor', 'urutan': 2, 'kelas': 1, 'lat': 1.2, 'lon': 100.2},
    # B: tanpa zona longsor.
    {'kode': 'B', 'hazard': 'acuan', 'urutan': 1, 'kelas': 0, 'lat': 2.0, 'lon': 101.0},
    {'kode': 'B', 'hazard': 'banjir', 'urutan': 1, 'kelas': 2, 'lat': 2.1, 'lon': 101.1},
    # C: titik longsornya tidak punya hujan, titik acuannya punya.
    {'kode': 'C', 'hazard': 'acuan', 'urutan': 1, 'kelas': 0, 'lat': 3.0, 'lon': 102.0},
    {'kode': 'C', 'hazard': 'longsor', 'urutan': 1, 'kelas': 2, 'lat': 3.1, 'lon': 102.1},
    # D: tidak ada hujan sama sekali.
    {'kode': 'D', 'hazard': 'longsor', 'urutan': 1, 'kelas': 3, 'lat': 4.1, 'lon': 103.1},
]
LALU = (date(2026, 11, 7), date(2026, 11, 8), date(2026, 11, 9))
TANGGAL = (date(2026, 11, 10), date(2026, 11, 11), date(2026, 11, 12), date(2026, 11, 13))
HUJAN = {
    '1.000,100.000': [0, 0, 0, 0, 0, 0, 0],
    #                 lalu 7-9      prakiraan 10-13
    '1.100,100.100': [0, 30, 20, 40, 160, 5, 0],
    '1.200,100.200': [0, 0, 0, 120, 0, 0, NAN],
    '2.000,101.000': [10, 10, 10, 60, 0, 0, 0],
    '2.100,101.100': [0, 0, 0, 0, 200, 0, 0],
    '3.000,102.000': [5, 5, 5, 5, 5, 5, 5],
}


def siklus(aturan: str = indikasi.ATURAN_V02, level_arsip: dict | None = None, hujan: dict | None = None) -> indikasi.Siklus:
    rain = {key: np.array(values, float) for key, values in (hujan or HUJAN).items()}
    return indikasi.Siklus(datetime(2026, 11, 10, tzinfo=timezone.utc), aturan, None, 0, LALU, TANGGAL, level_arsip or {}, rain)


def hitung(cycle: indikasi.Siklus | None = None):
    table = indikasi.hitung_siklus(cycle or siklus(), indikasi.titik_per_kode(TITIK))
    return table.set_index(['kode', 'k'])


class PemicuTest(unittest.TestCase):
    def test_skor_dan_tingkat(self):
        trigger = indikasi.PEMICU_V1
        # 40 mm pada hari itu dan 50 mm dalam dua hari sebelumnya: tingkat 2 dari 3.
        score = trigger.skor(40, 50)
        self.assertAlmostEqual(score, 0.46149 * math.log(41) + 0.380544 * math.log(51), places=12)
        self.assertEqual(trigger.tingkat(score), 2)
        self.assertEqual(trigger.tingkat(trigger.skor(0, 0)), 0)
        self.assertEqual(trigger.tingkat(trigger.skor(150, 0)), 0)      # hujan ekstrem setelah dua hari kering: di bawah ambang
        self.assertEqual(trigger.tingkat(trigger.skor(200, 200)), 3)
        self.assertEqual(trigger.tingkat(trigger.ambang[0]), 1)         # tepat di ambang = tercapai

    def test_sama_dengan_rules_json_selama_masih_v1(self):
        rules = json.loads((RESEARCH.parent / 'recorder' / 'src' / 'lib' / 'rules.json').read_text(encoding='utf-8'))
        if rules.get('version') not in (indikasi.ATURAN_V1, indikasi.ATURAN_V11):
            self.skipTest('rules.json sudah bukan v1.0 atau v1.1; salinan di pemicu.py sengaja tetap')
        trigger = rules['landslideTrigger']
        self.assertEqual(pemicu.V1_KOEFISIEN, (trigger['coefficients']['day'], trigger['coefficients']['previousTwoDays']))
        self.assertEqual(pemicu.V1_AMBANG, tuple(trigger['thresholds']))
        self.assertEqual(pemicu.V1_MATRIKS, tuple(tuple(row) for row in trigger['levels']))


class SidikTest(unittest.TestCase):
    def test_sama_dengan_perekam(self):
        # Nilai dari recorder/src/lib/hash.js: sha256(stableStringify(points)).
        points = [
            {'kode': '11.01', 'hazard': 'acuan', 'urutan': 1, 'kelas': 0, 'lat': 3.074, 'lon': 97.467},
            {'kode': '11.01', 'hazard': 'longsor', 'urutan': 2, 'kelas': 3, 'lat': -0.028, 'lon': 100},
        ]
        self.assertEqual(indikasi.sidik_titik(points), '16ed025435acabffb646bffbd0fe40fc9dee7660652e864c2125069301da33cd')

    def test_kunci_titik_tiga_desimal(self):
        self.assertEqual(indikasi.kunci_titik(-0.028, 100), '-0.028,100.000')
        self.assertEqual(indikasi.kunci_titik(3.1, 97.4674), '3.100,97.467')


class HitungTest(unittest.TestCase):
    def test_level_tertinggi_dari_titik_longsor(self):
        table = hitung()
        trigger = indikasi.PEMICU_V1
        # Hari ke-0 (10 Nov): titik kelas tinggi 40 mm setelah 20+30 mm; titik kelas rendah 120 mm setelah kering.
        first = table.loc[('A', 0)]
        self.assertAlmostEqual(first['skor_pemicu'], trigger.skor(40, 50), places=12)
        self.assertEqual(first['hujan_1hari'], 120)
        self.assertEqual(first['level_v1'], 2)      # tingkat pemicu 2 x kelas tinggi
        self.assertEqual(first['level_v02'], 1)     # 120 mm sangat lebat x kelas rendah = 1; 40 mm di kelas tinggi = 0
        # Hari ke-1 (11 Nov): 160 mm setelah 40+20 mm di kelas tinggi.
        second = table.loc[('A', 1)]
        self.assertAlmostEqual(second['skor_pemicu'], trigger.skor(160, 60), places=12)
        self.assertEqual(second['level_v1'], 3)
        self.assertEqual(second['level_v02'], 3)    # ekstrem x kelas tinggi
        # Hari ke-2 (12 Nov): 5 mm, tetapi 3 hari terakhir 205 mm: v0.2 menghitungnya "lebat".
        third = table.loc[('A', 2)]
        self.assertEqual(third['level_v02'], 1)
        self.assertAlmostEqual(third['skor_pemicu'], max(trigger.skor(5, 200), trigger.skor(0, 120)), places=12)
        # Hari ke-3: titik kedua kosong, titik pertama tetap dihitung.
        self.assertEqual(table.loc[('A', 3), 'hujan_1hari'], 0)
        self.assertTrue(table.loc[('A', 0), 'zona'])

    def test_hari_sebelumnya_yang_kosong_dihitung_nol(self):
        rain = {**HUJAN, '1.100,100.100': [0, NAN, 20, 40, 0, 0, 0], '1.200,100.200': [NAN] * 7}
        table = hitung(siklus(hujan=rain))
        self.assertAlmostEqual(table.loc[('A', 0), 'skor_pemicu'], indikasi.PEMICU_V1.skor(40, 20), places=12)

    def test_tanpa_zona_longsor_selalu_normal_tetapi_tetap_berskor(self):
        table = hitung()
        row = table.loc[('B', 1)]
        self.assertFalse(row['zona'])
        self.assertEqual((row['level_v1'], row['level_v02']), (0, 0))
        self.assertEqual(row['hujan_1hari'], 200)
        self.assertAlmostEqual(row['skor_pemicu'], indikasi.PEMICU_V1.skor(200, 0), places=12)

    def test_tanpa_hujan_levelnya_kosong(self):
        table = hitung()
        for kode in ('C', 'D'):
            row = table.loc[(kode, 0)]
            self.assertTrue(all(math.isnan(row[name]) for name in ('skor_pemicu', 'hujan_1hari', 'level_v1', 'level_v02')), kode)

    def test_cocok_atau_beda_dari_arsip(self):
        table = indikasi.hitung_siklus(siklus(), indikasi.titik_per_kode(TITIK))
        arsip_v02 = {kode: tuple(None if math.isnan(v) else int(v) for v in group.sort_values('k')['level_v02']) for kode, group in table.groupby('kode')}
        arsip_v1 = {kode: tuple(None if math.isnan(v) else int(v) for v in group.sort_values('k')['level_v1']) for kode, group in table.groupby('kode')}
        by_code = indikasi.titik_per_kode(TITIK)
        for aturan, level in ((indikasi.ATURAN_V02, arsip_v02), (indikasi.ATURAN_V1, arsip_v1), (indikasi.ATURAN_V11, arsip_v1)):
            cycle = siklus(aturan, level)
            self.assertTrue(indikasi.beda_dari_arsip(cycle, indikasi.hitung_siklus(cycle, by_code)).empty, aturan)
        self.assertEqual(arsip_v02['A'], (1, 3, 1, 1))      # hari terakhir: 0 mm, tetapi 165 mm dalam 3 hari
        berubah = siklus(indikasi.ATURAN_V02, {**arsip_v02, 'A': (0, 3, 1, 1), 'C': (0, None, None, None)})
        diff = indikasi.beda_dari_arsip(berubah, indikasi.hitung_siklus(berubah, by_code))
        self.assertEqual(sorted(zip(diff['kode'], diff['k'])), [('A', 0), ('C', 0)])
        tak_dikenal = siklus('v9')
        with self.assertRaises(ValueError):
            indikasi.beda_dari_arsip(tak_dikenal, table)

    def test_satuan_gabungan_memakai_nilai_tertinggi(self):
        table = indikasi.hitung_siklus(siklus(), indikasi.titik_per_kode(TITIK))
        units = indikasi.skor_satuan(table, {'A': 'A+B', 'B': 'A+B', 'C': 'C', 'D': 'D'}).set_index(['satuan', 'tanggal'])
        self.assertEqual(units.loc[('A+B', TANGGAL[1]), 'hujan_1hari'], 200)
        self.assertEqual(units.loc[('A+B', TANGGAL[1]), 'level_v1'], 3)
        self.assertTrue(math.isnan(units.loc[('C', TANGGAL[0]), 'level_v1']))


class PembandingTest(unittest.TestCase):
    """Skor pembanding protokol versi 1.1 (bagian 4.4): jumlah hujan 3 hari, hujan efektif
    3 hari cara BILEWS, dan ambang operasional BILEWS yang direkonstruksi."""

    def test_kolom_baku_tetap_dan_pembanding_menyusul(self):
        self.assertEqual(indikasi.KOLOM_SKOR, ('skor_pemicu', 'hujan_1hari', 'level_v1', 'level_v02', 'level_arsip'))
        self.assertEqual(indikasi.KOLOM_PEMBANDING, {indikasi.LONGSOR: ('hujan_3hari', 'ar3_bilews', 'bilews_op'), indikasi.BANJIR: ('hujan_3hari',)})
        by_code = indikasi.titik_per_kode(TITIK)
        longsor = indikasi.hitung_siklus(siklus(), by_code)
        self.assertEqual(list(longsor.columns), ['kode', 'tanggal', 'k', 'zona', 'skor_pemicu', 'hujan_1hari', 'level_v1', 'level_v02',
                                                 'hujan_3hari', 'ar3_bilews', 'bilews_op', 'level_arsip'])
        banjir = indikasi.hitung_siklus(siklus(), by_code, bahaya=indikasi.BANJIR)
        self.assertEqual(list(banjir.columns), ['kode', 'tanggal', 'k', 'zona', 'skor_pemicu', 'hujan_1hari', 'level_v1', 'level_v02', 'hujan_3hari', 'level_arsip'])

    def test_nilai_tertinggi_dari_titik_longsor(self):
        table = hitung()
        # Hari ke-0: titik pertama 40 mm setelah 20 dan 30 mm (jumlah 90; AR3 = 40 + 0,9*20 + 0,81*30 = 82,3);
        # titik kedua 120 mm setelah dua hari kering (jumlah 120; AR3 120). Keduanya melampaui kedua ambang Jawa (30 dan 64 mm).
        self.assertEqual(tuple(table.loc[('A', 0), ['hujan_3hari', 'ar3_bilews', 'bilews_op']]), (120.0, 120.0, 2.0))
        # Hari ke-1: 160 mm setelah 40 dan 20 mm di titik pertama.
        self.assertEqual(tuple(table.loc[('A', 1), ['hujan_3hari', 'ar3_bilews', 'bilews_op']]), (220.0, 212.2, 2.0))
        # Hari ke-2: 5 mm setelah 160 dan 40 mm. Hujan hari itu di bawah 30 mm, AR3 181,4 di atas 64 mm: satu ambang.
        self.assertEqual(tuple(table.loc[('A', 2), ['hujan_3hari', 'ar3_bilews', 'bilews_op']]), (205.0, 181.4, 1.0))
        # Hari ke-3: titik kedua kosong, titik pertama 0 mm setelah 5 dan 160 mm.
        self.assertEqual(tuple(table.loc[('A', 3), ['hujan_3hari', 'ar3_bilews', 'bilews_op']]), (165.0, 134.1, 1.0))

    def test_tanpa_zona_longsor_tetap_berskor(self):
        # B tidak punya titik longsor: levelnya 0, tetapi pembanding dihitung dari titik acuannya (60 mm setelah 10 dan 10 mm).
        row = hitung().loc[('B', 0)]
        self.assertEqual((row['level_v1'], row['hujan_3hari'], row['ar3_bilews'], row['bilews_op']), (0, 80.0, 77.1, 2.0))
        kosong = hitung().loc[('D', 0)]
        self.assertTrue(all(math.isnan(kosong[name]) for name in ('hujan_3hari', 'ar3_bilews', 'bilews_op')))

    def test_hari_sebelumnya_yang_kosong_dihitung_nol(self):
        rain = {**HUJAN, '1.100,100.100': [0, NAN, 20, 40, 0, 0, 0], '1.200,100.200': [NAN] * 7}
        row = hitung(siklus(hujan=rain)).loc[('A', 0)]
        self.assertEqual((row['hujan_3hari'], row['ar3_bilews'], row['bilews_op']), (60.0, 58.0, 1.0))

    def test_jumlah_dibulatkan_supaya_sama_dengan_ambangnya(self):
        # 0,3 + 0,2 + 0,1 dalam biner bukan 0,6; tanpa pembulatan nilai itu tidak sama dengan ambang 0,6.
        self.assertNotEqual(0.3 + (0.2 + 0.1), 0.6)
        rain = {**HUJAN, '1.100,100.100': [0, 0.1, 0.2, 0.3, 0, 0, 0], '1.200,100.200': [NAN] * 7}
        row = hitung(siklus(hujan=rain)).loc[('A', 0)]
        self.assertEqual(row['hujan_3hari'], 0.6)
        self.assertEqual(row['ar3_bilews'], 0.561)          # 0,3 + 0,9*0,2 + 0,81*0,1

    def test_ambang_bilews_mengikuti_pulau(self):
        # 31 mm setelah 40 dan 30 mm: AR3 = 91,3. Di Jawa (30 dan 64 mm) dua ambang terlampaui; di Sumatra
        # (32,86 dan 91,29 mm) hanya ambang 3 hari; di Kalimantan (33,47 dan 113,87 mm) tidak ada.
        points = [{'kode': kode, 'hazard': 'longsor', 'urutan': 1, 'kelas': 3, 'lat': 1.1, 'lon': 100.1} for kode in ('32.01', '13.06', '61.01', '51.01')]
        rain = {'1.100,100.100': [0, 30, 40, 31, 0, 0, 0]}
        table = indikasi.hitung_siklus(siklus(hujan=rain), indikasi.titik_per_kode(points)).set_index(['kode', 'k'])
        self.assertEqual(table.loc[('32.01', 0), 'ar3_bilews'], 91.3)
        self.assertEqual([table.loc[(kode, 0), 'bilews_op'] for kode in ('32.01', '13.06', '61.01')], [2.0, 1.0, 0.0])
        self.assertEqual(table.loc[('51.01', 0), 'bilews_op'], 2.0)      # pulau di luar tabel ambang memakai ambang Jawa
        # Kolom baku tidak bergantung pada pulau.
        self.assertEqual(len({table.loc[(kode, 0), 'skor_pemicu'] for kode in ('32.01', '13.06', '61.01', '51.01')}), 1)

    def test_banjir_hanya_jumlah_tiga_hari(self):
        titik = TITIK + [{'kode': 'E', 'hazard': 'banjir', 'urutan': 1, 'kelas': 3, 'lat': 1.1, 'lon': 100.1}]
        table = indikasi.hitung_siklus(siklus(), indikasi.titik_per_kode(titik), bahaya=indikasi.BANJIR).set_index(['kode', 'k'])
        self.assertEqual([table.loc[('E', k), 'hujan_3hari'] for k in range(4)], [90.0, 220.0, 205.0, 165.0])
        self.assertNotIn('bilews_op', table.columns)

    def test_satuan_gabungan_membawa_pembanding_bila_diminta(self):
        table = indikasi.hitung_siklus(siklus(), indikasi.titik_per_kode(TITIK))
        peta = {'A': 'A+B', 'B': 'A+B', 'C': 'C', 'D': 'D'}
        self.assertEqual(list(indikasi.skor_satuan(table, peta).columns), ['satuan', 'tanggal', *indikasi.KOLOM_SKOR])
        kolom = indikasi.KOLOM_SKOR + indikasi.KOLOM_PEMBANDING[indikasi.LONGSOR]
        units = indikasi.skor_satuan(table, peta, kolom).set_index(['satuan', 'tanggal'])
        self.assertEqual(list(units.columns), list(kolom))
        self.assertEqual(units.loc[('A+B', TANGGAL[0]), 'hujan_3hari'], 120.0)          # A 120, B 80
        self.assertEqual(units.loc[('A+B', TANGGAL[1]), 'hujan_3hari'], 220.0)


class BanjirTest(unittest.TestCase):
    """Hitung ulang untuk banjir (PROTOKOL_BANJIR.md bagian 4.2): titik pantau banjir, kelas
    bahaya banjir, aturan yang berjalan tanpa akumulasi 3 hari, dan calon aturan."""

    # E: satu titik banjir kelas tinggi dengan hujan yang sama seperti titik longsor A.
    TITIK_BANJIR = TITIK + [{'kode': 'E', 'hazard': 'banjir', 'urutan': 1, 'kelas': 3, 'lat': 1.1, 'lon': 100.1}]

    def hitung(self, cycle: indikasi.Siklus | None = None):
        table = indikasi.hitung_siklus(cycle or siklus(), indikasi.titik_per_kode(self.TITIK_BANJIR), bahaya=indikasi.BANJIR)
        return table.set_index(['kode', 'k'])

    def test_level_dari_titik_banjir_dan_kelas_banjirnya(self):
        table = self.hitung()
        trigger = indikasi.PEMICU_V1
        # Hari ke-0: 40 mm setelah 20+30 mm. Aturan yang berjalan butuh >= 50 mm: Normal. Calon aturan: tingkat pemicu 2 x kelas tinggi.
        first = table.loc[('E', 0)]
        self.assertTrue(first['zona'])
        self.assertAlmostEqual(first['skor_pemicu'], trigger.skor(40, 50), places=12)
        self.assertEqual((first['level_v02'], first['level_v1']), (0, 2))
        # Hari ke-1: 160 mm (ekstrem) setelah 60 mm: keduanya level 3.
        self.assertEqual(tuple(table.loc[('E', 1), ['level_v02', 'level_v1']]), (3, 3))
        # B: 200 mm setelah dua hari kering di kelas sedang. Aturan yang berjalan: ekstrem x sedang = 2; pemicunya di bawah ambang.
        self.assertEqual(tuple(table.loc[('B', 1), ['level_v02', 'level_v1']]), (2, 0))
        self.assertEqual(table.loc[('B', 1), 'hujan_1hari'], 200)

    def test_aturan_banjir_tanpa_akumulasi_tiga_hari(self):
        banjir = self.hitung()
        # Hari ke-2: 5 mm setelah 160+40 mm. Untuk banjir tidak ada aturan akumulasi, jadi aturan yang berjalan Normal ...
        self.assertEqual(banjir.loc[('E', 2), 'level_v02'], 0)
        # ... sedangkan calon aturan masih menyala karena hujan dua hari sebelumnya (tingkat pemicu 1 x kelas tinggi).
        self.assertEqual(banjir.loc[('E', 2), 'level_v1'], 1)
        # Titik yang sama dihitung sebagai titik longsor (A): aturan v0.2 longsor menghitung akumulasi 3 hari sebagai "lebat".
        self.assertEqual(hitung().loc[('A', 2), 'level_v02'], 1)

    def test_tanpa_titik_banjir_selalu_normal_tetapi_tetap_berskor(self):
        table = self.hitung()
        row = table.loc[('A', 1)]                     # A hanya punya titik longsor dan acuan
        self.assertFalse(row['zona'])
        self.assertEqual((row['level_v1'], row['level_v02']), (0, 0))
        self.assertEqual(row['hujan_1hari'], 160)
        self.assertTrue(math.isnan(table.loc[('D', 0), 'level_v02']))       # tidak ada hujan sama sekali

    def test_dicocokkan_dengan_level_banjir_terarsip_di_kedua_versi_aturan(self):
        by_code = indikasi.titik_per_kode(self.TITIK_BANJIR)
        table = indikasi.hitung_siklus(siklus(), by_code, bahaya=indikasi.BANJIR)
        arsip = {kode: tuple(None if math.isnan(v) else int(v) for v in group.sort_values('k')['level_v02']) for kode, group in table.groupby('kode')}
        self.assertEqual(arsip['E'], (0, 3, 0, 0))
        for aturan in (indikasi.ATURAN_V02, indikasi.ATURAN_V1):
            # Level longsor terarsip sengaja diisi lain: untuk banjir yang dibaca hanya level banjir.
            base = siklus(aturan, {kode: (9, 9, 9, 9) for kode in arsip})
            cycle = indikasi.Siklus(base.init, base.aturan, base.sidik_titik, base.hilang, base.lalu, base.tanggal, base.level_arsip, base.hujan, level_arsip_banjir=arsip)
            again = indikasi.hitung_siklus(cycle, by_code, bahaya=indikasi.BANJIR)
            self.assertTrue(indikasi.beda_dari_arsip(cycle, again, indikasi.BANJIR).empty, aturan)
            berubah = indikasi.Siklus(base.init, base.aturan, base.sidik_titik, base.hilang, base.lalu, base.tanggal, base.level_arsip, base.hujan,
                                      level_arsip_banjir={**arsip, 'E': (1, 3, 0, 0)})
            diff = indikasi.beda_dari_arsip(berubah, indikasi.hitung_siklus(berubah, by_code, bahaya=indikasi.BANJIR), indikasi.BANJIR)
            self.assertEqual(sorted(zip(diff['kode'], diff['k'])), [('E', 0)], aturan)
        tak_dikenal = siklus('v9')
        with self.assertRaises(ValueError):
            indikasi.beda_dari_arsip(tak_dikenal, table, indikasi.BANJIR)

    def test_sejak_v11_level_banjir_terarsip_adalah_tingkat_pemicu_kali_kelas_bahaya(self):
        by_code = indikasi.titik_per_kode(self.TITIK_BANJIR)
        table = indikasi.hitung_siklus(siklus(), by_code, bahaya=indikasi.BANJIR)

        def level(column: str) -> dict:
            return {kode: tuple(None if math.isnan(v) else int(v) for v in group.sort_values('k')[column]) for kode, group in table.groupby('kode')}

        lama, baru = level('level_v02'), level('level_v1')
        self.assertNotEqual(lama['E'], baru['E'])
        base = siklus(indikasi.ATURAN_V11, {kode: (9, 9, 9, 9) for kode in baru})

        def cycle(arsip_banjir: dict) -> indikasi.Siklus:
            return indikasi.Siklus(base.init, base.aturan, base.sidik_titik, base.hilang, base.lalu, base.tanggal, base.level_arsip, base.hujan,
                                   level_arsip_banjir=arsip_banjir)

        cocok = cycle(baru)
        self.assertTrue(indikasi.beda_dari_arsip(cocok, indikasi.hitung_siklus(cocok, by_code, bahaya=indikasi.BANJIR), indikasi.BANJIR).empty)
        # Siklus v1.1 yang masih menyimpan level aturan lama harus terlihat berbeda.
        salah = cycle(lama)
        diff = indikasi.beda_dari_arsip(salah, indikasi.hitung_siklus(salah, by_code, bahaya=indikasi.BANJIR), indikasi.BANJIR)
        self.assertIn('E', set(diff['kode']))


class BacaTest(unittest.TestCase):
    def tulis(self, folder: Path, jam: str, meta: dict, rows: list) -> Path:
        target = folder / '2026' / '11' / '10'
        target.mkdir(parents=True, exist_ok=True)
        (target / f'{jam}-hujan.jsonl').write_text('\n'.join(json.dumps(row) for row in rows) + '\n', encoding='utf-8')
        file = target / f'{jam}.json'
        file.write_text(json.dumps(meta), encoding='utf-8')
        return file

    def test_baca_siklus_dan_daftar(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            meta = {
                'model_init': '2026-11-10T12:00:00.000Z', 'rules_version': 'v0.2', 'titik_pantau': {'count': 2, 'sha256': 'abc'}, 'locations_missing': 1,
                'past_dates': ['2026-11-08', '2026-11-09', '2026-11-10'], 'dates': ['2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14'],
                'hujan_file': '12Z-hujan.jsonl', 'wilayah': [{'kode': 'A', 'longsor': [0, 1, None, 0], 'banjir': [1, 0, None, 2]}, {'kode': 'B', 'longsor': [0, 0, 0, 0]}],
            }
            file = self.tulis(folder, '12Z', meta, [[1.1, 100.1, 0, 1.5, 2, 3, 4, 5, 6], [1.2, 100.2, None, None, None, None, None, None, None]])
            (folder / 'status.json').write_text('{}', encoding='utf-8')
            self.assertEqual(indikasi.daftar_siklus(folder), [file])
            cycle = indikasi.baca_siklus(file)
        self.assertEqual((cycle.jam, cycle.aturan, cycle.hilang, cycle.sidik_titik), (12, 'v0.2', 1, 'abc'))
        # Siklus 12Z baru tersedia lewat tengah malam WIB: tanggal prakiraan pertamanya hari berikutnya.
        self.assertEqual(cycle.tanggal[0], date(2026, 11, 11))
        self.assertEqual(cycle.level_arsip['A'], (0, 1, None, 0))
        self.assertEqual(cycle.level_arsip_banjir, {'A': (1, 0, None, 2)})      # B tidak punya level banjir di berkas
        self.assertEqual(list(cycle.hujan), ['1.100,100.100'])       # baris yang seluruhnya kosong tidak ikut
        self.assertEqual(cycle.hujan['1.100,100.100'][1], 1.5)

    def test_berkas_pertama_dan_lebar_yang_salah(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            meta = {'model_init': '2026-10-01T00:00:00.000Z', 'rules_version': 'v0.2', 'locations_failed': 0, 'past_dates': ['2026-09-30'], 'dates': ['2026-10-01'], 'wilayah': []}
            cycle = indikasi.baca_siklus(self.tulis(folder, '00Z', meta, [[1.1, 100.1, 0, 5]]))
            self.assertEqual((cycle.hilang, cycle.sidik_titik, cycle.jam), (0, None, 0))
            terlalu_lebar = self.tulis(folder, '06Z', meta, [[1.1, 100.1, 0, 5, 7]])
            with self.assertRaises(ValueError):
                indikasi.baca_siklus(terlalu_lebar)


if __name__ == '__main__':
    unittest.main()
