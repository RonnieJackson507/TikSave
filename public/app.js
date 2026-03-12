/* ─────────────────────────────────────────────────────────
   TikSave – Frontend App
   ───────────────────────────────────────────────────────── */

// ── State ─────────────────────────────────────────────────
const state = {
  images: [],       // [{ index, urls: string[], thumbnail: string }]
  meta: null,       // { id, author, desc, imageCount }
  selected: new Set(),
  lightboxIndex: -1,
  qualityIndex: 0,
  downloading: false,
};

// ── DOM refs ───────────────────────────────────────────────
const $ = id => document.getElementById(id);

const urlForm        = $('urlForm');
const urlInput       = $('urlInput');
const clearInput     = $('clearInput');
const fetchBtn       = $('fetchBtn');
const errorBanner    = $('errorBanner');
const resultsSection = $('resultsSection');
const postMeta       = $('postMeta');
const imageGrid      = $('imageGrid');
const selectAllBtn   = $('selectAllBtn');
const selectNoneBtn  = $('selectNoneBtn');
const qualitySelect  = $('qualitySelect');
const downloadBar    = $('downloadBar');
const selectionCount = $('selectionCount');
const copyBtn        = $('copyBtn');
const downloadBtn    = $('downloadBtn');
const downloadProgress = $('downloadProgress');
const progressFill   = $('progressFill');
const progressLabel  = $('progressLabel');
const lightbox       = $('lightbox');
const lightboxBackdrop = $('lightboxBackdrop');
const lightboxImg    = $('lightboxImg');
const lightboxCaption = $('lightboxCaption');
const lightboxClose  = $('lightboxClose');
const lightboxPrev   = $('lightboxPrev');
const lightboxNext   = $('lightboxNext');
const themeToggle    = $('themeToggle');

// ── Theme ──────────────────────────────────────────────────
(function initTheme() {
  const saved = localStorage.getItem('theme') || 'dark';
  document.documentElement.setAttribute('data-theme', saved);
})();

themeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('theme', next);
});

// ── URL input UX ───────────────────────────────────────────
urlInput.addEventListener('input', () => {
  clearInput.classList.toggle('visible', urlInput.value.length > 0);
  hideError();
});

clearInput.addEventListener('click', () => {
  urlInput.value = '';
  clearInput.classList.remove('visible');
  urlInput.focus();
  hideError();
});

// Allow pasting and auto-submitting
urlInput.addEventListener('paste', () => {
  setTimeout(() => {
    if (urlInput.value.trim()) {
      clearInput.classList.add('visible');
    }
  }, 10);
});

// ── Form submit ────────────────────────────────────────────
urlForm.addEventListener('submit', handleFetch);
fetchBtn.addEventListener('click', handleFetch);

async function handleFetch(e) {
  e.preventDefault();
  const url = urlInput.value.trim();
  if (!url) { showError('Please paste a TikTok URL.'); return; }
  if (!url.includes('tiktok.com')) { showError('That doesn\'t look like a TikTok URL.'); return; }

  setLoading(true);
  hideError();

  try {
    const res = await fetch('/api/fetch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    const data = await res.json();

    if (!res.ok) {
      showError(data.error || 'Failed to fetch images. Make sure this is a TikTok photo/slideshow post.');
      return;
    }

    renderResults(data);
  } catch (err) {
    showError('Network error. Is the server running?');
  } finally {
    setLoading(false);
  }
}

// ── Render results ─────────────────────────────────────────
function renderResults({ images, meta }) {
  state.images = images;
  state.meta = meta;
  state.selected.clear();

  // Post meta bar
  postMeta.innerHTML = `
    <span class="meta-badge">${meta.imageCount} image${meta.imageCount !== 1 ? 's' : ''}</span>
    ${meta.author ? `<span>@${meta.author}</span>` : ''}
    ${meta.desc ? `<span class="meta-desc" title="${escHtml(meta.desc)}">${escHtml(meta.desc)}</span>` : ''}
  `;

  // Reset quality selector options based on max URLs available
  const maxQuality = Math.max(...images.map(img => img.urls.length));
  qualitySelect.innerHTML = '';
  const labels = ['Best', 'Medium', 'Compressed', 'Low'];
  for (let i = 0; i < Math.min(maxQuality, 4); i++) {
    const opt = document.createElement('option');
    opt.value = i;
    opt.textContent = labels[i] || `Quality ${i + 1}`;
    qualitySelect.appendChild(opt);
  }
  state.qualityIndex = 0;

  // Build grid
  imageGrid.innerHTML = '';
  images.forEach((img, idx) => {
    const card = buildCard(img, idx);
    imageGrid.appendChild(card);
  });

  resultsSection.hidden = false;
  updateDownloadBar();

  // Block card interactions briefly to prevent phantom taps from iOS scroll-end
  imageGrid.style.pointerEvents = 'none';
  setTimeout(() => { imageGrid.style.pointerEvents = ''; }, 600);

  // Scroll to results — use instant on mobile to avoid scroll-momentum phantom taps
  const isMobile = window.matchMedia('(hover: none)').matches;
  resultsSection.scrollIntoView({ behavior: isMobile ? 'instant' : 'smooth', block: 'start' });
}

function buildCard(img, idx) {
  const card = document.createElement('div');
  card.className = 'image-card skeleton';
  card.dataset.idx = idx;
  // Stagger the fade-in animation, capped so late cards don't wait too long
  card.style.animationDelay = `${Math.min(idx * 50, 300)}ms`;

  const proxyUrl = makeProxyUrl(img.urls, state.qualityIndex);

  card.innerHTML = `
    <div class="card-checkbox" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
        <polyline points="20 6 9 17 4 12"/>
      </svg>
    </div>
    <img src="${proxyUrl}" alt="Slide ${img.index}" loading="lazy" draggable="false" />
    <span class="card-index">${img.index}</span>
    <div class="card-actions">
      <button class="card-action-btn" data-action="preview" title="Preview">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
          <circle cx="12" cy="12" r="3"/>
        </svg>
        Preview
      </button>
      <button class="card-action-btn" data-action="download" title="Download">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
          <polyline points="7 10 12 15 17 10"/>
          <line x1="12" y1="15" x2="12" y2="3"/>
        </svg>
        Save
      </button>
    </div>
  `;

  const imgEl = card.querySelector('img');
  imgEl.addEventListener('load', () => card.classList.remove('skeleton'));
  imgEl.addEventListener('error', () => {
    card.classList.remove('skeleton');
    imgEl.style.opacity = '0.3';
  });

  // Click card body = toggle selection (desktop only)
  card.addEventListener('click', (e) => {
    if (e.target.closest('[data-action]')) return;
    if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) return;
    toggleSelection(idx);
  });

  // Card action buttons
  card.querySelector('[data-action="preview"]').addEventListener('click', (e) => {
    e.stopPropagation();
    openLightbox(idx);
  });
  card.querySelector('[data-action="download"]').addEventListener('click', (e) => {
    e.stopPropagation();
    downloadSingle(img, idx);
  });

  return card;
}

// ── Selection ──────────────────────────────────────────────
function toggleSelection(idx) {
  if (state.selected.has(idx)) {
    state.selected.delete(idx);
  } else {
    state.selected.add(idx);
  }
  updateCardUI(idx);
  updateDownloadBar();
}

function updateCardUI(idx) {
  const card = imageGrid.querySelector(`[data-idx="${idx}"]`);
  if (!card) return;
  card.classList.toggle('selected', state.selected.has(idx));
}

function updateDownloadBar() {
  const count = state.selected.size;
  const hasImages = state.images.length > 0;

  downloadBar.hidden = !hasImages;
  selectionCount.textContent = count === 0 ? 'None selected' : `${count} image${count !== 1 ? 's' : ''} selected`;
  downloadBtn.disabled = count === 0 || state.downloading;
  copyBtn.disabled = count === 0 || state.downloading;
}

selectAllBtn.addEventListener('click', () => {
  state.images.forEach((_, idx) => state.selected.add(idx));
  imageGrid.querySelectorAll('.image-card').forEach(c => c.classList.add('selected'));
  updateDownloadBar();
});

selectNoneBtn.addEventListener('click', () => {
  state.selected.clear();
  imageGrid.querySelectorAll('.image-card').forEach(c => c.classList.remove('selected'));
  updateDownloadBar();
});

// ── Quality selector ───────────────────────────────────────
qualitySelect.addEventListener('change', () => {
  state.qualityIndex = parseInt(qualitySelect.value, 10);
  // Refresh all card images
  imageGrid.querySelectorAll('.image-card').forEach((card, cardIdx) => {
    const img = state.images[cardIdx];
    if (!img) return;
    const imgEl = card.querySelector('img');
    card.classList.add('skeleton');
    imgEl.src = makeProxyUrl(img.urls, state.qualityIndex);
    imgEl.addEventListener('load', () => card.classList.remove('skeleton'), { once: true });
  });
});

// ── Download ───────────────────────────────────────────────
downloadBtn.addEventListener('click', downloadZip);

async function downloadZip() {
  const indices = [...state.selected].sort((a, b) => a - b);
  if (indices.length === 0) return;

  state.downloading = true;
  updateDownloadBar();
  downloadProgress.hidden = false;
  progressFill.style.width = '20%';
  progressLabel.textContent = 'Preparing…';

  const images = indices.map(idx => {
    const img = state.images[idx];
    const url = img.urls[Math.min(state.qualityIndex, img.urls.length - 1)] || img.urls[0];
    const filename = `tiktok-slide-${String(idx + 1).padStart(2, '0')}.jpg`;
    return { url, filename };
  });

  try {
    const res = await fetch('/api/download-zip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ images }),
    });

    if (!res.ok) throw new Error('Zip creation failed');

    progressFill.style.width = '80%';
    progressLabel.textContent = 'Downloading…';

    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = 'tiktok-slides.zip';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(objectUrl);

    progressFill.style.width = '100%';
    progressLabel.textContent = 'Done!';
    showToast(`Downloaded ${indices.length} image${indices.length !== 1 ? 's' : ''} as zip`);
  } catch (err) {
    showToast('Download failed — try again');
    progressFill.style.width = '0%';
  } finally {
    await delay(1200);
    downloadProgress.hidden = true;
    progressFill.style.width = '0%';
    state.downloading = false;
    updateDownloadBar();
  }
}

async function downloadSingle(img, idx) {
  const url = makeProxyUrl(img.urls, state.qualityIndex, true, idx + 1);
  const filename = `tiktok-slide-${String(idx + 1).padStart(2, '0')}.jpg`;

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Download failed');
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(objectUrl);
  } catch (err) {
    showToast('Download failed for image ' + (idx + 1));
  }
}

// ── Copy to clipboard ──────────────────────────────────────
copyBtn.addEventListener('click', async () => {
  const indices = [...state.selected].sort((a, b) => a - b);
  if (indices.length === 0) return;

  const img = state.images[indices[0]];
  const url = makeProxyUrl(img.urls, state.qualityIndex);

  try {
    const res = await fetch(url);
    const blob = await res.blob();

    // Convert to PNG for clipboard API compatibility
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);

    canvas.toBlob(async (pngBlob) => {
      try {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': pngBlob }),
        ]);
        showToast('Image copied to clipboard');
      } catch (err) {
        showToast('Clipboard not supported — try downloading instead');
      }
    }, 'image/png');
  } catch (err) {
    showToast('Failed to copy image');
  }
});

// ── Lightbox ───────────────────────────────────────────────
let _lockScrollY = 0;

function openLightbox(idx) {
  state.lightboxIndex = idx;
  renderLightbox();
  lightbox.hidden = false;
  lightboxBackdrop.hidden = false;
  // iOS-safe scroll lock: position:fixed + restore scroll on close
  _lockScrollY = window.scrollY;
  document.body.style.top = `-${_lockScrollY}px`;
  document.body.classList.add('scroll-locked');
}

function closeLightbox() {
  lightbox.hidden = true;
  lightboxBackdrop.hidden = true;
  document.body.classList.remove('scroll-locked');
  document.body.style.top = '';
  window.scrollTo(0, _lockScrollY);
  state.lightboxIndex = -1;
}

function renderLightbox() {
  const idx = state.lightboxIndex;
  const img = state.images[idx];
  if (!img) return;

  lightboxImg.src = makeProxyUrl(img.urls, state.qualityIndex);
  lightboxCaption.textContent = `Image ${img.index} of ${state.images.length}`;
  lightboxPrev.disabled = idx === 0;
  lightboxNext.disabled = idx === state.images.length - 1;
}

lightboxClose.addEventListener('click', closeLightbox);
lightboxBackdrop.addEventListener('click', closeLightbox);

// Tap the lightbox flex area (outside the image/nav) to close
lightbox.addEventListener('click', (e) => {
  // Only close if click is directly on the lightbox container itself, not a child
  if (e.target === lightbox) closeLightbox();
});

lightboxPrev.addEventListener('click', () => {
  if (state.lightboxIndex > 0) {
    state.lightboxIndex--;
    renderLightbox();
  }
});

lightboxNext.addEventListener('click', () => {
  if (state.lightboxIndex < state.images.length - 1) {
    state.lightboxIndex++;
    renderLightbox();
  }
});

// Keyboard nav for lightbox
document.addEventListener('keydown', (e) => {
  if (lightbox.hidden) return;
  if (e.key === 'Escape') closeLightbox();
  if (e.key === 'ArrowLeft' && state.lightboxIndex > 0) { state.lightboxIndex--; renderLightbox(); }
  if (e.key === 'ArrowRight' && state.lightboxIndex < state.images.length - 1) { state.lightboxIndex++; renderLightbox(); }
});

// Touch swipe for lightbox
let touchStartX = 0;
lightbox.addEventListener('touchstart', e => { touchStartX = e.touches[0].clientX; }, { passive: true });
lightbox.addEventListener('touchend', e => {
  const dx = e.changedTouches[0].clientX - touchStartX;
  if (Math.abs(dx) < 50) return;
  if (dx < 0 && state.lightboxIndex < state.images.length - 1) { state.lightboxIndex++; renderLightbox(); }
  if (dx > 0 && state.lightboxIndex > 0) { state.lightboxIndex--; renderLightbox(); }
}, { passive: true });

// ── Helpers ────────────────────────────────────────────────
function makeProxyUrl(urls, qualityIdx, forDownload = false, imgNum = 1) {
  // Pick url at qualityIdx, fallback to last available
  const url = urls[Math.min(qualityIdx, urls.length - 1)] || urls[0];
  const encoded = encodeURIComponent(url);
  let proxy = `/api/proxy?url=${encoded}`;
  if (forDownload) {
    proxy += `&download=1&filename=tiktok-slide-${String(imgNum).padStart(2, '0')}.jpg`;
  }
  return proxy;
}

function setLoading(loading) {
  fetchBtn.classList.toggle('loading', loading);
  fetchBtn.disabled = loading;
  urlInput.disabled = loading;
}

function showError(msg) {
  errorBanner.textContent = msg;
  errorBanner.classList.add('visible');
}

function hideError() {
  errorBanner.classList.remove('visible');
}

function escHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ── Toast ──────────────────────────────────────────────────
let toastTimer;
function showToast(msg) {
  let toast = document.querySelector('.toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2500);
}
