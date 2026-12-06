"""Uji skrip 08 (RQ-L4) dengan berita dan siklus buatan: jendela dan terbitan, rujukan,
daftar kejadian, lembar audit, seluruh analisis, kendali negatif, kunci protokol, dan
tulisan hasilnya.

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import importlib.util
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

from sigap_riset import berita, indikasi, longsor  # noqa: E402

# Nama skrip diawali angka, jadi dimuat lewat importlib.
_spec = importlib.util.spec_from_file_location('verifikasi_prakiraan', RESEARCH / '08_verifikasi_prakiraan.py')
v = importlib.util.module_from_spec(_spec)
sys.modules['verifikasi_prakiraan'] = v
_spec.loader.exec_module(v)

NAN = float('nan')
WILAYAH = [
    {'kode': '32.01', 'nama': 'Kabupaten Bogor', 'tingkat': 'kabupaten', 'provinsi': 'Jawa Barat'},
    {'kode': '32.71', 'nama': 'Kota Bogor', 'tingkat': 'kota', 'provinsi': 'Jawa Barat'},
    {'kode': '32.05', 'nama': 'Kabupaten Garut', 'tingkat': 'kabupaten', 'provinsi': 'Jawa Barat'},
    {'kode': '33.04', 'nama': 'Kabupaten Banjarnegara', 'tingkat': 'kabupaten', 'provinsi': 'Jawa Tengah'},
    {'kode': '13.06', 'nama': 'Kabupaten Agam', 'tingkat': 'kabupaten', 'provinsi': 'Sumatera Barat'},
]
NAMA = {w['kode']: w['nama'] for w in WILAYAH}
POLOS = {'32.01': 'Bogor', '32.05': 'Garut', '33.04': 'Banjarnegara', '13.06': 'Agam'}
BOGOR = '32.01+32.71'
BAGIAN = v.Bagian('uji', date(2026, 10, 3), date(2026, 11, 30), None, 'rq_l4_uji')
# Kejadian buatan: (kode kab/kota yang disebut, tanggal terbit berita pertama).
KEJADIAN = [
    ('32.05', date(2026, 10, 6)), ('32.05', date(2026, 11, 12)), ('32.05', date(2026, 11, 26)),
    ('32.01', date(2026, 10, 14)), ('32.01', date(2026, 11, 5)),
    ('33.04', date(2026, 10, 14)), ('33.04', date(2026, 11, 19)),
    ('13.06', date(2026, 10, 22)), ('13.06', date(2026, 11, 3)), ('13.06', date(2026, 11, 26)),
]


def berita_buatan(kode: str, day: date, source: str, title: str | None = None, jenis: str = 'kejadian') -> dict:
    text = title or f'Longsor Timbun Jalan di {POLOS[kode]}'
    tags = [{'kode': kode, 'nama': NAMA[kode], 'keyakinan': 'rendah'}]
    if kode == '32.01':
        tags.append({'kode': '32.71', 'nama': NAMA['32.71'], 'keyakinan': 'rendah'})
    return {
        'guid': f'{text}|{source}|{day}', 'title': f'{text} - {source}', 'link': f'https://news.example.com/{kode}/{day}/{source[-1]}', 'source': source,
        'source_url': f'https://www.{source.lower().replace(" ", "")}.id', 'published_at': f'{day.isoformat()}T03:00:00.000Z',
        'luar_negeri': False, 'indonesia': True, 'jenis': jenis, 'kab_kota': tags, 'provinsi': [],
    }


def semua_berita() -> list[dict]:
    items = []
    for kode, day in KEJADIAN:
        items += [berita_buatan(kode, day, 'Media A'), berita_buatan(kode, day, 'Media B')]
    # Berita lanjutan di Garut seminggu setelah kejadian pertama: tidak jadi kasus, tetapi
    # jendela rujukan di sekitarnya dibuang.
    items.append(berita_buatan('32.05', date(2026, 10, 13), 'Media A', 'SAR Hentikan Pencarian Korban Longsor Garut'))
    return items


NILAI_TINGGI = (3.5, 120.0, 2.0, 1.0, 1.0)


def skor_buatan(tinggi=lambda satuan, day: False, nilai: tuple = NILAI_TINGGI, awal: date = date(2026, 9, 25), akhir: date = date(2026, 12, 5)) -> dict:
    """Skor per siklus: `nilai` (urutan indikasi.KOLOM_SKOR) di (satuan, tanggal) yang
    diminta, nilai rendah di lainnya."""
    units = sorted(set(berita.peta_satuan(WILAYAH).values()))
    scores = {}
    for j in range((akhir - awal).days + 1):
        first = awal + timedelta(days=j)
        for jam in (0, 12):
            cycle = {}
            for unit in units:
                for k in range(4):
                    day = first + timedelta(days=k)
                    cycle[(unit, day)] = nilai if tinggi(unit, day) else (1.0, 5.0, 0.0, 0.0, 0.0)
            scores[(jam, first)] = cycle
    return scores


def hari_kejadian() -> set:
    peta = berita.peta_satuan(WILAYAH)
    return {(peta[kode], day - timedelta(days=1)) for kode, day in KEJADIAN}


class JendelaTest(unittest.TestCase):
    def test_terbitan(self):
        self.assertEqual(v.UTAMA.nama, '00Z+1')
        self.assertAlmostEqual(v.UTAMA.jam_sebelum_jendela, 24 - 13 - 40 / 60)
        self.assertLess(v.Terbitan(12, 0).jam_sebelum_jendela, 0)       # jendela sudah berjalan ketika siklus tersedia
        self.assertEqual([t.nama for t in v.TERBITAN], ['12Z+0', '00Z+1', '12Z+1', '00Z+2', '12Z+2'])
        leads = [t.jam_sebelum_jendela for t in v.TERBITAN]
        self.assertEqual(leads, sorted(leads))

    def test_jendela_dan_rujukan_bersih(self):
        self.assertEqual(v.jendela(date(2026, 11, 12), 2), [date(2026, 11, 11), date(2026, 11, 12)])
        self.assertEqual(v.jendela(date(2026, 11, 12), 1), [date(2026, 11, 12)])
        hari = {'X': {date(2026, 11, 6), date(2026, 11, 18)}}
        # Berita 6 Nov terbit sehari setelah jendela (4, 5 Nov): jendela itu dibuang.
        self.assertFalse(v.bersih('X', date(2026, 11, 5), hari, 2))
        self.assertTrue(v.bersih('X', date(2026, 11, 4), hari, 2))
        self.assertFalse(v.bersih('X', date(2026, 11, 19), hari, 2))    # berita pada hari pertama jendela
        self.assertTrue(v.bersih('X', date(2026, 11, 20), hari, 2))
        self.assertFalse(v.bersih('X', date(2026, 11, 20), hari, 3))    # jendela 3 hari menjangkau 18 Nov
        self.assertEqual(v.rujukan_bersih('X', date(2026, 11, 12), hari, 2), [date(2026, 11, 26)])
        self.assertEqual(v.rujukan_bersih('Y', date(2026, 11, 12), hari, 2), [date(2026, 11, 5), date(2026, 11, 19), date(2026, 11, 26)])

    def test_nilai_jendela_memilih_siklus_menurut_tanggal_prakiraan_pertama(self):
        target = date(2026, 11, 12)
        days = [target - timedelta(days=1), target]

        def siklus(first: date, values: dict) -> dict:
            return {('X', first + timedelta(days=k)): values.get(k, (1.0, 5.0, 0.0, 0.0, 0.0)) for k in range(4)}

        scores = {
            (0, date(2026, 11, 10)): siklus(date(2026, 11, 10), {1: (2.0, 30.0, 1.0, 0.0, 0.0), 2: (3.0, 20.0, 0.0, 1.0, NAN)}),
            (12, date(2026, 11, 11)): siklus(date(2026, 11, 11), {0: (9.0, 9.0, 3.0, 3.0, 3.0)}),
            (0, date(2026, 11, 9)): siklus(date(2026, 11, 9), {}),
        }
        utama = v.nilai_jendela(scores, 'X', target, 2, v.UTAMA)
        self.assertEqual((utama['skor_pemicu'], utama['hujan_1hari'], utama['level_v1'], utama['level_v02']), (3.0, 30.0, 1.0, 1.0))
        self.assertTrue(math.isnan(utama['level_arsip']))               # satu hari kosong: skor itu kosong, yang lain tetap
        self.assertEqual(days[0] - timedelta(days=1), date(2026, 11, 10))
        self.assertEqual(v.nilai_jendela(scores, 'X', target, 2, v.Terbitan(12, 0))['skor_pemicu'], 9.0)
        self.assertEqual(v.nilai_jendela(scores, 'X', target, 2, v.Terbitan(0, 2))['skor_pemicu'], 1.0)
        for kosong in (v.nilai_jendela(scores, 'X', target, 2, v.Terbitan(12, 1)),       # siklusnya tidak ada
                       v.nilai_jendela(scores, 'Y', target, 2, v.UTAMA),                 # satuannya tidak ada
                       v.nilai_jendela(scores, 'X', target, 3, v.Terbitan(0, 2))):       # jendela melewati hari ke-4 siklus
            self.assertTrue(all(math.isnan(value) for value in kosong.values()))

    def test_cews_jendela(self):
        levels = {('32.01', 2026, 11, 2): 1, ('32.71', 2026, 11, 2): 2}
        data = (levels, {(2026, 11, 1), (2026, 11, 2)})
        self.assertEqual(v.cews_jendela(data, BOGOR, date(2026, 11, 12), 2), 2.0)
        self.assertEqual(v.cews_jendela(data, BOGOR, date(2026, 11, 11), 2), 2.0)       # 10 Nov di dasarian I (0), 11 Nov di dasarian II
        self.assertEqual(v.cews_jendela(data, '32.05', date(2026, 11, 12), 2), 0.0)     # tidak tercantum = aman
        self.assertTrue(math.isnan(v.cews_jendela(data, BOGOR, date(2026, 11, 21), 2)))  # dasarian III tanpa produk
        self.assertTrue(math.isnan(v.cews_jendela(None, BOGOR, date(2026, 11, 12), 2)))


class InventarisTest(unittest.TestCase):
    def test_tabel_inventaris(self):
        table = v.tabel_inventaris(semua_berita(), WILAYAH, BAGIAN).set_index('id')
        self.assertEqual(len(table), len(KEJADIAN))
        self.assertEqual(table.loc[f'{BOGOR}_2026-10-14', 'nama'], 'Bogor (kabupaten dan kota)')
        self.assertEqual(table.loc['32.05_2026-11-12', 'n_penerbit'], 2)
        # Garut 6 Okt: rujukan 13 Okt dibuang (berita lanjutan terbit hari itu), 20 dan 27 Okt tinggal.
        self.assertEqual(table.loc['32.05_2026-10-06', 'rujukan'], '2026-10-20;2026-10-27')
        # Garut 12 Nov: 26 Nov adalah kasus lain, jadi bukan rujukan.
        self.assertEqual(table.loc['32.05_2026-11-12', 'rujukan'], '2026-11-05;2026-11-19')
        # Di luar periode: tidak ikut.
        sempit = v.Bagian('uji', date(2026, 11, 1), date(2026, 11, 30), None, 'x')
        self.assertEqual(len(v.tabel_inventaris(semua_berita(), WILAYAH, sempit)), 6)
        self.assertEqual(len(v.tabel_inventaris(semua_berita(), WILAYAH, BAGIAN, min_penerbit=3)), 0)

    def test_lembar_audit_tanpa_skor(self):
        items = semua_berita()
        table = v.tabel_inventaris(items, WILAYAH, BAGIAN)
        sheet = v.lembar_audit(items, WILAYAH, table)
        self.assertEqual(sorted(sheet['id']), sorted(table['id']))
        self.assertNotEqual(list(sheet['id']), list(table['id']))                  # urutan diacak
        self.assertEqual(list(sheet['id']), list(v.lembar_audit(items, WILAYAH, table)['id']))   # dan tetap antarjalan
        self.assertTrue((sheet[v.KOLOM_AUDIT] == '').all().all())
        self.assertFalse({'skor_pemicu', 'level_v1', 'level_v02', 'hujan_1hari'} & set(sheet.columns))
        self.assertIn('Longsor Timbun Jalan di Garut (Media A)', sheet.set_index('id').loc['32.05_2026-11-12', 'judul'])
        # Halaman formulir: nomor dan urutan yang sama, tiap judul sebagai tautan, tanpa skor,
        # dan unduhannya bernama sama dengan lembar audit bagian itu.
        page = v.halaman_audit(items, WILAYAH, sheet, BAGIAN)
        self.assertEqual(page.count('<section class="ep"'), len(sheet))
        self.assertEqual(page.count('<a href="https://news.example.com/'), 2 * len(sheet))
        first = sheet.iloc[0]
        self.assertIn(f'<section class="ep" data-id="{first["id"]}"><div><h2>1. {first["nama"]} · berita pertama {first["awal"]}</h2>', page)
        sebelumnya = (date.fromisoformat(first['awal']) - timedelta(days=1)).isoformat()
        self.assertIn(f'data-tanggal="{sebelumnya}">sehari sebelumnya</button>', page)
        self.assertIn('Unduh rq_l4_uji_audit.csv', page)
        self.assertNotRegex(page, r'skor|level_v|hujan_1hari')

    def test_bagian_b_butuh_akhir_bulan(self):
        self.assertIs(v.bagian_dari('a', None), v.BAGIAN_A)
        self.assertEqual(v.bagian_dari('b', '2026-12-31').stem, 'rq_l4_b')
        self.assertEqual(v.bagian_dari('b', '2027-02-28').awal, date(2026, 12, 1))
        for salah in (None, '2026-12-30', '2026-11-30'):
            with self.assertRaises(SystemExit):
                v.bagian_dari('b', salah)

    def test_inventaris_bagian_b_menunggu_berita_lengkap(self):
        bagian = v.bagian_dari('b', '2026-12-31')
        with mock.patch.object(v, 'sekarang', return_value=pd.Timestamp('2027-01-02T10:00:00Z').to_pydatetime()), \
                mock.patch.object(v, 'salin_arsip', side_effect=AssertionError('tidak boleh mengambil arsip')), self.assertRaises(SystemExit):
            v.langkah_inventaris(bagian)


class AnalisisTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.items = semua_berita()
        events = hari_kejadian()
        cls.scores = skor_buatan(lambda unit, day: (unit, day) in events)
        cls.cews = ({}, {(2026, 10, n) for n in (1, 2, 3)} | {(2026, 11, 2), (2026, 11, 3)})
        with mock.patch.object(v, 'N_ACAK', 20):
            cls.table, cls.keputusan, cls.per_kasus = v.analisis(BAGIAN, cls.items, WILAYAH, cls.scores, cls.cews, None)

    def baris(self, bagian: str, **kwargs) -> pd.Series:
        part = self.table[self.table['bagian'] == bagian]
        for column, value in kwargs.items():
            part = part[part[column] == value]
        self.assertEqual(len(part), 1, f'{bagian} {kwargs}')
        return part.iloc[0]

    def test_skor_yang_tinggi_di_hari_kejadian_memberi_auc_satu(self):
        self.assertTrue(self.keputusan['H4a'])
        self.assertFalse(self.keputusan['H4b'])      # kedua aturan sama-sama menyala di hari kejadian: tidak ada selisih
        row = self.baris('auc', skor='skor_pemicu')
        self.assertEqual((row['nilai'], row['n_kasus']), (1.0, len(KEJADIAN)))
        self.assertEqual(self.baris('auc', skor='level_v1')['nilai'], 1.0)
        diff = self.baris('selisih', skor='level_v1', pembanding='level_v02')
        self.assertAlmostEqual(diff['nilai'], 0.0)                                   # keduanya menyala di hari yang sama
        self.assertEqual(self.baris('hipotesis', skor='H4a', analisis='klaster_prov')['nilai'], 1.0)
        # CEWS tidak pernah menyala: semua seri, AUC 0,5; dasarian I November tanpa produk, kasus 3 dan 5 Nov tidak ikut.
        cews = self.baris('auc', skor='cews')
        self.assertEqual((cews['nilai'], cews['n_kasus']), (0.5, len(KEJADIAN) - 2))

    def test_h4b_terdukung_bila_hanya_aturan_baru_yang_menyala(self):
        events = hari_kejadian()
        scores = skor_buatan(lambda unit, day: (unit, day) in events, nilai=(3.5, 40.0, 2.0, 0.0, 0.0))
        with mock.patch.object(v, 'N_ACAK', 5):
            table, keputusan, _ = v.analisis(BAGIAN, self.items, WILAYAH, scores, None, None)
        self.assertTrue(keputusan['H4b'])
        diff = table[(table['bagian'] == 'selisih') & (table['skor'] == 'level_v1') & (table['pembanding'] == 'level_v02')].iloc[0]
        self.assertEqual((diff['a'], diff['b'], diff['nilai']), (1.0, 0.5, 0.5))

    def test_terbitan_dan_laju(self):
        for terbitan in v.TERBITAN:
            self.assertEqual(self.baris('terbitan', terbitan=terbitan.nama, skor='skor_pemicu')['nilai'], 1.0)
        laju = self.baris('laju', skor='level_v1', analisis='level >= 1')
        self.assertEqual((laju['a'], laju['b'], laju['nilai']), (1.0, 0.0, 1.0))
        self.assertEqual(self.baris('laju', skor='level_v02', analisis='level >= 2')['a'], 0.0)
        # Semua jendela: 4 satuan x 59 hari; tiap hari kejadian menyalakan dua jendela.
        self.assertEqual(laju['n_jendela'], 4 * 59)
        self.assertAlmostEqual(laju['laju_semua'], 2 * len(KEJADIAN) / (4 * 59))

    def test_sensitivitas_dan_kendali_negatif(self):
        names = set(self.table.loc[self.table['bagian'] == 'sensitivitas', 'analisis'])
        self.assertLessEqual({'penerbit >= 1', 'penerbit >= 3', 'jeda episode 7 hari', 'jendela 1 hari', 'jendela 3 hari', 'tanpa satuan kabupaten+kota',
                              'bulan 2026-10', 'bulan 2026-11', 'bobot sama per tanggal'}, names)
        self.assertNotIn('lolos audit manual', names)
        self.assertEqual(self.baris('sensitivitas', analisis='penerbit >= 3', skor='skor_pemicu')['n_kasus'], 0)
        self.assertEqual(self.baris('sensitivitas', analisis='tanpa satuan kabupaten+kota', skor='skor_pemicu')['n_kasus'], len(KEJADIAN) - 2)
        # Jendela 1 hari hanya memuat tanggal terbit, sedangkan skor tinggi ada di hari sebelumnya.
        self.assertEqual(self.baris('sensitivitas', analisis='jendela 1 hari', skor='skor_pemicu')['nilai'], 0.5)
        self.assertEqual(self.baris('sensitivitas', analisis='jendela 3 hari', skor='skor_pemicu')['nilai'], 1.0)
        neg = self.baris('kendali_negatif')
        self.assertEqual((neg['n'], neg['rata'], bool(neg['lulus'])), (20, 0.5, True))

    def test_per_kasus(self):
        self.assertEqual(len(self.per_kasus), len(KEJADIAN))
        self.assertTrue((self.per_kasus['konkordansi'] == 1.0).all())
        self.assertTrue((self.per_kasus['skor_pemicu'] == 3.5).all())

    def test_skor_tanpa_hubungan_tidak_terdukung(self):
        rng = np.random.default_rng(3)
        noise = {}

        def acak(unit, day):
            return noise.setdefault((unit, day), bool(rng.integers(2)))

        with mock.patch.object(v, 'N_ACAK', 5):
            table, keputusan, _ = v.analisis(BAGIAN, self.items, WILAYAH, skor_buatan(acak), None, None)
        self.assertFalse(keputusan['H4a'])
        self.assertFalse(keputusan['H4b'])
        row = table[(table['bagian'] == 'auc') & (table['skor'] == 'skor_pemicu')].iloc[0]
        self.assertLess(abs(row['nilai'] - 0.5), 0.35)
        self.assertTrue(table.loc[table['skor'] == 'cews', 'nilai'].isna().all())      # tanpa data CEWS

    def test_audit_menambah_baris_tanpa_mengubah_yang_lama(self):
        sheet = v.lembar_audit(self.items, WILAYAH, v.tabel_inventaris(self.items, WILAYAH, BAGIAN)).set_index('id')
        sheet.loc['32.05_2026-11-12', v.KOLOM_AUDIT] = ['ya', '2026-11-11', 'ya', '']
        sheet.loc['13.06_2026-11-03', v.KOLOM_AUDIT] = ['Ya', '2026-11-03', 'ya', '']
        sheet.loc['33.04_2026-10-14', v.KOLOM_AUDIT] = ['ya', '2026-10-10', 'ya', 'berita terlambat']
        sheet.loc['32.05_2026-10-06', v.KOLOM_AUDIT] = ['tidak', '', '', 'berita lanjutan']
        sheet.loc['13.06_2026-10-22', v.KOLOM_AUDIT] = ['ya', '', 'tidak', 'kecamatan senama']
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / 'audit.csv'
            self.assertIsNone(v.baca_audit(file))
            sheet.reset_index()[['no', 'id', 'nama', 'awal', 'judul', 'tautan', *v.KOLOM_AUDIT]].to_csv(file, index=False, encoding='utf-8-sig')
            audit = v.baca_audit(file)
        ringkas = v.ringkas_audit(audit)
        self.assertEqual((ringkas['n'], ringkas['longsor_baru'], ringkas['kab_kota_benar'], ringkas['bertanggal'], ringkas['dalam_jendela'], ringkas['lolos']), (5, 4, 3, 3, 2, 2))
        self.assertEqual(ringkas['selang'], {0: 1, 1: 1, 4: 1})
        with mock.patch.object(v, 'N_ACAK', 20):
            table, _, _ = v.analisis(BAGIAN, self.items, WILAYAH, self.scores, self.cews, audit)
        row = table[(table['analisis'] == 'lolos audit manual') & (table['skor'] == 'skor_pemicu')].iloc[0]
        self.assertEqual((row['n_kasus'], row['nilai']), (2, 1.0))
        self.assertEqual(v.beda_dari_hasil_lama(self.table, table), [])               # baris lama terulang persis
        berubah = table.copy()
        berubah.loc[(berubah['bagian'] == 'auc') & (berubah['skor'] == 'level_v02'), 'nilai'] = 0.9
        self.assertEqual(v.beda_dari_hasil_lama(self.table, berubah), [f'auc | utama | {v.UTAMA.nama} | level_v02 | '])

    def test_tulisan_hasil(self):
        meta = {
            'bagian': BAGIAN, 'dihitung': '2026-12-07 00:00 UTC', 'n_siklus': 133, 'sel': 100, 'sel_cocok': 100, 'siklus_hilang': '', 'aturan': {'v0.2': 133}, 'audit': None,
            'kunci': {name: {'commit': 'a' * 40, 'waktu': '2026-12-07T03:00:00+07:00'} for name in ('protokol', 'kejadian', 'inventaris')},
            'inventaris': {'arsip': {'commit': 'b' * 40, 'waktu': '2026-12-06T18:45:44Z'}, 'definisi': {'min_penerbit': 2}, 'berita': 21, 'kejadian_luas': 21, 'kejadian_ketat': 20,
                           'sel': 10, 'sel_cukup_penerbit': 10, 'episode': 10, 'satuan': 4, 'tanggal_awal_berbeda': 8, 'episode_berujukan': 10},
        }
        text = v.markdown(self.table, self.keputusan, meta)
        self.assertNotRegex(text, r'\bnan\b')
        self.assertIn('| H4a | AUC pemicu SIGAP-L | 10 (8) | 1.000 [1.000, 1.000] | 1.000 [1.000, 1.000] | batas bawah > 0,5 | terdukung |', text)
        self.assertIn('| 00Z+1 (utama) | +10.3 jam |', text)
        self.assertIn('Belum diisi.', text)
        self.assertIn('| penerbit >= 3 | – [–, –] | – [–, –] | – [–, –] | 0 (0) |', text)
        with_audit = v.markdown(self.table, self.keputusan, {**meta, 'audit': {'n': 5, 'longsor_baru': 4, 'kab_kota_benar': 3, 'bertanggal': 3, 'dalam_jendela': 2, 'selang': {0: 1, 1: 1, 4: 1}, 'lolos': 2}})
        self.assertIn('5 episode sudah dinilai', with_audit)
        self.assertNotIn('Belum diisi.', with_audit)


class KunciTest(unittest.TestCase):
    def test_uji_menolak_sebelum_protokol_dikunci(self):
        with mock.patch.object(longsor, 'kunci_berkas', side_effect=longsor.ProtokolBelumDikunci('belum dikomit')), \
                mock.patch.object(v, 'salin_arsip', side_effect=AssertionError('tidak boleh membaca arsip')), self.assertRaises(SystemExit) as raised:
            v.langkah_uji(v.BAGIAN_A, acak=False, timpa=False)
        self.assertIn('belum dikomit', str(raised.exception))

    def test_kunci_berkas_menolak_berkas_yang_tidak_ada(self):
        with self.assertRaises(longsor.ProtokolBelumDikunci):
            longsor.kunci_berkas(RESEARCH / 'tidak-ada.md')

    def test_hitung_ulang_yang_tidak_cocok_menghentikan_uji(self):
        cocok = pd.DataFrame({'beda': [0, 0], 'sidik_titik_sama': [True, True]})
        v.pastikan_cocok(cocok)
        for column, value in (('beda', 3), ('sidik_titik_sama', False)):
            tidak_cocok = cocok.assign(**{column: [value, cocok[column][1]]})
            with self.assertRaises(SystemExit):
                v.pastikan_cocok(tidak_cocok)

    def test_siklus_hilang(self):
        have = [(jam, date(2026, 10, 1) + timedelta(days=j)) for j in range(70) for jam in (0, 12)]
        have.remove((12, date(2026, 10, 20)))
        table = pd.DataFrame(have, columns=['jam', 'tanggal_pertama'])
        # 12Z tanggal pertama 1 Okt adalah siklus 30 Sep, sebelum arsip mulai: bukan siklus yang hilang.
        self.assertEqual(v.siklus_hilang(table, v.BAGIAN_A), ['12Z 2026-10-20'])

    def test_commit_inventaris(self):
        with tempfile.TemporaryDirectory() as tmp:
            bagian = v.Bagian('A', date(2026, 10, 3), date(2026, 11, 30), 'c' * 40, 'rq_l4_uji')
            with mock.patch.object(v, 'RESULTS', Path(tmp)):
                self.assertEqual(v.commit_inventaris(bagian), 'c' * 40)            # belum ada berkas: commit yang ditetapkan
                (Path(tmp) / 'rq_l4_uji_inventaris.json').write_text('{"arsip": {"commit": "' + 'd' * 40 + '"}}', encoding='utf-8')
                with self.assertRaises(SystemExit):
                    v.commit_inventaris(bagian)                                    # disusun dari arsip lain
                belum_disusun = v.Bagian('B', v.AWAL_B, date(2026, 12, 31), None, 'tidak_ada')
                with self.assertRaises(SystemExit):
                    v.commit_inventaris(belum_disusun)                             # bagian B tanpa berkas inventaris


class SkorSiklusTest(unittest.TestCase):
    def test_skor_semua_siklus_dari_berkas(self):
        import json
        points = [
            {'kode': '32.01', 'hazard': 'longsor', 'urutan': 1, 'kelas': 3, 'lat': -6.6, 'lon': 106.8},
            {'kode': '32.71', 'hazard': 'acuan', 'urutan': 1, 'kelas': 0, 'lat': -6.59, 'lon': 106.79},
            {'kode': '32.05', 'hazard': 'longsor', 'urutan': 1, 'kelas': 2, 'lat': -7.2, 'lon': 107.9},
        ]
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            for jam, first, rain in (('00Z', date(2026, 11, 10), 160), ('12Z', date(2026, 11, 11), 0), ('06Z', date(2026, 11, 10), 999)):
                target = folder / '2026' / '11' / '10'
                target.mkdir(parents=True, exist_ok=True)
                dates = [first + timedelta(days=k) for k in range(4)]
                past = [first - timedelta(days=k) for k in (3, 2, 1)]
                rows = [[p['lat'], p['lon'], 0, 20, 40, rain, 0, 0, 0] for p in points]
                (target / f'{jam}-hujan.jsonl').write_text('\n'.join(json.dumps(row) for row in rows) + '\n', encoding='utf-8')
                meta = {
                    'model_init': f'2026-11-10T{jam[:2]}:00:00.000Z', 'rules_version': 'v0.2', 'titik_pantau': {'sha256': indikasi.sidik_titik(points)}, 'locations_missing': 0,
                    'past_dates': [d.isoformat() for d in past], 'dates': [d.isoformat() for d in dates], 'hujan_file': f'{jam}-hujan.jsonl',
                    # 160 mm setelah 20 dan 40 mm: ekstrem pada hari itu, lalu dua hari "lebat" karena akumulasi 3 hari >= 100 mm.
                    'wilayah': [{'kode': '32.01', 'longsor': [3, 1, 1, 0] if rain == 160 else [0, 0, 0, 0]}, {'kode': '32.71', 'longsor': [0, 0, 0, 0]},
                                {'kode': '32.05', 'longsor': [2, 1, 1, 0] if rain == 160 else [0, 0, 0, 0]}],
                }
                (target / f'{jam}.json').write_text(json.dumps(meta), encoding='utf-8')
            with mock.patch.object(indikasi, 'muat_titik', return_value=points):
                scores, cycles = v.skor_semua_siklus(folder, berita.peta_satuan(WILAYAH))
        self.assertEqual(sorted(scores), [(0, date(2026, 11, 10)), (12, date(2026, 11, 11))])      # 06Z tidak dipakai
        self.assertEqual(int(cycles['beda'].sum()), 0)
        self.assertTrue(cycles['sidik_titik_sama'].all())
        bogor = scores[(0, date(2026, 11, 10))][(BOGOR, date(2026, 11, 10))]
        self.assertEqual(dict(zip(indikasi.KOLOM_SKOR, bogor))['level_v02'], 3)
        self.assertEqual(dict(zip(indikasi.KOLOM_SKOR, bogor))['hujan_1hari'], 160)
        v.pastikan_cocok(cycles)


if __name__ == '__main__':
    unittest.main()
