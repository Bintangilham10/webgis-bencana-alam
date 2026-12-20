// Rekaman dibangkitkan di laptop, hanya MP3 yang diperlukan browser.
// Cocokkan SELURUH kalimat, termasuk angka, tanggal, dan satuan. Klip dari
// periode lain atau dari contoh Padang tidak boleh mengisi angka yang berubah.
import catalog from './rekaman-cerita.json' with { type: 'json' };

import { bandungGuide } from './panduan-bandung.js';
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
const akrab = recordings('Akrab', 'Narasi sintetis SIGAP · Suara pria SIGAP', catalog,
  (id) => new URL(`../audio/narasi/${id}.mp3`, import.meta.url).href);
const padang = recordings('SIGAP', 'Narasi sintetis SIGAP · Suara pria untuk Kota Padang', padangCatalog,
  (id) => new URL(`../audio/narasi-padang/${id}.mp3`, import.meta.url).href);

export function narratorFor(code) {
  if (code === '13.71') return padang;
  if (code === '32.04' || code === '32.73') return { ...akrab, bandung: code };
  return akrab;
}

// Panduan pembuka daerah hanya boleh menyebut nama yang cocok dengan kode
// dan kalimat di layar. Angka dan tingkat indikasi selalu perlu kecocokan utuh.
function openingGuide(scene, beat, clips) {
  const key = 'awal-' + scene.kode?.replace('.', '-');
  const place = clips.get('panduan-' + key);
  if (place?.nama && place.provinsi && beat.text.startsWith(`${place.nama} berada di ${place.provinsi},`)) return key;
  return 'awal';
}

function guide(scene, i, clips) {
  const beat = scene.beats[i];
  switch (scene.id) {
    case 'pembuka':
      if (i === 0) return openingGuide(scene, beat, clips);
      if (i === 1) return beat.guide && clips.has('panduan-' + beat.guide) ? beat.guide : 'kelas';
      return 'proporsi';
    case 'sebaran': return ['sebaran', 'kosong'][i];
    case 'medan': {
      if (beat.guide) return beat.guide;
      const offset = scene.camera === 'medan' ? 1 : 0;
      return ['medan', 'nilai'][i - offset];
    }
    case 'catatan':
      if (i === 0) return 'catatan';
      if (i === 1 && scene.keys?.includes('tinggi') && beat.text.includes('jatuh di kelas tinggi')) return 'jejak';
      if (i === 2) return 'arsip';
      break;
    case 'banding': return ['banding', 'banding-kedua', 'banding-hasil'][i];
    case 'indikasi':
      if (i === 0) return 'indikasi';
      if (beat.text.startsWith('Untuk ')) return 'perkiraan';
      if (beat.text.startsWith('Puncaknya ')) return 'puncak';
      if (beat.text.startsWith('Pemicu hujan ')) return 'alasan';
      break;
    default: return i === 0 ? scene.id : null;
  }
}

export function recordingFor(scene, index, narrator = akrab) {
  const { sentences, clips } = narrator;
  const exact = sentences.get(scene.beats[index].text);
  if (exact) return exact;
  if (narrator.bandung) {
    const clip = bandungGuide(scene, index, narrator.bandung);
    if (clip) return clip;
  }
  return clips.get(`panduan-${guide(scene, index, clips)}`) ?? null;
}

// Batas jeda setelah panduan pada tempo 1×. Pemutar dan takarir memakai
// jam yang sama. Jangan menambah jeda bila rekaman sudah lebih panjang.
const MAX_GUIDE_PAUSE_MS = 500;

export function recordedDuration(beat, clip) {
  if (!clip) return beat.duration;
  if (clip.exact) return clip.duration;
  const pause = Math.min(MAX_GUIDE_PAUSE_MS, Math.max(0, beat.duration - clip.duration));
  return clip.duration + pause;
}

export function recordedScenes(scenes, narrator = akrab) {
  return scenes.map((scene) => ({
    ...scene,
    beats: scene.beats.map((beat, i) => ({ ...beat, duration: recordedDuration(beat, recordingFor(scene, i, narrator)) })),
  }));
}
