// Pembuat PNG dan ubin elevasi format Terrarium untuk pengujian (tanpa jaringan).
// Ditulis terpisah dari pengurai di src/risk/medan-kelas.js, jadi uji bolak-balik
// membandingkan dua penerapan aturan saringan PNG, bukan satu kode dengan dirinya.
import { crc32, deflateSync } from 'node:zlib';

const TANDA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function potongan(jenis, isi) {
  const kepala = Buffer.alloc(8);
  kepala.writeUInt32BE(isi.length, 0);
  kepala.write(jenis, 4, 'latin1');
  const jumlahPeriksa = Buffer.alloc(4);
  jumlahPeriksa.writeUInt32BE(crc32(Buffer.concat([kepala.subarray(4), isi])), 0);
  return Buffer.concat([kepala, isi, jumlahPeriksa]);
}

function paeth(kiri, atas, kiriAtas) {
  const p = kiri + atas - kiriAtas;
  const [pa, pb, pc] = [Math.abs(p - kiri), Math.abs(p - atas), Math.abs(p - kiriAtas)];
  if (pa <= pb && pa <= pc) return kiri;
  return pb <= pc ? atas : kiriAtas;
}

// PNG 8-bit. piksel = Buffer lebar × tinggi × kanal (3 = RGB, 4 = RGBA);
// saringan(y) → jenis saringan baris itu (0 None, 1 Sub, 2 Up, 3 Average, 4 Paeth).
// kepala menimpa isi IHDR (kedalaman, warna, jalinan) untuk membuat berkas yang
// sengaja tidak didukung.
export function buatPng(lebar, tinggi, kanal, piksel, { saringan = () => 0, kepala = {} } = {}) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(lebar, 0);
  ihdr.writeUInt32BE(tinggi, 4);
  ihdr[8] = kepala.kedalaman ?? 8;
  ihdr[9] = kepala.warna ?? (kanal === 3 ? 2 : 6);
  ihdr[12] = kepala.jalinan ?? 0;
  const langkah = lebar * kanal;
  const mentah = Buffer.alloc((langkah + 1) * tinggi);
  for (let y = 0; y < tinggi; y++) {
    const jenis = saringan(y);
    mentah[y * (langkah + 1)] = jenis;
    for (let x = 0; x < langkah; x++) {
      const kiri = x >= kanal ? piksel[y * langkah + x - kanal] : 0;
      const atas = y > 0 ? piksel[(y - 1) * langkah + x] : 0;
      const kiriAtas = x >= kanal && y > 0 ? piksel[(y - 1) * langkah + x - kanal] : 0;
      const tebak = [0, kiri, atas, (kiri + atas) >> 1, paeth(kiri, atas, kiriAtas)][jenis];
      mentah[y * (langkah + 1) + 1 + x] = (piksel[y * langkah + x] - tebak) & 255;
    }
  }
  return Buffer.concat([TANDA_PNG, potongan('IHDR', ihdr), potongan('IDAT', deflateSync(mentah)), potongan('IEND', Buffer.alloc(0))]);
}

// Ubin 256 × 256 pada kolom x dan baris y. elevasi(px, py) → meter untuk piksel
// global (px, py) pada zoom ubin itu; nilainya disimpan dengan ketelitian 1/256 m.
export function ubinTerrarium(x, y, elevasi, { kanal = 3, saringan = (baris) => baris % 5 } = {}) {
  const piksel = Buffer.alloc(256 * 256 * kanal, 255);
  for (let baris = 0; baris < 256; baris++) {
    for (let kolom = 0; kolom < 256; kolom++) {
      const nilai = Math.round((elevasi(x * 256 + kolom, y * 256 + baris) + 32768) * 256);
      const p = (baris * 256 + kolom) * kanal;
      piksel[p] = Math.floor(nilai / 65536);
      piksel[p + 1] = Math.floor(nilai / 256) % 256;
      piksel[p + 2] = nilai % 256;
    }
  }
  return buatPng(256, 256, kanal, piksel, { saringan });
}
