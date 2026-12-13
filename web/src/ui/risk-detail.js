import { zonePill } from '../features/evacuation.js';
import { capClock, capZone } from '../layers/cap.js';
import { faultDisplayName } from '../layers/reference.js';
import { CEWS_REFUSED, isCewsRefused } from '../lib/cews.js';
import {
  capitalize,
  escapeHtml,
  formatDasarian,
  formatDay,
  formatDecimal,
  formatDistance,
  formatEventDate,
  formatMonth,
  formatNumber,
} from '../lib/format.js';
import { icons } from '../lib/icons.js';
import {
  capSeverity,
  CEWS_LEVELS,
  FACILITY_KINDS,
  HAZARD_CLASSES,
  INK,
  landslideClass,
  pillStyle,
  VOLCANO_LEVELS,
  WARNING_LEVEL_STYLES,
} from '../lib/symbology.js';

const INDICATION_NAMES = { hujan: 'hujan lebat', banjir: 'banjir', longsor: 'tanah longsor' };
// Skala batang hujan: batas bawah hujan ekstrem BMKG (mm/hari).
const RAIN_SCALE_MAX_MM = 150;
const BNPB_CLASS_BOUNDARIES = [1 / 3, 2 / 3];

const coordinateText = (lat, lon) => `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
const volcanoName = (nama) => (/^gunung\s/i.test(nama) ? nama : `Gunung ${nama}`);
const km = (value) => `${formatDecimal(value)}<small> km</small>`;

function header({ title, place = '', coords = '', status = '' }) {
  return `
    <header class="detail-header">
      <button type="button" class="icon-btn" data-action="close" aria-label="Kembali ke ikhtisar" title="Kembali">${icons.arrowLeft}</button>
      <div class="detail-heading">
        <p class="detail-eyebrow">Profil risiko lokasi</p>
        <h1 class="detail-title" tabindex="-1">${escapeHtml(title)}</h1>
        ${place ? `<p class="detail-place">${place}</p>` : ''}
        ${coords ? `<p class="detail-coords">${coords}</p>` : ''}
        <p class="detail-status" role="status">${escapeHtml(status)}</p>
      </div>
    </header>`;
}

// ---------- Status 3 hari (jawaban utama) ----------
function outlook(indications, rainError, status) {
  if (status === 'luar_indonesia') {
    return banner(null, 'Di luar wilayah Indonesia', 'SIGAP hanya menghitung indikasi di Indonesia, karena zona bahaya InaRISK dan peringatan resmi yang dipakai hanya mencakup Indonesia.');
  }
  if (!indications.length) {
    return banner(null, 'Indikasi belum tersedia', rainError ? 'Prakiraan hujan gagal dimuat, jadi indikasi 3 hari tidak dapat dihitung.' : 'Tidak ada data prakiraan hujan.');
  }
  // Level null: kelas bahaya InaRISK gagal dimuat padahal hujannya lebat, jadi
  // indikasinya tidak diketahui. Titik itu tidak boleh disebut Normal.
  const nameOf = (list) => list.map((i) => INDICATION_NAMES[i.hazard] ?? i.hazard).join(' dan ');
  const unknown = indications.filter((i) => i.level === null);
  const unknownNote = unknown.length ? ` Indikasi ${nameOf(unknown)} belum dapat dinilai karena kelas zona bahaya InaRISK gagal dimuat.` : '';
  const top = Math.max(0, ...indications.map((i) => i.level ?? 0));
  if (top === 0) {
    if (unknown.length) {
      return banner(null, `Indikasi ${nameOf(unknown)} belum dapat dinilai`, `${capitalize(unknown[0].reason)}. Coba lagi beberapa menit lagi, dan pantau peringatan BMKG.`);
    }
    return banner(0, 'Normal untuk 3 hari ke depan', 'Prakiraan hujan tidak memicu indikasi hujan lebat, banjir, atau tanah longsor di titik ini.');
  }
  const worst = indications.filter((i) => i.level === top);
  return banner(top, `${WARNING_LEVEL_STYLES[top].label}: potensi ${nameOf(worst)}`, `${capitalize(worst[0].reason)}.${unknownNote}`);
}

function banner(level, title, body, { extra = '' } = {}) {
  const style = level === null ? { color: '#98a2b3', text: '#fff' } : WARNING_LEVEL_STYLES[level];
  return `
    <div class="outlook" style="--outlook:${style.color};--outlook-fg:${style.text}">
      <span class="outlook-icon">${level === 0 ? icons.check : icons.alert}</span>
      <div>
        <p class="outlook-title">${escapeHtml(title)}</p>
        <p class="outlook-body">${escapeHtml(body)}</p>
        ${extra}
      </div>
    </div>`;
}

// Peringatan resmi BMKG (CAP) yang sedang berlaku di titik ini, di atas indikasi SIGAP.
function capBanners(alerts = []) {
  return alerts
    .map((a) => {
      const offset = a.utc_offset ?? 420;
      const link = a.web ? `<a class="outlook-link" href="${escapeHtml(a.web)}" target="_blank" rel="noopener">Infografis BMKG${icons.external}</a>` : '';
      return banner(
        capSeverity(a.severity).level,
        `Peringatan dini BMKG: ${a.event.toLowerCase()}`,
        `Berlaku di lokasi ini sampai ${capClock(a.expires, offset)} ${capZone(offset)}. Kurangi aktivitas di luar ruangan dan waspadai banjir lokal.`,
        { extra: link },
      );
    })
    .join('');
}

function indicationList(indications, rulesVersion) {
  if (!indications.length) return '';
  return `
    <ul class="indication-list">
      ${indications
        .map((i) => {
          const style = i.level === null ? { ...NEUTRAL_PILL, label: 'Tidak diketahui' } : WARNING_LEVEL_STYLES[i.level];
          return `
            <li>
              <span class="level-pill" style="${pillStyle(style)}">${style.label}</span>
              <span><strong>${capitalize(INDICATION_NAMES[i.hazard] ?? i.hazard)}</strong> — ${escapeHtml(i.reason)}</span>
            </li>`;
        })
        .join('')}
    </ul>
    <p class="section-note">Aturan ${escapeHtml(rulesVersion)}, sama dengan indikasi SIGAP per kab/kota. Banjir dan tanah longsor: hujan hari itu dan dua hari sebelumnya × kelas bahaya; diuji pada longsor 2022–2025 dan baru diperiksa pada banjir Okt–Nov 2026. Hujan lebat: aturan awal, belum dikalibrasi.</p>`;
}

// ---------- Profil bahaya ----------
const listOf = (names) => (names.length > 2 ? `${names.slice(0, -1).join(', ')}, dan ${names.at(-1)}` : names.join(' dan '));

// Peta bahaya yang gagal dimuat tidak boleh terbaca sebagai "tidak ada bahaya".
// Pada 12 Nov 2026 server BNPB mati dan ringkasan ini menyebut titik di Kota
// Bandung tanpa bahaya sedang atau tinggi, padahal kelima petanya gagal dimuat.
function hazardSummary(hazards) {
  const notable = hazards.filter((h) => h.class && h.class.id !== 'rendah').sort((a, b) => b.index - a.index);
  const failed = hazards.filter((h) => h.error);
  if (failed.length && failed.length === hazards.length) {
    return '<p class="hazard-summary">Kelas bahaya di titik ini belum dapat dinilai karena peta InaRISK BNPB gagal dimuat. Coba lagi beberapa menit lagi.</p>';
  }
  const failedNote = failed.length
    ? ` ${capitalize(listOf(failed.map((h) => escapeHtml(h.label.toLowerCase()))))} belum dapat dinilai karena petanya gagal dimuat.`
    : '';
  if (!notable.length) {
    const scope = failed.length ? 'pada peta yang berhasil dimuat' : 'di titik ini';
    return `<p class="hazard-summary">Tidak ada bahaya berkategori sedang atau tinggi ${scope}.${failedNote}</p>`;
  }
  const list = notable.map((h) => `${escapeHtml(h.label)} (${h.class.label.toLowerCase()})`).join(', ');
  return `<p class="hazard-summary"><strong>Perlu perhatian:</strong> ${list}${failedNote ? `.${failedNote}` : ''}</p>`;
}

// Batang = nilai indeks 0–1 dengan garis kelas BNPB di 1/3 dan 2/3. Angka dan
// label kelas selalu ditulis, jadi informasi tidak bergantung pada warna.
// --i mengatur urutan batang terisi.
function meter(index, cls, order) {
  const fill = cls
    ? `<span class="meter-fill" style="width:${Math.max(3, Math.round(index * 100))}%;background:${cls.color};color:${cls.color};--i:${order}"></span>`
    : '';
  const ticks = BNPB_CLASS_BOUNDARIES.map((b) => `<span class="meter-tick" style="left:${(b * 100).toFixed(1)}%"></span>`).join('');
  return `<span class="meter" aria-hidden="true">${fill}${ticks}</span>`;
}

function hazardRow(h, order) {
  let value;
  let cls = null;
  if (h.error) value = '<span class="muted">Gagal dimuat</span>';
  else if (!h.class) value = '<span class="muted">Di luar zona bahaya</span>';
  else {
    cls = HAZARD_CLASSES.find((c) => c.id === h.class.id);
    value = `<span class="hazard-index">${formatDecimal(h.index, 3)}</span><span class="class-pill" style="${pillStyle(cls)}">${escapeHtml(h.class.label)}</span>`;
  }
  return `
    <li class="hazard-row">
      <div class="hazard-row__top"><span class="hazard-name">${escapeHtml(h.label)}</span><span class="hazard-value">${value}</span></div>
      ${meter(h.index, cls, order)}
    </li>`;
}

// ---------- Prakiraan hujan ----------
function rainDays(rain) {
  if (rain.error || !rain.days.length) return '<p class="empty-note">Prakiraan hujan sedang tidak tersedia.</p>';
  const days = rain.days
    .map((d, i) => {
      const mm = d.precipitation_mm;
      const width = mm > 0 ? Math.max(3, Math.min(100, (mm / RAIN_SCALE_MAX_MM) * 100)) : 0;
      return `
        <div class="rain-day">
          <span class="rain-date">${formatDay(d.date)}</span>
          <span class="rain-mm">${mm == null ? '–' : formatDecimal(mm)}<small> mm</small></span>
          <span class="rain-bar" aria-hidden="true"><span style="width:${width}%;--i:${i}"></span></span>
          <span class="rain-cat">${escapeHtml(d.category?.label ?? 'Tidak hujan')}</span>
          ${d.probability_pct == null ? '' : `<span class="rain-prob">Peluang ${d.probability_pct}%</span>`}
        </div>`;
    })
    .join('');
  return `<div class="rain-days">${days}</div><p class="section-note">Batang dibandingkan dengan 150 mm/hari (batas hujan ekstrem BMKG).</p>`;
}

// ---------- Prakiraan debit sungai (GloFAS) ----------
// Dimuat terpisah dari /api/river setelah profil tampil (lihat features/risk-check.js).
const RIVER_LEVELS = [
  { label: 'Di bawah ambang banjir 2 tahunan', color: '#98a2b3', text: '#fff' },
  { label: '≥ debit banjir 2 tahunan', ...WARNING_LEVEL_STYLES[1] },
  { label: '≥ debit banjir 5 tahunan', ...WARNING_LEVEL_STYLES[2] },
  { label: '≥ debit banjir 20 tahunan', ...WARNING_LEVEL_STYLES[3] },
];
const RIVER_SHORT = ['< 2 th', '≥ 2 th', '≥ 5 th', '≥ 20 th'];
const FORECAST_LABEL = '7 hari ke depan';
// Sungai besar bisa ribuan m³/s; tanpa desimal supaya barisnya tetap ringkas.
const discharge = (value) => formatDecimal(value, value >= 100 ? 0 : 1);
const m3s = (value) => (value == null ? '–' : `${discharge(value)}<small> m³/s</small>`);

export function riverHtml(river) {
  const known = river.days.filter((d) => d.median_m3s != null);
  if (!known.length) return '<p class="empty-note">Tidak ada data debit sungai GloFAS di sekitar titik ini (mis. di laut).</p>';
  const t = river.thresholds;
  // Skala batang: ambang 20 tahunan, atau debit tertinggi bila ambang tidak ada.
  const scale = Math.max(t?.rp20 ?? 0, ...known.map((d) => d.max_m3s ?? d.median_m3s)) || 1;
  const summary =
    river.level == null
      ? '<p class="hazard-summary">Ambang banjir tidak tersedia untuk sel ini, jadi debit hanya ditampilkan tanpa penilaian.</p>'
      : `<p class="hazard-summary"><span class="level-pill" style="${pillStyle(RIVER_LEVELS[river.level])}">${RIVER_LEVELS[river.level].label}</span>
          <span class="muted">median ensemble, ${FORECAST_LABEL}</span></p>
          ${river.level_max > river.level ? `<p class="section-note">Skenario terburuk (anggota ensemble tertinggi) mencapai ${escapeHtml(RIVER_LEVELS[river.level_max].label.replace('≥ ', '').toLowerCase())}.</p>` : ''}`;
  // Satu baris per hari: tanggal, median, batang, level; rentang ensemble di bawahnya.
  const rows = river.days
    .map((d, i) => {
      const width = d.median_m3s > 0 ? Math.max(3, Math.min(100, (d.median_m3s / scale) * 100)) : 0;
      const level = d.level == null ? '' : `<span class="river-level" style="${pillStyle(RIVER_LEVELS[d.level])}">${RIVER_SHORT[d.level]}</span>`;
      const range =
        d.p25_m3s == null ? '' : `<span class="river-range">Rentang ${discharge(d.p25_m3s)}–${discharge(d.p75_m3s)}, tertinggi ${discharge(d.max_m3s)}</span>`;
      return `
        <li class="river-day">
          <span class="river-date">${formatDay(d.date)}</span>
          <span class="river-value">${m3s(d.median_m3s)}</span>
          <span class="rain-bar" aria-hidden="true"><span style="width:${width}%;--i:${i}"></span></span>
          ${level}
          ${range}
        </li>`;
    })
    .join('');
  const thresholds = t
    ? `Ambang dihitung SIGAP dari debit maksimum tahunan ${t.from_year}–${t.to_year} (${t.years} tahun) di sel yang sama: 2 tahunan ${discharge(t.rp2)}, 5 tahunan ${discharge(t.rp5)}, 20 tahunan ${discharge(t.rp20)} m³/s.`
    : '';
  return `
    ${summary}
    <ul class="river-days">${rows}</ul>
    <p class="section-note">Debit sungai dari model GloFAS (Copernicus, Uni Eropa), median dan rentang 25–75% dari 50 anggota ensemble.
      Sel GloFAS ±5 km terdekat berjarak ±${formatDecimal(river.cell.distance_km)} km dari titik; sungai kecil bisa tidak terwakili. ${thresholds}
      Pembanding, bukan peringatan resmi.</p>`;
}

// ---------- Evakuasi dan rute aman ----------
// Titik evakuasi dimuat dari /api/evacuation setelah profil tampil
// (features/evacuation.js); rute aman dari /api/route (features/safe-route.js).
const ROUTE_MODES = [
  { id: 'jalan_kaki', label: 'Jalan kaki' },
  { id: 'motor', label: 'Motor' },
  { id: 'mobil', label: 'Mobil' },
];

function facilityRow(f) {
  const kind = FACILITY_KINDS[f.category];
  const name = f.name ?? kind.label;
  return `
    <li class="nearby-row facility-row">
      <span class="facility-pin" style="--c:${kind.color}">${icons[kind.icon]}</span>
      <span class="nearby-text"><span class="nearby-title">${escapeHtml(name)}</span><span class="nearby-meta">${kind.label}${zonePill(f.zona_tinggi)}</span></span>
      <span class="nearby-distance">${km(f.distance_m / 1000)}</span>
      <button type="button" class="icon-btn route-btn" data-action="route" data-facility="${escapeHtml(f.id)}" aria-label="Rute aman ke ${escapeHtml(name)}" title="Rute aman">${icons.route}</button>
    </li>`;
}

export function evacuationHtml(data) {
  if (!data.synced_at && !data.evacuation.length && !data.facilities.length) {
    return '<p class="empty-note">Data titik evakuasi OpenStreetMap belum dimuat server (diambil seminggu sekali).</p>';
  }
  const sites = data.evacuation.length
    ? `<ul class="nearby-list">${data.evacuation.map(facilityRow).join('')}</ul>`
    : `<p class="empty-note">Belum ada tempat evakuasi atau titik kumpul yang terpetakan di OpenStreetMap dalam ${data.radius_km.evakuasi} km. Tanyakan lokasi resminya ke BPBD atau kantor desa/kelurahan.</p>`;
  const facilities = data.facilities.length
    ? `<h3 class="detail-subhead">Fasilitas penting</h3><ul class="nearby-list">${data.facilities.map(facilityRow).join('')}</ul>`
    : '';
  return `${sites}${facilities}
    <p class="section-note">Data OpenStreetMap (ODbL), belum lengkap di banyak daerah. Tombol rute mencari jalan yang paling sedikit melewati zona bahaya banjir dan longsor tinggi.</p>`;
}

const minutes = (seconds) => `${formatNumber(Math.max(1, Math.round(seconds / 60)))}<small> menit</small>`;

// Ruas sependek apa pun tetap ditulis minimal 10 m, bukan "0 m".
const exposedLength = (meters) => formatDistance(Math.max(10, meters));

function exposureText({ tinggi_m: total, banjir, longsor }) {
  if (!total) return 'Tidak melewati zona bahaya tinggi';
  const parts = [
    banjir.tinggi_m && `${exposedLength(banjir.tinggi_m)} zona banjir tinggi`,
    longsor.tinggi_m && `${exposedLength(longsor.tinggi_m)} zona longsor tinggi`,
  ].filter(Boolean);
  return `Melewati ±${parts.join(' dan ±')}`;
}

function routeRow(label, swatch, route) {
  return `
    <li class="route-row">
      <span class="route-swatch route-swatch--${swatch}" aria-hidden="true"></span>
      <span class="nearby-text"><span class="nearby-title">${label}</span><span class="nearby-meta">${exposureText(route.exposure)}</span></span>
      <span class="route-figures"><span class="route-distance">${km(route.distance_m / 1000)}</span><span class="route-time">${minutes(route.duration_s)}</span></span>
    </li>`;
}

const zoneText = (hazards) => `zona ${hazards.join(' dan ')} tinggi`;

function routeNote(data, safest) {
  // Asal atau tujuan di zona tinggi: ruas merah di ujung rute tidak bisa dihindari.
  const { from = [], to = [] } = data.zona_tinggi ?? {};
  const ends = [
    to.length && `Tempat tujuan ini berada di ${zoneText(to)}; bila ada, pilih tempat evakuasi lain di luar zona.`,
    from.length && `Titik asal berada di ${zoneText(from)}; ruas merah di awal rute adalah jalan keluar dari zona itu.`,
  ].filter(Boolean);
  if (ends.length) {
    return `${ends.join(' ')}${safest.exposure.tinggi_m ? ' Lewati ruas merah dengan hati-hati dan jangan berhenti di sana.' : ''}`;
  }
  if (!safest.exposure.tinggi_m) {
    return data.safest === data.fastest
      ? 'Rute tercepat tidak melewati zona bahaya banjir dan longsor tinggi.'
      : 'Rute ini menghindari zona bahaya tinggi yang dilewati rute tercepat.';
  }
  if (data.avoidance === 'dicoba' && safest.source !== 'menghindari_zona') {
    return 'Rute yang menghindari zona bahaya ternyata jauh lebih lama atau tetap melewati zona lain, jadi tidak disarankan.';
  }
  return 'Semua rute yang ada melewati zona bahaya tinggi; yang ini paling sedikit. Lewati ruas merah dengan hati-hati dan jangan berhenti di sana.';
}

const routeHead = (name, mode) => `
  <p class="route-target">${icons.route}<span>Rute aman ke <strong>${escapeHtml(name)}</strong></span></p>
  <div class="choice-chips route-modes" role="radiogroup" aria-label="Moda perjalanan">
    ${ROUTE_MODES.map((m) => `<label class="choice"><input type="radio" name="route-mode" value="${m.id}" ${m.id === mode ? 'checked' : ''} /><span>${m.label}</span></label>`).join('')}
  </div>`;

export function routeHtml(data, { name, mode, tracking = false }) {
  const safest = data.routes[data.safest];
  const fastest = data.routes[data.fastest];
  return `
    ${routeHead(name, mode)}
    <ul class="route-list">
      ${routeRow('Disarankan', 'safe', safest)}
      ${data.safest === data.fastest ? '' : routeRow('Tercepat', 'fast', fastest)}
      ${safest.exposure.tinggi_m ? '<li class="route-row route-row--key"><span class="route-swatch route-swatch--hazard" aria-hidden="true"></span><span class="nearby-meta">Ruas merah: melewati zona bahaya tinggi</span></li>' : ''}
    </ul>
    <p class="section-note">${routeNote(data, safest)} Zona bahaya dari raster InaRISK ±550 m (perkiraan); jalan dari OpenStreetMap lewat ${escapeHtml(data.engine)}. Saat bencana, ikuti arahan petugas.</p>
    <div class="button-row">
      <button type="button" class="btn ${tracking ? 'btn-secondary' : 'btn-primary'}" data-action="track" aria-pressed="${tracking}">${icons.navigate}${tracking ? 'Berhenti pantau' : 'Pantau posisi'}</button>
      <button type="button" class="btn btn-secondary" data-action="clear-route">Hapus rute</button>
    </div>`;
}

// ---------- Tanah longsor dan hujan ----------
// Produk resmi (PVMBG, BMKG), hujan beberapa hari terakhir, peluang hujan lebat
// dari ensemble, lereng, dan riwayat kejadian. Bagian yang sumbernya gagal
// hanya menulis "gagal dimuat"; bagian lain tetap tampil.
const muted = (text) => `<span class="muted">${escapeHtml(text)}</span>`;
// "Sangat rendah" tidak punya warna kelas: pil abu-abu.
const NEUTRAL_PILL = { color: '#98a2b3', text: INK };

function classPill(label) {
  if (!label) return muted('Di luar zona');
  return `<span class="class-pill" style="${pillStyle(landslideClass(label) ?? NEUTRAL_PILL)}">${escapeHtml(capitalize(label.toLowerCase()))}</span>`;
}

function officialRow({ name, meta, value }) {
  return `
    <li class="official-row">
      <span class="official-text"><span class="official-name">${name}</span><span class="official-meta">${meta}</span></span>
      <span class="official-value">${value}</span>
    </li>`;
}

function officialProducts({ potential: p, rain_warning: w }, place) {
  let month = 'Prakiraan bulanan PVMBG';
  if (!p.error) month += ` · ${formatMonth(p.month)}${p.current ? '' : ' (bulan ini belum terbit)'}`;
  let warning = muted('Gagal dimuat');
  let warningMeta = 'BMKG (CEWS)';
  if (isCewsRefused(w)) {
    warning = muted(CEWS_REFUSED.value);
    warningMeta = `CEWS · ${CEWS_REFUSED.why}`;
  } else if (!w.error) {
    warningMeta = `${place ? escapeHtml(place.nama) : 'Kab/kota ini'} · ${formatDasarian(w.dasarian)}`;
    if (!w.published) warning = muted('Belum terbit');
    else if (w.level == null) warning = muted('Di luar kab/kota');
    else warning = `<span class="level-pill" style="${pillStyle(CEWS_LEVELS[w.level])}">${CEWS_LEVELS[w.level].label}</span>`;
  }
  return `
    <ul class="official-list">
      ${officialRow({ name: 'Potensi gerakan tanah', meta: month, value: p.error ? muted('Gagal dimuat') : classPill(p.potensi) })}
      ${officialRow({ name: 'Zona kerentanan (ZKGT)', meta: 'Peta dasar PVMBG untuk prakiraan bulanan', value: p.error ? muted('Gagal dimuat') : classPill(p.zkgt) })}
      ${officialRow({ name: 'Peringatan hujan tinggi BMKG', meta: warningMeta, value: warning })}
    </ul>`;
}

function pastRain({ days, total_mm: total }) {
  if (!days.length) return '<p class="empty-note">Data hujan beberapa hari terakhir tidak tersedia.</p>';
  const tiles = days
    .map((d, i) => {
      const mm = d.precipitation_mm;
      const width = mm > 0 ? Math.max(3, Math.min(100, (mm / RAIN_SCALE_MAX_MM) * 100)) : 0;
      return `
        <div class="rain-day">
          <span class="rain-date">${formatDay(d.date)}</span>
          <span class="rain-mm">${mm == null ? '–' : formatDecimal(mm)}<small> mm</small></span>
          <span class="rain-bar" aria-hidden="true"><span style="width:${width}%;--i:${i}"></span></span>
          <span class="rain-cat">${escapeHtml(d.category?.label ?? 'Tidak hujan')}</span>
        </div>`;
    })
    .join('');
  const sum = total == null ? '' : `Total ${formatDecimal(total)} mm dalam ${days.length} hari. `;
  return `<div class="rain-days">${tiles}</div><p class="section-note">${sum}Angka model Open-Meteo, bukan penakar hujan.</p>`;
}

function heavyRainOdds(ensemble) {
  if (ensemble.error) return '<p class="empty-note">Peluang hujan lebat sedang tidak tersedia.</p>';
  const tiles = ensemble.days
    .map(
      (d) => `
        <div class="rain-day">
          <span class="rain-date">${formatDay(d.date)}</span>
          <span class="rain-mm">${d.prob_50mm == null ? '–' : formatNumber(Math.round(d.prob_50mm * 100))}<small> %</small></span>
          <span class="rain-prob">hujan ≥ 50 mm</span>
          <span class="rain-prob">median ${formatDecimal(d.median_mm)} · p90 ${formatDecimal(d.p90_mm)} mm</span>
        </div>`,
    )
    .join('');
  const members = ensemble.days[0]?.members;
  return `<div class="rain-days">${tiles}</div><p class="section-note">Porsi dari ${members ?? 51} anggota ensemble ECMWF yang memberi hujan lebat (≥ 50 mm/hari, batas BMKG).</p>`;
}

function terrainAndHistory({ slope, history: h }) {
  const slopeRow = slope.error
    ? nearbyRow({ icon: icons.slope, title: 'Kemiringan lereng tidak tersedia', meta: 'Elevasi Open-Meteo gagal dimuat' })
    : nearbyRow({
        icon: icons.slope,
        title: `Kemiringan ${formatDecimal(slope.degrees)}° · ${escapeHtml(slope.class?.label ?? '')}`,
        meta: 'Kelas Van Zuidam; rata-rata lereng sepanjang ±180 m',
      });
  const historyRow = h.count
    ? nearbyRow({
        icon: icons.landslide,
        title: `${formatNumber(h.count)} kejadian longsor dalam ${h.radius_km} km`,
        meta: `Terdekat ${formatEventDate(h.nearest.tanggal, h.nearest.presisi_tanggal)} · terbaru ${formatEventDate(h.latest.tanggal, h.latest.presisi_tanggal)}`,
        distance: h.nearest.distance_km,
      })
    : nearbyRow({ icon: icons.landslide, title: `Tidak ada kejadian tercatat dalam ${h.radius_km} km`, meta: 'Riwayat PVMBG dan MAGMA sejak 2008' });
  return `<ul class="nearby-list">${slopeRow}${historyRow}</ul>`;
}

function landslideSection(landslide, place) {
  if (!landslide) return '';
  return section(
    'Tanah longsor dan hujan',
    'PVMBG · BMKG · Open-Meteo',
    `${officialProducts(landslide, place)}
     <h3 class="detail-subhead">Hujan 3 hari terakhir</h3>
     ${pastRain(landslide.antecedent_rain)}
     <h3 class="detail-subhead">Peluang hujan lebat, 3 hari ke depan</h3>
     ${heavyRainOdds(landslide.ensemble)}
     <h3 class="detail-subhead">Lereng dan riwayat</h3>
     ${terrainAndHistory(landslide)}`,
  );
}

// ---------- Sekitar lokasi ----------
function nearbyRow({ icon, title, meta, distance }) {
  return `
    <li class="nearby-row">
      <span class="nearby-icon">${icon}</span>
      <span class="nearby-text"><span class="nearby-title">${title}</span><span class="nearby-meta">${meta}</span></span>
      ${distance == null ? '' : `<span class="nearby-distance">${km(distance)}</span>`}
    </li>`;
}

function nearby({ nearest_fault: fault, nearest_volcanoes: volcanoes, recent_quakes: quakes, location }) {
  const faultRows = fault
    ? nearbyRow({
        icon: icons.fault,
        title: escapeHtml(faultDisplayName(fault.nama)),
        meta: `Segmen ${escapeHtml(fault.segmen)} · magnitudo maks. M ${formatDecimal(fault.mmax)}`,
        distance: fault.distance_km,
      })
    : '<li class="empty-note">Tidak ada data sesar.</li>';
  const volcanoRows = volcanoes.length
    ? volcanoes
        .map((v) => {
          const level = VOLCANO_LEVELS[v.level];
          return nearbyRow({
            icon: `<span class="volcano-glyph volcano-glyph--sm" style="--level-color:${level.color}"></span>`,
            title: escapeHtml(volcanoName(v.nama)),
            meta: `<span class="level-pill" style="${pillStyle(level)}">${level.label}</span>`,
            distance: v.distance_km,
          });
        })
        .join('')
    : '<li class="empty-note">Tidak ada data gunung api.</li>';
  const quakeRow = nearbyRow({
    icon: icons.quake,
    title: quakes.count ? `${formatNumber(quakes.count)} gempa tercatat` : 'Tidak ada gempa tercatat',
    meta: quakes.count
      ? `Terbesar M ${formatDecimal(quakes.strongest.magnitude)}, berjarak ${formatDecimal(quakes.strongest.distance_km)} km`
      : `Dalam radius ${quakes.radius_km} km selama ${quakes.days} hari terakhir`,
  });

  return `
    <div class="nearby-group"><h3>Sesar aktif terdekat</h3><ul class="nearby-list">${faultRows}</ul></div>
    <div class="nearby-group"><h3>Gunung api terdekat</h3><ul class="nearby-list">${volcanoRows}</ul></div>
    <div class="nearby-group"><h3>Gempa ${quakes.days} hari terakhir, radius ${quakes.radius_km} km</h3><ul class="nearby-list">${quakeRow}</ul></div>
    <button type="button" class="btn btn-secondary btn-block" data-action="fit">${icons.map}Tampilkan jarak di peta</button>
    <button type="button" class="btn btn-secondary btn-block" data-action="terrain">${icons.mountain}Lihat medan 3D di sekitar titik ini</button>
    ${regionButton(location?.wilayah)}`;
}

// Dari satu titik ke seluruh kab/kotanya: sebaran kelas bahaya, riwayat, dan indikasi
// wilayah itu (features/analisis-wilayah.js). Titik di luar semua batas tidak punya wilayah.
function regionButton(wilayah) {
  if (!wilayah?.kode) return '';
  return `<button type="button" class="btn btn-secondary btn-block" data-action="analyze" data-kode="${escapeHtml(wilayah.kode)}" data-nama="${escapeHtml(wilayah.nama)}" data-provinsi="${escapeHtml(wilayah.provinsi ?? '')}">${icons.region}Analisis wilayah ${escapeHtml(wilayah.nama)}</button>`;
}

function section(title, meta, body) {
  return `
    <section class="detail-section">
      <h2>${title}${meta ? ` <small>${meta}</small>` : ''}</h2>
      ${body}
    </section>`;
}

// Baris tempat di bawah judul. Judul hasil pencarian kab/kota ("Kabupaten Garut")
// tidak diulang. Titik di luar semua batas ditulis dengan kab/kota terdekatnya.
function placeText({ wilayah, wilayah_terdekat: near, status }, label) {
  const from = near ? ` ±${formatDecimal(near.distance_km)} km dari ${escapeHtml(near.nama)}` : '';
  if (status === 'pesisir') return `Pesisir ${escapeHtml(wilayah.nama)}, ${escapeHtml(wilayah.provinsi)}`;
  if (status === 'perairan') return `Perairan,${from}`;
  if (status === 'luar_indonesia') return `Di luar wilayah Indonesia (${from.trim()})`;
  if (wilayah) return label === wilayah.nama ? escapeHtml(wilayah.provinsi) : `${escapeHtml(wilayah.nama)}, ${escapeHtml(wilayah.provinsi)}`;
  return near ? `Di luar batas kabupaten/kota (${from.trim()})` : 'Di luar batas kabupaten/kota';
}

// lat/lon = titik yang diklik; location dari server memakai koordinat sel cache.
function profileHtml(profile, { label, lat = profile.location.lat, lon = profile.location.lon }) {
  const { location } = profile;
  const { wilayah } = location;
  const place = placeText(location, label);
  const elevation = location.elevation_m == null ? '' : ` · ${formatNumber(Math.round(location.elevation_m))} m dpl`;
  return `
    ${header({ title: label ?? 'Titik pilihan', place, coords: `${coordinateText(lat, lon)}${elevation}` })}
    <div class="detail-body view-scroll">
      ${capBanners(profile.cap_alerts)}
      ${outlook(profile.indications, profile.rain.error, location.status)}
      ${indicationList(profile.indications, profile.rules_version)}
      ${section('Bahaya di titik ini', 'InaRISK BNPB', `${hazardSummary(profile.hazards)}<ul class="hazard-list">${profile.hazards.map((h, i) => hazardRow(h, i)).join('')}</ul>`)}
      ${section('Evakuasi dan fasilitas terdekat', 'OpenStreetMap', '<div class="route-summary" data-route hidden aria-live="polite"></div><div data-evacuation aria-live="polite"><p class="empty-note">Memuat titik evakuasi terdekat…</p></div>')}
      ${section('Prakiraan hujan', 'Open-Meteo', rainDays(profile.rain))}
      ${section('Prakiraan debit sungai', 'GloFAS · Copernicus', '<div data-river aria-live="polite"><p class="empty-note">Memuat prakiraan debit sungai…</p></div>')}
      ${landslideSection(profile.landslide, wilayah)}
      ${section('Sekitar lokasi', '', nearby(profile))}
      ${section('Saran kesiapsiagaan', '', `<ul class="tip-list">${profile.recommendations.map((t) => `<li>${icons.check}<span>${escapeHtml(t)}</span></li>`).join('')}</ul>`)}
      <footer class="detail-footer">
        Indikasi sistem, bukan peringatan resmi — ikuti BMKG, PVMBG, dan BPBD setempat.
        Sumber: InaRISK BNPB, PVMBG (prakiraan gerakan tanah, ZKGT, MAGMA), BMKG (gempa, CEWS, peringatan dini cuaca), Open-Meteo (CC BY 4.0, ECMWF),
        GloFAS Copernicus (debit sungai), PuSGeN 2024, OpenStreetMap (titik evakuasi dan jalan, ODbL). Aturan ${escapeHtml(profile.rules_version)}.
      </footer>
    </div>`;
}

function skeleton() {
  return `
    <div class="detail-body view-scroll" aria-busy="true">
      <div class="skeleton skeleton--banner"></div>
      <div class="skeleton skeleton--title"></div>
      ${'<div class="skeleton skeleton--meter"></div>'.repeat(5)}
      <div class="skeleton skeleton--title"></div>
      <div class="skeleton-grid">${'<div class="skeleton skeleton--card"></div>'.repeat(3)}</div>
    </div>`;
}

function stateCard(message, { retry = false } = {}) {
  return `
    <div class="detail-body view-scroll">
      <div class="state-card">
        <p>${escapeHtml(message)}</p>
        ${retry ? `<button type="button" class="btn btn-secondary" data-action="retry">${icons.refresh}Coba lagi</button>` : ''}
      </div>
    </div>`;
}

// Detail cek risiko menggantikan isi panel samping (seperti detail tempat di
// Google Maps), jadi peta di kanan tidak tertutup.
export function createRiskDetail(element, { sidebar, onClose, onFit, onTerrain, onRetry, onRoute, onRouteMode, onClearRoute, onTrack, onAnalyze }) {
  element.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    const action = button?.dataset.action;
    if (action === 'close') onClose();
    else if (action === 'fit') onFit();
    else if (action === 'terrain') onTerrain?.();
    else if (action === 'analyze') onAnalyze?.({ kode: button.dataset.kode, nama: button.dataset.nama, provinsi: button.dataset.provinsi });
    else if (action === 'retry') onRetry();
    else if (action === 'route') onRoute(button.dataset.facility);
    else if (action === 'clear-route') onClearRoute();
    else if (action === 'track') onTrack();
  });
  element.addEventListener('change', (event) => {
    if (event.target.name === 'route-mode') onRouteMode(event.target.value);
  });

  const routeBox = () => element.querySelector('[data-route]');
  // Ringkasan rute muncul di atas daftar titik evakuasi dan digulir supaya terlihat.
  function showRoute(html) {
    const box = routeBox();
    if (!box) return;
    box.hidden = false;
    box.innerHTML = html;
    box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function open(html) {
    const opening = element.hidden;
    // Mengganti isi menghapus elemen yang sedang fokus; kembalikan fokus ke judul.
    const hadFocus = element.contains(document.activeElement);
    element.innerHTML = html;
    element.classList.remove('is-refreshing');
    // Urutan kemunculan bagian-bagian (animasi berurutan di detail.css).
    [...(element.querySelector('.detail-body')?.children ?? [])].forEach((child, i) => child.style.setProperty('--i', String(i)));
    sidebar.showDetail();
    if (opening || hadFocus) element.querySelector('.detail-title')?.focus({ preventScroll: true });
  }

  return {
    // Hasil sebelumnya tetap tampil (diredupkan) selama hasil baru dimuat,
    // supaya tata letak tidak meloncat.
    showLoading({ lat, lon, label }) {
      if (!element.hidden && element.querySelector('.detail-body:not([aria-busy])')) {
        element.classList.add('is-refreshing');
        element.querySelector('.detail-status').textContent = 'Menganalisis lokasi baru…';
        return;
      }
      open(header({ title: label ?? 'Titik pilihan', coords: coordinateText(lat, lon), status: 'Menganalisis bahaya, cuaca, dan kedekatan…' }) + skeleton());
    },
    render: (profile, options = {}) => open(profileHtml(profile, options)),
    // Bagian debit sungai diisi belakangan, setelah /api/river menjawab.
    renderRiver(river) {
      const target = element.querySelector('[data-river]');
      if (target) target.innerHTML = riverHtml(river);
    },
    riverError(message) {
      const target = element.querySelector('[data-river]');
      if (target) target.innerHTML = `<p class="empty-note">Prakiraan debit sungai gagal dimuat: ${escapeHtml(message)}</p>`;
    },
    renderEvacuation(data) {
      const target = element.querySelector('[data-evacuation]');
      if (target) target.innerHTML = evacuationHtml(data);
    },
    evacuationError(message) {
      const target = element.querySelector('[data-evacuation]');
      if (target) target.innerHTML = `<p class="empty-note">Titik evakuasi gagal dimuat: ${escapeHtml(message)}</p>`;
    },
    routeLoading: (name, mode) => showRoute(`${routeHead(name, mode)}<p class="empty-note">Mencari rute dan menilai zona bahaya di sepanjang jalan…</p>`),
    renderRoute: (data, options) => showRoute(routeHtml(data, options)),
    routeError: (message, name, mode) => showRoute(`${routeHead(name, mode)}<p class="empty-note">Rute gagal dimuat: ${escapeHtml(message)}</p>`),
    clearRoute() {
      const box = routeBox();
      if (box) {
        box.hidden = true;
        box.innerHTML = '';
      }
    },
    showError: (message) => open(header({ title: 'Cek risiko gagal' }) + stateCard(message, { retry: true })),
    showMessage: (message) => open(header({ title: 'Cek risiko lokasi' }) + stateCard(message)),
    hide() {
      element.innerHTML = '';
      element.classList.remove('is-refreshing');
      sidebar.showMain();
    },
  };
}
