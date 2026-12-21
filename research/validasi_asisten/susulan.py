"""Siapkan salinan Git luring untuk K2 susulan. Tidak menjalankan model atau database."""

from __future__ import annotations

import csv
import gzip
import json
import subprocess

from paket import HERE, ROOT, QUESTIONS, RESPONSES, SERVICES, archive, require


HEAD = '787850e0a6c0992b6174e73f34b6ccf0f8cd5e1b'
CODE = '7288de081c7c3ce2203ccb81ca75b3f2ad33baee'
PATHS = ('server/src', 'server/scripts/uji-asisten.js', 'server/scripts/uji-asisten')


def git(cwd, *args):
    return subprocess.check_output(['git', *args], cwd=cwd, encoding='utf-8').strip()


def pending():
    questions = json.loads(archive(QUESTIONS))['pertanyaan']
    copied = bytearray()
    done = set()
    for line in gzip.decompress(archive(RESPONSES)).splitlines(keepends=True):
        answer = json.loads(line)
        if answer['kondisi'] == 'K2':
            require(not answer.get('alat_gagal') and answer['commit_kode'] == CODE[:12],
                    'Arsip K2 tidak cocok dengan uji 13 Desember.')
            copied.extend(line)
            if not answer['status'].startswith('galat'):
                done.add(answer['id'])
    todo = [(mode, q['id'], q['kategori'], q['sub'])
            for mode in ('biasa', 'alat-gagal')
            for q in questions
            if (q.get('alat_gagal') if mode == 'alat-gagal' else q['id'] not in done)]
    require(len(done) == 186 and len(todo) == 17, 'Cakupan berbeda dari rencana susulan.')
    return copied, todo


def validate(repo):
    require(git(repo, 'rev-parse', 'HEAD') == HEAD, 'Salinan bukan versi 787850e0a')
    require(git(repo, 'log', '-1', '--format=%H', '--', *PATHS) == CODE, 'Commit kode berbeda')
    require(not git(repo, 'status', '--porcelain', '--', 'server', 'recorder', 'research/asisten_bank_uji.json',
                    'research/PROTOKOL_ASISTEN.md'), 'Kode atau berkas pengunci berubah.')
    require((repo / 'recorder' / 'src' / 'lib' / 'wilayah.js').is_file(), 'Pustaka recorder belum ada')
    q = repo / 'research' / 'results' / QUESTIONS
    require(q.read_bytes() == archive(QUESTIONS), 'Berkas pertanyaan berubah')
    git(repo, 'merge-base', '--is-ancestor', json.loads(q.read_bytes())['kunci_protokol']['bank'],
        'origin/main')
    data = repo / 'research' / 'data' / 'asisten' / 'uji'
    for name, original in [('jawaban-K2.jsonl', pending()[0]),
                           ('rekaman-layanan.jsonl', gzip.decompress(archive(SERVICES)))]:
        require((data / name).read_bytes().startswith(original), f'Awal {name} berubah')
    return data


def main():
    repo = HERE / 'lokal' / 'k2'
    if not repo.exists():
        copied, todo = pending()
        repo.parent.mkdir(parents=True, exist_ok=True)
        source = ROOT.parent
        depth = int(git(source, 'rev-list', '--count', f'{CODE}..main')) + 3
        # clone file:/// alih-alih worktree supaya metadata Git induk tidak diubah.
        git(source, 'clone', '--no-checkout', '--no-tags', '--single-branch', '--branch', 'main',
            '--depth', str(depth), source.as_uri(), str(repo))
        git(repo, 'sparse-checkout', 'set', '--no-cone', '/server/', '/recorder/', '/.gitignore',
            '/.gitattributes', '/research/PROTOKOL_ASISTEN.md', '/research/asisten_bank_uji.json')
        git(repo, 'checkout', '--detach', HEAD)
        data = repo / 'research' / 'data' / 'asisten' / 'uji'
        data.mkdir(parents=True)
        q = repo / 'research' / 'results' / QUESTIONS
        q.parent.mkdir(exist_ok=True)
        with q.open('xb') as f:
            f.write(archive(QUESTIONS))
        (data / 'jawaban-K2.jsonl').write_bytes(copied)
        (data / 'rekaman-layanan.jsonl').write_bytes(gzip.decompress(archive(SERVICES)))
        with (data / 'daftar-susulan.csv').open('x', encoding='utf-8', newline='') as f:
            writer = csv.writer(f)
            writer.writerow(['mode', 'id', 'kategori', 'subkategori'])
            writer.writerows(todo)
    print('Salinan awal cocok. Folder data:', validate(repo))
    print('Tidak ada permintaan ke model. Periksa database evaluasi sebelum menjalankan pelari.')


if __name__ == '__main__':
    main()
