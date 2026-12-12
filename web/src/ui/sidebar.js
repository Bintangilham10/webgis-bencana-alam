// Panel samping berisi tampilan utama (tab), detail cek risiko, atau percakapan
// dengan asisten (Tanya SIGAP). Detail bisa terbuka di atas percakapan; saat
// ditutup, percakapannya tampil lagi. Di layar
// sempit panel menjadi lembar bawah (bottom sheet): ketuk atau geser pegangannya
// untuk memperluas/mengecilkan. Gerakannya diatur CSS (transform + pegas).
const MOBILE_QUERY = '(max-width: 767.98px)';
const EXPANDED_RATIO = 0.62;
const SWIPE_THRESHOLD_PX = 24;

export function createSidebar({ element, handle, mainView, detailView, chatView }) {
  const mobile = window.matchMedia(MOBILE_QUERY);
  const handleLabel = handle.querySelector('.visually-hidden');
  // Satu sumber untuk tinggi lembar yang diperluas: dipakai CSS dan viewPadding.
  element.style.setProperty('--sheet-ratio', String(EXPANDED_RATIO));
  let expanded = false;
  // Percakapan sedang dibuka (walau mungkin tertutup detail cek risiko).
  let chatOpen = false;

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
  element.addEventListener('focusin', (event) => {
    if (mobile.matches && !expanded && event.target !== handle) setExpanded(true);
  });

  const peekHeight = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sheet-peek')) || 0;

  return {
    element,
    isMobile: () => mobile.matches,
    isDetailOpen: () => !detailView.hidden,
    expand: () => mobile.matches && setExpanded(true),
    collapse: () => mobile.matches && setExpanded(false),
    showDetail() {
      mainView.hidden = true;
      chatView.hidden = true;
      element.classList.remove('is-chat');
      detailView.hidden = false;
      if (mobile.matches) setExpanded(true);
    },
    // Menutup detail: kembali ke percakapan bila itu yang terbuka sebelumnya.
    showMain() {
      detailView.hidden = true;
      chatView.hidden = !chatOpen;
      mainView.hidden = chatOpen;
      element.classList.toggle('is-chat', chatOpen);
    },
    showChat() {
      chatOpen = true;
      mainView.hidden = true;
      detailView.hidden = true;
      chatView.hidden = false;
      element.classList.add('is-chat');
      if (mobile.matches) setExpanded(true);
    },
    hideChat() {
      chatOpen = false;
      chatView.hidden = true;
      element.classList.remove('is-chat');
      if (detailView.hidden) mainView.hidden = false;
    },
    // Tinggi bagian bawah peta yang tertutup lembar (0 di desktop: panel di samping).
    coveredHeight({ expanded: asExpanded = expanded } = {}) {
      if (!mobile.matches) return 0;
      return asExpanded ? Math.round(window.innerHeight * EXPANDED_RATIO) : peekHeight();
    },
  };
}
