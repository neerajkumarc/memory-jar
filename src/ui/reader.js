import { formatDateHeading } from './editor.js';

/** @typedef {import('../core/contracts.js').Entry} Entry */

const PHOTO_TILTS = [-2.4, 1.8, -1.2];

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
 * @param {{ root: HTMLElement, journal?: any, onReturn?: (entry: Entry|null) => void, onEdit?: (entry: Entry) => void }} opts
 */
export function createReader({ root, journal, onReturn, onEdit }) {
  /** @type {Entry | null} */
  let currentEntry = null;
  let isOpen = false;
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

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'mj-btn mj-btn-secondary';
  editBtn.textContent = 'Edit';
  editBtn.hidden = true;

  const returnBtn = document.createElement('button');
  returnBtn.type = 'button';
  returnBtn.className = 'mj-btn mj-btn-primary';
  returnBtn.textContent = 'Put it back';

  actionsGroup.appendChild(editBtn);
  actionsGroup.appendChild(returnBtn);
  actionsBar.appendChild(actionsGroup);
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

  editBtn.addEventListener('click', () => {
    if (currentEntry) onEdit?.(currentEntry);
  });

  returnBtn.addEventListener('click', () => {
    onReturn?.(currentEntry);
  });

  /** @param {Entry} entry */
  function open(entry) {
    currentEntry = entry ?? null;
    if (!currentEntry) {
      close();
      return;
    }
    isOpen = true;
    const today = journal?.todayKey?.() ?? '';
    editBtn.hidden = !(onEdit && today && currentEntry.dateKey === today);
    dateEl.textContent = formatDateHeading(currentEntry.dateKey);
    textEl.textContent = currentEntry.text ?? '';
    renderPhotos(currentEntry.photos);

    overlay.hidden = false;
    overlay.style.opacity = '1';
    overlay.style.pointerEvents = 'auto';
  }

  function close() {
    isOpen = false;
    overlay.hidden = true;
    overlay.style.opacity = '0';
    overlay.style.pointerEvents = 'none';
    revokePhotoUrls();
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
    revokePhotoUrls();
    overlay.remove();
  }

  return {
    open,
    close,
    setOpacity,
    getPageRect,
    dispose,
  };
}
