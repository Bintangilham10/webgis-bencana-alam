import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { CADDY_DEFAULT_IDLE_MS, outliveProxy } from '../src/lib/keep-alive.js';

// Sambungan menganggur antara proxy (Caddy) dan server ini. Pada 14 Des 2026 lima
// permintaan dari satu muatan halaman dijawab 502 di produksi: Caddy memakai ulang
// sambungan yang pada saat itu juga ditutup Node (bawaan Node 5 detik, bawaan Caddy
// 2 menit). Uji di sini memakai soket mentah, karena proxy tidak membaca petunjuk
// "Keep-Alive: timeout=" seperti http.Agent milik Node.

const REQUEST = 'GET / HTTP/1.1\r\nHost: uji.lokal\r\nConnection: keep-alive\r\n\r\n';
const CADDYFILE = fileURLToPath(new URL('../../deploy/Caddyfile', import.meta.url));
const SERVER_DIR = fileURLToPath(new URL('..', import.meta.url));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const connect = (port) =>
  new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1');
    socket.once('connect', () => resolve(socket));
    socket.once('error', reject);
  });

// Satu permintaan di soket yang sudah terbuka: status dan kepala Keep-Alive jawabannya,
// atau `dead` bila sambungannya sudah (atau sedang) ditutup server.
function exchange(socket, path = '/') {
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
    const onClose = () => finish({ dead: true });
    const onError = () => finish({ dead: true });
    socket.on('data', onData);
    socket.on('close', onClose);
    socket.on('error', onError);
    if (socket.destroyed) return finish({ dead: true });
    socket.write(REQUEST.replace('GET /', `GET ${path}`));
  });
}

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const plainServer = () => http.createServer((req, res) => res.end('ok'));

// Batas menganggur sambungan ke hulu yang tertulis di Caddyfile, dalam milidetik:
// `keepalive 90s` atau `keepalive 1m30s`; `keepalive off` = tidak ada sambungan yang
// dipakai ulang (0); tanpa tulisan = bawaan Caddy.
function caddyIdleMs(text) {
  const match = /^\s*keepalive\s+(\S+)/m.exec(text);
  if (!match) return CADDY_DEFAULT_IDLE_MS;
  if (match[1] === 'off') return 0;
  const UNIT = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000 };
  const parts = [...match[1].matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h)/g)];
  assert.ok(parts.length && parts.map((p) => p[0]).join('') === match[1], `durasi keepalive di Caddyfile tidak terbaca: ${match[1]}`);
  return parts.reduce((total, [, value, unit]) => total + Number(value) * UNIT[unit], 0);
}

describe('sambungan menganggur di belakang proxy', () => {
  test('server menahan sambungan menganggur lebih lama daripada batas proxy, dan batas kepala permintaan di atasnya', () => {
    const server = plainServer();
    assert.equal(outliveProxy(server), server);
    assert.ok(server.keepAliveTimeout > CADDY_DEFAULT_IDLE_MS, `keepAliveTimeout ${server.keepAliveTimeout}`);
    assert.ok(server.headersTimeout > server.keepAliveTimeout, `headersTimeout ${server.headersTimeout}`);
    // Batas proxy yang lain menggeser keduanya.
    const lain = outliveProxy(plainServer(), { proxyIdleMs: 30_000, marginMs: 5_000 });
    assert.deepEqual([lain.keepAliveTimeout, lain.headersTimeout], [35_000, 40_000]);
  });

  test('batas di server lebih panjang daripada batas yang berlaku di deploy/Caddyfile', () => {
    const caddyfile = readFileSync(CADDYFILE, 'utf8');
    // Berkas yang benar: /api diteruskan ke container api.
    assert.match(caddyfile, /reverse_proxy\s+api:3000/);
    const proxyIdle = caddyIdleMs(caddyfile);
    const server = outliveProxy(plainServer());
    assert.ok(server.keepAliveTimeout > proxyIdle, `server ${server.keepAliveTimeout} ms harus di atas proxy ${proxyIdle} ms: ubah CADDY_DEFAULT_IDLE_MS atau pemanggilan outliveProxy bila Caddyfile berubah`);
    // Pembaca durasinya sendiri.
    assert.equal(caddyIdleMs('reverse_proxy api:3000'), CADDY_DEFAULT_IDLE_MS);
    assert.equal(caddyIdleMs('transport http {\n\tkeepalive 90s\n}'), 90_000);
    assert.equal(caddyIdleMs('transport http {\n\tkeepalive 1m30s\n}'), 90_000);
    assert.equal(caddyIdleMs('transport http {\n\tkeepalive off\n}'), 0);
  });

  test('server yang mendengarkan memberi tahu batasnya, dan sambungan yang sama dipakai ulang', async () => {
    const server = outliveProxy(plainServer());
    const port = await listen(server);
    const socket = await connect(port);
    try {
      const first = await exchange(socket);
      assert.deepEqual(first, { status: 200, keepAlive: `timeout=${server.keepAliveTimeout / 1000}` });
      assert.deepEqual(await exchange(socket), first);
    } finally {
      socket.destroy();
      server.close();
    }
  });

  // Keadaan produksi dalam ukuran kecil: proxy masih menyimpan sambungan yang sudah
  // menganggur 1,3 detik. Server yang menyerah lebih dulu sudah menutupnya; server yang
  // diatur menahan lebih lama masih menjawab di sambungan itu.
  test('sambungan yang menganggur lebih lama dari batas server sudah mati; di bawah batas itu masih dijawab', async () => {
    const short = plainServer();
    short.keepAliveTimeout = 100;
    const long = outliveProxy(plainServer(), { proxyIdleMs: 1_300, marginMs: 700 });
    const [shortPort, longPort] = [await listen(short), await listen(long)];
    const [a, b] = [await connect(shortPort), await connect(longPort)];
    try {
      assert.equal((await exchange(a)).status, 200);
      assert.equal((await exchange(b)).status, 200);
      await pause(1_300);
      assert.deepEqual(await exchange(a), { dead: true });
      assert.equal((await exchange(b)).status, 200);
    } finally {
      a.destroy();
      b.destroy();
      short.close();
      long.close();
    }
  });

  // Pengaturannya harus terpasang pada server yang benar-benar dijalankan (src/index.js),
  // bukan hanya tersedia sebagai fungsi.
  test('server yang dijalankan src/index.js memakai batas itu', async () => {
    const probe = net.createServer();
    const port = await listen(probe);
    await new Promise((resolve) => probe.close(resolve));
    const child = spawn(process.execPath, ['src/index.js'], { cwd: SERVER_DIR, env: { ...process.env, PORT: String(port), SCHEDULER: 'off' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    try {
      const deadline = Date.now() + 20_000;
      while (!output.includes('SIGAP API berjalan')) {
        assert.ok(child.exitCode === null, `server berhenti sebelum siap: ${output}`);
        assert.ok(Date.now() < deadline, `server tidak siap dalam 20 detik: ${output}`);
        await pause(50);
      }
      const socket = await connect(port);
      try {
        const expected = outliveProxy(plainServer()).keepAliveTimeout / 1000;
        assert.deepEqual(await exchange(socket, '/api/time'), { status: 200, keepAlive: `timeout=${expected}` });
      } finally {
        socket.destroy();
      }
    } finally {
      child.kill();
    }
  });
});
