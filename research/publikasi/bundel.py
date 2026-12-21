"""Pack the local manuscript for supervisor review. No raw news, answers or credentials."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from xml.etree import ElementTree as ET
import json
import re
import csv

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
RESULTS = ROOT / "results"
OUT = ROOT / "data" / "publikasi" / "SIGAP-L-tinjauan.zip"


def verify():
    replay = json.loads((HERE / "verifikasi.json").read_text(encoding="utf-8"))
    tables = [replay["historis"], *replay["longsor"]["tables"],
              *replay["banjir"]["tables"], *replay["hujan"]]
    for table in tables:
        raw = (RESULTS / table["file"]).read_bytes().replace(b"\r\n", b"\n")
        if sha256(raw).hexdigest() != table["sha256_lf"]:
            raise ValueError("Repeat verification for " + table["file"])
    print(len(tables), "tables,", sum(t["rows"] for t in tables), "rows")
    text = (HERE / "artikel.md").read_text(encoding="utf-8")
    abstract = text.split("## Abstract\n\n")[1].split("\n\n")[0]
    if not 200 <= len(abstract.split()) <= 300:
        raise ValueError("Abstract length outside 200–300 words")
    body, refs = text.split("## References")
    ids = list(dict.fromkeys(re.findall(r"\[(\d+)\]", body)))
    if ids != re.findall(r"^\[(\d+)\]", refs, re.M) or ids != list(map(str, range(1, len(ids) + 1))):
        raise ValueError("Numbered citations or bibliography inconsistent")
    with ZipFile(HERE / "SIGAP-L.docx") as z:
        doc = ET.fromstring(z.read("word/document.xml"))
        alltext = "".join(el.text or "" for el in doc.findall(".//{*}t"))
        if len(doc.findall(".//{*}tbl")) != 2 or len(doc.findall(".//{*}drawing")) != 2:
            raise ValueError("Check the tables and figures")
        for line in text.splitlines():
            if len(line) > 110 and line[0].isalpha() and line not in alltext:
                raise ValueError("Rebuild Word from the current text")
        rels = ET.fromstring(z.read("word/_rels/document.xml.rels"))
        if {el.get("Target") for el in rels if el.get("Type").endswith("/hyperlink")} != set(re.findall(r"https://\S+", refs)):
            raise ValueError("Check reference hyperlinks")
    with (HERE / "paired-windows.csv").open(encoding="utf-8", newline="") as stream:
        if [int(row["matched_episodes"]) for row in csv.DictReader(stream)] != [51, 4, 3, 43]:
            raise ValueError("Update the episode comparison")
    if (HERE / "SIGAP-L.pdf").stat().st_mtime < (HERE / "SIGAP-L.docx").stat().st_mtime:
        raise ValueError("Export the current manuscript as PDF")
    print("Abstract:", len(abstract.split()), "words. References:", len(ids))


def build():
    verify()
    entries = {
        "BACA-DULU.txt": (
            "SIGAP-L, 21 Desember 2026\n\n"
            "Bahan untuk penulis dan pembimbing. Jangan dibagikan kepada penilai kejadian.\n"
            "Naskah ini belum diajukan. Dokumen Word dan PDF memuat hasil sementara sebelum audit.\n"
            "Keterangan pada gambar dan tabel menggunakan istilah bahasa Inggris.\n\n"
            "Bahan diskusi\n"
            "1. Apakah pemeringkatan hari dan beban tindak lanjut sudah dibedakan secara tepat?\n"
            "2. Apakah lokasi dan tanggal sudah dapat dipastikan dari laporan kejadian?\n"
            "3. Apakah penulis setuju menunggu uji periode baru dengan ambang beku?\n"
            "4. Tinjau klaim ilmiah, peran penulis, sumber, izin dan deklarasi bantuan AI.\n\n"
            "Tabel ringkasan tersedia di folder hasil. Perbandingan tambahan bersifat eksploratif.\n"
            "Pada paired-windows.csv, 1 berarti ambang tercapai, 0 berarti tidak tercapai.\n"
            "verifikasi.json mencatat pengecekan sembilan tabel lokal dari beberapa kajian.\n"
            "Hanya ringkasan yang terkait artikel longsor disertakan di sini. Kode, protokol dan\n"
            "kebutuhan cache ada di repositori pada rujukan [5] dan [9] serta folder publikasi lokal.\n"
        ).encode("utf-8-sig")}
    for file in ("SIGAP-L.docx", "SIGAP-L.pdf", "figure-1.png", "figure-2.png", "artikel.md"):
        entries[file] = (HERE / file).read_bytes()
    for file in ("verifikasi.json", "paired-windows.csv"):
        entries["hasil/" + file] = (HERE / file).read_bytes()
    for file in ("rq_l23_ringkasan.csv", "rq_l4_ringkasan.csv", "rq_l4_pembanding.csv", "longsor_model.json"):
        entries["hasil/" + file] = (RESULTS / file).read_bytes()
    entries["SHA256SUMS.txt"] = "".join(f"{sha256(v).hexdigest()}  {k}\n" for k, v in entries.items()).encode()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(OUT, "w", compression=ZIP_DEFLATED) as z:
        for file, content in entries.items():
            z.writestr(file, content)
    with ZipFile(OUT) as z:
        if z.testzip() or set(z.namelist()) != set(entries):
            raise ValueError("Damaged ZIP")
    print(OUT)


if __name__ == "__main__":
    build()
