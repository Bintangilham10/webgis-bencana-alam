"""Warna dan huruf yang dipakai bersama oleh skrip gambar riset.

Satu aksen untuk SIGAP-L (atau untuk data yang ditonjolkan) dan satu abu-abu untuk
pembanding. Kontras keduanya terhadap latarnya di atas 3:1 pada kedua tema (terang 4,13
dan 3,45; gelap 5,12 dan 4,10). Nama baris atau judul panel selalu ditulis, jadi tidak
ada yang hanya dibedakan oleh warna.
"""

from __future__ import annotations

TEMA = {
    'terang': {'latar': '#ffffff', 'aksen': '#257de0', 'abu': '#8a8a8a', 'tinta': '#191919', 'tinta2': '#666666', 'kisi': '#e7e7e7', 'sumbu': '#c2c2c2'},
    'gelap': {'latar': '#191919', 'aksen': '#338ced', 'abu': '#7a7a7a', 'tinta': '#efefef', 'tinta2': '#9c9c9c', 'kisi': '#303030', 'sumbu': '#474747'},
}
FONT = {'font.family': ['Segoe UI', 'DejaVu Sans'], 'font.size': 9, 'axes.unicode_minus': False}
# Tiga keluaran tiap gambar: (bahasa, tema, akhiran nama berkas).
VARIAN = (('id', 'terang', ''), ('en', 'terang', '_en'), ('en', 'gelap', '_en_gelap'))


def angka(value: float, desimal: str, digit: int = 3) -> str:
    """Angka dengan tanda desimal bahasa itu ("," untuk Indonesia)."""
    return f'{value:.{digit}f}'.replace('.', desimal)


def ribuan(value: int, bahasa: str) -> str:
    """Bilangan bulat dengan pemisah ribuan bahasa itu (1.345 atau 1,345)."""
    text = f'{int(value):,}'
    return text.replace(',', '.') if bahasa == 'id' else text
