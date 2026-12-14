import { defineConfig } from 'vite';

// Saat pengembangan, /api diteruskan ke server Express (npm run dev di server/). Bila
// port 3000 dipakai program lain, jalankan server dengan PORT lain dan beri tahu alamatnya
// lewat SIGAP_API, mis. SIGAP_API=http://localhost:3100.
const apiProxy = { '/api': process.env.SIGAP_API ?? 'http://localhost:3000' };

export default defineConfig({
  server: { port: 5173, proxy: apiProxy },
  preview: { port: 4173, proxy: apiProxy },
  // three.js untuk latar halaman depan (ui/globe-scene.js) ±540 kB, tetapi dimuat
  // terpisah setelah halaman tampil. MapLibre untuk tampilan medan 3D
  // (map3d/scene.js) ±1,1 MB dan baru diunduh saat tombol 3D ditekan. Tiga halaman:
  // peta (index.html), dokumentasi API untuk pengembang (pengembang.html), dan
  // statistik (statistik.html).
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: { input: { main: 'index.html', pengembang: 'pengembang.html', statistik: 'statistik.html' } },
  },
});
