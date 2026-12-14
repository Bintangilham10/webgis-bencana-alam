import compression from 'compression';
import express from 'express';
import { createWebTools } from './lib/alat-asisten-web.js';
import { rateLimit } from './lib/rate-limit.js';
import { createAnalisisWilayahRouter } from './routes/analisis-wilayah.js';
import { createAsistenRouter } from './routes/asisten.js';
import { capRouter } from './routes/cap.js';
import { earthquakesRouter } from './routes/earthquakes.js';
import { facilitiesRouter } from './routes/facilities.js';
import { createGdacsRouter } from './routes/gdacs.js';
import { createGeocodeRouter } from './routes/geocode.js';
import { healthRouter } from './routes/health.js';
import { createLandslideRouter } from './routes/landslides.js';
import { createNotificationsRouter } from './routes/notifications.js';
import { createOutlookLoader, createOutlookRouter } from './routes/outlook.js';
import { createPushRouter } from './routes/push.js';
import { referenceRouter } from './routes/reference.js';
import { createRiskLoader, createRiskRouter } from './routes/risk.js';
import { createRiverRouter } from './routes/river.js';
import { createRouteRouter } from './routes/route.js';
import { createSeaLevelRouter } from './routes/sea-level.js';
import { createSintesisRouter } from './routes/sintesis.js';
import { createStatistikRouter } from './routes/statistik.js';
import { createV1Router } from './routes/v1.js';
import { volcanoesRouter } from './routes/volcanoes.js';
import { createWeatherRouter } from './routes/weather.js';
import { createRainWarnings } from './sources/bmkg-cews.js';

// Jawaban asisten (POST /api/asisten) juga berupa aliran kejadian.
const STREAM_PATHS = new Set(['/api/stream', '/api/v1/stream', '/api/asisten']);

// `services` memungkinkan test mengganti layanan luar (InaRISK, Open-Meteo,
// Nominatim, PVMBG, BMKG CEWS, NASA GIBS) dengan versi palsu.
export function createApp({ services = {} } = {}) {
  const app = express();
  // Satu cache peringatan CEWS untuk cek risiko dan layer peta.
  const rainWarnings = services.rainWarnings ?? createRainWarnings();
  app.disable('x-powered-by');
  // Di server produksi API berada di belakang Caddy (deploy/), jadi IP pengguna
  // dibaca dari X-Forwarded-For yang dikirim proxy di jaringan lokal/Docker.
  app.set('trust proxy', 'loopback, uniquelocal');
  // GeoJSON batas wilayah dan sesar berukuran besar; gzip memangkasnya ±80%.
  // Aliran notifikasi (SSE) tidak dikompres: kompresi menahan event di buffer.
  app.use(compression({ filter: (req, res) => !STREAM_PATHS.has(req.path) && compression.filter(req, res) }));

  // Satu cek risiko memanggil ±8 layanan luar; jawaban yang sama di-cache 10 menit.
  app.use(
    '/api/risk',
    rateLimit({
      limit: 120,
      windowMs: 10 * 60_000,
      message: 'Terlalu banyak cek risiko dari jaringan ini. Coba lagi beberapa menit lagi.',
      ...services.rateLimit,
    }),
  );
  // Debit sungai GloFAS dimuat sekali per cek risiko, jadi batasnya sama.
  app.use(
    '/api/river',
    rateLimit({
      limit: 120,
      windowMs: 10 * 60_000,
      message: 'Terlalu banyak permintaan debit sungai dari jaringan ini. Coba lagi beberapa menit lagi.',
      ...services.rateLimit,
    }),
  );
  app.use(
    '/api/geocode',
    rateLimit({
      limit: 60,
      windowMs: 60_000,
      message: 'Terlalu banyak pencarian dari jaringan ini. Coba lagi sebentar lagi.',
      ...services.rateLimit,
    }),
  );
  // Tiap deret muka laut satu stasiun adalah satu permintaan ke layanan IOC
  // (jawaban yang sama di-cache 2 menit).
  app.use(
    '/api/sea-level',
    rateLimit({
      limit: 120,
      windowMs: 10 * 60_000,
      message: 'Terlalu banyak permintaan data muka laut dari jaringan ini. Coba lagi beberapa menit lagi.',
      ...services.rateLimit,
    }),
  );
  // Rute dihitung layanan publik FOSSGIS; satu permintaan rute aman memanggilnya 1–2 kali.
  app.use(
    '/api/route',
    rateLimit({
      limit: 30,
      windowMs: 10 * 60_000,
      message: 'Terlalu banyak permintaan rute dari jaringan ini. Coba lagi beberapa menit lagi.',
      ...services.rateLimit,
    }),
  );

  // Pendaftaran push dan laporan terima dari service worker. Longgar, karena tiap
  // notifikasi yang tiba di perangkat mengirim satu laporan terima.
  app.use(
    '/api/push',
    rateLimit({
      limit: 300,
      windowMs: 10 * 60_000,
      message: 'Terlalu banyak permintaan notifikasi push dari jaringan ini. Coba lagi beberapa menit lagi.',
      ...services.rateLimit,
    }),
  );

  const landslideRouter = createLandslideRouter({ rainWarnings, rainNow: services.rainNow, cloudsNow: services.cloudsNow });
  // Satu pemuat indikasi (dan satu cache) untuk /outlook dan analisis wilayah.
  const loadOutlook = createOutlookLoader(services.outlook);
  const outlookRouter = createOutlookRouter({ load: loadOutlook });
  const weatherRouter = createWeatherRouter(services.weather);
  const notificationsRouter = createNotificationsRouter(services.notifications);
  // Satu pemuat profil risiko (dan satu cache) untuk rute /risk dan asisten.
  const loadRisk = createRiskLoader({ rainWarnings, ...services.risk });

  // API untuk pengembang luar, dengan kunci API (routes/v1.js). Memakai router data
  // yang sama dengan aplikasi; hanya endpoint yang terdaftar di sana yang dibuka.
  app.use(
    '/api/v1',
    createV1Router({
      data: [earthquakesRouter, volcanoesRouter, capRouter, outlookRouter, landslideRouter, weatherRouter, notificationsRouter, referenceRouter],
      ...services.v1,
    }),
  );

  app.use(
    '/api',
    healthRouter,
    earthquakesRouter,
    volcanoesRouter,
    referenceRouter,
    createRiskRouter({ load: loadRisk }),
    landslideRouter,
    outlookRouter,
    createSintesisRouter({ rainWarnings, ...services.sintesis }),
    createAnalisisWilayahRouter({ loadOutlook, ...services.analisisWilayah }),
    createStatistikRouter(),
    createGeocodeRouter(services.geocode),
    createGdacsRouter(services.gdacs),
    createRiverRouter(services.river),
    weatherRouter,
    createSeaLevelRouter(services.seaLevel),
    capRouter,
    notificationsRouter,
    createPushRouter(services.push),
    createAsistenRouter({ tools: createWebTools({ loadRisk }), ...services.asisten }),
    facilitiesRouter,
    createRouteRouter(services.route),
  );
  app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan' }));

  // Express 5 meneruskan error dari handler async ke sini.
  app.use((err, req, res, next) => {
    // Isi permintaan yang rusak atau terlalu besar (ditolak express.json, yang memberi
    // `type` dan status 4xx) adalah kesalahan pengirim: dijawab apa adanya dan tidak
    // dicatat sebagai galat server.
    if (err.type && err.status >= 400 && err.status < 500) {
      const error = err.status === 413 ? 'Isi permintaan terlalu besar' : 'Isi permintaan harus berupa JSON yang valid';
      return res.status(err.status).json({ error });
    }
    console.error(err);
    res.status(500).json({ error: 'Terjadi kesalahan di server' });
  });
  return app;
}
