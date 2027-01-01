/**
 * Global long-press tooltip for icon-only buttons across Memory Jar.
 * Shows the button's accessible label (aria-label / title / data-tooltip) after
 * a 420ms press and suppresses the release click so users can inspect safely.
 */

const ICON_BTN_SELECTOR = [
  '.mj-btn-compact',
  '.mj-icon-btn',
  '.mj-cupboard-arrow',
  '.mj-calendar-nav',
  '.mj-customize-close',
  '.mj-photo-remove',
  '.mj-photo-resize',
].join(',');

const LONG_PRESS_MS = 420;
const MOVE_CANCEL_PX = 12;
const HIDE_AFTER_RELEASE_MS = 1100;

function isIconOnlyButton(btn) {
  const labelEl = btn.querySelector('.mj-btn-label');
  if (labelEl) {
    return window.getComputedStyle(labelEl).display === 'none';
  }
  return true;
}

function getLabel(btn) {
  return (
    btn.getAttribute('data-tooltip') ||
    btn.getAttribute('aria-label') ||
    btn.getAttribute('title') ||
    ''
  ).trim();
}

export function initLongPressTooltips() {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => {};
  }

  const tip = document.createElement('div');
  tip.className = 'mj-longpress-tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.appendChild(tip);

  let pressTimer = 0;
  let hideTimer = 0;
  let suppressResetTimer = 0;
  /** @type {{ id: number, x: number, y: number, btn: Element } | null} */
  let activePress = null;
  /** @type {Element | null} */
  let suppressedBtn = null;
  let tipVisible = false;

  function clearTimers() {
    if (pressTimer) {
      window.clearTimeout(pressTimer);
      pressTimer = 0;
    }
    if (hideTimer) {
      window.clearTimeout(hideTimer);
      hideTimer = 0;
    }
  }

  function hideTip() {
    if (hideTimer) {
      window.clearTimeout(hideTimer);
      hideTimer = 0;
    }
    if (!tipVisible) return;
    tipVisible = false;
    tip.classList.remove('is-visible');
    window.setTimeout(() => {
      if (!tipVisible) tip.hidden = true;
    }, 180);
  }

  function positionTip(btn) {
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 390;
    const vh = window.innerHeight || document.documentElement.clientHeight || 844;
    const margin = 12;
    const gap = 10;

    tip.style.left = '0px';
    tip.style.top = '0px';
    const tipRect = tip.getBoundingClientRect();

    // Prefer above the button; flip below when near the top edge (e.g. top-right HUD icons)
    const placeBelow = rect.top - tipRect.height - gap < margin + 12;
    const top = placeBelow
      ? Math.min(vh - tipRect.height - margin, rect.bottom + gap)
      : Math.max(margin, rect.top - tipRect.height - gap);

    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(margin, Math.min(vw - tipRect.width - margin, left));

    tip.dataset.placement = placeBelow ? 'bottom' : 'top';
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  function showTip(btn, text) {
    if (!btn.isConnected || !text) return;
    tip.textContent = text;
    tip.hidden = false;
    positionTip(btn);
    // Force reflow so transition always plays cleanly
    void tip.offsetWidth;
    tipVisible = true;
    tip.classList.add('is-visible');
  }

  function cancelPress() {
    if (pressTimer) {
      window.clearTimeout(pressTimer);
      pressTimer = 0;
    }
    activePress = null;
  }

  function onPointerDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    const btn = target.closest(ICON_BTN_SELECTOR);
    if (!btn || !(btn instanceof HTMLElement)) {
      hideTip();
      return;
    }
    if (!isIconOnlyButton(btn)) return;
    const label = getLabel(btn);
    if (!label) return;

    cancelPress();
    if (hideTimer) {
      window.clearTimeout(hideTimer);
      hideTimer = 0;
    }

    activePress = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      btn,
    };

    pressTimer = window.setTimeout(() => {
      pressTimer = 0;
      if (!activePress || activePress.btn !== btn) return;
      suppressedBtn = btn;
      if (suppressResetTimer) window.clearTimeout(suppressResetTimer);
      suppressResetTimer = window.setTimeout(() => {
        suppressResetTimer = 0;
        suppressedBtn = null;
      }, 2000);
      showTip(btn, getLabel(btn) || label);
    }, LONG_PRESS_MS);
  }

  function onPointerMove(e) {
    if (!activePress || activePress.id !== e.pointerId) return;
    const dx = e.clientX - activePress.x;
    const dy = e.clientY - activePress.y;
    if (dx * dx + dy * dy > MOVE_CANCEL_PX * MOVE_CANCEL_PX) {
      cancelPress();
      if (tipVisible) hideTip();
    }
  }

  function onPointerEnd(e) {
    if (!activePress || activePress.id !== e.pointerId) return;
    const wasShowing = suppressedBtn === activePress.btn && tipVisible;
    cancelPress();
    if (wasShowing) {
      if (suppressResetTimer) window.clearTimeout(suppressResetTimer);
      suppressResetTimer = window.setTimeout(() => {
        suppressResetTimer = 0;
        suppressedBtn = null;
      }, 400);
      hideTimer = window.setTimeout(hideTip, HIDE_AFTER_RELEASE_MS);
    }
  }

  function onClickCapture(e) {
    if (!suppressedBtn) return;
    const target = e.target;
    if (target instanceof Element && target.closest(ICON_BTN_SELECTOR) === suppressedBtn) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation?.();
      suppressedBtn = null;
      if (suppressResetTimer) {
        window.clearTimeout(suppressResetTimer);
        suppressResetTimer = 0;
      }
    }
  }

  function onContextMenu(e) {
    if (!activePress) return;
    const target = e.target;
    if (target instanceof Element && target.closest(ICON_BTN_SELECTOR) === activePress.btn) {
      e.preventDefault();
    }
  }

  function onKeydown(e) {
    if (e.key === 'Escape' && tipVisible) hideTip();
  }

  document.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
  document.addEventListener('pointermove', onPointerMove, { capture: true, passive: true });
  document.addEventListener('pointerup', onPointerEnd, { capture: true, passive: true });
  document.addEventListener('pointercancel', onPointerEnd, { capture: true, passive: true });
  document.addEventListener('click', onClickCapture, { capture: true });
  document.addEventListener('contextmenu', onContextMenu, { capture: true });
  window.addEventListener('keydown', onKeydown);
  window.addEventListener('resize', hideTip);
  window.addEventListener('scroll', hideTip, { capture: true, passive: true });

  return () => {
    clearTimers();
    if (suppressResetTimer) window.clearTimeout(suppressResetTimer);
    document.removeEventListener('pointerdown', onPointerDown, { capture: true });
    document.removeEventListener('pointermove', onPointerMove, { capture: true });
    document.removeEventListener('pointerup', onPointerEnd, { capture: true });
    document.removeEventListener('pointercancel', onPointerEnd, { capture: true });
    document.removeEventListener('click', onClickCapture, { capture: true });
    document.removeEventListener('contextmenu', onContextMenu, { capture: true });
    window.removeEventListener('keydown', onKeydown);
    window.removeEventListener('resize', hideTip);
    window.removeEventListener('scroll', hideTip, { capture: true });
    tip.remove();
  };
}
