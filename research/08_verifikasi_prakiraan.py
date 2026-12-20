"""Verifikasi indikasi longsor SIGAP pada prakiraan yang terekam (RQ-L4).

Pertanyaannya: kalau pemicu longsor SIGAP-L digerakkan prakiraan hujan yang direkam saat
itu juga, apakah ia membedakan hari-hari longsor dari hari lain di kab/kota yang sama?
Kejadian diambil dari arsip berita (sigap_riset/berita.py), skor dari arsip indikasi per
siklus model (sigap_riset/indikasi.py). Rancangan, hipotesis, dan aturan putusannya ada
di PROTOKOL_LONGSOR_PROSPEKTIF.md. Langkah `uji` menolak berjalan sebelum protokol dan
daftar kejadian dikomit tanpa perubahan dan commit itu ada di origin/main.

Jalankan dari root repo:
    research/.venv/Scripts/python research/08_verifikasi_prakiraan.py inventaris
        daftar kejadian dan lembar audit dari arsip berita (tidak membaca indikasi)
    research/.venv/Scripts/python research/08_verifikasi_prakiraan.py siklus
        hitung ulang indikasi dari hujan terarsip dan cocokkan dengan level terarsip
        (tidak membaca kejadian)
    research/.venv/Scripts/python research/08_verifikasi_prakiraan.py uji --acak-label
        kendali negatif saja: tanggal kejadian diacak, hasilnya harus sekitar 0,5
    research/.venv/Scripts/python research/08_verifikasi_prakiraan.py uji
        uji yang sebenarnya; menulis results/rq_l4_ringkasan.md, .csv, dan rq_l4_kasus.csv
    research/.venv/Scripts/python research/08_verifikasi_prakiraan.py pembanding
        pembanding tambahan protokol versi 1.1 pada bagian A (hujan 3 hari, BILEWS, dan
        perbandingan pada frekuensi menyala yang sama); menulis results/rq_l4_pembanding.md,
        .csv, dan rq_l4_pembanding_kasus.csv tanpa menyentuh hasil uji

Bagian B (bulan-bulan sesudah November 2026) memakai langkah yang sama dengan
`--bagian b --akhir 2026-12-31` (tanggal terakhir bulan yang sudah lengkap). Untuk bagian B
pembanding tambahan ikut dihitung langkah `uji`, dengan ambang yang dibekukan dari bagian A.

Dengan `--bahaya banjir` langkah yang sama menjalankan kajian banjir (RQ-F,
PROTOKOL_BANJIR.md): kejadian dari berita banjir, skor di titik pantau banjir, dan
level indikasi banjir. Berita banjir bagian A diambil mundur dari Google News
(recorder/scripts/berita-mundur.js, keluarannya di research/data/arsip-mundur/); langkah
`inventaris` membekukannya ke results/rq_f_berita.jsonl.gz, dan sejak itu semua langkah
membaca berkas beku itu. Berkas hasilnya berawalan rq_f.
"""

from __future__ import annotations

import argparse
import calendar
import hashlib
import json
import math
import re
import subprocess
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

import numpy as np
import pandas as pd

from sigap_riset import arsip, berita, cews, ensemble, formulir_audit, indikasi, longsor, metrik, rancangan
from sigap_riset.paths import DATA, RESULTS, ROOT
from sigap_riset.pemicu import pulau
from sigap_riset.waktu import dasarian

PROTOKOL = ROOT / 'PROTOKOL_LONGSOR_PROSPEKTIF.md'
FOLDER = DATA / 'prospektif'
# Jendela kejadian: tanggal terbit berita pertama dan sehari sebelumnya.
LEBAR = 2
SEED_AUDIT = 20261207
SEED_ACAK = 20261207
N_ACAK = 200
KOLOM_INVENTARIS = ['id', 'satuan', 'nama', 'awal', 'akhir', 'n_hari', 'n_penerbit', 'n_berita', 'rujukan', 'judul']
KOLOM_AUDIT = ['longsor_baru', 'tanggal_longsor', 'kab_kota_benar', 'catatan']
KASUS, RUJUKAN = 'kasus', 'rujukan'
SKOR_UTAMA = 'skor_pemicu'
# Skor pembanding yang tidak berasal dari arsip indikasi: peringatan hujan BMKG per
# dasarian, dan ringkasan ensemble per kab/kota (hanya dipakai kajian banjir).
SKOR_LUAR = ('cews', 'ens_p90')
CARA_KLASTER = ('klaster_tanggal', 'klaster_prov')
# Akhiran nama berkas di results/ (didahului nama bagian, mis. rq_l4_kejadian.csv).
BERKAS_KEJADIAN, BERKAS_INVENTARIS, BERKAS_AUDIT = 'kejadian.csv', 'inventaris.json', 'audit.csv'
NAMA_SKOR = {
    'skor_pemicu': 'Pemicu SIGAP-L (skor)',
    'hujan_1hari': 'Hujan 1 hari (prakiraan)',
    'level_v1': 'Level aturan v1.0',
    'level_v02': 'Level aturan v0.2',
    'cews': 'Peringatan hujan BMKG (CEWS)',
}
NAMA_PULAU = {
    'sumatra': 'Sumatra', 'jawa': 'Jawa', 'bali_nusa_tenggara': 'Bali dan Nusa Tenggara', 'kalimantan': 'Kalimantan',
    'sulawesi': 'Sulawesi', 'maluku': 'Maluku', 'papua': 'Papua',
}

# ---------- pembanding tambahan (protokol versi 1.1, bagian 4.4 dan 6.1) ----------
# Skor pembanding sendiri ada di indikasi.KOLOM_PEMBANDING. Semua tetapan di bawah ini
# ditulis di protokol sebelum data bagian B disusun.
NAMA_PEMBANDING = {
    'hujan_3hari': 'Hujan 3 hari (jumlah, prakiraan)',
    'ar3_bilews': 'Hujan efektif 3 hari cara BILEWS',
    'bilews_op': 'Ambang operasional BILEWS, direkonstruksi (0/1/2)',
}
# Selisih AUC yang dilaporkan, per kajian: (skor, pembanding).
PASANGAN_PEMBANDING = {
    'longsor': ((SKOR_UTAMA, 'hujan_3hari'), (SKOR_UTAMA, 'ar3_bilews'), (SKOR_UTAMA, 'bilews_op'), ('level_v1', 'bilews_op'), ('hujan_3hari', 'hujan_1hari')),
    'banjir': ((SKOR_UTAMA, 'hujan_3hari'), ('hujan_3hari', 'hujan_1hari')),
}
# Pasangan yang dibaca dengan batas kesetaraan: setara bila selang 90% selisih AUC-nya
# seluruhnya di dalam (-BATAS_SETARA, +BATAS_SETARA) pada kedua cara klaster.
PASANGAN_SETARA = {
    'longsor': ((SKOR_UTAMA, 'hujan_3hari'), (SKOR_UTAMA, 'ar3_bilews')),
    'banjir': ((SKOR_UTAMA, 'hujan_3hari'),),
}
BATAS_SETARA = 0.05
TARAF_SETARA = 0.90
# Aturan acuan untuk perbandingan pada frekuensi menyala yang sama: (nama, skor, batas).
ACUAN = {
    'longsor': (('waspada', 'level_v1', 1), ('bilews', 'bilews_op', 1)),
    'banjir': (('waspada', 'level_v1', 1),),
}
NAMA_ACUAN = {'waspada': 'level Waspada ke atas', 'bilews': 'sekurangnya satu ambang operasional BILEWS terlampaui'}
# Skor kontinu yang diberi ambang setara dengan tiap aturan acuan.
SKOR_SETARA = {
    'longsor': (SKOR_UTAMA, 'hujan_3hari', 'ar3_bilews', 'hujan_1hari'),
    'banjir': (SKOR_UTAMA, 'hujan_3hari', 'hujan_1hari'),
}
# Ketelitian ambang setara: skor pemicu 6 desimal (seperti ambang di aplikasi), lainnya mm.
DESIMAL_AMBANG = {SKOR_UTAMA: 6}
AMBANG_BEKU_NAMA, AMBANG_PERIODE_NAMA = 'ambang beku', 'ambang periode ini'
# Ambang setara yang dibekukan dari semua jendela bagian A (3 Okt-30 Nov 2026, terbitan
# utama; tanpa data kejadian), dan berapa jendela yang menyalakan aturan acuannya di sana.
# Nilainya tertulis di protokol versi 1.1 (longsor bagian 8, banjir bagian 9); langkah
# `pembanding` menghitungnya ulang dari arsip bagian A dan berhenti bila hasilnya lain.
AMBANG_BEKU = {
    'longsor': {
        'waspada': {'menyala': 6026, 'jendela': 28851, 'ambang': {SKOR_UTAMA: 2.737238, 'hujan_3hari': 56.1, 'ar3_bilews': 50.77, 'hujan_1hari': 22.7}},
        'bilews': {'menyala': 2951, 'jendela': 28851, 'ambang': {SKOR_UTAMA: 2.952391, 'hujan_3hari': 73.3, 'ar3_bilews': 66.198, 'hujan_1hari': 29.9}},
    },
    'banjir': {
        'waspada': {'menyala': 4856, 'jendela': 28851, 'ambang': {SKOR_UTAMA: 2.692068, 'hujan_3hari': 53.517, 'hujan_1hari': 21.3}},
    },
}
# Commit yang mengunci versi 1.0 protokol tiap kajian (waktu commit), dan kapan hasil
# bagian A pertama kali dihitung di bawah versi itu.
KUNCI_AWAL = {
    'longsor': ('03f8b25b7', '2026-12-07T03:03:54+07:00', '2026-12-06 20:07 UTC'),
    'banjir': ('516562b00', '2026-12-07T21:30:15+07:00', '2026-12-07 14:34 UTC'),
}


@dataclass(frozen=True)
class Kajian:
    """Satu kajian verifikasi: jenis bahayanya, protokolnya, sumber beritanya, dan nama-nama
    yang dipakai di keluaran. Skrip berjalan untuk satu kajian (pilihan --bahaya); kajian
    yang sedang berjalan ada di KAJIAN."""

    nama: str            # 'longsor' atau 'banjir'
    rq: str
    protokol: object     # berkas protokol yang harus terkunci sebelum uji
    stem: str            # awalan berkas hasil di results/
    bahaya: str          # titik pantau dan level terarsip yang dipakai (indikasi.LONGSOR / BANJIR)
    saringan: object     # saringan judul berita (berita.Saringan)
    folder_berita: str   # folder berita di arsip perekam
    beku: bool           # berita bagian A berasal dari berkas isi-mundur yang dibekukan di results/
    hipotesis: tuple     # label kedua hipotesis
    nama_skor: dict
    kolom_audit: tuple
    teks: dict           # potongan kalimat untuk laporan


KAJIAN_LONGSOR = Kajian(
    nama='longsor', rq='RQ-L4', protokol=PROTOKOL, stem='rq_l4', bahaya=indikasi.LONGSOR, saringan=berita.SARINGAN_LONGSOR,
    folder_berita='berita-longsor', beku=False, hipotesis=('H4a', 'H4b'), nama_skor=NAMA_SKOR, kolom_audit=tuple(KOLOM_AUDIT),
    teks={
        'berita': 'terarsip',
        'kecuali': 'longsoran galian',
        'level_baru': 'level v1.0',
        'level_lama': 'level v0.2',
        'prakiraan': 'skor pemicu dan level v1.0 dihitung ulang dari hujan yang sama.',
        'batasan': '- Aturan v1.0 baru berjalan di aplikasi sejak 7 Des 2026; untuk bagian A levelnya dihitung ulang dari prakiraan hujan yang terekam saat itu.',
        'pembanding_a': '**Eksploratif.** Pembanding ini ditambahkan protokol versi 1.1 pada 13 Des 2026, sesudah hasil bagian A terlihat, dan angka hujan 3 hari serta '
                        'BILEWS pada data ini sudah dihitung sebelum versi itu dikunci (protokol bagian 10.1). Hipotesis H4a dan H4b serta angkanya di '
                        '`results/rq_l4_ringkasan.md` tidak berubah. Uji yang ditetapkan sebelumnya untuk pembanding ini adalah bagian B.',
    },
)
NAMA_SKOR_BANJIR = {
    'skor_pemicu': 'Pemicu SIGAP-L di titik banjir (skor)',
    'hujan_1hari': 'Hujan 1 hari (prakiraan)',
    'level_v1': 'Level calon aturan banjir',
    'level_v02': 'Level aturan banjir yang berjalan',
    'cews': 'Peringatan hujan BMKG (CEWS)',
    'ens_p90': 'Ensemble ECMWF: persentil ke-90 hujan 1 hari',
}
KAJIAN_BANJIR = Kajian(
    nama='banjir', rq='RQ-F', protokol=ROOT / 'PROTOKOL_BANJIR.md', stem='rq_f', bahaya=indikasi.BANJIR, saringan=berita.SARINGAN_BANJIR,
    folder_berita='berita-banjir', beku=True, hipotesis=('HFa', 'HFb'), nama_skor=NAMA_SKOR_BANJIR,
    kolom_audit=('banjir_baru', 'tanggal_banjir', 'kab_kota_benar', 'catatan'),
    teks={
        'berita': 'diambil mundur dari Google News dan dibekukan di `results/rq_f_berita.jsonl.gz`',
        'kecuali': 'banjir rob, banjir lahar, tambang yang terendam, dan kata banjir sebagai kiasan',
        'skor_utama': 'pemicu SIGAP-L di titik banjir',
        'level_baru': 'level calon aturan',
        'level_lama': 'level aturan yang berjalan',
        'prakiraan': 'aturan banjir sama di kedua versi, jadi level yang berjalan adalah yang waktu itu ditampilkan; skor pemicu dan level calon aturan dihitung dari hujan yang sama.',
        'catatan_skor': ' Ensemble = persentil ke-90 hujan harian dari 51 anggota ECMWF IFS 0,25° di satu titik per kab/kota, direkam sekitar pukul 15.00 WIB '
                        'sehari sebelum jendela mulai (waktu yang sama dengan terbitan utama).',
        'batasan': '- Berita bagian A diambil mundur (paling banyak 100 judul per kueri per hari, kebanyakan hanya bertanggal), jadi daftar kejadiannya lebih jarang '
                   'daripada rekaman langsung. Calon aturan banjir belum pernah berjalan di aplikasi.\n'
                   '- Hujan dinilai di titik pantau banjir kab/kota itu sendiri. Banjir kiriman dari hujan di hulu, di kab/kota lain, tidak terwakili.',
        'pembanding_a': '**Retrospektif.** Pembanding ini dan cara bacanya ditetapkan protokol versi 1.1 pada 13 Des 2026, sebelum angka di bawah ini dihitung, '
                        'tetapi pada data yang hasil utamanya (HFa, HFb) sudah diketahui dan sesudah pembanding yang sama dihitung untuk longsor pada periode '
                        'yang sama (protokol bagian 11.1). Hipotesis HFa dan HFb serta angkanya di `results/rq_f_ringkasan.md` tidak berubah. Uji yang '
                        'ditetapkan sebelumnya untuk pembanding ini adalah bagian B.',
    },
)
PEMBANDING_B = ('Pembanding ini, ambang bekunya, dan cara bacanya ditetapkan di protokol versi 1.1 sebelum daftar kejadian bagian B disusun. '
                'Bukan hipotesis utama: putusan di atas tidak bergantung padanya.')
# Kajian yang sedang berjalan; main() menggantinya menurut --bahaya.
KAJIAN = KAJIAN_LONGSOR
# Berita isi-mundur dengan hari kueri sampai tanggal ini masuk berkas beku bagian A;
# yang sesudahnya (pengisian celah sebelum perekam langsung berjalan) masuk berkas bagian B.
BEKU_A_SAMPAI = date(2026, 12, 2)


def pilih_kajian(nama: str) -> Kajian:
    """Tetapkan kajian yang berjalan ('longsor' atau 'banjir')."""
    global KAJIAN
    KAJIAN = KAJIAN_BANJIR if nama == 'banjir' else KAJIAN_LONGSOR
    return KAJIAN


def kolom_skor() -> tuple[str, ...]:
    """Kolom skor per satuan wilayah untuk kajian yang berjalan: kolom baku, lalu skor
    pembanding protokol versi 1.1."""
    return indikasi.KOLOM_SKOR + indikasi.KOLOM_PEMBANDING[KAJIAN.bahaya]


def nama_skor(skor: str) -> str:
    """Nama skor untuk tulisan hasil: skor kajian yang berjalan atau skor pembanding."""
    return KAJIAN.nama_skor.get(skor) or NAMA_PEMBANDING[skor]


def berkas_berita_beku(bagian_b: bool = False):
    """Berkas berita beku kajian yang berjalan (hanya untuk kajian dengan berita isi-mundur):
    milik bagian A, atau tambahan isi-mundur untuk bagian B."""
    return RESULTS / f"{KAJIAN.stem}{'_b' if bagian_b else ''}_berita.jsonl.gz"


def isi_mundur(bagian_b: bool, folder=None) -> list[dict]:
    """Berita isi-mundur di data/arsip-mundur/ yang menjadi isi berkas beku: hari kueri
    sampai BEKU_A_SAMPAI untuk bagian A, sesudahnya untuk bagian B."""
    items = berita.muat_berita(folder or DATA / 'arsip-mundur' / KAJIAN.folder_berita)
    return [item for item in items if (date.fromisoformat(item['hari_kueri']) > BEKU_A_SAMPAI) == bagian_b]


def gabung_berita(langsung: list[dict], beku: list[dict]) -> list[dict]:
    """Berita rekaman langsung, ditambah berita beku yang belum ada di dalamnya. Berita yang
    ada di keduanya dipakai dari rekaman langsung, karena jam terbitnya tercatat."""
    known = {item['guid'] for item in langsung}
    return langsung + [item for item in beku if item['guid'] not in known]


def muat_berita_kajian(bagian: 'Bagian', commit: str | None, bekukan: bool = False) -> tuple[list[dict], arsip.Arsip]:
    """Berita untuk kajian yang berjalan, dan arsip perekam yang dipakai bersamanya.

    Longsor: folder berita di arsip perekam pada commit itu. Banjir: berkas berita beku
    di results/ (hasil isi mundur). Dengan `bekukan` (langkah inventaris), berkas beku
    bagian itu ditulis dulu dari data/arsip-mundur/ bila berita isi-mundurnya ada di
    komputer ini; berkas beku yang sudah ada tidak pernah diganti dengan berkas kosong.
    Untuk bagian B, isinya berita rekaman langsung dari arsip perekam, ditambah kedua
    berkas beku (bagian A, dan pengisian celah sebelum perekam langsung berjalan)."""
    if not KAJIAN.beku:
        info = salin_arsip(KAJIAN.folder_berita, commit)
        return berita.muat_berita(arsip.ARCHIVE_DIR / KAJIAN.folder_berita), info
    bagian_b = bagian.nama == 'B'
    if bekukan:
        backfill = isi_mundur(bagian_b)
        if backfill:
            berita.simpan_berita_beku(backfill, berkas_berita_beku(bagian_b))
    if not berkas_berita_beku().exists():
        raise SystemExit(f'{berkas_berita_beku().name} belum ada dan berita isi-mundur tidak ditemukan di data/arsip-mundur/. '
                         'Jalankan recorder/scripts/berita-mundur.js dulu (lihat research/README.md).')
    items = berita.muat_berita_beku(berkas_berita_beku())
    info = salin_arsip('sigap-indikasi', commit)
    if bagian_b:
        salin_arsip(KAJIAN.folder_berita, info.commit)
        if berkas_berita_beku(True).exists():
            items += berita.muat_berita_beku(berkas_berita_beku(True))
        items = gabung_berita(berita.muat_berita(arsip.ARCHIVE_DIR / KAJIAN.folder_berita), items)
    return items, info


def cap_tanggal(items: list[dict], langsung: list[dict]) -> dict:
    """Seberapa sering cap tanggal berita isi-mundur sama dengan tanggal terbit WIB yang
    sebenarnya. Berita isi-mundur kebanyakan hanya bertanggal; berita yang sama (guid
    sama) di rekaman langsung punya jam terbitnya. Hasil: jumlah yang bisa dibandingkan,
    jumlah yang tanggalnya sama, dan sebaran selisih harinya (cap dikurangi tanggal WIB)."""
    exact = {item['guid']: item for item in langsung if item.get('guid') and item.get('published_at')}
    selisih: dict[int, int] = {}
    for item in items:
        other = exact.get(item.get('guid'))
        if other is None or item.get('jam_terbit_persis') or not item.get('published_at'):
            continue
        delta = (berita.tanggal_terbit(item) - berita.tanggal_terbit(other)).days
        selisih[delta] = selisih.get(delta, 0) + 1
    return {'dibandingkan': sum(selisih.values()), 'sama': selisih.get(0, 0), 'selisih_hari': {str(k): selisih[k] for k in sorted(selisih)}}


@dataclass(frozen=True)
class Terbitan:
    """Siklus model yang dipakai untuk satu jendela: jam inisialisasi (UTC) dan urutan
    hari pertama jendela di antara tanggal prakiraan siklus itu. Tanggal prakiraan
    pertama (k = 0) adalah hari ketika siklus itu tersedia di Open-Meteo: siklus 00Z
    sekitar 13.40 WIB hari itu, siklus 12Z sekitar 01.40 WIB (median arsip Okt-Des 2026)."""

    jam: int
    k0: int

    @property
    def nama(self) -> str:
        return f'{self.jam:02d}Z+{self.k0}'

    @property
    def jam_sebelum_jendela(self) -> float:
        """Jarak dari saat siklus tersedia sampai jendela mulai (jam; negatif = jendela
        sudah berjalan ketika siklus tersedia)."""
        return 24 * self.k0 - (13 + 40 / 60 if self.jam == 0 else 1 + 40 / 60)


UTAMA = Terbitan(0, 1)
TERBITAN = (Terbitan(12, 0), Terbitan(0, 1), Terbitan(12, 1), Terbitan(0, 2), Terbitan(12, 2))


@dataclass(frozen=True)
class Bagian:
    nama: str
    awal: date
    akhir: date
    arsip: str | None   # commit arsip-data yang dipakai; None = yang terbaru saat inventaris disusun
    stem: str

    def berkas(self, akhiran: str):
        return RESULTS / f'{self.stem}_{akhiran}'


# Bagian A: Oktober–November 2026. Arsip indikasi mulai 1 Okt 2026, jadi jendela 2 hari
# pertama yang punya prakiraan dari sehari sebelumnya berakhir pada 3 Okt.
BAGIAN_A = Bagian('A', date(2026, 10, 3), date(2026, 11, 30), '5b0aef1066327b3b3f10d2aa533683b75d41df9d', 'rq_l4')
AWAL_B = date(2026, 12, 1)
# Tanggal prakiraan pertama dari siklus paling awal di arsip indikasi, per jam inisialisasi.
ARSIP_MULAI = {0: date(2026, 10, 1), 12: date(2026, 10, 2)}


def bagian_dari(nama: str, akhir: str | None) -> Bagian:
    if nama == 'a':
        return BAGIAN_A if KAJIAN is KAJIAN_LONGSOR else Bagian('A', BAGIAN_A.awal, BAGIAN_A.akhir, BAGIAN_A.arsip, KAJIAN.stem)
    if not akhir:
        raise SystemExit('Bagian B butuh --akhir YYYY-MM-DD (tanggal terakhir bulan yang sudah lengkap).')
    end = date.fromisoformat(akhir)
    if (end + timedelta(days=1)).day != 1 or end < date(2026, 12, 31):
        raise SystemExit('--akhir harus tanggal terakhir sebuah bulan, paling awal 2026-12-31.')
    return Bagian('B', AWAL_B, end, None, f'{KAJIAN.stem}_b')


def sekarang() -> datetime:
    return datetime.now(timezone.utc)


def salin_arsip(folder: str, commit: str | None) -> arsip.Arsip:
    """Salin satu folder arsip pada commit tertentu ke research/data/arsip/. Commit yang
    sudah ada di repo lokal tidak diambil lagi dari GitHub."""
    if commit:
        try:
            return arsip.extract(folder, fetch=False, commit=commit)
        except subprocess.CalledProcessError:
            pass
    return arsip.extract(folder, fetch=True, commit=commit)


# ---------- inventaris kejadian ----------

def jendela(akhir: date, lebar: int) -> list[date]:
    return [akhir - timedelta(days=lebar - 1 - j) for j in range(lebar)]


def bersih(satuan: str, akhir: date, hari: dict, lebar: int) -> bool:
    """True bila tidak ada berita kejadian untuk satuan itu yang terbit pada hari-hari
    jendela atau sehari sesudahnya (berita bisa terbit sehari setelah longsornya)."""
    ada = hari.get(satuan, ())
    return not any(akhir + timedelta(days=j) in ada for j in range(1 - lebar, 2))


def rujukan_bersih(satuan: str, akhir: date, hari: dict, lebar: int) -> list[date]:
    """Akhir jendela rujukan: hari yang sama dalam pekan, di bulan kalender yang sama,
    yang jendelanya bersih dari berita kejadian di satuan itu."""
    return [r for r in rancangan.rujukan_sebulan(akhir) if bersih(satuan, r, hari, lebar)]


def tabel_inventaris(items: list[dict], wilayah: list[dict], bagian: Bagian, min_penerbit: int = berita.MIN_PENERBIT,
                     jeda: int = berita.JEDA_EPISODE, lebar: int = LEBAR) -> pd.DataFrame:
    """Satu baris per episode kejadian yang berawal di dalam periode bagian itu, beserta
    akhir jendela rujukannya. Hanya berita yang dibaca."""
    peta, nama = berita.peta_satuan(wilayah), berita.nama_satuan(wilayah)
    cells = berita.susun_sel(items, peta, KAJIAN.saringan)
    hari = berita.hari_berita(items, peta)
    rows = []
    for episode in berita.susun_episode(cells, min_penerbit, jeda):
        if not bagian.awal <= episode.awal <= bagian.akhir:
            continue
        rows.append({
            'id': episode.id,
            'satuan': episode.satuan,
            'nama': nama[episode.satuan],
            'awal': episode.awal.isoformat(),
            'akhir': episode.akhir.isoformat(),
            'n_hari': episode.n_hari,
            'n_penerbit': episode.n_penerbit,
            'n_berita': episode.n_berita,
            'rujukan': ';'.join(r.isoformat() for r in rujukan_bersih(episode.satuan, episode.awal, hari, lebar)),
            'judul': cells[(episode.satuan, episode.awal)].berita[0][0],
        })
    return pd.DataFrame(rows, columns=KOLOM_INVENTARIS)


def lembar_audit(items: list[dict], wilayah: list[dict], table: pd.DataFrame, seed: int = SEED_AUDIT) -> pd.DataFrame:
    """Lembar audit manual: semua episode dalam urutan acak, dengan judul dan tautan berita
    hari pertamanya dan kolom kosong untuk penilai. Tidak memuat skor atau level apa pun."""
    cells = berita.susun_sel(items, berita.peta_satuan(wilayah), KAJIAN.saringan)
    order = np.random.default_rng(seed).permutation(len(table))
    rows = []
    for no, index in enumerate(order, start=1):
        row = table.iloc[int(index)]
        news = cells[(row['satuan'], date.fromisoformat(row['awal']))].berita
        titles = list(dict.fromkeys(f'{title} ({source})' for title, source, _ in news))
        links = list(dict.fromkeys(link for _, _, link in news if link))
        rows.append({
            'no': no, 'id': row['id'], 'nama': row['nama'], 'awal': row['awal'],
            'judul': ' || '.join(titles[:6]), 'tautan': ' '.join(links[:3]),
            **dict.fromkeys(KAJIAN.kolom_audit, ''),
        })
    return pd.DataFrame(rows, columns=['no', 'id', 'nama', 'awal', 'judul', 'tautan', *KAJIAN.kolom_audit])


def halaman_audit(items: list[dict], wilayah: list[dict], sheet: pd.DataFrame, bagian: Bagian) -> str:
    """Halaman HTML untuk mengisi lembar audit (sigap_riset/formulir_audit.py): urutan dan
    nomor yang sama dengan lembarnya, tiap judul berita hari pertama sebagai tautan, dan
    isian yang bisa diunduh sebagai CSV berbentuk sama dengan lembar itu. Seperti
    lembarnya, halaman ini tidak memuat skor atau level."""
    cells = berita.susun_sel(items, berita.peta_satuan(wilayah), KAJIAN.saringan)
    rows = []
    for row in sheet.itertuples():
        satuan, awal = row.id.rsplit('_', 1)
        day = date.fromisoformat(awal)
        rows.append({
            'no': int(row.no), 'id': row.id, 'nama': row.nama, 'awal': row.awal, 'judul': row.judul, 'tautan': row.tautan,
            'berita': list(dict.fromkeys(cells[(satuan, day)].berita)),
            'sebelumnya': (day - timedelta(days=1)).isoformat(),
        })
    return formulir_audit.halaman(f'Audit daftar kejadian {KAJIAN.nama}, bagian {bagian.nama}', bagian.berkas(BERKAS_AUDIT).name, rows, KAJIAN.nama)


def info_berita_beku(bagian: Bagian, commit: str) -> dict:
    """Catatan berkas berita beku untuk berkas inventaris: nama dan sidik tiap berkas,
    jumlah beritanya, berapa yang jam terbitnya tercatat, dan hasil pemeriksaan cap
    tanggal (cap_tanggal) terhadap rekaman langsung pada commit arsip itu: berita longsor,
    dan untuk bagian B juga berita kajian ini."""
    files = [berkas_berita_beku()] + ([berkas_berita_beku(True)] if bagian.nama == 'B' and berkas_berita_beku(True).exists() else [])
    beku = [item for file in files for item in berita.muat_berita_beku(file)]
    salin_arsip(KAJIAN_LONGSOR.folder_berita, commit)
    langsung = berita.muat_berita(arsip.ARCHIVE_DIR / KAJIAN_LONGSOR.folder_berita)
    if bagian.nama == 'B':
        langsung += berita.muat_berita(arsip.ARCHIVE_DIR / KAJIAN.folder_berita)
    return {
        'berkas': [{'nama': file.name, 'sha256': hashlib.sha256(file.read_bytes()).hexdigest()} for file in files],
        'berita': len(beku),
        'jam_terbit_persis': sum(bool(item.get('jam_terbit_persis')) for item in beku),
        'cap_tanggal': cap_tanggal(beku, langsung),
    }


def langkah_inventaris(bagian: Bagian) -> None:
    if bagian.nama == 'B' and (sekarang() + timedelta(hours=7)).date() < bagian.akhir + timedelta(days=3):
        raise SystemExit(f'Berita sampai {bagian.akhir + timedelta(days=1)} belum tentu lengkap. Jalankan pada atau setelah {bagian.akhir + timedelta(days=3)} (WIB).')
    items, info = muat_berita_kajian(bagian, bagian.arsip, bekukan=True)
    wilayah = berita.muat_wilayah()
    table = tabel_inventaris(items, wilayah, bagian)
    peta = berita.peta_satuan(wilayah)
    cells = berita.susun_sel(items, peta, KAJIAN.saringan)
    harian = berita.jumlah_harian(items)
    days = [bagian.awal + timedelta(days=j) for j in range(-6, (bagian.akhir - bagian.awal).days + 2)]
    meta = {
        'bagian': bagian.nama,
        'awal': bagian.awal.isoformat(),
        'akhir': bagian.akhir.isoformat(),
        'arsip': {'commit': info.commit, 'waktu': info.waktu},
        'definisi': {'min_penerbit': berita.MIN_PENERBIT, 'jeda_episode': berita.JEDA_EPISODE, 'lebar_jendela': LEBAR},
        'berita': len(items),
        'kejadian_luas': sum(berita.kejadian_luas(i) for i in items),
        'kejadian_ketat': sum(berita.kejadian_ketat(i, KAJIAN.saringan) for i in items),
        'sel': len(cells),
        'sel_cukup_penerbit': sum(len(c.penerbit) >= berita.MIN_PENERBIT for c in cells.values()),
        'episode': len(table),
        'episode_berujukan': int((table['rujukan'] != '').sum()),
        'satuan': int(table['satuan'].nunique()),
        'tanggal_awal_berbeda': int(table['awal'].nunique()),
        'berita_per_hari_terkecil': min(harian.get(d, 0) for d in days),
    }
    if KAJIAN.beku:
        meta['berita_beku'] = info_berita_beku(bagian, info.commit)
    RESULTS.mkdir(parents=True, exist_ok=True)
    table.to_csv(bagian.berkas(BERKAS_KEJADIAN), index=False, lineterminator='\n')
    bagian.berkas(BERKAS_INVENTARIS).write_text(json.dumps(meta, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
    audit_file = bagian.berkas(BERKAS_AUDIT)
    if audit_file.exists() and pd.read_csv(audit_file, dtype=str, keep_default_na=False, encoding='utf-8-sig')[KAJIAN.kolom_audit[0]].ne('').any():
        print(f'{audit_file.name} sudah berisi penilaian; tidak ditimpa.')
    else:
        lembar_audit(items, wilayah, table).to_csv(audit_file, index=False, lineterminator='\n', encoding='utf-8-sig')
    FOLDER.mkdir(parents=True, exist_ok=True)
    page = FOLDER / f'{bagian.stem}_audit.html'
    page.write_text(halaman_audit(items, wilayah, lembar_audit(items, wilayah, table), bagian), encoding='utf-8')
    print(f"Arsip {info.commit[:9]} ({info.waktu}). Berita {meta['berita']}, berlabel kejadian {meta['kejadian_luas']}, lolos saringan {meta['kejadian_ketat']}.")
    print(f"Episode bagian {bagian.nama} ({bagian.awal} s.d. {bagian.akhir}): {meta['episode']} di {meta['satuan']} satuan wilayah, "
          f"{meta['tanggal_awal_berbeda']} tanggal awal berbeda; {meta['episode_berujukan']} punya jendela rujukan.")
    print(f"Berita per hari paling sedikit di periode itu: {meta['berita_per_hari_terkecil']}.")
    print(f"Tersimpan: {bagian.berkas(BERKAS_KEJADIAN).name}, {bagian.berkas(BERKAS_INVENTARIS).name}, {audit_file.name}")
    print(f'Formulir audit (buka di peramban, isi, lalu unduh CSV-nya): {page}')


# ---------- skor per siklus ----------

def skor_semua_siklus(folder, peta: dict[str, str]) -> tuple[dict, pd.DataFrame]:
    """Skor per satuan wilayah untuk tiap siklus 00Z dan 12Z di folder arsip.

    Hasil pertama: {(jam, tanggal prakiraan pertama): {(satuan, tanggal): nilai kolom_skor()}}.
    Hasil kedua: satu baris per siklus dengan hasil pencocokan terhadap level terarsip.
    Siklus dikenali dari jam inisialisasi dan tanggal prakiraan pertamanya, yaitu hari
    ketika siklus itu tersedia (siklus 12Z baru tersedia lewat tengah malam WIB)."""
    points = indikasi.muat_titik()
    sidik = indikasi.sidik_titik(points)
    by_code = indikasi.titik_per_kode(points)
    kolom = kolom_skor()
    scores, rows = {}, []
    for file in indikasi.daftar_siklus(folder):
        cycle = indikasi.baca_siklus(file)
        if cycle.jam not in (0, 12):
            continue
        table = indikasi.hitung_siklus(cycle, by_code, bahaya=KAJIAN.bahaya)
        units = indikasi.skor_satuan(table, peta, kolom)
        scores[(cycle.jam, cycle.tanggal[0])] = {
            (row.satuan, row.tanggal): tuple(getattr(row, name) for name in kolom) for row in units.itertuples()
        }
        first = table[table['k'] == 0]
        rows.append({
            'init': cycle.init.strftime('%Y-%m-%d %HZ'),
            'jam': cycle.jam,
            'tanggal_pertama': cycle.tanggal[0],
            'aturan': cycle.aturan,
            'titik_hilang': cycle.hilang,
            'sel': len(table),
            'beda': len(indikasi.beda_dari_arsip(cycle, table, KAJIAN.bahaya)),
            'sidik_titik_sama': cycle.sidik_titik in (None, sidik),
            'v1_waspada': float((first['level_v1'] >= 1).mean()),
            'v02_waspada': float((first['level_v02'] >= 1).mean()),
        })
    return scores, pd.DataFrame(rows)


def siklus_hilang(table: pd.DataFrame, bagian: Bagian) -> list[str]:
    """Siklus 00Z/12Z yang seharusnya ada untuk periode itu tetapi tidak ada di arsip."""
    have = set(zip(table['jam'], table['tanggal_pertama']))
    first = bagian.awal - timedelta(days=LEBAR + 2)
    out = []
    for j in range((bagian.akhir - first).days + 1):
        day = first + timedelta(days=j)
        # Siklus pertama di arsip: 00Z 1 Okt 2026 (tanggal pertama 1 Okt) dan 12Z 1 Okt (2 Okt).
        out += [f'{jam:02d}Z {day}' for jam in (0, 12) if (jam, day) not in have and day >= ARSIP_MULAI[jam]]
    return out


def pastikan_cocok(table: pd.DataFrame) -> None:
    if int(table['beda'].sum()) or not bool(table['sidik_titik_sama'].all()):
        bad = table[(table['beda'] > 0) | ~table['sidik_titik_sama']]
        raise SystemExit('Hitung ulang tidak sama dengan arsip, atau daftar titik pantau berbeda:\n' + bad.to_string(index=False))


def langkah_siklus(bagian: Bagian) -> None:
    commit = commit_inventaris(bagian)
    info = salin_arsip('sigap-indikasi', commit)
    _, table = skor_semua_siklus(arsip.ARCHIVE_DIR / 'sigap-indikasi', berita.peta_satuan(berita.muat_wilayah()))
    FOLDER.mkdir(parents=True, exist_ok=True)
    table.to_csv(FOLDER / f'{bagian.stem}_siklus.csv', index=False, lineterminator='\n')
    print(f'Arsip {info.commit[:9]} ({info.waktu}). Siklus 00Z/12Z: {len(table)} ({table["aturan"].value_counts().to_dict()}).')
    print(f'Sel kab/kota x hari: {int(table["sel"].sum())}; berbeda dari level terarsip: {int(table["beda"].sum())}; '
          f'siklus dengan titik hilang: {int((table["titik_hilang"] > 0).sum())}.')
    print(f'Siklus yang tidak ada: {", ".join(siklus_hilang(table, bagian)) or "tidak ada"}.')
    print(f'Rata-rata kab/kota berlevel >= Waspada pada hari pertama: {KAJIAN.teks["level_baru"]} {table["v1_waspada"].mean():.3f}, '
          f'{KAJIAN.teks["level_lama"]} {table["v02_waspada"].mean():.3f}.')
    pastikan_cocok(table)


def commit_inventaris(bagian: Bagian) -> str | None:
    file = bagian.berkas(BERKAS_INVENTARIS)
    if not file.exists():
        if bagian.arsip:
            return bagian.arsip
        raise SystemExit(f'{file.name} belum ada. Jalankan langkah inventaris dulu.')
    commit = json.loads(file.read_text(encoding='utf-8'))['arsip']['commit']
    if bagian.arsip and commit != bagian.arsip:
        raise SystemExit(f'{file.name} disusun dari arsip {commit[:9]}, bukan {bagian.arsip[:9]} yang ditetapkan untuk bagian {bagian.nama}.')
    return commit


# ---------- sampel kasus dan rujukan ----------

def nilai_jendela(scores: dict, satuan: str, akhir: date, lebar: int, terbitan: Terbitan) -> dict:
    """Nilai tertinggi tiap skor dalam jendela `lebar` hari yang berakhir pada `akhir`,
    semuanya dari satu siklus. Kosong (nan) bila siklus itu tidak ada, tidak menjangkau
    seluruh jendela, atau ada hari yang nilainya kosong. Skor pembanding yang tidak
    dibawa siklus itu juga kosong."""
    days = jendela(akhir, lebar)
    kolom = kolom_skor()
    out = dict.fromkeys(kolom, np.nan)
    cycle = scores.get((terbitan.jam, days[0] - timedelta(days=terbitan.k0)))
    values = [cycle.get((satuan, day)) for day in days] if cycle else [None]
    if any(v is None for v in values):
        return out
    for j, name in enumerate(kolom):
        column = [v[j] if j < len(v) else np.nan for v in values]
        if all(math.isfinite(x) for x in column):
            out[name] = max(column)
    return out


def cews_jendela(cews_data: tuple[dict, set] | None, satuan: str, akhir: date, lebar: int) -> float:
    """Level CEWS tertinggi (0–3) di satuan itu pada dasarian yang memuat hari-hari
    jendela; nan bila ada dasarian yang produknya tidak terarsip."""
    if cews_data is None:
        return np.nan
    levels, available = cews_data
    best = 0
    for day in jendela(akhir, lebar):
        key = dasarian(day)
        if key not in available:
            return np.nan
        best = max([best, *(levels.get((kode, *key), 0) for kode in satuan.split('+'))])
    return float(best)


def ens_jendela(ens_data: dict | None, satuan: str, akhir: date, lebar: int) -> float:
    """Persentil ke-90 hujan harian ensemble yang tertinggi di hari-hari jendela, menurut
    rekaman sehari sebelum jendela mulai (waktu yang sama dengan terbitan utama); nan
    bila rekaman itu tidak ada atau tidak menjangkau seluruh jendela."""
    if ens_data is None:
        return np.nan
    days = jendela(akhir, lebar)
    return ensemble.nilai_jendela(ens_data, satuan, days, days[0] - timedelta(days=1))


def susun_sampel(table: pd.DataFrame, scores: dict, lebar: int, terbitan: Terbitan, cews_data=None, ens_data=None) -> pd.DataFrame:
    """Baris kasus dan rujukan dengan skor jendelanya. `table` berkolom seperti daftar
    kejadian (id, satuan, awal, rujukan)."""
    rows = []
    for episode in table.itertuples():
        ends = [(KASUS, date.fromisoformat(episode.awal))] + [(RUJUKAN, date.fromisoformat(r)) for r in episode.rujukan.split(';') if r]
        for jenis, akhir in ends:
            rows.append({
                'kasus_id': episode.id, 'jenis': jenis, 'satuan': episode.satuan, 'akhir': akhir,
                **nilai_jendela(scores, episode.satuan, akhir, lebar, terbitan),
                'cews': cews_jendela(cews_data, episode.satuan, akhir, lebar),
                'ens_p90': ens_jendela(ens_data, episode.satuan, akhir, lebar),
            })
    columns = ['kasus_id', 'jenis', 'satuan', 'akhir', *kolom_skor(), *SKOR_LUAR]
    return pd.DataFrame(rows, columns=columns)


def info_kasus(table: pd.DataFrame) -> pd.DataFrame:
    """Penanda klaster dan kelompok per kasus, berindeks id kasus."""
    info = table.set_index('id')[['satuan', 'awal']].copy()
    info['klaster_tanggal'] = info['awal']
    info['klaster_prov'] = info['satuan'].str[:2] + '|' + info['awal'].str[:7]
    info['bulan'] = info['awal'].str[:7]
    info['pulau'] = info['satuan'].str[:2].map(pulau)
    info['kembar'] = info['satuan'].str.contains('+', regex=False)
    return info


# ---------- ukuran ----------

def auc(sample: pd.DataFrame, skor: str, klaster: pd.Series) -> dict:
    """AUC berpasangan (rata-rata konkordansi kasus dengan jendela rujukannya sendiri)
    dengan selang 95% dari bootstrap klaster."""
    per = metrik.konkordansi_kasus(sample, skor, (RUJUKAN,))
    labels = klaster.reindex(per.index)
    nilai, bawah, atas = metrik.rata_ci(per['konkordansi'], klaster=labels)
    return {'nilai': nilai, 'bawah': bawah, 'atas': atas, 'n_kasus': len(per), 'n_klaster': int(labels.nunique())}


def selisih(sample: pd.DataFrame, a: str, b: str, klaster: pd.Series, level: float = 0.95) -> dict:
    """AUC skor a dikurangi AUC skor b pada baris yang punya kedua skor."""
    valid = sample.dropna(subset=[a, b])
    pa = metrik.konkordansi_kasus(valid, a, (RUJUKAN,))['konkordansi']
    pb = metrik.konkordansi_kasus(valid, b, (RUJUKAN,))['konkordansi']
    labels = klaster.reindex(pa.index)
    nilai, bawah, atas = metrik.rata_ci(pa - pb.reindex(pa.index), level=level, klaster=labels)
    return {'nilai': nilai, 'bawah': bawah, 'atas': atas, 'n_kasus': len(pa), 'n_klaster': int(labels.nunique()),
            'a': float(pa.mean()) if len(pa) else np.nan, 'b': float(pb.mean()) if len(pb) else np.nan}


def laju(sample: pd.DataFrame, skor: str, ambang: float, klaster: pd.Series) -> dict:
    """Bagian jendela kasus yang skornya mencapai ambang, bagian jendela rujukan yang
    mencapainya (dirata-rata per kasus), dan selisih keduanya dengan selang 95%."""
    valid = sample.dropna(subset=[skor])
    refs = valid[valid['jenis'] == RUJUKAN].assign(kena=lambda t: (t[skor] >= ambang).astype(float)).groupby('kasus_id')['kena'].mean()
    cases = valid[valid['jenis'] == KASUS].drop_duplicates('kasus_id').set_index('kasus_id')[skor]
    cases = (cases[cases.index.isin(refs.index)] >= ambang).astype(float)
    refs = refs.reindex(cases.index)
    labels = klaster.reindex(cases.index)
    nilai, bawah, atas = metrik.rata_ci(cases - refs, klaster=labels)
    return {'nilai': nilai, 'bawah': bawah, 'atas': atas, 'n_kasus': len(cases), 'n_klaster': int(labels.nunique()),
            'a': float(cases.mean()) if len(cases) else np.nan, 'b': float(refs.mean()) if len(refs) else np.nan}


def laju_semua(scores: dict, satuan: list[str], bagian: Bagian, lebar: int, terbitan: Terbitan, skor: str, ambang: float) -> dict:
    """Bagian dari semua jendela (semua satuan wilayah, semua hari di periode itu) yang
    skornya mencapai ambang: seberapa sering indikasi itu menyala, ada kejadian atau tidak."""
    hit = total = 0
    for j in range((bagian.akhir - bagian.awal).days + 1):
        akhir = bagian.awal + timedelta(days=j)
        for unit in satuan:
            value = nilai_jendela(scores, unit, akhir, lebar, terbitan)[skor]
            if math.isfinite(value):
                total += 1
                hit += value >= ambang
    return {'nilai': hit / total if total else np.nan, 'n_jendela': total}


# ---------- pembanding tambahan: frekuensi menyala yang sama ----------

def tabel_semua_jendela(scores: dict, satuan: list[str], bagian: Bagian, lebar: int, terbitan: Terbitan) -> pd.DataFrame:
    """Skor jendela di semua satuan wilayah pada semua hari periode itu, satu baris per
    jendela. Tidak membaca kejadian: dipakai untuk mengukur seberapa sering sebuah aturan
    menyala dan untuk menurunkan ambang setara."""
    rows = [
        nilai_jendela(scores, unit, bagian.awal + timedelta(days=j), lebar, terbitan)
        for j in range((bagian.akhir - bagian.awal).days + 1) for unit in satuan
    ]
    return pd.DataFrame(rows, columns=list(kolom_skor()))


def ambang_setara(values, laju: float, desimal: int) -> float:
    """Ambang yang membuat sebuah skor menyala kira-kira sesering `laju`: kuantil
    ke-(1 - laju) dari nilai yang ada (interpolasi linear), dibulatkan ke `desimal`.
    Tidak ada data kejadian yang ikut menentukannya."""
    values = np.asarray(values, float)
    values = values[np.isfinite(values)]
    if not len(values) or not math.isfinite(laju):
        return np.nan
    return round(float(np.quantile(values, min(1.0, max(0.0, 1.0 - laju)))), desimal)


def ambang_periode(semua: pd.DataFrame) -> dict:
    """Untuk tiap aturan acuan kajian yang berjalan: berapa jendela periode itu yang
    menyalakannya, dan ambang tiap skor kontinu yang membuat skor itu menyala sesering
    aturan acuan. Bentuknya sama dengan AMBANG_BEKU untuk satu kajian."""
    out = {}
    for nama, skor, batas in ACUAN[KAJIAN.nama]:
        valid = semua[skor].dropna()
        menyala, jendela_ = int((valid >= batas).sum()), int(len(valid))
        laju_acuan = menyala / jendela_ if jendela_ else np.nan
        out[nama] = {
            'menyala': menyala, 'jendela': jendela_,
            'ambang': {s: ambang_setara(semua[s], laju_acuan, DESIMAL_AMBANG.get(s, indikasi.DESIMAL_MM)) for s in SKOR_SETARA[KAJIAN.nama]},
        }
    return out


def beda_ambang(hitung: dict, beku: dict) -> list[str]:
    """Butir ambang hasil hitung ulang yang tidak sama dengan ambang beku (kosong = sama)."""
    out = []
    for nama, isi in beku.items():
        baru = hitung.get(nama) or {'ambang': {}}
        out += [f'{nama}: {key} {baru.get(key)} (beku {isi[key]})' for key in ('menyala', 'jendela') if baru.get(key) != isi[key]]
        out += [f'{nama}: ambang {skor} {baru["ambang"].get(skor)} (beku {nilai})' for skor, nilai in isi['ambang'].items()
                if not np.isclose(baru['ambang'].get(skor, np.nan), nilai, rtol=0, atol=1e-9)]
    return out


def laju_selisih(sample: pd.DataFrame, skor: str, ambang: float, acuan: str, batas: float, klaster: pd.Series) -> dict:
    """Bagian jendela kasus yang menyala menurut aturan `skor >= ambang` dikurangi bagian
    yang menyala menurut aturan acuan `acuan >= batas`, pada kasus yang sama (kasus yang
    punya kedua skor dan sekurangnya satu jendela rujukan berskor), dengan selang 95%."""
    valid = sample.dropna(subset=[skor, acuan])
    berujukan = valid.loc[valid['jenis'] == RUJUKAN, 'kasus_id']
    cases = valid[(valid['jenis'] == KASUS) & valid['kasus_id'].isin(berujukan)].drop_duplicates('kasus_id').set_index('kasus_id')
    a = (cases[skor] >= ambang).astype(float)
    b = (cases[acuan] >= batas).astype(float)
    labels = klaster.reindex(cases.index)
    nilai, bawah, atas = metrik.rata_ci(a - b, klaster=labels)
    return {'nilai': nilai, 'bawah': bawah, 'atas': atas, 'n_kasus': len(cases), 'n_klaster': int(labels.nunique()),
            'a': float(a.mean()) if len(a) else np.nan, 'b': float(b.mean()) if len(b) else np.nan}


def baris_setara(main: pd.DataFrame, semua: pd.DataFrame, tanggal: pd.Series, daftar: dict, jenis: str) -> list[dict]:
    """Baris hasil untuk satu himpunan ambang (`daftar` berbentuk seperti AMBANG_BEKU satu
    kajian; `jenis` = ambang beku atau ambang periode ini): untuk aturan acuan dan tiap
    skor kontinu pada ambangnya, seberapa sering ia menyala di jendela kasus, di jendela
    rujukan, dan di semua jendela periode itu; lalu selisih bagian jendela kasus yang
    menyala terhadap aturan acuan."""
    rows = []
    for nama, skor_acuan, batas in ACUAN[KAJIAN.nama]:
        if nama not in daftar:
            continue
        aturan = [(skor_acuan, float(batas))] + [(skor, float(daftar[nama]['ambang'][skor])) for skor in SKOR_SETARA[KAJIAN.nama]]
        for skor, ambang in aturan:
            valid = semua[skor].dropna()
            semua_menyala = float((valid >= ambang).mean()) if len(valid) else np.nan
            hasil = {**laju(main, skor, ambang, tanggal), 'ambang': ambang, 'laju_semua': semua_menyala, 'n_jendela': int(len(valid))}
            rows.append(baris('pembanding_laju', f'{nama} | {jenis}', UTAMA.nama, skor, hasil))
            if skor != skor_acuan:
                beda = {**laju_selisih(main, skor, ambang, skor_acuan, batas, tanggal), 'ambang': ambang}
                rows.append(baris('pembanding_laju_selisih', f'{nama} | {jenis}', UTAMA.nama, skor, beda, pembanding=skor_acuan))
    return rows


def baris(bagian: str, analisis: str, terbitan: str, skor: str, hasil: dict, pembanding: str = '') -> dict:
    return {'bagian': bagian, 'analisis': analisis, 'terbitan': terbitan, 'skor': skor, 'pembanding': pembanding, **hasil}


def hipotesis(sample: pd.DataFrame, info: pd.DataFrame) -> dict:
    """Kedua hipotesis kajian (H4a dan H4b untuk longsor, HFa dan HFb untuk banjir) dengan
    dua cara klaster; terdukung hanya bila syaratnya terpenuhi di keduanya. Yang pertama:
    AUC skor pemicu di atas 0,5. Yang kedua: AUC level baru di atas AUC level lama."""
    pertama, kedua = KAJIAN.hipotesis
    out = {}
    for cara in CARA_KLASTER:
        out[(pertama, cara)] = auc(sample, SKOR_UTAMA, info[cara])
        out[(kedua, cara)] = selisih(sample, 'level_v1', 'level_v02', info[cara])
    out[pertama] = all(out[(pertama, cara)]['bawah'] > 0.5 for cara in CARA_KLASTER)
    out[kedua] = all(out[(kedua, cara)]['bawah'] > 0 for cara in CARA_KLASTER)
    return out


def kendali_negatif(table: pd.DataFrame, hari: dict, scores: dict, bagian: Bagian, lebar: int = LEBAR, n: int | None = None, seed: int = SEED_ACAK) -> dict:
    """Kendali negatif: akhir jendela tiap kasus diganti hari acak di bulan dan satuan yang
    sama yang jendelanya bersih dari berita, lalu rujukannya disusun seperti biasa. Hari
    seperti itu dipilih dengan syarat yang sama dengan rujukan, jadi AUC-nya harus 0,5."""
    rng = np.random.default_rng(seed)
    values = []
    for _ in range(N_ACAK if n is None else n):
        rows = []
        for episode in table.itertuples():
            awal = date.fromisoformat(episode.awal)
            month = [date(awal.year, awal.month, d) for d in range(1, calendar.monthrange(awal.year, awal.month)[1] + 1)]
            pool = [d for d in month if bagian.awal <= d <= bagian.akhir and bersih(episode.satuan, d, hari, lebar)]
            if not pool:
                continue
            fake = pool[int(rng.integers(len(pool)))]
            refs = ';'.join(r.isoformat() for r in rujukan_bersih(episode.satuan, fake, hari, lebar))
            rows.append({'id': episode.id, 'satuan': episode.satuan, 'awal': fake.isoformat(), 'rujukan': refs})
        sample = susun_sampel(pd.DataFrame(rows), scores, lebar, UTAMA)
        per = metrik.konkordansi_kasus(sample, SKOR_UTAMA, (RUJUKAN,))
        if len(per):
            values.append(float(per['konkordansi'].mean()))
    values = np.array(values, float)
    if not len(values):
        return {'n': 0, 'rata': np.nan, 'sd': np.nan, 'min': np.nan, 'maks': np.nan, 'lulus': False}
    galat = float(values.std(ddof=1) / math.sqrt(len(values))) if len(values) > 1 else np.nan
    rata = float(values.mean())
    return {
        'n': int(len(values)), 'rata': rata, 'sd': float(values.std(ddof=1)) if len(values) > 1 else np.nan,
        'min': float(values.min()), 'maks': float(values.max()),
        'lulus': bool(abs(rata - 0.5) <= max(0.01, 3 * galat)) if math.isfinite(galat) else False,
    }


# ---------- audit manual ----------

def baca_audit(file) -> pd.DataFrame | None:
    """Baris lembar audit yang sudah dinilai; None bila belum ada yang diisi."""
    if not file.exists():
        return None
    sheet = pd.read_csv(file, dtype=str, keep_default_na=False, encoding='utf-8-sig')
    baru, tanggal = KAJIAN.kolom_audit[:2]
    done = sheet[sheet[baru].str.strip() != ''].copy()
    if done.empty:
        return None
    for column in (baru, 'kab_kota_benar'):
        done[column] = done[column].str.strip().str.lower()
    onset = pd.to_datetime(done['awal'])
    event = pd.to_datetime(done[tanggal].str.strip().replace('', pd.NA), errors='coerce')
    done['selang_hari'] = (onset - event).dt.days
    done['lolos'] = (done[baru] == 'ya') & (done['kab_kota_benar'] == 'ya') & done['selang_hari'].between(0, LEBAR - 1)
    return done


def ringkas_audit(done: pd.DataFrame) -> dict:
    baru = done[KAJIAN.kolom_audit[0]] == 'ya'
    selang = done.loc[baru, 'selang_hari'].dropna()
    return {
        'n': len(done),
        'kejadian_baru': int(baru.sum()),
        'kab_kota_benar': int((baru & (done['kab_kota_benar'] == 'ya')).sum()),
        'bertanggal': len(selang),
        'dalam_jendela': int(selang.between(0, LEBAR - 1).sum()),
        'selang': {int(k): int(v) for k, v in selang.astype(int).value_counts().sort_index().items()},
        'lolos': int(done['lolos'].sum()),
    }


# ---------- seluruh analisis ----------

# Pasangan dengan skor yang tidak dipakai kajian yang berjalan (ens_p90 untuk longsor) dilewati.
PASANGAN_SELISIH = ((SKOR_UTAMA, 'hujan_1hari'), ('level_v1', 'level_v02'), (SKOR_UTAMA, 'cews'), (SKOR_UTAMA, 'level_v1'), (SKOR_UTAMA, 'ens_p90'))
SKOR_TERBITAN = (SKOR_UTAMA, 'hujan_1hari', 'level_v1', 'level_v02')
SKOR_SENSITIVITAS = (SKOR_UTAMA, 'level_v1', 'level_v02')
# Definisi kejadian dan lebar jendela pengganti untuk analisis sensitivitas.
VARIAN = (
    ('penerbit >= 1', {'min_penerbit': 1}), ('penerbit >= 3', {'min_penerbit': 3}), ('jeda episode 7 hari', {'jeda': 7}),
    ('jendela 1 hari', {'lebar': 1}), ('jendela 3 hari', {'lebar': 3}),
)


def bagian_terbitan(table: pd.DataFrame, scores: dict, main: pd.DataFrame, tanggal: pd.Series) -> list[dict]:
    """AUC tiap skor di tiap waktu terbit."""
    rows = []
    for terbitan in TERBITAN:
        sample = main if terbitan == UTAMA else susun_sampel(table, scores, LEBAR, terbitan)
        rows += [baris('terbitan', f'{terbitan.jam_sebelum_jendela:+.1f} jam', terbitan.nama, skor, auc(sample, skor, tanggal)) for skor in SKOR_TERBITAN]
    return rows


def bagian_laju(main: pd.DataFrame, scores: dict, units: list[str], bagian: Bagian, tanggal: pd.Series) -> list[dict]:
    """Seberapa sering tiap aturan menyala: di jendela kasus, di jendela rujukan, dan di semua jendela."""
    rows = []
    for skor in ('level_v1', 'level_v02'):
        for ambang in (1, 2):
            semua = laju_semua(scores, units, bagian, LEBAR, UTAMA, skor, ambang)
            hasil = {**laju(main, skor, ambang, tanggal), 'laju_semua': semua['nilai'], 'n_jendela': semua['n_jendela']}
            rows.append(baris('laju', f'level >= {ambang}', UTAMA.nama, skor, hasil))
    return rows


BANDANG = re.compile(r'\b(?:bandang|galodo)\b', re.IGNORECASE)


def tanda_bandang(table: pd.DataFrame, cells: dict) -> pd.Series:
    """Per kasus: True bila ada judul berita hari pertamanya yang menyebut banjir bandang
    (atau galodo, sebutannya di Sumatra Barat)."""
    flags = {}
    for row in table.itertuples():
        cell = cells.get((row.satuan, date.fromisoformat(row.awal)))
        flags[row.id] = bool(cell) and any(BANDANG.search(title) for title, _, _ in cell.berita)
    return pd.Series(flags, dtype=bool)


# Episode banjir dianggap bertepatan dengan episode longsor bila di satuan yang sama dan
# awalnya berselang paling banyak sekian hari.
SELANG_LONGSOR = 2


def tanda_longsor(table: pd.DataFrame, daftar_longsor: pd.DataFrame, selang: int = SELANG_LONGSOR) -> pd.Series:
    """Per kasus: True bila daftar kejadian longsor memuat episode di satuan wilayah yang
    sama yang awalnya berselang paling banyak `selang` hari dari awal kasus itu."""
    onsets: dict[str, list[date]] = {}
    for row in daftar_longsor.itertuples():
        onsets.setdefault(row.satuan, []).append(date.fromisoformat(row.awal))
    flags = {
        row.id: any(abs((date.fromisoformat(row.awal) - day).days) <= selang for day in onsets.get(row.satuan, ()))
        for row in table.itertuples()
    }
    return pd.Series(flags, dtype=bool)


def kelompok_kasus(info: pd.DataFrame, audit: pd.DataFrame | None) -> list[tuple[str, pd.Series]]:
    """Subhimpunan kasus untuk analisis sensitivitas: (nama, penanda per kasus)."""
    groups = [('tanpa satuan kabupaten+kota', ~info['kembar'])]
    groups += [(f'bulan {month}', info['bulan'] == month) for month in sorted(info['bulan'].unique())]
    groups += [(f'pulau {NAMA_PULAU.get(island, island)}', info['pulau'] == island) for island, count in info['pulau'].value_counts().items() if count >= 10]
    pilihan = []
    if 'bandang' in info:
        pilihan += [('banjir bandang', info['bandang']), ('bukan banjir bandang', ~info['bandang'])]
    if 'longsor' in info:
        pilihan += [('bertepatan dengan episode longsor', info['longsor']), ('tanpa yang bertepatan dengan longsor', ~info['longsor'])]
    groups += [(name, mask) for name, mask in pilihan if mask.sum() >= 10]
    if audit is not None:
        groups.append(('lolos audit manual', pd.Series(info.index.isin(audit.loc[audit['lolos'], 'id']), index=info.index)))
        groups.append(('diaudit (semua)', pd.Series(info.index.isin(audit['id']), index=info.index)))
    return groups


def bagian_sensitivitas(bagian: Bagian, items: list[dict], wilayah: list[dict], scores: dict, main: pd.DataFrame, info: pd.DataFrame,
                        audit: pd.DataFrame | None) -> list[dict]:
    """AUC pada definisi kejadian pengganti, pada subhimpunan kasus, dan dengan bobot sama per tanggal."""
    tanggal = info['klaster_tanggal']

    def sens(name: str, sample: pd.DataFrame, labels: pd.Series) -> list[dict]:
        return [baris('sensitivitas', name, UTAMA.nama, skor, auc(sample, skor, labels)) for skor in SKOR_SENSITIVITAS]

    rows = []
    for name, options in VARIAN:
        variant = tabel_inventaris(items, wilayah, bagian, **options)
        rows += sens(name, susun_sampel(variant, scores, options.get('lebar', LEBAR), UTAMA), info_kasus(variant)['klaster_tanggal'])
    for name, mask in kelompok_kasus(info, audit):
        rows += sens(name, main[main['kasus_id'].isin(info.index[mask])], tanggal)
    per = metrik.konkordansi_kasus(main, SKOR_UTAMA, (RUJUKAN,))
    means, _ = metrik.rata_klaster(per['konkordansi'], tanggal.reindex(per.index))
    nilai, bawah, atas = metrik.rata_ci(means)
    rows.append(baris('sensitivitas', 'bobot sama per tanggal', UTAMA.nama, SKOR_UTAMA, {'nilai': nilai, 'bawah': bawah, 'atas': atas, 'n_kasus': len(per), 'n_klaster': len(means)}))
    return rows


SKOR_ACUAN_PEMBANDING = (SKOR_UTAMA, 'hujan_1hari', 'level_v1')


def analisis_pembanding(table: pd.DataFrame, scores: dict, main: pd.DataFrame, info: pd.DataFrame, semua: pd.DataFrame,
                        beku: dict, periode: bool) -> list[dict]:
    """Baris hasil untuk pembanding tambahan (protokol versi 1.1, bagian 6.1): AUC tiap
    pembanding di samping pemicu, hujan 1 hari, dan level; selisih AUC dengan dua cara
    klaster beserta selang 90% untuk batas kesetaraan; AUC pembanding menurut waktu
    terbit; dan perbandingan pada frekuensi menyala yang sama dengan ambang `beku`
    (dan, bila `periode`, juga dengan ambang yang disetarakan di periode itu sendiri).

    `main` = sampel kasus dan rujukan pada terbitan utama; `semua` = skor di semua
    jendela periode itu (tabel_semua_jendela). Tidak ada baris hasil lain yang berubah."""
    tanggal = info['klaster_tanggal']
    pembanding = indikasi.KOLOM_PEMBANDING[KAJIAN.bahaya]
    rows = [baris('pembanding_auc', 'utama', UTAMA.nama, skor, auc(main, skor, tanggal)) for skor in SKOR_ACUAN_PEMBANDING + pembanding]
    for a, b in PASANGAN_PEMBANDING[KAJIAN.nama]:
        for cara in CARA_KLASTER:
            sempit = selisih(main, a, b, info[cara], level=TARAF_SETARA)
            hasil = {**selisih(main, a, b, info[cara]), 'bawah90': sempit['bawah'], 'atas90': sempit['atas']}
            rows.append(baris('pembanding_selisih', cara, UTAMA.nama, a, hasil, pembanding=b))
    for terbitan in TERBITAN:
        sample = main if terbitan == UTAMA else susun_sampel(table, scores, LEBAR, terbitan)
        rows += [baris('pembanding_terbitan', f'{terbitan.jam_sebelum_jendela:+.1f} jam', terbitan.nama, skor, auc(sample, skor, tanggal)) for skor in pembanding]
    rows += baris_setara(main, semua, tanggal, beku, AMBANG_BEKU_NAMA)
    if periode:
        rows += baris_setara(main, semua, tanggal, ambang_periode(semua), AMBANG_PERIODE_NAMA)
    return rows


def analisis(bagian: Bagian, items: list[dict], wilayah: list[dict], scores: dict, cews_data, audit: pd.DataFrame | None,
             ens_data: dict | None = None, daftar_longsor: pd.DataFrame | None = None) -> tuple[pd.DataFrame, dict, pd.DataFrame]:
    """Semua angka hasil. Hasil: tabel baris hasil, keputusan hipotesis, dan tabel per kasus.

    `ens_data` (ringkasan ensemble) dan `daftar_longsor` (daftar kejadian longsor periode
    yang sama, untuk menandai episode yang bertepatan) hanya dipakai kajian banjir.

    Untuk bagian B, baris pembanding tambahan protokol versi 1.1 (analisis_pembanding)
    ikut dihitung dan skor pembanding ikut masuk tabel per kasus. Untuk bagian A baris
    dan kolomnya sama dengan sebelum versi 1.1; pembandingnya ditulis langkah
    `pembanding` ke berkas tersendiri."""
    peta = berita.peta_satuan(wilayah)
    table = tabel_inventaris(items, wilayah, bagian)
    info = info_kasus(table)
    if KAJIAN.bahaya == indikasi.BANJIR:
        info['bandang'] = tanda_bandang(table, berita.susun_sel(items, peta, KAJIAN.saringan)).reindex(info.index).fillna(False).astype(bool)
        if daftar_longsor is not None:
            info['longsor'] = tanda_longsor(table, daftar_longsor).reindex(info.index).fillna(False).astype(bool)
    tanggal = info['klaster_tanggal']
    main = susun_sampel(table, scores, LEBAR, UTAMA, cews_data, ens_data)
    pasangan = [pair for pair in PASANGAN_SELISIH if set(pair) <= set(KAJIAN.nama_skor)]

    keputusan = hipotesis(main, info)
    rows = [baris('hipotesis', cara, UTAMA.nama, name, keputusan[(name, cara)]) for name in KAJIAN.hipotesis for cara in CARA_KLASTER]
    rows += [baris('auc', 'utama', UTAMA.nama, skor, auc(main, skor, tanggal)) for skor in KAJIAN.nama_skor]
    rows += [baris('selisih', 'utama', UTAMA.nama, a, selisih(main, a, b, tanggal), pembanding=b) for a, b in pasangan]
    rows += bagian_terbitan(table, scores, main, tanggal)
    rows += bagian_laju(main, scores, sorted(set(peta.values())), bagian, tanggal)
    rows += bagian_sensitivitas(bagian, items, wilayah, scores, main, info, audit)
    negatif = kendali_negatif(table, berita.hari_berita(items, peta), scores, bagian)
    rows.append(baris('kendali_negatif', f'{N_ACAK} kali acak', UTAMA.nama, SKOR_UTAMA, negatif))
    dengan_pembanding = bagian.nama == 'B'
    if dengan_pembanding:
        semua = tabel_semua_jendela(scores, sorted(set(peta.values())), bagian, LEBAR, UTAMA)
        rows += analisis_pembanding(table, scores, main, info, semua, AMBANG_BEKU[KAJIAN.nama], periode=True)

    cases = main[main['jenis'] == KASUS].set_index('kasus_id')
    per = metrik.konkordansi_kasus(main, SKOR_UTAMA, (RUJUKAN,))
    luar = [name for name in SKOR_LUAR if name in KAJIAN.nama_skor]
    kolom_kasus = list(indikasi.KOLOM_SKOR) + (list(indikasi.KOLOM_PEMBANDING[KAJIAN.bahaya]) if dengan_pembanding else []) + luar
    per_kasus = table.set_index('id')[['nama', 'awal', 'n_penerbit']].join(cases[kolom_kasus]).join(per)
    per_kasus = per_kasus.join(info[[name for name in ('bandang', 'longsor') if name in info]])
    return pd.DataFrame(rows), keputusan, per_kasus.reset_index()


# ---------- tulisan hasil ----------

GARIS_TIGA_KOLOM = '|---|---|---|'
GARIS_TUJUH_KOLOM = '|---|---|---|---|---|---|---|'


def fmt(value, digits: int = 3) -> str:
    return '–' if value is None or (isinstance(value, float) and not np.isfinite(value)) else f'{value:.{digits}f}'


def selang(r) -> str:
    return f"{fmt(r['nilai'])} [{fmt(r['bawah'])}, {fmt(r['atas'])}]"


def n_teks(r) -> str:
    return f"{int(r['n_kasus'])} ({int(r['n_klaster'])})"


def putusan(ok: bool) -> str:
    return 'terdukung' if ok else 'tidak terdukung'


def persen(value) -> str:
    return '–' if value is None or not np.isfinite(value) else f'{value * 100:.1f}%'


def teks_cap_tanggal(inv: dict) -> str:
    """Kalimat tentang cap tanggal berita isi-mundur; kosong untuk kajian tanpa berita beku."""
    cap = (inv.get('berita_beku') or {}).get('cap_tanggal')
    if not cap or not cap['dibandingkan']:
        return ''
    return (f" Berita isi-mundur kebanyakan hanya bertanggal; pada {cap['dibandingkan']} di antaranya yang juga terekam langsung dengan jam terbitnya, "
            f"cap tanggalnya sama dengan tanggal terbit WIB pada {cap['sama']} ({persen(cap['sama'] / cap['dibandingkan'])}).")


def bacaan_selisih(t, p, uji_setara: bool) -> str:
    """Kalimat baca untuk satu selisih AUC dari kedua cara klaster (`t` per tanggal, `p`
    per provinsi x bulan; masing-masing punya bawah, atas, bawah90, atas90).

    "berbeda" = selang 95% tidak memuat 0 pada kedua cara, searah. Untuk pasangan yang
    diuji kesetaraannya: "setara" = selang 90% seluruhnya di dalam batas kesetaraan pada
    kedua cara (dua uji satu sisi pada taraf 5%). Selain itu tidak ada yang disimpulkan."""
    angka = [r[name] for r in (t, p) for name in ('bawah', 'atas', 'bawah90', 'atas90')]
    if not all(isinstance(x, (int, float)) and math.isfinite(x) for x in angka):
        return '–'
    beda = (t['bawah'] > 0 and p['bawah'] > 0) or (t['atas'] < 0 and p['atas'] < 0)
    setara = uji_setara and all(-BATAS_SETARA < r['bawah90'] and r['atas90'] < BATAS_SETARA for r in (t, p))
    batas = f'±{BATAS_SETARA:.2f}'.replace('.', ',')
    if setara:
        return f'berbeda, tetapi di dalam batas {batas}' if beda else f'setara dalam batas {batas}'
    if beda:
        return 'berbeda'
    return 'tidak ditemukan perbedaan' + ('; kesetaraan tidak dapat disimpulkan' if uji_setara else '')


def tulisan_ambang(skor: str, ambang: float) -> str:
    if skor in SKOR_SETARA[KAJIAN.nama]:
        return f'≥ {ambang:.3f}' if skor == SKOR_UTAMA else f'≥ {ambang:g} mm'
    return f'≥ {ambang:g}'


CATATAN_BILEWS = ('Ambang operasional BILEWS di sini direkonstruksi: ambang hujan 1 hari dan hujan efektif 3 hari per pulau, dikenakan pada prakiraan ECMWF IFS di titik '
                  'pantau aplikasi. Ini bukan penilaian atas sistem BILEWS yang berjalan, yang memakai data hujan dan kisinya sendiri. Skornya hanya bernilai 0, 1, atau 2, '
                  'jadi banyak pasangan seri dan AUC-nya lebih dekat ke 0,5 daripada skor kontinu; perbandingan yang setimpal untuk aturan berambang ada di tabel frekuensi di bawah.')
CATATAN_SETARA = ('Tiap skor kontinu diberi ambang yang membuatnya menyala sesering aturan acuan di semua jendela, tanpa melihat kejadian. "Ambang beku" ditetapkan dari semua jendela '
                  'bagian A (3 Okt–30 Nov 2026) dan tidak diubah; kolom "Semua jendela" menunjukkan seberapa sering aturan itu sebenarnya menyala di periode ini. '
                  '"Ambang periode ini" disetarakan pada jendela periode ini sendiri. Kolom terakhir: bagian jendela kasus yang menyala, dikurangi angka yang sama untuk aturan acuan.')


def _bagian(table: pd.DataFrame, nama: str) -> pd.DataFrame:
    return table[table['bagian'] == nama]


def _tabel_auc_pembanding(table: pd.DataFrame) -> list[str]:
    lines = ['### AUC berpasangan (terbitan utama)', '', '| Skor | AUC [selang 95%] | n kasus (klaster) |', GARIS_TIGA_KOLOM]
    lines += [f"| {nama_skor(r.skor)} | {selang(r._asdict())} | {n_teks(r._asdict())} |" for r in _bagian(table, 'pembanding_auc').itertuples()]
    if 'bilews_op' in indikasi.KOLOM_PEMBANDING[KAJIAN.bahaya]:
        lines += ['', CATATAN_BILEWS]
    return lines


def _tabel_selisih_pembanding(table: pd.DataFrame, baca_setara: bool) -> list[str]:
    batas = f'±{BATAS_SETARA:.2f}'.replace('.', ',')
    cara_baca = (f'Selang 90% dipakai untuk batas kesetaraan {batas} (dua uji satu sisi pada taraf 5%); bacaan berlaku bila terpenuhi pada kedua cara klaster.'
                 if baca_setara else
                 f'Selang 90% dicantumkan supaya bisa dibandingkan dengan bagian B. Bacaan kesetaraan (batas {batas}) hanya berlaku untuk bagian B, karena batas itu '
                 'ditetapkan sesudah selang bagian A untuk longsor terlihat; di sini bacaannya hanya "berbeda" atau "tidak ditemukan perbedaan".')
    lines = ['### Selisih AUC pada kasus yang sama', '', cara_baca, '',
             '| Skor − pembanding | Klaster tanggal: selisih [selang 95%] | Klaster provinsi × bulan [selang 95%] | Selang 90% (tanggal; provinsi × bulan) | n kasus | Bacaan |',
             '|---|---|---|---|---|---|']
    diff = _bagian(table, 'pembanding_selisih').set_index(['skor', 'pembanding', 'analisis'])
    for a, b in PASANGAN_PEMBANDING[KAJIAN.nama]:
        if (a, b, 'klaster_tanggal') not in diff.index:
            continue
        t, p = diff.loc[(a, b, 'klaster_tanggal')], diff.loc[(a, b, 'klaster_prov')]
        sempit = '; '.join(f"[{fmt(r['bawah90'])}, {fmt(r['atas90'])}]" for r in (t, p))
        lines.append(f"| {nama_skor(a)} − {nama_skor(b)} ({fmt(t['a'])} − {fmt(t['b'])}) | {selang(t)} | [{fmt(p['bawah'])}, {fmt(p['atas'])}] | {sempit} | {int(t['n_kasus'])} | "
                     f"{bacaan_selisih(t, p, baca_setara and (a, b) in PASANGAN_SETARA[KAJIAN.nama])} |")
    return lines


def _tabel_terbitan_pembanding(table: pd.DataFrame) -> list[str]:
    pembanding = indikasi.KOLOM_PEMBANDING[KAJIAN.bahaya]
    lines = ['### Pembanding menurut waktu terbit', '', '| Terbitan | Tersedia sebelum jendela | ' + ' | '.join(nama_skor(s) for s in pembanding) + ' | n kasus |',
             '|---|---|' + '---|' * (len(pembanding) + 1)]
    lead = _bagian(table, 'pembanding_terbitan')
    for terbitan in TERBITAN:
        rows = lead[lead['terbitan'] == terbitan.nama].set_index('skor')
        if rows.empty:
            continue
        cells = ' | '.join(selang(rows.loc[s]) for s in pembanding)
        mark = ' (utama)' if terbitan == UTAMA else ''
        lines.append(f"| {terbitan.nama}{mark} | {terbitan.jam_sebelum_jendela:+.1f} jam | {cells} | {int(rows.loc[pembanding[0], 'n_kasus'])} |")
    return lines


def _baris_setara(rows: pd.DataFrame, beda: pd.DataFrame) -> list[str]:
    """Baris tabel untuk satu aturan acuan dan satu jenis ambang."""
    lines = []
    for r in rows.itertuples():
        d = r._asdict()
        lawan = selang(beda.loc[(r.analisis, r.skor)]) if (r.analisis, r.skor) in beda.index else 'acuan'
        lines.append(f"| {nama_skor(r.skor)} | {tulisan_ambang(r.skor, d['ambang'])} | {persen(d['laju_semua'])} (n={int(d['n_jendela'])}) | {persen(d['a'])} | {persen(d['b'])} | "
                     f"{selang(d)} | {lawan} | {int(d['n_kasus'])} |")
    return lines


def _tabel_setara(table: pd.DataFrame) -> list[str]:
    lines = ['### Pada frekuensi menyala yang sama', '', CATATAN_SETARA]
    rate, beda = _bagian(table, 'pembanding_laju'), _bagian(table, 'pembanding_laju_selisih').set_index(['analisis', 'skor'])
    for nama, skor_acuan, _ in ACUAN[KAJIAN.nama]:
        for jenis in (AMBANG_BEKU_NAMA, AMBANG_PERIODE_NAMA):
            rows = rate[rate['analisis'] == f'{nama} | {jenis}']
            if rows.empty:
                continue
            lines += ['', f'**Acuan: {nama_skor(skor_acuan)}, {NAMA_ACUAN[nama]}; {jenis}.**', '',
                      '| Aturan | Ambang | Semua jendela | Jendela kasus | Jendela rujukan | Kasus − rujukan [selang 95%] | Kasus: aturan − acuan [selang 95%] | n kasus |',
                      '|---|---|---|---|---|---|---|---|',
                      *_baris_setara(rows, beda)]
    lines += ['', 'Aturan yang lebih sering menyala menangkap lebih banyak kejadian dengan sendirinya; karena itu perbandingan antaraturan dibaca pada frekuensi yang sama, '
                  f'dan "semua jendela" tetap bukan ukuran alarm palsu ({KAJIAN.nama} yang tidak diberitakan tidak terlihat).']
    return lines


def tulisan_pembanding(table: pd.DataFrame, status: str, baca_setara: bool) -> list[str]:
    """Bagian tulisan hasil untuk pembanding tambahan protokol versi 1.1; kosong bila
    tabelnya tidak memuat baris pembanding. `status` = kalimat tentang kedudukan angka
    ini (eksploratif, retrospektif, atau ditetapkan sebelumnya). `baca_setara` = selisih
    AUC ikut dibaca dengan batas kesetaraan (hanya bagian B)."""
    if _bagian(table, 'pembanding_auc').empty:
        return []
    tabel = (_tabel_auc_pembanding(table), _tabel_selisih_pembanding(table, baca_setara), _tabel_terbitan_pembanding(table), _tabel_setara(table))
    lines = ['## Pembanding tambahan (protokol versi 1.1)', '', status]
    for isi in tabel:
        lines += ['', *isi]
    return [*lines, '']


def sisipan_pembanding(table: pd.DataFrame) -> list[str]:
    """Bagian pembanding untuk ringkasan hasil uji bagian B, didahului baris kosong; kosong
    bila tabelnya tidak memuat baris pembanding (bagian A)."""
    tambahan = tulisan_pembanding(table, PEMBANDING_B, baca_setara=True)
    return ['', *tambahan[:-1]] if tambahan else []


def catatan_versi_awal(bag: Bagian, kunci: dict) -> str:
    """Kalimat untuk kepala hasil bagian A yang dihitung ulang di bawah versi protokol yang
    lebih baru (mis. setelah lembar audit diisi): versi mana yang mengunci hipotesisnya."""
    awal = KUNCI_AWAL[KAJIAN.nama]
    if bag.nama != 'A' or kunci['protokol']['commit'].startswith(awal[0]):
        return ''
    return (f" Hipotesis dan angka bagian A pertama kali dihitung {awal[2]} di bawah versi 1.0 protokol (commit `{awal[0]}`, {awal[1]}); "
            'versi sesudahnya menambah pembanding untuk bagian B dan tidak mengubah angka itu.')


def markdown(table: pd.DataFrame, keputusan: dict, meta: dict) -> str:
    def part(bagian: str) -> pd.DataFrame:
        return table[table['bagian'] == bagian]

    inv, bag = meta['inventaris'], meta['bagian']
    riwayat = catatan_versi_awal(bag, meta['kunci'])
    lines = [
        f"# Hasil {KAJIAN.rq} — indikasi {KAJIAN.nama} pada prakiraan yang terekam, bagian {bag.nama} ({bag.awal} s.d. {bag.akhir})",
        '',
        f"Dihitung {meta['dihitung']}. Protokol `research/{KAJIAN.protokol.name}` commit `{meta['kunci']['protokol']['commit'][:9]}` "
        f"({meta['kunci']['protokol']['waktu']}); daftar kejadian `results/{bag.stem}_kejadian.csv` commit `{meta['kunci']['kejadian']['commit'][:9]}`. "
        f"Arsip perekam (branch `arsip-data`) commit `{inv['arsip']['commit'][:9]}` ({inv['arsip']['waktu']})." + riwayat,
        '',
        f"**Kejadian.** {inv['berita']} judul berita {KAJIAN.nama} {KAJIAN.teks['berita']}; {inv['kejadian_luas']} berlabel kejadian di Indonesia, {inv['kejadian_ketat']} lolos saringan "
        f"(tanpa kata imbauan, berita lanjutan, dan {KAJIAN.teks['kecuali']}). Dari {inv['sel']} sel satuan wilayah × tanggal terbit, {inv['sel_cukup_penerbit']} diberitakan "
        f"sekurangnya {inv['definisi']['min_penerbit']} penerbit berbeda; itu membentuk **{inv['episode']} episode** yang berawal di periode ini, di {inv['satuan']} satuan wilayah, "
        f"pada {inv['tanggal_awal_berbeda']} tanggal berbeda. {inv['episode_berujukan']} episode punya sekurangnya satu jendela rujukan yang bersih dari berita."
        + teks_cap_tanggal(inv),
        '',
        f"**Prakiraan.** {meta['n_siklus']} siklus ECMWF IFS 00Z dan 12Z terarsip; level {KAJIAN.nama} yang dihitung ulang dari hujan terarsip sama dengan level yang waktu itu "
        f"ditampilkan di {meta['sel_cocok']} dari {meta['sel']} sel kab/kota × hari. Siklus yang tidak ada: {meta['siklus_hilang'] or 'tidak ada'}. "
        'Selama periode ini aplikasi menjalankan aturan ' + ', '.join(f'{k} ({v} siklus)' for k, v in meta['aturan'].items()) + '; ' + KAJIAN.teks['prakiraan'],
        '',
        f"**Cara baca.** Jendela kasus = tanggal terbit berita pertama dan sehari sebelumnya. Jendela rujukan = hari yang sama dalam pekan, bulan yang sama, kab/kota yang sama, "
        f"tanpa berita {KAJIAN.nama}. Terbitan utama = siklus 00Z yang tersedia sekitar 13.40 WIB sehari sebelum jendela mulai (`{UTAMA.nama}`). AUC berpasangan 0,5 = tidak membedakan. "
        f"Selang 95% dari bootstrap klaster {metrik.BOOTSTRAP_N} kali; klaster = semua kasus bertanggal awal sama.",
        '',
        '## Hipotesis yang ditetapkan sebelumnya',
        '',
        '| Hipotesis | Ukuran | n kasus (klaster) | Klaster tanggal | Klaster provinsi × bulan | Syarat (di kedua cara) | Putusan |',
        GARIS_TUJUH_KOLOM,
    ]
    hyp = part('hipotesis').set_index(['skor', 'analisis'])
    pertama, kedua = KAJIAN.hipotesis
    nama_skor, teks = KAJIAN.nama_skor, KAJIAN.teks
    a_t, a_p = hyp.loc[(pertama, 'klaster_tanggal')], hyp.loc[(pertama, 'klaster_prov')]
    b_t, b_p = hyp.loc[(kedua, 'klaster_tanggal')], hyp.loc[(kedua, 'klaster_prov')]
    lines += [
        f"| {pertama} | AUC {teks.get('skor_utama', 'pemicu SIGAP-L')} | {n_teks(a_t)} | {selang(a_t)} | {selang(a_p)} | batas bawah > 0,5 | {putusan(keputusan[pertama])} |",
        f"| {kedua} | AUC {teks['level_baru']} − AUC {teks['level_lama']} ({fmt(b_t['a'])} − {fmt(b_t['b'])}) | {n_teks(b_t)} | {selang(b_t)} | {selang(b_p)} | batas bawah > 0 | {putusan(keputusan[kedua])} |",
        '',
        '## AUC berpasangan per skor (terbitan utama)',
        '',
        '| Skor | AUC [selang 95%] | n kasus (klaster) |',
        GARIS_TIGA_KOLOM,
    ]
    for r in part('auc').itertuples():
        lines.append(f"| {nama_skor[r.skor]} | {selang(r._asdict())} | {n_teks(r._asdict())} |")
    lines += ['', 'Level 0–3 hanya punya empat nilai, jadi banyak pasangan seri (dihitung setengah) dan AUC-nya lebih dekat ke 0,5 daripada skor kontinu. '
              'CEWS berlaku per dasarian; baris pada dasarian tanpa produk terarsip tidak ikut.' + teks.get('catatan_skor', ''), '',
              '### Selisih AUC pada kasus yang sama', '', '| Skor − pembanding | Selisih [selang 95%] | n kasus (klaster) |', GARIS_TIGA_KOLOM]
    for r in part('selisih').itertuples():
        d = r._asdict()
        lines.append(f"| {nama_skor[r.skor]} − {nama_skor[r.pembanding]} ({fmt(d['a'])} − {fmt(d['b'])}) | {selang(d)} | {n_teks(d)} |")

    lines += ['', '## Menurut waktu terbit', '',
              'Kolom kedua: jarak dari saat siklus tersedia sampai jendela mulai (negatif = jendela sudah berjalan).', '',
              '| Terbitan | Tersedia sebelum jendela | ' + ' | '.join(nama_skor[s] for s in (SKOR_UTAMA, 'hujan_1hari', 'level_v1', 'level_v02')) + ' | n kasus |',
              GARIS_TUJUH_KOLOM]
    lead = part('terbitan')
    for terbitan in TERBITAN:
        rows = lead[lead['terbitan'] == terbitan.nama].set_index('skor')
        if rows.empty:
            continue
        cells = ' | '.join(selang(rows.loc[s]) for s in (SKOR_UTAMA, 'hujan_1hari', 'level_v1', 'level_v02'))
        mark = ' (utama)' if terbitan == UTAMA else ''
        lines.append(f"| {terbitan.nama}{mark} | {terbitan.jam_sebelum_jendela:+.1f} jam | {cells} | {int(rows.loc[SKOR_UTAMA, 'n_kasus'])} |")

    lines += ['', '## Seberapa sering indikasinya menyala', '',
              'Jendela kasus dan rujukan dari terbitan utama; "semua jendela" = semua satuan wilayah pada semua hari di periode ini, ada berita atau tidak.', '',
              '| Aturan | Ambang | Jendela kasus | Jendela rujukan | Selisih [selang 95%] | Semua jendela | n kasus |',
              GARIS_TUJUH_KOLOM]
    for r in part('laju').itertuples():
        d = r._asdict()
        lines.append(f"| {nama_skor[r.skor]} | {r.analisis} | {persen(d['a'])} | {persen(d['b'])} | {selang(d)} | {persen(d['laju_semua'])} (n={int(d['n_jendela'])}) | {int(d['n_kasus'])} |")

    lines += ['', '## Sensitivitas (terbitan utama)', '', '| Analisis | ' + ' | '.join(nama_skor[s] for s in (SKOR_UTAMA, 'level_v1', 'level_v02')) + ' | n kasus (klaster) |', '|---|---|---|---|---|']
    sens = part('sensitivitas')
    for name in dict.fromkeys(sens['analisis']):
        rows = sens[sens['analisis'] == name].set_index('skor')
        cells = ' | '.join(selang(rows.loc[s]) if s in rows.index else '–' for s in (SKOR_UTAMA, 'level_v1', 'level_v02'))
        lines.append(f"| {name} | {cells} | {n_teks(rows.loc[SKOR_UTAMA])} |")

    neg = part('kendali_negatif').iloc[0]
    lines += ['', '## Kendali negatif', '',
              f"Akhir jendela tiap kasus diganti hari acak tanpa berita di bulan dan satuan yang sama, {int(neg['n'])} kali: AUC pemicu rata-rata {fmt(neg['rata'])} "
              f"(simpangan baku {fmt(neg['sd'])}, rentang {fmt(neg['min'])}–{fmt(neg['maks'])}). Yang diharapkan 0,5: {'sesuai' if neg['lulus'] else 'TIDAK sesuai'}.", '',
              '## Audit manual daftar kejadian', '']
    audit = meta.get('audit')
    if audit:
        lines += [
            f"{audit['n']} episode sudah dinilai dari judul dan isi beritanya, tanpa melihat skor. {audit['kejadian_baru']} ({persen(audit['kejadian_baru'] / audit['n'])}) memang "
            f"{KAJIAN.nama} baru; {audit['kab_kota_benar']} di antaranya di kab/kota yang benar. Dari {audit['bertanggal']} yang tanggal {KAJIAN.nama}nya bisa dipastikan, "
            f"{audit['dalam_jendela']} jatuh di dalam jendela 2 hari (selang hari antara berita pertama dan {KAJIAN.nama}: {audit['selang']}). "
            f"Lolos ketiganya: {audit['lolos']}. Baris \"lolos audit manual\" di tabel sensitivitas hanya memakai episode itu.",
        ]
    else:
        lines.append(f"Belum diisi. Lembar `results/{bag.stem}_audit.csv` memuat semua episode dalam urutan acak dengan judul dan tautan beritanya; setelah diisi, jalankan ulang langkah `uji` "
                     'untuk menambahkan ketepatan daftar kejadian dan analisis pada episode yang lolos audit.')
    lines += sisipan_pembanding(table)
    lines += ['', '## Batasan', '',
              f'- Tanggal kejadian didekati dari tanggal terbit berita pertama; jendela 2 hari menampung berita yang terbit sehari setelah {KAJIAN.nama}nya, tidak lebih.',
              '- Kab/kota diambil dari judul berita. Salah lokasi dan berita lanjutan yang lolos saringan membuat kasus tertukar dengan hari biasa, jadi mendorong AUC ke arah 0,5.',
              '- Liputan berita tidak merata antarwilayah. Karena itu pembandingnya hari lain di kab/kota yang sama, dan tidak ada perbandingan antarwilayah di sini.',
              f'- "Semua jendela" menghitung seberapa sering indikasi menyala, bukan alarm palsu: {KAJIAN.nama} yang tidak diberitakan tidak terlihat di data ini.',
              KAJIAN.teks['batasan'],
              '']
    return '\n'.join(lines)


KUNCI_BARIS = ['bagian', 'analisis', 'terbitan', 'skor', 'pembanding']
KOLOM_ANGKA = ['n_kasus', 'n_klaster', 'nilai', 'bawah', 'atas', 'a', 'b', 'laju_semua', 'rata', 'bawah90', 'atas90', 'ambang']


def beda_dari_hasil_lama(old: pd.DataFrame, new: pd.DataFrame) -> list[str]:
    """Baris hasil lama yang tidak terulang persis di hasil baru (kosong = semua terulang).
    Baris baru (mis. setelah audit diisi) boleh bertambah; angka lama tidak boleh berubah."""
    old, new = (frame.assign(pembanding=frame['pembanding'].fillna('')) for frame in (old, new))
    merged = old.merge(new, on=KUNCI_BARIS, how='left', suffixes=('_lama', '_baru'), indicator=True)
    changed = merged['_merge'] == 'left_only'
    for column in KOLOM_ANGKA:
        a, b = f'{column}_lama', f'{column}_baru'
        if a in merged and b in merged:
            changed |= ~np.isclose(merged[a].astype(float), merged[b].astype(float), rtol=0, atol=1e-12, equal_nan=True)
    return [' | '.join(str(v) for v in row) for row in merged.loc[changed, KUNCI_BARIS].itertuples(index=False)]


def kunci_uji(bagian: Bagian) -> dict:
    """Commit yang mengunci protokol, daftar kejadian, catatan inventaris, dan (untuk kajian
    dengan berita isi-mundur) berkas berita bekunya. Berhenti bila ada yang belum dikomit
    tanpa perubahan atau commit-nya belum ada di origin/main."""
    files = [('protokol', KAJIAN.protokol), ('kejadian', bagian.berkas(BERKAS_KEJADIAN)), ('inventaris', bagian.berkas(BERKAS_INVENTARIS))]
    if KAJIAN.beku:
        files.append(('berita', berkas_berita_beku()))
        if bagian.nama == 'B' and berkas_berita_beku(True).exists():
            files.append(('berita_b', berkas_berita_beku(True)))
    if muat_daftar_longsor(bagian) is not None:
        files.append(('daftar_longsor', RESULTS / f"{KAJIAN_LONGSOR.stem}{'_b' if bagian.nama == 'B' else ''}_{BERKAS_KEJADIAN}"))
    try:
        return {name: longsor.kunci_berkas(file) for name, file in files}
    except longsor.ProtokolBelumDikunci as error:
        raise SystemExit(f'Uji belum boleh dijalankan: {error}') from error


def pastikan_daftar_sama(bagian: Bagian, table: pd.DataFrame, commit: str) -> None:
    """Berhenti bila daftar kejadian yang dikomit tidak sama dengan yang disusun ulang."""
    committed = pd.read_csv(bagian.berkas(BERKAS_KEJADIAN), dtype=str, keep_default_na=False)
    if list(committed['id']) != list(table['id']) or list(committed['rujukan']) != list(table['rujukan']):
        raise SystemExit(f"Daftar kejadian yang dikomit tidak sama dengan yang disusun dari arsip {commit[:9]}. Jalankan ulang langkah inventaris dan komit hasilnya dulu.")


def tulis_kendali_negatif(bagian: Bagian, result: dict) -> None:
    target = FOLDER / 'uji_alur'
    target.mkdir(parents=True, exist_ok=True)
    (target / f'{bagian.stem}_kendali_negatif.json').write_text(json.dumps(result, indent=1) + '\n', encoding='utf-8')
    print(f"Kendali negatif ({result['n']} kali acak): AUC pemicu rata-rata {result['rata']:.4f}, simpangan baku {result['sd']:.4f}, "
          f"rentang {result['min']:.3f}-{result['maks']:.3f}. {'Sesuai (sekitar 0,5).' if result['lulus'] else 'TIDAK sesuai: periksa alurnya sebelum uji.'}")


def muat_ensemble(commit: str) -> dict | None:
    """Ringkasan ensemble dari arsip pada commit itu, bila kajian yang berjalan memakainya."""
    if 'ens_p90' not in KAJIAN.nama_skor:
        return None
    salin_arsip('open-meteo-ens', commit)
    return ensemble.muat(arsip.ARCHIVE_DIR / 'open-meteo-ens')


def muat_daftar_longsor(bagian: Bagian) -> pd.DataFrame | None:
    """Daftar kejadian longsor (RQ-L4) untuk bagian yang sama, bila kajian yang berjalan
    adalah banjir dan daftar itu ada. Dipakai untuk menandai episode banjir yang bertepatan
    dengan episode longsor; daftar itu sendiri tidak diubah."""
    file = RESULTS / f"{KAJIAN_LONGSOR.stem}{'_b' if bagian.nama == 'B' else ''}_{BERKAS_KEJADIAN}"
    if KAJIAN.bahaya != indikasi.BANJIR or not file.exists():
        return None
    return pd.read_csv(file, dtype=str, keep_default_na=False)


def langkah_uji(bagian: Bagian, acak: bool, timpa: bool) -> None:
    kunci = None if acak else kunci_uji(bagian)
    inv = json.loads(bagian.berkas(BERKAS_INVENTARIS).read_text(encoding='utf-8'))
    commit = commit_inventaris(bagian)
    for folder in ('sigap-indikasi', 'bmkg-cews'):
        salin_arsip(folder, commit)
    items, _ = muat_berita_kajian(bagian, commit)
    wilayah = berita.muat_wilayah()
    peta = berita.peta_satuan(wilayah)
    table = tabel_inventaris(items, wilayah, bagian)
    pastikan_daftar_sama(bagian, table, commit)
    scores, cycles = skor_semua_siklus(arsip.ARCHIVE_DIR / 'sigap-indikasi', peta)
    pastikan_cocok(cycles)

    if acak:
        tulis_kendali_negatif(bagian, kendali_negatif(table, berita.hari_berita(items, peta), scores, bagian))
        return

    audit = baca_audit(bagian.berkas(BERKAS_AUDIT))
    results, keputusan, per_kasus = analisis(bagian, items, wilayah, scores, cews.load_levels(), audit, muat_ensemble(commit), muat_daftar_longsor(bagian))
    output = bagian.berkas('ringkasan.csv')
    if output.exists() and not timpa:
        changed = beda_dari_hasil_lama(pd.read_csv(output), results)
        if changed:
            raise SystemExit('Angka yang sudah dilaporkan berubah; hasil lama tidak ditimpa (pakai --timpa bila memang disengaja):\n  ' + '\n  '.join(changed[:20]))
    meta = {
        'bagian': bagian, 'inventaris': inv, 'kunci': kunci, 'dihitung': sekarang().strftime('%Y-%m-%d %H:%M UTC'),
        'n_siklus': len(cycles), 'sel': int(cycles['sel'].sum()), 'sel_cocok': int(cycles['sel'].sum() - cycles['beda'].sum()),
        'siklus_hilang': ', '.join(siklus_hilang(cycles, bagian)), 'aturan': cycles['aturan'].value_counts().to_dict(),
        'audit': ringkas_audit(audit) if audit is not None else None,
    }
    results.to_csv(output, index=False, lineterminator='\n')
    per_kasus.to_csv(bagian.berkas('kasus.csv'), index=False, lineterminator='\n')
    bagian.berkas('ringkasan.md').write_text(markdown(results, keputusan, meta), encoding='utf-8')
    print('; '.join(f'{name} {putusan(keputusan[name])}' for name in KAJIAN.hipotesis) + '.')
    print(f"Tersimpan: {output.name}, {bagian.berkas('ringkasan.md').name}, {bagian.berkas('kasus.csv').name}")


def markdown_pembanding(table: pd.DataFrame, meta: dict) -> str:
    """Tulisan hasil langkah `pembanding` (bagian A): kepala, kedudukan angkanya, lalu
    tabel yang sama dengan bagian pembanding di ringkasan bagian B."""
    inv, bag, kunci = meta['inventaris'], meta['bagian'], meta['kunci']
    lines = [
        f"# Pembanding tambahan {KAJIAN.rq} — indikasi {KAJIAN.nama} pada prakiraan yang terekam, bagian {bag.nama} ({bag.awal} s.d. {bag.akhir})",
        '',
        f"Dihitung {meta['dihitung']}. Protokol `research/{KAJIAN.protokol.name}` commit `{kunci['protokol']['commit'][:9]}` ({kunci['protokol']['waktu']}); "
        f"daftar kejadian `results/{bag.stem}_kejadian.csv` commit `{kunci['kejadian']['commit'][:9]}`. Arsip perekam (branch `arsip-data`) commit "
        f"`{inv['arsip']['commit'][:9]}` ({inv['arsip']['waktu']}). Kasus, jendela, rujukan, terbitan utama, dan cara hitung selangnya sama dengan "
        f"`results/{bag.stem}_ringkasan.md`; berkas itu tidak diubah oleh langkah ini.",
        '',
        *tulisan_pembanding(table, KAJIAN.teks['pembanding_a'], baca_setara=False),
    ]
    return '\n'.join(lines)


def langkah_pembanding(bagian: Bagian, timpa: bool) -> None:
    """Pembanding tambahan protokol versi 1.1 pada bagian A, ditulis ke berkas tersendiri
    (hasil uji bagian A tidak disentuh). Ambang setara dihitung ulang dari semua jendela
    bagian A dan harus sama dengan AMBANG_BEKU, yang dipakai bagian B."""
    if bagian.nama != 'A':
        raise SystemExit('Langkah pembanding hanya untuk bagian A. Untuk bagian B pembanding tambahan ikut dihitung langkah uji.')
    kunci = kunci_uji(bagian)
    inv = json.loads(bagian.berkas(BERKAS_INVENTARIS).read_text(encoding='utf-8'))
    commit = commit_inventaris(bagian)
    salin_arsip('sigap-indikasi', commit)
    items, _ = muat_berita_kajian(bagian, commit)
    wilayah = berita.muat_wilayah()
    peta = berita.peta_satuan(wilayah)
    table = tabel_inventaris(items, wilayah, bagian)
    pastikan_daftar_sama(bagian, table, commit)
    scores, cycles = skor_semua_siklus(arsip.ARCHIVE_DIR / 'sigap-indikasi', peta)
    pastikan_cocok(cycles)

    semua = tabel_semua_jendela(scores, sorted(set(peta.values())), bagian, LEBAR, UTAMA)
    beku = AMBANG_BEKU[KAJIAN.nama]
    beda = beda_ambang(ambang_periode(semua), beku)
    if beda:
        raise SystemExit('Ambang setara yang dihitung ulang dari bagian A tidak sama dengan ambang beku di protokol:\n  ' + '\n  '.join(beda))
    info = info_kasus(table)
    main = susun_sampel(table, scores, LEBAR, UTAMA)
    results = pd.DataFrame(analisis_pembanding(table, scores, main, info, semua, beku, periode=False))
    output = bagian.berkas('pembanding.csv')
    if output.exists() and not timpa:
        changed = beda_dari_hasil_lama(pd.read_csv(output), results)
        if changed:
            raise SystemExit('Angka yang sudah dilaporkan berubah; hasil lama tidak ditimpa (pakai --timpa bila memang disengaja):\n  ' + '\n  '.join(changed[:20]))
    cases = main[main['jenis'] == KASUS].set_index('kasus_id')
    kolom = list(dict.fromkeys(SKOR_SETARA[KAJIAN.nama] + indikasi.KOLOM_PEMBANDING[KAJIAN.bahaya] + tuple(skor for _, skor, _ in ACUAN[KAJIAN.nama])))
    per_kasus = table.set_index('id')[['nama', 'awal']].join(cases[kolom]).reset_index()
    meta = {'bagian': bagian, 'inventaris': inv, 'kunci': kunci, 'dihitung': sekarang().strftime('%Y-%m-%d %H:%M UTC')}
    results.to_csv(output, index=False, lineterminator='\n')
    per_kasus.to_csv(bagian.berkas('pembanding_kasus.csv'), index=False, lineterminator='\n')
    bagian.berkas('pembanding.md').write_text(markdown_pembanding(results, meta), encoding='utf-8')
    print(f"Tersimpan: {output.name}, {bagian.berkas('pembanding.md').name}, {bagian.berkas('pembanding_kasus.csv').name}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('langkah', choices=('inventaris', 'siklus', 'uji', 'pembanding'))
    parser.add_argument('--bahaya', choices=('longsor', 'banjir'), default='longsor', help='kajian yang dijalankan: longsor (RQ-L4, bawaan) atau banjir (RQ-F)')
    parser.add_argument('--bagian', choices=('a', 'b'), default='a')
    parser.add_argument('--akhir', help='bagian B: tanggal terakhir bulan yang sudah lengkap (YYYY-MM-DD)')
    parser.add_argument('--acak-label', action='store_true', help='uji: kendali negatif saja, tanpa kunci protokol')
    parser.add_argument('--timpa', action='store_true', help='uji dan pembanding: timpa hasil lama walau angkanya berubah')
    args = parser.parse_args()
    pilih_kajian(args.bahaya)
    bagian = bagian_dari(args.bagian, args.akhir)
    if args.langkah == 'inventaris':
        langkah_inventaris(bagian)
    elif args.langkah == 'siklus':
        langkah_siklus(bagian)
    elif args.langkah == 'pembanding':
        langkah_pembanding(bagian, args.timpa)
    else:
        langkah_uji(bagian, args.acak_label, args.timpa)


if __name__ == '__main__':
    main()
