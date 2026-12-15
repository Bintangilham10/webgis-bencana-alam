// Rekaman dibangkitkan di laptop, hanya MP3 yang diperlukan browser.
// Cocokkan SELURUH kalimat, termasuk angka, tanggal, dan satuan. Klip dari
// periode lain atau dari contoh Padang tidak boleh mengisi angka yang berubah.
import catalog from './rekaman-cerita.json' with { type: 'json' };

import padangCatalog from './rekaman-padang.json' with { type: 'json' };

function recordings(name, note, entries, urlFor) {
  const clips = new Map();
  const sentences = new Map();
  for (const [id, item] of Object.entries(entries)) {
    const clip = { ...item, url: urlFor(id), exact: id.startsWith('cerita-') };
    clips.set(id, clip);
    if (clip.exact) sentences.set(clip.text, clip);
  }
  return { name, note, clips, sentences };
}

// Pilih satu katalog untuk seluruh cerita, termasuk panduan dan waktu takarir.
// URL dibuat saat modul dimuat, tetapi MP3 hanya diambil ketika diputar.
const akrab = recordings('Akrab', 'Narasi sintetis SIGAP · Suara pria “Akrab”', catalog,
  (id) => new URL(`../audio/narasi/${id}.mp3`, import.meta.url).href);
const padang = recordings('SIGAP', 'Narasi sintetis SIGAP · Suara pria untuk Kota Padang', padangCatalog,
  (id) => new URL(`../audio/narasi-padang/${id}.mp3`, import.meta.url).href);

export const narratorFor = (code) => code === '13.71' ? padang : akrab;

// Panduan tidak menyebut lokasi, angka, atau tingkat bahaya. Jika tidak ada
// panduan yang sesuai, sediakan waktu untuk membaca teks saja.
function guide(scene, i) {
  const beat = scene.beats[i];
  switch (scene.id) {
    case 'pembuka': return ['awal', 'kelas', 'proporsi'][i];
    case 'sebaran': return ['sebaran', 'kosong'][i];
    case 'medan': {
      const offset = scene.camera === 'medan' ? 1 : 0;
      return ['medan', 'nilai', 'kisaran'][i - offset];
    }
    case 'indikasi':
      if (i === 0) return 'indikasi';
      if (beat.text.startsWith('Untuk ')) return 'perkiraan';
      if (beat.text.startsWith('Puncaknya ')) return 'puncak';
      break;
    default: return i === 0 ? scene.id : null;
  }
}

export function recordingFor(scene, index, narrator = akrab) {
  const { sentences, clips } = narrator;
  return sentences.get(scene.beats[index].text) ?? clips.get(`panduan-${guide(scene, index)}`) ?? null;
}

export function recordedDuration(beat, clip) {
  // Panduan yang singkat tetap menyisakan waktu membaca angka pada layar.
  return clip?.exact ? clip.duration : Math.max(beat.duration, clip?.duration ?? 0);
}

export function recordedScenes(scenes, narrator = akrab) {
  return scenes.map((scene) => ({
    ...scene,
    beats: scene.beats.map((beat, i) => ({ ...beat, duration: recordedDuration(beat, recordingFor(scene, i, narrator)) })),
  }));
}
