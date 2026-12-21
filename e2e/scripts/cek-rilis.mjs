// Langkah pertama sesudah deploy: apakah server sudah menjalankan build yang diuji di
// laptop? Nama berkas di halaman depan server dibandingkan dengan web/dist lokal (nama
// itu memuat hash isinya), lalu beberapa rute yang ditambahkan putaran-putaran terakhir
// diperiksa ada atau tidaknya. Bila hasilnya "belum", pemeriksaan lain (npm run medan,
// narasi, sintesis, uji browser) tidak perlu dijalankan dulu: semuanya akan gagal
// dengan sebab yang sama.
//
// Hanya membaca (lima permintaan GET). web/dist harus hasil `npm run build` dari
// commit yang di-deploy.
//
// Pemakaian (di e2e/):
//   npm run rilis -- --api https://alamat-server
// Keluar dengan kode 0 bila build yang tayang sama dengan web/dist lokal dan semua rute
// ada; 1 bila belum.
import { cekRilisIrisan, cekRilisMedan } from './status-medan.mjs';
import { compareAssets, datedPage, liveBuild, localBuild, wibTime } from './build-tayang.mjs';

const args = process.argv.slice(2);
const at = args.indexOf('--api');
const API = (at >= 0 && args[at + 1] ? args[at + 1] : (process.env.SIGAP_URL ?? 'http://localhost:4173')).replace(/\/$/, '');

// Rute yang menandai sebuah putaran sudah tayang. Tiap pemeriksaan membaca satu jawaban
// dan mengembalikan '' bila sudah ada, atau keterangan singkat bila belum.
const ROUTES = [
  {
    nama: 'bagian medan (/api/analisis-wilayah/:kode/medan)',
    path: '/api/analisis-wilayah/13.71/medan?bahaya=longsor',
    periksa: cekRilisMedan,
  },
  {
    nama: 'tumpang tindih kelas tinggi di Padang',
    path: '/api/analisis-wilayah/13.71/tumpang-tindih',
    periksa: cekRilisIrisan,
  },
  {
    nama: 'luas kelas tinggi di /api/sintesis',
    path: '/api/sintesis',
    periksa: (status, body) => {
      if (status !== 200) return `HTTP ${status}`;
      const withData = Array.isArray(body?.regions) && body.regions.find((region) => region?.kerentanan);
      if (!withData || typeof withData.kerentanan !== 'object') return 'data kerentanan tidak tersedia';
      return 'banjir_tinggi_km2' in withData.kerentanan ? '' : 'jawaban lama: hanya persen, tanpa luas';
    },
  },
  { nama: 'kesehatan server (/api/health)', path: '/api/health', periksa: (status, body) => status !== 200 ? `HTTP ${status}` : body?.ok && body.database ? '' : 'API atau basis data belum siap' },
];

async function read(path) {
  try {
    const res = await fetch(`${API}${path}`, { signal: AbortSignal.timeout(60_000) });
    let body = null;
    try {
      body = await res.json();
    } catch {
      // Bukan JSON: cukup statusnya.
    }
    return { status: res.status, body, timing: res.headers.get('server-timing') };
  } catch (err) {
    return { status: 0, body: null, galat: err.message };
  }
}

console.log(`Build yang tayang di ${API}`);
const [live, local] = [await liveBuild(API), await localBuild()];
let ok = true;
if (!live) {
  ok = false;
  console.log('  ✗ halaman depan tidak terbaca (server tidak menyajikan web, atau tidak terjangkau)');
} else {
  console.log(`  tayang : ${live.main}${datedPage(live.dibuat)}`);
  if (!local) {
    ok = false;
    console.log('  ✗ web/dist lokal belum ada: jalankan `npm run build` di web/ pada commit yang di-deploy, lalu ulangi');
  } else {
    console.log(`  lokal  : ${local.main}, dibuat ${wibTime(local.dibuat)}`);
    const { same, differing, total } = compareAssets(live.assets, local.assets);
    if (same) console.log(`  ✓ ${total} berkas di halaman depan bernama sama: server menjalankan build yang ada di web/dist`);
    else {
      ok = false;
      console.log(`  ✗ ${differing.length} dari ${total} berkas berbeda: server BELUM menjalankan build di web/dist`);
      for (const item of differing.slice(0, 6)) console.log(`      ${item.berkas}: tayang ${item.tayang ?? '(tidak ada)'}, lokal ${item.lokal ?? '(tidak ada)'}`);
    }
  }
}

console.log('Rute:');
for (const route of ROUTES) {
  const { status, body, timing, galat } = await read(route.path);
  const problem = status === 0 ? `tidak terjangkau (${galat})` : route.periksa(status, body, timing);
  if (problem) ok = false;
  console.log(`  ${problem ? '✗' : '✓'} ${route.nama}${problem ? `: ${problem}` : ''}`);
}

console.log(
  ok
    ? '\nServer menjalankan build yang diuji. Lanjutkan dengan npm run sintesis, npm run medan, dan npm run narasi.'
    : '\nBELUM: periksa perbedaan build dan masalah rute di atas sebelum melanjutkan.',
);
process.exit(ok ? 0 : 1);
