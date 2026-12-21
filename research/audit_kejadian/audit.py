"""Audit manusia RQ-L4 dan RQ-F bagian A, tanpa menulis ke results/ atau arsip."""
from __future__ import annotations

import argparse
import csv
import hashlib
import importlib
import io
import math
import subprocess
import sys
import tarfile
import tempfile
import zipfile
from datetime import date
from pathlib import Path

import pandas as pd

FOLDER = Path(__file__).resolve().parent
RESEARCH = FOLDER.parent
sys.path.insert(0, str(RESEARCH))
v = importlib.import_module("08_verifikasi_prakiraan")

KUNCI = {
    "longsor": "03f8b25b7acb716c8f91ede4d479242a426f2155",
    "banjir": "516562b00a8df93e1376e003c9c6e3b60283e42c",
}
MINIMUM = 60


def git(*args):
    return subprocess.run(["git", *args], cwd=RESEARCH.parent, stdout=subprocess.PIPE, check=True).stdout


def acuan(bahaya):
    """Urutan dan metadata asli. Lembar kerja lokal boleh berisi penilaian."""
    v.pilih_kajian(bahaya)
    berkas = f"research/results/{v.KAJIAN.stem}_audit.csv"
    asli = git("show", f"{KUNCI[bahaya]}:{berkas}").decode("utf-8-sig")
    return list(csv.DictReader(io.StringIO(asli)))


def validasi(data: bytes, asli: list[dict], bahaya: str):
    """Hanya empat kolom jawaban boleh berubah. Tanggal kejadian boleh tidak diketahui."""
    reader = csv.DictReader(io.StringIO(data.decode("utf-8-sig")), strict=True)
    if reader.fieldnames != list(asli[0]):
        raise ValueError("Kolom tidak sesuai. Gunakan CSV unduhan asli dari formulir bahaya ini.")
    rows = list(reader)
    if len(rows) != len(asli):
        raise ValueError(f"Diperlukan {len(asli)} baris termasuk yang belum dinilai, ditemukan {len(rows)}.")
    kurang, kosong, parsial = [], [], []
    baru, tanggal, lokasi, catatan = v.formulir_audit.kolom_isian(bahaya)
    for no, (row, ref) in enumerate(zip(rows, asli), 1):
        if None in row or None in row.values():
            raise ValueError(f"No. {no} memiliki jumlah kolom yang salah.")
        if any(row[key] != ref[key] for key in v.formulir_audit.KOLOM_LEMBAR):
            raise ValueError(f"No. {no} berbeda dari daftar asli. Periksa urutan, ID, dan sumber.")
        nilai, tempat = row[baru].strip().lower(), row[lokasi].strip().lower()
        hari = row[tanggal].strip()
        if any(x not in ("", "ya", "tidak") for x in (nilai, tempat)):
            raise ValueError(f"No. {no} hanya menerima ya/tidak atau kosong untuk keputusan.")
        if hari:
            try:
                t = date.fromisoformat(hari)
            except ValueError:
                raise ValueError(f"No. {no} perlu tanggal sah YYYY-MM-DD.") from None
            if hari != t.isoformat() or hari > ref["awal"]:
                raise ValueError(f"No. {no} perlu YYYY-MM-DD paling lambat hari berita {ref['awal']}.")
        if not nilai or (nilai == "ya" and not tempat):
            kurang.append(no)
            if nilai or hari or tempat or row[catatan].strip():
                parsial.append(no)
        if nilai == "ya" and not hari:
            kosong.append(no)
    return kurang, kosong, parsial


def periksa(bahaya, data):
    asli = acuan(bahaya)
    kurang, tanpa_tanggal, parsial = validasi(data, asli, bahaya)
    wajib = [n for n in kurang if n <= MINIMUM]
    print(f"{bahaya.capitalize()} | {len(asli) - len(kurang)}/{len(asli)} dinilai | "
          f"{MINIMUM - len(wajib)}/{MINIMUM} pertama | {len(tanpa_tanggal)} kejadian baru tanpa tanggal")
    if wajib:
        print("  Nomor awal yang perlu dilengkapi", ", ".join(map(str, wajib[:10])))
    if parsial:
        print("  Isian parsial", ", ".join(map(str, parsial)))
    return not wajib and not parsial


def arsip(folder, nama):
    """Baca objek Git di commit arsip yang dipakai skrip 08. Tidak perlu checkout."""
    data = git("archive", v.BAGIAN_A.arsip, nama)
    with tarfile.open(fileobj=io.BytesIO(data)) as tar:
        tar.extractall(folder, filter="data")
    return folder / nama


def buat_paket(folder, wilayah):
    isi = {"BACA_DULU.txt": (FOLDER / "petunjuk.txt").read_text(encoding="utf-8")}
    for bahaya in KUNCI:
        asli = acuan(bahaya)
        bagian = v.bagian_dari("a", None)
        if bahaya == "longsor":
            items = v.berita.muat_berita(arsip(folder, "berita-longsor"))
        else:
            items = v.berita.muat_berita_beku(v.berkas_berita_beku())
        table = v.tabel_inventaris(items, wilayah, bagian)
        v.pastikan_daftar_sama(bagian, table, bagian.arsip)
        sheet = v.lembar_audit(items, wilayah, table)
        if sheet.astype(str).to_dict("records") != asli:
            raise ValueError(f"Lembar {bahaya} yang dibuat ulang berbeda dari yang dikunci.")
        page = v.halaman_audit(items, wilayah, sheet, bagian)
        # Pisahkan penyimpanan di peramban dari formulir lokal lama dan jangan
        # mengarahkan penilai menimpa lembar beku sebelum pemeriksaan.
        awal = page.index("Setelah selesai, atau kapan pun")
        akhir = page.index("</p>", awal)
        page = (page[:awal] + "Prioritaskan nomor 1–60. Unduh CSV secara berkala dan "
                "serahkan salinan akhir ke peneliti. Lihat BACA_DULU.txt." + page[akhir:])
        page = page.replace("'sigap-audit:'", "'sigap-audit-A-2026:'")
        isi[f"{bagian.stem}_audit.html"] = page
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for nama, teks in isi.items():
            z.writestr(zipfile.ZipInfo(nama), teks, compress_type=zipfile.ZIP_DEFLATED)
    return buf.getvalue()


def sampel(bahaya, folder_siklus, wilayah):
    """Hitung ulang tiga skor dan syarat pencocokan arsip, termasuk 95% CI."""
    v.pilih_kajian(bahaya)
    bagian = v.bagian_dari("a", None)
    v.kunci_uji(bagian)
    tabel = pd.read_csv(bagian.berkas(v.BERKAS_KEJADIAN), dtype=str, keep_default_na=False)
    daftar = git("show", f"{KUNCI[bahaya]}:research/results/{bagian.stem}_kejadian.csv")
    if not tabel.equals(pd.read_csv(io.BytesIO(daftar), dtype=str, keep_default_na=False)):
        raise ValueError("Daftar kejadian atau rujukan berubah sejak pembekuan.")
    skor, siklus = v.skor_semua_siklus(folder_siklus, v.berita.peta_satuan(wilayah))
    v.pastikan_cocok(siklus)
    if v.siklus_hilang(siklus, bagian):
        raise ValueError("Siklus tidak lengkap.")
    data = v.susun_sampel(tabel, skor, v.LEBAR, v.UTAMA)
    tanggal = v.info_kasus(tabel)["klaster_tanggal"]
    ringkasan = pd.read_csv(bagian.berkas("ringkasan.csv"))
    dasar = ringkasan.query("bagian == 'auc' and analisis == 'utama'").set_index("skor")
    for nama in v.SKOR_SENSITIVITAS:
        hasil = v.auc(data, nama, tanggal)
        if not all(math.isclose(x, dasar.at[nama, k], abs_tol=1e-12, rel_tol=0) for k, x in hasil.items()):
            raise ValueError(f"Perhitungan ulang {nama} berbeda dari hasil utama.")
    print(f"{bahaya.capitalize()} | {len(siklus)} siklus | ketiga AUC, interval, jumlah kasus dan klaster cocok.")
    return data, tanggal


def sensitivitas(bahaya, file, data, tanggal):
    v.pilih_kajian(bahaya)
    audit = v.baca_audit(file)
    info = v.ringkas_audit(audit)
    hasil = []
    for kelompok, ids in [("diaudit (semua)", audit["id"]), ("lolos audit manual", audit.loc[audit["lolos"], "id"])]:
        subset = data[data["kasus_id"].isin(ids)]
        for nama in v.SKOR_SENSITIVITAS:
            hasil.append({"bahaya": bahaya, "arsip": v.BAGIAN_A.arsip,
                          "sha256_lembar": hashlib.sha256(file.read_bytes()).hexdigest(),
                          "terbitan": v.UTAMA.nama, **info, "kelompok": kelompok, "skor": nama,
                          **v.auc(subset, nama, tanggal)})
    return hasil


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for nama in KUNCI:
        parser.add_argument(f"--{nama}", type=Path, help="CSV hasil penilaian manusia dari formulir")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--paket", type=Path, help="Buat ZIP tanpa skor dan tanpa jawaban")
    mode.add_argument("--verifikasi", action="store_true", help="Ulangi AUC utama untuk kedua bahaya")
    mode.add_argument("--analisis", type=Path, help="CSV baru untuk sensitivitas setelah penilaian manusia")
    args = parser.parse_args()
    jalur = {k: getattr(args, k) for k in KUNCI if getattr(args, k)}
    if (args.paket or args.verifikasi) and jalur:
        parser.error("Paket dan verifikasi memakai arsip asli. Jalankan cek lembar secara terpisah.")
    if args.analisis and not jalur:
        parser.error("Pilih CSV yang sudah dinilai dengan --longsor atau --banjir.")
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        if args.paket or args.verifikasi:
            wilayah = v.berita.muat_wilayah()
            if args.paket:
                paket = buat_paket(folder, wilayah)
                with args.paket.open("xb") as f:
                    f.write(paket)
                print("Paket siap", args.paket)
            else:
                siklus = arsip(folder, "sigap-indikasi")
                for bahaya in KUNCI:
                    sampel(bahaya, siklus, wilayah)
            return
        if not jalur:
            jalur = {k: v.RESULTS / f"{kaji.stem}_audit.csv"
                     for k, kaji in [("longsor", v.KAJIAN_LONGSOR), ("banjir", v.KAJIAN_BANJIR)]}
        siap = []
        for bahaya, file in jalur.items():
            raw = file.read_bytes()
            siap.append(periksa(bahaya, raw))
            (folder / f"{bahaya}.csv").write_bytes(raw)
        if args.analisis:
            if not all(siap):
                parser.error("Lengkapi nomor 1–60 dan periksa isian parsial dahulu.")
            siklus = arsip(folder, "sigap-indikasi")
            wilayah = v.berita.muat_wilayah()
            rows = []
            for bahaya in jalur:
                data, tanggal = sampel(bahaya, siklus, wilayah)
                rows.extend(sensitivitas(bahaya, folder / f"{bahaya}.csv", data, tanggal))
            pd.DataFrame(rows).to_csv(args.analisis, mode="x", index=False, lineterminator="\n")
            print("Sensitivitas tersimpan", args.analisis)


if __name__ == "__main__":
    try:
        main()
    except (OSError, csv.Error, ValueError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"Pemeriksaan berhenti. {error}") from error
