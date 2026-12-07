"""Halaman HTML untuk mengisi lembar audit daftar kejadian (PROTOKOL_LONGSOR_PROSPEKTIF.md
bagian 3.4).

Satu berkas HTML yang berdiri sendiri: tiap episode tampil dengan judul beritanya
sebagai tautan dan isian penilaiannya di sebelahnya. Isian tersimpan di peramban
(localStorage), dan tombol unduh menulis CSV yang kolom dan urutannya sama dengan
lembar audit, jadi berkas hasil unduhan tinggal ditaruh menggantikan lembar itu.
Halaman ini tidak memuat dan tidak menghitung skor apa pun; penilaiannya diisi manusia.
"""

from __future__ import annotations

import html
import json

KOLOM_LEMBAR = ['no', 'id', 'nama', 'awal', 'judul', 'tautan']
KOLOM_ISIAN = ['longsor_baru', 'tanggal_longsor', 'kab_kota_benar', 'catatan']


def kolom_isian(bahaya: str = 'longsor') -> list[str]:
    """Kolom isian lembar audit untuk satu jenis bahaya ('longsor' atau 'banjir')."""
    return [f'{bahaya}_baru', f'tanggal_{bahaya}', 'kab_kota_benar', 'catatan']

GAYA = """
body{font-family:system-ui,sans-serif;margin:0;color:#191919;background:#fff;line-height:1.45}
header{position:sticky;top:0;background:#fff;border-bottom:1px solid #d0d0d0;padding:10px 24px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
h1{font-size:1.1rem;margin:0}
main{padding:8px 24px 72px;max-width:1120px}
.petunjuk{color:#444;max-width:80ch}
.ep{border-bottom:1px solid #e0e0e0;border-left:4px solid #c9c9c9;padding:12px 0 12px 14px;margin-top:10px;display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:20px}
.ep.selesai{border-left-color:#1a5fb4}
.ep h2{font-size:1rem;margin:0 0 6px}
.ep ul{margin:0;padding-left:18px}
.ep li{margin-bottom:4px}
.sumber{color:#666;font-size:.9em}
fieldset{border:0;padding:0;margin:0 0 8px}
legend{font-weight:600;font-size:.9rem;padding:0;margin-bottom:2px}
label{margin-right:14px}
input[type=text],input[type=date]{padding:4px 6px;border:1px solid #9a9a9a;border-radius:4px;font:inherit}
input[type=text]{width:100%;box-sizing:border-box}
button{font:inherit;padding:6px 12px;border:1px solid #1a5fb4;background:#1a5fb4;color:#fff;border-radius:4px;cursor:pointer}
button.kecil,label.berkas{background:#fff;color:#1a5fb4;border:1px solid #1a5fb4;border-radius:4px;padding:2px 8px;font-size:.9rem;cursor:pointer;margin:0}
label.berkas{padding:6px 12px;font-size:1rem}
label.berkas input{position:absolute;opacity:0;width:1px;height:1px}
a{color:#1a5fb4}
:focus-visible,label.berkas:focus-within{outline:2px solid #1a5fb4;outline-offset:2px}
#kemajuan{font-variant-numeric:tabular-nums}
@media (max-width:820px){.ep{grid-template-columns:1fr}}
"""

# Fungsi keCsv dan dariCsv tidak menyentuh halaman, supaya bisa diuji terpisah.
SKRIP = r"""
const KOLOM = __KOLOM__;
const ISIAN = __ISIAN__;
const BARIS = __BARIS__;
const NAMA_BERKAS = __NAMA_BERKAS__;
const KUNCI = 'sigap-audit:' + NAMA_BERKAS;

function selCsv(nilai) {
  const teks = String(nilai ?? '');
  return /[",;\r\n]/.test(teks) ? '"' + teks.replace(/"/g, '""') + '"' : teks;
}

// Lembar audit lengkap: kolom lembar asli ditambah isian tiap episode.
function keCsv(baris, isi) {
  const garis = baris.map((b) => KOLOM.map((k) => selCsv(ISIAN.includes(k) ? (isi[b.id] || {})[k] : b[k])).join(','));
  return [KOLOM.join(','), ...garis].join('\n') + '\n';
}

// CSV (pemisah koma atau titik koma, seperti yang disimpan Excel) menjadi daftar objek.
function dariCsv(teks) {
  const isiBerkas = teks.replace(/^﻿/, '');
  const kepalaMentah = isiBerkas.split(/\r?\n/, 1)[0];
  const pemisah = (kepalaMentah.match(/;/g) || []).length > (kepalaMentah.match(/,/g) || []).length ? ';' : ',';
  const semua = [];
  let barisIni = [], sel = '', dalamKutip = false;
  for (let i = 0; i < isiBerkas.length; i++) {
    const c = isiBerkas[i];
    if (dalamKutip) {
      if (c !== '"') sel += c;
      else if (isiBerkas[i + 1] === '"') { sel += '"'; i++; }
      else dalamKutip = false;
    } else if (c === '"') dalamKutip = true;
    else if (c === pemisah) { barisIni.push(sel); sel = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && isiBerkas[i + 1] === '\n') i++;
      barisIni.push(sel); sel = ''; semua.push(barisIni); barisIni = [];
    } else sel += c;
  }
  if (sel !== '' || barisIni.length) { barisIni.push(sel); semua.push(barisIni); }
  const kepala = semua.shift() || [];
  return semua.filter((r) => r.some((x) => x !== '')).map((r) => Object.fromEntries(kepala.map((k, i) => [k, r[i] ?? ''])));
}

if (typeof document !== 'undefined') {
  let isi = {};
  try { isi = JSON.parse(localStorage.getItem(KUNCI) || '{}'); } catch (galat) { isi = {}; }
  const simpan = () => { try { localStorage.setItem(KUNCI, JSON.stringify(isi)); } catch (galat) { /* mode privat: isian hanya ada selama halaman terbuka */ } };
  const dinilai = (id) => ['ya', 'tidak'].includes((isi[id] || {})[ISIAN[0]]);
  const episode = () => [...document.querySelectorAll('.ep')];

  function segarkan() {
    let jumlah = 0;
    for (const ep of episode()) {
      const beres = dinilai(ep.dataset.id);
      ep.classList.toggle('selesai', beres);
      jumlah += beres ? 1 : 0;
    }
    document.getElementById('kemajuan').textContent = jumlah + ' dari ' + BARIS.length + ' episode dinilai';
  }

  function terapkan() {
    for (const ep of episode()) {
      const nilai = isi[ep.dataset.id] || {};
      for (const input of ep.querySelectorAll('input[data-kolom]')) {
        if (input.type === 'radio') input.checked = nilai[input.dataset.kolom] === input.value;
        else input.value = nilai[input.dataset.kolom] || '';
      }
    }
    segarkan();
  }

  document.addEventListener('input', (kejadian) => {
    const input = kejadian.target;
    const ep = input.closest ? input.closest('.ep') : null;
    if (!ep || !input.dataset.kolom) return;
    (isi[ep.dataset.id] ||= {})[input.dataset.kolom] = input.value;
    simpan();
    segarkan();
  });

  document.addEventListener('click', (kejadian) => {
    const tombol = kejadian.target.closest ? kejadian.target.closest('button') : null;
    if (!tombol) return;
    const ep = tombol.closest('.ep');
    if (tombol.dataset.tanggal && ep) {
      const input = ep.querySelector('input[type=date]');
      input.value = tombol.dataset.tanggal;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (tombol.dataset.hapus !== undefined && ep) {
      delete isi[ep.dataset.id];
      simpan();
      terapkan();
    } else if (tombol.id === 'unduh') {
      const tautan = document.createElement('a');
      tautan.href = URL.createObjectURL(new Blob(['﻿' + keCsv(BARIS, isi)], { type: 'text/csv;charset=utf-8' }));
      tautan.download = NAMA_BERKAS;
      document.body.append(tautan);
      tautan.click();
      tautan.remove();
      setTimeout(() => URL.revokeObjectURL(tautan.href), 1000);
    }
  });

  // Melanjutkan dari CSV yang pernah diunduh atau diisi di Excel.
  document.getElementById('muat').addEventListener('change', async (kejadian) => {
    const berkas = kejadian.target.files[0];
    if (!berkas) return;
    const dikenal = new Set(BARIS.map((b) => b.id));
    for (const baris of dariCsv(await berkas.text())) {
      if (!dikenal.has(baris.id)) continue;
      const nilai = {};
      for (const k of ISIAN) {
        const teks = String(baris[k] ?? '').trim();
        if (teks) nilai[k] = k === 'catatan' ? teks : teks.toLowerCase();
      }
      if (Object.keys(nilai).length) isi[baris.id] = nilai;
    }
    simpan();
    terapkan();
    kejadian.target.value = '';
  });

  terapkan();
}
"""


def _json(value) -> str:
    """JSON yang aman ditaruh di dalam elemen <script>: tanda "<" ditulis sebagai \\u003c,
    jadi judul berita tidak bisa menutup atau membuka elemen skrip."""
    return json.dumps(value, ensure_ascii=False).replace('<', '\\u003c')


def skrip(rows: list[dict], nama_berkas: str, bahaya: str = 'longsor') -> str:
    """Skrip halaman dengan data lembar di dalamnya."""
    data = [{k: row[k] for k in KOLOM_LEMBAR} for row in rows]
    isian = kolom_isian(bahaya)
    return (SKRIP.replace('__KOLOM__', _json(KOLOM_LEMBAR + isian)).replace('__ISIAN__', _json(isian))
            .replace('__BARIS__', _json(data)).replace('__NAMA_BERKAS__', _json(nama_berkas)))


def _pilihan(no: int, kolom: str, teks: str) -> str:
    radios = ''.join(f'<label><input type="radio" name="{kolom}-{no}" value="{v}" data-kolom="{kolom}"> {v}</label>' for v in ('ya', 'tidak'))
    return f'<fieldset><legend>{teks}</legend>{radios}</fieldset>'


def _episode(row: dict, bahaya: str = 'longsor') -> str:
    news = ''.join(
        f'<li><a href="{html.escape(link, quote=True)}" target="_blank" rel="noopener">{html.escape(title)}</a> <span class="sumber">{html.escape(source)}</span></li>'
        for title, source, link in row['berita']
    )
    no = row['no']
    return (
        f'<section class="ep" data-id="{html.escape(row["id"], quote=True)}"><div>'
        f'<h2>{no}. {html.escape(row["nama"])} · berita pertama {row["awal"]}</h2><ul>{news}</ul></div><div>'
        + _pilihan(no, f'{bahaya}_baru', f'{bahaya.capitalize()} yang baru terjadi?')
        + f'<fieldset><legend>Tanggal {bahaya} menurut berita</legend><input type="date" name="tanggal-{no}" data-kolom="tanggal_{bahaya}" aria-label="Tanggal {bahaya}"> '
        f'<button type="button" class="kecil" data-tanggal="{row["awal"]}">hari berita</button> '
        f'<button type="button" class="kecil" data-tanggal="{row["sebelumnya"]}">sehari sebelumnya</button></fieldset>'
        + _pilihan(no, 'kab_kota_benar', f'{bahaya.capitalize()}nya memang di kab/kota itu?')
        + f'<fieldset><legend>Catatan</legend><input type="text" name="catatan-{no}" data-kolom="catatan" aria-label="Catatan"></fieldset>'
        '<button type="button" class="kecil" data-hapus>kosongkan</button></div></section>'
    )


def halaman(judul: str, nama_berkas: str, rows: list[dict], bahaya: str = 'longsor') -> str:
    """Halaman audit. `rows`: baris lembar (kolom KOLOM_LEMBAR) ditambah `berita`
    (daftar (judul, sumber, tautan) hari pertama) dan `sebelumnya` (sehari sebelum `awal`)."""
    petunjuk = (
        f'{len(rows)} episode dalam urutan acak. Buka beritanya, lalu isi tiga hal: apakah ini {bahaya} yang baru terjadi (bukan imbauan, berita lanjutan, atau kejadian lain), '
        f'tanggal {bahaya}nya menurut isi berita (kosongkan bila tidak disebut), dan apakah {bahaya}nya memang di kab/kota itu. Isian tersimpan sendiri di peramban ini. '
        f'Setelah selesai, atau kapan pun ingin menyimpan, tekan tombol unduh dan taruh berkasnya menggantikan <code>research/results/{html.escape(nama_berkas)}</code>.'
    )
    return (
        '<!DOCTYPE html>\n<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        f'<title>{html.escape(judul)}</title><style>{GAYA}</style></head><body>'
        f'<header><h1>{html.escape(judul)}</h1><span id="kemajuan" role="status"></span>'
        f'<button type="button" id="unduh">Unduh {html.escape(nama_berkas)}</button>'
        '<label class="berkas">Lanjutkan dari CSV<input type="file" id="muat" accept=".csv,text/csv"></label></header>'
        f'<main><p class="petunjuk">{petunjuk}</p>'
        + ''.join(_episode(row, bahaya) for row in rows)
        + f'</main><script>{skrip(rows, nama_berkas, bahaya)}</script></body></html>\n'
    )
