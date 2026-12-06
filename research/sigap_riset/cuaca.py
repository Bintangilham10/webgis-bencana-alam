"""Sumber hujan dan kelembapan tanah harian untuk RQ-L2/L3 (PROTOKOL_LONGSOR.md bagian 2).

- Arsip ECMWF IFS 9 km lewat Open-Meteo (data utama): hujan harian dan kelembapan
  tanah 0–100 cm per hari lokal, diambil per rentang hari di tiap titik.
- NASA POWER (data pembanding): hujan satelit GPM IMERG 0,1° dan kebasahan zona akar
  MERRA-2, satu deret panjang per sel IMERG, hari menurut UTC.
- Prakiraan lama Open-Meteo: hujan yang diprakirakan 1 dan 2 hari sebelumnya oleh
  ECMWF IFS 0,25°, GFS (NOAA), dan GSM (JMA), untuk uji lead time.

Semua yang diambil disimpan di research/data/longsor/ dan tidak diambil ulang.
"""

from __future__ import annotations

import json
import math
import time
from collections.abc import Callable
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import requests

from .http import USER_AGENT
from .pemicu import Deret

ARSIP_URL = 'https://archive-api.open-meteo.com/v1/archive'
PRAKIRAAN_LAMA_URL = 'https://previous-runs-api.open-meteo.com/v1/forecast'
POWER_URL = 'https://power.larc.nasa.gov/api/temporal/daily/point'

MODEL_UTAMA = 'ecmwf_ifs'
VARIABEL_UTAMA = ('precipitation_sum', 'soil_moisture_0_to_100cm_mean')
MODEL_PRAKIRAAN = ('ecmwf_ifs025', 'gfs_seamless', 'jma_seamless')
LEAD_HARI = (1, 2)
POWER_PARAMETER = ('IMERG_PRECTOT', 'GWETROOT')
POWER_MULAI, POWER_SELESAI = date(2016, 11, 1), date(2025, 12, 31)
POWER_KOSONG = -999.0


def biaya(n_hari: int, n_variabel: int) -> float:
    """Bobot satu lokasi dalam kuota Open-Meteo: (hari / 14) × (variabel / 10), paling
    sedikit 1. Diukur 6 Des 2026 dari header X-RateLimit-Cost."""
    return max(1.0, n_hari / 14 * n_variabel / 10)


def kunci(lat: float, lon: float, mulai: date, selesai: date) -> str:
    return f'{lat:.4f},{lon:.4f},{mulai.isoformat()},{selesai.isoformat()}'


def _angka(values) -> np.ndarray:
    return np.array([np.nan if v is None else v for v in values], float)


class Gudang:
    """Simpanan JSONL: satu baris per kunci, ditambah di akhir berkas tiap kali ada data baru."""

    def __init__(self, path: Path):
        self.path = Path(path)
        self.isi: dict[str, dict] = {}
        if self.path.exists():
            with self.path.open(encoding='utf-8') as f:
                for line in f:
                    if line.strip():
                        record = json.loads(line)
                        self.isi[record['k']] = record

    def __contains__(self, key: str) -> bool:
        return key in self.isi

    def __len__(self) -> int:
        return len(self.isi)

    def tambah(self, records: list[dict]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.path.open('a', encoding='utf-8') as f:
            for record in records:
                f.write(json.dumps(record, ensure_ascii=False) + '\n')
                self.isi[record['k']] = record

    def deret(self, key: str) -> Deret | None:
        record = self.isi.get(key)
        if record is None:
            return None
        return Deret(date.fromisoformat(record['mulai']), _angka(record['p']), _angka(record['sm']) if 'sm' in record else None)


# ---------- Open-Meteo: arsip ECMWF IFS ----------

def url_arsip(windows: list[dict]) -> str:
    """Satu permintaan untuk beberapa (lat, lon, mulai, selesai); tiap lokasi boleh
    punya rentang tanggal sendiri, dan hari dihitung menurut zona waktu setempat."""
    def join(values):
        return ','.join(str(v) for v in values)

    return (
        f'{ARSIP_URL}?latitude={join(round(w["lat"], 4) for w in windows)}'
        f'&longitude={join(round(w["lon"], 4) for w in windows)}'
        f'&start_date={join(w["mulai"].isoformat() for w in windows)}'
        f'&end_date={join(w["selesai"].isoformat() for w in windows)}'
        f'&daily={",".join(VARIABEL_UTAMA)}&models={MODEL_UTAMA}&timezone=auto'
    )


def baca_arsip(payload, windows: list[dict], diambil: str) -> list[dict]:
    """Balasan arsip → satu catatan per rentang. Menolak balasan yang jumlah lokasi
    atau tanggalnya tidak cocok dengan yang diminta."""
    locations = payload if isinstance(payload, list) else [payload]
    if len(locations) != len(windows):
        raise ValueError(f'Open-Meteo membalas {len(locations)} lokasi untuk {len(windows)} permintaan')
    records = []
    for loc, w in zip(locations, windows):
        days = loc['daily']['time']
        n = (w['selesai'] - w['mulai']).days + 1
        if len(days) != n or days[0] != w['mulai'].isoformat() or days[-1] != w['selesai'].isoformat():
            raise ValueError(f'Rentang tanggal balasan tidak cocok untuk {kunci(w["lat"], w["lon"], w["mulai"], w["selesai"])}')
        records.append({
            'k': kunci(w['lat'], w['lon'], w['mulai'], w['selesai']),
            'mulai': w['mulai'].isoformat(),
            'selesai': w['selesai'].isoformat(),
            'glat': loc.get('latitude'),
            'glon': loc.get('longitude'),
            'elev': loc.get('elevation'),
            'zona': loc.get('timezone'),
            'p': loc['daily'][VARIABEL_UTAMA[0]],
            'sm': loc['daily'][VARIABEL_UTAMA[1]],
            'diambil': diambil,
        })
    return records


def alasan_429(text: str) -> str:
    """'menit', 'jam', atau 'hari' dari pesan batas kuota Open-Meteo."""
    lowered = text.lower()
    if 'daily' in lowered:
        return 'hari'
    if 'hourly' in lowered:
        return 'jam'
    return 'menit'


def unduh_arsip(
    windows: list[dict],
    gudang: Gudang,
    anggaran: float,
    per_permintaan: int = 40,
    per_menit: float = 450,
    log: Callable[[str], None] = print,
    ambil: Callable[[str], requests.Response] | None = None,
    tidur: Callable[[float], None] = time.sleep,
) -> dict:
    """Ambil rentang yang belum ada di gudang sampai anggaran kuota habis.

    Kuota gratis Open-Meteo: 600 per menit, 5.000 per jam, 10.000 per hari. Laju
    dijaga di bawah `per_menit`; bila batas jam atau hari tercapai, fungsi berhenti
    dengan rapi dan bisa dilanjutkan nanti."""
    session = requests.Session()
    session.headers['User-Agent'] = USER_AGENT
    ambil = ambil or (lambda url: session.get(url, timeout=120))
    pending, seen = [], set()
    for w in windows:
        key = kunci(w['lat'], w['lon'], w['mulai'], w['selesai'])
        if key not in gudang and key not in seen:
            seen.add(key)
            pending.append(w)
    stat = {'perlu': len(pending), 'tersimpan': 0, 'biaya': 0.0, 'berhenti': 'selesai'}
    position = 0
    while position < len(pending):
        batch = pending[position : position + per_permintaan]
        cost = sum(biaya((w['selesai'] - w['mulai']).days + 1, len(VARIABEL_UTAMA)) for w in batch)
        if stat['biaya'] + cost > anggaran:
            stat['berhenti'] = 'anggaran'
            break
        response = None
        for attempt in range(4):
            try:
                response = ambil(url_arsip(batch))
            except requests.RequestException as error:
                log(f'  jaringan: {error}; coba lagi')
                tidur(15 * (attempt + 1))
                continue
            if response.status_code == 429:
                reason = alasan_429(response.text)
                if reason != 'menit':
                    stat['berhenti'] = f'batas kuota per {reason}'
                    return stat
                tidur(65)
                continue
            if response.status_code >= 500:
                tidur(20 * (attempt + 1))
                continue
            break
        if response is None or response.status_code != 200:
            stat['berhenti'] = f'gagal (HTTP {getattr(response, "status_code", "-")})'
            return stat
        gudang.tambah(baca_arsip(response.json(), batch, datetime.now(timezone.utc).isoformat(timespec='seconds')))
        stat['tersimpan'] += len(batch)
        stat['biaya'] += cost
        position += len(batch)
        if stat['tersimpan'] % (per_permintaan * 10) < per_permintaan:
            log(f'  {stat["tersimpan"]}/{stat["perlu"]} rentang; kuota terpakai {stat["biaya"]:.0f}')
        tidur(cost / per_menit * 60)
    return stat


# ---------- NASA POWER: IMERG + MERRA-2 ----------

def sel_imerg(lat: float, lon: float) -> tuple[float, float]:
    """Titik tengah sel IMERG 0,1° yang memuat titik. POWER memberi nilai IMERG yang
    sama untuk semua titik di dalam satu sel (diperiksa 6 Des 2026)."""
    return (round(math.floor(lat * 10 + 1e-9) / 10 + 0.05, 2), round(math.floor(lon * 10 + 1e-9) / 10 + 0.05, 2))


def url_power(lat: float, lon: float) -> str:
    return (
        f'{POWER_URL}?parameters={",".join(POWER_PARAMETER)}&community=AG&longitude={lon}&latitude={lat}'
        f'&start={POWER_MULAI:%Y%m%d}&end={POWER_SELESAI:%Y%m%d}&format=JSON&time-standard=UTC'
    )


def baca_power(payload: dict) -> dict[str, np.ndarray]:
    """Balasan POWER → deret harian per parameter (nan untuk nilai kosong −999)."""
    n = (POWER_SELESAI - POWER_MULAI).days + 1
    out = {}
    for name in POWER_PARAMETER:
        values = payload['properties']['parameter'][name]
        series = np.full(n, np.nan, np.float32)
        for day, value in values.items():
            i = (date(int(day[:4]), int(day[4:6]), int(day[6:8])) - POWER_MULAI).days
            if 0 <= i < n and value != POWER_KOSONG:
                series[i] = value
        out[name] = series
    return out


class GudangPower:
    """Satu berkas .npz per sel IMERG."""

    def __init__(self, folder: Path):
        self.folder = Path(folder)

    def berkas(self, lat: float, lon: float) -> Path:
        return self.folder / f'{lat:.2f}_{lon:.2f}.npz'

    def ada(self, lat: float, lon: float) -> bool:
        return self.berkas(lat, lon).exists()

    def simpan(self, lat: float, lon: float, series: dict[str, np.ndarray]) -> None:
        self.folder.mkdir(parents=True, exist_ok=True)
        np.savez_compressed(self.berkas(lat, lon), **series)

    def deret(self, lat: float, lon: float) -> Deret | None:
        file = self.berkas(lat, lon)
        if not file.exists():
            return None
        with np.load(file) as data:
            return Deret(POWER_MULAI, data['IMERG_PRECTOT'].astype(float), data['GWETROOT'].astype(float))


def unduh_power(
    cells: list[tuple[float, float]],
    gudang: GudangPower,
    jeda_s: float = 1.0,
    batas: int | None = None,
    log: Callable[[str], None] = print,
) -> dict:
    session = requests.Session()
    session.headers['User-Agent'] = USER_AGENT
    pending = [c for c in dict.fromkeys(cells) if not gudang.ada(*c)]
    if batas is not None:
        pending = pending[:batas]
    stat = {'perlu': len(pending), 'tersimpan': 0, 'berhenti': 'selesai'}
    for lat, lon in pending:
        payload = None
        for attempt in range(5):
            try:
                response = session.get(url_power(lat, lon), timeout=120)
            except requests.RequestException as error:
                log(f'  jaringan: {error}; coba lagi')
                time.sleep(15 * (attempt + 1))
                continue
            if response.status_code == 200:
                payload = response.json()
                break
            time.sleep(30 * (attempt + 1))
        if payload is None:
            stat['berhenti'] = f'gagal di sel {lat},{lon}'
            return stat
        gudang.simpan(lat, lon, baca_power(payload))
        stat['tersimpan'] += 1
        if stat['tersimpan'] % 100 == 0:
            log(f'  {stat["tersimpan"]}/{stat["perlu"]} sel')
        time.sleep(jeda_s)
    return stat


# ---------- Open-Meteo: prakiraan dari run sebelumnya ----------

def url_prakiraan(lat: float, lon: float, mulai: date, selesai: date) -> str:
    variables = ','.join(f'precipitation_previous_day{lead}' for lead in LEAD_HARI)
    return (
        f'{PRAKIRAAN_LAMA_URL}?latitude={round(lat, 4)}&longitude={round(lon, 4)}'
        f'&start_date={mulai.isoformat()}&end_date={selesai.isoformat()}'
        f'&hourly={variables}&models={",".join(MODEL_PRAKIRAAN)}&timezone=auto'
    )


def baca_prakiraan(payload: dict, lat: float, lon: float, mulai: date, selesai: date, diambil: str) -> dict:
    """Hujan per jam dari run 1 dan 2 hari sebelumnya → jumlah per hari lokal.
    Hari yang tidak lengkap 24 jam dikosongkan (None)."""
    hourly = payload['hourly']
    days = [t[:10] for t in hourly['time']]
    n = (selesai - mulai).days + 1
    record = {'k': kunci(lat, lon, mulai, selesai), 'mulai': mulai.isoformat(), 'selesai': selesai.isoformat(), 'diambil': diambil}
    for model in MODEL_PRAKIRAAN:
        for lead in LEAD_HARI:
            values = hourly.get(f'precipitation_previous_day{lead}_{model}')
            totals: list[float | None] = [None] * n
            if values is not None:
                sums: dict[str, list] = {}
                for day, value in zip(days, values):
                    sums.setdefault(day, []).append(value)
                for day, items in sums.items():
                    i = (date.fromisoformat(day) - mulai).days
                    if 0 <= i < n and len(items) == 24 and all(v is not None for v in items):
                        totals[i] = round(float(sum(items)), 2)
            record[f'{model}|{lead}'] = totals
    return record


def deret_prakiraan(record: dict, model: str, lead: int) -> Deret:
    return Deret(date.fromisoformat(record['mulai']), _angka(record[f'{model}|{lead}']))


def hari_berurutan(mulai: date, n: int) -> list[date]:
    return [mulai + timedelta(days=i) for i in range(n)]
