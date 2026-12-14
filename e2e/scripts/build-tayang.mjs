// Build web mana yang sedang tayang di sebuah server, dibaca dari halaman depannya.
// Nama berkas di assets/ memuat hash isinya, jadi nama yang sama berarti isi yang sama:
// bila nama di server sama dengan nama di web/dist lokal, server menjalankan build yang
// diuji di laptop. Dipakai cek-rilis.mjs, dan skrip pemeriksa lain untuk menulis satu
// baris keterangan, supaya hasil yang gagal karena "server belum di-deploy" langsung
// terbaca begitu.
import { readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LOCAL_DIST = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'dist');

// Nama berkas JS dan CSS di assets/ yang disebut sebuah halaman, terurut dan tanpa ulangan.
export function assetNames(html) {
  return [...new Set([...String(html ?? '').matchAll(/assets\/([\w.-]+\.(?:js|css))/g)].map((match) => match[1]))].sort();
}

// "main-CjEJKPxt.js" → "main": bagian nama tanpa hash dan akhiran.
export const assetKey = (name) => name.replace(/-[\w-]{8}\.(js|css)$/, '.$1');

// Perbandingan dua daftar nama: yang sama, dan pasangan yang hash-nya berbeda.
export function compareAssets(live, local) {
  const byKey = (names) => new Map(names.map((name) => [assetKey(name), name]));
  const [a, b] = [byKey(live), byKey(local)];
  const keys = [...new Set([...a.keys(), ...b.keys()])].sort();
  const differing = keys.filter((key) => a.get(key) !== b.get(key)).map((key) => ({ berkas: key, tayang: a.get(key) ?? null, lokal: b.get(key) ?? null }));
  return { same: differing.length === 0 && keys.length > 0, differing, total: keys.length };
}

// Halaman depan server: nama berkasnya dan waktu build-nya (Last-Modified). null bila
// server itu tidak menyajikan halaman web (mis. API lokal tanpa vite preview).
export async function liveBuild(base) {
  try {
    const res = await fetch(`${base.replace(/\/$/, '')}/`, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok || !/text\/html/.test(res.headers.get('content-type') ?? '')) return null;
    const assets = assetNames(await res.text());
    if (!assets.length) return null;
    const modified = res.headers.get('last-modified');
    return { assets, main: assets.find((name) => /^main-.*\.js$/.test(name)) ?? null, dibuat: modified ? new Date(modified).toISOString() : null };
  } catch {
    return null;
  }
}

// Build lokal di web/dist, atau null bila belum pernah dibuat.
export async function localBuild(dist = LOCAL_DIST) {
  try {
    const file = join(dist, 'index.html');
    const assets = assetNames(await readFile(file, 'utf8'));
    return { assets, main: assets.find((name) => /^main-.*\.js$/.test(name)) ?? null, dibuat: (await stat(file)).mtime.toISOString() };
  } catch {
    return null;
  }
}

const wib = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
export const wibTime = (iso) => (iso ? `${wib.format(new Date(iso)).replace(':', '.')} WIB` : 'waktu tidak diketahui');
// ", halaman bertanggal 14 Des, 00.15 WIB", atau '' bila server tidak menyebut waktunya
// (vite preview tidak mengirim Last-Modified).
export const datedPage = (iso) => (iso ? `, halaman bertanggal ${wibTime(iso)}` : '');

// Satu baris keterangan untuk awal keluaran skrip pemeriksa. '' bila server itu tidak
// menyajikan halaman web.
export async function describeLiveBuild(base) {
  const live = await liveBuild(base);
  if (!live) return '';
  const local = await localBuild();
  let against = 'web/dist lokal belum ada, jadi tidak dibandingkan';
  if (local) against = compareAssets(live.assets, local.assets).same ? 'sama dengan web/dist lokal' : `BERBEDA dari web/dist lokal (${local.main})`;
  return `  build yang tayang: ${live.main ?? '(tanpa bundel utama)'}${datedPage(live.dibuat)}; ${against}`;
}
