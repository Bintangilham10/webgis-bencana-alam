import entries from './rekaman-bandung.json' with { type: 'json' };

// Panduan tambahan untuk Kabupaten Bandung dan Kota Bandung. Data yang
// berubah tetap dibaca dari layar, tanpa menyebut angka dari periode lain.
const clips = new Map(Object.entries(entries).map(([id, item]) => [
  id.slice('panduan-'.length),
  { ...item, exact: false, url: new URL(`../audio/narasi-bandung/${id}.mp3`, import.meta.url).href },
]));

function guide(scene, i, code) {
  const { text } = scene.beats[i];
  switch (scene.id) {
    case 'pembuka':
      if (i === 0 && code === '32.04' && text.startsWith('Kabupaten Bandung berada di Jawa Barat,')) return 'awal-kab';
      if (i === 0 && code === '32.73' && text.startsWith('Kota Bandung berada di Jawa Barat,')) return 'awal-kota';
      if (i === 1 && text.includes('masuk kelas bahaya') && !text.startsWith('Tidak ada')) return 'kelas-utama';
      return null;
    case 'medan':
      if (text.startsWith('Angka ini dihitung dari data elevasi')) return 'elevasi';
      if (text.startsWith('Separuh sel')) return text.includes('ketinggian') ? 'rentang-tinggi' : 'rentang-lereng';
      if (text.startsWith('Nilai tengah') && !text.includes(' adalah ')) return 'kelas-medan';
      return null;
    case 'catatan':
      if (text.startsWith('SIGAP belum punya inventaris kejadian banjir')) return 'tanpa-air';
      if (text.startsWith('Karena itu sebaran kelas ini belum bisa dibandingkan')) return 'arsip-air';
      if (text.startsWith('Arsip PVMBG yang tersedia memuat')) return 'catatan-bandung';
      if (text.includes('jatuh di kelas tinggi')) return 'jejak-kelas';
      if (text.startsWith('Selang ')) return 'baca-selang';
      return null;
    case 'banding':
      return ['banding-mula', 'banding-balikan', 'banding-simpulan'][i];
    case 'faktor-tanya':
      return ['bd-dekat', 'bd-beda', 'bd-proporsi', 'bd-utama'][i];
    case 'faktor-hujan':
      if (text.startsWith('Berikutnya,')) return 'bd-faktor';
      if (text.startsWith('Peta curah hujan')) return 'bd-hujan';
      return text.startsWith('Secara umum') ? 'bd-air' : 'bd-bagian';
    case 'faktor-lahan':
      return ['bd-lahan', 'bd-bagian', 'bd-akar'][i];
    case 'faktor-geologi':
      return ['bd-batu', 'bd-bagian', 'bd-lapuk', 'bd-nama'][i];
    case 'faktor-tanah':
      return ['bd-tanah', 'bd-bagian', 'bd-resap'][i];
    case 'faktor-lereng':
      return ['bd-lereng', 'bd-curam', 'bd-satuan', 'elevasi'][i];
    case 'faktor-irisan':
      return scene.garisTinggi ? ['bd-garis', 'bd-irisan', 'bd-batas'][i] : null;
    case 'faktor-banding':
      if (text.startsWith('Lereng')) return 'bd-dualereng';
      if (text.startsWith('Nilai tengah')) return 'bd-duatinggi';
      if (text.startsWith('Penutup lahan')) return 'bd-dualahan';
      return 'bd-banding';
    case 'penutup':
      return text.includes('faktor fisik') ? 'bd-sumber' : null;
    default: return null;
  }
}

export function bandungGuide(scene, index, code) {
  return clips.get(guide(scene, index, code)) ?? null;
}
