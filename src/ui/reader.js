import { formatDateHeading } from './editor.js';

/** @typedef {import('../core/contracts.js').Entry} Entry */

const PHOTO_TILTS = [-2.4, 1.8, -1.2];

const ICON_TRASH = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`;
const ICON_EDIT = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>`;
const ICON_PUT_BACK = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/><path d="M3 8l7.9 5.3a2 2 0 0 0 2.2 0L21 8"/></svg>`;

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

/**
 * Create the read-only ruled-paper note reader overlay with real selectable text.
 * @param {{
 *   root: HTMLElement,
 *   journal?: any,
 *   onReturn?: (entry: Entry|null) => void,
 *   onEdit?: (entry: Entry) => void,
 *   onForget?: (entry: Entry) => void,
 * }} opts
 */
export function createReader({ root, journal, onReturn, onEdit, onForget }) {
  /** @type {Entry | null} */
  let currentEntry = null;
  let isOpen = false;
  let confirmForget = false;
  /** @type {string[]} */
  let photoUrls = [];

  const overlay = document.createElement('div');
  overlay.className = 'mj-overlay mj-reader-overlay';
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Read a saved note');

  const stage = document.createElement('div');
  stage.className = 'mj-page-stage';

  const pageEl = document.createElement('article');
  pageEl.className = 'mj-page mj-reader-page';

  const headerEl = document.createElement('header');
  headerEl.className = 'mj-page-header';

  const dateEl = document.createElement('div');
  dateEl.className = 'mj-page-date';
  headerEl.appendChild(dateEl);

  const textEl = document.createElement('div');
  textEl.className = 'mj-reader-text';

  const photosWrap = document.createElement('div');
  photosWrap.className = 'mj-photos-layer';

  pageEl.appendChild(headerEl);
  pageEl.appendChild(textEl);
  pageEl.appendChild(photosWrap);

  const actionsBar = document.createElement('div');
  actionsBar.className = 'mj-actions-bar';

  const actionsGroup = document.createElement('div');
  actionsGroup.className = 'mj-actions-group';

  const forgetBtn = document.createElement('button');
  forgetBtn.type = 'button';
  forgetBtn.className = 'mj-btn mj-btn-ghost mj-btn-icon-label mj-btn-forget';
  forgetBtn.setAttribute('aria-label', 'Forget');
  forgetBtn.innerHTML = `<span class="mj-btn-ico">${ICON_TRASH}</span><span class="mj-btn-label">Forget</span>`;
  forgetBtn.hidden = !onForget;

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'mj-btn mj-btn-secondary mj-btn-icon-label';
  editBtn.innerHTML = `<span class="mj-btn-ico">${ICON_EDIT}</span><span class="mj-btn-label">Edit</span>`;
  editBtn.hidden = true;

  const returnBtn = document.createElement('button');
  returnBtn.type = 'button';
  returnBtn.className = 'mj-btn mj-btn-primary mj-btn-icon-label mj-btn-seal';
  returnBtn.innerHTML = `<span class="mj-btn-ico">${ICON_PUT_BACK}</span><span class="mj-btn-label">Put it back</span>`;

  actionsGroup.appendChild(forgetBtn);
  actionsGroup.appendChild(editBtn);
  actionsGroup.appendChild(returnBtn);

  // Quiet inline confirmation row before permanently forgetting a memory
  const confirmRow = document.createElement('div');
  confirmRow.className = 'mj-actions-group mj-confirm-row mj-forget-confirm';
  confirmRow.hidden = true;

  const confirmText = document.createElement('span');
  confirmText.className = 'mj-confirm-text';
  confirmText.textContent = "Forget this memory? This can't be undone.";

  const confirmBtns = document.createElement('div');
  confirmBtns.className = 'mj-confirm-btns';

  const keepBtn = document.createElement('button');
  keepBtn.type = 'button';
  keepBtn.className = 'mj-btn mj-btn-ghost';
  keepBtn.textContent = 'Keep it';

  const confirmForgetBtn = document.createElement('button');
  confirmForgetBtn.type = 'button';
  confirmForgetBtn.className = 'mj-btn mj-btn-danger';
  confirmForgetBtn.textContent = 'Forget it';

  confirmBtns.appendChild(keepBtn);
  confirmBtns.appendChild(confirmForgetBtn);
  confirmRow.appendChild(confirmText);
  confirmRow.appendChild(confirmBtns);

  actionsBar.appendChild(actionsGroup);
  actionsBar.appendChild(confirmRow);
  stage.appendChild(pageEl);
  stage.appendChild(actionsBar);
  overlay.appendChild(stage);
  root.appendChild(overlay);

  function setConfirmForget(open) {
    confirmForget = Boolean(open);
    actionsGroup.hidden = confirmForget;
    confirmRow.hidden = !confirmForget;
    if (confirmForget) {
      keepBtn.focus();
    }
  }

  function revokePhotoUrls() {
    for (const url of photoUrls) {
      URL.revokeObjectURL(url);
    }
    photoUrls = [];
  }

  function renderPhotos(photos) {
    revokePhotoUrls();
    photosWrap.innerHTML = '';
    const list = Array.isArray(photos) ? photos : [];
    photosWrap.dataset.count = String(list.length);
    pageEl.dataset.photos = String(list.length);

    const ordered = list
      .map((photo, origIdx) => ({ photo, origIdx, z: typeof photo?.z === 'number' && Number.isFinite(photo.z) ? photo.z : origIdx }))
      .sort((a, b) => (a.z - b.z) || (a.origIdx - b.origIdx));

    ordered.forEach(({ photo, origIdx, z }, drawIdx) => {
      if (!photo?.blob) return;
      const def = defaultPhotoPlacement(origIdx, list.length);
      const rawX = typeof photo.x === 'number' ? photo.x : def.x;
      const rawY = typeof photo.y === 'number' ? photo.y : def.y;
      // Clamp for display only without mutating stored record
      const px = Math.max(0.12, Math.min(0.88, rawX));
      const py = Math.max(0.12, Math.min(0.90, rawY));
      const pw = typeof photo.scale === 'number' ? photo.scale : def.scale;
      const rot = typeof photo.rot === 'number' ? photo.rot : def.rot;

      const url = URL.createObjectURL(photo.blob);
      photoUrls.push(url);

      const frame = document.createElement('figure');
      frame.className = 'mj-polaroid';
      frame.style.setProperty('--px', `${px * 100}%`);
      frame.style.setProperty('--py', `${py * 100}%`);
      frame.style.setProperty('--pw', `${pw * 100}%`);
      frame.style.setProperty('--tilt', `${rot}deg`);
      frame.style.zIndex = String(drawIdx + 1);

      const tape = document.createElement('span');
      tape.className = 'mj-tape';
      tape.setAttribute('aria-hidden', 'true');

      const img = document.createElement('img');
      img.src = url;
      img.alt = `Note photo ${origIdx + 1}`;
      img.draggable = false;

      frame.appendChild(tape);
      frame.appendChild(img);
      photosWrap.appendChild(frame);
    });
  }

  forgetBtn.addEventListener('click', () => {
    if (!currentEntry || !onForget) return;
    setConfirmForget(true);
  });

  keepBtn.addEventListener('click', () => {
    setConfirmForget(false);
    forgetBtn.focus();
  });

  confirmForgetBtn.addEventListener('click', () => {
    if (!currentEntry || !onForget) return;
    setConfirmForget(false);
    onForget(currentEntry);
  });

  editBtn.addEventListener('click', () => {
    if (currentEntry) onEdit?.(currentEntry);
  });

  returnBtn.addEventListener('click', () => {
    onReturn?.(currentEntry);
  });

  function onKeydown(e) {
    if (!isOpen) return;
    if (e.key === 'Escape' && confirmForget) {
      e.preventDefault();
      e.stopPropagation();
      setConfirmForget(false);
      forgetBtn.focus();
    }
  }
  document.addEventListener('keydown', onKeydown, true);

  /** @param {Entry} entry */
  function open(entry) {
    currentEntry = entry ?? null;
    if (!currentEntry) {
      close();
      return;
    }
    isOpen = true;
    setConfirmForget(false);
    pageEl.style.visibility = '';
    actionsBar.style.transition = '';
    actionsBar.style.opacity = '';
    actionsBar.style.pointerEvents = '';
    overlay.style.transition = '';
    overlay.style.background = '';
    overlay.style.backdropFilter = '';
    overlay.style.webkitBackdropFilter = '';
    const today = journal?.todayKey?.() ?? '';
    editBtn.hidden = !(onEdit && today && currentEntry.dateKey === today);
    forgetBtn.hidden = !onForget;
    dateEl.textContent = formatDateHeading(currentEntry.dateKey);
    textEl.textContent = currentEntry.text ?? '';
    renderPhotos(currentEntry.photos);

    overlay.hidden = false;
    overlay.style.opacity = '1';
    overlay.style.pointerEvents = 'auto';
  }

  function close() {
    isOpen = false;
    setConfirmForget(false);
    pageEl.style.visibility = '';
    actionsBar.style.transition = '';
    actionsBar.style.opacity = '';
    actionsBar.style.pointerEvents = '';
    overlay.style.transition = '';
    overlay.style.background = '';
    overlay.style.backdropFilter = '';
    overlay.style.webkitBackdropFilter = '';
    overlay.hidden = true;
    overlay.style.opacity = '0';
    overlay.style.pointerEvents = 'none';
    revokePhotoUrls();
  }

  /** Hide DOM page & fade chrome cleanly so the particle canvas takes over seamlessly. */
  function beginDisintegrate() {
    pageEl.style.visibility = 'hidden';
    actionsBar.style.transition = 'opacity 220ms ease';
    actionsBar.style.opacity = '0';
    actionsBar.style.pointerEvents = 'none';
    overlay.style.transition = 'background 420ms ease, opacity 420ms ease';
    overlay.style.background = 'transparent';
    overlay.style.backdropFilter = 'none';
    overlay.style.webkitBackdropFilter = 'none';
    overlay.style.pointerEvents = 'none';
  }

  /** @param {number} value */
  function setOpacity(value) {
    const v = Math.max(0, Math.min(1, Number(value) || 0));
    overlay.style.opacity = String(v);
    overlay.style.pointerEvents = v > 0.01 && isOpen ? 'auto' : 'none';
  }

  function getPageRect() {
    return pageEl.getBoundingClientRect();
  }

  function dispose() {
    document.removeEventListener('keydown', onKeydown, true);
    revokePhotoUrls();
    overlay.remove();
  }

  return {
    open,
    close,
    beginDisintegrate,
    setOpacity,
    getPageRect,
    dispose,
  };
}
