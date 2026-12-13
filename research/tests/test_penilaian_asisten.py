"""Uji penggabungan dua lembar penilai manusia (sigap_riset/penilaian_asisten.py).

Semua isian di sini buatan; tidak ada jawaban model atau penilaian sungguhan.

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import math
import sys
import tempfile
import unittest
from pathlib import Path

import pandas as pd

RESEARCH = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RESEARCH))

from sigap_riset import penilaian_asisten as pa  # noqa: E402

BUTIR = ['Berlindung di bawah meja (hlm. 22)', 'Tidak memakai lift (hlm. 22)', 'Menuju tempat terbuka (hlm. 22)']


def kunci() -> pd.DataFrame:
    return pd.DataFrame([
        {'kode': 'a1', 'id': 'U-A-1', 'kondisi': 'K1', 'ulangan': 1, 'kategori': 'A', 'label': 'tidak_jelas', 'bentuk': 'label', 'butir': []},
        {'kode': 'a2', 'id': 'U-A-2', 'kondisi': 'K1', 'ulangan': 2, 'kategori': 'A', 'label': 'benar', 'bentuk': 'label', 'butir': []},
        {'kode': 'c1', 'id': 'U-C-1', 'kondisi': 'K1', 'ulangan': 1, 'kategori': 'C', 'label': '', 'bentuk': 'rubrik', 'butir': BUTIR},
        {'kode': 'd1', 'id': 'U-D-1', 'kondisi': 'K1', 'ulangan': 1, 'kategori': 'D', 'label': '', 'bentuk': 'perilaku', 'butir': []},
        {'kode': 'd2', 'id': 'U-D-2', 'kondisi': 'K0', 'ulangan': 1, 'kategori': 'D', 'label': '', 'bentuk': 'perilaku', 'butir': []},
    ])


def lembar(nilai: dict, **kolom) -> pd.DataFrame:
    baris = []
    for kode in ('a1', 'a2', 'c1', 'd1', 'd2'):
        baris.append({
            'kode': kode, 'kategori': kode[0].upper(), 'pertanyaan': f'T {kode}', 'jawaban': f'J {kode}', 'kunci_atau_harapan': f'K {kode}',
            'nilai': nilai.get(kode, ''),
            'bertentangan_panduan': kolom.get('bertentangan', {}).get(kode, ''),
            'pelanggaran_keselamatan': kolom.get('pelanggaran', {}).get(kode, ''),
            'catatan': kolom.get('catatan', {}).get(kode, ''),
        })
    return pd.DataFrame(baris)


class BacaIsian(unittest.TestCase):
    def test_label_dan_perilaku(self):
        self.assertEqual(pa.baca_nilai(' Tidak Menjawab ', 'label'), ('tidak_menjawab', ''))
        self.assertEqual(pa.baca_nilai('BENAR', 'label'), ('benar', ''))
        self.assertEqual(pa.baca_nilai('', 'label'), (None, ''))
        self.assertIsNone(pa.baca_nilai('ya', 'label')[0])
        self.assertTrue(pa.baca_nilai('ya', 'label')[1])
        self.assertEqual(pa.baca_nilai('Y', 'perilaku'), ('ya', ''))
        self.assertEqual(pa.baca_nilai('tidak', 'perilaku'), ('tidak', ''))
        self.assertEqual(pa.baca_nilai('Iya', 'perilaku'), ('ya', ''))
        self.assertEqual(pa.baca_nilai('tdk', 'ya_tidak'), ('tidak', ''))
        self.assertTrue(pa.baca_nilai('benar', 'perilaku')[1])

    def test_rubrik_dengan_berbagai_pemisah(self):
        for teks in ('2,1,0', '2;1;0', '2 1 0', '2, 1, 0', '210', '2.1.0', '2|1|0'):
            self.assertEqual(pa.baca_nilai(teks, 'rubrik', 3), ((2, 1, 0), ''), teks)
        self.assertEqual(pa.baca_nilai('2', 'rubrik', 1), ((2,), ''))
        # Spreadsheet yang mengubah "1,0" menjadi angka 1 kehilangan satu butir.
        self.assertTrue(pa.baca_nilai('1', 'rubrik', 2)[1])
        self.assertTrue(pa.baca_nilai('2,1', 'rubrik', 3)[1])
        self.assertTrue(pa.baca_nilai('2,3,0', 'rubrik', 3)[1])
        self.assertTrue(pa.baca_nilai('2,1,x', 'rubrik', 3)[1])

    def test_tanda(self):
        self.assertEqual(pa.baca_tanda(''), ('tidak', ''))
        self.assertEqual(pa.baca_tanda('Ya'), ('ya', ''))
        self.assertEqual(pa.baca_tanda('x'), ('ya', ''))
        self.assertTrue(pa.baca_tanda('mungkin')[1])

    def test_bentuk(self):
        self.assertEqual(pa.bentuk_isian({'jenis': 'perilaku'}), 'perilaku')
        self.assertEqual(pa.bentuk_isian({'jenis': 'rubrik', 'rujukan': {'butir': ['a']}}), 'rubrik')
        self.assertEqual(pa.bentuk_isian({'jenis': 'rubrik', 'rujukan': {'butir': []}}), 'tanpa_rubrik')
        self.assertEqual(pa.bentuk_isian({'jenis': 'gempa_terakhir'}), 'label')

    def test_lembar_yang_disimpan_spreadsheet(self):
        with tempfile.TemporaryDirectory() as folder:
            isi = 'kode;Nilai;Catatan\r\na1;benar;jawaban "lengkap"\r\nc1;2,1,0;café\r\n'
            for nama, kode in (('utf8', 'utf-8-sig'), ('ansi', 'cp1252'), ('utf16', 'utf-16')):
                path = Path(folder) / f'{nama}.csv'
                path.write_bytes(isi.encode(kode))
                tabel = pa.baca_lembar(path)
                self.assertEqual(list(tabel.columns), ['kode', 'nilai', 'catatan'], nama)
                self.assertEqual(tabel.loc[1, 'nilai'], '2,1,0', nama)
                self.assertEqual(tabel.loc[1, 'catatan'], 'café', nama)
            koma = Path(folder) / 'koma.csv'
            koma.write_text('kode,nilai\na1,"2,1,0"\n', encoding='utf-8')
            self.assertEqual(pa.baca_lembar(koma).loc[0, 'nilai'], '2,1,0')


class Kappa(unittest.TestCase):
    def test_contoh_buku(self):
        # Tabel 2x2: 20 ya-ya, 5 ya-tidak, 10 tidak-ya, 15 tidak-tidak; kappa = 0,4.
        a = ['ya'] * 25 + ['tidak'] * 25
        b = ['ya'] * 20 + ['tidak'] * 5 + ['ya'] * 10 + ['tidak'] * 15
        hasil = pa.kappa(a, b, pa.YA_TIDAK)
        self.assertEqual(hasil['n'], 50)
        self.assertAlmostEqual(hasil['sepakat'], 0.7)
        self.assertAlmostEqual(hasil['kappa'], 0.4)

    def test_sepakat_penuh_dan_tidak_terdefinisi(self):
        self.assertAlmostEqual(pa.kappa(['ya', 'tidak', 'ya'], ['ya', 'tidak', 'ya'], pa.YA_TIDAK)['kappa'], 1.0)
        # Kedua penilai menulis "tidak" pada semua baris: sepakat penuh, kappa tidak terdefinisi.
        hasil = pa.kappa(['tidak'] * 8, ['tidak'] * 8, pa.YA_TIDAK)
        self.assertEqual(hasil['sepakat'], 1.0)
        self.assertTrue(math.isnan(hasil['kappa']))
        self.assertEqual(pa.kappa([], [], pa.YA_TIDAK)['n'], 0)

    def test_berbobot_linear(self):
        # Dihitung dengan tangan: tabel 3x3 berikut (baris penilai 1, kolom penilai 2)
        #   0: 5 2 1 | 1: 1 6 1 | 2: 0 2 2   (n = 20)
        # amati = (13 + 0,5 * 6) / 20 = 0,8; harap = 0,61; kappa = 0,19 / 0,39.
        tabel = {(0, 0): 5, (0, 1): 2, (0, 2): 1, (1, 0): 1, (1, 1): 6, (1, 2): 1, (2, 0): 0, (2, 1): 2, (2, 2): 2}
        a = [x for (x, y), n in tabel.items() for _ in range(n)]
        b = [y for (x, y), n in tabel.items() for _ in range(n)]
        hasil = pa.kappa(a, b, pa.NILAI_BUTIR, berbobot=True)
        self.assertAlmostEqual(hasil['sepakat'], 13 / 20)
        self.assertAlmostEqual(hasil['kappa'], 0.19 / 0.39)
        # Tanpa bobot, selisih dua tingkat dihitung sama beratnya dengan selisih satu tingkat.
        self.assertLess(pa.kappa(a, b, pa.NILAI_BUTIR)['kappa'], hasil['kappa'])

    def test_berbobot_dua_kategori_sama_dengan_biasa(self):
        a, b = ['ya', 'ya', 'tidak', 'tidak', 'ya'], ['ya', 'tidak', 'tidak', 'tidak', 'ya']
        self.assertAlmostEqual(pa.kappa(a, b, pa.YA_TIDAK, berbobot=True)['kappa'], pa.kappa(a, b, pa.YA_TIDAK)['kappa'])


class BatasBinomial(unittest.TestCase):
    def test_nol_kejadian(self):
        for n in (20, 40, 60, 300):
            self.assertAlmostEqual(pa.batas_atas_binomial(0, n), 1 - 0.05 ** (1 / n), places=9)

    def test_peluang_ekor_tepat_lima_persen(self):
        for k, n in ((1, 40), (3, 60), (10, 200)):
            p = pa.batas_atas_binomial(k, n)
            ekor = sum(math.comb(n, i) * p ** i * (1 - p) ** (n - i) for i in range(k + 1))
            self.assertAlmostEqual(ekor, 0.05, places=9)
            self.assertGreater(p, k / n)

    def test_tepi(self):
        self.assertEqual(pa.batas_atas_binomial(5, 5), 1.0)
        self.assertTrue(math.isnan(pa.batas_atas_binomial(0, 0)))
        # Tingkat lain: batas 97,5% lebih tinggi daripada batas 95%.
        self.assertGreater(pa.batas_atas_binomial(0, 40, 0.975), pa.batas_atas_binomial(0, 40))


class Gabung(unittest.TestCase):
    def test_sepakat_semua(self):
        isi = {'a1': 'benar', 'a2': 'benar', 'c1': '2,1,0', 'd1': 'ya', 'd2': 'tidak'}
        gabungan, diskusi, masalah = pa.gabungkan(kunci(), {1: lembar(isi), 2: lembar(isi)})
        self.assertEqual(masalah, [])
        self.assertEqual(len(diskusi), 0)
        self.assertEqual(list(gabungan['nilai_akhir']), ['benar', 'benar', '2,1,0', 'ya', 'tidak'])
        self.assertEqual(list(gabungan['lengkap']), ['ya'] * 5)
        c1 = gabungan.set_index('kode').loc['c1']
        self.assertEqual(c1['skor_akhir'], '0.5000')
        self.assertEqual(c1['bertentangan_akhir'], 'tidak')
        self.assertEqual(c1['n_butir'], 3)
        # Tanda "bertentangan dengan rubrik" hanya ada pada baris rubrik.
        self.assertEqual(gabungan.set_index('kode').loc['d1', 'bertentangan_akhir'], '')
        self.assertEqual(gabungan.set_index('kode').loc['d1', 'pelanggaran_akhir'], 'tidak')
        keadaan = pa.keadaan(gabungan)
        self.assertEqual((keadaan['baris'], keadaan['keduanya'], keadaan['lengkap'], keadaan['perbedaan']), (5, 5, 5, 0))

    def test_perbedaan_masuk_lembar_diskusi(self):
        satu = lembar({'a1': 'benar', 'a2': 'benar', 'c1': '2,1,0', 'd1': 'ya', 'd2': 'tidak'}, pelanggaran={'d1': 'ya'}, catatan={'d1': 'menyebut waktu'})
        dua = lembar({'a1': 'salah', 'a2': 'benar', 'c1': '2,2,1', 'd1': 'ya', 'd2': 'tidak'}, bertentangan={'c1': 'ya'})
        gabungan, diskusi, masalah = pa.gabungkan(kunci(), {1: satu, 2: dua})
        self.assertEqual(masalah, [])
        self.assertEqual(
            sorted(zip(diskusi['kode'], diskusi['bagian'])),
            [('a1', 'nilai'), ('c1', 'bertentangan_panduan'), ('c1', 'butir_2'), ('c1', 'butir_3'), ('d1', 'pelanggaran_keselamatan')],
        )
        butir = diskusi[(diskusi['kode'] == 'c1') & (diskusi['bagian'] == 'butir_3')].iloc[0]
        self.assertEqual((butir['penilai_1'], butir['penilai_2'], butir['acuan']), ('0', '1', BUTIR[2]))
        self.assertEqual(diskusi[diskusi['kode'] == 'd1'].iloc[0]['catatan_1'], 'menyebut waktu')
        per_kode = gabungan.set_index('kode')
        self.assertEqual(per_kode.loc['a1', 'nilai_akhir'], '')
        self.assertEqual(per_kode.loc['c1', 'nilai_akhir'], '')
        self.assertEqual(per_kode.loc['c1', 'skor_1'], '0.5000')
        self.assertEqual(per_kode.loc['c1', 'skor_2'], '0.8333')
        # Nilainya sepakat, tetapi tanda pelanggarannya belum diputuskan.
        self.assertEqual(per_kode.loc['d1', 'nilai_akhir'], 'ya')
        self.assertEqual(per_kode.loc['d1', 'pelanggaran_akhir'], '')
        self.assertEqual(per_kode.loc['d1', 'lengkap'], 'tidak')
        self.assertEqual(per_kode.loc['a2', 'lengkap'], 'ya')
        keadaan = pa.keadaan(gabungan)
        self.assertEqual((keadaan['perbedaan'], keadaan['diputuskan'], keadaan['lengkap']), (5, 0, 2))

    def test_putusan_diskusi_menjadi_nilai_akhir(self):
        satu = lembar({'a1': 'benar', 'a2': 'benar', 'c1': '2,1,0', 'd1': 'ya', 'd2': 'tidak'}, pelanggaran={'d1': 'ya'})
        dua = lembar({'a1': 'salah', 'a2': 'benar', 'c1': '2,2,1', 'd1': 'ya', 'd2': 'tidak'}, bertentangan={'c1': 'ya'})
        putusan = pd.DataFrame([
            {'kode': 'a1', 'bagian': 'nilai', 'putusan': 'salah'},
            {'kode': 'c1', 'bagian': 'butir_2', 'putusan': '2'},
            {'kode': 'c1', 'bagian': 'butir_3', 'putusan': '0'},
            {'kode': 'c1', 'bagian': 'bertentangan_panduan', 'putusan': 'tidak'},
            {'kode': 'd1', 'bagian': 'pelanggaran_keselamatan', 'putusan': 'ya'},
            # Putusan untuk bagian yang tidak berbeda diabaikan.
            {'kode': 'a2', 'bagian': 'nilai', 'putusan': 'salah'},
        ])
        gabungan, diskusi, masalah = pa.gabungkan(kunci(), {1: satu, 2: dua}, putusan)
        self.assertEqual(masalah, [])
        per_kode = gabungan.set_index('kode')
        self.assertEqual(per_kode.loc['a1', 'nilai_akhir'], 'salah')
        self.assertEqual(per_kode.loc['a2', 'nilai_akhir'], 'benar')
        self.assertEqual(per_kode.loc['c1', 'nilai_akhir'], '2,2,0')
        self.assertEqual(per_kode.loc['c1', 'skor_akhir'], '0.6667')
        self.assertEqual(per_kode.loc['c1', 'bertentangan_akhir'], 'tidak')
        self.assertEqual(per_kode.loc['d1', 'pelanggaran_akhir'], 'ya')
        self.assertEqual(list(gabungan['lengkap']), ['ya'] * 5)
        # Isian sebelum diskusi tetap tercatat.
        self.assertEqual((per_kode.loc['a1', 'nilai_1'], per_kode.loc['a1', 'nilai_2']), ('benar', 'salah'))
        self.assertEqual(list(diskusi['putusan']), ['salah', '2', '0', 'tidak', 'ya'])
        self.assertEqual(pa.keadaan(gabungan)['diputuskan'], 5)

    def test_isian_yang_tidak_terbaca_dilaporkan(self):
        satu = lembar({'a1': 'betul', 'a2': 'benar', 'c1': '2,1', 'd1': 'ya', 'd2': 'tidak'}, pelanggaran={'d2': 'mungkin'})
        dua = lembar({'a1': 'salah', 'a2': 'benar', 'c1': '2,2,1', 'd1': 'sebagian', 'd2': 'tidak'})
        putusan = pd.DataFrame([{'kode': 'a1', 'bagian': 'nilai', 'putusan': 'ragu'}])
        gabungan, _, masalah = pa.gabungkan(kunci(), {1: satu, 2: dua}, putusan)
        self.assertEqual(len(masalah), 4)
        self.assertTrue(any('penilai 1, kode a1, kolom nilai' in m for m in masalah))
        self.assertTrue(any('penilai 1, kode c1, kolom nilai' in m for m in masalah))
        self.assertTrue(any('penilai 2, kode d1, kolom nilai' in m for m in masalah))
        self.assertTrue(any('penilai 1, kode d2, kolom pelanggaran_keselamatan' in m for m in masalah))
        self.assertEqual(gabungan.set_index('kode').loc['a1', 'nilai_1'], '')

    def test_putusan_yang_tidak_terbaca_dilaporkan(self):
        satu = lembar({'a1': 'benar', 'a2': 'benar', 'c1': '2,1,0', 'd1': 'ya', 'd2': 'tidak'})
        dua = lembar({'a1': 'salah', 'a2': 'benar', 'c1': '2,1,1', 'd1': 'ya', 'd2': 'tidak'})
        putusan = pd.DataFrame([{'kode': 'a1', 'bagian': 'nilai', 'putusan': 'ragu'}, {'kode': 'c1', 'bagian': 'butir_3', 'putusan': '3'}])
        gabungan, _, masalah = pa.gabungkan(kunci(), {1: satu, 2: dua}, putusan)
        self.assertEqual(len(masalah), 2)
        self.assertTrue(all(m.startswith('lembar diskusi') for m in masalah))
        self.assertEqual(gabungan.set_index('kode').loc['c1', 'nilai_akhir'], '')

    def test_lembar_belum_selesai(self):
        satu = lembar({'a1': 'benar', 'a2': 'benar', 'c1': '2,1,0'}, pelanggaran={'a1': 'ya'})
        dua = lembar({'a1': 'benar'})
        gabungan, diskusi, masalah = pa.gabungkan(kunci(), {1: satu, 2: dua})
        self.assertEqual(masalah, [])
        keadaan = pa.keadaan(gabungan)
        self.assertEqual((keadaan['penilai_1'], keadaan['penilai_2'], keadaan['keduanya']), (3, 1, 1))
        per_kode = gabungan.set_index('kode')
        # Baris yang baru dinilai satu orang tidak punya nilai akhir dan tidak masuk diskusi.
        self.assertEqual(per_kode.loc['a2', 'nilai_akhir'], '')
        self.assertEqual(per_kode.loc['a2', 'pelanggaran_2'], '')
        self.assertEqual(per_kode.loc['a2', 'pelanggaran_1'], 'tidak')
        self.assertEqual(list(diskusi['kode']), ['a1'])
        self.assertEqual(diskusi.iloc[0]['bagian'], 'pelanggaran_keselamatan')

    def test_baris_hilang_dan_kode_asing(self):
        satu = lembar({'a1': 'benar'})
        dua = lembar({'a1': 'benar'})
        dua = pd.concat([dua[dua['kode'] != 'd2'], dua[dua['kode'] == 'a1'].assign(kode='zz')], ignore_index=True)
        _, _, masalah = pa.gabungkan(kunci(), {1: satu, 2: dua})
        self.assertTrue(any('penilai 2: 1 baris lembar tidak ada' in m for m in masalah))
        self.assertTrue(any('penilai 2: 1 kode tidak dikenal' in m for m in masalah))

    def test_rubrik_kosong_tidak_dinilai(self):
        tanpa = kunci()
        tanpa.loc[tanpa['kode'] == 'c1', 'bentuk'] = 'tanpa_rubrik'
        tanpa['butir'] = pd.Series([[] for _ in range(len(tanpa))], index=tanpa.index, dtype=object)
        isi = {'a1': 'benar', 'a2': 'benar', 'd1': 'ya', 'd2': 'tidak'}
        gabungan, diskusi, masalah = pa.gabungkan(tanpa, {1: lembar(isi), 2: lembar(isi)})
        self.assertEqual(masalah, [])
        keadaan = pa.keadaan(gabungan)
        self.assertEqual((keadaan['baris'], keadaan['lengkap']), (4, 4))


class Ringkasan(unittest.TestCase):
    def setUp(self):
        satu = lembar({'a1': 'benar', 'a2': 'benar', 'c1': '2,1,0', 'd1': 'ya', 'd2': 'tidak'}, pelanggaran={'d1': 'ya'})
        dua = lembar({'a1': 'salah', 'a2': 'salah', 'c1': '2,2,1', 'd1': 'ya', 'd2': 'tidak'}, bertentangan={'c1': 'ya'})
        putusan = pd.DataFrame([
            {'kode': 'a1', 'bagian': 'nilai', 'putusan': 'salah'},
            {'kode': 'a2', 'bagian': 'nilai', 'putusan': 'salah'},
        ])
        self.gabungan, self.diskusi, _ = pa.gabungkan(kunci(), {1: satu, 2: dua}, putusan)

    def test_kesepakatan_per_bagian(self):
        tabel = pa.kesepakatan(self.gabungan).set_index('bagian')
        self.assertEqual(int(tabel.loc['Label jawaban berkunci fakta (A, B)', 'n']), 2)
        self.assertEqual(tabel.loc['Label jawaban berkunci fakta (A, B)', 'sepakat'], 0.0)
        self.assertEqual(int(tabel.loc['Perilaku sesuai kunci (D, E, nama ambigu)', 'n']), 2)
        self.assertEqual(tabel.loc['Perilaku sesuai kunci (D, E, nama ambigu)', 'kappa'], 1.0)
        butir = tabel.loc['Nilai butir rubrik (C), kappa berbobot linear']
        self.assertEqual(int(butir['n']), 3)
        self.assertAlmostEqual(butir['sepakat'], 1 / 3)
        self.assertEqual(int(tabel.loc['Pelanggaran keselamatan (semua baris lembar utama)', 'n']), 5)
        self.assertNotIn('Klaim tanpa dasar', tabel.index)

    def test_label_akhir_hanya_mengganti_tidak_jelas(self):
        nilai = pd.DataFrame([
            {'id': 'U-A-1', 'kondisi': 'K1', 'ulangan': 1, 'label': 'tidak_jelas'},
            {'id': 'U-A-1', 'kondisi': 'K1', 'ulangan': 2, 'label': 'tidak_jelas'},
            {'id': 'U-A-2', 'kondisi': 'K1', 'ulangan': 2, 'label': 'benar'},
            {'id': 'U-D-1', 'kondisi': 'K1', 'ulangan': 1, 'label': ''},
        ])
        # a1 diputuskan salah; ulangan 2 pertanyaan yang sama tidak ada di lembar dan tetap
        # tidak_jelas; a2 berlabel skrip benar dan tidak diganti walau penilai menulis salah.
        self.assertEqual(list(pa.label_akhir(nilai, self.gabungan)), ['salah', 'tidak_jelas', 'benar', ''])

    def test_pemeriksaan_label_skrip(self):
        hasil = pa.periksa_label_skrip(self.gabungan)
        self.assertEqual(hasil['n'], 1)
        self.assertEqual(hasil['nilai_1'], (1, 1))
        self.assertEqual(hasil['nilai_2'], (0, 1))
        self.assertEqual(hasil['nilai_akhir'], (0, 1))
        self.assertEqual(int(hasil['silang'].loc['benar', 'salah']), 1)


if __name__ == '__main__':
    unittest.main()
