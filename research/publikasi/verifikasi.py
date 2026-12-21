"""Reproduce study tables from the frozen inputs without updating research/results.

Run with research/.venv/Scripts/python research/publikasi/verifikasi.py.
Only the study's local caches and existing Git objects are used. The additional
influence diagnostic is descriptive and does not modify protocol decisions.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from unittest.mock import patch

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))

from sigap_riset import arsip, cews
from sigap_riset.paths import RESULTS

ARCHIVE = "5b0aef1066327b3b3f10d2aa533683b75d41df9d"


def compare(name, frame):
    """Compare shape, keys, NA locations and every numeric column after CSV round trip."""
    from io import StringIO
    ref = RESULTS / name
    expected = pd.read_csv(ref)
    got = pd.read_csv(StringIO(frame.to_csv(index=False)))
    pd.testing.assert_frame_equal(got, expected, check_dtype=False, rtol=0, atol=1e-12)
    print(f"{name} OK ({len(got)} rows)", flush=True)
    return {"file": name, "rows": len(got), "columns": len(got.columns),
            "sha256_lf": hashlib.sha256(ref.read_bytes().replace(b"\r\n", b"\n")).hexdigest()}


def historical(tmp):
    study = importlib.import_module("05_uji_longsor")
    with patch.object(study, "RESULTS", tmp), patch.object(sys, "argv", [study.__file__]):
        study.main()
    name = "rq_l23_ringkasan.csv"
    return compare(name, pd.read_csv(tmp / name))


def influence(sample, case_label, reference_label, metric):
    """Independent per-case matched concordance, then delete one date or unit at a time."""
    records = []
    for key, group in sample.groupby("kasus_id"):
        event = group[group.jenis == case_label]
        if len(event) != 1:
            raise ValueError(f"Expected exactly one index window for {key}")
        row = event.iloc[0]
        controls = group.loc[group.jenis == reference_label, metric].dropna()
        if controls.empty or pd.isna(row[metric]):
            continue
        if len(group.satuan.unique()) != 1 or group.akhir.duplicated().any():
            raise ValueError(f"Non-matched or duplicated windows in {key}")
        score = ((row[metric] > controls).sum() + 0.5 * (row[metric] == controls).sum()) / len(controls)
        records.append((row.akhir, row.satuan, score, len(controls)))
    data = pd.DataFrame(records, columns=["date", "unit", "score", "controls"])
    result = {"n": len(data), "n_reference_windows": int(data.controls.sum()),
              "auc": float(data.score.mean())}
    for col in ("date", "unit"):
        sums = data.groupby(col).score.agg(["sum", "count"])
        if len(sums) < 2:
            raise ValueError(f"Need at least two {col} clusters")
        deleted = (data.score.sum() - sums["sum"]) / (len(data) - sums["count"])
        result[col] = {"clusters": len(sums), "min": float(deleted.min()), "max": float(deleted.max())}
    return result


def local_archive(folder, commit):
    if commit != ARCHIVE:
        raise ValueError("Archive differs from the study snapshot")
    return arsip.extract(folder, fetch=False, commit=commit)


def episodes(hazard):
    study = importlib.import_module("08_verifikasi_prakiraan")
    study.pilih_kajian(hazard)
    part = study.bagian_dari("a", None)
    study.kunci_uji(part)
    commit = study.commit_inventaris(part)
    with patch.object(study, "salin_arsip", local_archive):
        items, _ = study.muat_berita_kajian(part, commit)
        ens = study.muat_ensemble(commit)
    areas = study.berita.muat_wilayah()
    mapping = study.berita.peta_satuan(areas)
    table = study.tabel_inventaris(items, areas, part)
    study.pastikan_daftar_sama(part, table, commit)
    scores, cycles = study.skor_semua_siklus(arsip.ARCHIVE_DIR / "sigap-indikasi", mapping)
    study.pastikan_cocok(cycles)
    results, _, cases = study.analisis(part, items, areas, scores, cews.load_levels(),
                                       None, ens, study.muat_daftar_longsor(part))
    prefix = study.KAJIAN.stem
    reports = [compare(f"{prefix}_ringkasan.csv", results), compare(f"{prefix}_kasus.csv", cases)]
    all_windows = study.tabel_semua_jendela(scores, sorted(set(mapping.values())), part, study.LEBAR, study.UTAMA)
    frozen = study.AMBANG_BEKU[study.KAJIAN.nama]
    diff = study.beda_ambang(study.ambang_periode(all_windows), frozen)
    if diff:
        raise ValueError(diff)
    info = study.info_kasus(table)
    sample = study.susun_sampel(table, scores, study.LEBAR, study.UTAMA)
    comparison = pd.DataFrame(study.analisis_pembanding(table, scores, sample, info, all_windows, frozen, periode=False))
    reports.append(compare(f"{prefix}_pembanding.csv", comparison))
    checks = {}
    for metric in ("skor_pemicu", "hujan_1hari", "hujan_3hari"):
        check = influence(sample, study.KASUS, study.RUJUKAN, metric)
        row = comparison[(comparison.bagian == "pembanding_auc") &
                         (comparison.analisis == "utama") & (comparison.skor == metric)]
        if len(row) != 1 or abs(check["auc"] - row.iloc[0].nilai) > 1e-12 or check["n"] != row.iloc[0].n_kasus:
            raise ValueError(f"Cannot reproduce concordance for {hazard} {metric}")
        checks[metric] = check
    return {"tables": reports, "cycles": len(cycles), "cells": int(cycles.sel.sum()),
            "mismatches": int(cycles.beda.sum()), "exploratory_deletion": checks}


def rainfall():
    study = importlib.import_module("14_verifikasi_hujan")
    part = study.BAGIAN_A
    study.kunci_uji(part)
    commit = study.commit_inventaris(part)
    local_archive("synop", commit)
    obs = study.baca_amatan(part)
    study.pastikan_amatan_sama(obs, study.tabel_amatan(arsip.ARCHIVE_DIR / "synop", part), commit)
    closest = study.titik_terdekat(study.synop.muat_stasiun(), study.indikasi.titik_per_kode(study.indikasi.muat_titik()))
    scores, near, cycles = study.skor_semua_siklus(arsip.ARCHIVE_DIR / "sigap-indikasi", closest)
    study.pastikan_cocok(cycles)
    with patch.object(study, "salin_arsip", local_archive):
        ens = study.muat_ensemble(commit)
    threshold = round(study.ambang_setara(study.susun_sampel(obs, scores, near, study.UTAMA)), 1)
    if threshold != json.loads((RESULTS / "rq_h_ambang.json").read_text(encoding="utf-8"))["ambang_mm"]:
        raise ValueError("Rainfall threshold differs from the frozen value")
    output, _, main = study.analisis(part, obs, scores, near, closest, ens, cews.load_levels(), threshold, False)
    return [compare("rq_h_ringkasan.csv", output), compare("rq_h_hari_stasiun.csv", main)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--studi", nargs="+", choices=["historis", "longsor", "banjir", "hujan"],
                        default=["historis", "longsor", "banjir", "hujan"])
    args = parser.parse_args()
    report = {"archive": ARCHIVE, "atol": 1e-12}
    with TemporaryDirectory(prefix="sigap-replay-") as directory:
        temp = Path(directory)
        with patch.object(arsip, "ARCHIVE_DIR", temp / "archive"), patch.object(cews, "ARCHIVE_DIR", temp / "archive"):
            local_archive("bmkg-cews", ARCHIVE)
            if "historis" in args.studi:
                report["historis"] = historical(temp)
            if set(args.studi) - {"historis"}:
                local_archive("sigap-indikasi", ARCHIVE)
            for hazard in ("longsor", "banjir"):
                if hazard in args.studi:
                    report[hazard] = episodes(hazard)
            if "hujan" in args.studi:
                report["hujan"] = rainfall()
    data = json.dumps(report, indent=2, allow_nan=False) + "\n"
    if len(report) == 6:
        (HERE / "verifikasi.json").write_text(data, encoding="utf-8")
    else:
        print(data)


if __name__ == "__main__":
    main()
