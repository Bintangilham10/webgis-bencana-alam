"""Inventaris CEWS Desember 2026 dan validasi transkripsi terpisah. Tanpa akses jaringan."""

import argparse
import csv
import hashlib
import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ARSIP = ROOT / "research/data/arsip/bmkg-cews/2026/12"
WILAYAH = {w["kode"]: w["nama"] for w in json.loads((ROOT / "recorder/data/wilayah.json").read_text(
    encoding="utf-8")) if w["tingkat"] != "provinsi"}
KOLOM = ["periode", "kode", "nama", "level"]
LEVEL = ["aman", "waspada", "siaga", "awas"]


def sidik(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def periksa(rows, periode):
    if len(WILAYAH) != 514:
        raise ValueError("Daftar acuan harus memuat 514 kabupaten/kota.")
    kode = set()
    hitung = Counter()
    kosong = []
    for no, row in enumerate(rows, 2):
        if None in row or None in row.values() or row["periode"] != periode:
            raise ValueError(f"Baris {no} tidak utuh atau periode salah.")
        k = row["kode"]
        if not k or k not in WILAYAH or WILAYAH[k] != row["nama"] or k in kode:
            raise ValueError(f"Baris {no} duplikat atau kode dan nama wilayah tidak cocok.")
        kode.add(k)
        nilai = row["level"].strip().lower()
        if not nilai:
            kosong.append(k)
        elif nilai not in LEVEL:
            raise ValueError(f"Baris {no} berisi level tidak dikenal.")
        else:
            hitung[nilai] += 1
    if kosong or kode != set(WILAYAH):
        raise ValueError(f"{len(kosong)} level kosong, {len(set(WILAYAH) - kode)} kode tidak tercantum.")
    return {k: hitung[k] for k in LEVEL}


def periksa_produk(data, nomor):
    d = {"year": 2026, "month": 12, "num": nomor}
    if data["dasarian"] != d or data["layer"] != "pcht_das":
        raise ValueError("Produk atau periode salah.")
    waktu = datetime.fromisoformat(data["first_seen_at"])
    if waktu.tzinfo is None:
        raise ValueError("Waktu perekaman harus mencantumkan zona waktu.")
    levels = data["levels"]
    if set(levels) != set(LEVEL) or not all(isinstance(v, list) for v in levels.values()):
        raise ValueError("Diperlukan empat daftar level CEWS.")
    if data["counts"] != {k: len(v) for k, v in levels.items()}:
        raise ValueError("Jumlah baris tidak cocok dengan metadata produk.")
    periode = f"2026-12-D{nomor}"
    rows = []
    tambahan = []
    for level, records in levels.items():
        for w in records:
            k = w["kode"]
            if k is None:
                tambahan.append(w["kab_kota"])
            else:
                rows.append(dict(periode=periode, kode=k, nama=WILAYAH.get(k), level=level))
    hitung = periksa(rows, periode)
    return waktu.astimezone(timezone.utc).isoformat(), hitung, tambahan


def inventaris():
    if not ARSIP.is_dir():
        raise ValueError("Direktori arsip lokal Desember tidak ditemukan.")
    for n in (1, 2, 3):
        periode = f"2026-12-D{n}"
        files = sorted(ARSIP.glob(f"dasarian-{n}__*.json"))
        if not files:
            print(periode, "tidak terarsip")
        for file in files:
            data = json.loads(file.read_text(encoding="utf-8"))
            waktu, hitung, tambahan = periksa_produk(data, n)
            print(periode, waktu, hitung, "tanpa kode", tambahan, "SHA-256 lokal", sidik(file))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("nomor", nargs="?", type=int, choices=(1, 2, 3))
    parser.add_argument("--kosong", action="store_true", help="Cetak format kerja kosong ke stdout.")
    parser.add_argument("--csv", type=Path)
    parser.add_argument("--asli", type=Path)
    args = parser.parse_args()
    if args.nomor is None and not (args.kosong or args.csv or args.asli):
        return inventaris()
    if args.nomor is None or (args.kosong and (args.csv or args.asli)):
        parser.error("Pilih nomor dasarian dengan --kosong atau dengan --csv dan --asli.")
    periode = f"2026-12-D{args.nomor}"
    if args.kosong:
        sys.stdout.reconfigure(encoding="utf-8", newline="")
        writer = csv.writer(sys.stdout, lineterminator="\n")
        writer.writerow(KOLOM)
        writer.writerows([periode, kode, nama, ""] for kode, nama in WILAYAH.items())
        return
    if not args.csv or not args.asli or not args.asli.stat().st_size or sidik(args.asli) == sidik(args.csv):
        parser.error("Diperlukan transkripsi CSV dan berkas asli terpisah yang tidak kosong.")
    with args.csv.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f, strict=True)
        if reader.fieldnames != KOLOM:
            raise ValueError("Kolom harus sesuai templat.")
        print("Transkripsi manual", periode, periksa(reader, periode))
    print("SHA-256 asli", sidik(args.asli))
    print("SHA-256 transkripsi", sidik(args.csv))
    print("Struktur lengkap. Isi dan waktu terbit masih perlu dicocokkan dengan BMKG.")


if __name__ == "__main__":
    try:
        main()
    except (csv.Error, ValueError, OSError, KeyError, TypeError) as exc:
        raise SystemExit(f"Pemeriksaan berhenti. {exc}") from exc
