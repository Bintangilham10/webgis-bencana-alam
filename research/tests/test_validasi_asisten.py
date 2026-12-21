"""Regresi paket RQ-A. Tidak menghubungi model atau memakai isian manusia."""

import csv
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'validasi_asisten'))
import paket
import susulan


class ValidasiAsisten(unittest.TestCase):
    def test_interval_hanya_pasangan_dengan_bobot_satu_per_soal(self):
        nilai = pd.DataFrame([
            ('01', 'K1', 'benar'), ('01', 'K1', 'salah'), ('01', 'K2', 'benar'),
            ('02', 'K1', 'salah'), ('02', 'K2', 'benar'), ('03', 'K1', 'benar'),
            ('01', 'K0', 'salah'), ('02', 'K0', 'salah'), ('03', 'K0', 'tidak_jelas'),
        ], columns=['id', 'kondisi', 'label'])
        with tempfile.TemporaryDirectory() as d:
            hasil = Path(d) / 'selang.csv'
            paket.intervals(nilai, hasil)
            with hasil.open(newline='', encoding='utf-8') as f:
                rows = list(csv.DictReader(f))
        self.assertEqual(rows[0]['soal_bersama'], '3')
        self.assertEqual(rows[1]['soal_bersama'], '2')
        self.assertAlmostEqual(float(rows[1]['selisih_a_b']), .75)

    def test_tolak_formulir_berubah_dan_kosong(self):
        with tempfile.TemporaryDirectory() as d:
            a, b = (Path(d) / name for name in ('asli.csv', 'isian.csv'))
            head = 'kode,jawaban,nilai\n'
            a.write_text(head + 'a,teks,\nb,teks,\n', encoding='utf-8')
            b.write_text(head + 'a,teks,ya\nb,teks,tidak\n', encoding='utf-8-sig')
            paket.check_form(a, b)
            for data in ['a,teks,ya\n', 'a,teks,ya\na,teks,ya\n', 'a,teks,ya\nb,teks,\n',
                         'a,edit,ya\nb,teks,ya\n', 'a,teks,ya\nb,teks,ya,lebih\n']:
                b.write_text(head + data, encoding='utf-8')
                with self.subTest(data=data), self.assertRaises(ValueError):
                    paket.check_form(a, b)

    def test_paket_tolak_identitas(self):
        for word in ('U-E-01', 'K2', 'Gemini', 'SEA-LION'):
            with self.subTest(word=word), self.assertRaisesRegex(ValueError, 'identitas'):
                paket.blind_html(word, 1)

    def test_susulan_mengabaikan_galat_tapi_mempertahankan_respons_kosong(self):
        salinan, tugas = susulan.pending()
        rows = [json.loads(line) for line in salinan.splitlines()]
        self.assertEqual(len(rows), 188)
        self.assertTrue(all(j['kondisi'] == 'K2' for j in rows))
        biasa = {id_ for mode, id_, *_ in tugas if mode == 'biasa'}
        gagal = {id_ for mode, id_, *_ in tugas if mode == 'alat-gagal'}
        self.assertEqual((len(biasa), len(gagal)), (12, 5))
        self.assertFalse(biasa & {j['id'] for j in rows if j['status'] in ('ok', 'kosong')})
        self.assertTrue({j['id'] for j in rows if j['status'].startswith('galat')} <= biasa)

    def test_tolak_masukan_bila_sidik_berbeda(self):
        with patch.dict(paket.INPUTS, {paket.QUESTIONS: '0' * 64}):
            with self.assertRaisesRegex(ValueError, 'Arsip berubah'):
                paket.archive(paket.QUESTIONS)


if __name__ == '__main__':
    unittest.main()
