"""Gambar AUC yang dipakai bersama oleh skrip gambar riset.

`panel` menggambar satu panel titik dan selang. `gambar_bersusun` menyusun dua panel
pada sumbu AUC yang sama untuk uji pada prakiraan yang terekam (RQ-L4, RQ-F, RQ-H):
atas tiap skor pada terbitan utama, bawah satu skor menurut waktu terbit prakiraannya.

Tidak ada yang dihitung di sini. Pemanggilnya membaca tabel hasil dan menyerahkan baris
yang digambar: tabel berindeks nama baris dengan kolom `nilai`, `bawah`, dan `atas`.
"""

from __future__ import annotations

from dataclasses import dataclass

import matplotlib

matplotlib.use('Agg')
import matplotlib.pyplot as plt  # noqa: E402
import pandas as pd  # noqa: E402

from .gambar import FONT, angka  # noqa: E402
from .paths import RESULTS  # noqa: E402

XLIM = (0.44, 0.90)
# Nama terbitan di tabel hasil: jam siklus dan selisih hari ke hari pertama prakiraannya.
TERBITAN = ('12Z+2', '00Z+2', '12Z+1', '00Z+1', '12Z+0')
TERBITAN_UTAMA = '00Z+1'


def panel(ax, rows: pd.DataFrame, judul: str, teks: dict, warna: dict, baris, aksen, berangka, xlim=XLIM) -> None:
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
    ticks = sumbu_x(xlim)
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


def sumbu_x(xlim: tuple[float, float]) -> list[float]:
    """Angka di sumbu AUC: 0,5 sampai 0,8, ditambah persepuluhan lain yang masih muat di
    dalam batasnya bila sumbu dilebarkan."""
    below = [t for t in (0.1, 0.2, 0.3, 0.4) if t >= xlim[0] + 0.03]
    above = [0.9] if xlim[1] >= 0.97 else []
    return below + [0.5, 0.6, 0.7, 0.8] + above


def batas_x(frames: list[pd.DataFrame], bawaan: tuple[float, float]) -> tuple[float, float]:
    """Batas sumbu yang memuat semua selang di `frames` beserta angka di ujung kanannya;
    tidak pernah lebih sempit dari `bawaan`."""
    lows = [frame['bawah'].min() for frame in frames if len(frame)]
    highs = [frame['atas'].max() for frame in frames if len(frame)]
    low = min([bawaan[0]] + [v - 0.02 for v in lows if pd.notna(v)])
    high = max([bawaan[1]] + [v + 0.08 for v in highs if pd.notna(v)])
    return low, high


def label_baris(ax, labels: list[str], tebal: set[int], warna: dict) -> None:
    """Nama baris di sumbu y, dengan baris di `tebal` (urutan dari atas) dicetak tebal."""
    ax.set_yticks(range(len(labels)), labels)
    for i, label in enumerate(ax.get_yticklabels()):
        label.set_color(warna['tinta'])
        label.set_fontweight('bold' if i in tebal else 'normal')


def jam_terbitan(analisis: str) -> int:
    """Jarak terbit dalam jam bulat dari kolom `analisis` tabel hasil ('+10.3 jam' -> 10)."""
    return round(float(str(analisis).split()[0]))


def label_terbitan(nama: str, jam: int, teks: dict, utama: str = TERBITAN_UTAMA) -> str:
    """Nama baris satu waktu terbit: jaraknya ke jendela, dengan tanda pada terbitan utama."""
    text = teks['sebelum'].format(jam=jam) if jam >= 0 else teks['sesudah'].format(jam=-jam)
    return text + (teks['utama'] if nama == utama else '')


@dataclass(frozen=True)
class Susunan:
    """Isi gambar dua panel bersusun.

    `utama` = skor yang diberi warna aksen dan digambar di panel bawah; `baris` = skor di
    panel atas dari atas ke bawah; `berangka` = skor yang nilainya ditulis; `terbitan` =
    waktu terbit di panel bawah dari yang paling awal; `tepi` = tepi gambar untuk
    `subplots_adjust`, yang bergantung pada panjang nama barisnya. Dengan `lentur`,
    sumbu dilebarkan bila ada selang yang keluar dari `xlim`."""
    utama: str
    baris: tuple[str, ...]
    berangka: frozenset
    terbitan: tuple[str, ...] = TERBITAN
    terbitan_utama: str = TERBITAN_UTAMA
    terbitan_berangka: frozenset = frozenset({TERBITAN[0], TERBITAN_UTAMA, TERBITAN[-1]})
    xlim: tuple[float, float] = (0.38, 0.90)
    ukuran: tuple[float, float] = (7.6, 5.4)
    tepi: tuple[tuple[str, float], ...] = (('left', 0.30), ('right', 0.955), ('top', 0.845), ('bottom', 0.125), ('hspace', 0.34))
    y_sub: float = 0.936
    lentur: bool = False


def gambar_bersusun(skor: pd.DataFrame, terbitan: pd.DataFrame, jam: dict, susunan: Susunan, teks: dict, warna: dict):
    """Dua panel bersusun pada sumbu AUC yang sama, supaya barisnya bisa dibandingkan
    lurus ke bawah.

    `skor` berindeks nama skor (terbitan utama), `terbitan` berindeks nama terbitan (skor
    utama saja), `jam` = jarak terbit tiap terbitan dalam jam. `teks` memuat `judul`,
    `sub`, `catatan`, `judul_skor`, dan `judul_terbitan` yang sudah jadi, nama tiap skor
    di `baris`, pola `sebelum`/`sesudah`/`utama` untuk nama terbitan, dan `desimal`."""
    xlim = susunan.xlim
    if susunan.lentur:
        drawn = [skor.loc[skor.index.intersection(susunan.baris)], terbitan.loc[terbitan.index.intersection(susunan.terbitan)]]
        xlim = batas_x(drawn, susunan.xlim)
    plt.rcParams.update(FONT)
    fig, axes = plt.subplots(2, 1, figsize=susunan.ukuran, sharex=True, facecolor=warna['latar'])
    panel(axes[0], skor, teks['judul_skor'], teks, warna, susunan.baris, {susunan.utama}, susunan.berangka, xlim)
    label_baris(axes[0], [teks['baris'][s] for s in susunan.baris], {susunan.baris.index(susunan.utama)}, warna)
    axes[0].set_xlabel('')
    # Panel bawah: satu skor di semua baris, jadi semuanya berwarna aksen.
    panel(axes[1], terbitan, teks['judul_terbitan'], teks, warna, susunan.terbitan, set(susunan.terbitan), susunan.terbitan_berangka, xlim)
    labels = [label_terbitan(name, jam.get(name, 0), teks, susunan.terbitan_utama) for name in susunan.terbitan]
    label_baris(axes[1], labels, {susunan.terbitan.index(susunan.terbitan_utama)}, warna)
    fig.suptitle(teks['judul'], x=0.012, y=0.985, ha='left', fontsize=11.5, fontweight='bold', color=warna['tinta'])
    fig.text(0.012, susunan.y_sub, teks['sub'], ha='left', va='top', fontsize=8.5, color=warna['tinta2'])
    fig.text(0.012, 0.012, teks['catatan'], ha='left', va='bottom', fontsize=8, color=warna['tinta2'])
    fig.subplots_adjust(**dict(susunan.tepi))
    return fig


def gambar_kasus_silang(table: pd.DataFrame, susunan: Susunan, teks: dict, warna: dict):
    """Gambar dua panel dari tabel hasil uji kasus-silang pada prakiraan yang terekam
    (kolom seperti rq_l4_ringkasan.csv dan rq_f_ringkasan.csv).

    Atas: baris `bagian == 'auc'` pada analisis utama. Bawah: baris `bagian == 'terbitan'`
    untuk skor utama; jarak terbitnya dibaca dari kolom `analisis`. `teks` memuat pola
    `panel_skor` ({jam}), `panel_terbitan`, `kasus`, dan `catatan` ({n_cews})."""
    skor = table[(table['bagian'] == 'auc') & (table['analisis'] == 'utama')].set_index('skor')
    terbitan = table[(table['bagian'] == 'terbitan') & (table['skor'] == susunan.utama)].set_index('terbitan')
    jam = {name: jam_terbitan(terbitan.loc[name, 'analisis']) for name in susunan.terbitan if name in terbitan.index}
    n_cases = int(skor.loc[susunan.utama, 'n_kasus']) if susunan.utama in skor.index else 0
    n_cews = int(skor.loc['cews', 'n_kasus']) if 'cews' in skor.index else 0
    isi = {
        **teks,
        'judul_skor': f"{teks['panel_skor'].format(jam=jam.get(susunan.terbitan_utama, 0))} (n = {n_cases} {teks['kasus']})",
        'judul_terbitan': teks['panel_terbitan'],
        'catatan': teks['catatan'].format(n_cews=n_cews),
    }
    return gambar_bersusun(skor, terbitan, jam, susunan, isi, warna)


def simpan(fig, name: str) -> None:
    """Simpan gambar ke results/ dan tutup."""
    fig.savefig(RESULTS / name, dpi=200, facecolor=fig.get_facecolor())
    plt.close(fig)
    print(f'Tersimpan: {RESULTS / name}')
