// Cache yang sehat belum membuktikan bahwa penyedia elevasi bisa dihubungi.
export function statusElevasi(rows) {
  if (rows.some((row) => row.alasan === 'elevasi_tidak_tersedia')) return false;
  const unduhan = rows.some(({ http, status, server }) =>
    http === 200 && status === 'ada' && server?.asal === 'hitung' &&
    /^[1-9]\d* ubin [1-9]\d* percobaan\b/.test(server.ubin ?? ''));
  return unduhan ? true : null;
}

export function cekRilisIrisan(status, body) {
  if (status !== 200) return `HTTP ${status}`;
  if (body?.kode !== '13.71' || body.status !== 'ada') return 'tumpang tindih Padang tidak tersedia';
  for (const key of ['banjir_tinggi', 'longsor_tinggi', 'irisan', 'gabungan']) {
    const luas = body[key]?.luas_km2;
    if (!Number.isFinite(luas) || luas < 0) return `luas ${key} tidak sah`;
  }
  return '';
}

export function cekRilisMedan(status, body, timing) {
  if (status !== 200) return `HTTP ${status} (${body?.reason ?? 'medan tidak tersedia'})`;
  if (body?.kode !== '13.71' || body.bahaya !== 'longsor' || body.status !== 'ada' ||
      !Array.isArray(body.kelas) || !body.kelas.length || !(body.seluruh?.sel > 0)) {
    return 'jawaban medan Padang tidak lengkap';
  }
  if (!/(?:^|,\s*)medan;desc="(?:hitung|simpanan|memori)"(?:;|,|$)/.test(timing ?? '')) {
    return 'asal jawaban tidak terbaca pada Server-Timing';
  }
  return '';
}
