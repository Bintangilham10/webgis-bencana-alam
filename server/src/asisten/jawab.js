// Satu pertanyaan → satu jawaban: model boleh memanggil alat beberapa putaran,
// lalu menulis jawabannya. Semua batas ada di kode ini (bukan hanya di petunjuk
// model): jumlah panggilan model, jumlah alat per putaran, dan waktu tiap alat.
import { ago, localStamp, ToolInputError } from './alat.js';
import { SYSTEM_PROMPT, timeContext } from './prompt.js';

export const LIMITS = {
  // Panggilan model per pertanyaan; yang terakhir tanpa alat, jadi selalu ada jawaban.
  maxModelCalls: 4,
  maxToolsPerRound: 4,
  // Cek risiko menunggu layanan luar (InaRISK sampai 10 detik per peta).
  toolTimeoutMs: 20_000,
};

// Jawaban pengganti bila model tidak menghasilkan teks yang bisa dipakai.
export const FALLBACK = {
  diblokir: 'Maaf, pertanyaan itu tidak bisa saya jawab. Saya bisa membantu soal gempa, gunung api, cuaca, risiko di suatu lokasi, dan cara bersiap menghadapi bencana.',
  kosong: 'Maaf, saya belum berhasil menyusun jawaban. Coba tanyakan lagi dengan kalimat lain, atau pakai pencarian dan cek risiko di peta.',
};

class ToolTimeout extends Error {}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new ToolTimeout()), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// history: [{ role: 'user' | 'assistant', text }], diakhiri pesan pengguna.
// emit(event, data) mengirim kejadian ke browser: status, rujukan, aksi.
// Mengembalikan { text, status, rounds, tools, usage, timing }.
export async function answer({ model, tools, history, emit = () => {}, signal, now = new Date(), limits = LIMITS }) {
  const usage = { input: 0, output: 0, thinking: 0 };
  const timing = { model: 0, tools: 0 };
  const used = [];

  // Waktu sekarang ditempel pada pertanyaan terakhir (lihat prompt.js).
  const last = history.at(-1);
  const session = model.start({
    system: SYSTEM_PROMPT,
    tools: tools.declarations,
    history: [...history.slice(0, -1), { ...last, text: `${timeContext(now)}\n\n${last.text}` }],
  });

  async function runTool(call, index) {
    if (index >= limits.maxToolsPerRound) {
      return { id: call.id, name: call.name, response: { error: 'Terlalu banyak alat dipanggil sekaligus. Panggil lagi bila masih diperlukan.' } };
    }
    if (!tools.has(call.name)) {
      return { id: call.id, name: call.name, response: { error: `Alat "${call.name}" tidak ada.` } };
    }
    used.push(call.name);
    emit('status', { teks: tools.statusText(call.name) });
    try {
      const result = await withTimeout(tools.run(call.name, call.args, { now }), limits.toolTimeoutMs);
      const source = result.source ?? null;
      // Sinkronisasi sumber yang terhenti tidak boleh membuat data lama terbaca
      // sebagai keadaan saat ini: model dan pengguna diberi tahu umur datanya.
      const stale = Boolean(source?.at && source.staleAfterMs && now.getTime() - new Date(source.at).getTime() > source.staleAfterMs);
      if (source || result.refs?.length) {
        emit('rujukan', { alat: call.name, sumber: source?.name ?? null, per: source?.at ?? null, usang: stale, daftar: result.refs ?? [] });
      }
      if (result.action) emit('aksi', result.action);
      const response = { ...result.data };
      if (source) response.sumber = source.name;
      if (source?.at) response.data_per = localStamp(source.at);
      if (stale) {
        response.peringatan_data = `Data ini terakhir diperbarui ${ago(source.at, now)} (${localStamp(source.at)}), jadi mungkin tidak menggambarkan keadaan sekarang. Katakan hal ini di kalimat pertama jawaban.`;
      }
      return { id: call.id, name: call.name, response };
    } catch (err) {
      if (err instanceof ToolInputError) return { id: call.id, name: call.name, response: { error: err.message } };
      // Galat data tidak menghentikan percakapan: model diberi tahu datanya tidak
      // tersedia, supaya ia mengatakannya kepada pengguna alih-alih menebak.
      if (!(err instanceof ToolTimeout)) console.error(`Alat asisten ${call.name} gagal`, err);
      const why = err instanceof ToolTimeout ? 'sumber datanya terlalu lama menjawab' : 'terjadi galat saat mengambil data';
      return { id: call.id, name: call.name, response: { error: `Data tidak dapat diambil saat ini (${why}). Sampaikan ke pengguna bahwa datanya sedang tidak tersedia; jangan menebak isinya.` } };
    }
  }

  let results;
  let rounds = 0;
  let step;
  while (rounds < limits.maxModelCalls) {
    rounds++;
    const final = rounds === limits.maxModelCalls;
    if (results) emit('status', { teks: 'Menyusun jawaban…' });
    const startedModel = performance.now();
    step = await session.send(results, { final, signal });
    timing.model += performance.now() - startedModel;
    for (const key of Object.keys(usage)) usage[key] += step.usage?.[key] ?? 0;
    if (step.stop !== 'alat' || final) break;

    const startedTools = performance.now();
    // Semua panggilan dalam satu langkah dijawab sekaligus dan berurutan sama,
    // seperti yang diminta API (lihat gemini.js).
    results = await Promise.all(step.calls.map(runTool));
    timing.tools += performance.now() - startedTools;
    signal?.throwIfAborted();
  }

  let status = 'ok';
  let text = step.text;
  if (step.stop === 'diblokir') {
    status = 'diblokir';
    text = FALLBACK.diblokir;
  } else if (!text) {
    status = 'kosong';
    text = FALLBACK.kosong;
  } else if (step.stop === 'terpotong') {
    status = 'terpotong';
  }
  return {
    text,
    status,
    rounds,
    tools: used,
    usage,
    timing: { model: Math.round(timing.model), tools: Math.round(timing.tools) },
  };
}
