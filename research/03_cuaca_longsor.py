"""Himpunan kasus–rujukan dan data cuacanya untuk RQ-L2/L3 (PROTOKOL_LONGSOR.md bagian 2–4).

Skrip ini hanya menyusun rancangan dan mengambil data; tidak ada perbandingan
kasus dengan rujukan di sini. Tiap langkah menyimpan hasilnya di data/longsor/ dan
melanjutkan dari yang sudah ada bila dijalankan lagi.

    rencana    susun himpunan kasus dan rujukan (tanpa jaringan), tulis himpunan.parquet
    ifs        hujan + kelembapan tanah arsip ECMWF IFS dari Open-Meteo (data utama)
    imerg      hujan IMERG + kebasahan tanah MERRA-2 dari NASA POWER (data pembanding)
    prakiraan  hujan prakiraan 1 dan 2 hari sebelumnya (ECMWF, GFS, JMA) untuk uji lead time
    gempa      tandai kasus yang didahului gempa kuat di dekatnya (katalog USGS)
    bahaya     kelas bahaya tanah longsor InaRISK di titik kasus dan kontrol data uji
    status     berapa yang sudah terambil

Kuota gratis Open-Meteo 10.000 per hari dan 5.000 per jam, jadi langkah `ifs`
dijalankan beberapa kali dengan --anggaran (bawaan 4.500 per jalan).

Jalankan dari root repo:
    research/.venv/Scripts/python research/03_cuaca_longsor.py rencana
    research/.venv/Scripts/python research/03_cuaca_longsor.py ifs --bagian waktu
"""

from __future__ import annotations

import argparse
import json
from datetime import date, datetime, timedelta, timezone

import pandas as pd
import requests

from sigap_riset import cuaca, longsor
from sigap_riset.geo import haversine_km
from sigap_riset.http import USER_AGENT, Client
from sigap_riset.paths import DATA
from sigap_riset.pemicu import kelas_bahaya
from sigap_riset.usgs import FDSN, REGION

INARISK_LONGSOR = 'https://gis.bnpb.go.id/server/rest/services/inarisk/INDEKS_BAHAYA_TANAHLONGSOR/ImageServer/getSamples'
INARISK_PER_PERMINTAAN = 400
# Gempa yang mungkin memicu longsor: M ≥ 5,5 dalam 100 km, atau M ≥ 5,0 dalam 50 km,
# pada hari kejadian atau dua hari sebelumnya (PROTOKOL_LONGSOR.md bagian 8).
GEMPA_ATURAN = ((5.5, 100.0), (5.0, 50.0))
GEMPA_HARI = 2


# ---------- rencana ----------

def rencana() -> None:
    cases = longsor.muat_kasus()
    sets = longsor.susun_himpunan(cases, pd.read_parquet(DATA / 'sampel_pvmbg.parquet'))
    longsor.FOLDER.mkdir(parents=True, exist_ok=True)
    sets.to_parquet(longsor.HIMPUNAN, index=False)
    for name, group in sets.groupby('himpunan'):
        counts = group['jenis'].value_counts().to_dict()
        print(f'{name}: {counts}')
    for label, kinds in (('waktu', ('kasus', *longsor.KONTROL_WAKTU)), ('ruang', longsor.KONTROL_RUANG)):
        windows = longsor.jendela_unik(sets[sets['jenis'].isin(kinds)])
        cost = sum(cuaca.biaya((w['selesai'] - w['mulai']).days + 1, len(cuaca.VARIABEL_UTAMA)) for w in windows)
        print(f'Rentang cuaca bagian {label}: {len(windows)} (kuota Open-Meteo sekitar {cost:.0f})')
    print(f'Sel IMERG unik: {len(longsor.sel_power(sets))}')
    print(f'Tersimpan di {longsor.HIMPUNAN}')


# ---------- ifs ----------

def bagian(sets: pd.DataFrame, name: str) -> pd.DataFrame:
    if name == 'waktu':
        return sets[sets['jenis'].isin(('kasus', *longsor.KONTROL_WAKTU))]
    if name == 'ruang':
        spatial = sets[sets['jenis'].isin(longsor.KONTROL_RUANG)]
        # Kontrol provinsi (analisis spasial utama) lebih dulu daripada kontrol kab/kota.
        return pd.concat([spatial[spatial['jenis'] == 'kontrol_prov'], spatial[spatial['jenis'] == 'kontrol_kab']])
    return pd.concat([bagian(sets, 'waktu'), bagian(sets, 'ruang')])


def ifs(args) -> None:
    sets = longsor.muat_himpunan()
    windows = longsor.jendela_unik(bagian(sets, args.bagian))
    gudang = cuaca.Gudang(longsor.GUDANG_IFS)
    stat = cuaca.unduh_arsip(windows, gudang, anggaran=args.anggaran)
    done = sum(cuaca.kunci(w['lat'], w['lon'], w['mulai'], w['selesai']) in gudang for w in windows)
    print(f'IFS bagian {args.bagian}: {done}/{len(windows)} rentang tersimpan; jalan ini +{stat["tersimpan"]} '
          f'(kuota {stat["biaya"]:.0f}); berhenti: {stat["berhenti"]}')


# ---------- imerg ----------

def imerg(args) -> None:
    sets = longsor.muat_himpunan()
    cells = longsor.sel_power(bagian(sets, args.bagian))
    gudang = cuaca.GudangPower(longsor.GUDANG_POWER)
    stat = cuaca.unduh_power(cells, gudang, batas=args.batas)
    done = sum(gudang.ada(*c) for c in cells)
    print(f'IMERG bagian {args.bagian}: {done}/{len(cells)} sel tersimpan; jalan ini +{stat["tersimpan"]}; berhenti: {stat["berhenti"]}')


# ---------- prakiraan ----------

def jendela_prakiraan(sets: pd.DataFrame) -> list[dict]:
    """Satu rentang per kasus uji sejak prakiraan lama tersedia (longsor.jendela_prakiraan)."""
    cases = sets[(sets['himpunan'] == 'uji') & (sets['jenis'] == 'kasus') & (sets['tanggal'] >= longsor.PRAKIRAAN_SEJAK)]
    out = []
    for c in cases.itertuples():
        start, end = longsor.jendela_prakiraan(c.tanggal)
        out.append({'kasus_id': c.kasus_id, 'lat': c.lat, 'lon': c.lon, 'mulai': start, 'selesai': end})
    return out


def prakiraan(_args) -> None:
    sets = longsor.muat_himpunan()
    gudang = cuaca.Gudang(longsor.GUDANG_PRAKIRAAN)
    session = requests.Session()
    session.headers['User-Agent'] = USER_AGENT
    windows = jendela_prakiraan(sets)
    fetched = 0
    for w in windows:
        key = cuaca.kunci(w['lat'], w['lon'], w['mulai'], w['selesai'])
        if key in gudang:
            continue
        response = session.get(cuaca.url_prakiraan(w['lat'], w['lon'], w['mulai'], w['selesai']), timeout=120)
        if response.status_code == 429:
            print(f'Berhenti: batas kuota per {cuaca.alasan_429(response.text)}. Jalankan lagi nanti.')
            break
        response.raise_for_status()
        stamp = datetime.now(timezone.utc).isoformat(timespec='seconds')
        gudang.tambah([cuaca.baca_prakiraan(response.json(), w['lat'], w['lon'], w['mulai'], w['selesai'], stamp)])
        fetched += 1
        cuaca.time.sleep(0.4)
    done = sum(cuaca.kunci(w['lat'], w['lon'], w['mulai'], w['selesai']) in gudang for w in windows)
    print(f'Prakiraan lama: {done}/{len(windows)} kasus tersimpan; jalan ini +{fetched}')


# ---------- gempa ----------

def url_katalog(dari: date, sampai: date, mag_min: float) -> str:
    params = {
        'format': 'geojson', 'starttime': dari.isoformat(), 'endtime': sampai.isoformat(), 'minmagnitude': mag_min,
        'minlatitude': REGION['south'], 'maxlatitude': REGION['north'], 'minlongitude': REGION['west'], 'maxlongitude': REGION['east'],
        'orderby': 'time-asc', 'limit': 20000,
    }
    return FDSN + '?' + '&'.join(f'{k}={v}' for k, v in params.items())


def baca_katalog(text: str) -> pd.DataFrame:
    rows = []
    for feature in json.loads(text)['features']:
        lon, lat = feature['geometry']['coordinates'][:2]
        props = feature['properties']
        if props.get('mag') is None:
            continue
        # Tanggal setempat diperkirakan dari bujur (WIB/WITA/WIT = UTC+7/+8/+9).
        local = datetime.fromtimestamp(props['time'] / 1000, timezone.utc) + timedelta(hours=round(lon / 15))
        rows.append({'usgs_id': feature['id'], 'tanggal': local.date(), 'lat': lat, 'lon': lon, 'mag': float(props['mag'])})
    return pd.DataFrame(rows)


def tandai_gempa(cases: pd.DataFrame, quakes: pd.DataFrame) -> pd.DataFrame:
    """Satu baris per kasus yang memenuhi GEMPA_ATURAN, dengan gempa terkuatnya."""
    rows = []
    for c in cases.itertuples():
        near = quakes[(quakes['tanggal'] <= c.tanggal) & (quakes['tanggal'] >= c.tanggal - timedelta(days=GEMPA_HARI))]
        if near.empty:
            continue
        near = near.assign(jarak_km=haversine_km(c.lat, c.lon, near['lat'].to_numpy(), near['lon'].to_numpy()))
        hit = near[[any(m >= mag and d <= km for mag, km in GEMPA_ATURAN) for m, d in zip(near['mag'], near['jarak_km'])]]
        if not hit.empty:
            top = hit.sort_values('mag').iloc[-1]
            rows.append({'kasus_id': c.id, 'tanggal': c.tanggal, 'usgs_id': top['usgs_id'], 'mag': top['mag'],
                         'jarak_km': round(float(top['jarak_km']), 1), 'tanggal_gempa': top['tanggal']})
    return pd.DataFrame(rows, columns=['kasus_id', 'tanggal', 'usgs_id', 'mag', 'jarak_km', 'tanggal_gempa'])


def gempa(_args) -> None:
    client = Client('usgs', min_interval_s=1.0)
    text = client.text(url_katalog(date(2016, 12, 25), date(2026, 1, 5), 5.0), timeout=180)
    quakes = baca_katalog(text)
    flagged = tandai_gempa(longsor.muat_kasus(), quakes)
    longsor.FOLDER.mkdir(parents=True, exist_ok=True)
    flagged.to_csv(longsor.KASUS_GEMPA, index=False)
    print(f'Katalog USGS M >= 5: {len(quakes)} gempa; kasus yang ditandai: {len(flagged)}; tersimpan di {longsor.KASUS_GEMPA}')


# ---------- bahaya ----------

def is_samples(text: str) -> bool:
    return text.lstrip().startswith('{') and '"samples"' in text


def bahaya(_args) -> None:
    sets = longsor.muat_himpunan()
    test = sets[(sets['himpunan'] == 'uji') & sets['jenis'].isin(('kasus', *longsor.KONTROL_RUANG))]
    points = test[['lat', 'lon']].round(5).drop_duplicates().reset_index(drop=True)
    client = Client('inarisk', min_interval_s=2.0)
    values = []
    for start in range(0, len(points), INARISK_PER_PERMINTAAN):
        chunk = points.iloc[start : start + INARISK_PER_PERMINTAAN]
        geometry = {'points': [[lon, lat] for lat, lon in zip(chunk['lat'], chunk['lon'])], 'spatialReference': {'wkid': 4326}}
        data = {'geometry': json.dumps(geometry), 'geometryType': 'esriGeometryMultipoint', 'returnFirstValueOnly': 'true', 'f': 'json'}
        samples = json.loads(client.text(INARISK_LONGSOR, data=data, timeout=120, valid=is_samples))['samples']
        by_id = {s['locationId']: s['value'] for s in samples}
        values += [float(by_id[i]) if by_id.get(i) not in (None, '') else float('nan') for i in range(len(chunk))]
        print(f'  {min(start + INARISK_PER_PERMINTAAN, len(points))}/{len(points)} titik', flush=True)
    points['indeks'] = values
    points['kelas'] = [kelas_bahaya(v) for v in values]
    points.to_parquet(longsor.KELAS_BAHAYA, index=False)
    print(f'Kelas bahaya longsor InaRISK: {points["kelas"].value_counts().sort_index().to_dict()}; tersimpan di {longsor.KELAS_BAHAYA}')


# ---------- status ----------

def status(_args) -> None:
    sets = longsor.muat_himpunan()
    gudang = cuaca.Gudang(longsor.GUDANG_IFS)
    power = cuaca.GudangPower(longsor.GUDANG_POWER)
    for name in ('waktu', 'ruang'):
        part = bagian(sets, name)
        windows = longsor.jendela_unik(part)
        done = sum(cuaca.kunci(w['lat'], w['lon'], w['mulai'], w['selesai']) in gudang for w in windows)
        cells = longsor.sel_power(part)
        print(f'{name}: IFS {done}/{len(windows)} rentang; IMERG {sum(power.ada(*c) for c in cells)}/{len(cells)} sel')
    forecast = cuaca.Gudang(longsor.GUDANG_PRAKIRAAN)
    wanted = jendela_prakiraan(sets)
    print(f'prakiraan lama: {sum(cuaca.kunci(w["lat"], w["lon"], w["mulai"], w["selesai"]) in forecast for w in wanted)}/{len(wanted)} kasus')
    print(f'tanda gempa: {"ada" if longsor.KASUS_GEMPA.exists() else "belum"}; kelas bahaya: {"ada" if longsor.KELAS_BAHAYA.exists() else "belum"}')


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    steps = parser.add_subparsers(dest='langkah', required=True)
    steps.add_parser('rencana')
    p = steps.add_parser('ifs')
    p.add_argument('--bagian', choices=('waktu', 'ruang', 'semua'), default='waktu')
    p.add_argument('--anggaran', type=float, default=4500, help='kuota Open-Meteo paling banyak untuk jalan ini')
    p = steps.add_parser('imerg')
    p.add_argument('--bagian', choices=('waktu', 'ruang', 'semua'), default='semua')
    p.add_argument('--batas', type=int, help='paling banyak N sel pada jalan ini')
    for name in ('prakiraan', 'gempa', 'bahaya', 'status'):
        steps.add_parser(name)
    args = parser.parse_args()
    if args.langkah == 'rencana':
        rencana()
    else:
        {'ifs': ifs, 'imerg': imerg, 'prakiraan': prakiraan, 'gempa': gempa, 'bahaya': bahaya, 'status': status}[args.langkah](args)


if __name__ == '__main__':
    main()
