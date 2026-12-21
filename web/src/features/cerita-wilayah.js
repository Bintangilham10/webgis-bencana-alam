// Pemutar Cerita Peta: menjalankan adegan (lib/cerita-wilayah.js) satu per satu,
// menampilkan narasinya, dan bila diminta membacakannya dengan sintesis suara
// browser atau rekaman SIGAP. Teks narasi selalu tersedia di layar. Satu pemutar
// hanya punya satu ucapan yang berjalan, jadi berpindah adegan atau keluar selalu
// menghentikan yang sedang jalan.
//
// Satu adegan terdiri dari beberapa ketukan (kalimat). Selama diputar, ketukan yang
// sedang dibaca ditandai di teks dan dilaporkan lewat onBeat, supaya peta mengikuti
// kalimatnya: kelas muncul bertahap, kamera berpindah dari provinsi ke wilayah.
// Saat dijeda, panel menampilkan adegan utuh. Mode presentasi mempertahankan
// kalimat beserta sorotannya, sehingga pemapar bisa membahas satu bagian peta.
//
// Rekaman pria SIGAP diprioritaskan. Suara perangkat bisa membaca teks dinamis
// secara lengkap. Sebelum memilih suara daring, pengguna diberi tahu bahwa
// browser mengirim teks ke layanan suaranya.
import { classMeta, classSwatch, hazardNoun, levelStyle } from '../lib/analisis-wilayah.js';
import { storySubtitles } from '../lib/cerita-wilayah.js';
import { escapeHtml } from '../lib/format.js';
import { icons } from '../lib/icons.js';
import { narratorFor, recordedDuration, recordedScenes, recordingFor } from '../lib/rekaman-cerita.js';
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

const NOTE_LOCAL = 'Narasi memakai suara bahasa Indonesia yang terpasang di perangkat ini.';
const NOTE_ONLINE = 'Narasi memakai layanan suara daring browser ini. Saat suara menyala, teks narasi dikirim ke layanan itu.';
const NOTE_GUIDE = 'Panduan suara sintetis SIGAP. Lihat angka dan tanggal pada layar.';
// Kalimat tanpa rekaman (mis. adegan faktor fisik): tidak ada suara yang diputar, dan
// catatannya mengatakan begitu, bukan menyebut panduan yang tidak berbunyi.
const NOTE_NO_CLIP = 'Kalimat ini belum punya rekaman suara. Teksnya tetap tampil di layar.';
const NOTE_AUDIO_ERROR = 'Rekaman gagal diputar. Narasi berlanjut sebagai teks. Tekan tombol suara untuk mencoba lagi.';
const NOTE_NONE = 'Narasi tampil sebagai teks karena browser ini tidak menyediakan suara bahasa Indonesia.';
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

// Contoh warna polos untuk kunci adegan faktor: bentuk dan kelasnya sama dengan
// classSwatch (lib/analisis-wilayah.js), hanya isinya satu warna, bukan pola kelas.
const colorSwatch = (color, size = 16) =>
  `<svg class="aw-swatch" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><rect x="0.5" y="0.5" width="15" height="15" rx="3" fill="${escapeHtml(color)}" stroke="rgba(128,128,128,0.55)"/></svg>`;

// Tombol papan ketik hanya berlaku bila fokus tidak sedang di kolom isian.
const typingIn = (target) => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

// container = elemen tempat cerita digambar. onScene(scene, index, { from }) menata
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
  const canPlayMp3 = Boolean(document.createElement('audio').canPlayType('audio/mpeg'));
  let recorded = false;
  let narrator = narratorFor();
  let audio = null;
  let checkpoint = null;
  let deadline = null;
  let heard = false;
  let missed = false;
  // Hanya satu lintasan utuh tanpa lompatan yang bisa dipakai sebagai jam SRT.
  let timeline = null;
  let measured = null;
  let lastTick = 0;
  function markTime(i) {
    if (!timeline) return;
    const now = performance.now();
    const expected = timeline.at(-1);
    if (expected) expected.duration = now - lastTick;
    if (i !== null) timeline.push({ beat: scenes[index].beats[i], duration: 0 });
    lastTick = now;
  }

  function waitForBeat(next, ms) {
    deadline = performance.now() + ms;
    timer = setTimeout(() => {
      deadline = null;
      next();
    }, ms);
  }

  let voiceNote = '';
  let hint = '';
  let title = '';
  let subject = '';
  let subtitleFile = '';
  let presenting = false;
  let pace = 1;
  let finished = false;
  let wentFullscreen = false;
  // Ucapan yang sedang diantrekan dipegang di sini: sebagian browser membuang objek
  // ucapan yang tidak dirujuk lagi sebelum kejadian "end"-nya terkirim.
  let queued = [];
  // Kapan ucapan yang sedang berjalan terakhir dihentikan (lihat AFTER_CANCEL_MS).
  let interruptedAt = Number.NEGATIVE_INFINITY;

  function stopAudio() {
    if (!audio) return;
    audio.onended = audio.onerror = audio.onplaying = audio.onprogress = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }

  function stopNarration() {
    clearTimeout(timer);
    clearTimeout(speechTimer);
    timer = 0;
    deadline = null;
    speechTimer = 0;
    token++;
    stopAudio();
    queued = [];
    const engine = synth();
    if (!engine) return;
    if (engine.speaking || engine.pending) interruptedAt = performance.now();
    engine.cancel();
  }

  // Ketukan yang sedang dibaca: ditandai di teks dan diteruskan ke peta.
  function setBeat(next) {
    if (playing && next >= 0) markTime(next);
    missed = false;
    beat = next;
    const text = container.querySelector('.aw-story__text');
    text?.classList.toggle('is-playing', next >= 0);
    text?.querySelectorAll('[data-beat]').forEach((el) => el.classList.toggle('is-now', Number(el.dataset.beat) === next));
    updateRecordingNote();
    if (presenting) {
      const count = scenes[index].beats.length;
      container.querySelector('[data-story="prev"]').disabled = index === 0 && next <= 0;
      container.querySelector('[data-story="next"]').disabled = index === scenes.length - 1 && next === count - 1;
      container.querySelector('.aw-story__position').textContent = `${next + 1}/${count}`;
    }
    revealBeat();
    if (next >= 0) onBeat?.(scenes[index], next);
    const scene = scenes[index];
    if (scene.id === 'banding') {
      container.querySelector('.aw-story__head .detail-eyebrow').textContent = storyLabel(scene);
      const key = container.querySelector('.aw-story__key');
      if (key) key.innerHTML = classKey(scene);
    }
  }

  function updateRecordingNote() {
    if (!recorded || !voiceOn || beat < 0 || voiceNote || hint) return;
    if (missed) {
      container.querySelector('.aw-story__note').textContent = 'Klip ini gagal dimuat. Suara dicoba lagi pada kalimat berikutnya.';
      return;
    }
    const clip = recordingFor(scenes[index], beat, narrator);
    let note = NOTE_NO_CLIP;
    if (clip) note = clip.exact ? narrator.note : NOTE_GUIDE;
    container.querySelector('.aw-story__note').textContent = note;
  }

  // Pertahankan kalimat di layar sewaktu kartu digambar ulang saat dijeda.
  function revealBeat() {
    const now = container.querySelector('.aw-story__text .is-now');
    const body = container.querySelector('.aw-story__body');
    if (now && body && (now.offsetTop < body.scrollTop || now.offsetTop + now.offsetHeight > body.scrollTop + body.clientHeight)) {
      body.scrollTop = Math.max(0, now.offsetTop - Math.min(8, Math.max(0, body.clientHeight - now.offsetHeight)));
    }
  }

  // Menunggu narasi adegan selesai, ketukan demi ketukan: ucapan (bila suara nyala)
  // atau waktu baca. Janji ini tidak pernah selesai bila adegannya diganti atau
  // dijeda (token berubah).
  function narrate(scene, start, resume) {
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
        const rest = i === start ? resume?.remaining : null;
        waitForBeat(() => (i + 1 < scene.beats.length ? readFrom(i + 1) : alive() && resolve()), rest ?? scene.beats[i].duration / pace);
      };
      if (voiceOn && recorded) {
        playRecording(scene, start, { alive, readFrom, resolve }, resume);
        return;
      }
      const voice = voiceOn ? indonesianVoice() : null;
      if (!voice) {
        readFrom(start);
        return;
      }
      setBeat(start);
      const engine = synth();
      const begun = performance.now();
      let started = false;
      let spoken = start;
      let failed = false;
      const done = () => {
        if (!alive() || failed) return;
        clearTimeout(timer);
        clearTimeout(speechTimer);
        afterReading(Math.max(AFTER_SPEECH_MS, MIN_SCENE_MS - (performance.now() - begun)));
      };
      // Suara tidak keluar: tombol suara dimatikan supaya tidak menyala tanpa bunyi,
      // alasannya ditulis, dan sisa adegan dilanjutkan sebagai teks dari ketukan
      // yang belum terbaca.
      const fail = () => {
        if (!alive() || failed) return;
        failed = true;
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
      const remaining = scene.beats.slice(start);
      queued = remaining.map((item, offset) => {
        const i = offset + start;
        const utterance = new SpeechSynthesisUtterance(item.text);
        utterance.voice = voice;
        utterance.lang = voice.lang || 'id-ID';
        utterance.rate = pace;
        utterance.onstart = () => {
          if (!alive() || failed) return;
          started = true;
          spoken = i;
          clearTimeout(speechTimer);
          if (i > start) setBeat(i);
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
        speechTimer = setTimeout(() => !started && fail(), START_TIMEOUT_MS);
        // Sebagian browser tidak mengirim "end"; adegan tetap maju setelah dua kali waktu bacanya.
        const readTime = remaining.reduce((ms, b) => ms + b.duration, 0);
        timer = setTimeout(done, Math.max(START_TIMEOUT_MS + 1000, readTime * 2 / pace));
        for (const utterance of queued) {
          if (failed) break;
          try {
            engine.speak(utterance);
          } catch {
            fail();
          }
        }
      };
      const wait = AFTER_CANCEL_MS - (performance.now() - interruptedAt);
      if (wait > 0) speechTimer = setTimeout(speak, wait);
      else speak();
    });
  }

  // Satu elemen untuk seluruh cerita, termasuk di HP yang memerlukan sentuhan
  // pengguna untuk memulai audio. Tidak ada permintaan MP3 saat suara mati.
  function playRecording(scene, i, controls, resume) {
    const { alive, readFrom, resolve } = controls;
    if (!alive()) return;
    const beat = scene.beats[i];
    const clip = recordingFor(scene, i, narrator);
    setBeat(i);
    const next = () => {
      if (!alive()) return;
      if (i + 1 === scene.beats.length) resolve();
      else playRecording(scene, i + 1, controls);
    };
    if (resume?.remaining != null || !clip) {
      waitForBeat(next, resume?.remaining ?? beat.duration / pace);
      return;
    }
    const begun = performance.now();
    audio ??= new Audio();
    let settled = false;
    const finish = (failed, blocked = false) => {
      if (!alive() || settled) return;
      settled = true;
      clearTimeout(speechTimer);
      if (failed) {
        stopAudio();
        // Satu file yang tersendat tidak mematikan semua rekaman sesudahnya.
        // Di Bandung, coba juga klip kedua bila pembukanya gagal dimuat.
        if (!blocked && (heard || narrator.bandung)) {
          missed = true;
          updateRecordingNote();
          const left = beat.duration / pace - (performance.now() - begun);
          waitForBeat(next, Math.max(350, left));
          return;
        }
        voiceOn = false;
        voiceNote = NOTE_AUDIO_ERROR;
        render();
        readFrom(i);
        return;
      }
      const rest = (recordedDuration(beat, clip) - clip.duration) / pace;
      waitForBeat(next, rest);
    };
    // Akhir berkas menentukan pergantian kalimat. Batas waktu hanya dipakai
    // untuk koneksi macet atau browser yang tidak mengirim kejadian 'ended'.
    const timeout = (ms) => {
      clearTimeout(speechTimer);
      speechTimer = setTimeout(() => finish(true), ms);
    };
    // Saat peta ikut dimuat, unduhan yang masih berjalan dapat melampaui
    // batas awal. Tunggu paling lama dua kali batas itu per klip.
    const startLimit = heard ? 4_000 : START_TIMEOUT_MS;
    audio.onprogress = () => {
      if (!alive() || settled) return;
      const left = 2 * startLimit - (performance.now() - begun);
      timeout(Math.max(0, Math.min(startLimit, left)));
    };
    audio.onplaying = () => {
      if (!alive() || settled) return;
      audio.onprogress = null;
      heard = true;
      timeout(clip.duration / pace + START_TIMEOUT_MS);
    };
    audio.onended = () => finish(false);
    audio.onerror = () => finish(true);
    timeout(startLimit);
    try {
      audio.defaultPlaybackRate = pace;
      audio.src = clip.url;
      if (resume?.position > 0 && resume.url === clip.url) audio.currentTime = resume.position;
      audio.playbackRate = pace;
      audio.play().catch((err) => finish(true, err?.name === 'NotAllowedError'));
    } catch {
      finish(true);
    }
  }

  const fullscreenOn = () => Boolean(document.fullscreenElement);

  function storyLabel(scene) {
    if (scene.otherName && beat >= 0) {
      if (beat === 0 && scene.noComparisonMap) return 'Peta pembanding belum tersedia';
      return 'Peta · ' + (beat === 0 ? scene.otherName : scene.mainName);
    }
    return presenting ? subject : `Cerita peta · ${title}`;
  }

  function classKey(scene) {
    const ids = scene.otherKeys && beat === 0 ? (scene.noComparisonMap ? [] : scene.otherKeys) : scene.keys;
    return ids.map((id) => `<li>${classSwatch(id, 12)}<span>${escapeHtml(classMeta(id).label)}</span></li>`).join('');
  }

  function render() {
    if (!open) return;
    const scene = scenes[index];
    const voice = synth() ? indonesianVoice() : null;
    const canSpeak = Boolean(voice) || canPlayMp3;
    const figure = scene.figure
      ? `<p class="aw-story__figure">${
          scene.figure.level == null
            ? `<strong>${escapeHtml(scene.figure.value)}</strong>`
            : `<span class="level-pill" style="${pillStyle(levelStyle(scene.figure.level))}">${escapeHtml(scene.figure.value)}</span>`
        }<small>${escapeHtml(scene.figure.label)}</small></p>`
      : '';
    const last = index === scenes.length - 1;
    const fragment = presenting ? 'Kalimat' : 'Adegan';
    const position = presenting ? ` · Kalimat <span class="aw-story__position">${beat + 1}/${scene.beats.length}</span>` : '';
    const voiceLabel = canSpeak ? (voiceOn ? 'Matikan suara narasi' : 'Nyalakan suara narasi') : 'Suara bahasa Indonesia tidak tersedia di browser ini';
    const sourceNote = recorded ? narrator.note : voice ? (voice.localService ? NOTE_LOCAL : NOTE_ONLINE) : NOTE_NONE;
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
    // Adegan faktor fisik membawa kuncinya sendiri (scene.legend, lib/cerita-faktor.js),
    // karena petanya saat itu bukan kelas bahaya.
    let key = '';
    if (scene.legend?.length) {
      key = `<ul class="aw-story__key" aria-label="Kunci warna peta">${scene.legend.map((item) => `<li>${colorSwatch(item.color, 12)}<span>${escapeHtml(item.label)}</span></li>`).join('')}</ul>`;
    } else if (scene.keys?.length) {
      key = `<ul class="aw-story__key" aria-label="Kunci warna kelas">${classKey(scene)}</ul>`;
    }
    const subtitles = presenting && last
      ? `<button type="button" class="btn btn-secondary" data-story="subtitles" aria-describedby="aw-srt-hint">${icons.download}<span>Unduh takarir SRT</span></button>`
      : '';
    const ending = last
      ? `<p class="aw-story__end"><button type="button" class="btn btn-secondary" data-story="print">${icons.printer}<span>Buat infografis</span></button>${subtitles}</p>
         ${subtitles ? `<p id="aw-srt-hint" class="aw-story__srt">${measured ? 'Waktu takarir mengikuti pemutaran yang baru selesai.' : 'Waktu takarir dihitung dari tempo pilihan tanpa jeda manual.'}</p>` : ''}`
      : '';
    // Isi digambar ulang tiap adegan: kendali yang sedang difokus dicari lagi sesudahnya.
    const focused = container.contains(document.activeElement) ? document.activeElement : null;
    const focusKey = focused?.dataset.story
      ? `[data-story="${focused.dataset.story}"]${focused.dataset.scene ? `[data-scene="${focused.dataset.scene}"]` : ''}`
      : null;
    container.innerHTML = `
      <div class="aw-story__head">
        <div>
          <p class="detail-eyebrow">${escapeHtml(storyLabel(scene))}</p>
          <p class="aw-story__count">Adegan ${index + 1} dari ${scenes.length}${position}</p>
        </div>
        <button type="button" class="btn btn-secondary aw-story__present" data-story="present" aria-pressed="${presenting}" title="Mode presentasi (P)">${presenting ? 'Panel' : 'Presentasi'}</button>
        <button type="button" class="btn btn-secondary aw-story__exit" data-story="exit">Selesai</button>
      </div>
      <ol class="aw-story__steps" aria-label="Adegan cerita">${steps}</ol>
      <div class="aw-story__body">
        <h2 class="aw-story__title" tabindex="-1">${escapeHtml(scene.title)}</h2>
        ${figure}
        <p class="aw-story__text${beat >= 0 ? ' is-playing' : ''}" aria-live="polite">${text}</p>
        ${key}
        ${ending}
        <div class="aw-story__narrator">
          ${canPlayMp3 && voice ? `<select class="aw-story__source" data-story="source" aria-label="Pilih narator">
            <option value="sigap"${recorded ? ' selected' : ''}>Pria · SIGAP</option>
            <option value="browser"${recorded ? '' : ' selected'}>${voice.localService ? 'Suara perangkat' : 'Suara daring · kirim teks'}</option>
          </select>` : ''}
          <p class="aw-story__note" role="status">${escapeHtml(voiceNote || hint || sourceNote)}</p>
        </div>
      </div>
      <div class="aw-story__controls">
        <button type="button" class="icon-btn" data-story="prev" aria-label="${fragment} sebelumnya" title="${fragment} sebelumnya (panah kiri)"${index === 0 && (!presenting || beat <= 0) ? ' disabled' : ''}>${icons.chevronLeft}</button>
        <button type="button" class="btn btn-primary aw-story__play" data-story="toggle" title="Putar atau jeda (spasi)">${
          playing ? `${icons.pause}<span>Jeda</span>` : finished ? `${icons.refresh}<span>Ulangi</span>` : `${icons.play}<span>Lanjut</span>`
        }</button>
        <button type="button" class="icon-btn" data-story="next" aria-label="${fragment} berikutnya" title="${fragment} berikutnya (panah kanan)"${last && (!presenting || beat === scene.beats.length - 1) ? ' disabled' : ''}>${icons.chevronRight}</button>
        ${presenting ? `<select class="aw-story__tempo" data-story="tempo" aria-label="Tempo teks dan suara" title="Tempo teks dan suara">
          ${[0.8, 1, 1.2].map((rate) => `<option value="${rate}"${pace === rate ? ' selected' : ''}>${String(rate).replace('.', ',')}×</option>`).join('')}
        </select>` : ''}
        <button type="button" class="icon-btn" data-story="replay" aria-label="Ulangi dari awal" title="Ulangi dari awal">${icons.refresh}</button>
        <button type="button" class="icon-btn aw-story__voice" data-story="voice" aria-pressed="${voiceOn && canSpeak}"
                aria-label="${voiceLabel}" title="${voiceLabel} (M)"${canSpeak ? '' : ' disabled'}>${voiceOn && canSpeak ? icons.volume : icons.volumeOff}<span>Suara</span></button>
        ${
          document.fullscreenEnabled
            ? `<button type="button" class="icon-btn aw-story__full" data-story="fullscreen" aria-pressed="${fullscreenOn()}" aria-label="${fullLabel}" title="${fullLabel} (F)">${icons.fullscreen}</button>`
            : ''
        }
      </div>`;
    if (focusKey) (container.querySelector(`${focusKey}:not(:disabled)`) ?? container.querySelector('[data-story="toggle"]')).focus({ preventScroll: true });
    if (beat >= 0) {
      revealBeat();
      updateRecordingNote();
    }
  }

  async function run(target, { from = 0, automatic = false, resume = null } = {}) {
    stopNarration();
    checkpoint = null;
    missed = false;
    if (!automatic) {
      timeline = playing && target === 0 && from === 0 && !resume ? [] : null;
      measured = null;
    }
    index = Math.max(0, Math.min(scenes.length - 1, target));
    finished = false;
    beat = presenting ? from : -1;
    if (playing) hint = '';
    render();
    onScene(scenes[index], index, { from: playing || presenting ? from : -1 });
    if (!playing) {
      if (presenting) setBeat(from);
      return;
    }
    await narrate(scenes[index], from, resume);
    if (index < scenes.length - 1) run(index + 1, { automatic: true });
    else {
      markTime(null);
      if (timeline && timeline.length === scenes.reduce((n, item) => n + item.beats.length, 0)) {
        measured = [{ beats: timeline.map(({ beat, duration }) => ({ text: beat.text, duration })) }];
      }
      timeline = null;
      playing = false;
      finished = true;
      if (!presenting) beat = -1;
      render();
      if (!presenting) onScene(scenes[index], index);
    }
  }

  function setPlaying(value) {
    playing = value;
    if (!value) {
      timeline = null;
      checkpoint = {
        from: Math.max(0, beat),
        position: audio?.currentTime ?? 0,
        url: audio?.currentSrc,
        remaining: deadline == null ? null : Math.max(0, deadline - performance.now()),
      };
      stopNarration();
      // Pertahankan kalimat dan sorotan ketika pemapar berhenti untuk menjelaskan.
      if (!presenting) beat = -1;
      render();
      onScene(scenes[index], index, { paused: true, keepBeat: presenting });
      return;
    }
    if (finished) run(0);
    else run(index, { from: checkpoint?.from ?? Math.max(0, beat), resume: checkpoint });
  }

  function togglePresentation() {
    presenting = !presenting;
    document.documentElement.classList.toggle('is-presenting', presenting);
    if (!presenting) pace = 1;
    const paused = checkpoint;
    run(index, { from: paused?.from ?? Math.max(0, beat) });
    if (!playing) checkpoint = paused;
  }

  function step(delta) {
    if (!presenting) return run(index + delta);
    const next = beat + delta;
    if (next >= 0 && next < scenes[index].beats.length) return run(index, { from: next });
    const target = index + delta;
    if (scenes[target]) run(target, { from: delta > 0 ? 0 : scenes[target].beats.length - 1 });
  }

  function toggleVoice() {
    if (!canPlayMp3 && !indonesianVoice()) return;
    voiceOn = !voiceOn;
    if (voiceOn && (!indonesianVoice() || voiceNote === NOTE_SILENT)) recorded = canPlayMp3;
    voiceNote = '';
    try {
      localStorage.setItem(VOICE_KEY, voiceOn ? 'on' : 'off');
    } catch {
      // Penyimpanan diblokir: pilihan berlaku untuk sesi ini saja.
    }
    // Ganti sumber suara di kalimat aktif tanpa mengulang seluruh adegan.
    if (voiceOn) playing = true;
    run(index, { from: checkpoint?.from ?? Math.max(beat, 0) });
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

  function downloadSubtitles() {
    const timed = recorded && voiceOn ? recordedScenes(scenes, narrator) : scenes;
    const blob = new Blob([measured ? storySubtitles(measured, 1) : storySubtitles(timed, pace)], { type: 'application/x-subrip;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    Object.assign(document.createElement('a'), { href, download: subtitleFile }).click();
    setTimeout(() => URL.revokeObjectURL(href), 1_000);
  }

  container.addEventListener('change', (event) => {
    if (open && event.target.dataset.story === 'source') {
      recorded = event.target.value === 'sigap';
      voiceNote = '';
      if (playing && voiceOn) run(index, { from: Math.max(beat, 0) });
      else render();
      return;
    }
    if (!open || !presenting || event.target.dataset.story !== 'tempo') return;
    const nextPace = Number(event.target.value);
    if (checkpoint?.remaining != null) checkpoint.remaining *= pace / nextPace;
    pace = nextPace;
    if (playing) run(index, { from: beat });
  });

  container.addEventListener('click', (event) => {
    if (!open) return;
    const button = event.target.closest('[data-story]');
    const action = button?.dataset.story;
    if (action === 'toggle') setPlaying(!playing);
    else if (action === 'prev') step(-1);
    else if (action === 'next') step(1);
    else if (action === 'present') togglePresentation();
    else if (action === 'goto') run(Number(button.dataset.scene));
    else if (action === 'replay') {
      playing = true;
      run(0);
    } else if (action === 'voice') toggleVoice();
    else if (action === 'fullscreen') toggleFullscreen();
    else if (action === 'print') onAction?.('print');
    else if (action === 'subtitles') downloadSubtitles();
    else if (action === 'exit') api.exit();
  });

  // Papan ketik selama cerita terbuka: spasi atau K putar/jeda, panah kiri/kanan
  // pindah adegan atau kalimat, P presentasi, Home ke awal, M suara, F layar penuh,
  // Escape selesai. Spasi dan Enter pada tombol menjalankan tombol itu saja.
  function onKeydown(event) {
    if (!open || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || typingIn(event.target)) return;
    const onControl = event.target instanceof Element && event.target.closest('button, a, summary, [role="button"]');
    const key = event.key;
    if (key === 'Escape') api.exit();
    else if ((key === ' ' || key === 'k' || key === 'K') && !(key === ' ' && onControl)) setPlaying(!playing);
    else if (key === 'ArrowRight' && (presenting || index < scenes.length - 1)) step(1);
    else if (key === 'ArrowLeft' && (presenting || index > 0)) step(-1);
    else if (key === 'p' || key === 'P') togglePresentation();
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
    start(nextScenes, { name, code, hazard }) {
      scenes = nextScenes;
      narrator = narratorFor(code);
      heard = false;
      title = name;
      subject = `${name} · ${hazardNoun(hazard)}`;
      subtitleFile = `SIGAP-${code}-${hazard}.srt`;
      open = true;
      playing = true;
      recorded = canPlayMp3;
      voiceNote = '';
      hint = '';
      container.hidden = false;
      document.addEventListener('keydown', onKeydown);
      document.addEventListener('fullscreenchange', onFullscreenChange);
      run(0);
      container.querySelector('.aw-story__title')?.focus({ preventScroll: true });
    },
    shortcut: (key) => onKeydown(new KeyboardEvent('keydown', { key })),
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
      checkpoint = timeline = measured = null;
      playing = false;
      beat = -1;
      container.hidden = true;
      container.innerHTML = '';
      document.removeEventListener('keydown', onKeydown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      if (wentFullscreen && fullscreenOn()) document.exitFullscreen?.();
      wentFullscreen = false;
      presenting = false;
      pace = 1;
      document.documentElement.classList.remove('is-presenting');
      onExit();
    },
  };
  return api;
}
