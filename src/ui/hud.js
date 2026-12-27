import { STATES } from '../core/contracts.js';

const ICON_CALENDAR = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
const ICON_SOUND_ON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>`;
const ICON_SOUND_OFF = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4V5z"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>`;
const ICON_SETTINGS = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;

/**
 * Create the calm minimal HUD around the jar.
 * @param {{
 *   root: HTMLElement,
 *   onPick?: () => void,
 *   onWrite?: () => void,
 *   onSeal?: () => void,
 *   onDiscard?: () => void,
 *   onMute?: (muted: boolean) => void,
 *   onExport?: () => void,
 *   onImport?: (file: File) => void,
 * }} opts
 */
export function createHud({ root, onPick, onWrite, onCalendar, onMute, onExport, onImport, qualityPref = 'auto', onQualityPref }) {
  let currentState = STATES.BOOT;
  let muted = false;
  let menuOpen = false;
  let toastTimer = null;

  const container = document.createElement('div');
  container.className = 'mj-hud';

  // Top-right minimal icon buttons
  const topRight = document.createElement('div');
  topRight.className = 'mj-hud-top-right';

  const calendarBtn = document.createElement('button');
  calendarBtn.type = 'button';
  calendarBtn.className = 'mj-icon-btn';
  calendarBtn.setAttribute('aria-label', 'Calendar');
  calendarBtn.setAttribute('aria-expanded', 'false');
  calendarBtn.setAttribute('aria-haspopup', 'dialog');
  calendarBtn.innerHTML = ICON_CALENDAR;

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

  const qualityLabel = document.createElement('div');
  qualityLabel.className = 'mj-popover-meta';
  qualityLabel.textContent = 'Quality';

  const qualityBtn = document.createElement('button');
  qualityBtn.type = 'button';
  qualityBtn.className = 'mj-popover-item';
  qualityBtn.setAttribute('role', 'menuitem');
  const QUALITY_MODES = ['auto', 'high', 'low'];
  const QUALITY_LABELS = { auto: 'Quality: Auto', high: 'Quality: High', low: 'Quality: Battery saver' };
  let activeQualityPref = QUALITY_MODES.includes(qualityPref) ? qualityPref : 'auto';
  qualityBtn.textContent = QUALITY_LABELS[activeQualityPref];

  const divider2 = document.createElement('div');
  divider2.className = 'mj-popover-divider';

  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.className = 'mj-popover-item';
  exportBtn.setAttribute('role', 'menuitem');
  exportBtn.textContent = 'Export backup';

  const importBtn = document.createElement('button');
  importBtn.type = 'button';
  importBtn.className = 'mj-popover-item';
  importBtn.setAttribute('role', 'menuitem');
  importBtn.textContent = 'Import backup';

  const importInput = document.createElement('input');
  importInput.type = 'file';
  importInput.accept = '.zip,.json,application/zip,application/json';
  importInput.hidden = true;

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
  popover.appendChild(qualityBtn);
  popover.appendChild(divider2);
  popover.appendChild(exportBtn);
  popover.appendChild(importBtn);
  popover.appendChild(importInput);
  popover.appendChild(divider3);
  popover.appendChild(privacyBtn);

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
      lockBtn.textContent = `App lock (screen lock): ${lockOn ? 'On' : 'Off'}`;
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
        lockBtn.textContent = `App lock (screen lock): ${next ? 'On' : 'Off'}`;
      });

      let hapticsOn = (await features.isHapticsEnabled?.()) !== false;
      const hapBtn = document.createElement('button');
      hapBtn.type = 'button';
      hapBtn.className = 'mj-popover-item';
      hapBtn.style.minHeight = '44px';
      hapBtn.textContent = `Haptics: ${hapticsOn ? 'On' : 'Off'}`;
      hapBtn.addEventListener('click', async () => {
        hapticsOn = !hapticsOn;
        await features.setHapticsEnabled?.(hapticsOn);
        hapBtn.textContent = `Haptics: ${hapticsOn ? 'On' : 'Off'}`;
      });

      popover.append(remBtn, timeInput, lockBtn, hapBtn);
    })
    .catch(() => {});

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

  // Quiet toast pill
  const toastEl = document.createElement('div');
  toastEl.className = 'mj-toast';
  toastEl.setAttribute('role', 'status');
  toastEl.setAttribute('aria-live', 'polite');
  toastEl.hidden = true;

  container.appendChild(topRight);
  container.appendChild(bottomBar);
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

  qualityBtn.addEventListener('click', () => {
    const idx = (QUALITY_MODES.indexOf(activeQualityPref) + 1) % QUALITY_MODES.length;
    activeQualityPref = QUALITY_MODES[idx];
    qualityBtn.textContent = QUALITY_LABELS[activeQualityPref];
    onQualityPref?.(activeQualityPref);
  });

  exportBtn.addEventListener('click', () => {
    setMenuOpen(false);
    onExport?.();
  });

  importBtn.addEventListener('click', () => {
    importInput.click();
  });

  importInput.addEventListener('change', () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    setMenuOpen(false);
    if (file) onImport?.(file);
  });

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

    if (sealedCount === 0) {
      countLabel.textContent = 'The jar is empty';
    } else if (sealedCount === 1) {
      countLabel.textContent = '1 folded note';
    } else {
      countLabel.textContent = `${sealedCount} folded notes`;
    }

    const isIdle = currentState === STATES.IDLE;
    bottomBar.hidden = !isIdle;

    if (isIdle) {
      const empty = sealedCount === 0;
      pickBtn.disabled = empty;
      pickBtn.setAttribute('aria-disabled', String(empty));
      pickBtn.title = empty ? 'The jar is empty' : 'Take a random note out of the jar';
      pickHint.hidden = !empty;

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
    } else {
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
    container.remove();
  }

  function setCalendarExpanded(open) {
    calendarBtn.setAttribute('aria-expanded', String(Boolean(open)));
  }

  return {
    setState,
    setCalendarExpanded,
    toast,
    dispose,
  };
}
