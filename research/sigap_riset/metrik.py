"""Metrik verifikasi untuk desain kasus-kontrol berpasangan (PROTOKOL.md bagian 5)."""

from __future__ import annotations

import numpy as np
import pandas as pd

BOOTSTRAP_N = 2000
BOOTSTRAP_SEED = 20260927


def concordance(case_score: float, control_scores: np.ndarray) -> float:
    """Peluang skor kasus > skor kontrol, seri dihitung setengah."""
    if len(control_scores) == 0:
        return np.nan
    return float(np.mean((case_score > control_scores) + 0.5 * (case_score == control_scores)))


def rank_average(values: np.ndarray) -> np.ndarray:
    """Peringkat (mulai 1) dengan rata-rata untuk nilai seri."""
    order = np.argsort(values, kind='mergesort')
    ranks = np.empty(len(values))
    _, first, counts = np.unique(values[order], return_index=True, return_counts=True)
    ranks[order] = np.repeat(first + (counts + 1) / 2, counts)
    return ranks


def pooled_auc(cases: np.ndarray, controls: np.ndarray) -> float:
    """AUC gabungan (Mann–Whitney): semua kasus vs semua kontrol."""
    cases, controls = np.asarray(cases, float), np.asarray(controls, float)
    if not len(cases) or not len(controls):
        return np.nan
    ranks = rank_average(np.concatenate([cases, controls]))
    return float((ranks[: len(cases)].sum() - len(cases) * (len(cases) + 1) / 2) / (len(cases) * len(controls)))


def per_case(sample: pd.DataFrame, score: str, control_kind: str, threshold_low: int = 2, threshold_high: int = 3) -> pd.DataFrame:
    """Satu baris per kasus: konkordansi dengan kontrolnya sendiri dan jumlah peringatan."""
    rows = []
    cases = sample[sample['jenis'] == 'kasus'].set_index('kasus_id')
    controls = sample[sample['jenis'] == control_kind]
    for case_id, group in controls.groupby('kasus_id'):
        if case_id not in cases.index:
            continue
        s = float(cases.at[case_id, score])
        c = group[score].to_numpy(float)
        rows.append({
            'kasus_id': case_id,
            'konkordansi': concordance(s, c),
            'kasus_skor': s,
            'n_kontrol': len(c),
            'kasus_peringatan_2': float(s >= threshold_low),
            'kasus_peringatan_3': float(s >= threshold_high),
            'kontrol_peringatan_2': float((c >= threshold_low).sum()),
            'kontrol_peringatan_3': float((c >= threshold_high).sum()),
        })
    return pd.DataFrame(rows)


def summarize(cases: pd.DataFrame) -> dict:
    """AUC berpasangan, POD, POFD, TSS, dan rasio frekuensi dari tabel per_case."""
    n_controls = cases['n_kontrol'].sum()
    result = {'n_kasus': len(cases), 'n_kontrol': int(n_controls), 'auc': cases['konkordansi'].mean()}
    for t in (2, 3):
        pod = cases[f'kasus_peringatan_{t}'].mean()
        pofd = cases[f'kontrol_peringatan_{t}'].sum() / n_controls if n_controls else np.nan
        result |= {f'pod_{t}': pod, f'pofd_{t}': pofd, f'tss_{t}': pod - pofd, f'rasio_frekuensi_{t}': pod / pofd if pofd else np.nan}
    return result


def bootstrap_ci(cases: pd.DataFrame, statistic, n: int = BOOTSTRAP_N, seed: int = BOOTSTRAP_SEED) -> tuple[float, float]:
    """CI 95% bootstrap klaster: kasus diambil ulang beserta kontrolnya."""
    if len(cases) < 2:
        return np.nan, np.nan
    rng = np.random.default_rng(seed)
    values = [statistic(cases.iloc[rng.integers(0, len(cases), len(cases))]) for _ in range(n)]
    lo, hi = np.nanpercentile(values, [2.5, 97.5])
    return float(lo), float(hi)


# ---------- Skor kontinu dan beberapa jenis kontrol sekaligus (PROTOKOL_LONGSOR.md) ----------

def konkordansi_kasus(sample: pd.DataFrame, score: str, kinds: tuple[str, ...]) -> pd.DataFrame:
    """Satu baris per kasus: konkordansi skor kasus dengan kontrolnya (jenis di `kinds`).

    Baris yang skornya kosong dibuang lebih dulu; kasus tanpa skor atau tanpa kontrol
    yang tersisa tidak ikut. Indeks keluaran = kasus_id."""
    valid = sample[sample[score].notna()]
    cases = valid[valid['jenis'] == 'kasus'].drop_duplicates('kasus_id').set_index('kasus_id')[score]
    controls = valid[valid['jenis'].isin(kinds) & valid['kasus_id'].isin(cases.index)]
    rows = {
        case_id: (concordance(float(cases[case_id]), group[score].to_numpy(float)), len(group))
        for case_id, group in controls.groupby('kasus_id')
    }
    out = pd.DataFrame.from_dict(rows, orient='index', columns=['konkordansi', 'n_kontrol'])
    out.index.name = 'kasus_id'
    return out


def rata_ci(values, level: float = 0.95, n: int = BOOTSTRAP_N, seed: int = BOOTSTRAP_SEED, klaster=None) -> tuple[float, float, float]:
    """Rata-rata nilai per kasus beserta selang kepercayaan bootstrap.

    Dipakai untuk AUC berpasangan (rata-rata konkordansi) dan untuk selisih dua AUC
    pada kasus yang sama (rata-rata selisih konkordansi). Tanpa `klaster`, kasus
    diambil ulang satu per satu. Dengan `klaster` (satu penanda per kasus), kasus
    dalam satu klaster diambil ulang bersama; ini dipakai bila beberapa kasus
    terjadi pada hari dan kab/kota yang sama dan karena itu tidak saling bebas."""
    values = np.asarray(values, float)
    keep = np.isfinite(values)
    values = values[keep]
    if len(values) < 2:
        return (float(values.mean()) if len(values) else np.nan), np.nan, np.nan
    rng = np.random.default_rng(seed)
    if klaster is None:
        means = values[rng.integers(0, len(values), (n, len(values)))].mean(axis=1)
    else:
        _, codes = np.unique(np.asarray(klaster, str)[keep], return_inverse=True)
        sums, counts = np.bincount(codes, weights=values), np.bincount(codes)
        if len(sums) < 2:
            return float(values.mean()), np.nan, np.nan
        pick = rng.integers(0, len(sums), (n, len(sums)))
        means = sums[pick].sum(axis=1) / counts[pick].sum(axis=1)
    tail = (1 - level) / 2 * 100
    lo, hi = np.percentile(means, [tail, 100 - tail])
    return float(values.mean()), float(lo), float(hi)


def rata_klaster(values, klaster) -> tuple[np.ndarray, np.ndarray]:
    """Rata-rata nilai di dalam tiap klaster: (rata-rata per klaster, penanda klaster).
    Dipakai untuk analisis yang memberi tiap klaster bobot yang sama."""
    values = np.asarray(values, float)
    keep = np.isfinite(values)
    labels, codes = np.unique(np.asarray(klaster, str)[keep], return_inverse=True)
    return np.bincount(codes, weights=values[keep]) / np.bincount(codes), labels


def pod_pofd(sample: pd.DataFrame, score: str, kinds: tuple[str, ...], threshold: float) -> dict:
    """POD (kasus dengan skor ≥ ambang), POFD (kontrol dengan skor ≥ ambang), dan TSS."""
    valid = sample[sample[score].notna()]
    cases = valid[valid['jenis'] == 'kasus']
    controls = valid[valid['jenis'].isin(kinds) & valid['kasus_id'].isin(cases['kasus_id'])]
    cases = cases[cases['kasus_id'].isin(controls['kasus_id'])]
    if cases.empty or controls.empty:
        return {'pod': np.nan, 'pofd': np.nan, 'tss': np.nan}
    pod = float((cases[score] >= threshold).mean())
    pofd = float((controls[score] >= threshold).mean())
    return {'pod': pod, 'pofd': pofd, 'tss': pod - pofd}
