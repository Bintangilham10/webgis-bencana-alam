"""Bagian bersama skrip 03–05 (RQ-L2/L3): lokasi berkas, penyusunan himpunan
kasus–rujukan, tabel fitur dari simpanan cuaca, dan kunci protokol."""

from __future__ import annotations

import hashlib
import json
import subprocess
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

from . import rancangan
from .cuaca import Gudang, GudangPower, kunci, sel_imerg
from .paths import DATA, RESULTS, ROOT
from .pemicu import KOLOM_MENTAH, besaran, tambah_fitur

FOLDER = DATA / 'longsor'
HIMPUNAN = FOLDER / 'himpunan.parquet'
GUDANG_IFS = FOLDER / 'ifs_jendela.jsonl'
GUDANG_POWER = FOLDER / 'power'
GUDANG_PRAKIRAAN = FOLDER / 'prakiraan_jendela.jsonl'
KELAS_BAHAYA = FOLDER / 'kelas_bahaya.parquet'
KASUS_GEMPA = FOLDER / 'kasus_gempa.csv'
MODEL_BEKU = RESULTS / 'longsor_model.json'
PROTOKOL = ROOT / 'PROTOKOL_LONGSOR.md'

KONTROL_WAKTU = ('kontrol_bulan', 'kontrol_waktu')
KONTROL_RUANG = ('kontrol_prov', 'kontrol_kab')
# Prakiraan lama ECMWF IFS 0,25° di Open-Meteo baru lengkap sejak awal Februari 2024.
PRAKIRAAN_SEJAK = date(2024, 2, 1)


def jendela_prakiraan(tanggal_kasus: date) -> tuple[date, date]:
    """Rentang hari prakiraan lama untuk satu kasus: seluruh bulan kejadian, ditambah
    tiga hari sebelumnya (hujan D-1 dan D-2 untuk rujukan di awal bulan) dan sehari sesudahnya."""
    first = tanggal_kasus.replace(day=1)
    return first - timedelta(days=3), rancangan.tanggal_di_bulan(first.year, first.month, 31) + timedelta(days=1)


def muat_kasus() -> pd.DataFrame:
    """Inventaris kejadian di daratan, dengan tanggal sebagai `date`."""
    inventory = pd.read_parquet(DATA / 'inventaris.parquet')
    inventory['tanggal'] = pd.to_datetime(inventory['tanggal']).dt.date
    return inventory[inventory['di_daratan']].reset_index(drop=True)


def di_antara(cases: pd.DataFrame, rentang: tuple[date, date]) -> pd.DataFrame:
    return cases[cases['tanggal'].map(lambda d: rentang[0] <= d <= rentang[1])]


def susun_himpunan(cases: pd.DataFrame, sampel_rq_l1: pd.DataFrame) -> pd.DataFrame:
    """Semua baris kasus dan rujukan untuk data pengembangan dan data uji.

    Pengembangan: kasus berpresisi tanggal harian 3 Feb 2017–2021 dengan rujukan
    sebulan dan tiga bulan lain. Uji: semua kasus 2022–2025 dengan rujukan sebulan, bulan
    kontrol temporal RQ-L1, dan titik kontrol spasial RQ-L1."""
    dev = di_antara(cases, rancangan.PENGEMBANGAN)
    dev = dev[dev['presisi_tanggal'] == 'hari']
    months_dev = {
        c.id: rancangan.bulan_lain(c.tanggal, *rancangan.RUJUKAN_PENGEMBANGAN, rancangan.N_BULAN_LAIN, f'{c.id}|bulan-lain')
        for c in dev.itertuples()
    }
    sets_dev = rancangan.himpunan_waktu(dev, months_dev)
    sets_dev['himpunan'] = 'pengembangan'

    test = di_antara(cases, rancangan.UJI)
    sets_test = pd.concat(
        [rancangan.himpunan_waktu(test, rancangan.bulan_kontrol_rq_l1(sampel_rq_l1)), rancangan.himpunan_ruang(test, sampel_rq_l1)],
        ignore_index=True,
    )
    sets_test['himpunan'] = 'uji'
    return pd.concat([rancangan.dengan_jendela(sets_dev), rancangan.dengan_jendela(sets_test)], ignore_index=True)


def klaster_kasus(cases: pd.DataFrame) -> pd.Series:
    """Penanda klaster tiap kasus: kab/kota dan tanggal kejadian. Beberapa longsor pada
    hari dan kab/kota yang sama berasal dari hujan yang sama dan tidak saling bebas,
    jadi diambil ulang bersama saat menghitung selang kepercayaan."""
    return pd.Series((cases['kab_kode'].astype(str) + '|' + cases['tanggal'].astype(str)).to_numpy(), index=cases['id'].to_numpy())


def klaster_dari(table: pd.DataFrame, index) -> np.ndarray | None:
    """Penanda klaster untuk kasus di `index`, dari kolom `klaster` tabel (bila ada)."""
    if 'klaster' not in table:
        return None
    return table.drop_duplicates('kasus_id').set_index('kasus_id')['klaster'].reindex(index).to_numpy()


def muat_himpunan() -> pd.DataFrame:
    sets = pd.read_parquet(HIMPUNAN)
    for column in ('tanggal', 'mulai', 'selesai'):
        sets[column] = pd.to_datetime(sets[column]).dt.date
    return sets


def jendela_unik(sets: pd.DataFrame) -> list[dict]:
    """Rentang cuaca unik (lat, lon, mulai, selesai) dalam urutan baris."""
    seen, out = set(), []
    for lat, lon, start, end in zip(sets['lat'], sets['lon'], sets['mulai'], sets['selesai']):
        key = kunci(lat, lon, start, end)
        if key not in seen:
            seen.add(key)
            out.append({'lat': lat, 'lon': lon, 'mulai': start, 'selesai': end})
    return out


def _fitur(sets: pd.DataFrame, deret_baris, geser: int) -> pd.DataFrame:
    empty = dict.fromkeys(KOLOM_MENTAH, np.nan)
    rows = []
    for row in sets.itertuples():
        series = deret_baris(row)
        rows.append((besaran(series, row.tanggal + timedelta(days=geser)) if series is not None else None) or empty)
    return tambah_fitur(pd.concat([sets.reset_index(drop=True), pd.DataFrame(rows)], axis=1))


def fitur_ifs(sets: pd.DataFrame, gudang: Gudang, geser: int = 0) -> pd.DataFrame:
    """Besaran pemicu dan fitur model tiap baris dari arsip ECMWF IFS. `geser`
    memindahkan hari rujukan semua baris (untuk sensitivitas tanggal)."""
    cache: dict[str, object] = {}

    def deret_baris(row):
        key = kunci(row.lat, row.lon, row.mulai, row.selesai)
        if key not in cache:
            cache[key] = gudang.deret(key)
        return cache[key]

    return _fitur(sets, deret_baris, geser)


def fitur_imerg(sets: pd.DataFrame, gudang: GudangPower, geser: int = 0) -> pd.DataFrame:
    """Sama dengan fitur_ifs, dari hujan IMERG dan kebasahan zona akar MERRA-2.
    Hari IMERG dihitung menurut UTC; tanggal lokal D dipasangkan dengan hari UTC D."""
    cache: dict[tuple, object] = {}

    def deret_baris(row):
        cell = sel_imerg(row.lat, row.lon)
        if cell not in cache:
            cache[cell] = gudang.deret(*cell)
        return cache[cell]

    return _fitur(sets, deret_baris, geser)


def sel_power(sets: pd.DataFrame) -> list[tuple[float, float]]:
    return list(dict.fromkeys(sel_imerg(lat, lon) for lat, lon in zip(sets['lat'], sets['lon'])))


def kurang_unduh(sets: pd.DataFrame, sumber: tuple[str, ...]) -> dict[str, tuple[int, int]]:
    """{sumber: (terunduh, perlu)} untuk sumber yang simpanannya belum lengkap bagi baris `sets`.
    Yang diperiksa adalah ada tidaknya unduhan, bukan ada tidaknya nilai di dalamnya."""
    missing = {}
    if 'ifs' in sumber:
        gudang = Gudang(GUDANG_IFS)
        windows = jendela_unik(sets)
        done = sum(kunci(w['lat'], w['lon'], w['mulai'], w['selesai']) in gudang for w in windows)
        if done < len(windows):
            missing['ifs'] = (done, len(windows))
    if 'imerg' in sumber:
        power = GudangPower(GUDANG_POWER)
        cells = sel_power(sets)
        done = sum(power.ada(*c) for c in cells)
        if done < len(cells):
            missing['imerg'] = (done, len(cells))
    return missing


def pastikan_terunduh(sets: pd.DataFrame, sumber: tuple[str, ...]) -> None:
    """Berhenti bila ada unduhan yang belum lengkap. Pengembangan dan uji tidak boleh
    berjalan pada data yang baru sebagian, karena hasilnya akan berubah saat sisanya datang."""
    missing = kurang_unduh(sets, sumber)
    if missing:
        detail = '; '.join(f'{name} {done}/{total}' for name, (done, total) in missing.items())
        raise SystemExit(f'Data cuaca belum lengkap ({detail}). Lanjutkan dulu dengan 03_cuaca_longsor.py (lihat `status`).')


# ---------- Kunci protokol ----------

class ProtokolBelumDikunci(RuntimeError):
    pass


def _git(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(['git', *args], cwd=ROOT.parent, capture_output=True, text=True)


def kunci_berkas(berkas: Path) -> dict:
    """Commit dan waktu commit sebuah berkas, bila berkas itu sudah dikomit tanpa perubahan
    dan commit itu sudah ada di origin/main. Selain itu: galat. Dipakai untuk protokol
    dan untuk berkas lain yang harus beku sebelum uji (mis. daftar kejadian RQ-L4)."""
    relative = berkas.relative_to(ROOT.parent).as_posix()
    if not berkas.exists():
        raise ProtokolBelumDikunci(f'{relative} belum ada.')
    if _git('status', '--porcelain', '--', relative).stdout.strip():
        raise ProtokolBelumDikunci(f'{relative} berubah atau belum dikomit. Komit dan push dulu.')
    commit = _git('log', '-1', '--format=%H', '--', relative).stdout.strip()
    if not commit:
        raise ProtokolBelumDikunci(f'{relative} belum pernah dikomit.')
    if _git('merge-base', '--is-ancestor', commit, 'origin/main').returncode != 0:
        raise ProtokolBelumDikunci(f'Commit {commit[:9]} yang memuat {relative} belum ada di origin/main. Push dulu.')
    return {
        'commit': commit,
        'waktu': _git('show', '-s', '--format=%cI', commit).stdout.strip(),
        'sha256': hashlib.sha256(berkas.read_bytes()).hexdigest(),
    }


def kunci_protokol() -> dict:
    """Commit dan waktu commit PROTOKOL_LONGSOR.md, bila berkasnya sudah dikomit tanpa
    perubahan dan commit itu sudah ada di origin/main. Selain itu: galat. Skrip
    pengembangan dan uji memanggil ini sebelum menyentuh data kejadian."""
    return kunci_berkas(PROTOKOL)


def leluhur(lama: str, baru: str) -> bool:
    """True bila commit `lama` adalah leluhur commit `baru` (atau sama)."""
    return _git('merge-base', '--is-ancestor', lama, baru).returncode == 0


def sidik(model: dict) -> str:
    """Sidik jari isi model (tanpa kolom `sidik` sendiri), untuk memastikan model yang
    diuji sama dengan yang dibekukan."""
    body = {k: v for k, v in model.items() if k != 'sidik'}
    return hashlib.sha256(json.dumps(body, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def muat_model() -> dict:
    model = json.loads(MODEL_BEKU.read_text(encoding='utf-8'))
    if model.get('sidik') != sidik(model):
        raise RuntimeError(f'{MODEL_BEKU.name} berubah sejak dibekukan (sidik tidak cocok).')
    return model
