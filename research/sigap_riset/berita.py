"""Inventaris kejadian longsor dan banjir dari judul berita
(PROTOKOL_LONGSOR_PROSPEKTIF.md bagian 3 dan PROTOKOL_BANJIR.md bagian 3).

Perekam menyimpan judul berita dari Google News di branch `arsip-data` (folder
`berita-longsor/` dan `berita-banjir/`), beserta kab/kota yang disebut di judul dan
label jenis berita. Modul ini mengubahnya menjadi daftar episode kejadian per satuan
wilayah:

    berita  ->  sel (satuan wilayah x tanggal terbit, WIB)  ->  episode (awal = sel pertama)

Aturan baca judulnya berbeda per jenis bahaya dan dikumpulkan di `Saringan`
(SARINGAN_LONGSOR, SARINGAN_BANJIR); fungsi tanpa saringan memakai aturan longsor.
Berita banjir Oktober-November 2026 diambil mundur dan disimpan sebagai satu berkas
beku (simpan_berita_beku, muat_berita_beku).

Yang dibaca hanya judul, penerbit, dan waktu terbit. Tidak ada data prakiraan atau
indikasi yang disentuh di sini, jadi daftar kejadian bisa disusun dan diaudit tanpa
melihat apa yang akan diuji dengannya.
"""

from __future__ import annotations

import gzip
import json
import re
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from functools import cached_property
from pathlib import Path
from urllib.parse import urlparse

from .paths import ROOT

WIB = timezone(timedelta(hours=7))
WILAYAH = ROOT.parent / 'recorder' / 'data' / 'wilayah.json'

# Sel dihitung sebagai kejadian bila diberitakan sekurangnya sekian penerbit berbeda
# pada tanggal yang sama.
MIN_PENERBIT = 2
# Sel yang berselang paling banyak sekian hari dari sel sebelumnya di satuan yang sama
# dianggap lanjutan episode yang sama.
JEDA_EPISODE = 3

# Judul yang memuat kata imbauan atau kesiapsiagaan tidak dihitung sebagai laporan
# kejadian, walau perekam melabelinya "kejadian" (labelnya cukup satu kata kejadian,
# mis. "akibat"). Berita imbauan terbit ketika hujan lebat diprakirakan, jadi kalau
# ikut terhitung, ia akan tampak "terdeteksi" oleh prakiraan hujan.
IMBAUAN = re.compile(
    r'\b(?:(?:di|meng)?h?imbau\w*|\w*waspada\w*|rawan|\w*potensi|\w*siaga\w*|\w*antisipasi|\w*peringat\w*|'
    r'\w*ingatkan|mitigasi|\w*relokasi|\w*rencana\w*|kesiapsiagaan|mengintai|diintai|\w*ancam\w*)\b',
    re.IGNORECASE,
)
# Berita lanjutan dari kejadian yang sudah lewat: bantuan, pencarian korban, kunjungan,
# perbaikan, pembukaan jalan, anggaran, penyelidikan. Tanggal terbitnya bisa jauh dari
# tanggal longsornya.
LANJUTAN = re.compile(
    r'\b(?:pasca\w*|bantuan|sembako|beras|santunan|donasi|bansos|logistik|\w*salurkan|penyaluran|peduli|\w*duka|doa|'
    r'penyintas|membersamai|pencarian|ditemukan|operasi sar|hari ke\w*|sepekan|seminggu|sebulan|setahun|'
    r'pengungsi\w*|huntara|huntap|hunian|trauma|tinjau|meninjau|ditinjau|kunjungi|mengunjungi|kunjungan|'
    r'perbaikan|perbaiki|diperbaiki|memperbaiki|\w*percepat\w*|progres|persen|rampung|\w*pulih\w*|rehabilitasi|rekonstruksi|'
    r'kembali (?:bisa |dapat )?(?:dilalui|dibuka|normal)|dibuka kembali|kini|bertambah|'
    r'anggaran|dana|tersangka|\w*selidiki|penyelidikan)\b',
    re.IGNORECASE,
)
# Longsoran di tempat galian atau pekerjaan bangunan, bukan lereng alami: tambang, galian,
# proyek, pekerja yang tertimbun, timbunan sampah.
GALIAN = re.compile(r'\b(?:tambang|\w*penambang\w*|\w*gali\w*|proyek|pekerja|buruh|pondasi|fondasi|kirmir|tpa|sampah)\b', re.IGNORECASE)

# ---------- saringan untuk berita banjir ----------
# Berita banjir jauh lebih banyak daripada berita longsor, dan sebagian besar bukan
# laporan kejadian baru: penanganan, kebijakan, pembangunan pengendali banjir, bantuan,
# dan keadaan sesudahnya. Tanda-tanda itu ditambahkan ke daftar berita lanjutan. Kata
# benda prasarana yang juga muncul sebagai sebab kejadian (drainase tersumbat, bendungan
# meluap, waduk jebol) sengaja tidak dimasukkan.
LANJUTAN_BANJIR = re.compile(
    LANJUTAN.pattern[:-3]
    + r'|surut|pascabanjir|dapur umum|posko|normalisasi|penyedotan|pompa\w*|pengerukan|\w*bersihkan|pembersihan|bersih-bersih|'
    r'\w*tangani|penanganan|ditangani|\w*atasi|pengendalian|\w*kendalikan|cegah|\w*mencegah|pencegahan|solusi|penyebab|biang|evaluasi|kajian|riset|'
    r'pembangunan|membangun|dibangun|sodetan|kolam retensi|sumur resapan|sanitasi|air bersih|'
    r'(?:bagi|untuk|kepada) (?:para )?(?:korban|warga|penyintas|pengungsi)|mengenang|refleksi|kilas balik|'
    r'janji\w*|\w*minta|desak\w*|soroti|\w*kritik\w*|usul\w*|target\w*|gandeng|koordinasi|rapat|bahas|sinkron\w*|prioritas\w*|'
    r'status|tetapkan|menetapkan|update|rekap\w*)\b',
    re.IGNORECASE,
)
# Bukan banjir yang dimaksud indikasi banjir SIGAP: banjir rob (pasang laut), banjir lahar,
# nama "Banjir Kanal", lubang tambang yang terendam, dan kata "banjir" sebagai kiasan
# (banjir kritik, banjir pesanan, dan sejenisnya).
BUKAN_BANJIR = re.compile(
    r'\b(?:rob|lahar|kanal|tambang|\w*penambang\w*|banjir (?:kritik\w*|pesanan|order\w*|diskon|promo|gol|hadiah|pujian|dukungan|peminat|penonton|air mata|'
    r'darah|keringat|job|tawaran|cuan|ucapan|doa|hujatan|protes|komentar|peluang|bonus|rezeki|sanjungan|apresiasi|produk|impor|informasi))\b',
    re.IGNORECASE,
)
# Nama kab/kota yang langsung didahului kata ini adalah nama sungai, danau, atau waduk
# ("Sungai Kapuas", "Batang Agam", "Danau Toba"), bukan tempat banjirnya: sungai besar
# melewati beberapa kab/kota, dan Sungai Kapuas di Kalimantan Barat bukan Kabupaten
# Kapuas di Kalimantan Tengah.
PERAIRAN = re.compile(r'\b(?:sungai|kali|krueng|batang|bengawan|das|danau|waduk|bendungan)\s+$', re.IGNORECASE)


@dataclass(frozen=True, eq=False)
class Saringan:
    """Aturan baca judul untuk satu jenis bahaya: kata imbauan, tanda berita lanjutan,
    kejadian yang tidak dihitung, singkatan nama kab/kota yang ikut dihitung sebagai
    sebutan tempat, dan (bila ada) kata yang menandai nama perairan."""

    nama: str
    imbauan: re.Pattern
    lanjutan: re.Pattern
    bukan: re.Pattern
    singkatan: dict = field(default_factory=dict)   # singkatan (huruf kecil) -> kode kab/kota
    perairan: re.Pattern | None = None

    @cached_property
    def pola_singkatan(self) -> re.Pattern | None:
        if not self.singkatan:
            return None
        return re.compile(r'\b(' + '|'.join(re.escape(word) for word in self.singkatan) + r')\b', re.IGNORECASE)


# Kab/kota yang nama polosnya (tanpa "Kabupaten"/"Kota") biasanya berarti hal lain di
# judul berita: nama provinsi (Jambi, Bengkulu, Gorontalo, Yogyakarta) atau kata "batang"
# pada nama sungai di Sumatra (Batang Anai, Batang Tapan). Untuk kab/kota ini hanya
# sebutan berawalan ("Kota Jambi", "Kabupaten Batang") yang dipakai.
TAG_POLOS_DITOLAK = frozenset({'15.71', '17.71', '75.01', '75.71', '34.71', '33.25'})
# Singkatan kota di Jakarta yang lazim di judul dan tidak dikenali perekam. Tanpa ini,
# "longsor di Bangka Jaksel" (Kelurahan Bangka) terbaca sebagai Kabupaten Bangka.
SINGKATAN = {'jakpus': '31.71', 'jakut': '31.72', 'jakbar': '31.73', 'jaksel': '31.74', 'jaktim': '31.75'}
# Singkatan nama kab/kota yang lazim di judul berita daerah ("Banjir Rendam Tapteng").
# Hanya dipakai untuk berita banjir. Tanpa ini, "Tebing Samosir Longsor, Banjir Rendam
# Tapteng" terbaca sebagai banjir di Samosir. Singkatan yang juga kata biasa atau nama
# tempat lain sengaja tidak dimasukkan: loteng (lantai atas), palas (kelurahan di
# Pekanbaru), mitra, benteng, tala, serta "bolmong" dan "oku" yang juga awal nama
# kabupaten lain (Bolmong Utara, OKU Timur).
SINGKATAN_KABUPATEN = {
    'abdya': 'Kabupaten Aceh Barat Daya', 'agara': 'Kabupaten Aceh Tenggara', 'pijay': 'Kabupaten Pidie Jaya', 'galus': 'Kabupaten Gayo Lues',
    'tapteng': 'Kabupaten Tapanuli Tengah', 'tapsel': 'Kabupaten Tapanuli Selatan', 'taput': 'Kabupaten Tapanuli Utara',
    'madina': 'Kabupaten Mandailing Natal', 'sergai': 'Kabupaten Serdang Bedagai', 'paluta': 'Kabupaten Padang Lawas Utara',
    'labura': 'Kabupaten Labuhanbatu Utara', 'labusel': 'Kabupaten Labuhanbatu Selatan', 'humbahas': 'Kabupaten Humbang Hasundutan',
    'pessel': 'Kabupaten Pesisir Selatan', 'pasbar': 'Kabupaten Pasaman Barat', 'solsel': 'Kabupaten Solok Selatan',
    'inhu': 'Kabupaten Indragiri Hulu', 'inhil': 'Kabupaten Indragiri Hilir', 'kuansing': 'Kabupaten Kuantan Singingi',
    'rohul': 'Kabupaten Rokan Hulu', 'rohil': 'Kabupaten Rokan Hilir',
    'tanjabbar': 'Kabupaten Tanjung Jabung Barat', 'tanjabtim': 'Kabupaten Tanjung Jabung Timur',
    'muba': 'Kabupaten Musi Banyuasin', 'muratara': 'Kabupaten Musi Rawas Utara',
    'lamsel': 'Kabupaten Lampung Selatan', 'lamtim': 'Kabupaten Lampung Timur', 'lamteng': 'Kabupaten Lampung Tengah',
    'lambar': 'Kabupaten Lampung Barat', 'lampura': 'Kabupaten Lampung Utara', 'tubaba': 'Kabupaten Tulang Bawang Barat',
    'tangsel': 'Kota Tangerang Selatan',
    'kukar': 'Kabupaten Kutai Kartanegara', 'kutim': 'Kabupaten Kutai Timur', 'kubar': 'Kabupaten Kutai Barat',
    'kobar': 'Kabupaten Kotawaringin Barat', 'kotim': 'Kabupaten Kotawaringin Timur',
    'tanbu': 'Kabupaten Tanah Bumbu', 'batola': 'Kabupaten Barito Kuala',
    'bolsel': 'Kabupaten Bolaang Mongondow Selatan', 'boltim': 'Kabupaten Bolaang Mongondow Timur', 'bolmut': 'Kabupaten Bolaang Mongondow Utara',
    'minut': 'Kabupaten Minahasa Utara', 'minsel': 'Kabupaten Minahasa Selatan', 'parimo': 'Kabupaten Parigi Moutong',
    'morut': 'Kabupaten Morowali Utara', 'polman': 'Kabupaten Polewali Mandar', 'lutra': 'Kabupaten Luwu Utara', 'lutim': 'Kabupaten Luwu Timur',
    'sidrap': 'Kabupaten Sidenreng Rappang', 'pangkep': 'Kabupaten Pangkajene dan Kepulauan',
    'tator': 'Kabupaten Tana Toraja', 'torut': 'Kabupaten Toraja Utara',
    'konsel': 'Kabupaten Konawe Selatan', 'konut': 'Kabupaten Konawe Utara', 'kolut': 'Kabupaten Kolaka Utara',
    'koltim': 'Kabupaten Kolaka Timur', 'konkep': 'Kabupaten Konawe Kepulauan',
    'lobar': 'Kabupaten Lombok Barat', 'lotim': 'Kabupaten Lombok Timur', 'matim': 'Kabupaten Manggarai Timur',
    'halsel': 'Kabupaten Halmahera Selatan', 'halbar': 'Kabupaten Halmahera Barat', 'halteng': 'Kabupaten Halmahera Tengah',
    'haltim': 'Kabupaten Halmahera Timur', 'halut': 'Kabupaten Halmahera Utara',
    'malteng': 'Kabupaten Maluku Tengah', 'malra': 'Kabupaten Maluku Tenggara',
}

# Akhiran domain dua tingkat (kompas.co.id -> penerbit "kompas.co.id", bukan "co.id").
_TINGKAT_DUA = frozenset({'co', 'or', 'go', 'ac', 'web', 'my', 'sch', 'net', 'biz', 'com', 'desa', 'mil'})
_AWALAN = re.compile(r'^(Kabupaten|Kota)( Administrasi)? ')
# Tanda hubung, en dash, dan em dash.
_GARIS = '-–—'
# Ekor judul " - Nama Situs" atau " | Nama Rubrik".
_EKOR = re.compile(rf'\s+[{_GARIS}|]\s+(?P<ekor>[^{_GARIS}|]+)$')
_EKOR_MAKS_KATA = 4
_GARIS_SEBELUM = re.compile(rf'[{_GARIS}]\s*$')
_GARIS_SESUDAH = re.compile(rf'\s*[{_GARIS}]\s*\w')
# "jalur ke Medan", "arah Padang": nama itu tujuan perjalanan, bukan tempat longsornya.
_TUJUAN_SEBELUM = re.compile(r'\b(?:ke|menuju|arah|jurusan)\s+$', re.IGNORECASE)


def muat_wilayah(file: Path = WILAYAH) -> list[dict]:
    """Daftar 514 kab/kota (kode, nama, tingkat, provinsi) yang juga dipakai perekam."""
    return [w for w in json.loads(file.read_text(encoding='utf-8')) if w.get('tingkat') != 'provinsi']


def nama_polos(nama: str) -> str:
    return _AWALAN.sub('', nama)


def kode_singkatan(names: dict[str, str], wilayah: list[dict] | None = None) -> dict[str, str]:
    """{singkatan: kode kab/kota} dari {singkatan: nama lengkap}; nama dicari di daftar
    wilayah tanpa membedakan huruf besar-kecil. Nama yang tidak ada adalah salah tulis
    di daftar singkatan, jadi dilaporkan sebagai galat."""
    by_name = {w['nama'].lower(): w['kode'] for w in (muat_wilayah() if wilayah is None else wilayah)}
    missing = sorted(full for full in names.values() if full.lower() not in by_name)
    if missing:
        raise KeyError(f'Nama kab/kota tidak ada di daftar wilayah: {missing}')
    return {word.lower(): by_name[full.lower()] for word, full in names.items()}


SARINGAN_LONGSOR = Saringan('longsor', IMBAUAN, LANJUTAN, GALIAN, singkatan=SINGKATAN)
SARINGAN_BANJIR = Saringan('banjir', IMBAUAN, LANJUTAN_BANJIR, BUKAN_BANJIR,
                           singkatan={**SINGKATAN, **kode_singkatan(SINGKATAN_KABUPATEN)}, perairan=PERAIRAN)


def peta_satuan(wilayah: list[dict]) -> dict[str, str]:
    """kode kab/kota -> kode satuan wilayah.

    Kabupaten dan kota yang bernama sama di provinsi yang sama (Bogor, Sukabumi, Malang,
    dan lain-lain) digabung menjadi satu satuan berkode 'kodeA+kodeB', karena judul berita
    yang hanya menulis "Bogor" tidak membedakan keduanya. Kab/kota lain adalah satuannya
    sendiri."""
    groups: dict[tuple[str, str], list[str]] = {}
    for w in wilayah:
        groups.setdefault((w['kode'][:2], nama_polos(w['nama'])), []).append(w['kode'])
    return {kode: '+'.join(sorted(codes)) for codes in groups.values() for kode in codes}


def nama_satuan(wilayah: list[dict]) -> dict[str, str]:
    """kode satuan -> nama yang bisa dibaca ("Kabupaten Agam", "Bogor (kabupaten dan kota)")."""
    names = {w['kode']: w['nama'] for w in wilayah}
    out = {}
    for satuan in set(peta_satuan(wilayah).values()):
        codes = satuan.split('+')
        out[satuan] = names[codes[0]] if len(codes) == 1 else f'{nama_polos(names[codes[0]])} (kabupaten dan kota)'
    return out


def judul(item: dict) -> str:
    """Judul tanpa akhiran " - Nama Sumber" yang ditambahkan Google News."""
    title, source = item.get('title') or '', item.get('source')
    return title[: -(len(source) + 3)] if source and title.endswith(f' - {source}') else title


def judul_bersih(item: dict) -> str:
    """Judul tanpa ekor nama situs atau rubrik (" - Ayo Bandung", " | KOMPAS SIANG").

    Banyak penerbit menaruh nama situsnya di ujung judul, dan nama itu sering memuat
    nama kota. Ekor sepanjang paling banyak empat kata dibuang, paling banyak dua kali,
    supaya kata saringan dan nama kab/kota hanya dicari di judul beritanya."""
    text = judul(item)
    for _ in range(2):
        tail = _EKOR.search(text)
        if not tail or len(tail.group('ekor').split()) > _EKOR_MAKS_KATA:
            break
        text = text[: tail.start()]
    return text


def pola_nama(polos: str) -> re.Pattern:
    """Pola sebutan nama polos kab/kota di judul; spasi dan tanda hubung di dalam nama
    boleh bertukar, dan "Kep." boleh ditulis "Kepulauan"."""
    words = [re.escape(word) for word in re.split(r'[\s-]+', polos) if word]
    if words and words[0] == re.escape('Kep.'):
        words[0] = r'(?:Kep\.?|Kepulauan)'
    return re.compile(r'(?<!\w)' + r'[\s-]+'.join(words) + r'(?!\w)', re.IGNORECASE)


def disebut_sebagai_tempat(text: str, polos: str, perairan: re.Pattern | None = None) -> bool:
    """True bila nama itu muncul di judul sebagai tempat, bukan hanya sebagai ujung nama
    ruas jalan ("Jalur Bukittinggi-Maninjau", "Jalan Takengon–Gayo Lues") atau tujuan
    perjalanan ("jalur ke Medan"). Longsor di ruas seperti itu bisa berada di kab/kota
    mana pun yang dilewatinya. Dengan `perairan` (saringan banjir), nama yang langsung
    didahului kata seperti "Sungai" atau "Danau" juga tidak dihitung sebagai tempat."""
    for found in pola_nama(polos).finditer(text):
        before, after = text[: found.start()], text[found.end() :]
        if _GARIS_SEBELUM.search(before) or _GARIS_SESUDAH.match(after) or _TUJUAN_SEBELUM.search(before):
            continue
        if perairan is not None and perairan.search(before):
            continue
        return True
    return False


def penerbit(item: dict) -> str:
    """Domain terdaftar penerbit (jabar.tribunnews.com -> tribunnews.com), supaya edisi
    daerah dari satu jaringan media dihitung satu penerbit. Tanpa URL: nama sumbernya."""
    host = (urlparse(item.get('source_url') or '').hostname or '').lower()
    if not host:
        return (item.get('source') or '').strip().lower()
    labels = host.split('.')
    keep = 3 if len(labels) >= 3 and len(labels[-1]) == 2 and labels[-2] in _TINGKAT_DUA else 2
    return '.'.join(labels[-keep:])


def tanggal_terbit(item: dict) -> date | None:
    """Tanggal terbit menurut WIB; None bila waktu terbit tidak tercatat."""
    stamp = item.get('published_at')
    if not stamp:
        return None
    return datetime.fromisoformat(stamp.replace('Z', '+00:00')).astimezone(WIB).date()


def kejadian_luas(item: dict) -> bool:
    """Berita berlabel "kejadian" oleh perekam, di Indonesia, dengan waktu terbit. Dipakai
    untuk menyingkirkan hari rujukan: hari yang ada beritanya tidak dijadikan rujukan."""
    return item.get('jenis') == 'kejadian' and bool(item.get('indonesia')) and not item.get('luar_negeri') and bool(item.get('published_at'))


def kejadian_ketat(item: dict, saringan: Saringan | None = None) -> bool:
    """Berita yang dihitung sebagai laporan kejadian baru: berlabel kejadian, dan judulnya
    tanpa kata imbauan, tanpa tanda berita lanjutan, dan bukan kejadian yang dikecualikan
    (longsoran galian untuk longsor; banjir rob, lahar, dan kiasan untuk banjir)."""
    if not kejadian_luas(item):
        return False
    saringan = saringan or SARINGAN_LONGSOR
    text = judul_bersih(item)
    return not (saringan.imbauan.search(text) or saringan.lanjutan.search(text) or saringan.bukan.search(text))


def satuan_disebut(item: dict, peta: dict[str, str]) -> set[str]:
    """Semua satuan wilayah yang ditandai perekam di judul, apa pun keyakinannya dan
    tanpa saringan tambahan. Sengaja luas: dipakai untuk menyingkirkan hari rujukan."""
    return {peta[tag['kode']] for tag in item.get('kab_kota') or [] if tag['kode'] in peta}


def satuan_item(item: dict, peta: dict[str, str], saringan: Saringan | None = None) -> str | None:
    """Satu satuan wilayah yang dimaksud judul, atau None bila tidak bisa dipastikan.

    Tanda kab/kota dari perekam dipakai bila namanya memang muncul di judul bersih
    sebagai tempat (bukan dari nama situs di ekor judul, bukan ujung nama ruas jalan
    atau tujuan perjalanan; untuk banjir juga bukan nama sungai atau danau). Singkatan
    di saringan itu ikut dihitung sebagai tanda: kota di Jakarta untuk longsor, dan untuk
    banjir juga singkatan nama kabupaten (SINGKATAN_KABUPATEN).
    Dari tanda yang tersisa: tepat satu satuan disebut dengan awalan ("Kabupaten ...",
    "Kota ...", "Bupati ...") -> satuan itu; kalau tidak, tepat satu satuan disebut ->
    satuan itu, kecuali sebutannya polos dan kab/kotanya ada di TAG_POLOS_DITOLAK
    (judul seperti itu biasanya bermaksud provinsinya). Sebutan yang ditolak tetap
    dihitung sebagai tempat lain: "Bengkulu hingga Pamekasan" tidak dipastikan ke mana pun."""
    saringan = saringan or SARINGAN_LONGSOR
    text = judul_bersih(item)
    tags = [
        (peta[tag['kode']], tag.get('keyakinan') == 'tinggi', tag['kode'])
        for tag in item.get('kab_kota') or []
        if tag['kode'] in peta and disebut_sebagai_tempat(text, nama_polos(tag.get('nama') or ''), saringan.perairan)
    ]
    if saringan.pola_singkatan is not None:
        codes = [saringan.singkatan[word.lower()] for word in saringan.pola_singkatan.findall(text)]
        tags += [(peta[kode], False, kode) for kode in codes if kode in peta]
    berawalan = {satuan for satuan, tinggi, _ in tags if tinggi}
    if len(berawalan) == 1:
        return next(iter(berawalan))
    semua = {satuan for satuan, _, _ in tags}
    if len(semua) != 1:
        return None
    if all(kode in TAG_POLOS_DITOLAK for _, _, kode in tags):
        return None
    return next(iter(semua))


def muat_berita(folder: Path) -> list[dict]:
    """Semua berita di satu folder arsip berita (satu berkas per berita).

    Berkas status perekam (`status.json`) dan status pengisian mundur
    (`status-mundur.json`) bukan berita dan dilewati.
    """
    items = []
    for file in sorted(folder.rglob('*.json')):
        if file.name.startswith('status'):
            continue
        items.append(json.loads(file.read_text(encoding='utf-8')))
    return items


KOLOM_BEKU = ('guid', 'title', 'source', 'source_url', 'published_at', 'query', 'hari_kueri', 'jam_terbit_persis', 'isi_mundur', 'first_seen_at',
              'luar_negeri', 'indonesia', 'jenis', 'kab_kota')


def tautan(item: dict) -> str:
    """Tautan berita; bila tidak tersimpan, disusun dari guid Google News."""
    return item.get('link') or (f"https://news.google.com/rss/articles/{item['guid']}?oc=5" if item.get('guid') else '')


def simpan_berita_beku(items: list[dict], file: Path) -> None:
    """Tulis berita ke satu berkas JSONL terkompresi, urut waktu terbit lalu guid, hanya
    kolom yang dipakai analisis. Isinya selalu sama untuk berita yang sama (tanpa cap
    waktu di kepala gzip), jadi berkasnya bisa dikomit sebagai data beku."""
    rows = sorted(items, key=lambda i: (i.get('published_at') or '', i.get('guid') or ''))
    text = ''.join(json.dumps({k: item[k] for k in KOLOM_BEKU if k in item}, ensure_ascii=False, sort_keys=True) + '\n' for item in rows)
    file.parent.mkdir(parents=True, exist_ok=True)
    with file.open('wb') as raw, gzip.GzipFile(filename='', fileobj=raw, mode='wb', mtime=0) as out:
        out.write(text.encode('utf-8'))


def muat_berita_beku(file: Path) -> list[dict]:
    """Berita dari berkas JSONL terkompresi buatan simpan_berita_beku."""
    with gzip.open(file, 'rt', encoding='utf-8') as lines:
        return [json.loads(line) for line in lines if line.strip()]


@dataclass
class Sel:
    """Berita kejadian baru untuk satu satuan wilayah pada satu tanggal terbit."""

    penerbit: set = field(default_factory=set)
    berita: list = field(default_factory=list)  # (judul, sumber, tautan), urut waktu terbit


def susun_sel(items: list[dict], peta: dict[str, str], saringan: Saringan | None = None) -> dict[tuple[str, date], Sel]:
    """{(satuan, tanggal terbit WIB): Sel} dari berita kejadian baru yang satuannya pasti."""
    cells: dict[tuple[str, date], Sel] = {}
    for item in sorted(items, key=lambda i: (i.get('published_at') or '', i.get('guid') or '')):
        if not kejadian_ketat(item, saringan):
            continue
        satuan = satuan_item(item, peta, saringan)
        if satuan is None:
            continue
        cell = cells.setdefault((satuan, tanggal_terbit(item)), Sel())
        cell.penerbit.add(penerbit(item))
        cell.berita.append((judul(item), item.get('source') or '', tautan(item)))
    return cells


def hari_berita(items: list[dict], peta: dict[str, str]) -> dict[str, set[date]]:
    """{satuan: tanggal-tanggal terbit berita kejadian (definisi luas) yang menyebutnya}.
    Berita yang menyebut beberapa satuan dihitung untuk semuanya."""
    days: dict[str, set[date]] = {}
    for item in items:
        if not kejadian_luas(item):
            continue
        for satuan in satuan_disebut(item, peta):
            days.setdefault(satuan, set()).add(tanggal_terbit(item))
    return days


@dataclass(frozen=True)
class Episode:
    satuan: str
    awal: date            # tanggal terbit sel pertama
    akhir: date           # tanggal terbit sel terakhir
    n_hari: int           # jumlah sel (hari) di episode
    n_penerbit: int       # penerbit berbeda pada hari pertama
    n_berita: int         # berita pada hari pertama

    @property
    def id(self) -> str:
        return f'{self.satuan}_{self.awal.isoformat()}'


def susun_episode(cells: dict[tuple[str, date], Sel], min_penerbit: int = MIN_PENERBIT, jeda: int = JEDA_EPISODE) -> list[Episode]:
    """Episode kejadian per satuan wilayah, urut satuan lalu tanggal.

    Hanya sel dengan sekurangnya `min_penerbit` penerbit berbeda yang dihitung. Sel yang
    berselang paling banyak `jeda` hari dari sel sebelumnya meneruskan episode yang sama;
    selang yang lebih panjang memulai episode baru."""
    by_unit: dict[str, list[date]] = {}
    for (satuan, day), cell in cells.items():
        if len(cell.penerbit) >= min_penerbit:
            by_unit.setdefault(satuan, []).append(day)
    episodes = []
    for satuan in sorted(by_unit):
        run: list[date] = []
        for day in sorted(by_unit[satuan]) + [None]:
            if run and (day is None or (day - run[-1]).days > jeda):
                first = cells[(satuan, run[0])]
                episodes.append(Episode(satuan, run[0], run[-1], len(run), len(first.penerbit), len(first.berita)))
                run = []
            if day is not None:
                run.append(day)
    return episodes


def jumlah_harian(items: list[dict]) -> dict[date, int]:
    """Jumlah semua berita (apa pun labelnya) per tanggal terbit WIB, untuk melihat
    hari ketika perekam tidak berjalan."""
    counts: dict[date, int] = {}
    for item in items:
        day = tanggal_terbit(item)
        if day is not None:
            counts[day] = counts.get(day, 0) + 1
    return counts
