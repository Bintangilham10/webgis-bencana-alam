import { getJson } from '../lib/api.js';
import { escapeHtml, formatDayClock } from '../lib/format.js';
import { icons } from '../lib/icons.js';

// Tanya SIGAP: asisten tanya-jawab di panel samping. Jawaban datang dari
// POST /api/asisten sebagai aliran kejadian (status, rujukan, aksi, teks). Baris
// rujukan digambar dari data yang dikirim server, bukan dari tulisan model, jadi
// angka di baris itu selalu sama dengan data di peta.
// Percakapan hanya disimpan di memori halaman ini dan hilang saat dimuat ulang.
const EXAMPLES = [
  'Gempa terakhir di mana?',
  'Gunung api mana yang berstatus Siaga?',
  'Apakah Kota Bandung rawan longsor?',
  'Ada peringatan cuaca di Kota Makassar?',
];
// Pesan terakhir yang dikirim ulang ke server tiap bertanya (server tidak menyimpan percakapan).
const MAX_HISTORY = 12;
const MAX_REFS = 6;
const MOBILE_QUERY = '(max-width: 767.98px)';
const REF_ICONS = { gempa: 'quake', gunung_api: 'mountain', peringatan_cuaca: 'alert', wilayah: 'map', titik: 'pin', tempat: 'shelter', stasiun: 'rain' };
// Tautan dalam jawaban hanya dibuat untuk situs lembaga resmi; alamat lain tetap teks biasa.
const LINK_HOSTS = /^(?:[a-z0-9-]+\.)*(?:bmkg\.go\.id|esdm\.go\.id|bnpb\.go\.id)$/i;

function inline(text) {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/https:\/\/[^\s<)"']+/g, (url) => {
      const clean = url.replace(/[.,;:]+$/, '');
      let host = '';
      try {
        host = new URL(clean).hostname;
      } catch {
        return url;
      }
      if (!LINK_HOSTS.test(host)) return url;
      return `<a href="${clean}" target="_blank" rel="noopener noreferrer">${clean.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')}</a>${url.slice(clean.length)}`;
    });
}

// Jawaban model berupa teks biasa: paragraf dan daftar pendek berawalan "- ".
export function answerHtml(text) {
  const blocks = [];
  let list = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const item = /^[-*•]\s+(.+)$/.exec(line);
    if (item) {
      if (!list) blocks.push((list = []));
      list.push(inline(item[1]));
    } else {
      list = null;
      if (line) blocks.push(inline(line));
    }
  }
  return blocks.map((block) => (Array.isArray(block) ? `<ul>${block.map((i) => `<li>${i}</li>`).join('')}</ul>` : `<p>${block}</p>`)).join('');
}

// Membaca aliran Server-Sent Events dari jawaban fetch (EventSource hanya bisa GET).
async function* readEvents(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    let end;
    while ((end = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const event = /^event: (.+)$/m.exec(block)?.[1];
      const data = /^data: (.+)$/m.exec(block)?.[1];
      if (event && data) yield [event, JSON.parse(data)];
    }
  }
}

function refHtml(ref, index) {
  return `
    <li>
      <button type="button" class="chat-ref" data-ref="${index}">
        <span class="chat-ref__icon">${icons[REF_ICONS[ref.jenis]] ?? icons.pin}</span>
        <span class="chat-ref__text">
          <strong>${escapeHtml(ref.judul)}</strong>
          ${ref.rincian ? `<small>${escapeHtml(ref.rincian)}</small>` : ''}
        </span>
        <span class="chat-ref__go">Lihat</span>
      </button>
    </li>`;
}

function messageHtml(message, index) {
  if (message.role === 'pengguna') return `<div class="chat-msg chat-msg--user"><p>${escapeHtml(message.text)}</p></div>`;
  // Data yang sinkronisasinya terhenti diberi keterangan, supaya tidak terbaca sebagai keadaan saat ini.
  const sources = message.sources
    .map((s) => `${escapeHtml(s.name)}${s.at ? ` (data per ${formatDayClock(s.at)}${s.stale ? ', mungkin tidak mutakhir' : ''})` : ''}`)
    .join(' · ');
  return `
    <div class="chat-msg chat-msg--bot" data-message="${index}">
      ${message.pending && !message.text ? `<p class="chat-status" role="status">${escapeHtml(message.status)}</p>` : ''}
      ${message.text ? `<div class="chat-answer">${answerHtml(message.text)}</div>` : ''}
      ${message.error ? `<p class="chat-error">${escapeHtml(message.error)}</p>` : ''}
      ${message.refs.length ? `<ul class="chat-refs">${message.refs.map(refHtml).join('')}</ul>` : ''}
      ${sources ? `<p class="chat-sources">Sumber: ${sources}</p>` : ''}
    </div>`;
}

// provider = nama penyedia model menurut server (GET /api/asisten).
const introHtml = (provider) => `
  <div class="chat-intro">
    <p class="chat-intro__lead">Tanyakan keadaan terkini atau risiko suatu tempat. Jawaban disusun dari data yang sama dengan peta ini, lengkap dengan sumbernya.</p>
    <p class="chat-intro__label">Contoh pertanyaan</p>
    <div class="chat-examples">
      ${EXAMPLES.map((e) => `<button type="button" class="search-example" data-example="${escapeHtml(e)}">${escapeHtml(e)}</button>`).join('')}
    </div>
    <p class="notice">
      ${icons.info}
      <span>Pertanyaanmu dikirim ke layanan AI ${escapeHtml(provider)} untuk disusun jawabannya, dan dapat dipakai penyedia layanan itu untuk memperbaiki layanannya. Jangan menulis data pribadi. SIGAP tidak menyimpan isi percakapan.</span>
    </p>
  </div>`;

// view = #chat-view; entry = bagian "Tanya SIGAP" di Ikhtisar (tersembunyi sampai
// server menyatakan asisten aktif). onShow(target) memindahkan peta ke objek
// rujukan atau aksi model; lihat showFromAssistant di main.js. onActive dipanggil
// sekali bila asisten aktif, onOpenChange(terbuka) tiap percakapan dibuka atau
// ditutup (keduanya untuk tombol di bilah alat peta).
export function createAssistant({ view, entry, sidebar, onShow, onActive, onOpenChange }) {
  const mobile = window.matchMedia(MOBILE_QUERY);
  const messages = [];
  let controller = null;
  let maxChars = 500;
  let provider = 'pihak ketiga';
  let log;
  let scroller;
  let textarea;
  let sendButton;

  const pending = () => controller !== null;

  function build() {
    view.innerHTML = `
      <header class="detail-header chat-header">
        <button type="button" class="icon-btn" data-action="close" aria-label="Kembali ke ikhtisar" title="Kembali">${icons.arrowLeft}</button>
        <div class="detail-heading">
          <p class="detail-eyebrow">Asisten AI</p>
          <h1 class="detail-title chat-title">Tanya SIGAP</h1>
        </div>
        <button type="button" class="chat-reset" data-action="reset">Mulai baru</button>
      </header>
      <div class="view-scroll chat-scroll">
        <div class="chat-log" role="log" aria-live="polite" aria-label="Percakapan dengan asisten"></div>
      </div>
      <form class="chat-composer">
        <textarea rows="1" maxlength="${maxChars}" placeholder="Tulis pertanyaan…" aria-label="Pertanyaan untuk asisten" enterkeyhint="send"></textarea>
        <button type="submit" class="chat-send">Kirim</button>
      </form>
      <p class="chat-foot">Bukan peringatan resmi. Keadaan darurat: <a href="tel:112">112</a>.</p>`;
    log = view.querySelector('.chat-log');
    scroller = view.querySelector('.chat-scroll');
    textarea = view.querySelector('textarea');
    sendButton = view.querySelector('.chat-send');
    const form = view.querySelector('form');

    view.addEventListener('click', (event) => {
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (action === 'close') close();
      else if (action === 'reset') reset();
      const example = event.target.closest('[data-example]');
      if (example) send(example.dataset.example);
      const ref = event.target.closest('[data-ref]');
      if (ref) {
        const message = messages[Number(ref.closest('[data-message]').dataset.message)];
        onShow(message.refs[Number(ref.dataset.ref)], { fromList: true });
      }
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      // Selama jawaban disusun, tombolnya berfungsi sebagai "Batal".
      if (pending()) controller.abort();
      else send(textarea.value);
    });
    textarea.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        form.requestSubmit();
      }
    });
    textarea.addEventListener('input', resize);
    watchKeyboard();
  }

  // Kolom tulis tumbuh sampai beberapa baris, lalu bergulir.
  function resize() {
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 112)}px`;
  }

  // Di HP, papan ketik menutupi bagian bawah layar tanpa mengubah ukuran halaman.
  // Lembar bawah diangkat setinggi papan ketik supaya kolom tulis tetap terlihat.
  function watchKeyboard() {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      const lift = mobile.matches && !view.hidden && document.activeElement === textarea ? Math.round(covered) : 0;
      sidebar.element.style.setProperty('--keyboard', `${lift}px`);
    };
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    textarea.addEventListener('focus', update);
    textarea.addEventListener('blur', update);
  }

  function render() {
    log.innerHTML = messages.length ? messages.map(messageHtml).join('') : introHtml(provider);
    sendButton.textContent = pending() ? 'Batal' : 'Kirim';
    view.querySelector('.chat-reset').hidden = messages.length === 0;
  }

  const scrollToEnd = () => {
    scroller.scrollTop = scroller.scrollHeight;
  };

  // Pesan untuk server: pertanyaan dan jawaban yang berhasil; jawaban yang gagal dilewati.
  const history = () =>
    messages
      .filter((m) => m.role === 'pengguna' || (m.text && !m.pending))
      .slice(-MAX_HISTORY)
      .map((m) => ({ peran: m.role, isi: m.text }));

  function addRefs(reply, { sumber, per, usang, daftar }) {
    for (const ref of daftar) {
      const known = reply.refs.some((r) => r.jenis === ref.jenis && r.id === ref.id);
      if (!known && reply.refs.length < MAX_REFS) reply.refs.push(ref);
    }
    if (sumber && !reply.sources.some((s) => s.name === sumber)) reply.sources.push({ name: sumber, at: per, stale: usang === true });
  }

  async function send(raw) {
    const text = raw.trim().replace(/\s+/g, ' ').slice(0, maxChars);
    if (!text || pending()) return;
    textarea.value = '';
    resize();
    const reply = { role: 'asisten', text: '', pending: true, status: 'Memahami pertanyaan…', refs: [], sources: [], error: null };
    messages.push({ role: 'pengguna', text }, reply);
    controller = new AbortController();
    render();
    scrollToEnd();
    try {
      const response = await fetch('/api/asisten', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pesan: history() }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? `Asisten tidak menjawab (HTTP ${response.status}). Coba lagi.`);
      }
      for await (const [event, data] of readEvents(response)) {
        if (event === 'status') reply.status = data.teks;
        else if (event === 'rujukan') addRefs(reply, data);
        else if (event === 'aksi') onShow(data, { fromList: false });
        else if (event === 'teks') reply.text = data.isi;
        else if (event === 'galat') reply.error = data.pesan;
        render();
        scrollToEnd();
      }
      if (!reply.text && !reply.error) reply.error = 'Sambungan terputus sebelum jawaban selesai. Coba lagi.';
    } catch (err) {
      reply.error = err.name === 'AbortError' ? 'Pertanyaan dibatalkan.' : err.message;
    } finally {
      reply.pending = false;
      controller = null;
      render();
      scrollToEnd();
    }
  }

  function reset() {
    controller?.abort();
    messages.length = 0;
    render();
    textarea.focus();
  }

  function open(question = '') {
    if (!log) {
      build();
      render();
    }
    sidebar.showChat();
    onOpenChange?.(true);
    if (question.trim()) send(question);
    // Di HP fokus membuka papan ketik dan menutupi contoh pertanyaan, jadi kolom
    // tulis baru difokus saat pengguna mengetuknya.
    if (!mobile.matches) textarea.focus({ preventScroll: true });
  }

  function close() {
    sidebar.hideChat();
    onOpenChange?.(false);
  }

  // Bagian "Tanya SIGAP" di Ikhtisar hanya tampil bila server punya kunci layanan AI.
  const form = entry.querySelector('form');
  const input = form.querySelector('input');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const question = input.value;
    input.value = '';
    open(question);
  });
  getJson('/api/asisten')
    .then((status) => {
      if (!status.aktif) return;
      maxChars = status.maks_karakter ?? maxChars;
      provider = status.penyedia ?? provider;
      input.maxLength = maxChars;
      entry.hidden = false;
      onActive?.();
    })
    .catch(() => {});

  return {
    open,
    // Tombol bilah alat: buka percakapan, atau tutup bila sedang tampil.
    toggle: () => (log && !view.hidden ? close() : open()),
  };
}
