"""Uji konfirmatori RQ-L2/L3 pada kejadian 2022–2025 (PROTOKOL_LONGSOR.md bagian 7–9).

Model yang dibekukan oleh 04_model_longsor.py dinilai pada kasus dan kontrol yang
sama dengan RQ-L1, berdampingan dengan produk resmi (prakiraan bulanan PVMBG,
peringatan hujan BMKG), ambang hujan operasional BILEWS, dan aturan SIGAP v0.2.
Tidak ada yang disetel di sini.

Skrip menolak berjalan sebelum protokol dikomit dan ada di origin/main, dan sebelum
model beku ada. `--acak-label` adalah uji alur dengan label teracak (keluaran ke
data/longsor/uji_alur/).

Jalankan dari root repo:
    research/.venv/Scripts/python research/05_uji_longsor.py
"""

from __future__ import annotations

import argparse
import importlib.util
import json
from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd

from sigap_riset import cews, cuaca, longsor
from sigap_riset.metrik import BOOTSTRAP_N, konkordansi_kasus, pod_pofd, rata_ci, rata_klaster
from sigap_riset.paths import DATA, RESULTS, ROOT
from sigap_riset.pemicu import KANDIDAT, level_v1, level_v02, pulau, skor_bilews
from sigap_riset.waktu import dasarian

# Skrip bernomor dimuat lewat importlib (namanya diawali angka).
_spec = importlib.util.spec_from_file_location('model_longsor', ROOT / '04_model_longsor.py')
pengembangan = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(pengembangan)

SEBULAN, BULAN_LAIN, SEMUA_WAKTU = 'sebulan', 'bulan lain', 'semua rujukan waktu'
PROVINSI, KAB_KOTA = 'spasial (provinsi)', 'spasial (kab/kota)'
KONTROL = {
    SEBULAN: ('kontrol_bulan',),
    BULAN_LAIN: ('kontrol_waktu',),
    SEMUA_WAKTU: longsor.KONTROL_WAKTU,
    PROVINSI: ('kontrol_prov',),
    KAB_KOTA: ('kontrol_kab',),
}
SKOR = {
    'skor_sigap': 'SIGAP-L (model beku)',
    'skor_hujan': 'Model hujan saja terbaik',
    'skor_lengas': 'Model dengan kelembapan tanah terbaik',
    'p0': 'Hujan 1 hari',
    'ar3': 'Hujan anteseden efektif 3 hari (BILEWS)',
    'skor_bilews': 'Ambang operasional BILEWS (0/1/2)',
    'skor_v02': 'Aturan SIGAP v0.2',
    'skor_v1': 'Aturan SIGAP v1 (level SIGAP-L × kelas bahaya)',
    'skor_potensi': 'Potensi bulanan PVMBG',
    'skor_zkgt': 'ZKGT (dalam layer bulanan)',
    'skor_cews': 'Peringatan hujan BMKG (CEWS)',
}
PEMBANDING = ('skor_cews', 'skor_bilews', 'p0', 'ar3', 'skor_v02', 'skor_potensi', 'skor_zkgt')
# Ambang peringatan tiap skor berjenjang, semuanya ditetapkan sebelum uji.
AMBANG = {'level_sigap': (1, 2, 3), 'skor_v1': (1, 2), 'skor_v02': (1, 2), 'skor_cews': (1, 2), 'skor_potensi': (2, 3), 'skor_bilews': (1, 2)}
TINGKAT_UTAMA = 0.975  # dua perbandingan utama, Bonferroni: 1 − 0,05/2
ENAM_KOLOM = '|---|---|---|---|---|---|'
EMPAT_KOLOM = '|---|---|---|---|'


# ---------- Menyusun tabel uji ----------

def tambah_produk_resmi(table: pd.DataFrame, sampel: pd.DataFrame, inventory: pd.DataFrame, levels: dict, available: set) -> pd.DataFrame:
    """Skor PVMBG (potensi, ZKGT) dan CEWS di tiap baris.

    Rujukan sebulan memakai nilai bulan kejadian di lokasi yang sama, jadi skor PVMBG-nya
    sama dengan kasusnya. CEWS dibaca untuk dasarian tanggal baris itu di kab/kota kasus;
    titik kontrol spasial tidak diberi skor CEWS (kab/kotanya tidak dicari di sini)."""
    case_scores, temporal, spatial = {}, {}, {}
    for r in sampel.itertuples():
        pair = (r.skor_potensi, r.skor_zkgt)
        if r.jenis == 'kasus':
            case_scores[r.kasus_id] = pair
        elif r.jenis == 'kontrol_waktu':
            temporal[(r.kasus_id, int(r.tahun), int(r.bulan))] = pair
        else:
            spatial[(r.kasus_id, r.jenis, round(r.lat, 6), round(r.lon, 6))] = pair

    def pvmbg(row) -> tuple:
        if row.jenis in ('kasus', 'kontrol_bulan'):
            return case_scores.get(row.kasus_id, missing)
        if row.jenis == 'kontrol_waktu':
            return temporal.get((row.kasus_id, row.tanggal.year, row.tanggal.month), missing)
        return spatial.get((row.kasus_id, row.jenis, round(row.lat, 6), round(row.lon, 6)), missing)

    def cews_level(row) -> float:
        period = dasarian(row.tanggal)
        if row.jenis in longsor.KONTROL_RUANG or period not in available:
            return np.nan
        # Kab/kota yang tidak tercantum pada dasarian yang ada dianggap Aman (PROTOKOL.md bagian 5).
        return levels.get((kab.get(row.kasus_id), *period), 0)

    kab = inventory.set_index('id')['kab_kode']
    missing = (np.nan, np.nan)
    out = table.copy()
    pairs = [pvmbg(row) for row in out.itertuples()]
    out['skor_potensi'] = [p[0] for p in pairs]
    out['skor_zkgt'] = [p[1] for p in pairs]
    out['skor_cews'] = [cews_level(row) for row in out.itertuples()]
    return out


def tambah_skor(table: pd.DataFrame, source: dict, inventory: pd.DataFrame, kelas: pd.DataFrame | None) -> pd.DataFrame:
    """Skor model beku dan aturan pembanding yang dihitung dari hujan yang sama."""
    out = table.copy()
    for column, name in (('skor_sigap', source['terpilih']), ('skor_hujan', source['hujan_saja']), ('skor_lengas', source['dengan_lengas'])):
        out[column] = pengembangan.beri_skor(out, KANDIDAT[name], source['kandidat'][name]['beta'])
    for name in KANDIDAT:
        out[f'skor_{name}'] = pengembangan.beri_skor(out, KANDIDAT[name], source['kandidat'][name]['beta'])
    thresholds = np.asarray(source['ambang_level']['nilai'], float)
    out['level_sigap'] = np.where(out['skor_sigap'].notna(), np.searchsorted(thresholds, out['skor_sigap'].to_numpy(float), side='right'), np.nan)
    out['pulau'] = out['kasus_id'].map(inventory.set_index('id')['prov_kode'].map(pulau))
    ok = out['p0'].notna()
    out['skor_bilews'] = [skor_bilews(p, a, i) if valid else np.nan for p, a, i, valid in zip(out['p0'], out['ar3'], out['pulau'], ok)]
    out['skor_v02'] = np.nan
    out['skor_v1'] = np.nan
    if kelas is not None:
        lookup = {(round(lat, 5), round(lon, 5)): k for lat, lon, k in zip(kelas['lat'], kelas['lon'], kelas['kelas'])}
        classes = [lookup.get((round(lat, 5), round(lon, 5))) for lat, lon in zip(out['lat'], out['lon'])]
        out['skor_v02'] = [level_v02(p, r, k) if valid and k is not None else np.nan for p, r, k, valid in zip(out['p0'], out['r3'], classes, ok)]
        out['skor_v1'] = [level_v1(level, k) if np.isfinite(level) and k is not None else np.nan for level, k in zip(out['level_sigap'], classes)]
    return out


# ---------- Ukuran ----------

KLASTER, PER_KASUS, BOBOT_KLASTER = 'klaster', 'kasus', 'bobot klaster'


def ringkas(values: pd.Series, table: pd.DataFrame, level: float, cara: str) -> tuple[float, float, float, int]:
    """Rata-rata nilai per kasus, selangnya, dan jumlah klaster, menurut `cara`:

    - KLASTER (bawaan): rata-rata semua kasus; kasus pada hari dan kab/kota yang sama
      diambil ulang bersama (PROTOKOL_LONGSOR.md bagian 7).
    - PER_KASUS: kasus diambil ulang satu per satu, seperti RQ-L1.
    - BOBOT_KLASTER: tiap klaster dirata-rata dulu, lalu semua klaster berbobot sama."""
    clusters = longsor.klaster_dari(table, values.index)
    n_clusters = len(set(clusters)) if clusters is not None else len(values)
    if cara == PER_KASUS or clusters is None:
        return (*rata_ci(values.to_numpy(), level), n_clusters)
    if cara == BOBOT_KLASTER:
        return (*rata_ci(rata_klaster(values.to_numpy(), clusters)[0], level), n_clusters)
    return (*rata_ci(values.to_numpy(), level, klaster=clusters), n_clusters)


def auc(table: pd.DataFrame, score: str, kinds: tuple[str, ...], level: float = 0.95, cara: str = KLASTER) -> dict:
    per_case = konkordansi_kasus(table, score, kinds)
    mean, lo, hi, n_clusters = ringkas(per_case['konkordansi'], table, level, cara)
    return {'n_kasus': int(len(per_case)), 'n_klaster': n_clusters, 'nilai': mean, 'bawah': lo, 'atas': hi, 'tingkat': level}


def selisih(table: pd.DataFrame, a: str, b: str, kinds: tuple[str, ...], level: float = 0.95, cara: str = KLASTER) -> dict:
    """AUC(a) − AUC(b) pada kasus dan baris rujukan yang sama (keduanya punya skor)."""
    both = table[table[a].notna() & table[b].notna()]
    ka, kb = konkordansi_kasus(both, a, kinds), konkordansi_kasus(both, b, kinds)
    shared = ka.index.intersection(kb.index)
    mean, lo, hi, n_clusters = ringkas(ka.loc[shared, 'konkordansi'] - kb.loc[shared, 'konkordansi'], table, level, cara)
    return {
        'n_kasus': int(len(shared)), 'n_klaster': n_clusters, 'nilai': mean, 'bawah': lo, 'atas': hi, 'tingkat': level,
        'auc_a': float(ka.loc[shared, 'konkordansi'].mean()) if len(shared) else np.nan,
        'auc_b': float(kb.loc[shared, 'konkordansi'].mean()) if len(shared) else np.nan,
    }


def baris(bagian: str, sumber: str, analisis: str, skor: str, kontrol: str, hasil: dict, pembanding: str = '') -> dict:
    return {'bagian': bagian, 'sumber': sumber, 'analisis': analisis, 'skor': skor, 'pembanding': pembanding, 'kontrol': kontrol, **hasil}


def hanya(table: pd.DataFrame, ids) -> pd.DataFrame:
    return table[table['kasus_id'].isin(set(ids))]


# ---------- Bagian-bagian analisis ----------

def bagian_auc(main: pd.DataFrame, sumber: str) -> list[dict]:
    """AUC berpasangan tiap skor terhadap tiap jenis rujukan."""
    rows = []
    for score in SKOR:
        for label, kinds in KONTROL.items():
            result = auc(main, score, kinds)
            if result['n_kasus']:
                rows.append(baris('auc', sumber, 'utama', score, label, result))
    return rows


def hitung_hipotesis(main: pd.DataFrame, cara: str = KLASTER) -> dict:
    """Empat ukuran hipotesis PROTOKOL_LONGSOR.md bagian 7."""
    return {
        'h1a': selisih(main, 'skor_sigap', 'skor_potensi', KONTROL[BULAN_LAIN], TINGKAT_UTAMA, cara),
        'h1b': selisih(main, 'skor_sigap', 'skor_cews', KONTROL[BULAN_LAIN], TINGKAT_UTAMA, cara),
        'h2': auc(main, 'skor_sigap', KONTROL[SEBULAN], cara=cara),
        'h3': selisih(main, 'skor_lengas', 'skor_hujan', KONTROL[SEMUA_WAKTU], cara=cara),
    }


def baris_hipotesis(h: dict, bagian: str, sumber: str, akhiran: str = '') -> list[dict]:
    return [
        baris(bagian, sumber, f'H1a{akhiran}', 'skor_sigap', BULAN_LAIN, h['h1a'], 'skor_potensi'),
        baris(bagian, sumber, f'H1b{akhiran}', 'skor_sigap', BULAN_LAIN, h['h1b'], 'skor_cews'),
        baris(bagian, sumber, f'H2{akhiran}', 'skor_sigap', SEBULAN, h['h2']),
        baris(bagian, sumber, f'H3{akhiran}', 'skor_lengas', SEMUA_WAKTU, h['h3'], 'skor_hujan'),
    ]


def bagian_hipotesis(main: pd.DataFrame, sumber: str) -> tuple[list[dict], dict]:
    """Hipotesis beserta putusannya (selang dari bootstrap klaster), lalu ukuran yang
    sama dengan dua cara hitung lain sebagai sensitivitas."""
    h = hitung_hipotesis(main)
    keputusan = {'H1a': h['h1a']['bawah'] > 0, 'H1b': h['h1b']['bawah'] > 0, 'H2': h['h2']['bawah'] > 0.5, 'H3': h['h3']['bawah'] > 0, **h}
    rows = baris_hipotesis(h, 'hipotesis', sumber)
    for cara, akhiran in ((PER_KASUS, ', bootstrap per kasus'), (BOBOT_KLASTER, ', bobot sama per klaster')):
        rows += baris_hipotesis(hitung_hipotesis(main, cara), 'hipotesis_cara_lain', sumber, akhiran)
    return rows, keputusan


def bagian_kandidat(main: pd.DataFrame, sumber: str) -> list[dict]:
    """AUC keempat kandidat pada data uji, sebagai pelengkap (tidak dipakai untuk memilih)."""
    rows = []
    for name in KANDIDAT:
        for label in (SEBULAN, BULAN_LAIN, SEMUA_WAKTU):
            result = auc(main, f'skor_{name}', KONTROL[label])
            if result['n_kasus']:
                rows.append(baris('kandidat', sumber, f'kandidat {name}', f'skor_{name}', label, result))
    return rows


def bagian_selisih(main: pd.DataFrame, sumber: str) -> list[dict]:
    """Selisih AUC SIGAP-L terhadap tiap pembanding, dan model dengan vs tanpa kelembapan tanah."""
    rows = []
    for other in PEMBANDING:
        for label in (SEBULAN, BULAN_LAIN, PROVINSI):
            result = selisih(main, 'skor_sigap', other, KONTROL[label])
            if result['n_kasus']:
                rows.append(baris('selisih', sumber, 'utama', 'skor_sigap', label, result, other))
    for label in (SEBULAN, BULAN_LAIN):
        rows.append(baris('selisih', sumber, 'RQ-L2', 'skor_lengas', label, selisih(main, 'skor_lengas', 'skor_hujan', KONTROL[label]), 'skor_hujan'))
    # Aturan aplikasi sebelum dan sesudah: v1 dikurangi v0.2.
    for label in (SEBULAN, BULAN_LAIN, PROVINSI):
        result = selisih(main, 'skor_v1', 'skor_v02', KONTROL[label])
        if result['n_kasus']:
            rows.append(baris('selisih', sumber, 'aturan aplikasi', 'skor_v1', label, result, 'skor_v02'))
    return rows


def bagian_ambang(main: pd.DataFrame, sumber: str) -> list[dict]:
    """POD, POFD, dan TSS pada ambang yang sudah ditetapkan."""
    rows = []
    for score, cuts in AMBANG.items():
        for label in (SEBULAN, BULAN_LAIN):
            for cut in cuts:
                result = pod_pofd(main, score, KONTROL[label], cut)
                if np.isfinite(result['pod']):
                    rows.append(baris('ambang', sumber, f'≥ {cut}', score, label, result))
    return rows


def maks_tiga_hari(sumber: str, sets: pd.DataFrame, source: dict) -> pd.DataFrame:
    """Sensitivitas tanggal: skor tiap baris = nilai terbesar pada D-1, D, dan D+1."""
    name = source['terpilih']
    beta = source['kandidat'][name]['beta']
    stacked = np.vstack([pengembangan.beri_skor(pengembangan.muat_fitur(sumber, sets, geser), KANDIDAT[name], beta) for geser in (-1, 0, 1)])
    out = sets.reset_index(drop=True).copy()
    out['skor_maks3'] = np.where(np.isfinite(stacked).all(axis=0), stacked.max(axis=0), np.nan)
    return out


def salin_klaster(target: pd.DataFrame, table: pd.DataFrame) -> pd.DataFrame:
    """Kolom `klaster` tabel utama untuk tabel lain yang berisi kasus yang sama."""
    return target.assign(klaster=target['kasus_id'].map(table.drop_duplicates('kasus_id').set_index('kasus_id')['klaster']))


def bagian_sensitivitas(table: pd.DataFrame, harian: set, info: pd.DataFrame, sumber: str, sets: pd.DataFrame, source: dict, shared: dict) -> list[dict]:
    """Analisis sensitivitas PROTOKOL_LONGSOR.md bagian 8 untuk SIGAP-L."""
    rows = []

    def sens(name: str, subset: pd.DataFrame, score: str = 'skor_sigap') -> None:
        for label in (SEBULAN, BULAN_LAIN):
            result = auc(subset, score, KONTROL[label])
            if result['n_kasus']:
                rows.append(baris('sensitivitas', sumber, name, score, label, result))

    main = hanya(table, harian)
    case_info = info.loc[sorted(harian)]
    island = case_info['prov_kode'].map(pulau)
    sens('semua presisi tanggal', table)
    for year, group in case_info.groupby(pd.to_datetime(case_info['tanggal']).dt.year):
        sens(f'tahun {year}', hanya(main, group.index))
    for name, group in case_info.groupby('sumber'):
        sens(f'sumber {name}', hanya(main, group.index))
    sens('Jawa', hanya(main, island.index[island == 'jawa']))
    sens('luar Jawa', hanya(main, island.index[island != 'jawa']))
    sens('tipe diketahui', hanya(main, case_info.index[case_info['tipe_diketahui']]))
    sens('tanpa kasus yang didahului gempa kuat', hanya(main, harian - shared['gempa']))
    if not shared['acak']:
        sens('skor tertinggi D-1 sampai D+1', hanya(salin_klaster(maks_tiga_hari(sumber, sets, source), table), harian), 'skor_maks3')
    return rows


# ---------- Lead time ----------

def hujan_pada(series, d) -> float:
    i = series.indeks(d)
    return float(series.hujan[i]) if 0 <= i < len(series.hujan) else np.nan


def skor_lead(row, lead: int, model: str, record: dict, observed, fitur, beta) -> float:
    """Skor SIGAP-L untuk hari rujukan baris ini bila peringatan terbit `lead` hari sebelumnya:
    hujan hari D memakai prakiraan lead, hujan D-1 memakai prakiraan lead−1, dan hari
    yang sudah lewat saat peringatan terbit memakai arsip."""
    def hujan(hari_mundur: int) -> float:
        issued = lead - hari_mundur
        series = cuaca.deret_prakiraan(record, model, issued) if issued >= 1 else observed
        return hujan_pada(series, row.tanggal - timedelta(days=hari_mundur))

    values = {'l0': np.log1p(hujan(0)), 'l12': np.log1p(hujan(1) + hujan(2)), 'l39': row.l39, 'l1032': row.l1032, 'sm': row.sm}
    return float(sum(b * values[f] for f, b in zip(fitur, beta)))


def tabel_lead(table: pd.DataFrame, source: dict, gudang: cuaca.Gudang) -> pd.DataFrame:
    """Skor SIGAP-L pada lead 0 (arsip), 1, dan 2 hari untuk kasus sejak prakiraan lama
    tersedia, beserta rujukan sebulannya. Hujan dan kelembapan tanah sebelum hari
    terbit tetap dari arsip, karena saat itu sudah diketahui."""
    name = source['terpilih']
    fitur, beta = KANDIDAT[name], np.asarray(source['kandidat'][name]['beta'], float)
    case_dates = table[table['jenis'] == 'kasus'].set_index('kasus_id')['tanggal']
    recent = set(case_dates.index[case_dates >= longsor.PRAKIRAAN_SEJAK])
    rows = table[table['jenis'].isin(('kasus', 'kontrol_bulan')) & table['skor_sigap'].notna() & table['kasus_id'].isin(recent)]
    out = rows[['kasus_id', 'jenis', 'tanggal', 'skor_sigap']].rename(columns={'skor_sigap': 'lead0'}).reset_index(drop=True)
    if 'klaster' in rows:
        out['klaster'] = rows['klaster'].to_numpy()
    archive = cuaca.Gudang(longsor.GUDANG_IFS)
    pairs = []
    for row in rows.itertuples():
        record = gudang.isi.get(cuaca.kunci(row.lat, row.lon, *longsor.jendela_prakiraan(case_dates[row.kasus_id])))
        observed = archive.deret(cuaca.kunci(row.lat, row.lon, row.mulai, row.selesai))
        pairs.append((row, record, observed))
    for model in cuaca.MODEL_PRAKIRAAN:
        for lead in cuaca.LEAD_HARI:
            out[f'{model}|{lead}'] = [
                skor_lead(row, lead, model, record, observed, fitur, beta) if record is not None and observed is not None else np.nan
                for row, record, observed in pairs
            ]
    return out


def bagian_lead(main: pd.DataFrame, sumber: str, source: dict, gudang: cuaca.Gudang) -> list[dict]:
    """AUC rujukan sebulan pada lead 0, 1, 2 untuk tiap model prakiraan, pada baris
    yang prakiraannya lengkap untuk kedua lead."""
    lead = tabel_lead(main, source, gudang)
    rows = []
    for model in cuaca.MODEL_PRAKIRAAN:
        columns = [f'{model}|{k}' for k in cuaca.LEAD_HARI]
        complete = lead[lead[['lead0', *columns]].notna().all(axis=1)]
        labelled = [('lead0', 'lead 0 (arsip)')] + [(c, f'lead {c[-1]} hari') for c in columns]
        for column, label in labelled:
            result = auc(complete, column, KONTROL[SEBULAN])
            if result['n_kasus']:
                rows.append(baris('lead', sumber, label, 'skor_sigap', SEBULAN, result, model))
        for column in columns:
            result = selisih(complete, column, 'lead0', KONTROL[SEBULAN])
            if result['n_kasus']:
                rows.append(baris('lead', sumber, f'lead {column[-1]} hari − lead 0', 'skor_sigap', SEBULAN, result, model))
    return rows


def evaluasi_sumber(sumber: str, sets: pd.DataFrame, model: dict, inventory: pd.DataFrame, shared: dict, utama: bool) -> tuple[list[dict], dict]:
    """Semua analisis untuk satu sumber data. Sensitivitas dan lead time hanya untuk data utama."""
    source = model['sumber'][sumber]
    table = pengembangan.muat_fitur(sumber, sets)
    if shared['acak']:
        table = pengembangan.acak_label(table)
    table = tambah_skor(table, source, inventory, shared['kelas'])
    table = tambah_produk_resmi(table, shared['sampel'], inventory, shared['levels'], shared['available'])
    table['klaster'] = table['kasus_id'].map(longsor.klaster_kasus(inventory))
    info = inventory.set_index('id')
    ids = table.loc[table['jenis'] == 'kasus', 'kasus_id']
    harian = set(ids[ids.map(info['presisi_tanggal']) == 'hari'])
    main = hanya(table, harian)

    hypothesis_rows, keputusan = bagian_hipotesis(main, sumber)
    rows = bagian_auc(main, sumber) + hypothesis_rows + bagian_kandidat(main, sumber) + bagian_selisih(main, sumber) + bagian_ambang(main, sumber)
    if utama:
        rows += bagian_sensitivitas(table, harian, info, sumber, sets, source, shared)
        rows += bagian_lead(main, sumber, source, shared['prakiraan'])
    return rows, keputusan


# ---------- Laporan ----------

def fmt(value, digits: int = 3) -> str:
    return '–' if value is None or (isinstance(value, float) and not np.isfinite(value)) else f'{value:.{digits}f}'


def selang(r) -> str:
    return f"{fmt(r['nilai'])} [{fmt(r['bawah'])}, {fmt(r['atas'])}]"


def putusan(ok: bool) -> str:
    return 'terdukung' if ok else 'tidak terdukung'


def n_teks(r) -> str:
    return f"{int(r['n_kasus'])} ({int(r['n_klaster'])})"


def md_hipotesis(k: dict, sumber: str) -> list[str]:
    return [
        f'## Hipotesis yang ditetapkan sebelumnya (data utama: {sumber})',
        '',
        '| Hipotesis | Ukuran | n kasus (klaster) | Nilai [selang] | Syarat | Putusan |',
        ENAM_KOLOM,
        f"| H1a | AUC SIGAP-L − AUC potensi bulanan PVMBG, rujukan bulan lain ({fmt(k['h1a']['auc_a'])} − {fmt(k['h1a']['auc_b'])}) "
        f"| {n_teks(k['h1a'])} | {selang(k['h1a'])} (97,5%) | batas bawah > 0 | {putusan(k['H1a'])} |",
        f"| H1b | AUC SIGAP-L − AUC peringatan hujan BMKG, rujukan bulan lain ({fmt(k['h1b']['auc_a'])} − {fmt(k['h1b']['auc_b'])}) "
        f"| {n_teks(k['h1b'])} | {selang(k['h1b'])} (97,5%) | batas bawah > 0 | {putusan(k['H1b'])} |",
        f"| H2 | AUC SIGAP-L, rujukan sebulan | {n_teks(k['h2'])} | {selang(k['h2'])} (95%) | batas bawah > 0,5 | {putusan(k['H2'])} |",
        f"| H3 (RQ-L2) | AUC model dengan kelembapan tanah − AUC model hujan saja, semua rujukan waktu ({fmt(k['h3']['auc_a'])} − {fmt(k['h3']['auc_b'])}) "
        f"| {n_teks(k['h3'])} | {selang(k['h3'])} (95%) | batas bawah > 0 | {putusan(k['H3'])} |",
    ]


def md_hipotesis_cara_lain(part: pd.DataFrame) -> list[str]:
    if part.empty:
        return []
    lines = [
        '', '### Ukuran yang sama dengan cara hitung lain', '',
        'Putusan di atas memakai bootstrap klaster. Dua baris pembanding per hipotesis: kasus diambil ulang satu per satu (cara RQ-L1), '
        'dan tiap klaster hari × kab/kota diberi bobot yang sama.', '',
        '| Ukuran | n kasus (klaster) | Nilai [selang] |', '|---|---|---|',
    ]
    return lines + [f"| {r['analisis']} | {n_teks(r)} | {selang(r)} ({r['tingkat'] * 100:g}%) |" for r in part.to_dict('records')]


def md_kandidat(part: pd.DataFrame, sumber: str) -> list[str]:
    if part.empty:
        return []
    lines = ['', f'### Keempat kandidat pada data uji — {sumber} (pelengkap; tidak dipakai untuk memilih)', '',
             f'| Kandidat | {SEBULAN} | {BULAN_LAIN} | {SEMUA_WAKTU} |', EMPAT_KOLOM]
    for name, group in part.groupby('analisis', sort=True):
        cells = [selang(group[group['kontrol'] == label].iloc[0]) if (group['kontrol'] == label).any() else '–' for label in (SEBULAN, BULAN_LAIN, SEMUA_WAKTU)]
        lines.append(f'| {name} | ' + ' | '.join(cells) + ' |')
    return lines


def md_auc(part: pd.DataFrame, sumber: str, source: dict) -> list[str]:
    lines = [
        '',
        f'## AUC berpasangan per skor — {pengembangan.SUMBER[sumber]}',
        '',
        f"Model: kandidat {source['terpilih']} ({', '.join(KANDIDAT[source['terpilih']])}); hujan saja {source['hujan_saja']}, "
        f"dengan kelembapan tanah {source['dengan_lengas']}. Kasus berpresisi tanggal harian.",
        '',
        '| Skor | ' + ' | '.join(KONTROL) + ' |',
        '|---|' + '---|' * len(KONTROL),
    ]
    for score, label in SKOR.items():
        cells = []
        for control in KONTROL:
            hit = part[(part['skor'] == score) & (part['kontrol'] == control)]
            cells.append(f"{selang(hit.iloc[0])} (n={int(hit.iloc[0]['n_kasus'])})" if len(hit) else '–')
        if any(c != '–' for c in cells):
            lines.append(f'| {label} | ' + ' | '.join(cells) + ' |')
    return lines + ['', 'Rujukan sebulan berada pada bulan kejadian di lokasi yang sama, jadi skor PVMBG-nya sama dengan kasusnya dan AUC-nya 0,5 menurut rancangan.']


def md_selisih(part: pd.DataFrame, sumber: str) -> list[str]:
    if part.empty:
        return []
    lines = ['', f'### Selisih AUC pada kasus dan rujukan yang sama — {sumber}', '', '| Skor | dikurangi | Rujukan | n kasus | Selisih [CI 95%] | AUC keduanya |', ENAM_KOLOM]
    for r in part.to_dict('records'):
        lines.append(f"| {SKOR[r['skor']]} | {SKOR[r['pembanding']]} | {r['kontrol']} | {int(r['n_kasus'])} | {selang(r)} | {fmt(r['auc_a'])} / {fmt(r['auc_b'])} |")
    return lines


def md_ambang(part: pd.DataFrame, sumber: str) -> list[str]:
    if part.empty:
        return []
    names = {**SKOR, 'level_sigap': 'SIGAP-L (level pemicu)'}
    lines = ['', f'### POD dan POFD pada ambang yang ditetapkan sebelumnya — {sumber}', '', '| Skor | Ambang | Rujukan | POD | POFD | TSS |', ENAM_KOLOM]
    for r in part.to_dict('records'):
        lines.append(f"| {names[r['skor']]} | {r['analisis']} | {r['kontrol']} | {fmt(r['pod'], 2)} | {fmt(r['pofd'], 2)} | {fmt(r['tss'], 2)} |")
    return lines


def md_sensitivitas(part: pd.DataFrame) -> list[str]:
    if part.empty:
        return []
    lines = ['', '## Sensitivitas (data utama, SIGAP-L)', '', '| Analisis | Rujukan | n kasus | AUC [CI 95%] |', EMPAT_KOLOM]
    return lines + [f"| {r['analisis']} | {r['kontrol']} | {int(r['n_kasus'])} | {selang(r)} |" for r in part.to_dict('records')]


def md_lead(part: pd.DataFrame) -> list[str]:
    if part.empty:
        return []
    lines = [
        '', '## Lead time (rujukan sebulan; kasus sejak Februari 2024)', '',
        'Hujan hari rujukan dan sehari sebelumnya diganti prakiraan yang terbit 1 atau 2 hari lebih awal; besaran lain dari arsip. '
        'Tiap model dinilai pada baris yang prakiraannya lengkap untuk kedua lead.', '',
        '| Model prakiraan | Analisis | n kasus | AUC atau selisih [CI 95%] |', EMPAT_KOLOM,
    ]
    return lines + [f"| {r['pembanding']} | {r['analisis']} | {int(r['n_kasus'])} | {selang(r)} |" for r in part.to_dict('records')]


def markdown(table: pd.DataFrame, model: dict, meta: dict, keputusan: dict) -> str:
    def part(bagian: str, sumber: str | None = None) -> pd.DataFrame:
        chosen = table[table['bagian'] == bagian]
        return chosen if sumber is None else chosen[chosen['sumber'] == sumber]

    lock = meta.get('protokol_uji', model['protokol'])
    frozen_under = '' if lock['commit'] == model['protokol']['commit'] else f" Model dibekukan di bawah versi protokol sebelumnya, commit `{model['protokol']['commit'][:9]}`."
    stage = [] if meta.get('tahap', 'lengkap') == 'lengkap' else [
        '',
        '**Tahap 1: analisis temporal.** Keempat hipotesis, sensitivitas, dan lead time hanya memakai rujukan temporal. Analisis spasial '
        '(titik kontrol provinsi dan kab/kota) ditambahkan setelah data cuacanya selesai diunduh, dengan model beku dan kode yang sama; '
        'angka di bawah ini tidak boleh berubah saat itu (PROTOKOL_LONGSOR.md bagian 13).',
    ]
    lines = [
        '# Hasil RQ-L2/L3 — uji konfirmatori model SIGAP-L pada kejadian 2022–2025',
        '',
        f"Dihitung {meta['dihitung']}. Protokol `research/PROTOKOL_LONGSOR.md` commit `{lock['commit'][:9]}` ({lock['waktu']}).{frozen_under} "
        f"Model beku `results/longsor_model.json`, sidik `{model['sidik'][:16]}…`, dibuat {model['dibuat']}.",
        *stage,
        '',
        f"Selang dari bootstrap klaster {BOOTSTRAP_N} kali: kasus pada hari dan kab/kota yang sama diambil ulang bersama. "
        f"Kasus uji berpresisi tanggal harian: {meta['n_harian']} dari {meta['n_kasus']} kasus 2022–2025.",
        '',
        *md_hipotesis(keputusan[model['sumber_utama']], model['sumber_utama']),
        *md_hipotesis_cara_lain(part('hipotesis_cara_lain', model['sumber_utama'])),
    ]
    for sumber, source in model['sumber'].items():
        lines += (md_auc(part('auc', sumber), sumber, source) + md_kandidat(part('kandidat', sumber), sumber)
                  + md_selisih(part('selisih', sumber), sumber) + md_ambang(part('ambang', sumber), sumber))
    lines += md_sensitivitas(part('sensitivitas')) + md_lead(part('lead'))
    lines += [
        '',
        'Catatan: label "terdukung" mengikuti syarat di PROTOKOL_LONGSOR.md bagian 7 dan hanya berlaku untuk data utama. '
        'Analisis dengan IMERG memeriksa apakah hasilnya bertahan dengan sumber hujan lain; itu bukan uji tersendiri.',
        '',
    ]
    return '\n'.join(lines)


def muat_model_terkunci() -> tuple[dict, dict]:
    """Model beku dan kunci protokol saat uji, setelah memastikan protokol terkunci dan
    model dibekukan di bawah protokol itu atau versi sebelumnya yang sudah dikomit.

    Versi protokol yang lebih baru boleh dipakai untuk uji selama bagian modelnya
    (PROTOKOL_LONGSOR.md bagian 3–6) tidak berubah; riwayat versi protokol mencatat
    apa yang berubah."""
    lock = longsor.kunci_protokol()
    model = longsor.muat_model()
    if model.get('label_teracak'):
        raise SystemExit('results/longsor_model.json berasal dari uji alur berlabel acak. Jalankan ulang 04_model_longsor.py.')
    if not longsor.leluhur(model['protokol']['commit'], lock['commit']):
        raise SystemExit('Model dibekukan dengan protokol yang bukan pendahulu protokol sekarang. Jalankan ulang 04_model_longsor.py.')
    if not all(s['periksa_alur']['lulus'] for s in model['sumber'].values()):
        raise SystemExit('Pemeriksaan alur di data pengembangan gagal. Periksa data sebelum uji (PROTOKOL_LONGSOR.md bagian 6.4).')
    return model, lock


KUNCI_BARIS = ['bagian', 'sumber', 'analisis', 'skor', 'pembanding', 'kontrol']
KOLOM_ANGKA = ['n_kasus', 'n_klaster', 'nilai', 'bawah', 'atas', 'pod', 'pofd', 'tss']


def beda_dari_hasil_lama(old: pd.DataFrame, new: pd.DataFrame) -> list[str]:
    """Baris hasil lama yang tidak terulang persis di hasil baru (kosong = semua terulang).

    Dipakai saat laporan ditulis ulang, misalnya ketika analisis spasial ditambahkan
    ke hasil tahap temporal: angka yang sudah dilaporkan tidak boleh berubah."""
    old, new = (frame.assign(pembanding=frame['pembanding'].fillna('')) for frame in (old, new))
    merged = old.merge(new, on=KUNCI_BARIS, how='left', suffixes=('_lama', '_baru'), indicator=True)
    changed = merged['_merge'] == 'left_only'
    for column in KOLOM_ANGKA:
        a, b = f'{column}_lama', f'{column}_baru'
        if a in merged and b in merged:
            changed |= ~np.isclose(merged[a].astype(float), merged[b].astype(float), rtol=0, atol=1e-12, equal_nan=True)
    return [' | '.join(str(v) for v in row) for row in merged.loc[changed, KUNCI_BARIS].itertuples(index=False)]


def pastikan_siap(sets: pd.DataFrame, sumber: tuple[str, ...]) -> None:
    """Uji hanya dijalankan sekali semua masukannya ada: cuaca semua baris data uji,
    prakiraan lama, tanda gempa, dan kelas bahaya."""
    longsor.pastikan_terunduh(sets, sumber)
    forecast = cuaca.Gudang(longsor.GUDANG_PRAKIRAAN)
    cases = sets[(sets['jenis'] == 'kasus') & (sets['tanggal'] >= longsor.PRAKIRAAN_SEJAK)]
    lacking = sum(cuaca.kunci(c.lat, c.lon, *longsor.jendela_prakiraan(c.tanggal)) not in forecast for c in cases.itertuples())
    absent = [path.name for path in (longsor.KASUS_GEMPA, longsor.KELAS_BAHAYA) if not path.exists()]
    if lacking or absent:
        raise SystemExit(f'Masukan uji belum lengkap: prakiraan lama kurang {lacking} kasus; berkas belum ada: {absent or "-"}. '
                         'Lanjutkan dulu dengan 03_cuaca_longsor.py.')


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--acak-label', action='store_true', help='uji alur dengan label teracak; keluaran ke data/longsor/uji_alur/')
    parser.add_argument('--tahap', choices=('lengkap', 'waktu'), default='lengkap',
                        help='waktu = hanya analisis temporal (hipotesis, sensitivitas, lead time), tanpa titik kontrol spasial; '
                             'lengkap = semuanya (PROTOKOL_LONGSOR.md bagian 13)')
    parser.add_argument('--timpa', action='store_true',
                        help='tulis ulang hasil walau angka lama tidak terulang persis; hanya setelah ada catatan penerapan di protokol')
    args = parser.parse_args()

    out_dir = longsor.FOLDER / 'uji_alur' if args.acak_label else RESULTS
    if args.acak_label:
        model = json.loads((out_dir / longsor.MODEL_BEKU.name).read_text(encoding='utf-8'))
        lock = model['protokol']
    else:
        model, lock = muat_model_terkunci()

    inventory = longsor.muat_kasus()
    sets = longsor.muat_himpunan()
    sets = sets[sets['himpunan'] == 'uji']
    if args.tahap == 'waktu':
        sets = sets[~sets['jenis'].isin(longsor.KONTROL_RUANG)]
    sets = sets.reset_index(drop=True)
    if not args.acak_label:
        pastikan_siap(sets, tuple(model['sumber']))
    cews_levels, cews_available = cews.load_levels()
    shared = {
        'acak': args.acak_label,
        'sampel': pd.read_parquet(DATA / 'sampel_pvmbg.parquet'),
        'levels': cews_levels,
        'available': cews_available,
        'kelas': pd.read_parquet(longsor.KELAS_BAHAYA) if longsor.KELAS_BAHAYA.exists() else None,
        'gempa': set(pd.read_csv(longsor.KASUS_GEMPA)['kasus_id']) if longsor.KASUS_GEMPA.exists() else set(),
        'prakiraan': cuaca.Gudang(longsor.GUDANG_PRAKIRAAN),
    }
    rows, keputusan = [], {}
    for sumber in model['sumber']:
        part, keputusan[sumber] = evaluasi_sumber(sumber, sets, model, inventory, shared, utama=sumber == model['sumber_utama'])
        rows += part
    table = pd.DataFrame(rows)

    ids = sets.loc[sets['jenis'] == 'kasus', 'kasus_id']
    meta = {
        'dihitung': datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC'),
        'n_kasus': int(ids.nunique()),
        'n_harian': int((ids.map(inventory.set_index('id')['presisi_tanggal']) == 'hari').sum()),
        'tahap': args.tahap,
        'protokol_uji': lock,
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    previous = out_dir / 'rq_l23_ringkasan.csv'
    if previous.exists() and not args.acak_label and not args.timpa:
        changed = beda_dari_hasil_lama(pd.read_csv(previous), table)
        if changed:
            raise SystemExit(f'{len(changed)} baris hasil lama tidak terulang persis, jadi hasil tidak ditimpa. Contoh: {changed[:3]}')
    table.to_csv(previous, index=False)
    (out_dir / 'rq_l23_ringkasan.md').write_text(markdown(table, model, meta, keputusan), encoding='utf-8')
    k = keputusan[model['sumber_utama']]
    print(f"H1a {putusan(k['H1a'])}, H1b {putusan(k['H1b'])}, H2 {putusan(k['H2'])}, H3 {putusan(k['H3'])}")
    print(f'Keluaran di {out_dir}')


if __name__ == '__main__':
    main()
