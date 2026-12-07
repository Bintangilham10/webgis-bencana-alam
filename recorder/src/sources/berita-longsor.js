import { classifyWith, createBeritaRecorder } from '../lib/berita.js';

// Berita longsor dari RSS Google News (bahasa Indonesia) sebagai sumber data
// kejadian independen. Yang disimpan hanya judul, sumber, waktu, dan tautan.
// Pembaca RSS, label, dan cara menyimpannya ada di lib/berita.js.
export { parseRss, rssUrl } from '../lib/berita.js';
export const QUERIES = ['"tanah longsor" when:1d', 'longsor when:1d'];

// Pencarian "longsor" juga menangkap berita yang tidak membahasnya di judul.
const RELEVANT = /longsor|gerakan tanah|pergeseran tanah|tanah bergerak|amblas|ambles/i;
// Heuristik awal; pelabelan akhir dilakukan di tahap riset.
const EVENT_WORDS =
  /\b(timbun\w*|tertimbun|terjang\w*|menerjang|landa|melanda|terjadi|menimpa|hantam\w*|korban|tewas|meninggal|hilang|putus|terputus|ambles|amblas|longsoran|material|bersihkan|tangani|penanganan|evakuasi|picu|memicu|dipicu|akibat|terdampak|rusak|merusak|roboh|menutup)\b/i;

export const classify = (item, gazetteer) => classifyWith(EVENT_WORDS, item, gazetteer);

export const recordBeritaLongsor = createBeritaRecorder({ folder: 'berita-longsor', queries: QUERIES, relevant: RELEVANT, eventWords: EVENT_WORDS });
