// Berapa lama server menahan sambungan yang sedang menganggur, bila ia berada di
// belakang proxy.
//
// Di produksi Caddy meneruskan /api ke server ini lewat kolam sambungan: sambungan yang
// selesai dipakai disimpan dan dipakai ulang untuk permintaan berikutnya, paling lama
// 2 menit (bawaan Caddy untuk `reverse_proxy`). Bawaan Node lebih pendek: sambungan
// menganggur ditutup sesudah 5 detik, ditambah penyangga 1 detik. Jadi Node-lah yang
// menutup lebih dulu, dan permintaan yang diteruskan Caddy tepat pada saat itu diputus
// ("connection reset by peer") lalu dijawab 502 ke pengguna.
//
// Itu terjadi di produksi pada 14 Des 2026: lima permintaan dari satu muatan halaman,
// enam detik sesudah muatan halaman sebelumnya, semuanya dijawab 502 sementara server
// tetap hidup. Diulang di laptop dengan soket mentah: sambungan yang menganggur persis
// 6,0 detik diputus 5 dari 5 kali.
//
// Aturannya: pihak yang memakai ulang sambungan (proxy) harus melepasnya lebih dulu
// daripada pihak yang menerimanya (server ini). Jadi sambungan menganggur ditahan di
// sini lebih lama daripada batas menganggur proxy. Bila batas itu diubah di
// deploy/Caddyfile (`transport http { keepalive ... }`), angka di sini ikut diubah;
// test/keep-alive.test.js membaca Caddyfile dan gagal bila urutannya terbalik.

// Batas menganggur sambungan ke hulu pada Caddy bila tidak ditulis di Caddyfile.
export const CADDY_DEFAULT_IDLE_MS = 120_000;
// Jarak aman di atas batas proxy.
const MARGIN_MS = 10_000;

// Atur server HTTP supaya menahan sambungan menganggur lebih lama daripada proxy di
// depannya. headersTimeout (batas menerima kepala permintaan) dijaga di atas
// keepAliveTimeout, anjuran umum untuk server Node di belakang proxy. Pada Node 24
// bawaannya (60 detik) ternyata tidak memutus sambungan yang menganggur lebih lama dari
// itu (dicoba sampai 125 detik), jadi baris itu hanya penjaga untuk versi Node lain.
export function outliveProxy(server, { proxyIdleMs = CADDY_DEFAULT_IDLE_MS, marginMs = MARGIN_MS } = {}) {
  server.keepAliveTimeout = proxyIdleMs + marginMs;
  server.headersTimeout = server.keepAliveTimeout + 5_000;
  return server;
}
