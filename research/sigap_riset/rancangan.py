"""Rancangan kasus–rujukan untuk RQ-L2/L3 (PROTOKOL_LONGSOR.md bagian 3–4).

Satu kasus dibandingkan dengan hari atau tempat lain yang tidak tercatat longsor:

- `kontrol_bulan`: hari lain pada bulan kalender yang sama di lokasi yang sama,
  berselang kelipatan 7 hari dari hari kejadian (rancangan case-crossover
  berstrata waktu). Musim dan lokasinya sama, jadi yang diuji hanya "hari yang mana".
- `kontrol_waktu`: tanggal yang sama pada bulan lain di lokasi yang sama. Untuk data
  uji, bulannya adalah bulan kontrol temporal RQ-L1; untuk data pengembangan dipilih
  dengan cara yang sama.
- `kontrol_prov` dan `kontrol_kab`: titik lain pada hari yang sama (hanya data uji,
  titik kontrol spasial RQ-L1).
"""

from __future__ import annotations

import calendar
import random
import zlib
from datetime import date, timedelta

import pandas as pd

from .waktu import month_index

# Arsip ECMWF IFS di Open-Meteo mulai 2 Januari 2017, dan fitur butuh 32 hari
# sebelumnya. Karena itu data pengembangan mulai 3 Februari 2017, dan bulan rujukan
# untuk kontrol_waktu diambil mulai Maret 2017.
PENGEMBANGAN = (date(2017, 2, 3), date(2021, 12, 31))
RUJUKAN_PENGEMBANGAN = (date(2017, 3, 1), date(2021, 12, 31))
UJI = (date(2022, 1, 1), date(2025, 12, 31))
# Fitur memakai hujan dari hari ke-32 sebelum hari rujukan (pemicu.py).
ANTESEDEN_HARI = 32
# Satu hari cadangan di kedua ujung untuk sensitivitas geser tanggal ±1 hari.
CADANGAN_HARI = 1
SELANG_HARI = (7, 14, 21, 28)
N_BULAN_LAIN = 3
KOLOM = ['kasus_id', 'jenis', 'lat', 'lon', 'tanggal']


def seed_of(text: str) -> int:
    """Seed tetap dari teks, sama dengan 02_produk_resmi.py."""
    return zlib.crc32(text.encode()) & 0x7FFFFFFF


def rujukan_sebulan(d: date) -> list[date]:
    """Hari lain pada bulan kalender yang sama, berselang kelipatan 7 hari dari d."""
    days = [d + timedelta(days=sign * step) for step in SELANG_HARI for sign in (-1, 1)]
    return sorted(x for x in days if (x.year, x.month) == (d.year, d.month))


def tanggal_di_bulan(year: int, month: int, day: int) -> date:
    """Tanggal `day` pada bulan itu; dipotong ke hari terakhir bila bulannya lebih pendek."""
    return date(year, month, min(day, calendar.monthrange(year, month)[1]))


def bulan_lain(d: date, awal: date, akhir: date, k: int, seed_text: str) -> list[tuple[int, int]]:
    """k bulan acak di antara awal dan akhir yang berjarak lebih dari 1 bulan dari bulan d."""
    first, last = month_index(awal.year, awal.month), month_index(akhir.year, akhir.month)
    here = month_index(d.year, d.month)
    pool = [(i // 12, i % 12 + 1) for i in range(first, last + 1) if abs(i - here) > 1]
    return sorted(random.Random(seed_of(seed_text)).sample(pool, min(k, len(pool))))


def himpunan_waktu(cases: pd.DataFrame, bulan_kontrol: dict[str, list[tuple[int, int]]]) -> pd.DataFrame:
    """Kasus beserta rujukan temporalnya. `cases` berkolom id, lat, lon, tanggal;
    `bulan_kontrol` memberi daftar (tahun, bulan) untuk kontrol_waktu tiap kasus."""
    rows = []
    for c in cases.itertuples():
        base = {'kasus_id': c.id, 'lat': c.lat, 'lon': c.lon}
        rows.append({**base, 'jenis': 'kasus', 'tanggal': c.tanggal})
        rows += [{**base, 'jenis': 'kontrol_bulan', 'tanggal': x} for x in rujukan_sebulan(c.tanggal)]
        rows += [
            {**base, 'jenis': 'kontrol_waktu', 'tanggal': tanggal_di_bulan(year, month, c.tanggal.day)}
            for year, month in bulan_kontrol.get(c.id, [])
        ]
    return pd.DataFrame(rows, columns=KOLOM)


def himpunan_ruang(cases: pd.DataFrame, sampel_rq_l1: pd.DataFrame) -> pd.DataFrame:
    """Titik kontrol spasial RQ-L1 (provinsi dan kab/kota) pada hari kejadian kasusnya."""
    dates = cases.set_index('id')['tanggal']
    spatial = sampel_rq_l1[sampel_rq_l1['jenis'].isin(['kontrol_prov', 'kontrol_kab']) & sampel_rq_l1['kasus_id'].isin(dates.index)]
    out = spatial[['kasus_id', 'jenis', 'lat', 'lon']].copy()
    out['tanggal'] = out['kasus_id'].map(dates)
    return out[KOLOM].reset_index(drop=True)


def bulan_kontrol_rq_l1(sampel_rq_l1: pd.DataFrame) -> dict[str, list[tuple[int, int]]]:
    """{kasus_id: [(tahun, bulan), ...]} dari kontrol temporal RQ-L1 (sampel_pvmbg)."""
    temporal = sampel_rq_l1[sampel_rq_l1['jenis'] == 'kontrol_waktu']
    return {
        case_id: sorted(zip(group['tahun'].astype(int), group['bulan'].astype(int)))
        for case_id, group in temporal.groupby('kasus_id')
    }


def jendela(jenis: str, tanggal: date, tanggal_kasus: date) -> tuple[date, date]:
    """Rentang hari cuaca yang dibutuhkan satu baris.

    Kasus dan rujukan sebulan memakai satu rentang yang sama (seluruh bulan kejadian),
    supaya cukup satu permintaan per kasus. Baris lain memakai rentang di sekitar
    tanggalnya sendiri."""
    reach = timedelta(days=ANTESEDEN_HARI + CADANGAN_HARI)
    spare = timedelta(days=CADANGAN_HARI)
    if jenis in ('kasus', 'kontrol_bulan'):
        first = tanggal_kasus.replace(day=1)
        last = tanggal_di_bulan(first.year, first.month, 31)
        return first - reach, last + spare
    return tanggal - reach, tanggal + spare


def dengan_jendela(sets: pd.DataFrame) -> pd.DataFrame:
    """Tambah kolom `mulai` dan `selesai` (rentang cuaca) ke tabel himpunan."""
    case_dates = sets[sets['jenis'] == 'kasus'].set_index('kasus_id')['tanggal']
    windows = [jendela(j, t, case_dates[k]) for j, t, k in zip(sets['jenis'], sets['tanggal'], sets['kasus_id'])]
    out = sets.copy()
    out['mulai'] = [w[0] for w in windows]
    out['selesai'] = [w[1] for w in windows]
    return out
