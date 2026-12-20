// Peta A4 dan poster PNG memakai proyeksi, batas wilayah, serta skala yang sama.
const EARTH_RADIUS_M = 6_378_137;
export const D2R = Math.PI / 180;
const NICE_KM = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500];

const mercator = ([lon, lat]) => [lon * D2R, Math.log(Math.tan(Math.PI / 4 + (lat * D2R) / 2))];

// Proyeksi Web Mercator yang memuat kotak [barat, selatan, timur, utara] ke bidang gambar.
export function fitProjection([west, south, east, north], width, height, pad) {
  const [x0, y0] = mercator([west, south]);
  const [x1, y1] = mercator([east, north]);
  const scale = Math.min((width - 2 * pad) / Math.max(x1 - x0, 1e-9), (height - 2 * pad) / Math.max(y1 - y0, 1e-9));
  const ox = (width - (x1 - x0) * scale) / 2 - x0 * scale;
  const oy = (height + (y1 - y0) * scale) / 2 + y0 * scale;
  return {
    scale,
    project(coordinate) {
      const [x, y] = mercator(coordinate);
      return [x * scale + ox, oy - y * scale];
    },
  };
}

// Poligon → atribut d. Titik dibulatkan 0,1 px dan titik kembar berurutan dibuang,
// supaya wilayah bergaris pantai rumit tidak menghasilkan jalur berukuran megabita.
export function pathOf(geometry, project) {
  if (!geometry) return '';
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  let d = '';
  for (const polygon of polygons) {
    for (const ring of polygon) {
      let last = null;
      let part = '';
      let points = 0;
      for (const coordinate of ring) {
        const [x, y] = project(coordinate);
        const key = `${x.toFixed(1)},${y.toFixed(1)}`;
        if (key === last) continue;
        part += `${points ? 'L' : 'M'}${key}`;
        last = key;
        points++;
      }
      if (points >= 3) d += `${part}Z`;
    }
  }
  return d;
}

// Skala batang: panjang bulat yang mendekati seperempat lebar peta, pada lintang tengah.
export function scaleBar(projection, latitude, width) {
  const metersPerPx = (EARTH_RADIUS_M * Math.cos(latitude * D2R)) / projection.scale;
  const target = (metersPerPx * width) / 4 / 1000;
  const km = NICE_KM.reduce((best, step) => (Math.abs(Math.log(step / target)) < Math.abs(Math.log(best / target)) ? step : best));
  return { km, px: (km * 1000) / metersPerPx };
}
