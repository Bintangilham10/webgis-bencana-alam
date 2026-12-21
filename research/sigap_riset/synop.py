"""Hujan terukur 24 jam dari laporan sinoptik (SYNOP, sandi WMO FM 12) stasiun cuaca BMKG
di arsip perekam (folder `synop/` di branch `arsip-data`), untuk PROTOKOL_HUJAN.md bagian 3.

Laporan jam 00 UTC memuat hujan penakar selama 24 jam yang berakhir saat itu, yaitu dari
07.00 WIB kemarin sampai 07.00 WIB hari pengamatan. "Hari hujan" di sini adalah tanggal
WIB yang memuat 17 dari 24 jam itu: sehari sebelum tanggal pengamatan.

Yang dibaca dari satu laporan hanya hujannya, dengan urutan yang sama seperti pembaca
perekam (recorder/src/lib/synop.js), supaya hasilnya sama:

    kelompok 6RRRtR di seksi 1 dengan tR = 4 (24 jam)   -> RRR mm
    kelompok 7R24R24R24R24 di seksi 3                    -> persepuluh mm
    iR = 3 (stasiun menyatakan tidak ada hujan)          -> 0 mm
    iR = 4 (hujan tidak diukur), atau tidak ada kelompoknya -> kosong

Tidak ada data prakiraan yang dibaca di sini.
"""

from __future__ import annotations

import json
import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pandas as pd

from .paths import ROOT

STASIUN = ROOT.parent / 'server' / 'data' / 'stasiun-cuaca.json'
# tR pada kelompok 6RRRtR: lama periode hujan (jam) yang berakhir pada jam pengamatan.
PERIODE_JAM = {'1': 6, '2': 12, '3': 18, '4': 24, '5': 1, '6': 2, '7': 3, '8': 9, '9': 15}
KOLOM = ['wmo', 'kode', 'stasiun', 'lat', 'lon', 'tanggal_amat', 'hari', 'mm']

_KELOMPOK = re.compile(r'^[\d/]{5}$')
_NOMOR = re.compile(r'^\d{5}$')
_SEKSI_LAUT = re.compile(r'^222[\d/]{2}$')
# Kelompok radiasi di seksi 3 didahului penanda ini dan angkanya bisa menyerupai kelompok
# lain, jadi kelompok sesudah penanda dilewati.
_RADIASI = re.compile(r'^55[45]0[78]$')
_ANGIN_KENCANG = re.compile(r'^00\d{3}$')


def kelompok_hujan(group: str) -> tuple[float, int] | None:
    """(mm, lama periode dalam jam) dari kelompok 6RRRtR; None bila tidak terbaca.
    RRR: 001–988 = mm, 989 = 989 mm atau lebih, 990 = ada hujan tetapi tak terukur
    (dihitung 0), 991–999 = 0,1–0,9 mm."""
    rrr, hours = group[1:4], PERIODE_JAM.get(group[4:5])
    if not rrr.isdigit() or not hours:
        return None
    value = int(rrr)
    if value == 990:
        return 0.0, hours
    return ((value - 990) / 10 if value > 990 else float(value)), hours


def _hujan_seksi_3(group: str) -> float | None:
    """Kelompok 7R24R24R24R24: hujan 24 jam persepuluh mm; 9999 = tak terukur (0)."""
    digits = group[1:]
    if not re.fullmatch(r'\d{4}', digits):
        return None
    return 0.0 if digits == '9999' else int(digits) / 10


def _seksi(group: str) -> int | None:
    if group in ('333', '444', '555'):
        return int(group[0])
    return 2 if _SEKSI_LAUT.match(group) else None


def hujan_24_jam(raw: str) -> float | None:
    """Hujan 24 jam (mm) dari satu laporan jam 00 UTC; None bila stasiun tidak
    melaporkannya atau tidak mengukurnya."""
    tokens = str(raw).split()
    if len(tokens) < 2 or not _NOMOR.match(tokens[0]) or not _KELOMPOK.match(tokens[1]):
        return None
    # Seksi 1 diawali iRixhVV dan Nddff; angin >= 99 satuan menambah satu kelompok 00fff.
    index = 4 if len(tokens) > 3 and tokens[2][3:] == '99' and _ANGIN_KENCANG.match(tokens[3]) else 3
    section, seksi_1, seksi_3 = 1, None, None
    while index < len(tokens):
        group = tokens[index]
        mark = _seksi(group)
        if mark:
            section = mark
        elif section == 3 and _RADIASI.match(group):
            index += 1
        elif _KELOMPOK.match(group):
            if section == 1 and group[0] == '6' and seksi_1 is None:
                seksi_1 = kelompok_hujan(group)
            elif section == 3 and group[0] == '7' and seksi_3 is None:
                seksi_3 = _hujan_seksi_3(group)
        index += 1
    if seksi_1 and seksi_1[1] == 24:
        return seksi_1[0]
    if seksi_3 is not None:
        return seksi_3
    return 0.0 if tokens[1][0] == '3' else None


def muat_stasiun(file: Path = STASIUN) -> dict[str, dict]:
    """Registri stasiun (nomor WMO -> nama, koordinat, kode kab/kota), dari WMO OSCAR/Surface."""
    return {station['wmo']: station for station in json.loads(file.read_text(encoding='utf-8'))}


def muat_hujan_harian(folder: Path, stasiun: dict[str, dict] | None = None) -> pd.DataFrame:
    """Satu baris per stasiun per hari hujan, dari semua laporan jam 00 UTC di folder arsip.

    Laporan lama bisa menyusul koreksi bila berkas sempat gagal diunduh. Pakai waktu
    berkas NOAA terbaru, lalu baris terakhir bila waktunya sama atau keduanya tidak
    tercatat. Stasiun yang tidak ada di registri, dan
    laporan tanpa hujan 24 jam, tidak ikut. Kolom: wmo, kode (kab/kota stasiun), stasiun,
    lat, lon, tanggal_amat (tanggal laporan 00 UTC), hari (hari hujan = sehari
    sebelumnya), mm."""
    stasiun = muat_stasiun() if stasiun is None else stasiun
    last: dict[tuple[str, str], dict] = {}
    for file in sorted(folder.glob('*/*/*.jsonl')):
        for line in file.read_text(encoding='utf-8').splitlines():
            if line.strip():
                row = json.loads(line)
                key = (row['wmo'], row['observed_at'])
                # Perekam menulis waktu UTC berformat ISO tetap (toISOString).
                if (row.get('file_modified_at') or '') >= (last.get(key, {}).get('file_modified_at') or ''):
                    last[key] = row
    rows = []
    for (wmo, observed_at), row in last.items():
        seen = datetime.fromisoformat(observed_at.replace('Z', '+00:00')).astimezone(timezone.utc)
        station = stasiun.get(wmo)
        if seen.hour != 0 or seen.minute != 0 or station is None:
            continue
        mm = hujan_24_jam(row['raw'])
        if mm is None:
            continue
        rows.append({
            'wmo': wmo, 'kode': station['kode'], 'stasiun': station['nama'], 'lat': station['lat'], 'lon': station['lon'],
            'tanggal_amat': seen.date(), 'hari': seen.date() - timedelta(days=1), 'mm': mm,
        })
    table = pd.DataFrame(rows, columns=KOLOM)
    return table.sort_values(['hari', 'wmo'], kind='mergesort').reset_index(drop=True)


def hari_hujan(tanggal_amat: date) -> date:
    """Hari hujan (WIB) untuk laporan 00 UTC pada tanggal itu."""
    return tanggal_amat - timedelta(days=1)
