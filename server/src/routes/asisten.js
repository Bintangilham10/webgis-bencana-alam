import express, { Router } from 'express';
import { createTools } from '../asisten/alat.js';
import { answer } from '../asisten/jawab.js';
import * as assistantLog from '../asisten/log.js';
import { createModel, ModelError } from '../asisten/model.js';
import { promptVersion } from '../asisten/prompt.js';
import { config } from '../config.js';
import { rateLimit } from '../lib/rate-limit.js';

// Asisten tanya-jawab: POST /api/asisten menerima percakapan dan menjawab sebagai
// aliran kejadian (Server-Sent Events) dalam satu permintaan:
//   status   { teks }                    alat yang sedang dipanggil
//   rujukan  { alat, sumber, per, daftar } baris data dari alat, digambar browser
//   aksi     { jenis, ... }               perintah memindahkan peta
//   teks     { isi }                      jawaban model
//   selesai  { model, ms, putaran }
//   galat    { pesan }
// Server tidak menyimpan percakapan: browser mengirim ulang beberapa pesan
// terakhir tiap bertanya. Hanya untuk aplikasi web SIGAP (tidak dibuka di
// /api/v1). Tanpa penyedia model (readAssistant di config.js), GET menjawab
// { aktif: false } dan aplikasi web menyembunyikan asistennya.
export const MAX_QUESTION_CHARS = 500;
const MAX_REPLY_CHARS = 2_000;
const MAX_MESSAGES = 12;
const OFF = 'Asisten belum diaktifkan di server ini.';
const HEARTBEAT_MS = 15_000;

const MODEL_ERRORS = {
  batas: 'Layanan AI sedang mencapai batas pemakaiannya. Coba lagi beberapa menit lagi, atau pakai pencarian dan cek risiko di peta.',
  kunci: 'Asisten sedang tidak dapat dipakai (kunci layanan AI ditolak).',
  sibuk: 'Layanan AI sedang tidak menjawab. Coba lagi sebentar lagi.',
  // Penolakan 4xx dari penyedia berasal dari pengaturan atau alamat server (model,
  // wilayah, bentuk permintaan), bukan dari kalimat pengguna: Gemini menjawab
  // pertanyaan yang ditolak karena isinya dengan 200 dan alasan blokir (lihat
  // readResponse di gemini.js).
  permintaan: 'Asisten sedang tidak dapat dipakai (layanan AI menolak permintaan dari server ini). Pakai pencarian dan cek risiko di peta.',
};

// { pesan: [{ peran: 'pengguna' | 'asisten', isi }] } → riwayat untuk model.
// Hanya beberapa pesan terakhir yang dipakai; pesan terakhir harus dari pengguna.
export function validateConversation(body) {
  const messages = body?.pesan;
  if (!Array.isArray(messages) || messages.length === 0) return { error: 'pesan harus berupa daftar yang tidak kosong.' };
  const history = [];
  for (const message of messages.slice(-MAX_MESSAGES)) {
    const role = { pengguna: 'user', asisten: 'assistant' }[message?.peran];
    if (!role || typeof message.isi !== 'string') return { error: 'Tiap pesan butuh peran ("pengguna" atau "asisten") dan isi berupa teks.' };
    const text = message.isi.trim();
    if (!text) continue;
    if (role === 'user' && text.length > MAX_QUESTION_CHARS) return { error: `Pertanyaan paling panjang ${MAX_QUESTION_CHARS} karakter.` };
    history.push({ role, text: text.slice(0, MAX_REPLY_CHARS) });
  }
  if (history.at(-1)?.role !== 'user') return { error: 'Pesan terakhir harus pertanyaan dari pengguna.' };
  return { value: history };
}

// settings = config.asisten (null = mati). model, tools, store, dan now dapat
// diganti saat test; loadRisk = pemuat profil risiko bersama (app.js).
export function createAsistenRouter({
  settings = config.asisten,
  model,
  tools,
  loadRisk,
  store = assistantLog,
  now = () => new Date(),
  limit = {},
  maxConcurrent = 6,
} = {}) {
  const router = Router();
  // Percobaan ke model yang gagal atau diulang dicatat di log server (tanpa isi pertanyaan).
  const logFailedAttempt = ({ attempt, ms, status, kind }) => {
    if (kind) console.warn(`Asisten: percobaan ${attempt} ke model gagal (${status ?? 'tanpa jawaban'}, ${kind}) setelah ${ms} ms`);
  };
  const engine = settings ? (model ?? createModel(settings, { onAttempt: logFailedAttempt })) : null;
  const toolset = settings ? (tools ?? createTools({ loadRisk })) : null;
  const version = toolset ? promptVersion(toolset.declarations) : null;
  let running = 0;

  router.get('/asisten', (req, res) => {
    res.set('Cache-Control', 'no-store').json(
      settings
        ? { aktif: true, penyedia: settings.label, model: engine.model, maks_karakter: MAX_QUESTION_CHARS }
        : { aktif: false },
    );
  });

  router.post(
    '/asisten',
    // Longgar untuk satu orang (satu pertanyaan tiap ±30 detik), tetapi cukup untuk
    // menahan skrip; satu kelas di balik satu IP tetap bisa mencoba bergantian.
    rateLimit({ limit: 30, windowMs: 10 * 60_000, message: 'Terlalu banyak pertanyaan dari jaringan ini. Coba lagi beberapa menit lagi.', ...limit }),
    express.json({ limit: '32kb' }),
    async (req, res) => {
      if (!settings) return res.status(503).json({ error: OFF });
      const { value: history, error } = validateConversation(req.body);
      if (error) return res.status(400).json({ error });
      if ((await store.countToday(now())) >= settings.dailyLimit) {
        return res.status(429).json({ error: 'Kuota pertanyaan asisten hari ini sudah habis. Coba lagi besok, atau pakai pencarian dan cek risiko di peta.' });
      }
      // Dicek tepat sebelum dihitung (tanpa await di antaranya), supaya permintaan
      // yang datang bersamaan tidak melewati batasnya.
      if (running >= maxConcurrent) {
        return res.status(503).set('Retry-After', '10').json({ error: 'Asisten sedang melayani banyak pertanyaan. Coba lagi sebentar lagi.' });
      }

      running++;
      const started = performance.now();
      const controller = new AbortController();
      // Browser menutup sambungan (panel ditutup, pertanyaan dibatalkan): hentikan
      // panggilan model supaya kuotanya tidak terpakai sia-sia.
      res.on('close', () => {
        if (!res.writableEnded) controller.abort();
      });
      res.set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders();
      const send = (event, data) => {
        if (!res.writableEnded && !controller.signal.aborted) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };
      const ping = setInterval(() => {
        if (!res.writableEnded) res.write(': ping\n\n');
      }, HEARTBEAT_MS);

      const entry = { model: engine.model, promptVersion: version, status: 'ok', rounds: 0, tools: [], usage: null, timing: null };
      try {
        const result = await answer({ model: engine, tools: toolset, history, emit: send, signal: controller.signal, now: now() });
        Object.assign(entry, { status: result.status, rounds: result.rounds, tools: result.tools, usage: result.usage, timing: result.timing });
        send('teks', { isi: result.text });
        send('selesai', { model: engine.model, putaran: result.rounds, ms: Math.round(performance.now() - started) });
      } catch (err) {
        if (controller.signal.aborted) {
          entry.status = 'batal';
        } else if (err instanceof ModelError) {
          entry.status = `galat_${err.kind}`;
          console.error(`Asisten: ${err.message}`);
          send('galat', { pesan: MODEL_ERRORS[err.kind] ?? MODEL_ERRORS.sibuk });
        } else {
          entry.status = 'galat';
          console.error('Asisten gagal menjawab', err);
          send('galat', { pesan: 'Terjadi kesalahan saat menyusun jawaban. Coba lagi.' });
        }
      } finally {
        clearInterval(ping);
        running--;
        res.end();
        // Pencatatan tidak boleh menggagalkan jawaban yang sudah terkirim.
        store.record({ ...entry, msTotal: Math.round(performance.now() - started) }).catch((err) => console.error('Catatan asisten gagal disimpan', err));
      }
    },
  );

  return router;
}
