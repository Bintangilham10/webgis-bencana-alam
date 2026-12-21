// Infografis A4 potret untuk satu analisis wilayah, dalam dua bentuk: satu halaman
// ringkas, atau seri beberapa halaman (satu pokok per halaman: temuan, bagian terluas,
// medan, catatan longsor, indikasi, metode). Petanya digambar sendiri sebagai SVG dari
// poligon yang sama dengan peta layar (batas dan kelas yang sudah dipotong server),
// jadi tidak bergantung pada ubin peta dasar pihak lain dan tidak pernah tercetak
// kosong. Halaman seri hanya dibuat bila datanya ada; angka dan kalimatnya berasal dari
// pembangun yang sama dengan panel. Dimuat hanya saat tombol Infografis ditekan.
//
// Lembar dibuat dari satu potret analisis dan tidak berubah sendiri. Bagian yang
// dihitung terpisah (medan, luas gabungan) bisa tiba sesudah pratinjau dibuka, gagal,
// atau memang tidak ada: dialog menuliskan keadaannya dan, bila sudah tiba, menawarkan
// "Perbarui seri". Lembar yang tampil selalu bisa dicetak.
//
// "Cetak atau simpan PDF" memakai dialog cetak browser. Selama pratinjau terbuka,
// salinan lembar ada di #aw-print dan aturan @media print (styles/analisis-wilayah.css)
// hanya mencetak salinan itu.
import {
  classRows,
  classSwatch,
  count,
  creditLine,
  ensurePatterns,
  facilityReading,
  hazardNoun,
  headline,
  highHints,
  indicationPeriod,
  km2,
  levelStyle,
  patternId,
  pct,
  recordYears,
  rowPct,
  shortDate,
} from '../lib/analisis-wilayah.js';
import { naturalShare } from '../lib/cerita-wilayah.js';
import { capitalize, escapeHtml, formatDay, formatDayClock, formatDecimal } from '../lib/format.js';
import { icons } from '../lib/icons.js';
import { D2R, fitProjection, pathOf, scaleBar } from '../lib/peta-cetak.js';
import { factorPages, factorStylesReady } from './faktor-halaman.js';
import { createPoster } from './poster-wilayah.js';
import { elevationText, slopeText, usedSources, WHOLE_REGION } from '../lib/medan-kelas.js';
import { LANDSLIDE_AGES, landslideAgeColor, pillStyle } from '../lib/symbology.js';
import { buildFindings, EVIDENCE, patchReading } from '../lib/temuan-wilayah.js';
import {
  columnsHtml,
  compareTable,
  countTable,
  explainParts,
  methodParts,
  MIN_RECORDS_FOR_READING,
  readingHtml,
  scoreScaleHtml,
  TERRAIN_KEY,
  terrainFailure,
  terrainGap,
  terrainParts,
  trailHtml,
} from './analisis-wilayah.js';

// Ukuran lembar A4 pada 96 dpi (210 × 297 mm) dan peta utamanya.
const SHEET_W = 794;
const SHEET_H = 1123;
const MAP_W = 420;
const MAP_H = 388;
const INSET = 104;
// Peta selebar isi halaman pada infografis berseri, dan peta kecil di samping teks.
const WIDE_W = 714;
const THUMB_W = 330;
const THUMB_H = 204;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const EVIDENCE_BY_ID = Object.fromEntries(EVIDENCE.map((evidence) => [evidence.id, evidence]));

// ---------- Potret dan bagian yang tiba belakangan ----------
// Bagian itu milik ringkasan ini? Jawaban untuk wilayah atau bahaya lain tidak dipakai,
// supaya tidak pernah tercetak di bawah judul wilayah yang berbeda.
const belongs = {
  terrain: (summary, terrain) => Boolean(terrain) && terrain.kode === summary.wilayah.kode && terrain.bahaya === summary.bahaya.id,
  overlap: (summary, overlap) => Boolean(overlap) && overlap.kode === summary.wilayah.kode,
  map: (summary, mapData) => Boolean(mapData) && mapData.kode === summary.wilayah.kode && mapData.bahaya === summary.bahaya.id,
};

// Potret untuk lembar, dari keadaan pengendali (features/analisis-wilayah.js). Yang
// menentukan identitasnya adalah ringkasan: wilayah, jenis bahaya, dan run indikasinya.
// Bagian lain ikut hanya bila sudah selesai dan memang milik ringkasan itu.
export function snapshotOf(state) {
  const { summary } = state;
  const terrainOk = state.terrainState === 'siap' && belongs.terrain(summary, state.terrain);
  const overlapOk = state.overlapState === 'siap' && belongs.overlap(summary, state.overlap);
  const settled = (ok, partState) => {
    if (ok) return 'siap';
    return partState === 'siap' ? 'gagal' : partState;
  };
  let terrainReason = null;
  if (!terrainOk) terrainReason = state.terrainState === 'siap' ? 'tidak_cocok' : (state.terrainReason ?? null);
  return {
    summary,
    mapData: belongs.map(summary, state.mapData) ? state.mapData : null,
    overlap: overlapOk ? state.overlap : null,
    overlapState: settled(overlapOk, state.overlapState),
    terrain: terrainOk ? state.terrain : null,
    terrainState: settled(terrainOk, state.terrainState),
    terrainReason,
    // Lima parameter fisik (lib/faktor-wilayah.js), hanya bila berkasnya sudah dimuat
    // dan memang untuk wilayah ini. Dipakai bentuk "Seri faktor".
    faktor: state.faktorState === 'siap' && state.faktor?.kode === summary.wilayah.kode ? state.faktor : null,
  };
}

// Keadaan bagian medan di sebuah potret:
//   ada        halaman medan bisa dibuat;
//   memuat     hitungannya belum selesai saat potret diambil;
//   gagal      sumber elevasi tidak berhasil diambil (text = alasannya);
//   tidak_ada  hitungannya selesai, tetapi tidak ada yang bisa diringkas (text = sebabnya).
export function terrainPart(snap) {
  if (snap.terrainState === 'siap' && snap.terrain) {
    const gap = terrainGap(snap.summary, snap.terrain);
    return gap ? { state: 'tidak_ada', text: gap } : { state: 'ada' };
  }
  if (snap.terrainState === 'gagal') return { state: 'gagal', text: terrainFailure(snap.terrainReason) };
  return { state: 'memuat' };
}

// Temuan potret itu: kalimat yang sama dengan panel dan cerita.
const findingsOf = (snap) => buildFindings({ summary: snap.summary, overlap: snap.overlap, terrain: snap.terrain });

// ---------- Bagian-bagian peta ----------
// Isi kelas berpola; kelas di luar `solid` dipudarkan.
function classPathsSvg(mapData, project, solid) {
  return mapData.kelas.features
    .map((f) => {
      const faint = solid && !solid.includes(f.properties.kelas);
      return `<path d="${pathOf(f.geometry, project)}" fill="url(#${patternId(f.properties.kelas)})"${faint ? ' fill-opacity="0.22"' : ''} fill-rule="evenodd"/>`;
    })
    .join('');
}

// Bingkai putus-putus untuk kotak [barat, selatan, timur, utara] (paling kecil 3 px).
function frameRectSvg(frame, project) {
  const [x0, y1] = project([frame[0], frame[1]]);
  const [x1, y0] = project([frame[2], frame[3]]);
  return `<rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${Math.max(3, x1 - x0).toFixed(1)}" height="${Math.max(3, y1 - y0).toFixed(1)}" fill="none" stroke="#17191d" stroke-width="1.4" stroke-dasharray="4 3"/>`;
}

// Segitiga catatan longsor, diwarnai menurut umur catatannya.
function recordMarksSvg(mapData, project) {
  return mapData.catatan.features
    .map((f) => {
      const [x, y] = project(f.geometry.coordinates);
      const color = landslideAgeColor(Number(f.properties.tanggal?.slice(0, 4) ?? 0));
      return `<path d="M${x.toFixed(1)},${(y - 6).toFixed(1)}l5.7,10.2h-11.4z" fill="${color}" stroke="#fff" stroke-width="1.1" stroke-linejoin="round"/>`;
    })
    .join('');
}

function decidingPointSvg(point, project) {
  const [x, y] = project([point.lon, point.lat]);
  return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5" fill="#1f5fd1" stroke="#fff" stroke-width="2"/>`;
}

// Peta kelas sebagai SVG. Pilihan:
//   width, height  ukuran gambar (px lembar)
//   bbox, pad      kotak [barat, selatan, timur, utara] yang dimuat dan jarak tepinya
//   solid          id kelas yang digambar penuh; kelas lain dipudarkan (null = semua penuh)
//   emphasis       satu poligon (cincin koordinat) yang ditegaskan dengan garis tepi
//   frame          kotak yang digambar sebagai bingkai putus-putus (letak sebuah bagian)
//   records, point catatan longsor dan titik penentu indikasi ikut digambar
//   plain          tanpa skala batang dan panah utara (peta penunjuk letak yang kecil)
function mapSvg(
  mapData,
  summary,
  { width = MAP_W, height = MAP_H, bbox = summary.wilayah.bbox, pad = 18, solid = null, emphasis = null, frame = null, records: withRecords = true, point: withPoint = true, plain = false, label = null } = {},
) {
  const [west, south, east, north] = bbox;
  const projection = fitProjection([west, south, east, north], width, height, pad);
  const { project } = projection;
  const boundary = pathOf(mapData.batas.geometry, project);
  const classes = classPathsSvg(mapData, project, solid);
  const emphasized = emphasis
    ? `<path d="${pathOf({ type: 'Polygon', coordinates: emphasis }, project)}" fill="none" stroke="#17191d" stroke-width="2.2" stroke-linejoin="round" fill-rule="evenodd"/>`
    : '';
  const framed = frame ? frameRectSvg(frame, project) : '';
  const records = withRecords ? recordMarksSvg(mapData, project) : '';
  const point = withPoint && summary.indikasi.status === 'ada' ? summary.indikasi.titik : null;
  const deciding = point ? decidingPointSvg(point, project) : '';
  const frameSvg = (inner) => `
    <svg class="aw-sheet__map" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img"
         aria-label="${escapeHtml(label ?? `Peta kelas bahaya ${hazardNoun(summary.bahaya.id)} ${summary.wilayah.nama}`)}">
      <rect width="${width}" height="${height}" fill="#eef0f3"/>
      <path d="${boundary}" fill="#ffffff" fill-rule="evenodd"/>
      ${classes}
      <path d="${boundary}" fill="none" stroke="#17191d" stroke-width="${plain ? 0.8 : 1.3}" stroke-linejoin="round" fill-rule="evenodd"/>
      ${emphasized}${framed}
      ${records}${deciding}
      ${inner}
    </svg>`;
  // Peta penunjuk letak yang kecil: tanpa skala dan panah utara.
  if (plain) return frameSvg('');
  const bar = scaleBar(projection, (south + north) / 2, width);
  const barX = 16;
  const barY = height - 16;
  const half = bar.px / 2;
  return frameSvg(`
      <g class="aw-sheet__scale" transform="translate(${barX},${barY})">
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
      </g>`);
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
        ${rows.map((row) => `<tr><th scope="row">${classSwatch(row.id, 12)}${escapeHtml(row.label)}</th><td class="is-num">${km2(row.km2)}</td><td class="is-num">${rowPct(row)}</td></tr>`).join('')}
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

// Luas gabungan dihitung terpisah dari ringkasan. Bila belum ada di potret, lembar
// menuliskan sebabnya (belum selesai atau gagal), bukan sekadar "tidak tersedia".
const OVERLAP_MISSING = 'Luas gabungan belum tersedia karena peta kelas banjir dan longsor belum lengkap.';
function overlapBlock({ overlap, overlapState }) {
  if (overlapState === 'belum_dimuat') return `<p class="aw-sheet__muted" data-part="gabungan" data-state="belum_dimuat">${OVERLAP_MISSING}</p>`;
  if (!overlap) {
    const text = overlapState === 'gagal' ? 'Luas gabungan gagal dimuat, jadi tidak ada di lembar ini.' : 'Luas gabungan belum selesai dihitung saat lembar ini dibuat.';
    return `<p class="aw-sheet__muted" data-part="gabungan" data-state="${overlapState === 'gagal' ? 'gagal' : 'memuat'}">${text}</p>`;
  }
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
  // Tanpa kelas tinggi di wilayahnya, yang ditulis jumlahnya saja (lihat facilityReading).
  const reading = facilityReading(summary);
  const stat = reading.counted
    ? `<strong>${count(fasilitas.di_kelas_tinggi)} dari ${count(fasilitas.jumlah)}</strong> fasilitas terpetakan berada di sel kelas ${escapeHtml(hazardNoun(bahaya.id))} tinggi`
    : `<strong>${count(fasilitas.jumlah)}</strong> fasilitas terpetakan; ${escapeHtml(reading.short)}`;
  return `
    <p class="aw-sheet__stat">${stat}</p>
    <p class="aw-sheet__fine">Tempat evakuasi, layanan kesehatan, polisi, dan pemadam dari OpenStreetMap, yang tidak lengkap di semua daerah. Bukan jumlah penduduk terpapar.</p>`;
}

function sheetHtml(snap) {
  const { summary, mapData } = snap;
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
  // Lembar ringkas tidak memuat bagian medan, jadi sumber elevasi tidak dicantumkan.
  const credits = creditLine(usedSources(summary).map((source) => source.id));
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
        <section><h2>Banjir dan longsor, kelas tinggi</h2>${overlapBlock(snap)}</section>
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
        <p class="aw-sheet__credits"><strong>Sumber.</strong> ${escapeHtml(credits)}</p>
        <p><strong>Waktu.</strong> Lembar dibuat ${escapeHtml(formatDayClock(summary.dibuat_pada))}. ${
          indikasi.run ? `Indikasi dari run ${indikasi.run.id}, dihitung ${escapeHtml(formatDayClock(indikasi.run.finished_at))}${indikasi.periode ? `, berlaku ${escapeHtml(shortDate(indikasi.periode.dari))} sampai ${escapeHtml(shortDate(indikasi.periode.sampai))}` : ''}. ` : ''
        }Kelas bahaya dan batas wilayah adalah data dasar yang tersimpan di SIGAP; tanggal pengambilannya tidak tercatat di basis data.</p>
        <p>Peta ini menunjukkan bagian wilayah yang perlu dikaji lebih lanjut, bukan lokasi yang pasti terdampak. Untuk keadaan terkini ikuti peringatan resmi BMKG, PVMBG, dan BPBD setempat.</p>
      </footer>
    </article>`;
}

// ---------- Infografis berseri: satu pokok per halaman ----------
// Tiap pembangun halaman mengembalikan { key, title, deck, body, uses, credit, flex }:
//   uses    id sumber yang datanya tampil di halaman itu (kaki halaman dan daftar sumber
//           seri disusun darinya, jadi sumber yang tidak dipakai tidak tercantum);
//   credit  keterangan tambahan di baris sumber;
//   flex    tinggi peta lebar di halaman itu dan batas terpendeknya: bila isi halaman
//           melewati lembar, petanya yang dipendekkan lebih dulu (lihat openInfographic).

// Luas satu cincin di bidang datar, dikoreksi lintang: cukup untuk membandingkan
// bagian-bagian satu wilayah.
function ringArea(ring) {
  let sum = 0;
  let lat = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    lat += ring[i][1];
  }
  return Math.abs(sum / 2) * Math.cos((lat / ring.length) * D2R);
}

// Poligon terluas dari geometri sebuah kelas. Untuk kelas tinggi inilah bidang
// `petak_tinggi` di ringkasan: server memecah geometri yang sama (ST_Dump) dan
// memilih yang terluas.
export function largestPolygon(geometry) {
  if (!geometry) return null;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  let best = null;
  let bestArea = -1;
  for (const polygon of polygons) {
    const area = polygon.reduce((total, ring, i) => total + (i ? -ringArea(ring) : ringArea(ring)), 0);
    if (area > bestArea) [best, bestArea] = [polygon, area];
  }
  return best;
}

// Kotak yang dilebarkan sekian bagian dari ukurannya (paling sedikit ±450 m).
function padBox([west, south, east, north], share) {
  const dx = Math.max((east - west) * share, 0.004);
  const dy = Math.max((north - south) * share, 0.004);
  return [west - dx, south - dy, east + dx, north + dy];
}

const placeLine = (wilayah) => [wilayah.provinsi?.nama, `${km2(wilayah.luas_km2)} km²`, `kode ${wilayah.kode}`].filter(Boolean).join(' · ');
const EMPTY_MAP =
  '<div class="aw-sheet__mapbox aw-sheet__mapbox--empty"><p>Poligon kelas untuk peta gagal dimuat, jadi peta tidak digambar. Angka di halaman ini tetap berlaku.</p></div>';
const heroHtml = (value, finding, detail = '') => `
  <div class="aw-sheet__hero">
    ${value ? `<p class="aw-sheet__value">${escapeHtml(value)}</p>` : ''}
    <div>
      <p class="aw-sheet__finding">${escapeHtml(finding)}</p>
      ${detail ? `<p class="aw-sheet__detail">${escapeHtml(detail)}</p>` : ''}
    </div>
  </div>`;
// Peta kecil di samping teks, dengan keterangannya.
const figureHtml = (svg, caption) => `
  <figure class="aw-page__fig">
    <div class="aw-sheet__mapbox">${svg}</div>
    <figcaption>${escapeHtml(caption)}</figcaption>
  </figure>`;

// Temuan di halaman pertama: satu atau dua kalimat per jenis bukti, dengan nomor
// halaman rinciannya. Temuan luas kelas tinggi sudah menjadi angka besar halaman itu;
// rentang kuartil medan dan jejak harian ada di halaman masing-masing.
const FIRST_PAGE_SKIP = new Set(['kelas', 'medan-rentang', 'jejak']);
const DETAIL_PAGE = { petak: 'petak', 'medan-fokus': 'medan', 'medan-kelas': 'medan', catatan: 'catatan', indikasi: 'indikasi' };
function firstPageFindings(findings) {
  // Nilai tengah tiap kelas sudah memuat nilai kelas tertinggi, jadi cukup satu kalimat medan.
  const perClass = findings.some((finding) => finding.id === 'medan-kelas');
  return findings.filter((finding) => !FIRST_PAGE_SKIP.has(finding.id) && !(finding.id === 'medan-fokus' && perClass));
}

// Halaman 1: temuan utama, peta kelas, sebaran kelas, dan apa yang terbaca dari data.
function pageFinding(snap, findings, pageOf) {
  const { summary, mapData } = snap;
  const { wilayah, bahaya, indikasi } = summary;
  const h = headline(summary);
  const high = bahaya.kelas?.find((k) => k.id === 'tinggi');
  const share = high?.luas_km2 ? naturalShare(high.persen_wilayah, highHints(bahaya)) : null;
  let shareText = '';
  if (share) shareText = share.endsWith('seluruh') ? `Itu ${share} wilayahnya.` : `Itu ${share} kilometer persegi wilayahnya.`;
  // Kalimat rincian dari headline() ada yang sudah berakhir titik, ada yang belum.
  const sentence = (text) => {
    if (!text) return '';
    return /[.!?]$/.test(text) ? text : `${text}.`;
  };
  const detail = [sentence(h.detail), shareText, `Kelas dari InaRISK BNPB, raster ±${bahaya.resolusi_m} m, dipotong di batas wilayah.`].filter(Boolean).join(' ');
  const legend = [
    summary.riwayat.jumlah > 0 ? '<span><i class="aw-sheet__tri"></i>Catatan longsor PVMBG</span>' : '',
    indikasi.status === 'ada' && indikasi.titik ? '<span><i class="aw-sheet__dot"></i>Titik penentu indikasi</span>' : '',
  ].join('');
  const flex = { height: 430, min: 300 };
  const map = mapData
    ? `<div class="aw-sheet__mapbox aw-page__map">${mapSvg(mapData, summary, { width: WIDE_W, height: flex.height })}${insetSvg(mapData)}</div>
       <p class="aw-sheet__legend">${legend}<span>Warna dan pola kelas ada di tabel di bawah</span><span>Proyeksi Web Mercator</span></p>`
    : EMPTY_MAP;
  const listed = firstPageFindings(findings);
  const items = listed
    .map((finding) => {
      const no = DETAIL_PAGE[finding.id] ? pageOf(DETAIL_PAGE[finding.id]) : null;
      return `<li data-finding="${finding.id}"><strong>${escapeHtml(EVIDENCE_BY_ID[finding.evidence].label)}.</strong> ${escapeHtml(finding.text)}${no ? ` <span class="aw-page__ref">hal. ${no}</span>` : ''}</li>`;
    })
    .join('');
  const shows = (evidence) => listed.some((finding) => finding.evidence === evidence);
  return {
    key: 'temuan',
    title: wilayah.nama,
    deck: placeLine(wilayah),
    body: `
      ${heroHtml(h.value, h.text, detail)}
      ${map}
      <div class="aw-page__split">
        <div class="aw-page__stack">
          <section><h2>Sebaran kelas bahaya</h2>${classBlock(summary)}</section>
          ${snap.overlap ? '' : `<section><h2>Banjir dan longsor, kelas tinggi</h2>${overlapBlock(snap)}</section>`}
          <p class="aw-sheet__fine">Kalimat di kanan disusun otomatis dari angka wilayah ini: deskriptif, tidak menyatakan sebab. OpenStreetMap tidak lengkap di semua daerah dan bukan jumlah penduduk terpapar. Batas tafsir lainnya ada di halaman terakhir.</p>
        </div>
        <section>
          <h2>Yang terbaca dari data</h2>
          <ul class="aw-page__read">${items}</ul>
        </section>
      </div>`,
    uses: ['inarisk', 'batas', ...(shows('kejadian') ? ['pvmbg'] : []), ...(indikasi.status === 'ada' ? ['open-meteo'] : []), 'osm', ...(shows('medan') ? ['terrain-tiles'] : [])],
    flex: mapData ? flex : null,
  };
}

// Kalimat di samping angka besar halaman bidang terluas. Jumlah bidang dibaca dari
// geometrinya (lib/temuan-wilayah.js), jadi "satu bidang" hanya untuk yang memang satu.
export function patchHeadline(patch, name) {
  const { single, dominant, patches, share } = patchReading(patch);
  if (single) return `Kelas tinggi di ${name} berupa satu bidang yang bersambung.`;
  if (dominant) return `Dari ${count(patches)} bidang kelas tinggi di ${name}, yang terluas mencakup ${share} dari total luas kelas tinggi.`;
  return `${capitalize(share)} dari seluruh kelas tinggi di ${name} berada di satu bidang yang bersambung.`;
}

// Halaman bidang kelas tinggi terluas yang bersambung; dilewati bila tidak ada.
function pagePatch({ summary, mapData }) {
  const { wilayah, bahaya } = summary;
  const patch = bahaya.petak_tinggi;
  const high = bahaya.kelas?.find((k) => k.id === 'tinggi');
  if (!patch || !high?.luas_km2 || !mapData) return null;
  const noun = hazardNoun(bahaya.id);
  const polygon = largestPolygon(mapData.kelas.features.find((f) => f.properties.kelas === 'tinggi')?.geometry);
  const options = { solid: ['tinggi'], records: false, point: false };
  const flex = { height: 530, min: 380 };
  return {
    key: 'petak',
    title: 'Bagian terluas',
    deck: `Bidang kelas ${noun} tinggi terluas yang bersambung`,
    body: `
      ${heroHtml(
        `${km2(patch.terluas_km2)} km²`,
        patchHeadline(patch, wilayah.nama),
        `Kelas ${noun} tinggi seluruhnya ${km2(high.luas_km2)} km².`,
      )}
      <div class="aw-sheet__mapbox aw-page__map">
        ${mapSvg(mapData, summary, { ...options, width: WIDE_W, height: flex.height, bbox: padBox(patch.bbox, 0.18), emphasis: polygon, label: `Bidang kelas ${noun} tinggi terluas di ${wilayah.nama}` })}
        <figure class="aw-page__locator">
          ${mapSvg(mapData, summary, { ...options, width: 132, height: 132, pad: 8, frame: patch.bbox, plain: true, label: `Letak bidang terluas di dalam ${wilayah.nama}` })}
          <figcaption>Letak di dalam wilayah</figcaption>
        </figure>
      </div>
      <p class="aw-sheet__legend"><span><i class="aw-page__edge"></i>Garis tebal: bidang terluas</span><span>Kelas lain dipudarkan</span><span>Proyeksi Web Mercator</span></p>
      <div class="aw-sheet__row aw-sheet__row--two">
        <section>
          <h2>Angka</h2>
          <table class="aw-table">
            <tbody>
              <tr><th scope="row">Kelas tinggi seluruhnya</th><td class="is-num">${km2(high.luas_km2)} km²</td></tr>
              <tr><th scope="row">Bidang terluas</th><td class="is-num">${km2(patch.terluas_km2)} km²</td></tr>
              <tr><th scope="row">Bagian dari kelas tinggi</th><td class="is-num">${pct(patch.persen_kelas, { some: true, partial: patch.jumlah_bagian > 1 })}%</td></tr>
              <tr><th scope="row">Jumlah bidang kelas tinggi</th><td class="is-num">${count(patch.jumlah_bagian)}</td></tr>
            </tbody>
          </table>
        </section>
        <section>
          <h2>Cara membaca</h2>
          <ul class="aw-sheet__list">
            <li>Bersambung berarti sel raster yang bersisian. Dua sel yang hanya bertemu di sudut dihitung sebagai dua bidang.</li>
            <li>Tepi bidang mengikuti sel berukuran ±${bahaya.resolusi_m} m, bukan bentuk lereng di lapangan.</li>
            <li>Jumlah bidang memuat juga potongan kecil di garis batas wilayah.</li>
          </ul>
        </section>
      </div>`,
    uses: ['inarisk', 'batas'],
    credit: 'Bidang dihitung SIGAP dari poligon kelas yang sudah dipotong di batas wilayah.',
    flex,
  };
}

// Halaman ketinggian dan lereng tiap kelas; dilewati bila medan belum terhitung atau
// tidak ada yang bisa diringkas (keadaannya ditulis di halaman metode).
function pageTerrain(snap, findings) {
  const { summary, terrain, mapData } = snap;
  const parts = terrainParts(summary, terrain);
  if (!parts) return null;
  const { wilayah, bahaya } = summary;
  const { focus, lead, rows } = parts.reading;
  const slope = lead === 'slope';
  let opening = `<p class="aw-page__lead">${parts.lead}</p>`;
  if (focus) {
    const all = rows.find((row) => row.id === WHOLE_REGION && row.slope && row.elev);
    const [value, other] = slope ? [slopeText(focus.slope.median), elevationText(focus.elev.median)] : [elevationText(focus.elev.median), slopeText(focus.slope.median)];
    let versus = '';
    if (all) versus = `, dibanding ${slope ? slopeText(all.slope.median) : elevationText(all.elev.median)} untuk seluruh sel wilayah`;
    opening = heroHtml(
      value,
      `nilai tengah ${slope ? 'lereng' : 'ketinggian'} sel kelas ${focus.label.toLowerCase()} di ${wilayah.nama}${versus}.`,
      `Nilai tengah ${slope ? 'ketinggian' : 'lereng'} sel kelas itu ${other}; dihitung dari ${count(focus.cells)} sel raster kelas.`,
    );
  }
  // Temuan medan selain yang sudah menjadi angka besar halaman ini.
  const listed = findings.filter((finding) => finding.evidence === 'medan' && !(focus && finding.id === 'medan-fokus'));
  const reading = listed.length
    ? `<section>
         <h2>Yang terbaca dari data</h2>
         <ul class="aw-page__read">${listed.map((finding) => `<li data-finding="${finding.id}">${escapeHtml(finding.text)}</li>`).join('')}</ul>
         <p class="aw-sheet__fine">${escapeHtml(EVIDENCE_BY_ID.medan.limit)}</p>
       </section>`
    : '';
  const method = `<section><h2>Cara hitung dan batasnya</h2><p class="aw-page__text">${parts.note}</p></section>`;
  const figure = mapData
    ? figureHtml(
        mapSvg(mapData, summary, { width: THUMB_W, height: THUMB_H, pad: 12, records: false, point: false, label: `Letak kelas bahaya ${hazardNoun(bahaya.id)} di ${wilayah.nama}` }),
        'Letak kelas yang dibandingkan. Warna dan pola kelas sama dengan grafik di bawah.',
      )
    : '';
  // Di samping peta: temuan bila ada, kalau tidak cara hitungnya (supaya tidak kosong).
  const beside = reading || method;
  return {
    key: 'medan',
    title: 'Kelas terhadap medan',
    deck: 'Ketinggian dan lereng sel tiap kelas, sebagai gambaran letak kelas',
    body: `
      ${opening}
      ${figure ? `<div class="aw-page__cols aw-page__cols--fig">${figure}${beside}</div>` : beside}
      <div class="aw-page__cols">
        ${parts.chartList.map((chart) => `<section><h2>${chart.title} <small>${chart.unit}</small></h2>${chart.html}</section>`).join('')}
      </div>
      <p class="aw-sheet__fine">${TERRAIN_KEY}</p>
      <section class="aw-page__nocap"><h2>Angka per kelas <small>nilai tengah (kuartil pertama–ketiga) dari nilai per sel</small></h2>${parts.table}</section>
      ${reading ? method : ''}`,
    uses: ['inarisk', ...(mapData ? ['batas'] : []), 'terrain-tiles'],
    credit: `Piksel elevasi ±${count(terrain.piksel_m)} m.`,
  };
}

// Halaman catatan longsor PVMBG; hanya bila ada catatan di dalam wilayah.
function pageRecords({ summary, mapData }) {
  const { riwayat, wilayah } = summary;
  if (riwayat.status !== 'ada') return null;
  const first = Number(riwayat.rentang.awal.slice(0, 4));
  const last = Number(riwayat.rentang.akhir.slice(0, 4));
  const perYear = new Map(riwayat.per_tahun.map((y) => [y.tahun, y.jumlah]));
  const years = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const values = years.map((y) => perYear.get(y) ?? 0);
  const yearChart =
    years.length > 1
      ? `<section><h2>Catatan per tahun</h2>${columnsHtml(values, {
          labels: years.map((y) => `'${String(y).slice(2)}`),
          tips: years.map((y, i) => `${y}: ${values[i]}`),
          ariaLabel: `Catatan longsor per tahun ${first} sampai ${last}`,
          every: years.length > 9 ? 3 : 1,
        })}</section>`
      : '';
  const withMonth = riwayat.jumlah - riwayat.tanpa_bulan;
  const monthChart =
    withMonth >= MIN_RECORDS_FOR_READING
      ? `<section><h2>Catatan per bulan <small>${count(withMonth)} catatan berbulan</small></h2>${columnsHtml(riwayat.per_bulan, {
          labels: MONTHS.map((m) => m[0]),
          tips: MONTHS.map((m, i) => `${m}: ${riwayat.per_bulan[i]}`),
          ariaLabel: 'Catatan longsor per bulan dalam setahun',
        })}</section>`
      : '';
  let table = '';
  let ratioNote = '';
  if (riwayat.banding_luas) {
    const compared = riwayat.jumlah >= MIN_RECORDS_FOR_READING;
    table = compared ? compareTable(riwayat.banding_luas, 'Catatan menurut kelas di titiknya, terhadap luas kelas') : countTable(riwayat.banding_luas, 'Catatan menurut kelas di titiknya');
    if (compared) ratioNote = 'Rasio = % catatan ÷ % luas kelas: di atas 1 berarti catatan lebih rapat daripada bila tersebar merata menurut luas. Angka dalam kurung adalah selang 95%. ';
  }
  const places = riwayat.per_kecamatan?.length
    ? `<section><h2>Kecamatan dengan catatan terbanyak</h2><ul class="aw-ranks">${riwayat.per_kecamatan.map((k) => `<li><span>${escapeHtml(k.nama)}</span><strong>${count(k.jumlah)}</strong></li>`).join('')}</ul></section>`
    : '';
  const inv = riwayat.inventaris;
  const coverage = inv ? `Seluruh inventaris SIGAP memuat ${count(inv.jumlah)} catatan PVMBG, ${inv.awal.slice(0, 4)}–${inv.akhir.slice(0, 4)}. ` : '';
  const ages = LANDSLIDE_AGES.map((age) => `<span><i class="aw-sheet__tri" style="border-bottom-color:${age.color}"></i>${escapeHtml(age.label)}</span>`).join('');
  const flex = { height: 330, min: 230 };
  const map = mapData
    ? `<div class="aw-sheet__mapbox aw-page__map">${mapSvg(mapData, summary, { width: WIDE_W, height: flex.height, solid: [], point: false, label: `Catatan longsor PVMBG di ${wilayah.nama}` })}</div>
       <p class="aw-sheet__legend">${ages}<span>Kelas bahaya dipudarkan</span></p>`
    : EMPTY_MAP;
  const charts = yearChart || monthChart || places ? `<div class="aw-page__cols aw-page__cols--three">${yearChart}${monthChart}${places}</div>` : '';
  return {
    key: 'catatan',
    title: 'Catatan longsor',
    deck: `Laporan pemeriksaan gerakan tanah PVMBG di dalam batas ${wilayah.nama}`,
    body: `
      ${heroHtml(count(riwayat.jumlah), `catatan gerakan tanah berada di dalam batas ${wilayah.nama}, ${recordYears(riwayat)}.`)}
      ${map}
      <section>${table}${readingHtml(summary)}</section>
      ${charts}
      <p class="aw-sheet__fine">${escapeHtml(ratioNote)}${escapeHtml(coverage)}Inventaris hanya memuat kejadian yang dilaporkan dan diperiksa PVMBG; lokasi sebagian catatan hanya setepat desa. Jumlah catatan bukan frekuensi longsor sebenarnya.</p>`,
    uses: ['pvmbg', 'inarisk', ...(mapData ? ['batas'] : [])],
    flex: mapData ? flex : null,
  };
}

// Halaman indikasi tiga hari dan cara menghitungnya. Bila indikasi tidak tersedia,
// halaman ini menuliskannya; sebaran kelas tidak bergantung padanya.
function pageIndication({ summary, mapData }) {
  const { indikasi, bahaya, jejak_indikasi: trail, wilayah } = summary;
  const noun = hazardNoun(bahaya.id);
  const credit = 'Aturan indikasi dan hasil ujinya: SIGAP (research/results). Indikasi sistem, bukan peringatan resmi.';
  if (indikasi.status !== 'ada') {
    const run = indikasi.run ? ` Run terakhir: ${formatDayClock(indikasi.run.finished_at)}, aturan ${indikasi.run.rules_version}.` : '';
    return {
      key: 'indikasi',
      title: 'Indikasi SIGAP 3 hari',
      deck: `Indikasi ${noun} dari prakiraan hujan`,
      body: `
        <div class="aw-state"><p class="aw-state__title">Indikasi tidak tersedia untuk lembar ini</p><p>${escapeHtml(indikasi.alasan ?? '')}${escapeHtml(run)} Sebaran kelas di halaman lain tidak bergantung pada bagian ini.</p></div>
        <section>${trailHtml(trail)}</section>`,
      // Tanpa indikasi, angka prakiraan hujan hanya ada bila jejak hariannya tersimpan.
      uses: trail?.hari?.length ? ['open-meteo'] : [],
      credit,
    };
  }
  const style = levelStyle(indikasi.level);
  const explain = explainParts(indikasi, bahaya.id);
  const reason = indikasi.alasan.charAt(0).toUpperCase() + indikasi.alasan.slice(1);
  // Tiga hari ini: satu bagan (hujan, skor terhadap ambang, level). Bila skornya tidak
  // bisa diuraikan (aturan lama), tabel biasa.
  const chart = explain.scale ? scoreScaleHtml(indikasi, { full: true }) : '';
  const days = chart
    ? `
    <section>
      <h2>Tiga hari ini <small>hujan, skor pemicu terhadap ambangnya, dan level</small></h2>
      ${chart}
      <p class="aw-sheet__fine">Hujan = prakiraan ECMWF di titik penentu tiap hari, bukan rerata wilayah dan bukan pengukuran. Titik = skor pemicu hari itu; garis putus 1, 2, 3 = ambang pemicu tingkat 1 sampai 3 (skor ${explain.thresholds}). Skor adalah ukuran pemicu hujan, bukan peluang kejadian. Dihitung ${escapeHtml(formatDayClock(indikasi.run.finished_at))}, aturan ${escapeHtml(indikasi.run.rules_version)}.</p>
    </section>`
    : `
    <section>
      <h2>Tiga hari ini</h2>
      <table class="aw-table">
        <thead><tr><th scope="col">Hari</th><th scope="col" class="is-num">Hujan (mm)</th><th scope="col">Level</th></tr></thead>
        <tbody>
          ${indikasi.hari
            .map(
              (d) =>
                `<tr><th scope="row">${escapeHtml(formatDay(d.tanggal))}${d.tanggal === indikasi.puncak && indikasi.level > 0 ? ' · puncak' : ''}</th><td class="is-num">${d.hujan_mm == null ? '–' : formatDecimal(d.hujan_mm, 1)}</td><td>${escapeHtml(levelStyle(d.level).label)}</td></tr>`,
            )
            .join('')}
        </tbody>
      </table>
      <p class="aw-sheet__fine">Prakiraan hujan ECMWF di titik penentu tiap hari, bukan rerata wilayah dan bukan pengukuran. Dihitung ${escapeHtml(formatDayClock(indikasi.run.finished_at))}, aturan ${escapeHtml(indikasi.run.rules_version)}.</p>
    </section>`;
  // Letak titik penentu di dalam wilayah: di titik itulah prakiraan hujan dan kelas zonanya dibaca.
  const figure =
    mapData && indikasi.titik
      ? figureHtml(
          mapSvg(mapData, summary, { width: THUMB_W, height: THUMB_H, pad: 12, solid: [], records: false, label: `Titik penentu indikasi di ${wilayah.nama}` }),
          'Titik biru: titik penentu indikasi, tempat prakiraan hujan dan kelas zonanya dibaca. Kelas bahaya dipudarkan.',
        )
      : '';
  const matrix = explain.old ? '' : `<section><h2>Dari tingkat pemicu ke level</h2>${explain.matrix}</section>`;
  const steps = `<section><h2>Cara level ini dihitung</h2>${explain.old ?? explain.steps}</section>`;
  const proof = explain.old ? '' : explain.validation;
  // Tiga susunan: dengan peta titik penentu (langkah hitung di sampingnya, lalu matriks
  // dan hasil uji berdampingan); tanpa peta; dan aturan lama (tanpa matriks dan uji).
  let rest = `${steps}`;
  if (!explain.old) rest = figure ? `<div class="aw-page__cols aw-page__cols--figright">${steps}${figure}</div><div class="aw-page__cols">${matrix}${proof}</div>` : `<div class="aw-page__cols">${steps}${matrix}</div>${proof}`;
  return {
    key: 'indikasi',
    title: 'Indikasi SIGAP 3 hari',
    deck: `Indikasi ${noun} ${indicationPeriod(indikasi)} di ${wilayah.nama}, dari prakiraan hujan`,
    body: `
      <div class="aw-page__level">
        <span class="level-pill" style="${pillStyle(style)}">${escapeHtml(style.label)}</span>
        <p>${escapeHtml(reason)}.</p>
      </div>
      ${days}
      ${rest}
      <section>${trailHtml(trail)}</section>`,
    uses: ['open-meteo', ...(explain.old ? [] : ['inarisk']), ...(figure ? ['batas'] : [])],
    credit,
  };
}

// Pokok yang tidak dimuat di seri ini beserta sebabnya: masih dihitung, gagal, atau
// memang tidak ada datanya. Tanpa daftar ini, seri lima halaman dan seri enam halaman
// tidak bisa dibedakan pembacanya dari "tidak ada medan" dan "medan belum selesai".
function absentItems(snap, keys) {
  const { summary, mapData } = snap;
  const { bahaya, riwayat } = summary;
  const items = [];
  if (!keys.has('petak')) {
    const high = bahaya.kelas?.find((k) => k.id === 'tinggi');
    let why = 'tidak ada kelas tinggi di wilayah ini pada data ini.';
    if (bahaya.status === 'belum_dimuat') why = 'raster kelas bahaya ini belum dimuat.';
    else if (high?.luas_km2 && !mapData) why = 'poligon kelas untuk peta gagal dimuat.';
    items.push({ id: 'petak', text: `Halaman bagian terluas: ${why}` });
  }
  if (!keys.has('medan')) {
    const part = terrainPart(snap);
    let why = 'ketinggian dan lereng tiap kelas belum selesai dihitung saat seri ini dibuat.';
    if (part.state === 'gagal') why = 'data elevasi tidak berhasil diambil saat seri ini dibuat.';
    else if (part.state === 'tidak_ada') why = `${part.text.charAt(0).toLowerCase()}${part.text.slice(1)}`;
    items.push({ id: 'medan', state: part.state, text: `Halaman kelas terhadap medan: ${why}` });
  }
  if (!keys.has('catatan')) {
    const why =
      riwayat.status === 'tanpa_inventaris'
        ? 'SIGAP belum punya inventaris kejadian banjir bertitik, dan arsip longsor tidak dipakai untuk banjir.'
        : 'arsip PVMBG yang tersedia tidak memuat catatan di dalam wilayah ini; itu tidak berarti tidak pernah terjadi longsor.';
    items.push({ id: 'catatan', text: `Halaman catatan kejadian: ${why}` });
  }
  if (snap.overlapState === 'belum_dimuat') {
    items.push({ id: 'gabungan', state: 'belum_dimuat', text: OVERLAP_MISSING });
  } else if (!snap.overlap) {
    items.push({ id: 'gabungan', state: snap.overlapState === 'gagal' ? 'gagal' : 'memuat', text: `Luas gabungan kelas tinggi banjir dan longsor: ${snap.overlapState === 'gagal' ? 'gagal dimuat.' : 'belum selesai dihitung saat seri ini dibuat.'}` });
  }
  return items;
}

// Halaman penutup: metode, batas tafsir, dan sumber untuk seluruh seri. Biasanya satu
// halaman; bila isinya tidak muat (split), metode di satu halaman dan batas tafsir
// serta sumber di halaman berikutnya. pages = halaman isi yang sudah jadi; daftar
// sumbernya hanya memuat sumber yang dipakai halaman-halaman itu.
function pageMethod(snap, pages, split) {
  const { summary, terrain } = snap;
  const { bahaya, indikasi } = summary;
  const keys = new Set(pages.map((page) => page.key));
  const method = methodParts(summary);
  const extra = [
    keys.has('petak')
      ? '<li><strong>Bagian terluas.</strong> Poligon kelas tinggi yang sudah dipotong dipecah menjadi bagian-bagiannya; yang terluas (luas geodesik) diambil. Bersambung = sel yang bersisian.</li>'
      : '',
    keys.has('medan')
      ? `<li><strong>Medan.</strong> Tiap sel raster kelas mendapat rata-rata ketinggian dan lereng (metode Horn) dari piksel elevasi ±${count(terrain.piksel_m)} m di dalamnya; tiap kelas diringkas dengan nilai tengah dan kuartil.</li>`
      : '',
    keys.has('catatan') ? '<li><strong>Catatan longsor.</strong> Kelas di titik catatan dibaca dari raster yang sama; bagian catatan per kelas diberi selang Wilson 95%.</li>' : '',
    '<li><strong>Kalimat temuan.</strong> Disusun otomatis dari angka wilayah ini dengan aturan tetap; isinya deskriptif dan tidak menyatakan sebab.</li>',
  ].join('');
  const used = new Set(pages.flatMap((page) => page.uses));
  const sources = usedSources(summary, keys.has('medan') ? terrain : null)
    .filter((source) => used.has(source.id))
    .map((s) => `<li data-source="${escapeHtml(s.id)}"><strong>${escapeHtml(s.lembaga)}.</strong> ${escapeHtml(s.produk)}. <span class="aw-page__url">${escapeHtml(s.tautan.replace(/^https?:\/\//, ''))}</span></li>`)
    .join('');
  const absent = absentItems(snap, keys);
  const run = indikasi.run
    ? `Indikasi dari run ${indikasi.run.id}, dihitung ${formatDayClock(indikasi.run.finished_at)}${indikasi.periode ? `, berlaku ${shortDate(indikasi.periode.dari)} sampai ${shortDate(indikasi.periode.sampai)}` : ''}. `
    : '';
  const stepsHtml = `<section><h2>Metode</h2>${method.steps}<ul class="aw-method aw-page__extra">${extra}</ul></section>`;
  const methodHtml = method.calc || method.stored ? `<div class="aw-page__cols">${stepsHtml}<section><h2>Angka untuk diperiksa</h2>${method.calc}${method.stored}</section></div>` : stepsHtml;
  const absentHtml = absent.length
    ? `<section data-part="tidak-dimuat"><h2>Yang tidak dimuat di seri ini</h2><ul class="aw-notes">${absent.map((item) => `<li data-absent="${item.id}"${item.state ? ` data-state="${item.state}"` : ''}>${escapeHtml(item.text)}</li>`).join('')}</ul></section>`
    : '';
  // Satu halaman: batas tafsir dan sumber berdampingan. Bila dipecah, halaman keduanya
  // hanya memuat dua daftar itu, jadi keduanya selebar halaman (daftar yang panjang
  // tidak terjepit di setengah lebar).
  const limits = `<section><h2>Batas tafsir</h2><ul class="aw-notes">${summary.kualitas.map((q) => `<li>${escapeHtml(q.pesan)}</li>`).join('')}</ul></section>`;
  const sourceList = `<section><h2>Sumber data yang dipakai seri ini</h2><ul class="aw-notes aw-page__sources">${sources}</ul></section>`;
  const limitsHtml = `
      ${split ? `${limits}${sourceList}` : `<div class="aw-page__cols">${limits}${sourceList}</div>`}
      ${absentHtml}
      <p class="aw-sheet__fine">Lembar dibuat ${escapeHtml(formatDayClock(summary.dibuat_pada))}. ${escapeHtml(run)}Kelas bahaya ${escapeHtml(hazardNoun(bahaya.id))} dan batas wilayah adalah data dasar yang tersimpan di SIGAP; tanggal pengambilannya tidak tercatat di basis data.</p>`;
  if (!split) {
    return [
      {
        key: 'metode',
        title: 'Metode, batas tafsir, dan sumber',
        deck: 'Cara angka di seri ini dihitung, dan apa yang tidak bisa disimpulkan darinya',
        body: `${methodHtml}${limitsHtml}`,
        uses: [],
        credit: 'Lihat daftar sumber di halaman ini.',
      },
    ];
  }
  return [
    { key: 'metode', title: 'Metode', deck: 'Cara angka di seri ini dihitung', body: methodHtml, uses: [], credit: 'Lihat daftar sumber di halaman berikutnya.' },
    {
      key: 'sumber',
      title: 'Batas tafsir dan sumber',
      deck: 'Apa yang tidak bisa disimpulkan dari seri ini, dan dari mana datanya',
      body: limitsHtml,
      uses: [],
      credit: 'Lihat daftar sumber di halaman ini.',
    },
  ];
}

// mapHeight memendekkan peta lebar halaman itu (CSS), compact merapatkan hurufnya.
function pageFrame(summary, page, index, total, { mapHeight = null, compact = false } = {}) {
  const { wilayah, bahaya } = summary;
  const sources = [creditLine(page.uses), page.credit].filter(Boolean).join(' ');
  return `
    <article class="aw-sheet aw-sheet--page${compact ? ' aw-sheet--compact' : ''}" data-page="${page.key}" style="width:${SHEET_W}px;height:${SHEET_H}px${mapHeight ? `;--map-h:${mapHeight}px` : ''}" aria-label="Halaman ${index} dari ${total}: ${escapeHtml(page.title)}">
      <header class="aw-sheet__head">
        <span class="aw-sheet__brand">${BRAND}<strong>SIGAP Bencana</strong></span>
        <span class="aw-sheet__kind">Analisis wilayah · ${escapeHtml(wilayah.nama)} · bahaya ${escapeHtml(hazardNoun(bahaya.id))}</span>
      </header>
      <div class="aw-page__title">
        <p class="aw-page__no" aria-hidden="true">${index}</p>
        <div><h1>${escapeHtml(page.title)}</h1><p>${escapeHtml(page.deck)}</p></div>
      </div>
      <div class="aw-page__body">${page.body}</div>
      <footer class="aw-sheet__foot">
        <p class="aw-sheet__credits"><strong>Sumber.</strong> ${escapeHtml(sources)}</p>
        <p>Seri ini menunjukkan bagian wilayah yang perlu dikaji lebih lanjut, bukan lokasi yang pasti terdampak. Untuk keadaan terkini ikuti peringatan resmi BMKG, PVMBG, dan BPBD setempat.</p>
        <p class="aw-page__folio"><span>SIGAP Bencana · dibuat ${escapeHtml(formatDayClock(summary.dibuat_pada))}</span><span>Halaman ${index} dari ${total}</span></p>
      </footer>
    </article>`;
}

// Halaman isi seri untuk satu potret: hanya pokok yang datanya ada. Sumber tiap halaman
// disaring dengan sumber yang memang dipakai potret itu (daftar ringkasan dari server,
// dan sumber elevasi bila halaman medan ada).
function contentPages(snap) {
  const findings = findingsOf(snap);
  const detail = [pagePatch(snap), pageTerrain(snap, findings), pageRecords(snap), pageIndication(snap)].filter(Boolean);
  // Nomor halaman rincian, supaya temuan di halaman pertama bisa menunjuk ke sana.
  const pageOf = (key) => {
    const at = detail.findIndex((page) => page.key === key);
    return at < 0 ? null : at + 2;
  };
  const pages = [pageFinding(snap, findings, pageOf), ...detail];
  const available = new Set(usedSources(snap.summary, pages.some((page) => page.key === 'medan') ? snap.terrain : null).map((source) => source.id));
  return pages.map((page) => ({ ...page, uses: page.uses.filter((id) => available.has(id)) }));
}

// Halaman "Seri faktor" (ui/faktor-halaman.js): temuan utama yang sama dengan seri
// biasa, lalu alur, tabel skor rujukan, satu peta per parameter, irisan dengan kelas
// bahaya, dan penutup. Hanya untuk longsor, dan hanya bila potretnya memuat data faktor;
// selain itu daftar kosong dan pilihannya tidak ditawarkan.
function factorSeries(snap) {
  if (!snap.faktor || snap.summary.bahaya.id !== 'longsor') return [];
  const { summary, mapData } = snap;
  const first = pageFinding(snap, findingsOf(snap), () => null);
  const pages = factorPages(snap, {
    first,
    hazardMap: mapData ? (options) => mapSvg(mapData, summary, options) : null,
    inset: mapData ? insetSvg(mapData) : '',
  });
  const available = new Set(usedSources(summary, first.uses.includes('terrain-tiles') ? snap.terrain : null).map((source) => source.id));
  return pages.map((page) => ({ ...page, uses: page.uses.filter((id) => available.has(id)) }));
}

// Jalur gambar peta bisa berukuran megabita. Untuk mengukur tinggi isi halaman, isinya
// tidak diperlukan: cukup kotak SVG-nya.
const withoutMapPaths = (html) => html.replace(/(<svg class="aw-sheet__map"[^>]*>)[\s\S]*?<\/svg>/g, '$1</svg>');

let active = null;
// Gaya halaman seri faktor dimuat terpisah (lihat ui/faktor-halaman.js). Halamannya
// baru disusun dan diukur setelah gaya itu siap.
let factorStyled = false;

// state = keadaan analisis saat tombol ditekan (objek pengendali, yang terus diperbarui
// selama analisisnya terbuka). Lembar dibuat dari potretnya saat ini; perubahan sesudah
// itu hanya dituliskan di dialog sampai pengguna menekan "Perbarui".
// onRetryTerrain() meminta pengendali memuat ulang bagian medan.
// Mengembalikan { dialog, update(state), close() }: pengendali memanggil update tiap
// kali bagian yang dihitung terpisah berubah keadaan.
export function openInfographic(state, { onRetryTerrain } = {}) {
  active?.close();
  ensurePatterns();
  let snap = snapshotOf(state);
  let live = state;
  let mode = 'ringkas';
  let sheets = { ringkas: [], seri: [], faktor: [] };
  // Kalimat konfirmasi sesudah "Perbarui" ditekan; tampil sampai keadaan berubah lagi.
  let confirmation = '';
  let closed = false;
  const { summary } = snap;
  const root = document.documentElement;
  const previousTitle = document.title;
  const fileTitle = `SIGAP - Analisis wilayah ${summary.wilayah.nama} (${hazardNoun(summary.bahaya.id)})`;

  const dialog = document.createElement('dialog');
  dialog.className = 'aw-dialog';
  dialog.setAttribute('aria-labelledby', 'aw-dialog-title');
  dialog.innerHTML = `
    <div class="aw-dialog__bar">
      <h2 id="aw-dialog-title">Infografis · ${escapeHtml(summary.wilayah.nama)}</h2>
      <div class="sx-seg aw-dialog__mode" role="group" aria-label="Bentuk infografis">
        <button type="button" data-mode="ringkas" aria-pressed="true">1 halaman</button>
        <button type="button" data-mode="seri" aria-pressed="false"></button>
        <button type="button" data-mode="faktor" aria-pressed="false" title="Lima parameter fisik, satu peta per halaman" hidden></button>
        <button type="button" data-mode="poster" aria-pressed="false" title="Poster PNG 1080 × 1350"${snap.mapData && summary.bahaya.kelas ? '' : ' disabled'}>Poster 4:5</button>
      </div>
      <button type="button" class="btn btn-primary" data-action="print">${icons.printer}<span>Cetak atau simpan PDF</span></button>
      <a class="btn btn-primary" data-action="download" aria-label="Unduh PNG 1080 × 1350" hidden>${icons.download}<span>Unduh PNG</span></a>
      <button type="button" class="icon-btn" data-action="close" aria-label="Tutup pratinjau infografis" title="Tutup">${icons.close}</button>
    </div>
    <div class="aw-dialog__note" hidden>
      <div class="aw-dialog__notes" role="status"></div>
      <div class="aw-dialog__noteactions"></div>
    </div>
    <div class="aw-dialog__stage" tabindex="0" aria-label="Pratinjau lembar"></div>
    <div class="aw-dialog__probe" aria-hidden="true"></div>`;
  const print = document.createElement('div');
  print.id = 'aw-print';
  document.body.append(dialog, print);

  const stage = dialog.querySelector('.aw-dialog__stage');
  const probe = dialog.querySelector('.aw-dialog__probe');
  const note = dialog.querySelector('.aw-dialog__note');
  const notes = dialog.querySelector('.aw-dialog__notes');
  const actions = dialog.querySelector('.aw-dialog__noteactions');
  const download = dialog.querySelector('[data-action="download"]');
  download.download = `SIGAP-${summary.wilayah.kode}-${summary.bahaya.id}-1080x1350.png`;
  let imageUrl = null;
  let creating = false;

  // Satu gambar dipakai untuk pratinjau dan unduhan. Hanya dua bagian tetap
  // (ringkasan dan poligon) yang digambar, sehingga hasil tidak bergantung
  // pada waktu masuknya elevasi atau indikasi baru.
  async function showPoster() {
    stage.innerHTML = '<p class="aw-poster-note" role="status">Menyiapkan poster 1080 × 1350…</p>';
    print.replaceChildren();
    if (creating) return;
    if (!imageUrl) {
      creating = true;
      try {
        const blob = await createPoster(snap);
        if (closed) return;
        imageUrl = URL.createObjectURL(blob);
      } catch {
        if (!closed && mode === 'poster') {
          stage.innerHTML = '<p class="aw-poster-note" role="alert">Poster belum bisa dibuat. Pilih lagi Poster 4:5 untuk mencoba ulang atau gunakan lembar A4.</p>';
        }
        return;
      } finally {
        creating = false;
      }
    }
    if (mode !== 'poster') return;
    const image = new Image();
    image.src = imageUrl;
    image.className = 'aw-poster';
    const detail = classRows(summary.bahaya).map((r) => `${r.label} ${rowPct(r)}% (${km2(r.km2)} km²)`).join(', ');
    image.alt = `Peta bahaya ${hazardNoun(summary.bahaya.id)} ${summary.wilayah.nama}. ${detail}. Sumber InaRISK BNPB.`;
    stage.replaceChildren(image);
    print.replaceChildren(image.cloneNode());
    download.href = imageUrl;
    download.hidden = false;
  }

  // Skala pratinjau mengikuti lebar dialog.
  const scale = () => {
    const factor = Math.min(1, (stage.clientWidth - 24) / SHEET_W);
    for (const scaler of stage.querySelectorAll('.aw-dialog__scaler')) {
      scaler.style.setProperty('--s', String(factor));
      scaler.style.width = `${SHEET_W * factor}px`;
      scaler.style.height = `${SHEET_H * factor}px`;
    }
  };

  // Kelebihan tinggi isi sebuah halaman seri terhadap lembarnya (px lembar; ≤ 0 = muat).
  // Diukur di luar layar pada ukuran lembar sebenarnya, jadi tidak terpengaruh skala
  // pratinjau.
  const overflowOf = (html) => {
    probe.innerHTML = withoutMapPaths(html);
    const body = probe.querySelector('.aw-page__body');
    return body.scrollHeight - body.clientHeight;
  };
  // Satu halaman dimuatkan ke lembarnya: peta lebarnya dipendekkan sebesar kelebihan
  // isinya (paling pendek flex.min); bila masih tidak muat, hurufnya dirapatkan dan
  // petanya diukur lagi dari tinggi semula.
  function fitPage(page, index, total) {
    let result = null;
    for (const compact of [false, true]) {
      let html = pageFrame(snap.summary, page, index, total, { compact });
      let over = overflowOf(html);
      if (over > 1 && page.flex) {
        const mapHeight = Math.max(page.flex.min, Math.floor(page.flex.height - over - 2));
        html = pageFrame(snap.summary, page, index, total, { compact, mapHeight });
        over = overflowOf(html);
      }
      result = { html, fits: over <= 1 };
      if (result.fits) break;
    }
    return result;
  }
  // Kedua bentuk disusun dari potret yang sama. Halaman penutup yang tetap tidak muat
  // sesudah dirapatkan (banyak catatan batas tafsir) dipecah menjadi dua.
  function build() {
    const content = contentPages(snap);
    let pages = [...content, ...pageMethod(snap, content, false)];
    if (!fitPage(pages.at(-1), pages.length, pages.length).fits) pages = [...content, ...pageMethod(snap, content, true)];
    sheets = { ringkas: [sheetHtml(snap)], seri: pages.map((page, i) => fitPage(page, i + 1, pages.length).html), faktor: [] };
    probe.innerHTML = '';
    dialog.querySelector('[data-mode="seri"]').textContent = `Seri ${sheets.seri.length} halaman`;
    buildFactor();
  }
  // Seri faktor hanya ditawarkan bila ada halamannya (data faktor wilayah ini, longsor)
  // dan gaya halamannya sudah dimuat; sebelum itu tombolnya tersembunyi.
  function buildFactor() {
    const factor = factorStyled ? factorSeries(snap) : [];
    sheets.faktor = factor.map((page, i) => fitPage(page, i + 1, factor.length).html);
    probe.innerHTML = '';
    const factorButton = dialog.querySelector('[data-mode="faktor"]');
    // Label panjang di layar lebar, label pendek di HP (bilahnya dua baris di sana).
    factorButton.setAttribute('aria-label', `Seri faktor ${sheets.faktor.length} halaman`);
    factorButton.innerHTML = `<span class="fks-long">Seri faktor ${sheets.faktor.length} halaman</span><span class="fks-short" aria-hidden="true">Faktor ${sheets.faktor.length} hal.</span>`;
    factorButton.hidden = !sheets.faktor.length;
    // Dengan empat pilihan bentuk, pilihannya pindah ke baris kedua bilah supaya judul
    // dialog tidak terjepit (styles/faktor-halaman.css).
    dialog.querySelector('.aw-dialog__mode').classList.toggle('fks-four', sheets.faktor.length > 0);
    dialog.querySelector('.aw-dialog__bar').classList.toggle('fks-wide', sheets.faktor.length > 0);
    if (mode === 'faktor' && !sheets.faktor.length) mode = 'seri';
  }
  // Halaman yang sedang terlihat paling atas di pratinjau (kunci halaman seri).
  const pageInView = () => {
    const top = stage.scrollTop + stage.offsetTop;
    const scaler = [...stage.querySelectorAll('.aw-dialog__scaler')].find((el) => el.offsetTop + el.offsetHeight > top + 1);
    return scaler?.firstElementChild?.dataset.page ?? null;
  };
  // Pratinjau dan salinan cetak selalu memuat lembar yang sama.
  function show(which, { page = null } = {}) {
    mode = which;
    for (const button of dialog.querySelectorAll('[data-mode]')) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    dialog.querySelector('[data-action="print"]').hidden = mode === 'poster';
    download.hidden = true;
    renderNote();
    if (mode === 'poster') {
      document.title = `${fileTitle}, poster 4×5`;
      stage.scrollTop = 0;
      showPoster();
      return;
    }
    stage.innerHTML = sheets[mode].map((html) => `<div class="aw-dialog__scaler">${html}</div>`).join('');
    print.innerHTML = sheets[mode].join('');
    // Nama berkas PDF mengikuti judul dokumen selama pratinjau terbuka.
    if (mode === 'seri') document.title = `${fileTitle}, seri ${sheets.seri.length} halaman`;
    else if (mode === 'faktor') document.title = `${fileTitle}, seri faktor ${sheets.faktor.length} halaman`;
    else document.title = fileTitle;
    scale();
    const target = page ? stage.querySelector(`.aw-sheet[data-page="${page}"]`)?.parentElement : null;
    stage.scrollTop = target ? Math.max(0, target.offsetTop - stage.offsetTop - 12) : 0;
  }

  // Keadaan analisis di belakang pratinjau, selama masih analisis yang sama (ringkasan
  // yang sama = wilayah, bahaya, dan run yang sama). Bila sudah berganti, tidak ada yang
  // boleh diambil darinya.
  const fresh = () => (live && live.summary === snap.summary ? snapshotOf(live) : null);

  // Keterangan di bawah bilah dialog: apa yang belum, gagal, atau tidak dimuat di lembar
  // ini, dan tindakan yang tersedia.
  function describe() {
    const now = fresh();
    const items = [];
    let refresh = null;
    const part = terrainPart(snap);
    if (part.state === 'tidak_ada') items.push({ id: 'medan', kind: 'tidak-ada', text: `Seri ini tanpa halaman medan. ${part.text}` });
    else if (part.state !== 'ada') {
      const current = now ? terrainPart(now) : part;
      if (now?.terrainState === 'siap') {
        refresh = 'Perbarui seri';
        items.push({
          id: 'medan',
          kind: 'tiba',
          text: `Ketinggian dan lereng tiap kelas selesai dihitung sesudah pratinjau ini dibuka.${current.state === 'ada' ? ' Halaman medan bisa ditambahkan ke seri.' : ''}`,
        });
      } else if (current.state === 'gagal') {
        items.push({ id: 'medan', kind: 'gagal', text: `${current.text} Seri ini tanpa halaman medan; halaman lain tetap berlaku dan bisa dicetak.`, retry: Boolean(now) && Boolean(onRetryTerrain) });
      } else {
        items.push({ id: 'medan', kind: 'memuat', text: 'Ketinggian dan lereng tiap kelas masih dihitung, jadi seri ini belum memuat halaman medan. Lembar yang tampil tetap bisa dicetak.' });
      }
    }
    if (!snap.overlap) {
      const overlapState = now ? now.overlapState : snap.overlapState;
      if (now?.overlap) {
        refresh ??= 'Perbarui lembar';
        items.push({ id: 'gabungan', kind: 'tiba', text: 'Luas gabungan kelas tinggi banjir dan longsor selesai dihitung sesudah pratinjau ini dibuka.' });
      } else if (overlapState === 'belum_dimuat') items.push({ id: 'gabungan', kind: 'tidak_ada', text: OVERLAP_MISSING });
      else if (overlapState === 'gagal') items.push({ id: 'gabungan', kind: 'gagal', text: 'Luas gabungan kelas tinggi banjir dan longsor gagal dimuat, jadi lembar ini tanpa angka itu.' });
      else items.push({ id: 'gabungan', kind: 'memuat', text: 'Luas gabungan kelas tinggi banjir dan longsor masih dihitung, jadi lembar ini belum memuatnya.' });
    }
    // Berkas faktor (berkas statis) biasanya sudah ada saat pratinjau dibuka; bila baru
    // tiba sesudahnya, seri faktor ditawarkan lewat tombol yang sama.
    if (!snap.faktor && now?.faktor && snap.summary.bahaya.id === 'longsor') {
      refresh ??= 'Perbarui lembar';
      items.push({ id: 'faktor', kind: 'tiba', text: 'Lima parameter fisik wilayah ini selesai dimuat sesudah pratinjau ini dibuka. Seri faktor bisa ditambahkan.' });
    }
    const shownRun = snap.summary.indikasi.run?.id;
    if (now && live.newRun && live.newRun !== shownRun) {
      items.push({ id: 'run', kind: 'run', text: `Indikasi baru sudah dihitung (run ${Number(live.newRun)}). Lembar ini tetap memakai run ${Number(shownRun)}; untuk memakai run baru, tutup pratinjau ini lalu tekan Perbarui di panel.` });
    }
    return { items, refresh };
  }

  let noteHtml = '';
  let actionsHtml = '';
  // Keadaan keterangan saat konfirmasi "Diperbarui" ditulis: begitu keadaannya berubah
  // lagi, konfirmasi itu sudah bukan kabar terakhir dan dihapus.
  let confirmedAt = '';
  const signature = (items) => items.map((item) => `${item.id}:${item.kind}`).join('|');
  function renderNote() {
    if (mode === 'poster') {
      note.hidden = true;
      return;
    }
    const { items, refresh } = describe();
    if (confirmation && signature(items) !== confirmedAt) confirmation = '';
    const lines = [confirmation ? `<p data-note="diperbarui">${escapeHtml(confirmation)}</p>` : '', ...items.map((item) => `<p data-note="${item.id}" data-kind="${item.kind}">${escapeHtml(item.text)}</p>`)].join('');
    const buttons = [
      items.some((item) => item.retry) ? `<button type="button" class="btn btn-secondary" data-action="retry-terrain">${icons.refresh}<span>Coba lagi</span></button>` : '',
      refresh ? `<button type="button" class="btn btn-primary" data-action="refresh">${icons.refresh}<span>${refresh}</span></button>` : '',
    ].join('');
    // Hanya ditulis ulang bila berubah, supaya pembaca layar tidak mengulang kalimat
    // yang sama dan tombol yang sedang difokus tidak hilang tanpa sebab.
    if (lines !== noteHtml) {
      noteHtml = lines;
      notes.innerHTML = lines;
    }
    if (buttons !== actionsHtml) {
      const focused = actions.contains(document.activeElement) ? document.activeElement.dataset.action : null;
      actionsHtml = buttons;
      actions.innerHTML = buttons;
      // Tombol yang tadi difokus sudah tidak ada (mis. "Coba lagi" sesudah ditekan):
      // fokus pindah ke pratinjau, bukan hilang ke awal halaman.
      if (focused) (actions.querySelector(`[data-action="${focused}"]`) ?? stage).focus({ preventScroll: true });
    }
    note.hidden = !lines && !buttons;
  }

  // "Perbarui": bagian yang tiba sesudah pratinjau dibuka dimasukkan ke potret. Ringkasan
  // (wilayah, bahaya, run indikasi) dan data peta tetap dari potret semula.
  function refreshSheets() {
    const now = fresh();
    if (!now) return;
    const before = { pages: sheets.seri.length, terrain: terrainPart(snap).state, overlap: Boolean(snap.overlap), factor: sheets.faktor.length };
    snap = {
      ...snap,
      ...(now.terrainState === 'siap' && snap.terrainState !== 'siap' ? { terrain: now.terrain, terrainState: 'siap', terrainReason: null } : {}),
      ...(now.overlap && !snap.overlap ? { overlap: now.overlap, overlapState: 'siap' } : {}),
      ...(now.faktor && !snap.faktor ? { faktor: now.faktor } : {}),
    };
    const page = pageInView();
    const scrollTop = stage.scrollTop;
    build();
    show(mode, { page });
    if (!page) stage.scrollTop = scrollTop;
    const added = [];
    if (before.terrain !== 'ada' && terrainPart(snap).state === 'ada') added.push('halaman medan');
    if (!before.overlap && snap.overlap) added.push('luas gabungan banjir dan longsor');
    if (!before.factor && sheets.faktor.length) added.push(`seri faktor ${sheets.faktor.length} halaman`);
    confirmation = `Diperbarui: seri kini ${sheets.seri.length} halaman${sheets.seri.length === before.pages ? ' (jumlahnya tetap)' : ''}${added.length ? `, memuat ${added.join(' dan ')}` : ''}.`;
    confirmedAt = signature(describe().items);
    renderNote();
    stage.focus({ preventScroll: true });
  }

  const observer = new ResizeObserver(scale);
  observer.observe(stage);

  function cleanup() {
    closed = true;
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    observer.disconnect();
    root.classList.remove('has-sheet');
    document.title = previousTitle;
    dialog.remove();
    print.remove();
    if (active === handle) active = null;
  }
  dialog.addEventListener('close', cleanup);
  dialog.addEventListener('click', (event) => {
    const which = event.target.closest('[data-mode]')?.dataset.mode;
    if (which) {
      show(which);
      return;
    }
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'close' || event.target === dialog) dialog.close();
    else if (action === 'print') window.print();
    else if (action === 'refresh') refreshSheets();
    else if (action === 'retry-terrain') onRetryTerrain?.();
  });

  const handle = {
    dialog,
    // Keadaan analisis berubah (bagian tiba, gagal, dicoba lagi, atau run baru): hanya
    // keterangannya yang diperbarui. Lembarnya menunggu "Perbarui".
    update(next = live) {
      if (closed) return;
      live = next;
      renderNote();
    },
    close() {
      if (!closed) dialog.close();
    },
  };

  root.classList.add('has-sheet');
  dialog.showModal();
  build();
  show('ringkas');
  active = handle;
  // Gaya seri faktor biasanya sudah siap pada pembukaan kedua dan seterusnya; pada
  // pembukaan pertama pilihannya muncul begitu gayanya selesai dimuat.
  if (!factorStyled) {
    factorStylesReady.then(() => {
      factorStyled = true;
      if (!closed) buildFactor();
    });
  }
  return handle;
}
