import {
  LAMP_PRESETS,
  PLANT_PRESETS,
  ROOM_DEFAULTS,
  WINDOW_PRESETS,
  normalizeRoomSettings,
} from '../core/roomPresets.js';

const ICON_CLOSE = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
const ICON_CHECK = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;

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
 * Cozy custom inline SVG illustrations for desk lamps (64x64 viewBox).
 * Palette anchored to brushed brass #c9a25e, cream #f7f2e8, oatmeal #e6dccb, sage #8a9a86, walnut #5c3d2e.
 */
const LAMP_SVGS = {
  lattice: `<svg viewBox="0 0 64 64" width="56" height="56" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="mj-l-lattice-glow" cx="50%" cy="48%" r="48%">
        <stop offset="0%" stop-color="#ffd593" stop-opacity="0.72"/>
        <stop offset="62%" stop-color="#f7be6d" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="#f7be6d" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="mj-l-lattice-body" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#e9dfd0"/>
        <stop offset="50%" stop-color="#fbf6ec"/>
        <stop offset="100%" stop-color="#dfd3c0"/>
      </linearGradient>
    </defs>
    <circle cx="32" cy="31" r="24" fill="url(#mj-l-lattice-glow)"/>
    <ellipse cx="32" cy="52" rx="15" ry="3.2" fill="#5c3d2e" fill-opacity="0.12"/>
    <path d="M21 49h22c.8 0 1.4.6 1.4 1.4v.6c0 1.1-5.5 2-12.4 2s-12.4-.9-12.4-2v-.6c0-.8.6-1.4 1.4-1.4z" fill="#c9a25e"/>
    <path d="M22 49c-3.5-8.5-3.2-21.5 1.8-29.5h16.4c5 8 5.3 21 1.8 29.5H22z" fill="url(#mj-l-lattice-body)" stroke="#cbbba2" stroke-width="1"/>
    <path d="M24 20h16c1 0 1.6-1.6.6-2.4-2.5-1.9-5.5-2.8-8.6-2.8s-6.1.9-8.6 2.8c-1 .8-.4 2.4.6 2.4z" fill="#d9c6a8" stroke="#bfa784" stroke-width="0.9"/>
    <circle cx="32" cy="13.5" r="2" fill="#c9a25e"/>
    <ellipse cx="32" cy="27" rx="3" ry="4.4" fill="#ffc56e" stroke="#d1b589" stroke-width="0.7"/>
    <ellipse cx="25.2" cy="34" rx="2.4" ry="4" fill="#ffcf82" stroke="#d1b589" stroke-width="0.7"/>
    <ellipse cx="38.8" cy="34" rx="2.4" ry="4" fill="#ffcf82" stroke="#d1b589" stroke-width="0.7"/>
    <ellipse cx="32" cy="37.5" rx="3.2" ry="4.8" fill="#ffb85c" stroke="#d1b589" stroke-width="0.7"/>
    <ellipse cx="27.2" cy="43.5" rx="2" ry="2.8" fill="#ffca78" stroke="#d1b589" stroke-width="0.6"/>
    <ellipse cx="36.8" cy="43.5" rx="2" ry="2.8" fill="#ffca78" stroke="#d1b589" stroke-width="0.6"/>
    <path d="M26 22.5c-2.2 6.8-2.2 17.5 0 24.5M38 22.5c2.2 6.8 2.2 17.5 0 24.5" stroke="#dfd1bc" stroke-width="0.8" stroke-linecap="round"/>
  </svg>`,

  mushroom: `<svg viewBox="0 0 64 64" width="56" height="56" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="mj-l-mush-glow" cx="50%" cy="46%" r="50%">
        <stop offset="0%" stop-color="#ffcf88" stop-opacity="0.72"/>
        <stop offset="58%" stop-color="#ffb866" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="#ffb866" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="mj-l-mush-dome" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#fcf7ec"/>
        <stop offset="72%" stop-color="#f2e3cb"/>
        <stop offset="100%" stop-color="#e5cfb0"/>
      </linearGradient>
    </defs>
    <circle cx="32" cy="34" r="24" fill="url(#mj-l-mush-glow)"/>
    <ellipse cx="32" cy="52.5" rx="16" ry="3.2" fill="#5c3d2e" fill-opacity="0.12"/>
    <ellipse cx="32" cy="31.5" rx="20.5" ry="5.2" fill="#ffcf96"/>
    <ellipse cx="32" cy="32.2" rx="18" ry="3.6" fill="#ffb86b" fill-opacity="0.6"/>
    <path d="M27.5 34h9l1.2 11.5c1.9 1.3 3.3 3.2 3.3 5.2 0 1.4-4 2.5-9 2.5s-9-1.1-9-2.5c0-2 1.4-3.9 3.3-5.2L27.5 34z" fill="#ede4d3" stroke="#cbbca4" stroke-width="1"/>
    <rect x="28.2" y="31.5" width="7.6" height="4.2" rx="1.6" fill="#c9a25e"/>
    <path d="M11.5 30.8C12 19.5 21 12.5 32 12.5s20 7 20.5 18.3c-5.4 2.7-12.5 4.2-20.5 4.2s-15.1-1.5-20.5-4.2z" fill="url(#mj-l-mush-dome)" stroke="#cfb999" stroke-width="1"/>
    <path d="M23 15.2c-2.6 4.4-4.2 10.2-4.7 17.2M32 12.6v22.2M41 15.2c2.6 4.4 4.2 10.2 4.7 17.2M17 20c-1.4 3.4-2.2 7.2-2.4 11.8M47 20c1.4 3.4 2.2 7.2 2.4 11.8" stroke="#d5be9d" stroke-width="0.85" stroke-linecap="round" stroke-opacity="0.72"/>
    <circle cx="32" cy="11.3" r="2.2" fill="#c9a25e"/>
    <path d="M25.5 49.5c2 1 4.2 1.4 6.5 1.4s4.5-.4 6.5-1.4" stroke="#ffffff" stroke-opacity="0.6" stroke-width="1" stroke-linecap="round"/>
  </svg>`,

  cloche: `<svg viewBox="0 0 64 64" width="56" height="56" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="mj-l-cloche-glow" cx="50%" cy="50%" r="48%">
        <stop offset="0%" stop-color="#ffd479" stop-opacity="0.68"/>
        <stop offset="65%" stop-color="#ffb85c" stop-opacity="0.16"/>
        <stop offset="100%" stop-color="#ffb85c" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="mj-l-cloche-glass" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#fffdf8" stop-opacity="0.66"/>
        <stop offset="50%" stop-color="#fff4df" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="#e5d7c3" stop-opacity="0.34"/>
      </linearGradient>
    </defs>
    <circle cx="32" cy="34" r="24" fill="url(#mj-l-cloche-glow)"/>
    <ellipse cx="32" cy="52" rx="18" ry="3.4" fill="#3a281d" fill-opacity="0.16"/>
    <path d="M16 46.5h32c1.1 0 2 .9 2 2v1.2c0 2-8 3.6-18 3.6s-18-1.6-18-3.6v-1.2c0-1.1.9-2 2-2z" fill="#6b4c35" stroke="#4f3624" stroke-width="0.9"/>
    <ellipse cx="32" cy="46.5" rx="17" ry="3.2" fill="#825f45"/>
    <path d="M18.5 46.2V31c0-8.2 6-14.5 13.5-14.5S45.5 22.8 45.5 31v15.2" fill="url(#mj-l-cloche-glass)" stroke="#bcae9b" stroke-width="1.2"/>
    <circle cx="32" cy="14" r="2.7" fill="#f7f2e8" fill-opacity="0.72" stroke="#bcae9b" stroke-width="1.1"/>
    <path d="M25 44.5c2.2-5 11.5-3.2 12-7.5s-11.2-3.8-10.2-8.2 10.5-3 9.2-6.8" stroke="#b87d4b" stroke-width="0.95" stroke-linecap="round"/>
    <circle cx="26.5" cy="41.5" r="2" fill="#ffd479"/>
    <circle cx="35.5" cy="38.2" r="2.3" fill="#ffbe55"/>
    <circle cx="28" cy="31.5" r="1.8" fill="#ffe194"/>
    <circle cx="34.5" cy="27.2" r="2.1" fill="#ffd06b"/>
    <circle cx="31" cy="22.8" r="1.6" fill="#fff0be"/>
    <circle cx="37.8" cy="42" r="1.5" fill="#ffd982"/>
    <path d="M22 30c0-5.2 3-9.4 6.8-10.8" stroke="#ffffff" stroke-opacity="0.78" stroke-width="1.8" stroke-linecap="round"/>
  </svg>`,

  flower: `<svg viewBox="0 0 64 64" width="56" height="56" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="mj-l-flower-glow" cx="38%" cy="54%" r="44%">
        <stop offset="0%" stop-color="#ffd5a6" stop-opacity="0.78"/>
        <stop offset="65%" stop-color="#ffb982" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="#ffb982" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="mj-l-flower-petal" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#faf0eb"/>
        <stop offset="100%" stop-color="#f2cfc4"/>
      </linearGradient>
    </defs>
    <circle cx="24" cy="35" r="21" fill="url(#mj-l-flower-glow)"/>
    <ellipse cx="36" cy="52.5" rx="15" ry="3" fill="#3a2e23" fill-opacity="0.12"/>
    <ellipse cx="37" cy="50" rx="12.5" ry="4" fill="#8b9c87" stroke="#c9a25e" stroke-width="1.1"/>
    <ellipse cx="37" cy="48.8" rx="9" ry="2.2" fill="#9fb09b"/>
    <path d="M37 48.2c0-15 1.5-26-5.5-31.2-5.4-4-11.5-.8-11 7.2" stroke="#bfa060" stroke-width="2.1" stroke-linecap="round"/>
    <path d="M36.5 34.5c4.5-2 7.5-.5 9 2.2-3.5 1.8-6.8 1-9-2.2z" fill="#6e8266"/>
    <path d="M36 40c-4-2.4-7-1.4-8.8 1 3 1.8 6.4 1.5 8.8-1z" fill="#7c9173"/>
    <circle cx="20.6" cy="32.5" r="3.4" fill="#ffe2b0"/>
    <path d="M13 33.2c1.2-6.2 4-10.2 7.6-10.2s6.4 4 7.6 10.2c-1.4-.9-2.6.8-3.8 1.2-1.2.4-2.5-1.2-3.8-1.2s-2.6 1.6-3.8 1.2c-1.2-.4-2.4-2.1-3.8-1.2z" fill="url(#mj-l-flower-petal)" stroke="#d9b2a5" stroke-width="1"/>
    <path d="M17.2 25.5c-.8 2.2-1.2 4.8-1.3 7.6M24 25.5c.8 2.2 1.2 4.8 1.3 7.6" stroke="#e4c2b6" stroke-width="0.7" stroke-opacity="0.7"/>
  </svg>`,
};

/**
 * Cozy custom inline SVG illustrations for desk plants (64x64 viewBox).
 * Soft botanical tones matching roomPresets and art direction.
 */
const PLANT_SVGS = {
  pothos: `<svg viewBox="0 0 64 64" width="56" height="56" fill="none" aria-hidden="true">
    <ellipse cx="32" cy="54" rx="14" ry="2.8" fill="#3a2e23" fill-opacity="0.12"/>
    <path d="M21 34h22l-2.2 18c-.3 1.4-3.8 2.4-8.8 2.4s-8.5-1-8.8-2.4L21 34z" fill="#ede4d3" stroke="#cbbca3" stroke-width="1"/>
    <ellipse cx="32" cy="34" rx="11" ry="2.8" fill="#7d644d"/>
    <circle cx="26" cy="42" r="0.8" fill="#b7a488"/>
    <circle cx="35" cy="46" r="0.9" fill="#b7a488"/>
    <circle cx="38" cy="39" r="0.7" fill="#b7a488"/>
    <circle cx="29" cy="49" r="0.7" fill="#b7a488"/>
    <path d="M24 33c-6-2-9-8-6-15M32 33c-1-7 1-14 7-19M38 33c7-1 10-7 8-13M22 36c-5 5-5 11-2 16M41 36c6 4 6 10 3 14" stroke="#5d754e" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M18 19c-4.8-1-7 2.8-4.5 6.8 3.6 1 6.8-1.4 4.5-6.8z" fill="#7e9c63"/>
    <path d="M26 24c-2-5.5 2-9.5 6.5-8.5 1.5 4.8-1.2 8.8-6.5 8.5z" fill="#6b8759"/>
    <path d="M39 14c-4.2 1-5.8 5.2-3.5 9 4.5-.2 6.8-4.5 3.5-9z" fill="#8fa86c"/>
    <path d="M46 20c-4.8.2-7 3.8-5.5 7.5 4.5.8 7.8-2.5 5.5-7.5z" fill="#6e8c5a"/>
    <path d="M31 28c4-3 9.5-1.5 11 2.8-4 2.5-9.2 1.2-11-2.8z" fill="#9fb277"/>
    <path d="M19 39c-4.5.8-6.2 4.8-3.5 8 4-.8 5.8-4.5 3.5-8z" fill="#789460"/>
    <path d="M44 39c4.5 1 6 5 3.2 8.2-4-1-5.8-4.5-3.2-8.2z" fill="#89a168"/>
  </svg>`,

  sakura: `<svg viewBox="0 0 64 64" width="56" height="56" fill="none" aria-hidden="true">
    <ellipse cx="32" cy="53.5" rx="18" ry="2.8" fill="#3a2e23" fill-opacity="0.12"/>
    <rect x="20" y="50.5" width="4" height="3" rx="1" fill="#8fa396"/>
    <rect x="40" y="50.5" width="4" height="3" rx="1" fill="#8fa396"/>
    <path d="M15 44h34c-.8 4.8-3.2 7-7 7H22c-3.8 0-6.2-2.2-7-7z" fill="#b7c9bd" stroke="#8ea496" stroke-width="1"/>
    <ellipse cx="32" cy="44" rx="17" ry="3.2" fill="#6b7d53"/>
    <ellipse cx="26" cy="43.8" rx="3" ry="1.4" fill="#5c5852"/>
    <path d="M31 44c-1.8-6 1.8-10.5 3-15.5 1-4.5-2.8-7.5-7.5-9M34 31c4.5-1.5 7.5-4.8 9.5-7.5M32.5 35c-5-2.2-8.8-5-11.5-8" stroke="#5a3b30" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M32 25c2.2-3 4.8-5.5 6.8-7.2" stroke="#5a3b30" stroke-width="1.8" stroke-linecap="round"/>
    <circle cx="23" cy="21" r="6" fill="#f2b8c6"/>
    <circle cx="29" cy="17.5" r="7" fill="#fce4ec"/>
    <circle cx="38" cy="19.5" r="6.5" fill="#f5c6d3"/>
    <circle cx="44" cy="24.5" r="5.5" fill="#fce4ec"/>
    <circle cx="19" cy="27.5" r="5" fill="#f9d3df"/>
    <circle cx="32" cy="23" r="5.5" fill="#fff4f6"/>
    <circle cx="28" cy="16" r="1.4" fill="#f08ca4"/>
    <circle cx="39" cy="18.5" r="1.4" fill="#f08ca4"/>
    <circle cx="21" cy="26.5" r="1.2" fill="#f08ca4"/>
    <circle cx="44.5" cy="24" r="1.2" fill="#f08ca4"/>
    <ellipse cx="38" cy="44" rx="1.8" ry="1" fill="#fce4ec" transform="rotate(-15 38 44)"/>
    <ellipse cx="22" cy="43.5" rx="1.4" ry="0.9" fill="#f9d3df" transform="rotate(18 22 43.5)"/>
  </svg>`,

  lavender: `<svg viewBox="0 0 64 64" width="56" height="56" fill="none" aria-hidden="true">
    <ellipse cx="32" cy="54" rx="13" ry="2.6" fill="#3a2e23" fill-opacity="0.12"/>
    <path d="M39 36c6.5-.2 8.2 4.5 6.2 9-1.2 2.6-3.8 3.6-6 3.5" stroke="#dfd5c3" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M24 31h16c-1 2.2-1 4.2 0 6 3 4 4.5 9.5 1.8 14.5-.8 1.5-4.5 2.4-9.8 2.4s-9-.9-9.8-2.4c-2.7-5-1.2-10.5 1.8-14.5 1-1.8 1-3.8 0-6z" fill="#efe8da" stroke="#ccc0ab" stroke-width="1"/>
    <path d="M23 41h18M22.5 45.5h19" stroke="#dfd4c0" stroke-width="0.9"/>
    <path d="M29 31c-2.5-6.5-6.5-11.5-10-15M31 31c-1.5-8-1.5-14.5 0-19M33.5 31c2.5-7 6-12.5 10.5-16.5M35 31c5-5 8.5-7.5 11.5-9.5" stroke="#7d9174" stroke-width="1.25" stroke-linecap="round"/>
    <circle cx="19" cy="21" r="2.6" fill="#8fa6a0"/>
    <circle cx="22.5" cy="24.5" r="2.3" fill="#a2b8b2"/>
    <circle cx="43.5" cy="22.5" r="2.7" fill="#8fa6a0"/>
    <circle cx="40.5" cy="26.5" r="2.2" fill="#a2b8b2"/>
    <ellipse cx="19.5" cy="14.5" rx="2.3" ry="3.8" fill="#8e82b5" transform="rotate(-32 19.5 14.5)"/>
    <ellipse cx="22.8" cy="18.2" rx="2.2" ry="3.2" fill="#b5a9d6" transform="rotate(-26 22.8 18.2)"/>
    <ellipse cx="30.8" cy="11.2" rx="2.4" ry="4.4" fill="#8e82b5"/>
    <ellipse cx="31.2" cy="16.2" rx="2.3" ry="3.4" fill="#cfc6e0"/>
    <ellipse cx="36.2" cy="13.5" rx="2.3" ry="4.1" fill="#9c90c2" transform="rotate(14 36.2 13.5)"/>
    <ellipse cx="42.5" cy="15.2" rx="2.3" ry="3.8" fill="#8e82b5" transform="rotate(28 42.5 15.2)"/>
    <ellipse cx="39.5" cy="19.2" rx="2.2" ry="3" fill="#b5a9d6" transform="rotate(24 39.5 19.2)"/>
    <ellipse cx="26.2" cy="14.8" rx="2.1" ry="3.2" fill="#b5a9d6" transform="rotate(-14 26.2 14.8)"/>
  </svg>`,
};

/**
 * Create the cozy frosted-glass room customization panel (right popover on desktop, bottom sheet on phone).
 * @param {{
 *   root: HTMLElement,
 *   onSelectWindow?: (id: string) => void,
 *   onSelectLamp?: (id: string) => void,
 *   onSelectPlant?: (id: string) => void,
 *   onOpenChange?: (open: boolean) => void,
 * }} opts
 */
export function createCustomizePanel({
  root,
  onSelectWindow,
  onSelectLamp,
  onSelectPlant,
  onOpenChange,
}) {
  let isOpen = false;
  let activeTab = 'window';
  let current = normalizeRoomSettings(ROOM_DEFAULTS);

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
  panel.setAttribute('aria-label', 'Cozy room');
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
  heading.textContent = 'Cozy room';

  const subtitle = document.createElement('p');
  subtitle.className = 'mj-customize-subtitle';
  subtitle.textContent = 'Window view, lamp & plant';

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

  // Body holding the 3 tab panels
  const body = document.createElement('div');
  body.className = 'mj-customize-body';

  // --- Window panel (2x3 visual thumbnail grid) ---
  const windowPanel = document.createElement('div');
  windowPanel.className = 'mj-customize-panel mj-customize-grid-windows';
  windowPanel.id = 'mj-cust-panel-window';
  windowPanel.setAttribute('role', 'tabpanel');
  windowPanel.setAttribute('aria-labelledby', 'mj-cust-tab-window');

  for (const preset of WINDOW_PRESETS) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'mj-cust-window-card';
    card.dataset.presetId = preset.id;
    card.dataset.category = 'window';
    card.setAttribute('aria-pressed', 'false');
    card.title = preset.ambientMood;

    const thumbWrap = document.createElement('span');
    thumbWrap.className = 'mj-cust-window-thumb';
    thumbWrap.style.background = `linear-gradient(180deg, ${preset.skyStops[0]}, ${preset.skyStops[1]}, ${preset.skyStops[2]})`;

    const img = document.createElement('img');
    img.src = thumbForImage(preset.image);
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', () => {
      if (img.dataset.fallbackApplied === '1') {
        img.hidden = true;
        return;
      }
      img.dataset.fallbackApplied = '1';
      img.src = preset.image;
    });

    const badge = document.createElement('span');
    badge.className = 'mj-cust-check';
    badge.setAttribute('aria-hidden', 'true');
    badge.innerHTML = ICON_CHECK;

    thumbWrap.appendChild(img);
    thumbWrap.appendChild(badge);

    const label = document.createElement('span');
    label.className = 'mj-cust-window-label';
    label.textContent = preset.label;

    card.appendChild(thumbWrap);
    card.appendChild(label);

    card.addEventListener('click', () => {
      current = { ...current, windowTheme: preset.id };
      syncSelections();
      onSelectWindow?.(preset.id);
    });

    windowButtons.set(preset.id, card);
    windowPanel.appendChild(card);
  }

  // --- Lamp panel (cozy illustrated horizontal cards) ---
  const lampPanel = document.createElement('div');
  lampPanel.className = 'mj-customize-panel mj-customize-list';
  lampPanel.id = 'mj-cust-panel-lamp';
  lampPanel.setAttribute('role', 'tabpanel');
  lampPanel.setAttribute('aria-labelledby', 'mj-cust-tab-lamp');
  lampPanel.hidden = true;

  for (const preset of LAMP_PRESETS) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'mj-cust-item-card';
    card.dataset.presetId = preset.id;
    card.dataset.category = 'lamp';
    card.setAttribute('aria-pressed', 'false');

    const swatch = document.createElement('span');
    swatch.className = 'mj-cust-swatch is-lamp';
    swatch.innerHTML = LAMP_SVGS[preset.id] || LAMP_SVGS.lattice;

    const meta = document.createElement('span');
    meta.className = 'mj-cust-item-meta';

    const label = document.createElement('span');
    label.className = 'mj-cust-item-label';
    label.textContent = preset.label;

    const sub = document.createElement('span');
    sub.className = 'mj-cust-item-sub';
    sub.textContent = preset.subtitle;

    meta.appendChild(label);
    meta.appendChild(sub);

    const badge = document.createElement('span');
    badge.className = 'mj-cust-check is-inline';
    badge.setAttribute('aria-hidden', 'true');
    badge.innerHTML = ICON_CHECK;

    card.appendChild(swatch);
    card.appendChild(meta);
    card.appendChild(badge);

    card.addEventListener('click', () => {
      current = { ...current, lampStyle: preset.id };
      syncSelections();
      onSelectLamp?.(preset.id);
    });

    lampButtons.set(preset.id, card);
    lampPanel.appendChild(card);
  }

  // --- Plant panel (cozy illustrated botanical cards) ---
  const plantPanel = document.createElement('div');
  plantPanel.className = 'mj-customize-panel mj-customize-list';
  plantPanel.id = 'mj-cust-panel-plant';
  plantPanel.setAttribute('role', 'tabpanel');
  plantPanel.setAttribute('aria-labelledby', 'mj-cust-tab-plant');
  plantPanel.hidden = true;

  for (const preset of PLANT_PRESETS) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'mj-cust-item-card';
    card.dataset.presetId = preset.id;
    card.dataset.category = 'plant';
    card.setAttribute('aria-pressed', 'false');

    const swatch = document.createElement('span');
    swatch.className = 'mj-cust-swatch is-plant';
    swatch.innerHTML = PLANT_SVGS[preset.id] || PLANT_SVGS.pothos;

    const meta = document.createElement('span');
    meta.className = 'mj-cust-item-meta';

    const label = document.createElement('span');
    label.className = 'mj-cust-item-label';
    label.textContent = preset.label;

    const sub = document.createElement('span');
    sub.className = 'mj-cust-item-sub';
    sub.textContent = preset.subtitle;

    meta.appendChild(label);
    meta.appendChild(sub);

    const badge = document.createElement('span');
    badge.className = 'mj-cust-check is-inline';
    badge.setAttribute('aria-hidden', 'true');
    badge.innerHTML = ICON_CHECK;

    card.appendChild(swatch);
    card.appendChild(meta);
    card.appendChild(badge);

    card.addEventListener('click', () => {
      current = { ...current, plantStyle: preset.id };
      syncSelections();
      onSelectPlant?.(preset.id);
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
  }

  function syncSelections() {
    for (const [id, btn] of windowButtons) {
      const selected = id === current.windowTheme;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-pressed', String(selected));
    }
    for (const [id, btn] of lampButtons) {
      const selected = id === current.lampStyle;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-pressed', String(selected));
    }
    for (const [id, btn] of plantButtons) {
      const selected = id === current.plantStyle;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-pressed', String(selected));
    }
  }

  function setValues(currentSettings) {
    current = normalizeRoomSettings(currentSettings);
    syncSelections();
  }

  function open(currentSettings) {
    if (currentSettings) {
      current = normalizeRoomSettings(currentSettings);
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
    dispose,
  };
}
