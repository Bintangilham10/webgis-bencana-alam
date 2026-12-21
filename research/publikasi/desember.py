"""Cek jadwal dan metadata arsip Desember tanpa menjalankan analisis."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import argparse
import json
import subprocess

ROOT = Path(__file__).resolve().parents[2]
UTC = timezone.utc
WIB = timezone(timedelta(hours=7))
AWAL_B = datetime(2027, 1, 3, tzinfo=WIB)
BEKU_G = datetime(2027, 1, 3, tzinfo=UTC)
REF = "refs/remotes/origin/arsip-data"


def git(*args):
    return subprocess.check_output(["git", "--no-lazy-fetch", *args], cwd=ROOT, encoding="utf-8").strip()


def pertama(rows, batas):
    """Terima commit pertama hanya bila riwayat melintasi batas, termasuk pada klon dangkal."""
    last = None
    for row in rows:
        stamp, sha = row.split()
        if int(stamp) < batas.timestamp():
            return last
        last = sha
    return None


def ada_siklus(paths, d, jam):
    prefix = f"sigap-indikasi/{d:%Y/%m/%d}/{jam}Z"
    return all(prefix + suffix in paths for suffix in (".json", "-hujan.jsonl"))


def periksa():
    sha = git("rev-parse", "--verify", REF)
    cap = datetime.fromisoformat(git("show", "-s", "--format=%cI", sha))
    now = datetime.now(UTC)
    print(f"Arsip lokal {sha} ({cap.astimezone(WIB).isoformat()})")
    paths = set(git("ls-tree", "-r", "--name-only", sha, "--", "sigap-indikasi", "synop",
                    "open-meteo-ens", "berita-banjir", "berita-longsor", "bmkg-cews").splitlines())
    days = [date(2026, 12, day) for day in range(1, 32)]
    n = sum(ada_siklus(paths, d, h) for d in days for h in ("00", "12"))
    print(f"Pasangan berkas siklus 00Z/12Z bertanggal Desember (UTC) {n}/62")
    for folder, dates in [("synop", [d + timedelta(days=1) for d in days]), ("open-meteo-ens", days)]:
        total = sum(f"{folder}/{d:%Y/%m/%d}.jsonl" in paths for d in dates)
        print(f"Berkas harian {folder} ({dates[0]} hingga {dates[-1]}) {total}/{len(dates)}")
    for hazard in ("longsor", "banjir"):
        exists = any(p.startswith(f"berita-{hazard}/2026/12/") and p.endswith(".json") for p in paths)
        print(f"Folder berita Desember {hazard} memiliki berkas: {exists}")
    periods = [i for i in (1, 2, 3) if any(p.startswith(f"bmkg-cews/2026/12/dasarian-{i}__") for p in paths)]
    print(f"Dasarian CEWS terekam {periods}. Periode kosong tetap dianggap tidak tersedia.")
    backfill = ROOT / "research/data/arsip-mundur/berita-banjir/status-mundur.json"
    complete = json.loads(backfill.read_text(encoding="utf-8")).get("selesai", {}) if backfill.exists() else {}
    missing = [str(d) for d in days[2:7] if d.isoformat() not in complete]
    print("Kueri isi mundur banjir 3–7 Desember tanpa tanda selesai:", ", ".join(missing) or "nihil")

    # Tidak membaca berkas gempa ataupun menghitung jumlahnya.
    open_b = AWAL_B <= cap <= now
    print("RQ-L4, RQ-F, RQ-H:", "waktu terpenuhi" if open_b else "tunggu 3 Jan 2027 00.00 WIB dan arsip sesudahnya")
    frozen = None
    if BEKU_G <= cap <= now:
        history = git("rev-list", "--first-parent", "--timestamp", "--max-count=12000", sha)
        frozen = pertama(history.splitlines(), BEKU_G)
        if frozen and not git("ls-tree", "-d", "--name-only", frozen, "--", "bmkg-gempa/gempadirasakan"):
            frozen = None
        print("RQ-G:", frozen or "periksa riwayat di sekitar batas waktu dan folder gempa dirasakan")
    else:
        print("RQ-G: tunggu 3 Jan 2027 07.00 WIB dan commit pertama mulai waktu itu")
    print("Status waktu hanya membuka pemeriksaan inventaris. Kelengkapan isi belum diuji.")
    return bool(open_b and frozen)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--wajib-waktu", action="store_true", help="kode 2 bila salah satu jadwal atau arsip beku masih tertunda")
    opts = cli.parse_args()
    ready = periksa()
    if opts.wajib_waktu and not ready:
        raise SystemExit(2)
