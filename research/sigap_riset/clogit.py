"""Regresi logistik bersyarat untuk himpunan berpasangan 1 kasus : m rujukan.

Tiap himpunan (satu kasus beserta rujukannya) punya peluang dasar sendiri yang
tidak ditaksir: kemungkinan bersyaratnya adalah peluang bahwa, di antara anggota
himpunan itu, kasuslah yang terjadi, yaitu exp(x_kasus·β) / Σ exp(x_i·β). Hanya
numpy yang dipakai (venv riset tidak memuat scipy atau statsmodels).
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class Hasil:
    beta: np.ndarray
    galat_baku: np.ndarray
    loglik: float
    n_himpunan: int
    n_baris: int
    iterasi: int
    konvergen: bool


def _susun(X, grup, kasus):
    """Urutkan menurut himpunan dan buang himpunan tanpa kasus atau tanpa rujukan."""
    X = np.asarray(X, float)
    kasus = np.asarray(kasus, bool)
    _, kode = np.unique(np.asarray(grup), return_inverse=True)
    n_kasus = np.bincount(kode, weights=kasus)
    n_semua = np.bincount(kode)
    pakai = ((n_kasus == 1) & (n_semua >= 2))[kode] & np.isfinite(X).all(axis=1)
    # Baris yang nilainya hilang bisa membuat himpunan kehilangan kasus atau rujukannya.
    kode_p, kasus_p = kode[pakai], kasus[pakai]
    ada_kasus = np.bincount(kode_p, weights=kasus_p, minlength=len(n_semua)) == 1
    ada_rujukan = np.bincount(kode_p, weights=~kasus_p, minlength=len(n_semua)) >= 1
    pakai[pakai] = (ada_kasus & ada_rujukan)[kode_p]
    order = np.argsort(kode[pakai], kind='mergesort')
    X, kode, kasus = X[pakai][order], kode[pakai][order], kasus[pakai][order]
    awal = np.flatnonzero(np.r_[True, kode[1:] != kode[:-1]]) if len(kode) else np.array([], int)
    indeks = np.repeat(np.arange(len(awal)), np.diff(np.r_[awal, len(kode)])) if len(kode) else np.array([], int)
    return X, kasus, awal, indeks


def _nilai(beta, X, kasus, awal, indeks):
    eta = X @ beta
    puncak = np.maximum.reduceat(eta, awal)
    e = np.exp(eta - puncak[indeks])
    jumlah = np.add.reduceat(e, awal)
    w = e / jumlah[indeks]
    loglik = float(np.sum(eta[kasus] - puncak - np.log(jumlah)))
    rata = np.add.reduceat(w[:, None] * X, awal, axis=0)
    gradien = X[kasus].sum(axis=0) - rata.sum(axis=0)
    informasi = X.T @ (w[:, None] * X) - rata.T @ rata
    return loglik, gradien, informasi


def fit(X, grup, kasus, ridge: float = 1e-8, maks_iterasi: int = 100, toleransi: float = 1e-9) -> Hasil:
    """Taksiran kemungkinan maksimum bersyarat dengan Newton–Raphson.

    X: matriks fitur (n × p); grup: penanda himpunan tiap baris; kasus: True untuk
    baris kasus. Himpunan yang tidak punya tepat satu kasus dan sedikitnya satu
    rujukan (setelah baris bernilai hilang dibuang) tidak ikut dihitung."""
    X, kasus, awal, indeks = _susun(X, grup, kasus)
    p = X.shape[1]
    if not len(awal):
        nan = np.full(p, np.nan)
        return Hasil(nan, nan, np.nan, 0, 0, 0, False)
    beta = np.zeros(p)
    loglik, gradien, informasi = _nilai(beta, X, kasus, awal, indeks)
    konvergen = False
    iterasi = 0
    for iterasi in range(1, maks_iterasi + 1):
        langkah = np.linalg.solve(informasi + ridge * np.eye(p), gradien)
        ukuran = 1.0
        while True:
            calon = beta + ukuran * langkah
            loglik_baru, gradien_baru, informasi_baru = _nilai(calon, X, kasus, awal, indeks)
            if loglik_baru >= loglik - 1e-12 or ukuran < 1e-8:
                break
            ukuran /= 2
        selisih = loglik_baru - loglik
        beta, loglik, gradien, informasi = calon, loglik_baru, gradien_baru, informasi_baru
        if abs(selisih) < toleransi and np.max(np.abs(ukuran * langkah)) < 1e-6:
            konvergen = True
            break
    kovarian = np.linalg.pinv(informasi + ridge * np.eye(p))
    return Hasil(beta, np.sqrt(np.clip(np.diag(kovarian), 0, None)), loglik, len(awal), len(X), iterasi, konvergen)


def loglik(beta, X, grup, kasus) -> float:
    """Log-kemungkinan bersyarat pada β tertentu (untuk pemeriksaan dan uji)."""
    X, kasus, awal, indeks = _susun(X, grup, kasus)
    return _nilai(np.asarray(beta, float), X, kasus, awal, indeks)[0] if len(awal) else np.nan
