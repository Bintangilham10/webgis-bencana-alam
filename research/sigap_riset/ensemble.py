"""Ringkasan ensemble hujan per kab/kota dari arsip perekam (folder `open-meteo-ens/`
di branch `arsip-data`), dipakai sebagai pembanding di PROTOKOL_BANJIR.md bagian 4.

Sekali sehari, pada run pertama setelah 15.00 WIB, perekam menyimpan ringkasan 51 anggota
ensemble ECMWF IFS 0,25° di satu titik tiap kab/kota: untuk tiga tanggal (WIB) mulai hari
perekaman, median, persentil ke-90, dan maksimum hujan harian (mm), serta peluang hujan
mencapai 20, 50, dan 100 mm. Rekaman tanggal D memuat hari D, D+1, dan D+2, jadi untuk
jendela dua hari yang mulai pada D+1 seluruh jendelanya masih prakiraan.

Tidak ada data kejadian yang dibaca di sini.
"""

from __future__ import annotations

import json
import math
from datetime import date
from pathlib import Path

# Besaran yang dipakai sebagai skor: persentil ke-90 hujan harian antaranggota (mm).
KOLOM = 'p90'


def muat(folder: Path, kolom: str = KOLOM) -> dict[tuple[str, date], dict[date, float]]:
    """{(kode kab/kota, tanggal rekam): {tanggal prakiraan: nilai}}.

    Tanggal rekam diambil dari nama berkas (`YYYY/MM/DD.jsonl`, tanggal WIB perekaman).
    Hari tanpa anggota ensemble (nilainya tidak ada) tidak dimuat. Bila satu kab/kota
    punya lebih dari satu baris pada hari yang sama, baris terakhir yang dipakai."""
    data: dict[tuple[str, date], dict[date, float]] = {}
    for file in sorted(folder.glob('*/*/*.jsonl')):
        rekam = date(int(file.parts[-3]), int(file.parts[-2]), int(file.stem))
        for line in file.read_text(encoding='utf-8').splitlines():
            if not line.strip():
                continue
            row = json.loads(line)
            data[(row['kode'], rekam)] = {
                date.fromisoformat(day['date']): float(day[kolom]) for day in row.get('days') or [] if day.get(kolom) is not None
            }
    return data


def nilai_jendela(data: dict, satuan: str, days: list[date], rekam: date) -> float:
    """Nilai tertinggi pada hari-hari `days` menurut rekaman tanggal `rekam`, tertinggi di
    antara kab/kota anggota satuan itu (kode digabung dengan '+'). nan bila tidak ada
    anggota yang rekamannya memuat semua hari itu."""
    best = math.nan
    for kode in satuan.split('+'):
        values = data.get((kode, rekam))
        if values is None or any(day not in values for day in days):
            continue
        top = max(values[day] for day in days)
        if not best >= top:      # juga benar selama best masih nan
            best = top
    return best
