// Panel Analisis Wilayah: satu kab/kota, satu jenis bahaya. Urutannya mengikuti
// pertanyaan pembaca: berapa luas kelas tinggi, bagaimana sebaran kelasnya, apa yang
// diindikasikan tiga hari ini dan mengapa, apa yang pernah tercatat, lalu metode,
// sumber, dan batas tafsirnya. Semua angka berasal dari /api/analisis-wilayah; modul
// ini hanya menyusun tampilannya dan meneruskan tindakan pengguna ke pengendali
// (features/analisis-wilayah.js).
import {
  CLASS_ORDER,
  classCsv,
  classMeta,
  classRows,
  classSwatch,
  compareHigh,
  count,
  facilityReading,
  HAZARD_OPTIONS,
  hazardNoun,
  headline,
  highClass,
  indicationPeriod,
  km2,
  levelStyle,
  pct,
  recordYears,
  rowPct,
  shortDate,
} from '../lib/analisis-wilayah.js';
import { escapeHtml, formatDay, formatDayClock, formatDecimal } from '../lib/format.js';
import { icons } from '../lib/icons.js';
import { axisMax, elevationNumber, elevationText, slopeNumber, slopeText, terrainReading, usedSources, WHOLE_REGION } from '../lib/medan-kelas.js';
import { buildFindings, groupFindings, MIN_RECORDS_FOR_READING, recordsReading } from '../lib/temuan-wilayah.js';
import { FACILITY_KINDS, pillStyle, WARNING_LEVEL_STYLES } from '../lib/symbology.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export { MIN_RECORDS_FOR_READING };
// Tinggi kolom tertinggi di grafik kolom kecil (px); sisanya berskala terhadapnya.
const COLUMN_MAX_PX = 56;
const CLASS_NAMES = { rendah: 'Rendah', sedang: 'Sedang', tinggi: 'Tinggi', tanpa_kelas: 'Tanpa kelas' };

// Hasil uji pemicu hujan yang sudah terbit di repositori (research/results, 7 Des 2026).
// Angkanya disalin dari berkas ringkasan itu; bila uji diulang, perbarui di sini.
const VALIDATION = {
  longsor: [
    'Pemicu hujan ini dibekukan dari longsor 2017–2021, lalu diuji pada 294 longsor 2022–2025 (185 klaster): AUC 0,716, selang 95% 0,660–0,763 (research/results/rq_l23_ringkasan.md).',
    'Pada 101 longsor Oktober–November 2026 dengan prakiraan yang terekam sebelum kejadian (45 klaster): AUC 0,721, selang 95% 0,620–0,802 (rq_l4_ringkasan.md).',
  ],
  banjir: [
    'Pemicu ini dibekukan dari kejadian longsor dan tidak dikalibrasi untuk banjir. Pada 111 banjir Oktober–November 2026 (44 klaster): AUC 0,674, selang 95% 0,565–0,765 (research/results/rq_f_ringkasan.md).',
  ],
  note: 'AUC mengukur seberapa baik skor membedakan hari kejadian dari hari lain di lokasi yang sama (0,5 = menebak). Itu bukan peluang kejadian dan bukan ukuran ketepatan peta kelas bahaya.',
};

const num = (value, digits = 3) => formatDecimal(value, digits);
const section = (title, meta, body, { id = '' } = {}) => `
  <section class="detail-section"${id ? ` data-section="${id}"` : ''}>
    <h2>${escapeHtml(title)}${meta ? ` <small>${escapeHtml(meta)}</small>` : ''}</h2>
    ${body}
  </section>`;
const pill = (level) => {
  const style = levelStyle(level);
  return `<span class="level-pill" style="${pillStyle(style)}">${escapeHtml(style.label)}</span>`;
};
const yearOf = (iso) => iso?.slice(0, 4);

// ---------- Temuan utama ----------
function findingHtml(summary) {
  const h = headline(summary);
  // Video memakai potret data 14 Desember 2026. Sembunyikan tautan bila
  // wilayah, jenis bahaya, atau angka luas yang dipakai kuis berubah.
  const quiz = summary.wilayah.kode === '13.71' && summary.bahaya.id === 'longsor'
    && summary.wilayah.luas_km2 === 698.1546 && highClass(summary.bahaya)?.luas_km2 === 271.125
    ? new URL('../video/kuis-padang.mp4', import.meta.url).href : null;
  return `
    <section class="aw-finding" aria-label="Temuan utama">
      ${h.value ? `<p class="aw-finding__value">${escapeHtml(h.value)}</p>` : ''}
      <p class="aw-finding__text">${escapeHtml(h.text)}</p>
      ${h.detail ? `<p class="aw-finding__detail">${h.value ? classSwatch('tinggi', 14) : ''}<span>${escapeHtml(h.detail)}</span></p>` : ''}
      ${quiz ? `<a class="aw-finding__quiz" href="${escapeHtml(quiz)}" target="_blank" rel="noopener"
        aria-label="Kuis video Kiri atau kanan? 34 detik, buka di tab baru" title="Video 34 detik · Data 14 Desember 2026 · Buka di tab baru">
        ${icons.play}<span>Kiri atau kanan?</span><small>Kuis · 34 dtk</small>
      </a>` : ''}
    </section>`;
}

// ---------- Yang terbaca dari data ----------
// Temuan yang disusun otomatis dari angka wilayah ini (lib/temuan-wilayah.js),
// dikelompokkan menurut jenis buktinya supaya peta bahaya, medan, kejadian tercatat,
// dan indikasi tidak terbaca sebagai satu hal. Temuan luas kelas tinggi sudah menjadi
// angka besar di atasnya, jadi tidak diulang di sini.
function findingsHtml(state) {
  const { summary } = state;
  const findings = buildFindings({ summary, overlap: state.overlap, terrain: state.terrainState === 'siap' ? state.terrain : null }).filter((finding) => finding.id !== 'kelas');
  if (!findings.length) return '';
  const groups = groupFindings(findings)
    .map(
      (group) => `
      <div class="aw-read__group" data-evidence="${group.id}">
        <h3 class="aw-read__kind">${escapeHtml(group.label)}</h3>
        <ul class="aw-read__list">${group.items.map((item) => `<li data-finding="${item.id}">${escapeHtml(item.text)}</li>`).join('')}</ul>
        <p class="aw-read__limit">${escapeHtml(group.limit)} <button type="button" class="aw-linkbtn" data-jump="${group.items[0].section}">Lihat rinciannya</button></p>
      </div>`,
    )
    .join('');
  const waiting = [state.terrainState === 'memuat' ? 'medan' : null, state.overlapState === 'memuat' ? 'luas gabungan' : null].filter(Boolean);
  return section(
    'Yang terbaca dari data',
    '',
    `${groups}
     ${waiting.length ? `<p class="aw-empty" role="status">Temuan dari ${waiting.join(' dan ')} menyusul begitu hitungannya selesai.</p>` : ''}
     <p class="section-note">Kalimat di atas disusun otomatis dari angka wilayah ini, bukan ditulis tangan. Semuanya menggambarkan apa yang terukur; tidak ada yang menyatakan sebab.</p>`,
    { id: 'temuan' },
  );
}

// ---------- Sebaran kelas ----------
function classesHtml(summary, { highlighted, patterns }) {
  const { bahaya, wilayah } = summary;
  const rows = classRows(bahaya);
  if (!rows) {
    return section('Sebaran kelas bahaya', '', `<p class="aw-empty">${escapeHtml(bahaya.alasan ?? 'Kelas bahaya belum tersedia.')}</p>`, { id: 'kelas' });
  }
  const label = rows.map((row) => `${row.label} ${rowPct(row)}%`).join(', ');
  const bar = rows
    .filter((row) => row.pct > 0)
    .map((row) => `<span class="aw-split__seg aw-split__seg--${row.id}" style="flex-grow:${row.pct};--c:${row.color}" data-tip="${escapeHtml(`${row.label}: ${km2(row.km2)} km² (${rowPct(row)}%)`)}"></span>`)
    .join('');
  const list = rows
    .map(
      (row) => `
      <li>
        <button type="button" class="aw-class${highlighted === row.id ? ' is-on' : ''}" data-class="${row.id}" aria-pressed="${highlighted === row.id}">
          ${classSwatch(row.id)}
          <span class="aw-class__label">${escapeHtml(row.label)}</span>
          <span class="aw-class__km">${km2(row.km2)}<small> km²</small></span>
          <span class="aw-class__pct">${rowPct(row)}%</span>
        </button>
      </li>`,
    )
    .join('');
  return section(
    'Sebaran kelas bahaya',
    `${hazardNoun(bahaya.id)} · InaRISK BNPB`,
    `<div class="aw-split" role="img" aria-label="Bagian luas wilayah per kelas: ${escapeHtml(label)}">${bar}</div>
     <ul class="aw-classes">${list}</ul>
     <p class="aw-total"><span>Luas wilayah</span><span>${km2(wilayah.luas_km2)}<small> km²</small></span><span>100%</span></p>
     <label class="aw-check"><input type="checkbox" data-action="aw-patterns"${patterns ? ' checked' : ''} /><span>Tampilkan pola pada kelas di peta</span></label>
     <p class="section-note">Ketuk satu kelas untuk menyorotnya di peta. Keempat baris berjumlah seluas wilayah, karena sel raster dipotong di garis batas; pada angka yang sudah dibulatkan jumlahnya bisa berselisih 0,1 sampai 0,2 km². Tanpa kelas berarti indeks nol atau tanpa nilai di raster; itu tidak berarti aman.</p>`,
    { id: 'kelas' },
  );
}

// ---------- Indikasi tiga hari ----------
// Skor pemicu tiap hari pada satu sumbu, dengan tiga ambangnya sebagai garis tegak:
// letak skor terhadap ambang menjawab "mengapa levelnya ini". Hanya hari yang
// alasannya bisa diuraikan yang diberi titik. '' bila aturannya bukan yang berlaku.
// full = tiap baris juga memuat hujan dan level hari itu (halaman infografis, yang
// memakainya sebagai pengganti tabel tiga hari).
export function scoreScaleHtml(indikasi, { full = false } = {}) {
  const { aturan, hari = [] } = indikasi;
  const scored = hari.filter((d) => d.uraian?.cocok);
  if (!aturan || !scored.length) return '';
  const max = axisMax(Math.max(aturan.ambang[2] * 1.08, ...scored.map((d) => d.uraian.skor)), 1);
  const at = (value) => Math.max(0, Math.min(100, (100 * value) / max)).toFixed(2);
  const ticks = (labelled) => aturan.ambang.map((a, i) => `<i class="aw-score__tick" style="left:${at(a)}%">${labelled ? `<b>${i + 1}</b>` : ''}</i>`).join('');
  const tier = (u) => (u.tingkat_pemicu ? `pemicu tingkat ${u.tingkat_pemicu}` : 'di bawah ambang pertama');
  const rows = hari
    .map((d) => {
      const u = d.uraian?.cocok ? d.uraian : null;
      const peak = d.tanggal === indikasi.puncak && indikasi.level > 0;
      return `
        <div class="aw-score__row${peak ? ' is-peak' : ''}"${u ? ` data-tip="${escapeHtml(`${formatDay(d.tanggal)}: skor ${num(u.skor)}, ${tier(u)}`)}"` : ''}>
          <span class="aw-score__label">${escapeHtml(formatDay(d.tanggal))}${full && peak ? ' · puncak' : ''}</span>
          ${full ? `<span class="aw-score__num">${d.hujan_mm == null ? '–' : num(d.hujan_mm, 1)}</span>` : ''}
          <span class="aw-score__track">${ticks(false)}${u ? `<i class="aw-score__dot" style="left:${at(u.skor)}%"></i>` : ''}</span>
          <span class="aw-score__value">${u ? num(u.skor) : '–'}</span>
          ${full ? `<span class="aw-score__level">${pill(d.level)}</span>` : ''}
        </div>`;
    })
    .join('');
  const spoken = hari
    .map((d) => {
      const u = d.uraian?.cocok ? d.uraian : null;
      const score = u ? `skor ${num(u.skor)}, ${tier(u)}` : 'skor tidak diuraikan';
      if (!full) return u ? `${formatDay(d.tanggal)} ${score}` : null;
      return `${formatDay(d.tanggal)} hujan ${d.hujan_mm == null ? 'tanpa data' : `${num(d.hujan_mm, 1)} mm`}, ${score}, level ${levelStyle(d.level).label}`;
    })
    .filter(Boolean)
    .join('; ');
  const [a1, a2, a3] = aturan.ambang;
  const blank = full ? '<span></span>' : '';
  const head = full
    ? `<span>Hari</span><span class="aw-score__num">Hujan (mm)</span><span class="aw-score__track">${ticks(true)}</span><span class="aw-score__value">Skor</span><span>Level</span>`
    : `<span></span><span class="aw-score__track">${ticks(true)}</span><span></span>`;
  return `
    <div class="aw-score${full ? ' aw-score--full' : ''}" role="img" aria-label="${escapeHtml(`${full ? 'Hujan, skor pemicu, dan level tiap hari' : 'Skor pemicu tiap hari'} terhadap ambang ${num(a1)}, ${num(a2)}, dan ${num(a3)}: ${spoken}`)}">
      <div class="aw-score__row aw-score__head" aria-hidden="true">${head}</div>
      ${rows}
      <div class="aw-score__row aw-score__axis" aria-hidden="true"><span></span>${blank}<span class="aw-range__ticks"><span>0</span><span>${num(max / 2, 2)}</span><span>${num(max, 2)}</span></span><span></span>${blank}</div>
    </div>
    ${full ? '' : `<p class="aw-fine">Titik = skor pemicu hari itu di titik penentu. Garis putus 1, 2, 3 = ambang pemicu tingkat 1 sampai 3 (skor ${num(a1)} / ${num(a2)} / ${num(a3)}). Skor adalah ukuran pemicu hujan, bukan peluang kejadian.</p>`}`;
}

// Uraian cara level dihitung, dalam potongan: langkah hitungnya, skala skor tiap hari,
// matriks level, dan hasil uji aturannya. Panel membungkusnya dalam rincian yang bisa dibuka; infografis
// berseri mencetaknya langsung. Untuk run beraturan lama hanya ada satu keterangan.
export function explainParts(indikasi, hazardId) {
  const { aturan, hari = [] } = indikasi;
  const validation = `
    <div class="aw-proof">
      <p class="aw-proof__title">Seberapa teruji aturan ini?</p>
      ${VALIDATION[hazardId].map((line) => `<p>${escapeHtml(line)}</p>`).join('')}
      <p>${escapeHtml(VALIDATION.note)}</p>
    </div>`;
  if (!aturan) {
    return {
      old: `<p>Run ini dihitung dengan aturan ${escapeHtml(indikasi.run.rules_version)}, yang bukan versi yang sedang berlaku. Rumus versi lama tidak ditampilkan di sini; alasan yang tersimpan saat itu ada di atas.</p>`,
    };
  }
  const peak = hari.find((d) => d.tanggal === indikasi.puncak) ?? hari.reduce((best, d) => ((d.level ?? -1) > (best?.level ?? -1) ? d : best), null);
  const u = peak?.uraian;
  const [a1, a2, a3] = aturan.ambang;
  const formula = `skor = ${num(aturan.koefisien.hari_itu, 6)} × ln(1 + R0) + ${num(aturan.koefisien.dua_hari_sebelumnya, 6)} × ln(1 + R2)`;
  const matrix = `
    <table class="aw-matrix">
      <caption>Level indikasi = tingkat pemicu × kelas zona di titik pantau</caption>
      <thead><tr><th scope="col">Pemicu</th><th scope="col">Rendah</th><th scope="col">Sedang</th><th scope="col">Tinggi</th></tr></thead>
      <tbody>
        ${aturan.level
          .map(
            (row, i) => `<tr><th scope="row">Tingkat ${i + 1}<small> skor ≥ ${num(aturan.ambang[i])}</small></th>${row
              .map((level, j) => {
                const on = u?.cocok && u.tingkat_pemicu === i + 1 && u.kelas_zona === ['rendah', 'sedang', 'tinggi'][j];
                return `<td${on ? ' class="is-on"' : ''}>${escapeHtml(WARNING_LEVEL_STYLES[level].label)}</td>`;
              })
              .join('')}</tr>`,
          )
          .join('')}
      </tbody>
    </table>`;
  let steps;
  if (u?.cocok) {
    const below = u.tingkat_pemicu === 0;
    steps = `
      <ol class="aw-steps">
        <li>Hari puncak ${escapeHtml(formatDay(peak.tanggal))} di titik penentu: hujan hari itu R0 = <strong>${num(u.hujan_hari_mm, 1)} mm</strong>, dua hari sebelumnya R2 = <strong>${num(u.hujan_dua_hari_mm, 1)} mm</strong> (prakiraan ECMWF).</li>
        <li><code>${escapeHtml(formula)}</code><br />= ${num(aturan.koefisien.hari_itu, 6)} × ln(${num(1 + u.hujan_hari_mm, 1)}) + ${num(aturan.koefisien.dua_hari_sebelumnya, 6)} × ln(${num(1 + u.hujan_dua_hari_mm, 1)}) = <strong>${num(u.skor)}</strong></li>
        <li>Ambang pemicu ${num(a1)} / ${num(a2)} / ${num(a3)}: skor ${below ? 'di bawah ambang pertama' : `mencapai ${u.tingkat_pemicu} ambang`}, jadi <strong>${below ? 'tidak ada pemicu' : `pemicu tingkat ${u.tingkat_pemicu}`}</strong>.</li>
        <li>${u.kelas_zona ? `Titik penentu berada di kelas <strong>${escapeHtml(u.kelas_zona)}</strong>. ${below ? 'Tanpa pemicu, levelnya Normal di kelas mana pun.' : `Tingkat ${u.tingkat_pemicu} × kelas ${escapeHtml(u.kelas_zona)} = <strong>${escapeHtml(peak.label)}</strong>.`}` : 'Titik penentu berada di luar zona bahaya, jadi levelnya Normal.'}</li>
      </ol>
      <p class="aw-fine">Skor dihitung ulang dari angka hujan yang tersimpan (dibulatkan 0,1 mm). Tingkat pemicu dan kelas zona dibaca dari alasan yang tersimpan di run ${indikasi.run.id}.</p>`;
  } else {
    steps = `
      <p><code>${escapeHtml(formula)}</code></p>
      <p>R0 = hujan hari itu, R2 = jumlah hujan dua hari sebelumnya di titik yang sama (mm). Ambang pemicu ${num(a1)} / ${num(a2)} / ${num(a3)}.</p>
      <p class="aw-fine">Angka rinci hari puncak tidak bisa diuraikan dari alasan yang tersimpan, jadi skornya tidak dihitung ulang di sini.</p>`;
  }
  return { steps, scale: scoreScaleHtml(indikasi), matrix, validation, thresholds: `${num(a1)} / ${num(a2)} / ${num(a3)}` };
}

function explainHtml(indikasi, hazardId) {
  const parts = explainParts(indikasi, hazardId);
  return `
    <details class="aw-explain">
      <summary>Cara level ini dihitung</summary>
      ${parts.old ?? `${parts.steps}${parts.scale}${parts.matrix}${parts.validation}`}
    </details>`;
}

export function trailHtml(trail) {
  if (!trail?.hari) return '';
  const byDate = new Map(trail.hari.map((d) => [d.tanggal, d]));
  const end = Date.parse(`${trail.sampai}T00:00:00Z`);
  const cells = [];
  for (let i = trail.jumlah_hari - 1; i >= 0; i--) {
    const date = new Date(end - i * 86_400_000).toISOString().slice(0, 10);
    const d = byDate.get(date);
    if (!d) {
      cells.push(`<span class="aw-trail__cell is-empty" data-tip="${escapeHtml(`${shortDate(date)}: tidak ada run tersimpan`)}"></span>`);
    } else {
      const style = levelStyle(d.level);
      const rain = d.hujan_mm == null ? '' : `, hujan ${num(d.hujan_mm, 1)} mm di titik penentu`;
      cells.push(`<span class="aw-trail__cell" style="--c:${style.color}" data-tip="${escapeHtml(`${shortDate(date)}: ${style.label}${rain} (aturan ${d.rules_version})`)}"></span>`);
    }
  }
  // Hari yang tersimpan tanpa level (prakiraan hujannya gagal dimuat) tidak dihitung
  // sebagai hari yang punya level; kotaknya tetap digambar "Tanpa data".
  const stored = trail.hari.filter((d) => d.level != null).length;
  const raised = trail.hari.filter((d) => d.level > 0).length;
  const versions = [...new Set(trail.hari.map((d) => d.rules_version))];
  const versionNote =
    versions.length > 1
      ? ` Level dihitung dengan aturan yang berlaku saat itu (${versions.map(escapeHtml).join(', ')}), jadi lintas versi tidak sebanding langsung.`
      : '';
  const start = new Date(end - (trail.jumlah_hari - 1) * 86_400_000).toISOString().slice(0, 10);
  const table = trail.hari.length
    ? `<details class="aw-tableview"><summary>Lihat sebagai tabel</summary>
         <table class="aw-table"><thead><tr><th scope="col">Tanggal</th><th scope="col">Level</th><th scope="col" class="is-num">Hujan (mm)</th><th scope="col">Aturan</th></tr></thead>
         <tbody>${trail.hari.map((d) => `<tr><th scope="row">${escapeHtml(shortDate(d.tanggal))}</th><td>${escapeHtml(levelStyle(d.level).label)}</td><td class="is-num">${d.hujan_mm == null ? '–' : num(d.hujan_mm, 1)}</td><td>${escapeHtml(d.rules_version)}</td></tr>`).join('')}</tbody></table>
       </details>`
    : '';
  return `
    <h3 class="detail-subhead">Jejak indikasi ${trail.jumlah_hari} hari</h3>
    <div class="aw-trail" role="img" aria-label="Level harian tersimpan ${escapeHtml(shortDate(start))} sampai ${escapeHtml(shortDate(trail.sampai))}: ${stored} hari tersimpan, ${raised} hari Waspada ke atas">${cells.join('')}</div>
    <p class="aw-trail__axis"><span>${escapeHtml(shortDate(start))}</span><span>${escapeHtml(shortDate(trail.sampai))}</span></p>
    <p class="section-note">${stored ? `${stored} dari ${trail.jumlah_hari} hari punya level tersimpan; ${raised} di antaranya Waspada ke atas.` : 'Belum ada level tersimpan dalam rentang ini.'} Kotak bergaris = tidak ada run tersimpan untuk hari itu, bukan Normal.${versionNote}</p>
    ${table}`;
}

function indicationHtml(summary) {
  const { indikasi, bahaya, jejak_indikasi: trail } = summary;
  const noun = hazardNoun(bahaya.id);
  if (indikasi.status !== 'ada') {
    const title = { kedaluwarsa: 'Indikasi terakhir sudah lewat', belum_ada: 'Indikasi belum tersedia', tanpa_data: 'Tanpa data prakiraan', tidak_tercakup: 'Wilayah belum tercakup', gagal: 'Indikasi gagal dimuat' }[indikasi.status] ?? 'Indikasi belum tersedia';
    const run = indikasi.run ? ` Run terakhir: ${escapeHtml(formatDayClock(indikasi.run.finished_at))}, aturan ${escapeHtml(indikasi.run.rules_version)}.` : '';
    return section(
      'Indikasi SIGAP 3 hari',
      noun,
      `<div class="aw-state"><p class="aw-state__title">${escapeHtml(title)}</p><p>${escapeHtml(indikasi.alasan ?? '')}${run} Sebaran kelas di atas tidak bergantung pada bagian ini.</p></div>
       ${trailHtml(trail)}`,
      { id: 'indikasi' },
    );
  }
  const days = indikasi.hari
    .map((d) => {
      const peak = d.tanggal === indikasi.puncak && indikasi.level > 0;
      return `
        <div class="rain-day aw-day${peak ? ' is-peak' : ''}">
          <span class="rain-date">${escapeHtml(formatDay(d.tanggal))}${peak ? ' · puncak' : ''}</span>
          <span class="rain-mm">${d.hujan_mm == null ? '–' : num(d.hujan_mm, 1)}<small> mm</small></span>
          ${pill(d.level)}
        </div>`;
    })
    .join('');
  return section(
    'Indikasi SIGAP 3 hari',
    `${noun} · ${indicationPeriod(indikasi)}`,
    `<div class="aw-ind">
       ${pill(indikasi.level)}
       <p class="aw-ind__reason">${escapeHtml(indikasi.alasan.charAt(0).toUpperCase() + indikasi.alasan.slice(1))}.</p>
     </div>
     <div class="rain-days aw-days">${days}</div>
     <p class="section-note">Angka hujan adalah prakiraan di titik penentu tiap hari, bukan rerata wilayah dan bukan pengukuran. Dihitung ${escapeHtml(formatDayClock(indikasi.run.finished_at))} dengan aturan ${escapeHtml(indikasi.run.rules_version)}. Indikasi sistem, bukan peringatan resmi.</p>
     ${explainHtml(indikasi, bahaya.id)}
     ${indikasi.titik ? `<button type="button" class="btn btn-secondary btn-block" data-action="aw-check-point">${icons.pin}Cek risiko di titik penentu</button>` : ''}
     ${trailHtml(trail)}`,
    { id: 'indikasi' },
  );
}

// ---------- Riwayat ----------
// Grafik kolom kecil: satu deret, satu warna. Nilai tertinggi diberi label; sisanya
// terbaca lewat tooltip dan tabel di bawahnya.
export function columnsHtml(values, { labels, tips, ariaLabel, every = 1 }) {
  const max = Math.max(1, ...values);
  const peak = values.indexOf(Math.max(...values));
  const cols = values
    .map(
      (value, i) => `
      <span class="aw-cols__col" data-tip="${escapeHtml(tips[i])}">
        <span class="aw-cols__plot">
          <span class="aw-cols__value">${i === peak && value > 0 ? count(value) : ''}</span>
          <span class="aw-cols__bar" style="height:${value ? Math.max(3, Math.round((value / max) * COLUMN_MAX_PX)) : 0}px"></span>
        </span>
        <span class="aw-cols__label">${i % every === 0 ? escapeHtml(labels[i]) : ''}</span>
      </span>`,
    )
    .join('');
  return `<div class="aw-cols" role="img" aria-label="${escapeHtml(ariaLabel)}" style="--n:${values.length}">${cols}</div>`;
}

// Kalimatnya dari lib/temuan-wilayah.js, sama dengan yang dipakai daftar temuan.
export function readingHtml(summary) {
  const reading = recordsReading(summary);
  if (!reading) return '';
  if (!reading.share) return `<p class="aw-reading">${escapeHtml(reading.verdict)}</p>`;
  return `<p class="aw-reading">${escapeHtml(`${reading.share.charAt(0).toUpperCase()}${reading.share.slice(1)}. ${reading.verdict}`)} Ini deskripsi spasial dari catatan yang dilaporkan, bukan ukuran ketepatan peta bahaya.</p>`;
}

// Baris tabel catatan dalam urutan baca yang sama dengan tabel kelas lain: tinggi dulu.
const byClassOrder = (rows) => [...rows].sort((a, b) => CLASS_ORDER.indexOf(a.kelas) - CLASS_ORDER.indexOf(b.kelas));

// Di bawah batas jumlah catatan, hanya hitungannya yang ditampilkan: persen dan rasio
// dari segelintir catatan mudah terbaca sebagai ukuran ketepatan, padahal bukan.
export function countTable(rows, caption) {
  return `
    <div class="aw-table-scroll"><table class="aw-table">
      <caption>${escapeHtml(caption)}</caption>
      <thead><tr><th scope="col">Kelas di titik catatan</th><th scope="col" class="is-num">Catatan</th><th scope="col" class="is-num">% luas kelas</th></tr></thead>
      <tbody>
        ${byClassOrder(rows).map((row) => `<tr><th scope="row">${classSwatch(row.kelas, 12)}${CLASS_NAMES[row.kelas]}</th><td class="is-num">${count(row.catatan)}</td><td class="is-num">${pct(row.persen_luas)}</td></tr>`).join('')}
      </tbody>
    </table></div>`;
}

export function compareTable(rows, caption) {
  return `
    <div class="aw-table-scroll"><table class="aw-table">
      <caption>${escapeHtml(caption)}</caption>
      <thead><tr><th scope="col">Kelas</th><th scope="col" class="is-num">Catatan</th><th scope="col" class="is-num">% catatan</th><th scope="col" class="is-num">% luas</th><th scope="col" class="is-num">Rasio</th></tr></thead>
      <tbody>
        ${byClassOrder(rows)
          .map(
            (row) => `<tr>
              <th scope="row">${classSwatch(row.kelas, 12)}${CLASS_NAMES[row.kelas]}</th>
              <td class="is-num">${count(row.catatan)}</td>
              <td class="is-num">${pct(row.persen_catatan)}<small> (${row.selang95_persen ? `${pct(row.selang95_persen[0])}–${pct(row.selang95_persen[1])}` : '–'})</small></td>
              <td class="is-num">${pct(row.persen_luas)}</td>
              <td class="is-num">${row.rasio == null ? '–' : num(row.rasio, 2)}</td>
            </tr>`,
          )
          .join('')}
      </tbody>
    </table></div>`;
}

function historyHtml(summary) {
  const { riwayat, wilayah } = summary;
  if (riwayat.status === 'tanpa_inventaris') {
    return section(
      'Riwayat kejadian',
      'banjir',
      `<div class="aw-state"><p class="aw-state__title">Belum ada inventaris banjir bertitik</p><p>${escapeHtml(riwayat.alasan)} Karena itu sebaran kelas banjir di wilayah ini belum bisa dibandingkan dengan kejadian yang tercatat.</p></div>`,
      { id: 'riwayat' },
    );
  }
  const inv = riwayat.inventaris;
  const coverage = inv ? `Seluruh inventaris SIGAP memuat ${count(inv.jumlah)} catatan PVMBG, ${yearOf(inv.awal)}–${yearOf(inv.akhir)}.` : '';
  if (riwayat.status === 'kosong') {
    return section(
      'Catatan longsor di wilayah ini',
      'PVMBG',
      `<div class="aw-state"><p class="aw-state__title">Tidak ada catatan di dalam batas wilayah</p>
         <p>${escapeHtml(coverage)} Tidak adanya catatan tidak berarti tidak pernah terjadi longsor: inventaris hanya memuat kejadian yang dilaporkan dan diperiksa PVMBG.</p></div>`,
      { id: 'riwayat' },
    );
  }
  const first = Number(yearOf(riwayat.rentang.awal));
  const last = Number(yearOf(riwayat.rentang.akhir));
  const perYear = new Map(riwayat.per_tahun.map((y) => [y.tahun, y.jumlah]));
  const years = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const yearValues = years.map((y) => perYear.get(y) ?? 0);
  const yearChart =
    years.length > 1
      ? `<h3 class="detail-subhead">Catatan per tahun</h3>
         ${columnsHtml(yearValues, {
           labels: years.map((y) => `'${String(y).slice(2)}`),
           tips: years.map((y, i) => `${y}: ${count(yearValues[i])} catatan`),
           ariaLabel: `Catatan longsor per tahun, ${first} sampai ${last}`,
           every: years.length > 9 ? 3 : 1,
         })}`
      : '';
  const withMonth = riwayat.jumlah - riwayat.tanpa_bulan;
  const monthChart =
    withMonth >= MIN_RECORDS_FOR_READING
      ? `<h3 class="detail-subhead">Catatan per bulan <small>${count(withMonth)} catatan berbulan</small></h3>
         ${columnsHtml(riwayat.per_bulan, {
           labels: MONTHS.map((m) => m[0]),
           tips: MONTHS.map((m, i) => `${m}: ${count(riwayat.per_bulan[i])} catatan`),
           ariaLabel: 'Catatan longsor per bulan dalam setahun',
         })}
         <p class="section-note">Semua tahun digabung per bulan kalender. ${riwayat.tanpa_bulan ? `${count(riwayat.tanpa_bulan)} catatan hanya mencatat tahun dan tidak ikut dihitung. ` : ''}Pola ini mengikuti kapan kejadian dilaporkan, jadi baca sebagai gambaran, bukan frekuensi longsor sebenarnya.</p>`
      : '';
  const places = riwayat.per_kecamatan?.length
    ? `<h3 class="detail-subhead">Kecamatan dengan catatan terbanyak</h3>
       <ul class="aw-ranks">${riwayat.per_kecamatan.map((k) => `<li><span>${escapeHtml(k.nama)}</span><strong>${count(k.jumlah)}</strong></li>`).join('')}</ul>
       <p class="section-note">Nama kecamatan seperti tertulis di laporan PVMBG. Catatan tanpa nama kecamatan tidak ikut.</p>`
    : '';
  const tableView = `
    <details class="aw-tableview"><summary>Lihat angka per tahun dan per bulan</summary>
      <table class="aw-table"><thead><tr><th scope="col">Tahun</th><th scope="col" class="is-num">Catatan</th></tr></thead>
        <tbody>${riwayat.per_tahun.map((y) => `<tr><th scope="row">${y.tahun}</th><td class="is-num">${count(y.jumlah)}</td></tr>`).join('')}</tbody></table>
      <table class="aw-table"><thead><tr><th scope="col">Bulan</th><th scope="col" class="is-num">Catatan</th></tr></thead>
        <tbody>${MONTHS.map((m, i) => `<tr><th scope="row">${m}</th><td class="is-num">${count(riwayat.per_bulan[i])}</td></tr>`).join('')}</tbody></table>
    </details>`;
  const national = riwayat.nasional
    ? `<details class="aw-tableview"><summary>Pembanding: seluruh Indonesia</summary>
         ${compareTable(riwayat.nasional.banding_luas, `${count(riwayat.nasional.jumlah)} catatan se-Indonesia terhadap luas kelas nasional`)}
         <p class="section-note">Luas kelas nasional dari ringkasan tersimpan (hitung sel utuh). Rasio di atas 1 = catatan lebih rapat daripada sebaran merata menurut luas.</p>
       </details>`
    : '';
  return section(
    'Catatan longsor di wilayah ini',
    `PVMBG · ${first === last ? first : `${first}–${last}`}`,
    `<p class="aw-lead"><strong>${count(riwayat.jumlah)} catatan</strong> gerakan tanah berada di dalam batas ${escapeHtml(wilayah.nama)}, ${escapeHtml(recordYears(riwayat))}.</p>
     ${
       riwayat.banding_luas
         ? riwayat.jumlah < MIN_RECORDS_FOR_READING
           ? countTable(riwayat.banding_luas, 'Catatan menurut kelas di titiknya')
           : compareTable(riwayat.banding_luas, 'Catatan menurut kelas di titiknya, terhadap luas kelas')
         : ''
     }
     ${readingHtml(summary)}
     ${yearChart}${monthChart}${places}${tableView}${national}
     <p class="section-note">${escapeHtml(coverage)} Inventaris hanya memuat kejadian yang dilaporkan dan diperiksa PVMBG; lokasi sebagian catatan hanya setepat desa.</p>`,
    { id: 'riwayat' },
  );
}

// ---------- Kelas terhadap medan ----------
// Grafik rentang: satu baris per kelas pada sumbu yang sama. Batang = kuartil pertama
// sampai ketiga (separuh sel di tengah), garis tegak = nilai tengah. Angka di kanan
// adalah nilai tengahnya; rentangnya ada di tooltip dan di tabel.
function rangeHtml(rows, key, { text, number, floor, ariaLabel }) {
  const drawn = rows.filter((row) => row[key]);
  const max = axisMax(Math.max(0, ...drawn.map((row) => row[key].q3)), floor);
  const at = (value) => Math.max(0, Math.min(100, (100 * value) / max));
  const lines = rows
    .map((row) => {
      const label = `<span class="aw-range__label">${row.id === WHOLE_REGION ? '' : classSwatch(row.id, 12)}${escapeHtml(row.label)}</span>`;
      const q = row[key];
      if (!q) {
        return `<div class="aw-range__row is-short">${label}<span class="aw-range__none">${count(row.cells)} sel, terlalu sedikit untuk diringkas</span></div>`;
      }
      const tip = `${row.label}: nilai tengah ${text(q.median)}; separuh sel di antara ${text(q.q1)} dan ${text(q.q3)} (${count(row.cells)} sel)`;
      return `
        <div class="aw-range__row${row.id === WHOLE_REGION ? ' is-whole' : ''}" data-tip="${escapeHtml(tip)}">
          ${label}
          <span class="aw-range__track">
            <i class="aw-range__bar" style="left:${at(q.q1).toFixed(2)}%;width:${(at(q.q3) - at(q.q1)).toFixed(2)}%${row.color ? `;--c:${row.color}` : ''}"></i>
            <i class="aw-range__mid" style="left:${at(q.median).toFixed(2)}%"></i>
          </span>
          <span class="aw-range__value">${text(q.median)}</span>
        </div>`;
    })
    .join('');
  const spoken = drawn.map((row) => `${row.label} nilai tengah ${text(row[key].median)}, kuartil ${text(row[key].q1)} sampai ${text(row[key].q3)}`).join('; ');
  return `
    <div class="aw-range" role="img" aria-label="${escapeHtml(`${ariaLabel}: ${spoken}`)}">
      ${lines}
      <div class="aw-range__axis" aria-hidden="true"><span></span><span class="aw-range__ticks"><span>0</span><span>${number(max / 2)}</span><span>${number(max)}</span></span><span></span></div>
    </div>`;
}

export const TERRAIN_KEY = 'Batang = separuh sel di tengah (kuartil pertama sampai ketiga); garis tegak = nilai tengah.';

// Mengapa bagian medan gagal, menurut alasan dari server (atau dari pemeriksaan di
// browser: jawaban untuk wilayah atau bahaya lain tidak dipakai).
export const TERRAIN_FAILURES = {
  elevasi_tidak_tersedia: 'Server belum berhasil mengambil data elevasi, jadi ketinggian dan lereng tiap kelas belum bisa dihitung.',
  terlalu_berat: 'Wilayah ini terlalu berat dihitung server saat ini.',
  tidak_cocok: 'Jawaban server untuk bagian ini bukan untuk wilayah dan bahaya yang sedang dibuka, jadi tidak dipakai.',
};
export const terrainFailure = (reason) => TERRAIN_FAILURES[reason] ?? 'Ketinggian dan lereng tiap kelas gagal dimuat.';

// Mengapa bagian medan tidak memuat angka walau hitungannya selesai: raster kelasnya
// belum dimuat, wilayahnya lebih kecil dari satu sel, atau selnya terlalu sedikit.
// null bila angkanya ada.
export function terrainGap(summary, terrain) {
  if (terrain.status === 'belum_dimuat') return 'Raster kelas bahaya ini belum dimuat, jadi belum ada kelas untuk dibandingkan dengan medan.';
  if (terrain.status === 'tanpa_sel') return 'Wilayah ini lebih kecil dari satu sel raster kelas, jadi tidak ada sel untuk diringkas.';
  if (terrainParts(summary, terrain)) return null;
  return `Wilayah ini hanya punya ${count(terrain.seluruh.sel)} sel raster kelas, terlalu sedikit untuk diringkas (paling sedikit ${count(terrain.min_sel_kelas)} sel).`;
}

function terrainHtml(state) {
  const { summary, terrain, terrainState, terrainReason } = state;
  const hazardId = summary.bahaya.id;
  const title = 'Kelas terhadap medan';
  const wrap = (body) => section(title, `${hazardNoun(hazardId)} · SRTM`, body, { id: 'medan' });
  if (terrainState === 'gagal') {
    return wrap(
      `<div class="aw-state">
         <p class="aw-state__title">Bagian ini belum tersedia</p>
         <p>${escapeHtml(terrainFailure(terrainReason))} Bagian lain di panel ini tetap berlaku.</p>
         <button type="button" class="btn btn-secondary" data-action="aw-terrain-retry">${icons.refresh}Coba lagi</button>
       </div>`,
    );
  }
  if (!terrain) {
    return wrap(
      `<div aria-busy="true">
         <p class="aw-empty">Menghitung ketinggian dan lereng tiap kelas…</p>
         <div class="skeleton skeleton--meter"></div><div class="skeleton skeleton--meter"></div><div class="skeleton skeleton--meter"></div>
       </div>`,
    );
  }
  // Tidak ada yang bisa diringkas: grafik dan tabelnya tidak akan memuat apa-apa.
  const gap = terrainGap(summary, terrain);
  if (gap) return wrap(`<p class="aw-empty">${escapeHtml(gap)}</p>`);
  const parts = terrainParts(summary, terrain);
  return wrap(
    `<p class="aw-lead">${parts.lead}</p>
     ${parts.charts}
     <p class="section-note">${TERRAIN_KEY}</p>
     <p class="section-note">${parts.note}</p>
     <details class="aw-tableview"><summary>Lihat sebagai tabel</summary>
       ${parts.table}
       <p class="section-note"><a href="/api/analisis-wilayah/${encodeURIComponent(summary.wilayah.kode)}/medan?bahaya=${encodeURIComponent(hazardId)}" target="_blank" rel="noopener">Buka data JSON bagian ini</a></p>
     </details>`,
  );
}

// Isi bagian medan dalam potongan (kalimat pembuka, dua grafik rentang, tabel, catatan
// cara hitung), dipakai panel dan infografis berseri supaya angka dan kalimatnya sama.
// Bagian ini menyebut nilainya saja; kelas mana yang nilainya lebih besar tidak ditulis
// sebagai kalimat (lib/medan-kelas.js). null bila medan belum terhitung atau tidak ada
// baris yang selnya cukup untuk diringkas.
export function terrainParts(summary, terrain) {
  if (terrain?.status !== 'ada') return null;
  const hazardId = summary.bahaya.id;
  const reading = terrainReading(terrain, hazardId);
  const { rows, focus, contrast, lead, subject } = reading;
  if (!subject) return null;
  const noun = hazardNoun(hazardId);
  const name = (row) => (row.id === WHOLE_REGION ? 'seluruh sel wilayah' : row.id === 'tanpa_kelas' ? 'sel tanpa kelas' : `sel kelas ${row.label.toLowerCase()}`);
  // Ukuran yang disebut lebih dulu mengikuti bahayanya: lereng untuk longsor, ketinggian untuk banjir.
  const pair = (row, strong) => {
    const [a, b] = lead === 'elev' ? [elevationText(row.elev.median), slopeText(row.slope.median)] : [slopeText(row.slope.median), elevationText(row.elev.median)];
    return strong ? `<strong>${a}</strong> dan <strong>${b}</strong>` : `${a} dan ${b}`;
  };
  const measures = lead === 'elev' ? 'ketinggian dan lereng' : 'lereng dan ketinggian';
  let leadHtml;
  if (!focus) {
    leadHtml = `Tidak ada kelas ${escapeHtml(noun)} yang selnya cukup untuk diringkas. Nilai tengah ${measures} ${name(subject)}: ${pair(subject, true)}.`;
  } else {
    leadHtml = `Nilai tengah ${measures} ${name(focus)}: ${pair(focus, true)}. Untuk ${name(contrast)}: ${pair(contrast, false)}.`;
  }
  const slope = rangeHtml(rows, 'slope', { text: slopeText, number: slopeNumber, floor: 5, ariaLabel: 'Lereng sel tiap kelas dalam derajat' });
  const elev = rangeHtml(rows, 'elev', { text: elevationText, number: elevationNumber, floor: 10, ariaLabel: 'Ketinggian sel tiap kelas dalam meter' });
  // Ukuran yang disebut lebih dulu juga digambar lebih dulu.
  const chartList = [
    { title: 'Lereng', unit: 'derajat', html: slope },
    { title: 'Ketinggian', unit: 'meter', html: elev },
  ];
  if (lead === 'elev') chartList.reverse();
  const charts = chartList.map((chart) => `<h3 class="detail-subhead">${chart.title} <small>${chart.unit}</small></h3>${chart.html}`).join('');
  const cell = (q, number) => (q ? `${number(q.median)}<small> (${number(q.q1)}–${number(q.q3)})</small>` : '–');
  const table = `
      <div class="aw-table-scroll"><table class="aw-table">
        <caption>Nilai tengah (kuartil pertama–ketiga) dari nilai per sel</caption>
        <thead><tr><th scope="col">Kelas</th><th scope="col" class="is-num">Sel</th><th scope="col" class="is-num">Ketinggian (m)</th><th scope="col" class="is-num">Lereng (°)</th></tr></thead>
        <tbody>
          ${rows.map((row) => `<tr><th scope="row">${row.id === WHOLE_REGION ? '' : classSwatch(row.id, 12)}${escapeHtml(row.label)}</th><td class="is-num">${count(row.cells)}</td><td class="is-num">${cell(row.elev, elevationNumber)}</td><td class="is-num">${cell(row.slope, slopeNumber)}</td></tr>`).join('')}
        </tbody>
      </table></div>`;
  const sample =
    terrain.langkah_contoh > 1
      ? `Wilayah ini diambil contoh tiap sel ke-${count(terrain.langkah_contoh)} ke timur dan ke utara: ${count(terrain.seluruh.sel)} sel.`
      : `${count(terrain.seluruh.sel)} sel dihitung.`;
  const note = `Tiap sel raster kelas (±${summary.bahaya.resolusi_m} m) mendapat rata-rata ketinggian dan lereng dari piksel elevasi ±${count(terrain.piksel_m)} m di dalamnya (Terrain Tiles; di Indonesia dari SRTM). Pada piksel sebesar itu lereng terhitung lebih landai daripada di lapangan, jadi angkanya untuk membandingkan kelas, bukan lereng setempat. ${sample} Ini gambaran letak kelas, bukan penjelasan sebab dan bukan model kerawanan.`;
  return { lead: leadHtml, charts, chartList, table, note, reading };
}

// ---------- Banjir × longsor ----------
function overlapHtml(overlap, state) {
  if (state === 'belum_dimuat') return section('Kelas tinggi banjir dan longsor', '', '<p class="aw-empty">Luas gabungan belum tersedia karena peta kelas banjir dan longsor belum lengkap.</p>', { id: 'gabungan' });
  if (state === 'gagal') return section('Kelas tinggi banjir dan longsor', '', '<p class="aw-empty">Luas gabungan gagal dimuat. Bagian lain tetap berlaku.</p>', { id: 'gabungan' });
  if (!overlap) return section('Kelas tinggi banjir dan longsor', '', '<p class="aw-empty">Menghitung luas gabungan…</p>', { id: 'gabungan' });
  const floodOnly = Math.max(0, overlap.banjir_tinggi.luas_km2 - overlap.irisan.luas_km2);
  const slideOnly = Math.max(0, overlap.longsor_tinggi.luas_km2 - overlap.irisan.luas_km2);
  const rest = Math.max(0, overlap.luas_wilayah_km2 - overlap.gabungan.luas_km2);
  const parts = [
    { key: 'banjir', label: 'Banjir tinggi saja', value: floodOnly },
    { key: 'irisan', label: 'Tinggi di keduanya', value: overlap.irisan.luas_km2 },
    { key: 'longsor', label: 'Longsor tinggi saja', value: slideOnly },
    { key: 'sisa', label: 'Di luar kelas tinggi keduanya', value: rest },
  ];
  const share = (value) => (overlap.luas_wilayah_km2 ? (100 * value) / overlap.luas_wilayah_km2 : 0);
  const bar = parts
    .filter((p) => p.value > 0)
    .map((p) => `<span class="aw-split__seg aw-set--${p.key}" style="flex-grow:${p.value}" data-tip="${escapeHtml(`${p.label}: ${km2(p.value)} km² (${pct(share(p.value))}%)`)}"></span>`)
    .join('');
  return section(
    'Kelas tinggi banjir dan longsor',
    'luas gabungan',
    `<p class="aw-lead"><strong>${pct(overlap.gabungan.persen_wilayah)}%</strong> wilayah (${km2(overlap.gabungan.luas_km2)} km²) berada di kelas tinggi banjir, longsor, atau keduanya.</p>
     <div class="aw-split" role="img" aria-label="Pembagian wilayah menurut kelas tinggi banjir dan longsor">${bar}</div>
     <ul class="aw-sets">
       ${parts.map((p) => `<li><span class="aw-key aw-set--${p.key}"></span><span>${escapeHtml(p.label)}</span><span class="aw-sets__km">${km2(p.value)}<small> km²</small></span><span class="aw-sets__pct">${pct(share(p.value))}%</span></li>`).join('')}
     </ul>
     <p class="section-note">Gabungan = banjir tinggi ${km2(overlap.banjir_tinggi.luas_km2)} + longsor tinggi ${km2(overlap.longsor_tinggi.luas_km2)} − irisan ${km2(overlap.irisan.luas_km2)} km². Kedua raster memakai grid yang sama, jadi irisannya dihitung langsung. Menjumlahkan dua persentase saja akan menghitung irisan dua kali.</p>`,
    { id: 'gabungan' },
  );
}

// ---------- Fasilitas ----------
function facilitiesHtml(summary) {
  const { fasilitas, bahaya } = summary;
  const noun = hazardNoun(bahaya.id);
  if (fasilitas.status !== 'ada') {
    return section('Fasilitas di dalam wilayah', 'OpenStreetMap', '<p class="aw-empty">Tidak ada tempat evakuasi atau fasilitas penting yang terpetakan di OpenStreetMap untuk wilayah ini. Itu keterbatasan peta, bukan bukti fasilitasnya tidak ada.</p>', { id: 'fasilitas' });
  }
  // Tanpa kelas tinggi di wilayahnya, yang ditulis jumlahnya saja (lihat facilityReading).
  const reading = facilityReading(summary);
  const rows = fasilitas.per_kategori
    .map(
      (k) => `<tr><th scope="row">${escapeHtml(FACILITY_KINDS[k.kategori]?.label ?? k.kategori)}</th><td class="is-num">${count(k.jumlah)}</td><td class="is-num">${count(k.tinggi)}</td><td class="is-num">${count(k.tanpa_kelas)}</td></tr>`,
    )
    .join('');
  return section(
    'Fasilitas di dalam wilayah',
    'OpenStreetMap',
    `<p class="aw-lead">${
      reading.counted
        ? `<strong>${count(fasilitas.di_kelas_tinggi)} dari ${count(fasilitas.jumlah)}</strong> fasilitas yang terpetakan berada di sel kelas ${escapeHtml(noun)} tinggi.`
        : `<strong>${count(fasilitas.jumlah)}</strong> fasilitas terpetakan di dalam wilayah ini; ${escapeHtml(reading.why)}.`
    }</p>
     <div class="aw-table-scroll"><table class="aw-table">
       <thead><tr><th scope="col">Jenis</th><th scope="col" class="is-num">Jumlah</th><th scope="col" class="is-num">Kelas tinggi</th><th scope="col" class="is-num">Tanpa kelas</th></tr></thead>
       <tbody>${rows}</tbody>
     </table></div>
     <p class="section-note">Kelas dibaca dari raster ±${bahaya.resolusi_m} m di titik fasilitas. OpenStreetMap tidak lengkap di semua daerah, dan angka ini bukan jumlah penduduk terpapar. Tidak ada lokasi yang dijamin bebas bahaya.</p>`,
    { id: 'fasilitas' },
  );
}

// ---------- Bandingkan ----------
function meter(value, max, cls = '') {
  const width = max > 0 ? Math.max(0, Math.min(100, (100 * value) / max)) : 0;
  return `<span class="aw-meter ${cls}"><i style="width:${width}%"></i></span>`;
}

function compareHtml(summary, compare, regions) {
  const options = (regions ?? [])
    .filter((r) => r.kode !== summary.wilayah.kode)
    .map((r) => `<option value="${escapeHtml(r.kode)}"${compare?.kode === r.kode ? ' selected' : ''}>${escapeHtml(r.nama)} · ${escapeHtml(r.provinsi ?? '')}</option>`)
    .join('');
  const picker = `
    <label class="aw-field">
      <span>Wilayah pembanding</span>
      <select data-action="aw-compare"${regions ? '' : ' disabled'}>
        <option value="">${regions ? 'Pilih kab/kota…' : 'Memuat daftar wilayah…'}</option>
        ${options}
      </select>
    </label>`;
  let body = '<p class="section-note">Pilih kab/kota lain untuk membandingkan luas dan bagian kelas tinggi. Keduanya perlu dilihat: wilayah yang lebih besar bisa punya kelas tinggi lebih luas tetapi bagiannya lebih kecil.</p>';
  if (compare?.error) body = `<p class="aw-empty">Wilayah pembanding gagal dimuat: ${escapeHtml(compare.error)}</p>`;
  else if (compare?.loading) body = '<p class="aw-empty">Menghitung sebaran kelas wilayah pembanding…</p>';
  else if (compare?.summary) {
    const a = summary;
    const b = compare.summary;
    const ha = highClass(a.bahaya);
    const hb = highClass(b.bahaya);
    if (!ha || !hb) body = '<p class="aw-empty">Kelas bahaya salah satu wilayah belum tersedia, jadi tidak bisa dibandingkan.</p>';
    else {
      const maxKm = Math.max(ha.luas_km2, hb.luas_km2);
      const maxPct = Math.max(ha.persen_wilayah, hb.persen_wilayah);
      const row = (s, h) => `
        <div class="aw-cmp__row">
          <p class="aw-cmp__name">${escapeHtml(s.wilayah.nama)}<small>${escapeHtml(s.wilayah.provinsi?.nama ?? '')} · ${km2(s.wilayah.luas_km2)} km²</small></p>
          <div class="aw-cmp__measure"><span>Luas</span>${meter(h.luas_km2, maxKm)}<strong>${km2(h.luas_km2)}<small> km²</small></strong></div>
          <div class="aw-cmp__measure"><span>Bagian</span>${meter(h.persen_wilayah, maxPct)}<strong>${pct(h.persen_wilayah)}%</strong></div>
        </div>`;
      // Dibandingkan pada angka yang tampil: dua angka yang tertulis sama tidak disebut "lebih besar".
      const order = compareHigh(ha, hb);
      const [wider, larger] = [order.wider, order.larger].map((side) => (side ? { a, b }[side] : null));
      let reading;
      if (wider && larger && wider !== larger) {
        reading = `${wider.wilayah.nama} punya kelas tinggi lebih luas, tetapi bagiannya terhadap seluruh wilayah lebih besar di ${larger.wilayah.nama}. Ukuran wilayah ikut menentukan urutannya.`;
      } else if (wider && larger) {
        reading = `${wider.wilayah.nama} lebih besar di kedua ukuran: luas kelas tinggi dan bagiannya terhadap wilayah.`;
      } else if (!wider && !larger) reading = 'Kedua wilayah sama pada kedua ukuran.';
      else reading = 'Kedua wilayah sama pada salah satu ukuran.';
      body = `
        <div class="aw-cmp" aria-label="Kelas ${escapeHtml(hazardNoun(a.bahaya.id))} tinggi di dua wilayah">${row(a, ha)}${row(b, hb)}</div>
        <p class="aw-reading">${escapeHtml(reading)}</p>
        <p class="section-note">Kelas ${escapeHtml(hazardNoun(a.bahaya.id))} tinggi, cara hitung yang sama untuk kedua wilayah. Batang tiap ukuran berskala ke nilai yang lebih besar.</p>`;
    }
  }
  return section('Bandingkan dengan wilayah lain', '', `${picker}${body}`, { id: 'banding' });
}

// ---------- Metode, sumber, catatan ----------
// Langkah metode, satu hitungan untuk diperiksa, dan tabel dua cara hitung luas:
// dipakai panel dan halaman metode infografis berseri.
export function methodParts(summary) {
  const { bahaya, wilayah } = summary;
  const high = highClass(bahaya);
  const stored = bahaya.ringkasan_tersimpan;
  const calc = high
    ? `<p class="aw-calc"><span>Satu hitungan untuk diperiksa</span>
         <code>${km2(high.luas_km2)} km² ÷ ${km2(wilayah.luas_km2)} km² × 100 = ${pct(high.persen_wilayah)}%</code>
         <small>kelas tinggi ÷ luas wilayah. Dengan empat desimal: ${num(high.luas_km2, 4)} ÷ ${num(wilayah.luas_km2, 4)}.</small></p>`
    : '';
  const storedHtml = stored && bahaya.kelas
    ? `<table class="aw-table">
         <caption>Dua cara hitung luas kelas (km²): panel ini memotong sel di batas; ringkasan nasional menghitung sel utuh</caption>
         <thead><tr><th scope="col">Kelas</th><th scope="col" class="is-num">Potong di batas</th><th scope="col" class="is-num">Sel utuh</th></tr></thead>
         <tbody>
           ${['tinggi', 'sedang', 'rendah'].map((id) => `<tr><th scope="row">${classMeta(id).label}</th><td class="is-num">${km2(bahaya.kelas.find((k) => k.id === id).luas_km2)}</td><td class="is-num">${km2(stored[`${id}_km2`])}</td></tr>`).join('')}
           <tr><th scope="row">Jumlah berkelas</th><td class="is-num">${km2(bahaya.berkelas_km2)}</td><td class="is-num">${km2(stored.berkelas_km2)}</td></tr>
           <tr><th scope="row">Luas wilayah</th><td class="is-num" colspan="2">${km2(wilayah.luas_km2)}</td></tr>
         </tbody>
       </table>
       <p class="section-note">${
         stored.melebihi_wilayah
           ? `Di wilayah ini hitungan sel utuh (${km2(stored.berkelas_km2)} km²) melebihi luas geometrinya (${km2(wilayah.luas_km2)} km²): sel di tepi dihitung penuh walau sebagian di luar batas, dan luas sel memakai satu lintang. Angka di panel ini memakai potongan di batas, jadi tidak bisa melebihi luas wilayah.`
           : 'Hitungan sel utuh menghitung setiap sel yang pusatnya di dalam wilayah sebagai sel penuh. Cara itu cepat untuk 514 kab/kota, tetapi di tepi wilayah bisa lebih atau kurang. Ringkasan nasional itu tetap dipakai tab Sintesis dan tidak diubah.'
       }</p>`
    : '';
  const steps = `
    <ol class="aw-method">
       <li><strong>Sumber.</strong> Indeks bahaya ${escapeHtml(hazardNoun(bahaya.id))} InaRISK BNPB, disimpan sebagai raster kelas ±${bahaya.resolusi_m} m (${num(bahaya.resolusi_derajat, 3)}°).</li>
       <li><strong>Batas kajian.</strong> ${escapeHtml(wilayah.nama)} menurut batas Kepmendagri 2025; luasnya dihitung geodesik dari geometri itu.</li>
       <li><strong>Pemotongan.</strong> Sel yang menyentuh wilayah dijadikan poligon per kelas, lalu dipotong tepat di garis batas.</li>
       <li><strong>Luas.</strong> Luas geodesik tiap poligon kelas; sisanya menjadi tanpa kelas. Persen selalu terhadap luas seluruh wilayah.</li>
       <li><strong>Peta.</strong> Poligon yang sama digambar di peta, jadi peta dan angka tidak bisa berbeda.</li>
     </ol>`;
  return { steps, calc, stored: storedHtml };
}

function methodHtml(summary) {
  const { steps, calc, stored } = methodParts(summary);
  return section('Metode', '', `${steps}${calc}${stored}`, { id: 'metode' });
}

// Sumber elevasi ikut hanya bila bagian medan memang tampil dengan angkanya: sumber
// itu datang dari jawaban bagian medan sendiri, bukan dari ringkasan wilayah.
function sourcesHtml(summary, terrain) {
  const notes = summary.kualitas.map((k) => `<li>${escapeHtml(k.pesan)}</li>`).join('');
  const sources = usedSources(summary, terrain)
    .map((s) => `<li><a href="${escapeHtml(s.tautan)}" target="_blank" rel="noopener">${escapeHtml(s.lembaga)}${icons.external}</a><span>${escapeHtml(s.produk)}</span></li>`)
    .join('');
  return `
    ${section('Batas tafsir', '', `<ul class="aw-notes">${notes}</ul>`, { id: 'kualitas' })}
    ${section('Sumber data', '', `<ul class="source-list aw-sources">${sources}</ul>
      <p class="section-note">Halaman ini disusun ${escapeHtml(formatDayClock(summary.dibuat_pada))}. Kelas bahaya dan batas wilayah berubah hanya saat data dasar dimuat ulang; indikasi mengikuti run terakhir.</p>`, { id: 'sumber' })}`;
}

function actionsHtml(summary) {
  const api = `/api/analisis-wilayah/${encodeURIComponent(summary.wilayah.kode)}?bahaya=${encodeURIComponent(summary.bahaya.id)}`;
  return `
    <div class="aw-actions">
      <button type="button" class="btn btn-secondary" data-action="aw-copy">${icons.copy}<span>Salin ringkasan</span></button>
      <button type="button" class="btn btn-secondary" data-action="aw-csv">${icons.download}<span>Unduh tabel CSV</span></button>
      <a class="btn btn-secondary" href="${api}" target="_blank" rel="noopener">${icons.external}<span>Buka data JSON</span></a>
    </div>`;
}

// ---------- Kerangka ----------
function headerHtml({ title, place, status = '' }) {
  return `
    <header class="detail-header">
      <button type="button" class="icon-btn" data-action="aw-close" aria-label="Tutup analisis wilayah" title="Kembali">${icons.arrowLeft}</button>
      <div class="detail-heading">
        <p class="detail-eyebrow">Analisis wilayah</p>
        <h1 class="detail-title" tabindex="-1">${escapeHtml(title)}</h1>
        ${place ? `<p class="detail-place">${escapeHtml(place)}</p>` : ''}
        <p class="detail-status" role="status">${escapeHtml(status)}</p>
      </div>
    </header>`;
}

function barHtml(hazardId, { ready }) {
  return `
    <div class="aw-bar">
      <div class="sx-seg" role="group" aria-label="Jenis bahaya">
        ${HAZARD_OPTIONS.map((h) => `<button type="button" data-hazard="${h.id}" aria-pressed="${h.id === hazardId}">${escapeHtml(h.label)}</button>`).join('')}
      </div>
      <div class="aw-bar__actions">
        <button type="button" class="btn btn-primary" data-action="aw-story"${ready ? '' : ' disabled'}>${icons.play}<span>Putar cerita</span></button>
        <button type="button" class="btn btn-secondary" data-action="aw-print"${ready ? '' : ' disabled'}>${icons.printer}<span>Infografis</span></button>
      </div>
    </div>`;
}

const placeLine = (wilayah) =>
  [wilayah.provinsi?.nama, `${km2(wilayah.luas_km2)} km²`, wilayah.bagian > 1 ? `${count(wilayah.bagian)} bagian` : null, `kode ${wilayah.kode}`].filter(Boolean).join(' · ');

// handlers: onClose, onHazard(id), onHighlight(classId|null), onPatterns(bool),
// onStory, onPrint, onCheckPoint, onCompare(kode|null), onRetry, onTerrainRetry.
// Wadah bagian "Faktor kerawanan longsor". Isinya dimiliki features/faktor-wilayah.js,
// yang memasang elemennya ke wadah ini sesudah tiap penyusunan panel (onMounted), jadi
// pilihan lapisan dan sorotan pengguna tidak hilang saat data lain tiba.
const factorSlotHtml = (state) =>
  state.hazardId === 'longsor' ? section('Faktor kerawanan longsor', 'lima parameter · satu batas', '<div data-faktor-slot></div>', { id: 'faktor' }) : '';

export function createRegionPanel(view, handlers) {
  let current = null;
  const tip = document.createElement('div');
  tip.className = 'aw-tip';
  tip.hidden = true;

  const body = () => view.querySelector('.aw-body');
  const focusTitle = () => view.querySelector('.detail-title')?.focus({ preventScroll: true });

  function mount(html) {
    view.innerHTML = html;
    view.append(tip);
    tip.hidden = true;
    // Bagian yang elemennya dimiliki modul lain (faktor kerawanan longsor) dipasang lagi.
    handlers.onMounted?.(view);
  }

  // Bagian pertama yang masih terlihat di panel, dan letaknya di layar. Dipakai sebagai
  // jangkar saat panel disusun ulang di tempat: hitungan yang tiba belakangan (medan,
  // luas gabungan) mengubah tinggi bagiannya, dan bagian yang sedang dibaca di bawahnya
  // tidak boleh ikut bergeser.
  function anchorSection() {
    const box = body()?.getBoundingClientRect();
    if (!box) return null;
    for (const el of view.querySelectorAll('[data-section]')) {
      const rect = el.getBoundingClientRect();
      if (rect.bottom > box.top + 1) return { id: el.dataset.section, top: rect.top };
    }
    return null;
  }

  function sectionsHtml(state) {
    const { summary } = state;
    const parts = [
      findingHtml(summary),
      findingsHtml(state),
      classesHtml(summary, state),
      factorSlotHtml(state),
      indicationHtml(summary),
      historyHtml(summary),
      terrainHtml(state),
      overlapHtml(state.overlap, state.overlapState),
      facilitiesHtml(summary),
      compareHtml(summary, state.compare, state.regions),
      methodHtml(summary),
      sourcesHtml(summary, state.terrainState === 'siap' ? state.terrain : null),
      actionsHtml(summary),
    ];
    return parts.join('');
  }

  view.addEventListener('click', (event) => {
    const hazard = event.target.closest('[data-hazard]');
    if (hazard) {
      if (hazard.getAttribute('aria-pressed') !== 'true') handlers.onHazard(hazard.dataset.hazard);
      return;
    }
    const cls = event.target.closest('[data-class]');
    if (cls) {
      handlers.onHighlight(cls.getAttribute('aria-pressed') === 'true' ? null : cls.dataset.class);
      return;
    }
    const jump = event.target.closest('[data-jump]');
    if (jump) {
      // Dari sebuah temuan ke bagian yang memuat rinciannya; fokus ikut pindah ke judulnya.
      const heading = view.querySelector(`[data-section="${jump.dataset.jump}"] h2`);
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.scrollIntoView({ block: 'start', behavior: 'instant' });
        heading.focus({ preventScroll: true });
      }
      return;
    }
    const button = event.target.closest('[data-action]');
    const action = button?.dataset.action;
    if (action === 'aw-close') handlers.onClose();
    else if (action === 'aw-story') handlers.onStory();
    else if (action === 'aw-print') handlers.onPrint();
    else if (action === 'aw-check-point') handlers.onCheckPoint();
    else if (action === 'aw-retry') handlers.onRetry();
    else if (action === 'aw-refresh') handlers.onRefresh();
    else if (action === 'aw-terrain-retry') handlers.onTerrainRetry();
    else if (action === 'aw-copy' && current?.summary) {
      const label = button.querySelector('span');
      handlers.onCopy().then(
        () => (label.textContent = 'Tersalin'),
        () => (label.textContent = 'Gagal menyalin'),
      );
    } else if (action === 'aw-csv' && current?.summary) {
      const url = URL.createObjectURL(new Blob([`﻿${classCsv(current.summary)}`], { type: 'text/csv;charset=utf-8' }));
      const link = Object.assign(document.createElement('a'), { href: url, download: `sigap-kelas-${current.summary.bahaya.id}-${current.summary.wilayah.kode}.csv` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1_000);
    }
  });
  view.addEventListener('change', (event) => {
    const action = event.target.dataset.action;
    if (action === 'aw-compare') handlers.onCompare(event.target.value || null);
    else if (action === 'aw-patterns') handlers.onPatterns(event.target.checked);
  });

  // Tooltip grafik: satu elemen untuk semua tanda ber-data-tip di panel.
  view.addEventListener('pointermove', (event) => {
    const mark = event.target.closest?.('[data-tip]');
    if (!mark) {
      tip.hidden = true;
      return;
    }
    tip.textContent = mark.dataset.tip;
    tip.hidden = false;
    const box = view.getBoundingClientRect();
    const width = tip.offsetWidth;
    const x = Math.min(Math.max(8, event.clientX - box.left - width / 2), box.width - width - 8);
    tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(event.clientY - box.top - tip.offsetHeight - 12)}px)`;
  });
  view.addEventListener('pointerleave', () => (tip.hidden = true));

  return {
    // Wilayah baru sedang dimuat: nama (bila sudah diketahui) langsung tampil.
    showLoading({ nama = 'Memuat wilayah…', provinsi = '', hazardId }) {
      current = null;
      mount(`
        ${headerHtml({ title: nama, place: provinsi, status: `Menghitung sebaran kelas ${hazardNoun(hazardId)}…` })}
        ${barHtml(hazardId, { ready: false })}
        <div class="detail-body view-scroll aw-body" aria-busy="true">
          <div class="skeleton skeleton--banner"></div>
          <div class="skeleton skeleton--title"></div>
          <div class="skeleton skeleton--meter"></div><div class="skeleton skeleton--meter"></div><div class="skeleton skeleton--meter"></div>
        </div>`);
      focusTitle();
    },

    showError({ nama = 'Analisis wilayah', hazardId, message }) {
      current = null;
      mount(`
        ${headerHtml({ title: nama })}
        ${barHtml(hazardId, { ready: false })}
        <div class="detail-body view-scroll aw-body">
          <div class="state-card">
            <p><strong>Analisis wilayah gagal dimuat.</strong> ${escapeHtml(message)}</p>
            <button type="button" class="btn btn-primary" data-action="aw-retry">${icons.refresh}Coba lagi</button>
          </div>
        </div>`);
      focusTitle();
    },

    // state: { summary, overlap, overlapState, terrain, terrainState, terrainReason,
    // compare, regions, highlighted, patterns, mapState }
    render(state, { keepScroll = false } = {}) {
      const scroll = keepScroll ? (body()?.scrollTop ?? 0) : 0;
      const anchor = keepScroll ? anchorSection() : null;
      // Saat panel disusun ulang di tempat (data tambahan tiba), rincian yang sedang
      // dibuka dan kendali yang sedang difokus tidak boleh hilang. Rincian dikenali dari
      // bagian dan judulnya, bukan urutannya: bagian yang baru tiba bisa menambah rincian.
      const detailKey = (d) => `${d.closest('[data-section]')?.dataset.section ?? ''}|${d.querySelector('summary')?.textContent.trim() ?? ''}`;
      const openDetails = new Set(keepScroll ? [...view.querySelectorAll('details[open]')].map(detailKey) : []);
      const focused = keepScroll && view.contains(document.activeElement) ? document.activeElement : null;
      const focusKey = focused?.dataset.action ? `[data-action="${focused.dataset.action}"]` : focused?.dataset.class ? `[data-class="${focused.dataset.class}"]` : null;
      const focusSection = focused?.closest('[data-section]')?.dataset.section ?? null;
      current = state;
      const status = state.mapState === 'memuat' ? 'Memuat poligon kelas untuk peta…' : '';
      mount(`
        ${headerHtml({ title: state.summary.wilayah.nama, place: placeLine(state.summary.wilayah), status })}
        ${barHtml(state.summary.bahaya.id, { ready: true })}
        <div class="detail-body view-scroll aw-body">
          ${state.newRun ? `<div class="notice">${icons.info}<span>Indikasi baru sudah dihitung (run ${Number(state.newRun)}). Angka di bawah masih dari run ${Number(state.summary.indikasi.run?.id)}. <button type="button" class="aw-linkbtn" data-action="aw-refresh">Perbarui</button></span></div>` : ''}
          ${state.mapState === 'gagal' ? `<div class="notice">${icons.alert}<span>Poligon kelas untuk peta gagal dimuat. Angka di panel ini tetap berlaku. <button type="button" class="aw-linkbtn" data-action="aw-retry">Muat ulang</button></span></div>` : ''}
          ${sectionsHtml(state)}
        </div>`);
      if (keepScroll) {
        // Tanpa animasi masuk: isi yang sama hanya diperbarui.
        body().classList.add('is-static');
        for (const d of view.querySelectorAll('details')) d.open = openDetails.has(detailKey(d));
        body().scrollTop = scroll;
        const anchored = anchor && view.querySelector(`[data-section="${anchor.id}"]`);
        if (anchored) body().scrollTop += anchored.getBoundingClientRect().top - anchor.top;
        const target = focusKey ? view.querySelector(focusKey) : null;
        if (target) target.focus({ preventScroll: true });
        else if (focusSection) {
          // Kendali yang tadi difokus sudah tidak ada (mis. tombol "Coba lagi" sesudah
          // ditekan): fokus pindah ke judul bagiannya, bukan hilang ke awal halaman.
          const heading = view.querySelector(`[data-section="${focusSection}"] h2`);
          heading?.setAttribute('tabindex', '-1');
          heading?.focus({ preventScroll: true });
        }
      } else {
        [...body().children].forEach((child, index) => child.style.setProperty('--i', String(Math.min(index, 6))));
        focusTitle();
      }
    },

    // Sorotan kelas berubah: cukup tanda di baris kelas, tanpa menyusun ulang panel.
    setHighlight(id) {
      if (current) current.highlighted = id;
      for (const button of view.querySelectorAll('[data-class]')) {
        const on = button.dataset.class === id;
        button.classList.toggle('is-on', on);
        button.setAttribute('aria-pressed', String(on));
      }
    },

    setStatus(text) {
      const status = view.querySelector('.detail-status');
      if (status) status.textContent = text;
    },

    scrollTo(sectionId) {
      view.querySelector(`[data-section="${sectionId}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    },
  };
}
