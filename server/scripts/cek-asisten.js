// Mencoba asisten dengan model sungguhan dari terminal: satu pertanyaan dikirim
// lewat jalur yang sama dengan POST /api/asisten (model, alat, basis data), lalu
// alat yang dipanggil, jawaban, pemakaian token, dan waktunya dicetak.
//   npm run asisten:cek
//   npm run asisten:cek -- "Status Gunung Semeru sekarang?"
// Butuh GEMINI_API_KEY, atau ASISTEN_API_URL dan kawan-kawannya untuk penyedia lain
// (berkas .env di root repo), dan basis data yang berjalan.
// Tiap pertanyaan memakai kuota model (biasanya 2–3 panggilan).
import { existsSync } from 'node:fs';
import { createTools } from '../src/asisten/alat.js';
import { answer } from '../src/asisten/jawab.js';
import { createModel, ModelError } from '../src/asisten/model.js';
import { promptVersion } from '../src/asisten/prompt.js';
import { config, ENV_FILE } from '../src/config.js';
import { pool } from '../src/db.js';
import { createRiskLoader } from '../src/routes/risk.js';
import { createRainWarnings } from '../src/sources/bmkg-cews.js';

const HINTS = {
  kunci: 'Kunci ditolak. Periksa GEMINI_API_KEY (dibuat di aistudio.google.com) atau ASISTEN_API_KEY: tanpa spasi atau tanda kutip.',
  batas: 'Kuota atau batas laju kunci ini tercapai. Lihat batasnya di halaman penyedia; coba lagi nanti atau pakai model lain lewat ASISTEN_MODEL.',
  sibuk: 'Layanan model tidak menjawab. Periksa sambungan internet dan ASISTEN_API_URL, lalu coba lagi.',
  permintaan:
    'Penyedia menolak permintaan. Bila pesannya "User location is not supported", Google menolak alamat jaringan mesin ini: pakai penyedia lain (deploy/README.md). ' +
    'Bila menyebut thinking, coba ASISTEN_PIKIR=bawaan; bila menyebut model, periksa ASISTEN_MODEL.',
};
const seconds = (ms) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
const number = (n) => new Intl.NumberFormat('id-ID').format(n);

const question = process.argv.slice(2).join(' ').trim() || 'Gempa terakhir di mana?';
if (!config.asisten) {
  if (process.env.ASISTEN_API_URL?.trim()) {
    // Bagian yang kurang sudah disebut config.js pada baris peringatan di atas.
    console.error('Lengkapi ASISTEN_API_URL, ASISTEN_API_KEY, dan ASISTEN_MODEL, lalu jalankan lagi.');
  } else {
    // Sebutkan apa yang salah dengan berkasnya, karena galatnya paling sering di sini.
    let found = `Berkas ${ENV_FILE} belum ada.`;
    if (existsSync(ENV_FILE)) found = `Berkas ${ENV_FILE} ada, tetapi tidak memuat baris GEMINI_API_KEY=... yang terisi.`;
    else if (existsSync(`${ENV_FILE}.txt`)) found = `Yang ada ${ENV_FILE}.txt: ganti namanya menjadi .env (tanpa .txt).`;
    console.error(`GEMINI_API_KEY belum terbaca. ${found}\nBuat berkas itu berisi satu baris GEMINI_API_KEY=<kunci dari aistudio.google.com>, lalu jalankan lagi.`);
  }
  process.exit(1);
}

const model = createModel(config.asisten, {
  onAttempt: ({ attempt, ms, status, kind }) => console.log(`  · model: ${status ?? 'tanpa jawaban'} dalam ${seconds(ms)}${attempt > 1 ? ' (percobaan ulang)' : ''}${kind ? `, gagal (${kind})` : ''}`),
});
const tools = createTools({ loadRisk: createRiskLoader({ rainWarnings: createRainWarnings() }) });
const address = config.asisten.baseUrl ? ` (${config.asisten.baseUrl})` : '';
const thinking = config.asisten.provider === 'gemini' ? ` (tingkat berpikir ${config.asisten.thinkingLevel ?? 'bawaan model'})` : '';
console.log(`Penyedia: ${config.asisten.label}${address}`);
console.log(`Model   : ${model.model}${thinking}`);
console.log(`Versi   : ${promptVersion(tools.declarations)} (petunjuk + ${tools.declarations.length} alat)`);
console.log(`Tanya   : ${question}`);

const started = performance.now();
let failed = false;
try {
  const result = await answer({
    model,
    tools,
    history: [{ role: 'user', text: question }],
    emit(event, data) {
      if (event === 'status') console.log(`  · ${data.teks}`);
      else if (event === 'rujukan') console.log(`  · rujukan ${data.alat}: ${data.daftar.map((r) => r.judul).join(' | ') || 'tanpa baris'} (${data.sumber ?? 'tanpa sumber'}${data.usang ? ', DATA USANG' : ''})`);
      else if (event === 'aksi') console.log(`  · peta → ${data.jenis} ${data.label ?? data.id ?? ''}`);
    },
  });
  console.log(`Jawaban :\n${result.text.split('\n').map((line) => `  ${line}`).join('\n')}`);
  console.log(
    `Status ${result.status} · ${result.rounds} panggilan model · alat: ${result.tools.join(', ') || 'tidak ada'} · ` +
      `token masuk ${number(result.usage.input)}, keluar ${number(result.usage.output)}, berpikir ${number(result.usage.thinking)} · ` +
      `${seconds(performance.now() - started)} (model ${seconds(result.timing.model)}, alat ${seconds(result.timing.tools)})`,
  );
} catch (err) {
  failed = true;
  console.error(`GAGAL   : ${err.message}`);
  if (err instanceof ModelError) console.error(`Petunjuk: ${HINTS[err.kind] ?? HINTS.sibuk}`);
} finally {
  await pool.end();
}
process.exit(failed ? 1 : 0);
