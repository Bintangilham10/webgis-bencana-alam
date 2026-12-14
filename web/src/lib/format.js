// Semua teks dari sumber luar (BMKG, MAGMA, dll.) di-escape sebelum masuk HTML.
export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const dateTimeFormat = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Asia/Jakarta',
});

export const formatDateTime = (iso) => `${dateTimeFormat.format(new Date(iso))} WIB`;

// Jam pengamatan "19.00 WIB" dan "11 Nov, 19.00 WIB" (tanpa detik).
const clockFormat = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
const dayMonthFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' });
export const formatClock = (iso) => `${clockFormat.format(new Date(iso)).replace(':', '.')} WIB`;
export const formatDayClock = (iso) => `${dayMonthFormat.format(new Date(iso))}, ${formatClock(iso)}`;

const numberFormat = new Intl.NumberFormat('id-ID');
export const formatNumber = (value) => numberFormat.format(value);

// Desimal gaya Indonesia (koma), mis. 0,78 atau 9,9.
export const formatDecimal = (value, digits = 1) =>
  new Intl.NumberFormat('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: digits }).format(value);

// Persen bulat dari dua hitungan ("3 dari 12" → "25"). Hitungannya diketahui persis,
// jadi pembulatan tidak boleh mengubah artinya: bagian yang ada tidak ditulis 0, dan
// bagian yang belum semuanya tidak ditulis 100. null bila jumlahnya nol.
export function countPercent(part, total) {
  if (!(total > 0)) return null;
  const rounded = Math.round((100 * part) / total);
  if (part > 0 && rounded === 0) return '< 1';
  if (part < total && rounded === 100) return '> 99';
  return String(rounded);
}

// Jarak pendek dalam meter (dibulatkan 10 m), mis. "670 m" atau "1,2 km".
export const formatDistance = (meters) =>
  meters < 1000 ? `${formatNumber(Math.round(meters / 10) * 10)} m` : `${formatDecimal(meters / 1000)} km`;

// Tanggal prakiraan "YYYY-MM-DD" (zona WIB) → "Sab, 26/9".
const dayFormat = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'Asia/Jakarta' });
export const formatDay = (isoDate) => dayFormat.format(new Date(`${isoDate}T12:00:00+07:00`));

export const capitalize = (text) => (text ? text[0].toUpperCase() + text.slice(1) : '');

// Teks huruf besar semua dari katalog luar ("FLORES REGION, INDONESIA") →
// "Flores Region, Indonesia".
export const titleCase = (text) => String(text ?? '').toLowerCase().replace(/(^|[\s,(/-])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());

// Teks wilayah BMKG "Pusat gempa berada di laut 46 km utara Ruteng" dipersingkat
// menjadi "Laut 46 km utara Ruteng" untuk daftar dan popup.
export const shortQuakeRegion = (text) => capitalize(String(text ?? '').replace(/^pusat gempa berada di\s+/i, '').trim());

// Teks lokasi USGS "55 km NNW of Ruteng, Indonesia" → "55 km utara barat laut
// Ruteng" (negara lain tetap disebut, mis. "…, Filipina"). Teks berpola lain,
// mis. "Banda Sea", ditampilkan apa adanya.
const COMPASS = {
  N: 'utara', NNE: 'utara timur laut', NE: 'timur laut', ENE: 'timur timur laut',
  E: 'timur', ESE: 'timur tenggara', SE: 'tenggara', SSE: 'selatan tenggara',
  S: 'selatan', SSW: 'selatan barat daya', SW: 'barat daya', WSW: 'barat barat daya',
  W: 'barat', WNW: 'barat barat laut', NW: 'barat laut', NNW: 'utara barat laut',
};
const COUNTRIES = {
  Indonesia: '',
  Philippines: 'Filipina',
  'Papua New Guinea': 'Papua Nugini',
  'East Timor': 'Timor Leste',
  'Solomon Islands': 'Kepulauan Solomon',
};
export function usgsPlace(text) {
  const raw = String(text ?? '').trim();
  const match = raw.match(/^(\d+) km ([NESW]{1,3}) of (.+?)(?:, ([^,]+))?$/);
  if (!match || !COMPASS[match[2]]) return raw;
  const [, km, direction, place, country] = match;
  const name = country === undefined ? '' : (COUNTRIES[country] ?? country);
  return `${km} km ${COMPASS[direction]} ${place}${name ? `, ${name}` : ''}`;
}

const relativeFormat = new Intl.RelativeTimeFormat('id-ID', { numeric: 'auto' });
const UNITS = [
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
];

export function timeAgo(iso, now = Date.now()) {
  const seconds = (new Date(iso).getTime() - now) / 1000;
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relativeFormat.format(Math.round(seconds / size), unit);
  }
  return 'baru saja';
}

// Dasarian BMKG {start: "2026-09-21", end: "2026-09-30", num: 3} → "21–30 Sep 2026 (dasarian III)".
const monthShort = new Intl.DateTimeFormat('id-ID', { month: 'short', timeZone: 'UTC' });
// short: "21–30 Sep" untuk ruang sempit.
export function formatDasarian({ start, end, num }, { short = false } = {}) {
  const [year, month, first] = start.split('-').map(Number);
  const last = Number(end.slice(8, 10));
  const range = `${first}–${last} ${monthShort.format(new Date(Date.UTC(year, month - 1, 15)))}`;
  return short ? range : `${range} ${year} (dasarian ${['I', 'II', 'III'][num - 1]})`;
}

// Bulan prakiraan "2026-09" → "September 2026".
const monthLong = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const formatMonth = (yyyymm) => monthLong.format(new Date(`${yyyymm}-15T00:00:00Z`));

// Tanggal kejadian "2021-01-06" → "6 Jan 2021".
const dateShort = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const formatDateShort = (isoDate) => dateShort.format(new Date(`${isoDate}T00:00:00Z`));

// Tanggal kejadian menurut presisinya: laporan yang hanya mencatat tahun atau
// bulan memakai tanggal pengganti (1 Jan/31 Des atau tanggal 1), jadi yang
// ditulis hanya bagian yang diketahui: "2020", "Mar 2021", atau "6 Jan 2021".
const monthShortYear = new Intl.DateTimeFormat('id-ID', { month: 'short', year: 'numeric', timeZone: 'UTC' });
export function formatEventDate(isoDate, precision = 'hari') {
  if (precision === 'tahun') return isoDate.slice(0, 4);
  if (precision === 'bulan') return monthShortYear.format(new Date(`${isoDate}T00:00:00Z`));
  return formatDateShort(isoDate);
}

// Rentang prakiraan "2026-09-29".."2026-10-01" → "29 Sep–1 Okt".
const dayMonth = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const formatDateRange = (from, to) => `${dayMonth.format(new Date(`${from}T00:00:00Z`))}–${dayMonth.format(new Date(`${to}T00:00:00Z`))}`;

// Hari yang dicakup indikasi SIGAP di peta: hari ini sampai H+2 (window dari server),
// atau rentang run untuk run lama yang belum punya level per hari.
export function outlookPeriod({ run, window }) {
  if (window?.expired) return 'kedaluwarsa';
  const from = window?.from ?? run.forecast_from;
  const to = window?.to ?? run.forecast_to;
  return from === to ? dayMonth.format(new Date(`${from}T00:00:00Z`)) : formatDateRange(from, to);
}
