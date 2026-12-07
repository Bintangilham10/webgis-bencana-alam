import * as cheerio from 'cheerio';
import { contentHash } from './hash.js';
import { hoursSince, pad2 } from './time.js';

// Berita bencana dari RSS Google News (bahasa Indonesia) sebagai sumber data
// kejadian independen. Yang disimpan hanya judul, sumber, waktu, dan tautan.
// Dipakai sources/berita-longsor.js dan sources/berita-banjir.js; tiap sumber
// membawa kueri dan kata kuncinya sendiri.
export const rssUrl = (query) => `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=id&gl=ID&ceid=ID:id`;

// Kueri untuk satu hari yang sudah lewat. Hari pada pembatasnya dihitung Google
// menurut waktu Pasifik AS. Judul lama hampir selalu hanya bertanggal (pubDate tepat
// tengah malam Pasifik pada tanggal terbit setempat): jam terbitnya hilang, tanggalnya
// tetap benar (lihat scripts/berita-mundur.js).
export const datedQuery = (phrase, day, nextDay) => `${phrase} after:${day} before:${nextDay}`;

// Banyak situs asing (mis. Vietnam.vn) menerbitkan berita berbahasa Indonesia.
const FOREIGN_SOURCE = /vietnam|vov\.vn|nhandan|vnexpress/i;
const FOREIGN_PLACE =
  /\b(Vietnam|Thailand|Filipina|Malaysia|Tiongkok|China|India|Nepal|Jepang|Korea|Myanmar|Laos|Kamboja|Taiwan|Brasil|Peru|Kolombia|Italia|Pakistan|Sri Lanka|Bangladesh|Amerika)\b/i;
// Heuristik awal; pelabelan akhir dilakukan di tahap riset.
export const ADVISORY_WORDS =
  /\b(imbau\w*|waspada\w*|rawan|potensi|siaga|antisipasi|peringat\w*|ingatkan|mitigasi|relokasi|rencana|kesiapsiagaan|mengintai|diintai|ancam\w*)\b/i;

export function parseRss(xml) {
  const $ = cheerio.load(xml, { xml: true });
  return $('item')
    .map((_, item) => {
      const $item = $(item);
      const source = $item.find('source');
      const published = new Date($item.find('pubDate').text().trim());
      return {
        guid: $item.find('guid').text().trim(),
        title: $item.find('title').text().trim(),
        link: $item.find('link').text().trim(),
        source: source.text().trim() || null,
        source_url: source.attr('url') ?? null,
        published_at: Number.isNaN(published.getTime()) ? null : published.toISOString(),
      };
    })
    .get()
    .filter((item) => item.guid && item.title);
}

// Judul RSS berakhiran " - Nama Sumber".
export const headline = (item) => (item.source && item.title.endsWith(` - ${item.source}`) ? item.title.slice(0, -(item.source.length + 3)) : item.title);

// Label satu berita: luar negeri atau bukan, kab/kota dan provinsi yang disebut, dan
// jenisnya menurut kata kunci (`eventWords` berbeda per jenis bencana).
export function classifyWith(eventWords, item, gazetteer) {
  const text = headline(item);
  const foreign = FOREIGN_SOURCE.test(`${item.source ?? ''} ${item.source_url ?? ''}`) || FOREIGN_PLACE.test(text);
  const places = foreign || !gazetteer ? { kabKota: [], provinsi: [] } : gazetteer.findInText(text);
  const jenis = eventWords.test(text) ? 'kejadian' : ADVISORY_WORDS.test(text) ? 'imbauan' : 'lainnya';
  return {
    luar_negeri: foreign,
    indonesia: !foreign && (places.kabKota.length > 0 || places.provinsi.length > 0),
    jenis,
    kab_kota: places.kabKota,
    provinsi: places.provinsi,
  };
}

// Perekam satu jenis berita: beberapa kueri digabung tanpa duplikat, judul yang tidak
// relevan dilewati, dan tiap berita disimpan sekali di <folder>/YYYY/MM/<hash>.json.
export function createBeritaRecorder({ folder, queries, relevant, eventWords, checkEveryHours = 3 }) {
  return async function recordBerita({ archive, http, now, data = {}, pause = async () => {} }) {
    const status = (await archive.readJson(`${folder}/status.json`)) ?? {};
    if (hoursSince(status.checked_at, now) < checkEveryHours) return { items: 0, new: 0, skipped: `belum ${checkEveryHours} jam` };

    const items = new Map();
    const errors = [];
    for (const query of queries) {
      try {
        for (const item of parseRss(await http.fetchText(rssUrl(query)))) {
          if (!items.has(item.guid) && relevant.test(headline(item))) items.set(item.guid, { ...item, query });
        }
      } catch (err) {
        errors.push(`${query}: ${err.message}`);
      }
      await pause(1_000);
    }
    if (errors.length === queries.length) throw new Error(errors.join('; '));

    let saved = 0;
    for (const item of items.values()) {
      const date = new Date(item.published_at ?? now);
      const relPath = `${folder}/${date.getUTCFullYear()}/${pad2(date.getUTCMonth() + 1)}/${contentHash(item.guid)}.json`;
      const record = { ...item, first_seen_at: now, ...classifyWith(eventWords, item, data.gazetteer) };
      if (await archive.writeOnce(relPath, `${JSON.stringify(record, null, 2)}\n`)) saved++;
    }
    await archive.writeJson(`${folder}/status.json`, { checked_at: now });
    return { items: items.size, new: saved, errors };
  };
}
