import L from 'leaflet';
import { escapeHtml } from '../lib/format.js';
import { icons } from '../lib/icons.js';
import { cssVar } from '../lib/theme.js';

const toolButton = (name, label, icon, extra = '') =>
  `<button type="button" class="tool" data-tool="${name}" aria-label="${label}" title="${label}" ${extra}>${icon}</button>`;

// Tombol yang membuka menu di kiri bilah alat; satu menu terbuka sekaligus.
const MENUS = ['filter', 'basemap'];
// Jarak menu dari tepi bawah layar (di HP: dari lembar bawah) dan dari bilah atas.
const MENU_EDGE_GAP = 16;
const MENU_TOP_GAP = 8;
// Jarak menu dari grup tombolnya (right: calc(100% + 10px) di styles/map.css).
const MENU_SIDE_GAP = 10;
const MIN_MENU_HEIGHT = 200;
const MOBILE_QUERY = '(max-width: 767.98px)';
const px = (name) => parseFloat(cssVar(name)) || 0;

// Jeda sebelum gambar mini yang gagal dimuat dicoba lagi.
const THUMB_RETRY_MS = [1_500, 4_000];
// Gambar transparen 1 px pengganti gambar mini yang gagal. Chrome tetap
// menggambar ikon gambar rusak walau atribut src dilepas.
const BLANK_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

// Gambar mini baru dimuat saat menu pertama kali dibuka (data-src).
const basemapOption = (basemap) => `
  <label class="basemap-option">
    <input type="radio" name="basemap" value="${basemap.id}"${basemap.active ? ' checked' : ''} />
    <img alt="" width="96" height="72" data-src="${escapeHtml(basemap.thumbnail)}" />
    <span>${escapeHtml(basemap.name)}</span>
  </label>`;

// Gambar mini diambil langsung dari server tile. Server bisa gagal sesaat atau
// menolak browser tertentu (server HOT menolak browser bawaan VS Code), jadi
// gambar yang gagal dicoba lagi. Bila tetap gagal, kotaknya diberi keterangan
// dan dicoba lagi saat menu dibuka lagi.
function retryThumbnail(img) {
  const option = img.closest('.basemap-option');
  let attempt = 0;
  img.addEventListener('load', () => {
    if (img.getAttribute('src') === BLANK_IMAGE) return;
    attempt = 0;
    option.classList.remove('is-broken');
  });
  img.addEventListener('error', () => {
    const src = img.getAttribute('src');
    if (!src || src === BLANK_IMAGE) return;
    img.src = BLANK_IMAGE;
    if (attempt < THUMB_RETRY_MS.length) {
      setTimeout(() => {
        img.src = src;
      }, THUMB_RETRY_MS[attempt++]);
      return;
    }
    attempt = 0;
    option.classList.add('is-broken');
    img.dataset.src = src;
  });
}

// Bilah alat di kanan peta dengan tombol seragam: zoom, seluruh Indonesia,
// cek risiko (lokasi saya / pilih titik), pantau posisi, filter penanda, peta
// dasar, tampilan medan 3D, dan Tanya SIGAP (tersembunyi sampai asisten
// dinyatakan aktif). Dua tombol tambahan (pembesaran relief, putar keliling)
// hanya tampil selama medan 3D terbuka.
export const MapToolbar = L.Control.extend({
  options: {
    position: 'topright',
    basemaps: [],
    onHome() {},
    onLocate() {},
    onPick() {},
    onTrack() {},
    onAsk() {},
    onTerrain() {},
    onRelief() {},
    onOrbit() {},
    // Bawaan: zoom peta 2D. main.js mengalihkannya ke adegan 3D bila sedang terbuka.
    onZoom: null,
  },

  onAdd(map) {
    const el = L.DomUtil.create('div', 'map-toolbar');
    // Tanya SIGAP di paling atas: di HP bagian bawah bilah alat tertutup lembar bawah
    // yang diperluas, sedangkan bagian atasnya selalu terlihat.
    el.innerHTML = `
      <div class="tool-group glass" data-group="fold">
        ${toolButton('fold', 'Tampilkan alat peta', icons.tools, 'aria-expanded="false"')}
      </div>
      <div class="tool-group glass" data-group="ask" hidden>
        ${toolButton('ask', 'Tanya SIGAP (asisten AI)', icons.chat, 'aria-pressed="false"')}
      </div>
      <div class="tool-group glass">
        ${toolButton('zoom-in', 'Perbesar', icons.plus)}
        ${toolButton('zoom-out', 'Perkecil', icons.minus)}
        ${toolButton('home', 'Tampilkan seluruh Indonesia', icons.extent)}
      </div>
      <div class="tool-group glass">
        ${toolButton('locate', 'Cek risiko di lokasi saya', icons.locate)}
        ${toolButton('pick', 'Cek risiko: pilih titik di peta', icons.pin, 'aria-pressed="false"')}
        ${toolButton('track', 'Pantau posisi saya', icons.navigate, 'aria-pressed="false"')}
      </div>
      <div class="tool-group glass">
        ${toolButton('filter', 'Filter penanda peta', icons.filter, 'aria-expanded="false" aria-controls="filter-menu"')}
        ${toolButton('basemap', 'Ganti peta dasar', icons.layers, 'aria-expanded="false" aria-controls="basemap-menu"')}
        <div id="filter-menu" class="map-menu filter-menu" role="group" aria-label="Filter penanda peta" hidden></div>
        <div id="basemap-menu" class="map-menu basemap-menu" role="radiogroup" aria-label="Peta dasar" hidden>
          <p class="map-menu__title">Peta dasar</p>
          ${this.options.basemaps.map(basemapOption).join('')}
        </div>
      </div>
      <div class="tool-group glass">
        ${toolButton('terrain', 'Tampilan medan 3D', '<span class="tool-text">3D</span>', 'aria-pressed="false"')}
      </div>
      <div class="tool-group glass" data-group="terrain-tools" hidden>
        ${toolButton('relief', 'Pembesaran relief', '<span class="tool-text tool-text--sm"></span>')}
        ${toolButton('orbit', 'Putar keliling titik tengah', icons.refresh, 'aria-pressed="false"')}
      </div>`;
    L.DomEvent.disableClickPropagation(el);
    L.DomEvent.disableScrollPropagation(el);

    this._map = map;
    this._el = el;
    this._fold = el.querySelector('[data-tool="fold"]');
    this._pick = el.querySelector('[data-tool="pick"]');
    this._track = el.querySelector('[data-tool="track"]');
    this._ask = el.querySelector('[data-tool="ask"]');
    this._terrain = el.querySelector('[data-tool="terrain"]');
    this._relief = el.querySelector('[data-tool="relief"]');
    this._orbit = el.querySelector('[data-tool="orbit"]');
    this._menus = MENUS.map((name) => ({
      name,
      button: el.querySelector(`[data-tool="${name}"]`),
      menu: el.querySelector(`#${name}-menu`),
    }));
    // Isi menu filter dibuat oleh ui/marker-filter.js.
    this.filterMenu = el.querySelector('#filter-menu');
    this._basemapMenu = el.querySelector('#basemap-menu');
    this._basemapMenu.querySelectorAll('img').forEach(retryThumbnail);
    const zoomIn = el.querySelector('[data-tool="zoom-in"]');
    const zoomOut = el.querySelector('[data-tool="zoom-out"]');

    const zoomBy = this.options.onZoom ?? ((delta) => (delta > 0 ? map.zoomIn() : map.zoomOut()));
    el.addEventListener('click', (event) => {
      const tool = event.target.closest('[data-tool]')?.dataset.tool;
      if (tool === 'zoom-in') zoomBy(1);
      else if (tool === 'zoom-out') zoomBy(-1);
      else if (tool === 'home') this.options.onHome();
      else if (tool === 'locate') this.options.onLocate();
      else if (tool === 'pick') this.options.onPick();
      else if (tool === 'track') this.options.onTrack();
      else if (tool === 'ask') this.options.onAsk();
      else if (tool === 'terrain') this.options.onTerrain();
      else if (tool === 'relief') this.options.onRelief();
      else if (tool === 'orbit') this.options.onOrbit();
      else if (tool === 'fold') this.setFolded(el.classList.contains('is-unfolded'));
      else if (MENUS.includes(tool)) this._toggleMenu(tool);
    });
    this._basemapMenu.addEventListener('change', (event) => this._setBasemap(event.target.value));

    this._onDocumentPointer = (event) => {
      if (!el.contains(event.target)) this._toggleMenu(null);
    };
    this._onKeydown = (event) => {
      const open = this._menus.find(({ menu }) => !menu.hidden);
      if (event.key === 'Escape' && open) {
        this._toggleMenu(null);
        open.button.focus();
      }
    };
    document.addEventListener('pointerdown', this._onDocumentPointer);
    document.addEventListener('keydown', this._onKeydown);

    // Di medan 3D batas zoom diatur adegannya sendiri; tombol tidak dimatikan.
    this._updateZoom = () => {
      const terrain = this._terrain.getAttribute('aria-pressed') === 'true';
      zoomIn.disabled = !terrain && map.getZoom() >= map.getMaxZoom();
      zoomOut.disabled = !terrain && map.getZoom() <= map.getMinZoom();
    };
    map.on('zoomend', this._updateZoom);
    this._updateZoom();
    return el;
  },

  onRemove(map) {
    document.removeEventListener('pointerdown', this._onDocumentPointer);
    document.removeEventListener('keydown', this._onKeydown);
    map.off('zoomend', this._updateZoom);
  },

  // Lipatan alat. Di tampilan yang petanya harus lega (cerita peta di semua layar,
  // analisis wilayah di HP; aturannya di styles/map.css) semua grup disembunyikan di
  // balik satu tombol, dan tombol itu membukanya lagi. Di tampilan lain tombolnya
  // tidak tampil dan keadaan ini tidak berpengaruh.
  setFolded(folded) {
    if (!this._el) return;
    this._el.classList.toggle('is-unfolded', !folded);
    this._fold.setAttribute('aria-expanded', String(!folded));
    const label = folded ? 'Tampilkan alat peta' : 'Sembunyikan alat peta';
    this._fold.setAttribute('aria-label', label);
    this._fold.title = label;
    if (folded) this._toggleMenu(null);
  },

  // Bisa dipanggil sebelum kontrol ditambahkan ke peta; saat itu belum ada tombol.
  setPicking(active) {
    this._pick?.setAttribute('aria-pressed', String(active));
  },

  setTracking(active) {
    this._track?.setAttribute('aria-pressed', String(active));
    this._track?.setAttribute('title', active ? 'Berhenti memantau posisi' : 'Pantau posisi saya');
  },

  // Tombol Tanya SIGAP baru tampil setelah server menyatakan asistennya aktif.
  setAskVisible(visible) {
    if (this._ask) this._ask.parentElement.hidden = !visible;
  },

  setAsking(active) {
    this._ask?.setAttribute('aria-pressed', String(active));
    this._ask?.setAttribute('title', active ? 'Tutup Tanya SIGAP' : 'Tanya SIGAP (asisten AI)');
  },

  // Keadaan tampilan medan 3D: terbuka, sedang disiapkan, pembesaran relief
  // (mis. "1,5×") dan apakah nilainya otomatis menurut jarak pandang, dan apakah
  // sedang berputar keliling.
  setTerrain({ open, busy, relief, reliefAuto, orbit }) {
    if (!this._terrain) return;
    this._terrain.setAttribute('aria-pressed', String(open));
    this._terrain.setAttribute('aria-busy', String(busy));
    const label = open ? 'Kembali ke peta 2D' : 'Tampilan medan 3D';
    this._terrain.setAttribute('aria-label', label);
    this._terrain.title = label;
    this._relief.parentElement.hidden = !open;
    this._relief.firstElementChild.textContent = relief;
    const reliefLabel = reliefAuto
      ? `Pembesaran relief otomatis menurut jarak pandang, sekarang ${relief} · klik untuk memilih nilai tetap`
      : `Pembesaran relief tetap ${relief} · klik untuk mengganti`;
    this._relief.setAttribute('aria-label', reliefLabel);
    this._relief.title = reliefLabel;
    this._orbit.setAttribute('aria-pressed', String(orbit));
    this._orbit.title = orbit ? 'Hentikan putaran' : 'Putar keliling titik tengah';
    this._updateZoom();
  },

  // Titik penanda di tombol filter selama ada penanda yang disembunyikan.
  setFiltered(filtered) {
    this._menus?.find(({ name }) => name === 'filter').button.classList.toggle('is-filtered', filtered);
  },

  // Membuka menu `name` (atau menutupnya bila sudah terbuka) dan menutup menu
  // lain; null menutup semua.
  _toggleMenu(name) {
    for (const { name: id, button, menu } of this._menus) {
      const open = id === name && menu.hidden;
      menu.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      if (open) this._showMenu(menu);
    }
  },

  _showMenu(menu) {
    for (const img of menu.querySelectorAll('img[data-src]')) {
      img.src = img.dataset.src;
      img.removeAttribute('data-src');
    }
    this._placeMenu(menu);
    const target = menu === this._basemapMenu ? menu.querySelector('input:checked') : menu.querySelector('input');
    target?.focus();
  },

  // Menu sejajar tombolnya. Bila tidak muat ke bawah (di HP terpotong lembar
  // bawah), menu dinaikkan secukupnya tanpa melewati bilah atas; sisanya digulir.
  // Di layar pendek bilah alat bisa bertambah kolom ke kiri (styles/map.css), jadi
  // lebar menu dari kolom kiri dibatasi ruang di kiri grupnya; isinya membungkus.
  _placeMenu(menu) {
    const bottomLimit = window.innerHeight - MENU_EDGE_GAP - (window.matchMedia(MOBILE_QUERY).matches ? px('--sheet-peek') : 0);
    const topLimit = px('--gap') + px('--topbar-h') + MENU_TOP_GAP;
    // offsetWidth, bukan getBoundingClientRect: menu sedang beranimasi skala.
    menu.style.maxWidth = '';
    const room = menu.parentElement.getBoundingClientRect().left - MENU_SIDE_GAP - px('--gap');
    if (menu.offsetWidth > room) menu.style.maxWidth = `${Math.floor(room)}px`;
    menu.style.top = '';
    menu.style.maxHeight = '';
    const { top } = menu.getBoundingClientRect();
    // Tinggi penuh = isi + garis tepi, +1 karena tinggi isi bisa pecahan piksel;
    // tanpa itu muncul scrollbar yang menyempitkan isi sehingga chip turun baris.
    const height = menu.scrollHeight + (menu.offsetHeight - menu.clientHeight) + 1;
    const shift = Math.min(Math.max(0, top + height - bottomLimit), Math.max(0, top - topLimit));
    menu.style.top = `${-shift}px`;
    menu.style.maxHeight = `${Math.max(MIN_MENU_HEIGHT, bottomLimit - top + shift)}px`;
  },

  _setBasemap(id) {
    for (const basemap of this.options.basemaps) {
      if (this._map.hasLayer(basemap.layer)) this._map.removeLayer(basemap.layer);
    }
    const basemap = this.options.basemaps.find((b) => b.id === id);
    if (!basemap) return;
    basemap.layer.addTo(this._map);
    this._map.fire('basemapchange', { basemap });
  },
});
