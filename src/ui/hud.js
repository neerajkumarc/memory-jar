import { STATES } from '../core/contracts.js';

/**
 * Subtle tactile warm miniature icons sitting cleanly inside unified frosted ivory buttons.
 * Cohesive Memory Jar palette: honey oak, muted terracotta, antique brass, espresso ink.
 */
const ICON_SHELF = `<svg class="mj-tactile-svg" viewBox="0 0 28 28" width="22" height="22" aria-hidden="true">
  <defs>
    <linearGradient id="mt-jar-glass" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#dfe9e4" stop-opacity="0.72"/>
      <stop offset="30%" stop-color="#f7fbf9" stop-opacity="0.88"/>
      <stop offset="72%" stop-color="#e3ebe6" stop-opacity="0.64"/>
      <stop offset="100%" stop-color="#c3d0c9" stop-opacity="0.76"/>
    </linearGradient>
    <linearGradient id="mt-jar-lid" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#eef0f2"/>
      <stop offset="52%" stop-color="#bcc2c8"/>
      <stop offset="100%" stop-color="#8b9198"/>
    </linearGradient>
    <linearGradient id="mt-jar-twine" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#a68156"/>
      <stop offset="50%" stop-color="#cfa977"/>
      <stop offset="100%" stop-color="#967047"/>
    </linearGradient>
  </defs>
  <!-- Glass body -->
  <path d="M9.2 8.8h9.6c0.2 1.2 1.9 1.6 2 3.2v9.6a2.8 2.8 0 0 1-2.8 2.8h-8a2.8 2.8 0 0 1-2.8-2.8V12c0.1-1.6 1.8-2 2-3.2z" fill="url(#mt-jar-glass)" stroke="#6f756d" stroke-opacity="0.75" stroke-width="0.95" stroke-linejoin="round"/>
  <!-- Tiny folded cream notes inside -->
  <rect x="9.6" y="16.2" width="5.2" height="4.2" rx="0.6" transform="rotate(-14 12.2 18.3)" fill="#efe2ca" stroke="#b59d78" stroke-width="0.5"/>
  <rect x="13.2" y="17.2" width="5.2" height="4.0" rx="0.6" transform="rotate(11 15.8 19.2)" fill="#f7eedd" stroke="#b59d78" stroke-width="0.5"/>
  <rect x="11.4" y="14.2" width="5.0" height="3.8" rx="0.6" transform="rotate(5 13.9 16.1)" fill="#e7d6b9" stroke="#b59d78" stroke-width="0.5"/>
  <!-- Glass sheen highlight -->
  <path d="M9.6 12.4v8.2" stroke="#ffffff" stroke-opacity="0.8" stroke-width="1.3" stroke-linecap="round"/>
  <!-- Brushed silver screw lid -->
  <rect x="8.3" y="4.2" width="11.4" height="3.8" rx="1.2" fill="url(#mt-jar-lid)" stroke="#5c6166" stroke-width="0.8"/>
  <line x1="8.8" y1="6.1" x2="19.2" y2="6.1" stroke="#6f757a" stroke-opacity="0.38" stroke-width="0.6"/>
  <!-- Twine collar around neck -->
  <path d="M8.6 9.3c3.4 0.8 7.4 0.8 10.8 0" fill="none" stroke="url(#mt-jar-twine)" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M16.2 9.4l1.2 1.8" fill="none" stroke="#967047" stroke-width="0.9" stroke-linecap="round"/>
</svg>`;

function buildCalendarIconSvg() {
  const day = String(new Date().getDate());
  return `<svg class="mj-tactile-svg" viewBox="0 0 28 28" width="22" height="22" aria-hidden="true">
    <defs>
      <linearGradient id="mt-cal-top" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#c9715d"/>
        <stop offset="100%" stop-color="#9e4d3b"/>
      </linearGradient>
      <linearGradient id="mt-cal-pad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#fffdf8"/>
        <stop offset="100%" stop-color="#efe3cf"/>
      </linearGradient>
    </defs>
    <rect x="4" y="5" width="20" height="19" rx="2.8" fill="url(#mt-cal-pad)" stroke="#7b634b" stroke-opacity="0.75" stroke-width="0.9"/>
    <path d="M4 7.8a2.8 2.8 0 0 1 2.8-2.8h14.4a2.8 2.8 0 0 1 2.8 2.8V11H4V7.8z" fill="url(#mt-cal-top)"/>
    <line x1="4" y1="11" x2="24" y2="11" stroke="#6f3023" stroke-opacity="0.45" stroke-width="0.7"/>
    <line x1="4.5" y1="21.8" x2="23.5" y2="21.8" stroke="#cbb99e" stroke-width="0.7"/>
    <rect x="8.5" y="3" width="2.2" height="4.2" rx="1.1" fill="#d9c6a6" stroke="#6c563f" stroke-width="0.6"/>
    <rect x="17.3" y="3" width="2.2" height="4.2" rx="1.1" fill="#d9c6a6" stroke="#6c563f" stroke-width="0.6"/>
    <text x="14" y="20" text-anchor="middle" fill="#3a2c21" font-family="'Cormorant Garamond', Georgia, serif" font-size="11.5" font-weight="700">${day}</text>
  </svg>`;
}

const ICON_SOUND_ON = `<svg class="mj-tactile-svg" viewBox="0 0 28 28" width="22" height="22" aria-hidden="true">
  <defs>
    <linearGradient id="mt-brass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#c9a36b"/>
      <stop offset="55%" stop-color="#9c7341"/>
      <stop offset="100%" stop-color="#6b4b26"/>
    </linearGradient>
    <linearGradient id="mt-cone" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#b58d58"/>
      <stop offset="100%" stop-color="#6e4e2a"/>
    </linearGradient>
  </defs>
  <rect x="4" y="10.2" width="4.8" height="7.6" rx="1.2" fill="url(#mt-brass)" stroke="#53381a" stroke-width="0.7"/>
  <path d="M8.6 10.2L15.4 5.5c.6-.4 1.4 0 1.4.8v15.4c0 .8-.8 1.2-1.4.8l-6.8-4.7z" fill="url(#mt-cone)" stroke="#53381a" stroke-width="0.8" stroke-linejoin="round"/>
  <path d="M9.6 10.6l5.6-3.9" stroke="#fff3d6" stroke-opacity="0.45" stroke-width="0.9" stroke-linecap="round"/>
  <path d="M19.8 10.3a5.2 5.2 0 0 1 0 7.4" fill="none" stroke="#8a6436" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M22.8 7.6a9.2 9.2 0 0 1 0 12.8" fill="none" stroke="#8a6436" stroke-opacity="0.7" stroke-width="1.7" stroke-linecap="round"/>
</svg>`;

const ICON_SOUND_OFF = `<svg class="mj-tactile-svg" viewBox="0 0 28 28" width="22" height="22" aria-hidden="true">
  <defs>
    <linearGradient id="mt-brass-off" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#b39c80"/>
      <stop offset="100%" stop-color="#7c6852"/>
    </linearGradient>
  </defs>
  <g opacity="0.72">
    <rect x="4" y="10.2" width="4.8" height="7.6" rx="1.2" fill="url(#mt-brass-off)" stroke="#5a4938" stroke-width="0.7"/>
    <path d="M8.6 10.2L15.4 5.5c.6-.4 1.4 0 1.4.8v15.4c0 .8-.8 1.2-1.4.8l-6.8-4.7z" fill="url(#mt-brass-off)" stroke="#5a4938" stroke-width="0.8" stroke-linejoin="round"/>
  </g>
  <path d="M19.6 11.2l5.2 5.6M24.8 11.2l-5.2 5.6" fill="none" stroke="#a64f3e" stroke-width="2.1" stroke-linecap="round"/>
</svg>`;

function gearPath(cx, cy, outerR, innerR, teeth, rot = 0) {
  let d = '';
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = rot + i * step;
    const a1 = a0 + step * 0.22;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.62;
    const a4 = a0 + step * 0.74;
    const p = (r, a) => `${(cx + Math.cos(a) * r).toFixed(2)} ${(cy + Math.sin(a) * r).toFixed(2)}`;
    d += (i === 0 ? `M${p(innerR, a0)}` : `L${p(innerR, a0)}`)
      + `L${p(innerR, a1)}L${p(outerR, a2)}L${p(outerR, a3)}L${p(innerR, a4)}`;
  }
  return d + 'Z';
}

const ICON_SETTINGS = `<svg class="mj-tactile-svg" viewBox="0 0 28 28" width="22" height="22" aria-hidden="true">
  <defs>
    <linearGradient id="mt-gear" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#c9a56e"/>
      <stop offset="52%" stop-color="#8f6d42"/>
      <stop offset="100%" stop-color="#5e4324"/>
    </linearGradient>
    <linearGradient id="mt-gear-in" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f7efe0"/>
      <stop offset="100%" stop-color="#ddd0ba"/>
    </linearGradient>
  </defs>
  <path d="${gearPath(14, 14, 10.6, 8.1, 8, 0.2)}" fill="url(#mt-gear)" stroke="#4e361c" stroke-width="0.85" stroke-linejoin="round"/>
  <circle cx="14" cy="14" r="4.8" fill="url(#mt-gear-in)" stroke="#5c4223" stroke-width="0.85"/>
  <circle cx="14" cy="14" r="2.2" fill="url(#mt-gear)" stroke="#4e361c" stroke-width="0.5"/>
</svg>`;

const ICON_CHEVRON_LEFT = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`;
const ICON_CHEVRON_RIGHT = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>`;

/**
 * Create the calm minimal HUD around the jar.
 * @param {{
 *   root: HTMLElement,
 *   onPick?: () => void,
 *   onWrite?: () => void,
 *   onSeal?: () => void,
 *   onDiscard?: () => void,
 *   onCalendar?: () => void,
 *   onCupboard?: () => void,
 *   onCupboardStep?: (delta: number) => void,
 *   onCupboardSelectFocused?: () => void,
 *   onCupboardClose?: () => void,
 *   onCustomize?: () => void,
 *   onReturnCurrentYear?: () => void,
 *   onMute?: (muted: boolean) => void,
 *   onExport?: () => void,
 *   onImport?: (file: File) => void,
 * }} opts
 */
export function createHud({
  root,
  onPick,
  onWrite,
  onCalendar,
  onCupboard,
  onCupboardStep,
  onCupboardSelectFocused,
  onCupboardClose,
  onCustomize,
  onReturnCurrentYear,
  onMute,
  onExport,
  onImport,
}) {
  let currentState = STATES.BOOT;
  let muted = false;
  let menuOpen = false;
  let toastTimer = null;

  const container = document.createElement('div');
  container.className = 'mj-hud';

  // Top-left active-year archive pill (hidden when viewing current year or in cupboard mode)
  const yearPill = document.createElement('div');
  yearPill.className = 'mj-year-pill';
  yearPill.hidden = true;

  const yearPillLabel = document.createElement('span');
  yearPillLabel.className = 'mj-year-pill-label';

  const yearPillReturnBtn = document.createElement('button');
  yearPillReturnBtn.type = 'button';
  yearPillReturnBtn.className = 'mj-year-pill-btn';

  yearPill.appendChild(yearPillLabel);
  yearPill.appendChild(yearPillReturnBtn);

  // Top-right minimal icon buttons
  const topRight = document.createElement('div');
  topRight.className = 'mj-hud-top-right';

  const cupboardBtn = document.createElement('button');
  cupboardBtn.type = 'button';
  cupboardBtn.className = 'mj-icon-btn';
  cupboardBtn.setAttribute('aria-label', 'Past years shelf');
  cupboardBtn.setAttribute('aria-expanded', 'false');
  cupboardBtn.innerHTML = ICON_SHELF;

  const calendarBtn = document.createElement('button');
  calendarBtn.type = 'button';
  calendarBtn.className = 'mj-icon-btn';
  calendarBtn.setAttribute('aria-label', 'Calendar');
  calendarBtn.setAttribute('aria-expanded', 'false');
  calendarBtn.setAttribute('aria-haspopup', 'dialog');
  calendarBtn.innerHTML = buildCalendarIconSvg();

  const muteBtn = document.createElement('button');
  muteBtn.type = 'button';
  muteBtn.className = 'mj-icon-btn';
  muteBtn.setAttribute('aria-label', 'Mute sound');
  muteBtn.setAttribute('aria-pressed', 'false');
  muteBtn.innerHTML = ICON_SOUND_ON;

  const settingsBtn = document.createElement('button');
  settingsBtn.type = 'button';
  settingsBtn.className = 'mj-icon-btn';
  settingsBtn.setAttribute('aria-label', 'Settings');
  settingsBtn.setAttribute('aria-expanded', 'false');
  settingsBtn.setAttribute('aria-haspopup', 'menu');
  settingsBtn.innerHTML = ICON_SETTINGS;

  const popover = document.createElement('div');
  popover.className = 'mj-popover';
  popover.setAttribute('role', 'menu');
  popover.hidden = true;

  const countLabel = document.createElement('div');
  countLabel.className = 'mj-popover-meta';
  countLabel.textContent = 'The jar is empty';

  const divider = document.createElement('div');
  divider.className = 'mj-popover-divider';

  const customizeBtn = document.createElement('button');
  customizeBtn.type = 'button';
  customizeBtn.className = 'mj-popover-item';
  customizeBtn.setAttribute('role', 'menuitem');
  customizeBtn.textContent = 'Customize room';

  const dividerCustomize = document.createElement('div');
  dividerCustomize.className = 'mj-popover-divider';

  const backupBtn = document.createElement('button');
  backupBtn.type = 'button';
  backupBtn.className = 'mj-popover-item';
  backupBtn.setAttribute('role', 'menuitem');
  backupBtn.style.minHeight = '44px';
  backupBtn.textContent = 'Backup';

  const importInput = document.createElement('input');
  importInput.type = 'file';
  importInput.accept = '.zip,.json,application/zip,application/json';
  importInput.hidden = true;

  // Warm Backup modal offering Export or Import
  const backupModal = document.createElement('div');
  backupModal.className = 'mj-backup-overlay';
  backupModal.setAttribute('role', 'dialog');
  backupModal.setAttribute('aria-modal', 'true');
  backupModal.setAttribute('aria-label', 'Backup');
  backupModal.hidden = true;

  const backupCard = document.createElement('div');
  backupCard.className = 'mj-backup-card';

  const backupTitle = document.createElement('h2');
  backupTitle.className = 'mj-backup-title';
  backupTitle.textContent = 'Backup';

  const backupSub = document.createElement('p');
  backupSub.className = 'mj-backup-sub';
  backupSub.textContent = 'Save a copy of your jar or restore notes from a backup file.';

  const backupActions = document.createElement('div');
  backupActions.className = 'mj-backup-actions';

  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.className = 'mj-btn mj-btn-primary';
  exportBtn.textContent = 'Export backup';

  const importBtn = document.createElement('button');
  importBtn.type = 'button';
  importBtn.className = 'mj-btn mj-btn-secondary';
  importBtn.textContent = 'Import backup';

  const backupCancelBtn = document.createElement('button');
  backupCancelBtn.type = 'button';
  backupCancelBtn.className = 'mj-btn mj-btn-ghost';
  backupCancelBtn.textContent = 'Close';

  backupActions.append(exportBtn, importBtn, backupCancelBtn);
  backupCard.append(backupTitle, backupSub, backupActions);
  backupModal.appendChild(backupCard);

  const privacyBtn = document.createElement('button');
  privacyBtn.type = 'button';
  privacyBtn.className = 'mj-popover-item';
  privacyBtn.setAttribute('role', 'menuitem');
  privacyBtn.style.minHeight = '44px';
  privacyBtn.textContent = 'Privacy Policy';
  privacyBtn.addEventListener('click', () => {
    setMenuOpen(false);
    import('./privacy.js').then((m) => m.openPrivacyPolicy?.()).catch(() => {});
  });

  const divider3 = document.createElement('div');
  divider3.className = 'mj-popover-divider';

  popover.appendChild(countLabel);
  popover.appendChild(divider);
  popover.appendChild(customizeBtn);
  popover.appendChild(dividerCustomize);
  popover.appendChild(backupBtn);
  popover.appendChild(importInput);
  popover.appendChild(divider3);
  popover.appendChild(privacyBtn);
  root.appendChild(backupModal);

  // Native-only settings (strictly hidden on web)
  import('../data/storage.js')
    .then(async ({ isNative }) => {
      if (!isNative()) return;
      const features = await import('../native/features.js');
      const nativeDiv = document.createElement('div');
      nativeDiv.className = 'mj-popover-divider';
      popover.appendChild(nativeDiv);

      const remCfg = await features.getReminderConfig?.() ?? { enabled: false, hour: 20, minute: 0 };
      const remBtn = document.createElement('button');
      remBtn.type = 'button';
      remBtn.className = 'mj-popover-item';
      remBtn.style.minHeight = '44px';
      remBtn.textContent = `Daily reminder: ${remCfg.enabled ? 'On' : 'Off'}`;

      const timeInput = document.createElement('input');
      timeInput.type = 'time';
      timeInput.value = `${String(remCfg.hour).padStart(2, '0')}:${String(remCfg.minute).padStart(2, '0')}`;
      timeInput.style.cssText = 'width:100%;min-height:44px;padding:6px 10px;border-radius:8px;border:1px solid rgba(46,36,27,0.18);background:#fff;color:#2e241b;font:inherit;';
      timeInput.hidden = !remCfg.enabled;

      remBtn.addEventListener('click', async () => {
        const [h, m] = timeInput.value.split(':').map(Number);
        const next = !remCfg.enabled;
        const res = await features.setReminderEnabled?.(next, { hour: h || 20, minute: m || 0 });
        if (next && res?.ok === false) {
          toast('Notifications permission denied');
          return;
        }
        remCfg.enabled = next;
        remBtn.textContent = `Daily reminder: ${next ? 'On' : 'Off'}`;
        timeInput.hidden = !next;
      });
      timeInput.addEventListener('change', async () => {
        const [h, m] = timeInput.value.split(':').map(Number);
        await features.updateReminderTime?.({ hour: h || 20, minute: m || 0 });
      });

      let lockOn = Boolean(await features.isAppLockEnabled?.());
      const lockBtn = document.createElement('button');
      lockBtn.type = 'button';
      lockBtn.className = 'mj-popover-item';
      lockBtn.style.minHeight = '44px';
      lockBtn.textContent = `App lock: ${lockOn ? 'On' : 'Off'}`;
      lockBtn.addEventListener('click', async () => {
        const next = !lockOn;
        if (next) {
          const ok = await features.unlockWithBiometrics?.();
          if (ok === false) {
            toast('Could not verify biometrics');
            return;
          }
        }
        lockOn = next;
        await features.setAppLockEnabled?.(next);
        lockBtn.textContent = `App lock: ${next ? 'On' : 'Off'}`;
      });

      popover.append(remBtn, timeInput, lockBtn);
    })
    .catch(() => {});

  topRight.appendChild(cupboardBtn);
  topRight.appendChild(calendarBtn);
  topRight.appendChild(muteBtn);
  topRight.appendChild(settingsBtn);
  topRight.appendChild(popover);

  // Bottom bar (visible in IDLE only)
  const bottomBar = document.createElement('div');
  bottomBar.className = 'mj-hud-bottom';
  bottomBar.hidden = true;

  const pickWrap = document.createElement('div');
  pickWrap.className = 'mj-hud-action-wrap';

  const pickBtn = document.createElement('button');
  pickBtn.type = 'button';
  pickBtn.className = 'mj-btn mj-btn-secondary';
  pickBtn.textContent = 'Take one out';

  const pickHint = document.createElement('span');
  pickHint.className = 'mj-hud-hint';
  pickHint.textContent = 'The jar is empty';
  pickHint.hidden = true;

  pickWrap.appendChild(pickBtn);
  pickWrap.appendChild(pickHint);

  const writeWrap = document.createElement('div');
  writeWrap.className = 'mj-hud-action-wrap';

  const writeBtn = document.createElement('button');
  writeBtn.type = 'button';
  writeBtn.className = 'mj-btn mj-btn-primary';
  writeBtn.textContent = "Write today's note";

  const doneTodayLabel = document.createElement('span');
  doneTodayLabel.className = 'mj-hud-done';
  doneTodayLabel.textContent = 'Come back tomorrow';
  doneTodayLabel.hidden = true;

  writeWrap.appendChild(writeBtn);
  writeWrap.appendChild(doneTodayLabel);

  bottomBar.appendChild(pickWrap);
  bottomBar.appendChild(writeWrap);

  // Cupboard Mode bar (visible only when ctx.cupboardOpen === true)
  const cupboardBar = document.createElement('div');
  cupboardBar.className = 'mj-cupboard-bar';
  cupboardBar.setAttribute('role', 'region');
  cupboardBar.setAttribute('aria-label', 'Past years shelf controls');
  cupboardBar.hidden = true;

  const cupboardNav = document.createElement('div');
  cupboardNav.className = 'mj-cupboard-nav';

  const cupboardPrevBtn = document.createElement('button');
  cupboardPrevBtn.type = 'button';
  cupboardPrevBtn.className = 'mj-cupboard-arrow';
  cupboardPrevBtn.setAttribute('aria-label', 'Previous year');
  cupboardPrevBtn.innerHTML = ICON_CHEVRON_LEFT;

  const cupboardCenterBtn = document.createElement('button');
  cupboardCenterBtn.type = 'button';
  cupboardCenterBtn.className = 'mj-cupboard-focus';

  const cupboardYearLine = document.createElement('span');
  cupboardYearLine.className = 'mj-cupboard-year';

  const cupboardActionLine = document.createElement('span');
  cupboardActionLine.className = 'mj-cupboard-sub';

  cupboardCenterBtn.appendChild(cupboardYearLine);
  cupboardCenterBtn.appendChild(cupboardActionLine);

  const cupboardNextBtn = document.createElement('button');
  cupboardNextBtn.type = 'button';
  cupboardNextBtn.className = 'mj-cupboard-arrow';
  cupboardNextBtn.setAttribute('aria-label', 'Next year');
  cupboardNextBtn.innerHTML = ICON_CHEVRON_RIGHT;

  cupboardNav.appendChild(cupboardPrevBtn);
  cupboardNav.appendChild(cupboardCenterBtn);
  cupboardNav.appendChild(cupboardNextBtn);

  const cupboardCloseBtn = document.createElement('button');
  cupboardCloseBtn.type = 'button';
  cupboardCloseBtn.className = 'mj-btn mj-btn-secondary mj-cupboard-close';
  cupboardCloseBtn.textContent = 'Close shelf';

  cupboardBar.appendChild(cupboardNav);
  cupboardBar.appendChild(cupboardCloseBtn);

  // Quiet toast pill
  const toastEl = document.createElement('div');
  toastEl.className = 'mj-toast';
  toastEl.setAttribute('role', 'status');
  toastEl.setAttribute('aria-live', 'polite');
  toastEl.hidden = true;

  container.appendChild(yearPill);
  container.appendChild(topRight);
  container.appendChild(bottomBar);
  container.appendChild(cupboardBar);
  container.appendChild(toastEl);
  root.appendChild(container);

  function setMenuOpen(open) {
    menuOpen = Boolean(open);
    popover.hidden = !menuOpen;
    settingsBtn.setAttribute('aria-expanded', String(menuOpen));
  }

  function syncMuteIcon() {
    muteBtn.innerHTML = muted ? ICON_SOUND_OFF : ICON_SOUND_ON;
    muteBtn.setAttribute('aria-pressed', String(muted));
    muteBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  }

  function handleDocClick(e) {
    if (!menuOpen) return;
    if (!topRight.contains(e.target)) {
      setMenuOpen(false);
    }
  }

  function handleDocKeydown(e) {
    if (e.key === 'Escape' && menuOpen) {
      setMenuOpen(false);
      settingsBtn.focus();
    }
  }

  cupboardBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setMenuOpen(false);
    onCupboard?.();
  });

  calendarBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setMenuOpen(false);
    onCalendar?.();
  });

  muteBtn.addEventListener('click', () => {
    muted = !muted;
    syncMuteIcon();
    onMute?.(muted);
  });

  settingsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setMenuOpen(!menuOpen);
  });

  customizeBtn.addEventListener('click', () => {
    setMenuOpen(false);
    onCustomize?.();
  });

  yearPillReturnBtn.addEventListener('click', () => {
    onReturnCurrentYear?.();
  });

  cupboardPrevBtn.addEventListener('click', () => {
    if (cupboardPrevBtn.disabled) return;
    onCupboardStep?.(-1);
  });

  cupboardNextBtn.addEventListener('click', () => {
    if (cupboardNextBtn.disabled) return;
    onCupboardStep?.(1);
  });

  cupboardCenterBtn.addEventListener('click', () => {
    if (cupboardCenterBtn.disabled) return;
    onCupboardSelectFocused?.();
  });

  cupboardCloseBtn.addEventListener('click', () => {
    onCupboardClose?.();
  });

  function setBackupModalOpen(open) {
    backupModal.hidden = !open;
    if (open) {
      exportBtn.focus({ preventScroll: true });
    }
  }

  backupBtn.addEventListener('click', () => {
    setMenuOpen(false);
    setBackupModalOpen(true);
  });

  backupModal.addEventListener('click', (e) => {
    if (e.target === backupModal) setBackupModalOpen(false);
  });

  backupCancelBtn.addEventListener('click', () => {
    setBackupModalOpen(false);
  });

  exportBtn.addEventListener('click', () => {
    setBackupModalOpen(false);
    onExport?.();
  });

  importBtn.addEventListener('click', () => {
    importInput.click();
  });

  importInput.addEventListener('change', () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    setBackupModalOpen(false);
    if (file) onImport?.(file);
  });

  const handleBackupKeydown = (e) => {
    if (e.key === 'Escape' && !backupModal.hidden) {
      e.preventDefault();
      setBackupModalOpen(false);
    }
  };
  document.addEventListener('keydown', handleBackupKeydown);

  pickBtn.addEventListener('click', () => {
    if (pickBtn.disabled) return;
    onPick?.();
  });

  writeBtn.addEventListener('click', () => {
    onWrite?.();
  });

  document.addEventListener('click', handleDocClick);
  document.addEventListener('keydown', handleDocKeydown);

  /**
   * Update HUD visibility and labels for the current state machine state.
   * @param {string} state
   * @param {{
   *   sealedCount?: number,
   *   hasSealedToday?: boolean,
   *   hasActiveDraft?: boolean,
   *   muted?: boolean,
   *   activeYear?: number,
   *   currentYear?: number,
   *   cupboardOpen?: boolean,
   *   cupboardYear?: number,
   *   cupboardYearCount?: number,
   *   cupboardIsCurrentOnDesk?: boolean,
   *   cupboardYearsCount?: number,
   * }} [ctx]
   */
  function setState(state, ctx = {}) {
    currentState = state;
    container.dataset.state = currentState;
    if (typeof ctx.muted === 'boolean') {
      muted = ctx.muted;
      syncMuteIcon();
    }

    const sealedCount = Math.max(0, Number(ctx.sealedCount ?? 0));
    const hasSealedToday = Boolean(ctx.hasSealedToday);
    const hasActiveDraft = Boolean(ctx.hasActiveDraft);
    const activeYear = Number.isFinite(ctx.activeYear) ? Number(ctx.activeYear) : null;
    const currentYear = Number.isFinite(ctx.currentYear) ? Number(ctx.currentYear) : null;
    const isPastYear = activeYear !== null && currentYear !== null && activeYear !== currentYear;
    const cupboardOpen = Boolean(ctx.cupboardOpen);

    if (typeof ctx.cupboardOpen === 'boolean') {
      setCupboardExpanded(cupboardOpen);
    }

    if (sealedCount === 0) {
      countLabel.textContent = 'The jar is empty';
    } else if (sealedCount === 1) {
      countLabel.textContent = '1 folded note';
    } else {
      countLabel.textContent = `${sealedCount} folded notes`;
    }

    const isIdle = currentState === STATES.IDLE;

    // Top-left active-year archive pill (only when viewing a past-year jar in IDLE)
    const showYearPill = isIdle && !cupboardOpen && isPastYear;
    yearPill.hidden = !showYearPill;
    if (showYearPill) {
      yearPillLabel.textContent = `${activeYear} Jar`;
      yearPillReturnBtn.textContent = `Back to ${currentYear}`;
    }

    // Cupboard mode swaps out the normal bottom bar
    const showCupboardBar = isIdle && cupboardOpen;
    cupboardBar.hidden = !showCupboardBar;
    bottomBar.hidden = !isIdle || cupboardOpen;

    if (showCupboardBar) {
      const cYear = Number.isFinite(ctx.cupboardYear) ? Number(ctx.cupboardYear) : (activeYear ?? currentYear ?? new Date().getFullYear());
      const cCount = Math.max(0, Number(ctx.cupboardYearCount ?? 0));
      const yearsCount = Math.max(0, Number(ctx.cupboardYearsCount ?? 0));
      const isFuture = Boolean(ctx.cupboardYearIsFuture);
      const onDesk = Boolean(ctx.cupboardIsCurrentOnDesk);
      const countText = cCount === 1 ? '1 note' : `${cCount} notes`;

      cupboardYearLine.textContent = isFuture ? `${cYear} · Next year` : `${cYear} · ${countText}`;
      cupboardCenterBtn.classList.toggle('is-on-desk', onDesk);
      cupboardCenterBtn.classList.toggle('is-future', isFuture);
      cupboardCenterBtn.disabled = onDesk;
      cupboardCenterBtn.setAttribute('aria-disabled', String(onDesk));

      if (onDesk || isFuture) {
        cupboardActionLine.textContent = '';
        cupboardActionLine.hidden = true;
        cupboardCenterBtn.setAttribute('aria-label', isFuture ? `${cYear}, use this next year` : `${cYear}, ${countText}`);
      } else {
        cupboardActionLine.textContent = `Open ${cYear}`;
        cupboardActionLine.hidden = false;
        cupboardCenterBtn.setAttribute('aria-label', `Open ${cYear} jar (${countText})`);
      }

      const canStep = yearsCount > 1;
      cupboardPrevBtn.hidden = !canStep;
      cupboardNextBtn.hidden = !canStep;
      cupboardPrevBtn.disabled = !canStep;
      cupboardNextBtn.disabled = !canStep;
      cupboardNav.classList.toggle('is-single', !canStep);
    }

    if (isIdle && !cupboardOpen) {
      const empty = sealedCount === 0;
      pickBtn.disabled = empty;
      pickBtn.setAttribute('aria-disabled', String(empty));
      pickBtn.title = empty ? 'The jar is empty' : 'Take a random note out of the jar';
      pickHint.hidden = !empty;

      if (isPastYear) {
        writeBtn.hidden = false;
        writeBtn.textContent = `Write in ${currentYear}`;
        writeBtn.classList.remove('mj-btn-primary');
        writeBtn.classList.add('mj-btn-ghost');
        doneTodayLabel.hidden = true;
      } else {
        writeBtn.classList.add('mj-btn-primary');
        writeBtn.classList.remove('mj-btn-ghost');
        if (hasActiveDraft) {
          writeBtn.hidden = false;
          writeBtn.textContent = 'Continue draft';
          doneTodayLabel.hidden = true;
        } else if (hasSealedToday) {
          writeBtn.hidden = false;
          writeBtn.textContent = "Edit today's note";
          doneTodayLabel.hidden = true;
        } else {
          writeBtn.hidden = false;
          writeBtn.textContent = "Write today's note";
          doneTodayLabel.hidden = true;
        }
      }
    } else if (!isIdle) {
      setMenuOpen(false);
    }
  }

  /** @param {string} msg */
  function toast(msg) {
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
    toastEl.textContent = String(msg ?? '');
    toastEl.hidden = false;
    toastEl.classList.add('is-visible');

    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove('is-visible');
      window.setTimeout(() => {
        if (!toastEl.classList.contains('is-visible')) toastEl.hidden = true;
      }, 220);
      toastTimer = null;
    }, 3200);
  }

  function dispose() {
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    document.removeEventListener('click', handleDocClick);
    document.removeEventListener('keydown', handleDocKeydown);
    document.removeEventListener('keydown', handleBackupKeydown);
    backupModal.remove();
    container.remove();
  }

  function setCalendarExpanded(open) {
    calendarBtn.setAttribute('aria-expanded', String(Boolean(open)));
  }

  function setCupboardExpanded(open) {
    cupboardBtn.setAttribute('aria-expanded', String(Boolean(open)));
    cupboardBtn.classList.toggle('is-active', Boolean(open));
  }

  return {
    setState,
    setCalendarExpanded,
    setCupboardExpanded,
    toast,
    dispose,
  };
}
