"""Peta sebaran kejadian longsor yang dipakai di RQ-L2, RQ-L3, dan RQ-L4.

Tiga peta bersusun dengan cakupan yang sama:
  1. kejadian 2017–2021 yang dipakai menaksir model (tanpa yang bertanda gempa);
  2. kejadian 2022–2025 bertanggal harian yang dipakai menguji model;
  3. episode berita Oktober–November 2026 yang dipakai memeriksa prakiraan terekam,
     satu titik per satuan wilayah, makin besar makin banyak episodenya.

Peta ini tidak menghitung hasil apa pun; yang digambar hanya lokasi kejadian.

Masukan: data/longsor/himpunan.parquet dan kasus_gempa.csv (03_cuaca_longsor.py),
data/inventaris.parquet (01_inventaris.py), results/rq_l4_kejadian.csv
(08_verifikasi_prakiraan.py), recorder/data/wilayah.json, dan batas provinsi dari tabel
`wilayah` di database PostGIS SIGAP. Batas yang sudah disederhanakan disimpan di
data/cache/peta/, jadi database hanya dibutuhkan pada jalan pertama.

Jalankan dari root repo:
    research/.venv/Scripts/python research/13_peta_longsor.py
Keluaran di results/: peta_longsor.png (Indonesia), peta_longsor_en.png (Inggris), dan
peta_longsor_en_gelap.png (Inggris, latar gelap, untuk README).
"""

from __future__ import annotations

import json

import matplotlib

matplotlib.use('Agg')
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from matplotlib.collections import PolyCollection  # noqa: E402

from sigap_riset import berita, longsor  # noqa: E402
from sigap_riset.gambar import FONT, TEMA, VARIAN, ribuan  # noqa: E402
from sigap_riset.paths import CACHE, RESULTS  # noqa: E402

# Cakupan peta (derajat) dan toleransi penyederhanaan batas provinsi.
BUJUR = (94.6, 141.4)
LINTANG = (-11.4, 6.4)
TOLERANSI = 0.02
CACHE_BATAS = CACHE / 'peta' / f'provinsi_{TOLERANSI}.json'
GARIS_BUJUR = (100, 110, 120, 130, 140)
GARIS_LINTANG = (5, 0, -5, -10)
# 500 km di khatulistiwa dalam derajat bujur, untuk batang skala.
KM_PER_DERAJAT = 111.32
SKALA_KM = 500
LUAS_TITIK = 9          # luas titik satu kejadian (pt²)
LUAS_EPISODE = 16       # luas titik per episode di peta ketiga (pt²)
LEGENDA_EPISODE = (1, 3, 5)
DARATAN = {'terang': '#f1f1f1', 'gelap': '#262626'}
PANEL = ('pengembangan', 'uji', 'berita')
TEKS = {
    'id': {
        'judul': 'Kejadian longsor yang dipakai dalam penelitian',
        'sub': 'Satu titik per kejadian (atas, tengah) atau per kab/kota dengan episode yang diberitakan (bawah).',
        'panel': {
            'pengembangan': 'Menaksir model: {n} kejadian, Februari 2017–2021',
            'uji': 'Menguji model: {n} kejadian, 2022–2025',
            'berita': 'Memeriksa prakiraan: {n} episode berita di {m} kab/kota, Oktober–November 2026',
        },
        'episode': 'episode',
        'catatan': 'Sumber: laporan lapangan PVMBG dan tanggapan gerakan tanah MAGMA (2017–2025); judul berita longsor (2026). Batas provinsi: Kepmendagri 2025.',
        'bujur': '{d}° BT', 'utara': '{d}° LU', 'selatan': '{d}° LS', 'nol': '0°',
    },
    'en': {
        'judul': 'Landslides used in the study',
        'sub': 'One dot per landslide (top, middle) or per regency with reported episodes (bottom).',
        'panel': {
            'pengembangan': 'Building the model: {n} landslides, February 2017–2021',
            'uji': 'Testing the model: {n} landslides, 2022–2025',
            'berita': 'Checking the forecasts: {n} news-reported episodes in {m} regencies, October–November 2026',
        },
        'episode': 'episodes',
        'catatan': 'Sources: PVMBG field reports and MAGMA ground-movement responses (2017–2025); landslide news headlines (2026). Province boundaries: Kepmendagri 2025.',
        'bujur': '{d}°E', 'utara': '{d}°N', 'selatan': '{d}°S', 'nol': '0°',
    },
}


def _cincin(geometry: dict) -> list[list[list[float]]]:
    """Cincin luar tiap poligon dari satu geometri GeoJSON (Polygon atau MultiPolygon)."""
    if geometry['type'] == 'Polygon':
        return [geometry['coordinates'][0]]
    if geometry['type'] == 'MultiPolygon':
        return [polygon[0] for polygon in geometry['coordinates']]
    return []


def garis_provinsi(cache=CACHE_BATAS) -> list[np.ndarray]:
    """Cincin luar batas provinsi yang disederhanakan, sebagai larik (bujur, lintang).
    Dibaca dari cache bila ada; kalau tidak, diambil dari PostGIS lalu disimpan."""
    if cache.exists():
        return [np.array(ring, float) for ring in json.loads(cache.read_text(encoding='utf-8'))]
    from sigap_riset.db import connect  # hanya dibutuhkan pada jalan pertama

    with connect() as conn:
        rows = conn.execute(
            "SELECT ST_AsGeoJSON(ST_SimplifyPreserveTopology(geom, %s), 3) FROM wilayah WHERE tingkat = 'provinsi' ORDER BY kode",
            (TOLERANSI,),
        ).fetchall()
    rings = [ring for (text,) in rows for ring in _cincin(json.loads(text)) if len(ring) >= 4]
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(rings), encoding='utf-8')
    return [np.array(ring, float) for ring in rings]


def titik_kejadian() -> dict[str, pd.DataFrame]:
    """Titik tiap panel: kolom lon, lat, dan n (jumlah kejadian di titik itu)."""
    sets = longsor.muat_himpunan()
    cases = sets[sets['jenis'] == 'kasus']
    quake = set(pd.read_csv(longsor.KASUS_GEMPA)['kasus_id']) if longsor.KASUS_GEMPA.exists() else set()
    development = cases[(cases['himpunan'] == 'pengembangan') & ~cases['kasus_id'].isin(quake)]
    precision = longsor.muat_kasus().set_index('id')['presisi_tanggal']
    test = cases[(cases['himpunan'] == 'uji') & (cases['kasus_id'].map(precision) == 'hari')]
    episodes = pd.read_csv(RESULTS / 'rq_l4_kejadian.csv', dtype=str, keep_default_na=False)
    centre = {w['kode']: (w['lon'], w['lat']) for w in berita.muat_wilayah()}
    per_unit = episodes.groupby('satuan').size()
    news = pd.DataFrame([{'lon': centre[unit.split('+')[0]][0], 'lat': centre[unit.split('+')[0]][1], 'n': int(n)} for unit, n in per_unit.items()])
    return {
        'pengembangan': development[['lon', 'lat']].assign(n=1).reset_index(drop=True),
        'uji': test[['lon', 'lat']].assign(n=1).reset_index(drop=True),
        'berita': news,
    }


def label_derajat(value: int, sumbu: str, teks: dict) -> str:
    if sumbu == 'bujur':
        return teks['bujur'].format(d=value)
    if value == 0:
        return teks['nol']
    return teks['utara' if value > 0 else 'selatan'].format(d=abs(value))


def _dasar(ax, outlines: list[np.ndarray], teks: dict, warna: dict, tema: str, label_bujur: bool) -> None:
    """Daratan, garis lintang dan bujur, dan labelnya."""
    ax.add_collection(PolyCollection(outlines, facecolors=DARATAN[tema], edgecolors=warna['sumbu'], linewidths=0.35, zorder=1))
    ax.set_xlim(*BUJUR)
    ax.set_ylim(*LINTANG)
    ax.set_aspect('equal')
    ax.set_facecolor(warna['latar'])
    ax.set_xticks(GARIS_BUJUR, [label_derajat(v, 'bujur', teks) for v in GARIS_BUJUR] if label_bujur else [])
    ax.set_yticks(GARIS_LINTANG, [label_derajat(v, 'lintang', teks) for v in GARIS_LINTANG])
    ax.grid(color=warna['kisi'], linewidth=0.6, zorder=0)
    ax.set_axisbelow(True)
    ax.tick_params(axis='both', length=0, colors=warna['tinta2'], labelsize=7.5)
    for side in ('top', 'right', 'left', 'bottom'):
        ax.spines[side].set_visible(False)


def _legenda_episode(ax, teks: dict, warna: dict) -> None:
    """Ukuran titik untuk 1, 3, dan 5 episode, di laut barat daya Sumatra."""
    x, y = 96.0, -8.2
    for count in LEGENDA_EPISODE:
        ax.scatter([x], [y], s=LUAS_EPISODE * count, color=warna['aksen'], alpha=0.75, edgecolors=warna['latar'], linewidths=0.4, zorder=4)
        ax.annotate(str(count), (x, y), xytext=(0, -11), textcoords='offset points', ha='center', va='top', fontsize=7.5, color=warna['tinta2'])
        x += 1.5
    ax.annotate(teks['episode'], (x - 0.6, y), xytext=(4, -11), textcoords='offset points', ha='left', va='top', fontsize=7.5, color=warna['tinta2'])


def _skala(ax, warna: dict) -> None:
    """Batang skala 500 km (diukur di khatulistiwa), di Laut Arafura."""
    width = SKALA_KM / KM_PER_DERAJAT
    x, y = 133.4, -10.4
    ax.plot([x, x + width], [y, y], color=warna['tinta2'], linewidth=1.4, solid_capstyle='butt', zorder=4)
    ax.annotate(f'{SKALA_KM} km', (x + width / 2, y), xytext=(0, 3), textcoords='offset points', ha='center', va='bottom', fontsize=7.5, color=warna['tinta2'])


def peta(points: dict[str, pd.DataFrame], outlines: list[np.ndarray], bahasa: str = 'id', tema: str = 'terang'):
    """Gambar tiga peta bersusun dari titik tiap panel dan garis batas provinsi."""
    teks, warna = TEKS[bahasa], TEMA[tema]
    plt.rcParams.update(FONT)
    fig, axes = plt.subplots(3, 1, figsize=(7.6, 9.3), facecolor=warna['latar'])
    for ax, name in zip(axes, PANEL):
        table = points[name]
        _dasar(ax, outlines, teks, warna, tema, label_bujur=name == PANEL[-1])
        per_episode = name == 'berita'
        ax.scatter(table['lon'], table['lat'], s=table['n'] * (LUAS_EPISODE if per_episode else LUAS_TITIK), color=warna['aksen'],
                   alpha=0.75 if per_episode else 0.45, edgecolors=warna['latar'], linewidths=0.4 if per_episode else 0.25, zorder=3)
        title = teks['panel'][name].format(n=ribuan(int(table['n'].sum()), bahasa), m=ribuan(len(table), bahasa))
        ax.set_title(title, loc='left', fontsize=9.5, color=warna['tinta'], pad=6)
    _legenda_episode(axes[-1], teks, warna)
    _skala(axes[-1], warna)
    fig.suptitle(teks['judul'], x=0.012, y=0.992, ha='left', fontsize=11.5, fontweight='bold', color=warna['tinta'])
    fig.text(0.012, 0.962, teks['sub'], ha='left', va='top', fontsize=8.5, color=warna['tinta2'])
    fig.text(0.012, 0.008, teks['catatan'], ha='left', va='bottom', fontsize=7, color=warna['tinta2'])
    fig.subplots_adjust(left=0.075, right=0.985, top=0.915, bottom=0.055, hspace=0.16)
    return fig


def main() -> None:
    points, outlines = titik_kejadian(), garis_provinsi()
    for bahasa, tema, akhiran in VARIAN:
        fig = peta(points, outlines, bahasa, tema)
        name = f'peta_longsor{akhiran}.png'
        fig.savefig(RESULTS / name, dpi=200, facecolor=fig.get_facecolor())
        plt.close(fig)
        print(f'Tersimpan: {RESULTS / name}')
    print('Jumlah per panel: ' + ', '.join(f'{name} {int(points[name]["n"].sum())}' for name in PANEL))


if __name__ == '__main__':
    main()
