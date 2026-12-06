"""Uji skrip 04 dan 05 (RQ-L2/L3) dari ujung ke ujung dengan data buatan: validasi
silang, pemilihan kandidat, pembekuan, skor pembanding, hipotesis, lead time, kunci
protokol, dan tulisan hasilnya.

Jalankan dari root repo: research/.venv/Scripts/python -m unittest discover -s research/tests
"""

import importlib.util
import json
import sys
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import numpy as np
import pandas as pd

RESEARCH = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RESEARCH))

from sigap_riset import cuaca, longsor, rancangan  # noqa: E402
from sigap_riset.pemicu import KANDIDAT, tambah_fitur  # noqa: E402
from sigap_riset.waktu import dasarian  # noqa: E402


def muat(nama: str, berkas: str):
    spec = importlib.util.spec_from_file_location(nama, RESEARCH / berkas)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


# Nama skrip diawali angka, jadi dimuat lewat importlib.
uji = muat('uji_longsor', '05_uji_longsor.py')
pengembangan = uji.pengembangan


def buatan(n: int, tahun_awal: int, tahun_akhir: int, seed: int, ruang: bool = False, kuat: float = 3.0):
    """Himpunan kasus–rujukan buatan dengan besaran pemicu acak. Pada baris kasus hujan
    hari itu dan dua hari sebelumnya rata-rata `kuat` kali lebih besar, dan tanahnya
    sedikit lebih basah; hujan yang lebih lama tidak berbeda."""
    rng = np.random.default_rng(seed)
    years = list(range(tahun_awal, tahun_akhir + 1))
    cases = pd.DataFrame([
        {'id': f'k{i}', 'lat': round(-7 - i * 0.013, 5), 'lon': round(107 + i * 0.017, 5),
         'tanggal': date(years[i % len(years)], 1 + (i * 5) % 12, 5 + (i * 3) % 20)}
        for i in range(n)
    ])
    months = {c.id: rancangan.bulan_lain(c.tanggal, date(tahun_awal, 1, 1), date(tahun_akhir, 12, 31), 3, c.id) for c in cases.itertuples()}
    sets = rancangan.himpunan_waktu(cases, months)
    if ruang:
        extra = [
            {'kasus_id': c.id, 'jenis': kind, 'lat': round(c.lat + (j + 1) * step, 5), 'lon': round(c.lon - (j + 1) * step, 5), 'tanggal': c.tanggal}
            for c in cases.itertuples() for kind, step in (('kontrol_prov', 0.31), ('kontrol_kab', 0.021)) for j in range(4)
        ]
        sets = pd.concat([sets, pd.DataFrame(extra)], ignore_index=True)
    sets = rancangan.dengan_jendela(sets)
    scale = np.where(sets['jenis'] == 'kasus', kuat, 1.0)
    raw = pd.DataFrame({
        'p0': rng.exponential(6 * scale),
        'p12': rng.exponential(12 * scale),
        'p39': rng.exponential(40, len(sets)),
        'p1032': rng.exponential(120, len(sets)),
        'sm3': np.clip(rng.normal(0.33 + 0.04 * (scale > 1), 0.05), 0.05, 0.6),
    })
    raw['r3'] = raw['p0'] + raw['p12']
    raw['ar3'] = raw['p0'] + 0.855 * raw['p12']
    return tambah_fitur(pd.concat([sets.reset_index(drop=True), raw], axis=1)), cases


class PengembanganTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.table, cls.cases = buatan(400, 2017, 2021, seed=11)
        cls.hasil = pengembangan.kembangkan(cls.table)

    def test_lengkap_membuang_himpunan_yang_rumpang(self):
        table = self.table.copy()
        first, second = table['kasus_id'].unique()[:2]
        table.loc[(table['kasus_id'] == first) & (table['jenis'] == 'kasus'), 'l0'] = np.nan     # kasusnya hilang
        table.loc[(table['kasus_id'] == second) & (table['jenis'] != 'kasus'), 'sm'] = np.nan    # semua rujukannya hilang
        complete = pengembangan.lengkap(table)
        self.assertNotIn(first, set(complete['kasus_id']))
        self.assertNotIn(second, set(complete['kasus_id']))
        self.assertEqual(complete['kasus_id'].nunique(), 398)

    def test_validasi_silang_menilai_tiap_kasus_tepat_sekali(self):
        cv = pengembangan.validasi_silang(self.table, KANDIDAT['A'])
        self.assertEqual(cv['auc']['n_kasus'], 400)
        self.assertGreater(cv['auc']['nilai'], 0.7)
        self.assertLess(cv['auc']['bawah'], cv['auc']['nilai'])
        self.assertGreater(cv['auc']['atas'], cv['auc']['nilai'])
        self.assertEqual(set(cv), {'auc', 'auc_bulan', 'auc_waktu'})

    def test_hasil_pengembangan(self):
        h = self.hasil
        self.assertEqual(h['n_kasus'], 400)
        self.assertEqual(h['n_rujukan']['kontrol_waktu'], 1200)
        self.assertEqual(h['tahun'], [2017, 2018, 2019, 2020, 2021])
        self.assertEqual(set(h['kandidat']), set(KANDIDAT))
        for name, c in h['kandidat'].items():
            self.assertTrue(c['konvergen'])
            self.assertEqual(len(c['beta']), len(KANDIDAT[name]))
            # Hujan hari kejadian dan dua hari sebelumnya memang lebih besar pada kasus buatan.
            self.assertGreater(c['beta'][0], 0.3)
            self.assertGreater(c['beta'][1], 0.3)
        self.assertIn(h['terpilih'], KANDIDAT)
        self.assertIn(h['hujan_saja'], ('A', 'B'))
        self.assertIn(h['dengan_lengas'], ('C', 'D'))
        self.assertTrue(h['periksa_alur']['lulus'])
        levels = h['ambang_level']['nilai']
        self.assertEqual(levels, sorted(levels))
        self.assertEqual(h['ambang_level']['kuantil'], [0.90, 0.97, 0.995])

    def test_ambang_level_adalah_kuantil_rujukan_bulan_lain(self):
        h = self.hasil
        table = pengembangan.lengkap(self.table)
        name = h['terpilih']
        scores = pengembangan.beri_skor(table, KANDIDAT[name], h['kandidat'][name]['beta'])
        ordinary = scores[(table['jenis'] == 'kontrol_waktu').to_numpy()]
        self.assertAlmostEqual(float((ordinary >= h['ambang_level']['nilai'][0]).mean()), 0.10, delta=0.005)

    def test_aturan_hemat(self):
        cv = {'A': 0.700, 'B': 0.703, 'C': 0.712, 'D': 0.716}
        # C berjarak 0,004 dari D (terbaik) dan lebih sedikit fiturnya; A dan B terlalu jauh.
        self.assertEqual(pengembangan.pilih(cv, tuple(KANDIDAT)), 'C')
        self.assertEqual(pengembangan.pilih(cv, ('A', 'B')), 'A')
        self.assertEqual(pengembangan.pilih(cv, ('C', 'D')), 'C')
        self.assertEqual(pengembangan.pilih({'A': 0.60, 'B': 0.70, 'C': 0.62, 'D': 0.69}, tuple(KANDIDAT)), 'B')
        # Jumlah fitur sama: yang AUC-nya lebih tinggi.
        self.assertEqual(pengembangan.pilih({'A': 0.6, 'B': 0.701, 'C': 0.700, 'D': 0.6}, ('B', 'C')), 'C')

    def test_label_teracak_menghapus_hubungan(self):
        shuffled = pengembangan.acak_label(self.table)
        self.assertEqual(int((shuffled['jenis'] == 'kasus').sum()), 400)
        self.assertEqual(shuffled['jenis'].value_counts().to_dict(), self.table['jenis'].value_counts().to_dict())
        self.assertLess(int((shuffled['jenis'] == self.table['jenis']).sum()), len(shuffled))
        cv = pengembangan.validasi_silang(shuffled, KANDIDAT['A'])
        self.assertAlmostEqual(cv['auc']['nilai'], 0.5, delta=0.06)

    def test_lipatan_label_teracak_tetap_tahun_kejadian_asli(self):
        """Kasus buatan kebanyakan jatuh di satu tahun, seperti data asli (2020). Bila lipatan
        ikut tahun kasus acak, AUC label teracak turun jauh di bawah 0,5."""
        table, _ = buatan(600, 2017, 2021, seed=31)
        original = pengembangan.tahun_lipatan(table)
        values = []
        for seed in range(6):
            shuffled = pengembangan.acak_label(table, seed)
            self.assertTrue((shuffled['lipatan'] == original).all())
            values.append(pengembangan.validasi_silang(shuffled, KANDIDAT['A'])['auc']['nilai'])
        self.assertAlmostEqual(float(np.mean(values)), 0.5, delta=0.03)

    def test_model_beku_dan_sidiknya(self):
        model = {'versi': '1.0', 'dibuat': 'x', 'protokol': {'commit': 'abc', 'waktu': 't', 'sha256': 's'}, 'label_teracak': False,
                 'sumber_utama': 'ifs', 'sumber': {'ifs': self.hasil}}
        model['sidik'] = longsor.sidik(model)
        text = pengembangan.markdown(model)
        self.assertIn('Terpilih sebagai SIGAP-L', text)
        self.assertIn(model['sidik'], text)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'longsor_model.json'
            path.write_text(json.dumps(model), encoding='utf-8')
            with mock.patch.object(longsor, 'MODEL_BEKU', path):
                self.assertEqual(longsor.muat_model()['sidik'], model['sidik'])
                model['sumber']['ifs']['kandidat']['A']['beta'][0] += 0.001
                path.write_text(json.dumps(model), encoding='utf-8')
                with self.assertRaises(RuntimeError):
                    longsor.muat_model()


class KunciProtokolTest(unittest.TestCase):
    def jalankan(self, status='', commit='a' * 40, leluhur=0):
        def git(*args):
            if args[0] == 'status':
                return SimpleNamespace(stdout=status, returncode=0)
            if args[0] == 'log':
                return SimpleNamespace(stdout=commit + '\n' if commit else '', returncode=0)
            if args[0] == 'merge-base':
                return SimpleNamespace(stdout='', returncode=leluhur)
            return SimpleNamespace(stdout='2026-12-07T10:00:00+07:00\n', returncode=0)

        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'PROTOKOL_LONGSOR.md'
            path.write_text('isi', encoding='utf-8')
            with mock.patch.object(longsor, 'PROTOKOL', path), mock.patch.object(longsor, 'ROOT', Path(folder)), mock.patch.object(longsor, '_git', git):
                return longsor.kunci_protokol()

    def test_terkunci(self):
        lock = self.jalankan()
        self.assertEqual(lock['commit'], 'a' * 40)
        self.assertEqual(lock['waktu'], '2026-12-07T10:00:00+07:00')
        self.assertEqual(len(lock['sha256']), 64)

    def test_ditolak_bila_berubah_belum_dikomit_atau_belum_dipush(self):
        with self.assertRaises(longsor.ProtokolBelumDikunci):
            self.jalankan(status=' M research/PROTOKOL_LONGSOR.md\n')
        with self.assertRaises(longsor.ProtokolBelumDikunci):
            self.jalankan(commit='')
        with self.assertRaises(longsor.ProtokolBelumDikunci):
            self.jalankan(leluhur=1)

    def test_ditolak_bila_berkas_tidak_ada(self):
        with mock.patch.object(longsor, 'PROTOKOL', RESEARCH / 'tidak-ada.md'), self.assertRaises(longsor.ProtokolBelumDikunci):
            longsor.kunci_protokol()


class KelengkapanTest(unittest.TestCase):
    """Pengembangan dan uji tidak boleh berjalan pada unduhan yang baru sebagian."""

    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        root = Path(self.folder.name)
        self.case = {'id': 'x', 'lat': -7.1, 'lon': 110.2, 'tanggal': date(2024, 5, 15)}
        self.sets = rancangan.dengan_jendela(rancangan.himpunan_waktu(pd.DataFrame([self.case]), {'x': [(2023, 2)]}))
        self.patches = [
            mock.patch.object(longsor, 'GUDANG_IFS', root / 'ifs.jsonl'),
            mock.patch.object(longsor, 'GUDANG_POWER', root / 'power'),
            mock.patch.object(longsor, 'GUDANG_PRAKIRAAN', root / 'prakiraan.jsonl'),
            mock.patch.object(longsor, 'KASUS_GEMPA', root / 'kasus_gempa.csv'),
            mock.patch.object(longsor, 'KELAS_BAHAYA', root / 'kelas_bahaya.parquet'),
        ]
        for patch in self.patches:
            patch.start()

    def tearDown(self):
        for patch in self.patches:
            patch.stop()
        self.folder.cleanup()

    def isi_cuaca(self):
        gudang = cuaca.Gudang(longsor.GUDANG_IFS)
        gudang.tambah([{'k': cuaca.kunci(w['lat'], w['lon'], w['mulai'], w['selesai']), 'mulai': w['mulai'].isoformat(),
                        'selesai': w['selesai'].isoformat(), 'p': [], 'sm': []} for w in longsor.jendela_unik(self.sets)])
        empty = np.zeros(3, np.float32)
        cuaca.GudangPower(longsor.GUDANG_POWER).simpan(*cuaca.sel_imerg(-7.1, 110.2), {'IMERG_PRECTOT': empty, 'GWETROOT': empty})

    def test_unduhan_kurang_menghentikan(self):
        self.assertEqual(longsor.kurang_unduh(self.sets, ('ifs', 'imerg')), {'ifs': (0, 2), 'imerg': (0, 1)})
        with self.assertRaises(SystemExit):
            longsor.pastikan_terunduh(self.sets, ('ifs',))
        self.isi_cuaca()
        self.assertEqual(longsor.kurang_unduh(self.sets, ('ifs', 'imerg')), {})
        longsor.pastikan_terunduh(self.sets, ('ifs', 'imerg'))

    def test_uji_menunggu_prakiraan_gempa_dan_kelas_bahaya(self):
        self.isi_cuaca()
        with self.assertRaises(SystemExit):
            uji.pastikan_siap(self.sets, ('ifs', 'imerg'))
        start, end = longsor.jendela_prakiraan(self.case['tanggal'])
        cuaca.Gudang(longsor.GUDANG_PRAKIRAAN).tambah([{'k': cuaca.kunci(-7.1, 110.2, start, end), 'mulai': start.isoformat(), 'selesai': end.isoformat()}])
        with self.assertRaises(SystemExit):
            uji.pastikan_siap(self.sets, ('ifs', 'imerg'))        # tanda gempa dan kelas bahaya belum ada
        longsor.KASUS_GEMPA.write_text('kasus_id\n', encoding='utf-8')
        pd.DataFrame({'lat': [-7.1], 'lon': [110.2], 'kelas': [2]}).to_parquet(longsor.KELAS_BAHAYA)
        uji.pastikan_siap(self.sets, ('ifs', 'imerg'))


class UjiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        dev, _ = buatan(400, 2017, 2021, seed=11)
        cls.table, cls.cases = buatan(150, 2022, 2024, seed=23, ruang=True)
        source = pengembangan.kembangkan(dev)
        cls.model = {'versi': '1.0', 'dibuat': '2026-12-07 00:00 UTC', 'protokol': {'commit': 'c' * 40, 'waktu': 't', 'sha256': 's'},
                     'label_teracak': False, 'sumber_utama': 'ifs', 'sumber': {'ifs': source, 'imerg': source}}
        cls.model['sidik'] = longsor.sidik(cls.model)
        ids = cls.cases['id']
        cls.inventory = pd.DataFrame({
            'id': ids,
            'tanggal': cls.cases['tanggal'],
            'kab_kode': ['33.07'] * len(ids),
            'prov_kode': ['33' if i % 2 else '12' for i in range(len(ids))],
            'presisi_tanggal': ['hari' if i % 10 else 'bulan' for i in range(len(ids))],
            'sumber': ['pvmbg-lapangan' if i % 3 else 'magma-tanggapan' for i in range(len(ids))],
            'tipe_diketahui': [i % 2 == 0 for i in range(len(ids))],
        })
        rng = np.random.default_rng(5)
        sampel = cls.table[['kasus_id', 'jenis', 'lat', 'lon', 'tanggal']].copy()
        sampel = sampel[sampel['jenis'] != 'kontrol_bulan']
        sampel['tahun'] = [d.year for d in sampel['tanggal']]
        sampel['bulan'] = [d.month for d in sampel['tanggal']]
        # Produk resmi buatan: sedikit lebih tinggi pada kasus, jadi AUC-nya di atas 0,5 tetapi lemah.
        sampel['skor_potensi'] = np.clip(rng.integers(0, 4, len(sampel)) + (sampel['jenis'] == 'kasus') * rng.integers(0, 2, len(sampel)), 0, 3)
        sampel['skor_zkgt'] = rng.integers(0, 4, len(sampel))
        periods = {dasarian(d) for d in cls.table['tanggal']}
        missing = sorted(periods)[0]
        levels = {('33.07', *p): int(rng.integers(0, 4)) for p in sorted(periods) if rng.random() < 0.3}
        points = cls.table[['lat', 'lon']].drop_duplicates().reset_index(drop=True)
        points['kelas'] = rng.integers(0, 4, len(points))
        cls.folder = tempfile.TemporaryDirectory()
        cls.shared = {
            'acak': False, 'sampel': sampel.drop(columns='tanggal'), 'levels': levels, 'available': periods - {missing},
            'kelas': points, 'gempa': set(ids[:7]), 'prakiraan': cuaca.Gudang(Path(cls.folder.name) / 'prakiraan.jsonl'),
        }
        cls.missing = missing
        cls.sets = cls.table[['kasus_id', 'jenis', 'lat', 'lon', 'tanggal', 'mulai', 'selesai']]
        with mock.patch.object(pengembangan, 'muat_fitur', return_value=cls.table), \
                mock.patch.object(longsor, 'GUDANG_IFS', Path(cls.folder.name) / 'ifs.jsonl'):
            cls.rows, cls.keputusan = uji.evaluasi_sumber('ifs', cls.sets, cls.model, cls.inventory, cls.shared, utama=True)
            cls.rows_imerg, _ = uji.evaluasi_sumber('imerg', cls.sets, cls.model, cls.inventory, cls.shared, utama=False)
        cls.hasil = pd.DataFrame(cls.rows)

    @classmethod
    def tearDownClass(cls):
        cls.folder.cleanup()

    def skor(self):
        table = uji.tambah_skor(self.table, self.model['sumber']['ifs'], self.inventory, self.shared['kelas'])
        return uji.tambah_produk_resmi(table, self.shared['sampel'], self.inventory, self.shared['levels'], self.shared['available'])

    def test_skor_model_dan_aturan_pembanding(self):
        table = self.skor()
        source = self.model['sumber']['ifs']
        name = source['terpilih']
        expected = self.table[list(KANDIDAT[name])].to_numpy() @ np.array(source['kandidat'][name]['beta'])
        np.testing.assert_allclose(table['skor_sigap'], expected)
        self.assertLessEqual(set(table['level_sigap'].unique()), {0, 1, 2, 3})
        self.assertEqual(int((table['level_sigap'] >= 1).sum()), int((table['skor_sigap'] >= source['ambang_level']['nilai'][0]).sum()))
        self.assertLessEqual(set(table['skor_bilews'].unique()), {0, 1, 2})
        self.assertLessEqual(set(table['skor_v02'].unique()), {0, 1, 2, 3})
        self.assertLessEqual(set(table['skor_v1'].unique()), {0, 1, 2, 3})
        # Aturan v1 tidak pernah melebihi level pemicunya, dan nol di luar zona bahaya.
        self.assertTrue((table['skor_v1'] <= table['level_sigap']).all())
        outside = table.merge(self.shared['kelas'], on=['lat', 'lon'])
        self.assertTrue((outside.loc[outside['kelas'] == 0, 'skor_v1'] == 0).all())
        self.assertEqual(set(table['pulau'].unique()), {'jawa', 'sumatra'})

    def test_skor_produk_resmi_dipasang_ke_baris_yang_benar(self):
        table = self.skor()
        sampel = self.shared['sampel']
        case_id = self.cases['id'][3]
        case_score = sampel[(sampel['kasus_id'] == case_id) & (sampel['jenis'] == 'kasus')]['skor_potensi'].iloc[0]
        rows = table[table['kasus_id'] == case_id]
        # Rujukan sebulan memakai nilai bulan kejadian, sama dengan kasusnya.
        self.assertTrue((rows.loc[rows['jenis'].isin(['kasus', 'kontrol_bulan']), 'skor_potensi'] == case_score).all())
        other = rows[rows['jenis'] == 'kontrol_waktu'].iloc[0]
        wanted = sampel[(sampel['kasus_id'] == case_id) & (sampel['jenis'] == 'kontrol_waktu') & (sampel['tahun'] == other['tanggal'].year) & (sampel['bulan'] == other['tanggal'].month)]
        self.assertEqual(other['skor_potensi'], wanted['skor_potensi'].iloc[0])
        spatial = rows[rows['jenis'] == 'kontrol_prov'].iloc[0]
        wanted = sampel[(sampel['kasus_id'] == case_id) & (sampel['jenis'] == 'kontrol_prov') & (sampel['lat'] == spatial['lat'])]
        self.assertEqual(spatial['skor_zkgt'], wanted['skor_zkgt'].iloc[0])

    def test_cews_menurut_dasarian_baris(self):
        table = self.skor()
        temporal = table[~table['jenis'].isin(longsor.KONTROL_RUANG)]
        for row in temporal.head(60).itertuples():
            period = dasarian(row.tanggal)
            if period == self.missing:
                self.assertTrue(np.isnan(row.skor_cews))        # dasarian tanpa produk
            else:
                self.assertEqual(row.skor_cews, self.shared['levels'].get(('33.07', *period), 0))
        self.assertTrue(table.loc[table['jenis'].isin(longsor.KONTROL_RUANG), 'skor_cews'].isna().all())

    def test_selisih_pada_baris_yang_sama(self):
        table = self.skor()
        result = uji.selisih(table, 'skor_sigap', 'skor_cews', ('kontrol_waktu',))
        self.assertGreater(result['nilai'], 0.1)
        self.assertGreater(result['bawah'], 0)
        self.assertAlmostEqual(result['auc_a'] - result['auc_b'], result['nilai'], places=10)
        # Skor yang sama persis: selisih nol.
        same = uji.selisih(table, 'skor_sigap', 'skor_sigap', ('kontrol_bulan',))
        self.assertEqual((same['nilai'], same['bawah'], same['atas']), (0, 0, 0))
        wide = uji.selisih(table, 'skor_sigap', 'skor_cews', ('kontrol_waktu',), 0.975)
        self.assertLess(wide['bawah'], result['bawah'])

    def test_hipotesis_dan_bagian_hasil(self):
        k = self.keputusan
        self.assertTrue(k['H1a'] and k['H1b'] and k['H2'])
        self.assertEqual(k['h2']['n_kasus'], 135)                      # 150 kasus, 15 berpresisi 'bulan'
        self.assertEqual(k['h1a']['tingkat'], 0.975)
        self.assertEqual(set(self.hasil['bagian']), {'auc', 'hipotesis', 'hipotesis_cara_lain', 'kandidat', 'selisih', 'ambang', 'sensitivitas'})
        pvmbg = self.hasil[(self.hasil['bagian'] == 'auc') & (self.hasil['skor'] == 'skor_potensi') & (self.hasil['kontrol'] == 'sebulan')].iloc[0]
        self.assertEqual((pvmbg['nilai'], pvmbg['bawah'], pvmbg['atas']), (0.5, 0.5, 0.5))   # menurut rancangan
        sens = self.hasil[self.hasil['bagian'] == 'sensitivitas']
        names = set(sens['analisis'])
        self.assertLessEqual({'semua presisi tanggal', 'Jawa', 'luar Jawa', 'tipe diketahui', 'tanpa kasus yang didahului gempa kuat',
                              'skor tertinggi D-1 sampai D+1', 'tahun 2022', 'sumber magma-tanggapan'}, names)
        semua = sens[(sens['analisis'] == 'semua presisi tanggal') & (sens['kontrol'] == 'sebulan')].iloc[0]
        self.assertEqual(semua['n_kasus'], 150)
        tanpa_gempa = sens[(sens['analisis'] == 'tanpa kasus yang didahului gempa kuat') & (sens['kontrol'] == 'sebulan')].iloc[0]
        self.assertLess(tanpa_gempa['n_kasus'], 135)
        # Sumber pembanding tidak mengulang sensitivitas.
        self.assertNotIn('sensitivitas', {r['bagian'] for r in self.rows_imerg})

    def test_selang_memakai_klaster_hari_kali_kab_kota(self):
        # Semua kasus buatan ada di satu kab/kota, jadi klasternya = tanggal kejadian yang berbeda.
        dates = self.inventory.set_index('id')['tanggal']
        harian = self.inventory.loc[self.inventory['presisi_tanggal'] == 'hari', 'id']
        self.assertEqual(self.keputusan['h2']['n_klaster'], dates[harian].nunique())
        self.assertLess(self.keputusan['h2']['n_klaster'], self.keputusan['h2']['n_kasus'])
        other = self.hasil[self.hasil['bagian'] == 'hipotesis_cara_lain']
        self.assertEqual(len(other), 8)
        per_case = other[other['analisis'] == 'H2, bootstrap per kasus'].iloc[0]
        weighted = other[other['analisis'] == 'H2, bobot sama per klaster'].iloc[0]
        # Nilai tengahnya sama dengan cara utama; yang berbeda hanya selangnya.
        self.assertAlmostEqual(per_case['nilai'], self.keputusan['h2']['nilai'], places=12)
        self.assertNotEqual((per_case['bawah'], per_case['atas']), (self.keputusan['h2']['bawah'], self.keputusan['h2']['atas']))
        # Bobot sama per klaster mengubah nilai tengahnya (klaster besar tidak lagi lebih berat).
        self.assertNotAlmostEqual(weighted['nilai'], self.keputusan['h2']['nilai'], places=6)
        self.assertAlmostEqual(weighted['nilai'], self.keputusan['h2']['nilai'], delta=0.03)

    def test_kandidat_di_data_uji(self):
        part = self.hasil[self.hasil['bagian'] == 'kandidat']
        self.assertEqual(set(part['analisis']), {'kandidat A', 'kandidat B', 'kandidat C', 'kandidat D'})
        chosen = self.model['sumber']['ifs']['terpilih']
        mine = part[(part['analisis'] == f'kandidat {chosen}') & (part['kontrol'] == 'sebulan')].iloc[0]
        self.assertAlmostEqual(mine['nilai'], self.keputusan['h2']['nilai'], places=12)

    def test_tahap_temporal_terulang_persis_saat_spasial_ditambahkan(self):
        """Tahap 1 (tanpa titik kontrol spasial) lalu tahap lengkap: semua angka tahap 1 harus sama."""
        temporal = self.table[~self.table['jenis'].isin(longsor.KONTROL_RUANG)].reset_index(drop=True)
        sets = temporal[['kasus_id', 'jenis', 'lat', 'lon', 'tanggal', 'mulai', 'selesai']]
        with mock.patch.object(pengembangan, 'muat_fitur', return_value=temporal), \
                mock.patch.object(longsor, 'GUDANG_IFS', Path(self.folder.name) / 'ifs.jsonl'):
            rows, keputusan = uji.evaluasi_sumber('ifs', sets, self.model, self.inventory, self.shared, utama=True)
        stage_one = pd.DataFrame(rows)
        self.assertFalse(stage_one['kontrol'].str.startswith('spasial').any())
        self.assertEqual(keputusan['h1a']['nilai'], self.keputusan['h1a']['nilai'])
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'hasil.csv'
            stage_one.to_csv(path, index=False)
            self.assertEqual(uji.beda_dari_hasil_lama(pd.read_csv(path), self.hasil), [])
        self.assertGreater(len(self.hasil), len(stage_one))

    def test_hasil_lama_yang_berubah_atau_hilang_ketahuan(self):
        old = self.hasil[self.hasil['bagian'].isin(['hipotesis', 'ambang'])].reset_index(drop=True)
        changed = self.hasil.copy()
        changed.loc[(changed['bagian'] == 'hipotesis') & (changed['analisis'] == 'H2'), 'bawah'] += 1e-6
        self.assertEqual(len(uji.beda_dari_hasil_lama(old, changed)), 1)
        self.assertIn('H2', uji.beda_dari_hasil_lama(old, changed)[0])
        missing = self.hasil[~((self.hasil['bagian'] == 'ambang') & (self.hasil['skor'] == 'skor_cews'))]
        self.assertEqual(len(uji.beda_dari_hasil_lama(old, missing)), 4)      # CEWS ≥ 1 dan ≥ 2, dua jenis rujukan

    def test_model_harus_dibekukan_di_bawah_protokol_ini_atau_pendahulunya(self):
        lock = {'commit': 'b' * 40, 'waktu': 't', 'sha256': 's'}

        def muat(model, ancestor=True):
            with mock.patch.object(longsor, 'kunci_protokol', return_value=lock), mock.patch.object(longsor, 'muat_model', return_value=model), \
                    mock.patch.object(longsor, 'leluhur', return_value=ancestor) as leluhur:
                result = uji.muat_model_terkunci()
            leluhur.assert_called_with(model['protokol']['commit'], lock['commit'])
            return result

        model, got = muat(self.model)
        self.assertEqual(got, lock)
        self.assertEqual(model['sidik'], self.model['sidik'])
        with self.assertRaises(SystemExit):
            muat(self.model, ancestor=False)
        with self.assertRaises(SystemExit):
            muat({**self.model, 'label_teracak': True})
        failed = json.loads(json.dumps(self.model))
        failed['sumber']['imerg']['periksa_alur']['lulus'] = False
        with self.assertRaises(SystemExit):
            muat(failed)

    def test_tulisan_hasil(self):
        table = pd.DataFrame(self.rows + self.rows_imerg)
        meta = {'dihitung': 'sekarang', 'n_kasus': 150, 'n_harian': 135}
        text = uji.markdown(table, self.model, meta, {'ifs': self.keputusan, 'imerg': self.keputusan})
        for needle in ('## Hipotesis yang ditetapkan sebelumnya', '| H1a |', '| H3 (RQ-L2) |', 'terdukung', '## Sensitivitas', 'POD dan POFD', 'NASA POWER',
                       'cara hitung lain', 'H2, bootstrap per kasus', 'Keempat kandidat pada data uji', '| kandidat D |', 'bootstrap klaster'):
            self.assertIn(needle, text)
        self.assertNotRegex(text, r'\bnan\b')

    def test_lead_time_sama_dengan_arsip_bila_prakiraan_sama(self):
        """Bila prakiraan persis sama dengan hujan arsip, skor lead 1 dan 2 = skor lead 0."""
        with tempfile.TemporaryDirectory() as folder:
            archive = cuaca.Gudang(Path(folder) / 'ifs.jsonl')
            forecast = cuaca.Gudang(Path(folder) / 'prakiraan.jsonl')
            case = {'id': 'x', 'lat': -7.1, 'lon': 110.2, 'tanggal': date(2024, 5, 15)}
            sets = rancangan.dengan_jendela(rancangan.himpunan_waktu(pd.DataFrame([case]), {}))
            start, end = sets['mulai'][0], sets['selesai'][0]
            n = (end - start).days + 1
            rain = np.random.default_rng(3).exponential(8, n).round(1)
            archive.tambah([{'k': cuaca.kunci(-7.1, 110.2, start, end), 'mulai': start.isoformat(), 'selesai': end.isoformat(),
                             'p': rain.tolist(), 'sm': [0.4] * n}])
            first = date(2024, 5, 1)
            f_start, f_end = first - timedelta(days=3), date(2024, 6, 1)
            same = [float(rain[(f_start + timedelta(days=i) - start).days]) for i in range((f_end - f_start).days + 1)]
            record = {'k': cuaca.kunci(-7.1, 110.2, f_start, f_end), 'mulai': f_start.isoformat(), 'selesai': f_end.isoformat()}
            for model_name in cuaca.MODEL_PRAKIRAAN:
                record[f'{model_name}|1'] = same
                record[f'{model_name}|2'] = same if model_name != 'jma_seamless' else [None] * len(same)
            forecast.tambah([record])
            with mock.patch.object(longsor, 'GUDANG_IFS', Path(folder) / 'ifs.jsonl'):
                table = longsor.fitur_ifs(sets, archive)
                source = self.model['sumber']['ifs']
                name = source['terpilih']
                table['skor_sigap'] = pengembangan.beri_skor(table, KANDIDAT[name], source['kandidat'][name]['beta'])
                lead = uji.tabel_lead(table, source, forecast)
            self.assertEqual(len(lead), 5)                       # kasus + 4 rujukan sebulan
            np.testing.assert_allclose(lead['ecmwf_ifs025|1'], lead['lead0'])
            np.testing.assert_allclose(lead['gfs_seamless|2'], lead['lead0'])
            self.assertTrue(lead['jma_seamless|2'].isna().all())  # prakiraan kosong → tidak ada skor

    def test_kasus_sebelum_prakiraan_tersedia_tidak_ikut(self):
        table = self.skor()
        lead = uji.tabel_lead(table, self.model['sumber']['ifs'], self.shared['prakiraan'])
        self.assertTrue((lead['kasus_id'].map(self.cases.set_index('id')['tanggal']) >= longsor.PRAKIRAAN_SEJAK).all())


if __name__ == '__main__':
    unittest.main()
