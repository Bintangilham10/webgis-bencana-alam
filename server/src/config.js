import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { vapidProblem } from './lib/web-push.js';

// Isi berkas .env sebagai objek. Berkas yang dibuat dari PowerShell 5.1 (`>` atau
// Out-File) tersimpan sebagai UTF-16 atau UTF-8 ber-BOM; process.loadEnvFile
// membacanya tanpa galat tetapi variabel baris pertamanya tidak pernah terisi.
// Karena itu berkas dibaca sendiri dan tanda BOM-nya dibuang.
export function parseEnvFile(bytes) {
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
  return parseEnv(bytes.toString(utf16 ? 'utf16le' : 'utf8').replace(/^\uFEFF/, ''));
}

// .env di root repo bersifat opsional. Variabel yang sudah ada di environment
// (mis. di CI) tidak ditimpa oleh isi file.
export const ENV_FILE = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(ENV_FILE)) {
  for (const [name, value] of Object.entries(parseEnvFile(readFileSync(ENV_FILE)))) process.env[name] ??= value;
}

// Kunci VAPID untuk Web Push (buat dengan `npm run kunci:push`). Tanpa kunci, push
// tidak aktif dan sisanya berjalan seperti biasa; kunci yang salah bentuk dianggap
// tidak ada, dengan peringatan.
function readVapid(env) {
  const vapid = { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT };
  if (!vapid.publicKey && !vapid.privateKey) return null;
  const problem = vapidProblem(vapid);
  if (problem) console.warn(`Notifikasi push dimatikan: ${problem}.`);
  return problem ? null : vapid;
}

// Asisten tanya-jawab (routes/asisten.js) butuh satu penyedia model:
// - Gemini lewat kunci API dari Google AI Studio (GEMINI_API_KEY). Model bawaannya
//   gemini-3.5-flash-lite: pada kuota gratis (12 Des 2026) ia menjawab satu
//   permintaan dalam ±1 detik, sedangkan gemini-3.8-flash butuh 9–14 detik, dan satu
//   pertanyaan memakai 1 sampai 4 permintaan. ASISTEN_PIKIR = tingkat berpikir model
//   ("bawaan" = tidak dikirim, untuk model yang tidak mengenal pengaturan ini).
// - Layanan lain yang memakai format chat completions OpenAI: ASISTEN_API_URL
//   (mis. https://api.sea-lion.ai/v1), ASISTEN_API_KEY, ASISTEN_MODEL, dan
//   ASISTEN_API_NAMA (nama penyedia yang ditampilkan ke pengguna). Bila
//   ASISTEN_API_URL diisi, layanan ini yang dipakai. Jalan ini ada karena Gemini
//   menolak alamat sebagian server (lihat deploy/README.md). Di sini ASISTEN_PIKIR
//   dikirim sebagai reasoning_effort, hanya bila diisi ("none" atau "mati"
//   mematikan catatan berpikir model penalaran, yang mempercepat jawabannya).
// Tanpa keduanya asisten tidak aktif dan sisanya berjalan seperti biasa.
const THINKING_LEVELS = new Set(['MINIMAL', 'LOW', 'MEDIUM', 'HIGH', 'XHIGH']);
const REASONING_EFFORTS = new Set(['none', 'minimal', 'low', 'medium', 'high', 'xhigh']);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

// Penyedia berformat OpenAI, atau { problem } bila pengaturannya tidak bisa dipakai.
function readCompatibleProvider(env) {
  let url;
  try {
    url = new URL(env.ASISTEN_API_URL.trim());
  } catch {
    return { problem: 'ASISTEN_API_URL bukan alamat yang sah' };
  }
  // Kunci ikut di kepala permintaan, jadi hanya lewat HTTPS (kecuali server model
  // di mesin yang sama).
  const local = url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== 'https:' && !local) return { problem: 'ASISTEN_API_URL harus memakai https' };
  const apiKey = env.ASISTEN_API_KEY?.trim();
  if (!apiKey) return { problem: 'ASISTEN_API_KEY belum diisi' };
  const model = env.ASISTEN_MODEL?.trim();
  if (!model) return { problem: 'ASISTEN_MODEL belum diisi (penyedia ini tidak punya model bawaan)' };
  let reasoningEffort = env.ASISTEN_PIKIR?.trim().toLowerCase() || null;
  if (reasoningEffort === 'bawaan') reasoningEffort = null;
  else if (reasoningEffort === 'mati') reasoningEffort = 'none';
  else if (reasoningEffort && !REASONING_EFFORTS.has(reasoningEffort)) {
    console.warn(`ASISTEN_PIKIR "${env.ASISTEN_PIKIR}" tidak dikenal; tidak dikirim ke penyedia.`);
    reasoningEffort = null;
  }
  return {
    provider: 'openai-kompatibel',
    label: env.ASISTEN_API_NAMA?.trim() || url.hostname,
    apiKey,
    baseUrl: `${url.origin}${url.pathname}`.replace(/\/+$/, ''),
    model,
    reasoningEffort,
  };
}

export function readAssistant(env) {
  const dailyLimit = Number.parseInt(env.ASISTEN_BATAS_HARIAN ?? '', 10);
  // Jumlah pertanyaan per hari (UTC) untuk semua pengguna, supaya kuota gratis
  // penyedia tidak habis oleh satu orang atau satu skrip.
  const limits = { dailyLimit: Number.isSafeInteger(dailyLimit) && dailyLimit >= 0 ? dailyLimit : 200 };

  if (env.ASISTEN_API_URL?.trim()) {
    const { problem, ...provider } = readCompatibleProvider(env);
    if (problem) {
      console.warn(`Asisten dimatikan: ${problem}.`);
      return null;
    }
    return { ...provider, ...limits };
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  // Nilai kosong (compose meneruskan variabel yang tidak diisi sebagai "") = bawaan.
  let thinkingLevel = (env.ASISTEN_PIKIR?.trim() || 'LOW').toUpperCase();
  if (thinkingLevel === 'BAWAAN') thinkingLevel = null;
  else if (!THINKING_LEVELS.has(thinkingLevel)) {
    console.warn(`ASISTEN_PIKIR "${env.ASISTEN_PIKIR}" tidak dikenal; memakai LOW.`);
    thinkingLevel = 'LOW';
  }
  return {
    provider: 'gemini',
    label: 'Google Gemini',
    apiKey,
    model: env.ASISTEN_MODEL?.trim() || 'gemini-3.5-flash-lite',
    thinkingLevel,
    ...limits,
  };
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://sigap:sigap@localhost:5433/sigap',
  schedulerEnabled: process.env.SCHEDULER !== 'off',
  vapid: readVapid(process.env),
  asisten: readAssistant(process.env),
};
