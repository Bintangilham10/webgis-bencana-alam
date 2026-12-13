// Warna elevasi tampilan medan 3D di peta dasar kanvas: laut makin gelap (nada gelap)
// atau makin biru (nada terang) menurut kedalaman, darat makin terang atau makin gelap
// menurut ketinggian. Satu rona netral, supaya tidak tertukar dengan warna kelas
// bahaya (hijau, kuning, merah) yang digambar di atasnya.
//
// Dipakai adegan 3D (map3d/scene.js, dimuat belakangan) dan legenda peta (bundel
// utama), jadi modul ini tidak mengimpor MapLibre. Isi tiap nada: pasangan
// [elevasi dalam meter, warna], dari laut terdalam ke puncak tertinggi.
import { formatNumber } from '../lib/format.js';

export const RELIEF_STOPS = {
  dark: [
    [-9000, '#03060a'],
    [-6000, '#060b13'],
    [-4000, '#0a1220'],
    [-2000, '#0e1a2c'],
    [-200, '#132337'],
    [-5, '#182b41'],
    [5, '#23272d'],
    [100, '#2b3037'],
    [500, '#3a4048'],
    [1200, '#525861'],
    [2200, '#70767f'],
    [3300, '#959aa2'],
    [4800, '#c9ccd1'],
  ],
  light: [
    [-9000, '#5f7f9f'],
    [-6000, '#7592b0'],
    [-4000, '#8ba6c0'],
    [-2000, '#a3bbd0'],
    [-200, '#bccfde'],
    [-5, '#cbdae6'],
    [5, '#f3f2ee'],
    [100, '#ecebe5'],
    [500, '#dfddd4'],
    [1200, '#cdc9bd'],
    [2200, '#b5b0a2'],
    [3300, '#9a9485'],
    [4800, '#7c766a'],
  ],
};

const stopsOf = (tone) => RELIEF_STOPS[tone] ?? RELIEF_STOPS.dark;

// Ekspresi warna MapLibre untuk lapisan color-relief.
export const reliefColorExpression = (tone) => ['interpolate', ['linear'], ['elevation'], ...stopsOf(tone).flat()];

// Pembesaran relief yang sedang dipakai (mis. "20×"). Disimpan di sini supaya legenda
// yang disusun ulang selalu memuat angka terakhir, dan legenda yang sedang tampil
// diperbarui langsung.
let factorText = '';
export function setReliefFactor(text) {
  if (text === factorText) return;
  factorText = text;
  for (const el of document.querySelectorAll('[data-legend-live="relief"]')) el.textContent = text;
}

const ramp = (stops) => `<div class="legend-ramp legend-ramp--framed" aria-hidden="true">${stops.map(([, color]) => `<span style="background:${color}"></span>`).join('')}</div>`;
const ends = (from, to) => `<div class="legend-ramp-labels"><span>${from}</span><span>${to}</span></div>`;

// Blok legenda: dua skala berpetak (darat dan laut) dengan warna yang sama persis
// dengan yang dipakai adegan; ujung skalanya diambil dari daftar warna di atas.
export function reliefLegend(tone) {
  const stops = stopsOf(tone);
  const land = stops.filter(([elevation]) => elevation > 0);
  const sea = stops.filter(([elevation]) => elevation < 0).reverse();
  return `
    <p class="legend-subtitle">Darat</p>
    ${ramp(land)}
    ${ends('0 m', `${formatNumber(land.at(-1)[0])} m`)}
    <p class="legend-subtitle">Laut</p>
    ${ramp(sea)}
    ${ends('0 m', `−${formatNumber(-sea.at(-1)[0])} m`)}
    <p class="legend-note">Hanya di peta dasar kanvas. Warnanya menunjukkan ketinggian dan kedalaman, bukan tingkat bahaya, dan menipis saat peta didekati. Tinggi medan sedang diperbesar <b data-legend-live="relief">${factorText}</b>.</p>`;
}
