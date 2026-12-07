import { classifyWith, createBeritaRecorder } from '../lib/berita.js';

// Berita banjir dari RSS Google News (bahasa Indonesia) sebagai sumber data kejadian
// independen untuk indikasi banjir SIGAP, direkam dengan cara yang sama seperti
// berita-longsor. Yang disimpan hanya judul, sumber, waktu, dan tautan.
// Berita banjir jauh lebih banyak daripada berita longsor dan satu kueri hanya
// mengembalikan 100 judul, jadi dipakai empat ungkapan. Ungkapan yang sama dipakai
// untuk mengisi mundur hari-hari sebelum sumber ini direkam (scripts/berita-mundur.js).
export const PHRASES = ['banjir', '"banjir bandang"', 'banjir rendam', 'banjir terendam'];
export const QUERIES = PHRASES.map((phrase) => `${phrase} when:1d`);

// Pencarian "banjir" juga menangkap berita yang tidak membahasnya di judul.
export const RELEVANT = /banjir|genangan|tergenang|terendam|meluap/i;
// Heuristik awal; pelabelan akhir dilakukan di tahap riset.
const EVENT_WORDS =
  /\b(rendam\w*|merendam|terendam|direndam|genang\w*|tergenang|menggenang\w*|digenangi|membanjiri|dibanjiri|meluap|luapan|terjang\w*|menerjang|diterjang|landa|melanda|dilanda|terjadi|menimpa|hantam\w*|kepung\w*|dikepung|korban|tewas|meninggal|hilang|hanyut\w*|terseret|putus|terputus|jebol|lumpuh|terisolasi|terisolir|mengungsi|evakuasi|dievakuasi|akibat|terdampak|rusak|merusak|roboh|setinggi)\b/i;

export const classify = (item, gazetteer) => classifyWith(EVENT_WORDS, item, gazetteer);

export const recordBeritaBanjir = createBeritaRecorder({ folder: 'berita-banjir', queries: QUERIES, relevant: RELEVANT, eventWords: EVENT_WORDS });
