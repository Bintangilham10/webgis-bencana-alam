"""Arsip indikasi SIGAP per siklus model (folder `sigap-indikasi/` di branch `arsip-data`)
dan hitung ulang skor longsor per kab/kota dari hujan yang ikut diarsipkan
(PROTOKOL_LONGSOR_PROSPEKTIF.md bagian 4).

Tiap siklus punya dua berkas: ringkasan `<HH>Z.json` (tanggal, versi aturan, dan level
per kab/kota yang waktu itu ditampilkan) dan `<HH>Z-hujan.jsonl` (hujan harian di tiap
titik pantau: 3 hari lalu + 4 hari prakiraan). Dari hujan itu dihitung, per kab/kota
per hari prakiraan:

    skor_pemicu   skor pemicu SIGAP-L tertinggi di titik pantau longsor kab/kota itu
    hujan_1hari   hujan harian tertinggi di titik yang sama (mm)
    level_v1      level indikasi aturan v1.0 (tingkat pemicu x kelas bahaya)
    level_v02     level indikasi aturan v0.2 (kategori hujan x kelas bahaya)

dengan cara yang sama seperti aplikasi (recorder/src/lib/outlook.js): level kab/kota
adalah level tertinggi dari titik pantau longsornya. Tidak ada data kejadian yang
dibaca di sini.

Dengan `bahaya=BANJIR` hitungan yang sama dilakukan di titik pantau banjir dengan kelas
bahaya banjirnya (PROTOKOL_BANJIR.md bagian 4): `level_v02` menjadi aturan banjir yang
berjalan di aplikasi sampai v1.0 (kategori hujan hari itu x kelas bahaya, tanpa
akumulasi 3 hari) dan `level_v1` calon penggantinya (tingkat pemicu x kelas bahaya),
yang berjalan di aplikasi sejak aturan v1.1.

Sejak versi 1.1 kedua protokol itu (bagian 4.4), dari hujan yang sama ikut dihitung
skor pembanding yang tidak pernah dipakai aplikasi (KOLOM_PEMBANDING):

    hujan_3hari   jumlah hujan hari itu dan dua hari sebelumnya (mm)
    ar3_bilews    hujan anteseden efektif 3 hari cara BILEWS (mm); hanya longsor
    bilews_op     ambang operasional BILEWS yang direkonstruksi pada hujan ini (0/1/2); hanya longsor

Kolom yang sudah ada tidak berubah karenanya.
"""

from __future__ import annotations

import hashlib
import json
import math
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from .paths import ROOT
from .pemicu import BILEWS_K, V1_AMBANG, V1_KOEFISIEN, level_v1, level_v02, pulau, skor_bilews

TITIK = ROOT.parent / 'recorder' / 'data' / 'titik-pantau.json'
ATURAN_V02, ATURAN_V1, ATURAN_V11 = 'v0.2', 'v1.0', 'v1.1'
# Jenis bahaya yang levelnya dihitung dari hujan dan kelas bahaya di titik pantau.
LONGSOR, BANJIR = 'longsor', 'banjir'
# Kolom hitung ulang yang harus sama dengan level terarsip, per jenis bahaya dan versi
# aturan siklusnya. Longsor memakai tingkat pemicu sejak v1.0, banjir sejak v1.1.
KOLOM_ARSIP = {
    LONGSOR: {ATURAN_V02: 'level_v02', ATURAN_V1: 'level_v1', ATURAN_V11: 'level_v1'},
    BANJIR: {ATURAN_V02: 'level_v02', ATURAN_V1: 'level_v02', ATURAN_V11: 'level_v1'},
}
KOLOM_SKOR = ('skor_pemicu', 'hujan_1hari', 'level_v1', 'level_v02', 'level_arsip')
# Skor pembanding per jenis bahaya (protokol versi 1.1, bagian 4.4). Ambang operasional
# BILEWS adalah ambang longsor, jadi tidak dihitung untuk banjir.
KOLOM_PEMBANDING = {
    LONGSOR: ('hujan_3hari', 'ar3_bilews', 'bilews_op'),
    BANJIR: ('hujan_3hari',),
}
# Hujan terarsip berketelitian 0,1 mm. Jumlah dan jumlah berbobotnya dibulatkan ke 0,001 mm
# supaya nilai yang sama tidak terpisah oleh galat pembulatan biner ketika dibandingkan
# dengan ambang.
DESIMAL_MM = 3


@dataclass(frozen=True)
class Pemicu:
    """Koefisien dan ambang pemicu SIGAP-L (hujan hari itu dan dua hari sebelumnya)."""

    koef_hari: float
    koef_dua_hari: float
    ambang: tuple[float, ...]

    def skor(self, p0: float, p12: float) -> float:
        return self.koef_hari * math.log1p(p0) + self.koef_dua_hari * math.log1p(p12)

    def tingkat(self, skor: float) -> int:
        return sum(skor >= batas for batas in self.ambang)


# Pemicu seperti yang berjalan di aplikasi sejak aturan v1.0.
PEMICU_V1 = Pemicu(V1_KOEFISIEN[0], V1_KOEFISIEN[1], V1_AMBANG)


def muat_titik(file: Path = TITIK) -> list[dict]:
    """Titik pantau aplikasi: [{kode, hazard: 'acuan'|'banjir'|'longsor', urutan, kelas, lat, lon}]."""
    return json.loads(file.read_text(encoding='utf-8'))


def sidik_titik(points: list[dict]) -> str:
    """Sidik daftar titik seperti yang dicatat perekam di tiap siklus (sha256 dari JSON
    berkunci terurut tanpa spasi)."""
    return hashlib.sha256(json.dumps(points, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()


def kunci_titik(lat: float, lon: float) -> str:
    return f'{lat:.3f},{lon:.3f}'


@dataclass(frozen=True)
class Siklus:
    init: datetime                     # waktu inisialisasi model, UTC
    aturan: str                        # versi aturan yang berjalan saat siklus direkam
    sidik_titik: str | None
    hilang: int                        # titik tanpa hujan ketika siklus disimpan
    lalu: tuple[date, ...]             # tanggal hujan yang sudah lewat (WIB)
    tanggal: tuple[date, ...]          # tanggal prakiraan (WIB); yang pertama = tanggal inisialisasi
    level_arsip: dict                  # kode -> level longsor per tanggal prakiraan (None = tanpa data)
    hujan: dict                        # kunci titik -> hujan [lalu..., prakiraan...] (mm, nan = kosong)
    level_arsip_banjir: dict = field(default_factory=dict)   # kode -> level banjir per tanggal prakiraan

    @property
    def jam(self) -> int:
        return self.init.hour


def daftar_siklus(folder: Path) -> list[Path]:
    """Berkas ringkasan siklus (`.../YYYY/MM/DD/<HH>Z.json`), urut waktu inisialisasi."""
    return sorted(folder.glob('*/*/*/*Z.json'))


def baca_siklus(ringkasan: Path) -> Siklus:
    meta = json.loads(ringkasan.read_text(encoding='utf-8'))
    lalu = tuple(date.fromisoformat(d) for d in meta.get('past_dates', []))
    tanggal = tuple(date.fromisoformat(d) for d in meta['dates'])
    width = len(lalu) + len(tanggal)
    hujan = {}
    rain_file = ringkasan.with_name(meta.get('hujan_file') or ringkasan.name.replace('.json', '-hujan.jsonl'))
    for line in rain_file.read_text(encoding='utf-8').splitlines():
        if not line.strip():
            continue
        lat, lon, *values = json.loads(line)
        row = np.array([np.nan if v is None else float(v) for v in values], float)
        if len(row) != width:
            raise ValueError(f'{rain_file}: {len(row)} kolom hujan, seharusnya {width}.')
        # Baris yang seluruhnya kosong = titik yang hujannya tidak terambil di siklus itu.
        if np.isfinite(row).any():
            hujan[kunci_titik(lat, lon)] = row
    return Siklus(
        init=datetime.fromisoformat(meta['model_init'].replace('Z', '+00:00')).astimezone(timezone.utc),
        aturan=meta.get('rules_version', ''),
        sidik_titik=(meta.get('titik_pantau') or {}).get('sha256'),
        hilang=int(meta.get('locations_missing', meta.get('locations_failed', 0)) or 0),
        lalu=lalu,
        tanggal=tanggal,
        level_arsip={entry['kode']: tuple(entry['longsor']) for entry in meta['wilayah']},
        hujan=hujan,
        level_arsip_banjir={entry['kode']: tuple(entry['banjir']) for entry in meta['wilayah'] if 'banjir' in entry},
    )


def titik_per_kode(points: list[dict]) -> dict[str, list[dict]]:
    by_code: dict[str, list[dict]] = {}
    for point in points:
        by_code.setdefault(point['kode'], []).append({**point, 'kunci': kunci_titik(point['lat'], point['lon'])})
    return by_code


def _terhitung(values) -> float:
    """Jumlah nilai yang ada, dalam urutan yang diberikan (hari yang kosong dihitung 0,
    seperti di aplikasi)."""
    total = 0.0
    for value in values:
        if math.isfinite(value):
            total += value
    return total


KOLOM_HITUNG = ('skor_pemicu', 'hujan_1hari', 'level_v1', 'level_v02')


def _ada(rain: np.ndarray, i: int) -> float:
    """Hujan pada kolom ke-i; 0 bila kolom itu di luar berkas atau kosong (seperti di aplikasi)."""
    return float(rain[i]) if i >= 0 and math.isfinite(rain[i]) else 0.0


def _nilai_pembanding(rain: np.ndarray, i: int, p0: float, p12: float, bahaya: str, nama_pulau: str | None) -> dict:
    """Skor pembanding satu titik pantau pada kolom hujan ke-i (protokol versi 1.1, bagian 4.4).
    Tidak ada yang dipakai aplikasi, jadi tidak ada level terarsip untuk dicocokkan."""
    out = {'hujan_3hari': round(p0 + p12, DESIMAL_MM)}
    if bahaya == LONGSOR:
        # Hujan anteseden efektif 3 hari BILEWS: AR3 = R0 + k R1 + k^2 R2 dengan k = 0,9,
        # dan ambang operasional per pulau (pemicu.AMBANG_BILEWS): 0, 1, atau 2 ambang terlampaui.
        ar3 = round(p0 + BILEWS_K * _ada(rain, i - 1) + BILEWS_K**2 * _ada(rain, i - 2), DESIMAL_MM)
        out['ar3_bilews'] = ar3
        out['bilews_op'] = skor_bilews(p0, ar3, nama_pulau)
    return out


def _nilai_titik(rain: np.ndarray, i: int, kelas: int, pemicu: Pemicu, bahaya: str = LONGSOR, nama_pulau: str | None = None) -> dict | None:
    """Skor dan level satu titik pantau pada kolom hujan ke-i; None bila hujan hari itu
    kosong. Urutan penjumlahan mengikuti aplikasi (recorder/src/lib/warning-rules.js),
    supaya pembulatan di dekat ambang sama. Untuk banjir, `level_v02` adalah aturan yang
    berjalan di aplikasi (kategori hujan hari itu x kelas bahaya banjir, tanpa akumulasi
    3 hari), dan `level_v1` adalah calon penggantinya (tingkat pemicu x kelas bahaya banjir).
    `nama_pulau` hanya dipakai skor pembanding BILEWS."""
    if not math.isfinite(rain[i]):
        return None
    p0 = float(rain[i])
    p12 = _terhitung(rain[max(0, i - 2) : i][::-1])     # hari sebelumnya, lalu dua hari sebelumnya
    # Akumulasi 3 hari hanya dipakai aturan longsor v0.2.
    r3 = _terhitung(rain[max(0, i - 2) : i + 1]) if bahaya == LONGSOR else 0.0
    score = pemicu.skor(p0, p12)
    return {
        'skor_pemicu': score,
        'hujan_1hari': p0,
        'level_v1': level_v1(pemicu.tingkat(score), kelas),
        'level_v02': level_v02(p0, r3, kelas),
        **_nilai_pembanding(rain, i, p0, p12, bahaya, nama_pulau),
    }


def _nilai_kab(points: list[dict], berzona: bool, hujan: dict, i: int, pemicu: Pemicu, bahaya: str = LONGSOR, nama_pulau: str | None = None) -> dict:
    """Nilai tertinggi dari titik-titik satu kab/kota pada kolom hujan ke-i; nan bila
    tidak ada titiknya yang berhujan hari itu."""
    best = dict.fromkeys(KOLOM_HITUNG + KOLOM_PEMBANDING[bahaya], np.nan)
    for point in points:
        rain = hujan.get(point['kunci'])
        values = None if rain is None else _nilai_titik(rain, i, int(point['kelas']) if berzona else 0, pemicu, bahaya, nama_pulau)
        for name, value in (values or {}).items():
            if not best[name] >= value:      # juga benar selama best[name] masih nan
                best[name] = value
    return best


def _level_terarsip(archived: tuple | None, k: int) -> float:
    """Level terarsip hari prakiraan ke-k; nan bila kab/kota itu tidak ada di arsip atau levelnya `null`."""
    return np.nan if archived is None or archived[k] is None else float(archived[k])


def hitung_siklus(siklus: Siklus, by_code: dict[str, list[dict]], pemicu: Pemicu = PEMICU_V1, bahaya: str = LONGSOR) -> pd.DataFrame:
    """Satu baris per kab/kota per tanggal prakiraan, untuk satu jenis bahaya (bawaan: longsor;
    untuk banjir yang dipakai titik pantau di zona bahaya banjir dan level banjir terarsip).

    Kolom: kode, tanggal, k (urutan tanggal prakiraan, mulai 0), zona (punya titik pantau
    longsor), skor_pemicu, hujan_1hari, level_v1, level_v02, skor pembanding jenis bahaya
    itu (KOLOM_PEMBANDING), level_arsip. Level kosong (nan) berarti hujan tidak tersedia,
    sama seperti `null` di arsip. Kab/kota tanpa titik pantau longsor selalu berlevel 0 di
    aplikasi; skor_pemicu, hujan_1hari, dan skor pembandingnya dihitung dari titik pantau
    lain (acuan dan banjir) supaya tetap punya skor."""
    n_past = len(siklus.lalu)
    arsip = siklus.level_arsip if bahaya == LONGSOR else siklus.level_arsip_banjir
    rows = []
    for kode, points in by_code.items():
        zone = [p for p in points if p['hazard'] == bahaya]
        # Tanpa zona bahaya itu: Normal selama ada titiknya yang berhujan.
        tanpa_zona = 0.0 if any(p['kunci'] in siklus.hujan for p in points) else np.nan
        archived = arsip.get(kode)
        nama_pulau = pulau(kode)
        for k, day in enumerate(siklus.tanggal):
            best = _nilai_kab(zone or points, bool(zone), siklus.hujan, n_past + k, pemicu, bahaya, nama_pulau)
            if not zone:
                best['level_v1'] = best['level_v02'] = tanpa_zona
            rows.append({'kode': kode, 'tanggal': day, 'k': k, 'zona': bool(zone), **best, 'level_arsip': _level_terarsip(archived, k)})
    return pd.DataFrame(rows)


def beda_dari_arsip(siklus: Siklus, table: pd.DataFrame, bahaya: str = LONGSOR) -> pd.DataFrame:
    """Baris yang level hitung-ulangnya (menurut versi aturan siklus itu) tidak sama dengan
    level yang diarsipkan. Kosong = hitung ulang ini persis seperti aplikasi. Kolom yang
    dicocokkan bergantung pada versi aturan siklus itu (KOLOM_ARSIP)."""
    column = KOLOM_ARSIP[bahaya].get(siklus.aturan)
    if column is None:
        raise ValueError(f'Versi aturan tidak dikenal di siklus {siklus.init:%Y-%m-%d %HZ}: {siklus.aturan!r}')
    ours, theirs = table[column], table['level_arsip']
    same = (ours == theirs) | (ours.isna() & theirs.isna())
    return table.loc[~same, ['kode', 'tanggal', 'k', column, 'level_arsip']]


def skor_satuan(table: pd.DataFrame, peta: dict[str, str], kolom: tuple[str, ...] = KOLOM_SKOR) -> pd.DataFrame:
    """Skor per satuan wilayah per tanggal: nilai tertinggi dari kab/kota anggotanya
    (kabupaten dan kota bernama sama digabung, lihat berita.peta_satuan). `kolom` =
    kolom yang dibawa; bawaannya kolom baku, tanpa skor pembanding."""
    out = table.assign(satuan=table['kode'].map(peta))
    return out.groupby(['satuan', 'tanggal'], as_index=False)[list(kolom)].max()
