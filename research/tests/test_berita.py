"""Uji inventaris kejadian dari arsip berita (sigap_riset/berita.py) dengan berita buatan.

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import sys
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
