// Penghubung ke model Gemini (Google) lewat REST `generateContent`, tanpa SDK.
// Satu "sesi" = satu pertanyaan pengguna: riwayat percakapan, lalu bolak-balik
// panggilan alat (function calling) sampai model menulis jawaban.
//
// Aturan Gemini 3 ke atas yang dijaga di sini: bagian jawaban model yang berisi
// functionCall membawa `thoughtSignature`, dan harus dikirim balik persis seperti
// diterima. Karena itu isi jawaban model disimpan utuh (tidak dibangun ulang), dan
// semua hasil alat dari satu langkah dikirim dalam satu giliran, sesudah semua
// panggilannya. Tanpa itu API menjawab 400.
//
// Modul lain hanya memakai bentuk { start({ system, tools, history }) → { send } },
// jadi penyedia model lain bisa ditambahkan tanpa mengubah perulangan alatnya.
const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const RETRY_DELAY_MS = 700;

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

// Kunci yang salah atau kedaluwarsa dijawab Gemini dengan 400 dan reason
// API_KEY_INVALID (dicek 12 Des 2026), bukan 401 atau 403.
const kindOf = (status, error) => {
  if (status === 429) return 'batas';
  const invalidKey = Array.isArray(error?.details) && error.details.some((detail) => detail?.reason === 'API_KEY_INVALID');
  if (status === 401 || status === 403 || invalidKey) return 'kunci';
  if (status >= 500 || status === 408) return 'sibuk';
  return 'permintaan';
};

// Riwayat dari browser hanya teks. Gemini meminta giliran pertama dari pengguna;
// pesan berurutan dari peran yang sama digabung supaya giliran tetap berselang.
export function toContents(history) {
  const contents = [];
  for (const { role, text } of history) {
    const geminiRole = role === 'assistant' ? 'model' : 'user';
    if (!contents.length && geminiRole === 'model') continue;
    const last = contents.at(-1);
    if (last?.role === geminiRole) last.parts.push({ text });
    else contents.push({ role: geminiRole, parts: [{ text }] });
  }
  return contents;
}

// `final` = putaran terakhir: alat dimatikan supaya model pasti menulis jawaban.
export function buildRequest({ system, contents, tools, final = false, maxOutputTokens, thinkingLevel }) {
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    // Suhu dan parameter sampling sengaja tidak dikirim: model Gemini 3.6 ke atas
    // mengabaikannya dan kelak menolaknya.
    generationConfig: { maxOutputTokens },
  };
  if (thinkingLevel) body.generationConfig.thinkingConfig = { thinkingLevel };
  if (tools.length) {
    body.tools = [{ functionDeclarations: tools.map(({ name, description, parameters }) => ({ name, description, parameters })) }];
    body.toolConfig = { functionCallingConfig: { mode: final ? 'NONE' : 'AUTO' } };
  }
  return body;
}

const BLOCKED = new Set(['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'LANGUAGE', 'ESCALATION', 'PUP_LIMITED_DISABLED']);

// stop: 'alat' (model meminta alat), 'selesai', 'terpotong' (batas token),
// 'diblokir' (ditolak filter penyedia), atau 'galat' (jawaban tidak bisa dipakai).
export function readResponse(json) {
  const usage = {
    input: json.usageMetadata?.promptTokenCount ?? 0,
    output: json.usageMetadata?.candidatesTokenCount ?? 0,
    thinking: json.usageMetadata?.thoughtsTokenCount ?? 0,
  };
  const candidate = json.candidates?.[0];
  if (!candidate) {
    return { content: null, text: '', calls: [], stop: json.promptFeedback?.blockReason ? 'diblokir' : 'galat', reason: json.promptFeedback?.blockReason ?? null, usage };
  }
  const parts = candidate.content?.parts ?? [];
  const text = parts
    .filter((part) => typeof part.text === 'string' && !part.thought)
    .map((part) => part.text)
    .join('')
    .trim();
  const calls = parts
    .filter((part) => part.functionCall?.name)
    .map((part) => ({ id: part.functionCall.id ?? null, name: part.functionCall.name, args: part.functionCall.args ?? {} }));
  const reason = candidate.finishReason ?? null;
  let stop = 'galat';
  if (calls.length) stop = 'alat';
  else if (reason === 'STOP') stop = 'selesai';
  else if (reason === 'MAX_TOKENS') stop = 'terpotong';
  else if (BLOCKED.has(reason)) stop = 'diblokir';
  // Isi jawaban disimpan apa adanya (termasuk thoughtSignature) untuk dikirim balik.
  const content = parts.length ? { ...candidate.content, role: candidate.content.role ?? 'model' } : null;
  return { content, text, calls, stop, reason, usage };
}

// Hasil alat harus berupa objek JSON; `id` dikembalikan bila model memberikannya.
const toFunctionResponse = ({ id, name, response }) => ({
  functionResponse: { name, response, ...(id ? { id } : {}) },
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createGeminiModel({
  apiKey,
  model = 'gemini-3.5-flash-lite',
  thinkingLevel = 'LOW',
  maxOutputTokens = 2048,
  timeoutMs = 30_000,
  retryDelayMs = RETRY_DELAY_MS,
  baseUrl = BASE_URL,
  fetch: fetchImpl = globalThis.fetch,
  // onAttempt({ attempt, ms, status, kind }): dipanggil sesudah tiap permintaan HTTP;
  // kind null = berhasil, selain itu jenis galatnya (lihat ModelError).
  onAttempt,
} = {}) {
  const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`;

  async function post(body, signal, attempt) {
    const started = performance.now();
    const report = (status, kind) => onAttempt?.({ attempt, ms: Math.round(performance.now() - started), status, kind });
    const timeout = AbortSignal.timeout(timeoutMs);
    let res;
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (err) {
      // Dibatalkan pemanggil (pengguna menutup percakapan): diteruskan apa adanya.
      if (signal?.aborted) throw err;
      report(null, 'sibuk');
      throw new ModelError(`Gemini tidak menjawab: ${err.cause?.message ?? err.message}`, { kind: 'sibuk' });
    }
    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      const detail = payload?.error?.message ?? `HTTP ${res.status}`;
      const kind = kindOf(res.status, payload?.error);
      report(res.status, kind);
      throw new ModelError(`Gemini menolak permintaan (${res.status}): ${detail}`, { kind, status: res.status });
    }
    if (!payload) {
      report(res.status, 'sibuk');
      throw new ModelError('Jawaban Gemini bukan JSON.', { kind: 'sibuk', status: res.status });
    }
    report(res.status, null);
    return payload;
  }

  // Galat sementara penyedia dicoba sekali lagi; batas kuota (429) tidak, karena
  // percobaan ulang hanya menghabiskan jatah yang sama.
  async function call(body, signal) {
    try {
      return await post(body, signal, 1);
    } catch (err) {
      if (!(err instanceof ModelError) || err.kind !== 'sibuk' || signal?.aborted) throw err;
      await sleep(retryDelayMs);
      return post(body, signal, 2);
    }
  }

  return {
    provider: 'gemini',
    model,
    start({ system, tools = [], history }) {
      const contents = toContents(history);
      return {
        // results = hasil alat dari langkah sebelumnya: [{ id, name, response }].
        async send(results, { final = false, signal } = {}) {
          if (results?.length) contents.push({ role: 'user', parts: results.map(toFunctionResponse) });
          const reply = readResponse(await call(buildRequest({ system, contents, tools, final, maxOutputTokens, thinkingLevel }), signal));
          if (reply.content) contents.push(reply.content);
          return reply;
        },
      };
    },
  };
}
