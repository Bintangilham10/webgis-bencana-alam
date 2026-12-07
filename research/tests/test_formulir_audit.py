"""Uji halaman formulir audit (sigap_riset/formulir_audit.py): susunan HTML-nya, data
yang ditanam di dalamnya, dan fungsi CSV di skripnya (dijalankan dengan Node bila ada).

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

RESEARCH = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RESEARCH))

from sigap_riset import formulir_audit  # noqa: E402

JAHIL = 'Longsor "besar", jalan putus; </script><script>alert(1)</script> & <b>tebal</b>'
BARIS = [
    {'no': 1, 'id': '32.05_2026-11-12', 'nama': 'Kabupaten Garut', 'awal': '2026-11-12', 'judul': 'Longsor Timbun Jalan di Garut (Media A) || Longsor di Garut (Media B)',
     'tautan': 'https://news.example.com/a?x=1&y=2 https://news.example.com/b', 'sebelumnya': '2026-11-11',
     'berita': [('Longsor Timbun Jalan di Garut', 'Media A', 'https://news.example.com/a?x=1&y=2'), ('Longsor di Garut', 'Media B', 'https://news.example.com/b')]},
    {'no': 2, 'id': '32.01+32.71_2026-10-14', 'nama': 'Bogor (kabupaten dan kota)', 'awal': '2026-10-14', 'judul': JAHIL, 'tautan': '', 'sebelumnya': '2026-10-13',
     'berita': [(JAHIL, 'Media <C>', 'https://news.example.com/c"onmouseover="x')]},
]


def halaman() -> str:
    return formulir_audit.halaman('Audit daftar kejadian longsor, bagian A', 'rq_l4_audit.csv', BARIS)


class HalamanTest(unittest.TestCase):
    def test_tiap_episode_punya_tautan_dan_isian(self):
        page = halaman()
        self.assertEqual(page.count('<section class="ep"'), 2)
        self.assertIn('<section class="ep" data-id="32.05_2026-11-12">', page)
        self.assertIn('<h2>1. Kabupaten Garut · berita pertama 2026-11-12</h2>', page)
        self.assertIn('<a href="https://news.example.com/a?x=1&amp;y=2" target="_blank" rel="noopener">Longsor Timbun Jalan di Garut</a> <span class="sumber">Media A</span>', page)
        for no in (1, 2):
            for kolom in ('longsor_baru', 'kab_kota_benar'):
                for nilai in ('ya', 'tidak'):
                    self.assertEqual(page.count(f'<input type="radio" name="{kolom}-{no}" value="{nilai}" data-kolom="{kolom}">'), 1)
            self.assertEqual(page.count(f'name="tanggal-{no}" data-kolom="tanggal_longsor"'), 1)
            self.assertEqual(page.count(f'name="catatan-{no}" data-kolom="catatan"'), 1)
        # Tombol cepat: tanggal berita pertama dan sehari sebelumnya.
        self.assertIn('data-tanggal="2026-11-12">hari berita</button>', page)
        self.assertIn('data-tanggal="2026-11-11">sehari sebelumnya</button>', page)
        self.assertIn('<button type="button" id="unduh">Unduh rq_l4_audit.csv</button>', page)
        self.assertIn('id="muat"', page)
        self.assertNotRegex(page, r'skor|level_v|hujan_1hari|pemicu')

    def test_teks_dari_berita_tidak_bisa_menyisipkan_markup(self):
        page = halaman()
        self.assertNotIn('<script>alert(1)', page)
        self.assertNotIn('<b>tebal</b>', page)
        self.assertNotIn('onmouseover="x"', page)
        self.assertIn('Media &lt;C&gt;', page)
        self.assertEqual(page.count('<script>'), 1)
        self.assertEqual(page.count('</script>'), 1)

    def test_data_lembar_tertanam_utuh(self):
        script = formulir_audit.skrip(BARIS, 'rq_l4_audit.csv')
        data = json.loads(re.search(r'^const BARIS = (.*);$', script, re.MULTILINE).group(1))
        self.assertEqual(data, [{k: row[k] for k in formulir_audit.KOLOM_LEMBAR} for row in BARIS])
        kolom = json.loads(re.search(r'^const KOLOM = (.*);$', script, re.MULTILINE).group(1))
        self.assertEqual(kolom, ['no', 'id', 'nama', 'awal', 'judul', 'tautan', 'longsor_baru', 'tanggal_longsor', 'kab_kota_benar', 'catatan'])
        self.assertNotIn('__', re.sub(r'/\*.*?\*/', '', script.split('function selCsv')[0]))     # semua tempat isian sudah diganti


class BanjirTest(unittest.TestCase):
    """Formulir yang sama untuk lembar audit banjir: hanya nama kolom isian dan kalimatnya yang berbeda."""

    def test_kolom_dan_kalimat_mengikuti_jenis_bahaya(self):
        self.assertEqual(formulir_audit.kolom_isian(), formulir_audit.KOLOM_ISIAN)
        self.assertEqual(formulir_audit.kolom_isian('banjir'), ['banjir_baru', 'tanggal_banjir', 'kab_kota_benar', 'catatan'])
        page = formulir_audit.halaman('Audit daftar kejadian banjir, bagian A', 'rq_f_audit.csv', BARIS, 'banjir')
        for no in (1, 2):
            for nilai in ('ya', 'tidak'):
                self.assertEqual(page.count(f'<input type="radio" name="banjir_baru-{no}" value="{nilai}" data-kolom="banjir_baru">'), 1)
            self.assertEqual(page.count(f'name="tanggal-{no}" data-kolom="tanggal_banjir"'), 1)
        self.assertIn('Banjir yang baru terjadi?', page)
        self.assertIn('<button type="button" id="unduh">Unduh rq_f_audit.csv</button>', page)
        self.assertNotIn('longsor_baru', page)
        self.assertNotIn('tanggal_longsor', page)
        script = formulir_audit.skrip(BARIS, 'rq_f_audit.csv', 'banjir')
        kolom = json.loads(re.search(r'^const KOLOM = (.*);$', script, re.MULTILINE).group(1))
        self.assertEqual(kolom, ['no', 'id', 'nama', 'awal', 'judul', 'tautan', 'banjir_baru', 'tanggal_banjir', 'kab_kota_benar', 'catatan'])
        self.assertEqual(json.loads(re.search(r'^const ISIAN = (.*);$', script, re.MULTILINE).group(1)), kolom[6:])


@unittest.skipUnless(shutil.which('node'), 'Node tidak terpasang')
class SkripTest(unittest.TestCase):
    """Fungsi CSV di skrip halaman, dijalankan di luar peramban (bagian DOM dilewati)."""

    def jalankan(self, ekor: str) -> dict:
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / 'skrip.js'
            file.write_text(formulir_audit.skrip(BARIS, 'rq_l4_audit.csv') + '\n' + ekor, encoding='utf-8')
            out = subprocess.run(['node', str(file)], capture_output=True, text=True, encoding='utf-8', timeout=60)
        self.assertEqual(out.returncode, 0, out.stderr)
        return json.loads(out.stdout)

    def test_csv_bolak_balik(self):
        isi = {'32.05_2026-11-12': {'longsor_baru': 'ya', 'tanggal_longsor': '2026-11-11', 'kab_kota_benar': 'ya', 'catatan': 'tebing 5 m, "jalan desa"; dua rumah\nbaris kedua'},
               '32.01+32.71_2026-10-14': {'longsor_baru': 'tidak'}}
        hasil = self.jalankan(f'const isi = {json.dumps(isi)}; const csv = keCsv(BARIS, isi); console.log(JSON.stringify({{csv, balik: dariCsv("\\ufeff" + csv)}}));')
        lines = hasil['csv'].split('\n')
        self.assertEqual(lines[0], 'no,id,nama,awal,judul,tautan,longsor_baru,tanggal_longsor,kab_kota_benar,catatan')
        self.assertTrue(hasil['csv'].endswith('\n'))
        balik = hasil['balik']
        self.assertEqual(len(balik), 2)
        self.assertEqual({k: balik[0][k] for k in ('no', 'id', 'awal', 'judul')}, {'no': '1', 'id': '32.05_2026-11-12', 'awal': '2026-11-12', 'judul': BARIS[0]['judul']})
        self.assertEqual({k: balik[0][k] for k in formulir_audit.KOLOM_ISIAN}, isi['32.05_2026-11-12'])
        self.assertEqual(balik[1]['judul'], JAHIL)
        self.assertEqual([balik[1][k] for k in formulir_audit.KOLOM_ISIAN], ['tidak', '', '', ''])

    def test_csv_dari_excel_berpemisah_titik_koma(self):
        teks = 'no;id;longsor_baru;catatan\r\n1;32.05_2026-11-12;Ya;"a; b, c"\r\n\r\n2;32.01+32.71_2026-10-14;;\r\n'
        hasil = self.jalankan(f'console.log(JSON.stringify({{baris: dariCsv({json.dumps(teks)})}}));')
        self.assertEqual(hasil['baris'], [
            {'no': '1', 'id': '32.05_2026-11-12', 'longsor_baru': 'Ya', 'catatan': 'a; b, c'},
            {'no': '2', 'id': '32.01+32.71_2026-10-14', 'longsor_baru': '', 'catatan': ''},
        ])


if __name__ == '__main__':
    unittest.main()
