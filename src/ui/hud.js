import { STATES } from '../core/contracts.js';

/**
 * Crisp monochrome 1.6px-stroke HUD icons matching Liquid Glass / SF Symbols restraint.
 */
const ICON_SHELF = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <rect x="6" y="3.5" width="12" height="3.2" rx="1"/>
  <path d="M7.2 6.7c-.2 1.3-2.6 1.7-2.6 3.6v7.3a2.9 2.9 0 0 0 2.9 2.9h9a2.9 2.9 0 0 0 2.9-2.9v-7.3c0-1.9-2.4-2.3-2.6-3.6"/>
  <rect x="8.4" y="12.1" width="7.2" height="4.6" rx="1" stroke-width="1.4"/>
</svg>`;

function buildCalendarIconSvg() {
  const day = String(new Date().getDate());
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3.5" y="5" width="17" height="15.5" rx="3"/>
    <path d="M3.5 9.5h17"/>
    <path d="M8 3.2v3M16 3.2v3"/>
    <text x="12" y="17.1" text-anchor="middle" fill="currentColor" stroke="none" font-family="-apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif" font-size="8.6" font-weight="500">${day}</text>
  </svg>`;
}

const ICON_SOUND_ON = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M11 5.5L6.5 9H3.8a.8.8 0 0 0-.8.8v4.4c0 .44.36.8.8.8h2.7L11 18.5V5.5z"/>
  <path d="M15.4 9.1a4.2 4.2 0 0 1 0 5.8"/>
  <path d="M18.2 6.6a7.8 7.8 0 0 1 0 10.8"/>
</svg>`;

const ICON_SOUND_OFF = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M11 5.5L6.5 9H3.8a.8.8 0 0 0-.8.8v4.4c0 .44.36.8.8.8h2.7L11 18.5V5.5z"/>
  <path d="M16 9.5l5 5M21 9.5l-5 5"/>
</svg>`;

const ICON_SETTINGS = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <circle cx="12" cy="12" r="3"/>
  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 .99-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51.99H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
</svg>`;

const ICON_CHEVRON_LEFT = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`;
const ICON_CHEVRON_RIGHT = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>`;

// Crisp monochrome leading icons for the settings popover menu
const MENU_ICON_ROOM = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="8" x2="6.8" y2="8"/><line x1="11.2" y1="8" x2="20" y2="8"/><circle cx="9" cy="8" r="2.2"/><line x1="4" y1="16" x2="12.8" y2="16"/><line x1="17.2" y1="16" x2="20" y2="16"/><circle cx="15" cy="16" r="2.2"/></svg>`;
const MENU_ICON_BACKUP = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="4" rx="1"/><path d="M5 8.5v9.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5"/><line x1="10" y1="13" x2="14" y2="13"/></svg>`;
const MENU_ICON_PRIVACY = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2l7 2.8v5.8c0 4.5-3 7.7-7 9-4-1.3-7-4.5-7-9V6l7-2.8z"/></svg>`;
const MENU_ICON_BELL = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 5-2 6.8-2 6.8h16s-2-1.8-2-6.8"/><path d="M10.3 19a2 2 0 0 0 3.4 0"/></svg>`;
const MENU_ICON_LOCK = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`;

function fillMenuItem(btn, iconSvg, text) {
  btn.innerHTML = `<span class="mj-popover-ico">${iconSvg}</span><span class="mj-popover-label"></span>`;
  const label = btn.querySelector('.mj-popover-label');
  if (label) label.textContent = text;
  return label;
}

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
  fillMenuItem(customizeBtn, MENU_ICON_ROOM, 'Customize room');

  const dividerCustomize = document.createElement('div');
  dividerCustomize.className = 'mj-popover-divider';

  const backupBtn = document.createElement('button');
  backupBtn.type = 'button';
  backupBtn.className = 'mj-popover-item';
  backupBtn.setAttribute('role', 'menuitem');
  fillMenuItem(backupBtn, MENU_ICON_BACKUP, 'Backup');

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
  fillMenuItem(privacyBtn, MENU_ICON_PRIVACY, 'Privacy Policy');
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
      const remLabel = fillMenuItem(remBtn, MENU_ICON_BELL, `Daily reminder: ${remCfg.enabled ? 'On' : 'Off'}`);

      const timeInput = document.createElement('input');
      timeInput.type = 'time';
      timeInput.className = 'mj-popover-time';
      timeInput.value = `${String(remCfg.hour).padStart(2, '0')}:${String(remCfg.minute).padStart(2, '0')}`;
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
        if (remLabel) remLabel.textContent = `Daily reminder: ${next ? 'On' : 'Off'}`;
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
      const lockLabel = fillMenuItem(lockBtn, MENU_ICON_LOCK, `App lock: ${lockOn ? 'On' : 'Off'}`);
      lockBtn.addEventListener('click', async () => {
        const next = !lockOn;
        if (next) {
          const res = await features.unlockWithBiometrics?.();
          if (features.didBiometricUnlockSucceed?.(res) !== true) {
            toast(res?.reason === 'in_progress'
              ? 'Biometric verification already in progress'
              : 'Could not verify biometrics — App lock unchanged');
            return;
          }
        }
        await features.setAppLockEnabled?.(next);
        lockOn = next;
        if (lockLabel) lockLabel.textContent = `App lock: ${next ? 'On' : 'Off'}`;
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
