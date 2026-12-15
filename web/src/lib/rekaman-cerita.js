// Rekaman dibangkitkan di laptop, hanya MP3 yang diperlukan browser.
// Cocokkan SELURUH kalimat, termasuk angka, tanggal, dan satuan. Klip dari
// periode lain atau dari contoh Padang tidak boleh mengisi angka yang berubah.
import catalog from './rekaman-cerita.json' with { type: 'json' };

const clips = new Map();
const sentences = new Map();
for (const [name, item] of Object.entries(catalog)) {
  const url = new URL(`../audio/narasi/${name}.mp3`, import.meta.url).href;
  const exact = name.startsWith('cerita-');
  const clip = { ...item, url, exact };
  clips.set(name, clip);
  if (exact) sentences.set(item.text, clip);
}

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

export function recordingFor(scene, index) {
  return sentences.get(scene.beats[index].text) ?? clips.get(`panduan-${guide(scene, index)}`) ?? null;
}

export function recordedDuration(beat, clip) {
  // Panduan yang singkat tetap menyisakan waktu membaca angka pada layar.
  return clip?.exact ? clip.duration : Math.max(beat.duration, clip?.duration ?? 0);
}

export function recordedScenes(scenes) {
  return scenes.map((scene) => ({
    ...scene,
    beats: scene.beats.map((beat, i) => ({ ...beat, duration: recordedDuration(beat, recordingFor(scene, i)) })),
  }));
}
