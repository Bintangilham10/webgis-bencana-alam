// Kerentanan dasar di tab Sintesis: bagian luas kab/kota yang berkelas tinggi di peta
// bahaya InaRISK, per bahaya (server: exposureOf di risk/sintesis.js, hitung sel utuh).
//
// Persen dari server dibulatkan satu desimal. Kelas tinggi seluas 0,6 km² di kabupaten
// seluas 24.711 km² menjadi 0, sama dengan kabupaten yang memang tidak punya kelas
// tinggi; dan bahaya yang datanya tidak ada dulu ikut ditulis "0%". Tiga keadaan itu
// dibedakan di sini dari luas yang dikirim bersama persennya:
//   tidak_tersedia  tidak ada data untuk bahaya itu            "belum tersedia"
//   nol             datanya ada, luas kelas tinggi 0 km²       "0%"
//   kecil           luasnya di atas nol, persennya membulat 0  "< 0,1%"
//   ada             selebihnya                                 persennya, satu desimal
// Jawaban server lama hanya memuat persennya. Dari persen 0 saja tidak terbaca apakah
// kelas tingginya nol atau hanya sangat sempit, jadi untuk jawaban seperti itu ditulis
// yang benar bagi keduanya: "< 0,1%" (keadaan 'di_bawah').
//
// Tidak ada angka atau nama wilayah yang ditulis tetap di sini, dan tidak ada ambang
// selain ketelitian tampilannya sendiri (satu desimal).
import { formatDecimal } from './format.js';

export const EXPOSURE_HAZARDS = [
  { id: 'banjir', label: 'banjir', title: 'Banjir' },
  { id: 'longsor', label: 'tanah longsor', title: 'Tanah longsor' },
];
export const NOT_AVAILABLE = 'belum tersedia';
export const BELOW_TENTH = '< 0,1%';

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
// Persen yang tampil 0 pada satu desimal (di bawah 0,05).
const roundsToZero = (pct) => Math.round(pct * 10) === 0;

// Bacaan satu bahaya dari objek kerentanan satu kab/kota (boleh null):
//   state    salah satu keadaan di atas;
//   text     yang ditulis ("24,8%", "< 0,1%", "0%", "belum tersedia");
//   pct      persen dari server (null bila tidak tersedia), untuk mengurutkan;
//   present  kelas tingginya diketahui ada (true), diketahui nol (false), atau tidak
//            diketahui (null).
// Hitung sel utuh bisa sedikit melebihi luas wilayah, jadi yang ditulis paling besar 100%.
export function exposureReading(kerentanan, hazard) {
  const pct = kerentanan?.[`${hazard}_tinggi_pct`];
  const km2 = kerentanan?.[`${hazard}_tinggi_km2`];
  if (!isNumber(pct)) return { state: 'tidak_tersedia', text: NOT_AVAILABLE, pct: null, present: null };
  const shown = `${formatDecimal(Math.min(100, pct))}%`;
  if (!isNumber(km2)) {
    // Jawaban tanpa luas (server lama): persen 0 bisa berarti nol atau sangat sempit.
    if (roundsToZero(pct)) return { state: 'di_bawah', text: BELOW_TENTH, pct, present: null };
    return { state: 'ada', text: shown, pct, present: true };
  }
  if (!(km2 > 0)) return { state: 'nol', text: '0%', pct, present: false };
  if (roundsToZero(pct)) return { state: 'kecil', text: BELOW_TENTH, pct, present: true };
  return { state: 'ada', text: shown, pct, present: true };
}

const METHOD = '(raster ±550 m, hitung sel utuh)';
const NOT_SUMMED =
  'Dua angka ini tidak boleh dijumlahkan: sebagian sel berkelas tinggi di kedua peta. Luas gabungan yang unik dan luas yang dipotong tepat di batas wilayah ada di Analisis wilayah.';
const CUT_ELSEWHERE = 'Luas yang dipotong tepat di batas wilayah ada di Analisis wilayah.';

// Isi kartu "Kerentanan dasar" satu kab/kota: { text, note } (note '' bila tidak ada).
// Bahaya yang datanya tidak ada disebut belum tersedia, tidak ditulis 0%; peringatan
// "tidak boleh dijumlahkan" hanya ditulis bila memang ada dua angka.
export function exposureSentence(kerentanan) {
  const read = EXPOSURE_HAZARDS.map((hazard) => ({ ...hazard, ...exposureReading(kerentanan, hazard.id) }));
  const known = read.filter((item) => item.state !== 'tidak_tersedia');
  const missing = read.filter((item) => item.state === 'tidak_tersedia');
  if (!known.length) return { text: `Zona bahaya tinggi InaRISK: data ${missing.map((item) => item.label).join(' dan ')} untuk kab/kota ini ${NOT_AVAILABLE}.`, note: '' };
  const shares = known.map((item) => `${item.label} ${item.text}`).join(' dan ');
  const text = `Zona bahaya tinggi InaRISK: ${shares} dari luas wilayah ${METHOD}.`;
  if (missing.length) return { text: `${text} Data ${missing.map((item) => item.label).join(' dan ')} ${NOT_AVAILABLE}.`, note: CUT_ELSEWHERE };
  return { text, note: NOT_SUMMED };
}

// Kab/kota dengan bagian kelas tinggi terbesar untuk satu bahaya, paling banyak `limit`.
// Urutannya menurut persen dari server, seperti sebelumnya; kab/kota yang kelas tingginya
// ada tetapi persennya membulat ke 0 ikut di urutan paling bawah (ditulis "< 0,1%"),
// dan yang nol, tidak diketahui, atau tanpa data tidak ikut.
export function topExposed(regions, hazard, limit = 5) {
  return regions
    .map((region) => ({ region, reading: exposureReading(region.kerentanan, hazard) }))
    .filter(({ reading }) => reading.present === true)
    .sort((a, b) => b.reading.pct - a.reading.pct)
    .slice(0, limit);
}
