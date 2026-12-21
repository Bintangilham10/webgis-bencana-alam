// Hitungan murni untuk "Faktor Kerawanan Longsor" (scripts/build-faktor.js): grid
// analisis, luas sel di elipsoid, pemotongan poligon ke grid, lereng dalam persen,
// pembaca GeoTIFF kecil, dan tabulasi silang. Tidak ada I/O di berkas ini, supaya
// tiap langkah bisa diuji dengan masukan yang jawabannya diketahui.
//
// Satu grid dipakai untuk semua parameter satu wilayah. Selnya persegi dalam derajat
// (kelipatan bulat dari langkahnya, jadi dua kali olah memberi grid yang sama), dan
// tiap sel diwakili titik pusatnya: sebuah sel "di dalam" poligon bila pusatnya di
// dalam. Luas kelas adalah jumlah luas sel-sel itu, jadi ia taksiran dari grid, bukan
// ukuran geometri; selisihnya terhadap luas geodesik batas wilayah ikut dilaporkan.
import { inflateSync } from 'node:zlib';

// Langkah sel yang dicoba, dari yang terhalus. Yang dipakai: yang terhalus dengan
// jumlah sel kotak pembatas masih di bawah batas (ukuran berkas dan waktu olah).
export const LANGKAH_SEL = [0.0005, 0.001, 0.002, 0.004, 0.008];
export const MAKS_SEL_KOTAK = 420_000;

const bulat = (x, digit = 0) => Math.round(x * 10 ** digit) / 10 ** digit;

// kotak = [barat, selatan, timur, utara] dalam derajat.
export function buatGrid(kotak, langkah) {
  const [barat, selatan, timur, utara] = kotak;
  if (!(timur > barat && utara > selatan)) throw new Error('kotak pembatas tidak sah');
  const ukuran = (s) => (Math.ceil(timur / s) - Math.floor(barat / s)) * (Math.ceil(utara / s) - Math.floor(selatan / s));
  const s = langkah ?? LANGKAH_SEL.find((calon) => ukuran(calon) <= MAKS_SEL_KOTAK) ?? LANGKAH_SEL.at(-1);
  const i0 = Math.floor(barat / s);
  const j1 = Math.ceil(utara / s);
  const lebar = Math.ceil(timur / s) - i0;
  const tinggi = j1 - Math.floor(selatan / s);
  return { langkah: s, i0, j1, lebar, tinggi, barat: i0 * s, utara: j1 * s, timur: (i0 + lebar) * s, selatan: (j1 - tinggi) * s };
}

export const lonSel = (grid, i) => (grid.i0 + i + 0.5) * grid.langkah;
export const latSel = (grid, j) => (grid.j1 - j - 0.5) * grid.langkah;

// ---------- Luas di elipsoid WGS84 ----------
const A = 6378137;
const F = 1 / 298.257223563;
const B = A * (1 - F);
const E2 = 2 * F - F * F;
const E = Math.sqrt(E2);
// Integral luas pita lintang (tanpa faktor bujur): b² × [ sinφ / (2(1 − e² sin²φ)) + ln((1 + e sinφ)/(1 − e sinφ)) / (4e) ].
const pita = (latDerajat) => {
  const s = Math.sin((latDerajat * Math.PI) / 180);
  return B * B * (s / (2 * (1 - E2 * s * s)) + Math.log((1 + E * s) / (1 - E * s)) / (4 * E));
};
// Luas (km²) persegi bujur-lintang di elipsoid: tepat, bukan pendekatan cos(lintang).
export function luasPersegi(latSelatan, latUtara, lebarBujurDerajat) {
  return (((lebarBujurDerajat * Math.PI) / 180) * (pita(latUtara) - pita(latSelatan))) / 1e6;
}
// Luas tiap sel menurut barisnya (baris 0 di utara).
export function luasBaris(grid) {
  const luas = new Float64Array(grid.tinggi);
  for (let j = 0; j < grid.tinggi; j++) {
    const utara = (grid.j1 - j) * grid.langkah;
    luas[j] = luasPersegi(utara - grid.langkah, utara, grid.langkah);
  }
  return luas;
}

// ---------- Poligon ke grid ----------
const poligon = (g) => (g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : []);

// Mengisi sel yang pusatnya di dalam geometri dengan `kode` (1..255). Aturan
// genap-ganjil per poligon, jadi lubang tetap lubang dan pulau terpisah tetap
// terhitung. Sebuah sisi dihitung untuk baris yang lintang pusatnya di (ymin, ymax]:
// pusat yang tepat di sebuah simpul tidak dihitung dua kali. Sel yang sudah berisi
// kode lain ditimpa dan dihitung di `tumpang` (poligon sumber yang bertumpang tindih).
export function isiPoligon(grid, sel, geometri, kode, hitung = { diisi: 0, tumpang: 0 }) {
  const { lebar, tinggi, langkah, barat, utara } = grid;
  for (const cincin of poligon(geometri)) {
    const potong = new Map();
    for (const titik of cincin) {
      const n = titik.length;
      if (n < 3) continue;
      let [x0, y0] = titik[n - 1];
      for (let k = 0; k < n; k++) {
        const [x1, y1] = titik[k];
        if (y0 !== y1) {
          const atas = Math.max(0, Math.ceil((utara - Math.max(y0, y1)) / langkah - 0.5));
          const bawah = Math.min(tinggi, Math.ceil((utara - Math.min(y0, y1)) / langkah - 0.5));
          for (let j = atas; j < bawah; j++) {
            const lat = utara - (j + 0.5) * langkah;
            const lon = x0 + ((lat - y0) * (x1 - x0)) / (y1 - y0);
            let daftar = potong.get(j);
            if (!daftar) potong.set(j, (daftar = []));
            daftar.push(Math.ceil((lon - barat) / langkah - 0.5));
          }
        }
        x0 = x1;
        y0 = y1;
      }
    }
    for (const [j, daftar] of potong) {
      daftar.sort((a, b) => a - b);
      for (let n = 0; n + 1 < daftar.length; n += 2) {
        const a = Math.max(0, daftar[n]);
        const b = Math.min(lebar, daftar[n + 1]);
        for (let i = a; i < b; i++) {
          const p = j * lebar + i;
          if (sel[p] !== kode) {
            if (sel[p]) hitung.tumpang++;
            else hitung.diisi++;
            sel[p] = kode;
          }
        }
      }
    }
  }
  return hitung;
}

// ---------- Lereng ----------
// Kelas lereng dalam persen menurut tabel rujukan (< 8, 8–15, 15–30, 30–45, > 45).
// Rujukan menulis "< 8" dan "> 45", jadi 8% masuk kelas kedua dan 45% masuk kelas
// keempat. Batas 15% dan 30% tidak diputuskan rujukan; di sini nilai tepat di batas
// masuk kelas yang lebih curam (batas bawah termasuk), kecuali 45% yang disebut rujukan.
//   1: s < 8      2: 8 ≤ s < 15      3: 15 ≤ s < 30      4: 30 ≤ s ≤ 45      5: s > 45
export const KELAS_LERENG = [
  { kode: 1, label: '< 8%', bawah: 0, atas: 8 },
  { kode: 2, label: '8 – < 15%', bawah: 8, atas: 15 },
  { kode: 3, label: '15 – < 30%', bawah: 15, atas: 30 },
  { kode: 4, label: '30 – 45%', bawah: 30, atas: 45 },
  { kode: 5, label: '> 45%', bawah: 45, atas: null },
];
export function kelasLereng(persen) {
  if (!Number.isFinite(persen) || persen < 0) return 0;
  if (persen < 8) return 1;
  if (persen < 15) return 2;
  if (persen < 30) return 3;
  if (persen <= 45) return 4;
  return 5;
}
// Persen = 100 × tan(sudut). 45° = 100%, jadi derajat tidak boleh dibaca sebagai persen.
export const persenDariDerajat = (derajat) => 100 * Math.tan((derajat * Math.PI) / 180);

// Lereng metode Horn pada jendela 3 × 3: z = sembilan elevasi (baris demi baris, dari
// barat laut), jarak = ukuran piksel di tanah (m). Hasil dalam persen (beda tinggi per
// jarak mendatar × 100).
export function lerengHorn(z, jarak) {
  const dx = (z[2] + 2 * z[5] + z[8] - (z[0] + 2 * z[3] + z[6])) / (8 * jarak);
  const dy = (z[6] + 2 * z[7] + z[8] - (z[0] + 2 * z[1] + z[2])) / (8 * jarak);
  return 100 * Math.hypot(dx, dy);
}

// Web Mercator: letak piksel dunia pada satu zoom (ubin 256 piksel).
export const pikselX = (lon, zoom) => ((lon + 180) / 360) * 256 * 2 ** zoom;
export const pikselY = (lat, zoom) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** zoom;
};
export const meterPerPiksel = (lat, zoom) => (156543.03392804097 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;

// ---------- GeoTIFF 16-bit (jawaban WCS ISRIC) ----------
// Cukup untuk berkas yang dikirim layanan itu: satu kanal 16-bit, berpetak atau
// berjalur, tanpa kompresi atau deflate, dengan atau tanpa penduga mendatar.
export function bacaTiff16(buf) {
  const tanda = buf.toString('latin1', 0, 2);
  if (tanda !== 'II' && tanda !== 'MM') throw new Error('bukan berkas TIFF');
  const le = tanda === 'II';
  const u16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
  const u32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
  if (u16(2) !== 42) throw new Error('TIFF besar (BigTIFF) tidak didukung');
  const ifd = u32(4);
  const tag = new Map();
  for (let k = 0, n = u16(ifd); k < n; k++) {
    const o = ifd + 2 + k * 12;
    const jenis = u16(o + 2);
    const jumlah = u32(o + 4);
    const lebar = jenis === 3 ? 2 : jenis === 4 ? 4 : 0;
    if (!lebar) continue;
    const awal = jumlah * lebar <= 4 ? o + 8 : u32(o + 8);
    const nilai = [];
    for (let m = 0; m < jumlah; m++) nilai.push(lebar === 2 ? u16(awal + m * 2) : u32(awal + m * 4));
    tag.set(u16(o), nilai);
  }
  const satu = (id, bawaan) => tag.get(id)?.[0] ?? bawaan;
  const lebar = satu(256);
  const tinggi = satu(257);
  const kompresi = satu(259, 1);
  const penduga = satu(317, 1);
  if (satu(258) !== 16 || satu(277, 1) !== 1) throw new Error('TIFF bukan satu kanal 16-bit');
  if (![1, 8, 32946].includes(kompresi)) throw new Error(`kompresi TIFF ${kompresi} tidak didukung`);
  if (![1, 2].includes(penduga)) throw new Error(`penduga TIFF ${penduga} tidak didukung`);
  const petak = tag.has(322);
  const lebarPetak = petak ? satu(322) : lebar;
  const tinggiPetak = petak ? satu(323) : satu(278, tinggi);
  const awal = tag.get(petak ? 324 : 273);
  const panjang = tag.get(petak ? 325 : 279);
  if (!lebar || !tinggi || !awal || !panjang) throw new Error('kepala TIFF tidak lengkap');
  const data = new Int16Array(lebar * tinggi);
  const perBaris = Math.ceil(lebar / lebarPetak);
  for (let n = 0; n < awal.length; n++) {
    const kiri = (n % perBaris) * lebarPetak;
    const atas = Math.floor(n / perBaris) * tinggiPetak;
    const potong = buf.subarray(awal[n], awal[n] + panjang[n]);
    const mentah = kompresi === 1 ? potong : inflateSync(potong);
    const baris = Math.min(tinggiPetak, Math.floor(mentah.length / (lebarPetak * 2)));
    for (let y = 0; y < baris && atas + y < tinggi; y++) {
      let sebelum = 0;
      for (let x = 0; x < lebarPetak; x++) {
        const o = (y * lebarPetak + x) * 2;
        let v = le ? mentah.readUInt16LE(o) : mentah.readUInt16BE(o);
        if (penduga === 2) {
          v = (v + sebelum) & 0xffff;
          sebelum = v;
        }
        if (kiri + x < lebar) data[(atas + y) * lebar + kiri + x] = v > 32767 ? v - 65536 : v;
      }
    }
  }
  return { lebar, tinggi, data };
}

// ---------- Ringkasan ----------
// Luas tiap kode di dalam topeng wilayah. sel dan topeng sepanjang grid; kode 0 =
// tanpa data. Mengembalikan Map kode → { sel, km2 } dan luas total di dalam topeng.
export function luasPerKode(grid, sel, topeng, luas = luasBaris(grid)) {
  const hasil = new Map();
  let dalam = 0;
  let dalamKm2 = 0;
  for (let j = 0; j < grid.tinggi; j++) {
    for (let i = 0; i < grid.lebar; i++) {
      const p = j * grid.lebar + i;
      if (!topeng[p]) continue;
      dalam++;
      dalamKm2 += luas[j];
      const kode = sel[p];
      let baris = hasil.get(kode);
      if (!baris) hasil.set(kode, (baris = { sel: 0, km2: 0 }));
      baris.sel++;
      baris.km2 += luas[j];
    }
  }
  return { hasil, dalam, dalamKm2 };
}

// Pusat sel dekat batas dapat menghasilkan selisih luas yang berarti pada
// wilayah kecil. Ukur dulu sebelum mengunduh parameter. Satu langkah lebih
// halus hanya dipakai jika lebih dekat ke luas geodesik dan muat di memori.
export function gridWilayah({ kotak, geometri, luas_km2 }, langkah) {
  const ukur = (grid) => {
    const luas = luasBaris(grid);
    const topeng = new Uint8Array(grid.lebar * grid.tinggi);
    isiPoligon(grid, topeng, geometri, 1);
    const { dalam, dalamKm2 } = luasPerKode(grid, topeng, topeng, luas);
    return { grid, luas, topeng, dalam, dalamKm2 };
  };
  const awal = ukur(buatGrid(kotak, langkah));
  const selisih = (hasil) => Math.abs(hasil.dalamKm2 - luas_km2);
  if (langkah != null || selisih(awal) < luas_km2 * 0.001) return awal;
  const halus = buatGrid(kotak, awal.grid.langkah / 2);
  if (halus.lebar * halus.tinggi > MAKS_SEL_KOTAK) return awal;
  const calon = ukur(halus);
  return selisih(calon) < selisih(awal) ? calon : awal;
}

// Tabulasi silang dua lapisan di dalam topeng: Map "a|b" → km². Kode 0 ikut dihitung
// sebagai golongannya sendiri (tanpa data / tanpa kelas), tidak pernah sebagai skor nol.
export function silang(grid, a, b, topeng, luas = luasBaris(grid)) {
  const tabel = new Map();
  for (let j = 0; j < grid.tinggi; j++) {
    for (let i = 0; i < grid.lebar; i++) {
      const p = j * grid.lebar + i;
      if (!topeng[p]) continue;
      const kunci = a[p] * 256 + b[p];
      tabel.set(kunci, (tabel.get(kunci) ?? 0) + luas[j]);
    }
  }
  return tabel;
}

// Kuartil dari nilai yang sudah ada (salinan diurutkan). Kosong → null.
export function kuartil(nilai) {
  if (!nilai.length) return null;
  const urut = Float64Array.from(nilai).sort();
  const pada = (q) => {
    const pos = (urut.length - 1) * q;
    const bawah = Math.floor(pos);
    const atas = Math.min(urut.length - 1, bawah + 1);
    return urut[bawah] + (urut[atas] - urut[bawah]) * (pos - bawah);
  };
  let jumlah = 0;
  for (const v of urut) jumlah += v;
  return { min: urut[0], q1: pada(0.25), median: pada(0.5), q3: pada(0.75), maks: urut[urut.length - 1], rerata: jumlah / urut.length };
}

export const bulatkan = bulat;
