// Perangkat uji dengar narasi Cerita Peta. Kalimatnya kalimat narasi sungguhan: dibangun
// oleh penyusun cerita aplikasi (web/src/lib/cerita-wilayah.js) dari jawaban API untuk
// beberapa wilayah, lalu dipilih supaya memuat angka ribuan dan desimal, persen,
// satuan, nama wilayah, tanggal, dan istilah kebencanaan.
//
// Keluaran di e2e/hasil/uji-dengar/ (tidak ikut repositori):
//   kalimat.txt       satu kalimat per baris, UTF-8: masukan untuk mesin suara luring
//                     (mis. Piper, lihat docs/analisis-wilayah-tahap-2.md bagian 3.1)
//   uji-dengar.html   halaman berdiri sendiri untuk mendengarkan tiap kalimat dengan
//                     suara yang ada di browser itu dan, bila ada, berkas WAV-nya, lalu
//                     menilainya dan mengunduh hasilnya sebagai CSV
//
// Skrip ini hanya membaca API (GET) dan tidak mengirim teks ke layanan suara mana pun.
// Halaman yang dihasilkannya memakai sintesis suara browser: suara bertanda "daring"
// mengirim kalimatnya ke penyedia browser, dan halaman itu menuliskannya.
//
// Pemakaian (di e2e/): npm run uji-dengar [-- --api https://alamat-server]
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildScenes } from '../../web/src/lib/cerita-wilayah.js';

const args = process.argv.slice(2);
const API = (args.includes('--api') ? args[args.indexOf('--api') + 1] : (process.env.SIGAP_API ?? 'http://localhost:3000')).replace(/\/$/, '');
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'hasil', 'uji-dengar');
// Wilayah contoh: nama pendek dan panjang, satu yang namanya bersingkatan di basis data,
// wilayah terluas (angka ribuan), dan kedua bahaya.
const CASES = [
  ['13.71', 'longsor'],
  ['13.71', 'banjir'],
  ['32.17', 'longsor'],
  ['71.09', 'longsor'],
  ['73.10', 'longsor'],
  ['93.01', 'banjir'],
];
const PER_CATEGORY = 4;
const CATEGORIES = [
  { id: 'ribuan', label: 'Angka ribuan', test: (text) => /\d\.\d{3}/.test(text) },
  { id: 'desimal', label: 'Angka desimal', test: (text) => /\d,\d/.test(text) },
  { id: 'persen', label: 'Persen', test: (text) => /persen/.test(text) },
  { id: 'satuan', label: 'Satuan', test: (text) => /kilometer persegi|derajat|\d meter|milimeter/.test(text) },
  { id: 'nama', label: 'Nama wilayah', perCase: 1, test: (text, name) => text.includes(name) },
  { id: 'tanggal', label: 'Tanggal dan tahun', test: (text) => /Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember|\b(19|20)\d{2}\b/.test(text) },
  { id: 'istilah', label: 'Istilah kebencanaan dan singkatan', test: (text) => /InaRISK|BNPB|PVMBG|BMKG|BPBD|Waspada|Siaga|Awas|raster|pemicu/.test(text) },
];

const get = async (path) => {
  const res = await fetch(`${API}${path}`, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
};

// Kalimat tiap analisis, dalam urutan cerita.
const perCase = [];
for (const [kode, bahaya] of CASES) {
  const sentences = [];
  const summary = await get(`/api/analisis-wilayah/${kode}?bahaya=${bahaya}`);
  // Bagian medan boleh tidak tersedia; ceritanya tetap disusun tanpa adegan itu.
  const medan = await get(`/api/analisis-wilayah/${kode}/medan?bahaya=${bahaya}`).catch(() => null);
  const scenes = buildScenes({ summary, records: [], medan });
  const name = scenes[0].beats[0].text.split(' berada di ')[0].split(' punya luas ')[0];
  for (const scene of scenes) {
    for (const beat of scene.beats) sentences.push({ text: beat.text, wilayah: summary.wilayah.nama, bahaya, adegan: scene.title, name });
  }
  perCase.push(sentences);
}

// Tiap kategori mendapat beberapa kalimat yang belum terpilih, diambil bergiliran dari
// tiap analisis supaya tidak semuanya dari wilayah pertama. Kategori nama wilayah
// mengambil satu kalimat dari tiap analisis.
const chosen = new Map();
for (const category of CATEGORIES) {
  const quota = category.perCase ? perCase.length * category.perCase : PER_CATEGORY;
  let taken = 0;
  for (let round = 0; taken < quota && round < 6; round++) {
    for (const sentences of perCase) {
      if (taken >= quota) break;
      const next = sentences.find((sentence) => !chosen.has(sentence.text) && category.test(sentence.text, sentence.name));
      if (!next) continue;
      chosen.set(next.text, { ...next, kategori: category.label });
      taken++;
    }
  }
}
const picked = [...chosen.values()];
if (!picked.length) throw new Error('tidak ada kalimat yang terpilih');

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const made = new Date().toISOString();
const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Uji dengar narasi SIGAP</title>
<style>
  :root { color-scheme: light dark; --ink: #17191d; --ink-2: #434851; --line: #c3c8cf; --surface: #ffffff; --surface-2: #f4f5f7; --primary: #1f5fd1; }
  @media (prefers-color-scheme: dark) { :root { --ink: #eef0f3; --ink-2: #b6bcc6; --line: #3a3f47; --surface: #17191d; --surface-2: #22262c; --primary: #7fa8f5; } }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 20px; font: 15px/1.5 system-ui, sans-serif; color: var(--ink); background: var(--surface); }
  main { max-width: 980px; margin: 0 auto; }
  h1 { margin: 0 0 6px; font-size: 24px; }
  p { margin: 0 0 10px; color: var(--ink-2); }
  .bar { display: flex; flex-wrap: wrap; align-items: end; gap: 14px; margin: 16px 0; padding: 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface-2); }
  label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; font-weight: 650; }
  label.inline { flex-direction: row; align-items: center; gap: 8px; font-weight: 500; }
  select, input[type='text'], button, input[type='file'] { min-height: 44px; padding: 8px 12px; border: 1px solid var(--line); border-radius: 8px; font: inherit; color: var(--ink); background: var(--surface); }
  button { font-weight: 650; cursor: pointer; }
  button:hover { border-color: var(--primary); }
  button:active { transform: translateY(1px); }
  button:focus-visible, select:focus-visible, input:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  #jenis { font-weight: 650; color: var(--ink); }
  ol { margin: 0; padding: 0; list-style: none; counter-reset: n; }
  li { counter-increment: n; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 14px 0; border-top: 1px solid var(--line); }
  li > p.teks { margin: 0; font-size: 17px; color: var(--ink); }
  li > p.teks::before { content: counter(n) '. '; font-weight: 700; }
  li > p.asal { margin: 0; font-size: 12.5px; }
  .nilai { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  .nilai audio { height: 44px; max-width: 100%; }
  .nilai input[type='text'] { flex: 1; min-width: 200px; }
</style>
</head>
<body>
<main>
  <h1>Uji dengar narasi SIGAP</h1>
  <p>${picked.length} kalimat narasi Cerita Peta, disusun ${escapeHtml(made.slice(0, 16).replace('T', ' '))} UTC dari ${escapeHtml(API)}. Dengarkan tiap kalimat, lalu nilai apakah angka, satuan, nama wilayah, dan istilahnya diucapkan benar.</p>
  <p><strong>Suara daring mengirim kalimatnya ke penyedia browser.</strong> Suara bertanda "terpasang di perangkat" disintesis di perangkat ini. Kalimat di halaman ini tidak memuat data pribadi.</p>
  <div class="bar">
    <label>Suara browser<select id="suara"></select></label>
    <label class="inline"><input type="checkbox" id="semua" /> Tampilkan suara semua bahasa</label>
    <span id="jenis" role="status"></span>
    <label>Berkas WAV dari mesin luring (pilih semuanya sekaligus)<input type="file" id="wav" accept="audio/*" multiple /></label>
    <button type="button" id="unduh">Unduh hasil (CSV)</button>
  </div>
  <ol id="daftar"></ol>
</main>
<script>
const KALIMAT = ${JSON.stringify(picked.map(({ text, wilayah, bahaya, adegan, kategori }) => ({ text, wilayah, bahaya, adegan, kategori })))};
const PILIHAN = ['', 'benar', 'kurang jelas', 'salah'];
const el = (id) => document.getElementById(id);
const synth = window.speechSynthesis;
let voices = [];
const pilih = (nama) => '<select aria-label="' + nama + '">' + PILIHAN.map((p) => '<option value="' + p + '">' + (p || 'belum dinilai') + '</option>').join('') + '</select>';
el('daftar').innerHTML = KALIMAT.map((k, i) =>
  '<li data-i="' + i + '"><p class="teks"></p><p class="asal"></p>' +
  '<div class="nilai"><button type="button" data-putar>Putar dengan suara browser</button>' + pilih('Nilai suara browser, kalimat ' + (i + 1)) + '</div>' +
  '<div class="nilai" data-berkas hidden><audio controls preload="none"></audio>' + pilih('Nilai berkas WAV, kalimat ' + (i + 1)) + '</div>' +
  '<div class="nilai"><input type="text" placeholder="Catatan: bagian mana yang salah diucapkan" aria-label="Catatan kalimat ' + (i + 1) + '" /></div></li>').join('');
document.querySelectorAll('#daftar li').forEach((li, i) => {
  li.querySelector('.teks').textContent = KALIMAT[i].text;
  li.querySelector('.asal').textContent = KALIMAT[i].kategori + ' · ' + KALIMAT[i].wilayah + ', ' + KALIMAT[i].bahaya + ' · adegan ' + KALIMAT[i].adegan;
});
function isiSuara() {
  if (!synth) { el('jenis').textContent = 'Browser ini tidak punya sintesis suara.'; return; }
  const semua = el('semua').checked;
  voices = synth.getVoices().filter((v) => semua || /^(id|in)(-|_|$)/i.test(v.lang));
  const lama = el('suara').value;
  el('suara').innerHTML = voices.length ? voices.map((v, i) => '<option value="' + i + '">' + v.name.replace(/[<>&]/g, '') + ' (' + v.lang + ', ' + (v.localService ? 'terpasang di perangkat' : 'daring') + ')</option>').join('') : '<option value="">tidak ada suara bahasa Indonesia</option>';
  if (lama && voices[lama]) el('suara').value = lama;
  jenis();
}
function jenis() {
  const v = voices[el('suara').value];
  el('jenis').textContent = v ? (v.localService ? 'Disintesis di perangkat ini.' : 'Suara daring: kalimat dikirim ke penyedia browser.') : 'Tidak ada suara bahasa Indonesia di browser ini.';
}
if (synth) { synth.addEventListener('voiceschanged', isiSuara); }
isiSuara();
el('semua').addEventListener('change', isiSuara);
el('suara').addEventListener('change', jenis);
el('daftar').addEventListener('click', (event) => {
  const tombol = event.target.closest('[data-putar]');
  const v = voices[el('suara').value];
  if (!tombol || !synth || !v) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(KALIMAT[tombol.closest('li').dataset.i].text);
  u.voice = v; u.lang = v.lang || 'id-ID'; u.rate = 1;
  synth.speak(u);
});
// Berkas WAV dipasangkan dengan kalimat menurut urutan namanya (angka diurutkan sebagai angka).
el('wav').addEventListener('change', () => {
  const berkas = [...el('wav').files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  document.querySelectorAll('#daftar li').forEach((li, i) => {
    const kotak = li.querySelector('[data-berkas]');
    kotak.hidden = !berkas[i];
    if (berkas[i]) kotak.querySelector('audio').src = URL.createObjectURL(berkas[i]);
  });
});
el('unduh').addEventListener('click', () => {
  const v = voices[el('suara').value];
  const sel = (teks) => '"' + String(teks).replace(/"/g, '""') + '"';
  const baris = [['nomor', 'kategori', 'wilayah', 'bahaya', 'kalimat', 'suara_browser', 'jenis_suara', 'nilai_suara_browser', 'nilai_berkas_wav', 'catatan'].join(';')];
  document.querySelectorAll('#daftar li').forEach((li, i) => {
    const nilai = li.querySelectorAll('select');
    baris.push([i + 1, sel(KALIMAT[i].kategori), sel(KALIMAT[i].wilayah), KALIMAT[i].bahaya, sel(KALIMAT[i].text), sel(v ? v.name : ''), v ? (v.localService ? 'perangkat' : 'daring') : '', nilai[0].value, nilai[1].value, sel(li.querySelector('input[type="text"]').value)].join(';'));
  });
  const tautan = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['\\ufeff' + baris.join('\\r\\n')], { type: 'text/csv;charset=utf-8' })), download: 'uji-dengar-narasi.csv' });
  tautan.click();
});
</script>
</body>
</html>
`;

await mkdir(OUT, { recursive: true });
await writeFile(join(OUT, 'kalimat.txt'), `${picked.map((sentence) => sentence.text).join('\n')}\n`);
await writeFile(join(OUT, 'uji-dengar.html'), html);
for (const category of CATEGORIES) console.log(`  ${category.label}: ${picked.filter((sentence) => sentence.kategori === category.label).length} kalimat`);
console.log(`${picked.length} kalimat dari ${CASES.length} analisis ditulis ke ${OUT}`);
