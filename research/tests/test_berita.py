"""Uji inventaris kejadian dari arsip berita (sigap_riset/berita.py) dengan berita buatan.

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

RESEARCH = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RESEARCH))

from sigap_riset import berita  # noqa: E402

WILAYAH = [
    {'kode': '32.01', 'nama': 'Kabupaten Bogor', 'tingkat': 'kabupaten', 'provinsi': 'Jawa Barat'},
    {'kode': '32.71', 'nama': 'Kota Bogor', 'tingkat': 'kota', 'provinsi': 'Jawa Barat'},
    {'kode': '32.05', 'nama': 'Kabupaten Garut', 'tingkat': 'kabupaten', 'provinsi': 'Jawa Barat'},
    {'kode': '32.79', 'nama': 'Kota Banjar', 'tingkat': 'kota', 'provinsi': 'Jawa Barat'},
    {'kode': '63.03', 'nama': 'Kabupaten Banjar', 'tingkat': 'kabupaten', 'provinsi': 'Kalimantan Selatan'},
    {'kode': '12.71', 'nama': 'Kota Medan', 'tingkat': 'kota', 'provinsi': 'Sumatera Utara'},
    {'kode': '13.75', 'nama': 'Kota Bukittinggi', 'tingkat': 'kota', 'provinsi': 'Sumatera Barat'},
    {'kode': '15.71', 'nama': 'Kota Jambi', 'tingkat': 'kota', 'provinsi': 'Jambi'},
    {'kode': '19.01', 'nama': 'Kabupaten Bangka', 'tingkat': 'kabupaten', 'provinsi': 'Kepulauan Bangka Belitung'},
    {'kode': '31.74', 'nama': 'Kota Administrasi Jakarta Selatan', 'tingkat': 'kota', 'provinsi': 'DKI Jakarta'},
    {'kode': '35.28', 'nama': 'Kabupaten Pamekasan', 'tingkat': 'kabupaten', 'provinsi': 'Jawa Timur'},
    {'kode': '71.09', 'nama': 'Kabupaten Kep. Siau Tagulandang Biaro', 'tingkat': 'kabupaten', 'provinsi': 'Sulawesi Utara'},
]
NAMA = {w['kode']: w['nama'] for w in WILAYAH}
PETA = berita.peta_satuan(WILAYAH)
BOGOR = '32.01+32.71'


def tag(kode: str, tinggi: bool = False) -> dict:
    return {'kode': kode, 'nama': NAMA[kode], 'keyakinan': 'tinggi' if tinggi else 'rendah'}


def item(title: str, *tags: dict, source: str = 'Media A', url: str = 'https://media-a.example.com', when: str = '2026-11-10T03:00:00.000Z',
         jenis: str = 'kejadian', indonesia: bool = True) -> dict:
    return {
        'guid': f'{title}|{source}|{when}', 'title': f'{title} - {source}', 'link': f'https://news.example.com/{abs(hash((title, source))) % 10**8}',
        'source': source, 'source_url': url, 'published_at': when, 'luar_negeri': False, 'indonesia': indonesia, 'jenis': jenis, 'kab_kota': list(tags), 'provinsi': [],
    }


class SatuanTest(unittest.TestCase):
    def test_kabupaten_dan_kota_senama_seprovinsi_digabung(self):
        self.assertEqual(PETA['32.01'], BOGOR)
        self.assertEqual(PETA['32.71'], BOGOR)
        self.assertEqual(PETA['32.05'], '32.05')
        # Kota Banjar (Jawa Barat) dan Kabupaten Banjar (Kalimantan Selatan) tetap terpisah.
        self.assertEqual((PETA['32.79'], PETA['63.03']), ('32.79', '63.03'))
        names = berita.nama_satuan(WILAYAH)
        self.assertEqual(names[BOGOR], 'Bogor (kabupaten dan kota)')
        self.assertEqual(names['32.05'], 'Kabupaten Garut')

    def test_daftar_wilayah_perekam(self):
        wilayah = berita.muat_wilayah()
        peta = berita.peta_satuan(wilayah)
        self.assertEqual(len(wilayah), 514)
        self.assertEqual(len(set(peta.values())), 489)
        self.assertEqual(sum('+' in satuan for satuan in set(peta.values())), 25)
        # Kab/kota yang nama polosnya sama dengan nama provinsi harus ada di daftar tolak.
        provinsi = {w['provinsi'] for w in wilayah}
        senama = {w['kode'] for w in wilayah if berita.nama_polos(w['nama']) in provinsi}
        self.assertTrue(senama)
        self.assertLessEqual(senama, berita.TAG_POLOS_DITOLAK)
        self.assertLessEqual(set(berita.TAG_POLOS_DITOLAK) | set(berita.SINGKATAN.values()), set(peta))


class JudulTest(unittest.TestCase):
    def test_akhiran_sumber_dan_ekor_nama_situs_dibuang(self):
        plain = item('Longsor Timbun Jalan di Garut')
        self.assertEqual(berita.judul(plain), 'Longsor Timbun Jalan di Garut')
        self.assertEqual(berita.judul_bersih(plain), 'Longsor Timbun Jalan di Garut')
        self.assertEqual(berita.judul_bersih(item('Longsor di Pasirlangu Putus Jalan - Ayo Bandung', source='Ayo Bandung')), 'Longsor di Pasirlangu Putus Jalan')
        self.assertEqual(berita.judul_bersih(item('Bocah Tertimbun Longsor di Aceh Tengah | KOMPAS SIANG')), 'Bocah Tertimbun Longsor di Aceh Tengah')
        self.assertEqual(berita.judul_bersih(item('Longsor di Agam – Sumbar Hari Ini - Kata Sumbar')), 'Longsor di Agam')
        # Ekor yang panjang adalah bagian judul, bukan nama situs.
        long_tail = 'Longsor di Garut - Tiga Rumah Rusak dan Jalan Desa Tertutup'
        self.assertEqual(berita.judul_bersih(item(long_tail)), long_tail)

    def test_penerbit_dari_domain_terdaftar(self):
        self.assertEqual(berita.penerbit({'source_url': 'https://jabar.tribunnews.com', 'source': 'Tribun Jabar'}), 'tribunnews.com')
        self.assertEqual(berita.penerbit({'source_url': 'https://www.kompas.co.id/x', 'source': 'Kompas'}), 'kompas.co.id')
        self.assertEqual(berita.penerbit({'source_url': 'https://sumbar.antaranews.com', 'source': 'ANTARA News Sumbar'}), 'antaranews.com')
        self.assertEqual(berita.penerbit({'source_url': 'https://radartegal.disway.id', 'source': 'Radar Tegal'}), 'disway.id')
        self.assertEqual(berita.penerbit({'source_url': None, 'source': ' Koran Desa '}), 'koran desa')

    def test_tanggal_terbit_menurut_wib(self):
        self.assertEqual(berita.tanggal_terbit({'published_at': '2026-11-10T16:59:00.000Z'}), date(2026, 11, 10))
        self.assertEqual(berita.tanggal_terbit({'published_at': '2026-11-10T17:00:00.000Z'}), date(2026, 11, 11))
        self.assertIsNone(berita.tanggal_terbit({'published_at': None}))


class SaringanTest(unittest.TestCase):
    def ketat(self, title: str, **kwargs) -> bool:
        return berita.kejadian_ketat(item(title, **kwargs))

    def test_laporan_kejadian_baru_lolos(self):
        for title in ('Longsor Timbun Jalan di Garut', 'Hujan Deras Picu Longsor di Tiga Kecamatan Kebumen, 1 Keluarga Mengungsi',
                      'Tebing 30 Meter Longsor di Magetan, Jalan Antardesa Terputus dan Listrik Padam', 'Longsor Kembali Terjadi di Jalan Raya Tajur'):
            self.assertTrue(self.ketat(title), title)

    def test_imbauan_lanjutan_dan_galian_tidak_dihitung(self):
        for title in (
            'Longsor Terjadi di Bola, Wabup Sikka Himbau Warga Selalu Waspada',
            'Longsor di Ciamis Putus Jalan, Warga Diimbau Hati-hati',
            'Jabar Dibayangi Ancaman Longsor pada Desember',
            'BNPB Mengingatkan Potensi Longsor Susulan di Agam',
            'Kemensos Salurkan Bantuan Logistik Korban Longsor Trenggalek',
            'SAR Hentikan Pencarian Dua Korban Longsor Banjarnegara',
            'Korban Longsor Banjarnegara Ditemukan di Cilacap',
            'Jalan Nasional Banjar-Ciamis Kembali Dibuka Setelah Tertutup Material Longsor',
            'KemenPU Pulihkan Akses Takengon-Gayo Lues yang Lumpuh Tertimbun Longsor',
            'Longsor Putus Akses Jalan, Pembersihan Capai 60 Persen',
            'Tiga Pekerja Tewas Tertimbun Longsor di Lokasi Tambang Emas Ilegal Bengkayang',
            'Gali Sumber Mata Air, Pria di Temanggung Tertimbun Longsor',
            'Longsor TPA Cipayung Picu Penumpukan Sampah di Depok',
        ):
            self.assertFalse(self.ketat(title), title)

    def test_kata_saringan_di_nama_situs_tidak_ikut(self):
        # "Waspada Aceh" dan "Peduli Rakyat" adalah nama media di ekor judul.
        self.assertTrue(self.ketat('Banjir dan Longsor Terjang Aceh Tengah - Waspada Aceh', source='Waspada Aceh'))
        self.assertTrue(self.ketat('Longsor Tutup Jalan Desa di Garut | Peduli Rakyat'))

    def test_hanya_label_kejadian_di_indonesia(self):
        self.assertFalse(self.ketat('Longsor Timbun Jalan di Garut', jenis='imbauan'))
        self.assertFalse(self.ketat('Longsor Timbun Jalan di Garut', indonesia=False))
        self.assertFalse(berita.kejadian_luas({**item('Longsor Timbun Jalan di Garut'), 'published_at': None}))
        # Definisi luas tetap menghitung berita lanjutan berlabel kejadian.
        self.assertTrue(berita.kejadian_luas(item('SAR Hentikan Pencarian Dua Korban Longsor Banjarnegara')))


class LokasiTest(unittest.TestCase):
    def satuan(self, title: str, *tags: dict, **kwargs):
        return berita.satuan_item(item(title, *tags, **kwargs), PETA)

    def test_satu_satuan_disebut(self):
        self.assertEqual(self.satuan('Longsor Timbun Jalan di Garut', tag('32.05')), '32.05')
        self.assertEqual(self.satuan('Longsor di Bogor Rusak Tiga Rumah', tag('32.01'), tag('32.71')), BOGOR)
        self.assertEqual(self.satuan('Longsor di Kep. Siau Tagulandang Biaro', tag('71.09')), '71.09')
        self.assertIsNone(self.satuan('Longsor Timbun Jalan Desa'))

    def test_sebutan_berawalan_menang_dan_dua_satuan_polos_ditolak(self):
        self.assertEqual(self.satuan('Longsor di Kabupaten Bogor, Akses ke Arah Garut Terputus', tag('32.01', True), tag('32.05')), BOGOR)
        self.assertIsNone(self.satuan('Longsor di Garut dan Bogor', tag('32.05'), tag('32.01'), tag('32.71')))
        self.assertIsNone(self.satuan('Bupati Garut dan Wali Kota Medan Kunjungi Lokasi', tag('32.05', True), tag('12.71', True)))

    def test_ruas_jalan_dan_tujuan_perjalanan_bukan_lokasi(self):
        self.assertIsNone(self.satuan('Longsor Susulan Timbun Jalan Bukittinggi-Lubuk Basung', tag('13.75')))
        self.assertIsNone(self.satuan('Jalur Medan–Berastagi Tertimbun Longsor', tag('12.71')))
        self.assertIsNone(self.satuan('Jalan di Sipirok Amblas, Longsor Putus Jalur ke Medan', tag('12.71')))
        self.assertEqual(self.satuan('Jalan Sipirok-Tarutung Putus, Longsor Juga Terjadi di Medan', tag('12.71')), '12.71')

    def test_nama_dari_ekor_situs_tidak_dipakai(self):
        self.assertIsNone(self.satuan('Longsor di Pasirlangu Putus Jalan Desa - Ayo Bogor', tag('32.01'), tag('32.71'), source='Ayo Bogor'))
        self.assertEqual(self.satuan('Longsor di Tajur Bogor Tutup Jalan - Metro Bogor', tag('32.01'), tag('32.71'), source='Metro Bogor'), BOGOR)

    def test_nama_provinsi_dan_singkatan_jakarta(self):
        self.assertIsNone(self.satuan('Longsor Tutup Jalan Lintas di Jambi', tag('15.71')))
        self.assertEqual(self.satuan('Longsor di Kota Jambi Timpa Dua Rumah', tag('15.71', True)), '15.71')
        # Sebutan polos yang ditolak tetap dihitung sebagai tempat lain.
        self.assertIsNone(self.satuan('Banjir dan Longsor Terjang Jambi hingga Pamekasan', tag('15.71'), tag('35.28')))
        self.assertIsNone(self.satuan('Lima Rumah Terdampak Longsor di Bangka Jaksel', tag('19.01')))
        self.assertEqual(self.satuan('Turap Longsor di Jagakarsa Jaksel Timpa Rumah'), '31.74')

    def test_satuan_disebut_tanpa_saringan(self):
        news = item('Jalur Medan–Berastagi Tertimbun Longsor di Garut', tag('12.71'), tag('32.05'))
        self.assertEqual(berita.satuan_disebut(news, PETA), {'12.71', '32.05'})


class BanjirTest(unittest.TestCase):
    """Aturan baca judul untuk berita banjir (PROTOKOL_BANJIR.md bagian 3), dengan daftar
    wilayah perekam yang sebenarnya karena singkatan kabupaten merujuk ke kodenya."""

    @classmethod
    def setUpClass(cls):
        cls.wilayah = berita.muat_wilayah()
        cls.peta = berita.peta_satuan(cls.wilayah)
        cls.kode = {w['nama']: w['kode'] for w in cls.wilayah}

    def tanda(self, nama: str, tinggi: bool = False) -> dict:
        return {'kode': self.kode[nama], 'nama': nama, 'keyakinan': 'tinggi' if tinggi else 'rendah'}

    def ketat(self, title: str) -> bool:
        return berita.kejadian_ketat(item(title), berita.SARINGAN_BANJIR)

    def satuan(self, title: str, *names: str, saringan=berita.SARINGAN_BANJIR):
        return berita.satuan_item(item(title, *(self.tanda(name) for name in names)), self.peta, saringan)

    def test_laporan_banjir_baru_lolos(self):
        for title in (
            'Banjir Rendam Dua Desa di Nias Selatan, 75 KK Terdampak',
            'Hujan Deras Picu Banjir di Padang, Warga Dievakuasi',
            'Banjir Bandang Terjang Deli Serdang, Ribuan Rumah Terendam',
            'Tanggul Sungai Plumbon Jebol, 440 Rumah di Semarang Terendam Banjir',
            # Kata benda prasarana sebagai sebab kejadian tidak menyaring.
            'Drainase Tersumbat Sampah, Rumah Warga di Ketangga Lombok Timur Terendam Banjir',
            'Bendungan Meluap, Ratusan Rumah di Cilacap Terendam Banjir',
            'BPBD Sumut catat 128 kepala keluarga terdampak banjir di Simalungun',
        ):
            self.assertTrue(self.ketat(title), title)

    def test_lanjutan_kebijakan_dan_bantuan_tidak_dihitung(self):
        for title in (
            'Banjir di Medan Mulai Surut, Warga Bersihkan Rumah',
            'Pemkot Mataram Siapkan Dapur Umum Terpusat Korban Banjir',
            'Wali Kota Janji Normalisasi Sungai Usai Banjir Rendam Bandung',
            'Pakar Soroti Infrastruktur Pengendali Banjir Usai Air Rendam Padang',
            'Update Banjir di Padang: 498 Jiwa Terdampak, 120 Rumah Terendam',
            'Pidie Jaya Tetapkan Tanggap Darurat Banjir 14 Hari, 4 Kecamatan Terdampak',
            'Penyebab Gedung Kopdes di Sumut Terendam Banjir, Lokasi Ternyata Dekat Sungai',
            'Pertamina Kirim Makanan untuk Korban Banjir Bandang Padang',
            'KemenPU Sediakan Sanitasi Darurat-Air Bersih bagi Korban Banjir Gayo Lues',
            'Mengenang Banjir Bandang Aceh Tamiang yang Terjang Ratusan Rumah',
            'Gibran Salurkan Bantuan Logistik Korban Banjir Padang',          # dari daftar longsor
            'BMKG: Waspada Banjir Rendam Pesisir Selatan Akhir Pekan Ini',     # imbauan
        ):
            self.assertFalse(self.ketat(title), title)

    def test_rob_lahar_tambang_dan_kiasan_bukan_banjir_yang_dimaksud(self):
        for title in (
            'Banjir Rob Rendam Pantai Marunda, Aktivitas Warga Jakarta Utara Terganggu',
            'Banjir Lahar Semeru Rendam Tiga Kecamatan di Lumajang',
            'Warga Hanyut di Banjir Kanal Timur Semarang',
            'Tambang Emas Ilegal di Bogor Terendam Banjir, 26 Penambang Terjebak',
            'Toko Roti di Garut Banjir Pesanan Akibat Viral',
        ):
            self.assertFalse(self.ketat(title), title)
            self.assertTrue(berita.kejadian_luas(item(title)), title)        # tetap menyingkirkan hari rujukan

    def test_saringan_longsor_tidak_ikut_berubah(self):
        # Tanda khas berita banjir tidak menyaring berita longsor, dan sebaliknya saringan bawaan tetap saringan longsor.
        title = 'Longsor di Garut Timbun Dua Rumah, Posko Didirikan'
        self.assertTrue(berita.kejadian_ketat(item(title)))
        self.assertTrue(berita.kejadian_ketat(item(title), berita.SARINGAN_LONGSOR))
        self.assertFalse(berita.kejadian_ketat(item(title), berita.SARINGAN_BANJIR))
        self.assertEqual(berita.SARINGAN_LONGSOR.singkatan, berita.SINGKATAN)
        self.assertIsNone(berita.SARINGAN_LONGSOR.perairan)

    def test_nama_perairan_bukan_tempat_banjir(self):
        title = 'Sungai Kapuas Meluap, Putussibau Terendam Banjir'
        self.assertIsNone(self.satuan(title, 'Kabupaten Kapuas'))
        self.assertEqual(self.satuan(title, 'Kabupaten Kapuas', saringan=berita.SARINGAN_LONGSOR), self.kode['Kabupaten Kapuas'])
        self.assertIsNone(self.satuan('Danau Toba Meluap, Permukiman Terendam', 'Kabupaten Toba'))
        self.assertIsNone(self.satuan('Batang Agam Meluap Rendam Puluhan Rumah', 'Kabupaten Agam'))
        # Nama yang juga muncul sebagai tempat tetap dipakai.
        self.assertEqual(self.satuan('Sungai Asahan Meluap, Ratusan Rumah di Asahan Terendam', 'Kabupaten Asahan'), self.kode['Kabupaten Asahan'])
        self.assertEqual(self.satuan('Banjir Rendam 9 Desa di Rokan Hilir', 'Kabupaten Rokan Hilir'), self.kode['Kabupaten Rokan Hilir'])

    def test_singkatan_kabupaten(self):
        tapteng = self.kode['Kabupaten Tapanuli Tengah']
        self.assertEqual(self.satuan('Banjir Selutut Rendam Tapteng, Rumah Rusak'), tapteng)
        self.assertEqual(self.satuan('Hujan Deras Guyur Pessel, Puluhan Rumah Terendam Banjir'), self.kode['Kabupaten Pesisir Selatan'])
        self.assertEqual(self.satuan('Banjir Rendam Perumahan di Tangsel'), self.kode['Kota Tangerang Selatan'])
        # Banjir di satu tempat dan longsor di tempat lain: dua satuan disebut, jadi tidak dipakai.
        campur = 'Sumut Diterjang Cuaca Ekstrem: Tebing Samosir Longsor, Banjir Selutut Rendam Tapteng'
        self.assertIsNone(self.satuan(campur, 'Kabupaten Samosir'))
        self.assertEqual(self.satuan(campur, 'Kabupaten Samosir', saringan=berita.SARINGAN_LONGSOR), self.kode['Kabupaten Samosir'])
        # "Loteng" di sini lantai atas rumah, bukan Lombok Tengah.
        self.assertEqual(self.satuan('Banjir Bandang Terjang Padang, Warga Naik ke Loteng', 'Kota Padang'), self.kode['Kota Padang'])
        # Singkatan Jakarta tetap berlaku untuk banjir.
        self.assertEqual(self.satuan('Banjir Rendam Kemang Jaksel Setinggi 1 Meter'), self.kode['Kota Administrasi Jakarta Selatan'])

    def test_daftar_singkatan_merujuk_ke_kab_kota_yang_ada(self):
        codes = berita.kode_singkatan(berita.SINGKATAN_KABUPATEN, self.wilayah)
        self.assertEqual(len(codes), len(berita.SINGKATAN_KABUPATEN))
        self.assertLessEqual(set(codes.values()), set(self.peta))
        self.assertEqual(len(set(codes.values())), len(codes))                    # tiap singkatan satu kab/kota berbeda
        self.assertEqual(berita.SARINGAN_BANJIR.singkatan, {**berita.SINGKATAN, **codes})
        # Kata biasa dan awal nama kabupaten lain tidak boleh jadi singkatan.
        self.assertFalse({'loteng', 'palas', 'mitra', 'benteng', 'tala', 'bolmong', 'oku'} & set(codes))
        self.assertTrue(all(word == word.lower() and word.isalpha() for word in codes))
        with self.assertRaises(KeyError):
            berita.kode_singkatan({'xyz': 'Kabupaten Tidak Ada'}, self.wilayah)


class BerkasTest(unittest.TestCase):
    def test_berkas_status_bukan_berita(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / 'berita-banjir'
            (folder / '2026' / '11').mkdir(parents=True)
            (folder / '2026' / '11' / 'abc.json').write_text(json.dumps(item('Banjir Rendam Garut')), encoding='utf-8')
            (folder / 'status.json').write_text('{"checked_at": "2026-12-07T00:00:00Z"}', encoding='utf-8')
            (folder / 'status-mundur.json').write_text('{"selesai": {}}', encoding='utf-8')
            self.assertEqual([i['title'] for i in berita.muat_berita(folder)], ['Banjir Rendam Garut - Media A'])
            self.assertEqual(berita.muat_berita(Path(tmp) / 'tidak-ada'), [])

    def test_berita_beku_selalu_sama_dan_hanya_kolom_analisis(self):
        items = [
            {**item('Banjir Rendam Garut', tag('32.05'), when='2026-11-10T07:00:00.000Z'), 'hari_kueri': '2026-11-09', 'jam_terbit_persis': False, 'isi_mundur': True,
             'first_seen_at': '2026-12-06T22:20:00.000Z', 'query': 'banjir after:2026-11-09 before:2026-11-10'},
            {**item('Banjir Rendam Medan', tag('12.71'), when='2026-11-08T02:15:00.000Z'), 'hari_kueri': '2026-11-07', 'jam_terbit_persis': True, 'isi_mundur': True},
        ]
        with tempfile.TemporaryDirectory() as tmp:
            a, b = Path(tmp) / 'a.jsonl.gz', Path(tmp) / 'sub' / 'b.jsonl.gz'
            berita.simpan_berita_beku(items, a)
            berita.simpan_berita_beku(list(reversed(items)), b)
            self.assertEqual(a.read_bytes(), b.read_bytes())                       # urutan masukan dan waktu tulis tidak berpengaruh
            frozen = berita.muat_berita_beku(a)
        self.assertEqual([i['title'] for i in frozen], ['Banjir Rendam Medan - Media A', 'Banjir Rendam Garut - Media A'])     # urut waktu terbit
        self.assertLessEqual(set(frozen[1]), set(berita.KOLOM_BEKU))
        self.assertNotIn('link', frozen[1])
        self.assertEqual((frozen[1]['hari_kueri'], frozen[1]['jam_terbit_persis'], frozen[1]['first_seen_at']), ('2026-11-09', False, '2026-12-06T22:20:00.000Z'))
        # Tautan disusun ulang dari guid; hasil saringan dan lokasi sama dengan berita aslinya.
        self.assertEqual(berita.tautan(frozen[1]), f"https://news.google.com/rss/articles/{frozen[1]['guid']}?oc=5")
        self.assertEqual(berita.tautan(items[0]), items[0]['link'])
        self.assertEqual(berita.tautan({}), '')
        for original, kept in zip(sorted(items, key=lambda i: i['published_at']), frozen):
            self.assertEqual(berita.satuan_item(kept, PETA, berita.SARINGAN_BANJIR), berita.satuan_item(original, PETA, berita.SARINGAN_BANJIR))
            self.assertEqual(berita.kejadian_ketat(kept, berita.SARINGAN_BANJIR), berita.kejadian_ketat(original, berita.SARINGAN_BANJIR))


def laporan(day: int, source: str, title: str = 'Longsor Timbun Jalan di Garut', kode: str = '32.05', month: int = 11) -> dict:
    # Tiap sumber punya domain terdaftarnya sendiri (mediaa.id, mediab.id).
    return item(title, tag(kode), source=source, url=f'https://www.{source.lower().replace(" ", "")}.id', when=f'2026-{month:02d}-{day:02d}T03:00:00.000Z')


class EpisodeTest(unittest.TestCase):
    def test_sel_butuh_penerbit_berbeda(self):
        items = [
            laporan(10, 'Media A'), laporan(10, 'Media B'),
            # Dua edisi daerah satu jaringan = satu penerbit.
            {**laporan(12, 'Tribun Jabar'), 'source_url': 'https://jabar.tribunnews.com'}, {**laporan(12, 'Tribun Jateng'), 'source_url': 'https://jateng.tribunnews.com'},
            laporan(14, 'Media A', 'SAR Hentikan Pencarian Korban Longsor Garut'),
        ]
        cells = berita.susun_sel(items, PETA)
        self.assertEqual(sorted(day for _, day in cells), [date(2026, 11, 10), date(2026, 11, 12)])
        self.assertEqual(len(cells[('32.05', date(2026, 11, 10))].penerbit), 2)
        self.assertEqual(len(cells[('32.05', date(2026, 11, 12))].penerbit), 1)
        episodes = berita.susun_episode(cells)
        self.assertEqual([(e.satuan, e.awal, e.n_penerbit, e.n_berita) for e in episodes], [('32.05', date(2026, 11, 10), 2, 2)])
        self.assertEqual(episodes[0].id, '32.05_2026-11-10')
        self.assertEqual(len(berita.susun_episode(cells, min_penerbit=1)), 1)       # 10 dan 12 Nov berselang 2 hari: satu episode

    def test_jeda_memisahkan_episode(self):
        items = []
        for day in (3, 5, 8, 12, 20):
            items += [laporan(day, 'Media A'), laporan(day, 'Media B')]
        cells = berita.susun_sel(items, PETA)
        episodes = berita.susun_episode(cells)
        self.assertEqual([(e.awal.day, e.akhir.day, e.n_hari) for e in episodes], [(3, 8, 3), (12, 12, 1), (20, 20, 1)])
        self.assertEqual([(e.awal.day, e.akhir.day) for e in berita.susun_episode(cells, jeda=7)], [(3, 12), (20, 20)])

    def test_hari_berita_memakai_definisi_luas(self):
        items = [
            laporan(10, 'Media A'),
            laporan(11, 'Media A', 'SAR Hentikan Pencarian Korban Longsor Garut'),
            item('Longsor di Garut dan Medan', tag('32.05'), tag('12.71'), when='2026-11-13T03:00:00.000Z'),
            {**laporan(15, 'Media A'), 'jenis': 'imbauan'},
        ]
        days = berita.hari_berita(items, PETA)
        self.assertEqual(days['32.05'], {date(2026, 11, 10), date(2026, 11, 11), date(2026, 11, 13)})
        self.assertEqual(days['12.71'], {date(2026, 11, 13)})
        self.assertEqual(berita.jumlah_harian(items)[date(2026, 11, 10)], 1)


if __name__ == '__main__':
    unittest.main()
