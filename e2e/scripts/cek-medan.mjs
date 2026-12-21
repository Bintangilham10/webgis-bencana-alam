// Verifikasi bagian "Kelas terhadap medan" pada server yang sedang berjalan, lokal
// atau produksi: apakah server bisa mengambil data elevasi, berapa lama hitungan
// pertama dan permintaan berikutnya, apakah hasilnya tersimpan, apa yang dijawab untuk
// wilayah kecil, besar, kepulauan, dan yang selnya terlalu sedikit, dan apakah rute lain
// tetap terlayani selama server menghitung.
//
// Hanya mengirim GET. Server menyimpan hasil tiap wilayah yang dihitungnya di basis
// datanya (tabel medan_kelas), sama seperti untuk permintaan pengguna, jadi angka
// "pertama" hanya berarti untuk wilayah yang belum pernah dihitung server itu. Asal tiap
// jawaban (dihitung, dari basis data, atau dari memori) dan lama tiap tahapnya dibaca
// dari header Server-Timing; server lama yang tidak mengirim header itu dinilai dari
// lama jawabannya saja.
// Memori dan CPU server tidak bisa dibaca dari sini: lihat docs/analisis-wilayah-tahap-2.md.
//
// Pemakaian (di e2e/):
//   npm run medan                                              API lokal (http://localhost:3000)
//   npm run medan -- --api https://alamat-server               server lain
//   npm run medan -- --serentak 18.71,33.74,51.71,73.71        wilayah untuk uji serentak
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeLiveBuild } from './build-tayang.mjs';
import { statusElevasi } from './status-medan.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
};
const API = option('api', process.env.SIGAP_API ?? 'http://localhost:3000').replace(/\/$/, '');
const RESULTS = join(dirname(fileURLToPath(import.meta.url)), '..', 'hasil');
// Di bawah batas ini sebuah jawaban dianggap berasal dari hasil tersimpan di server,
// bukan hitungan baru (yang selalu mengambil ubin elevasi dari luar). Batasnya empat
// kali waktu satu permintaan ringan ke server itu, paling sedikit 150 ms; dihitung
// sesudah server diukur (lihat bawah).
let cachedBelow = 150;
// Di atas ini hitungan pertama dicatat lambat (pengguna melihat "Menghitung…" selama itu).
const SLOW_MS = 20_000;

// Wilayah contoh menurut sifatnya. Kodenya kode Kemendagri kab/kota.
const REGIONS = [
  { kode: '12.73', sifat: 'kota kecil' },
  { kode: '13.71', sifat: 'kota sedang di pesisir' },
  { kode: '32.17', sifat: 'kabupaten sedang berbukit' },
  { kode: '81.01', sifat: 'kabupaten kepulauan' },
  { kode: '93.01', sifat: 'kabupaten terluas (sel diambil contoh)' },
  { kode: '31.01', sifat: 'pulau-pulau kecil (sel bisa terlalu sedikit)' },
];
const CONCURRENT = option('serentak', '18.71,33.74,51.71,73.71').split(',').map((kode) => kode.trim()).filter(Boolean);

async function timed(path) {
  const start = performance.now();
  try {
    const res = await fetch(`${API}${path}`, { headers: { 'Accept-Encoding': 'gzip' }, signal: AbortSignal.timeout(120_000) });
    const text = await res.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      // Bukan JSON (mis. halaman galat proksi): dicatat sebagai teks pendek.
    }
    return { ms: Math.round(performance.now() - start), status: res.status, body, text: body ? null : text.slice(0, 120), retryAfter: res.headers.get('retry-after'), server: serverTiming(res.headers.get('server-timing')) };
  } catch (err) {
    return { ms: Math.round(performance.now() - start), status: 0, body: null, text: err.name === 'TimeoutError' ? 'tidak dijawab dalam 120 detik' : err.message, server: null };
  }
}

// Header Server-Timing rute /medan (server/src/risk/medan-layanan.js): asal jawaban
// ("hitung", "simpanan", atau "memori") dan lama tiap tahap menurut server. null bila
// server tidak mengirimnya.
function serverTiming(header) {
  const items = String(header ?? '').split(',').map((item) => item.trim());
  const pick = (name) => items.find((item) => item === name || item.startsWith(`${name};`));
  const dur = (item) => (item?.match(/dur=([\d.]+)/) ? Number(item.match(/dur=([\d.]+)/)[1]) : null);
  const desc = (item) => item?.match(/desc="([^"]*)"/)?.[1] ?? null;
  const medan = pick('medan');
  if (!medan) return null;
  const tiles = pick('ubin');
  return { asal: desc(medan), total_ms: dur(medan), ...(tiles && { ubin_ms: dur(tiles), ubin: desc(tiles), lain_ms: dur(pick('lain')) }) };
}
// " (server: 1848 ms = ubin 1324 ms [4 ubin 4 percobaan] + lain 524 ms)" atau asalnya saja.
const ORIGIN = { hitung: 'dihitung', simpanan: 'dari basis data', memori: 'dari memori' };
function describeServer(server) {
  if (!server) return '';
  if (server.asal !== 'hitung') return ` (${ORIGIN[server.asal] ?? server.asal})`;
  return ` (server: ${server.total_ms} ms = ubin ${server.ubin_ms} ms [${server.ubin}] + lain ${server.lain_ms} ms)`;
}

const problems = [];
const check = (ok, message) => {
  if (!ok) problems.push(message);
  return ok;
};

// Isi satu jawaban /medan: milik wilayah dan bahaya yang diminta, dan hitungannya utuh.
function inspect(kode, bahaya, { status, body }) {
  if (status !== 200 || !body) return null;
  check(body.kode === kode && body.bahaya === bahaya, `${kode} ${bahaya}: jawaban berlabel ${body.kode} ${body.bahaya}`);
  check(body.sumber?.id === 'terrain-tiles', `${kode}: jawaban tanpa keterangan sumber elevasi`);
  if (body.status !== 'ada') return { status: body.status };
  const cells = body.kelas.reduce((sum, k) => sum + k.sel, 0);
  check(cells === body.seluruh.sel, `${kode} ${bahaya}: jumlah sel per kelas ${cells} ≠ seluruh ${body.seluruh.sel}`);
  const measured = body.kelas.filter((k) => k.lereng_derajat);
  for (const k of measured) check(k.lereng_derajat.q1 <= k.lereng_derajat.median && k.lereng_derajat.median <= k.lereng_derajat.q3 && k.elevasi_m.q1 <= k.elevasi_m.median && k.elevasi_m.median <= k.elevasi_m.q3, `${kode} ${bahaya} kelas ${k.id}: kuartil tidak berurutan`);
  return { status: 'ada', sel: body.seluruh.sel, ubin: body.ubin, langkah_contoh: body.langkah_contoh, piksel_m: body.piksel_m, kelas_terukur: measured.map((k) => k.id), kelas_terlalu_sedikit: body.kelas.filter((k) => !k.lereng_derajat).map((k) => `${k.id} (${k.sel} sel)`) };
}

async function region({ kode, sifat }) {
  const path = (bahaya) => `/api/analisis-wilayah/${kode}/medan?bahaya=${bahaya}`;
  const first = await timed(path('longsor'));
  const row = { kode, sifat, pertama_ms: first.ms, http: first.status };
  if (first.status === 503) {
    row.alasan = first.body?.reason ?? null;
    row.coba_lagi_detik = first.retryAfter;
    check(false, `${kode}: 503 ${row.alasan ?? ''} (server tidak berhasil mengambil elevasi atau wilayahnya terlalu berat)`);
    return row;
  }
  // 404 dari rute ini berarti rutenya sendiri belum ada di server (kode wilayah yang
  // tidak dikenal dijawab 404 juga, tetapi wilayah contoh di sini semuanya ada).
  if (first.status === 404) row.rute_tidak_ada = true;
  if (!check(first.status === 200, `${kode}: HTTP ${first.status} ${first.text ?? first.body?.error ?? ''}`)) return row;
  Object.assign(row, inspect(kode, 'longsor', first));
  row.server = first.server;
  row.dari_cache = first.server ? first.server.asal !== 'hitung' : first.ms < cachedBelow && row.status === 'ada';
  if (first.ms > SLOW_MS) row.catatan = `hitungan pertama lebih dari ${SLOW_MS / 1000} detik`;
  // Permintaan yang sama lagi, lalu bahaya kedua: keduanya harus dijawab dari hasil tersimpan.
  const again = await timed(path('longsor'));
  const second = await timed(path('banjir'));
  row.kedua_ms = again.ms;
  row.bahaya_kedua_ms = second.ms;
  check(again.status === 200 && JSON.stringify(again.body) === JSON.stringify(first.body), `${kode}: permintaan kedua tidak sama dengan yang pertama`);
  check(again.ms < cachedBelow, `${kode}: permintaan kedua ${again.ms} ms (hasil tidak tersimpan?)`);
  check(second.status === 200 && second.ms < cachedBelow, `${kode}: bahaya kedua ${second.ms} ms, HTTP ${second.status} (elevasi diambil ulang?)`);
  // Menurut servernya sendiri: yang kedua dan bahaya kedua tidak dihitung lagi.
  for (const [response, nama] of [[again, 'permintaan kedua'], [second, 'bahaya kedua']]) {
    if (first.server || response.server) {
      check(['memori', 'simpanan'].includes(response.server?.asal), `${kode}: ${nama} tidak terbukti memakai hasil tersimpan`);
    }
  }
  const flood = inspect(kode, 'banjir', second);
  if (row.status === 'ada' && flood?.status === 'ada') check(flood.sel === row.sel, `${kode}: jumlah sel banjir ${flood.sel} ≠ longsor ${row.sel}`);
  return row;
}

// Rute lain yang dipakai pengguna, diukur sebelum dan selama server menghitung medan.
const OTHER = ['/api/health', '/api/outlook', '/api/earthquakes?days=7', '/api/analisis-wilayah/13.71?bahaya=longsor'];
async function others() {
  const out = {};
  for (const path of OTHER) {
    const r = await timed(path);
    out[path] = { ms: r.ms, http: r.status };
  }
  return out;
}

// Beberapa wilayah yang belum tersimpan diminta sekaligus. Server menghitungnya satu
// per satu (antrean), jadi yang diamati: semuanya selesai, dan rute ringan tetap dijawab
// selama itu.
async function concurrent() {
  const pings = [];
  let running = true;
  const pinger = (async () => {
    while (running) {
      const r = await timed('/api/health');
      pings.push(r);
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  })();
  const start = performance.now();
  const results = await Promise.all(CONCURRENT.map((kode) => timed(`/api/analisis-wilayah/${kode}/medan?bahaya=longsor`).then((r) => ({ kode, ms: r.ms, http: r.status, status: r.body?.status ?? null, alasan: r.body?.reason ?? null, ubin: r.body?.ubin ?? null, server: r.server }))));
  const during = await others();
  running = false;
  await pinger;
  const times = pings.map((p) => p.ms).sort((a, b) => a - b);
  const failed = pings.filter((p) => p.status !== 200).length;
  for (const r of results) check(r.http === 200, `serentak ${r.kode}: HTTP ${r.http} ${r.alasan ?? ''}`);
  check(failed === 0, `selama hitungan serentak, ${failed} dari ${pings.length} permintaan /api/health tidak dijawab 200`);
  return {
    wilayah: results,
    seluruhnya_ms: Math.round(performance.now() - start),
    // Hanya jawaban 200 yang bisa berasal dari hasil tersimpan; galat yang cepat bukan.
    sudah_tersimpan: results.filter((r) => r.http === 200 && (r.server ? r.server.asal !== 'hitung' : r.ms < cachedBelow)).map((r) => r.kode),
    health_selama_hitungan: { n: pings.length, gagal: failed, median_ms: times[Math.floor(times.length / 2)] ?? null, maks_ms: times.at(-1) ?? null },
    rute_lain_sesudahnya: during,
  };
}

const started = new Date();
console.log(`Memeriksa /medan di ${API}`);
const build = await describeLiveBuild(API);
if (build) console.log(build);
const before = await others();
check(before['/api/health'].http === 200, `server tidak sehat: /api/health HTTP ${before['/api/health'].http}`);
// Waktu satu permintaan ringan (nilai tengah dari lima), sebagai ukuran jarak ke server.
const pings = [];
for (let i = 0; i < 5; i++) pings.push((await timed('/api/health')).ms);
const roundTrip = pings.sort((a, b) => a - b)[2];
cachedBelow = Math.max(150, roundTrip * 4);
console.log(`  satu permintaan ringan ${roundTrip} ms; jawaban di bawah ${cachedBelow} ms dianggap dari hasil tersimpan`);
const rows = [];
for (const item of REGIONS) {
  const row = await region(item);
  rows.push(row);
  const detail = row.status === 'ada' ? `${row.sel} sel, ${row.ubin} ubin, langkah ${row.langkah_contoh}` : (row.status ?? row.alasan ?? '');
  // Server lama tanpa header Server-Timing: asalnya ditaksir dari lama jawabannya.
  let origin = describeServer(row.server);
  if (!row.server && row.dari_cache) origin = ' (tersimpan)';
  console.log(`  ${row.kode}  ${String(row.pertama_ms).padStart(6)} ms${origin}  lalu ${row.kedua_ms ?? '-'} ms, bahaya kedua ${row.bahaya_kedua_ms ?? '-'} ms  ${detail}  [${row.sifat}]`);
  // Sumber elevasi gagal: server menahan permintaan berikutnya selama 30 detik, jadi
  // wilayah lain akan ikut dijawab 503 tanpa dicoba. Berhenti di sini.
  if (row.http === 503 && row.alasan === 'elevasi_tidak_tersedia') break;
  // Rutenya belum ada di server ini: wilayah lain akan dijawab sama. Berhenti di sini.
  if (row.rute_tidak_ada) break;
}
const elevationDown = rows.some((row) => row.alasan === 'elevasi_tidak_tersedia');
const routeMissing = rows.some((row) => row.rute_tidak_ada);
if (routeMissing) {
  console.log('\nServer ini menjawab 404 untuk /api/analisis-wilayah/:kode/medan: rute itu belum ada di kode yang tayang.');
  console.log('Itu berarti deploy yang membawa bagian medan belum sampai ke server ini. Pemeriksaan dihentikan; jalankan `npm run rilis` untuk memastikannya.');
}
const together = elevationDown || routeMissing ? null : await concurrent();
if (together) {
  console.log(`  serentak ${CONCURRENT.join(', ')}: ${together.seluruhnya_ms} ms; /api/health selama itu median ${together.health_selama_hitungan.median_ms} ms, terlama ${together.health_selama_hitungan.maks_ms} ms (${together.health_selama_hitungan.n} permintaan, ${together.health_selama_hitungan.gagal} gagal)`);
  if (together.sudah_tersimpan.length) console.log(`  catatan: ${together.sudah_tersimpan.join(', ')} sudah tersimpan di server, jadi tidak menguji hitungan serentak; pakai --serentak dengan kode lain.`);
}
const after = await others();

const cold = rows.filter((row) => row.status === 'ada' && !row.dari_cache);
const report = {
  diukur: started.toISOString(),
  server: API,
  permintaan_ringan_ms: roundTrip,
  batas_tersimpan_ms: cachedBelow,
  elevasi_terjangkau: statusElevasi([...rows, ...(together?.wilayah ?? [])]),
  wilayah: rows,
  hitungan_pertama_ms: cold.length ? { n: cold.length, tercepat: Math.min(...cold.map((r) => r.pertama_ms)), terlama: Math.max(...cold.map((r) => r.pertama_ms)) } : null,
  serentak: together,
  rute_lain: { sebelum: before, sesudah: after },
  masalah: problems,
};
if (report.elevasi_terjangkau === null) console.log('Koneksi ke sumber elevasi belum teruji. Tidak ada unduhan ubin baru yang terkonfirmasi.');
await mkdir(RESULTS, { recursive: true });
const file = join(RESULTS, `cek-medan-${new URL(API).hostname.replace(/[^a-z0-9.-]/gi, '_')}.json`);
await writeFile(file, `${JSON.stringify(report, null, 2)}\n`);
console.log(`Hasil lengkap: ${file}`);
if (problems.length) {
  console.log(`\n${problems.length} masalah:`);
  for (const message of problems) console.log(`  - ${message}`);
  process.exitCode = 1;
} else console.log('\nTidak ada masalah yang terdeteksi dari sisi HTTP. Memori dan CPU server diperiksa terpisah.');
