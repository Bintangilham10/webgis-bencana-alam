// Pemutar Cerita Peta: menjalankan adegan (lib/cerita-wilayah.js) satu per satu,
// menampilkan narasinya, dan bila diminta membacakannya dengan sintesis suara
// browser. Teks narasi selalu lengkap di layar; suara hanya tambahan. Satu pemutar
// hanya punya satu ucapan yang berjalan, jadi berpindah adegan atau keluar selalu
// menghentikan yang sedang jalan.
//
// Satu adegan terdiri dari beberapa ketukan (kalimat). Selama diputar, ketukan yang
// sedang dibaca ditandai di teks dan dilaporkan lewat onBeat, supaya peta mengikuti
// kalimatnya: kelas muncul bertahap, kamera berpindah dari provinsi ke wilayah.
// Saat dijeda, adegan tampil utuh dan peta bebas dijelajahi.
//
// Dari mana suaranya: suara bahasa Indonesia yang terpasang di perangkat dipakai
// lebih dulu, dan teksnya tidak keluar dari perangkat. Bila tidak ada (mis. Windows
// tanpa paket suara Indonesia), browser biasanya masih menawarkan suara daring
// miliknya sendiri; dengan suara itu browser mengirim teks narasi ke layanan
// suaranya. Catatan di bawah kendali cerita menulis yang mana yang sedang berlaku,
// dan suara selalu mati sampai pengguna menyalakannya.
import { classMeta, classSwatch, levelStyle } from '../lib/analisis-wilayah.js';
import { escapeHtml } from '../lib/format.js';
import { icons } from '../lib/icons.js';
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
const NOTE_EXPLORE = 'Cerita dijeda karena peta digerakkan. Jelajahi dulu; Lanjut mengembalikan pandangan adegan ini.';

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

// Tombol papan ketik hanya berlaku bila fokus tidak sedang di kolom isian.
const typingIn = (target) => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

// container = elemen tempat cerita digambar. onScene(scene, index, { first }) menata
// peta untuk adegan itu (keadaan utuhnya); onBeat(scene, beatIndex) dipanggil tiap
// ketukan selama diputar; onAction(nama) untuk tindakan di adegan penutup; onExit()
// dipanggil sekali saat cerita ditutup.
export function createStoryPlayer({ container, onScene, onBeat, onAction, onExit }) {
  let scenes = [];
  let index = 0;
  let beat = -1;
  let playing = false;
  let timer = 0;
  let speechTimer = 0;
  let token = 0;
  let open = false;
  let voiceOn = storedVoice();
  let voiceNote = '';
  let hint = '';
  let title = '';
  let wentFullscreen = false;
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

  // Ketukan yang sedang dibaca: ditandai di teks dan diteruskan ke peta.
  function setBeat(next) {
    beat = next;
    const text = container.querySelector('.aw-story__text');
    text?.classList.toggle('is-playing', next >= 0);
    text?.querySelectorAll('[data-beat]').forEach((el) => el.classList.toggle('is-now', Number(el.dataset.beat) === next));
    // Kalimat yang sedang dibaca selalu terlihat, juga di kartu yang pendek (HP).
    const now = text?.querySelector('.is-now');
    const body = container.querySelector('.aw-story__body');
    if (now && body && (now.offsetTop < body.scrollTop || now.offsetTop + now.offsetHeight > body.scrollTop + body.clientHeight)) {
      body.scrollTop = Math.max(0, now.offsetTop - 8);
    }
    if (next >= 0) onBeat?.(scenes[index], next);
  }

  // Menunggu narasi adegan selesai, ketukan demi ketukan: ucapan (bila suara nyala)
  // atau waktu baca. Janji ini tidak pernah selesai bila adegannya diganti atau
  // dijeda (token berubah).
  function narrate(scene) {
    const mine = ++token;
    const alive = () => mine === token && playing;
    return new Promise((resolve) => {
      const afterReading = (ms) => {
        timer = setTimeout(() => alive() && resolve(), ms);
      };
      // Tanpa suara: tiap ketukan tampil selama waktu bacanya.
      const readFrom = (i) => {
        if (!alive()) return;
        setBeat(i);
        timer = setTimeout(() => (i + 1 < scene.beats.length ? readFrom(i + 1) : alive() && resolve()), scene.beats[i].duration);
      };
      const voice = voiceOn ? indonesianVoice() : null;
      if (!voice) {
        readFrom(0);
        return;
      }
      setBeat(0);
      const engine = synth();
      const begun = performance.now();
      let started = false;
      let spoken = 0;
      const done = () => {
        if (!alive()) return;
        clearTimeout(timer);
        clearTimeout(speechTimer);
        afterReading(Math.max(AFTER_SPEECH_MS, MIN_SCENE_MS - (performance.now() - begun)));
      };
      // Suara tidak keluar: tombol suara dimatikan supaya tidak menyala tanpa bunyi,
      // alasannya ditulis, dan sisa adegan dilanjutkan sebagai teks dari ketukan
      // yang belum terbaca.
      const fail = () => {
        if (!alive()) return;
        clearTimeout(timer);
        clearTimeout(speechTimer);
        queued = [];
        engine.cancel();
        voiceOn = false;
        voiceNote = NOTE_SILENT;
        render();
        readFrom(spoken);
      };
      // Satu ucapan per ketukan: ucapan panjang bisa terpotong pada suara daring.
      queued = scene.beats.map((item, i) => {
        const utterance = new SpeechSynthesisUtterance(item.text);
        utterance.voice = voice;
        utterance.lang = voice.lang || 'id-ID';
        utterance.rate = 1;
        utterance.onstart = () => {
          if (!alive()) return;
          started = true;
          spoken = i;
          clearTimeout(speechTimer);
          if (i > 0) setBeat(i);
        };
        utterance.onerror = (event) => {
          // Dibatalkan karena pindah adegan atau jeda: bukan kegagalan.
          if (event.error === 'canceled' || event.error === 'interrupted') return;
          fail();
        };
        if (i === scene.beats.length - 1) utterance.onend = done;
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

  const fullscreenOn = () => Boolean(document.fullscreenElement);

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
    const fullLabel = fullscreenOn() ? 'Keluar dari layar penuh' : 'Layar penuh';
    // Bab: tiap adegan bisa dituju langsung.
    const steps = scenes
      .map(
        (item, i) =>
          `<li><button type="button" data-story="goto" data-scene="${i}" class="${i === index ? 'is-current' : i < index ? 'is-done' : ''}"${
            i === index ? ' aria-current="step"' : ''
          } aria-label="Adegan ${i + 1}: ${escapeHtml(item.title)}" title="${escapeHtml(item.title)}"></button></li>`,
      )
      .join('');
    const text = scene.beats.map((item, i) => `<span data-beat="${i}"${i === beat ? ' class="is-now"' : ''}>${escapeHtml(item.text)}</span>`).join(' ');
    // Kunci warna kelas yang tampil di adegan ini: selama cerita legenda peta dilipat.
    const key = scene.keys?.length
      ? `<ul class="aw-story__key" aria-label="Kunci warna kelas">${scene.keys.map((id) => `<li>${classSwatch(id, 12)}<span>${escapeHtml(classMeta(id).label)}</span></li>`).join('')}</ul>`
      : '';
    const ending = last
      ? `<p class="aw-story__end"><button type="button" class="btn btn-secondary" data-story="print">${icons.printer}<span>Buat infografis</span></button></p>`
      : '';
    // Isi digambar ulang tiap adegan: kendali yang sedang difokus dicari lagi sesudahnya.
    const focused = container.contains(document.activeElement) ? document.activeElement : null;
    const focusKey = focused?.dataset.story
      ? `[data-story="${focused.dataset.story}"]${focused.dataset.scene ? `[data-scene="${focused.dataset.scene}"]` : ''}`
      : null;
    container.innerHTML = `
      <div class="aw-story__head">
        <div>
          <p class="detail-eyebrow">Cerita peta · ${escapeHtml(title)}</p>
          <p class="aw-story__count">Adegan ${index + 1} dari ${scenes.length}</p>
        </div>
        <button type="button" class="btn btn-secondary aw-story__exit" data-story="exit">Selesai</button>
      </div>
      <ol class="aw-story__steps" aria-label="Adegan cerita">${steps}</ol>
      <div class="aw-story__body">
        <h2 class="aw-story__title" tabindex="-1">${escapeHtml(scene.title)}</h2>
        ${figure}
        <p class="aw-story__text${beat >= 0 ? ' is-playing' : ''}" aria-live="polite">${text}</p>
        ${key}
        ${ending}
        <p class="aw-story__note" role="status">${escapeHtml(voiceNote || hint || sourceNote)}</p>
      </div>
      <div class="aw-story__controls">
        <button type="button" class="icon-btn" data-story="prev" aria-label="Adegan sebelumnya" title="Adegan sebelumnya (panah kiri)"${index === 0 ? ' disabled' : ''}>${icons.chevronLeft}</button>
        <button type="button" class="btn btn-primary aw-story__play" data-story="toggle" title="Putar atau jeda (spasi)">${
          playing ? `${icons.pause}<span>Jeda</span>` : last && !playing ? `${icons.refresh}<span>Ulangi</span>` : `${icons.play}<span>Lanjut</span>`
        }</button>
        <button type="button" class="icon-btn" data-story="next" aria-label="Adegan berikutnya" title="Adegan berikutnya (panah kanan)"${last ? ' disabled' : ''}>${icons.chevronRight}</button>
        <button type="button" class="icon-btn" data-story="replay" aria-label="Ulangi dari awal" title="Ulangi dari awal">${icons.refresh}</button>
        <button type="button" class="icon-btn aw-story__voice" data-story="voice" aria-pressed="${voiceOn && canSpeak}"
                aria-label="${voiceLabel}" title="${voiceLabel}"${canSpeak ? '' : ' disabled'}>${voiceOn && canSpeak ? icons.volume : icons.volumeOff}</button>
        ${
          document.fullscreenEnabled
            ? `<button type="button" class="icon-btn aw-story__full" data-story="fullscreen" aria-pressed="${fullscreenOn()}" aria-label="${fullLabel}" title="${fullLabel} (F)">${icons.fullscreen}</button>`
            : ''
        }
      </div>`;
    if (focusKey) (container.querySelector(`${focusKey}:not(:disabled)`) ?? container.querySelector('[data-story="toggle"]')).focus({ preventScroll: true });
  }

  async function run(target, { first = false } = {}) {
    stopNarration();
    index = Math.max(0, Math.min(scenes.length - 1, target));
    beat = -1;
    if (playing) hint = '';
    render();
    onScene(scenes[index], index, { first });
    if (!playing) return;
    await narrate(scenes[index]);
    if (index < scenes.length - 1) run(index + 1);
    else {
      playing = false;
      beat = -1;
      render();
      onScene(scenes[index], index, { first: false });
    }
  }

  function setPlaying(value) {
    playing = value;
    if (!value) {
      stopNarration();
      // Dijeda: adegan tampil utuh, tanpa ketukan yang ditandai.
      beat = -1;
      render();
      onScene(scenes[index], index, { first: false, paused: true });
      return;
    }
    // Lanjut dari adegan terakhir = mengulang dari awal.
    run(index === scenes.length - 1 ? 0 : index);
  }

  function toggleVoice() {
    if (!(synth() && indonesianVoice())) return;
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
  }

  function toggleFullscreen() {
    if (!document.fullscreenEnabled) return;
    if (fullscreenOn()) document.exitFullscreen?.();
    else {
      wentFullscreen = true;
      document.documentElement.requestFullscreen?.().catch(() => {
        wentFullscreen = false;
      });
    }
  }

  container.addEventListener('click', (event) => {
    if (!open) return;
    const button = event.target.closest('[data-story]');
    const action = button?.dataset.story;
    if (action === 'toggle') setPlaying(!playing);
    else if (action === 'prev') run(index - 1);
    else if (action === 'next') run(index + 1);
    else if (action === 'goto') run(Number(button.dataset.scene));
    else if (action === 'replay') {
      playing = true;
      run(0);
    } else if (action === 'voice') toggleVoice();
    else if (action === 'fullscreen') toggleFullscreen();
    else if (action === 'print') onAction?.('print');
    else if (action === 'exit') api.exit();
  });

  // Papan ketik selama cerita terbuka: spasi atau K putar/jeda, panah kiri/kanan
  // pindah adegan, Home ke awal, M suara, F layar penuh, Escape selesai. Spasi dan
  // Enter pada tombol yang sedang difokus tetap menjalankan tombol itu saja.
  function onKeydown(event) {
    if (!open || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || typingIn(event.target)) return;
    const onControl = event.target instanceof Element && event.target.closest('button, a, summary, [role="button"]');
    const key = event.key;
    if (key === 'Escape') api.exit();
    else if ((key === ' ' || key === 'k' || key === 'K') && !(key === ' ' && onControl)) setPlaying(!playing);
    else if (key === 'ArrowRight' && index < scenes.length - 1) run(index + 1);
    else if (key === 'ArrowLeft' && index > 0) run(index - 1);
    else if (key === 'Home') run(0);
    else if (key === 'm' || key === 'M') toggleVoice();
    else if (key === 'f' || key === 'F') toggleFullscreen();
    else return;
    event.preventDefault();
  }
  const onFullscreenChange = () => open && render();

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
      hint = '';
      container.hidden = false;
      document.addEventListener('keydown', onKeydown);
      document.addEventListener('fullscreenchange', onFullscreenChange);
      run(0, { first: true });
      container.querySelector('.aw-story__title')?.focus({ preventScroll: true });
    },
    pause: () => open && playing && setPlaying(false),
    // Pengguna menggerakkan peta saat cerita berjalan: dijeda, dengan keterangan.
    pauseToExplore() {
      if (!open || !playing) return;
      hint = NOTE_EXPLORE;
      setPlaying(false);
    },
    exit() {
      if (!open) return;
      stopNarration();
      open = false;
      playing = false;
      beat = -1;
      container.hidden = true;
      container.innerHTML = '';
      document.removeEventListener('keydown', onKeydown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      if (wentFullscreen && fullscreenOn()) document.exitFullscreen?.();
      wentFullscreen = false;
      onExit();
    },
  };
  return api;
}
