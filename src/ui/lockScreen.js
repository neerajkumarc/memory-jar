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
  shield.setAttribute('role', 'dialog');
  shield.setAttribute('aria-modal', 'true');
  shield.setAttribute('aria-label', 'Memory Jar locked');
  shield.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:2000',
    'display:flex',
    'flex-direction:column',
    'align-items:center',
    'justify-content:center',
    'gap:14px',
    'padding:24px',
    'background:#e6d6c3',
    'color:#2e241b',
    'text-align:center',
    'pointer-events:auto',
  ].join(';');

  const heading = document.createElement('div');
  heading.textContent = 'Memory Jar';
  heading.style.cssText = 'font-size:28px;font-weight:600;letter-spacing:0.01em;';

  const sub = document.createElement('p');
  sub.textContent = 'Locked with device screen lock (not encryption).';
  sub.style.cssText = 'margin:0;font-size:13px;opacity:0.75;max-width:260px;';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mj-btn mj-btn-primary';
  btn.textContent = 'Unlock';
  btn.style.cssText = 'min-height:48px;min-width:140px;margin-top:8px;';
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
