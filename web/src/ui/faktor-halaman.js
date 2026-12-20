// Halaman "Seri faktor" pada infografis: lima parameter fisik (hujan, penutup lahan,
// geologi, tanah, lereng) yang dipotong di batas wilayah yang sama, lalu dibaca
// terhadap kelas bahaya longsor InaRISK. Urutannya mengikuti cara sebuah kajian
// disajikan: temuan, alur pengolahan, tabel skor rujukan beserta status padanannya,
// satu peta per parameter, irisan dengan kelas bahaya, dan penutup.
//
// Halaman hanya dibuat bila datanya ada (parameter yang sumbernya gagal tidak diberi
// halaman), jadi jumlah halaman mengikuti data. Tidak ada indeks berbobot di sini:
// tabel skor adalah transkripsi contoh rujukan, dan halaman skor menuliskan mengapa
// indeksnya belum dihitung. Angka dan kalimat berasal dari lib/faktor-wilayah.js, sama
// dengan panel dan cerita.
//
// Dipakai ui/infografis-wilayah.js, yang memberi halaman pertama (temuan utama) dan
// penggambar peta kelas InaRISK miliknya; modul ini hanya menyusun isi halaman
// ({ key, title, deck, body, uses, credit, flex }) dan tidak menyentuh dialognya.
import { count, headline, km2, pct } from '../lib/analisis-wilayah.js';
import { escapeHtml, formatDecimal, formatNumber } from '../lib/format.js';
import { fitProjection, pathOf, scaleBar } from '../lib/peta-cetak.js';
import {
  FLOW_STATE_LABEL,
  HAZARD_CLASSES,
  INDEX_STATUS,
  NO_DATA_COLOR,
  OVERLAY_CAVEAT,
  REFERENCE_FORMULA,
  REFERENCE_SCORES,
  SCORE_STATUS,
  WHY,
  factorOf,
  factorReading,
  factorShort,
  flowSteps,
  gridNote,
  hazardHigh,
  legendRows,
  overlayLines,
  paintFactor,
  qualityNotes,
  readyFactors,
  sourceLine,
  steepReading,
} from '../lib/faktor-wilayah.js';

// Gaya halaman ini (styles/faktor-halaman.css) dimuat lewat import dinamis, bukan
// import biasa: modul ini ikut diimpor uji Node (lewat ui/infografis-wilayah.js), dan
// Node tidak mengenal berkas CSS. Halaman baru boleh diukur setelah janji ini selesai;
// bila gayanya gagal dimuat, janji tetap selesai dan halamannya tampil seadanya.
export const factorStylesReady =
  typeof document === 'undefined'
    ? Promise.resolve()
    : import('../styles/faktor-halaman.css').then(
        () => undefined,
        () => undefined,
      );

// Lebar isi halaman seri (px lembar) dan urutan halaman peta.
const WIDE_W = 714;
const MAP_ORDER = ['hujan', 'lahan', 'geologi', 'tanah', 'lereng'];
const MAP_FLEX = { height: 452, min: 250 };
// Judul halaman peta: nama parameter seperti di data, dengan kata "Peta".
const MAP_TITLE = { hujan: 'Peta curah hujan', lahan: 'Peta penutup lahan', geologi: 'Peta geologi', tanah: 'Peta kelompok tanah', lereng: 'Peta kemiringan lereng' };
// Sebutan "kelas" tiap parameter di kalimat angka besar halaman petanya.
const TOP_NOUN = { hujan: 'kelas hujan', lahan: 'kategori penutup lahan', geologi: 'satuan geologi', tanah: 'kelompok tanah', lereng: 'kelas lereng' };
// Catatan sumber di halaman peta paling banyak sekian butir; selebihnya ada di halaman penutup.
const MAX_NOTES = 3;
// Data yang dipakai SIGAP untuk tiap baris tabel skor rujukan.
const SCORE_DATA = {
  hujan: 'Satu Peta: poligon kelas berselang 500 mm',
  geologi: 'Satu Peta: satuan peta geologi 1:100.000',
  tanah: 'SoilGrids: kelompok tanah WRB',
  lereng: 'SRTM: lereng dalam persen, lima kelas',
  lahan: 'Satu Peta: penutup lahan RBI',
};

// Bagian yang ada tidak ditulis 0% dan yang belum seluruhnya tidak ditulis 100%.
const share = (value, area = value) => pct(value, { some: area > 0, partial: true });
const signed = (value, digits) => formatDecimal(Math.abs(value), digits);
// Tanggal berkas faktor diolah (WIB), mis. "15 Desember 2026".
const processedOn = (data) => new Date(data.dibuat).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });

// Alamat layanan untuk daftar sumber: tanpa protokol, dan jalur panjang layanan peta
// dipendekkan ke nama layanan dan nomor lapisannya (alamat lengkapnya ada di dokumentasi).
const shortUrl = (url) =>
  String(url ?? '')
    .replace(/^https?:\/\//, '')
    .replace(/\/satupeta\/rest\/services\/PUBLIK\/([A-Z_]+)\/MapServer\/(\d+)$/, '/…/$1/MapServer/$2');

// Warna "tanpa data" seperti tampil di peta (abu-abu setengah tembus di atas putih).
const NO_DATA_SHOWN = (() => {
  const mix = (at) => Math.round(parseInt(NO_DATA_COLOR.slice(at, at + 2), 16) * 0.47 + 255 * 0.53);
  return `rgb(${mix(1)} ${mix(3)} ${mix(5)})`;
})();
const swatch = (row) => `<i class="fks-swatch${row.empty ? ' fks-swatch--empty' : ''}" style="background:${row.empty ? NO_DATA_SHOWN : row.color}"></i>`;

const heroHtml = (value, finding, detail = '') => `
  <div class="aw-sheet__hero">
    ${value ? `<p class="aw-sheet__value">${escapeHtml(value)}</p>` : ''}
    <div>
      <p class="aw-sheet__finding">${escapeHtml(finding)}</p>
      ${detail ? `<p class="aw-sheet__detail">${escapeHtml(detail)}</p>` : ''}
    </div>
  </div>`;
const listHtml = (items, tag = 'ul') => `<${tag} class="aw-sheet__list">${items.map((item) => `<li>${item}</li>`).join('')}</${tag}>`;

// ---------- Peta satu parameter ----------
// Grid parameter digambar ke kanvas (satu sel satu piksel), disematkan sebagai gambar
// di dalam SVG, dan diletakkan dengan proyeksi yang sama dengan peta kelas di lembar
// lain. Di lintang Indonesia selisih grid derajat terhadap Web Mercator pada satu
// wilayah jauh di bawah satu piksel lembar. Garis batas digambar di atasnya dari
// geometri yang dipakai untuk memotong.
function factorMapSvg(data, factor, { width = WIDE_W, height = MAP_FLEX.height, pad = 18, rows = legendRows(factor) } = {}) {
  const { grid } = data;
  const box = [grid.barat, grid.selatan, grid.timur, grid.utara];
  const projection = fitProjection(box, width, height, pad);
  const { project } = projection;
  const [x0, y0] = project([grid.barat, grid.utara]);
  const [x1, y1] = project([grid.timur, grid.selatan]);
  const boundary = pathOf(data.batas.geometri, project);
  const image = paintFactor(data, factor, { rows }).toDataURL('image/png');
  const bar = scaleBar(projection, (grid.selatan + grid.utara) / 2, width);
  const half = bar.px / 2;
  return `
    <svg class="aw-sheet__map" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img"
         aria-label="${escapeHtml(`${MAP_TITLE[factor.id]} ${data.nama}, dipotong di batas wilayah`)}">
      <rect width="${width}" height="${height}" fill="#eef0f3"/>
      <path d="${boundary}" fill="#ffffff" fill-rule="evenodd"/>
      <image href="${image}" x="${x0.toFixed(2)}" y="${y0.toFixed(2)}" width="${(x1 - x0).toFixed(2)}" height="${(y1 - y0).toFixed(2)}" preserveAspectRatio="none" style="image-rendering:pixelated"/>
      <path d="${boundary}" fill="none" stroke="#17191d" stroke-width="1.3" stroke-linejoin="round" fill-rule="evenodd"/>
      <g class="aw-sheet__scale" transform="translate(16,${height - 16})">
        <rect x="-5" y="-17" width="${(bar.px + 42).toFixed(1)}" height="25" rx="4" fill="#ffffff" fill-opacity="0.88"/>
        <rect x="0" y="-3" width="${half.toFixed(1)}" height="4" fill="#17191d"/>
        <rect x="${half.toFixed(1)}" y="-3" width="${half.toFixed(1)}" height="4" fill="#ffffff" stroke="#17191d" stroke-width="0.8"/>
        <text x="0" y="-7" font-size="9">0</text>
        <text x="${bar.px.toFixed(1)}" y="-7" font-size="9" text-anchor="middle">${formatDecimal(bar.km, 1)} km</text>
      </g>
      <g transform="translate(${width - 26},16)">
        <rect x="-11" y="-8" width="22" height="42" rx="4" fill="#ffffff" fill-opacity="0.88"/>
        <path d="M0,-2 6,16 0,12.5 -6,16z" fill="#17191d"/>
        <text x="0" y="29" font-size="10" font-weight="700" text-anchor="middle">U</text>
      </g>
    </svg>`;
}

// Legenda sebagai tabel: warna, kelas, luas, dan bagiannya dari luas wilayah di grid.
function legendTable(data, factor, rows) {
  const unit = factor.id === 'geologi' ? 'Satuan (simbol · nama di layanan)' : 'Kelas';
  return `
    <table class="aw-table fks-legend">
      <thead><tr><th scope="col">${unit}</th><th scope="col" class="is-num">km²</th><th scope="col" class="is-num">% wilayah</th></tr></thead>
      <tbody>
        ${rows.map((row) => `<tr><th scope="row">${swatch(row)}<span>${escapeHtml(row.label)}</span></th><td class="is-num">${km2(row.km2)}</td><td class="is-num">${share(row.pct, row.km2)}</td></tr>`).join('')}
        <tr class="fks-total"><th scope="row">Luas wilayah pada grid</th><td class="is-num">${km2(data.grid.luas_grid_km2)}</td><td class="is-num">100</td></tr>
      </tbody>
    </table>`;
}

// Satu halaman peta parameter. inset = peta letak di provinsi (boleh kosong).
function pageFactor(data, factor, inset) {
  const rows = legendRows(factor);
  const reading = factorReading(data, factor);
  const top = reading.top;
  const notes = qualityNotes(data, factor).slice(0, MAX_NOTES);
  // Nama satuan geologi berasal dari atribut layanan; kalimat utamanya menyebut itu.
  const named = factor.id === 'geologi' ? `${top.label} (nama menurut atribut layanan)` : top.label;
  const own = rows.filter((row) => !row.other && !row.empty).length;
  const extra = factor.kelas.length > own ? `<p class="aw-sheet__fine">Tabel memuat ${own} kategori terluas dari ${count(factor.kelas.length)}; sisanya digabung dan digambar dengan satu warna.</p>` : '';
  return {
    key: `faktor-${factor.id}`,
    title: MAP_TITLE[factor.id],
    deck: `${data.nama} · dipotong di batas wilayah · grid analisis ${gridNote(data)}`,
    body: `
      ${heroHtml(`${share(top.pct, top.km2)}%`, `wilayah ${data.nama} berada di ${TOP_NOUN[factor.id]} terluasnya: ${named}.`, `${km2(top.km2)} km² dari ${km2(data.grid.luas_grid_km2)} km². Persen di halaman ini adalah bagian dari luas wilayah pada grid analisis.`)}
      <div class="aw-sheet__mapbox aw-page__map">${factorMapSvg(data, factor, { rows })}${inset}</div>
      <p class="aw-sheet__legend"><span><i class="aw-page__edge"></i>Batas wilayah kajian</span><span>Warna kelas ada di tabel di bawah</span><span>Proyeksi Web Mercator</span></p>
      <div class="aw-page__cols fks-cols">
        <section>
          <h2>Luas tiap kelas <small>taksiran dari grid analisis</small></h2>
          ${legendTable(data, factor, rows)}
          ${extra}
        </section>
        <section class="fks-read">
          <h2>Yang terbaca</h2>
          ${reading.lines.map((line) => `<p class="aw-page__text">${escapeHtml(line)}</p>`).join('')}
          <h2>Mengapa parameter ini dipelajari</h2>
          <p class="aw-page__text">${escapeHtml(WHY[factor.id])}</p>
          ${notes.length ? `<h2>Catatan sumber</h2>${listHtml(notes.map(escapeHtml))}` : ''}
        </section>
      </div>`,
    uses: [],
    credit: `${sourceLine(factor)}. Dipotong dan dihitung SIGAP pada batas wilayah yang sama dengan Analisis Wilayah.`,
    flex: MAP_FLEX,
  };
}

// ---------- Alur pengolahan ----------
// Tanda keadaan tiap tahap: lingkaran penuh, setengah, atau kosong bergaris putus,
// selalu bersama tulisannya (tidak bergantung pada warna).
const STATE_ICON = {
  selesai: '<svg viewBox="0 0 14 14" width="12" height="12" aria-hidden="true"><circle cx="7" cy="7" r="6" fill="#17191d"/><path d="M4 7.2 6.2 9.4 10.2 5" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  sebagian: '<svg viewBox="0 0 14 14" width="12" height="12" aria-hidden="true"><circle cx="7" cy="7" r="5.3" fill="#ffffff" stroke="#17191d" stroke-width="1.4"/><path d="M7 1.7a5.3 5.3 0 0 0 0 10.6z" fill="#17191d"/></svg>',
  belum: '<svg viewBox="0 0 14 14" width="12" height="12" aria-hidden="true"><circle cx="7" cy="7" r="5.3" fill="#ffffff" stroke="#626873" stroke-width="1.4" stroke-dasharray="2.2 2"/></svg>',
};
const stateHtml = (state) => `<span class="fks-state fks-state--${state}">${STATE_ICON[state]}${FLOW_STATE_LABEL[state]}</span>`;

function pageFlow(data) {
  const steps = flowSteps(data);
  // next = nomor tahap yang menyambung di kolom kanan (hanya untuk kolom kiri).
  const column = (part, next = null) => `
    <div class="fks-flow__part">
    <ol class="fks-flow__col${next ? ' fks-flow__col--more' : ''}" start="${part[0].no}">
      ${part
        .map(
          (step) => `
        <li class="fks-step fks-step--${step.state}" data-step="${step.no}" data-state="${step.state}">
          <span class="fks-step__no" aria-hidden="true">${step.no}</span>
          <div class="fks-step__body">
            <p class="fks-step__head"><strong>${escapeHtml(step.title)}</strong>${stateHtml(step.state)}</p>
            <p class="fks-step__text">${escapeHtml(step.text)}</p>
          </div>
        </li>`,
        )
        .join('')}
    </ol>
    ${next ? `<p class="fks-flow__next"><svg viewBox="0 0 16 12" width="16" height="12" aria-hidden="true"><path d="M1 6h12M9 2l4.5 4L9 10" fill="none" stroke="#17191d" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>Lanjut ke tahap ${next} di kolom kanan</p>` : ''}
    </div>`;
  const done = steps.filter((step) => step.state === 'selesai').length;
  const partial = steps.filter((step) => step.state === 'sebagian').length;
  const ready = readyFactors(data);
  const { grid, batas } = data;
  return {
    key: 'alur',
    title: 'Alur pengolahan data spasial',
    deck: 'Dari data sumber sampai tafsir: delapan tahap, dan mana yang benar-benar dikerjakan',
    body: `
      <p class="aw-page__lead">Semua peta di seri ini memakai <strong>satu batas kajian</strong> dan <strong>satu grid analisis</strong>. ${count(done)} dari 8 tahap dikerjakan penuh${partial ? `, ${count(partial)} sebagian` : ''}; tahap yang belum dikerjakan ditulis apa adanya.</p>
      <div class="fks-flow" role="group" aria-label="Delapan tahap pengolahan, dibaca dari kolom kiri ke kolom kanan">
        ${column(steps.slice(0, 4), 5)}
        ${column(steps.slice(4))}
      </div>
      <p class="aw-sheet__legend fks-key">${['selesai', 'sebagian', 'belum'].map((state) => `<span>${stateHtml(state)}</span>`).join('')}<span>Keadaan tiap tahap dibaca dari data wilayah ini</span></p>
      <div class="aw-sheet__row aw-sheet__row--two">
        <section>
          <h2>Batas kajian dan grid</h2>
          <table class="aw-table">
            <tbody>
              <tr><th scope="row">Luas geodesik batas</th><td class="is-num">${km2(batas.luas_geodesik_km2)} km²</td></tr>
              <tr><th scope="row">Luas seluruh sel di dalam batas</th><td class="is-num">${km2(grid.luas_grid_km2)} km²</td></tr>
              <tr><th scope="row">Selisih keduanya</th><td class="is-num">${signed(grid.selisih_persen, 3)}%</td></tr>
              <tr><th scope="row">Ukuran sel</th><td class="is-num">${escapeHtml(gridNote(data).replace(/^sel /, ''))}</td></tr>
              <tr><th scope="row">Sel di dalam batas</th><td class="is-num">${formatNumber(grid.sel_dalam)}</td></tr>
              <tr><th scope="row">Bagian batas (poligon)</th><td class="is-num">${count(batas.bagian)}</td></tr>
            </tbody>
          </table>
        </section>
        <section>
          <h2>Data yang masuk</h2>
          ${listHtml([
            ...ready.map((factor) => `<strong>${escapeHtml(factor.nama)}.</strong> ${escapeHtml(sourceLine(factor))}`),
            ...data.faktor.filter((factor) => factor.status !== 'ok').map((factor) => `<strong>${escapeHtml(factor.nama)}.</strong> Tidak berhasil diambil saat diolah, jadi tidak punya halaman peta.`),
            '<strong>Kelas bahaya longsor.</strong> InaRISK (BNPB), raster ±550 m yang tersimpan di SIGAP',
          ])}
        </section>
      </div>`,
    uses: ['batas'],
    credit: `Data faktor diolah ${processedOn(data)} dengan skrip olah faktor SIGAP.`,
  };
}

// ---------- Tabel skor rujukan ----------
function pageScores(data) {
  const rows = REFERENCE_SCORES.map((ref) => {
    const status = SCORE_STATUS[ref.id];
    const factor = factorOf(data, ref.id);
    const have = factor?.status === 'ok' ? SCORE_DATA[ref.id] : 'Tidak berhasil diambil untuk wilayah ini';
    return `
      <tr data-score="${ref.id}" data-status="${status.status}">
        <th scope="row"><strong>${escapeHtml(ref.nama)}</strong><span class="fks-score__weight">bobot ${ref.bobot}%</span></th>
        <td><ul class="fks-score__classes">${ref.kelas.map(([label, score]) => `<li><span>${escapeHtml(label)}</span><b>${score}</b></li>`).join('')}</ul></td>
        <td>${escapeHtml(have)}</td>
        <td><span class="fks-status fks-status--${status.status}">${STATE_ICON[{ cocok: 'selesai', bersyarat: 'sebagian', belum: 'belum' }[status.status]]}${escapeHtml(status.label)}</span><p>${escapeHtml(status.note)}</p></td>
      </tr>`;
  }).join('');
  return {
    key: 'skor',
    title: 'Parameter, skor, dan bobot rujukan',
    deck: 'Transkripsi tabel pada contoh rujukan, dan status padanannya dengan data yang tersedia',
    body: `
      <p class="aw-page__lead">Tabel ini <strong>ditranskripsi dari contoh infografis rujukan</strong>. Ini bukan metode SIGAP, dan sumber ilmiah bobotnya belum teridentifikasi. Kolom kanan menulis apakah data yang tersedia bisa diberi skor itu tanpa menebak.</p>
      <table class="aw-table fks-score">
        <thead><tr><th scope="col">Parameter</th><th scope="col">Kelas pada rujukan dan skornya</th><th scope="col">Data di SIGAP</th><th scope="col">Status padanan</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="aw-sheet__row aw-sheet__row--two">
        <section>
          <h2>Rumus pada rujukan</h2>
          <p class="fks-formula">${escapeHtml(REFERENCE_FORMULA)}</p>
          <p class="aw-sheet__fine">SH skor hujan, SG skor geologi (tipe batuan), ST skor tanah, SL skor lereng, SPL skor penggunaan lahan. Skor batuan berentang 1–3, parameter lain 1–5; rujukan tidak menyebut apakah skor disetarakan dulu.</p>
        </section>
        <section>
          <h2>Mengapa indeks berbobot belum dihitung</h2>
          <p class="aw-page__text">${escapeHtml(INDEX_STATUS)}</p>
          <p class="aw-sheet__fine">Yang dikerjakan sebagai gantinya: tiap parameter dipetakan apa adanya dan ditabulasi silang dengan kelas bahaya InaRISK (halaman irisan). Area tanpa data tidak pernah diberi skor nol.</p>
        </section>
      </div>`,
    uses: [],
    credit: 'Tabel skor: transkripsi contoh rujukan yang diberikan sebagai arah penyajian; tidak diatribusikan ke lembaga atau jurnal mana pun.',
  };
}

// ---------- Irisan dengan kelas bahaya ----------
function pageOverlay(data, summary, hazardMap) {
  const high = hazardHigh(data);
  const steep = steepReading(data);
  const slope = factorOf(data, 'lereng');
  const ready = readyFactors(data);
  const hasHigh = high?.km2 > 0;
  // Luas tiap kelas bahaya pada grid analisis, urut tinggi, sedang, rendah, tanpa kelas.
  const totals = data.bahaya.kelas.longsor;
  const hero = hasHigh && steep?.ofHigh != null
    ? heroHtml(`${share(steep.ofHigh, steep.inHigh)}%`, 'luas kelas bahaya longsor tinggi InaRISK berada pada lereng di atas 30%.', `${km2(steep.inHigh)} km² dari ${km2(steep.highKm2)} km² kelas tinggi di ${data.nama}. Penyebutnya luas kelas tinggi, bukan luas wilayah.`)
    : heroHtml('', hasHigh ? `Kelas bahaya longsor tinggi InaRISK di ${data.nama}: ${km2(high.km2)} km².` : `${data.nama} tidak punya sel kelas bahaya longsor tinggi InaRISK pada grid ini.`, 'Tabel di bawah tetap memuat kelas lain.');
  const tops = ready
    .map((factor) => ({ factor, reading: factorReading(data, factor) }))
    .filter(({ reading }) => reading?.highTop?.cross[0] > 0)
    .map(
      ({ factor, reading }) => `
      <tr data-top="${factor.id}">
        <th scope="row">${escapeHtml(factorShort(factor.id))}</th>
        <td>${escapeHtml(reading.highTop.label)}</td>
        <td class="is-num">${km2(reading.highTop.cross[0])}</td>
        <td class="is-num">${share((100 * reading.highTop.cross[0]) / high.km2, reading.highTop.cross[0])}</td>
        <td class="is-num">${share(reading.highTop.pct, reading.highTop.km2)}</td>
      </tr>`,
    )
    .join('');
  const matrix = slope
    ? `
      <table class="aw-table fks-matrix">
        <caption>Luas dalam km². Kolom ketiga adalah bagian dari luas kelas tinggi.</caption>
        <thead><tr><th scope="col">Lereng</th><th scope="col" class="is-num">Tinggi</th><th scope="col" class="is-num">% kelas tinggi</th>${HAZARD_CLASSES.slice(1).map((k) => `<th scope="col" class="is-num">${escapeHtml(k.label)}</th>`).join('')}<th scope="col" class="is-num">Jumlah</th></tr></thead>
        <tbody>
          ${legendRows(slope)
            .map((row) => `<tr><th scope="row">${swatch(row)}<span>${escapeHtml(row.label)}</span></th><td class="is-num">${km2(row.cross[0])}</td><td class="is-num">${hasHigh ? share((100 * row.cross[0]) / high.km2, row.cross[0]) : '–'}</td>${row.cross.slice(1).map((value) => `<td class="is-num">${km2(value)}</td>`).join('')}<td class="is-num">${km2(row.km2)}</td></tr>`)
            .join('')}
          <tr class="fks-total"><th scope="row">Jumlah</th><td class="is-num">${km2(totals[0].km2)}</td><td class="is-num">${hasHigh ? '100' : '–'}</td>${totals.slice(1).map((k) => `<td class="is-num">${km2(k.km2)}</td>`).join('')}<td class="is-num">${km2(data.grid.luas_grid_km2)}</td></tr>
        </tbody>
      </table>`
    : '';
  const map = hazardMap
    ? `<figure class="aw-page__fig">
         <div class="aw-sheet__mapbox">${hazardMap({ width: 330, height: 204, pad: 12, solid: ['tinggi'], records: false, point: false, label: `Peta bahaya longsor InaRISK BNPB ${data.nama}, kelas tinggi ditegaskan` })}</div>
         <figcaption>Peta Bahaya Longsor InaRISK BNPB: kelas tinggi penuh, kelas lain dipudarkan. Data resmi ini tidak diubah; parameter hanya dibandingkan dengannya.</figcaption>
       </figure>`
    : '<div class="aw-sheet__mapbox aw-sheet__mapbox--empty fks-emptymap"><p>Poligon kelas untuk peta gagal dimuat, jadi peta kelas tidak digambar. Angka di halaman ini tetap berlaku.</p></div>';
  return {
    key: 'irisan',
    title: 'Faktor terhadap kelas bahaya InaRISK',
    deck: 'Peta Bahaya Longsor InaRISK BNPB, ditabulasi silang dengan parameter pada grid yang sama',
    body: `
      ${hero}
      <div class="aw-page__cols aw-page__cols--fig">
        ${map}
        <section class="fks-read">
          <h2>Kelas bahaya longsor InaRISK pada grid ini</h2>
          <table class="aw-table fks-hazard">
            <thead><tr><th scope="col">Kelas</th><th scope="col" class="is-num">km²</th><th scope="col" class="is-num">% wilayah</th></tr></thead>
            <tbody>${totals.map((k, n) => `<tr><th scope="row">${escapeHtml(HAZARD_CLASSES[n].label)}</th><td class="is-num">${km2(k.km2)}</td><td class="is-num">${share(k.persen, k.km2)}</td></tr>`).join('')}</tbody>
          </table>
          <h2>Yang terbaca dari irisan</h2>
          ${listHtml(overlayLines(data).slice(0, 2).map(escapeHtml))}
          <p class="aw-sheet__fine">${escapeHtml(OVERLAY_CAVEAT)}</p>
        </section>
      </div>
      ${tops ? `
      <section>
        <h2>Kelas terluas tiap parameter di dalam kelas bahaya tinggi</h2>
        <table class="aw-table fks-top">
          <thead><tr><th scope="col">Parameter</th><th scope="col">Kelas terluas di kelas tinggi</th><th scope="col" class="is-num">km²</th><th scope="col" class="is-num">% kelas tinggi</th><th scope="col" class="is-num">% wilayah</th></tr></thead>
          <tbody>${tops}</tbody>
        </table>
        <p class="aw-sheet__fine">"% kelas tinggi" = luas kelas itu di dalam kelas bahaya tinggi dibagi luas kelas tinggi (${km2(high.km2)} km²). "% wilayah" = bagiannya dari seluruh wilayah, sebagai pembanding.</p>
      </section>` : ''}
      ${matrix ? `<section><h2>Lereng terhadap kelas bahaya longsor InaRISK</h2>${matrix}</section>` : ''}`,
    uses: ['inarisk', 'batas'],
    credit: `Tabulasi silang dihitung SIGAP pada grid analisis: tiap sel analisis mengambil kelas sel raster InaRISK (±${summary.bahaya.resolusi_m ?? 550} m) yang memuat pusatnya. Tidak ada indeks berbobot di halaman ini.`,
  };
}

// ---------- Penutup ----------
function pageClosing(data, summary) {
  const ready = readyFactors(data);
  const slope = factorOf(data, 'lereng');
  const { grid, batas } = data;
  const conclusions = [
    (() => {
      const h = headline(summary);
      return escapeHtml(h.value ? `${h.value} ${h.text}` : h.text);
    })(),
    ...ready.map((factor) => {
      const reading = factorReading(data, factor);
      // Nama satuan geologi berasal dari atribut layanan; kesimpulan menyebut itu.
      return escapeHtml(factor.id === 'geologi' ? reading.lines[0].replace(reading.top.label, `${reading.top.label} (nama menurut atribut layanan)`) : reading.lines[0]);
    }),
    ...overlayLines(data).slice(0, 1).map(escapeHtml),
  ];
  const uses = [
    'Menunjukkan bagian wilayah yang layak diperiksa lebih dekat, misalnya tempat kelas bahaya tinggi bertemu lereng curam.',
    'Menjadi bahan awal untuk diskusi tata ruang, penyuluhan, atau rencana survei lapangan. Ia bukan pengganti kajian itu dan bukan prakiraan kejadian.',
    'Memperlihatkan data terbuka apa yang sudah ada untuk wilayah ini, dan apa yang masih harus dilengkapi sebelum sebuah indeks kerawanan bisa disusun.',
  ];
  const method = [
    `<strong>Batas.</strong> ${escapeHtml(batas.sumber)}: ${count(batas.bagian)} poligon, ${formatNumber(batas.titik)} titik, luas geodesik ${km2(batas.luas_geodesik_km2)} km².`,
    `<strong>Grid.</strong> ${formatNumber(grid.lebar)} × ${formatNumber(grid.tinggi)} sel (${escapeHtml(gridNote(data))}), ${formatNumber(grid.sel_dalam)} di dalam batas. Sebuah sel masuk wilayah bila titik pusatnya di dalam poligon, termasuk pulau terpisah dan lubang.`,
    `<strong>Luas.</strong> Luas tiap sel dihitung di elipsoid WGS84 menurut lintangnya; luas kelas adalah jumlah luas selnya, jadi ia taksiran dari grid. Jumlah seluruh sel berselisih ${signed(grid.selisih_persen, 3)}% dari luas geodesik batas.`,
    '<strong>Pemotongan.</strong> Poligon sumber diisikan ke grid; raster kategori (tanah, kelas InaRISK) diambil dengan tetangga terdekat, tidak dirata-ratakan. Kotak pembatas hanya dipakai untuk mengambil data.',
    slope ? `<strong>Lereng.</strong> Metode Horn pada elevasi piksel ±${Math.round(slope.catatan_olah?.piksel_m ?? 38)} m, dalam persen (100 × beda tinggi ÷ jarak mendatar). Kelas: &lt; 8; 8 sampai &lt; 15; 15 sampai &lt; 30; 30 sampai 45; &gt; 45. Nilai tepat di batas masuk kelas yang lebih curam, kecuali 45% yang masuk kelas 30–45%.` : '',
    '<strong>Irisan.</strong> Luas tiap kelas parameter di dalam tiap kelas bahaya longsor InaRISK pada grid yang sama.',
  ].filter(Boolean);
  const limits = [
    factorOf(data, 'hujan')?.status === 'ok' ? 'Kelas hujan Satu Peta tidak menyebut periode pengamatannya. Jangan dibaca sebagai hujan tahunan atau prakiraan.' : '',
    factorOf(data, 'geologi')?.status === 'ok' ? 'Nama satuan geologi mengikuti atribut layanan dan tidak selalu sesuai geologi setempat; simbol satuannya lebih bisa dipegang.' : '',
    factorOf(data, 'tanah')?.status === 'ok' ? 'Kelompok tanah adalah hasil pemodelan global (±230 m), bukan peta tanah survei, dan tidak dipadankan dengan nama tanah Indonesia.' : '',
    factorOf(data, 'lahan')?.status === 'ok' ? 'Penutup lahan bukan penggunaan lahan, dan tahun pengamatannya tidak tercantum di layanan.' : '',
    slope ? 'Lereng bergantung pada resolusi elevasinya; SRTM adalah model permukaan, jadi bangunan dan tajuk pohon ikut terukur.' : '',
    `Batas wilayah di SIGAP adalah geometri yang disederhanakan (${formatNumber(batas.titik)} titik), jadi luas di sini bisa berbeda dari angka resmi.`,
    escapeHtml(OVERLAY_CAVEAT),
    'Seri ini tidak memuat indeks berbobot dan tidak mengganti peta bahaya InaRISK, indikasi SIGAP, maupun peringatan resmi.',
  ].filter(Boolean);
  const sources = [
    ...ready.map((factor) => `<li data-source="${factor.id}"><strong>${escapeHtml(factor.nama)}.</strong> ${escapeHtml(sourceLine(factor))}. <span class="aw-page__url">${escapeHtml(shortUrl(factor.sumber?.layanan))}</span></li>`),
    '<li data-source="inarisk"><strong>Kelas bahaya longsor.</strong> InaRISK, Badan Nasional Penanggulangan Bencana, raster ±550 m yang tersimpan di SIGAP. <span class="aw-page__url">inarisk.bnpb.go.id</span></li>',
  ].join('');
  return {
    key: 'simpulan',
    title: 'Kesimpulan, sumber, dan batas tafsir',
    deck: `Apa yang terbaca untuk ${data.nama}, dari mana datanya, dan apa yang tidak bisa disimpulkan`,
    body: `
      <div class="aw-page__cols fks-close">
        <div class="aw-page__stack">
          <section><h2>Kesimpulan dari angka wilayah ini</h2>${listHtml(conclusions)}</section>
          <section><h2>Kegunaan</h2>${listHtml(uses.map(escapeHtml))}</section>
        </div>
        <div class="aw-page__stack">
          <section><h2>Metode</h2>${listHtml(method, 'ol')}</section>
          <section><h2>Batas tafsir</h2>${listHtml(limits)}</section>
        </div>
      </div>
      <section><h2>Sumber data seri ini</h2><ul class="aw-notes aw-page__sources fks-sources">${sources}</ul></section>
      <p class="aw-sheet__fine">Data faktor diolah ${escapeHtml(processedOn(data))}. Kalimat di seri ini disusun otomatis dari angka wilayah ini: deskriptif, tidak menyatakan sebab.</p>`,
    uses: [],
    credit: 'Lihat daftar sumber di halaman ini.',
  };
}

// Halaman seri faktor untuk satu potret. first = halaman temuan utama milik seri biasa;
// hazardMap(options) = penggambar peta kelas InaRISK (null bila poligonnya tidak ada);
// inset = peta letak di provinsi. Mengembalikan [] bila tidak ada parameter yang siap.
export function factorPages(snap, { first = null, hazardMap = null, inset = '' } = {}) {
  const data = snap.faktor;
  if (!data || !readyFactors(data).length) return [];
  const maps = MAP_ORDER.map((id) => factorOf(data, id))
    .filter((factor) => factor?.status === 'ok' && factor.kelas?.length)
    .map((factor) => pageFactor(data, factor, inset));
  return [first, pageFlow(data), pageScores(data), ...maps, pageOverlay(data, snap.summary, hazardMap), pageClosing(data, snap.summary)].filter(Boolean);
}
