// "Kelas terhadap medan": ketinggian dan lereng sel tiap kelas bahaya, dari
// /api/analisis-wilayah/:kode/medan. Modul ini memilih apa yang dibaca dari angkanya
// (kelas mana yang disorot, apa pembandingnya, dan urutan yang berlawanan dengan
// urutan kelas); kalimatnya disusun panel dan cerita masing-masing. Semuanya
// deskripsi letak kelas, bukan penjelasan sebab.
import { classMeta, CLASS_ORDER } from './analisis-wilayah.js';

// Dari kelas terendah, untuk membaca apakah nilai tengah naik bersama kelasnya.
const RANKED = ['rendah', 'sedang', 'tinggi'];
export const WHOLE_REGION = 'seluruh';

// Satuan tampilan: lereng satu desimal tetap, ketinggian meter bulat.
const oneDecimal = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
export const slopeText = (value) => `${oneDecimal.format(value)}°`;
export const elevationText = (value) => `${whole.format(value)} m`;
export const slopeNumber = (value) => oneDecimal.format(value);
export const elevationNumber = (value) => whole.format(value);

// Baris tampilan: kelas yang ada di wilayah (urutan baca: tinggi dulu), lalu seluruh
// wilayah. slope dan elev = { q1, median, q3 }, atau null bila selnya terlalu sedikit.
// null bila medan belum atau tidak terhitung.
export function terrainRows(medan) {
  if (medan?.status !== 'ada') return null;
  const byId = new Map(medan.kelas.map((k) => [k.id, k]));
  const rows = CLASS_ORDER.filter((id) => byId.has(id)).map((id) => {
    const { label, color } = classMeta(id);
    const k = byId.get(id);
    return { id, label, color, cells: k.sel, elev: k.elevasi_m, slope: k.lereng_derajat };
  });
  const all = medan.seluruh;
  return [...rows, { id: WHOLE_REGION, label: 'Seluruh wilayah', color: null, cells: all.sel, elev: all.elevasi_m, slope: all.lereng_derajat }];
}

// Yang dibaca dari baris itu:
//   focus    kelas tertinggi yang selnya cukup untuk diringkas (atau null);
//   contrast pembandingnya: bagian tanpa kelas, kalau tidak ada kelas terendah yang
//            lain, kalau tidak ada seluruh wilayah;
//   reversal pasangan kelas bersebelahan yang nilai tengahnya berlawanan dengan
//            urutan kelas (longsor: kelas lebih rendah tetapi lerengnya lebih besar;
//            banjir: kelas lebih rendah tetapi letaknya lebih rendah). Disebut karena
//            pembaca mudah mengira urutannya selalu searah; yang ditulis hanya angkanya.
//   lead     ukuran yang disebut lebih dulu: lereng untuk longsor, ketinggian untuk banjir.
export function terrainReading(medan, hazardId) {
  const rows = terrainRows(medan);
  if (!rows) return null;
  const measured = rows.filter((row) => row.slope && row.elev);
  const ranked = RANKED.map((id) => measured.find((row) => row.id === id)).filter(Boolean);
  const none = measured.find((row) => row.id === 'tanpa_kelas') ?? null;
  const all = measured.find((row) => row.id === WHOLE_REGION) ?? null;
  const focus = ranked.at(-1) ?? null;
  const contrast = focus ? (none ?? (ranked.length > 1 ? ranked[0] : null) ?? all) : null;
  const lead = hazardId === 'banjir' ? 'elev' : 'slope';
  let reversal = null;
  for (let i = 0; i + 1 < ranked.length && !reversal; i++) {
    const [lower, higher] = [ranked[i], ranked[i + 1]];
    const against = lead === 'elev' ? lower.elev.median < higher.elev.median : lower.slope.median > higher.slope.median;
    if (against) reversal = { lower, higher };
  }
  return { rows, focus, contrast, reversal, lead, subject: focus ?? none ?? all };
}

// Sumber yang datanya dipakai satu potret analisis: daftar di ringkasan (server hanya
// mencantumkan yang ikut di ringkasan itu), ditambah sumber elevasi bila bagian medan
// memang memuat angka. Dipakai panel dan infografis, supaya daftar sumbernya mengikuti
// isi yang tampil.
export function usedSources(summary, medan = null) {
  const shown = terrainReading(medan, summary.bahaya.id)?.subject;
  return [...summary.sumber, ...(shown && medan.sumber ? [medan.sumber] : [])];
}

// Ujung sumbu yang bulat dan sedikit di atas nilai terbesar yang digambar.
const NICE_STEPS = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
export function axisMax(value, floor = 1) {
  const target = Math.max(value, floor);
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = NICE_STEPS.find((n) => n * magnitude >= target) ?? 10;
  // Dibulatkan supaya 1,2 × 1000 tidak menjadi 1200,0000000000002.
  return Number((step * magnitude).toPrecision(3));
}
