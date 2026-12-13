// Panel samping berisi tampilan utama (tab), detail cek risiko, percakapan dengan
// asisten (Tanya SIGAP), atau analisis wilayah. Detail bisa terbuka di atas
// percakapan dan di atas analisis wilayah; saat ditutup, tampilan di bawahnya
// tampil lagi. Di layar
// sempit panel menjadi lembar bawah (bottom sheet): ketuk atau geser pegangannya
// untuk memperluas/mengecilkan. Gerakannya diatur CSS (transform + pegas).
const MOBILE_QUERY = '(max-width: 767.98px)';
const EXPANDED_RATIO = 0.62;
const SWIPE_THRESHOLD_PX = 24;

export function createSidebar({ element, handle, mainView, detailView, chatView, analysisView }) {
  const mobile = window.matchMedia(MOBILE_QUERY);
  const handleLabel = handle.querySelector('.visually-hidden');
  // Satu sumber untuk tinggi lembar yang diperluas: dipakai CSS dan viewPadding.
  element.style.setProperty('--sheet-ratio', String(EXPANDED_RATIO));
  let expanded = false;
  // Detail cek risiko selalu di atas. Di bawahnya, percakapan dan analisis wilayah
  // ditumpuk menurut urutan dibuka: yang terakhir dibuka yang tampil.
  let detailOpen = false;
  let under = [];
  const views = { main: mainView, detail: detailView, chat: chatView, analysis: analysisView };

  function sync() {
    const top = detailOpen ? 'detail' : (under.at(-1) ?? 'main');
    for (const [name, view] of Object.entries(views)) if (view) view.hidden = name !== top;
    element.classList.toggle('is-chat', top === 'chat');
    element.classList.toggle('is-analysis', top === 'analysis');
  }
  const push = (name) => {
    under = [...under.filter((other) => other !== name), name];
  };
  const drop = (name) => {
    under = under.filter((other) => other !== name);
  };

  function setExpanded(value) {
    expanded = value;
    element.classList.toggle('is-expanded', value);
    handle.setAttribute('aria-expanded', String(value));
    handleLabel.textContent = value ? 'Perkecil panel' : 'Perluas panel';
  }

  let startY = null;
  let swiped = false;
  handle.addEventListener('pointerdown', (event) => {
    startY = event.clientY;
    swiped = false;
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointerup', (event) => {
    if (startY === null) return;
    const dy = event.clientY - startY;
    startY = null;
    if (Math.abs(dy) >= SWIPE_THRESHOLD_PX) {
      swiped = true;
      setExpanded(dy < 0);
    }
  });
  handle.addEventListener('click', () => {
    if (!swiped) setExpanded(!expanded);
    swiped = false;
  });

  // Isi yang terlipat berada di bawah layar; perluas saat fokus keyboard masuk.
  // Pengecualian: tampilan yang kendalinya memang muat di bagian yang terlihat
  // (cerita peta) meminta lembar tetap kecil lewat setPeekInteractive.
  let peekInteractive = false;
  element.addEventListener('focusin', (event) => {
    if (mobile.matches && !expanded && !peekInteractive && event.target !== handle) setExpanded(true);
  });

  const peekHeight = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sheet-peek')) || 0;

  return {
    element,
    isMobile: () => mobile.matches,
    // true = fokus di dalam lembar yang sedang kecil tidak memperluasnya.
    setPeekInteractive(value) {
      peekInteractive = value;
    },
    isDetailOpen: () => detailOpen,
    isAnalysisOpen: () => under.includes('analysis'),
    expand: () => mobile.matches && setExpanded(true),
    collapse: () => mobile.matches && setExpanded(false),
    showDetail() {
      detailOpen = true;
      sync();
      if (mobile.matches) setExpanded(true);
    },
    // Menutup detail: kembali ke percakapan atau analisis wilayah bila itu yang
    // terbuka sebelumnya.
    showMain() {
      detailOpen = false;
      sync();
    },
    showChat() {
      detailOpen = false;
      push('chat');
      sync();
      if (mobile.matches) setExpanded(true);
    },
    hideChat() {
      drop('chat');
      sync();
    },
    showAnalysis() {
      detailOpen = false;
      push('analysis');
      sync();
      if (mobile.matches) setExpanded(true);
    },
    hideAnalysis() {
      drop('analysis');
      sync();
    },
    // Tinggi bagian bawah peta yang tertutup lembar (0 di desktop: panel di samping).
    coveredHeight({ expanded: asExpanded = expanded } = {}) {
      if (!mobile.matches) return 0;
      return asExpanded ? Math.round(window.innerHeight * EXPANDED_RATIO) : peekHeight();
    },
  };
}
