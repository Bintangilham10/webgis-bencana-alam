// Memeriksa server yang sedang berjalan: apakah sambungan yang menganggur masih bisa
// dipakai ulang sesudah beberapa detik? Proxy di depan server (Caddy) menyimpan sambungan
// dan memakainya ulang; bila server menutupnya lebih dulu, permintaan yang tiba tepat saat
// itu dijawab 502 (kejadian 14 Des 2026, lihat src/lib/keep-alive.js).
//
// Skrip ini membuka beberapa sambungan langsung ke server (tanpa proxy), mengirim satu
// permintaan di tiap sambungan, membiarkannya menganggur, lalu mengirim permintaan kedua
// di sambungan yang sama. Soket mentah dipakai karena proxy tidak membaca petunjuk
// "Keep-Alive: timeout=" seperti klien HTTP milik Node. Hanya membaca (GET /api/time).
//
//   npm run sambungan                         server lokal di PORT (bawaan 3000), jeda 7 detik
//   npm run sambungan -- --port 3100 --jeda 7000
//   di server produksi: docker compose -f deploy/compose.yaml exec -T api node scripts/cek-sambungan.js
// Keluar dengan kode 1 bila ada sambungan yang sudah ditutup server sebelum jedanya habis.
import net from 'node:net';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
};
const port = Number(option('port', process.env.PORT ?? 3000));
const idleMs = Number(option('jeda', 7_000));
const count = Number(option('sambungan', 5));
const REQUEST = 'GET /api/time HTTP/1.1\r\nHost: cek-sambungan\r\nConnection: keep-alive\r\n\r\n';

const connect = () =>
  new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1');
    socket.once('connect', () => resolve(socket));
    socket.once('error', reject);
  });

// Satu permintaan di soket yang sudah terbuka: { status, keepAlive } atau { dead }.
function exchange(socket) {
  return new Promise((resolve) => {
    let buffer = '';
    const finish = (result) => {
      socket.off('data', onData);
      socket.off('close', onClose);
      socket.off('error', onError);
      resolve(result);
    };
    const onData = (chunk) => {
      buffer += chunk.toString('latin1');
      const head = buffer.indexOf('\r\n\r\n');
      if (head < 0) return;
      const length = Number(/content-length: (\d+)/i.exec(buffer)?.[1] ?? 0);
      if (buffer.length < head + 4 + length) return;
      finish({ status: Number(buffer.slice(9, 12)), keepAlive: /keep-alive: ([^\r]+)/i.exec(buffer)?.[1] ?? null });
    };
    const onClose = () => finish({ dead: 'ditutup server' });
    const onError = (err) => finish({ dead: err.code ?? err.message });
    socket.on('data', onData);
    socket.on('close', onClose);
    socket.on('error', onError);
    if (socket.destroyed) return finish({ dead: 'sudah ditutup server' });
    socket.write(REQUEST);
  });
}

let sockets;
try {
  sockets = await Promise.all(Array.from({ length: count }, connect));
} catch (err) {
  console.error(`Server di 127.0.0.1:${port} tidak bisa dihubungi (${err.code ?? err.message}).`);
  process.exit(1);
}
const first = await Promise.all(sockets.map(exchange));
if (!first.every((r) => r.status === 200)) {
  console.error(`Permintaan pertama tidak dijawab 200: ${JSON.stringify(first)}`);
  process.exit(1);
}
console.log(`Server di 127.0.0.1:${port} menyatakan Keep-Alive: ${first[0].keepAlive ?? '(tidak ada)'}`);
console.log(`${count} sambungan dibiarkan menganggur ${idleMs / 1000} detik…`);
await new Promise((resolve) => setTimeout(resolve, idleMs));
const second = await Promise.all(sockets.map(exchange));
for (const socket of sockets) socket.destroy();
const alive = second.filter((r) => r.status === 200).length;
console.log(`Permintaan kedua di sambungan yang sama: ${alive} dari ${count} dijawab${alive < count ? `; sisanya ${[...new Set(second.filter((r) => r.dead).map((r) => r.dead))].join(', ')}` : ''}.`);
if (alive === count) console.log('Sambungan menganggur masih dipakai ulang: server tidak menutupnya lebih dulu daripada proxy.');
else console.log('Server menutup sambungan menganggur sebelum jeda itu habis. Proxy yang memakai ulang sambungan seperti ini akan sesekali menjawab 502.');
process.exit(alive === count ? 0 : 1);
