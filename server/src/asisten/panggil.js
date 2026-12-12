// Bagian yang sama untuk semua penghubung model (gemini.js, kompatibel-openai.js):
// jenis galat penyedia, dan satu permintaan HTTP dengan batas waktu dan satu kali
// percobaan ulang.

// kind: 'batas' (kuota/laju penyedia), 'kunci' (kunci API ditolak), 'sibuk'
// (penyedia galat atau tidak menjawab), 'permintaan' (permintaan ditolak).
export class ModelError extends Error {
  constructor(message, { kind, status = null } = {}) {
    super(message);
    this.name = 'ModelError';
    this.kind = kind;
    this.status = status;
  }
}

const RETRY_DELAY_MS = 700;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Jenis galat menurut status HTTP saja; tiap penghubung menambah aturan penyedianya.
export function kindOfStatus(status) {
  if (status === 429) return 'batas';
  if (status === 401 || status === 403) return 'kunci';
  if (status >= 500 || status === 408) return 'sibuk';
  return 'permintaan';
}

// createCaller(...) → call(url, headers, body, signal): mengirim JSON dan
// mengembalikan isi jawabannya, atau melempar ModelError.
// name = nama penyedia untuk pesan galat; kindOf(status, payload) dan
// detailOf(payload) membaca bentuk galat penyedia itu.
// onAttempt({ attempt, ms, status, kind }): dipanggil sesudah tiap permintaan HTTP;
// kind null = berhasil, selain itu jenis galatnya.
export function createCaller({
  name,
  kindOf = kindOfStatus,
  detailOf = () => null,
  timeoutMs = 30_000,
  retryDelayMs = RETRY_DELAY_MS,
  fetch: fetchImpl = globalThis.fetch,
  onAttempt,
}) {
  async function post(url, headers, body, signal, attempt) {
    const started = performance.now();
    const report = (status, kind) => onAttempt?.({ attempt, ms: Math.round(performance.now() - started), status, kind });
    const timeout = AbortSignal.timeout(timeoutMs);
    let res;
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (err) {
      // Dibatalkan pemanggil (pengguna menutup percakapan): diteruskan apa adanya.
      if (signal?.aborted) throw err;
      report(null, 'sibuk');
      throw new ModelError(`${name} tidak menjawab: ${err.cause?.message ?? err.message}`, { kind: 'sibuk' });
    }
    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      const kind = kindOf(res.status, payload);
      report(res.status, kind);
      throw new ModelError(`${name} menolak permintaan (${res.status}): ${detailOf(payload) ?? `HTTP ${res.status}`}`, { kind, status: res.status });
    }
    if (!payload) {
      report(res.status, 'sibuk');
      throw new ModelError(`Jawaban ${name} bukan JSON.`, { kind: 'sibuk', status: res.status });
    }
    report(res.status, null);
    return payload;
  }

  // Galat sementara penyedia dicoba sekali lagi; batas kuota (429) tidak, karena
  // percobaan ulang hanya menghabiskan jatah yang sama.
  return async function call(url, headers, body, signal) {
    try {
      return await post(url, headers, body, signal, 1);
    } catch (err) {
      if (!(err instanceof ModelError) || err.kind !== 'sibuk' || signal?.aborted) throw err;
      await sleep(retryDelayMs);
      return post(url, headers, body, signal, 2);
    }
  };
}
