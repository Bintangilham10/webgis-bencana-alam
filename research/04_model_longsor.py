"""Pengembangan dan pembekuan model SIGAP-L (PROTOKOL_LONGSOR.md bagian 6).

Hanya data pengembangan (kejadian 3 Feb 2017–2021) yang dibaca. Empat kandidat
dibandingkan dengan validasi silang per tahun; yang terpilih ditaksir ulang pada
seluruh data pengembangan dan ditulis ke results/longsor_model.json. Skrip uji
(05) hanya memakai berkas itu dan tidak menyetel apa pun.

Skrip menolak berjalan sebelum PROTOKOL_LONGSOR.md dikomit dan ada di origin/main.
`--acak-label` adalah uji alur: label kasus diacak di dalam tiap himpunan, hasilnya
tidak bermakna dan ditulis ke data/longsor/uji_alur/, bukan ke results/.

Jalankan dari root repo:
    research/.venv/Scripts/python research/04_model_longsor.py
    research/.venv/Scripts/python research/04_model_longsor.py --acak-label
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from sigap_riset import clogit, cuaca, longsor
from sigap_riset.metrik import konkordansi_kasus, rata_ci
from sigap_riset.pemicu import DENGAN_LENGAS, HUJAN_SAJA, KANDIDAT, KOLOM_FITUR
from sigap_riset.paths import RESULTS

SUMBER = {
    'ifs': 'Arsip ECMWF IFS 9 km (Open-Meteo): hujan harian dan kelembapan tanah 0–100 cm',
    'imerg': 'NASA POWER: hujan GPM IMERG 0,1° dan kebasahan zona akar MERRA-2',
}
SUMBER_UTAMA = 'ifs'
TOLERANSI_HEMAT = 0.005
KUANTIL_LEVEL = (0.90, 0.97, 0.995)
SEED_ACAK = 20261207
KELOMPOK = {'auc': longsor.KONTROL_WAKTU, 'auc_bulan': ('kontrol_bulan',), 'auc_waktu': ('kontrol_waktu',)}


def muat_fitur(sumber: str, sets: pd.DataFrame, geser: int = 0) -> pd.DataFrame:
    if sumber == 'ifs':
        return longsor.fitur_ifs(sets, cuaca.Gudang(longsor.GUDANG_IFS), geser)
    return longsor.fitur_imerg(sets, cuaca.GudangPower(longsor.GUDANG_POWER), geser)


def lengkap(table: pd.DataFrame) -> pd.DataFrame:
    """Baris yang semua fiturnya ada, di himpunan yang masih punya kasus dan rujukan."""
    rows = table[np.isfinite(table[list(KOLOM_FITUR)].to_numpy(float)).all(axis=1)]
    with_case = set(rows.loc[rows['jenis'] == 'kasus', 'kasus_id'])
    with_control = set(rows.loc[rows['jenis'] != 'kasus', 'kasus_id'])
    return rows[rows['kasus_id'].isin(with_case & with_control)].reset_index(drop=True)


def tahun_lipatan(table: pd.DataFrame) -> pd.Series:
    """Tahun kejadian himpunan tiap baris, yaitu lipatan validasi silangnya."""
    if 'lipatan' in table:
        return table['lipatan']
    return table['kasus_id'].map(table[table['jenis'] == 'kasus'].set_index('kasus_id')['tanggal'].map(lambda d: d.year))


def acak_label(table: pd.DataFrame, seed: int = SEED_ACAK) -> pd.DataFrame:
    """Uji alur: di tiap himpunan, satu baris acak dijadikan 'kasus'. Baris kasus yang
    asli bertukar jenis dengan baris itu, jadi hubungan dengan kejadian sungguhan hilang.

    Lipatan validasi silang dicatat lebih dulu dari tahun kejadian yang asli. Kalau
    lipatan mengikuti tahun kasus acak, isi lipatan ikut bergantung pada labelnya
    (kasus acak dari bulan lain pindah ke tahun lain), dan AUC label teracak turun
    ke sekitar 0,45, bukan 0,5."""
    rng = np.random.default_rng(seed)
    out = table.copy()
    out['lipatan'] = tahun_lipatan(table)
    kinds = out['jenis'].to_numpy(object)
    for _, index in out.groupby('kasus_id').indices.items():
        temporal = [i for i in index if kinds[i] in ('kasus', *longsor.KONTROL_WAKTU)]
        case = [i for i in temporal if kinds[i] == 'kasus']
        if not case or len(temporal) < 2:
            continue
        pick = temporal[rng.integers(len(temporal))]
        kinds[case[0]], kinds[pick] = kinds[pick], kinds[case[0]]
    out['jenis'] = kinds
    return out


def taksir(table: pd.DataFrame, fitur: tuple[str, ...]) -> clogit.Hasil:
    return clogit.fit(table[list(fitur)].to_numpy(float), table['kasus_id'].to_numpy(), (table['jenis'] == 'kasus').to_numpy())


def beri_skor(table: pd.DataFrame, fitur, beta) -> np.ndarray:
    return table[list(fitur)].to_numpy(float) @ np.asarray(beta, float)


def validasi_silang(table: pd.DataFrame, fitur: tuple[str, ...]) -> dict:
    """Tinggalkan-satu-tahun: model ditaksir tanpa kasus tahun itu, lalu dinilai padanya."""
    year = tahun_lipatan(table)
    scored = []
    for y in sorted(year.unique()):
        result = taksir(table[year != y], fitur)
        held = table[year == y].copy()
        held['skor'] = beri_skor(held, fitur, result.beta)
        scored.append(held)
    scored = pd.concat(scored, ignore_index=True)
    out = {}
    for name, kinds in KELOMPOK.items():
        per_case = konkordansi_kasus(scored, 'skor', kinds)
        mean, lo, hi = rata_ci(per_case['konkordansi'], klaster=longsor.klaster_dari(scored, per_case.index))
        out[name] = {'nilai': mean, 'bawah': lo, 'atas': hi, 'n_kasus': int(len(per_case))}
    return out


def pilih(cv_auc: dict[str, float], group: tuple[str, ...]) -> str:
    """Kandidat dengan fitur paling sedikit yang AUC validasi silangnya tidak lebih dari
    TOLERANSI_HEMAT di bawah yang terbaik dalam kelompoknya; bila seri, AUC lebih tinggi."""
    best = max(cv_auc[k] for k in group)
    eligible = [k for k in group if cv_auc[k] >= best - TOLERANSI_HEMAT]
    return min(eligible, key=lambda k: (len(KANDIDAT[k]), -cv_auc[k]))


def kembangkan(table: pd.DataFrame) -> dict:
    """Validasi silang, pemilihan, dan taksiran akhir untuk satu sumber data."""
    table = lengkap(table)
    candidates = {}
    for name, fitur in KANDIDAT.items():
        cv = validasi_silang(table, fitur)
        final = taksir(table, fitur)
        candidates[name] = {
            'fitur': list(fitur),
            'beta': [float(b) for b in final.beta],
            'galat_baku': [float(s) for s in final.galat_baku],
            'loglik': final.loglik,
            'konvergen': bool(final.konvergen),
            'cv': cv,
        }
    cv_auc = {k: v['cv']['auc']['nilai'] for k, v in candidates.items()}
    chosen = pilih(cv_auc, tuple(KANDIDAT))
    scores = beri_skor(table, KANDIDAT[chosen], candidates[chosen]['beta'])
    ordinary = scores[(table['jenis'] == 'kontrol_waktu').to_numpy()]
    check = candidates['A']['cv']['auc_waktu']
    return {
        'n_kasus': int((table['jenis'] == 'kasus').sum()),
        'n_rujukan': {k: int((table['jenis'] == k).sum()) for k in longsor.KONTROL_WAKTU},
        'tahun': sorted(int(y) for y in tahun_lipatan(table).unique()),
        'kandidat': candidates,
        'terpilih': chosen,
        'hujan_saja': pilih(cv_auc, HUJAN_SAJA),
        'dengan_lengas': pilih(cv_auc, DENGAN_LENGAS),
        'ambang_level': {'kuantil': list(KUANTIL_LEVEL), 'nilai': [float(v) for v in np.quantile(ordinary, KUANTIL_LEVEL)]},
        # Pemeriksaan alur (PROTOKOL_LONGSOR.md bagian 6.4): hujan hari kejadian harus
        # bisa membedakan hari kejadian dari bulan lain. Bila tidak, datanya salah pasang.
        'periksa_alur': {'auc_waktu_kandidat_a_bawah': check['bawah'], 'lulus': bool(check['bawah'] > 0.5)},
    }


def fmt(value, digits: int = 3) -> str:
    return '–' if value is None or not np.isfinite(value) else f'{value:.{digits}f}'


def markdown(model: dict) -> str:
    lines = [
        '# Pengembangan model SIGAP-L (RQ-L2/L3)',
        '',
        f"Dihitung {model['dibuat']}. Protokol: `research/PROTOKOL_LONGSOR.md`, commit `{model['protokol']['commit'][:9]}` "
        f"({model['protokol']['waktu']}). Hanya data pengembangan yang dipakai; data uji 2022–2025 belum dibaca oleh skrip ini.",
        '',
        'AUC berpasangan dari validasi silang tinggalkan-satu-tahun: model ditaksir tanpa kasus satu tahun, lalu dinilai pada tahun itu. '
        '"Sebulan" = rujukan pada bulan kalender yang sama; "bulan lain" = tanggal yang sama pada tiga bulan lain.',
    ]
    for sumber, d in model['sumber'].items():
        lines += [
            '',
            f"## {SUMBER[sumber]}{' (data utama)' if sumber == model['sumber_utama'] else ' (pembanding)'}",
            '',
            f"{d['n_kasus']} kasus, {d['n_rujukan']['kontrol_bulan']} rujukan sebulan, {d['n_rujukan']['kontrol_waktu']} rujukan bulan lain; tahun {d['tahun'][0]}–{d['tahun'][-1]}.",
            '',
            '| Kandidat | Fitur | AUC semua rujukan [CI 95%] | AUC sebulan | AUC bulan lain | Koefisien (galat baku) |',
            '|---|---|---|---|---|---|',
        ]
        for name, c in d['kandidat'].items():
            cv = c['cv']
            coef = ', '.join(f'{f} {b:+.3f} ({s:.3f})' for f, b, s in zip(c['fitur'], c['beta'], c['galat_baku']))
            lines.append(
                f"| {name} | {', '.join(c['fitur'])} | {fmt(cv['auc']['nilai'])} [{fmt(cv['auc']['bawah'])}, {fmt(cv['auc']['atas'])}] "
                f"| {fmt(cv['auc_bulan']['nilai'])} | {fmt(cv['auc_waktu']['nilai'])} | {coef} |"
            )
        levels = ', '.join(f'{q:.1%} → {v:.3f}' for q, v in zip(d['ambang_level']['kuantil'], d['ambang_level']['nilai']))
        lines += [
            '',
            f"Terpilih sebagai SIGAP-L: **{d['terpilih']}**. Terbaik hujan saja: {d['hujan_saja']}; terbaik dengan kelembapan tanah: {d['dengan_lengas']} "
            f"(aturan hemat: kandidat berfitur paling sedikit yang AUC-nya tidak lebih dari {TOLERANSI_HEMAT} di bawah yang terbaik).",
            f"Ambang level (kuantil skor pada rujukan bulan lain): {levels}.",
            f"Pemeriksaan alur: batas bawah CI AUC bulan lain kandidat A = {fmt(d['periksa_alur']['auc_waktu_kandidat_a_bawah'])} "
            f"({'lulus' if d['periksa_alur']['lulus'] else 'GAGAL: periksa pemasangan tanggal dan lokasi sebelum uji'}).",
        ]
    lines += ['', f"Sidik model beku: `{model['sidik']}`.", '']
    return '\n'.join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--acak-label', action='store_true', help='uji alur dengan label teracak; keluaran ke data/longsor/uji_alur/')
    parser.add_argument('--sumber', choices=(*SUMBER, 'semua'), default='semua', help='hanya untuk --acak-label: uji alur satu sumber saja')
    args = parser.parse_args()
    if args.sumber != 'semua' and not args.acak_label:
        parser.error('--sumber hanya boleh dipakai bersama --acak-label; model beku selalu memuat kedua sumber.')

    lock = {'commit': 'uji-alur', 'waktu': '-', 'sha256': '-'} if args.acak_label else longsor.kunci_protokol()
    if not longsor.KASUS_GEMPA.exists():
        raise SystemExit('Tanda gempa belum ada. Jalankan dulu: 03_cuaca_longsor.py gempa')
    # Kasus yang didahului gempa kuat tidak dipakai menaksir model (PROTOKOL_LONGSOR.md bagian 3).
    quake = set(pd.read_csv(longsor.KASUS_GEMPA)['kasus_id'])
    sets = longsor.muat_himpunan()
    sets = sets[(sets['himpunan'] == 'pengembangan') & sets['jenis'].isin(('kasus', *longsor.KONTROL_WAKTU)) & ~sets['kasus_id'].isin(quake)]
    sets = sets.reset_index(drop=True)
    chosen = tuple(SUMBER) if args.sumber == 'semua' else (args.sumber,)
    if not args.acak_label:
        longsor.pastikan_terunduh(sets, chosen)
    clusters = longsor.klaster_kasus(longsor.muat_kasus())
    model = {
        'versi': '1.0',
        'dibuat': datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC'),
        'protokol': lock,
        'label_teracak': bool(args.acak_label),
        # Pada uji alur satu sumber, sumber itu yang dianggap utama supaya 05 tetap bisa dijalankan.
        'sumber_utama': SUMBER_UTAMA if SUMBER_UTAMA in chosen else chosen[0],
        'sumber': {},
    }
    for sumber in chosen:
        table = muat_fitur(sumber, sets)
        table['klaster'] = table['kasus_id'].map(clusters)
        if args.acak_label:
            table = acak_label(table)
        model['sumber'][sumber] = kembangkan(table)
        d = model['sumber'][sumber]
        print(f"{sumber}: {d['n_kasus']} kasus; terpilih {d['terpilih']}; "
              + ', '.join(f"{k} {v['cv']['auc']['nilai']:.3f}" for k, v in d['kandidat'].items()))
    model['sidik'] = longsor.sidik(model)

    out_dir = longsor.FOLDER / 'uji_alur' if args.acak_label else RESULTS
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / longsor.MODEL_BEKU.name).write_text(json.dumps(model, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
    (out_dir / 'longsor_pengembangan.md').write_text(markdown(model), encoding='utf-8')
    print(f'Keluaran di {out_dir}')


if __name__ == '__main__':
    main()
