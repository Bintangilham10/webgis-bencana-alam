// Infografis satu halaman A4 potret untuk satu analisis wilayah. Petanya digambar
// sendiri sebagai SVG dari poligon yang sama dengan peta layar (batas dan kelas yang
// sudah dipotong server), jadi tidak bergantung pada ubin peta dasar pihak lain dan
// tidak pernah tercetak kosong. Dimuat hanya saat tombol Infografis ditekan.
//
// Lembar tampil dulu sebagai pratinjau di dialog; "Cetak atau simpan PDF" memakai
// dialog cetak browser. Selama pratinjau terbuka, salinan lembar ada di #aw-print dan
// aturan @media print (styles/analisis-wilayah.css) hanya mencetak salinan itu.
import {
  classRows,
  classSwatch,
  count,
  ensurePatterns,
  hazardNoun,
  headline,
  indicationPeriod,
  km2,
  levelStyle,
  patternId,
  pct,
  shortDate,
} from '../lib/analisis-wilayah.js';
import { escapeHtml, formatDay, formatDayClock, formatDecimal } from '../lib/format.js';
import { icons } from '../lib/icons.js';
import { landslideAgeColor, pillStyle } from '../lib/symbology.js';
import { columnsHtml } from './analisis-wilayah.js';

// Ukuran lembar A4 pada 96 dpi (210 × 297 mm) dan peta utamanya.
const SHEET_W = 794;
const SHEET_H = 1123;
const MAP_W = 420;
const MAP_H = 388;
const INSET = 104;
const EARTH_RADIUS_M = 6_378_137;
const D2R = Math.PI / 180;
const NICE_KM = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500];

const mercator = ([lon, lat]) => [lon * D2R, Math.log(Math.tan(Math.PI / 4 + (lat * D2R) / 2))];

// Proyeksi Web Mercator yang memuat kotak [barat, selatan, timur, utara] ke bidang gambar.
function fitProjection([west, south, east, north], width, height, pad) {
  const [x0, y0] = mercator([west, south]);
  const [x1, y1] = mercator([east, north]);
  const scale = Math.min((width - 2 * pad) / Math.max(x1 - x0, 1e-9), (height - 2 * pad) / Math.max(y1 - y0, 1e-9));
  const ox = (width - (x1 - x0) * scale) / 2 - x0 * scale;
  const oy = (height + (y1 - y0) * scale) / 2 + y0 * scale;
  return {
    scale,
    project(coordinate) {
      const [x, y] = mercator(coordinate);
      return [x * scale + ox, oy - y * scale];
    },
  };
}

// Poligon → atribut d. Titik dibulatkan 0,1 px dan titik kembar berurutan dibuang,
// supaya wilayah bergaris pantai rumit tidak menghasilkan jalur berukuran megabita.
function pathOf(geometry, project) {
  if (!geometry) return '';
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  let d = '';
  for (const polygon of polygons) {
    for (const ring of polygon) {
      let last = null;
      let part = '';
      let points = 0;
      for (const coordinate of ring) {
        const [x, y] = project(coordinate);
        const key = `${x.toFixed(1)},${y.toFixed(1)}`;
        if (key === last) continue;
        part += `${points ? 'L' : 'M'}${key}`;
        last = key;
        points++;
      }
      if (points >= 3) d += `${part}Z`;
    }
  }
  return d;
}

// Skala batang: panjang bulat yang mendekati seperempat lebar peta, pada lintang tengah.
function scaleBar(projection, latitude, width) {
  const metersPerPx = (EARTH_RADIUS_M * Math.cos(latitude * D2R)) / projection.scale;
  const target = (metersPerPx * width) / 4 / 1000;
  const km = NICE_KM.reduce((best, step) => (Math.abs(Math.log(step / target)) < Math.abs(Math.log(best / target)) ? step : best));
  return { km, px: (km * 1000) / metersPerPx };
}

function mapSvg(mapData, summary) {
  const [west, south, east, north] = summary.wilayah.bbox;
  const projection = fitProjection([west, south, east, north], MAP_W, MAP_H, 18);
  const { project } = projection;
  const boundary = pathOf(mapData.batas.geometry, project);
  const classes = mapData.kelas.features
    .map((f) => `<path d="${pathOf(f.geometry, project)}" fill="url(#${patternId(f.properties.kelas)})" fill-rule="evenodd"/>`)
    .join('');
  const records = mapData.catatan.features
    .map((f) => {
      const [x, y] = project(f.geometry.coordinates);
      const color = landslideAgeColor(Number(f.properties.tanggal?.slice(0, 4) ?? 0));
      return `<path d="M${x.toFixed(1)},${(y - 6).toFixed(1)}l5.7,10.2h-11.4z" fill="${color}" stroke="#fff" stroke-width="1.1" stroke-linejoin="round"/>`;
    })
    .join('');
  const point = summary.indikasi.status === 'ada' ? summary.indikasi.titik : null;
  const deciding = point
    ? (() => {
        const [x, y] = project([point.lon, point.lat]);
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5" fill="#1f5fd1" stroke="#fff" stroke-width="2"/>`;
      })()
    : '';
  const bar = scaleBar(projection, (south + north) / 2, MAP_W);
  const barX = 16;
  const barY = MAP_H - 16;
  const half = bar.px / 2;
  return `
    <svg class="aw-sheet__map" viewBox="0 0 ${MAP_W} ${MAP_H}" width="${MAP_W}" height="${MAP_H}" role="img"
         aria-label="Peta kelas bahaya ${escapeHtml(hazardNoun(summary.bahaya.id))} ${escapeHtml(summary.wilayah.nama)}">
      <rect width="${MAP_W}" height="${MAP_H}" fill="#eef0f3"/>
      <path d="${boundary}" fill="#ffffff" fill-rule="evenodd"/>
      ${classes}
      <path d="${boundary}" fill="none" stroke="#17191d" stroke-width="1.3" stroke-linejoin="round" fill-rule="evenodd"/>
      ${records}${deciding}
      <g class="aw-sheet__scale" transform="translate(${barX},${barY})">
        <rect x="-5" y="-17" width="${(bar.px + 42).toFixed(1)}" height="25" rx="4" fill="#ffffff" fill-opacity="0.88"/>
        <rect x="0" y="-3" width="${half.toFixed(1)}" height="4" fill="#17191d"/>
        <rect x="${half.toFixed(1)}" y="-3" width="${half.toFixed(1)}" height="4" fill="#ffffff" stroke="#17191d" stroke-width="0.8"/>
        <text x="0" y="-7" font-size="9">0</text>
        <text x="${bar.px.toFixed(1)}" y="-7" font-size="9" text-anchor="middle">${formatDecimal(bar.km, 1)} km</text>
      </g>
      <g transform="translate(${MAP_W - 26},16)">
        <rect x="-11" y="-8" width="22" height="42" rx="4" fill="#ffffff" fill-opacity="0.88"/>
        <path d="M0,-2 6,16 0,12.5 -6,16z" fill="#17191d"/>
        <text x="0" y="29" font-size="10" font-weight="700" text-anchor="middle">U</text>
      </g>
    </svg>`;
}

// Inset letak: garis besar provinsi, dengan wilayahnya diisi warna aksen.
function insetSvg(mapData) {
  const province = mapData.provinsi;
  if (!province?.geometry) return '';
  const { project } = fitProjection(province.properties.bbox, INSET, INSET, 6);
  const region = pathOf(mapData.batas.geometry, project);
  // Wilayah yang sangat kecil di provinsi besar tetap ditandai dengan satu titik.
  const [[lon, lat]] = [mapData.batas.geometry.type === 'Polygon' ? mapData.batas.geometry.coordinates[0][0] : mapData.batas.geometry.coordinates[0][0][0]];
  const [cx, cy] = project([lon, lat]);
  return `
    <figure class="aw-sheet__inset">
      <svg viewBox="0 0 ${INSET} ${INSET}" width="${INSET}" height="${INSET}" role="img" aria-label="Letak wilayah di ${escapeHtml(province.properties.nama)}">
        <rect width="${INSET}" height="${INSET}" fill="#ffffff"/>
        <path d="${pathOf(province.geometry, project)}" fill="#dfe2e7" stroke="#8b919b" stroke-width="0.6" fill-rule="evenodd"/>
        ${region ? `<path d="${region}" fill="#1f5fd1" fill-rule="evenodd"/>` : `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="2.5" fill="#1f5fd1"/>`}
      </svg>
      <figcaption>${escapeHtml(province.properties.nama)}</figcaption>
    </figure>`;
}

const BRAND = `
  <svg class="aw-sheet__mark" viewBox="0 0 64 64" width="26" height="26" aria-hidden="true">
    <path d="M37.6 18.5A6.6 6.6 0 1 0 32 28.6A14.4 14.4 0 1 1 19.79 49.63" fill="none" stroke="#1f5fd1" stroke-width="5" stroke-linecap="round"/>
    <path d="M44.21 14.37A14.4 14.4 0 1 0 32 36.4A6.6 6.6 0 1 1 26.4 45.5" fill="none" stroke="#1f5fd1" stroke-width="5" stroke-linecap="round"/>
    <circle cx="32" cy="22" r="2.8" fill="#f59e0b"/>
  </svg>`;

function classBlock(summary) {
  const rows = classRows(summary.bahaya);
  if (!rows) return `<p class="aw-sheet__muted">${escapeHtml(summary.bahaya.alasan ?? 'Kelas bahaya belum tersedia.')}</p>`;
  return `
    <div class="aw-split" role="img" aria-label="Bagian luas wilayah per kelas">
      ${rows
        .filter((row) => row.pct > 0)
        .map((row) => `<span class="aw-split__seg aw-split__seg--${row.id}" style="flex-grow:${row.pct};--c:${row.color}"></span>`)
        .join('')}
    </div>
    <table class="aw-table">
      <thead><tr><th scope="col">Kelas</th><th scope="col" class="is-num">km²</th><th scope="col" class="is-num">% wilayah</th></tr></thead>
      <tbody>
        ${rows.map((row) => `<tr><th scope="row">${classSwatch(row.id, 12)}${escapeHtml(row.label)}</th><td class="is-num">${km2(row.km2)}</td><td class="is-num">${pct(row.pct)}</td></tr>`).join('')}
        <tr><th scope="row">Luas wilayah</th><td class="is-num">${km2(summary.wilayah.luas_km2)}</td><td class="is-num">100</td></tr>
      </tbody>
    </table>`;
}

function indicationBlock(summary) {
  const { indikasi } = summary;
  if (indikasi.status !== 'ada') return `<p class="aw-sheet__muted">${escapeHtml(indikasi.alasan ?? 'Indikasi belum tersedia.')}</p>`;
  const style = levelStyle(indikasi.level);
  return `
    <p class="aw-sheet__level"><span class="level-pill" style="${pillStyle(style)}">${escapeHtml(style.label)}</span><span>${escapeHtml(indicationPeriod(indikasi))}</span></p>
    <table class="aw-table">
      <thead><tr><th scope="col">Hari</th><th scope="col" class="is-num">Hujan (mm)</th><th scope="col">Level</th></tr></thead>
      <tbody>
        ${indikasi.hari.map((d) => `<tr><th scope="row">${escapeHtml(formatDay(d.tanggal))}</th><td class="is-num">${d.hujan_mm == null ? '–' : formatDecimal(d.hujan_mm, 1)}</td><td>${escapeHtml(levelStyle(d.level).label)}</td></tr>`).join('')}
      </tbody>
    </table>
    <p class="aw-sheet__fine">Prakiraan hujan ECMWF di titik penentu tiap hari, bukan rerata wilayah. Dihitung ${escapeHtml(formatDayClock(indikasi.run.finished_at))}, aturan ${escapeHtml(indikasi.run.rules_version)}. Indikasi sistem, bukan peringatan resmi.</p>`;
}

function historyBlock(summary) {
  const { riwayat } = summary;
  if (riwayat.status === 'tanpa_inventaris') return `<p class="aw-sheet__muted">${escapeHtml(riwayat.alasan)}</p>`;
  if (riwayat.status === 'kosong') return '<p class="aw-sheet__muted">Arsip PVMBG yang tersedia tidak memuat catatan di dalam batas wilayah. Arsip hanya memuat kejadian yang dilaporkan dan diperiksa.</p>';
  const first = Number(riwayat.rentang.awal.slice(0, 4));
  const last = Number(riwayat.rentang.akhir.slice(0, 4));
  const perYear = new Map(riwayat.per_tahun.map((y) => [y.tahun, y.jumlah]));
  const years = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const values = years.map((y) => perYear.get(y) ?? 0);
  const k = riwayat.per_kelas;
  const chart =
    years.length > 1
      ? columnsHtml(values, {
          labels: years.map((y) => `'${String(y).slice(2)}`),
          tips: years.map((y, i) => `${y}: ${values[i]}`),
          ariaLabel: `Catatan longsor per tahun ${first} sampai ${last}`,
          every: years.length > 9 ? 3 : 1,
        })
      : '';
  return `
    <p class="aw-sheet__stat"><strong>${count(riwayat.jumlah)}</strong> catatan PVMBG, ${first === last ? first : `${first}–${last}`}</p>
    ${chart}
    <p class="aw-sheet__fine">Menurut kelas di titiknya: tinggi ${count(k.tinggi)}, sedang ${count(k.sedang)}, rendah ${count(k.rendah)}, tanpa nilai ${count(k.tanpa_nilai)}. Hanya kejadian yang dilaporkan dan diperiksa.</p>`;
}

function overlapBlock(overlap) {
  if (!overlap) return '<p class="aw-sheet__muted">Luas gabungan tidak tersedia.</p>';
  return `
    <p class="aw-sheet__stat"><strong>${pct(overlap.gabungan.persen_wilayah)}%</strong> wilayah di kelas tinggi banjir, longsor, atau keduanya</p>
    <table class="aw-table">
      <tbody>
        <tr><th scope="row">Banjir tinggi</th><td class="is-num">${km2(overlap.banjir_tinggi.luas_km2)} km²</td></tr>
        <tr><th scope="row">Longsor tinggi</th><td class="is-num">${km2(overlap.longsor_tinggi.luas_km2)} km²</td></tr>
        <tr><th scope="row">Beririsan</th><td class="is-num">${km2(overlap.irisan.luas_km2)} km²</td></tr>
        <tr><th scope="row">Gabungan unik</th><td class="is-num">${km2(overlap.gabungan.luas_km2)} km²</td></tr>
      </tbody>
    </table>`;
}

function facilityBlock(summary) {
  const { fasilitas, bahaya } = summary;
  if (fasilitas.status !== 'ada') return '<p class="aw-sheet__muted">Tidak ada fasilitas yang terpetakan di OpenStreetMap untuk wilayah ini.</p>';
  return `
    <p class="aw-sheet__stat"><strong>${count(fasilitas.di_kelas_tinggi)} dari ${count(fasilitas.jumlah)}</strong> fasilitas terpetakan berada di sel kelas ${escapeHtml(hazardNoun(bahaya.id))} tinggi</p>
    <p class="aw-sheet__fine">Tempat evakuasi, layanan kesehatan, polisi, dan pemadam dari OpenStreetMap, yang tidak lengkap di semua daerah. Bukan jumlah penduduk terpapar.</p>`;
}

function sheetHtml({ summary, overlap, mapData }) {
  const { wilayah, bahaya, indikasi } = summary;
  const noun = hazardNoun(bahaya.id);
  const h = headline(summary);
  const legend = [
    summary.riwayat.jumlah > 0 ? '<span><i class="aw-sheet__tri"></i>Catatan longsor PVMBG</span>' : '',
    indikasi.status === 'ada' && indikasi.titik ? '<span><i class="aw-sheet__dot"></i>Titik penentu indikasi</span>' : '',
  ].join('');
  const map = mapData
    ? `<div class="aw-sheet__mapbox">${mapSvg(mapData, summary)}</div>
       <p class="aw-sheet__legend">${legend}<span>Proyeksi Web Mercator</span></p>`
    : '<div class="aw-sheet__mapbox aw-sheet__mapbox--empty"><p>Poligon kelas untuk peta gagal dimuat, jadi peta tidak digambar. Angka di lembar ini tetap berlaku.</p></div>';
  const limits = summary.kualitas
    .filter((q) => ['tanpa_kelas', 'resolusi', 'kelengkapan', 'ringkasan_melebihi'].includes(q.jenis))
    .slice(0, 3)
    .map((q) => `<li>${escapeHtml(q.pesan)}</li>`)
    .join('');
  return `
    <article class="aw-sheet" style="width:${SHEET_W}px;height:${SHEET_H}px">
      <header class="aw-sheet__head">
        <span class="aw-sheet__brand">${BRAND}<strong>SIGAP Bencana</strong></span>
        <span class="aw-sheet__kind">Analisis wilayah · bahaya ${escapeHtml(noun)}</span>
      </header>

      <div class="aw-sheet__top">
        <div class="aw-sheet__lead">
          <div class="aw-sheet__title">
            <h1>${escapeHtml(wilayah.nama)}</h1>
            <p>${escapeHtml([wilayah.provinsi?.nama, `${km2(wilayah.luas_km2)} km²`, `kode ${wilayah.kode}`].filter(Boolean).join(' · '))}</p>
          </div>
          <div class="aw-sheet__hero">
            ${h.value ? `<p class="aw-sheet__value">${escapeHtml(h.value)}</p>` : ''}
            <div>
              <p class="aw-sheet__finding">${escapeHtml(h.text)}</p>
              ${h.detail ? `<p class="aw-sheet__detail">${escapeHtml(h.detail)} · InaRISK BNPB, raster ±${bahaya.resolusi_m} m, dipotong di batas wilayah</p>` : ''}
            </div>
          </div>
        </div>
        ${mapData ? insetSvg(mapData) : ''}
      </div>

      <div class="aw-sheet__main">
        <section class="aw-sheet__mapcol" aria-label="Peta">${map}</section>
        <div class="aw-sheet__side">
          <section><h2>Sebaran kelas bahaya</h2>${classBlock(summary)}</section>
          <section><h2>Indikasi SIGAP 3 hari</h2>${indicationBlock(summary)}</section>
        </div>
      </div>

      <div class="aw-sheet__row">
        <section><h2>Catatan longsor</h2>${historyBlock(summary)}</section>
        <section><h2>Banjir dan longsor, kelas tinggi</h2>${overlapBlock(overlap)}</section>
        <section><h2>Fasilitas</h2>${facilityBlock(summary)}</section>
      </div>

      <div class="aw-sheet__row aw-sheet__row--two">
        <section>
          <h2>Metode</h2>
          <ol class="aw-sheet__list">
            <li>Raster kelas ${escapeHtml(noun)} InaRISK BNPB, sel ±${bahaya.resolusi_m} m.</li>
            <li>Sel yang menyentuh wilayah dijadikan poligon per kelas, lalu dipotong di garis batas (PostGIS).</li>
            <li>Luas geodesik tiap kelas dibagi luas seluruh wilayah. Sisanya tanpa kelas.</li>
            <li>Peta ini digambar dari poligon yang sama dengan angkanya.</li>
          </ol>
        </section>
        <section>
          <h2>Batas tafsir</h2>
          <ul class="aw-sheet__list">${limits}</ul>
        </section>
      </div>

      <footer class="aw-sheet__foot">
        <p><strong>Sumber.</strong> Kelas bahaya: InaRISK BNPB. Batas: Kepmendagri No 300.2.2-2430 Tahun 2025. Catatan longsor: PVMBG, Badan Geologi. Prakiraan hujan: Open-Meteo (ECMWF IFS, CC BY 4.0). Fasilitas: © kontributor OpenStreetMap (ODbL).</p>
        <p><strong>Waktu.</strong> Lembar dibuat ${escapeHtml(formatDayClock(summary.dibuat_pada))}. ${
          indikasi.run ? `Indikasi dari run ${indikasi.run.id}, dihitung ${escapeHtml(formatDayClock(indikasi.run.finished_at))}${indikasi.periode ? `, berlaku ${escapeHtml(shortDate(indikasi.periode.dari))} sampai ${escapeHtml(shortDate(indikasi.periode.sampai))}` : ''}. ` : ''
        }Kelas bahaya dan batas wilayah adalah data dasar yang tersimpan di SIGAP; tanggal pengambilannya tidak tercatat di basis data.</p>
        <p>Peta ini menunjukkan bagian wilayah yang perlu dikaji lebih lanjut, bukan lokasi yang pasti terdampak. Untuk keadaan terkini ikuti peringatan resmi BMKG, PVMBG, dan BPBD setempat.</p>
      </footer>
    </article>`;
}

let active = null;

// state = keadaan analisis saat tombol ditekan (ringkasan, gabungan, data peta): satu
// potret, jadi lembar tidak berubah walau panel dimuat ulang di belakangnya.
export function openInfographic(state) {
  active?.close();
  ensurePatterns();
  const { summary } = state;
  const root = document.documentElement;
  const html = sheetHtml(state);
  const previousTitle = document.title;

  const dialog = document.createElement('dialog');
  dialog.className = 'aw-dialog';
  dialog.setAttribute('aria-labelledby', 'aw-dialog-title');
  dialog.innerHTML = `
    <div class="aw-dialog__bar">
      <h2 id="aw-dialog-title">Infografis · ${escapeHtml(summary.wilayah.nama)}</h2>
      <button type="button" class="btn btn-primary" data-action="print">${icons.printer}<span>Cetak atau simpan PDF</span></button>
      <button type="button" class="icon-btn" data-action="close" aria-label="Tutup pratinjau infografis" title="Tutup">${icons.close}</button>
    </div>
    <div class="aw-dialog__stage"><div class="aw-dialog__scaler">${html}</div></div>`;
  const print = document.createElement('div');
  print.id = 'aw-print';
  print.innerHTML = html;
  document.body.append(dialog, print);

  const stage = dialog.querySelector('.aw-dialog__stage');
  const scaler = dialog.querySelector('.aw-dialog__scaler');
  const fit = () => {
    const scale = Math.min(1, (stage.clientWidth - 24) / SHEET_W);
    scaler.style.setProperty('--s', String(scale));
    scaler.style.width = `${SHEET_W * scale}px`;
    scaler.style.height = `${SHEET_H * scale}px`;
  };
  const observer = new ResizeObserver(fit);
  observer.observe(stage);

  function cleanup() {
    observer.disconnect();
    root.classList.remove('has-sheet');
    document.title = previousTitle;
    dialog.remove();
    print.remove();
    active = null;
  }
  dialog.addEventListener('close', cleanup);
  dialog.addEventListener('click', (event) => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'close' || event.target === dialog) dialog.close();
    else if (action === 'print') window.print();
  });

  // Nama berkas PDF mengikuti judul dokumen selama pratinjau terbuka.
  document.title = `SIGAP - Analisis wilayah ${summary.wilayah.nama} (${hazardNoun(summary.bahaya.id)})`;
  root.classList.add('has-sheet');
  dialog.showModal();
  fit();
  active = dialog;
  return dialog;
}
