import { getPageCapacity } from '../paper/pageTexture.js';

/** @typedef {import('../core/contracts.js').Entry} Entry */

export const PAGE = Object.freeze({
  width: 1480,
  height: 2100,
  marginX: 120,
  dateY: 165,
  ruleTop: 260,
  ruleGap: 78,
  textTop: 255,
  fontSize: 56,
  lineHeight: 78,
});

const MAX_PHOTOS = 8;
const MAX_PHOTO_EDGE = 2048;
const JPEG_QUALITY = 0.94;
const AUTOSAVE_MS = 500;

const ICON_CLOSE = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
const ICON_KEYBOARD_DOWN = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>`;
const ICON_TRASH = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`;
const ICON_PHOTO = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-4.5-4.5a1.5 1.5 0 0 0-2.1 0L6 19"/></svg>`;
const ICON_FOLD = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/><path d="M3 8l7.9 5.3a2 2 0 0 0 2.2 0L21 8"/></svg>`;
const ICON_CHECK = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;

/**
 * Format YYYY-MM-DD in the user's local calendar without timezone shifting.
 * @param {string} dateKey
 */
export function formatDateHeading(dateKey) {
  const parts = String(dateKey || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return String(dateKey || '');
  const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(d);
}

/**
 * Decode an image file honoring EXIF orientation, resize long edge to 1600px, and encode as JPEG.
 * @param {File} file
 * @returns {Promise<{ blob: Blob, width: number, height: number }>}
 */
async function processPhotoFile(file) {
  let source;
  let srcW = 0;
  let srcH = 0;
  let closeSource = () => {};

  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    source = bitmap;
    srcW = bitmap.width;
    srcH = bitmap.height;
    closeSource = () => bitmap.close?.();
  } else {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not decode image'));
        el.src = url;
      });
      source = img;
      srcW = img.naturalWidth || img.width;
      srcH = img.naturalHeight || img.height;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  try {
    const longEdge = Math.max(srcW, srcH, 1);
    const scale = longEdge > MAX_PHOTO_EDGE ? MAX_PHOTO_EDGE / longEdge : 1;
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');
    // Paint warm cream backing before drawing so transparent PNGs never turn solid black in JPEG!
    ctx.fillStyle = '#fcf8ef';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0, width, height);

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode photo'))),
        'image/jpeg',
        JPEG_QUALITY,
      );
    });

    return { blob, width, height };
  } finally {
    closeSource();
  }
}

/**
 * Create the minimal ruled-paper note editor overlay.
 * @param {{
 *   root: HTMLElement,
 *   journal: any,
 *   onChange?: (entry: Entry) => void,
 *   onSeal?: (entry: Entry) => void,
 *   onDiscard?: (entry: Entry) => void,
 *   onClose?: () => void,
 * }} opts
 */
export function createEditor({ root, journal, onChange, onSeal, onDiscard, onClose }) {
  /** @type {Entry | null} */
  let currentEntry = null;
  let isOpen = false;
  let isEnabled = true;
  let saveTimer = null;
  let confirmMode = null; // null | 'seal' | 'discard'
  /** @type {string[]} */
  let photoUrls = [];
  let pendingPhotoDecode = false;

  const overlay = document.createElement('div');
  overlay.className = 'mj-overlay mj-editor-overlay';
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Write a note');

  const stage = document.createElement('div');
  stage.className = 'mj-page-stage';

  const pageEl = document.createElement('div');
  pageEl.className = 'mj-page mj-editor-page';

  const headerEl = document.createElement('header');
  headerEl.className = 'mj-page-header';

  const dateEl = document.createElement('div');
  dateEl.className = 'mj-page-date';
  headerEl.appendChild(dateEl);

  const olderNoteEl = document.createElement('div');
  olderNoteEl.className = 'mj-page-subdate';
  olderNoteEl.hidden = true;
  olderNoteEl.textContent = 'Unfinished note from earlier';
  headerEl.appendChild(olderNoteEl);

  const textareaWrap = document.createElement('div');
  textareaWrap.className = 'mj-editor-input-wrap';

  const textarea = document.createElement('textarea');
  textarea.className = 'mj-editor-textarea';
  textarea.setAttribute('aria-label', 'Note text');
  textarea.placeholder = 'Write a few quiet lines about today…';
  textarea.spellcheck = true;
  textarea.autocapitalize = 'sentences';

  const caretEl = document.createElement('span');
  caretEl.className = 'mj-editor-caret';
  caretEl.setAttribute('aria-hidden', 'true');
  caretEl.hidden = true;

  const caretMirror = document.createElement('div');
  caretMirror.className = 'mj-editor-caret-mirror';
  caretMirror.setAttribute('aria-hidden', 'true');

  textareaWrap.appendChild(textarea);
  textareaWrap.appendChild(caretEl);
  textareaWrap.appendChild(caretMirror);

  const statusLine = document.createElement('div');
  statusLine.className = 'mj-page-status';
  statusLine.setAttribute('aria-live', 'polite');

  const photosWrap = document.createElement('div');
  photosWrap.className = 'mj-photos-layer';

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.multiple = true;
  fileInput.hidden = true;

  pageEl.appendChild(headerEl);
  pageEl.appendChild(textareaWrap);
  pageEl.appendChild(photosWrap);
  pageEl.appendChild(statusLine);
  pageEl.appendChild(fileInput);

  // Action bar beneath the paper sheet
  const actionsBar = document.createElement('div');
  actionsBar.className = 'mj-actions-bar';

  const defaultActions = document.createElement('div');
  defaultActions.className = 'mj-actions-group';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'mj-btn mj-btn-ghost mj-btn-icon-label mj-btn-compact mj-btn-draft';
  closeBtn.setAttribute('aria-label', 'Save as draft');
  closeBtn.title = 'Save as draft';
  closeBtn.innerHTML = `<span class="mj-btn-ico">${ICON_CLOSE}</span><span class="mj-btn-label">Draft</span>`;
  const closeIco = closeBtn.querySelector('.mj-btn-ico');
  const closeLabel = closeBtn.querySelector('.mj-btn-label');

  const discardBtn = document.createElement('button');
  discardBtn.type = 'button';
  discardBtn.className = 'mj-btn mj-btn-ghost mj-btn-icon-label mj-btn-compact mj-btn-discard';
  discardBtn.setAttribute('aria-label', 'Discard');
  discardBtn.title = 'Discard';
  discardBtn.innerHTML = `<span class="mj-btn-ico">${ICON_TRASH}</span><span class="mj-btn-label">Discard</span>`;

  const leftTools = document.createElement('div');
  leftTools.className = 'mj-actions-cluster mj-actions-left';
  leftTools.appendChild(closeBtn);
  leftTools.appendChild(discardBtn);

  const photoBtn = document.createElement('button');
  photoBtn.type = 'button';
  photoBtn.className = 'mj-btn mj-btn-secondary mj-btn-compact mj-btn-photo';
  photoBtn.setAttribute('aria-label', 'Add photo');
  photoBtn.title = 'Add photo';
  photoBtn.innerHTML = `<span class="mj-btn-ico">${ICON_PHOTO}</span>`;

  const sealBtn = document.createElement('button');
  sealBtn.type = 'button';
  sealBtn.className = 'mj-btn mj-btn-primary mj-btn-icon-label mj-btn-seal';
  sealBtn.innerHTML = `<span class="mj-btn-ico">${ICON_FOLD}</span><span class="mj-btn-label">Fold it away</span>`;

  const kbDismissBtn = document.createElement('button');
  kbDismissBtn.type = 'button';
  kbDismissBtn.className = 'mj-btn mj-btn-ghost mj-btn-icon-label mj-btn-compact mj-btn-kb-dismiss';
  kbDismissBtn.setAttribute('aria-label', 'Hide keyboard');
  kbDismissBtn.title = 'Hide keyboard';
  kbDismissBtn.innerHTML = `<span class="mj-btn-ico">${ICON_KEYBOARD_DOWN}</span><span class="mj-btn-label">Hide keyboard</span>`;

  const rightTools = document.createElement('div');
  rightTools.className = 'mj-actions-cluster mj-actions-right';
  rightTools.appendChild(photoBtn);
  rightTools.appendChild(sealBtn);
  rightTools.appendChild(kbDismissBtn);

  const sealIco = sealBtn.querySelector('.mj-btn-ico');
  const sealLabel = sealBtn.querySelector('.mj-btn-label');

  defaultActions.appendChild(leftTools);
  defaultActions.appendChild(rightTools);

  // Quiet inline confirmation row
  const confirmRow = document.createElement('div');
  confirmRow.className = 'mj-actions-group mj-confirm-row';
  confirmRow.hidden = true;

  const confirmText = document.createElement('span');
  confirmText.className = 'mj-confirm-text';

  const confirmBtns = document.createElement('div');
  confirmBtns.className = 'mj-confirm-btns';

  const confirmCancelBtn = document.createElement('button');
  confirmCancelBtn.type = 'button';
  confirmCancelBtn.className = 'mj-btn mj-btn-ghost';
  confirmCancelBtn.textContent = 'Keep writing';

  const confirmOkBtn = document.createElement('button');
  confirmOkBtn.type = 'button';
  confirmOkBtn.className = 'mj-btn mj-btn-primary';

  confirmBtns.appendChild(confirmCancelBtn);
  confirmBtns.appendChild(confirmOkBtn);
  confirmRow.appendChild(confirmText);
  confirmRow.appendChild(confirmBtns);

  actionsBar.appendChild(defaultActions);
  actionsBar.appendChild(confirmRow);

  stage.appendChild(pageEl);
  stage.appendChild(actionsBar);
  overlay.appendChild(stage);
  root.appendChild(overlay);

  function revokePhotoUrls() {
    for (const url of photoUrls) {
      URL.revokeObjectURL(url);
    }
    photoUrls = [];
  }

  function currentCapacity() {
    const count = currentEntry?.photos?.length ?? 0;
    const raw = Number(getPageCapacity(count));
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 900;
  }

  function updateStatus() {
    if (!currentEntry) {
      statusLine.textContent = '';
      return;
    }
    const len = textarea.value.length;
    const cap = currentCapacity();
    if (len > cap) {
      statusLine.textContent = 'A little crowded — trim a line or remove a photo';
      statusLine.classList.add('is-warn');
    } else if (len >= cap) {
      statusLine.textContent = 'Page is full';
      statusLine.classList.remove('is-warn');
    } else if (cap - len <= 80) {
      statusLine.textContent = `${cap - len} left`;
      statusLine.classList.remove('is-warn');
    } else {
      statusLine.textContent = '';
      statusLine.classList.remove('is-warn');
    }
  }

  function isEditingSealedToday() {
    const today = journal?.todayKey?.() ?? '';
    return Boolean(currentEntry && currentEntry.sealedAt !== null && today && currentEntry.dateKey === today);
  }

  function updateActionStates() {
    const photoCount = currentEntry?.photos?.length ?? 0;
    const hasContent = Boolean(textarea.value.trim()) || photoCount > 0;
    const disabled = !isEnabled || pendingPhotoDecode;
    const editingToday = isEditingSealedToday();

    textarea.disabled = !isEnabled;
    closeBtn.disabled = disabled;
    if (closeIco) closeIco.innerHTML = ICON_CLOSE;
    if (closeLabel) closeLabel.textContent = editingToday ? 'Close' : 'Draft';
    closeBtn.setAttribute('aria-label', editingToday ? 'Close' : 'Save as draft');
    closeBtn.title = editingToday ? 'Close' : 'Save as draft';
    kbDismissBtn.disabled = !isEnabled;
    discardBtn.hidden = editingToday;
    discardBtn.disabled = disabled || editingToday;
    photoBtn.disabled = disabled || photoCount >= MAX_PHOTOS;
    const photoTitle = photoCount > 0 ? `Add photo (${photoCount}/${MAX_PHOTOS})` : 'Add photo';
    photoBtn.setAttribute('aria-label', photoTitle);
    photoBtn.title = photoTitle;
    if (sealIco) sealIco.innerHTML = editingToday ? ICON_CHECK : ICON_FOLD;
    if (sealLabel) sealLabel.textContent = editingToday ? 'Save note' : 'Fold it away';
    sealBtn.disabled = disabled || !hasContent;
    confirmCancelBtn.disabled = disabled;
    confirmOkBtn.disabled = disabled;
  }

  function dismissKeyboard() {
    if (document.activeElement === textarea) {
      textarea.blur();
    }
    window.dispatchEvent(new CustomEvent('mj:keyboard-hide-request'));
  }

  function setConfirmMode(mode) {
    confirmMode = mode;
    if (mode === 'seal') {
      dismissKeyboard();
      defaultActions.hidden = true;
      confirmRow.hidden = false;
      confirmText.textContent = 'Fold it away?';
      confirmOkBtn.textContent = 'Yes, fold it';
      confirmOkBtn.className = 'mj-btn mj-btn-primary';
      confirmOkBtn.focus();
    } else if (mode === 'discard') {
      dismissKeyboard();
      defaultActions.hidden = true;
      confirmRow.hidden = false;
      confirmText.textContent = 'Discard this draft?';
      confirmOkBtn.textContent = 'Yes, discard';
      confirmOkBtn.className = 'mj-btn mj-btn-danger';
      confirmOkBtn.focus();
    } else {
      defaultActions.hidden = false;
      confirmRow.hidden = true;
    }
  }

  function defaultPhotoPlacement(idx, total) {
    if (total === 1) return { x: 0.5, y: 0.77, scale: 0.42, rot: -2.2 };
    if (total === 2) {
      return idx === 0
        ? { x: 0.30, y: 0.78, scale: 0.34, rot: -3.0 }
        : { x: 0.70, y: 0.76, scale: 0.34, rot: 2.4 };
    }
    if (total === 3) {
      return [
        { x: 0.22, y: 0.79, scale: 0.28, rot: -3.4 },
        { x: 0.50, y: 0.76, scale: 0.28, rot: 1.2 },
        { x: 0.78, y: 0.80, scale: 0.28, rot: 2.8 },
      ][idx];
    }
    const cols = 4;
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    const inRow = row === 0 ? Math.min(cols, total) : total - cols;
    const xs = inRow === 1 ? [0.5] : Array.from({ length: inRow }, (_, i) => 0.2 + (0.6 * i) / (inRow - 1));
    const y = row === 0 ? 0.69 : 0.84;
    const rot = (idx % 2 === 0 ? -1 : 1) * (1.2 + (idx % 3) * 0.9);
    return { x: xs[col], y, scale: 0.19, rot };
  }

  function renderPhotos() {
    revokePhotoUrls();
    photosWrap.innerHTML = '';
    function normalizePhotoZ(list) {
      const sorted = list
        .map((p, i) => ({ p, i, z: typeof p?.z === 'number' && Number.isFinite(p.z) ? p.z : i }))
        .sort((a, b) => (a.z - b.z) || (a.i - b.i));
      sorted.forEach(({ p }, newZ) => { p.z = newZ; });
      return sorted.map(({ p }) => p);
    }

    const photos = currentEntry?.photos ?? [];
    photosWrap.dataset.count = String(photos.length);
    pageEl.dataset.photos = String(photos.length);

    photos.forEach((photo, idx) => {
      const def = defaultPhotoPlacement(idx, photos.length);
      if (typeof photo.x !== 'number') photo.x = def.x;
      if (typeof photo.y !== 'number') photo.y = def.y;
      if (typeof photo.scale !== 'number') photo.scale = def.scale;
      if (typeof photo.rot !== 'number') photo.rot = def.rot;
      if (typeof photo.z !== 'number' || !Number.isFinite(photo.z)) photo.z = idx;
    });

    const ordered = normalizePhotoZ(photos);

    ordered.forEach((photo, drawIdx) => {
      const idx = photos.indexOf(photo);
      const url = URL.createObjectURL(photo.blob);
      photoUrls.push(url);

      // Clamp only for display when rendering unmigrated legacy pixel values
      const dispX = Math.max(0.12, Math.min(0.88, photo.x));
      const dispY = Math.max(0.12, Math.min(0.90, photo.y));

      const frame = document.createElement('figure');
      frame.className = 'mj-polaroid is-editable';
      frame.style.setProperty('--px', `${dispX * 100}%`);
      frame.style.setProperty('--py', `${dispY * 100}%`);
      frame.style.setProperty('--pw', `${photo.scale * 100}%`);
      frame.style.setProperty('--tilt', `${photo.rot}deg`);
      frame.style.zIndex = String(drawIdx + 1);

      const tape = document.createElement('span');
      tape.className = 'mj-tape';
      tape.setAttribute('aria-hidden', 'true');

      const img = document.createElement('img');
      img.src = url;
      img.alt = `Attached photo ${idx + 1}`;
      img.draggable = false;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'mj-photo-remove';
      removeBtn.setAttribute('aria-label', `Remove photo ${idx + 1}`);
      removeBtn.textContent = '×';
      removeBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      removeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        dismissKeyboard();
        if (!currentEntry || !isEnabled) return;
        currentEntry.photos = currentEntry.photos.filter((_, i) => i !== idx);
        renderPhotos();
        updateStatus();
        updateActionStates();
        void persistNow();
      });

      // Corner resize grip handle (allows resizing anywhere between 16% and 70% of page width)
      const resizeHandle = document.createElement('button');
      resizeHandle.type = 'button';
      resizeHandle.className = 'mj-photo-resize';
      resizeHandle.setAttribute('aria-label', `Resize photo ${idx + 1}`);
      resizeHandle.textContent = '↘';

      // Drag photo anywhere on the page
      frame.addEventListener('pointerdown', (e) => {
        if (!isEnabled || e.target === removeBtn || e.target === resizeHandle) return;
        e.preventDefault();
        e.stopPropagation();
        // Bring dragged photo to the front and normalize z-order 0..n-1
        const maxZ = photos.reduce((m, p) => Math.max(m, typeof p?.z === 'number' ? p.z : 0), 0);
        photo.z = maxZ + 1;
        const reordered = normalizePhotoZ(photos);
        Array.from(photosWrap.children).forEach((el) => { el.style.zIndex = ''; });
        reordered.forEach((p, zi) => {
          if (p === photo) frame.style.zIndex = String(zi + 1);
        });
        const rect = photosWrap.getBoundingClientRect();
        const startX = e.clientX;
        const startY = e.clientY;
        const origX = photo.x;
        const origY = photo.y;
        frame.classList.add('is-dragging');
        frame.setPointerCapture(e.pointerId);

        const onMove = (me) => {
          const nx = origX + (me.clientX - startX) / Math.max(rect.width, 1);
          const ny = origY + (me.clientY - startY) / Math.max(rect.height, 1);
          photo.x = Math.max(0.12, Math.min(0.88, nx));
          photo.y = Math.max(0.12, Math.min(0.90, ny));
          frame.style.setProperty('--px', `${photo.x * 100}%`);
          frame.style.setProperty('--py', `${photo.y * 100}%`);
        };
        const onUp = (ue) => {
          frame.classList.remove('is-dragging');
          frame.releasePointerCapture?.(ue.pointerId);
          frame.removeEventListener('pointermove', onMove);
          frame.removeEventListener('pointerup', onUp);
          frame.removeEventListener('pointercancel', onUp);
          dismissKeyboard();
          scheduleSave();
        };
        frame.addEventListener('pointermove', onMove);
        frame.addEventListener('pointerup', onUp);
        frame.addEventListener('pointercancel', onUp);
      });

      // Resize photo smoothly from corner grip
      resizeHandle.addEventListener('pointerdown', (e) => {
        if (!isEnabled) return;
        e.preventDefault();
        e.stopPropagation();
        const rect = photosWrap.getBoundingClientRect();
        const startX = e.clientX;
        const origScale = photo.scale;
        frame.classList.add('is-dragging');
        resizeHandle.setPointerCapture(e.pointerId);

        const onMove = (me) => {
          const delta = (me.clientX - startX) / Math.max(rect.width, 1);
          photo.scale = Math.max(0.16, Math.min(0.70, origScale + delta * 1.45));
          frame.style.setProperty('--pw', `${photo.scale * 100}%`);
        };
        const onUp = (ue) => {
          frame.classList.remove('is-dragging');
          resizeHandle.releasePointerCapture?.(ue.pointerId);
          resizeHandle.removeEventListener('pointermove', onMove);
          resizeHandle.removeEventListener('pointerup', onUp);
          resizeHandle.removeEventListener('pointercancel', onUp);
          dismissKeyboard();
          scheduleSave();
        };
        resizeHandle.addEventListener('pointermove', onMove);
        resizeHandle.addEventListener('pointerup', onUp);
        resizeHandle.addEventListener('pointercancel', onUp);
      });

      frame.appendChild(tape);
      frame.appendChild(img);
      frame.appendChild(removeBtn);
      frame.appendChild(resizeHandle);
      photosWrap.appendChild(frame);
    });
  }

  function clearSaveTimer() {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
  }

  async function persistNow() {
    clearSaveTimer();
    if (!currentEntry) return;
    currentEntry.text = textarea.value;
    try {
      if (currentEntry.sealedAt === null) {
        await journal?.saveDraft?.(currentEntry);
        onChange?.(currentEntry);
      } else if (isEditingSealedToday()) {
        await journal?.updateSealedToday?.(currentEntry);
        onChange?.(currentEntry);
      }
    } catch (err) {
      console.warn('[editor] autosave failed', err);
      statusLine.textContent = 'Could not save your note — your draft is still open.';
      statusLine.classList.add('is-warn');
      return false;
    }
    return true;
  }

  function scheduleSave() {
    clearSaveTimer();
    saveTimer = window.setTimeout(() => {
      void persistNow();
    }, AUTOSAVE_MS);
  }

  const MOBILE_PAPER_MQ = '(max-width: 767px), (max-height: 500px) and (hover: none) and (pointer: coarse)';
  function isMobilePaperLayout() {
    return typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia(MOBILE_PAPER_MQ).matches;
  }

  function autoSizeTextarea() {
    if (!isOpen) return;
    if (!isMobilePaperLayout()) {
      if (textarea.style.height) textarea.style.height = '';
      return;
    }
    const savedScroll = stage.scrollTop;
    textarea.style.height = '0px';
    const contentH = textarea.scrollHeight;
    textarea.style.height = '';
    const minH = textareaWrap.clientHeight;
    if (contentH > minH) {
      textarea.style.height = `${contentH}px`;
    }
    if (stage.scrollTop !== savedScroll) {
      stage.scrollTop = savedScroll;
    }
  }

  function handleInput() {
    if (!currentEntry || !isEnabled) return;
    const cap = currentCapacity();
    if (textarea.value.length > cap) {
      textarea.value = textarea.value.slice(0, cap);
    }
    currentEntry.text = textarea.value;
    autoSizeTextarea();
    updateStatus();
    updateActionStates();
    scheduleSave();
  }

  async function handleFileSelected() {
    const files = Array.from(fileInput.files ?? []);
    fileInput.value = '';
    if (!files.length || !currentEntry) return;
    const remaining = MAX_PHOTOS - (currentEntry.photos?.length ?? 0);
    if (remaining <= 0) return;

    pendingPhotoDecode = true;
    updateActionStates();
    try {
      const added = [];
      for (const file of files.slice(0, remaining)) {
        added.push(await processPhotoFile(file));
      }
      if (added.length > 0) {
        currentEntry.photos = [...(currentEntry.photos ?? []), ...added];
        renderPhotos();
        updateStatus();
        await persistNow();
      }
    } catch (err) {
      console.warn('[editor] photo attach failed', err);
      statusLine.textContent = 'Could not attach that photo';
      statusLine.classList.add('is-warn');
    } finally {
      pendingPhotoDecode = false;
      updateActionStates();
    }
  }

  function syncViewport() {
    if (!isOpen) return;
    const vv = window.visualViewport;
    const winH = window.innerHeight || document.documentElement.clientHeight || 0;
    const vvTop = vv ? Math.max(0, vv.offsetTop) : 0;
    const vvH = vv ? vv.height : winH;
    const vvInset = Math.max(0, winH - vvH - vvTop);

    const kbRaw = parseFloat(
      document.documentElement.style.getPropertyValue('--kb-height')
    ) || 0;
    const keyboardInset = Math.max(vvInset, kbRaw);
    const effectiveHeight = Math.max(
      180,
      vv ? Math.min(vvH, winH - keyboardInset) : winH - keyboardInset,
    );
    const isKbOpen =
      keyboardInset > 80 ||
      document.documentElement.classList.contains('is-native-keyboard-open');

    overlay.style.setProperty('--vv-top', `${vvTop}px`);
    overlay.style.setProperty('--vv-bottom', `${keyboardInset}px`);
    overlay.style.setProperty('--vv-height', `${effectiveHeight}px`);
    overlay.classList.toggle('is-keyboard-open', isKbOpen);
    autoSizeTextarea();
    scheduleCaretUpdate(false);
  }

  let tapStart = null;

  function isTextWritingOrButtonTarget(target) {
    if (!(target instanceof Element)) return false;
    return (
      target === textarea ||
      target === textareaWrap ||
      Boolean(target.closest('button, input, textarea, a, label'))
    );
  }

  function handleOverlayPointerDown(e) {
    if (!isOpen) return;
    if (isTextWritingOrButtonTarget(e.target)) {
      tapStart = null;
      return;
    }
    tapStart = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
    };
  }

  function handleOverlayPointerUp(e) {
    if (!isOpen || !tapStart || tapStart.id !== e.pointerId) {
      tapStart = null;
      return;
    }
    const dx = e.clientX - tapStart.x;
    const dy = e.clientY - tapStart.y;
    tapStart = null;
    if (dx * dx + dy * dy > 144) return;
    if (isTextWritingOrButtonTarget(e.target)) return;
    dismissKeyboard();
  }

  function handleOverlayPointerCancel() {
    tapStart = null;
  }

  function handleVisibilityChange() {
    if (document.hidden && isOpen && currentEntry) {
      void persistNow();
    }
  }

  function handleKeydown(e) {
    if (!isOpen) return;
    if (e.key === 'Escape') {
      if (confirmMode !== null) {
        e.preventDefault();
        setConfirmMode(null);
      }
    }
  }

  textarea.addEventListener('input', handleInput);
  fileInput.addEventListener('change', () => { void handleFileSelected(); });
  photoBtn.addEventListener('click', () => {
    if (!isEnabled || pendingPhotoDecode) return;
    dismissKeyboard();
    fileInput.click();
  });
  closeBtn.addEventListener('click', async () => {
    if (!isEnabled) return;
    dismissKeyboard();
    await persistNow();
    onClose?.();
  });
  kbDismissBtn.addEventListener('click', () => {
    dismissKeyboard();
  });
  discardBtn.addEventListener('click', () => {
    if (!isEnabled) return;
    setConfirmMode('discard');
  });
  sealBtn.addEventListener('click', async () => {
    if (!isEnabled || !currentEntry) return;
    if (isEditingSealedToday()) {
      dismissKeyboard();
      await persistNow();
      onSeal?.(currentEntry);
      return;
    }
    setConfirmMode('seal');
  });
  confirmCancelBtn.addEventListener('click', () => {
    setConfirmMode(null);
    textarea.focus();
  });
  confirmOkBtn.addEventListener('click', async () => {
    if (!currentEntry || !isEnabled) return;
    const mode = confirmMode;
    setConfirmMode(null);
    if (mode === 'seal') {
      await persistNow();
      onSeal?.(currentEntry);
    } else if (mode === 'discard') {
      clearSaveTimer();
      const target = currentEntry;
      onDiscard?.(target);
    }
  });

  overlay.addEventListener('pointerdown', handleOverlayPointerDown, { capture: true });
  overlay.addEventListener('pointerup', handleOverlayPointerUp, { capture: true });
  overlay.addEventListener('pointercancel', handleOverlayPointerCancel, { capture: true });
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('keydown', handleKeydown);
  window.addEventListener('resize', syncViewport);
  window.addEventListener('mj:keyboard', syncViewport);
  window.visualViewport?.addEventListener('resize', syncViewport);
  window.visualViewport?.addEventListener('scroll', syncViewport);

  let caretTypingTimer = 0;
  let caretRaf = 0;
  const CARET_MIRROR_PROPS = [
    'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant',
    'lineHeight', 'letterSpacing', 'wordSpacing', 'textIndent', 'textTransform',
    'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
    'boxSizing', 'textAlign', 'tabSize',
  ];

  function updateCaret(resetBlink = false) {
    if (!isOpen || !isEnabled || document.activeElement !== textarea) {
      caretEl.hidden = true;
      return;
    }
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    if (typeof start !== 'number' || typeof end !== 'number' || start !== end) {
      caretEl.hidden = true;
      return;
    }

    const cs = window.getComputedStyle(textarea);
    for (const prop of CARET_MIRROR_PROPS) {
      caretMirror.style[prop] = cs[prop];
    }
    caretMirror.style.width = `${textarea.clientWidth}px`;
    caretMirror.textContent = textarea.value.slice(0, start);

    const probe = document.createElement('span');
    probe.className = 'mj-caret-probe';
    probe.textContent = '\u200b';
    caretMirror.appendChild(probe);

    const lineH = parseFloat(cs.lineHeight) || 32;
    const caretH = Math.round(lineH * 0.62);
    const mirrorRect = caretMirror.getBoundingClientRect();
    const probeRect = probe.getBoundingClientRect();

    const x = (probeRect.left - mirrorRect.left) - textarea.scrollLeft;
    const lineTop = (probeRect.top - mirrorRect.top) - textarea.scrollTop;
    const y = lineTop + (lineH - caretH) * 0.44;

    if (y + caretH < 0 || y > textarea.clientHeight) {
      caretEl.hidden = true;
      return;
    }

    caretEl.style.height = `${caretH}px`;
    caretEl.style.left = `${Math.max(0, x).toFixed(1)}px`;
    caretEl.style.top = `${y.toFixed(1)}px`;
    caretEl.hidden = false;

    // On mobile unified paper scroll, keep the active typing caret above the floating bar + keyboard
    if (resetBlink && isMobilePaperLayout() && overlay.classList.contains('is-keyboard-open')) {
      const taRect = textarea.getBoundingClientRect();
      const stageRect = stage.getBoundingClientRect();
      const kbInset = parseFloat(overlay.style.getPropertyValue('--vv-bottom')) || 0;
      const visibleTop = stageRect.top + 16;
      const visibleBottom = stageRect.bottom - kbInset - 63 - 14;
      const caretAbsTop = taRect.top + y;
      const caretAbsBottom = caretAbsTop + caretH;
      if (caretAbsBottom > visibleBottom) {
        stage.scrollTop += caretAbsBottom - visibleBottom;
      } else if (caretAbsTop < visibleTop) {
        stage.scrollTop -= visibleTop - caretAbsTop;
      }
    }

    if (resetBlink) {
      caretEl.classList.add('is-typing');
      caretEl.classList.remove('is-blinking');
      if (caretTypingTimer) clearTimeout(caretTypingTimer);
      caretTypingTimer = window.setTimeout(() => {
        caretTypingTimer = 0;
        caretEl.classList.remove('is-typing');
        void caretEl.offsetWidth;
        caretEl.classList.add('is-blinking');
      }, 420);
    } else if (!caretEl.classList.contains('is-typing') && !caretEl.classList.contains('is-blinking')) {
      caretEl.classList.add('is-blinking');
    }
  }

  function scheduleCaretUpdate(resetBlink = false) {
    if (caretRaf) cancelAnimationFrame(caretRaf);
    caretRaf = requestAnimationFrame(() => {
      caretRaf = 0;
      updateCaret(resetBlink);
    });
  }

  function handleCaretTyping() { scheduleCaretUpdate(true); }
  function handleCaretMove() { scheduleCaretUpdate(true); }
  function handleCaretFocus() {
    caretEl.classList.remove('is-typing');
    scheduleCaretUpdate(false);
  }
  function handleCaretBlur() {
    if (caretTypingTimer) {
      clearTimeout(caretTypingTimer);
      caretTypingTimer = 0;
    }
    caretEl.classList.remove('is-typing', 'is-blinking');
    caretEl.hidden = true;
  }
  function handleCaretScroll() { scheduleCaretUpdate(false); }
  function handleSelectionChange() {
    if (document.activeElement === textarea) scheduleCaretUpdate(false);
  }

  textarea.addEventListener('input', handleCaretTyping);
  textarea.addEventListener('keydown', handleCaretMove);
  textarea.addEventListener('keyup', handleCaretMove);
  textarea.addEventListener('click', handleCaretMove);
  textarea.addEventListener('focus', handleCaretFocus);
  textarea.addEventListener('blur', handleCaretBlur);
  textarea.addEventListener('scroll', handleCaretScroll, { passive: true });
  document.addEventListener('selectionchange', handleSelectionChange);
  window.addEventListener('resize', handleCaretScroll);

  /** @param {Entry} entry */
  function open(entry) {
    currentEntry = entry
      ? {
          ...entry,
          photos: Array.isArray(entry.photos) ? [...entry.photos] : [],
        }
      : null;
    isOpen = Boolean(currentEntry);
    if (!currentEntry) {
      close();
      return;
    }

    const today = journal?.todayKey?.() ?? '';
    dateEl.textContent = formatDateHeading(currentEntry.dateKey);
    if (today && currentEntry.dateKey < today) {
      olderNoteEl.hidden = false;
      olderNoteEl.textContent = 'Unfinished note from earlier';
    } else if (today && currentEntry.sealedAt !== null && currentEntry.dateKey === today) {
      olderNoteEl.hidden = false;
      olderNoteEl.textContent = 'Editing today\'s note';
    } else {
      olderNoteEl.hidden = true;
    }

    textarea.value = currentEntry.text ?? '';
    textarea.style.color = '';
    textarea.style.webkitTextFillColor = '';
    textarea.style.height = '';
    photosWrap.style.visibility = '';
    statusLine.style.visibility = '';
    stage.scrollTop = 0;
    setConfirmMode(null);
    renderPhotos();
    updateStatus();
    updateActionStates();

    overlay.hidden = false;
    overlay.style.opacity = '1';
    overlay.style.pointerEvents = isEnabled ? 'auto' : 'none';
    stage.scrollTop = 0;
    syncViewport();

    requestAnimationFrame(() => {
      if (isOpen && isEnabled) {
        textarea.focus({ preventScroll: true });
        scheduleCaretUpdate(false);
      }
    });
  }

  function close({ skipPersist = false } = {}) {
    if (!skipPersist && currentEntry && isOpen && (currentEntry.sealedAt === null || isEditingSealedToday())) {
      void persistNow();
    }
    clearSaveTimer();
    isOpen = false;
    tapStart = null;
    dismissKeyboard();
    handleCaretBlur();
    setConfirmMode(null);
    if (skipPersist) {
      currentEntry = null;
      textarea.value = '';
      photosWrap.innerHTML = '';
      photosWrap.dataset.count = '0';
      pageEl.dataset.photos = '0';
      statusLine.textContent = '';
      statusLine.classList.remove('is-warn');
    }
    textarea.style.color = '';
    textarea.style.webkitTextFillColor = '';
    textarea.style.height = '';
    photosWrap.style.visibility = '';
    statusLine.style.visibility = '';
    stage.scrollTop = 0;
    overlay.hidden = true;
    overlay.style.opacity = '0';
    overlay.style.pointerEvents = 'none';
    overlay.style.removeProperty('--vv-top');
    overlay.style.removeProperty('--vv-bottom');
    overlay.style.removeProperty('--vv-height');
    overlay.classList.remove('is-keyboard-open');
    revokePhotoUrls();
  }

  function getEntry() {
    if (!currentEntry) return null;
    return {
      ...currentEntry,
      text: textarea.value,
      photos: [...(currentEntry.photos ?? [])],
    };
  }

  /** @param {boolean} enabled */
  function setEnabled(enabled) {
    isEnabled = Boolean(enabled);
    overlay.style.pointerEvents = isOpen && isEnabled ? 'auto' : 'none';
    updateActionStates();
  }

  /** @param {number} value */
  function setOpacity(value) {
    const v = Math.max(0, Math.min(1, Number(value) || 0));
    overlay.style.opacity = String(v);
    overlay.style.pointerEvents = v > 0.01 && isEnabled && isOpen ? 'auto' : 'none';
  }

  function getPageRect() {
    return pageEl.getBoundingClientRect();
  }

  function getContentElements() {
    return { pageEl, textarea, photosWrap };
  }

  /** Hide written text & attached photos while keeping the intact ruled cream paper visible. */
  function hideContentForDisintegrate() {
    handleCaretBlur();
    textarea.style.color = 'transparent';
    textarea.style.webkitTextFillColor = 'transparent';
    photosWrap.style.visibility = 'hidden';
    statusLine.style.visibility = 'hidden';
  }

  function dispose() {
    clearSaveTimer();
    if (caretRaf) cancelAnimationFrame(caretRaf);
    if (caretTypingTimer) clearTimeout(caretTypingTimer);
    textarea.removeEventListener('input', handleCaretTyping);
    textarea.removeEventListener('keydown', handleCaretMove);
    textarea.removeEventListener('keyup', handleCaretMove);
    textarea.removeEventListener('click', handleCaretMove);
    textarea.removeEventListener('focus', handleCaretFocus);
    textarea.removeEventListener('blur', handleCaretBlur);
    textarea.removeEventListener('scroll', handleCaretScroll);
    document.removeEventListener('selectionchange', handleSelectionChange);
    window.removeEventListener('resize', handleCaretScroll);
    revokePhotoUrls();
    overlay.removeEventListener('pointerdown', handleOverlayPointerDown, { capture: true });
    overlay.removeEventListener('pointerup', handleOverlayPointerUp, { capture: true });
    overlay.removeEventListener('pointercancel', handleOverlayPointerCancel, { capture: true });
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('keydown', handleKeydown);
    window.removeEventListener('resize', syncViewport);
    window.removeEventListener('mj:keyboard', syncViewport);
    window.visualViewport?.removeEventListener('resize', syncViewport);
    window.visualViewport?.removeEventListener('scroll', syncViewport);
    overlay.remove();
  }

  return {
    open,
    close,
    getEntry,
    setEnabled,
    setOpacity,
    getPageRect,
    getContentElements,
    hideContentForDisintegrate,
    dispose,
  };
}

/**
 * Standalone module demo for ?module=journal.
 * @param {{ root: HTMLElement, journal: any }} ctx
 */
export async function demo(ctx) {
  const { createHud } = await import('./hud.js');
  const { createReader } = await import('./reader.js');
  const { createSound } = await import('./sound.js');
  const sound = createSound();

  const hud = createHud({
    root: ctx.root,
    onPick: async () => {
      const picked = await ctx.journal.pickRandom();
      if (!picked) {
        hud.toast('The jar is empty');
        return;
      }
      sound.play('paper_fold');
      reader.open(picked);
      hud.setState('READING', { sealedCount: await ctx.journal.countSealed() });
    },
    onWrite: async () => {
      const draft = await ctx.journal.getActiveDraft();
      editor.open(draft);
      hud.setState('WRITING', { sealedCount: await ctx.journal.countSealed() });
    },
    onMute: (m) => {
      sound.setMuted(m);
      hud.toast(m ? 'Sound muted' : 'Sound on');
    },
    onExport: async () => {
      await ctx.journal.downloadBackup();
      hud.toast('Backup saved');
    },
    onImport: async (file) => {
      const res = await ctx.journal.importBackupFile(file);
      hud.toast(`Restored ${res.importedCount} notes`);
      await syncHud();
    },
  });

  const editor = createEditor({
    root: ctx.root,
    journal: ctx.journal,
    onSeal: async (entry) => {
      await ctx.journal.saveDraft(entry);
      await ctx.journal.seal(entry.id);
      sound.play('paper_fold');
      editor.close();
      hud.toast('Folded into the jar');
      await syncHud();
    },
    onDiscard: async (entry) => {
      await ctx.journal.discard(entry.id);
      editor.close({ skipPersist: true });
      hud.toast('Draft discarded');
      await syncHud();
    },
    onClose: async () => {
      editor.close();
      await syncHud();
    },
  });

  const reader = createReader({
    root: ctx.root,
    onReturn: async () => {
      sound.play('paper_settle');
      reader.close();
      await syncHud();
    },
  });

  async function syncHud() {
    const [sealedCount, hasSealedToday, storedDraft] = await Promise.all([
      ctx.journal.countSealed(),
      ctx.journal.hasSealedToday(),
      ctx.journal.getStoredDraft(),
    ]);
    hud.setState('IDLE', {
      sealedCount,
      hasSealedToday,
      hasActiveDraft: Boolean(storedDraft),
      muted: sound.isMuted(),
    });
  }

  await syncHud();
  return {
    dispose() {
      editor.dispose();
      reader.dispose();
      hud.dispose();
    },
  };
}
