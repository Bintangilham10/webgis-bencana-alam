"""Gambar hasil uji banjir (RQ-F) dan hujan lebat (RQ-H) dari tabel hasil di results/.

RQ-F (results/rq_f_ringkasan.csv): dua panel bersusun pada sumbu AUC yang sama, seperti
gambar RQ-L4: tiap skor pada prakiraan yang tersedia sekitar 10 jam sebelum jendela
kejadian, lalu pemicu SIGAP-L di titik pantau banjir menurut waktu terbit prakiraannya.

RQ-H (results/rq_h_ringkasan.csv): susunan yang sama untuk hari hujan lebat di stasiun
BMKG: AUC di dalam stasiun tiap skor pada prakiraan yang tersedia sekitar 17 jam
sebelum hari hujan mulai, lalu prakiraan hujan tertinggi kab/kota menurut waktu terbit.
Garisnya gabungan dua selang 95% (bootstrap per hari dan per stasiun), karena hipotesis
RQ-H mensyaratkan keduanya. Gambar kedua RQ-H (results/rq_h_hari_stasiun.csv dan
rq_h_ambang.json) menunjukkan seberapa sering hujan sebesar tiap nilai terukur di penakar
dan seberapa sering diprakirakan, beserta ambang setara yang dibekukan.

Skor yang diuji diberi warna, pembandingnya abu-abu. Gambar tidak menghitung apa pun;
semua angkanya dibaca dari berkas hasil, dan tabel lengkapnya ada di rq_f_ringkasan.md
dan rq_h_ringkasan.md.

Jalankan dari root repo, setelah langkah uji masing-masing:
    research/.venv/Scripts/python research/15_gambar_prakiraan.py --rq f
    research/.venv/Scripts/python research/15_gambar_prakiraan.py --rq h
Keluaran di results/: rq_f_auc.png (Indonesia), rq_f_auc_en.png (Inggris), dan
rq_f_auc_en_gelap.png (Inggris, latar gelap, untuk README); untuk RQ-H rq_h_auc*.png dan
rq_h_frekuensi*.png dengan tiga varian yang sama.
"""

from __future__ import annotations

import argparse
import json

import matplotlib

matplotlib.use('Agg')
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from sigap_riset.gambar import FONT, TEMA, VARIAN, angka, ribuan  # noqa: E402
from sigap_riset.gambar_auc import Susunan, gambar_bersusun, gambar_kasus_silang, jam_terbitan, simpan  # noqa: E402
from sigap_riset.paths import RESULTS  # noqa: E402

TEPI = (('left', 0.335), ('right', 0.955), ('top', 0.845), ('bottom', 0.155), ('hspace', 0.34))
UKURAN = (8.0, 5.8)

# ---------- RQ-F ----------
PEMICU = 'skor_pemicu'
SUSUNAN_F = Susunan(utama=PEMICU, baris=(PEMICU, 'hujan_1hari', 'ens_p90', 'level_v1', 'level_v02', 'cews'),
                    berangka=frozenset({PEMICU, 'level_v1', 'level_v02'}), ukuran=UKURAN, tepi=TEPI, lentur=True)
TEKS_F = {
    'id': {
        'judul': 'Seberapa baik tiap skor membedakan hari banjir pada prakiraan yang terekam, Okt–Nov 2026',
        'sub': 'Titik = AUC berpasangan terhadap pekan lain di bulan dan kab/kota yang sama, garis = selang 95% (bootstrap klaster). 0,5 = menebak.',
        'panel_skor': 'Prakiraan yang tersedia {jam} jam sebelum jendela',
        'panel_terbitan': 'Pemicu SIGAP-L di titik banjir menurut waktu terbit prakiraan',
        'kasus': 'kasus',
        'catatan': ('Kejadian dari berita banjir; jendela = hari berita pertama dan sehari sebelumnya. Pemicu dibekukan dari kejadian longsor\n'
                    'dan tidak dilatih ulang. CEWS terbit per dasarian dan punya nilai untuk {n_cews} kasus.'),
        'baris': {
            PEMICU: 'Pemicu SIGAP-L di titik banjir (skor)', 'hujan_1hari': 'Hujan 1 hari (prakiraan)', 'ens_p90': 'Ensemble ECMWF, persentil ke-90',
            'level_v1': 'Calon aturan banjir (level)', 'level_v02': 'Aturan banjir yang berjalan (level)', 'cews': 'Peringatan hujan BMKG (CEWS)',
        },
        'sebelum': '{jam} jam sebelum jendela', 'utama': ' (utama)', 'sesudah': '{jam} jam setelah jendela mulai',
        'desimal': ',',
    },
    'en': {
        'judul': 'How well each score separates flood days on forecasts recorded in Oct–Nov 2026',
        'sub': 'Dot = paired AUC against other weeks in the same month and regency, line = 95% interval (cluster bootstrap). 0.5 = chance.',
        'panel_skor': 'Forecast available {jam} hours before the window',
        'panel_terbitan': 'SIGAP-L trigger at flood points by when the forecast was issued',
        'kasus': 'cases',
        'catatan': ('Events from flood news; window = day of the first report and the day before. The trigger was frozen on landslides\n'
                    'and not refitted. CEWS is issued per 10 days and has a value for {n_cews} cases.'),
        'baris': {
            PEMICU: 'SIGAP-L trigger at flood points (score)', 'hujan_1hari': 'Forecast rain of the day', 'ens_p90': 'ECMWF ensemble, 90th percentile',
            'level_v1': 'Candidate flood rule (levels)', 'level_v02': 'Running flood rule (levels)', 'cews': 'BMKG heavy-rain warning (CEWS)',
        },
        'sebelum': '{jam} hours before the window', 'utama': ' (main)', 'sesudah': '{jam} hours into the window',
        'desimal': '.',
    },
}

# ---------- RQ-H ----------
HUJAN = 'hujan_maks'
UKURAN_AUC = 'auc_stasiun'
SUSUNAN_H = Susunan(utama=HUJAN, baris=(HUJAN, 'hujan_dekat', 'ens_p90', 'ens_peluang50', 'level', 'cews'),
                    berangka=frozenset({HUJAN, 'level', 'cews'}), ukuran=UKURAN, tepi=TEPI, lentur=True)
TEKS_H = {
    'id': {
        'judul': 'Seberapa baik prakiraan membedakan hari hujan lebat di stasiun BMKG, 10–30 Nov 2026',
        'sub': 'Titik = AUC di dalam stasiun (hari hujan lebat dibanding hari lain di stasiun yang sama), garis = gabungan dua selang 95%. 0,5 = menebak.',
        'panel_skor': 'Prakiraan yang tersedia {jam} jam sebelum hari hujan',
        'panel_terbitan': 'Hujan prakiraan tertinggi kab/kota menurut waktu terbit prakiraan',
        'kasus': 'kejadian',
        'catatan': ('Kejadian = hujan 24 jam ≥ 50 mm di penakar stasiun BMKG (SYNOP), dari {n_hari} hari-stasiun. Dua selang: bootstrap per hari\n'
                    'dan per stasiun. CEWS punya nilai untuk {n_cews} hari-stasiun.'),
        'baris': {
            HUJAN: 'Hujan prakiraan tertinggi kab/kota', 'hujan_dekat': 'Hujan prakiraan titik terdekat', 'ens_p90': 'Ensemble ECMWF, persentil ke-90',
            'ens_peluang50': 'Ensemble ECMWF, peluang ≥ 50 mm', 'level': 'Indikasi hujan lebat aplikasi (level)', 'cews': 'Peringatan hujan BMKG (CEWS)',
        },
        'sebelum': '{jam} jam sebelum hari hujan', 'utama': ' (utama)', 'sesudah': '{jam} jam setelah hari hujan mulai',
        'desimal': ',',
    },
    'en': {
        'judul': 'How well forecasts separate heavy-rain days at BMKG stations, 10–30 Nov 2026',
        'sub': 'Dot = within-station AUC (heavy-rain days against other days at the same station), line = union of two 95% intervals. 0.5 = chance.',
        'panel_skor': 'Forecast available {jam} hours before the rain day',
        'panel_terbitan': 'Highest forecast rain in the regency by when the forecast was issued',
        'kasus': 'events',
        'catatan': ('Event = 24-hour gauge rain of 50 mm or more at a BMKG station (SYNOP), out of {n_hari} station-days. Two intervals: bootstrap\n'
                    'over days and over stations. CEWS has a value for {n_cews} station-days.'),
        'baris': {
            HUJAN: 'Highest forecast rain in the regency', 'hujan_dekat': 'Forecast rain at the nearest point', 'ens_p90': 'ECMWF ensemble, 90th percentile',
            'ens_peluang50': 'ECMWF ensemble, chance of ≥ 50 mm', 'level': 'App heavy-rain indication (levels)', 'cews': 'BMKG heavy-rain warning (CEWS)',
        },
        'sebelum': '{jam} hours before the rain day', 'utama': ' (main)', 'sesudah': '{jam} hours into the rain day',
        'desimal': '.',
    },
}


def gambar_f(table: pd.DataFrame, bahasa: str = 'id', tema: str = 'terang'):
    """Gambar dua panel RQ-F dari tabel hasil (kolom seperti rq_f_ringkasan.csv)."""
    return gambar_kasus_silang(table, SUSUNAN_F, TEKS_F[bahasa], TEMA[tema])


def baris_h(table: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Baris tabel RQ-H yang digambar: AUC di dalam stasiun tiap skor pada terbitan utama,
    dan AUC prakiraan hujan tertinggi tiap terbitan. `bawah` dan `atas` = gabungan selang
    bootstrap per hari dan per stasiun (yang terendah dan yang tertinggi dari keduanya)."""
    auc = table[table['ukuran'] == UKURAN_AUC].copy()
    auc['bawah'] = auc[['bawah_hari', 'bawah_stasiun']].min(axis=1)
    auc['atas'] = auc[['atas_hari', 'atas_stasiun']].max(axis=1)
    skor = auc[(auc['bagian'] == 'utama') & (auc['analisis'] == 'utama')].set_index('skor')
    terbitan = auc[(auc['bagian'] == 'terbitan') & (auc['skor'] == HUJAN)].set_index('terbitan')
    return skor, terbitan


def gambar_h(table: pd.DataFrame, bahasa: str = 'id', tema: str = 'terang'):
    """Gambar dua panel RQ-H dari tabel hasil (kolom seperti rq_h_ringkasan.csv)."""
    teks = TEKS_H[bahasa]
    skor, terbitan = baris_h(table)
    jam = {name: jam_terbitan(terbitan.loc[name, 'analisis']) for name in SUSUNAN_H.terbitan if name in terbitan.index}
    ada = HUJAN in skor.index
    n_kejadian = int(skor.loc[HUJAN, 'n_kejadian']) if ada else 0
    n_hari = int(skor.loc[HUJAN, 'n_hari_stasiun']) if ada else 0
    n_cews = int(skor.loc['cews', 'n_hari_stasiun']) if 'cews' in skor.index else 0
    isi = {
        **teks,
        'judul_skor': f"{teks['panel_skor'].format(jam=jam.get(SUSUNAN_H.terbitan_utama, 0))} (n = {n_kejadian} {teks['kasus']})",
        'judul_terbitan': teks['panel_terbitan'],
        'catatan': teks['catatan'].format(n_hari=ribuan(n_hari, bahasa), n_cews=ribuan(n_cews, bahasa)),
    }
    return gambar_bersusun(skor, terbitan, jam, SUSUNAN_H, isi, TEMA[tema])


# ---------- RQ-H: frekuensi terukur dan diprakirakan ----------
BATAS_MM = 50.0     # batas "hujan lebat" BMKG dan ambang Waspada indikasi
SUMBU_MM = 150
TEKS_FREKUENSI = {
    'id': {
        'judul': 'Seberapa sering hujan lebat terukur, dan seberapa sering diprakirakan, 10–30 Nov 2026',
        'sub': 'Bagian hari-stasiun yang hujan hariannya sekurangnya sebesar nilai di sumbu datar. {n} hari-stasiun di {stasiun} stasiun BMKG.',
        'garis': {'mm': 'Terukur di penakar stasiun', HUJAN: 'Prakiraan tertinggi kab/kota'},
        'terukur': 'Terukur ≥ {mm} mm: {persen}', 'prakiraan': 'Prakiraan ≥ {mm} mm: {persen}',
        'sumbu_x': 'Hujan harian sekurangnya (mm)', 'sumbu_y': 'Bagian hari-stasiun',
        'catatan': ('Prakiraan = hujan tertinggi di titik pantau kab/kota stasiun itu, dari siklus yang tersedia 17 jam sebelum hari hujan.\n'
                    'Ambang setara {ambang} mm = nilai prakiraan yang dilampaui sesering hujan lebat terukur; dibekukan di sini, diuji pada bulan berikutnya.'),
        'desimal': ',',
    },
    'en': {
        'judul': 'How often heavy rain is measured, and how often it is forecast, 10–30 Nov 2026',
        'sub': 'Share of station-days whose daily rain is at least the value on the horizontal axis. {n} station-days at {stasiun} BMKG stations.',
        'garis': {'mm': 'Measured by the station gauge', HUJAN: 'Highest forecast in the regency'},
        'terukur': 'Measured ≥ {mm} mm: {persen}', 'prakiraan': 'Forecast ≥ {mm} mm: {persen}',
        'sumbu_x': 'Daily rain of at least (mm)', 'sumbu_y': 'Share of station-days',
        'catatan': ('Forecast = highest rain at the monitoring points of the station\'s regency, from the cycle available 17 hours before the rain day.\n'
                    'Matched threshold {ambang} mm = the forecast value exceeded as often as measured heavy rain; frozen here, tested on the next month.'),
        'desimal': '.',
    },
}


def frekuensi(values, grid: np.ndarray) -> np.ndarray:
    """Bagian nilai yang sekurangnya sebesar tiap titik di `grid`; nan bila tidak ada lagi
    nilai sebesar itu (supaya garisnya berhenti di sana pada sumbu logaritma)."""
    values = np.sort(np.asarray(values, float))
    share = 1 - np.searchsorted(values, grid, side='left') / len(values)
    return np.where(share > 0, share, np.nan)


def persen(share: float, desimal: str) -> str:
    return f'{angka(100 * share, desimal, 1)}%'


def gambar_h_frekuensi(sample: pd.DataFrame, ambang: float, bahasa: str = 'id', tema: str = 'terang'):
    """Kurva frekuensi lampau hujan terukur dan prakiraan dari tabel hari-stasiun (kolom
    seperti rq_h_hari_stasiun.csv), dengan tiga titik yang diberi angka: hujan terukur dan
    prakiraan pada batas 50 mm, dan prakiraan pada ambang setara `ambang` (mm)."""
    teks, warna = TEKS_FREKUENSI[bahasa], TEMA[tema]
    valid = sample[np.isfinite(sample[HUJAN].astype(float))]
    grid = np.arange(0, SUMBU_MM + 0.25, 0.5)
    seri = {'mm': (valid['mm'].to_numpy(float), warna['abu']), HUJAN: (valid[HUJAN].to_numpy(float), warna['aksen'])}

    plt.rcParams.update(FONT)
    fig, ax = plt.subplots(figsize=(8.0, 4.9), facecolor=warna['latar'])
    for name, (values, color) in seri.items():
        if len(values):
            ax.plot(grid, frekuensi(values, grid), color=color, linewidth=2, solid_capstyle='round', label=teks['garis'][name], zorder=2)

    def bagian(name: str, batas: float) -> float:
        values = seri[name][0]
        return float((values >= batas).mean()) if len(values) else float('nan')

    f = teks['desimal']
    # (seri, batas mm, teks, geser teks dalam titik, perataan)
    titik = [
        ('mm', BATAS_MM, teks['terukur'], (9, 7), 'left'),
        (HUJAN, BATAS_MM, teks['prakiraan'], (9, -4), 'left'),
        (HUJAN, ambang, teks['prakiraan'], (-9, -11), 'right'),
    ]
    for name, batas, pola, geser, rata in titik:
        share = bagian(name, batas)
        if not share > 0:
            continue
        ax.plot(batas, share, 'o', color=seri[name][1], markersize=7.5, markeredgecolor=warna['latar'], markeredgewidth=1.6, zorder=3)
        ax.annotate(pola.format(mm=angka(batas, f, 1).rstrip('0').rstrip(f), persen=persen(share, f)), (batas, share), xytext=geser,
                    textcoords='offset points', ha=rata, va='center', color=warna['tinta'], fontsize=9)
    setara = bagian('mm', BATAS_MM)
    if setara > 0:
        # Garis putus tipis: frekuensi hujan lebat terukur, dari ambang setara sampai batas 50 mm.
        ax.hlines(setara, min(ambang, BATAS_MM), BATAS_MM, color=warna['sumbu'], linewidth=1, linestyles=(0, (3, 3)), zorder=1)

    ax.set_yscale('log')
    ax.set_ylim(0.0006, 1.3)
    ticks = (0.001, 0.01, 0.1, 1.0)
    ax.set_yticks(ticks, [f"{angka(100 * t, f, 1).rstrip('0').rstrip(f)}%" for t in ticks])
    ax.minorticks_off()
    ax.set_xlim(0, SUMBU_MM)
    ax.set_xticks(range(0, SUMBU_MM + 1, 25))
    ax.grid(axis='y', color=warna['kisi'], linewidth=0.8)
    ax.set_axisbelow(True)
    ax.set_facecolor(warna['latar'])
    ax.tick_params(axis='both', length=0, colors=warna['tinta2'])
    for side in ('top', 'right', 'left'):
        ax.spines[side].set_visible(False)
    ax.spines['bottom'].set_color(warna['sumbu'])
    ax.set_xlabel(teks['sumbu_x'], color=warna['tinta2'])
    ax.set_ylabel(teks['sumbu_y'], color=warna['tinta2'])
    if ax.get_legend_handles_labels()[0]:
        legend = ax.legend(loc='upper right', frameon=False, fontsize=9, handlelength=1.6)
        for text in legend.get_texts():
            text.set_color(warna['tinta'])
    n, stasiun = len(valid), int(valid['wmo'].nunique()) if len(valid) else 0
    fig.suptitle(teks['judul'], x=0.012, y=0.985, ha='left', fontsize=11.5, fontweight='bold', color=warna['tinta'])
    fig.text(0.012, 0.925, teks['sub'].format(n=ribuan(n, bahasa), stasiun=stasiun), ha='left', va='top', fontsize=8.5, color=warna['tinta2'])
    fig.text(0.012, 0.012, teks['catatan'].format(ambang=angka(ambang, f, 1)), ha='left', va='bottom', fontsize=8, color=warna['tinta2'])
    fig.subplots_adjust(left=0.085, right=0.975, top=0.855, bottom=0.215)
    return fig


GAMBAR = {'f': ('rq_f', gambar_f), 'h': ('rq_h', gambar_h)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--rq', choices=tuple(GAMBAR), required=True, help='hasil yang digambar: f = banjir (RQ-F), h = hujan lebat (RQ-H)')
    args = parser.parse_args()
    stem, gambar = GAMBAR[args.rq]
    source = RESULTS / f'{stem}_ringkasan.csv'
    if not source.exists():
        raise SystemExit(f'{source.name} belum ada. Jalankan dulu langkah uji untuk RQ-{args.rq.upper()}.')
    table = pd.read_csv(source)
    for bahasa, tema, akhiran in VARIAN:
        simpan(gambar(table, bahasa, tema), f'{stem}_auc{akhiran}.png')
    if args.rq == 'h':
        sample = pd.read_csv(RESULTS / f'{stem}_hari_stasiun.csv', dtype={'wmo': str, 'kode': str})
        ambang = json.loads((RESULTS / f'{stem}_ambang.json').read_text(encoding='utf-8'))['ambang_mm']
        for bahasa, tema, akhiran in VARIAN:
            simpan(gambar_h_frekuensi(sample, ambang, bahasa, tema), f'{stem}_frekuensi{akhiran}.png')


if __name__ == '__main__':
    main()
