"""Gambar hasil uji RQ-L2/L3 dari results/rq_l23_ringkasan.csv.

Satu gambar, dua panel: AUC berpasangan tiap skor terhadap hari lain di bulan yang
sama dan terhadap tanggal yang sama di bulan lain, dengan selang kepercayaan 95%.
SIGAP-L diberi warna, pembandingnya abu-abu. Gambar tidak menghitung apa pun; semua
angkanya dibaca dari berkas hasil, dan tabel lengkapnya ada di rq_l23_ringkasan.md.

Jalankan dari root repo:
    research/.venv/Scripts/python research/07_gambar_longsor.py                  # data utama (arsip ECMWF IFS)
    research/.venv/Scripts/python research/07_gambar_longsor.py --sumber imerg   # data pembanding
Keluaran di results/: rq_l23_auc.png (Indonesia), rq_l23_auc_en.png (Inggris), dan
rq_l23_auc_en_gelap.png (Inggris, latar gelap, untuk README).
"""

from __future__ import annotations

import argparse

import matplotlib

matplotlib.use('Agg')
import matplotlib.pyplot as plt  # noqa: E402
import pandas as pd  # noqa: E402

from sigap_riset.paths import RESULTS  # noqa: E402

# Satu aksen untuk SIGAP-L dan satu abu-abu untuk pembanding. Kontras terhadap latarnya
# di atas 3:1 pada kedua tema (terang 4,13 dan 3,45; gelap 5,12 dan 4,10). Nama baris
# ditulis di sebelahnya, jadi tidak ada yang hanya dibedakan oleh warna.
TEMA = {
    'terang': {'latar': '#ffffff', 'aksen': '#257de0', 'abu': '#8a8a8a', 'tinta': '#191919', 'tinta2': '#666666', 'kisi': '#e7e7e7', 'sumbu': '#c2c2c2'},
    'gelap': {'latar': '#191919', 'aksen': '#338ced', 'abu': '#7a7a7a', 'tinta': '#efefef', 'tinta2': '#9c9c9c', 'kisi': '#303030', 'sumbu': '#474747'},
}
BARIS = ['skor_sigap', 'p0', 'ar3', 'skor_bilews', 'skor_v1', 'skor_v02', 'skor_cews', 'skor_potensi']
# Baris yang nilainya ditulis: yang dibandingkan dalam hipotesis.
BERANGKA = {'skor_sigap', 'skor_cews', 'skor_potensi'}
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


def angka(value: float, desimal: str, digit: int = 3) -> str:
    return f'{value:.{digit}f}'.replace('.', desimal)


def panel(ax, rows: pd.DataFrame, judul: str, teks: dict, warna: dict) -> None:
    """Satu panel: titik dan selang tiap skor, dengan garis acuan di 0,5."""
    for y, skor in enumerate(BARIS):
        if skor not in rows.index:
            continue
        r = rows.loc[skor]
        color = warna['aksen'] if skor == 'skor_sigap' else warna['abu']
        if r['atas'] > r['bawah']:
            ax.hlines(y, r['bawah'], r['atas'], color=color, linewidth=2, capstyle='round', zorder=2)
        # Titik 8 px dengan cincin 2 px sewarna latar, supaya terbaca di atas garisnya.
        ax.plot(r['nilai'], y, 'o', color=color, markersize=7.5, markeredgecolor=warna['latar'], markeredgewidth=1.6, zorder=3)
        if skor in BERANGKA:
            ax.annotate(angka(r['nilai'], teks['desimal']), (max(r['atas'], r['nilai']), y), xytext=(6, 0), textcoords='offset points',
                        va='center', ha='left', color=warna['tinta'], fontsize=9)
    ax.axvline(0.5, color=warna['sumbu'], linewidth=1, zorder=1)
    ax.set_xlim(0.44, 0.90)
    ticks = (0.5, 0.6, 0.7, 0.8)
    ax.set_xticks(ticks, [angka(v, teks['desimal'], 1) for v in ticks])
    ax.set_ylim(len(BARIS) - 0.4, -0.6)
    ax.grid(axis='x', color=warna['kisi'], linewidth=0.8)
    ax.set_axisbelow(True)
    ax.set_facecolor(warna['latar'])
    ax.tick_params(axis='both', length=0, colors=warna['tinta2'])
    for side in ('top', 'right', 'left', 'bottom'):
        ax.spines[side].set_visible(False)
    ax.set_title(judul, loc='left', fontsize=9.5, color=warna['tinta'], pad=8)
    ax.set_xlabel('AUC', color=warna['tinta2'])


def gambar(table: pd.DataFrame, bahasa: str = 'id', sumber: str = 'ifs', tema: str = 'terang'):
    """Gambar dua panel dari tabel hasil (kolom seperti rq_l23_ringkasan.csv)."""
    teks, warna = TEKS[bahasa], TEMA[tema]
    part = table[(table['bagian'] == 'auc') & (table['sumber'] == sumber) & (table['analisis'] == 'utama')]
    plt.rcParams.update({'font.family': ['Segoe UI', 'DejaVu Sans'], 'font.size': 9, 'axes.unicode_minus': False})
    fig, axes = plt.subplots(1, 2, figsize=(9.2, 4.3), sharey=True, facecolor=warna['latar'])
    for ax, kontrol in zip(axes, KONTROL):
        rows = part[part['kontrol'] == kontrol].set_index('skor')
        n_cases = int(rows.loc['skor_sigap', 'n_kasus']) if 'skor_sigap' in rows.index else 0
        panel(ax, rows, f"{teks['panel'][kontrol]} (n = {n_cases} {teks['kasus']})", teks, warna)
    axes[0].set_yticks(range(len(BARIS)), [teks['baris'][s] for s in BARIS])
    for label, skor in zip(axes[0].get_yticklabels(), BARIS):
        label.set_color(warna['tinta'])
        label.set_fontweight('bold' if skor == 'skor_sigap' else 'normal')
    fig.suptitle(teks['judul'], x=0.012, y=0.985, ha='left', fontsize=11.5, fontweight='bold', color=warna['tinta'])
    fig.text(0.012, 0.915, teks['sub'].format(hujan=teks['hujan'][sumber]), ha='left', va='top', fontsize=8.5, color=warna['tinta2'])
    fig.text(0.012, 0.012, teks['catatan'], ha='left', va='bottom', fontsize=8, color=warna['tinta2'])
    fig.subplots_adjust(left=0.235, right=0.975, top=0.80, bottom=0.14, wspace=0.10)
    return fig


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--sumber', choices=('ifs', 'imerg'), default='ifs')
    args = parser.parse_args()
    table = pd.read_csv(RESULTS / 'rq_l23_ringkasan.csv')
    stem = 'rq_l23_auc' if args.sumber == 'ifs' else f'rq_l23_auc_{args.sumber}'
    for bahasa, tema, name in (('id', 'terang', f'{stem}.png'), ('en', 'terang', f'{stem}_en.png'), ('en', 'gelap', f'{stem}_en_gelap.png')):
        fig = gambar(table, bahasa, args.sumber, tema)
        fig.savefig(RESULTS / name, dpi=200, facecolor=fig.get_facecolor())
        plt.close(fig)
        print(f'Tersimpan: {RESULTS / name}')


if __name__ == '__main__':
    main()
