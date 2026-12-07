"""Verifikasi indikasi hujan lebat SIGAP terhadap hujan terukur di stasiun BMKG (RQ-H).

Pertanyaannya: apakah prakiraan hujan yang direkam saat itu, yang menjadi dasar indikasi
hujan lebat per kab/kota, membedakan hari ketika stasiun BMKG di kab/kota itu mengukur
hujan lebat (>= 50 mm dalam 24 jam) dari hari lain di stasiun yang sama? Dan seberapa
sering indikasinya menyala dibanding hujan lebat yang terukur? Pengamatannya laporan
sinoptik stasiun (sigap_riset/synop.py), prakiraannya arsip indikasi per siklus model
(sigap_riset/indikasi.py). Rancangan, ukuran, dan aturan putusannya ada di
PROTOKOL_HUJAN.md. Langkah `uji` menolak berjalan sebelum protokol dan tabel pengamatan
dikomit tanpa perubahan dan commit itu ada di origin/main.

Jalankan dari root repo:
    research/.venv/Scripts/python research/14_verifikasi_hujan.py amatan
        tabel hujan terukur per stasiun per hari (tidak membaca prakiraan)
    research/.venv/Scripts/python research/14_verifikasi_hujan.py siklus
        hitung ulang level hujan lebat dari hujan terarsip dan cocokkan dengan level
        terarsip (tidak membaca pengamatan)
    research/.venv/Scripts/python research/14_verifikasi_hujan.py uji --acak
        kendali negatif saja: hari pengamatan diacak di dalam tiap stasiun
    research/.venv/Scripts/python research/14_verifikasi_hujan.py uji
        uji yang sebenarnya; menulis results/rq_h_ringkasan.md, .csv, dan rq_h_ambang.json

Bagian B (bulan-bulan sesudah November 2026) memakai langkah yang sama dengan
`--bagian b --akhir 2026-12-31` (tanggal terakhir bulan yang sudah lengkap) dan ambang
calon yang dibekukan bagian A.
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

import numpy as np
import pandas as pd

from sigap_riset import arsip, cews, ensemble, indikasi, longsor, metrik, synop
from sigap_riset.geo import haversine_km
from sigap_riset.paths import DATA, RESULTS, ROOT
from sigap_riset.pemicu import pulau
from sigap_riset.waktu import dasarian

PROTOKOL = ROOT / 'PROTOKOL_HUJAN.md'
FOLDER = DATA / 'prospektif'
# Kejadian: hujan terukur 24 jam mencapai batas "hujan lebat" BMKG, yang juga ambang
# terendah indikasi hujan lebat.
AMBANG_KEJADIAN = 50.0
AMBANG_LAIN = (20.0, 100.0)
# Kategori hujan harian BMKG -> level indikasi 1, 2, 3 (rainLevels di rules.json).
BATAS_LEVEL = (50.0, 100.0, 150.0)
N_ACAK = 200
SEED_ACAK = 20261207
SKOR_UTAMA = 'hujan_maks'
NAMA_SKOR = {
    'hujan_maks': 'Prakiraan hujan tertinggi di titik pantau kab/kota (mm)',
    'hujan_dekat': 'Prakiraan hujan di titik pantau terdekat dari stasiun (mm)',
    'level': 'Level indikasi hujan lebat (0–3)',
    'ens_p90': 'Ensemble ECMWF: persentil ke-90 (mm)',
    'ens_peluang50': 'Ensemble ECMWF: peluang hujan ≥ 50 mm',
    'cews': 'Peringatan hujan BMKG (CEWS)',
}
NAMA_PULAU = {
    'sumatra': 'Sumatra', 'jawa': 'Jawa', 'bali_nusa_tenggara': 'Bali dan Nusa Tenggara', 'kalimantan': 'Kalimantan',
    'sulawesi': 'Sulawesi', 'maluku': 'Maluku', 'papua': 'Papua',
}
UKURAN_KATEGORI = ('pod', 'far', 'pofd', 'csi', 'bias', 'pss')
NAMA_UKURAN = {'pod': 'POD', 'far': 'FAR', 'pofd': 'POFD', 'csi': 'CSI', 'bias': 'bias frekuensi', 'pss': 'PSS'}
CARA_KLASTER = ('hari', 'wmo')
BERKAS_AMATAN, BERKAS_INVENTARIS, BERKAS_AMBANG = 'amatan.csv', 'inventaris.json', 'ambang.json'


@dataclass(frozen=True)
class Terbitan:
    """Siklus model yang dipakai untuk satu hari hujan: jam inisialisasi (UTC) dan urutan
    hari itu di antara tanggal prakiraan siklusnya. Tanggal prakiraan pertama (k = 0)
    adalah hari ketika siklus itu tersedia di Open-Meteo: siklus 00Z sekitar 13.40 WIB
    hari itu, siklus 12Z sekitar 01.40 WIB (median arsip Okt-Des 2026)."""

    jam: int
    k0: int

    @property
    def nama(self) -> str:
        return f'{self.jam:02d}Z+{self.k0}'

    @property
    def jam_sebelum_amatan(self) -> float:
        """Jarak dari saat siklus tersedia sampai periode pengamatan mulai, yaitu pukul
        07.00 WIB pada hari hujan (jam)."""
        return 24 * self.k0 + 7 - (13 + 40 / 60 if self.jam == 0 else 1 + 40 / 60)


UTAMA = Terbitan(0, 1)
TERBITAN = (Terbitan(12, 0), Terbitan(0, 1), Terbitan(12, 1), Terbitan(0, 2), Terbitan(12, 2))


@dataclass(frozen=True)
class Bagian:
    nama: str
    awal: date           # hari hujan pertama
    akhir: date          # hari hujan terakhir
    arsip: str | None    # commit arsip-data yang dipakai; None = yang terbaru saat tabel pengamatan disusun
    stem: str

    def berkas(self, akhiran: str):
        return RESULTS / f'{self.stem}_{akhiran}'


# Bagian A: sejak laporan stasiun mulai direkam (hari hujan 10 Nov 2026) sampai akhir November.
BAGIAN_A = Bagian('A', date(2026, 11, 10), date(2026, 11, 30), '5b0aef1066327b3b3f10d2aa533683b75d41df9d', 'rq_h')
AWAL_B = date(2026, 12, 1)


def bagian_dari(nama: str, akhir: str | None) -> Bagian:
    if nama == 'a':
        return BAGIAN_A
    if not akhir:
        raise SystemExit('Bagian B butuh --akhir YYYY-MM-DD (tanggal terakhir bulan yang sudah lengkap).')
    end = date.fromisoformat(akhir)
    if (end + timedelta(days=1)).day != 1 or end < date(2026, 12, 31):
        raise SystemExit('--akhir harus tanggal terakhir sebuah bulan, paling awal 2026-12-31.')
    return Bagian('B', AWAL_B, end, None, f'{BAGIAN_A.stem}_b')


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


# ---------- pengamatan ----------

def tabel_amatan(folder, bagian: Bagian, stasiun: dict | None = None) -> pd.DataFrame:
    """Hujan terukur per stasiun per hari hujan di periode bagian itu. Hanya laporan
    stasiun yang dibaca."""
    table = synop.muat_hujan_harian(folder, stasiun)
    table = table[(table['hari'] >= bagian.awal) & (table['hari'] <= bagian.akhir)].copy()
    table['tanggal_amat'] = table['tanggal_amat'].astype(str)
    table['hari'] = table['hari'].astype(str)
    return table.reset_index(drop=True)


def ringkas_amatan(table: pd.DataFrame, bagian: Bagian, info: arsip.Arsip) -> dict:
    per_stasiun = table.groupby('wmo').size()
    heavy = table[table['mm'] >= AMBANG_KEJADIAN]
    return {
        'bagian': bagian.nama, 'awal': bagian.awal.isoformat(), 'akhir': bagian.akhir.isoformat(),
        'arsip': {'commit': info.commit, 'waktu': info.waktu},
        'stasiun': int(table['wmo'].nunique()), 'kab_kota': int(table['kode'].nunique()),
        'hari': int(table['hari'].nunique()), 'hari_stasiun': len(table),
        'hari_per_stasiun': {'min': int(per_stasiun.min()), 'median': float(per_stasiun.median()), 'maks': int(per_stasiun.max())} if len(table) else {},
        'kejadian': {f'{batas:g}': int((table['mm'] >= batas).sum()) for batas in sorted((AMBANG_KEJADIAN, *AMBANG_LAIN))},
        'stasiun_dengan_kejadian': int(heavy['wmo'].nunique()), 'hari_dengan_kejadian': int(heavy['hari'].nunique()),
    }


def baca_amatan(bagian: Bagian) -> pd.DataFrame:
    table = pd.read_csv(bagian.berkas(BERKAS_AMATAN), dtype={'wmo': str, 'kode': str})
    table['hari'] = pd.to_datetime(table['hari']).dt.date
    return table


def langkah_amatan(bagian: Bagian) -> None:
    if bagian.nama == 'B' and (sekarang() + timedelta(hours=7)).date() < bagian.akhir + timedelta(days=3):
        raise SystemExit(f'Laporan sampai {bagian.akhir + timedelta(days=1)} belum tentu lengkap. Jalankan pada atau setelah {bagian.akhir + timedelta(days=3)} (WIB).')
    info = salin_arsip('synop', bagian.arsip)
    table = tabel_amatan(arsip.ARCHIVE_DIR / 'synop', bagian)
    meta = ringkas_amatan(table, bagian, info)
    RESULTS.mkdir(parents=True, exist_ok=True)
    table.to_csv(bagian.berkas(BERKAS_AMATAN), index=False, lineterminator='\n')
    bagian.berkas(BERKAS_INVENTARIS).write_text(json.dumps(meta, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f"Arsip {info.commit[:9]} ({info.waktu}). Hari hujan {bagian.awal} s.d. {bagian.akhir}: {meta['hari_stasiun']} hari-stasiun dari {meta['stasiun']} stasiun.")
    print(f"Hujan terukur >= 20/50/100 mm: {meta['kejadian']['20']}/{meta['kejadian']['50']}/{meta['kejadian']['100']} hari-stasiun; "
          f"hujan lebat di {meta['stasiun_dengan_kejadian']} stasiun pada {meta['hari_dengan_kejadian']} hari.")
    print(f'Tersimpan: {bagian.berkas(BERKAS_AMATAN).name}, {bagian.berkas(BERKAS_INVENTARIS).name}')


# ---------- prakiraan per siklus ----------

def level_hujan(mm: float) -> float:
    """Level indikasi hujan lebat dari hujan harian (mm); nan bila hujannya kosong."""
    return float(sum(mm >= batas for batas in BATAS_LEVEL)) if math.isfinite(mm) else math.nan


def titik_terdekat(stasiun: dict[str, dict], by_code: dict[str, list[dict]]) -> dict[str, tuple[str, float]]:
    """Untuk tiap stasiun: (kunci titik pantau terdekat di kab/kotanya, jaraknya dalam km).
    Stasiun yang kab/kotanya tidak punya titik pantau tidak ikut."""
    out = {}
    for wmo, station in stasiun.items():
        jarak = [(float(haversine_km(station['lat'], station['lon'], p['lat'], p['lon'])), p['kunci']) for p in by_code.get(station.get('kode'), [])]
        if jarak:
            km, kunci = min(jarak)
            out[wmo] = (kunci, km)
    return out


def hujan_siklus(cycle: indikasi.Siklus, by_code: dict[str, list[dict]]) -> pd.DataFrame:
    """Satu baris per kab/kota per tanggal prakiraan: hujan harian tertinggi di antara
    semua titik pantaunya (acuan, banjir, longsor) dan level hujan lebatnya, seperti di
    aplikasi (recorder/src/lib/outlook.js). Kosong (nan) bila tidak ada titik yang
    berhujan hari itu."""
    n_past = len(cycle.lalu)
    rows = []
    for kode, points in by_code.items():
        series = [cycle.hujan[p['kunci']] for p in points if p['kunci'] in cycle.hujan]
        for k, day in enumerate(cycle.tanggal):
            values = [float(rain[n_past + k]) for rain in series if math.isfinite(rain[n_past + k])]
            top = max(values) if values else math.nan
            rows.append({'kode': kode, 'tanggal': day, 'k': k, 'hujan_maks': top, 'level': level_hujan(top)})
    return pd.DataFrame(rows)


def level_terarsip(ringkasan) -> dict[str, tuple]:
    """Level hujan lebat per kab/kota yang tersimpan di berkas ringkasan siklus."""
    meta = json.loads(ringkasan.read_text(encoding='utf-8'))
    return {entry['kode']: tuple(entry['hujan']) for entry in meta['wilayah'] if 'hujan' in entry}


def beda_dari_arsip(table: pd.DataFrame, archived: dict[str, tuple]) -> int:
    """Jumlah sel yang level hitung-ulangnya tidak sama dengan level terarsip (None = kosong)."""
    count = 0
    for row in table.itertuples():
        stored = archived.get(row.kode)
        theirs = math.nan if stored is None or stored[row.k] is None else float(stored[row.k])
        count += not (row.level == theirs or (math.isnan(row.level) and math.isnan(theirs)))
    return count


def skor_semua_siklus(folder, dekat: dict[str, tuple[str, float]]) -> tuple[dict, dict, pd.DataFrame]:
    """Prakiraan per siklus 00Z dan 12Z di folder arsip.

    Hasil pertama: {(jam, tanggal prakiraan pertama): {(kode, tanggal): (hujan_maks, level)}}.
    Hasil kedua: {(jam, tanggal prakiraan pertama): {(wmo, tanggal): hujan di titik terdekat}}.
    Hasil ketiga: satu baris per siklus dengan hasil pencocokan terhadap level terarsip."""
    points = indikasi.muat_titik()
    sidik = indikasi.sidik_titik(points)
    by_code = indikasi.titik_per_kode(points)
    scores, near, rows = {}, {}, []
    for file in indikasi.daftar_siklus(folder):
        cycle = indikasi.baca_siklus(file)
        if cycle.jam not in (0, 12):
            continue
        table = hujan_siklus(cycle, by_code)
        key = (cycle.jam, cycle.tanggal[0])
        scores[key] = {(row.kode, row.tanggal): (row.hujan_maks, row.level) for row in table.itertuples()}
        n_past = len(cycle.lalu)
        near[key] = {
            (wmo, day): float(cycle.hujan[kunci][n_past + k])
            for wmo, (kunci, _) in dekat.items() if kunci in cycle.hujan for k, day in enumerate(cycle.tanggal)
        }
        first = table[table['k'] == 0]
        rows.append({
            'init': cycle.init.strftime('%Y-%m-%d %HZ'), 'jam': cycle.jam, 'tanggal_pertama': cycle.tanggal[0], 'aturan': cycle.aturan,
            'titik_hilang': cycle.hilang, 'sel': len(table), 'beda': beda_dari_arsip(table, level_terarsip(file)),
            'sidik_titik_sama': cycle.sidik_titik in (None, sidik),
            'waspada': float((first['level'] >= 1).mean()), 'siaga': float((first['level'] >= 2).mean()),
        })
    return scores, near, pd.DataFrame(rows)


def pastikan_cocok(table: pd.DataFrame) -> None:
    if int(table['beda'].sum()) or not bool(table['sidik_titik_sama'].all()):
        bad = table[(table['beda'] > 0) | ~table['sidik_titik_sama']]
        raise SystemExit('Hitung ulang tidak sama dengan arsip, atau daftar titik pantau berbeda:\n' + bad.to_string(index=False))


def siklus_hilang(table: pd.DataFrame, bagian: Bagian) -> list[str]:
    """Siklus 00Z/12Z yang dipakai salah satu terbitan untuk periode itu tetapi tidak ada di arsip."""
    have = set(zip(table['jam'], table['tanggal_pertama']))
    first = bagian.awal - timedelta(days=max(t.k0 for t in TERBITAN))
    out = []
    for j in range((bagian.akhir - first).days + 1):
        day = first + timedelta(days=j)
        out += [f'{jam:02d}Z {day}' for jam in (0, 12) if (jam, day) not in have]
    return out


def commit_inventaris(bagian: Bagian) -> str | None:
    file = bagian.berkas(BERKAS_INVENTARIS)
    if not file.exists():
        if bagian.arsip:
            return bagian.arsip
        raise SystemExit(f'{file.name} belum ada. Jalankan langkah amatan dulu.')
    commit = json.loads(file.read_text(encoding='utf-8'))['arsip']['commit']
    if bagian.arsip and commit != bagian.arsip:
        raise SystemExit(f'{file.name} disusun dari arsip {commit[:9]}, bukan {bagian.arsip[:9]} yang ditetapkan untuk bagian {bagian.nama}.')
    return commit


def langkah_siklus(bagian: Bagian) -> None:
    info = salin_arsip('sigap-indikasi', commit_inventaris(bagian))
    dekat = titik_terdekat(synop.muat_stasiun(), indikasi.titik_per_kode(indikasi.muat_titik()))
    _, _, table = skor_semua_siklus(arsip.ARCHIVE_DIR / 'sigap-indikasi', dekat)
    FOLDER.mkdir(parents=True, exist_ok=True)
    table.to_csv(FOLDER / f'{bagian.stem}_siklus.csv', index=False, lineterminator='\n')
    print(f'Arsip {info.commit[:9]} ({info.waktu}). Siklus 00Z/12Z: {len(table)} ({table["aturan"].value_counts().to_dict()}).')
    print(f'Sel kab/kota x hari: {int(table["sel"].sum())}; berbeda dari level terarsip: {int(table["beda"].sum())}; '
          f'siklus dengan titik hilang: {int((table["titik_hilang"] > 0).sum())}.')
    print(f'Siklus yang tidak ada: {", ".join(siklus_hilang(table, bagian)) or "tidak ada"}.')
    print(f'Rata-rata kab/kota berlevel >= Waspada pada hari pertama: {table["waspada"].mean():.3f}; >= Siaga: {table["siaga"].mean():.4f}.')
    pastikan_cocok(table)


# ---------- sampel hari-stasiun ----------

def nilai_prakiraan(per_siklus: dict, kunci: str, hari: date, terbitan: Terbitan, geser: tuple[int, ...]):
    """Nilai dari satu siklus untuk hari hujan `hari` (ditambah tiap selang di `geser`);
    None bila siklusnya tidak ada atau ada hari yang tidak dimuatnya."""
    cycle = per_siklus.get((terbitan.jam, hari - timedelta(days=terbitan.k0)))
    if cycle is None:
        return None
    values = [cycle.get((kunci, hari + timedelta(days=j))) for j in geser]
    return None if any(v is None for v in values) else values


def cews_hari(cews_data: tuple[dict, set] | None, kode: str, hari: date) -> float:
    """Level CEWS (0–3) kab/kota itu pada dasarian yang memuat hari itu; nan bila produknya tidak terarsip."""
    if cews_data is None:
        return math.nan
    levels, available = cews_data
    key = dasarian(hari)
    return float(levels.get((kode, *key), 0)) if key in available else math.nan


def tertinggi(values) -> float:
    """Nilai tertinggi; nan bila ada yang kosong."""
    values = [float(v) for v in values]
    return max(values) if values and all(math.isfinite(v) for v in values) else math.nan


def susun_sampel(obs: pd.DataFrame, scores: dict, near: dict, terbitan: Terbitan, ens: dict | None = None, cews_data=None,
                 geser: tuple[int, ...] = (0,)) -> pd.DataFrame:
    """Satu baris per hari-stasiun: hujan terukur dan skor prakiraannya dari satu terbitan.

    `geser` menentukan hari prakiraan yang dibandingkan dengan hari hujan D: (0,) = hari D
    sendiri, (1,) = hari berikutnya, (0, 1) = nilai tertinggi dari keduanya. `ens` berisi
    ringkasan ensemble per besaran: {'p90': ..., 'p50': ...} (lihat sigap_riset/ensemble.py),
    dibaca dari rekaman sehari sebelum hari D."""
    rows = []
    for row in obs.itertuples():
        kab = nilai_prakiraan(scores, row.kode, row.hari, terbitan, geser)
        dekat = nilai_prakiraan(near, row.wmo, row.hari, terbitan, geser)
        days = [row.hari + timedelta(days=j) for j in geser]
        rekam = row.hari - timedelta(days=1)
        rows.append({
            'wmo': row.wmo, 'kode': row.kode, 'hari': row.hari, 'mm': float(row.mm),
            'hujan_maks': tertinggi(v[0] for v in kab) if kab else math.nan,
            'level': tertinggi(v[1] for v in kab) if kab else math.nan,
            'hujan_dekat': tertinggi(dekat) if dekat else math.nan,
            'ens_p90': ensemble.nilai_jendela(ens['p90'], row.kode, days, rekam) if ens else math.nan,
            'ens_peluang50': ensemble.nilai_jendela(ens['p50'], row.kode, days, rekam) if ens else math.nan,
            'cews': cews_hari(cews_data, row.kode, row.hari),
        })
    return pd.DataFrame(rows, columns=['wmo', 'kode', 'hari', 'mm', *NAMA_SKOR])


# ---------- ukuran ----------

def konkordansi_stasiun(sample: pd.DataFrame, skor: str, ambang: float = AMBANG_KEJADIAN) -> pd.Series:
    """Per hari kejadian (hujan terukur >= ambang): peluang skornya lebih tinggi daripada
    skor hari-hari lain di stasiun yang sama yang hujannya di bawah ambang, seri dihitung
    setengah. Rata-ratanya adalah AUC di dalam stasiun."""
    valid = sample[np.isfinite(sample[skor].astype(float))]
    out = {}
    for _, group in valid.groupby('wmo', sort=False):
        event = (group['mm'] >= ambang).to_numpy()
        values = group[skor].to_numpy(float)
        refs = values[~event]
        if len(refs):
            for index, value in zip(group.index[event], values[event]):
                out[index] = metrik.concordance(value, refs)
    return pd.Series(out, dtype=float)


def auc_stasiun(sample: pd.DataFrame, skor: str, ambang: float = AMBANG_KEJADIAN) -> float:
    per = konkordansi_stasiun(sample, skor, ambang)
    return float(per.mean()) if len(per) else math.nan


def auc_gabungan(sample: pd.DataFrame, skor: str, ambang: float = AMBANG_KEJADIAN) -> float:
    """AUC semua hari kejadian terhadap semua hari lain, tanpa memandang stasiun."""
    valid = sample[np.isfinite(sample[skor].astype(float))]
    event = (valid['mm'] >= ambang).to_numpy()
    values = valid[skor].to_numpy(float)
    return float(metrik.pooled_auc(values[event], values[~event])) if event.any() and (~event).any() else math.nan


def kontingensi(sample: pd.DataFrame, skor: str, batas: float, ambang: float = AMBANG_KEJADIAN) -> dict:
    """Tabel kontingensi indikasi (skor >= batas) terhadap kejadian (hujan terukur >= ambang)
    dan ukuran turunannya. a = kena, b = alarm palsu, c = luput, d = benar tidak ada."""
    valid = sample[np.isfinite(sample[skor].astype(float))]
    yes, event = (valid[skor].to_numpy(float) >= batas), (valid['mm'].to_numpy(float) >= ambang)
    a, b, c, d = int((yes & event).sum()), int((yes & ~event).sum()), int((~yes & event).sum()), int((~yes & ~event).sum())

    def bagi(x: float, y: float) -> float:
        return x / y if y else math.nan

    pod, pofd = bagi(a, a + c), bagi(b, b + d)
    return {'a': a, 'b': b, 'c': c, 'd': d, 'pod': pod, 'far': bagi(b, a + b), 'pofd': pofd, 'csi': bagi(a, a + b + c),
            'bias': bagi(a + b, a + c), 'pss': pod - pofd}


def ambang_setara(sample: pd.DataFrame, skor: str = SKOR_UTAMA, ambang: float = AMBANG_KEJADIAN) -> float:
    """Ambang prakiraan yang membuat indikasi menyala sesering kejadian terukur: nilai
    prakiraan terbesar ke-n, dengan n = jumlah hari kejadian. nan bila tidak ada kejadian."""
    valid = sample[np.isfinite(sample[skor].astype(float))]
    n = int((valid['mm'] >= ambang).sum())
    if n == 0:
        return math.nan
    return float(np.sort(valid[skor].to_numpy(float))[::-1][n - 1])


def statistik(sample: pd.DataFrame, calon: float | None = None) -> dict[str, float]:
    """Semua ukuran pada satu sampel, sebagai kamus datar (dipakai juga oleh bootstrap).
    `calon` = ambang calon (mm) pada `hujan_maks`; tanpa itu ukuran calon tidak dihitung."""
    out = {}
    for skor in NAMA_SKOR:
        out[f'auc_stasiun|{skor}'] = auc_stasiun(sample, skor)
        out[f'auc_gabungan|{skor}'] = auc_gabungan(sample, skor)
    for batas in AMBANG_LAIN:
        out[f'auc_stasiun@{batas:g}|{SKOR_UTAMA}'] = auc_stasiun(sample, SKOR_UTAMA, batas)
    aturan = {'berjalan': BATAS_LEVEL[0], **({'calon': calon} if calon is not None else {})}
    for nama, batas in aturan.items():
        table = kontingensi(sample, SKOR_UTAMA, batas)
        out.update({f'{ukuran}|{nama}': table[ukuran] for ukuran in UKURAN_KATEGORI})
    if calon is not None:
        out['selisih_pss'] = out['pss|calon'] - out['pss|berjalan']
        out['selisih_csi'] = out['csi|calon'] - out['csi|berjalan']
    out['ambang_setara'] = ambang_setara(sample)
    return out


def bootstrap(sample: pd.DataFrame, fn, klaster: str, n: int | None = None, seed: int = metrik.BOOTSTRAP_SEED) -> dict[str, tuple[float, float]]:
    """Selang 95% (persentil) tiap ukuran: klaster (semua baris satu hari, atau semua baris
    satu stasiun) diambil ulang bersama, lalu ukurannya dihitung ulang dari awal."""
    groups = [group for _, group in sample.groupby(klaster, sort=True)]
    rng = np.random.default_rng(seed)
    rows = []
    for _ in range(metrik.BOOTSTRAP_N if n is None else n):
        pick = rng.integers(len(groups), size=len(groups))
        rows.append(fn(pd.concat([groups[i] for i in pick], ignore_index=True)))
    frame = pd.DataFrame(rows)
    out = {}
    for name in frame:
        values = frame[name].to_numpy(float)
        values = values[np.isfinite(values)]
        out[name] = (float(np.percentile(values, 2.5)), float(np.percentile(values, 97.5))) if len(values) else (math.nan, math.nan)
    return out


def kendali_negatif(sample: pd.DataFrame, n: int | None = None, seed: int = SEED_ACAK) -> dict:
    """Kendali negatif: hujan terukur diacak antarhari di dalam tiap stasiun, sehingga
    iklim tiap stasiun tetap tetapi hubungan dengan prakiraan hilang. AUC di dalam
    stasiun yang diharapkan 0,5."""
    rng = np.random.default_rng(seed)
    values = []
    for _ in range(N_ACAK if n is None else n):
        shuffled = sample.copy()
        shuffled['mm'] = sample.groupby('wmo')['mm'].transform(lambda s: rng.permutation(s.to_numpy()))
        value = auc_stasiun(shuffled, SKOR_UTAMA)
        if math.isfinite(value):
            values.append(value)
    values = np.array(values, float)
    if len(values) < 2:
        return {'n': int(len(values)), 'rata': math.nan, 'sd': math.nan, 'min': math.nan, 'maks': math.nan, 'lulus': False}
    rata, galat = float(values.mean()), float(values.std(ddof=1) / math.sqrt(len(values)))
    return {'n': int(len(values)), 'rata': rata, 'sd': float(values.std(ddof=1)), 'min': float(values.min()), 'maks': float(values.max()),
            'lulus': bool(abs(rata - 0.5) <= max(0.01, 3 * galat))}


def laju_semua(scores: dict, bagian: Bagian, terbitan: Terbitan) -> dict:
    """Bagian dari semua kab/kota x hari di periode itu yang indikasinya menyala, ada stasiun atau tidak."""
    waspada = siaga = total = 0
    for j in range((bagian.akhir - bagian.awal).days + 1):
        hari = bagian.awal + timedelta(days=j)
        cycle = scores.get((terbitan.jam, hari - timedelta(days=terbitan.k0)), {})
        for (_, day), (_, level) in cycle.items():
            if day == hari and math.isfinite(level):
                total += 1
                waspada += level >= 1
                siaga += level >= 2
    return {'waspada': waspada / total if total else math.nan, 'siaga': siaga / total if total else math.nan, 'n': total}


# ---------- seluruh analisis ----------

KOLOM_HASIL = ['bagian', 'analisis', 'terbitan', 'ukuran', 'skor', 'nilai', 'bawah_hari', 'atas_hari', 'bawah_stasiun', 'atas_stasiun', 'n_kejadian', 'n_hari_stasiun']


def hitung(sample: pd.DataFrame, calon: float | None, n: int | None = None) -> pd.DataFrame:
    """Semua ukuran pada satu sampel beserta selangnya menurut kedua cara klaster.
    Indeks = nama ukuran (mis. 'auc_stasiun|hujan_maks'); kolom nilai, bawah_hari, ..."""
    values = statistik(sample, calon)
    selang = {klaster: bootstrap(sample, lambda s: statistik(s, calon), klaster, n) for klaster in CARA_KLASTER}
    rows = {name: {'nilai': value, 'bawah_hari': selang['hari'][name][0], 'atas_hari': selang['hari'][name][1],
                   'bawah_stasiun': selang['wmo'][name][0], 'atas_stasiun': selang['wmo'][name][1]} for name, value in values.items()}
    return pd.DataFrame.from_dict(rows, orient='index')


def jumlah(sample: pd.DataFrame, skor: str = SKOR_UTAMA, ambang: float = AMBANG_KEJADIAN) -> dict:
    valid = sample[np.isfinite(sample[skor].astype(float))]
    return {'n_kejadian': int((valid['mm'] >= ambang).sum()), 'n_hari_stasiun': len(valid)}


def baris(bagian: str, analisis: str, terbitan: str, nama: str, hasil, n: dict) -> dict:
    ukuran, _, skor = nama.partition('|')
    return {'bagian': bagian, 'analisis': analisis, 'terbitan': terbitan, 'ukuran': ukuran, 'skor': skor, **dict(hasil), **n}


def jumlah_untuk(sample: pd.DataFrame, nama: str) -> dict:
    """Jumlah kejadian dan hari-stasiun yang dipakai satu ukuran: menurut skornya sendiri
    (sebagian skor kosong di sebagian hari) dan ambang kejadiannya."""
    ukuran, _, skor = nama.partition('|')
    ambang = float(ukuran.split('@')[1]) if '@' in ukuran else AMBANG_KEJADIAN
    return jumlah(sample, skor if skor in NAMA_SKOR else SKOR_UTAMA, ambang)


def hipotesis(table: pd.DataFrame, calon_beku: bool) -> dict:
    """HHa: AUC di dalam stasiun prakiraan hujan di atas 0,5. HHb (hanya bila ambang calon
    sudah dibekukan sebelumnya, yaitu bagian B): PSS ambang calon di atas PSS ambang yang
    berjalan. Terdukung hanya bila batas bawah selangnya memenuhi syarat di kedua cara klaster."""
    a = table.loc[f'auc_stasiun|{SKOR_UTAMA}']
    out = {'HHa': bool(a['bawah_hari'] > 0.5 and a['bawah_stasiun'] > 0.5)}
    if calon_beku and 'selisih_pss' in table.index:
        b = table.loc['selisih_pss']
        out['HHb'] = bool(b['bawah_hari'] > 0 and b['bawah_stasiun'] > 0)
    return out


def kelompok(sample: pd.DataFrame, dekat: dict[str, tuple[str, float]]) -> list[tuple[str, pd.Series]]:
    """Subhimpunan hari-stasiun untuk analisis sensitivitas: per pulau bila kejadiannya
    sekurangnya 10, dan stasiun yang titik pantau terdekatnya paling jauh 10 km."""
    islands = sample['kode'].str[:2].map(pulau)
    event = sample['mm'] >= AMBANG_KEJADIAN
    groups = [(f'pulau {NAMA_PULAU.get(island, island)}', islands == island) for island in islands.dropna().unique() if int((event & (islands == island)).sum()) >= 10]
    close = sample['wmo'].map(lambda wmo: wmo in dekat and dekat[wmo][1] <= 10.0)
    return sorted(groups) + [('stasiun dengan titik pantau dalam 10 km', close)]


def analisis(bagian: Bagian, obs: pd.DataFrame, scores: dict, near: dict, dekat: dict, ens: dict | None, cews_data, calon: float | None,
             calon_beku: bool, n: int | None = None) -> tuple[pd.DataFrame, dict, pd.DataFrame]:
    """Semua angka hasil. Hasil: tabel baris hasil, keputusan hipotesis, dan sampel
    hari-stasiun pada terbitan utama. `calon` = ambang calon; `calon_beku` = ambang itu
    dibekukan sebelum data ini dilihat (bagian B)."""
    main = susun_sampel(obs, scores, near, UTAMA, ens, cews_data)
    utama = hitung(main, calon, n)
    keputusan = hipotesis(utama, calon_beku)
    rows = [baris('utama', 'utama', UTAMA.nama, name, utama.loc[name], jumlah_untuk(main, name)) for name in utama.index]

    for terbitan in TERBITAN:
        sample = main if terbitan == UTAMA else susun_sampel(obs, scores, near, terbitan)
        for skor in (SKOR_UTAMA, 'level'):
            name = f'auc_stasiun|{skor}'
            table = utama if terbitan == UTAMA else hitung_satu(sample, name, n)
            rows.append(baris('terbitan', f'{terbitan.jam_sebelum_amatan:+.1f} jam', terbitan.nama, name, table.loc[name], jumlah(sample, skor)))

    def sens(nama: str, sample: pd.DataFrame) -> None:
        for skor in (SKOR_UTAMA, 'level'):
            name = f'auc_stasiun|{skor}'
            rows.append(baris('sensitivitas', nama, UTAMA.nama, name, hitung_satu(sample, name, n).loc[name], jumlah(sample, skor)))

    sens('prakiraan untuk hari berikutnya', susun_sampel(obs, scores, near, UTAMA, geser=(1,)))
    sens('prakiraan tertinggi dari hari itu dan hari berikutnya', susun_sampel(obs, scores, near, UTAMA, geser=(0, 1)))
    for nama, mask in kelompok(main, dekat):
        sens(nama, main[mask.to_numpy()])
    for nama in ('hari', 'wmo'):
        per = konkordansi_stasiun(main, SKOR_UTAMA)
        means, _ = metrik.rata_klaster(per, main.loc[per.index, nama])
        nilai, bawah, atas = metrik.rata_ci(means)
        # Rata-rata per klaster dulu, lalu antarklaster; selangnya dari bootstrap atas klaster itu.
        label = f'bobot sama per hari ({len(means)} hari)' if nama == 'hari' else f'bobot sama per stasiun ({len(means)} stasiun)'
        rows.append({'bagian': 'sensitivitas', 'analisis': label, 'terbitan': UTAMA.nama, 'ukuran': 'auc_stasiun', 'skor': SKOR_UTAMA, 'nilai': nilai,
                     'bawah_hari': bawah, 'atas_hari': atas, 'bawah_stasiun': math.nan, 'atas_stasiun': math.nan, 'n_kejadian': len(per), 'n_hari_stasiun': math.nan})

    semua = laju_semua(scores, bagian, UTAMA)
    for nama in ('waspada', 'siaga'):
        rows.append({'bagian': 'laju', 'analisis': 'semua kab/kota', 'terbitan': UTAMA.nama, 'ukuran': f'laju_{nama}', 'skor': 'level', 'nilai': semua[nama],
                     'n_hari_stasiun': semua['n']})
    negatif = kendali_negatif(main)
    rows.append({'bagian': 'kendali_negatif', 'analisis': f"{negatif['n']} kali acak", 'terbitan': UTAMA.nama, 'ukuran': 'auc_stasiun', 'skor': SKOR_UTAMA,
                 'nilai': negatif['rata'], 'bawah_hari': negatif['min'], 'atas_hari': negatif['maks'], 'n_kejadian': jumlah(main)['n_kejadian'],
                 'n_hari_stasiun': negatif['n']})
    return pd.DataFrame(rows, columns=KOLOM_HASIL), keputusan, main


def hitung_satu(sample: pd.DataFrame, name: str, n: int | None = None) -> pd.DataFrame:
    """Satu ukuran AUC di dalam stasiun beserta selangnya (untuk terbitan lain dan sensitivitas)."""
    ukuran, _, skor = name.partition('|')
    ambang = float(ukuran.split('@')[1]) if '@' in ukuran else AMBANG_KEJADIAN

    def fn(s: pd.DataFrame) -> dict:
        return {name: auc_stasiun(s, skor, ambang)}

    selang = {klaster: bootstrap(sample, fn, klaster, n) if len(sample) else {name: (math.nan, math.nan)} for klaster in CARA_KLASTER}
    return pd.DataFrame.from_dict({name: {'nilai': fn(sample)[name] if len(sample) else math.nan, 'bawah_hari': selang['hari'][name][0], 'atas_hari': selang['hari'][name][1],
                                          'bawah_stasiun': selang['wmo'][name][0], 'atas_stasiun': selang['wmo'][name][1]}}, orient='index')


# ---------- tulisan hasil ----------

def fmt(value, digits: int = 3) -> str:
    return '–' if value is None or (isinstance(value, float) and not np.isfinite(value)) else f'{value:.{digits}f}'


def selang(r, digits: int = 3) -> str:
    return f"{fmt(r['nilai'], digits)} [{fmt(r['bawah_hari'], digits)}, {fmt(r['atas_hari'], digits)}]"


def selang_stasiun(r, digits: int = 3) -> str:
    return f"[{fmt(r['bawah_stasiun'], digits)}, {fmt(r['atas_stasiun'], digits)}]"


def persen(value) -> str:
    return '–' if value is None or not np.isfinite(value) else f'{value * 100:.1f}%'


def putusan(ok: bool) -> str:
    return 'terdukung' if ok else 'tidak terdukung'


def baris_kategori(cari, calon: float | None, calon_beku: bool) -> list[str]:
    """Baris tabel ya/tidak untuk ambang yang berjalan dan ambang calon, dan kalimat ambang setara."""
    aturan = [('berjalan', f'{BATAS_LEVEL[0]:g} mm (aturan yang berjalan, level ≥ Waspada)')]
    if calon is not None:
        aturan.append(('calon', f"{fmt(calon, 1)} mm (ambang calon{'' if calon_beku else ', ditaksir dari data yang sama'})"))
    lines = [f'| {nama} | ' + ' | '.join(selang(cari('utama', ukuran=u, skor=kunci), 2) for u in UKURAN_KATEGORI) + ' |' for kunci, nama in aturan]
    setara = cari('utama', ukuran='ambang_setara')
    catatan = '' if calon_beku else (' Angka inilah yang dibekukan sebagai ambang calon untuk bulan-bulan berikutnya; ukuran ambang calon di tabel di atas ditaksir dari data yang '
                                     'sama, jadi terlalu optimistis dan bukan hasil uji.')
    return lines + ['', f"Ambang prakiraan yang membuat indikasi menyala sesering hujan lebat terukur di periode ini: **{fmt(setara['nilai'], 1)} mm** "
                    f"[{fmt(setara['bawah_hari'], 1)}, {fmt(setara['atas_hari'], 1)}] (klaster stasiun {selang_stasiun(setara, 1)})." + catatan, '']


def baris_sensitivitas(table: pd.DataFrame, cari) -> list[str]:
    """Baris tabel sensitivitas: ambang kejadian lain, lalu tiap analisis pengganti."""
    lines = []
    for batas in AMBANG_LAIN:
        r = cari('utama', ukuran=f'auc_stasiun@{batas:g}', skor=SKOR_UTAMA)
        lines.append(f"| kejadian = hujan terukur ≥ {batas:g} mm | {selang(r)} | {selang_stasiun(r)} | – | {int(r['n_kejadian'])} ({int(r['n_hari_stasiun'])}) |")
    sens = table[table['bagian'] == 'sensitivitas']
    for nama in dict.fromkeys(sens['analisis']):
        part = sens[sens['analisis'] == nama].set_index('skor')
        hujan = part.loc[SKOR_UTAMA]
        level = selang(part.loc['level']) if 'level' in part.index else '–'
        n = f"{int(hujan['n_kejadian'])}" + (f" ({int(hujan['n_hari_stasiun'])})" if np.isfinite(hujan['n_hari_stasiun']) else '')
        lines.append(f"| {nama} | {selang(hujan)} | {selang_stasiun(hujan) if np.isfinite(hujan['bawah_stasiun']) else '–'} | {level} | {n} |")
    return lines


def markdown(table: pd.DataFrame, keputusan: dict, meta: dict) -> str:
    def cari(bagian: str, **kwargs) -> pd.Series:
        part = table[table['bagian'] == bagian]
        for column, value in kwargs.items():
            part = part[part[column] == value]
        return part.iloc[0]

    inv, bag, calon = meta['inventaris'], meta['bagian'], meta['ambang']
    main = cari('utama', ukuran='auc_stasiun', skor=SKOR_UTAMA)
    lines = [
        f"# Hasil RQ-H — indikasi hujan lebat terhadap hujan terukur di stasiun BMKG, bagian {bag.nama} (hari hujan {bag.awal} s.d. {bag.akhir})",
        '',
        f"Dihitung {meta['dihitung']}. Protokol `research/{PROTOKOL.name}` commit `{meta['kunci']['protokol']['commit'][:9]}` ({meta['kunci']['protokol']['waktu']}); "
        f"tabel pengamatan `results/{bag.stem}_amatan.csv` commit `{meta['kunci']['amatan']['commit'][:9]}`. Arsip perekam (branch `arsip-data`) commit "
        f"`{inv['arsip']['commit'][:9]}` ({inv['arsip']['waktu']}).",
        '',
        f"**Pengamatan.** Hujan penakar 24 jam dari laporan sinoptik jam 00 UTC (07.00 WIB hari itu sampai 07.00 WIB keesokan harinya) di {inv['stasiun']} stasiun BMKG, "
        f"masing-masing di kab/kota yang berbeda: {inv['hari_stasiun']} hari-stasiun pada {inv['hari']} hari. Hujan lebat (≥ {AMBANG_KEJADIAN:g} mm) terukur pada "
        f"**{inv['kejadian']['50']} hari-stasiun** ({persen(inv['kejadian']['50'] / inv['hari_stasiun'])}), di {inv['stasiun_dengan_kejadian']} stasiun pada {inv['hari_dengan_kejadian']} hari; "
        f"≥ 20 mm pada {inv['kejadian']['20']}, ≥ 100 mm pada {inv['kejadian']['100']}.",
        '',
        f"**Prakiraan.** {meta['n_siklus']} siklus ECMWF IFS 00Z dan 12Z terarsip; level hujan lebat yang dihitung ulang dari hujan terarsip sama dengan level yang waktu itu "
        f"ditampilkan di {meta['sel_cocok']} dari {meta['sel']} sel kab/kota × hari. Siklus yang tidak ada: {meta['siklus_hilang'] or 'tidak ada'}. Jarak stasiun ke titik pantau "
        f"terdekat di kab/kotanya: median {fmt(meta['jarak']['median'], 1)} km, paling jauh {fmt(meta['jarak']['maks'], 1)} km.",
        '',
        f"**Cara baca.** Hari hujan = tanggal WIB yang memuat 17 dari 24 jam pengamatan. Prakiraannya untuk tanggal itu, dari siklus 00Z yang tersedia sekitar 13.40 WIB sehari "
        f"sebelumnya (`{UTAMA.nama}`, {UTAMA.jam_sebelum_amatan:.0f} jam sebelum periode pengamatan mulai). AUC di dalam stasiun = peluang skor pada hari hujan lebat lebih tinggi daripada "
        f"skor pada hari lain di stasiun yang sama; 0,5 = tidak membedakan. Selang 95% dari bootstrap klaster {metrik.BOOTSTRAP_N} kali; klaster = semua stasiun pada hari yang sama "
        '(kolom pertama) atau semua hari satu stasiun (kolom kedua).',
        '',
        '## Hipotesis yang ditetapkan sebelumnya',
        '',
        '| Hipotesis | Ukuran | n kejadian (hari-stasiun) | Nilai [selang, klaster hari] | Selang, klaster stasiun | Syarat (di kedua cara) | Putusan |',
        '|---|---|---|---|---|---|---|',
        f"| HHa | AUC di dalam stasiun, prakiraan hujan tertinggi kab/kota | {int(main['n_kejadian'])} ({int(main['n_hari_stasiun'])}) | {selang(main)} | {selang_stasiun(main)} | "
        f"batas bawah > 0,5 | {putusan(keputusan['HHa'])} |",
    ]
    if 'HHb' in keputusan:
        d = cari('utama', ukuran='selisih_pss')
        lines.append(f"| HHb | PSS ambang calon {fmt(calon, 1)} mm − PSS ambang 50 mm | {int(d['n_kejadian'])} ({int(d['n_hari_stasiun'])}) | {selang(d)} | {selang_stasiun(d)} | "
                     f"batas bawah > 0 | {putusan(keputusan['HHb'])} |")
    lines += ['', '## Kemampuan membedakan per skor (terbitan utama)', '',
              '| Skor | AUC di dalam stasiun [selang, klaster hari] | Selang, klaster stasiun | AUC gabungan [selang, klaster hari] |', '|---|---|---|---|']
    for skor, nama in NAMA_SKOR.items():
        dalam, gabung = cari('utama', ukuran='auc_stasiun', skor=skor), cari('utama', ukuran='auc_gabungan', skor=skor)
        lines.append(f'| {nama} | {selang(dalam)} | {selang_stasiun(dalam)} | {selang(gabung)} |')
    lines += ['', 'AUC gabungan membandingkan semua hari hujan lebat dengan semua hari lain di semua stasiun, jadi ikut menghitung kemampuan membedakan stasiun basah dari stasiun kering. '
              'Level 0–3 hampir selalu 0, jadi banyak pasangan seri (dihitung setengah). CEWS berlaku per dasarian; ensemble adalah ringkasan 51 anggota ECMWF IFS 0,25° di satu titik per '
              'kab/kota, direkam sekitar pukul 15.00 WIB sehari sebelum hari hujan.', '',
              '## Indikasi sebagai ya/tidak', '',
              f"Kejadian = hujan terukur ≥ {AMBANG_KEJADIAN:g} mm. Indikasi menyala bila prakiraan hujan tertinggi kab/kota mencapai ambangnya. POD = bagian kejadian yang didahului indikasi; "
              'FAR = bagian indikasi yang tidak diikuti kejadian; bias frekuensi = jumlah indikasi dibagi jumlah kejadian (1 = sama sering); PSS = POD − POFD.', '',
              '| Ambang prakiraan | ' + ' | '.join(NAMA_UKURAN[u] for u in UKURAN_KATEGORI) + ' |', '|---|' + '---|' * len(UKURAN_KATEGORI)]
    lines += baris_kategori(cari, calon, meta['calon_beku'])
    laju = table[table['bagian'] == 'laju'].set_index('ukuran')
    lines += [f"Di semua {int(laju.loc['laju_waspada', 'n_hari_stasiun'])} kab/kota × hari periode ini (ada stasiun atau tidak), indikasi berlevel Waspada ke atas pada "
              f"{persen(laju.loc['laju_waspada', 'nilai'])} dan Siaga ke atas pada {persen(laju.loc['laju_siaga', 'nilai'])}.", '',
              '## Menurut waktu terbit', '',
              '| Terbitan | Tersedia sebelum periode pengamatan | AUC di dalam stasiun, prakiraan hujan tertinggi | Selang, klaster stasiun | AUC di dalam stasiun, level | n kejadian |', '|---|---|---|---|---|---|']
    for terbitan in TERBITAN:
        hujan = cari('terbitan', terbitan=terbitan.nama, skor=SKOR_UTAMA)
        level = cari('terbitan', terbitan=terbitan.nama, skor='level')
        mark = ' (utama)' if terbitan == UTAMA else ''
        lines.append(f"| {terbitan.nama}{mark} | {terbitan.jam_sebelum_amatan:+.1f} jam | {selang(hujan)} | {selang_stasiun(hujan)} | {selang(level)} | {int(hujan['n_kejadian'])} |")
    lines += ['', '## Sensitivitas (terbitan utama)', '',
              '| Analisis | AUC di dalam stasiun, prakiraan hujan tertinggi | Selang, klaster stasiun | AUC di dalam stasiun, level | n kejadian (hari-stasiun) |', '|---|---|---|---|---|']
    lines += baris_sensitivitas(table, cari)
    neg = cari('kendali_negatif')
    lines += ['', '## Kendali negatif', '',
              f"Hujan terukur diacak antarhari di dalam tiap stasiun, {int(neg['n_hari_stasiun'])} kali: AUC di dalam stasiun rata-rata {fmt(neg['nilai'])} "
              f"(rentang {fmt(neg['bawah_hari'])}–{fmt(neg['atas_hari'])}). Yang diharapkan 0,5: {'sesuai' if meta['negatif_lulus'] else 'TIDAK sesuai'}.", '',
              '## Batasan', '',
              '- Penakar hujan mengukur satu titik, sedangkan prakiraannya rata-rata sel model 9 km di titik pantau yang berjarak beberapa kilometer sampai puluhan kilometer dari stasiun. '
              'Hujan lebat setempat bisa terjadi di stasiun tanpa terjadi di titik pantau, dan sebaliknya; itu menurunkan semua ukuran di sini.',
              '- Periode pengamatan 07.00–07.00 WIB tidak sama dengan hari kalender prakiraan (00.00–24.00 WIB); tujuh jam terakhirnya jatuh pada hari berikutnya. Baris sensitivitas '
              'memakai prakiraan hari berikutnya dan nilai tertinggi dari kedua hari.',
              f"- Hanya {inv['stasiun']} stasiun yang laporannya sampai ke gerbang pertukaran data internasional, satu per kab/kota; hasilnya berlaku untuk kab/kota berstasiun itu.",
              '- Hujan sangat lebat (≥ 100 mm) terlalu jarang di periode ini untuk menilai level Siaga dan Awas.',
              '']
    return '\n'.join(lines)


KUNCI_BARIS = ['bagian', 'analisis', 'terbitan', 'ukuran', 'skor']
KOLOM_ANGKA = ['nilai', 'bawah_hari', 'atas_hari', 'bawah_stasiun', 'atas_stasiun', 'n_kejadian', 'n_hari_stasiun']


def beda_dari_hasil_lama(old: pd.DataFrame, new: pd.DataFrame) -> list[str]:
    """Baris hasil lama yang tidak terulang persis di hasil baru (kosong = semua terulang)."""
    old, new = (frame.assign(skor=frame['skor'].fillna('')) for frame in (old, new))
    merged = old.merge(new, on=KUNCI_BARIS, how='left', suffixes=('_lama', '_baru'), indicator=True)
    changed = merged['_merge'] == 'left_only'
    for column in KOLOM_ANGKA:
        changed |= ~np.isclose(merged[f'{column}_lama'].astype(float), merged[f'{column}_baru'].astype(float), rtol=0, atol=1e-12, equal_nan=True)
    return [' | '.join(str(v) for v in row) for row in merged.loc[changed, KUNCI_BARIS].itertuples(index=False)]


# ---------- langkah uji ----------

def kunci_uji(bagian: Bagian) -> dict:
    """Commit yang mengunci protokol, tabel pengamatan, catatannya, dan (bagian B) ambang
    calon yang dibekukan bagian A."""
    files = [('protokol', PROTOKOL), ('amatan', bagian.berkas(BERKAS_AMATAN)), ('inventaris', bagian.berkas(BERKAS_INVENTARIS))]
    if bagian.nama == 'B':
        files.append(('ambang', BAGIAN_A.berkas(BERKAS_AMBANG)))
    try:
        return {name: longsor.kunci_berkas(file) for name, file in files}
    except longsor.ProtokolBelumDikunci as error:
        raise SystemExit(f'Uji belum boleh dijalankan: {error}') from error


def pastikan_amatan_sama(obs: pd.DataFrame, again: pd.DataFrame, commit: str) -> None:
    """Berhenti bila tabel pengamatan yang dikomit tidak sama dengan yang disusun ulang dari arsip."""
    if list(again['wmo']) != list(obs['wmo']) or list(again['hari']) != [d.isoformat() for d in obs['hari']] or not np.allclose(again['mm'], obs['mm']):
        raise SystemExit(f'Tabel pengamatan yang dikomit tidak sama dengan yang disusun dari arsip {commit[:9]}. Jalankan ulang langkah amatan dan komit hasilnya dulu.')


def tulis_kendali_negatif(bagian: Bagian, result: dict) -> None:
    target = FOLDER / 'uji_alur'
    target.mkdir(parents=True, exist_ok=True)
    (target / f'{bagian.stem}_kendali_negatif.json').write_text(json.dumps(result, indent=1) + '\n', encoding='utf-8')
    print(f"Kendali negatif ({result['n']} kali acak): AUC di dalam stasiun rata-rata {result['rata']:.4f}, simpangan baku {result['sd']:.4f}, "
          f"rentang {result['min']:.3f}-{result['maks']:.3f}. {'Sesuai (sekitar 0,5).' if result['lulus'] else 'TIDAK sesuai: periksa alurnya sebelum uji.'}")


def bekukan_ambang(bagian: Bagian, results: pd.DataFrame, calon: float, commit_arsip: str) -> None:
    """Tulis ambang calon yang ditaksir dari bagian ini, untuk diuji pada bulan-bulan berikutnya."""
    setara = results[(results['bagian'] == 'utama') & (results['ukuran'] == 'ambang_setara')].iloc[0]
    frozen = {'ambang_mm': calon, 'skor': SKOR_UTAMA, 'terbitan': UTAMA.nama, 'kejadian_mm': AMBANG_KEJADIAN, 'bagian': bagian.nama,
              'selang_hari': [round(float(setara['bawah_hari']), 1), round(float(setara['atas_hari']), 1)],
              'n_kejadian': int(setara['n_kejadian']), 'n_hari_stasiun': int(setara['n_hari_stasiun']), 'arsip': commit_arsip}
    bagian.berkas(BERKAS_AMBANG).write_text(json.dumps(frozen, indent=1) + '\n', encoding='utf-8')


def muat_ensemble(commit: str) -> dict:
    salin_arsip('open-meteo-ens', commit)
    folder = arsip.ARCHIVE_DIR / 'open-meteo-ens'
    return {'p90': ensemble.muat(folder, 'p90'), 'p50': ensemble.muat(folder, 'p50')}


def langkah_uji(bagian: Bagian, acak: bool, timpa: bool) -> None:
    kunci = None if acak else kunci_uji(bagian)
    inv = json.loads(bagian.berkas(BERKAS_INVENTARIS).read_text(encoding='utf-8'))
    commit = commit_inventaris(bagian)
    for folder in ('synop', 'sigap-indikasi', 'bmkg-cews'):
        salin_arsip(folder, commit)
    obs = baca_amatan(bagian)
    pastikan_amatan_sama(obs, tabel_amatan(arsip.ARCHIVE_DIR / 'synop', bagian), commit)
    dekat = titik_terdekat(synop.muat_stasiun(), indikasi.titik_per_kode(indikasi.muat_titik()))
    scores, near, cycles = skor_semua_siklus(arsip.ARCHIVE_DIR / 'sigap-indikasi', dekat)
    pastikan_cocok(cycles)

    if acak:
        tulis_kendali_negatif(bagian, kendali_negatif(susun_sampel(obs, scores, near, UTAMA)))
        return

    calon_beku = bagian.nama == 'B'
    calon = json.loads(BAGIAN_A.berkas(BERKAS_AMBANG).read_text(encoding='utf-8'))['ambang_mm'] if calon_beku else None
    ens = muat_ensemble(commit)
    if not calon_beku:
        # Bagian A: ambang calon ditaksir dari data ini sendiri (ukuran calonnya bukan hasil uji) lalu dibekukan.
        calon = round(ambang_setara(susun_sampel(obs, scores, near, UTAMA)), 1)
        if not math.isfinite(calon):
            raise SystemExit('Tidak ada hari hujan lebat yang punya prakiraan di periode ini, jadi ambang calon tidak bisa ditaksir.')
    results, keputusan, main = analisis(bagian, obs, scores, near, dekat, ens, cews.load_levels(), calon, calon_beku)
    output = bagian.berkas('ringkasan.csv')
    if output.exists() and not timpa:
        changed = beda_dari_hasil_lama(pd.read_csv(output), results)
        if changed:
            raise SystemExit('Angka yang sudah dilaporkan berubah; hasil lama tidak ditimpa (pakai --timpa bila memang disengaja):\n  ' + '\n  '.join(changed[:20]))
    jarak = [dekat[wmo][1] for wmo in obs['wmo'].unique() if wmo in dekat]
    negatif = results[results['bagian'] == 'kendali_negatif'].iloc[0]
    meta = {
        'bagian': bagian, 'inventaris': inv, 'kunci': kunci, 'dihitung': sekarang().strftime('%Y-%m-%d %H:%M UTC'), 'ambang': calon, 'calon_beku': calon_beku,
        'n_siklus': len(cycles), 'sel': int(cycles['sel'].sum()), 'sel_cocok': int(cycles['sel'].sum() - cycles['beda'].sum()),
        'siklus_hilang': ', '.join(siklus_hilang(cycles, bagian)), 'jarak': {'median': float(np.median(jarak)), 'maks': float(np.max(jarak))},
        'negatif_lulus': bool(abs(negatif['nilai'] - 0.5) <= 0.02),
    }
    results.to_csv(output, index=False, lineterminator='\n')
    main.assign(hari=main['hari'].astype(str)).to_csv(bagian.berkas('hari_stasiun.csv'), index=False, lineterminator='\n')
    bagian.berkas('ringkasan.md').write_text(markdown(results, keputusan, meta), encoding='utf-8')
    if not calon_beku:
        bekukan_ambang(bagian, results, calon, inv['arsip']['commit'])
    print('; '.join(f'{name} {putusan(value)}' for name, value in keputusan.items()) + f'. Ambang calon {calon} mm.')
    print(f"Tersimpan: {output.name}, {bagian.berkas('ringkasan.md').name}, {bagian.berkas('hari_stasiun.csv').name}" + ('' if calon_beku else f', {bagian.berkas(BERKAS_AMBANG).name}'))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('langkah', choices=('amatan', 'siklus', 'uji'))
    parser.add_argument('--bagian', choices=('a', 'b'), default='a')
    parser.add_argument('--akhir', help='bagian B: tanggal terakhir bulan yang sudah lengkap (YYYY-MM-DD)')
    parser.add_argument('--acak', action='store_true', help='uji: kendali negatif saja, tanpa kunci protokol')
    parser.add_argument('--timpa', action='store_true', help='uji: timpa hasil lama walau angkanya berubah')
    args = parser.parse_args()
    bagian = bagian_dari(args.bagian, args.akhir)
    if args.langkah == 'amatan':
        langkah_amatan(bagian)
    elif args.langkah == 'siklus':
        langkah_siklus(bagian)
    else:
        langkah_uji(bagian, args.acak, args.timpa)


if __name__ == '__main__':
    main()
