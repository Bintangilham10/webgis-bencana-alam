// Gambar mandiri dari potret analisis yang juga dipakai lembar A4. Tanpa
// tangkapan layar, permintaan ubin baru, atau pengiriman data ke layanan lain.
import { classRows, hazardNoun, km2, rowPct } from '../lib/analisis-wilayah.js';
import { fitProjection, pathOf, scaleBar } from '../lib/peta-cetak.js';

const INK = '#10293e';
const MUTED = '#466176';
const BLUE = '#1654c4';
const WHITE = '#ffffff';
const FONT = '"Plus Jakarta Sans Variable", system-ui, sans-serif';
const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });

// Pola dibentuk dalam satuan piksel poster. Bidang kecil, garis dan cincin
// dalam digambar dari jalur geometri yang sama dengan peta pada seri A4.
function paint(ctx, row) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = row.id === 'tanpa_kelas' ? 12 : 8;
  const pen = tile.getContext('2d');
  pen.fillStyle = row.id === 'tanpa_kelas' ? '#e3e7ec' : row.color;
  pen.fillRect(0, 0, tile.width, tile.height);
  if (row.id === 'sedang') {
    pen.fillStyle = 'rgba(14,31,48,0.55)';
    pen.beginPath();
    pen.arc(4, 4, 1.4, 0, 2 * Math.PI);
    pen.fill();
  } else if (row.id !== 'rendah') {
    const n = tile.width;
    if (row.id === 'tanpa_kelas') pen.setTransform(-1, 0, 0, 1, n, 0);
    pen.strokeStyle = 'rgba(14,31,48,0.35)';
    pen.lineWidth = 1.7;
    pen.stroke(new Path2D(`M-1 1L1 -1M-1 ${n + 1}L${n + 1} -1M${n - 1} ${n + 1}L${n + 1} ${n - 1}`));
  }
  return ctx.createPattern(tile, 'repeat');
}

export async function createPoster({ summary, mapData }) {
  const { wilayah, bahaya } = summary;
  const rows = classRows(bahaya);
  if (!mapData || !rows || mapData.kode !== wilayah.kode || mapData.bahaya !== bahaya.id) {
    throw new Error('Poligon dan kelas wilayah belum tersedia.');
  }
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  const fills = new Map(rows.map((r) => [r.id, paint(ctx, r)]));
  const rect = (x, y, w, h, color, radius = 0) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
  };
  const text = (label, x, y, size, weight, color = INK, width = 980, align = 'left') => {
    // Wilayah bernama panjang tetap ditulis lengkap.
    do {
      ctx.font = `${weight} ${size}px ${FONT}`;
      size--;
    } while (ctx.measureText(label).width > width && size >= 18);
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.fillText(label, x, y, width);
  };
  const shape = (geometry, project, fill, stroke, width = 1) => {
    const path = new Path2D(pathOf(geometry, project));
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(path, 'evenodd');
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.stroke(path);
    }
  };
  const noun = hazardNoun(bahaya.id);
  const unclassified = bahaya.status === 'tanpa_kelas';
  const focus = rows.find((r) => r.id === (unclassified ? 'tanpa_kelas' : 'tinggi'));
  const province = wilayah.provinsi?.nama ?? '';
  rect(0, 0, 1080, 1350, WHITE);
  rect(0, 0, 1080, 12, BLUE);
  // Kepala poster.
  // Lambang dari favicon.svg, dengan warna yang sama seperti lembar A4.
  ctx.save();
  ctx.translate(36, 17);
  ctx.scale(1.24, 1.24);
  ctx.strokeStyle = '#1f5fd1';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.stroke(new Path2D('M37.6 18.5A6.6 6.6 0 1 0 32 28.6A14.4 14.4 0 1 1 19.79 49.63M44.21 14.37A14.4 14.4 0 1 0 32 36.4A6.6 6.6 0 1 1 26.4 45.5'));
  ctx.beginPath();
  ctx.arc(32, 22, 2.8, 0, 2 * Math.PI);
  ctx.fillStyle = '#f59e0b';
  ctx.fill();
  ctx.restore();
  text('SIGAP BENCANA', 113, 68, 27, 800, BLUE);
  text([province, wilayah.kode].filter(Boolean).join('   /   '), 1030, 67, 25, 650, MUTED, 540, 'right');
  text(`Peta bahaya ${noun}`, 48, 146, 57, 800);
  text(wilayah.nama, 48, 218, 65, 800, BLUE);

  // Laiknya peta A4, skala dihitung pada lintang tengah wilayah.
  const [west, south, east, north] = wilayah.bbox;
  const map = fitProjection([west, south, east, north], 644, 484, 10);
  const bar = scaleBar(map, (south + north) / 2, 644);
  rect(50, 256, 654, 612, '#eef5fa', 24);
  for (let x = 88; x < 695; x += 57) rect(x, 258, 1, 608, '#dce8f0');
  for (let y = 289; y < 854; y += 57) rect(52, y, 650, 1, '#dce8f0');
  ctx.save();
  ctx.translate(55, 336);
  shape(mapData.batas.geometry, map.project, WHITE, WHITE, 9);
  for (const feature of mapData.kelas.features) {
    shape(feature.geometry, map.project, fills.get(feature.properties.kelas));
  }
  shape(mapData.batas.geometry, map.project, null, INK, 2.3);
  ctx.restore();
  text('U', 95, 295, 22, 800, INK, 45, 'center');
  ctx.fillStyle = INK;
  ctx.fill(new Path2D('M95 303L110 339L95 329L80 339Z'));
  rect(79, 835, bar.px, 5, INK);
  rect(79, 825, 4, 15, INK);
  rect(75 + bar.px, 825, 4, 15, INK);
  text(`${String(bar.km).replace('.', ',')} km`, 94 + bar.px, 845, 22, 700);

  // Satu temuan dan peta penunjuk letak di provinsi.
  rect(724, 256, 306, 294, INK, 24);
  text(unclassified ? 'TANPA KELAS' : 'KELAS TINGGI', 752, 313, 24, 750, '#99d2ff');
  text(`${rowPct(focus)}%`, 749, 411, 76, 800, WHITE, 254);
  text('dari luas wilayah', 752, 453, 25, 550, WHITE, 253);
  rect(752, 480, 250, 1, '#527083');
  text(`${km2(focus.km2)} km²`, 752, 521, 28, 700, WHITE, 252);
  const inset = mapData.provinsi;
  rect(724, 570, 306, 298, '#f0f4f8', 24);
  if (inset?.geometry && inset.properties?.bbox && wilayah.titik) {
    const { project } = fitProjection(inset.properties.bbox, 268, 205, 8);
    ctx.save();
    ctx.translate(743, 590);
    shape(inset.geometry, project, '#bacddd', '#65859c', 1.3);
    shape(mapData.batas.geometry, project, BLUE, BLUE, 2);
    const { lat, lon } = wilayah.titik;
    const [x, y] = project([lon, lat]);
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 4;
    ctx.fillStyle = BLUE;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    text(province || inset.properties.nama, 877, 837, 25, 700, INK, 266, 'center');
  } else {
    text('Luas wilayah', 877, 694, 25, 600, MUTED, 260, 'center');
    text(`${km2(wilayah.luas_km2)} km²`, 877, 751, 35, 800, INK, 264, 'center');
  }

  text('Luas menurut kelas', 50, 938, 34, 800);
  text(`Total ${km2(wilayah.luas_km2)} km²`, 1030, 937, 26, 650, MUTED, 500, 'right');
  let x = 50;
  const sum = rows.reduce((total, r) => total + r.km2, 0);
  for (const [i, row] of rows.entries()) {
    const color = fills.get(row.id);
    const width = sum ? (980 * row.km2) / sum : 0;
    if (width) rect(x, 964, width, 22, color);
    x += width;
    const left = 50 + i * 249;
    rect(left, 1018, 25, 25, color, 5);
    text(row.label, left + 36, 1040, 25, 700, INK, 197);
    text(`${rowPct(row)}%`, left, 1096, 41, 800, INK, 229);
    text(`${km2(row.km2)} km²`, left, 1136, 24, 550, MUTED, 222);
  }
  rect(50, 1175, 980, 2, '#d4e0ea');
  text('Warna menunjukkan kelas bahaya. Peta ini tidak memprediksi waktu kejadian.', 50, 1220, 25, 750);
  text('“Tanpa kelas” berarti indeks nol atau data kosong. Keamanan lokasi perlu diperiksa.', 50, 1256, 23, 550, MUTED);
  text(`InaRISK BNPB (±${bahaya.resolusi_m} m) · Luas dihitung dalam batas wilayah Kepmendagri 2025`, 50, 1299, 21, 550, MUTED);
  text(`Batas dari cahyadsn/wilayah_boundaries · Olahan SIGAP, ${dateFormat.format(new Date(summary.dibuat_pada))}`, 50, 1328, 20, 550, MUTED);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (blob) resolve(blob);
    else reject(new Error('Gambar tidak berhasil disimpan.'));
  }, 'image/png'));
}
