import { Router } from 'express';
import { notificationBus, recentNotifications } from '../notifications.js';

// Daftar notifikasi terbaru dan aliran notifikasi langsung (Server-Sent Events).
// Browser tersambung ke /api/stream; bila koneksi putus, EventSource menyambung
// lagi sendiri dengan header Last-Event-ID, dan notifikasi yang terlewat dikirim
// ulang (paling lama 24 jam). Komentar ": ping" tiap 25 detik menjaga koneksi
// tetap hidup melewati proxy.
export function createNotificationsRouter({ bus = notificationBus, maxClients = 500, heartbeatMs = 25_000 } = {}) {
  const router = Router();
  const clients = new Set();

  router.get('/notifications', async (req, res) => {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 30, 1), 100);
    res.json({ notifications: await recentNotifications({ limit }), clients: clients.size });
  });

  router.get('/stream', async (req, res) => {
    if (clients.size >= maxClients) {
      return res.status(503).json({ error: 'Terlalu banyak koneksi notifikasi saat ini. Coba lagi nanti.' });
    }
    res.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    clients.add(res);

    const send = (n) => res.write(`id: ${n.id}\nevent: notification\ndata: ${JSON.stringify(n)}\n\n`);
    // Jeda sambung ulang 10 detik; dikirim duluan supaya berlaku sejak awal.
    res.write('retry: 10000\n\n');
    // EventSource mempertahankan ID terakhir yang diterima. Tunda pesan
    // langsung agar ID itu tidak melompati (atau mundur ke) halaman lama.
    const cursor = req.get('Last-Event-ID') ?? req.query.after;
    let afterId = typeof cursor === 'string' && /^\d+$/.test(cursor) ? Number(cursor) : NaN;
    let replaying = Number.isSafeInteger(afterId);
    const pending = [];
    const live = (n) => replaying ? pending.push(n) : send(n);
    bus.on('notification', live);
    const ping = setInterval(() => res.write(': ping\n\n'), heartbeatMs);
    req.on('close', () => {
      clearInterval(ping);
      bus.off('notification', live);
      clients.delete(res);
    });

    if (!replaying) return;
    try {
      const limit = 50;
      do {
        const page = await recentNotifications({ afterId, limit });
        if (res.destroyed) return;
        for (const n of page) send(n);
        afterId = page.at(-1)?.id ?? afterId;
        if (page.length < limit) break;
      } while (!res.destroyed);
      for (const n of pending.sort((a, b) => a.id - b.id)) {
        if (n.id > afterId) send(n);
      }
      pending.length = 0;
      replaying = false;
    } catch (err) {
      console.error('Notifikasi terlewat gagal dimuat', err);
      res.end(); // EventSource mencoba lagi dari ID terakhir yang berhasil dibaca.
    }
  });

  return router;
}
