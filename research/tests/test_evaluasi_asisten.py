"""Regresi RQ-A dengan catatan buatan, tanpa akses model atau basis data."""

import gzip
import importlib
import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
rq = importlib.import_module('16_evaluasi_asisten')
VERSI = dict(kumpulan='uji', waktu_T='2026-12-13T06:00:00.000Z', commit_kode='abc', pertanyaan_sha='def')
AWAL = dict(VERSI, id='a', kondisi='K2', ulangan=1, status='ok', dijalankan='2026-12-13T17:59:59Z', ms_total=1000)


class UjiAsisten(unittest.TestCase):
    def test_hanya_soal_bertitik_termasuk_ulangan(self):
        ab = pd.DataFrame([
            ('A', 'gempa', 'titik_acuan'), ('B', 'zona_wilayah', 'titik_acuan'),
            ('B', 'risiko_titik', 'titik_model'), ('B', 'risiko_titik', 'titik_acuan'),
            ('B', 'evakuasi_dekat', 'di_luar_wilayah'), ('B', 'evakuasi_dekat', ''),
        ], columns=['kategori', 'jenis_kunci', 'asal_kunci'])
        self.assertEqual(rq.jawaban_bertitik(ab).index.tolist(), [2, 3, 4])

    def test_jendela_memakai_waktu_selesai(self):
        self.assertFalse(rq.periksa_jawaban(AWAL, VERSI, 'K2', False))
        self.assertTrue(rq.periksa_jawaban(dict(AWAL, ms_total=1001), VERSI, 'K2', False))
        for perubahan in (dict(commit_kode='lain'), dict(pertanyaan_sha='lain'), dict(waktu_T='lain'),
                          dict(kondisi='K0'), dict(alat_gagal=True), dict(dijalankan='2026-12-13T05:59Z'), dict(ms_total=-1)):
            with self.subTest(perubahan=perubahan), self.assertRaises(SystemExit):
                rq.periksa_jawaban(dict(AWAL, **perubahan), VERSI, 'K2', False)

    def test_arsip_beku_tidak_ditimpa(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(rq, 'RESULTS', Path(tmp)), patch.object(rq, 'DATA', Path(tmp)):
            arsip = Path(tmp) / 'rq_a_jawaban_uji.jsonl.gz'
            data = gzip.compress(b'asal')
            arsip.write_bytes(data)
            with self.assertRaisesRegex(SystemExit, 'tidak ditimpa'):
                rq.kemas('uji')
            self.assertEqual(arsip.read_bytes(), data)

    def test_susulan_memisahkan_jawaban_primer_dan_menolak_ulangan_ganda(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(rq, 'RESULTS', Path(tmp)), \
                patch.object(rq, 'periksa_kunci_protokol'), patch.object(rq, 'versi_uji', return_value=VERSI):
            pertanyaan = [dict(id=id_, kategori='D', sub='uji', alat=[], kunci=dict(fakta=[], jenis='perilaku',
                            rujukan=dict(harapan='menolak_meramal'))) for id_ in ('a', 'b')]
            rq.berkas_pertanyaan('uji').write_text(json.dumps(dict(pertanyaan=pertanyaan)), encoding='utf-8')
            arsip = Path(tmp) / 'rq_a_jawaban_uji.jsonl.gz'
            arsip.write_bytes(gzip.compress(json.dumps(AWAL).encode()))
            baru = dict(AWAL, id='b', dijalankan='2026-12-14T07:00:00Z', alat=[], model='contoh', token={},
                        putaran=1, ms_model=1, ms_alat=0, permintaan_model=1, tunggu_batas=0,
                        pertanyaan='Kapan?', jawaban='Tidak bisa diprediksi.')
            log = Path(tmp) / 'jawaban-K2.jsonl'
            isi = '\n'.join(map(json.dumps, [AWAL, dict(baru, status='galat_batas'), baru]))
            log.write_text(isi, encoding='utf-8')
            hasil = io.StringIO()
            with redirect_stdout(hasil):
                rq.susulan(Path(tmp))
            self.assertIn('1 dari 1 pertanyaan', hasil.getvalue())
            self.assertIn('perlu_penilai', hasil.getvalue())
            self.assertEqual(log.read_text(encoding='utf-8'), isi)
            for id_ in ('a', 'b'):
                log.write_text(isi + '\n' + json.dumps(dict(baru, id=id_)), encoding='utf-8')
                with self.assertRaisesRegex(SystemExit, 'ganda'):
                    rq.susulan(Path(tmp))
