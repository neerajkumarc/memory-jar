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
const MAX_PHOTO_EDGE = 1600;
const JPEG_QUALITY = 0.85;
const AUTOSAVE_MS = 500;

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

  const textarea = document.createElement('textarea');
  textarea.className = 'mj-editor-textarea';
  textarea.setAttribute('aria-label', 'Note text');
  textarea.placeholder = 'Write a few quiet lines about today…';
  textarea.spellcheck = true;
  textarea.autocapitalize = 'sentences';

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
  pageEl.appendChild(textarea);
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
  closeBtn.className = 'mj-btn mj-btn-ghost';
  closeBtn.textContent = 'Close';

  const discardBtn = document.createElement('button');
  discardBtn.type = 'button';
  discardBtn.className = 'mj-btn mj-btn-ghost';
  discardBtn.textContent = 'Discard';

  const photoBtn = document.createElement('button');
  photoBtn.type = 'button';
  photoBtn.className = 'mj-btn mj-btn-secondary';
  photoBtn.textContent = 'Add photo';

  const sealBtn = document.createElement('button');
  sealBtn.type = 'button';
  sealBtn.className = 'mj-btn mj-btn-primary';
  sealBtn.textContent = 'Fold it away';

  defaultActions.appendChild(closeBtn);
  defaultActions.appendChild(discardBtn);
  defaultActions.appendChild(photoBtn);
  defaultActions.appendChild(sealBtn);

  // Quiet inline confirmation row
  const confirmRow = document.createElement('div');
  confirmRow.className = 'mj-actions-group mj-confirm-row';
  confirmRow.hidden = true;

  const confirmText = document.createElement('span');
  confirmText.className = 'mj-confirm-text';

  const confirmCancelBtn = document.createElement('button');
  confirmCancelBtn.type = 'button';
  confirmCancelBtn.className = 'mj-btn mj-btn-ghost';
  confirmCancelBtn.textContent = 'Keep writing';

  const confirmOkBtn = document.createElement('button');
  confirmOkBtn.type = 'button';
  confirmOkBtn.className = 'mj-btn mj-btn-primary';

  confirmRow.appendChild(confirmText);
  confirmRow.appendChild(confirmCancelBtn);
  confirmRow.appendChild(confirmOkBtn);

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
    discardBtn.hidden = editingToday;
    discardBtn.disabled = disabled || editingToday;
    photoBtn.disabled = disabled || photoCount >= MAX_PHOTOS;
    photoBtn.textContent = photoCount > 0 ? `Photo (${photoCount}/${MAX_PHOTOS})` : 'Add photo';
    sealBtn.textContent = editingToday ? 'Save note' : 'Fold it away';
    sealBtn.disabled = disabled || !hasContent;
    confirmCancelBtn.disabled = disabled;
    confirmOkBtn.disabled = disabled;
  }

  function setConfirmMode(mode) {
    confirmMode = mode;
    if (mode === 'seal') {
      defaultActions.hidden = true;
      confirmRow.hidden = false;
      confirmText.textContent = 'Fold it away?';
      confirmOkBtn.textContent = 'Yes, fold it';
      confirmOkBtn.className = 'mj-btn mj-btn-primary';
      confirmOkBtn.focus();
    } else if (mode === 'discard') {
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
        const rect = pageEl.getBoundingClientRect();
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
        const rect = pageEl.getBoundingClientRect();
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

  function handleInput() {
    if (!currentEntry || !isEnabled) return;
    const cap = currentCapacity();
    if (textarea.value.length > cap) {
      textarea.value = textarea.value.slice(0, cap);
    }
    currentEntry.text = textarea.value;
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
    if (!vv) {
      overlay.style.removeProperty('--vv-top');
      overlay.style.removeProperty('--vv-bottom');
      overlay.style.removeProperty('--vv-height');
      overlay.classList.remove('is-keyboard-open');
      return;
    }
    const keyboardInset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    overlay.style.setProperty('--vv-top', `${Math.max(0, vv.offsetTop)}px`);
    overlay.style.setProperty('--vv-bottom', `${keyboardInset}px`);
    overlay.style.setProperty('--vv-height', `${vv.height}px`);
    overlay.classList.toggle('is-keyboard-open', keyboardInset > 80);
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
    fileInput.click();
  });
  closeBtn.addEventListener('click', async () => {
    if (!isEnabled) return;
    await persistNow();
    onClose?.();
  });
  discardBtn.addEventListener('click', () => {
    if (!isEnabled) return;
    setConfirmMode('discard');
  });
  sealBtn.addEventListener('click', async () => {
    if (!isEnabled || !currentEntry) return;
    if (isEditingSealedToday()) {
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

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('keydown', handleKeydown);
  window.visualViewport?.addEventListener('resize', syncViewport);
  window.visualViewport?.addEventListener('scroll', syncViewport);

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
    setConfirmMode(null);
    renderPhotos();
    updateStatus();
    updateActionStates();

    overlay.hidden = false;
    overlay.style.opacity = '1';
    overlay.style.pointerEvents = isEnabled ? 'auto' : 'none';
    syncViewport();

    requestAnimationFrame(() => {
      if (isOpen && isEnabled) textarea.focus({ preventScroll: true });
    });
  }

  function close() {
    if (currentEntry && isOpen && (currentEntry.sealedAt === null || isEditingSealedToday())) {
      void persistNow();
    }
    clearSaveTimer();
    isOpen = false;
    setConfirmMode(null);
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

  function dispose() {
    clearSaveTimer();
    revokePhotoUrls();
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('keydown', handleKeydown);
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
      editor.close();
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
