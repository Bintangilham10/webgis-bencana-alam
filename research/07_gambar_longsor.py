"""Gambar hasil uji longsor dari tabel hasil di results/.

RQ-L2/L3 (results/rq_l23_ringkasan.csv): satu gambar, dua panel: AUC berpasangan tiap
skor terhadap hari lain di bulan yang sama dan terhadap tanggal yang sama di bulan lain,
dengan selang kepercayaan 95%.

RQ-L4 (results/rq_l4_ringkasan.csv): satu gambar, dua panel bersusun pada sumbu AUC
yang sama: tiap skor pada prakiraan yang tersedia sekitar 10 jam sebelum jendela
kejadian, lalu pemicu SIGAP-L menurut waktu terbit prakiraannya.

SIGAP-L diberi warna, pembandingnya abu-abu. Gambar tidak menghitung apa pun; semua
angkanya dibaca dari berkas hasil, dan tabel lengkapnya ada di rq_l23_ringkasan.md dan
rq_l4_ringkasan.md.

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

from sigap_riset.paths import RESULTS  # noqa: E402

# Satu aksen untuk SIGAP-L dan satu abu-abu untuk pembanding. Kontras terhadap latarnya
# di atas 3:1 pada kedua tema (terang 4,13 dan 3,45; gelap 5,12 dan 4,10). Nama baris
# ditulis di sebelahnya, jadi tidak ada yang hanya dibedakan oleh warna.
TEMA = {
    'terang': {'latar': '#ffffff', 'aksen': '#257de0', 'abu': '#8a8a8a', 'tinta': '#191919', 'tinta2': '#666666', 'kisi': '#e7e7e7', 'sumbu': '#c2c2c2'},
    'gelap': {'latar': '#191919', 'aksen': '#338ced', 'abu': '#7a7a7a', 'tinta': '#efefef', 'tinta2': '#9c9c9c', 'kisi': '#303030', 'sumbu': '#474747'},
}
FONT = {'font.family': ['Segoe UI', 'DejaVu Sans'], 'font.size': 9, 'axes.unicode_minus': False}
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


def angka(value: float, desimal: str, digit: int = 3) -> str:
    return f'{value:.{digit}f}'.replace('.', desimal)


def panel(ax, rows: pd.DataFrame, judul: str, teks: dict, warna: dict, baris=BARIS, aksen=AKSEN, berangka=BERANGKA, xlim=XLIM) -> None:
    """Satu panel: titik dan selang tiap baris (indeks `rows`), dengan garis acuan di 0,5.
    Baris di `aksen` diberi warna aksen; nilai baris di `berangka` ditulis di ujung selangnya."""
    for y, skor in enumerate(baris):
        if skor not in rows.index:
            continue
        r = rows.loc[skor]
        color = warna['aksen'] if skor in aksen else warna['abu']
        if r['atas'] > r['bawah']:
            ax.hlines(y, r['bawah'], r['atas'], color=color, linewidth=2, capstyle='round', zorder=2)
        # Titik 8 px dengan cincin 2 px sewarna latar, supaya terbaca di atas garisnya.
        ax.plot(r['nilai'], y, 'o', color=color, markersize=7.5, markeredgecolor=warna['latar'], markeredgewidth=1.6, zorder=3)
        if skor in berangka:
            ax.annotate(angka(r['nilai'], teks['desimal']), (max(r['atas'], r['nilai']), y), xytext=(6, 0), textcoords='offset points',
                        va='center', ha='left', color=warna['tinta'], fontsize=9)
    ax.axvline(0.5, color=warna['sumbu'], linewidth=1, zorder=1)
    ax.set_xlim(*xlim)
    ticks = (0.5, 0.6, 0.7, 0.8)
    ax.set_xticks(ticks, [angka(v, teks['desimal'], 1) for v in ticks])
    ax.set_ylim(len(baris) - 0.4, -0.6)
    ax.grid(axis='x', color=warna['kisi'], linewidth=0.8)
    ax.set_axisbelow(True)
    ax.set_facecolor(warna['latar'])
    ax.tick_params(axis='both', length=0, colors=warna['tinta2'])
    for side in ('top', 'right', 'left', 'bottom'):
        ax.spines[side].set_visible(False)
    ax.set_title(judul, loc='left', fontsize=9.5, color=warna['tinta'], pad=8)
    ax.set_xlabel('AUC', color=warna['tinta2'])


def label_baris(ax, labels: list[str], tebal: set[int], warna: dict) -> None:
    """Nama baris di sumbu y, dengan baris di `tebal` (urutan dari atas) dicetak tebal."""
    ax.set_yticks(range(len(labels)), labels)
    for i, label in enumerate(ax.get_yticklabels()):
        label.set_color(warna['tinta'])
        label.set_fontweight('bold' if i in tebal else 'normal')


def gambar(table: pd.DataFrame, bahasa: str = 'id', sumber: str = 'ifs', tema: str = 'terang'):
    """Gambar dua panel RQ-L2/L3 dari tabel hasil (kolom seperti rq_l23_ringkasan.csv)."""
    teks, warna = TEKS[bahasa], TEMA[tema]
    part = table[(table['bagian'] == 'auc') & (table['sumber'] == sumber) & (table['analisis'] == 'utama')]
    plt.rcParams.update(FONT)
    fig, axes = plt.subplots(1, 2, figsize=(9.2, 4.3), sharey=True, facecolor=warna['latar'])
    for ax, kontrol in zip(axes, KONTROL):
        rows = part[part['kontrol'] == kontrol].set_index('skor')
        n_cases = int(rows.loc['skor_sigap', 'n_kasus']) if 'skor_sigap' in rows.index else 0
        panel(ax, rows, f"{teks['panel'][kontrol]} (n = {n_cases} {teks['kasus']})", teks, warna)
    label_baris(axes[0], [teks['baris'][s] for s in BARIS], {BARIS.index('skor_sigap')}, warna)
    fig.suptitle(teks['judul'], x=0.012, y=0.985, ha='left', fontsize=11.5, fontweight='bold', color=warna['tinta'])
    fig.text(0.012, 0.915, teks['sub'].format(hujan=teks['hujan'][sumber]), ha='left', va='top', fontsize=8.5, color=warna['tinta2'])
    fig.text(0.012, 0.012, teks['catatan'], ha='left', va='bottom', fontsize=8, color=warna['tinta2'])
    fig.subplots_adjust(left=0.235, right=0.975, top=0.80, bottom=0.14, wspace=0.10)
    return fig


def jam_terbitan(analisis: str) -> int:
    """Jarak terbit dalam jam bulat dari kolom `analisis` tabel RQ-L4 ('+10.3 jam' -> 10)."""
    return round(float(str(analisis).split()[0]))


def label_terbitan(nama: str, jam: int, teks: dict) -> str:
    text = teks['sebelum'].format(jam=jam) if jam >= 0 else teks['sesudah'].format(jam=-jam)
    return text + (teks['utama'] if nama == TERBITAN_UTAMA_L4 else '')


def gambar_l4(table: pd.DataFrame, bahasa: str = 'id', tema: str = 'terang'):
    """Gambar dua panel RQ-L4 dari tabel hasil (kolom seperti rq_l4_ringkasan.csv): atas
    tiap skor pada terbitan utama, bawah pemicu SIGAP-L menurut waktu terbit. Kedua panel
    bersusun pada sumbu AUC yang sama, supaya barisnya bisa dibandingkan lurus ke bawah."""
    teks, warna = TEKS_L4[bahasa], TEMA[tema]
    skor = table[(table['bagian'] == 'auc') & (table['analisis'] == 'utama')].set_index('skor')
    terbitan = table[(table['bagian'] == 'terbitan') & (table['skor'] == PEMICU_L4)].set_index('terbitan')
    jam = {name: jam_terbitan(terbitan.loc[name, 'analisis']) for name in TERBITAN_L4 if name in terbitan.index}
    n_cases = int(skor.loc[PEMICU_L4, 'n_kasus']) if PEMICU_L4 in skor.index else 0
    n_cews = int(skor.loc['cews', 'n_kasus']) if 'cews' in skor.index else 0

    plt.rcParams.update(FONT)
    fig, axes = plt.subplots(2, 1, figsize=(7.6, 5.4), sharex=True, facecolor=warna['latar'])
    judul_skor = f"{teks['panel_skor'].format(jam=jam.get(TERBITAN_UTAMA_L4, 0))} (n = {n_cases} {teks['kasus']})"
    panel(axes[0], skor, judul_skor, teks, warna, BARIS_L4, {PEMICU_L4}, BERANGKA_L4, XLIM_L4)
    label_baris(axes[0], [teks['baris'][s] for s in BARIS_L4], {BARIS_L4.index(PEMICU_L4)}, warna)
    axes[0].set_xlabel('')
    # Panel bawah: satu skor (pemicu) di semua baris, jadi semuanya berwarna aksen.
    panel(axes[1], terbitan, teks['panel_terbitan'], teks, warna, TERBITAN_L4, set(TERBITAN_L4), BERANGKA_TERBITAN_L4, XLIM_L4)
    label_baris(axes[1], [label_terbitan(name, jam.get(name, 0), teks) for name in TERBITAN_L4], {TERBITAN_L4.index(TERBITAN_UTAMA_L4)}, warna)
    fig.suptitle(teks['judul'], x=0.012, y=0.985, ha='left', fontsize=11.5, fontweight='bold', color=warna['tinta'])
    fig.text(0.012, 0.936, teks['sub'], ha='left', va='top', fontsize=8.5, color=warna['tinta2'])
    fig.text(0.012, 0.012, teks['catatan'].format(n_cews=n_cews), ha='left', va='bottom', fontsize=8, color=warna['tinta2'])
    fig.subplots_adjust(left=0.30, right=0.955, top=0.845, bottom=0.125, hspace=0.34)
    return fig


def simpan(fig, name: str) -> None:
    fig.savefig(RESULTS / name, dpi=200, facecolor=fig.get_facecolor())
    plt.close(fig)
    print(f'Tersimpan: {RESULTS / name}')


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--rq', choices=('l23', 'l4'), default='l23', help='hasil yang digambar: RQ-L2/L3 (bawaan) atau RQ-L4')
    parser.add_argument('--sumber', choices=('ifs', 'imerg'), default='ifs', help='RQ-L2/L3: sumber hujan')
    args = parser.parse_args()
    varian = (('id', 'terang', ''), ('en', 'terang', '_en'), ('en', 'gelap', '_en_gelap'))
    if args.rq == 'l4':
        table = pd.read_csv(RESULTS / 'rq_l4_ringkasan.csv')
        for bahasa, tema, akhiran in varian:
            simpan(gambar_l4(table, bahasa, tema), f'rq_l4_auc{akhiran}.png')
        return
    table = pd.read_csv(RESULTS / 'rq_l23_ringkasan.csv')
    stem = 'rq_l23_auc' if args.sumber == 'ifs' else f'rq_l23_auc_{args.sumber}'
    for bahasa, tema, akhiran in varian:
        simpan(gambar(table, bahasa, args.sumber, tema), f'{stem}{akhiran}.png')


if __name__ == '__main__':
    main()
