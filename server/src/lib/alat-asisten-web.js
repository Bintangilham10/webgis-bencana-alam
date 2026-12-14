import { createTools } from '../asisten/alat.js';

// Hanya untuk Tanya SIGAP di aplikasi. Pelari RQ-A v1.0 tetap memakai
// createTools langsung beserta deklarasi alat dan angka versi penelitiannya.
const ZONE_TOOL = 'zona_bahaya_wilayah';
const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
const area = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const missing = 'belum tersedia';

// Persen alat asal sudah dibulatkan satu desimal. Luas sel utuh yang ikut
// dikirim membedakan nol terukur dari bagian kecil yang membulat ke nol.
function share(km2, pct) {
  if (!Number.isFinite(km2) || km2 < 0 || !Number.isFinite(pct) || pct < 0) return missing;
  if (km2 === 0) return '0%';
  if (Math.round(pct * 10) === 0) return '< 0,1%';
  return `${number.format(Math.min(100, pct))}%`;
}

function zoneForWeb(zone) {
  const { tinggi_km2: high, sedang_km2: middle } = zone;
  const combined = Number.isFinite(high) && Number.isFinite(middle) ? high + middle : null;
  return {
    ...zone,
    persen_wilayah_kelas_tinggi: share(high, zone.persen_wilayah_kelas_tinggi),
    persen_wilayah_kelas_sedang_atau_tinggi: share(combined, zone.persen_wilayah_kelas_sedang_atau_tinggi),
  };
}

function zoneReference(zone) {
  const km2 = zone.tinggi_km2;
  if (!Number.isFinite(km2)) return `${zone.bahaya} ${missing}`;
  return `${zone.bahaya} ${area.format(km2)} km² (${zone.persen_wilayah_kelas_tinggi})`;
}

export function webAssistantTools(tools) {
  return {
    ...tools,
    // Deklarasi tersendiri juga membedakan promptVersion di log produksi.
    declarations: tools.declarations.map((tool) =>
      tool.name === ZONE_TOOL
        ? { ...tool, description: `${tool.description} Salin persentase sesuai hasil alat. "< 0,1%" berarti kurang dari 0,1% dan tetap lebih dari nol. Data yang tidak ada ditulis belum tersedia.` }
        : tool,
    ),
    async run(name, args, ctx) {
      const result = await tools.run(name, args, ctx);
      if (name !== ZONE_TOOL || !result.data.zona_rawan.length) return result;
      const zones = result.data.zona_rawan.map(zoneForWeb);
      const absent = ['banjir', 'tanah longsor'].filter((name) => !zones.some((z) => z.bahaya === name));
      const details = [...zones.map(zoneReference), ...absent.map((name) => `${name} ${missing}`)];
      return {
        ...result,
        data: {
          ...result.data,
          zona_rawan: zones,
          ...(absent.length && { petunjuk: `Data zona ${absent.join(' dan ')} ${missing}.` }),
        },
        refs: result.refs.map((ref) => ({ ...ref, rincian: `Zona kelas tinggi: ${details.join(' · ')}` })),
      };
    },
  };
}

export const createWebTools = (options) => webAssistantTools(createTools(options));
