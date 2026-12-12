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

// Asisten tanya-jawab (routes/asisten.js) memakai model Gemini lewat kunci API dari
// Google AI Studio. Tanpa GEMINI_API_KEY asisten tidak aktif dan sisanya berjalan
// seperti biasa. Model bawaannya gemini-3.5-flash-lite: pada kuota gratis (12 Des
// 2026) ia menjawab satu permintaan dalam ±1 detik, sedangkan gemini-3.8-flash
// butuh 9–14 detik, dan satu pertanyaan memakai 1 sampai 4 permintaan.
// ASISTEN_PIKIR = tingkat berpikir model ("bawaan" = tidak dikirim, untuk model
// yang tidak mengenal pengaturan ini).
const THINKING_LEVELS = new Set(['MINIMAL', 'LOW', 'MEDIUM', 'HIGH', 'XHIGH']);
export function readAssistant(env) {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const dailyLimit = Number.parseInt(env.ASISTEN_BATAS_HARIAN ?? '', 10);
  // Nilai kosong (compose meneruskan variabel yang tidak diisi sebagai "") = bawaan.
  let thinkingLevel = (env.ASISTEN_PIKIR?.trim() || 'LOW').toUpperCase();
  if (thinkingLevel === 'BAWAAN') thinkingLevel = null;
  else if (!THINKING_LEVELS.has(thinkingLevel)) {
    console.warn(`ASISTEN_PIKIR "${env.ASISTEN_PIKIR}" tidak dikenal; memakai LOW.`);
    thinkingLevel = 'LOW';
  }
  return {
    apiKey,
    model: env.ASISTEN_MODEL?.trim() || 'gemini-3.5-flash-lite',
    thinkingLevel,
    // Jumlah pertanyaan per hari (UTC) untuk semua pengguna, supaya kuota gratis
    // Gemini tidak habis oleh satu orang atau satu skrip.
    dailyLimit: Number.isSafeInteger(dailyLimit) && dailyLimit >= 0 ? dailyLimit : 200,
  };
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://sigap:sigap@localhost:5433/sigap',
  schedulerEnabled: process.env.SCHEDULER !== 'off',
  vapid: readVapid(process.env),
  asisten: readAssistant(process.env),
};
