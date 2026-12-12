// Penghubung ke layanan model yang memakai format "chat completions" OpenAI, tanpa
// SDK. Banyak penyedia menerima bentuk yang sama, antara lain SEA-LION dari AI
// Singapore. Dipakai di server yang alamatnya ditolak Gemini (lihat gemini.js dan
// deploy/README.md), dan untuk membandingkan model.
//
// Bentuk luarnya sama dengan gemini.js: { start({ system, tools, history }) →
// { send } }, jadi perulangan alat di jawab.js tidak tahu penyedia mana yang dipakai.
import { createCaller, kindOfStatus } from './panggil.js';

// 402 = saldo atau jatah gratis habis pada sebagian penyedia.
const kindOf = (status) => (status === 402 ? 'batas' : kindOfStatus(status));

// Bentuk galat berbeda antarpenyedia: { error: { message } }, { error: "..." },
// { message }, atau { detail } (teks atau daftar).
function detailOf(payload) {
  const found = payload?.error?.message ?? payload?.error ?? payload?.message ?? payload?.detail;
  if (found == null) return null;
  return (typeof found === 'string' ? found : JSON.stringify(found)).slice(0, 300);
}

// Petunjuk tetap menjadi pesan pertama. Sebagian templat model terbuka menolak
// giliran yang tidak berselang, jadi riwayat dirapikan seperti untuk Gemini:
// dimulai dari pengguna, dan pesan berurutan dari peran yang sama digabung.
export function toMessages(system, history) {
  const messages = [];
  for (const { role, text } of history) {
    const chatRole = role === 'assistant' ? 'assistant' : 'user';
    if (!messages.length && chatRole === 'assistant') continue;
    const last = messages.at(-1);
    if (last?.role === chatRole) last.content += `\n\n${text}`;
    else messages.push({ role: chatRole, content: text });
  }
  return [{ role: 'system', content: system }, ...messages];
}

// `final` = putaran terakhir: alat dimatikan supaya model pasti menulis jawaban.
export function buildChatRequest({ model, messages, tools, final = false, maxOutputTokens, temperature, reasoningEffort }) {
  const body = { model, messages, max_tokens: maxOutputTokens };
  if (temperature != null) body.temperature = temperature;
  // Hanya untuk model penalaran; "none" mematikan catatan berpikirnya.
  if (reasoningEffort) body.reasoning_effort = reasoningEffort;
  if (tools.length) {
    body.tools = tools.map(({ name, description, parameters }) => ({ type: 'function', function: { name, description, parameters } }));
    body.tool_choice = final ? 'none' : 'auto';
  }
  return body;
}

// Isi jawaban berupa teks, atau daftar bagian pada sebagian penyedia. Model
// penalaran yang dilayani tanpa pemisah menulis catatan berpikirnya di dalam
// <think>…</think>; catatan itu bukan bagian dari jawaban.
function textOf(content) {
  const raw = Array.isArray(content)
    ? content
        .filter((part) => part?.type === 'text' && typeof part.text === 'string')
        .map((part) => part.text)
        .join('')
    : typeof content === 'string'
      ? content
      : '';
  return raw.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

// Argumen alat: teks JSON menurut spesifikasi, objek pada sebagian server.
// null = tidak terbaca.
function readArguments(raw) {
  if (raw == null || raw === '') return {};
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

// stop: 'alat' (model meminta alat), 'selesai', 'terpotong' (batas token),
// 'diblokir' (ditolak filter penyedia), atau 'galat' (jawaban tidak bisa dipakai).
export function readChatResponse(json) {
  const thinking = json.usage?.completion_tokens_details?.reasoning_tokens ?? 0;
  const usage = {
    input: json.usage?.prompt_tokens ?? 0,
    // completion_tokens sudah termasuk token berpikir; di sini dipisah seperti Gemini.
    output: Math.max(0, (json.usage?.completion_tokens ?? 0) - thinking),
    thinking,
  };
  const choice = json.choices?.[0];
  const message = choice?.message;
  const reason = choice?.finish_reason ?? null;
  if (!message) return { content: null, text: '', calls: [], stop: reason === 'content_filter' ? 'diblokir' : 'galat', reason, usage };

  const calls = [];
  const toolCalls = [];
  for (const call of Array.isArray(message.tool_calls) ? message.tool_calls : []) {
    const name = call?.function?.name;
    if (!name) continue;
    const args = readArguments(call.function.arguments);
    const id = call.id ?? `panggilan_${toolCalls.length + 1}`;
    calls.push({ id, name, args: args ?? {} });
    // Panggilan dikirim balik seperti diterima (penyedia boleh menitipkan isian
    // sendiri di dalamnya, mis. tanda pikir Gemini). Hanya id yang kosong dan
    // argumen yang bukan teks JSON dibetulkan, karena keduanya ditolak saat dikirim.
    const sent = typeof call.function.arguments === 'string' && call.function.arguments && args !== null ? call.function.arguments : JSON.stringify(args ?? {});
    toolCalls.push({ ...call, id, type: call.type ?? 'function', function: { ...call.function, arguments: sent } });
  }

  let stop = 'galat';
  if (calls.length) stop = 'alat';
  else if (reason === 'stop') stop = 'selesai';
  else if (reason === 'length' || reason === 'model_length') stop = 'terpotong';
  else if (reason === 'content_filter') stop = 'diblokir';
  const content = { role: 'assistant', content: message.content ?? null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) };
  return { content, text: textOf(message.content), calls, stop, reason, usage };
}

export function createOpenAiCompatibleModel({
  apiKey,
  baseUrl,
  model,
  label = 'Layanan AI',
  maxOutputTokens = 2048,
  // Rendah supaya jawaban atas pertanyaan yang sama tidak banyak berubah.
  temperature = 0.2,
  reasoningEffort = null,
  timeoutMs,
  retryDelayMs,
  fetch: fetchImpl,
  // onAttempt({ attempt, ms, status, kind }): lihat createCaller di panggil.js.
  onAttempt,
} = {}) {
  const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const call = createCaller({ name: label, kindOf, detailOf, timeoutMs, retryDelayMs, fetch: fetchImpl, onAttempt });

  return {
    provider: 'openai-kompatibel',
    model,
    start({ system, tools = [], history }) {
      const messages = toMessages(system, history);
      return {
        // results = hasil alat dari langkah sebelumnya: [{ id, name, response }],
        // berurutan sama dengan panggilannya.
        async send(results, { final = false, signal } = {}) {
          for (const { id, response } of results ?? []) messages.push({ role: 'tool', tool_call_id: id, content: JSON.stringify(response) });
          const body = buildChatRequest({ model, messages, tools, final, maxOutputTokens, temperature, reasoningEffort });
          const reply = readChatResponse(await call(url, { Authorization: `Bearer ${apiKey}` }, body, signal));
          if (reply.content) messages.push(reply.content);
          return reply;
        },
      };
    },
  };
}
