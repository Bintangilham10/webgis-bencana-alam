// Pemutar Cerita Peta: menjalankan adegan (lib/cerita-wilayah.js) satu per satu,
// menampilkan narasinya, dan bila diminta membacakannya dengan sintesis suara
// browser. Teks narasi selalu lengkap di layar; suara hanya tambahan. Satu pemutar
// hanya punya satu ucapan yang berjalan, jadi berpindah adegan atau keluar selalu
// menghentikan yang sedang jalan.
//
// Dari mana suaranya: suara bahasa Indonesia yang terpasang di perangkat dipakai
// lebih dulu, dan teksnya tidak keluar dari perangkat. Bila tidak ada (mis. Windows
// tanpa paket suara Indonesia), browser biasanya masih menawarkan suara daring
// miliknya sendiri; dengan suara itu browser mengirim teks narasi ke layanan
// suaranya. Catatan di bawah kendali cerita menulis yang mana yang sedang berlaku,
// dan suara selalu mati sampai pengguna menyalakannya.
import { escapeHtml } from '../lib/format.js';
import { icons } from '../lib/icons.js';
import { levelStyle } from '../lib/analisis-wilayah.js';
import { sentences } from '../lib/cerita-wilayah.js';
import { pillStyle } from '../lib/symbology.js';

const VOICE_KEY = 'sigap-cerita-suara';
// Jeda setelah narasi selesai sebelum pindah adegan, dan lama minimum satu adegan.
const AFTER_SPEECH_MS = 900;
const MIN_SCENE_MS = 4_000;
// Ucapan yang diminta tepat sesudah ucapan lain dihentikan bisa ikut terbuang di
// sebagian browser, jadi diberi jeda dulu.
const AFTER_CANCEL_MS = 250;
// Tanpa tanda mulai selama ini, suara dianggap tidak keluar. Suara daring butuh
// waktu untuk mulai, jadi batasnya longgar.
const START_TIMEOUT_MS = 6_000;

const NOTE_LOCAL = 'Teks di atas adalah narasi lengkapnya. Suara memakai suara bahasa Indonesia yang terpasang di perangkat ini.';
const NOTE_ONLINE = 'Teks di atas adalah narasi lengkapnya. Suara memakai layanan suara daring browser ini: selama suara menyala, teks narasi dikirim ke layanan itu.';
const NOTE_NONE = 'Narasi tampil sebagai teks: browser ini tidak punya suara bahasa Indonesia.';
const NOTE_SILENT = 'Suara tidak keluar di browser ini, jadi narasi dilanjutkan sebagai teks. Tekan tombol suara untuk mencoba lagi.';

const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);

// Suara bahasa Indonesia: yang terpasang di perangkat didahulukan, lalu suara
// daring bawaan browser (null bila tidak ada sama sekali).
function indonesianVoice() {
  const voices = (synth()?.getVoices() ?? []).filter((v) => /^id([-_]|$)/i.test(v.lang));
  return voices.find((v) => v.localService) ?? voices[0] ?? null;
}

function storedVoice() {
  try {
    return localStorage.getItem(VOICE_KEY) === 'on';
  } catch {
    return false;
  }
}

// container = elemen tempat cerita digambar. onScene(scene, index, { first }) menata
// peta untuk adegan itu; onExit() dipanggil sekali saat cerita ditutup.
export function createStoryPlayer({ container, onScene, onExit }) {
  let scenes = [];
  let index = 0;
  let playing = false;
  let timer = 0;
  let speechTimer = 0;
  let token = 0;
  let open = false;
  let voiceOn = storedVoice();
  let voiceNote = '';
  let title = '';
  // Ucapan yang sedang diantrekan dipegang di sini: sebagian browser membuang objek
  // ucapan yang tidak dirujuk lagi sebelum kejadian "end"-nya terkirim.
  let queued = [];
  // Kapan ucapan yang sedang berjalan terakhir dihentikan (lihat AFTER_CANCEL_MS).
  let interruptedAt = Number.NEGATIVE_INFINITY;

  function stopNarration() {
    clearTimeout(timer);
    clearTimeout(speechTimer);
    timer = 0;
    speechTimer = 0;
    token++;
    queued = [];
    const engine = synth();
    if (!engine) return;
    if (engine.speaking || engine.pending) interruptedAt = performance.now();
    engine.cancel();
  }

  // Menunggu narasi adegan selesai: ucapan (bila suara nyala) atau waktu baca.
  // Janji ini tidak pernah selesai bila adegannya diganti atau dijeda (token berubah).
  function narrate(scene) {
    const mine = ++token;
    const alive = () => mine === token && playing;
    return new Promise((resolve) => {
      const afterReading = (ms) => {
        timer = setTimeout(() => alive() && resolve(), ms);
      };
      const voice = voiceOn ? indonesianVoice() : null;
      if (!voice) {
        afterReading(scene.duration);
        return;
      }
      const engine = synth();
      const begun = performance.now();
      let started = false;
      const done = () => {
        if (!alive()) return;
        clearTimeout(timer);
        clearTimeout(speechTimer);
        afterReading(Math.max(AFTER_SPEECH_MS, MIN_SCENE_MS - (performance.now() - begun)));
      };
      // Suara tidak keluar: tombol suara dimatikan supaya tidak menyala tanpa bunyi,
      // alasannya ditulis, dan adegan dilanjutkan sebagai teks dengan sisa waktu bacanya.
      const fail = () => {
        if (!alive()) return;
        clearTimeout(timer);
        clearTimeout(speechTimer);
        queued = [];
        engine.cancel();
        voiceOn = false;
        voiceNote = NOTE_SILENT;
        render();
        afterReading(Math.max(MIN_SCENE_MS, scene.duration - (performance.now() - begun)));
      };
      // Satu ucapan per kalimat: ucapan panjang bisa terpotong pada suara daring.
      const parts = sentences(scene.text);
      queued = parts.map((text, i) => {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.voice = voice;
        utterance.lang = voice.lang || 'id-ID';
        utterance.rate = 1;
        utterance.onstart = () => {
          if (!alive()) return;
          started = true;
          clearTimeout(speechTimer);
        };
        utterance.onerror = (event) => {
          // Dibatalkan karena pindah adegan atau jeda: bukan kegagalan.
          if (event.error === 'canceled' || event.error === 'interrupted') return;
          fail();
        };
        if (i === parts.length - 1) utterance.onend = done;
        return utterance;
      });
      const speak = () => {
        if (!alive()) return;
        // Mesin suara yang tertinggal dalam keadaan jeda tidak akan membacakan apa pun.
        if (engine.paused) engine.resume();
        for (const utterance of queued) engine.speak(utterance);
        speechTimer = setTimeout(() => !started && fail(), START_TIMEOUT_MS);
        // Sebagian browser tidak mengirim "end"; adegan tetap maju setelah dua kali waktu bacanya.
        timer = setTimeout(done, scene.duration * 2);
      };
      const wait = AFTER_CANCEL_MS - (performance.now() - interruptedAt);
      if (wait > 0) speechTimer = setTimeout(speak, wait);
      else speak();
    });
  }

  function render() {
    if (!open) return;
    const scene = scenes[index];
    const voice = synth() ? indonesianVoice() : null;
    const canSpeak = Boolean(voice);
    const figure = scene.figure
      ? `<p class="aw-story__figure">${
          scene.figure.level == null
            ? `<strong>${escapeHtml(scene.figure.value)}</strong>`
            : `<span class="level-pill" style="${pillStyle(levelStyle(scene.figure.level))}">${escapeHtml(scene.figure.value)}</span>`
        }<small>${escapeHtml(scene.figure.label)}</small></p>`
      : '';
    const last = index === scenes.length - 1;
    const voiceLabel = canSpeak ? (voiceOn ? 'Matikan suara narasi' : 'Nyalakan suara narasi') : 'Suara bahasa Indonesia tidak tersedia di browser ini';
    const sourceNote = canSpeak ? (voice.localService ? NOTE_LOCAL : NOTE_ONLINE) : NOTE_NONE;
    // Isi digambar ulang tiap adegan: kendali yang sedang difokus dicari lagi sesudahnya.
    const focused = container.contains(document.activeElement) ? document.activeElement : null;
    const focusKey = focused?.dataset.story ? `[data-story="${focused.dataset.story}"]` : null;
    container.innerHTML = `
      <div class="aw-story__head">
        <div>
          <p class="detail-eyebrow">Cerita peta · ${escapeHtml(title)}</p>
          <p class="aw-story__count">Adegan ${index + 1} dari ${scenes.length}</p>
        </div>
        <button type="button" class="btn btn-secondary aw-story__exit" data-story="exit">Selesai</button>
      </div>
      <div class="aw-story__steps" aria-hidden="true">
        ${scenes.map((_, i) => `<span class="${i === index ? 'is-current' : i < index ? 'is-done' : ''}"></span>`).join('')}
      </div>
      <h2 class="aw-story__title" tabindex="-1">${escapeHtml(scene.title)}</h2>
      ${figure}
      <p class="aw-story__text" aria-live="polite">${escapeHtml(scene.text)}</p>
      <div class="aw-story__controls">
        <button type="button" class="icon-btn" data-story="prev" aria-label="Adegan sebelumnya" title="Adegan sebelumnya"${index === 0 ? ' disabled' : ''}>${icons.chevronLeft}</button>
        <button type="button" class="btn btn-primary aw-story__play" data-story="toggle">${
          playing ? `${icons.pause}<span>Jeda</span>` : last && !playing ? `${icons.refresh}<span>Ulangi</span>` : `${icons.play}<span>Lanjut</span>`
        }</button>
        <button type="button" class="icon-btn" data-story="next" aria-label="Adegan berikutnya" title="Adegan berikutnya"${last ? ' disabled' : ''}>${icons.chevronRight}</button>
        <button type="button" class="icon-btn" data-story="replay" aria-label="Ulangi dari awal" title="Ulangi dari awal">${icons.refresh}</button>
        <button type="button" class="icon-btn aw-story__voice" data-story="voice" aria-pressed="${voiceOn && canSpeak}"
                aria-label="${voiceLabel}" title="${voiceLabel}"${canSpeak ? '' : ' disabled'}>${voiceOn && canSpeak ? icons.volume : icons.volumeOff}</button>
      </div>
      <p class="aw-story__note" role="status">${escapeHtml(voiceNote || sourceNote)}</p>`;
    if (focusKey) (container.querySelector(`${focusKey}:not(:disabled)`) ?? container.querySelector('[data-story="toggle"]')).focus({ preventScroll: true });
  }

  async function run(target, { first = false } = {}) {
    stopNarration();
    index = Math.max(0, Math.min(scenes.length - 1, target));
    render();
    onScene(scenes[index], index, { first });
    if (!playing) return;
    await narrate(scenes[index]);
    if (index < scenes.length - 1) run(index + 1);
    else {
      playing = false;
      render();
    }
  }

  function setPlaying(value) {
    playing = value;
    if (!value) {
      stopNarration();
      render();
      return;
    }
    // Lanjut dari adegan terakhir = mengulang dari awal.
    run(index === scenes.length - 1 ? 0 : index);
  }

  container.addEventListener('click', (event) => {
    if (!open) return;
    const action = event.target.closest('[data-story]')?.dataset.story;
    if (action === 'toggle') setPlaying(!playing);
    else if (action === 'prev') run(index - 1);
    else if (action === 'next') run(index + 1);
    else if (action === 'replay') {
      playing = true;
      run(0);
    } else if (action === 'voice') {
      voiceOn = !voiceOn;
      voiceNote = '';
      try {
        localStorage.setItem(VOICE_KEY, voiceOn ? 'on' : 'off');
      } catch {
        // Penyimpanan diblokir: pilihan berlaku untuk sesi ini saja.
      }
      // Menyalakan suara berarti ingin mendengarnya: adegan yang sedang tampil
      // langsung dibacakan dari awal, juga bila cerita sedang dijeda. Mematikannya
      // tidak mengubah jeda.
      if (voiceOn) playing = true;
      run(index);
    } else if (action === 'exit') api.exit();
  });

  // Daftar suara dimuat belakangan di sebagian browser.
  const onVoices = () => open && render();
  synth()?.addEventListener?.('voiceschanged', onVoices);

  const api = {
    get isOpen() {
      return open;
    },
    get playing() {
      return playing;
    },
    // Cerita dimulai hanya dari tombol pengguna; adegan pertama langsung berjalan.
    start(nextScenes, { name }) {
      scenes = nextScenes;
      title = name;
      open = true;
      playing = true;
      voiceNote = '';
      container.hidden = false;
      run(0, { first: true });
      container.querySelector('.aw-story__title')?.focus({ preventScroll: true });
    },
    pause: () => open && playing && setPlaying(false),
    exit() {
      if (!open) return;
      stopNarration();
      open = false;
      playing = false;
      container.hidden = true;
      container.innerHTML = '';
      onExit();
    },
  };
  return api;
}
