"""Uji skrip 08 (RQ-L4) dengan berita dan siklus buatan: jendela dan terbitan, rujukan,
daftar kejadian, lembar audit, seluruh analisis, kendali negatif, kunci protokol, dan
tulisan hasilnya.

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import importlib.util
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

    def test_kajian_longsor_tanpa_tambahan_kajian_banjir(self):
        self.assertIs(v.KAJIAN, v.KAJIAN_LONGSOR)
        self.assertEqual(list(self.per_kasus.columns), ['id', 'nama', 'awal', 'n_penerbit', *indikasi.KOLOM_SKOR, 'cews', 'konkordansi', 'n_kontrol'])
        self.assertNotIn('ens_p90', set(self.table['skor']) | set(self.table['pembanding']))
        self.assertFalse({'bukan banjir bandang', 'tanpa yang bertepatan dengan longsor'} & set(self.table['analisis']))
        pairs = self.table.loc[self.table['bagian'] == 'selisih', ['skor', 'pembanding']].apply(tuple, axis=1).tolist()
        self.assertEqual(pairs, [('skor_pemicu', 'hujan_1hari'), ('level_v1', 'level_v02'), ('skor_pemicu', 'cews'), ('skor_pemicu', 'level_v1')])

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
        self.assertEqual((ringkas['n'], ringkas['kejadian_baru'], ringkas['kab_kota_benar'], ringkas['bertanggal'], ringkas['dalam_jendela'], ringkas['lolos']), (5, 4, 3, 3, 2, 2))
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
        with_audit = v.markdown(self.table, self.keputusan, {**meta, 'audit': {'n': 5, 'kejadian_baru': 4, 'kab_kota_benar': 3, 'bertanggal': 3, 'dalam_jendela': 2, 'selang': {0: 1, 1: 1, 4: 1}, 'lolos': 2}})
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


# ---------- kajian banjir (RQ-F) ----------

def berita_banjir(kode: str, day: date, source: str, title: str | None = None) -> dict:
    return berita_buatan(kode, day, source, title or f'Banjir Rendam Permukiman di {POLOS[kode]}')


def semua_berita_banjir(bandang: tuple = ()) -> list[dict]:
    """Dua laporan banjir per kejadian buatan; kejadian bernomor di `bandang` diberitakan
    sebagai banjir bandang oleh salah satu penerbitnya."""
    items = []
    for no, (kode, day) in enumerate(KEJADIAN):
        kedua = f'Banjir Bandang Terjang {POLOS[kode]}, Puluhan Rumah Rusak' if no in bandang else None
        items += [berita_banjir(kode, day, 'Media A'), berita_banjir(kode, day, 'Media B', kedua)]
    # Berita lanjutan di Garut seminggu setelah banjir pertama: bukan kasus, tetapi menyingkirkan jendela rujukan.
    items.append(berita_banjir('32.05', date(2026, 10, 13), 'Media A', 'Banjir di Garut Mulai Surut, Warga Bersihkan Rumah'))
    return items


def ensemble_buatan(tinggi: set, awal: date = date(2026, 9, 25), akhir: date = date(2026, 12, 5)) -> dict:
    """Rekaman ensemble harian per kab/kota: 50 mm pada (satuan, tanggal) di `tinggi`, 1 mm di hari lain."""
    peta = berita.peta_satuan(WILAYAH)
    data = {}
    for j in range((akhir - awal).days + 1):
        rekam = awal + timedelta(days=j)
        for kode, satuan in peta.items():
            data[(kode, rekam)] = {rekam + timedelta(days=k): 50.0 if (satuan, rekam + timedelta(days=k)) in tinggi else 1.0 for k in range(3)}
    return data


class BanjirTest(unittest.TestCase):
    def setUp(self):
        v.pilih_kajian('banjir')
        self.addCleanup(v.pilih_kajian, 'longsor')
        self.bagian = v.Bagian('uji', date(2026, 10, 3), date(2026, 11, 30), None, 'rq_f_uji')
        self.items = semua_berita_banjir()

    def analisis(self, items=None, nilai=(3.5, 40.0, 2.0, 0.0, 0.0), ens=True, daftar_longsor=None):
        events = hari_kejadian()
        scores = skor_buatan(lambda unit, day: (unit, day) in events, nilai=nilai)
        with mock.patch.object(v, 'N_ACAK', 5):
            return v.analisis(self.bagian, items or self.items, WILAYAH, scores, None, None, ensemble_buatan(events) if ens else None, daftar_longsor)

    def test_kajian_banjir_dan_nama_berkasnya(self):
        self.assertIs(v.KAJIAN, v.KAJIAN_BANJIR)
        self.assertEqual((v.KAJIAN.hipotesis, v.KAJIAN.bahaya, v.KAJIAN.rq), (('HFa', 'HFb'), indikasi.BANJIR, 'RQ-F'))
        self.assertIs(v.KAJIAN.saringan, berita.SARINGAN_BANJIR)
        self.assertEqual(v.KAJIAN.protokol.name, 'PROTOKOL_BANJIR.md')
        a = v.bagian_dari('a', None)
        self.assertEqual((a.nama, a.awal, a.akhir, a.arsip, a.stem), ('A', v.BAGIAN_A.awal, v.BAGIAN_A.akhir, v.BAGIAN_A.arsip, 'rq_f'))
        self.assertEqual(a.berkas(v.BERKAS_KEJADIAN).name, 'rq_f_kejadian.csv')
        self.assertEqual(v.bagian_dari('b', '2026-12-31').stem, 'rq_f_b')
        self.assertEqual((v.berkas_berita_beku().name, v.berkas_berita_beku(True).name), ('rq_f_berita.jsonl.gz', 'rq_f_b_berita.jsonl.gz'))
        v.pilih_kajian('longsor')
        self.assertIs(v.KAJIAN, v.KAJIAN_LONGSOR)
        self.assertIs(v.bagian_dari('a', None), v.BAGIAN_A)

    def test_daftar_kejadian_dan_lembar_audit_banjir(self):
        table = v.tabel_inventaris(self.items, WILAYAH, self.bagian).set_index('id')
        self.assertEqual(len(table), len(KEJADIAN))
        # Berita "mulai surut" 13 Okt bukan kasus, tetapi jendela rujukan 13 Okt dibuang.
        self.assertEqual(table.loc['32.05_2026-10-06', 'rujukan'], '2026-10-20;2026-10-27')
        self.assertEqual(table.loc['32.05_2026-11-12', 'judul'], 'Banjir Rendam Permukiman di Garut')
        sheet = v.lembar_audit(self.items, WILAYAH, table.reset_index())
        self.assertEqual(list(sheet.columns), ['no', 'id', 'nama', 'awal', 'judul', 'tautan', 'banjir_baru', 'tanggal_banjir', 'kab_kota_benar', 'catatan'])
        page = v.halaman_audit(self.items, WILAYAH, sheet, self.bagian)
        self.assertIn('Audit daftar kejadian banjir, bagian uji', page)
        self.assertIn('data-kolom="banjir_baru"', page)
        self.assertIn('data-kolom="tanggal_banjir"', page)
        self.assertIn('Unduh rq_f_uji_audit.csv', page)
        self.assertNotIn('longsor_baru', page)
        self.assertNotRegex(page, r'skor|level_v|hujan_1hari')

    def test_isi_mundur_dibagi_menurut_hari_kueri(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            (folder / '2026' / '12').mkdir(parents=True)
            for name, hari in (('a', '2026-11-30'), ('b', '2026-12-02'), ('c', '2026-12-03')):
                (folder / '2026' / '12' / f'{name}.json').write_text(json.dumps({'guid': name, 'hari_kueri': hari}), encoding='utf-8')
            (folder / 'status-mundur.json').write_text('{"selesai": {}}', encoding='utf-8')
            self.assertEqual([i['guid'] for i in v.isi_mundur(False, folder)], ['a', 'b'])
            self.assertEqual([i['guid'] for i in v.isi_mundur(True, folder)], ['c'])
            self.assertEqual(v.isi_mundur(False, folder / 'tidak-ada'), [])

    def test_berita_langsung_didahulukan_dari_berkas_beku(self):
        langsung = [{'guid': 'g1', 'published_at': '2026-12-08T03:21:00.000Z'}, {'guid': 'g3', 'published_at': '2026-12-09T01:00:00.000Z'}]
        beku = [{'guid': 'g1', 'published_at': '2026-12-08T08:00:00.000Z'}, {'guid': 'g2', 'published_at': '2026-12-02T08:00:00.000Z'}]
        merged = v.gabung_berita(langsung, beku)
        self.assertEqual([i['guid'] for i in merged], ['g1', 'g3', 'g2'])
        self.assertEqual(merged[0]['published_at'], '2026-12-08T03:21:00.000Z')
        self.assertEqual(v.gabung_berita([], beku), beku)

    def test_cap_tanggal(self):
        def mundur(guid: str, stamp: str, persis: bool = False) -> dict:
            return {'guid': guid, 'published_at': stamp, 'jam_terbit_persis': persis}

        items = [
            mundur('sama', '2026-11-10T08:00:00.000Z'), mundur('lebih-awal', '2026-11-10T08:00:00.000Z'),
            mundur('berjam', '2026-11-10T03:15:00.000Z', True),       # sudah berjam persis: tidak dibandingkan
            mundur('tidak-terekam', '2026-11-10T08:00:00.000Z'),
        ]
        langsung = [
            {'guid': 'sama', 'published_at': '2026-11-10T15:30:00.000Z'},            # 22.30 WIB pada hari yang sama
            {'guid': 'lebih-awal', 'published_at': '2026-11-10T18:00:00.000Z'},      # 01.00 WIB keesokan harinya
            {'guid': 'berjam', 'published_at': '2026-11-12T03:15:00.000Z'},
            {'guid': 'tanpa-waktu', 'published_at': None},
        ]
        self.assertEqual(v.cap_tanggal(items, langsung), {'dibandingkan': 2, 'sama': 1, 'selisih_hari': {'-1': 1, '0': 1}})
        self.assertEqual(v.cap_tanggal(items, []), {'dibandingkan': 0, 'sama': 0, 'selisih_hari': {}})
        self.assertEqual(v.teks_cap_tanggal({}), '')
        self.assertEqual(v.teks_cap_tanggal({'berita_beku': {'cap_tanggal': {'dibandingkan': 0, 'sama': 0, 'selisih_hari': {}}}}), '')
        self.assertIn('pada 355 (96.7%)', v.teks_cap_tanggal({'berita_beku': {'cap_tanggal': {'dibandingkan': 367, 'sama': 355}}}))

    def test_berita_dibaca_dari_berkas_beku(self):
        def mundur(guid: str, hari: str, stamp: str) -> dict:
            return {**berita_banjir('32.05', date.fromisoformat(stamp[:10]), 'Media A'), 'guid': guid, 'published_at': stamp, 'hari_kueri': hari, 'jam_terbit_persis': False, 'isi_mundur': True}

        info = v.arsip.Arsip('c' * 40, '2026-12-06T18:45:44Z')
        bagian_a, bagian_b = v.bagian_dari('a', None), v.bagian_dari('b', '2026-12-31')
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            backfill = root / 'data' / 'arsip-mundur' / 'berita-banjir' / '2026' / '11'
            with mock.patch.object(v, 'RESULTS', root / 'results'), mock.patch.object(v, 'DATA', root / 'data'), \
                    mock.patch.object(v.arsip, 'ARCHIVE_DIR', root / 'arsip'), mock.patch.object(v, 'salin_arsip', return_value=info) as salin:
                with self.assertRaises(SystemExit):
                    v.muat_berita_kajian(bagian_a, info.commit, bekukan=True)          # belum ada berkas beku maupun isi mundur
                backfill.mkdir(parents=True)
                for item in (mundur('g1', '2026-11-09', '2026-11-10T08:00:00.000Z'), mundur('g2', '2026-12-02', '2026-12-03T08:00:00.000Z'),
                             mundur('g3', '2026-12-04', '2026-12-05T08:00:00.000Z')):
                    (backfill / f"{item['guid']}.json").write_text(json.dumps(item), encoding='utf-8')
                items, got = v.muat_berita_kajian(bagian_a, info.commit, bekukan=True)
                self.assertEqual(([i['guid'] for i in items], got), (['g1', 'g2'], info))
                salin.assert_called_with('sigap-indikasi', info.commit)                 # arsip berita perekam tidak disentuh untuk bagian A
                frozen = v.berkas_berita_beku().read_bytes()
                self.assertFalse(v.berkas_berita_beku(True).exists())

                # Di komputer tanpa isi mundur, berkas beku yang ada dipakai dan tidak diganti berkas kosong.
                for file in backfill.iterdir():
                    file.rename(root / file.name)
                self.assertEqual([i['guid'] for i in v.muat_berita_kajian(bagian_a, info.commit, bekukan=True)[0]], ['g1', 'g2'])
                self.assertEqual(v.berkas_berita_beku().read_bytes(), frozen)
                for name in ('g1', 'g2', 'g3'):
                    (root / f'{name}.json').rename(backfill / f'{name}.json')

                # Bagian B: rekaman langsung + berkas beku bagian A + pengisian celah; berita yang sama dipakai dari rekaman langsung.
                live = root / 'arsip' / 'berita-banjir' / '2026' / '12'
                live.mkdir(parents=True)
                (live / 'x.json').write_text(json.dumps({**mundur('g3', '', '2026-12-05T02:10:00.000Z'), 'jam_terbit_persis': True}), encoding='utf-8')
                (live / 'y.json').write_text(json.dumps(mundur('g4', '', '2026-12-09T02:10:00.000Z')), encoding='utf-8')
                items, _ = v.muat_berita_kajian(bagian_b, None, bekukan=True)
                self.assertEqual(sorted(i['guid'] for i in items), ['g1', 'g2', 'g3', 'g4'])
                self.assertEqual(next(i for i in items if i['guid'] == 'g3')['published_at'], '2026-12-05T02:10:00.000Z')
                self.assertEqual([i['guid'] for i in berita.muat_berita_beku(v.berkas_berita_beku(True))], ['g3'])
                self.assertEqual(v.berkas_berita_beku().read_bytes(), frozen)           # berkas bagian A tidak berubah

    def test_skor_ensemble_dari_rekaman_sehari_sebelum_jendela(self):
        data = {('32.05', date(2026, 11, 10)): {date(2026, 11, 10): 99.0, date(2026, 11, 11): 12.0, date(2026, 11, 12): 30.0},
                ('32.05', date(2026, 11, 11)): {date(2026, 11, 11): 77.0, date(2026, 11, 12): 77.0, date(2026, 11, 13): 77.0}}
        self.assertEqual(v.ens_jendela(data, '32.05', date(2026, 11, 12), 2), 30.0)       # jendela 11-12 Nov, rekaman 10 Nov
        self.assertEqual(v.ens_jendela(data, '32.05', date(2026, 11, 12), 1), 77.0)       # jendela 12 Nov, rekaman 11 Nov
        self.assertTrue(math.isnan(v.ens_jendela(data, '32.05', date(2026, 11, 12), 3)))  # rekaman 9 Nov tidak ada
        self.assertTrue(math.isnan(v.ens_jendela(data, '32.05', date(2026, 11, 13), 3)))  # rekaman 10 Nov tidak menjangkau 13 Nov
        self.assertTrue(math.isnan(v.ens_jendela(None, '32.05', date(2026, 11, 12), 2)))

    def test_tanda_banjir_bandang_dan_bertepatan_dengan_longsor(self):
        items = semua_berita_banjir(bandang=(1, 9))
        table = v.tabel_inventaris(items, WILAYAH, self.bagian)
        cells = berita.susun_sel(items, berita.peta_satuan(WILAYAH), berita.SARINGAN_BANJIR)
        flash = v.tanda_bandang(table, cells)
        self.assertEqual(sorted(flash[flash].index), ['13.06_2026-11-26', '32.05_2026-11-12'])
        self.assertEqual(len(flash), len(KEJADIAN))
        daftar = pd.DataFrame({'id': ['x', 'y', 'z'], 'satuan': ['32.05', '13.06', BOGOR], 'awal': ['2026-11-10', '2026-11-30', '2026-10-14']})
        sama = v.tanda_longsor(table, daftar)
        self.assertEqual(sorted(sama[sama].index), [f'{BOGOR}_2026-10-14', '32.05_2026-11-12'])       # Agam 26 Nov berselang 4 hari
        self.assertIn('13.06_2026-11-26', v.tanda_longsor(table, daftar, selang=4)[lambda s: s].index)
        self.assertFalse(v.tanda_longsor(table, daftar.iloc[:0]).any())

    def test_analisis_banjir(self):
        daftar = pd.DataFrame({'id': ['x'], 'satuan': ['32.05'], 'awal': ['2026-09-01']})
        table, keputusan, per_kasus = self.analisis(daftar_longsor=daftar)
        # Calon aturan menyala di hari kejadian, aturan yang berjalan tidak pernah: keduanya terdukung.
        self.assertTrue(keputusan['HFa'])
        self.assertTrue(keputusan['HFb'])
        self.assertEqual(set(table.loc[table['bagian'] == 'hipotesis', 'skor']), {'HFa', 'HFb'})
        auc = table[table['bagian'] == 'auc'].set_index('skor')
        self.assertEqual(list(auc.index), list(v.NAMA_SKOR_BANJIR))
        self.assertEqual((auc.loc['ens_p90', 'nilai'], auc.loc['ens_p90', 'n_kasus']), (1.0, len(KEJADIAN)))
        self.assertEqual((auc.loc['level_v1', 'nilai'], auc.loc['level_v02', 'nilai']), (1.0, 0.5))
        diff = table[(table['bagian'] == 'selisih') & (table['pembanding'] == 'ens_p90')].iloc[0]
        self.assertEqual((diff['skor'], diff['nilai'], diff['n_kasus']), ('skor_pemicu', 0.0, len(KEJADIAN)))
        names = set(table.loc[table['bagian'] == 'sensitivitas', 'analisis'])
        # Kelompok hanya dilaporkan bila kasusnya sekurangnya 10: di sini semuanya bukan banjir bandang dan tidak bertepatan.
        self.assertLessEqual({'bukan banjir bandang', 'tanpa yang bertepatan dengan longsor', 'jendela 1 hari', 'penerbit >= 3'}, names)
        self.assertFalse({'banjir bandang', 'bertepatan dengan episode longsor'} & names)
        self.assertLessEqual({'ens_p90', 'bandang', 'longsor', 'cews', 'skor_pemicu'}, set(per_kasus.columns))
        self.assertFalse(per_kasus['bandang'].any() or per_kasus['longsor'].any())
        self.assertTrue((per_kasus['ens_p90'] == 50.0).all())

    def test_tanpa_ensemble_dan_daftar_longsor_analisis_tetap_jalan(self):
        table, keputusan, per_kasus = self.analisis(ens=False)
        self.assertTrue(keputusan['HFa'])
        ens = table[(table['bagian'] == 'auc') & (table['skor'] == 'ens_p90')].iloc[0]
        self.assertEqual(ens['n_kasus'], 0)
        self.assertTrue(math.isnan(ens['nilai']))
        self.assertNotIn('longsor', per_kasus.columns)
        self.assertNotIn('tanpa yang bertepatan dengan longsor', set(table['analisis']))

    def test_tulisan_hasil_banjir(self):
        table, keputusan, _ = self.analisis()
        meta = {
            'bagian': self.bagian, 'dihitung': '2026-12-07 00:00 UTC', 'n_siklus': 133, 'sel': 100, 'sel_cocok': 100, 'siklus_hilang': '', 'aturan': {'v0.2': 133}, 'audit': None,
            'kunci': {name: {'commit': 'a' * 40, 'waktu': '2026-12-07T07:00:00+07:00'} for name in ('protokol', 'kejadian', 'inventaris', 'berita')},
            'inventaris': {'arsip': {'commit': 'b' * 40, 'waktu': '2026-12-06T18:45:44Z'}, 'definisi': {'min_penerbit': 2}, 'berita': 21, 'kejadian_luas': 21, 'kejadian_ketat': 20,
                           'sel': 10, 'sel_cukup_penerbit': 10, 'episode': 10, 'satuan': 4, 'tanggal_awal_berbeda': 8, 'episode_berujukan': 10,
                           'berita_beku': {'cap_tanggal': {'dibandingkan': 367, 'sama': 355, 'selisih_hari': {'0': 355}}}},
        }
        text = v.markdown(table, keputusan, meta)
        self.assertNotRegex(text, r'\bnan\b')
        self.assertIn('# Hasil RQ-F — indikasi banjir pada prakiraan yang terekam', text)
        self.assertIn('`research/PROTOKOL_BANJIR.md`', text)
        self.assertIn('| HFa | AUC pemicu SIGAP-L di titik banjir | 10 (8) | 1.000 [1.000, 1.000] | 1.000 [1.000, 1.000] | batas bawah > 0,5 | terdukung |', text)
        self.assertIn('| HFb | AUC level calon aturan − AUC level aturan yang berjalan (1.000 − 0.500) |', text)
        self.assertIn('| Ensemble ECMWF: persentil ke-90 hujan 1 hari | 1.000 [1.000, 1.000] | 10 (8) |', text)
        self.assertIn('cap tanggalnya sama dengan tanggal terbit WIB pada 355 (96.7%)', text)
        self.assertIn('banjir rob', text)
        self.assertIn('| bukan banjir bandang |', text)
        self.assertNotIn('longsoran galian', text)

    def test_kunci_uji_memuat_berita_beku_dan_daftar_longsor(self):
        seen = []

        def kunci(file):
            seen.append(Path(file).name)
            return {'commit': 'a' * 40, 'waktu': 'w'}

        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(v, 'RESULTS', Path(tmp)), mock.patch.object(longsor, 'kunci_berkas', side_effect=kunci):
            hasil = v.kunci_uji(v.bagian_dari('a', None))
            self.assertEqual(seen, ['PROTOKOL_BANJIR.md', 'rq_f_kejadian.csv', 'rq_f_inventaris.json', 'rq_f_berita.jsonl.gz'])
            self.assertEqual(list(hasil), ['protokol', 'kejadian', 'inventaris', 'berita'])
            # Daftar kejadian longsor ikut dikunci bila ada, juga berkas beku tambahan bagian B.
            for name in ('rq_l4_kejadian.csv', 'rq_l4_b_kejadian.csv'):
                (Path(tmp) / name).write_text('id,satuan,awal\n', encoding='utf-8')
            (Path(tmp) / 'rq_f_b_berita.jsonl.gz').write_bytes(b'')
            seen.clear()
            v.kunci_uji(v.bagian_dari('a', None))
            self.assertEqual(seen[-2:], ['rq_f_berita.jsonl.gz', 'rq_l4_kejadian.csv'])
            seen.clear()
            v.kunci_uji(v.bagian_dari('b', '2026-12-31'))
            self.assertEqual(seen, ['PROTOKOL_BANJIR.md', 'rq_f_b_kejadian.csv', 'rq_f_b_inventaris.json', 'rq_f_berita.jsonl.gz', 'rq_f_b_berita.jsonl.gz', 'rq_l4_b_kejadian.csv'])
            # Kajian longsor tidak ikut berubah.
            v.pilih_kajian('longsor')
            seen.clear()
            v.kunci_uji(v.BAGIAN_A)
            self.assertEqual(seen, ['PROTOKOL_LONGSOR_PROSPEKTIF.md', 'rq_l4_kejadian.csv', 'rq_l4_inventaris.json'])

    def test_uji_banjir_menolak_sebelum_protokol_dikunci(self):
        bagian = v.bagian_dari('a', None)
        with mock.patch.object(longsor, 'kunci_berkas', side_effect=longsor.ProtokolBelumDikunci('belum dikomit')), \
                mock.patch.object(v, 'salin_arsip', side_effect=AssertionError('tidak boleh membaca arsip')), self.assertRaises(SystemExit) as raised:
            v.langkah_uji(bagian, acak=False, timpa=False)
        self.assertIn('belum dikomit', str(raised.exception))


if __name__ == '__main__':
    unittest.main()
