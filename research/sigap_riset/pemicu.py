"""Besaran pemicu longsor dari deret harian hujan dan kelembapan tanah
(PROTOKOL_LONGSOR.md bagian 5), dan aturan pembanding yang dihitung dari deret yang sama.

Hari ke-0 adalah hari rujukan D (tanggal lokal). Jendela hujan tidak saling tumpang:

    p0     hujan hari D
    p12    hujan D-1 dan D-2
    p39    hujan D-3 sampai D-9 (7 hari)
    p1032  hujan D-10 sampai D-32 (23 hari)
    sm3    kelembapan tanah 0–100 cm pada D-3, yaitu sehari sebelum jendela pemicu 3 hari
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

import numpy as np

JANGKAUAN_HARI = 32
# Koefisien susut hujan anteseden efektif BILEWS (lihat bagian BILEWS di bawah).
BILEWS_K = 0.9

# Kandidat model SIGAP-L. Nama kolom fitur: l* = log(1 + hujan mm), sm = sm3 × 10
# (satu satuan = 0,1 m³/m³).
KANDIDAT = {
    'A': ('l0', 'l12'),
    'B': ('l0', 'l12', 'l39', 'l1032'),
    'C': ('l0', 'l12', 'sm'),
    'D': ('l0', 'l12', 'l39', 'l1032', 'sm'),
}
HUJAN_SAJA = ('A', 'B')
DENGAN_LENGAS = ('C', 'D')
KOLOM_FITUR = ('l0', 'l12', 'l39', 'l1032', 'sm')
KOLOM_MENTAH = ('p0', 'p12', 'p39', 'p1032', 'sm3', 'r3', 'ar3')


@dataclass(frozen=True)
class Deret:
    """Deret harian berurutan mulai `mulai`; nilai kosong = nan."""

    mulai: date
    hujan: np.ndarray
    lengas: np.ndarray | None = None

    def indeks(self, d: date) -> int:
        return (d - self.mulai).days


def besaran(deret: Deret, d: date) -> dict | None:
    """Besaran pemicu untuk hari rujukan d; None bila deret tidak menjangkau D-32..D
    atau ada hari hujan yang kosong. sm3 boleh nan (model hujan saja tetap bisa dihitung)."""
    i = deret.indeks(d)
    p = deret.hujan
    if i - JANGKAUAN_HARI < 0 or i >= len(p):
        return None
    window = p[i - JANGKAUAN_HARI : i + 1]
    if not np.isfinite(window).all():
        return None
    p0 = float(p[i])
    p12 = float(p[i - 2 : i].sum())
    p39 = float(p[i - 9 : i - 2].sum())
    p1032 = float(p[i - 32 : i - 9].sum())
    sm3 = float(deret.lengas[i - 3]) if deret.lengas is not None else np.nan
    return {
        'p0': p0,
        'p12': p12,
        'p39': p39,
        'p1032': p1032,
        'sm3': sm3,
        # Hujan 3 hari biasa, dan hujan anteseden efektif 3 hari cara BILEWS (k = 0,9).
        'r3': p0 + p12,
        'ar3': float(p[i] + BILEWS_K * p[i - 1] + BILEWS_K**2 * p[i - 2]),
    }


def tambah_fitur(table):
    """Kolom fitur model dari kolom besaran mentah (DataFrame berkolom p0..sm3)."""
    out = table.copy()
    for raw, name in (('p0', 'l0'), ('p12', 'l12'), ('p39', 'l39'), ('p1032', 'l1032')):
        out[name] = np.log1p(out[raw].astype(float))
    out['sm'] = out['sm3'].astype(float) * 10
    return out


# ---------- BILEWS: ambang hujan operasional Balai Sabo ----------
# Sistem peringatan dini longsor nasional (Hidayat dkk. 2019; Yuniawan dkk. 2022)
# memakai hujan 1 hari dan hujan anteseden efektif 3 hari AR3 = R0 + k·R1 + k²·R2
# dengan k = 0,9. Dua ambang terlampaui = peringatan merah, satu = kuning. Nilai
# ambang per pulau dikutip dari Tabel S1 Faqi, Yuniawan & Sutanto ("existing operational
# thresholds"), dibaca dari pracetaknya (Research Square rs-9938553). Artikelnya terbit
# sebagai Faqi, Yuniawan & Sutanto (2026), Natural Hazards 122, 737,
# doi:10.1007/s11069-026-08513-y; nilai di versi terbit belum dicocokkan ulang.
# Sulawesi dan Papua memakai ambang Jawa. Pulau di luar tabel itu (Bali, Nusa Tenggara,
# Maluku) di sini juga diberi ambang Jawa dan ditandai.
AMBANG_BILEWS = {
    'sumatra': (32.86, 91.29),
    'jawa': (30.0, 64.0),
    'kalimantan': (33.47, 113.87),
    'sulawesi': (30.0, 64.0),
    'papua': (30.0, 64.0),
}
PULAU_PROVINSI = {
    **dict.fromkeys(('11', '12', '13', '14', '15', '16', '17', '18', '19', '21'), 'sumatra'),
    **dict.fromkeys(('31', '32', '33', '34', '35', '36'), 'jawa'),
    **dict.fromkeys(('51', '52', '53'), 'bali_nusa_tenggara'),
    **dict.fromkeys(('61', '62', '63', '64', '65'), 'kalimantan'),
    **dict.fromkeys(('71', '72', '73', '74', '75', '76'), 'sulawesi'),
    **dict.fromkeys(('81', '82'), 'maluku'),
    **dict.fromkeys(('91', '92', '93', '94', '95', '96'), 'papua'),
}


def pulau(prov_kode) -> str | None:
    return PULAU_PROVINSI.get(str(prov_kode)[:2]) if prov_kode is not None else None


def ambang_bilews(nama_pulau: str | None) -> tuple[float, float]:
    return AMBANG_BILEWS.get(nama_pulau, AMBANG_BILEWS['jawa'])


def skor_bilews(p0: float, ar3: float, nama_pulau: str | None) -> int:
    """0 = tidak ada peringatan, 1 = satu ambang terlampaui (kuning), 2 = keduanya (merah)."""
    satu_hari, tiga_hari = ambang_bilews(nama_pulau)
    return int(p0 >= satu_hari) + int(ar3 >= tiga_hari)


# ---------- Aturan SIGAP v0.2 (yang berjalan di aplikasi sebelum model ini) ----------
# Salinan tetap dari recorder/src/lib/rules.json versi v0.2, supaya pembanding ini
# tidak ikut berubah ketika aturan aplikasi diganti. Kategori hujan harian BMKG,
# kelas bahaya InaRISK sepertiga (1 rendah, 2 sedang, 3 tinggi; 0 di luar zona).
V02_BATAS_KELAS = (0.3334, 0.6667)
V02_HUJAN = (('lebat', 50.0), ('sangat_lebat', 100.0), ('ekstrem', 150.0))
V02_MATRIKS = {'lebat': (0, 1, 1), 'sangat_lebat': (1, 1, 2), 'ekstrem': (1, 2, 3)}
V02_AKUMULASI_HARI = 3
V02_AKUMULASI_MM = 100.0


def kelas_bahaya(indeks) -> int:
    """Kelas bahaya dari indeks InaRISK 0–1; 0 bila di luar zona atau tidak ada data."""
    if indeks is None or not np.isfinite(indeks) or indeks <= 0:
        return 0
    if indeks < V02_BATAS_KELAS[0]:
        return 1
    return 2 if indeks < V02_BATAS_KELAS[1] else 3


def level_v02(p0: float, r3: float, kelas: int) -> int:
    """Level indikasi longsor aturan v0.2 untuk satu hari: kategori hujan hari itu ×
    kelas bahaya; akumulasi 3 hari ≥ 100 mm dihitung minimal 'lebat'."""
    kategori = None
    for nama, batas in V02_HUJAN:
        if p0 >= batas:
            kategori = nama
    if kategori is None and r3 >= V02_AKUMULASI_MM:
        kategori = 'lebat'
    if kategori is None or kelas < 1:
        return 0
    return V02_MATRIKS[kategori][kelas - 1]


# ---------- Aturan SIGAP v1 (calon pengganti v0.2 di aplikasi) ----------
# Matriks v0.2 dipertahankan; yang diganti hanya barisnya: bukan lagi kategori hujan
# harian (lebat, sangat lebat, ekstrem), melainkan level pemicu SIGAP-L 1, 2, 3.
V1_MATRIKS = tuple(V02_MATRIKS[nama] for nama, _ in V02_HUJAN)
# Koefisien (hujan hari itu, hujan dua hari sebelumnya) dan ambang tingkat pemicu
# seperti yang berjalan di aplikasi sejak v1.0 (7 Des 2026): salinan tetap dari
# landslideTrigger di recorder/src/lib/rules.json, yaitu model beku yang dibulatkan
# 6 desimal. Dipakai untuk menghitung ulang indikasi dari arsip (sigap_riset/indikasi.py),
# supaya hasilnya tidak ikut berubah bila aturan aplikasi kelak diganti.
V1_KOEFISIEN = (0.46149, 0.380544)
V1_AMBANG = (2.691682, 3.044819, 3.46699)


def level_v1(level_pemicu: int, kelas: int) -> int:
    """Level indikasi longsor aturan v1: level pemicu SIGAP-L (0–3) × kelas bahaya (0–3)."""
    if level_pemicu < 1 or kelas < 1:
        return 0
    return V1_MATRIKS[int(level_pemicu) - 1][kelas - 1]
