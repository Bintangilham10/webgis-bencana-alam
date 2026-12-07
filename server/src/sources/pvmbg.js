import { fetchText, HttpError } from '../lib/http.js';
import { featureInfoUrl, layerName, pad2, parseFeatureInfo, wibDate } from '../lib/recorder.js';

// Prakiraan Wilayah Potensi Terjadi Gerakan Tanah bulanan PVMBG (Portal MBG).
// Satu GetFeatureInfo memberi potensi bulan itu (`zona_perki`) dan zona
// kerentanan gerakan tanah/ZKGT (`unsur`) di titik yang diminta.

export function monthOf(now) {
  const [year, month] = wibDate(now).split('-').map(Number);
  return { year, month };
}

const previousMonth = ({ year, month }) => (month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 });
export const monthLabel = ({ year, month }) => `${year}-${pad2(month)}`;

// Firewall situs ESDM membalas halaman "Request Rejected" dengan status 200,
// dan GeoServer membalas XML untuk layer yang rusak (mis. 2025-12). `point` =
// titik yang ditanyakan, untuk memilih poligon yang memuatnya (lihat parseFeatureInfo).
export function parseFeatureInfoText(text, point) {
  if (/Request Rejected/i.test(text.slice(0, 500))) throw new Error('permintaan diblokir firewall situs ESDM');
  if (text.trimStart().startsWith('<')) throw new Error('layer prakiraan PVMBG bulan ini rusak di server sumber');
  return parseFeatureInfo(JSON.parse(text), point);
}

// Prakiraan bulan ini; pada awal bulan layer baru kadang belum terbit, maka dipakai
// bulan sebelumnya dan ditandai `current: false`. Layer yang belum terbit dijawab 404
// oleh GeoServer; sejak akhir November 2026 gerbang situs ESDM menjawab 403 untuk
// layer yang belum ada (dicek 7 Des 2026), jadi 403 untuk bulan ini dibaca sama.
// Untuk bulan lalu, yang layernya ada, 403 tetap galat. `fetch` bisa diganti di tes.
export async function fetchLandslidePotential(lat, lon, now = new Date(), fetch = fetchText) {
  const thisMonth = monthOf(now);
  for (const month of [thisMonth, previousMonth(thisMonth)]) {
    let text;
    try {
      text = await fetch(featureInfoUrl(layerName(month), { lat, lon }), { timeoutMs: 15_000, retries: 0 });
    } catch (err) {
      const notPublished = err instanceof HttpError && (err.status === 404 || (err.status === 403 && month === thisMonth));
      if (notPublished) continue;
      throw err;
    }
    const info = parseFeatureInfoText(text, { lat, lon });
    return {
      month: monthLabel(month),
      current: month === thisMonth,
      potensi: info?.potensi ?? null,
      zkgt: info?.zkgt ?? null,
    };
  }
  throw new Error('prakiraan PVMBG bulan ini dan bulan lalu belum tersedia');
}
