import {
  LAMP_PRESETS,
  PLANT_PRESETS,
  ROOM_DEFAULTS,
  WINDOW_PRESETS,
  normalizeRoomSettings,
} from '../core/roomPresets.js';
import {
  getRequirementLabel,
  getUnlockHint,
  isUnlocked,
} from '../core/unlocks.js';

const ICON_CLOSE = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
const ICON_CHECK = `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;
const ICON_LOCK = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`;

const TABS = [
  { id: 'window', label: 'Window' },
  { id: 'lamp', label: 'Lamp' },
  { id: 'plant', label: 'Plant' },
];

/**
 * Derive thumbnail URL from a preset's full-res image path.
 * e.g. /assets/env/outdoor_golden_hour.jpg -> /assets/env/thumbs/outdoor_golden_hour.jpg
 * @param {string} imagePath
 */
function thumbForImage(imagePath) {
  if (!imagePath || typeof imagePath !== 'string') return '';
  const idx = imagePath.lastIndexOf('/');
  if (idx === -1) return imagePath;
  return `${imagePath.slice(0, idx)}/thumbs${imagePath.slice(idx)}`;
}

/**
 * Build a full-bleed rounded image-only card shared across Window, Lamp & Plant grids.
 * @param {{
 *   category: string,
 *   id: string,
 *   label: string,
 *   title?: string,
 *   src: string,
 *   fallbackSrc?: string,
 *   placeholderBg?: string,
 *   onClick: () => void,
 * }} opts
 */
function createImageCard({ category, id, label, title, src, fallbackSrc, placeholderBg, onClick }) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'mj-cust-photo-card';
  card.dataset.presetId = id;
  card.dataset.category = category;
  card.setAttribute('aria-label', label);
  card.setAttribute('aria-pressed', 'false');
  card.title = title || label;
  if (placeholderBg) card.style.background = placeholderBg;

  const img = document.createElement('img');
  img.src = src;
  img.alt = '';
  img.loading = 'eager';
  img.decoding = 'async';
  img.addEventListener('error', () => {
    if (fallbackSrc && img.dataset.fallbackApplied !== '1') {
      img.dataset.fallbackApplied = '1';
      img.src = fallbackSrc;
      return;
    }
    img.hidden = true;
  });

  const badge = document.createElement('span');
  badge.className = 'mj-cust-check';
  badge.setAttribute('aria-hidden', 'true');
  badge.innerHTML = ICON_CHECK;

  const lockIcon = document.createElement('span');
  lockIcon.className = 'mj-cust-lock-icon';
  lockIcon.setAttribute('aria-hidden', 'true');
  lockIcon.innerHTML = ICON_LOCK;
  lockIcon.hidden = true;

  const lockPill = document.createElement('span');
  lockPill.className = 'mj-cust-lock-pill';
  lockPill.setAttribute('aria-hidden', 'true');
  lockPill.hidden = true;

  card.appendChild(img);
  card.appendChild(badge);
  card.appendChild(lockIcon);
  card.appendChild(lockPill);
  card.addEventListener('click', onClick);
  return card;
}

/**
 * Create the frosted-glass room customization panel (right popover on desktop, fixed-height bottom sheet on phone).
 * @param {{
 *   root: HTMLElement,
 *   unlockState?: any,
 *   onSelectWindow?: (id: string) => void,
 *   onSelectLamp?: (id: string) => void,
 *   onSelectPlant?: (id: string) => void,
 *   onLockedSelect?: (category: 'window' | 'lamp' | 'plant', preset: any) => void,
 *   onOpenChange?: (open: boolean) => void,
 * }} opts
 */
export function createCustomizePanel({
  root,
  unlockState: initialUnlockState = null,
  onSelectWindow,
  onSelectLamp,
  onSelectPlant,
  onLockedSelect,
  onOpenChange,
}) {
  let isOpen = false;
  let activeTab = 'window';
  let current = normalizeRoomSettings(ROOM_DEFAULTS);
  let unlockState = initialUnlockState;

  /** @type {Map<string, HTMLButtonElement>} */
  const windowButtons = new Map();
  /** @type {Map<string, HTMLButtonElement>} */
  const lampButtons = new Map();
  /** @type {Map<string, HTMLButtonElement>} */
  const plantButtons = new Map();

  const backdrop = document.createElement('div');
  backdrop.className = 'mj-customize-backdrop';
  backdrop.hidden = true;

  const panel = document.createElement('div');
  panel.className = 'mj-customize';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'false');
  panel.setAttribute('aria-label', 'Room');
  panel.hidden = true;

  const handle = document.createElement('div');
  handle.className = 'mj-customize-handle';
  handle.setAttribute('aria-hidden', 'true');

  // Header
  const header = document.createElement('div');
  header.className = 'mj-customize-header';

  const titles = document.createElement('div');
  titles.className = 'mj-customize-titles';

  const heading = document.createElement('h2');
  heading.className = 'mj-customize-title';
  heading.textContent = 'Room';

  const subtitle = document.createElement('p');
  subtitle.className = 'mj-customize-subtitle';
  subtitle.textContent = 'Window, lamp & plant';

  titles.appendChild(heading);
  titles.appendChild(subtitle);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'mj-customize-close';
  closeBtn.setAttribute('aria-label', 'Close customize room');
  closeBtn.innerHTML = ICON_CLOSE;

  header.appendChild(titles);
  header.appendChild(closeBtn);

  // 3-tab selector with sliding active pill
  const tabBar = document.createElement('div');
  tabBar.className = 'mj-customize-tabs';
  tabBar.setAttribute('role', 'tablist');
  tabBar.setAttribute('aria-label', 'Room categories');
  tabBar.style.setProperty('--tab-index', '0');

  const tabIndicator = document.createElement('div');
  tabIndicator.className = 'mj-customize-tab-pill';
  tabIndicator.setAttribute('aria-hidden', 'true');
  tabBar.appendChild(tabIndicator);

  /** @type {Map<string, HTMLButtonElement>} */
  const tabButtons = new Map();
  /** @type {Map<string, HTMLElement>} */
  const tabPanels = new Map();

  for (let i = 0; i < TABS.length; i++) {
    const tab = TABS[i];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mj-customize-tab';
    btn.id = `mj-cust-tab-${tab.id}`;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-controls', `mj-cust-panel-${tab.id}`);
    btn.setAttribute('aria-selected', String(tab.id === activeTab));
    btn.tabIndex = tab.id === activeTab ? 0 : -1;
    btn.textContent = tab.label;

    btn.addEventListener('click', () => setActiveTab(tab.id));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        const next = TABS[(i + 1) % TABS.length].id;
        setActiveTab(next);
        tabButtons.get(next)?.focus();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = TABS[(i - 1 + TABS.length) % TABS.length].id;
        setActiveTab(prev);
        tabButtons.get(prev)?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        setActiveTab(TABS[0].id);
        tabButtons.get(TABS[0].id)?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        const last = TABS[TABS.length - 1].id;
        setActiveTab(last);
        tabButtons.get(last)?.focus();
      }
    });

    tabButtons.set(tab.id, btn);
    tabBar.appendChild(btn);
  }

  // Body holding the 3 uniform image-only 2-column grids
  const body = document.createElement('div');
  body.className = 'mj-customize-body';

  // --- Window panel (6 real photo thumbnails) ---
  const windowPanel = document.createElement('div');
  windowPanel.className = 'mj-customize-panel mj-customize-grid';
  windowPanel.id = 'mj-cust-panel-window';
  windowPanel.setAttribute('role', 'tabpanel');
  windowPanel.setAttribute('aria-labelledby', 'mj-cust-tab-window');

  for (const preset of WINDOW_PRESETS) {
    const card = createImageCard({
      category: 'window',
      id: preset.id,
      label: preset.label,
      title: preset.ambientMood || preset.label,
      src: thumbForImage(preset.image),
      fallbackSrc: preset.image,
      placeholderBg: `linear-gradient(180deg, ${preset.skyStops[0]}, ${preset.skyStops[1]}, ${preset.skyStops[2]})`,
      onClick: () => {
        if (!isUnlocked('window', preset.id, unlockState)) {
          onLockedSelect?.('window', preset);
          return;
        }
        current = { ...current, windowTheme: preset.id };
        syncSelections();
        onSelectWindow?.(preset.id);
      },
    });
    windowButtons.set(preset.id, card);
    windowPanel.appendChild(card);
  }

  // --- Lamp panel (4 real 3D room thumbnails) ---
  const lampPanel = document.createElement('div');
  lampPanel.className = 'mj-customize-panel mj-customize-grid';
  lampPanel.id = 'mj-cust-panel-lamp';
  lampPanel.setAttribute('role', 'tabpanel');
  lampPanel.setAttribute('aria-labelledby', 'mj-cust-tab-lamp');
  lampPanel.hidden = true;

  for (const preset of LAMP_PRESETS) {
    const card = createImageCard({
      category: 'lamp',
      id: preset.id,
      label: preset.label,
      title: preset.label,
      src: `/assets/env/thumbs/lamp_${preset.id}.jpg`,
      placeholderBg: '#ece4d7',
      onClick: () => {
        if (!isUnlocked('lamp', preset.id, unlockState)) {
          onLockedSelect?.('lamp', preset);
          return;
        }
        current = { ...current, lampStyle: preset.id };
        syncSelections();
        onSelectLamp?.(preset.id);
      },
    });
    lampButtons.set(preset.id, card);
    lampPanel.appendChild(card);
  }

  // --- Plant panel (3 real 3D room thumbnails) ---
  const plantPanel = document.createElement('div');
  plantPanel.className = 'mj-customize-panel mj-customize-grid';
  plantPanel.id = 'mj-cust-panel-plant';
  plantPanel.setAttribute('role', 'tabpanel');
  plantPanel.setAttribute('aria-labelledby', 'mj-cust-tab-plant');
  plantPanel.hidden = true;

  for (const preset of PLANT_PRESETS) {
    const card = createImageCard({
      category: 'plant',
      id: preset.id,
      label: preset.label,
      title: preset.label,
      src: `/assets/env/thumbs/plant_${preset.id}.jpg`,
      placeholderBg: '#e8ebe3',
      onClick: () => {
        if (!isUnlocked('plant', preset.id, unlockState)) {
          onLockedSelect?.('plant', preset);
          return;
        }
        current = { ...current, plantStyle: preset.id };
        syncSelections();
        onSelectPlant?.(preset.id);
      },
    });
    plantButtons.set(preset.id, card);
    plantPanel.appendChild(card);
  }

  tabPanels.set('window', windowPanel);
  tabPanels.set('lamp', lampPanel);
  tabPanels.set('plant', plantPanel);

  body.appendChild(windowPanel);
  body.appendChild(lampPanel);
  body.appendChild(plantPanel);

  panel.appendChild(handle);
  panel.appendChild(header);
  panel.appendChild(tabBar);
  panel.appendChild(body);

  root.appendChild(backdrop);
  root.appendChild(panel);

  function setActiveTab(tabId) {
    const idx = TABS.findIndex((t) => t.id === tabId);
    if (idx === -1) return;
    activeTab = tabId;
    tabBar.style.setProperty('--tab-index', String(idx));
    for (const [id, btn] of tabButtons) {
      const active = id === tabId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
      btn.tabIndex = active ? 0 : -1;
    }
    for (const [id, el] of tabPanels) {
      el.hidden = id !== tabId;
    }
    body.scrollTop = 0;
  }

  function applyCardState(category, preset, btn, selected) {
    const locked = !isUnlocked(category, preset.id, unlockState);
    btn.classList.toggle('is-locked', locked);
    btn.classList.toggle('is-selected', !locked && selected);
    btn.setAttribute('aria-pressed', String(!locked && selected));
    btn.setAttribute('aria-disabled', String(locked));

    const lockIcon = /** @type {HTMLElement | null} */ (btn.querySelector('.mj-cust-lock-icon'));
    const lockPill = /** @type {HTMLElement | null} */ (btn.querySelector('.mj-cust-lock-pill'));
    if (lockIcon) lockIcon.hidden = !locked;

    if (locked) {
      const req = getRequirementLabel(category, preset.id);
      if (lockPill) {
        lockPill.textContent = req;
        lockPill.hidden = !req;
      }
      const hint = getUnlockHint(category, preset.id, unlockState);
      btn.setAttribute('aria-label', hint ? `${preset.label}. Locked. ${hint}` : `${preset.label}. Locked`);
      btn.title = hint || `${preset.label} (Locked)`;
    } else {
      if (lockPill) {
        lockPill.textContent = '';
        lockPill.hidden = true;
      }
      btn.setAttribute('aria-label', preset.label);
      btn.title = preset.ambientMood || preset.label;
    }
  }

  function syncSelections() {
    for (const preset of WINDOW_PRESETS) {
      const btn = windowButtons.get(preset.id);
      if (btn) applyCardState('window', preset, btn, preset.id === current.windowTheme);
    }
    for (const preset of LAMP_PRESETS) {
      const btn = lampButtons.get(preset.id);
      if (btn) applyCardState('lamp', preset, btn, preset.id === current.lampStyle);
    }
    for (const preset of PLANT_PRESETS) {
      const btn = plantButtons.get(preset.id);
      if (btn) applyCardState('plant', preset, btn, preset.id === current.plantStyle);
    }
  }

  function setUnlocks(nextState) {
    unlockState = nextState ?? null;
    syncSelections();
  }

  function setValues(currentSettings) {
    current = normalizeRoomSettings(currentSettings);
    syncSelections();
  }

  function open(currentSettings, nextUnlockState) {
    if (currentSettings) {
      current = normalizeRoomSettings(currentSettings);
    }
    if (nextUnlockState !== undefined) {
      unlockState = nextUnlockState ?? null;
    }
    syncSelections();
    setActiveTab(activeTab);

    isOpen = true;
    backdrop.hidden = false;
    panel.hidden = false;
    onOpenChange?.(true);
    requestAnimationFrame(() => {
      if (!isOpen) return;
      backdrop.classList.add('is-open');
      panel.classList.add('is-open');
      closeBtn.focus({ preventScroll: true });
    });
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    backdrop.classList.remove('is-open');
    panel.classList.remove('is-open');
    onOpenChange?.(false);
    window.setTimeout(() => {
      if (!isOpen) {
        backdrop.hidden = true;
        panel.hidden = true;
      }
    }, 240);
  }

  function handleKeydown(e) {
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      close();
    }
  }

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);
  document.addEventListener('keydown', handleKeydown);

  syncSelections();
  setActiveTab(activeTab);

  function dispose() {
    document.removeEventListener('keydown', handleKeydown);
    backdrop.remove();
    panel.remove();
  }

  return {
    open,
    close,
    isOpen: () => isOpen,
    setValues,
    setUnlocks,
    dispose,
  };
}
