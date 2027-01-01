/**
 * Full-screen opaque privacy shield for App Lock.
 * Covers the scene, editor, and reader before unlock and while backgrounded
 * so the app switcher never reveals note contents.
 */

let shield = null;
let unlockHandler = null;

function ensureShield() {
  if (shield) return shield;
  shield = document.createElement('div');
  shield.id = 'mj-lock-screen';
  shield.className = 'mj-lock-screen';
  shield.setAttribute('role', 'dialog');
  shield.setAttribute('aria-modal', 'true');
  shield.setAttribute('aria-label', 'Memory Jar locked');

  const heading = document.createElement('div');
  heading.className = 'mj-lock-title';
  heading.textContent = 'Memory Jar';

  const sub = document.createElement('p');
  sub.className = 'mj-lock-sub';
  sub.textContent = 'Locked with device screen lock (not encryption).';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mj-btn mj-btn-primary mj-lock-btn';
  btn.textContent = 'Unlock';
  btn.addEventListener('click', () => {
    unlockHandler?.();
  });

  shield.append(heading, sub, btn);
  return shield;
}

/** @param {{ onUnlock?: () => void }} [opts] */
export function showLockScreen({ onUnlock } = {}) {
  unlockHandler = onUnlock ?? null;
  const el = ensureShield();
  if (!el.isConnected) document.body.appendChild(el);
}

export function hideLockScreen() {
  if (shield?.isConnected) shield.remove();
}

export function isLockScreenVisible() {
  return Boolean(shield?.isConnected);
}
