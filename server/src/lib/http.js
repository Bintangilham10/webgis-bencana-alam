// Sengaja terpisah dari recorder/: recorder berjalan sendiri di GitHub Actions
// dan tidak boleh ikut rusak karena perubahan di server.
// BMKG menolak User-Agent yang terlalu polos, dan kebijakan Nominatim meminta
// identitas aplikasi yang bisa dihubungi, jadi identitas + URL repo selalu dikirim.
const USER_AGENT = 'SIGAP-Bencana/0.1 (+https://github.com/Bintangilham10/webgis-bencana-alam)';

export class HttpError extends Error {
  constructor(url, status) {
    super(`HTTP ${status} dari ${url}`);
    this.status = status;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Galat jaringan, batas waktu, 429, dan 5xx layak dicoba lagi; 4xx lain tidak.
export const isRetryable = (err) => !(err instanceof HttpError) || err.status === 429 || err.status >= 500;

// options.signal (opsional) membatalkan permintaan dari luar, di samping batas waktunya:
// dipakai pemanggil yang menjalankan beberapa percobaan dan menghentikan yang kalah.
async function request(url, init, { timeoutMs = 20_000, retries = 1, signal } = {}, read = (res) => res.text()) {
  for (let attempt = 0; ; attempt++) {
    try {
      const limit = AbortSignal.timeout(timeoutMs);
      const res = await fetch(url, { ...init, headers: { 'User-Agent': USER_AGENT, ...init.headers }, signal: signal ? AbortSignal.any([signal, limit]) : limit });
      if (!res.ok) throw new HttpError(url, res.status);
      return await read(res);
    } catch (err) {
      // Yang dibatalkan pemanggilnya tidak dicoba lagi.
      if (attempt < retries && isRetryable(err) && !signal?.aborted) {
        await sleep(1_000 * 2 ** attempt);
        continue;
      }
      if (err instanceof HttpError) throw err;
      throw new Error(`Gagal mengambil ${url}: ${err.cause?.message ?? err.message}`, { cause: err });
    }
  }
}

export const fetchText = (url, options) => request(url, {}, options);

// Isi respons biner (mis. GeoTIFF) sebagai Buffer.
export const fetchBuffer = (url, options) => request(url, {}, options, async (res) => Buffer.from(await res.arrayBuffer()));

export async function fetchJson(url, options) {
  return JSON.parse(await fetchText(url, options));
}

// Ada tidaknya berkas (HEAD, tanpa mengunduh isinya), mis. petak peta: 404 = false.
export async function urlExists(url, options) {
  try {
    return await request(url, { method: 'HEAD' }, { retries: 0, ...options }, () => true);
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) return false;
    throw err;
  }
}

// Formulir POST (application/x-www-form-urlencoded), mis. endpoint CEWS BMKG.
export const postForm = (url, fields, options) => request(url, { method: 'POST', body: new URLSearchParams(fields) }, options);

// POST JSON dengan jawaban JSON, mis. layanan rute Valhalla.
export async function postJson(url, payload, options) {
  const init = { method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'application/json' } };
  return JSON.parse(await request(url, init, options));
}
