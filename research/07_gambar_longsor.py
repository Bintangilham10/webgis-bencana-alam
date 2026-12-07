"""Gambar hasil uji longsor dari tabel hasil di results/.

RQ-L2/L3 (results/rq_l23_ringkasan.csv): satu gambar, dua panel: AUC berpasangan tiap
skor terhadap hari lain di bulan yang sama dan terhadap tanggal yang sama di bulan lain,
dengan selang kepercayaan 95%.

RQ-L4 (results/rq_l4_ringkasan.csv): satu gambar, dua panel bersusun pada sumbu AUC
yang sama: tiap skor pada prakiraan yang tersedia sekitar 10 jam sebelum jendela
kejadian, lalu pemicu SIGAP-L menurut waktu terbit prakiraannya.

SIGAP-L diberi warna, pembandingnya abu-abu. Gambar tidak menghitung apa pun; semua
angkanya dibaca dari berkas hasil, dan tabel lengkapnya ada di rq_l23_ringkasan.md dan
rq_l4_ringkasan.md. Panel dan susunan dua panelnya ada di sigap_riset/gambar_auc.py, yang
juga dipakai gambar banjir dan hujan lebat (15_gambar_prakiraan.py).

Jalankan dari root repo:
    research/.venv/Scripts/python research/07_gambar_longsor.py                  # RQ-L2/L3, data utama (arsip ECMWF IFS)
    research/.venv/Scripts/python research/07_gambar_longsor.py --sumber imerg   # RQ-L2/L3, data pembanding
    research/.venv/Scripts/python research/07_gambar_longsor.py --rq l4          # RQ-L4
Keluaran di results/: rq_l23_auc.png (Indonesia), rq_l23_auc_en.png (Inggris), dan
rq_l23_auc_en_gelap.png (Inggris, latar gelap, untuk README); untuk RQ-L4 rq_l4_auc.png,
rq_l4_auc_en.png, dan rq_l4_auc_en_gelap.png.
"""

from __future__ import annotations

import argparse

import matplotlib

matplotlib.use('Agg')
import matplotlib.pyplot as plt  # noqa: E402
import pandas as pd  # noqa: E402

from sigap_riset.gambar import FONT, TEMA, VARIAN  # noqa: E402
from sigap_riset.gambar_auc import Susunan, gambar_kasus_silang, label_baris, panel, simpan  # noqa: E402
from sigap_riset.paths import RESULTS  # noqa: E402

BARIS = ['skor_sigap', 'p0', 'ar3', 'skor_bilews', 'skor_v1', 'skor_v02', 'skor_cews', 'skor_potensi']
# Baris yang diberi warna aksen, dan baris yang nilainya ditulis (yang dibandingkan dalam hipotesis).
AKSEN = {'skor_sigap'}
BERANGKA = {'skor_sigap', 'skor_cews', 'skor_potensi'}
XLIM = (0.44, 0.90)
SEBULAN, BULAN_LAIN = 'sebulan', 'bulan lain'
KONTROL = (SEBULAN, BULAN_LAIN)
TEKS = {
    'id': {
        'judul': 'Seberapa baik tiap skor membedakan hari longsor, kejadian 2022–2025',
        'sub': 'Titik = AUC berpasangan, garis = selang kepercayaan 95% (bootstrap klaster). Hujan dari {hujan}. 0,5 = sama dengan menebak.',
        'hujan': {'ifs': 'arsip ECMWF IFS', 'imerg': 'satelit GPM IMERG'},
        'panel': {SEBULAN: 'Hari lain di bulan yang sama', BULAN_LAIN: 'Tanggal yang sama di bulan lain'},
        'kasus': 'kasus',
        'catatan': 'Potensi bulanan PVMBG bernilai sama sepanjang bulan, jadi di panel kiri 0,5 menurut rancangan.',
        'baris': {
            'skor_sigap': 'SIGAP-L (model beku)', 'p0': 'Hujan 1 hari', 'ar3': 'Hujan efektif 3 hari (BILEWS)',
            'skor_bilews': 'Ambang operasional BILEWS', 'skor_v1': 'Aturan aplikasi v1.0', 'skor_v02': 'Aturan aplikasi v0.2',
            'skor_cews': 'Peringatan hujan BMKG (CEWS)', 'skor_potensi': 'Potensi bulanan PVMBG',
        },
        'desimal': ',',
    },
    'en': {
        'judul': 'How well each score separates landslide days, events of 2022–2025',
        'sub': 'Dot = paired AUC, line = 95% confidence interval (cluster bootstrap). Rain from {hujan}. 0.5 = no better than chance.',
        'hujan': {'ifs': 'the ECMWF IFS archive', 'imerg': 'GPM IMERG satellite estimates'},
        'panel': {SEBULAN: 'Other days in the same month', BULAN_LAIN: 'The same day in other months'},
        'kasus': 'cases',
        'catatan': 'The PVMBG monthly potential is constant within a month, so it is 0.5 by design in the left panel.',
        'baris': {
            'skor_sigap': 'SIGAP-L (frozen model)', 'p0': '1-day rain', 'ar3': 'Effective 3-day rain (BILEWS)',
            'skor_bilews': 'BILEWS operational thresholds', 'skor_v1': 'App rule v1.0', 'skor_v02': 'App rule v0.2',
            'skor_cews': 'BMKG heavy-rain warning (CEWS)', 'skor_potensi': 'PVMBG monthly potential',
        },
        'desimal': '.',
    },
}

# ---------- RQ-L4 ----------
PEMICU_L4 = 'skor_pemicu'
BARIS_L4 = [PEMICU_L4, 'hujan_1hari', 'level_v1', 'level_v02', 'cews']
BERANGKA_L4 = {PEMICU_L4, 'level_v1', 'level_v02'}
# Waktu terbit dari yang paling awal sampai yang paling dekat ke kejadian (nama di kolom
# `terbitan` tabel hasil). Jarak jamnya dibaca dari kolom `analisis` tabel itu.
TERBITAN_L4 = ['12Z+2', '00Z+2', '12Z+1', '00Z+1', '12Z+0']
TERBITAN_UTAMA_L4 = '00Z+1'
BERANGKA_TERBITAN_L4 = {'12Z+2', TERBITAN_UTAMA_L4, '12Z+0'}
XLIM_L4 = (0.38, 0.90)
SUSUNAN_L4 = Susunan(utama=PEMICU_L4, baris=tuple(BARIS_L4), berangka=frozenset(BERANGKA_L4), terbitan=tuple(TERBITAN_L4),
                     terbitan_utama=TERBITAN_UTAMA_L4, terbitan_berangka=frozenset(BERANGKA_TERBITAN_L4), xlim=XLIM_L4)
TEKS_L4 = {
    'id': {
        'judul': 'Seberapa baik tiap skor membedakan hari longsor pada prakiraan yang terekam, Okt–Nov 2026',
        'sub': 'Titik = AUC berpasangan terhadap pekan lain di bulan dan kab/kota yang sama, garis = selang 95% (bootstrap klaster). 0,5 = menebak.',
        'panel_skor': 'Prakiraan yang tersedia {jam} jam sebelum jendela',
        'panel_terbitan': 'Pemicu SIGAP-L menurut waktu terbit prakiraan',
        'kasus': 'kasus',
        'catatan': 'Kejadian dari berita longsor; jendela = hari berita pertama dan sehari sebelumnya. CEWS terbit per dasarian dan punya nilai untuk {n_cews} kasus.',
        'baris': {
            PEMICU_L4: 'Pemicu SIGAP-L (skor)', 'hujan_1hari': 'Hujan 1 hari (prakiraan)', 'level_v1': 'Aturan aplikasi v1.0 (level)',
            'level_v02': 'Aturan aplikasi v0.2 (level)', 'cews': 'Peringatan hujan BMKG (CEWS)',
        },
        'sebelum': '{jam} jam sebelum jendela', 'utama': ' (utama)', 'sesudah': '{jam} jam setelah jendela mulai',
        'desimal': ',',
    },
    'en': {
        'judul': 'How well each score separates landslide days on forecasts recorded in Oct–Nov 2026',
        'sub': 'Dot = paired AUC against other weeks in the same month and regency, line = 95% interval (cluster bootstrap). 0.5 = chance.',
        'panel_skor': 'Forecast available {jam} hours before the window',
        'panel_terbitan': 'SIGAP-L trigger by when the forecast was issued',
        'kasus': 'cases',
        'catatan': 'Events from landslide news; window = day of the first report and the day before. CEWS is issued per 10 days and has a value for {n_cews} cases.',
        'baris': {
            PEMICU_L4: 'SIGAP-L trigger (score)', 'hujan_1hari': 'Forecast rain of the day', 'level_v1': 'App rule v1.0 (levels)',
            'level_v02': 'App rule v0.2 (levels)', 'cews': 'BMKG heavy-rain warning (CEWS)',
        },
        'sebelum': '{jam} hours before the window', 'utama': ' (main)', 'sesudah': '{jam} hours into the window',
        'desimal': '.',
    },
}


def gambar(table: pd.DataFrame, bahasa: str = 'id', sumber: str = 'ifs', tema: str = 'terang'):
    """Gambar dua panel RQ-L2/L3 dari tabel hasil (kolom seperti rq_l23_ringkasan.csv)."""
    teks, warna = TEKS[bahasa], TEMA[tema]
    part = table[(table['bagian'] == 'auc') & (table['sumber'] == sumber) & (table['analisis'] == 'utama')]
    plt.rcParams.update(FONT)
    fig, axes = plt.subplots(1, 2, figsize=(9.2, 4.3), sharey=True, facecolor=warna['latar'])
    for ax, kontrol in zip(axes, KONTROL):
        rows = part[part['kontrol'] == kontrol].set_index('skor')
        n_cases = int(rows.loc['skor_sigap', 'n_kasus']) if 'skor_sigap' in rows.index else 0
        panel(ax, rows, f"{teks['panel'][kontrol]} (n = {n_cases} {teks['kasus']})", teks, warna, BARIS, AKSEN, BERANGKA, XLIM)
    label_baris(axes[0], [teks['baris'][s] for s in BARIS], {BARIS.index('skor_sigap')}, warna)
    fig.suptitle(teks['judul'], x=0.012, y=0.985, ha='left', fontsize=11.5, fontweight='bold', color=warna['tinta'])
    fig.text(0.012, 0.915, teks['sub'].format(hujan=teks['hujan'][sumber]), ha='left', va='top', fontsize=8.5, color=warna['tinta2'])
    fig.text(0.012, 0.012, teks['catatan'], ha='left', va='bottom', fontsize=8, color=warna['tinta2'])
    fig.subplots_adjust(left=0.235, right=0.975, top=0.80, bottom=0.14, wspace=0.10)
    return fig


def gambar_l4(table: pd.DataFrame, bahasa: str = 'id', tema: str = 'terang'):
    """Gambar dua panel RQ-L4 dari tabel hasil (kolom seperti rq_l4_ringkasan.csv): atas
    tiap skor pada terbitan utama, bawah pemicu SIGAP-L menurut waktu terbit."""
    return gambar_kasus_silang(table, SUSUNAN_L4, TEKS_L4[bahasa], TEMA[tema])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--rq', choices=('l23', 'l4'), default='l23', help='hasil yang digambar: RQ-L2/L3 (bawaan) atau RQ-L4')
    parser.add_argument('--sumber', choices=('ifs', 'imerg'), default='ifs', help='RQ-L2/L3: sumber hujan')
    args = parser.parse_args()
    if args.rq == 'l4':
        table = pd.read_csv(RESULTS / 'rq_l4_ringkasan.csv')
        for bahasa, tema, akhiran in VARIAN:
            simpan(gambar_l4(table, bahasa, tema), f'rq_l4_auc{akhiran}.png')
        return
    table = pd.read_csv(RESULTS / 'rq_l23_ringkasan.csv')
    stem = 'rq_l23_auc' if args.sumber == 'ifs' else f'rq_l23_auc_{args.sumber}'
    for bahasa, tema, akhiran in VARIAN:
        simpan(gambar(table, bahasa, args.sumber, tema), f'{stem}{akhiran}.png')


if __name__ == '__main__':
    main()
