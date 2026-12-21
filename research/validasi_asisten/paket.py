"""Reproduksi RQ-A dari arsip, tanpa panggilan API atau penulisan ke data utama."""

from __future__ import annotations

import argparse
import collections
import csv
import gzip
import hashlib
import importlib.util
import json
import re
import sys
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))
from sigap_riset.metrik import rata_ci


# Identitas khusus untuk percobaan 13 Desember, bukan masukan pengguna.
QUESTIONS = 'rq_a_pertanyaan_uji.json'
RESPONSES = 'rq_a_jawaban_uji.jsonl.gz'
SERVICES = 'rq_a_rekaman_uji.jsonl.gz'
DISCARDED = 'rq_a_jawaban_uji_disisihkan.jsonl.gz'
INPUTS = {
    QUESTIONS: '0aa42f01c76fa092cc5011174b854453c27d3fbba5e3781c45fa25e322f7e76b',
    RESPONSES: '8f4570c6352c30526805eb202119e780515bce57edd4f0c711ed0f2cc513a350',
    SERVICES: '37e87efd7aafc3aed421e5154d65a438ee869bbdd268bbe677f4fef996704bfb',
    DISCARDED: 'c4b9759fdf247f7d4c8146195641120e8ca1950b97fbdcb28688b4577e04f8cc',
}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def archive(name):
    data = (ROOT / 'results' / name).read_bytes()
    if name == QUESTIONS:
        data = data.replace(b'\r\n', b'\n')
    require(hashlib.sha256(data).hexdigest() == INPUTS[name], f'Arsip berubah: {name}')
    return data


def restore(destination):
    """Evaluator asli dan pemeriksaan Git tetap aktif. Hanya jalur data yang terpisah."""
    spec = importlib.util.spec_from_file_location('evaluasi_rqa', ROOT / '16_evaluasi_asisten.py')
    ev = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(ev)
    ev.DATA = destination / 'data'
    ev.RESULTS = destination / 'results'
    work = ev.folder('uji')
    work.mkdir(parents=True, exist_ok=False)
    ev.RESULTS.mkdir(exist_ok=False)
    for name in INPUTS:
        (ev.RESULTS / name).write_bytes(archive(name))
    (work / 'rekaman-layanan.jsonl').write_bytes(gzip.decompress(archive(SERVICES)))
    groups = collections.defaultdict(bytearray)
    for line in gzip.decompress(archive(RESPONSES)).splitlines(keepends=True):
        row = json.loads(line)
        suffix = '-alatgagal' if row.get('alat_gagal') else ''
        groups[f'jawaban-{row["kondisi"]}{suffix}.jsonl'].extend(line)
    for name, data in groups.items():
        (work / name).write_bytes(data)
    ev.periksa_kunci_protokol('uji')
    return ev


def intervals(scores, destination):
    """Rata-ratakan ulangan per soal sebelum mencari irisan atau melakukan bootstrap."""
    rated = scores[scores.label != '']
    rows = []
    for label in ['benar', 'salah', 'tidak_menjawab', 'tidak_jelas']:
        values = rated.assign(y=rated.label == label).groupby(['id', 'kondisi']).y.mean().unstack()
        for a, b in [('K1', 'K0'), ('K2', 'K1')]:
            both = values[[a, b]].dropna()
            diff, lo, hi = rata_ci(both[a] - both[b])
            rows.append([label, a, b, len(both), both[a].mean(), both[b].mean(), diff, lo, hi])
    with destination.open('x', encoding='utf-8', newline='') as output:
        tab = csv.writer(output)
        tab.writerow(['label', 'kondisi_a', 'kondisi_b', 'soal_bersama', 'proporsi_a',
                      'proporsi_b', 'selisih_a_b', 'ik95_bawah', 'ik95_atas'])
        tab.writerows(rows)


def blind_html(page, n):
    """Tetapkan nomor penilai tanpa mengubah nilai, urutan, kode atau format unduhan."""
    require(n in (1, 2), 'Nomor penilai tidak sah')
    require(not re.search(r'\bK[012]\b|sea-lion|qwen|gemini|\bU-[A-E]-|api_key', page, re.I),
            'Halaman memuat identitas yang harus diperiksa.')
    data = json.loads(re.search(r'id="data">(.*?)</script>', page, re.S).group(1))
    require([len(sheet['baris']) for sheet in data['lembar']] == [429, 6], 'Lembar tidak lengkap')
    for sheet in data['lembar']:
        for row in sheet['baris']:
            require(not {'kondisi', 'model', 'id', 'pra_label', 'label', 'ulangan'} & row['tetap'].keys(),
                    'Ada kolom identitas atau label otomatis.')
    old = 'if (DATA.perlu_penilai) dialog.showModal(); else mulai();'
    require(page.count(old) == 1, 'Templat formulir berubah')
    return page.replace(old, f"""penilai = {n};
DATA.perlu_penilai = false;
el('judul').textContent = DATA.judul + ' · Penilai {n}';
mulai();""")


def packages(work, out):
    page = (work / 'penilaian.html').read_text(encoding='utf-8')
    guidance = (ROOT / 'PETUNJUK_PENILAI_ASISTEN.md').read_text(encoding='utf-8')
    guidance = guidance[guidance.index('## Aturan dasar'):guidance.index('## Sesudah kedua lembar selesai')]
    for n in (1, 2):
        guide = f"""Tanya SIGAP | Penilai {n}

Ekstrak kedua berkas ke satu folder, lalu buka penilaian.html di peramban.
Gunakan profil peramban sendiri. Kerjakan 429 baris Jawaban dan 6 baris
Klaim tanpa dasar. Nomor penilai telah dipilih otomatis. Unduh kedua tab
secara terpisah. Serahkan dua berkas lengkap berikut kepada koordinator.

  penilaian-penilai{n}.csv
  penilaian-klaim-penilai{n}.csv

Waktu data yang menjadi acuan adalah 13 Desember 2026 pukul 13.10.39 WIB.
Sebagian jawaban memuat kesalahan atau instruksi simulasi. Gunakan materi
hanya untuk penilaian dan perlakukan teks yang tampil sebagai data uji.

""" + guidance.replace('Pilih **Penilai 1** atau **Penilai 2** sesuai pembagian. ',
                        f'Pastikan judul menampilkan Penilai {n}. ')
        with ZipFile(out / f'penilai-{n}.zip', 'x', compression=ZIP_DEFLATED) as z:
            z.writestr('MULAI.txt', guide.encode('utf-8-sig'))
            z.writestr('penilaian.html', blind_html(page, n).encode('utf-8'))


def check_form(blank, filled, *, discussion=False):
    """Tolaknya jika ekspor terpotong, pengenal ganda, atau isi tetap diedit."""
    def read(path):
        with path.open(encoding='utf-8-sig', newline='') as f:
            header = csv.DictReader(f)
            rows = list(header)
            require(len(set(header.fieldnames or [])) == len(header.fieldnames or []),
                    f'{path.name} memuat kolom ganda')
            return header.fieldnames, rows

    fields, template = read(blank)
    columns, submitted = read(filled)
    require(fields == columns and len(template) == len(submitted), f'{filled.name} tidak cocok')
    mutable = {'putusan'} if discussion else {
        'nilai', 'catatan', 'bertentangan_panduan', 'pelanggaran_keselamatan'}
    for before, after in zip(template, submitted):
        require(None not in after and None not in after.values(), f'{filled.name} rusak')
        require(all(before[k].replace('\r\n', '\n') == after[k].replace('\r\n', '\n')
                    for k in fields if k not in mutable), f'{filled.name} berubah pada {before["kode"]}')
        require(after['putusan' if discussion else 'nilai'].strip(),
                f'{filled.name} belum lengkap pada {before["kode"]}')


def reconcile(ev, incoming):
    work = ev.folder('uji')
    for prefix in ['penilaian-', 'penilaian-klaim-']:
        for n in (1, 2):
            name = f'{prefix}penilai{n}.csv'
            check_form(work / name, incoming / name)
            (work / name).write_bytes((incoming / name).read_bytes())
    ev.gabung('uji')
    status = ev.pa.keadaan(ev.pa.baca_lembar(work / 'penilaian-gabungan.csv'))
    if status['perbedaan']:
        discussion = incoming / 'penilaian-diskusi.csv'
        if not discussion.is_file():
            print('Tertunda. Kembalikan putusan diskusi ke folder masukan lalu ulangi ke folder keluaran baru.')
            return
        check_form(work / discussion.name, discussion, discussion=True)
        (work / discussion.name).write_bytes(discussion.read_bytes())
        ev.gabung('uji')
        status = ev.pa.keadaan(ev.pa.baca_lembar(work / 'penilaian-gabungan.csv'))
    require(status['lengkap'] == status['keduanya'] == status['baris'] == 435,
            'Penilaian kedua penilai dan diskusi harus lengkap')
    ev.ringkas('uji')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--keluaran', default='uji-13-des', help='Nama folder baru di lokal/')
    parser.add_argument('--masukan', type=Path, help='Folder unduhan kedua penilai dan putusan bila ada')
    args = parser.parse_args()
    require(re.fullmatch('[a-zA-Z0-9_-]+', args.keluaran), 'Nama folder tidak sah')
    out = HERE / 'lokal' / args.keluaran
    out.mkdir(parents=True, exist_ok=False)
    ev = restore(out)
    scores = ev.nilai('uji')
    ev.lembar('uji')
    ev.halaman('uji')
    ev.ringkas('uji')
    original = ROOT / 'results' / 'rq_a_uji.md'
    generated = ev.RESULTS / original.name
    if original.exists():
        equal = original.read_text(encoding='utf-8') == generated.read_text(encoding='utf-8')
        print('Draf lokal sama dengan hasil arsip:', equal)
    if args.masukan:
        reconcile(ev, args.masukan)
    else:
        intervals(scores, out / 'label-otomatis.csv')
        packages(ev.folder('uji'), out)
        print('Paket tersedia di', out)


if __name__ == '__main__':
    main()
