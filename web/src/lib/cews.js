import { getJson } from './api.js';
import { formatDasarian } from './format.js';

// Peringatan dini curah hujan tinggi BMKG (CEWS) yang tidak tersedia.
//
// Sejak 7 Des 2026 situs CEWS menolak server SIGAP dan perekam arsipnya (HTTP 403;
// pada 13 Des 2026 jawabannya berupa halaman pemeriksaan anti-bot). Server menandai
// keadaan itu dengan `reason: "sumber_menolak"` (server/src/sources/bmkg-cews.js).
// Ini bukan galat aplikasi dan bisa berlangsung lama, jadi di semua tempat CEWS
// muncul keadaannya ditulis "tidak tersedia" dengan rumusan yang sama, tanpa tanda galat.
export const CEWS_PAGE = 'https://cews.bmkg.go.id/';
export const BMKG_DASARIAN = 'https://www.bmkg.go.id/peringatan-dini/curah-hujan/dasarian';

// `failure` = galat dari getJson, atau objek { error, reason } di dalam jawaban API.
export const isCewsRefused = (failure) => failure?.reason === 'sumber_menolak';

export function cewsPeriod({ dasarian, source }, options) {
  return formatDasarian(dasarian, options) + (source === 'arsip' ? ' · arsip SIGAP' : '');
}

// Penolakan yang dilaporkan API baru dan HTTP 502 dengan reason dari API lama
// ditangani dengan cara yang sama. Status kosong tidak pernah diartikan Aman.
export async function loadCews(path) {
  const data = await getJson(`${path}?status=1`);
  if (data.status === 'tidak_tersedia') {
    throw Object.assign(new Error(data.error ?? 'Peringatan hujan tidak tersedia'), { reason: data.reason });
  }
  return data;
}

export const CEWS_REFUSED = {
  // Di tempat level biasanya tampil.
  value: 'Tidak tersedia',
  // Alasan singkat untuk keterangan kecil, legenda, dan rincian kesegaran data.
  why: 'BMKG menolak akses otomatis',
  // Kalimat lengkap untuk daftar di Ikhtisar.
  sentence: 'Peringatan hujan dasarian ini belum bisa ditampilkan karena BMKG sedang menolak akses otomatis ke CEWS.',
};
