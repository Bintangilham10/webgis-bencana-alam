// Bagian "Faktor kerawanan longsor" di panel Analisis Wilayah, beserta lapisan petanya.
// Lima parameter fisik (hujan, penutup lahan, geologi, tanah, lereng) sudah dipotong di
// batas wilayah dan dibawa ke satu grid analisis oleh server/scripts/build-faktor.js;
// di sini berkasnya dimuat saat bagian ini dibutuhkan, digambar sebagai satu gambar di
// atas peta, dan dibaca bersama kelas bahaya longsor InaRISK.
//
// Elemen bagian ini hidup terus selama analisis terbuka. Panel menyusun ulang isinya
// (innerHTML) setiap kali data tambahan tiba, jadi elemen ini dipasang lagi ke wadahnya
// sesudah tiap penyusunan (mount) dan pilihan pengguna tidak hilang.
import L from 'leaflet';
import { km2, pct } from '../lib/analisis-wilayah.js';
import {
  FACTOR_IDS, FLOW_STATE_LABEL, HAZARD_CLASSES, INDEX_STATUS, OVERLAY_CAVEAT, REFERENCE_FORMULA, REFERENCE_SCORES, SCORE_STATUS, WHY,
  compareFactor, compareLines, factorOf, factorReading, factorShort, flowSteps, gridNote, hazardHigh, identify, legendRows, loadFactorIndex,
  loadFactors, overlayLines, paintFactor, qualityNotes, readyFactors, sourceLine, terrainFacts,
} from '../lib/faktor-wilayah.js';
import { escapeHtml, formatDecimal } from '../lib/format.js';

const PANE = 'analysis-factor';
const OUTLINE_SCALE = 3;
const DEFAULT_OPACITY = 0.85;
const share = (part, whole) => (whole > 0 ? (100 * part) / whole : null);
const signed = (value) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatDecimal(Math.abs(value), 1)}`;

// map = L.Map. onLayerChange(idFaktor | null) dipanggil saat lapisan faktor di peta
// berganti (pengendali lalu menyembunyikan atau menampilkan kelas bahaya dan legenda).
// onData(keadaan) dipanggil saat data wilayah atau pembandingnya tiba atau gagal.
// onCompare(kode) meminta pengendali memilih wilayah pembanding.
export function createFactorSection({ map, onLayerChange, onData, onCompare }) {
  const element = document.createElement('div');
  element.className = 'fk';
  if (!map.getPane(PANE)) {
    const pane = map.createPane(PANE);
    pane.style.zIndex = 405;
    pane.style.pointerEvents = 'none';
  }

  let seq = 0;
  let kode = null;
  let hazardId = 'longsor';
  let status = 'kosong';
  let index = [];
  let data = null;
  let other = null;
  let otherKode = null;
  let active = null;
  let selected = null;
  let outline = false;
  let opacity = DEFAULT_OPACITY;
  let overlay = null;
  let overlayUrl = null;
  let listening = false;
  // Tautan langsung ke satu parameter: bagian ini digulir ke pandangan sekali, begitu
  // lapisannya tergambar dan elemennya sudah terpasang di panel.
  let linkedLayer = null;
  let reveal = false;
  const revealNow = () => {
    if (!reveal || !active || !element.isConnected) return;
    reveal = false;
    element.closest('[data-section]')?.scrollIntoView({ block: 'start' });
  };

  // ---------- Peta ----------
  function removeOverlay() {
    overlay?.remove();
    overlay = null;
    if (overlayUrl) URL.revokeObjectURL(overlayUrl);
    overlayUrl = null;
  }

  function drawOverlay() {
    const factor = active && data ? factorOf(data, active) : null;
    if (factor?.status !== 'ok') {
      removeOverlay();
      return;
    }
    const mine = seq;
    const shown = active;
    const canvas = paintFactor(data, factor, { scale: outline ? OUTLINE_SCALE : 1, outline, highlight: selected ? new Set([selected]) : null });
    canvas.toBlob((blob) => {
      // Selama gambar disiapkan, wilayah atau lapisannya bisa sudah berganti.
      if (!blob || mine !== seq || shown !== active || !data) return;
      const url = URL.createObjectURL(blob);
      const { barat, selatan, timur, utara } = data.grid;
      const bounds = L.latLngBounds([selatan, barat], [utara, timur]);
      // Medan 3D memakai piksel yang sama, termasuk sorotan dan garis kelas tinggi.
      // Simpan kanvasnya karena URL gambar 2D dicabut tiap kali parameter berganti.
      const terrain3d = { canvas };
      if (overlay) {
        overlay.options.terrain3d = terrain3d;
        overlay.setUrl(url).setBounds(bounds).setOpacity(opacity);
        map.fire('rasterchange');
      } else {
        overlay = L.imageOverlay(url, bounds, { pane: PANE, opacity, terrain3d, interactive: false, className: 'fk-raster' }).addTo(map);
      }
      if (overlayUrl) URL.revokeObjectURL(overlayUrl);
      overlayUrl = url;
    });
  }

  function onMapClick(event) {
    if (!active || !data) return;
    const found = identify(data, event.latlng.lat, event.latlng.lng);
    if (!found) return;
    const rows = found.values.map((v) => `<tr><th scope="row">${escapeHtml(factorShort(v.id))}</th><td>${escapeHtml(v.label)}</td></tr>`).join('');
    L.popup({ className: 'fk-popup', maxWidth: 300 })
      .setLatLng(event.latlng)
      .setContent(
        `<p class="fk-popup__title">Nilai di titik ini</p>
         <table class="fk-popup__table"><tbody>${rows}<tr><th scope="row">Bahaya longsor InaRISK</th><td>${escapeHtml(found.hazard)}</td></tr></tbody></table>
         <p class="fk-popup__note">${formatDecimal(Math.abs(event.latlng.lat), 4)}° ${event.latlng.lat < 0 ? 'LS' : 'LU'}, ${formatDecimal(event.latlng.lng, 4)}° BT · ${escapeHtml(gridNote(data))}</p>`,
      )
      .openOn(map);
  }

  function listen(on) {
    if (on === listening) return;
    listening = on;
    if (on) map.on('click', onMapClick);
    else map.off('click', onMapClick);
    map.getContainer().classList.toggle('is-factor', on);
  }

  function setLayer(id, { outline: withOutline } = {}) {
    // Pilihan baru dari panel atau cerita menggantikan tautan yang masih menunggu.
    linkedLayer = null;
    const next = hazardId === 'longsor' && id && data && factorOf(data, id)?.status === 'ok' ? id : null;
    // Tidak ada yang berubah (mis. adegan cerita berikutnya juga tanpa lapisan faktor):
    // peta dan panel dibiarkan, supaya panggung yang diatur pemanggil tidak tertimpa.
    if (next === active && (withOutline == null || withOutline === outline) && !selected) return;
    if (withOutline != null) outline = withOutline;
    selected = null;
    active = next;
    seq++;
    if (active) drawOverlay();
    else removeOverlay();
    listen(Boolean(active));
    map.closePopup();
    render();
    onLayerChange?.(active);
  }

  // ---------- Isi panel ----------
  const tabs = () => {
    const ready = new Set(readyFactors(data).map((f) => f.id));
    const button = (id, label, on, disabled = false) =>
      `<button type="button" data-fk-layer="${id}" aria-pressed="${on}"${disabled ? ' disabled title="Sumber parameter ini gagal diambil saat diolah"' : ''}>${escapeHtml(label)}</button>`;
    return `<div class="fk-tabs" role="group" aria-label="Lapisan yang digambar di peta">
      ${button('', 'Kelas bahaya', !active)}
      ${FACTOR_IDS.map((id) => button(id, factorShort(id), active === id, !ready.has(id))).join('')}
    </div>`;
  };

  function legendHtml(factor, rows) {
    return `<ul class="fk-legend">${rows
      .map(
        (row) => `<li><button type="button" class="fk-row" data-fk-row="${row.key}" aria-pressed="${selected === row.key}">
          <span class="fk-sw${row.empty ? ' fk-sw--empty' : ''}" style="--c:${row.color}"></span>
          <span class="fk-row__label">${escapeHtml(row.label)}${factor.id === 'geologi' && row.source?.umur ? ` <small>${escapeHtml(row.source.umur)}</small>` : ''}</span>
          <span class="fk-row__num">${km2(row.km2)} km²</span>
          <span class="fk-row__pct">${pct(row.pct)}%</span>
          <span class="fk-row__bar" aria-hidden="true"><i style="width:${Math.max(0.5, Math.min(100, row.pct)).toFixed(2)}%;background:${row.color}"></i></span>
        </button></li>`,
      )
      .join('')}</ul>`;
  }

  function readoutHtml(rows) {
    const row = rows.find((item) => item.key === selected);
    if (!row) return '<p class="fk-readout">Sentuh satu baris untuk menyorotnya di peta dan melihat irisannya dengan kelas bahaya.</p>';
    const high = hazardHigh(data);
    const inHigh = row.cross[0];
    const tail = high?.km2 > 0
      ? ` Di kelas bahaya longsor tinggi InaRISK: ${km2(inHigh)} km², yaitu ${pct(share(inHigh, row.km2))}% dari luas kelas ini dan ${pct(share(inHigh, high.km2))}% dari luas kelas tinggi.`
      : ' Wilayah ini tidak punya kelas bahaya longsor tinggi pada data InaRISK.';
    return `<p class="fk-readout is-on"><strong>${escapeHtml(row.label)}</strong>: ${km2(row.km2)} km² atau ${pct(row.pct)}% wilayah.${tail}</p>`;
  }

  function crossHtml(factor, rows) {
    const high = hazardHigh(data);
    const body = rows
      .map(
        (row) => `<tr><th scope="row"><span class="fk-sw${row.empty ? ' fk-sw--empty' : ''}" style="--c:${row.color}"></span>${escapeHtml(row.label)}</th>
          ${row.cross.map((value) => `<td class="is-num">${km2(value)}</td>`).join('')}
          <td class="is-num">${high?.km2 > 0 ? `${pct(share(row.cross[0], high.km2))}%` : '–'}</td></tr>`,
      )
      .join('');
    return `<details class="aw-explain fk-details"><summary>Tabulasi silang dengan kelas bahaya InaRISK</summary>
      <div class="aw-table-scroll"><table class="aw-table fk-cross">
        <caption>Luas (km²) tiap kelas ${escapeHtml(factor.nama.toLowerCase())} di dalam tiap kelas bahaya longsor. Kolom terakhir: bagian dari luas kelas bahaya tinggi.</caption>
        <thead><tr><th scope="col">${escapeHtml(factor.nama)}</th>${HAZARD_CLASSES.map((k) => `<th scope="col" class="is-num">${k.label}</th>`).join('')}<th scope="col" class="is-num">% kelas tinggi</th></tr></thead>
        <tbody>${body}</tbody>
      </table></div>
      <p class="aw-fine">${OVERLAY_CAVEAT}</p>
    </details>`;
  }

  function factorHtml(factor) {
    const rows = legendRows(factor);
    const reading = factorReading(data, factor);
    const notes = qualityNotes(data, factor);
    return `
      <div class="fk-tools">
        <label class="fk-range"><span>Kepekatan lapisan</span><input type="range" min="20" max="100" step="5" value="${Math.round(opacity * 100)}" data-fk="opacity" aria-label="Kepekatan lapisan faktor di peta"></label>
        <label class="aw-check"><input type="checkbox" data-fk="outline"${outline ? ' checked' : ''}> Garis kelas bahaya tinggi InaRISK</label>
      </div>
      <h3 class="detail-subhead">${escapeHtml(factor.nama)}</h3>
      ${legendHtml(factor, rows)}
      ${readoutHtml(rows)}
      ${reading ? `<ul class="aw-notes fk-lines">${reading.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : ''}
      <p class="section-note"><strong>Mengapa dipelajari.</strong> ${escapeHtml(WHY[factor.id])}</p>
      <p class="aw-fine"><strong>Sumber.</strong> ${escapeHtml(sourceLine(factor))}. Luas dihitung dari grid analisis (${escapeHtml(gridNote(data))}), jadi angkanya taksiran grid; persen adalah bagian dari luas wilayah.</p>
      ${notes.length ? `<details class="aw-explain fk-details"><summary>Catatan mutu data</summary><ul class="aw-notes">${notes.map((note) => `<li>${escapeHtml(note)}</li>`).join('')}</ul></details>` : ''}
      ${crossHtml(factor, rows)}`;
  }

  function overviewHtml() {
    const rows = (data.faktor ?? [])
      .map((factor) => {
        if (factor.status !== 'ok') return `<tr><th scope="row">${escapeHtml(factor.nama)}</th><td colspan="2">Sumbernya gagal diambil saat diolah.</td></tr>`;
        const { top } = factorReading(data, factor);
        return `<tr><th scope="row"><button type="button" class="fk-link" data-fk-layer="${factor.id}">${escapeHtml(factor.nama)}</button></th>
          <td><span class="fk-sw" style="--c:${top.color}"></span>${escapeHtml(top.label)}</td><td class="is-num">${pct(top.pct)}%</td></tr>`;
      })
      .join('');
    const lines = overlayLines(data);
    return `
      <table class="aw-table fk-overview">
        <caption>Kelas terluas tiap parameter dan bagiannya dari luas wilayah. Pilih satu parameter untuk menggambarnya di peta.</caption>
        <thead><tr><th scope="col">Parameter</th><th scope="col">Kelas terluas</th><th scope="col" class="is-num">Bagian</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      ${lines.length ? `<h3 class="detail-subhead">Irisan dengan kelas bahaya InaRISK</h3><ul class="aw-notes fk-lines">${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul><p class="aw-fine">${OVERLAY_CAVEAT}</p>` : ''}`;
  }

  function flowHtml() {
    return `<details class="aw-explain fk-details"><summary>Alur pengolahan data spasial</summary>
      <ol class="fk-flow">${flowSteps(data)
        .map((step) => `<li class="fk-flow__step" data-state="${step.state}"><span class="fk-flow__no">${step.no}</span><div><p class="fk-flow__title">${escapeHtml(step.title)} <span class="fk-flow__state">${FLOW_STATE_LABEL[step.state]}</span></p><p>${escapeHtml(step.text)}</p></div></li>`)
        .join('')}</ol>
    </details>`;
  }

  function scoreHtml() {
    const body = REFERENCE_SCORES.map((item) => {
      const state = SCORE_STATUS[item.id];
      return `<tr><th scope="row">${escapeHtml(item.nama)}<small>bobot ${item.bobot}%</small></th>
        <td>${item.kelas.map(([label, score]) => `${escapeHtml(label)} = ${score}`).join('<br>')}</td>
        <td><span class="fk-status" data-status="${state.status}">${escapeHtml(state.label)}</span><small>${escapeHtml(state.note)}</small></td></tr>`;
    }).join('');
    return `<details class="aw-explain fk-details"><summary>Skor dan bobot rujukan, dan status padanannya</summary>
      <p class="aw-fine">Tabel ini transkripsi contoh infografis rujukan, bukan metode SIGAP dan bukan ketetapan lembaga mana pun. Rumus pada contoh: ${escapeHtml(REFERENCE_FORMULA)}.</p>
      <div class="aw-table-scroll"><table class="aw-table fk-score">
        <thead><tr><th scope="col">Parameter</th><th scope="col">Kelas = skor</th><th scope="col">Padanan dengan data SIGAP</th></tr></thead>
        <tbody>${body}</tbody>
      </table></div>
      <p class="section-note">${escapeHtml(INDEX_STATUS)}</p>
    </details>`;
  }

  const thumb = (which) => `<figure class="fk-thumb"><div class="fk-thumb__box" data-fk-thumb="${which}"></div><figcaption>${escapeHtml((which === 'a' ? data : other).nama)}<small>${km2((which === 'a' ? data : other).batas.luas_geodesik_km2)} km²</small></figcaption></figure>`;

  function compareHtml() {
    if (!data) return '';
    if (!other) {
      const options = index.filter((w) => w.kode !== kode && w.provinsi === data.provinsi);
      if (!options.length || otherKode) return otherKode ? `<p class="aw-fine">Faktor untuk wilayah pembanding yang dipilih belum diolah, jadi perbandingan faktor tidak ditampilkan.</p>` : '';
      return `<div class="fk-compare-offer"><span>Bandingkan faktor dengan</span>${options.map((w) => `<button type="button" class="btn btn-secondary" data-fk-compare="${w.kode}">${escapeHtml(w.nama)}</button>`).join('')}</div>`;
    }
    const id = active ?? 'lereng';
    const table = compareFactor(data, other, id);
    const ta = terrainFacts(data);
    const tb = terrainFacts(other);
    const ha = data.bahaya.kelas.longsor;
    const hb = other.bahaya.kelas.longsor;
    const hazardRows = ha
      .map((k, n) => `<tr><th scope="row">${HAZARD_CLASSES[n].label}</th><td class="is-num">${pct(k.persen)}%<small>${km2(k.km2)} km²</small></td><td class="is-num">${pct(hb[n].persen)}%<small>${km2(hb[n].km2)} km²</small></td><td class="is-num">${signed(k.persen - hb[n].persen)}</td></tr>`)
      .join('');
    const factorRows = table
      ? table.rows
          .map((row) => `<tr><th scope="row"><span class="fk-sw" style="--c:${row.color}"></span>${escapeHtml(row.label)}</th><td class="is-num">${pct(row.pctA)}%<small>${km2(row.km2A)} km²</small></td><td class="is-num">${pct(row.pctB)}%<small>${km2(row.km2B)} km²</small></td><td class="is-num">${signed(row.diff)}</td></tr>`)
          .join('')
      : '';
    const head = `<thead><tr><th scope="col">Kelas</th><th scope="col" class="is-num">${escapeHtml(data.nama)}</th><th scope="col" class="is-num">${escapeHtml(other.nama)}</th><th scope="col" class="is-num">Selisih (poin)</th></tr></thead>`;
    return `
      <h3 class="detail-subhead">Perbandingan: ${escapeHtml(data.nama)} dan ${escapeHtml(other.nama)}</h3>
      <div class="fk-thumbs">${thumb('a')}${thumb('b')}</div>
      <p class="aw-fine">Dua peta ${active ? escapeHtml(factorOf(data, active).nama.toLowerCase()) : 'kemiringan lereng'} dengan warna dan legenda yang sama. Skala kedua gambar berbeda: masing-masing dipaskan ke kotaknya.</p>
      <ul class="aw-notes fk-lines">${compareLines(data, other).map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>
      <div class="aw-table-scroll"><table class="aw-table fk-cmp">
        <caption>Kelas bahaya longsor InaRISK: bagian dari luas tiap wilayah, dengan luasnya.</caption>${head}<tbody>${hazardRows}</tbody>
      </table></div>
      ${table ? `<div class="aw-table-scroll"><table class="aw-table fk-cmp"><caption>${escapeHtml(table.nama)}: bagian dari luas tiap wilayah, dengan luasnya.</caption>${head}<tbody>${factorRows}</tbody></table></div>` : ''}
      ${ta && tb ? `<table class="aw-table fk-cmp"><caption>Medan (SRTM, piksel ±38 m): nilai tengah, dengan rentang kuartil di bawahnya.</caption>
        <thead><tr><th scope="col">Ukuran</th><th scope="col" class="is-num">${escapeHtml(data.nama)}</th><th scope="col" class="is-num">${escapeHtml(other.nama)}</th></tr></thead>
        <tbody><tr><th scope="row">Ketinggian</th><td class="is-num">${ta.elevationMedian}<small>${ta.elevation}</small></td><td class="is-num">${tb.elevationMedian}<small>${tb.elevation}</small></td></tr>
        <tr><th scope="row">Lereng</th><td class="is-num">${ta.slopeMedian}<small>${ta.slope}</small></td><td class="is-num">${tb.slopeMedian}<small>${tb.slope}</small></td></tr></tbody></table>` : ''}
      <p class="aw-fine">Selisih ditulis dalam poin persentase (bagian wilayah pertama dikurangi bagian wilayah kedua), karena luas kedua wilayah berbeda.</p>`;
  }

  // Dua gambar kecil perbandingan digambar ke kanvas sesudah HTML-nya terpasang.
  function drawThumbs() {
    if (!data || !other) return;
    const id = active ?? 'lereng';
    for (const [which, source] of [['a', data], ['b', other]]) {
      const box = element.querySelector(`[data-fk-thumb="${which}"]`);
      const factor = factorOf(source, id);
      if (!box || factor?.status !== 'ok') continue;
      const canvas = paintFactor(source, factor, { rows: sharedRows(id, source) });
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `Peta ${factor.nama.toLowerCase()} ${source.nama}`);
      box.replaceChildren(canvas);
    }
  }
  // Warna kelas kategori mengikuti nama kelasnya di kedua wilayah, bukan urutan luasnya,
  // supaya kelas yang sama berwarna sama di dua gambar.
  function sharedRows(id, source) {
    const rows = legendRows(factorOf(source, id), { max: 99 });
    const table = compareFactor(data, other, id, { max: 99 });
    if (!table) return rows;
    const colors = new Map(table.rows.map((row) => [row.label, row.color]));
    return rows.map((row) => (colors.has(row.label) ? { ...row, color: colors.get(row.label) } : row));
  }

  function render() {
    if (hazardId !== 'longsor') {
      element.innerHTML = '<p class="aw-empty">Lima parameter ini disusun untuk longsor. Pindah ke Longsor untuk melihatnya.</p>';
      return;
    }
    if (status === 'memuat' || status === 'kosong') {
      element.innerHTML = '<div aria-busy="true"><p class="aw-empty">Memuat lima parameter wilayah ini…</p><div class="skeleton skeleton--meter"></div></div>';
      return;
    }
    if (status === 'tidak_ada') {
      const list = index.map((w) => w.nama).join(', ');
      element.innerHTML = `<div class="aw-state"><p class="aw-state__title">Faktor untuk wilayah ini belum diolah</p>
        <p>Lima parameter diolah lebih dulu di luar server, satu wilayah sekali. ${list ? `Saat ini tersedia untuk ${escapeHtml(list)}.` : ''} Bagian lain di panel ini tetap berlaku.</p></div>`;
      return;
    }
    if (status === 'gagal') {
      element.innerHTML = `<div class="aw-state"><p class="aw-state__title">Bagian ini belum tersedia</p><p>Berkas faktor wilayah ini gagal dimuat. Bagian lain di panel ini tetap berlaku.</p>
        <button type="button" class="btn btn-secondary" data-fk="retry">Coba lagi</button></div>`;
      return;
    }
    const factor = active ? factorOf(data, active) : null;
    const n = readyFactors(data).length;
    element.innerHTML = `
      <p class="aw-lead"><strong>${n} dari 5 parameter</strong> untuk ${escapeHtml(data.nama)}, semuanya dipotong di batas yang sama dan dibawa ke satu grid analisis (${escapeHtml(gridNote(data))}).</p>
      ${tabs()}
      ${factor ? factorHtml(factor) : overviewHtml()}
      ${compareHtml()}
      ${flowHtml()}
      ${scoreHtml()}`;
    drawThumbs();
  }

  // ---------- Peristiwa ----------
  element.addEventListener('click', (event) => {
    const layerButton = event.target.closest('[data-fk-layer]');
    if (layerButton) {
      setLayer(layerButton.dataset.fkLayer || null);
      element.querySelector(`[data-fk-layer="${active ?? ''}"]`)?.focus({ preventScroll: true });
      return;
    }
    const rowButton = event.target.closest('[data-fk-row]');
    if (rowButton) {
      const key = rowButton.dataset.fkRow;
      selected = selected === key ? null : key;
      seq++;
      drawOverlay();
      render();
      element.querySelector(`[data-fk-row="${key}"]`)?.focus({ preventScroll: true });
      return;
    }
    const compareButton = event.target.closest('[data-fk-compare]');
    if (compareButton) {
      onCompare?.(compareButton.dataset.fkCompare);
      return;
    }
    if (event.target.closest('[data-fk="retry"]')) load();
  });
  element.addEventListener('input', (event) => {
    if (event.target.dataset.fk !== 'opacity') return;
    opacity = Number(event.target.value) / 100;
    overlay?.setOpacity(opacity);
    map.fire('rasterchange');
  });
  element.addEventListener('change', (event) => {
    if (event.target.dataset.fk !== 'outline') return;
    outline = event.target.checked;
    seq++;
    drawOverlay();
    onLayerChange?.(active);
  });

  // ---------- Muat ----------
  function load() {
    const mine = ++seq;
    const wanted = kode;
    status = 'memuat';
    data = null;
    render();
    const current = () => mine === seq && wanted === kode && hazardId === 'longsor';
    return loadFactorIndex()
      .then((list) => {
        if (!current()) return null;
        index = list;
        if (!list.some((w) => w.kode === wanted)) {
          status = 'tidak_ada';
          render();
          onData?.({ status, data: null });
          return null;
        }
        return loadFactors(wanted).then((loaded) => {
          if (!current()) return null;
          data = loaded;
          status = 'siap';
          render();
          onData?.({ status, data });
          if (otherKode) loadOther(otherKode);
          if (linkedLayer) {
            reveal = true;
            setLayer(linkedLayer);
            revealNow();
          }
          return data;
        });
      })
      .catch(() => {
        if (!current()) return null;
        status = 'gagal';
        render();
        onData?.({ status, data: null });
        return null;
      });
  }

  function loadOther(next) {
    if (hazardId !== 'longsor') return;
    otherKode = next;
    other = null;
    if (!next || !index.some((w) => w.kode === next) || next === kode) {
      render();
      onData?.({ status, data, other: null });
      return;
    }
    const wanted = kode;
    loadFactors(next)
      .then((loaded) => {
        if (wanted !== kode || otherKode !== next) return;
        other = loaded;
        render();
        onData?.({ status, data, other });
      })
      .catch(() => {
        if (wanted === kode && otherKode === next) render();
      });
  }

  function reset() {
    seq++;
    if (active) map.closePopup();
    removeOverlay();
    listen(false);
    active = null;
    selected = null;
    outline = false;
    data = null;
    other = null;
    otherKode = null;
    linkedLayer = null;
    reveal = false;
    status = 'kosong';
  }

  return {
    element,
    // Pindah ke banjir membatalkan pemasangan lapisan dari tautan longsor yang
    // masih dimuat. Saat kembali, loadFactors memakai berkas dari cache.
    // layer = parameter yang langsung digambar begitu berkasnya tiba (tautan langsung).
    setRegion(nextKode, { hazard = 'longsor', layer = null } = {}) {
      const sameRegion = nextKode === kode && status !== 'gagal' && status !== 'kosong';
      hazardId = hazard;
      if (sameRegion && hazard === 'longsor') {
        render();
        return;
      }
      reset();
      kode = nextKode;
      if (hazard === 'longsor') {
        linkedLayer = layer;
        load();
      } else render();
    },
    // Bahaya berganti ke longsor sesudah wilayahnya dibuka pada banjir.
    ensureLoaded() {
      if (kode && hazardId === 'longsor' && status === 'kosong') load();
    },
    setCompare: (next) => loadOther(next),
    mount(slot) {
      if (slot && element.parentNode !== slot) slot.append(element);
      revealNow();
    },
    show: (id, options) => setLayer(id, options),
    highlight(key) {
      if (!active || key === selected) return;
      selected = key ?? null;
      seq++;
      drawOverlay();
    },
    clear() {
      reset();
      kode = null;
      element.remove();
      element.innerHTML = '';
    },
    get active() {
      return active;
    },
    get data() {
      return status === 'siap' && hazardId === 'longsor' ? data : null;
    },
    get compareData() {
      return hazardId === 'longsor' ? other : null;
    },
    get status() {
      return hazardId === 'longsor' ? status : 'tidak_ada';
    },
    // Blok legenda peta untuk lapisan faktor yang sedang tampil (null bila tidak ada).
    legendBlock() {
      const factor = active && data ? factorOf(data, active) : null;
      if (!factor) return null;
      return {
        title: `${factor.nama} · ${data.nama}`,
        lead: true,
        html: () => `<ul class="fk-maplegend">${legendRows(factor)
          .map((row) => `<li><span class="fk-sw${row.empty ? ' fk-sw--empty' : ''}" style="--c:${row.color}"></span><span>${escapeHtml(row.label)}</span><span class="fk-maplegend__pct">${pct(row.pct)}%</span></li>`)
          .join('')}</ul>${outline ? '<p class="fk-maplegend__note">Garis gelap: tepi kelas bahaya longsor tinggi InaRISK.</p>' : ''}
          <p class="fk-maplegend__note">${escapeHtml(sourceLine(factor))}</p>`,
      };
    },
  };
}
