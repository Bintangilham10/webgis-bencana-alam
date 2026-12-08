// Halaman Statistik (statistik.html): hitungan harian dari GET /api/statistik.
// Grafik batang dibuat dengan HTML biasa (tinggi dalam %), tanpa pustaka grafik.
import '@fontsource-variable/plus-jakarta-sans';
import './styles/base.css';
import './styles/components.css';
import './styles/pengembang.css';
import './styles/statistik.css';
import { getJson } from './lib/api.js';
import { escapeHtml, formatDayClock, formatDecimal, formatNumber } from './lib/format.js';
import { WARNING_LEVEL_STYLES } from './lib/symbology.js';

const body = document.getElementById('st-body');
const lead = document.getElementById('st-lead');
const buttons = [...document.querySelectorAll('[data-hari]')];

const dayLabel = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' });
const shortDay = (d) => dayLabel.format(new Date(`${d}T12:00:00+07:00`));
const sumOf = (arr) => arr.reduce((a, b) => a + b, 0);
const addSeries = (...list) => list[0].map((_, i) => sumOf(list.map((s) => s[i])));
const n = (x) => formatNumber(x);

// Grafik batang harian. `stack` = [{ values, color, label }], digambar bertumpuk.
function bars(days, stack, { unit = '' } = {}) {
  const totals = addSeries(...stack.map((s) => s.values));
  const max = Math.max(1, ...totals);
  const cols = days
    .map((d, i) => {
      const parts = stack
        .filter((s) => s.values[i] > 0)
        .map((s) => `<i style="height:${(100 * s.values[i]) / max}%;background:${s.color}"></i>`)
        .join('');
      const tip = `${shortDay(d)}: ${stack.map((s) => `${s.label} ${n(s.values[i])}`).join(', ')}${unit}`;
      return `<span class="st-col" title="${escapeHtml(tip)}">${parts}</span>`;
    })
    .join('');
  const legend =
    stack.length > 1
      ? `<div class="st-legend">${stack.map((s) => `<span><b style="background:${s.color}"></b>${escapeHtml(s.label)}: ${n(sumOf(s.values))}</span>`).join('')}</div>`
      : '';
  return `
    <div class="st-chart" role="img" aria-label="${escapeHtml(`Grafik harian ${shortDay(days[0])} sampai ${shortDay(days.at(-1))}, tertinggi ${n(max)} per hari`)}">
      <span class="st-max">${n(max)}</span>
      <div class="st-cols">${cols}</div>
    </div>
    <div class="st-axis"><span>${shortDay(days[0])}</span><span>${shortDay(days.at(-1))}</span></div>
    ${legend}`;
}

// Baris angka dengan batang mendatar (persen dari nilai terbesar).
function rows(items, { max = Math.max(1, ...items.map((x) => x.n)), suffix = '' } = {}) {
  return `<ul class="st-rows">${items
    .map(
      (x) => `<li><span class="st-rows__name">${escapeHtml(x.nama)}</span>
        <span class="st-rows__bar"><i style="width:${(100 * x.n) / max}%"></i></span>
        <span class="st-rows__n">${x.label ?? n(x.n) + suffix}</span></li>`,
    )
    .join('')}</ul>`;
}

const since = (iso) => (iso ? `Data sejak ${formatDayClock(iso)}.` : 'Belum ada data.');

function card(title, figure, figureLabel, content, note) {
  return `<section class="st-card">
    <h2>${title}</h2>
    <p class="st-fig"><strong>${figure}</strong> ${figureLabel}</p>
    ${content}
    ${note ? `<p class="st-note">${note}</p>` : ''}
  </section>`;
}

const SEVERITY = [
  ['Minor', 'Minor', WARNING_LEVEL_STYLES[1].color],
  ['Moderate', 'Moderate', '#d6901a'],
  ['Severe', 'Severe', WARNING_LEVEL_STYLES[2].color],
  ['Extreme', 'Extreme', WARNING_LEVEL_STYLES[3].color],
];
const KIND = { gempa: 'Gempa', gunung_api: 'Gunung api', cuaca: 'Cuaca' };
const SOURCE = {
  'bmkg-gempa': 'BMKG gempa',
  'bmkg-cap': 'BMKG peringatan cuaca',
  magma: 'PVMBG MAGMA',
  'usgs-gempa': 'USGS',
  'emsc-gempa': 'EMSC',
  'gfz-gempa': 'GFZ',
  synop: 'Stasiun BMKG (SYNOP)',
  'indikasi-sigap': 'Indikasi SIGAP',
  'osm-fasilitas': 'OpenStreetMap',
};

function render(s) {
  const d = s.days;
  const primary = 'var(--primary)';
  const g = s.gempa;
  const c = s.cuaca;
  const v = s.gunung_api;
  const nt = s.notifikasi;
  const ver = g.verifikasi;

  const quakeCard = card(
    'Gempa BMKG',
    n(g.total),
    `gempa, <strong>${n(g.m5)}</strong> di antaranya M ≥ 5`,
    bars(d, [
      { values: g.deret.m3, color: 'color-mix(in srgb, var(--primary) 45%, transparent)', label: 'M < 4' },
      { values: g.deret.m4, color: primary, label: 'M 4–5' },
      { values: g.deret.m5, color: WARNING_LEVEL_STYLES[2].color, label: 'M ≥ 5' },
    ]) +
      (g.terbesar.length
        ? `<h3>Terbesar</h3>${rows(
            g.terbesar.map((q) => ({ nama: `${formatDayClock(q.waktu)} · ${q.wilayah ?? ''}`, n: q.magnitude, label: `M ${formatDecimal(q.magnitude)}` })),
            { max: 9 },
          )}`
        : '') +
      (ver.m5_lebih_dari_2_hari
        ? `<p class="st-text">Dari ${n(ver.m5_lebih_dari_2_hari)} gempa M ≥ 5 yang berumur lebih dari 2 hari, <strong>${n(ver.cocok_katalog_luar)}</strong> (${Math.round((100 * ver.cocok_katalog_luar) / ver.m5_lebih_dari_2_hari)}%) juga tercatat di USGS, EMSC, atau GFZ.</p>`
        : ''),
    `BMKG mencatat gempa yang dirasakan dan M ≥ 5. ${since(s.data_sejak.gempa)}`,
  );

  const capCard = card(
    'Peringatan dini cuaca BMKG',
    n(c.total),
    `peringatan, rata-rata <strong>${formatDecimal(c.total / d.length)}</strong> per hari`,
    bars(
      d,
      SEVERITY.map(([key, label, color]) => ({ values: c.deret[key] ?? d.map(() => 0), color, label })),
    ) +
      (c.provinsi.length ? `<h3>Provinsi terbanyak</h3>${rows(c.provinsi)}` : '') +
      (c.jenis.length ? `<h3>Jenis peringatan</h3>${rows(c.jenis)}` : ''),
    `Satu peringatan dihitung sekali walau diterbitkan ulang. ${since(s.data_sejak.cuaca)}`,
  );

  const levelNames = ['', 'Normal', 'Waspada', 'Siaga', 'Awas'];
  const volcanoCard = card(
    'Gunung api',
    n(v.level[2] + v.level[3] + v.level[4]),
    `dari ${n(v.dipantau)} gunung api berstatus Waspada ke atas saat ini`,
    rows(
      [4, 3, 2, 1].map((l) => ({ nama: `Level ${['I', 'II', 'III', 'IV'][l - 1]} ${levelNames[l]}`, n: v.level[l] })),
      { max: Math.max(1, v.dipantau) },
    ) + `<p class="st-text"><strong>${n(v.perubahan)}</strong> perubahan level tercatat dalam periode ini.</p>`,
    'Level dari PVMBG (MAGMA).',
  );

  const ind = s.indikasi.deret;
  const indMax = Math.max(1, ...ind.hujan, ...ind.banjir, ...ind.longsor);
  const small = (key, label) => {
    const vals = ind[key];
    const cols = vals.map((x, i) => `<span class="st-col" title="${escapeHtml(`${shortDay(d[i])}: ${x} kab/kota`)}"><i style="height:${(100 * x) / indMax}%;background:var(--primary)"></i></span>`).join('');
    const days = vals.filter((x) => x > 0).length;
    return `<div class="st-small"><h3>${label}</h3><p class="st-text">rata-rata <strong>${formatDecimal(sumOf(vals) / vals.length)}</strong> kab/kota per hari${days ? '' : ' (belum ada)'}</p><div class="st-chart st-chart--small"><span class="st-max">${n(indMax)}</span><div class="st-cols">${cols}</div></div></div>`;
  };
  const outlookCard = card(
    'Indikasi SIGAP 3 hari',
    'Waspada+',
    'kab/kota dengan indikasi Waspada ke atas pada hari pertama prakiraan, per hari',
    `<div class="st-smalls">${small('hujan', 'Hujan lebat')}${small('banjir', 'Banjir')}${small('longsor', 'Tanah longsor')}</div><div class="st-axis"><span>${shortDay(d[0])}</span><span>${shortDay(d.at(-1))}</span></div>`,
    `Satu skala untuk ketiganya. Aturan longsor v1.0 sejak 7 Des 2026 dan banjir v1.1 sejak 8 Des 2026 lebih sering menyala daripada aturan sebelumnya. ${since(s.data_sejak.indikasi)}`,
  );

  const notifCard = card(
    'Notifikasi',
    n(nt.total),
    'notifikasi dibuat',
    bars(d, [
      { values: nt.deret.cuaca, color: 'var(--rain)', label: 'Cuaca' },
      { values: nt.deret.gempa, color: primary, label: 'Gempa' },
      { values: nt.deret.gunung_api, color: WARNING_LEVEL_STYLES[2].color, label: 'Gunung api' },
    ]) +
      (nt.jeda.length
        ? `<h3>Jeda dari waktu sumber sampai tersimpan</h3>${rows(
            nt.jeda.map((j) => ({ nama: `${KIND[j.jenis]} (${n(j.n)})`, n: j.median_menit, label: `median ${formatDecimal(j.median_menit)} mnt · p90 ${formatDecimal(j.p90_menit)}` })),
            { max: Math.max(1, ...nt.jeda.map((j) => j.p90_menit)) },
          )}`
        : ''),
    `Jeda sudah termasuk waktu sumber menerbitkan datanya dan selang SIGAP memeriksa (gempa tiap 1 menit, cuaca tiap 5 menit). ${since(s.data_sejak.notifikasi)}`,
  );

  const sys = s.sistem.filter((x) => SOURCE[x.sumber]);
  const systemCard = card(
    'Keandalan sinkronisasi',
    sys.length ? `${formatDecimal((100 * sumOf(sys.map((x) => x.berhasil))) / Math.max(1, sumOf(sys.map((x) => x.jalan))))}%` : '–',
    `dari ${n(sumOf(sys.map((x) => x.jalan)))} kali sinkronisasi berhasil`,
    rows(
      sys.map((x) => ({ nama: `${SOURCE[x.sumber]} · ${n(x.jalan)}×`, n: x.persen, label: `${formatDecimal(x.persen)}%` })),
      { max: 100 },
    ),
    `Gagal biasanya karena sumber sedang tidak bisa dihubungi. ${since(s.data_sejak.sistem)}`,
  );

  lead.textContent = `Hitungan harian ${shortDay(s.dari)} sampai ${shortDay(s.sampai)} dari data yang disimpan SIGAP. Dihitung ${formatDayClock(s.computed_at)}.`;
  body.innerHTML = `<div class="st-grid">${quakeCard}${capCard}${outlookCard}${notifCard}${volcanoCard}${systemCard}</div>`;
}

let current = 30;
async function load(hari) {
  current = hari;
  for (const b of buttons) b.setAttribute('aria-pressed', String(Number(b.dataset.hari) === hari));
  body.setAttribute('aria-busy', 'true');
  try {
    const data = await getJson(`/api/statistik?hari=${hari}`);
    if (hari === current) render(data);
  } catch (err) {
    body.innerHTML = `<p class="st-note">Statistik gagal dimuat. ${escapeHtml(err.message ?? '')}</p>`;
  } finally {
    body.removeAttribute('aria-busy');
  }
}

for (const b of buttons) b.addEventListener('click', () => load(Number(b.dataset.hari)));
const asked = Number(new URLSearchParams(location.search).get('hari'));
load([7, 30, 90].includes(asked) ? asked : 30);
