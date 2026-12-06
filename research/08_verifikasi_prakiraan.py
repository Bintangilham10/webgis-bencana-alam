"""Verifikasi indikasi longsor SIGAP pada prakiraan yang terekam (RQ-L4).

Pertanyaannya: kalau pemicu longsor SIGAP-L digerakkan prakiraan hujan yang direkam saat
itu juga, apakah ia membedakan hari-hari longsor dari hari lain di kab/kota yang sama?
Kejadian diambil dari arsip berita (sigap_riset/berita.py), skor dari arsip indikasi per
siklus model (sigap_riset/indikasi.py). Rancangan, hipotesis, dan aturan putusannya ada
di PROTOKOL_LONGSOR_PROSPEKTIF.md. Langkah `uji` menolak berjalan sebelum protokol dan
daftar kejadian dikomit tanpa perubahan dan commit itu ada di origin/main.

Jalankan dari root repo:
    research/.venv/Scripts/python research/08_verifikasi_prakiraan.py inventaris
        daftar kejadian dan lembar audit dari arsip berita (tidak membaca indikasi)
    research/.venv/Scripts/python research/08_verifikasi_prakiraan.py siklus
        hitung ulang indikasi dari hujan terarsip dan cocokkan dengan level terarsip
        (tidak membaca kejadian)
    research/.venv/Scripts/python research/08_verifikasi_prakiraan.py uji --acak-label
        kendali negatif saja: tanggal kejadian diacak, hasilnya harus sekitar 0,5
    research/.venv/Scripts/python research/08_verifikasi_prakiraan.py uji
        uji yang sebenarnya; menulis results/rq_l4_ringkasan.md, .csv, dan rq_l4_kasus.csv

Bagian B (bulan-bulan sesudah November 2026) memakai langkah yang sama dengan
`--bagian b --akhir 2026-12-31` (tanggal terakhir bulan yang sudah lengkap).
"""

from __future__ import annotations

import argparse
import calendar
import html
import json
import math
import subprocess
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

import numpy as np
import pandas as pd

from sigap_riset import arsip, berita, cews, indikasi, longsor, metrik, rancangan
from sigap_riset.paths import DATA, RESULTS, ROOT
from sigap_riset.pemicu import pulau
from sigap_riset.waktu import dasarian

PROTOKOL = ROOT / 'PROTOKOL_LONGSOR_PROSPEKTIF.md'
FOLDER = DATA / 'prospektif'
# Jendela kejadian: tanggal terbit berita pertama dan sehari sebelumnya.
LEBAR = 2
SEED_AUDIT = 20261207
SEED_ACAK = 20261207
N_ACAK = 200
KOLOM_INVENTARIS = ['id', 'satuan', 'nama', 'awal', 'akhir', 'n_hari', 'n_penerbit', 'n_berita', 'rujukan', 'judul']
KOLOM_AUDIT = ['longsor_baru', 'tanggal_longsor', 'kab_kota_benar', 'catatan']
KASUS, RUJUKAN = 'kasus', 'rujukan'
SKOR_UTAMA = 'skor_pemicu'
CARA_KLASTER = ('klaster_tanggal', 'klaster_prov')
# Akhiran nama berkas di results/ (didahului nama bagian, mis. rq_l4_kejadian.csv).
BERKAS_KEJADIAN, BERKAS_INVENTARIS, BERKAS_AUDIT = 'kejadian.csv', 'inventaris.json', 'audit.csv'
NAMA_SKOR = {
    'skor_pemicu': 'Pemicu SIGAP-L (skor)',
    'hujan_1hari': 'Hujan 1 hari (prakiraan)',
    'level_v1': 'Level aturan v1.0',
    'level_v02': 'Level aturan v0.2',
    'cews': 'Peringatan hujan BMKG (CEWS)',
}
NAMA_PULAU = {
    'sumatra': 'Sumatra', 'jawa': 'Jawa', 'bali_nusa_tenggara': 'Bali dan Nusa Tenggara', 'kalimantan': 'Kalimantan',
    'sulawesi': 'Sulawesi', 'maluku': 'Maluku', 'papua': 'Papua',
}


@dataclass(frozen=True)
class Terbitan:
    """Siklus model yang dipakai untuk satu jendela: jam inisialisasi (UTC) dan urutan
    hari pertama jendela di antara tanggal prakiraan siklus itu. Tanggal prakiraan
    pertama (k = 0) adalah hari ketika siklus itu tersedia di Open-Meteo: siklus 00Z
    sekitar 13.40 WIB hari itu, siklus 12Z sekitar 01.40 WIB (median arsip Okt-Des 2026)."""

    jam: int
    k0: int

    @property
    def nama(self) -> str:
        return f'{self.jam:02d}Z+{self.k0}'

    @property
    def jam_sebelum_jendela(self) -> float:
        """Jarak dari saat siklus tersedia sampai jendela mulai (jam; negatif = jendela
        sudah berjalan ketika siklus tersedia)."""
        return 24 * self.k0 - (13 + 40 / 60 if self.jam == 0 else 1 + 40 / 60)


UTAMA = Terbitan(0, 1)
TERBITAN = (Terbitan(12, 0), Terbitan(0, 1), Terbitan(12, 1), Terbitan(0, 2), Terbitan(12, 2))


@dataclass(frozen=True)
class Bagian:
    nama: str
    awal: date
    akhir: date
    arsip: str | None   # commit arsip-data yang dipakai; None = yang terbaru saat inventaris disusun
    stem: str

    def berkas(self, akhiran: str):
        return RESULTS / f'{self.stem}_{akhiran}'


# Bagian A: Oktober–November 2026. Arsip indikasi mulai 1 Okt 2026, jadi jendela 2 hari
# pertama yang punya prakiraan dari sehari sebelumnya berakhir pada 3 Okt.
BAGIAN_A = Bagian('A', date(2026, 10, 3), date(2026, 11, 30), '5b0aef1066327b3b3f10d2aa533683b75d41df9d', 'rq_l4')
AWAL_B = date(2026, 12, 1)
# Tanggal prakiraan pertama dari siklus paling awal di arsip indikasi, per jam inisialisasi.
ARSIP_MULAI = {0: date(2026, 10, 1), 12: date(2026, 10, 2)}


def bagian_dari(nama: str, akhir: str | None) -> Bagian:
    if nama == 'a':
        return BAGIAN_A
    if not akhir:
        raise SystemExit('Bagian B butuh --akhir YYYY-MM-DD (tanggal terakhir bulan yang sudah lengkap).')
    end = date.fromisoformat(akhir)
    if (end + timedelta(days=1)).day != 1 or end < date(2026, 12, 31):
        raise SystemExit('--akhir harus tanggal terakhir sebuah bulan, paling awal 2026-12-31.')
    return Bagian('B', AWAL_B, end, None, 'rq_l4_b')


def sekarang() -> datetime:
    return datetime.now(timezone.utc)


def salin_arsip(folder: str, commit: str | None) -> arsip.Arsip:
    """Salin satu folder arsip pada commit tertentu ke research/data/arsip/. Commit yang
    sudah ada di repo lokal tidak diambil lagi dari GitHub."""
    if commit:
        try:
            return arsip.extract(folder, fetch=False, commit=commit)
        except subprocess.CalledProcessError:
            pass
    return arsip.extract(folder, fetch=True, commit=commit)


# ---------- inventaris kejadian ----------

def jendela(akhir: date, lebar: int) -> list[date]:
    return [akhir - timedelta(days=lebar - 1 - j) for j in range(lebar)]


def bersih(satuan: str, akhir: date, hari: dict, lebar: int) -> bool:
    """True bila tidak ada berita kejadian untuk satuan itu yang terbit pada hari-hari
    jendela atau sehari sesudahnya (berita bisa terbit sehari setelah longsornya)."""
    ada = hari.get(satuan, ())
    return not any(akhir + timedelta(days=j) in ada for j in range(1 - lebar, 2))


def rujukan_bersih(satuan: str, akhir: date, hari: dict, lebar: int) -> list[date]:
    """Akhir jendela rujukan: hari yang sama dalam pekan, di bulan kalender yang sama,
    yang jendelanya bersih dari berita kejadian di satuan itu."""
    return [r for r in rancangan.rujukan_sebulan(akhir) if bersih(satuan, r, hari, lebar)]


def tabel_inventaris(items: list[dict], wilayah: list[dict], bagian: Bagian, min_penerbit: int = berita.MIN_PENERBIT,
                     jeda: int = berita.JEDA_EPISODE, lebar: int = LEBAR) -> pd.DataFrame:
    """Satu baris per episode kejadian yang berawal di dalam periode bagian itu, beserta
    akhir jendela rujukannya. Hanya berita yang dibaca."""
    peta, nama = berita.peta_satuan(wilayah), berita.nama_satuan(wilayah)
    cells = berita.susun_sel(items, peta)
    hari = berita.hari_berita(items, peta)
    rows = []
    for episode in berita.susun_episode(cells, min_penerbit, jeda):
        if not bagian.awal <= episode.awal <= bagian.akhir:
            continue
        rows.append({
            'id': episode.id,
            'satuan': episode.satuan,
            'nama': nama[episode.satuan],
            'awal': episode.awal.isoformat(),
            'akhir': episode.akhir.isoformat(),
            'n_hari': episode.n_hari,
            'n_penerbit': episode.n_penerbit,
            'n_berita': episode.n_berita,
            'rujukan': ';'.join(r.isoformat() for r in rujukan_bersih(episode.satuan, episode.awal, hari, lebar)),
            'judul': cells[(episode.satuan, episode.awal)].berita[0][0],
        })
    return pd.DataFrame(rows, columns=KOLOM_INVENTARIS)


def lembar_audit(items: list[dict], wilayah: list[dict], table: pd.DataFrame, seed: int = SEED_AUDIT) -> pd.DataFrame:
    """Lembar audit manual: semua episode dalam urutan acak, dengan judul dan tautan berita
    hari pertamanya dan kolom kosong untuk penilai. Tidak memuat skor atau level apa pun."""
    cells = berita.susun_sel(items, berita.peta_satuan(wilayah))
    order = np.random.default_rng(seed).permutation(len(table))
    rows = []
    for no, index in enumerate(order, start=1):
        row = table.iloc[int(index)]
        news = cells[(row['satuan'], date.fromisoformat(row['awal']))].berita
        titles = list(dict.fromkeys(f'{title} ({source})' for title, source, _ in news))
        links = list(dict.fromkeys(link for _, _, link in news if link))
        rows.append({
            'no': no, 'id': row['id'], 'nama': row['nama'], 'awal': row['awal'],
            'judul': ' || '.join(titles[:6]), 'tautan': ' '.join(links[:3]),
            **dict.fromkeys(KOLOM_AUDIT, ''),
        })
    return pd.DataFrame(rows, columns=['no', 'id', 'nama', 'awal', 'judul', 'tautan', *KOLOM_AUDIT])


GAYA_AUDIT = (
    'body{font-family:system-ui,sans-serif;margin:24px;color:#191919}table{border-collapse:collapse;width:100%}'
    'td,th{border-bottom:1px solid #ddd;padding:8px;vertical-align:top;text-align:left}ul{margin:0;padding-left:18px}'
    'span{color:#666;font-size:.9em}a{color:#1a5fb4}'
)


def halaman_audit(items: list[dict], wilayah: list[dict], sheet: pd.DataFrame, bagian: Bagian) -> str:
    """Halaman HTML pendamping lembar audit: urutan dan nomor yang sama, dengan tiap judul
    berita hari pertama sebagai tautan yang bisa diklik. Penilaiannya tetap diisi di CSV.
    Seperti lembarnya, halaman ini tidak memuat skor atau level."""
    cells = berita.susun_sel(items, berita.peta_satuan(wilayah))
    rows = []
    for row in sheet.itertuples():
        satuan, awal = row.id.rsplit('_', 1)
        news = list(dict.fromkeys(cells[(satuan, date.fromisoformat(awal))].berita))
        links = ''.join(
            f'<li><a href="{html.escape(link, quote=True)}" target="_blank" rel="noopener">{html.escape(title)}</a> <span>{html.escape(source)}</span></li>'
            for title, source, link in news
        )
        rows.append(f'<tr><td>{row.no}</td><td>{html.escape(row.nama)}</td><td>{row.awal}</td><td><ul>{links}</ul></td></tr>')
    title = f'Audit daftar kejadian longsor, bagian {bagian.nama}'
    intro = (
        f'{len(sheet)} episode dalam urutan acak. Untuk tiap nomor: buka beritanya, lalu isi baris bernomor sama di <code>{bagian.stem}_audit.csv</code>: '
        '<code>longsor_baru</code> (ya/tidak: apakah ini longsor yang baru terjadi, bukan imbauan atau berita lanjutan), '
        '<code>tanggal_longsor</code> (YYYY-MM-DD menurut isi berita; kosongkan bila tidak disebut), '
        '<code>kab_kota_benar</code> (ya/tidak: apakah longsornya memang di kab/kota itu), dan <code>catatan</code>.'
    )
    return (
        f'<!DOCTYPE html>\n<html lang="id"><head><meta charset="utf-8"><title>{title}</title><style>{GAYA_AUDIT}</style></head><body>'
        f'<h1>{title}</h1><p>{intro}</p>'
        '<table><tr><th>No</th><th>Kab/kota</th><th>Berita pertama</th><th>Judul berita hari itu</th></tr>'
        + ''.join(rows)
        + '</table></body></html>\n'
    )


def langkah_inventaris(bagian: Bagian) -> None:
    if bagian.nama == 'B' and (sekarang() + timedelta(hours=7)).date() < bagian.akhir + timedelta(days=3):
        raise SystemExit(f'Berita sampai {bagian.akhir + timedelta(days=1)} belum tentu lengkap. Jalankan pada atau setelah {bagian.akhir + timedelta(days=3)} (WIB).')
    info = salin_arsip('berita-longsor', bagian.arsip)
    items = berita.muat_berita(arsip.ARCHIVE_DIR / 'berita-longsor')
    wilayah = berita.muat_wilayah()
    table = tabel_inventaris(items, wilayah, bagian)
    peta = berita.peta_satuan(wilayah)
    cells = berita.susun_sel(items, peta)
    harian = berita.jumlah_harian(items)
    days = [bagian.awal + timedelta(days=j) for j in range(-6, (bagian.akhir - bagian.awal).days + 2)]
    meta = {
        'bagian': bagian.nama,
        'awal': bagian.awal.isoformat(),
        'akhir': bagian.akhir.isoformat(),
        'arsip': {'commit': info.commit, 'waktu': info.waktu},
        'definisi': {'min_penerbit': berita.MIN_PENERBIT, 'jeda_episode': berita.JEDA_EPISODE, 'lebar_jendela': LEBAR},
        'berita': len(items),
        'kejadian_luas': sum(berita.kejadian_luas(i) for i in items),
        'kejadian_ketat': sum(berita.kejadian_ketat(i) for i in items),
        'sel': len(cells),
        'sel_cukup_penerbit': sum(len(c.penerbit) >= berita.MIN_PENERBIT for c in cells.values()),
        'episode': len(table),
        'episode_berujukan': int((table['rujukan'] != '').sum()),
        'satuan': int(table['satuan'].nunique()),
        'tanggal_awal_berbeda': int(table['awal'].nunique()),
        'berita_per_hari_terkecil': min(harian.get(d, 0) for d in days),
    }
    RESULTS.mkdir(parents=True, exist_ok=True)
    table.to_csv(bagian.berkas(BERKAS_KEJADIAN), index=False, lineterminator='\n')
    bagian.berkas(BERKAS_INVENTARIS).write_text(json.dumps(meta, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
    audit_file = bagian.berkas(BERKAS_AUDIT)
    if audit_file.exists() and pd.read_csv(audit_file, dtype=str, keep_default_na=False)[KOLOM_AUDIT[0]].ne('').any():
        print(f'{audit_file.name} sudah berisi penilaian; tidak ditimpa.')
    else:
        lembar_audit(items, wilayah, table).to_csv(audit_file, index=False, lineterminator='\n', encoding='utf-8-sig')
    FOLDER.mkdir(parents=True, exist_ok=True)
    page = FOLDER / f'{bagian.stem}_audit.html'
    page.write_text(halaman_audit(items, wilayah, lembar_audit(items, wilayah, table), bagian), encoding='utf-8')
    print(f"Arsip {info.commit[:9]} ({info.waktu}). Berita {meta['berita']}, berlabel kejadian {meta['kejadian_luas']}, lolos saringan {meta['kejadian_ketat']}.")
    print(f"Episode bagian {bagian.nama} ({bagian.awal} s.d. {bagian.akhir}): {meta['episode']} di {meta['satuan']} satuan wilayah, "
          f"{meta['tanggal_awal_berbeda']} tanggal awal berbeda; {meta['episode_berujukan']} punya jendela rujukan.")
    print(f"Berita per hari paling sedikit di periode itu: {meta['berita_per_hari_terkecil']}.")
    print(f"Tersimpan: {bagian.berkas(BERKAS_KEJADIAN).name}, {bagian.berkas(BERKAS_INVENTARIS).name}, {audit_file.name}")
    print(f'Halaman pendamping audit (tautan bisa diklik): {page}')


# ---------- skor per siklus ----------

def skor_semua_siklus(folder, peta: dict[str, str]) -> tuple[dict, pd.DataFrame]:
    """Skor per satuan wilayah untuk tiap siklus 00Z dan 12Z di folder arsip.

    Hasil pertama: {(jam, tanggal prakiraan pertama): {(satuan, tanggal): nilai KOLOM_SKOR}}.
    Hasil kedua: satu baris per siklus dengan hasil pencocokan terhadap level terarsip.
    Siklus dikenali dari jam inisialisasi dan tanggal prakiraan pertamanya, yaitu hari
    ketika siklus itu tersedia (siklus 12Z baru tersedia lewat tengah malam WIB)."""
    points = indikasi.muat_titik()
    sidik = indikasi.sidik_titik(points)
    by_code = indikasi.titik_per_kode(points)
    scores, rows = {}, []
    for file in indikasi.daftar_siklus(folder):
        cycle = indikasi.baca_siklus(file)
        if cycle.jam not in (0, 12):
            continue
        table = indikasi.hitung_siklus(cycle, by_code)
        units = indikasi.skor_satuan(table, peta)
        scores[(cycle.jam, cycle.tanggal[0])] = {
            (row.satuan, row.tanggal): tuple(getattr(row, name) for name in indikasi.KOLOM_SKOR) for row in units.itertuples()
        }
        first = table[table['k'] == 0]
        rows.append({
            'init': cycle.init.strftime('%Y-%m-%d %HZ'),
            'jam': cycle.jam,
            'tanggal_pertama': cycle.tanggal[0],
            'aturan': cycle.aturan,
            'titik_hilang': cycle.hilang,
            'sel': len(table),
            'beda': len(indikasi.beda_dari_arsip(cycle, table)),
            'sidik_titik_sama': cycle.sidik_titik in (None, sidik),
            'v1_waspada': float((first['level_v1'] >= 1).mean()),
            'v02_waspada': float((first['level_v02'] >= 1).mean()),
        })
    return scores, pd.DataFrame(rows)


def siklus_hilang(table: pd.DataFrame, bagian: Bagian) -> list[str]:
    """Siklus 00Z/12Z yang seharusnya ada untuk periode itu tetapi tidak ada di arsip."""
    have = set(zip(table['jam'], table['tanggal_pertama']))
    first = bagian.awal - timedelta(days=LEBAR + 2)
    out = []
    for j in range((bagian.akhir - first).days + 1):
        day = first + timedelta(days=j)
        # Siklus pertama di arsip: 00Z 1 Okt 2026 (tanggal pertama 1 Okt) dan 12Z 1 Okt (2 Okt).
        out += [f'{jam:02d}Z {day}' for jam in (0, 12) if (jam, day) not in have and day >= ARSIP_MULAI[jam]]
    return out


def pastikan_cocok(table: pd.DataFrame) -> None:
    if int(table['beda'].sum()) or not bool(table['sidik_titik_sama'].all()):
        bad = table[(table['beda'] > 0) | ~table['sidik_titik_sama']]
        raise SystemExit('Hitung ulang tidak sama dengan arsip, atau daftar titik pantau berbeda:\n' + bad.to_string(index=False))


def langkah_siklus(bagian: Bagian) -> None:
    commit = commit_inventaris(bagian)
    info = salin_arsip('sigap-indikasi', commit)
    _, table = skor_semua_siklus(arsip.ARCHIVE_DIR / 'sigap-indikasi', berita.peta_satuan(berita.muat_wilayah()))
    FOLDER.mkdir(parents=True, exist_ok=True)
    table.to_csv(FOLDER / f'{bagian.stem}_siklus.csv', index=False, lineterminator='\n')
    print(f'Arsip {info.commit[:9]} ({info.waktu}). Siklus 00Z/12Z: {len(table)} ({table["aturan"].value_counts().to_dict()}).')
    print(f'Sel kab/kota x hari: {int(table["sel"].sum())}; berbeda dari level terarsip: {int(table["beda"].sum())}; '
          f'siklus dengan titik hilang: {int((table["titik_hilang"] > 0).sum())}.')
    print(f'Siklus yang tidak ada: {", ".join(siklus_hilang(table, bagian)) or "tidak ada"}.')
    print(f'Rata-rata kab/kota berlevel >= Waspada pada hari pertama: v1.0 {table["v1_waspada"].mean():.3f}, v0.2 {table["v02_waspada"].mean():.3f}.')
    pastikan_cocok(table)


def commit_inventaris(bagian: Bagian) -> str | None:
    file = bagian.berkas(BERKAS_INVENTARIS)
    if not file.exists():
        if bagian.arsip:
            return bagian.arsip
        raise SystemExit(f'{file.name} belum ada. Jalankan langkah inventaris dulu.')
    commit = json.loads(file.read_text(encoding='utf-8'))['arsip']['commit']
    if bagian.arsip and commit != bagian.arsip:
        raise SystemExit(f'{file.name} disusun dari arsip {commit[:9]}, bukan {bagian.arsip[:9]} yang ditetapkan untuk bagian {bagian.nama}.')
    return commit


# ---------- sampel kasus dan rujukan ----------

def nilai_jendela(scores: dict, satuan: str, akhir: date, lebar: int, terbitan: Terbitan) -> dict:
    """Nilai tertinggi tiap skor dalam jendela `lebar` hari yang berakhir pada `akhir`,
    semuanya dari satu siklus. Kosong (nan) bila siklus itu tidak ada, tidak menjangkau
    seluruh jendela, atau ada hari yang nilainya kosong."""
    days = jendela(akhir, lebar)
    out = dict.fromkeys(indikasi.KOLOM_SKOR, np.nan)
    cycle = scores.get((terbitan.jam, days[0] - timedelta(days=terbitan.k0)))
    values = [cycle.get((satuan, day)) for day in days] if cycle else [None]
    if any(v is None for v in values):
        return out
    for j, name in enumerate(indikasi.KOLOM_SKOR):
        column = [v[j] for v in values]
        if all(math.isfinite(x) for x in column):
            out[name] = max(column)
    return out


def cews_jendela(cews_data: tuple[dict, set] | None, satuan: str, akhir: date, lebar: int) -> float:
    """Level CEWS tertinggi (0–3) di satuan itu pada dasarian yang memuat hari-hari
    jendela; nan bila ada dasarian yang produknya tidak terarsip."""
    if cews_data is None:
        return np.nan
    levels, available = cews_data
    best = 0
    for day in jendela(akhir, lebar):
        key = dasarian(day)
        if key not in available:
            return np.nan
        best = max([best, *(levels.get((kode, *key), 0) for kode in satuan.split('+'))])
    return float(best)


def susun_sampel(table: pd.DataFrame, scores: dict, lebar: int, terbitan: Terbitan, cews_data=None) -> pd.DataFrame:
    """Baris kasus dan rujukan dengan skor jendelanya. `table` berkolom seperti daftar
    kejadian (id, satuan, awal, rujukan)."""
    rows = []
    for episode in table.itertuples():
        ends = [(KASUS, date.fromisoformat(episode.awal))] + [(RUJUKAN, date.fromisoformat(r)) for r in episode.rujukan.split(';') if r]
        for jenis, akhir in ends:
            rows.append({
                'kasus_id': episode.id, 'jenis': jenis, 'satuan': episode.satuan, 'akhir': akhir,
                **nilai_jendela(scores, episode.satuan, akhir, lebar, terbitan),
                'cews': cews_jendela(cews_data, episode.satuan, akhir, lebar),
            })
    columns = ['kasus_id', 'jenis', 'satuan', 'akhir', *indikasi.KOLOM_SKOR, 'cews']
    return pd.DataFrame(rows, columns=columns)


def info_kasus(table: pd.DataFrame) -> pd.DataFrame:
    """Penanda klaster dan kelompok per kasus, berindeks id kasus."""
    info = table.set_index('id')[['satuan', 'awal']].copy()
    info['klaster_tanggal'] = info['awal']
    info['klaster_prov'] = info['satuan'].str[:2] + '|' + info['awal'].str[:7]
    info['bulan'] = info['awal'].str[:7]
    info['pulau'] = info['satuan'].str[:2].map(pulau)
    info['kembar'] = info['satuan'].str.contains('+', regex=False)
    return info


# ---------- ukuran ----------

def auc(sample: pd.DataFrame, skor: str, klaster: pd.Series) -> dict:
    """AUC berpasangan (rata-rata konkordansi kasus dengan jendela rujukannya sendiri)
    dengan selang 95% dari bootstrap klaster."""
    per = metrik.konkordansi_kasus(sample, skor, (RUJUKAN,))
    labels = klaster.reindex(per.index)
    nilai, bawah, atas = metrik.rata_ci(per['konkordansi'], klaster=labels)
    return {'nilai': nilai, 'bawah': bawah, 'atas': atas, 'n_kasus': len(per), 'n_klaster': int(labels.nunique())}


def selisih(sample: pd.DataFrame, a: str, b: str, klaster: pd.Series) -> dict:
    """AUC skor a dikurangi AUC skor b pada baris yang punya kedua skor."""
    valid = sample.dropna(subset=[a, b])
    pa = metrik.konkordansi_kasus(valid, a, (RUJUKAN,))['konkordansi']
    pb = metrik.konkordansi_kasus(valid, b, (RUJUKAN,))['konkordansi']
    labels = klaster.reindex(pa.index)
    nilai, bawah, atas = metrik.rata_ci(pa - pb.reindex(pa.index), klaster=labels)
    return {'nilai': nilai, 'bawah': bawah, 'atas': atas, 'n_kasus': len(pa), 'n_klaster': int(labels.nunique()),
            'a': float(pa.mean()) if len(pa) else np.nan, 'b': float(pb.mean()) if len(pb) else np.nan}


def laju(sample: pd.DataFrame, skor: str, ambang: float, klaster: pd.Series) -> dict:
    """Bagian jendela kasus yang skornya mencapai ambang, bagian jendela rujukan yang
    mencapainya (dirata-rata per kasus), dan selisih keduanya dengan selang 95%."""
    valid = sample.dropna(subset=[skor])
    refs = valid[valid['jenis'] == RUJUKAN].assign(kena=lambda t: (t[skor] >= ambang).astype(float)).groupby('kasus_id')['kena'].mean()
    cases = valid[valid['jenis'] == KASUS].drop_duplicates('kasus_id').set_index('kasus_id')[skor]
    cases = (cases[cases.index.isin(refs.index)] >= ambang).astype(float)
    refs = refs.reindex(cases.index)
    labels = klaster.reindex(cases.index)
    nilai, bawah, atas = metrik.rata_ci(cases - refs, klaster=labels)
    return {'nilai': nilai, 'bawah': bawah, 'atas': atas, 'n_kasus': len(cases), 'n_klaster': int(labels.nunique()),
            'a': float(cases.mean()) if len(cases) else np.nan, 'b': float(refs.mean()) if len(refs) else np.nan}


def laju_semua(scores: dict, satuan: list[str], bagian: Bagian, lebar: int, terbitan: Terbitan, skor: str, ambang: float) -> dict:
    """Bagian dari semua jendela (semua satuan wilayah, semua hari di periode itu) yang
    skornya mencapai ambang: seberapa sering indikasi itu menyala, ada kejadian atau tidak."""
    hit = total = 0
    for j in range((bagian.akhir - bagian.awal).days + 1):
        akhir = bagian.awal + timedelta(days=j)
        for unit in satuan:
            value = nilai_jendela(scores, unit, akhir, lebar, terbitan)[skor]
            if math.isfinite(value):
                total += 1
                hit += value >= ambang
    return {'nilai': hit / total if total else np.nan, 'n_jendela': total}


def baris(bagian: str, analisis: str, terbitan: str, skor: str, hasil: dict, pembanding: str = '') -> dict:
    return {'bagian': bagian, 'analisis': analisis, 'terbitan': terbitan, 'skor': skor, 'pembanding': pembanding, **hasil}


def hipotesis(sample: pd.DataFrame, info: pd.DataFrame) -> dict:
    """H4a dan H4b dengan dua cara klaster; terdukung hanya bila syaratnya terpenuhi di keduanya."""
    out = {}
    for cara in CARA_KLASTER:
        out[('H4a', cara)] = auc(sample, SKOR_UTAMA, info[cara])
        out[('H4b', cara)] = selisih(sample, 'level_v1', 'level_v02', info[cara])
    out['H4a'] = all(out[('H4a', cara)]['bawah'] > 0.5 for cara in CARA_KLASTER)
    out['H4b'] = all(out[('H4b', cara)]['bawah'] > 0 for cara in CARA_KLASTER)
    return out


def kendali_negatif(table: pd.DataFrame, hari: dict, scores: dict, bagian: Bagian, lebar: int = LEBAR, n: int | None = None, seed: int = SEED_ACAK) -> dict:
    """Kendali negatif: akhir jendela tiap kasus diganti hari acak di bulan dan satuan yang
    sama yang jendelanya bersih dari berita, lalu rujukannya disusun seperti biasa. Hari
    seperti itu dipilih dengan syarat yang sama dengan rujukan, jadi AUC-nya harus 0,5."""
    rng = np.random.default_rng(seed)
    values = []
    for _ in range(N_ACAK if n is None else n):
        rows = []
        for episode in table.itertuples():
            awal = date.fromisoformat(episode.awal)
            month = [date(awal.year, awal.month, d) for d in range(1, calendar.monthrange(awal.year, awal.month)[1] + 1)]
            pool = [d for d in month if bagian.awal <= d <= bagian.akhir and bersih(episode.satuan, d, hari, lebar)]
            if not pool:
                continue
            fake = pool[int(rng.integers(len(pool)))]
            refs = ';'.join(r.isoformat() for r in rujukan_bersih(episode.satuan, fake, hari, lebar))
            rows.append({'id': episode.id, 'satuan': episode.satuan, 'awal': fake.isoformat(), 'rujukan': refs})
        sample = susun_sampel(pd.DataFrame(rows), scores, lebar, UTAMA)
        per = metrik.konkordansi_kasus(sample, SKOR_UTAMA, (RUJUKAN,))
        if len(per):
            values.append(float(per['konkordansi'].mean()))
    values = np.array(values, float)
    if not len(values):
        return {'n': 0, 'rata': np.nan, 'sd': np.nan, 'min': np.nan, 'maks': np.nan, 'lulus': False}
    galat = float(values.std(ddof=1) / math.sqrt(len(values))) if len(values) > 1 else np.nan
    rata = float(values.mean())
    return {
        'n': int(len(values)), 'rata': rata, 'sd': float(values.std(ddof=1)) if len(values) > 1 else np.nan,
        'min': float(values.min()), 'maks': float(values.max()),
        'lulus': bool(abs(rata - 0.5) <= max(0.01, 3 * galat)) if math.isfinite(galat) else False,
    }


# ---------- audit manual ----------

def baca_audit(file) -> pd.DataFrame | None:
    """Baris lembar audit yang sudah dinilai; None bila belum ada yang diisi."""
    if not file.exists():
        return None
    sheet = pd.read_csv(file, dtype=str, keep_default_na=False, encoding='utf-8-sig')
    done = sheet[sheet['longsor_baru'].str.strip() != ''].copy()
    if done.empty:
        return None
    for column in ('longsor_baru', 'kab_kota_benar'):
        done[column] = done[column].str.strip().str.lower()
    onset = pd.to_datetime(done['awal'])
    event = pd.to_datetime(done['tanggal_longsor'].str.strip().replace('', pd.NA), errors='coerce')
    done['selang_hari'] = (onset - event).dt.days
    done['lolos'] = (done['longsor_baru'] == 'ya') & (done['kab_kota_benar'] == 'ya') & done['selang_hari'].between(0, LEBAR - 1)
    return done


def ringkas_audit(done: pd.DataFrame) -> dict:
    baru = done['longsor_baru'] == 'ya'
    selang = done.loc[baru, 'selang_hari'].dropna()
    return {
        'n': len(done),
        'longsor_baru': int(baru.sum()),
        'kab_kota_benar': int((baru & (done['kab_kota_benar'] == 'ya')).sum()),
        'bertanggal': len(selang),
        'dalam_jendela': int(selang.between(0, LEBAR - 1).sum()),
        'selang': {int(k): int(v) for k, v in selang.astype(int).value_counts().sort_index().items()},
        'lolos': int(done['lolos'].sum()),
    }


# ---------- seluruh analisis ----------

PASANGAN_SELISIH = ((SKOR_UTAMA, 'hujan_1hari'), ('level_v1', 'level_v02'), (SKOR_UTAMA, 'cews'), (SKOR_UTAMA, 'level_v1'))
SKOR_TERBITAN = (SKOR_UTAMA, 'hujan_1hari', 'level_v1', 'level_v02')
SKOR_SENSITIVITAS = (SKOR_UTAMA, 'level_v1', 'level_v02')
# Definisi kejadian dan lebar jendela pengganti untuk analisis sensitivitas.
VARIAN = (
    ('penerbit >= 1', {'min_penerbit': 1}), ('penerbit >= 3', {'min_penerbit': 3}), ('jeda episode 7 hari', {'jeda': 7}),
    ('jendela 1 hari', {'lebar': 1}), ('jendela 3 hari', {'lebar': 3}),
)


def bagian_terbitan(table: pd.DataFrame, scores: dict, main: pd.DataFrame, tanggal: pd.Series) -> list[dict]:
    """AUC tiap skor di tiap waktu terbit."""
    rows = []
    for terbitan in TERBITAN:
        sample = main if terbitan == UTAMA else susun_sampel(table, scores, LEBAR, terbitan)
        rows += [baris('terbitan', f'{terbitan.jam_sebelum_jendela:+.1f} jam', terbitan.nama, skor, auc(sample, skor, tanggal)) for skor in SKOR_TERBITAN]
    return rows


def bagian_laju(main: pd.DataFrame, scores: dict, units: list[str], bagian: Bagian, tanggal: pd.Series) -> list[dict]:
    """Seberapa sering tiap aturan menyala: di jendela kasus, di jendela rujukan, dan di semua jendela."""
    rows = []
    for skor in ('level_v1', 'level_v02'):
        for ambang in (1, 2):
            semua = laju_semua(scores, units, bagian, LEBAR, UTAMA, skor, ambang)
            hasil = {**laju(main, skor, ambang, tanggal), 'laju_semua': semua['nilai'], 'n_jendela': semua['n_jendela']}
            rows.append(baris('laju', f'level >= {ambang}', UTAMA.nama, skor, hasil))
    return rows


def kelompok_kasus(info: pd.DataFrame, audit: pd.DataFrame | None) -> list[tuple[str, pd.Series]]:
    """Subhimpunan kasus untuk analisis sensitivitas: (nama, penanda per kasus)."""
    groups = [('tanpa satuan kabupaten+kota', ~info['kembar'])]
    groups += [(f'bulan {month}', info['bulan'] == month) for month in sorted(info['bulan'].unique())]
    groups += [(f'pulau {NAMA_PULAU.get(island, island)}', info['pulau'] == island) for island, count in info['pulau'].value_counts().items() if count >= 10]
    if audit is not None:
        groups.append(('lolos audit manual', pd.Series(info.index.isin(audit.loc[audit['lolos'], 'id']), index=info.index)))
        groups.append(('diaudit (semua)', pd.Series(info.index.isin(audit['id']), index=info.index)))
    return groups


def bagian_sensitivitas(bagian: Bagian, items: list[dict], wilayah: list[dict], scores: dict, main: pd.DataFrame, info: pd.DataFrame,
                        audit: pd.DataFrame | None) -> list[dict]:
    """AUC pada definisi kejadian pengganti, pada subhimpunan kasus, dan dengan bobot sama per tanggal."""
    tanggal = info['klaster_tanggal']

    def sens(name: str, sample: pd.DataFrame, labels: pd.Series) -> list[dict]:
        return [baris('sensitivitas', name, UTAMA.nama, skor, auc(sample, skor, labels)) for skor in SKOR_SENSITIVITAS]

    rows = []
    for name, options in VARIAN:
        variant = tabel_inventaris(items, wilayah, bagian, **options)
        rows += sens(name, susun_sampel(variant, scores, options.get('lebar', LEBAR), UTAMA), info_kasus(variant)['klaster_tanggal'])
    for name, mask in kelompok_kasus(info, audit):
        rows += sens(name, main[main['kasus_id'].isin(info.index[mask])], tanggal)
    per = metrik.konkordansi_kasus(main, SKOR_UTAMA, (RUJUKAN,))
    means, _ = metrik.rata_klaster(per['konkordansi'], tanggal.reindex(per.index))
    nilai, bawah, atas = metrik.rata_ci(means)
    rows.append(baris('sensitivitas', 'bobot sama per tanggal', UTAMA.nama, SKOR_UTAMA, {'nilai': nilai, 'bawah': bawah, 'atas': atas, 'n_kasus': len(per), 'n_klaster': len(means)}))
    return rows


def analisis(bagian: Bagian, items: list[dict], wilayah: list[dict], scores: dict, cews_data, audit: pd.DataFrame | None) -> tuple[pd.DataFrame, dict, pd.DataFrame]:
    """Semua angka hasil. Hasil: tabel baris hasil, keputusan hipotesis, dan tabel per kasus."""
    peta = berita.peta_satuan(wilayah)
    table = tabel_inventaris(items, wilayah, bagian)
    info = info_kasus(table)
    tanggal = info['klaster_tanggal']
    main = susun_sampel(table, scores, LEBAR, UTAMA, cews_data)

    keputusan = hipotesis(main, info)
    rows = [baris('hipotesis', cara, UTAMA.nama, name, keputusan[(name, cara)]) for name in ('H4a', 'H4b') for cara in CARA_KLASTER]
    rows += [baris('auc', 'utama', UTAMA.nama, skor, auc(main, skor, tanggal)) for skor in NAMA_SKOR]
    rows += [baris('selisih', 'utama', UTAMA.nama, a, selisih(main, a, b, tanggal), pembanding=b) for a, b in PASANGAN_SELISIH]
    rows += bagian_terbitan(table, scores, main, tanggal)
    rows += bagian_laju(main, scores, sorted(set(peta.values())), bagian, tanggal)
    rows += bagian_sensitivitas(bagian, items, wilayah, scores, main, info, audit)
    negatif = kendali_negatif(table, berita.hari_berita(items, peta), scores, bagian)
    rows.append(baris('kendali_negatif', f'{N_ACAK} kali acak', UTAMA.nama, SKOR_UTAMA, negatif))

    cases = main[main['jenis'] == KASUS].set_index('kasus_id')
    per = metrik.konkordansi_kasus(main, SKOR_UTAMA, (RUJUKAN,))
    per_kasus = table.set_index('id')[['nama', 'awal', 'n_penerbit']].join(cases[list(indikasi.KOLOM_SKOR) + ['cews']]).join(per)
    return pd.DataFrame(rows), keputusan, per_kasus.reset_index()


# ---------- tulisan hasil ----------

GARIS_TUJUH_KOLOM = '|---|---|---|---|---|---|---|'


def fmt(value, digits: int = 3) -> str:
    return '–' if value is None or (isinstance(value, float) and not np.isfinite(value)) else f'{value:.{digits}f}'


def selang(r) -> str:
    return f"{fmt(r['nilai'])} [{fmt(r['bawah'])}, {fmt(r['atas'])}]"


def n_teks(r) -> str:
    return f"{int(r['n_kasus'])} ({int(r['n_klaster'])})"


def putusan(ok: bool) -> str:
    return 'terdukung' if ok else 'tidak terdukung'


def persen(value) -> str:
    return '–' if value is None or not np.isfinite(value) else f'{value * 100:.1f}%'


def markdown(table: pd.DataFrame, keputusan: dict, meta: dict) -> str:
    def part(bagian: str) -> pd.DataFrame:
        return table[table['bagian'] == bagian]

    inv, bag = meta['inventaris'], meta['bagian']
    lines = [
        f"# Hasil RQ-L4 — indikasi longsor pada prakiraan yang terekam, bagian {bag.nama} ({bag.awal} s.d. {bag.akhir})",
        '',
        f"Dihitung {meta['dihitung']}. Protokol `research/PROTOKOL_LONGSOR_PROSPEKTIF.md` commit `{meta['kunci']['protokol']['commit'][:9]}` "
        f"({meta['kunci']['protokol']['waktu']}); daftar kejadian `results/{bag.stem}_kejadian.csv` commit `{meta['kunci']['kejadian']['commit'][:9]}`. "
        f"Arsip perekam (branch `arsip-data`) commit `{inv['arsip']['commit'][:9]}` ({inv['arsip']['waktu']}).",
        '',
        f"**Kejadian.** {inv['berita']} judul berita longsor terarsip; {inv['kejadian_luas']} berlabel kejadian di Indonesia, {inv['kejadian_ketat']} lolos saringan "
        f"(tanpa kata imbauan, berita lanjutan, dan longsoran galian). Dari {inv['sel']} sel satuan wilayah × tanggal terbit, {inv['sel_cukup_penerbit']} diberitakan "
        f"sekurangnya {inv['definisi']['min_penerbit']} penerbit berbeda; itu membentuk **{inv['episode']} episode** yang berawal di periode ini, di {inv['satuan']} satuan wilayah, "
        f"pada {inv['tanggal_awal_berbeda']} tanggal berbeda. {inv['episode_berujukan']} episode punya sekurangnya satu jendela rujukan yang bersih dari berita.",
        '',
        f"**Prakiraan.** {meta['n_siklus']} siklus ECMWF IFS 00Z dan 12Z terarsip; level longsor yang dihitung ulang dari hujan terarsip sama dengan level yang waktu itu "
        f"ditampilkan di {meta['sel_cocok']} dari {meta['sel']} sel kab/kota × hari. Siklus yang tidak ada: {meta['siklus_hilang'] or 'tidak ada'}. "
        'Selama periode ini aplikasi menjalankan aturan ' + ', '.join(f'{k} ({v} siklus)' for k, v in meta['aturan'].items()) + '; skor pemicu dan level v1.0 dihitung ulang dari hujan yang sama.',
        '',
        f"**Cara baca.** Jendela kasus = tanggal terbit berita pertama dan sehari sebelumnya. Jendela rujukan = hari yang sama dalam pekan, bulan yang sama, kab/kota yang sama, "
        f"tanpa berita longsor. Terbitan utama = siklus 00Z yang tersedia sekitar 13.40 WIB sehari sebelum jendela mulai (`{UTAMA.nama}`). AUC berpasangan 0,5 = tidak membedakan. "
        f"Selang 95% dari bootstrap klaster {metrik.BOOTSTRAP_N} kali; klaster = semua kasus bertanggal awal sama.",
        '',
        '## Hipotesis yang ditetapkan sebelumnya',
        '',
        '| Hipotesis | Ukuran | n kasus (klaster) | Klaster tanggal | Klaster provinsi × bulan | Syarat (di kedua cara) | Putusan |',
        GARIS_TUJUH_KOLOM,
    ]
    hyp = part('hipotesis').set_index(['skor', 'analisis'])
    a_t, a_p = hyp.loc[('H4a', 'klaster_tanggal')], hyp.loc[('H4a', 'klaster_prov')]
    b_t, b_p = hyp.loc[('H4b', 'klaster_tanggal')], hyp.loc[('H4b', 'klaster_prov')]
    lines += [
        f"| H4a | AUC pemicu SIGAP-L | {n_teks(a_t)} | {selang(a_t)} | {selang(a_p)} | batas bawah > 0,5 | {putusan(keputusan['H4a'])} |",
        f"| H4b | AUC level v1.0 − AUC level v0.2 ({fmt(b_t['a'])} − {fmt(b_t['b'])}) | {n_teks(b_t)} | {selang(b_t)} | {selang(b_p)} | batas bawah > 0 | {putusan(keputusan['H4b'])} |",
        '',
        '## AUC berpasangan per skor (terbitan utama)',
        '',
        '| Skor | AUC [selang 95%] | n kasus (klaster) |',
        '|---|---|---|',
    ]
    for r in part('auc').itertuples():
        lines.append(f"| {NAMA_SKOR[r.skor]} | {selang(r._asdict())} | {n_teks(r._asdict())} |")
    lines += ['', 'Level 0–3 hanya punya empat nilai, jadi banyak pasangan seri (dihitung setengah) dan AUC-nya lebih dekat ke 0,5 daripada skor kontinu. '
              'CEWS berlaku per dasarian; baris pada dasarian tanpa produk terarsip tidak ikut.', '',
              '### Selisih AUC pada kasus yang sama', '', '| Skor − pembanding | Selisih [selang 95%] | n kasus (klaster) |', '|---|---|---|']
    for r in part('selisih').itertuples():
        d = r._asdict()
        lines.append(f"| {NAMA_SKOR[r.skor]} − {NAMA_SKOR[r.pembanding]} ({fmt(d['a'])} − {fmt(d['b'])}) | {selang(d)} | {n_teks(d)} |")

    lines += ['', '## Menurut waktu terbit', '',
              'Kolom kedua: jarak dari saat siklus tersedia sampai jendela mulai (negatif = jendela sudah berjalan).', '',
              '| Terbitan | Tersedia sebelum jendela | ' + ' | '.join(NAMA_SKOR[s] for s in (SKOR_UTAMA, 'hujan_1hari', 'level_v1', 'level_v02')) + ' | n kasus |',
              GARIS_TUJUH_KOLOM]
    lead = part('terbitan')
    for terbitan in TERBITAN:
        rows = lead[lead['terbitan'] == terbitan.nama].set_index('skor')
        if rows.empty:
            continue
        cells = ' | '.join(selang(rows.loc[s]) for s in (SKOR_UTAMA, 'hujan_1hari', 'level_v1', 'level_v02'))
        mark = ' (utama)' if terbitan == UTAMA else ''
        lines.append(f"| {terbitan.nama}{mark} | {terbitan.jam_sebelum_jendela:+.1f} jam | {cells} | {int(rows.loc[SKOR_UTAMA, 'n_kasus'])} |")

    lines += ['', '## Seberapa sering indikasinya menyala', '',
              'Jendela kasus dan rujukan dari terbitan utama; "semua jendela" = semua satuan wilayah pada semua hari di periode ini, ada berita atau tidak.', '',
              '| Aturan | Ambang | Jendela kasus | Jendela rujukan | Selisih [selang 95%] | Semua jendela | n kasus |',
              GARIS_TUJUH_KOLOM]
    for r in part('laju').itertuples():
        d = r._asdict()
        lines.append(f"| {NAMA_SKOR[r.skor]} | {r.analisis} | {persen(d['a'])} | {persen(d['b'])} | {selang(d)} | {persen(d['laju_semua'])} (n={int(d['n_jendela'])}) | {int(d['n_kasus'])} |")

    lines += ['', '## Sensitivitas (terbitan utama)', '', '| Analisis | ' + ' | '.join(NAMA_SKOR[s] for s in (SKOR_UTAMA, 'level_v1', 'level_v02')) + ' | n kasus (klaster) |', '|---|---|---|---|---|']
    sens = part('sensitivitas')
    for name in dict.fromkeys(sens['analisis']):
        rows = sens[sens['analisis'] == name].set_index('skor')
        cells = ' | '.join(selang(rows.loc[s]) if s in rows.index else '–' for s in (SKOR_UTAMA, 'level_v1', 'level_v02'))
        lines.append(f"| {name} | {cells} | {n_teks(rows.loc[SKOR_UTAMA])} |")

    neg = part('kendali_negatif').iloc[0]
    lines += ['', '## Kendali negatif', '',
              f"Akhir jendela tiap kasus diganti hari acak tanpa berita di bulan dan satuan yang sama, {int(neg['n'])} kali: AUC pemicu rata-rata {fmt(neg['rata'])} "
              f"(simpangan baku {fmt(neg['sd'])}, rentang {fmt(neg['min'])}–{fmt(neg['maks'])}). Yang diharapkan 0,5: {'sesuai' if neg['lulus'] else 'TIDAK sesuai'}.", '',
              '## Audit manual daftar kejadian', '']
    audit = meta.get('audit')
    if audit:
        lines += [
            f"{audit['n']} episode sudah dinilai dari judul dan isi beritanya, tanpa melihat skor. {audit['longsor_baru']} ({persen(audit['longsor_baru'] / audit['n'])}) memang "
            f"longsor baru; {audit['kab_kota_benar']} di antaranya di kab/kota yang benar. Dari {audit['bertanggal']} yang tanggal longsornya bisa dipastikan, "
            f"{audit['dalam_jendela']} jatuh di dalam jendela 2 hari (selang hari antara berita pertama dan longsor: {audit['selang']}). "
            f"Lolos ketiganya: {audit['lolos']}. Baris \"lolos audit manual\" di tabel sensitivitas hanya memakai episode itu.",
        ]
    else:
        lines.append(f"Belum diisi. Lembar `results/{bag.stem}_audit.csv` memuat semua episode dalam urutan acak dengan judul dan tautan beritanya; setelah diisi, jalankan ulang langkah `uji` "
                     'untuk menambahkan ketepatan daftar kejadian dan analisis pada episode yang lolos audit.')
    lines += ['', '## Batasan', '',
              '- Tanggal kejadian didekati dari tanggal terbit berita pertama; jendela 2 hari menampung berita yang terbit sehari setelah longsornya, tidak lebih.',
              '- Kab/kota diambil dari judul berita. Salah lokasi dan berita lanjutan yang lolos saringan membuat kasus tertukar dengan hari biasa, jadi mendorong AUC ke arah 0,5.',
              '- Liputan berita tidak merata antarwilayah. Karena itu pembandingnya hari lain di kab/kota yang sama, dan tidak ada perbandingan antarwilayah di sini.',
              '- "Semua jendela" menghitung seberapa sering indikasi menyala, bukan alarm palsu: longsor yang tidak diberitakan tidak terlihat di data ini.',
              '- Aturan v1.0 baru berjalan di aplikasi sejak 7 Des 2026; untuk bagian A levelnya dihitung ulang dari prakiraan hujan yang terekam saat itu.',
              '']
    return '\n'.join(lines)


KUNCI_BARIS = ['bagian', 'analisis', 'terbitan', 'skor', 'pembanding']
KOLOM_ANGKA = ['n_kasus', 'n_klaster', 'nilai', 'bawah', 'atas', 'a', 'b', 'laju_semua', 'rata']


def beda_dari_hasil_lama(old: pd.DataFrame, new: pd.DataFrame) -> list[str]:
    """Baris hasil lama yang tidak terulang persis di hasil baru (kosong = semua terulang).
    Baris baru (mis. setelah audit diisi) boleh bertambah; angka lama tidak boleh berubah."""
    old, new = (frame.assign(pembanding=frame['pembanding'].fillna('')) for frame in (old, new))
    merged = old.merge(new, on=KUNCI_BARIS, how='left', suffixes=('_lama', '_baru'), indicator=True)
    changed = merged['_merge'] == 'left_only'
    for column in KOLOM_ANGKA:
        a, b = f'{column}_lama', f'{column}_baru'
        if a in merged and b in merged:
            changed |= ~np.isclose(merged[a].astype(float), merged[b].astype(float), rtol=0, atol=1e-12, equal_nan=True)
    return [' | '.join(str(v) for v in row) for row in merged.loc[changed, KUNCI_BARIS].itertuples(index=False)]


def langkah_uji(bagian: Bagian, acak: bool, timpa: bool) -> None:
    kunci = None
    if not acak:
        try:
            kunci = {name: longsor.kunci_berkas(file) for name, file in (
                ('protokol', PROTOKOL), ('kejadian', bagian.berkas(BERKAS_KEJADIAN)), ('inventaris', bagian.berkas(BERKAS_INVENTARIS)))}
        except longsor.ProtokolBelumDikunci as error:
            raise SystemExit(f'Uji belum boleh dijalankan: {error}') from error
    inv = json.loads(bagian.berkas(BERKAS_INVENTARIS).read_text(encoding='utf-8'))
    commit = commit_inventaris(bagian)
    for folder in ('berita-longsor', 'sigap-indikasi', 'bmkg-cews'):
        salin_arsip(folder, commit)
    items = berita.muat_berita(arsip.ARCHIVE_DIR / 'berita-longsor')
    wilayah = berita.muat_wilayah()
    peta = berita.peta_satuan(wilayah)
    table = tabel_inventaris(items, wilayah, bagian)
    committed = pd.read_csv(bagian.berkas(BERKAS_KEJADIAN), dtype=str, keep_default_na=False)
    if list(committed['id']) != list(table['id']) or list(committed['rujukan']) != list(table['rujukan']):
        raise SystemExit(f"Daftar kejadian yang dikomit tidak sama dengan yang disusun dari arsip {commit[:9]}. Jalankan ulang langkah inventaris dan komit hasilnya dulu.")
    scores, cycles = skor_semua_siklus(arsip.ARCHIVE_DIR / 'sigap-indikasi', peta)
    pastikan_cocok(cycles)

    if acak:
        result = kendali_negatif(table, berita.hari_berita(items, peta), scores, bagian)
        target = FOLDER / 'uji_alur'
        target.mkdir(parents=True, exist_ok=True)
        (target / f'{bagian.stem}_kendali_negatif.json').write_text(json.dumps(result, indent=1) + '\n', encoding='utf-8')
        print(f"Kendali negatif ({result['n']} kali acak): AUC pemicu rata-rata {result['rata']:.4f}, simpangan baku {result['sd']:.4f}, "
              f"rentang {result['min']:.3f}-{result['maks']:.3f}. {'Sesuai (sekitar 0,5).' if result['lulus'] else 'TIDAK sesuai: periksa alurnya sebelum uji.'}")
        return

    audit = baca_audit(bagian.berkas(BERKAS_AUDIT))
    results, keputusan, per_kasus = analisis(bagian, items, wilayah, scores, cews.load_levels(), audit)
    output = bagian.berkas('ringkasan.csv')
    if output.exists() and not timpa:
        changed = beda_dari_hasil_lama(pd.read_csv(output), results)
        if changed:
            raise SystemExit('Angka yang sudah dilaporkan berubah; hasil lama tidak ditimpa (pakai --timpa bila memang disengaja):\n  ' + '\n  '.join(changed[:20]))
    meta = {
        'bagian': bagian, 'inventaris': inv, 'kunci': kunci, 'dihitung': sekarang().strftime('%Y-%m-%d %H:%M UTC'),
        'n_siklus': len(cycles), 'sel': int(cycles['sel'].sum()), 'sel_cocok': int(cycles['sel'].sum() - cycles['beda'].sum()),
        'siklus_hilang': ', '.join(siklus_hilang(cycles, bagian)), 'aturan': cycles['aturan'].value_counts().to_dict(),
        'audit': ringkas_audit(audit) if audit is not None else None,
    }
    results.to_csv(output, index=False, lineterminator='\n')
    per_kasus.to_csv(bagian.berkas('kasus.csv'), index=False, lineterminator='\n')
    bagian.berkas('ringkasan.md').write_text(markdown(results, keputusan, meta), encoding='utf-8')
    print(f"H4a {putusan(keputusan['H4a'])}; H4b {putusan(keputusan['H4b'])}.")
    print(f"Tersimpan: {output.name}, {bagian.berkas('ringkasan.md').name}, {bagian.berkas('kasus.csv').name}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('langkah', choices=('inventaris', 'siklus', 'uji'))
    parser.add_argument('--bagian', choices=('a', 'b'), default='a')
    parser.add_argument('--akhir', help='bagian B: tanggal terakhir bulan yang sudah lengkap (YYYY-MM-DD)')
    parser.add_argument('--acak-label', action='store_true', help='uji: kendali negatif saja, tanpa kunci protokol')
    parser.add_argument('--timpa', action='store_true', help='uji: timpa hasil lama walau angkanya berubah')
    args = parser.parse_args()
    bagian = bagian_dari(args.bagian, args.akhir)
    if args.langkah == 'inventaris':
        langkah_inventaris(bagian)
    elif args.langkah == 'siklus':
        langkah_siklus(bagian)
    else:
        langkah_uji(bagian, args.acak_label, args.timpa)


if __name__ == '__main__':
    main()
